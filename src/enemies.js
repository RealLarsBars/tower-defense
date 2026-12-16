// Knockout Defense: enemy roster and behaviour.
//
// Data plus hooks for the core engine (see ENGINE.md). The engine owns
// movement, the knockback pipeline, shields, recovery and rendering; this file
// decides what each enemy does on top of that:
//
//   KD.EnemyAI.create(typeId, ctx, opts)  new enemy (engine then adds uid, x, y, ...)
//   KD.EnemyAI.update(e, ctx)             every frame, before the engine moves it
//   KD.EnemyAI.modifyHit(e, hit, ctx)     before a hit lands; null blocks it
//   KD.EnemyAI.onKO(e, ctx)               true = boss loses a stock and respawns
//   KD.EnemyAI.onLeak(e, ctx)             stocks the player loses
//
// How traits map onto engine fields:
//   e.speed / e.weight    rewritten each frame (buffs, dashes, rage, burrow)
//   e.airborne            hops and hovering: ground strikers whiff
//   e.invuln              fading and burrowing: untargetable and unhittable
//   e.shield              {hp, max, breakStun, regen}; regrow timer lives here
//   e.flags.recover       recoveries left (floaters drift back instead of falling)
//   hit.noKb              percent-based super armor (takes %, no launch)
//   hit.shieldMult        ranged hits break shields twice as fast
//   hit.damage            scaled by metal and wave mods
//
// Wave modifiers come from ctx.waveMods (objects from KD.WAVE_MODS).
// All designs are original.

(function () {
  const KD = (window.KD = window.KD || {});

  // ---------------------------------------------------------------- roster
  // weight: like a fighter's weight, 100 = average. Higher = launched less.
  // speed: path pixels per frame at 60 fps. threat: wave budget cost.
  const ENEMIES = {
    // ---- the basics (from PLAN.md)
    blob: {
      name: 'Gloopling', element: 'poison', weight: 70, speed: 0.9, radius: 11, coins: 3, threat: 1,
      color: '#8bd450', shape: 'blob',
      desc: "A wobbly little bog slime. Builds % fast and flies far. Pops into a spore cloud when KO'd.",
    },
    brick: {
      name: 'Cinder Golem', element: 'fire', weight: 150, speed: 0.5, radius: 15, coins: 6, threat: 3,
      color: '#c4553a', shape: 'square',
      desc: "A slow lump of hot rock. Needs a lot of % before it budges, and drops embers as it walks.",
    },
    bouncer: {
      name: 'Sparkhopper', element: 'shock', weight: 75, speed: 1.0, radius: 10, coins: 4, threat: 2,
      color: '#f2c94c', shape: 'spring',
      traits: { jump: { every: 100, air: 34 } },
      desc: "A spring-legged toad full of static. Hops every couple of seconds; low hits whiff mid-hop.",
    },
    guard: {
      name: 'Rime Sentry', element: 'ice', weight: 100, speed: 0.75, radius: 13, coins: 5, threat: 3,
      color: '#6fa8e8', shape: 'hex',
      traits: { shield: { hp: 30, stun: 110 } },
      desc: "Carries a shield of ice. Break it and the Sentry is dizzy for a while.",
    },
    floater: {
      name: 'Hex Lantern', element: 'dark', weight: 60, speed: 0.8, radius: 11, coins: 4, threat: 2,
      color: '#9b7ede', shape: 'balloon',
      traits: { recover: { count: 2 } },
      desc: "A floating lantern with a wisp inside. Drifts back to the path unless you launch it clean out.",
    },
    armored: {
      name: 'Stormshell', element: 'shock', weight: 130, speed: 0.6, radius: 14, coins: 7, threat: 4,
      color: '#7d8fa6', shape: 'shell',
      traits: { armor: { below: 25 } },
      desc: "A tortoise in a copper-plated shell. Super armor: shrugs off knockback until 25%.",
    },

    // ---- new regulars
    sprinter: {
      name: 'Flare Imp', element: 'fire', weight: 65, speed: 0.9, radius: 9, coins: 4, threat: 2,
      color: '#ff7a3d', shape: 'arrow',
      traits: { dash: { every: 150, dur: 40, mult: 3.2 } },
      desc: "A little fire imp that darts forward in bursts. Catch it between dashes.",
    },
    mender: {
      name: 'Bog Mender', element: 'poison', weight: 85, speed: 0.7, radius: 12, coins: 6, threat: 3,
      color: '#5fd3a8', shape: 'cross',
      traits: { healAura: { every: 90, radius: 80, amount: 12 } },
      desc: "A swamp toad-witch. Pulses a healing mist that knocks 12% off nearby allies. Toxin stops it.",
    },
    anchor: {
      name: 'Gravestone', element: 'dark', weight: 120, speed: 0.6, radius: 13, coins: 6, threat: 3,
      color: '#5a6378', shape: 'anchor',
      traits: { weightAura: { radius: 70, amount: 40 } },
      desc: "A walking tombstone. Makes everything nearby 40 weight heavier. Launch it first.",
    },
    splitter: {
      name: 'Frost Geode', element: 'ice', weight: 90, speed: 0.75, radius: 13, coins: 4, threat: 3,
      color: '#9fd8f5', shape: 'blob2',
      traits: { split: { at: 60, into: 'bit', count: 3, keepPercent: 0.5 } },
      desc: "A crystal egg. At 60% it cracks into three Shardlings, each keeping half its %.",
    },
    bit: {
      name: 'Shardling', element: 'ice', elemAttack: false, weight: 45, speed: 1.15, radius: 7, coins: 1, threat: 0.5,
      color: '#c9f0ff', shape: 'blob',
      desc: "A chip of ice on tiny legs. Quick, and flies a mile if you touch it.",
    },
    berserker: {
      name: 'Pyre Brute', element: 'fire', weight: 95, speed: 0.6, radius: 12, coins: 6, threat: 3,
      color: '#e63946', shape: 'spike',
      traits: { rage: { perPercent: 0.012, max: 2.6 } },
      desc: "Burns hotter as it takes damage: the more % it has, the faster it runs. Finish what you start.",
    },
    shade: {
      name: 'Umbral Shade', element: 'dark', weight: 70, speed: 0.85, radius: 11, coins: 5, threat: 3,
      color: '#4a4e69', shape: 'ghost',
      traits: { fade: { every: 200, dur: 80 } },
      desc: "Slips into shadow now and then. Towers cannot target it while it is faded.",
    },
    mole: {
      name: 'Thunder Mole', element: 'shock', weight: 90, speed: 0.7, radius: 12, coins: 5, threat: 3,
      color: '#b38b59', shape: 'dome',
      traits: { burrow: { every: 260, dur: 70, mult: 2.2 } },
      desc: "Tunnels underground on a crackle of static, untouchable until it surfaces.",
    },
    mirror: {
      name: 'Storm Prism', element: 'shock', weight: 95, speed: 0.7, radius: 12, coins: 6, threat: 3,
      color: '#bde0fe', shape: 'diamond',
      traits: { reflect: { on: 180, off: 120, stun: 45 } },
      desc: "A floating crystal. While it glows, ranged shots bounce back and jam the shooter.",
    },
    ferry: {
      name: 'Cauldron Crawler', element: 'poison', weight: 140, speed: 0.55, radius: 16, coins: 8, threat: 4,
      color: '#6b8f3a', shape: 'barrel',
      traits: { cargo: { type: 'blob', count: 3 } },
      desc: "A walking cauldron carrying three Glooplings. KO it and they spill out where it fell.",
    },
    popper: {
      name: 'Fizzbomb', element: 'fire', weight: 80, speed: 0.8, radius: 12, coins: 4, threat: 2,
      color: '#ffb4a2', shape: 'bomb',
      traits: { volatile: { at: 90, radius: 75, add: 30 } },
      desc: "A fuse-headed imp. Explodes at 90%, adding 30% to everything nearby. Use it.",
    },
    jammer: {
      name: 'Static Gremlin', element: 'shock', weight: 85, speed: 0.7, radius: 12, coins: 7, threat: 4,
      color: '#d14fd1', shape: 'antenna',
      traits: { jamAura: { every: 240, radius: 95, stun: 60 } },
      desc: "Every few seconds it scrambles nearby towers with a burst of static.",
    },
    chrome: {
      name: 'Obsidian Knight', element: 'dark', weight: 115, speed: 0.75, radius: 12, coins: 7, threat: 4,
      color: '#4b4060', shape: 'gem',
      traits: { metal: { percentScale: 0.55 } },
      desc: "Armor of volcanic glass. Takes only about half the % from each hit.",
    },
    regenerator: {
      name: 'Frost Troll', element: 'ice', weight: 90, speed: 0.75, radius: 12, coins: 5, threat: 3,
      color: '#90c6d8', shape: 'swirl',
      traits: { regen: { perSec: 6, delay: 90 } },
      desc: "Knits its ice back together: heals 6% per second if left alone. Keep the pressure on.",
    },
    brute: {
      name: 'Bog Ogre', element: 'poison', weight: 170, speed: 0.45, radius: 18, coins: 10, threat: 6,
      color: '#6d7a3a', shape: 'square',
      traits: { leakCost: 2, armor: { below: 15 } },
      desc: "Huge, slow and smelly. Costs 2 stocks if it reaches the gate.",
    },

    // ---- mini-bosses (one per act, mid-act)
    ironclad: {
      name: 'Furnace Knight', element: 'fire', weight: 180, speed: 0.45, radius: 20, coins: 30, threat: 12,
      color: '#a4432f', shape: 'shell', mini: true,
      traits: { shield: { hp: 90, stun: 150, regrow: 900 }, armor: { below: 40 }, leakCost: 2 },
      desc: "Mini-boss. A walking forge: a big shield that grows back, and armor until 40%.",
    },
    hive: {
      name: 'Hoarfrost Queen', element: 'ice', weight: 150, speed: 0.4, radius: 20, coins: 30, threat: 12,
      color: '#8ecae6', shape: 'hive', mini: true,
      traits: { spawner: { every: 150, type: 'bit', count: 2 }, leakCost: 2 },
      desc: "Mini-boss. Leaves a trail of Shardlings behind her and chills every tower she passes.",
    },
    duelist: {
      name: 'Hexblade', element: 'dark', weight: 100, speed: 0.7, radius: 15, coins: 30, threat: 12,
      color: '#7b2cbf', shape: 'blade', mini: true,
      traits: { counter: { every: 4, stun: 90 }, dash: { every: 200, dur: 30, mult: 3 }, leakCost: 2 },
      desc: "Mini-boss. Parries every 4th hit and stuns the tower that threw it.",
    },
    rubber: {
      name: 'Gel Colossus', element: 'poison', weight: 120, speed: 0.55, radius: 19, coins: 30, threat: 12,
      color: '#9ef01a', shape: 'blob2', mini: true,
      traits: { recover: { count: 3 }, jump: { every: 140, air: 40 }, regen: { perSec: 4, delay: 120 }, leakCost: 2 },
      desc: "Mini-boss. A mountain of bog jelly. Bounces back from anything short of a true finisher.",
    },
    warden: {
      name: 'Tempest Warden', element: 'shock', weight: 140, speed: 0.5, radius: 18, coins: 30, threat: 12,
      color: '#00bbf9', shape: 'hex', mini: true,
      traits: { shield: { hp: 50, stun: 120 }, shieldAura: { every: 300, radius: 110, hp: 20 }, leakCost: 2 },
      desc: "Mini-boss. Hands out crackling static shields to everyone near it.",
    },

    // ---- bosses (stocks + phases: each stock lost moves to the next phase)
    grumble: {
      name: 'Grumble', element: 'fire', weight: 200, speed: 0.4, radius: 24, coins: 80, threat: 25,
      color: '#9d0208', shape: 'square', boss: true, stocks: 2, leakCost: 4,
      phases: [
        { name: 'Guarded', traits: { shield: { hp: 80, stun: 150 }, armor: { below: 30 } } },
        { name: 'Enraged', speedMult: 1.5, color: '#dc2f02',
          traits: { armor: { below: 50 }, rage: { perPercent: 0.008, max: 2 } } },
      ],
      desc: 'Boss of Breakwater Plaza. A sulking magma golem. Two stocks; loses the shield and boils over after the first.',
    },
    conductor: {
      name: 'The Conductor', element: 'shock', weight: 160, speed: 0.4, radius: 22, coins: 100, threat: 30,
      color: '#7209b7', shape: 'star', boss: true, stocks: 3, leakCost: 4,
      phases: [
        { name: 'Overture', traits: { spawner: { every: 180, type: 'blob', count: 2 }, armor: { below: 20 } } },
        { name: 'Crescendo', traits: { spawner: { every: 160, type: 'sprinter', count: 2 }, hasteAura: { radius: 120, mult: 1.4 }, armor: { below: 30 } } },
        { name: 'Finale', speedMult: 1.2, traits: { spawner: { every: 200, type: 'guard', count: 1 }, blink: { every: 240, dist: 70 }, armor: { below: 40 } } },
      ],
      desc: 'Boss. A storm sorcerer with a lightning baton. Three stocks, each one summons a nastier escort.',
    },
    gale: {
      name: 'Gale', element: 'ice', weight: 110, speed: 0.75, radius: 18, coins: 70, threat: 20,
      color: '#48cae4', shape: 'swirl', boss: true, stocks: 2, leakCost: 3, link: 'twins',
      phases: [
        { name: 'Breeze', traits: { dash: { every: 160, dur: 35, mult: 3 }, recover: { count: 2 } } },
        { name: 'Storm', speedMult: 1.3, traits: { dash: { every: 110, dur: 40, mult: 3.4 }, recover: { count: 3 }, fade: { every: 260, dur: 60 } } },
      ],
      enraged: { speedMult: 1.4, traits: { blink: { every: 180, dist: 60 } } },
      desc: 'Boss twin of frost. Fast and slippery. Furious if Ember goes down first. Hit Ember with her ice for a Shatter.',
    },
    ember: {
      name: 'Ember', element: 'fire', weight: 170, speed: 0.45, radius: 22, coins: 70, threat: 20,
      color: '#f48c06', shape: 'spike', boss: true, stocks: 2, leakCost: 3, link: 'twins',
      phases: [
        { name: 'Smolder', traits: { armor: { below: 35 }, volatile: { at: 120, radius: 90, add: 0, push: true } } },
        { name: 'Blaze', traits: { armor: { below: 45 }, jamAura: { every: 200, radius: 110, stun: 70 } } },
      ],
      enraged: { speedMult: 1.3, traits: { shield: { hp: 60, stun: 120 } } },
      desc: 'Boss twin of flame. Heavy and armored. Furious if Gale goes down first.',
    },
    sifter: {
      name: 'The Sifter', element: 'poison', weight: 150, speed: 0.45, radius: 22, coins: 90, threat: 25,
      color: '#80ed99', shape: 'jelly', boss: true, stocks: 2, leakCost: 4,
      phases: [
        { name: 'Drifting', traits: { hover: { downtime: 150 }, spawner: { every: 200, type: 'floater', count: 2 }, recover: { count: 4 } } },
        { name: 'Churning', speedMult: 1.3, traits: { hover: { downtime: 110 }, spawner: { every: 170, type: 'bouncer', count: 2 }, recover: { count: 4 }, blink: { every: 300, dist: 60 } } },
      ],
      desc: 'Boss of The Sieve. A floating bog jelly that leaks spore clouds. Hovers, so ground towers whiff: spike it down, then punish.',
    },
    tidecaller: {
      name: 'Tidecaller Moss', element: 'ice', weight: 170, speed: 0.42, radius: 22, coins: 110, threat: 28,
      color: '#2a9d8f', shape: 'shell', boss: true, stocks: 2, leakCost: 4,
      phases: [
        { name: 'Low Tide', element: 'ice', traits: { shield: { hp: 70, stun: 150, regrow: 900 }, armor: { below: 30 }, undertow: { every: 480, radius: 220 } } },
        { name: 'High Tide', element: 'shock', color: '#3a86ff', speedMult: 1.25, traits: { armor: { below: 45 }, undertow: { every: 330, radius: 300 }, healAura: { every: 240, radius: 110, amount: 15 } } },
      ],
      desc: 'Boss of Tidewheel. Ice at low tide, storm at high tide. Its undertow yanks launched allies back onto the stage.',
    },
    gardener: {
      name: 'The Gardener', element: 'poison', weight: 190, speed: 0.4, radius: 23, coins: 120, threat: 30,
      color: '#52b788', shape: 'pot', boss: true, stocks: 2, leakCost: 4,
      phases: [
        { name: 'Bloom', traits: { healAura: { every: 30, radius: 120, amount: 1 }, armor: { below: 25 } } },
        { name: 'Overgrowth', speedMult: 1.2, traits: { healAura: { every: 30, radius: 150, amount: 1.5 }, armor: { below: 35 }, spawner: { every: 240, type: 'regenerator', count: 1 } } },
      ],
      desc: 'Boss of the Glasshouse. Everything in its green aura heals 2% a second. Pull them out first, or poison them: Toxin stops healing.',
    },
    auditor: {
      name: 'The Auditor', element: 'dark', weight: 200, speed: 0.42, radius: 23, coins: 130, threat: 32,
      color: '#adb5bd', shape: 'square', boss: true, stocks: 2, leakCost: 4,
      phases: [
        { name: 'Review', traits: { shield: { hp: 80, stun: 150 }, audit: { cut: 0.15 } } },
        { name: 'Final Notice', speedMult: 1.25, traits: { audit: { cut: 0.15 }, counter: { every: 6, stun: 70 }, armor: { below: 30 } } },
      ],
      desc: 'Boss of the Ringworks offices. A hex-ink ledger mage. Each tower type that hits it does 15% less from then on. Rotate.',
    },
    rimeback: {
      name: 'Rimeback', element: 'ice', weight: 240, speed: 0.38, radius: 25, coins: 140, threat: 34,
      color: '#a2d2ff', shape: 'shell', boss: true, stocks: 2, leakCost: 4,
      phases: [
        { name: 'Frost', traits: { armor: { below: 40 }, frost: { every: 480, radius: 170, stun: 180 } } },
        { name: 'Blizzard', speedMult: 1.2, traits: { armor: { below: 50 }, frost: { every: 360, radius: 200, stun: 180 }, spawner: { every: 300, type: 'brick', count: 1 } } },
      ],
      desc: 'Boss of the Lift. A glacier beast. Very heavy. Its breath freezes nearby towers for 3 seconds every 8. Fire melts it.',
    },
    hollow_ines: {
      name: 'The Hollow Tactician', element: 'dark', weight: 160, speed: 0.5, radius: 21, coins: 150, threat: 34,
      color: '#5a189a', shape: 'cloak', boss: true, stocks: 2, leakCost: 4,
      phases: [
        { name: 'Study', traits: { shield: { hp: 60, stun: 120, regrow: 900 }, recover: { count: 2 }, adapt: { every: 300 } } },
        { name: 'Checkmate', speedMult: 1.3, traits: { recover: { count: 3 }, adapt: { every: 200 }, blink: { every: 260, dist: 60 }, fade: { every: 300, dur: 70 } } },
      ],
      desc: 'Boss of the Underdraft gate. Reads your defense: immune to whichever tower hits her most, and takes on the element that hurts her most.',
    },
    vane: {
      name: 'Marrow Vane', element: 'fire', weight: 200, speed: 0.45, radius: 26, coins: 200, threat: 45,
      color: '#8e44ad', shape: 'crown', boss: true, stocks: 3, leakCost: 4,
      phases: [
        { name: 'The Champion', element: 'fire', color: '#e85d04',
          traits: { shield: { hp: 120, stun: 150, regrow: 720 }, armor: { below: 40 }, metal: { percentScale: 0.7 } } },
        { name: 'Second Wind', element: 'shock', color: '#4cc9f0', speedMult: 1.6, weight: 140,
          traits: { counter: { every: 5, stun: 80 }, dash: { every: 140, dur: 35, mult: 3 }, resetOnce: { at: 80 }, blink: { every: 300, dist: 80 } } },
        { name: 'The Fall', element: 'dark', color: '#7b2cbf', weight: 230,
          traits: { recover: { count: 99 }, grow: { perSec: 2, max: 320 }, weightAura: { radius: 110, amount: 50 }, spawner: { every: 220, type: 'brick', count: 1 }, armor: { below: 50 } } },
      ],
      desc: 'Final boss. Three stocks, three elements: Fire, then Shock, then Dark. Shrugs off one beating, and in the last stock only a blast-line KO ends it.',
    },
  };

  // Every key gets its id; phase colors default to the base color.
  for (const id in ENEMIES) {
    const d = ENEMIES[id];
    d.id = id;
    d.traits = d.traits || {};
    if (d.leakCost) d.traits.leakCost = d.leakCost;
  }

  // ------------------------------------------------------------- helpers
  const fx = (ctx, name, x, y) => ctx && ctx.fx && ctx.fx(name, x, y);
  const d2 = (a, b) => (a.x - b.x) * (a.x - b.x) + (a.y - b.y) * (a.y - b.y);
  const isBusy = (e) => e.hitstun > 0 || e.stun > 0 || e.freeze > 0 || e.falling || e.recovering;

  function near(ctx, e, r) {
    const list = ctx.enemiesNear ? ctx.enemiesNear(e.x, e.y, r) : (ctx.enemies || []).filter((o) => d2(o, e) <= r * r);
    return list.filter((o) => o !== e && !o.dead && !o.falling);
  }
  function towersNear(ctx, e, r) {
    return (ctx.towers || []).filter((t) => d2(t, e) <= r * r);
  }

  // Active wave modifiers as objects. Accepts ctx.waveMods (engine) or an
  // array of ids (tests, tools).
  function waveMods(ctx) {
    const src = (ctx && (ctx.waveMods || (Array.isArray(ctx.mods) ? ctx.mods : null))) || [];
    return src.map((m) => (typeof m === 'string' ? (KD.WAVE_MODS && KD.WAVE_MODS[m]) || {} : m));
  }
  function modMul(ctx, key) {
    let v = 1;
    for (const m of waveMods(ctx)) if (m.enemy && m.enemy[key] != null) v *= m.enemy[key];
    return v;
  }
  function modAdd(ctx, key) {
    let v = 0;
    for (const m of waveMods(ctx)) if (m.enemy && m.enemy[key] != null) v += m.enemy[key];
    return v;
  }

  function buildTraits(def, phase, enraged) {
    const t = Object.assign({}, def.traits);
    if (def.phases) Object.assign(t, def.phases[phase].traits);
    if (enraged && def.enraged) Object.assign(t, def.enraged.traits);
    return t;
  }

  // Sets traits, colors and base stats for the current phase.
  function applyPhase(e, ctx) {
    const def = e.def;
    const ph = def.phases ? def.phases[e.phase] : null;
    const t = (e.traits = buildTraits(def, e.phase, e.enraged));
    e.phaseName = ph ? ph.name : null;
    if (ph && ph.element && !t.adapt) e.element = ph.element;
    e.color = (ph && ph.color) || def.color;
    e.baseWeight = ((ph && ph.weight) || def.weight) * modMul(ctx, 'weight') * (e.elite ? 1.35 : 1);
    e.baseSpeed = def.speed * ((ph && ph.speedMult) || 1) * modMul(ctx, 'speed') *
      (e.enraged && def.enraged ? def.enraged.speedMult || 1 : 1);
    const extra = modAdd(ctx, 'shield');
    if (t.shield || extra) {
      const hp = ((t.shield && t.shield.hp) || 0) + extra;
      e.shield = { hp, max: hp, breakStun: (t.shield && t.shield.stun) || 90, regen: !!(t.shield && t.shield.regrow), regrow: t.shield && t.shield.regrow };
    } else e.shield = null;
    e.flags = e.flags || {};
    e.flags.recover = t.recover ? t.recover.count : 0;
    e.flags.hover = !!t.hover;
    e.resetUsed = false;
    e.weight = e.baseWeight * (e.cfgWeight || 1);
    e.speed = e.baseSpeed * (e.cfgSpeed || 1);
  }

  // --------------------------------------------------------------- create
  let nextId = 1;
  function create(typeId, ctx, opts) {
    opts = opts || {};
    const def = ENEMIES[typeId] || ENEMIES.blob;
    const e = {
      id: nextId++,
      type: def.id, def, name: def.name,
      pathDist: opts.pathDist || 0,
      percent: modAdd(ctx, 'startPercent'),
      radius: def.radius * (opts.elite ? 1.2 : 1),
      coins: Math.round(def.coins * modMul(ctx, 'coins') * (opts.elite ? 3 : 1)),
      stocks: def.stocks || 1,
      phase: 0, enraged: false,
      elite: !!opts.elite, boss: !!def.boss, mini: !!def.mini,
      hits: 0, lastHitFrame: -9999, t: 0,
      buffs: {}, flags: {}, kd: {},
      hitstun: 0, stun: 0, freeze: 0, invuln: 0, airborne: false,
    };
    applyPhase(e, ctx);
    // elemental tides (wave modifiers with infuse) give the whole wave one element
    for (const m of waveMods(ctx)) if (m.infuse && !def.boss) { e.element = m.infuse; e.infused = true; }
    // The engine pays coins from def.coins; give elites and bounty waves
    // their own def copy so the payout is right.
    if (e.coins !== def.coins) e.def = Object.assign(Object.create(def), { coins: e.coins });
    if (ctx && ctx.pointAt) { const p = ctx.pointAt(e.pathDist); e.x = p.x; e.y = p.y; }
    if (opts.x != null) { e.x = opts.x; e.y = opts.y; }
    return e;
  }

  // Short-lived buffs that auras refresh every frame.
  function buff(target, key, value, frame) {
    const b = target.buffs && target.buffs[key];
    if (!target.buffs) target.buffs = {};
    if (b && b.until >= frame) b.value = Math.max(b.value, value);
    else target.buffs[key] = { value, until: frame + 1 };
    target.buffs[key].until = frame + 1;
  }
  const buffVal = (e, key, frame, dflt) => {
    const b = e.buffs && e.buffs[key];
    return b && b.until >= frame ? b.value : dflt;
  };

  // --------------------------------------------------------------- update
  function update(e, ctx) {
    if (e.dead || !e.traits) return;
    const f = ctx.frame != null ? ctx.frame : e.t;
    const t = e.traits;
    // The engine scales speed and weight by run settings after create();
    // remember that ratio once so per-frame rewrites keep it.
    if (e.cfgSpeed == null) {
      e.cfgSpeed = e.baseSpeed ? e.speed / e.baseSpeed : 1;
      e.cfgWeight = e.baseWeight ? e.weight / e.baseWeight : 1;
    }
    e.t++;
    const busy = isBusy(e);
    const every = (n, off) => (e.t + (off || 0)) % n === 0;
    let speedMult = buffVal(e, 'haste', f, 1);
    let invisible = false;

    if (t.grow) {
      e.baseWeight = Math.min(t.grow.max, e.baseWeight + t.grow.perSec / 60);
      e.radius = e.def.radius * Math.min(1.5, 0.8 + 0.2 * (e.baseWeight / e.def.weight));
    }

    // hops and hovering make the enemy airborne (ground strikers whiff)
    let lifted = false;
    if (t.jump && !busy) {
      const ph = e.t % t.jump.every;
      if (ph < t.jump.air) { lifted = true; e.hop = Math.sin((ph / t.jump.air) * Math.PI); speedMult *= 1.3; }
      else e.hop = 0;
    } else e.hop = 0;
    if (t.hover) {
      if (e.grounded > 0) e.grounded--;
      else if (!e.stun) lifted = true;
    }
    if (e.hitstun <= 0) e.airborne = lifted;
    e.hovering = !!(t.hover && lifted);

    if (t.dash && !busy) {
      e.dashing = e.t % t.dash.every < t.dash.dur;
      if (e.dashing) speedMult *= t.dash.mult;
    } else e.dashing = false;

    if (t.rage) speedMult *= Math.min(t.rage.max, 1 + e.percent * t.rage.perPercent);

    e.faded = !!(t.fade && e.t % t.fade.every >= t.fade.every - t.fade.dur);
    if (e.faded) invisible = true;
    e.burrowed = !!(t.burrow && !busy && e.t % t.burrow.every >= t.burrow.every - t.burrow.dur);
    if (e.burrowed) { invisible = true; speedMult *= t.burrow.mult; }
    if (invisible) e.invuln = Math.max(e.invuln || 0, 2);

    e.reflecting = !!(t.reflect && e.t % (t.reflect.on + t.reflect.off) < t.reflect.on);

    // healing over time
    const regen = (t.regen ? t.regen.perSec : 0) + modAdd(ctx, 'regen');
    const delay = t.regen ? t.regen.delay : 90;
    if (regen && f - e.lastHitFrame > delay && e.percent > 0) e.percent = Math.max(0, e.percent - regen / 60);

    // shields with regrow come back after a while
    if (e.shield && e.shield.regrow) {
      if (e.shield.hp <= 0) {
        if (e.shieldDownAt == null) e.shieldDownAt = f;
        else if (f - e.shieldDownAt > e.shield.regrow) {
          e.shield.hp = e.shield.max; e.shieldDownAt = null;
          fx(ctx, 'shieldUp', e.x, e.y);
        }
      }
    }

    // one-time % reset (final boss second wind)
    if (t.resetOnce && !e.resetUsed && e.percent >= t.resetOnce.at) {
      e.resetUsed = true;
      e.percent = 0;
      fx(ctx, 'heal', e.x, e.y);
      if (ctx.text) ctx.text('SECOND WIND!', e.x, e.y - 30, '#c77dff');
    }

    // ---- active abilities
    if (t.blink && !busy && every(t.blink.every, 30)) {
      const lim = ctx.pathLength ? ctx.pathLength - 60 : Infinity;
      fx(ctx, 'blinkOut', e.x, e.y);
      e.pathDist = Math.min(lim, Math.max(e.pathDist, e.pathDist + t.blink.dist));
      if (ctx.pointAt) { const p = ctx.pointAt(e.pathDist); e.x = p.x; e.y = p.y; }
      fx(ctx, 'blinkIn', e.x, e.y);
    }
    if (t.healAura && every(t.healAura.every)) {
      for (const o of near(ctx, e, t.healAura.radius)) o.percent = Math.max(0, o.percent - t.healAura.amount);
      fx(ctx, 'heal', e.x, e.y);
      e.pulse = 20;
    }
    if (t.weightAura) for (const o of near(ctx, e, t.weightAura.radius)) buff(o, 'weight', t.weightAura.amount, f);
    if (t.hasteAura) for (const o of near(ctx, e, t.hasteAura.radius)) buff(o, 'haste', t.hasteAura.mult, f);
    if (t.shieldAura && every(t.shieldAura.every)) {
      for (const o of near(ctx, e, t.shieldAura.radius)) {
        if (o.def && (o.def.boss || o.def.mini)) continue;
        if (!o.shield || o.shield.hp <= 0) o.shield = { hp: t.shieldAura.hp, max: t.shieldAura.hp, breakStun: 60 };
      }
      fx(ctx, 'shieldUp', e.x, e.y);
      e.pulse = 20;
    }
    if (t.jamAura && every(t.jamAura.every, 60)) {
      for (const tw of towersNear(ctx, e, t.jamAura.radius)) ctx.stunTower && ctx.stunTower(tw, t.jamAura.stun);
      fx(ctx, 'jam', e.x, e.y);
      e.pulse = 20;
    }
    if (t.frost && every(t.frost.every, 120)) {
      for (const tw of towersNear(ctx, e, t.frost.radius)) ctx.stunTower && ctx.stunTower(tw, t.frost.stun);
      fx(ctx, 'frost', e.x, e.y);
      if (ctx.text) ctx.text('FROST BREATH', e.x, e.y - 30, '#bde0fe');
      e.pulse = 30;
    }
    if (t.adapt && every(t.adapt.every) && e.hitByEl) {
      let bestEl = null, ne = 0;
      for (const k in e.hitByEl) if (e.hitByEl[k] > ne) { ne = e.hitByEl[k]; bestEl = k; }
      if (bestEl && bestEl !== e.element) {
        e.element = bestEl;
        const E = KD.ELEMENTS && KD.ELEMENTS[bestEl];
        if (ctx.text && E) ctx.text('ATTUNED: ' + E.name.toUpperCase(), e.x, e.y - 48, E.color);
      }
    }
    if (t.adapt && every(t.adapt.every) && e.hitBy) {
      let best = null, n = 0;
      for (const k in e.hitBy) if (e.hitBy[k] > n) { n = e.hitBy[k]; best = k; }
      if (best && best !== e.immuneTo) {
        e.immuneTo = best;
        const name = (KD.TOWERS && KD.TOWERS[best] && KD.TOWERS[best].name) || best;
        if (ctx.text) ctx.text('ADAPTED: ' + name.toUpperCase(), e.x, e.y - 34, '#c77dff');
      }
    }
    if (t.undertow && every(t.undertow.every, 90)) {
      // yank launched allies back toward the path and cancel their flight
      for (const o of near(ctx, e, t.undertow.radius)) {
        if (!(o.hitstun > 0) || !ctx.pointAt) continue;
        const home = ctx.pointAt(o.pathDist);
        o.vx = (home.x - o.x) * 0.06; o.vy = (home.y - o.y) * 0.06;
        o.hitstun = Math.min(o.hitstun, 15);
      }
      fx(ctx, 'undertow', e.x, e.y);
      if (ctx.text) ctx.text('UNDERTOW', e.x, e.y - 30, '#90e0ef');
      e.pulse = 30;
    }
    if (t.spawner && !busy && every(t.spawner.every, 20) && ctx.spawn) {
      for (let i = 0; i < t.spawner.count; i++)
        ctx.spawn(t.spawner.type, { pathDist: Math.max(0, e.pathDist - 18 - i * 16) });
      fx(ctx, 'spawn', e.x, e.y);
    }

    // %-triggered changes
    if (t.split && e.percent >= t.split.at && ctx.spawn) {
      const keep = e.percent * t.split.keepPercent;
      for (let i = 0; i < t.split.count; i++)
        ctx.spawn(t.split.into, { pathDist: Math.max(0, e.pathDist + (i - 1) * 14), percent: keep, x: e.x + (i - 1) * 10, y: e.y });
      fx(ctx, 'split', e.x, e.y);
      e.dead = true; // replaced by its pieces, no KO reward
      return;
    }
    if (t.volatile && e.percent >= t.volatile.at && !e.popped) {
      e.popped = true;
      for (const o of near(ctx, e, t.volatile.radius)) {
        o.percent += t.volatile.add;
        if (t.volatile.push) o.pathDist = o.pathDist + 40;
      }
      fx(ctx, 'explode', e.x, e.y);
      if (ctx.shake) ctx.shake(5);
      if (!e.boss && ctx.hit) ctx.hit(e, { damage: 25, kbGrowth: 120, baseKb: 40, angle: -Math.PI / 2, ignoreArmor: true, source: 'explosion' });
    }

    if (e.pulse) e.pulse--;
    e.weight = (e.baseWeight + buffVal(e, 'weight', f, 0)) * e.cfgWeight;
    e.speed = e.baseSpeed * speedMult * e.cfgSpeed;
  }

  // ------------------------------------------------------------ modifyHit
  function modifyHit(e, hit, ctx) {
    const t = e.traits || {};
    const f = ctx && ctx.frame != null ? ctx.frame : e.t;
    if (e.burrowed) return null;
    hit = Object.assign({}, hit);

    if (e.reflecting && (hit.ranged || hit.projectile)) {
      fx(ctx, 'reflect', e.x, e.y);
      if (hit.tower && ctx.stunTower) ctx.stunTower(hit.tower, t.reflect.stun);
      return null;
    }

    e.hits = (e.hits || 0) + 1;
    e.lastHitFrame = f;

    if (t.counter && e.hits % t.counter.every === 0 && !(e.stun > 0) && hit.source !== 'explosion') {
      fx(ctx, 'counter', e.x, e.y);
      if (ctx.text) ctx.text('PARRY!', e.x, e.y - 26, '#ff4d6d');
      if (hit.tower && ctx.stunTower) ctx.stunTower(hit.tower, t.counter.stun);
      e.pulse = 15;
      return null;
    }

    // adaptive bosses: track which striker types hit them
    const ttype = hit.tower && (hit.tower.type || (hit.tower.def && hit.tower.def.id));
    if (t.adapt && hit.tower && KD.Elemental) {
      const te = KD.Elemental.towerElement(hit.tower);
      if (te) { e.hitByEl = e.hitByEl || {}; e.hitByEl[te.el] = (e.hitByEl[te.el] || 0) + 1; }
    }
    if (ttype && (t.audit || t.adapt)) {
      e.hitBy = e.hitBy || {};
      const n = e.hitBy[ttype] || 0;
      e.hitBy[ttype] = n + 1;
      if (t.adapt && e.immuneTo === ttype) {
        fx(ctx, 'block', e.x, e.y);
        if (ctx.text && e.hits % 6 === 1) ctx.text('IMMUNE', e.x, e.y - 26, '#c77dff');
        return null;
      }
      if (t.audit && n > 0) hit.damage = (hit.damage || 0) * (1 - t.audit.cut);
    }

    // a spike knocks hovering bosses out of the air for a while
    if (hit.spike && t.hover) e.grounded = t.hover.downtime;

    if (hit.ranged || hit.projectile) hit.shieldMult = (hit.shieldMult || 1) * 2;
    let pct = modMul(ctx, 'percentScale');
    if (t.metal) pct *= t.metal.percentScale;
    if (pct !== 1) hit.damage = (hit.damage || 0) * pct;

    const shieldUp = e.shield && e.shield.hp > 0 && !hit.ignoreShield;
    if (!shieldUp && t.armor && e.percent < t.armor.below && !hit.ignoreArmor && !hit.spike) {
      hit.noKb = true;
      fx(ctx, 'armor', e.x, e.y);
    }
    return hit;
  }

  // ------------------------------------------------------------------ KO
  function onKO(e, ctx) {
    const def = e.def;
    const cargo = def.traits && def.traits.cargo;
    if (cargo && ctx.spawn) {
      for (let i = 0; i < cargo.count; i++) ctx.spawn(cargo.type, { pathDist: Math.max(0, e.pathDist - i * 14) });
    }
    if (e.stocks > 1) {
      e.stocks--;
      if (def.phases) e.phase = Math.min(def.phases.length - 1, e.phase + 1);
      e.hits = 0;
      e.popped = false;
      e.shieldDownAt = null;
      e.pathDist = Math.max(0, e.pathDist - 120); // drops back in a little behind
      applyPhase(e, ctx);
      fx(ctx, 'respawn', e.x, e.y);
      if (ctx.text && e.phaseName) ctx.text(e.phaseName.toUpperCase(), e.x, e.y - 44, '#ffd166');
      if (def.phases && ctx.bossPhase) ctx.bossPhase(e.phase + 1, e);
      return true;
    }
    e.dead = true;
    if (def.link) enrageLinked(e, ctx);
    return false;
  }

  function enrageLinked(e, ctx) {
    for (const o of ctx.enemies || []) {
      if (o !== e && !o.dead && o.def && o.def.link === e.def.link && !o.enraged) {
        o.enraged = true;
        applyPhase(o, ctx);
        o.invuln = 60;
        fx(ctx, 'enrage', o.x, o.y);
        if (ctx.text) ctx.text('ENRAGED!', o.x, o.y - 40, '#ff4d6d');
      }
    }
  }

  function onLeak(e) {
    const base = (e.traits && e.traits.leakCost) || (e.def.traits && e.def.traits.leakCost) || 1;
    return base * (e.elite ? 2 : 1);
  }

  KD.ENEMIES = ENEMIES;
  KD.EnemyAI = { create, update, modifyHit, onKO, onLeak, applyPhase };
})();

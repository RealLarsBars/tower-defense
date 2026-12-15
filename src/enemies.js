// Knockout Defense: enemy roster and behaviour.
//
// Everything here is data plus small pure-ish hooks. The engine owns movement
// along the path, knockback physics and rendering order; it calls into
// KD.EnemyAI at these points:
//
//   KD.EnemyAI.create(typeId, ctx, opts)  -> new enemy object
//   KD.EnemyAI.update(e, ctx)             once per frame, before movement
//   KD.EnemyAI.modifyHit(e, hit, ctx)     before a hit lands; returns the hit
//                                         (maybe changed) or null if blocked
//   KD.EnemyAI.afterHit(e, hit, ctx)      after % and knockback are applied
//   KD.EnemyAI.onKO(e, ctx)               true = enemy respawns (boss stock)
//   KD.EnemyAI.onLeak(e, ctx)             returns stocks the player loses
//
// Hit fields this file reads or sets:
//   damage, kbGrowth, baseKb, angle, tower, ranged, low   (set by towers)
//   kbScale      multiply final knockback (default 1)
//   percentScale multiply % added (default 1)
//   noStun       true = no hitstun from this hit (super armor)
//
// Enemy fields the engine should respect:
//   speed * speedMult   walking speed this frame
//   weight              effective weight this frame (buffs included)
//   untargetable        towers can't pick this enemy as a target
//   invuln              frames of invulnerability (modifyHit already blocks)
//   removed             take out of play now, no KO reward (e.g. after split)
//   airborne            mid-jump: hits flagged `low` miss
//   returning           floater is flying itself home; skip normal return
//
// ctx (from the engine): frame, rng(), spawn(type, opts), enemiesNear(x,y,r),
// stunTower(tower, frames), pointAt(pathDist), pathLength, mods, fx(name,x,y),
// optional: enemies (array), towersNear(x,y,r), hit(enemy, hit).
//
// All designs are original.

(function () {
  const KD = (window.KD = window.KD || {});

  // ---------------------------------------------------------------- roster
  // weight: like a fighter's weight, 100 = average. Higher = launched less.
  // speed: path pixels per frame at 60 fps. threat: wave budget cost.
  const ENEMIES = {
    // ---- the basics (from PLAN.md)
    blob: {
      name: 'Blob', weight: 70, speed: 0.9, radius: 11, coins: 3, threat: 1,
      color: '#7bd389', shape: 'blob',
      desc: 'A wobbly walker. Builds % fast, flies far.',
    },
    brick: {
      name: 'Brick', weight: 150, speed: 0.5, radius: 15, coins: 6, threat: 3,
      color: '#c0754a', shape: 'square',
      desc: 'Slow and heavy. Needs a lot of % before it budges.',
    },
    bouncer: {
      name: 'Bouncer', weight: 75, speed: 1.0, radius: 10, coins: 4, threat: 2,
      color: '#f2c14e', shape: 'spring',
      traits: { jump: { every: 100, air: 34 } },
      desc: 'Hops every couple of seconds. Low hits whiff while it is airborne.',
    },
    guard: {
      name: 'Guard', weight: 100, speed: 0.75, radius: 13, coins: 5, threat: 3,
      color: '#5b8def', shape: 'hex',
      traits: { shield: { hp: 30, stun: 110 } },
      desc: 'Holds up a shield. Break it and the Guard is dizzy for a while.',
    },
    floater: {
      name: 'Floater', weight: 60, speed: 0.8, radius: 11, coins: 4, threat: 2,
      color: '#c9a7f5', shape: 'balloon',
      traits: { recover: { speed: 3.2 } },
      desc: 'Light, but floats straight back to the path unless you launch it out.',
    },
    armored: {
      name: 'Armored', weight: 130, speed: 0.6, radius: 14, coins: 7, threat: 4,
      color: '#8a9aa8', shape: 'shell',
      traits: { armor: { below: 25 } },
      desc: 'Super armor: shrugs off knockback until it reaches 25%.',
    },

    // ---- new regulars
    sprinter: {
      name: 'Sprinter', weight: 65, speed: 0.9, radius: 9, coins: 4, threat: 2,
      color: '#ff7a59', shape: 'arrow',
      traits: { dash: { every: 150, dur: 40, mult: 3.2 } },
      desc: 'Bursts forward in short dashes. Catch it between them.',
    },
    mender: {
      name: 'Mender', weight: 85, speed: 0.7, radius: 12, coins: 6, threat: 3,
      color: '#6fe3d1', shape: 'cross',
      traits: { healAura: { every: 90, radius: 80, amount: 12 } },
      desc: 'Pulses a soothing wave that knocks 12% off nearby allies.',
    },
    anchor: {
      name: 'Anchor', weight: 120, speed: 0.6, radius: 13, coins: 6, threat: 3,
      color: '#3d5a80', shape: 'anchor',
      traits: { weightAura: { radius: 70, amount: 40 } },
      desc: 'Makes everything nearby 40 weight heavier. Launch it first.',
    },
    splitter: {
      name: 'Splitter', weight: 90, speed: 0.75, radius: 13, coins: 4, threat: 3,
      color: '#9bc53d', shape: 'blob2',
      traits: { split: { at: 60, into: 'bit', count: 3, keepPercent: 0.5 } },
      desc: 'At 60% it pops into three Bits, each keeping half its %.',
    },
    bit: {
      name: 'Bit', weight: 45, speed: 1.15, radius: 7, coins: 1, threat: 0.5,
      color: '#c3e88d', shape: 'blob',
      desc: 'Tiny and quick. Flies a mile if you touch it.',
    },
    berserker: {
      name: 'Berserker', weight: 95, speed: 0.6, radius: 12, coins: 6, threat: 3,
      color: '#e63946', shape: 'spike',
      traits: { rage: { perPercent: 0.012, max: 2.6 } },
      desc: 'Gets faster the more % it has. Finish what you start.',
    },
    shade: {
      name: 'Shade', weight: 70, speed: 0.85, radius: 11, coins: 5, threat: 3,
      color: '#4a4e69', shape: 'ghost',
      traits: { fade: { every: 200, dur: 80 } },
      desc: 'Fades out now and then. Towers cannot target it while faded.',
    },
    mole: {
      name: 'Mole', weight: 90, speed: 0.7, radius: 12, coins: 5, threat: 3,
      color: '#8d6e63', shape: 'dome',
      traits: { burrow: { every: 260, dur: 70, mult: 2.2 } },
      desc: 'Burrows underground and speeds ahead, untouchable until it surfaces.',
    },
    mirror: {
      name: 'Prism', weight: 95, speed: 0.7, radius: 12, coins: 6, threat: 3,
      color: '#bde0fe', shape: 'diamond',
      traits: { reflect: { on: 180, off: 120, stun: 45 } },
      desc: 'While it glows, ranged shots bounce back and jam the shooter.',
    },
    ferry: {
      name: 'Ferry', weight: 140, speed: 0.55, radius: 16, coins: 8, threat: 4,
      color: '#f4a261', shape: 'barrel',
      traits: { cargo: { type: 'blob', count: 3 } },
      desc: 'Carries three Blobs. KO it and they hop off where it fell.',
    },
    popper: {
      name: 'Popper', weight: 80, speed: 0.8, radius: 12, coins: 4, threat: 2,
      color: '#ffb4a2', shape: 'bomb',
      traits: { volatile: { at: 90, radius: 75, add: 30 } },
      desc: 'Explodes at 90%, adding 30% to everything nearby. Use it.',
    },
    jammer: {
      name: 'Jammer', weight: 85, speed: 0.7, radius: 12, coins: 7, threat: 4,
      color: '#b5179e', shape: 'antenna',
      traits: { jamAura: { every: 240, radius: 95, stun: 60 } },
      desc: 'Every few seconds it scrambles nearby towers for a second.',
    },
    chrome: {
      name: 'Chrome', weight: 115, speed: 0.75, radius: 12, coins: 7, threat: 4,
      color: '#d9d9d9', shape: 'gem',
      traits: { metal: { percentScale: 0.55 } },
      desc: 'Polished alloy. Takes only about half the % from each hit.',
    },
    regenerator: {
      name: 'Knitter', weight: 90, speed: 0.75, radius: 12, coins: 5, threat: 3,
      color: '#90be6d', shape: 'swirl',
      traits: { regen: { perSec: 6, delay: 90 } },
      desc: 'Heals 6% per second if left alone for a moment. Keep the pressure on.',
    },
    brute: {
      name: 'Brute', weight: 170, speed: 0.45, radius: 18, coins: 10, threat: 6,
      color: '#6d597a', shape: 'square',
      traits: { leakCost: 2, armor: { below: 15 } },
      desc: 'Huge. Costs 2 stocks if it reaches the base.',
    },

    // ---- mini-bosses (one per act, mid-act)
    ironclad: {
      name: 'Ironclad', weight: 180, speed: 0.45, radius: 20, coins: 30, threat: 12,
      color: '#577590', shape: 'shell', mini: true,
      traits: { shield: { hp: 90, stun: 150, regrow: 900 }, armor: { below: 40 }, leakCost: 2 },
      desc: 'Mini-boss. A walking wall: big shield that grows back, armor until 40%.',
    },
    hive: {
      name: 'Hive Mother', weight: 150, speed: 0.4, radius: 20, coins: 30, threat: 12,
      color: '#ee9b00', shape: 'hive', mini: true,
      traits: { spawner: { every: 150, type: 'bit', count: 2 }, leakCost: 2 },
      desc: 'Mini-boss. Leaves a trail of Bits behind her.',
    },
    duelist: {
      name: 'Duelist', weight: 100, speed: 0.7, radius: 15, coins: 30, threat: 12,
      color: '#d62828', shape: 'blade', mini: true,
      traits: { counter: { every: 4, stun: 90 }, dash: { every: 200, dur: 30, mult: 3 }, leakCost: 2 },
      desc: 'Mini-boss. Parries every 4th hit and stuns the tower that threw it.',
    },
    rubber: {
      name: 'Rubber Titan', weight: 120, speed: 0.55, radius: 19, coins: 30, threat: 12,
      color: '#f15bb5', shape: 'blob2', mini: true,
      traits: { recover: { speed: 4.5 }, jump: { every: 140, air: 40 }, regen: { perSec: 4, delay: 120 }, leakCost: 2 },
      desc: 'Mini-boss. Bounces back from anything short of a true finisher.',
    },
    warden: {
      name: 'Warden', weight: 140, speed: 0.5, radius: 18, coins: 30, threat: 12,
      color: '#00bbf9', shape: 'hex', mini: true,
      traits: { shield: { hp: 50, stun: 120 }, shieldAura: { every: 300, radius: 110, hp: 20 }, leakCost: 2 },
      desc: 'Mini-boss. Hands out shields to everyone near it.',
    },

    // ---- bosses (stocks + phases: each stock lost moves to the next phase)
    bruiser: {
      name: 'Big Bruiser', weight: 200, speed: 0.4, radius: 24, coins: 80, threat: 25,
      color: '#9d0208', shape: 'square', boss: true, stocks: 2, leakCost: 4,
      phases: [
        { name: 'Guarded', traits: { shield: { hp: 80, stun: 150 }, armor: { below: 30 } } },
        { name: 'Enraged', speedMult: 1.5, color: '#dc2f02',
          traits: { armor: { below: 50 }, rage: { perPercent: 0.008, max: 2 } } },
      ],
      desc: 'Boss. Two stocks. Loses the shield and gets angry after the first.',
    },
    conductor: {
      name: 'The Conductor', weight: 160, speed: 0.4, radius: 22, coins: 100, threat: 30,
      color: '#7209b7', shape: 'star', boss: true, stocks: 3, leakCost: 4,
      phases: [
        { name: 'Overture', traits: { spawner: { every: 180, type: 'blob', count: 2 }, armor: { below: 20 } } },
        { name: 'Crescendo', traits: { spawner: { every: 160, type: 'sprinter', count: 2 }, hasteAura: { radius: 120, mult: 1.4 }, armor: { below: 30 } } },
        { name: 'Finale', speedMult: 1.2, traits: { spawner: { every: 200, type: 'guard', count: 1 }, blink: { every: 240, dist: 70 }, armor: { below: 40 } } },
      ],
      desc: 'Boss. Three stocks, each one summons a nastier escort.',
    },
    gale: {
      name: 'Gale', weight: 110, speed: 0.75, radius: 18, coins: 70, threat: 20,
      color: '#48cae4', shape: 'swirl', boss: true, stocks: 2, leakCost: 3, link: 'twins',
      phases: [
        { name: 'Breeze', traits: { dash: { every: 160, dur: 35, mult: 3 }, recover: { speed: 3.5 } } },
        { name: 'Storm', speedMult: 1.3, traits: { dash: { every: 110, dur: 40, mult: 3.4 }, recover: { speed: 4.5 }, fade: { every: 260, dur: 60 } } },
      ],
      enraged: { speedMult: 1.4, traits: { blink: { every: 180, dist: 60 } } },
      desc: 'Boss twin. Fast and slippery. Furious if Ember goes down first.',
    },
    ember: {
      name: 'Ember', weight: 170, speed: 0.45, radius: 22, coins: 70, threat: 20,
      color: '#f48c06', shape: 'spike', boss: true, stocks: 2, leakCost: 3, link: 'twins',
      phases: [
        { name: 'Smolder', traits: { armor: { below: 35 }, volatile: { at: 120, radius: 90, add: 0, push: true } } },
        { name: 'Blaze', traits: { armor: { below: 45 }, jamAura: { every: 200, radius: 110, stun: 70 } } },
      ],
      enraged: { speedMult: 1.3, traits: { shield: { hp: 60, stun: 120 } } },
      desc: 'Boss twin. Heavy and armored. Furious if Gale goes down first.',
    },
    champion: {
      name: 'The Undefeated', weight: 190, speed: 0.45, radius: 26, coins: 200, threat: 45,
      color: '#ffd166', shape: 'crown', boss: true, stocks: 3, leakCost: 4,
      phases: [
        { name: 'Iron Form', color: '#adb5bd',
          traits: { shield: { hp: 120, stun: 150, regrow: 720 }, armor: { below: 40 }, metal: { percentScale: 0.7 } } },
        { name: 'Storm Form', color: '#4cc9f0', speedMult: 1.6, weight: 130,
          traits: { counter: { every: 5, stun: 80 }, dash: { every: 140, dur: 35, mult: 3 }, blink: { every: 300, dist: 80 }, recover: { speed: 4 } } },
        { name: 'Titan Form', color: '#ef476f', weight: 230,
          traits: { grow: { perSec: 2, max: 320 }, weightAura: { radius: 110, amount: 50 }, spawner: { every: 220, type: 'brick', count: 1 }, armor: { below: 50 } } },
      ],
      desc: 'Final boss. Three stocks, three forms. Never been knocked out.',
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
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const dist2 = (a, b) => (a.x - b.x) * (a.x - b.x) + (a.y - b.y) * (a.y - b.y);
  const fx = (ctx, name, x, y) => ctx.fx && ctx.fx(name, x, y);

  function near(ctx, e, r) {
    if (ctx.enemiesNear) return ctx.enemiesNear(e.x, e.y, r).filter((o) => o !== e && !o.dead);
    if (ctx.enemies) return ctx.enemies.filter((o) => o !== e && !o.dead && dist2(o, e) <= r * r);
    return [];
  }

  // Current traits: base traits, or the boss phase's traits, plus enrage.
  function traitsOf(e) {
    return e.traits;
  }

  function buildTraits(def, phase, enraged) {
    const t = Object.assign({}, def.phases ? {} : def.traits);
    if (def.phases) Object.assign(t, def.traits, def.phases[phase].traits);
    if (enraged && def.enraged) Object.assign(t, def.enraged.traits);
    return t;
  }

  function modStat(ctx, key) {
    let m = 1;
    const mods = (ctx && ctx.mods) || [];
    for (const id of mods) {
      const mod = KD.WAVE_MODS && KD.WAVE_MODS[id];
      if (mod && mod.enemy && mod.enemy[key] != null) m *= mod.enemy[key];
    }
    return m;
  }
  function modAdd(ctx, key) {
    let s = 0;
    const mods = (ctx && ctx.mods) || [];
    for (const id of mods) {
      const mod = KD.WAVE_MODS && KD.WAVE_MODS[id];
      if (mod && mod.enemy && mod.enemy[key] != null) s += mod.enemy[key];
    }
    return s;
  }

  function applyPhase(e, ctx) {
    const def = e.def;
    const ph = def.phases ? def.phases[e.phase] : null;
    e.traits = buildTraits(def, e.phase, e.enraged);
    e.phaseName = ph ? ph.name : null;
    e.color = (ph && ph.color) || def.color;
    e.baseWeight = ((ph && ph.weight) || def.weight) * modStat(ctx, 'weight') * (e.elite ? 1.35 : 1);
    e.baseSpeed = def.speed * ((ph && ph.speedMult) || 1) * modStat(ctx, 'speed') *
      (e.enraged && def.enraged ? def.enraged.speedMult || 1 : 1);
    const sh = e.traits.shield;
    const extra = modAdd(ctx, 'shield');
    if (sh || extra) {
      const hp = ((sh && sh.hp) || 0) + extra;
      e.shield = { hp, max: hp, stun: (sh && sh.stun) || 90, regrow: sh && sh.regrow };
    } else e.shield = null;
    e.weight = e.baseWeight;
    e.speed = e.baseSpeed;
  }

  // --------------------------------------------------------------- create
  function create(typeId, ctx, opts) {
    opts = opts || {};
    const def = ENEMIES[typeId] || ENEMIES.blob;
    const startPct = modAdd(ctx, 'startPercent');
    const e = {
      id: (create._n = (create._n || 0) + 1),
      type: def.id,
      def,
      name: def.name,
      pathDist: opts.pathDist || 0,
      x: 0, y: 0, vx: 0, vy: 0,
      percent: opts.percent != null ? opts.percent : startPct,
      radius: def.radius * (opts.elite ? 1.2 : 1),
      coins: Math.round(def.coins * modStat(ctx, 'coins') * (opts.elite ? 3 : 1)),
      stun: 0, freeze: 0, invuln: opts.invuln || 0,
      airborne: false, untargetable: false, returning: false,
      removed: false, dead: false,
      speedMult: 1,
      stocks: def.stocks || 1,
      phase: 0,
      enraged: false,
      elite: !!opts.elite,
      boss: !!def.boss, mini: !!def.mini,
      hits: 0, lastHitFrame: -9999,
      t: 0, // frames alive
      seed: Math.random() * 1000,
      buffs: {},
    };
    applyPhase(e, ctx);
    if (ctx && ctx.pointAt) {
      const p = ctx.pointAt(e.pathDist);
      e.x = p.x; e.y = p.y;
    }
    if (opts.x != null) { e.x = opts.x; e.y = opts.y; }
    return e;
  }

  // buff: a value that lasts a couple of frames unless refreshed by an aura
  function buff(target, key, value, frame, combine) {
    const b = target.buffs[key];
    if (b && b.until >= frame) b.value = combine(b.value, value);
    else target.buffs[key] = { value, until: frame + 1 };
    target.buffs[key].until = frame + 1;
  }
  function buffVal(e, key, frame, dflt) {
    const b = e.buffs[key];
    return b && b.until >= frame ? b.value : dflt;
  }

  // --------------------------------------------------------------- update
  function update(e, ctx) {
    if (e.dead || e.removed) return;
    const f = ctx.frame != null ? ctx.frame : e.t;
    const t = e.traits;
    e.t++;
    if (e.invuln > 0) e.invuln--;
    const busy = e.stun > 0 || e.freeze > 0 || e.falling;
    const every = (n, offset) => (e.t + (offset || 0)) % n === 0;

    // ---- stats from buffs and traits
    let weight = e.baseWeight + buffVal(e, 'weight', f, 0);
    let speedMult = buffVal(e, 'haste', f, 1);
    e.untargetable = false;
    e.airborne = false;
    e.reflecting = false;

    if (t.grow) {
      e.baseWeight = Math.min(t.grow.max, e.baseWeight + t.grow.perSec / 60);
      weight = e.baseWeight + buffVal(e, 'weight', f, 0);
      e.radius = e.def.radius * (0.8 + 0.2 * e.baseWeight / e.def.weight);
    }

    if (t.jump && !busy) {
      const ph = e.t % t.jump.every;
      if (ph < t.jump.air) {
        e.airborne = true;
        e.hop = Math.sin((ph / t.jump.air) * Math.PI);
        speedMult *= 1.3;
      } else e.hop = 0;
    } else e.hop = 0;

    if (t.dash && !busy) {
      e.dashing = e.t % t.dash.every < t.dash.dur;
      if (e.dashing) speedMult *= t.dash.mult;
    } else e.dashing = false;

    if (t.rage) speedMult *= Math.min(t.rage.max, 1 + e.percent * t.rage.perPercent);

    if (t.fade) {
      e.faded = e.t % t.fade.every >= t.fade.every - t.fade.dur;
      if (e.faded) e.untargetable = true;
    } else e.faded = false;

    if (t.burrow && !busy) {
      e.burrowed = e.t % t.burrow.every >= t.burrow.every - t.burrow.dur;
      if (e.burrowed) { e.untargetable = true; speedMult *= t.burrow.mult; }
    } else e.burrowed = false;

    if (t.reflect) e.reflecting = e.t % (t.reflect.on + t.reflect.off) < t.reflect.on;

    if (t.regen && f - e.lastHitFrame > t.regen.delay && e.percent > 0)
      e.percent = Math.max(0, e.percent - t.regen.perSec / 60);
    const modRegen = modAdd(ctx, 'regen');
    if (modRegen && f - e.lastHitFrame > 90 && e.percent > 0)
      e.percent = Math.max(0, e.percent - modRegen / 60);

    if (e.shield && e.shield.broken && e.shield.regrow && f - e.shield.brokenAt > e.shield.regrow) {
      e.shield.hp = e.shield.max; e.shield.broken = false;
      fx(ctx, 'shieldUp', e.x, e.y);
    }

    // ---- actions
    if (t.blink && !busy && every(t.blink.every, 30)) {
      const lim = ctx.pathLength ? ctx.pathLength - 40 : Infinity;
      fx(ctx, 'blinkOut', e.x, e.y);
      e.pathDist = Math.min(lim, e.pathDist + t.blink.dist);
      if (ctx.pointAt && !e.falling) { const p = ctx.pointAt(e.pathDist); e.x = p.x; e.y = p.y; e.vx = e.vy = 0; }
      fx(ctx, 'blinkIn', e.x, e.y);
    }

    if (t.healAura && every(t.healAura.every)) {
      for (const o of near(ctx, e, t.healAura.radius)) o.percent = Math.max(0, o.percent - t.healAura.amount);
      fx(ctx, 'heal', e.x, e.y);
      e.pulse = 20;
    }
    if (t.weightAura) for (const o of near(ctx, e, t.weightAura.radius)) buff(o, 'weight', t.weightAura.amount, f, Math.max);
    if (t.hasteAura) for (const o of near(ctx, e, t.hasteAura.radius)) buff(o, 'haste', t.hasteAura.mult, f, Math.max);
    if (t.shieldAura && every(t.shieldAura.every)) {
      for (const o of near(ctx, e, t.shieldAura.radius)) {
        if (o.boss || o.mini) continue;
        if (!o.shield || o.shield.broken) o.shield = { hp: t.shieldAura.hp, max: t.shieldAura.hp, stun: 60 };
      }
      fx(ctx, 'shieldUp', e.x, e.y);
      e.pulse = 20;
    }
    if (t.jamAura && every(t.jamAura.every, 60)) {
      if (ctx.towersNear) for (const tw of ctx.towersNear(e.x, e.y, t.jamAura.radius)) ctx.stunTower && ctx.stunTower(tw, t.jamAura.stun);
      fx(ctx, 'jam', e.x, e.y);
      e.pulse = 20;
    }
    if (t.spawner && !busy && every(t.spawner.every, 20) && ctx.spawn) {
      for (let i = 0; i < t.spawner.count; i++)
        ctx.spawn(t.spawner.type, { pathDist: Math.max(0, e.pathDist - 14 - i * 16) });
      fx(ctx, 'spawn', e.x, e.y);
    }

    // split / volatile trigger off current %
    if (t.split && e.percent >= t.split.at && ctx.spawn) {
      const keep = e.percent * t.split.keepPercent;
      for (let i = 0; i < t.split.count; i++)
        ctx.spawn(t.split.into, { pathDist: Math.max(0, e.pathDist + (i - 1) * 14), percent: keep, x: e.x + (i - 1) * 10, y: e.y });
      fx(ctx, 'split', e.x, e.y);
      e.removed = true;
      return;
    }
    if (t.volatile && e.percent >= t.volatile.at && !e.popped) {
      e.popped = true;
      for (const o of near(ctx, e, t.volatile.radius)) {
        o.percent += t.volatile.add;
        if (t.volatile.push) o.pathDist = Math.max(0, o.pathDist + 40); // boss blast flings allies forward
      }
      fx(ctx, 'explode', e.x, e.y);
      if (!e.boss) {
        e.percent += 40; // the blast hurts the popper too
        if (ctx.hit) ctx.hit(e, { damage: 8, kbGrowth: 100, baseKb: 40, angle: -Math.PI / 2, explosion: true });
      }
    }

    // recover: floaters fly themselves home after hitstun
    if (t.recover && !e.stun && !e.freeze && !e.falling && ctx.pointAt) {
      const home = ctx.pointAt(e.pathDist);
      const dx = home.x - e.x, dy = home.y - e.y, d = Math.hypot(dx, dy);
      if (d > 2) {
        const s = Math.min(d, t.recover.speed);
        e.x += (dx / d) * s; e.y += (dy / d) * s;
        e.vx = e.vy = 0;
        e.returning = true;
      } else e.returning = false;
    } else e.returning = false;

    if (e.pulse) e.pulse--;
    e.weight = weight;
    e.speedMult = speedMult;
    e.speed = e.baseSpeed;
  }

  // ------------------------------------------------------------ modifyHit
  function modifyHit(e, hit, ctx) {
    if (e.dead || e.removed) return null;
    const t = e.traits;
    const f = ctx && ctx.frame != null ? ctx.frame : e.t;
    if (e.invuln > 0 || e.burrowed) return null;
    if (e.airborne && hit.low) { fx(ctx, 'whiff', e.x, e.y); return null; }
    hit = Object.assign({ kbScale: 1, percentScale: 1 }, hit);

    if (e.reflecting && hit.ranged) {
      fx(ctx, 'reflect', e.x, e.y);
      if (hit.tower && ctx.stunTower) ctx.stunTower(hit.tower, t.reflect.stun);
      return null;
    }

    e.hits++;
    e.lastHitFrame = f;

    if (t.counter && e.hits % t.counter.every === 0 && !e.stun && !hit.explosion) {
      fx(ctx, 'counter', e.x, e.y);
      if (hit.tower && ctx.stunTower) ctx.stunTower(hit.tower, t.counter.stun);
      e.pulse = 15;
      return null;
    }

    if (e.shield && !e.shield.broken && e.shield.hp > 0) {
      e.shield.hp -= hit.damage * (hit.ranged ? 2 : 1) * (hit.shieldMult || 1);
      if (e.shield.hp <= 0) {
        e.shield.hp = 0;
        e.shield.broken = true;
        e.shield.brokenAt = f;
        e.stun = Math.max(e.stun, e.shield.stun);
        fx(ctx, 'shieldBreak', e.x, e.y);
        if (!e.shield.regrow) e.shield = null;
      } else fx(ctx, 'shieldHit', e.x, e.y);
      return null;
    }

    hit.percentScale *= modStat(ctx, 'percentScale');
    if (t.metal) hit.percentScale *= t.metal.percentScale;
    if (t.armor && e.percent < t.armor.below) {
      hit.kbScale = 0;
      hit.noStun = true;
      fx(ctx, 'armor', e.x, e.y);
    }
    return hit;
  }

  function afterHit(e, hit, ctx) { /* reserved for future traits */ }

  // ------------------------------------------------------------------ KO
  function onKO(e, ctx) {
    const def = e.def;
    if (def.traits.cargo && ctx.spawn) {
      const c = def.traits.cargo;
      for (let i = 0; i < c.count; i++) ctx.spawn(c.type, { pathDist: Math.max(0, e.pathDist - i * 14) });
    }
    if (e.stocks > 1) {
      e.stocks--;
      if (def.phases) e.phase = Math.min(def.phases.length - 1, e.phase + 1);
      e.percent = 0;
      e.stun = e.freeze = 0;
      e.vx = e.vy = 0;
      e.falling = false;
      e.hits = 0;
      e.popped = false;
      e.invuln = 90;
      e.pathDist = Math.max(0, e.pathDist - 120); // drops back in a little behind
      applyPhase(e, ctx);
      if (ctx.pointAt) { const p = ctx.pointAt(e.pathDist); e.x = p.x; e.y = p.y; }
      fx(ctx, 'respawn', e.x, e.y);
      return true;
    }
    e.dead = true;
    if (def.link) enrageLinked(e, ctx);
    return false;
  }

  function enrageLinked(e, ctx) {
    const pool = ctx.enemies || (ctx.enemiesNear ? ctx.enemiesNear(0, 0, 1e9) : []);
    for (const o of pool) {
      if (o !== e && !o.dead && o.def.link === e.def.link && !o.enraged) {
        o.enraged = true;
        applyPhase(o, ctx);
        o.invuln = 60;
        fx(ctx, 'enrage', o.x, o.y);
      }
    }
  }

  function onLeak(e, ctx) {
    e.dead = true;
    return (e.traits.leakCost || e.def.traits.leakCost || 1) * (e.elite ? 2 : 1);
  }

  KD.ENEMIES = ENEMIES;
  KD.EnemyAI = { create, update, modifyHit, afterHit, onKO, onLeak, traitsOf };

  // ----------------------------------------------------------------- draw
  // Shape-based art. g = CanvasRenderingContext2D. Draws at (e.x, e.y).
  function drawEnemy(g, e, frame) {
    const r = e.radius;
    const t = (frame != null ? frame : e.t) + e.seed;
    const lift = (e.hop || 0) * 18;
    const x = e.x, y = e.y - lift;
    g.save();
    if (e.faded) g.globalAlpha = 0.25;
    if (e.burrowed) {
      // just a dirt mound moving along
      g.fillStyle = '#5d4037';
      g.beginPath(); g.ellipse(x, e.y + r * 0.4, r, r * 0.4, 0, Math.PI, 0); g.fill();
      g.restore();
      return;
    }
    if (e.invuln > 0 && (e.invuln >> 2) % 2) g.globalAlpha *= 0.5;

    // shadow
    g.fillStyle = 'rgba(0,0,0,0.25)';
    g.beginPath(); g.ellipse(e.x, e.y + r * 0.9, r * (1 - (e.hop || 0) * 0.3), r * 0.3, 0, 0, Math.PI * 2); g.fill();

    // aura ring
    const tr = e.traits;
    const aura = tr.healAura || tr.weightAura || tr.hasteAura || tr.shieldAura || tr.jamAura;
    if (aura) {
      g.strokeStyle = tr.healAura ? 'rgba(111,227,209,0.35)' : tr.jamAura ? 'rgba(181,23,158,0.35)' :
        tr.hasteAura ? 'rgba(255,209,102,0.3)' : tr.shieldAura ? 'rgba(0,187,249,0.3)' : 'rgba(61,90,128,0.35)';
      g.lineWidth = 2;
      g.setLineDash([4, 6]);
      g.beginPath(); g.arc(x, y, aura.radius * (e.pulse ? 1 - e.pulse / 40 : 1), 0, Math.PI * 2); g.stroke();
      g.setLineDash([]);
    }

    const squish = 1 + Math.sin(t * 0.15) * 0.05;
    g.translate(x, y);
    g.scale(squish, 2 - squish);
    g.fillStyle = e.color;
    g.strokeStyle = 'rgba(0,0,0,0.55)';
    g.lineWidth = 2;
    shapePath(g, e.def.shape, r, t, e);
    g.fill(); g.stroke();
    details(g, e, r, t);
    g.restore();

    g.save();
    // shield bubble
    if (e.shield && !e.shield.broken && e.shield.hp > 0) {
      const k = e.shield.hp / e.shield.max;
      g.strokeStyle = `rgba(120,200,255,${0.4 + 0.5 * k})`;
      g.fillStyle = `rgba(120,200,255,${0.12 + 0.12 * k})`;
      g.lineWidth = 2;
      g.beginPath(); g.arc(x, y, r + 5 + 3 * k, 0, Math.PI * 2); g.fill(); g.stroke();
    }
    if (e.reflecting) {
      g.strokeStyle = 'rgba(255,255,255,0.8)';
      g.lineWidth = 1.5;
      g.beginPath(); g.arc(x, y, r + 3, t * 0.1, t * 0.1 + Math.PI * 1.2); g.stroke();
    }
    // elite / boss crown
    if (e.elite || e.boss) {
      g.fillStyle = e.boss ? '#ffd166' : '#f9c74f';
      const cy = y - r - 8;
      g.beginPath();
      g.moveTo(x - 7, cy + 5); g.lineTo(x - 7, cy - 2); g.lineTo(x - 3.5, cy + 1);
      g.lineTo(x, cy - 4); g.lineTo(x + 3.5, cy + 1); g.lineTo(x + 7, cy - 2); g.lineTo(x + 7, cy + 5);
      g.closePath(); g.fill();
    }
    // boss stock pips
    if (e.boss && e.stocks > 1) {
      for (let i = 0; i < e.stocks; i++) {
        g.fillStyle = '#fff';
        g.beginPath(); g.arc(x - (e.stocks - 1) * 5 + i * 10, y + r + 10, 3, 0, Math.PI * 2); g.fill();
      }
    }
    if (e.dashing) {
      g.strokeStyle = 'rgba(255,255,255,0.5)';
      g.lineWidth = 2;
      for (let i = 0; i < 3; i++) { g.beginPath(); g.moveTo(x - r - 4 - i * 5, y - 5 + i * 5); g.lineTo(x - r - 12 - i * 5, y - 5 + i * 5); g.stroke(); }
    }
    g.restore();
  }

  function poly(g, n, r, rot) {
    g.beginPath();
    for (let i = 0; i < n; i++) {
      const a = rot + (i / n) * Math.PI * 2;
      g[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r);
    }
    g.closePath();
  }

  function shapePath(g, shape, r, t, e) {
    switch (shape) {
      case 'square': case 'barrel':
        g.beginPath();
        if (g.roundRect) g.roundRect(-r, -r, r * 2, r * 2, shape === 'barrel' ? r * 0.6 : r * 0.25);
        else g.rect(-r, -r, r * 2, r * 2);
        break;
      case 'hex': poly(g, 6, r, Math.PI / 6); break;
      case 'diamond': poly(g, 4, r * 1.15, 0); break;
      case 'gem': poly(g, 8, r, Math.PI / 8); break;
      case 'arrow':
        g.beginPath(); g.moveTo(r * 1.2, 0); g.lineTo(-r * 0.8, -r); g.lineTo(-r * 0.3, 0); g.lineTo(-r * 0.8, r); g.closePath(); break;
      case 'spike': case 'star': {
        const n = shape === 'star' ? 5 : 8;
        g.beginPath();
        for (let i = 0; i < n * 2; i++) {
          const a = -Math.PI / 2 + (i / (n * 2)) * Math.PI * 2;
          const rr = i % 2 ? r * 0.6 : r * 1.15;
          g[i ? 'lineTo' : 'moveTo'](Math.cos(a) * rr, Math.sin(a) * rr);
        }
        g.closePath(); break;
      }
      case 'crown': poly(g, 10, r, t * 0.01); break;
      case 'ghost':
        g.beginPath(); g.arc(0, -r * 0.1, r, Math.PI, 0);
        for (let i = 0; i <= 4; i++) g.lineTo(r - (i * r) / 2, r * (i % 2 ? 0.6 : 0.95));
        g.closePath(); break;
      case 'dome':
        g.beginPath(); g.arc(0, r * 0.3, r, Math.PI, 0); g.lineTo(r, r * 0.6); g.lineTo(-r, r * 0.6); g.closePath(); break;
      case 'shell':
        g.beginPath(); g.arc(0, 0, r, Math.PI * 0.9, Math.PI * 2.1); g.lineTo(r * 0.9, r * 0.7); g.lineTo(-r * 0.9, r * 0.7); g.closePath(); break;
      case 'cross': {
        const a = r * 0.4;
        g.beginPath();
        g.moveTo(-a, -r); g.lineTo(a, -r); g.lineTo(a, -a); g.lineTo(r, -a); g.lineTo(r, a); g.lineTo(a, a);
        g.lineTo(a, r); g.lineTo(-a, r); g.lineTo(-a, a); g.lineTo(-r, a); g.lineTo(-r, -a); g.lineTo(-a, -a);
        g.closePath(); break;
      }
      case 'balloon':
        g.beginPath(); g.ellipse(0, -r * 0.15, r * 0.9, r, 0, 0, Math.PI * 2); break;
      case 'blob2':
        g.beginPath();
        for (let i = 0; i <= 24; i++) {
          const a = (i / 24) * Math.PI * 2;
          const rr = r * (1 + 0.12 * Math.sin(a * 3 + t * 0.1));
          g[i ? 'lineTo' : 'moveTo'](Math.cos(a) * rr, Math.sin(a) * rr);
        }
        g.closePath(); break;
      case 'hive': poly(g, 6, r, 0); break;
      case 'bomb': g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); break;
      case 'blade': poly(g, 3, r * 1.2, -Math.PI / 2); break;
      case 'swirl': case 'spring': case 'anchor': case 'antenna': case 'blob':
      default:
        g.beginPath(); g.ellipse(0, 0, r, r * 0.92, 0, 0, Math.PI * 2);
    }
  }

  function details(g, e, r, t) {
    const s = e.def.shape;
    g.lineWidth = 2;
    // extras per shape
    if (s === 'balloon') { g.strokeStyle = '#555'; g.beginPath(); g.moveTo(0, r * 0.85); g.lineTo(Math.sin(t * 0.1) * 3, r * 1.5); g.stroke(); }
    if (s === 'spring') { g.strokeStyle = '#555'; g.beginPath(); for (let i = 0; i < 4; i++) { g.lineTo(i % 2 ? 4 : -4, r + i * 2); } g.stroke(); }
    if (s === 'antenna') {
      g.strokeStyle = '#333'; g.beginPath(); g.moveTo(0, -r); g.lineTo(0, -r - 8); g.stroke();
      g.fillStyle = e.pulse ? '#fff' : '#f72585'; g.beginPath(); g.arc(0, -r - 9, 3, 0, Math.PI * 2); g.fill();
    }
    if (s === 'anchor') { g.strokeStyle = '#e0e1dd'; g.beginPath(); g.moveTo(0, -r * 0.6); g.lineTo(0, r * 0.6); g.arc(0, r * 0.1, r * 0.5, Math.PI * 0.1, Math.PI * 0.9); g.stroke(); }
    if (s === 'bomb') {
      g.strokeStyle = '#333'; g.beginPath(); g.moveTo(r * 0.5, -r * 0.8); g.quadraticCurveTo(r, -r * 1.4, r * 1.2, -r * 1.1); g.stroke();
      if (e.percent > 60 && (t >> 3) % 2) { g.fillStyle = '#ffdd00'; g.beginPath(); g.arc(r * 1.2, -r * 1.1, 3, 0, Math.PI * 2); g.fill(); }
    }
    if (s === 'swirl') { g.strokeStyle = 'rgba(255,255,255,0.6)'; g.beginPath(); g.arc(0, 0, r * 0.5, t * 0.1, t * 0.1 + Math.PI * 1.5); g.stroke(); }
    if (s === 'hive') { g.strokeStyle = 'rgba(0,0,0,0.3)'; for (let i = -1; i <= 1; i++) { g.beginPath(); g.moveTo(-r * 0.8, i * r * 0.4); g.lineTo(r * 0.8, i * r * 0.4); g.stroke(); } }
    if (s === 'barrel') { g.strokeStyle = 'rgba(0,0,0,0.35)'; g.beginPath(); g.moveTo(-r, -r * 0.3); g.lineTo(r, -r * 0.3); g.moveTo(-r, r * 0.3); g.lineTo(r, r * 0.3); g.stroke(); }
    if (s === 'cross') return; // healer has no face, just a symbol
    // face: two eyes, looking forward, wince when hit
    const hurt = e.stun > 0;
    const ey = s === 'dome' ? 0 : -r * 0.15;
    g.fillStyle = '#fff';
    for (const dx of [-r * 0.32, r * 0.32]) {
      g.beginPath(); g.arc(dx + r * 0.1, ey, r * 0.2, 0, Math.PI * 2); g.fill();
    }
    g.fillStyle = '#111';
    g.strokeStyle = '#111';
    for (const dx of [-r * 0.32, r * 0.32]) {
      if (hurt) { g.beginPath(); g.moveTo(dx, ey - 3); g.lineTo(dx + 5, ey + 3); g.moveTo(dx + 5, ey - 3); g.lineTo(dx, ey + 3); g.stroke(); }
      else { g.beginPath(); g.arc(dx + r * 0.16, ey, r * 0.1, 0, Math.PI * 2); g.fill(); }
    }
    if (e.def.traits.rage || (e.traits && e.traits.rage) || e.boss) {
      g.beginPath(); g.moveTo(-r * 0.55, ey - r * 0.35); g.lineTo(-r * 0.1, ey - r * 0.2);
      g.moveTo(r * 0.75, ey - r * 0.35); g.lineTo(r * 0.3, ey - r * 0.2); g.stroke();
    }
  }

  KD.drawEnemy = drawEnemy;
})();

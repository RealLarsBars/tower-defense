// Knockout Defense: the elemental system (Fire, Ice, Shock, Dark, Poison).
//
// Both sides use it:
//   * Towers can be Attuned to one element (3 tiers, bought in the tower panel).
//     Their hits apply that element's status to enemies.
//   * Every enemy has an element (def.element, or per boss phase). It shrugs off
//     its own element, is weak to the element that beats it, and has an
//     elemental attack aimed at your towers (embers, frost aura, static zaps,
//     spore clouds, hex bolts).
//   * Two different elements meeting on one enemy set off a Reaction. An
//     enemy's own element counts, so an Ice tower hitting a Fire enemy shatters it.
//   * Ground fields (fire patches, ice slicks, poison clouds, rifts) react with
//     each other and with stage hazards (tide pools, spore puffs, lightning).
//
// Engine hooks (src/engine/game.js):
//   KD.Elemental.modifyHit(e, hit, ctx)   after EnemyAI/Stage modifyHit; null blocks
//   KD.Elemental.onHit(e, hit, result, ctx)
//   KD.Elemental.update(ctx)              every step, after the stage update
// Tower panel: wraps KD.TowerAI.panel to add the Attune section.
// Rendering lives in src/elemental-render.js. All designs are original.

(function () {
  const KD = (window.KD = window.KD || {});

  // ------------------------------------------------------------ elements
  // beats: this element is strong against that one (cycle:
  // Fire > Ice > Shock > Dark > Poison > Fire).
  const ELEMENTS = {
    fire:   { id: 'fire',   name: 'Fire',   color: '#ff6b2b', light: '#ffd166', status: 'Burn',   beats: 'ice',
              why: 'Fire melts Ice.', statusDesc: 'Burn: takes % over time (up to 3 stacks).' },
    ice:    { id: 'ice',    name: 'Ice',    color: '#7fd8ff', light: '#e0f7ff', status: 'Chill',  beats: 'shock',
              why: 'Ice grounds Shock.', statusDesc: 'Chill: slowed; at 3 stacks Frozen solid and brittle (next hit launches 40% harder).' },
    shock:  { id: 'shock',  name: 'Shock',  color: '#ffe14d', light: '#fff6b0', status: 'Charge', beats: 'dark',
              why: 'Shock lights up Dark.', statusDesc: 'Charge: shields take more damage; at 3 stacks it discharges, stunning and arcing to neighbours.' },
    dark:   { id: 'dark',   name: 'Dark',   color: '#a66bff', light: '#e0c3ff', status: 'Hex',    beats: 'poison',
              why: 'Dark devours Poison.', statusDesc: 'Hex: cannot recover from a launch. A hexed KO bursts, adding % to neighbours.' },
    poison: { id: 'poison', name: 'Poison', color: '#8ee34d', light: '#d8ffb0', status: 'Toxin',  beats: 'fire',
              why: 'Poison smothers Fire.', statusDesc: 'Toxin: lighter (more knockback) per stack, slow % tick, and no healing.' },
  };
  const ORDER = ['fire', 'ice', 'shock', 'dark', 'poison'];
  for (const id of ORDER) ELEMENTS[id].weakTo = ORDER.find((o) => ELEMENTS[o].beats === id);

  // attacker element vs defender element -> damage multiplier
  function matchup(att, def) {
    if (!att || !def) return { mult: 1, kind: 'neutral' };
    if (att === def) return { mult: 0.5, kind: 'resist' };
    if (ELEMENTS[att].beats === def) return { mult: 1.5, kind: 'weak' };
    if (ELEMENTS[def].beats === att) return { mult: 0.75, kind: 'tough' };
    return { mult: 1, kind: 'neutral' };
  }

  // -------------------------------------------------------- attunement
  // Tier I: hits apply the status. Tier II: stronger. Tier III: a signature power.
  const ATTUNE_COST = [50, 90, 150];
  const TIERS = {
    fire: [
      'Hits Burn (1 stack).',
      'Hits Burn twice as hard (2 stacks) and deal +10% damage.',
      'Wildfire: hits leave a fire patch that Burns anything walking through.',
    ],
    ice: [
      'Hits Chill (1 stack). 3 stacks freeze.',
      'Hits Chill 2 stacks. Frozen enemies stay frozen longer.',
      'Glacier: hits leave an ice slick. Enemies on it are Chilled and launch 25% farther.',
    ],
    shock: [
      'Hits Charge (1 stack). Charged shields crack fast.',
      'Hits Charge 2 stacks.',
      'Tesla: every hit arcs to 2 more enemies for 40% damage and a Charge.',
    ],
    dark: [
      'Hits Hex: no recovering from launches.',
      'Hex lasts longer and hexed enemies take +10% knockback.',
      'Reaper: hexed KOs pay +3 coins and tear a Rift in the floor that swallows walkers.',
    ],
    poison: [
      'Hits add Toxin (1 stack, max 5).',
      'Hits add 2 Toxin stacks.',
      'Miasma: every 4th hit releases a poison cloud that drifts with the wind.',
    ],
  };

  // ----------------------------------------------------------- reactions
  // Keyed by the two elements in ORDER order. run(e, ctx, S) does the effect.
  const REACTIONS = {
    'fire+ice':     { name: 'Shatter',      desc: 'A violent launch toward the nearest edge that ignores armor.' },
    'fire+shock':   { name: 'Overload',     desc: 'An explosion that blasts every enemy nearby away from the target.' },
    'fire+dark':    { name: 'Soulfire',     desc: 'Black flames: Burn ticks three times as fast and leap to neighbours on KO.' },
    'fire+poison':  { name: 'Combust',      desc: 'The toxins ignite: +14% to everything nearby, with a shove.' },
    'ice+shock':    { name: 'Superconduct', desc: 'Shields shatter and armor is gone for 5 seconds; +30% knockback taken.' },
    'ice+dark':     { name: 'Grave Frost',  desc: 'Frozen for 2 seconds and dragged toward the nearest edge. No recovery.' },
    'ice+poison':   { name: 'Frostbite',    desc: '+12% now, and 40% lighter for 5 seconds.' },
    'shock+dark':   { name: 'Rift',         desc: 'Tears a hole in the floor under the target. Walkers fall in.' },
    'shock+poison': { name: 'Acid Arc',     desc: 'Toxin and Charge jump to up to 4 enemies nearby.' },
    'dark+poison':  { name: 'Blight',       desc: '+10% now; if it is KO\'d soon, it spreads Toxin and Hex to everything near it.' },
  };
  const rkey = (a, b) => (ORDER.indexOf(a) < ORDER.indexOf(b) ? a + '+' + b : b + '+' + a);

  // Each world has a ley line: its element's statuses last 50% longer.
  const AMBIENT = { plaza: 'fire', sieve: 'poison', tidewheel: 'ice', glasshouse: 'poison', stormspire: 'shock', frostline: 'ice', underdraft: 'dark', anchor: 'dark' };

  // ------------------------------------------------------------- helpers
  const hyp = Math.hypot;
  const live = (e) => e && !e.dead && !e.falling;
  const isBoss = (e) => !!(e.def && (e.def.boss || e.def.mini));
  function num(v, d) { return typeof v === 'number' && isFinite(v) ? v : d; }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

  let S = null; // per-run state
  function state(ctx) {
    const G = KD.Game && KD.Game.state ? KD.Game.state() : null;
    const owner = G || ctx;
    if (!S || S.owner !== owner || (ctx.frame != null && ctx.frame < S.frame - 1)) {
      const arenaId = (G && G.arenaId) || (ctx.arena && ctx.arena.id) || null;
      S = { owner, G, frame: ctx.frame || 0, fields: [], bolts: [], arenaId, ambient: AMBIENT[arenaId] || null, reactions: 0, log: [] };
      if (G) G.elemental = S;
    }
    S.frame = ctx.frame || 0;
    return S;
  }
  function exOf(e) { return e.ex || (e.ex = { st: {}, cd: {}, innateCd: 0 }); }
  function tex(t) { return t._ex || (t._ex = {}); }
  function ready(map, key, f, frames) { if (map[key] != null && f - map[key] < frames) return false; map[key] = f; return true; }
  // small floating words are throttled per word so a busy wave stays readable
  const sayAt = {};
  function say(ctx, s, x, y, color, force) {
    if (!ctx.text) return;
    const f = S ? S.frame : 0;
    if (!force && /^(RESIST|WEAK!|IMMUNE|NO HEALING|CRACK!|SWALLOWED)$/.test(s)) { if (sayAt[s] != null && f - sayAt[s] < 25 && f >= sayAt[s]) return; sayAt[s] = f; }
    ctx.text(s, x, y, color);
  }
  function particles(ctx, x, y, color, n, spd, kind, size) {
    const G = S && S.G;
    if (!G || !G.particles) return;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, v = spd * (0.4 + Math.random() * 0.8);
      G.particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 16 + Math.random() * 12, max: 28, size: size || 3, color, kind: kind || 'dot', h: 1 + Math.random() * 2 });
    }
  }
  function ring(ctx, x, y, r, color) {
    const G = S && S.G;
    if (G && G.particles) G.particles.push({ x, y, vx: 0, vy: 0, life: 16, max: 16, r, color, kind: 'ring', h: 0.5 });
  }
  function bolt(x1, y1, x2, y2, color) { if (S) S.bolts.push({ x1, y1, x2, y2, color: color || ELEMENTS.shock.color, life: 10 }); }
  function enemies(ctx) { return (ctx.enemies || []).filter(live); }
  function near(ctx, x, y, r, except) {
    const list = ctx.enemiesNear ? ctx.enemiesNear(x, y, r) : enemies(ctx).filter((o) => hyp(o.x - x, o.y - y) <= r);
    return list.filter((o) => o !== except && live(o));
  }
  function towersNear(ctx, x, y, r) { return (ctx.towers || []).filter((t) => hyp(t.x - x, t.y - y) <= r); }
  function addPct(e, n) { e.percent = Math.min(999, (e.percent || 0) + n); }
  function edgeAngle(ctx, e) { return ctx.nearestEdgeAngle ? ctx.nearestEdgeAngle(e.x, e.y) : -Math.PI / 2; }
  function walking(ctx, e) { return !e.airborne && !(e.hitstun > 0) && !e.recovering && !e.stun && !e.freeze; }
  function dur(el, frames) { return S && S.ambient === el ? Math.round(frames * 1.5) : frames; }

  // An enemy's element right now (boss phases can change it; tides infuse).
  function elementOf(e) {
    if (!e) return null;
    if (e.element !== undefined) return e.element;
    const d = e.def || {};
    const ph = d.phases && d.phases[e.phase || 0];
    return (ph && ph.element) || d.element || null;
  }

  // A tower's element and tier: its own attunement, else a Coach's imbue.
  function towerElement(t) {
    if (!t) return null;
    const a = t.data && t.data.elem;
    if (a && ELEMENTS[a.el]) return { el: a.el, tier: a.tier || 1 };
    const x = t._ex;
    if (x && x.imbue && S && x.imbue.until >= S.frame) return { el: x.imbue.el, tier: 1, imbued: true };
    return null;
  }

  // ------------------------------------------------------------ statuses
  const MAX = { fire: 3, ice: 3, shock: 3, dark: 1, poison: 5 };
  const DUR = { fire: 200, ice: 180, shock: 240, dark: 360, poison: 300 };

  function hasStatus(e, el) { const s = e.ex && e.ex.st[el]; return !!(s && s.t > 0); }
  function activeStatuses(e) { const out = []; if (!e.ex) return out; for (const el of ORDER) if (hasStatus(e, el)) out.push(el); return out; }

  // Apply n stacks of element el to enemy e. Returns 'immune' | 'reaction' | 'applied'.
  function applyStatus(e, el, n, ctx, src) {
    if (!live(e) || !ELEMENTS[el]) return null;
    const st = state(ctx);
    const x = exOf(e);
    const own = elementOf(e);
    if (own === el) {
      if (ready(x.cd, 'resistText', st.frame, 90)) say(ctx, 'RESIST', e.x, e.y - 22, '#aab');
      return 'immune';
    }
    if (x.cd['immune_' + el] && x.cd['immune_' + el] > st.frame) return 'immune';
    // a different element already on it (or its own element) sets off a reaction
    const others = activeStatuses(e).filter((o) => o !== el);
    let partner = others[0] || null, innate = false;
    if (!partner && own && own !== el && x.innateCd <= st.frame) { partner = own; innate = true; }
    // one reaction per enemy every 0.75 s; in between, statuses just stack
    if (partner && x.reactCd > st.frame) partner = null;
    if (partner) {
      x.reactCd = st.frame + 45;
      if (!innate) delete x.st[partner];
      else x.innateCd = st.frame + (isBoss(e) ? 300 : 210);
      react(rkey(el, partner), e, ctx, src, innate);
      return 'reaction';
    }
    const s = x.st[el] || (x.st[el] = { t: 0, n: 0 });
    s.n = Math.min(MAX[el], s.n + n);
    s.t = Math.max(s.t, dur(el, DUR[el] * (src && src.tier >= 2 && el === 'dark' ? 1.5 : 1)));
    s.tier = Math.max(s.tier || 0, (src && src.tier) || 1);
    if (el === 'ice' && s.n >= MAX.ice) freeze(e, ctx, src && src.tier >= 2 ? 90 : 65);
    if (el === 'shock' && s.n >= MAX.shock) discharge(e, ctx);
    if (el === 'dark') hexApply(e, ctx);
    return 'applied';
  }

  function freeze(e, ctx, frames) {
    const x = exOf(e);
    delete x.st.ice;
    frames = Math.round(dur('ice', frames) * (isBoss(e) ? 0.5 : 1));
    e.stun = Math.max(e.stun || 0, frames);
    x.frozen = S.frame + frames;
    x.brittle = true;
    x.cd.immune_ice = S.frame + frames + 180;
    say(ctx, 'FROZEN!', e.x, e.y - 26, ELEMENTS.ice.color);
    particles(ctx, e.x, e.y, '#e0f7ff', 10, 2.5, 'dot', 3);
  }

  function discharge(e, ctx) {
    const x = exOf(e);
    delete x.st.shock;
    x.cd.immune_shock = S.frame + 60;
    e.stun = Math.max(e.stun || 0, isBoss(e) ? 20 : 45);
    addPct(e, 6);
    if (e.shield && e.shield.hp > 0) e.shield.hp = Math.max(0, e.shield.hp - 25);
    say(ctx, 'DISCHARGE!', e.x, e.y - 26, ELEMENTS.shock.color);
    const list = near(ctx, e.x, e.y, 100, e).slice(0, 2);
    for (const o of list) { bolt(e.x, e.y, o.x, o.y); addPct(o, 4); const s = exOf(o).st.shock || (exOf(o).st.shock = { t: 0, n: 0 }); s.n = Math.min(2, s.n + 1); s.t = Math.max(s.t, DUR.shock); }
    particles(ctx, e.x, e.y, ELEMENTS.shock.color, 8, 4, 'line', 2);
  }

  function hexApply(e, ctx) {
    const x = exOf(e);
    if (isBoss(e)) {
      // bosses lose one recovery per hex, at most every 5 seconds
      if (e.flags && e.flags.recover > 0 && e.flags.recover < 50 && ready(x.cd, 'bossHex', S.frame, 300)) {
        e.flags.recover--;
        say(ctx, 'HEXED: -1 RECOVERY', e.x, e.y - 30, ELEMENTS.dark.color);
      }
      return;
    }
    if (x.savedRecover == null && e.flags) { x.savedRecover = e.flags.recover || 0; e.flags.recover = 0; }
  }
  function hexExpire(e) {
    const x = e.ex;
    if (x && x.savedRecover != null) { if (e.flags) e.flags.recover = Math.max(e.flags.recover || 0, x.savedRecover); x.savedRecover = null; }
  }

  // ------------------------------------------------------------ reactions
  function react(key, e, ctx, src, innate) {
    const R = REACTIONS[key];
    if (!R) return;
    const st = state(ctx);
    st.reactions++;
    st.log.push(key);
    if (st.log.length > 30) st.log.shift();
    const [a, b] = key.split('+');
    const col = ELEMENTS[a].color;
    say(ctx, R.name.toUpperCase() + '!', e.x, e.y - 34, col);
    if (S.G && S.G.texts && S.G.texts.length) { const tx = S.G.texts[S.G.texts.length - 1]; if (tx.s === R.name.toUpperCase() + '!') { tx.scale = 1.35; tx.life = 60; } }
    particles(ctx, e.x, e.y, col, 8, 4, 'line', 3);
    particles(ctx, e.x, e.y, ELEMENTS[b].color, 8, 3, 'dot', 3);
    ring(ctx, e.x, e.y, 46, ELEMENTS[b].color);
    if (ctx.shake) ctx.shake(3);
    KD.emit && KD.emit('reaction', { key, name: R.name, enemy: e, innate: !!innate });
    const boss = isBoss(e);
    const x = exOf(e);
    const hit = (o, h) => ctx.hit && ctx.hit(o, Object.assign({ source: 'reaction', noStale: true, ranged: true, element: null }, h));
    switch (key) {
      case 'fire+ice': {
        x.brittle = false;
        if (x.frozen && x.frozen > S.frame) { e.stun = 0; x.frozen = 0; }
        hit(e, { damage: 10, baseKb: 38, kbGrowth: boss ? 70 : 105, angle: edgeAngle(ctx, e), ignoreArmor: true });
        particles(ctx, e.x, e.y, '#e0f7ff', 14, 5, 'line', 3);
        break;
      }
      case 'fire+shock': {
        for (const o of near(ctx, e.x, e.y, 85)) {
          const ang = o === e ? edgeAngle(ctx, e) : Math.atan2(o.y - e.y, o.x - e.x);
          hit(o, { damage: o === e ? 8 : 5, baseKb: 30, kbGrowth: 55, angle: ang, ignoreArmor: o === e });
        }
        ring(ctx, e.x, e.y, 85, ELEMENTS.fire.light);
        if (ctx.shake) ctx.shake(5);
        break;
      }
      case 'fire+dark': {
        x.soulfire = S.frame + 240;
        const s = x.st.fire || (x.st.fire = { t: 0, n: 0 });
        s.n = MAX.fire; s.t = Math.max(s.t, 240);
        break;
      }
      case 'fire+poison': {
        explode(ctx, e.x, e.y, 80, 14, null);
        break;
      }
      case 'ice+shock': {
        if (e.shield && e.shield.hp > 0) { e.shield.hp = 0; e.stun = Math.max(e.stun || 0, num(e.shield.breakStun, 90)); if (!e.shield.regen) e.shield = null; say(ctx, 'SHIELD SHATTERED', e.x, e.y - 48, '#7ad7ff'); }
        x.sunder = S.frame + (boss ? 200 : 300);
        break;
      }
      case 'ice+dark': {
        const f = boss ? 50 : 120;
        e.stun = Math.max(e.stun || 0, f);
        x.frozen = S.frame + f; x.brittle = true;
        x.drag = { until: S.frame + f, ang: edgeAngle(ctx, e) };
        hexApply(e, ctx);
        const s = x.st.dark || (x.st.dark = { t: 0, n: 1 });
        s.t = Math.max(s.t, 240);
        break;
      }
      case 'ice+poison': {
        addPct(e, 12);
        x.light = S.frame + 300;
        break;
      }
      case 'shock+dark': {
        if (boss || !ctx.arena || !ctx.arena.addPit) {
          hit(e, { damage: 12, baseKb: 30, kbGrowth: 80, angle: edgeAngle(ctx, e), ignoreArmor: true });
        } else rift(ctx, e.x, e.y, 26, 150);
        break;
      }
      case 'shock+poison': {
        const tox = Math.max(2, (x.st.poison && x.st.poison.n) || 0);
        for (const o of near(ctx, e.x, e.y, 120, e).slice(0, 4)) {
          bolt(e.x, e.y, o.x, o.y, ELEMENTS.poison.color);
          const ox = exOf(o);
          if (elementOf(o) !== 'poison') { const p = ox.st.poison || (ox.st.poison = { t: 0, n: 0 }); p.n = Math.min(MAX.poison, p.n + tox); p.t = Math.max(p.t, DUR.poison); }
          if (elementOf(o) !== 'shock') { const c = ox.st.shock || (ox.st.shock = { t: 0, n: 0 }); c.n = Math.min(2, c.n + 1); c.t = Math.max(c.t, DUR.shock); }
          addPct(o, 5);
        }
        addPct(e, 6);
        break;
      }
      case 'dark+poison': {
        addPct(e, 10);
        x.blight = S.frame + 600;
        break;
      }
    }
  }

  // Burst at (x, y): % and a radial shove. Towers within r/2 are rattled (stun).
  function explode(ctx, x, y, r, pct, color, opts) {
    opts = opts || {};
    for (const o of near(ctx, x, y, r)) {
      const ang = hyp(o.x - x, o.y - y) < 2 ? edgeAngle(ctx, o) : Math.atan2(o.y - y, o.x - x);
      ctx.hit && ctx.hit(o, { damage: pct, baseKb: 22, kbGrowth: 45, angle: ang, source: 'reaction', noStale: true, ranged: true });
    }
    if (opts.towers) for (const t of towersNear(ctx, x, y, r * 0.6)) ctx.stunTower && ctx.stunTower(t, 40);
    particles(ctx, x, y, color || ELEMENTS.fire.color, 18, 5, 'dot', 4);
    particles(ctx, x, y, ELEMENTS.poison.color, 10, 3, 'dot', 3);
    ring(ctx, x, y, r, color || ELEMENTS.fire.light);
    if (ctx.shake) ctx.shake(6);
  }

  // ---------------------------------------------------------------- fields
  // {kind, x, y, r, life, max, owner: 'tower'|'enemy', vx, vy}
  // tower-owned fields hurt enemies; enemy-owned fields hurt towers.
  const FIELD_INFO = {
    flame:  { el: 'fire',   owner: 'tower', name: 'Fire patch' },
    slick:  { el: 'ice',    owner: 'tower', name: 'Ice slick' },
    miasma: { el: 'poison', owner: 'tower', name: 'Poison cloud' },
    rift:   { el: 'dark',   owner: 'tower', name: 'Rift' },
    ember:  { el: 'fire',   owner: 'enemy', name: 'Embers' },
    spores: { el: 'poison', owner: 'enemy', name: 'Spore cloud' },
  };
  function addField(kind, x, y, r, life, extra) {
    if (!S) return null;
    // merge with an overlapping field of the same kind instead of stacking
    for (const f of S.fields) {
      if (f.kind === kind && hyp(f.x - x, f.y - y) < Math.max(f.r, r) * 0.6) { f.life = Math.max(f.life, life); f.max = Math.max(f.max, f.life); f.r = Math.max(f.r, r); return f; }
    }
    if (S.fields.length > 60) S.fields.shift();
    const f = Object.assign({ kind, x, y, r, life, max: life, vx: 0, vy: 0, el: FIELD_INFO[kind].el, owner: FIELD_INFO[kind].owner, born: S.frame, id: Math.random() }, extra);
    S.fields.push(f);
    return f;
  }
  function rift(ctx, x, y, r, frames) {
    frames = dur('dark', frames);
    addField('rift', x, y, r, frames);
    if (ctx.arena && ctx.arena.addPit) ctx.arena.addPit(x, y, r, frames);
  }

  function updateFields(ctx) {
    const f0 = S.frame;
    const A = ctx.arena || {};
    const wind = num(A.wind, 0);
    for (const f of S.fields) {
      f.life--;
      // clouds drift with stage wind and Gale towers
      if (f.kind === 'miasma' || f.kind === 'spores') {
        f.x += f.vx + wind * 6; f.y += f.vy;
        f.vx *= 0.96; f.vy *= 0.96;
        if (f0 % 10 === 0) for (const t of ctx.towers || []) {
          if (t.type !== 'gale' || !galeCovers(t, f.x, f.y)) continue;
          const a = galeAim(t);
          f.vx += Math.cos(a) * 0.5; f.vy += Math.sin(a) * 0.5;
        }
      }
      if (f.life <= 0) continue;
      if (f.owner === 'tower') {
        for (const e of near(ctx, f.x, f.y, f.r)) {
          if (f.kind === 'rift') {
            if (!isBoss(e) && !e.airborne && !(e.hitstun > 0) && !e.recovering && ctx.fall) { ctx.fall(e, 'fall'); say(ctx, 'SWALLOWED', e.x, e.y - 22, ELEMENTS.dark.color); }
            continue;
          }
          if (e.airborne) continue;
          const x = exOf(e);
          if (ready(x.cd, 'field_' + f.kind, f0, 36)) applyStatus(e, f.el, 1, ctx, { tier: 1, field: true });
        }
      } else {
        for (const t of towersNear(ctx, f.x, f.y, f.r + 12)) {
          if (f.kind === 'ember') towerDebuff(t, 'scorch', 120, ctx, 'fire');
          if (f.kind === 'spores') towerDebuff(t, 'weak', 120, ctx, 'poison');
        }
        // enemy spore clouds soothe poison enemies inside
        if (f.kind === 'spores' && f0 % 30 === 0) for (const e of near(ctx, f.x, f.y, f.r)) if (elementOf(e) === 'poison' && e.percent > 0) e.percent = Math.max(0, e.percent - 1);
      }
    }
    // field vs field: fire meets poison = boom, fire meets ice = steam
    for (let i = 0; i < S.fields.length; i++) {
      const a = S.fields[i];
      if (a.life <= 0 || a.el !== 'fire') continue;
      for (const b of S.fields) {
        if (b.life <= 0 || b === a) continue;
        if (hyp(a.x - b.x, a.y - b.y) > a.r + b.r - 6) continue;
        if (b.el === 'poison') {
          b.life = 0; a.life = Math.min(a.life, 20);
          say(ctx, 'COMBUST!', b.x, b.y - 30, ELEMENTS.fire.color);
          explode(ctx, b.x, b.y, b.r + 34, 15, null, { towers: b.owner === 'enemy' || a.owner === 'enemy' });
          S.reactions++; S.log.push('fire+poison');
        } else if (b.el === 'ice') {
          a.life = 0; b.life = Math.min(b.life, 30);
          say(ctx, 'STEAM', b.x, b.y - 24, '#e0f7ff');
          particles(ctx, b.x, b.y, '#ffffff', 12, 1.5, 'dot', 5);
        }
      }
    }
    // stage spore puffs (Glasshouse) go up in flames when fire touches them
    const rt = A.stageRt;
    if (rt && rt.clouds && rt.clouds.length) {
      rt.clouds = rt.clouds.filter((c) => {
        const cr = c.r || 30;
        const hot = S.fields.some((f) => f.el === 'fire' && f.life > 0 && hyp(f.x - c.x, f.y - c.y) < cr + f.r) ||
          enemies(ctx).some((e) => (hasStatus(e, 'fire') || elementOf(e) === 'fire') && hyp(e.x - c.x, e.y - c.y) < cr);
        if (!hot) return true;
        say(ctx, 'SPORE FLASH!', c.x, c.y - 30, ELEMENTS.fire.light);
        explode(ctx, c.x, c.y, cr + 40, 18, ELEMENTS.fire.light);
        S.reactions++; S.log.push('fire+poison');
        return false;
      });
    }
    S.fields = S.fields.filter((f) => f.life > 0);
  }

  function galeAim(t) { return t.aim !== undefined ? t.aim : (t.data && t.data.aim) || 0; }
  function rangeOf(t) { try { return KD.Game.towerStat(t, 'range'); } catch (err) { return (t.def && t.def.range) || 80; } }
  function galeCovers(t, x, y) {
    const d = hyp(x - t.x, y - t.y);
    if (d > rangeOf(t)) return false;
    const cone = ((t.data && t.data.stats && t.data.stats.coneDeg) || 50) * Math.PI / 360 + 0.15;
    const a = Math.atan2(y - t.y, x - t.x) - galeAim(t);
    return Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) <= cone;
  }

  // ------------------------------------------------------- tower debuffs
  // scorch (fire): 25% slower windup/recovery. chill (ice): 30% slower.
  // weak (poison): 20% less damage. hex (dark): 25% less knockback.
  // (Toned down in the balance pass: in a crowded wave these stacked up into
  // towers that were debuffed all the time.)
  // Shock zaps stun outright. A tower attuned to the element is immune.
  const DEBUFF_EL = { scorch: 'fire', chill: 'ice', weak: 'poison', hex: 'dark', zap: 'shock' };
  const DEBUFF_NAME = { scorch: 'SCORCHED', chill: 'CHILLED', weak: 'WEAKENED', hex: 'HEXED', zap: 'ZAPPED' };
  function towerDebuff(t, kind, frames, ctx, el) {
    const te = towerElement(t);
    if (te && te.el === (el || DEBUFF_EL[kind])) {
      const x = tex(t);
      if (ready(x, 'immuneText', S.frame, 120)) say(ctx, 'IMMUNE', t.x, t.y - 30, ELEMENTS[te.el].color);
      return false;
    }
    const x = tex(t);
    if (kind === 'zap') { ctx.stunTower && ctx.stunTower(t, frames); x.zapped = S.frame + frames; }
    else {
      const fresh = !(x[kind] > S.frame);
      x[kind] = Math.max(x[kind] || 0, S.frame + frames);
      if (fresh && ready(x, 'say_' + kind, S.frame, 150)) say(ctx, DEBUFF_NAME[kind], t.x, t.y - 30, ELEMENTS[DEBUFF_EL[kind]].color);
    }
    return true;
  }
  function updateTowers(ctx) {
    const f = S.frame;
    for (const t of ctx.towers || []) {
      const x = tex(t);
      let slow = 0;
      if (x.scorch > f) slow += 0.25;
      if (x.chill > f) slow += 0.3;
      // slow the windup/recovery timers (the engine counts them down by 1)
      if (slow && (t.state === 'startup' || t.state === 'cooldown') && t.timer > 0) t.timer += Math.min(0.6, slow / (1 + slow));
    }
    // Coaches attuned to an element imbue unattuned towers in their aura
    for (const c of ctx.towers || []) {
      if (c.type !== 'coach') continue;
      const ce = c.data && c.data.elem;
      if (!ce) continue;
      const r = rangeOf(c);
      for (const t of ctx.towers) {
        if (t === c || (t.data && t.data.elem)) continue;
        if (hyp(t.x - c.x, t.y - c.y) <= r) tex(t).imbue = { el: ce.el, until: f + 2 };
      }
    }
    // Gales attuned to an element blow it onto everything in their cone
    if (f % 40 === 0) for (const t of ctx.towers || []) {
      if (t.type !== 'gale' || !(t.data && t.data.elem) || t.stun > 0) continue;
      const te = towerElement(t);
      for (const e of enemies(ctx)) if (galeCovers(t, e.x, e.y)) applyStatus(e, te.el, 1, ctx, { tier: te.tier, tower: t });
    }
  }

  // ------------------------------------------------------ enemy attacks
  // Each element has a signature attack. def.elemAttack === false turns it off.
  const SIG = {
    fire:   { every: 180, desc: 'Drops embers on the path. Towers next to embers are Scorched (25% slower).' },
    ice:    { every: 1,   desc: 'Frost aura: towers it walks past are Chilled (30% slower).' },
    shock:  { every: 300, desc: 'Zaps the nearest tower, stunning it for half a second.' },
    dark:   { every: 360, desc: 'Fires a hex bolt: the tower hits 25% softer for 3 seconds.' },
    poison: { every: 0,   desc: 'Bursts into a spore cloud when KO\'d. Towers in it are Weakened (20% less damage).' },
  };
  function sigEvery(e, base) {
    let k = 1;
    if (e.elite || e.infused) k *= 0.7;
    if (e.def && e.def.boss) k *= 0.6;
    return Math.max(30, Math.round(base * k));
  }
  function enemyAttacks(ctx, e) {
    const el = elementOf(e);
    if (!el || (e.def && e.def.elemAttack === false && !e.infused)) return;
    if (e.invuln > 0 || e.stun > 0 || e.hitstun > 0 || e.faded || e.burrowed) return;
    const f = S.frame + (e.uid || e.id || 0) * 13;
    const boss = !!(e.def && e.def.boss);
    const big = boss || (e.def && e.def.mini);
    if (el === 'fire' && f % sigEvery(e, SIG.fire.every) === 0 && !e.airborne) {
      addField('ember', e.x, e.y, big ? 34 : 22, 260);
    } else if (el === 'ice') {
      const r = big ? 85 : 55;
      if (S.frame % 10 === 0) for (const t of towersNear(ctx, e.x, e.y, r)) towerDebuff(t, 'chill', 40, ctx);
    } else if (el === 'shock' && f % sigEvery(e, SIG.shock.every) === 0) {
      const list = towersNear(ctx, e.x, e.y, big ? 140 : 110).sort((a, b) => hyp(a.x - e.x, a.y - e.y) - hyp(b.x - e.x, b.y - e.y)).slice(0, big ? 2 : 1);
      for (const t of list) { bolt(e.x, e.y, t.x, t.y); towerDebuff(t, 'zap', big ? 50 : 30, ctx); }
    } else if (el === 'dark' && f % sigEvery(e, SIG.dark.every) === 0) {
      const list = towersNear(ctx, e.x, e.y, big ? 150 : 120);
      if (list.length) {
        const t = list[Math.floor((ctx.rng ? ctx.rng() : Math.random()) * list.length)];
        bolt(e.x, e.y, t.x, t.y, ELEMENTS.dark.color);
        towerDebuff(t, 'hex', 180, ctx);
      }
    } else if (el === 'poison' && boss && f % sigEvery(e, 320) === 0) {
      addField('spores', e.x, e.y, 50, 300);
    }
  }

  // -------------------------------------------------------- per frame
  function updateEnemy(ctx, e) {
    const f = S.frame;
    const x = exOf(e);
    // boss lost a stock: clear its statuses
    if (x.stocks != null && e.stocks !== x.stocks) { x.st = {}; x.frozen = 0; x.brittle = false; hexExpire(e); }
    x.stocks = e.stocks;
    // stage lightning strikes charge whatever they hit
    const sst = e._st;
    if (sst && sst.tag === 'LIGHTNING' && sst.tagAt !== x.lightningAt && sst.tagAt >= f - 2) { x.lightningAt = sst.tagAt; applyStatus(e, 'shock', 2, ctx, { tier: 1, stage: true }); }
    // tide pools: frozen solid if chilled while wet
    if (sst && sst.wet > 0 && hasStatus(e, 'ice') && !(x.frozen > f)) { freeze(e, ctx, 90); say(ctx, 'FLASH FREEZE', e.x, e.y - 40, '#e0f7ff'); sst.wet = 0; }

    for (const el of ORDER) {
      const s = x.st[el];
      if (!s) continue;
      if (--s.t <= 0) { delete x.st[el]; if (el === 'dark') hexExpire(e); continue; }
      if (el === 'fire' && (f + (e.uid || 0)) % 20 === 0) addPct(e, 0.8 * s.n * (x.soulfire > f ? 3 : 1));
      if (el === 'poison' && (f + (e.uid || 0)) % 30 === 0) addPct(e, 0.4 * s.n);
      if (el === 'ice' && walking(ctx, e) && e.pathDist > 0) e.pathDist = Math.max(0, e.pathDist - (e.speed || 0.7) * 0.12 * s.n);
    }
    // toxin blocks healing (menders, regen, auras)
    if (hasStatus(e, 'poison') && x.lastPct != null && e.percent < x.lastPct && x.lastPct - e.percent < 40) {
      e.percent = x.lastPct;
      if (ready(x.cd, 'noheal', f, 90)) say(ctx, 'NO HEALING', e.x, e.y - 24, ELEMENTS.poison.color);
    }
    // Grave Frost drags the target toward the edge
    if (x.drag && x.drag.until > f) { e.x += Math.cos(x.drag.ang) * 0.5; e.y += Math.sin(x.drag.ang) * 0.5; if (ctx.overVoid && ctx.overVoid(e.x, e.y) && !e.airborne && ctx.fall) ctx.fall(e, 'fall'); }
    if (x.frozen && x.frozen <= f) { x.frozen = 0; x.brittle = false; }
    enemyAttacks(ctx, e);
    x.lastPct = e.percent;
  }

  function update(ctx) {
    const st = state(ctx);
    for (const e of ctx.enemies || []) if (live(e)) updateEnemy(ctx, e);
    updateTowers(ctx);
    updateFields(ctx);
    st.bolts = st.bolts.filter((b) => --b.life > 0);
  }

  // ------------------------------------------------------------ hit hooks
  function modifyHit(e, h, ctx) {
    const st = state(ctx);
    if (!h) return h;
    h = Object.assign({}, h);
    const x = exOf(e);
    const t = h.tower;
    const te = h.element !== undefined ? (h.element ? { el: h.element, tier: h.elementTier || 1 } : null) : towerElement(t);
    // tower debuffs from enemy attacks
    if (t && t._ex) {
      if (t._ex.weak > st.frame) h.damage = (h.damage || 0) * 0.8;
      if (t._ex.hex > st.frame) { h.kbGrowth = (h.kbGrowth || 0) * 0.75; h.baseKb = (h.baseKb || 0) * 0.75; }
    }
    let kbMul = 1;
    if (te) {
      const m = matchup(te.el, elementOf(e));
      h.damage = (h.damage || 0) * m.mult * (te.el === 'fire' && te.tier >= 2 ? 1.1 : 1);
      if (m.kind === 'weak') kbMul *= 1.15;
      h._elem = { el: te.el, tier: te.tier, kind: m.kind, imbued: !!te.imbued };
      if (m.kind === 'weak' && ready(x.cd, 'weakText', st.frame, 60)) say(ctx, 'WEAK!', e.x + 14, e.y - 20, ELEMENTS[te.el].color);
      if (m.kind === 'resist' && ready(x.cd, 'resistText', st.frame, 60)) say(ctx, 'RESIST', e.x + 14, e.y - 20, '#99a');
    }
    // status effects that change how hard it flies
    const tox = x.st.poison && x.st.poison.t > 0 ? x.st.poison.n : 0;
    if (tox) kbMul *= 1 + 0.05 * tox;
    if (x.light > st.frame) kbMul *= 1.4;
    if (x.sunder > st.frame) { kbMul *= 1.3; h.ignoreArmor = true; }
    if (hasStatus(e, 'dark') && x.st.dark.tier >= 2) kbMul *= 1.1;
    const chg = x.st.shock && x.st.shock.t > 0 ? x.st.shock.n : 0;
    if (chg) h.shieldMult = (h.shieldMult || 1) * (1 + 0.5 * chg);
    // frozen and brittle: the next real hit cracks the ice with extra launch
    if (x.brittle && h.source !== 'reaction' && !(h._elem && h._elem.el === 'fire')) {
      x.brittle = false;
      if (x.frozen > st.frame) { x.frozen = 0; e.stun = 0; }
      kbMul *= 1.4; h.baseKb = (h.baseKb || 0) + 10;
      say(ctx, 'CRACK!', e.x, e.y - 30, '#e0f7ff');
      particles(ctx, e.x, e.y, '#e0f7ff', 10, 4, 'line', 2);
    }
    // standing on an ice slick
    if (S.fields.some((f) => f.kind === 'slick' && hyp(f.x - e.x, f.y - e.y) <= f.r)) kbMul *= 1.25;
    if (kbMul !== 1) { h.kbGrowth = (h.kbGrowth || 0) * kbMul; h.baseKb = (h.baseKb || 0) * Math.sqrt(kbMul); }
    // the engine hands onHit the original hit object, so remember this one
    st.pending = h._elem ? { e, elem: h._elem, damage: h.damage } : null;
    return h;
  }

  function onHit(e, h, r, ctx) {
    const st = state(ctx);
    const p = st.pending;
    st.pending = null;
    const el = (h && h._elem) || (p && p.e === e ? p.elem : null);
    if (!el || !r) return;
    const dmg = p && p.e === e ? p.damage : h.damage || 0;
    const t = h.tower;
    const x = exOf(e);
    // shields soak statuses (Shock still charges the shield-bearer)
    if (r.blocked && el.el !== 'shock') return;
    // multi-hit towers apply a status at most every 12 frames per tower
    const key = 'hit_' + ((t && t.id) || h.source || 'x');
    if (!ready(x.cd, key, st.frame, 12)) return;
    let n = el.tier >= 2 ? 2 : 1;
    if (el.kind === 'weak') n++;
    applyStatus(e, el.el, n, ctx, { tier: el.tier, tower: t });
    if (!t || el.tier < 3 || el.imbued) return;
    const tx = tex(t);
    tx.hits = (tx.hits || 0) + 1;
    if (el.el === 'fire' && ready(tx, 'flame', st.frame, 45)) addField('flame', e.x, e.y, 26, 240);
    if (el.el === 'ice' && ready(tx, 'slick', st.frame, 60)) addField('slick', e.x, e.y, 34, 300);
    if (el.el === 'poison' && tx.hits % 4 === 0) addField('miasma', e.x, e.y, 40, 300);
    if (el.el === 'shock' && h.source !== 'arc') {
      const list = near(ctx, e.x, e.y, 110, e).slice(0, 2);
      for (const o of list) {
        bolt(e.x, e.y, o.x, o.y);
        ctx.hit && ctx.hit(o, { damage: dmg * 0.4, baseKb: 4, kbGrowth: 10, angle: Math.atan2(o.y - e.y, o.x - e.x), tower: t, source: 'arc', noStale: true, ranged: true });
      }
    }
  }

  // KO side effects: hexed bursts, soulfire spreads, blight plague, spores, reaper rifts.
  function onKO(ev) {
    if (!S) return;
    const e = ev && ev.enemy;
    if (!e) return;
    const G = S.G;
    const ctx = G && G.ctx;
    if (!ctx) return;
    const x = e.ex || { st: {} };
    const f = S.frame;
    const hexed = x.st.dark && x.st.dark.t > 0;
    if (hexed) {
      for (const o of near(ctx, e.x, e.y, 80)) addPct(o, 15);
      particles(ctx, e.x, e.y, ELEMENTS.dark.color, 14, 3, 'dot', 4);
      ring(ctx, e.x, e.y, 80, ELEMENTS.dark.color);
      if (x.st.dark.tier >= 3) {
        if (ctx.gain) ctx.gain(3);
        say(ctx, '+3 REAPED', e.x, e.y - 40, ELEMENTS.dark.light);
        const p = ctx.pointAt && ctx.pointAt(e.pathDist);
        if (p) rift(ctx, p.x, p.y, 22, 120);
      }
    }
    if (x.soulfire > f) for (const o of near(ctx, e.x, e.y, 90).slice(0, 3)) applyStatus(o, 'fire', 3, ctx, { tier: 2 });
    if (x.blight > f) for (const o of near(ctx, e.x, e.y, 100)) { applyStatus(o, 'poison', 3, ctx, { tier: 1 }); applyStatus(o, 'dark', 1, ctx, { tier: 1 }); }
    if (elementOf(e) === 'poison' && !(e.def && e.def.elemAttack === false && !e.infused)) addField('spores', e.x, e.y, e.def && (e.def.boss || e.def.mini) ? 60 : 40, 240);
  }
  if (KD.on) KD.on('enemyKO', onKO);

  // ----------------------------------------------------------- tower panel
  function attuneCost(t, tier) {
    const base = ATTUNE_COST[tier - 1];
    const G = KD.Game && KD.Game.state && KD.Game.state();
    return Math.round(base * ((G && G.mods && G.mods.costMult) || 1) * ((G && G.mods && G.mods.attuneMult) || 1));
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
  const PANEL_CSS = '.kde{margin:6px 0;padding:6px;border:2px solid #0b0b14;border-radius:8px;background:#161628;font-size:12px;text-align:left}' +
    '.kde .h{font-weight:800;margin-bottom:4px}.kde .row{display:flex;gap:3px;flex-wrap:wrap}.kde .eb{flex:1;min-width:44px;padding:4px 2px;border:2px solid #0b0b14;border-radius:6px;font-weight:800;font-size:11px;cursor:pointer;color:#111}' +
    '.kde .eb[disabled]{opacity:.45;cursor:default}.kde .eb.on{outline:2px solid #fff}.kde .d{color:#ccd;margin:4px 0}.kde .tier{color:#ffd166;letter-spacing:2px}' +
    '.kde .up{width:100%;margin-top:4px;text-align:left;white-space:normal}.kde .dim{color:#778}';
  function injectCss() {
    if (typeof document === 'undefined' || document.getElementById('kde-css')) return;
    const st = document.createElement('style'); st.id = 'kde-css'; st.textContent = PANEL_CSS; document.head.appendChild(st);
  }
  function attuneHtml(t, ctx) {
    injectCss();
    const a = t.data && t.data.elem;
    const coins = num(ctx.coins, 0);
    let h = '<div class="kde"><div class="h">Attune' + (a ? ': <span style="color:' + ELEMENTS[a.el].color + '">' + ELEMENTS[a.el].name + '</span> <span class="tier">' + 'I II III'.split(' ').slice(0, a.tier).pop() + '</span>' : '') + '</div>';
    const c1 = attuneCost(t, 1);
    h += '<div class="row">' + ORDER.map((el) => {
      const E = ELEMENTS[el], on = a && a.el === el;
      return '<button class="eb' + (on ? ' on' : '') + '" style="background:' + E.color + '" data-kd="el:' + el + '"' + (on || coins < c1 ? ' disabled' : '') +
        ' title="' + esc(E.name + ': ' + TIERS[el][0] + ' Strong vs ' + ELEMENTS[E.beats].name + '.') + '">' + E.name + '</button>';
    }).join('') + '</div>';
    if (!a) h += '<div class="d">' + c1 + ' coins. Hits apply the element\'s status; two elements on one enemy react. Enemies resist their own element.</div>';
    else {
      h += '<div class="d">' + esc(TIERS[a.el].slice(0, a.tier).join(' ')) + '</div>';
      if (a.tier < 3) {
        const cost = attuneCost(t, a.tier + 1);
        h += '<button class="kd-btn kd-small up" data-kd="elup"' + (coins < cost ? ' disabled' : '') + '>Infuse ' + ['', 'II', 'III'][a.tier] + ' &middot; ' + cost + '<small style="display:block;color:#ccd">' + esc(TIERS[a.el][a.tier]) + '</small></button>';
      }
      h += '<div class="dim">Switching element costs ' + c1 + ' and restarts at tier I.</div>';
    }
    if (t.type === 'coach') h += '<div class="dim">Attuned Coach lends its element (tier I) to unattuned towers in its aura.</div>';
    if (t.type === 'gale') h += '<div class="dim">Attuned Gale blows its element onto everything in its cone, and pushes poison clouds.</div>';
    return h + '</div>';
  }
  function attuneClick(action, t, ctx) {
    if (!t.data) t.data = {};
    const spend = (n) => (ctx.spend ? ctx.spend(n) : false);
    if (action.indexOf('el:') === 0) {
      const el = action.slice(3);
      if (!ELEMENTS[el] || (t.data.elem && t.data.elem.el === el)) return false;
      const cost = attuneCost(t, 1);
      if (!spend(cost)) return false;
      t.data.elem = { el, tier: 1 };
      t.spent = num(t.spent, 0) + cost;
      say(ctx, ELEMENTS[el].name.toUpperCase() + '!', t.x, t.y - 34, ELEMENTS[el].color);
      if (ctx.fx) ctx.fx('upgrade', t.x, t.y);
      return true;
    }
    if (action === 'elup') {
      const a = t.data.elem;
      if (!a || a.tier >= 3) return false;
      const cost = attuneCost(t, a.tier + 1);
      if (!spend(cost)) return false;
      a.tier++;
      t.spent = num(t.spent, 0) + cost;
      say(ctx, 'INFUSED ' + ['', 'I', 'II', 'III'][a.tier], t.x, t.y - 34, ELEMENTS[a.el].color);
      if (ctx.fx) ctx.fx('upgrade', t.x, t.y);
      return true;
    }
    return false;
  }
  function actionOf(arg) {
    if (typeof arg === 'string') return arg;
    const el = arg && arg.target && arg.target.closest && arg.target.closest('[data-kd]');
    return el ? el.getAttribute('data-kd') : null;
  }
  function wrapPanel() {
    const AI = KD.TowerAI;
    if (!AI || !AI.panel || AI.panel._elemental) return;
    const orig = AI.panel;
    const wrapped = function (t, ctx) {
      const p = orig.call(AI, t, ctx);
      if (!p || !p.html) return p;
      return {
        html: p.html + attuneHtml(t, ctx),
        onClick(arg, tt, c) {
          const a = actionOf(arg);
          if (a && (a.indexOf('el:') === 0 || a === 'elup')) return attuneClick(a, tt || t, c || ctx);
          return p.onClick ? p.onClick(arg, tt, c) : false;
        },
      };
    };
    wrapped._elemental = true;
    AI.panel = wrapped;
  }
  wrapPanel();

  // ----------------------------------------------------------------- export
  KD.ELEMENTS = ELEMENTS;
  KD.Elemental = {
    ELEMENTS, ORDER, REACTIONS, TIERS, ATTUNE_COST, AMBIENT, SIG, FIELD_INFO, MAX,
    matchup, elementOf, towerElement, applyStatus, hasStatus, activeStatuses, react, rkey,
    modifyHit, onHit, update, onKO, addField, attuneHtml, attuneClick, wrapPanel,
    state: () => S, reset: () => { S = null; },
    towerDebuffs(t) { const x = t._ex || {}, f = S ? S.frame : 0; return Object.keys(DEBUFF_EL).filter((k) => (k === 'zap' ? x.zapped : x[k]) > f); },
  };
})();

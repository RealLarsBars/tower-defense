// Knockout Defense: waves, wave modifiers, and the endless generator.
//
// Engine usage:
//   const wave = KD.WAVES.get(n, arenaId)       // n is 1-based
//   const plan = KD.WAVES.expand(wave, rng)     // [{frame, type, elite}] sorted
//   ctx.mods = wave.modifiers                   // enemies.js reads these
//   KD.WAVE_MODS[id].flags                      // engine-level effects (fog, towerSlow)
//   KD.WAVES.preview(wave)                      // [{type, name, count, elite}] for the UI
//
// Wave shape: { n, act, name, modifiers: [modId], groups: [group], boss?, mini?, bonus }
// Group: { type, count, spacing (frames between spawns), delay (frames from wave start), elite? }

(function () {
  const KD = (window.KD = window.KD || {});

  // ----------------------------------------------------------- modifiers
  // enemy.*: multipliers (weight, speed, percentScale, coins) or additions
  // (shield, startPercent, regen %/s). spawn.*: count/spacing multipliers and
  // elites per group. flags: things only the engine can do.
  const WAVE_MODS = {
    rush:      { name: 'Rush',          icon: '»',  desc: 'Enemies move 30% faster.', enemy: { speed: 1.3 }, difficulty: 2 },
    heavy:     { name: 'Heavy Gravity', icon: '▼',  desc: 'Enemies are 25% heavier.', enemy: { weight: 1.25 }, difficulty: 2 },
    feather:   { name: 'Low Gravity',   icon: '☁',  desc: 'Enemies are lighter but quicker.', enemy: { weight: 0.8, speed: 1.15 }, difficulty: 0 },
    shielded:  { name: 'Shield Wall',   icon: '◯',  desc: 'Every enemy carries a small shield.', enemy: { shield: 15 }, difficulty: 2 },
    regen:     { name: 'Second Wind',   icon: '+',  desc: 'Enemies heal 4% per second when not being hit.', enemy: { regen: 4 }, difficulty: 2 },
    glass:     { name: 'Glass Jaw',     icon: '◇',  desc: 'Enemies take 40% more % but run 25% faster.', enemy: { percentScale: 1.4, speed: 1.25 }, difficulty: 1 },
    tough:     { name: 'Thick Skin',    icon: '■',  desc: 'Enemies take 20% less % from hits.', enemy: { percentScale: 0.8 }, difficulty: 2 },
    swarm:     { name: 'Swarm',         icon: '∴',  desc: 'Twice as many enemies, packed tighter, each worth less.', enemy: { coins: 0.6 }, spawn: { count: 2, spacing: 0.6 }, difficulty: 3 },
    headstart: { name: 'Warmed Up',     icon: '%',  desc: 'Enemies arrive already at 35% but move faster.', enemy: { startPercent: 35, speed: 1.2 }, difficulty: 0 },
    sudden:    { name: 'Sudden Death',  icon: '!',  desc: 'Everyone starts at 80%, fast and heavy. One good hit.', enemy: { startPercent: 80, speed: 1.4, weight: 1.15 }, difficulty: 1 },
    bounty:    { name: 'Bounty',        icon: '$',  desc: 'Double coins, 20% more enemies.', enemy: { coins: 2 }, spawn: { count: 1.2 }, difficulty: 1 },
    fog:       { name: 'Fog',           icon: '≈',  desc: 'You only see enemies near your towers.', flags: { fog: true }, difficulty: 2 },
    jammed:    { name: 'Static',        icon: '⚡', desc: 'Towers recover 25% slower.', flags: { towerSlow: 1.25 }, difficulty: 2 },
    elite:     { name: 'Elite Squad',   icon: '♛',  desc: 'Each group has a crowned elite: heavier, 3x coins, costs 2 stocks.', spawn: { elites: 1 }, difficulty: 2 },
    stampede:  { name: 'Stampede',      icon: '≡',  desc: 'Enemies come in a tight rush.', spawn: { spacing: 0.45 }, difficulty: 2 },
  };
  for (const id in WAVE_MODS) WAVE_MODS[id].id = id;

  // ------------------------------------------------------------- helpers
  const G = (type, count, spacing, delay, extra) => Object.assign({ type, count, spacing, delay: delay || 0 }, extra);
  const S = 60; // one second in frames

  // ------------------------------------------------------------ campaign
  // Four acts of five waves. Each act introduces new enemies, has a
  // mini-boss on its 3rd wave and a boss on its 5th.
  const campaign = [
    // Act 1: the basics
    { name: 'First Contact', groups: [G('blob', 8, 70)] },
    { name: 'Heavy Feet', groups: [G('blob', 8, 55), G('brick', 3, 150, 4 * S)] },
    { name: 'The Wall', mini: 'ironclad', groups: [G('blob', 6, 60), G('bouncer', 5, 80, 3 * S), G('ironclad', 1, 0, 7 * S)] },
    { name: 'Shields Up', modifiers: ['bounty'], groups: [G('guard', 4, 110), G('bouncer', 6, 60, 2 * S), G('floater', 5, 80, 6 * S)] },
    { name: 'Big Bruiser', boss: 'bruiser', groups: [G('blob', 10, 45), G('brick', 2, 200, 3 * S), G('bruiser', 1, 0, 6 * S)] },

    // Act 2: tricks
    { name: 'Quick Feet', modifiers: ['rush'], groups: [G('sprinter', 8, 60), G('guard', 3, 120, 4 * S)] },
    { name: 'Field Medics', groups: [G('blob', 10, 40), G('mender', 2, 240, 2 * S), G('armored', 3, 150, 5 * S)] },
    { name: 'Hive', mini: 'hive', modifiers: ['feather'], groups: [G('floater', 6, 70), G('splitter', 4, 120, 3 * S), G('hive', 1, 0, 6 * S)] },
    { name: 'Weighed Down', modifiers: ['heavy'], groups: [G('anchor', 2, 300), G('brick', 4, 120, S), G('blob', 12, 35, 2 * S), G('shade', 4, 100, 6 * S)] },
    { name: 'The Conductor', boss: 'conductor', modifiers: ['bounty'], groups: [G('sprinter', 6, 50), G('mender', 2, 200, 2 * S), G('conductor', 1, 0, 5 * S)] },

    // Act 3: pressure
    { name: 'Glass Cannons', modifiers: ['glass', 'swarm'], groups: [G('bit', 12, 30), G('berserker', 4, 120, 3 * S), G('popper', 4, 100, 5 * S)] },
    { name: 'Underground', groups: [G('mole', 6, 90), G('mirror', 3, 140, 3 * S), G('guard', 4, 100, 5 * S)] },
    { name: 'The Duelist', mini: 'duelist', modifiers: ['jammed'], groups: [G('jammer', 2, 240), G('sprinter', 8, 50, S), G('duelist', 1, 0, 6 * S)] },
    { name: 'Warmed Up', modifiers: ['headstart', 'elite'], groups: [G('brick', 4, 120), G('chrome', 4, 120, 2 * S), G('ferry', 2, 240, 5 * S)] },
    { name: 'Gale and Ember', boss: 'gale', modifiers: ['regen'], groups: [G('blob', 10, 40), G('gale', 1, 0, 3 * S), G('ember', 1, 0, 3 * S + 40), G('mender', 2, 300, 6 * S)] },

    // Act 4: everything
    { name: 'Fog Bank', modifiers: ['fog'], groups: [G('shade', 6, 80), G('mole', 4, 120, 2 * S), G('regenerator', 5, 90, 4 * S)] },
    { name: 'Stampede', modifiers: ['stampede', 'rush'], groups: [G('blob', 20, 30), G('sprinter', 10, 30, 3 * S), G('brute', 2, 200, 6 * S)] },
    { name: 'Bounce House', mini: 'rubber', modifiers: ['feather', 'elite'], groups: [G('bouncer', 10, 50), G('floater', 8, 60, 2 * S), G('warden', 1, 0, 4 * S), G('rubber', 1, 0, 7 * S)] },
    { name: 'Last Stand', modifiers: ['shielded', 'tough'], groups: [G('armored', 5, 100), G('anchor', 2, 200, S), G('jammer', 2, 200, 3 * S), G('chrome', 5, 90, 5 * S), G('splitter', 5, 90, 7 * S)] },
    { name: 'The Undefeated', boss: 'champion', groups: [G('guard', 4, 90), G('berserker', 4, 90, 2 * S), G('champion', 1, 0, 5 * S), G('popper', 6, 120, 8 * S)] },
  ].map((w, i) => Object.assign({ n: i + 1, act: Math.floor(i / 5) + 1, modifiers: [], bonus: 10 + i * 3 }, w));

  // -------------------------------------------------------------- endless
  // After the campaign (or in an endless mode), waves come from a budget.
  // Enemies unlock in tiers; mods stack up as waves climb.
  const TIERS = [
    ['blob', 'brick', 'bouncer', 'guard', 'floater'],
    ['armored', 'sprinter', 'mender', 'anchor', 'splitter', 'shade'],
    ['berserker', 'mole', 'mirror', 'ferry', 'popper', 'jammer', 'chrome', 'regenerator', 'brute'],
  ];
  const MINIS = ['ironclad', 'hive', 'duelist', 'rubber', 'warden'];
  const BOSSES = [['bruiser'], ['conductor'], ['gale', 'ember'], ['champion']];
  const THEMES = [
    { name: 'Rush Hour', prefer: ['sprinter', 'bit', 'bouncer', 'berserker'] },
    { name: 'Iron Parade', prefer: ['brick', 'armored', 'chrome', 'brute', 'anchor'] },
    { name: 'Support Squad', prefer: ['mender', 'anchor', 'jammer', 'guard'] },
    { name: 'Now You See Me', prefer: ['shade', 'mole', 'mirror', 'floater'] },
    { name: 'Chain Reaction', prefer: ['popper', 'splitter', 'ferry', 'blob'] },
    { name: 'Shield Line', prefer: ['guard', 'mirror', 'chrome'] },
    { name: 'Grab Bag', prefer: [] },
  ];

  function mulberry(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const pick = (rng, arr) => arr[Math.floor(rng() * arr.length)];

  function generate(n, rng) {
    rng = rng || mulberry(n * 7919);
    const E = KD.ENEMIES || {};
    const pool = TIERS.slice(0, n < 6 ? 1 : n < 11 ? 2 : 3).flat().filter((t) => E[t]);
    const theme = pick(rng, THEMES);
    const preferred = theme.prefer.filter((t) => pool.includes(t));
    let budget = 8 + n * 2.6 + Math.pow(n, 1.35) * 0.6;
    const wave = { n, act: Math.min(4, Math.floor((n - 1) / 5) + 1), name: theme.name, modifiers: [], groups: [], bonus: 10 + n * 3, generated: true };

    // boss / mini-boss slots
    let delay = 0;
    if (n % 5 === 0) {
      const set = BOSSES[(n / 5 - 1) % BOSSES.length];
      wave.boss = set[0];
      wave.name = (E[set[0]] && E[set[0]].name) + (n > 20 ? ' Returns' : '');
      set.forEach((b, i) => wave.groups.push(G(b, 1, 0, 5 * S + i * 40)));
      budget *= 0.5;
    } else if (n % 5 === 3) {
      const m = MINIS[Math.floor(n / 5) % MINIS.length];
      wave.mini = m;
      wave.groups.push(G(m, 1, 0, 6 * S));
      budget *= 0.65;
    }

    // modifiers: none early, then 1, 2 (endless keeps climbing)
    const modCount = n < 4 ? 0 : n < 12 ? (rng() < 0.6 ? 1 : 0) : n < 25 ? 1 + (rng() < 0.4 ? 1 : 0) : 2 + (rng() < 0.3 ? 1 : 0);
    const modIds = Object.keys(WAVE_MODS).filter((m) => !(n < 8 && (m === 'swarm' || m === 'sudden' || m === 'fog')));
    while (wave.modifiers.length < modCount) {
      const m = pick(rng, modIds);
      if (!wave.modifiers.includes(m)) wave.modifiers.push(m);
    }
    const modDifficulty = wave.modifiers.reduce((s, m) => s + (WAVE_MODS[m].difficulty || 0), 0);
    budget *= 1 - Math.min(0.3, modDifficulty * 0.04);

    // fill groups
    const groupCount = 2 + Math.min(3, Math.floor(n / 6));
    for (let i = 0; i < groupCount && budget > 1; i++) {
      const type = preferred.length && rng() < 0.6 ? pick(rng, preferred) : pick(rng, pool);
      const cost = (E[type] && E[type].threat) || 1;
      const share = i === groupCount - 1 ? budget : budget * (0.3 + rng() * 0.3);
      const count = Math.max(1, Math.min(24, Math.round(share / cost)));
      budget -= count * cost;
      const spacing = Math.round(Math.max(24, 40 + cost * 18 - n) * (0.8 + rng() * 0.4));
      wave.groups.push(G(type, count, spacing, delay));
      delay += Math.round(count * spacing * (0.35 + rng() * 0.3));
    }
    wave.groups.sort((a, b) => a.delay - b.delay);
    return wave;
  }

  // ----------------------------------------------------------- utilities
  function get(n, arenaId) {
    const list = (arenaId && forArena[arenaId]) || campaign;
    return n <= list.length ? list[n - 1] : generate(n);
  }

  // Flatten a wave into a spawn schedule with modifiers applied.
  function expand(wave, rng) {
    rng = rng || mulberry(wave.n * 31 + 7);
    let countMul = 1, spacingMul = 1, elites = 0;
    for (const id of wave.modifiers || []) {
      const s = (WAVE_MODS[id] && WAVE_MODS[id].spawn) || {};
      if (s.count) countMul *= s.count;
      if (s.spacing) spacingMul *= s.spacing;
      if (s.elites) elites += s.elites;
    }
    const out = [];
    for (const g of wave.groups) {
      const E = KD.ENEMIES && KD.ENEMIES[g.type];
      const special = E && (E.boss || E.mini);
      const count = special ? g.count : Math.max(1, Math.round(g.count * countMul));
      const spacing = special ? g.spacing : Math.max(12, Math.round(g.spacing * spacingMul));
      const eliteIdx = new Set();
      if (!special) {
        const want = Math.min(count, elites + (g.elite || 0));
        while (eliteIdx.size < want) eliteIdx.add(Math.floor(rng() * count));
      }
      for (let i = 0; i < count; i++) out.push({ frame: g.delay + i * spacing, type: g.type, elite: eliteIdx.has(i) });
    }
    out.sort((a, b) => a.frame - b.frame);
    return out;
  }

  function preview(wave) {
    const sched = expand(wave);
    const map = new Map();
    for (const s of sched) {
      const k = s.type;
      if (!map.has(k)) map.set(k, { type: k, name: (KD.ENEMIES && KD.ENEMIES[k] && KD.ENEMIES[k].name) || k, count: 0, elite: 0 });
      const r = map.get(k);
      r.count++;
      if (s.elite) r.elite++;
    }
    return [...map.values()];
  }

  // Engine-level flags from active mods, merged. e.g. {fog: true, towerSlow: 1.25}
  function flags(wave) {
    const f = {};
    for (const id of wave.modifiers || []) {
      const fl = (WAVE_MODS[id] && WAVE_MODS[id].flags) || {};
      for (const k in fl) f[k] = typeof fl[k] === 'number' ? (f[k] || 1) * fl[k] : fl[k];
    }
    return f;
  }

  // Per-arena campaigns. Same waves everywhere for now; arenas can override.
  const forArena = {};

  KD.WAVE_MODS = WAVE_MODS;
  KD.WAVES = { campaign, forArena, get, generate, expand, preview, flags, mulberry, TIERS, MINIS, BOSSES };
})();

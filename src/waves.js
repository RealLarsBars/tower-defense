// Knockout Defense: waves, wave modifiers, stage wave sets and endless mode.
//
// What the engine and story read:
//   KD.WAVES.campaign            20-wave quick-play run (bosses on 5/10/15/20)
//   KD.WAVES.forStage[stageId]   wave list for each story stage ('1-1' ... '8-3', 'E-1')
//   KD.WAVES.generate(n, rng)    endless waves past the end of a list
//   KD.WAVES.counterWave(w, towerType)   copy of w re-mixed to counter a striker type
//   KD.WAVE_MODS[id]             wave modifiers (enemy stat changes are applied
//                                by enemies.js through ctx.waveMods; flags are for the engine)
//
// Wave shape: { n, name, modifiers: [modId], groups: [{type, count, spacing, delay, elite}], boss?, mini? }
// Groups are already "baked": count/spacing modifiers and elite picks are
// applied in the data, so the engine can spawn them exactly as listed.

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
    fog:       { name: 'Fog',           icon: '≈',  desc: 'Strikers can only see 80% as far.', flags: { fog: true }, difficulty: 2 },
    jammed:    { name: 'Static',        icon: '⚡', desc: 'Towers recover 25% slower.', flags: { towerSlow: 1.25 }, difficulty: 2 },
    elite:     { name: 'Elite Squad',   icon: '♛',  desc: 'Each group has a crowned elite: heavier, 3x coins, costs 2 stocks.', spawn: { elites: 1 }, difficulty: 2 },
    stampede:  { name: 'Stampede',      icon: '≡',  desc: 'Enemies come in a tight rush.', spawn: { spacing: 0.45 }, difficulty: 2 },
    // elemental tides: every enemy in the wave takes on one element (resists it,
    // uses its attack). Bosses keep their own.
    ember_tide:  { name: 'Ember Tide',  icon: '▲', infuse: 'fire',   desc: 'Every enemy is Fire: they drop embers that scorch towers. Ice and Poison towers shine.', difficulty: 2 },
    frost_tide:  { name: 'Frost Front', icon: '❄', infuse: 'ice',    desc: 'Every enemy is Ice: their frost aura chills towers. Bring Fire.', difficulty: 2 },
    thunderhead: { name: 'Thunderhead', icon: 'ϟ', infuse: 'shock',  desc: 'Every enemy is Shock: they zap nearby towers. Ice grounds them.', difficulty: 2 },
    eclipse:     { name: 'Eclipse',     icon: '☾', infuse: 'dark',   desc: 'Every enemy is Dark: they hex towers to hit softer. Shock lights them up.', difficulty: 2 },
    miasma:      { name: 'Miasma',      icon: '☁', infuse: 'poison', desc: 'Every enemy is Poison and bursts into spores when KO\'d. Dark devours them; Fire makes them explode.', difficulty: 2 },
  };
  for (const id in WAVE_MODS) WAVE_MODS[id].id = id;
  const TIDE_FOR = { fire: 'ember_tide', ice: 'frost_tide', shock: 'thunderhead', dark: 'eclipse', poison: 'miasma' };
  const isTide = (m) => !!(WAVE_MODS[m] && WAVE_MODS[m].infuse);

  // ------------------------------------------------------------- helpers
  const G = (type, count, spacing, delay, extra) => Object.assign({ type, count, spacing, delay: delay || 0 }, extra);
  const S = 60; // one second in frames

  // ------------------------------------------------------------ campaign
  // Four acts of five waves. Each act introduces new enemies, has a
  // mini-boss (4th wave in act 1, 3rd after) and a boss on its 5th.
  const campaign = [
    // Act 1: the basics
    { name: 'First Contact', groups: [G('blob', 4, 110)] },
    { name: 'Heavy Feet', groups: [G('blob', 6, 70), G('brick', 2, 170, 4 * S)] },
    { name: 'Shields Up', groups: [G('guard', 2, 140), G('blob', 5, 60, 2 * S), G('floater', 2, 100, 6 * S)] },
    { name: 'The Wall', mini: 'ironclad', groups: [G('blob', 6, 60), G('bouncer', 3, 90, 3 * S), G('ironclad', 1, 0, 7 * S)] },
    { name: 'Grumble', boss: 'grumble', groups: [G('blob', 10, 45), G('brick', 2, 200, 3 * S), G('grumble', 1, 0, 6 * S)] },

    // Act 2: tricks
    { name: 'Quick Feet', modifiers: ['rush'], groups: [G('sprinter', 8, 60), G('guard', 3, 120, 4 * S)] },
    { name: 'Field Medics', modifiers: ['thunderhead'], groups: [G('blob', 10, 40), G('mender', 2, 240, 2 * S), G('armored', 3, 150, 5 * S)] },
    { name: 'Hive', mini: 'hive', modifiers: ['feather'], groups: [G('floater', 6, 70), G('splitter', 4, 120, 3 * S), G('hive', 1, 0, 6 * S)] },
    { name: 'Weighed Down', modifiers: ['heavy', 'miasma'], groups: [G('anchor', 2, 300), G('brick', 4, 120, S), G('blob', 12, 35, 2 * S), G('shade', 4, 100, 6 * S)] },
    { name: 'The Conductor', boss: 'conductor', modifiers: ['bounty'], groups: [G('sprinter', 6, 50), G('mender', 2, 200, 2 * S), G('conductor', 1, 0, 5 * S)] },

    // Act 3: pressure
    { name: 'Glass Cannons', modifiers: ['glass', 'swarm', 'ember_tide'], groups: [G('bit', 12, 30), G('berserker', 4, 120, 3 * S), G('popper', 4, 100, 5 * S)] },
    { name: 'Cold Ground', modifiers: ['frost_tide'], groups: [G('mole', 6, 90), G('mirror', 3, 140, 3 * S), G('guard', 4, 100, 5 * S)] },
    { name: 'The Duelist', mini: 'duelist', modifiers: ['jammed'], groups: [G('jammer', 2, 240), G('sprinter', 8, 50, S), G('duelist', 1, 0, 6 * S)] },
    { name: 'Warmed Up', modifiers: ['headstart', 'elite'], groups: [G('brick', 4, 120), G('chrome', 4, 120, 2 * S), G('ferry', 2, 240, 5 * S)] },
    { name: 'Gale and Ember', boss: 'gale', modifiers: ['regen'], groups: [G('blob', 10, 40), G('gale', 1, 0, 3 * S), G('ember', 1, 0, 3 * S + 40), G('mender', 2, 300, 6 * S)] },

    // Act 4: everything
    { name: 'Fog Bank', modifiers: ['fog', 'eclipse'], groups: [G('shade', 6, 80), G('mole', 4, 120, 2 * S), G('regenerator', 5, 90, 4 * S)] },
    { name: 'Stampede', modifiers: ['stampede', 'rush'], groups: [G('blob', 20, 30), G('sprinter', 10, 30, 3 * S), G('brute', 2, 200, 6 * S)] },
    { name: 'Bounce House', mini: 'rubber', modifiers: ['feather', 'elite'], groups: [G('bouncer', 10, 50), G('floater', 8, 60, 2 * S), G('warden', 1, 0, 4 * S), G('rubber', 1, 0, 7 * S)] },
    { name: 'Last Stand', modifiers: ['shielded', 'tough'], groups: [G('armored', 5, 100), G('anchor', 2, 200, S), G('jammer', 2, 200, 3 * S), G('chrome', 5, 90, 5 * S), G('splitter', 5, 90, 7 * S)] },
    { name: 'Marrow Vane', boss: 'vane', groups: [G('guard', 4, 90), G('berserker', 4, 90, 2 * S), G('vane', 1, 0, 5 * S), G('popper', 6, 120, 8 * S)] },
  ].map((w, i) => Object.assign({ n: i + 1, act: Math.floor(i / 5) + 1, modifiers: [], bonus: 10 + i * 3 }, w));
  // (baked at the bottom of the file once helpers exist)

  // -------------------------------------------------------------- endless
  // After the campaign (or in an endless mode), waves come from a budget.
  // Enemies unlock in tiers; mods stack up as waves climb.
  const TIERS = [
    ['blob', 'brick', 'bouncer', 'guard', 'floater'],
    ['armored', 'sprinter', 'mender', 'anchor', 'splitter', 'shade'],
    ['berserker', 'mole', 'mirror', 'ferry', 'popper', 'jammer', 'chrome', 'regenerator', 'brute'],
  ];
  const MINIS = ['ironclad', 'hive', 'duelist', 'rubber', 'warden'];
  const BOSSES = [['grumble'], ['sifter'], ['tidecaller'], ['conductor'], ['gardener'], ['auditor'], ['gale', 'ember'], ['rimeback'], ['hollow_ines'], ['vane']];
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
  // how much the wave's modifiers multiply enemy counts when baked (Swarm x2, Bounty x1.2)
  const spawnCountMult = (mods) => (mods || []).reduce((k, m) => k * ((WAVE_MODS[m] && WAVE_MODS[m].spawn && WAVE_MODS[m].spawn.count) || 1), 1);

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
      if (!wave.modifiers.includes(m) && !(isTide(m) && wave.modifiers.some(isTide))) wave.modifiers.push(m);
    }
    const modDifficulty = wave.modifiers.reduce((s, m) => s + (WAVE_MODS[m].difficulty || 0), 0);
    budget *= 1 - Math.min(0.3, modDifficulty * 0.04);
    budget /= spawnCountMult(wave.modifiers);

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

  // ------------------------------------------------------------- baking
  // Apply spawn modifiers (count, spacing, elites) to the groups so the data
  // is final. Bosses and mini-bosses are never multiplied.
  const isSpecial = (type) => { const d = KD.ENEMIES && KD.ENEMIES[type]; return !!(d && (d.boss || d.mini)); };
  function bake(wave, rng) {
    if (wave.baked) return wave;
    rng = rng || mulberry(hash(String(wave.id || wave.name || '') + wave.n));
    let countMul = 1, spacingMul = 1, elites = 0;
    for (const id of wave.modifiers || []) {
      const sp = (WAVE_MODS[id] && WAVE_MODS[id].spawn) || {};
      if (sp.count) countMul *= sp.count;
      if (sp.spacing) spacingMul *= sp.spacing;
      if (sp.elites) elites += sp.elites;
    }
    const groups = [];
    for (const g of wave.groups) {
      if (isSpecial(g.type)) { groups.push(Object.assign({}, g)); continue; }
      let count = Math.max(1, Math.round(g.count * countMul));
      const spacing = Math.max(12, Math.round(g.spacing * spacingMul));
      const want = Math.min(count, elites + (typeof g.elite === 'number' ? g.elite : g.elite ? 1 : 0));
      if (want > 0) {
        // pull elites out as their own one-enemy groups at random slots
        const slots = new Set();
        while (slots.size < want) slots.add(Math.floor(rng() * count));
        for (const i of slots) groups.push({ type: g.type, count: 1, spacing: 0, delay: g.delay + i * spacing + Math.round(spacing / 2), elite: true });
        count -= want;
      }
      if (count > 0) groups.push({ type: g.type, count, spacing, delay: g.delay });
    }
    groups.sort((a, b) => a.delay - b.delay);
    return Object.assign({}, wave, { groups, baked: true });
  }

  function hash(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }

  // --------------------------------------------------------- story stages
  // Story stage list (from story-data.js). The story owns names, arenas,
  // dialogue and stage-level modifiers; this file owns what walks the path.
  const STAGES = [
    ['1-1', 4, null, ['blob']],
    ['1-2', 5, null, ['blob', 'brick', 'bouncer']],
    ['1-3', 5, 'grumble', ['blob', 'brick', 'bouncer', 'guard']],
    ['2-1', 5, null, ['blob', 'bouncer', 'guard']],
    ['2-2', 6, null, ['blob', 'brick', 'guard', 'floater']],
    ['2-3', 6, 'sifter', ['floater', 'bouncer', 'guard', 'brick']],
    ['3-1', 6, null, ['guard', 'floater', 'bouncer', 'blob']],
    ['3-2', 6, null, ['armored', 'brick', 'guard', 'floater']],
    ['3-3', 7, 'tidecaller', ['armored', 'guard', 'floater', 'bouncer', 'brick']],
    ['4-1', 6, null, ['blob', 'floater', 'bouncer', 'guard']],
    ['4-2', 7, null, ['brick', 'armored', 'floater', 'guard', 'bouncer']],
    ['4-3', 7, 'gardener', ['blob', 'brick', 'floater', 'guard', 'armored']],
    ['5-1', 7, null, ['guard', 'bouncer', 'armored', 'floater', 'blob']],
    ['5-2', 7, null, ['bouncer', 'floater', 'brick', 'guard', 'armored']],
    ['5-3', 8, 'auditor', ['guard', 'armored', 'brick', 'bouncer', 'floater']],
    ['6-1', 7, null, ['blob', 'brick', 'bouncer', 'guard', 'floater']],
    ['6-2', 7, null, ['armored', 'guard', 'floater', 'bouncer', 'brick']],
    ['6-3', 8, 'rimeback', ['brick', 'armored', 'guard', 'floater', 'bouncer']],
    ['7-1', 8, null, ['blob', 'brick', 'bouncer', 'guard', 'floater', 'armored']],
    ['7-2', 8, null, ['floater', 'armored', 'guard', 'bouncer', 'brick']],
    ['7-3', 9, 'hollow_ines', ['guard', 'armored', 'floater', 'bouncer', 'brick', 'blob']],
    ['8-1', 9, null, ['blob', 'brick', 'bouncer', 'guard', 'floater', 'armored']],
    ['8-2', 9, null, ['armored', 'guard', 'floater', 'brick', 'bouncer']],
    ['8-3', 10, 'vane', ['blob', 'brick', 'bouncer', 'guard', 'floater', 'armored']],
  ];
  // New enemies this file adds on top of the story's lists, one per stage,
  // so every stage has something you haven't seen yet.
  const DEBUTS = {
    '1-1': 'bit', '1-2': 'sprinter', '1-3': 'popper',
    '2-1': 'splitter', '2-2': 'mole', '2-3': 'ferry',
    '3-1': 'mirror', '3-2': 'mender', '3-3': 'anchor',
    '4-1': 'regenerator', '4-2': 'shade', '4-3': 'berserker',
    '5-1': 'chrome', '5-2': 'jammer', '5-3': null,
    '6-1': 'brute', '6-2': null, '6-3': null,
  };
  // Mini-bosses and guest bosses in the middle stage of each world.
  const STAGE_MINIS = {
    '2-2': 'hive', '3-2': 'warden', '4-2': 'duelist', '5-2': 'rubber',
    '6-2': 'ironclad', '7-2': ['gale', 'ember'], '8-2': 'conductor',
  };
  // Story stage modifiers that overlap ours, so we don't double up.
  const STORY_OVERLAP = { low_gravity: ['feather', 'heavy'], fog: ['fog'], stale_harsh: [], ice: ['feather'], budget_tight: ['bounty'] };
  const STAGE_MODS = {
    '2-2': ['budget_tight'], '4-1': ['vines'], '4-2': ['falling_glass'], '5-1': ['lightning'], '5-2': ['wind_shifting'],
    '5-3': ['stale_harsh'], '6-1': ['ice'], '6-2': ['ice'], '6-3': ['ice'], '7-1': ['low_gravity'], '7-2': ['low_gravity', 'fog'],
    '7-3': ['low_gravity'], '8-1': ['low_gravity'], '8-2': ['low_gravity'], '8-3': ['low_gravity'],
  };

  // each world's ley-line element (matches KD.Elemental.AMBIENT by arena)
  const WORLD_ELEMENT = { 1: 'fire', 2: 'poison', 3: 'ice', 4: 'poison', 5: 'shock', 6: 'ice', 7: 'dark', 8: 'dark' };

  const WAVE_NAMES = {
    open: ['Warm-Up', 'First Bell', 'Opening Round', 'Feeling Out'],
    mid: ['Pressure', 'Crossfire', 'Mixed Bag', 'Pile-Up', 'Second Round', 'Momentum', 'Scramble'],
    late: ['Last Push', 'Final Bell', 'Overtime', 'All In'],
  };

  function plural(name) {
    if (/ed$/.test(name)) return name + ' Squad';
    if (/[^aeiou]y$/.test(name)) return name.slice(0, -1) + 'ies';
    if (/s$/.test(name)) return name + ' Rush';
    return name + 's';
  }

  function buildStage(id, waveCount, boss, storyEnemies, prevPool) {
    const [w, s] = id.split('-').map(Number);
    const rng = mulberry(hash('stage' + id));
    const E = KD.ENEMIES || {};
    const debut = DEBUTS[id];
    const pool = Array.from(new Set([].concat(storyEnemies, prevPool, debut ? [debut] : []))).filter((t) => E[t] && !isSpecial(t));
    const blocked = new Set();
    for (const m of STAGE_MODS[id] || []) for (const x of STORY_OVERLAP[m] || []) blocked.add(x);
    const modPool = Object.keys(WAVE_MODS).filter((m) => !blocked.has(m) && !isTide(m) && !(w < 4 && (m === 'sudden' || m === 'swarm' || m === 'fog')));
    // from world 2 on, one wave per stage rides the world's elemental tide
    const tide = w >= 2 && WORLD_ELEMENT[w] ? TIDE_FOR[WORLD_ELEMENT[w]] : null;
    const tideWave = tide ? Math.max(2, Math.ceil(waveCount * 0.5) + (s - 2)) : 0;
    const mini = STAGE_MINIS[id];
    const miniWave = mini ? (Array.isArray(mini) ? waveCount : Math.ceil(waveCount * 0.6)) : 0;
    const waves = [];

    for (let k = 1; k <= waveCount; k++) {
      const last = k === waveCount;
      const t = waveCount > 1 ? (k - 1) / (waveCount - 1) : 1;
      let budget = (6.5 + 3.6 * (w - 1) + 1.75 * (s - 1)) * (0.55 + (1.05 + 0.2 * (w - 1)) * t); // later worlds climb harder within a stage
      const wave = { id: id + '-' + k, n: k, stage: id, name: '', modifiers: [], groups: [], bonus: 10 + w * 4 + k * 2 };
      let delay = 0;

      // the boss wave: a short escort, then the boss
      if (boss && last) {
        wave.boss = boss;
        wave.name = (E[boss] && E[boss].name) || boss;
        budget *= 0.55;
      } else if (k === miniWave) {
        const list = Array.isArray(mini) ? mini : [mini];
        wave.mini = list[0];
        wave.name = list.map((m) => (E[m] && E[m].name) || m).join(' and ');
        budget *= 0.6;
      }

      // modifiers ramp up with the world
      const modChance = w < 2 ? 0 : w < 4 ? (k % 3 === 0 ? 0.8 : 0.1) : w < 7 ? 0.5 : 0.85;
      // wave 1 is always clean, so a stage never opens on a pile-up
      if (k > 1 && !(boss && last && w < 7) && rng() < modChance) {
        wave.modifiers.push(pick(rng, modPool));
        if (w >= 7 && k > 3 && rng() < 0.35) { const m2 = pick(rng, modPool); if (!wave.modifiers.includes(m2)) wave.modifiers.push(m2); }
      }
      if (k === tideWave && !wave.boss) wave.modifiers.unshift(tide);
      const modDiff = wave.modifiers.reduce((a, m) => a + (WAVE_MODS[m].difficulty || 0), 0);
      budget *= 1 - Math.min(0.3, modDiff * 0.05);
      budget /= spawnCountMult(wave.modifiers); // Swarm/Bounty multiply the count when baked: keep the threat the same

      // the debut enemy shows up alone on wave 2 (or 1 in short stages), then mixes in
      const groupsWanted = Math.min(4, 1 + Math.floor((w + k) / 3));
      const picks = [];
      if (debut && k === Math.min(2, waveCount)) picks.push(debut);
      while (picks.length < groupsWanted) {
        // favour the story's enemies for this stage and recent debuts
        const r = rng();
        const src = r < 0.5 ? storyEnemies : r < 0.75 && debut ? [debut] : pool;
        const type = pick(rng, src.filter((x) => E[x]));
        if (!picks.includes(type) || pool.length <= picks.length) picks.push(type);
      }
      picks.forEach((type, gi) => {
        const cost = (E[type] && E[type].threat) || 1;
        const share = gi === picks.length - 1 ? budget : budget * (0.35 + rng() * 0.3);
        const count = Math.max(1, Math.min(20, Math.round(share / cost)));
        budget -= count * cost;
        const spacing = Math.round(Math.max(26, 34 + cost * 16 - w * 2) * (0.85 + rng() * 0.3));
        wave.groups.push(G(type, count, spacing, delay));
        delay += Math.round(count * spacing * (0.4 + rng() * 0.25));
      });
      // Encore: a stage without a boss ends on a crowned elite, so the last wave still matters
      if (last && !wave.boss && w >= 2 && wave.groups.length) { wave.groups[wave.groups.length - 1].elite = 1; wave.encore = true; }
      if (wave.boss) {
        const set = BOSSES.find((b) => b[0] === boss) || [boss];
        set.forEach((b, i) => wave.groups.push(G(b, 1, 0, Math.max(4 * S, delay * 0.6) + i * 40)));
      } else if (wave.mini) {
        const list = Array.isArray(mini) ? mini : [mini];
        list.forEach((m, i) => wave.groups.push(G(m, 1, 0, Math.max(4 * S, delay * 0.5) + i * 40)));
      }
      if (!wave.name && wave.encore) wave.name = 'Encore';
      if (!wave.name) {
        const bucket = k === 1 ? 'open' : last ? 'late' : 'mid';
        const main = E[picks[picks.length - 1]];
        wave.name = rng() < 0.5 && main ? plural(main.name) : pick(rng, WAVE_NAMES[bucket]);
      }
      wave.groups.sort((a, b) => a.delay - b.delay);
      waves.push(bake(wave, rng));
    }
    return { waves, pool };
  }

  const forStage = {};
  {
    let pool = [];
    for (const [id, n, boss, enemies] of STAGES) {
      const r = buildStage(id, n, boss, enemies, pool);
      forStage[id] = r.waves;
      pool = r.pool;
    }
    // Epilogue endless stage: the generator, starting easy.
    forStage['E-1'] = Array.from({ length: 30 }, (_, i) => Object.assign(bake(generate(i + 1)), { stage: 'E-1' }));
  }

  // ------------------------------------------------------- counter waves
  // What beats each striker. Used by the Hollow Tactician's story beat
  // ("changes the next wave to counter your best tower"), and handy for any
  // adaptive mode.
  const COUNTERS = {
    jabber: ['armored', 'chrome', 'brute'],
    slugger: ['sprinter', 'bouncer', 'guard'],
    spinner: ['bouncer', 'shade', 'brute'],
    spiker: ['floater', 'sprinter', 'regenerator'],
    grabber: ['brute', 'anchor', 'brick'],
    zapper: ['mirror', 'guard', 'chrome'],
    gale: ['anchor', 'brick', 'armored'],
    trapper: ['floater', 'bouncer', 'mole'],
    tether: ['sprinter', 'shade', 'mole'],
    coach: ['jammer', 'mirror', 'duelist'],
  };
  function counterWave(wave, towerType, rng) {
    const list = (COUNTERS[towerType] || ['armored', 'mirror', 'shade']).filter((t) => KD.ENEMIES && KD.ENEMIES[t] && !isSpecial(t));
    rng = rng || mulberry(hash(String(wave.id || wave.n) + towerType));
    const groups = wave.groups.map((g) => {
      if (isSpecial(g.type) || rng() > 0.5) return Object.assign({}, g);
      const type = pick(rng, list);
      const ratio = ((KD.ENEMIES[g.type] && KD.ENEMIES[g.type].threat) || 1) / ((KD.ENEMIES[type] && KD.ENEMIES[type].threat) || 1);
      return Object.assign({}, g, { type, count: Math.max(1, Math.round(g.count * ratio)) });
    });
    return Object.assign({}, wave, { groups, countered: towerType });
  }

  // ----------------------------------------------------------- utilities
  function get(n, listOrStage) {
    const list = Array.isArray(listOrStage) ? listOrStage : (listOrStage && (forStage[listOrStage] || forArena[listOrStage])) || campaign;
    return n <= list.length ? list[n - 1] : generate(n);
  }

  // Flatten a wave into a spawn schedule: [{frame, type, elite}] sorted.
  function expand(wave) {
    const w = bake(wave);
    const out = [];
    for (const g of w.groups) for (let i = 0; i < g.count; i++) out.push({ frame: g.delay + i * g.spacing, type: g.type, elite: !!g.elite });
    out.sort((a, b) => a.frame - b.frame);
    return out;
  }

  function preview(wave) {
    const map = new Map();
    for (const s of expand(wave)) {
      if (!map.has(s.type)) map.set(s.type, { type: s.type, name: (KD.ENEMIES && KD.ENEMIES[s.type] && KD.ENEMIES[s.type].name) || s.type, count: 0, elite: 0 });
      const r = map.get(s.type);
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

  const generateRaw = generate;
  function generateBaked(n, rng) { return bake(generateRaw(n, rng)); }

  // Arena-specific lists can be added here; the engine falls back to campaign.
  const forArena = {};
  const bakedCampaign = campaign.map((w) => bake(w));

  KD.WAVE_MODS = WAVE_MODS;
  KD.WAVES = {
    campaign: bakedCampaign, forStage, forArena, get, generate: generateBaked, expand, preview, flags,
    counterWave, bake, mulberry, TIERS, MINIS, BOSSES, STAGES, DEBUTS, COUNTERS,
  };
})();

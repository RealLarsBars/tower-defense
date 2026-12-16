/*
 * Knockout Defense: meta progression between runs.
 *
 * Plain script, no dependencies. Exposes window.Progress.
 *
 * Two currencies:
 *   XP    -> player Rank. Ranks unlock towers, arenas and mutators.
 *   Gears -> spent in the perk tree (free respec any time).
 *
 * Engine hooks (see README section in PROGRESSION.md):
 *   Progress.getRunConfig(arenaId, difficultyId, mutatorIds) -> run config
 *   Progress.recordRun(result)                               -> rewards
 *   Progress.openHub(parent, { onPlay(arenaId, difficultyId, mutatorIds) })
 *   Progress.showRunSummary(rewards, onDone)
 *   Progress.saveRunState(obj) / loadRunState() / clearRunState()
 */
(function (global) {
  'use strict';

  var SAVE_KEY = 'knockoutDefense.save';
  var RUN_KEY = 'knockoutDefense.run';
  var SAVE_VERSION = 1;

  // ---------------------------------------------------------------- content

  var TOWERS = [
    { id: 'jabber',  name: 'Jabber',  rank: 1, blurb: 'Fast jabs that build % and keep enemies stunned.' },
    { id: 'slugger', name: 'Slugger', rank: 1, blurb: 'Slow charged smash. The finisher.' },
    { id: 'spinner', name: 'Spinner', rank: 2, blurb: 'Spinning hitbox that shoves crowds back down the path.' },
    { id: 'zapper',  name: 'Zapper',  rank: 3, blurb: 'Ranged pellets. Freezes on hit and cracks shields.' },
    { id: 'grabber', name: 'Grabber', rank: 5, blurb: 'Grabs and throws enemies where you aim it.' },
    { id: 'spiker',  name: 'Spiker',  rank: 7, blurb: 'Downward spike. Instant KO over a pit.' },
    { id: 'gale',    name: 'Gale',    rank: 10, blurb: 'A fan that blows a cone of wind. Higher % enemies blow farther.' },
    { id: 'trapper', name: 'Trapper', rank: 12, blurb: 'Drops traps on the path that work while it reloads.' },
    { id: 'tether',  name: 'Tether',  rank: 14, blurb: 'Fires a chain hook that drags an enemy back toward it.' },
    { id: 'coach',   name: 'Coach',   rank: 16, blurb: 'Never attacks. Buffs every tower in its aura.' }
  ];

  // Arenas unlock by rank OR by a milestone, whichever comes first.
  var ARENAS = [
    { id: 'flat',   name: 'Rooftop Ring',  waves: 20, rank: 1,
      blurb: 'Wide and flat. Learn the ropes.', color: '#4fb3ff' },
    { id: 'pits',   name: 'Quarry Gaps',   waves: 20, rank: 4,
      blurb: 'Holes in the floor. Spikers feast here.', color: '#ffb347',
      milestone: { text: 'or reach wave 10 on Rooftop Ring', test: function (s) { return bestWave(s, 'flat') >= 10; } } },
    { id: 'moving', name: 'Cargo Lift',    waves: 20, rank: 8,
      blurb: 'A platform that slides under your towers\' reach.', color: '#b98cff',
      milestone: { text: 'or win a run on Quarry Gaps', test: function (s) { return hasWin(s, 'pits'); } } }
  ];

  // Story worlds (stage elements live in src/stages.js). Each opens for free
  // play once you beat that world's boss stage in the campaign, or at a Rank.
  [
    ['plaza',      1, 'Breakwater Plaza',   '#feca57', 'Seaside plaza with boost buoys and a sweeping tide.'],
    ['sieve',      2, 'The Sieve',          '#a29bfe', 'Holes, grates and trapdoors everywhere.'],
    ['tidewheel',  3, 'Tidewheel',          '#48dbfb', 'A turning clock arena. Your towers ride the wheel.'],
    ['glasshouse', 4, 'Glasshouse Gardens', '#7bed9f', 'Bounce bulbs and floaty spores.'],
    ['stormspire', 5, 'Stormspire',         '#f9f871', 'Storm islands, lightning rods and wind lanes.'],
    ['frostline',  6, 'Frostline Docks',    '#e0f7ff', 'Everything slides. Thin ice and a swinging crane.'],
    ['underdraft', 7, 'The Underdraft',     '#9b59b6', 'Low gravity over the endless fall.'],
    ['anchor',     8, 'The Anchor',         '#d4a373', 'A swaying deck with moving blast lines.']
  ].forEach(function (w) {
    var id = w[0], n = w[1];
    ARENAS.push({ id: id, name: w[2], waves: 20, rank: 4 + 2 * n, color: w[3], blurb: w[4], world: n,
      milestone: { text: 'or beat World ' + n + ' in the story', test: function (s) { return storyWorldCleared(n) || hasWin(s, id); } } });
  });

  var DIFFICULTIES = [
    { id: 'chill', name: 'Chill', blurb: '6 stocks, lighter and slower enemies.',
      stocks: 6, weightMult: 0.85, speedMult: 0.85, startPercent: 0, gearMult: 0.6, xpMult: 0.75 },
    { id: 'standard', name: 'Standard', blurb: '4 stocks. The intended experience.',
      stocks: 4, weightMult: 1, speedMult: 1, startPercent: 0, gearMult: 1, xpMult: 1 },
    { id: 'brutal', name: 'Brutal', blurb: '3 stocks, heavier and faster enemies.',
      stocks: 3, weightMult: 1.2, speedMult: 1.15, startPercent: 0, gearMult: 1.6, xpMult: 1.4,
      unlock: { text: 'Win any arena on Standard', test: function (s) { return anyWin(s, ['standard', 'brutal', 'knockout']); } } },
    { id: 'knockout', name: 'Knockout', blurb: 'One stock. Enemies hit the scale heavy.',
      stocks: 1, weightMult: 1.35, speedMult: 1.2, startPercent: 0, gearMult: 2.5, xpMult: 2,
      unlock: { text: 'Win any arena on Brutal', test: function (s) { return anyWin(s, ['brutal', 'knockout']); } } }
  ];

  // Optional run modifiers. Each makes the run harder and pays more.
  var MUTATORS = [
    { id: 'heavy',  name: 'Heavyweights', rank: 4,  bonus: 0.25, blurb: 'Enemies are 30% heavier.',
      apply: function (c) { c.enemy.weightMult *= 1.3; } },
    { id: 'rush',   name: 'Rush Hour',    rank: 6,  bonus: 0.25, blurb: 'Enemies move 20% faster.',
      apply: function (c) { c.enemy.speedMult *= 1.2; } },
    { id: 'swarm',  name: 'Swarm',        rank: 9,  bonus: 0.35, blurb: '30% more enemies per wave.',
      apply: function (c) { c.enemy.countMult *= 1.3; } },
    { id: 'pricey', name: 'Inflation',    rank: 11, bonus: 0.2,  blurb: 'Towers and upgrades cost 25% more.',
      apply: function (c) { c.mods.costMult *= 1.25; } },
    { id: 'thin',   name: 'Thin Ice',     rank: 13, bonus: 0.3,  blurb: 'Start with one less stock (min 1).',
      apply: function (c) { c.stocks = Math.max(1, c.stocks - 1); } },
    { id: 'armor',  name: 'Iron Skin',    rank: 15, bonus: 0.35, blurb: 'All enemies shrug off hitstun under 15%.',
      apply: function (c) { c.enemy.armorPercent = Math.max(c.enemy.armorPercent, 15); } }
  ];

  // Perk tree: three branches. cost[i] is the gear price of rank i+1.
  // req: [perkId, rankNeeded]. apply(mods, rank) mutates the run modifiers.
  var PERKS = [
    // Power: hit harder
    { id: 'heavyHands', branch: 'power', name: 'Heavy Hands', max: 3, cost: [40, 80, 140],
      desc: '+5% knockback per rank.', apply: function (m, r) { m.kbMult *= 1 + 0.05 * r; } },
    { id: 'quickDraw', branch: 'power', name: 'Quick Draw', max: 3, cost: [60, 110, 180], req: ['heavyHands', 1],
      desc: '-6% tower startup frames per rank.', apply: function (m, r) { m.startupMult *= 1 - 0.06 * r; } },
    { id: 'sharpEdge', branch: 'power', name: 'Sharp Edge', max: 3, cost: [60, 110, 180], req: ['heavyHands', 1],
      desc: '+8% hit damage (adds more %) per rank.', apply: function (m, r) { m.dmgMult *= 1 + 0.08 * r; } },
    { id: 'sweetSpot', branch: 'power', name: 'Sweet Spot', max: 3, cost: [90, 160, 250], req: ['quickDraw', 2],
      desc: '5% chance per rank for a hit to deal 1.6x knockback.', apply: function (m, r) { m.critChance += 0.05 * r; } },
    { id: 'freshMoves', branch: 'power', name: 'Fresh Moves', max: 2, cost: [100, 200], req: ['sharpEdge', 2],
      desc: 'Repeated hits from one tower lose 25% less power per rank.', apply: function (m, r) { m.staleDecayMult *= 1 - 0.25 * r; } },
    { id: 'finisher', branch: 'power', name: 'Finisher', max: 1, cost: [400], req: ['sweetSpot', 3],
      desc: 'Enemies above 100% take +25% knockback.', apply: function (m) { m.highPercentKbBonus += 0.25; } },

    // Hustle: more coins
    { id: 'pocketChange', branch: 'hustle', name: 'Pocket Change', max: 4, cost: [30, 60, 100, 150],
      desc: '+25 starting coins per rank.', apply: function (m, r) { m.startCoins += 25 * r; } },
    { id: 'prizeMoney', branch: 'hustle', name: 'Prize Money', max: 3, cost: [60, 120, 200], req: ['pocketChange', 1],
      desc: '+8% coins per KO per rank.', apply: function (m, r) { m.koCoinMult *= 1 + 0.08 * r; } },
    { id: 'resale', branch: 'hustle', name: 'Resale Value', max: 2, cost: [50, 110], req: ['pocketChange', 1],
      desc: 'Selling refunds +10% more per rank.', apply: function (m, r) { m.sellRefund += 0.1 * r; } },
    { id: 'interest', branch: 'hustle', name: 'Savings', max: 3, cost: [100, 180, 280], req: ['prizeMoney', 2],
      desc: 'Earn 2% of banked coins after each wave per rank.', apply: function (m, r) { m.interestRate += 0.02 * r; } },
    // (ids kept so old saves keep their ranks; these two used to point at a
    // between-wave pick screen that never existed, so they did nothing)
    { id: 'reroll', branch: 'hustle', name: 'Bulk Order', max: 2, cost: [120, 220], req: ['resale', 1],
      desc: 'Towers and upgrades cost 4% less per rank.', apply: function (m, r) { m.costMult *= 1 - 0.04 * r; } },
    { id: 'extraPick', branch: 'hustle', name: 'Sponsor Deal', max: 1, cost: [400], req: ['interest', 2],
      desc: 'Wave clear bonuses pay 50% more.', apply: function (m) { m.waveBonusMult += 0.5; } },

    // Grit: survive longer
    { id: 'longReach', branch: 'grit', name: 'Long Reach', max: 3, cost: [40, 80, 140],
      desc: '+5% tower range per rank.', apply: function (m, r) { m.rangeMult *= 1 + 0.05 * r; } },
    { id: 'molasses', branch: 'grit', name: 'Sticky Floor', max: 3, cost: [60, 110, 180], req: ['longReach', 1],
      desc: 'Enemies walk 4% slower per rank.', apply: function (m, r) { m.enemySpeedMult *= 1 - 0.04 * r; } },
    { id: 'shieldCrack', branch: 'grit', name: 'Shield Cracker', max: 2, cost: [70, 140], req: ['longReach', 1],
      desc: '+25% damage to shields per rank.', apply: function (m, r) { m.shieldDmgMult *= 1 + 0.25 * r; } },
    { id: 'extraStock', branch: 'grit', name: 'Extra Stock', max: 2, cost: [200, 400], req: ['molasses', 2],
      desc: '+1 stock per rank.', apply: function (m, r) { m.bonusStocks += r; } },
    { id: 'secondWind', branch: 'grit', name: 'Second Wind', max: 1, cost: [250], req: ['shieldCrack', 1],
      desc: 'Regain 1 stock after each boss KO (up to your starting stocks).', apply: function (m) { m.stockOnBossKO += 1; } },
    { id: 'lastStand', branch: 'grit', name: 'Last Stand', max: 1, cost: [400], req: ['extraStock', 1],
      desc: 'On your last stock, towers deal +30% knockback.', apply: function (m) { m.lastStandKb += 0.3; } }
  ];

  var BRANCHES = [
    { id: 'power',  name: 'Power',  color: '#ff6b6b', blurb: 'Hit harder' },
    { id: 'hustle', name: 'Hustle', color: '#ffd166', blurb: 'Earn more' },
    { id: 'grit',   name: 'Grit',   color: '#5ee6a8', blurb: 'Hold the line' }
  ];

  // One-time challenges. test(save, lastRun) runs after each recorded run.
  var CHALLENGES = [
    { id: 'firstKO',   name: 'Off the Edge',   gears: 20,  desc: 'KO your first enemy.',
      test: function (s) { return s.stats.kos >= 1; } },
    { id: 'wave5',     name: 'Warmed Up',      gears: 30,  desc: 'Clear wave 5 in any run.',
      test: function (s, r) { return r && r.wavesCleared >= 5; } },
    { id: 'coffee',    name: 'Coffee Break',   gears: 60,  desc: 'Win a Quick Break run.',
      test: function (s, r) { return r && r.won && r.quick; } },
    { id: 'boons5',    name: 'Well Supplied',  gears: 80,  desc: 'Win a run holding 5 boons.',
      test: function (s, r) { return r && r.won && r.boons >= 5; } },
    { id: 'firstBoss', name: 'Bruiser Down',   gears: 60,  desc: 'KO a boss.',
      test: function (s) { return s.stats.bossKOs >= 1; } },
    { id: 'firstWin',  name: 'Champion',       gears: 150, desc: 'Win a run on any difficulty.',
      test: function (s) { return s.stats.wins >= 1; } },
    { id: 'kos500',    name: 'Frequent Flyer', gears: 100, desc: 'KO 500 enemies total.',
      test: function (s) { return s.stats.kos >= 500; } },
    { id: 'kos2500',   name: 'Launch Program', gears: 300, desc: 'KO 2,500 enemies total.',
      test: function (s) { return s.stats.kos >= 2500; } },
    { id: 'flawless',  name: 'Untouched',      gears: 200, desc: 'Win a run without losing a stock.',
      test: function (s, r) { return r && r.won && r.stocksLost === 0; } },
    { id: 'mutated',   name: 'Spicy',          gears: 120, desc: 'Win a run with a mutator on.',
      test: function (s, r) { return r && r.won && r.mutatorIds.length > 0; } },
    { id: 'triple',    name: 'Cocktail',       gears: 300, desc: 'Win a run with 3 mutators on.',
      test: function (s, r) { return r && r.won && r.mutatorIds.length >= 3; } },
    { id: 'brutalWin', name: 'Hard Hitter',    gears: 250, desc: 'Win a run on Brutal.',
      test: function (s) { return anyWin(s, ['brutal', 'knockout']); } },
    { id: 'koWin',     name: 'One and Done',   gears: 500, desc: 'Win a run on Knockout.',
      test: function (s) { return anyWin(s, ['knockout']); } },
    { id: 'allArenas', name: 'World Tour',     gears: 800, desc: 'Win a run on every arena.',
      test: function (s) { return ARENAS.every(function (a) { return hasWin(s, a.id); }); } },
    { id: 'stars27',   name: 'Star Collector', gears: 400, desc: 'Earn 27 stars.',
      test: function (s) { return totalStars(s) >= 27; } },
    { id: 'stars75',   name: 'Constellation',  gears: 900, desc: 'Earn 75 stars.',
      test: function (s) { return totalStars(s) >= 75; } },
    { id: 'classics',  name: 'Old School',     gears: 250, desc: 'Win on Rooftop Ring, Quarry Gaps and Cargo Lift.',
      test: function (s) { return ['flat', 'pits', 'moving'].every(function (a) { return hasWin(s, a); }); } },
    { id: 'perkMax',   name: 'Fully Built',    gears: 0,   desc: 'Max out every perk in one branch.',
      test: function (s) { return BRANCHES.some(function (b) {
        return PERKS.filter(function (p) { return p.branch === b.id; })
          .every(function (p) { return (s.perks[p.id] || 0) >= p.max; }); }); } }
  ];

  var MAX_RANK = 30;

  // ------------------------------------------------------------------ save

  function freshSave() {
    return {
      version: SAVE_VERSION,
      xp: 0,
      gears: 0,
      gearsSpent: 0,
      perks: {},
      records: {},        // records[arenaId][difficultyId] = { stars, bestWave, wins, bestTime }
      challenges: {},     // id -> timestamp completed
      seen: {},           // unlock ids the player has been told about
      flags: {},          // free-form store for story/campaign
      settings: {},
      stats: { runs: 0, wins: 0, kos: 0, bossKOs: 0, wavesCleared: 0, stocksLost: 0, gearsEarned: 0, playMs: 0 },
      history: []         // last 20 runs
    };
  }

  var save = null;
  var listeners = {};

  function storage() {
    try { return global.localStorage; } catch (e) { return null; }
  }

  function load() {
    var raw = null, ls = storage();
    if (ls) { try { raw = ls.getItem(SAVE_KEY); } catch (e) { raw = null; } }
    var data = null;
    if (raw) { try { data = JSON.parse(raw); } catch (e) { data = null; } }
    save = migrate(data);
    return save;
  }

  function migrate(data) {
    var base = freshSave();
    if (!data || typeof data !== 'object') return base;
    // Fill any missing fields so older saves keep working.
    Object.keys(base).forEach(function (k) {
      if (data[k] === undefined) data[k] = base[k];
    });
    Object.keys(base.stats).forEach(function (k) {
      if (typeof data.stats[k] !== 'number') data.stats[k] = 0;
    });
    data.version = SAVE_VERSION;
    return data;
  }

  function persist() {
    var ls = storage();
    if (!ls) return;
    try { ls.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) { /* quota or private mode */ }
  }

  function get() { if (!save) load(); return save; }

  // --------------------------------------------------------------- helpers

  function rec(s, arenaId, diffId) {
    s.records[arenaId] = s.records[arenaId] || {};
    var r = s.records[arenaId][diffId];
    if (!r) r = s.records[arenaId][diffId] = { stars: 0, bestWave: 0, wins: 0 };
    return r;
  }
  function eachRecord(s, fn) {
    Object.keys(s.records).forEach(function (a) {
      Object.keys(s.records[a]).forEach(function (d) { fn(s.records[a][d], a, d); });
    });
  }
  function bestWave(s, arenaId) {
    var b = 0;
    eachRecord(s, function (r, a) { if (a === arenaId) b = Math.max(b, r.bestWave); });
    return b;
  }
  function hasWin(s, arenaId) {
    var w = false;
    eachRecord(s, function (r, a) { if (a === arenaId && r.wins > 0) w = true; });
    return w;
  }
  function anyWin(s, diffIds) {
    var w = false;
    eachRecord(s, function (r, a, d) { if (diffIds.indexOf(d) >= 0 && r.wins > 0) w = true; });
    return w;
  }
  function totalStars(s) {
    var t = 0;
    eachRecord(s, function (r) { t += r.stars; });
    return t;
  }
  function maxStars() { return ARENAS.length * DIFFICULTIES.length * 3; }
  function byId(list, id) {
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }

  // XP needed to go from rank n to n+1.
  function xpForRank(n) { return 100 + 60 * (n - 1) + 8 * (n - 1) * (n - 1); }
  function rankInfo(xp) {
    var rank = 1, left = xp;
    while (rank < MAX_RANK && left >= xpForRank(rank)) { left -= xpForRank(rank); rank++; }
    var need = rank >= MAX_RANK ? 0 : xpForRank(rank);
    return { rank: rank, into: left, need: need, max: rank >= MAX_RANK };
  }
  function rank() { return rankInfo(get().xp).rank; }

  // ----------------------------------------------------------------- unlocks

  // A story world counts as beaten once its boss stage (N-3) has a star.
  function storyWorldCleared(n) {
    try {
      var st = global.KD && global.KD.Story;
      var stars = st && typeof st.stars === 'function' ? st.stars() : null;
      return !!stars && (stars[n + '-3'] || 0) > 0;
    } catch (e) { return false; }
  }

  // The story campaign (src/story.js) also unlocks towers by chapter.
  // A tower is open if either your Rank or the campaign unlocked it.
  function storyTowers() {
    try {
      var st = global.KD && global.KD.Story;
      var list = st && typeof st.unlockedTowers === 'function' ? st.unlockedTowers() : [];
      return Array.isArray(list) ? list : [];
    } catch (e) { return []; }
  }

  function isUnlocked(kind, id) {
    var s = get(), r = rank(), item;
    if (kind === 'tower') {
      item = byId(TOWERS, id);
      return !!item && (r >= item.rank || storyTowers().indexOf(id) >= 0);
    }
    if (kind === 'arena') {
      item = byId(ARENAS, id);
      if (!item) return false;
      return r >= item.rank || (!!item.milestone && item.milestone.test(s));
    }
    if (kind === 'difficulty') {
      item = byId(DIFFICULTIES, id);
      if (!item) return false;
      return !item.unlock || item.unlock.test(s);
    }
    if (kind === 'mutator') { item = byId(MUTATORS, id); return !!item && r >= item.rank; }
    return false;
  }

  function unlockText(kind, id) {
    var item;
    if (kind === 'tower') { item = byId(TOWERS, id); return 'Reach Rank ' + item.rank + ' or unlock it in the story'; }
    if (kind === 'mutator') { item = byId(MUTATORS, id); return 'Reach Rank ' + item.rank; }
    if (kind === 'arena') {
      item = byId(ARENAS, id);
      return 'Reach Rank ' + item.rank + (item.milestone ? ' ' + item.milestone.text : '');
    }
    if (kind === 'difficulty') { item = byId(DIFFICULTIES, id); return item.unlock ? item.unlock.text : ''; }
    return '';
  }

  function allowedTowers() {
    var ids = TOWERS.filter(function (t) { return isUnlocked('tower', t.id); }).map(function (t) { return t.id; });
    storyTowers().forEach(function (id) { if (ids.indexOf(id) < 0) ids.push(id); });
    return ids;
  }

  // Everything currently unlocked, as "kind:id" keys.
  function unlockedKeys() {
    var keys = [];
    TOWERS.forEach(function (t) { if (isUnlocked('tower', t.id)) keys.push('tower:' + t.id); });
    ARENAS.forEach(function (a) { if (isUnlocked('arena', a.id)) keys.push('arena:' + a.id); });
    DIFFICULTIES.forEach(function (d) { if (isUnlocked('difficulty', d.id)) keys.push('difficulty:' + d.id); });
    MUTATORS.forEach(function (m) { if (isUnlocked('mutator', m.id)) keys.push('mutator:' + m.id); });
    return keys;
  }

  function nameForKey(key) {
    var p = key.split(':'), list = { tower: TOWERS, arena: ARENAS, difficulty: DIFFICULTIES, mutator: MUTATORS }[p[0]];
    var item = list && byId(list, p[1]);
    var label = { tower: 'Tower', arena: 'Arena', difficulty: 'Difficulty', mutator: 'Mutator' }[p[0]];
    return item ? label + ': ' + item.name : key;
  }

  // -------------------------------------------------------------------- perks

  function perkRank(id) { return get().perks[id] || 0; }

  function perkState(id) {
    var p = byId(PERKS, id), r = perkRank(id);
    if (!p) return null;
    var reqMet = !p.req || perkRank(p.req[0]) >= p.req[1];
    var next = r < p.max ? p.cost[r] : null;
    return {
      perk: p, rank: r, maxed: r >= p.max, reqMet: reqMet, nextCost: next,
      canBuy: reqMet && next !== null && get().gears >= next
    };
  }

  function buyPerk(id) {
    var st = perkState(id);
    if (!st || !st.canBuy) return false;
    save.gears -= st.nextCost;
    save.gearsSpent += st.nextCost;
    save.perks[id] = st.rank + 1;
    checkChallenges(null);
    persist();
    emit('change');
    return true;
  }

  // Refund every perk. Free, so players can experiment.
  function respec() {
    var s = get();
    s.gears += s.gearsSpent;
    s.gearsSpent = 0;
    s.perks = {};
    persist();
    emit('change');
  }

  // --------------------------------------------------------------- run config

  function baseMods() {
    return {
      dmgMult: 1, kbMult: 1, startupMult: 1, cooldownMult: 1, rangeMult: 1,
      critChance: 0, critMult: 1.6, staleDecayMult: 1, highPercentKbBonus: 0,
      startCoins: 0, koCoinMult: 1, sellRefund: 0, interestRate: 0, rerolls: 0, upgradeChoices: 0,
      costMult: 1, waveBonusMult: 1, shieldDmgMult: 1, enemySpeedMult: 1, bonusStocks: 0, stockOnBossKO: 0, lastStandKb: 0
    };
  }

  function getModifiers() {
    var m = baseMods();
    PERKS.forEach(function (p) {
      var r = perkRank(p.id);
      if (r > 0) p.apply(m, r);
    });
    return m;
  }

  /*
   * Everything the engine needs to start a run. Numbers are multipliers on
   * the engine's own base values (1 = unchanged) or flat additions (0 = none):
   *   stocks          total stocks for this run
   *   startCoinsBonus add to the engine's starting coins
   *   towers          tower ids the player may build
   *   enemy           weightMult, speedMult, countMult, startPercent, armorPercent
   *   mods            see baseMods(); sellRefund and upgradeChoices are additions
   */
  // The engine and story use 'normal' as their default; treat it as Standard.
  function diffId(id) { return id === 'normal' || !byId(DIFFICULTIES, id) ? 'standard' : id; }

  function getRunConfig(arenaId, difficultyId, mutatorIds) {
    var diff = byId(DIFFICULTIES, diffId(difficultyId));
    var mods = getModifiers();
    var muts = (mutatorIds || []).filter(function (id) { return isUnlocked('mutator', id); });
    var c = {
      arenaId: arenaId,
      difficultyId: diff.id,
      mutatorIds: muts,
      stocks: diff.stocks + mods.bonusStocks,
      startCoinsBonus: mods.startCoins,
      towers: allowedTowers(),
      enemy: {
        weightMult: diff.weightMult,
        speedMult: diff.speedMult * mods.enemySpeedMult,
        countMult: 1,
        startPercent: diff.startPercent,
        armorPercent: 0
      },
      mods: mods,
      rewardMult: diff.gearMult * mutatorMult(muts)
    };
    muts.forEach(function (id) { byId(MUTATORS, id).apply(c); });
    return c;
  }

  function mutatorMult(ids) {
    var b = 0;
    (ids || []).forEach(function (id) { var m = byId(MUTATORS, id); if (m) b += m.bonus; });
    return 1 + b;
  }

  // ------------------------------------------------------------- record run

  function starsFor(result, startStocks) {
    if (!result.won) return 0;
    if (result.stocksLost === 0) return 3;
    if (result.stocksLost <= Math.max(1, Math.floor(startStocks / 3))) return 2;
    return 1;
  }

  /*
   * result: { arenaId, difficultyId, mutatorIds, wavesCleared, totalWaves,
   *           stocksLost, kos, bossKOs, won, timeMs, story }
   * Returns a rewards object for showRunSummary.
   */
  function recordRun(result) {
    var s = get();
    var r = {
      arenaId: result.arenaId || 'flat',
      difficultyId: diffId(result.difficultyId),
      mutatorIds: result.mutatorIds || [],
      wavesCleared: result.wavesCleared | 0,
      totalWaves: result.totalWaves || 20,
      stocksLost: result.stocksLost | 0,
      kos: result.kos | 0,
      bossKOs: result.bossKOs | 0,
      won: !!result.won,
      timeMs: result.timeMs | 0,
      // Story stages keep their own stars, so they pay XP and gears here but
      // don't touch free-play records or stars.
      story: !!(result.story || result.stageId),
      // Quick Break runs (6 waves) pay like a short run and keep their own
      // best, so they don't hand out the 20-wave stars.
      quick: !!result.quick && !(result.story || result.stageId),
      boons: (result.boons || []).length
    };
    var diff = byId(DIFFICULTIES, r.difficultyId) || DIFFICULTIES[1];
    var cfg = getRunConfig(r.arenaId, r.difficultyId, r.mutatorIds);
    var before = unlockedKeys();
    var rankBefore = rankInfo(s.xp);

    // Records and stars (free play only)
    var record = r.story || r.quick ? { stars: 0, bestWave: 0, wins: 0 } : rec(s, r.arenaId, r.difficultyId);
    if (r.quick) {
      var q = s.quick || (s.quick = {});
      var qk = r.arenaId + ':' + r.difficultyId;
      q[qk] = q[qk] || { wins: 0, best: 0 };
      if (r.won) { q[qk].wins++; if (r.timeMs && (!q[qk].best || r.timeMs < q[qk].best)) q[qk].best = r.timeMs; }
    }
    var newBestWave = r.wavesCleared > record.bestWave;
    record.bestWave = Math.max(record.bestWave, r.wavesCleared);
    var stars = r.story || r.quick ? 0 : starsFor(r, cfg.stocks);
    var newStars = Math.max(0, stars - record.stars);
    record.stars = Math.max(record.stars, stars);
    if (r.won) {
      record.wins++;
      if (r.timeMs && (!record.bestTime || r.timeMs < record.bestTime)) record.bestTime = r.timeMs;
    }

    // Rewards
    // Short runs (story stages are 4 to 10 waves) get a smaller win bonus.
    var winBonus = r.won ? Math.min(1, r.totalWaves / 20) : 0;
    var gearsBase = 5 + r.wavesCleared * 4 + r.kos * 0.4 + r.bossKOs * 25 + 120 * winBonus;
    var gears = Math.round(gearsBase * cfg.rewardMult) + newStars * 40;
    var xp = Math.round((15 + r.wavesCleared * 12 + r.kos * 0.8 + r.bossKOs * 30 + 200 * winBonus) * diff.xpMult) + newStars * 60;

    s.gears += gears;
    s.xp += xp;
    s.stats.runs++;
    if (r.won && !r.story) s.stats.wins++;
    s.stats.kos += r.kos;
    s.stats.bossKOs += r.bossKOs;
    s.stats.wavesCleared += r.wavesCleared;
    s.stats.stocksLost += r.stocksLost;
    s.stats.gearsEarned += gears;
    s.stats.playMs += r.timeMs;

    s.history.unshift({ at: Date.now(), story: r.story, quick: r.quick, arenaId: r.arenaId, difficultyId: r.difficultyId, mutatorIds: r.mutatorIds,
      wavesCleared: r.wavesCleared, won: r.won, stars: stars, kos: r.kos, gears: gears });
    s.history.length = Math.min(s.history.length, 20);

    var challenges = checkChallenges(r);
    var bonusGears = challenges.reduce(function (t, c) { return t + c.gears; }, 0);
    s.gears += bonusGears;
    s.stats.gearsEarned += bonusGears;

    var after = unlockedKeys();
    var unlocked = after.filter(function (k) { return before.indexOf(k) < 0; });
    unlocked.forEach(function (k) { s.seen[k] = true; });

    clearRunState();
    persist();
    emit('change');
    unlocked.forEach(function (k) { emit('unlock', k); });

    return {
      run: r, stars: stars, newStars: newStars, newBestWave: newBestWave,
      gears: gears, bonusGears: bonusGears, xp: xp,
      rankBefore: rankBefore, rankAfter: rankInfo(s.xp),
      unlocked: unlocked.map(nameForKey), unlockedKeys: unlocked,
      challenges: challenges
    };
  }

  function checkChallenges(lastRun) {
    var s = get(), done = [];
    CHALLENGES.forEach(function (c) {
      if (s.challenges[c.id]) return;
      if (c.test(s, lastRun)) {
        s.challenges[c.id] = Date.now();
        if (!lastRun) s.gears += c.gears; // perk-driven completions pay right away
        done.push(c);
      }
    });
    return done;
  }

  // ------------------------------------------------------------ run resume

  function saveRunState(obj) {
    var ls = storage();
    if (!ls) return;
    try { ls.setItem(RUN_KEY, JSON.stringify({ at: Date.now(), state: obj })); } catch (e) { /* ignore */ }
  }
  function loadRunState() {
    var ls = storage();
    if (!ls) return null;
    try { var d = JSON.parse(ls.getItem(RUN_KEY)); return d ? d.state : null; } catch (e) { return null; }
  }
  function clearRunState() {
    var ls = storage();
    if (ls) { try { ls.removeItem(RUN_KEY); } catch (e) { /* ignore */ } }
  }

  // ---------------------------------------------------------------- events

  function on(evt, fn) { (listeners[evt] = listeners[evt] || []).push(fn); }
  function emit(evt, arg) { (listeners[evt] || []).forEach(function (fn) { try { fn(arg); } catch (e) { console.error(e); } }); }

  // ----------------------------------------------------------- import/export

  // Save codes: "KD1-<base64 json>-<checksum>". Copy one to move progress to
  // another browser or computer. The checksum catches typos and cut-off pastes.
  var STORY_KEY = 'kd_story_v1';
  function checksum(str) {
    var h = 5381;
    for (var i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) >>> 0;
    return h.toString(36).toUpperCase();
  }
  function exportSave() {
    var s = get();
    var copy = JSON.parse(JSON.stringify(s));
    copy.history = copy.history.slice(0, 5); // keep codes short
    // Story campaign progress (src/story.js) rides along so the map carries over too.
    var ls = storage();
    try { var st = ls && ls.getItem(STORY_KEY); if (st) copy.storySave = JSON.parse(st); } catch (e) { /* ignore */ }
    var body = btoa(unescape(encodeURIComponent(JSON.stringify(copy))));
    return 'KD1-' + body + '-' + checksum(body);
  }
  // Returns { ok: true } or { ok: false, error: 'message' }.
  function importSave(str) {
    var code = String(str || '').replace(/\s+/g, '');
    var m = /^KD1-([A-Za-z0-9+/=]+)-([0-9A-Z]+)$/.exec(code);
    if (!m) return { ok: false, error: 'That does not look like a save code.' };
    if (checksum(m[1]) !== m[2]) return { ok: false, error: 'Code is incomplete or has a typo.' };
    try {
      var data = JSON.parse(decodeURIComponent(escape(atob(m[1]))));
      if (!data || typeof data !== 'object' || typeof data.xp !== 'number') return { ok: false, error: 'Code has no save data.' };
      var story = data.storySave;
      delete data.storySave;
      save = migrate(data);
      if (story && typeof story === 'object') {
        var ls = storage();
        try { if (ls) ls.setItem(STORY_KEY, JSON.stringify(story)); } catch (e) { /* ignore */ }
        if (global.KD && global.KD.Story && global.KD.Story.reload) global.KD.Story.reload();
      }
      persist();
      emit('change');
      return { ok: true };
    } catch (e) { return { ok: false, error: 'Code could not be read.' }; }
  }
  function resetSave() {
    save = freshSave();
    clearRunState();
    // "Reset progress" wipes the story campaign and the map too.
    if (global.KD && global.KD.Story && global.KD.Story.reset) global.KD.Story.reset();
    var ls = storage();
    try { if (ls) { ls.removeItem(STORY_KEY); ls.removeItem('kd_overworld_v1'); } } catch (e) { /* ignore */ }
    persist();
    emit('change');
  }

  function setFlag(k, v) { get().flags[k] = v; persist(); }
  function getFlag(k) { return get().flags[k]; }
  function setSetting(k, v) { get().settings[k] = v; persist(); }
  function getSetting(k, dflt) { var v = get().settings[k]; return v === undefined ? dflt : v; }

  global.Progress = {
    // data
    TOWERS: TOWERS, ARENAS: ARENAS, DIFFICULTIES: DIFFICULTIES, MUTATORS: MUTATORS,
    PERKS: PERKS, BRANCHES: BRANCHES, CHALLENGES: CHALLENGES, MAX_RANK: MAX_RANK,
    // save
    load: load, get: get, persist: persist, exportSave: exportSave, importSave: importSave, resetSave: resetSave,
    // rank and unlocks
    rank: rank, rankInfo: function () { return rankInfo(get().xp); }, xpForRank: xpForRank,
    isUnlocked: isUnlocked, allowedTowers: allowedTowers, nameForKey: nameForKey, unlockText: unlockText, unlockedKeys: unlockedKeys,
    totalStars: function () { return totalStars(get()); }, maxStars: maxStars,
    record: function (a, d) { var r = (get().records[a] || {})[d]; return r || { stars: 0, bestWave: 0, wins: 0 }; },
    // perks
    perkRank: perkRank, perkState: perkState, buyPerk: buyPerk, respec: respec, getModifiers: getModifiers,
    // runs
    getRunConfig: getRunConfig, recordRun: recordRun, mutatorMult: mutatorMult,
    saveRunState: saveRunState, loadRunState: loadRunState, clearRunState: clearRunState,
    // misc
    on: on, setFlag: setFlag, getFlag: getFlag, setSetting: setSetting, getSetting: getSetting
  };
})(typeof window !== 'undefined' ? window : globalThis);

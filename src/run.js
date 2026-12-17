/* Knockout Defense: Roguelike runs (the Keeper's Route).
 *
 * A run is three acts. Each act is one world, laid out as a branching route
 * of stops that ends at that world's Warden. You pick the route: Skirmishes
 * and Brutes are fights, the Peddler sells, Curios offer a choice, the
 * Hearth rests and the Vault holds a charm.
 *
 * What carries through a run:
 *   health     one pool for the whole run; leaks cost 1 (heavies 2, elites 4,
 *              Wardens 8). At 0 the run is over.
 *   deck       striker and tactic cards. Each fight you draw a hand of 5 at
 *              the start and after every wave; unplayed cards are discarded.
 *   charms     up to 5 relics that change how fights play
 *   blessings  boons from src/boons.js, re-applied at every fight
 *   gold       spent at the Peddler and on Curios
 * Every fight starts from an empty field with fresh coins.
 *
 * Pure logic, runs in Node for tests. Screens: src/run-ui.js. Engine hooks
 * (src/engine/game.js):
 *   Game.start(..., {run: fight})   fight = KD.Run.fightOpts(run)
 *   KD.Run.setupFight(G)            charms, blessings, deck, peril
 *   KD.Run.modifyHit(e, hit)        charms that change a hit before it lands
 *   KD.Run.onHit(e, hit, res, wasAir)
 *   KD.Run.modifyLeak(G, e, lost)   health lost to a leak
 *   KD.Run.fightEnded(G, summary)   pays out, returns the result
 */
(function (root) {
  'use strict';
  var KD = (root.KD = root.KD || {});
  var SAVE_KEY = 'kd_run_v1';
  var META_KEY = 'kd_runmeta_v1';
  var RACK = 5;

  function num(v, d) { return typeof v === 'number' && isFinite(v) ? v : d; }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function rngFrom(seed) {
    if (KD.mulberry32) return KD.mulberry32(seed);
    var a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function pick(list, rng) { return list[Math.floor(rng() * list.length)]; }
  function shuffle(list, rng) {
    var a = list.slice();
    for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(rng() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }
  function weighted(list, rng, w) {
    var total = list.reduce(function (t, x) { return t + w(x); }, 0);
    var r = rng() * total;
    for (var i = 0; i < list.length; i++) { r -= w(list[i]); if (r <= 0) return list[i]; }
    return list[list.length - 1];
  }
  function store() { try { return root.localStorage || null; } catch (e) { return null; } }
  function towerName(id) { return (KD.TOWERS && KD.TOWERS[id] && KD.TOWERS[id].name) || id; }
  function towerTags(id) { return (KD.TOWERS && KD.TOWERS[id] && KD.TOWERS[id].tags) || []; }

  // ------------------------------------------------------------------ acts
  // Act 1 draws from worlds 1-3, act 2 from 4-6, act 3 from 7-8.
  var ACT_WORLDS = [[1, 2, 3], [4, 5, 6], [7, 8]];
  function chapter(w) {
    var D = KD.StoryData;
    return D && D.chapters ? D.chapters[w - 1] || null : null;
  }
  function worldInfo(w) {
    var c = chapter(w);
    var theme = c ? c.theme : null;
    var D = KD.StoryData;
    return {
      n: w, theme: theme,
      name: c ? String(c.title || c.name || ('World ' + w)).replace(/^World \d+:\s*/, '') : 'World ' + w,
      colors: D && D.themes && theme ? D.themes[theme] || null : null,
      boss: c && c.stages && c.stages[2] ? c.stages[2].boss || null : null,
      stage: function (k) { return c && c.stages ? c.stages[k - 1] || null : null; },
    };
  }
  function stageWaves(w, k) {
    var W = KD.WAVES, id = w + '-' + k;
    var list = W && W.forStage && W.forStage[id];
    if (list && list.length) return JSON.parse(JSON.stringify(list));
    if (W && W.generate) {
      var out = [];
      for (var i = 1; i <= 4 + w; i++) out.push(W.generate(i + (w - 1) * 3 + (k - 1) * 2));
      return out;
    }
    return KD.fallbackWaves ? KD.fallbackWaves(4 + w) : [];
  }
  function isBossGroup(g) {
    var d = KD.ENEMIES && KD.ENEMIES[g.type];
    return !!(d && (d.boss || d.mini || d.miniBoss));
  }

  // ------------------------------------------------------------------ peril
  // Difficulty staircase: each level adds one rule on top of the ones below.
  var PERIL = [
    { n: 0, name: 'Lantern-lit', desc: 'The route as written.' },
    { n: 1, name: 'Heavier Air', desc: 'Enemies are 6% heavier.' },
    { n: 2, name: 'Crowned Brutes', desc: 'Brute fights bring an extra crowned elite.' },
    { n: 3, name: 'Short Wick', desc: 'Start with 24 health instead of 30.' },
    { n: 4, name: 'Greedy Peddler', desc: 'The Peddler charges 20% more.' },
    { n: 5, name: 'Lean Purse', desc: 'Every fight starts with 40 fewer coins.' },
    { n: 6, name: 'Thin Margins', desc: 'Leaks cost one more health.' },
    { n: 7, name: 'Wardens Rage', desc: 'Wardens and their waves are 15% heavier.' },
    { n: 8, name: 'Last Light', desc: 'Resting at the Hearth heals half as much.' },
  ];
  // seal colors for each Peril a kit has been won on (the Almanac grid)
  var SEALS = ['#c9b48a', '#7fb069', '#5aa9e6', '#9b6bd6', '#e0a03a', '#d9622b', '#c22f45', '#3a3a4a', '#f2e6c8'];
  function perilScore(p) { return 1 + 0.15 * (p || 0); }

  // ------------------------------------------------------------------ tactics
  // One-shot cards. target: played on a spot on the field. p = upgraded.
  var TACTICS = {
    windfall: { name: 'Windfall', glyph: 'bag', cost: 0, desc: 'Gain 60 coins (90 upgraded).',
      play: function (G, x, y, c) { G.coins += c.p ? 90 : 60; return true; } },
    sinkhole: { name: 'Sinkhole', glyph: 'cliff', cost: 40, target: true, desc: 'Open a trapdoor on the path for 4 seconds (6 upgraded). Ordinary foes that walk in drop; elites step over.',
      play: function (G, x, y, c) { G.arena.addPit(x, y, c.p ? 38 : 30, c.p ? 360 : 240, true); return true; } },
    shove: { name: 'Shove', glyph: 'fist', cost: 30, target: true, desc: 'Knock every enemy within 110 px back along the path and add 12% (20% upgraded).',
      play: function (G, x, y, c) {
        G.enemies.forEach(function (e) {
          if (e.dead || e.falling || Math.hypot(e.x - x, e.y - y) > 110) return;
          e.pathDist = Math.max(0, (e.pathDist || 0) - 90);
          var q = G.ctx.pointAt(e.pathDist); e.x = q.x; e.y = q.y;
          e.percent = (e.percent || 0) + (c.p ? 20 : 12);
        });
        return true;
      } },
    kindle: { name: 'Kindle', glyph: 'flame2', cost: 35, target: true, desc: 'Set every enemy within 100 px ablaze: 2 Burn (3 upgraded).',
      play: function (G, x, y, c) {
        G.enemies.forEach(function (e) {
          if (e.dead || Math.hypot(e.x - x, e.y - y) > 100) return;
          if (KD.Elemental && KD.Elemental.applyStatus) KD.Elemental.applyStatus(e, 'fire', c.p ? 3 : 2, G.ctx);
          else e.percent = (e.percent || 0) + 15;
        });
        return true;
      } },
    haymaker: { name: 'Haymaker', glyph: 'anvil', cost: 55, target: true, desc: 'Launch every enemy within 80 px away from the spot (harder upgraded).',
      play: function (G, x, y, c) {
        G.enemies.forEach(function (e) {
          if (e.dead || e.falling || Math.hypot(e.x - x, e.y - y) > 80) return;
          G.ctx.hit(e, { damage: 14, baseKb: c.p ? 60 : 45, kbGrowth: c.p ? 120 : 95, angle: Math.atan2(e.y - y, e.x - x), ranged: true });
        });
        return true;
      } },
    freeze: { name: 'Stand Still', glyph: 'hourglass', cost: 50, desc: 'Every enemy on the field is stunned for 1.5 seconds (2.5 upgraded).',
      play: function (G, x, y, c) { G.enemies.forEach(function (e) { if (!e.dead) e.stun = Math.max(e.stun || 0, c.p ? 150 : 90); }); return true; } },
  };
  // How often each striker shows up in drafts. Sluggers are strong, so rarer.
  var STRIKER_WEIGHT = { jabber: 10, spinner: 9, zapper: 9, gale: 8, trapper: 8, spiker: 7, grabber: 7, tether: 7, slugger: 4, coach: 4 };
  function isTactic(id) { return !!TACTICS[id]; }
  function makeCard(run, id, p, el) {
    run.nextCard = (run.nextCard || 0) + 1;
    var c = { u: run.nextCard, id: id, p: p || 0 };
    if (el) c.el = el;
    return c;
  }
  function cardName(c) {
    var n = isTactic(c.id) ? TACTICS[c.id].name : towerName(c.id);
    if (c.el) n = EL_NAMES[c.el] + ' ' + n;
    return n + (c.p ? '+'.repeat(c.p) : '');
  }
  function rosterOf(run) {
    var out = [];
    (run.deck || []).forEach(function (c) { if (!isTactic(c.id) && out.indexOf(c.id) < 0) out.push(c.id); });
    return out;
  }

  // ------------------------------------------------------------------ kits
  // Starting loadouts. More unlock with Lore: they change how a run starts,
  // not how strong you are.
  // cards: [id, copies]. Tactic ids are in TACTICS.
  var KITS = [
    { id: 'brawler', name: 'Brawler', cards: [['jabber', 3], ['slugger', 2], ['spinner', 2], ['windfall', 1]], charm: 'whetstone', lore: 0,
      blurb: 'Build percent, then send them flying. A steady start.' },
    { id: 'pitcrew', name: 'Pit Crew', cards: [['jabber', 2], ['spiker', 2, 1], ['slugger', 1, 1], ['gale', 1], ['sinkhole', 2]], charm: 'trapdoorKey', gold: 30, lore: 40,
      blurb: 'Open pits, then push and slam them in.' },
    { id: 'alchemist', name: 'Alchemist', cards: [['zapper', 3], ['jabber', 2], ['spinner', 1], ['kindle', 2]], charm: 'catalystStone', sigil: true, lore: 120,
      blurb: 'Starts with a random Sigil. Reactions do the heavy lifting.' },
    { id: 'showboat', name: 'Showboat', cards: [['jabber', 3], ['slugger', 2], ['windfall', 2]], charm: 'hourglass', gold: 40, lore: 240,
      blurb: 'A thin deck and extra gold. Rush waves.' },
    { id: 'puppeteer', name: 'Puppeteer', cards: [['grabber', 2, 1], ['tether', 1], ['jabber', 2], ['spinner', 2], ['shove', 1, 1]], charm: 'puppetStrings', gold: 30, lore: 400,
      blurb: 'Grab, pull and throw.' },
  ];
  KITS.forEach(function (k) { k.strikers = k.cards.filter(function (c) { return !TACTICS[c[0]]; }).map(function (c) { return c[0]; }); });
  var KIT_BY = {};
  KITS.forEach(function (k) { KIT_BY[k.id] = k; });

  // ------------------------------------------------------------------ charms
  // Relics that change how a fight plays. Hooks (all optional):
  //   setup(G)                 at fight start
  //   hit(h, x)                before a hit lands; x = {e, G, t, info, air}
  //   after(G, e, h, res)      after a hit landed
  //   ko(G, e, why, info)      after a KO
  //   rush(G, d)               when you rush a wave
  //   reaction(G, e)           when an element reaction goes off
  //   wave(G)                  at every wave start
  // Mirror Shard runs the hooks of the charm to its left a second time, so
  // order on the rack matters.
  function pitKO(why) { return why === 'fall' || why === 'spike'; }
  var ELS = ['fire', 'ice', 'shock', 'dark', 'poison'];
  var EL_NAMES = { fire: 'Fire', ice: 'Ice', shock: 'Shock', dark: 'Dark', poison: 'Poison' };
  function kb(h, m) { h.kbGrowth = (h.kbGrowth || 0) * m; h.baseKb = (h.baseKb || 0) * m; }
  function heal(G, n) { if (G.stocks > 0) G.stocks = Math.min(G.maxStocks, G.stocks + n); }
  function hasTag(t, tag) { return !!(t && t.def && (t.def.tags || []).indexOf(tag) >= 0); }
  function say(G, s, x, y, color) { if (G.ctx && G.ctx.text) G.ctx.text(s, x, y, color || '#ffe39a'); }
  var CHARMS = [
    // pit fighter
    { id: 'trapdoorKey', name: 'Trapdoor Key', glyph: 'cliff', rarity: 'c', arch: 'pit',
      desc: 'Every wave, a trapdoor opens near the exit for 2.5 seconds. Pit and spike KOs pay 6 extra coins.',
      wave: function (G) {
        var L = G.ctx && G.ctx.pathLength;
        if (!L || !G.arena || !G.arena.addPit) return;
        var p = G.ctx.pointAt(L * 0.78);
        G.arena.addPit(p.x, p.y, 26, 150, true);
        say(G, 'TRAPDOOR', p.x, p.y - 30);
      },
      ko: function (G, e, why) { if (pitKO(why)) G.coins += 6; } },
    { id: 'hungryHollow', name: 'Hungry Hollow', glyph: 'cliff', rarity: 'u', arch: 'pit',
      desc: 'Every pit or spike KO near the path leaves a small pit there for 3 seconds.',
      ko: function (G, e, why) { if (pitKO(why) && G.ctx.distToPath(e.x, e.y) < 50) G.arena.addPit(e.x, e.y, 24, 180); } },
    { id: 'gravediggerBell', name: "Gravedigger's Bell", glyph: 'skull', rarity: 'r', arch: 'pit', feat: 'pit15',
      desc: 'Spikers and Trappers cost 25% less. Spikes, Gales and Trappers hit 40% harder.',
      setup: function (G) { costFor(G, 'spiker', 0.75); costFor(G, 'trapper', 0.75); },
      hit: function (h, x) { if (h.spike || (x.t && (x.t.type === 'gale' || x.t.type === 'trapper' || x.t.type === 'spiker'))) kb(h, 1.4); } },
    // heavy hitter
    { id: 'ironKnuckle', name: 'Iron Knuckle', glyph: 'fist', rarity: 'c', arch: 'heavy',
      desc: 'Enemies over 100% take 20% more knockback.', setup: function (G) { G.mods.highPercentKbBonus += 0.2; } },
    { id: 'longBall', name: 'Long-Ball Ledger', glyph: 'scroll', rarity: 'u', arch: 'heavy',
      desc: 'Enemies launched off the edge of the field pay triple coins.',
      ko: function (G, e, why) { if (why === 'blast') G.coins += Math.round(((e.def && e.def.coins) || 4) * 2 * G.mods.koCoinMult); } },
    { id: 'titanBelt', name: "Titan's Belt", glyph: 'anvil', rarity: 'r', arch: 'heavy',
      desc: 'Every striker launches 30% harder, but recovers 12% slower.',
      setup: function (G) { G.mods.kbMult *= 1.3; G.mods.cooldownMult *= 1.12; } },
    { id: 'echoFist', name: 'Echoing Fist', glyph: 'fist', rarity: 'r', arch: 'heavy',
      desc: 'Every 4th hit from each striker lands twice.',
      after: function (G, e, h, res) {
        var t = h.tower;
        if (!t || h.echo || e.dead) return;
        t.data.echoN = (t.data.echoN || 0) + 1;
        if (t.data.echoN % 4) return;
        G.ctx.hit(e, Object.assign({}, h, { echo: true, noStale: true }));
        say(G, 'ECHO', e.x, e.y - 26, '#ffd166');
      } },
    { id: 'closersGlove', name: "Closer's Glove", glyph: 'fist', rarity: 'c', arch: 'heavy',
      desc: 'Hits on enemies over 80% from anything but a Slugger launch 20% harder.',
      hit: function (h, x) { if ((x.e.percent || 0) > 80 && !(x.t && x.t.type === 'slugger')) kb(h, 1.2); } },
    // alchemist
    { id: 'emberPhial', name: 'Ember Phial', glyph: 'flame2', rarity: 'c', arch: 'elem',
      desc: 'Hits on an enemy carrying any element status add 3% more.', hit: function (h, x) { if (x.info.statuses > 0) h.damage = (h.damage || 0) + 3; } },
    { id: 'catalystStone', name: 'Catalyst Stone', glyph: 'rune', rarity: 'u', arch: 'elem',
      desc: 'Every reaction adds 12% to each enemy within 70 px of it.',
      reaction: function (G, e) { G.enemies.forEach(function (o) { if (o !== e && !o.dead && Math.hypot(o.x - e.x, o.y - e.y) < 70) o.percent = (o.percent || 0) + 12; }); } },
    { id: 'kettle', name: 'Bubbling Kettle', glyph: 'cup', rarity: 'r', arch: 'elem', feat: 'react12',
      desc: 'Attuning costs 40% less. Reactions pay 4 coins.',
      setup: function (G) { G.mods.attuneMult = num(G.mods.attuneMult, 1) * 0.6; },
      reaction: function (G) { G.coins += 4; } },
    { id: 'stormcrown', name: 'Stormcrown', glyph: 'bolt', rarity: 'r', arch: 'elem',
      desc: 'Every 3rd Zapper hit arcs to the 2 nearest enemies.',
      after: function (G, e, h) {
        var t = h.tower;
        if (!t || t.type !== 'zapper' || h.arc) return;
        t.data.arcN = (t.data.arcN || 0) + 1;
        if (t.data.arcN % 3) return;
        G.enemies.filter(function (o) { return o !== e && !o.dead && !o.falling; })
          .sort(function (a, b) { return Math.hypot(a.x - e.x, a.y - e.y) - Math.hypot(b.x - e.x, b.y - e.y); })
          .slice(0, 2).forEach(function (o) {
            if (Math.hypot(o.x - e.x, o.y - e.y) > 160) return;
            G.ctx.hit(o, Object.assign({}, h, { arc: true, noStale: true, angle: Math.atan2(o.y - e.y, o.x - e.x) }));
            if (G.ctx.fx) G.ctx.fx('spark', o.x, o.y);
          });
      } },
    // juggler
    { id: 'jugglersPin', name: "Juggler's Pin", glyph: 'feather', rarity: 'c', arch: 'air',
      desc: 'Hits on enemies already in the air launch 25% harder.', hit: function (h, x) { if (x.air) kb(h, 1.25); } },
    { id: 'skyHook', name: 'Sky Hook', glyph: 'bolt', rarity: 'u', arch: 'air',
      desc: 'Ranged strikers (Zapper, Gale, Tether) launch 20% harder and reach 10% farther.',
      setup: function (G) { G.runMods.rangedReach = 1.1; },
      hit: function (h, x) { if (hasTag(x.t, 'ranged')) kb(h, 1.2); } },
    { id: 'featherFan', name: 'Feather Fan', glyph: 'feather', rarity: 'u', arch: 'air',
      desc: 'Enemies are 10% lighter.', setup: function (G) { G.cfg.enemy.weightMult *= 0.9; } },
    // rusher
    { id: 'hourglass', name: 'Cracked Hourglass', glyph: 'hourglass', rarity: 'c', arch: 'rush',
      desc: 'Every wave you rush makes your strikers 6% faster for the rest of the fight.',
      rush: function (G) { G.mods.cooldownMult *= 0.94; G.mods.startupMult *= 0.94; } },
    { id: 'stampede', name: 'Stampede Drum', glyph: 'gear', rarity: 'u', arch: 'rush',
      desc: 'Rushing pays 60% more coins, and your first rush each fight heals 2.',
      rush: function (G, d) { G.coins += Math.round(((d && d.rush) || 0) * 0.6); if (G.runFight.rushes === 1) heal(G, 2); } },
    { id: 'tollBell', name: 'Toll Bell', glyph: 'seal', rarity: 'r', arch: 'rush', feat: 'rush3',
      desc: 'Each rush stuns every enemy on the field for 1 second.',
      rush: function (G) { G.enemies.forEach(function (e) { if (!e.dead) e.stun = Math.max(e.stun || 0, 60); }); } },
    // swarm and deck
    { id: 'tinSoldiers', name: 'Tin Soldiers', glyph: 'gear', rarity: 'c', arch: 'swarm',
      desc: 'Hits add 2% more for every striker on the field.', hit: function (h, x) { h.damage = (h.damage || 0) * (1 + 0.02 * x.G.towers.length); } },
    { id: 'guildBanner', name: 'Guild Banner', glyph: 'scroll', rarity: 'u', arch: 'swarm',
      desc: 'Strikers cost 10% less. Builders (Jabber, Zapper, Trapper) add 25% more.',
      setup: function (G) { G.mods.costMult *= 0.9; },
      hit: function (h, x) { if (hasTag(x.t, 'builder')) h.damage = (h.damage || 0) * 1.25; } },
    { id: 'chorusLine', name: 'Chorus Line', glyph: 'star', rarity: 'r', arch: 'swarm', feat: 'win',
      desc: 'Strikers within 70 px of another striker launch 18% harder.',
      hit: function (h, x) { var t = x.t; if (t && x.G.towers.some(function (o) { return o !== t && Math.hypot(o.x - t.x, o.y - t.y) < 70; })) kb(h, 1.18); } },
    { id: 'fullHouse', name: 'Full House', glyph: 'star', rarity: 'r', arch: 'deck',
      desc: 'While 4 or more different strikers are on the field, every striker launches 22% harder.',
      hit: function (h, x) { var seen = {}; x.G.towers.forEach(function (o) { seen[o.type] = 1; }); if (Object.keys(seen).length >= 4) kb(h, 1.22); } },
    { id: 'loneWolf', name: 'Lone Wolf', glyph: 'eye', rarity: 'u', arch: 'deck',
      desc: 'While 3 or fewer strikers are on the field, they launch 35% harder.',
      hit: function (h, x) { if (x.G.towers.length <= 3) kb(h, 1.35); } },
    { id: 'deepPockets', name: 'Deep Pockets', glyph: 'bag', rarity: 'u', arch: 'deck',
      desc: 'Draw 6 cards a hand instead of 5.', setup: function (G) { G.handSize += 1; } },
    { id: 'stagehand', name: 'Stagehand', glyph: 'scroll', rarity: 'c', arch: 'deck',
      desc: 'Tactics cost half as much.', setup: function (G) { G.runMods.tacticMult = 0.5; } },
    { id: 'secondHand', name: 'Second Hand', glyph: 'hourglass', rarity: 'r', arch: 'deck',
      desc: 'The first card you play each wave is free.', setup: function (G) { G.runMods.firstFree = true; } },
    { id: 'echoChamber', name: 'Echo Chamber', glyph: 'speaker', rarity: 'r', arch: 'deck',
      desc: 'Tactics go off twice.', setup: function (G) { G.runMods.tacticTwice = true; } },
    { id: 'blueprint', name: "Builder's Blueprint", glyph: 'scroll', rarity: 'u', arch: 'deck',
      desc: 'The first striker you place each wave arrives upgraded once more.', setup: function (G) { G.runMods.blueprint = true; } },
    { id: 'puppetStrings', name: 'Puppet Strings', glyph: 'target', rarity: 'u', arch: 'control',
      desc: 'Enemies a control striker (Spinner, Grabber, Gale, Tether) touched take 20% more knockback from everything else.',
      hit: function (h, x) { if (x.info.control && !hasTag(x.t, 'control')) kb(h, 1.2); } },
    // odd ones
    { id: 'whetstone', name: 'Whetstone', glyph: 'shardBreak', rarity: 'c', arch: 'any',
      desc: 'Every hit adds 2% more.', hit: function (h) { if (h.damage) h.damage += 2; } },
    { id: 'echoGong', name: 'Echo Gong', glyph: 'speaker', rarity: 'u', arch: 'any',
      desc: 'At the start of every wave, every striker gets a free swing (its next wind-up is instant).',
      wave: function (G) { G.towers.forEach(function (t) { if (t.state === 'idle' || t.state === 'cooldown') { t.timer = 0; t.state = 'idle'; } }); } },
    { id: 'mirrorShard', name: 'Mirror Shard', glyph: 'eye', rarity: 'r', arch: 'any', feat: 'tactics5',
      desc: 'Copies the charm to its left.', mirror: true },
    { id: 'crownThorns', name: 'Crown of Thorns', glyph: 'skull', rarity: 'r', arch: 'any', pact: true, feat: 'flawless',
      desc: 'Every striker launches 45% harder. Taking it costs 8 max health.',
      onTake: function (run) { run.maxHp = Math.max(6, run.maxHp - 8); run.hp = Math.min(run.hp, run.maxHp); },
      setup: function (G) { G.mods.kbMult *= 1.45; } },
    { id: 'bloodMoon', name: 'Blood Moon Mask', glyph: 'skull', rarity: 'u', arch: 'any', pact: true,
      desc: 'Hits add 30% more. Enemies walk 10% faster.',
      setup: function (G) { G.mods.dmgMult *= 1.3; G.cfg.enemy.speedMult *= 1.1; } },
    // economy and defense
    { id: 'luckyCoin', name: 'Lucky Coin', glyph: 'coin', rarity: 'c', arch: 'gold',
      desc: 'Won fights pay 10 more gold.', gold: 10 },
    { id: 'piggyBank', name: 'Piggy Bank', glyph: 'bag', rarity: 'u', arch: 'gold',
      desc: 'Interest after each fight can reach 8 gold instead of 4.', interestCap: 4 },
    { id: 'taxLedger', name: 'Tax Ledger', glyph: 'coin', rarity: 'c', arch: 'gold',
      desc: 'Every fight starts with 70 more coins.', setup: function (G) { G.coins += 70; } },
    { id: 'goldenGloves', name: 'Golden Gloves', glyph: 'coin', rarity: 'u', arch: 'gold',
      desc: 'Every KO pays 2 more coins.', ko: function (G) { G.coins += 2; } },
    { id: 'spareWick', name: 'Spare Wick', glyph: 'lantern', rarity: 'u', arch: 'guard',
      desc: 'The first leak in each fight costs no health.' },
    { id: 'tallyStick', name: 'Tally Stick', glyph: 'scales', rarity: 'c', arch: 'guard',
      desc: 'Every 12 KOs in a fight heal 1.', ko: function (G) { if (G.runFight.kos % 12 === 0) heal(G, 1); } },
    { id: 'hungryLantern', name: 'Hungry Lantern', glyph: 'flame', rarity: 'r', arch: 'guard',
      desc: 'Elite and Warden KOs heal 3.', ko: function (G, e) { if ((e.opts && e.opts.elite) || (e.def && (e.def.boss || e.def.mini))) { heal(G, 3); say(G, '+3', e.x, e.y - 30, '#ff9f9f'); } } },
    { id: 'wardensLantern', name: "Warden's Lantern", glyph: 'lantern', rarity: 'r', arch: 'guard',
      desc: '+8 max health, and heal 8 now.',
      onTake: function (run) { run.maxHp += 8; run.hp += 8; } },
  ];
  ELS.forEach(function (el) {
    CHARMS.push({ id: 'sigil_' + el, name: EL_NAMES[el] + ' Sigil', glyph: 'rune', rarity: 'u', arch: 'elem', sigil: el, lore: 60,
      desc: 'Strikers you place arrive attuned to ' + EL_NAMES[el] + ' (tier I). Only one Sigil at a time.' });
  });
  var CHARM_BY = {};
  CHARMS.forEach(function (c) { CHARM_BY[c.id] = c; });
  var ARCH_NAMES = { pit: 'Pit Fighter', heavy: 'Heavy Hitter', elem: 'Alchemist', air: 'Juggler', rush: 'Rusher',
    swarm: 'Swarm', deck: 'Deck', control: 'Puppeteer', any: 'Wild', gold: 'Coin', guard: 'Guard' };
  var RARITY_NAMES = { c: 'Common', u: 'Uncommon', r: 'Rare' };

  function costFor(G, type, m) { G.runCost[type] = num(G.runCost[type], 1) * m; }

  // ------------------------------------------------------------------ nodes
  var NODE = {
    skirmish: { name: 'Skirmish', glyph: 'fist', fight: true, desc: 'Three short waves. Draft a card after.' },
    brute: { name: 'Brute', glyph: 'anvil', fight: true, desc: 'A tougher fight with a crowned elite. Pays a Charm.' },
    peddler: { name: 'Peddler', glyph: 'bag', desc: 'Spend gold on strikers, blessings and charms.' },
    curio: { name: 'Curio', glyph: 'eye', desc: 'Something odd on the road. Make a choice.' },
    hearth: { name: 'Hearth', glyph: 'flame', desc: 'Rest, upgrade a card or burn one from your deck.' },
    vault: { name: 'Vault', glyph: 'lock', desc: 'Take one of three Charms, free.' },
    warden: { name: 'Warden', glyph: 'skull', fight: true, desc: 'The world\'s guardian. Beat it to reach the next act.' },
  };

  var ROWS = 6; // rows 0..5, then the Warden
  function buildAct(run, a) {
    var rng = rngFrom(run.seed * 31 + a * 7919);
    var w = pick(ACT_WORLDS[a] || [1, 2, 3, 4, 5, 6, 7, 8], rng);
    var rows = [];
    for (var r = 0; r < ROWS; r++) {
      var n = r === 0 ? 3 : r === ROWS - 1 ? 2 : 3 + (rng() < 0.5 ? 1 : 0);
      var row = [];
      for (var i = 0; i < n; i++) row.push({ id: a + '-' + r + '-' + i, act: a, row: r, col: i, of: n, kind: 'skirmish', next: [] });
      rows.push(row);
    }
    rows.push([{ id: a + '-' + ROWS + '-0', act: a, row: ROWS, col: 0, of: 1, kind: 'warden', next: [] }]);
    // edges: each node goes to its nearest neighbour ahead, sometimes a second
    for (var r2 = 0; r2 < rows.length - 1; r2++) {
      var A = rows[r2], B = rows[r2 + 1];
      A.forEach(function (nd, i) {
        var j = B.length === 1 ? 0 : Math.round((i * (B.length - 1)) / Math.max(1, A.length - 1));
        nd.next.push(B[j].id);
        if (B.length > 1 && rng() < 0.45) {
          var k = j + (rng() < 0.5 ? -1 : 1);
          if (k >= 0 && k < B.length && nd.next.indexOf(B[k].id) < 0) nd.next.push(B[k].id);
        }
      });
      B.forEach(function (nd, j) {
        var has = A.some(function (p) { return p.next.indexOf(nd.id) >= 0; });
        if (!has) {
          var i = A.length === 1 ? 0 : Math.round((j * (A.length - 1)) / Math.max(1, B.length - 1));
          A[i].next.push(nd.id);
        }
      });
    }
    // kinds: fights first, a guaranteed vault mid-act, hearths before the Warden
    for (var r3 = 1; r3 < ROWS; r3++) {
      rows[r3].forEach(function (nd) {
        if (r3 === ROWS - 1) { nd.kind = rng() < 0.75 ? 'hearth' : 'peddler'; return; }
        var opts = [['skirmish', 40], ['curio', 20], ['peddler', r3 >= 2 ? 12 : 0], ['brute', r3 >= 2 ? 18 : 0], ['hearth', r3 >= 3 ? 7 : 0]];
        nd.kind = weighted(opts, rng, function (o) { return o[1]; })[0];
      });
    }
    var mid = rows[3];
    mid[Math.floor(rng() * mid.length)].kind = 'vault';
    if (ROWS - 1 > 0 && !rows[ROWS - 1].some(function (nd) { return nd.kind === 'hearth'; })) rows[ROWS - 1][0].kind = 'hearth';
    // every route meets at least one brute chance: make sure row 2 or 4 has one
    if (!rows[2].concat(rows[4]).some(function (nd) { return nd.kind === 'brute'; })) rows[4][Math.floor(rng() * rows[4].length)].kind = 'brute';
    // one Brute per act burns: harder, and pays a rare charm
    var brutes = [];
    rows.forEach(function (row) { row.forEach(function (nd) { if (nd.kind === 'brute' && nd.row >= 2) brutes.push(nd); }); });
    if (brutes.length && a > 0) pick(brutes, rng).burning = true;

    var nodes = {};
    rows.forEach(function (row) { row.forEach(function (nd) { nodes[nd.id] = nd; if (NODE[nd.kind].fight) nd.fight = planFight(run, a, w, nd, rng); }); });
    return { act: a, world: w, rows: rows.map(function (row) { return row.map(function (nd) { return nd.id; }); }), nodes: nodes };
  }

  // Waves for one fight, fixed when the act is laid out so the route can
  // show what's coming (enemy intent).
  function planFight(run, a, w, nd, rng) {
    var waves, k, kind = nd.kind, r = nd.row;
    if (kind === 'warden') {
      var all = stageWaves(w, 3);
      waves = all.slice(-4);
      k = 3;
    } else if (kind === 'brute') {
      k = 2;
      var lb = stageWaves(w, 2).filter(function (wv) { return !(wv.groups || []).some(isBossGroup); });
      waves = lb.slice(-4);
      var last = waves[waves.length - 1];
      if (last) {
        var heavy = null;
        lb.forEach(function (wv) { (wv.groups || []).forEach(function (g) { var d = KD.ENEMIES && KD.ENEMIES[g.type]; if (d && !d.boss && !d.mini && (!heavy || d.weight > heavy.weight)) heavy = { type: g.type, weight: d.weight }; }); });
        if (heavy) {
          last.groups = (last.groups || []).concat([{ type: heavy.type, count: 1, delay: 150, spacing: 60, elite: true }]);
          if (run.peril >= 2) last.groups.push({ type: heavy.type, count: 1, delay: 420, spacing: 60, elite: true });
          if (nd.burning) {
            waves[0].groups = (waves[0].groups || []).concat([{ type: heavy.type, count: 1, delay: 200, spacing: 60, elite: true }]);
            last.groups.push({ type: heavy.type, count: 2, delay: 600, spacing: 120, elite: true });
          }
        }
      }
    } else {
      k = r <= 2 ? 1 : 2;
      var list = stageWaves(w, k).filter(function (wv) { return !(wv.groups || []).some(isBossGroup); });
      var within = r <= 2 ? r / 2 : (r - 3) / 2;
      var start = clamp(Math.round(within * Math.max(0, list.length - 3)), 0, Math.max(0, list.length - 3));
      waves = list.slice(start, start + 3);
      nd.startIndex = start;
    }
    var types = {}, els = {}, count = 0;
    waves.forEach(function (wv) {
      (wv.groups || []).forEach(function (g) {
        types[g.type] = (types[g.type] || 0) + (g.count || 1);
        count += g.count || 1;
        var d = KD.ENEMIES && KD.ENEMIES[g.type];
        if (d && d.element) els[d.element] = 1;
      });
      (wv.modifiers || []).forEach(function (m) { var wm = KD.WAVE_MODS && KD.WAVE_MODS[m]; if (wm && wm.infuse) els[wm.infuse] = 1; });
    });
    return { waves: waves, stageNo: k, enemies: types, elements: Object.keys(els), count: count };
  }

  // ------------------------------------------------------------------ meta
  function loadMeta() {
    var s = store(), m = null;
    try { m = s && JSON.parse(s.getItem(META_KEY)); } catch (e) { m = null; }
    m = m && typeof m === 'object' ? m : {};
    return {
      lore: num(m.lore, 0), runs: num(m.runs, 0), wins: num(m.wins, 0), bestScore: num(m.bestScore, 0),
      perilMax: num(m.perilMax, 0), daily: m.daily || {}, history: Array.isArray(m.history) ? m.history : [],
      bestPeril: num(m.bestPeril, -1), seen: m.seen || {}, feats: m.feats || {}, seals: m.seals || {}, wardens: m.wardens || {},
    };
  }
  function saveMeta(m) { var s = store(); try { if (s) s.setItem(META_KEY, JSON.stringify(m)); } catch (e) { /* ignore */ } }
  function unlockedCharm(c, meta) { return (!c.lore || meta.lore >= c.lore) && (!c.feat || !!meta.feats[c.feat]); }
  function unlockedKit(k, meta) { return (!k.lore || meta.lore >= k.lore) && (!k.feat || !!meta.feats[k.feat]); }
  function unlockText(x) {
    var parts = [];
    if (x.lore) parts.push('Earn ' + x.lore + ' Lore');
    if (x.feat) parts.push(FEATS[x.feat]);
    return parts.join(' and ');
  }

  // ------------------------------------------------------------------ run
  function today() { var d = new Date(); return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate(); }

  function newRun(o) {
    o = o || {};
    var meta = loadMeta();
    var daily = !!o.daily;
    var seed = daily ? today() * 7 + 13 : num(o.seed, (Date.now() ^ Math.floor(Math.random() * 1e9)) >>> 0);
    var rng = rngFrom(seed);
    var kits = KITS.filter(function (k) { return daily || unlockedKit(k, meta); });
    var kit = daily ? kits[today() % kits.length] : KIT_BY[o.kit] && unlockedKit(KIT_BY[o.kit], meta) ? KIT_BY[o.kit] : KITS[0];
    var peril = daily ? 2 : clamp(num(o.peril, 0), 0, Math.min(PERIL.length - 1, meta.perilMax));
    var run = {
      v: 1, seed: seed, daily: daily ? today() : 0, kit: kit.id, peril: peril,
      act: 0, pos: null, acts: [], visited: [],
      hp: 30, maxHp: 30, gold: 30 + num(kit.gold, 0),
      deck: [], nextCard: 0, burns: 0, charms: [], blessings: [], score: 0, fights: 0, kos: 0, bestKO: 0,
      log: [], pending: null, pity: 0, over: false, won: false, started: Date.now(),
    };
    kit.cards.forEach(function (c) { for (var i = 0; i < c[1]; i++) { var k = makeCard(run, c[0]); k.p = num(c[2], 0); run.deck.push(k); } });
    if (peril >= 3) { run.hp = 24; run.maxHp = 24; }
    if (kit.charm && CHARM_BY[kit.charm]) run.charms.push(kit.charm);
    if (kit.sigil) run.charms.push('sigil_' + pick(ELS, rng));
    run.acts.push(buildAct(run, 0));
    return run;
  }

  function actOf(run) { return run.acts[run.act]; }
  function nodeOf(run, id) {
    for (var i = 0; i < run.acts.length; i++) if (run.acts[i].nodes[id]) return run.acts[i].nodes[id];
    return null;
  }
  // Nodes you can step onto now.
  function reachable(run) {
    var A = actOf(run);
    if (!A || run.over || run.pending) return [];
    if (!run.pos || !A.nodes[run.pos]) return A.rows[0].slice();
    return A.nodes[run.pos].next.slice();
  }

  // ------------------------------------------------------------------ fights
  // What Game.start needs for the fight on the current node.
  function fightOpts(run) {
    var nd = nodeOf(run, run.pos);
    if (!nd || !nd.fight) return null;
    var A = actOf(run), wi = worldInfo(A.world);
    var st = wi.stage(nd.fight.stageNo);
    var weight = (run.act === 0 && nd.row < 2 ? 0.94 : 1) + 0.03 * (A.world - 1) + 0.12 * Math.min(run.act, 2) + 0.015 * nd.row + (run.peril >= 1 ? 0.06 : 0) + (nd.kind === 'warden' && run.peril >= 7 ? 0.15 : 0) +
      (nd.burning ? 0.08 : 0) + (run.act > 2 ? 0.1 * (run.act - 2) : 0);
    var coinBonus = 15 * (A.world - 1) + 30 * num(nd.startIndex, 0) + (run.fights === 0 ? 60 : 0) + (nd.kind === 'warden' ? 60 : nd.kind === 'brute' ? 40 : 0) - (run.peril >= 5 ? 40 : 0);
    return {
      nodeId: nd.id, kind: nd.kind, act: run.act, world: A.world, row: nd.row,
      title: (nd.burning ? 'Burning ' : '') + NODE[nd.kind].name + ' \u00b7 ' + wi.name,
      arenaId: (st && st.arena) || 'flat',
      stage: { theme: wi.theme, themeColors: wi.colors, modifiers: (st && st.modifiers || []).filter(function (m) { return !/budget|coin/i.test(m); }) },
      waves: JSON.parse(JSON.stringify(nd.fight.waves)),
      burning: !!nd.burning, hp: run.hp, maxHp: run.maxHp,
      roster: rosterOf(run), weightMult: weight, countMult: (run.act === 0 && nd.row < 2 ? 0.8 : 1) + 0.15 * run.act + 0.03 * nd.row, coinBonus: coinBonus, peril: run.peril,
    };
  }

  // Called by Game.start once G exists (before a resume snapshot is applied).
  function setupFight(G) {
    var run = Run.current;
    G.runCost = {};
    G.runMods = {};
    G.runFight = { score: 0, kos: 0, pitKOs: 0, reactions: 0, rushes: 0, tactics: 0, wickUsed: false, waveFirst: -1 };
    if (!run) return;
    G.mods.attuneMult = num(G.mods.attuneMult, 1);
    // blessings (boons) re-applied every fight; one-shot payouts were paid when taken
    (run.blessings || []).forEach(function (id) {
      var b = KD.Boons && KD.Boons.BY_ID[id];
      if (!b || ONE_SHOT[id]) return;
      try { b.apply(G); } catch (err) { /* ignore */ }
    });
    G.handSize = 5;
    charms(run).forEach(function (c) { if (c.setup) { try { c.setup(G); } catch (err) { console.error('[KD] charm setup', c.id, err); } } });
    startDeck(G);
  }
  // ------------------------------------------------------------------ the deck in a fight
  // Draw a hand at the start and after every wave. Unplayed cards are
  // discarded; strikers on the field hold their card until sold.
  function startDeck(G) {
    var run = Run.current;
    var rng = G.rng || Math.random;
    G.deck = { draw: shuffle((run ? run.deck : []).map(function (c) { return c.u; }), rng), hand: [], discard: [], field: {}, played: 0 };
    drawHand(G);
  }
  function cardBy(u) {
    var run = Run.current;
    if (!run) return null;
    for (var i = 0; i < run.deck.length; i++) if (run.deck[i].u === u) return run.deck[i];
    return null;
  }
  function drawHand(G) {
    var D = G.deck;
    if (!D) return;
    D.discard = D.discard.concat(D.hand);
    D.hand = [];
    var n = G.handSize || 5;
    for (var i = 0; i < n; i++) {
      if (!D.draw.length) {
        if (!D.discard.length) break;
        D.draw = shuffle(D.discard, G.rng || Math.random);
        D.discard = [];
      }
      D.hand.push(D.draw.pop());
    }
    G.placing = null; G.placingCard = null;
  }
  function cardCost(G, c) {
    if (!c) return 0;
    if (G.runMods && G.runMods.firstFree && G.runFight && !G.runFight.freeUsed) return 0;
    if (isTactic(c.id)) return Math.round(TACTICS[c.id].cost * (G.mods ? G.mods.costMult : 1) * num(G.runMods && G.runMods.tacticMult, 1));
    var base = KD.Game && KD.Game.towerCost ? KD.Game.towerCost(c.id) : (KD.TOWERS[c.id].cost || 100);
    return Math.round(base * Math.pow(0.92, c.p || 0));
  }
  // Pick a card from the hand (or put it back).
  function selectCard(G, u) {
    if (!G.deck || G.deck.hand.indexOf(u) < 0) return;
    if (G.placingCard === u) { G.placingCard = null; G.placing = null; return; }
    var c = cardBy(u);
    if (!c) return;
    G.placingCard = u;
    G.selected = null;
    if (isTactic(c.id) && !TACTICS[c.id].target) { playCard(G, 0, 0); return; }
    G.placing = isTactic(c.id) ? null : c.id;
  }
  // Play the selected card at (x, y). Returns true if it was played.
  function playCard(G, x, y) {
    var u = G.placingCard, c = cardBy(u);
    if (!c || !G.deck || G.deck.hand.indexOf(u) < 0) return false;
    var cost = cardCost(G, c);
    if (G.coins < cost) { if (G.ctx) G.ctx.text('Not enough coins', x || KD.W / 2, (y || 300) - 20, '#ff9f9f'); return false; }
    if (isTactic(c.id)) {
      if (!TACTICS[c.id].play(G, x, y, c)) return false;
      if (G.runMods.tacticTwice) TACTICS[c.id].play(G, x, y, c);
      G.coins -= cost;
      if (G.runFight) G.runFight.tactics = (G.runFight.tactics || 0) + 1;
      if (G.ctx) { G.ctx.fx('ko', x || KD.W / 2, y || 300); G.ctx.text(TACTICS[c.id].name + '!', x || KD.W / 2, (y || 300) - 24, '#ffe39a'); }
      G.deck.hand.splice(G.deck.hand.indexOf(u), 1);
      G.deck.discard.push(u);
    } else {
      G.cardCostMult = cost === 0 ? 0 : Math.pow(0.92, c.p || 0);
      G.playingCard = c;
      var t = KD.Game.place(c.id, x, y);
      G.cardCostMult = 1;
      G.playingCard = null;
      if (!t) return false;
      G.deck.hand.splice(G.deck.hand.indexOf(u), 1);
      G.deck.field[u] = t.id;
    }
    G.deck.played++;
    if (G.runFight) G.runFight.freeUsed = true;
    G.placingCard = null; G.placing = null;
    return true;
  }

  var ONE_SHOT = { warChest: 1, spareLantern: 1, hotMarket: 1, reckless: 1 };
  function charms(run) { return (run.charms || []).map(function (id) { return CHARM_BY[id]; }).filter(Boolean); }

  // per-enemy hit record, kept on the enemy
  function infoOf(e) {
    return e._run || (e._run = { kb: 0, by: null, tags: [], air: 0, statuses: 0, reacted: false, control: false });
  }
  function onHit(e, hit, res, wasAir) {
    if (!e || !res) return;
    var x = infoOf(e);
    var t = hit && hit.tower;
    if (t && t.type) {
      x.by = t.type; x.tags = towerTags(t.type);
      if (x.tags.indexOf('control') >= 0) x.control = true;
    }
    if (typeof res.kb === 'number') x.kb = res.kb;
    if (wasAir) x.air++;
    if (KD.Elemental && KD.Elemental.activeStatuses) { try { x.statuses = KD.Elemental.activeStatuses(e).length; } catch (err) { /* ignore */ } }
    afterHit(e, hit, res);
  }

  // Charm hooks in rack order; Mirror Shard repeats the one to its left.
  function hooks(run, name) {
    var list = charms(run), out = [];
    for (var i = 0; i < list.length; i++) {
      var c = list[i].mirror ? list[i - 1] : list[i];
      if (c && !c.mirror && c[name]) out.push(c);
    }
    return out;
  }
  function modifyHit(e, h) {
    var G = KD.Game && KD.Game.state && KD.Game.state();
    var run = Run.current;
    if (!G || !G.run || !run || !h) return h;
    var x = { e: e, G: G, t: h.tower || null, info: infoOf(e), air: !!e.airborne };
    combo(G, e, h, x.info);
    hooks(run, 'hit').forEach(function (c) { try { c.hit(h, x); } catch (err) { /* ignore */ } });
    return h;
  }
  // Striker jobs: every striker has a role, so a mixed field beats a pile
  // of Sluggers. Setters leave a mark; a different striker that hits a
  // marked foe cashes it in for a Combo (+45% launch). Spikers punish
  // airborne foes, Gales finish foes already past 90%.
  var SETTERS = { jabber: 1, grabber: 1, tether: 1, trapper: 1, gale: 1, zapper: 1, spinner: 1 };
  var JOBS = {
    jabber: 'Setter: marks foes. Another striker hitting a marked foe lands a Combo (+45% launch).',
    spinner: 'Setter: marks foes it spins. Cashes in marks too.',
    zapper: 'Setter: marks foes it shocks. Hurts shields.',
    gale: 'Setter. Finisher: +35% launch on foes past 90%.',
    trapper: 'Setter: snared foes are marked.',
    grabber: 'Setter: thrown foes are marked.',
    tether: 'Setter: tethered foes are marked.',
    spiker: 'Spiker: +40% launch on airborne foes.',
    slugger: 'Closer: big launch, slow swing. Cashes in marks.',
    coach: 'Support: lends its element and speed to neighbours.'
  };
  function combo(G, e, h, info) {
    var t = h.tower;
    if (!t || !t.type) return;
    var m = 1;
    if (info.mark && info.mark !== t.type) {
      m *= 1.45; info.mark = null; info.combos = (info.combos || 0) + 1;
      if (G.runFight) G.runFight.combos = (G.runFight.combos || 0) + 1;
      say(G, 'COMBO', e.x, e.y - 34);
    }
    if (t.type === 'spiker' && e.airborne) m *= 1.4;
    if (t.type === 'gale' && num(e.percent, 0) >= 90) m *= 1.35;
    if (m !== 1) kb(h, m);
    if (SETTERS[t.type] && !info.mark) info.mark = t.type;
  }

  // KOs: the run tally (score is just a record) and charm hooks.
  function onKO(G, e, why) {
    var run = Run.current, F = G.runFight;
    if (!F) return;
    var boss = !!(e.def && e.def.boss), elite = !!(e.opts && e.opts.elite);
    F.kos++;
    if (pitKO(why)) F.pitKOs++;
    F.score += boss ? 250 : elite ? 40 : 10 + (pitKO(why) || why === 'blast' ? 5 : 0);
    if (run) hooks(run, 'ko').forEach(function (c) { try { c.ko(G, e, why, infoOf(e)); } catch (err) { /* ignore */ } });
  }

  // Health lost to a leak: 1 for most, 2 for heavies, 4 for elites and
  // mini-bosses, 8 for Wardens.
  function leakDamage(G, e) {
    var d = e.def || {};
    var n = d.boss ? 8 : d.mini || d.miniBoss || (e.opts && e.opts.elite) ? 4 : (d.weight || 0) >= 140 ? 2 : 1;
    if (G.run && G.run.peril >= 6) n += 1;
    return n;
  }
  function modifyLeak(G, e) {
    var run = Run.current, F = G.runFight;
    if (run && F && !F.wickUsed && run.charms.indexOf('spareWick') >= 0) { F.wickUsed = true; return 0; }
    return leakDamage(G, e);
  }

  function interestCap(run) { return 4 + charms(run).reduce(function (t, c) { return t + num(c.interestCap, 0); }, 0); }

  // Feats: things you did in one fight that unlock charms and kits.
  var FEATS = {
    flawless: 'Beat a Warden without losing health in that fight',
    rush3: 'Rush three waves in one fight',
    pit15: 'Score 15 pit or spike KOs in one fight',
    react12: 'Set off 12 reactions in one fight',
    tactics5: 'Play 5 tactics in one fight',
    win: 'Win a run',
    peril4: 'Win a run on Peril 4 or higher',
  };
  function earnFeat(meta, id, out) {
    if (meta.feats[id]) return;
    meta.feats[id] = Date.now();
    out.push(id);
  }

  // A fight is over. Pays out on a win and returns what happened.
  function fightEnded(G, summary) {
    var run = Run.current;
    if (!run) return null;
    var nd = nodeOf(run, run.pos);
    var F = G.runFight || { score: 0, kos: 0, pitKOs: 0, reactions: 0, rushes: 0, tactics: 0 };
    var hpNow = Math.max(0, G.stocks);
    var lost = Math.max(0, run.hp - hpNow);
    var out = { won: !!summary.won, kos: F.kos, lost: lost, hp: hpNow, maxHp: run.maxHp, gold: 0, lines: [], feats: [] };
    run.score += F.score + (summary.won ? 100 : 0); run.kos += F.kos; run.fights++;
    run.hp = hpNow;
    run.inFight = null;
    var meta = loadMeta();
    if (F.rushes >= 3) earnFeat(meta, 'rush3', out.feats);
    if (F.pitKOs >= 15) earnFeat(meta, 'pit15', out.feats);
    if (F.reactions >= 12) earnFeat(meta, 'react12', out.feats);
    if (F.tactics >= 5) earnFeat(meta, 'tactics5', out.feats);
    if (summary.won && nd && nd.kind === 'warden') {
      if (!lost) earnFeat(meta, 'flawless', out.feats);
      var wb = worldInfo(actOf(run).world).boss;
      if (wb) meta.wardens[wb] = (meta.wardens[wb] || 0) + 1;
    }
    saveMeta(meta);
    run.log.push({ node: run.pos, kind: nd && nd.kind, won: !!summary.won, lost: lost });
    if (!summary.won || run.hp <= 0) {
      run.over = true; run.won = !!run.victory;
      out.runOver = true;
      Run.save();
      return out;
    }
    var a = Math.min(run.act, 4);
    var pay = nd.kind === 'warden' ? 50 + 10 * a : nd.kind === 'brute' ? 28 + 6 * a + (nd.burning ? 25 : 0) : 16 + 4 * a;
    out.lines.push([nd.burning ? 'Burning Brute' : 'Fight won', pay]);
    var extra = charms(run).reduce(function (t, c) { return t + num(c.gold, 0); }, 0);
    if (extra) out.lines.push(['Lucky Coin', extra]);
    var clean = lost === 0 ? 10 : 0;
    if (clean) out.lines.push(['No leaks', clean]);
    var interest = Math.min(interestCap(run), Math.floor(run.gold / 10));
    if (interest) out.lines.push(['Interest', interest]);
    out.gold = pay + extra + clean + interest;
    run.gold += out.gold;
    if (clean) run.score += 50;
    // the reward that follows
    var rng = rngFrom(run.seed + run.fights * 101 + 17);
    if (nd.kind === 'warden') {
      var h = Math.round(run.maxHp * 0.3);
      run.hp = Math.min(run.maxHp, run.hp + h);
      out.healed = h;
      run.pending = { type: 'charm', options: drawCharms(run, rng, 3, 'r'), then: 'nextAct' };
    } else if (nd.kind === 'brute') {
      run.pending = { type: 'charm', options: drawCharms(run, rng, 3, nd.burning ? 'r' : 'u'), then: 'cardDraft' };
    } else {
      run.pending = { type: 'draft', options: drawDraft(run, rng) };
    }
    Run.save();
    return out;
  }

  // ------------------------------------------------------------------ drafts
  function rarityRoll(run, rng, floor) {
    // pity: each draw without a rare raises the next rare chance
    var rare = 0.07 + 0.04 * run.pity;
    var r = rng();
    var out = r < rare ? 'r' : r < rare + 0.32 ? 'u' : 'c';
    if (floor === 'u' && out === 'c') out = 'u';
    if (floor === 'r') out = 'r';
    run.pity = out === 'r' ? 0 : run.pity + 1;
    return out;
  }
  function charmPool(run, meta) {
    var hasSigil = run.charms.some(function (id) { return /^sigil_/.test(id); });
    return CHARMS.filter(function (c) {
      if (run.charms.indexOf(c.id) >= 0) return false;
      if (c.sigil && hasSigil) return false;
      return unlockedCharm(c, meta);
    });
  }
  // Charms lean toward the builds you already have (archetype weighting).
  function drawCharms(run, rng, n, floor, exclude) {
    var meta = loadMeta();
    var pool = charmPool(run, meta).filter(function (c) { return !exclude || exclude.indexOf(c.id) < 0; });
    var have = {};
    charms(run).forEach(function (c) { have[c.arch] = (have[c.arch] || 0) + 1; });
    var out = [];
    while (out.length < n && pool.length) {
      var want = rarityRoll(run, rng, floor);
      var tier = pool.filter(function (c) { return c.rarity === want; });
      if (!tier.length) tier = pool;
      var c = weighted(tier, rng, function (c) { return 1 + 1.5 * (have[c.arch] || 0); });
      out.push(c.id);
      pool = pool.filter(function (p) { return p !== c; });
    }
    return out;
  }
  function blessingPool(run) {
    if (!KD.Boons) return [];
    return KD.Boons.LIST.filter(function (b) {
      if (b.id === 'hotMarket' || b.id === 'spareLantern' || b.id === 'warChest') return false;
      if (!b.stack && run.blessings.indexOf(b.id) >= 0) return false;
      if (b.id === 'reckless' && run.hp < 10) return false;
      return true;
    });
  }
  // A post-fight draft: three cards (strikers or tactics, some upgraded or
  // infused), sometimes a blessing instead of one. Skipping pays gold and
  // keeps your deck lean.
  function randomCard(run, rng) {
    if (rng() < 0.22) return { id: pick(Object.keys(TACTICS), rng), p: rng() < 0.2 ? 1 : 0 };
    var ids = Object.keys(KD.TOWERS || {}).filter(function (id) { return STRIKER_WEIGHT[id] || KD.TOWERS[id]; });
    var id = weighted(ids, rng, function (id) { return STRIKER_WEIGHT[id] || 5; });
    var c = { id: id, p: rng() < 0.2 ? 1 : 0 };
    if (id !== 'coach' && rng() < 0.15) c.el = pick(ELS, rng);
    return c;
  }
  function drawDraft(run, rng) {
    var out = [];
    var guard = 0;
    while (out.length < 3 && guard++ < 30) {
      var c = randomCard(run, rng);
      if (out.some(function (o) { return o.card && o.card.id === c.id && !!o.card.el === !!c.el; })) continue;
      out.push({ kind: 'card', card: c });
    }
    var bp = blessingPool(run);
    if (bp.length && rng() < 0.4) out[2] = { kind: 'blessing', id: weighted(bp, rng, function (b) { return b.weight; }).id };
    if (rng() < 0.18 && charmPool(run, loadMeta()).length) { var ch = drawCharms(run, rng, 1)[0]; if (ch) out[1] = { kind: 'charm', id: ch }; }
    return out;
  }
  function upgradeCard(run, u) { var c = run.deck.filter(function (x) { return x.u === u; })[0]; if (!c || (c.p || 0) >= 2) return false; c.p = (c.p || 0) + 1; return true; }
  function burnCard(run, u) {
    if (run.deck.length <= 5) return false;
    var i = run.deck.findIndex(function (x) { return x.u === u; });
    if (i < 0) return false;
    run.deck.splice(i, 1);
    return true;
  }

  // Take something. Returns false if it can't be taken (full rack, etc).
  function gain(run, o) {
    if (o.kind === 'card') { run.deck.push(makeCard(run, o.card.id, o.card.p, o.card.el)); return true; }
    if (o.kind === 'upgrade') return upgradeCard(run, o.u);
    if (o.kind === 'burn') return burnCard(run, o.u);
    if (o.kind === 'blessing') {
      run.blessings.push(o.id);
      if (o.id === 'reckless') run.hp = Math.max(1, run.hp - 6);
      return true;
    }
    if (o.kind === 'charm') {
      if (run.charms.length >= RACK) return false;
      var c = CHARM_BY[o.id];
      if (!c) return false;
      run.charms.push(o.id);
      if (c.onTake) c.onTake(run);
      var meta = loadMeta(); meta.seen[o.id] = 1; saveMeta(meta);
      return true;
    }
    if (o.kind === 'lantern') { run.hp = Math.min(run.maxHp, run.hp + 10); return true; }
    if (o.kind === 'gold') { run.gold += o.n || 0; return true; }
    return false;
  }

  // Resolve the pending reward. choice: index, or -1 to skip.
  function choose(run, choice, replaceIdx) {
    var p = run.pending;
    if (!p) return false;
    if (choice < 0) {
      if (p.type === 'draft') run.gold += 12;
      else run.gold += 20;
    } else {
      var o = p.type === 'charm' ? { kind: 'charm', id: p.options[choice] } : p.options[choice];
      if (!o) return false;
      if (o.kind === 'charm' && run.charms.length >= RACK) {
        if (typeof replaceIdx !== 'number' || !run.charms[replaceIdx]) return false;
        sellCharm(run, replaceIdx);
      }
      if (!gain(run, o)) return false;
    }
    var then = p.then;
    run.pending = null;
    if (then === 'nextAct') nextAct(run);
    else if (then === 'cardDraft') run.pending = { type: 'draft', options: drawDraft(run, rngFrom(run.seed + run.fights * 37 + 5)) };
    Run.save();
    return true;
  }

  // After a Warden: next act, or after act 3 the victory scroll, where you
  // bank the win or keep climbing into endless acts.
  function nextAct(run) {
    if (run.act === ACT_WORLDS.length - 1 && !run.victory) {
      run.victory = true;
      run.victoryResult = recordVictory(run);
      run.pending = { type: 'victory' };
      return;
    }
    run.act++;
    run.pos = null;
    if (!run.acts[run.act]) run.acts.push(buildAct(run, run.act));
  }
  function goEndless(run) {
    if (!run.pending || run.pending.type !== 'victory') return false;
    run.pending = null;
    run.endless = true;
    run.act++;
    run.pos = null;
    if (!run.acts[run.act]) run.acts.push(buildAct(run, run.act));
    Run.save();
    return true;
  }
  // The win counts the moment the act 3 Warden falls, whatever comes after.
  function recordVictory(run) {
    var meta = loadMeta();
    meta.wins++;
    var feats = [];
    earnFeat(meta, 'win', feats);
    if (run.peril >= 4) earnFeat(meta, 'peril4', feats);
    var perilUnlocked = null;
    if (!run.daily) {
      if (run.peril >= meta.perilMax && meta.perilMax < PERIL.length - 1) { meta.perilMax = run.peril + 1; perilUnlocked = meta.perilMax; }
      meta.seals[run.kit] = Math.max(num(meta.seals[run.kit], -1), run.peril);
    }
    meta.bestPeril = Math.max(meta.bestPeril, run.peril);
    saveMeta(meta);
    return { perilUnlocked: perilUnlocked, feats: feats, seal: run.daily ? null : run.peril };
  }

  function charmPrice(c, run) { var p = { c: 50, u: 75, r: 110 }[c.rarity] || 60; return Math.round(p * (run.peril >= 4 ? 1.2 : 1)); }
  function sellValue(c) { return Math.round(({ c: 50, u: 75, r: 110 }[c.rarity] || 60) * 0.4); }
  function sellCharm(run, i) {
    var id = run.charms[i];
    if (!id) return 0;
    var c = CHARM_BY[id];
    run.charms.splice(i, 1);
    var v = sellValue(c);
    run.gold += v;
    if (id === 'wardensLantern') { run.maxHp = Math.max(6, run.maxHp - 8); run.hp = Math.min(run.hp, run.maxHp); }
    Run.save();
    return v;
  }
  function moveCharm(run, i, d) {
    var j = i + d;
    if (j < 0 || j >= run.charms.length) return false;
    var t = run.charms[i]; run.charms[i] = run.charms[j]; run.charms[j] = t;
    Run.save();
    return true;
  }

  // ------------------------------------------------------------------ peddler
  function openShop(run) {
    var rng = rngFrom(run.seed + 7 * (run.fights + 1) + run.visited.length * 131);
    var m = run.peril >= 4 ? 1.2 : 1;
    var items = [];
    for (var k = 0; k < 3; k++) {
      var cd = randomCard(run, rng);
      items.push({ kind: 'card', card: cd, price: Math.round((isTactic(cd.id) ? 40 : 50) * (1 + 0.3 * (cd.p || 0) + (cd.el ? 0.2 : 0)) * m) });
    }
    var bp = shuffle(blessingPool(run), rng).slice(0, 2);
    bp.forEach(function (b) { items.push({ kind: 'blessing', id: b.id, price: Math.round((b.kind === 'pact' ? 30 : 40) * m) }); });
    drawCharms(run, rng, 3).forEach(function (id) { items.push({ kind: 'charm', id: id, price: charmPrice(CHARM_BY[id], run) }); });
    items.push({ kind: 'lantern', price: Math.round(35 * m) });
    run.pending = { type: 'shop', items: items, rerolls: 0, burnPrice: Math.round((40 + 20 * (run.burns || 0)) * m), burned: false };
    Run.save();
    return run.pending;
  }
  function buy(run, i, replaceIdx) {
    var p = run.pending;
    if (!p || p.type !== 'shop') return false;
    var it = p.items[i];
    if (!it || it.sold || run.gold < it.price) return false;
    if (it.kind === 'lantern' && run.hp >= run.maxHp) return false;
    if (it.kind === 'charm' && run.charms.length >= RACK) {
      if (typeof replaceIdx !== 'number') return false;
      sellCharm(run, replaceIdx);
    }
    if (!gain(run, it)) return false;
    run.gold -= it.price;
    it.sold = true;
    Run.save();
    return true;
  }
  function reroll(run) {
    var p = run.pending;
    if (!p || p.type !== 'shop') return false;
    var cost = 10 + 5 * p.rerolls;
    if (run.gold < cost) return false;
    var rng = rngFrom(run.seed + 991 * (p.rerolls + 2) + run.visited.length);
    run.gold -= cost;
    p.rerolls++;
    var exclude = p.items.filter(function (it) { return it.kind === 'charm'; }).map(function (it) { return it.id; });
    var fresh = drawCharms(run, rng, 3, null, exclude);
    p.items = p.items.filter(function (it) { return it.kind !== 'charm' || it.sold; });
    fresh.forEach(function (id) { p.items.splice(p.items.length - 1, 0, { kind: 'charm', id: id, price: charmPrice(CHARM_BY[id], run) }); });
    Run.save();
    return true;
  }
  // the Peddler will burn one card per visit
  function shopBurn(run, u) {
    var p = run.pending;
    if (!p || p.type !== 'shop' || p.burned || run.gold < p.burnPrice) return false;
    if (!burnCard(run, u)) return false;
    run.gold -= p.burnPrice; p.burned = true; run.burns = (run.burns || 0) + 1;
    Run.save();
    return true;
  }
  function rerollCost(run) { return run.pending && run.pending.type === 'shop' ? 10 + 5 * run.pending.rerolls : 0; }

  // ------------------------------------------------------------------ curios
  // Each: title, text, options [{label, note, can(run), go(run, rng) -> line}]
  var CURIOS = [
    { id: 'well', title: 'The Wishing Well', text: 'A well hums with old coins. Something glints at the bottom.',
      options: [
        { label: 'Toss in 25 gold', note: 'Get a random charm.', can: function (r) { return r.gold >= 25 && r.charms.length < RACK; },
          go: function (r, rng) { r.gold -= 25; var id = drawCharms(r, rng, 1)[0]; if (id) { gain(r, { kind: 'charm', id: id }); return 'The water gives back ' + CHARM_BY[id].name + '.'; } return 'Nothing comes back.'; } },
        { label: 'Fish out a few coins', note: '+15 gold.', go: function (r) { r.gold += 15; return 'Wet, but they spend.'; } },
      ] },
    { id: 'smith', title: 'A Wandering Smith', text: 'A smith with a cart of tools offers to work on one of your strikers.',
      options: [
        { label: 'Hone two cards', note: 'Upgrade two random cards in your deck.', can: function (r) { return r.deck.some(function (c) { return (c.p || 0) < 2; }); },
          go: function (r, rng) { var a = shuffle(r.deck.filter(function (c) { return (c.p || 0) < 2; }), rng).slice(0, 2); a.forEach(function (c) { c.p = (c.p || 0) + 1; }); return 'Upgraded ' + a.map(cardName).join(' and ') + '.'; } },
        { label: 'Buy his spare parts', note: 'Pay 30 gold: add a random upgraded striker card.', can: function (r) { return r.gold >= 30; },
          go: function (r, rng) { r.gold -= 30; var c = randomCard(r, rng); while (isTactic(c.id)) c = randomCard(r, rng); c.p = Math.max(1, c.p); gain(r, { kind: 'card', card: c }); return cardName(c) + ' goes in your deck.'; } },
      ] },
    { id: 'altar', title: 'The Ember Altar', text: 'An altar asks for a flame. It promises power in return.',
      options: [
        { label: 'Bleed for it', note: 'Lose 7 health. Get a rare charm.', can: function (r) { return r.hp > 7 && r.charms.length < RACK; },
          go: function (r, rng) { r.hp -= 7; var id = drawCharms(r, rng, 1, 'r')[0]; if (id) gain(r, { kind: 'charm', id: id }); return id ? 'The altar hands you ' + CHARM_BY[id].name + '.' : 'The altar keeps it.'; } },
        { label: 'Walk on', note: 'Nothing happens.', go: function () { return 'You leave it be.'; } },
      ] },
    { id: 'library', title: "A Hermit's Library", text: 'Shelves of fighting manuals, mostly about other people.',
      options: [
        { label: 'Study', note: 'Pick one of three upgraded cards next.',
          go: function (r, rng) {
            var f = [0, 1, 2].map(function () { var c = randomCard(r, rng); c.p = Math.max(1, c.p); return { kind: 'card', card: c }; });
            r.pendingNext = { type: 'draft', options: f };
            return 'Three manuals look useful.';
          } },
        { label: 'Sell a few books', note: '+25 gold.', go: function (r) { r.gold += 25; return 'Nobody will miss them.'; } },
      ] },
    { id: 'gamble', title: "The Keeper's Dice", text: 'A pair of carved dice on a stump. Roll high and you win. Roll low and you might still.',
      options: [
        { label: 'Bet 30 gold', note: 'Half the time win 75.', can: function (r) { return r.gold >= 30; },
          go: function (r, rng) { r.gold -= 30; if (rng() < 0.5) { r.gold += 75; return 'Sixes. +75 gold.'; } return 'Ones. The dice keep it.'; } },
        { label: 'Bet a blessing', note: 'Get two random blessings, lose your newest one.', can: function (r) { return r.blessings.length > 0; },
          go: function (r, rng) { r.blessings.pop(); var bp = blessingPool(r); var got = shuffle(bp, rng).slice(0, 2); got.forEach(function (b) { gain(r, { kind: 'blessing', id: b.id }); }); return 'Won ' + got.map(function (b) { return b.name; }).join(' and ') + '.'; } },
        { label: 'Leave them', note: 'Nothing happens.', go: function () { return 'Wise, maybe.'; } },
      ] },
    { id: 'lostLantern', title: 'A Lost Lantern', text: 'Someone left a lantern burning on a milestone.',
      options: [
        { label: 'Warm your hands', note: 'Heal 12.', can: function (r) { return r.hp < r.maxHp; }, go: function (r) { r.hp = Math.min(r.maxHp, r.hp + 12); return 'You feel steadier.'; } },
        { label: 'Take the lantern', note: '+5 max health.', go: function (r) { r.maxHp += 5; r.hp += 5; return 'It hangs warm on your belt.'; } },
      ] },
    { id: 'mirror', title: 'The Mirror Pool', text: 'Still water that copies whatever you hold over it.',
      options: [
        { label: 'Copy your newest charm', note: 'Lose 6 health: a Mirror Shard joins your rack after it.',
          can: function (r) { var id = r.charms[r.charms.length - 1]; return r.hp > 6 && r.charms.length > 0 && r.charms.length < RACK && id && !CHARM_BY[id].onTake && r.charms.indexOf('mirrorShard') < 0 && charmPool(r, loadMeta()).some(function (c) { return c.id === 'mirrorShard'; }) },
          go: function (r) { r.hp -= 6; gain(r, { kind: 'charm', id: 'mirrorShard' }); return 'A Mirror Shard settles next to it.'; } },
        { label: 'Drink', note: 'Heal 6 and +10 gold.', go: function (r) { r.hp = Math.min(r.maxHp, r.hp + 6); r.gold += 10; return 'Cold and clear.'; } },
      ] },
    { id: 'trainer', title: 'A Retired Champion', text: 'An old fighter offers drills, for a price.',
      options: [
        { label: 'Drill (40 gold)', note: 'Take a random blessing.', can: function (r) { return r.gold >= 40; },
          go: function (r, rng) { r.gold -= 40; var bp = blessingPool(r); if (!bp.length) return 'Nothing to teach.'; var b = weighted(bp, rng, function (b) { return b.weight; }); gain(r, { kind: 'blessing', id: b.id }); return 'Learned ' + b.name + '.'; } },
        { label: 'Swap stories', note: 'Upgrade one random card.', can: function (r) { return r.deck.some(function (c) { return (c.p || 0) < 2; }); },
          go: function (r, rng) { var c = pick(r.deck.filter(function (c) { return (c.p || 0) < 2; }), rng); c.p = (c.p || 0) + 1; return cardName(c) + ' picked up a trick.'; } },
      ] },
  ];
  var CURIO_BY = {};
  CURIOS.forEach(function (c) { CURIO_BY[c.id] = c; });

  function openCurio(run) {
    var rng = rngFrom(run.seed + 4242 + run.visited.length * 17);
    var seen = run.seenCurios || (run.seenCurios = []);
    var pool = CURIOS.filter(function (c) { return seen.indexOf(c.id) < 0; });
    if (!pool.length) pool = CURIOS;
    var c = pick(pool, rng);
    seen.push(c.id);
    run.pending = { type: 'curio', id: c.id };
    Run.save();
    return c;
  }
  function curioChoose(run, i) {
    var p = run.pending;
    if (!p || p.type !== 'curio') return null;
    var c = CURIO_BY[p.id], o = c && c.options[i];
    if (!o || (o.can && !o.can(run))) return null;
    var rng = rngFrom(run.seed + 777 + run.visited.length * 3 + i);
    var line = o.go(run, rng);
    run.pending = run.pendingNext || null;
    run.pendingNext = null;
    Run.save();
    return line;
  }

  // ------------------------------------------------------------------ hearth / vault
  function restAmount(run) { return Math.round(run.maxHp * (run.peril >= 8 ? 0.15 : 0.3)); }
  function openHearth(run) { run.pending = { type: 'hearth' }; Run.save(); }
  function hearth(run, what, id) {
    if (!run.pending || run.pending.type !== 'hearth') return false;
    if (what === 'rest') { if (run.hp >= run.maxHp) return false; run.hp = Math.min(run.maxHp, run.hp + restAmount(run)); }
    else if (what === 'upgrade') { if (!upgradeCard(run, id)) return false; }
    else if (what === 'burn') { if (!burnCard(run, id)) return false; }
    else if (what === 'dig') { run.gold += 25; }
    else return false;
    run.pending = null;
    Run.save();
    return true;
  }
  function openVault(run) {
    var rng = rngFrom(run.seed + 3131 + run.act * 7);
    run.pending = { type: 'charm', options: drawCharms(run, rng, 3, 'u') };
    Run.save();
  }

  // Step onto a node. Fights return 'fight' (start the fight next);
  // other nodes set run.pending for the screen to show.
  function step(run, id) {
    if (reachable(run).indexOf(id) < 0) return null;
    var nd = nodeOf(run, id);
    run.pos = id;
    run.visited.push(id);
    if (NODE[nd.kind].fight) { run.inFight = id; Run.save(); return 'fight'; }
    if (nd.kind === 'peddler') openShop(run);
    else if (nd.kind === 'curio') openCurio(run);
    else if (nd.kind === 'hearth') openHearth(run);
    else if (nd.kind === 'vault') openVault(run);
    return nd.kind;
  }
  function leaveShop(run) { if (run.pending && run.pending.type === 'shop') { run.pending = null; Run.save(); } }

  // ------------------------------------------------------------------ end of run
  function finish(run) {
    var meta = loadMeta();
    var acts = run.victory ? run.act + 1 : run.act;
    var lore = 3 * run.fights + 15 * acts + (run.victory ? 40 : 0) + (run.endless ? 10 * (run.act - 2) : 0) + 5;
    var before = meta.lore;
    meta.lore += lore;
    meta.runs++;
    var best = run.score > meta.bestScore;
    if (best) meta.bestScore = run.score;
    if (run.daily) { var k = String(run.daily); meta.daily[k] = Math.max(num(meta.daily[k], 0), run.score); }
    meta.history.unshift({ at: Date.now(), score: run.score, won: !!run.victory, act: run.act + 1, kit: run.kit, peril: run.peril, daily: run.daily, charms: run.charms.slice() });
    meta.history.length = Math.min(meta.history.length, 12);
    var unlocks = [];
    KITS.forEach(function (k) { if (k.lore && k.lore > before && k.lore <= meta.lore && unlockedKit(k, meta)) unlocks.push('Kit: ' + k.name); });
    CHARMS.forEach(function (c) { if (c.lore && !c.sigil && c.lore > before && c.lore <= meta.lore && unlockedCharm(c, meta)) unlocks.push('Charm: ' + c.name); });
    if (ELS.some(function (el) { var c = CHARM_BY['sigil_' + el]; return c.lore > before && c.lore <= meta.lore; })) unlocks.push('Charms: the five Sigils');
    saveMeta(meta);
    Run.clear();
    var v = run.victoryResult || {};
    return { lore: lore, totalLore: meta.lore, best: best, unlocks: unlocks, acts: acts, won: !!run.victory, endless: !!run.endless,
      perilUnlocked: v.perilUnlocked || null, seal: v.seal == null ? null : v.seal };
  }

  function describeCard(c) {
    if (isTactic(c.id)) {
      var T = TACTICS[c.id];
      return { name: cardName(c), glyph: T.glyph, desc: T.desc, tag: 'Tactic \u00b7 ' + T.cost, cls: 'tactic' + (c.p ? ' up' : ''), card: c };
    }
    var d = KD.TOWERS && KD.TOWERS[c.id];
    var extra = JOBS[c.id] ? [JOBS[c.id]] : [];
    if (c.p) extra.push('Upgraded: launches ' + Math.round((Math.pow(1.12, c.p) - 1) * 100) + '% harder and costs ' + Math.round((1 - Math.pow(0.92, c.p)) * 100) + '% less.');
    if (c.el) extra.push('Arrives attuned to ' + EL_NAMES[c.el] + '.');
    return { name: cardName(c), glyph: null, tower: c.id, desc: ((d && d.desc) || '') + (extra.length ? ' ' + extra.join(' ') : ''), tag: 'Striker \u00b7 ' + ((d && d.cost) || ''), cls: 'striker' + (c.p ? ' up' : '') + (c.el ? ' el-' + c.el : ''), card: c };
  }

  // ------------------------------------------------------------------ save
  var Run = {
    RACK: RACK, KITS: KITS, KIT_BY: KIT_BY, CHARMS: CHARMS, CHARM_BY: CHARM_BY, NODE: NODE, PERIL: PERIL, CURIOS: CURIOS, CURIO_BY: CURIO_BY,
    ARCH_NAMES: ARCH_NAMES, RARITY_NAMES: RARITY_NAMES, ACT_WORLDS: ACT_WORLDS, EL_NAMES: EL_NAMES,
    current: null,
    newRun: function (o) { Run.current = newRun(o); Run.save(); return Run.current; },
    load: function () {
      var s = store(), r = null;
      try { r = s && JSON.parse(s.getItem(SAVE_KEY)); } catch (e) { r = null; }
      if (r && r.v === 1 && Array.isArray(r.acts) && !r.over) { Run.current = r; return r; }
      return null;
    },
    hasSave: function () { return !!(Run.current && !Run.current.over) || !!Run.load(); },
    save: function () {
      var s = store();
      if (!s || !Run.current) return;
      try { s.setItem(SAVE_KEY, JSON.stringify(Run.current)); } catch (e) { /* ignore */ }
    },
    clear: function () { var s = store(); try { if (s) s.removeItem(SAVE_KEY); } catch (e) { /* ignore */ } },
    abandon: function () { var r = Run.current; if (!r) return null; r.over = true; return finish(r); },
    finish: function () { return Run.current ? finish(Run.current) : null; },
    meta: loadMeta, saveMeta: saveMeta, perilScore: perilScore,
    worldInfo: worldInfo, actOf: actOf, nodeOf: nodeOf, reachable: reachable, step: step,
    JOBS: JOBS, fightOpts: fightOpts, setupFight: setupFight, onHit: onHit, modifyHit: modifyHit, onKO: onKO, modifyLeak: modifyLeak, leakDamage: leakDamage, fightEnded: fightEnded, restAmount: restAmount,
    choose: choose, gain: gain, sellCharm: sellCharm, sellValue: sellValue, moveCharm: moveCharm, charms: charms,
    openShop: openShop, buy: buy, reroll: reroll, rerollCost: rerollCost, leaveShop: leaveShop,
    curioChoose: curioChoose, hearth: hearth, interestCap: interestCap,
    unlockedKit: unlockedKit, unlockedCharm: unlockedCharm, unlockText: unlockText, today: today, goEndless: goEndless,
    FEATS: FEATS, SEALS: SEALS, TACTICS: TACTICS, isTactic: isTactic, cardName: cardName, describeCard: describeCard,
    rosterOf: rosterOf, cardBy: cardBy, cardCost: cardCost, selectCard: selectCard, playCard: playCard, drawHand: drawHand,
    upgradeCard: upgradeCard, burnCard: burnCard, shopBurn: shopBurn,
    towerName: towerName,
    describe: function (o) {
      if (!o) return null;
      if (o.kind === 'charm') { var c = CHARM_BY[o.id]; return c ? { name: c.name, glyph: c.glyph, desc: c.desc, tag: RARITY_NAMES[c.rarity] + ' charm', cls: 'r-' + c.rarity + (c.pact ? ' pact' : ''), arch: ARCH_NAMES[c.arch] } : null; }
      if (o.kind === 'blessing') { var b = KD.Boons && KD.Boons.BY_ID[o.id]; return b ? { name: b.name, glyph: b.glyph, desc: typeof b.desc === 'function' ? 'Coins now.' : b.desc + (o.id === 'reckless' ? ' (In a run: lose 6 health now; the launch bonus lasts every fight.)' : ''), tag: b.kind === 'pact' ? 'Pact' : 'Blessing', cls: b.kind === 'pact' ? 'pact' : 'bless' } : null; }
      if (o.kind === 'card') return describeCard(o.card);
      if (o.kind === 'lantern') return { name: 'Lantern oil', glyph: 'lantern', desc: 'Heal 10 health.', tag: 'Supplies', cls: 'supply' };
      return null;
    },
  };

  // ------------------------------------------------------------------ live hooks
  function liveG() { var G = KD.Game && KD.Game.state && KD.Game.state(); return G && G.run && !G.over ? G : null; }
  function afterHit(e, h, res) {
    var G = liveG(), run = Run.current;
    if (!G || !run || !res || res.blocked) return;
    hooks(run, 'after').forEach(function (c) { try { c.after(G, e, h, res); } catch (err) { /* ignore */ } });
  }
  if (KD.on) {
    KD.on('enemyKO', function (d) { var G = liveG(); if (G && d && d.enemy) onKO(G, d.enemy, d.why); });
    KD.on('reaction', function (d) {
      var G = liveG();
      if (!G || !G.runFight) return;
      G.runFight.reactions++;
      if (d && d.enemy) { infoOf(d.enemy).reacted = true; if (Run.current) hooks(Run.current, 'reaction').forEach(function (c) { try { c.reaction(G, d.enemy); } catch (err) { /* ignore */ } }); }
    });
    KD.on('waveStart', function () {
      var G = liveG();
      if (!G || !G.runFight || !Run.current) return;
      hooks(Run.current, 'wave').forEach(function (c) { try { c.wave(G); } catch (err) { /* ignore */ } });
    });
    KD.on('waveEnd', function (d) {
      var G = KD.Game && KD.Game.state && KD.Game.state();
      if (!G || !G.run || !G.runFight) return;
      G.runFight.freeUsed = false; G.runFight.blueprintUsed = false;
      if (G.deck && !G.over) drawHand(G);
      if (d && d.rush) {
        G.runFight.rushes++;
        if (Run.current) hooks(Run.current, 'rush').forEach(function (c) { try { c.rush(G, d); } catch (err) { /* ignore */ } });
      }
    });
    KD.on('towerPlaced', function (d) {
      var G = liveG();
      var run = Run.current;
      if (!G || !run || !d || !d.tower) return;
      var t = d.tower, card = G.playingCard, n = card ? card.p || 0 : 0;
      t.data = t.data || {};
      if (card) t.data.card = card.u;
      if (G.runMods.blueprint && !G.runFight.blueprintUsed) { G.runFight.blueprintUsed = true; n++; say(G, 'BLUEPRINT', t.x, t.y - 30); }
      if (n) { t.mult.kb *= Math.pow(1.12, n); t.mult.baseKb *= Math.pow(1.12, n); t.data.plus = n; }
      if (G.runMods && G.runMods.rangedReach && towerTags(t.type).indexOf('ranged') >= 0) t.mult.range *= G.runMods.rangedReach;
      if (card && card.el && t.type !== 'coach') t.data.elem = { el: card.el, tier: 1 };
      var sig = run.charms.filter(function (id) { return /^sigil_/.test(id); })[0];
      if (sig && !t.data.elem) t.data.elem = { el: CHARM_BY[sig].sigil, tier: 1 };
    });
    KD.on('towerSold', function (d) {
      var G = liveG();
      if (!G || !G.deck || !d || !d.tower || !d.tower.data) return;
      var u = d.tower.data.card;
      if (u && G.deck.field[u]) { delete G.deck.field[u]; G.deck.discard.push(u); }
    });
  }

  KD.Run = Run;
})(typeof window !== 'undefined' ? window : globalThis);

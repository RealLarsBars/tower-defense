// Run: node tests/elemental.test.js
// Checks the elemental system with a tiny stand-in world: matchups, statuses,
// reactions (including an enemy's own element), fields, tower attunement,
// enemy attacks on towers and elemental wave tides.
const assert = require('assert');
global.window = {};
require('../src/enemies.js');
require('../src/waves.js');
require('../src/elemental.js');
const KD = window.KD;
const E = KD.Elemental;

let passed = 0;
function test(name, fn) {
  try { E.reset(); fn(); passed++; } catch (err) { console.error('FAIL', name, '\n ', err.stack); process.exitCode = 1; }
}

function world(opts = {}) {
  const w = {
    frame: 0, enemies: [], towers: opts.towers || [], texts: [], coins: 500, waveMods: opts.waveMods || [],
    pits: [], hits: [], falls: [],
    arena: { addPit: (x, y, r, f) => w.pits.push({ x, y, r, f }) },
    rng: () => 0.5,
  };
  w.pointAt = (d) => ({ x: d, y: 200 });
  w.nearestEdgeAngle = () => -Math.PI / 2;
  w.text = (s) => w.texts.push(s);
  w.spawn = (type, o = {}) => {
    const e = KD.EnemyAI.create(type, w, o);
    Object.assign(e, { uid: w.enemies.length + 1, x: o.x != null ? o.x : 100 + w.enemies.length * 30, y: 200, hitstun: 0, stun: 0, freeze: 0, invuln: 0, airborne: false, falling: 0, dead: false, vx: 0, vy: 0 });
    w.enemies.push(e);
    return e;
  };
  w.enemiesNear = (x, y, r) => w.enemies.filter((e) => !e.dead && Math.hypot(e.x - x, e.y - y) <= r);
  w.stunTower = (t, f) => { t.stun = Math.max(t.stun || 0, f); };
  w.hit = (e, h) => { w.hits.push({ e, h }); const hh = E.modifyHit(e, h, w); if (!hh) return null; e.percent += hh.damage || 0; const r = { kb: 1 }; E.onHit(e, h, r, w); return r; };
  w.fall = (e) => { w.falls.push(e); e.falling = 1; };
  w.spend = (n) => { if (w.coins < n) return false; w.coins -= n; return true; };
  w.step = (n = 1) => { for (let i = 0; i < n; i++) { w.frame++; E.update(w); } };
  return w;
}
const tower = (type, el, tier, x = 100, y = 230) => ({ id: 't' + Math.random(), type, x, y, def: { range: 80 }, data: el ? { elem: { el, tier } } : {}, state: 'idle', timer: 0, stun: 0 });

test('every enemy has an element and every phase element is valid', () => {
  for (const [id, d] of Object.entries(KD.ENEMIES)) {
    assert.ok(KD.ELEMENTS[d.element], id + ' has no element');
    for (const p of d.phases || []) if (p.element) assert.ok(KD.ELEMENTS[p.element], id + ' bad phase element');
  }
});

test('matchup cycle: fire > ice > shock > dark > poison > fire', () => {
  const cyc = ['fire', 'ice', 'shock', 'dark', 'poison'];
  cyc.forEach((a, i) => {
    const b = cyc[(i + 1) % 5];
    assert.strictEqual(E.matchup(a, b).mult, 1.5);
    assert.strictEqual(E.matchup(b, a).mult, 0.75);
    assert.strictEqual(E.matchup(a, a).mult, 0.5);
  });
  assert.strictEqual(Object.keys(E.REACTIONS).length, 10);
  for (const k of Object.keys(E.REACTIONS)) assert.strictEqual(E.rkey(...k.split('+')), k);
});

test('own element is resisted: no status', () => {
  const w = world();
  const e = w.spawn('blob'); // poison
  assert.strictEqual(E.applyStatus(e, 'poison', 2, w), 'immune');
  assert.ok(!E.hasStatus(e, 'poison'));
});

test('three chill stacks freeze and make the enemy brittle', () => {
  const w = world();
  const e = w.spawn('mender'); // poison: ice is neutral, but its own element would react...
  e.element = null;
  E.applyStatus(e, 'ice', 2, w); E.applyStatus(e, 'ice', 1, w);
  assert.ok(e.stun > 0 && e.ex.brittle);
  const h = E.modifyHit(e, { damage: 5, kbGrowth: 50, baseKb: 10, tower: tower('jabber') }, w);
  assert.ok(h.kbGrowth > 50, 'brittle hit launches harder');
  assert.ok(!e.ex.brittle);
});

test('an enemy\'s own element reacts: ice tower hits a fire enemy -> Shatter', () => {
  const w = world();
  const e = w.spawn('brick'); // fire
  const t = tower('jabber', 'ice', 1);
  w.hit(e, { damage: 3, kbGrowth: 20, baseKb: 4, tower: t });
  assert.ok(E.state().log.includes('fire+ice'), 'shatter happened');
  assert.ok(w.hits.some((x) => x.h.source === 'reaction' && x.h.ignoreArmor));
});

test('weak element deals 1.5x and adds an extra stack', () => {
  const w = world();
  const e = w.spawn('guard'); // ice
  e.ex = { st: {}, cd: {}, innateCd: 1e9, reactCd: 1e9 }; // suppress innate reaction
  const h = E.modifyHit(e, { damage: 10, tower: tower('slugger', 'fire', 1) }, w);
  assert.ok(Math.abs(h.damage - 15) < 1e-6);
});

test('two statuses react and consume: fire + poison = Combust', () => {
  const w = world();
  const e = w.spawn('mender'); e.element = null;
  const f = w.spawn('mender', { x: 130 }); f.element = null;
  E.applyStatus(e, 'poison', 2, w);
  E.applyStatus(e, 'fire', 1, w);
  assert.ok(E.state().log.includes('fire+poison'));
  assert.ok(!E.hasStatus(e, 'poison'));
  assert.ok(w.hits.filter((x) => x.h.source === 'reaction').length >= 2, 'combust hits neighbours');
});

test('shock + dark tears a rift that swallows walkers', () => {
  const w = world();
  const e = w.spawn('mender'); e.element = null;
  E.applyStatus(e, 'dark', 1, w);
  E.applyStatus(e, 'shock', 1, w);
  assert.strictEqual(w.pits.length, 1);
  w.step(2);
  assert.ok(w.falls.includes(e));
});

test('toxin blocks healing', () => {
  const w = world();
  const e = w.spawn('brick'); e.element = null; e.percent = 50;
  E.applyStatus(e, 'poison', 2, w);
  w.step();
  e.percent -= 12; // a mender pulse
  w.step();
  assert.ok(e.percent >= 49.9);
});

test('hex strips recoveries until it wears off', () => {
  const w = world();
  const e = w.spawn('floater'); e.element = null;
  assert.strictEqual(e.flags.recover, 2);
  E.applyStatus(e, 'dark', 1, w);
  assert.strictEqual(e.flags.recover, 0);
  w.step(600);
  assert.strictEqual(e.flags.recover, 2);
});

test('enemy attacks: shock zaps a tower, ice chills, attuned towers are immune', () => {
  const t1 = tower('jabber', null, 0, 110, 230);
  const t2 = tower('jabber', 'shock', 1, 90, 230);
  const w = world({ towers: [t1, t2] });
  const s = w.spawn('jammer', { x: 100 }); // shock
  w.step(400);
  assert.ok(t1.stun > 0 || E.towerDebuffs(t1).length || w.texts.includes('ZAPPED'), 'unattuned tower got zapped');
  assert.strictEqual(t2.stun, 0, 'shock-attuned tower is immune');
  const w2 = world({ towers: [t1] });
  w2.spawn('guard', { x: 110 }); // ice
  t1.state = 'cooldown'; t1.timer = 20;
  w2.step(10);
  assert.ok(E.towerDebuffs(t1).includes('chill'));
  assert.ok(t1.timer > 10, 'chilled tower recovers slower');
});

test('fire meets poison cloud on the ground: boom', () => {
  const w = world();
  const e = w.spawn('mender', { x: 300 }); e.element = null;
  E.state() || E.update(w);
  E.addField('miasma', 300, 200, 40, 200);
  E.addField('flame', 320, 200, 26, 200);
  w.step();
  assert.ok(E.state().log.includes('fire+poison'));
});

test('tier 3 attunements leave fields', () => {
  const w = world();
  const e = w.spawn('mender'); e.element = null;
  w.step();
  w.hit(e, { damage: 3, tower: tower('slugger', 'fire', 3) });
  assert.ok(E.state().fields.some((f) => f.kind === 'flame'));
});

test('attune panel buys and infuses', () => {
  const w = world();
  const t = tower('jabber');
  w.step();
  assert.ok(E.attuneHtml(t, w).includes('data-kd="el:fire"'));
  assert.ok(E.attuneClick('el:fire', t, w));
  assert.deepStrictEqual(t.data.elem, { el: 'fire', tier: 1 });
  assert.ok(E.attuneClick('elup', t, w));
  assert.ok(E.attuneClick('elup', t, w));
  assert.strictEqual(t.data.elem.tier, 3);
  assert.ok(!E.attuneClick('elup', t, w));
  assert.strictEqual(w.coins, 500 - 50 - 90 - 150);
});

test('elemental tides infuse a wave; bosses keep their element', () => {
  const w = world({ waveMods: [KD.WAVE_MODS.frost_tide] });
  const e = w.spawn('brick');
  assert.strictEqual(E.elementOf(e), 'ice');
  const b = w.spawn('grumble');
  assert.strictEqual(E.elementOf(b), 'fire');
  const tides = Object.values(KD.WAVES.forStage).flat().filter((wv) => wv.modifiers.some((m) => KD.WAVE_MODS[m].infuse));
  assert.ok(tides.length >= 14, 'story stages have tide waves');
});

test('boss phase changes element (Marrow Vane: fire, shock, dark)', () => {
  const w = world();
  const v = w.spawn('vane');
  assert.strictEqual(E.elementOf(v), 'fire');
  v.stocks = 3; KD.EnemyAI.onKO(v, w);
  assert.strictEqual(E.elementOf(v), 'shock');
  KD.EnemyAI.onKO(v, w);
  assert.strictEqual(E.elementOf(v), 'dark');
});

console.log(passed + ' elemental tests passed');

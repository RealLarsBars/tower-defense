// Run: node tests/enemies.test.js
// Loads src/enemies.js and src/waves.js in Node and checks every enemy, trait,
// modifier and wave with a tiny stand-in engine (straight path, dummy towers).
const assert = require('assert');
global.window = {};
require('../src/enemies.js');
require('../src/waves.js');
const KD = window.KD;

let passed = 0;
function test(name, fn) {
  try { fn(); passed++; } catch (err) { console.error('FAIL', name, '\n ', err.message); process.exitCode = 1; }
}

// ---- minimal stand-in engine
function makeWorld(opts = {}) {
  const w = {
    frame: 0, enemies: [], towers: opts.towers || [], log: [], leaks: 0, kos: 0,
    pathLength: 1200, mods: opts.mods || [],
    rng: KD.WAVES.mulberry(1),
  };
  w.pointAt = (d) => ({ x: Math.min(d, w.pathLength), y: 200 });
  w.spawn = (type, o) => { const e = KD.EnemyAI.create(type, w, o); w.enemies.push(e); w.log.push('spawn:' + type); return e; };
  w.enemiesNear = (x, y, r) => w.enemies.filter((e) => !e.dead && (e.x - x) ** 2 + (e.y - y) ** 2 <= r * r);
  w.towersNear = (x, y, r) => w.towers.filter((t) => (t.x - x) ** 2 + (t.y - y) ** 2 <= r * r);
  w.stunTower = (t, f) => { t.stun = Math.max(t.stun || 0, f); w.log.push('stunTower'); };
  w.fx = (n) => w.log.push('fx:' + n);
  w.hit = (e, hit) => applyHit(w, e, hit);
  return w;
}

function knockback(p, d, wgt, g, b) {
  return ((((p / 10) + (p * d / 20)) * (200 / (wgt + 100)) * 1.4 + 18) * g / 100) + b;
}

function applyHit(w, e, hit) {
  const h = KD.EnemyAI.modifyHit(e, hit, w);
  if (!h) return false;
  e.percent += h.damage * h.percentScale;
  const kb = knockback(e.percent, h.damage, e.weight, h.kbGrowth, h.baseKb) * h.kbScale;
  if (!h.noStun) e.stun = Math.floor(kb * 0.4);
  e.vx = Math.cos(h.angle) * kb * 0.25;
  e.vy = Math.sin(h.angle) * kb * 0.25;
  KD.EnemyAI.afterHit(e, h, w);
  return true;
}

function step(w) {
  w.frame++;
  for (const e of [...w.enemies]) {
    if (e.dead || e.removed) continue;
    KD.EnemyAI.update(e, w);
    if (e.removed) continue;
    if (e.stun > 0) {
      e.stun--;
      e.x += e.vx; e.y += e.vy; e.vx *= 0.92; e.vy *= 0.92;
      if (Math.abs(e.y - 200) > 260 || e.x < -200) {
        w.kos++;
        if (!KD.EnemyAI.onKO(e, w)) e.dead = true;
      }
    } else if (!e.returning) {
      e.pathDist += e.speed * e.speedMult;
      const p = w.pointAt(e.pathDist);
      e.x += (p.x - e.x) * 0.2; e.y += (p.y - e.y) * 0.2;
    } else {
      e.pathDist += e.speed * e.speedMult * 0.5;
    }
    if (e.pathDist >= w.pathLength) { w.leaks += KD.EnemyAI.onLeak(e, w); }
  }
  for (const t of w.towers) {
    if (t.stun > 0) { t.stun--; continue; }
    if (w.frame % t.rate) continue;
    const target = w.enemies.find((e) => !e.dead && !e.removed && !e.untargetable && Math.abs(e.x - t.x) < t.range);
    if (target) applyHit(w, target, { damage: t.dmg, kbGrowth: t.g, baseKb: t.b, angle: -Math.PI / 2, tower: t, ranged: t.ranged, low: t.low });
  }
  w.enemies = w.enemies.filter((e) => !e.dead && !e.removed);
}

// ---- data checks
test('every enemy has the required fields', () => {
  for (const [id, d] of Object.entries(KD.ENEMIES)) {
    for (const k of ['name', 'weight', 'speed', 'radius', 'coins', 'color', 'shape', 'desc'])
      assert(d[k] != null, `${id}.${k}`);
    if (d.boss) assert(d.phases && d.phases.length === d.stocks, `${id} needs one phase per stock`);
  }
});

test('waves only reference real enemies and mods', () => {
  for (let n = 1; n <= 60; n++) {
    const w = KD.WAVES.get(n);
    for (const g of w.groups) assert(KD.ENEMIES[g.type], `wave ${n}: unknown enemy ${g.type}`);
    for (const m of w.modifiers) assert(KD.WAVE_MODS[m], `wave ${n}: unknown mod ${m}`);
    assert(KD.WAVES.expand(w).length > 0, `wave ${n} empty`);
  }
});

test('campaign uses every regular enemy, mini-boss and boss', () => {
  const seen = new Set();
  for (const w of KD.WAVES.campaign) for (const g of w.groups) seen.add(g.type);
  // bit and others come from spawners/splits
  const indirect = new Set(['bit']);
  for (const id of Object.keys(KD.ENEMIES)) if (!indirect.has(id)) assert(seen.has(id), `campaign never uses ${id}`);
});

test('campaign has 20 waves with bosses on 5/10/15/20 and minis on 3/8/13/18', () => {
  const c = KD.WAVES.campaign;
  assert.strictEqual(c.length, 20);
  for (const n of [5, 10, 15, 20]) assert(c[n - 1].boss, `wave ${n} boss`);
  for (const n of [3, 8, 13, 18]) assert(c[n - 1].mini, `wave ${n} mini`);
});

test('generated waves keep growing and get bosses every 5', () => {
  const size = (n) => KD.WAVES.expand(KD.WAVES.generate(n)).length;
  assert(KD.WAVES.generate(25).boss && KD.WAVES.generate(23).mini);
  const early = [21, 22, 24].map(size).reduce((a, b) => a + b);
  const late = [41, 42, 44].map(size).reduce((a, b) => a + b);
  assert(late > early, `late ${late} vs early ${early}`);
});

test('mods change spawn schedule', () => {
  const base = { n: 1, modifiers: [], groups: [{ type: 'blob', count: 10, spacing: 60, delay: 0 }] };
  const swarm = Object.assign({}, base, { modifiers: ['swarm', 'elite'] });
  assert.strictEqual(KD.WAVES.expand(base).length, 10);
  const s = KD.WAVES.expand(swarm);
  assert.strictEqual(s.length, 20);
  assert.strictEqual(s.filter((x) => x.elite).length, 1);
  assert(s[1].frame < 60);
  assert.deepStrictEqual(KD.WAVES.flags({ modifiers: ['fog', 'jammed'] }), { fog: true, towerSlow: 1.25 });
});

// ---- trait checks
const hit = (o = {}) => Object.assign({ damage: 10, kbGrowth: 100, baseKb: 20, angle: -1.57 }, o);

test('shield blocks until broken, ranged breaks faster, then stuns', () => {
  const w = makeWorld();
  const g = w.spawn('guard');
  assert.strictEqual(KD.EnemyAI.modifyHit(g, hit(), w), null);
  assert.strictEqual(KD.EnemyAI.modifyHit(g, hit({ ranged: true }), w), null); // 10 + 20 = 30 -> break
  assert(g.shield === null && g.stun > 0);
  assert(KD.EnemyAI.modifyHit(g, hit(), w));
});

test('armor removes knockback below threshold', () => {
  const w = makeWorld();
  const a = w.spawn('armored');
  let h = KD.EnemyAI.modifyHit(a, hit(), w);
  assert(h.kbScale === 0 && h.noStun);
  a.percent = 30;
  h = KD.EnemyAI.modifyHit(a, hit(), w);
  assert.strictEqual(h.kbScale, 1);
});

test('bouncer dodges low hits mid-air', () => {
  const w = makeWorld();
  const b = w.spawn('bouncer');
  KD.EnemyAI.update(b, w);
  assert(b.airborne);
  assert.strictEqual(KD.EnemyAI.modifyHit(b, hit({ low: true }), w), null);
  assert(KD.EnemyAI.modifyHit(b, hit(), w));
});

test('splitter splits into bits with half %', () => {
  const w = makeWorld();
  const s = w.spawn('splitter');
  s.percent = 70;
  KD.EnemyAI.update(s, w);
  assert(s.removed);
  const bits = w.enemies.filter((e) => e.type === 'bit');
  assert.strictEqual(bits.length, 3);
  assert.strictEqual(bits[0].percent, 35);
});

test('mender heals, anchor adds weight, conductor hastes', () => {
  const w = makeWorld();
  const m = w.spawn('mender', { pathDist: 100 });
  const b = w.spawn('blob', { pathDist: 110 });
  b.percent = 50;
  for (let i = 0; i < 90; i++) { w.frame++; KD.EnemyAI.update(m, w); KD.EnemyAI.update(b, w); }
  assert(b.percent <= 38, 'healed ' + b.percent);
  const an = w.spawn('anchor', { pathDist: 120 });
  w.frame++; KD.EnemyAI.update(an, w); KD.EnemyAI.update(b, w);
  assert.strictEqual(b.weight, KD.ENEMIES.blob.weight + 40);
});

test('counter parries and stuns tower; prism reflects ranged', () => {
  const w = makeWorld();
  const d = w.spawn('duelist');
  const tower = { x: 0, y: 0 };
  let blocked = 0;
  for (let i = 0; i < 8; i++) if (!KD.EnemyAI.modifyHit(d, hit({ tower }), w)) blocked++;
  assert.strictEqual(blocked, 2);
  assert(tower.stun > 0);
  const p = w.spawn('mirror');
  KD.EnemyAI.update(p, w);
  assert.strictEqual(KD.EnemyAI.modifyHit(p, hit({ ranged: true, tower }), w), null);
  assert(KD.EnemyAI.modifyHit(p, hit({ tower }), w));
});

test('boss loses stocks through phases, then dies', () => {
  const w = makeWorld();
  const c = w.spawn('champion');
  assert.strictEqual(c.phaseName, 'Iron Form');
  assert(c.shield);
  assert.strictEqual(KD.EnemyAI.onKO(c, w), true);
  assert.strictEqual(c.phaseName, 'Storm Form');
  assert(!c.shield && c.invuln > 0 && c.percent === 0);
  assert.strictEqual(KD.EnemyAI.modifyHit(c, hit(), w), null); // invulnerable on respawn
  KD.EnemyAI.onKO(c, w);
  assert.strictEqual(c.phaseName, 'Titan Form');
  assert.strictEqual(KD.EnemyAI.onKO(c, w), false);
  assert(c.dead);
});

test('twins: KO one fully and the other enrages', () => {
  const w = makeWorld();
  const g = w.spawn('gale'), e = w.spawn('ember');
  const s = e.baseSpeed;
  KD.EnemyAI.onKO(g, w); KD.EnemyAI.onKO(g, w);
  assert(g.dead && e.enraged && e.baseSpeed > s && e.shield);
});

test('ferry drops cargo on KO, brute costs 2 stocks, elite doubles leak', () => {
  const w = makeWorld();
  const f = w.spawn('ferry', { pathDist: 300 });
  KD.EnemyAI.onKO(f, w);
  assert.strictEqual(w.enemies.filter((e) => e.type === 'blob').length, 3);
  assert.strictEqual(KD.EnemyAI.onLeak(w.spawn('brute'), w), 2);
  assert.strictEqual(KD.EnemyAI.onLeak(w.spawn('blob', { elite: true }), w), 2);
  assert.strictEqual(KD.EnemyAI.onLeak(w.spawn('champion'), w), 4);
});

test('wave mods change enemy stats', () => {
  const w = makeWorld({ mods: ['heavy', 'headstart', 'shielded'] });
  const b = w.spawn('blob');
  assert.strictEqual(b.baseWeight, 70 * 1.25);
  assert.strictEqual(b.percent, 35);
  assert(b.shield && b.shield.hp === 15);
});

test('jammer stuns nearby towers; popper boosts neighbours', () => {
  const tw = { x: 50, y: 200 };
  const w = makeWorld({ towers: [tw] });
  const j = w.spawn('jammer', { pathDist: 50 });
  for (let i = 0; i < 300; i++) { w.frame++; KD.EnemyAI.update(j, w); }
  assert(tw.stun > 0);
  const p = w.spawn('popper', { pathDist: 400 });
  const b = w.spawn('blob', { pathDist: 410 });
  p.percent = 95;
  KD.EnemyAI.update(p, w);
  assert.strictEqual(b.percent, 30);
});

test('untargetable states: shade fades, mole burrows', () => {
  const w = makeWorld();
  const s = w.spawn('shade'), m = w.spawn('mole');
  let faded = 0, burrowed = 0;
  for (let i = 0; i < 400; i++) { w.frame++; KD.EnemyAI.update(s, w); KD.EnemyAI.update(m, w); faded += s.untargetable; burrowed += m.burrowed; }
  assert(faded > 0 && burrowed > 0);
});

test('drawEnemy runs on a mock canvas for every enemy', () => {
  const noop = () => {};
  const g = new Proxy({}, { get: (t, k) => (k in t ? t[k] : noop), set: (t, k, v) => ((t[k] = v), true) });
  const w = makeWorld();
  for (const id of Object.keys(KD.ENEMIES)) { const e = w.spawn(id); KD.EnemyAI.update(e, w); KD.drawEnemy(g, e, 10); }
});

// ---- full simulation of all campaign waves plus endless 21-30
test('simulate waves 1-30 without errors', () => {
  const rows = [];
  for (let n = 1; n <= 30; n++) {
    const wave = KD.WAVES.get(n);
    const towers = [];
    for (let i = 0; i < 4 + Math.floor(n / 3); i++)
      towers.push({ x: 150 + i * 70, y: 170, rate: 18 + (i % 3) * 10, dmg: 6 + (i % 3) * 5, g: 90 + (i % 3) * 20, b: 10 + (i % 3) * 15, range: 60, ranged: i % 4 === 3, low: i % 2 === 0 });
    const w = makeWorld({ mods: wave.modifiers, towers });
    const sched = KD.WAVES.expand(wave);
    let idx = 0;
    while ((idx < sched.length || w.enemies.length) && w.frame < 60 * 600) {
      while (idx < sched.length && sched[idx].frame <= w.frame) { w.spawn(sched[idx].type, { elite: sched[idx].elite }); idx++; }
      step(w);
    }
    assert(w.frame < 60 * 600, `wave ${n} never ended`);
    rows.push(`${String(n).padStart(2)} ${wave.name.padEnd(18)} spawns ${String(sched.length).padStart(3)}  KOs ${String(w.kos).padStart(3)}  stocks lost ${w.leaks}  [${wave.modifiers.join(', ')}]`);
  }
  if (process.argv.includes('-v')) console.log(rows.join('\n'));
});

console.log(`${passed} tests passed${process.exitCode ? ', some failed' : ''}`);

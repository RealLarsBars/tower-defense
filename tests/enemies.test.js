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
  w.spawn = (type, o) => {
    o = o || {};
    const e = KD.EnemyAI.create(type, w, o);
    if (o.percent != null) e.percent = o.percent;
    Object.assign(e, { hitstun: 0, stun: 0, freeze: 0, invuln: 0, airborne: false, falling: 0, dead: false, uid: w.enemies.length + 1 });
    w.enemies.push(e); w.log.push('spawn:' + type); return e;
  };
  w.text = () => {};
  w.bossPhase = (n) => w.log.push('phase:' + n);
  w.enemiesNear = (x, y, r) => w.enemies.filter((e) => !e.dead && (e.x - x) ** 2 + (e.y - y) ** 2 <= r * r);
  w.stunTower = (t, f) => { t.stun = Math.max(t.stun || 0, f); w.log.push('stunTower'); };
  w.fx = (n) => w.log.push('fx:' + n);
  w.hit = (e, hit) => applyHit(w, e, hit);
  return w;
}

function knockback(p, d, wgt, g, b) {
  return ((((p / 10) + (p * d / 20)) * (200 / (wgt + 100)) * 1.4 + 18) * g / 100) + b;
}

// Same order as src/engine/game.js applyHit: airborne whiff, modifyHit,
// shield soak, % added, knockback, armor/noKb, launch.
function applyHit(w, e, hit) {
  if (e.dead || e.invuln > 0) return false;
  if (e.airborne && hit.tower && hit.tower.def && hit.tower.def.ground && !hit.ranged && !hit.spike) return false;
  const h = KD.EnemyAI.modifyHit(e, hit, w);
  if (!h) return false;
  if (e.shield && e.shield.hp > 0 && !h.ignoreShield) {
    e.shield.hp -= h.damage * (h.shieldMult || 1);
    if (e.shield.hp <= 0) { e.shield.hp = 0; e.stun = Math.max(e.stun, e.shield.breakStun || 150); if (!e.shield.regen) e.shield = null; }
    return 'blocked';
  }
  e.percent += h.damage;
  if (h.noKb) return 'armored';
  const kb = knockback(e.percent, h.damage, e.weight, h.kbGrowth, h.baseKb);
  e.hitstun = Math.floor(kb * 0.4);
  e.airborne = true;
  e.vx = Math.cos(h.angle) * kb * 0.12;
  e.vy = Math.sin(h.angle) * kb * 0.12;
  return true;
}

function step(w) {
  w.frame++;
  for (const e of [...w.enemies]) {
    if (e.dead) continue;
    KD.EnemyAI.update(e, w);
    if (e.dead) continue;
    if (e.invuln > 0) e.invuln--;
    if (e.hitstun > 0) {
      e.hitstun--;
      e.airborne = e.hitstun > 0;
      e.x += e.vx; e.y += e.vy; e.vx *= 0.94; e.vy *= 0.94;
      if (Math.abs(e.y - 200) > 60 || e.x < -100) {
        if (e.flags.recover > 0 && Math.abs(e.y - 200) < 90) { e.flags.recover--; e.y = 200; e.hitstun = 0; continue; }
        w.kos++;
        e.dead = true;
        if (KD.EnemyAI.onKO(e, w)) { e.dead = false; e.percent = 0; e.hitstun = 0; e.invuln = 60; e.y = 200; }
      }
      continue;
    }
    if (e.stun > 0) { e.stun--; continue; }
    e.pathDist += e.speed;
    const p = w.pointAt(e.pathDist);
    e.x = p.x; e.y = p.y;
    if (e.pathDist >= w.pathLength) { e.dead = true; w.leaks += KD.EnemyAI.onLeak(e, w); }
  }
  for (const t of w.towers) {
    if (t.stun > 0) { t.stun--; continue; }
    if (w.frame % t.rate) continue;
    const target = w.enemies.find((e) => !e.dead && e.invuln <= 0 && !(e.airborne && t.def.ground && !t.ranged) && Math.abs(e.x - t.x) < t.range);
    if (target) applyHit(w, target, { damage: t.dmg, kbGrowth: t.g, baseKb: t.b, angle: -Math.PI / 2, tower: t, ranged: t.ranged });
  }
  w.enemies = w.enemies.filter((e) => !e.dead);
}

// ---- data checks
test('every enemy has the required fields', () => {
  for (const [id, d] of Object.entries(KD.ENEMIES)) {
    for (const k of ['name', 'weight', 'speed', 'radius', 'coins', 'color', 'desc'])
      assert(d[k] != null, `${id}.${k}`);
    if (d.boss) assert(d.phases && d.phases.length === d.stocks, `${id} needs one phase per stock`);
  }
});

test('waves only reference real enemies and mods', () => {
  const all = [];
  for (let n = 1; n <= 60; n++) all.push(KD.WAVES.get(n));
  for (const id in KD.WAVES.forStage) all.push(...KD.WAVES.forStage[id]);
  for (const w of all) {
    const n = w.id || w.n;
    for (const g of w.groups) assert(KD.ENEMIES[g.type], `wave ${n}: unknown enemy ${g.type}`);
    for (const m of w.modifiers) assert(KD.WAVE_MODS[m], `wave ${n}: unknown mod ${m}`);
    assert(KD.WAVES.expand(w).length > 0, `wave ${n} empty`);
  }
});

test('story stages use every enemy, mini-boss and boss', () => {
  const seen = new Set();
  for (const id in KD.WAVES.forStage) for (const w of KD.WAVES.forStage[id]) for (const g of w.groups) seen.add(g.type);
  for (const id of Object.keys(KD.ENEMIES)) assert(seen.has(id), `stages never use ${id}`);
  for (const [id, n, boss] of KD.WAVES.STAGES) {
    const ws = KD.WAVES.forStage[id];
    assert.strictEqual(ws.length, n, id + ' wave count');
    if (boss) assert(ws[n - 1].groups.some((g) => g.type === boss), id + ' boss on last wave');
    else assert(!ws.some((w) => w.boss), id + ' has no boss');
  }
});

test('counterWave swaps in counters but keeps bosses', () => {
  const w = KD.WAVES.forStage['8-3'][9];
  const c = KD.WAVES.counterWave(w, 'zapper');
  assert(c.groups.some((g) => g.type === 'vane'));
  assert(c.groups.some((g) => KD.WAVES.COUNTERS.zapper.includes(g.type)));
});

test('campaign has 20 waves with bosses on 5/10/15/20 and minis on 4/8/13/18', () => {
  const c = KD.WAVES.campaign;
  assert.strictEqual(c.length, 20);
  for (const n of [5, 10, 15, 20]) assert(c[n - 1].boss, `wave ${n} boss`);
  // act 1's mini-boss sits on wave 4 so new players get a softer wave 3
  for (const n of [4, 8, 13, 18]) assert(c[n - 1].mini, `wave ${n} mini`);
});

test('generated waves keep growing and get bosses every 5', () => {
  const size = (n) => KD.WAVES.expand(KD.WAVES.generate(n)).length;
  assert(KD.WAVES.generate(25).boss && KD.WAVES.generate(23).mini);
  const early = [21, 22, 24].map(size).reduce((a, b) => a + b);
  const late = [41, 42, 44].map(size).reduce((a, b) => a + b);
  assert(late > early, `late ${late} vs early ${early}`);
});

test('mods are baked into the spawn data', () => {
  const base = { n: 1, modifiers: [], groups: [{ type: 'blob', count: 10, spacing: 60, delay: 0 }, { type: 'grumble', count: 1, spacing: 0, delay: 100 }] };
  const swarm = Object.assign({}, base, { modifiers: ['swarm', 'elite'] });
  assert.strictEqual(KD.WAVES.bake(swarm).groups.filter((g) => g.type === 'grumble')[0].count, 1);
  assert(KD.WAVES.bake(swarm).groups.some((g) => g.elite === true && g.count === 1));
  assert.strictEqual(KD.WAVES.expand(base).length, 11);
  const s = KD.WAVES.expand(swarm).filter((x) => x.type === 'blob');
  assert.strictEqual(s.length, 20);
  assert.strictEqual(s.filter((x) => x.elite).length, 1);
  assert(s[1].frame < 60);
  assert.deepStrictEqual(KD.WAVES.flags({ modifiers: ['fog', 'jammed'] }), { fog: true, towerSlow: 1.25 });
});

// ---- trait checks
const hit = (o = {}) => Object.assign({ damage: 10, kbGrowth: 100, baseKb: 20, angle: -1.57 }, o);

test('shield (engine format) breaks twice as fast to ranged hits, then stuns', () => {
  const w = makeWorld();
  const g = w.spawn('guard');
  assert.deepStrictEqual([g.shield.hp, g.shield.breakStun], [30, 110]);
  assert.strictEqual(applyHit(w, g, hit()), 'blocked');
  assert.strictEqual(applyHit(w, g, hit({ ranged: true })), 'blocked'); // 10 + 20 = 30 -> break
  assert(g.shield === null && g.stun > 0);
  assert.strictEqual(applyHit(w, g, hit()), true);
});

test('regrowing shields come back', () => {
  const w = makeWorld();
  const g = w.spawn('ironclad');
  g.shield.hp = 0;
  for (let i = 0; i < 905; i++) { w.frame++; KD.EnemyAI.update(g, w); }
  assert.strictEqual(g.shield.hp, g.shield.max);
});

test('armor removes knockback below threshold', () => {
  const w = makeWorld();
  const a = w.spawn('armored');
  let h = KD.EnemyAI.modifyHit(a, hit(), w);
  assert(h.noKb);
  a.percent = 30;
  h = KD.EnemyAI.modifyHit(a, hit(), w);
  assert(!h.noKb);
});

test('bouncer is airborne mid-hop so ground strikers whiff', () => {
  const w = makeWorld();
  const b = w.spawn('bouncer');
  KD.EnemyAI.update(b, w);
  assert(b.airborne);
  assert.strictEqual(applyHit(w, b, hit({ tower: { def: { ground: true } } })), false);
  assert(applyHit(w, b, hit({ ranged: true })));
});

test('sifter hovers until spiked', () => {
  const w = makeWorld();
  const s = w.spawn('sifter');
  KD.EnemyAI.update(s, w);
  assert(s.airborne && s.hovering);
  KD.EnemyAI.modifyHit(s, hit({ spike: true }), w);
  KD.EnemyAI.update(s, w);
  assert(!s.airborne);
});

test('splitter splits into bits with half %', () => {
  const w = makeWorld();
  const s = w.spawn('splitter');
  s.percent = 70;
  KD.EnemyAI.update(s, w);
  assert(s.dead);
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
  assert(b.percent <= 42, 'healed ' + b.percent);
  const an = w.spawn('anchor', { pathDist: 120 });
  w.frame++; KD.EnemyAI.update(an, w); KD.EnemyAI.update(b, w);
  assert.strictEqual(b.weight, KD.ENEMIES.blob.weight + 40);
  const c = w.spawn('conductor');
  KD.EnemyAI.onKO(c, w);
  w.frame++; KD.EnemyAI.update(c, w); KD.EnemyAI.update(b, w);
  assert(b.speed > KD.ENEMIES.blob.speed * 1.3);
});

test('counter parries and stuns tower; prism reflects ranged', () => {
  const w = makeWorld();
  const d = w.spawn('duelist');
  const tower = { x: 0, y: 0 };
  let blocked = 0;
  for (let i = 0; i < 8; i++) if (!KD.EnemyAI.modifyHit(d, hit({ tower }), w)) blocked++;
  assert(w.log.includes('stunTower'));
  assert.strictEqual(blocked, 2);
  assert(tower.stun > 0);
  const p = w.spawn('mirror');
  KD.EnemyAI.update(p, w);
  assert.strictEqual(KD.EnemyAI.modifyHit(p, hit({ ranged: true, tower }), w), null);
  assert(KD.EnemyAI.modifyHit(p, hit({ tower }), w));
});

test('Vane loses stocks through 3 phases, second wind resets % once, then dies', () => {
  const w = makeWorld();
  const c = w.spawn('vane');
  assert.strictEqual(c.phaseName, 'The Champion');
  assert(c.shield);
  assert.strictEqual(KD.EnemyAI.onKO(c, w), true);
  assert(w.log.includes('phase:2'));
  assert.strictEqual(c.phaseName, 'Second Wind');
  assert(!c.shield);
  c.percent = 90; KD.EnemyAI.update(c, w);
  assert.strictEqual(c.percent, 0);
  c.percent = 90; KD.EnemyAI.update(c, w);
  assert.strictEqual(c.percent, 90);
  KD.EnemyAI.onKO(c, w);
  assert.strictEqual(c.phaseName, 'The Fall');
  assert(c.flags.recover > 50);
  assert.strictEqual(KD.EnemyAI.onKO(c, w), false);
  assert(c.dead);
});

test('Auditor takes 15% less from striker types it has seen; Tactician goes immune', () => {
  const w = makeWorld();
  const a = w.spawn('auditor');
  const jab = { type: 'jabber' }, slug = { type: 'slugger' };
  assert.strictEqual(KD.EnemyAI.modifyHit(a, hit({ tower: jab }), w).damage, 10);
  assert.strictEqual(KD.EnemyAI.modifyHit(a, hit({ tower: jab }), w).damage, 8.5);
  assert.strictEqual(KD.EnemyAI.modifyHit(a, hit({ tower: slug }), w).damage, 10);
  const h = w.spawn('hollow_ines');
  for (let i = 0; i < 5; i++) KD.EnemyAI.modifyHit(h, hit({ tower: jab }), w);
  for (let i = 0; i < 300; i++) { w.frame++; KD.EnemyAI.update(h, w); }
  assert.strictEqual(h.immuneTo, 'jabber');
  assert.strictEqual(KD.EnemyAI.modifyHit(h, hit({ tower: jab }), w), null);
  assert(KD.EnemyAI.modifyHit(h, hit({ tower: slug }), w));
});

test('Rimeback freezes nearby strikers; Gardener heals its aura', () => {
  const tw = { x: 60, y: 200 };
  const w = makeWorld({ towers: [tw] });
  const r = w.spawn('rimeback', { pathDist: 50 });
  for (let i = 0; i < 480; i++) { w.frame++; KD.EnemyAI.update(r, w); }
  assert(tw.stun >= 170);
  const g = w.spawn('gardener', { pathDist: 400 });
  const b = w.spawn('blob', { pathDist: 420 });
  b.percent = 50;
  for (let i = 0; i < 60; i++) { w.frame++; KD.EnemyAI.update(g, w); }
  assert(b.percent <= 48.1 && b.percent >= 47.9, 'gardener heal ' + b.percent);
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
  assert.strictEqual(KD.EnemyAI.onLeak(w.spawn('vane'), w), 4);
});

test('wave mods change enemy stats', () => {
  const w = makeWorld({ mods: ['heavy', 'headstart', 'shielded'] });
  const b = w.spawn('blob');
  assert.strictEqual(b.baseWeight, 70 * 1.25);
  const w2 = makeWorld(); w2.waveMods = [KD.WAVE_MODS.bounty]; // engine passes mod objects
  assert.strictEqual(w2.spawn('blob').def.coins, KD.ENEMIES.blob.coins * 2);
  assert.strictEqual(b.percent, 35);
  assert(b.shield && b.shield.hp === 15);
});

test('jammer stuns nearby towers; popper boosts neighbours', () => {
  const tw = { x: 50, y: 200 };
  const w = makeWorld({ towers: [tw] });
  const j = w.spawn('jammer', { pathDist: 50 });
  assert(tw.stun === undefined);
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
  for (let i = 0; i < 400; i++) { w.frame++; KD.EnemyAI.update(s, w); KD.EnemyAI.update(m, w); faded += s.faded && s.invuln > 0; burrowed += m.burrowed && m.invuln > 0; if (s.invuln) s.invuln--; if (m.invuln) m.invuln--; }
  assert(faded > 0 && burrowed > 0);
});

// ---- full simulation of all campaign waves plus endless 21-30
test('simulate campaign 1-30 and every story stage without errors', () => {
  const rows = [];
  const all = [];
  for (let n = 1; n <= 30; n++) all.push([n, KD.WAVES.get(n)]);
  for (const id in KD.WAVES.forStage) KD.WAVES.forStage[id].forEach((w, i) => all.push([id + "-" + (i + 1), w]));
  for (const [n, wave] of all) {
    const towers = [];
    for (let i = 0; i < 4 + Math.floor((typeof n === "number" ? n : 6 + parseInt(n) * 2) / 3); i++)
      towers.push({ x: 150 + i * 70, y: 170, rate: 18 + (i % 3) * 10, dmg: 6 + (i % 3) * 5, g: 90 + (i % 3) * 20, b: 10 + (i % 3) * 15, range: 80, ranged: i % 4 === 3, type: ['jabber', 'slugger', 'spinner', 'zapper'][i % 4], def: { ground: i % 4 !== 3 } });
    const w = makeWorld({ mods: wave.modifiers, towers });
    w.towers = towers;
    const sched = KD.WAVES.expand(wave);
    let idx = 0;
    while ((idx < sched.length || w.enemies.length) && w.frame < 60 * 600) {
      while (idx < sched.length && sched[idx].frame <= w.frame) { w.spawn(sched[idx].type, { elite: sched[idx].elite }); idx++; }
      if (w.enemies.length > 400) throw new Error('runaway spawns on wave ' + n);
      step(w);
    }
    assert(w.frame < 60 * 600, `wave ${n} never ended`);
    rows.push(`${String(wave.id || n).padStart(6)} ${wave.name.padEnd(20)} spawns ${String(sched.length).padStart(3)}  KOs ${String(w.kos).padStart(3)}  stocks lost ${w.leaks}  [${wave.modifiers.join(', ')}]`);
  }
  if (process.argv.includes('-v')) console.log(rows.join('\n'));
});

console.log(`${passed} tests passed${process.exitCode ? ', some failed' : ''}`);

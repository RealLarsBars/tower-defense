// Headless check for the stage worlds: node tests/stages.test.js
// Loads the engine sim (no renderer) with fallback content, runs a few waves
// on every world with a simple tower layout and checks that each stage element
// type fires and nothing throws.
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..');
const errors = [];
const sandbox = {
  console: { log() {}, warn() {}, error: (...a) => errors.push(a.join(' ')) },
  performance: { now: () => 0 },
  localStorage: { getItem: () => null, setItem() {} },
  Math, JSON, Object, Array, Set, Map, WeakSet, Number, String, isFinite, Infinity, NaN, parseInt,
};
sandbox.window = sandbox;
vm.createContext(sandbox);
for (const f of ['src/engine/core.js', 'src/stages.js', 'src/engine/game.js']) {
  vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), sandbox, { filename: f });
}
const KD = sandbox.KD;

let failed = 0;
function check(ok, msg) { if (!ok) { failed++; console.log('FAIL ' + msg); } }

// Every world: path on solid ground, elements valid, arena registered.
const worlds = Object.keys(KD.STAGE_WORLDS);
check(worlds.length === 8, '8 worlds registered');
for (const id of worlds) {
  const a = KD.ARENAS[id];
  check(a && a.stage && a.stage.world === id, id + ' arena registered');
  KD.Game.start(id, 'normal', [], { seed: 7, waves: 3 });
  const G = KD.Game.state();
  for (let d = 0; d <= G.path.len; d += 6) {
    const p = G.ctx.pointAt(d);
    check(KD.Game.onGround(p.x, p.y), id + ' path on ground at ' + Math.round(p.x) + ',' + Math.round(p.y));
  }
  for (const el of G.arena.stageRt.els) check(!!KD.Stage.EL[el.type], id + ' element type ' + el.type);
}

// Story stages pick the world arena by theme.
check(KD.Stage.arenaFor('flat', { theme: 'glasshouse' }) === 'glasshouse', 'story theme picks world arena');
check(KD.Stage.arenaFor('flat', null) === 'flat', 'free play keeps arena');

// Simulate: place Jabbers and Sluggers along the path, run waves, count element triggers.
function run(id, mods) {
  KD.Game.start(id, 'normal', [], { seed: 11, waves: 4, story: mods ? { theme: id, modifiers: mods } : null });
  const G = KD.Game.state();
  G.coins = 99999;
  const said = {};
  const text = G.ctx.text;
  G.ctx.text = (s, x, y, c) => { said[s] = (said[s] || 0) + 1; return text(s, x, y, c); };
  let n = 0;
  for (let d = 60; d < G.path.len - 40 && n < 16; d += 70) {
    const p = G.ctx.pointAt(d), dir = G.ctx.pathDirAt(d);
    for (const side of [-1, 1]) {
      const x = p.x - dir.y * 34 * side, y = p.y + dir.x * 34 * side;
      if (KD.Game.place(n % 3 === 2 ? 'slugger' : 'jabber', x, y)) n++;
    }
  }
  for (let w = 0; w < 4 && !G.over; w++) {
    KD.Game.startWave();
    for (let i = 0; i < 4000 && G.phase === 'wave' && !G.over; i++) { G.blocked = 0; KD.Game.step(); }
    G.enemies.forEach((e) => { e.dead = true; });
    G.schedule.length = 0;
    if (G.phase === 'wave') KD.Game.step();
  }
  return { said, G };
}
const expect = {
  plaza: ['BOOST!', 'SURGE!'],
  sieve: [],
  tidewheel: [],
  glasshouse: [],
  stormspire: ['STRIKE!'],
  frostline: ['WHAM!'],
  underdraft: [],
  anchor: ['CLANG!'],
};
for (const id of worlds) {
  const { said, G } = run(id);
  check(G.frame > 600, id + ' simulated');
  for (const s of expect[id]) check(said[s] > 0, id + ' fired ' + s);
}
// Modifiers wire up.
{
  const { G } = run('glasshouse', ['falling_glass', 'vines']);
  check(G.arena.stageRt.vines && G.arena.stageRt.vines.length === 4, 'vines placed');
  const r2 = run('frostline', ['ice']);
  check(r2.G.arena.friction > 0.95, 'ice friction');
  const r3 = run('underdraft', ['low_gravity']);
  check(r3.G.arena.hitstunMult > 1, 'low gravity hitstun');
  const r4 = run('stormspire', ['lightning', 'wind_shifting']);
  check(Math.abs(r4.G.arena.wind) > 0, 'shifting wind');
}

check(errors.length === 0, 'no errors: ' + errors.slice(0, 3).join(' | '));
console.log(failed ? failed + ' check(s) failed' : 'stages: all checks passed');
process.exit(failed ? 1 : 0);

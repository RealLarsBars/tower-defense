// Headless check for roguelike runs: node tests/run.test.js
// Loads KD.Run (no renderer, no engine sim), builds runs for every kit,
// walks the route map with simulated fight results and checks the run model:
// maps are connected, fights carry enemy intent, health and gold move the
// right way, drafts and the deck behave, and a full climb ends in a victory.
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..');
const mem = {};
const errors = [];
const sandbox = {
  console: { log() {}, warn() {}, error: (...a) => errors.push(a.join(' ')) },
  performance: { now: () => 0 },
  localStorage: { getItem: (k) => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); }, removeItem: (k) => { delete mem[k]; } },
  Math, JSON, Object, Array, Set, Map, WeakSet, Number, String, Date, isFinite, Infinity, NaN, parseInt,
};
sandbox.window = sandbox;
vm.createContext(sandbox);
for (const f of ['src/engine/core.js', 'src/towers.js', 'src/enemies.js', 'src/waves.js', 'src/story-data.js', 'src/boons.js', 'src/run.js']) {
  vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), sandbox, { filename: f });
}
const KD = sandbox.KD;
const R = KD.Run;

let failed = 0;
function check(ok, msg) { if (!ok) { failed++; console.log('FAIL ' + msg); } }

// unlock everything so every kit can be tested
const meta = R.meta();
meta.lore = 9999; meta.perilMax = 8;
R.saveMeta(meta);

check(R.KITS.length >= 5, 'five or more kits');
R.KITS.forEach((k) => check(k.strikers.length >= 2, k.id + ' starts with at least two striker types'));
check(R.PERIL.length === 9, 'Peril 0-8');
check(Object.keys(R.JOBS).length >= 9, 'every striker has a job');

// Charms: unique ids and a description each.
const ids = new Set();
R.CHARMS.forEach((c) => { check(!ids.has(c.id), 'unique charm ' + c.id); ids.add(c.id); check(c.desc && c.name, c.id + ' has name and desc'); });

// Simulate a run: always win, lose a few HP per fight.
function climb(kit, peril, seed) {
  const run = R.newRun({ kit, peril, seed });
  const startHp = run.hp;
  check(run.deck.length >= 7, kit + ' starts with a deck');
  let guard = 0, fights = 0, sawBrute = false, sawWarden = false;
  while (!run.over && guard++ < 200) {
    const p = run.pending;
    if (p) {
      if (p.type === 'shop') { R.buy(run, 0); R.leaveShop(run); }
      else if (p.type === 'curio') { R.curioChoose(run, 0) || R.curioChoose(run, 1) || R.curioChoose(run, 2); }
      else if (p.type === 'hearth') { R.hearth(run, 'rest'); }
      else if (p.type === 'victory') { return { run, fights, sawBrute, sawWarden, startHp }; }
      else if (!R.choose(run, 0, 0)) R.choose(run, -1);
      if (run.pending === p) { run.pending = null; }
      continue;
    }
    const opts = R.reachable(run);
    check(opts.length > 0, kit + ': route has a next step');
    if (!opts.length) break;
    const kind = R.step(run, opts[guard % opts.length]);
    if (kind !== 'fight') continue;
    const f = R.fightOpts(run);
    check(f && f.waves && f.waves.length > 0, kit + ': fight has waves');
    check(f.roster && f.roster.length > 0, kit + ': fight has a roster');
    check(f.weightMult >= 0.9 && f.weightMult < 3, kit + ': sane weight ' + f.weightMult);
    if (f.kind === 'brute') sawBrute = true;
    if (f.kind === 'warden') sawWarden = true;
    const goldBefore = run.gold;
    const G = { stocks: run.hp - 2, runFight: { score: 100, kos: 20, pitKOs: 0, reactions: 0, rushes: 0, tactics: 0 } };
    const out = R.fightEnded(G, { won: true });
    check(out && out.won, kit + ': fight result');
    check(run.gold > goldBefore, kit + ': a win pays gold');
    fights++;
  }
  return { run, fights, sawBrute, sawWarden, startHp };
}

R.KITS.forEach((k, i) => {
  const r = climb(k.id, 0, 1000 + i);
  check(r.run.pending && r.run.pending.type === 'victory', k.id + ': a full climb reaches the victory scroll');
  check(r.fights >= 9 && r.fights <= 24, k.id + ': run length ' + r.fights + ' fights');
  check(r.sawWarden, k.id + ': met a Warden');
});

// Health: losing every HP ends the run.
{
  const run = R.newRun({ kit: 'brawler', peril: 0, seed: 7 });
  const id = R.reachable(run)[0];
  R.step(run, id);
  const out = R.fightEnded({ stocks: 0, runFight: { score: 0, kos: 0, pitKOs: 0, reactions: 0, rushes: 0, tactics: 0 } }, { won: false });
  check(out && !out.won, 'loss reported');
  check(run.over || run.hp === 0, 'out of health ends the run');
}

// Peril 3 starts with less health than Peril 0.
{
  const a = R.newRun({ kit: 'brawler', peril: 0, seed: 3 }).maxHp;
  const b = R.newRun({ kit: 'brawler', peril: 3, seed: 3 }).maxHp;
  check(b < a, 'Short Wick lowers max health');
}

// Leak damage scales with enemy size.
{
  const G = { run: { peril: 0 } };
  const small = R.leakDamage(G, { def: { weight: 90 } });
  const heavy = R.leakDamage(G, { def: { weight: 160 } });
  const boss = R.leakDamage(G, { def: { boss: true } });
  check(small === 1 && heavy === 2 && boss === 8, 'leak damage 1/2/8');
}

// Deck: upgrade and burn.
{
  const run = R.newRun({ kit: 'brawler', peril: 0, seed: 11 });
  const c = run.deck[0];
  R.upgradeCard(run, c.u);
  check(c.p === 1, 'upgrade raises a card');
  const n = run.deck.length;
  R.burnCard(run, run.deck[1].u);
  check(run.deck.length === n - 1, 'burn removes a card');
}

if (errors.length) { failed++; console.log('console errors:\n' + errors.join('\n')); }
if (failed) { console.log(failed + ' check(s) failed'); process.exit(1); }
console.log('run tests ok');

// Run: node tests/towers.test.js
// Checks the tower data and runs every tower, at every upgrade combo, against
// a mock engine context for a few seconds of game time.
'use strict';
var assert = require('assert');
var T = require('../src/towers.js');
var THREE0 = require('../vendor/three.min.js'); globalThis.THREE = THREE0;
require('../src/anim.js');
require('../src/tower-models.js');
var KD = globalThis.KD;
var THREE = require('../vendor/three.min.js');
var R = { toonMesh: function (g, c) { return new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: c })); } };

var passed = 0;
function test(name, fn) { fn(); passed++; console.log('ok  ' + name); }

test('path rule: one path to 3, other to 1', function () {
  assert(T.canHaveLevels([3, 1]) && T.canHaveLevels([1, 3]) && T.canHaveLevels([2, 1]));
  assert(!T.canHaveLevels([3, 2]) && !T.canHaveLevels([2, 2]) && !T.canHaveLevels([4, 0]));
  assert(T.canUpgrade([1, 1], 0) && !T.canUpgrade([2, 1], 1) && !T.canUpgrade([3, 0], 0));
});

test('every tower is well formed', function () {
  var ids = Object.keys(T.TOWERS);
  assert(ids.length >= 10);
  ids.forEach(function (id) {
    var t = T.TOWERS[id];
    assert(t.name && t.cost > 0 && t.unlock >= 1 && t.paths.length === 2, id);
    t.paths.forEach(function (p) {
      assert.strictEqual(p.tiers.length, 3, id + ' tiers');
      var prev = 0;
      p.tiers.forEach(function (tier) { assert(tier.cost > 0 && tier.name && tier.desc, id + ' tier'); assert(tier.cost >= prev, id + ' cost order'); prev = tier.cost; });
    });
    t.targeting.forEach(function (m) { assert(T.TARGETING[m], id + ' targeting ' + m); });
    var flat = KD.TOWERS[id];
    ['name', 'cost', 'range', 'startup', 'active', 'cooldown', 'damage', 'baseKb', 'kbGrowth', 'hitType', 'color', 'radius'].forEach(function (k) {
      assert(flat[k] !== undefined, id + ' flat ' + k);
    });
  });
});

test('every legal upgrade combo resolves to sane stats', function () {
  Object.keys(T.TOWERS).forEach(function (id) {
    for (var a = 0; a <= 3; a++) for (var b = 0; b <= 3; b++) {
      if (!T.canHaveLevels([a, b])) continue;
      var s = T.applyUpgrades(id, [a, b]);
      ['range', 'startup', 'active', 'endlag', 'damage', 'kbGrowth', 'baseKb'].forEach(function (k) {
        assert(typeof s[k] === 'number' && s[k] >= 0 && isFinite(s[k]), id + ' ' + k + ' ' + [a, b]);
      });
      assert(s.sellValue < s.spent);
    }
  });
});

test('upgrades actually change the tower', function () {
  assert(T.applyUpgrades('jabber', [2, 0]).hits === 5);
  assert(T.applyUpgrades('slugger', [3, 0]).special.homeRun.threshold === 120);
  assert(T.applyUpgrades('trapper', [0, 1]).trapType === 'snare');
  assert(T.applyUpgrades('gale', [0, 3]).coneDeg === 80);
});

test('targeting picks the right enemy', function () {
  var es = [{ progress: 0.2, percent: 90, weight: 80, edgeDist: 50, dist: 30 },
            { progress: 0.8, percent: 10, weight: 140, edgeDist: 200, dist: 60 }];
  assert.strictEqual(T.pickTarget('first', es), es[1]);
  assert.strictEqual(T.pickTarget('percent', es), es[0]);
  assert.strictEqual(T.pickTarget('heavy', es), es[1]);
  assert.strictEqual(T.pickTarget('nearEdge', es), es[0]);
  assert.strictEqual(T.pickTarget('close', es), es[0]);
});

test('synergies activate by distance', function () {
  var m = T.activeSynergies([
    { id: 1, type: 'slugger', x: 0, y: 0 }, { id: 2, type: 'jabber', x: 100, y: 0 },
    { id: 3, type: 'gale', x: 1000, y: 0 }, { id: 4, type: 'zapper', x: 2000, y: 0 }]);
  assert.deepStrictEqual(m[1], ['setupFinish']);
  assert.deepStrictEqual(m[3], []);
  var c = T.activeSynergies([
    { id: 1, type: 'coach', x: 0, y: 0, levels: [0, 0] }, { id: 2, type: 'jabber', x: 50, y: 0 },
    { id: 3, type: 'zapper', x: 0, y: 50 }, { id: 4, type: 'spinner', x: -50, y: 0 }]);
  assert(c[2].indexOf('lockerRoom') !== -1 && c[4].indexOf('lockerRoom') !== -1);
});

// ---- mock engine ----
function makeCtx(towers, enemies, log) {
  var coins = 100000, projectiles = [];
  var ctx = {
    frame: 0, towers: towers, enemies: enemies, pathLength: 1000, arena: { blast: { x: 0, y: 0, w: 960, h: 540 } },
    hit: function (e, h) {
      ['damage', 'kbGrowth', 'baseKb', 'angle', 'stun'].forEach(function (k) {
        assert(typeof h[k] === 'number' && isFinite(h[k]), 'hit.' + k + ' = ' + h[k] + ' from ' + h.tower.type);
      });
      assert(h.damage >= 0 && h.kbGrowth >= 0 && h.baseKb >= 0);
      if (e.shield && e.shield.hp > 0 && !h.ignoreShield) { e.shield.hp -= h.shieldDamage || h.damage; return; }
      e.percent += h.damage; e.stun = Math.max(e.stun, h.stun);
      log.push(h.tower.type);
    },
    enemiesNear: function (x, y, r) { return enemies.filter(function (e) { var dx = e.x - x, dy = e.y - y; return dx * dx + dy * dy <= r * r; }); },
    projectile: function (p) { projectiles.push(p); },
    coins: coins, spend: function (n) { coins -= n; ctx.coins = coins; return true; },
    push: function (e, dx, dy) { e.pushed = (e.pushed || 0) + Math.abs(dx) + Math.abs(dy); },
    fx: function () {}
  };
  ctx.flush = function () { projectiles.splice(0).forEach(function (p) { var e = ctx.enemiesNear(p.x, p.y, 300)[0]; if (e) p.onHit(e); }); };
  return ctx;
}

test('every tower fires at every upgrade combo in a mock engine', function () {
  var ids = Object.keys(T.TOWERS);
  for (var a = 0; a <= 3; a++) for (var b = 0; b <= 3; b++) {
    if (!T.canHaveLevels([a, b])) continue;
    var towers = ids.map(function (id, i) {
      return { id: i + 1, type: id, x: 200 + (i % 5) * 60, y: 200 + Math.floor(i / 5) * 60, state: 'idle', data: null, targeting: 'first' };
    });
    var enemies = [];
    for (var k = 0; k < 12; k++) enemies.push({ x: 180 + k * 30, y: 230, percent: k * 15, weight: 100, shield: k % 3 === 0 ? { hp: 5 } : null, stun: 0, pathDist: k * 80, def: { boss: k === 11 }, kd: { slowMult: 1 } });
    var log = [];
    var ctx = makeCtx(towers, enemies, log);
    towers.forEach(function (t) {
      KD.TowerAI.update(t, ctx);
      var pn = KD.TowerAI.panel(t, ctx);
      assert(pn.html.length > 0);
      for (var x = 0; x < a; x++) assert(pn.onClick('up:0'), t.type + ' up0');
      for (var y = 0; y < b; y++) assert(KD.TowerAI.panel(t, ctx).onClick('up:1'), t.type + ' up1');
      assert.deepStrictEqual(t.data.levels, [a, b]);
      [0, 1].forEach(function (pi) {
        if (!T.canUpgrade([a, b], pi)) assert(!KD.TowerAI.panel(t, ctx).onClick('up:' + pi), t.type + ' illegal upgrade allowed');
      });
    });
    for (var f = 1; f <= 600; f++) {
      ctx.frame = f;
      towers.forEach(function (t) {
        KD.TowerAI.update(t, ctx);
        t.target = T.pickTarget(t.targeting, ctx.enemiesNear(t.x, t.y, t.def.range), t, ctx);
        if (f % 60 === 0 && t.target) assert.strictEqual(KD.TowerAI.fire(t, t.target, ctx), true);
      });
      ctx.flush();
      enemies.forEach(function (e) { e.stun = Math.max(0, e.stun - 1); });
    }
    ['jabber', 'slugger', 'spinner', 'spiker', 'grabber', 'zapper', 'tether', 'trapper'].forEach(function (id) {
      assert(log.indexOf(id) !== -1, id + ' never hit at ' + [a, b]);
    });
    assert(enemies.some(function (e) { return e.pushed > 0; }), 'gale never pushed at ' + [a, b]);
    towers.forEach(function (t) {
      var obj = KD.buildTowerMesh(THREE, t, R);
      assert(obj && obj.isObject3D && obj.children.length > 2, t.type + ' mesh');
      for (var fr = 0; fr < 5; fr++) {
        ['startup', 'active', 'cooldown'].forEach(function (st) { t.state = st; KD.animateTower(obj, t, fr, R); });
      }
    });
  }
});

console.log(passed + ' tests passed');

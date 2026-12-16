/* Knockout Defense: engine core.
 * Shared namespace, event bus, math, arenas, the knockback formula and
 * fallback content so the engine runs even when feature files are missing.
 * Load this first. Feature scripts (towers, enemies, waves, story, progress)
 * load after it and may replace or extend anything on window.KD.
 */
(function () {
  'use strict';
  const KD = (window.KD = window.KD || {});

  KD.W = 960; // logical playfield size, everything is in these pixels
  KD.H = 600;
  KD.FPS = 60; // the sim always steps at 60 updates/sec; all timings are frames

  // ---------- event bus ----------
  const listeners = {};
  KD.on = function (name, fn) {
    (listeners[name] = listeners[name] || []).push(fn);
    return () => KD.off(name, fn);
  };
  KD.off = function (name, fn) {
    const l = listeners[name];
    if (l) listeners[name] = l.filter((f) => f !== fn);
  };
  KD.emit = function (name, data) {
    (listeners[name] || []).slice().forEach((fn) => {
      try { fn(data); } catch (err) { console.error('[KD] listener for ' + name + ' failed', err); }
    });
  };

  // ---------- math ----------
  KD.clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  KD.dist = (ax, ay, bx, by) => Math.hypot(bx - ax, by - ay);
  KD.lerp = (a, b, t) => a + (b - a) * t;
  KD.rectHas = (r, x, y) => x >= r[0] && x <= r[0] + r[2] && y >= r[1] && y <= r[1] + r[3];
  KD.mulberry32 = function (seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };

  // ---------- fighting-game math ----------
  // Same shape as the platform-fighter formula studied in the decomp
  // (ftColl_80079AB0): knockback grows with the victim's damage %, the hit's
  // damage and knockback growth, shrinks with weight, plus base knockback.
  //   p = victim % after the hit, d = hit damage, w = weight,
  //   g = knockback growth, b = base knockback
  KD.knockback = function (p, d, w, g, b) {
    return (((p / 10 + (p * d) / 20) * (200 / (w + 100)) * 1.4 + 18) * g) / 100 + b;
  };
  KD.KB_CAP = 260;
  KD.hitstun = (kb) => Math.floor(kb * 0.4); // frames of hitstun
  KD.hitlag = (d) => Math.min(12, Math.floor(d / 3) + 3); // freeze frames on hit
  KD.KB_SPEED = 0.12; // launch speed (px/frame) per point of knockback
  KD.FRICTION = 0.92; // per-frame velocity decay while launched
  KD.STALE_STEP = 0.08; // each repeat of the same tower in the last 5 hits: -8%
  KD.STALE_QUEUE = 5;

  // ---------- arenas ----------
  // Rects are [x, y, w, h]. plats are solid ground, pits are holes in it.
  // movers are platforms that slide between two points (towers ride them).
  KD.ARENAS = KD.ARENAS || {};
  Object.assign(KD.ARENAS, {
    flat: {
      id: 'flat',
      name: 'Skyline Plaza',
      plats: [[110, 100, 740, 360]], // edges close enough to the path that launches pay off
      pits: [],
      movers: [],
      path: [[110, 150], [350, 150], [350, 400], [620, 400], [620, 180], [850, 180]],
      friction: KD.FRICTION,
      wind: 0,
      theme: { ground: '#2e3d6b', edge: '#7c9cff', path: '#46598f', sky: ['#0b1026', '#24124a'] },
    },
    pits: {
      id: 'pits',
      name: 'Shattered Steps',
      plats: [[100, 60, 760, 480]],
      pits: [[250, 180, 100, 100], [470, 330, 110, 100], [650, 140, 90, 90], [180, 400, 80, 80]],
      movers: [],
      path: [[100, 320], [400, 320], [400, 110], [600, 110], [600, 280], [860, 280]],
      friction: KD.FRICTION,
      wind: 0,
      theme: { ground: '#3a2f55', edge: '#c49bff', path: '#56477c', sky: ['#120a1f', '#3b1438'] },
    },
    moving: {
      id: 'moving',
      name: 'Drift Islands',
      plats: [[60, 150, 220, 300], [370, 100, 220, 400], [680, 150, 220, 300], [280, 280, 90, 40], [590, 280, 90, 40]],
      pits: [],
      movers: [
        { rect: [0, 0, 120, 70], from: [140, 500], to: [700, 500], period: 600 },
        { rect: [0, 0, 100, 60], from: [600, 30], to: [250, 30], period: 480 },
      ],
      path: [[60, 200], [220, 200], [220, 300], [420, 300], [420, 150], [540, 150], [540, 300], [740, 300], [740, 400], [900, 400]],
      friction: KD.FRICTION,
      wind: 0,
      theme: { ground: '#2d4f4a', edge: '#7fffd4', path: '#41706a', sky: ['#04161a', '#0f2f3f'] },
    },
  });

  // ---------- fallback content (replaced by feature files) ----------
  // Only filled in if the feature thread's file did not define them.
  KD.FALLBACK_TOWERS = {
    jabber: {
      name: 'Jabber', cost: 60, range: 62, startup: 3, active: 4, cooldown: 14,
      damage: 3, baseKb: 8, kbGrowth: 40, hitType: 'single', ground: true,
      color: '#ffd166', radius: 14, desc: 'Fast jabs. Builds damage %.',
    },
    slugger: {
      name: 'Slugger', cost: 120, range: 72, startup: 40, active: 6, cooldown: 70,
      damage: 16, baseKb: 30, kbGrowth: 100, hitType: 'single', ground: true,
      color: '#ef476f', radius: 16, desc: 'Slow charged smash. Launches high-% enemies.',
    },
  };
  KD.FALLBACK_ENEMIES = {
    blob: { name: 'Blob', weight: 90, speed: 0.7, radius: 11, coins: 6, color: '#8ecae6', shape: 'blob', traits: {} },
    brick: { name: 'Brick', weight: 140, speed: 0.45, radius: 14, coins: 12, color: '#bc6c25', shape: 'square', traits: {} },
  };
  KD.fallbackWaves = function (n) {
    const waves = [];
    for (let i = 0; i < n; i++) {
      const groups = [{ type: 'blob', count: 5 + i * 2, spacing: Math.max(24, 60 - i * 3), delay: 0 }];
      if (i >= 2) groups.push({ type: 'brick', count: 1 + Math.floor(i / 2), spacing: 90, delay: 120 });
      waves.push({ id: 'fb' + i, name: 'Wave ' + (i + 1), modifiers: [], groups });
    }
    return waves;
  };

  KD.settings = Object.assign({ sound: false, shake: true, autoStart: false, skipLulls: true }, (function () {
    try { return JSON.parse(localStorage.getItem('kd_settings') || '{}'); } catch (e) { return {}; }
  })());
  KD.saveSettings = function () {
    try { localStorage.setItem('kd_settings', JSON.stringify(KD.settings)); } catch (e) { /* private mode */ }
  };
})();

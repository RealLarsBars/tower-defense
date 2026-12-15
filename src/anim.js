/* Knockout Defense: shared animation helpers (KD.Anim).
 *
 * Everything that moves should follow the classic principles: ease in and out,
 * anticipation, squash and stretch, follow-through and overlapping action.
 * These helpers make that cheap:
 *
 *   const s = KD.Anim.spring(0);              // { x, v } state
 *   KD.Anim.step(s, target, dt, k, c)         // damped spring toward target
 *       dt in 60fps frames; k = stiffness, c = damping. c < 2*sqrt(k) overshoots
 *       (follow-through), c ~ 2*sqrt(k) settles with a clean ease-out.
 *   KD.Anim.kick(s, velocity)                 // impulse (impacts, recoil)
 *   KD.Anim.squash(obj, amount, baseScale)    // volume-preserving: +stretch / -squash on Y
 *   KD.Anim.lag(obj, key, value, dt, k, c)    // per-object spring stored on obj.userData
 *   KD.Anim.frameDt(obj, frame)               // frames since this obj was last animated (0..4)
 *   KD.Anim.ease.{inOutCubic, outCubic, inCubic, outBack, outElastic, inBack}(t 0..1)
 *
 * Presets (k, c): SNAP 0.45/0.9 (jabs), PUNCHY 0.22/0.38 (weapons, overshoot),
 * FLOPPY 0.08/0.16 (flags, hats, tails), SOFT 0.06/0.45 (ease-in-out moves).
 * All plain JS, no Three.js needed (squash only touches obj.scale).
 */
(function (root) {
  'use strict';
  var KD = (root.KD = root.KD || {});

  function spring(x) { return { x: x || 0, v: 0 }; }
  function step(s, target, dt, k, c) {
    dt = dt === undefined ? 1 : dt;
    k = k === undefined ? 0.2 : k; c = c === undefined ? 0.5 : c;
    // sub-step for stability at high game speeds
    var n = Math.max(1, Math.ceil(dt));
    var h = dt / n;
    for (var i = 0; i < n; i++) {
      s.v += (k * (target - s.x) - c * s.v) * h;
      s.x += s.v * h;
    }
    return s.x;
  }
  function kick(s, v) { s.v += v; return s; }
  function squash(obj, amount, base) {
    base = base || 1;
    var sy = Math.max(0.3, 1 + amount);
    var sxz = 1 / Math.sqrt(sy);
    obj.scale.set(base * sxz, base * sy, base * sxz);
  }
  function lag(obj, key, value, dt, k, c) {
    var u = obj.userData || (obj.userData = {});
    var bag = u._springs || (u._springs = {});
    var s = bag[key] || (bag[key] = spring(value));
    return step(s, value, dt, k, c);
  }
  function frameDt(obj, frame) {
    var u = obj.userData || (obj.userData = {});
    var last = u._lastFrame;
    u._lastFrame = frame;
    if (last === undefined) return 1;
    return Math.max(0, Math.min(4, frame - last));
  }
  var ease = {
    inCubic: function (t) { return t * t * t; },
    outCubic: function (t) { return 1 - Math.pow(1 - t, 3); },
    inOutCubic: function (t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; },
    outBack: function (t) { var c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); },
    inBack: function (t) { var c1 = 1.70158, c3 = c1 + 1; return c3 * t * t * t - c1 * t * t; },
    outElastic: function (t) { if (t === 0 || t === 1) return t; return Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * (2 * Math.PI / 3)) + 1; },
  };
  var P = { SNAP: [0.45, 0.9], PUNCHY: [0.22, 0.38], FLOPPY: [0.08, 0.16], SOFT: [0.06, 0.45] };

  KD.Anim = { spring: spring, step: step, kick: kick, squash: squash, lag: lag, frameDt: frameDt, ease: ease, P: P,
    clamp01: function (t) { return t < 0 ? 0 : t > 1 ? 1 : t; } };
  if (typeof module !== 'undefined' && module.exports) module.exports = KD.Anim;
})(typeof window !== 'undefined' ? window : globalThis);

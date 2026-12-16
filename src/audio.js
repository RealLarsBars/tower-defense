/* Knockout Defense: sound effects (KD.Audio), synthesized with Web Audio.
 *
 * No audio files: every sound is built from oscillators and filtered noise,
 * so nothing extra loads and it stays tiny. Sound is OFF by default because
 * the game gets played at work; the speaker button in the side panel (or M)
 * turns it on. It goes silent at once under the boss key, when the tab is
 * hidden and while paused.
 *
 *   KD.Audio.play(name, opts)   hit {kb, crit}, ko {boss, why}, leak, shieldHit,
 *                               shieldBreak, wave, boss, place, sell, upgrade,
 *                               boon {kind}, win, lose, click
 *   KD.Audio.toggle() / setOn(bool) / isOn()
 *   KD.Audio.hush(bool)         boss key / hidden tab: suspend everything now
 */
(function (root) {
  'use strict';
  var KD = (root.KD = root.KD || {});
  var ctx = null, master = null, comp = null, noiseBuf = null, hushed = false;
  var lastAt = {}; // per-sound rate limit so a 40-hit flurry doesn't turn into static

  function on() { return !!(KD.settings && KD.settings.sound); }

  function ensure() {
    if (ctx) return ctx;
    var AC = root.AudioContext || root.webkitAudioContext;
    if (!AC) return null;
    try {
      ctx = new AC();
      comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -18; comp.ratio.value = 6;
      master = ctx.createGain(); master.gain.value = 0.5;
      master.connect(comp); comp.connect(ctx.destination);
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 0.6, ctx.sampleRate);
      var d = noiseBuf.getChannelData(0);
      for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    } catch (e) { ctx = null; }
    return ctx;
  }

  // ---------- building blocks ----------
  // envelope: quick attack, exponential release (ease-out, never a click)
  function env(g, t, peak, attack, release) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + release);
  }
  function tone(type, f0, f1, t, peak, attack, release, pan) {
    var o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + attack + release);
    env(g, t, peak, attack, release);
    o.connect(g); route(g, pan);
    o.start(t); o.stop(t + attack + release + 0.05);
  }
  function noise(filterType, freq, q, t, peak, attack, release, pan, sweepTo) {
    var s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noiseBuf;
    f.type = filterType; f.frequency.setValueAtTime(freq, t); f.Q.value = q || 1;
    if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t + attack + release);
    env(g, t, peak, attack, release);
    s.connect(f); f.connect(g); route(g, pan);
    s.start(t, Math.random() * 0.2); s.stop(t + attack + release + 0.05);
  }
  function route(node, pan) {
    if (pan && ctx.createStereoPanner) {
      var p = ctx.createStereoPanner(); p.pan.value = Math.max(-0.8, Math.min(0.8, pan));
      node.connect(p); p.connect(master);
    } else node.connect(master);
  }
  function panOf(o) { return o && typeof o.x === 'number' ? (o.x / 480 - 1) * 0.6 : 0; }
  function vary(x, amt) { return x * (1 + (Math.random() * 2 - 1) * (amt || 0.06)); }

  // ---------- the sounds ----------
  var SFX = {
    // punch: a thump plus a slap of noise; heavier launches drop lower and ring longer
    hit: function (t, o) {
      var kb = (o && o.kb) || 30, big = Math.min(1, kb / 200), p = panOf(o);
      tone('sine', vary(180 - 90 * big), 45, t, 0.35 + 0.35 * big, 0.004, 0.08 + 0.14 * big, p);
      noise('bandpass', vary(1800 - 700 * big, 0.1), 0.9, t, 0.18 + 0.2 * big, 0.002, 0.05 + 0.07 * big, p);
      if (kb > 120) noise('highpass', 2200, 0.7, t + 0.02, 0.12 * big, 0.04, 0.22, p, 600); // whoosh as it flies
      if (o && o.crit) tone('triangle', 1320, 1760, t, 0.12, 0.003, 0.12, p);
    },
    // KO: rising sparkle into a pop; bosses get a low boom under it
    ko: function (t, o) {
      var p = panOf(o);
      tone('triangle', vary(660, 0.03), 1320, t, 0.16, 0.005, 0.16, p);
      tone('triangle', vary(990, 0.03), 1980, t + 0.05, 0.1, 0.005, 0.18, p);
      noise('highpass', 3000, 0.6, t, 0.1, 0.003, 0.09, p);
      if (o && o.boss) {
        tone('sine', 110, 32, t, 0.7, 0.01, 0.9);
        noise('lowpass', 500, 0.8, t, 0.4, 0.01, 0.7, 0, 80);
        [523, 659, 784, 1047].forEach(function (f, i) { tone('square', f, f, t + 0.25 + i * 0.09, 0.05, 0.005, 0.22); });
      }
    },
    leak: function (t) {
      tone('sawtooth', 220, 70, t, 0.22, 0.01, 0.45);
      tone('sine', 90, 40, t, 0.4, 0.01, 0.5);
    },
    shieldHit: function (t, o) { tone('square', vary(1400, 0.05), 1100, t, 0.05, 0.002, 0.05, panOf(o)); },
    shieldBreak: function (t, o) {
      var p = panOf(o);
      noise('highpass', 4000, 0.5, t, 0.28, 0.002, 0.3, p, 1500);
      tone('triangle', 1800, 600, t, 0.12, 0.002, 0.25, p);
    },
    // brass call at wave start (two notes, the second held)
    wave: function (t) {
      tone('sawtooth', 392, 392, t, 0.07, 0.02, 0.12);
      tone('sawtooth', 523, 523, t + 0.13, 0.08, 0.02, 0.35);
      tone('square', 262, 262, t + 0.13, 0.04, 0.02, 0.35);
    },
    boss: function (t) {
      tone('sawtooth', 110, 104, t, 0.18, 0.05, 1.1);
      tone('sawtooth', 116, 110, t, 0.12, 0.05, 1.1);
      noise('lowpass', 300, 1, t, 0.3, 0.2, 0.9);
    },
    place: function (t) { tone('sine', 140, 70, t, 0.35, 0.004, 0.12); noise('lowpass', 900, 1, t, 0.15, 0.002, 0.08); },
    sell: function (t) { [988, 1319].forEach(function (f, i) { tone('square', f, f, t + i * 0.07, 0.05, 0.003, 0.12); }); },
    upgrade: function (t) { [523, 659, 784].forEach(function (f, i) { tone('triangle', f, f, t + i * 0.06, 0.1, 0.004, 0.14); }); },
    boon: function (t, o) {
      var notes = o && o.kind === 'pact' ? [392, 466, 554] : o && o.kind === 'coin' ? [784, 988, 1319] : [523, 659, 784, 1047];
      notes.forEach(function (f, i) { tone('triangle', f, f, t + i * 0.07, 0.11, 0.005, 0.25); });
      noise('highpass', 5000, 0.5, t, 0.06, 0.01, 0.3);
    },
    win: function (t) { [523, 659, 784, 1047, 784, 1047].forEach(function (f, i) { tone('square', f, f, t + i * 0.11, 0.06, 0.005, i === 5 ? 0.6 : 0.12); }); },
    lose: function (t) { [392, 370, 349, 262].forEach(function (f, i) { tone('triangle', f, f * 0.98, t + i * 0.22, 0.12, 0.01, i === 3 ? 0.8 : 0.2); }); },
    click: function (t) { tone('square', 1200, 900, t, 0.04, 0.001, 0.03); }
  };
  // minimum gap between two plays of one sound, in seconds
  var GAP = { hit: 0.035, shieldHit: 0.05, ko: 0.04, place: 0.05, click: 0.03 };

  var Audio = {
    play: function (name, o) {
      if (!on() || hushed || !SFX[name]) return;
      if (typeof document !== 'undefined' && document.hidden) return;
      if (!ensure()) return;
      if (ctx.state === 'suspended') { try { ctx.resume(); } catch (e) { /* needs a gesture first */ } }
      var t = ctx.currentTime;
      if (GAP[name] && lastAt[name] && t - lastAt[name] < GAP[name]) return;
      lastAt[name] = t;
      try { SFX[name](t + 0.005, o || {}); } catch (e) { /* ignore */ }
    },
    isOn: on,
    setOn: function (v) {
      KD.settings.sound = !!v;
      if (KD.saveSettings) KD.saveSettings();
      if (v) { ensure(); if (ctx && ctx.state === 'suspended') ctx.resume(); Audio.play('click'); }
      else if (ctx) ctx.suspend();
    },
    toggle: function () { Audio.setOn(!on()); return on(); },
    // boss key, hidden tab, pause: cut everything now, tails included
    hush: function (v) {
      hushed = !!v;
      if (!ctx) return;
      try { if (hushed) ctx.suspend(); else if (on()) ctx.resume(); } catch (e) { /* ignore */ }
    },
    SFX: SFX
  };

  // engine events that don't need a call inside the sim
  if (KD.on) {
    KD.on('waveStart', function () { Audio.play('wave'); });
    KD.on('bossSpawn', function () { Audio.play('boss'); });
    KD.on('towerPlaced', function () { Audio.play('place'); });
    KD.on('towerSold', function () { Audio.play('sell'); });
    KD.on('runEnd', function (s) { Audio.play(s && s.won ? 'win' : 'lose'); });
  }
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', function () { Audio.hush(document.hidden || isPaused()); });
  }
  function isPaused() {
    var G = KD.Game && KD.Game.state && KD.Game.state();
    return !!(G && (G.paused || G.bossKey));
  }

  KD.Audio = Audio;
})(typeof window !== 'undefined' ? window : globalThis);

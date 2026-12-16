// Knockout Defense: how the elemental system looks.
//
//   KD.ElementalRender.sync(THREE, G, R, towerObjs, enemyObjs)  every frame, 3D
//     ground fields (fire patches, embers, ice slicks, poison/spore clouds, rifts),
//     attunement orbs on towers, status effects on enemies (flames, ice block,
//     sparks, toxin bubbles, hex halo).
//   KD.ElementalRender.overlay(g, G, project)  every frame, 2D
//     element badges and status pips by the % labels, lightning bolts,
//     tower debuff icons, the world's ley line.
//
// Motion follows the animation principles: things pop in with ease-out and
// overshoot (squash and stretch), fade out with ease-in, flames and bubbles
// overlap with offset phases, orbs and halos lag behind and settle (follow-through).
// All designs are original.

(function () {
  const KD = (window.KD = window.KD || {});
  const S = 0.1; // sim px -> world units
  const EL = () => KD.Elemental;
  const col = (id) => (KD.ELEMENTS && KD.ELEMENTS[id] ? KD.ELEMENTS[id].color : '#ffffff');

  // ---------------------------------------------------------------- easing
  const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
  const easeOutBack = (t) => { const c = 1.9; t = clamp01(t) - 1; return 1 + (c + 1) * t * t * t + c * t * t; };
  const easeInQuad = (t) => clamp01(t) * clamp01(t);
  const easeInOut = (t) => { t = clamp01(t); return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; };
  // critically-underdamped spring toward a target, per object
  function spring(o, key, target, k, damp) {
    const v = key + 'V';
    if (o[key] === undefined) { o[key] = target; o[v] = 0; }
    o[v] = (o[v] + (target - o[key]) * (k || 0.18)) * (damp || 0.78);
    o[key] += o[v];
    return o[key];
  }
  // squash-and-stretch that keeps volume: stretch s on Y, 1/sqrt(s) on X/Z
  function squash(obj, s) { const w = 1 / Math.sqrt(Math.max(0.2, s)); obj.scale.set(w, s, w); }

  // ------------------------------------------------------------- materials
  let T = null, mats = {}, geos = {};
  function basic(color, opacity, extra) {
    const key = color + '|' + opacity + '|' + JSON.stringify(extra || {});
    return mats[key] || (mats[key] = new T.MeshBasicMaterial(Object.assign({ color, transparent: opacity < 1, opacity, depthWrite: opacity >= 1 }, extra)));
  }
  function geo(name, make) { return geos[name] || (geos[name] = make()); }
  function inkOutline(mesh, s) {
    const o = new T.Mesh(mesh.geometry, basic('#15151c', 1, { side: T.BackSide }));
    o.scale.setScalar(s || 1.12);
    mesh.add(o);
    return mesh;
  }
  function flat(r, color, opacity) {
    const m = new T.Mesh(geo('disc', () => new T.CircleGeometry(1, 36)), basic(color, opacity));
    m.rotation.x = -Math.PI / 2; m.scale.setScalar(r);
    return m;
  }
  function ringMesh(r, w, color, opacity) {
    const m = new T.Mesh(new T.RingGeometry(1 - w, 1, 40), basic(color, opacity, { side: T.DoubleSide }));
    m.rotation.x = -Math.PI / 2; m.scale.setScalar(r);
    return m;
  }
  function flame(color, h) {
    const g = new T.Group();
    const c = new T.Mesh(geo('flame', () => new T.ConeGeometry(0.5, 1.6, 8)), basic(color, 0.95));
    c.position.y = 0.8;
    inkOutline(c, 1.15);
    const core = new T.Mesh(geo('flameCore', () => new T.ConeGeometry(0.26, 0.9, 8)), basic('#fff3b0', 1));
    core.position.y = 0.45;
    g.add(c); g.add(core);
    g.scale.setScalar(h || 1);
    return g;
  }
  function blob(r, color, opacity) {
    const m = new T.Mesh(geo('blob', () => new T.SphereGeometry(1, 14, 10)), basic(color, opacity));
    m.scale.setScalar(r);
    return m;
  }

  // ----------------------------------------------------------------- fields
  const fieldObjs = new Map();
  function buildField(f) {
    const g = new T.Group();
    const r = f.r * S;
    const parts = [];
    g.userData.parts = parts;
    if (f.kind === 'flame' || f.kind === 'ember') {
      const base = f.kind === 'flame' ? '#ff6b2b' : '#b5321b';
      g.add(flat(r, base, 0.38));
      g.add(ringMesh(r, 0.12, f.kind === 'flame' ? '#ffd166' : '#ff6b2b', 0.7));
      const n = f.kind === 'flame' ? 5 : 3;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + 0.4, d = r * (i ? 0.55 : 0);
        const fl = flame(i % 2 ? '#ffb703' : base === '#ff6b2b' ? '#ff6b2b' : '#e85d04', r * 0.35);
        fl.position.set(Math.cos(a) * d, 0, Math.sin(a) * d);
        g.add(fl); parts.push(fl);
      }
    } else if (f.kind === 'slick') {
      g.add(flat(r, '#bfeaff', 0.55));
      g.add(ringMesh(r, 0.1, '#ffffff', 0.9));
      for (let i = 0; i < 4; i++) {
        const shard = new T.Mesh(geo('shard', () => new T.OctahedronGeometry(0.5, 0)), basic('#e0f7ff', 0.95));
        inkOutline(shard, 1.18);
        const a = i * 1.7;
        shard.position.set(Math.cos(a) * r * 0.6, 0.3, Math.sin(a) * r * 0.6);
        shard.scale.set(0.35, 0.8, 0.35);
        g.add(shard); parts.push(shard);
      }
    } else if (f.kind === 'miasma' || f.kind === 'spores') {
      const c1 = f.kind === 'miasma' ? '#8ee34d' : '#6b8f3a';
      g.add(flat(r, c1, 0.18));
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const b = blob(r * (0.35 + (i % 3) * 0.08), i % 2 ? c1 : '#c4f08a', 0.42);
        b.position.set(Math.cos(a) * r * 0.5, r * 0.4, Math.sin(a) * r * 0.5);
        b.userData.base = b.position.clone();
        g.add(b); parts.push(b);
      }
    } else if (f.kind === 'rift') {
      g.add(flat(r * 1.15, '#2b0a4a', 0.85));
      const r1 = ringMesh(r * 1.2, 0.16, '#a66bff', 0.95); g.add(r1); parts.push(r1);
      const r2 = ringMesh(r * 0.75, 0.2, '#e0c3ff', 0.7); g.add(r2); parts.push(r2);
    }
    g.position.y = 0.06;
    return g;
  }
  function animateField(o, f, frame) {
    const age = f.max - f.life;
    const grow = easeOutBack(age / 18);
    const fade = f.life < 30 ? easeInQuad(f.life / 30) : 1;
    o.scale.setScalar(Math.max(0.01, grow * fade));
    o.position.x = (f.x - KD.W / 2) * S; o.position.z = (f.y - KD.H / 2) * S;
    const parts = o.userData.parts;
    parts.forEach((p, i) => {
      const ph = frame * 0.22 + i * 1.3; // overlapping, offset phases
      if (f.kind === 'flame' || f.kind === 'ember') squash(p, 1 + Math.sin(ph) * 0.22 + Math.sin(ph * 2.3) * 0.08);
      else if (f.kind === 'slick') { p.rotation.y = frame * 0.01 + i; p.position.y = 0.3 + Math.abs(Math.sin(frame * 0.05 + i)) * 0.15; }
      else if (f.kind === 'miasma' || f.kind === 'spores') {
        const b = p.userData.base;
        p.position.set(b.x + Math.sin(frame * 0.03 + i) * 0.4, b.y + Math.sin(frame * 0.05 + i * 1.7) * 0.3, b.z + Math.cos(frame * 0.035 + i) * 0.4);
        const s = (f.r * S) * (0.35 + (i % 3) * 0.08);
        p.scale.set(s * (1 + Math.sin(frame * 0.08 + i) * 0.12), s * (1 - Math.sin(frame * 0.08 + i) * 0.12), s);
      } else if (f.kind === 'rift') p.rotation.z = (i ? -1 : 1) * frame * 0.05;
    });
  }
  function syncFields(scene, st, frame) {
    const seen = new Set();
    for (const f of st.fields) {
      seen.add(f.id);
      let o = fieldObjs.get(f.id);
      if (!o) { o = buildField(f); fieldObjs.set(f.id, o); scene.add(o); }
      animateField(o, f, frame);
    }
    fieldObjs.forEach((o, id) => { if (!seen.has(id)) { scene.remove(o); fieldObjs.delete(id); } });
  }

  // ---------------------------------------------------------- tower orbs
  function buildOrb(el, tier) {
    const g = new T.Group();
    const c = col(el);
    const core = new T.Mesh(geo('orb', () => new T.IcosahedronGeometry(0.55, 1)), basic(c, 1));
    inkOutline(core, 1.14);
    const glow = new T.Mesh(geo('orbGlow', () => new T.SphereGeometry(0.95, 16, 12)), basic(c, 0.25));
    core.add(glow);
    g.add(core);
    const sats = [];
    for (let i = 0; i < tier; i++) {
      const s = new T.Mesh(geo('sat', () => new T.SphereGeometry(0.17, 10, 8)), basic(KD.ELEMENTS[el].light, 1));
      inkOutline(s, 1.3);
      g.add(s); sats.push(s);
    }
    const base = ringMesh(1, 0.14, c, 0.75);
    g.userData = { core, sats, base, tier };
    return g;
  }
  function syncTowers(towers, towerObjs, frame, st) {
    for (const t of towers) {
      const o = towerObjs.get(t.id);
      if (!o) continue;
      const a = t.data && t.data.elem;
      const key = a ? a.el + a.tier : '';
      const u = o.userData;
      if (u.elemKey !== key) {
        if (u.elemOrb) { o.remove(u.elemOrb); o.remove(u.elemOrb.userData.base); u.elemOrb = null; }
        if (a) {
          if (!u.elemTop) { const box = new T.Box3().setFromObject(o); u.elemTop = Math.max(2.5, box.max.y - o.position.y); }
          const orb = buildOrb(a.el, a.tier);
          o.add(orb); o.add(orb.userData.base);
          orb.userData.base.position.y = 0.08;
          orb.userData.base.scale.setScalar(1.9);
          orb.userData.born = frame;
          u.elemOrb = orb;
        }
        u.elemKey = key;
        // living-tower eyes glow in the element colour, if the model has them
        if (u.eyes && u.eyes.forEach) u.eyes.forEach((m) => { if (m.material && m.material.color) { m.material = m.material.clone(); m.material.color.set(a ? col(a.el) : '#ffb347'); } });
      }
      const orb = u.elemOrb;
      if (!orb) continue;
      const ou = orb.userData;
      const pop = easeOutBack((frame - ou.born) / 20);
      // bob with ease in/out; the core lags the bob and squashes at the bottom
      const bob = easeInOut((Math.sin(frame * 0.045 + t.x) + 1) / 2);
      const y = u.elemTop + 0.6 + bob * 0.6;
      const lag = spring(ou, 'lagY', y, 0.12, 0.8);
      orb.position.y = lag;
      // firing kicks the orb up; it overshoots and settles (follow-through)
      if (t.state === 'active' && ou.kick !== t.timer) { ou.lagYV = (ou.lagYV || 0) + 0.25; ou.kick = t.timer; }
      const st2 = 1 + (lag - y) * 0.6;
      ou.core.scale.set(pop / Math.sqrt(Math.max(0.3, st2)), pop * st2, pop / Math.sqrt(Math.max(0.3, st2)));
      ou.core.rotation.y = frame * 0.03;
      ou.sats.forEach((s, i) => {
        const a = frame * 0.06 + (i / ou.sats.length) * Math.PI * 2;
        const ty = Math.sin(frame * 0.06 + i * 2) * 0.25;
        s.position.set(Math.cos(a) * 1.05 * pop, ty, Math.sin(a) * 1.05 * pop);
      });
      const dim = (KD.Elemental && KD.Elemental.towerDebuffs(t).length) ? 0.6 : 1;
      ou.base.material.opacity = 0.55 * dim + Math.sin(frame * 0.1) * 0.15;
    }
  }

  // ------------------------------------------------------- enemy statuses
  function buildStatusFx(k) {
    const g = new T.Group();
    const flames = new T.Group(); g.add(flames);
    for (let i = 0; i < 3; i++) {
      const f = flame(i === 1 ? '#ffb703' : '#ff6b2b', 0.55);
      const a = (i / 3) * Math.PI * 2;
      f.position.set(Math.cos(a) * 0.6, 1.4 + (i % 2) * 0.3, Math.sin(a) * 0.6);
      flames.add(f);
    }
    const ice = new T.Mesh(geo('iceBlock', () => new T.IcosahedronGeometry(1.35, 0)), basic('#bfeaff', 0.45));
    ice.add(new T.LineSegments(new T.EdgesGeometry(ice.geometry), new T.LineBasicMaterial({ color: '#ffffff' })));
    ice.position.y = 1.0;
    g.add(ice);
    const sparks = new T.Group(); g.add(sparks);
    for (let i = 0; i < 3; i++) {
      const s = new T.Mesh(geo('spark', () => new T.OctahedronGeometry(0.22, 0)), basic('#ffe14d', 1));
      inkOutline(s, 1.3);
      sparks.add(s);
    }
    const bubbles = new T.Group(); g.add(bubbles);
    for (let i = 0; i < 5; i++) { const b = blob(0.16 + (i % 2) * 0.06, i % 2 ? '#8ee34d' : '#c4f08a', 0.85); bubbles.add(b); }
    const halo = new T.Mesh(new T.TorusGeometry(0.75, 0.09, 8, 28), basic('#a66bff', 1));
    halo.rotation.x = Math.PI / 2;
    halo.position.y = 2.7;
    g.add(halo);
    const chill = ringMesh(1.3, 0.18, '#7fd8ff', 0.6); chill.position.y = 0.1; g.add(chill);
    g.scale.setScalar(k);
    g.userData = { flames, ice, sparks, bubbles, halo, chill, iceS: 0 };
    return g;
  }
  function syncEnemies(enemies, enemyObjs, frame, st) {
    const E = EL();
    for (const e of enemies) {
      const o = enemyObjs.get(e.uid);
      if (!o || !o.userData.body) continue;
      const u = o.userData;
      if (!u.statusFx) { u.statusFx = buildStatusFx(u.k || 1); u.body.add(u.statusFx); }
      const fx = u.statusFx.userData;
      const x = e.ex || { st: {} };
      const has = (el) => x.st[el] && x.st[el].t > 0;
      const f = frame + (e.uid || 0) * 11;
      // Burn: flames flicker with offset phases (overlap), bigger per stack
      fx.flames.visible = has('fire') || (x.soulfire > st.frame);
      if (fx.flames.visible) {
        const n = has('fire') ? x.st.fire.n : 1;
        const soul = x.soulfire > st.frame;
        fx.flames.children.forEach((fl, i) => {
          fl.visible = i < n;
          squash(fl, (0.7 + n * 0.15) * (1 + Math.sin(f * 0.3 + i * 2.1) * 0.25));
          fl.children[0].material = basic(soul ? '#5a189a' : i === 1 ? '#ffb703' : '#ff6b2b', 0.95);
        });
      }
      // Frozen: the ice block pops in with overshoot and cracks away
      const frozen = x.frozen > st.frame;
      const want = frozen ? 1 : 0;
      fx.iceS = spring(fx, 'iceS', want, 0.25, 0.65);
      fx.ice.visible = fx.iceS > 0.05;
      if (fx.ice.visible) { const s = Math.max(0.01, fx.iceS); fx.ice.scale.set(s * 1.05, s * 0.95, s * 1.05); fx.ice.rotation.y = 0.4; }
      fx.chill.visible = has('ice') && !frozen;
      if (fx.chill.visible) fx.chill.scale.setScalar(1 + x.st.ice.n * 0.15 + Math.sin(f * 0.1) * 0.05);
      // Charge: sparks orbit, each lagging the one before it
      fx.sparks.visible = has('shock');
      if (fx.sparks.visible) {
        const n = x.st.shock.n;
        fx.sparks.children.forEach((s, i) => {
          s.visible = i < n;
          const a = f * 0.18 - i * 0.7;
          s.position.set(Math.cos(a) * 1.3, 1.2 + Math.sin(a * 2) * 0.4, Math.sin(a) * 1.3);
          s.rotation.set(f * 0.2, f * 0.3, 0);
        });
      }
      // Toxin: bubbles rise and pop (ease in, then squash out)
      fx.bubbles.visible = has('poison');
      if (fx.bubbles.visible) {
        const n = x.st.poison.n;
        fx.bubbles.children.forEach((b, i) => {
          b.visible = i < n;
          const t = ((f * 0.02 + i * 0.37) % 1);
          const r = 0.16 + (i % 2) * 0.06;
          b.position.set(Math.sin(i * 2.4) * 0.8, 0.6 + easeInQuad(t) * 2.2, Math.cos(i * 2.4) * 0.8);
          const pop = t > 0.85 ? 1 + (t - 0.85) * 6 : 1;
          b.scale.set(r * pop, r * (t > 0.85 ? 2 - pop : 1), r * pop);
        });
      }
      // Hex: a halo that sways behind the body's motion and settles
      fx.halo.visible = has('dark');
      if (fx.halo.visible) {
        const tilt = spring(fx, 'haloTilt', (e.vx || 0) * -0.08, 0.1, 0.85);
        fx.halo.rotation.set(Math.PI / 2 + tilt, 0, f * 0.04);
        fx.halo.position.y = 2.7 + Math.sin(f * 0.07) * 0.12;
      }
    }
  }

  // ----------------------------------------------------------------- sync
  function sync(THREE, G, R, towerObjs, enemyObjs) {
    T = THREE;
    const st = G.elemental;
    const scene = R.scene && R.scene();
    if (!st || !scene) return;
    if (G !== lastG) { fieldObjs.forEach((o) => scene.remove(o)); fieldObjs.clear(); lastG = G; }
    syncFields(scene, st, G.frame);
    syncTowers(G.towers, towerObjs, G.frame, st);
    syncEnemies(G.enemies, enemyObjs, G.frame, st);
  }
  let lastG = null;

  // ------------------------------------------------------------- 2D icons
  function icon(g, el, x, y, r, alpha) {
    g.save();
    g.globalAlpha = alpha == null ? 1 : alpha;
    g.translate(x, y);
    g.fillStyle = col(el); g.strokeStyle = '#0b0b14'; g.lineWidth = 2;
    g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.fill(); g.stroke();
    g.fillStyle = '#0b0b14'; g.strokeStyle = '#0b0b14'; g.lineWidth = Math.max(1.2, r * 0.22); g.lineCap = 'round';
    const k = r * 0.62;
    g.beginPath();
    if (el === 'fire') {
      g.moveTo(0, -k); g.bezierCurveTo(k * 0.9, -k * 0.1, k * 0.8, k, 0, k); g.bezierCurveTo(-k * 0.8, k, -k * 0.9, -k * 0.1, -k * 0.2, -k * 0.3);
      g.quadraticCurveTo(-k * 0.05, -k * 0.6, 0, -k); g.fill();
    } else if (el === 'ice') {
      for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI; g.moveTo(Math.cos(a) * k, Math.sin(a) * k); g.lineTo(-Math.cos(a) * k, -Math.sin(a) * k); }
      g.stroke();
    } else if (el === 'shock') {
      g.moveTo(k * 0.25, -k); g.lineTo(-k * 0.5, k * 0.1); g.lineTo(0, k * 0.1); g.lineTo(-k * 0.25, k); g.lineTo(k * 0.5, -k * 0.1); g.lineTo(0, -k * 0.1); g.closePath(); g.fill();
    } else if (el === 'dark') {
      g.arc(0, 0, k, 0.35 * Math.PI, 1.65 * Math.PI, false);
      g.arc(k * 0.45, 0, k * 0.75, 1.55 * Math.PI, 0.45 * Math.PI, true); g.fill();
    } else if (el === 'poison') {
      g.moveTo(0, -k); g.quadraticCurveTo(k * 0.9, k * 0.1, 0, k); g.quadraticCurveTo(-k * 0.9, k * 0.1, 0, -k); g.fill();
    }
    g.restore();
  }

  function overlay(g, G, project) {
    const st = G.elemental;
    const E = EL();
    if (!st || !E) return;
    // enemy element badges and status pips, lined up with the engine's % labels
    for (const e of G.enemies) {
      if (e.falling || e.dead) continue;
      const h = (e.radius || 11) * S * 2.6 + (e.airborne ? Math.min(6, e.hitstun * 0.12) : 0);
      const s = project(e.x, e.y, h);
      const own = E.elementOf(e);
      const big = e.def && e.def.boss;
      if (own) icon(g, own, s.x - (big ? 34 : 26), s.y - (big ? 6 : 4), big ? 9 : 7);
      const list = E.activeStatuses(e);
      list.forEach((el, i) => {
        const px = s.x + (i - (list.length - 1) / 2) * 16, py = s.y + 17;
        icon(g, el, px, py, 6, 0.95);
        const n = e.ex.st[el].n;
        if (n > 1) {
          g.font = '900 9px "Alegreya Sans", "Trebuchet MS", system-ui, sans-serif';
          g.lineWidth = 3; g.strokeStyle = '#0b0b14'; g.strokeText(n, px + 7, py + 6);
          g.fillStyle = '#fff'; g.fillText(n, px + 7, py + 6);
        }
      });
    }
    // tower debuffs
    for (const t of G.towers) {
      const list = E.towerDebuffs(t);
      if (!list.length) continue;
      const s = project(t.x, t.y, 4.2);
      const map = { scorch: 'fire', chill: 'ice', weak: 'poison', hex: 'dark', zap: 'shock' };
      list.forEach((k, i) => {
        const wob = Math.sin(G.frame * 0.15 + i) * 1.5;
        icon(g, map[k], s.x + (i - (list.length - 1) / 2) * 15, s.y + wob, 6, 0.9);
      });
    }
    // lightning bolts (zaps, arcs, discharges)
    for (const b of st.bolts) {
      const a = project(b.x1, b.y1, 1.5), c = project(b.x2, b.y2, 1.5);
      const pts = [[a.x, a.y]];
      for (let i = 1; i < 6; i++) {
        const t = i / 6;
        pts.push([a.x + (c.x - a.x) * t + (Math.random() - 0.5) * 12, a.y + (c.y - a.y) * t + (Math.random() - 0.5) * 12]);
      }
      pts.push([c.x, c.y]);
      g.globalAlpha = Math.min(1, b.life / 6);
      g.lineJoin = 'round';
      for (const [w, cc] of [[6, '#0b0b14'], [4, b.color], [1.5, '#ffffff']]) {
        g.lineWidth = w; g.strokeStyle = cc;
        g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); g.stroke();
      }
      g.globalAlpha = 1;
    }
    // ley line banner
    if (st.ambient) {
      const el = KD.ELEMENTS[st.ambient];
      g.font = '800 12px "Alegreya Sans", "Trebuchet MS", system-ui, sans-serif';
      g.textAlign = 'left';
      const txt = 'Ley line: ' + el.name + ' (' + el.status + ' lasts longer)';
      const w = g.measureText(txt).width;
      g.fillStyle = 'rgba(11,11,20,0.65)'; g.fillRect(8, KD.H - 28, w + 34, 20);
      icon(g, st.ambient, 20, KD.H - 18, 7);
      g.fillStyle = el.light; g.fillText(txt, 32, KD.H - 14);
      g.textAlign = 'center';
    }
  }

  KD.ElementalRender = { sync, overlay, icon, easeOutBack, easeInOut, spring };
})();

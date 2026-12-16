// Knockout Defense: cel-shaded 3D models for every enemy of the wizarding
// elemental world, built from primitives (no asset files). Needs Three.js.
//
//   KD.buildEnemyModel(THREE, typeId, color?, element?) -> THREE.Group facing +Z, body radius ~1
//   KD.buildEnemyMesh(THREE, e, R)             engine hook: sized, with shadow/shield
//   KD.animateEnemy(obj, e, frame, R)          engine hook: motion, squash and stretch
//
// Animation follows the principles of animation:
//   squash and stretch  volume-preserving squash on landing and on every hit,
//                       stretch along the launch direction, anticipation squash before hops
//   ease in / ease out  turning, bobbing and hovering are eased or sprung, never linear
//   follow-through and  hats, tails, capes, antennae, tassels and flames hang off
//   overlapping action  springs driven by the body's motion, so they lag and settle
// Every model also wears its element: flame tufts, ice spikes, a spark antenna,
// toxic drips or little horns. All designs are original.

(function () {
  const KD = (window.KD = window.KD || {});

  // ------------------------------------------------------------ motion utils
  function spring(o, key, target, k, damp) {
    const v = key + 'V';
    if (o[key] === undefined) { o[key] = target; o[v] = 0; }
    o[v] = (o[v] + (target - o[key]) * k) * damp;
    o[key] += o[v];
    return o[key];
  }
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const easeInOut = (t) => { t = clamp(t, 0, 1); return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; };

  const ELCOL = { fire: '#ff6b2b', ice: '#9fe3ff', shock: '#ffe14d', dark: '#a66bff', poison: '#8ee34d' };

  function build(THREE, typeId, colorOverride, elementOverride) {
    const def = (KD.ENEMIES && KD.ENEMIES[typeId]) || { color: '#8bd450' };
    const element = elementOverride !== undefined ? elementOverride : def.element || null;

    // ---- toon helpers
    if (!build._grad) {
      const data = new Uint8Array([70, 70, 70, 255, 160, 160, 160, 255, 255, 255, 255, 255]);
      const tex = new THREE.DataTexture(data, 3, 1, THREE.RGBAFormat);
      tex.minFilter = tex.magFilter = THREE.NearestFilter;
      tex.generateMipmaps = false;
      tex.needsUpdate = true;
      build._grad = tex;
      build._outline = new THREE.MeshBasicMaterial({ color: 0x15151c, side: THREE.BackSide });
      build._mats = {};
    }
    const mats = build._mats;
    const toon = (color, extra) => {
      const key = color + JSON.stringify(extra || {});
      return mats[key] || (mats[key] = new THREE.MeshToonMaterial(Object.assign({ color, gradientMap: build._grad }, extra)));
    };
    const glowMat = (color) => mats['glow' + color] || (mats['glow' + color] = new THREE.MeshBasicMaterial({ color }));
    const root = new THREE.Group();
    const anim = [];

    // part(geometry, color, position, opts) -> mesh with an inverted-hull outline
    function part(geo, color, pos, o) {
      o = o || {};
      const m = new THREE.Mesh(geo, o.glow ? glowMat(color) : toon(color, o.mat));
      if (pos) m.position.set(pos[0], pos[1], pos[2]);
      if (o.rot) m.rotation.set(o.rot[0], o.rot[1], o.rot[2]);
      if (o.scale) m.scale.set(o.scale[0], o.scale[1], o.scale[2]);
      if (o.outline !== false) {
        const ol = new THREE.Mesh(geo, build._outline);
        ol.scale.setScalar(1 + (o.outline || 0.07));
        m.add(ol);
      }
      (o.parent || root).add(m);
      return m;
    }
    // a pivot group: children hang from it, so rotating it swings them (for follow-through)
    function pivot(pos, parent) {
      const g = new THREE.Group();
      if (pos) g.position.set(pos[0], pos[1], pos[2]);
      (parent || root).add(g);
      return g;
    }
    const sphere = (r, w, h, ...rest) => new THREE.SphereGeometry(r, w || 22, h || 14, ...rest);
    const box = (x, y, z) => new THREE.BoxGeometry(x, y, z, 1, 1, 1);
    const cyl = (rt, rb, h, s) => new THREE.CylinderGeometry(rt, rb, h, s || 18);
    const cone = (r, h, s) => new THREE.ConeGeometry(r, h, s || 14);
    const torus = (r, t, a) => new THREE.TorusGeometry(r, t, 10, 28, a);
    const ico = (r, d) => new THREE.IcosahedronGeometry(r, d || 0);
    const octa = (r) => new THREE.OctahedronGeometry(r, 0);
    const C = colorOverride || def.color;
    const dark = (hex, k) => '#' + new THREE.Color(hex).multiplyScalar(k || 0.6).getHexString();
    const light = (hex, k) => '#' + new THREE.Color(hex).lerp(new THREE.Color('#ffffff'), k || 0.5).getHexString();
    const EC = element ? ELCOL[element] : '#ffffff';

    function eyes(y, z, spread, size, opt) {
      opt = opt || {};
      const list = [];
      for (const s of [-1, 1]) {
        const w = part(sphere(size, 14, 10), opt.white || '#ffffff', [s * spread, y, z], { outline: 0.12, scale: [1, opt.tall ? 1.3 : 1, 0.6], parent: opt.parent, glow: opt.glowWhite });
        part(sphere(size * 0.5, 10, 8), opt.pupil || '#111111', [0, 0, size * 0.75], { outline: false, parent: w, scale: [1, 1, 0.7], glow: !!opt.pupil });
        if (opt.angry) part(box(size * 2.2, size * 0.45, size * 0.4), '#111111', [s * spread, y + size * 1.15, z + size * 0.2], { outline: false, rot: [0, 0, s * -0.45], parent: opt.parent });
        list.push(w);
      }
      // blink: squash the eyes shut for a few frames now and then
      anim.push((f) => { const b = (f % 190) < 6 ? 0.15 : 1; list.forEach((w) => (w.scale.y = (opt.tall ? 1.3 : 1) * b)); });
      return list;
    }
    function glowEyes(y, z, spread, size, color, parent) {
      for (const s of [-1, 1]) part(sphere(size, 10, 8), color, [s * spread, y, z], { glow: true, outline: 0.2, scale: [1.2, 0.8, 0.5], parent });
    }
    function feet(y, spread, size, color) {
      const list = [];
      for (const s of [-1, 1]) list.push(part(sphere(size, 12, 8), color || dark(C), [s * spread, y, 0.1], { scale: [1, 0.6, 1.3] }));
      // feet step in turn: overlapping action with the body bob
      anim.push((f, m) => list.forEach((ft, i) => { ft.position.z = 0.1 + Math.sin(f * 0.2 + i * Math.PI) * 0.18 * m.walk; ft.position.y = y + Math.max(0, Math.sin(f * 0.2 + i * Math.PI)) * 0.15 * m.walk; }));
      return list;
    }
    // a dangling thing (hat tip, tail, cape, antenna): lags behind motion and sways
    function dangle(g, axis, gain, sway, speed, base) {
      base = base || 0;
      anim.push((f, m) => { g.rotation[axis] = base + m.lagF * gain + Math.sin(f * (speed || 0.08)) * (sway || 0.05) + m.lagUp * gain * 0.5; });
    }
    function bob(obj, amp, speed, base) {
      base = base == null ? obj.position.y : base;
      anim.push((f) => (obj.position.y = base + (easeInOut((Math.sin(f * speed) + 1) / 2) - 0.5) * 2 * amp));
    }
    function spin(obj, speed, axis) { anim.push((f) => (obj.rotation[axis || 'y'] = f * speed)); }
    function flicker(obj, base, amt, speed, off) {
      anim.push((f) => { const s = base * (1 + Math.sin(f * (speed || 0.3) + (off || 0)) * amt + Math.sin(f * 0.71 + (off || 0)) * amt * 0.4); obj.scale.set(base / Math.sqrt(s / base), s, base / Math.sqrt(s / base)); });
    }
    function witchHat(y, r, color, band, parent) {
      const p = pivot([0, y, 0], parent);
      part(cyl(r * 1.6, r * 1.6, r * 0.12, 22), color, [0, 0, 0], { parent: p });
      const tip = pivot([0, r * 0.05, 0], p);
      part(cone(r, r * 2.1, 16), color, [0, r * 1.05, 0], { parent: tip });
      part(cyl(r * 0.92, r * 0.98, r * 0.25, 18), band || EC, [0, r * 0.2, 0], { parent: tip, outline: 0.04 });
      dangle(tip, 'x', -0.5, 0.08, 0.07, -0.15);
      return p;
    }
    function flameTuft(y, size, parent, n) {
      const g = pivot([0, y, 0], parent);
      n = n || 3;
      for (let i = 0; i < n; i++) {
        const c = part(cone(size * 0.35, size, 8), i % 2 ? '#ffb703' : '#ff6b2b', [(i - (n - 1) / 2) * size * 0.3, size * 0.45, 0], { parent: g, glow: true, outline: 0.1, rot: [0, 0, (i - (n - 1) / 2) * -0.3] });
        flicker(c, 1, 0.22, 0.32, i * 2);
      }
      dangle(g, 'x', -0.35, 0.05, 0.1);
      return g;
    }

    // automatic element accessory on top of the model
    function elemAcc(top, opt) {
      opt = opt || {};
      if (!element || opt.none) return;
      const parent = opt.parent;
      if (element === 'fire') flameTuft(top, 0.55, parent);
      else if (element === 'ice') {
        for (let i = 0; i < 3; i++) part(octa(0.22), '#e0f7ff', [(i - 1) * 0.35, top - 0.05 + (i === 1 ? 0.15 : 0), -0.35], { parent, scale: [0.6, 1.6, 0.6], rot: [-0.4, 0, (i - 1) * -0.4] });
      } else if (element === 'shock') {
        const a = pivot([0.2, top - 0.1, 0], parent);
        part(cyl(0.04, 0.04, 0.7, 6), '#333333', [0, 0.35, 0], { parent: a, outline: 0.3 });
        const ball = part(sphere(0.16, 10, 8), '#ffe14d', [0, 0.75, 0], { parent: a, glow: true, outline: 0.2 });
        flicker(ball, 1, 0.3, 0.6);
        dangle(a, 'x', -0.9, 0.15, 0.13);
      } else if (element === 'dark') {
        for (const s of [-1, 1]) part(cone(0.12, 0.45, 8), '#2b2140', [s * 0.32, top + 0.05, 0.1], { parent, rot: [0, 0, s * -0.5] });
      } else if (element === 'poison') {
        for (let i = 0; i < 2; i++) {
          const d = part(sphere(0.12, 10, 8), '#8ee34d', [(i ? 0.45 : -0.5), top * 0.55, 0.55], { parent, scale: [1, 1.4, 1] });
          anim.push((f) => { const t = ((f * 0.012 + i * 0.5) % 1); d.position.y = top * 0.55 - t * top * 0.4; d.scale.set(1 - t * 0.3, 1.4 + t * 0.6, 1 - t * 0.3); });
        }
      }
    }

    let top = 2; // y of the top of the head, for the element accessory
    let noAcc = false;
    switch (typeId) {
      // ---------------------------------------------------------- regulars
      case 'blob': case 'rubber': {
        // bog slime in a floppy witch hat
        const big = typeId === 'rubber';
        const b = part(sphere(1), C, [0, 0.85, 0], { scale: [1.05, 0.85, 1], mat: { transparent: true, opacity: big ? 0.9 : 1 } });
        if (big) { part(sphere(0.45), '#f1ffb0', [0, 0.85, 0], { parent: root, glow: true, outline: false }); }
        eyes(1.0, 0.86, 0.32, 0.2);
        witchHat(1.55, 0.38, big ? '#3d5a1e' : '#4a3b6b', '#8ee34d');
        anim.push((f, m) => b.scale.set(1.05 + Math.sin(f * 0.15) * 0.05 * (1 + m.walk), 0.85 - Math.sin(f * 0.15) * 0.05 * (1 + m.walk), 1));
        top = 2.6; noAcc = true;
        elemAcc(1.2);
        break;
      }
      case 'bit': {
        // ice chip on tiny legs
        part(octa(0.85), C, [0, 1.0, 0], { scale: [0.9, 1.2, 0.9] });
        part(octa(0.4), light(C, 0.7), [0.35, 1.4, 0.3], { outline: 0.1 });
        eyes(1.0, 0.55, 0.25, 0.17);
        feet(0.15, 0.3, 0.18, '#5d8fb0');
        noAcc = true;
        break;
      }
      case 'brick': case 'grumble': {
        // rock golem with lava seams
        const boss = typeId === 'grumble';
        part(box(1.9, 1.6, 1.5), C, [0, 1.1, 0]);
        part(box(1.95, 0.12, 1.55), '#ffb703', [0, 0.85, 0], { glow: true, outline: 0.02 });
        part(box(0.12, 1.2, 1.55), '#ff6b2b', [0.45, 1.2, 0.01], { glow: true, outline: false });
        part(box(2.1, 0.35, 1.7), dark(C, 0.6), [0, 1.95, 0], { outline: 0.04 });
        eyes(1.35, 0.76, 0.4, 0.2, { angry: true, white: '#ffd166' });
        for (const s of [-1, 1]) {
          const arm = pivot([s * 1.1, 1.5, 0]);
          part(box(0.5, 1.0, 0.6), dark(C, 0.8), [0, -0.5, 0], { parent: arm });
          part(box(0.62, 0.5, 0.7), dark(C, 0.65), [0, -1.05, 0], { parent: arm });
          anim.push((f, m) => { arm.rotation.x = Math.sin(f * 0.15 + (s > 0 ? Math.PI : 0)) * 0.35 * m.walk + m.lagF * -0.4; arm.rotation.z = s * (0.1 + m.lagUp * 0.3); });
        }
        feet(0.18, 0.55, 0.32, dark(C, 0.5));
        if (boss) part(cyl(0.5, 0.6, 0.4, 6), '#3a2a20', [0, 2.3, 0]);
        top = boss ? 2.55 : 2.15;
        break;
      }
      case 'bouncer': {
        // static toad on a copper coil
        const topG = pivot([0, 0, 0]);
        part(sphere(0.85), C, [0, 1.7, 0], { parent: topG, scale: [1.1, 0.85, 1] });
        part(sphere(0.55), light(C, 0.6), [0, 1.55, 0.45], { parent: topG, scale: [1.2, 0.6, 0.6], outline: 0.05 });
        eyes(2.25, 0.45, 0.35, 0.2, { parent: topG });
        const coils = [];
        for (let i = 0; i < 4; i++) coils.push(part(torus(0.4, 0.09), '#c77d3a', [0, 0.25 + i * 0.22, 0], { rot: [Math.PI / 2, 0, 0], outline: 0.15 }));
        // the toad lags the spring: overlap between coil compression and body
        anim.push((f, m) => { const c = 1 - m.hopSquash * 0.5; coils.forEach((k, i) => (k.position.y = 0.25 + i * 0.22 * c)); topG.position.y = (c - 1) * 0.66; });
        elemAcc(2.4, { parent: topG });
        noAcc = true;
        break;
      }
      case 'guard': case 'warden': {
        // ice knight / storm knight
        const big = typeId === 'warden';
        part(cyl(0.95, 1.05, 1.8, 8), C, [0, 1.0, 0]);
        part(sphere(0.75), light(C, 0.3), [0, 2.15, 0], { scale: [1, 0.9, 1] });
        part(box(1.0, 0.18, 0.4), '#1b1b2b', [0, 2.15, 0.55], { outline: false });
        glowEyes(2.15, 0.72, 0.2, 0.09, big ? '#ffe14d' : '#e0f7ff');
        const plume = pivot([0, 2.75, -0.1]);
        part(cone(0.18, 0.9, 8), big ? '#ffe14d' : '#e0f7ff', [0, 0.1, -0.35], { parent: plume, rot: [-1.2, 0, 0] });
        dangle(plume, 'x', -0.7, 0.08, 0.09);
        if (!big) {
          const sh = pivot([1.05, 1.0, 0.55]);
          part(octa(0.85), '#bfeaff', [0, 0, 0], { parent: sh, scale: [0.95, 1.2, 0.25], mat: { transparent: true, opacity: 0.85 } });
          anim.push((f, m) => (sh.rotation.y = -0.6 + m.lagF * 0.3));
        } else {
          const ring = pivot([0, 1.2, 0]);
          for (let i = 0; i < 6; i++) {
            const a = ((i + 0.5) / 6) * Math.PI * 2;
            const panel = part(box(0.7, 1.0, 0.12), '#90e0ef', [Math.sin(a) * 1.9, 0, Math.cos(a) * 1.9], { parent: ring, rot: [0, a, 0], mat: { transparent: true, opacity: 0.8 } });
            anim.push((f) => (panel.position.y = Math.sin(f * 0.08 + i) * 0.2));
          }
          spin(ring, 0.02);
        }
        top = 2.9; noAcc = true;
        elemAcc(2.6);
        break;
      }
      case 'floater': {
        // hex lantern: a caged wisp floating by its handle
        const g = pivot([0, 1.9, 0]);
        part(cyl(0.65, 0.75, 0.2, 8), '#2b2140', [0, 0.85, 0], { parent: g });
        part(cyl(0.75, 0.65, 0.2, 8), '#2b2140', [0, -0.85, 0], { parent: g });
        for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; part(cyl(0.05, 0.05, 1.6, 6), '#2b2140', [Math.cos(a) * 0.68, 0, Math.sin(a) * 0.68], { parent: g, outline: 0.3 }); }
        part(cyl(0.62, 0.62, 1.55, 12), C, [0, 0, 0], { parent: g, mat: { transparent: true, opacity: 0.45 }, outline: false });
        const wisp = part(sphere(0.38), '#e0c3ff', [0, 0, 0], { parent: g, glow: true, outline: false });
        flicker(wisp, 1, 0.15, 0.2);
        glowEyes(0.05, 0.36, 0.13, 0.07, '#2b0a4a', wisp);
        part(torus(0.35, 0.06, Math.PI), '#2b2140', [0, 1.2, 0], { parent: g, outline: 0.3 });
        const tassel = pivot([0, -0.95, 0], g);
        part(cone(0.15, 0.6, 8), '#a66bff', [0, -0.3, 0], { parent: tassel, rot: [Math.PI, 0, 0] });
        dangle(tassel, 'x', 0.9, 0.12, 0.07);
        // the lantern swings from its handle: it lags the float (follow-through)
        anim.push((f, m) => { g.position.y = 1.9 + (easeInOut((Math.sin(f * 0.05) + 1) / 2) - 0.5) * 0.5; g.rotation.x = m.lagF * 0.5 + Math.sin(f * 0.04) * 0.06; });
        top = 3.4; noAcc = true;
        elemAcc(1.1, { parent: g });
        break;
      }
      case 'armored': {
        // copper-shelled storm tortoise
        part(sphere(1.15), '#b87333', [0, 0.95, -0.1], { scale: [1.1, 0.8, 1.1] });
        for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; part(cyl(0.22, 0.3, 0.12, 6), '#7fd8ff', [Math.cos(a) * 0.55, 1.75, Math.sin(a) * 0.55 - 0.1], { rot: [Math.sin(a) * 0.4, 0, -Math.cos(a) * 0.4], outline: 0.1 }); }
        const head = pivot([0, 0.85, 1.05]);
        part(sphere(0.45), C, [0, 0, 0.1], { parent: head });
        eyes(0.12, 0.42, 0.2, 0.12, { parent: head });
        anim.push((f, m) => { head.position.z = 1.05 + Math.sin(f * 0.1) * 0.08 * m.walk - m.hit * 0.4; });
        feet(0.18, 0.75, 0.3, C);
        part(cyl(0.05, 0.07, 0.9, 6), '#444', [0, 2.2, -0.1], { outline: 0.25 });
        const ball = part(sphere(0.14), '#ffe14d', [0, 2.7, -0.1], { glow: true });
        flicker(ball, 1, 0.3, 0.5);
        top = 2.4; noAcc = true;
        break;
      }
      case 'sprinter': {
        // flare imp with a whippy tail
        part(sphere(0.8), C, [0, 1.0, 0], { scale: [0.9, 1, 0.95] });
        part(sphere(0.45), light(C, 0.5), [0, 0.85, 0.5], { scale: [1, 1, 0.4], outline: 0.04 });
        eyes(1.25, 0.62, 0.28, 0.17, { angry: true, white: '#ffd166' });
        for (const s of [-1, 1]) part(cone(0.12, 0.45, 8), '#5a1e0a', [s * 0.4, 1.75, 0.1], { rot: [0, 0, s * -0.4] });
        const tail = pivot([0, 0.8, -0.65]);
        part(cyl(0.05, 0.09, 0.9, 6), C, [0, 0, -0.45], { parent: tail, rot: [Math.PI / 2, 0, 0] });
        const tip = part(cone(0.16, 0.35, 6), '#ffb703', [0, 0, -0.95], { parent: tail, rot: [-Math.PI / 2, 0, 0], glow: true });
        flicker(tip, 1, 0.25, 0.4);
        dangle(tail, 'x', 1.1, 0.3, 0.2, 0.3);
        anim.push((f, m) => (tail.rotation.y = Math.sin(f * 0.25) * 0.4 * (0.4 + m.walk)));
        feet(0.15, 0.32, 0.18, '#5a1e0a');
        top = 1.8;
        break;
      }
      case 'mender': {
        // bog toad-witch with a lantern staff
        part(sphere(1), C, [0, 0.95, 0], { scale: [1.1, 0.9, 1] });
        part(sphere(0.6), light(C, 0.55), [0, 0.8, 0.55], { scale: [1.2, 0.8, 0.5], outline: 0.04 });
        eyes(1.45, 0.62, 0.42, 0.2);
        witchHat(1.85, 0.45, '#2d4a33', '#8ee34d');
        const staff = pivot([0.95, 1.0, 0.3]);
        part(cyl(0.06, 0.06, 2.1, 6), '#6b4f2a', [0, 0.3, 0], { parent: staff, outline: 0.25 });
        const orb = part(sphere(0.25), '#6fe3d1', [0, 1.45, 0], { parent: staff, glow: true });
        flicker(orb, 1, 0.12, 0.15);
        anim.push((f, m) => { staff.rotation.z = -0.15 + Math.sin(f * 0.1) * 0.08 * m.walk; staff.rotation.x = m.lagF * -0.4; });
        feet(0.15, 0.5, 0.28);
        top = 3.4; noAcc = true;
        break;
      }
      case 'anchor': {
        // walking tombstone
        part(box(1.5, 1.9, 0.6), C, [0, 1.35, 0]);
        part(cyl(0.75, 0.75, 0.6, 20, 1), C, [0, 2.3, 0], { rot: [Math.PI / 2, 0, 0] });
        part(torus(0.35, 0.07), '#a66bff', [0, 1.85, 0.32], { glow: true, outline: 0.2 });
        part(box(0.07, 0.5, 0.05), '#a66bff', [0, 1.85, 0.33], { glow: true, outline: false });
        glowEyes(1.25, 0.31, 0.28, 0.1, '#e0c3ff');
        part(box(1.8, 0.25, 0.85), '#3d4a3a', [0, 0.38, 0]);
        feet(0.15, 0.5, 0.28, '#2a2f3a');
        anim.push((f, m) => (root.rotation.z = Math.sin(f * 0.1) * 0.06 * m.walk));
        top = 3.0;
        break;
      }
      case 'splitter': {
        // frost geode egg
        part(sphere(1), C, [0, 1.1, 0], { scale: [0.95, 1.15, 0.95] });
        for (let i = 0; i < 7; i++) {
          const a = (i / 7) * Math.PI * 2, y = 0.8 + (i % 3) * 0.35;
          part(octa(0.28), light(C, 0.6), [Math.cos(a) * 0.82, y, Math.sin(a) * 0.82], { scale: [0.6, 1.4, 0.6], rot: [Math.sin(a) * 0.6, 0, -Math.cos(a) * 0.6] });
        }
        part(box(0.05, 0.8, 0.05), '#ffffff', [0.25, 1.3, 0.9], { glow: true, outline: false, rot: [0, 0, 0.3] });
        eyes(1.3, 0.85, 0.3, 0.18);
        feet(0.15, 0.4, 0.22, '#5d8fb0');
        top = 2.4; noAcc = true;
        break;
      }
      case 'berserker': case 'ember': {
        // pyre brute: hunched, burning mohawk
        const boss = typeId === 'ember';
        part(sphere(1), C, [0, 1.1, 0], { scale: [1.15, 1, 0.95] });
        part(sphere(0.6), light(C, 0.45), [0, 0.95, 0.6], { scale: [1.2, 0.9, 0.4], outline: 0.04 });
        eyes(1.45, 0.72, 0.33, 0.18, { angry: true, white: '#ffd166' });
        flameTuft(1.95, boss ? 0.95 : 0.7, null, boss ? 5 : 3);
        for (const s of [-1, 1]) {
          const arm = pivot([s * 1.05, 1.4, 0.1]);
          part(sphere(0.45), dark(C, 0.8), [0, -0.6, 0.2], { parent: arm });
          anim.push((f, m) => { arm.rotation.x = Math.sin(f * 0.2 + (s > 0 ? Math.PI : 0)) * 0.5 * m.walk + m.lagF * -0.5 - 0.2; });
        }
        feet(0.15, 0.5, 0.3, '#5a1e0a');
        if (boss) part(torus(0.55, 0.1), '#ffd166', [0, 2.05, 0], { rot: [Math.PI / 2, 0, 0], glow: true });
        top = 2.4; noAcc = true;
        break;
      }
      case 'shade': case 'hollow_ines': {
        // hooded shadow with a tattered cloak tail
        const boss = typeId === 'hollow_ines';
        const g = pivot([0, 0, 0]);
        part(cone(1.0, 2.4, 14), C, [0, 1.3, 0], { parent: g });
        part(sphere(0.62), dark(C, 0.55), [0, 2.35, 0.05], { parent: g });
        part(sphere(0.48), '#0b0716', [0, 2.3, 0.22], { parent: g, outline: false, scale: [1, 1, 0.7] });
        glowEyes(2.32, 0.6, 0.17, 0.08, boss ? '#ff4d6d' : '#c77dff', g);
        if (boss) { part(box(0.5, 0.65, 0.08), '#e0d6ff', [0, 2.3, 0.62], { parent: g }); part(cone(0.4, 0.8, 4), '#5a189a', [0, 3.05, 0], { parent: g }); }
        for (let i = 0; i < 3; i++) {
          const rag = pivot([(i - 1) * 0.45, 0.25, -0.55], g);
          part(cone(0.22, 0.8, 5), C, [0, -0.1, -0.35], { parent: rag, rot: [-1.6, 0, 0] });
          dangle(rag, 'x', 1.2, 0.18, 0.1 + i * 0.02);
        }
        anim.push((f) => (g.position.y = 0.25 + (easeInOut((Math.sin(f * 0.06) + 1) / 2) - 0.5) * 0.4));
        top = 3.0; noAcc = true;
        elemAcc(2.85, { parent: g });
        break;
      }
      case 'mole': {
        // thunder mole with goggles and big claws
        part(sphere(1.05), C, [0, 0.95, 0], { scale: [1.05, 0.9, 1.15] });
        part(sphere(0.32), '#ff9bb0', [0, 0.95, 1.15]);
        for (const s of [-1, 1]) {
          part(torus(0.2, 0.06), '#333', [s * 0.3, 1.4, 0.88], { outline: 0.2 });
          part(sphere(0.18), '#9be7ff', [s * 0.3, 1.4, 0.88], { glow: true, outline: false, scale: [1, 1, 0.4] });
          const claw = pivot([s * 0.95, 0.6, 0.6]);
          for (let i = 0; i < 3; i++) part(cone(0.09, 0.45, 6), '#e8e2d0', [(i - 1) * 0.15, 0, 0.2], { parent: claw, rot: [Math.PI / 2, 0, 0] });
          anim.push((f, m) => (claw.rotation.x = Math.sin(f * 0.3 + s) * 0.4 * m.walk));
        }
        part(box(1.2, 0.1, 0.2), '#333', [0, 1.4, 0.78], { outline: false });
        top = 1.8;
        break;
      }
      case 'mirror': {
        // floating storm prism with a ring
        const g = pivot([0, 1.8, 0]);
        part(octa(1), C, [0, 0, 0], { parent: g, scale: [0.85, 1.25, 0.85], mat: { transparent: true, opacity: 0.85 } });
        part(octa(0.45), '#ffffff', [0, 0, 0], { parent: g, glow: true, outline: false });
        glowEyes(0.15, 0.55, 0.2, 0.08, '#1b1b2b', g);
        const ring = part(torus(1.3, 0.06), '#ffe14d', [0, 0, 0], { glow: true, outline: 0.3 });
        ring.position.y = 1.8;
        anim.push((f, m) => { g.rotation.y = f * 0.03; g.position.y = 1.8 + (easeInOut((Math.sin(f * 0.05) + 1) / 2) - 0.5) * 0.4; ring.rotation.x = Math.PI / 2 - 0.55 + Math.sin(f * 0.04) * 0.25 + m.lagF * 0.6; ring.rotation.y = f * 0.05; });
        noAcc = true;
        break;
      }
      case 'ferry': {
        // a cauldron on legs, sloshing
        part(sphere(1.1), '#2b2b33', [0, 1.1, 0], { scale: [1, 0.85, 1] });
        part(torus(0.95, 0.12), '#3a3a44', [0, 1.75, 0], { rot: [Math.PI / 2, 0, 0] });
        const brew = part(cyl(0.9, 0.9, 0.08, 22), C === '#6b8f3a' ? '#8ee34d' : C, [0, 1.72, 0], { glow: true, outline: false });
        anim.push((f, m) => { brew.rotation.x = m.lagF * -0.25 + Math.sin(f * 0.1) * 0.06; brew.rotation.z = Math.sin(f * 0.08) * 0.06; });
        for (let i = 0; i < 3; i++) {
          const b = part(sphere(0.14), '#c4f08a', [(i - 1) * 0.4, 1.8, (i % 2) * 0.3], { outline: 0.12 });
          anim.push((f) => { const t = (f * 0.02 + i * 0.33) % 1; b.position.y = 1.8 + t * 0.6; b.scale.setScalar(t > 0.85 ? (1 - t) * 6 : 1); });
        }
        eyes(1.15, 0.95, 0.35, 0.18);
        for (let i = 0; i < 4; i++) {
          const leg = pivot([(i < 2 ? -1 : 1) * 0.65, 0.45, (i % 2 ? -1 : 1) * 0.5]);
          part(cyl(0.08, 0.06, 0.6, 6), '#2b2b33', [0, -0.25, 0], { parent: leg });
          anim.push((f, m) => (leg.rotation.x = Math.sin(f * 0.22 + i * 1.6) * 0.5 * m.walk));
        }
        top = 2.2; noAcc = true;
        break;
      }
      case 'popper': {
        // fizzbomb: a round imp with a sparking fuse
        part(sphere(1), C, [0, 1.05, 0]);
        part(cyl(0.3, 0.35, 0.3, 10), '#444', [0, 2.05, 0]);
        const fuse = pivot([0, 2.2, 0]);
        part(cyl(0.05, 0.05, 0.5, 6), '#c8a26b', [0, 0.25, 0], { parent: fuse, outline: 0.3 });
        const spark = part(octa(0.17), '#ffd166', [0, 0.55, 0], { parent: fuse, glow: true });
        anim.push((f, m) => { const s = 0.8 + Math.random() * 0.6; spark.scale.setScalar(s); fuse.rotation.x = m.lagF * -0.8 + Math.sin(f * 0.2) * 0.1; });
        eyes(1.25, 0.86, 0.32, 0.19);
        feet(0.12, 0.42, 0.24);
        top = 2.8; noAcc = true;
        break;
      }
      case 'jammer': {
        // static gremlin: big ears, dish antenna
        part(sphere(0.9), C, [0, 1.0, 0], { scale: [1, 0.95, 0.95] });
        for (const s of [-1, 1]) {
          const ear = pivot([s * 0.75, 1.5, 0]);
          part(cone(0.3, 0.9, 8), C, [s * 0.3, 0.3, 0], { parent: ear, rot: [0, 0, s * -1.0] });
          dangle(ear, 'x', -0.6, 0.15, 0.14 + s * 0.02);
        }
        eyes(1.2, 0.72, 0.3, 0.2, { white: '#fff6b0' });
        const dish = pivot([0, 1.85, 0]);
        part(cyl(0.04, 0.04, 0.5, 6), '#444', [0, 0.25, 0], { parent: dish, outline: 0.3 });
        part(sphere(0.35, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), '#cfcfcf', [0, 0.55, 0], { parent: dish, rot: [Math.PI * 0.75, 0, 0] });
        anim.push((f, m) => (dish.rotation.y = f * 0.04 + m.lagF));
        feet(0.12, 0.38, 0.22);
        top = 2.5; noAcc = true;
        elemAcc(2.0);
        break;
      }
      case 'chrome': {
        // obsidian knight: faceted dark glass armor
        part(ico(1.0, 0), C, [0, 1.15, 0], { scale: [1, 1.05, 0.9], mat: { shininess: 80 } });
        part(ico(0.62, 0), dark(C, 0.7), [0, 2.25, 0]);
        part(box(0.7, 0.1, 0.1), '#c77dff', [0, 2.25, 0.55], { glow: true, outline: false });
        for (const s of [-1, 1]) part(octa(0.35), dark(C, 0.8), [s * 1.0, 1.7, 0], { scale: [1, 0.7, 1] });
        feet(0.15, 0.45, 0.28, dark(C, 0.5));
        top = 2.8;
        break;
      }
      case 'regenerator': {
        // frost troll with icicle beard and an ice back
        part(sphere(1.05), C, [0, 1.1, -0.1], { scale: [1.15, 1, 1] });
        part(sphere(0.55), light(C, 0.4), [0, 1.5, 0.75], { scale: [1, 0.85, 0.75] });
        eyes(1.65, 1.12, 0.25, 0.14, { angry: true });
        for (let i = 0; i < 4; i++) part(cone(0.1, 0.45, 6), '#e0f7ff', [(i - 1.5) * 0.18, 1.1, 1.05], { rot: [Math.PI, 0, 0], outline: 0.12 });
        for (let i = 0; i < 4; i++) part(octa(0.3), '#e0f7ff', [(i - 1.5) * 0.35, 1.9 - Math.abs(i - 1.5) * 0.15, -0.75], { scale: [0.6, 1.5, 0.6], rot: [-0.5, 0, 0] });
        for (const s of [-1, 1]) {
          const arm = pivot([s * 1.15, 1.45, 0.2]);
          part(cyl(0.18, 0.28, 1.2, 8), C, [0, -0.6, 0], { parent: arm });
          anim.push((f, m) => { arm.rotation.x = Math.sin(f * 0.14 + (s > 0 ? Math.PI : 0)) * 0.45 * m.walk + m.lagF * -0.5; });
        }
        feet(0.15, 0.5, 0.3, dark(C));
        top = 2.3; noAcc = true;
        break;
      }
      case 'brute': {
        // bog ogre: big belly, little head, club over the shoulder
        part(sphere(1.15), C, [0, 1.15, 0], { scale: [1.15, 1, 1.05] });
        part(sphere(0.6), light(C, 0.35), [0, 0.95, 0.75], { scale: [1.3, 1, 0.5], outline: 0.04 });
        part(sphere(0.55), C, [0, 2.4, 0.2]);
        eyes(2.5, 0.65, 0.2, 0.12, { angry: true });
        for (const s of [-1, 1]) part(cone(0.08, 0.3, 6), '#e8e2d0', [s * 0.2, 2.15, 0.62], { rot: [0.3, 0, 0] });
        const club = pivot([1.15, 1.6, 0]);
        part(cyl(0.15, 0.3, 1.6, 8), '#6b4f2a', [0, 0.7, -0.3], { parent: club, rot: [-0.6, 0, 0] });
        anim.push((f, m) => (club.rotation.x = -0.2 + Math.sin(f * 0.12) * 0.15 * m.walk + m.lagF * -0.6));
        feet(0.15, 0.55, 0.35, dark(C));
        top = 3.0;
        break;
      }

      // ---------------------------------------------------------- mini-bosses
      case 'ironclad': {
        // furnace knight: walking forge with a chimney
        part(cyl(1.1, 1.25, 2.0, 8), C, [0, 1.1, 0]);
        part(box(0.8, 0.6, 0.15), '#ffb703', [0, 1.2, 1.15], { glow: true, outline: 0.05 });
        part(sphere(0.85), dark(C, 0.7), [0, 2.4, 0], { scale: [1, 0.85, 1] });
        part(box(1.0, 0.15, 0.2), '#ffb703', [0, 2.4, 0.78], { glow: true, outline: false });
        part(cyl(0.28, 0.3, 1.1, 10), '#3a2a20', [-0.55, 2.8, -0.5]);
        flameTuft(3.3, 0.7, pivot([-0.55, 0, -0.5]));
        const sh = pivot([1.2, 1.2, 0.5]);
        part(cyl(0.85, 0.85, 0.15, 6), dark(C, 0.6), [0, 0, 0], { parent: sh, rot: [Math.PI / 2, 0, -0.9] });
        anim.push((f, m) => (sh.rotation.y = m.lagF * 0.4));
        feet(0.18, 0.6, 0.35, '#2b2020');
        top = 3.1; noAcc = true;
        break;
      }
      case 'hive': {
        // hoarfrost queen: gown, crystal crown, orbiting shards
        part(cone(1.2, 2.2, 16), C, [0, 1.1, 0]);
        part(sphere(0.6), light(C, 0.5), [0, 2.45, 0]);
        eyes(2.5, 0.52, 0.2, 0.12);
        for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; part(octa(0.18), '#e0f7ff', [Math.cos(a) * 0.45, 3.05, Math.sin(a) * 0.45], { scale: [0.6, 1.8, 0.6], glow: true, outline: 0.15 }); }
        const orbit = pivot([0, 1.6, 0]);
        for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI * 2; part(octa(0.25), '#bfeaff', [Math.cos(a) * 1.7, 0, Math.sin(a) * 1.7], { parent: orbit, scale: [0.6, 1.3, 0.6] }); }
        anim.push((f, m) => { orbit.rotation.y = f * 0.03; orbit.rotation.x = m.lagF * 0.4; });
        top = 3.3; noAcc = true;
        break;
      }
      case 'duelist': {
        // hexblade: cloaked swordsman, cape follows through
        part(cyl(0.55, 0.85, 1.9, 10), C, [0, 1.05, 0]);
        part(sphere(0.55), '#2b2140', [0, 2.3, 0]);
        part(cone(0.62, 0.9, 10), C, [0, 2.75, -0.05], { rot: [-0.25, 0, 0] });
        glowEyes(2.3, 0.48, 0.17, 0.07, '#ff4d6d');
        const cape = pivot([0, 2.0, -0.45]);
        part(box(1.3, 1.9, 0.08), dark(C, 0.6), [0, -0.9, 0], { parent: cape });
        dangle(cape, 'x', 1.3, 0.12, 0.08, 0.15);
        const sword = pivot([0.85, 1.3, 0.3]);
        part(box(0.12, 1.8, 0.05), '#e0c3ff', [0, 0.9, 0], { parent: sword, glow: true });
        part(box(0.5, 0.1, 0.12), '#2b2140', [0, 0, 0], { parent: sword });
        anim.push((f, m) => { sword.rotation.z = -0.4 + Math.sin(f * 0.06) * 0.1; sword.rotation.x = 0.3 + m.lagF * -0.5 + m.hit * 0.8; });
        top = 3.2; noAcc = true;
        break;
      }

      // ---------------------------------------------------------- bosses
      case 'conductor': {
        // storm sorcerer: tall hat, coat tails, lightning baton
        part(cyl(0.7, 1.05, 2.1, 12), C, [0, 1.15, 0]);
        part(box(0.3, 1.6, 0.1), '#ffe14d', [0, 1.3, 0.95], { glow: true, outline: 0.05 });
        part(sphere(0.65), '#f1e3d3', [0, 2.6, 0]);
        eyes(2.7, 0.55, 0.22, 0.13);
        const hat = pivot([0, 3.1, 0]);
        part(cyl(0.95, 0.95, 0.1, 20), '#1b1b2b', [0, 0, 0], { parent: hat });
        part(cyl(0.55, 0.6, 1.1, 18), '#1b1b2b', [0, 0.55, 0], { parent: hat });
        part(cyl(0.61, 0.61, 0.2, 18), '#ffe14d', [0, 0.25, 0], { parent: hat, glow: true, outline: 0.03 });
        dangle(hat, 'x', -0.3, 0.05, 0.06);
        for (const s of [-1, 1]) {
          const tail = pivot([s * 0.35, 0.6, -0.7]);
          part(box(0.4, 1.2, 0.08), dark(C, 0.7), [0, -0.5, 0], { parent: tail });
          dangle(tail, 'x', 1.4, 0.15, 0.09 + s * 0.015, 0.2);
        }
        const arm = pivot([0.95, 2.0, 0.2]);
        part(cyl(0.15, 0.15, 0.9, 8), C, [0, 0.3, 0.2], { parent: arm, rot: [0.6, 0, 0] });
        part(cyl(0.04, 0.04, 1.0, 6), '#ffffff', [0, 0.95, 0.55], { parent: arm, rot: [0.6, 0, 0], glow: true });
        const tip = part(octa(0.16), '#ffe14d', [0, 1.4, 0.85], { parent: arm, glow: true });
        flicker(tip, 1, 0.35, 0.5);
        // conducting: eased beat pattern with overshoot on each downbeat
        anim.push((f) => { const b = (f % 40) / 40; arm.rotation.x = -0.6 * easeInOut(b < 0.5 ? b * 2 : 2 - b * 2) + Math.sin(f * 0.157) * 0.1; arm.rotation.z = Math.sin(f * 0.078) * 0.4; });
        top = 4.3; noAcc = true;
        break;
      }
      case 'gale': {
        // frost wind spirit: swirling body, trailing ribbons
        const g = pivot([0, 1.4, 0]);
        part(sphere(0.9), C, [0, 0.5, 0], { parent: g, scale: [0.9, 1.1, 0.9] });
        part(sphere(0.6), light(C, 0.6), [0, 1.5, 0], { parent: g });
        eyes(1.55, 0.5, 0.22, 0.14, { parent: g });
        for (let i = 0; i < 3; i++) {
          const rib = pivot([0, 0.2 - i * 0.3, -0.5], g);
          part(box(0.25 - i * 0.05, 0.08, 1.4), i % 2 ? '#e0f7ff' : C, [0, 0, -0.7], { parent: rib });
          dangle(rib, 'x', 0.9 + i * 0.3, 0.25, 0.12 + i * 0.03);
          anim.push((f) => (rib.rotation.y = Math.sin(f * 0.1 + i) * 0.5));
        }
        for (let i = 0; i < 3; i++) part(octa(0.2), '#e0f7ff', [(i - 1) * 0.35, 2.15 + (i === 1 ? 0.15 : 0), 0], { parent: g, scale: [0.6, 1.6, 0.6] });
        anim.push((f) => { g.position.y = 1.4 + (easeInOut((Math.sin(f * 0.07) + 1) / 2) - 0.5) * 0.5; g.rotation.y = Math.sin(f * 0.05) * 0.3; });
        top = 4; noAcc = true;
        break;
      }
      case 'vane': {
        // the champion: crown, mantle, an orb that shifts with his element
        part(cyl(0.85, 1.15, 2.2, 10), C, [0, 1.15, 0]);
        part(box(1.9, 0.5, 1.0), dark(C, 0.7), [0, 2.2, 0]);
        part(sphere(0.7), '#e8d5c4', [0, 2.85, 0]);
        eyes(2.95, 0.6, 0.24, 0.14, { angry: true });
        for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; part(cone(0.13, 0.45, 6), '#ffd166', [Math.cos(a) * 0.5, 3.6, Math.sin(a) * 0.5]); }
        part(torus(0.52, 0.08), '#ffd166', [0, 3.42, 0], { rot: [Math.PI / 2, 0, 0] });
        const cape = pivot([0, 2.4, -0.55]);
        part(box(1.8, 2.3, 0.1), '#2b0a4a', [0, -1.1, 0], { parent: cape });
        dangle(cape, 'x', 1.4, 0.1, 0.07, 0.12);
        const orb = part(sphere(0.38), EC, [1.25, 2.0, 0.6], { glow: true, outline: 0.15 });
        anim.push((f, m) => { orb.position.y = 2.0 + Math.sin(f * 0.08) * 0.2; orb.position.z = 0.6 - m.lagF * 0.5; });
        top = 4.0; noAcc = true;
        break;
      }
      case 'sifter': {
        // floating bog jelly with trailing tentacles
        const g = pivot([0, 1.8, 0]);
        part(sphere(1.2, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), C, [0, 0, 0], { parent: g, mat: { transparent: true, opacity: 0.85 } });
        part(cyl(1.2, 1.2, 0.1, 24), dark(C, 0.7), [0, 0, 0], { parent: g });
        part(sphere(0.4), '#f1ffb0', [0, 0.45, 0], { parent: g, glow: true, outline: false });
        eyes(0.55, 0.95, 0.35, 0.17, { parent: g });
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          const t = pivot([Math.cos(a) * 0.8, -0.05, Math.sin(a) * 0.8], g);
          part(cone(0.12, 1.3, 6), C, [0, -0.65, 0], { parent: t, rot: [Math.PI, 0, 0] });
          dangle(t, 'x', 0.9, 0.25, 0.08 + i * 0.01);
          anim.push((f) => (t.rotation.z = Math.sin(f * 0.09 + i) * 0.25));
        }
        anim.push((f) => { g.position.y = 1.8 + (easeInOut((Math.sin(f * 0.05) + 1) / 2) - 0.5) * 0.5; const p = 1 + Math.sin(f * 0.1) * 0.06; g.scale.set(p, 2 - p, p); });
        top = 3.1; noAcc = true;
        break;
      }
      case 'tidecaller': {
        // tide mage in a shell with a trident
        part(sphere(1.15), C, [0, 1.15, -0.2], { scale: [1.1, 1, 1.05] });
        for (let i = 0; i < 4; i++) part(torus(0.95 - i * 0.18, 0.07), light(C, 0.4), [0, 1.3 + i * 0.12, -0.75 - i * 0.06], { outline: 0.1 });
        part(sphere(0.6), '#d9c4a8', [0, 2.2, 0.35]);
        eyes(2.3, 0.85, 0.22, 0.14);
        const tri = pivot([1.1, 1.0, 0.4]);
        part(cyl(0.06, 0.06, 2.6, 6), '#c8a26b', [0, 0.9, 0], { parent: tri, outline: 0.25 });
        for (let i = -1; i <= 1; i++) part(cone(0.08, 0.45, 6), EC, [i * 0.2, 2.35, 0], { parent: tri, glow: true });
        anim.push((f, m) => { tri.rotation.z = -0.15 + Math.sin(f * 0.05) * 0.08; tri.rotation.x = m.lagF * -0.4; });
        feet(0.15, 0.6, 0.35);
        top = 3.0;
        elemAcc(2.8, { none: true });
        noAcc = true;
        break;
      }
      case 'gardener': {
        // a walking flowerpot with a carnivorous bloom on top
        part(cyl(1.15, 0.85, 1.6, 14), '#b5651d', [0, 0.95, 0]);
        part(torus(1.1, 0.15), '#c97b3a', [0, 1.75, 0], { rot: [Math.PI / 2, 0, 0] });
        part(cyl(1.0, 1.0, 0.1, 16), '#3a2a1a', [0, 1.75, 0], { outline: false });
        eyes(1.05, 0.95, 0.38, 0.18);
        const stem = pivot([0, 1.75, 0]);
        part(cyl(0.12, 0.15, 1.3, 8), '#2d6a4f', [0, 0.65, 0], { parent: stem });
        const bloom = pivot([0, 1.35, 0], stem);
        for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; part(sphere(0.45), C, [Math.cos(a) * 0.55, 0, Math.sin(a) * 0.55], { parent: bloom, scale: [1, 0.35, 0.6], rot: [0, -a, 0.4] }); }
        part(sphere(0.32), '#ffd166', [0, 0.05, 0], { parent: bloom, glow: true });
        anim.push((f, m) => { stem.rotation.x = m.lagF * -0.6 + Math.sin(f * 0.05) * 0.1; bloom.rotation.y = f * 0.02; });
        for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI * 2 + 0.4; const v = pivot([Math.cos(a) * 1.0, 1.8, Math.sin(a) * 1.0]); part(cone(0.07, 0.7, 6), '#52b788', [0, -0.35, 0], { parent: v, rot: [Math.PI, 0, 0] }); dangle(v, 'z', 0.4, 0.2, 0.07 + i * 0.01); }
        top = 4; noAcc = true;
        break;
      }
      case 'auditor': {
        // hex-ink ledger mage riding a floating book
        const g = pivot([0, 0.5, 0]);
        part(box(2.0, 0.3, 1.4), '#5a189a', [0, 0, 0], { parent: g });
        part(box(1.9, 0.22, 1.3), '#f1e3d3', [0, 0.2, 0], { parent: g, outline: 0.03 });
        part(cyl(0.7, 0.95, 1.6, 10), C, [0, 1.1, 0], { parent: g });
        part(sphere(0.6), '#d9d2c4', [0, 2.2, 0], { parent: g });
        part(torus(0.2, 0.04), '#ffd166', [0.22, 2.25, 0.52], { parent: g, outline: false });
        eyes(2.25, 0.5, 0.22, 0.12, { parent: g });
        witchHat(2.65, 0.45, '#2b2140', '#a66bff', g);
        for (let i = 0; i < 3; i++) {
          const page = part(box(0.45, 0.6, 0.03), '#f1e3d3', [0, 0, 0], { outline: 0.1 });
          anim.push((f) => { const a = f * 0.04 + i * 2.1; page.position.set(Math.cos(a) * 1.6, 2.0 + Math.sin(a * 1.5) * 0.3, Math.sin(a) * 1.6); page.rotation.y = -a; page.rotation.z = Math.sin(f * 0.1 + i) * 0.3; });
        }
        anim.push((f) => { g.position.y = 0.5 + (easeInOut((Math.sin(f * 0.05) + 1) / 2) - 0.5) * 0.3; g.rotation.z = Math.sin(f * 0.04) * 0.05; });
        top = 4.2; noAcc = true;
        break;
      }
      case 'rimeback': {
        // glacier beast: hunched shell of ice over a shaggy body
        part(sphere(1.2), C, [0, 1.1, 0], { scale: [1.3, 0.95, 1.2] });
        for (let i = 0; i < 7; i++) { const a = (i / 7) * Math.PI - Math.PI / 2; part(octa(0.38), '#e0f7ff', [Math.sin(a) * 1.0, 1.85 + Math.cos(a) * 0.2, -0.2 - Math.cos(a) * 0.3], { scale: [0.6, 1.7, 0.6], rot: [-0.4, 0, Math.sin(a) * -0.6] }); }
        const head = pivot([0, 1.1, 1.2]);
        part(sphere(0.6), dark(C, 0.85), [0, 0, 0.1], { parent: head, scale: [1.1, 0.9, 1] });
        eyes(0.15, 0.55, 0.25, 0.13, { parent: head, angry: true });
        for (const s of [-1, 1]) part(cone(0.1, 0.5, 6), '#ffffff', [s * 0.32, -0.3, 0.45], { parent: head, rot: [Math.PI * 0.9, 0, 0] });
        anim.push((f, m) => { head.rotation.x = Math.sin(f * 0.1) * 0.08 * m.walk + m.lagF * -0.3; head.position.z = 1.2 - m.hit * 0.3; });
        for (let i = 0; i < 4; i++) { const leg = pivot([(i < 2 ? -1 : 1) * 0.9, 0.45, (i % 2 ? -1 : 1) * 0.6]); part(cyl(0.22, 0.26, 0.7, 8), dark(C, 0.7), [0, -0.2, 0], { parent: leg }); anim.push((f, m) => (leg.rotation.x = Math.sin(f * 0.15 + i * 1.6) * 0.4 * m.walk)); }
        top = 2.6; noAcc = true;
        break;
      }
      default: {
        part(sphere(1), C, [0, 0.9, 0]);
        eyes(1.0, 0.9, 0.3, 0.2);
      }
    }
    if (!noAcc) elemAcc(top);

    root.userData.update = (f, e, m) => { for (const a of anim) a(f, m || NO_MOTION, e); };
    return root;
  }
  const NO_MOTION = { walk: 0, lagF: 0, lagUp: 0, hit: 0, hopSquash: 0 };

  KD.buildEnemyModel = build;

  // ---------------------------------------------------------- engine hooks
  const S = 0.1; // engine: sim px -> world units

  function elementNow(e) {
    if (KD.Elemental) return KD.Elemental.elementOf(e);
    return e.element !== undefined ? e.element : e.def && e.def.element;
  }

  function buildEnemyMesh(THREE, e, R) {
    const grp = new THREE.Group();
    const body = new THREE.Group(); // hops, tumbles
    grp.add(body);
    const sq = new THREE.Group(); // squash and stretch
    body.add(sq);
    const holder = new THREE.Group(); // faces +X (grp turns toward travel)
    holder.rotation.y = Math.PI / 2;
    sq.add(holder);
    const el = elementNow(e);
    const model = build(THREE, e.type, e.color, el);
    const k = (e.radius || 11) * S;
    model.scale.setScalar(k);
    holder.add(model);
    const shadow = new THREE.Mesh(new THREE.CircleGeometry(k * 1.15, 18), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35, depthWrite: false }));
    shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.05;
    grp.add(shadow);
    const bubble = new THREE.Mesh(new THREE.SphereGeometry(k * 1.9, 18, 12), new THREE.MeshBasicMaterial({ color: 0x7ad7ff, transparent: true, opacity: 0.25, depthWrite: false }));
    bubble.position.y = k * 1.1; bubble.visible = false;
    body.add(bubble);
    if (e.elite) {
      const crown = new THREE.Group();
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        const c = new THREE.Mesh(new THREE.ConeGeometry(k * 0.12, k * 0.4, 5), new THREE.MeshBasicMaterial({ color: 0xffd166 }));
        c.position.set(Math.cos(a) * k * 0.35, 0, Math.sin(a) * k * 0.35);
        crown.add(c);
      }
      crown.position.y = k * 3.1;
      sq.add(crown);
    }
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.95, 1, 40), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.3, side: THREE.DoubleSide, depthWrite: false }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.08; ring.visible = false;
    grp.add(ring);
    Object.assign(grp.userData, { body, sq, holder, model, shadow, bubble, ring, k, phase: e.phase || 0, enraged: !!e.enraged, el, THREE, m: { walk: 0, lagF: 0, lagUp: 0, hit: 0, hopSquash: 0 } });
    return grp;
  }

  const AURA_COLORS = { healAura: 0x6fe3d1, weightAura: 0x5a6378, hasteAura: 0xffd166, shieldAura: 0x00bbf9, jamAura: 0xd14fd1, frost: 0xbde0fe, undertow: 0x90e0ef };

  function animateEnemy(obj, e, frame) {
    const u = obj.userData;
    if (!u.body) return;
    // boss changed phase, got enraged or changed element: rebuild the model
    const el = elementNow(e);
    if ((e.phase || 0) !== u.phase || !!e.enraged !== u.enraged || el !== u.el) {
      u.holder.remove(u.model);
      u.model = build(u.THREE, e.type, e.color, el);
      u.model.scale.setScalar(u.k);
      u.holder.add(u.model);
      u.phase = e.phase || 0; u.enraged = !!e.enraged; u.el = el;
      u.sqSV = (u.sqSV || 0) + 0.35; // pop on transformation
    }
    const k = (e.radius || 11) * S;
    if (Math.abs(k - u.model.scale.x) > 0.01) u.model.scale.setScalar(k);
    const m = u.m;

    // ---- motion state for follow-through
    const launched = e.hitstun > 0;
    const vel = Math.hypot(e.vx || 0, e.vy || 0);
    const walking = !launched && !e.stun && !e.freeze && !e.falling && !e.burrowed;
    m.walk = spring(m, 'walkS', walking ? 1 : 0, 0.08, 0.7);
    // lagF: forward lean of dangling parts (positive = swept back); lags speed changes
    const forward = launched ? clamp(vel * 0.12, 0, 1.2) : walking ? (e.dashing ? 0.9 : 0.25) : 0;
    m.lagF = spring(m, 'lagFS', forward, 0.06, 0.82);
    m.lagUp = spring(m, 'lagUpS', launched ? 0.6 : 0, 0.05, 0.85);
    // hit flinch: kick on every % increase, then settle
    const pct = e.percent || 0;
    if (u.lastPct != null && pct > u.lastPct + 0.5) {
      const amt = Math.min(1, (pct - u.lastPct) / 12);
      m.hitV = (m.hitV || 0) + 0.35 * amt + 0.1;
      u.sqSV = (u.sqSV || 0) - 0.25 * amt - 0.08;
    }
    u.lastPct = pct;
    m.hit = spring(m, 'hitS', 0, 0.2, 0.7);
    m.hopSquash = e.hop ? Math.max(0, 1 - e.hop * 3) * (e.hop < 0.35 ? 1 : 0) : 0;

    if (u.model.userData.update) u.model.userData.update(frame + (e.uid || 0) * 7, e, m);

    // ---- height: hops, hover, flight
    let h = 0;
    if (launched) h = Math.min(6, e.hitstun * 0.12);
    else if (e.hop) h = e.hop * k * 1.6;
    else if (e.hovering) h = k * 1.2 + (easeInOut((Math.sin(frame * 0.06) + 1) / 2) - 0.5) * 0.4;
    u.body.position.y = spring(u, 'hS', h, 0.3, 0.6);

    // ---- squash and stretch (volume preserving)
    let target = 1;
    if (launched) target = 1 + clamp(vel * 0.035, 0, 0.45); // stretch in flight
    else if (e.hop) target = 1 + (e.hop > 0.1 ? 0.18 : -0.2); // anticipation, then stretch
    else if (walking) target = 1 - Math.abs(Math.sin(frame * 0.2 + (e.uid || 0))) * 0.05; // step squash
    // landing: the frame hitstun ends, squash hard and let it spring back
    if (u.wasLaunched && !launched) u.sqSV = (u.sqSV || 0) - 0.4;
    if (u.wasHop && !e.hop) u.sqSV = (u.sqSV || 0) - 0.18;
    u.wasLaunched = launched; u.wasHop = !!e.hop;
    const s = spring(u, 'sqS', target, 0.22, 0.72);
    const w = 1 / Math.sqrt(clamp(s, 0.4, 2));
    u.sq.scale.set(w, s, w);

    // ---- orientation: face travel with eased turning; tumble in flight
    let dir;
    if (launched && vel > 0.3) dir = Math.atan2(e.vy, e.vx);
    else if (KD.Game && KD.Game.state && KD.Game.state()) { const d = KD.Game.state().ctx.pathDirAt(e.pathDist); dir = Math.atan2(d.y, d.x); }
    if (dir !== undefined) {
      if (u.dir === undefined) u.dir = dir;
      let dd = Math.atan2(Math.sin(dir - u.dir), Math.cos(dir - u.dir));
      u.dirV = ((u.dirV || 0) + dd * 0.12) * 0.7;
      u.dir += u.dirV;
      obj.rotation.y = -u.dir;
    }
    if (launched) { u.body.rotation.z += 0.12 + vel * 0.02; u.body.rotation.x = Math.sin(frame * 0.3) * 0.3; }
    else {
      // settle out of the tumble with an eased spring (and a little overshoot)
      // ease out of the tumble: each frame closes 20% of the remaining turn
      const zr = Math.atan2(Math.sin(u.body.rotation.z), Math.cos(u.body.rotation.z));
      u.body.rotation.z = zr * 0.8;
      u.body.rotation.x *= 0.8;
      if (e.dashing) u.body.rotation.x = -0.25;
      if (e.stun > 0 && !e.freeze) u.body.rotation.z = Math.sin(frame * 0.25) * 0.12; // dizzy wobble
    }
    // flinch tilts the body back from the hit
    u.sq.rotation.z = m.hit * 0.5;

    // ---- fading and burrowing
    obj.visible = true;
    const ghost = e.faded ? 0.25 : 1;
    if (u.ghost !== ghost) {
      u.model.traverse((mm) => { if (mm.material && !mm.material.side) { mm.material = mm.material.clone(); mm.material.transparent = ghost < 1 || mm.material.transparent; mm.material.opacity = ghost; } });
      u.ghost = ghost;
    }
    u.holder.visible = !e.burrowed && !(e.invuln > 0 && !e.faded && !e.burrowed && (frame >> 2) % 2);
    u.shadow.scale.setScalar(e.burrowed ? 1.4 : 1 - Math.min(0.5, h * 0.08));
    u.shadow.material.color.setHex(e.burrowed ? 0x5d4037 : 0x000000);
    u.shadow.material.opacity = e.burrowed ? 0.9 : 0.35;
    u.shadow.visible = !e.falling;

    const sh = e.shield;
    u.bubble.visible = !!(sh && sh.hp > 0 && !e.burrowed);
    if (sh && sh.max) {
      const want = 0.6 + 0.4 * (sh.hp / sh.max);
      u.bubble.scale.setScalar(spring(u, 'bub', want, 0.2, 0.6));
      u.bubble.material.opacity = e.reflecting ? 0.45 : 0.25;
    }

    // aura ring on the ground
    const t = e.traits || {};
    const auraKey = Object.keys(AURA_COLORS).find((key) => t[key] && t[key].radius);
    if (auraKey) {
      const r = t[auraKey].radius * S;
      u.ring.visible = true;
      const pulse = e.pulse ? 1 - easeInOut(e.pulse / 40) * 0.3 : 1;
      u.ring.scale.setScalar(r * pulse);
      u.ring.material.color.setHex(AURA_COLORS[auraKey]);
      u.ring.material.opacity = e.pulse ? 0.6 : 0.25;
    } else u.ring.visible = false;
  }

  KD.buildEnemyMesh = buildEnemyMesh;
  KD.animateEnemy = animateEnemy;
})();

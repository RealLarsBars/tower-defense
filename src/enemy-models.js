// Knockout Defense: cel-shaded 3D models for every enemy, built from
// primitives (no asset files). Needs Three.js.
//
//   KD.buildEnemyModel(THREE, typeId, color?)  -> THREE.Group facing +Z, body radius ~1
//   KD.buildEnemyMesh(THREE, e, R)             engine hook: sized, facing +X, with shadow/shield
//   KD.animateEnemy(obj, e, frame, R)          engine hook: wobble, hops, tumble, phases
// All designs are original.

(function () {
  const KD = (window.KD = window.KD || {});

  function build(THREE, typeId, colorOverride) {
    const def = (KD.ENEMIES && KD.ENEMIES[typeId]) || { color: '#7bd389' };

    // ---- toon helpers
    if (!build._grad) {
      const data = new Uint8Array([70, 70, 70, 255, 160, 160, 160, 255, 255, 255, 255, 255]);
      const tex = new THREE.DataTexture(data, 3, 1, THREE.RGBAFormat);
      tex.minFilter = tex.magFilter = THREE.NearestFilter;
      tex.generateMipmaps = false;
      tex.needsUpdate = true;
      build._grad = tex;
      build._outline = new THREE.MeshBasicMaterial({ color: 0x15151c, side: THREE.BackSide });
    }
    const mats = {};
    const toon = (color, extra) => {
      const key = color + JSON.stringify(extra || {});
      return mats[key] || (mats[key] = new THREE.MeshToonMaterial(Object.assign({ color, gradientMap: build._grad }, extra)));
    };
    const root = new THREE.Group();
    const anim = [];

    // part(geometry, color, position, opts) -> mesh with an inverted-hull outline
    function part(geo, color, pos, o) {
      o = o || {};
      const m = new THREE.Mesh(geo, toon(color, o.mat));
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
    const sphere = (r, w, h) => new THREE.SphereGeometry(r, w || 24, h || 16);
    const box = (x, y, z) => new THREE.BoxGeometry(x, y, z, 1, 1, 1);
    const cyl = (rt, rb, h, s) => new THREE.CylinderGeometry(rt, rb, h, s || 20);
    const cone = (r, h, s) => new THREE.ConeGeometry(r, h, s || 16);
    const torus = (r, t, a) => new THREE.TorusGeometry(r, t, 10, 28, a);
    const C = colorOverride || def.color;
    const dark = (hex, k) => '#' + new THREE.Color(hex).multiplyScalar(k || 0.6).getHexString();
    const light = (hex) => '#' + new THREE.Color(hex).lerp(new THREE.Color('#ffffff'), 0.5).getHexString();

    function eyes(y, z, spread, size, opt) {
      opt = opt || {};
      for (const s of [-1, 1]) {
        const w = part(sphere(size, 14, 10), '#ffffff', [s * spread, y, z], { outline: 0.12, scale: [1, opt.tall ? 1.3 : 1, 0.6] });
        part(sphere(size * 0.5, 10, 8), '#111111', [0, 0, size * 0.75], { outline: false, parent: w, scale: [1, 1, 0.7] });
        if (opt.angry) part(box(size * 2.2, size * 0.45, size * 0.4), '#111111', [s * spread, y + size * 1.15, z + size * 0.2], { outline: false, rot: [0, 0, s * -0.45] });
      }
    }
    function feet(y, spread, size, color) {
      for (const s of [-1, 1]) part(sphere(size, 12, 8), color || dark(C), [s * spread, y, 0.1], { scale: [1, 0.6, 1.3] });
    }
    function bob(obj, amp, speed, base) {
      base = base == null ? obj.position.y : base;
      anim.push((f) => (obj.position.y = base + Math.sin(f * speed) * amp));
    }
    function spin(obj, speed, axis) {
      anim.push((f) => (obj.rotation[axis || 'y'] = f * speed));
    }

    switch (typeId) {
      case 'blob': case 'bit': {
        const b = part(sphere(1), C, [0, 0.85, 0], { scale: [1.05, 0.85, 1] });
        eyes(1.0, 0.92, 0.32, 0.2);
        feet(0.12, 0.45, 0.25);
        anim.push((f) => b.scale.set(1.05 + Math.sin(f * 0.15) * 0.05, 0.85 - Math.sin(f * 0.15) * 0.05, 1));
        break;
      }
      case 'brick': {
        part(new THREE.BoxGeometry(1.9, 1.6, 1.5), C, [0, 1.1, 0]);
        part(box(1.95, 0.25, 1.55), dark(C, 0.75), [0, 0.55, 0], { outline: 0.04 });
        eyes(1.3, 0.76, 0.4, 0.2, { angry: true });
        for (const s of [-1, 1]) part(box(0.5, 0.4, 0.6), dark(C), [s * 0.55, 0.2, 0]);
        break;
      }
      case 'bouncer': {
        const top = new THREE.Group(); root.add(top);
        part(sphere(0.85), C, [0, 1.7, 0], { parent: top });
        for (let i = 0; i < 4; i++) part(torus(0.4, 0.09), '#8d99ae', [0, 0.25 + i * 0.22, 0], { rot: [Math.PI / 2, 0, 0], outline: 0.15 });
        eyes(1.85, 0.68, 0.3, 0.19);
        anim.push((f) => (top.position.y = Math.abs(Math.sin(f * 0.08)) * 0.4));
        break;
      }
      case 'guard': case 'warden': {
        const big = typeId === 'warden';
        part(cyl(0.95, 1.05, 1.8, 6), C, [0, 1.0, 0]);
        part(cyl(0.7, 0.95, 0.4, 6), dark(C, 0.8), [0, 2.1, 0]);
        eyes(1.4, 0.88, 0.32, 0.2);
        const sh = part(cyl(0.75, 0.75, 0.15, 24), '#a8dadc', [1.05, 0.95, 0.65], { rot: [Math.PI / 2, 0, -0.9], mat: { transparent: true, opacity: 0.85 } });
        part(torus(0.75, 0.07), '#f1faee', [0, 0.08, 0], { parent: sh, rot: [Math.PI / 2, 0, 0], outline: false });
        if (big) {
          sh.visible = false;
          const ring = new THREE.Group(); ring.position.y = 1.2; root.add(ring);
          for (let i = 0; i < 6; i++) {
            const a = ((i + 0.5) / 6) * Math.PI * 2;
            part(box(0.7, 1.0, 0.12), '#90e0ef', [Math.sin(a) * 1.9, 0, Math.cos(a) * 1.9], { parent: ring, rot: [0, a, 0], mat: { transparent: true, opacity: 0.85 } });
          }
          part(cone(0.3, 0.6, 6), '#ffd166', [0, 2.6, 0]);
          spin(ring, 0.02);
        }
        break;
      }
      case 'floater': {
        const g = new THREE.Group(); root.add(g);
        part(sphere(1), C, [0, 1.8, 0], { parent: g, scale: [0.9, 1.05, 0.9] });
        part(cone(0.15, 0.25, 8), dark(C), [0, 0.72, 0], { parent: g, rot: [Math.PI, 0, 0] });
        part(cyl(0.025, 0.025, 0.7, 6), '#555555', [0, 0.3, 0], { parent: g, outline: false });
        part(sphere(0.18), light(C), [-0.35, 2.3, 0.6], { parent: g, outline: false });
        eyes(1.85, 0.82, 0.3, 0.19);
        bob(g, 0.15, 0.06, 0);
        break;
      }
      case 'armored': case 'ironclad': {
        const iron = typeId === 'ironclad';
        part(sphere(1.2, 24, 16, 0), C, [0, 0.6, 0], { scale: [1, 0.85, 1] });
        for (let i = 0; i < 3; i++) part(torus(1.05 - i * 0.25, 0.07), dark(C, 0.7), [0, 0.95 + i * 0.3, 0], { rot: [Math.PI / 2, 0, 0], outline: 0.1 });
        part(sphere(0.45), '#e9c46a', [0, 0.95, 1.05], { scale: [1, 0.9, 0.8] });
        eyes(1.0, 1.35, 0.16, 0.11);
        feet(0.1, 0.7, 0.3, dark(C));
        if (iron) {
          part(box(1.4, 1.9, 0.2), '#495867', [1.3, 1.1, 0.9], { rot: [0, 0.75, 0] });
          part(box(0.22, 1.5, 0.05), '#ffd166', [1.37, 1.1, 0.98], { rot: [0, 0.75, 0], outline: false });
          part(cone(0.25, 0.9, 6), '#e63946', [0, 2.3, -0.2]);
        }
        break;
      }
      case 'sprinter': {
        const g = new THREE.Group(); root.add(g);
        part(sphere(0.8), C, [0, 1.0, 0], { parent: g, scale: [0.9, 0.95, 1.25] });
        for (let i = 0; i < 3; i++) part(cone(0.2, 0.9, 8), dark(C, 0.75), [0, 1.55 - i * 0.25, -0.35 - i * 0.3], { parent: g, rot: [-1.9, 0, 0] });
        for (const s of [-1, 1]) part(cone(0.15, 0.6, 8), dark(C, 0.75), [s * 0.72, 0.95, -0.4], { parent: g, rot: [-1.8, 0, s * 0.6] });
        eyes(1.15, 0.9, 0.26, 0.17, { angry: true });
        feet(0.15, 0.35, 0.2);
        anim.push((f) => (g.rotation.z = Math.sin(f * 0.3) * 0.05));
        break;
      }
      case 'mender': {
        part(sphere(1), C, [0, 1.0, 0], { scale: [1, 0.95, 0.9] });
        part(box(0.75, 0.22, 0.1), '#ffffff', [0, 0.85, 0.9], { outline: 0.15 });
        part(box(0.22, 0.75, 0.1), '#ffffff', [0, 0.85, 0.9], { outline: 0.15 });
        const halo = part(torus(0.5, 0.06), '#fff3b0', [0, 2.2, 0], { rot: [Math.PI / 2, 0, 0], outline: 0.2 });
        bob(halo, 0.06, 0.08);
        eyes(1.35, 0.78, 0.3, 0.16);
        feet(0.12, 0.45, 0.22);
        break;
      }
      case 'anchor': {
        part(cyl(0.9, 1.15, 1.9, 24), C, [0, 1.0, 0]);
        part(cyl(0.2, 0.2, 0.9), '#e0e1dd', [0, 0.85, 1.05], { outline: 0.1 });
        part(torus(0.35, 0.08, Math.PI), '#e0e1dd', [0, 0.55, 1.05], { rot: [0, 0, Math.PI], outline: 0.15 });
        part(torus(0.14, 0.06), '#e0e1dd', [0, 1.38, 1.05], { outline: 0.2 });
        eyes(1.6, 0.95, 0.32, 0.17);
        for (let i = 0; i < 3; i++) part(torus(0.12, 0.04), '#8d99ae', [0.95, 0.25 - i * 0.0, -0.5 - i * 0.22], { rot: [0, i % 2 ? Math.PI / 2 : 0, 0], outline: 0.2 });
        break;
      }
      case 'splitter': case 'rubber': {
        const big = typeId === 'rubber';
        const g = new THREE.Group(); root.add(g);
        part(sphere(0.85), C, [-0.45, 0.85, 0], { parent: g });
        part(sphere(0.85), C, [0.45, 0.85, 0], { parent: g });
        part(sphere(0.8), C, [0, 1.55, 0], { parent: g });
        part(torus(0.5, 0.04), dark(C, 0.5), [0, 1.15, 0.65], { rot: [0, 0, 0], outline: false, scale: [1, 0.15, 1] });
        if (big) {
          part(sphere(0.25), light(C), [-0.3, 2.0, 0.55], { parent: g, outline: false });
          for (const s of [-1, 1]) for (let i = 0; i < 3; i++) part(torus(0.2, 0.06), '#adb5bd', [s * 0.55, 0.1 + i * 0.12 - 0.05, 0], { rot: [Math.PI / 2, 0, 0], outline: 0.2 });
        }
        eyes(1.6, 0.75, 0.28, 0.17, { angry: big });
        anim.push((f) => g.scale.set(1 + Math.sin(f * 0.12) * 0.06, 1 - Math.sin(f * 0.12) * 0.06, 1));
        break;
      }
      case 'berserker': case 'ember': {
        const boss = typeId === 'ember';
        const body = part(sphere(1), C, [0, 1.1, 0]);
        const n = boss ? 14 : 10;
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2;
          const v = new THREE.Vector3(Math.cos(a), 0.35 * Math.sin(i * 2.4), Math.sin(a)).normalize();
          const c = part(cone(0.22, 0.6, 8), dark(C, 0.6), [v.x * 1.05, 1.1 + v.y * 1.05, v.z * 1.05]);
          c.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), v);
        }
        eyes(1.3, 0.85, 0.33, 0.19, { angry: true });
        feet(0.15, 0.5, 0.28);
        if (boss) {
          const flame = new THREE.Group(); flame.position.y = 2.1; root.add(flame);
          const fl = [['#ffba08', 0.55, 1.2], ['#f48c06', 0.4, 1.5], ['#fff3b0', 0.2, 0.9]];
          fl.forEach(([c, r, h], i) => part(cone(r, h, 10), c, [0, h / 2 - 0.1, 0.05 * i], { parent: flame, outline: i === 0 ? 0.08 : false }));
          anim.push((f) => flame.scale.set(1, 1 + Math.sin(f * 0.3) * 0.12, 1));
        }
        break;
      }
      case 'shade': {
        const pts = [];
        pts.push(new THREE.Vector2(0.8, 0.0), new THREE.Vector2(1.0, 0.3));
        for (let i = 0; i <= 12; i++) { const a = Math.PI / 2 - (i / 12) * Math.PI / 2; pts.push(new THREE.Vector2(Math.sin(a) * 0.95 + 0.001, 1.2 + Math.cos(a) * 1.0)); }
        const g = new THREE.Group(); root.add(g);
        part(new THREE.LatheGeometry(pts, 24), C, [0, 0.3, 0], { parent: g, mat: { transparent: true, opacity: 0.9 } });
        for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; part(cone(0.22, 0.45, 8), C, [Math.cos(a) * 0.7, 0.15, Math.sin(a) * 0.7], { parent: g, rot: [Math.PI, 0, 0], mat: { transparent: true, opacity: 0.85 } }); }
        eyes(1.7, 0.83, 0.3, 0.2, { tall: true });
        bob(g, 0.15, 0.05, 0.2);
        break;
      }
      case 'mole': {
        part(new THREE.SphereGeometry(1.2, 24, 16, 0, Math.PI * 2, 0, Math.PI / 2), '#6d4c41', [0, 0, 0], { scale: [1.3, 0.35, 1.3] });
        part(sphere(0.95), C, [0, 0.75, 0], { scale: [1, 0.9, 1] });
        part(sphere(0.22), '#ff8fab', [0, 0.75, 0.95]);
        for (const s of [-1, 1]) for (let i = 0; i < 3; i++) part(cone(0.07, 0.3, 6), '#f1faee', [s * (0.55 + i * 0.1), 0.35, 0.85 - i * 0.05], { rot: [Math.PI / 2.5, 0, 0], outline: 0.2 });
        eyes(1.2, 0.75, 0.3, 0.12);
        break;
      }
      case 'mirror': {
        const g = new THREE.Group(); g.position.y = 1.4; root.add(g);
        part(new THREE.OctahedronGeometry(1.05, 0), C, [0, 0, 0], { parent: g, scale: [0.85, 1.2, 0.85], mat: { flatShading: true } });
        const ring = part(torus(1.3, 0.05), '#ffffff', [0, -0.2, 0], { parent: g, rot: [1.15, 0.35, 0], outline: 0.2 });
        eyes(1.55, 0.6, 0.24, 0.15);
        spin(ring, 0.03, 'z');
        bob(g, 0.1, 0.06);
        break;
      }
      case 'ferry': {
        const pts = [];
        for (let i = 0; i <= 10; i++) { const t = i / 10; pts.push(new THREE.Vector2(0.95 + Math.sin(t * Math.PI) * 0.22, t * 1.9)); }
        part(new THREE.LatheGeometry(pts, 24), C, [0, 0.1, 0]);
        for (const y of [0.45, 1.6]) part(torus(1.1, 0.06), '#6c584c', [0, y, 0], { rot: [Math.PI / 2, 0, 0], outline: 0.1 });
        part(cyl(0.95, 0.95, 0.06), dark(C, 0.5), [0, 2.0, 0], { outline: false });
        [[-0.45, 0.1], [0.4, 0.2], [0, -0.4]].forEach(([x, z], i) => {
          const p = part(sphere(0.35), '#7bd389', [x, 2.15, z]);
          for (const s of [-1, 1]) part(sphere(0.07, 8, 6), '#111111', [s * 0.12, 0.1, 0.3], { parent: p, outline: false });
          bob(p, 0.08, 0.1 + i * 0.03, 2.15);
        });
        eyes(1.05, 1.14, 0.32, 0.18);
        break;
      }
      case 'popper': {
        part(sphere(1), C, [0, 1.05, 0]);
        part(cyl(0.25, 0.3, 0.3), '#3d405b', [0.35, 2.0, 0], { rot: [0, 0, -0.35] });
        const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(0.45, 2.1, 0), new THREE.Vector3(0.7, 2.5, 0), new THREE.Vector3(1.0, 2.55, 0.1)]);
        part(new THREE.TubeGeometry(curve, 10, 0.05, 6), '#3d405b', null, { outline: 0.25 });
        const spark = part(new THREE.OctahedronGeometry(0.16), '#ffd60a', [1.03, 2.58, 0.1], { outline: 0.15 });
        spin(spark, 0.2, 'z');
        eyes(1.2, 0.85, 0.3, 0.18);
        feet(0.12, 0.45, 0.24);
        break;
      }
      case 'jammer': {
        part(box(1.4, 1.3, 1.2), C, [0, 0.95, 0]);
        part(box(1.0, 0.5, 0.1), '#22223b', [0, 0.85, 0.62], { outline: false });
        for (let i = 0; i < 3; i++) part(box(0.18, 0.08 + i * 0.1, 0.05), '#80ffdb', [-0.25 + i * 0.25, 0.75 + i * 0.05, 0.68], { outline: false });
        part(cyl(0.04, 0.04, 0.9, 6), '#333333', [0.3, 2.0, 0], { outline: false });
        const dish = part(new THREE.ConeGeometry(0.45, 0.3, 16, 1, true), '#e5e5e5', [-0.3, 1.85, 0], { rot: [-0.8, 0, 0.3], mat: { side: THREE.DoubleSide } });
        const ball = part(sphere(0.15), '#f72585', [0.3, 2.5, 0]);
        anim.push((f) => (ball.material = (f >> 4) % 2 ? toon('#ffffff') : toon('#f72585')));
        spin(dish, 0.03);
        eyes(1.35, 0.62, 0.32, 0.16);
        feet(0.15, 0.45, 0.25);
        break;
      }
      case 'chrome': {
        part(new THREE.DodecahedronGeometry(1.05, 0), C, [0, 1.15, 0], { mat: { flatShading: true } });
        part(new THREE.OctahedronGeometry(0.15), '#ffffff', [-0.45, 1.7, 0.75], { outline: false });
        eyes(1.25, 0.9, 0.3, 0.17);
        feet(0.12, 0.5, 0.25, '#6c757d');
        break;
      }
      case 'regenerator': {
        part(sphere(1), C, [0, 1.05, 0]);
        for (let i = 0; i < 2; i++) part(torus(1.0 - i * 0.12, 0.06), '#f9844a', [0, 0.75 - i * 0.0 + i * -0.25, 0], { rot: [Math.PI / 2 + 0.15, 0, 0], outline: 0.2 });
        part(torus(0.6, 0.06), '#f9844a', [0, 1.75, 0], { rot: [Math.PI / 2 - 0.2, 0, 0], outline: 0.2 });
        for (const s of [-1, 1]) part(cyl(0.04, 0.04, 1.4, 6), '#b08968', [s * 0.4, 2.1, -0.2], { rot: [0, 0, s * 0.5], outline: 0.3 });
        eyes(1.2, 0.85, 0.3, 0.17);
        feet(0.12, 0.45, 0.24);
        break;
      }
      case 'brute': case 'grumble': {
        const boss = typeId === 'grumble';
        part(box(2.4, 2.0, 1.6), C, [0, 1.5, 0]);
        part(box(1.0, 0.8, 0.9), dark(C, 0.85), [0, 2.85, 0.1]);
        for (const s of [-1, 1]) {
          part(cyl(0.3, 0.35, 1.2), dark(C, 0.85), [s * 1.45, 1.6, 0.2], { rot: [0, 0, s * 0.3] });
          part(sphere(0.6), boss ? '#ffd166' : light(C), [s * 1.7, 0.9, 0.45]);
          part(box(0.6, 0.7, 0.7), dark(C, 0.6), [s * 0.6, 0.35, 0]);
        }
        if (boss) {
          part(torus(1.25, 0.14), '#ffd166', [0, 1.0, 0], { rot: [Math.PI / 2, 0, 0], scale: [1, 0.68, 1], outline: 0.08 });
          part(cyl(0.3, 0.3, 0.1), '#e63946', [0, 1.0, 0.85], { rot: [Math.PI / 2, 0, 0] });
        }
        eyes(2.95, 0.58, 0.25, 0.15, { angry: true });
        break;
      }
      case 'hive': {
        for (let i = 0; i < 4; i++) part(cyl(1.0 - Math.abs(i - 1.3) * 0.22, 1.0 - Math.abs(i - 0.3) * 0.22, 0.55, 6), i % 2 ? C : dark(C, 0.85), [0, 0.35 + i * 0.5, 0], { outline: 0.05 });
        part(cyl(0.25, 0.25, 0.1, 6), '#3d2b1f', [0, 0.85, 0.9], { rot: [Math.PI / 2, 0, 0], outline: false });
        const orbit = new THREE.Group(); orbit.position.y = 1.4; root.add(orbit);
        for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI * 2; part(sphere(0.2), '#c3e88d', [Math.cos(a) * 1.5, Math.sin(i * 2) * 0.3, Math.sin(a) * 1.5], { parent: orbit }); }
        spin(orbit, 0.03);
        eyes(1.55, 0.85, 0.3, 0.18);
        break;
      }
      case 'duelist': {
        part(cone(0.9, 2.2, 3), C, [0, 1.2, 0], { rot: [0, Math.PI, 0] });
        part(sphere(0.55), '#f1faee', [0, 2.5, 0]);
        part(cone(0.6, 0.35, 16), '#22223b', [0, 2.95, 0]);
        part(cyl(0.75, 0.75, 0.05), '#22223b', [0, 2.8, 0]);
        const sword = new THREE.Group(); sword.position.set(1.0, 1.4, 0.4); root.add(sword);
        part(box(0.1, 1.8, 0.04), '#e9ecef', [0, 0.9, 0], { parent: sword, outline: 0.15 });
        part(box(0.45, 0.08, 0.1), '#ffd166', [0, 0, 0], { parent: sword });
        sword.rotation.z = -0.4;
        anim.push((f) => (sword.rotation.z = -0.4 + Math.sin(f * 0.07) * 0.15));
        eyes(2.55, 0.45, 0.2, 0.12, { angry: true });
        break;
      }
      case 'conductor': {
        const body = part(sphere(1.2), C, [0, 1.5, 0]);
        for (let i = 0; i < 5; i++) {
          const a = (i / 5) * Math.PI * 2 + Math.PI / 2;
          const v = new THREE.Vector3(Math.cos(a), Math.sin(a), 0);
          const c = part(cone(0.35, 0.8, 10), C, [v.x * 1.3, 1.5 + v.y * 1.3, 0]);
          c.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), v);
        }
        part(cyl(0.55, 0.55, 0.9), '#1b1b1e', [0, 3.35, 0]);
        part(cyl(0.85, 0.85, 0.08), '#1b1b1e', [0, 2.92, 0]);
        part(cyl(0.56, 0.56, 0.15), '#e63946', [0, 3.0, 0], { outline: false });
        const baton = new THREE.Group(); baton.position.set(1.4, 1.1, 0.6); root.add(baton);
        part(cyl(0.04, 0.04, 1.3, 6), '#ffffff', [0, 0.65, 0], { parent: baton, outline: 0.3 });
        anim.push((f) => (baton.rotation.z = -0.6 + Math.sin(f * 0.12) * 0.5));
        part(box(0.9, 0.3, 0.1), '#ffffff', [0, 0.9, 1.15], { outline: 0.15 });
        eyes(1.75, 1.05, 0.38, 0.2, { angry: true });
        break;
      }
      case 'gale': {
        const body = part(sphere(1.0), C, [0, 1.7, 0]);
        part(cone(0.85, 1.6, 16), C, [0, 0.6, 0], { rot: [Math.PI, 0, 0] });
        const rings = new THREE.Group(); rings.position.y = 1.5; root.add(rings);
        for (let i = 0; i < 3; i++) part(torus(1.4 + i * 0.25, 0.06, Math.PI * 1.3), '#caf0f8', [0, -0.5 + i * 0.5, 0], { parent: rings, rot: [Math.PI / 2 + 0.2, 0, i * 2], outline: 0.2 });
        spin(rings, 0.06);
        eyes(1.85, 0.85, 0.3, 0.2, { angry: true });
        bob(body, 0.1, 0.07);
        break;
      }
      case 'vane': {
        part(sphere(1.35), C, [0, 1.6, 0], { scale: [1, 1.05, 0.95] });
        part(torus(1.15, 0.18), '#9d0208', [0, 1.0, 0], { rot: [Math.PI / 2, 0, 0], outline: 0.08 });
        const star = new THREE.Shape();
        for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2 - Math.PI / 2, r = i % 2 ? 0.14 : 0.32; star[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, -Math.sin(a) * r); }
        part(new THREE.ExtrudeGeometry(star, { depth: 0.08, bevelEnabled: false }), '#ffffff', [0, 1.0, 1.1], { outline: 0.15 });
        part(cyl(0.85, 0.75, 0.45, 20), '#ffd166', [0, 3.05, 0]);
        for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; part(cone(0.15, 0.45, 8), '#ffd166', [Math.sin(a) * 0.75, 3.45, Math.cos(a) * 0.75]); part(sphere(0.08), '#ef476f', [Math.sin(a) * 0.86, 3.05, Math.cos(a) * 0.86], { outline: false }); }
        const cape = part(new THREE.PlaneGeometry(2.2, 2.4, 1, 4), '#9d0208', [0, 1.4, -1.0], { rot: [0.15, 0, 0], mat: { side: THREE.DoubleSide }, outline: false });
        for (const s of [-1, 1]) part(sphere(0.45), '#ffd166', [s * 1.45, 1.4, 0.3]);
        feet(0.2, 0.6, 0.38, '#6c584c');
        eyes(1.95, 1.2, 0.38, 0.2, { angry: true });
        break;
      }
      case 'sifter': {
        const g = new THREE.Group(); g.position.y = 1.2; root.add(g);
        part(new THREE.SphereGeometry(1.25, 24, 14, 0, Math.PI * 2, 0, Math.PI / 2), C, [0, 0.6, 0], { parent: g, scale: [1, 0.9, 1] });
        part(cyl(1.25, 1.1, 0.25, 24), dark(C, 0.8), [0, 0.55, 0], { parent: g });
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          const ten = part(cyl(0.09, 0.03, 1.4, 6), light(C), [Math.cos(a) * 0.8, -0.25, Math.sin(a) * 0.8], { parent: g, outline: 0.2 });
          anim.push((f) => (ten.rotation.z = Math.sin(f * 0.08 + i) * 0.25));
        }
        for (let i = 0; i < 5; i++) part(sphere(0.12), '#ffffff', [-0.6 + i * 0.3, 1.45 + Math.sin(i) * 0.1, 0.3], { parent: g, outline: false });
        eyes(2.1, 1.05, 0.38, 0.22, { angry: true });
        bob(g, 0.2, 0.05);
        break;
      }
      case 'tidecaller': {
        part(sphere(1.3, 24, 16), C, [0, 1.0, -0.2], { scale: [1, 0.8, 1] });
        for (let i = 0; i < 4; i++) part(torus(1.15 - i * 0.22, 0.07), dark(C, 0.6), [0, 1.2 + i * 0.22, -0.2], { rot: [Math.PI / 2, 0, 0], outline: 0.1 });
        part(sphere(0.6), '#e9f5db', [0, 1.1, 1.0], { scale: [1, 0.95, 0.8] });
        part(cone(0.35, 0.5, 8), '#e9f5db', [0, 1.65, 1.05], { rot: [0.3, 0, 0] });
        eyes(1.2, 1.45, 0.2, 0.12, { angry: true });
        const tri = new THREE.Group(); tri.position.set(1.4, 0.4, 0.6); root.add(tri);
        part(cyl(0.05, 0.05, 2.8, 6), '#f4a261', [0, 1.4, 0], { parent: tri, outline: 0.3 });
        for (const x of [-0.25, 0, 0.25]) part(cone(0.07, 0.4, 6), '#ffd166', [x, 2.95, 0], { parent: tri, outline: 0.2 });
        part(box(0.6, 0.08, 0.08), '#ffd166', [0, 2.75, 0], { parent: tri });
        anim.push((f) => (tri.rotation.z = Math.sin(f * 0.04) * 0.1));
        for (let i = 0; i < 3; i++) part(cone(0.12, 0.6, 6), '#ff8fab', [-0.9 + i * 0.25, 2.0 + (i % 2) * 0.1, -0.6], { rot: [0, 0, 0.3 - i * 0.3] });
        break;
      }
      case 'gardener': {
        part(cyl(1.1, 0.8, 1.4, 20), '#bc6c25', [0, 0.7, 0]);
        part(torus(1.1, 0.12), '#dda15e', [0, 1.4, 0], { rot: [Math.PI / 2, 0, 0], outline: 0.1 });
        part(sphere(0.95), C, [0, 1.8, 0], { scale: [1, 0.85, 1] });
        eyes(1.9, 0.82, 0.32, 0.18);
        for (let i = 0; i < 5; i++) {
          const a = (i / 5) * Math.PI * 2;
          const leaf = part(sphere(0.45, 12, 8), dark(C, 0.8), [Math.cos(a) * 0.9, 2.5, Math.sin(a) * 0.9], { scale: [0.5, 0.15, 1], rot: [0, -a, 0.5] });
          anim.push((f) => (leaf.rotation.z = 0.5 + Math.sin(f * 0.05 + i) * 0.15));
        }
        part(cyl(0.06, 0.06, 0.8, 6), '#40916c', [0, 2.9, 0], { outline: 0.3 });
        const fl = new THREE.Group(); fl.position.y = 3.35; root.add(fl);
        for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; part(sphere(0.22, 10, 8), '#ff8fab', [Math.cos(a) * 0.28, 0, Math.sin(a) * 0.28 * 0.3], { parent: fl, scale: [1, 1, 0.5] }); }
        part(sphere(0.16), '#ffd166', [0, 0, 0.08], { parent: fl });
        spin(fl, 0.02, 'z');
        break;
      }
      case 'auditor': {
        part(box(1.8, 2.2, 1.4), C, [0, 1.4, 0]);
        part(box(1.9, 0.2, 1.5), dark(C, 0.6), [0, 2.55, 0]);
        part(box(1.4, 0.8, 0.1), '#22223b', [0, 1.9, 0.72], { outline: false });
        const scan = part(box(1.2, 0.08, 0.05), '#80ffdb', [0, 1.9, 0.78], { outline: false });
        anim.push((f) => (scan.position.y = 1.65 + Math.abs(Math.sin(f * 0.05)) * 0.5));
        eyes(1.95, 0.75, 0.35, 0.18);
        part(torus(0.26, 0.04), '#ffd166', [0.35, 1.95, 0.9], { outline: false });
        part(cyl(0.015, 0.015, 0.6, 4), '#ffd166', [0.6, 1.6, 0.9], { outline: false });
        const board = new THREE.Group(); board.position.set(-1.25, 1.1, 0.5); board.rotation.set(-0.3, 0.4, 0.2); root.add(board);
        part(box(0.9, 1.2, 0.08), '#b08968', [0, 0, 0], { parent: board });
        part(box(0.7, 0.95, 0.03), '#ffffff', [0, -0.05, 0.05], { parent: board, outline: false });
        for (let i = 0; i < 4; i++) part(box(0.5, 0.04, 0.02), '#6c757d', [0, 0.25 - i * 0.2, 0.07], { parent: board, outline: false });
        for (const s of [-1, 1]) part(box(0.55, 0.5, 0.6), dark(C, 0.6), [s * 0.5, 0.25, 0]);
        break;
      }
      case 'rimeback': {
        part(sphere(1.4, 8, 6), C, [0, 1.1, -0.1], { scale: [1.15, 0.75, 1.15], mat: { flatShading: true } });
        part(sphere(0.6), '#e0fbfc', [0, 0.95, 1.35], { scale: [1, 0.85, 0.9] });
        eyes(1.1, 1.75, 0.26, 0.13, { angry: true });
        for (let i = 0; i < 7; i++) {
          const a = (i / 7) * Math.PI * 2;
          part(new THREE.OctahedronGeometry(0.35, 0), '#caf0f8', [Math.cos(a) * 0.7, 1.95 + (i % 2) * 0.15, Math.sin(a) * 0.7 - 0.1], { scale: [0.6, 1.6, 0.6], mat: { flatShading: true } });
        }
        part(new THREE.OctahedronGeometry(0.4, 0), '#ffffff', [0, 2.3, -0.1], { scale: [0.6, 1.9, 0.6], mat: { flatShading: true } });
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) part(cyl(0.3, 0.35, 0.6), dark(C, 0.7), [sx * 1.0, 0.3, sz * 0.8]);
        const breath = new THREE.Group(); breath.position.set(0, 0.95, 2.0); root.add(breath);
        for (let i = 0; i < 4; i++) part(sphere(0.15 + i * 0.06), '#e0fbfc', [0, 0, i * 0.3], { parent: breath, outline: false, mat: { transparent: true, opacity: 0.7 - i * 0.12 } });
        anim.push((f) => breath.scale.setScalar(0.6 + Math.abs(Math.sin(f * 0.04)) * 0.5));
        break;
      }
      case 'hollow_ines': {
        const g = new THREE.Group(); root.add(g);
        part(cone(1.1, 2.6, 20), C, [0, 1.3, 0], { parent: g });
        part(sphere(0.65), dark(C, 0.5), [0, 2.65, 0.05], { parent: g });
        part(new THREE.SphereGeometry(0.75, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.6), C, [0, 2.7, -0.05], { parent: g, mat: { side: THREE.DoubleSide } });
        for (const s of [-1, 1]) part(sphere(0.1, 10, 8), '#e0aaff', [s * 0.22, 2.7, 0.62], { parent: g, outline: false, mat: { emissive: '#e0aaff', emissiveIntensity: 0.8 } });
        const ring = new THREE.Group(); ring.position.y = 1.6; root.add(ring);
        const cols = ['#ffd166', '#ef476f', '#06d6a0', '#118ab2'];
        for (let i = 0; i < 4; i++) {
          const a = (i / 4) * Math.PI * 2;
          part(box(0.4, 0.55, 0.04), cols[i], [Math.cos(a) * 1.5, Math.sin(i * 1.7) * 0.25, Math.sin(a) * 1.5], { parent: ring, rot: [0, -a + Math.PI / 2, 0], outline: 0.1 });
        }
        spin(ring, 0.025);
        bob(g, 0.08, 0.05, 0);
        break;
      }
      default: {
        part(sphere(1), C, [0, 1.0, 0]);
        eyes(1.2, 0.85, 0.3, 0.18);
      }
    }
    root.userData.update = (frame) => { for (const fn of anim) fn(frame); };
    root.userData.typeId = typeId;
    return root;
  }

  KD.buildEnemyModel = build;

  // ---------------------------------------------------------- engine hooks
  const S = 0.1; // engine: sim px -> world units

  function buildEnemyMesh(THREE, e, R) {
    const grp = new THREE.Group();
    const body = new THREE.Group(); // tumbles and hops
    grp.add(body);
    const holder = new THREE.Group(); // faces +X (engine rotates grp toward travel)
    holder.rotation.y = Math.PI / 2;
    body.add(holder);
    const model = build(THREE, e.type, e.color);
    const k = (e.radius || 11) * S;
    model.scale.setScalar(k);
    holder.add(model);
    const shadow = new THREE.Mesh(new THREE.CircleGeometry(k * 1.15, 18), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35, depthWrite: false }));
    shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.05;
    grp.add(shadow);
    const bubble = new THREE.Mesh(new THREE.SphereGeometry(k * 1.9, 18, 12), new THREE.MeshBasicMaterial({ color: 0x7ad7ff, transparent: true, opacity: 0.25, depthWrite: false }));
    bubble.position.y = k * 1.1; bubble.visible = false;
    body.add(bubble);
    let crown = null;
    if (e.elite) {
      crown = new THREE.Mesh(new THREE.CylinderGeometry(k * 0.45, k * 0.35, k * 0.35, 6), new THREE.MeshBasicMaterial({ color: 0xffd166 }));
      crown.position.y = k * 3.0;
      body.add(crown);
    }
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.95, 1, 40), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.3, side: THREE.DoubleSide, depthWrite: false }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.08; ring.visible = false;
    grp.add(ring);
    Object.assign(grp.userData, { body, holder, model, shadow, bubble, ring, k, phase: e.phase || 0, enraged: !!e.enraged, THREE });
    return grp;
  }

  const AURA_COLORS = { healAura: 0x6fe3d1, weightAura: 0x3d5a80, hasteAura: 0xffd166, shieldAura: 0x00bbf9, jamAura: 0xb5179e, frost: 0xbde0fe, undertow: 0x90e0ef };

  function animateEnemy(obj, e, frame) {
    const u = obj.userData;
    if (!u.body) return;
    // boss changed phase or got enraged: rebuild the model with the new color
    if ((e.phase || 0) !== u.phase || !!e.enraged !== u.enraged) {
      u.holder.remove(u.model);
      u.model = build(u.THREE, e.type, e.color);
      u.model.scale.setScalar(u.k);
      u.holder.add(u.model);
      u.phase = e.phase || 0; u.enraged = !!e.enraged;
    }
    // grow trait changes radius
    const k = (e.radius || 11) * S;
    if (Math.abs(k - u.model.scale.x) > 0.01) u.model.scale.setScalar(k);
    if (u.model.userData.update) u.model.userData.update(frame + (e.uid || 0) * 7, e);

    let h = 0;
    if (e.hitstun > 0) h = Math.min(6, e.hitstun * 0.12);
    else if (e.hop) h = e.hop * k * 1.6;
    else if (e.hovering) h = k * 1.2 + Math.sin(frame * 0.06) * 0.2;
    u.body.position.y = h;
    if (e.hitstun > 0) { u.body.rotation.z += 0.3; u.body.rotation.x += 0.2; }
    else { u.body.rotation.x *= 0.8; u.body.rotation.z *= 0.8; }
    if (e.dashing) u.body.rotation.z = -0.25;

    // fading and burrowing
    obj.visible = true;
    const ghost = e.faded ? 0.25 : 1;
    if (u.ghost !== ghost) {
      u.model.traverse((m) => { if (m.material && !m.material.side) { m.material.transparent = ghost < 1 || m.material.transparent; m.material.opacity = ghost; } });
      u.ghost = ghost;
    }
    u.holder.visible = !e.burrowed && !(e.invuln > 0 && !e.faded && !e.burrowed && (frame >> 2) % 2);
    u.shadow.scale.setScalar(e.burrowed ? 1.4 : 1 - Math.min(0.5, h * 0.08));
    u.shadow.material.color.setHex(e.burrowed ? 0x5d4037 : 0x000000);
    u.shadow.material.opacity = e.burrowed ? 0.9 : 0.35;
    u.shadow.visible = !e.falling;

    const sh = e.shield;
    u.bubble.visible = !!(sh && sh.hp > 0 && !e.burrowed);
    if (sh && sh.max) { u.bubble.scale.setScalar(0.6 + 0.4 * (sh.hp / sh.max)); u.bubble.material.opacity = e.reflecting ? 0.45 : 0.25; }

    // aura ring on the ground
    const t = e.traits || {};
    const auraKey = Object.keys(AURA_COLORS).find((key) => t[key] && t[key].radius);
    if (auraKey) {
      const r = t[auraKey].radius * S;
      u.ring.visible = true;
      const pulse = e.pulse ? 1 - e.pulse / 40 : 1;
      u.ring.scale.setScalar(r * pulse);
      u.ring.material.color.setHex(AURA_COLORS[auraKey]);
      u.ring.material.opacity = e.pulse ? 0.6 : 0.25;
    } else u.ring.visible = false;
  }

  KD.buildEnemyMesh = buildEnemyMesh;
  KD.animateEnemy = animateEnemy;
})();

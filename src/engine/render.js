/* Knockout Defense: renderer.
 * 2D/3D blend: the battlefield, towers and enemies are cel-shaded Three.js
 * meshes with ink outlines under a tilted camera; damage %, hit sparks,
 * floating text and KO bursts are flat 2D comic effects drawn on an overlay
 * canvas. The sim is 2D (x, y in a 960x600 field); world = (x-480, 0, y-300)/10.
 *
 * Optional content hooks (feature files may define these):
 *   KD.buildTowerMesh(THREE, tower, R) -> THREE.Object3D
 *   KD.buildEnemyMesh(THREE, enemy, R) -> THREE.Object3D
 *   KD.animateTower(obj, tower, frame, R) / KD.animateEnemy(obj, enemy, frame, R)
 * R is this module: R.toon(color), R.outline(mesh, scale), R.toonMesh(geo, color).
 */
(function () {
  'use strict';
  const KD = window.KD;
  const R = (KD.Render = {});
  const S = 0.1; // sim px -> world units

  let renderer, scene, camera, overlay, octx, ground, raycaster, gradTex;
  let arenaGroup = null, arenaFor = null;
  const towerObjs = new Map(), enemyObjs = new Map();
  let ghost = null, ghostType = null, rangeRing = null, baseMesh = null, portal = null, keeperObj = null;
  const moverMeshes = [];
  const tempPitMeshes = []; // temporary pits (Spiker craters, arena.addPit)
  const camBase = new (window.THREE ? THREE.Vector3 : Object)();

  R.toWorld = (x, y, h) => new THREE.Vector3((x - KD.W / 2) * S, h || 0, (y - KD.H / 2) * S);

  // ---------- toon helpers ----------
  function makeGradient() {
    const data = new Uint8Array([70, 70, 70, 255, 160, 160, 160, 255, 255, 255, 255, 255]);
    const t = new THREE.DataTexture(data, 3, 1, THREE.RGBAFormat);
    t.minFilter = t.magFilter = THREE.NearestFilter;
    t.needsUpdate = true;
    return t;
  }
  R.toon = (color, extra) => new THREE.MeshToonMaterial(Object.assign({ color, gradientMap: gradTex }, extra || {}));
  const inkMat = () => new THREE.MeshBasicMaterial({ color: 0x0b0b14, side: THREE.BackSide });
  R.outline = function (mesh, scale) {
    const o = new THREE.Mesh(mesh.geometry, inkMat());
    o.scale.setScalar(scale || 1.08);
    o.userData.outline = true;
    mesh.add(o);
    return mesh;
  };
  R.toonMesh = function (geo, color, outlineScale) {
    const m = new THREE.Mesh(geo, R.toon(color));
    if (outlineScale !== 0) R.outline(m, outlineScale || 1.08);
    return m;
  };
  // Outline for boxes by a slightly larger back-face box (scales unevenly sized boxes well).
  function inkBox(w, h, d, pad) {
    pad = pad || 0.35;
    return new THREE.Mesh(new THREE.BoxGeometry(w + pad, h + pad, d + pad), inkMat());
  }

  R.init = function (container) {
    if (!window.THREE) throw new Error('Three.js failed to load');
    renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    renderer.setSize(KD.W, KD.H, false);
    renderer.domElement.className = 'kd-canvas';
    container.appendChild(renderer.domElement);

    overlay = document.createElement('canvas');
    overlay.className = 'kd-canvas kd-overlay';
    const pr = Math.min(2, window.devicePixelRatio || 1);
    overlay.width = KD.W * pr; overlay.height = KD.H * pr;
    octx = overlay.getContext('2d');
    octx.scale(pr, pr);
    container.appendChild(overlay);

    gradTex = makeGradient();
    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(36, KD.W / KD.H, 1, 1000);
    camera.position.set(0, 74, 50);
    camera.lookAt(0, 0, 2.5);
    camBase.copy(camera.position);

    scene.add(new THREE.AmbientLight(0xffffff, 0.45));
    const sun = new THREE.DirectionalLight(0xffffff, 0.85);
    sun.position.set(-30, 80, 40);
    scene.add(sun);

    ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    raycaster = new THREE.Raycaster();
    return renderer.domElement;
  };
  R.canvas = () => overlay;

  // screen (CSS px inside the playfield element) -> sim coords
  R.screenToSim = function (px, py, w, h) {
    const ndc = new THREE.Vector2((px / w) * 2 - 1, -(py / h) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    const p = new THREE.Vector3();
    if (!raycaster.ray.intersectPlane(ground, p)) return null;
    return { x: p.x / S + KD.W / 2, y: p.z / S + KD.H / 2 };
  };
  // sim coords (+ height in world units) -> overlay px
  const tmpV = new (window.THREE ? THREE.Vector3 : Object)();
  function project(x, y, h) {
    tmpV.set((x - KD.W / 2) * S, h || 0, (y - KD.H / 2) * S).project(camera);
    return { x: (tmpV.x + 1) / 2 * KD.W, y: (1 - tmpV.y) / 2 * KD.H };
  }
  R.project = project;
  R.scene = () => scene;

  // ---------- arena ----------
  function skyTexture(c1, c2) {
    const c = document.createElement('canvas');
    c.width = 16; c.height = 256;
    const g = c.getContext('2d');
    const gr = g.createLinearGradient(0, 0, 0, 256);
    gr.addColorStop(0, c1); gr.addColorStop(1, c2);
    g.fillStyle = gr; g.fillRect(0, 0, 16, 256);
    const t = new THREE.CanvasTexture(c);
    return t;
  }

  function slab(r, color, thick) {
    const w = r[2] * S, d = r[3] * S;
    const grp = new THREE.Group();
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, thick, d), R.toon(color));
    grp.add(m);
    const ink = inkBox(w, thick, d, 0.5);
    grp.add(ink);
    grp.position.copy(R.toWorld(r[0] + r[2] / 2, r[1] + r[3] / 2, -thick / 2));
    return grp;
  }

  function buildArena(G) {
    if (arenaGroup) scene.remove(arenaGroup);
    arenaGroup = new THREE.Group();
    moverMeshes.length = 0;
    const A = G.arena, th = A.theme || {};
    scene.background = skyTexture(th.sky ? th.sky[0] : '#0b1026', th.sky ? th.sky[1] : '#24124a');

    const groundCol = new THREE.Color(th.ground || '#2e3d6b');
    A.plats.forEach((r) => arenaGroup.add(slab(r, groundCol, 3)));
    // rocky underside for a floating-island look
    A.plats.forEach((r) => {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(Math.min(r[2], r[3]) * S * 0.5, 12, 6), R.toon(groundCol.clone().multiplyScalar(0.6)));
      cone.rotation.x = Math.PI;
      cone.position.copy(R.toWorld(r[0] + r[2] / 2, r[1] + r[3] / 2, -9));
      arenaGroup.add(cone);
    });
    // grid lines on the ground (cel style "tiles")
    const lineMat = new THREE.LineBasicMaterial({ color: new THREE.Color(th.edge || '#7c9cff'), transparent: true, opacity: 0.18 });
    A.plats.forEach((r) => {
      const pts = [];
      for (let x = r[0] + 40; x < r[0] + r[2]; x += 40) pts.push(R.toWorld(x, r[1], 0.02), R.toWorld(x, r[1] + r[3], 0.02));
      for (let y = r[1] + 40; y < r[1] + r[3]; y += 40) pts.push(R.toWorld(r[0], y, 0.02), R.toWorld(r[0] + r[2], y, 0.02));
      arenaGroup.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), lineMat));
    });
    // pits: black holes with a glowing rim
    A.pits.forEach((r) => {
      const hole = new THREE.Mesh(new THREE.PlaneGeometry(r[2] * S, r[3] * S), new THREE.MeshBasicMaterial({ color: 0x05030a }));
      hole.rotation.x = -Math.PI / 2;
      hole.position.copy(R.toWorld(r[0] + r[2] / 2, r[1] + r[3] / 2, 0.05));
      arenaGroup.add(hole);
      const rim = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.PlaneGeometry(r[2] * S, r[3] * S)),
        new THREE.LineBasicMaterial({ color: new THREE.Color(th.edge || '#c49bff') }));
      rim.rotation.x = -Math.PI / 2;
      rim.position.copy(hole.position).setY(0.08);
      arenaGroup.add(rim);
    });
    // path strip
    const pathMat = R.toon(new THREE.Color(th.path || '#46598f'));
    G.path.segs.forEach((s) => {
      const w = 26 * S;
      const len = s.l * S + w;
      const m = new THREE.Mesh(new THREE.BoxGeometry(len, 0.12, w), pathMat);
      m.position.copy(R.toWorld((s.ax + s.bx) / 2, (s.ay + s.by) / 2, 0.06));
      m.rotation.y = -Math.atan2(s.dy, s.dx);
      arenaGroup.add(m);
    });
    // chevrons along the path showing direction
    const chevMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(th.edge || '#7c9cff'), transparent: true, opacity: 0.5 });
    for (let d = 30; d < G.path.len - 20; d += 60) {
      const p = G.ctx.pointAt(d), dir = G.ctx.pathDirAt(d);
      const c = new THREE.Mesh(new THREE.ConeGeometry(0.6, 1.4, 3), chevMat);
      c.rotation.set(-Math.PI / 2, 0, 0);
      const holder = new THREE.Group();
      holder.add(c);
      holder.position.copy(R.toWorld(p.x, p.y, 0.15));
      holder.rotation.y = -Math.atan2(dir.y, dir.x) - Math.PI / 2;
      arenaGroup.add(holder);
    }
    // movers
    A.movers.forEach((m) => {
      const mesh = slab([0, 0, m.rect[2], m.rect[3]], groundCol.clone().offsetHSL(0, 0, 0.08), 2.5);
      moverMeshes.push({ m, mesh });
      arenaGroup.add(mesh);
    });
    // spawn portal and base crystal
    const p0 = G.path.pts[0], pN = G.path.pts[G.path.pts.length - 1];
    portal = R.toonMesh(new THREE.TorusGeometry(2.4, 0.5, 8, 20), 0x9b5de5);
    portal.position.copy(R.toWorld(p0[0], p0[1], 2.6));
    portal.rotation.y = Math.PI / 2;
    arenaGroup.add(portal);
    baseMesh = R.toonMesh(new THREE.OctahedronGeometry(2.6), 0x00f5d4);
    baseMesh.position.copy(R.toWorld(pN[0], pN[1], 3.5));
    arenaGroup.add(baseMesh);
    // the Keeper (a wizard) stands behind the crystal, staff raised
    keeperObj = null;
    if (KD.buildKeeperMesh) {
      keeperObj = KD.buildKeeperMesh(THREE, R.toonMesh);
      keeperObj.position.copy(R.toWorld(pN[0], pN[1], 0)).add(new THREE.Vector3(-2.2, 0, -3.2));
      keeperObj.scale.setScalar(0.9);
      arenaGroup.add(keeperObj);
    }
    // distant floating rocks for depth
    const rng = KD.mulberry32(7);
    for (let i = 0; i < 14; i++) {
      const rock = R.toonMesh(new THREE.DodecahedronGeometry(1 + rng() * 3), groundCol.clone().multiplyScalar(0.5), 1.1);
      const ang = rng() * Math.PI * 2, rad = 70 + rng() * 40;
      rock.position.set(Math.cos(ang) * rad, -20 - rng() * 30, Math.sin(ang) * rad * 0.6 - 10);
      arenaGroup.add(rock);
    }
    // interactive stage elements (src/stage-render.js)
    if (KD.StageRender && KD.StageRender.build) {
      try { KD.StageRender.build(THREE, G, R, arenaGroup); } catch (err) { console.error('[KD] StageRender.build failed', err); }
    }
    tempPitMeshes.length = 0;
    scene.add(arenaGroup);
    arenaFor = G;
    towerObjs.forEach((o) => scene.remove(o)); towerObjs.clear();
    enemyObjs.forEach((o) => scene.remove(o)); enemyObjs.clear();
  }

  // ---------- default meshes ----------
  function eyes(grp, r, y) {
    for (const s of [-1, 1]) {
      const w = new THREE.Mesh(new THREE.SphereGeometry(r * 0.28, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffffff }));
      w.position.set(r * 0.85, y, s * r * 0.38);
      const p = new THREE.Mesh(new THREE.SphereGeometry(r * 0.14, 8, 6), new THREE.MeshBasicMaterial({ color: 0x111111 }));
      p.position.set(r * 0.18, 0, 0);
      w.add(p);
      grp.add(w);
    }
  }
  function defaultEnemyMesh(e) {
    const r = (e.radius || 11) * S;
    const col = new THREE.Color(e.def.color || '#8ecae6');
    const shape = e.def.shape || 'blob';
    const grp = new THREE.Group();
    const body = new THREE.Group();
    let mesh;
    if (shape === 'square' || shape === 'box') mesh = R.toonMesh(new THREE.BoxGeometry(r * 1.8, r * 1.8, r * 1.8), col, 1.12);
    else if (shape === 'diamond') mesh = R.toonMesh(new THREE.OctahedronGeometry(r * 1.2), col, 1.12);
    else if (shape === 'spike' || shape === 'triangle') mesh = R.toonMesh(new THREE.ConeGeometry(r, r * 2.2, 5), col, 1.12);
    else { mesh = R.toonMesh(new THREE.SphereGeometry(r, 16, 12), col, 1.1); mesh.scale.y = 0.85; }
    mesh.position.y = r;
    body.add(mesh);
    eyes(body, r, r * 1.2);
    if (e.def.boss) { const crown = R.toonMesh(new THREE.ConeGeometry(r * 0.5, r, 4), 0xffd166); crown.position.y = r * 2.4; body.add(crown); }
    grp.add(body);
    grp.userData.body = body;
    grp.userData.mat = mesh.material;
    grp.userData.baseColor = col.clone();
    const shadow = new THREE.Mesh(new THREE.CircleGeometry(r * 1.1, 16), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35 }));
    shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.1;
    grp.add(shadow);
    grp.userData.shadow = shadow;
    const bubble = new THREE.Mesh(new THREE.SphereGeometry(r * 1.7, 16, 12), new THREE.MeshToonMaterial({ color: 0x7ad7ff, transparent: true, opacity: 0.35, gradientMap: gradTex }));
    bubble.position.y = r; bubble.visible = false;
    grp.add(bubble);
    grp.userData.bubble = bubble;
    return grp;
  }

  function defaultTowerMesh(t) {
    const d = t.def, r = (d.radius || 14) * S;
    const col = new THREE.Color(d.color || '#ffd166');
    const grp = new THREE.Group();
    const base = R.toonMesh(new THREE.CylinderGeometry(r * 1.1, r * 1.3, r * 0.6, 12), 0x3a3a4a, 1.08);
    base.position.y = r * 0.3;
    grp.add(base);
    const body = R.toonMesh(new THREE.CylinderGeometry(r * 0.7, r * 0.85, r * 1.4, 10), col, 1.1);
    body.position.y = r * 1.3;
    grp.add(body);
    const head = R.toonMesh(new THREE.SphereGeometry(r * 0.6, 14, 10), col.clone().offsetHSL(0, 0, 0.12), 1.1);
    head.position.y = r * 2.3;
    grp.add(head);
    const visor = new THREE.Mesh(new THREE.BoxGeometry(r * 0.3, r * 0.25, r * 0.9), new THREE.MeshBasicMaterial({ color: 0x111122 }));
    visor.position.set(r * 0.5, r * 2.35, 0);
    const turret = new THREE.Group();
    turret.position.y = 0;
    turret.add(visor);
    const arm = R.toonMesh(new THREE.BoxGeometry(r * 1.2, r * 0.35, r * 0.35), col.clone().offsetHSL(0, 0, -0.1), 1.15);
    arm.position.set(r * 0.9, r * 1.5, 0);
    turret.add(arm);
    const fist = R.toonMesh(new THREE.SphereGeometry(r * 0.38, 10, 8), 0xffffff, 1.12);
    fist.position.set(r * 1.6, r * 1.5, 0);
    turret.add(fist);
    grp.add(turret);
    grp.userData = { turret, arm, fist, r, body };
    return grp;
  }

  function animateDefaultTower(obj, t) {
    const u = obj.userData;
    if (!u.turret) return;
    if (t.aim !== undefined) u.turret.rotation.y = -t.aim;
    let ext = 0;
    if (t.state === 'startup') ext = -0.4 * (1 - t.timer / Math.max(1, KD.Game.towerStat(t, 'startup')));
    else if (t.state === 'active') ext = 1.2;
    u.fist.position.x = u.r * (1.6 + ext);
    u.arm.position.x = u.r * (0.9 + ext * 0.5);
    u.body.scale.y = t.state === 'startup' ? 0.9 : 1;
  }

  function animateDefaultEnemy(obj, e, frame) {
    const u = obj.userData;
    if (!u.body) return;
    let h = 0;
    if (e.airborne) h = Math.min(6, e.hitstun * 0.12);
    else if (e.flags && e.flags.hop && e.hopZ) h = e.hopZ;
    u.body.position.y = h;
    if (e.hitstun > 0) { u.body.rotation.z += 0.3; u.body.rotation.x += 0.2; }
    else { u.body.rotation.x *= 0.8; u.body.rotation.z *= 0.8; u.body.position.y += Math.abs(Math.sin(frame * 0.2 + e.uid)) * 0.3; }
    const dir = e.vx || e.vy ? Math.atan2(e.vy, e.vx) : (KD.Game.state() ? Math.atan2(KD.Game.state().ctx.pathDirAt(e.pathDist).y, KD.Game.state().ctx.pathDirAt(e.pathDist).x) : 0);
    if (!e.hitstun) obj.rotation.y = -dir;
    if (u.mat && u.mat.emissive) u.mat.emissive.setRGB(e.freeze > 0 ? 0.9 : e.stun > 0 ? 0.25 : 0, e.freeze > 0 ? 0.9 : e.stun > 0 ? 0.25 : 0, e.freeze > 0 ? 0.9 : 0);
    if (u.bubble) {
      const sh = e.shield;
      u.bubble.visible = !!(sh && sh.hp > 0);
      if (sh && sh.max) u.bubble.scale.setScalar(0.5 + 0.5 * (sh.hp / sh.max));
    }
    if (u.shadow) u.shadow.visible = !e.falling;
  }

  // ---------- temporary pits ----------
  function syncTempPits(G) {
    const list = G.arena.tempPits || [];
    while (tempPitMeshes.length < list.length) {
      const m = new THREE.Mesh(new THREE.CircleGeometry(1, 24), new THREE.MeshBasicMaterial({ color: 0x05030a }));
      m.rotation.x = -Math.PI / 2;
      const rim = new THREE.Mesh(new THREE.RingGeometry(0.92, 1.08, 24), new THREE.MeshBasicMaterial({ color: 0xffb703, side: THREE.DoubleSide }));
      m.add(rim); rim.position.z = 0.01;
      arenaGroup.add(m);
      tempPitMeshes.push(m);
    }
    tempPitMeshes.forEach((m, i) => {
      const p = list[i];
      m.visible = !!p;
      if (!p) return;
      m.position.copy(R.toWorld(p.x, p.y, 0.09));
      const left = p.until - G.frame;
      const age = p.born !== undefined ? Math.min(1, (G.frame - p.born) / 24) : 1; // opens with a little overshoot
      m.scale.setScalar(p.r * S * Math.min(1, left / 20 + 0.05) * Math.max(0.01, KD.Anim.ease.outBack(age)));
    });
  }

  // ---------- per-frame sync ----------
  function syncTowers(G) {
    const seen = new Set();
    for (const t of G.towers) {
      seen.add(t.id);
      let o = towerObjs.get(t.id);
      if (!o || o.userData.level !== t.level || o.userData.def !== t.def) {
        const upgraded = !!o;
        if (o) scene.remove(o);
        o = (KD.buildTowerMesh && KD.buildTowerMesh(THREE, t, R)) || defaultTowerMesh(t);
        o.userData.level = t.level; o.userData.def = t.def;
        o.userData.born = G.frame; o.userData.upgraded = upgraded;
        towerObjs.set(t.id, o);
        scene.add(o);
      }
      o.position.copy(R.toWorld(t.x, t.y, 0));
      if (KD.animateTower) KD.animateTower(o, t, G.frame, R); else animateDefaultTower(o, t);
      // drop in with squash and stretch: stretched on the way down, squashed on landing,
      // overshoot and settle (an upgrade does a smaller hop)
      const A = KD.Anim;
      const age = (G.frame - (o.userData.born || 0)) / (o.userData.upgraded ? 14 : 20);
      const fz = A.lag(o, 'freeze', t.freeze > 0 ? 1.08 : 1, 1, 0.3, 0.5);
      if (age < 1) {
        const k = Math.max(0, age);
        const grow = o.userData.upgraded ? 1 : A.ease.outBack(Math.min(1, k * 1.6));
        const amt = (o.userData.upgraded ? 0.6 : 1) * (k < 0.35 ? 0.25 * (1 - k / 0.35) : -0.22 * Math.sin((k - 0.35) / 0.65 * Math.PI) * (1 - k));
        A.squash(o, amt, Math.max(0.01, grow) * fz);
        o.position.y += (o.userData.upgraded ? 0.8 : 3) * Math.pow(1 - Math.min(1, k / 0.35), 2);
      } else o.scale.setScalar(fz);
    }
    towerObjs.forEach((o, id) => { if (!seen.has(id)) { scene.remove(o); towerObjs.delete(id); } });
  }

  function syncEnemies(G) {
    const seen = new Set();
    for (const e of G.enemies) {
      seen.add(e.uid);
      let o = enemyObjs.get(e.uid);
      if (!o) {
        o = (KD.buildEnemyMesh && KD.buildEnemyMesh(THREE, e, R)) || defaultEnemyMesh(e);
        enemyObjs.set(e.uid, o);
        scene.add(o);
      }
      const sink = e.falling ? -(e.falling * 0.15 + e.falling * e.falling * 0.025) : 0; // accelerates as it falls (ease in)
      o.position.copy(R.toWorld(e.x, e.y, sink));
      const sc = e.falling ? Math.max(0.1, 1 - KD.Anim.ease.inCubic(Math.min(1, e.falling / 30))) : 1;
      o.scale.setScalar(sc * (e.def.scale || 1));
      o.visible = !(e.invuln > 0 && (G.frame >> 2) % 2);
      if (KD.animateEnemy) KD.animateEnemy(o, e, G.frame, R); else animateDefaultEnemy(o, e, G.frame);
    }
    enemyObjs.forEach((o, id) => { if (!seen.has(id)) { scene.remove(o); enemyObjs.delete(id); } });
  }

  function syncGhost(G, ui) {
    const type = G.placing;
    if (ghost && ghostType !== type) { scene.remove(ghost); ghost = null; }
    if (type && ui.mouse) {
      if (!ghost) {
        const fake = { def: KD.TOWERS[type], type, state: 'idle', level: 1, mult: {} };
        ghost = (KD.buildTowerMesh && KD.buildTowerMesh(THREE, fake, R)) || defaultTowerMesh(fake);
        ghost.traverse((c) => { if (c.material) { c.material = c.material.clone(); c.material.transparent = true; c.material.opacity = 0.55; } });
        ghostType = type;
        scene.add(ghost);
      }
      ghost.position.copy(R.toWorld(ui.mouse.x, ui.mouse.y, 0));
    }
    // range ring for selected tower or ghost
    let ringAt = null, ringR = 0, ok = true;
    if (type && ui.mouse) {
      ringAt = ui.mouse;
      const fake = { def: KD.TOWERS[type], mult: {} };
      ringR = KD.TOWERS[type].range * (G.mods.rangeMult || 1);
      ok = KD.Game.canPlace(type, ui.mouse.x, ui.mouse.y) && G.coins >= KD.Game.towerCost(type);
      void fake;
    } else if (G.selected) {
      ringAt = G.selected; ringR = KD.Game.towerStat(G.selected, 'range');
    }
    if (ringAt && ringR > 0) {
      if (!rangeRing) {
        rangeRing = new THREE.Mesh(new THREE.RingGeometry(0.94, 1, 48), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.6, side: THREE.DoubleSide }));
        rangeRing.rotation.x = -Math.PI / 2;
        const fill = new THREE.Mesh(new THREE.CircleGeometry(0.94, 48), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.08 }));
        rangeRing.add(fill);
        scene.add(rangeRing);
      }
      rangeRing.visible = true;
      rangeRing.position.copy(R.toWorld(ringAt.x, ringAt.y, 0.2));
      rangeRing.scale.setScalar(ringR * S);
      const c = ok ? 0x9bf6ff : 0xff4d6d;
      rangeRing.material.color.setHex(c);
      rangeRing.children[0].material.color.setHex(c);
    } else if (rangeRing) rangeRing.visible = false;
  }

  // ---------- 2D overlay ----------
  function pctColor(p) {
    if (p < 35) return '#ffffff';
    if (p < 70) return '#ffe066';
    if (p < 110) return '#ff9f1c';
    if (p < 150) return '#ff4d4d';
    return '#c1121f';
  }
  // ---------- launch preview ----------
  // While placing a tower (or with one selected), arrows on the path in its
  // range show where its hits send enemies. Green: the edge is close, a hit
  // there can KO. Yellow: it needs more %. Faint: a hit there just shoves.
  const LP = { key: '', arrows: [] };
  function launchKind(G, ui) {
    let at = null, kind = null, range = 0;
    if (G.placing && ui.mouse) {
      const st = KD.towers && KD.towers.applyUpgrades ? KD.towers.applyUpgrades(G.placing, [0, 0]) : null;
      at = ui.mouse; kind = st && st.launch; range = KD.TOWERS[G.placing].range * (G.mods.rangeMult || 1);
      if (G.placing === 'grabber') kind = 'toward_edge';
    } else if (G.selected) {
      const t = G.selected, st = t.data && t.data.stats;
      at = t; kind = st && st.launch; range = KD.Game.towerStat(t, 'range');
      if (t.type === 'grabber') kind = (t.data && t.data.throwDir) || (st && st.throwDir) || 'toward_edge';
      if (t.type === 'trapper') kind = null; // traps launch from where they sit
    }
    if (!at || !kind || kind === 'none' || kind === 'pull') return null;
    return { at, kind, range };
  }
  function edgeDist(ctx, x, y, a, max) {
    const cx = Math.cos(a), cy = Math.sin(a);
    for (let r = 6; r <= max; r += 6) if (!ctx.onGround(x + cx * r, y + cy * r)) return r;
    return Infinity;
  }
  function buildArrows(G, lk) {
    const ctx = G.ctx, out = [], len = ctx.pathLength;
    for (let d = 10; d < len; d += 22) {
      const p = ctx.pointAt(d);
      if (Math.hypot(p.x - lk.at.x, p.y - lk.at.y) > lk.range) continue;
      let a;
      if (lk.kind === 'toward_edge') a = ctx.nearestEdgeAngle(p.x, p.y);
      else if (lk.kind === 'path_back') { const dir = ctx.pathDirAt(d); a = Math.atan2(-dir.y, -dir.x); }
      else a = Math.atan2(p.y - lk.at.y, p.x - lk.at.x); // away, down (bounces away on the ground)
      const ed = edgeDist(ctx, p.x, p.y, a, 300);
      out.push({ x: p.x, y: p.y, a, tier: ed <= 130 ? 2 : ed <= 260 ? 1 : 0 });
    }
    return out;
  }
  function drawLaunchPreview(g, G, ui) {
    const lk = launchKind(G, ui);
    if (!lk) { LP.key = ''; return; }
    const key = [lk.kind, Math.round(lk.at.x / 4), Math.round(lk.at.y / 4), Math.round(lk.range), G.arena.movers.length ? G.frame >> 3 : 0].join('|');
    if (key !== LP.key) { LP.key = key; LP.arrows = buildArrows(G, lk); }
    const cols = ['rgba(255,255,255,0.35)', '#ffd166', '#7cff8a'];
    const pulse = 0.5 + 0.5 * Math.sin(G.frame / 9);
    g.save();
    g.lineCap = 'round'; g.lineJoin = 'round';
    for (const ar of LP.arrows) {
      const L = ar.tier === 2 ? 26 + 4 * pulse : ar.tier === 1 ? 22 : 16;
      const s0 = project(ar.x, ar.y, 0.3);
      const s1 = project(ar.x + Math.cos(ar.a) * L, ar.y + Math.sin(ar.a) * L, 0.3);
      const ang = Math.atan2(s1.y - s0.y, s1.x - s0.x);
      g.strokeStyle = 'rgba(10,12,30,0.75)'; g.lineWidth = 6;
      g.beginPath(); g.moveTo(s0.x, s0.y); g.lineTo(s1.x, s1.y); g.stroke();
      g.strokeStyle = cols[ar.tier]; g.fillStyle = cols[ar.tier]; g.lineWidth = ar.tier ? 3 : 2;
      g.beginPath(); g.moveTo(s0.x, s0.y); g.lineTo(s1.x, s1.y); g.stroke();
      const h = ar.tier ? 8 : 6;
      g.beginPath();
      g.moveTo(s1.x + Math.cos(ang) * 3, s1.y + Math.sin(ang) * 3);
      g.lineTo(s1.x - Math.cos(ang - 0.55) * h, s1.y - Math.sin(ang - 0.55) * h);
      g.lineTo(s1.x - Math.cos(ang + 0.55) * h, s1.y - Math.sin(ang + 0.55) * h);
      g.closePath(); g.fill();
    }
    g.restore();
  }

  function drawOverlay(G, ui) {
    const g = octx;
    g.clearRect(0, 0, KD.W, KD.H);
    try { drawLaunchPreview(g, G, ui || {}); } catch (err) { /* preview is cosmetic */ }
    // particles: comic sparks and speed lines
    for (const p of G.particles) {
      const s = project(p.x, p.y, p.h || 1);
      const a = Math.min(1, p.life / (p.max || 20));
      g.globalAlpha = a;
      if (p.kind === 'line') {
        g.strokeStyle = p.color; g.lineWidth = p.size;
        g.beginPath(); g.moveTo(s.x, s.y); g.lineTo(s.x - p.vx * 4, s.y - p.vy * 4); g.stroke();
      } else if (p.kind === 'star') {
        const pr = 1 - a; // 0..1 over its life
        const ss = pr < 0.25 ? KD.Anim.ease.outBack(pr / 0.25) * 1.25 : 1.25 - 0.45 * KD.Anim.ease.inCubic((pr - 0.25) / 0.75);
        star(g, s.x, s.y, p.size * ss, p.color);
      } else if (p.kind === 'ring') {
        g.strokeStyle = p.color; g.lineWidth = 3;
        const rr = project(p.x + p.r * (0.5 + 0.5 * KD.Anim.ease.outCubic(1 - a)), p.y, 0.2);
        g.beginPath(); g.ellipse(s.x, s.y, Math.abs(rr.x - s.x), Math.abs(rr.x - s.x) * 0.62, 0, 0, Math.PI * 2); g.stroke();
      } else {
        g.fillStyle = p.color;
        g.beginPath(); g.arc(s.x, s.y, p.size, 0, Math.PI * 2); g.fill();
      }
    }
    g.globalAlpha = 1;
    // damage % labels
    g.textAlign = 'center';
    for (const e of G.enemies) {
      if (e.falling) continue;
      const h = (e.radius || 11) * S * 2.6 + (e.airborne ? Math.min(6, e.hitstun * 0.12) : 0);
      const s = project(e.x, e.y, h);
      const txt = Math.floor(e.percent) + '%';
      const size = e.def.boss ? 18 : 13;
      // the % label punches up when it climbs (stretch), then springs back (follow-through)
      const pa = e._pctAnim || (e._pctAnim = { sp: KD.Anim.spring(), last: e.percent });
      if (e.percent > pa.last + 0.5) KD.Anim.kick(pa.sp, Math.min(0.5, 0.08 + (e.percent - pa.last) * 0.012));
      pa.last = e.percent;
      const pk = KD.Anim.step(pa.sp, 0, 1, 0.25, 0.3);
      g.save(); g.translate(s.x, s.y); g.scale(1 + pk * 0.6, 1 + pk);
      g.font = '900 ' + size + 'px "Alegreya Sans", "Trebuchet MS", system-ui, sans-serif';
      g.lineWidth = 4; g.strokeStyle = '#0b0b14';
      g.strokeText(txt, 0, 0);
      g.fillStyle = pctColor(e.percent);
      g.fillText(txt, 0, 0);
      g.restore();
      if (e.def.boss && e.stocks > 1) {
        for (let i = 0; i < e.stocks; i++) {
          g.fillStyle = '#ffd166'; g.beginPath(); g.arc(s.x - (e.stocks - 1) * 6 + i * 12, s.y - 16, 4, 0, Math.PI * 2); g.fill();
        }
      }
      if (e.shield && e.shield.max && e.shield.hp > 0) {
        const w = 28;
        g.fillStyle = '#0b0b14'; g.fillRect(s.x - w / 2 - 1, s.y + 4, w + 2, 5);
        g.fillStyle = '#7ad7ff'; g.fillRect(s.x - w / 2, s.y + 5, w * (e.shield.hp / e.shield.max), 3);
      }
    }
    if (KD.StageRender && KD.StageRender.overlay) {
      try { KD.StageRender.overlay(g, G, project); } catch (err) { console.error('[KD] StageRender.overlay failed', err); }
    }
    if (KD.ElementalRender && KD.ElementalRender.overlay) {
      try { KD.ElementalRender.overlay(g, G, project); } catch (err) { console.error('[KD] ElementalRender.overlay failed', err); }
    }
    // floating text
    for (const t of G.texts) {
      const E = KD.Anim.ease;
      const age = Math.max(0, 50 - t.life), k = Math.min(1, age / 50);
      // the sim moves text up linearly; draw it on an ease-out curve instead
      const y = t.y + age * 0.6 - 30 * E.outCubic(k);
      const s = project(t.x, y, 3);
      g.globalAlpha = t.life < 18 ? E.outCubic(t.life / 18) : 1;
      const pop = Math.min(1, age / 9);
      const sc = E.outBack(pop), sq = (1 - pop) * 0.35;
      g.save(); g.translate(s.x, s.y); g.scale(sc * (1 + sq), sc * (1 - sq * 0.6));
      g.font = '900 ' + Math.round(14 * t.scale) + 'px "Alegreya Sans", "Trebuchet MS", system-ui, sans-serif';
      g.lineWidth = 4; g.strokeStyle = '#0b0b14';
      g.strokeText(t.s, 0, 0); g.fillStyle = t.color; g.fillText(t.s, 0, 0);
      g.restore();
    }
    g.globalAlpha = 1;
  }
  function star(g, x, y, r, color) {
    g.fillStyle = color; g.strokeStyle = '#0b0b14'; g.lineWidth = 2;
    g.beginPath();
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2, rr = i % 2 ? r * 0.45 : r;
      g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
    }
    g.closePath(); g.fill(); g.stroke();
  }

  // ---------- fx (called by the sim) ----------
  R.fx = function (G, name, x, y, o) {
    const P = G.particles;
    const add = (p) => P.push(Object.assign({ x, y, vx: 0, vy: 0, life: 20, max: 20, size: 3, color: '#fff', kind: 'dot', h: 1 }, p));
    const burst = (n, color, spd, kind, size, ang, spread) => {
      for (let i = 0; i < n; i++) {
        const a = ang !== undefined ? ang + (Math.random() - 0.5) * (spread || 1) : Math.random() * Math.PI * 2;
        const v = spd * (0.4 + Math.random() * 0.8);
        add({ vx: Math.cos(a) * v, vy: Math.sin(a) * v, color, kind, size, life: 14 + Math.random() * 10, max: 24 });
      }
    };
    switch (name) {
      case 'hit': add({ kind: 'star', size: 9, color: '#fff3b0', life: 8, max: 8 }); burst(4, '#ffffff', 3, 'line', 2, o.angle, 1.2); break;
      case 'bigHit': add({ kind: 'star', size: 18, color: '#ffd166', life: 12, max: 12 }); burst(10, '#ffffff', 6, 'line', 3, o.angle, 0.9); break;
      case 'shieldHit': add({ kind: 'ring', r: 18, color: '#7ad7ff', life: 10, max: 10 }); break;
      case 'shieldBreak': burst(16, '#7ad7ff', 4, 'dot', 3); add({ kind: 'star', size: 20, color: '#7ad7ff', life: 16, max: 16 }); break;
      case 'armor': add({ kind: 'ring', r: 14, color: '#ffb703', life: 8, max: 8 }); break;
      case 'block': add({ kind: 'ring', r: 14, color: '#aaaaaa', life: 8, max: 8 }); break;
      case 'bury': burst(8, '#a07850', 2, 'dot', 3); break;
      case 'ring': add({ kind: 'ring', r: o.r || 40, color: '#ffffff', life: 12, max: 12 }); break;
      case 'ko': burst(14, '#ff4d6d', 4, 'dot', 4); add({ kind: 'star', size: 22, color: '#ff4d6d', life: 18, max: 18 }); break;
      case 'blastKO': burst(24, '#ffffff', 7, 'line', 4); add({ kind: 'star', size: 34, color: '#ffe066', life: 24, max: 24 }); break;
      case 'leak': burst(20, '#ff0054', 5, 'dot', 4); break;
      default:
        if (KD.StageRender && KD.StageRender.fx && KD.StageRender.fx(name, add, burst, o)) break;
        add({ kind: 'star', size: 10, color: (o && o.color) || '#ffffff' });
    }
  };

  // ---------- main draw ----------
  const camKick = { x: { x: 0, v: 0 }, z: { x: 0, v: 0 } };
  R.draw = function (G, ui) {
    if (!renderer) return;
    if (!G) { renderer.render(scene, camera); octx.clearRect(0, 0, KD.W, KD.H); return; }
    if (arenaFor !== G) buildArena(G);
    moverMeshes.forEach(({ m, mesh }) => mesh.position.copy(R.toWorld(m.rect[0] + m.rect[2] / 2, m.rect[1] + m.rect[3] / 2, -1.25)));
    {
      const A = KD.Anim;
      // portal swells and squashes each time something comes through
      if (portal) {
        const pu = portal.userData;
        if (pu.lastSpawn !== undefined && G.enemies.length > pu.lastCount) A.kick(pu.sp || (pu.sp = A.spring()), 0.12);
        pu.lastCount = G.enemies.length; pu.lastSpawn = 1;
        const ps = A.step(pu.sp || (pu.sp = A.spring()), 0, 1, 0.2, 0.25);
        portal.rotation.x = G.frame * 0.03;
        portal.scale.set(1 + ps, 1 - ps * 0.6, 1 + ps);
      }
      // base crystal: eased float, squash and wobble when a stock is lost
      if (baseMesh) {
        const bu = baseMesh.userData;
        if (bu.stocks !== undefined && G.stocks < bu.stocks) A.kick(bu.sp || (bu.sp = A.spring()), -0.3);
        bu.stocks = G.stocks;
        const bs = A.step(bu.sp || (bu.sp = A.spring()), 0, 1, 0.16, 0.18);
        baseMesh.rotation.y = G.frame * 0.02 + bs * 2;
        baseMesh.position.y = 3.5 + Math.sin(G.frame * 0.05) * 0.4;
        A.squash(baseMesh, bs);
      }
    }
    if (keeperObj) keeperObj.userData.animate(G.frame / 60, false);
    syncTempPits(G);
    if (KD.StageRender && KD.StageRender.animate) {
      try { KD.StageRender.animate(G, R, camera); } catch (err) { console.error('[KD] StageRender.animate failed', err); }
    }
    syncTowers(G);
    syncEnemies(G);
    if (KD.ElementalRender && KD.ElementalRender.sync) {
      try { KD.ElementalRender.sync(THREE, G, R, towerObjs, enemyObjs); } catch (err) { console.error('[KD] ElementalRender.sync failed', err); }
    }
    syncGhost(G, ui || {});
    camera.position.copy(camBase);
    camera.up.set(0, 1, 0);
    if (KD.StageRender && KD.StageRender.camera) { try { KD.StageRender.camera(G, camera); } catch (err) { /* cosmetic */ } }
    if (G.shake) { camera.position.x += (Math.random() - 0.5) * G.shake * 0.3; camera.position.z += (Math.random() - 0.5) * G.shake * 0.3; }
    // camera kick: big hits shove the camera the way the enemy flies, and a
    // punchy spring brings it back with a little overshoot (follow-through)
    if (KD.Anim) {
      const A = KD.Anim, ck = camKick;
      if (G.camKick) { A.kick(ck.x, G.camKick.x * 0.55); A.kick(ck.z, G.camKick.y * 0.55); G.camKick = null; }
      const dt = G.hitStop > 0 ? 0.25 : 1; // hit-stop slows the recoil too, so the freeze reads
      camera.position.x += A.step(ck.x, 0, dt, 0.22, 0.42);
      camera.position.z += A.step(ck.z, 0, dt, 0.22, 0.42);
    }
    renderer.render(scene, camera);
    drawOverlay(G, ui || {});
    try { drawHype(G); } catch (err) { /* cosmetic */ }
  };

  // KO streak callout (pops in with overshoot, wobbles, falls away) and the lull fast-forward tag
  function drawHype(G) {
    const g = octx;
    const t = G.streakText;
    if (t) {
      const age = 70 - t.life, inT = Math.min(1, age / 10), outT = Math.max(0, (14 - t.life) / 14);
      const sc = KD.Anim.ease.outBack(inT) * (1 + 0.08 * Math.min(4, t.n - 2)) * (1 - 0.3 * outT);
      g.save();
      g.translate(KD.W / 2, 150 - 20 * outT);
      g.rotate(Math.sin(age * 0.5) * 0.05 * (1 - inT * 0.6));
      g.scale(sc * (1 + 0.12 * (1 - inT)), sc * (1 - 0.1 * (1 - inT)));
      g.globalAlpha = 1 - outT;
      g.font = '900 34px "Alegreya Sans", "Trebuchet MS", system-ui, sans-serif';
      g.textAlign = 'center'; g.lineJoin = 'round';
      g.lineWidth = 8; g.strokeStyle = '#1a0b2e'; g.strokeText(t.s, 0, 0);
      g.fillStyle = t.n >= 4 ? '#ff5d8f' : t.n === 3 ? '#ffb703' : '#ffe066'; g.fillText(t.s, 0, 0);
      g.restore();
    }
    if (G.lull && KD.settings.skipLulls && G.speed < 3) {
      const a = 0.55 + 0.35 * Math.sin(G.frame * 0.3);
      g.save(); g.globalAlpha = a;
      g.font = '900 18px "Alegreya Sans", "Trebuchet MS", system-ui, sans-serif'; g.textAlign = 'right';
      g.lineWidth = 5; g.strokeStyle = '#0b0b14'; g.strokeText('>> fast-forward', KD.W - 14, KD.H - 16);
      g.fillStyle = '#9bf6ff'; g.fillText('>> fast-forward', KD.W - 14, KD.H - 16);
      g.restore();
    }
  }
})();

/* Knockout Defense: story overworld (KD.Overworld).
 *
 * The game opens here instead of a menu. The eight worlds of the story float
 * over the Underdraft as cel-shaded islands strung together by cable bridges.
 * Each island holds its three stages; the Keeper token walks from stage to
 * stage, and clearing a stage lights the next bridge and walks you on.
 *
 * Everything that used to live on the main menu is reachable from the map:
 * Free play (the hub's arena picker), Perks, Records and save codes, Settings.
 * B (boss key) is handled by src/engine/ui.js and works here too.
 *
 * Needs Three.js, src/story-data.js and src/story.js. Optional: src/progress.js
 * and src/hub.js (rank, gears, perks, free play, save codes).
 *
 *   KD.Overworld.open({ onPlayStage(stageId), onFreePlay(), onHub(tab) })
 *   KD.Overworld.close()
 *   KD.Overworld.isOpen()
 */
(function () {
  'use strict';
  const KD = (window.KD = window.KD || {});
  const STATE_KEY = 'kd_overworld_v1';

  // ---------- small helpers ----------
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  function loadState() {
    try { const s = JSON.parse(localStorage.getItem(STATE_KEY)); if (s && typeof s === 'object') return s; } catch (e) { /* ignore */ }
    return {};
  }
  function saveState(s) { try { localStorage.setItem(STATE_KEY, JSON.stringify(s)); } catch (e) { /* ignore */ } }

  // Stage list in play order, with the world each one belongs to.
  function stageList() {
    const D = KD.StoryData;
    const out = [];
    D.chapters.forEach((c, wi) => c.stages.forEach((s, si) => out.push({ id: s.id, stage: s, world: wi, slot: si, chapter: c })));
    D.epilogue.stages.forEach((s, si) => out.push({ id: s.id, stage: s, world: D.chapters.length, slot: si, chapter: D.epilogue }));
    return out;
  }

  // Map layout: islands left to right, zig-zagging and rising and sinking.
  const LAYOUT = [
    { x: 0, z: 6, y: 0 },
    { x: 40, z: -8, y: -1 },
    { x: 80, z: 7, y: 1 },
    { x: 120, z: -7, y: 2 },
    { x: 160, z: 7, y: 4 },
    { x: 200, z: -6, y: 2 },
    { x: 240, z: 8, y: -6 },
    { x: 280, z: -5, y: 5 },
    { x: 316, z: 8, y: 7 },  // epilogue
  ];
  const PADS = [[-7, 3], [0, -4], [7, 2]]; // stage pads on an island (x, z)
  const R_ISLAND = 13, EP_R = 7;
  const TOP = 0.8, PAD_H = 0.5;

  const EPILOGUE_THEME = { bg: '#1b1530', platform: '#6b5a2a', accent: '#ffd166', blast: '#ef476f' };

  // ---------- styles ----------
  let styled = false;
  function injectStyle() {
    if (styled) return;
    styled = true;
    const css = `
.kdo{position:absolute;inset:0;z-index:30;overflow:hidden;background:#0b0b14;user-select:none;font-family:"Trebuchet MS",system-ui,sans-serif;color:#eef}
.kdo canvas{position:absolute;inset:0;width:100%;height:100%;display:block}
.kdo-top{position:absolute;left:0;right:0;top:0;display:flex;align-items:center;gap:10px;padding:10px 14px;pointer-events:none}
.kdo-logo{font-size:26px;font-weight:900;font-style:italic;letter-spacing:1px;color:#ffd166;text-shadow:3px 3px 0 #0b0b14;line-height:.9;margin-right:auto}
.kdo-logo span{color:#ef476f}
.kdo-chip{pointer-events:auto;background:#1b1b2e;border:2px solid #0b0b14;box-shadow:3px 3px 0 #0b0b14;border-radius:999px;padding:4px 12px;font-weight:800;font-size:13px;display:flex;gap:8px;align-items:center}
.kdo-chip .xp{width:70px;height:7px;border-radius:4px;background:#ffffff22;overflow:hidden}.kdo-chip .xp i{display:block;height:100%;background:#7cf}
.kdo-chip.gold{color:#ffd166}
.kdo-menu{position:absolute;right:14px;top:58px;display:flex;flex-direction:column;gap:8px;width:150px}
.kdo-btn{all:unset;box-sizing:border-box;cursor:pointer;display:block;text-align:center;padding:8px 12px;border:2px solid #0b0b14;border-radius:10px;background:#3a3a5c;color:#fff;font-weight:800;font-size:14px;box-shadow:3px 3px 0 #0b0b14;position:relative}
.kdo-btn:hover{background:#4d4d78;transform:translate(-1px,-1px);box-shadow:4px 4px 0 #0b0b14}
.kdo-btn.go{background:#ef476f;font-size:20px;padding:10px 14px}
.kdo-btn.go:hover{background:#ff5c84}
.kdo-btn.alt{background:#06d6a0;color:#0b0b14}
.kdo-btn b.dot{position:absolute;top:-4px;right:-4px;width:12px;height:12px;border-radius:50%;background:#ffd166;border:2px solid #0b0b14}
.kdo-card{position:absolute;left:14px;bottom:14px;width:330px;background:#1b1b2e;border:3px solid #0b0b14;box-shadow:6px 6px 0 #0b0b14;border-radius:14px;padding:12px 16px 14px;transition:transform .25s}
.kdo-card .w{font-size:11px;text-transform:uppercase;letter-spacing:1px;color:#9aa3b8}
.kdo-card h2{margin:2px 0 4px;font-size:24px;font-style:italic;text-shadow:2px 2px 0 #0b0b14}
.kdo-card .st{color:#ffd166;font-size:18px;letter-spacing:2px}
.kdo-card p{margin:4px 0;color:#cfd3e6;font-size:13px}
.kdo-card .tag{display:inline-block;background:#2a2a44;border-radius:6px;padding:1px 7px;margin:2px 4px 2px 0;font-size:11px;color:#9bf6ff}
.kdo-card .tag.boss{color:#ff9ff3}.kdo-card .tag.new{color:#06d6a0}
.kdo-card .kdo-btn{margin-top:10px}
.kdo-hint{position:absolute;left:0;right:0;bottom:4px;text-align:center;color:#8890aa;font-size:11px;pointer-events:none;text-shadow:1px 1px 0 #0b0b14}
.kdo-labels{position:absolute;inset:0;pointer-events:none;transition:opacity .3s}
.kdo-wl{position:absolute;transform:translate(-50%,-100%);white-space:nowrap;text-align:center;font-weight:900;font-style:italic;text-transform:uppercase;font-size:17px;letter-spacing:1px;text-shadow:2px 2px 0 #0b0b14,-1px -1px 0 #0b0b14,1px -1px 0 #0b0b14,-1px 1px 0 #0b0b14}
.kdo-wl small{display:block;font-size:11px;font-style:normal;color:#eef;opacity:.85;letter-spacing:0}
.kdo-nl{position:absolute;transform:translate(-50%,-100%);font-weight:900;font-size:12px;background:#0b0b14cc;border-radius:6px;padding:0 5px;white-space:nowrap;text-align:center}
.kdo-nl i{font-style:normal;color:#ffd166;display:block;font-size:10px;letter-spacing:1px}
.kdo-nl.lock{color:#667}
.kdo-banner{position:absolute;left:50%;top:70px;transform:translateX(-50%) scale(.6);opacity:0;transition:all .45s cubic-bezier(.3,1.6,.5,1);text-align:center;pointer-events:none;width:640px}
.kdo-banner.on{opacity:1;transform:translateX(-50%) scale(1)}
.kdo-banner h1{margin:0;font-size:40px;font-style:italic;font-weight:900;text-shadow:4px 4px 0 #0b0b14;line-height:1}
.kdo-banner p{margin:8px auto 0;max-width:520px;background:#1b1b2ee6;border:2px solid #0b0b14;border-radius:10px;padding:6px 12px;color:#dde;font-size:14px}
.kdo-pop{position:absolute;right:172px;top:58px;width:260px;background:#1b1b2e;border:3px solid #0b0b14;box-shadow:6px 6px 0 #0b0b14;border-radius:14px;padding:12px;display:none}
.kdo-pop.on{display:block}
.kdo-pop h3{margin:0 0 8px}
.kdo-pop .kd-btn{display:block;width:100%;margin:4px 0}
.kdo-pop .keys{color:#889;font-size:11px;margin-top:8px;line-height:1.5}
.kdo-toast{position:absolute;left:50%;top:120px;transform:translateX(-50%);background:#ef476f;color:#fff;font-weight:800;border:2px solid #0b0b14;box-shadow:3px 3px 0 #0b0b14;border-radius:10px;padding:6px 14px;opacity:0;transition:opacity .3s;pointer-events:none}
.kdo-toast.on{opacity:1}
`;
    const el = document.createElement('style');
    el.textContent = css;
    document.head.appendChild(el);
  }

  // ---------- toon helpers (same look as the battle renderer) ----------
  let gradTex = null;
  function gradient() {
    if (gradTex) return gradTex;
    const data = new Uint8Array([70, 70, 70, 255, 160, 160, 160, 255, 255, 255, 255, 255]);
    gradTex = new THREE.DataTexture(data, 3, 1, THREE.RGBAFormat);
    gradTex.minFilter = gradTex.magFilter = THREE.NearestFilter;
    gradTex.needsUpdate = true;
    return gradTex;
  }
  const INK = 0x0b0b14;
  function toon(color, extra) { return new THREE.MeshToonMaterial(Object.assign({ color, gradientMap: gradient() }, extra || {})); }
  function mesh(geo, color, outline, extra) {
    const m = new THREE.Mesh(geo, toon(color, extra));
    if (outline !== 0) {
      const o = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: INK, side: THREE.BackSide }));
      o.scale.setScalar(outline || 1.08);
      m.add(o);
    }
    return m;
  }
  function col(hex) { return new THREE.Color(hex); }
  function shade(hex, f) { return col(hex).multiplyScalar(f); }
  function grey(hex, t) {
    const c = col(hex); const g = (c.r + c.g + c.b) / 3;
    return c.lerp(new THREE.Color(g * 0.7, g * 0.7, g * 0.75), t);
  }

  // ---------- module state ----------
  let root = null, ui = null, opts = null;
  let renderer, scene, camera, raycaster, clock;
  let nodes = [], links = [], islands = [], anim = [], clouds = [];
  let token = null, pip = null, ring = null, arrow = null;
  let cur = 0, walking = null, walkQueue = [];
  let camTarget = new (window.THREE ? THREE.Vector3 : Object)();
  let panX = 0, drag = null, hover = -1, raf = 0, last = 0;
  let state = {};

  const D = () => KD.StoryData;
  const unlocked = (i) => KD.Story.isUnlocked(nodes[i].id);
  const starsOf = (i) => (KD.Story.stars()[nodes[i].id] || 0);

  function themeOf(w) {
    const D0 = D();
    if (w >= D0.chapters.length) return EPILOGUE_THEME;
    const c = D0.chapters[w];
    return (D0.themes && D0.themes[c.theme]) || EPILOGUE_THEME;
  }
  function worldUnlocked(w) {
    const first = nodes.find((n) => n.world === w);
    return first ? KD.Story.isUnlocked(first.id) : false;
  }

  // ---------- scene building ----------
  function skyTexture() {
    const c = document.createElement('canvas');
    c.width = 4; c.height = 256;
    const g = c.getContext('2d');
    const gr = g.createLinearGradient(0, 0, 0, 256);
    gr.addColorStop(0, '#1a2a5e'); gr.addColorStop(0.55, '#3b2a63'); gr.addColorStop(1, '#13081f');
    g.fillStyle = gr; g.fillRect(0, 0, 4, 256);
    return new THREE.CanvasTexture(c);
  }

  function build() {
    scene = new THREE.Scene();
    scene.background = skyTexture();
    scene.fog = new THREE.Fog(0x2a1f4a, 70, 170);
    camera = new THREE.PerspectiveCamera(38, 1180 / 600, 1, 400);
    scene.add(new THREE.AmbientLight(0xffffff, 0.5));
    const sun = new THREE.DirectionalLight(0xffffff, 0.85);
    sun.position.set(-30, 80, 40);
    scene.add(sun);

    // The Underdraft: a glowing violet sea far below, with slow swirls.
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(900, 300), new THREE.MeshBasicMaterial({ color: 0x3a1650 }));
    sea.rotation.x = -Math.PI / 2; sea.position.set(160, -40, 0);
    scene.add(sea);
    for (let i = 0; i < 14; i++) {
      const sw = new THREE.Mesh(new THREE.TorusGeometry(6 + (i % 4) * 4, 0.35, 4, 40), new THREE.MeshBasicMaterial({ color: i % 2 ? 0x7d3cc8 : 0xe056fd, transparent: true, opacity: 0.35 }));
      sw.rotation.x = -Math.PI / 2;
      sw.position.set(-30 + i * 27, -39.5, (i % 3 - 1) * 30);
      scene.add(sw);
      anim.push((t) => { sw.rotation.z = t * (i % 2 ? 0.1 : -0.12); });
    }

    nodes = stageList().map((n) => Object.assign({}, n));
    const worlds = D().chapters.length + 1;
    for (let w = 0; w < worlds; w++) buildIsland(w);

    // links between consecutive stages: straight hops on an island, sagging bridges between islands
    links = [];
    for (let i = 0; i + 1 < nodes.length; i++) {
      const a = nodes[i].pos, b = nodes[i + 1].pos;
      const pts = [];
      const bridge = nodes[i].world !== nodes[i + 1].world;
      const n = Math.max(2, Math.round(a.distanceTo(b) / 0.6));
      for (let k = 0; k <= n; k++) {
        const t = k / n;
        const p = a.clone().lerp(b, t);
        if (bridge) p.y -= Math.sin(Math.PI * t) * 3;
        pts.push(p);
      }
      const dots = [];
      const step = bridge ? 2 : 3;
      for (let k = step; k < pts.length - step + 1; k += step) {
        const d = mesh(new THREE.SphereGeometry(bridge ? 0.32 : 0.38, 8, 6), 0xffffff, 1.25);
        d.position.copy(pts[k]);
        if (!bridge) d.position.y -= 0.35;
        scene.add(d);
        dots.push(d);
      }
      links.push({ pts, dots, bridge, len: pathLen(pts) });
    }

    // Keeper token and Pip
    token = new THREE.Group();
    if (KD.buildKeeperMesh) {
      // the Keeper is a wizard (src/keeper-model.js)
      const wiz = KD.buildKeeperMesh(THREE, mesh);
      wiz.scale.setScalar(0.85);
      token.add(wiz);
      token.userData.wiz = wiz;
    } else {
      const body = mesh(new THREE.CylinderGeometry(0.75, 1.0, 1.8, 12), 0xf5f5f5, 1.12);
      body.position.y = 0.9;
      const head = mesh(new THREE.SphereGeometry(0.75, 14, 10), 0xffd8b0, 1.1);
      head.position.y = 2.45;
      token.add(body, head);
    }
    const eyeM = new THREE.MeshBasicMaterial({ color: INK });
    const shadow = new THREE.Mesh(new THREE.CircleGeometry(1.1, 16), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35 }));
    shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.03;
    token.userData.shadow = shadow;
    scene.add(token, shadow);

    if (KD.buildPipMesh) {
      pip = KD.buildPipMesh(THREE, mesh);
    } else {
      pip = new THREE.Group();
      const pb = mesh(new THREE.SphereGeometry(0.45, 12, 10), 0x54a0ff, 1.12);
      const pe = new THREE.Mesh(new THREE.SphereGeometry(0.1, 6, 6), eyeM); pe.position.set(0, 0.08, 0.4);
      pip.add(pb, pe);
    }
    scene.add(pip);

    // selection ring and "next fight" arrow
    ring = new THREE.Mesh(new THREE.TorusGeometry(2.4, 0.18, 6, 32), new THREE.MeshBasicMaterial({ color: 0xffd166 }));
    ring.rotation.x = Math.PI / 2;
    scene.add(ring);
    arrow = mesh(new THREE.ConeGeometry(0.8, 1.6, 4), 0xffd166, 1.15);
    arrow.rotation.x = Math.PI;
    scene.add(arrow);

    // drifting clouds
    for (let i = 0; i < 22; i++) {
      const g = new THREE.Group();
      const n = 3 + (i % 3);
      for (let k = 0; k < n; k++) {
        const s = mesh(new THREE.SphereGeometry(2 + (k % 2), 10, 8), 0xe8e4ff, 1.05);
        s.scale.y = 0.55;
        s.position.set(k * 2.4 - n, (k % 2) * 0.6, (k % 3) * 0.8);
        g.add(s);
      }
      g.position.set(-40 + i * 17, i % 2 ? -14 : 14 + (i % 4), i % 2 ? 26 - (i % 5) * 3 : -30 + (i % 4) * 3);
      g.userData.speed = 0.6 + (i % 4) * 0.25;
      scene.add(g);
      clouds.push(g);
    }
  }

  function pathLen(pts) { let l = 0; for (let i = 1; i < pts.length; i++) l += pts[i].distanceTo(pts[i - 1]); return l; }

  function buildIsland(w) {
    const L = LAYOUT[w];
    const ep = w === D().chapters.length;
    const th = themeOf(w);
    const open = worldUnlocked(w);
    const r = ep ? EP_R : R_ISLAND;
    const tint = (hex, f) => { const c = f ? shade(hex, f) : col(hex); return open ? c : grey('#' + c.getHexString(), 0.75); };
    const g = new THREE.Group();
    g.position.set(L.x, L.y, L.z);
    g.userData.open = open;

    // turf top, rocky underside, accent rim
    const top = mesh(new THREE.CylinderGeometry(r, r * 0.94, TOP * 2, 9), tint(th.platform), 1.04);
    g.add(top);
    const rock = mesh(new THREE.ConeGeometry(r * 0.94, r * 1.25, 9), tint(th.platform, 0.45), 1.04);
    rock.rotation.x = Math.PI; rock.position.y = -TOP - r * 0.62;
    g.add(rock);
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.005, r * 1.005, 0.35, 9, 1, true), toon(tint(th.accent)));
    rim.position.y = TOP - 0.2;
    g.add(rim);
    // little rocks floating under the island
    for (let k = 0; k < 3; k++) {
      const s = mesh(new THREE.ConeGeometry(1.2 + k * 0.4, 2.6, 6), tint(th.platform, 0.4), 1.1);
      s.rotation.x = Math.PI;
      const a = k * 2.1 + w;
      s.position.set(Math.cos(a) * (r + 2.5), -4 - k * 2, Math.sin(a) * (r + 2.5));
      g.add(s);
      const base = s.position.y;
      anim.push((t) => { s.position.y = base + Math.sin(t * 0.9 + k + w) * 0.5; });
    }
    decorate(g, ep ? 'epilogue' : D().chapters[w].theme, th, tint, r);
    scene.add(g);

    const pads = ep ? [[0, 0]] : PADS;
    nodes.filter((n) => n.world === w).forEach((n, si) => {
      const [px, pz] = pads[si] || [0, 0];
      const boss = !!n.stage.boss;
      const pr = boss ? 2.1 : 1.6;
      const pad = mesh(new THREE.CylinderGeometry(pr, pr * 1.1, PAD_H, 16), 0x777788, 1.1);
      pad.position.set(L.x + px, L.y + TOP + PAD_H / 2, L.z + pz);
      pad.userData.index = nodes.indexOf(n);
      scene.add(pad);
      n.pad = pad;
      n.pos = new THREE.Vector3(L.x + px, L.y + TOP + PAD_H, L.z + pz);
      n.theme = th;
      if (boss) {
        // boss pad: a tall banner in the world's accent colour
        const pole = mesh(new THREE.CylinderGeometry(0.12, 0.12, 4.4, 5), 0xdfe6e9, 1.3);
        pole.position.set(pr - 0.3, 2.2, -0.4);
        const flag = mesh(new THREE.BoxGeometry(1.8, 1.1, 0.12), th.accent, 1.12);
        flag.position.set(pr + 0.6, 3.7, -0.4);
        pad.add(pole, flag);
        n.flag = flag;
        anim.push((t) => { flag.rotation.y = Math.sin(t * 3 + w) * 0.25; });
      }
    });
    islands.push({ w, group: g, center: new THREE.Vector3(L.x, L.y, L.z), r, open, theme: th });
  }

  // Theme set-dressing. Original shapes only, kept chunky for the toon look.
  function decorate(g, theme, th, tint, r) {
    const y0 = TOP;
    const put = (m, x, y, z) => { m.position.set(x, y0 + y, z); g.add(m); return m; };
    if (theme === 'plaza') {
      [[-10, -5], [10, -6], [-3, 8], [11, 6]].forEach(([x, z], i) => {
        put(mesh(new THREE.CylinderGeometry(0.18, 0.25, 4, 6), 0x2d3436, 1.2), x, 2, z);
        const bulb = put(mesh(new THREE.SphereGeometry(0.55, 10, 8), tint(th.accent), 1.15), x, 4.2, z);
        anim.push((t) => { bulb.scale.setScalar(1 + Math.sin(t * 4 + i) * 0.08); });
      });
      const stand = put(mesh(new THREE.BoxGeometry(9, 2.2, 2.4), tint('#5f6b9a'), 1.05), -1, 1.1, -10);
      stand.rotation.x = -0.25;
    } else if (theme === 'sieve') {
      [[-3, 4, 1.6], [4, -1, 1.3], [-6, -6, 1.1], [9, 6, 1.2], [3, 8, 0.9]].forEach(([x, z, rr]) => {
        const h = new THREE.Mesh(new THREE.CircleGeometry(rr, 12), new THREE.MeshBasicMaterial({ color: 0x0b0710 }));
        h.rotation.x = -Math.PI / 2; put(h, x, 0.02, z);
      });
      [[-9, -4], [7, -8], [10, 1]].forEach(([x, z], i) => put(mesh(new THREE.DodecahedronGeometry(1.2 + i * 0.3), tint(th.accent, 0.7), 1.1), x, 0.8, z));
    } else if (theme === 'tidewheel') {
      const wheel = new THREE.Group();
      wheel.add(mesh(new THREE.TorusGeometry(5, 0.45, 6, 20), tint(th.accent), 1.08));
      for (let k = 0; k < 6; k++) {
        const s = mesh(new THREE.BoxGeometry(0.3, 10, 0.3), tint(th.platform, 1.3), 0);
        s.rotation.z = (k / 6) * Math.PI; wheel.add(s);
      }
      put(wheel, 0, 5.2, -10);
      anim.push((t) => { wheel.rotation.z = t * 0.6; });
      [[-9, 7], [10, -3]].forEach(([x, z]) => put(mesh(new THREE.CylinderGeometry(1.2, 1.2, 0.8, 10), tint('#b2bec3'), 1.1), x, 0.4, z));
    } else if (theme === 'glasshouse') {
      const dome = new THREE.Mesh(new THREE.SphereGeometry(5.5, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), toon(tint(th.accent), { transparent: true, opacity: 0.35 }));
      put(dome, 1, 0, -8);
      const frame = new THREE.Mesh(new THREE.SphereGeometry(5.55, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshBasicMaterial({ color: INK, wireframe: true }));
      put(frame, 1, 0, -8);
      [[-10, -2], [-8, 8], [10, 5], [11, -5], [2, -8]].forEach(([x, z], i) => {
        const tr = put(mesh(new THREE.ConeGeometry(1.4, 3.6, 7), tint('#2ecc71', 0.8 + (i % 2) * 0.2), 1.1), x, 2.6, z);
        put(mesh(new THREE.CylinderGeometry(0.25, 0.3, 1, 5), tint('#6d4c41'), 0), x, 0.5, z);
        anim.push((t) => { tr.rotation.z = Math.sin(t * 1.5 + i) * 0.06; });
      });
    } else if (theme === 'stormspire') {
      const spire = put(mesh(new THREE.ConeGeometry(2, 14, 6), tint(th.platform, 1.4), 1.05), 0, 7, -9);
      const tip = put(mesh(new THREE.OctahedronGeometry(1), tint(th.accent), 1.15), 0, 14.6, -9);
      const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 30, 4), new THREE.MeshBasicMaterial({ color: 0xf9f871 }));
      put(bolt, 0, 29, -9);
      anim.push((t) => { tip.rotation.y = t * 2; const f = (t % 3.7) < 0.12; bolt.visible = f && g.userData.open; tip.scale.setScalar(f ? 1.6 : 1); });
      void spire;
      [[-10, 4], [10, 6]].forEach(([x, z]) => put(mesh(new THREE.CylinderGeometry(0.2, 0.2, 5, 5), 0x95a5a6, 1.2), x, 2.5, z));
    } else if (theme === 'frostline') {
      [[-10, -4, 3], [-7, -9, 4.5], [9, -7, 3.6], [11, 3, 2.6], [-11, 6, 2.2], [3, -10, 3]].forEach(([x, z, h]) => {
        put(mesh(new THREE.ConeGeometry(1, h, 5), tint(th.accent), 1.1), x, h / 2, z);
      });
      const ice = new THREE.Mesh(new THREE.CircleGeometry(4, 9), toon(tint('#dff9fb'), { transparent: true, opacity: 0.7 }));
      ice.rotation.x = -Math.PI / 2; put(ice, 2, 0.03, 7);
    } else if (theme === 'underdraft') {
      [[-9, -5], [8, -8], [11, 4], [-10, 6], [1, -10]].forEach(([x, z], i) => {
        const c = put(mesh(new THREE.OctahedronGeometry(1.2 + (i % 3) * 0.5), tint(th.accent), 1.1), x, 2, z);
        c.scale.y = 1.8;
        anim.push((t) => { c.position.y = y0 + 2 + Math.sin(t * 1.3 + i) * 0.6; c.rotation.y = t * 0.5 + i; });
      });
    } else if (theme === 'anchor') {
      const ringM = put(mesh(new THREE.TorusGeometry(6, 0.8, 8, 28), tint(th.accent), 1.06), 0, 7, -9);
      anim.push((t) => { ringM.rotation.y = Math.sin(t * 0.4) * 0.3; });
      // chain hanging from the island into the Underdraft
      for (let k = 0; k < 14; k++) {
        const link = mesh(new THREE.TorusGeometry(0.9, 0.28, 5, 10), tint('#8d7b68'), 1.1);
        link.rotation.y = k % 2 ? Math.PI / 2 : 0;
        link.position.set(0, -6 - k * 1.5, 0);
        g.add(link);
      }
    } else if (theme === 'epilogue') {
      const cup = put(mesh(new THREE.CylinderGeometry(1.4, 0.6, 2.2, 10), tint('#ffd166'), 1.1), 0, 3.6, -3);
      put(mesh(new THREE.CylinderGeometry(0.3, 0.3, 1.6, 6), tint('#ffd166'), 1.1), 0, 1.8, -3);
      anim.push((t) => { cup.rotation.y = t; });
    }
  }

  // ---------- colours by progress ----------
  function refreshColors() {
    const stars = KD.Story.stars();
    nodes.forEach((n, i) => {
      const ok = KD.Story.isUnlocked(n.id);
      const st = stars[n.id] || 0;
      const c = !ok ? col('#4a4a5a') : st ? col(n.theme.accent) : col('#f5f5f5');
      n.pad.material.color.copy(c);
      n.open = ok;
      if (n.flag) n.flag.material.color.copy(ok ? col(n.theme.accent) : col('#555566'));
      if (i < links.length) {
        const lit = KD.Story.isUnlocked(nodes[i + 1].id);
        const lc = lit ? col(nodes[i + 1].theme.accent) : col('#3b3b4d');
        links[i].dots.forEach((d) => d.material.color.copy(lc));
        links[i].lit = lit;
      }
    });
  }

  function furthest() {
    let f = 0;
    nodes.forEach((n, i) => { if (KD.Story.isUnlocked(n.id)) f = i; });
    return f;
  }

  // ---------- walking ----------
  function placeToken(i) {
    cur = i;
    token.position.copy(nodes[i].pos);
    state.node = nodes[i].id; saveState(state);
  }
  function walkTo(target) {
    target = Math.max(0, Math.min(nodes.length - 1, target));
    walkQueue = [];
    const from = walking ? walking.to : cur;
    if (target === from) { if (!walking) updateCard(); return; }
    const dir = target > from ? 1 : -1;
    for (let i = from + dir; dir > 0 ? i <= target : i >= target; i += dir) walkQueue.push(i);
    if (!walking) nextStep();
  }
  function nextStep() {
    const to = walkQueue.shift();
    if (to === undefined) { walking = null; updateCard(); return; }
    const forward = to > cur;
    const link = links[forward ? cur : to];
    const pts = forward ? link.pts : link.pts.slice().reverse();
    walking = { to, pts, len: link.len, d: 0, bridge: link.bridge, speed: link.bridge ? 22 : 14 };
    if (nodes[to].world !== nodes[cur].world) showWorldBanner(nodes[to].world);
  }
  function stepWalk(dt) {
    if (!walking) return;
    const w = walking;
    // ease in at the start of a walk and ease out into the next stage
    const edge = Math.min(w.d, w.len - w.d);
    const easeMul = walkQueue.length ? 1 : Math.max(0.3, Math.min(1, edge / 3 + 0.3));
    w.d = Math.min(w.len, w.d + w.speed * dt * (walkQueue.length ? 1.6 : 1) * easeMul);
    let d = w.d, i = 1;
    while (i < w.pts.length - 1 && d > w.pts[i].distanceTo(w.pts[i - 1])) { d -= w.pts[i].distanceTo(w.pts[i - 1]); i++; }
    const a = w.pts[i - 1], b = w.pts[i];
    const seg = a.distanceTo(b) || 1;
    token.position.copy(a).lerp(b, Math.min(1, d / seg));
    // hop: little bounces on bridges, one arc on island hops
    const hopLen = w.bridge ? 2 : w.len;
    const hop = Math.abs(Math.sin((w.d / hopLen) * Math.PI));
    token.position.y += hop * (w.bridge ? 0.7 : 1.6);
    token.userData.hop = hop;
    const dx = b.x - a.x, dz = b.z - a.z;
    if (dx || dz) {
      // turn with an eased spring instead of snapping
      const want = Math.atan2(dx, dz);
      let diff = want - token.rotation.y;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      token.rotation.y += diff * Math.min(1, dt * 10);
    }
    if (w.d >= w.len) {
      cur = w.to;
      token.position.copy(nodes[cur].pos);
      state.node = nodes[cur].id; saveState(state);
      nextStep();
    }
  }

  // ---------- DOM ----------
  // Hand-inked glyph from src/glyphs.js, or a text fallback.
  const G = (name, txt) => (KD.Glyph ? KD.Glyph(name) : txt);
  function buildUI() {
    injectStyle();
    root = document.createElement('div');
    root.className = 'kdo';
    root.innerHTML =
      '<div class="kdo-labels"></div>' +
      '<div class="kdo-top"><div class="kdo-logo">Knockout<span>Defense</span></div><div class="kdo-chips" style="display:flex;gap:8px"></div></div>' +
      '<div class="kdo-menu">' +
      (window.Progress && Progress.openHub ? '<button class="kdo-btn alt" data-act="free">Free Play</button>' +
        '<button class="kdo-btn" data-act="perks">Perks</button>' +
        '<button class="kdo-btn" data-act="collection">Collection</button>' +
        '<button class="kdo-btn" data-act="records">Records &amp; save code</button>' : '') +
      '<button class="kdo-btn" data-act="settings">Settings</button></div>' +
      '<div class="kdo-pop"></div>' +
      '<div class="kdo-card"></div>' +
      '<div class="kdo-banner"></div>' +
      '<div class="kdo-toast"></div>' +
      '<div class="kdo-hint">&larr; &rarr; walk &middot; Enter fight &middot; click a stage to walk there &middot; drag to look around &middot; B boss key</div>';
    root.insertBefore(renderer.domElement, root.firstChild);
    ui = {
      labels: root.querySelector('.kdo-labels'),
      chips: root.querySelector('.kdo-chips'),
      card: root.querySelector('.kdo-card'),
      banner: root.querySelector('.kdo-banner'),
      pop: root.querySelector('.kdo-pop'),
      toast: root.querySelector('.kdo-toast'),
      menu: root.querySelector('.kdo-menu'),
    };
    // world + node labels
    islands.forEach((isl) => {
      const el = document.createElement('div');
      el.className = 'kdo-wl';
      ui.labels.appendChild(el);
      isl.label = el;
    });
    nodes.forEach((n) => {
      const el = document.createElement('div');
      el.className = 'kdo-nl';
      ui.labels.appendChild(el);
      n.label = el;
    });

    ui.menu.addEventListener('click', (ev) => {
      const b = ev.target.closest('button'); if (!b) return;
      const act = b.dataset.act;
      if (act === 'settings') { toggleSettings(); return; }
      if (act === 'free') { if (opts.onFreePlay) opts.onFreePlay(); return; }
      if (opts.onHub) opts.onHub(act);
    });
    ui.card.addEventListener('click', (ev) => {
      const b = ev.target.closest('button'); if (!b) return;
      if (b.dataset.act === 'play') play();
    });
    ui.pop.addEventListener('click', (ev) => {
      const b = ev.target.closest('button'); if (!b) return;
      if (KD.UI && KD.UI.settingsClick) KD.UI.settingsClick(b);
      if (b.dataset.act === 'replay') { toggleSettings(false); KD.Story.play('ow_intro'); }
    });

    const cv = renderer.domElement;
    cv.addEventListener('pointerdown', (ev) => { drag = { x: ev.clientX, pan: panX, moved: false }; });
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    cv.addEventListener('wheel', (ev) => { ev.preventDefault(); panX += (ev.deltaY + ev.deltaX) * 0.05; }, { passive: false });
    document.addEventListener('keydown', onKey);
  }

  function scaleOf() {
    const r = renderer.domElement.getBoundingClientRect();
    return r.width / 1180 || 1;
  }
  function pick(ev) {
    const r = renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    const hits = raycaster.intersectObjects(nodes.map((n) => n.pad), false);
    return hits.length ? hits[0].object.userData.index : -1;
  }
  function onMove(ev) {
    if (!root) return;
    if (drag && (ev.buttons & 1)) {
      const dx = (ev.clientX - drag.x) / scaleOf();
      if (Math.abs(dx) > 4) drag.moved = true;
      panX = drag.pan - dx * 0.09;
      return;
    }
    if (ev.target !== renderer.domElement) { if (hover !== -1) { hover = -1; updateCard(); } return; }
    const h = pick(ev);
    if (h !== hover) { hover = h; renderer.domElement.style.cursor = h >= 0 ? 'pointer' : 'grab'; updateCard(); }
  }
  function onUp(ev) {
    if (!root || !drag) return;
    const wasDrag = drag.moved;
    drag = null;
    if (wasDrag || ev.target !== renderer.domElement) return;
    const i = pick(ev);
    if (i < 0) return;
    if (!unlocked(i)) { toast('Locked. Clear ' + nodes[furthest()].id + ' to light the way.'); return; }
    panX = 0;
    if (i === cur && !walking) play();
    else walkTo(i);
  }
  function onKey(ev) {
    if (!root || KD.Story.isOpen()) return;
    if (document.getElementById('kd-bosskey') && document.getElementById('kd-bosskey').classList.contains('on')) return;
    if (ev.target && /input|textarea|select/i.test(ev.target.tagName)) return;
    if (window.Progress && Progress.isHubOpen && Progress.isHubOpen()) return;
    const k = ev.key;
    const at = walking ? walking.to : cur;
    if (k === 'ArrowRight' || k === 'd' || k === 'ArrowUp' || k === 'w') {
      if (at + 1 < nodes.length && unlocked(at + 1)) { panX = 0; walkTo(at + 1); }
      else if (at + 1 < nodes.length) toast('Clear this stage to open the next one.');
    } else if (k === 'ArrowLeft' || k === 'a' || k === 'ArrowDown' || k === 's') {
      if (at > 0) { panX = 0; walkTo(at - 1); }
    } else if (k === 'Enter' || k === ' ') { if (!walking) play(); }
    else if (k === 'Escape') toggleSettings(false);
    else return;
    ev.preventDefault();
  }

  function toggleSettings(on) {
    const show = on === undefined ? !ui.pop.classList.contains('on') : on;
    if (show) {
      ui.pop.innerHTML = '<h3>Settings</h3>' + (KD.UI && KD.UI.settingsHtml ? KD.UI.settingsHtml() : '') +
        (KD.StoryData.scenes.ow_intro ? '<button class="kd-btn kd-small" data-act="replay">Replay the map intro</button>' : '') +
        '<div class="keys">In a stage: Space/P pause &middot; N next wave &middot; F speed &middot; 1-9 build &middot; X sell &middot; Esc cancel<br>' +
        'Anywhere: B boss key (hides the game). The game pauses itself when you switch tabs.</div>';
    }
    ui.pop.classList.toggle('on', show);
  }

  let toastT = 0;
  function toast(msg) {
    ui.toast.textContent = msg;
    ui.toast.classList.add('on');
    clearTimeout(toastT);
    toastT = setTimeout(() => ui.toast.classList.remove('on'), 1800);
  }

  let bannerT = 0;
  function showWorldBanner(w) {
    const ep = w >= D().chapters.length;
    const c = ep ? D().epilogue : D().chapters[w];
    const th = themeOf(w);
    const title = c.title.replace(/^World \d+:\s*/, '');
    ui.banner.innerHTML = '<div class="kicker">' + (ep ? 'Epilogue' : 'World ' + (w + 1)) + '</div>' +
      '<h1 style="--accent:' + th.accent + '">' + esc(title.replace(/^Epilogue:\s*/, '')) + '</h1>' + (c.blurb ? '<p>' + esc(c.blurb) + '</p>' : '');
    ui.banner.classList.add('on');
    ui.labels.style.opacity = '0';
    clearTimeout(bannerT);
    bannerT = setTimeout(() => { if (!ui) return; ui.banner.classList.remove('on'); ui.labels.style.opacity = ''; }, 3200);
  }

  function renderChips() {
    const stars = KD.Story.stars();
    const total = nodes.filter((n) => !n.stage.endless).length * 3;
    const got = nodes.reduce((s, n) => s + (stars[n.id] || 0), 0);
    let html = '';
    if (window.Progress && Progress.rankInfo) {
      const ri = Progress.rankInfo();
      html += '<div class="kdo-chip" title="Rank goes up with XP from every run">Rank ' + ri.rank +
        '<span class="xp"><i style="width:' + (ri.max ? 100 : (100 * ri.into / ri.need)) + '%"></i></span></div>';
      html += '<div class="kdo-chip gears" title="Gears: spend them on Perks">' + G('gear', '&#9881;') + ' ' + Math.floor(Progress.get().gears) + '</div>';
    }
    html += '<div class="kdo-chip gold" title="Story stars">' + G('star', '&#9733;') + ' ' + got + ' / ' + total + '</div>';
    ui.chips.innerHTML = html;
    // a dot on Perks when one is affordable
    const pb = ui.menu.querySelector('[data-act="perks"]');
    if (pb && window.Progress && Progress.PERKS) {
      const can = Progress.PERKS.some((p) => Progress.perkState(p.id).canBuy);
      pb.innerHTML = 'Perks' + (can ? '<b class="dot" title="You can buy a perk"></b>' : '');
    }
  }

  function updateCard() {
    if (!ui) return;
    const i = hover >= 0 ? hover : (walking ? walking.to : cur);
    const n = nodes[i];
    const s = n.stage;
    const ok = unlocked(i);
    const th = n.theme;
    const st = starsOf(i);
    const wname = n.chapter.title;
    const isHere = i === cur && !walking;
    if (!ok) {
      ui.card.innerHTML = '<div class="w">' + esc(wname.replace(/:.*/, '')) + '</div><h2 class="locked">' + G('lock', '') + ' ' + esc(n.id) + ' &middot; ???</h2>' +
        '<p>Clear the stage before it to light the bridge.</p>';
      return;
    }
    const boss = s.boss && D().bosses[s.boss];
    let saved = null;
    if (window.Progress && Progress.loadRunState) { try { saved = Progress.loadRunState(); } catch (e) { saved = null; } }
    const resume = saved && saved.stageId === n.id;
    ui.card.innerHTML =
      '<div class="w" style="color:' + th.accent + '">' + esc(wname) + '</div>' +
      '<h2>' + esc(n.id) + ' &middot; ' + esc(s.title) + '</h2>' +
      (s.endless ? '' : '<div class="st">' + (KD.Glyph ? KD.Glyph.stars(st, 3) : '&#9733;'.repeat(st) + '<span style="color:#555">' + '&#9733;'.repeat(3 - st) + '</span>') + '</div>') +
      '<p>' + esc(s.goal || '') + '</p>' +
      (s.bonus ? '<p class="bonus">' + G('star', '&#9733;') + ' Bonus: ' + esc(s.bonus.text) + '</p>' : '') +
      '<div>' + (boss ? '<span class="tag boss">Boss: ' + esc(boss.name) + '</span>' : '') +
      (s.unlocks || []).map((t) => '<span class="tag new">New: ' + esc((KD.TOWERS && KD.TOWERS[t] && KD.TOWERS[t].name) || t) + '</span>').join('') +
      (s.modifiers || []).slice(0, 3).map((m) => '<span class="tag">' + esc(String(m).replace(/_/g, ' ')) + '</span>').join('') + '</div>' +
      (isHere ? '<button class="kdo-btn go" data-act="play">' + (resume ? 'Continue (wave ' + ((saved.wave || 0) + 1) + ')' : st ? 'Replay' : 'Fight!') + ' <small style="font-size:12px;opacity:.7">Enter</small></button>'
        : '<p class="muted" style="margin-top:10px">' + (hover >= 0 ? 'Click to walk here.' : 'Walking...') + '</p>');
  }

  function updateLabels() {
    const v = new THREE.Vector3();
    const W = 1180, H = 600;
    const proj = (p, h) => { v.copy(p); v.y += h; v.project(camera); return { x: (v.x + 1) / 2 * W, y: (1 - v.y) / 2 * H, ok: v.z < 1 && v.x > -1.3 && v.x < 1.3 }; };
    islands.forEach((isl) => {
      const p = proj(isl.center, isl.w >= D().chapters.length ? 10 : 19);
      const el = isl.label;
      el.style.display = p.ok ? '' : 'none';
      if (!p.ok) return;
      el.style.left = p.x + 'px'; el.style.top = p.y + 'px';
      const ep = isl.w >= D().chapters.length;
      const c = ep ? D().epilogue : D().chapters[isl.w];
      const open = worldUnlocked(isl.w);
      const key = open + '|' + (isl.w < D().chapters.length ? c.stages.map((s) => KD.Story.stars()[s.id] || 0).join('') : '');
      if (el.dataset.key !== key) {
        el.dataset.key = key;
        const name = c.title.replace(/^World \d+:\s*/, '').replace(/^Epilogue:\s*/, '');
        const got = c.stages.reduce((a, s) => a + (KD.Story.stars()[s.id] || 0), 0);
        el.style.color = open ? isl.theme.accent : '#778';
        el.innerHTML = (ep ? 'Epilogue' : 'World ' + (isl.w + 1)) + '<br>' + (open ? esc(name) : '???') +
          (open && !ep ? '<small>' + G('star', '&#9733;') + ' ' + got + ' / ' + c.stages.length * 3 + '</small>' : '');
      }
    });
    nodes.forEach((n, i) => {
      const p = proj(n.pos, n.stage.boss ? 5.4 : 3.6);
      const el = n.label;
      el.style.display = p.ok ? '' : 'none';
      if (!p.ok) return;
      el.style.left = p.x + 'px'; el.style.top = p.y + 'px';
      const ok = n.open;
      const st = starsOf(i);
      const key = ok + '|' + st;
      if (el.dataset.key !== key) {
        el.dataset.key = key;
        el.className = 'kdo-nl' + (ok ? '' : ' lock');
        el.innerHTML = (ok ? '' : G('lock', '&#128274;') + ' ') + esc(n.id) + (ok && st ? '<i>' + (KD.Glyph ? KD.Glyph.stars(st, 3) : '&#9733;'.repeat(st)) + '</i>' : '');
      }
    });
  }

  // ---------- frame ----------
  function frame(now) {
    if (!root) return;
    raf = requestAnimationFrame(frame);
    const boss = document.getElementById('kd-bosskey');
    if (document.hidden || (boss && boss.classList.contains('on'))) { last = now; return; }
    const dt = Math.min(0.05, (now - (last || now)) / 1000);
    last = now;
    const t = now / 1000;
    stepWalk(dt);
    anim.forEach((f) => f(t));
    clouds.forEach((c) => { c.position.x += c.userData.speed * dt; if (c.position.x > 360) c.position.x = -60; });

    // idle bob for the token, Pip orbits
    if (!walking) token.position.y = nodes[cur].pos.y + Math.abs(Math.sin(t * 3)) * 0.18;
    const sh = token.userData.shadow;
    sh.position.set(token.position.x, (walking ? Math.min(token.position.y, nodes[walking.to].pos.y) : nodes[cur].pos.y) + 0.03, token.position.z);
    sh.visible = !walking || !walking.bridge;
    pip.position.set(token.position.x + Math.cos(t * 2) * 1.8, token.position.y + 2.6 + Math.sin(t * 4) * 0.25, token.position.z + Math.sin(t * 2) * 1.8);
    pip.rotation.y = -t * 2;
    if (pip.userData.animate) pip.userData.animate(t);
    if (token.userData.wiz) token.userData.wiz.userData.animate(t, !!walking, walking ? token.userData.hop : 0);

    // ring under the selected stage, arrow above the next uncleared stage
    const here = walking ? walking.to : cur;
    ring.position.copy(nodes[here].pos); ring.position.y += 0.05;
    ring.scale.setScalar((nodes[here].stage.boss ? 1.25 : 1) * (1 + Math.sin(t * 5) * 0.05));
    const nx = nodes.findIndex((n, i) => n.open && !starsOf(i) && !n.stage.endless);
    arrow.visible = nx >= 0 && nx !== here;
    if (arrow.visible) {
      // bouncing arrow: eased arc, squash where it "lands", stretch as it leaves
      const bb = Math.abs(Math.sin(t * 3));
      arrow.position.copy(nodes[nx].pos); arrow.position.y += 4.4 + bb * 1.3;
      const sqA = bb < 0.25 ? -(0.25 - bb) * 1.4 : (bb - 0.25) * 0.15;
      if (KD.Anim) KD.Anim.squash(arrow, sqA);
      arrow.rotation.y = t * 2;
    }
    nodes.forEach((n, i) => { n.pad.scale.setScalar(i === hover ? 1.12 : 1); });

    // camera follows the token, with a drag offset
    camTarget.lerp(new THREE.Vector3(token.position.x + panX, token.position.y, token.position.z * 0.4), drag ? 0.3 : 0.08);
    camera.position.set(camTarget.x, camTarget.y + 38, camTarget.z + 46);
    camera.lookAt(camTarget.x, camTarget.y + 1, camTarget.z);
    renderer.render(scene, camera);
    updateLabels();
  }

  // ---------- open / close ----------
  function play() {
    const n = nodes[cur];
    if (!unlocked(cur) || !opts.onPlayStage) return;
    const o = opts;
    close();
    o.onPlayStage(n.id);
  }

  function open(o) {
    if (!window.THREE || !KD.Story || !KD.StoryData) return false;
    close();
    opts = o || {};
    state = loadState();
    anim = []; clouds = []; islands = []; nodes = []; links = [];
    walking = null; walkQueue = []; panX = 0; hover = -1;
    renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    renderer.setSize(1180, 600, false);
    raycaster = new THREE.Raycaster();
    build();
    refreshColors();
    const host = document.getElementById('kd-root') || document.body;
    buildUI();
    host.appendChild(root);

    // Start where the player left the token. If a new stage opened since the
    // last visit, start at the old frontier and walk over to the new one.
    const far = furthest();
    let start = nodes.findIndex((n) => n.id === state.node);
    if (start < 0 || !unlocked(start)) start = far;
    const prevFar = typeof state.far === 'number' ? state.far : -1;
    let walkTarget = -1;
    if (prevFar >= 0 && far > prevFar) { start = prevFar; walkTarget = far; }
    placeToken(start);
    camTarget.set(token.position.x, token.position.y, token.position.z * 0.4);
    state.far = far; saveState(state);
    renderChips();
    updateCard();
    last = 0;
    raf = requestAnimationFrame(frame);

    const firstVisit = !state.seenIntro;
    const go = () => {
      if (walkTarget >= 0) setTimeout(() => { if (root) walkTo(walkTarget); }, 500);
      else if (firstVisit || nodes[start].world !== (state.lastWorld | 0)) showWorldBanner(nodes[start].world);
      state.lastWorld = nodes[start].world; saveState(state);
    };
    if (firstVisit && D().scenes.ow_intro) {
      state.seenIntro = true; saveState(state);
      setTimeout(() => KD.Story.play('ow_intro', go), 400);
    } else go();
    return true;
  }

  function close() {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    if (root) {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      document.removeEventListener('keydown', onKey);
      root.remove();
    }
    root = null; ui = null;
    if (renderer) {
      scene.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
      renderer.dispose();
      if (renderer.forceContextLoss) renderer.forceContextLoss();
      renderer = null;
    }
  }

  KD.Overworld = {
    open, close,
    isOpen: () => !!root,
    refresh() { if (root) { refreshColors(); renderChips(); updateCard(); } },
  };
})();

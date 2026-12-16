/* Knockout Defense: 3D looks and 2D telegraphs for stage elements.
 * Hooks called by src/engine/render.js:
 *   KD.StageRender.build(THREE, G, R, arenaGroup)  once per run, after the arena
 *   KD.StageRender.animate(G, R, camera)           every drawn frame
 *   KD.StageRender.camera(G, camera)               after the camera is reset (sway)
 *   KD.StageRender.overlay(g, G, project)          2D overlay (warnings, bolts, tips)
 * Sim state comes from G.arena.stageRt (src/stages.js).
 */
(function () {
  'use strict';
  const KD = (window.KD = window.KD || {});
  const SR = (KD.StageRender = {});
  const S = 0.1;
  let T = null, built = null;

  const W = (x, y, h) => new T.Vector3((x - KD.W / 2) * S, h || 0, (y - KD.H / 2) * S);
  const basic = (color, extra) => new T.MeshBasicMaterial(Object.assign({ color }, extra || {}));

  // ---------------------------------------------------------------- builders
  const B = {};
  B.booster = (el, R) => {
    const g = new T.Group();
    const ring = R.toonMesh(new T.TorusGeometry(el.r * S, 0.32, 8, 28), 0xfeca57, 1.12);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.7;
    g.add(ring);
    const disc = new T.Mesh(new T.CircleGeometry(el.r * S * 0.92, 28), basic(0xfeca57, { transparent: true, opacity: 0.18 }));
    disc.rotation.x = -Math.PI / 2; disc.position.y = 0.12;
    g.add(disc);
    const arrows = new T.Group();
    for (let i = 0; i < 3; i++) {
      const c = new T.Mesh(new T.ConeGeometry(0.45, 1.1, 3), basic(0xfff3b0));
      const a = (i / 3) * Math.PI * 2;
      c.position.set(Math.cos(a) * el.r * S * 0.6, 0.5, Math.sin(a) * el.r * S * 0.6);
      c.rotation.set(Math.PI / 2, 0, -a);
      arrows.add(c);
    }
    g.add(arrows);
    g.userData = { ring, disc, arrows };
    g.position.copy(W(el.x, el.y, 0));
    return g;
  };
  // rune circle: stone ring, glowing glyph disc, and a light column for eruptions
  B.geyser = (el, R) => {
    const g = new T.Group();
    const rim = R.toonMesh(new T.TorusGeometry(el.r * S, 0.28, 6, 32), 0x5a4a8a, 1.1);
    rim.rotation.x = Math.PI / 2; rim.position.y = 0.2;
    g.add(rim);
    const glyph = new T.Mesh(new T.CircleGeometry(el.r * S * 0.92, 6), basic(0xc77dff, { transparent: true, opacity: 0.25 }));
    glyph.rotation.x = -Math.PI / 2; glyph.position.y = 0.14;
    g.add(glyph);
    const inner = new T.Mesh(new T.RingGeometry(el.r * S * 0.45, el.r * S * 0.55, 3), basic(0xe0aaff, { transparent: true, opacity: 0.5, side: T.DoubleSide }));
    inner.rotation.x = -Math.PI / 2; inner.position.y = 0.16;
    g.add(inner);
    const col = new T.Mesh(new T.CylinderGeometry(el.r * S * 0.8, el.r * S, 1, 16, 1, true), basic(0xe0aaff, { transparent: true, opacity: 0.55, side: T.DoubleSide }));
    col.visible = false;
    g.add(col);
    g.position.copy(W(el.x, el.y, 0));
    g.userData = { glyph, inner, col };
    return g;
  };
  // warp portals: a blue entry gate and a gold exit gate, standing upright
  B.portal = (el, R) => {
    const g = new T.Group();
    const gate = (x, y, color) => {
      const o = new T.Group();
      const ring = R.toonMesh(new T.TorusGeometry(el.r * S, 0.35, 8, 28), color, 1.12);
      ring.position.y = el.r * S + 0.3;
      o.add(ring);
      const film = new T.Mesh(new T.CircleGeometry(el.r * S * 0.9, 24), basic(color, { transparent: true, opacity: 0.35, side: T.DoubleSide }));
      film.position.y = ring.position.y;
      o.add(film);
      o.position.copy(W(x, y, 0));
      g.add(o);
      return { o, ring, film };
    };
    const a = gate(el.ax, el.ay, 0x4cc9f0), b = gate(el.bx, el.by, 0xffd166);
    a.o.rotation.y = b.o.rotation.y = Math.PI; // both gates face the camera so you can read them
    g.userData = { a, b };
    return g;
  };
  B.surge = (el) => {
    const g = new T.Group();
    const b = el.band, vertical = el.dir[1] !== 0;
    const span = (vertical ? b[2] : b[3]) * S;
    const foam = new T.Group();
    const wall = new T.Mesh(new T.BoxGeometry(vertical ? span : 1.2, 1.6, vertical ? 1.2 : span), basic(0xe8fbff));
    wall.position.y = 0.8;
    const back = new T.Mesh(new T.BoxGeometry(vertical ? span : 3.4, 0.7, vertical ? 3.4 : span), basic(0x58c6e8, { transparent: true, opacity: 0.75 }));
    back.position.set(vertical ? 0 : -1.8 * el.dir[0], 0.35, vertical ? -1.8 * el.dir[1] : 0);
    foam.add(back); foam.add(wall);
    foam.visible = false;
    g.add(foam);
    g.userData = { foam };
    return g;
  };
  B.grate = (el) => {
    const r = el.rect, g = new T.Group();
    const w = r[2] * S, d = r[3] * S;
    const base = new T.Mesh(new T.PlaneGeometry(w, d), basic(0x14101f));
    base.rotation.x = -Math.PI / 2; base.position.y = 0.13;
    g.add(base);
    const pts = [];
    for (let i = 1; i < 6; i++) { const x = -w / 2 + (w * i) / 6; pts.push(new T.Vector3(x, 0.16, -d / 2), new T.Vector3(x, 0.16, d / 2)); }
    for (let i = 1; i < 3; i++) { const z = -d / 2 + (d * i) / 3; pts.push(new T.Vector3(-w / 2, 0.16, z), new T.Vector3(w / 2, 0.16, z)); }
    const lines = new T.LineSegments(new T.BufferGeometry().setFromPoints(pts), new T.LineBasicMaterial({ color: 0xa29bfe }));
    g.add(lines);
    const rim = new T.LineSegments(new T.EdgesGeometry(new T.PlaneGeometry(w, d)), new T.LineBasicMaterial({ color: 0xa29bfe }));
    rim.rotation.x = -Math.PI / 2; rim.position.y = 0.17;
    g.add(rim);
    g.position.copy(W(r[0] + r[2] / 2, r[1] + r[3] / 2, 0));
    g.userData = { lines };
    return g;
  };
  B.trapdoor = (el, R, G) => {
    const h = G.arena.holes[el.hole], r = h.rect, g = new T.Group();
    const w = r[2] * S, d = r[3] * S;
    const pit = new T.Mesh(new T.PlaneGeometry(w, d), basic(0x05030a));
    pit.rotation.x = -Math.PI / 2; pit.position.y = 0.07;
    g.add(pit);
    const doors = [];
    for (const side of [-1, 1]) {
      const hinge = new T.Group();
      hinge.position.set(side * w / 2, 0.15, 0);
      const door = R.toonMesh(new T.BoxGeometry(w / 2, 0.25, d), 0x8a6d3b, 1.04);
      door.position.x = -side * w / 4;
      hinge.add(door);
      g.add(hinge);
      doors.push({ hinge, side });
    }
    g.position.copy(W(r[0] + r[2] / 2, r[1] + r[3] / 2, 0));
    const plate = new T.Group();
    const pad = R.toonMesh(new T.CylinderGeometry(el.plateR * S, el.plateR * S * 1.1, 0.5, 20), 0xffd166, 1.06);
    pad.position.y = 0.25;
    plate.add(pad);
    const ring = new T.Mesh(new T.RingGeometry(el.plateR * S * 1.15, el.plateR * S * 1.35, 24), basic(0xffd166, { transparent: true, opacity: 0.5, side: T.DoubleSide }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.1;
    plate.add(ring);
    plate.position.copy(W(el.plate[0], el.plate[1], 0));
    const grp = new T.Group();
    grp.add(g); grp.add(plate);
    grp.userData = { doors, pad, ring };
    return grp;
  };
  B.turntable = (el, R, G) => {
    const g = new T.Group();
    const col = new T.Color((G.arena.theme && G.arena.theme.ground) || '#2f5d73').offsetHSL(0, 0, 0.1);
    const disc = R.toonMesh(new T.CylinderGeometry(el.r * S, el.r * S, 0.5, 40), col, 1.02);
    disc.position.y = 0.05;
    g.add(disc);
    const spin = new T.Group();
    for (let i = 0; i < 6; i++) {
      const spoke = new T.Mesh(new T.BoxGeometry(el.r * S * 1.9, 0.05, 0.35), basic(0x48dbfb, { transparent: true, opacity: 0.55 }));
      spoke.rotation.y = (i / 6) * Math.PI;
      spoke.position.y = 0.32;
      spin.add(spoke);
    }
    const hub = R.toonMesh(new T.CylinderGeometry(1.4, 1.6, 0.9, 16), 0x48dbfb, 1.08);
    hub.position.y = 0.5;
    spin.add(hub);
    for (let i = 0; i < 12; i++) {
      const tooth = R.toonMesh(new T.BoxGeometry(1, 0.6, 0.8), 0xcfd8dc, 1.1);
      const a = (i / 12) * Math.PI * 2;
      tooth.position.set(Math.cos(a) * el.r * S, 0.25, Math.sin(a) * el.r * S);
      tooth.rotation.y = -a;
      spin.add(tooth);
    }
    g.add(spin);
    g.position.copy(W(el.x, el.y, 0));
    g.userData = { spin };
    return g;
  };
  B.water = (el) => {
    const r = el.rect;
    const m = new T.Mesh(new T.PlaneGeometry(r[2] * S, r[3] * S), basic(0x2e86de, { transparent: true, opacity: 0.6 }));
    m.rotation.x = -Math.PI / 2;
    const g = new T.Group();
    g.add(m);
    const rim = new T.LineSegments(new T.EdgesGeometry(new T.PlaneGeometry(r[2] * S, r[3] * S)), new T.LineBasicMaterial({ color: 0x48dbfb, transparent: true, opacity: 0.6 }));
    rim.rotation.x = -Math.PI / 2; rim.position.y = 0.11;
    g.add(rim);
    g.position.copy(W(r[0] + r[2] / 2, r[1] + r[3] / 2, 0));
    g.userData = { m };
    return g;
  };
  B.bulb = (el, R) => {
    const g = new T.Group();
    const stem = R.toonMesh(new T.CylinderGeometry(0.35, 0.5, 1.6, 8), 0x2ecc71, 1.1);
    stem.position.y = 0.8;
    g.add(stem);
    const head = new T.Group();
    const bulb = R.toonMesh(new T.SphereGeometry(el.r * S, 16, 12), 0xff7eb6, 1.08);
    head.add(bulb);
    for (let i = 0; i < 5; i++) {
      const leaf = R.toonMesh(new T.ConeGeometry(0.5, 1.4, 4), 0x27ae60, 1.1);
      const a = (i / 5) * Math.PI * 2;
      leaf.position.set(Math.cos(a) * el.r * S * 0.9, -el.r * S * 0.5, Math.sin(a) * el.r * S * 0.9);
      leaf.rotation.set(Math.sin(a) * 0.9, 0, -Math.cos(a) * 0.9);
      head.add(leaf);
    }
    head.position.y = 1.6 + el.r * S * 0.7;
    g.add(head);
    g.position.copy(W(el.x, el.y, 0));
    g.userData = { head, baseY: head.position.y };
    return g;
  };
  B.puff = (el, R) => {
    const g = new T.Group();
    const head = new T.Group();
    [[0, 0, 0, 1], [0.9, -0.3, 0.4, 0.7], [-0.8, -0.3, -0.3, 0.75]].forEach(([x, y, z, s]) => {
      const m = R.toonMesh(new T.SphereGeometry(el.r * S * s, 12, 10), 0xd6a2e8, 1.08);
      m.position.set(x, y, z);
      head.add(m);
    });
    const dots = R.toonMesh(new T.SphereGeometry(0.3, 6, 6), 0x9b59b6, 0);
    dots.position.set(0.4, el.r * S * 0.9, 0.3);
    head.add(dots);
    head.position.y = el.r * S + 0.3;
    g.add(head);
    g.position.copy(W(el.x, el.y, 0));
    g.userData = { head };
    return g;
  };
  B.rod = (el, R) => {
    const g = new T.Group();
    const base = R.toonMesh(new T.CylinderGeometry(1.4, 1.8, 0.8, 10), 0x3b3f5c, 1.08);
    base.position.y = 0.4;
    g.add(base);
    const pole = R.toonMesh(new T.CylinderGeometry(0.4, 0.55, 9, 8), 0xb0b8c8, 1.12);
    pole.position.y = 5;
    g.add(pole);
    const tipMat = new T.MeshToonMaterial({ color: 0xf9f871, emissive: 0x000000 });
    const tip = new T.Mesh(new T.SphereGeometry(1.1, 12, 10), tipMat);
    R.outline(tip, 1.12);
    tip.position.y = 9.8;
    g.add(tip);
    for (let i = 0; i < 3; i++) {
      const coil = R.toonMesh(new T.TorusGeometry(0.6, 0.12, 6, 14), 0xf9f871, 1.1);
      coil.rotation.x = Math.PI / 2;
      coil.position.y = 3 + i * 1.8;
      coil.scale.setScalar(1.4);
      g.add(coil);
    }
    g.position.copy(W(el.x, el.y, 0));
    g.userData = { tipMat, tip };
    return g;
  };
  B.thinice = (el, R, G) => {
    const r = G.arena.holes[el.hole].rect, g = new T.Group();
    const w = r[2] * S, d = r[3] * S;
    const water = new T.Mesh(new T.PlaneGeometry(w, d), basic(0x0b2a44));
    water.rotation.x = -Math.PI / 2; water.position.y = 0.06;
    g.add(water);
    const slab = new T.Mesh(new T.BoxGeometry(w, 0.3, d), new T.MeshToonMaterial({ color: 0x7fd3f7, transparent: true, opacity: 0.85 }));
    slab.position.y = 0.1;
    g.add(slab);
    const rim = new T.LineSegments(new T.EdgesGeometry(new T.PlaneGeometry(w, d)), new T.LineBasicMaterial({ color: 0x1f5f8b }));
    rim.rotation.x = -Math.PI / 2; rim.position.y = 0.27;
    g.add(rim);
    g.position.copy(W(r[0] + r[2] / 2, r[1] + r[3] / 2, 0));
    // pre-rolled crack lines (overlay draws them per crack level)
    const rng = KD.mulberry32(el.hole * 31 + 7);
    el._cracks = [0, 1, 2].map(() => {
      const pts = [];
      let x = r[0] + r[2] * (0.25 + rng() * 0.5), y = r[1] + r[3] * (0.25 + rng() * 0.5);
      pts.push([x, y]);
      const a0 = rng() * Math.PI * 2;
      for (let k = 0; k < 4; k++) { x += Math.cos(a0 + (rng() - 0.5) * 1.6) * 11; y += Math.sin(a0 + (rng() - 0.5) * 1.6) * 7; pts.push([x, y]); }
      return pts;
    });
    g.userData = { slab, water };
    return g;
  };
  B.swinger = (el, R) => {
    const g = new T.Group();
    let body;
    if (el.look === 'anchor') {
      body = new T.Group();
      const stem = R.toonMesh(new T.BoxGeometry(0.9, 0.9, el.r * S * 1.8), 0x6d5a45, 1.1);
      body.add(stem);
      const hook = R.toonMesh(new T.TorusGeometry(el.r * S * 0.8, 0.45, 8, 20, Math.PI), 0x6d5a45, 1.1);
      hook.rotation.x = -Math.PI / 2;
      hook.rotation.z = Math.PI / 2;
      hook.position.x = el.r * S * 0.2;
      body.add(hook);
      const ring = R.toonMesh(new T.TorusGeometry(0.8, 0.25, 6, 12), 0xd4a373, 1.1);
      ring.position.x = -el.r * S * 0.9;
      body.add(ring);
      for (const s of [-1, 1]) {
        const fluke = R.toonMesh(new T.ConeGeometry(0.7, 1.6, 4), 0x6d5a45, 1.1);
        fluke.position.set(el.r * S * 0.2, 0, s * el.r * S * 0.8);
        fluke.rotation.z = -Math.PI / 2;
        body.add(fluke);
      }
    } else {
      body = new T.Group();
      const box = R.toonMesh(new T.BoxGeometry(el.r * S * 1.7, el.r * S * 1.4, el.r * S * 1.7), 0xd35400, 1.06);
      body.add(box);
      const band = new T.Mesh(new T.BoxGeometry(el.r * S * 1.75, 0.3, el.r * S * 1.75), basic(0x2c3e50));
      body.add(band);
    }
    body.position.y = 2.2;
    if (el.look === 'anchor') body.scale.setScalar(1.7);
    g.add(body);
    const ropeGeo = new T.BufferGeometry().setFromPoints([new T.Vector3(), new T.Vector3()]);
    const rope = new T.Line(ropeGeo, new T.LineBasicMaterial({ color: el.look === 'anchor' ? 0xd4a373 : 0x0b0b14 }));
    g.userData = { body, rope };
    const grp = new T.Group();
    grp.add(g); grp.add(rope);
    grp.userData = { mover: g, body, rope };
    return grp;
  };
  B.vortex = (el) => {
    const g = new T.Group();
    const rings = [];
    for (let i = 0; i < 4; i++) {
      const r = el.r * S * (0.95 - i * 0.2);
      const m = new T.Mesh(new T.TorusGeometry(r, 0.18 + i * 0.05, 6, 40, Math.PI * 1.5), basic(i % 2 ? 0x9b59b6 : 0xe056fd, { transparent: true, opacity: 0.35 + i * 0.12 }));
      m.rotation.x = Math.PI / 2;
      m.position.y = -0.5 - i * 1.4;
      g.add(m);
      rings.push(m);
    }
    const core = new T.Mesh(new T.CircleGeometry(el.core * S, 24), basic(0x05000a));
    core.rotation.x = -Math.PI / 2; core.position.y = -6;
    g.add(core);
    g.position.copy(W(el.x, el.y, 0));
    g.userData = { rings };
    return g;
  };
  B.bell = (el, R) => {
    const g = new T.Group();
    for (const s of [-1, 1]) {
      const post = R.toonMesh(new T.BoxGeometry(0.6, 7, 0.6), 0x5e4b36, 1.1);
      post.position.set(0, 3.5, s * el.r * S * 1.3);
      g.add(post);
    }
    const beam = R.toonMesh(new T.BoxGeometry(0.7, 0.7, el.r * S * 2.9), 0x5e4b36, 1.1);
    beam.position.y = 7;
    g.add(beam);
    const pivot = new T.Group();
    pivot.position.y = 6.8;
    const pts = [];
    for (let i = 0; i <= 10; i++) { const t = i / 10; pts.push(new T.Vector2(0.2 + Math.pow(t, 1.6) * el.r * S * 1.05, -t * 4.6)); }
    const bell = R.toonMesh(new T.LatheGeometry(pts, 20), 0xd4a373, 1.06);
    bell.material.side = T.DoubleSide;
    pivot.add(bell);
    const lip = R.toonMesh(new T.TorusGeometry(el.r * S * 1.05, 0.25, 6, 24), 0xf0c987, 1.1);
    lip.rotation.x = Math.PI / 2; lip.position.y = -4.6;
    pivot.add(lip);
    g.add(pivot);
    g.position.copy(W(el.x, el.y, 0));
    g.userData = { pivot, bellMat: bell.material };
    return g;
  };

  function seaPlane(color, y) {
    const m = new T.Mesh(new T.PlaneGeometry(260, 200), basic(color));
    m.rotation.x = -Math.PI / 2; m.position.y = y;
    return m;
  }

  SR.build = function (THREE, G, R, group) {
    T = THREE;
    const ST = G.arena.stageRt;
    built = { G, objs: [], group, clouds: [], panes: [], vines: [] };
    if (!ST) return;
    const def = G.arena.stage || {};
    if (def.sea) {
      const sea = seaPlane(def.sea, -7);
      group.add(sea);
      built.sea = sea;
    }
    if (def.waterPits) {
      G.arena.pits.forEach((r) => {
        const m = new T.Mesh(new T.PlaneGeometry(r[2] * S, r[3] * S), basic(0x14466b));
        m.rotation.x = -Math.PI / 2;
        m.position.copy(W(r[0] + r[2] / 2, r[1] + r[3] / 2, 0.07));
        group.add(m);
      });
    }
    ST.els.forEach((el) => {
      const b = B[el.type];
      if (!b) { built.objs[el.i] = null; return; }
      const o = b(el, R, G);
      built.objs[el.i] = o;
      group.add(o);
    });
    if (ST.vines) {
      ST.vines.forEach((v) => {
        const g = new T.Group();
        const pad = new T.Mesh(new T.CircleGeometry(v.r * S, 20), basic(0x1e8449, { transparent: true, opacity: 0.75 }));
        pad.rotation.x = -Math.PI / 2; pad.position.y = 0.14;
        g.add(pad);
        const rng = KD.mulberry32(Math.round(v.x * 7 + v.y));
        for (let i = 0; i < 9; i++) {
          const leaf = R.toonMesh(new T.ConeGeometry(0.35, 1.2 + rng(), 4), 0x2ecc71, 1.12);
          const a = rng() * Math.PI * 2, rr = rng() * v.r * S * 0.85;
          leaf.position.set(Math.cos(a) * rr, 0.6, Math.sin(a) * rr);
          leaf.rotation.z = (rng() - 0.5) * 0.8;
          g.add(leaf);
        }
        g.position.copy(W(v.x, v.y, 0));
        group.add(g);
      });
    }
  };

  // ---------------------------------------------------------------- per frame
  function cloudMesh(R) {
    const g = new T.Group();
    for (let i = 0; i < 5; i++) {
      const m = new T.Mesh(new T.SphereGeometry(1, 10, 8), new T.MeshToonMaterial({ color: 0xe8c6f5, transparent: true, opacity: 0.38 }));
      const a = (i / 5) * Math.PI * 2;
      m.position.set(Math.cos(a) * 0.45, 0.3 + (i % 2) * 0.25, Math.sin(a) * 0.45);
      m.scale.setScalar(0.55 + (i % 3) * 0.12);
      g.add(m);
    }
    void R;
    return g;
  }

  SR.animate = function (G, R) {
    if (!built || built.G !== G) return;
    const ST = G.arena.stageRt;
    if (!ST) return;
    const f = G.frame;
    // elements added mid-run by stage shifts get built on first sight
    ST.els.forEach((el) => {
      if (built.objs[el.i] !== undefined) return;
      const b = B[el.type];
      built.objs[el.i] = b ? b(el, R, G) : null;
      if (built.objs[el.i]) built.group.add(built.objs[el.i]);
    });
    ST.els.forEach((el) => {
      const o = built.objs[el.i];
      if (!o) return;
      const u = o.userData;
      // pop-in for new elements: stretch up out of the ground, overshoot, settle
      if (el.born !== undefined) {
        const t = Math.min(1, (ST.frame - el.born) / 30);
        if (t < 1) {
          const k = Math.max(0.01, KD.Anim.ease.outBack(t));
          const sq = Math.sin(t * Math.PI) * 0.35;
          o.scale.set(k * (1 - sq * 0.5), k * (1 + sq), k * (1 - sq * 0.5));
        } else if (!el.settled) { el.settled = true; o.scale.set(1, 1, 1); }
      }
      switch (el.type) {
        case 'booster': {
          u.ring.rotation.z = f * 0.03;
          u.arrows.rotation.y = -f * 0.05;
          const s = 1 + (el.flash || 0) / 40;
          o.scale.setScalar(s);
          u.disc.material.opacity = 0.18 + (el.flash || 0) / 30;
          break;
        }
        case 'geyser': {
          const warn = el.state === 'warn', er = el.state === 'erupt';
          const k = warn ? 1 - (el.next - ST.frame) / el.warn : 0; // 0..1 charge-up
          u.glyph.material.opacity = 0.25 + (warn ? 0.45 * k + 0.15 * Math.sin(f * (0.2 + k * 0.6)) : 0) + (er ? 0.5 : 0);
          u.inner.rotation.z = f * (0.01 + (warn ? 0.12 * k : 0));
          u.col.visible = er;
          if (er) {
            // shoots up fast (ease out), hangs, then thins and drops
            const t = el.t / 40, up = KD.Anim.ease.outBack(Math.min(1, t / 0.25));
            const h = 14 * up * (1 - KD.Anim.ease.inCubic(Math.max(0, (t - 0.5) / 0.5)) * 0.6);
            u.col.scale.set(1 - 0.5 * t, Math.max(0.01, h), 1 - 0.5 * t);
            u.col.position.y = h / 2;
            u.col.material.opacity = 0.6 * (1 - t * t);
          }
          const sq = warn ? 1 + 0.06 * k * Math.sin(f * 0.5) : 1;
          o.scale.set(sq, 1 / sq, sq);
          break;
        }
        case 'portal': {
          [u.a, u.b].forEach((gt, i) => {
            const fl = (i ? el.flashB : el.flashA) || 0;
            gt.ring.rotation.z = f * (i ? -0.04 : 0.04);
            const sc = 1 + fl / 40 + Math.sin(f * 0.08 + i) * 0.03;
            gt.ring.scale.setScalar(sc); gt.film.scale.setScalar(sc * (0.9 + 0.1 * Math.sin(f * 0.15 + i)));
            gt.film.material.opacity = 0.3 + fl / 30;
          });
          break;
        }
        case 'surge': {
          const b = el.band, vertical = el.dir[1] !== 0;
          u.foam.visible = el.state === 'surge';
          if (u.foam.visible) {
            const fy = b[1] + (el.dir[1] < 0 ? b[3] - el.front : el.front);
            const fx = b[0] + (el.dir[0] < 0 ? b[2] - el.front : el.front);
            u.foam.position.copy(vertical ? W(b[0] + b[2] / 2, fy, 0) : W(fx, b[1] + b[3] / 2, 0));
            u.foam.position.y = Math.sin(f * 0.4) * 0.15;
          }
          break;
        }
        case 'grate': u.lines.material.color.setHex(el.flash > 0 ? 0xffffff : 0xa29bfe); break;
        case 'trapdoor': {
          const open = el.timer > 0 ? 1 : 0;
          u.doors.forEach((d) => { d.cur = (d.cur || 0) + (open - (d.cur || 0)) * 0.3; d.hinge.rotation.z = d.side * d.cur * 1.9; });
          u.pad.position.y = el.press > 0 || el.timer > 0 ? 0.08 : 0.25;
          u.ring.material.opacity = el.cd > 0 ? 0.15 : 0.35 + 0.25 * Math.sin(f * 0.1);
          break;
        }
        case 'turntable': u.spin.rotation.y = -el.angle; break;
        case 'water': {
          const lv = Math.max(0.12, el.level || 0);
          u.m.scale.set(1, 1, 1);
          u.m.position.y = 0.08 + lv * 0.12;
          u.m.material.opacity = 0.45 + lv * 0.45 + (el.warn ? 0.12 * Math.sin(f * 0.3) : 0);
          u.m.material.color.setRGB(0.55 - lv * 0.45, 0.5 + lv * 0.15, 0.38 + lv * 0.5);
          break;
        }
        case 'bulb': {
          const q = (el.squash || 0) / 16;
          u.head.scale.set(1 + q * 0.4, 1 - q * 0.45, 1 + q * 0.4);
          u.head.position.y = u.baseY - q * 0.6 + Math.sin(f * 0.05 + el.i) * 0.1;
          break;
        }
        case 'puff': {
          const s = el.grown >= 1 ? 1 + Math.sin(f * 0.08 + el.i) * 0.05 : Math.max(0.15, 1 - el.regrow / 600);
          u.head.scale.setScalar(s);
          break;
        }
        case 'rod': {
          const c = Math.min(1, el.charge || 0);
          const fl = (el.flash || 0) / 24;
          u.tipMat.emissive.setRGB(c * 0.8 + fl, c * 0.8 + fl, c * 0.2 + fl * 0.6);
          u.tip.scale.setScalar(1 + c * 0.5 + fl);
          break;
        }
        case 'thinice': {
          const open = el.timer > 0;
          u.slab.visible = !open;
          const sh = (el.shake || 0) > 0 ? Math.sin(f * 2) * 0.05 : 0;
          u.slab.position.x = sh;
          u.slab.material.opacity = 0.9 - (el.cracks || 0) * 0.12;
          break;
        }
        case 'swinger': {
          const p = el.pos;
          u.mover.position.copy(W(p.x, p.y, 0));
          u.body.rotation.y = -el.theta;
          const a = W(p.x - el.vel.x * 6, p.y - el.vel.y * 6, 22), b = W(p.x, p.y, el.look === 'anchor' ? 4.4 : 3.2);
          u.rope.geometry.setFromPoints([a, b]);
          break;
        }
        case 'vortex': {
          o.position.x = (el.x - KD.W / 2) * S; o.position.z = (el.y - KD.H / 2) * S; // drifts with Drift shifts
          const sc = (el.cur || el.r) / (el.r0 || (el.r0 = el.r));
          u.rings.forEach((m, i) => { m.rotation.z = -el.spin * (1 + i * 0.4); m.scale.setScalar(sc); });
          break;
        }
        case 'bell': {
          u.pivot.rotation.z = Math.sin(f * 0.25) * 0.35 * (el.swing || 0);
          u.bellMat.emissive && u.bellMat.emissive.setRGB(el.cd > el.cool - 20 ? 0.5 : 0, el.cd > el.cool - 20 ? 0.4 : 0, 0);
          break;
        }
        default: break;
      }
    });
    // spore clouds
    while (built.clouds.length < ST.clouds.length) { const m = cloudMesh(R); built.group.add(m); built.clouds.push(m); }
    built.clouds.forEach((m, i) => {
      const c = ST.clouds[i];
      m.visible = !!c;
      if (!c) return;
      m.position.copy(W(c.x, c.y, 0.6));
      m.scale.set(c.r * S, c.r * S * 0.6, c.r * S);
      m.rotation.y = f * 0.01;
      m.children.forEach((s) => { s.material.opacity = Math.min(0.38, c.life / 120); });
    });
    // falling panes
    while (built.panes.length < ST.panes.length) {
      const m = new T.Mesh(new T.BoxGeometry(3.4, 0.2, 2.6), new T.MeshToonMaterial({ color: 0xbff7ff, transparent: true, opacity: 0.75 }));
      built.group.add(m); built.panes.push(m);
    }
    built.panes.forEach((m, i) => {
      const p = ST.panes[i];
      m.visible = !!p && p.t > p.land - 40;
      if (!p) return;
      const k = Math.max(0, (p.land - p.t) / 40);
      m.position.copy(W(p.x, p.y, 0.5 + k * k * 30));
      m.rotation.set(k * 0.8, f * 0.05, k * 0.5);
    });
  };

  SR.camera = function (G, camera) {
    const A = G.arena;
    if (!A.tilt) return;
    camera.up.set(Math.sin(A.tilt), Math.cos(A.tilt), 0);
    camera.lookAt(0, 0, 2.5);
  };

  // ---------------------------------------------------------------- particles
  // Called from the engine's fx() for names it does not know. Returns true if handled.
  SR.fx = function (name, add, burst, o) {
    const c = (o && o.color) || '#ffffff';
    switch (name) {
      case 'stageBoost': add({ kind: 'ring', r: 34, color: c, life: 14, max: 14 }); burst(10, c, 5, 'line', 3); return true;
      case 'stageBoing': add({ kind: 'star', size: 20, color: c, life: 14, max: 14 }); add({ kind: 'ring', r: 30, color: c, life: 12, max: 12 }); burst(8, '#ffffff', 6, 'line', 3, o.angle, 0.8); return true;
      case 'stageDrop': add({ kind: 'ring', r: 26, color: c, life: 18, max: 18 }); burst(8, c, 2.5, 'dot', 3); return true;
      case 'stageClick': add({ kind: 'ring', r: 30, color: c, life: 16, max: 16 }); add({ kind: 'star', size: 14, color: c, life: 10, max: 10 }); return true;
      case 'stageSpores': for (let i = 0; i < 3; i++) add({ kind: 'ring', r: 30 + i * 18, color: c, life: 16 + i * 4, max: 24 }); burst(16, c, 3, 'dot', 4); return true;
      case 'stageCrack': burst(10, '#ffffff', 4, 'line', 2); add({ kind: 'star', size: 12, color: c, life: 10, max: 10 }); return true;
      case 'stageSplash': burst(14, '#7fd3f7', 3.5, 'dot', 4); add({ kind: 'ring', r: 24, color: '#7fd3f7', life: 16, max: 16 }); return true;
      case 'stageShatter': burst(18, '#bff7ff', 6, 'line', 3); add({ kind: 'ring', r: 40, color: '#bff7ff', life: 14, max: 14 }); return true;
      default: return false;
    }
  };

  // ---------------------------------------------------------------- 2D overlay
  function ellipse(g, project, x, y, r, h) {
    const c = project(x, y, h || 0.2), e = project(x + r, y, h || 0.2), n = project(x, y - r, h || 0.2);
    g.beginPath();
    g.ellipse(c.x, c.y, Math.abs(e.x - c.x), Math.abs(n.y - c.y), 0, 0, Math.PI * 2);
  }
  function bolt(g, a, b, color, width) {
    g.strokeStyle = color; g.lineWidth = width; g.lineJoin = 'round';
    g.beginPath(); g.moveTo(a.x, a.y);
    const n = 7;
    for (let i = 1; i < n; i++) {
      const t = i / n;
      g.lineTo(a.x + (b.x - a.x) * t + (Math.random() - 0.5) * 18, a.y + (b.y - a.y) * t + (Math.random() - 0.5) * 10);
    }
    g.lineTo(b.x, b.y); g.stroke();
  }
  function label(g, s, x, y, color, size) {
    g.font = '900 ' + (size || 12) + 'px "Alegreya Sans", "Trebuchet MS", system-ui, sans-serif';
    g.textAlign = 'center';
    g.lineWidth = 4; g.strokeStyle = '#0b0b14';
    g.strokeText(s, x, y);
    g.fillStyle = color || '#fff';
    g.fillText(s, x, y);
  }

  SR.overlay = function (g, G, project) {
    const ST = G.arena.stageRt;
    if (!ST) return;
    const f = G.frame;
    g.save();
    ST.els.forEach((el) => {
      switch (el.type) {
        case 'surge': {
          if (el.state !== 'warn') break;
          const b = el.band;
          const blink = (f >> 3) % 2;
          g.globalAlpha = 0.55 + 0.35 * blink;
          g.strokeStyle = '#e8fbff'; g.lineWidth = 3; g.setLineDash([10, 8]);
          const p1 = project(b[0], b[1], 0.2), p2 = project(b[0] + b[2], b[1], 0.2);
          g.beginPath(); g.moveTo(p1.x, p1.y); g.lineTo(p2.x, p2.y); g.stroke();
          g.setLineDash([]);
          for (let i = 1; i < 5; i++) {
            const x = b[0] + (b[2] * i) / 5, y0 = b[1] + 20, y1 = b[1] + b[3] - 20;
            const a = project(x, y0, 0.2), c = project(x, y1, 0.2);
            g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(c.x, c.y); g.stroke();
            g.beginPath(); g.moveTo(c.x - 7, c.y - 9); g.lineTo(c.x, c.y); g.lineTo(c.x + 7, c.y - 9); g.stroke();
          }
          g.globalAlpha = 1;
          const m = project(b[0] + b[2] / 2, b[1] + 8, 0.3);
          label(g, 'TIDE INCOMING', m.x, m.y, '#e8fbff', 15);
          break;
        }
        case 'trapdoor': {
          const r = G.arena.holes[el.hole].rect;
          const a = project(el.plate[0], el.plate[1], 0.4), b = project(r[0] + r[2] / 2, r[1] + r[3] / 2, 0.3);
          g.globalAlpha = el.cd > 0 ? 0.2 : 0.55;
          g.strokeStyle = '#ffd166'; g.lineWidth = 2; g.setLineDash([4, 6]); g.lineDashOffset = -f * 0.5;
          g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke();
          g.setLineDash([]); g.globalAlpha = 1;
          if (el.timer > 0) label(g, Math.ceil(el.timer / 60) + '', b.x, b.y - 16, '#ffd166', 13);
          break;
        }
        case 'geyser': {
          if (el.state !== 'warn') break;
          const k = 1 - (el.next - f) / el.warn;
          g.globalAlpha = 0.6 + 0.4 * Math.sin(f * 0.4);
          g.strokeStyle = '#e0aaff'; g.lineWidth = 3;
          ellipse(g, project, el.x, el.y, el.r * (1.6 - 0.6 * k), 0.3); g.stroke();
          g.globalAlpha = 1;
          const c = project(el.x, el.y, 4);
          label(g, Math.max(1, Math.ceil((el.next - f) / 60)) + '', c.x, c.y, '#e0aaff', 16);
          break;
        }
        case 'portal': {
          const a = project(el.ax, el.ay, 0.4), b = project(el.bx, el.by, 0.4);
          g.globalAlpha = 0.35; g.strokeStyle = '#ffd166'; g.lineWidth = 2; g.setLineDash([3, 9]); g.lineDashOffset = -f * 0.8;
          g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke();
          g.setLineDash([]); g.globalAlpha = 1;
          break;
        }
        case 'grate': {
          if (!ST.showTips && G.phase !== 'build') break;
          const r = el.rect, c = project(r[0] + r[2] / 2, r[1] + r[3] / 2, 0.3);
          label(g, el.threshold + '%', c.x, c.y + 4, '#a29bfe', 11);
          break;
        }
        case 'water': {
          if (!el.warn) break;
          const r = el.rect, c = project(r[0] + r[2] / 2, r[1] + r[3] / 2, 0.3);
          if ((f >> 4) % 2) label(g, el.warn > 0 ? 'TIDE IN' : 'TIDE OUT', c.x, c.y, '#48dbfb', 11);
          break;
        }
        case 'rod': {
          const c = project(el.x, el.y, 0.3);
          const top = project(el.x, el.y, 9.8);
          ellipse(g, project, el.x, el.y, 90, 0.2);
          g.strokeStyle = 'rgba(249,248,113,' + (0.12 + Math.min(1, el.charge) * 0.4) + ')'; g.lineWidth = 2; g.stroke();
          g.strokeStyle = '#f9f871'; g.lineWidth = 4;
          g.beginPath(); g.arc(top.x, top.y, 12, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, el.charge)); g.stroke();
          void c;
          break;
        }
        case 'windlane': {
          const r = el.rect;
          g.strokeStyle = el.boosted ? 'rgba(155,246,255,0.55)' : 'rgba(155,246,255,0.28)';
          g.lineWidth = el.boosted ? 3 : 2;
          const dir = el.cur >= 0 ? 1 : -1;
          for (let i = 0; i < 14; i++) {
            const span = r[2] + 200;
            const x = r[0] - 100 + (((i * 137 + f * 3 * dir) % span) + span) % span;
            const y = r[1] + 8 + ((i * 53) % (r[3] - 16));
            const a = project(x, y, 1), b = project(x - dir * 40, y, 1);
            g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke();
          }
          break;
        }
        case 'thinice': {
          if (el.timer > 0 || !el._cracks) break;
          g.strokeStyle = '#ffffff'; g.lineWidth = 2;
          for (let k = 0; k < Math.min(3, el.cracks); k++) {
            const pts = el._cracks[k];
            g.beginPath();
            pts.forEach((p, i) => { const s = project(p[0], p[1], 0.3); if (i) g.lineTo(s.x, s.y); else g.moveTo(s.x, s.y); });
            g.stroke();
          }
          break;
        }
        case 'swinger': {
          // faint sweep arc so players can see where it passes
          g.strokeStyle = 'rgba(255,209,102,0.18)'; g.lineWidth = 2; g.setLineDash([6, 10]);
          g.beginPath();
          for (let i = 0; i <= 24; i++) {
            const th = -el.amp + (2 * el.amp * i) / 24;
            const p = project(el.pivot[0] + Math.cos(th) * el.len, el.pivot[1] + Math.sin(th) * el.len, 0.2);
            if (i) g.lineTo(p.x, p.y); else g.moveTo(p.x, p.y);
          }
          g.stroke(); g.setLineDash([]);
          break;
        }
        case 'bell': {
          if (el.cd > 0) {
            const c = project(el.x, el.y, 8.5);
            g.strokeStyle = '#d4a373'; g.lineWidth = 3;
            g.beginPath(); g.arc(c.x, c.y, 9, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (1 - el.cd / el.cool)); g.stroke();
          }
          break;
        }
        default: break;
      }
    });

    // falling glass shadows
    ST.panes.forEach((p) => {
      const k = p.t / p.land;
      ellipse(g, project, p.x, p.y, p.r * (0.3 + 0.7 * k), 0.15);
      g.fillStyle = 'rgba(0,0,0,' + (0.15 + 0.35 * k) + ')'; g.fill();
      g.strokeStyle = 'rgba(191,255,255,' + (0.3 + 0.6 * k) + ')'; g.lineWidth = 2; g.stroke();
    });
    // lightning telegraphs
    ST.strikes.forEach((s) => {
      const k = s.t / s.land;
      ellipse(g, project, s.x, s.y, s.r, 0.15);
      g.strokeStyle = (s.t >> 2) % 2 ? '#f9f871' : '#ffffff'; g.lineWidth = 2 + k * 3; g.stroke();
      g.fillStyle = 'rgba(249,248,113,' + 0.25 * k + ')'; g.fill();
    });
    // bolts
    ST.bolts.forEach((b) => {
      g.globalAlpha = Math.min(1, b.life / 8);
      if (b.arc) bolt(g, project(b.x, b.y, 1.2), project(b.x2, b.y2, 1.2), '#f9f871', 2);
      else {
        const top = project(b.x, b.y, 45), bot = project(b.x, b.y, b.rod ? 9.8 : 0.2);
        bolt(g, top, bot, '#ffffff', 6); bolt(g, top, bot, '#f9f871', 3);
      }
    });
    g.globalAlpha = 1;
    // bell shockwaves
    ST.rings.forEach((r) => {
      g.globalAlpha = r.life / 40;
      ellipse(g, project, r.x, r.y, r.r, 0.3);
      g.strokeStyle = '#ffd166'; g.lineWidth = 6; g.stroke();
    });
    g.globalAlpha = 1;
    // moving blast lines (anchor sway)
    if (ST.mods.has('anchor_sway')) {
      const b = G.arena.blast;
      const flash = ST.blastFlash > 0 ? (ST.blastFlash--, (f >> 3) % 2) : 0;
      g.strokeStyle = flash ? '#ffffff' : '#e056fd'; g.lineWidth = 3; g.setLineDash([12, 8]);
      const pts = [[b.x, b.y], [b.x + b.w, b.y], [b.x + b.w, b.y + b.h], [b.x, b.y + b.h], [b.x, b.y]].map((p) => project(p[0], p[1], 0.3));
      g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y))); g.stroke();
      g.setLineDash([]);
    }
    // status marks on enemies and towers
    for (const e of G.enemies) {
      const s = e._st;
      if (!s || e.falling) continue;
      if (s.wet > 0) { const p = project(e.x + 10, e.y, 2.4); g.fillStyle = '#48dbfb'; g.beginPath(); g.arc(p.x, p.y, 3, 0, Math.PI * 2); g.fill(); g.beginPath(); g.moveTo(p.x - 3, p.y); g.lineTo(p.x, p.y - 6); g.lineTo(p.x + 3, p.y); g.fill(); }
      if (s.spores > 0) { g.fillStyle = '#d6a2e8'; for (let i = 0; i < 3; i++) { const p = project(e.x + Math.cos(f * 0.1 + i * 2) * 12, e.y + Math.sin(f * 0.1 + i * 2) * 12, 1.5); g.beginPath(); g.arc(p.x, p.y, 2.2, 0, Math.PI * 2); g.fill(); } }
    }
    for (const t of G.towers) {
      if (!(t._super > 0)) continue;
      const c = project(t.x, t.y, 3);
      g.globalAlpha = 0.8;
      bolt(g, { x: c.x - 14, y: c.y - 10 }, { x: c.x + 14, y: c.y + 6 }, '#f9f871', 2);
      g.globalAlpha = 1;
    }
    // starfall: a shrinking target ring, then a comet streaking down onto it
    (ST.stars || []).forEach((st) => {
      const k = st.t / st.land;
      g.globalAlpha = 0.5 + 0.4 * Math.sin(f * 0.5);
      g.strokeStyle = '#ffe066'; g.lineWidth = 2.5;
      ellipse(g, project, st.x, st.y, st.r * (1.5 - 0.5 * k), 0.3); g.stroke();
      g.globalAlpha = 1;
      if (k > 0.55) {
        const q = KD.Anim.ease.inCubic((k - 0.55) / 0.45); // accelerates in
        const hgt = 9 * (1 - q), off = 120 * (1 - q);
        const p = project(st.x + Math.cos(st.a) * off, st.y + Math.sin(st.a) * off, hgt);
        const tail = project(st.x + Math.cos(st.a) * (off + 60), st.y + Math.sin(st.a) * (off + 60), hgt + 4);
        const gr = g.createLinearGradient(tail.x, tail.y, p.x, p.y);
        gr.addColorStop(0, 'rgba(255,224,102,0)'); gr.addColorStop(1, 'rgba(255,240,180,0.95)');
        g.strokeStyle = gr; g.lineWidth = 7; g.lineCap = 'round';
        g.beginPath(); g.moveTo(tail.x, tail.y); g.lineTo(p.x, p.y); g.stroke();
        g.fillStyle = '#fff6cc'; g.beginPath(); g.arc(p.x, p.y, 6 + 3 * q, 0, Math.PI * 2); g.fill();
      }
    });
    (ST.craters || []).forEach((c) => {
      g.globalAlpha = Math.min(1, c.life / 40) * 0.7;
      g.fillStyle = '#2a1f0a'; ellipse(g, project, c.x, c.y, 22, 0.1); g.fill();
      g.strokeStyle = '#ffd166'; g.lineWidth = 2; g.stroke();
      g.globalAlpha = 1;
    });
    // stage shift: preview during the build phase, banner when it lands
    if (ST.nextShift) {
      const sh = ST.nextShift, pulse = 0.5 + 0.5 * Math.sin(f * 0.12);
      (sh.spots || []).forEach((p) => {
        g.globalAlpha = 0.5 + 0.4 * pulse;
        g.strokeStyle = '#ffd166'; g.lineWidth = 3; g.setLineDash([8, 6]); g.lineDashOffset = -f * 0.6;
        ellipse(g, project, p.x, p.y, (p.r || 30) * (0.9 + 0.1 * pulse), 0.3);
        g.stroke(); g.setLineDash([]); g.globalAlpha = 1;
        const c = project(p.x, p.y, 3);
        label(g, sh.def.name.toUpperCase(), c.x, c.y - 8, '#ffd166', 12);
      });
      const sway = Math.sin(f * 0.06) * 2;
      label(g, 'NEXT WAVE: ' + sh.def.name.toUpperCase(), KD.W / 2, 46 + sway, '#ffd166', 18);
      label(g, sh.def.desc, KD.W / 2, 68, '#ffffff', 12);
    }
    if (ST.banner) {
      const b = ST.banner, t = 1 - b.life / b.max;
      const inT = Math.min(1, t / 0.12), outT = Math.max(0, (t - 0.8) / 0.2);
      const sc = KD.Anim.ease.outBack(inT) * (1 - KD.Anim.ease.inCubic(outT));
      g.save();
      g.translate(KD.W / 2, 120);
      g.scale(Math.max(0.01, sc * (1 + 0.15 * (1 - inT))), Math.max(0.01, sc * (1 - 0.1 * (1 - inT))));
      g.globalAlpha = Math.min(1, 1.2 - outT);
      label(g, 'STAGE SHIFT: ' + b.name.toUpperCase(), 0, 0, '#ffd166', 26);
      label(g, b.desc, 0, 26, '#ffffff', 14);
      g.restore();
    }
    // build-phase callouts before the first wave
    if (ST.showTips && G.phase === 'build') {
      const done = {};
      ST.els.forEach((el) => {
        const key = KD.Stage.infoKey(el);
        const info = KD.Stage.INFO[key];
        if (!info || done[key] || el.type === 'tilt') return;
        done[key] = 1;
        let x = el.x, y = el.y;
        if (el.rect) { x = el.rect[0] + el.rect[2] / 2; y = el.rect[1] + el.rect[3] / 2; }
        if (el.band) { x = el.band[0] + el.band[2] / 2; y = el.band[1] + el.band[3] - 30; }
        if (el.type === 'trapdoor') { x = el.plate[0]; y = el.plate[1]; }
        if (el.type === 'portal') { x = el.ax; y = el.ay; }
        if (el.type === 'swinger') { x = el.pos.x; y = el.pos.y; }
        if (el.type === 'thinice') { const r = G.arena.holes[el.hole].rect; x = r[0] + r[2] / 2; y = r[1] + r[3] / 2; }
        if (x === undefined) return;
        const p = project(clamp(x, 60, 900), clamp(y, 40, 560), 6);
        const bob = Math.sin(f * 0.08 + el.i) * 3;
        label(g, info[0].toUpperCase(), p.x, p.y - 10 + bob, '#ffffff', 13);
        label(g, '▼', p.x, p.y + 4 + bob, '#ffd166', 10);
      });
    }
    g.restore();
  };
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
})();

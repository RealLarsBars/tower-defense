/* Knockout Defense: tower models.
 *
 * The Keeper is a wizard, and every tower is a real tower (stone keeps,
 * brick watchtowers, timber siege towers, a windmill, a bell tower) that the
 * Keeper's magic woke up and bolted fighting gear onto. Each one has glowing
 * window eyes, a stone brow and stubby stone feet, leans into its swings and
 * breathes while idle. The gear on each tower is what it attacks with:
 *
 *   Jabber   round watchtower with two iron gauntlets on beams
 *   Slugger  square brick keep swinging an iron-banded stone hammer
 *   Spinner  wizard spire with a ring of spiked maces that whirls
 *   Spiker   tall spire with a crane beam that slams a spiked portcullis
 *   Grabber  timber siege tower with a crane arm and iron claw
 *   Zapper   mage spire with a floating storm crystal and a brass cannon
 *   Gale     windmill whose sails blow the wind cone
 *   Trapper  timber storehouse whose lid pops to lay bear traps
 *   Tether   brick tower with a winch drum and a grappling hook on a chain
 *   Coach    bell tower whose bell rings the team up (aura)
 *
 * Engine hooks (overriding the plain ones in src/towers.js):
 *   KD.buildTowerMesh(THREE, t, R) and KD.animateTower(obj, t, frame, R)
 * Front of a tower is +X (the engine turns P.turret to t.aim). Ground y = 0,
 * 1 world unit = 10 sim px. All designs are original.
 */
(function (root) {
  'use strict';
  var KD = (root.KD = root.KD || {});
  var WS = 0.1;

  // palette
  var STONE = 0xbdb4a3, STONE_D = 0x857d70, MERLON = 0xa59d8e, EYE = 0xffc940, BRICK = 0xc7826a, WOOD = 0xa56f42, WOOD_D = 0x6d4a2b,
    IRON = 0x5d6674, BRASS = 0xd8a53a, PLINTH = 0x7a7368, INK = 0x0b0b14;

  // ---- canvas textures (brick, stone, planks, shingles); skipped outside a browser ----
  var texBase = {}, texCache = {};
  function canvasTex(kind) {
    if (texBase[kind] !== undefined) return texBase[kind];
    if (typeof document === 'undefined') return (texBase[kind] = null);
    var c = document.createElement('canvas'); c.width = c.height = 64;
    var g = c.getContext('2d');
    var seed = 7; var rnd = function () { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    g.fillStyle = '#9b958a'; g.fillRect(0, 0, 64, 64); // mortar
    if (kind === 'brick' || kind === 'stone') {
      var rows = kind === 'brick' ? 4 : 3, bw = kind === 'brick' ? 32 : 22, rh = 64 / rows;
      for (var r = 0; r < rows; r++) {
        var off = (r % 2) * bw / 2;
        for (var x = -bw; x < 64 + bw; x += bw) {
          var w = kind === 'stone' ? bw * (0.8 + rnd() * 0.5) : bw;
          var v = 232 + Math.floor(rnd() * 23);
          g.fillStyle = 'rgb(' + v + ',' + v + ',' + (v - 6) + ')';
          g.fillRect(x + off + 2, r * rh + 2, w - 3, rh - 3);
          if (kind === 'stone') x += w - bw;
        }
      }
    } else if (kind === 'plank') {
      for (var p = 0; p < 4; p++) {
        var pv = 228 + Math.floor(rnd() * 27);
        g.fillStyle = 'rgb(' + pv + ',' + (pv - 4) + ',' + (pv - 10) + ')';
        g.fillRect(p * 16 + 1, 0, 14, 64);
        g.fillStyle = 'rgba(120,100,80,0.35)';
        g.fillRect(p * 16 + 5, Math.floor(rnd() * 50) + 4, 5, 3); // knot
      }
    } else if (kind === 'shingle') {
      for (var s = 0; s < 4; s++) for (var k = -1; k < 5; k++) {
        var sv = 225 + Math.floor(rnd() * 30);
        g.fillStyle = 'rgb(' + sv + ',' + sv + ',' + sv + ')';
        g.fillRect(k * 16 + (s % 2) * 8 + 1, s * 16 + 1, 14, 14);
      }
    }
    var t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = THREE.NearestFilter;
    return (texBase[kind] = t);
  }
  function tex(kind, rx, ry) {
    var b = canvasTex(kind);
    if (!b) return null;
    var key = kind + rx + 'x' + ry;
    if (!texCache[key]) { var t = b.clone(); t.repeat.set(rx, ry); t.needsUpdate = true; texCache[key] = t; }
    return texCache[key];
  }

  function build(THREE, t, R) {
    var def = (KD.TOWERS && KD.TOWERS[t.type]) || (KD.towers && KD.towers.TOWERS[t.type]);
    if (!def) return null;
    var col = new THREE.Color(def.color);
    var accent = col.clone(); if (t.type === 'coach') accent.set(0xe53935);
    var glow = new THREE.Color(EYE); // every tower's eyes burn with the Keeper's magic
    var grp = new THREE.Group(), u = { parts: {}, eyes: [], seed: (parseInt(String(t.id).replace(/\D/g, ''), 10) || 0) * 37 }, P = u.parts;

    // mesh helpers
    function m(geo, color, ol, texKind, rx, ry) {
      var mesh = R.toonMesh(geo, color, ol === undefined ? 1.06 : ol);
      var tx = texKind && tex(texKind, rx || 1, ry || 1);
      if (tx && mesh.material) { mesh.material.map = tx; mesh.material.needsUpdate = true; }
      return mesh;
    }
    function basic(geo, color) { return new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: color })); }
    function at(o, x, y, z) { o.position.set(x, y, z); return o; }
    // round tower shaft with brick or stone texture
    function roundShaft(parent, rTop, rBot, h, y0, color, kind) {
      var circ = Math.PI * 2 * Math.max(rTop, rBot);
      var s = m(new THREE.CylinderGeometry(rTop, rBot, h, 16), color, 1.05, kind || 'stone', Math.max(2, Math.round(circ / 1.1)), Math.max(1, Math.round(h / 0.7)));
      s.position.y = y0 + h / 2; parent.add(s); return s;
    }
    function squareShaft(parent, w, h, d, y0, color, kind) {
      var s = m(new THREE.BoxGeometry(w, h, d), color, 1.05, kind || 'stone', Math.max(1, Math.round(w / 0.8)), Math.max(1, Math.round(h / 0.7)));
      s.position.y = y0 + h / 2; parent.add(s); return s;
    }
    // ring of merlons (battlements)
    function crenels(parent, rad, y, n, size, color) {
      for (var i = 0; i < n; i++) {
        var a = (i + 0.5) / n * Math.PI * 2;
        var b = m(new THREE.BoxGeometry(size, size * 1.1, size * 0.8), color || MERLON, 1.12, 'stone', 1, 1);
        b.position.set(Math.cos(a) * rad, y + size * 0.55, Math.sin(a) * rad); b.rotation.y = -a;
        parent.add(b);
      }
    }
    function squareCrenels(parent, half, y, size, color) {
      [-1, 0, 1].forEach(function (i) {
        [-1, 1].forEach(function (s) {
          parent.add(at(m(new THREE.BoxGeometry(size, size * 1.1, size), color || MERLON, 1.12, 'stone', 1, 1), i * half * 0.85, y + size * 0.55, s * half * 0.85));
          if (i !== 0) return;
          parent.add(at(m(new THREE.BoxGeometry(size, size * 1.1, size), color || MERLON, 1.12, 'stone', 1, 1), s * half * 0.85, y + size * 0.55, 0));
        });
      });
    }
    // roofs pivot at their base so they can lag behind the body (overlap)
    function roof(parent, r, h, y, color, sides, rot) {
      var pg = new THREE.Group(); pg.position.y = y; parent.add(pg);
      var c = m(new THREE.ConeGeometry(r, h, sides || 12), color, 1.06, 'shingle', sides === 4 ? 3 : 5, 2);
      c.position.y = h / 2; if (rot) c.rotation.y = rot; pg.add(c);
      if (!P.top) P.top = pg;
      return pg;
    }
    // living face on the +X side: glowing window eyes, angry brow, toothy door
    function face(parent, fx, fy, w) {
      var eyeGeo = new THREE.BoxGeometry(0.08, 0.3, 0.2);
      [-1, 1].forEach(function (s) {
        var e = basic(eyeGeo, glow); e.position.set(fx + 0.01, fy, s * w * 0.24); e.rotation.x = s * 0.28;
        var frame = basic(new THREE.BoxGeometry(0.07, 0.4, 0.29), INK); frame.position.set(-0.012, 0, 0); e.add(frame);
        parent.add(e); u.eyes.push(e);
        var brow = m(new THREE.BoxGeometry(0.16, 0.1, w * 0.36), STONE_D, 1.1);
        brow.position.set(fx + 0.06, fy + 0.22, s * w * 0.22); brow.rotation.x = s * 0.42; parent.add(brow);
      });
      var mouth = basic(new THREE.BoxGeometry(0.06, 0.2, w * 0.42), 0x1c1420);
      mouth.position.set(fx + 0.005, fy - 0.42, 0); parent.add(mouth);
      for (var k = -1; k <= 1; k++) {
        var tooth = basic(new THREE.ConeGeometry(0.05, 0.11, 4), 0xf3ead8);
        tooth.rotation.x = Math.PI; tooth.position.set(fx + 0.04, fy - 0.36, k * w * 0.13); parent.add(tooth);
      }
    }
    function feet(parent, spread, reach) {
      [-1, 1].forEach(function (s) {
        var f = m(new THREE.BoxGeometry(0.62, 0.28, 0.42), STONE_D, 1.1, 'stone', 1, 1);
        f.position.set(reach, 0.46, s * spread); parent.add(f); (P.feet = P.feet || []).push(f);
      });
    }

    // shared base: flagstone plinth with the tower's color ring
    var plinth = m(new THREE.CylinderGeometry(1.3, 1.45, 0.34, 14), PLINTH, 1.05, 'stone', 6, 1);
    plinth.position.y = 0.17; grp.add(plinth);
    var band = R.toonMesh(new THREE.CylinderGeometry(1.33, 1.33, 0.1, 14), col, 0);
    band.position.y = 0.3; grp.add(band);

    var turret = new THREE.Group(); grp.add(turret); P.turret = turret;
    var body = new THREE.Group(); turret.add(body); P.body = body; // breathes and leans
    var Y = 0.33; // top of plinth

    switch (t.type) {
      case 'jabber': {
        roundShaft(body, 0.78, 0.86, 2.0, Y, STONE, 'stone');
        crenels(body, 0.78, Y + 2.0, 8, 0.3);
        var pole = R.toonMesh(new THREE.CylinderGeometry(0.04, 0.04, 1.1, 6), WOOD_D, 0); pole.position.y = Y + 2.55; body.add(pole);
        var flag = R.toonMesh(new THREE.BoxGeometry(0.55, 0.32, 0.03), col, 1.15); flag.position.set(0.3, Y + 2.9, 0); body.add(flag);
        P.flag = flag;
        face(body, 0.82, Y + 1.45, 1.0);
        feet(body, 0.42, 0.72);
        P.fists = [-0.62, 0.62].map(function (z) {
          var fg = new THREE.Group(); fg.position.set(0.9, Y + 0.85, z);
          var beam = m(new THREE.BoxGeometry(0.9, 0.18, 0.18), WOOD, 1.12, 'plank', 1, 1); beam.position.x = -0.45; fg.add(beam);
          var fist = m(new THREE.BoxGeometry(0.5, 0.44, 0.44), IRON, 1.08); fg.add(fist);
          var knuckle = R.toonMesh(new THREE.BoxGeometry(0.12, 0.3, 0.46), col, 0); knuckle.position.x = 0.25; fg.add(knuckle);
          var cuff = R.toonMesh(new THREE.BoxGeometry(0.12, 0.5, 0.5), BRASS, 0); cuff.position.x = -0.24; fg.add(cuff);
          body.add(fg); return fg;
        });
        break;
      }
      case 'slugger': {
        squareShaft(body, 1.5, 1.75, 1.5, Y, BRICK, 'brick');
        squareCrenels(body, 0.75, Y + 1.75, 0.34);
        roof(body, 0.85, 0.85, Y + 1.75, accent, 4, Math.PI / 4);
        face(body, 0.76, Y + 1.15, 1.2);
        feet(body, 0.45, 0.8);
        var pivot = new THREE.Group(); pivot.position.set(0.1, Y + 1.25, 0.82); body.add(pivot);
        var hinge = m(new THREE.CylinderGeometry(0.2, 0.2, 0.26, 10), IRON, 1.1); hinge.rotation.x = Math.PI / 2; pivot.add(hinge);
        var handle = m(new THREE.BoxGeometry(1.75, 0.2, 0.2), WOOD, 1.12, 'plank', 1, 1); handle.position.x = 0.88; pivot.add(handle);
        var head = m(new THREE.BoxGeometry(0.85, 0.85, 0.85), 0x9a9284, 1.06, 'stone', 1, 1); head.position.x = 1.95; pivot.add(head); P.head = head;
        [-0.28, 0.28].forEach(function (dx) {
          var strap = R.toonMesh(new THREE.BoxGeometry(0.1, 0.9, 0.9), IRON, 0); strap.position.x = 1.95 + dx; pivot.add(strap);
        });
        P.pivot = pivot;
        break;
      }
      case 'spinner': {
        roundShaft(body, 0.72, 0.85, 1.75, Y, STONE, 'stone');
        var ledge = m(new THREE.CylinderGeometry(0.95, 0.85, 0.16, 16), STONE_D, 1.08); ledge.position.y = Y + 1.82; body.add(ledge);
        var spire = roof(body, 0.95, 1.55, Y + 1.9, col, 12);
        spire.rotation.z = 0.06;
        var tip = R.toonMesh(new THREE.SphereGeometry(0.12, 8, 6), BRASS, 0); tip.position.set(0, 1.58, 0); spire.add(tip);
        face(body, 0.8, Y + 1.25, 0.95);
        feet(body, 0.42, 0.7);
        var rotor = new THREE.Group(); rotor.position.y = Y + 0.9; grp.add(rotor);
        var hub = m(new THREE.TorusGeometry(0.92, 0.1, 6, 20), IRON, 1.15); hub.rotation.x = Math.PI / 2; rotor.add(hub);
        for (var i = 0; i < 3; i++) {
          var a = i * Math.PI * 2 / 3;
          var spoke = m(new THREE.BoxGeometry(0.85, 0.14, 0.16), WOOD, 1.12);
          spoke.position.set(Math.cos(a) * 1.3, 0, Math.sin(a) * 1.3); spoke.rotation.y = -a; rotor.add(spoke);
          var mace = m(new THREE.SphereGeometry(0.27, 10, 8), IRON, 1.1);
          mace.position.set(Math.cos(a) * 1.85, 0, Math.sin(a) * 1.85); rotor.add(mace);
          for (var k = 0; k < 6; k++) {
            var sp = R.toonMesh(new THREE.ConeGeometry(0.07, 0.2, 4), 0xe0e0e0, 0);
            var dirs = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]][k];
            sp.position.set(dirs[0] * 0.3, dirs[1] * 0.3, dirs[2] * 0.3);
            sp.lookAt(dirs[0] * 2, dirs[1] * 2, dirs[2] * 2); sp.rotateX(Math.PI / 2);
            mace.add(sp);
          }
        }
        P.rotor = rotor;
        break;
      }
      case 'spiker': {
        squareShaft(body, 0.95, 2.45, 0.95, Y, STONE, 'stone');
        squareCrenels(body, 0.5, Y + 2.45, 0.22, STONE_D);
        roof(body, 0.72, 1.05, Y + 2.45, col, 4, Math.PI / 4);
        face(body, 0.49, Y + 1.5, 0.82);
        feet(body, 0.36, 0.55);
        var beam = m(new THREE.BoxGeometry(1.9, 0.24, 0.32), WOOD, 1.1, 'plank', 2, 1); beam.position.set(0.95, Y + 2.25, 0); body.add(beam);
        var brace = m(new THREE.BoxGeometry(1.0, 0.14, 0.16), WOOD_D, 1.12); brace.position.set(0.72, Y + 1.85, 0); brace.rotation.z = 0.7; body.add(brace);
        var grate = new THREE.Group();
        [-0.3, 0, 0.3].forEach(function (z) {
          var bar = R.toonMesh(new THREE.BoxGeometry(0.09, 1.15, 0.09), IRON, 1.2); bar.position.z = z; grate.add(bar);
          var tipC = R.toonMesh(new THREE.ConeGeometry(0.09, 0.3, 4), 0xeceff1, 1.15); tipC.rotation.x = Math.PI; tipC.position.set(0, -0.72, z); grate.add(tipC);
        });
        [-0.25, 0.35].forEach(function (y) { var cb = R.toonMesh(new THREE.BoxGeometry(0.1, 0.09, 0.78), IRON, 0); cb.position.y = y; grate.add(cb); });
        grate.position.set(1.65, Y + 1.6, 0); body.add(grate);
        P.spike = grate;
        break;
      }
      case 'grabber': {
        var frame = m(new THREE.CylinderGeometry(0.68, 0.95, 2.05, 4), WOOD, 1.05, 'plank', 4, 1);
        frame.rotation.y = Math.PI / 4; frame.position.y = Y + 1.02; body.add(frame);
        [0.55, 1.35].forEach(function (y) {
          var hoop = R.toonMesh(new THREE.CylinderGeometry(0.95 - y * 0.12, 0.95 - y * 0.12 + 0.03, 0.12, 4), WOOD_D, 0);
          hoop.rotation.y = Math.PI / 4; hoop.scale.set(1.04, 1, 1.04); hoop.position.y = Y + y; body.add(hoop);
        });
        roof(body, 0.75, 0.75, Y + 2.05, col, 4, Math.PI / 4);
        face(body, 0.58, Y + 1.0, 0.8);
        feet(body, 0.42, 0.72);
        var armG = m(new THREE.BoxGeometry(1.4, 0.22, 0.22), WOOD, 1.12, 'plank', 1, 1); armG.position.set(1.2, Y + 1.65, 0); body.add(armG);
        P.claws = [-1, 1].map(function (side) {
          var c = new THREE.Group(); c.position.set(2.0, Y + 1.65, side * 0.25);
          var prong = R.toonMesh(new THREE.BoxGeometry(0.6, 0.13, 0.13), IRON, 1.15); c.add(prong);
          var hook = R.toonMesh(new THREE.ConeGeometry(0.09, 0.32, 4), 0xeceff1, 1.15);
          hook.rotation.x = side * Math.PI / 2; hook.position.set(0.28, 0, -side * 0.1); c.add(hook);
          body.add(c); return c;
        });
        P.armG = armG;
        break;
      }
      case 'zapper': {
        roundShaft(body, 0.55, 0.72, 2.45, Y, STONE, 'stone');
        var balcony = m(new THREE.CylinderGeometry(0.82, 0.68, 0.18, 16), WOOD, 1.08, 'plank', 6, 1); balcony.position.y = Y + 2.25; body.add(balcony);
        roof(body, 0.78, 1.25, Y + 2.45, col, 10);
        face(body, 0.66, Y + 1.0, 0.85);
        feet(body, 0.4, 0.66);
        var orb = basic(new THREE.OctahedronGeometry(0.34), col.clone().lerp(new THREE.Color(0xffffff), 0.35));
        var orbInk = new THREE.Mesh(orb.geometry, new THREE.MeshBasicMaterial({ color: INK, side: THREE.BackSide })); orbInk.scale.setScalar(1.18); orb.add(orbInk);
        orb.position.y = Y + 3.95; body.add(orb);
        var barrel = m(new THREE.CylinderGeometry(0.16, 0.22, 1.15, 10), BRASS, 1.12); barrel.rotation.z = -Math.PI / 2; barrel.position.set(0.9, Y + 1.75, 0); body.add(barrel);
        var coil = R.toonMesh(new THREE.TorusGeometry(0.22, 0.06, 6, 12), 0xb87333, 0); coil.rotation.y = Math.PI / 2; coil.position.y = 0.45; barrel.add(coil);
        P.orb = orb; P.barrel = barrel;
        break;
      }
      case 'gale': {
        roundShaft(body, 0.58, 0.92, 2.25, Y, 0xece4d2, 'stone');
        var cap = m(new THREE.SphereGeometry(0.66, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), col, 1.06, 'shingle', 5, 1);
        cap.position.y = Y + 2.22; cap.scale.y = 0.9; body.add(cap); P.top = cap;
        face(body, 0.8, Y + 1.15, 0.95);
        feet(body, 0.44, 0.74);
        var hubG = m(new THREE.CylinderGeometry(0.16, 0.16, 0.3, 8), WOOD_D, 1.1); hubG.rotation.z = Math.PI / 2; hubG.position.set(0.72, Y + 2.05, 0); body.add(hubG);
        var blades = new THREE.Group(); blades.position.set(0.88, Y + 2.05, 0); body.add(blades);
        for (var j = 0; j < 4; j++) {
          var arm = new THREE.Group(); arm.rotation.x = j * Math.PI / 2; blades.add(arm);
          var spar = R.toonMesh(new THREE.BoxGeometry(0.07, 1.4, 0.08), WOOD, 1.2); spar.position.y = 0.7; arm.add(spar);
          var sail = R.toonMesh(new THREE.BoxGeometry(0.03, 1.0, 0.38), 0xf7f3e8, 1.1); sail.position.set(0, 0.85, 0.22); arm.add(sail);
          var trim = R.toonMesh(new THREE.BoxGeometry(0.035, 1.0, 0.07), col, 0); trim.position.set(0, 0.85, 0.42); arm.add(trim);
        }
        P.blades = blades;
        var s0 = (t.data && t.data.stats) || def.stats || { range: 120, coneDeg: 60 };
        var len = s0.range * WS, half = (s0.coneDeg || 60) * Math.PI / 360;
        var cone = new THREE.Mesh(new THREE.CircleGeometry(len, 24, -half, half * 2),
          new THREE.MeshBasicMaterial({ color: 0x90caf9, transparent: true, opacity: 0.12, depthWrite: false, side: THREE.DoubleSide }));
        cone.rotation.x = -Math.PI / 2; cone.position.y = 0.06; turret.add(cone);
        P.cone = cone;
        break;
      }
      case 'trapper': {
        squareShaft(body, 1.55, 1.05, 1.55, Y, WOOD, 'plank');
        [-0.78, 0.78].forEach(function (z) {
          var post = R.toonMesh(new THREE.BoxGeometry(1.62, 0.12, 0.12), WOOD_D, 0); post.position.set(0, Y + 0.95, z); body.add(post);
        });
        var lid = new THREE.Group(); lid.position.y = Y + 1.05; body.add(lid);
        roof(lid, 1.2, 0.75, 0, col, 4, Math.PI / 4);
        face(body, 0.79, Y + 0.65, 1.1);
        feet(body, 0.45, 0.78);
        var barrelS = m(new THREE.CylinderGeometry(0.26, 0.26, 0.55, 10), WOOD, 1.1, 'plank', 3, 1); barrelS.position.set(-0.55, Y + 0.28, 0.95); grp.add(barrelS);
        var jaw = R.toonMesh(new THREE.TorusGeometry(0.5, 0.07, 6, 16), IRON, 1.15); jaw.rotation.x = Math.PI / 2; jaw.position.set(-0.95, Y + 0.05, -0.75); grp.add(jaw);
        P.lid = lid;
        P.trapGroup = new THREE.Group(); grp.add(P.trapGroup);
        P.traps = [];
        break;
      }
      case 'tether': {
        roundShaft(body, 0.76, 0.84, 1.85, Y, BRICK, 'brick');
        var stripe = R.toonMesh(new THREE.CylinderGeometry(0.8, 0.8, 0.22, 16), col, 0); stripe.position.y = Y + 1.35; body.add(stripe);
        crenels(body, 0.76, Y + 1.85, 8, 0.28);
        var reel = new THREE.Group(); reel.position.set(0, Y + 2.5, 0); body.add(reel);
        var drum = m(new THREE.CylinderGeometry(0.32, 0.32, 0.8, 12), WOOD, 1.1, 'plank', 4, 1); drum.rotation.x = Math.PI / 2; reel.add(drum);
        [-0.42, 0.42].forEach(function (z) { var e = m(new THREE.CylinderGeometry(0.45, 0.45, 0.07, 12), WOOD_D, 1.1); e.rotation.x = Math.PI / 2; e.position.z = z; reel.add(e); });
        var crank = R.toonMesh(new THREE.BoxGeometry(0.08, 0.5, 0.08), IRON, 0); crank.position.set(0, 0.25, 0.5); reel.add(crank);
        face(body, 0.81, Y + 0.85, 0.95);
        feet(body, 0.42, 0.72);
        var hook = new THREE.Group(); hook.position.set(1.0, Y + 2.05, 0); body.add(hook);
        var shaftH = R.toonMesh(new THREE.BoxGeometry(0.5, 0.1, 0.1), IRON, 1.2); hook.add(shaftH);
        [-1, 1].forEach(function (s) {
          var tine = R.toonMesh(new THREE.TorusGeometry(0.2, 0.06, 6, 10, Math.PI), 0xdfe3e8, 1.15);
          tine.position.set(0.2, 0, s * 0.2); tine.rotation.y = s > 0 ? Math.PI : 0; tine.rotation.x = Math.PI / 2; hook.add(tine);
        });
        var chain = basic(new THREE.CylinderGeometry(0.05, 0.05, 1, 6), 0x444b55);
        chain.rotation.z = Math.PI / 2; body.add(chain);
        P.hook = hook; P.chain = chain; P.reel = reel; P.hookY = Y + 2.05;
        break;
      }
      case 'coach': {
        squareShaft(body, 1.1, 2.0, 1.1, Y, 0xf0ece4, 'stone');
        var floor = m(new THREE.BoxGeometry(1.3, 0.14, 1.3), STONE_D, 1.08); floor.position.y = Y + 2.05; body.add(floor);
        [[-1, -1], [-1, 1], [1, -1], [1, 1]].forEach(function (c) {
          var post = m(new THREE.BoxGeometry(0.16, 0.85, 0.16), 0xf0ece4, 1.12); post.position.set(c[0] * 0.52, Y + 2.52, c[1] * 0.52); body.add(post);
        });
        roof(body, 0.98, 0.85, Y + 2.95, accent, 4, Math.PI / 4);
        var bell = new THREE.Group(); bell.position.y = Y + 2.9; body.add(bell);
        var cup = m(new THREE.CylinderGeometry(0.16, 0.36, 0.5, 12, 1, true), BRASS, 1.1); cup.position.y = -0.3; bell.add(cup);
        var crown = m(new THREE.SphereGeometry(0.16, 10, 6), BRASS, 1.1); crown.position.y = -0.05; bell.add(crown);
        var clapper = R.toonMesh(new THREE.SphereGeometry(0.08, 6, 6), IRON, 0); clapper.position.y = -0.55; bell.add(clapper); P.clapper = clapper;
        var pennant = R.toonMesh(new THREE.BoxGeometry(0.04, 0.7, 0.45), accent, 1.15); pennant.position.set(0.58, Y + 1.55, 0); body.add(pennant);
        face(body, 0.56, Y + 1.0, 0.95);
        feet(body, 0.4, 0.68);
        P.bell = bell;
        var s1 = (t.data && t.data.stats) || def.stats || { range: 100 };
        var aura = new THREE.Mesh(new THREE.RingGeometry(s1.range * WS - 0.25, s1.range * WS, 48),
          new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.25, depthWrite: false, side: THREE.DoubleSide }));
        aura.rotation.x = -Math.PI / 2; aura.position.y = 0.05; grp.add(aura);
        P.aura = aura;
        break;
      }
      default: {
        roundShaft(body, 0.8, 0.85, 2.0, Y, STONE, 'stone');
        crenels(body, 0.8, Y + 2.0, 8, 0.3);
        face(body, 0.84, Y + 1.4, 1.0);
      }
    }

    // upgrade gems on the plinth: gold for path 1, cyan for path 2
    var lv = (t.data && t.data.levels) || [0, 0], gem = new THREE.OctahedronGeometry(0.17), n = 0;
    for (var p = 0; p < 2; p++) for (var gI = 0; gI < (lv[p] | 0); gI++) {
      var gm = basic(gem, p === 0 ? 0xffd54f : 0x4dd0e1);
      var ang = Math.PI * 0.75 + n * 0.45;
      gm.position.set(Math.cos(ang) * 1.42, 0.5, Math.sin(ang) * 1.42);
      grp.add(gm); n++;
    }
    grp.userData = u;
    return grp;
  }

  // ---- animation: springs give ease in/out, anticipation, squash and stretch,
  // follow-through and overlap. See src/anim.js.
  var A = KD.Anim || (typeof require === 'function' ? require('./anim.js') : null);
  function wrapAngle(a) { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; }
  function sp(u, key, x) { var b = u.sp || (u.sp = {}); return b[key] || (b[key] = A.spring(x || 0)); }

  function animate(obj, t, frame, R) {
    var u = obj.userData, P = u && u.parts;
    if (!P) return;
    var dt = A.frameDt(obj, frame);
    var phase = t.state === 'startup' ? -1 : t.state === 'active' ? 1 : 0;
    var entered = u.prevPhase !== phase; u.prevPhase = phase;
    var d = t.data || {}, sd = u.seed || 0;

    // turret turns toward the target with a quick ease and a small overshoot
    if (P.turret && t.aim !== undefined && t.type !== 'coach') {
      var ys = sp(u, 'yaw', -t.aim);
      ys.x = -t.aim - wrapAngle(-t.aim - ys.x); // keep the spring on the short way round
      P.turret.rotation.y = A.step(ys, -t.aim, dt, 0.2, 0.62);
    }

    // body: anticipation (lean back + squash) on wind-up, stretch + lunge on the hit,
    // then springs carry it past rest and settle (follow-through)
    var lean = sp(u, 'lean'), sq = sp(u, 'sq');
    if (entered && phase === 1) { A.kick(lean, -0.06); A.kick(sq, 0.07); }
    var leanT = phase === -1 ? 0.13 : phase === 1 ? -0.15 : 0;
    var sqT = phase === -1 ? -0.13 : phase === 1 ? 0.09 : 0.022 * Math.sin((frame + sd) / 22);
    A.step(lean, leanT, dt, phase === -1 ? 0.09 : 0.24, phase === -1 ? 0.55 : 0.32);
    A.step(sq, sqT, dt, phase === -1 ? 0.1 : 0.28, phase === -1 ? 0.55 : 0.3);
    if (P.body) { P.body.rotation.z = lean.x; A.squash(P.body, sq.x); }

    // overlap: the roof / cap lags the body's lean and squash, then swings through
    if (P.top) {
      var tl = sp(u, 'topLag');
      A.step(tl, lean.x, dt, 0.07, 0.13);
      P.top.rotation.z = (tl.x - lean.x) * 1.3;
      var ts = sp(u, 'topSq'); A.step(ts, sq.x, dt, 0.12, 0.18);
      P.top.position.x = (tl.x - lean.x) * -0.5;
      P.top.scale.y = 1 + (ts.x - sq.x) * 1.5;
    }
    // feet plant: they press flat on wind-up and pop on the hit
    if (P.feet) P.feet.forEach(function (f, k) { f.scale.y = 1 - sq.x * 1.2; f.scale.x = 1 + Math.abs(sq.x) * 0.4; void k; });

    // eyes: eased blink, flare when winding up
    var blink = ((frame + sd) % 200) < 5;
    var eo = sp(u, 'eye', 1);
    A.step(eo, blink ? 0.08 : phase === -1 ? 1.4 : 1, dt, 0.5, 0.8);
    for (var i = 0; i < u.eyes.length; i++) { u.eyes[i].scale.y = Math.max(0.05, eo.x); u.eyes[i].scale.z = phase === -1 ? 1.25 : 1; }

    switch (t.type) {
      case 'jabber': {
        P.fists.forEach(function (f, k) {
          var s = sp(u, 'fist' + k, 0.9);
          var tgt = phase === 1 ? ((frame + k * 3) % 8 < 4 ? 1.9 : 1.05) : phase === -1 ? 0.62 : 0.9 + 0.04 * Math.sin((frame + k * 20) / 16);
          A.step(s, tgt, dt, 0.5, 0.75);
          f.position.x = s.x;
          // stretch along the punch while moving fast, squash on contact
          var str = Math.max(-0.25, Math.min(0.35, Math.abs(s.v) * 0.9 - (Math.abs(s.v) < 0.02 && phase === 1 ? 0.12 : 0)));
          f.scale.set(1 + str, 1 / Math.sqrt(1 + str), 1 / Math.sqrt(1 + str));
        });
        if (P.flag) {
          var fl = sp(u, 'flag'); A.step(fl, P.turret.rotation.y, dt, 0.05, 0.12);
          P.flag.rotation.y = (fl.x - P.turret.rotation.y) * 0.8 + 0.18 * Math.sin(frame / 9);
        }
        break;
      }
      case 'slugger': {
        var ry = sp(u, 'swing', 0.2), rz = sp(u, 'tilt');
        // slow eased wind-up, fast swing that overshoots past the target, eased return
        if (phase === -1) A.step(ry, 1.35, dt, 0.06, 0.38);
        else if (phase === 1) A.step(ry, -0.6, dt, 0.42, 0.32);
        else A.step(ry, 0.2, dt, 0.05, 0.3);
        A.step(rz, phase === -1 ? 0.4 : 0, dt, 0.08, 0.3);
        P.pivot.rotation.y = ry.x; P.pivot.rotation.z = rz.x;
        if (P.head) { var hs = Math.min(0.45, Math.abs(ry.v) * 1.2); P.head.scale.set(1 - hs * 0.3, 1 - hs * 0.3, 1 + hs); }
        break;
      }
      case 'spinner': {
        var spd = sp(u, 'spd', 0.03);
        A.step(spd, phase === 1 ? 0.62 : phase === -1 ? -0.06 : 0.03, dt, 0.05, 0.38); // eases up to speed, winds back first
        P.rotor.rotation.y += spd.x * dt;
        var lift = sp(u, 'lift'); A.step(lift, Math.abs(spd.x) * 0.45, dt, 0.06, 0.22); // maces swing out and up, lagging speed
        P.rotor.position.y = 1.23 + lift.x * 0.5;
        P.rotor.scale.set(1 + lift.x * 0.35, 1, 1 + lift.x * 0.35);
        P.rotor.rotation.z = lift.x * 0.12 * Math.sin(frame / 7);
        break;
      }
      case 'spiker': {
        var gy = sp(u, 'grate', 1.85);
        if (phase === -1) A.step(gy, 2.25, dt, 0.07, 0.45);       // slow lift (anticipation)
        else if (phase === 1) A.step(gy, 1.02, dt, 0.7, 0.75);    // slam
        else A.step(gy, 1.85, dt, 0.04, 0.35);                    // eased rise
        P.spike.position.y = gy.x;
        var fall = Math.min(0.35, Math.abs(gy.v) * 0.45);
        var imp = sp(u, 'imp'); if (entered && phase === 1) imp.x = 0;
        A.step(imp, phase === 1 && gy.x < 1.12 ? -0.25 : 0, dt, 0.3, 0.35);
        P.spike.scale.set(1 + (-imp.x) * 0.4, 1 + fall + imp.x, 1);
        break;
      }
      case 'grabber': {
        var reach = sp(u, 'reach'), pinch = sp(u, 'pinch', 0.18);
        A.step(reach, phase === 1 ? 1.0 : phase === -1 ? -0.25 : 0, dt, phase === 1 ? 0.3 : 0.08, phase === 1 ? 0.4 : 0.45);
        A.step(pinch, phase === -1 ? 0.48 : phase === 1 ? 0.12 : 0.2, dt, 0.35, 0.5);
        P.armG.position.x = 1.2 + reach.x * 0.5;
        P.armG.scale.x = 1 + Math.max(0, reach.x) * 0.25;
        P.claws.forEach(function (c, k) {
          var cl = sp(u, 'claw' + k); A.step(cl, reach.x, dt, 0.18, 0.3); // claws trail the arm
          c.position.x = 2.0 + cl.x; c.position.z = (k ? 1 : -1) * pinch.x;
        });
        break;
      }
      case 'zapper': {
        var orb = sp(u, 'orb', 1), rec = sp(u, 'recoil', 0.9);
        if (entered && phase === 1) { A.kick(orb, 0.35); A.kick(rec, -0.3); }
        A.step(orb, phase === -1 ? 1.45 : 1 + 0.12 * Math.sin(frame / 8), dt, phase === -1 ? 0.06 : 0.2, 0.3);
        A.step(rec, 0.9, dt, 0.18, 0.3);
        P.orb.scale.set(orb.x, orb.x * (1 + orb.v * 2), orb.x);
        P.orb.rotation.y += (0.05 + Math.abs(orb.v)) * dt;
        var ob = sp(u, 'orbY', 4.28); A.step(ob, 4.28 + 0.14 * Math.sin(frame / 18) + (phase === -1 ? 0.25 : 0), dt, 0.08, 0.3);
        P.orb.position.y = ob.x;
        P.barrel.position.x = rec.x;
        P.barrel.scale.y = 1 + (0.9 - rec.x) * -0.6;
        break;
      }
      case 'gale': {
        var bs = sp(u, 'blade', 0.3);
        A.step(bs, phase === 1 ? 0.42 : 0.28, dt, 0.03, 0.3);
        P.blades.rotation.x += bs.x * dt;
        P.cone.material.opacity = 0.1 + 0.05 * Math.sin(frame / 8);
        break;
      }
      case 'trapper': {
        var traps = d.traps || [];
        while (P.traps.length < traps.length) {
          var tg = new THREE.Group();
          var pad = R.toonMesh(new THREE.CylinderGeometry(0.55, 0.62, 0.12, 12), 0x6d4a2b, 1.1); tg.add(pad);
          var ring = R.toonMesh(new THREE.TorusGeometry(0.45, 0.07, 6, 16), IRON, 0); ring.rotation.x = Math.PI / 2; ring.position.y = 0.1; tg.add(ring);
          for (var k = 0; k < 8; k++) {
            var a = k / 8 * Math.PI * 2, tooth = R.toonMesh(new THREE.ConeGeometry(0.06, 0.2, 4), 0xeceff1, 0);
            tooth.position.set(Math.cos(a) * 0.42, 0.2, Math.sin(a) * 0.42); tg.add(tooth);
          }
          tg.userData.pad = pad; tg.userData.pop = A.spring(0); tg.userData.snap = A.spring(1);
          P.trapGroup.add(tg); P.traps.push(tg);
        }
        P.traps.forEach(function (m, k) {
          var tr = traps[k];
          m.visible = !!tr;
          if (!tr) { m.userData.pop.x = 0; m.userData.pop.v = 0; return; }
          m.position.set((tr.x - t.x) * WS, 0.1, (tr.y - t.y) * WS);
          var snare = d.stats && d.stats.trapType === 'snare';
          if (m.userData.pad.material && m.userData.pad.material.color) m.userData.pad.material.color.set(snare ? 0x3e6b3a : 0xffab40);
          var pop = A.step(m.userData.pop, 1, dt, 0.25, 0.32); // lands with a bounce
          var snp = A.step(m.userData.snap, tr.cool > 0 ? 0.4 : 1, dt, tr.cool > 0 ? 0.6 : 0.08, 0.5);
          m.scale.set(pop * (1 + (1 - snp) * 0.3), pop * snp, pop * (1 + (1 - snp) * 0.3));
        });
        var ly = sp(u, 'lid'); if (entered && phase === 1) A.kick(ly, 0.12);
        A.step(ly, phase === -1 ? -0.05 : phase === 1 ? 0.42 : 0, dt, 0.2, 0.28);
        P.lid.position.y = 1.38 + ly.x;
        var lr = sp(u, 'lidR'); A.step(lr, ly.x * 0.6, dt, 0.08, 0.15);
        P.lid.rotation.z = lr.x;
        break;
      }
      case 'tether': {
        var want = 0;
        if (phase === 1 && t.target) want = Math.min(15, Math.sqrt((t.target.x - t.x) * (t.target.x - t.x) + (t.target.y - t.y) * (t.target.y - t.y)) * WS);
        var ex = sp(u, 'ext');
        A.step(ex, phase === -1 ? -0.3 : want, dt, phase === 1 ? 0.35 : 0.12, phase === 1 ? 0.55 : 0.45);
        var e = Math.max(0, ex.x);
        P.hook.position.x = 1.0 + ex.x;
        var hk = sp(u, 'hookR'); A.step(hk, -ex.v * 1.5, dt, 0.1, 0.2); // hook swings behind the throw
        P.hook.rotation.z = hk.x;
        P.chain.visible = e > 0.05;
        P.chain.scale.y = Math.max(0.01, e);
        P.chain.position.set(1.0 + e / 2, P.hookY, 0);
        P.reel.rotation.z += ex.v * 1.6 * dt; // reel turns with the chain
        break;
      }
      case 'coach': {
        var roar = d.roar && d.roar.frames > 0 ? d.roar.stacks : 0;
        P.aura.material.opacity = 0.18 + 0.08 * Math.sin(frame / 12) + roar * 0.08;
        P.turret.rotation.y = 0.7 * Math.sin(frame / 90); // looks around (sine = ease in/out)
        var bl = sp(u, 'bell');
        if ((u.lastRoar || 0) < roar || (frame + sd) % 240 === 0) A.kick(bl, 0.14 + roar * 0.06);
        u.lastRoar = roar;
        A.step(bl, 0, dt, 0.05, 0.03); // pendulum with long follow-through
        P.bell.rotation.x = bl.x;
        if (P.clapper) { var cp = sp(u, 'clap'); A.step(cp, bl.x, dt, 0.09, 0.1); var dd = cp.x - bl.x; P.clapper.position.set(0, -0.55 * Math.cos(dd), -0.55 * Math.sin(dd)); }
        break;
      }
    }
  }

  KD.buildTowerMesh = build;
  KD.animateTower = animate;
  KD.towerModels = { build: build, animate: animate };
  if (typeof module !== 'undefined' && module.exports) module.exports = KD.towerModels;
})(typeof window !== 'undefined' ? window : globalThis);

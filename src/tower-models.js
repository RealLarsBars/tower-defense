/* Knockout Defense: tower models.
 *
 * The Keeper is a wizard, and every tower is a real tower (stone keeps,
 * brick watchtowers, timber siege towers, a windmill, a bell tower) that the
 * Keeper's magic woke up and bolted fighting gear onto. Each one has glowing
 * window eyes, a stone brow and stubby stone feet, leans into its swings and
 * breathes while idle. The gear on each tower is what it attacks with:
 *
 *   Jabber   round watchtower, two iron gauntlets: left jab, right jab, double uppercut
 *   Slugger  brick keep, stone hammer: cocks it over the shoulder, home-run swing, drops it
 *   Spinner  wizard spire, ring of spiked maces: coils, whirls the whole tower, dizzy wobble
 *   Spiker   tall spire, crane + spiked portcullis: hoists it, slams it into the ground, yanks it out
 *   Grabber  timber siege tower, crane claw: shoots out, snaps shut, reels in, spins and flings
 *   Zapper   mage spire, storm crystal + brass cannon: crystal charges, bolt to the coil, recoil shot
 *   Gale     windmill: breathes in, then blows a gust with whirling sails and wind streaks
 *   Trapper  timber storehouse: lid flips, it hops and lobs a bear trap in an arc, lid slams
 *   Tether   brick tower, winch + grappling hook: lasso twirl, arcing throw, heaves on the winch
 *   Coach    bell tower: crouches, hops and swings its bell, sending a cheer wave across the aura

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
      mouth.position.set(fx + 0.005, fy - 0.42, 0); parent.add(mouth); (P.mouths = P.mouths || []).push(mouth);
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
    // dust puff for impacts and landings (attack code moves it and plays it)
    var dust = new THREE.Mesh(new THREE.RingGeometry(0.35, 0.75, 20),
      new THREE.MeshBasicMaterial({ color: 0xe8dcc4, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }));
    dust.rotation.x = -Math.PI / 2; dust.position.y = 0.08; dust.visible = false; turret.add(dust); P.dust = dust;
    u.V = { a: new THREE.Vector3(), b: new THREE.Vector3(), up: new THREE.Vector3(0, 1, 0) };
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
        // crane arm pivots at the tower top; the portcullis hangs from a hinge at its tip
        var craneArm = new THREE.Group(); craneArm.position.set(0.15, Y + 2.25, 0); body.add(craneArm);
        var beam = m(new THREE.BoxGeometry(1.9, 0.24, 0.32), WOOD, 1.1, 'plank', 2, 1); beam.position.set(0.8, 0, 0); craneArm.add(beam);
        var gHinge = new THREE.Group(); gHinge.position.set(1.5, 0, 0); craneArm.add(gHinge);
        [-0.3, 0.3].forEach(function (z) { var rope = R.toonMesh(new THREE.BoxGeometry(0.05, 0.3, 0.05), 0x444b55, 0); rope.position.set(0, -0.12, z); gHinge.add(rope); });
        var brace = m(new THREE.BoxGeometry(1.0, 0.14, 0.16), WOOD_D, 1.12); brace.position.set(0.72, Y + 1.85, 0); brace.rotation.z = 0.7; body.add(brace);
        var grate = new THREE.Group();
        [-0.3, 0, 0.3].forEach(function (z) {
          var bar = R.toonMesh(new THREE.BoxGeometry(0.09, 1.15, 0.09), IRON, 1.2); bar.position.z = z; grate.add(bar);
          var tipC = R.toonMesh(new THREE.ConeGeometry(0.09, 0.3, 4), 0xeceff1, 1.15); tipC.rotation.x = Math.PI; tipC.position.set(0, -0.72, z); grate.add(tipC);
        });
        [-0.25, 0.35].forEach(function (y) { var cb = R.toonMesh(new THREE.BoxGeometry(0.1, 0.09, 0.78), IRON, 0); cb.position.y = y; grate.add(cb); });
        grate.position.set(0, -0.62, 0); gHinge.add(grate);
        P.spike = grate; P.arm = craneArm; P.hinge = gHinge;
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
        var flash = basic(new THREE.SphereGeometry(0.3, 10, 8), 0xfff6c0); flash.position.y = 0.72; flash.visible = false; barrel.add(flash);
        // lightning bolt from the crystal into the cannon's coil, 6 segments re-jagged every frame
        P.bolt = [];
        for (var bi = 0; bi < 6; bi++) {
          var bs = basic(new THREE.CylinderGeometry(0.09, 0.09, 1, 5), col.clone().lerp(new THREE.Color(0xffffff), 0.6));
          bs.visible = false; body.add(bs); P.bolt.push(bs);
        }
        P.orb = orb; P.barrel = barrel; P.coil = coil; P.flash = flash; P.coilColor = coil.material.color.clone();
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
        // wind streaks that fly down the cone on each gust
        P.streaks = [];
        for (var si = 0; si < 7; si++) {
          var st = new THREE.Mesh(new THREE.BoxGeometry(1, 0.05, 0.05),
            new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false }));
          st.visible = false; turret.add(st);
          st.userData.ang = ((si * 0.618) % 1 - 0.5) * 1.6 * half; st.userData.h = 0.8 + ((si * 0.37) % 1) * 1.8; st.userData.len = len;
          P.streaks.push(st);
        }
        break;
      }
      case 'trapper': {
        squareShaft(body, 1.55, 1.05, 1.55, Y, WOOD, 'plank');
        [-0.78, 0.78].forEach(function (z) {
          var post = R.toonMesh(new THREE.BoxGeometry(1.62, 0.12, 0.12), WOOD_D, 0); post.position.set(0, Y + 0.95, z); body.add(post);
        });
        // lid hinges on its back edge so it can flip open
        var lid = new THREE.Group(); lid.position.set(-0.78, Y + 1.05, 0); body.add(lid);
        var lidIn = new THREE.Group(); lidIn.position.x = 0.78; lid.add(lidIn);
        roof(lidIn, 1.2, 0.75, 0, col, 4, Math.PI / 4);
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
        var hook = new THREE.Group(); hook.position.set(1.0, Y + 2.05, 0); hook.scale.setScalar(1.4); body.add(hook);
        var shaftH = R.toonMesh(new THREE.BoxGeometry(0.5, 0.1, 0.1), IRON, 1.2); hook.add(shaftH);
        [-1, 1].forEach(function (s) {
          var tine = R.toonMesh(new THREE.TorusGeometry(0.2, 0.06, 6, 10, Math.PI), 0xdfe3e8, 1.15);
          tine.position.set(0.2, 0, s * 0.2); tine.rotation.y = s > 0 ? Math.PI : 0; tine.rotation.x = Math.PI / 2; hook.add(tine);
        });
        var chain = basic(new THREE.CylinderGeometry(0.05, 0.05, 1, 6), 0x444b55);
        body.add(chain);
        P.hook = hook; P.chain = chain; P.reel = reel; P.hookY = Y + 2.05; P.anchorY = Y + 2.5;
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
        var wave = new THREE.Mesh(new THREE.RingGeometry(s1.range * WS - 0.45, s1.range * WS, 48),
          new THREE.MeshBasicMaterial({ color: 0xffe082, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }));
        wave.rotation.x = -Math.PI / 2; wave.position.y = 0.07; wave.visible = false; grp.add(wave);
        P.wave = wave; P.pennant = pennant;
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

  // ---- animation ----
  // Every tower has its own attack built from the classic principles: a clear
  // anticipation pose during startup, a fast eased strike, follow-through and
  // overlap on the gear, and squash and stretch on impact. Poses are targets;
  // springs from src/anim.js (KD.Anim) carry the parts there, so everything
  // eases in and out and overshoots a little before it settles.
  //
  // The engine's state machine drives it: startup = wind-up (0..1 progress),
  // active = the hit, cooldown = recovery. tf counts frames since the hit, so
  // each tower plays a short timeline after it strikes.
  var A = KD.Anim || (typeof require === 'function' ? require('./anim.js') : null);
  var E = A.ease, TAU = Math.PI * 2;
  function wrapAngle(a) { while (a > Math.PI) a -= TAU; while (a < -Math.PI) a += TAU; return a; }
  function sp(u, key, x) { var b = u.sp || (u.sp = {}); return b[key] || (b[key] = A.spring(x || 0)); }
  function clamp01(x) { return x < 0 ? 0 : x > 1 ? 1 : x; }
  function seg(x, a, b) { return clamp01((x - a) / (b - a)); }
  function lerp(a, b, k) { return a + (b - a) * k; }
  // frames a state lasts: the engine's buffed numbers in a run, the tower's stats elsewhere
  function stateLen(t, st) {
    try {
      if (KD.Game && KD.Game.state && KD.Game.state() && t.def && t.def.startup !== undefined) {
        if (st === 'active') return Math.max(1, t.def.active || 4);
        return Math.max(1, KD.Game.towerStat(t, st));
      }
    } catch (err) { /* fall through to stats */ }
    var s = (t.data && t.data.stats) || (t.def && (t.def.stats || t.def)) || {};
    var v = st === 'cooldown' ? (s.endlag !== undefined ? s.endlag : s.cooldown) : s[st];
    return Math.max(1, v || 1);
  }
  function puff(u, P, x, size) {
    if (!P.dust) return;
    u.dustT = 0; u.dustSize = size || 1; P.dust.position.x = x;
  }
  // stretch a thin Y-axis cylinder between two points
  function span(mesh, V, ax, ay, az, bx, by, bz) {
    V.a.set(bx - ax, by - ay, bz - az);
    var l = V.a.length() || 0.0001;
    mesh.position.set((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2);
    mesh.scale.set(1, l, 1);
    mesh.quaternion.setFromUnitVectors(V.up, V.a.multiplyScalar(1 / l));
  }
  var trapFlight = typeof WeakMap === 'function' ? new WeakMap() : null;

  function animate(obj, t, frame, R) {
    var u = obj.userData, P = u && u.parts;
    if (!P) return;
    var dt = A.frameDt(obj, frame);
    var d = t.data || {}, sd = u.seed || 0, sx = (d.stats && d.stats.special) || {};

    // state clock
    var st = t.state || 'idle', prev = u.st;
    var entered = prev !== st;
    // a 1-frame active state can be skipped at high game speed; treat startup -> cooldown as a hit too
    var struck = entered && (st === 'active' || (st === 'cooldown' && prev === 'startup'));
    if (entered) { u.st = st; u.sf = 0; u.len = stateLen(t, st); } else u.sf += dt;
    if (struck) { u.tf = 0; u.after = stateLen(t, 'active') + stateLen(t, 'cooldown'); }
    else u.tf = (u.tf === undefined ? 9999 : u.tf + dt);
    var tf = u.tf;
    var wind = st === 'startup' ? clamp01((u.sf + 1) / u.len) : 0;
    var we = E.inOutCubic(wind);

    // turret turns toward the target with a quick ease and a small overshoot
    if (P.turret && t.aim !== undefined && t.type !== 'coach') {
      var ys = sp(u, 'yaw', -t.aim);
      ys.x = -t.aim - wrapAngle(-t.aim - ys.x); // keep the spring on the short way round
      P.turret.rotation.y = A.step(ys, -t.aim, dt, 0.2, 0.62);
    }

    // body pose for this frame; each tower fills it in below. lean + = back, twist + = turns
    // the front toward -Z, sq + = stretch, hop = lift off the plinth
    var breath = 0.022 * Math.sin((frame + sd) / 22);
    var pose = { lean: 0, twist: 0, sq: breath, hop: 0, k: 0.2, c: 0.45, eye: 1, mouth: 0 };
    var lean = sp(u, 'lean'), tw = sp(u, 'twist'), sq = sp(u, 'sq'), hop = sp(u, 'hop');
    var spinAdd = 0;

    switch (t.type) {
      case 'jabber': {
        // one-two and a double uppercut: left jab, right jab, then both fists drive up
        var rapid = d.rapidActive && tf < u.after + 6;
        P.fists.forEach(function (f, k) {
          var zb = k ? 0.62 : -0.62, inward = -Math.sign(zb);
          var fx = 0.9 + 0.04 * Math.sin((frame + k * 20) / 16), fy = 0, fz = 0;
          if (st === 'startup') { fx = 0.5; fy = 0.14; fz = inward * 0.12; } // guard up, fists cocked
          else if (rapid) {
            var on = Math.floor(tf / 3) % 2 === k;
            fx = on ? 1.95 : 0.65; fz = on ? inward * 0.3 : 0; fy = on ? 0.05 * Math.sin(tf) : 0;
          } else if (tf < u.after) {
            var slot = tf < 3 ? 0 : tf < 6 ? 1 : 2;
            if (slot < 2) { if (slot === k) { fx = 1.95; fz = inward * 0.32; } else fx = 0.6; }
            else { fx = 1.75; fy = 0.5; fz = inward * 0.2; }
          }
          var s = sp(u, 'fx' + k, 0.9), sy = sp(u, 'fy' + k), sz = sp(u, 'fz' + k);
          A.step(s, fx, dt, 0.55, 0.72); A.step(sy, fy, dt, 0.4, 0.6); A.step(sz, fz, dt, 0.4, 0.6);
          f.position.set(s.x, sy.x + 0.85 + 0.33, zb + sz.x);
          // stretch along the punch while it travels, squash flat when it stops on contact
          var str = Math.max(-0.2, Math.min(0.4, Math.abs(s.v) * 0.9));
          f.scale.set(1 + str, 1 / Math.sqrt(1 + str), 1 / Math.sqrt(1 + str));
          f.rotation.z = sy.x * 0.8;
        });
        if (st === 'startup') { pose.lean = 0.1; pose.sq = -0.12; pose.eye = 1.4; }
        else if (rapid) { pose.twist = Math.floor(tf / 3) % 2 ? 0.25 : -0.25; pose.lean = -0.08; pose.mouth = 0.6; }
        else if (tf < u.after) {
          if (tf < 3) pose.twist = -0.3; else if (tf < 6) pose.twist = 0.3;
          else { pose.lean = -0.16; pose.sq = 0.12; pose.mouth = 1; pose.eye = 0.5; }
        }
        pose.k = 0.4; pose.c = 0.6;
        if (P.flag) {
          var fl = sp(u, 'flag'); A.step(fl, P.turret.rotation.y + tw.x, dt, 0.05, 0.12);
          P.flag.rotation.y = (fl.x - P.turret.rotation.y - tw.x) * 0.8 + 0.18 * Math.sin(frame / 9);
        }
        break;
      }
      case 'slugger': {
        // full home-run swing: hammer cocked over the shoulder, whipped around through the
        // target, carried past it, dropped on the ground, then hoisted back
        var ry = sp(u, 'swing', 0.55), rz = sp(u, 'tilt', -0.35);
        var tY = 0.55, tZ = -0.35 + 0.03 * Math.sin((frame + sd) / 30), kk = 0.05, cc = 0.35;
        if (st === 'startup') {
          tY = lerp(0.55, -2.1, we); tZ = lerp(-0.35, 1.05, we); kk = 0.16; cc = 0.6;
          pose.lean = 0.1 * we; pose.twist = -0.45 * we; pose.sq = -0.15 * we; pose.eye = 1.4;
        } else if (tf < 12) {
          tY = 1.3; tZ = -0.05; kk = 0.55; cc = 0.5;
          pose.lean = -0.1; pose.twist = 0.5; pose.sq = 0.06; pose.k = 0.35; pose.c = 0.45; pose.mouth = 1; pose.eye = 0.5;
        } else if (tf < 30) {
          tY = 0.95; tZ = -0.62; kk = 0.14; cc = 0.32; pose.twist = 0.3; pose.lean = -0.06; pose.sq = -0.05;
        }
        var wasBehind = ry.x < 0;
        A.step(ry, tY, dt, kk, cc); A.step(rz, tZ, dt, kk, cc);
        if (wasBehind && ry.x >= 0 && ry.v > 0.1) { A.kick(sq, -0.08); puff(u, P, 2.2, 1.2); u.headPop = 0; } // contact
        P.pivot.rotation.y = ry.x; P.pivot.rotation.z = rz.x;
        if (P.head) {
          var hs = Math.min(0.5, Math.abs(ry.v) * 1.1);
          var hp = u.headPop !== undefined && u.headPop < 8 ? (1 - u.headPop / 8) * 0.3 : 0;
          if (u.headPop !== undefined) u.headPop += dt;
          P.head.scale.set(1 - hs * 0.3 + hp, 1 - hs * 0.3 + hp, 1 + hs - hp);
        }
        break;
      }
      case 'spinner': {
        // coil the body the wrong way, then the whole tower whirls with its maces flung out
        // on centrifugal force; it brakes, overshoots to face front and wobbles dizzily
        var spd = sp(u, 'spd', 0.03), bA = sp(u, 'bA'), lift = sp(u, 'lift'), wob = sp(u, 'wob');
        var spinning = tf < u.after * 0.5;
        if (st === 'startup') { A.step(spd, -0.1, dt, 0.1, 0.4); pose.twist = -0.7 * we; pose.sq = -0.16 * we; pose.eye = 1.4; }
        else if (spinning) { A.step(spd, 0.75, dt, 0.12, 0.35); pose.sq = 0.07; pose.mouth = 0.7; }
        else A.step(spd, 0.03, dt, 0.05, 0.4);
        P.rotor.rotation.y += spd.x * dt;
        if (spinning) {
          bA.v += (0.42 - bA.v) * Math.min(1, 0.18 * dt); bA.x += bA.v * dt;
          u.bAT = Math.ceil((bA.x + 0.6) / TAU) * TAU;
        } else {
          if (u.bAT === undefined) u.bAT = 0;
          if (u.wasSpinning) { A.kick(wob, 0.12); A.kick(lean, 0.06); }
          A.step(bA, u.bAT, dt, 0.06, 0.26); // brakes past front, swings back (follow-through)
          if (Math.abs(bA.x - u.bAT) < 0.002 && Math.abs(bA.v) < 0.001 && u.bAT !== 0) { bA.x -= u.bAT; u.bAT = 0; }
        }
        u.wasSpinning = spinning;
        spinAdd = bA.x;
        A.step(lift, Math.min(1, Math.abs(spd.x) * 1.4), dt, 0.06, 0.22); // maces swing out, lagging speed
        A.step(wob, 0, dt, 0.05, 0.05);
        P.rotor.position.y = 1.23 + lift.x * 0.45;
        P.rotor.scale.set(1 + lift.x * 0.35, 1, 1 + lift.x * 0.35);
        P.rotor.rotation.z = lift.x * 0.1 * Math.sin(frame / 5) + wob.x * Math.sin(frame / 4);
        P.rotor.rotation.x = wob.x * Math.cos(frame / 4);
        if (!spinning && tf < u.after + 40) pose.lean = 0.05 * Math.sin(tf / 5) * Math.max(0, 1 - (tf - u.after * 0.5) / 50); // dizzy sway
        break;
      }
      case 'spiker': {
        // crane arm hoists the spiked portcullis high, slams it down into the ground in
        // front, holds it buried, tugs it free and hauls it back up
        var ar = sp(u, 'arm'), hg = sp(u, 'hinge'), gd = sp(u, 'gdrop'), gs = sp(u, 'gsq');
        var aT = 0.04 * Math.sin((frame + sd) / 40), ak = 0.05, ac = 0.35, dT = 0, stuck = false;
        if (st === 'startup') {
          aT = 0.85 * we; ak = 0.14; ac = 0.55;
          pose.lean = 0.15 * we; pose.sq = -0.1 * we; pose.eye = 1.45;
        } else if (tf < 18) {
          aT = -0.55; ak = 0.75; ac = 0.6; dT = -0.45; stuck = tf > 3;
          pose.lean = tf < 4 ? -0.22 : -0.12; pose.sq = tf < 4 ? 0.1 : -0.06; pose.mouth = tf < 8 ? 1 : 0; pose.eye = 0.5;
          pose.k = 0.4; pose.c = 0.45;
        } else if (tf < 24) {
          aT = -0.3; ak = 0.4; ac = 0.5; pose.lean = 0.1; pose.sq = 0.05; // yank it free
        }
        A.step(ar, aT, dt, ak, ac);
        A.step(gd, dT, dt, 0.5, 0.6);
        if (u.wasStuck === false && stuck) { A.kick(gs, -0.35); puff(u, P, 1.6, 1.2); }
        u.wasStuck = stuck;
        A.step(gs, 0, dt, 0.3, 0.3);
        // the gate hangs plumb from its hinge and swings behind the arm (follow-through);
        // while buried it is pinned straight
        if (stuck) { hg.x = -ar.x; hg.v = 0; } else A.step(hg, -ar.x, dt, 0.12, 0.14);
        P.arm.rotation.z = ar.x; P.hinge.rotation.z = hg.x;
        var fall = Math.min(0.3, Math.abs(ar.v) * 0.5);
        P.spike.position.y = -0.62 + gd.x;
        P.spike.scale.set(1 - gs.x * 0.5, 1 + fall + gs.x, 1 - gs.x * 0.3);
        break;
      }
      case 'grabber': {
        // claw shoots out and snaps shut, reels the enemy in (pummelling if upgraded),
        // then the whole tower spins a full turn and flings it
        var reach = sp(u, 'reach'), pinch = sp(u, 'pinch', 0.2), shake = 0;
        var rT = 0, rk = 0.08, rc = 0.45, pT = 0.2;
        if (struck || (entered && st === 'startup')) { if (Math.abs(tw.x) > 3) tw.x -= TAU * Math.round(tw.x / TAU); }
        if (st === 'startup') { rT = -0.3; pT = 0.55; pose.lean = 0.08 * we; pose.sq = -0.1 * we; pose.eye = 1.4; }
        else if (tf < 7) { rT = 1.25; rk = 0.5; rc = 0.5; pT = tf < 3 ? 0.55 : 0.04; pose.lean = -0.12; pose.sq = 0.06; }
        else if (tf < 18) {
          rT = 0.15; rk = 0.18; pT = 0.04; pose.lean = 0.06; pose.sq = -0.05;
          if (sx.pummel) { shake = Math.sin(tf * 2.4) * 0.08; pose.mouth = 0.6; }
        } else if (tf < 21) { rT = 0.15; pT = 0.04; pose.twist = -0.4; pose.sq = -0.1; }      // anticipation for the throw
        else if (tf < u.after + 10) {
          rT = 0.4; rk = 0.2; pT = tf < 26 ? 0.04 : 0.6; pose.twist = TAU; pose.k = 0.2; pose.c = 0.38; // spin and release
          pose.lean = -0.08; pose.sq = 0.06; pose.mouth = tf < 30 ? 1 : 0;
        }
        if (tf >= 21 && tf < u.after + 10) { pose.twist = TAU; }
        A.step(reach, rT, dt, rk, rc);
        A.step(pinch, pT, dt, 0.4, 0.5);
        P.armG.position.set(1.2 + reach.x * 0.55, P.armG.userData.y0 || (P.armG.userData.y0 = P.armG.position.y), 0);
        P.armG.position.y = P.armG.userData.y0 + shake;
        P.armG.scale.x = 1 + Math.max(0, reach.x) * 0.45;
        P.claws.forEach(function (c, k) {
          var cl = sp(u, 'claw' + k); A.step(cl, reach.x, dt, 0.32, 0.5); // claws trail the arm tip a touch
          c.position.x = 2.0 + cl.x * 0.87; c.position.y = P.armG.position.y + shake * 0.5;
          c.position.z = (k ? 1 : -1) * pinch.x;
          c.rotation.y = (k ? -1 : 1) * (pinch.x - 0.2) * 1.2;
        });
        break;
      }
      case 'zapper': {
        // the storm crystal rises and spins up, the cannon tips up and its coil glows; a bolt
        // jumps from crystal to coil, the cannon fires and the whole tower recoils backwards
        var orb = sp(u, 'orb', 1), rec = sp(u, 'recoil', 0.9), ob = sp(u, 'orbY', 4.28), tip = sp(u, 'tip');
        if (struck) { A.kick(orb, -0.3); A.kick(rec, -0.45); A.kick(lean, 0.09); A.kick(ob, -0.25); }
        A.step(orb, st === 'startup' ? 1 + 0.45 * we : 1 + 0.1 * Math.sin(frame / 8), dt, st === 'startup' ? 0.12 : 0.2, 0.3);
        A.step(rec, 0.9, dt, 0.16, 0.3);
        A.step(ob, 4.28 + 0.14 * Math.sin(frame / 18) + 0.4 * we, dt, 0.1, 0.3);
        A.step(tip, 0.2 * we, dt, 0.2, 0.5);
        P.orb.scale.set(orb.x, orb.x * (1 + orb.v * 2), orb.x);
        P.orb.rotation.y += (0.05 + 0.5 * we + Math.abs(orb.v)) * dt;
        P.orb.position.y = ob.x;
        P.barrel.position.x = rec.x;
        P.barrel.rotation.z = -Math.PI / 2 + tip.x;
        P.barrel.scale.y = 1 + (0.9 - rec.x) * -0.6;
        var glow = st === 'startup' ? we : Math.max(0, 1 - tf / 10);
        P.coil.material.color.copy(P.coilColor).lerp(P.orb.material.color, glow);
        P.coil.scale.setScalar(1 + glow * 0.35);
        var fl2 = tf < 6 ? 1 - tf / 6 : 0;
        P.flash.visible = fl2 > 0; P.flash.scale.set(0.6 + fl2 * 1.2, (0.6 + fl2 * 1.2) * 1.5, 0.6 + fl2 * 1.2);
        var boltOn = tf < 8 || (st === 'startup' && wind > 0.6 && (frame % 3) === 0);
        var bx0 = 0, by0 = ob.x - 0.3, bx1 = rec.x + 0.45 * Math.cos(tip.x), by1 = 2.08 + 0.45 * Math.sin(tip.x); // crystal -> coil
        var px = bx0, py = by0, pz = 0;
        P.bolt.forEach(function (b, k) {
          b.visible = boltOn;
          if (!boltOn) return;
          var q = (k + 1) / P.bolt.length, j = k === P.bolt.length - 1 ? 0 : 0.22;
          var nx = lerp(bx0, bx1, q) + (Math.random() - 0.5) * j, ny = lerp(by0, by1, q) + (Math.random() - 0.5) * j * 0.6, nz = (Math.random() - 0.5) * j;
          span(b, u.V, px, py, pz, nx, ny, nz); px = nx; py = ny; pz = nz;
        });
        if (st === 'startup') { pose.lean = -0.06 * we; pose.sq = -0.1 * we; pose.eye = 1.45; }
        else if (tf < 8) { pose.lean = 0.16; pose.sq = -0.08; pose.mouth = 0.8; pose.eye = 0.5; pose.k = 0.3; pose.c = 0.35; }
        break;
      }
      case 'gale': {
        // the windmill breathes in (stretches tall, sails slow), then blows a gust: sails
        // whirl, it squashes forward with its mouth open and streaks race down the cone
        var period = 110, ph = (frame + sd) % period;
        var bs = sp(u, 'blade', 0.3);
        if (ph < 36) {
          var ie = E.inOutCubic(ph / 36);
          A.step(bs, 0.3 - 0.22 * ie, dt, 0.05, 0.4);
          pose.sq = 0.09 * ie; pose.lean = 0.07 * ie; pose.eye = 1.2;
        } else if (ph < 50) {
          if (ph - dt < 36) A.kick(bs, 0.35);
          A.step(bs, 0.75, dt, 0.08, 0.3);
          pose.sq = -0.1; pose.lean = -0.1; pose.mouth = 1; pose.k = 0.3; pose.c = 0.4;
        } else A.step(bs, 0.3, dt, 0.03, 0.3);
        P.blades.rotation.x += bs.x * dt;
        var gust = ph >= 36 ? Math.max(0, 1 - (ph - 36) / 40) : 0;
        P.cone.material.opacity = 0.1 + 0.04 * Math.sin(frame / 8) + gust * 0.18;
        P.streaks.forEach(function (s, k) {
          var p = (ph - 36 - k * 3) / 34;
          s.visible = p > 0 && p < 1;
          if (!s.visible) return;
          var ep = E.outCubic(p), r = 1.2 + ep * (s.userData.len - 1.2), a = s.userData.ang;
          s.position.set(Math.cos(a) * r, s.userData.h * (1 - ep * 0.6), Math.sin(a) * r);
          s.rotation.y = -a;
          s.scale.x = 0.6 + (1 - p) * 1.8 * (1 + bs.x); // stretched while fast, shrinks as it slows
          s.material.opacity = 0.75 * (1 - p);
        });
        break;
      }
      case 'trapper': {
        // lid flips open, the tower hops and spits a bear trap that arcs out and lands on
        // the enemy's spot; then the lid slams shut with a bounce
        var lo = sp(u, 'lid');
        var lT = 0.04 * Math.max(0, Math.sin((frame + sd) / 50)) * 2, lk = 0.08, lc = 0.35;
        if (struck) { A.kick(hop, 0.22); A.kick(sq, 0.16); }
        if (st === 'startup') { pose.sq = -0.14; pose.eye = 1.4; }
        else if (tf < 14) { lT = 1.75; lk = 0.5; lc = 0.42; pose.mouth = 1; }
        else if (tf < 30) {
          lT = 0; lk = 0.55; lc = 0.32;
          if (tf - dt < 14) { u.slamT = 0; }
        }
        A.step(lo, lT, dt, lk, lc);
        if (u.slamT !== undefined && lo.x < 0.05 && lo.v < 0 && tf < 34) { A.kick(sq, -0.12); u.slamT = undefined; }
        P.lid.rotation.z = Math.max(-0.05, lo.x);
        var traps = d.traps || [];
        while (P.traps.length < traps.length) {
          var tg = new THREE.Group();
          var pad = R.toonMesh(new THREE.CylinderGeometry(0.55, 0.62, 0.12, 12), 0x6d4a2b, 1.1); tg.add(pad);
          var ring = R.toonMesh(new THREE.TorusGeometry(0.45, 0.07, 6, 16), IRON, 0); ring.rotation.x = Math.PI / 2; ring.position.y = 0.1; tg.add(ring);
          for (var k = 0; k < 8; k++) {
            var a = k / 8 * TAU, tooth = R.toonMesh(new THREE.ConeGeometry(0.06, 0.2, 4), 0xeceff1, 0);
            tooth.position.set(Math.cos(a) * 0.42, 0.2, Math.sin(a) * 0.42); tg.add(tooth);
          }
          tg.userData.pad = pad; tg.userData.land = A.spring(0); tg.userData.snap = A.spring(1);
          P.trapGroup.add(tg); P.traps.push(tg);
        }
        var firstSync = !u.trapsSeen; u.trapsSeen = true;
        P.traps.forEach(function (m, k) {
          var tr = traps[k];
          m.visible = !!tr;
          if (!tr) return;
          var ex = (tr.x - t.x) * WS, ez = (tr.y - t.y) * WS;
          var fl = trapFlight && trapFlight.get(tr);
          if (!fl) { fl = { p: firstSync || !trapFlight ? 1 : 0, landed: firstSync }; if (trapFlight) trapFlight.set(tr, fl); }
          if (fl.p < 1) fl.p = Math.min(1, fl.p + dt / 20);
          var fe = E.inOutCubic(fl.p) * 0.4 + fl.p * 0.6; // mostly linear in x, eased a touch
          m.position.set(lerp(0, ex, fe), lerp(2.1, 0.1, fl.p) + 2.4 * Math.sin(Math.PI * fl.p), lerp(0, ez, fe));
          m.rotation.x = (1 - fl.p) * TAU * 1.5; // tumbles in the air
          if (fl.p >= 1 && !fl.landed) { fl.landed = true; A.kick(m.userData.land, -0.3); }
          var snare = d.stats && d.stats.trapType === 'snare';
          if (m.userData.pad.material && m.userData.pad.material.color) m.userData.pad.material.color.set(snare ? 0x3e6b3a : 0xffab40);
          var ld = A.step(m.userData.land, 0, dt, 0.3, 0.3); // lands with a squash and a bounce
          var snp = A.step(m.userData.snap, tr.cool > 0 ? 0.4 : 1, dt, tr.cool > 0 ? 0.6 : 0.08, 0.5);
          var sy = (1 + ld) * snp, sxz = (1 - ld * 0.6) * (1 + (1 - snp) * 0.3);
          var grow = 0.55 + 0.45 * fl.p;
          m.scale.set(sxz * grow, sy * grow, sxz * grow);
        });
        break;
      }
      case 'tether': {
        // twirls the grappling hook overhead like a lasso, flings it in an arc, it bites,
        // then the tower leans back and cranks the winch, hauling the enemy in with jerks
        var hx = sp(u, 'hx', 1.0), hy = sp(u, 'hy', P.hookY), hz = sp(u, 'hz');
        var ax = 0.35, ay = P.anchorY;
        var tx = 1.0, ty = P.hookY + 0.05 * Math.sin((frame + sd) / 25), tz = 0, hk = 0.2, hc = 0.5;
        if (struck) {
          var w = 0;
          if (t.target) w = Math.sqrt((t.target.x - t.x) * (t.target.x - t.x) + (t.target.y - t.y) * (t.target.y - t.y)) * WS;
          u.want = Math.max(2.5, Math.min(15, w || 6));
        }
        var want = u.want || 6;
        if (st === 'startup') {
          u.twirl = (u.twirl || 0) + (0.18 + 0.4 * wind) * dt;
          var rr = 0.55 + 0.35 * we;
          tx = 0.2 + rr * Math.cos(u.twirl); ty = P.anchorY + 0.55 + 0.2 * we; tz = rr * Math.sin(u.twirl);
          hk = 0.6; hc = 0.7;
          pose.lean = 0.06 * we; pose.twist = 0.12 * Math.sin(u.twirl); pose.sq = -0.06 * we; pose.eye = 1.4;
        } else if (tf < 9) {
          var fp = E.outCubic(tf / 9);
          tx = lerp(1.0, want, fp); ty = lerp(P.anchorY + 0.6, 0.6, fp) + 1.6 * Math.sin(Math.PI * fp); tz = 0;
          hx.x = tx; hy.x = ty; hz.x = lerp(hz.x, 0, 0.5); hx.v = hy.v = 0;
          pose.lean = -0.14; pose.sq = 0.08; pose.mouth = 1;
        } else if (tf < 15) {
          tx = want; ty = 0.6; hk = 0.6; hc = 0.6; pose.lean = -0.04;                       // it bites
        } else if (tf < 52) {
          var rp = E.inOutCubic(seg(tf, 15, 52));
          var jerk = Math.max(0, Math.sin((tf - 15) / 37 * Math.PI * 3));
          tx = lerp(want, 1.0, rp); ty = lerp(0.6, P.hookY, rp); hk = 0.5; hc = 0.6;
          pose.lean = 0.16 + 0.06 * jerk; pose.sq = -0.08 - 0.04 * jerk; pose.mouth = 0.5 * jerk; pose.eye = 0.6; // heave
        }
        if (!(st !== 'startup' && tf < 9)) { A.step(hx, tx, dt, hk, hc); A.step(hy, ty, dt, hk, hc); A.step(hz, tz, dt, hk, hc); }
        var ldx = hx.x - (u.lastHx === undefined ? hx.x : u.lastHx); u.lastHx = hx.x;
        P.hook.position.set(hx.x, hy.x, hz.x);
        var hr = sp(u, 'hookR'); A.step(hr, -hx.v * 1.2 + hy.v * 0.8, dt, 0.1, 0.2); // swings behind its motion
        P.hook.rotation.z = hr.x;
        P.hook.rotation.y = st === 'startup' ? -u.twirl : 0;
        P.chain.visible = true;
        span(P.chain, u.V, ax, ay, 0, hx.x - 0.25, hy.x, hz.x);
        P.reel.rotation.z += (ldx * 1.6 + (st === 'startup' ? 0.1 * dt : 0)); // winch turns with the chain
        break;
      }
      case 'coach': {
        // looks around its team; every few seconds (and on each Crowd Roar stack) it crouches,
        // hops and swings its bell hard, sending a cheer wave across the aura
        var roar = d.roar && d.roar.frames > 0 ? d.roar.stacks : 0;
        P.turret.rotation.y = 0.7 * Math.sin(frame / 90); // looks around (sine = ease in/out)
        var bl = sp(u, 'bell'), pen = sp(u, 'pen');
        if ((u.lastRoar || 0) < roar || u.pepAt === undefined || frame - u.pepAt > 220 + (sd % 40)) { u.pepAt = frame; u.pepRoar = roar; }
        u.lastRoar = roar;
        var pt = frame - u.pepAt;
        if (pt < 22) {
          var ce = E.inOutCubic(pt / 22);
          pose.sq = -0.16 * ce; pose.eye = 1.4; A.step(bl, -0.35 * ce, dt, 0.2, 0.5);           // crouch, bell pulled back
        } else {
          if (pt - dt < 22) { A.kick(hop, 0.28); A.kick(sq, 0.18); A.kick(bl, 0.5 + (u.pepRoar || 0) * 0.08); A.kick(pen, 0.4); }
          if (pt < 40) { pose.mouth = 1; pose.eye = 0.5; }
          A.step(bl, 0, dt, 0.05, 0.03); // pendulum with long follow-through
        }
        P.bell.rotation.x = bl.x;
        if (P.clapper) { var cp = sp(u, 'clap'); A.step(cp, bl.x, dt, 0.09, 0.1); var dd = cp.x - bl.x; P.clapper.position.set(0, -0.55 * Math.cos(dd), -0.55 * Math.sin(dd)); }
        A.step(pen, 0, dt, 0.06, 0.08);
        P.pennant.rotation.y = pen.x + 0.1 * Math.sin(frame / 11);
        var wp = (pt - 22) / 45;
        P.wave.visible = wp > 0 && wp < 1;
        if (P.wave.visible) { P.wave.scale.setScalar(0.1 + E.outCubic(wp) * 0.9); P.wave.material.opacity = 0.65 * (1 - wp); }
        P.aura.material.opacity = 0.18 + 0.08 * Math.sin(frame / 12) + roar * 0.08 + (P.wave.visible ? 0.15 * (1 - wp) : 0);
        break;
      }
    }

    // body springs
    A.step(lean, pose.lean, dt, pose.k, pose.c);
    A.step(tw, pose.twist, dt, pose.k, pose.c);
    A.step(sq, pose.sq, dt, 0.26, 0.32);
    A.step(hop, 0, dt, 0.16, 0.22);
    if (P.body) {
      P.body.rotation.z = lean.x;
      P.body.rotation.y = tw.x + spinAdd;
      P.body.position.y = Math.max(0, hop.x);
      A.squash(P.body, sq.x + Math.min(0, hop.x) * 0.6);
    }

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
    if (P.feet) P.feet.forEach(function (f) { f.scale.y = 1 - sq.x * 1.2; f.scale.x = 1 + Math.abs(sq.x) * 0.4; });

    // eyes: eased blink, flare on wind-up, squint with effort on the hit
    var blink = ((frame + sd) % 200) < 5;
    var eo = sp(u, 'eye', 1);
    A.step(eo, blink ? 0.08 : pose.eye, dt, 0.5, 0.8);
    for (var i = 0; i < u.eyes.length; i++) { u.eyes[i].scale.y = Math.max(0.05, eo.x); u.eyes[i].scale.z = pose.eye > 1 ? 1.25 : 1; }
    // mouth: a shout on the big moments, lagging a touch behind the body
    if (P.mouths) {
      var mo = sp(u, 'mouth'); A.step(mo, pose.mouth, dt, 0.3, 0.5);
      P.mouths.forEach(function (m) { m.scale.y = 1 + Math.max(0, mo.x) * 2.4; });
    }
    // dust puff
    if (P.dust) {
      if (u.dustT !== undefined) {
        u.dustT += dt;
        var dp = u.dustT / 22;
        P.dust.visible = dp < 1;
        P.dust.scale.setScalar((0.5 + E.outCubic(clamp01(dp)) * 1.8) * (u.dustSize || 1));
        P.dust.material.opacity = 0.7 * (1 - clamp01(dp));
        if (dp >= 1) u.dustT = undefined;
      } else P.dust.visible = false;
    }
  }

  KD.buildTowerMesh = build;
  KD.animateTower = animate;
  KD.towerModels = { build: build, animate: animate };
  if (typeof module !== 'undefined' && module.exports) module.exports = KD.towerModels;
})(typeof window !== 'undefined' ? window : globalThis);

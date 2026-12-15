/* Knockout Defense: the Keeper, a wizard (original design), and Pip.
 *
 *   KD.buildKeeperMesh(THREE, mk) -> THREE.Group, feet at y = 0, facing +Z, ~4.3 units tall
 *   KD.buildPipMesh(THREE, mk)    -> THREE.Group, a tiny floating watchtower, ~1.6 units
 * mk(geometry, color, outlineScale) must return a cel-shaded mesh (R.toonMesh in the
 * engine, mesh() in the overworld). Each group has userData.animate(timeSeconds, walking).
 */
(function (root) {
  'use strict';
  var KD = (root.KD = root.KD || {});
  var INK = 0x0b0b14;
  var ROBE = 0x4b3f9e, ROBE_D = 0x342b73, GOLD = 0xffd166, SKIN = 0xffd8b0, SCARF = 0xef476f,
    WOOD = 0x8a5a33, CRYSTAL = 0x00f5d4;

  function glowMesh(THREE, geo, color) {
    var g = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: color }));
    var o = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: INK, side: THREE.BackSide }));
    o.scale.setScalar(1.15); g.add(o);
    return g;
  }

  KD.buildKeeperMesh = function (THREE, mk) {
    var g = new THREE.Group();
    var body = new THREE.Group(); g.add(body);

    // robe: flared cone with a gold hem, a belt and a red scarf
    var robe = mk(new THREE.CylinderGeometry(0.55, 1.1, 2.0, 16), ROBE, 1.07); robe.position.y = 1.0; body.add(robe);
    var hem = mk(new THREE.CylinderGeometry(1.12, 1.14, 0.18, 16), GOLD, 0); hem.position.y = 0.12; body.add(hem);
    var belt = mk(new THREE.CylinderGeometry(0.78, 0.8, 0.16, 16), ROBE_D, 0); belt.position.y = 1.25; body.add(belt);
    var buckle = mk(new THREE.BoxGeometry(0.22, 0.2, 0.08), GOLD, 0); buckle.position.set(0, 1.25, 0.8); body.add(buckle);
    var scarf = mk(new THREE.TorusGeometry(0.6, 0.2, 6, 14), SCARF, 1.1); scarf.rotation.x = Math.PI / 2; scarf.position.y = 1.98; body.add(scarf);
    var tail = mk(new THREE.BoxGeometry(0.28, 0.7, 0.1), SCARF, 1.12); tail.position.set(-0.35, 1.6, -0.62); tail.rotation.z = 0.25; body.add(tail);
    // sleeves and hands
    var sleeveR = mk(new THREE.CylinderGeometry(0.2, 0.32, 0.8, 10), ROBE, 1.1); sleeveR.position.set(0.72, 1.55, 0.2); sleeveR.rotation.z = 0.9; body.add(sleeveR);
    var sleeveL = mk(new THREE.CylinderGeometry(0.2, 0.32, 0.8, 10), ROBE, 1.1); sleeveL.position.set(-0.68, 1.4, 0.15); sleeveL.rotation.z = -0.35; body.add(sleeveL);
    var handR = mk(new THREE.SphereGeometry(0.17, 10, 8), SKIN, 1.12); handR.position.set(1.08, 1.75, 0.25); body.add(handR);
    var handL = mk(new THREE.SphereGeometry(0.17, 10, 8), SKIN, 1.12); handL.position.set(-0.82, 1.02, 0.2); body.add(handL);

    // head, eyes, rosy cheeks
    var head = mk(new THREE.SphereGeometry(0.62, 16, 12), SKIN, 1.08); head.position.y = 2.55; body.add(head);
    var eyeM = new THREE.MeshBasicMaterial({ color: INK });
    var eyes = [-0.22, 0.22].map(function (dx) {
      var e = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), eyeM); e.position.set(dx, 2.55, 0.57); e.scale.y = 1.4; body.add(e); return e;
    });
    var cheekM = new THREE.MeshBasicMaterial({ color: 0xffa3a3 });
    [-0.36, 0.36].forEach(function (dx) { var c = new THREE.Mesh(new THREE.CircleGeometry(0.09, 10), cheekM); c.position.set(dx, 2.4, 0.555); c.rotation.y = dx * 0.9; body.add(c); });
    // hair tufts under the brim
    [-1, 1].forEach(function (s) { var h = mk(new THREE.SphereGeometry(0.22, 8, 6), 0x5b3a29, 0); h.position.set(s * 0.5, 2.72, 0.2); body.add(h); });

    // pointed hat: wide brim, gold band, crooked two-part cone with a star charm
    var hat = new THREE.Group(); hat.position.y = 2.88; body.add(hat);
    var brim = mk(new THREE.CylinderGeometry(1.15, 1.2, 0.12, 20), ROBE, 1.05); hat.add(brim);
    var cone1 = mk(new THREE.CylinderGeometry(0.36, 0.68, 0.95, 16), ROBE, 1.06); cone1.position.y = 0.52; hat.add(cone1);
    var band = mk(new THREE.CylinderGeometry(0.66, 0.69, 0.16, 16), GOLD, 0); band.position.y = 0.16; hat.add(band);
    var tipG = new THREE.Group(); tipG.position.y = 0.98; tipG.rotation.x = -0.45; hat.add(tipG);
    var cone2 = mk(new THREE.ConeGeometry(0.36, 1.0, 16), ROBE, 1.06); cone2.position.y = 0.45; tipG.add(cone2);
    var star = glowMesh(THREE, new THREE.OctahedronGeometry(0.15), GOLD); star.position.y = 1.0; tipG.add(star);

    // staff with a floating crystal (same crystal the Keeper guards in each arena)
    var staff = new THREE.Group(); staff.position.set(1.1, 0, 0.3); g.add(staff);
    var pole = mk(new THREE.CylinderGeometry(0.07, 0.09, 3.4, 8), WOOD, 1.2); pole.position.y = 1.7; staff.add(pole);
    var fork = mk(new THREE.TorusGeometry(0.22, 0.05, 6, 12, Math.PI), WOOD, 1.2); fork.position.y = 3.45; staff.add(fork);
    var gem = glowMesh(THREE, new THREE.OctahedronGeometry(0.24), CRYSTAL); gem.position.y = 3.6; staff.add(gem);

    var shadowless = { body: body, eyes: eyes, gem: gem, star: star, tipG: tipG, staff: staff, tail: tail };
    g.userData.parts = shadowless;
    g.userData.animate = function (t, walking) {
      body.rotation.z = walking ? 0.08 * Math.sin(t * 12) : 0.03 * Math.sin(t * 1.6);
      tipG.rotation.z = 0.12 * Math.sin(t * 2.2);
      tail.rotation.x = walking ? 0.5 + 0.2 * Math.sin(t * 14) : 0.15 * Math.sin(t * 2);
      gem.position.y = 3.6 + 0.12 * Math.sin(t * 3);
      gem.rotation.y = t * 2;
      gem.scale.setScalar(1 + 0.12 * Math.sin(t * 5));
      star.rotation.y = -t * 1.5;
      staff.rotation.z = walking ? 0.12 * Math.sin(t * 12) : 0;
      var blink = (t % 3.4) < 0.12;
      eyes[0].scale.y = eyes[1].scale.y = blink ? 0.2 : 1.4;
    };
    return g;
  };

  // Pip: a tiny Jabber watchtower the Keeper woke up first. Faces +Z.
  KD.buildPipMesh = function (THREE, mk) {
    var g = new THREE.Group();
    var shaft = mk(new THREE.CylinderGeometry(0.36, 0.42, 0.7, 12), 0xc9c1b1, 1.1); g.add(shaft);
    for (var i = 0; i < 6; i++) {
      var a = (i + 0.5) / 6 * Math.PI * 2;
      var mer = mk(new THREE.BoxGeometry(0.16, 0.18, 0.14), 0xc9c1b1, 1.15); mer.position.set(Math.cos(a) * 0.36, 0.44, Math.sin(a) * 0.36); mer.rotation.y = -a; g.add(mer);
    }
    var flag = mk(new THREE.BoxGeometry(0.03, 0.18, 0.3), 0x54a0ff, 0); flag.position.set(0, 0.75, 0.15); g.add(flag);
    var pole = mk(new THREE.CylinderGeometry(0.02, 0.02, 0.5, 4), 0x6d4a2b, 0); pole.position.y = 0.6; g.add(pole);
    var eyeM = new THREE.MeshBasicMaterial({ color: 0xa8dcff });
    [-0.12, 0.12].forEach(function (dx) { var e = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.14, 0.04), eyeM); e.position.set(dx, 0.08, 0.4); g.add(e); });
    var fists = [-1, 1].map(function (s) { var f = mk(new THREE.BoxGeometry(0.18, 0.16, 0.18), 0x5d6674, 1.12); f.position.set(s * 0.55, -0.05, 0.12); g.add(f); return f; });
    g.userData.animate = function (t) { fists[0].position.z = 0.12 + 0.12 * Math.sin(t * 6); fists[1].position.z = 0.12 - 0.12 * Math.sin(t * 6); flag.rotation.y = 0.3 * Math.sin(t * 5); };
    return g;
  };
})(typeof window !== 'undefined' ? window : globalThis);

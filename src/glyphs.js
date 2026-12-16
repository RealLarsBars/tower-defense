/* Knockout Defense: hand-inked UI glyphs (KD.Glyph).
 *
 * Small inline SVGs drawn in the same ink style as the cel-shaded models (dark
 * ink outline, flat fill), used instead of emoji and unicode symbols so menus
 * look like part of the game and render the same on every computer.
 *
 *   KD.Glyph('lock')            -> '<svg class="kdg kdg-lock" ...>'
 *   KD.Glyph('star', 'extra')   -> adds a class
 *   KD.Glyph.stars(n, max)      -> row of filled and empty stars
 *
 * Fills use CSS variables so a skin can recolor them:
 *   --kdg-ink (outline), --kdg-fill (main), --kdg-fill2 (detail).
 */
(function (root) {
  'use strict';
  var KD = (root.KD = root.KD || {});

  function starPts(cx, cy, r1, r2) {
    var p = [];
    for (var i = 0; i < 10; i++) {
      var r = i % 2 ? r2 : r1, a = -Math.PI / 2 + i * Math.PI / 5;
      p.push((cx + Math.cos(a) * r).toFixed(2) + ',' + (cy + Math.sin(a) * r).toFixed(2));
    }
    return p.join(' ');
  }

  // 24x24 viewBox; class i = ink outline only, f = main fill, d = detail fill
  var G = {
    lock: '<path class="i" d="M8 11V8a4 4 0 0 1 8 0v3"/><rect class="f" x="4.5" y="10.5" width="15" height="11" rx="2.5"/><path class="d" d="M12 14.2a1.6 1.6 0 0 1 .9 2.9l.4 2.4h-2.6l.4-2.4a1.6 1.6 0 0 1 .9-2.9z"/>',
    gear: '<path class="f" d="M10.4 2h3.2l.5 2.6 1.9.8 2.2-1.5 2.3 2.3-1.5 2.2.8 1.9 2.6.5v3.2l-2.6.5-.8 1.9 1.5 2.2-2.3 2.3-2.2-1.5-1.9.8-.5 2.6h-3.2l-.5-2.6-1.9-.8-2.2 1.5-2.3-2.3 1.5-2.2-.8-1.9-2.6-.5v-3.2l2.6-.5.8-1.9-1.5-2.2 2.3-2.3 2.2 1.5 1.9-.8z"/><circle class="d" cx="12" cy="12" r="3.4"/>',
    star: '<polygon class="f" points="' + starPts(12, 12.6, 10.5, 4.6) + '"/>',
    starOff: '<polygon class="o" points="' + starPts(12, 12.6, 10.5, 4.6) + '"/>',
    check: '<path class="i w" d="M4.5 12.5l5 5 10-11"/>',
    coin: '<ellipse class="d" cx="12" cy="13.2" rx="9" ry="8.6"/><ellipse class="f" cx="12" cy="11.6" rx="9" ry="8.6"/><path class="i" d="M12 6.8l3.2 4.8-3.2 4.8-3.2-4.8z"/>',
    flame: '<path class="f" d="M12 2.5c1.2 3.6 6.5 6.2 6.5 11.7A6.5 6.5 0 0 1 12 21a6.5 6.5 0 0 1-6.5-6.8c0-3 1.6-4.6 2.8-6 .3 2 1.2 3 2.2 3.3-.5-3.3.3-6.4 1.5-9z"/><path class="d" d="M12 12c.8 1.6 3 2.8 3 5.1a3 3 0 0 1-6 0c0-1.3.6-2.3 1.4-3 .1.8.6 1.3 1 1.4-.2-1.3 0-2.5.6-3.5z"/>',
    flameOut: '<path class="o" d="M12 4.5c1.2 3.2 5.8 5.6 5.8 10.4A5.8 5.8 0 0 1 12 21a5.8 5.8 0 0 1-5.8-6.1c0-2.7 1.4-4.1 2.5-5.3.3 1.8 1.1 2.7 2 3-.5-2.9.2-5.7 1.3-8.1z"/>',
    seal: '<path class="f" d="M12 1.8l2.2 1.6 2.7-.3 1.1 2.5 2.5 1.1-.3 2.7 1.6 2.2-1.6 2.2.3 2.7-2.5 1.1-1.1 2.5-2.7-.3L12 22.2l-2.2-1.6-2.7.3-1.1-2.5-2.5-1.1.3-2.7L2.2 12l1.6-2.2-.3-2.7 2.5-1.1 1.1-2.5 2.7.3z"/><circle class="i" cx="12" cy="12" r="5.6"/>',
    rune: '<path class="f" d="M12 2l8 5v10l-8 5-8-5V7z"/><path class="i w" d="M12 6.5v11M8.5 9l7 6M15.5 9l-7 6"/>',
    skull: '<path class="f" d="M12 3a8 8 0 0 0-8 8c0 2.6 1.2 4.4 3 5.5V20h10v-3.5c1.8-1.1 3-2.9 3-5.5a8 8 0 0 0-8-8z"/><circle class="d" cx="8.8" cy="11.5" r="2"/><circle class="d" cx="15.2" cy="11.5" r="2"/><path class="i" d="M10.5 20v-2.5M13.5 20v-2.5"/>',
    pause: '<rect class="f" x="5.5" y="4" width="4.5" height="16" rx="1.2"/><rect class="f" x="14" y="4" width="4.5" height="16" rx="1.2"/>',
    back: '<path class="f" d="M10.5 4L2.5 12l8 8v-4.6h5.2c3 0 5.3 1.2 5.8 4.6.6-6-2-9.6-5.8-9.6h-5.2z"/>',
    scroll: '<path class="f" d="M6 4h11.5a2.5 2.5 0 0 1 0 5H17v9.5a2.5 2.5 0 0 1-2.5 2.5H5a2.5 2.5 0 0 1 0-5h1z"/><path class="i" d="M9 9h5M9 12h5M9 15h3"/>',
    // boons, sound and quick break (PR 13)
    fist: '<path class="f" d="M6 10.5V7.2a1.7 1.7 0 0 1 3.4 0V6a1.7 1.7 0 0 1 3.4 0v.4a1.7 1.7 0 0 1 3.4 0v1a1.7 1.7 0 0 1 3.4.2V14c0 4-2.8 7-7 7h-.8C8.4 21 5 18.4 5 14.6V12a1.5 1.5 0 0 1 1-1.5z"/><path class="i" d="M9.4 7.2v3.6M12.8 6.4v4.2M16.2 7.4v3.4M6 10.5c1.5 0 3.5.4 4.2 2.4"/>',
    hourglass: '<path class="d" d="M6 3h12M6 21h12"/><path class="f" d="M7 3.5h10c0 4.6-3.4 6-3.4 8.5S17 15.9 17 20.5H7c0-4.6 3.4-6 3.4-8.5S7 8.1 7 3.5z"/><path class="d" d="M9.2 19h5.6c-.6-1.8-1.6-2.6-2.8-3-1.2.4-2.2 1.2-2.8 3z"/><path class="i w" d="M5 3h14M5 21h14"/>',
    eye: '<path class="f" d="M1.8 12S5.6 5.5 12 5.5 22.2 12 22.2 12 18.4 18.5 12 18.5 1.8 12 1.8 12z"/><circle class="d" cx="12" cy="12" r="3.8"/><circle class="i" cx="12" cy="12" r="1.2"/>',
    bag: '<path class="f" d="M8.5 7.2L7 3.5h10l-1.5 3.7C19 9 21 12.6 21 16c0 3.2-2.6 5-9 5s-9-1.8-9-5c0-3.4 2-7 5.5-8.8z"/><path class="i" d="M8.5 7.2h7M12 10.5v7M14.2 11.8c-.6-.8-3.8-1-3.8.8s3.8 1 3.8 2.8-3.4 1.8-4.2.6"/>',
    lantern: '<path class="i w" d="M9 4.5a3 3 0 0 1 6 0"/><rect class="d" x="7" y="5.5" width="10" height="2.5" rx=".8"/><path class="f" d="M7.8 8h8.4l1 10.5H6.8z"/><path class="d" d="M12 10c.9 1.6 2.4 2.6 2.4 4.4a2.4 2.4 0 0 1-4.8 0c0-1.1.5-1.8 1.1-2.4.1.6.4 1 .8 1.1-.2-1 0-2 .5-3.1z"/><rect class="d" x="6" y="18.5" width="12" height="2.5" rx=".8"/>',
    feather: '<path class="f" d="M20 3.5C11 4 5.5 9.5 5 18.5l2.5-1C9 12.5 12.5 9 16.5 7.5c-3.5 2.6-6 6-7.4 10 6.2-.8 10.6-6.5 10.9-14z"/><path class="i" d="M3.5 21l6-8"/>',
    anvil: '<path class="f" d="M3 6.5h13.5c0 2.6 2.2 4 4.5 4v1.8c-3.2 0-5.4 1-6.3 3.2H8.3c-.4-2.6-2.4-3.9-5.3-4.4z"/><path class="d" d="M8 15.5h7l1.6 5H6.4z"/>',
    bolt: '<path class="f" d="M13.5 2L4.5 13.5h6.2L9.5 22l9-12h-6.3z"/>',
    target: '<circle class="f" cx="12" cy="12" r="9.5"/><circle class="d" cx="12" cy="12" r="5.8"/><circle class="f" cx="12" cy="12" r="2.2"/>',
    cliff: '<path class="f" d="M2.5 10.5h11l1.2 2.2-.6 2.6 1 3.2-1.2 3H2.5z"/><path class="i w" d="M15 7.5c2 .2 3.6-1 4.4-2.6M17 11.5l4.5-1.5"/><circle class="d" cx="19.8" cy="7.2" r="1.6"/>',
    shardBreak: '<path class="f" d="M12 2.5l7.5 4v7c0 4-3.4 6.8-7.5 8-4.1-1.2-7.5-4-7.5-8v-7z"/><path class="i w" d="M12 4.5l-1.8 5.5 3.6 2.5-2.4 6.8"/>',
    scales: '<path class="i w" d="M12 3.5v16M5 6.5h14M8.5 20.5h7"/><path class="f" d="M2.5 13.5L5 7l2.5 6.5a2.5 2 0 0 1-5 0zM16.5 13.5L19 7l2.5 6.5a2.5 2 0 0 1-5 0z"/>',
    sprout: '<path class="i w" d="M12 21v-8.5"/><path class="f" d="M12 13C8 13.2 4.8 11 4.5 6.5 9 6.2 11.8 8.6 12 13zM12 11c.4-4.2 3.2-6.8 7.5-6.8-.2 4.4-3.2 7-7.5 6.8z"/><circle class="d" cx="12" cy="20.5" r="1.4"/>',
    flame2: '<path class="f" d="M12 2.5c1.2 3.6 6.5 6.2 6.5 11.7A6.5 6.5 0 0 1 12 21a6.5 6.5 0 0 1-6.5-6.8c0-3 1.6-4.6 2.8-6 .3 2 1.2 3 2.2 3.3-.5-3.3.3-6.4 1.5-9z"/><path class="d" d="M12 12c.8 1.6 3 2.8 3 5.1a3 3 0 0 1-6 0c0-1.3.6-2.3 1.4-3 .1.8.6 1.3 1 1.4-.2-1.3 0-2.5.6-3.5z"/>',
    speaker: '<path class="f" d="M3.5 9h4l5-4.5v15l-5-4.5h-4z"/><path class="i w" d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/>',
    speakerOff: '<path class="f" d="M3.5 9h4l5-4.5v15l-5-4.5h-4z"/><path class="i w" d="M15.5 9.5l5 5M20.5 9.5l-5 5"/>',
    cup: '<path class="f" d="M4.5 8.5h12v5.5a6 6 0 0 1-12 0z"/><path class="i w" d="M16.5 10h1.8a2.6 2.6 0 0 1 0 5.2h-2.2M3.5 21h14"/><path class="i" d="M8.5 2.5c-1 1.4 1 2.2 0 3.8M12.5 2.5c-1 1.4 1 2.2 0 3.8"/>',
  };

  function glyph(name, cls) {
    return '<svg class="kdg kdg-' + name + (cls ? ' ' + cls : '') + '" viewBox="0 0 24 24" aria-hidden="true">' + (G[name] || G.rune) + '</svg>';
  }
  glyph.stars = function (n, max) {
    var s = '';
    for (var i = 0; i < (max || 3); i++) s += glyph(i < n ? 'star' : 'starOff');
    return '<span class="kdg-stars">' + s + '</span>';
  };
  glyph.has = function (name) { return !!G[name]; };

  // Base look. Skins (menus.css) recolor through the variables.
  var CSS = '.kdg{display:inline-block;width:1em;height:1em;vertical-align:-.14em;overflow:visible;flex:none}' +
    '.kdg *{stroke:var(--kdg-ink,#0b0b14);stroke-width:1.6;stroke-linejoin:round;stroke-linecap:round}' +
    '.kdg .f{fill:var(--kdg-fill,#e8b64a)}.kdg .d{fill:var(--kdg-fill2,#9a6a1c)}.kdg .i{fill:none}.kdg .w{stroke-width:2.6}' +
    '.kdg .o{fill:var(--kdg-off,transparent);stroke-dasharray:none;opacity:.55}' +
    '.kdg-stars{display:inline-flex;gap:.08em;white-space:nowrap}';
  if (typeof document !== 'undefined' && document.head && !document.getElementById('kdg-css')) {
    var st = document.createElement('style'); st.id = 'kdg-css'; st.textContent = CSS;
    document.head.insertBefore(st, document.head.firstChild);
  }

  KD.Glyph = glyph;
})(typeof window !== 'undefined' ? window : globalThis);

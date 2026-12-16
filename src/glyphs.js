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

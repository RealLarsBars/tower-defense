/*
 * Knockout Defense: the Perks screen, drawn as a flashy three-branch skill tree.
 * Requires src/progress.js; src/hub.js calls Progress.renderPerkTree(el, ctx)
 * for its Perks tab when this file is loaded.
 *
 *   ctx = { rerender(), toast(msg) }
 *
 * Every perk has its own hand-made SVG icon (original art, drawn here).
 * Click a perk to buy its next rank.
 */
(function (global) {
  'use strict';
  var P = global.Progress;
  if (!P) return;

  // Branch palettes: two-stop gradients, loud on purpose.
  var BR = {
    power:  { c1: '#ff3d6e', c2: '#ff9f1c', icon: 'emPower' },
    hustle: { c1: '#ffd60a', c2: '#3ddc84', icon: 'emHustle' },
    grit:   { c1: '#00e5ff', c2: '#7c4dff', icon: 'emGrit' }
  };

  function star(cx, cy, n, r1, r2) {
    var pts = [];
    for (var i = 0; i < n * 2; i++) {
      var r = i % 2 ? r2 : r1, a = -Math.PI / 2 + i * Math.PI / n;
      pts.push((cx + Math.cos(a) * r).toFixed(1) + ',' + (cy + Math.sin(a) * r).toFixed(1));
    }
    return pts.join(' ');
  }

  // 24x24 icons. Classes: f = white fill, a = branch colour fill, g = gold fill, n = no fill.
  var ICONS = {
    // Power
    heavyHands: '<rect class="f" x="7" y="17" width="9" height="5" rx="1.2"/><rect class="f" x="5" y="5" width="14" height="13" rx="3.5"/>' +
      '<path class="n" d="M9.5 5.5v5M13 5.5v5M16.5 6v4.5"/><path class="a" d="M4 12h6.5a2.2 2.2 0 0 1 0 4.4H7.5"/><polygon class="g" points="' + star(20, 4, 4, 3.4, 1.2) + '"/>',
    quickDraw: '<rect class="a" x="10" y="1.5" width="4" height="3" rx=".8"/><circle class="f" cx="12" cy="13.5" r="8.5"/>' +
      '<path class="g" d="M13 7l-4.5 7h3.5l-1 5 4.5-7h-3.5z"/>',
    sharpEdge: '<path class="f" d="M5 19L18.5 3.5 21 3l-.5 2.5L5.5 19.5z"/><path class="a" d="M3 15.5l5.5 5.5M2.5 21.5l3-3"/>' +
      '<polygon class="g" points="' + star(17, 17, 4, 4, 1.4) + '"/>',
    sweetSpot: '<circle class="f" cx="12" cy="12" r="9"/><circle class="a" cx="12" cy="12" r="5.2"/>' +
      '<polygon class="g" points="' + star(12, 12, 5, 3.4, 1.5) + '"/><path class="n" d="M12 1v4M12 19v4M1 12h4M19 12h4"/>',
    freshMoves: '<path class="n" style="stroke-width:3.4" d="M19 9A7.5 7.5 0 0 0 5.2 8.5M5 15a7.5 7.5 0 0 0 13.8.5"/>' +
      '<path class="n" style="stroke:#fff;stroke-width:1.6" d="M19 9A7.5 7.5 0 0 0 5.2 8.5M5 15a7.5 7.5 0 0 0 13.8.5"/>' +
      '<path class="a" d="M20.5 3.5v6.5H14z"/><path class="a" d="M3.5 20.5V14H10z"/><circle class="g" cx="12" cy="12" r="2.4"/>',
    finisher: '<polygon class="a" points="' + star(12, 12, 10, 11.5, 6) + '"/><polygon class="g" points="' + star(12, 12, 10, 7.5, 4) + '"/>' +
      '<path class="f" d="M11 6.5h2.4l-.4 7.5h-1.6z"/><circle class="f" cx="12.2" cy="17" r="1.4"/>',
    // Hustle
    pocketChange: '<ellipse class="g" cx="12" cy="18.5" rx="7.5" ry="3"/><ellipse class="g" cx="12" cy="14" rx="7.5" ry="3"/>' +
      '<ellipse class="g" cx="12" cy="9.5" rx="7.5" ry="3"/><ellipse class="f" cx="12" cy="5" rx="7.5" ry="3"/><path class="n" d="M10 5h4"/>',
    prizeMoney: '<path class="a" d="M8.5 2.5h7l-2.2 4h-2.6z"/><path class="g" d="M12 6.5c-6.5 0-8.8 7-7.8 10.3C5 19.6 7.4 21.5 12 21.5s7-1.9 7.8-4.7C20.8 13.5 18.5 6.5 12 6.5z"/>' +
      '<polygon class="f" points="' + star(12, 14.5, 5, 4, 1.8) + '"/>',
    resale: '<path class="g" d="M2.5 12.5l9.5-9.5h8.5v8.5L11 21z"/><circle class="f" cx="16.5" cy="7.5" r="1.8"/>' +
      '<path class="n" style="stroke:#fff;stroke-width:2.2" d="M7.5 13.5l3 3M9 11l4.5 4.5"/>',
    interest: '<rect class="f" x="3" y="14" width="4" height="7" rx=".8"/><rect class="f" x="10" y="10" width="4" height="11" rx=".8"/>' +
      '<rect class="g" x="17" y="5" width="4" height="16" rx=".8"/><path class="n" style="stroke-width:2.6" d="M3 10l6-5 4 3 7-6"/><path class="a" d="M21.5 1.5l-.5 5-4.5-4.5z"/>',
    reroll: '<rect class="a" x="9" y="2" width="13" height="13" rx="3" transform="rotate(14 15.5 8.5)"/>' +
      '<rect class="f" x="2" y="9" width="13" height="13" rx="3"/><circle cx="5.5" cy="12.5" r="1.3"/><circle cx="8.5" cy="15.5" r="1.3"/><circle cx="11.5" cy="18.5" r="1.3"/>',
    extraPick: '<rect class="a" x="3" y="5" width="9" height="13" rx="1.6" transform="rotate(-24 7.5 18)"/>' +
      '<rect class="f" x="6.5" y="4" width="9" height="13" rx="1.6" transform="rotate(-8 11 17)"/>' +
      '<rect class="f" x="10" y="4" width="9" height="13" rx="1.6" transform="rotate(10 14.5 17)"/>' +
      '<rect class="g" x="12.5" y="5" width="9" height="13" rx="1.6" transform="rotate(26 17 18)"/><polygon class="f" points="' + star(18.6, 11.5, 4, 2.6, 1) + '"/>',
    // Grit
    longReach: '<circle class="n" style="stroke-dasharray:3 2" cx="12" cy="12" r="10"/><circle class="n" cx="12" cy="12" r="6.5"/>' +
      '<circle class="a" cx="12" cy="12" r="3"/><path class="n" style="stroke:#fff;stroke-width:2.2" d="M12 12l7-7"/><path class="g" d="M21.5 2.5l-1.2 5.2-4-4z"/>',
    molasses: '<path class="a" d="M2.5 4.5h19v4.5c0 2-2 2.2-2 4.4 0 1.6-2.4 1.6-2.4 0 0-1.6-1.2-2.6-2.2-2.6s-1 7.2-3.1 7.2S10 10.8 9 10.8s-1.1 2.4-2.4 2.4-1.8-1.2-1.8-3.1-2.3-1.6-2.3-3.7z"/>' +
      '<circle class="a" cx="11.8" cy="21" r="1.6"/><path class="n" style="stroke:#fff;stroke-width:1.6" d="M5 7h4"/>',
    shieldCrack: '<path class="f" d="M12 1.5l8.5 3.2v6.5c0 5.5-4 9.2-8.5 11.3-4.5-2.1-8.5-5.8-8.5-11.3V4.7z"/>' +
      '<path class="a" d="M12.5 4l-2.8 5.2 3.6 2.2-2.5 6.5 5-7.5-3.4-2z"/>',
    extraStock: '<path class="a" d="M12 21.5s-9-5.4-9-12a5 5 0 0 1 9-3 5 5 0 0 1 9 3c0 6.6-9 12-9 12z"/>' +
      '<path class="f" d="M10.6 7.5h2.8v3h3v2.8h-3v3h-2.8v-3h-3v-2.8h3z"/>',
    secondWind: '<path class="n" style="stroke-width:3.6" d="M2 8.5h11.5a3.2 3.2 0 1 0-3.2-3.2M2 13h15.5a3.2 3.2 0 1 1-3.2 3.2M2 17.5h7"/>' +
      '<path class="n" style="stroke:#fff;stroke-width:1.8" d="M2 8.5h11.5a3.2 3.2 0 1 0-3.2-3.2M2 13h15.5a3.2 3.2 0 1 1-3.2 3.2M2 17.5h7"/><circle class="a" cx="20" cy="6" r="2.2"/>',
    lastStand: '<path class="n" style="stroke-width:3" d="M6 22V2.5"/><path class="a" d="M6 3.5h13l-3.2 4.2 3.2 4.3H6z"/>' +
      '<path class="g" d="M14 22c-3.2 0-4.6-2.2-4.6-4.2 0-2.6 2.6-3.6 2.4-6.3 2.4 1.4 2.9 3.2 2.7 4.6.8-.4 1.3-1.3 1.3-2.3 1.6 1.4 2.8 2.9 2.8 4.4 0 2.4-1.8 3.8-4.6 3.8z"/>',
    // Towers (Collection)
    jabber: '<path class="n" style="stroke-width:2.2" d="M1.5 8h4M1 12h5M1.5 16h4"/><rect class="f" x="8" y="6" width="12" height="11" rx="3.2"/>' +
      '<path class="n" d="M11.5 6.5v4.5M14.5 6.5v4.5M17.5 7v4"/><path class="a" d="M7 12h5.5a2 2 0 0 1 0 4H9"/>',
    slugger: '<rect class="f" x="10.5" y="9" width="3" height="13" rx="1.2" transform="rotate(-35 12 15)"/>' +
      '<rect class="a" x="4" y="2.5" width="14" height="8" rx="2" transform="rotate(-35 11 6.5)"/><polygon class="g" points="' + star(19.5, 18, 5, 3.6, 1.5) + '"/>',
    spinner: '<path class="a" d="M12 12C12 6 15 2.5 19 3c-1 4-3.5 7-7 9z"/><path class="a" d="M12 12c6 0 9.5 3 9 7-4-1-7-3.5-9-7z"/>' +
      '<path class="a" d="M12 12c0 6-3 9.5-7 9 1-4 3.5-7 7-9z"/><path class="a" d="M12 12C6 12 2.5 9 3 5c4 1 7 3.5 9 7z"/><circle class="f" cx="12" cy="12" r="2.6"/>',
    zapper: '<circle class="f" cx="12" cy="12" r="10"/><path class="g" d="M13.5 3.5L7 13h4.5l-1.5 7.5L17 10.5h-4.5z"/>',
    grabber: '<rect class="f" x="9" y="2" width="6" height="7" rx="1.5"/><path class="a" d="M12 9L5 13l1.5 7 2.5-.5-1-5 4-2.5z"/>' +
      '<path class="a" d="M12 9l7 4-1.5 7-2.5-.5 1-5-4-2.5z"/><circle class="g" cx="12" cy="9.5" r="2"/>',
    spiker: '<rect class="f" x="9" y="1.5" width="6" height="9" rx="1.2"/><path class="a" d="M4 9h16l-8 12.5z"/><path class="n" style="stroke-width:2.2" d="M3 22.5h18"/>',
    gale: '<circle class="f" cx="9" cy="12" r="7.5"/><path class="a" d="M9 12c0-4 1.5-6 3.5-6.2.3 2.4-1.2 4.6-3.5 6.2zM9 12c4 0 6 1.5 6.2 3.5-2.4.3-4.6-1.2-6.2-3.5zM9 12c0 4-1.5 6-3.5 6.2-.3-2.4 1.2-4.6 3.5-6.2zM9 12c-4 0-6-1.5-6.2-3.5 2.4-.3 4.6 1.2 6.2 3.5z"/>' +
      '<path class="n" style="stroke-width:2.2" d="M18 7.5h4M19 12h4M18 16.5h4"/>',
    trapper: '<path class="f" d="M2 13a10 10 0 0 1 20 0z"/><path class="a" d="M3.5 13l2-3.5 2 3.5 2-4 2 4 2-4 2 4 2-3.5 2 3.5z"/><rect class="g" x="2" y="13" width="20" height="4" rx="1"/><path class="n" d="M12 17v4.5M8 21.5h8"/>',
    tether: '<path class="a" d="M17 3.5a4.5 4.5 0 0 1 0 9h-2v-2.6h2a1.9 1.9 0 0 0 0-3.8h-1V3.5z"/><path class="f" d="M16 9.9V20a2.5 2.5 0 0 1-5 0v-1.5h2.2V20a.3.3 0 0 0 .6 0V9.9z"/>' +
      '<ellipse class="n" style="stroke-width:2.2" cx="5" cy="8" rx="2.4" ry="3.4" transform="rotate(35 5 8)"/><ellipse class="n" style="stroke-width:2.2" cx="8.5" cy="4" rx="2.4" ry="3.4" transform="rotate(-55 8.5 4)"/>',
    coach: '<path class="f" d="M3 10.5h11.5a5.5 5.5 0 1 1-5.5 5.5H6.5A3.5 3.5 0 0 1 3 12.5z"/><circle class="a" cx="14.5" cy="16" r="2.4"/>' +
      '<path class="n" style="stroke-width:2.2" d="M15 6.5l2-3.5M18.5 8.5l3-2M19.5 12.5h3"/>',
    trophy: '<path class="g" d="M6 2.5h12v6a6 6 0 0 1-12 0z"/><path class="n" style="stroke-width:2.2" d="M6 4.5H2.5a4 4 0 0 0 4 5M18 4.5h3.5a4 4 0 0 1-4 5"/>' +
      '<rect class="g" x="10.5" y="14" width="3" height="4"/><rect class="a" x="6.5" y="18" width="11" height="4" rx="1"/><polygon class="f" points="' + star(12, 7.5, 5, 3, 1.3) + '"/>',
    medal: '<path class="a" d="M6 1.5h4l3 7h-4zM18 1.5h-4l-3 7h4z"/><circle class="g" cx="12" cy="15" r="7"/><polygon class="f" points="' + star(12, 15, 5, 4, 1.8) + '"/>',
    // Branch emblems
    emPower: '<polygon class="g" points="' + star(12, 12, 9, 11.5, 7.5) + '"/><rect class="f" x="7" y="6.5" width="10" height="9.5" rx="2.6"/>' +
      '<path class="n" d="M9.6 7v4M12.3 7v4M15 7.5v3.5"/><rect class="f" x="8.4" y="16" width="6.8" height="3.6" rx=".9"/>',
    emHustle: '<circle class="g" cx="12" cy="12" r="10.5"/><circle class="n" cx="12" cy="12" r="7.5"/><polygon class="f" points="' + star(12, 12, 5, 5, 2.2) + '"/>',
    emGrit: '<path class="a" d="M12 1.5l8.5 3.2v6.5c0 5.5-4 9.2-8.5 11.3-4.5-2.1-8.5-5.8-8.5-11.3V4.7z"/>' +
      '<path class="f" d="M12 5l5 1.9v4.4c0 3.4-2.4 5.7-5 7-2.6-1.3-5-3.6-5-7V6.9z"/>',
    gear: '<path class="g" d="M10.3 1.5h3.4l.6 2.9 2 .9 2.5-1.6 2.4 2.4-1.6 2.5.9 2 2.9.6v3.4l-2.9.6-.9 2 1.6 2.5-2.4 2.4-2.5-1.6-2 .9-.6 2.9h-3.4l-.6-2.9-2-.9-2.5 1.6-2.4-2.4 1.6-2.5-.9-2-2.9-.6v-3.4l2.9-.6.9-2-1.6-2.5 2.4-2.4 2.5 1.6 2-.9z"/><circle class="f" cx="12" cy="12" r="3.6"/>',
    lock: '<rect class="f" x="5" y="10.5" width="14" height="11" rx="2.2"/><path class="n" style="stroke-width:2.6" d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/><circle cx="12" cy="16" r="1.6"/>'
  };
  function icon(id, cls) {
    return '<svg class="kdp-ico ' + (cls || '') + '" viewBox="0 0 24 24">' + (ICONS[id] || ICONS.gear) + '</svg>';
  }

  var CSS = [
    '.kdh .kdh-body{background:#0b0b14;background-image:radial-gradient(circle at 15% 0%,#ff3d6e33,transparent 40%),radial-gradient(circle at 50% 0%,#ffd60a26,transparent 40%),radial-gradient(circle at 85% 0%,#00e5ff2e,transparent 40%),',
    'repeating-linear-gradient(-55deg,#ffffff05 0 18px,transparent 18px 36px);background-size:auto,auto,auto,200% 200%;animation:kdpBg 14s linear infinite;font-family:"Trebuchet MS",system-ui,sans-serif}',
    '@keyframes kdpBg{to{background-position:0 0,0 0,0 0,-102px 0}}',
    '.kdp-ico{display:block;overflow:visible}.kdp-ico *{stroke:#0b0b14;stroke-width:1.5;stroke-linejoin:round;stroke-linecap:round}',
    '.kdp-ico .f{fill:#fff}.kdp-ico .a{fill:var(--c1)}.kdp-ico .g{fill:#ffd60a}.kdp-ico .n{fill:none}.kdp-ico circle:not([class]){fill:#0b0b14}',
    '.kdp-head{display:flex;align-items:center;gap:18px;margin:0 4px 18px}',
    '.kdp-title{font-size:56px;font-weight:900;font-style:italic;line-height:.9;color:#fff;letter-spacing:2px;transform:skew(-8deg);',
    'text-shadow:4px 4px 0 #ff3d6e,8px 8px 0 #0b0b14;margin-right:6px}',
    '.kdp-sub{color:#cfd3e6;font-size:14px;max-width:340px;margin-right:auto;line-height:1.35}',
    '.kdp-sub b{color:#ffd60a}',
    '.kdp-bank{display:flex;align-items:center;gap:10px;background:#1b1b2e;border:3px solid #0b0b14;box-shadow:5px 5px 0 #0b0b14;border-radius:16px;padding:6px 18px 6px 10px}',
    '.kdp-bank .kdp-ico{width:44px;height:44px;animation:kdpSpin 6s linear infinite}',
    '@keyframes kdpSpin{to{transform:rotate(360deg)}}',
    '.kdp-bank b{font-size:34px;font-weight:900;font-style:italic;color:#ffd60a;text-shadow:3px 3px 0 #0b0b14;line-height:1}',
    '.kdp-bank small{display:block;font-size:10px;color:#9aa3b8;letter-spacing:2px;font-weight:800}',
    '.kdp-respec{all:unset;cursor:pointer;background:#2a2a44;color:#fff;font-weight:800;font-size:13px;border:3px solid #0b0b14;box-shadow:4px 4px 0 #0b0b14;border-radius:12px;padding:9px 14px}',
    '.kdp-respec:hover{background:#3a3a5c;transform:translate(-1px,-1px)}.kdp-respec[disabled]{opacity:.4;cursor:default;transform:none}',
    '.kdp-cols{display:grid;grid-template-columns:repeat(3,minmax(300px,1fr));gap:22px}',
    '.kdp-col{position:relative;border:3px solid #0b0b14;border-radius:20px;box-shadow:8px 8px 0 #0b0b14;overflow:hidden;',
    'background:linear-gradient(180deg,color-mix(in srgb,var(--c1) 30%,#12121f) 0%,#14142a 34%,#10101e 100%)}',
    '.kdp-col::before{content:"";position:absolute;inset:-40% -60%;background:linear-gradient(105deg,transparent 45%,#ffffff12 50%,transparent 55%);animation:kdpShine 7s ease-in-out infinite;pointer-events:none}',
    '@keyframes kdpShine{0%,60%{transform:translateX(-40%)}100%{transform:translateX(40%)}}',
    '.kdp-bh{display:flex;align-items:center;gap:12px;padding:14px 16px 10px;position:relative}',
    '.kdp-em{width:64px;height:64px;flex:none;filter:drop-shadow(3px 3px 0 #0b0b14)}',
    '.kdp-em .kdp-ico{width:64px;height:64px;animation:kdpBob 2.4s ease-in-out infinite}',
    '@keyframes kdpBob{50%{transform:translateY(-4px) rotate(-4deg)}}',
    '.kdp-bn{font-size:36px;font-weight:900;font-style:italic;text-transform:uppercase;line-height:.95;color:var(--c1);text-shadow:3px 3px 0 #0b0b14;letter-spacing:1px}',
    '.kdp-bb{font-size:13px;color:#e6e8f5;font-weight:700}',
    '.kdp-prog{margin:0 16px 4px;height:16px;border:3px solid #0b0b14;border-radius:10px;background:#0b0b14;overflow:hidden;position:relative}',
    '.kdp-prog i{position:absolute;left:0;top:0;bottom:0;background:linear-gradient(90deg,var(--c1),var(--c2));transition:width .5s cubic-bezier(.3,1.5,.5,1)}',
    '.kdp-prog i::after{content:"";position:absolute;inset:0;background:repeating-linear-gradient(-45deg,#ffffff38 0 6px,transparent 6px 12px);background-size:17px 100%;animation:kdpStripe .6s linear infinite}',
    '@keyframes kdpStripe{to{background-position:17px 0}}',
    '.kdp-prog span{position:absolute;right:6px;top:-1px;font-size:10px;font-weight:900;color:#fff;text-shadow:1px 1px 0 #0b0b14}',
    '.kdp-tree{position:relative;margin:6px 8px 14px}',
    '.kdp-tree svg.kdp-links{position:absolute;inset:0;width:100%;height:100%;overflow:visible}',
    '.kdp-link{fill:none;stroke:#2a2a44;stroke-width:5;stroke-dasharray:2 9;stroke-linecap:round}',
    '.kdp-link.lit{stroke:var(--c1);stroke-width:6;stroke-dasharray:14 8;animation:kdpFlow .7s linear infinite;filter:drop-shadow(0 0 4px var(--c1))}',
    '@keyframes kdpFlow{to{stroke-dashoffset:-22}}',
    '.kdp-node{position:absolute;width:46%;max-width:178px;transform:translateX(-50%);text-align:center;cursor:pointer}',
    '.kdp-hexw{width:84px;height:92px;margin:0 auto;filter:drop-shadow(4px 4px 0 #0b0b14);transition:transform .15s}',
    '.kdp-node:hover .kdp-hexw{transform:translateY(-4px) scale(1.07) rotate(-3deg)}',
    '.kdp-hex{width:100%;height:100%;clip-path:polygon(50% 0,100% 25%,100% 75%,50% 100%,0 75%,0 25%);background:#0b0b14;position:relative}',
    '.kdp-hexi{position:absolute;inset:4px;clip-path:polygon(50% 0,100% 25%,100% 75%,50% 100%,0 75%,0 25%);background:#2a2a44;display:flex;align-items:center;justify-content:center}',
    '.kdp-hexi .kdp-ico{width:48px;height:48px}',
    '.kdp-node.own .kdp-hexi{background:linear-gradient(150deg,var(--c1),var(--c2))}',
    '.kdp-node.own .kdp-hexi::after{content:"";position:absolute;inset:0;background:linear-gradient(160deg,#ffffff55,transparent 45%)}',
    '.kdp-node.lock .kdp-hexi{background:#181826}.kdp-node.lock .kdp-hexi .kdp-ico{filter:grayscale(1) brightness(.45)}',
    '.kdp-node .kdp-lock{position:absolute;right:-2px;bottom:6px;width:26px;height:26px;filter:drop-shadow(2px 2px 0 #0b0b14)}',
    '.kdp-node.can .kdp-hexw{animation:kdpGlow 1.2s ease-in-out infinite}',
    '@keyframes kdpGlow{0%,100%{filter:drop-shadow(4px 4px 0 #0b0b14) drop-shadow(0 0 0 var(--c1))}50%{filter:drop-shadow(4px 4px 0 #0b0b14) drop-shadow(0 0 14px var(--c1))}}',
    '.kdp-node.max .kdp-hex{background:linear-gradient(135deg,#ffd60a,#fff3a0,#ff9f1c,#ffd60a);background-size:300% 300%;animation:kdpGold 2s linear infinite}',
    '@keyframes kdpGold{to{background-position:300% 0}}',
    '.kdp-node.pop .kdp-hexw{animation:kdpPop .55s cubic-bezier(.3,1.8,.5,1)}',
    '@keyframes kdpPop{0%{transform:scale(.7)}40%{transform:scale(1.35) rotate(-8deg)}100%{transform:scale(1)}}',
    '.kdp-node.shake .kdp-hexw{animation:kdpShake .35s}',
    '@keyframes kdpShake{20%{transform:translateX(-6px)}40%{transform:translateX(6px)}60%{transform:translateX(-4px)}80%{transform:translateX(3px)}}',
    '.kdp-pips{display:flex;justify-content:center;gap:4px;margin:6px 0 4px}',
    '.kdp-pips i{width:18px;height:8px;transform:skew(-20deg);border:2px solid #0b0b14;background:#2a2a44}',
    '.kdp-pips i.on{background:linear-gradient(90deg,var(--c1),var(--c2));box-shadow:0 0 6px var(--c1)}',
    '.kdp-node.max .kdp-pips i.on{background:#ffd60a;box-shadow:0 0 6px #ffd60a}',
    '.kdp-nm{font-weight:900;font-style:italic;text-transform:uppercase;font-size:15px;color:#fff;text-shadow:2px 2px 0 #0b0b14;letter-spacing:.5px;line-height:1.05}',
    '.kdp-node.lock .kdp-nm{color:#8890aa}',
    '.kdp-ds{font-size:11.5px;color:#cfd3e6;margin:3px 0 6px;line-height:1.25;min-height:29px}',
    '.kdp-node.lock .kdp-ds{color:#6f7590}',
    '.kdp-cost{display:inline-flex;align-items:center;gap:4px;font-weight:900;font-size:13px;border:2px solid #0b0b14;border-radius:999px;padding:2px 10px 2px 5px;box-shadow:2px 2px 0 #0b0b14;background:#2a2a44;color:#ff8fa3}',
    '.kdp-cost .kdp-ico{width:16px;height:16px}',
    '.kdp-node.can .kdp-cost{background:#ffd60a;color:#0b0b14;animation:kdpBounce 1.2s ease-in-out infinite}',
    '@keyframes kdpBounce{50%{transform:translateY(-3px)}}',
    '.kdp-node.lock .kdp-cost{background:#181826;color:#8890aa;padding-left:10px;font-size:11px}',
    '.kdp-node.max .kdp-cost{background:linear-gradient(90deg,#ffd60a,#fff3a0,#ffd60a);background-size:200% 100%;color:#0b0b14;padding-left:10px;animation:kdpGold 1.6s linear infinite;letter-spacing:2px}',
    '.kdp-spark{position:fixed;z-index:80;pointer-events:none;width:12px;height:12px;border:2px solid #0b0b14;transform:rotate(45deg)}',
    '.kdp-float{position:fixed;z-index:81;pointer-events:none;font:900 italic 26px "Trebuchet MS",sans-serif;color:#fff;text-shadow:3px 3px 0 #0b0b14;white-space:nowrap}',
    '@media (max-width:980px){.kdp-cols{grid-template-columns:1fr}}'
  ].join('');

  function injectCSS() {
    if (document.getElementById('kdp-css')) return;
    var s = document.createElement('style');
    s.id = 'kdp-css';
    s.textContent = CSS;
    document.head.appendChild(s);
  }

  function byId(id) { return P.PERKS.filter(function (p) { return p.id === id; })[0]; }

  // Lay a branch out as a tree: roots in the middle, siblings split left and right.
  var TIER_H = 232, TOP_PAD = 8;
  function layout(list) {
    var pos = {}, kids = {};
    list.forEach(function (p) { var k = p.req ? p.req[0] : '__root'; (kids[k] = kids[k] || []).push(p); });
    function place(id, x, w, tier) {
      (kids[id] || []).forEach(function (p, i, arr) {
        var cx = arr.length === 1 ? x : x - w / 2 + (w / arr.length) * (i + 0.5);
        pos[p.id] = { x: cx, tier: tier };
        place(p.id, cx, arr.length === 1 ? w : w / arr.length, tier + 1);
      });
    }
    place('__root', 50, 100, 0);
    return pos;
  }

  var lastBought = null;

  function burst(el, colors, text) {
    var r = el.getBoundingClientRect();
    var cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    for (var i = 0; i < 22; i++) {
      var s = document.createElement('div');
      s.className = 'kdp-spark';
      s.style.left = cx - 6 + 'px'; s.style.top = cy - 6 + 'px';
      s.style.background = colors[i % colors.length];
      document.body.appendChild(s);
      var a = Math.random() * Math.PI * 2, d = 50 + Math.random() * 90;
      var anim = s.animate([
        { transform: 'translate(0,0) rotate(45deg) scale(1)', opacity: 1 },
        { transform: 'translate(' + Math.cos(a) * d + 'px,' + (Math.sin(a) * d + 30) + 'px) rotate(' + (200 + Math.random() * 300) + 'deg) scale(.2)', opacity: 0 }
      ], { duration: 600 + Math.random() * 300, easing: 'cubic-bezier(.2,.8,.4,1)' });
      anim.onfinish = (function (n) { return function () { n.remove(); }; })(s);
    }
    var f = document.createElement('div');
    f.className = 'kdp-float';
    f.textContent = text;
    f.style.left = cx + 'px'; f.style.top = cy - 30 + 'px';
    document.body.appendChild(f);
    var fa = f.animate([
      { transform: 'translate(-50%,0) scale(.5)', opacity: 0 },
      { transform: 'translate(-50%,-30px) scale(1.2)', opacity: 1, offset: 0.3 },
      { transform: 'translate(-50%,-70px) scale(1)', opacity: 0 }
    ], { duration: 1000, easing: 'ease-out' });
    fa.onfinish = function () { f.remove(); };
  }

  function renderPerkTree(el, ctx) {
    injectCSS();
    ctx = ctx || {};
    el.classList.add('kdp-on');
    var s = P.get();

    var head = document.createElement('div');
    head.className = 'kdp-head';
    head.innerHTML = '<div class="kdp-title">PERKS</div>' +
      '<div class="kdp-sub">Spend <b>gears</b> from every run on permanent power-ups. Click a perk to rank it up. Respec is free, so go wild.</div>' +
      '<div class="kdp-bank">' + icon('gear') + '<div><small>GEARS</small><b>' + Math.floor(s.gears).toLocaleString() + '</b></div></div>' +
      '<button class="kdp-respec"' + (s.gearsSpent ? '' : ' disabled') + '>Respec &#8634; ' + Math.floor(s.gearsSpent).toLocaleString() + '</button>';
    head.querySelector('.kdp-respec').addEventListener('click', function () {
      if (!s.gearsSpent) return;
      P.respec();
      if (ctx.toast) ctx.toast('All gears refunded');
      if (ctx.rerender) ctx.rerender();
    });
    el.appendChild(head);

    var cols = document.createElement('div');
    cols.className = 'kdp-cols';
    P.BRANCHES.forEach(function (b) {
      var pal = BR[b.id] || { c1: b.color, c2: b.color, icon: 'emPower' };
      var list = P.PERKS.filter(function (p) { return p.branch === b.id; });
      var pos = layout(list);
      var tiers = 0;
      Object.keys(pos).forEach(function (k) { tiers = Math.max(tiers, pos[k].tier + 1); });
      var have = 0, total = 0;
      list.forEach(function (p) { have += P.perkRank(p.id); total += p.max; });

      var col = document.createElement('div');
      col.className = 'kdp-col';
      col.style.setProperty('--c1', pal.c1);
      col.style.setProperty('--c2', pal.c2);
      col.innerHTML = '<div class="kdp-bh"><div class="kdp-em">' + icon(pal.icon) + '</div><div><div class="kdp-bn">' + b.name + '</div><div class="kdp-bb">' + b.blurb + '</div></div></div>' +
        '<div class="kdp-prog"><i style="width:' + (100 * have / total) + '%"></i><span>' + have + ' / ' + total + '</span></div>';

      var tree = document.createElement('div');
      tree.className = 'kdp-tree';
      var H = tiers * TIER_H + TOP_PAD;
      tree.style.height = H + 'px';
      var links = '';
      list.forEach(function (p) {
        if (!p.req) return;
        var a = pos[p.req[0]], c = pos[p.id];
        var y1 = TOP_PAD + a.tier * TIER_H + 178, y2 = TOP_PAD + c.tier * TIER_H + 4;
        var lit = P.perkRank(p.req[0]) >= p.req[1];
        links += '<path class="kdp-link' + (lit ? ' lit' : '') + '" vector-effect="non-scaling-stroke" d="M' + a.x + ' ' + y1 +
          ' C' + a.x + ' ' + (y1 + 30) + ' ' + c.x + ' ' + (y2 - 40) + ' ' + c.x + ' ' + (y2 + 8) + '"/>';
      });
      tree.innerHTML = '<svg class="kdp-links" viewBox="0 0 100 ' + H + '" preserveAspectRatio="none">' + links + '</svg>';

      list.forEach(function (p) {
        var st = P.perkState(p.id);
        var q = pos[p.id];
        var req = p.req && byId(p.req[0]);
        var cls = 'kdp-node' + (st.rank ? ' own' : '') + (st.maxed ? ' max' : '') + (!st.reqMet ? ' lock' : '') + (st.canBuy ? ' can' : '') + (lastBought === p.id ? ' pop' : '');
        var pips = '';
        for (var i = 0; i < p.max; i++) pips += '<i class="' + (i < st.rank ? 'on' : '') + '"></i>';
        var cost = !st.reqMet ? 'Needs ' + req.name + ' ' + p.req[1]
          : st.maxed ? 'MAXED'
          : icon('gear') + st.nextCost;
        var n = document.createElement('div');
        n.className = cls;
        n.style.left = q.x + '%';
        n.style.top = TOP_PAD + q.tier * TIER_H + 'px';
        n.title = p.name + ': ' + p.desc;
        n.innerHTML = '<div class="kdp-hexw"><div class="kdp-hex"><div class="kdp-hexi">' + icon(p.id) + '</div></div>' +
          (!st.reqMet ? '<div class="kdp-lock">' + icon('lock') + '</div>' : '') + '</div>' +
          '<div class="kdp-pips">' + pips + '</div><div class="kdp-nm">' + p.name + '</div><div class="kdp-ds">' + p.desc + '</div>' +
          '<span class="kdp-cost">' + cost + '</span>';
        n.addEventListener('click', function () {
          var now = P.perkState(p.id);
          if (now.canBuy && P.buyPerk(p.id)) {
            burst(n.querySelector('.kdp-hexw'), [pal.c1, pal.c2, '#ffd60a', '#fff'], now.rank + 1 >= p.max ? 'MAXED!' : 'RANK ' + (now.rank + 1) + '!');
            lastBought = p.id;
            if (ctx.rerender) ctx.rerender();
            setTimeout(function () { lastBought = null; }, 600);
            return;
          }
          if (now.maxed) return;
          n.classList.remove('shake'); void n.offsetWidth; n.classList.add('shake');
          if (ctx.toast) ctx.toast(!now.reqMet ? 'Unlock ' + req.name + ' rank ' + p.req[1] + ' first'
            : 'Need ' + (now.nextCost - Math.floor(P.get().gears)) + ' more gears');
        });
        tree.appendChild(n);
      });
      col.appendChild(tree);
      cols.appendChild(col);
    });
    el.appendChild(cols);
  }

  if (typeof document !== 'undefined' && document.head) injectCSS();
  P.renderPerkTree = renderPerkTree;
  P.perkIcon = icon;
})(typeof window !== 'undefined' ? window : globalThis);

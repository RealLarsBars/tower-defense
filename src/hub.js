/*
 * Knockout Defense: hub screen (between runs) and run summary overlay.
 * Requires src/progress.js. Adds Progress.openHub, closeHub, isHubOpen and showRunSummary.
 *
 * Progress.openHub(parent, {
 *   onPlay(arenaId, difficultyId, mutatorIds),  // start a new run
 *   onResume(runState),                          // optional; default re-calls onPlay with the saved arena
 *   onCampaign(),                                // optional; default opens KD.Story.openCampaign
 *   tabs: [{ id, name, render(el) }],            // optional extra tabs (e.g. story)
 *   tab: 'play',                                 // optional tab to open on (play, perks, collection, records)
 *   onBack()                                     // optional; adds a "Map" button that calls it
 * })
 */
(function (global) {
  'use strict';
  var P = global.Progress;
  if (!P) { console.error('hub.js needs progress.js loaded first'); return; }

  var CSS = [
    '.kdh{position:fixed;inset:0;z-index:50;background:radial-gradient(ellipse at top,#1c2440 0%,#0c0f1a 70%);color:#e8ecf5;',
    'font:14px/1.4 system-ui,-apple-system,"Segoe UI",sans-serif;display:flex;flex-direction:column;overflow:hidden;user-select:none}',
    '.kdh *{box-sizing:border-box}',
    '.kdh-top{display:flex;align-items:center;gap:18px;padding:12px 20px;background:#0008;border-bottom:1px solid #ffffff14;flex-wrap:wrap}',
    '.kdh-title{font-weight:800;font-size:20px;letter-spacing:.5px;margin-right:auto}',
    '.kdh-title span{color:#ff6b6b}',
    '.kdh-chip{display:flex;align-items:center;gap:8px;background:#ffffff0d;border-radius:999px;padding:5px 12px;font-weight:600}',
    '.kdh-xp{width:120px;height:8px;border-radius:4px;background:#ffffff1a;overflow:hidden}',
    '.kdh-xp i{display:block;height:100%;background:linear-gradient(90deg,#4fb3ff,#7cf);transition:width .6s}',
    '.kdh-tabs{display:flex;gap:4px;padding:10px 20px 0}',
    '.kdh-tab{background:none;border:0;color:#9aa3b8;padding:8px 14px;font:inherit;font-weight:700;cursor:pointer;border-radius:8px 8px 0 0;position:relative}',
    '.kdh-tab.on{color:#fff;background:#ffffff10}',
    '.kdh-tab b{position:absolute;top:4px;right:4px;width:7px;height:7px;border-radius:50%;background:#ff6b6b}',
    '.kdh-body{flex:1;overflow:auto;padding:18px 20px 90px;background:#ffffff06}',
    '.kdh h3{margin:18px 0 8px;font-size:13px;text-transform:uppercase;letter-spacing:1px;color:#9aa3b8}',
    '.kdh h3:first-child{margin-top:0}',
    '.kdh-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:10px}',
    '.kdh-card{background:#141a2c;border:2px solid #ffffff12;border-radius:12px;padding:12px;cursor:pointer;transition:transform .1s,border-color .1s;position:relative}',
    '.kdh-card:hover{transform:translateY(-2px)}',
    '.kdh-card.sel{border-color:#ffd166;box-shadow:0 0 0 3px #ffd16633}',
    '.kdh-card.lock{opacity:.5;cursor:default;filter:grayscale(.7)}',
    '.kdh-card.lock:hover{transform:none}',
    '.kdh-card .nm{font-weight:800;font-size:15px}',
    '.kdh-card .sm{color:#9aa3b8;font-size:12px;margin-top:3px}',
    '.kdh-swatch{height:46px;border-radius:8px;margin-bottom:8px;position:relative;overflow:hidden}',
    '.kdh-stars{color:#ffd166;letter-spacing:1px;font-size:12px;margin-top:6px}',
    '.kdh-stars .d{display:inline-block;width:62px;color:#9aa3b8}',
    '.kdh-pills{display:flex;gap:8px;flex-wrap:wrap}',
    '.kdh-pill{background:#141a2c;border:2px solid #ffffff14;border-radius:10px;padding:8px 12px;cursor:pointer;min-width:130px;color:inherit;font:inherit;text-align:left}',
    '.kdh-pill.sel{border-color:#ffd166}',
    '.kdh-pill.lock{opacity:.45;cursor:default}',
    '.kdh-pill .nm{font-weight:800}',
    '.kdh-pill .sm{font-size:11px;color:#9aa3b8}',
    '.kdh-bar{position:absolute;left:0;right:0;bottom:0;display:flex;align-items:center;gap:14px;padding:14px 20px;background:#0c0f1af0;border-top:1px solid #ffffff14}',
    '.kdh-bar .info{margin-right:auto;color:#9aa3b8}',
    '.kdh-bar .info b{color:#fff}',
    '.kdh-btn{background:#ffd166;color:#1a1406;border:0;border-radius:10px;padding:11px 22px;font:inherit;font-weight:800;font-size:15px;cursor:pointer}',
    '.kdh-btn:hover{filter:brightness(1.1)}',
    '.kdh-btn.alt{background:#ffffff14;color:#e8ecf5}',
    '.kdh-btn.sm{padding:6px 12px;font-size:12px}',
    '.kdh-btn:disabled{opacity:.4;cursor:default;filter:none}',
    '.kdh-tree{display:grid;grid-template-columns:repeat(3,minmax(220px,1fr));gap:14px}',
    '.kdh-branch{background:#141a2c;border-radius:12px;padding:12px;border-top:4px solid var(--c)}',
    '.kdh-branch>.hd{font-weight:800;font-size:16px;color:var(--c)}',
    '.kdh-branch>.hd small{color:#9aa3b8;font-weight:600;margin-left:6px}',
    '.kdh-perk{background:#0c0f1a;border:1px solid #ffffff12;border-radius:10px;padding:9px 10px;margin-top:8px;position:relative}',
    '.kdh-perk.t1{margin-left:0}.kdh-perk.t2{margin-left:12px}.kdh-perk.t3{margin-left:24px}',
    '.kdh-perk.lock{opacity:.45}',
    '.kdh-perk.max{border-color:var(--c)}',
    '.kdh-perk .row{display:flex;align-items:center;gap:8px}',
    '.kdh-perk .nm{font-weight:700;margin-right:auto}',
    '.kdh-pips{display:flex;gap:3px}',
    '.kdh-pips i{width:9px;height:9px;border-radius:2px;background:#ffffff1f}',
    '.kdh-pips i.on{background:var(--c)}',
    '.kdh-perk .ds{font-size:12px;color:#9aa3b8;margin:3px 0 6px}',
    '.kdh-perk .rq{font-size:11px;color:#ff9b9b}',
    '.kdh-list{display:flex;flex-direction:column;gap:6px}',
    '.kdh-li{display:flex;align-items:center;gap:10px;background:#141a2c;border-radius:10px;padding:9px 12px}',
    '.kdh-li .nm{font-weight:700}',
    '.kdh-li .sm{font-size:12px;color:#9aa3b8}',
    '.kdh-li .rt{margin-left:auto;font-weight:700;white-space:nowrap}',
    '.kdh-li.done{border-left:4px solid #5ee6a8}',
    '.kdh-li.todo{border-left:4px solid #ffffff1a}',
    '.kdh-stat{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:8px}',
    '.kdh-stat div{background:#141a2c;border-radius:10px;padding:10px}',
    '.kdh-stat b{display:block;font-size:20px}',
    '.kdh-stat span{font-size:12px;color:#9aa3b8}',
    '.kdh-tog{display:flex;align-items:center;gap:10px;background:#141a2c;border:2px solid #ffffff12;border-radius:10px;padding:8px 12px;cursor:pointer}',
    '.kdh-tog.on{border-color:#ff6b6b}',
    '.kdh-tog.lock{opacity:.45;cursor:default}',
    '.kdh-tog .bx{width:18px;height:18px;border-radius:5px;border:2px solid #9aa3b8;flex:none}',
    '.kdh-tog.on .bx{background:#ff6b6b;border-color:#ff6b6b}',
    '.kdh-tog .nm{font-weight:700}',
    '.kdh-tog .sm{font-size:11px;color:#9aa3b8}',
    '.kdh-tog .bn{margin-left:auto;color:#ffd166;font-weight:700;font-size:12px}',
    '.kdh-toast{position:fixed;left:50%;top:70px;transform:translateX(-50%);background:#ffd166;color:#1a1406;font:800 14px system-ui,-apple-system,"Segoe UI",sans-serif;',
    'padding:10px 18px;border-radius:10px;z-index:60;box-shadow:0 8px 30px #0008;animation:kdhT 2.6s forwards}',
    '@keyframes kdhT{0%{opacity:0;transform:translate(-50%,-10px)}10%,80%{opacity:1;transform:translate(-50%,0)}100%{opacity:0}}',
    // run summary
    '.kds{position:fixed;inset:0;z-index:55;background:#06080fd9;display:flex;align-items:center;justify-content:center;',
    'font:14px/1.4 system-ui,-apple-system,"Segoe UI",sans-serif;color:#e8ecf5}',
    '.kds-box{background:#141a2c;border-radius:16px;padding:24px 28px;width:min(460px,92vw);max-height:92vh;overflow:auto;box-shadow:0 20px 60px #000a;text-align:center}',
    '.kds-h{font-size:30px;font-weight:900;letter-spacing:1px}',
    '.kds-h.win{color:#ffd166}.kds-h.lose{color:#ff6b6b}',
    '.kds-sub{color:#9aa3b8;margin-bottom:12px}',
    '.kds-stars{font-size:38px;letter-spacing:6px;margin:6px 0}',
    '.kds-stars i{font-style:normal;color:#ffffff22;display:inline-block}',
    '.kds-stars i.on{color:#ffd166;animation:kdsP .4s backwards}',
    '@keyframes kdsP{0%{transform:scale(0)}70%{transform:scale(1.4)}100%{transform:scale(1)}}',
    '.kds-row{display:flex;justify-content:space-between;padding:6px 0;border-bottom:1px solid #ffffff0f;text-align:left}',
    '.kds-row b{color:#fff}',
    '.kds-xp{height:10px;background:#ffffff1a;border-radius:5px;overflow:hidden;margin:6px 0 2px}',
    '.kds-xp i{display:block;height:100%;background:linear-gradient(90deg,#4fb3ff,#7cf);width:0;transition:width .9s ease-out}',
    '.kds-new{background:#ffd16622;border:1px solid #ffd16666;border-radius:10px;padding:8px 10px;margin-top:8px;text-align:left}',
    '.kds-new b{color:#ffd166}',
    '@media (max-width:760px){.kdh-tree{grid-template-columns:1fr}}'
  ].join('');

  function injectCSS() {
    if (document.getElementById('kdh-css')) return;
    var s = document.createElement('style');
    s.id = 'kdh-css';
    s.textContent = CSS;
    document.head.appendChild(s);
  }

  function h(tag, attrs, kids) {
    var el = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      var v = attrs[k];
      if (v === null || v === undefined || v === false) return;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k === 'html') el.innerHTML = v;
      else if (k === 'style') el.setAttribute('style', v);
      else if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v);
    });
    (kids || []).forEach(function (c) { if (c != null) el.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return el;
  }
  function starStr(n) { var s = ''; for (var i = 0; i < 3; i++) s += i < n ? '★' : '☆'; return s; }
  // Hand-inked glyphs (src/glyphs.js) when loaded; plain text otherwise (dev pages).
  var TXT = { gear: '\u2699', star: '\u2605', lock: '\uD83D\uDD12', check: '\u2714', back: '\u25C0', coin: '\u25C6' };
  function gl(name) { return global.KD && global.KD.Glyph ? global.KD.Glyph(name) : TXT[name] || ''; }
  function gls(name, text, cls) { return h('span', { class: 'kdh-gl' + (cls ? ' ' + cls : ''), html: gl(name) + (text != null ? '<span>' + escH(text) + '</span>' : '') }); }
  function starsEl(n) { return global.KD && global.KD.Glyph ? h('span', { class: 'kdh-st', html: global.KD.Glyph.stars(n, 3) }) : starStr(n); }
  function escH(x) { return String(x).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function fmt(n) { return Math.round(n).toLocaleString(); }
  function fmtTime(ms) {
    var s = Math.round(ms / 1000), m = Math.floor(s / 60);
    return m >= 60 ? Math.floor(m / 60) + 'h ' + (m % 60) + 'm' : m + 'm ' + (s % 60) + 's';
  }
  function toast(msg) {
    var t = h('div', { class: 'kdh-toast', text: msg });
    document.body.appendChild(t);
    setTimeout(function () { t.remove(); }, 2700);
  }

  // ------------------------------------------------------------------ hub

  var hub = null;

  function openHub(parent, opts) {
    injectCSS();
    closeHub();
    opts = opts || {};
    var s = P.get();
    var sel = {
      arena: P.getSetting('lastArena', 'flat'),
      diff: P.getSetting('lastDifficulty', 'standard'),
      muts: (P.getSetting('lastMutators', []) || []).filter(function (id) { return P.isUnlocked('mutator', id); }),
      quick: !!P.getSetting('lastQuick', false),
      tab: opts.tab || 'play'
    };
    if (!P.isUnlocked('arena', sel.arena)) sel.arena = 'flat';
    if (!P.isUnlocked('difficulty', sel.diff)) sel.diff = 'standard';

    var root = h('div', { class: 'kdh' });
    var top = h('div', { class: 'kdh-top' });
    var tabs = h('div', { class: 'kdh-tabs' });
    var body = h('div', { class: 'kdh-body' });
    var bar = h('div', { class: 'kdh-bar' });
    root.appendChild(top); root.appendChild(tabs); root.appendChild(body); root.appendChild(bar);
    (parent || document.body).appendChild(root);

    var TABS = [
      { id: 'play', name: 'Play', render: renderPlay },
      { id: 'perks', name: 'Perks', render: renderPerks },
      { id: 'collection', name: 'Collection', render: renderCollection },
      { id: 'records', name: 'Records', render: renderRecords }
    ].concat(opts.tabs || []);

    function renderTop() {
      top.innerHTML = '';
      var ri = P.rankInfo();
      if (opts.onBack) top.appendChild(h('button', { class: 'kdh-btn alt sm kdh-back', html: gl('back') + ' Route', title: 'Back to the Keeper\'s Route', onclick: function () { opts.onBack(); } }));
      top.appendChild(h('div', { class: 'kdh-title', html: 'KNOCKOUT <span>DEFENSE</span>' }));
      top.appendChild(h('div', { class: 'kdh-chip', title: ri.max ? 'Max rank' : fmt(ri.into) + ' / ' + fmt(ri.need) + ' XP' }, [
        'Rank ' + ri.rank,
        h('div', { class: 'kdh-xp' }, [h('i', { style: 'width:' + (ri.max ? 100 : 100 * ri.into / ri.need) + '%' })])
      ]));
      top.appendChild(h('div', { class: 'kdh-chip gears', title: 'Gears: spend them on perks' }, [gls('gear', fmt(s.gears))]));
      top.appendChild(h('div', { class: 'kdh-chip stars', title: 'Stars earned' }, [gls('star', P.totalStars() + ' / ' + P.maxStars())]));
    }

    function affordablePerk() {
      return P.PERKS.some(function (p) { return P.perkState(p.id).canBuy; });
    }

    // Motion only plays when something changes: the picked ribbon swings when
    // the tab changes, the bookmark drops when a new arena is chosen.
    var shown = { tab: null, arena: null };
    function renderTabs() {
      tabs.innerHTML = '';
      var swing = shown.tab !== sel.tab;
      shown.tab = sel.tab;
      TABS.forEach(function (t) {
        var dot = t.id === 'perks' && affordablePerk() ? h('b') : null;
        tabs.appendChild(h('button', { class: 'kdh-tab' + (sel.tab === t.id ? ' on' + (swing ? ' swing' : '') : ''),
          onclick: function () { sel.tab = t.id; render(); } }, [t.name, dot]));
      });
    }

    function render() {
      s = P.get();
      renderTop();
      renderTabs();
      body.innerHTML = '';
      body.className = 'kdh-body';
      bar.innerHTML = '';
      bar.style.display = sel.tab === 'play' ? '' : 'none';
      var t = TABS.filter(function (x) { return x.id === sel.tab; })[0] || TABS[0];
      t.render(body);
    }

    function arenaCard(a) {
      var open = P.isUnlocked('arena', a.id);
      var stars = h('div', { class: 'kdh-stars' });
      P.DIFFICULTIES.forEach(function (d) {
        var r = P.record(a.id, d.id);
        stars.appendChild(h('div', {}, [h('span', { class: 'd', text: d.name }), starsEl(r.stars),
          r.bestWave && !r.wins ? h('span', { class: 'kdh-muted', style: 'margin-left:6px', text: 'wave ' + r.bestWave }) : null]));
      });
      var fresh = sel.arena === a.id && shown.arena !== a.id;
      if (fresh) shown.arena = a.id;
      return h('div', {
        class: 'kdh-card' + (sel.arena === a.id ? ' sel' + (fresh ? ' fresh' : '') : '') + (open ? '' : ' lock'),
        onclick: function () { if (open) { sel.arena = a.id; render(); } }
      }, [
        h('div', { class: 'kdh-swatch', style: '--wash:' + a.color }, [arenaArt(a.id, a.color)]),
        open ? null : h('div', { class: 'kdh-seal', html: gl('lock') }),
        h('div', { class: 'nm', text: (a.world ? a.world + '. ' : '') + a.name }),
        h('div', { class: 'sm', text: open ? a.blurb : P.unlockText('arena', a.id) }),
        open ? stars : null
      ]);
    }

    // ---- Play tab
    function renderPlay(el) {
      // World arenas need src/stages.js; hide them if the engine doesn't know them.
      var known = global.KD && global.KD.ARENAS;
      var groups = [
        { title: 'Arena', list: P.ARENAS.filter(function (a) { return !a.world; }) },
        { title: 'Story worlds', list: P.ARENAS.filter(function (a) { return a.world && (!known || known[a.id]); }) }
      ];
      groups.forEach(function (g) {
        if (!g.list.length) return;
        el.appendChild(h('h3', { text: g.title }));
        var grid = h('div', { class: 'kdh-grid' });
        g.list.forEach(function (a) { grid.appendChild(arenaCard(a)); });
        el.appendChild(grid);
      });

      // Run length: the full 20-wave run, or a 6-wave Quick Break for a short break
      el.appendChild(h('h3', { text: 'Run length' }));
      var lens = h('div', { class: 'kdh-pills' });
      [{ q: false, name: 'Full run', glyph: 'scroll', blurb: '20 waves, four bosses. Earns stars. About 15 to 20 minutes.' },
       { q: true, name: 'Quick Break', glyph: 'cup', blurb: '6 waves with a boss finale and extra starting coins. About 5 minutes.' }].forEach(function (o) {
        lens.appendChild(h('button', { class: 'kdh-pill' + (sel.quick === o.q ? ' sel' : ''), onclick: function () { sel.quick = o.q; render(); } }, [
          h('div', { class: 'nm' }, [gls(o.glyph), ' ' + o.name]),
          h('div', { class: 'sm', text: o.blurb })
        ]));
      });
      el.appendChild(lens);

      el.appendChild(h('h3', { text: 'Difficulty' }));
      var pills = h('div', { class: 'kdh-pills' });
      P.DIFFICULTIES.forEach(function (d) {
        var open = P.isUnlocked('difficulty', d.id);
        pills.appendChild(h('button', {
          class: 'kdh-pill' + (sel.diff === d.id ? ' sel' : '') + (open ? '' : ' lock'),
          onclick: function () { if (open) { sel.diff = d.id; render(); } }
        }, [
          h('div', { class: 'nm' }, [open ? null : gls('lock', null, 'lk'), d.name, open ? gls('gear', '\u00D7' + d.gearMult, 'mult') : null]),
          h('div', { class: 'sm', text: open ? d.blurb : d.unlock.text })
        ]));
      });
      el.appendChild(pills);

      el.appendChild(h('h3', { text: 'Mutators (harder runs, bigger payouts)' }));
      var mg = h('div', { class: 'kdh-grid' });
      P.MUTATORS.forEach(function (m) {
        var open = P.isUnlocked('mutator', m.id);
        var on = sel.muts.indexOf(m.id) >= 0;
        mg.appendChild(h('div', {
          class: 'kdh-tog' + (on ? ' on' : '') + (open ? '' : ' lock'),
          onclick: function () {
            if (!open) return;
            if (on) sel.muts = sel.muts.filter(function (x) { return x !== m.id; }); else sel.muts.push(m.id);
            render();
          }
        }, [
          h('div', { class: 'bx' }),
          h('div', {}, [h('div', { class: 'nm', text: m.name }), h('div', { class: 'sm', text: open ? m.blurb : 'Reach Rank ' + m.rank })]),
          open ? h('div', { class: 'bn', text: '+' + Math.round(m.bonus * 100) + '%' }) : null
        ]));
      });
      el.appendChild(mg);

      el.appendChild(h('h3', { text: 'Your towers' }));
      el.appendChild(h('div', { class: 'kdh-roster' }, P.TOWERS.map(function (t) {
        var ok = P.isUnlocked('tower', t.id);
        return h('span', { class: ok ? '' : 'lock', title: ok ? t.blurb : 'Rank ' + t.rank }, [ok ? null : gls('lock', null, 'lk'), t.name + (ok ? '' : ' (Rank ' + t.rank + ')')]);
      })));

      // bottom bar
      var cfg = P.getRunConfig(sel.arena, sel.diff, sel.muts);
      var arena = P.ARENAS.filter(function (a) { return a.id === sel.arena; })[0];
      bar.appendChild(h('div', { class: 'info', html: '<b>' + arena.name + '</b> · ' + (sel.quick ? 'Quick Break · ' : '') + cfg.stocks + ' stocks · rewards <b>×' +
        cfg.rewardMult.toFixed(2) + '</b>' }));
      var saved = P.loadRunState();
      var savedArena = saved && P.ARENAS.filter(function (a) { return a.id === saved.arenaId; })[0];
      var story = global.KD && global.KD.Story && global.KD.Story.openCampaign;
      if (opts.onCampaign || story) {
        bar.appendChild(h('button', { class: 'kdh-btn alt', text: opts.onBack ? 'Story map' : 'Story campaign', onclick: function () {
          closeHub();
          if (opts.onCampaign) opts.onCampaign();
          else global.KD.Story.openCampaign(function (cfg) {
            global.KD.UI.startRun(cfg.arenaId, cfg.difficultyId || 'normal', cfg.mutatorIds || [], { story: cfg, waves: cfg.waves });
          });
        } }));
      }
      if (saved && savedArena) {
        // The engine resumes automatically when a run starts on the saved arena and difficulty.
        bar.appendChild(h('button', { class: 'kdh-btn alt', title: savedArena.name + (saved.wave ? ', wave ' + saved.wave : ''),
          text: 'Continue run', onclick: function () {
            closeHub();
            if (opts.onResume) opts.onResume(saved);
            else if (opts.onPlay) opts.onPlay(saved.arenaId, saved.difficultyId, saved.mutatorIds || [], { quick: !!saved.quick });
          } }));
      }
      bar.appendChild(h('button', { class: 'kdh-btn', text: saved ? 'New run' : 'Start run', onclick: function () {
        P.setSetting('lastArena', sel.arena);
        P.setSetting('lastDifficulty', sel.diff);
        P.setSetting('lastMutators', sel.muts.slice());
        P.setSetting('lastQuick', sel.quick);
        P.clearRunState();
        closeHub();
        if (opts.onPlay) opts.onPlay(sel.arena, sel.diff, sel.muts.slice(), { quick: sel.quick });
      } }));
    }

    // ---- Perks tab
    function renderPerks(el) {
      if (P.renderPerkTree) { P.renderPerkTree(el, { rerender: render, toast: toast }); return; }
      var spent = s.gearsSpent;
      el.appendChild(h('div', { style: 'display:flex;align-items:center;gap:12px;margin-bottom:12px' }, [
        h('div', { class: 'kdh-muted', style: 'margin-right:auto', html: 'Spend <b>' + gl('gear') + ' Gears</b> from runs on permanent perks. Respec is free.' }),
        h('button', { class: 'kdh-btn alt sm', html: 'Respec (refund ' + gl('gear') + ' ' + fmt(spent) + ')', disabled: spent ? null : 'disabled',
          onclick: function () { P.respec(); render(); } })
      ]));
      var tree = h('div', { class: 'kdh-tree' });
      P.BRANCHES.forEach(function (b) {
        var col = h('div', { class: 'kdh-branch', style: '--c:' + b.color }, [
          h('div', { class: 'hd' }, [b.name, h('small', { text: b.blurb })])
        ]);
        P.PERKS.filter(function (p) { return p.branch === b.id; }).forEach(function (p) {
          var st = P.perkState(p.id);
          var depth = 1, q = p;
          while (q.req) { depth++; q = P.PERKS.filter(function (x) { return x.id === q.req[0]; })[0]; }
          var pips = h('div', { class: 'kdh-pips' });
          for (var i = 0; i < p.max; i++) pips.appendChild(h('i', { class: i < st.rank ? 'on' : '' }));
          var reqPerk = p.req && P.PERKS.filter(function (x) { return x.id === p.req[0]; })[0];
          col.appendChild(h('div', { class: 'kdh-perk t' + Math.min(depth, 3) + (st.reqMet ? '' : ' lock') + (st.maxed ? ' max' : '') }, [
            h('div', { class: 'row' }, [h('div', { class: 'nm', text: p.name }), pips]),
            h('div', { class: 'ds', text: p.desc }),
            !st.reqMet ? h('div', { class: 'rq', text: 'Needs ' + reqPerk.name + ' rank ' + p.req[1] }) :
              st.maxed ? h('div', { class: 'sm', style: 'color:' + b.color + ';font-size:12px;font-weight:700', text: 'MAXED' }) :
              h('button', { class: 'kdh-btn sm', html: 'Upgrade ' + gl('gear') + ' ' + st.nextCost, disabled: st.canBuy ? null : 'disabled',
                onclick: function () { if (P.buyPerk(p.id)) render(); } })
          ]));
        });
        tree.appendChild(col);
      });
      el.appendChild(tree);
    }

    // ---- Collection tab
    function renderCollection(el) {
      el.appendChild(h('h3', { text: 'Towers' }));
      var g = h('div', { class: 'kdh-grid' });
      P.TOWERS.forEach(function (t) {
        var open = P.isUnlocked('tower', t.id);
        var tc = (global.KD && global.KD.TOWERS && global.KD.TOWERS[t.id] && global.KD.TOWERS[t.id].color) || '#ef476f';
        g.appendChild(h('div', { class: 'kdh-card kdh-tcard' + (open ? '' : ' lock'), style: 'cursor:default;--c1:' + tc }, [
          P.perkIcon ? h('div', { class: 'kdh-ticon', html: P.perkIcon(t.id) }) : null,
          open ? null : h('div', { class: 'kdh-seal', html: gl('lock') }),
          h('div', { class: 'nm', text: t.name }),
          h('div', { class: 'sm', text: open ? t.blurb : P.unlockText('tower', t.id) })
        ]));
      });
      el.appendChild(g);

      var done = P.CHALLENGES.filter(function (c) { return s.challenges[c.id]; }).length;
      el.appendChild(h('h3', { text: 'Challenges (' + done + ' / ' + P.CHALLENGES.length + ')' }));
      var list = h('div', { class: 'kdh-list' });
      P.CHALLENGES.forEach(function (c) {
        var ok = !!s.challenges[c.id];
        list.appendChild(h('div', { class: 'kdh-li ' + (ok ? 'done' : 'todo') }, [
          P.perkIcon ? h('div', { class: 'kdh-licon', html: P.perkIcon('trophy') }) : null,
          h('div', {}, [h('div', { class: 'nm' }, [ok ? gls('check', null, 'ck') : null, c.name]), h('div', { class: 'sm', text: c.desc })]),
          h('div', { class: 'rt' }, [c.gears ? gls('gear', String(c.gears)) : 'Bragging rights'])
        ]));
      });
      el.appendChild(list);

      el.appendChild(h('h3', { text: 'Rank road' }));
      var road = [];
      P.TOWERS.forEach(function (t) { if (t.rank > 1) road.push({ r: t.rank, txt: 'Tower: ' + t.name }); });
      P.ARENAS.forEach(function (a) { if (a.rank > 1) road.push({ r: a.rank, txt: 'Arena: ' + a.name }); });
      P.MUTATORS.forEach(function (m) { road.push({ r: m.rank, txt: 'Mutator: ' + m.name }); });
      road.sort(function (a, b) { return a.r - b.r; });
      var rl = h('div', { class: 'kdh-list' }), cur = P.rank();
      road.forEach(function (x) {
        rl.appendChild(h('div', { class: 'kdh-li ' + (cur >= x.r ? 'done' : 'todo') }, [
          P.perkIcon ? h('div', { class: 'kdh-licon', html: P.perkIcon('medal') }) : null,
          h('div', { class: 'nm', text: 'Rank ' + x.r }), h('div', { class: 'sm', text: x.txt })
        ]));
      });
      el.appendChild(rl);
    }

    // ---- Records tab
    function renderRecords(el) {
      var st = s.stats;
      el.appendChild(h('h3', { text: 'Career' }));
      var grid = h('div', { class: 'kdh-stat' });
      [['Runs', st.runs], ['Wins', st.wins], ['KOs', st.kos], ['Boss KOs', st.bossKOs],
       ['Waves cleared', st.wavesCleared], ['Stocks lost', st.stocksLost], ['Gears earned', st.gearsEarned]]
        .forEach(function (x) { grid.appendChild(h('div', {}, [h('b', { text: fmt(x[1]) }), h('span', { text: x[0] })])); });
      grid.appendChild(h('div', {}, [h('b', { text: fmtTime(st.playMs) }), h('span', { text: 'Time played' })]));
      el.appendChild(grid);

      el.appendChild(h('h3', { text: 'Recent runs' }));
      var list = h('div', { class: 'kdh-list' });
      if (!s.history.length) list.appendChild(h('div', { class: 'sm kdh-muted', text: 'No runs yet. Go launch something.' }));
      s.history.forEach(function (r) {
        var a = P.ARENAS.filter(function (x) { return x.id === r.arenaId; })[0];
        var d = P.DIFFICULTIES.filter(function (x) { return x.id === r.difficultyId; })[0];
        list.appendChild(h('div', { class: 'kdh-li ' + (r.won ? 'done' : 'todo') }, [
          h('div', {}, [
            h('div', { class: 'nm', text: (r.won ? 'Won ' : 'Lost on wave ' + (r.wavesCleared + 1) + ' ') + '· ' + (a ? a.name : r.arenaId) + ' · ' + (d ? d.name : '') + (r.quick ? ' · Quick Break' : '') }),
            h('div', { class: 'sm', text: new Date(r.at).toLocaleString() + (r.mutatorIds.length ? ' · ' + r.mutatorIds.length + ' mutator(s)' : '') + ' · ' + r.kos + ' KOs' })
          ]),
          h('div', { class: 'rt' }, [r.won ? starsEl(r.stars) : null, gls('gear', String(r.gears))])
        ]));
      });
      el.appendChild(list);

      el.appendChild(h('h3', { text: 'Save code' }));
      el.appendChild(h('div', { class: 'sm kdh-muted', style: 'margin-bottom:6px',
        text: 'Progress saves in this browser automatically. To move it to another browser or computer, copy your save code and import it there.' }));
      var box = h('textarea', { class: 'kdh-code', spellcheck: 'false', style: 'width:100%;height:70px;padding:8px;font:11px monospace;word-break:break-all', placeholder: 'Paste a save code (starts with KD1-) to import' });
      el.appendChild(box);
      el.appendChild(h('div', { style: 'display:flex;gap:8px;margin-top:8px;flex-wrap:wrap' }, [
        h('button', { class: 'kdh-btn sm', text: 'Copy my save code', onclick: function () {
          box.value = P.exportSave(); box.select();
          var done = function () { toast('Save code copied'); };
          if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(box.value).then(done, function () { document.execCommand('copy'); done(); });
          else { document.execCommand('copy'); done(); }
        } }),
        h('button', { class: 'kdh-btn alt sm', text: 'Import code', onclick: function (e) {
          var btn = e.currentTarget;
          if (!box.value.trim()) { toast('Paste a code first'); return; }
          if (!btn.dataset.armed) { btn.dataset.armed = '1'; btn.textContent = 'Replace current progress?'; return; }
          var r = P.importSave(box.value);
          if (r.ok) { toast('Save imported'); render(); } else { toast(r.error); btn.dataset.armed = ''; btn.textContent = 'Import code'; }
        } }),
        h('button', { class: 'kdh-btn alt sm danger', style: 'margin-left:auto', text: 'Reset progress', onclick: function (e) {
          var btn = e.currentTarget;
          if (btn.dataset.armed) { P.resetSave(); toast('Progress reset'); render(); }
          else { btn.dataset.armed = '1'; btn.textContent = 'Click again to wipe everything'; }
        } })
      ]));
    }

    hub = { root: root, render: render };
    render();
    return hub;
  }

  // Tiny ink sketch per arena (platforms and two little towers), drawn like a
  // map plate in a field guide so cards aren't just colored boxes.
  function arenaArt(id, color) {
    var c = document.createElement('canvas');
    var S = 2;
    c.width = 200 * S; c.height = 46 * S;
    c.style.cssText = 'width:100%;height:100%;display:block';
    var x = c.getContext('2d');
    x.scale(S, S);
    var plats = [];
    if (id === 'flat') plats.push([20, 28, 160]);
    else if (id === 'pits') plats.push([15, 28, 50], [80, 28, 40], [135, 28, 50]);
    else if (id === 'moving') plats.push([15, 30, 55], [130, 30, 55], [80, 16, 40, 1]);
    else {
      // story worlds: a few islands whose layout is seeded by the id
      var seed = 0;
      for (var i = 0; i < id.length; i++) seed = (seed * 31 + id.charCodeAt(i)) >>> 0;
      var px = 12;
      while (px < 185) {
        seed = (seed * 1103515245 + 12345) >>> 0;
        var w = 25 + (seed % 45), y = 22 + ((seed >> 8) % 12);
        plats.push([px, y, Math.min(w, 188 - px)]);
        px += w + 8 + ((seed >> 4) % 14);
      }
    }
    x.lineJoin = 'round'; x.lineCap = 'round';
    // faint hatching for the drop below
    x.strokeStyle = 'rgba(59,38,22,.16)'; x.lineWidth = 1;
    for (var hx = -40; hx < 220; hx += 7) { x.beginPath(); x.moveTo(hx, 46); x.lineTo(hx + 20, 36); x.stroke(); }
    plats.forEach(function (p) {
      var px0 = p[0], py = p[1], pw = p[2];
      // underside wedge, then the top slab: flat cel shading with an ink line
      x.fillStyle = 'rgba(59,38,22,.28)';
      x.beginPath(); x.moveTo(px0 + 3, py + 6); x.lineTo(px0 + pw - 3, py + 6); x.lineTo(px0 + pw * 0.6, py + 13); x.lineTo(px0 + pw * 0.35, py + 12); x.closePath(); x.fill();
      x.fillStyle = color; x.strokeStyle = '#2a1a10'; x.lineWidth = 1.6;
      x.beginPath(); x.rect(px0, py, pw, 6); x.fill(); x.stroke();
      x.fillStyle = 'rgba(255,255,255,.35)'; x.fillRect(px0 + 1, py + 1, pw - 2, 1.6);
      if (p[3]) { x.setLineDash([2, 3]); x.beginPath(); x.moveTo(px0 - 8, py + 3); x.lineTo(px0 - 2, py + 3); x.moveTo(px0 + pw + 2, py + 3); x.lineTo(px0 + pw + 8, py + 3); x.stroke(); x.setLineDash([]); }
    });
    // two little living towers standing guard
    function tower(tx, base) {
      x.fillStyle = '#efe2c4'; x.strokeStyle = '#2a1a10'; x.lineWidth = 1.4;
      x.beginPath(); x.rect(tx - 4, base - 11, 8, 11); x.fill(); x.stroke();
      x.fillStyle = color; x.beginPath(); x.moveTo(tx - 6, base - 11); x.lineTo(tx, base - 19); x.lineTo(tx + 6, base - 11); x.closePath(); x.fill(); x.stroke();
      x.fillStyle = '#2a1a10'; x.fillRect(tx - 1, base - 7, 2, 3);
    }
    function topAt(tx) {
      for (var i = 0; i < plats.length; i++) if (tx >= plats[i][0] && tx <= plats[i][0] + plats[i][2]) return plats[i][1];
      return null;
    }
    [40, 160].forEach(function (tx) { var t = topAt(tx); if (t === null) { tx = tx < 100 ? plats[0][0] + 8 : plats[plats.length - 1][0] + plats[plats.length - 1][2] - 8; t = topAt(tx); } if (t !== null) tower(tx, t); });
    return c;
  }

  function closeHub() {
    if (hub) { hub.root.remove(); hub = null; }
  }

  // ---------------------------------------------------------- run summary

  function showRunSummary(res, onDone) {
    injectCSS();
    var r = res.run;
    var arena = P.ARENAS.filter(function (a) { return a.id === r.arenaId; })[0];
    var diff = P.DIFFICULTIES.filter(function (d) { return d.id === r.difficultyId; })[0];
    var wrap = h('div', { class: 'kds' });
    var roll = h('div', { class: 'kds-roll' });   // the scroll's wooden rollers (world skin)
    var box = h('div', { class: 'kds-box' });
    roll.appendChild(box);
    wrap.appendChild(roll);

    box.appendChild(h('div', { class: 'kds-h ' + (r.won ? 'win' : 'lose'), text: r.won ? 'VICTORY' : 'KNOCKED OUT' }));
    box.appendChild(h('div', { class: 'kds-sub', text: (arena ? arena.name : '') + ' · ' + (diff ? diff.name : '') +
      (r.won ? '' : ' · fell on wave ' + Math.min(r.wavesCleared + 1, r.totalWaves)) }));

    var stars = h('div', { class: 'kds-stars', style: r.story ? 'display:none' : '' });
    for (var i = 0; i < 3; i++) stars.appendChild(h('i', { class: i < res.stars ? 'on' : '', style: 'animation-delay:' + (0.55 + i * 0.22) + 's', html: global.KD && global.KD.Glyph ? global.KD.Glyph(i < res.stars ? 'star' : 'starOff') : '★' }));
    box.appendChild(stars);
    if (r.won && !r.story) box.appendChild(h('div', { class: 'kds-sub', style: 'font-size:12px',
      text: res.stars === 3 ? 'Flawless: no stocks lost' : res.stars === 2 ? 'Lose fewer stocks for 3 stars' : 'Lose fewer stocks for more stars' }));

    function row(k, v) { box.appendChild(h('div', { class: 'kds-row' }, [h('span', { text: k }), h('b', { text: v })])); }
    row('Waves cleared', r.wavesCleared + ' / ' + r.totalWaves + (res.newBestWave ? '  (new best)' : ''));
    row('KOs', fmt(r.kos) + (r.bossKOs ? '  (' + r.bossKOs + ' boss)' : ''));
    row('Stocks lost', String(r.stocksLost));
    if (r.timeMs) row('Time', fmtTime(r.timeMs));
    row('Gears', '+' + fmt(res.gears) + (res.bonusGears ? '  +' + fmt(res.bonusGears) + ' challenges' : ''));
    row('XP', '+' + fmt(res.xp));

    var ra = res.rankAfter, rb = res.rankBefore;
    box.appendChild(h('div', { class: 'kds-rank', style: 'text-align:left;margin-top:10px;font-weight:700',
      text: ra.rank > rb.rank ? 'RANK UP! ' + rb.rank + ' → ' + ra.rank : 'Rank ' + ra.rank }));
    var bar = h('i');
    box.appendChild(h('div', { class: 'kds-xp' }, [bar]));
    bar.style.width = (ra.rank > rb.rank ? 0 : rb.max ? 100 : 100 * rb.into / rb.need) + '%';
    setTimeout(function () { bar.style.width = (ra.max ? 100 : 100 * ra.into / ra.need) + '%'; }, 400);

    res.unlocked.forEach(function (u) { box.appendChild(h('div', { class: 'kds-new', html: '<b>NEW</b> ' + u })); });
    res.challenges.forEach(function (c) {
      box.appendChild(h('div', { class: 'kds-new', html: '<b>CHALLENGE</b> ' + c.name + (c.gears ? ' · ' + gl('gear') + ' ' + c.gears : '') }));
    });

    var btn = h('button', { class: 'kdh-btn', style: 'margin-top:16px;width:100%', text: 'Continue', onclick: function () {
      wrap.remove();
      if (onDone) onDone(res);
    } });
    box.appendChild(btn);
    document.body.appendChild(wrap);
    setTimeout(function () { btn.focus(); }, 50);
    return wrap;
  }

  P.on('unlock', function (k) { /* toast only when the hub is open; summary lists them otherwise */ if (hub) toast('Unlocked ' + P.nameForKey(k)); });

  P.openHub = openHub;
  P.closeHub = closeHub;
  P.isHubOpen = function () { return !!hub; };
  P.refreshHub = function () { if (hub) hub.render(); };
  P.showRunSummary = showRunSummary;
})(typeof window !== 'undefined' ? window : globalThis);

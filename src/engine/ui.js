/* Knockout Defense: UI, input, main loop, pause and boss key. */
(function () {
  'use strict';
  const KD = window.KD;
  const Game = KD.Game;
  const UI = (KD.UI = {});
  const $ = (sel, el) => (el || document).querySelector(sel);
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  let root, stage, side, overlayEl, bossEl, mouse = null, lastSideKey = '';

  // ---------- layout ----------
  function fit() {
    const sw = window.innerWidth, sh = window.innerHeight;
    const s = Math.min(sw / root.offsetWidth, sh / root.offsetHeight);
    root.style.transform = 'translate(-50%, -50%) scale(' + s + ')';
  }

  UI.init = function () {
    root = $('#kd-root');
    stage = $('#kd-stage');
    side = $('#kd-side');
    overlayEl = $('#kd-overlay');
    bossEl = $('#kd-bosskey');
    try { KD.Render.init(stage); }
    catch (err) {
      stage.innerHTML = '<div class="kd-error">Could not start 3D graphics (WebGL). Try another browser.<br>' + esc(err.message) + '</div>';
      throw err;
    }
    window.addEventListener('resize', fit);
    fit();
    bindInput();
    requestAnimationFrame(loop);
    UI.title();
  };

  // ---------- screens ----------
  // The game opens on the story overworld (src/overworld.js). Free play, perks,
  // records and save codes live in the hub (src/hub.js), reached from the map.
  // After a run you go back to where you came from: story runs to the map,
  // free-play runs to the hub.
  let lastMode = 'map';
  const hasMap = () => !!(KD.Overworld && KD.Story && KD.StoryData);
  const hasHub = () => !!(window.Progress && Progress.openHub);

  UI.title = function (mode) {
    Game.quit();
    side.innerHTML = '';
    hideOverlay();
    mode = mode || lastMode;
    if (mode === 'hub' && UI.openHub('play')) return;
    if (UI.openMap()) return;
    if (UI.openHub('play')) return;
    legacyTitle();
  };

  UI.openMap = function () {
    if (!hasMap()) return false;
    if (hasHub() && Progress.closeHub) Progress.closeHub();
    lastMode = 'map';
    return KD.Overworld.open({
      onPlayStage: UI.playStage,
      onFreePlay: () => UI.openHub('play'),
      onHub: (tab) => UI.openHub(tab),
    });
  };

  UI.openHub = function (tab) {
    if (!hasHub()) return false;
    if (KD.Overworld) KD.Overworld.close();
    const back = hasMap() ? () => { Progress.closeHub(); UI.title('map'); } : null;
    Progress.openHub(document.body, {
      tab: tab || 'play',
      onBack: back,
      onCampaign: back || undefined,
      onPlay: (arenaId, difficultyId, mutatorIds, extra) => UI.startRun(arenaId, difficultyId, mutatorIds, { quick: !!(extra && extra.quick) }),
    });
    return true;
  };

  UI.playStage = function (stageId) {
    KD.Story.selectStage(stageId);
    const cfg = KD.Story.stageConfig(stageId);
    if (!cfg) return;
    UI.startRun(cfg.arenaId, cfg.difficultyId || 'normal', cfg.mutatorIds || [], { story: cfg, waves: cfg.waves });
  };

  // Old title card, only used when neither the map nor the hub is loaded.
  function legacyTitle() {
    const arenas = Object.values(KD.ARENAS);
    showOverlay(
      '<div class="kd-panel kd-title"><h1>KNOCKOUT<br><span>DEFENSE</span></h1>' +
      '<p class="kd-sub">Build their damage %. Launch them off the stage.</p>' +
      (KD.Story && KD.Story.openCampaign ? '<button class="kd-btn kd-big" data-act="campaign">Campaign</button>' : '') +
      '<div class="kd-label">Free play</div>' +
      arenas.map((a) => '<button class="kd-btn" data-arena="' + a.id + '">' + esc(a.name) + '</button>').join('') +
      settingsHtml() +
      '<p class="kd-keys">Space/P pause &middot; B boss key &middot; N next wave &middot; F speed &middot; 1-9 build &middot; Esc cancel</p></div>',
      (el) => {
        el.addEventListener('click', (ev) => {
          const b = ev.target.closest('button');
          if (!b) return;
          if (b.dataset.arena) { hideOverlay(); UI.startRun(b.dataset.arena, 'normal', []); }
          if (b.dataset.act === 'campaign') { hideOverlay(); KD.Story.openCampaign((cfg) => UI.startRun(cfg.arenaId, cfg.difficultyId || 'normal', cfg.mutatorIds || [], { story: cfg, waves: cfg.waves })); }
          settingsClick(b);
        });
      }
    );
  }

  function settingsHtml() {
    const s = KD.settings;
    return '<div class="kd-settings">' +
      '<button class="kd-btn kd-small" data-set="sound">Sound: ' + (s.sound ? 'on' : 'off') + '</button>' +
      '<button class="kd-btn kd-small" data-set="shake">Screen shake: ' + (s.shake ? 'on' : 'off') + '</button>' +
      '<button class="kd-btn kd-small" data-set="autoStart">Auto next wave: ' + (s.autoStart ? 'on' : 'off') + '</button>' +
      '<button class="kd-btn kd-small" data-set="skipLulls" title="Fast-forward while enemies are still walking up to your strikers">Skip quiet stretches: ' + (s.skipLulls ? 'on' : 'off') + '</button></div>';
  }
  function settingsClick(b) {
    const k = b.dataset.set;
    if (!k) return;
    if (k === 'sound' && KD.Audio) KD.Audio.setOn(!KD.settings.sound);
    else { KD.settings[k] = !KD.settings[k]; KD.saveSettings(); }
    b.textContent = b.textContent.replace(/: .*/, ': ' + (KD.settings[k] ? 'on' : 'off'));
  }
  UI.settingsHtml = settingsHtml;
  UI.settingsClick = settingsClick;

  UI.startRun = function (arenaId, difficultyId, mutatorIds, opts) {
    hideOverlay();
    if (KD.Overworld) KD.Overworld.close();
    const o = Object.assign({}, opts || {});
    const stageId = (o.story && o.story.stageId) || null;
    // Story hooks follow the stage being played; free play has none.
    if (KD.Story && KD.Story.selectStage) KD.Story.selectStage(stageId);
    lastMode = stageId || !hasHub() ? 'map' : 'hub';
    if (!o.resume && window.Progress && Progress.loadRunState) {
      try {
        const s = Progress.loadRunState();
        if (s && s.v === 1 && (stageId ? s.stageId === stageId : !s.stageId && s.arenaId === arenaId && s.difficultyId === difficultyId && !!s.quick === !!o.quick)) o.resume = s;
      } catch (e) { /* ignore */ }
    }
    Game.start(arenaId, difficultyId, mutatorIds, o);
  };

  UI.onRunStart = function () { lastSideKey = ''; renderSide(true); };

  UI.onRunEnd = function (G, summary) {
    const finish = () => {
      if (window.Progress && Progress.recordRun && Progress.showRunSummary) {
        let res = null;
        try { res = Progress.recordRun(summary); } catch (e) { console.error(e); }
        Progress.showRunSummary(res, () => UI.title());
        return;
      }
      showOverlay(
        '<div class="kd-panel"><h2>' + (summary.won ? 'Stage clear!' : 'Out of stocks') + '</h2>' +
        '<p>Waves ' + summary.wavesCleared + '/' + summary.totalWaves + ' &middot; KOs ' + summary.kos + ' &middot; Stocks lost ' + summary.stocksLost + '</p>' +
        '<button class="kd-btn" data-act="retry">Play again</button><button class="kd-btn" data-act="menu">Menu</button></div>',
        (el) => el.addEventListener('click', (ev) => {
          const b = ev.target.closest('button'); if (!b) return;
          hideOverlay();
          if (b.dataset.act === 'retry') UI.startRun(G.arenaId, G.difficultyId, G.mutatorIds, runOpts(G));
          else UI.title();
        })
      );
    };
    // let the story's end scene (if any) finish first
    const wait = () => (G.blocked ? setTimeout(wait, 200) : finish());
    setTimeout(wait, 600);
  };

  // Same stage again (keeps story stages story stages).
  function runOpts(G) {
    if (!G.story) return { quick: !!G.quick };
    const cfg = KD.Story && KD.Story.stageConfig ? KD.Story.stageConfig(G.story.stageId) || G.story : G.story;
    return { story: cfg, waves: cfg.waves };
  }

  // ---------- overlay helpers ----------
  function showOverlay(html, bind) {
    overlayEl.innerHTML = html;
    overlayEl.classList.add('on');
    if (bind) bind(overlayEl.firstElementChild);
  }
  function hideOverlay() { overlayEl.classList.remove('on'); overlayEl.innerHTML = ''; }
  UI.showOverlay = showOverlay;
  UI.hideOverlay = hideOverlay;

  // ---------- pause and boss key ----------
  UI.pause = function (on) {
    const G = Game.state();
    if (!G || G.over) return;
    G.paused = on === undefined ? !G.paused : on;
    if (KD.Audio) KD.Audio.hush(G.paused || document.hidden);
    if (G.paused) {
      showOverlay('<div class="kd-panel kd-pause"><h2>Paused</h2>' +
        '<p class="kd-sub">' + esc((G.story && G.story.title) || (KD.ARENAS[G.arenaId] && KD.ARENAS[G.arenaId].name) || '') + ' &middot; wave ' + Math.min(G.wave + 1, G.waves.length) + ' of ' + G.waves.length + '</p>' +
        '<button class="kd-btn kd-big" data-act="resume">Resume</button>' +
        '<button class="kd-btn" data-act="restart">Restart stage</button>' +
        '<button class="kd-btn" data-act="quit">' + (G.story && hasMap() ? 'Back to the map' : 'Quit to menu') + '</button>' + settingsHtml() + '</div>',
      (el) => el.addEventListener('click', (ev) => {
        const b = ev.target.closest('button'); if (!b) return;
        if (b.dataset.act === 'resume') UI.pause(false);
        if (b.dataset.act === 'restart') { if (window.Progress && Progress.clearRunState) Progress.clearRunState(); UI.startRun(G.arenaId, G.difficultyId, G.mutatorIds, runOpts(G)); }
        if (b.dataset.act === 'quit') { hideOverlay(); UI.title(); }
        settingsClick(b);
      }));
    } else hideOverlay();
  };

  UI.bossKey = function (on) {
    const showing = bossEl.classList.contains('on');
    on = on === undefined ? !showing : on;
    const G = Game.state();
    if (on) {
      if (G && !G.over && !G.paused) UI.pause(true);
      if (G) G.bossKey = true;
      if (KD.Audio) KD.Audio.hush(true);
      bossEl.classList.add('on');
      bossEl.scrollTop = 0;
      document.querySelectorAll('audio,video').forEach((m) => m.pause());
      document.title = 'Facial aesthetics trends \u2013 research notes';
    } else {
      bossEl.classList.remove('on');
      if (G) G.bossKey = false;
      document.title = 'Knockout Defense';
    }
    if (on !== showing) document.dispatchEvent(new CustomEvent('kd:bosskey', { detail: { on } }));
  };

  // ---------- side panel ----------
  function towerList(G) {
    return (G.cfg.towers || []).filter((id) => KD.TOWERS[id]);
  }
  function renderSide(force) {
    const G = Game.state();
    if (!G || G.over) return;
    const sel = G.selected;
    const key = [KD.settings.sound, (G.boons || []).length, G.coins, G.stocks, G.wave, G.phase, Game.canCallEarly(), G.speed, G.placing, sel && sel.id, sel && sel.level, sel && sel.targeting, sel && sel.def && sel.def.name, sel && JSON.stringify(sel.data)].join('|');
    if (!force && key === lastSideKey) return;
    lastSideKey = key;
    const w = G.waves[G.wave];
    const towers = towerList(G);
    let html = '<div class="kd-hud">' +
      '<div class="kd-row"><span class="kd-coins' + (KD.Glyph ? ' g' : '') + '" title="Coins">' + (KD.Glyph ? KD.Glyph('coin') : '') + Math.floor(G.coins) + '</span>' + stocksHtml(G) + '</div>' +
      '<div class="kd-wave">' + (G.quick ? '<span class="kd-quick" title="Quick Break: 6 waves">' + (KD.Glyph ? KD.Glyph('cup') : '') + '</span>' : '') + 'Wave ' + Math.min(G.wave + 1, G.waves.length) + ' / ' + G.waves.length + (w && w.name && !/^Wave \d+$/.test(w.name) ? ' &middot; ' + esc(w.name) : '') + '</div>' +
      (w && w.modifiers && w.modifiers.length ? '<div class="kd-mods">' + w.modifiers.map((m) => '<span>' + esc((KD.WAVE_MODS && KD.WAVE_MODS[m] && KD.WAVE_MODS[m].name) || m) + '</span>').join('') + '</div>' : '') +
      '<div class="kd-row kd-ctrl">' +
      (Game.canCallEarly()
        ? '<button class="kd-btn kd-go kd-rush" data-act="wave" title="Send the next wave now for bonus coins">Rush next +' + Game.earlyBonus() + ' (N)</button>'
        : '<button class="kd-btn kd-go" data-act="wave" title="Start the next wave (N)" ' + (G.phase !== 'build' ? 'disabled' : '') + '>' + (G.phase === 'build' ? 'Start wave' : 'Fighting...') + '</button>') +
      '<button class="kd-btn kd-small" data-act="speed">' + G.speed + 'x</button>' +
      '<button class="kd-btn kd-small" data-act="pause" title="Pause (Space)">' + (KD.Glyph ? KD.Glyph('pause') : 'II') + '</button>' +
      '<button class="kd-btn kd-small kd-snd' + (KD.settings.sound ? ' on' : '') + '" data-act="sound" title="Sound ' + (KD.settings.sound ? 'on' : 'off') + ' (M)">' +
      (KD.Glyph ? KD.Glyph(KD.settings.sound ? 'speaker' : 'speakerOff') : (KD.settings.sound ? '♪' : '×')) + '</button></div>' +
      (KD.Boons && KD.Boons.sideHtml ? KD.Boons.sideHtml(G) : '') + '</div>';
    html += '<div class="kd-build">' + towers.map((id, i) => {
      const d = KD.TOWERS[id], cost = Game.towerCost(id);
      return '<button class="kd-tower' + (G.placing === id ? ' on' : '') + (G.coins < cost ? ' poor' : '') + '" data-build="' + id + '" title="' + esc(d.desc || '') + '">' +
        '<i style="background:' + esc(d.color || '#999') + '"></i><b>' + esc(d.name || id) + '</b><span>' + cost + '</span><kbd>' + (i < 9 ? i + 1 : '') + '</kbd></button>';
    }).join('') + '</div>';
    if (KD.Stage && KD.Stage.sideHtml) { try { html += KD.Stage.sideHtml(G) || ''; } catch (err) { console.error(err); } }
    html += '<div class="kd-sel">' + (sel ? selPanel(G, sel) : '<p class="kd-hint">Pick a striker, then click the ground beside the path. Click a striker to upgrade it.</p>') + '</div>';
    side.innerHTML = html;
  }

  // Stocks are the Keeper's lantern flames: lit ones left, snuffed ones lost.
  function stocksHtml(G) {
    const on = Math.max(0, G.stocks), off = Math.max(0, G.maxStocks - G.stocks);
    if (!KD.Glyph) return '<span class="kd-stocks">' + '&#9679;'.repeat(on) + '<i>' + '&#9675;'.repeat(off) + '</i></span>';
    return '<span class="kd-stocks g" title="Stocks: ' + on + ' left">' + KD.Glyph('flame').repeat(on) + '<i>' + KD.Glyph('flameOut').repeat(off) + '</i></span>';
  }

  let panelClick = null;
  function selPanel(G, t) {
    panelClick = null;
    if (KD.TowerAI && KD.TowerAI.panel) {
      try {
        const p = KD.TowerAI.panel(t, G.ctx);
        if (p && p.html) { panelClick = p.onClick; return p.html + '<button class="kd-btn kd-small kd-sell" data-act="sell">Sell (' + Math.floor(t.spent * Math.min(1, G.mods.sellRefund)) + ')</button>'; }
      } catch (err) { console.error('[KD] TowerAI.panel failed', err); }
    }
    const up = Math.round(t.def.cost * 0.75 * t.level * G.mods.costMult);
    const modes = ['first', 'last', 'percent', 'heavy', 'close'];
    return '<h3>' + esc(t.def.name) + ' <small>Lv ' + t.level + '</small></h3>' +
      '<p class="kd-desc">' + esc(t.def.desc || '') + '</p>' +
      '<div class="kd-stats">Dmg ' + Game.towerStat(t, 'damage').toFixed(1) + ' &middot; KB ' + Math.round(Game.towerStat(t, 'kbGrowth')) + ' &middot; Range ' + Math.round(Game.towerStat(t, 'range')) + '</div>' +
      '<div class="kd-label">Target</div><div class="kd-modes">' + modes.map((m) => '<button class="kd-btn kd-small' + (t.targeting === m ? ' on' : '') + '" data-target="' + m + '">' + m + '</button>').join('') + '</div>' +
      (t.level < 3 ? '<button class="kd-btn" data-act="upgrade" ' + (G.coins < up ? 'disabled' : '') + '>Upgrade (' + up + ')</button>' : '<p class="kd-hint">Max level</p>') +
      '<button class="kd-btn kd-small kd-sell" data-act="sell">Sell (' + Math.floor(t.spent * Math.min(1, G.mods.sellRefund)) + ')</button>';
  }

  function defaultUpgrade(G, t) {
    const up = Math.round(t.def.cost * 0.75 * t.level * G.mods.costMult);
    if (t.level >= 3 || G.coins < up) return;
    G.coins -= up; t.spent += up; t.level++;
    t.mult.damage *= 1.2; t.mult.kb *= 1.08; t.mult.cooldown *= 0.9; t.mult.range *= 1.05;
  }

  function sideClick(ev) {
    const G = Game.state();
    if (!G || G.over) return;
    const b = ev.target.closest('button');
    if (!b) return;
    if (b.dataset.build) { G.placing = G.placing === b.dataset.build ? null : b.dataset.build; G.selected = null; }
    else if (b.dataset.act === 'wave') Game.startWave();
    else if (b.dataset.act === 'speed') G.speed = G.speed >= 3 ? 1 : G.speed + 1;
    else if (b.dataset.act === 'pause') UI.pause(true);
    else if (b.dataset.act === 'sound') toggleSound();
    else if (b.dataset.act === 'sell' && G.selected) Game.sell(G.selected);
    else if (b.dataset.act === 'upgrade' && G.selected) defaultUpgrade(G, G.selected);
    else if (b.dataset.target && G.selected && !panelClick) G.selected.targeting = b.dataset.target;
    else if (panelClick && G.selected) {
      try { panelClick(b.dataset.kd || ev, G.selected, G.ctx); } catch (err) { console.error('[KD] panel click failed', err); }
    }
    renderSide(true);
  }

  function toggleSound() {
    if (KD.Audio) KD.Audio.toggle();
    else { KD.settings.sound = !KD.settings.sound; KD.saveSettings(); }
  }

  // ---------- input ----------
  function toSim(ev) {
    const c = KD.Render.canvas();
    const r = c.getBoundingClientRect();
    return KD.Render.screenToSim(ev.clientX - r.left, ev.clientY - r.top, r.width, r.height);
  }
  function bindInput() {
    const c = KD.Render.canvas();
    c.addEventListener('mousemove', (ev) => { mouse = toSim(ev); });
    c.addEventListener('mouseleave', () => { mouse = null; });
    c.addEventListener('contextmenu', (ev) => { ev.preventDefault(); const G = Game.state(); if (G) { G.placing = null; G.selected = null; } });
    c.addEventListener('click', (ev) => {
      const G = Game.state();
      if (!G || G.over) return;
      const p = toSim(ev);
      if (!p) return;
      if (G.placing) {
        const t = Game.place(G.placing, p.x, p.y);
        if (t && !ev.shiftKey) G.placing = null;
      } else {
        let best = null, bd = 24;
        for (const t of G.towers) { const d = KD.dist(p.x, p.y, t.x, t.y); if (d < bd) { bd = d; best = t; } }
        G.selected = best;
      }
      renderSide(true);
    });
    side.addEventListener('click', sideClick);

    document.addEventListener('keydown', (ev) => {
      if (ev.target && /input|textarea|select/i.test(ev.target.tagName)) return;
      const k = ev.key.toLowerCase();
      if (k === 'b') { UI.bossKey(); ev.preventDefault(); return; }
      if (k === 'm' && !bossEl.classList.contains('on')) { toggleSound(); renderSide(true); return; }
      if (bossEl.classList.contains('on')) { if (k === 'escape') UI.bossKey(false); return; }
      const G = Game.state();
      if (!G || G.over || G.blocked) return;
      if (k === ' ' || k === 'p') { UI.pause(); ev.preventDefault(); return; }
      if (G.paused) { if (k === 'escape') UI.pause(false); return; }
      if (k === 'n' || k === 'enter') Game.startWave();
      else if (k === 'f') G.speed = G.speed >= 3 ? 1 : G.speed + 1;
      else if (k === 'escape') { G.placing = null; G.selected = null; }
      else if (k === 'x' && G.selected) Game.sell(G.selected);
      else if (/^[1-9]$/.test(k)) { const id = towerList(G)[+k - 1]; if (id) { G.placing = G.placing === id ? null : id; G.selected = null; } }
      else return;
      renderSide(true);
    });
    // auto-pause when the tab is hidden or the window loses focus
    // tabbing or clicking away hides the game behind the boss page (B brings it back, paused)
    document.addEventListener('visibilitychange', () => { if (document.hidden) UI.bossKey(true); });
    window.addEventListener('blur', () => UI.bossKey(true));
  }

  // ---------- main loop: fixed 60 Hz steps, render every animation frame ----------
  let last = performance.now(), acc = 0;
  const STEP = 1000 / KD.FPS;
  function loop(now) {
    acc += Math.min(250, now - last);
    last = now;
    const G = Game.state();
    while (acc >= STEP) {
      acc -= STEP;
      if (Game.isRunning()) { const n = G.lull && KD.settings.skipLulls ? Math.max(G.speed, 3) : G.speed; for (let i = 0; i < n && !G.over; i++) Game.step(); }
    }
    KD.Render.draw(G && !G.over ? G : G, { mouse });
    if (G && !G.over) renderSide(false);
    requestAnimationFrame(loop);
  }
})();

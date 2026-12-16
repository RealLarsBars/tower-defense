// Knockout Defense: story campaign runner (KD.Story).
//
// Needs src/story-data.js loaded first. No other dependencies; draws its own
// DOM overlays inside #kd-root (falls back to <body>).
//
// Engine contract (proposed by the core engine thread):
//   KD.Story.onEvent(name, data, done)  engine pauses until done() is called
//     'runStart'  {arenaId, difficultyId}   plays the selected stage's intro
//     'waveStart' {wave, total}             shows a non-blocking bark, done() right away
//     'bossSpawn' {enemy}                   plays the boss intro
//     'bossPhase' {phase}                   optional, plays mid-fight boss lines
//     'runEnd'    {won, arenaId, stocksLeft, stats} plays outro/defeat, saves stars and unlocks
//
// Campaign menu:
//   KD.Story.openCampaign(onPick)   shows chapter/stage select; onPick(config)
//   KD.Story.stageConfig(id)        { stageId, arenaId, theme, themeColors, waves, enemies, modifiers,
//                                     boss, bossData, perks, unlockedTowers, goal, endless }
//   KD.Story.selectStage(id)        set the stage the next run uses (null = free play, no story)
//   KD.Story.unlockedTowers()       towers available from campaign progress
//   KD.Story.isOpen()               true while a blocking dialogue is showing
//   KD.Story.reset()                wipe campaign save

(function () {
  const KD = (window.KD = window.KD || {});
  const D = () => KD.StoryData;
  const SAVE_KEY = 'kd_story_v1';

  // ---------- save ----------
  function load() {
    try {
      const s = JSON.parse(localStorage.getItem(SAVE_KEY));
      if (s && typeof s === 'object') return { flags: s.flags || {}, stars: s.stars || {}, seen: s.seen || {} };
    } catch (e) { /* ignore */ }
    return { flags: {}, stars: {}, seen: {} };
  }
  let save = load();
  function persist() {
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) { /* ignore */ }
  }

  // ---------- stage helpers ----------
  function allStages() {
    const out = [];
    D().chapters.forEach((c) => c.stages.forEach((s) => out.push(Object.assign({ chapter: c }, s))));
    D().epilogue.stages.forEach((s) => out.push(Object.assign({ chapter: D().epilogue }, s)));
    return out;
  }
  function findStage(id) { return allStages().find((s) => s.id === id) || null; }
  function isCleared(id) { return (save.stars[id] || 0) > 0; }
  function isUnlocked(id) {
    const list = allStages();
    const i = list.findIndex((s) => s.id === id);
    if (i <= 0) return i === 0;
    return isCleared(list[i - 1].id);
  }
  function unlockedTowers() {
    const set = new Set();
    for (const s of allStages()) {
      if (!isUnlocked(s.id)) break;
      (s.unlocks || []).forEach((t) => set.add(t));
    }
    return Array.from(set);
  }
  function activePerks(stage) {
    return (stage.perks || []).filter((p) => !p.if || save.flags[p.if]);
  }
  function stageConfig(id) {
    const s = findStage(id);
    if (!s) return null;
    return {
      stageId: s.id,
      title: s.title,
      arenaId: s.arena,
      theme: s.theme || s.chapter.theme || null,
      themeColors: D().themes ? D().themes[s.theme || s.chapter.theme] || null : null,
      // Prefer the stage's hand-built wave list from src/waves.js when it is loaded.
      waves: (KD.WAVES && KD.WAVES.forStage && KD.WAVES.forStage[s.id]) || s.waves,
      endless: !!s.endless,
      enemies: (s.enemies || []).slice(),
      modifiers: (s.modifiers || []).slice(),
      boss: s.boss || null,
      bossData: s.boss ? D().bosses[s.boss] : null,
      perks: activePerks(s),
      unlockedTowers: unlockedTowers(),
      // every stage starts from an empty field, so later worlds start richer
      startCoinsBonus: s.endless ? 0 : 25 * Math.max(0, (parseInt(s.id, 10) || 1) - 1),
      // ...and their enemies are a little heavier, so the late game keeps some bite
      enemyWeightMult: s.endless ? 1 : 1 + 0.03 * Math.max(0, (parseInt(s.id, 10) || 1) - 1),
      goal: s.goal || '',
      bonus: s.bonus || null,
    };
  }

  let currentId = null;
  function selectStage(id) { currentId = id && findStage(id) ? id : null; return currentId; }
  function current() { return currentId ? findStage(currentId) : null; }

  // ---------- DOM ----------
  let styled = false;
  function injectStyle() {
    if (styled) return;
    styled = true;
    const css = `
.kds-overlay{position:absolute;inset:0;z-index:50;display:flex;align-items:flex-end;justify-content:center;
  background:linear-gradient(to top,rgba(5,8,20,.85),rgba(5,8,20,.25) 55%,rgba(5,8,20,0));font:16px/1.4 system-ui,sans-serif;color:#eef}
.kds-box{position:relative;width:min(860px,92%);margin-bottom:24px;background:#141a2e;border:2px solid #3a4670;border-radius:12px;
  padding:16px 18px 14px 96px;min-height:96px;box-shadow:0 8px 30px rgba(0,0,0,.5);cursor:pointer;user-select:none}
.kds-box.narr{padding-left:18px;font-style:italic;color:#cfd6f5;background:#0e1222}
.kds-port{position:absolute;left:16px;top:16px;width:64px;height:64px;border-radius:50%;display:flex;align-items:center;
  justify-content:center;font-weight:800;font-size:20px;color:#0b0e1a;border:3px solid rgba(255,255,255,.6)}
.kds-name{font-weight:700;margin-bottom:2px}.kds-title{font-weight:400;opacity:.6;font-size:13px;margin-left:8px}
.kds-hint{position:absolute;right:12px;bottom:6px;font-size:11px;opacity:.45}
.kds-choices{display:flex;flex-direction:column;gap:8px;margin-top:10px}
.kds-choices button{all:unset;cursor:pointer;padding:8px 12px;border-radius:8px;background:#232c4d;border:1px solid #4a5890}
.kds-choices button:hover,.kds-choices button.sel{background:#34407a;border-color:#8fa2ff}
.kds-bark{position:absolute;left:16px;bottom:16px;z-index:40;max-width:420px;display:flex;gap:10px;align-items:center;
  background:rgba(20,26,46,.92);border:1px solid #3a4670;border-radius:10px;padding:8px 12px;font:14px/1.35 system-ui,sans-serif;
  color:#eef;transition:opacity .4s;pointer-events:none}
.kds-bark .kds-port{position:static;width:34px;height:34px;font-size:12px;flex:none;border-width:2px}
.kds-menu{position:absolute;inset:0;z-index:60;background:#0b0e1a;color:#eef;font:15px/1.4 system-ui,sans-serif;overflow:auto;padding:20px 28px}
.kds-menu h1{margin:0 0 4px;font-size:26px}.kds-menu .sub{opacity:.6;margin-bottom:16px}
.kds-ch{margin:14px 0 6px;font-weight:700;font-size:18px}.kds-blurb{opacity:.65;font-size:13px;margin-bottom:8px}
.kds-stages{display:flex;flex-wrap:wrap;gap:10px}
.kds-stage{all:unset;cursor:pointer;width:250px;padding:10px 12px;border-radius:10px;background:#18203a;border:1px solid #33406a}
.kds-stage:hover{border-color:#8fa2ff}.kds-stage[disabled]{opacity:.35;cursor:not-allowed}
.kds-stage b{display:block}.kds-stage small{display:block;opacity:.7;margin-top:4px}
.kds-stars{color:#feca57;letter-spacing:2px}.kds-tip{margin-top:20px;opacity:.6;font-size:13px}
.kds-close{all:unset;cursor:pointer;position:absolute;right:20px;top:16px;padding:6px 12px;border-radius:8px;background:#232c4d}
`;
    const el = document.createElement('style');
    el.textContent = css;
    document.head.appendChild(el);
  }
  function root() {
    const r = document.getElementById('kd-root') || document.body;
    if (r !== document.body && getComputedStyle(r).position === 'static') r.style.position = 'relative';
    return r;
  }
  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function portrait(who) {
    const c = D().characters[who] || { initials: '?', color: '#888' };
    const p = el('div', 'kds-port', c.initials);
    p.style.background = c.color;
    return p;
  }

  // Lines filtered by flags, with choices kept in place.
  function visible(line) {
    if (line.bark) return false;
    if (line.if && !save.flags[line.if]) return false;
    if (line.ifNot && save.flags[line.ifNot]) return false;
    return true;
  }

  // ---------- blocking dialogue ----------
  let open = false;
  function play(sceneId, done) {
    const finish = typeof done === 'function' ? done : function () {};
    const scene = D().scenes[sceneId];
    if (!scene || open) { finish(); return; }
    injectStyle();
    open = true;
    save.seen[sceneId] = true;

    const queue = scene.filter(visible).slice();
    const overlay = el('div', 'kds-overlay');
    const box = el('div', 'kds-box');
    overlay.appendChild(box);
    root().appendChild(overlay);

    let typing = null; let fullText = ''; let textEl = null;
    let choiceButtons = null; let choiceSel = 0; let lastSpoken = '';

    function close() {
      open = false;
      document.removeEventListener('keydown', onKey, true);
      overlay.remove();
      persist();
      finish();
    }
    function stopTyping() {
      if (typing) { clearInterval(typing); typing = null; if (textEl) textEl.textContent = fullText; return true; }
      return false;
    }
    function render(line) {
      box.textContent = '';
      box.className = 'kds-box' + (line.narrate ? ' narr' : '');
      choiceButtons = null;
      if (line.who) {
        const c = D().characters[line.who] || { name: line.who };
        box.appendChild(portrait(line.who));
        const n = el('div', 'kds-name', c.name);
        n.style.color = c.color || '#fff';
        if (c.title) n.appendChild(el('span', 'kds-title', c.title));
        box.appendChild(n);
      }
      fullText = line.narrate || line.text || '';
      if (!line.choice) lastSpoken = fullText;
      textEl = el('div', 'kds-text', '');
      box.appendChild(textEl);
      box.appendChild(el('div', 'kds-hint', line.choice ? '↑↓ + Enter' : 'click / Enter · Esc skip'));
      // a real Skip button, so nobody has to know about Esc to get past a scene
      if (!line.choice) {
        const sk = el('button', 'kds-skip', 'Skip ▸▸');
        sk.title = 'Skip this scene (Esc)';
        sk.addEventListener('click', (ev) => { ev.stopPropagation(); skip(); });
        box.appendChild(sk);
      }
      if (line.choice) {
        box.className = 'kds-box';
        box.appendChild(portrait('keeper'));
        box.insertBefore(el('div', 'kds-name', 'Your answer'), textEl);
        textEl.textContent = lastSpoken;
        textEl.style.opacity = '.6';
        const wrap = el('div', 'kds-choices');
        choiceButtons = line.choice.map((opt, i) => {
          const b = el('button', '', opt.label);
          b.addEventListener('click', (ev) => { ev.stopPropagation(); pick(i); });
          wrap.appendChild(b);
          return b;
        });
        choiceSel = 0;
        markSel();
        box.appendChild(wrap);
        return;
      }
      let i = 0;
      typing = setInterval(() => {
        i += 2;
        textEl.textContent = fullText.slice(0, i);
        if (i >= fullText.length) stopTyping();
      }, 16);
    }
    function markSel() { choiceButtons.forEach((b, i) => b.classList.toggle('sel', i === choiceSel)); }
    function pick(i) {
      const opt = queue[0].choice[i];
      (opt.set || []).forEach((f) => { save.flags[f] = true; });
      persist();
      queue.shift();
      queue.unshift(...(opt.lines || []).filter(visible));
      next(true);
    }
    function next(fresh) {
      if (!fresh) {
        if (stopTyping()) return;
        if (choiceButtons) return;
        queue.shift();
      }
      if (!queue.length) { close(); return; }
      render(queue[0]);
    }
    function skip() {
      stopTyping();
      // Skip to the next choice (never auto-pick for the player), or close.
      while (queue.length && !queue[0].choice) queue.shift();
      if (!queue.length) close(); else render(queue[0]);
    }
    function onKey(e) {
      const k = e.key;
      if (k === 'b' || k === 'B') return; // let the boss key through
      e.stopPropagation(); e.preventDefault();
      if (choiceButtons) {
        if (k === 'ArrowUp' || k === 'w') { choiceSel = (choiceSel + choiceButtons.length - 1) % choiceButtons.length; markSel(); }
        else if (k === 'ArrowDown' || k === 's') { choiceSel = (choiceSel + 1) % choiceButtons.length; markSel(); }
        else if (k === 'Enter' || k === ' ') pick(choiceSel);
        else if (/^[1-4]$/.test(k) && +k <= choiceButtons.length) pick(+k - 1);
        return;
      }
      if (k === 'Escape') skip();
      else if (k === 'Enter' || k === ' ' || k === 'ArrowRight') next(false);
    }
    box.addEventListener('click', () => next(false));
    document.addEventListener('keydown', onKey, true);
    render(queue[0] || { narrate: '' });
    if (!queue.length) close();
  }

  // ---------- non-blocking bark ----------
  let barkEl = null; let barkTimer = null; const barkQueue = [];
  function bark(sceneId) {
    const scene = D().scenes[sceneId];
    if (!scene) return;
    const line = scene.find((l) => !l.bark && (!l.if || save.flags[l.if]) && (!l.ifNot || !save.flags[l.ifNot]));
    if (line) queueBark(line);
  }
  function queueBark(line) {
    barkQueue.push(line);
    if (!barkEl) showNextBark();
  }
  function showNextBark() {
    const line = barkQueue.shift();
    if (!line) { barkEl = null; return; }
    injectStyle();
    if (barkEl) barkEl.remove();
    clearTimeout(barkTimer);
    barkEl = el('div', 'kds-bark');
    if (line.who) barkEl.appendChild(portrait(line.who));
    barkEl.appendChild(el('div', '', line.text || line.narrate));
    root().appendChild(barkEl);
    const mine = barkEl;
    barkTimer = setTimeout(() => {
      mine.style.opacity = '0';
      setTimeout(() => { mine.remove(); showNextBark(); }, 450);
    }, 4500);
  }

  // Barks for enemies that the wave list debuts, and for mini-bosses.
  function waveBarks(stage, n) {
    const list = KD.WAVES && KD.WAVES.forStage && KD.WAVES.forStage[stage.id];
    const lines = D().enemyBarks || {};
    if (!list || !list[n - 1]) return;
    const types = (w) => (w.groups || []).map((g) => g.type);
    const debut = KD.WAVES.DEBUTS && KD.WAVES.DEBUTS[stage.id];
    if (debut && lines[debut] && types(list[n - 1]).includes(debut) &&
        !list.slice(0, n - 1).some((w) => types(w).includes(debut))) queueBark(lines[debut]);
    const mini = list[n - 1].mini;
    if (mini && lines[mini]) queueBark(lines[mini]);
  }

  // ---------- engine hook ----------
  // 1 star for winning, 1 for finishing with 2+ stocks, 1 for the stage bonus.
  function bonusMet(stage, data) {
    const b = stage.bonus; const st = data.stats;
    if (!b || !st || st[b.stat] == null) return (data.stocksLeft == null ? 4 : data.stocksLeft) >= 3;
    if (b.min != null && st[b.stat] < b.min) return false;
    if (b.max != null && st[b.stat] > b.max) return false;
    return true;
  }
  function starsFor(stage, data) {
    if (!data.won) return 0;
    const left = data.stocksLeft == null ? 4 : data.stocksLeft;
    return 1 + (left >= 2 ? 1 : 0) + (bonusMet(stage, data) ? 1 : 0);
  }
  function onEvent(name, data, done) {
    const cb = typeof done === 'function' ? done : function () {};
    const s = current();
    data = data || {};
    if (!s) { cb(); return; } // free play: no story
    switch (name) {
      case 'runStart':
        if (s.intro) play(s.intro, cb); else cb();
        return;
      case 'waveStart':
        if (s.barks && s.barks[data.wave]) bark(s.barks[data.wave]);
        waveBarks(s, data.wave);
        cb();
        return;
      case 'bossSpawn':
        if (s.bossIntro) play(s.bossIntro, cb); else cb();
        return;
      case 'bossPhase':
        if (s.bossPhases && s.bossPhases[data.phase]) play(s.bossPhases[data.phase], cb); else cb();
        return;
      case 'runEnd': {
        if (data.won) {
          save.stars[s.id] = Math.max(save.stars[s.id] || 0, starsFor(s, data));
          persist();
          if (s.outro) play(s.outro, cb); else cb();
        } else {
          const id = s.defeat && D().scenes[s.defeat] ? s.defeat : null;
          if (id) play(id, cb);
          else { D().scenes.__defeat = D().defeatGeneric; play('__defeat', cb); }
        }
        return;
      }
      default:
        cb();
    }
  }

  // ---------- campaign menu ----------
  function openCampaign(onPick, onClose) {
    injectStyle();
    const menu = el('div', 'kds-menu');
    menu.appendChild(el('h1', '', 'Campaign: The Ringworks'));
    menu.appendChild(el('div', 'sub', 'Hold the floating arenas. Find out what fell, and why it is climbing back.'));
    const closeBtn = el('button', 'kds-close', 'Back');
    closeBtn.addEventListener('click', () => { menu.remove(); if (onClose) onClose(); });
    menu.appendChild(closeBtn);

    const groups = D().chapters.concat([D().epilogue]);
    groups.forEach((c) => {
      const firstUnlocked = isUnlocked(c.stages[0].id);
      menu.appendChild(el('div', 'kds-ch', firstUnlocked ? c.title : c.title.replace(/:.*/, ': ???')));
      if (firstUnlocked && c.blurb) menu.appendChild(el('div', 'kds-blurb', c.blurb));
      const row = el('div', 'kds-stages');
      c.stages.forEach((s) => {
        const b = el('button', 'kds-stage');
        const ok = isUnlocked(s.id);
        b.disabled = !ok;
        b.appendChild(el('b', '', `${s.id}  ${ok ? s.title : 'Locked'}`));
        if (ok) {
          const st = save.stars[s.id] || 0;
          b.appendChild(el('span', 'kds-stars', '★'.repeat(st) + '☆'.repeat(3 - st)));
          b.appendChild(el('small', '', s.goal || ''));
          if (s.bonus) b.appendChild(el('small', '', '★ Bonus: ' + s.bonus.text));
          if (s.unlocks && s.unlocks.length) b.appendChild(el('small', '', 'New: ' + s.unlocks.join(', ')));
          b.addEventListener('click', () => {
            selectStage(s.id);
            menu.remove();
            if (onPick) onPick(stageConfig(s.id));
          });
        }
        row.appendChild(b);
      });
      menu.appendChild(row);
    });
    const tips = D().tips;
    menu.appendChild(el('div', 'kds-tip', 'Tip: ' + tips[Math.floor(Math.random() * tips.length)]));
    root().appendChild(menu);
    return menu;
  }

  KD.Story = {
    onEvent, play, bark, openCampaign, stageConfig, selectStage, current, unlockedTowers,
    isUnlocked, isOpen: () => open,
    flags: () => Object.assign({}, save.flags),
    stars: () => Object.assign({}, save.stars),
    reset() { save = { flags: {}, stars: {}, seen: {} }; persist(); currentId = null; },
    // Re-read the campaign save (after a save code import writes it).
    reload() { save = load(); },
    exportData() { return JSON.parse(JSON.stringify(save)); },
  };
})();

/* Knockout Defense: Boons, a pick of one run upgrade out of three between waves.
 *
 * Runs used to be decided in the first two or three waves; after that you
 * just kept buying. Boons put a real choice in the middle of every run: a few
 * times per run, after a wave clears, the Keeper lays out three cards and you
 * take one. Some are plain upgrades, some trade coins for power, and Pacts
 * (red seal) are strong with a cost attached.
 *
 * Engine contract (src/engine/game.js):
 *   KD.Boons.offer(G)       called at every wave clear; opens a pick when due
 *   KD.Boons.restore(G, ids) re-applies picks from a saved run
 *   G.boons                 ids picked this run (saved in snapshots)
 *   G.boonOffer             ids on the table while a pick is open (sim is blocked)
 *   KD.Boons.choose(id)     take a card (the bot harness uses this too)
 * Pick schedule: KD.Boons.schedule(n) -> wave numbers after which a pick opens.
 */
(function (root) {
  'use strict';
  var KD = (root.KD = root.KD || {});

  function num(v, d) { return typeof v === 'number' && isFinite(v) ? v : d; }

  // kind: 'up' (plain upgrade), 'coin' (economy), 'pact' (power with a price)
  // weight: how often it shows up. can(G): offered only when it makes sense.
  var LIST = [
    { id: 'heavyHands', name: 'Heavy Hands', glyph: 'fist', kind: 'up', weight: 10, stack: true,
      desc: 'All strikers launch 12% harder.', apply: function (G) { G.mods.kbMult *= 1.12; } },
    { id: 'quickStep', name: 'Quick Step', glyph: 'hourglass', kind: 'up', weight: 9, stack: true,
      desc: 'Strikers wind up 10% faster and recover 10% sooner.', apply: function (G) { G.mods.startupMult *= 0.9; G.mods.cooldownMult *= 0.9; } },
    { id: 'longReach', name: 'Long Reach', glyph: 'eye', kind: 'up', weight: 8, stack: true,
      desc: 'Striker range +10%.', apply: function (G) { G.mods.rangeMult *= 1.1; } },
    { id: 'sharpEdge', name: 'Sharp Edge', glyph: 'bolt', kind: 'up', weight: 8, stack: true,
      desc: 'Hits add 15% more damage %.', apply: function (G) { G.mods.dmgMult *= 1.15; } },
    { id: 'sweetSpot', name: 'Sweet Spot', glyph: 'target', kind: 'up', weight: 6, stack: true,
      desc: '+8% chance for a hit to launch 1.6x as far.', apply: function (G) { G.mods.critChance += 0.08; } },
    { id: 'edgeGuard', name: 'Edge Guard', glyph: 'cliff', kind: 'up', weight: 6,
      desc: 'Enemies over 100% take 25% more knockback.', apply: function (G) { G.mods.highPercentKbBonus += 0.25; } },
    { id: 'freshMoves', name: 'Fresh Moves', glyph: 'sprout', kind: 'up', weight: 5,
      desc: 'Repeated hits from one striker lose half as much power.', apply: function (G) { G.mods.staleDecayMult *= 0.5; } },
    { id: 'shieldCracker', name: 'Shield Cracker', glyph: 'shardBreak', kind: 'up', weight: 5,
      desc: 'Hits deal 60% more damage to shields.', apply: function (G) { G.mods.shieldDmgMult *= 1.6; } },
    { id: 'featherweights', name: 'Featherweights', glyph: 'feather', kind: 'up', weight: 6,
      desc: 'Enemies from the next wave on are 10% lighter.', apply: function (G) { G.cfg.enemy.weightMult *= 0.9; } },
    { id: 'warmUp', name: 'Warm-Up Round', glyph: 'flame2', kind: 'up', weight: 6,
      desc: 'Enemies arrive already at 15%.', apply: function (G) { G.cfg.enemy.startPercent += 15; } },

    { id: 'warChest', name: 'War Chest', glyph: 'bag', kind: 'coin', weight: 9, stack: true,
      desc: function (G) { return 'Take ' + warChest(G) + ' coins right now.'; },
      apply: function (G) { G.coins += warChest(G); } },
    { id: 'bounty', name: 'Bounty Board', glyph: 'coin', kind: 'coin', weight: 7, stack: true,
      desc: 'KOs pay 25% more coins.', apply: function (G) { G.mods.koCoinMult *= 1.25; } },
    { id: 'bulkOrder', name: 'Bulk Order', glyph: 'scroll', kind: 'coin', weight: 6,
      desc: 'Strikers and upgrades cost 12% less.', apply: function (G) { G.mods.costMult *= 0.88; } },
    { id: 'savings', name: 'Savings', glyph: 'gear', kind: 'coin', weight: 5,
      desc: 'Earn 5% interest on banked coins after each wave.', apply: function (G) { G.mods.interestRate += 0.05; } },
    { id: 'spareLantern', name: 'Spare Lantern', glyph: 'lantern', kind: 'up', weight: 5,
      can: function (G) { return G.stocks < G.maxStocks; },
      desc: 'Relight one lost stock.', apply: function (G) { G.stocks = Math.min(G.maxStocks, G.stocks + 1); } },

    // Pacts: strong, with a price. The price is part of the card.
    { id: 'reckless', name: 'Reckless', glyph: 'skull', kind: 'pact', weight: 4,
      can: function (G) { return G.stocks >= 2; },
      desc: 'Launch 30% harder. Snuff out one stock now.',
      apply: function (G) { G.mods.kbMult *= 1.3; G.stocks -= 1; G.stocksLost += 1; } },
    { id: 'hotMarket', name: 'Hot Market', glyph: 'bag', kind: 'pact', weight: 4,
      desc: function (G) { return 'Take ' + 2 * warChest(G) + ' coins now. Enemies walk 10% faster.'; },
      apply: function (G) { G.coins += 2 * warChest(G); G.cfg.enemy.speedMult *= 1.1; } },
    { id: 'heavyBag', name: 'Heavy Bag', glyph: 'anvil', kind: 'pact', weight: 4,
      desc: 'Enemies are 12% heavier, but every KO pays 50% more.',
      apply: function (G) { G.cfg.enemy.weightMult *= 1.12; G.mods.koCoinMult *= 1.5; } },
    { id: 'allIn', name: 'All In', glyph: 'scales', kind: 'pact', weight: 3,
      desc: 'Hits add 35% more damage %, but selling refunds nothing.',
      apply: function (G) { G.mods.dmgMult *= 1.35; G.mods.sellRefund = 0; } }
  ];
  var BY_ID = {};
  LIST.forEach(function (b) { BY_ID[b.id] = b; });

  function warChest(G) { return 70 + 18 * (G.wave || 0); }

  // After which waves (1-based) a pick opens: about one per three waves,
  // at most five, never after the last wave. 4 waves -> [2], 6 -> [2, 4],
  // 8 -> [3, 5], 10 -> [3, 5, 8], 20 -> [3, 7, 10, 13, 17].
  function schedule(n) {
    var m = Math.max(1, Math.min(5, Math.floor(n / 3)));
    var out = [];
    for (var k = 1; k <= m; k++) {
      var w = Math.round((n * k) / (m + 1));
      if (w >= 1 && w < n && out.indexOf(w) < 0) out.push(w);
    }
    return out;
  }

  function descOf(b, G) { return typeof b.desc === 'function' ? b.desc(G) : b.desc; }

  // Three distinct cards, weighted, at most one Pact, at least one non-coin.
  function draw(G, rng) {
    var taken = G.boons || [];
    var pool = LIST.filter(function (b) {
      if (!b.stack && taken.indexOf(b.id) >= 0) return false;
      return !b.can || b.can(G);
    });
    var out = [];
    var pacts = 0;
    while (out.length < 3 && pool.length) {
      var total = pool.reduce(function (t, b) { return t + b.weight; }, 0);
      var r = rng() * total, pick = pool[0];
      for (var i = 0; i < pool.length; i++) { r -= pool[i].weight; if (r <= 0) { pick = pool[i]; break; } }
      pool = pool.filter(function (b) { return b !== pick; });
      if (pick.kind === 'pact') { if (pacts) continue; pacts++; }
      out.push(pick.id);
    }
    if (out.every(function (id) { return BY_ID[id].kind === 'coin'; })) out[2] = 'heavyHands';
    return out;
  }

  var Boons = {
    LIST: LIST, BY_ID: BY_ID, schedule: schedule, draw: draw, disabled: false,

    offer: function (G) {
      // runs (src/run.js) draft blessings between fights instead
      if (Boons.disabled || !G || G.over || G.run) return false;
      G.boons = G.boons || [];
      if (schedule(G.waves.length).indexOf(G.wave) < 0) return false;
      var rng = G.rng || Math.random;
      G.boonOffer = draw(G, rng);
      if (!G.boonOffer.length) { G.boonOffer = null; return false; }
      G.blocked++;
      G.boonRun = G;
      if (KD.emit) KD.emit('boonOffer', { ids: G.boonOffer.slice(), wave: G.wave });
      render(G);
      return true;
    },

    choose: function (id) {
      var G = KD.Game && KD.Game.state && KD.Game.state();
      if (!G || !G.boonOffer || G.boonOffer.indexOf(id) < 0) return false;
      var b = BY_ID[id];
      try { b.apply(G); } catch (err) { console.error('[KD] boon failed', err); }
      G.boons.push(id);
      G.boonOffer = null;
      G.blocked = Math.max(0, G.blocked - 1);
      if (KD.emit) KD.emit('boonPicked', { id: id, wave: G.wave });
      if (KD.Audio && KD.Audio.play) KD.Audio.play('boon', { kind: b.kind });
      if (root.Progress && root.Progress.saveRunState && KD.Game.snapshot) {
        try { root.Progress.saveRunState(KD.Game.snapshot()); } catch (err) { /* ignore */ }
      }
      return true;
    },

    restore: function (G, ids) {
      G.boons = [];
      (ids || []).forEach(function (id) {
        var b = BY_ID[id];
        if (!b) return;
        // one-shot payouts were already banked in the saved coin and stock counts
        if (id === 'warChest' || id === 'spareLantern') { G.boons.push(id); return; }
        if (id === 'reckless') { G.mods.kbMult *= 1.3; G.boons.push(id); return; }
        if (id === 'hotMarket') { G.cfg.enemy.speedMult *= 1.1; G.boons.push(id); return; }
        try { b.apply(G); } catch (err) { /* ignore */ }
        G.boons.push(id);
      });
    },

    // Small list for the side panel: what this run has picked so far.
    sideHtml: function (G) {
      if (!G.boons || !G.boons.length) return '';
      var gl = KD.Glyph || function () { return ''; };
      return '<div class="kd-boonlist" title="Boons this run">' + G.boons.map(function (id) {
        var b = BY_ID[id];
        return b ? '<span class="k-' + b.kind + '" title="' + esc(b.name + ': ' + descOf(b, G)) + '">' + gl(b.glyph) + '</span>' : '';
      }).join('') + '</div>';
    }
  };

  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  // ---------- the pick: three parchment cards dealt onto the field ----------
  // Motion follows the animation rules: cards are dealt with anticipation and
  // overshoot, staggered (overlap); hover lifts with ease-out; the picked card
  // squashes as it's stamped and the others fall away with ease-in.
  var el = null;
  function render(G) {
    if (typeof document === 'undefined') return;
    injectCss();
    var host = document.getElementById('kd-stage') || document.body;
    if (el && el.parentNode) el.parentNode.removeChild(el);
    el = document.createElement('div');
    el.id = 'kd-boons';
    var gl = KD.Glyph || function () { return ''; };
    var last = G.wave >= G.waves.length - 1;
    el.innerHTML = '<div class="kdb-head"><b>Wave ' + G.wave + ' cleared</b><span>The Keeper offers a boon' + (last ? ' for the final wave' : '') + '. Take one.</span></div>' +
      '<div class="kdb-row">' + G.boonOffer.map(function (id, i) {
        var b = BY_ID[id];
        return '<button class="kdb-card k-' + b.kind + '" data-boon="' + id + '" style="--i:' + i + '">' +
          '<span class="kdb-tag">' + (b.kind === 'pact' ? 'Pact' : b.kind === 'coin' ? 'Coin' : 'Boon') + '</span>' +
          '<span class="kdb-ic">' + gl(b.glyph) + '</span>' +
          '<span class="kdb-nm">' + esc(b.name) + '</span>' +
          '<span class="kdb-ds">' + esc(descOf(b, G)) + '</span>' +
          '<kbd>' + (i + 1) + '</kbd></button>';
      }).join('') + '</div>';
    host.appendChild(el);
    el.addEventListener('click', function (ev) {
      var c = ev.target.closest && ev.target.closest('[data-boon]');
      if (c) pick(c.getAttribute('data-boon'));
    });
  }
  function pick(id) {
    var G = KD.Game && KD.Game.state && KD.Game.state();
    if (!G || !G.boonOffer || G.paused || G.bossKey) return;
    var node = el;
    if (!Boons.choose(id)) return;
    if (node) {
      node.classList.add('done');
      var cards = node.querySelectorAll('.kdb-card');
      for (var i = 0; i < cards.length; i++) cards[i].classList.add(cards[i].getAttribute('data-boon') === id ? 'took' : 'drop');
      setTimeout(function () { if (node.parentNode) node.parentNode.removeChild(node); }, 520);
    }
    el = null;
  }
  // 1/2/3 pick a card while the offer is open (capture phase, before ui.js)
  if (typeof document !== 'undefined') {
    document.addEventListener('keydown', function (ev) {
      var G = KD.Game && KD.Game.state && KD.Game.state();
      if (!G || !G.boonOffer || G.paused || G.bossKey) return;
      if (/^[1-3]$/.test(ev.key)) {
        var id = G.boonOffer[+ev.key - 1];
        if (id) { pick(id); ev.preventDefault(); ev.stopPropagation(); }
      }
    }, true);
    // a run that ends or restarts while the cards are up takes them with it
    if (KD.on) KD.on('runStart', function () { if (el && el.parentNode) el.parentNode.removeChild(el); el = null; });
  }

  var CSS = [
    '#kd-boons{position:absolute;inset:0;z-index:15;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;',
    'background:radial-gradient(ellipse at 50% 55%,rgba(14,10,31,.55),rgba(14,10,31,.82));animation:kdbFade .25s ease-out both}',
    '#kd-boons.done{animation:kdbFadeOut .45s .08s ease-in both;pointer-events:none}',
    '.kdb-head{text-align:center;color:var(--kd-parch,#f1e3c2);font-family:var(--kd-body,sans-serif);text-shadow:0 2px 0 #0b0b14;animation:kdbHead .45s cubic-bezier(.3,1.4,.5,1) both}',
    '.kdb-head b{display:block;font-family:var(--kd-display,serif);font-size:34px;color:var(--kd-gold-hi,#ffe39a)}',
    '.kdb-head span{font-size:16px;opacity:.9}',
    '.kdb-row{display:flex;gap:18px;align-items:flex-start}',
    '.kdb-card{position:relative;width:200px;min-height:228px;padding:30px 16px 16px;border:2px solid #0b0b14;border-radius:4px;cursor:pointer;',
    'display:flex;flex-direction:column;align-items:center;gap:8px;text-align:center;color:var(--kd-sepia,#3b2616);font-family:var(--kd-body,sans-serif);',
    'background:var(--kd-paper,#f1e3c2);box-shadow:0 6px 0 #0b0b14,0 14px 26px rgba(0,0,0,.5);transform-origin:50% 100%;',
    'animation:kdbDeal .6s cubic-bezier(.34,1.5,.5,1) both;animation-delay:calc(.12s + var(--i) * .09s);',
    'transition:transform .18s cubic-bezier(.2,.9,.3,1.3),box-shadow .18s ease-out}',
    '.kdb-card:hover{transform:translateY(-10px) rotate(calc((var(--i) - 1) * 1.5deg)) scale(1.03);box-shadow:0 14px 0 #0b0b14,0 24px 30px rgba(0,0,0,.5)}',
    '.kdb-card:active{transform:translateY(-4px) scale(1.05,.95);transition-duration:.07s}',
    '.kdb-tag{position:absolute;top:-13px;left:50%;transform:translateX(-50%);padding:3px 12px;border:2px solid #0b0b14;border-radius:12px;',
    'font-family:var(--kd-caps,serif);font-size:13px;background:var(--kd-arcane,#63d2c2);color:#0b0b14}',
    '.kdb-card.k-coin .kdb-tag{background:var(--kd-gold,#e8b64a)}',
    '.kdb-card.k-pact .kdb-tag{background:var(--kd-seal,#a3273a);color:#fff3e0}',
    '.kdb-card.k-pact{box-shadow:0 6px 0 #0b0b14,0 0 0 3px var(--kd-seal,#a3273a) inset,0 14px 26px rgba(0,0,0,.5)}',
    '.kdb-ic .kdg{width:54px;height:54px;--kdg-fill:var(--kd-arcane,#63d2c2);--kdg-fill2:var(--kd-arcane-lo,#1f7d72)}',
    '.kdb-card.k-coin .kdb-ic .kdg{--kdg-fill:var(--kd-gold,#e8b64a);--kdg-fill2:var(--kd-gold-lo,#94631a)}',
    '.kdb-card.k-pact .kdb-ic .kdg{--kdg-fill:var(--kd-seal-hi,#cf4658);--kdg-fill2:var(--kd-seal-lo,#6e1424)}',
    '.kdb-card:hover .kdb-ic{animation:kdbBob .5s cubic-bezier(.3,1.5,.5,1)}',
    '.kdb-nm{font-family:var(--kd-display,serif);font-weight:700;font-size:23px;line-height:1.05}',
    '.kdb-ds{font-size:15px;line-height:1.3;color:var(--kd-sepia-2,#6e5237)}',
    '.kdb-card kbd{position:absolute;bottom:6px;right:8px;font:600 12px var(--kd-body,sans-serif);color:var(--kd-sepia-3,#a3896a)}',
    '.kdb-card.took{animation:kdbTake .5s cubic-bezier(.3,1.3,.5,1) both}',
    '.kdb-card.drop{animation:kdbDrop .42s cubic-bezier(.55,0,.8,.4) both}',
    '.kd-boonlist{display:flex;flex-wrap:wrap;gap:3px;margin:6px 0 2px}',
    '.kd-boonlist span{display:inline-flex;padding:3px;border:2px solid #0b0b14;border-radius:6px;background:var(--kd-parch,#f1e3c2)}',
    '.kd-boonlist .kdg{width:18px;height:18px;--kdg-fill:var(--kd-arcane,#63d2c2);--kdg-fill2:var(--kd-arcane-lo,#1f7d72)}',
    '.kd-boonlist .k-coin .kdg{--kdg-fill:var(--kd-gold,#e8b64a);--kdg-fill2:var(--kd-gold-lo,#94631a)}',
    '.kd-boonlist .k-pact .kdg{--kdg-fill:var(--kd-seal-hi,#cf4658);--kdg-fill2:var(--kd-seal-lo,#6e1424)}',
    '@keyframes kdbFade{from{opacity:0}to{opacity:1}}',
    '@keyframes kdbFadeOut{to{opacity:0}}',
    '@keyframes kdbHead{0%{transform:translateY(-16px) scale(.9);opacity:0}100%{transform:none;opacity:1}}',
    // dealt: a dip (anticipation), overshoot past the mark, settle (follow-through)
    '@keyframes kdbDeal{0%{transform:translateY(160px) rotate(calc((var(--i) - 1) * 14deg)) scale(.7,.8);opacity:0}',
    '55%{transform:translateY(-14px) rotate(calc((var(--i) - 1) * -2deg)) scale(1.04,.97);opacity:1}',
    '78%{transform:translateY(3px) scale(.99,1.02)}100%{transform:none}}',
    '@keyframes kdbBob{0%{transform:none}35%{transform:translateY(-6px) scale(.94,1.08)}70%{transform:translateY(1px) scale(1.04,.96)}100%{transform:none}}',
    // stamped: squash on contact, stretch up and away
    '@keyframes kdbTake{0%{transform:translateY(-10px)}25%{transform:translateY(0) scale(1.12,.86)}55%{transform:translateY(-26px) scale(.94,1.08)}100%{transform:translateY(-60px) scale(.6);opacity:0}}',
    '@keyframes kdbDrop{0%{transform:none}20%{transform:translateY(-6px) rotate(calc((var(--i) - 1) * -3deg))}100%{transform:translateY(220px) rotate(calc((var(--i) - 1) * 24deg));opacity:0}}',
    '@media (prefers-reduced-motion:reduce){#kd-boons,#kd-boons *{animation:none!important;transition:none!important}}'
  ].join('');
  function injectCss() {
    if (document.getElementById('kdb-css')) return;
    var st = document.createElement('style'); st.id = 'kdb-css'; st.textContent = CSS; document.head.appendChild(st);
  }

  KD.Boons = Boons;
})(typeof window !== 'undefined' ? window : globalThis);

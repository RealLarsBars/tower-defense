/* Knockout Defense: run screens (the Keeper's Route).
 *
 * Screens: the front page (kits, Peril, daily route, Almanac), the route map
 * for an act, and the cards laid over it: rewards, Peddler, Curio, Hearth,
 * fight results, the victory scroll and the end of a run. Logic lives in
 * src/run.js; styles in runs.css. Motion follows anim.css: everything eases,
 * stamps squash on contact, cards are dealt with overshoot and settle.
 *
 *   KD.RunUI.open({ onHub(tab) })   show the front page or the current run
 *   KD.RunUI.close()
 *   KD.RunUI.fightOver(G, summary)  called by ui.js when a run fight ends
 *   KD.RunUI.sideHtml(G)            run block for the in-game side panel
 */
(function () {
  'use strict';
  const KD = window.KD;
  const Run = KD.Run;
  if (!Run) return;
  const RunUI = (KD.RunUI = {});
  const gl = (n) => (KD.Glyph ? KD.Glyph(n) : '');
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const fmt = (n) => Math.round(n || 0).toLocaleString('en-US');
  const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];

  let layer = null;
  let opts = {};
  let ui = { kit: null, peril: null, sel: -1, replace: null, modal: null, almanac: 'charms', confirmAbandon: false, curioLine: null, hover: null };

  function tIcon(id) {
    const d = KD.TOWERS && KD.TOWERS[id];
    const ic = window.Progress && Progress.perkIcon ? Progress.perkIcon(id) : '';
    return '<i class="kdr-tw" style="--c:' + esc((d && d.color) || '#999') + '">' + ic + '</i>';
  }
  function hp(run) {
    const pct = Math.max(0, Math.min(100, (run.hp / Math.max(1, run.maxHp)) * 100));
    return '<span class="kdr-hp' + (pct <= 30 ? ' low' : '') + '" title="Health: ' + run.hp + ' of ' + run.maxHp + '. Leaks cost 1 (heavies 2, elites 4, Wardens 8).">' + gl('flame') +
      '<span class="bar"><i style="width:' + pct.toFixed(1) + '%"></i></span><b>' + run.hp + '<small>/' + run.maxHp + '</small></b></span>';
  }
  // A card face: strikers show their icon, tactics their glyph.
  function cardFace(c, extra, attrs) {
    const d = Run.describeCard(c);
    return '<button class="kdr-card mini ' + d.cls + (extra || '') + '"' + (attrs || '') + ' title="' + esc(d.name + ': ' + d.desc) + '">' +
      '<span class="ic">' + (d.tower ? tIcon(d.tower) : gl(d.glyph)) + '</span><span class="nm">' + esc(d.name) + '</span>' +
      (c.el ? elDot(c.el) : '') + '</button>';
  }
  function deckHtml(run, mode) {
    const sorted = run.deck.slice().sort((a, b) => (Run.isTactic(a.id) - Run.isTactic(b.id)) || a.id.localeCompare(b.id) || (b.p || 0) - (a.p || 0));
    return '<div class="kdr-deck' + (mode ? ' pick' : '') + '">' + sorted.map((c) => {
      const off = mode === 'upgrade' && (c.p || 0) >= 2;
      return cardFace(c, off ? ' off' : '', ' data-card="' + c.u + '"' + (off ? ' disabled' : ''));
    }).join('') + '</div>';
  }
  function enemyName(id) { const d = KD.ENEMIES && KD.ENEMIES[id]; return (d && d.name) || id; }
  function elDot(el) {
    const E = KD.Elemental && KD.Elemental.ELEMENTS && KD.Elemental.ELEMENTS[el];
    return '<span class="kdr-el" style="--c:' + esc(E ? E.color : '#ccc') + '" title="' + esc(E ? E.name : el) + '"></span>';
  }
  function charmIcon(id, extra) {
    const c = Run.CHARM_BY[id];
    if (!c) return '';
    return '<span class="kdr-ch r-' + c.rarity + (c.pact ? ' pact' : '') + (extra || '') + '" title="' + esc(c.name + ': ' + c.desc) + '">' + gl(c.glyph) + '</span>';
  }

  // ------------------------------------------------------------ layer
  function ensure() {
    if (layer && layer.parentNode) return layer;
    layer = document.createElement('div');
    layer.id = 'kdr';
    (document.getElementById('kd-root') || document.body).appendChild(layer);
    layer.addEventListener('click', onClick);
    layer.addEventListener('mouseover', onHover);
    return layer;
  }
  RunUI.open = function (o) {
    if (o) opts = o;
    if (!Run.current || Run.current.over) Run.load();
    ui.modal = null; ui.sel = -1; ui.replace = null; ui.confirmAbandon = false;
    ensure();
    render();
    return true;
  };
  RunUI.close = function () { if (layer && layer.parentNode) layer.parentNode.removeChild(layer); layer = null; };
  RunUI.isOpen = () => !!(layer && layer.parentNode);

  function render() {
    if (!layer) return;
    const run = Run.current;
    let html;
    if (!run || run.over) html = frontHtml();
    else html = routeHtml(run);
    html += modalHtml(run);
    layer.innerHTML = html;
    if (ui.modal && ui.modal.type === 'result') animateResult();
  }

  // ------------------------------------------------------------ front page
  function frontHtml() {
    const meta = Run.meta();
    const kits = Run.KITS;
    if (!ui.kit || !Run.unlockedKit(Run.KIT_BY[ui.kit], meta)) ui.kit = 'brawler';
    if (ui.peril == null || ui.peril > meta.perilMax) ui.peril = meta.perilMax;
    const save = Run.current && !Run.current.over ? Run.current : null;
    // next thing Lore unlocks
    const nexts = kits.filter((k) => k.lore > meta.lore).map((k) => ({ lore: k.lore, name: 'Kit: ' + k.name }))
      .concat(Run.CHARMS.filter((c) => c.lore && c.lore > meta.lore && !c.sigil).map((c) => ({ lore: c.lore, name: 'Charm: ' + c.name })));
    if (Run.CHARMS.some((c) => c.sigil && c.lore > meta.lore)) nexts.push({ lore: Run.CHARM_BY.sigil_fire.lore, name: 'The five Sigils' });
    nexts.sort((a, b) => a.lore - b.lore);
    const nx = nexts[0];
    const prevLore = nx ? Math.max(0, ...kits.map((k) => k.lore).concat(Run.CHARMS.map((c) => c.lore || 0)).filter((l) => l <= meta.lore)) : 0;
    const pct = nx ? Math.round(((meta.lore - prevLore) / Math.max(1, nx.lore - prevLore)) * 100) : 100;
    const todayBest = meta.daily[String(Run.today())] || 0;
    const dailyKit = Run.KITS[Run.today() % Run.KITS.length];

    let h = '<div class="kdr-front">';
    h += '<header class="kdr-title"><h1>Knockout Defense</h1><p>The Keeper\'s Route</p></header>';
    h += '<div class="kdr-fcols"><section class="kdr-page kdr-setup">';
    if (save) {
      const A = Run.actOf(save), wi = Run.worldInfo(A.world);
      h += '<div class="kdr-cont"><div><b>A run is under way</b><span>' + esc(Run.KIT_BY[save.kit].name) + ' &middot; Act ' + ROMAN[save.act] + ', ' + esc(wi.name) +
        ' &middot; Peril ' + save.peril + ' &middot; ' + save.deck.length + ' cards</span>' + hp(save) + '</div>' +
        '<button class="kdr-btn go" data-a="continue">' + (save.inFight ? 'Back to the fight' : 'Continue') + '</button>' +
        (ui.confirmAbandon ? '<button class="kdr-btn danger" data-a="abandon2">Give it up?</button>' : '<button class="kdr-btn alt sm" data-a="abandon">Abandon</button>') + '</div>';
    }
    h += '<h3>Choose a kit</h3><div class="kdr-kits">' + kits.map((k, i) => {
      const ok = Run.unlockedKit(k, meta);
      const seal = meta.seals[k.id];
      return '<button class="kdr-kit' + (ui.kit === k.id ? ' sel' : '') + (ok ? '' : ' locked') + '" data-kit="' + k.id + '" style="--i:' + i + '"' + (ok ? '' : ' disabled') + '>' +
        '<b>' + esc(k.name) + '</b>' +
        (ok ? '<span class="tw">' + k.strikers.map(tIcon).join('') + '</span>' +
          '<span class="ch">' + (k.charm ? charmIcon(k.charm) + '<small>' + esc(Run.CHARM_BY[k.charm].name) + '</small>' : '') + (k.sigil ? '<small> + a Sigil</small>' : '') + '</span>' +
          '<span class="bl">' + esc(k.blurb) + '</span>'
          : '<span class="lk">' + gl('lock') + esc(Run.unlockText(k)) + '</span>') +
        '<span class="seals">' + Run.PERIL.map((p) => '<i class="' + (seal != null && seal >= p.n ? 'on' : '') + '" style="--c:' + Run.SEALS[p.n] + '" title="Peril ' + p.n + (seal != null && seal >= p.n ? ' won' : '') + '"></i>').join('') + '</span>' +
        '</button>';
    }).join('') + '</div>';
    h += '<h3>Peril</h3><div class="kdr-peril">' + Run.PERIL.map((p) => {
      const ok = p.n <= meta.perilMax;
      return '<button class="kdr-pp' + (ui.peril === p.n ? ' sel' : '') + (ok ? '' : ' locked') + '" data-peril="' + p.n + '"' + (ok ? '' : ' disabled') + ' style="--c:' + Run.SEALS[p.n] + '" title="' + esc(p.name + ': ' + p.desc) + '">' + (ok ? p.n : gl('lock')) + '</button>';
    }).join('') + '</div>';
    const rules = Run.PERIL.filter((p) => p.n > 0 && p.n <= ui.peril);
    h += '<div class="kdr-prules"><b>' + esc(Run.PERIL[ui.peril].name) + '</b>' + (rules.length ? '<ul>' + rules.map((p) => '<li>' + esc(p.desc) + '</li>').join('') + '</ul>' : '<p>' + esc(Run.PERIL[0].desc) + ' Win a run to unlock the next Peril.</p>') +
      (ui.peril ? '<p class="sc">Scores x' + Run.perilScore(ui.peril).toFixed(2) + '</p>' : '') + '</div>';
    h += '<div class="kdr-begin"><button class="kdr-btn go big" data-a="begin">' + (save ? 'Start over with a new run' : 'Set out') + '</button></div>';
    h += '</section><aside class="kdr-page kdr-meta">';
    h += '<div class="kdr-lore"><b>Lore ' + fmt(meta.lore) + '</b>' + (nx ? '<div class="bar"><i style="width:' + pct + '%"></i></div><small>Next: ' + esc(nx.name) + ' at ' + nx.lore + '</small>' : '<small>Every Lore unlock found.</small>') + '</div>';
    h += '<div class="kdr-stats"><span><b>' + fmt(meta.bestScore) + '</b>best score</span><span><b>' + meta.wins + '</b>wins</span><span><b>' + meta.runs + '</b>runs</span></div>';
    h += '<div class="kdr-daily"><b>' + gl('scroll') + ' Daily Route</b><small>Same map and kit for everyone today: ' + esc(dailyKit.name) + ' at Peril 2.</small>' +
      (todayBest ? '<small>Your best today: <b>' + fmt(todayBest) + '</b></small>' : '') + '<button class="kdr-btn" data-a="daily">Walk today\'s route</button></div>';
    h += '<div class="kdr-links"><button class="kdr-btn" data-a="almanac">' + gl('scroll') + ' Almanac</button>' +
      (opts.onHub ? '<button class="kdr-btn alt" data-a="hub">' + gl('gear') + ' Ledger: perks, records, free play</button>' : '') + '</div>';
    if (meta.history.length) {
      h += '<div class="kdr-hist"><b>Recent runs</b>' + meta.history.slice(0, 4).map((r) =>
        '<div><span class="' + (r.won ? 'w' : '') + '">' + (r.won ? 'Won' : 'Fell in act ' + r.act) + '</span> ' + esc((Run.KIT_BY[r.kit] || {}).name || r.kit) + ' &middot; P' + r.peril + (r.daily ? ' &middot; daily' : '') + '<b>' + fmt(r.score) + '</b></div>').join('') + '</div>';
    }
    h += '</aside></div></div>';
    return h;
  }

  // ------------------------------------------------------------ route map
  function hash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0) / 4294967296; }
  function nodePos(nd) {
    if (nd.kind === 'warden') return { x: 400, y: 78 };
    const W = 700, x0 = 50;
    const x = x0 + ((nd.col + 0.5) * W) / nd.of + (hash(nd.id) - 0.5) * 50;
    const y = 552 - nd.row * 72 + (hash(nd.id + 'y') - 0.5) * 18;
    return { x, y };
  }
  function routeHtml(run) {
    const A = Run.actOf(run), wi = Run.worldInfo(A.world);
    const can = Run.reachable(run);
    const visited = run.visited || [];
    const nodes = Object.values(A.nodes);
    // edges
    let svg = '<svg class="kdr-edges" viewBox="0 0 800 600" preserveAspectRatio="none">';
    nodes.forEach((nd) => {
      const p = nodePos(nd);
      nd.next.forEach((id) => {
        const q = nodePos(A.nodes[id]);
        const walked = visited.indexOf(nd.id) >= 0 && visited.indexOf(id) >= 0;
        const open = run.pos === nd.id && can.indexOf(id) >= 0;
        const mx = (p.x + q.x) / 2 + (hash(nd.id + id) - 0.5) * 40;
        svg += '<path class="' + (walked ? 'walked' : open ? 'open' : '') + '" d="M' + p.x.toFixed(1) + ' ' + (p.y - 16).toFixed(1) + ' Q' + mx.toFixed(1) + ' ' + ((p.y + q.y) / 2).toFixed(1) + ' ' + q.x.toFixed(1) + ' ' + (q.y + 18).toFixed(1) + '"/>';
      });
    });
    svg += '</svg>';
    let nh = '';
    nodes.forEach((nd) => {
      const p = nodePos(nd), N = Run.NODE[nd.kind];
      const st = run.pos === nd.id ? ' here' : visited.indexOf(nd.id) >= 0 ? ' done' : can.indexOf(nd.id) >= 0 ? ' can' : nd.row <= (run.pos ? Run.nodeOf(run, run.pos).row : -1) ? ' gone' : '';
      nh += '<button class="kdr-node k-' + nd.kind + st + (nd.burning ? ' burn' : '') + '" data-node="' + nd.id + '" style="left:' + p.x.toFixed(1) + 'px;top:' + p.y.toFixed(1) + 'px;--kd-d:-' + (hash(nd.id) * 0.8).toFixed(2) + 's"' +
        ' aria-label="' + esc((nd.burning ? 'Burning ' : '') + N.name) + '">' + gl(N.glyph) + '</button>';
    });
    let h = '<div class="kdr-route">';
    h += '<div class="kdr-map"><div class="kdr-maphead"><b>Act ' + ROMAN[run.act] + (run.endless ? ' (endless)' : '') + '</b><span>' + esc(wi.name) + '</span>' +
      (wi.boss ? '<small>Warden: ' + esc(enemyName(wi.boss)) + '</small>' : '') + '</div>' + svg + nh +
      '<div class="kdr-legend">' + ['skirmish', 'brute', 'peddler', 'curio', 'hearth', 'vault'].map((k) => '<span class="k-' + k + '">' + gl(Run.NODE[k].glyph) + Run.NODE[k].name + '</span>').join('') + '<span class="k-brute burn">' + gl('anvil') + 'Burning</span></div>' +
      (can.length && !run.pending ? '<div class="kdr-tip">Pick a lit stop to walk to.</div>' : '') +
      '</div>';
    h += '<aside class="kdr-satchel">' + satchelHtml(run) + '</aside></div>';
    return h;
  }

  function satchelHtml(run) {
    let h = '<div class="kdr-sstats">' + hp(run) +
      '<span class="kdr-gold" title="Gold: spend it at the Peddler and on Curios. 1 interest per 10 held after a fight, up to ' + Run.interestCap(run) + '.">' + gl('coin') + run.gold + '</span>' +
      '</div>';
    h += '<div class="kdr-sh">Charms <small>relics that last the whole run</small></div><div class="kdr-rack' + (ui.replace ? ' replacing' : '') + '">';
    for (let i = 0; i < Run.RACK; i++) {
      const id = run.charms[i];
      h += id ? '<button class="kdr-slot full' + (ui.sel === i ? ' sel' : '') + '" data-slot="' + i + '">' + charmIcon(id) + '</button>' : '<span class="kdr-slot"></span>';
    }
    h += '</div>';
    if (ui.replace) h += '<div class="kdr-note">Your rack is full. Pick a charm to give up (sold for its value), or <button class="kdr-lnk" data-a="cancelReplace">keep what you have</button>.</div>';
    else if (ui.sel >= 0 && run.charms[ui.sel]) {
      const c = Run.CHARM_BY[run.charms[ui.sel]];
      h += '<div class="kdr-cdesc"><b>' + esc(c.name) + '</b> <small>' + Run.RARITY_NAMES[c.rarity] + ' &middot; ' + Run.ARCH_NAMES[c.arch] + '</small><p>' + esc(c.desc) + '</p>' +
        '<button class="kdr-btn sm alt" data-a="left"' + (ui.sel === 0 ? ' disabled' : '') + '>Move left</button><button class="kdr-btn sm alt" data-a="right"' + (ui.sel >= run.charms.length - 1 ? ' disabled' : '') + '>Move right</button>' +
        '<button class="kdr-btn sm alt" data-a="sell">Sell +' + Run.sellValue(c) + '</button></div>';
    } else h += '<div class="kdr-cdesc dim">Click a charm to read it, move it or sell it. A Mirror Shard copies the charm on its left.</div>';
    const strikers = run.deck.filter((c) => !Run.isTactic(c.id)).length;
    h += '<div class="kdr-sh">Deck <small>' + run.deck.length + ' cards: ' + strikers + ' strikers, ' + (run.deck.length - strikers) + ' tactics</small><button class="kdr-lnk" data-a="viewDeck">view</button></div>' +
      '<div class="kdr-roster">' + Run.rosterOf(run).map((id) => {
        const n = run.deck.filter((c) => c.id === id).length;
        return '<span title="' + esc(Run.towerName(id)) + '">' + tIcon(id) + '<em>' + n + '</em></span>';
      }).join('') + '</div>';
    if (run.blessings.length) {
      h += '<div class="kdr-sh">Blessings</div><div class="kdr-bless">' + run.blessings.map((id) => {
        const b = KD.Boons && KD.Boons.BY_ID[id];
        return b ? '<span class="' + (b.kind === 'pact' ? 'pact' : '') + '" title="' + esc(b.name + ': ' + (typeof b.desc === 'string' ? b.desc : '')) + '">' + gl(b.glyph) + '</span>' : '';
      }).join('') + '</div>';
    }
    h += '<div class="kdr-peek">' + peekHtml(run) + '</div>';
    h += '<div class="kdr-sfoot"><button class="kdr-btn alt sm" data-a="almanac">Almanac</button><button class="kdr-btn alt sm" data-a="leave" title="Your run is saved">Save and leave</button></div>';
    return h;
  }

  // What a stop holds: shown for the hovered (or first reachable) node.
  function peekHtml(run) {
    const id = ui.hover || Run.reachable(run)[0];
    const nd = id && Run.nodeOf(run, id);
    if (!nd) return '';
    const N = Run.NODE[nd.kind];
    let h = '<b>' + (nd.burning ? 'Burning ' : '') + esc(N.name) + '</b><p>' + esc(nd.burning ? 'Extra crowned elites and heavier foes. Pays a rare charm and more gold.' : N.desc) + '</p>';
    if (nd.fight) {
      const f = nd.fight;
      const top = Object.keys(f.enemies).sort((a, b) => f.enemies[b] - f.enemies[a]).slice(0, 5);
      h += '<div class="kdr-foes">' + top.map((t) => '<span>' + f.enemies[t] + '&times; ' + esc(enemyName(t)) + '</span>').join('') + '</div>' +
        (f.elements.length ? '<div class="kdr-els">' + f.elements.map(elDot).join('') + '</div>' : '') +
        '<div class="kdr-q"><span>' + f.waves.length + ' waves</span><span>' + f.count + ' enemies</span></div>';
    }
    return h;
  }

  // ------------------------------------------------------------ modals
  function card(o, i, extra) {
    const d = Run.describe(o);
    if (!d) return '';
    return '<button class="kdr-card ' + d.cls + '" data-pick="' + i + '" style="--i:' + i + '"' + (extra || '') + '>' +
      '<span class="tag">' + esc(d.tag) + '</span>' +
      '<span class="ic">' + (d.tower ? tIcon(d.tower) : gl(d.glyph)) + '</span>' +
      '<span class="nm">' + esc(d.name) + '</span>' + (d.arch ? '<span class="ar">' + esc(d.arch) + '</span>' : '') +
      '<span class="ds">' + esc(d.desc) + '</span>' + (typeof i === 'number' && i < 3 ? '<kbd>' + (i + 1) + '</kbd>' : '') + '</button>';
  }
  function modalHtml(run) {
    if (ui.modal && ui.modal.type === 'almanac') return almanacHtml();
    if (ui.modal && ui.modal.type === 'deck') {
      const m = ui.modal.mode;
      const title = m === 'upgrade' ? 'Upgrade a card' : m === 'burn' || m === 'shopBurn' ? 'Burn a card' : 'Your deck';
      const sub = m === 'upgrade' ? 'Pick a card to upgrade (up to twice each).' : m ? 'Pick a card to remove for good. A thinner deck draws your best cards more often.' : 'Each fight you draw 5 at the start and 5 more after every wave.';
      return '<div class="kdr-modal deckm"><div class="kdr-note-paper wide"><b>' + title + '</b><p>' + sub + '</p>' + deckHtml(run, m) +
        '<div class="kdr-mfoot"><button class="kdr-btn alt" data-a="closeModal">' + (m ? 'Never mind' : 'Close') + '</button></div></div></div>';
    }
    if (ui.modal && ui.modal.type === 'result') return resultHtml(ui.modal.res);
    if (ui.modal && ui.modal.type === 'end') return endHtml(ui.modal.res);
    if (!run || run.over) return '';
    const p = run.pending;
    if (!p) return '';
    if (p.type === 'draft' || p.type === 'charm') {
      const nd = Run.nodeOf(run, run.pos);
      const title = p.type === 'charm' ? (nd && nd.kind === 'vault' ? 'The Vault' : nd && nd.kind === 'warden' ? 'The Warden\'s hoard' : 'The Brute drops a charm') : 'Spoils';
      const sub = p.type === 'charm' ? 'Take one charm.' : 'Add one card to your deck, or skip to keep it lean. Your deck: ' + run.deck.length + ' cards.';
      const opts2 = p.type === 'charm' ? p.options.map((id) => ({ kind: 'charm', id })) : p.options;
      return '<div class="kdr-modal pick"><div class="kdr-mhead"><b>' + title + '</b><span>' + sub + '</span></div>' +
        '<div class="kdr-cards">' + opts2.map((o, i) => card(o, i)).join('') + '</div>' +
        '<button class="kdr-btn alt" data-a="skip">Skip: +' + (p.type === 'draft' ? 12 : 20) + ' gold</button>' +
        (ui.replace ? '<div class="kdr-note float">Rack full: click a charm on the right to give it up.</div>' : '') + '</div>';
    }
    if (p.type === 'shop') {
      return '<div class="kdr-modal shop"><div class="kdr-mhead"><b>The Peddler</b><span>"Everything\'s for sale, friend. Even the good stuff." You have ' + gl('coin') + run.gold + '</span></div>' +
        '<div class="kdr-shelf">' + p.items.map((it, i) => {
          const d = Run.describe(it);
          const poor = run.gold < it.price;
          const full = it.kind === 'lantern' && run.hp >= run.maxHp;
          return '<div class="kdr-ware' + (it.sold ? ' sold' : '') + '">' + card(it, 'b' + i, it.sold || poor || full ? ' disabled' : '') +
            '<span class="price' + (poor ? ' poor' : '') + '">' + (it.sold ? 'Sold' : gl('coin') + it.price) + '</span></div>';
        }).join('') + '</div>' +
        '<div class="kdr-mfoot"><button class="kdr-btn alt" data-a="shopBurn"' + (p.burned || run.gold < p.burnPrice || run.deck.length <= 5 ? ' disabled' : '') + ' title="Remove one card from your deck">' + (p.burned ? 'Card burned' : 'Burn a card: ' + p.burnPrice + ' gold') + '</button>' +
        '<button class="kdr-btn alt" data-a="reroll"' + (run.gold < Run.rerollCost(run) ? ' disabled' : '') + '>New charms: ' + Run.rerollCost(run) + ' gold</button>' +
        '<button class="kdr-btn go" data-a="leaveShop">Move on</button></div>' +
        (ui.replace ? '<div class="kdr-note float">Rack full: click a charm on the right to give it up.</div>' : '') + '</div>';
    }
    if (p.type === 'curio') {
      const c = Run.CURIO_BY[p.id];
      return '<div class="kdr-modal curio"><div class="kdr-note-paper"><b>' + esc(c.title) + '</b><p>' + esc(c.text) + '</p>' +
        c.options.map((o, i) => {
          const ok = !o.can || o.can(run);
          return '<button class="kdr-opt" data-curio="' + i + '"' + (ok ? '' : ' disabled') + '><b>' + esc(o.label) + '</b><span>' + esc(o.note) + '</span></button>';
        }).join('') + '</div></div>';
    }
    if (p.type === 'hearth') {
      const canRest = run.hp < run.maxHp;
      return '<div class="kdr-modal hearth"><div class="kdr-note-paper"><b>The Hearth</b><p>A warm fire by the road. You have time for one thing.</p>' +
        '<button class="kdr-opt" data-hearth="rest"' + (canRest ? '' : ' disabled') + '><b>' + gl('flame') + ' Rest</b><span>Heal ' + Run.restAmount(run) + '.</span></button>' +
        '<button class="kdr-opt" data-a="pickUpgrade"><b>' + gl('anvil') + ' Smith</b><span>Upgrade one card: strikers launch 12% harder and cost 8% less, tactics get stronger.</span></button>' +
        '<button class="kdr-opt" data-a="pickBurn"' + (run.deck.length <= 5 ? ' disabled' : '') + '><b>' + gl('flameOut') + ' Burn</b><span>Remove one card from your deck for good.</span></button>' +
        '<button class="kdr-opt" data-hearth="dig"><b>' + gl('coin') + ' Dig by the fire</b><span>Find 25 gold.</span></button></div></div>';
    }
    if (p.type === 'victory') {
      const v = run.victoryResult || {};
      return '<div class="kdr-modal victory"><div class="kdr-scroll"><div class="roll"></div><div class="paper">' +
        '<b class="big">The route is won</b><p>Three Wardens down. The Keeper\'s lanterns burn on.</p>' +
        '<div class="kdr-vs"><span><b>' + fmt(run.score) + '</b>score</span><span><b>' + run.fights + '</b>fights</span><span><b>' + fmt(run.kos) + '</b>KOs</span><span><b>' + run.hp + '/' + run.maxHp + '</b>health</span></div>' +
        (v.seal != null ? '<p class="seal"><i style="--c:' + Run.SEALS[v.seal] + '"></i>' + esc(Run.KIT_BY[run.kit].name) + ' earns the Peril ' + v.seal + ' seal.</p>' : '') +
        (v.perilUnlocked ? '<p class="new">Peril ' + v.perilUnlocked + ' is open: ' + esc(Run.PERIL[v.perilUnlocked].name) + '.</p>' : '') +
        (v.feats && v.feats.length ? '<p class="new">' + v.feats.map((f) => 'Feat: ' + esc(Run.FEATS[f])).join('<br>') + '</p>' : '') +
        '<div class="kdr-mfoot"><button class="kdr-btn go" data-a="bank">Bank the win</button><button class="kdr-btn alt" data-a="endless" title="Endless acts get much harder. Your score keeps counting, health and deck carry on.">Keep climbing</button></div>' +
        '</div><div class="roll"></div></div></div>';
    }
    return '';
  }

  // fight results: health left drains to where it ended, then the pay
  function resultHtml(res) {
    const before = Math.min(res.maxHp, res.hp + res.lost);
    let h = '<div class="kdr-modal result"><div class="kdr-note-paper wide"><b>' + (res.won ? 'Fight won' : 'The lights go out') + '</b>' +
      '<div class="kdr-meter big hpm"><i class="fill" style="width:' + (before / res.maxHp * 100).toFixed(1) + '%" data-to="' + (res.hp / res.maxHp * 100).toFixed(1) + '"></i></div>' +
      '<div class="kdr-rscore"><b>' + res.hp + '<small>/' + res.maxHp + '</small></b><span>' + (res.lost ? 'lost ' + res.lost + ' health' : 'no leaks') + ' &middot; ' + fmt(res.kos) + ' KOs</span></div>';
    if (res.lines.length) h += '<div class="kdr-pay">' + res.lines.map((l, i) => '<div style="--i:' + i + '"><span>' + esc(l[0]) + '</span><b>+' + l[1] + '</b></div>').join('') + '<div class="tot"><span>Gold</span><b>+' + res.gold + '</b></div></div>';
    if (res.healed) h += '<p class="good">' + gl('flame') + ' The Warden\'s fall heals ' + res.healed + '.</p>';
    if (res.feats && res.feats.length) h += '<p class="new">' + res.feats.map((f) => 'Feat: ' + esc(Run.FEATS[f])).join('<br>') + '</p>';
    h += '<div class="kdr-mfoot"><button class="kdr-btn go" data-a="afterFight">' + (res.runOver ? 'See how the run went' : 'Back to the route') + '</button></div></div></div>';
    return h;
  }
  function animateResult() {
    const fill = layer.querySelector('.kdr-meter .fill');
    if (!fill) return;
    const to = +fill.dataset.to, from = parseFloat(fill.style.width);
    const ease = KD.Anim && KD.Anim.ease ? KD.Anim.ease.inOutCubic : (t) => t;
    const t0 = performance.now() + 250, dur = 700;
    const tick = (now) => {
      if (!fill.isConnected) return;
      const t = Math.max(0, Math.min(1, (now - t0) / dur));
      fill.style.width = (from + (to - from) * ease(t)).toFixed(2) + '%';
      if (t < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  function endHtml(res) {
    const run = ui.modal.run;
    let h = '<div class="kdr-modal end"><div class="kdr-scroll"><div class="roll"></div><div class="paper">' +
      '<b class="big">' + (res.won ? 'A route remembered' : 'The route ends here') + '</b>' +
      '<p>' + esc(Run.KIT_BY[run.kit].name) + ' &middot; Peril ' + run.peril + (run.daily ? ' &middot; Daily Route' : '') + ' &middot; reached act ' + (run.act + 1) + '</p>' +
      '<div class="kdr-vs"><span><b>' + fmt(run.score) + '</b>score' + (res.best ? ' (best!)' : '') + '</span><span><b>' + run.fights + '</b>fights</span><span><b>' + fmt(run.kos) + '</b>KOs</span><span><b>+' + res.lore + '</b>Lore</span></div>' +
      '<div class="kdr-endrack">' + run.charms.map((id) => charmIcon(id)).join('') + '</div>';
    if (res.unlocks.length) h += '<p class="new">Unlocked: ' + res.unlocks.map(esc).join(', ') + '</p>';
    h += '<div class="kdr-mfoot"><button class="kdr-btn go" data-a="toFront">To the Keeper\'s table</button></div></div><div class="roll"></div></div></div>';
    return h;
  }

  // ------------------------------------------------------------ almanac
  function almanacHtml() {
    const meta = Run.meta();
    const tabs = [['charms', 'Charms'], ['kits', 'Kits'], ['wardens', 'Wardens'], ['feats', 'Feats'], ['peril', 'Peril']];
    let h = '<div class="kdr-modal almanac"><div class="kdr-alm"><div class="kdr-atabs">' + tabs.map((t) => '<button class="' + (ui.almanac === t[0] ? 'on' : '') + '" data-tab="' + t[0] + '">' + t[1] + '</button>').join('') +
      '<button class="x" data-a="closeModal" title="Close (Esc)">' + gl('back') + '</button></div><div class="kdr-abody">';
    if (ui.almanac === 'charms') {
      const seen = Run.CHARMS.filter((c) => meta.seen[c.id]).length;
      h += '<p class="dim">' + seen + ' of ' + Run.CHARMS.length + ' charms found. Charms you have held are written in full.</p><div class="kdr-agrid">' + Run.CHARMS.map((c) => {
        const ok = Run.unlockedCharm(c, meta), known = !!meta.seen[c.id];
        if (!ok) return '<div class="kdr-aent locked"><span class="kdr-ch">' + gl('lock') + '</span><b>???</b><small>' + esc(Run.unlockText(c)) + '</small></div>';
        if (!known) return '<div class="kdr-aent unseen"><span class="kdr-ch r-' + c.rarity + '">' + gl(c.glyph) + '</span><b>???</b><small>' + Run.RARITY_NAMES[c.rarity] + ' &middot; ' + Run.ARCH_NAMES[c.arch] + '</small></div>';
        return '<div class="kdr-aent">' + charmIcon(c.id) + '<b>' + esc(c.name) + '</b><small>' + Run.RARITY_NAMES[c.rarity] + ' &middot; ' + Run.ARCH_NAMES[c.arch] + '</small><p>' + esc(c.desc) + '</p></div>';
      }).join('') + '</div>';
    } else if (ui.almanac === 'kits') {
      h += '<p class="dim">Win a run with a kit to stamp its seal for that Peril.</p><div class="kdr-agrid kits">' + Run.KITS.map((k) => {
        const ok = Run.unlockedKit(k, meta), s = meta.seals[k.id];
        return '<div class="kdr-aent' + (ok ? '' : ' locked') + '"><b>' + esc(ok ? k.name : '???') + '</b>' + (ok ? '<span class="tw">' + k.strikers.map(tIcon).join('') + '</span><p>' + esc(k.blurb) + '</p>' : '<small>' + esc(Run.unlockText(k)) + '</small>') +
          '<span class="seals">' + Run.PERIL.map((p) => '<i class="' + (s != null && s >= p.n ? 'on' : '') + '" style="--c:' + Run.SEALS[p.n] + '"></i>').join('') + '</span></div>';
      }).join('') + '</div>';
    } else if (ui.almanac === 'wardens') {
      const ids = [1, 2, 3, 4, 5, 6, 7, 8].map((w) => Run.worldInfo(w)).filter((w) => w.boss);
      h += '<div class="kdr-agrid">' + ids.map((w) => {
        const n = meta.wardens[w.boss] || 0;
        return '<div class="kdr-aent' + (n ? '' : ' unseen') + '"><span class="kdr-ch">' + gl('skull') + '</span><b>' + esc(n ? enemyName(w.boss) : '???') + '</b><small>' + esc(w.name) + '</small><p>' + (n ? 'Beaten ' + n + (n === 1 ? ' time' : ' times') : 'Not beaten yet') + '</p></div>';
      }).join('') + '</div>';
    } else if (ui.almanac === 'feats') {
      const unl = {};
      Run.CHARMS.forEach((c) => { if (c.feat) unl[c.feat] = (unl[c.feat] || []).concat('Charm: ' + c.name); });
      Run.KITS.forEach((k) => { if (k.feat) unl[k.feat] = (unl[k.feat] || []).concat('Kit: ' + k.name); });
      h += '<div class="kdr-feats">' + Object.keys(Run.FEATS).map((f) => '<div class="' + (meta.feats[f] ? 'done' : '') + '">' + gl(meta.feats[f] ? 'check' : 'starOff') + '<b>' + esc(Run.FEATS[f]) + '</b><small>' + esc((unl[f] || []).join(', ') || 'Bragging rights') + '</small></div>').join('') + '</div>';
    } else {
      h += '<div class="kdr-feats">' + Run.PERIL.map((p) => '<div class="' + (p.n <= meta.perilMax ? 'done' : '') + '"><i class="pp" style="--c:' + Run.SEALS[p.n] + '">' + p.n + '</i><b>' + esc(p.name) + '</b><small>' + esc(p.desc) + (p.n ? ' Scores x' + Run.perilScore(p.n).toFixed(2) + '.' : '') + '</small></div>').join('') + '</div>';
    }
    h += '</div></div></div>';
    return h;
  }

  // ------------------------------------------------------------ actions
  function startFight(resume) {
    const run = Run.current;
    const f = Run.fightOpts(run);
    if (!f) return;
    RunUI.close();
    KD.UI.startRun(f.arenaId, 'normal', [], { run: f, waves: f.waves, resume: resume || undefined });
  }
  function continueRun() {
    const run = Run.current;
    if (!run) return;
    if (run.inFight && run.pos === run.inFight) {
      let resume = null;
      try {
        const s = window.Progress && Progress.loadRunState && Progress.loadRunState();
        if (s && s.v === 1 && s.run && s.run.node === run.inFight) resume = s;
      } catch (e) { /* ignore */ }
      startFight(resume);
      return;
    }
    render();
  }
  RunUI.fightOver = function (G, summary) {
    const res = Run.fightEnded(G, summary);
    ensure();
    ui.modal = { type: 'result', res: res || { won: false, hp: 0, maxHp: 1, lost: 0, lines: [], kos: 0, feats: [] } };
    render();
  };
  function afterFight() {
    const res = ui.modal && ui.modal.res;
    ui.modal = null;
    if (res && res.runOver) { showEnd(); return; }
    render();
  }
  function showEnd() {
    const run = Run.current;
    if (!run) { render(); return; }
    const res = Run.finish();
    ui.modal = { type: 'end', res, run };
    render();
  }
  function takeCharm(i, slot) {
    const run = Run.current;
    if (Run.choose(run, i, slot)) { ui.replace = null; ui.sel = -1; render(); return; }
    if (run.pending && run.pending.type === 'charm' && run.charms.length >= Run.RACK) { ui.replace = { kind: 'pick', i }; render(); }
  }

  function onClick(ev) {
    const b = ev.target.closest('button');
    if (!b || b.disabled) return;
    const run = Run.current;
    const d = b.dataset;
    if (d.kit) { ui.kit = d.kit; render(); return; }
    if (d.peril) { ui.peril = +d.peril; render(); return; }
    if (d.tab) { ui.almanac = d.tab; render(); return; }
    if (d.node) {
      if (!run || run.pending) return;
      const r = Run.step(run, d.node);
      if (!r) return;
      b.classList.add('stamp');
      ui.hover = null;
      setTimeout(() => { if (r === 'fight') startFight(); else render(); }, 260);
      return;
    }
    if (d.slot != null) {
      const i = +d.slot;
      if (ui.replace) {
        const rp = ui.replace;
        ui.replace = null;
        if (rp.kind === 'pick') takeCharm(rp.i, i);
        else if (rp.kind === 'buy') { Run.buy(run, rp.i, i); render(); }
        return;
      }
      ui.sel = ui.sel === i ? -1 : i; render(); return;
    }
    if (d.pick != null) {
      if (!run || !run.pending) return;
      if (String(d.pick)[0] === 'b') {
        const i = +String(d.pick).slice(1);
        const it = run.pending.items[i];
        if (it && it.kind === 'charm' && run.charms.length >= Run.RACK) { ui.replace = { kind: 'buy', i }; render(); return; }
        if (Run.buy(run, i)) render();
        return;
      }
      const i = +d.pick;
      const p = run.pending;
      const o = p.type === 'charm' ? { kind: 'charm' } : p.options[i];
      if (o && o.kind === 'charm' && run.charms.length >= Run.RACK) { ui.replace = { kind: 'pick', i }; render(); return; }
      takeCharm(i);
      return;
    }
    if (d.curio != null) { Run.curioChoose(run, +d.curio); render(); return; }
    if (d.hearth) { Run.hearth(run, d.hearth); render(); return; }
    if (d.card && ui.modal && ui.modal.type === 'deck') {
      const u = +d.card, mode = ui.modal.mode;
      if (mode === 'upgrade') Run.hearth(run, 'upgrade', u);
      else if (mode === 'burn') Run.hearth(run, 'burn', u);
      else if (mode === 'shopBurn') Run.shopBurn(run, u);
      else return;
      ui.modal = null; render(); return;
    }
    switch (d.a) {
      case 'begin': Run.newRun({ kit: ui.kit, peril: ui.peril }); ui.confirmAbandon = false; render(); break;
      case 'daily': Run.newRun({ daily: true }); render(); break;
      case 'continue': continueRun(); break;
      case 'abandon': ui.confirmAbandon = true; render(); break;
      case 'abandon2': { const r = Run.current; const res = Run.abandon(); ui.confirmAbandon = false; if (r && res) { ui.modal = { type: 'end', res, run: r }; } render(); break; }
      case 'almanac': ui.modal = { type: 'almanac' }; render(); break;
      case 'closeModal': ui.modal = null; render(); break;
      case 'hub': if (opts.onHub) opts.onHub('play'); break;
      case 'leave': Run.save(); Run.current = null; render(); break;
      case 'toFront': ui.modal = null; Run.current = null; render(); break;
      case 'skip': Run.choose(run, -1); ui.replace = null; render(); break;
      case 'cancelReplace': ui.replace = null; render(); break;
      case 'left': if (Run.moveCharm(run, ui.sel, -1)) ui.sel--; render(); break;
      case 'right': if (Run.moveCharm(run, ui.sel, 1)) ui.sel++; render(); break;
      case 'sell': Run.sellCharm(run, ui.sel); ui.sel = -1; render(); break;
      case 'reroll': Run.reroll(run); render(); break;
      case 'viewDeck': ui.modal = { type: 'deck', mode: null }; render(); break;
      case 'pickUpgrade': ui.modal = { type: 'deck', mode: 'upgrade' }; render(); break;
      case 'pickBurn': ui.modal = { type: 'deck', mode: 'burn' }; render(); break;
      case 'shopBurn': ui.modal = { type: 'deck', mode: 'shopBurn' }; render(); break;
      case 'leaveShop': Run.leaveShop(run); ui.replace = null; render(); break;
      case 'afterFight': afterFight(); break;
      case 'bank': showEnd(); break;
      case 'endless': Run.goEndless(run); render(); break;
      default: break;
    }
  }
  function onHover(ev) {
    const b = ev.target.closest && ev.target.closest('[data-node]');
    const id = b ? b.dataset.node : null;
    if (!id || id === ui.hover || !Run.current) return;
    ui.hover = id;
    const pk = layer.querySelector('.kdr-peek');
    if (pk) pk.innerHTML = peekHtml(Run.current);
  }
  document.addEventListener('keydown', (ev) => {
    if (!RunUI.isOpen()) return;
    const bk = document.getElementById('kd-bosskey');
    if (bk && bk.classList.contains('on')) return;
    if (ev.key === 'Escape' && ui.modal && ui.modal.type === 'almanac') { ui.modal = null; render(); return; }
    const run = Run.current;
    if (/^[1-3]$/.test(ev.key) && run && run.pending && (run.pending.type === 'draft' || run.pending.type === 'charm') && !ui.modal) {
      const c = layer.querySelector('[data-pick="' + (+ev.key - 1) + '"]');
      if (c) c.click();
    }
  });

  // ------------------------------------------------------------ in-fight side panel
  RunUI.sideHtml = function (G) {
    const f = G.run;
    if (!f) return '';
    const run = Run.current;
    return '<div class="kdr-hud"><div class="t">' + esc(f.title) + '</div>' +
      (run && run.charms.length ? '<div class="ch">' + run.charms.map((id) => charmIcon(id)).join('') + '</div>' : '') + '</div>';
  };
  // The hand: cards you can play this wave.
  RunUI.handHtml = function (G) {
    const D = G.deck;
    if (!D) return '';
    let h = '<div class="kdr-hand"><div class="kdr-hh"><b>Hand</b><span title="Draw pile / discard">' + gl('scroll') + D.draw.length + ' &middot; ' + gl('flameOut') + D.discard.length + '</span></div>';
    if (!D.hand.length) h += '<p class="kd-hint">No cards left this wave. You draw 5 more when it is cleared.</p>';
    h += D.hand.map((u, i) => {
      const c = Run.cardBy(u);
      if (!c) return '';
      const d = Run.describeCard(c), cost = Run.cardCost(G, c);
      return '<button class="kdr-hc ' + d.cls + (G.placingCard === u ? ' on' : '') + (G.coins < cost ? ' poor' : '') + '" data-card="' + u + '" title="' + esc(d.desc) + '" style="--i:' + i + '">' +
        '<span class="ic">' + (d.tower ? tIcon(d.tower) : gl(d.glyph)) + '</span><b>' + esc(d.name) + '</b>' + (c.el ? elDot(c.el) : '') +
        '<span class="cost">' + (cost === 0 ? 'free' : cost) + '</span><kbd>' + (i < 9 ? i + 1 : '') + '</kbd></button>';
    }).join('');
    return h + '</div>';
  };
})();

/* Knockout Defense: stage worlds and interactive stage elements.
 *
 * One arena per story world (ids match StoryData.themes), each with stage
 * elements that react to enemies and towers: boost buoys, rune geysers, warp portals,
 * trapdoors, sifting grates, a turntable, tide pools that conduct Zapper
 * shocks, bounce bulbs, spore puffballs, lightning rods, wind lanes, thin ice,
 * a cargo crane, downdraft vortices, a bell and a swaying anchor.
 *
 * Engine hooks used (see ENGINE.md "Stage"): KD.Stage.arenaFor(arenaId, story),
 * setup(ctx, story), update(ctx), modifyHit(ctx, e, hit), onHit(ctx, e, hit, res),
 * onWave(ctx, n), sideHtml(G). Rendering lives in src/stage-render.js.
 * Arena data must stay JSON (the engine deep-copies it); runtime state lives
 * on arena.stageRt. All designs are original.
 */
(function () {
  'use strict';
  const KD = (window.KD = window.KD || {});
  const TAU = Math.PI * 2;
  const hyp = Math.hypot;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const rectHas = (r, x, y) => x >= r[0] && x <= r[0] + r[2] && y >= r[1] && y <= r[1] + r[3];

  // ---------------------------------------------------------------- worlds
  // Arc of path points around a center (used by the Tidewheel turntable).
  function arc(cx, cy, r, a0, a1, n) {
    const pts = [];
    for (let i = 0; i <= n; i++) {
      const a = a0 + (a1 - a0) * (i / n);
      pts.push([Math.round(cx + Math.cos(a) * r), Math.round(cy + Math.sin(a) * r)]);
    }
    return pts;
  }

  const WORLDS = {
    plaza: {
      name: 'Breakwater Plaza', world: 1,
      blurb: 'A seaside plaza on a ley line. Boost buoys, and rune geysers that erupt under the path.',
      plats: [[120, 90, 560, 400], [680, 230, 220, 130]],
      pits: [],
      movers: [],
      path: [[130, 150], [560, 150], [560, 300], [220, 300], [220, 430], [640, 430], [640, 295], [890, 295]],
      theme: { ground: '#3d4a73', edge: '#feca57', path: '#5a6690', sky: ['#1b2340', '#2a5d7a'] },
      sea: '#1f6f9a',
      elements: [
        { type: 'booster', x: 380, y: 225, r: 30 },
        { type: 'booster', x: 400, y: 368, r: 30 },
        { type: 'booster', x: 790, y: 345, r: 26 },
        { type: 'geyser', x: 330, y: 430, r: 34, every: 600, warn: 120, first: 300 },
        { type: 'geyser', x: 560, y: 225, r: 34, every: 600, warn: 120, first: 600 },
      ],
      freePlayMods: [],
    },
    sieve: {
      name: 'The Sieve', world: 2,
      blurb: 'A floor full of holes. Grates sift out anything past 100%, pressure plates spring trapdoors.',
      plats: [[90, 70, 780, 460]],
      pits: [[250, 180, 100, 100], [470, 330, 110, 100], [650, 140, 90, 90], [170, 410, 80, 70]],
      movers: [],
      path: [[90, 300], [380, 300], [380, 110], [600, 110], [600, 280], [870, 280]],
      theme: { ground: '#4b3f63', edge: '#a29bfe', path: '#5d5080', sky: ['#1e1a2e', '#3b1438'] },
      holes: [{ rect: [446, 92, 56, 36] }, { rect: [722, 262, 56, 36] }],
      elements: [
        { type: 'grate', rect: [150, 286, 60, 28], threshold: 100 },
        { type: 'grate', rect: [586, 160, 28, 60], threshold: 100 },
        { type: 'trapdoor', hole: 0, plate: [500, 185], plateR: 28, open: 200, cool: 150 },
        { type: 'trapdoor', hole: 1, plate: [748, 355], plateR: 28, open: 200, cool: 150 },
      ],
      freePlayMods: [],
    },
    tidewheel: {
      name: 'Tidewheel', world: 3,
      blurb: 'A turning clock-arena. Towers ride the wheel; tide pools conduct Zapper shocks.',
      plats: [[70, 80, 820, 440]],
      pits: [],
      movers: [{ rect: [0, 0, 110, 60], from: [160, 528], to: [690, 528], period: 600 }],
      path: [].concat([[70, 460], [315, 460]], arc(480, 300, 165, Math.PI, Math.PI * 2, 10), [[645, 140], [890, 140]]),
      theme: { ground: '#2f5d73', edge: '#48dbfb', path: '#3f7690', sky: ['#0f2a3a', '#0f3f4f'] },
      elements: [
        { type: 'turntable', x: 480, y: 300, r: 118, speed: 0.006 },
        { type: 'water', rect: [140, 380, 90, 140], every: 720, flood: 480, first: 0 },
        { type: 'water', rect: [730, 80, 90, 140], every: 720, flood: 480, first: 360 },
        { type: 'water', rect: [420, 108, 120, 52], every: 720, flood: 480, first: 180 },
      ],
      freePlayMods: [],
    },
    glasshouse: {
      name: 'Glasshouse Gardens', world: 4,
      blurb: 'A greenhouse. Bounce bulbs kick enemies toward the edge; puffballs burst into floaty spores.',
      plats: [[100, 70, 760, 460]],
      pits: [],
      movers: [],
      path: [[100, 140], [760, 140], [760, 300], [200, 300], [200, 460], [860, 460]],
      theme: { ground: '#2e5940', edge: '#7bed9f', path: '#3f7352', sky: ['#10291e', '#1d4a3a'] },
      elements: [
        { type: 'bulb', x: 470, y: 220, r: 22 },
        { type: 'bulb', x: 330, y: 382, r: 22 },
        { type: 'bulb', x: 640, y: 380, r: 22 },
        { type: 'puff', x: 250, y: 222, r: 18 },
        { type: 'puff', x: 650, y: 222, r: 18 },
        { type: 'puff', x: 480, y: 384, r: 18 },
      ],
      freePlayMods: ['vines'],
    },
    stormspire: {
      name: 'Stormspire', world: 5,
      blurb: 'Islands in a storm. Lightning rods supercharge Zappers; wind lanes blow launched enemies into the gaps.',
      plats: [[60, 150, 220, 300], [370, 100, 220, 400], [680, 150, 220, 300], [280, 280, 90, 40], [590, 280, 90, 40]],
      pits: [],
      movers: [
        { rect: [0, 0, 120, 70], from: [140, 505], to: [700, 505], period: 600 },
        { rect: [0, 0, 100, 60], from: [600, 30], to: [250, 30], period: 480 },
      ],
      path: [[60, 200], [220, 200], [220, 300], [420, 300], [420, 150], [540, 150], [540, 300], [740, 300], [740, 400], [900, 400]],
      theme: { ground: '#3b3f5c', edge: '#f9f871', path: '#50557a', sky: ['#15182b', '#2c2f55'] },
      elements: [
        { type: 'rod', x: 130, y: 390 },
        { type: 'rod', x: 480, y: 440 },
        { type: 'rod', x: 830, y: 215 },
        { type: 'windlane', rect: [0, 160, 960, 56], dir: 1 },
        { type: 'windlane', rect: [0, 420, 960, 56], dir: -1 },
      ],
      freePlayMods: ['lightning'],
    },
    frostline: {
      name: 'Frostline Docks', world: 6,
      blurb: 'Frozen docks. Everything slides. Thin ice cracks under heavy landings; a crane swings cargo across every lane.',
      plats: [[80, 80, 800, 440]],
      pits: [[290, 205, 90, 60], [600, 345, 100, 70], [150, 370, 70, 50], [760, 200, 70, 60]],
      movers: [],
      path: [[80, 160], [700, 160], [700, 300], [240, 300], [240, 450], [880, 450]],
      theme: { ground: '#8fb8d4', edge: '#e0f7ff', path: '#d8eefa', sky: ['#16283a', '#2c4a66'] },
      sea: '#0e2a40', waterPits: true,
      holes: [{ rect: [430, 138, 76, 44] }, { rect: [430, 278, 76, 44] }, { rect: [430, 428, 76, 44] }],
      elements: [
        { type: 'thinice', hole: 0 },
        { type: 'thinice', hole: 1 },
        { type: 'thinice', hole: 2 },
        { type: 'swinger', look: 'crate', pivot: [-170, 305], len: 640, amp: 0.34, period: 300, r: 26,
          damage: 5, baseKb: 16, kbGrowth: 38 },
      ],
      freePlayMods: ['ice'],
    },
    underdraft: {
      name: 'The Underdraft', world: 7,
      blurb: 'Islands over the endless fall. Low gravity; downdraft vortices drag launched enemies under.',
      plats: [[140, 100, 300, 180], [520, 120, 300, 170], [140, 330, 300, 170], [520, 320, 300, 180],
        [440, 160, 80, 40], [610, 285, 60, 40], [440, 400, 80, 40]],
      pits: [],
      movers: [{ rect: [0, 0, 80, 60], from: [30, 230], to: [30, 380], period: 720 }],
      path: [[140, 180], [640, 180], [640, 420], [300, 420], [150, 420]],
      theme: { ground: '#2c1f3d', edge: '#9b59b6', path: '#3d2b55', sky: ['#0a0710', '#1d0f2e'] },
      elements: [
        { type: 'vortex', x: 480, y: 305, r: 150, core: 36 },
        { type: 'vortex', x: 905, y: 300, r: 130, core: 36 },
      ],
      freePlayMods: ['low_gravity'],
    },
    anchor: {
      name: 'The Anchor', world: 8,
      blurb: 'The deck on the great chain. It sways, the blast lines move, a swinging anchor and the Final Bell.',
      plats: [[110, 90, 740, 420]],
      pits: [],
      movers: [],
      path: [[110, 170], [740, 170], [740, 330], [220, 330], [220, 450], [850, 450]],
      theme: { ground: '#4a3b2a', edge: '#d4a373', path: '#5e4b36', sky: ['#0d0a14', '#2a1a2e'] },
      elements: [
        { type: 'bell', x: 480, y: 250, r: 30, cool: 360 },
        { type: 'swinger', look: 'anchor', pivot: [-200, 390], len: 610, amp: 0.36, period: 420, r: 30,
          damage: 6, baseKb: 20, kbGrowth: 40 },
        { type: 'tilt', period: 1320, amount: 0.05 },
      ],
      freePlayMods: ['low_gravity', 'anchor_sway'],
    },
  };

  // Plain-language tips shown in the side panel and as build-phase callouts.
  const INFO = {
    booster: ['Boost Buoy', 'Launch enemies through it: +60% speed and they stay airborne longer.'],
    geyser: ['Rune Geyser', 'The rune glows, then erupts: everything standing on it is blasted toward the nearest edge. The higher their %, the farther they fly.'],
    portal: ['Warp Portals', 'Launch an enemy into the blue portal and it shoots out of the gold one, flung toward the edge.'],
    starfall: ['Starfall', 'Falling stars hit the path where the rings appear: +15% and a blast to enemies, and towers caught under one are stunned.'],
    surge: ['Tide Surge', 'Every 14s a wave sweeps the lower lanes toward the sea. The higher their %, the farther they wash.'],
    grate: ['Sifting Grate', 'Enemies at 100%+ fall straight through. Bosses need 150%.'],
    trapdoor: ['Trapdoor + Plate', 'Knock an enemy onto the plate (or spike it there) and the linked trapdoor on the path drops open.'],
    turntable: ['Turntable', 'Towers on the wheel ride around it. Spinners on it hit 35% harder. It flings sliding enemies outward.'],
    water: ['Tide Pool', 'Floods and drains. Wet enemies are slower, and a Zapper hit arcs to every wet enemy.'],
    bulb: ['Bounce Bulb', 'Anything launched into it gets kicked hard toward the nearest edge.'],
    puff: ['Puffball', 'Bursts when hit, blown by a Gale or bumped. Spores make enemies floaty (+35% knockback). Gales push the cloud.'],
    rod: ['Lightning Rod', 'Charges up and strikes: +18% to nearby enemies and Zappers nearby get supercharged. Launch an enemy into a charged rod to set it off early.'],
    windlane: ['Wind Lane', 'Blows launched enemies sideways into the gaps. A Gale aimed with the wind doubles it.'],
    thinice: ['Thin Ice', 'Cracks under heavy landings, Spiker hits and big Slugger hits. Third crack opens a hole on the path.'],
    swinger: ['Swinging Cargo', 'Sweeps across the lanes and smacks every enemy it passes. Towers under its arc get stunned too.'],
    anchor: ['The Great Anchor', 'Swings across the lower lanes and clangs every enemy it passes toward the edge. Towers under its arc get stunned too.'],
    vortex: ['Downdraft', 'Pulls launched and recovering enemies into the void. A Gale blowing into it spins it up.'],
    bell: ['The Final Bell', 'Launch an enemy into it: BONG. Every enemy on stage takes 10% and is stunned.'],
    grabber: ['Called Shot', 'Grabbers set to throw toward the edge aim at the nearest stage target instead (buoys, bulbs, plates, rods, the bell, vortices) while the enemy is under 90%.'],
    tilt: ['Anchor Sway', 'The deck tilts back and forth; launched enemies drift downhill.'],
  };
  const MOD_INFO = {
    wind_right: ['Crosswind', 'Launches drift to the right.'],
    wind_shifting: ['Shifting Winds', 'Wind and wind lanes flip every wave.'],
    fast_platform: ['Fast Gears', 'Moving parts run at double speed.'],
    vines: ['Vines', 'Vine patches on the path slow enemies so they bunch up.'],
    falling_glass: ['Falling Glass', 'Panes drop where the shadow grows. Stuns enemies and towers alike.'],
    lightning: ['Lightning', 'Strikes where the ring appears: +30% to enemies, stuns towers. Rods nearby draw it in.'],
    ice: ['Ice', 'Everything slides farther after a hit.'],
    low_gravity: ['Low Gravity', 'Launched enemies float farther. So do recoveries.'],
    anchor_sway: ['Moving Blast Lines', 'One blast line moves in each wave. Watch the red line.'],
    stale_harsh: ['Harsh Stale', 'Repeated hits from one tower go stale twice as fast.'],
    budget_tight: ['Tight Budget', 'Start with half the coins.'],
    jabber_only_start: ['Jabbers Only', 'Only Jabbers until wave 3.'],
  };

  // Register the worlds as arenas (free play lists every KD.ARENAS entry).
  KD.ARENAS = KD.ARENAS || {};
  Object.keys(WORLDS).forEach((id) => {
    const w = WORLDS[id];
    KD.ARENAS[id] = {
      id, name: w.name, blurb: w.blurb, world: w.world,
      plats: w.plats, pits: w.pits, movers: w.movers, path: w.path,
      holes: (w.holes || []).map((h) => ({ rect: h.rect.slice(), open: false })),
      friction: KD.FRICTION || 0.92, wind: 0, theme: w.theme,
      stage: { world: id, sea: w.sea || null, waterPits: !!w.waterPits, elements: w.elements, freePlayMods: w.freePlayMods },
    };
  });
  KD.STAGE_WORLDS = WORLDS;

  // ---------------------------------------------------------------- helpers
  let ST = null; // runtime for the current run (also on arena.stageRt for the renderer)

  function G() { return KD.Game && KD.Game.state(); }
  function stOf(e) { return e._st || (e._st = { cd: {}, wet: 0, spores: 0 }); }
  function live(e) { return e && !e.dead && !e.falling; }
  function speed(e) { return hyp(e.vx || 0, e.vy || 0); }
  function launched(e) { return live(e) && (e.airborne || e.hitstun > 0) && speed(e) > 0.6; }
  function sliding(e) { return live(e) && !e.airborne && speed(e) > 0.4; }
  function isBoss(e) { return !!(e.def && e.def.boss); }
  function ready(e, key, frames) {
    const s = stOf(e), f = ST.frame;
    if (s.cd[key] && f - s.cd[key] < frames) return false;
    s.cd[key] = f;
    return true;
  }
  function tag(e, name) { const s = stOf(e); s.tag = name; s.tagAt = ST.frame; }
  function say(ctx, text, x, y, color) { ctx.text(text, x, y, color || '#9bf6ff'); }
  function addPct(e, n) { e.percent = Math.min(999, (e.percent || 0) + n); }
  function onPathWalk(ctx, e) { return !e.airborne && speed(e) < 0.05 && !e.recovering && ctx.distToPath(e.x, e.y) < 5; }
  // slow a walking enemy by a fraction this frame (pull its path progress back)
  function slowWalk(ctx, e, frac) { if (onPathWalk(ctx, e) && !e.stun && !e.freeze) e.pathDist = Math.max(0, e.pathDist - (e.speed || 0.7) * frac); }
  function towersNear(ctx, x, y, r) { return ctx.towers.filter((t) => hyp(t.x - x, t.y - y) <= r); }
  function rangeOf(t) { try { return KD.Game.towerStat(t, 'range'); } catch (e) { return t.def.range || 80; } }
  function galeCovers(t, x, y, slack) {
    if (t.type !== 'gale') return false;
    const aim = t.aim !== undefined ? t.aim : (t.data && t.data.aim) || 0;
    const d = hyp(x - t.x, y - t.y);
    if (d > rangeOf(t) + (slack || 0)) return false;
    const cone = ((t.data && t.data.stats && t.data.stats.coneDeg) || 50) * Math.PI / 360 + 0.15;
    const a = Math.atan2(y - t.y, x - t.x) - aim;
    return Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) <= cone;
  }
  function galeAim(t) { return t.aim !== undefined ? t.aim : (t.data && t.data.aim) || 0; }
  function stun(ctx, e, frames) { e.stun = Math.max(e.stun || 0, frames); }
  function zapHit(ctx, e, dmg, stunF) {
    return ctx.hit(e, { damage: dmg, baseKb: 0, kbGrowth: 0, noKb: true, angle: 0, source: 'stage', stun: stunF, ranged: true, noStale: true });
  }

  // ---------------------------------------------------------------- element logic
  const EL = {};

  // Boost Buoy: launched enemies passing through speed up and stay airborne.
  EL.booster = {
    update(el, ctx) {
      if (el.flash > 0) el.flash--;
      for (const e of ctx.enemies) {
        if (!launched(e)) continue;
        if (hyp(e.x - el.x, e.y - el.y) > el.r + e.radius) continue;
        if (!ready(e, 'boost' + el.i, 40)) continue;
        const s = speed(e), ns = Math.min(28, s * 1.6 + 1.5);
        e.vx *= ns / s; e.vy *= ns / s;
        e.hitstun = Math.max(e.hitstun, 22) + 10; e.airborne = true;
        addPct(e, 4);
        el.flash = 18;
        tag(e, 'BUOY');
        ctx.fx('stageBoost', el.x, el.y, { color: '#feca57' });
        say(ctx, 'BOOST!', el.x, el.y - 26, '#feca57');
      }
    },
  };

  // Rune Geyser: a ley-line vent under the path. Glows (warn), then erupts:
  // enemies on it get launched toward the nearest edge, scaled by their %.
  EL.geyser = {
    init(el, ctx) { el.next = el.first || el.every; el.state = 'calm'; el.t = 0; el.kick = ctx.nearestEdgeAngle(el.x, el.y); },
    update(el, ctx, G) {
      if (G.phase !== 'wave') { if (el.state === 'calm') el.next = Math.max(el.next, ST.waveFrame + (el.first || el.every)); else el.state = 'calm'; return; }
      const f = ST.frame;
      if (el.state === 'calm' && f >= el.next - el.warn) el.state = 'warn';
      if (el.state === 'warn' && f >= el.next) {
        el.state = 'erupt'; el.t = 0; ctx.shake(4);
        ctx.fx('stageBoost', el.x, el.y, { color: '#c77dff' });
        say(ctx, 'ERUPT!', el.x, el.y - 30, '#e0aaff');
        for (const e of ctx.enemiesNear(el.x, el.y, el.r)) {
          const res = ctx.hit(e, { damage: 8, baseKb: 34, kbGrowth: 42, angle: el.kick + (ctx.rng() - 0.5) * 0.3, source: 'stage', noStale: true, ranged: true });
          if (res) tag(e, 'GEYSER');
        }
      }
      if (el.state === 'erupt' && ++el.t > 40) { el.state = 'calm'; el.next = f + el.every; }
    },
  };

  // Warp Portals: a launched enemy that flies into the entry gate comes out of
  // the exit gate faster, flung toward the nearest edge.
  EL.portal = {
    init(el, ctx) { el.kick = ctx.nearestEdgeAngle(el.bx, el.by); el.flashA = 0; el.flashB = 0; },
    update(el, ctx) {
      if (el.flashA > 0) el.flashA--;
      if (el.flashB > 0) el.flashB--;
      for (const e of ctx.enemies) {
        if (!launched(e)) continue;
        if (hyp(e.x - el.ax, e.y - el.ay) > el.r + e.radius * 0.5) continue;
        if (!ready(e, 'warp' + el.i, 50)) continue;
        const v = Math.min(26, Math.max(7, speed(e) * 1.4 + 2));
        e.x = el.bx + Math.cos(el.kick) * 10; e.y = el.by + Math.sin(el.kick) * 10;
        e.vx = Math.cos(el.kick) * v; e.vy = Math.sin(el.kick) * v;
        e.hitstun = Math.max(e.hitstun, 26); e.airborne = true; e.recovering = false;
        el.flashA = 20; el.flashB = 20;
        tag(e, 'PORTAL');
        ctx.fx('stageBoost', el.bx, el.by, { color: '#ffd166' });
        say(ctx, 'WARP!', el.bx, el.by - 28, '#ffd166');
      }
    },
  };

  // Tide Surge: a wave front crosses a band and shoves everything in it.
  EL.surge = {
    init(el) { el.next = el.first || el.every; el.state = 'calm'; el.front = 0; },
    update(el, ctx, G) {
      if (G.phase !== 'wave') { if (el.state === 'calm') el.next = Math.max(el.next, ST.waveFrame + (el.first || el.every)); return; }
      const f = ST.frame;
      if (el.state === 'calm' && f >= el.next - el.warn) { el.state = 'warn'; }
      if (el.state === 'warn' && f >= el.next) {
        el.state = 'surge'; el.start = f; el.hit = {}; ctx.shake(3);
        say(ctx, 'SURGE!', el.band[0] + el.band[2] / 2, el.band[1] + 10, '#e8fbff');
      }
      if (el.state === 'surge') {
        const t = (f - el.start) / el.dur;
        const b = el.band, vertical = el.dir[1] !== 0;
        const len = vertical ? b[3] : b[2];
        el.front = clamp(t, 0, 1) * len;
        const fy = b[1] + (el.dir[1] < 0 ? b[3] - el.front : el.front);
        const fx = b[0] + (el.dir[0] < 0 ? b[2] - el.front : el.front);
        for (const e of ctx.enemies) {
          if (!live(e) || el.hit[e.uid]) continue;
          if (!rectHas(b, e.x, e.y)) continue;
          const passed = vertical ? (el.dir[1] > 0 ? e.y <= fy : e.y >= fy) : (el.dir[0] > 0 ? e.x <= fx : e.x >= fx);
          if (!passed) continue;
          el.hit[e.uid] = 1;
          const w = Math.max(50, e.weight || 100);
          const v = (2.6 + (e.percent || 0) * 0.042) * Math.sqrt(100 / w) * (isBoss(e) ? 0.5 : 1);
          e.vx += el.dir[0] * v; e.vy += el.dir[1] * v;
          e.recovering = false;
          stOf(e).wet = Math.max(stOf(e).wet, 300);
          tag(e, 'TIDE');
        }
        if (t >= 1.25) { el.state = 'calm'; el.next = f + el.every; }
      }
    },
  };

  // Sifting Grate: walking enemies past the threshold drop through.
  EL.grate = {
    update(el, ctx) {
      if (el.flash > 0) el.flash--;
      for (const e of ctx.enemies) {
        if (!live(e) || e.airborne) continue;
        if (!rectHas(el.rect, e.x, e.y)) continue;
        const need = isBoss(e) ? 150 : el.threshold;
        if ((e.percent || 0) < need) continue;
        tag(e, 'SIFTED');
        ctx.fall(e, 'fall');
        el.flash = 20;
        say(ctx, 'SIFTED!', e.x, e.y - 24, '#a29bfe');
        ctx.fx('stageDrop', e.x, e.y, { color: '#a29bfe' });
      }
    },
  };

  // Trapdoor + pressure plate: any enemy knocked onto the plate opens the door.
  EL.trapdoor = {
    init(el, ctx) { el.h = ctx.arena.holes[el.hole]; el.timer = 0; el.cd = 0; el.press = 0; },
    trigger(el, ctx, who) {
      if (el.timer > 0 || el.cd > 0) return;
      el.timer = el.open; el.h.open = true; el.press = 20;
      const r = el.h.rect;
      say(ctx, 'TRAPDOOR!', r[0] + r[2] / 2, r[1] - 10, '#ffd166');
      ctx.fx('stageClick', el.plate[0], el.plate[1], { color: '#ffd166' });
      ctx.shake(2);
      void who;
    },
    update(el, ctx) {
      if (el.press > 0) el.press--;
      if (el.timer > 0) {
        el.timer--;
        // anything standing on the open door drops
        for (const e of ctx.enemies) {
          if (!live(e) || e.airborne) continue;
          if (rectHas(el.h.rect, e.x, e.y)) { tag(e, 'TRAPDOOR'); ctx.fall(e, 'fall'); ctx.fx('stageDrop', e.x, e.y, { color: '#ffd166' }); }
        }
        if (el.timer === 0) { el.h.open = false; el.cd = el.cool; }
        return;
      }
      if (el.cd > 0) { el.cd--; return; }
      for (const e of ctx.enemies) {
        if (!live(e)) continue;
        if (hyp(e.x - el.plate[0], e.y - el.plate[1]) <= el.plateR + e.radius * 0.5) { EL.trapdoor.trigger(el, ctx, e); break; }
      }
    },
    onHit(el, ctx, e, h) {
      // a Spiker or Slugger hit on an enemy standing on the plate slams it
      const tt = h.tower && h.tower.type;
      if ((h.spike || tt === 'spiker' || tt === 'slugger' || tt === 'trapper') && hyp(e.x - el.plate[0], e.y - el.plate[1]) <= el.plateR + 14) EL.trapdoor.trigger(el, ctx, e);
    },
  };

  // Turntable: towers ride it; sliding/airborne enemies get flung along the spin.
  EL.turntable = {
    init(el, ctx) { el.angle = 0; el.w = el.speed * (ST.mods.has('fast_platform') ? 2 : 1); void ctx; },
    update(el, ctx) {
      el.angle += el.w;
      const c = Math.cos(el.w), s = Math.sin(el.w);
      for (const t of ctx.towers) {
        if (t.mover) continue;
        const dx = t.x - el.x, dy = t.y - el.y;
        if (hyp(dx, dy) > el.r - 4) continue;
        t.x = el.x + dx * c - dy * s; t.y = el.y + dx * s + dy * c;
        if (t.type === 'gale' && t.data && typeof t.data.aim === 'number') t.data.aim += el.w;
        t._onWheel = ST.frame;
      }
      for (const e of ctx.enemies) {
        if (!live(e) || !(e.airborne || sliding(e))) continue;
        const dx = e.x - el.x, dy = e.y - el.y, d = hyp(dx, dy);
        if (d > el.r || d < 1) continue;
        // tangential carry plus a little outward fling
        const tv = el.w * d * 0.35, out = 0.06;
        e.vx += (-dy / d) * tv * Math.sign(el.w) * 0.2 + (dx / d) * out;
        e.vy += (dx / d) * tv * Math.sign(el.w) * 0.2 + (dy / d) * out;
        if (!stOf(e).wheel || ST.frame - stOf(e).wheel > 90) { stOf(e).wheel = ST.frame; tag(e, 'WHEEL'); }
      }
    },
    modifyHit(el, ctx, e, h) {
      const t = h.tower;
      if (t && t.type === 'spinner' && hyp(t.x - el.x, t.y - el.y) < el.r) {
        h.kbGrowth *= 1.35; h.baseKb *= 1.2; h.damage *= 1.2;
        if (ready(e, 'spincycle', 30)) say(ctx, 'SPIN CYCLE', t.x, t.y - 26, '#48dbfb');
      }
      return h;
    },
  };

  // Tide Pool: floods and drains; wet enemies are slowed and conduct shocks.
  EL.water = {
    init(el) { el.level = 0; },
    update(el, ctx) {
      const f = ST.frame + (el.first || 0);
      const ph = f % el.every;
      const want = ph < el.flood ? 1 : 0;
      el.level += (want - el.level) * 0.04;
      el.flooded = el.level > 0.5;
      el.warn = ph > el.every - 120 ? 1 : ph > el.flood - 90 && ph < el.flood ? -1 : 0;
      if (!el.flooded) return;
      for (const e of ctx.enemies) {
        if (!live(e) || e.airborne) continue;
        if (!rectHas(el.rect, e.x, e.y)) continue;
        const s = stOf(e);
        if (s.wet < 60) tag(e, 'WET');
        s.wet = Math.max(s.wet, 240);
        slowWalk(ctx, e, 0.3);
      }
    },
  };

  // Bounce Bulb: launched enemies get kicked toward the nearest edge.
  EL.bulb = {
    init(el, ctx) { el.kick = ctx.nearestEdgeAngle(el.x, el.y); el.squash = 0; },
    update(el, ctx) {
      if (el.squash > 0) el.squash--;
      for (const e of ctx.enemies) {
        if (!(launched(e) || sliding(e))) continue;
        if (hyp(e.x - el.x, e.y - el.y) > el.r + e.radius) continue;
        if (!ready(e, 'bulb' + el.i, 30)) continue;
        // kick toward the edge, but keep some of the incoming direction
        const inA = Math.atan2(e.vy, e.vx);
        const d = Math.atan2(Math.sin(el.kick - inA), Math.cos(el.kick - inA));
        const a = inA + d * 0.8;
        const s = Math.max(speed(e) * 1.35, 11) * (isBoss(e) ? 0.6 : 1);
        e.vx = Math.cos(a) * s; e.vy = Math.sin(a) * s;
        e.x = el.x + Math.cos(a) * (el.r + e.radius + 1); e.y = el.y + Math.sin(a) * (el.r + e.radius + 1);
        e.hitstun = Math.max(e.hitstun, 34); e.airborne = true; e.recovering = false;
        addPct(e, 6);
        el.squash = 16;
        tag(e, 'BULB');
        ctx.fx('stageBoing', el.x, el.y, { color: '#ff7eb6', angle: a });
        say(ctx, 'BOING!', el.x, el.y - 26, '#ff7eb6');
      }
    },
  };

  // Puffball: bursts into a spore cloud. Gales blow the cloud along.
  EL.puff = {
    init(el) { el.grown = 1; el.regrow = 0; },
    burst(el, ctx, why) {
      if (el.grown < 1) return;
      el.grown = 0; el.regrow = ST.puffRegrow || 600;
      ST.clouds.push({ x: el.x, y: el.y, r: 26, max: 78, life: 330, vx: 0, vy: 0 });
      ctx.fx('stageSpores', el.x, el.y, { color: '#d6a2e8' });
      say(ctx, why || 'POOF!', el.x, el.y - 24, '#d6a2e8');
    },
    update(el, ctx) {
      if (el.grown < 1) {
        if (--el.regrow <= 0) el.grown = 1;
        return;
      }
      for (const e of ctx.enemies) {
        if (!(launched(e) || sliding(e))) continue;
        if (hyp(e.x - el.x, e.y - el.y) <= el.r + e.radius + 4) { EL.puff.burst(el, ctx, 'POOF!'); return; }
      }
      if (ST.frame % 10 === 0) for (const t of ctx.towers) if (galeCovers(t, el.x, el.y)) { EL.puff.burst(el, ctx, 'GUST POOF!'); return; }
    },
    onHit(el, ctx, e) { if (el.grown >= 1 && hyp(e.x - el.x, e.y - el.y) < 46) EL.puff.burst(el, ctx, 'POOF!'); },
  };
  function updateClouds(ctx) {
    ST.clouds = ST.clouds.filter((c) => {
      c.life--;
      if (c.r < c.max) c.r += 2;
      // carried by gales and the arena wind
      let px = 0, py = 0;
      for (const t of ctx.towers) if (galeCovers(t, c.x, c.y, 30)) { px += Math.cos(galeAim(t)) * 1.3; py += Math.sin(galeAim(t)) * 1.3; }
      c.vx = c.vx * 0.9 + px * 0.1 + (ctx.arena.wind || 0) * 8 * 0.1; c.vy = c.vy * 0.9 + py * 0.1;
      c.x += c.vx; c.y += c.vy;
      for (const e of ctx.enemies) {
        if (!live(e)) continue;
        if (hyp(e.x - c.x, e.y - c.y) <= c.r) {
          const s = stOf(e);
          if (s.spores < 30) tag(e, 'SPORES');
          s.spores = Math.max(s.spores, 150);
          slowWalk(ctx, e, 0.25);
        }
      }
      return c.life > 0;
    });
  }

  // Lightning Rod: charges, then strikes around itself and supercharges Zappers.
  EL.rod = {
    init(el) { el.charge = (el.i * 0.27) % 1; el.flash = 0; },
    strike(el, ctx, why) {
      el.charge = 0; el.flash = 24;
      ST.bolts.push({ x: el.x, y: el.y, life: 16, rod: true });
      ctx.shake(4);
      for (const e of ctx.enemiesNear(el.x, el.y, 90)) { zapHit(ctx, e, 18, 40); tag(e, 'LIGHTNING'); stOf(e).wet = 0; }
      for (const t of towersNear(ctx, el.x, el.y, 120)) {
        if (t.type === 'zapper') { if (!(t._super > 0)) say(ctx, 'SUPERCHARGED!', t.x, t.y - 30, '#f9f871'); t._super = 300; }
      }
      say(ctx, why || 'STRIKE!', el.x, el.y - 40, '#f9f871');
    },
    update(el, ctx, G) {
      if (el.flash > 0) el.flash--;
      if (G.phase === 'wave') el.charge += 1 / 600;
      if (el.charge >= 1) { EL.rod.strike(el, ctx, 'STRIKE!'); return; }
      for (const e of ctx.enemies) {
        if (!launched(e)) continue;
        if (hyp(e.x - el.x, e.y - el.y) > 16 + e.radius) continue;
        if (!ready(e, 'rod' + el.i, 40)) continue;
        // bounce off the rod
        const a = Math.atan2(e.y - el.y, e.x - el.x);
        const s = speed(e) * 0.8;
        e.vx = Math.cos(a) * s; e.vy = Math.sin(a) * s;
        if (el.charge >= 0.35) EL.rod.strike(el, ctx, 'GROUNDED!');
      }
    },
  };

  // Wind Lane: blows airborne enemies sideways. Aligned Gales double it.
  EL.windlane = {
    init(el) { el.cur = el.dir; },
    update(el, ctx) {
      el.cur += (el.dir - el.cur) * 0.05;
      const gales = ctx.towers.filter((t) => t.type === 'gale' && rectHas(el.rect, t.x, t.y) && Math.cos(galeAim(t)) * el.dir > 0.6);
      el.boosted = gales.length > 0;
      for (const e of ctx.enemies) {
        if (!live(e) || !e.airborne) continue;
        if (!rectHas(el.rect, e.x, e.y)) continue;
        let f = 0.16;
        if (gales.some((t) => hyp(t.x - e.x, t.y - e.y) < rangeOf(t) * 1.6)) {
          f *= 2.2;
          if (ready(e, 'jet' + el.i, 90)) say(ctx, 'JET STREAM', e.x, e.y - 24, '#9bf6ff');
        }
        e.vx += el.cur * f;
        if (!stOf(e).lane || ST.frame - stOf(e).lane > 60) { stOf(e).lane = ST.frame; tag(e, 'WIND'); }
      }
    },
  };

  // Thin Ice: cracks, breaks into a hole for a while, refreezes.
  EL.thinice = {
    init(el, ctx) { el.h = ctx.arena.holes[el.hole]; el.cracks = 0; el.timer = 0; el.heavy = 0; },
    crack(el, ctx, n, x, y) {
      if (el.timer > 0 || el.solid > 0) return;
      el.cracks = Math.min(3, el.cracks + n);
      el.shake = 12;
      ctx.fx('stageCrack', x, y, { color: '#e0f7ff' });
      if (el.cracks >= 3) {
        el.h.open = true; el.timer = 180; // was 300: three open holes on the lanes were eating whole waves
        const r = el.h.rect;
        say(ctx, 'ICE BREAK!', r[0] + r[2] / 2, r[1] - 8, '#e0f7ff');
        ctx.shake(5);
      } else say(ctx, 'CRACK', x, y - 20, '#e0f7ff');
    },
    update(el, ctx) {
      if (el.shake > 0) el.shake--;
      if (el.solid > 0) el.solid--;
      const r = el.h.rect;
      if (el.timer > 0) {
        el.timer--;
        for (const e of ctx.enemies) {
          if (!live(e) || e.airborne) continue;
          if (rectHas(r, e.x, e.y)) { tag(e, 'THIN ICE'); ctx.fall(e, 'fall'); ctx.fx('stageSplash', e.x, e.y, { color: '#e0f7ff' }); }
        }
        // freshly refrozen ice holds for a few seconds before it can crack again
        if (el.timer === 0) { el.h.open = false; el.cracks = 0; el.solid = 300; say(ctx, 'refrozen', r[0] + r[2] / 2, r[1] - 8, '#9bd'); }
        return;
      }
      let heavyOn = false;
      for (const e of ctx.enemies) {
        if (!live(e)) continue;
        const inside = rectHas(r, e.x, e.y);
        const s = stOf(e);
        // landing: was airborne last frame, grounded now
        if (inside && s.wasAir && !e.airborne) this.crack(el, ctx, (e.weight || 100) >= 120 ? 2 : 1, e.x, e.y);
        if (inside && !e.airborne && (e.weight || 100) >= 140) heavyOn = true;
      }
      if (heavyOn) { if (++el.heavy >= 150) { el.heavy = 0; this.crack(el, ctx, 1, r[0] + r[2] / 2, r[1] + r[3] / 2); } } else el.heavy = 0;
    },
    onHit(el, ctx, e, h, res) {
      if (el.timer > 0 || !rectHas(el.h.rect, e.x, e.y)) return;
      const tt = h.tower && h.tower.type;
      if (h.spike || res.spiked) this.crack(el, ctx, 2, e.x, e.y);
      else if (tt === 'spiker' || tt === 'trapper') this.crack(el, ctx, 1, e.x, e.y);
      else if ((tt === 'slugger' || h.source === 'crate') && res.kb > 70) this.crack(el, ctx, 1, e.x, e.y);
    },
  };

  // Swinger: a pendulum (crane crate or the great anchor) sweeping the stage.
  EL.swinger = {
    init(el, ctx) { el.theta = 0; el.pos = pendulum(el, 0); el.vel = { x: 0, y: 0 }; void ctx; },
    update(el, ctx) {
      const per = el.period / (ST.mods.has('fast_platform') ? 1.6 : 1);
      el.theta = Math.sin((ST.frame / per) * TAU) * el.amp;
      const p = pendulum(el, el.theta);
      const vx = p.x - el.pos.x, vy = p.y - el.pos.y;
      el.pos = p; el.vel = { x: vx, y: vy };
      const sp = hyp(vx, vy);
      if (sp < 2) return; // near the turnaround it is too slow to hurt
      const ang = Math.atan2(vy, vx);
      for (const e of ctx.enemies) {
        if (!live(e)) continue;
        if (hyp(e.x - p.x, e.y - p.y) > el.r + e.radius) continue;
        if (!ready(e, 'swing' + el.i, 90)) continue;
        const res = ctx.hit(e, { damage: el.damage, baseKb: el.baseKb, kbGrowth: el.kbGrowth, angle: ang, source: 'crate', noStale: true, ranged: true });
        if (res) {
          tag(e, el.look === 'anchor' ? 'ANCHOR' : 'CARGO');
          say(ctx, el.look === 'anchor' ? 'CLANG!' : 'WHAM!', e.x, e.y - 26, '#ffd166');
          ctx.shake(3);
        }
      }
      // it doesn't care whose side you're on: towers under the arc get bonked
      for (const t of towersNear(ctx, p.x, p.y, el.r + 12)) {
        t._swingCd = t._swingCd || {};
        if ((t._swingCd[el.i] || -1e9) > ST.frame - 240) continue;
        t._swingCd[el.i] = ST.frame;
        ctx.stunTower(t, 75);
        say(ctx, 'BONK! STUNNED', t.x, t.y - 28, '#ff9f9f');
      }
    },
  };
  function pendulum(el, th) { return { x: el.pivot[0] + Math.cos(th) * el.len, y: el.pivot[1] + Math.sin(th) * el.len }; }

  // Downdraft vortex: pulls airborne and recovering enemies into the void.
  EL.vortex = {
    init(el) { el.spin = 0; el.boost = 0; },
    update(el, ctx) {
      if (ST.frame % 10 === 0) el.boost = ctx.towers.some((t) => galeCovers(t, el.x, el.y, el.r * 0.5)) ? 1 : 0;
      el.cur = el.r * (1 + 0.5 * el.boost);
      el.spin += 0.04 + 0.05 * el.boost;
      for (const e of ctx.enemies) {
        if (!live(e)) continue;
        const air = e.airborne || e.recovering;
        if (!air) continue;
        const dx = el.x - e.x, dy = el.y - e.y, d = hyp(dx, dy);
        if (d > el.cur || d < 1) continue;
        const pull = (0.17 + 0.18 * el.boost) * (1 - d / el.cur) + 0.03;
        if (e.recovering) {
          // recovering enemies get dragged off their way back
          e.recovering = false; e.vx = (dx / d) * 2; e.vy = (dy / d) * 2;
          e.hitstun = Math.max(e.hitstun, 20); e.airborne = true;
          say(ctx, 'DRAGGED UNDER', e.x, e.y - 24, '#e056fd');
        }
        e.vx += (dx / d) * pull + (-dy / d) * pull * 0.6;
        e.vy += (dy / d) * pull + (dx / d) * pull * 0.6;
        e.hitstun = Math.max(e.hitstun, 2);
        if (!stOf(e).vtx || ST.frame - stOf(e).vtx > 90) { stOf(e).vtx = ST.frame; tag(e, 'DOWNDRAFT'); }
        if (d < el.core && !ctx.onGround(e.x, e.y)) { ctx.fall(e, 'fall'); ctx.fx('stageDrop', e.x, e.y, { color: '#e056fd' }); }
      }
    },
  };

  // The Final Bell: a launched enemy rings it; everyone on stage takes damage.
  EL.bell = {
    init(el) { el.cd = 0; el.swing = 0; },
    update(el, ctx) {
      if (el.cd > 0) el.cd--;
      el.swing *= 0.97;
      for (const e of ctx.enemies) {
        if (!launched(e)) continue;
        if (hyp(e.x - el.x, e.y - el.y) > el.r + e.radius) continue;
        if (!ready(e, 'bell', 40)) continue;
        const a = Math.atan2(e.y - el.y, e.x - el.x);
        const s = speed(e) * 0.85;
        e.vx = Math.cos(a) * s; e.vy = Math.sin(a) * s;
        el.swing = 1;
        if (el.cd > 0) { say(ctx, 'clonk', el.x, el.y - 30, '#d4a373'); continue; }
        el.cd = el.cool;
        ST.rings.push({ x: el.x, y: el.y, r: 10, life: 40 });
        ctx.shake(7);
        say(ctx, 'BONG!', el.x, el.y - 44, '#ffd166');
        for (const o of ctx.enemies) {
          if (!live(o)) continue;
          zapHit(ctx, o, 7, 30);
          tag(o, 'BELL');
        }
      }
    },
  };

  // Anchor sway: the deck tilts, launched enemies drift downhill.
  EL.tilt = {
    update(el, ctx) {
      el.value = Math.sin((ST.frame / el.period) * TAU);
      ctx.arena.tilt = el.value * el.amount;
      for (const e of ctx.enemies) {
        if (!live(e) || !(e.airborne || sliding(e))) continue;
        e.vx += el.value * 0.07;
      }
    },
  };

  // ---------------------------------------------------------------- modifiers
  function setupMods(ctx, G) {
    const A = ctx.arena, M = ST.mods;
    // (balance pass: these two made worlds 6-8 the easiest in the game, so they are a bit milder)
    if (M.has('ice')) { A.friction = 0.952; A.airFriction = 0.928; }
    if (M.has('low_gravity')) { A.airFriction = 0.934; A.hitstunMult = 1.2; }
    if (M.has('wind_right')) A.wind = 0.035;
    if (M.has('wind_shifting')) A.wind = 0.03;
    if (M.has('fast_platform')) A.movers.forEach((m) => { m.period = Math.round(m.period / 2); });
    if (M.has('stale_harsh') && G.mods) G.mods.staleDecayMult = (G.mods.staleDecayMult || 1) * 2;
    if (M.has('budget_tight')) G.coins = Math.round(G.coins / 2);
    if (M.has('jabber_only_start') && G.cfg && G.cfg.towers && G.cfg.towers.indexOf('jabber') !== -1) {
      ST.savedTowers = G.cfg.towers.slice(); G.cfg.towers = ['jabber'];
    }
    if (M.has('vines')) {
      ST.vines = [];
      for (let i = 1; i <= 4; i++) {
        const p = ctx.pointAt(ctx.pathLength * (i / 5));
        ST.vines.push({ x: p.x, y: p.y, r: 38 });
      }
    }
    if (M.has('anchor_sway')) ST.blastBase = Object.assign({}, A.blast);
  }

  function updateMods(ctx, G) {
    const M = ST.mods, f = ST.frame;
    if (ST.vines) for (const v of ST.vines) for (const e of ctx.enemies) if (live(e) && hyp(e.x - v.x, e.y - v.y) < v.r) slowWalk(ctx, e, 0.4);

    // Falling glass: telegraphed panes that stun enemies and towers.
    if (M.has('falling_glass') && G.phase === 'wave' && f % 420 === 100) {
      const n = 1 + (ctx.rng() < 0.3 ? 1 : 0);
      for (let i = 0; i < n; i++) {
        let x, y;
        if (ctx.towers.length && ctx.rng() < 0.3) { const t = ctx.towers[Math.floor(ctx.rng() * ctx.towers.length)]; x = t.x; y = t.y; }
        else { const p = ctx.pointAt(ctx.rng() * ctx.pathLength); x = p.x; y = p.y; }
        ST.panes.push({ x: x + (ctx.rng() - 0.5) * 30, y: y + (ctx.rng() - 0.5) * 30, t: 0, land: 110, r: 42 });
      }
    }
    ST.panes = ST.panes.filter((p) => {
      if (++p.t < p.land) return true;
      ctx.fx('stageShatter', p.x, p.y, { color: '#bff' });
      ctx.shake(3);
      for (const e of ctx.enemiesNear(p.x, p.y, p.r)) { zapHit(ctx, e, 12, 60); tag(e, 'GLASS'); }
      for (const t of towersNear(ctx, p.x, p.y, p.r - 6)) { ctx.stunTower(t, 90); say(ctx, 'STUNNED', t.x, t.y - 28, '#ff9f9f'); }
      say(ctx, 'CRASH!', p.x, p.y - 20, '#bff');
      return false;
    });

    // Starfall: telegraphed stars crash onto the path.
    if (ST.starfall && G.phase === 'wave' && f % 260 === 60) {
      const p = ctx.pointAt((0.1 + 0.8 * ctx.rng()) * ctx.pathLength);
      ST.stars.push({ x: p.x, y: p.y, t: 0, land: 100, r: 46, a: -Math.PI / 2 + (ctx.rng() - 0.5) * 0.9 });
    }
    ST.stars = ST.stars.filter((st) => {
      if (++st.t < st.land) return true;
      ctx.fx('stageShatter', st.x, st.y, { color: '#ffe066' });
      ctx.shake(5);
      for (const e of ctx.enemiesNear(st.x, st.y, st.r)) {
        const res = ctx.hit(e, { damage: 15, baseKb: 26, kbGrowth: 30, angle: Math.atan2(e.y - st.y, e.x - st.x), source: 'stage', noStale: true, ranged: true });
        if (res) tag(e, 'STAR');
      }
      for (const t of towersNear(ctx, st.x, st.y, st.r - 6)) { ctx.stunTower(t, 75); say(ctx, 'STUNNED', t.x, t.y - 28, '#ff9f9f'); }
      ST.craters.push({ x: st.x, y: st.y, life: 90 });
      say(ctx, 'STARFALL!', st.x, st.y - 24, '#ffe066');
      return false;
    });
    ST.craters = ST.craters.filter((c) => --c.life > 0);

    // Lightning: random strikes; nearby rods draw them in.
    if (M.has('lightning') && G.phase === 'wave' && f % (ST.stormFast ? 150 : 300) === (ST.stormFast ? 75 : 150)) {
      let x, y;
      if (ctx.towers.length && ctx.rng() < 0.4) { const t = ctx.towers[Math.floor(ctx.rng() * ctx.towers.length)]; x = t.x; y = t.y; }
      else { const p = ctx.pointAt(ctx.rng() * ctx.pathLength); x = p.x; y = p.y; }
      ST.strikes.push({ x, y, t: 0, land: 90, r: 60 });
    }
    ST.strikes = ST.strikes.filter((s) => {
      if (++s.t < s.land) return true;
      const rod = ST.els.find((el) => el.type === 'rod' && hyp(el.x - s.x, el.y - s.y) < 170);
      if (rod) { EL.rod.strike(rod, ctx, 'ROD CATCH!'); return false; }
      ST.bolts.push({ x: s.x, y: s.y, life: 16 });
      ctx.shake(5);
      for (const e of ctx.enemiesNear(s.x, s.y, s.r)) { zapHit(ctx, e, 30, 30); tag(e, 'LIGHTNING'); }
      for (const t of towersNear(ctx, s.x, s.y, s.r - 10)) { ctx.stunTower(t, 150); say(ctx, 'STUNNED', t.x, t.y - 28, '#ff9f9f'); }
      return false;
    });
  }

  // ---------------------------------------------------------------- engine hooks
  const Stage = (KD.Stage = {});
  Stage.INFO = INFO;
  Stage.MOD_INFO = MOD_INFO;
  Stage.EL = EL;

  // Story stages pick the world arena by theme; free play uses the arena as given.
  Stage.arenaFor = function (arenaId, story) {
    const th = story && story.theme;
    if (th && WORLDS[th]) return th;
    return arenaId;
  };

  Stage.setup = function (ctx, story) {
    const G0 = G();
    const A = ctx.arena;
    const def = A.stage;
    const mods = story ? (story.modifiers || []) : (def ? def.freePlayMods || [] : []);
    ST = A.stageRt = {
      world: def ? def.world : null, frame: 0, waveFrame: 0, wave: 0,
      mods: new Set(mods), els: [], clouds: [], panes: [], strikes: [], bolts: [], rings: [], stars: [], craters: [],
      vines: null, stageKOs: 0, showTips: true,
    };
    if (def) {
      def.elements.forEach((d, i) => {
        const el = JSON.parse(JSON.stringify(d));
        el.i = i;
        ST.els.push(el);
        if (EL[el.type] && EL[el.type].init) EL[el.type].init(el, ctx);
      });
    }
    setupMods(ctx, G0);
    setupShifts(ctx, G0, story);
  };

  Stage.update = function (ctx) {
    if (!ST) return;
    const G0 = G();
    ST.frame++;
    for (const e of ctx.enemies) { const s = stOf(e); if (s.wet > 0) s.wet--; if (s.spores > 0) s.spores--; }
    for (const el of ST.els) { const h = EL[el.type]; if (h && h.update) h.update(el, ctx, G0); }
    if (ST.clouds.length) updateClouds(ctx);
    updateMods(ctx, G0);
    updateShifts(ctx, G0);
    for (const t of ctx.towers) if (t._super > 0) t._super--;
    ST.bolts = ST.bolts.filter((b) => --b.life > 0);
    ST.rings = ST.rings.filter((r) => { r.r += 14; return --r.life > 0; });
    // remember airborne state for landing checks next frame
    for (const e of ctx.enemies) stOf(e).wasAir = !!e.airborne;
  };

  Stage.onWave = function (ctx, n) {
    if (!ST) return;
    ST.wave = n; ST.waveFrame = ST.frame; ST.showTips = false;
    applyShifts(ctx, n);
    const A = ctx.arena, M = ST.mods;
    if (M.has('wind_shifting')) {
      const flip = n % 2 === 0 ? -1 : 1;
      A.wind = 0.03 * flip;
      ST.els.forEach((el) => { if (el.type === 'windlane') el.dir = (el.baseDir || (el.baseDir = el.dir)) * flip; });
      if (n > 1) ctx.text('The wind flips!', 480, 90, '#9bf6ff');
    }
    if (M.has('anchor_sway') && ST.blastBase) {
      const b = ST.blastBase;
      const side = Math.floor(ctx.rng() * 4);
      A.blast = Object.assign({}, b);
      if (side === 0) { A.blast.x = b.x + 100; A.blast.w = b.w - 100; }
      if (side === 1) A.blast.w = b.w - 100;
      if (side === 2) { A.blast.y = b.y + 95; A.blast.h = b.h - 95; }
      if (side === 3) A.blast.h = b.h - 95;
      ST.blastSide = side; ST.blastFlash = 120;
      ctx.text('The anchor sways: a blast line moves in!', 480, 90, '#e056fd');
    }
    if (M.has('jabber_only_start') && ST.savedTowers && n >= 3) {
      const G0 = G();
      G0.cfg.towers = ST.savedTowers; ST.savedTowers = null;
      ctx.text('All towers unlocked!', 480, 90, '#ffd166');
    }
  };


  // ---------------------------------------------------------------- stage shifts
  // Every stage changes as the level goes on. Each world has two shifts,
  // announced during the build phase before the wave they land on (with the
  // spots marked on the field), then applied when that wave starts. Free play
  // arenas open sinkholes beside the path every few waves instead.
  function pathSpots(ctx, n, opts) {
    opts = opts || {};
    const out = [], len = ctx.pathLength, avoid = opts.avoid || [];
    const off = opts.off || 48, clear = opts.clear || 40;
    const cands = [];
    for (let d = len * 0.12; d < len * 0.92; d += 14) {
      const p = ctx.pointAt(d), dir = ctx.pathDirAt(d);
      for (const side of [1, -1]) {
        const x = p.x - dir.y * off * side, y = p.y + dir.x * off * side;
        if (!ctx.onGround(x, y) || ctx.distToPath(x, y) < off - 6) continue;
        // need solid ground all round so it reads as a new hole, not a bigger edge
        let solid = true;
        for (let a = 0; a < 8 && solid; a++) solid = ctx.onGround(x + Math.cos(a * 0.785) * (clear + 6), y + Math.sin(a * 0.785) * (clear + 6));
        if (!solid) continue;
        cands.push({ x, y, d });
      }
    }
    for (let i = cands.length - 1; i > 0; i--) { const j = Math.floor(ctx.rng() * (i + 1)); const t = cands[i]; cands[i] = cands[j]; cands[j] = t; }
    for (const c of cands) {
      if (out.length >= n) break;
      if (avoid.concat(out).some((o) => hyp(o.x - c.x, o.y - c.y) < (o.r || 60) + 60)) continue;
      if (ST.els.some((el) => el.x !== undefined && hyp(el.x - c.x, el.y - c.y) < (el.r || 30) + 50)) continue;
      out.push(c);
    }
    return out;
  }
  // a tower standing where the ground is about to change gets refunded in full
  function clearTowers(ctx, x, y, r) {
    const G0 = G();
    for (const t of towersNear(ctx, x, y, r).slice()) {
      const before = G0.coins;
      KD.Game.sell(t);
      G0.coins = before + (t.spent || 0); // full refund, not the usual sell price
      say(ctx, 'EVACUATED +' + (t.spent || 0), t.x, t.y - 28, '#ffd166');
    }
  }
  function addEl(ctx, d) {
    const el = Object.assign(JSON.parse(JSON.stringify(d)), { i: ST.els.length, born: ST.frame });
    ST.els.push(el);
    if (EL[el.type] && EL[el.type].init) EL[el.type].init(el, ctx);
    return el;
  }
  const byType = (type) => ST.els.filter((el) => el.type === type);

  const SHIFTS = {
    plaza: [
      { at: 0.4, name: 'Portals Open', desc: 'Warp portals tear open: launch enemies into the blue gate and they fly out of the gold one.',
        prep() { return [{ x: 300, y: 368, r: 26 }, { x: 650, y: 112, r: 26 }]; },
        apply(ctx, spots) { spots.forEach((p) => clearTowers(ctx, p.x, p.y, 36)); addEl(ctx, { type: 'portal', ax: 300, ay: 368, bx: 650, by: 112, r: 24 }); } },
      { at: 0.75, name: 'Starfall', desc: 'Stars start falling on the path. Rings show where. They blast enemies, and stun towers they land on.',
        apply() { ST.starfall = true; } },
    ],
    sieve: [
      { at: 0.4, name: 'Rust Through', desc: 'The grates rust: enemies at 75% already drop through.',
        apply() { byType('grate').forEach((el) => { el.threshold = 75; el.flash = 40; }); } },
      { at: 0.75, name: 'The Floor Gives', desc: 'A new grate breaks open in the path.',
        prep(ctx) { const len = ctx.pathLength; let best = null;
          for (let d = len * 0.2; d < len * 0.85; d += 20) { const p = ctx.pointAt(d); const far = Math.min.apply(null, byType('grate').map((g) => hyp(g.rect[0] + g.rect[2] / 2 - p.x, g.rect[1] + g.rect[3] / 2 - p.y)).concat([999]));
            if (!best || far > best.far) best = { x: p.x, y: p.y, far, dir: ctx.pathDirAt(d) }; }
          return best ? [{ x: best.x, y: best.y, r: 36, horiz: Math.abs(best.dir.x) > 0.5 }] : []; },
        apply(ctx, spots) { spots.forEach((p) => addEl(ctx, { type: 'grate', rect: p.horiz ? [p.x - 30, p.y - 14, 60, 28] : [p.x - 14, p.y - 30, 28, 60], threshold: 75 })); } },
    ],
    tidewheel: [
      { at: 0.4, name: 'Wheel Reverses', desc: 'The wheel grinds the other way, faster. Towers on it ride along.',
        apply() { byType('turntable').forEach((el) => { el.w = -el.w * 1.5; }); } },
      { at: 0.75, name: 'Spring Flood', desc: 'Tide pools flood more often: more wet enemies for Zappers to chain.',
        apply() { byType('water').forEach((el) => { el.every = 480; el.flood = 360; }); } },
    ],
    glasshouse: [
      { at: 0.4, name: 'Bloom', desc: 'Two new bounce bulbs sprout beside the path.',
        prep(ctx) { return pathSpots(ctx, 2, { off: 44, clear: 30 }).map((p) => Object.assign(p, { r: 30 })); },
        apply(ctx, spots) { spots.forEach((p) => { clearTowers(ctx, p.x, p.y, 34); addEl(ctx, { type: 'bulb', x: p.x, y: p.y, r: 22 }); }); } },
      { at: 0.75, name: 'Spore Season', desc: 'Puffballs regrow in 4 seconds instead of 10.',
        apply() { ST.puffRegrow = 240; byType('puff').forEach((el) => { el.regrow = Math.min(el.regrow, 240); }); } },
    ],
    stormspire: [
      { at: 0.4, name: 'Storm Front', desc: 'Lightning starts striking. Rings warn where; rods draw it in.',
        apply() { ST.mods.add('lightning'); },
        alt: { when: () => ST.mods.has('lightning'), name: 'Supercell', desc: 'Lightning strikes twice as often. Rods draw it in.',
          apply() { ST.stormFast = true; } } },
      { at: 0.75, name: 'Crosswind', desc: 'Both wind lanes flip direction.',
        apply() { byType('windlane').forEach((el) => { el.dir = -el.dir; el.baseDir = el.baseDir ? -el.baseDir : undefined; }); } },
    ],
    frostline: [
      { at: 0.4, name: 'Crane Overdrive', desc: 'The crane swings its cargo 40% faster.',
        apply() { byType('swinger').forEach((el) => { el.period = Math.round(el.period / 1.4); }); } },
      { at: 0.75, name: 'Cold Snap', desc: 'The docks freeze harder: everything slides even farther.',
        apply(ctx) { ctx.arena.friction = 0.962; ctx.arena.airFriction = 0.935; } },
    ],
    underdraft: [
      { at: 0.4, name: 'Drift', desc: 'The vortices drift along the gaps to new spots near the bridges.',
        prep(ctx) {
          const vs = byType('vortex');
          const cand = [[480, 240], [480, 370], [300, 305], [700, 305], [905, 300]].filter((c) => !vs.some((el) => hyp(el.x - c[0], el.y - c[1]) < 60));
          for (let i = cand.length - 1; i > 0; i--) { const j = Math.floor(ctx.rng() * (i + 1)); const t = cand[i]; cand[i] = cand[j]; cand[j] = t; }
          return vs.map((el, k) => ({ x: cand[k % cand.length][0], y: cand[k % cand.length][1], r: el.r, el: el.i }));
        },
        apply(ctx, spots) { spots.forEach((p) => { const el = ST.els[p.el]; el.from = { x: el.x, y: el.y }; el.to = { x: p.x, y: p.y }; el.moveT = 0; }); } },
      { at: 0.75, name: 'Deep Pull', desc: 'The vortices widen and pull harder.',
        apply() { byType('vortex').forEach((el) => { el.r = Math.round(el.r * 1.25); }); } },
    ],
    anchor: [
      { at: 0.4, name: 'Chain Groans', desc: 'The anchor swings wider and reaches more lanes.',
        apply() { byType('swinger').forEach((el) => { el.amp *= 1.3; }); } },
      { at: 0.75, name: 'Overtone', desc: 'The Final Bell recharges in 3 seconds instead of 6.',
        apply() { byType('bell').forEach((el) => { el.cool = 200; el.cd = Math.min(el.cd, 200); }); } },
    ],
  };
  const SINKHOLE = { name: 'Sinkhole', desc: 'The ground gives way beside the path. Knock enemies into the hole.',
    prep(ctx) { return pathSpots(ctx, 1, { off: 50, clear: 46, avoid: ST.sinks || [] }).map((p) => Object.assign(p, { r: 28 })); },
    apply(ctx, spots) {
      spots.forEach((p) => {
        clearTowers(ctx, p.x, p.y, p.r + 12);
        ctx.arena.addPit(p.x, p.y, p.r, 1e9);
        (ST.sinks = ST.sinks || []).push(p);
        ctx.fx('stageShatter', p.x, p.y, { color: '#c8a27a' });
      });
      ctx.shake(5);
    } };

  function setupShifts(ctx, G0, story) {
    const total = (G0 && G0.waves && G0.waves.length) || 0;
    ST.shifts = [];
    if (total < 3) return;
    const list = ST.world && SHIFTS[ctx.arena.id] ? SHIFTS[ctx.arena.id] : null;
    if (list) {
      list.forEach((sh) => ST.shifts.push({ def: sh.alt && sh.alt.when() ? Object.assign({}, sh, sh.alt) : sh, wave: Math.max(2, Math.min(total, Math.ceil(total * sh.at))), done: false }));
      // two shifts on the same wave (short stages): push the second one later
      for (let i = 1; i < ST.shifts.length; i++) if (ST.shifts[i].wave <= ST.shifts[i - 1].wave) ST.shifts[i].wave = Math.min(total, ST.shifts[i - 1].wave + 1);
      ST.shifts = ST.shifts.filter((s, i) => i === 0 || s.wave > ST.shifts[i - 1].wave);
    } else if (!story) {
      for (let w = 5; w <= total; w += 5) ST.shifts.push({ def: SINKHOLE, wave: w, done: false });
    }
    void G0;
  }
  // during the build phase, prepare (and show) the shift that lands next wave
  function updateShifts(ctx, G0) {
    if (!ST.shifts || !ST.shifts.length || !G0) return;
    const next = ST.shifts.find((s) => !s.done && s.wave === G0.wave + 1);
    ST.nextShift = next && G0.phase === 'build' ? next : null;
    if (next && !next.spots) next.spots = next.def.prep ? next.def.prep(ctx) : [];
    // eased vortex drift (ease in-out over 3s)
    for (const el of ST.els) {
      if (!el.to) continue;
      el.moveT = Math.min(1, (el.moveT || 0) + 1 / 180);
      const k = el.moveT < 0.5 ? 4 * el.moveT ** 3 : 1 - Math.pow(-2 * el.moveT + 2, 3) / 2;
      el.x = el.from.x + (el.to.x - el.from.x) * k; el.y = el.from.y + (el.to.y - el.from.y) * k;
      if (el.moveT >= 1) el.to = null;
    }
    if (ST.banner) ST.banner.life--;
    if (ST.banner && ST.banner.life <= 0) ST.banner = null;
  }
  function applyShifts(ctx, n) {
    if (!ST.shifts) return;
    for (const sh of ST.shifts) {
      if (sh.done || sh.wave !== n) continue;
      sh.done = true;
      if (!sh.spots) sh.spots = sh.def.prep ? sh.def.prep(ctx) : [];
      sh.def.apply(ctx, sh.spots);
      ST.banner = { name: sh.def.name, desc: sh.def.desc, life: 200, max: 200 };
      ST.lastShift = sh.def.name;
      ctx.shake(4);
    }
  }
  Stage.SHIFTS = SHIFTS;

  // Grabber "called shot": launching throws aim at the nearest stage target in reach.
  const AIM_TARGETS = { booster: 1, bulb: 1, bell: 1, rod: 1, puff: 1, vortex: 1, trapdoor: 1 };
  function calledShot(ctx, e, h) {
    let best = null, bd = 190;
    for (const el of ST.els) {
      if (!AIM_TARGETS[el.type]) continue;
      if (el.type === 'trapdoor' && (el.timer > 0 || el.cd > 0)) continue;
      if (el.type === 'puff' && el.grown < 1) continue;
      if (el.type === 'bell' && el.cd > 0) continue;
      const x = el.type === 'trapdoor' ? el.plate[0] : el.x, y = el.type === 'trapdoor' ? el.plate[1] : el.y;
      const d = hyp(x - e.x, y - e.y);
      if (d < bd && d > 20) { bd = d; best = { x, y }; }
    }
    if (!best) return;
    h.angle = Math.atan2(best.y - e.y, best.x - e.x);
    h.baseKb = Math.max(h.baseKb || 0, 20 + bd * 0.12);
    if (ready(e, 'called', 30)) say(ctx, 'CALLED SHOT', e.x, e.y - 30, '#ffb703');
  }

  Stage.modifyHit = function (ctx, e, h) {
    if (!ST) return h;
    const s = e._st;
    const t = h.tower;
    if (t && t.type === 'grabber' && !h.noKb && !h.spike && (h.kbGrowth > 0 || h.baseKb > 0) && t.data && (t.data.throwDir || 'toward_edge') === 'toward_edge' && (e.percent || 0) < 90) calledShot(ctx, e, h);
    // spores: floaty enemies take more knockback
    if (s && s.spores > 0 && !h.noKb) { h.kbGrowth *= 1.35; h.baseKb *= 1.2; }
    // supercharged Zappers hit harder
    if (t && t.type === 'zapper' && t._super > 0) { h.damage *= 1.6; h.shieldDamage = (h.shieldDamage || h.damage) * 1.5; }
    for (const el of ST.els) { const hk = EL[el.type]; if (hk && hk.modifyHit) h = hk.modifyHit(el, ctx, e, h) || h; }
    return h;
  };

  Stage.onHit = function (ctx, e, h, res) {
    if (!ST) return;
    const t = h.tower;
    for (const el of ST.els) { const hk = EL[el.type]; if (hk && hk.onHit) hk.onHit(el, ctx, e, h, res); }
    // Conduction: a Zapper hit on a wet enemy (or from a supercharged Zapper) arcs on.
    if (t && t.type === 'zapper' && !ST.conducting) {
      const s = e._st;
      const wet = s && s.wet > 0;
      if (wet || t._super > 0) {
        ST.conducting = true;
        let list = ctx.enemies.filter((o) => o !== e && live(o) && (wet ? (o._st && o._st.wet > 0 && hyp(o.x - e.x, o.y - e.y) < 240) : hyp(o.x - e.x, o.y - e.y) < 110));
        list.sort((a, b) => hyp(a.x - e.x, a.y - e.y) - hyp(b.x - e.x, b.y - e.y));
        list = list.slice(0, wet ? 6 : 3).filter((o) => ready(o, 'shock', 24));
        list.forEach((o) => {
          zapHit(ctx, o, Math.max(3, (h.damage || 4) * 0.6), 24);
          ST.bolts.push({ x: e.x, y: e.y, x2: o.x, y2: o.y, life: 10, arc: true });
          tag(o, wet ? 'CONDUCTED' : 'ARC');
        });
        if (list.length >= 2 && (!t._condTxt || ST.frame - t._condTxt > 50)) t._condTxt = ST.frame, say(ctx, (wet ? 'CONDUCTED x' : 'ARC x') + (list.length + 1), e.x, e.y - 30, '#f9f871');
        ST.conducting = false;
      }
    }
  };

  // Stage KOs pay a small bonus so combos feel rewarding.
  KD.on('enemyKO', (d) => {
    const e = d && d.enemy, G0 = G();
    if (!ST || !e || !e._st || !G0) return;
    const s = e._st;
    if (!s.tag || ST.frame - s.tagAt > 150) return;
    ST.stageKOs++;
    const bonus = isBoss(e) ? 15 : 2;
    G0.coins += bonus;
    G0.texts.push({ s: s.tag + ' KO! +' + bonus, x: clamp(e.x, 60, 900), y: clamp(e.y, 40, 560) - 34, color: '#ff9ff3', life: 60, scale: 1.1 });
  });

  // Side panel: compact stage guide (hover for details).
  Stage.sideHtml = function (G0) {
    if (!ST) return '';
    const esc = (x) => String(x).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const seen = {};
    const chips = [];
    ST.els.forEach((el) => { const k = Stage.infoKey(el); if (!seen[k] && INFO[k]) { seen[k] = 1; chips.push(INFO[k]); } });
    ST.mods.forEach((m) => { if (MOD_INFO[m]) chips.push(MOD_INFO[m]); });
    if (G0 && G0.cfg && (G0.cfg.towers || []).indexOf('grabber') !== -1 && ST.els.some((el) => AIM_TARGETS[el.type])) chips.push(INFO.grabber);
    if (ST.shifts) ST.shifts.forEach((sh) => { if (!sh.done) chips.push(['Wave ' + sh.wave + ': ' + sh.def.name, sh.def.desc]); });
    if (!chips.length) return '';
    return '<div class="kd-stagechips">' + chips.map((c) => '<span title="' + esc(c[1]) + '">' + esc(c[0]) + '</span>').join('') +
      (ST.stageKOs ? '<em>Stage KOs ' + ST.stageKOs + '</em>' : '') + '</div>';
  };

  Stage.state = () => ST;
  Stage.infoKey = (el) => (el.type === 'swinger' && el.look === 'anchor' ? 'anchor' : el.type);
})();

/* Knockout Defense: simulation.
 * Owns run state, the fixed-step update, pathing, the hit/knockback pipeline,
 * KOs and wave flow. Content comes from KD.TOWERS / KD.ENEMIES / KD.WAVES and
 * their optional AI hooks; anything missing falls back to core.js defaults.
 */
(function () {
  'use strict';
  const KD = window.KD;
  const { clamp, dist, rectHas } = KD;

  // ---------- path helpers ----------
  function buildPath(pts) {
    const segs = [];
    let len = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, ay] = pts[i];
      const [bx, by] = pts[i + 1];
      const l = dist(ax, ay, bx, by);
      segs.push({ ax, ay, bx, by, l, start: len, dx: (bx - ax) / l, dy: (by - ay) / l });
      len += l;
    }
    return { pts, segs, len };
  }
  function pathSeg(path, d) {
    d = clamp(d, 0, path.len);
    for (const s of path.segs) if (d <= s.start + s.l) return s;
    return path.segs[path.segs.length - 1];
  }
  function pointAt(path, d) {
    const s = pathSeg(path, d);
    const t = clamp(d, 0, path.len) - s.start;
    return { x: s.ax + s.dx * t, y: s.ay + s.dy * t };
  }
  function distToPath(path, x, y) {
    let best = Infinity;
    for (const s of path.segs) {
      const t = clamp((x - s.ax) * s.dx + (y - s.ay) * s.dy, 0, s.l);
      const d = dist(x, y, s.ax + s.dx * t, s.ay + s.dy * t);
      if (d < best) best = d;
    }
    return best;
  }

  // ---------- the run ----------
  const Game = (KD.Game = {});
  let G = null; // current run state
  Game.state = () => G;

  function shade(a, b) { // average two #rrggbb colors
    const p = (c) => [1, 3, 5].map((i) => parseInt(String(c).slice(i, i + 2), 16) || 0);
    const x = p(a), y = p(b);
    return '#' + x.map((v, i) => Math.round(v * 0.75 + y[i] * 0.25).toString(16).padStart(2, '0')).join('');
  }
  function num(v, d) { return typeof v === 'number' && isFinite(v) ? v : d; }

  function defaultRunConfig(arenaId, difficultyId, mutatorIds) {
    return {
      arenaId, difficultyId, mutatorIds: mutatorIds || [],
      stocks: 4, startCoinsBonus: 0,
      towers: Object.keys(KD.TOWERS || {}),
      enemy: {}, mods: {}, mutators: [],
    };
  }

  // Normalize the progress config so every field has a safe default.
  function normalize(cfg) {
    const e = cfg.enemy || {};
    const m = cfg.mods || {};
    return {
      raw: cfg,
      stocks: num(cfg.stocks, 4),
      startCoins: 200 + num(cfg.startCoins, 0) + num(cfg.startCoinsBonus, 0),
      towers: Array.isArray(cfg.towers) && cfg.towers.length ? cfg.towers : Object.keys(KD.TOWERS),
      enemy: {
        weightMult: num(e.weightMult, 1), speedMult: num(e.speedMult, 1), countMult: num(e.countMult, 1),
        startPercent: num(e.startPercent, 0), armorPercent: num(e.armorPercent, 0),
      },
      mods: {
        dmgMult: num(m.dmgMult, 1), kbMult: num(m.kbMult, 1), startupMult: num(m.startupMult, 1),
        cooldownMult: num(m.cooldownMult, 1), rangeMult: num(m.rangeMult, 1),
        critChance: num(m.critChance, 0), critMult: num(m.critMult, 1.6),
        staleDecayMult: num(m.staleDecayMult, 1), highPercentKbBonus: num(m.highPercentKbBonus, 0),
        koCoinMult: 1.35 * num(m.koCoinMult, 1), // base KO pay is 1.35x the enemy's listed coins
        sellRefund: 0.7 + num(m.sellRefund, 0),
        interestRate: num(m.interestRate, 0), rerolls: num(m.rerolls, 0),
        upgradeChoices: 3 + num(m.upgradeChoices, 0), costMult: num(m.costMult, 1), waveBonusMult: num(m.waveBonusMult, 1),
        shieldDmgMult: num(m.shieldDmgMult, 1), stockOnBossKO: num(m.stockOnBossKO, 0),
        lastStandKb: num(m.lastStandKb, 0),
      },
      mutators: cfg.mutators || cfg.mutatorIds || [],
    };
  }

  // bosses and mini-bosses are never multiplied by the count multiplier
  function scaleGroup(countMult) {
    return (g) => {
      const d = KD.ENEMIES && KD.ENEMIES[g.type];
      const fixed = d && (d.boss || d.mini || d.miniBoss);
      return Object.assign({}, g, { count: fixed ? g.count || 1 : Math.max(1, Math.round((g.count || 1) * countMult)) });
    };
  }
  function loadWavesFrom(waves, countMult) {
    return waves.map((w) => Object.assign({}, w, {
      groups: (w.groups || []).map(scaleGroup(countMult)),
    }));
  }
  // opts.waves may be an array of wave objects or just a wave count
  function pickWaves(arenaId, w, countMult) {
    if (Array.isArray(w) && w.length && typeof w[0] === 'object') return loadWavesFrom(w, countMult);
    let waves = loadWaves(arenaId, countMult);
    if (typeof w === 'number' && w > 0) {
      if (waves.length < w) {
        const extra = KD.WAVES && KD.WAVES.generate ? KD.WAVES.generate(w, KD.mulberry32(w * 977)) : KD.fallbackWaves(w);
        waves = waves.concat(loadWavesFrom(extra.slice(waves.length, w), countMult));
      }
      waves = waves.slice(0, w);
    }
    return waves;
  }
  function loadWaves(arenaId, countMult) {
    const W = KD.WAVES;
    let waves = null;
    if (W && W.forArena && W.forArena[arenaId]) waves = W.forArena[arenaId];
    else if (W && Array.isArray(W.campaign) && W.campaign.length) waves = W.campaign;
    if (!waves) waves = KD.fallbackWaves(10);
    // deep copy and apply count multiplier
    return waves.map((w) => Object.assign({}, w, {
      groups: (w.groups || []).map(scaleGroup(countMult)),
    }));
  }

  // Quick Break: a free-play run cut to 6 waves for a short break. It samples
  // the 20-wave list (1, 3, 5 boss, 7, 9, 10 boss) so it still climbs to a boss
  // finale, and starts with extra coins for the wave bonuses it skips.
  const QUICK = { picks: [0, 2, 4, 6, 8, 9], startCoins: 120 };
  function quickWaves(arenaId, countMult) {
    const all = loadWaves(arenaId, countMult);
    if (all.length < 10) return all.slice(0, 6);
    return QUICK.picks.map((i, n) => Object.assign({}, all[i], { quickOf: i + 1, name: all[i].name }));
  }
  Game.QUICK = QUICK;

  Game.start = function (arenaId, difficultyId, mutatorIds, opts) {
    opts = opts || {};
    // fill in missing content from fallbacks
    KD.TOWERS = KD.TOWERS || {};
    for (const k in KD.FALLBACK_TOWERS) if (!KD.TOWERS[k]) KD.TOWERS[k] = KD.FALLBACK_TOWERS[k];
    KD.ENEMIES = KD.ENEMIES || {};
    for (const k in KD.FALLBACK_ENEMIES) if (!KD.ENEMIES[k]) KD.ENEMIES[k] = KD.FALLBACK_ENEMIES[k];

    // Stage worlds (src/stages.js) may swap in a themed arena for a story stage.
    // A run fight (src/run.js) carries its world like a story stage does.
    const run = opts.run || null;
    const st = opts.story || (run && run.stage) || null;
    let pickId = arenaId;
    if (KD.Stage && KD.Stage.arenaFor) {
      try { pickId = KD.Stage.arenaFor(arenaId, st) || arenaId; } catch (err) { console.error('[KD] Stage.arenaFor failed', err); }
    }
    const arenaDef = KD.ARENAS[pickId] || KD.ARENAS[arenaId] || KD.ARENAS.flat;
    const rawCfg = (window.Progress && Progress.getRunConfig)
      ? Progress.getRunConfig(arenaDef.id, difficultyId, mutatorIds)
      : defaultRunConfig(arenaDef.id, difficultyId, mutatorIds);
    const cfg = normalize(rawCfg || defaultRunConfig(arenaDef.id, difficultyId, mutatorIds));
    // later story worlds start richer: every stage starts from an empty field
    if (opts.story) cfg.startCoins += num(opts.story.startCoinsBonus, 0);
    if (opts.quick && !opts.story) cfg.startCoins += QUICK.startCoins;
    if (opts.story) cfg.enemy.weightMult *= num(opts.story.enemyWeightMult, 1);
    if (opts.story && Array.isArray(opts.story.unlockedTowers) && opts.story.unlockedTowers.length) {
      cfg.towers = opts.story.unlockedTowers.filter((id) => KD.TOWERS[id]);
    }
    if (run) {
      if (Array.isArray(run.roster) && run.roster.length) cfg.towers = run.roster.filter((id) => KD.TOWERS[id]);
      cfg.enemy.weightMult *= num(run.weightMult, 1);
      cfg.enemy.countMult *= num(run.countMult, 1);
      cfg.startCoins = Math.max(120, cfg.startCoins + num(run.coinBonus, 0));
      cfg.stocks = Math.max(1, num(run.hp, cfg.stocks));
    }

    const arena = JSON.parse(JSON.stringify(arenaDef));
    const tc = st && st.themeColors;
    if (tc) {
      arena.theme = Object.assign({}, arena.theme, {
        ground: tc.platform || arena.theme.ground, edge: tc.accent || arena.theme.edge,
        path: tc.accent ? shade(tc.platform || arena.theme.ground, tc.accent) : arena.theme.path,
        sky: [tc.bg || arena.theme.sky[0], tc.blast || tc.bg || arena.theme.sky[1]],
      });
    }
    arena.blast = { x: -60, y: -60, w: KD.W + 120, h: KD.H + 120 };
    arena.tempPits = [];
    arena.holes = arena.holes || []; // dynamic rect holes {rect, open} (trapdoors, thin ice)
    arena.pathDirAt = (e) => { const s = pathSeg(G.path, typeof e === 'number' ? e : e.pathDist); return { x: s.dx, y: s.dy }; };
    arena.isPit = (x, y) => !onGround(x, y);
    arena.addPit = (x, y, r, frames, trap) => { arena.tempPits.push({ x, y, r, until: G.frame + (frames || 120), born: G.frame, trap: !!trap }); };
    arena.movers.forEach((m) => { m.rect[0] = m.from[0]; m.rect[1] = m.from[1]; m.dx = 0; m.dy = 0; });

    G = {
      arenaId: arena.id, difficultyId: difficultyId || 'normal', mutatorIds: mutatorIds || [],
      arena, path: buildPath(arena.path), cfg, mods: cfg.mods,
      frame: 0, rngSeed: opts.seed || (Date.now() & 0xffffffff),
      towers: [], enemies: [], projectiles: [], particles: [], texts: [],
      coins: cfg.startCoins, stocks: cfg.stocks, maxStocks: run ? Math.max(cfg.stocks, num(run.maxHp, cfg.stocks)) : cfg.stocks,
      waves: opts.quick && !opts.story && !opts.waves ? quickWaves(arena.id, cfg.enemy.countMult) : pickWaves(arena.id, opts.waves, cfg.enemy.countMult),
      quick: !!(opts.quick && !opts.story && !run), boons: [], boonOffer: null, run, runCost: {}, runMods: {},
      story: opts.story || null, pitKOs: 0, shieldBreaks: 0, wave: 0, phase: 'build', schedule: [], waveMods: [],
      kos: 0, bossKOs: 0, stocksLost: 0, startTime: performance.now(), streak: { n: 0, last: -999 }, streakText: null, bestStreak: 0, lull: false,
      paused: false, blocked: 0, speed: 1, over: false, won: false,
      selected: null, placing: null, shake: 0, nextId: 1,
    };
    G.rng = KD.mulberry32(G.rngSeed);
    G.ctx = makeCtx();
    if (run && KD.Run && KD.Run.setupFight) { try { KD.Run.setupFight(G); } catch (err) { console.error('[KD] Run.setupFight failed', err); } }
    stageHook('setup', st);

    if (opts.resume) restore(opts.resume);
    KD.emit('runStart', { arenaId: G.arenaId, difficultyId: G.difficultyId, mutatorIds: G.mutatorIds });
    storyEvent('runStart', { arenaId: G.arenaId, difficultyId: G.difficultyId });
    if (KD.UI) KD.UI.onRunStart(G);
    return G;
  };

  // ---------- stage hook: interactive stage elements (src/stages.js) ----------
  function stageHook(name, a, b, c) {
    const S = KD.Stage;
    if (!S || typeof S[name] !== 'function') return undefined;
    try { return S[name](G.ctx, a, b, c); } catch (err) { console.error('[KD] Stage.' + name + ' failed', err); return undefined; }
  }

  // ---------- story hook: pauses the sim until done() ----------
  function storyEvent(name, data) {
    if (!(KD.Story && KD.Story.onEvent)) return;
    G.blocked++;
    let finished = false;
    const run = G;
    const done = () => { if (!finished) { finished = true; run.blocked = Math.max(0, run.blocked - 1); } };
    try {
      const r = KD.Story.onEvent(name, data, done);
      if (r === false) done(); // story says "nothing to show"
    } catch (err) { console.error('[KD] story hook failed', err); done(); }
  }

  // ---------- world API passed to feature hooks ----------
  function makeCtx() {
    const ctx = {
      get frame() { return G.frame; },
      get mods() { return G.mods; },
      get waveMods() { return G.waveMods; },
      get arena() { return G.arena; },
      get towers() { return G.towers; },
      get enemies() { return G.enemies; },
      get pathLength() { return G.path.len; },
      get coins() { return G.coins; },
      get stocks() { return G.stocks; },
      get cfg() { return G.cfg; },
      rng: () => G.rng(),
      pointAt: (d) => pointAt(G.path, d),
      pathDirAt: (d) => { const s = pathSeg(G.path, d); return { x: s.dx, y: s.dy }; },
      distToPath: (x, y) => distToPath(G.path, x, y),
      onGround: (x, y) => onGround(x, y),
      overVoid: (x, y) => !onGround(x, y),
      nearestEdgeAngle: (x, y) => nearestEdgeAngle(x, y),
      spawn: (typeId, o) => spawnEnemy(typeId, o),
      enemiesNear: (x, y, r) => G.enemies.filter((e) => !e.dead && !e.falling && dist(x, y, e.x, e.y) <= r + (e.radius || 0)),
      stunTower: (t, frames) => { t.stun = Math.max(t.stun || 0, frames); },
      hit: (e, h) => hitHooked(e, h),
      projectile: (p) => addProjectile(p),
      spend: (n) => { if (G.coins < n) return false; G.coins -= n; return true; },
      gain: (n) => { G.coins += n; },
      fx: (name, x, y, o) => fx(name, x, y, o),
      text: (s, x, y, color) => floatText(s, x, y, color),
      push: (e, dx, dy) => {
        if (!e || e.dead || e.falling) return;
        if (e.pushGuard > 0 && !e.airborne) return; // dug in (see updateEnemy)
        e.lastPush = G.frame;
        e.x += dx; e.y += dy;
        if (!e.airborne && !onGround(e.x, e.y)) landOffStage(e);
      },
      bossPhase: (phase, e) => { KD.emit('bossPhase', { phase, enemy: e }); storyEvent('bossPhase', { phase, enemy: e }); },
      shake: (n) => { if (KD.settings.shake) G.shake = Math.max(G.shake, n); },
      ko: (e, why) => { if (e && !e.dead) ko(e, why || 'stage'); },
      fall: (e, why) => { if (e && !e.dead && !e.falling) startFall(e, why || 'fall'); },
    };
    return ctx;
  }

  // ---------- geometry ----------
  function onGround(x, y) {
    const a = G.arena;
    for (const p of a.pits) if (rectHas(p, x, y)) return false;
    for (const p of a.tempPits) if (dist(x, y, p.x, p.y) <= p.r) return false;
    for (const h of a.holes) if (h.open && rectHas(h.rect, x, y)) return false;
    for (const p of a.plats) if (rectHas(p, x, y)) return true;
    for (const m of a.movers) if (rectHas(m.rect, x, y)) return true;
    return false;
  }
  function moverAt(x, y) {
    for (const m of G.arena.movers) if (rectHas(m.rect, x, y)) return m;
    return null;
  }
  function nearestEdgeAngle(x, y) {
    let best = 0, bestD = Infinity;
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      const cx = Math.cos(a), cy = Math.sin(a);
      for (let r = 8; r < 700; r += 8) {
        if (!onGround(x + cx * r, y + cy * r)) { if (r < bestD) { bestD = r; best = a; } break; }
      }
    }
    return best;
  }
  Game.onGround = (x, y) => onGround(x, y);
  Game.distToPath = (x, y) => (G ? distToPath(G.path, x, y) : Infinity);

  // ---------- enemies ----------
  function spawnEnemy(typeId, o) {
    o = o || {};
    const def = KD.ENEMIES[typeId] || KD.ENEMIES.blob || KD.FALLBACK_ENEMIES.blob;
    let e = null;
    if (KD.EnemyAI && KD.EnemyAI.create) {
      try { e = KD.EnemyAI.create(typeId, G.ctx, o); } catch (err) { console.error('[KD] EnemyAI.create failed', err); }
    }
    if (!e) {
      e = {
        type: typeId, def, weight: def.weight, speed: def.speed, radius: def.radius || 11,
        shield: def.traits && def.traits.shield ? { hp: def.traits.shield, max: def.traits.shield } : null,
        stocks: def.stocks || 1, flags: Object.assign({}, def.traits || {}),
      };
    }
    const ce = G.cfg.enemy;
    const start = num(o.pathDist, 0);
    const p = pointAt(G.path, start);
    Object.assign(e, {
      uid: G.nextId++, type: e.type || typeId, def: e.def || def,
      pathDist: num(e.pathDist, start), x: num(o.x, p.x), y: num(o.y, p.y),
      percent: num(o.percent, num(e.percent, 0) + ce.startPercent),
      vx: 0, vy: 0, hitstun: 0, freeze: 0, stun: 0, airborne: false, falling: 0, dead: false,
      stale: [], flags: e.flags || {}, kd: e.kd || {}, invuln: 0, age: 0,
      stunChain: 0, stunGuard: 0, pushChain: 0, pushGuard: 0,
    });
    e.weight = num(e.weight, def.weight || 100) * ce.weightMult;
    e.speed = num(e.speed, def.speed || 0.7) * ce.speedMult;
    e.radius = num(e.radius, def.radius || 11);
    e.stocks = num(e.stocks, def.stocks || 1);
    if (e.shield === undefined) e.shield = null;
    G.enemies.push(e);
    if (e.def.boss) { KD.emit('bossSpawn', { enemy: e }); storyEvent('bossSpawn', { enemy: e }); }
    return e;
  }

  // The hit pipeline. Every attack in the game goes through here.
  // h = {damage, baseKb, kbGrowth, angle (radians), tower, ranged, spike, stun, hitlag, noKb, ignoreArmor, ignoreWeight}
  function applyHit(e, h) {
    if (!e || e.dead || e.falling || e.invuln > 0) return null;
    h = Object.assign({ damage: 0, baseKb: 0, kbGrowth: 0, angle: 0 }, h);
    const tdef = h.tower && h.tower.def;
    if (e.airborne && tdef && tdef.ground && !h.ranged && !h.spike) return null; // whiff on airborne
    if (KD.EnemyAI && KD.EnemyAI.modifyHit) {
      try { h = KD.EnemyAI.modifyHit(e, h, G.ctx); } catch (err) { console.error('[KD] modifyHit failed', err); }
      if (!h) { fx('block', e.x, e.y); return null; }
    }
    if (G.run && KD.Run && KD.Run.modifyHit) {
      try { h = KD.Run.modifyHit(e, h) || h; } catch (err) { console.error('[KD] Run.modifyHit failed', err); }
    }
    if (KD.Stage && KD.Stage.modifyHit) {
      const h2 = stageHook('modifyHit', e, h);
      if (h2 === null) return null;
      if (h2) h = h2;
    }
    if (KD.Elemental && KD.Elemental.modifyHit) {
      try { h = KD.Elemental.modifyHit(e, h, G.ctx); } catch (err) { console.error('[KD] Elemental.modifyHit failed', err); }
      if (!h) return null;
    }
    const M = G.mods;
    const kd = e.kd || {};

    // stale-move decay: repeats of the same source lose power
    const src = h.tower ? h.tower.id : h.source || 'misc';
    const repeats = h.noStale ? 0 : e.stale.filter((s) => s === src).length;
    const stale = Math.max(0.4, 1 - KD.STALE_STEP * repeats * M.staleDecayMult);
    e.stale.push(src);
    if (e.stale.length > KD.STALE_QUEUE) e.stale.shift();

    const dmg = h.damage * M.dmgMult * stale * num(kd.dmgTakenMult, 1);

    // shields soak hits until they break, then the enemy is stunned
    if (e.shield && e.shield.hp > 0 && !h.ignoreShield) {
      e.shield.hp -= num(h.shieldDamage, dmg) * M.shieldDmgMult * num(h.shieldMult, 1);
      fx('shieldHit', e.x, e.y);
      sfx('shieldHit', { x: e.x });
      if (e.shield.hp <= 0) {
        e.shield.hp = 0;
        e.stun = Math.max(e.stun, num(e.shield.breakStun, 150));
        fx('shieldBreak', e.x, e.y);
        G.shieldBreaks++;
        floatText('BREAK!', e.x, e.y - 20, '#ff6');
        sfx('shieldBreak', { x: e.x });
        if (!e.shield.regen) e.shield = null;
      }
      return { blocked: true };
    }

    e.percent = Math.min(999, e.percent + dmg);
    if (h.ko) { fx('bigHit', e.x, e.y, { angle: h.angle }); ko(e, 'instant'); return { ko: true }; }
    if (dmg >= 5) floatText(Math.round(dmg) + '%', e.x + (G.rng() * 16 - 8), e.y - e.radius - 6, '#fff', 0.7);

    // spikes force an airborne enemy to land now; on the ground they bury
    if (h.spike) {
      if (e.airborne || !onGround(e.x, e.y)) {
        e.vx = e.vy = 0; e.hitstun = 0; e.airborne = false;
        if (!onGround(e.x, e.y)) { startFall(e, 'spike'); floatText('SPIKED!', e.x, e.y - 24, '#f6f'); }
      } else {
        e.stun = Math.max(e.stun, num(h.stun, 80));
        fx('bury', e.x, e.y);
      }
      e.freeze = KD.hitlag(dmg);
      return { spiked: true };
    }

    let w = h.ignoreWeight ? 80 : e.weight * num(kd.weightMult, 1);
    let kb = KD.knockback(e.percent, dmg, w, h.kbGrowth, h.baseKb) * M.kbMult * num(kd.kbTakenMult, 1);
    if (e.percent > 100) kb *= 1 + M.highPercentKbBonus;
    if (G.stocks === 1) kb *= 1 + M.lastStandKb;
    let crit = false;
    if (M.critChance > 0 && G.rng() < M.critChance) { kb *= M.critMult; crit = true; }
    kb = Math.min(KD.KB_CAP, kb);

    if (h.stun) e.stun = Math.max(e.stun, h.stun);
    e.freeze = num(h.hitlag, KD.hitlag(dmg));
    if (h.tower) h.tower.freeze = Math.max(h.tower.freeze || 0, Math.min(6, e.freeze));

    // super armor: no launch below the threshold (still takes %)
    const armor = Math.max(num(e.armor, 0), e.flags && e.flags.armor ? num(e.flags.armor, 0) : 0);
    const armorPct = G.cfg.enemy.armorPercent;
    if (!h.noKb && !h.ignoreArmor && (kb < armor || e.percent < armorPct)) {
      fx('armor', e.x, e.y);
      return { armored: true, kb };
    }
    if (h.noKb) return { kb: 0 };

    const v = kb * KD.KB_SPEED * (1 + num(kd.launchBoost, 0));
    e.vx = Math.cos(h.angle) * v;
    e.vy = Math.sin(h.angle) * v;
    e.hitstun = Math.max(e.hitstun, Math.floor(KD.hitstun(kb) * num(G.arena.hitstunMult, 1)));
    e.airborne = e.hitstun > 0;
    e.recovering = false;
    if (kb > 90) { fx('bigHit', e.x, e.y, { angle: h.angle }); G.ctx.shake(Math.min(8, kb / 30)); }
    else fx('hit', e.x, e.y, { angle: h.angle });
    // game feel: the camera is knocked the way the enemy flies, and the
    // hardest hits hold the whole field for a beat (hit-stop)
    if (kb > 60) kickCamera(h.angle, Math.min(1, (kb - 60) / 140));
    if (kb > 150) hitStop(kb > 210 ? 4 : 2);
    if (crit) floatText('CRIT', e.x, e.y - 30, '#ffb703');
    sfx('hit', { kb, crit, elite: !!(e.opts && e.opts.elite), x: e.x });
    return { kb, crit };
  }

  function hitHooked(e, h) {
    const wasAir = !!e.airborne;
    if (h.tower && !h.noKb) (e.hitBy || (e.hitBy = {}))[h.tower.type] = 1; // for Team KOs
    const r = applyHit(e, h);
    if (r && G.run && KD.Run && KD.Run.onHit) { try { KD.Run.onHit(e, h, r, wasAir); } catch (err) { console.error('[KD] Run.onHit failed', err); } }
    if (r) stageHook('onHit', e, h, r);
    if (r && KD.Elemental && KD.Elemental.onHit) {
      try { KD.Elemental.onHit(e, h, r, G.ctx); } catch (err) { console.error('[KD] Elemental.onHit failed', err); }
    }
    return r;
  }

  function startFall(e, why) {
    if (e.falling || e.dead) return;
    e.falling = 1; e.fallWhy = why; e.vx *= 0.3; e.vy *= 0.3;
  }

  function ko(e, why) {
    if (e.dead) return;
    e.dead = true;
    let respawn = false;
    if (KD.EnemyAI && KD.EnemyAI.onKO) {
      try { respawn = !!KD.EnemyAI.onKO(e, G.ctx); } catch (err) { console.error('[KD] onKO failed', err); }
    } else if (e.stocks > 1) { e.stocks--; respawn = true; }
    const isBoss = !!(e.def && e.def.boss);
    if (respawn) {
      const p = pointAt(G.path, e.pathDist);
      Object.assign(e, { dead: false, falling: 0, x: p.x, y: p.y, vx: 0, vy: 0, hitstun: 0, stun: 0, airborne: false,
        percent: G.cfg.enemy.startPercent, invuln: 60, stale: [] });
      floatText('STOCK LOST!', e.x, e.y - 30, '#ff4d6d');
      fx('ko', e.x, e.y);
      return;
    }
    G.kos++;
    if (why === 'fall' || why === 'spike') G.pitKOs++;
    if (KD.TowerAI && KD.TowerAI.onKO) {
      try { KD.TowerAI.onKO(e, G.ctx); } catch (err) { console.error('[KD] TowerAI.onKO failed', err); }
    }
    if (isBoss) {
      G.bossKOs++;
      if (G.mods.stockOnBossKO) G.stocks = Math.min(G.maxStocks, G.stocks + G.mods.stockOnBossKO);
    }
    // Team KO: an enemy launched by 3+ different kinds of striker pays 50% more
    const team = e.hitBy ? Object.keys(e.hitBy).length : 0;
    const coins = Math.round(num(e.def && e.def.coins, 5) * G.mods.koCoinMult * (team >= 3 ? 1.5 : 1));
    G.coins += coins;
    const tx = clamp(e.x, 40, KD.W - 40), ty = clamp(e.y, 40, KD.H - 20);
    floatText('+' + coins, tx, ty - 14, '#ffd166');
    if (team >= 3) floatText('TEAM KO x' + team, tx, ty - 34, '#9bf6ff', 1.1);
    // KO streaks: KOs close together chain into DOUBLE, TRIPLE, ... with a small bonus
    const st = G.streak;
    st.n = G.frame - st.last <= 50 ? st.n + 1 : 1;
    st.last = G.frame;
    if (st.n >= 2 && st.n <= 12) {
      const bonus = Math.min(10, 2 * st.n);
      G.coins += bonus;
      const name = ['', '', 'DOUBLE KO!', 'TRIPLE KO!', 'QUAD KO!', 'MEGA KO!'][st.n] || ('KO FRENZY x' + st.n);
      G.streakText = { s: name + ' +' + bonus, life: 70, n: st.n };
      G.ctx.shake(Math.min(7, 2 + st.n));
      if (st.n > G.bestStreak) G.bestStreak = st.n;
    }
    fx(why === 'blast' ? 'blastKO' : 'ko', clamp(e.x, 10, KD.W - 10), clamp(e.y, 10, KD.H - 10));
    if (isBoss) { hitStop(26); G.ctx.shake(12); kickCamera(Math.atan2(e.vy, e.vx) || 0, 1.4); }
    sfx('ko', { boss: isBoss, why, x: e.x });
    KD.emit('enemyKO', { enemy: e, why, boss: isBoss, coins });
  }

  function leak(e) {
    e.dead = true;
    let lost = e.def && e.def.boss ? 2 : 1;
    if (KD.EnemyAI && KD.EnemyAI.onLeak) {
      try { lost = num(KD.EnemyAI.onLeak(e, G.ctx), lost); } catch (err) { console.error('[KD] onLeak failed', err); }
    }
    if (G.run && KD.Run && KD.Run.modifyLeak) {
      const kept = lost;
      lost = num(KD.Run.modifyLeak(G, e, lost), lost);
      if (lost < kept) floatText('SPARE WICK', KD.W / 2, 110, '#ffd166', 1.3);
      else if (lost > 0) floatText('-' + lost, e.x, e.y - 20, '#ff4d6d', 1.2);
    }
    G.stocks -= lost; G.stocksLost += lost;
    G.ctx.shake(10);
    sfx('leak', { lost });
    fx('leak', e.x, e.y);
    // Rally: the first stock lost in a wave pays out, so one leak doesn't snowball into a lost run
    if (lost > 0 && G.stocks > 0 && G.rallyWave !== G.wave) {
      G.rallyWave = G.wave;
      const rally = 30 + 8 * G.wave;
      G.coins += rally;
      floatText('RALLY +' + rally, KD.W / 2, 110, '#ffd166', 1.3);
    }
    KD.emit('leak', { enemy: e, lost });
    if (G.stocks <= 0) endRun(false);
  }

  const STUN_CHAIN_MAX = 180;
  function updateEnemy(e) {
    e.age++;
    // Push guard: steady wind (Gale) could hold a walker in place forever and
    // stall the wave. After 5 seconds of being blown around on the ground it
    // digs in and ignores pushes for 2.5 seconds. Pushes into a pit still KO.
    if (e.pushGuard > 0) e.pushGuard--;
    else if (e.lastPush !== undefined && G.frame - e.lastPush < 8 && !e.airborne) {
      if (++e.pushChain > 300) {
        e.pushChain = 0; e.pushGuard = 150;
        floatText('DIGS IN', e.x, e.y - 24, '#ffd166', 0.8);
      }
    } else if (e.pushChain) e.pushChain = Math.max(0, e.pushChain - 2);
    if (KD.EnemyAI && KD.EnemyAI.update) {
      try { KD.EnemyAI.update(e, G.ctx); } catch (err) { console.error('[KD] EnemyAI.update failed', err); }
    }
    if (e.dead) return;
    if (e.invuln > 0) e.invuln--;
    if (e.falling) { if (++e.falling > 30) ko(e, e.fallWhy || 'fall'); return; }
    if (e.freeze > 0) { e.freeze--; return; }

    const A = G.arena;
    const moving = e.hitstun > 0 || Math.abs(e.vx) + Math.abs(e.vy) > 0.05;
    if (moving) {
      e.x += e.vx; e.y += e.vy;
      if (e.airborne && A.wind) e.vx += A.wind;
      const f = e.airborne ? num(A.airFriction, num(A.friction, KD.FRICTION)) : num(A.friction, KD.FRICTION);
      e.vx *= f; e.vy *= f;
      if (e.hitstun > 0) e.hitstun--;
      e.airborne = e.hitstun > 0;
      const b = A.blast;
      if (e.x < b.x || e.x > b.x + b.w || e.y < b.y || e.y > b.y + b.h) { ko(e, 'blast'); return; }
      if (!e.airborne && Math.hypot(e.vx, e.vy) < 0.25) { e.vx = e.vy = 0; }
      if (!e.airborne && !onGround(e.x, e.y)) { landOffStage(e); }
      return;
    }
    if (e.recovering) { recover(e); return; }
    // Stun-lock guard: chained stuns (several Zappers, frost) could pin an enemy
    // out of every launcher's reach forever and stall the wave. After 3 seconds
    // of unbroken stun it shakes free and ignores stuns for 1.5 seconds.
    if (e.stunGuard > 0) { e.stunGuard--; e.stun = 0; }
    if (e.stun > 0) {
      e.stun--;
      if (++e.stunChain > STUN_CHAIN_MAX) {
        e.stun = 0; e.stunChain = 0; e.stunGuard = 90;
        floatText('BREAKS FREE', e.x, e.y - 24, '#ffd166', 0.8);
      }
      return;
    }
    e.stunChain = 0;

    // walk: steer back to the path if displaced, else advance along it
    const spd = e.speed * num(e.kd && e.kd.slowMult, 1);
    const target = pointAt(G.path, e.pathDist);
    const dx = target.x - e.x, dy = target.y - e.y;
    const d = Math.hypot(dx, dy);
    if (d > 3) {
      const s = Math.min(d, spd * 1.2);
      e.x += (dx / d) * s; e.y += (dy / d) * s;
      // keep making progress while steering back so weak hits can't pin an enemy forever
      e.pathDist = Math.min(G.path.len, e.pathDist + spd * 0.6);
      if (!onGround(e.x, e.y)) landOffStage(e); // walked off a ledge
    } else {
      e.pathDist += spd;
      const p = pointAt(G.path, e.pathDist);
      e.x = p.x; e.y = p.y;
      const m = moverAt(e.x, e.y);
      if (m) { e.x += m.dx; e.y += m.dy; }
      // trapdoors (run tactics) swallow ordinary walkers; elites and bosses step over
      if (!(e.def && e.def.boss) && !(e.opts && e.opts.elite) && G.arena.tempPits.some((tp) => tp.trap && G.frame < tp.until && dist(e.x, e.y, tp.x, tp.y) <= tp.r)) { startFall(e, 'fall'); return; }
      if (e.pathDist >= G.path.len) leak(e);
    }
  }

  // Recovery: enemies with flags.recover drift back to the nearest ground.
  function landOffStage(e) {
    const canRecover = e.flags && e.flags.recover > 0 && !(e.kd && e.kd.noRecover);
    if (canRecover) {
      const tgt = nearestGround(e.x, e.y, 140);
      if (tgt) { e.recovering = tgt; e.flags.recover--; return; }
    }
    startFall(e, 'fall');
  }
  function nearestGround(x, y, maxR) {
    for (let r = 8; r <= maxR; r += 8) {
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        const px = x + Math.cos(a) * r, py = y + Math.sin(a) * r;
        if (onGround(px, py)) return { x: px, y: py };
      }
    }
    return null;
  }
  function recover(e) {
    const t = e.recovering;
    const dx = t.x - e.x, dy = t.y - e.y, d = Math.hypot(dx, dy);
    if (d < 2 || onGround(e.x, e.y)) { e.recovering = false; return; }
    const s = Math.min(d, 1.3);
    e.x += (dx / d) * s; e.y += (dy / d) * s;
  }

  // ---------- towers ----------
  // wave modifier effects on towers: towerSlow (timing multiplier), fog (range x0.8)
  function waveTowerMods() {
    let slow = 1, range = 1;
    for (const w of G.waveMods || []) {
      if (typeof w.towerSlow === 'number') slow *= w.towerSlow;
      if (w.fog) range *= typeof w.fog === 'number' ? w.fog : 0.8;
    }
    return { slow, range };
  }
  Game.towerStat = function (t, key) {
    const d = t.def, M = G.mods, m = t.mult || {}, wm = waveTowerMods();
    switch (key) {
      case 'range': return d.range * num(m.range, 1) * M.rangeMult * wm.range;
      case 'startup': return Math.max(1, Math.round(d.startup * num(m.startup, 1) * M.startupMult * wm.slow));
      case 'cooldown': return Math.max(1, Math.round(d.cooldown * num(m.cooldown, 1) * M.cooldownMult * wm.slow));
      case 'damage': return d.damage * num(m.damage, 1);
      case 'kbGrowth': return d.kbGrowth * num(m.kb, 1);
      case 'baseKb': return d.baseKb * num(m.baseKb, 1);
      default: return d[key];
    }
  };
  Game.towerCost = (type) => Math.round((KD.TOWERS[type].cost || 100) * G.mods.costMult * num(G.runCost && G.runCost[type], 1) * num(G.cardCostMult, 1));

  Game.canPlace = function (type, x, y) {
    const def = KD.TOWERS[type];
    if (!def || !G) return false;
    const r = def.radius || 14;
    if (!onGround(x, y)) return false;
    const sp = G.path.pts[0];
    if (dist(x, y, sp[0], sp[1]) < 90) return false; // no camping the spawn gate
    const pd = distToPath(G.path, x, y);
    if (def.onPath ? pd > 10 : pd < 22 + r * 0.3) return false;
    for (const t of G.towers) if (dist(x, y, t.x, t.y) < r + (t.def.radius || 14) + 4) return false;
    return true;
  };

  Game.place = function (type, x, y) {
    if (!Game.canPlace(type, x, y)) return null;
    const cost = Game.towerCost(type);
    if (G.coins < cost) return null;
    G.coins -= cost;
    const t = makeTower(type, x, y);
    t.spent = cost;
    KD.emit('towerPlaced', { tower: t });
    return t;
  };
  function makeTower(type, x, y) {
    const t = {
      id: 't' + G.nextId++, type, def: KD.TOWERS[type], x, y, level: 1,
      state: 'idle', timer: 0, target: null, targeting: 'first', data: {},
      mult: { damage: 1, kb: 1, baseKb: 1, range: 1, startup: 1, cooldown: 1 }, spent: 0, freeze: 0, stun: 0,
    };
    const m = moverAt(x, y);
    if (m) { t.mover = m; t.offX = x - m.rect[0]; t.offY = y - m.rect[1]; }
    G.towers.push(t);
    return t;
  }
  Game.sell = function (t) {
    const i = G.towers.indexOf(t);
    if (i < 0) return;
    G.towers.splice(i, 1);
    G.coins += Math.floor((t.spent || 0) * clamp(G.mods.sellRefund, 0, 1));
    if (G.selected === t) G.selected = null;
    KD.emit('towerSold', { tower: t });
  };

  const TARGETS = {
    first: (a, b) => b.pathDist - a.pathDist,
    last: (a, b) => a.pathDist - b.pathDist,
    percent: (a, b) => b.percent - a.percent,
    heavy: (a, b) => b.weight - a.weight,
  };
  function pickTarget(t, list) {
    if (!list.length) return null;
    const mode = t.targeting || 'first';
    if (KD.towers && KD.towers.pickTarget) {
      try { const r = KD.towers.pickTarget(mode, list, t, G.ctx); if (r !== undefined) return r; } catch (err) { console.error(err); }
    }
    if (mode === 'close') return list.reduce((a, b) => (dist(t.x, t.y, a.x, a.y) <= dist(t.x, t.y, b.x, b.y) ? a : b));
    return list.slice().sort(TARGETS[mode] || TARGETS.first)[0];
  }

  function inRange(t, range) {
    return G.enemies.filter((e) => !e.dead && !e.falling && e.invuln <= 0 &&
      !(e.airborne && t.def.ground && t.def.hitType !== 'projectile' && !t.def.antiAir) &&
      dist(t.x, t.y, e.x, e.y) <= range + e.radius);
  }

  function defaultFire(t, target) {
    const d = t.def;
    const hit = (e, ang) => hitHooked(e, {
      damage: Game.towerStat(t, 'damage'), baseKb: Game.towerStat(t, 'baseKb'),
      kbGrowth: Game.towerStat(t, 'kbGrowth'), angle: ang, tower: t,
    });
    const range = Game.towerStat(t, 'range');
    if (d.hitType === 'aoe') {
      inRange(t, range).forEach((e) => hit(e, Math.atan2(e.y - t.y, e.x - t.x)));
      fx('ring', t.x, t.y, { r: range });
    } else if (d.hitType === 'projectile') {
      const a = Math.atan2(target.y - t.y, target.x - t.x);
      addProjectile({ x: t.x, y: t.y, vx: Math.cos(a) * 6, vy: Math.sin(a) * 6, radius: 4, life: 60, tower: t,
        color: d.color, onHit: (e, p) => hit(e, Math.atan2(p.vy, p.vx)) });
    } else if (target && !target.dead && dist(t.x, t.y, target.x, target.y) <= range * 1.25 + target.radius) {
      hit(target, Math.atan2(target.y - t.y, target.x - t.x));
    }
  }

  function updateTower(t) {
    if (t.mover) { t.x = t.mover.rect[0] + t.offX; t.y = t.mover.rect[1] + t.offY; }
    if (KD.TowerAI && KD.TowerAI.update) {
      try { KD.TowerAI.update(t, G.ctx); } catch (err) { console.error('[KD] TowerAI.update failed', err); }
    }
    if (t.freeze > 0) { t.freeze--; return; }
    if (t.stun > 0) { t.stun--; return; }
    const d = t.def;
    if (d.hitType === 'none') return;
    if (t.state === 'idle') {
      const tgt = pickTarget(t, inRange(t, Game.towerStat(t, 'range')));
      if (tgt) { t.target = tgt; t.state = 'startup'; t.timer = Game.towerStat(t, 'startup'); t.aim = Math.atan2(tgt.y - t.y, tgt.x - t.x); }
    } else if (t.state === 'startup') {
      if (t.target && !t.target.dead) t.aim = Math.atan2(t.target.y - t.y, t.target.x - t.x);
      if (--t.timer <= 0) {
        let handled = false;
        if (KD.TowerAI && KD.TowerAI.fire) {
          try { handled = !!KD.TowerAI.fire(t, t.target, G.ctx); } catch (err) { console.error('[KD] TowerAI.fire failed', err); }
        }
        if (!handled) defaultFire(t, t.target);
        t.state = 'active'; t.timer = d.active || 4;
      }
    } else if (t.state === 'active') {
      if (--t.timer <= 0) { t.state = 'cooldown'; t.timer = Game.towerStat(t, 'cooldown'); }
    } else if (t.state === 'cooldown') {
      if (--t.timer <= 0) { t.state = 'idle'; t.target = null; }
    }
  }

  // ---------- projectiles, fx ----------
  function addProjectile(p) {
    p = Object.assign({ radius: 4, life: 60, pierce: 1, hitIds: [] }, p);
    G.projectiles.push(p);
    return p;
  }
  function updateProjectile(p) {
    p.x += p.vx; p.y += p.vy;
    if (--p.life <= 0) { p.dead = true; return; }
    for (const e of G.enemies) {
      if (e.dead || e.falling || p.hitIds.includes(e.uid)) continue;
      if (dist(p.x, p.y, e.x, e.y) <= p.radius + e.radius) {
        p.hitIds.push(e.uid);
        if (p.onHit) p.onHit(e, p, G.ctx);
        if (--p.pierce <= 0) { p.dead = true; return; }
      }
    }
  }
  function fx(name, x, y, o) {
    o = o || {};
    if (name === 'upgrade') sfx('upgrade', { x });
    if (KD.Render && KD.Render.fx) KD.Render.fx(G, name, x, y, o);
  }
  function floatText(s, x, y, color, scale) {
    G.texts.push({ s, x, y, color: color || '#fff', life: 50, scale: scale || 1 });
  }

  // ---------- waves ----------
  // Call the next wave while the current one is still on the field, once
  // every enemy of it has spawned. Pays the wave bonus now plus a rush bonus.
  Game.canCallEarly = () => !!G && !G.over && G.phase === 'wave' && !G.schedule.length && G.wave + 1 < G.waves.length;
  Game.earlyBonus = () => (G ? 15 + 4 * G.wave : 0);
  Game.startWave = function () {
    if (Game.canCallEarly()) {
      const rush = Game.earlyBonus();
      endWave(rush);
      G.autoTimer = 0;
    }
    if (!G || G.phase !== 'build' || G.over) return false;
    const w = G.waves[G.wave];
    if (!w) return false;
    G.phase = 'wave';
    G.waveMods = (w.modifiers || []).map((id) => Object.assign({ id }, (KD.WAVE_MODS && KD.WAVE_MODS[id]) || {}));
    G.schedule = [];
    for (const g of w.groups || []) {
      for (let i = 0; i < g.count; i++) {
        G.schedule.push({ at: G.frame + (g.delay || 0) + i * (g.spacing || 40), type: g.type, opts: { elite: g.elite, group: g } });
      }
    }
    G.schedule.sort((a, b) => a.at - b.at);
    stageHook('onWave', G.wave + 1, w);
    KD.emit('waveStart', { wave: G.wave + 1, total: G.waves.length, def: w });
    storyEvent('waveStart', { wave: G.wave + 1, total: G.waves.length, def: w });
    return true;
  };

  function endWave(rush) {
    rush = rush || 0;
    G.phase = 'build';
    G.waveMods = [];
    const w = G.wave;
    G.wave++;
    const bonus = Math.round((35 + 8 * w) * G.mods.waveBonusMult);
    const interest = Math.floor(G.coins * G.mods.interestRate);
    G.coins += bonus + interest + rush;
    floatText((rush ? 'Rush! +' : 'Wave clear +') + (bonus + interest + rush), KD.W / 2, 80, rush ? '#ffd166' : '#90f1ef', 1.4);
    KD.emit('waveEnd', { wave: w + 1, total: G.waves.length, bonus, interest, rush });
    if (G.wave >= G.waves.length) { endRun(true); return; }
    if (window.Progress && Progress.saveRunState) {
      try { Progress.saveRunState(Game.snapshot()); } catch (err) { console.error(err); }
    }
    if (KD.settings.autoStart) G.autoTimer = 180;
    // Boons (src/boons.js): a pick of one run upgrade out of three, a few times per run
    if (KD.Boons && KD.Boons.offer) { try { KD.Boons.offer(G); } catch (err) { console.error('[KD] Boons.offer failed', err); } }
  }

  function endRun(won) {
    if (G.over) return;
    G.over = true; G.won = won; G.phase = 'over';
    const summary = {
      arenaId: G.arenaId, difficultyId: G.difficultyId, mutatorIds: G.mutatorIds,
      wavesCleared: won ? G.waves.length : G.wave, totalWaves: G.waves.length,
      stocksLost: G.stocksLost, kos: G.kos, bossKOs: G.bossKOs, bestStreak: G.bestStreak, won, story: !!G.story,
      timeMs: Math.round(performance.now() - G.startTime),
      quick: !!G.quick, boons: (G.boons || []).slice(), run: !!G.run, runScore: G.runFight ? G.runFight.score : 0,
      stageId: G.story ? G.story.stageId || G.story.id || null : null,
    };
    G.summary = summary;
    if (window.Progress && Progress.clearRunState) { try { Progress.clearRunState(); } catch (e) { /* ignore */ } }
    KD.emit('runEnd', summary);
    storyEvent('runEnd', { won, arenaId: G.arenaId, stocksLeft: Math.max(0, G.stocks),
      stats: { kos: G.kos, pitKOs: G.pitKOs, shieldBreaks: G.shieldBreaks, stocksLost: G.stocksLost } });
    if (KD.UI) KD.UI.onRunEnd(G, summary);
  }
  Game.quit = function () { if (G && !G.over) { G.over = true; G.phase = 'over'; } };

  // ---------- save/restore mid-run ----------
  Game.snapshot = function () {
    return {
      v: 1, arenaId: G.arenaId, difficultyId: G.difficultyId, mutatorIds: G.mutatorIds, stageId: (G.story && G.story.stageId) || null,
      quick: !!G.quick, boons: (G.boons || []).slice(),
      run: G.run ? { node: G.run.nodeId, fight: G.runFight || null } : null,
      wave: G.wave, coins: G.coins, stocks: G.stocks, stocksLost: G.stocksLost, kos: G.kos, bossKOs: G.bossKOs,
      towers: G.towers.map((t) => ({ type: t.type, x: t.x, y: t.y, level: t.level, mult: t.mult, data: t.data, targeting: t.targeting, spent: t.spent })),
    };
  };
  function restore(s) {
    Object.assign(G, { wave: s.wave || 0, coins: s.coins, stocks: s.stocks, stocksLost: s.stocksLost || 0, kos: s.kos || 0, bossKOs: s.bossKOs || 0 });
    if (KD.Boons && KD.Boons.restore) { try { KD.Boons.restore(G, s.boons || []); } catch (err) { console.error(err); } }
    if (G.run && s.run && s.run.fight && G.runFight) Object.assign(G.runFight, s.run.fight, { rushActive: false });
    (s.towers || []).forEach((o) => {
      if (!KD.TOWERS[o.type]) return;
      const t = makeTower(o.type, o.x, o.y);
      Object.assign(t, { level: o.level || 1, mult: Object.assign(t.mult, o.mult || {}), data: o.data || {}, targeting: o.targeting || 'first', spent: o.spent || 0 });
    });
  }

  // ---------- the fixed step ----------
  Game.step = function () {
    if (!G || G.over) return;
    if (G.hitStop > 0) { G.hitStop--; return; }
    G.frame++;
    const A = G.arena;
    for (const m of A.movers) {
      const t = (Math.sin((G.frame / m.period) * Math.PI * 2) + 1) / 2;
      const nx = KD.lerp(m.from[0], m.to[0], t), ny = KD.lerp(m.from[1], m.to[1], t);
      m.dx = nx - m.rect[0]; m.dy = ny - m.rect[1];
      m.rect[0] = nx; m.rect[1] = ny;
    }
    if (A.tempPits.length) A.tempPits = A.tempPits.filter((p) => p.until > G.frame);
    if (G.phase === 'wave') {
      while (G.schedule.length && G.schedule[0].at <= G.frame) {
        const s = G.schedule.shift();
        spawnEnemy(s.type, s.opts);
      }
    } else if (G.phase === 'build' && G.autoTimer > 0 && --G.autoTimer === 0) Game.startWave();

    stageHook('update');
    if (KD.Elemental && KD.Elemental.update) {
      try { KD.Elemental.update(G.ctx); } catch (err) { console.error('[KD] Elemental.update failed', err); }
    }
    for (const t of G.towers) updateTower(t);
    for (const e of G.enemies) { updateEnemy(e); if (G.over) return; }
    for (const p of G.projectiles) updateProjectile(p);
    G.enemies = G.enemies.filter((e) => !e.dead);
    G.projectiles = G.projectiles.filter((p) => !p.dead);
    for (const p of G.particles) { p.x += p.vx; p.y += p.vy; p.vx *= p.drag || 0.94; p.vy *= p.drag || 0.94; p.life--; }
    G.particles = G.particles.filter((p) => p.life > 0);
    for (const s of G.texts) { s.y -= 0.6; s.life--; }
    G.texts = G.texts.filter((s) => s.life > 0);
    if (G.streakText && --G.streakText.life <= 0) G.streakText = null;
    // Lull: a wave is on but nothing is near a striker yet (enemies still walking up).
    if (G.frame % 6 === 0) G.lull = G.phase === 'wave' && isLull();
    if (G.shake > 0) G.shake *= 0.85;
    if (G.shake < 0.2) G.shake = 0;
    if (G.phase === 'wave' && !G.schedule.length && !G.enemies.length) endWave();
  };

  function isLull() {
    if (!G.towers.length || G.texts.length > 6) return false;
    if (!G.enemies.length) return G.schedule.length > 0 && G.schedule[0].at - G.frame > 30;
    for (const e of G.enemies) {
      if (e.airborne || e.falling || e.hitstun > 0 || (e.def && e.def.boss)) return false;
      for (const t of G.towers) if (dist(t.x, t.y, e.x, e.y) < Game.towerStat(t, 'range') + 50) return false;
    }
    return true;
  }
  Game.isLull = () => !!(G && G.lull);
  Game.isRunning = () => !!G && !G.over && !G.paused && !G.blocked && !G.bossKey;

  // ---------- game feel ----------
  // Hit-stop: the whole field holds for n steps (scaled down at 2x/3x so fast
  // play stays fast). Camera kick: an impulse the renderer springs back from.
  function hitStop(n) {
    if (!KD.settings.shake) return;
    const s = Math.max(1, Math.round(n / Math.max(1, G.speed || 1)));
    G.hitStop = Math.max(G.hitStop || 0, s);
  }
  function kickCamera(angle, amount) {
    if (!KD.settings.shake) return;
    const k = G.camKick || (G.camKick = { x: 0, y: 0 });
    k.x += Math.cos(angle) * amount; k.y += Math.sin(angle) * amount;
  }

  // ---------- sound (src/audio.js; off by default) ----------
  function sfx(name, o) {
    if (KD.Audio && KD.Audio.play) { try { KD.Audio.play(name, o); } catch (e) { /* no audio */ } }
  }
  KD.sound = () => {}; // old beep API, kept so stray callers don't break
})();

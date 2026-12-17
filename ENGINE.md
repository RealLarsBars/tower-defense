# Engine guide

How the core engine works and how feature files plug into it. Everything lives
on `window.KD`. Plain scripts, no build step: open `index.html` or serve the
folder.

## Files and load order

`index.html` loads these in order; files marked optional are skipped if missing.

1. `src/engine/core.js`: namespace, event bus, math, knockback formula, arenas, fallback content
2. `vendor/three.min.js`: Three.js r149 (MIT, see `vendor/THREE-LICENSE`)
3. Optional feature files: `src/progress.js`, `src/hub.js`, `src/towers.js`, `src/enemies.js`, `src/waves.js`, `src/story-data.js` (world data for run acts), `src/stages.js`, `src/stage-render.js`, `src/boons.js`, `src/run.js`, `src/run-ui.js`
4. `src/engine/game.js`: simulation; `src/engine/render.js`: cel-shaded 3D + 2D overlay; `src/engine/ui.js`: HUD, input, pause, boss key, main loop

## Units

- Sim is 2D: a 960x600 field in pixels. Time is in frames at a fixed 60 updates/sec.
- Rendering maps sim (x, y) to world (x-480, 0, y-300) / 10 with a tilted camera.

## Knockback pipeline (`ctx.hit(enemy, hit)`)

Every attack goes through it. `hit` fields: `damage, baseKb, kbGrowth, angle` (radians),
`tower, ranged, spike, stun, hitlag, noKb, ignoreArmor, ignoreWeight, ignoreShield,
shieldDamage, shieldMult, noStale, ko`.

1. Ground towers whiff on airborne enemies (unless `ranged` or `spike`).
2. `KD.EnemyAI.modifyHit(e, hit, ctx)` may change or block (return null) the hit.
3. Stale-move decay: each repeat of the same source in the enemy's last 5 hits is -8%.
4. Shields soak damage; at 0 the enemy is stunned (`shield.breakStun`, default 150). Keep the shield object with `regen: true` to have it come back.
5. Damage is added to `percent`. `ko: true` KOs instantly. `spike: true` slams an airborne
   enemy down (falls if over a pit or off stage) or buries a grounded one.
6. `knockback = ((((p/10 + p*d/20) * 200/(w+100) * 1.4) + 18) * g/100) + b`, then run mods, cap 260.
7. Super armor (`e.armor` or `e.flags.armor` = knockback threshold) blocks the launch.
8. Launch speed `kb * 0.12` px/frame, hitstun `floor(kb * 0.4)` frames, hitlag freeze on both sides.

Enemies in hitstun are airborne. When they land off the ground they fall (KO) unless
`flags.recover > 0` (they drift back, spending one). Leaving the blast bounds is an instant KO.

## Content contracts

- **Towers** `KD.TOWERS[id] = {name, cost, range, startup, active, cooldown, damage, baseKb, kbGrowth, hitType: 'single'|'aoe'|'projectile'|'none', ground, color, radius, desc, onPath}`.
  Hooks: `KD.TowerAI.update(t, ctx)`, `fire(t, target, ctx)` (return true if handled), `panel(t, ctx) -> {html, onClick}`, `onKO(e, ctx)`; `KD.towers.pickTarget(mode, list, t, ctx)`.
  Tower fields: `id, type, def, x, y, level, state, timer, target, targeting, data, mult {damage, kb, baseKb, range, startup, cooldown}, spent, aim`.
- **Enemies** `KD.ENEMIES[id] = {name, weight, speed, radius, coins, color, shape, traits, boss, stocks, scale}`.
  Hooks: `KD.EnemyAI.create(type, ctx, opts)`, `update(e, ctx)`, `modifyHit(e, hit, ctx)`, `onKO(e, ctx)` (true = respawn), `onLeak(e, ctx)` (stocks lost).
  Engine fields: `uid, x, y, vx, vy, pathDist, percent, weight, speed, radius, hitstun, airborne, freeze, stun, shield, stocks, flags, kd {slowMult, weightMult, kbTakenMult, dmgTakenMult, noRecover, launchBoost}, falling, dead, invuln`.
- **Waves** `KD.WAVES.forArena[arenaId]` or `KD.WAVES.campaign` = `[{id, name, modifiers, groups: [{type, count, spacing, delay, elite}]}]`; `KD.WAVE_MODS[id]` (name shown in HUD; active ones on `ctx.waveMods`; the engine reads `towerSlow` (tower timing multiplier) and `fog` (range x0.8, or a number)). Boss and mini-boss groups (`def.boss` / `def.mini`) ignore `countMult`.
- **Menus** `menus.css` is the comic skin for every menu (hub tabs, run summary, pause, dialogue, side panel). `src/perk-tree.js` draws the Perks tab as a skill tree (`Progress.renderPerkTree`) and holds the SVG icons for perks, towers and badges (`Progress.perkIcon(id)`).
- **Progress** `Progress.getRunConfig(arenaId, difficultyId, mutatorIds)`, `recordRun` (summary includes `story` and `stageId` for campaign stages), `showRunSummary`, `openHub`, `saveRunState / loadRunState / clearRunState`.
- **3D looks** `KD.buildTowerMesh(THREE, t, R)`, `KD.buildEnemyMesh(THREE, e, R)`, `KD.animateTower(obj, t, frame, R)`, `KD.animateEnemy(obj, e, frame, R)`. Use `R.toonMesh(geometry, color)` for cel shading with an ink outline.

- **Stage** (`src/stages.js`, see `docs/STAGES.md`) `KD.Stage.arenaFor(arenaId, story) -> arenaId` (story stages pick their world arena by `story.theme`),
  `setup(ctx, story)` at run start, `update(ctx)` every step before towers, `modifyHit(ctx, e, hit)` after `EnemyAI.modifyHit` (return the hit, or null to block),
  `onHit(ctx, e, hit, result)` after every `ctx.hit`, `onWave(ctx, n)` at wave start, `sideHtml(G)` for the side panel.
  Rendering: `KD.StageRender.build(THREE, G, R, arenaGroup)`, `animate(G, R, camera)`, `camera(G, camera)`, `overlay(g, G, project)`, `fx(name, add, burst, o)` for unknown fx names.
  Arena fields stages may set: `holes [{rect, open}]` (dynamic floor), `airFriction` (launched enemies), `hitstunMult`, `tilt`, `wind`, `blast`.

## ctx (world API passed to hooks)

`bossPhase(phase, enemy)` (fires the story bossPhase event), `ko(e, why)`, `fall(e, why)` (start a fall now), `frame, mods, waveMods, arena, towers, enemies, pathLength, coins, stocks, cfg, rng(), pointAt(d), pathDirAt(d), distToPath(x,y), onGround(x,y), overVoid(x,y), nearestEdgeAngle(x,y), spawn(type, opts), enemiesNear(x,y,r), stunTower(t, frames), hit(e, h), push(e, dx, dy), projectile({x,y,vx,vy,radius,life,pierce,onHit}), spend(n), gain(n), fx(name,x,y,opts), text(str,x,y,color), shake(n)`.
`ctx.arena` also has `pathDirAt(enemy|dist)`, `isPit(x,y)`, `addPit(x,y,r,frames)` (drawn as a dark hole while open), `blast {x,y,w,h}`, `plats`, `pits`, `movers`, `holes`.

## Roguelike runs (`src/run.js`, `src/run-ui.js`, `runs.css`)

Runs are the whole game. The game opens on the run page (`KD.UI.openRuns`); free play and the hub are still reachable from it.

- **Run model** (`KD.Run`, Node-loadable, test: `node tests/run.test.js`): three acts (worlds 1-3, 4-6, 7-8), each a route map of 6 rows plus a Warden. Nodes: Skirmish, Brute (elite, one burning Brute per act from act 2), Peddler, Curio, Hearth, Vault, Warden. Fights are planned when the map is built so the route shows enemy intent. Save keys `kd_run_v1` (run) and `kd_runmeta_v1` (lore, feats, seals, Almanac).
- **Health**: about 30 HP per run (`run.hp`, `run.maxHp`); a fight starts with `cfg.stocks = run.hp`. Leaks cost 1 (most), 2 (weight 140+), 4 (elites) or 8 (Wardens), plus 1 at Peril 6+ (`Run.leakDamage`, `Run.modifyLeak`).
- **Deck**: strikers and one-shot tactics are cards. `Game.start(..., {run: Run.fightOpts(run)})` restricts the roster; `Run.setupFight(G)` deals a hand (5, or 6 with Deep Pockets) at fight start and after every `waveEnd`; unplayed cards are discarded. Placing a striker plays its card (`Run.selectCard`, `Run.playCard`, `G.placingCard`); selling returns it to the discard. Upgrades (`p` 0-2: launch x1.12 and cost x0.92 per level), infusions (element) and burns change the deck between fights.
- **Striker jobs** (`Run.JOBS`, `combo` in run.js): setters (Jabber, Spinner, Zapper, Gale, Trapper, Grabber, Tether) mark a foe; a different striker hitting a marked foe lands a Combo (+45% launch). Spikers get +40% on airborne foes; Gales +35% on foes past 90%. This keeps mixed fields stronger than a pile of Sluggers.
- **Trapdoors**: `arena.addPit(x, y, r, frames, trap)` with `trap` true drops ordinary walkers that step in (elites and bosses step over). Used by the Sinkhole tactic and the Trapdoor Key charm.
- **Charms**: up to 5, hooks `setup, hit, after, ko, rush, reaction, wave` fire left to right (`Run.modifyHit` runs before `Stage.modifyHit`). Blessings are boons re-applied every fight; the mid-fight boon offer is off in runs.
- **Peril 0-8** stacks rules (heavier foes, crowned Brutes, less health, pricier peddler, less gold, harder leaks, angrier Wardens, weaker rests). Winning seals the kit at that Peril.
- **Snapshots**: `Progress.saveRunState` carries `run: {node, fight}`, so a fight resumes mid-wave after Save and leave.

## Events

`KD.on(name, fn)`: `runStart, waveStart, waveEnd, bossSpawn, enemyKO, leak, towerPlaced, towerSold, runEnd`.

## Run flow

- Wave clear pays `35 + 8 * wave` (times `mods.waveBonusMult`).
- **Rush**: once every enemy of the current wave has spawned, N (or the wave button) sends the next wave now. It pays that wave's clear bonus plus `15 + 4 * wave`. `Game.canCallEarly()`, `Game.earlyBonus()`. `waveEnd` carries `rush`.
- **Rally**: the first stock lost in a wave pays `30 + 8 * wave` coins, so one leak doesn't snowball.
- **KO streaks**: KOs within 50 frames of each other chain into DOUBLE / TRIPLE / QUAD / MEGA KO with a bonus of `min(10, 2 * n)` coins per KO (`G.streak`, `G.streakText`, `summary.bestStreak`).
- **Team KO**: an enemy hit by 3+ different kinds of striker pays 50% more coins when KO'd (`e.hitBy`).
- **Skip quiet stretches** (setting `skipLulls`, on by default): while a wave is on but no enemy is near a striker, the loop runs at 3x and shows ">> fast-forward" (`G.lull`, `Game.isLull()`).
- **Encore**: story stages without a boss end on a wave with a crowned elite.
- **Boons** (`src/boons.js`, `KD.Boons`): about once per three waves (at most five per run, never after the last wave; `KD.Boons.schedule(n)`), the wave clear opens a pick of one card out of three. Cards are upgrades (teal), coin (gold) or Pacts (red: strong with a price). The sim is blocked (`G.blocked`) while `G.boonOffer` is up; 1-3 or a click picks; `KD.Boons.choose(id)`. Picks live on `G.boons`, ride in snapshots and are re-applied by `KD.Boons.restore`.
- **Quick Break**: free play with `opts.quick` plays 6 waves sampled from the 20-wave list (1, 3, 5 boss, 7, 9, 10 boss) with +120 start coins (`Game.QUICK`). Quick runs earn no stars; `Progress` keeps their wins and best time under `save.quick`.
- **Stall guards**: an enemy stunned for 180 unbroken frames breaks free and ignores stuns for 90; one blown around on the ground by pushes (Gale) for 300 frames digs in and ignores pushes for 150. Pushes into a pit still KO.
- **Game feel**: launches over 60 knockback kick the camera in the launch direction (spring back with overshoot, render.js); over 150 they add 2-4 steps of global hit-stop (`G.hitStop`), boss KOs 26. Both follow the Screen shake setting.
- **Sound** (`src/audio.js`, `KD.Audio`): synthesized Web Audio effects, off by default. Speaker button in the side panel or M toggles it. `KD.Audio.hush(true)` cuts everything at once; the boss key, pause and a hidden tab call it.
- **Launch preview** (render.js): while placing or with a striker selected, arrows on the path in range show its launch direction. Green means the edge is within 130 px (a KO lane), yellow within 260 px.

## Controls

Space or P pause, B boss key, M sound on/off, N next wave (or rush it once the current wave has fully spawned), F speed (1x/2x/3x), 1-9 pick a striker, Esc cancel, X sell,
right-click cancels. The game pauses itself when the tab is hidden or loses focus.

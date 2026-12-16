# Towers, upgrades, targeting and synergies

All of this lives in `src/towers.js` as data plus small pure helpers, and the
engine hooks (`KD.TOWERS`, `KD.TowerAI`, `KD.buildTowerMesh`, `KD.animateTower`)
that the core engine loads. Each tower has its own cel-shaded toy-robot model
(Slugger's hammer, Spinner's rotor, Gale's fan and wind cone, Coach's aura ring,
Trapper's traps on the path) with colored gems on the base for upgrade tiers. Run `node tests/towers.test.js` to check it.

## How upgrades work

- Every tower has **two paths with three tiers**. You can take one path to
  tier 3 and the other only to tier 1, so each tower you place is a build
  decision (`PATH_RULE` in the code).
- Selling refunds 70% of everything spent on the tower.
- Tower panel (`KD.TowerAI.panel`) shows both paths, the targeting mode,
  Grabber's throw direction, Gale's aim, active synergies and sell value.

## Targeting modes

First, Last, High %, Low %, Heaviest, Near edge, Closest, Shields, Boss. Each
tower offers the modes that make sense for it (a Slugger defaults to High %,
a Jabber to First). The engine's names `percent` and `close` also work.

## Roster

10 towers: the 6 from the plan plus Gale, Trapper, Tether and Coach. The
chapter numbers are a fallback; the story campaign's `unlocks` lists win
(currently Gale 4-1, Trapper 5-1, Tether 6-1, Coach 7-1).

### Jabber (`jabber`) · $50 · chapter 1

Fast jabs that pile on damage % and keep enemies in hitstun. Targeting: First, Last, Low %, High %, Closest.

- **Flurry**: Quick Hands ($50): Endlag -3 frames. → Five-Piece ($90): 5 hits per combo instead of 3. → Hundred Fists ($220): Keeps jabbing while the target is in range; the last hit launches with big knockback.
- **Pressure**: Heavy Knuckles ($60): +1 damage per hit. → Rattle ($100): Hits apply Rattled: +5% knockback taken per stack, up to 5 stacks. → Shatter Point ($200): At 5 Rattled stacks, the next hit from any tower deals double knockback and clears the stacks.

### Slugger (`slugger`) · $100 · chapter 1

Slow charged smash. Useless at 0%, devastating at 100%. Targeting: First, High %, Heaviest, Near edge, Boss.

- **Sweet Spot**: Grip Tape ($70): Startup -6 frames. → Sweet Spot ($130): Targets at the tip of range take 1.6x knockback. → Home Run ($280): Sweet-spot hits on enemies over 120% are an instant KO (bosses take 2.5x knockback instead).
- **Earthshaker**: Wind-Up ($60): +5 damage. → Shockwave ($140): Hits every enemy within 60 px of the target at half knockback. → Earthquake ($260): Splash grows to 110 px at full power and stuns for 45 frames.

### Spinner (`spinner`) · $90 · chapter 1

Spins a hitbox around itself and shoves everything nearby. Targeting: Closest.

- **Cyclone**: Wide Arms ($50): Radius +15 px. → Vortex ($110): Early hits pull enemies inward so the last hit catches everyone. → Tornado ($240): Spins without endlag while enemies are near; final spin launches toward the edge.
- **Turnstile**: Backhand ($60): Launch backwards along the path. → Dizzy ($100): Enemies hit get 50% slow for 90 frames. → Revolving Door ($230): Each enemy can be pushed back up to 3 times per wave, and pushed enemies are stunned for 60 frames.

### Spiker (`spiker`) · $100 · chapter 2

Spikes enemies downward. Instant KO over a pit. It can hit airborne enemies (hoppers, hovering bosses) even though it is a ground tower; a grounded target gets a short bounce away from it. Targeting: First, High %, Heaviest, Closest.

- **Meteor**: Long Reach ($60): Range +25 px, so it covers more pit edge. → Crack ($120): Spiked enemies off a pit at 80%+ crack the floor: KO anyway. → Crater ($270): Every 6th spike opens a temporary pit on the path for 5 seconds.
- **Pile Driver**: Hammer Head ($60): +4 damage. → Bury ($110): Hits on ground bury the enemy for 70 frames (they cannot move). → Deep Bury ($240): Buried enemies take double damage % from every tower.

### Grabber (`grabber`) · $120 · chapter 2

Grabs an enemy and throws it where you choose. Targeting: First, High %, Low %, Heaviest, Shields.

- **Thrower**: Strong Grip ($60): Grabs ignore shields. → Heave ($120): Throw knockback x1.4. → Giant Swing ($260): Swings the enemy first, hitting everyone nearby for 5% and knockback.
- **Pummel**: Pummel ($50): Pummels 3 times for 3% each before throwing. → Iron Grip ($100): Pummels 6 times; held enemies cannot be targeted by other enemy auras. → Chain Grab ($220): Under 60%, throws land back in reach and it regrabs instantly (up to 3 times).

### Zapper (`zapper`) · $80 · chapter 3

Ranged pellets. No knockback, but freezes and chips shields. Targeting: First, Last, Low %, Shields, Closest, Boss.

- **Overload**: Capacitor ($50): Shield damage x2. → Breaker ($110): Broken shields stun the enemy 2x as long. → Short Circuit ($230): Breaking a shield fires a blast that deals 10% to everything within 80 px.
- **Static**: Cold Snap ($50): Freeze +8 frames. → Range Coil ($90): Range +60 px. → Chain Lightning ($240): Each pellet jumps to 3 more enemies within 90 px.

### Gale (`gale`) · $95 · chapter 3

A fan that blows a cone of wind. Higher % enemies blow farther. Targeting: First, Near edge, High %.

- **Tailwind**: Auto-Aim ($50): Cone turns to face its target. → Updraft ($110): Enemies launched through the cone fly 35% farther. → Jet Stream ($250): Range x1.6 and launch boost becomes 70%.
- **Headwind**: Gust ($50): Wind force x1.5. → Doldrums ($100): Enemies in the cone cannot recover back to the stage (counters Floaters). → Gale Wall ($220): Cone widens to 80 degrees and enemies inside move 40% slower.

### Trapper (`trapper`) · $85 · chapter 3

Drops traps on the path in its range. Traps work while it reloads. Targeting: First, Closest.

- **Pinball**: Spring Loaded ($50): Bumpers launch toward the edge. → Extra Ball ($100): Up to 5 traps and each trap triggers twice. → Multiball ($230): Bumped enemies that hit another trap get launched again at 1.5x.
- **Snare**: Snare ($50): Traps hold the enemy for 60 frames instead of bumping. → Tar ($100): Leaves a tar patch that slows by 40% for 4 seconds. → Bear Trap ($210): Snared enemies take +30% knockback and their armor is broken.

### Tether (`tether`) · $115 · chapter 4

Fires a chain hook that drags an enemy back toward it. Targeting: First, Heaviest, High %, Boss. Past 200% the hook flings the enemy toward the nearest edge instead of pulling, so a wave never stalls on it.

- **Reel**: Long Chain ($60): Range +50 px, pull +30 px. → Reel In ($110): Pulled enemies are stunned for 40 frames on arrival. → Double Hook ($240): Hooks 2 enemies at once and slams them together for 12% each.
- **Ballast**: Lighten ($60): Hooked enemies are 20% lighter for 5 seconds. → Hollow ($120): Lighten becomes 35% and lasts 8 seconds. → Featherweight ($250): Lighten becomes 60% and also works on bosses and armored enemies.

### Coach (`coach`) · $130 · chapter 4

Never attacks. Buffs every tower in its aura. Targeting: none (aura).

- **Hype**: Pep Talk ($70): Towers in aura: startup and endlag -15%. → Crowd Roar ($130): Each KO in the aura gives towers inside +20% speed for 3 seconds (stacks to 3). → Frenzy ($280): Aura radius +50 px and towers inside cost 25% less to upgrade.
- **Tactics**: Fresh Moves ($70): Towers in aura ignore stale-move decay. → Scouting ($110): Towers in aura deal +50% knockback to armored enemies and see Bouncers mid-jump. → Playbook ($260): Combo counter: each hit from a different tower within 40 frames adds +12% knockback (max +60%).

## High-% overflow

Past 200%, every launching hit gets at least 45 knockback growth (+0.15 per % above 200), so weak builders like Jabber still finish off enemies that sit at very high % instead of stalling the wave.

## Synergies

Placed near each other, these pairs unlock bonuses. The panel lists active ones.

| Synergy | Towers | Bonus |
| --- | --- | --- |
| Setup & Finish | Slugger + any builder (Jabber, Zapper, Trapper) | Slugger +25% knockback on enemies in hitstun |
| Ground & Pound | Spiker + Trapper | Spiker x1.5 knockback on snared or bumped enemies |
| Storm Front | Gale + Zapper | Frozen enemies are blown twice as far |
| Tilt-a-Whirl | Grabber + Spinner | Thrown enemies hitting the Spinner get relaunched toward the edge |
| Reel & Smash | Tether + Slugger | Pulled enemies always take the sweet spot |
| Shock & Awe | Zapper + any finisher (Slugger, Spiker) | Finishers +20% damage right after a shield breaks |
| Locker Room | Coach with 3+ tower types in its aura | Every tower inside +10% damage |

## Engine integration

The engine on `main` supports everything these towers use: `enemy.kd`
multipliers (slow, weight, launch boost, no recovery), hit fields
(`shieldDamage`, `ignoreShield`, `noKb`, `noStale`, `ko`), `ctx.push`,
`ctx.nearestEdgeAngle`, `arena.pathDirAt/isPit/addPit`, `KD.TowerAI.onKO`, and
`KD.towers.pickTarget(mode, list, tower, ctx)`. See `ENGINE.md`.

Upgrades rewrite the tower's own `t.def` copy in place, so the engine's
`Game.towerStat` (and run mods from `t.mult`) still apply on top. Saved state
in `t.data` is just `levels`, `aim` and `throwDir`; runtime state (traps,
buffs, effective stats) is non-enumerable and rebuilt after a load.

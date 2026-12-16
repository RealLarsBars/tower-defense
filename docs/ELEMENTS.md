# Elements

Five elements run through both sides of the fight: **Fire, Ice, Shock, Dark, Poison**.
Code: `src/elemental.js` (rules, `KD.Elemental`), `src/elemental-render.js` (looks,
`KD.ElementalRender`). Tests: `node tests/elemental.test.js`. The bestiary page shows
the wheel, every reaction and every enemy's element.

## The wheel

Fire > Ice > Shock > Dark > Poison > Fire ("beats").

| Hit vs enemy | Damage | Status |
|---|---|---|
| Beats it | x1.5, slightly more knockback | one extra stack, "WEAK!" |
| Same element | x0.5 | immune, "RESIST" |
| It beats you | x0.75 | normal |

## Statuses (on enemies)

| Element | Status | Effect |
|---|---|---|
| Fire | Burn (3 stacks) | % over time |
| Ice | Chill (3 stacks) | slowed; at 3 stacks Frozen (stunned) and Brittle: the next hit launches 40% harder |
| Shock | Charge (3 stacks) | shields take +50% per stack; at 3 it discharges (stun, +6%, arcs to 2 neighbours) |
| Dark | Hex | recoveries stripped (bosses lose one per hex, max every 5 s); a hexed KO bursts +15% onto neighbours |
| Poison | Toxin (5 stacks) | +5% knockback per stack, slow % tick, blocks all healing |

## Reactions

Two different elements on one enemy react and are consumed. **An enemy's own element counts**,
so an Ice tower hitting a Fire enemy sets off Shatter (an enemy's innate reaction recharges in
3.5 s, 5 s for bosses). Any enemy can react at most once every 0.75 s.

| Pair | Reaction | Effect |
|---|---|---|
| Fire + Ice | Shatter | big launch toward the nearest edge, ignores armor |
| Fire + Shock | Overload | explosion that blasts everything nearby away |
| Fire + Dark | Soulfire | max Burn ticking 3x; spreads on KO |
| Fire + Poison | Combust | +14% and a shove to everything nearby |
| Ice + Shock | Superconduct | shield shattered, armor gone 5 s, +30% knockback |
| Ice + Dark | Grave Frost | frozen 2 s and dragged toward the edge, hexed |
| Ice + Poison | Frostbite | +12% and 40% lighter for 5 s |
| Shock + Dark | Rift | a hole opens under the target; walkers fall in (bosses take a big hit instead) |
| Shock + Poison | Acid Arc | Toxin and Charge jump to 4 neighbours |
| Dark + Poison | Blight | +10%; if KO'd within 10 s it plagues everything near it |

## Towers: Attune

Every tower panel has an Attune box. 50 coins picks an element (switching costs 50 and
restarts at tier I), then Infuse II (90) and III (150). Stored on `t.data.elem = {el, tier}`
(saved with the run). `KD.Elemental.towerElement(t)` also covers a Coach's loan.

| | Tier I | Tier II | Tier III |
|---|---|---|---|
| Fire | Burn 1 | Burn 2, +10% damage | Wildfire: fire patches |
| Ice | Chill 1 | Chill 2, longer freeze | Glacier: ice slicks (+25% knockback on them) |
| Shock | Charge 1 | Charge 2 | Tesla: every hit arcs to 2 more enemies |
| Dark | Hex | longer Hex, +10% knockback | Reaper: hexed KOs pay +3 and open a Rift |
| Poison | Toxin 1 | Toxin 2 | Miasma: every 4th hit drops a drifting poison cloud |

Special towers: an attuned **Coach** lends its element (tier I) to unattuned towers in its aura;
an attuned **Gale** blows its element onto everything in its cone every 2/3 s and pushes poison clouds.

## Enemies: elements and attacks

Every enemy has `def.element` (boss phases can set `element` per phase: Tidecaller Ice then
Shock, Marrow Vane Fire, Shock, Dark). The Hollow Tactician takes on whichever element hits her
most. Each element has an attack on towers (`def.elemAttack: false` turns it off):

| Element | Attack | Tower debuff |
|---|---|---|
| Fire | drops embers on the path | Scorched: windup/recovery 35% slower |
| Ice | frost aura | Chilled: 50% slower |
| Shock | zaps the nearest tower | stunned 0.5 s |
| Dark | hex bolt | Hexed: 35% less knockback |
| Poison | spore cloud on KO (bosses: every 5 s) | Weakened: 25% less damage |

A tower attuned to the same element is immune to that debuff.

## Ground fields and the stage

Fields: fire patches, ice slicks, poison clouds and rifts (from towers) hit enemies;
embers and spore clouds (from enemies) hit towers. Fire touching a poison cloud explodes
(Combust), fire touching ice turns to steam. Clouds drift with stage wind and Gale towers.

Stage hazards join in: Glasshouse spore puffs go up in a Spore Flash when anything burning
touches them; enemies wet from Tidewheel tide pools flash-freeze when chilled; Stormspire
lightning (and rods) Charge whatever they hit. Every world has a ley line (shown bottom-left):
that element's statuses last 50% longer. Plaza Fire, Sieve Poison, Tidewheel Ice, Glasshouse
Poison, Stormspire Shock, Frostline Ice, Underdraft Dark, Anchor Dark.

## Waves

Elemental tides (`KD.WAVE_MODS`: `ember_tide`, `frost_tide`, `thunderhead`, `eclipse`, `miasma`,
field `infuse`) turn every non-boss enemy in a wave into that element. From world 2 on, one wave
per story stage rides the world's tide; the quick-play campaign has five tide waves.

## Engine hooks

`src/engine/game.js` calls `KD.Elemental.modifyHit(e, hit, ctx)` after the Stage hook,
`KD.Elemental.onHit(e, hit, result, ctx)` after every hit, and `KD.Elemental.update(ctx)` each
step. `src/engine/render.js` exposes `R.scene()` and calls `KD.ElementalRender.sync(...)` after
syncing enemies and `KD.ElementalRender.overlay(g, G, project)` in the 2D overlay. Hits can carry
`element` (a string, or `null` for none) to override the tower's element.

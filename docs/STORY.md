# Knockout Defense: story campaign

An original story. No characters, names, places or music from any existing game.

## Setting

**The Ringworks** is a chain of floating arenas hung by tethers over the
**Underdraft**, an endless fall beneath the world. The Ringworks League was a
sport: Keepers set up striker-bots that knock contestants off the stage. Ten
years ago, in the final, champion **Marrow Vane** went over the edge with their
whole platform. The league shut down that night.

Tonight it reopens, and the **Driftborn** start climbing up from the Underdraft.

## Cast

| Character | Role |
| --- | --- |
| **You** | Rookie Keeper, Tilly's new pupil |
| **Tilly Brask** | Retired champion and your coach. Threw the last hit in the final, and carries that. |
| **Pip** | A chatty Jabber unit fresh out of ten years in a box. Turns out it was Vane's. |
| **Wren Oduya** | Ringworks engineer. Hands you new towers and keeps the arenas in the air. |
| **Dace Corvo** | Rival Keeper. His mother Ines fell in the same final. Can become an ally or stay a rival. |
| **Ines Corvo** | The league's best tactician, lost in the fall. Boss of world 7, then an ally. |
| **Commissioner Hale** | Ran the league, signed off failing tethers for ticket sales, and covered it up. |
| **Marrow Vane** | The champion who fell. Has secretly held the cracked anchor together for ten years. |
| **Elio Moss** | The Tidecaller, a fallen Keeper serving Vane. Boss of world 3. |

## Worlds

Eight worlds of three stages each (24 stages), plus an endless epilogue.
Engine arenas are reused with a theme palette (`StoryData.themes`) and modifiers.

| # | World (arena, theme) | Stages | New towers | Boss | Story beat |
| --- | --- | --- | --- | --- | --- |
| 1 | Breakwater Plaza (`flat`, plaza) | Opening Night, Heavy Weather, Grumble | Jabber, Slugger, Spinner | Grumble (shield + armor) | League reopens, Driftborn attack, a Keeper badge on the boss |
| 2 | The Sieve (`pits`, sieve) | Mind the Gaps, Rival Night, What the Sieve Holds | Spiker, Grabber | The Sifter (hovers over pits) | Meet Dace; Vane's voice from below |
| 3 | Tidewheel (`moving`, tidewheel) | Clockwork Crowd, Iron Tide, Tidecaller | Zapper | Tidecaller Moss (reverses platform) | Tilly's confession; fallen Keepers are alive |
| 4 | Glasshouse Gardens (`flat`, glasshouse) | Overgrowth, Shattered Panes, The Gardener | Gale | The Gardener (heals nearby enemies) | Ines's logbook: tethers flagged failing, signed off by Hale |
| 5 | Stormspire (`moving`, stormspire) | Lightning Rods, Shifting Winds, The Auditor | Trapper | The Auditor (adapts to repeated towers) | League records prove the cover-up; broadcast it or not |
| 6 | Frostline Docks (`pits`, frostline) | Thin Ice, Pip's Memory, Rimeback | Tether | Rimeback (freezes towers) | Pip's memory: Vane tried to save Ines and Moss |
| 7 | The Underdraft (`flat`/`pits`, underdraft) | Below the Blast Line, Drowned Stands, The Hollow Tactician | Coach | Hollow Ines (counters your towers) | Free Dace's mother |
| 8 | The Anchor (`flat`/`moving`, anchor) | Every Keeper, The Anchor Line, The Champion Who Fell | | Marrow Vane (3 phases) | Vane has been holding the world up; final match |

Stage modifiers: wind_right, budget_tight, fast_platform, vines, falling_glass,
lightning, wind_shifting, stale_harsh, ice, jabber_only_start, low_gravity, fog,
mixed_waves, anchor_sway. Each stage has a 3-star rating: win, keep 2+ stocks,
and hit a bonus objective (from `runEnd` stats).

## Choices

Nine dialogue choices set flags that change later lines, add perks in 8-1, and pick the ending:

- 1-3: how to break a shield (`tilly_old_moves`: bigger Slugger sweet spot)
- 2-2: respect or question Dace; then ally (`dace_ally`: Slugger crits) or rival
- 3-1: press Tilly for the truth or let it go
- 3-1: rig the reverse gear (`wren_trusted`: cheaper upgrades) or fix it
- 3-2: overclock Pip (`pip_overclock`: faster Jabbers) or keep him safe
- 4-2: tell Dace about his mother's logbook now or later
- 5-3: broadcast the cover-up (`truth_public`: +25% KO coins, Hale's downfall) or keep it quiet
- 8-3: fight for mercy or for the title (two endings)

## Files

- `src/story-data.js`: all characters, chapters, stages and dialogue (`KD.StoryData`).
- `src/story.js`: `KD.Story`, the dialogue overlay, campaign menu, save and engine hook.
- `story-preview.html`: stand-in engine to read through every scene without the game.

## Engine hook

The engine calls `KD.Story.onEvent(name, data, done)` and stays paused until
`done()`: `runStart`, `waveStart {wave}`, `bossSpawn`, `bossPhase {phase}`
(optional), `runEnd {won, stocksLeft, stats}`. With no stage selected, every
event returns right away, so free play has no story.

To start a campaign stage: `KD.Story.openCampaign(cfg => startRun(cfg))`. `cfg`
gives `arenaId`, `theme` and `themeColors`, `waves`, `enemies`, `modifiers`, `boss`, `bossData`, `perks`
and `unlockedTowers`. The dialogue overlay swallows keys while open, except `B`
(boss key).

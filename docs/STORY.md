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
| **Pip** | A chatty Jabber unit fresh out of ten years in a box. Comic relief. |
| **Wren Oduya** | Ringworks engineer. Hands you new towers and keeps the arenas in the air. |
| **Dace Corvo** | Rival Keeper. His mother Ines fell in the same final. Can become an ally or stay a rival. |
| **Marrow Vane** | The champion who fell. Has spent ten years in the Underdraft gathering every fallen Keeper. |
| **Elio Moss** | The Tidecaller, a fallen Keeper serving Vane. Boss of chapter 3. |

## Chapters

| # | Arena (engine id) | Stages | New towers | Boss |
| --- | --- | --- | --- | --- |
| 1 | Breakwater Plaza (`flat`) | Opening Night, Heavy Weather, Grumble | Jabber, Slugger, Spinner | Grumble (shield + armor) |
| 2 | The Sieve (`pits`) | Mind the Gaps, Rival Night, What the Sieve Holds | Spiker, Grabber | The Sifter (hovers over pits, spawns Floaters) |
| 3 | Tidewheel (`moving`) | Clockwork Crowd, Iron Tide, Tidecaller | Zapper, Gale, Trapper | Tidecaller Moss (reverses the platform) |
| 4 | The Underdraft (`flat`, dark theme, low gravity) | Below the Blast Line, Every Keeper, The Champion Who Fell | Tether, Coach | Marrow Vane (3 phases) |
| Epilogue | Breakwater Plaza | Exhibition: Endless | | |

Each stage has its own modifier (crosswind, half coins, double-speed platform,
low gravity, mixed waves) so runs feel different, and a 3-star rating: win,
keep 2+ stocks, and hit a bonus objective.

## Choices

Seven dialogue choices set flags that change later lines and give perks in 4-2:

- 1-3: how to break a shield (`tilly_old_moves`: bigger Slugger sweet spot)
- 2-2: respect or question Dace; then ally (`dace_ally`: Slugger crits) or rival
- 3-1: press Tilly for the truth or let it go (changes her final lines)
- 3-1: rig the reverse gear (`wren_trusted`: cheaper upgrades, helps vs. the Tidecaller) or fix it
- 3-2: overclock Pip (`pip_overclock`: faster Jabbers) or keep him safe
- 4-3: fight for mercy or for the title (two endings)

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
gives `arenaId`, `waves`, `enemies`, `modifiers`, `boss`, `bossData`, `perks`
and `unlockedTowers`. The dialogue overlay swallows keys while open, except `B`
(boss key).

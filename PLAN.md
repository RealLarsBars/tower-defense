# Knockout Defense: game plan

A browser tower defense game built around platform-fighter mechanics. Enemies
don't have health bars. They have a **damage %** that climbs with every hit, and
the higher it goes, the farther your towers launch them. Knock them off the edge
of the arena before they reach your base.

## Where the decomp fits in (and where it doesn't)

The [doldecomp/melee](https://github.com/doldecomp/melee) project is a
decompilation of game code. It contains no art, audio, models or stages, and
the characters, names, music and look all belong to Nintendo. So this game does
**not** recreate Melee: no characters, stage names, logos, sounds or visual
style. We only use the decomp as a study reference for *how* a platform fighter
works mechanically, then build original towers, enemies and art on top.

Ideas taken as concepts (all re-implemented from scratch with our own numbers):

| Concept from the decomp | What it becomes here |
| --- | --- |
| Knockback formula (`ftColl_80079AB0` in `src/melee/ft/ftcoll.c`): knockback grows with the victim's damage %, the hit's damage and knockback growth, and shrinks with the victim's weight, plus a fixed base knockback | Every tower hit computes launch distance the same way. Heavy enemies are hard to launch, light ones fly. |
| Hitstun proportional to knockback | Launched enemies are stunned (can't move) for a time based on how hard they were hit, which sets up combos between towers. |
| Hitlag / freeze frames on hit | A short freeze on big hits so they feel punchy (also helps readability). |
| Frame data: startup, active and end lag frames per move | Towers have a wind-up, an active hitbox window and a cooldown instead of a single "fire rate". |
| Shields that shrink when hit and break | Shielded enemies block hits until their shield breaks, then are stunned. |
| Knockback cap and stale-move decay | Repeated hits from the same tower on one enemy lose power, so mixing tower types matters. |

## Tech stack

- Plain **HTML + JavaScript + Canvas 2D**, one `index.html`, no build step, no
  framework, no install. Open the file or a GitHub Pages link in any tab.
- Fixed-timestep game loop at 60 updates/sec (frames are the unit for all move
  data, like a fighting game).
- Art is simple shapes and colors drawn in code, so there are no asset files
  and nothing borrowed.
- Sound is optional, off by default, generated with WebAudio blips.
- Save progress in `localStorage`.

### Built for playing at work

- **Space** or **P** pauses; the game also auto-pauses when the tab loses focus
  (`visibilitychange`).
- **Boss key (B)**: instantly pauses and swaps the screen to a plain, neutral
  page.
- Mute by default, no network calls once loaded.
- Runs that last 10 to 15 minutes, with a save after every wave.
- Small window friendly: canvas scales to fit.

## Core loop

1. Before a wave, spend coins to place or upgrade towers around an arena.
2. Enemies walk a path across a floating platform toward your base.
3. Towers hit them; each hit adds damage % and launches them along the hit
   angle. An enemy that crosses the **blast line** around the arena is KO'd and
   pays out coins.
4. An enemy that reaches the base costs you a **stock**. Lose all 4 stocks and
   the run ends.
5. Between waves pick 1 of 3 upgrades (roguelite style), then repeat.

## Knockback math (our version)

```
knockback = ((((p / 10) + (p * d / 20)) * (200 / (w + 100)) * 1.4 + 18) * g / 100) + b
hitstun_frames = floor(knockback * 0.4)
```

`p` = enemy damage % after the hit, `d` = hit damage, `w` = enemy weight,
`g` = knockback growth, `b` = base knockback. This is the widely documented
community form of the formula; we'll tune the constants freely for our own game.
Launch distance in pixels is `knockback * scale`, slowed by friction/gravity.

## Towers (original designs)

Each tower is a little robot-ish "striker" with one move. Stats are in frames.

| Tower | Move | Role |
| --- | --- | --- |
| **Jabber** | Fast 3-hit jab, low knockback | Cheap % builder, keeps enemies in hitstun |
| **Slugger** | Slow charged smash, huge knockback | The finisher; best on high % enemies |
| **Spinner** | Spinning hitbox around itself | Crowd control, pushes enemies back on the path |
| **Spiker** | Downward spike | Sends enemies straight through the floor gaps (instant KO if over a pit) |
| **Grabber** | Grab and throw in a set direction | Repositions enemies into other towers or off the edge |
| **Zapper** | Ranged energy pellets, no knockback, freeze on hit | Breaks shields and adds % at range |

Upgrades per tower: faster startup, bigger hitbox, more knockback growth, or a
special (e.g. Slugger gets a sweet spot that doubles knockback).

## Enemies (original designs)

| Enemy | Weight | Trait |
| --- | --- | --- |
| **Blob** | Light | Basic walker |
| **Brick** | Heavy | Slow, hard to launch |
| **Bouncer** | Light | Jumps over short hitboxes |
| **Guard** | Medium | Shield that breaks after enough hits |
| **Floater** | Light | Recovers: drifts back to the stage if not launched far enough |
| **Armored** | Heavy | Ignores hitstun under 20% (super armor) |
| **Boss: Big Bruiser** | Very heavy | Every 5th wave; has shield, armor and recovery |

## Waves

- 20 waves per run, bosses on 5, 10, 15 and 20.
- Each wave is a list of `{type, count, spacing}`; later waves raise enemy
  count, weight and speed. Enemies always start at 0%, so the % is yours to build.
- 3 arenas with different layouts: a wide flat one, one with pits in the middle
  (good for Spikers), and one with a moving platform section.

## Milestones

1. **Prototype (1 evening):** canvas, game loop, one path, Blob enemies,
   Jabber + Slugger, knockback formula, blast line KOs, pause and boss key.
2. **Playable run:** all 6 towers, coins, placing/selling, 4 stocks, 10 waves.
3. **Depth:** all enemy types, hitstun combos, shields, stale-move decay,
   between-wave upgrade picks, save to `localStorage`.
4. **Content:** 20 waves, bosses, 3 arenas, tower upgrades.
5. **Polish:** hitlag freeze, screen shake (toggle), damage % numbers, simple
   sounds, GitHub Pages deploy so it opens from a bookmark.

## File layout

```
index.html        # canvas + UI, loads the scripts
src/loop.js       # fixed 60 fps update, pause, boss key
src/combat.js     # hitboxes, knockback, hitstun, shields
src/towers.js     # tower definitions (frame data tables)
src/enemies.js    # enemy definitions and behaviour
src/waves.js      # wave lists per arena
src/render.js     # shape-based drawing
```

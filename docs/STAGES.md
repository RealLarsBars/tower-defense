# Stage worlds and interactive stage elements

Each of the 8 story worlds has its own arena and stage elements that react to
enemies and towers. Story stages pick the world arena from their `theme`, so
`story-data.js` needs no changes. Every world also shows up in free play.
All designs are original.

Code: `src/stages.js` (arenas, element logic, modifiers, engine hooks),
`src/stage-render.js` (cel-shaded 3D pieces, 2D telegraphs and particles).
Test: `node tests/stages.test.js`.

![The 8 worlds](stages-overview.jpg)

## The worlds

| # | World (arena id) | Stage elements | Tower combos |
| --- | --- | --- | --- |
| 1 | Breakwater Plaza (`plaza`) | **Boost Buoys**: launched enemies flying through get +60% speed and extra air time. **Rune Geysers**: two ley-line vents under the path. Each glows with a 2s countdown, then erupts and blasts everything on it toward the nearest edge (scaled by %). | Build % before an enemy reaches a glowing geyser. Aim Sluggers so launches pass through buoys. |
| 2 | The Sieve (`sieve`) | **Sifting Grates** on the path: enemies at 100%+ (bosses 150%) drop straight through. **Pressure plates**: knock an enemy onto a plate and the linked **trapdoor** on the path drops open for 3s. | Jabbers and Zappers finally KO things on their own (grates). Spiker, Slugger or Trapper hits on a plate slam it. |
| 3 | Tidewheel (`tidewheel`) | **Turntable**: towers placed on the wheel ride around it (the path wraps around the wheel), sliding enemies get flung along the spin. **Tide Pools** flood and drain; wet enemies are slower. | Spinner on the wheel: **Spin Cycle**, +35% knockback. Gales on the wheel sweep their cone around. Zapper on a wet enemy: **Conducted**, arcs to up to 6 wet enemies. |
| 4 | Glasshouse Gardens (`glasshouse`) | **Bounce Bulbs** kick anything launched into them toward the nearest edge. **Puffballs** burst into spore clouds (floaty: +35% knockback, slower). Vines and falling glass from the story modifiers. | A Gale cone bursts puffballs and pushes the spore cloud where you aim it. |
| 5 | Stormspire (`stormspire`) | **Lightning Rods** charge up and strike (+18% to nearby enemies). Launch an enemy into a charged rod to set it off early (**Grounded!**). **Wind Lanes** blow launched enemies sideways into the gaps. Random lightning strikes (telegraphed) are drawn to rods. | Zappers near a rod get **Supercharged** for 5s: harder hits that arc to 3 enemies. A Gale in a wind lane aimed with the wind makes a **Jet Stream** (double push). |
| 6 | Frostline Docks (`frostline`) | **Ice**: everything slides farther. **Thin Ice** tiles on the path crack under heavy landings and big hits; the third crack opens a hole for 5s, then it refreezes. **Swinging Cargo**: a crane crate sweeps across all three lanes and stuns towers under its arc for 1.25s. | Spiker (spikes count double), Slugger, Trapper and the crate itself crack the ice. Heavies standing on it crack it too. |
| 7 | The Underdraft (`underdraft`) | **Low gravity**: launches float farther. **Downdraft vortices** in the void pull launched and recovering enemies under. Drifting wreckage you can build on. | A Gale blowing into a vortex **spins it up** (50% bigger pull). Recovering Floaters get **dragged under**. |
| 8 | The Anchor (`anchor`) | **The Final Bell**: launch an enemy into it, BONG, every enemy on stage takes 10% and is stunned (6s cooldown). **The Great Anchor** swings across the lower lanes (and stuns towers under its arc). **Anchor Sway** tilts the deck (camera rolls, launches drift downhill). With `anchor_sway`, one blast line moves in each wave (drawn as a dashed line). | Everything that launches can ring the bell. |

**Called Shot** (any world): a Grabber set to throw toward the edge aims its
throw at the nearest stage target in reach (buoy, bulb, plate, rod, bell,
puffball, vortex) while the enemy is under 90%.

**Stage KOs**: a KO within 2.5s of a stage element touching the enemy pays +2
coins (+15 for bosses) and shows e.g. `BUOY KO! +2`. The side panel counts them.

## Story modifiers implemented here

`wind_right`, `wind_shifting` (wind and wind lanes flip each wave),
`fast_platform` (movers, turntable and swingers speed up), `vines` (4 slowing
patches on the path), `falling_glass` (telegraphed panes stun enemies and
towers), `lightning` (telegraphed strikes, +30% to enemies, stun towers, rods
catch them), `ice`, `low_gravity`, `anchor_sway`, `stale_harsh`,
`budget_tight`, `jabber_only_start` (only Jabbers until wave 3).
`fog` and `mixed_waves` belong to the waves file.

In free play each world turns on its signature modifiers: Glasshouse `vines`,
Stormspire `lightning`, Frostline `ice`, Underdraft `low_gravity`, Anchor
`low_gravity` + `anchor_sway`.

## Readability

- Before wave 1 every element has a floating name tag; the side panel lists
  them as chips with a hover tooltip.
- Everything dangerous is telegraphed: `TIDE INCOMING` arrows, growing pane
  shadows, flashing strike rings, rod charge meters, the dashed sweep arc of the
  crane and anchor, tide pool `TIDE IN/OUT` blinks, trapdoor countdowns.
- Enemy status marks: a blue drop for wet, orbiting spores for floaty; a
  supercharged Zapper crackles.

## Engine contract

See `ENGINE.md` (Stage). Per-enemy stage state is `e._st`
(`wet`, `spores`, `tag`, cooldowns). Tower state used: `t.type`, `t.aim` or
`t.data.aim` (Gale), `t.data.stats.coneDeg`, `t.data.throwDir` (Grabber).
Stage elements hit through `ctx.hit` with `source: 'stage'` or `'crate'`.

## Stage shifts

Every stage changes as the level goes on. Each world has two shifts (`KD.Stage.SHIFTS`), landing at about 40% and 75% of the stage's waves. During the build phase before a shift, a banner names it and any spots it will use are marked with dashed rings; when the wave starts, the shift applies with a STAGE SHIFT banner. Upcoming shifts are listed as chips in the side panel.

| World | First shift | Second shift |
|---|---|---|
| 1 Plaza | Portals Open: a blue gate between the lower lanes and a gold gate at the top-right edge; anything launched into the blue one shoots out of the gold one toward the edge | Starfall: telegraphed stars crash onto the path (+15% and a blast), stunning towers under them |
| 2 Sieve | Rust Through: grates drop enemies at 75% | The Floor Gives: a new grate opens in the path |
| 3 Tidewheel | Wheel Reverses: the turntable spins back, 1.5x faster | Spring Flood: tide pools flood more often |
| 4 Glasshouse | Bloom: two bounce bulbs sprout beside the path | Spore Season: puffballs regrow in 4s |
| 5 Stormspire | Storm Front: lightning starts (Supercell, 2x strikes, if it already had lightning) | Crosswind: wind lanes flip |
| 6 Frostline | Crane Overdrive: the crane swings 40% faster | Cold Snap: everything slides farther |
| 7 Underdraft | Drift: vortices drift to new spots near the bridges | Deep Pull: vortices widen |
| 8 Anchor | Chain Groans: the anchor swings wider | Overtone: the Bell recharges in 3s |

Free play arenas without a world open a **Sinkhole** beside the path every 5 waves. A tower standing where something new appears is evacuated with a full refund. New elements pop in (stretch, overshoot, settle); the stage renderer builds meshes for elements added mid-run on first sight.

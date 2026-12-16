# Menus and UI: the world skin

Every menu is something that exists in the Keeper's world, not an app screen.
Keep new UI inside this kit so it doesn't drift back to generic web styling.

| Screen | Material |
| --- | --- |
| Hub (free play, perks, collection, records) | The Keeper's ledger: leather cover, silk ribbon bookmarks for tabs, parchment page |
| Arena and tower cards | Field-guide plates on parchment, ink sketches, wax seal when locked |
| Records, challenges, rank road | Ledger lines and dotted rules, no card grids |
| Run summary | A parchment scroll on wooden rollers that unrolls |
| Pause, map settings, stage note, dialogue, toasts | Parchment pinned with a wax seal |
| In-game side panel | Carved stone column with brass trim, lantern flames for stocks |
| Buttons | Brass plaque (default), wax seal red (the one main action), stone slab (secondary) |

## Files

- `menus.css`: the whole skin. Materials are CSS variables in `:root`
  (`--kd-paper`, `--kd-stone-bg`, `--kd-leather-bg`, `--kd-sepia`, `--kd-gold`,
  `--kd-seal`, fonts `--kd-display` / `--kd-caps` / `--kd-body`). Feature files
  keep injecting their layout CSS; `body .x` selectors here win.
- `runs.css`: the run screens (front page, route map, satchel, drafts, peddler,
  curio, hearth, victory and end scrolls, Almanac, hand of cards). Same
  materials and motion rules as below.
- `anim.css`: all UI motion. Every animation eases and uses follow-through,
  squash and stretch or overlap. No linear loops.
- `src/glyphs.js`: `KD.Glyph(name)` returns a hand-inked SVG (lock, gear, star,
  starOff, check, coin, flame, flameOut, seal, rune, skull, pause, back, scroll).
  Use these instead of emoji or unicode symbols. Recolor with `--kdg-fill`,
  `--kdg-fill2`, `--kdg-ink`.
- `vendor/fonts/`: Almendra (display, calligraphic), Almendra SC (labels) and
  Alegreya Sans (body). SIL Open Font License, files included.

## Rules of thumb

- Ink outlines are `#0b0b14`, the same as the cel-shaded models.
- Text on parchment is sepia ink (`--kd-sepia`), never light grey.
- One wax-seal button per screen, for the main action.
- No neon gradients, emoji icons or hard comic offset shadows.

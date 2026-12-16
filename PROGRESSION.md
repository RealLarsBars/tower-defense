# Meta progression

Everything that carries over between runs lives in `src/progress.js` (data and
save) and `src/hub.js` (title/hub screen and the end-of-run summary). Both are
plain scripts that add `window.Progress`. Try them without the engine by
opening `dev/progress-demo.html`.

## How it plays

- **XP and Rank (1 to 30).** Every run earns XP, win or lose. Ranks unlock
  towers, arenas and mutators. The Collection tab shows the full "rank road".
- **Gears.** The perk currency. Spend them in a three-branch tree:
  **Power** (knockback, startup, damage, crits, anti-stale), **Hustle**
  (starting coins, KO coins, interest, resale, cheaper towers, bigger wave bonuses) and
  **Grit** (range, slower enemies, shield damage, extra stocks, second wind,
  last stand). 18 perks, about 6,400 gears to max. Respec is free.
- **Stars.** Per arena and difficulty: 1 star for a win, 2 for losing few
  stocks, 3 for a flawless win. 132 stars total (11 arenas), and first-time stars pay bonus
  gears and XP.
- **Difficulties.** Chill (6 stocks), Standard (4), Brutal (3, unlocks after a
  Standard win) and Knockout (1 stock, unlocks after a Brutal win). Harder
  modes pay more.
- **Mutators.** Six optional toggles (heavier enemies, faster enemies, 30% more
  enemies, pricier towers, one fewer stock, hitstun armor). Each adds a reward
  bonus and they stack.
- **Challenges.** 16 one-time goals that pay gears.
- **Arena unlocks.** Quarry Gaps opens at Rank 4 or by reaching wave 10 on
  Rooftop Ring. Cargo Lift opens at Rank 8 or by winning on Quarry Gaps.
- **Story worlds in free play.** The 8 campaign worlds (Breakwater Plaza to The
  Anchor) show up as free-play arenas once you beat that world's boss stage in
  the story, or at Rank 6, 8, ... 20. They're hidden if the engine doesn't have
  them (`KD.ARENAS`).
- **Story runs** (`recordRun({..., story: true})`) pay XP and gears, with the win
  bonus scaled to the stage's wave count, but don't touch free-play stars or
  records.
- **Towers.** Jabber and Slugger from the start; the other eight open by Rank (2 to 16) or by
  story chapter (`KD.Story.unlockedTowers()`), whichever comes first.

## Saves and save codes

Progress saves to `localStorage` (`knockoutDefense.save`) after every run and
perk purchase. A run in progress can be stored under `knockoutDefense.run` so
the hub offers **Continue run**.

**Records > Save code** copies a code like `KD1-eyJ2...-3K9QZ1`. Paste it into
the same box on another browser or computer and press Import to move your
progress. The code ends in a checksum, so a typo or a cut-off paste is rejected
instead of corrupting the save.

## Engine hooks

```js
// Title screen
Progress.openHub(document.body, {
  onPlay(arenaId, difficultyId, mutatorIds) { startRun(Progress.getRunConfig(arenaId, difficultyId, mutatorIds)); },
  onResume(state) { resumeRun(state); },          // optional, default calls onPlay with the saved arena
  onCampaign() {},                                // optional, default opens KD.Story.openCampaign
  tabs: [{ id: 'story', name: 'Story', render(el) {} }] // optional extra tabs
});

// Run config: multipliers (1 = unchanged) or additions (0 = none)
cfg.stocks, cfg.startCoinsBonus, cfg.towers            // allowed tower ids
cfg.enemy  = { weightMult, speedMult, countMult, startPercent, armorPercent }
cfg.mods   = { dmgMult, kbMult, startupMult, cooldownMult, rangeMult,
               critChance, critMult, staleDecayMult, highPercentKbBonus,
               koCoinMult, sellRefund, interestRate, rerolls, upgradeChoices,
               costMult, shieldDmgMult, stockOnBossKO, lastStandKb }

// After each wave (optional resume support)
Progress.saveRunState(anyJsonObject);

// When the run ends
const res = Progress.recordRun({ arenaId, difficultyId, mutatorIds, wavesCleared,
  totalWaves, stocksLost, kos, bossKOs, won, timeMs });
Progress.showRunSummary(res, () => Progress.openHub(...));
```

Other helpers: `isUnlocked(kind, id)`, `rankInfo()`, `getFlag/setFlag` (free
store for story), `getSetting/setSetting`, `on('change' | 'unlock', fn)`.
The hub sits at `z-index: 50`, so a boss-key cover should use a higher one.

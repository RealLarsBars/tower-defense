// Knockout Defense: story campaign data.
//
// Pure data, no engine dependencies. Loaded with a plain <script> tag and
// exposed as window.KD.StoryData. src/story.js (KD.Story) reads it to run the
// campaign: stage select, unlocks, and dialogue at engine events:
//
//   stage.intro            before wave 1 (engine 'runStart')
//   stage.barks[n]         short toast at the start of wave n (non-blocking)
//   stage.bossIntro        right before the boss spawns (engine 'bossSpawn')
//   stage.bossPhases[n]    when the boss enters phase n (engine 'bossPhase', optional)
//   stage.outro            after a win (engine 'runEnd' with won: true)
//   stage.defeat           after losing all stocks (falls back to StoryData.defeatGeneric)
//
// Ids used here that other modules own (keep them in sync):
//   arenas:  'flat', 'pits', 'moving'. Worlds 4-8 reuse them with a `theme`
//            (palette in StoryData.themes) and modifiers. Unknown modifiers are safe to ignore.
//   towers:  jabber, slugger, spinner, spiker, grabber, zapper, gale, trapper, tether, coach
//   enemies: blob, brick, bouncer, guard, floater, armored, plus bosses listed in StoryData.bosses
//
// stage.bonus is an optional third-star objective. The engine reports stats in
// runEnd data.stats (e.g. { kos, pitKOs, shieldBreaks, stocksLost }). Without
// stats, the third star falls back to finishing with 3+ stocks.
//
// Choice lines set flags in the campaign save. Flags are read back by
// lines with `if` / `ifNot`, and by stage.perks (small gameplay bonuses the
// engine can apply; unknown perk ids are safe to ignore).

(function () {
  const characters = {
    keeper: { name: 'You', title: 'Rookie Keeper', color: '#f5f5f5', initials: 'K' },
    tilly:  { name: 'Tilly Brask', title: 'Retired champ, your coach', color: '#ff9f43', initials: 'TB' },
    pip:    { name: 'Pip', title: 'Jabber unit, talks too much', color: '#54a0ff', initials: 'P' },
    dace:   { name: 'Dace Corvo', title: 'Rival Keeper', color: '#ee5253', initials: 'DC' },
    wren:   { name: 'Wren Oduya', title: 'Ringworks engineer', color: '#1dd1a1', initials: 'WO' },
    vane:   { name: 'Marrow Vane', title: 'The champion who fell', color: '#8e44ad', initials: 'MV' },
    announcer: { name: 'Announcer', title: 'Ringworks broadcast', color: '#feca57', initials: '📣' },
  };

  // Bosses: the engine can build these from the base "boss" enemy and the
  // listed traits. hp-free like everything else: they just weigh a lot.
  const bosses = {
    grumble: {
      name: 'Grumble', title: 'The Plaza Bruiser', weight: 180, traits: ['shield', 'armor'],
      note: 'Shield breaks after enough hits, then a long stun window. Teaches shield break.',
    },
    sifter: {
      name: 'The Sifter', title: 'Warden of the Pits', weight: 150, traits: ['recovery', 'summon:floater'],
      note: 'Floats over pits and spits Floaters. Spikers are the answer: spike it while it hovers.',
    },
    tidecaller: {
      name: 'Tidecaller Moss', title: 'Keeper turned Driftborn', weight: 170, traits: ['armor', 'shield', 'reverse_platform'],
      note: 'Every 10s flips the moving platform direction, dragging launched enemies back on stage.',
    },
    gardener: {
      name: 'The Gardener', title: 'Root of the Glasshouse', weight: 190, traits: ['heal_aura', 'slow_path'],
      note: 'Enemies inside its green aura lose 2% damage per second. Pull or throw them out of the aura before launching.',
    },
    auditor: {
      name: 'The Auditor', title: 'League Compliance Unit', weight: 200, traits: ['shield', 'adaptive'],
      note: 'Each tower type that hits it does 15% less to it for the rest of the fight. Rotate tower types.',
    },
    rimeback: {
      name: 'Rimeback', title: 'Guardian of the Lift', weight: 240, traits: ['armor', 'freeze_breath'],
      note: 'Every 8s freezes towers in a cone for 3s. Slides far on ice once launched; aim it at holes.',
    },
    hollow_ines: {
      name: 'The Hollow Tactician', title: 'Ines Corvo, lost Keeper', weight: 160, traits: ['shield', 'recovery', 'counter_waves'],
      note: 'Changes the next wave\'s mix to counter the tower type that got the most KOs last wave.',
    },
    vane: {
      name: 'Marrow Vane', title: 'The Champion Who Fell', weight: 220, traits: ['shield', 'armor', 'recovery', 'phases:3'],
      note: 'Three phases. Phase 2 heals damage % to 0 once. Phase 3 recovers from any KO unless launched past the far blast line.',
    },
  };

  const chapters = [
    {
      id: 'ch1',
      title: 'World 1: Breakwater Plaza',
      blurb: 'The Ringworks League reopens after ten quiet years. Your first night as a Keeper goes badly.',
      arena: 'flat', theme: 'plaza',
      stages: [
        {
          id: '1-1', title: 'Opening Night', arena: 'flat', waves: 4,
          enemies: ['blob'], unlocks: ['jabber', 'slugger'],
          goal: 'Survive 4 waves.', bonus: { text: 'Lose no stocks', stat: 'stocksLost', max: 0 },
          intro: 'w1s1_intro', barks: { 2: 'w1s1_w2', 4: 'w1s1_w4' }, outro: 'w1s1_outro',
        },
        {
          id: '1-2', title: 'Heavy Weather', arena: 'flat', waves: 5,
          enemies: ['blob', 'brick', 'bouncer'], unlocks: ['spinner'],
          modifiers: ['wind_right'],
          goal: 'Survive 5 waves while a crosswind pushes launches to the right.',
          intro: 'w1s2_intro', barks: { 1: 'w1s2_w1', 3: 'w1s2_w3' }, outro: 'w1s2_outro',
        },
        {
          id: '1-3', title: 'Grumble', arena: 'flat', waves: 5, boss: 'grumble',
          enemies: ['blob', 'brick', 'bouncer', 'guard'],
          goal: 'Defeat Grumble on wave 5.',
          intro: 'w1s3_intro', barks: { 2: 'w1s3_w2' }, bossIntro: 'w1s3_boss', outro: 'w1s3_outro',
        },
      ],
    },
    {
      id: 'ch2',
      title: 'World 2: The Sieve',
      blurb: 'A stadium full of holes, and something underneath pushing the Driftborn up through them.',
      arena: 'pits', theme: 'sieve',
      stages: [
        {
          id: '2-1', title: 'Mind the Gaps', arena: 'pits', waves: 5,
          enemies: ['blob', 'bouncer', 'guard'], unlocks: ['spiker'],
          goal: 'Survive 5 waves.', bonus: { text: '10 pit KOs', stat: 'pitKOs', min: 10 },
          intro: 'w2s1_intro', barks: { 1: 'w2s1_w1', 4: 'w2s1_w4' }, outro: 'w2s1_outro',
        },
        {
          id: '2-2', title: 'Rival Night', arena: 'pits', waves: 6,
          enemies: ['blob', 'brick', 'guard', 'floater'],
          modifiers: ['budget_tight'],
          goal: 'Survive 6 waves on half coins.', bonus: { text: 'Beat Dace\'s 60 KOs', stat: 'kos', min: 61 },
          intro: 'w2s2_intro', barks: { 3: 'w2s2_w3', 6: 'w2s2_w6' }, outro: 'w2s2_outro', defeat: 'w2s2_defeat',
        },
        {
          id: '2-3', title: 'What the Sieve Holds', arena: 'pits', waves: 6, boss: 'sifter',
          enemies: ['floater', 'bouncer', 'guard', 'brick'], unlocks: ['grabber'],
          goal: 'Defeat The Sifter on wave 6.',
          intro: 'w2s3_intro', barks: { 2: 'w2s3_w2' }, bossIntro: 'w2s3_boss', outro: 'w2s3_outro',
        },
      ],
    },
    {
      id: 'ch3',
      title: 'World 3: Tidewheel',
      blurb: 'The league\'s grandest arena turns like a clock. Someone has been winding it backwards.',
      arena: 'moving', theme: 'tidewheel',
      stages: [
        {
          id: '3-1', title: 'Clockwork Crowd', arena: 'moving', waves: 6,
          enemies: ['guard', 'floater', 'bouncer', 'blob'], unlocks: ['zapper'],
          goal: 'Survive 6 waves.', bonus: { text: 'Break 15 shields', stat: 'shieldBreaks', min: 15 },
          intro: 'w3s1_intro', barks: { 2: 'w3s1_w2', 5: 'w3s1_w5' }, outro: 'w3s1_outro',
        },
        {
          id: '3-2', title: 'Iron Tide', arena: 'moving', waves: 6,
          enemies: ['armored', 'brick', 'guard', 'floater'],
          modifiers: ['fast_platform'],
          goal: 'Survive 6 waves with the platform at double speed.',
          intro: 'w3s2_intro', barks: { 1: 'w3s2_w1', 4: 'w3s2_w4' }, outro: 'w3s2_outro',
        },
        {
          id: '3-3', title: 'Tidecaller', arena: 'moving', waves: 7, boss: 'tidecaller',
          enemies: ['armored', 'guard', 'floater', 'bouncer', 'brick'],
          goal: 'Defeat Tidecaller Moss on wave 7.',
          intro: 'w3s3_intro', barks: { 3: 'w3s3_w3' }, bossIntro: 'w3s3_boss', outro: 'w3s3_outro',
        },
      ],
    },
    {
      id: 'ch4',
      title: 'World 4: Glasshouse Gardens',
      blurb: 'Wren\'s old workshop sits under a glass dome full of plants. The Driftborn got there first, and they are growing.',
      arena: 'flat', theme: 'glasshouse',
      stages: [
        {
          id: '4-1', title: 'Overgrowth', arena: 'flat', theme: 'glasshouse', waves: 6,
          enemies: ['blob', 'floater', 'bouncer', 'guard'], unlocks: ['gale'],
          modifiers: ['vines'],
          goal: 'Survive 6 waves. Vines slow everything on the path, so enemies bunch up.',
          bonus: { text: '80 KOs', stat: 'kos', min: 80 },
          intro: 'w4s1_intro', barks: { 2: 'w4s1_w2', 5: 'w4s1_w5' }, outro: 'w4s1_outro',
        },
        {
          id: '4-2', title: 'Shattered Panes', arena: 'flat', theme: 'glasshouse', waves: 7,
          enemies: ['brick', 'armored', 'floater', 'guard', 'bouncer'],
          modifiers: ['falling_glass'],
          goal: 'Survive 7 waves. Panes fall from the dome and stun whatever they land on, yours or theirs.',
          intro: 'w4s2_intro', barks: { 3: 'w4s2_w3', 6: 'w4s2_w6' }, outro: 'w4s2_outro',
        },
        {
          id: '4-3', title: 'The Gardener', arena: 'flat', theme: 'glasshouse', waves: 7, boss: 'gardener',
          enemies: ['blob', 'brick', 'floater', 'guard', 'armored'],
          goal: 'Defeat The Gardener on wave 7.',
          intro: 'w4s3_intro', barks: { 2: 'w4s3_w2' }, bossIntro: 'w4s3_boss', outro: 'w4s3_outro',
        },
      ],
    },
    {
      id: 'ch5',
      title: 'World 5: Stormspire',
      blurb: 'The league\'s headquarters sits on the highest arena, inside a permanent storm. So do its records.',
      arena: 'moving', theme: 'stormspire',
      stages: [
        {
          id: '5-1', title: 'Lightning Rods', arena: 'moving', theme: 'stormspire', waves: 7,
          enemies: ['guard', 'bouncer', 'armored', 'floater', 'blob'], unlocks: ['trapper'],
          modifiers: ['lightning'],
          goal: 'Survive 7 waves. Lightning strikes random spots: a hit adds 30% to enemies and stuns towers.',
          intro: 'w5s1_intro', barks: { 2: 'w5s1_w2', 6: 'w5s1_w6' }, outro: 'w5s1_outro',
        },
        {
          id: '5-2', title: 'Shifting Winds', arena: 'moving', theme: 'stormspire', waves: 7,
          enemies: ['bouncer', 'floater', 'brick', 'guard', 'armored'],
          modifiers: ['wind_shifting'],
          goal: 'Survive 7 waves. The wind flips direction every wave.',
          bonus: { text: 'Lose no stocks', stat: 'stocksLost', max: 0 },
          intro: 'w5s2_intro', barks: { 1: 'w5s2_w1', 5: 'w5s2_w5' }, outro: 'w5s2_outro',
        },
        {
          id: '5-3', title: 'The Auditor', arena: 'moving', theme: 'stormspire', waves: 8, boss: 'auditor',
          enemies: ['guard', 'armored', 'brick', 'bouncer', 'floater'],
          modifiers: ['stale_harsh'],
          goal: 'Defeat The Auditor on wave 8. Repeated hits from one tower go stale twice as fast.',
          intro: 'w5s3_intro', barks: { 4: 'w5s3_w4' }, bossIntro: 'w5s3_boss', outro: 'w5s3_outro',
        },
      ],
    },
    {
      id: 'ch6',
      title: 'World 6: Frostline Docks',
      blurb: 'Cargo docks under the arenas, frozen solid. The only lift down to the Underdraft leaves from here.',
      arena: 'pits', theme: 'frostline',
      stages: [
        {
          id: '6-1', title: 'Thin Ice', arena: 'pits', theme: 'frostline', waves: 7,
          enemies: ['blob', 'brick', 'bouncer', 'guard', 'floater'], unlocks: ['tether'],
          modifiers: ['ice'],
          goal: 'Survive 7 waves on ice. Everything slides farther after a hit.',
          bonus: { text: '20 pit KOs', stat: 'pitKOs', min: 20 },
          intro: 'w6s1_intro', barks: { 2: 'w6s1_w2', 6: 'w6s1_w6' }, outro: 'w6s1_outro',
        },
        {
          id: '6-2', title: 'Pip\'s Memory', arena: 'pits', theme: 'frostline', waves: 7,
          enemies: ['armored', 'guard', 'floater', 'bouncer', 'brick'],
          modifiers: ['ice', 'jabber_only_start'],
          goal: 'Survive 7 waves. Start with Jabbers only; other towers unlock from wave 3.',
          intro: 'w6s2_intro', barks: { 3: 'w6s2_w3', 6: 'w6s2_w6' }, outro: 'w6s2_outro',
        },
        {
          id: '6-3', title: 'Rimeback', arena: 'pits', theme: 'frostline', waves: 8, boss: 'rimeback',
          enemies: ['brick', 'armored', 'guard', 'floater', 'bouncer'],
          modifiers: ['ice'],
          goal: 'Defeat Rimeback on wave 8.',
          intro: 'w6s3_intro', barks: { 4: 'w6s3_w4' }, bossIntro: 'w6s3_boss', outro: 'w6s3_outro',
        },
      ],
    },
    {
      id: 'ch7',
      title: 'World 7: The Underdraft',
      blurb: 'Past the blast line, into the fog where everything that ever fell still drifts.',
      arena: 'pits', theme: 'underdraft',
      stages: [
        {
          id: '7-1', title: 'Below the Blast Line', arena: 'flat', theme: 'underdraft', waves: 8,
          enemies: ['blob', 'brick', 'bouncer', 'guard', 'floater', 'armored'], unlocks: ['coach'],
          modifiers: ['low_gravity'],
          goal: 'Survive 8 waves in low gravity. Everything flies farther, yours and theirs.',
          intro: 'w7s1_intro', barks: { 2: 'w7s1_w2', 5: 'w7s1_w5' }, outro: 'w7s1_outro',
        },
        {
          id: '7-2', title: 'Drowned Stands', arena: 'pits', theme: 'underdraft', waves: 8,
          enemies: ['floater', 'armored', 'guard', 'bouncer', 'brick'],
          modifiers: ['low_gravity', 'fog'],
          goal: 'Survive 8 waves. Fog hides enemies until they are close to a tower.',
          bonus: { text: 'Break 25 shields', stat: 'shieldBreaks', min: 25 },
          intro: 'w7s2_intro', barks: { 3: 'w7s2_w3', 7: 'w7s2_w7' }, outro: 'w7s2_outro',
        },
        {
          id: '7-3', title: 'The Hollow Tactician', arena: 'pits', theme: 'underdraft', waves: 9, boss: 'hollow_ines',
          enemies: ['guard', 'armored', 'floater', 'bouncer', 'brick', 'blob'],
          modifiers: ['low_gravity'],
          goal: 'Defeat the Hollow Tactician on wave 9.',
          intro: 'w7s3_intro', barks: { 4: 'w7s3_w4' }, bossIntro: 'w7s3_boss', outro: 'w7s3_outro',
        },
      ],
    },
    {
      id: 'ch8',
      title: 'World 8: The Anchor',
      blurb: 'Every arena hangs from one chain. Marrow Vane is standing on it.',
      arena: 'flat', theme: 'anchor',
      stages: [
        {
          id: '8-1', title: 'Every Keeper', arena: 'flat', theme: 'anchor', waves: 9,
          enemies: ['blob', 'brick', 'bouncer', 'guard', 'floater', 'armored'],
          modifiers: ['low_gravity', 'mixed_waves'],
          goal: 'Survive 9 mixed waves. Your allies each add a perk based on your choices.',
          intro: 'w8s1_intro', barks: { 3: 'w8s1_w3', 6: 'w8s1_w6' }, outro: 'w8s1_outro',
          perks: [
            { if: 'dace_ally', perk: 'dace_slugger_crit', desc: 'Dace tunes your Sluggers: 10% chance to double knockback.' },
            { if: 'wren_trusted', perk: 'wren_cheap_upgrades', desc: 'Wren\'s spare parts: upgrades cost 20% less.' },
            { if: 'pip_overclock', perk: 'pip_jabber_speed', desc: 'Overclocked Pip: Jabbers attack 15% faster.' },
            { if: 'tilly_old_moves', perk: 'tilly_sweetspot', desc: 'Tilly\'s old moves: Slugger sweet spot is 50% larger.' },
            { if: 'truth_public', perk: 'crowd_coins', desc: 'The crowd is with you: +25% coins from KOs.' },
            { perk: 'ines_tactics', desc: 'Ines Corvo calls the waves: see the next wave\'s enemies in advance.' },
          ],
        },
        {
          id: '8-2', title: 'The Anchor Line', arena: 'moving', theme: 'anchor', waves: 9,
          enemies: ['armored', 'guard', 'floater', 'brick', 'bouncer'],
          modifiers: ['low_gravity', 'anchor_sway'],
          goal: 'Survive 9 waves on the swaying anchor. The blast lines move every wave.',
          intro: 'w8s2_intro', barks: { 3: 'w8s2_w3', 8: 'w8s2_w8' }, outro: 'w8s2_outro',
        },
        {
          id: '8-3', title: 'The Champion Who Fell', arena: 'flat', theme: 'anchor', waves: 10, boss: 'vane',
          enemies: ['blob', 'brick', 'bouncer', 'guard', 'floater', 'armored'],
          modifiers: ['low_gravity'],
          goal: 'Defeat Marrow Vane. Three phases.',
          intro: 'w8s3_intro', barks: { 4: 'w8s3_w4' }, bossIntro: 'w8s3_boss',
          bossPhases: { 2: 'w8s3_phase2', 3: 'w8s3_phase3' },
          outro: 'w8s3_outro', defeat: 'w8s3_defeat',
        },
      ],
    },
  ];

  // Palettes per theme for the renderer: sky background, platform fill, edge/accent, blast line.
  const themes = {
    plaza:      { bg: '#1b2340', platform: '#3d4a73', accent: '#feca57', blast: '#ff6b6b' },
    sieve:      { bg: '#1e1a2e', platform: '#4b3f63', accent: '#a29bfe', blast: '#ff6b6b' },
    tidewheel:  { bg: '#0f2a3a', platform: '#2f5d73', accent: '#48dbfb', blast: '#ff6b6b' },
    glasshouse: { bg: '#10291e', platform: '#2e5940', accent: '#7bed9f', blast: '#ff7f50' },
    stormspire: { bg: '#15182b', platform: '#3b3f5c', accent: '#f9f871', blast: '#ff4757' },
    frostline:  { bg: '#16283a', platform: '#a9cce3', accent: '#e0f7ff', blast: '#ff6b81' },
    underdraft: { bg: '#0a0710', platform: '#2c1f3d', accent: '#9b59b6', blast: '#e056fd' },
    anchor:     { bg: '#0d0a14', platform: '#4a3b2a', accent: '#d4a373', blast: '#e056fd' },
  };

  // Barks for enemies and mini-bosses that the wave set (KD.WAVES) debuts.
  // Shown at the start of the first wave that contains that enemy, keyed by enemy id.
  const enemyBarks = {
    bit:         { who: 'pip', text: 'Tiny ones! They\'re so small! They\'re coming right at the gate!' },
    sprinter:    { who: 'tilly', text: 'Sprinters. Fast and light. Jab them once and they fly.' },
    popper:      { who: 'wren', text: 'Poppers burst when they\'re KO\'d. Don\'t launch them into your own towers.' },
    splitter:    { who: 'tilly', text: 'Splitters break in two when hit hard. Finish the halves before they reach the gate.' },
    mole:        { who: 'pip', text: 'That one went under the floor! Where did it go? WHERE DID IT GO?' },
    ferry:       { who: 'wren', text: 'Ferries carry other Driftborn across the gaps. Knock the ferry and the riders drop.' },
    mirror:      { who: 'wren', text: 'Prisms bounce your Zapper pellets back. Hit those with something physical.' },
    mender:      { who: 'tilly', text: 'Menders patch the shields around them. Take the Mender out first.' },
    anchor:      { who: 'pip', text: 'That one is bolted to the floor! Nobody told it this is a launching game!' },
    regenerator: { who: 'wren', text: 'Knitters heal their own damage over time. Build it up fast, then launch right away.' },
    shade:       { who: 'tilly', text: 'Shades fade out between hits. Watch for the shimmer.' },
    berserker:   { who: 'dace', text: 'Berserkers speed up the more damage they take. Don\'t poke them. Finish them.' },
    chrome:      { who: 'wren', text: 'Chrome plating. Light hits slide right off. Bring Sluggers.' },
    jammer:      { who: 'pip', text: 'My jabs feel weird! That little one is jamming the towers near it!' },
    brute:       { who: 'tilly', text: 'Brutes. Heaviest thing on the ice. Soften it up, then slide it into a hole.' },
    // mini-bosses
    hive:        { who: 'announcer', text: 'A HIVE MOTHER! It keeps spitting out Floaters until it goes down!' },
    warden:      { who: 'tilly', text: 'The Warden shields everything around it. Break that first.' },
    duelist:     { who: 'dace', text: 'The Duelist dodges the first hit from every tower. Make it dodge, then hit it again.' },
    rubber:      { who: 'pip', text: 'The Rubber Titan BOUNCES! Everything I hit it with comes back at me!' },
    ironclad:    { who: 'wren', text: 'Ironclad incoming. Armor everywhere. Build its percent slowly and patiently.' },
    gale:        { who: 'vane', text: 'Gale and Ember. They fell together, and they fight together. Good luck splitting them up.' },
    ember:       { who: 'tilly', text: 'Split those two up. Together they cover each other\'s weak spots.' },
    conductor:   { who: 'wren', text: 'The Conductor speeds up every Driftborn around it. Take it out, and the whole wave slows down.' },
  };

  // Unlocked after 8-3. Optional endless/bonus stage with no story pressure.
  const epilogue = {
    id: 'ep', title: 'Epilogue: Exhibition Season',
    stages: [
      {
        id: 'E-1', title: 'Exhibition: Endless', arena: 'flat', waves: Infinity, endless: true,
        enemies: ['blob', 'brick', 'bouncer', 'guard', 'floater', 'armored'],
        goal: 'How long can you hold the Plaza?',
        intro: 'ep_intro',
      },
    ],
  };

  // Scenes: arrays of lines. A line is one of:
  //   { who, text }                         spoken line (who = characters key)
  //   { who, text, if: 'flag' }             only if flag is set
  //   { who, text, ifNot: 'flag' }          only if flag is NOT set
  //   { narrate: 'text' }                   narration box, no speaker
  //   { choice: [ { label, set, lines } ] } player picks; sets flag(s), plays lines
  //   { bark: true } at top of scene        non-blocking toast (wave barks)
  const scenes = {
    // ---------------- Overworld (first time the map opens) ----------------
    ow_intro: [
      { narrate: 'The Ringworks: eight arenas floating over the Underdraft, strung together by old cable bridges.' },
      { who: 'tilly', text: 'That\'s the whole circuit, rookie. Eight worlds, and every one of them has been dark for ten years.' },
      { who: 'pip', text: 'And now they\'re lit up again! And full of Driftborn! Which is bad! But also exciting!' },
      { who: 'tilly', text: 'We start at Breakwater Plaza. Hold a stage and the next bridge lights up. Walk over, fight, repeat.' },
      { who: 'tilly', text: 'Free play and your perks are on the board to the right if you want to train. Now get moving.' },
    ],

    // ---------------- World 1 ----------------
    w1s1_intro: [
      { narrate: 'Ten years ago the Ringworks League shut down. Its floating arenas went dark, tethered over the Underdraft, the endless fall beneath the world.' },
      { narrate: 'Tonight the lights come back on.' },
      { who: 'announcer', text: 'LADIES, GENTS AND BOTS, WELCOME BACK TO BREAKWATER PLAZA!' },
      { who: 'tilly', text: 'Hear that crowd, rookie? Ten years and they still showed up.' },
      { who: 'pip', text: 'Hello! I am Pip! I jab! I have been in a box for ten years! Is it Tuesday?' },
      { who: 'tilly', text: 'Ignore him. Here is the job. Things walk the path, you hit them. Every hit raises their damage. Higher damage, farther they fly.' },
      { who: 'tilly', text: 'Knock them past the blast line and they are out. Let them reach your gate and you lose a stock. Lose four and we go home.' },
      { who: 'keeper', text: 'And what exactly is walking the path? I thought this was an exhibition.' },
      { who: 'tilly', text: '...It was supposed to be.' },
      { who: 'announcer', text: 'Uh, folks, we appear to have some uninvited guests climbing up from the Drop.' },
      { who: 'tilly', text: 'Driftborn. Haven\'t seen those since the night the league closed. Get your strikers down. Jabbers build damage, Sluggers send them off.' },
    ],
    w1s1_w2: [{ bark: true }, { who: 'pip', text: 'Jab jab jab! Look at that percent go!' }],
    w1s1_w4: [{ bark: true }, { who: 'tilly', text: 'Last wave. Let them pile up in front of a Slugger, then swing.' }],
    w1s1_outro: [
      { who: 'announcer', text: 'AND THE ROOKIE HOLDS THE PLAZA! What a debut!' },
      { who: 'tilly', text: 'Not bad. Not good, but not bad.' },
      { who: 'keeper', text: 'Tilly, where did those things come from?' },
      { who: 'tilly', text: 'Up. They always come up. Ask me again when we have both had some sleep.' },
    ],

    w1s2_intro: [
      { narrate: 'Two nights later. The Driftborn came back, and so did the crowd. Bigger, this time.' },
      { who: 'wren', text: 'You must be Tilly\'s new Keeper. Wren Oduya, I keep the arenas from falling. Mostly.' },
      { who: 'wren', text: 'Heads up: the tethers on the Plaza are loose tonight. You will get a crosswind. Everything you launch drifts right.' },
      { who: 'pip', text: 'Wind! I love wind! Wind is just air being enthusiastic!' },
      { who: 'wren', text: 'Also, I fixed this old Spinner unit. It spins. It pushes crowds back down the path. Try not to break it.' },
      { who: 'tilly', text: 'Watch the big grey ones. Bricks. You will not launch those at low damage. Soften them first.' },
    ],
    w1s2_w1: [{ bark: true }, { who: 'wren', text: 'Wind is pushing right. Put your finishers on the left so it carries them off.' }],
    w1s2_w3: [{ bark: true }, { who: 'pip', text: 'That one jumped over my jab! Rude! Bouncers are RUDE!' }],
    w1s2_outro: [
      { who: 'wren', text: 'Tilly. The tethers did not come loose. Someone cut them. Clean cuts, from underneath.' },
      { who: 'tilly', text: '...' },
      { who: 'keeper', text: 'Who would be under the arena?' },
      { who: 'tilly', text: 'Nobody. Nobody living, anyway.' },
    ],

    w1s3_intro: [
      { who: 'announcer', text: 'Tonight\'s main event: our rookie Keeper versus... oh. Oh, that is big.' },
      { who: 'pip', text: 'Bosses are just big enemies! Big enemies are just more percent! I am brave!' },
      { who: 'tilly', text: 'It\'s carrying a shield, and it shrugs off light hits. You know how you break a shield?' },
      { choice: [
        { label: 'Hit it a lot.', set: ['tilly_old_moves'], lines: [
          { who: 'tilly', text: 'Ha. That\'s how I did it. Every chip counts, then the shield pops and it can\'t move. That\'s your window.' },
        ] },
        { label: 'Zap it from range?', set: ['plan_ahead'], lines: [
          { who: 'tilly', text: 'We don\'t have a Zapper yet. Good instinct, though. For tonight, swarm it with Jabbers until the shield pops.' },
        ] },
      ] },
    ],
    w1s3_w2: [{ bark: true }, { who: 'tilly', text: 'Guards! Those carry shields too. Practice on them.' }],
    w1s3_boss: [
      { who: 'announcer', text: 'HERE IT COMES! GRUMBLE, THE PLAZA BRUISER!' },
      { who: 'pip', text: 'I take it back. I am medium brave.' },
    ],
    w1s3_outro: [
      { narrate: 'Grumble tips over the blast line and falls without a sound. As it drops, something catches the light: a league badge, bolted to its chest.' },
      { who: 'wren', text: 'That\'s a Keeper badge. Old style. From the last season, before the league shut down.' },
      { who: 'keeper', text: 'Tilly. What happened ten years ago?' },
      { who: 'tilly', text: 'The final. Marrow Vane against me. Best Keeper I ever saw. I launched the last hit, and Vane\'s whole platform went over the edge with it.' },
      { who: 'tilly', text: 'They closed the league that night. Nobody ever found the platform. Or Vane.' },
      { who: 'pip', text: 'So... where did Grumble get the badge?' },
      { narrate: 'Far below, in the Underdraft, something laughs.' },
    ],

    // ---------------- World 2 ----------------
    w2s1_intro: [
      { narrate: 'The Sieve: an arena so full of holes the old league used it for trick shots. The Driftborn are coming up through the gaps.' },
      { who: 'wren', text: 'New toy. A Spiker. It hits straight down. Over solid floor, that\'s just damage. Over a pit, that\'s gone.' },
      { who: 'pip', text: 'Instant KO? That feels like cheating. I love cheating.' },
      { who: 'tilly', text: 'It is not cheating, it\'s geometry. Put Spikers next to the gaps. Use Spinners to shove things over the holes.' },
    ],
    w2s1_w1: [{ bark: true }, { who: 'wren', text: 'Gaps light up when something stands over them. That\'s your cue.' }],
    w2s1_w4: [{ bark: true }, { who: 'pip', text: 'Bouncers jump the gaps! Spike them mid-air! Can we do that? We can do that!' }],
    w2s1_outro: [
      { who: 'announcer', text: 'A clean night at the Sieve! And folks, we have a visitor in the booth...' },
      { who: 'dace', text: 'Cute. Real cute. You know the crowd only comes back because the league has a Keeper again, right? It used to have two.' },
      { who: 'dace', text: 'Dace Corvo. Top of the regional ladder. I\'m here to take your slot.' },
      { who: 'tilly', text: 'Oh, wonderful. Another one.' },
    ],

    w2s2_intro: [
      { who: 'dace', text: 'Exhibition rules. Same arena, same waves. I put up 60 KOs this afternoon. Beat it and I\'ll leave.' },
      { who: 'wren', text: 'Also, the league\'s sponsors pulled out after the last tether cut. You start with half the usual coins.' },
      { who: 'keeper', text: 'That seems relevant to mention before he set the record.' },
      { who: 'dace', text: 'Excuses. Let\'s see it, rookie.' },
      { choice: [
        { label: 'You\'re on.', set: ['dace_respect'], lines: [
          { who: 'dace', text: 'Ha. Finally, someone with a spine.' },
        ] },
        { label: 'Why do you even want this?', set: ['dace_asked'], lines: [
          { who: 'dace', text: '...My mom was a Keeper. Last season. She didn\'t come home from the final either. Anything else?' },
          { who: 'tilly', text: 'Corvo. Ines Corvo. She was the best tactician in the league.' },
          { who: 'dace', text: 'Don\'t. Just play.' },
        ] },
      ] },
    ],
    w2s2_w3: [{ bark: true }, { who: 'dace', text: 'That\'s it? I had twenty by now.' }],
    w2s2_w6: [{ bark: true }, { who: 'pip', text: 'Floaters drift back up if you don\'t hit them hard enough! Hit them HARDER!' }],
    w2s2_outro: [
      { who: 'announcer', text: 'THE ROOKIE HOLDS THE SIEVE ON HALF A BUDGET!' },
      { who: 'dace', text: '...Fine. You\'re good. Lucky, but good.' },
      { who: 'dace', text: 'Listen. That badge on the Bruiser. My mom\'s was on the thing I fought last month, down in the regional arenas. Something down there is wearing our people\'s badges.' },
      { choice: [
        { label: 'Then help us find out what.', set: ['dace_ally'], lines: [
          { who: 'dace', text: 'Don\'t get sentimental. But... yeah. I\'ll be around.' },
        ] },
        { label: 'Stay out of my arena.', set: ['dace_rival'], lines: [
          { who: 'dace', text: 'Suit yourself. I\'ll find it before you do.' },
        ] },
      ] },
    ],
    w2s2_defeat: [
      { who: 'dace', text: 'Told you. Go again when you can count that high.' },
    ],

    w2s3_intro: [
      { narrate: 'Something big is wedged in the deepest gap of the Sieve, pushing the Driftborn up like a pump.' },
      { who: 'wren', text: 'Readings say it is hovering right under the floor. When it comes up, it will float over the pits.' },
      { who: 'tilly', text: 'Then it\'s Spiker food. And it will spit Floaters at you the whole time, so keep something hitting the air.' },
      { who: 'wren', text: 'Take this too. A Grabber. It catches one enemy and throws it wherever you aim it. Into your Sluggers, over a pit, off the edge.' },
      { who: 'pip', text: 'Grab! Throw! I wish I had arms!' },
      { who: 'dace', text: 'Need a hand, rookie?', if: 'dace_ally' },
      { who: 'dace', text: 'I\'ll set up on the left side. Don\'t take my KOs.', if: 'dace_ally' },
    ],
    w2s3_w2: [{ bark: true }, { who: 'wren', text: 'Grabbers can throw over pits. Try throwing straight down a gap.' }],
    w2s3_boss: [
      { narrate: 'The floor shakes. A pale shape the size of a house lifts out of the deepest pit.' },
      { who: 'announcer', text: 'WHAT IS THAT?' },
      { who: 'tilly', text: 'The Sifter. Spike it while it hovers!' },
    ],
    w2s3_outro: [
      { narrate: 'The Sifter drops back into the pit, and this time it doesn\'t come up. A voice drifts up after it, warped by the wind.' },
      { who: 'vane', text: 'Tilly. You kept my seat warm.' },
      { who: 'tilly', text: '...Marrow?' },
      { who: 'vane', text: 'Ten years falling gives a Keeper a lot of time to think. About who threw the last hit. About who closed the league and walked away.' },
      { who: 'vane', text: 'Come to Tidewheel. Bring your rookie. I want them to see what you did.' },
      { who: 'pip', text: 'I don\'t like them. Can I not like them?' },
    ],

    // ---------------- World 3 ----------------
    w3s1_intro: [
      { narrate: 'Tidewheel: the league\'s crown jewel. Its center platform circles the arena like a clock hand, sweeping fighters along with it.' },
      { who: 'wren', text: 'Next piece: a Zapper. Ranged pellets, no knockback, but they freeze on hit and they chew through shields.' },
      { who: 'tilly', text: 'Vane\'s Driftborn will be shielded. All of them. Vane always loved a good defense.' },
      { who: 'keeper', text: 'Tilly, what really happened at the final?' },
      { choice: [
        { label: 'Press her for the truth.', set: ['pushed_tilly'], lines: [
          { who: 'tilly', text: 'The tethers on Vane\'s side were already failing. I saw it. I swung anyway, because I wanted the title.' },
          { who: 'tilly', text: 'That\'s the truth. I\'ve been carrying it for ten years. Now play.' },
        ] },
        { label: 'Let it go for now.', set: ['trusted_tilly'], lines: [
          { who: 'tilly', text: '...Thank you. After this. I promise.' },
        ] },
      ] },
    ],
    w3s1_w2: [{ bark: true }, { who: 'wren', text: 'The moving platform carries enemies with it. Time your Sluggers to its swing.' }],
    w3s1_w5: [{ bark: true }, { who: 'pip', text: 'Zap! Zap! Shield go crunch!' }],
    w3s1_outro: [
      { who: 'wren', text: 'The platform motor was tampered with. Somebody installed a reverse gear.' },
      { who: 'wren', text: 'Keeper, I can fix it, or I can leave it in and rig it so we can flip it ourselves. Your call.' },
      { choice: [
        { label: 'Rig it. We can use that.', set: ['wren_trusted'], lines: [
          { who: 'wren', text: 'Ooh, I like you. Give me a night.' },
        ] },
        { label: 'Fix it. No surprises.', set: ['wren_safe'], lines: [
          { who: 'wren', text: 'Sensible. Boring, but sensible.' },
        ] },
      ] },
    ],

    w3s2_intro: [
      { narrate: 'The motor spins too fast tonight. The whole arena whirs like a fan.' },
      { who: 'dace', text: 'Armored ones incoming. Super armor. They don\'t flinch until they\'re above twenty percent.', if: 'dace_ally' },
      { who: 'tilly', text: 'Armored ones incoming. They ignore light hits until they\'ve taken some damage. Build them up, then hit hard.', ifNot: 'dace_ally' },
      { who: 'pip', text: 'Tilly. Can I say something?' },
      { who: 'tilly', text: 'You always say something.' },
      { who: 'pip', text: 'I can run faster. Wren left a dial in my back. It says "do not". Can I?' },
      { choice: [
        { label: 'Turn the dial, Pip.', set: ['pip_overclock'], lines: [
          { who: 'pip', text: 'WHEEEEEEE- I mean. Thank you. I feel very fast and slightly hot.' },
        ] },
        { label: 'Stay safe, buddy.', set: ['pip_safe'], lines: [
          { who: 'pip', text: 'Okay. You\'re right. I\'m already the best jabber. Mostly.' },
        ] },
      ] },
    ],
    w3s2_w1: [{ bark: true }, { who: 'wren', text: 'Platform is at double speed. Everything moves faster on it, including your launches.' }],
    w3s2_w4: [{ bark: true }, { who: 'tilly', text: 'Don\'t waste Sluggers on low-percent Armored ones. Build them first.' }],
    w3s2_outro: [
      { who: 'announcer', text: 'The crowd is on its feet! This rookie is the real thing!' },
      { who: 'vane', text: 'They are, aren\'t they. Shame. Moss, show them what the Tidewheel can really do.' },
      { who: 'dace', text: 'Moss? Elio Moss? He was a Keeper too. He trained with my mom.', if: 'dace_ally' },
    ],

    w3s3_intro: [
      { narrate: 'A figure rides the moving platform in, perfectly balanced, wearing a cracked league badge and a cloak of drifting fog.' },
      { who: 'vane', text: 'Elio Moss, the Tidecaller. He fell with me. He chose to stay.' },
      { who: 'tilly', text: 'Elio, it\'s me. Tilly. You don\'t have to do this.' },
      { narrate: 'Moss doesn\'t answer. The Tidewheel starts to turn backwards.' },
      { who: 'wren', text: 'He can flip the platform! Anything you launch along it gets dragged back on stage!', ifNot: 'wren_trusted' },
      { who: 'wren', text: 'He\'s flipping the platform, but so can we! I rigged the motor. Every time he flips it, I flip it back!', if: 'wren_trusted' },
    ],
    w3s3_w3: [{ bark: true }, { who: 'pip', text: 'The floor is going the wrong way! I am going the wrong way!' }],
    w3s3_boss: [
      { who: 'announcer', text: 'THE TIDECALLER TAKES THE STAGE!' },
      { who: 'tilly', text: 'Break the shield, then hit him off the outside edge, away from the platform!' },
    ],
    w3s3_outro: [
      { narrate: 'Moss sails past the blast line. A rope of light catches him and pulls him back onto the platform, unconscious. Wren\'s emergency tether.' },
      { who: 'wren', text: 'Got him! He\'s alive. Just... very cold.' },
      { who: 'tilly', text: 'They\'re not monsters. The ones with badges. They\'re our people. The Underdraft did something to them.' },
      { who: 'dace', text: 'Then my mom could still be down there.', if: 'dace_ally' },
      { who: 'vane', text: 'Clever. But you\'re still playing on my board, Tilly. Every arena hangs from one anchor. I\'m standing on it.' },
      { who: 'vane', text: 'Come down. Or I start cutting.' },
      { who: 'keeper', text: 'How do we even get down there?' },
      { who: 'wren', text: 'Not by jumping. We need maps of the Anchor Line. I know where some are. My old workshop, in the Glasshouse.' },
    ],

    // ---------------- World 4: Glasshouse Gardens ----------------
    w4s1_intro: [
      { narrate: 'Glasshouse Gardens: a dome of glass panes on the edge of the Ringworks, built so the arena crews could grow their own food. Wren grew up here.' },
      { who: 'wren', text: 'If anyone kept maps of the Anchor Line, it was me. They\'re in my old workshop, in the middle of the dome.' },
      { who: 'wren', text: 'Which is currently full of Driftborn. And vines. Why are there vines?' },
      { who: 'pip', text: 'Plants! I have never seen plants! Can I jab one?' },
      { who: 'wren', text: 'New tower for this one. A Gale. It\'s a big fan. Floaters drift back on stage, so blow them the other way.' },
      { who: 'tilly', text: 'The vines slow everything on the path. That means crowds. Spinners and Gales love crowds.' },
    ],
    w4s1_w2: [{ bark: true }, { who: 'wren', text: 'Point Gales at the edge. Floaters can\'t recover against a headwind.' }],
    w4s1_w5: [{ bark: true }, { who: 'pip', text: 'The vines are grabbing my feet! I don\'t have feet! How are they doing that?' }],
    w4s1_outro: [
      { who: 'wren', text: 'Workshop door\'s jammed. Give me one more night and I\'ll have it open.' },
      { who: 'tilly', text: 'Rookie. These vines grow from the floor drains. Straight up from the Underdraft.' },
      { who: 'keeper', text: 'So something down there is growing them on purpose.' },
    ],

    w4s2_intro: [
      { narrate: 'The vines have cracked the dome overnight. Panes of glass hang by threads above the arena.' },
      { who: 'wren', text: 'Don\'t stand under anything heavy. Actually, don\'t stand anywhere. Glass falls on whatever is below it.' },
      { who: 'dace', text: 'Your towers too. Spread them out so one pane doesn\'t take out three.', if: 'dace_ally' },
      { who: 'tilly', text: 'Spread your towers out. One pane should never be able to stun three of them.', ifNot: 'dace_ally' },
    ],
    w4s2_w3: [{ bark: true }, { who: 'pip', text: 'Glass! Falling! Bonk! Ha, it bonked a Brick!' }],
    w4s2_w6: [{ bark: true }, { who: 'wren', text: 'Almost through the door. Keep them off me!' }],
    w4s2_outro: [
      { narrate: 'Wren\'s workshop is exactly as it was ten years ago: dusty, cluttered, and full of half-built strikers.' },
      { who: 'wren', text: 'The maps are here. And... this isn\'t mine. A logbook. "Tether inspection, final week. I. Corvo."' },
      { who: 'wren', text: 'Ines Corvo flagged every tether on the final stage as failing. Three days before the match. Someone signed it off anyway.' },
      { who: 'tilly', text: 'Whose signature?' },
      { who: 'wren', text: '"O. Hale, Commissioner." The same Hale who reopened the league last month.' },
      { choice: [
        { label: 'Tell Dace about his mom\'s logbook now.', set: ['dace_told'], lines: [
          { who: 'dace', text: '...She knew. She knew and they sent her out there anyway.' },
          { who: 'dace', text: 'Thank you for telling me. I mean it.', if: 'dace_ally' },
          { who: 'dace', text: 'I still don\'t like you. But thanks.', if: 'dace_rival' },
        ] },
        { label: 'Wait until we have proof.', set: ['dace_waited'], lines: [
          { who: 'tilly', text: 'Fair. A logbook is a start. We need the league\'s own records.' },
        ] },
      ] },
    ],

    w4s3_intro: [
      { narrate: 'The vines pull back all at once, toward the center of the dome, and something stands up out of them.' },
      { who: 'pip', text: 'That is a very big plant.' },
      { who: 'wren', text: 'It\'s feeding the Driftborn. Anything standing near it heals its damage back down.' },
      { who: 'tilly', text: 'Then don\'t fight near it. Pull them away first, then launch. Grabbers and Gales.' },
    ],
    w4s3_w2: [{ bark: true }, { who: 'wren', text: 'Watch the green glow. Anything inside it is healing.' }],
    w4s3_boss: [
      { who: 'announcer', text: 'Live from the Gardens: it\'s THE GARDENER!' },
      { who: 'tilly', text: 'Launch the small ones out of its reach, then go for the big one.' },
    ],
    w4s3_outro: [
      { narrate: 'The Gardener topples over the blast line, roots and all. Under the dome, the vines go grey and fall away.' },
      { who: 'wren', text: 'The maps show the Anchor Line, and one lift that goes all the way down. It leaves from Frostline Docks.' },
      { who: 'wren', text: 'The key cards for it are kept at league headquarters. On Stormspire.' },
      { who: 'tilly', text: 'Hale\'s office. Good. I have a few questions for Hale anyway.' },
    ],

    // ---------------- World 5: Stormspire ----------------
    w5s1_intro: [
      { narrate: 'Stormspire: the highest arena in the Ringworks, home of the league offices, wrapped in a storm that hasn\'t stopped in fifty years.' },
      { who: 'announcer', text: 'Big night, folks! The rookie\'s first match at headquarters, with Commissioner Hale watching from the box!' },
      { who: 'tilly', text: 'Lightning hits random spots on the stage. On an enemy, it\'s free damage. On your towers, it stuns them.' },
      { who: 'tilly', text: 'Here. My old Trappers. Lay them on the path and they hold whatever steps in. Nice for setting up lightning strikes.' },
      { who: 'pip', text: 'I am made of metal. I would like to be inside now.' },
    ],
    w5s1_w2: [{ bark: true }, { who: 'tilly', text: 'Trap them under the flashing spots. Let the sky do the work.' }],
    w5s1_w6: [{ bark: true }, { who: 'pip', text: 'My antenna is buzzing! I don\'t have an antenna! Why is it buzzing!' }],
    w5s1_outro: [
      { who: 'announcer', text: 'The rookie wins in the storm! Commissioner, any words?' },
      { narrate: 'The box is empty. Commissioner Hale has already left.' },
      { who: 'wren', text: 'Lift key cards are in the archive on the top floor. So are the old match records. If we\'re fast.' },
    ],

    w5s2_intro: [
      { narrate: 'The archive is up a spiral of open platforms. The wind changes direction every few minutes.' },
      { who: 'wren', text: 'Hold this arena while I get into the archive. The wind will flip every wave, so plan both sides.' },
      { who: 'dace', text: 'I\'m going in with Wren. If those records say anything about my mom, I want to read it myself.', if: 'dace_told' },
      { who: 'tilly', text: 'Rookie, I\'m staying out here with you. Some things I should hear from the records, not from Hale.' },
    ],
    w5s2_w1: [{ bark: true }, { who: 'tilly', text: 'Wind is blowing left this wave. Next wave it\'ll be right.' }],
    w5s2_w5: [{ bark: true }, { who: 'wren', text: 'I\'m in! Oh, this is bad. This is very bad.' }],
    w5s2_outro: [
      { who: 'wren', text: 'Hale knew. The tethers were failing, and Hale ran the final anyway, because the ticket sales were the biggest in league history.' },
      { who: 'wren', text: 'Then after the fall, Hale shut the league down and blamed it on "a tragic accident between competitors".' },
      { who: 'tilly', text: 'Between competitors. Between me and Marrow. Ten years I believed that.' },
      { who: 'dace', text: 'My mom wasn\'t a tragic accident. She was a cost.', if: 'dace_told' },
      { narrate: 'Somewhere above, a heavy door slides open. Something big and boxy steps out of Hale\'s office.' },
    ],

    w5s3_intro: [
      { who: 'announcer', text: 'Uh, folks, the Commissioner has sent out... league security?' },
      { narrate: 'A tall grey machine stamps onto the stage. Its chest reads COMPLIANCE.' },
      { who: 'wren', text: 'That\'s an Auditor bot. Built to catch illegal moves. It learns whatever you hit it with and stops taking damage from it.' },
      { who: 'tilly', text: 'So never hit it the same way twice. Rotate your towers, rookie. Everything you have.' },
      { who: 'pip', text: 'I have only one move. I will do it in many different moods.' },
    ],
    w5s3_w4: [{ bark: true }, { who: 'tilly', text: 'Stale moves are harsher tonight. Spread the hits around.' }],
    w5s3_boss: [
      { who: 'announcer', text: 'THE AUDITOR IS ON THE FIELD!' },
      { who: 'wren', text: 'Every tower that hits it gets weaker against it. Mix it up!' },
    ],
    w5s3_outro: [
      { narrate: 'The Auditor tips off Stormspire and falls into the clouds. The archive door hangs open. Wren comes out holding the lift key cards and a stack of records.' },
      { who: 'announcer', text: 'Folks, I am being told to cut the feed. I am... not going to cut the feed.' },
      { who: 'keeper', text: 'We could put these records on the broadcast right now.' },
      { choice: [
        { label: 'Put it all on the broadcast.', set: ['truth_public'], lines: [
          { who: 'announcer', text: 'Ladies, gents and bots, I have something to read you. It\'s about the last final.' },
          { narrate: 'The stands go silent while the logbook is read out. Then the whole crowd turns to look at the Commissioner\'s empty box.' },
          { who: 'tilly', text: 'Ten years of everyone thinking it was my fault. Thank you, rookie.' },
        ] },
        { label: 'Keep it quiet until everyone is home.', set: ['truth_kept'], lines: [
          { who: 'tilly', text: 'Smart. Hale still controls the lifts. Let\'s use the key while it still works.' },
        ] },
      ] },
    ],

    // ---------------- World 6: Frostline Docks ----------------
    w6s1_intro: [
      { narrate: 'Frostline Docks: the cargo port under the arenas, where supply barges once tied up. The cold from the Underdraft has frozen it solid.' },
      { who: 'wren', text: 'The lift is at the far end of the docks. Everything between here and there is ice, and holes in the ice.' },
      { who: 'wren', text: 'I built you something new. Remember the rope that caught Moss? It\'s a tower now. A Tether hooks an enemy, drags it in, and makes it lighter. Light things fly.' },
      { who: 'tilly', text: 'On ice, a launched enemy keeps sliding. Aim at the holes and let them skate in.' },
    ],
    w6s1_w2: [{ bark: true }, { who: 'pip', text: 'Wheee! Wait. They\'re sliding at me now. Not wheee.' }],
    w6s1_w6: [{ bark: true }, { who: 'wren', text: 'Tether the heavy ones. Lighter Bricks slide much farther.' }],
    w6s1_outro: [
      { who: 'wren', text: 'Lift\'s here. It\'s frozen, but I can thaw it. I need the power cell from Pip.' },
      { who: 'pip', text: 'From... me? My cell? The one that makes me Pip?' },
      { who: 'wren', text: 'Just to read it. There\'s something stored on it. A recording, from ten years ago.' },
    ],

    w6s2_intro: [
      { narrate: 'While Wren works on the lift, Pip\'s old memory plays on the dock\'s cargo screen.' },
      { narrate: 'It\'s the final. Seen from the floor, from a little Jabber unit standing at Marrow Vane\'s feet.' },
      { who: 'pip', text: 'That\'s... me. I was Vane\'s Jabber. I don\'t remember it.' },
      { narrate: 'On the screen, the tethers snap. The platform tips. Vane doesn\'t jump for safety. Vane runs the other way, toward Ines Corvo and Elio Moss, and holds on to them as everything falls.' },
      { who: 'tilly', text: '...Marrow tried to save them.' },
      { who: 'pip', text: 'And then Vane threw me. Up. Back onto the stage. Somebody put me in a box after that.' },
      { who: 'wren', text: 'The lift needs a few more minutes, and the Driftborn are coming. Pip, you\'re all we\'ve got set up.' },
      { who: 'pip', text: 'Then I will jab. For Vane. And for you. Mostly for you.' },
    ],
    w6s2_w3: [{ bark: true }, { who: 'wren', text: 'Power\'s back to the build pads! Everything else is unlocked.' }],
    w6s2_w6: [{ bark: true }, { who: 'pip', text: 'I remember now. Vane taught me to jab. Vane said I had good rhythm.' }],
    w6s2_outro: [
      { who: 'keeper', text: 'Pip, are you okay?' },
      { who: 'pip', text: 'I think so. I think I want to go and say thank you.' },
      { who: 'tilly', text: 'Then we\'ll take you to say it.' },
      { narrate: 'The lift groans. Ice cracks along the whole length of the docks. Something under the water is waking up.' },
    ],

    w6s3_intro: [
      { narrate: 'The ice splits. A hunched, frost-covered shape heaves itself onto the dock, as big as a barge.' },
      { who: 'wren', text: 'Rimeback. It guards the lift. And its breath freezes towers solid for a few seconds.' },
      { who: 'tilly', text: 'Spread your towers so it can\'t freeze them all at once. And use the ice. It slides like everything else.' },
      { who: 'pip', text: 'I am still holding the dial Wren told me not to touch. I am still not touching it.', if: 'pip_safe' },
    ],
    w6s3_w4: [{ bark: true }, { who: 'pip', text: 'I\'m frozen! I\'m a Pip-sicle! Someone hit something for me!' }],
    w6s3_boss: [
      { who: 'announcer', text: '(on a crackly dock radio) ...RIMEBACK! Somebody tell me what a Rimeback is!' },
      { who: 'tilly', text: 'Heavy as anything. Soften it up, then slide it into a hole.' },
    ],
    w6s3_outro: [
      { narrate: 'Rimeback slides off the end of the dock and drops into the fog without a sound. The lift doors open.' },
      { who: 'wren', text: 'Lift\'s ready. One way down. Everybody in.' },
      { who: 'dace', text: 'I\'m coming. If my mom is down there, I\'m bringing her up.', if: 'dace_ally' },
      { who: 'dace', text: 'Don\'t wait for me. I\'ll find my own way down.', if: 'dace_rival' },
      { who: 'vane', text: 'There you are. Come down, Tilly. Bring the little one.' },
    ],

    // ---------------- World 7: The Underdraft ----------------
    w7s1_intro: [
      { narrate: 'Below every arena runs the Anchor Line, one great chain holding the Ringworks up. The Frostline lift carries you down past the blast line, into the Underdraft.' },
      { who: 'wren', text: 'Gravity is weaker down here. Everything you launch flies farther. Everything they do too.' },
      { who: 'pip', text: 'I feel floaty. I feel like a balloon. A balloon with fists.' },
      { who: 'tilly', text: 'And I\'m done watching from the booth. Put me on the field as a Coach. Every striker near me hits harder.' },
      { who: 'tilly', text: 'Keep your guard up, rookie. Vane will throw everything at us before we reach the anchor.' },
    ],
    w7s1_w2: [{ bark: true }, { who: 'wren', text: 'Low gravity: Floaters recover even more easily. Finish them hard or not at all.' }],
    w7s1_w5: [{ bark: true }, { who: 'tilly', text: 'I can see the anchor. Hold on.' }],
    w7s1_outro: [
      { narrate: 'At the bottom of the line, a platform hangs alone in the fog. It\'s the old final stage. Vane\'s side of it, ten years drifting.' },
      { who: 'keeper', text: 'There are more of them. The ones with badges. All standing still.' },
      { who: 'tilly', text: 'Vane didn\'t just survive down here. Vane has been collecting every Keeper who ever fell.' },
    ],

    w7s2_intro: [
      { narrate: 'The old final stage drifts in the fog, tilted and half-sunk, its stands still full of empty seats.' },
      { narrate: 'Fallen Keepers stand among the seats, perfectly still, badges glowing purple.' },
      { who: 'wren', text: 'Fog is thick here. You won\'t see what\'s coming until it\'s right on top of a tower.' },
      { who: 'tilly', text: 'Then cover the whole path. Zappers for range, Trappers to hold them where you can see them.' },
    ],
    w7s2_w3: [{ bark: true }, { who: 'pip', text: 'I can\'t see anything! I am jabbing very confidently anyway!' }],
    w7s2_w7: [{ bark: true }, { who: 'wren', text: 'Every shield you break, one of those badges flickers. Keep going.' }],
    w7s2_outro: [
      { narrate: 'At the top of the stands, one Keeper steps forward. A long coat, a scarred badge, and a clipboard of battle plans she still carries ten years later.' },
      { who: 'dace', text: 'Mom.', if: 'dace_ally' },
      { who: 'dace', text: 'Mom?', if: 'dace_rival' },
      { who: 'vane', text: 'Ines Corvo. The best tactician the league ever had. She\'ll be calling the waves now.' },
    ],

    w7s3_intro: [
      { who: 'tilly', text: 'Ines plans everything. Every wave will be built to beat whatever you set up in the last one.' },
      { who: 'dace', text: 'She always opened with shields and saved her heavies for last. Get Zappers up early and keep a Slugger in reserve.', if: 'dace_ally' },
      { who: 'dace', text: 'Stay out of my way. I\'ll get her back myself.', if: 'dace_rival' },
      { who: 'wren', text: 'Her badge is the brightest one. Knock her past the blast line and I\'ll catch her with a tether.' },
    ],
    w7s3_w4: [{ bark: true }, { who: 'tilly', text: 'She\'s countering you. Change one tower between waves.' }],
    w7s3_boss: [
      { who: 'announcer', text: '(very faint) ...THE HOLLOW TACTICIAN...' },
      { who: 'dace', text: 'Mom, it\'s me. It\'s Dace. Please.' },
    ],
    w7s3_outro: [
      { narrate: 'Ines flies past the blast line. Wren\'s rope of light snaps out and catches her. Her badge flickers, fades from purple to gold, and she opens her eyes.' },
      { who: 'dace', text: 'Mom!' },
      { who: 'dace', text: 'Mom... I\'m sorry I didn\'t come sooner.', if: 'dace_rival' },
      { narrate: 'Ines looks at her son for a long time. Then at the clipboard in her hands. Then at you.' },
      { who: 'dace', text: 'She says thank you. And she says your Slugger placement is sloppy.', if: 'dace_ally' },
      { who: 'tilly', text: 'Rest, Ines. We\'ll get you home.' },
    ],

    // ---------------- World 8: The Anchor ----------------
    w8s1_intro: [
      { who: 'vane', text: 'Every fallen Keeper, Tilly. Every one the league forgot. They\'ll be my last defense.' },
      { who: 'dace', text: 'Then we fight beside each other. I\'ve got your left flank, Keeper.', if: 'dace_ally' },
      { who: 'dace', text: 'Fine. You hold your side, I\'ll hold mine. Don\'t slow me down.', if: 'dace_rival' },
      { who: 'dace', text: 'And Mom\'s calling the waves for us this time.' },
      { who: 'announcer', text: '(faint, from far above) The whole Ringworks is listening, rookie! We know the truth now! Go get them!', if: 'truth_public' },
      { who: 'wren', text: 'Rigged gear\'s here too. Spare parts are on the house tonight.', if: 'wren_trusted' },
      { who: 'pip', text: 'I\'m still overclocked! I am SO overclocked!', if: 'pip_overclock' },
      { who: 'tilly', text: 'Old moves for the last night. Watch me, rookie.', if: 'tilly_old_moves' },
      { narrate: 'Everyone who stood with you lends a hand. Check your perks before the first wave.' },
    ],
    w8s1_w3: [{ bark: true }, { who: 'pip', text: 'They\'re mixing everything! Shields AND armor AND bouncing! That\'s so many ands!' }],
    w8s1_w6: [{ bark: true }, { who: 'wren', text: 'Every KO down here makes a badge glow. I think they\'re waking up.' }],
    w8s1_outro: [
      { narrate: 'One by one the fallen Keepers stop where they stand. Their badges flicker, then glow steady.' },
      { who: 'wren', text: 'Their badges are linked to Vane. Every hit we land on Vane weakens the link.' },
      { who: 'vane', text: 'Enough. Meet me on the Anchor Line.' },
    ],

    w8s2_intro: [
      { narrate: 'The Anchor Line: one great chain, wide as a road, stretching up through the fog to every arena in the Ringworks. You climb onto it.' },
      { who: 'wren', text: 'The chain sways. Every wave, the blast lines shift with it. Watch the edges.' },
      { who: 'wren', text: 'And Tilly... look at the chain. It\'s cracked. Badly. It should have broken years ago.' },
      { who: 'tilly', text: 'Then what\'s holding it together?' },
      { narrate: 'Wrapped around every cracked link is a band of purple fog. The same fog as the badges.' },
    ],
    w8s2_w3: [{ bark: true }, { who: 'pip', text: 'The floor is moving! I will pretend this is fun!' }],
    w8s2_w8: [{ bark: true }, { who: 'wren', text: 'Last stretch. Vane\'s at the top of this section.' }],
    w8s2_outro: [
      { who: 'vane', text: 'You see it now. The anchor failed the same night I fell. Hale never fixed it. Nobody ever checked.' },
      { who: 'vane', text: 'I\'ve been holding the Ringworks up for ten years, Tilly. Me, and every Keeper I could catch.' },
      { who: 'vane', text: 'The tethers I cut were the ones I couldn\'t hold anymore. I needed you down here. I needed someone who could take over.' },
      { who: 'tilly', text: 'Then why fight us?' },
      { who: 'vane', text: 'Because I need to know your rookie is strong enough to carry it. One last match. Then I can let go.' },
    ],

    w8s3_intro: [
      { narrate: 'Marrow Vane steps onto the final stage. Still wearing the champion\'s colors, faded grey from ten years of fog.' },
      { who: 'vane', text: 'You know what the worst part was, Tilly? Not the fall. Nobody came looking.' },
      { who: 'tilly', text: 'I did. For two years. The league stopped me. I should have kept going.', if: 'pushed_tilly' },
      { who: 'tilly', text: 'I know. I should have kept looking.', ifNot: 'pushed_tilly' },
      { who: 'pip', text: 'Vane. It\'s me. Pip. You threw me back up. Thank you.' },
      { who: 'vane', text: '...Pip. You got so loud.' },
      { who: 'vane', text: 'Then let\'s finish the final. Your rookie against me. Winner takes the Ringworks.' },
      { choice: [
        { label: 'I\'m not doing this for a title.', set: ['ending_mercy'], lines: [
          { who: 'keeper', text: 'I\'m doing it to bring them home. You too, if you\'ll let me.' },
          { who: 'vane', text: '...We\'ll see if you still mean that at 200 percent.' },
        ] },
        { label: 'Then let\'s finish it.', set: ['ending_title'], lines: [
          { who: 'vane', text: 'Good. I hate a speech.' },
        ] },
      ] },
    ],
    w8s3_w4: [{ bark: true }, { who: 'tilly', text: 'Halfway. Save your best towers\' upgrades for Vane.' }],
    w8s3_boss: [
      { who: 'announcer', text: '(faintly, from far above) ...is this thing on? FOLKS, THE FINAL IS BACK ON!' },
      { who: 'vane', text: 'Phase one. Let\'s see your fundamentals.' },
    ],
    w8s3_phase2: [
      { who: 'vane', text: 'Not bad. But down here, I don\'t have to keep my damage.' },
      { narrate: 'The fog pours into Vane. The damage counter drops back to 0%.' },
      { who: 'pip', text: 'That is EXTREMELY cheating!' },
    ],
    w8s3_phase3: [
      { who: 'vane', text: 'The Underdraft won\'t let me fall. It never let me fall.' },
      { who: 'wren', text: 'Normal blast lines won\'t hold Vane now! Launch past the far line, the one by the anchor!' },
    ],
    w8s3_outro: [
      { narrate: 'The last hit lands. Vane flies past the far blast line, and this time, there is no fog to catch them.' },
      { narrate: 'A rope of light does instead.', if: 'ending_mercy' },
      { who: 'tilly', text: 'Got you. Took me ten years, Marrow. Got you.', if: 'ending_mercy' },
      { who: 'vane', text: '...You came down.', if: 'ending_mercy' },
      { narrate: 'Vane falls into the Underdraft. The badges on every fallen Keeper flare white, then go quiet. Free.', if: 'ending_title' },
      { who: 'tilly', text: 'Rest, Marrow. The league owes you that much.', if: 'ending_title' },
      { narrate: 'All around the anchor, the fallen Keepers blink, shake off the fog, and look up toward the lights.' },
      { narrate: 'The purple fog drains from the Anchor Line. Wren\'s crew is already bolting new links into place, sent down by a league that finally has to listen.' },
      { who: 'dace', text: 'Mom says that was the best final she\'s ever seen. Don\'t let it go to your head.' },
      { who: 'wren', text: 'Lift\'s working. Everybody up. Carefully. One at a time. I am NOT redoing these tethers.' },
      { who: 'pip', text: 'We won! Did we win? We won! Is it Tuesday now?' },
      { narrate: 'Three weeks later, the Ringworks League opens its first full season in ten years. On the poster: three Keepers, a coach, a tactician, an engineer, and a very small Jabber.' },
      { who: 'announcer', text: 'Exhibition season starts tonight. And they\'re saying the new champion might even show up.' },
      { narrate: 'Commissioner Hale was found trying to leave the Ringworks on a cargo barge. It did not go well for Hale.', if: 'truth_public' },
      { narrate: 'Thanks for playing. Exhibition mode is unlocked.' },
    ],
    w8s3_defeat: [
      { who: 'vane', text: 'Same ending as last time, Tilly. Again?' },
      { who: 'tilly', text: 'Again. Rookie, get up. Mix your towers. Vane punishes repetition.' },
    ],

    ep_intro: [
      { who: 'announcer', text: 'Welcome to Exhibition Season! Endless waves, no story, just you and the Plaza.' },
      { who: 'pip', text: 'I\'m back in the box! Just kidding. I\'m right here. Jab jab.' },
    ],
  };

  const defeatGeneric = [
    { who: 'tilly', text: 'That\'s four stocks. Shake it off, rookie. Look at what got through and plan around it.' },
    { who: 'pip', text: 'We lost! But we learned! Mostly we lost.' },
  ];

  // Short tips shown on the stage-select screen. Rotated at random.
  const tips = [
    'Enemies start every wave at 0%. Build their damage before you try to launch them.',
    'Repeated hits from the same tower lose power. Mix tower types for longer combos.',
    'Big hits freeze the action for a split second. That\'s your cue that the knockback was strong.',
    'Spikers over pits are an instant KO. Spinners and Grabbers can push enemies into position.',
    'Shields block everything until they break. Zappers and Jabbers break them fastest.',
    'Floaters drift back to the stage if your launch is too weak. Finish them with a Slugger.',
    'Armored enemies shrug off hitstun under 20%. Build them up before you commit a big hit.',
    'Press B at any time for the boss key. Press Space or P to pause.',
  ];

  window.KD = window.KD || {};
  window.KD.StoryData = { characters, bosses, chapters, epilogue, scenes, defeatGeneric, tips, themes, enemyBarks };
})();

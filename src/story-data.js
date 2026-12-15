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
//   arenas:  'flat' (Breakwater Plaza), 'pits' (The Sieve), 'moving' (Tidewheel); the finale reuses 'flat'
//            with theme: 'underdraft' (dark palette + low_gravity modifier)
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
    vane: {
      name: 'Marrow Vane', title: 'The Champion Who Fell', weight: 220, traits: ['shield', 'armor', 'recovery', 'phases:3'],
      note: 'Three phases. Phase 2 heals damage % to 0 once. Phase 3 recovers from any KO unless launched past the far blast line.',
    },
  };

  const chapters = [
    {
      id: 'ch1',
      title: 'Chapter 1: Breakwater Plaza',
      blurb: 'The Ringworks League reopens after ten quiet years. Your first night as a Keeper goes badly.',
      arena: 'flat',
      stages: [
        {
          id: '1-1', title: 'Opening Night', arena: 'flat', waves: 4,
          enemies: ['blob'], unlocks: ['jabber', 'slugger'],
          goal: 'Survive 4 waves.', bonus: { text: 'Lose no stocks', stat: 'stocksLost', max: 0 },
          intro: 'c1s1_intro', barks: { 2: 'c1s1_w2', 4: 'c1s1_w4' }, outro: 'c1s1_outro',
        },
        {
          id: '1-2', title: 'Heavy Weather', arena: 'flat', waves: 5,
          enemies: ['blob', 'brick', 'bouncer'], unlocks: ['spinner'],
          modifiers: ['wind_right'],
          goal: 'Survive 5 waves while a crosswind pushes launches to the right.',
          intro: 'c1s2_intro', barks: { 1: 'c1s2_w1', 3: 'c1s2_w3' }, outro: 'c1s2_outro',
        },
        {
          id: '1-3', title: 'Grumble', arena: 'flat', waves: 5, boss: 'grumble',
          enemies: ['blob', 'brick', 'bouncer', 'guard'],
          goal: 'Defeat Grumble on wave 5.',
          intro: 'c1s3_intro', barks: { 2: 'c1s3_w2' }, bossIntro: 'c1s3_boss', outro: 'c1s3_outro',
        },
      ],
    },
    {
      id: 'ch2',
      title: 'Chapter 2: The Sieve',
      blurb: 'A stadium full of holes, and something underneath pushing the Driftborn up through them.',
      arena: 'pits',
      stages: [
        {
          id: '2-1', title: 'Mind the Gaps', arena: 'pits', waves: 5,
          enemies: ['blob', 'bouncer', 'guard'], unlocks: ['spiker'],
          goal: 'Survive 5 waves.', bonus: { text: '10 pit KOs', stat: 'pitKOs', min: 10 },
          intro: 'c2s1_intro', barks: { 1: 'c2s1_w1', 4: 'c2s1_w4' }, outro: 'c2s1_outro',
        },
        {
          id: '2-2', title: 'Rival Night', arena: 'pits', waves: 6,
          enemies: ['blob', 'brick', 'guard', 'floater'],
          modifiers: ['budget_tight'],
          goal: 'Survive 6 waves on half coins.', bonus: { text: 'Beat Dace\'s 60 KOs', stat: 'kos', min: 61 },
          intro: 'c2s2_intro', barks: { 3: 'c2s2_w3', 6: 'c2s2_w6' }, outro: 'c2s2_outro', defeat: 'c2s2_defeat',
        },
        {
          id: '2-3', title: 'What the Sieve Holds', arena: 'pits', waves: 6, boss: 'sifter',
          enemies: ['floater', 'bouncer', 'guard', 'brick'], unlocks: ['grabber'],
          goal: 'Defeat The Sifter on wave 6.',
          intro: 'c2s3_intro', barks: { 2: 'c2s3_w2' }, bossIntro: 'c2s3_boss', outro: 'c2s3_outro',
        },
      ],
    },
    {
      id: 'ch3',
      title: 'Chapter 3: Tidewheel',
      blurb: 'The league\'s grandest arena turns like a clock. Someone has been winding it backwards.',
      arena: 'moving',
      stages: [
        {
          id: '3-1', title: 'Clockwork Crowd', arena: 'moving', waves: 6,
          enemies: ['guard', 'floater', 'bouncer', 'blob'], unlocks: ['zapper'],
          goal: 'Survive 6 waves.', bonus: { text: 'Break 15 shields', stat: 'shieldBreaks', min: 15 },
          intro: 'c3s1_intro', barks: { 2: 'c3s1_w2', 5: 'c3s1_w5' }, outro: 'c3s1_outro',
        },
        {
          id: '3-2', title: 'Iron Tide', arena: 'moving', waves: 6,
          enemies: ['armored', 'brick', 'guard', 'floater'], unlocks: ['gale'],
          modifiers: ['fast_platform'],
          goal: 'Survive 6 waves with the platform at double speed.',
          intro: 'c3s2_intro', barks: { 1: 'c3s2_w1', 4: 'c3s2_w4' }, outro: 'c3s2_outro',
        },
        {
          id: '3-3', title: 'Tidecaller', arena: 'moving', waves: 7, boss: 'tidecaller',
          enemies: ['armored', 'guard', 'floater', 'bouncer', 'brick'], unlocks: ['trapper'],
          goal: 'Defeat Tidecaller Moss on wave 7.',
          intro: 'c3s3_intro', barks: { 3: 'c3s3_w3' }, bossIntro: 'c3s3_boss', outro: 'c3s3_outro',
        },
      ],
    },
    {
      id: 'ch4',
      title: 'Chapter 4: The Underdraft',
      blurb: 'Every arena is tethered to the same anchor. Marrow Vane is cutting the ropes.',
      arena: 'flat', theme: 'underdraft',
      stages: [
        {
          id: '4-1', title: 'Below the Blast Line', arena: 'flat', theme: 'underdraft', waves: 6,
          enemies: ['blob', 'brick', 'bouncer', 'guard', 'floater', 'armored'],
          modifiers: ['low_gravity'], unlocks: ['tether'],
          goal: 'Survive 6 waves in low gravity. Everything flies farther, yours and theirs.',
          intro: 'c4s1_intro', barks: { 2: 'c4s1_w2', 5: 'c4s1_w5' }, outro: 'c4s1_outro',
        },
        {
          id: '4-2', title: 'Every Keeper', arena: 'flat', theme: 'underdraft', waves: 7,
          enemies: ['blob', 'brick', 'bouncer', 'guard', 'floater', 'armored'],
          modifiers: ['low_gravity', 'mixed_waves'], unlocks: ['coach'],
          goal: 'Survive 7 mixed waves. Your allies each add a perk based on your choices.',
          intro: 'c4s2_intro', barks: { 3: 'c4s2_w3', 6: 'c4s2_w6' }, outro: 'c4s2_outro',
          perks: [
            { if: 'dace_ally', perk: 'dace_slugger_crit', desc: 'Dace tunes your Sluggers: 10% chance to double knockback.' },
            { if: 'wren_trusted', perk: 'wren_cheap_upgrades', desc: 'Wren\'s spare parts: upgrades cost 20% less.' },
            { if: 'pip_overclock', perk: 'pip_jabber_speed', desc: 'Overclocked Pip: Jabbers attack 15% faster.' },
            { if: 'tilly_old_moves', perk: 'tilly_sweetspot', desc: 'Tilly\'s old moves: Slugger sweet spot is 50% larger.' },
          ],
        },
        {
          id: '4-3', title: 'The Champion Who Fell', arena: 'flat', theme: 'underdraft', waves: 8, boss: 'vane', modifiers: ['low_gravity'],
          enemies: ['blob', 'brick', 'bouncer', 'guard', 'floater', 'armored'],
          goal: 'Defeat Marrow Vane. Three phases.',
          intro: 'c4s3_intro', barks: { 4: 'c4s3_w4' }, bossIntro: 'c4s3_boss',
          bossPhases: { 2: 'c4s3_phase2', 3: 'c4s3_phase3' },
          outro: 'c4s3_outro', defeat: 'c4s3_defeat',
        },
      ],
    },
  ];

  // Unlocked after 4-3. Optional endless/bonus stage with no story pressure.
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
    // ---------------- Chapter 1 ----------------
    c1s1_intro: [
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
    c1s1_w2: [{ bark: true }, { who: 'pip', text: 'Jab jab jab! Look at that percent go!' }],
    c1s1_w4: [{ bark: true }, { who: 'tilly', text: 'Last wave. Let them pile up in front of a Slugger, then swing.' }],
    c1s1_outro: [
      { who: 'announcer', text: 'AND THE ROOKIE HOLDS THE PLAZA! What a debut!' },
      { who: 'tilly', text: 'Not bad. Not good, but not bad.' },
      { who: 'keeper', text: 'Tilly, where did those things come from?' },
      { who: 'tilly', text: 'Up. They always come up. Ask me again when we have both had some sleep.' },
    ],

    c1s2_intro: [
      { narrate: 'Two nights later. The Driftborn came back, and so did the crowd. Bigger, this time.' },
      { who: 'wren', text: 'You must be Tilly\'s new Keeper. Wren Oduya, I keep the arenas from falling. Mostly.' },
      { who: 'wren', text: 'Heads up: the tethers on the Plaza are loose tonight. You will get a crosswind. Everything you launch drifts right.' },
      { who: 'pip', text: 'Wind! I love wind! Wind is just air being enthusiastic!' },
      { who: 'wren', text: 'Also, I fixed this old Spinner unit. It spins. It pushes crowds back down the path. Try not to break it.' },
      { who: 'tilly', text: 'Watch the big grey ones. Bricks. You will not launch those at low damage. Soften them first.' },
    ],
    c1s2_w1: [{ bark: true }, { who: 'wren', text: 'Wind is pushing right. Put your finishers on the left so it carries them off.' }],
    c1s2_w3: [{ bark: true }, { who: 'pip', text: 'That one jumped over my jab! Rude! Bouncers are RUDE!' }],
    c1s2_outro: [
      { who: 'wren', text: 'Tilly. The tethers did not come loose. Someone cut them. Clean cuts, from underneath.' },
      { who: 'tilly', text: '...' },
      { who: 'keeper', text: 'Who would be under the arena?' },
      { who: 'tilly', text: 'Nobody. Nobody living, anyway.' },
    ],

    c1s3_intro: [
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
    c1s3_w2: [{ bark: true }, { who: 'tilly', text: 'Guards! Those carry shields too. Practice on them.' }],
    c1s3_boss: [
      { who: 'announcer', text: 'HERE IT COMES! GRUMBLE, THE PLAZA BRUISER!' },
      { who: 'pip', text: 'I take it back. I am medium brave.' },
    ],
    c1s3_outro: [
      { narrate: 'Grumble tips over the blast line and falls without a sound. As it drops, something catches the light: a league badge, bolted to its chest.' },
      { who: 'wren', text: 'That\'s a Keeper badge. Old style. From the last season, before the league shut down.' },
      { who: 'keeper', text: 'Tilly. What happened ten years ago?' },
      { who: 'tilly', text: 'The final. Marrow Vane against me. Best Keeper I ever saw. I launched the last hit, and Vane\'s whole platform went over the edge with it.' },
      { who: 'tilly', text: 'They closed the league that night. Nobody ever found the platform. Or Vane.' },
      { who: 'pip', text: 'So... where did Grumble get the badge?' },
      { narrate: 'Far below, in the Underdraft, something laughs.' },
    ],

    // ---------------- Chapter 2 ----------------
    c2s1_intro: [
      { narrate: 'The Sieve: an arena so full of holes the old league used it for trick shots. The Driftborn are coming up through the gaps.' },
      { who: 'wren', text: 'New toy. A Spiker. It hits straight down. Over solid floor, that\'s just damage. Over a pit, that\'s gone.' },
      { who: 'pip', text: 'Instant KO? That feels like cheating. I love cheating.' },
      { who: 'tilly', text: 'It is not cheating, it\'s geometry. Put Spikers next to the gaps. Use Spinners to shove things over the holes.' },
    ],
    c2s1_w1: [{ bark: true }, { who: 'wren', text: 'Gaps light up when something stands over them. That\'s your cue.' }],
    c2s1_w4: [{ bark: true }, { who: 'pip', text: 'Bouncers jump the gaps! Spike them mid-air! Can we do that? We can do that!' }],
    c2s1_outro: [
      { who: 'announcer', text: 'A clean night at the Sieve! And folks, we have a visitor in the booth...' },
      { who: 'dace', text: 'Cute. Real cute. You know the crowd only comes back because the league has a Keeper again, right? It used to have two.' },
      { who: 'dace', text: 'Dace Corvo. Top of the regional ladder. I\'m here to take your slot.' },
      { who: 'tilly', text: 'Oh, wonderful. Another one.' },
    ],

    c2s2_intro: [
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
    c2s2_w3: [{ bark: true }, { who: 'dace', text: 'That\'s it? I had twenty by now.' }],
    c2s2_w6: [{ bark: true }, { who: 'pip', text: 'Floaters drift back up if you don\'t hit them hard enough! Hit them HARDER!' }],
    c2s2_outro: [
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
    c2s2_defeat: [
      { who: 'dace', text: 'Told you. Go again when you can count that high.' },
    ],

    c2s3_intro: [
      { narrate: 'Something big is wedged in the deepest gap of the Sieve, pushing the Driftborn up like a pump.' },
      { who: 'wren', text: 'Readings say it is hovering right under the floor. When it comes up, it will float over the pits.' },
      { who: 'tilly', text: 'Then it\'s Spiker food. And it will spit Floaters at you the whole time, so keep something hitting the air.' },
      { who: 'wren', text: 'Take this too. A Grabber. It catches one enemy and throws it wherever you aim it. Into your Sluggers, over a pit, off the edge.' },
      { who: 'pip', text: 'Grab! Throw! I wish I had arms!' },
      { who: 'dace', text: 'Need a hand, rookie?', if: 'dace_ally' },
      { who: 'dace', text: 'I\'ll set up on the left side. Don\'t take my KOs.', if: 'dace_ally' },
    ],
    c2s3_w2: [{ bark: true }, { who: 'wren', text: 'Grabbers can throw over pits. Try throwing straight down a gap.' }],
    c2s3_boss: [
      { narrate: 'The floor shakes. A pale shape the size of a house lifts out of the deepest pit.' },
      { who: 'announcer', text: 'WHAT IS THAT?' },
      { who: 'tilly', text: 'The Sifter. Spike it while it hovers!' },
    ],
    c2s3_outro: [
      { narrate: 'The Sifter drops back into the pit, and this time it doesn\'t come up. A voice drifts up after it, warped by the wind.' },
      { who: 'vane', text: 'Tilly. You kept my seat warm.' },
      { who: 'tilly', text: '...Marrow?' },
      { who: 'vane', text: 'Ten years falling gives a Keeper a lot of time to think. About who threw the last hit. About who closed the league and walked away.' },
      { who: 'vane', text: 'Come to Tidewheel. Bring your rookie. I want them to see what you did.' },
      { who: 'pip', text: 'I don\'t like them. Can I not like them?' },
    ],

    // ---------------- Chapter 3 ----------------
    c3s1_intro: [
      { narrate: 'Tidewheel: the league\'s crown jewel. Its center platform circles the arena like a clock hand, sweeping fighters along with it.' },
      { who: 'wren', text: 'Last piece I can give you: a Zapper. Ranged pellets, no knockback, but they freeze on hit and they chew through shields.' },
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
    c3s1_w2: [{ bark: true }, { who: 'wren', text: 'The moving platform carries enemies with it. Time your Sluggers to its swing.' }],
    c3s1_w5: [{ bark: true }, { who: 'pip', text: 'Zap! Zap! Shield go crunch!' }],
    c3s1_outro: [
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

    c3s2_intro: [
      { narrate: 'The motor spins too fast tonight. The whole arena whirs like a fan.' },
      { who: 'dace', text: 'Armored ones incoming. Super armor. They don\'t flinch until they\'re above twenty percent.', if: 'dace_ally' },
      { who: 'tilly', text: 'Armored ones incoming. They ignore light hits until they\'ve taken some damage. Build them up, then hit hard.', ifNot: 'dace_ally' },
      { who: 'wren', text: 'And for the Floaters: a Gale. It\'s a big fan. Floaters drift back on stage, so blow them the other way.' },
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
    c3s2_w1: [{ bark: true }, { who: 'wren', text: 'Platform is at double speed. Everything moves faster on it, including your launches.' }],
    c3s2_w4: [{ bark: true }, { who: 'tilly', text: 'Don\'t waste Sluggers on low-percent Armored ones. Build them first.' }],
    c3s2_outro: [
      { who: 'announcer', text: 'The crowd is on its feet! This rookie is the real thing!' },
      { who: 'vane', text: 'They are, aren\'t they. Shame. Moss, show them what the Tidewheel can really do.' },
      { who: 'dace', text: 'Moss? Elio Moss? He was a Keeper too. He trained with my mom.', if: 'dace_ally' },
    ],

    c3s3_intro: [
      { narrate: 'A figure rides the moving platform in, perfectly balanced, wearing a cracked league badge and a cloak of drifting fog.' },
      { who: 'vane', text: 'Elio Moss, the Tidecaller. He fell with me. He chose to stay.' },
      { who: 'tilly', text: 'Elio, it\'s me. Tilly. You don\'t have to do this.' },
      { narrate: 'Moss doesn\'t answer. The Tidewheel starts to turn backwards.' },
      { who: 'wren', text: 'He can flip the platform! Anything you launch along it gets dragged back on stage!', ifNot: 'wren_trusted' },
      { who: 'wren', text: 'He\'s flipping the platform, but so can we! I rigged the motor. Every time he flips it, I flip it back!', if: 'wren_trusted' },
      { who: 'tilly', text: 'Take my old Trappers. Lay them on the path. If the floor won\'t hold still, at least his Driftborn will.' },
    ],
    c3s3_w3: [{ bark: true }, { who: 'pip', text: 'The floor is going the wrong way! I am going the wrong way!' }],
    c3s3_boss: [
      { who: 'announcer', text: 'THE TIDECALLER TAKES THE STAGE!' },
      { who: 'tilly', text: 'Break the shield, then hit him off the outside edge, away from the platform!' },
    ],
    c3s3_outro: [
      { narrate: 'Moss sails past the blast line. A rope of light catches him and pulls him back onto the platform, unconscious. Wren\'s emergency tether.' },
      { who: 'wren', text: 'Got him! He\'s alive. Just... very cold.' },
      { who: 'tilly', text: 'They\'re not monsters. The ones with badges. They\'re our people. The Underdraft did something to them.' },
      { who: 'dace', text: 'Then my mom could still be down there.', if: 'dace_ally' },
      { who: 'vane', text: 'Clever. But you\'re still playing on my board, Tilly. Every arena hangs from one anchor. I\'m standing on it.' },
      { who: 'vane', text: 'Come down. Or I start cutting.' },
    ],

    // ---------------- Chapter 4 ----------------
    c4s1_intro: [
      { narrate: 'Below every arena runs the Anchor Line, one great chain holding the Ringworks up. You ride a maintenance lift down past the blast line, into the Underdraft.' },
      { who: 'wren', text: 'Gravity is weaker down here. Everything you launch flies farther. Everything they do too.' },
      { who: 'pip', text: 'I feel floaty. I feel like a balloon. A balloon with fists.' },
      { who: 'wren', text: 'Remember the rope that caught Moss? I built it into a tower. A Tether hooks an enemy, drags it in and makes it lighter. Light things fly.' },
      { who: 'tilly', text: 'Keep your guard up, rookie. Vane will throw everything at us before we reach the anchor.' },
    ],
    c4s1_w2: [{ bark: true }, { who: 'wren', text: 'Low gravity: Floaters recover even more easily. Finish them hard or not at all.' }],
    c4s1_w5: [{ bark: true }, { who: 'tilly', text: 'I can see the anchor. Hold on.' }],
    c4s1_outro: [
      { narrate: 'At the bottom of the line, a platform hangs alone in the fog. It\'s the old final stage. Vane\'s side of it, ten years drifting.' },
      { who: 'keeper', text: 'There are more of them. The ones with badges. All standing still.' },
      { who: 'dace', text: 'Mom.', if: 'dace_ally' },
      { who: 'tilly', text: 'Vane didn\'t just survive down here. Vane has been collecting every Keeper who ever fell.' },
    ],

    c4s2_intro: [
      { who: 'vane', text: 'Every fallen Keeper, Tilly. Every one the league forgot. They\'ll be my last defense.' },
      { who: 'dace', text: 'Then we fight beside each other. I\'ve got your left flank, Keeper.', if: 'dace_ally' },
      { who: 'dace', text: 'Fine. You hold your side, I\'ll hold mine. Don\'t slow me down.', if: 'dace_rival' },
      { who: 'wren', text: 'Rigged gear\'s here too. Spare parts are on the house tonight.', if: 'wren_trusted' },
      { who: 'pip', text: 'I\'m still overclocked! I am SO overclocked!', if: 'pip_overclock' },
      { who: 'tilly', text: 'Old moves for the last night. Watch me, rookie.', if: 'tilly_old_moves' },
      { who: 'tilly', text: 'And I\'m done watching from the booth. Put me on the field as a Coach. Every striker near me hits harder.' },
      { narrate: 'Everyone who stood with you lends a hand. Check your perks before the first wave.' },
    ],
    c4s2_w3: [{ bark: true }, { who: 'pip', text: 'They\'re mixing everything! Shields AND armor AND bouncing! That\'s so many ands!' }],
    c4s2_w6: [{ bark: true }, { who: 'wren', text: 'Every KO down here makes a badge glow. I think they\'re waking up.' }],
    c4s2_outro: [
      { narrate: 'One by one the fallen Keepers stop where they stand. Their badges flicker, then glow steady.' },
      { who: 'wren', text: 'Their badges are linked to Vane. Every hit we land on Vane weakens the link.' },
      { who: 'vane', text: 'Enough. I\'ll do it myself.' },
    ],

    c4s3_intro: [
      { narrate: 'Marrow Vane steps onto the final stage. Still wearing the champion\'s colors, faded grey from ten years of fog.' },
      { who: 'vane', text: 'You know what the worst part was, Tilly? Not the fall. Nobody came looking.' },
      { who: 'tilly', text: 'I did. For two years. The league stopped me. I should have kept going.', if: 'pushed_tilly' },
      { who: 'tilly', text: 'I know. I should have kept looking.', ifNot: 'pushed_tilly' },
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
    c4s3_w4: [{ bark: true }, { who: 'tilly', text: 'Halfway. Save your best towers\' upgrades for Vane.' }],
    c4s3_boss: [
      { who: 'announcer', text: '(faintly, from far above) ...is this thing on? FOLKS, THE FINAL IS BACK ON!' },
      { who: 'vane', text: 'Phase one. Let\'s see your fundamentals.' },
    ],
    c4s3_phase2: [
      { who: 'vane', text: 'Not bad. But down here, I don\'t have to keep my damage.' },
      { narrate: 'The fog pours into Vane. The damage counter drops back to 0%.' },
      { who: 'pip', text: 'That is EXTREMELY cheating!' },
    ],
    c4s3_phase3: [
      { who: 'vane', text: 'The Underdraft won\'t let me fall. It never let me fall.' },
      { who: 'wren', text: 'Normal blast lines won\'t hold Vane now! Launch past the far line, the one by the anchor!' },
    ],
    c4s3_outro: [
      { narrate: 'The last hit lands. Vane flies past the far blast line, and this time, there is no fog to catch them.' },
      { narrate: 'A rope of light does instead.', if: 'ending_mercy' },
      { who: 'tilly', text: 'Got you. Took me ten years, Marrow. Got you.', if: 'ending_mercy' },
      { who: 'vane', text: '...You came down.', if: 'ending_mercy' },
      { narrate: 'Vane falls into the Underdraft. The badges on every fallen Keeper flare white, then go quiet. Free.', if: 'ending_title' },
      { who: 'tilly', text: 'Rest, Marrow. The league owes you that much.', if: 'ending_title' },
      { narrate: 'All around the anchor, the fallen Keepers blink, shake off the fog, and look up toward the lights.' },
      { who: 'dace', text: 'Mom? MOM!', if: 'dace_ally' },
      { who: 'wren', text: 'Lift\'s working. Everybody up. Carefully. One at a time. I am NOT redoing these tethers.' },
      { who: 'pip', text: 'We won! Did we win? We won! Is it Tuesday now?' },
      { narrate: 'Three weeks later, the Ringworks League opens its first full season in ten years. On the poster: two Keepers, a coach, an engineer, and a very small Jabber.' },
      { who: 'announcer', text: 'Exhibition season starts tonight. And they\'re saying the new champion might even show up.' },
      { narrate: 'Thanks for playing. Exhibition mode is unlocked.' },
    ],
    c4s3_defeat: [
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
  window.KD.StoryData = { characters, bosses, chapters, epilogue, scenes, defeatGeneric, tips };
})();

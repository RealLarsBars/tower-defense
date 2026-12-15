/*
 * Knockout Defense: tower roster, upgrade paths, targeting modes, synergies.
 *
 * Pure data plus a few pure helpers. No drawing, no game state. Works as a
 * plain <script> (sets window.KD.towers) and in Node (module.exports) so the
 * engine and the tests load the same file.
 *
 * Units: time in frames (60 per second), distance in pixels, damage in %.
 * Knockback uses the formula in PLAN.md with each move's kbGrowth (g) and
 * baseKb (b).
 *
 * Launch directions (stat `launch`):
 *   away        straight away from the tower
 *   toward_edge toward the nearest blast line
 *   path_back   backwards along the path (undoes enemy progress)
 *   down        spike: KO over a pit, otherwise a short bounce
 *   pull        toward the tower
 *   none        no knockback (damage and status only)
 *
 * Status effects the engine needs to support (see docs/TOWERS.md):
 *   hitstun, frozen, buried, snared, held, slowed, rattled (stacks)
 */
(function (root) {
  'use strict';

  // ---- Upgrade path rule ---------------------------------------------------
  // Every tower has two paths with three tiers each. You can take one path to
  // tier 3 and the other only to tier 1, so each tower is a real choice.
  var PATH_RULE = { tiers: 3, maxSecondary: 1 };
  var SELL_REFUND = 0.7;

  // ---- Targeting modes -----------------------------------------------------
  // Each comparator sorts candidate enemies so the best target comes first.
  // Enemy fields used: progress (0..1 along path), percent, weight,
  // edgeDist (px to nearest blast line), dist (px to this tower), isBoss,
  // shield (remaining shield, 0 if none).
  var TARGETING = {
    first:    { label: 'First',     desc: 'Furthest along the path',          cmp: function (a, b) { return b.progress - a.progress; } },
    last:     { label: 'Last',      desc: 'Least far along the path',         cmp: function (a, b) { return a.progress - b.progress; } },
    highPct:  { label: 'High %',    desc: 'Highest damage %: ready to launch', cmp: function (a, b) { return b.percent - a.percent; } },
    lowPct:   { label: 'Low %',     desc: 'Lowest damage %: build them up',    cmp: function (a, b) { return a.percent - b.percent; } },
    heavy:    { label: 'Heaviest',  desc: 'Highest weight',                   cmp: function (a, b) { return b.weight - a.weight; } },
    nearEdge: { label: 'Near edge', desc: 'Closest to a blast line',          cmp: function (a, b) { return a.edgeDist - b.edgeDist; } },
    closest:  { label: 'Closest',   desc: 'Closest to this tower',            cmp: function (a, b) { return a.dist - b.dist; } },
    shielded: { label: 'Shields',   desc: 'Shielded enemies first, then first', cmp: function (a, b) { return (b.shield > 0) - (a.shield > 0) || b.progress - a.progress; } },
    boss:     { label: 'Boss',      desc: 'Bosses first, then first',         cmp: function (a, b) { return (b.isBoss ? 1 : 0) - (a.isBoss ? 1 : 0) || b.progress - a.progress; } }
  };

  // ---- Towers --------------------------------------------------------------
  // unlock: chapter of the campaign where the tower becomes available.
  // tags: used by synergies and by between-wave picks ("+10% to all builders").
  // Upgrade tier `mods`: add (number deltas), mul (multipliers), set
  // (overwrite), special (named behaviours the engine implements; merged).
  var TOWERS = {
    jabber: {
      name: 'Jabber', cost: 60, unlock: 1, color: '#4fc3f7', tags: ['builder', 'melee'],
      blurb: 'Fast jabs that pile on damage % and keep enemies in hitstun.',
      stats: { range: 70, hitRadius: 18, startup: 3, active: 2, endlag: 9, hits: 3,
               damage: 2, kbGrowth: 20, baseKb: 4, launch: 'away' },
      targeting: ['first', 'last', 'lowPct', 'highPct', 'closest'], defaultTarget: 'first',
      paths: [
        { name: 'Flurry', desc: 'More hits, faster.', tiers: [
          { name: 'Quick Hands', cost: 50, desc: 'Endlag -3 frames.', mods: { add: { endlag: -3 } } },
          { name: 'Five-Piece', cost: 90, desc: '5 hits per combo instead of 3.', mods: { add: { hits: 2 } } },
          { name: 'Hundred Fists', cost: 220, desc: 'Keeps jabbing while the target is in range; the last hit launches with big knockback.',
            mods: { special: { rapidJab: { finisherKbGrowth: 90, finisherBaseKb: 30 } } } }
        ] },
        { name: 'Pressure', desc: 'Every hit softens the target for others.', tiers: [
          { name: 'Heavy Knuckles', cost: 60, desc: '+1 damage per hit.', mods: { add: { damage: 1 } } },
          { name: 'Rattle', cost: 100, desc: 'Hits apply Rattled: +5% knockback taken per stack, up to 5 stacks.',
            mods: { special: { rattle: { perStack: 0.05, maxStacks: 5, duration: 240 } } } },
          { name: 'Shatter Point', cost: 200, desc: 'At 5 Rattled stacks, the next hit from any tower deals double knockback and clears the stacks.',
            mods: { special: { rattle: { perStack: 0.05, maxStacks: 5, duration: 240, shatterMult: 2 } } } }
        ] }
      ]
    },

    slugger: {
      name: 'Slugger', cost: 110, unlock: 1, color: '#ff7043', tags: ['finisher', 'melee'],
      blurb: 'Slow charged smash. Useless at 0%, devastating at 100%.',
      stats: { range: 80, hitRadius: 26, startup: 24, active: 4, endlag: 40, hits: 1,
               damage: 16, kbGrowth: 95, baseKb: 30, launch: 'away' },
      targeting: ['highPct', 'first', 'heavy', 'nearEdge', 'boss'], defaultTarget: 'highPct',
      paths: [
        { name: 'Sweet Spot', desc: 'Precision finisher.', tiers: [
          { name: 'Grip Tape', cost: 70, desc: 'Startup -6 frames.', mods: { add: { startup: -6 } } },
          { name: 'Sweet Spot', cost: 130, desc: 'Targets at the tip of range take 1.6x knockback.',
            mods: { special: { sweetspot: { outerFraction: 0.3, kbMult: 1.6 } } } },
          { name: 'Home Run', cost: 280, desc: 'Sweet-spot hits on enemies over 120% are an instant KO (bosses take 2.5x knockback instead).',
            mods: { special: { sweetspot: { outerFraction: 0.3, kbMult: 1.6 }, homeRun: { threshold: 120, bossKbMult: 2.5 } } } }
        ] },
        { name: 'Earthshaker', desc: 'Turns the smash into area damage.', tiers: [
          { name: 'Wind-Up', cost: 60, desc: '+5 damage.', mods: { add: { damage: 5 } } },
          { name: 'Shockwave', cost: 140, desc: 'Hits every enemy within 60 px of the target at half knockback.',
            mods: { special: { splash: { radius: 60, kbMult: 0.5, dmgMult: 0.5 } } } },
          { name: 'Earthquake', cost: 260, desc: 'Splash grows to 110 px at full power and stuns for 45 frames.',
            mods: { special: { splash: { radius: 110, kbMult: 1, dmgMult: 1, stun: 45 } } } }
        ] }
      ]
    },

    spinner: {
      name: 'Spinner', cost: 90, unlock: 1, color: '#ab47bc', tags: ['control', 'melee'],
      blurb: 'Spins a hitbox around itself and shoves everything nearby.',
      stats: { range: 55, hitRadius: 55, startup: 8, active: 16, endlag: 30, hits: 4,
               damage: 1.5, kbGrowth: 30, baseKb: 10, launch: 'away', aoe: true },
      targeting: ['closest'], defaultTarget: 'closest',
      paths: [
        { name: 'Cyclone', desc: 'Bigger, longer, and pulls enemies in.', tiers: [
          { name: 'Wide Arms', cost: 50, desc: 'Radius +15 px.', mods: { add: { range: 15, hitRadius: 15 } } },
          { name: 'Vortex', cost: 110, desc: 'Early hits pull enemies inward so the last hit catches everyone.',
            mods: { special: { vortex: { pullFrames: 12, pullStrength: 2 } }, add: { hits: 2 } } },
          { name: 'Tornado', cost: 240, desc: 'Spins without endlag while enemies are near; final spin launches toward the edge.',
            mods: { set: { endlag: 4, launch: 'toward_edge' }, mul: { kbGrowth: 1.5 } } }
        ] },
        { name: 'Turnstile', desc: 'Pushes enemies back where they came from.', tiers: [
          { name: 'Backhand', cost: 60, desc: 'Launch backwards along the path.', mods: { set: { launch: 'path_back' } } },
          { name: 'Dizzy', cost: 100, desc: 'Enemies hit get 50% slow for 90 frames.',
            mods: { special: { slow: { amount: 0.5, duration: 90 } } } },
          { name: 'Revolving Door', cost: 230, desc: 'Each enemy can be pushed back up to 3 times per wave, and pushed enemies are stunned for 60 frames.',
            mods: { special: { slow: { amount: 0.5, duration: 90 }, pushBack: { maxPerWave: 3, stun: 60 } }, mul: { baseKb: 1.6 } } }
        ] }
      ]
    },

    spiker: {
      name: 'Spiker', cost: 100, unlock: 2, color: '#26a69a', tags: ['finisher', 'melee', 'ground'],
      blurb: 'Spikes enemies downward. Instant KO over a pit.',
      stats: { range: 65, hitRadius: 20, startup: 14, active: 3, endlag: 34, hits: 1,
               damage: 9, kbGrowth: 60, baseKb: 18, launch: 'down' },
      targeting: ['first', 'highPct', 'heavy', 'closest'], defaultTarget: 'first',
      paths: [
        { name: 'Meteor', desc: 'Makes the floor itself dangerous.', tiers: [
          { name: 'Long Reach', cost: 60, desc: 'Range +25 px, so it covers more pit edge.', mods: { add: { range: 25 } } },
          { name: 'Crack', cost: 120, desc: 'Spiked enemies off a pit at 80%+ crack the floor: KO anyway.',
            mods: { special: { crackKo: { threshold: 80 } } } },
          { name: 'Crater', cost: 270, desc: 'Every 6th spike opens a temporary pit on the path for 5 seconds.',
            mods: { special: { crackKo: { threshold: 80 }, crater: { every: 6, radius: 30, duration: 300 } } } }
        ] },
        { name: 'Pile Driver', desc: 'Buries enemies in the ground.', tiers: [
          { name: 'Hammer Head', cost: 60, desc: '+4 damage.', mods: { add: { damage: 4 } } },
          { name: 'Bury', cost: 110, desc: 'Hits on ground bury the enemy for 70 frames (they cannot move).',
            mods: { special: { bury: { duration: 70 } } } },
          { name: 'Deep Bury', cost: 240, desc: 'Buried enemies take double damage % from every tower.',
            mods: { special: { bury: { duration: 90, damageTakenMult: 2 } } } }
        ] }
      ]
    },

    grabber: {
      name: 'Grabber', cost: 120, unlock: 2, color: '#ffca28', tags: ['control', 'melee'],
      blurb: 'Grabs an enemy and throws it where you choose.',
      stats: { range: 60, hitRadius: 16, startup: 7, active: 2, endlag: 45, hits: 1,
               damage: 6, kbGrowth: 70, baseKb: 40, launch: 'toward_edge', throwDir: 'toward_edge' },
      targeting: ['first', 'highPct', 'lowPct', 'heavy', 'shielded'], defaultTarget: 'first',
      // Player picks the throw at any time, free: edge, back along the path,
      // or at the nearest other tower (to feed it).
      throwOptions: ['toward_edge', 'path_back', 'toward_tower'],
      paths: [
        { name: 'Thrower', desc: 'Throws harder and into other enemies.', tiers: [
          { name: 'Strong Grip', cost: 60, desc: 'Grabs ignore shields.', mods: { special: { grabIgnoresShield: true } } },
          { name: 'Heave', cost: 120, desc: 'Throw knockback x1.4.', mods: { mul: { kbGrowth: 1.4 } } },
          { name: 'Giant Swing', cost: 260, desc: 'Swings the enemy first, hitting everyone nearby for 5% and knockback.',
            mods: { special: { grabIgnoresShield: true, giantSwing: { radius: 70, damage: 5, kbGrowth: 50 } } } }
        ] },
        { name: 'Pummel', desc: 'Holds enemies and racks up %.', tiers: [
          { name: 'Pummel', cost: 50, desc: 'Pummels 3 times for 3% each before throwing.',
            mods: { special: { pummel: { hits: 3, damage: 3 } } } },
          { name: 'Iron Grip', cost: 100, desc: 'Pummels 6 times; held enemies cannot be targeted by other enemy auras.',
            mods: { special: { pummel: { hits: 6, damage: 3 } } } },
          { name: 'Chain Grab', cost: 220, desc: 'Under 60%, throws land back in reach and it regrabs instantly (up to 3 times).',
            mods: { special: { pummel: { hits: 6, damage: 3 }, chainGrab: { underPct: 60, max: 3 } } } }
        ] }
      ]
    },

    zapper: {
      name: 'Zapper', cost: 80, unlock: 3, color: '#d4e157', tags: ['builder', 'ranged'],
      blurb: 'Ranged pellets. No knockback, but freezes and chips shields.',
      stats: { range: 160, hitRadius: 6, startup: 6, active: 1, endlag: 22, hits: 1,
               damage: 3, kbGrowth: 0, baseKb: 0, launch: 'none', projectileSpeed: 7,
               freeze: 8, shieldDamage: 2 },
      targeting: ['first', 'last', 'lowPct', 'shielded', 'closest', 'boss'], defaultTarget: 'first',
      paths: [
        { name: 'Overload', desc: 'Built to crack shields.', tiers: [
          { name: 'Capacitor', cost: 50, desc: 'Shield damage x2.', mods: { mul: { shieldDamage: 2 } } },
          { name: 'Breaker', cost: 110, desc: 'Broken shields stun the enemy 2x as long.',
            mods: { special: { shieldBreakStunMult: 2 } } },
          { name: 'Short Circuit', cost: 230, desc: 'Breaking a shield fires a blast that deals 10% to everything within 80 px.',
            mods: { special: { shieldBreakStunMult: 2, breakBlast: { radius: 80, damage: 10 } } } }
        ] },
        { name: 'Static', desc: 'Longer freezes and chain lightning.', tiers: [
          { name: 'Cold Snap', cost: 50, desc: 'Freeze +8 frames.', mods: { add: { freeze: 8 } } },
          { name: 'Range Coil', cost: 90, desc: 'Range +60 px.', mods: { add: { range: 60 } } },
          { name: 'Chain Lightning', cost: 240, desc: 'Each pellet jumps to 3 more enemies within 90 px.',
            mods: { special: { chain: { jumps: 3, radius: 90, falloff: 0.8 } } } }
        ] }
      ]
    },

    gale: {
      name: 'Gale', cost: 95, unlock: 3, color: '#90caf9', tags: ['control', 'ranged'],
      blurb: 'A fan that blows a cone of wind. Higher % enemies blow farther.',
      stats: { range: 140, coneDeg: 40, startup: 0, active: 1, endlag: 0, hits: 1,
               damage: 0, kbGrowth: 0, baseKb: 0, launch: 'none',
               windForce: 0.6, windScalesWithPct: true },
      targeting: ['first', 'nearEdge', 'highPct'], defaultTarget: 'first',
      // The player aims the cone (rotate in 45 degree steps), so `targeting`
      // only matters with Auto-Aim (Tailwind tier 1).
      aimable: true,
      paths: [
        { name: 'Tailwind', desc: 'Carries launched enemies over the edge.', tiers: [
          { name: 'Auto-Aim', cost: 50, desc: 'Cone turns to face its target.', mods: { special: { autoAim: true } } },
          { name: 'Updraft', cost: 110, desc: 'Enemies launched through the cone fly 35% farther.',
            mods: { special: { autoAim: true, launchBoost: 0.35 } } },
          { name: 'Jet Stream', cost: 250, desc: 'Range x1.6 and launch boost becomes 70%.',
            mods: { special: { autoAim: true, launchBoost: 0.7 }, mul: { range: 1.6 } } }
        ] },
        { name: 'Headwind', desc: 'Stalls enemies and blocks recovery.', tiers: [
          { name: 'Gust', cost: 50, desc: 'Wind force x1.5.', mods: { mul: { windForce: 1.5 } } },
          { name: 'Doldrums', cost: 100, desc: 'Enemies in the cone cannot recover back to the stage (counters Floaters).',
            mods: { special: { noRecovery: true } } },
          { name: 'Gale Wall', cost: 220, desc: 'Cone widens to 80 degrees and enemies inside move 40% slower.',
            mods: { special: { noRecovery: true, slow: { amount: 0.4, duration: 1 } }, set: { coneDeg: 80 } } }
        ] }
      ]
    },

    trapper: {
      name: 'Trapper', cost: 85, unlock: 3, color: '#8d6e63', tags: ['ground', 'builder'],
      blurb: 'Drops traps on the path in its range. Traps work while it reloads.',
      stats: { range: 100, hitRadius: 14, startup: 0, active: 1, endlag: 150, hits: 1,
               damage: 5, kbGrowth: 40, baseKb: 20, launch: 'away', maxTraps: 3, trapType: 'bumper' },
      targeting: ['first', 'closest'], defaultTarget: 'first',
      paths: [
        { name: 'Pinball', desc: 'Bumper traps that bounce enemies around.', tiers: [
          { name: 'Spring Loaded', cost: 50, desc: 'Bumpers launch toward the edge.', mods: { set: { launch: 'toward_edge' } } },
          { name: 'Extra Ball', cost: 100, desc: 'Up to 5 traps and each trap triggers twice.',
            mods: { add: { maxTraps: 2 }, special: { trapCharges: 2 } } },
          { name: 'Multiball', cost: 230, desc: 'Bumped enemies that hit another trap get launched again at 1.5x.',
            mods: { add: { maxTraps: 2 }, special: { trapCharges: 2, pinball: { kbMult: 1.5 } } } }
        ] },
        { name: 'Snare', desc: 'Traps that hold enemies in place.', tiers: [
          { name: 'Snare', cost: 50, desc: 'Traps hold the enemy for 60 frames instead of bumping.',
            mods: { set: { trapType: 'snare', launch: 'none' }, special: { snare: { duration: 60 } } } },
          { name: 'Tar', cost: 100, desc: 'Leaves a tar patch that slows by 40% for 4 seconds.',
            mods: { set: { trapType: 'snare', launch: 'none' }, special: { snare: { duration: 60 }, tar: { slow: 0.4, duration: 240, radius: 30 } } } },
          { name: 'Bear Trap', cost: 210, desc: 'Snared enemies take +30% knockback and their armor is broken.',
            mods: { set: { trapType: 'snare', launch: 'none' }, special: { snare: { duration: 90, kbTakenMult: 1.3, breaksArmor: true }, tar: { slow: 0.4, duration: 240, radius: 30 } } } }
        ] }
      ]
    },

    tether: {
      name: 'Tether', cost: 115, unlock: 4, color: '#ec407a', tags: ['control', 'ranged'],
      blurb: 'Fires a chain hook that drags an enemy back toward it.',
      stats: { range: 150, hitRadius: 10, startup: 12, active: 6, endlag: 70, hits: 1,
               damage: 4, kbGrowth: 0, baseKb: 0, launch: 'pull', pullDistance: 80 },
      targeting: ['first', 'heavy', 'highPct', 'boss'], defaultTarget: 'first',
      paths: [
        { name: 'Reel', desc: 'Drags enemies into your killing zone.', tiers: [
          { name: 'Long Chain', cost: 60, desc: 'Range +50 px, pull +30 px.', mods: { add: { range: 50, pullDistance: 30 } } },
          { name: 'Reel In', cost: 110, desc: 'Pulled enemies are stunned for 40 frames on arrival.',
            mods: { special: { arriveStun: 40 } } },
          { name: 'Double Hook', cost: 240, desc: 'Hooks 2 enemies at once and slams them together for 12% each.',
            mods: { special: { arriveStun: 40, doubleHook: { damage: 12 } } } }
        ] },
        { name: 'Ballast', desc: 'Makes enemies lighter so they fly farther.', tiers: [
          { name: 'Lighten', cost: 60, desc: 'Hooked enemies are 20% lighter for 5 seconds.',
            mods: { special: { lighten: { weightMult: 0.8, duration: 300 } } } },
          { name: 'Hollow', cost: 120, desc: 'Lighten becomes 35% and lasts 8 seconds.',
            mods: { special: { lighten: { weightMult: 0.65, duration: 480 } } } },
          { name: 'Featherweight', cost: 250, desc: 'Lighten becomes 60% and also works on bosses and armored enemies.',
            mods: { special: { lighten: { weightMult: 0.4, duration: 480, affectsBoss: true, affectsArmor: true } } } }
        ] }
      ]
    },

    coach: {
      name: 'Coach', cost: 130, unlock: 4, color: '#ffffff', tags: ['support'],
      blurb: 'Never attacks. Buffs every tower in its aura.',
      stats: { range: 110, startup: 0, active: 0, endlag: 0, hits: 0, damage: 0,
               kbGrowth: 0, baseKb: 0, launch: 'none',
               aura: { kbMult: 1.1 } },
      targeting: [], defaultTarget: null,
      paths: [
        { name: 'Hype', desc: 'Faster towers.', tiers: [
          { name: 'Pep Talk', cost: 70, desc: 'Towers in aura: startup and endlag -15%.',
            mods: { special: { auraSpeed: 0.85 } } },
          { name: 'Crowd Roar', cost: 130, desc: 'Each KO in the aura gives towers inside +20% speed for 3 seconds (stacks to 3).',
            mods: { special: { auraSpeed: 0.85, roar: { speed: 0.2, duration: 180, maxStacks: 3 } } } },
          { name: 'Frenzy', cost: 280, desc: 'Aura radius +50 px and towers inside cost 25% less to upgrade.',
            mods: { add: { range: 50 }, special: { auraSpeed: 0.85, roar: { speed: 0.2, duration: 180, maxStacks: 3 }, upgradeDiscount: 0.25 } } }
        ] },
        { name: 'Tactics', desc: 'Smarter towers that combo together.', tiers: [
          { name: 'Fresh Moves', cost: 70, desc: 'Towers in aura ignore stale-move decay.',
            mods: { special: { noStale: true } } },
          { name: 'Scouting', cost: 110, desc: 'Towers in aura deal +50% knockback to armored enemies and see Bouncers mid-jump.',
            mods: { special: { noStale: true, armorKbMult: 1.5, hitAirborne: true } } },
          { name: 'Playbook', cost: 260, desc: 'Combo counter: each hit from a different tower within 40 frames adds +12% knockback (max +60%).',
            mods: { special: { noStale: true, armorKbMult: 1.5, hitAirborne: true, combo: { window: 40, perHit: 0.12, max: 0.6 } } } }
        ] }
      ]
    }
  };

  // ---- Synergies -----------------------------------------------------------
  // A synergy is active for a tower when the listed partner type is placed
  // within `radius` px. The engine reads `effect` and applies it; the text is
  // what the tooltip shows. Partners can be a tower id or a tag ('tag:builder').
  var SYNERGIES = [
    { id: 'setupFinish', name: 'Setup & Finish', towers: ['slugger', 'tag:builder'], radius: 140,
      desc: 'Slugger deals +25% knockback to enemies in hitstun from a nearby builder.',
      effect: { tower: 'slugger', kbMultVsHitstun: 1.25 } },
    { id: 'groundPound', name: 'Ground & Pound', towers: ['spiker', 'trapper'], radius: 140,
      desc: 'Spiker deals x1.5 knockback to snared or bumped enemies.',
      effect: { tower: 'spiker', kbMultVsStatus: { status: ['snared', 'bumped'], mult: 1.5 } } },
    { id: 'stormFront', name: 'Storm Front', towers: ['gale', 'zapper'], radius: 160,
      desc: 'Frozen enemies are pushed twice as far by wind.',
      effect: { tower: 'gale', windMultVsStatus: { status: ['frozen'], mult: 2 } } },
    { id: 'tiltAWhirl', name: 'Tilt-a-Whirl', towers: ['grabber', 'spinner'], radius: 120,
      desc: 'Enemies thrown into a Spinner are relaunched toward the edge.',
      effect: { tower: 'spinner', relaunchThrown: true } },
    { id: 'reelSmash', name: 'Reel & Smash', towers: ['tether', 'slugger'], radius: 150,
      desc: 'Tether pulls enemies right into Slugger\'s sweet spot: guaranteed sweet-spot hit.',
      effect: { tower: 'slugger', sweetspotVsStatus: { status: ['pulled'] } } },
    { id: 'shockAndAwe', name: 'Shock & Awe', towers: ['zapper', 'tag:finisher'], radius: 160,
      desc: 'Finishers deal +20% damage to enemies whose shield just broke.',
      effect: { tower: 'tag:finisher', dmgMultVsStatus: { status: ['shieldBroken'], mult: 1.2 } } },
    { id: 'lockerRoom', name: 'Locker Room', towers: ['coach'], radius: 0, minDistinctInAura: 3,
      desc: 'Coach with 3+ different tower types in its aura: every tower inside gets +10% damage.',
      effect: { tower: 'aura', dmgMult: 1.1 } }
  ];

  // ---- Helpers -------------------------------------------------------------

  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  function mergeSpecial(dst, src) {
    for (var k in src) {
      if (src[k] && typeof src[k] === 'object' && !Array.isArray(src[k]) &&
          dst[k] && typeof dst[k] === 'object') {
        mergeSpecial(dst[k], src[k]);
      } else {
        dst[k] = clone(src[k]);
      }
    }
    return dst;
  }

  // Is a path selection legal? levels = [tiersInPathA, tiersInPathB]
  function canHaveLevels(levels) {
    var a = levels[0] | 0, b = levels[1] | 0;
    if (a < 0 || b < 0 || a > PATH_RULE.tiers || b > PATH_RULE.tiers) return false;
    return Math.min(a, b) <= PATH_RULE.maxSecondary;
  }

  // Can the next tier of `path` be bought given current levels?
  function canUpgrade(levels, path) {
    var next = levels.slice();
    next[path] = (next[path] | 0) + 1;
    return canHaveLevels(next);
  }

  function upgradeCost(towerId, levels, path) {
    var t = TOWERS[towerId];
    var tier = t.paths[path].tiers[levels[path] | 0];
    return tier ? tier.cost : null;
  }

  // Effective stats for a tower with the given path levels. Tiers apply in
  // order: path A tiers, then path B tiers. Returns a fresh object with a
  // `special` map and `spent` (total coins invested, for selling).
  function applyUpgrades(towerId, levels) {
    var t = TOWERS[towerId];
    if (!t) throw new Error('Unknown tower: ' + towerId);
    levels = levels || [0, 0];
    if (!canHaveLevels(levels)) throw new Error('Illegal upgrade levels: ' + levels);
    var s = clone(t.stats);
    s.special = {};
    var spent = t.cost;
    for (var p = 0; p < t.paths.length; p++) {
      for (var i = 0; i < (levels[p] | 0); i++) {
        var tier = t.paths[p].tiers[i];
        var m = tier.mods || {};
        spent += tier.cost;
        var k;
        for (k in m.add || {}) s[k] = (s[k] || 0) + m.add[k];
        for (k in m.mul || {}) s[k] = (s[k] || 0) * m.mul[k];
        for (k in m.set || {}) s[k] = m.set[k];
        if (m.special) mergeSpecial(s.special, m.special);
      }
    }
    // Frame data can never go below 1 frame of startup/active for attackers.
    if (s.hits > 0) {
      s.startup = Math.max(1, s.startup);
      s.active = Math.max(1, s.active);
    }
    s.endlag = Math.max(0, s.endlag);
    s.spent = spent;
    s.sellValue = Math.floor(spent * SELL_REFUND);
    return s;
  }

  // Frames between attacks (startup + active + endlag), with a speed
  // multiplier (e.g. Coach aura 0.85).
  function cycleFrames(stats, speedMult) {
    return Math.max(1, Math.round((stats.startup + stats.active + stats.endlag) * (speedMult || 1)));
  }

  // Pick a target from `enemies` (already filtered to those in range).
  var TARGET_ALIASES = { percent: 'highPct', close: 'closest' };
  function pickTarget(mode, enemies) {
    if (!enemies || !enemies.length) return null;
    var t = TARGETING[TARGET_ALIASES[mode] || mode] || TARGETING.first;
    return enemies.slice().sort(t.cmp)[0];
  }

  function matchesPartner(spec, tower) {
    if (spec.indexOf('tag:') === 0) return TOWERS[tower.type].tags.indexOf(spec.slice(4)) !== -1;
    return tower.type === spec;
  }

  // Given placed towers [{id, type, x, y}], return a map
  // id -> [synergy ids active for that tower].
  function activeSynergies(placed) {
    var out = {};
    placed.forEach(function (t) { out[t.id] = []; });
    function d2(a, b) { var dx = a.x - b.x, dy = a.y - b.y; return dx * dx + dy * dy; }

    SYNERGIES.forEach(function (syn) {
      if (syn.minDistinctInAura) {
        placed.forEach(function (c) {
          if (c.type !== 'coach') return;
          var r = applyUpgrades('coach', c.levels).range;
          var inside = placed.filter(function (o) { return o !== c && o.type !== 'coach' && d2(c, o) <= r * r; });
          var types = {};
          inside.forEach(function (o) { types[o.type] = 1; });
          if (Object.keys(types).length >= syn.minDistinctInAura) {
            inside.forEach(function (o) { if (out[o.id].indexOf(syn.id) === -1) out[o.id].push(syn.id); });
          }
        });
        return;
      }
      var a = syn.towers[0], b = syn.towers[1];
      var receiver = syn.effect.tower;
      placed.forEach(function (t) {
        if (!matchesPartner(receiver, t)) return;
        var partnerSpec = matchesPartner(a, t) && receiver === a ? b : a;
        var ok = placed.some(function (o) {
          return o !== t && matchesPartner(partnerSpec, o) && d2(t, o) <= syn.radius * syn.radius;
        });
        if (ok && out[t.id].indexOf(syn.id) === -1) out[t.id].push(syn.id);
      });
    });
    return out;
  }

  function unlockedTowers(chapter) {
    return Object.keys(TOWERS).filter(function (id) { return TOWERS[id].unlock <= chapter; });
  }

  // ==========================================================================
  // Engine hooks: KD.TOWERS (flat defs in the engine's contract) and
  // KD.TowerAI (update / fire / panel) plus KD.drawTower.
  //
  // Tower object fields from the engine: id, type, def, x, y, level, state,
  // timer, target, targeting, data. We keep our state in t.data:
  //   levels [a, b], stats (effective), aim (radians, Gale), throwDir,
  //   traps (Trapper), fires (count), roar {stacks, frames}.
  // Enemy statuses we own live on enemy.kd (see docs/TOWERS.md).
  // ==========================================================================

  var HIT_TYPES = { spinner: 'aoe', zapper: 'projectile', gale: 'none', coach: 'none' };
  var AIR_TOWERS = { zapper: 1, gale: 1, tether: 1 };

  function flatDef(id, stats) {
    var t = TOWERS[id];
    return {
      id: id, name: t.name, cost: t.cost, color: t.color, blurb: t.blurb,
      range: stats.range, radius: stats.hitRadius || stats.range,
      startup: stats.startup, active: stats.active, cooldown: stats.endlag,
      damage: stats.damage, baseKb: stats.baseKb, kbGrowth: stats.kbGrowth,
      hitType: HIT_TYPES[id] || 'single', ground: !AIR_TOWERS[id],
      unlock: t.unlock, tags: t.tags.slice(), targetingModes: t.targeting.slice(),
      defaultTarget: t.defaultTarget,
      upgrades: t.paths // free-form per the engine contract
    };
  }

  function buildFlatDefs() {
    var out = {};
    for (var id in TOWERS) out[id] = flatDef(id, applyUpgrades(id, [0, 0]));
    return out;
  }

  // ---- small utils ----
  function num(v, d) { return typeof v === 'number' && !isNaN(v) ? v : d; }
  function pctOf(e) { return num(e.percent, num(e.pct, num(e.damage, 0))); }
  function angleTo(a, b) { return Math.atan2(b.y - a.y, b.x - a.x); }
  function dist(a, b) { var dx = a.x - b.x, dy = a.y - b.y; return Math.sqrt(dx * dx + dy * dy); }
  function kdOf(e) {
    if (!e.kd) e.kd = { slowMult: 1, weightMult: 1, kbTakenMult: 1, dmgTakenMult: 1, noRecover: false, rattle: 0, timers: {} };
    return e.kd;
  }
  // Apply a timed status. key: one of slow, lighten, vuln, noRecover, rattle,
  // bumped, pulled, buried, snared, shieldBroken.
  function setStatus(e, key, frames, apply) {
    var k = kdOf(e);
    k.timers[key] = Math.max(k.timers[key] || 0, frames);
    if (apply) apply(k);
  }
  function hasStatus(e, key) { return !!(e.kd && e.kd.timers[key] > 0); }

  function tickStatuses(enemies) {
    enemies.forEach(function (e) {
      var k = e.kd;
      if (!k) return;
      for (var key in k.timers) {
        if (--k.timers[key] > 0) continue;
        delete k.timers[key];
        if (key === 'slow') k.slowMult = 1;
        if (key === 'lighten') k.weightMult = 1;
        if (key === 'vuln') k.kbTakenMult = 1;
        if (key === 'buried') k.dmgTakenMult = 1;
        if (key === 'noRecover') k.noRecover = false;
        if (key === 'rattle') k.rattle = 0;
      }
    });
  }

  function arenaBounds(ctx) {
    var a = ctx.arena || {};
    var b = a.blast || a.bounds || a;
    return { x: num(b.x, 0), y: num(b.y, 0), w: num(b.w, num(b.width, 960)), h: num(b.h, num(b.height, 540)) };
  }

  function launchAngle(kind, t, e, ctx) {
    if (kind === 'toward_edge') {
      var b = arenaBounds(ctx);
      var d = [e.x - b.x, b.x + b.w - e.x, e.y - b.y, b.y + b.h - e.y];
      var i = d.indexOf(Math.min.apply(null, d));
      return [Math.PI, 0, -Math.PI / 2, Math.PI / 2][i];
    }
    if (kind === 'path_back') {
      var a = ctx.arena || {};
      if (typeof a.pathDirAt === 'function') { var dir = a.pathDirAt(e); if (dir) return Math.atan2(-dir.y, -dir.x); }
      if (num(e.vx, 0) || num(e.vy, 0)) return Math.atan2(-e.vy, -e.vx);
      return angleTo(t, e);
    }
    if (kind === 'pull') return angleTo(e, t);
    if (kind === 'toward_tower') {
      var best = null, bd = Infinity;
      (ctx.towers || []).forEach(function (o) { if (o !== t) { var dd = dist(o, e); if (dd < bd) { bd = dd; best = o; } } });
      return best ? angleTo(e, best) : angleTo(t, e);
    }
    return angleTo(t, e); // away, down
  }

  // ---- auras and synergies (cached per frame window) ----
  var frameNo = 0, synCache = { frame: -999, map: {} };
  function synergiesFor(t, ctx) {
    if (frameNo - synCache.frame >= 30) {
      var placed = (ctx.towers || []).map(function (o) {
        return { id: o.id, type: o.type, x: o.x, y: o.y, levels: (o.data && o.data.levels) || [0, 0] };
      });
      synCache = { frame: frameNo, map: activeSynergies(placed) };
    }
    return synCache.map[t.id] || [];
  }
  function synergy(id) { for (var i = 0; i < SYNERGIES.length; i++) if (SYNERGIES[i].id === id) return SYNERGIES[i]; return null; }

  // Combined buffs from every Coach whose aura covers tower t.
  function coachBuffs(t, ctx) {
    var out = { kbMult: 1, speed: 1, noStale: false, armorKbMult: 1, combo: null, discount: 0 };
    (ctx.towers || []).forEach(function (c) {
      if (c.type !== 'coach' || c === t || !c.data || !c.data.stats) return;
      var s = c.data.stats;
      if (dist(c, t) > s.range) return;
      var sp = s.special;
      out.kbMult = Math.max(out.kbMult, s.aura.kbMult);
      var speed = sp.auraSpeed || 1;
      if (sp.roar && c.data.roar && c.data.roar.frames > 0) speed *= 1 - sp.roar.speed * c.data.roar.stacks;
      out.speed = Math.min(out.speed, speed);
      if (sp.noStale) out.noStale = true;
      if (sp.armorKbMult) out.armorKbMult = Math.max(out.armorKbMult, sp.armorKbMult);
      if (sp.combo) out.combo = sp.combo;
      if (sp.upgradeDiscount) out.discount = Math.max(out.discount, sp.upgradeDiscount);
    });
    return out;
  }

  // Recompute t.def from upgrades + coach aura so the engine's timing and
  // range use our numbers.
  function refreshDef(t, ctx) {
    var d = t.data;
    d.stats = applyUpgrades(t.type, d.levels);
    var buffs = coachBuffs(t, ctx);
    d.buffs = buffs;
    var def = flatDef(t.type, d.stats);
    def.startup = Math.max(1, Math.round(def.startup * buffs.speed));
    def.cooldown = Math.max(0, Math.round(def.cooldown * buffs.speed));
    if (d.stats.special.rapidJab && d.rapidActive) def.cooldown = 2;
    t.def = def;
    t.level = (d.levels[0] | 0) + (d.levels[1] | 0);
  }

  function ensureData(t, ctx) {
    if (!t.data) t.data = {};
    var d = t.data;
    if (!d.levels) {
      d.levels = [0, 0];
      d.fires = 0;
      d.aim = 0;
      d.throwDir = TOWERS[t.type].stats.throwDir || null;
      d.traps = [];
      d.roar = { stacks: 0, frames: 0 };
      if (!t.targeting || (TOWERS[t.type].targeting.indexOf(TARGET_ALIASES[t.targeting] || t.targeting) === -1 && TOWERS[t.type].defaultTarget)) {
        t.targeting = TOWERS[t.type].defaultTarget || t.targeting;
      }
      refreshDef(t, ctx);
    }
    return d;
  }

  // ---- the hit pipeline: every attack goes through here ----
  // opts: damage, kbGrowth, baseKb, launch, stun, spike, ranged, kbMult, dmgMult
  function doHit(t, e, opts, ctx) {
    var d = t.data, s = d.stats, sp = s.special, k = kdOf(e);
    var dmgMult = num(opts.dmgMult, 1) * k.dmgTakenMult;
    var kbMult = num(opts.kbMult, 1) * k.kbTakenMult * d.buffs.kbMult;
    if (e.armored || e.armor) kbMult *= d.buffs.armorKbMult;

    // Rattle: knockback taken per stack; Shatter Point doubles at max stacks.
    if (k.rattle > 0) {
      kbMult *= 1 + k.rattle * 0.05;
      if (k.shatter && k.rattle >= k.shatter.max && t.type !== 'jabber') {
        kbMult *= k.shatter.mult; k.rattle = 0; k.shatter = null;
        if (ctx.fx) ctx.fx('shatter', e.x, e.y);
      }
    }
    // Synergies that this tower receives.
    synergiesFor(t, ctx).forEach(function (id) {
      var eff = synergy(id).effect;
      if (eff.kbMultVsHitstun && (e.hitstun > 0 || e.stun > 0)) kbMult *= eff.kbMultVsHitstun;
      if (eff.kbMultVsStatus && eff.kbMultVsStatus.status.some(function (st) { return hasStatus(e, st); })) kbMult *= eff.kbMultVsStatus.mult;
      if (eff.dmgMultVsStatus && eff.dmgMultVsStatus.status.some(function (st) { return hasStatus(e, st); })) dmgMult *= eff.dmgMultVsStatus.mult;
      if (eff.dmgMult) dmgMult *= eff.dmgMult;
    });
    // Coach Playbook combo counter: hits from different towers in a window.
    if (d.buffs.combo) {
      var c = d.buffs.combo;
      if (!k.combo || frameNo - k.combo.last > c.window) k.combo = { towers: {}, count: 0, last: frameNo };
      if (!k.combo.towers[t.id]) { k.combo.towers[t.id] = 1; k.combo.count++; }
      k.combo.last = frameNo;
      kbMult *= 1 + Math.min(c.max, c.perHit * (k.combo.count - 1));
    }

    var launch = opts.launch || s.launch;
    var hit = {
      damage: num(opts.damage, s.damage) * dmgMult,
      kbGrowth: launch === 'none' ? 0 : num(opts.kbGrowth, s.kbGrowth) * kbMult,
      baseKb: launch === 'none' ? 0 : num(opts.baseKb, s.baseKb) * kbMult,
      angle: launchAngle(launch, t, e, ctx),
      tower: t,
      ranged: !!opts.ranged,
      spike: launch === 'down',
      stun: opts.stun || 0,
      shieldDamage: num(opts.shieldDamage, s.shieldDamage || 0),
      noStale: d.buffs.noStale,
      ko: !!opts.ko
    };
    var hadShield = num(e.shield, 0) > 0;
    ctx.hit(e, hit);
    if (hadShield && num(e.shield, 0) <= 0) onShieldBreak(t, e, ctx);

    // Jabber Pressure path: Rattle stacks.
    if (sp.rattle) {
      k.rattle = Math.min(sp.rattle.maxStacks, k.rattle + 1);
      setStatus(e, 'rattle', sp.rattle.duration);
      if (sp.rattle.shatterMult) k.shatter = { max: sp.rattle.maxStacks, mult: sp.rattle.shatterMult };
    }
    if (sp.slow) setStatus(e, 'slow', sp.slow.duration, function (kk) { kk.slowMult = Math.min(kk.slowMult, 1 - sp.slow.amount); });
    return hit;
  }

  function onShieldBreak(t, e, ctx) {
    setStatus(e, 'shieldBroken', 60);
    var sp = t.data.stats.special;
    if (sp.shieldBreakStunMult) e.stun = num(e.stun, 0) * sp.shieldBreakStunMult;
    if (sp.breakBlast) {
      if (ctx.fx) ctx.fx('blast', e.x, e.y);
      ctx.enemiesNear(e.x, e.y, sp.breakBlast.radius).forEach(function (o) {
        if (o !== e) doHit(t, o, { damage: sp.breakBlast.damage, launch: 'none' }, ctx);
      });
    }
  }

  // ---- per-tower attacks ----
  var FIRE = {
    jabber: function (t, e, ctx) {
      var s = t.data.stats, sp = s.special;
      t.data.fires++;
      if (sp.rapidJab) {
        // Hundred Fists: rapid jabs while the target stays, every 8th launches.
        t.data.rapidActive = true;
        var finisher = t.data.fires % 8 === 0;
        doHit(t, e, finisher ? { damage: s.damage * 2, kbGrowth: sp.rapidJab.finisherKbGrowth, baseKb: sp.rapidJab.finisherBaseKb }
                             : { damage: s.damage, stun: 6 }, ctx);
        return;
      }
      // Multi-hit combo: the first hits only build %, the last one launches.
      doHit(t, e, { damage: s.damage * (s.hits - 1), launch: 'none', stun: 4 }, ctx);
      doHit(t, e, { damage: s.damage }, ctx);
    },

    slugger: function (t, e, ctx) {
      var s = t.data.stats, sp = s.special, opts = {};
      var sweet = sp.sweetspot && (dist(t, e) >= s.range * (1 - sp.sweetspot.outerFraction) ||
        (hasStatus(e, 'pulled') && synergiesFor(t, ctx).indexOf('reelSmash') !== -1));
      if (sweet) {
        opts.kbMult = sp.sweetspot.kbMult;
        if (ctx.fx) ctx.fx('sweetspot', e.x, e.y);
        if (sp.homeRun && pctOf(e) >= sp.homeRun.threshold) {
          if (e.isBoss || e.boss) opts.kbMult *= sp.homeRun.bossKbMult;
          else { opts.ko = true; opts.kbMult *= 10; }
        }
      }
      doHit(t, e, opts, ctx);
      if (sp.splash) {
        ctx.enemiesNear(e.x, e.y, sp.splash.radius).forEach(function (o) {
          if (o === e) return;
          doHit(t, o, { damage: s.damage * sp.splash.dmgMult, kbMult: sp.splash.kbMult, stun: sp.splash.stun || 0 }, ctx);
        });
        if (ctx.fx) ctx.fx('quake', e.x, e.y);
      }
    },

    spinner: function (t, e, ctx) {
      var s = t.data.stats, sp = s.special;
      var near = ctx.enemiesNear(t.x, t.y, s.hitRadius);
      near.forEach(function (o) {
        var opts = { damage: s.damage * s.hits };
        if (sp.pushBack && s.launch === 'path_back') {
          var k = kdOf(o);
          k.pushes = k.pushes || 0;
          if (k.pushes >= sp.pushBack.maxPerWave) opts.launch = 'away';
          else { k.pushes++; opts.stun = sp.pushBack.stun; }
        }
        if (hasStatus(o, 'thrown') && synergiesFor(t, ctx).indexOf('tiltAWhirl') !== -1) { opts.launch = 'toward_edge'; opts.kbMult = 1.3; }
        doHit(t, o, opts, ctx);
      });
    },

    spiker: function (t, e, ctx) {
      var s = t.data.stats, sp = s.special, opts = {};
      t.data.fires++;
      if (sp.crackKo && pctOf(e) >= sp.crackKo.threshold && (e.overPit || (ctx.arena && ctx.arena.isPit && ctx.arena.isPit(e.x, e.y)))) opts.ko = true;
      if (sp.bury && !e.airborne) {
        opts.stun = sp.bury.duration; opts.launch = 'none';
        setStatus(e, 'buried', sp.bury.duration, function (k) { k.dmgTakenMult = Math.max(k.dmgTakenMult, sp.bury.damageTakenMult || 1); });
      }
      doHit(t, e, opts, ctx);
      if (sp.crater && t.data.fires % sp.crater.every === 0) {
        // Needs engine support: arena.addPit(x, y, r, frames). Falls back to fx.
        if (ctx.arena && ctx.arena.addPit) ctx.arena.addPit(e.x, e.y, sp.crater.radius, sp.crater.duration);
        if (ctx.fx) ctx.fx('crater', e.x, e.y);
      }
    },

    grabber: function (t, e, ctx) {
      var s = t.data.stats, sp = s.special;
      if (num(e.shield, 0) > 0 && !sp.grabIgnoresShield) { doHit(t, e, {}, ctx); return; }
      var throws = 1;
      if (sp.chainGrab) throws = sp.chainGrab.max;
      for (var i = 0; i < throws; i++) {
        if (sp.pummel) doHit(t, e, { damage: sp.pummel.hits * sp.pummel.damage, launch: 'none', stun: 10 }, ctx);
        if (sp.giantSwing) {
          ctx.enemiesNear(e.x, e.y, sp.giantSwing.radius).forEach(function (o) {
            if (o !== e) doHit(t, o, { damage: sp.giantSwing.damage, kbGrowth: sp.giantSwing.kbGrowth }, ctx);
          });
        }
        var last = i === throws - 1 || pctOf(e) >= (sp.chainGrab ? sp.chainGrab.underPct : 0);
        if (last) {
          setStatus(e, 'thrown', 60);
          doHit(t, e, { launch: t.data.throwDir || 'toward_edge' }, ctx);
          break;
        }
        doHit(t, e, { launch: 'none', stun: 8 }, ctx); // regrab throw: small %
      }
    },

    zapper: function (t, e, ctx) {
      var s = t.data.stats, sp = s.special;
      var a = angleTo(t, e), v = s.projectileSpeed;
      function zap(target, mult) {
        doHit(t, target, { damage: s.damage * mult, ranged: true, stun: s.freeze, launch: 'none' }, ctx);
        setStatus(target, 'frozen', s.freeze);
      }
      ctx.projectile({
        x: t.x, y: t.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, radius: s.hitRadius,
        life: Math.ceil(s.range / v) + 10, tower: t,
        onHit: function (target) {
          zap(target, 1);
          if (sp.chain) {
            var hitSet = [target], cur = target, mult = 1;
            for (var j = 0; j < sp.chain.jumps; j++) {
              var next = ctx.enemiesNear(cur.x, cur.y, sp.chain.radius).filter(function (o) { return hitSet.indexOf(o) === -1; })[0];
              if (!next) break;
              mult *= sp.chain.falloff; zap(next, mult); hitSet.push(next); cur = next;
              if (ctx.fx) ctx.fx('arc', next.x, next.y);
            }
          }
        }
      });
    },

    trapper: function (t, e, ctx) {
      var s = t.data.stats, sp = s.special, traps = t.data.traps;
      while (traps.length >= s.maxTraps) traps.shift();
      traps.push({ x: e.x, y: e.y, charges: sp.trapCharges || 1, cool: 0 });
    },

    tether: function (t, e, ctx) {
      var s = t.data.stats, sp = s.special;
      var targets = [e];
      if (sp.doubleHook) {
        var other = ctx.enemiesNear(t.x, t.y, s.range).filter(function (o) { return o !== e; })[0];
        if (other) targets.push(other);
      }
      targets.forEach(function (o) {
        if (sp.lighten && (!(o.isBoss || o.boss) || sp.lighten.affectsBoss) && (!(o.armored || o.armor) || sp.lighten.affectsArmor)) {
          setStatus(o, 'lighten', sp.lighten.duration, function (k) { k.weightMult = Math.min(k.weightMult, sp.lighten.weightMult); });
        }
        setStatus(o, 'pulled', 60);
        doHit(t, o, { baseKb: s.pullDistance * 0.3, kbGrowth: 0, launch: 'pull', stun: sp.arriveStun || 0 }, ctx);
      });
      if (targets.length === 2) targets.forEach(function (o) { doHit(t, o, { damage: sp.doubleHook.damage, launch: 'none' }, ctx); });
    }
  };

  // ---- per-frame behaviour for passive towers ----
  function updateGale(t, ctx) {
    var s = t.data.stats, sp = s.special;
    if (sp.autoAim && t.target) t.data.aim = angleTo(t, t.target);
    if (frameNo % 6 !== 0) return;
    var half = s.coneDeg * Math.PI / 360;
    ctx.enemiesNear(t.x, t.y, s.range).forEach(function (e) {
      var da = Math.atan2(Math.sin(angleTo(t, e) - t.data.aim), Math.cos(angleTo(t, e) - t.data.aim));
      if (Math.abs(da) > half) return;
      var k = kdOf(e);
      var force = s.windForce * (1 + pctOf(e) / 100);
      if (hasStatus(e, 'frozen') && synergiesFor(t, ctx).indexOf('stormFront') !== -1) force *= 2;
      if (sp.noRecovery) setStatus(e, 'noRecover', 12, function (kk) { kk.noRecover = true; });
      if (sp.slow) setStatus(e, 'slow', 12, function (kk) { kk.slowMult = Math.min(kk.slowMult, 1 - sp.slow.amount); });
      if (sp.launchBoost) setStatus(e, 'tailwind', 12, function (kk) { kk.launchBoost = sp.launchBoost; });
      // Wind is a nudge in the cone direction; the engine moves the enemy.
      var cx = Math.cos(t.data.aim) * force * 6, cy = Math.sin(t.data.aim) * force * 6;
      if (typeof ctx.push === 'function') ctx.push(e, cx, cy);
      else { e.x += cx; e.y += cy; }
      k.windFrame = frameNo;
    });
  }

  function updateTrapper(t, ctx) {
    var s = t.data.stats, sp = s.special;
    t.data.traps = t.data.traps.filter(function (tr) {
      if (tr.cool > 0) { tr.cool--; return true; }
      var victims = ctx.enemiesNear(tr.x, tr.y, s.hitRadius);
      if (!victims.length) return true;
      victims.forEach(function (e) {
        if (s.trapType === 'snare') {
          var sn = sp.snare;
          setStatus(e, 'snared', sn.duration);
          if (sn.kbTakenMult) setStatus(e, 'vuln', sn.duration + 30, function (k) { k.kbTakenMult = Math.max(k.kbTakenMult, sn.kbTakenMult); });
          if (sn.breaksArmor) { e.armored = false; e.armor = 0; }
          doHit(t, e, { stun: sn.duration, launch: 'none' }, ctx);
        } else {
          var opts = {};
          if (sp.pinball && hasStatus(e, 'bumped')) opts.kbMult = sp.pinball.kbMult;
          setStatus(e, 'bumped', 90);
          doHit(t, e, opts, ctx);
        }
      });
      if (sp.tar) {
        t.data.tar = t.data.tar || [];
        t.data.tar.push({ x: tr.x, y: tr.y, frames: sp.tar.duration });
      }
      tr.charges--;
      tr.cool = 20;
      if (ctx.fx) ctx.fx(s.trapType === 'snare' ? 'snare' : 'bumper', tr.x, tr.y);
      return tr.charges > 0;
    });
    if (t.data.tar) {
      t.data.tar = t.data.tar.filter(function (p) {
        ctx.enemiesNear(p.x, p.y, sp.tar.radius).forEach(function (e) {
          setStatus(e, 'slow', 2, function (k) { k.slowMult = Math.min(k.slowMult, 1 - sp.tar.slow); });
        });
        return --p.frames > 0;
      });
    }
  }

  // Coach Crowd Roar: count KOs inside the aura. Engine should call
  // KD.TowerAI.onKO(enemy, ctx) when an enemy is KO'd.
  function onKO(e, ctx) {
    (ctx.towers || []).forEach(function (c) {
      if (c.type !== 'coach' || !c.data || !c.data.stats || !c.data.stats.special.roar) return;
      if (dist(c, e) > c.data.stats.range) return;
      var r = c.data.stats.special.roar;
      c.data.roar.stacks = Math.min(r.maxStacks, c.data.roar.stacks + 1);
      c.data.roar.frames = r.duration;
    });
  }

  // ---- upgrade panel ----
  function costWithDiscount(t, cost) { return Math.round(cost * (1 - ((t.data.buffs && t.data.buffs.discount) || 0))); }

  function coinsGet(ctx) {
    var c = ctx.coins;
    if (c && typeof c.get === 'function') return c.get();
    if (typeof c === 'function') return c();
    return num(c, 0);
  }
  function coinsSpend(ctx, n) {
    var c = ctx.coins;
    if (c && typeof c.spend === 'function') return c.spend(n) !== false;
    if (typeof ctx.spend === 'function') return ctx.spend(n) !== false;
    return false;
  }

  function esc(sx) { return String(sx).replace(/[&<>"]/g, function (ch) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]; }); }

  function panel(t, ctx) {
    var d = ensureData(t, ctx), def = TOWERS[t.type], coins = coinsGet(ctx);
    var h = '<div class="kd-tower"><b style="color:' + def.color + '">' + esc(def.name) + '</b> <small>' + esc(def.blurb) + '</small>';
    def.paths.forEach(function (p, pi) {
      h += '<div class="kd-path"><b>' + esc(p.name) + '</b> <small>' + esc(p.desc) + '</small><ol>';
      p.tiers.forEach(function (tier, ti) {
        var owned = ti < (d.levels[pi] | 0);
        var isNext = ti === (d.levels[pi] | 0);
        var allowed = isNext && canUpgrade(d.levels, pi);
        var cost = costWithDiscount(t, tier.cost);
        h += '<li class="' + (owned ? 'owned' : allowed ? 'next' : 'locked') + '">';
        if (allowed) h += '<button data-kd="up:' + pi + '"' + (coins < cost ? ' disabled' : '') + '>' + esc(tier.name) + ' ($' + cost + ')</button>';
        else h += (owned ? '&#10003; ' : '') + esc(tier.name);
        h += ' <small>' + esc(tier.desc) + '</small></li>';
      });
      h += '</ol></div>';
    });
    if (def.targeting.length) {
      h += '<div class="kd-target">Target: ';
      def.targeting.forEach(function (m) {
        var cur = (TARGET_ALIASES[t.targeting] || t.targeting) === m;
        h += '<button data-kd="tg:' + m + '"' + (cur ? ' class="on"' : '') + ' title="' + esc(TARGETING[m].desc) + '">' + esc(TARGETING[m].label) + '</button>';
      });
      h += '</div>';
    }
    if (def.throwOptions) {
      h += '<div class="kd-throw">Throw: ';
      def.throwOptions.forEach(function (o) {
        h += '<button data-kd="th:' + o + '"' + (d.throwDir === o ? ' class="on"' : '') + '>' + { toward_edge: 'Edge', path_back: 'Back', toward_tower: 'Into tower' }[o] + '</button>';
      });
      h += '</div>';
    }
    if (def.aimable) h += '<div class="kd-aim">Aim: <button data-kd="aim:-1">&#8634;</button><button data-kd="aim:1">&#8635;</button></div>';
    var syn = synergiesFor(t, ctx);
    if (syn.length) h += '<div class="kd-syn">Synergy: ' + syn.map(function (id) { var sy = synergy(id); return '<span title="' + esc(sy.desc) + '">' + esc(sy.name) + '</span>'; }).join(', ') + '</div>';
    h += '<div class="kd-sell">Sell value: $' + d.stats.sellValue + '</div></div>';

    return {
      html: h,
      onClick: function (arg) {
        var action = typeof arg === 'string' ? arg : (arg && arg.target && arg.target.closest && arg.target.closest('[data-kd]') ? arg.target.closest('[data-kd]').getAttribute('data-kd') : null);
        if (!action) return false;
        var parts = action.split(':'), kind = parts[0], val = parts[1];
        if (kind === 'up') {
          var pi = +val;
          if (!canUpgrade(d.levels, pi)) return false;
          var cost = costWithDiscount(t, def.paths[pi].tiers[d.levels[pi]].cost);
          if (coinsGet(ctx) < cost || !coinsSpend(ctx, cost)) return false;
          d.levels[pi]++;
          refreshDef(t, ctx);
          synCache.frame = -999;
          if (ctx.fx) ctx.fx('upgrade', t.x, t.y);
          return true;
        }
        if (kind === 'tg') { t.targeting = val; return true; }
        if (kind === 'th') { d.throwDir = val; return true; }
        if (kind === 'aim') { d.aim += (+val) * Math.PI / 4; return true; }
        return false;
      }
    };
  }

  // ---- drawing: simple original shapes ----
  var GLYPH = { jabber: 'J', slugger: 'S', spinner: '@', spiker: 'V', grabber: 'G', zapper: 'Z', gale: '~', trapper: 'T', tether: '&', coach: 'C' };
  function drawTower(g, t, frame) {
    var def = TOWERS[t.type];
    if (!def) return;
    var d = t.data || {}, s = d.stats || def.stats;
    g.save();
    if (t.type === 'coach') {
      g.strokeStyle = 'rgba(255,255,255,0.25)'; g.setLineDash([6, 6]);
      g.beginPath(); g.arc(t.x, t.y, s.range, 0, Math.PI * 2); g.stroke(); g.setLineDash([]);
    }
    if (t.type === 'gale') {
      var half = s.coneDeg * Math.PI / 360, aim = d.aim || 0;
      g.fillStyle = 'rgba(144,202,249,' + (0.10 + 0.05 * Math.sin(frame / 8)) + ')';
      g.beginPath(); g.moveTo(t.x, t.y); g.arc(t.x, t.y, s.range, aim - half, aim + half); g.closePath(); g.fill();
    }
    (d.traps || []).forEach(function (tr) {
      g.fillStyle = s.trapType === 'snare' ? '#5d4037' : '#ffab40';
      g.beginPath(); g.arc(tr.x, tr.y, 7, 0, Math.PI * 2); g.fill();
    });
    (d.tar || []).forEach(function (p) {
      g.fillStyle = 'rgba(40,30,20,0.35)';
      g.beginPath(); g.arc(p.x, p.y, s.special.tar.radius, 0, Math.PI * 2); g.fill();
    });
    var busy = t.state === 'active' ? 3 : t.state === 'startup' ? -2 : 0;
    var r = 14 + busy * 0.5;
    g.fillStyle = '#263238';
    g.beginPath(); g.arc(t.x, t.y + 3, r + 2, 0, Math.PI * 2); g.fill();
    g.fillStyle = def.color;
    g.beginPath(); g.arc(t.x, t.y, r, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#102027'; g.font = 'bold 13px monospace'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(GLYPH[t.type] || '?', t.x, t.y + 1);
    var lv = d.levels || [0, 0];
    for (var p = 0; p < 2; p++) for (var i = 0; i < lv[p]; i++) {
      g.fillStyle = p === 0 ? '#ffeb3b' : '#80deea';
      g.fillRect(t.x - 12 + i * 5 + p * 14, t.y + r + 4, 4, 4);
    }
    g.restore();
  }

  function installEngineHooks(KD, api) {
    KD.TOWERS = buildFlatDefs();
    KD.TowerAI = {
      update: function (t, ctx) {
        // Advance our clock once per frame (first tower in the list).
        if (!ctx.towers || ctx.towers[0] === t) {
          frameNo = num(ctx.frame, frameNo + 1);
          tickStatuses(ctx.enemiesNear ? ctx.enemiesNear(0, 0, 1e6) : []);
        }
        var d = ensureData(t, ctx);
        if (frameNo % 30 === 0) refreshDef(t, ctx);
        if (d.rapidActive && (!t.target || dist(t, t.target) > d.stats.range)) { d.rapidActive = false; refreshDef(t, ctx); }
        if (d.roar && d.roar.frames > 0 && --d.roar.frames === 0) d.roar.stacks = 0;
        if (t.type === 'gale') updateGale(t, ctx);
        if (t.type === 'trapper') updateTrapper(t, ctx);
      },
      fire: function (t, target, ctx) {
        ensureData(t, ctx);
        var f = FIRE[t.type];
        if (!f) return true; // coach, gale: no attack
        if (target) f(t, target, ctx);
        return true;
      },
      panel: panel,
      onKO: onKO,
      pickTarget: pickTarget
    };
    KD.drawTower = drawTower;
  }

  var api = {
    TOWERS: TOWERS,
    TARGETING: TARGETING,
    SYNERGIES: SYNERGIES,
    PATH_RULE: PATH_RULE,
    SELL_REFUND: SELL_REFUND,
    applyUpgrades: applyUpgrades,
    canUpgrade: canUpgrade,
    canHaveLevels: canHaveLevels,
    upgradeCost: upgradeCost,
    cycleFrames: cycleFrames,
    pickTarget: pickTarget,
    activeSynergies: activeSynergies,
    unlockedTowers: unlockedTowers,
    flatDef: flatDef
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.KD = root.KD || {};
  root.KD.towers = api;
  installEngineHooks(root.KD, api);
})(typeof window !== 'undefined' ? window : globalThis);

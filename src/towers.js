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
 * Statuses we track on enemy.kd (see docs/TOWERS.md):
 *   slow, lighten, vuln, buried, snared, frozen, rattle, bumped, pulled, thrown
 */
(function (root) {
  'use strict';

  // ---- Upgrade path rule ---------------------------------------------------
  // Every tower has two paths with three tiers each. You can take one path to
  // tier 3 and the other only to tier 1, so each tower is a real choice.
  var PATH_RULE = { tiers: 3, maxSecondary: 1 };
  var SELL_REFUND = 0.7;
  // High-% safety net for knockback growth (see doHit).
  var OVERFLOW = { pct: 200, minGrowth: 45, perPct: 0.15 };

  // ---- Targeting modes -----------------------------------------------------
  // Each comparator sorts candidate enemies so the best target comes first.
  // Enemy fields used: progress (0..1 along path), percent, weight,
  // edgeDist (px to nearest blast line), dist (px to this tower), isBoss,
  // shield (remaining shield hp, 0 if none).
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
      name: 'Gale', cost: 95, unlock: 4, color: '#90caf9', tags: ['control', 'ranged'],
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
      name: 'Trapper', cost: 85, unlock: 5, color: '#8d6e63', tags: ['ground', 'builder'],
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
      name: 'Tether', cost: 115, unlock: 6, color: '#ec407a', tags: ['control', 'ranged'],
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
      name: 'Coach', cost: 130, unlock: 7, color: '#ffffff', tags: ['support'],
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
  // enemies: plain views with the fields above, or engine enemies (then pass
  // the tower and ctx so we can derive progress, dist and edgeDist).
  function pickTarget(mode, enemies, tower, ctx) {
    if (!enemies || !enemies.length) return null;
    var t = TARGETING[TARGET_ALIASES[mode] || mode] || TARGETING.first;
    if (!tower) return enemies.slice().sort(t.cmp)[0];
    var len = (ctx && ctx.pathLength) || 1, b = ctx ? arenaBounds(ctx) : null;
    var views = enemies.map(function (e) {
      return {
        e: e,
        progress: e.progress !== undefined ? e.progress : num(e.pathDist, 0) / len,
        percent: pctOf(e), weight: num(e.weight, 100),
        edgeDist: b ? Math.min(e.x - b.x, b.x + b.w - e.x, e.y - b.y, b.y + b.h - e.y) : 0,
        dist: Math.sqrt((e.x - tower.x) * (e.x - tower.x) + (e.y - tower.y) * (e.y - tower.y)),
        isBoss: isBoss(e), shield: shieldHp(e)
      };
    });
    return views.sort(t.cmp)[0].e;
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
  // KD.TowerAI (update / fire / panel / onKO) plus KD.buildTowerMesh and KD.animateTower.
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
      id: id, name: t.name, cost: t.cost, color: t.color, blurb: t.blurb, desc: t.blurb,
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
  function pctOf(e) { return num(e.percent, num(e.pct, 0)); }
  function shieldHp(e) { return !e.shield ? 0 : typeof e.shield === 'number' ? e.shield : num(e.shield.hp, 0); }
  function isBoss(e) { return !!(e.isBoss || e.boss === true || (e.def && e.def.boss)); }
  function isArmored(e) { return !!(e.armored || (e.flags && e.flags.armor) || (e.def && e.def.traits && e.def.traits.indexOf && e.def.traits.indexOf('armor') !== -1)); }
  function angleTo(a, b) { return Math.atan2(b.y - a.y, b.x - a.x); }
  function dist(a, b) { var dx = a.x - b.x, dy = a.y - b.y; return Math.sqrt(dx * dx + dy * dy); }
  function kdOf(e) {
    var k = e.kd || (e.kd = {});
    if (!k.timers) {
      var defaults = { slowMult: 1, weightMult: 1, kbTakenMult: 1, dmgTakenMult: 1, noRecover: false, launchBoost: 0, rattle: 0 };
      for (var f in defaults) if (k[f] === undefined) k[f] = defaults[f];
      k.timers = {};
    }
    return k;
  }
  // Apply a timed status. key: one of slow, lighten, vuln, noRecover, rattle,
  // bumped, pulled, buried, snared, shieldBroken.
  function setStatus(e, key, frames, apply) {
    var k = kdOf(e);
    k.timers[key] = Math.max(k.timers[key] || 0, frames);
    if (apply) apply(k);
  }
  function hasStatus(e, key) { return !!(e.kd && e.kd.timers && e.kd.timers[key] > 0); }

  function tickStatuses(enemies) {
    enemies.forEach(function (e) {
      var k = e.kd;
      if (!k || !k.timers) return;
      for (var key in k.timers) {
        if (--k.timers[key] > 0) continue;
        delete k.timers[key];
        if (key === 'slow') k.slowMult = 1;
        if (key === 'lighten') k.weightMult = 1;
        if (key === 'vuln') k.kbTakenMult = 1;
        if (key === 'buried') k.dmgTakenMult = 1;
        if (key === 'noRecover') k.noRecover = false;
        if (key === 'rattle') k.rattle = 0;
        if (key === 'tailwind') k.launchBoost = 0;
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
      if (typeof ctx.nearestEdgeAngle === 'function') return ctx.nearestEdgeAngle(e.x, e.y);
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
    def.cooldown = Math.max(1, Math.round(def.cooldown * buffs.speed));
    if (d.stats.special.rapidJab && d.rapidActive) def.cooldown = 2;
    def.kdOwned = true;
    if (t.def && t.def.kdOwned) { for (var k in def) t.def[k] = def[k]; }
    else t.def = def;
    t.level = 1 + (d.levels[0] | 0) + (d.levels[1] | 0);
  }

  // Saved fields (levels, aim, throwDir) are plain; runtime state is
  // non-enumerable so saves and the engine's panel refresh key ignore it.
  var RUNTIME = ['stats', 'buffs', 'traps', 'tar', 'roar', 'fires', 'rapidActive'];
  function ensureData(t, ctx) {
    if (!t.data) t.data = {};
    var d = t.data;
    if (!d.levels) {
      d.levels = [0, 0];
      d.aim = 0;
      d.throwDir = TOWERS[t.type].stats.throwDir || null;
      t.targeting = TOWERS[t.type].defaultTarget || t.targeting;
    }
    if (!Object.prototype.hasOwnProperty.call(d, 'fires') || Object.keys(d).indexOf('fires') !== -1) {
      var init = { stats: null, buffs: null, traps: [], tar: [], roar: { stacks: 0, frames: 0 }, fires: 0, rapidActive: false };
      RUNTIME.forEach(function (k) {
        var v = Object.prototype.hasOwnProperty.call(d, k) && d[k] != null ? d[k] : init[k];
        Object.defineProperty(d, k, { value: v, writable: true, enumerable: false, configurable: true });
      });
    }
    if (!d.buffs || !d.stats || !t.def || !t.def.kdOwned) refreshDef(t, ctx);
    return d;
  }

  // ---- the hit pipeline: every attack goes through here ----
  // opts: damage, kbGrowth, baseKb, launch, stun, spike, ranged, kbMult, dmgMult
  function doHit(t, e, opts, ctx) {
    var d = t.data, s = d.stats, sp = s.special, k = kdOf(e);
    // The engine applies run mods and enemy.kd.dmgTakenMult/kbTakenMult itself.
    var m = t.mult || {};
    var dmgMult = num(opts.dmgMult, 1) * num(m.damage, 1);
    var kbMult = num(opts.kbMult, 1) * d.buffs.kbMult;
    var growthMult = num(m.kb, 1), baseMult = num(m.baseKb, 1);
    if (isArmored(e)) kbMult *= d.buffs.armorKbMult;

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
    // Overflow: past 200% even weak launchers hit hard, so an enemy can't sit
    // at 999% beside a builder that only nudges it (stalled waves).
    var growth = num(opts.kbGrowth, s.kbGrowth);
    var pct = pctOf(e);
    if (launch !== 'none' && launch !== 'pull' && pct >= OVERFLOW.pct) {
      growth = Math.max(growth, OVERFLOW.minGrowth + (pct - OVERFLOW.pct) * OVERFLOW.perPct);
    }
    var hit = {
      damage: num(opts.damage, s.damage) * dmgMult,
      kbGrowth: launch === 'none' ? 0 : growth * kbMult * growthMult,
      baseKb: launch === 'none' ? 0 : num(opts.baseKb, s.baseKb) * kbMult * baseMult,
      noKb: launch === 'none',
      angle: launchAngle(launch, t, e, ctx),
      tower: t,
      ranged: !!opts.ranged,
      spike: launch === 'down',
      stun: opts.stun || 0,
      shieldDamage: num(opts.shieldDamage, s.shieldDamage || 0),
      noStale: d.buffs.noStale,
      ignoreShield: !!opts.ignoreShield,
      ko: !!opts.ko
    };
    var hadShield = shieldHp(e) > 0;
    ctx.hit(e, hit);
    if (hadShield && shieldHp(e) <= 0) onShieldBreak(t, e, ctx);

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
          if (isBoss(e)) opts.kbMult *= sp.homeRun.bossKbMult;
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
      if (sp.crackKo && pctOf(e) >= sp.crackKo.threshold && (e.overPit || (ctx.overVoid && ctx.overVoid(e.x, e.y)) || (ctx.arena && ctx.arena.isPit && ctx.arena.isPit(e.x, e.y)))) opts.ko = true;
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
      if (shieldHp(e) > 0 && !sp.grabIgnoresShield) { doHit(t, e, {}, ctx); return; }
      var throws = 1;
      if (sp.chainGrab) throws = sp.chainGrab.max;
      for (var i = 0; i < throws; i++) {
        if (sp.pummel) doHit(t, e, { damage: sp.pummel.hits * sp.pummel.damage, launch: 'none', stun: 10, ignoreShield: !!sp.grabIgnoresShield }, ctx);
        if (sp.giantSwing) {
          ctx.enemiesNear(e.x, e.y, sp.giantSwing.radius).forEach(function (o) {
            if (o !== e) doHit(t, o, { damage: sp.giantSwing.damage, kbGrowth: sp.giantSwing.kbGrowth }, ctx);
          });
        }
        var last = i === throws - 1 || pctOf(e) >= (sp.chainGrab ? sp.chainGrab.underPct : 0);
        if (last) {
          setStatus(e, 'thrown', 60);
          doHit(t, e, { launch: t.data.throwDir || 'toward_edge', ignoreShield: !!sp.grabIgnoresShield }, ctx);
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
        if (sp.lighten && (!isBoss(o) || sp.lighten.affectsBoss) && (!isArmored(o) || sp.lighten.affectsArmor)) {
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
    if (sp.autoAim) { var tg = pickTarget(t.targeting, ctx.enemiesNear(t.x, t.y, s.range), t, ctx); if (tg) t.data.aim = angleTo(t, tg); }
    t.aim = t.data.aim;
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
          if (sn.breaksArmor) { e.armored = false; if (e.flags) e.flags.armor = false; }
          doHit(t, e, { stun: sn.duration, launch: 'none' }, ctx);
        } else {
          var opts = {};
          if (sp.pinball && hasStatus(e, 'bumped')) opts.kbMult = sp.pinball.kbMult;
          setStatus(e, 'bumped', 90);
          doHit(t, e, opts, ctx);
        }
      });
      if (sp.tar) {
        t.data.tar.push({ x: tr.x, y: tr.y, frames: sp.tar.duration });
      }
      tr.charges--;
      tr.cool = 20;
      if (ctx.fx) ctx.fx(s.trapType === 'snare' ? 'snare' : 'bumper', tr.x, tr.y);
      return tr.charges > 0;
    });
    if (t.data.tar.length) {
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

  var PANEL_CSS = '.kdt{font-size:12px;line-height:1.3;text-align:left}.kdt h3{margin:0 0 2px}.kdt .bl{color:#aab;margin:0 0 6px}' +
    '.kdt .pa{background:#1b1b2e;border:2px solid #0b0b14;border-radius:8px;padding:5px 6px;margin:0 0 6px}.kdt .pa.off{opacity:.55}' +
    '.kdt .pn{font-weight:700}.kdt .pips{float:right;letter-spacing:2px}.kdt .pips i{font-style:normal;color:#444}.kdt .pips i.on{color:#ffd166}' +
    '.kdt .ow{color:#8c8;margin:2px 0}.kdt .nx{margin:4px 0 0}.kdt .nx button{width:100%;text-align:left;white-space:normal}' +
    '.kdt .nx small{display:block;color:#ccd;margin-top:2px}.kdt .lab{color:#99a;margin:6px 0 2px}.kdt .row{display:flex;flex-wrap:wrap;gap:3px}' +
    '.kdt .syn{color:#80deea;margin:6px 0 4px}.kdt .dim{color:#778}.kdt .kd-btn.on{background:#ffd166;color:#111}';
  function injectCss() {
    if (typeof document === 'undefined' || document.getElementById('kdt-css')) return;
    var st = document.createElement('style'); st.id = 'kdt-css'; st.textContent = PANEL_CSS; document.head.appendChild(st);
  }

  function panel(t, ctx) {
    injectCss();
    var d = ensureData(t, ctx), def = TOWERS[t.type], coins = coinsGet(ctx);
    var h = '<div class="kdt"><h3 style="color:' + def.color + '">' + esc(def.name) + '</h3><p class="bl">' + esc(def.blurb) + '</p>';
    def.paths.forEach(function (p, pi) {
      var lv = d.levels[pi] | 0, next = p.tiers[lv], allowed = next && canUpgrade(d.levels, pi);
      var pips = '';
      for (var i = 0; i < p.tiers.length; i++) pips += '<i' + (i < lv ? ' class="on"' : '') + '>&#9679;</i>';
      h += '<div class="pa' + (!next || allowed ? '' : ' off') + '"><span class="pn">' + esc(p.name) + '</span><span class="pips">' + pips + '</span>';
      if (lv > 0) h += '<div class="ow">' + p.tiers.slice(0, lv).map(function (x) { return '&#10003; ' + esc(x.name); }).join('<br>') + '</div>';
      else h += '<div class="dim">' + esc(p.desc) + '</div>';
      if (next && allowed) {
        var cost = costWithDiscount(t, next.cost);
        h += '<div class="nx"><button class="kd-btn kd-small" data-kd="up:' + pi + '"' + (coins < cost ? ' disabled' : '') + '>' + esc(next.name) + ' &middot; ' + cost +
          '<small>' + esc(next.desc) + '</small></button></div>';
      } else if (next) {
        h += '<div class="dim">Locked: the other path is past tier 1.</div>';
      }
      h += '</div>';
    });
    if (def.targeting.length) {
      h += '<div class="lab">Target</div><div class="row">';
      def.targeting.forEach(function (m) {
        var cur = (TARGET_ALIASES[t.targeting] || t.targeting) === m;
        h += '<button class="kd-btn kd-small' + (cur ? ' on' : '') + '" data-kd="tg:' + m + '" title="' + esc(TARGETING[m].desc) + '">' + esc(TARGETING[m].label) + '</button>';
      });
      h += '</div>';
    }
    if (def.throwOptions) {
      h += '<div class="lab">Throw</div><div class="row">';
      def.throwOptions.forEach(function (o) {
        h += '<button class="kd-btn kd-small' + (d.throwDir === o ? ' on' : '') + '" data-kd="th:' + o + '">' + { toward_edge: 'Edge', path_back: 'Back', toward_tower: 'Into tower' }[o] + '</button>';
      });
      h += '</div>';
    }
    if (def.aimable && !(d.stats.special.autoAim)) h += '<div class="lab">Aim</div><div class="row"><button class="kd-btn kd-small" data-kd="aim:-1">&#8634; Left</button><button class="kd-btn kd-small" data-kd="aim:1">Right &#8635;</button></div>';
    var syn = synergiesFor(t, ctx);
    if (syn.length) h += '<div class="syn">' + syn.map(function (id) { var sy = synergy(id); return '&#9733; <b>' + esc(sy.name) + '</b>: ' + esc(sy.desc); }).join('<br>') + '</div>';
    h += '</div>';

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
          t.spent = num(t.spent, 0) + cost;
          refreshDef(t, ctx);
          synCache.frame = -999;
          if (ctx.fx) ctx.fx('upgrade', t.x, t.y);
          return true;
        }
        if (kind === 'tg') { t.targeting = val; return true; }
        if (kind === 'th') { d.throwDir = val; return true; }
        if (kind === 'aim') { d.aim += (+val) * Math.PI / 4; t.aim = d.aim; return true; }
        return false;
      }
    };
  }

  // ---- 3D looks: original toy-robot strikers, cel-shaded by the engine ----
  // KD.buildTowerMesh(THREE, t, R) and KD.animateTower(obj, t, frame, R).
  // 1 world unit = 10 sim px, ground at y = 0. The engine rebuilds the mesh
  // when t.level changes, so upgrade gems on the base update by themselves.
  var WS = 0.1; // world units per sim px

  function buildTowerMesh(THREE, t, R) {
    var def = TOWERS[t.type];
    if (!def) return null;
    var toon = function (geo, color, ol) { return R.toonMesh(geo, color, ol); };
    var col = new THREE.Color(def.color), dark = col.clone().offsetHSL(0, 0, -0.18), light = col.clone().offsetHSL(0, 0, 0.12);
    var grp = new THREE.Group(), u = { parts: {} }, P = u.parts;
    var r = 1.4;

    // shared base: dark plinth with a colored band
    var base = toon(new THREE.CylinderGeometry(r * 1.1, r * 1.25, 0.6, 14), 0x2e3140, 1.06);
    base.position.y = 0.3; grp.add(base);
    var band = toon(new THREE.CylinderGeometry(r * 1.13, r * 1.13, 0.18, 14), col, 0);
    band.position.y = 0.5; grp.add(band);

    // turret rotates to face the target (t.aim)
    var turret = new THREE.Group(); grp.add(turret); P.turret = turret;
    var gem = new THREE.SphereGeometry(0.16, 8, 6);

    switch (t.type) {
      case 'jabber': {
        var body = toon(new THREE.BoxGeometry(1.4, 1.5, 1.3), col); body.position.y = 1.45; turret.add(body);
        var head = toon(new THREE.BoxGeometry(1.0, 0.7, 1.0), light); head.position.y = 2.55; turret.add(head);
        var eye = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.18, 0.7), new THREE.MeshBasicMaterial({ color: 0x0b0b14 }));
        eye.position.set(0.52, 2.6, 0); turret.add(eye);
        P.fists = [-0.45, 0.45].map(function (z) {
          var f = toon(new THREE.BoxGeometry(0.5, 0.45, 0.45), 0xffffff); f.position.set(0.9, 1.6, z); turret.add(f); return f;
        });
        break;
      }
      case 'slugger': {
        var b2 = toon(new THREE.CylinderGeometry(0.85, 1.0, 1.8, 12), col); b2.position.y = 1.5; turret.add(b2);
        var h2 = toon(new THREE.SphereGeometry(0.6, 14, 10), light); h2.position.y = 2.75; turret.add(h2);
        var pivot = new THREE.Group(); pivot.position.set(0.3, 2.0, 0); turret.add(pivot);
        var handle = toon(new THREE.CylinderGeometry(0.12, 0.12, 1.8, 8), 0x6d4c41, 1.15); handle.rotation.z = -Math.PI / 2; handle.position.x = 0.9; pivot.add(handle);
        var headH = toon(new THREE.BoxGeometry(0.8, 0.8, 0.8), dark); headH.position.x = 1.9; pivot.add(headH);
        P.pivot = pivot;
        break;
      }
      case 'spinner': {
        var top = toon(new THREE.ConeGeometry(1.0, 1.6, 14), col); top.rotation.x = Math.PI; top.position.y = 1.5; grp.add(top);
        var cap = toon(new THREE.SphereGeometry(0.5, 12, 8), light); cap.position.y = 2.4; grp.add(cap);
        var rotor = new THREE.Group(); rotor.position.y = 1.8; grp.add(rotor);
        for (var i = 0; i < 3; i++) {
          var arm = toon(new THREE.BoxGeometry(1.6, 0.25, 0.3), dark); var a = i * Math.PI * 2 / 3;
          arm.position.set(Math.cos(a) * 0.9, 0, Math.sin(a) * 0.9); arm.rotation.y = -a; rotor.add(arm);
          var ball = toon(new THREE.SphereGeometry(0.28, 10, 8), 0xffffff); ball.position.set(Math.cos(a) * 1.75, 0, Math.sin(a) * 1.75); rotor.add(ball);
        }
        P.rotor = rotor;
        break;
      }
      case 'spiker': {
        var post = toon(new THREE.BoxGeometry(0.9, 2.4, 0.9), col); post.position.y = 1.7; turret.add(post);
        var beam = toon(new THREE.BoxGeometry(1.8, 0.35, 0.5), dark); beam.position.set(0.7, 2.9, 0); turret.add(beam);
        var spike = toon(new THREE.ConeGeometry(0.35, 1.0, 8), 0xffffff); spike.rotation.z = Math.PI; spike.position.set(1.5, 2.3, 0); turret.add(spike);
        P.spike = spike;
        break;
      }
      case 'grabber': {
        var b5 = toon(new THREE.SphereGeometry(0.95, 14, 10), col); b5.position.y = 1.5; b5.scale.y = 0.9; turret.add(b5);
        var armG = toon(new THREE.BoxGeometry(1.4, 0.3, 0.3), dark); armG.position.set(1.2, 1.6, 0); turret.add(armG);
        P.claws = [-1, 1].map(function (side) {
          var c = toon(new THREE.BoxGeometry(0.6, 0.18, 0.18), 0xffffff); c.position.set(2.0, 1.6, side * 0.25); turret.add(c); return c;
        });
        P.armG = armG;
        break;
      }
      case 'zapper': {
        var b6 = toon(new THREE.CylinderGeometry(0.7, 0.9, 1.6, 10), col); b6.position.y = 1.4; turret.add(b6);
        var barrel = toon(new THREE.CylinderGeometry(0.22, 0.28, 1.4, 10), dark); barrel.rotation.z = -Math.PI / 2; barrel.position.set(0.9, 1.7, 0); turret.add(barrel);
        var ant = toon(new THREE.CylinderGeometry(0.05, 0.05, 0.9, 6), 0x333333, 0); ant.position.y = 2.6; turret.add(ant);
        var orb = new THREE.Mesh(new THREE.SphereGeometry(0.28, 12, 8), new THREE.MeshBasicMaterial({ color: 0xf4ff81 }));
        orb.position.y = 3.1; turret.add(orb);
        P.orb = orb; P.barrel = barrel;
        break;
      }
      case 'gale': {
        var stand = toon(new THREE.CylinderGeometry(0.25, 0.35, 1.6, 8), dark); stand.position.y = 1.2; grp.add(stand);
        var ring = toon(new THREE.TorusGeometry(1.1, 0.15, 8, 20), col); ring.rotation.y = Math.PI / 2; ring.position.set(0.2, 2.3, 0); turret.add(ring);
        var blades = new THREE.Group(); blades.position.set(0.2, 2.3, 0); turret.add(blades);
        for (var j = 0; j < 4; j++) {
          var bl = toon(new THREE.BoxGeometry(0.08, 0.9, 0.35), light, 1.1); bl.position.y = 0; bl.rotation.x = j * Math.PI / 2;
          bl.geometry.translate(0, 0.5, 0); blades.add(bl);
        }
        P.blades = blades;
        // wind cone (sim px -> world)
        var s0 = (t.data && t.data.stats) || def.stats;
        var len = s0.range * WS, half = s0.coneDeg * Math.PI / 360;
        var cone = new THREE.Mesh(new THREE.CircleGeometry(len, 24, -half, half * 2),
          new THREE.MeshBasicMaterial({ color: 0x90caf9, transparent: true, opacity: 0.12, depthWrite: false, side: THREE.DoubleSide }));
        cone.rotation.x = -Math.PI / 2; cone.position.y = 0.06; turret.add(cone);
        P.cone = cone;
        break;
      }
      case 'trapper': {
        var crate = toon(new THREE.BoxGeometry(1.6, 1.3, 1.6), 0x8d6e63); crate.position.y = 1.25; grp.add(crate);
        var lid = toon(new THREE.BoxGeometry(1.7, 0.2, 1.7), col); lid.position.y = 2.0; grp.add(lid);
        var gauge = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.3, 0.9), new THREE.MeshBasicMaterial({ color: 0xffab40 }));
        gauge.position.set(0.82, 1.3, 0); grp.add(gauge);
        P.lid = lid;
        P.trapGroup = new THREE.Group(); grp.add(P.trapGroup);
        P.trapGeo = new THREE.CylinderGeometry(0.55, 0.65, 0.25, 12);
        P.traps = [];
        break;
      }
      case 'tether': {
        var b9 = toon(new THREE.CylinderGeometry(0.8, 0.8, 1.4, 6), col); b9.position.y = 1.3; turret.add(b9);
        var reel = toon(new THREE.TorusGeometry(0.45, 0.14, 8, 16), dark); reel.position.set(0, 2.3, 0); turret.add(reel);
        var hook = toon(new THREE.TorusGeometry(0.3, 0.09, 6, 12, Math.PI * 1.4), 0xffffff, 1.15);
        hook.position.set(1.0, 1.7, 0); turret.add(hook);
        var chain = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1, 6), new THREE.MeshBasicMaterial({ color: 0x555555 }));
        chain.rotation.z = Math.PI / 2; turret.add(chain);
        P.hook = hook; P.chain = chain; P.reel = reel;
        break;
      }
      case 'coach': {
        var b10 = toon(new THREE.CylinderGeometry(0.75, 0.9, 1.7, 12), 0xeeeeee); b10.position.y = 1.45; grp.add(b10);
        var h10 = toon(new THREE.SphereGeometry(0.6, 14, 10), 0xffffff); h10.position.y = 2.7; grp.add(h10);
        var capC = toon(new THREE.CylinderGeometry(0.62, 0.62, 0.25, 14), 0xe53935); capC.position.y = 3.0; grp.add(capC);
        var brim = toon(new THREE.BoxGeometry(0.6, 0.08, 0.8), 0xe53935, 0); brim.position.set(0.55, 2.92, 0); turret.add(brim);
        var whistle = toon(new THREE.SphereGeometry(0.15, 8, 6), 0xffd54f, 0); whistle.position.set(0.6, 2.2, 0); turret.add(whistle);
        var s1 = (t.data && t.data.stats) || def.stats;
        var aura = new THREE.Mesh(new THREE.RingGeometry(s1.range * WS - 0.25, s1.range * WS, 48),
          new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.25, depthWrite: false, side: THREE.DoubleSide }));
        aura.rotation.x = -Math.PI / 2; aura.position.y = 0.05; grp.add(aura);
        P.aura = aura;
        break;
      }
    }

    // upgrade gems: yellow for path 1, cyan for path 2
    var lv = (t.data && t.data.levels) || [0, 0];
    var n = 0;
    for (var p = 0; p < 2; p++) for (var g = 0; g < (lv[p] | 0); g++) {
      var gm = new THREE.Mesh(gem, new THREE.MeshBasicMaterial({ color: p === 0 ? 0xffeb3b : 0x4dd0e1 }));
      var ang = Math.PI * 0.75 + n * 0.45;
      gm.position.set(Math.cos(ang) * r * 1.15, 0.55, Math.sin(ang) * r * 1.15);
      grp.add(gm); n++;
    }
    grp.userData = u;
    return grp;
  }

  function animateTower(obj, t, frame, R) {
    var P = obj.userData && obj.userData.parts;
    if (!P) return;
    if (P.turret && t.aim !== undefined) P.turret.rotation.y = -t.aim;
    var phase = 0; // -1 winding up, 1 striking, 0 idle/cooldown
    if (t.state === 'startup') phase = -1;
    else if (t.state === 'active') phase = 1;
    var d = t.data || {};
    switch (t.type) {
      case 'jabber':
        P.fists.forEach(function (f, i) { f.position.x = 0.9 + (phase === 1 ? ((frame + i * 3) % 6 < 3 ? 0.9 : 0.2) : phase === -1 ? -0.15 : 0); });
        break;
      case 'slugger':
        P.pivot.rotation.y = phase === -1 ? 1.2 : phase === 1 ? -0.5 : 0.2;
        P.pivot.rotation.z = phase === -1 ? 0.3 : 0;
        break;
      case 'spinner':
        P.rotor.rotation.y += phase === 1 ? 0.6 : phase === -1 ? 0.15 : 0.03;
        break;
      case 'spiker':
        P.spike.position.y = phase === 1 ? 1.0 : phase === -1 ? 2.6 : 2.3;
        break;
      case 'grabber':
        var reach = phase === 1 ? 1.0 : 0;
        P.armG.position.x = 1.2 + reach * 0.5;
        P.claws.forEach(function (c, i) { c.position.x = 2.0 + reach; c.position.z = (i ? 1 : -1) * (phase === -1 ? 0.45 : 0.18); });
        break;
      case 'zapper':
        P.orb.scale.setScalar(1 + 0.2 * Math.sin(frame / 6) + (phase === 1 ? 0.5 : 0));
        P.barrel.position.x = phase === 1 ? 0.7 : 0.9;
        break;
      case 'gale':
        P.blades.rotation.x += 0.35;
        P.cone.material.opacity = 0.1 + 0.05 * Math.sin(frame / 8);
        break;
      case 'trapper': {
        var traps = d.traps || [];
        while (P.traps.length < traps.length) {
          var m = R.toonMesh(P.trapGeo, 0xffab40, 1.1);
          P.trapGroup.add(m); P.traps.push(m);
        }
        P.traps.forEach(function (m, i) {
          var tr = traps[i];
          m.visible = !!tr;
          if (!tr) return;
          // trap group is not rotated, so offsets map straight to world
          m.position.set((tr.x - t.x) * WS, 0.15, (tr.y - t.y) * WS);
          var snare = d.stats && d.stats.trapType === 'snare';
          m.material.color.set(snare ? 0x5d4037 : 0xffab40);
          m.scale.y = tr.cool > 0 ? 0.4 : 1;
        });
        P.lid.position.y = 2.0 + (phase !== 0 ? 0.3 : 0);
        break;
      }
      case 'tether': {
        var ext = 0;
        if (phase === 1 && t.target) ext = Math.min(15, Math.sqrt((t.target.x - t.x) * (t.target.x - t.x) + (t.target.y - t.y) * (t.target.y - t.y)) * WS);
        P.hook.position.x = 1.0 + ext;
        P.chain.visible = ext > 0;
        P.chain.scale.y = Math.max(0.01, ext);
        P.chain.position.set(1.0 + ext / 2, 1.7, 0);
        P.reel.rotation.z += phase === 1 ? 0.4 : 0;
        break;
      }
      case 'coach': {
        var roar = d.roar && d.roar.frames > 0 ? d.roar.stacks : 0;
        P.aura.material.opacity = 0.18 + 0.08 * Math.sin(frame / 12) + roar * 0.08;
        if (P.turret) P.turret.rotation.y = frame / 90;
        break;
      }
    }
  }

  function installEngineHooks(KD, api) {
    KD.TOWERS = buildFlatDefs();
    KD.TowerAI = {
      update: function (t, ctx) {
        // Advance our clock once per frame (first tower in the list).
        if (!ctx.towers || ctx.towers[0] === t) {
          frameNo = num(ctx.frame, frameNo + 1);
          tickStatuses(ctx.enemies || (ctx.enemiesNear ? ctx.enemiesNear(0, 0, 1e6) : []));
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
      onKO: onKO
    };
    api.pickTarget = pickTarget;
    KD.buildTowerMesh = buildTowerMesh;
    KD.animateTower = animateTower;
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

'use strict';

// Reviewed navigation, not dispatch or permission. The grant and its later uses
// share a catalog identity but keep their original authority and timing.
const reward = 'victory-road-rewards.js#execute';
const lifecycle = 'referee-lifecycle.js#settle';
const grant = (trigger,operations,links,tests,modes=['required-choice']) => ({
  modes,phases:['victoryRoad'],trigger,operations,surfaces:['victory-road'],
  links:{resolution:reward,undo:reward,...links},tests
});
const hostile = (module,trigger,operations,tests,links={},combined='scripts/test-victory-road-control-combined.js') => ({
  modes:['required-choice','response'],phases:['victoryRoad'],trigger,
  operations,surfaces:['victory-road','referee'],
  links:{eligibility:module+'.js#candidates',targets:'victory-road-hostile-response.js#commitment',
    response:'victory-road-hostile-response.js#open',resolution:'victory-road-hostile-response.js#apply',
    protection:module+'.js#apply',lifecycle:'victory-road-hostile-response.js#settleDelayed',
    undo:'referee-resolution-undo.js#reverse',...links},
  tests:[...tests,'scripts/test-victory-road-hostile-response.js',combined]
});
// The source applies development; the reward command owns the complete receipt,
// payment, Class follow-ups and dependent reversal around that application.
const development = (module,trigger,operations,tests,links={}) => grant(trigger,operations,{
  eligibility:module+'.js#candidates',targets:module+'.js#candidates',
  resolution:module+'.js#apply',...links
},tests);
const training = (trigger,operations,links={}) => development('victory-road-training',trigger,operations,
  ['scripts/test-victory-road-training.js'],links);
const mastery = (trigger,operations,links={}) => development('victory-road-mastery',trigger,operations,
  ['scripts/test-victory-road-mastery.js'],links);
const customization = trigger => ({
  ...development('victory-road-experimentation',trigger,['draw-customization-options','grant-development'],
    ['scripts/test-victory-road-experimentation.js'],{
      targets:'victory-road-experimentation.js#prepare',
      response:'victory-road-roll-commands.js#execute'
    }),
  surfaces:['victory-road','referee']
});
const randomPokemon = trigger => ({
  ...grant(trigger,['draw-pokemon-options','acquire-pokemon'],{
    eligibility:'victory-road-pokemon.js#pool',targets:'victory-road-pokemon.js#valid',
    resolution:'victory-road-pokemon.js#grant',response:'victory-road-roll-commands.js#execute'
  },['scripts/test-victory-road-pokemon.js','scripts/test-post-roll-victory-road.js']),
  surfaces:['victory-road','referee']
});
const tokenDraft = (trigger,test) => ({
  ...grant(trigger,['draw-token-offers','grant-tokens'],{
    eligibility:'victory-road-token-draft.js#pool',targets:'victory-road-token-draft.js#choices',
    response:'victory-road-roll-commands.js#execute'
  },[test,'scripts/test-victory-road-token-combined.js']),
  surfaces:['victory-road','referee']
});
const tokenCascade = trigger => ({
  ...grant(trigger,['queue-token-spins'],{
    usage:'victory-road-token-cascade.js#current',response:'victory-road-roll-commands.js#execute',
    lifecycle:'victory-road-token-cascade.js#settle'
  },['scripts/test-victory-road-double-spin.js','scripts/test-victory-road-token-combined.js']),
  surfaces:['victory-road','referee']
});
// Eligibility/usage here describe the later destination, not permission to claim
// the award. The reward command validates collection before city.apply runs.
const cityAccess = (trigger,test,command='temporary-action-commands',upgrade=false) => ({
  ...grant(trigger,['grant-destination-access'],{
    resolution:'victory-road-city.js#apply',
    eligibility:upgrade?'temporary-vending-rules.js#upgradeActive':'temporary-action-runtime.js#available',
    usage:command+'.js#execute',lifecycle:'victory-road-city.js#bindNextSeries'
  },[test,'scripts/test-victory-road-city-combined.js']),
  modes:['required-choice',upgrade?'passive':'manual'],phases:[],surfaces:['victory-road','actions']
});
const identityHostile = (module,trigger,operations,tests,links={}) => hostile(
  module,trigger,operations,tests,links,'scripts/test-victory-road-identity-combined.js');
const copiedClass = (trigger,operations,test) => ({
  ...development('victory-road-class-access',trigger,operations,[test],{
    usage:'copied-class-access.js#current',lifecycle:'copied-class-access.js#settle'
  }),
  modes:['required-choice','passive'],phases:[],surfaces:['victory-road','sheet','referee']
});
const rosterHostile = (module,trigger,operations,tests,links={}) => hostile(
  module,trigger,operations,tests,links,'scripts/test-victory-road-roster-combined.js');
const chaosHostile = (module,trigger,operations,tests,links={}) => hostile(
  module,trigger,operations,tests,links,'scripts/test-victory-road-chaos-combined.js');
const ballot = () => ({
  ...grant('Resolve Unbans, direct Bans and one qualifying acquisition; no Immunity or Teleport response window opens.',
    ['ban-species','unban-species','acquire-pokemon'],{
      eligibility:'pandaemonium-source.js#verify',targets:'pandaemonium-source.js#pool',
      resolution:'pandaemonium-source.js#execute',delivery:'pandaemonium-source.js#view',
      undo:'pandaemonium-source.js#execute'
    },['scripts/test-direct-bans.js','scripts/test-pandaemonium-source.js','scripts/test-pandaemonium-consequences.js','scripts/test-pandaemonium-certification.js']),
  surfaces:['victory-road','referee']
});
const roulette = gate => (gate==='roster'?rosterHostile:chaosHostile)('victory-road-roster-roulette',
  'Use exact completed Battle participants; protect individual Pokémon, preserve contribution counts, then choose a saved group without reshuffling. Teleport delays the whole exchange.',
  ['redistribute-pokemon'],['scripts/test-victory-road-roster-roulette.js'],{
    targets:'victory-road-roster-roulette.js#source',protection:'victory-road-roster-roulette.js#prepare',
    usage:'victory-road-roulette-choice.js#execute'
  });

// Format collection schedules the benefit. Team building and preview use the
// actual Party slots in the covered Gym, including a same-Gym replacement.
const formatSpin = 'scripts/test-post-roll-victory-road.js';
const formatAccess = (trigger,operations,test,modes=['required-choice','passive']) => ({
  ...grant(trigger,operations,{
    eligibility:'victory-road-eligibility.js#forRoll',resolution:'victory-road-format.js#apply',
    usage:'team-access-context.js#create',lifecycle:'team-rule-context.js#partyFormats'
  },[test,formatSpin],modes),
  phases:[],surfaces:['victory-road','team-builder']
});
const formatTeam = (trigger,operation,eligibility) => ({
  ...grant(trigger,[operation],{
    eligibility, resolution:'victory-road-format.js#apply',usage:'format-team-commands.js#execute',
    delivery:'format-team-commands.js#view',lifecycle:'team-rule-context.js#partyFormats'
  },['scripts/test-format-teams.js','scripts/test-format-replacement-collection.js',formatSpin]),
  phases:[],surfaces:['victory-road','team-builder','battle']
});
const formatRestriction = (trigger,operation,teamConstraint=false) => ({
  ...hostile('victory-road-bluntmons',trigger,[operation],teamConstraint
    ? ['scripts/test-format-constraints-production.js','scripts/test-format-team-feasibility.js',
       'scripts/test-format-replacement-hostile.js','scripts/test-format-replacement-collection.js']
    : ['scripts/test-victory-road-bluntmons-integration.js','scripts/test-bluntmons-move-legality.js'],{
      targets:'victory-road-bluntmons.js#choices',usage:'team-access-context.js#create',
      ...(teamConstraint?{eligibility:'format-team-feasibility.js#assess',lifecycle:'format-replacement-plan.js#prepare'}:{})
    },formatSpin),
  modes:['required-choice','response','passive',...(teamConstraint?['replacement']:[])],
  phases:[],surfaces:['victory-road','referee','team-builder']
});
// These entries describe the named reward branch. The common Risk choice
// (including Cash Out and Token offers) stays in victory-road-rewards.execute.
const riskSpin = 'scripts/test-victory-road-risk-combined.js';
const riskContract = (trigger,operations,usage) => ({
  ...grant(trigger,operations,{
    eligibility:'victory-road-eligibility.js#forRoll',targets:'victory-road-risk-contracts.js#candidates',
    resolution:'victory-road-risk-contracts.js#apply',usage,lifecycle:'token-control-effects.js#riskContractActive'
  },['scripts/test-risk-contracts.js',riskSpin],['required-choice','passive']),
  phases:[]
});
const riskChallenge = (trigger,operations,links) => ({
  ...grant(trigger,operations,{
    eligibility:'victory-road-eligibility.js#forRoll',resolution:'victory-road-risk-challenges.js#apply',
    lifecycle:'victory-road-risk-settlement.js#settle',...links
  },['scripts/test-risk-challenges.js','scripts/test-risk-settlement.js',riskSpin],['required-choice','automatic']),
  phases:[],surfaces:['victory-road','battle']
});

module.exports = {
  'victory-road:format/stabmons': formatAccess(
    'Grant matching-Type move access to Party slots 1–2 in the covered Gym.',
    ['expand-move-access'],'scripts/test-victory-road-format-moves.js'),
  'victory-road:format/alphabet-cup': formatAccess(
    'Grant initial-letter move access to Party slots 1–2 in the covered Gym.',
    ['expand-move-access'],'scripts/test-victory-road-format-moves.js'),
  'victory-road:format/almost-any-ability': formatAccess(
    'Allow approved Ability choices for Party slots 1–2 in the covered Gym.',
    ['expand-ability-access'],'scripts/test-victory-road-format-abilities.js'),
  'victory-road:format/inheritance': formatAccess(
    'Party slots 1–2 may borrow move and Ability access from distinct owned donors for the covered Gym. Both donors remain on the roster.',
    ['borrow-move-ability-access'],'scripts/test-victory-road-format-inheritance.js',['required-choice','optional-trigger']),
  'victory-road:format/bluntmons': formatRestriction(
    'After responses, each affected rival loses matching-Type move access in Party slots 1–2 for the covered Gym.',
    'restrict-move-access'),
  'victory-road:format/monotype': formatRestriction(
    'After responses, each affected rival must share a Type across Party slots 1–3. Recheck feasibility before locking and replace an impossible constraint in the covered Gym.',
    'require-shared-type',true),
  'victory-road:format/type-clause': formatRestriction(
    'After responses, each affected rival must avoid repeated Types in the final Party. Recheck feasibility before locking and replace an impossible constraint in the covered Gym.',
    'restrict-repeated-types',true),
  'victory-road:format/late-registration': formatTeam(
    'Validate Badge costs for the entire preview pool of up to eight, then privately choose the final six for joint reveal.',
    'lock-preview-pool','format-team-commands.js#latePoolLegal'),
  'victory-road:format/open-roster': formatTeam(
    'See locked previews, including Late Registration pools, then privately choose six alongside other pending Trainers before joint reveal.',
    'choose-party-after-preview','format-team-commands.js#open'),
  'victory-road:format/free-agent': formatTeam(
    'After the joint reveal, keep the final Party or replace one member with an eligible roster Pokémon.',
    'replace-party-member','format-team-commands.js#mayEditFreeAgent'),
  'victory-road:risk/blood-price': grant(
    'Permanently sacrifice one owned donor and give a different owned Pokémon one active donor move or Ability.',
    ['release-pokemon','grant-donor-trait'],{eligibility:'victory-road-eligibility.js#forRoll',
      targets:'victory-road-dna-splice.js#candidates',resolution:'victory-road-risk.js#apply'},
    ['scripts/test-victory-road-risk.js',riskSpin]),
  'victory-road:risk/devil-s-contract': riskContract(
    'Grant both injections to any eligible Pokémon. Only that Pokémon retains its Curses during cleansing for the next three Gyms. Curses still expire normally.',
    ['grant-move','grant-ability','restrict-curse-removal'],'token-control-effects.js#curseRemovalRetainedIds'),
  'victory-road:risk/no-insurance': riskContract(
    'Grant an injection to any eligible Pokémon. The roller gains a Badge and cannot use Protection Tokens next Gym.',
    ['grant-injection','grant-badge','restrict-protection-tokens'],'token-control-effects.js#protectionTokenUseReason'),
  'victory-road:risk/bounty-hunter': riskChallenge(
    'Choose a rival and receive the initial payment. The next Gym’s finalized matchup determines the cash winner and whether the roller earns a Badge.',
    ['mark-rival','credit-money','grant-badge'],{targets:'victory-road-risk-challenges.js#candidates'}),
  'victory-road:risk/ironman-contract': riskChallenge(
    'Add a Certification to slots 1–3 next Gym. Winning at least half the Rival Battles makes the benefit permanent for the Pokémon in those final slots.',
    ['reduce-badge-requirement'],{usage:'team-form-rules.js#ironmanRules'}),
  'victory-road:risk/mortgage-the-future': {
    ...grant('Choose one eligible non-recursive reward and forfeit the next base roll. A chosen Normal Token has its own random result and Reroll window.',
      ['choose-reward','forfeit-base-roll'],{eligibility:'victory-road-mortgage.js#options',
        targets:'victory-road-mortgage.js#handoff',resolution:'victory-road-mortgage.js#execute',
        response:'victory-road-roll-commands.js#execute',lifecycle:'victory-road-entitlements.js#scheduleForfeiture',
        undo:'victory-road-mortgage.js#execute'},['scripts/test-victory-road-mortgage.js',riskSpin]),
    phases:[],surfaces:['victory-road','referee']
  },
  'victory-road:risk/all-in': {
    ...grant('Commit development and Arena Trap on one owned Pokémon. Confirm one saved consequence without a Reroll. Trap duration and any Hostage loan advance independently at Battle Results.',
      ['grant-levels','grant-move','grant-ability','force-team-inclusion','resolve-consequence'],{
        eligibility:'victory-road-all-in.js#candidates',targets:'victory-road-all-in.js#prepare',
        resolution:'victory-road-all-in-command.js#execute',usage:'victory-road-all-in-consequences.js#apply',
        delivery:'victory-road-all-in-command.js#view',lifecycle:'victory-road-all-in.js#settle',
        undo:'victory-road-all-in-command.js#execute'
      },['scripts/test-all-in-production.js','scripts/test-all-in-lifecycle.js',riskSpin]),
    phases:[],surfaces:['victory-road','team-builder']
  },
  'victory-road:risk/tax-season': hostile('victory-road-tax-season',
    'Take from each eligible rival plus up to two extra Pokémon. Rivals retaliate in order after the roller against the original roster, with a separate response window per retaliation. Teleport is unavailable.',
    ['transfer-pokemon','resolve-retaliation'],['scripts/test-tax-season-targets.js','scripts/test-tax-season-production.js'],{
      targets:'victory-road-tax-season.js#choices',usage:'victory-road-tax-choice.js#execute',
      lifecycle:'victory-road-tax-season.js#advance'
    },riskSpin),
  'victory-road:risk/advance-payment': {
    ...grant('Collect $40,000 immediately. Overlapping awards halve gains once for their covered Gyms, rounding down to the nearest $50. Each lasts four Gyms.',
      ['credit-money','reduce-income'],{eligibility:'victory-road-eligibility.js#forRoll',
        resolution:'advance-payment.js#award',usage:'cash-income.js#quote',lifecycle:'cash-income.js#active'},
      ['scripts/test-advance-payment.js',riskSpin],['required-choice','passive']),
    phases:[]
  },
  'victory-road:roster/forced-trade': rosterHostile('victory-road-forced-trade',
    'Choose two exact qualifying Battle Pokémon under different owners; exchange both atomically after defenses, or delay the whole exchange with Teleport.',
    ['exchange-pokemon'],['scripts/test-victory-road-forced-trade.js'],{targets:'victory-road-forced-trade.js#source'}),
  'victory-road:roster/end-of-the-road': rosterHostile('victory-road-end-road',
    'Choose one legal exact Pokémon per rival for release; protected recipients retain their Pokémon and remaining targets resolve normally.',
    ['release-pokemon'],['scripts/test-victory-road-end-road.js']),
  'victory-road:roster/new-tricks': rosterHostile('victory-road-new-tricks',
    'Restrict exact rival Pokémon from the reward Gym’s completed Battle next Gym, retaining identity through transfers and Series carryover.',
    ['restrict-pokemon'],['scripts/test-victory-road-roster-new-tricks.js'],{targets:'victory-road-new-tricks.js#source'}),
  'victory-road:roster/hostile-takeover': rosterHostile('victory-road-takeover',
    'Take up to two legal exact Pokémon from different rivals after recipient defenses; preserve current identity and development.',
    ['transfer-pokemon'],['scripts/test-victory-road-takeover.js']),
  'victory-road:roster/loan-shark': rosterHostile('victory-road-loan-shark',
    'Borrow from two legal rivals; the exact identity and original lender survive transfers and Series changes. Return after two covered Battle Results; active loans cannot be sacrificed at the Graveyard.',
    ['loan-pokemon','return-pokemon'],['scripts/test-victory-road-loan-shark.js'],{
      usage:'roster-loans.js#active',lifecycle:'roster-loans.js#settle'
    }),
  'victory-road:roster/musical-chairs': rosterHostile('victory-road-chairs',
    'Redistribute one contributed Pokémon per unprotected Trainer; the roller may swap two saved results, without a Reroll. Teleport delays the whole exchange.',
    ['redistribute-pokemon'],['scripts/test-victory-road-chairs.js'],{
      protection:'victory-road-chairs.js#defendAllocation',usage:'victory-road-chairs-choice.js#execute'
    }),
  'victory-road:roster/roster-roulette': roulette('roster'),
  'victory-road:roster/waiver-claim': {
    modes:['required-choice','response'],phases:['victoryRoad'],surfaces:['victory-road','referee'],
    trigger:'Release legal selected rival Pokémon after defenses, then claim one successfully released identity in the same reward. Teleport is unavailable.',
    operations:['release-pokemon','transfer-pokemon'],
    links:{eligibility:'victory-road-waiver.js#candidates',targets:'victory-road-waiver.js#choices',
      protection:'victory-road-waiver.js#prepare',response:'victory-road-hostile-response.js#open',
      resolution:'victory-road-hostile-response.js#apply',usage:'victory-road-waiver-choice.js#execute',
      undo:'referee-resolution-undo.js#reverse'},
    tests:['scripts/test-victory-road-waiver.js','scripts/test-victory-road-hostile-response.js','scripts/test-victory-road-roster-combined.js']
  },
  'victory-road:roster/pandaemonium': ballot(),
  'victory-road:chaos/pandaemonium': ballot(),
  'victory-road:chaos/new-world-order': chaosHostile('victory-road-new-world-order',
    'Take twenty percent of each rival’s positive cash rounded down to fifty dollars; a delayed portion retains its original amount capped at complete fifty-dollar increments of cash available on return.',
    ['transfer-money'],['scripts/test-victory-road-new-world-order.js'],{targets:'victory-road-new-world-order.js#choices'}),
  'victory-road:chaos/game-master': {
    ...grant('Collect three covered Gyms of City access and bonus Action entitlements under the global cap; next-Gym Event and compatible Modifier setup uses its own command.',
      ['grant-destination-access','grant-action-entitlement','grant-setup-control'],{
        eligibility:'victory-road-game-master.js#reservationReason',resolution:'victory-road-game-master.js#apply',
        usage:'game-master-commands.js#execute',lifecycle:'victory-road-game-master.js#active'
      },['scripts/test-victory-road-game-master.js','scripts/test-game-master-modifier-offers.js','scripts/test-game-master-event.js','scripts/test-action-cap.js']),
    modes:['required-choice','manual','passive'],phases:[],surfaces:['victory-road','referee','actions']
  },
  'victory-road:chaos/roster-roulette': roulette('chaos'),
  'victory-road:chaos/class-shuffle': chaosHostile('victory-road-class-shuffle',
    'Resolve unprotected participants into unique permanent Classes; the roller may swap their saved result with one legal rival. No result Reroll opens.',
    ['replace-class','shuffle-classes'],['scripts/test-victory-road-class-shuffle.js'],{
      targets:'victory-road-class-shuffle.js#choices',protection:'victory-road-class-shuffle.js#prepare',
      usage:'victory-road-chairs-choice.js#execute'
    }),
  'victory-road:chaos/black-market-crash': {
    ...grant('Each Trainer voluntarily contributes zero to three Tokens and receives the same count; the roller chooses first and always receives a bonus Ditto. No hostile response opens.',
      ['redistribute-tokens','grant-tokens'],{eligibility:'black-market-crash.js#verify',
        targets:'black-market-crash.js#view',resolution:'black-market-crash.js#execute',
        delivery:'black-market-crash.js#view',undo:'black-market-crash.js#execute'},
      ['scripts/test-black-market-crash.js']),
    surfaces:['victory-road','referee']
  },
  'victory-road:chaos/perk-shuffle': chaosHostile('victory-road-perk-shuffle',
    'Replace unprotected Trainers’ active non-consumable Perks at the same tiers; the roller chooses one of two saved loadouts with no Reroll.',
    ['replace-perks'],['scripts/test-victory-road-perk-shuffle.js'],{
      targets:'victory-road-perk-shuffle.js#choices',protection:'victory-road-perk-shuffle.js#prepare',
      usage:'victory-road-perk-shuffle-choice.js#execute'
    }),
  'victory-road:chaos/migration': {
    ...grant('Regenerate all Route populations while retaining history, then choose an accessible Route for one free encounter using normal encounter mechanics.',
      ['regenerate-routes','open-free-encounter'],{eligibility:'victory-road-migration.js#source',
        targets:'victory-road-migration.js#routes',resolution:'victory-road-migration.js#execute',
        usage:'route-action-commands.js#execute',response:'route-roll-commands.js#execute',
        delivery:'victory-road-migration.js#view',undo:'victory-road-migration.js#execute'},
      ['scripts/test-victory-road-migration.js','scripts/test-migration-populations.js']),
    surfaces:['victory-road','referee','routes']
  },
  'victory-road:chaos/the-great-reset': chaosHostile('victory-road-great-reset',
    'Choose the development-reset category for rivals; a delayed Trainer portion applies to Pokémon they own when it returns, retaining source protection and removal rules.',
    ['remove-development'],['scripts/test-victory-road-great-reset.js'],{targets:'victory-road-great-reset.js#choices'}),
  'victory-road:city/black-market-access': cityAccess(
    'Collect next-Gym Black Market access; the later visit grants a Token and separately validates any paid immediate Unban.',
    'scripts/test-victory-road-city.js'),
  'victory-road:city/reassignment-office': cityAccess(
    'Collect next-Gym Reassignment Office access; the later service validates redistribution and certification.',
    'scripts/test-victory-road-city-offices.js'),
  'victory-road:city/vending-machine': cityAccess(
    'Collect future Vending Machine access; each later visit owns its saved offers, choices, tradeoffs and use limits.',
    'scripts/test-victory-road-city-offers.js'),
  'victory-road:city/department-store-vip': cityAccess(
    'Collect future Department Store privileges; normal visit commands apply Clearance and selling benefits.',
    'scripts/test-victory-road-city-store.js','department-store-commands',true),
  'victory-road:city/battle-frontier-vip': cityAccess(
    'Collect future Frontier privileges; the visit owns its expanded offers, Rare guarantee and Training Credit.',
    'scripts/test-victory-road-city-frontier.js','frontier-commands',true),
  'victory-road:city/route-pass': cityAccess(
    'Collect future Route Pass access; the normal Route Action owns the two free encounters and their timing.',
    'scripts/test-victory-road-city-route.js','route-action-commands',true),
  'victory-road:city/bulletin-board-insider': cityAccess(
    'Collect future Bulletin Board privileges; the visit reveals six Quests and validates three choices.',
    'scripts/test-victory-road-city-bulletin.js','bulletin-commands',true),
  'victory-road:city/pok-mon-center-platinum': cityAccess(
    'Collect future Center privileges; treatment, Restoration Credit and Emergency Immunity retain service-specific rules.',
    'scripts/test-victory-road-city-center.js','pokemon-center-commands',true),
  'victory-road:city/ranger-contract': cityAccess(
    'Collect future Ranger privileges; stronger Reports and discounted Field Services resolve through normal visits.',
    'scripts/test-victory-road-city-ranger-graveyard.js','ranger-commands',true),
  'victory-road:city/graveyard-license': cityAccess(
    'Collect future Graveyard privileges; sacrifice legality, Destroy Value and Rite choices remain with the Graveyard command.',
    'scripts/test-victory-road-city-ranger-graveyard.js','graveyard-commands',true),
  'victory-road:city/high-roller': cityAccess(
    'Collect future Game Corner privileges; House Credit and loss credit are settled within the visit.',
    'scripts/test-victory-road-city-high-roller.js','game-corner-commands',true),
  'victory-road:city/sanctions-office': cityAccess(
    'Collect future Sanctions Office access at an eligible placement; the later visit validates targets, protections and costs.',
    'scripts/test-victory-road-city-opposed.js'),
  'victory-road:city/repo-office': cityAccess(
    'Collect future Repo Office access at an eligible placement; inventory theft is a separate paid service with its own protection checks.',
    'scripts/test-victory-road-city-opposed.js'),
  'victory-road:city/swap-meet': cityAccess(
    'Collect future Swap Meet access at an eligible placement; the later service owns the atomic forced roster exchange.',
    'scripts/test-victory-road-city-opposed.js'),
  'victory-road:city/fusion-lab': cityAccess(
    'Collect future Fusion Lab access; donor selection, payment and permanent Fusion resolve only at the later visit.',
    'scripts/test-victory-road-city-offices.js'),
  'victory-road:city/estate-office': cityAccess(
    'Collect future Estate Office access; the later paid Inheritance service retains its donor and recipient rules.',
    'scripts/test-victory-road-city-offices.js'),
  'victory-road:city/dragon-s-den': cityAccess(
    'Collect future Dragon’s Den access; the visit saves its random recipient and three deals before the required choice.',
    'scripts/test-victory-road-city-offers.js'),
  'victory-road:city/headstart': {
    ...grant('Collect a bonus Action entitlement for each of the next two Gyms; use the same capped allowance as Training Headstart.',
      ['grant-action-entitlement'],{resolution:'victory-road-headstart.js#apply',
        usage:'provisional-declaration-runtime.js#actionAllowance',lifecycle},
      ['scripts/test-victory-road-city-headstart.js','scripts/test-action-cap.js']),
    modes:['required-choice','passive'],phases:[]
  },
  'victory-road:identity/promotion': {
    ...development('victory-road-promotion',
      'Choose an eligible permanent Class change; the shared acquisition finalizer owns on-obtain rewards and required choices.',
      ['replace-class'],['scripts/test-victory-road-promotion.js'],{lifecycle:'class-change.js#finalize'}),
    surfaces:['victory-road','referee']
  },
  'victory-road:identity/classy': copiedClass(
    'Choose an unoccupied Class for four covered Gyms of secondary access, replacing earlier copied access without on-obtain rewards.',
    ['grant-copied-class'], 'scripts/test-victory-road-class-access.js'),
  'victory-road:identity/roll-a-perk': {
    ...grant('Collect a normal three-choice Perk Offer; its later selection uses the normal Perk command.',
      ['grant-perk-offer'],{targets:'perk-acquisition.js#createEngine',usage:'perk-commands.js#execute'},
      ['scripts/test-victory-road-perk-offers.js']),
    phases:[],surfaces:['victory-road','sheet','referee']
  },
  'victory-road:identity/rebrand-token': grant(
    'Collect one ordinary Rebrand Token; activation has its own target, timing, payment and response validation.',
    ['grant-tokens'],{},['scripts/test-victory-road-rewards.js']),
  'victory-road:identity/perk-ascension': {
    ...grant('Sacrifice one eligible permanent Silver or Gold Perk for a three-choice offer in the next tier; temporary Perks cannot be sacrificed.',
      ['sacrifice-perk','grant-perk-offer'],{eligibility:'perk-acquisition.js#createEngine',
        targets:'perk-acquisition.js#createEngine',usage:'perk-commands.js#execute'},
      ['scripts/test-victory-road-perk-offers.js']),
    phases:[],surfaces:['victory-road','sheet','referee']
  },
  'victory-road:identity/perk-rebrand': identityHostile('victory-road-loadout',
    'Choose one active Perk for same-tier replacement; after a Trainer redirect, the attacker chooses the new Perk within the existing chain.',
    ['replace-perk'],['scripts/test-victory-road-perk-rebrand-integration.js'],
    {targets:'victory-road-loadout.js#choices',usage:'victory-road-perk-choice.js#execute'}),
  'victory-road:identity/loadout-reroll': identityHostile('victory-road-loadout',
    'Choose a Trainer for immediate same-tier Perk replacements after responses; temporary expiries remain and replacements get normal uses.',
    ['replace-perks'],['scripts/test-victory-road-identity-loadout-integration.js']),
  'victory-road:identity/dual-citizenship': copiedClass(
    'Copy another Trainer’s current Class and an eligible active non-consumable Perk for two covered Gyms; copied access grants no on-obtain rewards.',
    ['grant-copied-class','grant-copied-perk'],'scripts/test-victory-road-dual-citizenship.js'),
  'victory-road:identity/class-shuffle': identityHostile('victory-road-class-shuffle',
    'Resolve protected participants and simultaneous unique permanent Class assignments; normal acquisition choices remain separate and results have no Reroll stage.',
    ['replace-class','shuffle-classes'],['scripts/test-victory-road-class-shuffle.js'],
    {targets:'victory-road-class-shuffle.js#choices',protection:'victory-road-class-shuffle.js#prepare'}),
  'victory-road:identity/identity-crisis': identityHostile('victory-road-class-shuffle',
    'Resolve protected participants and schedule two covered Gyms of temporary Classes; reserve originals, block intervening changes and restore their paused history without on-obtain rewards.',
    ['replace-class','schedule-class-restoration'],['scripts/test-victory-road-identity-crisis.js'],
    {targets:'victory-road-class-shuffle.js#choices',protection:'victory-road-class-shuffle.js#prepare',
      lifecycle:'victory-road-identity-crisis.js#settle'}),
  'victory-road:discovery/route-explorer': grant(
    'Collect three Extra Encounter Tokens; their subsequent encounter timing is separate from the reward.',
    ['grant-tokens'],{},['scripts/test-victory-road-rewards.js']),
  'victory-road:discovery/survey-team': grant(
    'Choose a Route and privately reveal its remaining hidden residents; this reward does not acquire a Pokémon.',
    ['reveal-route-residents'],{eligibility:'victory-road-discovery.js#routes',
      targets:'victory-road-discovery.js#routes',resolution:'victory-road-discovery.js#reveal'},
    ['scripts/test-victory-road-discovery.js']),
  'victory-road:discovery/uncharted-territory': grant(
    'Privately reveal up to five hidden residents on the chosen Route, or use known residents when none remain; immediately acquire one saved choice.',
    ['reveal-route-residents','acquire-pokemon'],{eligibility:'victory-road-discovery.js#routes',
      targets:'victory-road-discovery.js#candidates',resolution:'victory-road-discovery.js#acquire'},
    ['scripts/test-victory-road-discovery.js']),
  'victory-road:discovery/draft-pick': randomPokemon(
    'Draw five distinct eligible species one tier above personal Natural Tier, capped at Master Elite; exclude Active species and choose one after single-result Rerolls.'),
  'victory-road:discovery/rare-sighting': randomPokemon(
    'Draw three distinct eligible species two tiers above personal Natural Tier, capped at Master Elite; exclude Active species and choose one after single-result Rerolls.'),
  'victory-road:discovery/lottery-pick': randomPokemon(
    'Draw one eligible species three tiers above personal Natural Tier, capped at Master Elite; exclude Active species, allow replacement before acceptance, and grant without manual selection.'),
  'victory-road:discovery/missing-piece': grant(
    'Choose an eligible species two tiers above personal Natural Tier; this deliberate choice permits an already-owned species and has no generated Pokémon batch.',
    ['choose-pokemon','acquire-pokemon'],{eligibility:'victory-road-missing-piece.js#pool',
      targets:'victory-road-missing-piece.js#pool',resolution:'victory-road-missing-piece.js#grant'},
    ['scripts/test-victory-road-pokemon.js']),
  'victory-road:discovery/type-radar': grant(
    'Choose a Type, privately reveal matching residents on accessible Routes and acquire one matching resident, including known or owned species.',
    ['reveal-route-residents','acquire-pokemon'],{eligibility:'victory-road-route-choices.js#routes',
      targets:'victory-road-route-choices.js#radar',resolution:'victory-road-route-choices.js#claim'},
    ['scripts/test-victory-road-discovery.js']),
  'victory-road:discovery/swarm': {
    ...grant('Draw up to six eligible Route residents hidden-first, excluding Active species; reroll one result at a time, reveal only the accepted batch and acquire up to two.',
      ['draw-pokemon-options','reveal-route-residents','acquire-pokemon'],{
        eligibility:'victory-road-route-choices.js#swarmPool',targets:'victory-road-route-choices.js#valid',
        resolution:'victory-road-route-choices.js#claim',response:'victory-road-roll-commands.js#execute',
        lifecycle:'victory-road-route-choices.js#accept'
      },['scripts/test-victory-road-discovery.js','scripts/test-victory-road-pokemon.js']),
    surfaces:['victory-road','referee']
  },
  'victory-road:discovery/deep-expedition': grant(
    'Choose an accessible Route, reveal its permanent obtainable residents privately and immediately acquire one saved choice.',
    ['reveal-route-residents','acquire-pokemon'],{eligibility:'victory-road-route-choices.js#routes',
      targets:'victory-road-discovery.js#candidates',resolution:'victory-road-discovery.js#acquire'},
    ['scripts/test-victory-road-discovery.js']),
  'victory-road:token/normal-token-combined': {
    ...grant('Accept the displayed Token from the persistent placement-weighted wheel; Rerolls keep that wheel unchanged and acceptance refills only the landed space.',
      ['grant-tokens','refill-token-space'],{eligibility:'victory-road-token-wheel.js#pool',
        targets:'victory-road-token-wheel.js#validate',response:'victory-road-roll-commands.js#execute',
        lifecycle:'victory-road-token-wheel.js#accept'},
      ['scripts/test-victory-road-token-wheel.js','scripts/test-victory-road-token-combined.js']),
    surfaces:['victory-road','referee']
  },
  'victory-road:token/token-draft': tokenDraft(
    'Reveal six placement-weighted Token offers, close the earlier wheel, and choose three; one Reroll replaces all six offers before acceptance.',
    'scripts/test-victory-road-token-draft.js'),
  'victory-road:token/ditto-duo': grant(
    'Collect two separate ordinary Ditto Token copies after accepting the wheel result; later use retains normal Token timing.',
    ['grant-tokens'],{},['scripts/test-victory-road-ditto-duo.js']),
  'victory-road:token/token-contract': grant(
    'Spend up to $15,000 of immediate Token Credit on eligible quantities without the random placement floor; unused credit expires on collection.',
    ['spend-token-credit','grant-tokens'],{eligibility:'victory-road-token-contract.js#pool',
      targets:'victory-road-token-contract.js#quote',cost:'victory-road-token-contract.js#quote'},
    ['scripts/test-victory-road-token-contract.js']),
  'victory-road:token/double-draw': tokenCascade(
    'Queue two additional Token Gate spins; each saved child resolves before the next, shares the persistent wheel and retains its own response stage.'),
  'victory-road:token/triple-draw': tokenCascade(
    'Queue three additional Token Gate spins; each saved child resolves before the next, shares the persistent wheel and retains its own response stage.'),
  'victory-road:token/token-vault': tokenDraft(
    'Reveal eight placement-weighted Token offers, close the earlier wheel, and choose four; one Reroll replaces all eight offers before acceptance.',
    'scripts/test-victory-road-token-vault.js'),
  'victory-road:training/action-replay': training(
    'Choose three immediate Day Care applications using legal TM options; no visit or Action is spent.',
    ['grant-levels','grant-move']),
  'victory-road:training/starter-pack': grant(
    'Collect one Badge, one Extra Encounter Token and two Rerolls; subsequent Token uses have separate timing.',
    ['grant-badge','grant-tokens'],{},['scripts/test-victory-road-rewards.js']),
  'victory-road:training/lake-of-rage': training(
    'Choose two owned recipients for canonical Rage Candy effects; repeated selection extends duration.',
    ['grant-development','extend-duration'],{lifecycle}),
  'victory-road:training/headstart': {
    ...grant('Collect one bonus Action entitlement for each of the next two Gyms; the shared five-Action cap still applies.',
      ['grant-action-entitlement'],{resolution:'victory-road-headstart.js#apply',
        usage:'provisional-declaration-runtime.js#actionAllowance',lifecycle},
      ['scripts/test-victory-road-headstart.js','scripts/test-action-cap.js']),
    modes:['required-choice','passive'],phases:[]
  },
  'victory-road:training/battle-certification': training(
    'Choose one owned exact Pokémon for a permanent one-Badge reduction without changing its Battle Tier.',
    ['reduce-badge-requirement']),
  'victory-road:training/ace-pass': {
    ...training('Choose one owned exact Pokémon; its Badge waiver covers the next two Gyms through the second Battle.',
      ['waive-badge-requirement'],{lifecycle:'team-rule-context.js#grantIsActive'}),
    modes:['required-choice','passive'],phases:[]
  },
  'victory-road:training/fast-track': {
    ...grant('Collect a personal Natural Tier increase for the next Gym, including Series carryover; the award Gym is unchanged.',
      ['raise-personal-natural-tier'],{resolution:'victory-road-headstart.js#apply',
        usage:'team-form-rules.js#personalNaturalTier',lifecycle},
      ['scripts/test-victory-road-fast-track.js']),
    modes:['required-choice','passive'],phases:[]
  },
  'victory-road:training/candy-jar': {
    ...grant('Draw and accept ten saved Candies before collecting; one Reroll replaces the entire Candy batch.',
      ['draw-candy-batch','grant-items'],{eligibility:'victory-road-candy.js#valid',
        response:'victory-road-roll-commands.js#execute'},['scripts/test-victory-road-candy.js']),
    surfaces:['victory-road','referee']
  },
  'victory-road:training/intensive-training': training(
    'Choose one owned Pokémon and two distinct legal TMs; grant five Levels once and both moves.',
    ['grant-levels','grant-move']),
  'victory-road:training/power-level': training(
    'Choose an eligible fully evolved Pokémon; grant four Levels per tier below personal Natural Tier, at least two tiers below.',
    ['grant-levels'],{eligibility:'victory-road-power-level.js#gains'}),
  'victory-road:training/rare-candy-xl': training(
    'Choose one owned exact Pokémon and grant ten permanent Levels.', ['grant-levels']),
  'victory-road:mastery/move-injection': mastery(
    'Choose an owned Pokémon and a legal permanent injected move from its current customization pool.', ['grant-move']),
  'victory-road:mastery/almost-any-ability': mastery(
    'Choose an owned Pokémon and a legal permanent injected Ability from its current customization pool.', ['grant-ability']),
  'victory-road:mastery/inheritance': {
    ...development('victory-road-inheritance',
      'Choose distinct owned donor and recipient; release and identity grant commit together after any Rescue Shelter decision.',
      ['release-pokemon','replace-move-ability-identity'],
      ['scripts/test-victory-road-mastery.js','scripts/test-class-c-shelter-sources.js'],
      {response:'class-shelter-release.js#open',lifecycle:'team-rule-context.js#activeCompositeAccess'}),
    surfaces:['victory-road','referee']
  },
  'victory-road:mastery/experimentation': customization(
    'Select three owned Pokémon, reveal saved Silph customization choices, and accept one per Pokémon; Reroll replaces one Pokémon selection.'),
  'victory-road:mastery/move-draft': customization(
    'Select up to three owned Pokémon, draw eight legal moves each and choose one each; Reroll replaces only one Pokémon selection.'),
  'victory-road:mastery/ability-draft': customization(
    'Select up to three owned Pokémon, draw four legal Abilities each and choose one each; Reroll replaces only one Pokémon selection.'),
  'victory-road:mastery/stab-technique': mastery(
    'Choose an owned Pokémon and an injection-legal move matching either committed species Type.', ['grant-move']),
  'victory-road:mastery/dna-splice': {
    ...development('victory-road-dna-splice',
      'Choose distinct owned donor and recipient plus active donor traits; release and permanent grants commit after any Rescue Shelter decision.',
      ['release-pokemon','grant-move','grant-ability'],
      ['scripts/test-victory-road-mastery.js','scripts/test-class-c-shelter-sources.js'],
      {response:'class-shelter-release.js#open'}),
    surfaces:['victory-road','referee']
  },
  'victory-road:mastery/tera-crown': mastery(
    'Choose one owned exact Pokémon for permanent all-Tera-Type access, retaining normal suppression and removal rules.',
    ['grant-tera-access']),
  'victory-road:mastery/masterpiece': development('victory-road-masterpiece',
    'Choose a free move or Ability injection, or pay once for both on the same Pokémon; the claim command settles payment and follow-ups.',
    ['grant-move','grant-ability','pay-money'],['scripts/test-victory-road-mastery.js'],
    {cost:'victory-road-masterpiece.js#apply'}),
  'victory-road:sanctuary/safe-haven': {
    ...grant('Choose owned exact Pokémon at collection; their protection operates during its covered Gyms.',
      ['grant-protection','prevent-consequence'],{targets:'victory-road-safe-haven.js#candidates',
        resolution:'victory-road-safe-haven.js#apply',protection:'token-control-effects.js#safeHavenProtects',
        lifecycle,undo:'victory-road-training.js#reverse'},['scripts/test-victory-road-safe-haven.js']),
    modes:['required-choice','passive'],phases:[]
  },
  'victory-road:sanctuary/protective-custody': {
    ...grant('Choose one owned exact Pokémon at collection; opposing Control protection follows the saved status duration.',
      ['grant-protection','prevent-consequence'],{targets:'victory-road-safe-haven.js#candidates',
        resolution:'victory-road-safe-haven.js#apply',protection:'token-control-effects.js#safeHavenProtects',
        lifecycle,undo:'victory-road-training.js#reverse'},['scripts/test-victory-road-protective-custody.js']),
    modes:['required-choice','passive'],phases:[]
  },
  'victory-road:sanctuary/insurance-policy': {
    modes:['required-choice','optional-trigger'],phases:[],
    trigger:'Collect the policy in Victory Road; later, the owner allocates or passes eligible loss protection in Live Referee.',
    operations:['grant-protection','prevent-consequence'],surfaces:['victory-road','referee'],
    links:{eligibility:'insurance-policy.js#available',usage:'insurance-policy.js#available',
      resolution:'insurance-policy.js#apply',response:'insurance-choice.js#execute',
      protection:'insurance-policy.js#prevent',lifecycle,undo:reward},
    tests:['scripts/test-insurance-policy.js','scripts/test-victory-road-sanctuary-combined.js']
  },
  'victory-road:sanctuary/guardian-angel': {
    modes:['required-choice','optional-trigger'],phases:[],
    trigger:'Collect the protection in Victory Road; later, the owner protects an eligible recipient or passes in Live Referee.',
    operations:['grant-protection','prevent-consequence'],surfaces:['victory-road','referee'],
    links:{eligibility:'guardian-angel.js#available',usage:'guardian-angel.js#available',
      resolution:'guardian-angel.js#apply',response:'guardian-choice.js#execute',
      protection:'guardian-angel.js#prevent',lifecycle,undo:reward},
    tests:['scripts/test-guardian-angel.js','scripts/test-victory-road-sanctuary-combined.js']
  },
  'victory-road:sanctuary/witness-protection': {
    ...grant('Collect continuous Trainer/resource protection; later Pokémon-targeted effects keep their own legality.',
      ['grant-protection','prevent-consequence'],{eligibility:'witness-protection.js#active',
        resolution:'witness-protection.js#apply',protection:'token-control-effects.js#witnessProtectionReason',lifecycle},
      ['scripts/test-witness-protection.js','scripts/test-victory-road-sanctuary-combined.js']),
    modes:['required-choice','passive'],phases:[]
  },
  'victory-road:sanctuary/protection-package': grant(
    'Reveal and accept five offers, then choose three Protection Tokens; later Token use has its own timing.',
    ['draw-token-offers','grant-tokens'],{eligibility:'victory-road-token-draft.js#pool',
      targets:'victory-road-token-draft.js#choices',response:'victory-road-roll-commands.js#execute'},
    ['scripts/test-victory-road-token-draft.js','scripts/test-victory-road-sanctuary-combined.js']),
  'victory-road:sanctuary/jailbreak': {
    ...grant('Unban up to two available species at collection and retain the source-specific personal Restrict exemptions.',
      ['unban-species','grant-restrict-exemption'],{targets:'victory-road-jailbreak.js#bannedSpecies',
        resolution:'victory-road-jailbreak.js#apply',protection:'token-control-effects.js#pokemonHasRestrictImmunity',
        lifecycle,undo:'victory-road-jailbreak.js#reverse'},['scripts/test-victory-road-jailbreak.js']),
    modes:['required-choice','passive'],phases:[]
  },
  'victory-road:sanctuary/full-recovery': {
    ...grant(
    'Confirm owned Curse cleansing, existing Restrict exemptions and legal restoration; an ineffective reward uses its existing replacement rule.',
    ['cleanse-curse','grant-restrict-exemption','restore-pokemon'],{eligibility:'victory-road-full-recovery.js#eligible',
      targets:'victory-road-full-recovery.js#summary',resolution:'victory-road-full-recovery.js#apply',
      protection:'token-control-effects.js#pokemonHasRestrictImmunity',undo:'victory-road-full-recovery.js#reverse'},
    ['scripts/test-victory-road-full-recovery.js']),
    modes:['required-choice','passive'],phases:[]
  },
  'victory-road:sanctuary/ceasefire': {
    ...grant('Collect cash and schedule the next-Gym hostile Pokémon-effect prohibition, including the existing Series carryover.',
      ['credit-money','schedule-modifier','block-hostile-pokemon-effect'],{resolution:'victory-road-ceasefire.js#apply',
        protection:'token-control-effects.js#ceasefireReason',lifecycle:'victory-road-ceasefire.js#bindNextSeries',
        undo:'victory-road-ceasefire.js#reverse'},['scripts/test-victory-road-ceasefire.js']),
    modes:['required-choice','passive'],phases:[]
  },
  'victory-road:control/control-package': grant(
    'Collect ordinary Ban and Unban Tokens; activation and re-Ban protection belong to their Token sources.',
    ['grant-tokens'],{},['scripts/test-victory-road-control-package.js']),
  'victory-road:control/restriction-order': hostile('victory-road-restriction-order',
    'Choose legal distinct species up to placement, then resolve recipient responses and the scheduled Restricts.',
    ['restrict-species'],['scripts/test-victory-road-restriction-order.js']),
  'victory-road:control/the-smog-thickens': hostile('victory-road-smog',
    'Choose legal exact Pokémon for permanent development removal; recipient defense resolves before removal.',
    ['remove-development'],['scripts/test-victory-road-smog.js']),
  'victory-road:control/wicked-blow': hostile('victory-road-downgrade',
    'Choose one eligible Pokémon per rival; saved two-tier replacements and evolutionary ceilings resolve per recipient.',
    ['reroll-pokemon','apply-evolution-ceiling'],['scripts/test-victory-road-downgrade.js']),
  'victory-road:control/surging-strikes': hostile('victory-road-downgrade',
    'Choose up to six exact Pokémon, at most three per Trainer; saved one-tier replacements resolve per recipient.',
    ['reroll-pokemon','apply-evolution-ceiling'],['scripts/test-victory-road-downgrade.js']),
  'victory-road:control/incinerate': hostile('victory-road-incinerate',
    'Choose up to two eligible Items/TMs per rival; protected or delayed portions retain their original resource selections.',
    ['destroy-items','destroy-tms'],['scripts/test-victory-road-incinerate.js']),
  'victory-road:control/asset-seizure': hostile('victory-road-asset-seizure',
    'Choose up to two eligible Token copies per rival and resolve each recipient through the hostile reward window.',
    ['destroy-tokens'],['scripts/test-victory-road-asset-seizure.js']),
  'victory-road:control/new-tricks': hostile('victory-road-new-tricks',
    'Use exact completed Battle participants for next-Gym restrictions that follow their Pokémon identities.',
    ['restrict-pokemon'],['scripts/test-victory-road-new-tricks.js'],{targets:'victory-road-new-tricks.js#source'}),
  'victory-road:control/no-escape': hostile('victory-road-no-escape',
    'Choose legal future Battle participants under the shared opposing team-slot limit; later inclusion retains normal legality.',
    ['force-team-inclusion'],['scripts/test-victory-road-no-escape.js','scripts/test-victory-road-no-escape-integration.js']),
  'victory-road:control/total-embargo': hostile('victory-road-total-embargo',
    'Choose a legal Trainer; responses and Trainer redirection resolve before the Token-use restriction.',
    ['suppress-token-use'],['scripts/test-victory-road-total-embargo.js','scripts/test-victory-road-total-embargo-integration.js']),
  'victory-road:control/rebrand': hostile('victory-road-rebrand',
    'Choose up to two legal rivals; after responses each changed Class uses the existing acquisition and owner-choice queue.',
    ['replace-class'],['scripts/test-victory-road-rebrand.js','scripts/test-victory-road-rebrand-integration.js']),
  'victory-road:control/loadout-reroll': hostile('victory-road-loadout',
    'Choose a legal Trainer; after responses replace the saved Perk loadout while retaining each temporary expiry.',
    ['replace-perks'],['scripts/test-victory-road-loadout.js','scripts/test-victory-road-loadout-integration.js'])
};

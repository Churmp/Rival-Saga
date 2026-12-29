'use strict';

// Curated navigation into current source code, never runtime dispatch.
// Empty phases means source-dependent timing, never permission in every phase.
// A missing link means unreviewed. Tests are pointers, not success claims.
module.exports = {
  ...require('./class-track-a-matrix'),
  ...require('./class-track-b-matrix'),
  ...require('./class-track-c-matrix'),
  ...require('./class-track-d-matrix'),
  ...require('./victory-road-matrix-bindings'),
  ...require('./token-matrix-bindings'),
  ...require('./modifier-matrix-bindings'),
  ...require('./action-matrix-bindings'),
  ...require('./event-matrix-bindings'),
  ...require('./perk-action-matrix-bindings'),
  ...require('./perk-reward-matrix-bindings'),
  ...require('./perk-battle-matrix-bindings'),
  ...require('./perk-recovery-matrix-bindings'),
  ...require('./perk-response-matrix-bindings'),
  'class:ninja.hazard-pay': {
    modes:['required-choice','automatic'],phases:['gymPayout'],trigger:'Report unique opposing Pokémon and qualifying statuses for host confirmation before payment',
    operations:['report-status','credit-money'],surfaces:['battle','referee','sheet','agenda'],
    links:{eligibility:'class-ninja-hazard-pay.js#view',usage:'class-ninja-hazard-pay.js#reportStatus',
      targets:'class-ninja-hazard-pay.js#view',resolution:'class-ninja-hazard-pay.js#execute',
      lifecycle:'class-ninja-hazard-pay.js#payouts',undo:'class-ninja-hazard-pay.js#reverse'},
    tests:['scripts/test-class-d-payout.js','scripts/test-class-d-guidance.js','scripts/test-class-d-browser.js']
  },
  'class:guitarist.sound-ko-silence': {
    modes:['optional-trigger'],phases:['gymPayout'],trigger:'Report Sound knockouts for host confirmation and exact-target protection',
    operations:['report-knockout','apply-curse'],surfaces:['battle','referee','sheet','agenda'],
    links:{eligibility:'class-sound-ko-report.js#view',usage:'class-sound-ko-report.js#reportStatus',
      targets:'class-sound-ko-report.js#validate',response:'class-sound-ko-report.js#execute',
      protection:'universal-defense.js#resolve',resolution:'class-sound-ko-report.js#resolve',undo:'class-sound-ko-report.js#reverse'},
    tests:['scripts/test-class-encore-training.js','scripts/test-class-d-guidance.js','scripts/test-class-d-browser.js']
  },
  'class:rich-kid.loan': {
    modes:['manual','required-choice'],phases:['action','endGym'],trigger:'Borrow during Actions and choose a repayment at Gym end until cleared',
    operations:['credit-money','spend-money'],surfaces:['actions','shop','sheet','agenda','referee'],
    links:{eligibility:'class-loan-commands.js#view',usage:'class-manual-usage.js#usage',resolution:'class-loan-commands.js#execute',
      lifecycle:'class-loan-commands.js#boundaryReason',undo:'class-loan-commands.js#reverse'},
    tests:['scripts/test-class-loan.js','scripts/test-manual-class-guidance.js','scripts/test-action-locations-browser.js']
  },
  'class:rich-kid.secret-rental': {
    modes:['manual','automatic'],phases:['teamBuild','teamLock','sabotage','teamPreview'],trigger:'Prepare privately before lock and pay only for a fielded rental at Preview',
    operations:['prepare-rental','spend-money'],surfaces:['team-builder','sheet','agenda','referee'],
    links:{eligibility:'secret-rental-commands.js#view',usage:'class-manual-usage.js#usage',targets:'secret-rental-commands.js#view',
      resolution:'secret-rental-commands.js#execute',lifecycle:'secret-rental-commands.js#settle',undo:'secret-rental-commands.js#reverse'},
    tests:['scripts/test-secret-rental.js','scripts/test-manual-class-guidance.js','scripts/test-action-locations-browser.js']
  },
  'class:aroma-lady.berry-harvest': {
    modes:['required-choice'],phases:['gymPayout'],trigger:'Choose one Berry brought to Battle Phase before Gym payment',
    operations:['grant-item'],surfaces:['battle','referee','sheet','agenda'],
    links:{eligibility:'class-aroma-rewards.js#view',usage:'class-aroma-rewards.js#rewardUsed',targets:'class-aroma-rewards.js#evidence',
      resolution:'class-aroma-rewards.js#execute',lifecycle:'class-aroma-rewards.js#paymentReason',undo:'class-aroma-rewards.js#reverse'},
    tests:['scripts/test-class-aroma-rewards.js','scripts/test-class-d-guidance.js','scripts/test-class-d-browser.js']
  },
  'class:aroma-lady.shared-garden': {
    modes:['required-choice'],phases:['gymPayout'],trigger:'Choose a brought Pokémon for each rival who brought no Berries',
    operations:['grant-level'],surfaces:['battle','referee','sheet','agenda'],
    links:{eligibility:'class-aroma-rewards.js#view',usage:'class-aroma-rewards.js#rewardUsed',targets:'class-aroma-rewards.js#evidence',
      resolution:'class-aroma-rewards.js#execute',lifecycle:'class-aroma-rewards.js#paymentReason',undo:'class-aroma-rewards.js#reverse'},
    tests:['scripts/test-class-aroma-rewards.js','scripts/test-class-d-guidance.js','scripts/test-class-d-browser.js']
  },
  'class:sailor.helping-hand': {
    modes:['manual'],phases:['action'],trigger:'Offer another Trainer one extra Action for acceptance',
    operations:['offer-service','grant-action'],surfaces:['actions','sheet','agenda','referee'],
    links:{eligibility:'class-sailor.js#helpingHand',usage:'class-sailor.js#acceptedGifts',targets:'class-sailor.js#helpingHand',
      resolution:'class-sailor.js#resolve',undo:'class-sailor.js#reverse'},
    tests:['scripts/test-class-sailor.js','scripts/test-class-b-browser.js']
  },
  'class:sailor.treasure-island': {
    modes:['manual'],phases:['action'],trigger:'Spend three differently typed Plate equivalents and choose a discovery reward',
    operations:['spend-items','acquire-pokemon','credit-money','grant-tokens'],surfaces:['actions','sheet','agenda','referee'],
    links:{eligibility:'class-sailor-island.js#view',usage:'class-sailor-island.js#discoveries',targets:'class-sailor-island.js#view',
      resolution:'class-sailor-island.js#execute',undo:'class-sailor-island.js#reverse'},
    tests:['scripts/test-class-sailor-island.js','scripts/test-class-b-browser.js']
  },
  'class:guitarist.encore-training': {
    modes:['manual'],phases:['gymPayout'],trigger:'After battle, report a fielded Sound user and confirm training or pass before payout',
    operations:['grant-move-access','grant-ability-access'],surfaces:['battle','referee','sheet','agenda'],
    links:{eligibility:'class-encore-training.js#view',usage:'class-encore-training.js#used',targets:'class-encore-training.js#prepare',
      response:'class-encore-training.js#verify',resolution:'class-encore-training.js#execute',lifecycle:'class-encore-training.js#resolve',
      undo:'class-encore-training.js#reverse'},
    tests:['scripts/test-class-encore-training.js','scripts/test-class-d-browser.js']
  },
  'class:ninja.toxic-cultivation': {
    modes:['automatic','required-choice'],phases:['gymPayout'],trigger:'Save a legal Egg Move when eligible, then grant Levels and qualifying rewards at Gym payment',
    operations:['grant-level','grant-move-access','grant-curse'],surfaces:['battle','referee','sheet','agenda'],
    links:{eligibility:'class-toxic-cultivation.js#view',usage:'class-toxic-cultivation.js#used',targets:'class-toxic-cultivation.js#execute',
      resolution:'class-toxic-cultivation.js#settle',lifecycle:'class-toxic-cultivation.js#reverseLevels',undo:'class-toxic-cultivation.js#reverse'},
    tests:['scripts/test-class-d-payout.js','scripts/test-class-d-browser.js']
  },
  'class:veteran.old-friends': {
    modes:['manual'],phases:['teamBuild'],trigger:'Borrow one unused Legacy move for a current team member',
    operations:['grant-move-access'],surfaces:['team-builder','sheet','agenda','referee'],
    links:{eligibility:'class-old-friends.js#canGrant',usage:'class-old-friends.js#used',targets:'class-old-friends.js#view',
      resolution:'class-old-friends.js#execute',undo:'class-old-friends.js#reverse'},
    tests:['scripts/test-class-old-friends.js','scripts/test-manual-class-guidance.js']
  },
  'class:veteran.war-stories': {
    modes:['required-choice','manual'],phases:['endGym'],trigger:'Rebuild the Battle Box on acquisition or retire another participant after bringing Best Friend this Gym',
    operations:['retire-to-legacy','grant-ticket'],surfaces:['shop','sheet','agenda','referee'],
    links:{eligibility:'class-war-stories.js#view',usage:'class-war-stories.js#used',
      delivery:'class-track-a-guidance.js#setup',lifecycle:'class-acquisition-prototype.js#choose',
      resolution:'class-war-stories.js#execute',undo:'class-war-stories.js#reverse'},
    tests:['scripts/test-class-war-stories.js','scripts/test-manual-class-guidance.js']
  },
  'class:snowboarder-skier.shared-technique': {
    modes:['manual'],phases:['teamBuild','teamLock','teamPreview'],trigger:'Edit Ice donors before personal lock or during eligible Open Roster selection',
    operations:['share-move-access'],surfaces:['team-builder','sheet','agenda','referee'],
    links:{eligibility:'class-shared-technique.js#editable',usage:'class-shared-technique.js#used',targets:'class-shared-technique.js#view',
      resolution:'class-shared-technique.js#execute',undo:'class-shared-technique.js#reverse'},
    tests:['scripts/test-shared-technique.js','scripts/test-manual-class-guidance.js']
  },
  'class:ranger.seasonal': {
    modes:['manual'],phases:['action','teamBuild','shopping'],trigger:'Own declaration or a permanent service accepted by the recipient',
    operations:['change-form','offer-service'],surfaces:['actions','team-builder','shop','sheet','agenda','referee'],
    links:{eligibility:'class-seasonal.js#view',usage:'class-seasonal.js#uses',targets:'class-seasonal.js#preview',
      cost:'class-seasonal.js#execute',response:'class-seasonal.js#verify',resolution:'class-seasonal.js#resolve',
      undo:'class-seasonal.js#reverse'},
    tests:['scripts/test-class-seasonal.js','scripts/test-manual-class-guidance.js']
  },
  'class:snowboarder-skier.stance-swap': {
    modes:['manual'],phases:['action','teamBuild','shopping'],trigger:'Switch an established stance once per Gym during ordinary control',
    operations:['change-stance'],surfaces:['actions','team-builder','shop','sheet','agenda','referee'],
    links:{eligibility:'class-stance.js#options',usage:'class-stance.js#swapUsed',response:'class-stance.js#verify',
      resolution:'class-stance.js#resolve',lifecycle:'class-stance.js#followUp',undo:'class-stance.js#reverse'},
    tests:['scripts/test-class-stance.js','scripts/test-manual-class-guidance.js']
  },
  'class:ruin-maniac.workshop': {
    modes:['manual'],phases:['shopping'],trigger:'Ordinary Shopping with three matching Shards',
    operations:['spend-shards','grant-tm'],surfaces:['shop','sheet','agenda','referee'],
    links:{eligibility:'class-ruin-shards.js#workshop',usage:'class-ruin-shards.js#workshopUses',
      cost:'class-ruin-shards.js#execute',response:'class-ruin-shards.js#verify',
      resolution:'class-ruin-shards.js#resolve',undo:'class-ruin-shards.js#reverse'},
    tests:['scripts/test-class-ruin-shards.js','scripts/test-manual-class-guidance.js']
  },
  'class:scientist.fusion-lab': {
    modes:['manual'],phases:['action','teamBuild','shopping'],trigger:'Personal Fusion during ordinary control',
    operations:['spend-money','fuse-pokemon'],surfaces:['actions','team-builder','shop','sheet','agenda','referee'],
    links:{eligibility:'class-scientist.js#labOptions',usage:'class-scientist.js#labUsed',
      targets:'temporary-action-fusion.js#participants',cost:'class-scientist-lab.js#execute',
      response:'class-scientist-lab.js#redirectTargets',resolution:'class-scientist-lab.js#resolve',
      undo:'class-scientist-lab.js#reverse'},
    tests:['scripts/test-class-scientist.js','scripts/test-manual-class-guidance.js']
  },
  'class:aroma-lady.bitter-fragrance': {
    modes:['manual'],phases:['gymPayout'],trigger:'Completed Battle Berry holders during Battle Results',
    operations:['restrict-pokemon'],surfaces:['battle','referee','sheet','agenda'],
    links:{eligibility:'class-bitter-fragrance.js#options',usage:'class-bitter-fragrance.js#uses',
      targets:'class-bitter-fragrance.js#target',cost:'class-bitter-fragrance.js#execute',
      response:'class-bitter-fragrance.js#redirects',protection:'token-control-effects.js#createInstanceRestriction',
      resolution:'class-bitter-fragrance.js#resolve',undo:'class-bitter-fragrance.js#reverse'},
    tests:['scripts/test-class-bitter-fragrance.js','scripts/test-manual-class-guidance.js']
  },
  'class:hiker.rock-slide': {
    modes:['manual'],phases:['gymPayout'],trigger:'Confirmed opposing Battle participant before payout',
    operations:['spend-trail-counters','wicked-blow'],surfaces:['referee','sheet','agenda'],
    links:{eligibility:'class-rock-slide.js#view',usage:'class-rock-slide.js#uses',
      targets:'class-rock-slide.js#check',cost:'class-trail-counters.js#spend',
      response:'class-rock-slide.js#redirect',protection:'class-shard-fusion.js#protectedTarget',
      resolution:'wicked-blow-runtime.js#prepare',undo:'class-shard-fusion.js#reverse'},
    tests:['scripts/test-class-rock-slide.js','scripts/test-manual-class-guidance.js']
  },
  'class:ruin-maniac.shard-fusion': {
    modes:['manual'],phases:['action','teamBuild','shopping'],trigger:'Wicked Blow recipe during ordinary control',
    operations:['spend-shards','wicked-blow'],surfaces:['referee','sheet','agenda'],
    links:{eligibility:'class-shard-fusion.js#view',usage:'class-shard-fusion.js#wickedUses',
      targets:'class-shard-fusion.js#wickedTargets',cost:'class-shard-fusion.js#spend',
      protection:'class-shard-fusion.js#protectedTarget',resolution:'wicked-blow-runtime.js#prepare',
      undo:'class-shard-fusion.js#reverse'},
    tests:['scripts/test-class-shard-fusion.js','scripts/test-manual-class-guidance.js']
  },
  'class:collector.appraise-collection': {
    modes:['manual'],phases:['action'],trigger:'Current owner acquired the exact Pokémon this Action Phase',
    operations:['credit-money','offer-visit','declare-hostile-effect'],surfaces:['actions','referee','sheet','agenda'],
    links:{eligibility:'class-appraisal.js#view',targets:'class-appraisal.js#view',
      usage:'class-appraisal.js#usedThisGym',delivery:'class-appraisal.js#view',
      resolution:'class-appraisal.js#execute',response:'class-appraisal.js#verify',undo:'class-appraisal.js#reverse'},
    tests:['scripts/test-class-appraisal.js']
  },
  'class:ace-trainer.untouchable': {
    modes:['optional-trigger'],phases:[],trigger:'An eligible negative consequence threatens this recipient',
    operations:['prevent-consequence'],surfaces:['sheet','agenda','referee'],
    links:{eligibility:'class-presence-choice.js#pendingSource',usage:'class-presence-counter.js#spend',
      targets:'class-presence-choice.js#offers',resolution:'class-presence-choice.js#execute',
      lifecycle:'class-ace-presence.js#beginGym',protection:'class-presence-choice.js#protectPlayers',
      undo:'class-presence-counter.js#restore'},
    tests:['scripts/test-class-ace-presence.js','scripts/test-class-presence-choice.js']
  },
  'class:ace-trainer.elite-conditioning': {
    modes:['automatic','passive'],phases:[],trigger:'Consecutive Battle brings and current EV capacity',
    operations:['change-ev-cap'],surfaces:['team-builder','sheet'],
    links:{eligibility:'class-elite-conditioning.js#plan',resolution:'class-elite-conditioning.js#apply',
      lifecycle:'class-elite-conditioning.js#capacity',undo:'class-elite-conditioning.js#apply'},
    tests:['scripts/test-class-elite-conditioning.js']
  },
  'class:fisherman.cold-storage': {
    modes:['automatic','required-choice'],phases:[],trigger:'Qualifying release followed by Token selection',
    operations:['protect-token'],surfaces:['referee','sheet'],
    links:{eligibility:'class-cold-storage.js#pending',delivery:'class-cold-storage.js#view',
      resolution:'class-cold-storage.js#execute',lifecycle:'class-cold-storage.js#attachReleased',
      undo:'class-cold-storage.js#reverse'},
    tests:['scripts/test-class-cold-storage.js','scripts/test-class-cold-storage-browser.js']
  },
  'class:fisherman.drag-under': {
    modes:['response'],phases:[],trigger:'Eligible pending random result, including your own',
    operations:['reroll'],surfaces:['referee','sheet'],
    links:{eligibility:'class-drag-under-command.js#options',delivery:'class-drag-under-command.js#options',
      response:'class-drag-under-command.js#verify',resolution:'class-drag-under-command.js#execute',
      undo:'class-drag-under-command.js#reverse'},
    tests:['scripts/test-drag-under-review-server.js']
  },
  'class:blackbelt.fighting-draw': {
    modes:['automatic'],phases:[],trigger:'Qualifying acquisition, excluding its own bonus',
    operations:['grant-pokemon'],surfaces:['sheet'],
    links:{targets:'class-fighting-draw.js#pool',resolution:'class-fighting-draw.js#award',
      undo:'class-fighting-draw.js#reverse'},tests:['scripts/test-class-fighting-draw.js']
  },
  'class:youngster.partner-promise': {
    modes:['automatic'],phases:[],trigger:'Eligible removal of the marked Partner before Substitute',
    operations:['prevent-consequence'],surfaces:['sheet'],
    links:{usage:'class-partner-promise.js#uses',protection:'class-partner-promise.js#prevent',
      resolution:'class-partner-promise.js#prevent'},tests:['scripts/test-class-partner-promise.js']
  },
  'class:mechanic.scrap-metal': {
    modes:['manual'],phases:['gymPayout'],trigger:'Completed battle evidence before payout',
    operations:['release-pokemon','credit-money','grant-token'],surfaces:['referee','sheet','agenda'],
    links:{eligibility:'class-scrap-metal.js#offer',usage:'class-scrap-metal.js#uses',
      targets:'class-scrap-metal.js#candidates',delivery:'class-scrap-metal.js#view',
      resolution:'class-mass-liberation.js#resolve',undo:'class-mass-liberation.js#reverseDeclaration'},
    tests:['scripts/test-scrap-metal.js']
  },
  'class:ninja.venom-seal': {
    modes:['manual'],phases:['teamBuild'],trigger:'Team preparation before any team locks',
    operations:['restrict-type'],surfaces:['referee','sheet','agenda'],
    links:{eligibility:'class-venom-seal.js#options',usage:'class-venom-seal.js#used',
      resolution:'class-venom-seal.js#resolve',undo:'class-venom-seal.js#reverse'},
    tests:['scripts/test-class-venom-seal.js']
  },
  'class:hex-maniac.ability-hex': {
    modes:['manual'],phases:['sabotage'],trigger:'Sacrifice three eligible Ghost or Bug Pokémon',
    operations:['release-pokemon','declare-hostile-effect'],surfaces:['referee','sheet','agenda'],
    links:{eligibility:'ability-hex-command.js#offer',usage:'ability-hex-command.js#spent',
      cost:'ability-hex-command.js#material',resolution:'ability-hex-command.js#proceed',undo:'ability-hex-command.js#reverse'},
    tests:['scripts/test-ability-hex-command.js','scripts/test-class-ability-hex.js']
  },
  ...Object.fromEntries(['catch-juggle','roster-juggle','prop-juggle'].map(ability=>{
    const prop=ability==='prop-juggle', catches=ability==='catch-juggle';
    const source=prop?'class-prop-juggle.js':'class-juggle.js';
    return ['class:juggler.'+ability,{
      modes:['manual'],phases:prop?['sabotage']:catches?['action']:['action','teamBuild','shopping'],
      trigger:prop?'Two rival occupied slots':catches?'Two rivals with Action Phase acquisitions':'Two eligible rival rosters',
      operations:[prop?'exchange-items':'transfer-pokemon'],surfaces:['referee','sheet','agenda'],
      links:{eligibility:source+'#options',usage:source+'#used',targets:source+'#pair',
        resolution:source+'#resolve',undo:'class-juggle.js#reverse'},
      tests:[prop?'scripts/test-class-prop-juggle.js':'scripts/test-class-juggle.js']
    }];
  })),
  'class:plasma-grunt.mass-liberation': {
    modes:['manual','required-choice'],phases:['action'],trigger:'Declaration, payment choice, then defense of unpaid recipients',
    operations:['collect-payment','release-pokemon'],surfaces:['referee','sheet','agenda'],
    links:{eligibility:'class-mass-liberation.js#eligibleTargets',delivery:'class-mass-liberation.js#view',usage:'class-mass-liberation.js#used',
      targets:'class-mass-liberation.js#currentTargets',cost:'class-mass-liberation.js#applyPayments',
      response:'class-mass-liberation.js#answer',protection:'universal-defense.js#resolve',
      resolution:'class-mass-liberation.js#resolve',undo:'class-mass-liberation.js#reverseDeclaration'},
    tests:['scripts/test-class-mass-liberation.js','scripts/test-universal-defense.js']
  },
  'perk:showboat': {
    modes:['manual'],phases:['teamBuild'],trigger:'Reveal all submitted sets of one party member before Team Lock',
    operations:['reveal-set','lock-set','temporary-levels'],surfaces:['team-builder','battle'],
    links:{eligibility:'perk-battle-choices.js#options',targets:'perk-showboat.js#capture',usage:'perk-showboat.js#current',
      resolution:'perk-commands.js#execute',lifecycle:'perk-showboat.js#draftError',
      delivery:'private-draft-snapshots.js#project',undo:'perk-battle-choices.js#remove'},
    tests:['scripts/test-perk-showboat.js','scripts/test-action-locations-browser.js']
  },
  'perk:beast-in-a-dream': {
    modes:['manual'],phases:['action'],trigger:'Declare a Beast Ball Move or Dream Ball Ability before a random Route encounter',
    operations:['grant-move-access','grant-ability-access'],surfaces:['routes','actions'],
    links:{eligibility:'perk-runtime.js#beastInADream',usage:'perk-runtime.js#dreamDeclarations',
      targets:'route-ball-command.js#apply',cost:'route-acquisition-command.js#apply',resolution:'route-acquisition-command.js#apply',
      delivery:'perk-runtime.js#beastInADream',undo:'route-undo.js#reverse'},
    tests:['scripts/test-route-action-commands.js','scripts/test-action-locations-browser.js']
  },
  'perk:career-counselor': {
    modes:['required-choice','automatic'],phases:['preGym','gymStart','action','teamBuild','shopping','victoryRoad'],
    trigger:'Choose between eligible random permanent or temporary Trainer Classes, including secondary Classes',
    operations:['choose-class'],surfaces:['referee','victory-road'],
    links:{eligibility:'perk-career-counselor.js#eligible',targets:'perk-career-counselor.js#draw',
      delivery:'perk-career-counselor.js#choices',resolution:'perk-career-counselor.js#choose',
      undo:'rebrand-acquisition.js#reverse',response:'post-roll-rebrand.js#read'},
    tests:['scripts/test-perk-career-counselor.js','scripts/test-opening-event-presence.js','scripts/test-victory-road-class-shuffle.js',
      'scripts/test-temporary-career-counselor.js','scripts/test-victory-road-identity-crisis.js','scripts/test-gym-payment.js',
      'scripts/test-game-corner-commands.js','scripts/test-action-locations-browser.js']
  },
  'perk:franchise-owner': {
    modes:['manual','automatic'],phases:['action'],trigger:'Choose a location on acquisition and earn $500 per Action a rival spends there',
    operations:['choose-location','gain-money'],surfaces:['sheet','actions','routes'],
    links:{eligibility:'perk-franchise-owner.js#source',targets:'perk-franchise-owner.js#location',
      resolution:'perk-franchise-owner.js#settle',undo:'perk-franchise-owner.js#withoutPayments'},
    tests:['scripts/test-perk-franchise-owner.js','scripts/test-route-action-commands.js','scripts/test-action-locations-browser.js']
  },
  'perk:vip-card': {
    modes:['manual','automatic'],phases:['action'],trigger:'Choose a facility on acquisition and upgrade each visit that spends an Action there',
    operations:['choose-facility','upgrade-visit'],surfaces:['sheet','actions'],
    links:{eligibility:'temporary-vending-rules.js#vipCard',targets:'temporary-vending-rules.js#vipFacility',
      resolution:'temporary-vending-rules.js#upgradeActive',usage:'temporary-vending-rules.js#vipCard'},
    tests:['scripts/test-perk-vip-card.js','scripts/test-action-locations-browser.js']
  },
  'perk:road-scholar': {
    modes:['manual','automatic'],phases:['victoryRoad'],trigger:'Choose a Gate on acquisition and one of two results when the Gate spin matches',
    operations:['choose-gate','choose-reward'],surfaces:['sheet','victory-road'],
    links:{eligibility:'perk-road-scholar.js#matches',targets:'perk-road-scholar.js#offer',resolution:'perk-road-scholar.js#choose',
      usage:'perk-road-scholar.js#entry',delivery:'perk-road-scholar.js#view',undo:'perk-road-scholar.js#reopen',response:'victory-road-roll-commands.js#execute'},
    tests:['scripts/test-perk-road-scholar.js','scripts/test-action-locations-browser.js']
  },
  'perk:equipment-manager': {
    modes:['manual'],phases:['teamBuild','teamLock','teamPreview','rivalBattles'],trigger:'Submit two held Items for Slot 4 and choose one before each Rival Battle',
    operations:['lock-item','choose-item'],surfaces:['team-builder','battle'],
    links:{eligibility:'team-loadouts.js#equipment',targets:'team-loadouts.js#variants',resolution:'ranger-adaptive-commands.js#attachSets',
      usage:'ranger-adaptive-commands.js#execute',delivery:'private-gameplay-delivery.js#inspectedSets'},
    tests:['scripts/test-perk-showboat.js','scripts/test-battle-report-commands.js','scripts/test-action-locations-browser.js']
  },
  'perk:flex-slot': {
    modes:['manual'],phases:['teamBuild','teamLock','teamPreview','rivalBattles'],trigger:'Submit two legal sets for Slot 5 and choose one before each Rival Battle',
    operations:['lock-set','choose-set'],surfaces:['team-builder','battle'],
    links:{eligibility:'team-loadouts.js#alternate',resolution:'ranger-adaptive-commands.js#attachSets',
      usage:'ranger-adaptive-commands.js#execute',delivery:'private-team-snapshots.js#publicTeam'},
    tests:['scripts/test-perk-showboat.js','scripts/test-ranger-adaptive-commands.js','scripts/test-action-locations-browser.js']
  },
  'perk:rules-lawyer': {
    modes:['manual'],phases:['teamBuild'],trigger:'Choose one party member and one active individual restriction before Team Lock',
    operations:['ignore-modifier'],surfaces:['team-builder'],
    links:{eligibility:'perk-battle-choices.js#options',targets:'perk-battle-choices.js#validate',
      usage:'perk-battle-choices.js#choice',resolution:'perk-commands.js#execute',lifecycle:'perk-battle-choices.js#ignoredInstance',
      delivery:'private-draft-snapshots.js#project',undo:'perk-battle-choices.js#remove'},
    tests:['scripts/test-perk-showboat.js','scripts/test-action-locations-browser.js','scripts/test-ranger-adaptive-commands.js']
  },
  'perk:adaptable': {
    modes:['manual'],phases:['teamBuild'],trigger:'Choose one party member if the saved opening Modifier Load reached three',
    operations:['temporary-levels'],surfaces:['team-builder'],
    links:{eligibility:'perk-battle-choices.js#options',targets:'perk-battle-choices.js#validate',
      usage:'perk-battle-choices.js#choice',resolution:'perk-commands.js#execute',lifecycle:'opening-flow-commands.js#openingLoad',
      delivery:'private-draft-snapshots.js#project',undo:'perk-battle-choices.js#remove'},
    tests:['scripts/test-gym-opening.js','scripts/test-perk-showboat.js','scripts/test-action-locations-browser.js']
  },
  'perk:market-watcher': {
    modes:['optional-trigger'],phases:['marketWatcher'],trigger:'Review a qualifying settled order at Shop close',
    operations:['purchase'],surfaces:['shop'],
    links:{eligibility:'perk-runtime.js#marketWatcherOffers',resolution:'shop-commands.js#execute',
      undo:'shop-commands.js#reverse'},tests:['scripts/test-perk-black-market.js','scripts/test-token-browser.js']
  },
};

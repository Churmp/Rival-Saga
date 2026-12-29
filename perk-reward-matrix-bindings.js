'use strict';

// Navigation only. A payment inverse restores settlement. Choices made before
// payment have separate commands and must be corrected in dependency order.
const payment='scripts/test-gym-payment.js';
const opening='scripts/test-gym-opening.js';
const browser='scripts/test-token-browser.js';
const trade='scripts/test-transaction-commands.js';
const shop='scripts/test-shop-commands.js';
const legacy='scripts/test-legacy-commands.js';
const cash=['credit-money'];
const badge=['grant-badge'];
const registered='perk-runtime.js#registeredPartyIds';
const entry='perk-runtime.js#teamBuildingTotals';

function payout(trigger,calculator='gymResultPerks',operations=cash,links={},options={}) {
  return {
    trigger,operations,modes:['automatic'],phases:['gymPayout'],surfaces:['battle'],
    links:{eligibility:'perk-runtime.js#has',resolution:'perk-runtime.js#'+calculator,
      usage:'gym-payment-calculation.js#inputs',lifecycle:'gym-payment-commands.js#execute',
      undo:'gym-payment-undo.js#reverse',...links},
    tests:[payment],...options
  };
}

function party(trigger,links={},options={}) {
  return {
    trigger,operations:['grant-levels'],modes:['automatic'],phases:['gymPayout'],surfaces:['battle'],
    links:{eligibility:'perk-runtime.js#has',targets:registered,usage:'perk-party-levels.js#plan',
      resolution:'perk-party-levels.js#apply',lifecycle:'gym-payment-commands.js#execute',
      undo:'gym-payment-undo.js#reverse',...links},
    tests:[payment],...options
  };
}

function inventory(trigger,ticket=false) {
  return {
    trigger,modes:['automatic'],phases:['gymStart'],surfaces:['referee','sheet'],
    operations:[ticket?'grant-legacy-ticket':'grant-tokens'],
    links:{eligibility:'perk-runtime.js#has',resolution:'perk-runtime.js#gymStartInventoryGrants',
      lifecycle:'opening-flow-commands.js#execute',undo:'referee-boundary-undo.js#reverse'},
    tests:ticket?[opening,legacy]:[opening]
  };
}

const battleChoice={modes:['manual','automatic'],phases:['rivalBattles','gymPayout'],tests:[payment,browser]};
const previous={targets:registered};
const form={targets:'perk-runtime.js#lockedBattleSpecies'};
const expiring={lifecycle:'perk-party-levels.js#lostWhenBenched'};

module.exports=require('./perk-browser-evidence').withBrowserTests({
  'perk:mr-beast':inventory('Grant a Beast Ball Token below the three-copy cap'),
  'perk:dreamer':inventory('Grant a Dream Ball Token below the three-copy cap'),
  'perk:blockade':inventory('Grant an Embargo Token below the three-copy cap'),
  'perk:foresight':inventory('Grant a Foresight Curse below the three-copy cap'),
  'perk:arena-trap':inventory('Grant an Arena Trap Token below the three-copy cap'),
  'perk:invisibility-cloak':inventory('Grant a Smokescreen Token below the three-copy cap'),
  'perk:family-business':inventory('Grant a Legacy Ticket below the two-ticket cap, counting older copies',true),
  'perk:elite-sponsor':{
    trigger:'Pay the base Rival win amount at Gym Start with applicable income adjustments',
    modes:['automatic'],phases:['gymStart'],operations:cash,surfaces:['referee','sheet'],
    links:{eligibility:'perk-runtime.js#has',cost:'cash-income.js#quote',usage:'perk-runtime.js#eliteSponsorPayments',
      resolution:'perk-runtime.js#applyEliteSponsorPayments',lifecycle:'opening-flow-commands.js#execute',
      undo:'referee-boundary-undo.js#reverse'},tests:[opening]
  },

  'perk:income-perk':payout('Double normal Rival win and loss cash before High Stakes','rivalBattleCash',['multiply-payout']),
  'perk:old-reliable':payout('Protect each three-Gym returning Pokémon against one harmful effect next Gym',
    'registeredPartyIds',['grant-protection'],{eligibility:'perk-party-history.js#reliableParty',resolution:'perk-party-history.js#award',
      protection:'token-control-effects.js#interceptEffectWithSubstitute',lifecycle:'referee-lifecycle.js#settle'},
    {tests:[payment,browser,'scripts/test-perk-party-history.js','scripts/test-referee-species-resolution.js']}),
  'perk:cursed-blessing':payout('Pay once for a registered Pokémon cursed by a rival before a win',
    'gymResultPerks',cash,previous,{tests:[payment,browser,'scripts/test-perk-party-history.js','scripts/test-referee-species-resolution.js']}),
  'perk:battle-pass':payout('Add cash for each completed Rival win and loss'),
  'perk:hype-sponsor':payout('Award cash once for a six-point Rival victory'),
  'perk:interest':payout('Award cash when the Gym ledger contains no qualifying spend'),
  'perk:fair-play-bonus':payout('Award cash when no confirmed declaration counted as rival interference',
    'gymResultPerks',cash,{eligibility:'perk-runtime.js#directsNegativeEffect'}),
  'perk:fan-favorite':payout('Pay the current owner of a qualifying Saga KO leader',
    'gymResultPerks',cash,{},{tests:[payment,browser]}),
  'perk:fresh-rotation':payout('Reward at least three newcomers compared with the preceding registered party',
    'gymResultPerks',cash,previous,{tests:[payment,browser]}),
  'perk:stubborn':payout('Reward the same six registered records across consecutive Gyms',
    'gymResultPerks',cash,previous,{tests:[payment,browser]}),
  'perk:type-sponsor':payout('Reward three locked party members sharing a type','gymResultPerks',cash,form),
  'perk:matching-outfits':payout('Reward three matching held Items using the applicable saved loadouts',
    'gymResultPerks',cash,{targets:registered}),
  'perk:budget-build':payout('Reward a locked party within the Trainer’s Natural Tier','gymResultPerks',cash,form),
  'perk:small-sponsor':payout('Sponsor one registered Pokémon against an upcoming rival and pay for up to five recorded KOs',
    'gymResultPerks',cash,{eligibility:'perk-battle-choices.js#options',targets:'perk-battle-choices.js#choice',
      usage:'perk-battle-choices.js#record'},battleChoice),
  'perk:badge-master':payout('Grant Badges for newly crossed three-win Series thresholds','gymBadgeAwards',badge),
  'perk:comeback-kid':payout('Grant a Badge and Momentum for at least three losses this Gym',
    'gymBadgeAwards',['grant-badge','grant-momentum']),
  'perk:close-game':payout('Award cash and Momentum once for a one-point Rival loss',
    'gymMomentumAwards',['credit-money','grant-momentum'],{},{tests:[payment,browser]}),
  'perk:last-place-luck':payout('Grant Momentum at shared Series rank four or five after results',
    'gymMomentumAwards',['grant-momentum'],{},{tests:[payment,browser]}),
  'perk:punching-up':payout('Reward a win against a rival with more Badges at Team Building entry',
    'rivalUpsetAwards',badge,{targets:entry},{tests:[payment,browser]}),
  'perk:underdog-story':payout('Use the first win over a higher-ranked rival and the saved entry rank gap',
    'rivalUpsetAwards',cash,{targets:entry},{tests:[payment,browser]}),
  'perk:beatdown':payout('Choose a lower-Badge rival before the matchup and earn a Badge for defeating them',
    'rivalUpsetAwards',badge,{targets:'perk-runtime.js#beatdownTargets',usage:'perk-beatdown.js#choose'},battleChoice),
  'perk:dark-sage':{
    trigger:'Lock all rival calls, optionally reroll one flip, then score losses and destroy one exact-level Item or TM per correct call',
    modes:['required-choice'],phases:['gymStart'],operations:['spend-money','destroy-inventory-resource'],surfaces:['referee','agenda'],
    links:{eligibility:'perk-dark-sage.js#current',targets:'perk-dark-sage.js#targets',usage:'perk-lucky-break.js#spendWheel',
      resolution:'perk-dark-sage.js#execute',delivery:'perk-dark-sage.js#view',protection:'perk-dark-sage.js#protect',
      response:'class-dirty-trick.js#offer',lifecycle:'opening-flow-commands.js#execute',undo:'perk-dark-sage.js#reverse'},
    tests:['scripts/test-perk-dark-sage.js','scripts/test-action-locations-browser.js']
  },
  'perk:badge-bandit':{
    trigger:'Choose a defeated rival or pass before payment. Check protection before removing an ordinary Badge.',
    modes:['required-choice'],phases:['gymPayout'],operations:['remove-badge'],surfaces:['battle','referee'],
    links:{targets:'perk-battle-choices.js#badgeBanditTargets',eligibility:'perk-badge-bandit.js#removableBadges',
      resolution:'perk-badge-bandit.js#choose',protection:'perk-badge-bandit.js#resume',undo:'perk-badge-bandit.js#reverse'},
    tests:[payment]
  },
  'perk:secret-badge':{
    trigger:'Include one additional Badge in the team budget during effective ownership',
    modes:['passive'],phases:['teamBuild','teamLock'],operations:['increase-badge-budget'],surfaces:['team-builder'],
    links:{eligibility:'perk-runtime.js#has',resolution:'perk-runtime.js#effectiveBadgePoints',
      usage:'server-team-rules.js#formIssues',undo:'perk-undo.js#reverse'},tests:[payment]
  },

  'perk:pokerus':party('Grant a Level to each registered member and remove its grants when omitted',expiring),
  'perk:homegrown':party('Grant Levels to at least three returning records and remove their grants when omitted',expiring),
  'perk:specialist-bonus':party('Grant a Level to each member of a group of four or more sharing a type',form,{tests:[payment,browser]}),
  'perk:iron-wall':party('Grant two Levels to registered members with no recorded KOs this Gym',
    {eligibility:'perk-runtime.js#recordedKoCount'},{tests:[payment,browser]}),
  'perk:bench-warmer':party('Choose one or two eligible benched recipients or pass before payment',
    {eligibility:'perk-battle-choices.js#options',targets:'perk-battle-choices.js#choice'},
    {modes:['required-choice','automatic'],tests:[payment,browser]}),

  'perk:middleman':{
    trigger:'Pay once per Gym on a completed voluntary trade between two other Trainers',
    modes:['automatic'],phases:[],operations:cash,surfaces:['sheet'],
    links:{eligibility:'perk-runtime.js#has',cost:'cash-income.js#quote',resolution:'perk-runtime.js#middlemanAwards',
      lifecycle:'transaction-commands.js#execute',undo:'transaction-commands.js#reverse'},tests:[trade]
  },
  'perk:trade-school':{
    trigger:'Offer permanent Levels on an eligible Pokémon received in a voluntary trade',
    modes:['optional-trigger'],phases:[],operations:['grant-levels'],surfaces:['referee'],
    links:{eligibility:'perk-runtime.js#tradeSchoolOffers',targets:'perk-runtime.js#tradeSchoolPending',
      delivery:'perk-runtime.js#tradeSchoolEvent',resolution:'perk-runtime.js#chooseTradeSchool',
      lifecycle:'transaction-commands.js#execute',undo:'transaction-commands.js#reverse'},tests:[trade]
  },
  'perk:insurance-fraud':{
    trigger:'Pay once per Gym when a rival’s negative effect actually affects the owner',
    modes:['automatic'],phases:[],operations:cash,surfaces:['referee','sheet'],
    links:{targets:'insurance-fraud.js#affectedPlayers',usage:'insurance-fraud.js#settle',resolution:'insurance-fraud.js#award',
      lifecycle:'referee-resolution-command.js#apply',undo:'referee-resolution-undo.js#reverse'},
    tests:['scripts/test-insurance-fraud.js',opening,payment]
  },
  'perk:broke-boy-bonus':{
    trigger:'At Shop opening the uniquely lowest-balance owner chooses cash or ordinary Shop Credit',
    modes:['required-choice'],phases:['shopping'],operations:['credit-money','grant-shop-credit'],surfaces:['shop'],
    links:{eligibility:'perk-broke-boy-bonus.js#opening',usage:'perk-broke-boy-bonus.js#credit',
      resolution:'perk-broke-boy-bonus.js#choose',undo:'perk-broke-boy-bonus.js#reverse'},tests:[shop]
  },
  'perk:the-sell-mechanic':{
    trigger:'Select exact inventory copies to sell and spend one use when the Shop order settles',
    modes:['manual'],phases:['shopping'],operations:['sell-items','spend-perk-use'],surfaces:['shop'],
    links:{targets:'perk-sell-mechanic.js#products',cost:'perk-sell-mechanic.js#quote',
      resolution:'perk-sell-mechanic.js#commit',lifecycle:'shop-orders.js#settle',undo:'shop-orders.js#reverse'},tests:[shop]
  },
  'perk:bill':{
    trigger:'Waive the Ticket for one eligible Legacy Transfer per Gym',
    modes:['manual'],phases:['action'],operations:['waive-ticket-cost'],surfaces:['actions','routes'],
    links:{eligibility:'perk-runtime.js#billTransferAvailable',resolution:'legacy-services.js#apply',
      undo:'legacy-services.js#reverse'},tests:[legacy]
  },
  'perk:old-friends':{
    trigger:'Expand a one-Ticket Random Retrieval to up to five eligible Battle Box Pokémon',
    modes:['passive'],phases:['action'],operations:['expand-legacy-offer'],surfaces:['actions','routes'],
    links:{eligibility:'perk-runtime.js#legacyOfferLimit',resolution:'legacy-roster.js#randomOffer',
      lifecycle:'legacy-services.js#apply',undo:'legacy-services.js#reverse'},tests:[legacy]
  },
  'perk:extra-action':{
    trigger:'Increase the current Gym Action allowance by one within the shared cap',
    modes:['passive'],phases:['action'],operations:['grant-action'],surfaces:['actions'],
    links:{eligibility:'perk-runtime.js#has',resolution:'provisional-declaration-runtime.js#actionAllowance',
      undo:'perk-undo.js#reverse'},tests:[payment,'scripts/test-action-locations-browser.js']
  },
  'perk:tunnel-vision':{
    trigger:'When spending crosses three Actions at a location, record a bonus for that location within the cap',
    modes:['automatic'],phases:['action'],operations:['grant-action'],surfaces:['actions'],
    links:{eligibility:'provisional-declaration-runtime.js#actionAllowanceForLocation',
      resolution:'provisional-declaration-runtime.js#recordActionGrant',usage:'provisional-declaration-runtime.js#tunnelVision',
      undo:'undo-commands.js#execute'},tests:[payment,'scripts/test-action-cap.js']
  },
  'perk:reinforcements':{
    trigger:'Include Reserve Registration where allowed and retain it on the locked team',
    modes:['passive'],phases:['action','teamBuild','teamLock'],operations:['register-reserve'],surfaces:['actions','team-builder'],
    links:{eligibility:'perk-runtime.js#has',resolution:'team-rule-context.js#reserveRegistration',
      lifecycle:'server-team-rules.js#buildLockedTeam',undo:'perk-undo.js#reverse'},
    tests:['scripts/test-ranger-reserve-commands.js','scripts/test-action-locations-browser.js']
  },
  'perk:reserve-captain':{
    trigger:'Allow a second Reserve swap before a different Rival Battle in the same Gym',
    modes:['passive'],phases:['rivalBattles'],operations:['increase-swap-limit'],surfaces:['battle'],
    links:{eligibility:'team-rule-context.js#reserveRegistration',resolution:'perk-runtime.js#reserveSwapLimit',
      usage:'ranger-reserve-commands.js#execute',undo:'perk-undo.js#reverse'},tests:['scripts/test-ranger-reserve-commands.js']
  },
  'perk:lobbyist':{
    trigger:'Add two Ban Points to the placement allowance on opening Ban List and Pandaemonium ballots',
    modes:['passive'],phases:['gymStart'],operations:['grant-ban-points'],surfaces:['referee'],
    links:{eligibility:'perk-runtime.js#has',resolution:'event-ban-ballot.js#act',
      delivery:'event-ban-ballot.js#view',undo:'event-ban-ballot.js#restart'},tests:[opening,browser]
  }
});

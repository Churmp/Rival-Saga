'use strict';

// Pressure schedules the procedure. Phases below describe its resolution.
// Most opening procedures handle restart commands within act itself.
function opening(source,trigger,operations,links={},modes=['required-choice'],tests=[]) {
  const moduleName='event-'+source+'.js#';
  return {
    modes,phases:['gymStart'],surfaces:['events','agenda','referee'],trigger,operations,
    links:{
      lifecycle:'event-pressure-engine.js#evaluate',resolution:moduleName+'act',
      delivery:moduleName+'view',undo:moduleName+'act',...links
    },
    tests:['scripts/test-gym-opening.js','scripts/test-event-pressure.js',...tests]
  };
}

const ballot={undo:'event-ban-ballot.js#restart'};
const automated=['automatic','required-choice'];
const identity={protection:'effect-protection-runtime.js#protectReward'};
const roster={
  eligibility:'event-roster.js#eligibility',targets:'completed-battle-targets.js#eligibleRecords',
  protection:'victory-road-roster-roulette.js#prepare'
};

module.exports={
  'event:ban-list':opening('ban-ballot','Seal Ban Point ballots and apply the normal permanent cutoff',
    ['collect-ballots','ban-species'],ballot),
  'event:pandaemonium':opening('ban-ballot','Ban up to eleven voted species, then collect each Trainer’s direct Unbans',
    ['collect-ballots','ban-species','unban-species'],ballot),
  'event:clear-smog':opening('clear-smog','Reveal secret rival picks and skips together before owner protection',
    ['remove-buffs'],{targets:'victory-road-smog.js#candidates',protection:'victory-road-smog.js#resolveTargets',
      undo:'event-clear-smog.js#correct'},['required-choice'],['scripts/test-opening-event-presence.js']),
  'event:great-reset':{
    modes:automated,phases:['gymStart'],surfaces:['events','agenda','referee'],
    trigger:'Apply the saved league-wide reset category after any owner protection decisions',
    operations:['reset-development','cleanse-harm'],
    links:{lifecycle:'event-pressure-engine.js#evaluate',resolution:'event-great-reset.js#settle',
      protection:'event-great-reset.js#act',undo:'event-great-reset.js#restart'},
    tests:['scripts/test-gym-opening.js','scripts/test-event-pressure.js']
  },
  'event:city-development':opening('city-development','Collect public votes on eligible city bonuses and retain the tiebreak draw',
    ['collect-votes','grant-city-bonus'],{targets:'event-city-development.js#eligible'}),
  'event:rival-contest':opening('rival-contest','Run five rounds of private entries and votes, then award prizes by dense rank',
    ['collect-votes','credit-money','acquire-pokemon','train-pokemon'],
    {targets:'event-rival-contest.js#eligibleEntries',usage:'event-rival-contest.js#standings'},
    ['required-choice'],['scripts/test-event-rival-contest.js']),
  'event:draft-night':opening('acquisition-market','Draft free Pokémon in reverse placement order from a saved pool',
    ['draft-pokemon','acquire-pokemon'],{usage:'event-acquisition-market.js#order'}),
  'event:promotion':opening('identity','Reserve distinct eligible Classes by owner choice and resolve acquisitions',
    ['choose-class','change-class'],{targets:'victory-road-promotion.js#candidates'}),
  'event:class-shuffle':opening('identity','Protect eligible owners before simultaneous replacement and fresh Class acquisition',
    ['change-class'],identity,automated,['scripts/test-opening-event-presence.js']),
  'event:perk-shuffle':opening('identity','Replace unprotected active non-consumable Perks at their original tiers',
    ['replace-perks'],identity,automated),
  'event:final-cut':opening('roster','Draw at-risk Battle Party members, resolve protection and picks, then release unclaimed Pokémon',
    ['draft-pokemon','transfer-pokemon','release-pokemon'],roster,automated),
  'event:roster-roulette':opening('roster','Redistribute eligible Battle Party members while preserving protected records and quotas',
    ['redistribute-pokemon'],roster,automated),
  'event:the-purge':{
    modes:['automatic'],phases:['gymPayout'],surfaces:[],trigger:'Event-owned unavoidable release after payout',
    operations:['release-pokemon'],
    links:{lifecycle:'referee-purge.js#scheduledEvent',resolution:'referee-purge.js#settle',undo:'purge-event-restart.js#apply'},
    tests:['scripts/test-referee-purge.js','scripts/test-gym-payment.js']
  },
  'event:pokemon-auction':{
    modes:['required-choice'],phases:['gymPayout'],surfaces:['events','agenda','referee'],
    trigger:'After payment, bid or pass on saved lots and debit winning Trainers',
    operations:['collect-bids','spend-money','acquire-pokemon'],
    links:{lifecycle:'event-auction-commands.js#current',resolution:'event-auction-commands.js#execute',
      cost:'event-acquisition-market.js#act',delivery:'event-auction-commands.js#project',undo:'event-auction-commands.js#execute'},
    tests:['scripts/test-gym-payment.js','scripts/test-event-pressure.js']
  },
  'event:victory-road-choice':{
    modes:['required-choice'],phases:['victoryRoad'],surfaces:['victory-road'],
    trigger:'Choose an eligible Gate for an earned base reward before its roll starts',
    operations:['choose-gate'],
    links:{lifecycle:'event-victory-road-choice.js#current',eligibility:'event-victory-road-choice.js#currentView',
      resolution:'event-victory-road-choice.js#execute',delivery:'event-victory-road-choice.js#project',
      undo:'event-victory-road-choice.js#execute'},
    tests:['scripts/test-gym-payment.js']
  }
};

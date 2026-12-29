'use strict';

const tests=['scripts/test-class-ruin-research.js','scripts/test-class-d-guidance.js','scripts/test-class-d-browser.js'];
function acquisition(trigger){
  return {
    modes:['required-choice'],phases:[],trigger,operations:['grant-tm'],surfaces:['sheet','agenda','referee'],
    links:{targets:'class-acquisition-tm.js#options',delivery:'class-track-d-guidance.js#tmChoice',
      usage:'class-track-d-guidance.js#tmUsage',resolution:'class-change.js#choose',undo:'rebrand-acquisition.js#reverse'},
    tests:['scripts/test-referee-rebrand-acquisition.js','scripts/test-class-d-guidance.js','scripts/test-class-d-browser.js']
  };
}
// Common parent decisions. A grant does not activate the awarded Token. Only
// the later declaration can expose its targets to Token defenses.
const response='referee-response-command.js#apply';
const counter='referee-response-resolution.js#apply';
const reverseRoot='referee-resolution-undo.js#reverse';
const payment='gym-payment-commands.js#execute';
function paidResponse(source,trigger) {
  return {
    modes:['response'],phases:[],trigger,operations:['spend-money','respond'],surfaces:['referee','sheet'],
    links:{eligibility:source+'.js#quote',cost:'class-smoke-bomb.js#charge',delivery:source+'.js#options',
      response,protection:counter,resolution:counter,undo:reverseRoot},
    tests:['scripts/test-'+source+'.js','scripts/test-class-dirty-trick.js','scripts/test-class-d-browser.js']
  };
}
function finalParty(trigger,evidence,wheel=false) {
  return {
    modes:['automatic'],phases:['teamPreview'],trigger,operations:wheel?['roll-curse','grant-token']:['credit-money'],
    surfaces:wheel?['battle','referee','sheet']:['battle','sheet'],
    links:{eligibility:'class-final-party-rewards.js#boundary',resolution:'class-final-party-rewards.js#settle',
      ...(wheel?{delivery:'class-double-grave-wheel.js#view',lifecycle:'class-double-grave-wheel.js#claim'}:{}),
      undo:'class-final-party-rewards.js#reverse'},
    tests:['scripts/test-class-final-party-rewards.js',...(evidence?[evidence]:[]),'scripts/test-class-d-browser.js']
  };
}
function openingGrant(trigger,operation,evidence) {
  // Both awards use the same Gym Start command. Pending Dirty Trick windows
  // resume via resolve. The coordinator also handles undoTrigger for those.
  return {
    modes:['automatic'],phases:['gymStart'],trigger,operations:[operation],surfaces:['referee','sheet'],
    links:{eligibility:'class-liberation-tactics.js#settle',response:'class-dirty-trick.js#offer',
      protection:'class-dirty-trick.js#resolve',resolution:'class-liberation-tactics.js#settle',
      lifecycle:'class-liberation-tactics.js#resolve',undo:'undo-commands.js#execute'},
    tests:[evidence,'scripts/test-class-dirty-trick.js','scripts/test-class-d-browser.js']
  };
}
function screech(improved) {
  // The roll owner supplies the timing. Class wheels and other saved results
  // enter through different adapters and converge on the same Referee root.
  return {
    modes:['optional-trigger','replacement'],phases:[],
    trigger:improved?'Spend both allowances to shortlist two results under the original roll’s selection rules'
      :'Spend a Gym use to intervene on an eligible saved roll and choose its replacement',
    operations:improved?['reroll','shortlist-results']:['reroll'],surfaces:['sheet','referee'],
    links:{eligibility:'class-screech.js#verify',usage:'class-screech.js#allowance',
      targets:'class-screech-route.js#view',cost:'class-screech.js#act',response,protection:counter,
      resolution:'class-screech.js#resolve',lifecycle:'class-screech-route.js#resolve',undo:reverseRoot},
    tests:['scripts/test-class-screech.js','scripts/test-screech-team.js','scripts/test-screech-momentum.js',
      'scripts/test-double-grave-wheel.js','scripts/test-class-d-browser.js']
  };
}

module.exports={
  'class:plasma-grunt.liberation-tactics':openingGrant('Receive Wicked Blow at Gym opening unless the grant is negated',
    'grant-token','scripts/test-class-plasma-rewards.js'),
  'class:ruin-maniac.artifact-find':openingGrant('Receive a random ordinary Item at Gym opening unless the grant is negated',
    'grant-item','scripts/test-class-ruin-artifacts.js'),
  'class:plasma-grunt.dirty-trick':{
    modes:['response'],phases:[],trigger:'Call the coin on another Trainer’s eligible activation while retaining all committed costs',
    operations:['spend-charge','negate-activation'],surfaces:['referee','sheet'],
    links:{eligibility:'class-dirty-trick.js#offer',targets:'class-dirty-trick.js#offer',
      cost:'class-dirty-trick.js#declare',response,protection:counter,
      resolution:'class-dirty-trick.js#resolve',lifecycle:'class-dirty-trick.js#verified',undo:reverseRoot},
    tests:['scripts/test-class-dirty-trick.js','scripts/test-class-d-interactions.js','scripts/test-class-d-browser.js']
  },
  // A global closure changes access, so no individual protection is spent.
  'class:plasma-grunt.pokemon-center-shutdown':{
    modes:['passive'],phases:['action'],trigger:'Close the Pokémon Center to all Trainers while any eligible source remains active',
    operations:['close-location'],surfaces:['actions','sheet'],
    links:{eligibility:'class-ability-source.js#forAbility',resolution:'modifier-action-rules.js#closureReason'},
    tests:['scripts/test-class-center-shutdown.js','scripts/test-class-d-browser.js']
  },
  'class:ruin-maniac.excavation':{
    modes:['replacement'],phases:['action'],trigger:'Use a qualifying Route encounter for three Shards instead of a Pokémon',
    operations:['replace-encounter','grant-item'],surfaces:['routes','actions','sheet'],
    links:{eligibility:'class-ruin-shards.js#offered',cost:'route-action-commands.js#execute',
      resolution:'class-ruin-shards.js#excavate',undo:'route-start-undo.js#reverse'},
    tests:['scripts/test-class-ruin-shards.js','scripts/test-class-d-browser.js']
  },
  'class:ruin-maniac.smashed':{
    modes:['passive'],phases:['teamBuild','teamLock'],trigger:'Allow Head Smash and the qualifying Abilities for eligible lower-tier Rock forms',
    operations:['move-permission','ability-permission'],surfaces:['team-builder','sheet'],
    links:{eligibility:'class-ability-source.js#forAbility',resolution:'team-access-context.js#create',
      lifecycle:'server-team-rules.js#validateTeam'},
    tests:['scripts/test-class-ruin-artifacts.js','scripts/test-class-d-browser.js']
  },
  'class:sage.indulgence':{
    modes:['automatic'],phases:['sabotage'],trigger:'Credit the first qualifying negative use by each other Trainer after resolving Sage exclusions',
    operations:['credit-money'],surfaces:['referee','sheet'],
    links:{eligibility:'class-ability-source.js#forAbility',targets:'class-sage.js#token',
      resolution:'class-sage.js#settle',undo:'class-sage.js#reverse'},
    tests:['scripts/test-class-sage.js','scripts/test-class-actor-sage.js','scripts/test-class-martyrdom-props.js']
  },
  'class:sage.sanctuary':{
    modes:['passive'],phases:['sabotage'],trigger:'Require payment for choosing Sage targets and settle automatic additions with the original effect',
    operations:['restrict-target','transfer-money'],surfaces:['referee','sheet'],
    links:{targets:'class-sage.js#token',eligibility:'class-sage.js#quote',cost:'class-sage.js#commit',
      resolution:'class-sage.js#settle',undo:'class-sage.js#reverse'},
    tests:['scripts/test-class-sage.js','scripts/test-class-actor-sage.js','scripts/test-class-martyrdom-hex.js']
  },
  'class:sage.intercession':{
    modes:['required-choice'],phases:['sabotage'],trigger:'Choose a Blessing before responses to the first qualifying non-Purge Curse',
    operations:['grant-blessing'],surfaces:['referee','sheet'],
    links:{eligibility:'class-sage-sabotage.js#declare',targets:'class-sage-blessing.js#options',
      delivery:'class-sage-sabotage.js#view',resolution:'class-sage-sabotage.js#execute',
      lifecycle:'class-sage-sabotage.js#returnUse',undo:'class-sage-sabotage.js#reverse'},
    tests:['scripts/test-class-sage-sabotage.js','scripts/test-class-sage.js','scripts/test-class-d-browser.js']
  },
  // Mandatory absorption deliberately bypasses shields. Only the initial
  // decision is optional. Reversal belongs to the whole Martyrdom transaction.
  'class:sage.martyrdom':{
    modes:['optional-trigger'],phases:['sabotage'],trigger:'At the end of Sabotage, a primary Sage may cleanse others and absorb eligible effects',
    operations:['cleanse','absorb-effects','transfer-money','lose-class'],surfaces:['referee','sheet'],
    links:{eligibility:'class-martyrdom.js#candidates',targets:'class-martyrdom.js#allocate',
      delivery:'class-martyrdom-transaction.js#view',cost:'class-martyrdom.js#payment',
      resolution:'class-martyrdom-transaction.js#execute',lifecycle:'class-martyrdom-loss.js#lose',
      undo:'class-martyrdom-transaction.js#reverse'},
    tests:['scripts/test-class-martyrdom.js','scripts/test-class-martyrdom-hex.js',
      'scripts/test-class-martyrdom-props.js','scripts/test-class-d-browser.js']
  },
  'class:sage.blessing':{
    modes:['required-choice'],phases:['gymPayout'],trigger:'Before payment choose a brought, unharmed Pokémon below its Blessing cap',
    operations:['grant-blessing'],surfaces:['sheet','battle','referee'],
    links:{eligibility:'class-sage-blessing.js#eligible',targets:'class-sage-blessing.js#options',
      delivery:'class-sage-blessing.js#view',resolution:'class-sage-blessing.js#execute',
      lifecycle:'class-sage-blessing.js#settle',undo:'class-sage-blessing.js#reverse'},
    tests:['scripts/test-class-sage-blessing.js','scripts/test-token-browser.js']
  },
  'class:sage.divine-favor':{
    modes:['automatic','required-choice'],phases:['gymPayout','sabotage'],
    trigger:'Apply Blessing development and the eligible second or third reward through Blessing or Intercession',
    operations:['grant-level','grant-move-access','grant-ability'],surfaces:['referee','sheet','battle'],
    links:{eligibility:'class-sage-blessing.js#options',targets:'class-sage-blessing.js#valid',
      resolution:'class-sage-blessing.js#grant',lifecycle:'class-sage-blessing.js#apply',
      undo:'class-sage-blessing.js#reverseDevelopment'},
    tests:['scripts/test-class-sage-blessing.js','scripts/test-class-sage-sabotage.js']
  },
  'class:actor.casting-call':{
    modes:['required-choice'],phases:['gymStart'],trigger:'Choose the opening Role and decide whether to retain the previous Passive',
    operations:['select-role','retain-passive'],surfaces:['sheet','referee'],
    links:{eligibility:'class-actor-roles.js#pending',targets:'class-actor-roles.js#replace',
      cost:'class-actor-spotlight.js#change',resolution:'class-actor-roles.js#execute',undo:'class-actor-roles.js#reverse'},
    tests:['scripts/test-class-actor.js','scripts/test-class-actor-acceptance.js','scripts/test-class-d-browser.js']
  },
  // The copied ability supplies its own targets, costs, responses and defenses.
  // The native decision carries the Role patch and restores it on reversal.
  'class:actor.role':{
    modes:['passive','manual','optional-trigger'],phases:[],trigger:'Apply the selected ability at its native timing and spend Active Roles on commitment',
    operations:['copy-ability','spend-role'],surfaces:['sheet','referee','actions','battle','team-builder'],
    links:{eligibility:'class-ability-source.js#forAbility',usage:'class-actor-roles.js#commit',
      resolution:'class-actor-roles.js#execute',lifecycle:'class-ability-source.js#retained',undo:'class-actor-roles.js#reverse'},
    tests:['scripts/test-class-actor.js','scripts/test-class-actor-acceptance.js','scripts/test-class-actor-readiness.js',
      'scripts/test-class-actor-sage.js','scripts/test-class-d-browser.js']
  },
  // Derived permissions have no independent inventory grant or undo decision.
  'class:aroma-lady.berry-access':{
    modes:['passive'],phases:['teamBuild','teamLock'],trigger:'Allow eligible Berries without consuming inventory while the Class is active',
    operations:['held-item-permission'],surfaces:['team-builder','sheet'],
    links:{eligibility:'class-ability-source.js#forAbility',resolution:'team-permission-rules.js#create',
      lifecycle:'server-team-rules.js#validateTeam'},
    tests:['scripts/test-class-berry-access.js','scripts/test-class-d-browser.js']
  },
  'class:aroma-lady.berry-market':{
    modes:['automatic'],phases:['teamLock','gymPayout'],trigger:'Count each Berry on opposing locked teams for payment at Gym payout',
    operations:['credit-money'],surfaces:['battle','sheet'],
    links:{targets:'class-berry-market.js#partyBerries',resolution:'class-berry-market.js#payout',lifecycle:payment,undo:payment},
    tests:['scripts/test-class-d-payout.js','scripts/test-class-aroma-rewards.js']
  },
  'class:guitarist.screech':screech(false),
  'class:guitarist.improved-screech':screech(true),
  'class:guitarist.win-recharge':{
    modes:['automatic'],phases:['gymPayout'],trigger:'Restore one spent Gym Screech use on a win while preserving Series spending',
    operations:['restore-charge'],surfaces:['battle','sheet'],
    links:{eligibility:'class-ability-source.js#forNative',usage:'class-screech.js#allowance',resolution:payment,undo:payment},
    tests:['scripts/test-class-d-payout.js','scripts/test-class-screech.js','scripts/test-class-d-browser.js']
  },
  'class:hex-maniac.double-grave':finalParty('Roll the Curse Wheel for each pair of qualifying Ghost or Bug final Party members',
    'scripts/test-double-grave-wheel.js',true),
  'class:hex-maniac.hexproof-breaker':{
    modes:['automatic'],phases:[],trigger:'Mark exact escaped Curse targets and check for a remaining affected Party member before refunding',
    operations:['mark-pokemon','refund-token'],surfaces:['sheet','referee','battle'],
    links:{eligibility:'class-hexproof-breaker.js#escaped',targets:'class-hexproof-breaker.js#immunityTargets',
      protection:'class-hexproof-breaker.js#root',resolution:'class-hexproof-breaker.js#settle',
      lifecycle:'class-hexproof-breaker.js#settlePending',undo:'class-hexproof-breaker.js#reverse'},
    tests:['scripts/test-class-emergency-escape.js','scripts/test-class-final-party-rewards.js','scripts/test-class-d-browser.js']
  },
  'class:hex-maniac.cursed-mark':{
    modes:['automatic'],phases:[],trigger:'Extend a successful eligible Curse to still-legal marked recipients after their defenses',
    operations:['apply-curse'],surfaces:['sheet','referee'],
    links:{eligibility:'class-hexproof-breaker.js#activeMarks',targets:'class-cursed-mark.js#targets',
      protection:'referee-resolution-command.js#apply',resolution:'class-cursed-mark.js#apply',undo:reverseRoot},
    tests:['scripts/test-class-cursed-mark.js','scripts/test-class-sage.js','scripts/test-class-d-interactions.js']
  },
  'class:mystic.emergency-escape':paidResponse('class-emergency-escape',
    'Buy and immediately use an eligible Immunity or Teleport at response priority'),
  'class:ninja.smoke-bomb':paidResponse('class-smoke-bomb',
    'Buy and immediately use Smokescreen for an eligible redirect at response priority'),
  'class:mystic.psychic-payday':finalParty('Earn cash for each Psychic type in the final Party'),
  'class:plasma-grunt.corrupt-payroll':finalParty('Earn cash once per Dark or Poison final Party member','scripts/test-class-plasma-rewards.js'),
  'class:mystic.foresight-preview':{
    modes:['manual','required-choice'],phases:['teamPreview'],trigger:'Use Foresight after Preview choices and collect privately protected set selections',
    operations:['consume-token','reveal-set'],surfaces:['sheet','referee','battle'],
    links:{eligibility:'class-mystic-foresight.js#windowOpen',targets:'class-mystic-foresight.js#options',
      response,protection:'universal-defense.js#resolve',resolution:'class-mystic-foresight.js#resolve',
      lifecycle:'class-mystic-foresight.js#execute',delivery:'class-mystic-foresight.js#reports',undo:reverseRoot},
    tests:['scripts/test-class-mystic-foresight.js','scripts/test-class-d-browser.js']
  },
  'class:mystic.shrine':{
    modes:['manual','automatic'],phases:['action','gymPayout'],trigger:'Spend a Shrine use to unlock Dragon’s Den for this Gym and gain a use on a Gym win',
    operations:['unlock-action','restore-charge'],surfaces:['actions','sheet'],
    links:{eligibility:'class-ability-source.js#forNative',cost:'class-mystic-shrine.js#execute',
      resolution:'class-mystic-shrine.js#execute',lifecycle:'class-mystic-shrine.js#won',undo:'class-mystic-shrine.js#reverse'},
    tests:['scripts/test-class-mystic-shrine.js','scripts/test-class-d-browser.js']
  },
  'class:actor.costume-change':{
    modes:['manual'],phases:['teamPreview','rivalBattles','gymPayout'],
    trigger:'Give one prepared teammate Illusion for the next unstarted Rival Battle and pay $1,000 per use at settlement',
    operations:['revise-set','spend-money'],surfaces:['battle','sheet','agenda','referee'],
    links:{eligibility:'class-costume-change.js#nextBattle',targets:'class-costume-change.js#options',
      delivery:'class-track-d-guidance.js#costumeStatus',usage:'class-costume-change.js#fee',
      resolution:'class-costume-change.js#execute',lifecycle:'gym-payment-commands.js#execute',undo:'class-costume-change.js#reverse'},
    tests:['scripts/test-class-actor-costume.js','scripts/test-class-d-payout.js','scripts/test-protagonist-performances.js',
      'scripts/test-class-d-browser.js','scripts/test-class-c-browser.js']
  },
  'class:mystic.psychic-tm':acquisition('Choose a permanent Psychic TM upon obtaining Mystic'),
  'class:ninja.toxic':{
    modes:['automatic'],phases:[],trigger:'Receive a permanent Toxic TM upon obtaining Ninja',
    operations:['grant-tm'],surfaces:['sheet'],
    links:{delivery:'class-track-d-guidance.js#tmChoice',usage:'class-track-d-guidance.js#tmUsage',
      resolution:'class-acquisition-fixed-grants.js#apply',undo:'rebrand-acquisition.js#reverse'},
    tests:['scripts/test-class-acquisition-fixed-grants.js','scripts/test-class-d-guidance.js','scripts/test-class-d-browser.js']
  },
  'class:ruin-maniac.rock-collection':acquisition('Choose a permanent Rock TM upon obtaining Ruin Maniac'),
  'class:guitarist.sound-tm':acquisition('Choose a permanent Sound, Normal or Electric TM upon obtaining Guitarist'),
  'class:ruin-maniac.field-research':{
    modes:['automatic'],phases:['gymPayout'],trigger:'Each brought Rock or Water type earns one independently drawn Shard at Gym payment',
    operations:['grant-item'],surfaces:['battle','sheet'],
    links:{eligibility:'class-ruin-research.js#review',usage:'class-track-d-guidance.js#publicRows',
      resolution:'class-ruin-research.js#settle',undo:'gym-payment-commands.js#execute'},tests
  },
  'class:ruin-maniac.ancient-power':{
    modes:['required-choice'],phases:['gymPayout'],trigger:'Choose a Level recipient at two qualifiers and a TM Move recipient at three before payment',
    operations:['grant-level','grant-move-access'],surfaces:['battle','sheet','agenda','referee'],
    links:{eligibility:'class-ruin-research.js#review',usage:'class-track-d-guidance.js#publicRows',
      targets:'class-ruin-research.js#view',resolution:'class-ruin-research.js#execute',
      lifecycle:'class-ruin-research.js#settle',undo:'class-ruin-research.js#reverseDevelopment'},tests
  }
};

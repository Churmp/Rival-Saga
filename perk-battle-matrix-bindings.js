'use strict';

// Inspect existing commands only. A binding never enables a catalog entry.
const payment='scripts/test-gym-payment.js';
const browser='scripts/test-action-locations-browser.js';
const reports='scripts/test-battle-report-commands.js';
const levels='scripts/test-pokemon-levels.js';
const ordinary=['action','teamBuild','shopping'];

function draft(trigger,operations,lifecycle,tests=[payment,browser]) {
  return {
    trigger,operations,modes:['manual'],phases:['teamBuild','teamLock'],surfaces:['team-builder'],
    links:{eligibility:'perk-battle-choices.js#options',targets:'perk-battle-choices.js#validate',
      usage:'perk-battle-choices.js#choice',cost:'payday-costs.js#apply',resolution:'perk-commands.js#execute',lifecycle,
      delivery:'private-draft-snapshots.js#project',undo:'perk-battle-choices.js#remove'},
    tests
  };
}

function development(trigger,operation,consumable) {
  return {
    trigger,operations:consumable?[operation,'spend-perk-use']:[operation],
    modes:['manual'],phases:ordinary,surfaces:['actions','team-builder','shop','referee'],
    links:{eligibility:'perk-development-rules.js#available',targets:'perk-development.js#recipient',
      usage:'perk-development.js#open',cost:'payday-costs.js#commit',response:'referee-response-command.js#apply',
      resolution:'perk-development.js#resolve',lifecycle:'perk-development.js#undoDeclaration',
      undo:'referee-resolution-undo.js#reverse'},
    tests:['scripts/test-perk-development.js','scripts/test-token-browser.js']
  };
}

const slotRules='team-form-rules.js#partySlotRules';
const permissions='team-permission-rules.js#create';
const substitute='token-control-effects.js#interceptEffectWithSubstitute';
const response={
  cost:'payday-costs.js#commit',protection:substitute,response:'referee-response-command.js#apply',
  undo:'referee-resolution-undo.js#reverse'
};

module.exports=require('./perk-browser-evidence').withBrowserTests({
  'perk:heist':{
    trigger:'After payout, steal up to $500 in available cash from each rival in player order',
    modes:['automatic'],phases:['gymPayout'],surfaces:['battle','referee'],operations:['lose-money','credit-money'],
    links:{eligibility:'perk-heist.js#groups',targets:'perk-heist.js#groups',resolution:'perk-heist.js#advance',
      protection:'perk-heist.js#resume',lifecycle:'class-street-performance.js#settle',undo:'gym-payment-undo.js#reverse'},
    tests:['scripts/test-perk-heist.js','scripts/test-token-browser.js']
  },
  'perk:grudge-match':{
    trigger:'Publicly designate a scheduled rival during Team Building and settle their result at payout',
    modes:['manual','automatic'],phases:['teamBuild','gymPayout'],surfaces:['team-builder','battle','referee'],
    operations:['credit-money','lose-money'],
    links:{eligibility:'perk-battle-choices.js#options',targets:'perk-battle-choices.js#validate',cost:'payday-costs.js#apply',
      usage:'perk-battle-choices.js#choice',delivery:'private-draft-snapshots.js#project',resolution:'perk-runtime.js#grudgeResult',
      protection:'class-street-performance.js#resume',lifecycle:'class-street-performance.js#settle',undo:'gym-payment-undo.js#reverse'},
    tests:[payment,'scripts/test-perk-rival-matchups.js','scripts/test-class-b-browser.js']
  },
  'perk:final-gambit':{
    trigger:'Sit out one occupied slot per side for the next scheduled matchup only',
    modes:['manual'],phases:['teamPreview','rivalBattles'],surfaces:['battle','referee'],operations:['exclude-pokemon'],
    links:{eligibility:'perk-final-gambit.js#task',targets:'perk-final-gambit.js#task',usage:'perk-final-gambit.js#execute',
      delivery:'perk-final-gambit.js#project',cost:'payday-costs.js#commit',resolution:'perk-final-gambit.js#finish',
      protection:'perk-badge-bandit.js#resume',lifecycle:'battle-preparation-commands.js#reveal',undo:'perk-badge-bandit.js#reverse'},
    tests:['scripts/test-perk-rival-matchups.js','scripts/test-class-b-browser.js']
  },
  'perk:fresh-blood':{
    trigger:'Publicly commit one first-time Party registration and one temporary Move Injection Move',
    modes:['manual'],phases:['teamBuild','teamLock'],operations:['grant-move-access','announce-move'],surfaces:['team-builder'],
    links:{eligibility:'perk-battle-choices.js#broughtBefore',targets:'perk-battle-choices.js#validate',usage:'perk-battle-choices.js#choice',
      resolution:'perk-commands.js#execute',delivery:'private-draft-snapshots.js#project',lifecycle:'team-build-validation.js#validate',
      undo:'perk-battle-choices.js#remove'},
    tests:['scripts/test-perk-party-history.js',browser]
  },
  'perk:stabmons':{
    trigger:'Allow matching-type Moves in the first two slots for the next Battle',
    modes:['manual'],phases:['action','shopping'],operations:['spend-perk-use','grant-move-access'],surfaces:['actions','shop','team-builder'],
    links:{eligibility:'perk-runtime.js#moveFormatUses',usage:'perk-runtime.js#spendConsumable',resolution:'perk-move-formats.js#open',
      lifecycle:'team-access-context.js#create',undo:'perk-move-formats.js#reverse'},
    tests:['scripts/test-perk-move-formats.js',browser]
  },
  'perk:bluntmons':{
    trigger:'Prohibit matching-type Moves in each opposing Trainer’s first two slots for the next Battle',
    modes:['manual'],phases:['action','shopping'],operations:['spend-perk-use','restrict-move-access'],surfaces:['actions','shop','referee','team-builder'],
    links:{...response,eligibility:'perk-runtime.js#moveFormatUses',usage:'perk-move-formats.js#open',targets:'perk-move-formats.js#targets',
      protection:'effect-protection-runtime.js#protectReward',resolution:'victory-road-bluntmons.js#apply',lifecycle:'team-access-context.js#create'},
    tests:['scripts/test-perk-move-formats.js',browser]
  },
  'perk:competitive-battler':{
    trigger:'Equip ordinary held Items across Party slots without inventory copies',
    modes:['passive'],phases:['teamBuild','teamLock'],operations:['grant-held-item-access'],surfaces:['team-builder'],
    links:{eligibility:'perk-runtime.js#has',resolution:permissions,lifecycle:'team-build-validation.js#heldItemAccess',
      delivery:'server-team-rules.js#buildLockedTeam'},
    tests:['scripts/test-perk-team-permissions.js',browser]
  },
  'perk:gimmick-guy':draft('Spend one use for a Gym permission on one eligible drafted Pokémon',
    ['spend-perk-use','grant-tera-access','grant-mega-access','grant-z-move-access'],permissions,
    ['scripts/test-perk-team-permissions.js',browser]),
  'perk:move-maniac':{
    trigger:'Grant compatible moves to each owned Pokémon during team preparation and validation',
    modes:['passive'],phases:['teamBuild','teamLock'],operations:['grant-move-access'],surfaces:['team-builder'],
    links:{eligibility:'team-access-context.js#create',resolution:'team-access-rules.js#create',
      lifecycle:'server-team-rules.js#buildLockedTeam',delivery:'private-draft-snapshots.js#project'},
    tests:['scripts/test-perk-move-maniac.js']
  },
  'perk:ace-slot':{
    trigger:'Reduce the Badge requirement of the first submitted slot by one',
    modes:['passive'],phases:['teamBuild','teamLock'],operations:['reduce-badge-requirement'],surfaces:['team-builder'],
    links:{eligibility:'perk-runtime.js#has',resolution:slotRules,usage:'team-form-rules.js#requiredSlotBadges'},
    tests:[levels,'scripts/test-format-teams.js',browser]
  },
  'perk:sixth-man':{
    trigger:'Give the sixth submitted slot two temporary Levels during Battle',
    modes:['passive'],phases:['rivalBattles'],operations:['temporary-levels'],surfaces:['team-builder','battle'],
    links:{eligibility:'perk-runtime.js#has',resolution:'team-rule-context.js#pokemonRules'},
    tests:[levels,'scripts/test-format-teams.js',browser]
  },
  'perk:wildcard':draft('Give a chosen slot two temporary Badges for legality this Gym',
    ['reduce-badge-requirement'],slotRules),
  'perk:limit-removal':draft('Waive the normal tier and Badge requirement of one slot this Gym',
    ['waive-tier-cap','waive-badge-cost'],slotRules),
  'perk:limit-testing':draft('Lock an over-cap owned form in Slot 1–6 and reserve that empty position in later Gyms',
    ['waive-tier-cap','waive-badge-cost','restrict-future-slot'],'limit-testing.js#commit',
    [payment,'scripts/test-format-teams.js',browser]),
  'perk:field-specialist':draft('Select weather or terrain to grant its Ability to one drafted Pokémon',
    ['grant-ability'],'team-rule-context.js#pokemonRules',['scripts/test-perk-showboat.js',browser]),
  'perk:tera-specialist':draft('Choose one eligible Tera type for one drafted Pokémon',['grant-tera-access'],permissions),
  'perk:mega-specialist':draft('Choose one eligible Mega Stone for one drafted Pokémon',['grant-mega-access'],permissions),
  'perk:z-move-specialist':draft('Choose one eligible Z-Crystal for one drafted Pokémon',['grant-z-move-access'],permissions),
  'perk:low-tier-menace':{
    trigger:'Choose a registered member and grant temporary Levels using the locked form’s tier gap',
    modes:['manual'],phases:['rivalBattles'],operations:['temporary-levels'],surfaces:['battle'],
    links:{eligibility:'perk-battle-choices.js#options',targets:'perk-battle-choices.js#validate',
      usage:'perk-runtime.js#lockedBattleSpecies',cost:'payday-costs.js#apply',resolution:'perk-battle-choices.js#record',
      undo:'perk-battle-choices.js#remove'},tests:[payment,browser]
  },

  'perk:pit-stop':{
    trigger:'Before the next Rival Battle, revise only the Moves on one submitted set once per Gym',
    modes:['manual'],phases:['teamPreview','rivalBattles'],operations:['revise-submitted-moves'],surfaces:['battle'],
    links:{eligibility:'perk-party-edits.js#pitBattle',targets:'perk-party-edits.js#pitOptions',usage:'perk-party-edits.js#used',
      resolution:'perk-party-edits.js#execute',delivery:'perk-party-edits.js#project',lifecycle:'pre-battle-party-swap.js#nextBattle'},
    tests:['scripts/test-perk-party-edits.js','scripts/test-class-b-browser.js']
  },
  'perk:instant-fusion':{
    trigger:'Fuse during Team Submission, disclose both identities at Preview and release the Host at Gym End',
    modes:['manual'],phases:['teamBuild','teamLock','teamPreview','endGym'],operations:['spend-perk-use','fusion','release-host'],surfaces:['battle'],
    links:{eligibility:'perk-party-edits.js#fusionPass',targets:'perk-party-edits.js#participants',usage:'perk-runtime.js#spendConsumable',
      resolution:'perk-party-edits.js#execute',delivery:'perk-party-edits.js#reveal',lifecycle:'referee-lifecycle.js#settle'},
    tests:['scripts/test-perk-party-edits.js','scripts/test-class-b-browser.js']
  },
  'perk:counter-team':{
    trigger:'Declare before Team Lock and submit privately after ordinary previews and Format selections',
    modes:['manual','required-choice'],phases:['teamBuild','teamPreview'],operations:['spend-perk-use','delay-party-lock'],surfaces:['battle','referee'],
    links:{eligibility:'perk-team-reveals.js#counterPass',usage:'perk-runtime.js#spendConsumable',cost:'payday-costs.js#apply',
      resolution:'perk-team-reveals.js#execute',delivery:'format-team-commands.js#view',lifecycle:'format-team-commands.js#settle'},
    tests:['scripts/test-perk-party-order.js','scripts/test-class-b-browser.js']
  },
  'perk:bench-boss':{
    trigger:'After Format swaps, confirm one Active Roster replacement or keep the submitted Party',
    modes:['required-choice'],phases:['teamPreview'],operations:['replace-party-member'],surfaces:['battle','referee'],
    links:{eligibility:'format-team-commands.js#mayEditFreeAgent',usage:'format-team-commands.js#begin',
      resolution:'format-team-commands.js#execute',delivery:'format-team-commands.js#view',lifecycle:'format-team-commands.js#settle'},
    tests:['scripts/test-perk-party-order.js','scripts/test-class-b-browser.js']
  },
  // Preview reports are disclosures. There is no inverse for seeing a set.
  'perk:threat-assessment':{
    trigger:'Reveal one visible opposing Pokémon’s submitted sets publicly or pass during Team Preview',
    modes:['manual'],phases:['teamPreview'],operations:['reveal-submitted-set'],surfaces:['battle'],
    links:{eligibility:'perk-team-reveals.js#targets',usage:'perk-team-reveals.js#used',cost:'payday-costs.js#apply',
      resolution:'perk-team-reveals.js#execute',delivery:'perk-team-reveals.js#project',lifecycle:'perk-team-reveals.js#previewPending'},
    tests:['scripts/test-perk-team-reveals.js','scripts/test-class-b-browser.js']
  },
  'perk:minor-inconvenience':{
    trigger:'Choose a rival to publicly commit one Pokémon and battle form before Team Lock',
    modes:['manual','required-choice'],phases:['teamBuild','teamLock'],operations:['reveal-party-member'],surfaces:['battle'],
    links:{eligibility:'perk-team-reveals.js#canAsk',usage:'perk-team-reveals.js#used',cost:'payday-costs.js#apply',
      resolution:'perk-team-reveals.js#execute',delivery:'perk-team-reveals.js#project',lifecycle:'perk-team-reveals.js#lockError'},
    tests:['scripts/test-perk-team-reveals.js','scripts/test-class-b-browser.js']
  },
  'perk:scout-network':{
    trigger:'Select up to two distinct revealed Pokémon per opponent for the Ranger Battle Report',
    modes:['passive'],phases:['teamPreview'],operations:['expand-report'],surfaces:['battle'],
    links:{eligibility:'private-gameplay-delivery.js#reportGrants',usage:'private-gameplay-delivery.js#reportLimit',
      resolution:'battle-report-commands.js#execute',delivery:'private-gameplay-delivery.js#project'},
    tests:[reports,browser]
  },
  'perk:weak-spot':{
    trigger:'Privately reveal held Items and submitted Abilities of above-cap opposing Pokémon at Preview',
    modes:['automatic'],phases:['teamPreview'],operations:['reveal-item','reveal-ability'],surfaces:['battle'],
    links:{eligibility:'perk-runtime.js#has',resolution:'team-preview-modifiers.js#captureWeakSpot',
      lifecycle:'server-team-rules.js#commitPreview',delivery:'team-preview-modifiers.js#project'},tests:[reports]
  },
  'perk:meta-maker':{
    trigger:'Select species from distinct rival Active Rosters at Gym Start for two-Gym restrictions',
    modes:['required-choice'],phases:['gymStart'],operations:['restrict-species'],surfaces:['referee'],
    links:{eligibility:'perk-species-restrict.js#pendingOwner',targets:'perk-species-restrict.js#metaMakerOptions',
      protection:substitute,resolution:'perk-species-restrict.js#confirmMetaMaker',
      lifecycle:'opening-flow-commands.js#execute',undo:'perk-species-restrict.js#reverse'},tests:[payment,browser]
  },
  'perk:power-limiter':{
    trigger:'Choose a fielded species above the Gym cap or pass before payment',
    modes:['required-choice'],phases:['gymPayout'],operations:['restrict-species'],surfaces:['battle'],
    links:{eligibility:'perk-species-restrict.js#candidates',targets:'perk-species-restrict.js#fielded',
      protection:substitute,cost:'payday-costs.js#apply',resolution:'perk-species-restrict.js#apply',usage:'perk-battle-choices.js#record',
      undo:'perk-battle-choices.js#remove'},tests:[payment,browser]
  },
  'perk:a-bigger-blacker-market-unban':{
    trigger:'Spend the redesigned Market use during Team Building and retain one Unban at Gym End',
    modes:['manual','required-choice'],phases:['teamBuild','endGym'],operations:['unban-species','spend-perk-use'],
    surfaces:['team-builder','referee'],
    links:{targets:'perk-market-unban.js#options',usage:'perk-market-unban.js#execute',
      resolution:'perk-market-unban.js#apply',lifecycle:'perk-market-unban.js#settle',undo:'perk-market-unban.js#reverse'},
    tests:['scripts/test-perk-market-unban.js',browser]
  },

  'perk:cool-move':development('Spend a consumable use to grant one permanent legal Move Injection','grant-move',true),
  'perk:cool-ability':development('Spend a consumable use to grant one permanent legal Ability Injection','grant-ability',true),
  'perk:coaching':development('Grant a permanent legal move up to twice per Gym across ordinary control windows','grant-move',false),
  'perk:the-great-reset':{
    trigger:'Spend Smog Stockpile on one eligible Pokémon through the Clear Smog window',
    modes:['manual'],phases:ordinary,operations:['remove-development','spend-perk-use'],surfaces:['referee'],
    links:{...response,eligibility:'perk-runtime.js#smogStockpiles',targets:'victory-road-smog.js#candidates',
      usage:'perk-smog-stockpile.js#open',resolution:'token-control-effects.js#resolveClearSmog',
      lifecycle:'perk-smog-stockpile.js#undoDeclaration'},tests:['scripts/test-perk-smog-stockpile.js',browser]
  },
  'perk:spotlight-battle':{
    trigger:'First accepted Team Building challenge reserves the scheduled battle. Its winner steals from the loser after payout.',
    modes:['optional-trigger'],phases:['teamBuild','gymPayout'],operations:['transfer-pokemon'],surfaces:['battle','referee'],
    links:{...response,eligibility:'perk-battle-finish.js#invites',targets:'perk-battle-finish.js#spotlight',
      usage:'perk-battle-finish.js#execute',resolution:'token-control-effects.js#resolveStealPokemon',
      delivery:'perk-battle-finish.js#view',lifecycle:'perk-battle-finish.js#reverse'},
    tests:['scripts/test-perk-battle-finish.js','scripts/test-class-b-browser.js',payment]
  },
  'perk:anti-carry':{
    trigger:'Before Gym payment optionally clear removable buffs from one opposing KO leader',
    modes:['optional-trigger'],phases:['gymPayout'],operations:['remove-development'],surfaces:['battle','referee'],
    links:{...response,eligibility:'perk-battle-finish.js#anti',targets:'perk-battle-finish.js#leaders',
      usage:'perk-battle-finish.js#execute',resolution:'token-control-effects.js#resolveClearSmog',
      delivery:'perk-battle-finish.js#view',lifecycle:'perk-battle-finish.js#reverse'},
    tests:['scripts/test-perk-battle-finish.js','scripts/test-class-b-browser.js',payment]
  },
  'perk:team-rocket':{
    trigger:'After finalized payout the Gym winner may declare Steal against one eligible rival Active Roster member',
    modes:['optional-trigger'],phases:['gymPayout'],operations:['transfer-pokemon'],surfaces:['battle','referee'],
    links:{...response,eligibility:'perk-team-rocket.js#options',targets:'perk-team-rocket.js#candidates',
      usage:'perk-team-rocket.js#open',resolution:'token-control-effects.js#resolveStealPokemon',
      lifecycle:'perk-team-rocket.js#undoDeclaration'},tests:['scripts/test-perk-team-rocket.js',browser]
  }
});

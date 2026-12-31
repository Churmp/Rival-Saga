'use strict';

// Index production paths under catalog IDs. Legacy IDs belong to the declaration
// contract. Timing and target permission are always decided by the source.
const control = ['action','teamBuild','shopping'];
const curse = [...control,'sabotage'];
const effects = name => 'token-control-effects.js#'+name;
const evidence = (...names) => names.map(name => 'scripts/test-'+name+'.js');
const validate = 'token-declaration-legality.js#validate';
const responses = 'referee-response-command.js#apply';
const resolveResponse = 'referee-response-resolution.js#apply';
const undo = 'referee-resolution-undo.js#reverse';
const settle = 'referee-lifecycle.js#settle';
const trainerDefense = 'universal-defense.js#resolve';
const substitute = effects('interceptEffectWithSubstitute');

function root(trigger,operations,resolution,tests,links={},phases=control) {
  return {
    modes:['manual'],phases,trigger,operations,surfaces:['referee'],
    links:{eligibility:validate,usage:'token-inventory-runtime.js#itemAvailability',
      targets:validate,cost:'payday-costs.js#commit',response:responses,resolution,undo,...links},
    tests:evidence(...tests,'token-browser')
  };
}

function response(trigger,operations,links={},tests=[]) {
  return {
    modes:['response'],phases:[],trigger,operations,surfaces:['referee'],
    links:{eligibility:responses,usage:responses,cost:'payday-costs.js#commit',response:resolveResponse,
      resolution:resolveResponse,undo,...links},
    tests:evidence('referee-response-resolution',...tests,'token-browser')
  };
}

function changeClass(trigger,test) {
  return root(trigger,['change-class'],'rebrand-acquisition.js#open',[test,'post-roll-rebrand'],
    {targets:'rebrand-acquisition.js#targetReason',lifecycle:'rebrand-acquisition.js#execute',
      usage:'post-roll-rebrand.js#canReroll'});
}

function standardCurse(trigger,operation,test,{forcedItem=false,usage=effects('standardCurseSetRules')}={}) {
  return root(trigger,['apply-curse',operation],effects('resolveStandardCurse'),[test,'standard-curse-tokens'],
    {targets:effects(forcedItem?'forcedItemCurseTarget':'standardCurseTarget'),protection:substitute,
      usage,lifecycle:settle},curse);
}

function forcedItem(item) {
  return standardCurse('Force '+item+' on an eligible species with no conflicting forced item',
    'force-held-item','referee-toxic-orb',{forcedItem:true});
}

module.exports = {
  // A response joins an existing chain. Its timing follows the pending parent.
  'token:immunity':response('Negate an eligible pending effect within its source-specific scope',
    ['negate-effect'],{targets:'referee-response-resolution.js#protectionTargetReason'},
    ['victory-road-hostile-response']),
  'token:brick-break':response('Negate a pending Protection response and create a temporary copy',
    ['negate-response','copy-token'],{protection:effects('activeSafeguardForPlayer'),
      lifecycle:'token-inventory-runtime.js#temporaryCopy'}),
  'token:counterspell':response('Restore the exact Token on cooldown while leaving its negation in place',
    ['restore-token','apply-cooldown'],{targets:'referee-response-resolution.js#verifiedRestoration',
      lifecycle:'token-inventory-runtime.js#cooldownRestoration'}),
  'token:teleport':response('Postpone a resumable root or its eligible reward portion to the matching phase',
    ['delay-effect'],{targets:effects('teleportRewardTimingReason'),resolution:'referee-teleport.js#schedule',
      lifecycle:'referee-teleport.js#settle'},['referee-teleport','victory-road-hostile-response']),
  'token:smokescreen':response('Redirect an eligible single target using the saved Trainer spin',
    ['redirect-target'],{eligibility:'referee-smokescreen.js#validate',targets:'referee-smokescreen.js#plan'},
    ['referee-smokescreen']),
  'token:snatch':response('Redirect a pending new Pokémon buff or an eligible pending Snatch',
    ['redirect-buff'],{eligibility:'referee-snatch.js#plan',resolution:'referee-snatch.js#resolvedInput'},
    ['referee-snatch']),

  // Species rules, inventory destruction, protection and development.
  'token:restrict-token':root('Restrict an eligible species for two Gyms',['restrict-species'],
    effects('resolveRestrict'),['referee-species-resolution','referee-response-resolution'],
    {protection:substitute,lifecycle:settle}),
  'token:extra-ban-token':root('Ban an eligible species across the league',['ban-species'],
    effects('resolveExtraBan'),['referee-species-resolution'],{protection:effects('speciesHasUnbanProtection')}),
  'token:unban-token':root('Remove a Ban and protect that species against another Ban for six Gyms',
    ['unban-species','protect-species'],effects('resolveUnban'),['referee-species-resolution'],
    {targets:effects('legacyBanChoices'),lifecycle:effects('speciesHasUnbanProtection')}),
  'token:move-deleter':root('Declare a move to restrict for the league',['restrict-move'],
    effects('resolveMoveDeleter'),['referee-move-deleter'],
    {usage:effects('moveRestrictionForName'),lifecycle:effects('expireMoveRestrictionsAtGymEnd')}),
  'token:incinerate':root('Select eligible Items or TMs separately for each rival',['destroy-resource'],
    effects('resolveIncinerate'),['referee-incinerate'],
    {targets:effects('validateIncinerateSelections'),protection:trainerDefense}),
  'token:substitute':root('Attach protection to one owned Pokémon until intercepted',['protect-pokemon'],
    effects('resolveSubstitutePlacement'),['referee-substitute'],{protection:substitute,lifecycle:substitute}),
  'token:safeguard':root('Protect the Trainer’s money, Tokens, Items and TMs through Gym end',
    ['protect-resources'],effects('resolveSafeguard'),['referee-safeguard'],
    {protection:effects('safeguardProtectsOperation'),lifecycle:settle}),
  'token:rare-candy':root('Give one Pokémon a permanent Level',['grant-level'],
    effects('resolveLevelCandy'),['referee-rare-candy','referee-snatch']),
  'token:common-candy':root('Lower one Pokémon’s Level',['remove-level'],
    effects('resolveLevelCandy'),['referee-response-resolution','referee-teleport'],{protection:substitute}),
  'token:rage-candy-bar':root('Apply or extend the linked Level, EV and Restrict benefits on an owned Pokémon',
    ['grant-level','raise-ev-cap','protect-pokemon'],effects('resolveRageCandyBar'),
    ['referee-rare-candy','referee-snatch'],{lifecycle:effects('cleanupExpiredRageEnhancements')}),

  // Trainer effects and Class wheel handoffs.
  'token:embargo':root('Block Token use and voluntary transactions through Gym end',['block-tokens','block-trades'],
    effects('resolveEmbargo'),['referee-trainer-restrictions'],{usage:effects('tokenActivationBlocked'),
      protection:trainerDefense,lifecycle:settle}),
  'token:payday':root('Collect each applicable activation charge once at confirmation',['charge-activation','credit-money'],
    effects('resolvePayday'),['referee-payday','payday-costs','payday-responses'],
    {usage:'payday-costs.js#quote',lifecycle:settle}),
  'token:cold-wave':root('Suppress the selected Class or Perks through Gym end',['suppress-class','suppress-perks'],
    effects('resolveColdWave'),['referee-trainer-restrictions'],{usage:effects('playerSystemSuppressed'),
      protection:trainerDefense,lifecycle:effects('expireColdWaveOnClassChange')}),
  'token:taunt':root('Require a legal Control use after Taunt resolves',['force-token-use'],
    'taunt-runtime.js#handoff',['referee-taunt'],{targets:'taunt-runtime.js#selection',
      usage:'taunt-runtime.js#choices',protection:trainerDefense,lifecycle:'taunt-runtime.js#advance'}),
  'token:class-change':changeClass('Start the user’s own Class wheel','referee-class-change'),
  'token:rebrand':changeClass('Control another eligible Trainer’s Class wheel','referee-rebrand-acquisition'),

  // Active roster and latest completed Battle targets.
  'token:clear-smog':root('Remove eligible permanent development from one exact Pokémon',
    ['remove-development'],effects('resolveClearSmog'),['referee-clear-smog','referee-b3-integration'],
    {targets:effects('clearSmogRemovableDevelopment'),protection:substitute}),
  'token:steal-token':root('Take ownership of an eligible opposing Active Pokémon',['transfer-pokemon'],
    effects('resolveStealPokemon'),['referee-steal','referee-b3-integration'],{protection:substitute}),
  'token:wicked-blow':root('Reroll one latest Battle participant two current tiers lower, floored at LC',
    ['wicked-blow','reroll-pokemon'],effects('resolveWickedBlow'),
    ['referee-wicked-blow','wicked-blow-current-rules'],{targets:'wicked-blow-runtime.js#target',
      usage:'wicked-blow-runtime.js#prepare',protection:substitute,lifecycle:'team-form-rules.js#evolutionCeilingReason'}),
  'token:surging-strikes':root('Reroll two distinct latest Battle participants independently one tier lower, floored at LC',
    ['reroll-pokemon'],'surging-strikes-resolution.js#resolve',
    ['referee-surging-strikes','surging-strikes-runtime','wicked-blow-current-rules'],
    {targets:'surging-strikes-runtime.js#bind',usage:'surging-strikes-runtime.js#prepareTarget',
      protection:substitute,lifecycle:'team-form-rules.js#evolutionCeilingReason'}),

  // Species Curses, exact Pokémon effects and Battle decisions.
  'token:toxic-orb':forcedItem('Toxic Orb'),
  'token:iron-ball':forcedItem('Iron Ball'),
  'token:flame-orb':forcedItem('Flame Orb'),
  'token:imprison':standardCurse('Enforce neutral Nature and no EV or IV investment for the species',
    'restrict-set','referee-imprison'),
  'token:silencing':standardCurse('Limit the selected species to two move slots',
    'restrict-moves','referee-silencing'),
  'token:inverse-candy':standardCurse('Temporarily reverse existing and new Level modifiers for the species',
    'invert-levels','referee-inverse-candy',{usage:'referee-curse-sets.js#apply'}),
  'token:haze':root('Suppress eligible buffs across the selected species',['apply-curse','suppress-buffs'],
    effects('resolveHazeCurse'),['referee-haze'],{protection:substitute,usage:'referee-haze-repair.js#open',
      lifecycle:settle},curse),
  'token:devolve-token':root('Move the selected species back one stage temporarily',['apply-curse','devolve-pokemon'],
    effects('resolveDevolveCurse'),['referee-devolve'],{protection:substitute,usage:'referee-devolve-repair.js#open',
      lifecycle:effects('restoreExpiredDevolveOverlays')},curse),
  'token:knock-off':root('Guess an Item or TM on one exact Pokémon before checking the private set',
    ['destroy-resource','change-set'],'referee-knock-off.js#resolve',['referee-knock-off'],
    {targets:'referee-knock-off.js#preview',protection:substitute},curse),
  'token:foresight':root('Mark exact Pokémon for private disclosure of qualifying submitted sets',
    ['reveal-set'],'referee-foresight.js#resolve',['referee-foresight-private','referee-foresight-resolution','foresight-current-rules'],
    {protection:substitute,delivery:'foresight-private.js#project',lifecycle:'foresight-private.js#settlePreview'},curse),
  'token:arena-trap':root('Force an eligible rival Pokémon into the Party before lock and let its owner customize it',
    ['force-party-slot','grant-customization'],'referee-arena-trap.js#resolve',['referee-arena-trap','referee-arena-trap-owner'],
    {targets:'arena-trap-authority.js#eligibility',usage:'arena-trap-owner-commands.js#execute',
      protection:substitute,lifecycle:effects('expireArenaTrapsAtBattleEnd')},['action','teamBuild']),
  'token:parting-shot':root('Swap a Party member after preview using only the outgoing Badge allocation',
    ['swap-party-slot'],'referee-parting-shot.js#resolve',['referee-parting-shot'],
    {lifecycle:'foresight-private.js#extendPreview'},['teamPreview']),
  'token:revenge':root('After Battle, release qualifying participants still owned by the offending Trainer',
    ['release-pokemon','destroy-resource'],'referee-revenge.js#resolve',['referee-revenge','referee-revenge-evidence'],
    {eligibility:'revenge-authority.js#options',targets:'revenge-authority.js#validateTargets',
      protection:trainerDefense},['gymPayout']),
  'token:purge':{
    modes:['manual','automatic'],phases:['sabotage','gymPayout'],trigger:'Declare during Sabotage and settle unavoidable releases after payout',
    operations:['release-pokemon'],surfaces:['referee'],
    links:{eligibility:validate,lifecycle:'referee-purge.js#resolve',resolution:'referee-purge.js#settle',
      undo:'referee-purge.js#reverse'},tests:evidence('referee-purge','referee-response-resolution','token-browser')
  },

  // Route hazards and post-roll windows use the Referee. Direct Route and
  // inventory commands below have separate validation and correction paths.
  'token:infestation':root('Add a personal Route hazard that consumes the encounter immediately when drawn',
    ['add-hazard','lose-encounter','steal-resource'],'referee-infestation.js#resolve',
    ['referee-infestation','infestation-route','infestation-reroll','infestation-runtime'],
    {protection:trainerDefense,usage:'infestation-choice.js#execute',lifecycle:'infestation-runtime.js#settleHazard'}),
  'token:reroll-token':{
    modes:['optional-trigger'],phases:[],trigger:'Request a replacement while the original source still permits a Reroll',
    operations:['reroll-result'],surfaces:['referee','routes','victory-road','battle'],
    links:{eligibility:'referee-route-reroll.js#declare',usage:'post-roll-window.js#begin',
      response:responses,resolution:'referee-route-reroll.js#resolve',lifecycle:'referee-route-reroll.js#finish',
      undo:'referee-route-reroll.js#reverse'},
    tests:evidence('post-roll-window','route-roll-commands','post-roll-rebrand','post-roll-victory-road','post-roll-format-replacement','token-browser')
  },
  'token:extra-encounter-token':{
    modes:['manual'],phases:['action'],trigger:'Create another legal Route encounter without another Action',
    operations:['grant-encounter'],surfaces:['routes'],
    links:{eligibility:'route-action-commands.js#execute',resolution:'route-action-commands.js#execute',
      lifecycle:'route-acquisition-command.js#apply',undo:'route-start-undo.js#reverse'},
    tests:evidence('route-action-commands','token-browser')
  },
  'token:repel-token':{
    modes:['manual'],phases:['action'],trigger:'Suppress residents of a selected tier on this Trainer’s Route for this Action Phase',
    operations:['suppress-residents'],surfaces:['routes'],
    links:{eligibility:'route-repel-command.js#apply',resolution:'route-repel-command.js#apply',
      usage:'route-roll-commands.js#execute',undo:'route-repel-undo.js#reverse'},
    tests:evidence('route-action-commands','v2-route-runtime-sequences')
  },
  'token:master-ball-token':{
    modes:['manual'],phases:['action','victoryRoad'],trigger:'Choose a revealed resident using an eligible pending Route opportunity',
    operations:['select-encounter'],surfaces:['routes','victory-road'],
    links:{eligibility:'route-action-commands.js#execute',targets:'route-action-commands.js#execute',
      resolution:'route-action-commands.js#execute',lifecycle:'route-acquisition-command.js#apply',
      undo:'route-start-undo.js#reverse'},tests:evidence('route-action-commands','v2-route-runtime-sequences')
  },
  'token:beast-ball-token':encounterBall('Move','grant-move-access'),
  'token:dream-ball-token':encounterBall('Ability','grant-ability-access'),
  'token:quick-ball-token':{
    modes:['manual'],phases:['action'],trigger:'Release a qualifying encounter as the cost of an attempted theft',
    operations:['release-pokemon','transfer-pokemon'],surfaces:['routes'],
    links:{eligibility:'route-encounter-commands.js#quickBallOptions',cost:'route-encounter-commands.js#execute',
      protection:'class-presence-counter.js#offer',resolution:'route-encounter-commands.js#execute',
      undo:'route-encounter-commands.js#reverse'},tests:evidence('route-encounter-commands','token-browser')
  },
  'token:honey-token':{
    modes:['manual'],phases:['action'],trigger:'Copy a qualifying rival encounter’s base stage with its Series evolution path and no development',
    operations:['grant-pokemon'],surfaces:['routes'],
    links:{eligibility:'route-encounter-commands.js#execute',targets:'route-encounter-eligibility.js#source',
      resolution:'route-encounter-commands.js#execute',undo:'route-encounter-commands.js#reverse'},
    tests:evidence('route-encounter-commands','token-browser')
  },
  'token:ditto-token':{
    modes:['manual'],phases:control,trigger:'Convert the owned Ditto into an eligible non-Ditto Token without activating it',
    operations:['transform-token'],surfaces:['referee'],
    links:{eligibility:'inventory-commands.js#execute',usage:effects('createCanonicalTokenInventoryCopy'),
      resolution:'inventory-commands.js#execute',undo:'inventory-commands.js#reverse'},
    tests:evidence('inventory-commands','token-browser')
  }
};

function encounterBall(trait,operation) {
  return {
    modes:['manual'],phases:['action','victoryRoad'],trigger:'Choose the '+trait+' before a random draw and decide failed Ball recovery at acquisition',
    operations:[operation,'recover-ball'],surfaces:['routes','victory-road'],
    links:{eligibility:'route-ball-command.js#apply',usage:'route-ball-command.js#apply',
      resolution:'route-acquisition-command.js#apply',undo:'route-ball-undo.js#reverse'},
    tests:evidence('route-action-commands','v2-route-runtime-sequences','victory-road-migration')
  };
}

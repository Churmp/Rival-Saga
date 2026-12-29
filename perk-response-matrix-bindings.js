'use strict';

// These links describe the connected Referee paths and their focused evidence.
function redirect(trigger){
  return {trigger,modes:['response'],phases:[],surfaces:['referee'],operations:['replace-selected-target'],
    links:{eligibility:'perk-magician.js#offer',usage:'perk-magician.js#available',targets:'perk-magician.js#replacements',
      response:'class-rookie-response.js#declare',resolution:'class-rookie-response.js#redirect',
      delivery:'perk-magician.js#view',undo:'referee-resolution-undo.js#reverse'},
    tests:['scripts/test-perk-magician.js','scripts/test-token-browser.js']};
}
function defense(trigger,operation,test){
  return {trigger,modes:['response'],phases:[],surfaces:['referee'],operations:[operation],
    links:{eligibility:'perk-protection-response.js#offer',usage:'perk-protection-response.js#verified',
      response:'referee-response-command.js#apply',resolution:'referee-response-resolution.js#apply',
      delivery:'perk-protection-response.js#view',undo:'referee-resolution-undo.js#reverse',
      ...(operation==='delay-token'?{lifecycle:'referee-teleport.js#settle'}:{})},
    tests:['scripts/'+test,'scripts/test-token-browser.js']};
}
function owned(trigger,operation,resolution){
  return {trigger,modes:['manual'],phases:['action','teamBuild','shopping'],surfaces:['sheet','referee'],operations:[operation],
    links:{eligibility:'perk-owned-control.js#open',usage:'perk-owned-control.js#remaining',targets:'perk-owned-control.js#recipients',
      response:'perk-referee-declaration.js#publish',resolution,lifecycle:'referee-lifecycle.js#settle',
      delivery:'perk-owned-control.js#view',undo:'perk-owned-control.js#reverse'},
    tests:['scripts/test-perk-owned-control.js','scripts/test-action-locations-browser.js']};
}
function freeDeclaration(trigger,phases,operation){
  return {trigger,modes:['manual'],phases,surfaces:['referee'],operations:[operation],
    links:{eligibility:'perk-token-access.js#claim',usage:'perk-token-access.js#choices',
      targets:'token-declaration-legality.js#validate',response:'referee-response-resolution.js#apply',
      resolution:'referee-resolution-command.js#apply',delivery:'perk-token-access.js#choices',
      lifecycle:'referee-lifecycle.js#settle',undo:'referee-resolution-undo.js#reverse'},
    tests:['scripts/test-provisional-declaration-server.js','scripts/test-token-browser.js']};
}
function inventoryControl(freeze){
  return {trigger:freeze?'Freeze an opposing Token copy until Gym End once per Gym':'Spend one of three uses to destroy one exact Item or TM',
    modes:['manual'],phases:['action','teamBuild','shopping'],surfaces:['sheet','referee'],
    operations:[freeze?'freeze-token-copy':'destroy-item'],
    links:{eligibility:'perk-inventory-control.js#view',usage:'perk-inventory-control.js#open',targets:'perk-inventory-control.js#targets',
      response:'referee-response-resolution.js#apply',resolution:'perk-inventory-control.js#resolve',
      delivery:'perk-inventory-control.js#view',lifecycle:'referee-lifecycle.js#settle',undo:'perk-inventory-control.js#reverse'},
    tests:['scripts/test-perk-inventory-control.js','scripts/test-token-browser.js']};
}
function previewCurse(toxic){
  return {trigger:toxic?'Choose up to six revealed species during Team Preview and apply Haze for two Gyms':'Allow eligible Curse sources during Team Preview before Counter Team submissions',
    modes:[toxic?'manual':'passive'],phases:['teamPreview'],surfaces:['referee'],operations:[toxic?'suppress-buffs':'extend-curse-timing'],
    links:{eligibility:'perk-preview-curse.js#permission',delivery:'perk-preview-curse.js#view',
      ...(toxic?{targets:'perk-preview-curse.js#validate',usage:'perk-preview-curse.js#spend'}:{targets:'token-declaration-legality.js#validate'}),
      response:'referee-response-resolution.js#apply',resolution:toxic?'token-control-effects.js#resolveHazeCurse':'referee-resolution-command.js#apply',
      lifecycle:'referee-lifecycle.js#settle',undo:'referee-resolution-undo.js#reverse'},
    tests:['scripts/test-provisional-declaration-server.js','scripts/test-perk-party-order.js','scripts/test-token-browser.js',...(toxic?['scripts/test-referee-haze.js']:[])]};
}
function classChange(imposter){
  return {trigger:imposter?'Offer the owner a free permanent primary Class reroll at Gym Start':'Spend Promotion to select one eligible unoccupied primary Class',
    modes:[imposter?'optional-trigger':'manual'],phases:imposter?['gymStart']:['action','teamBuild','shopping'],
    surfaces:imposter?['agenda','referee']:['sheet','referee'],operations:imposter?['roll-class','change-class']:['choose-class','spend-perk-use','change-class'],
    links:{eligibility:imposter?'perk-class-change.js#pending':'perk-class-change.js#open',targets:'victory-road-promotion.js#candidates',
      usage:'perk-class-change.js#open',response:'referee-response-command.js#apply',resolution:'perk-class-change.js#apply',
      lifecycle:'class-change.js#finalize',delivery:'perk-class-change.js#view',undo:'perk-class-change.js#reverse'},
    tests:['scripts/test-perk-class-change.js','scripts/test-token-browser.js']};
}
module.exports=require('./perk-browser-evidence').withBrowserTests({
  'perk:lucky-break':{
    trigger:'Once per Gym the recipient may compare an eligible personal roll before accepting either result',
    modes:['optional-trigger'],phases:[],surfaces:['sheet','referee'],operations:['compare-personal-roll'],
    links:{eligibility:'perk-lucky-break.js#availableForPlayer',usage:'perk-lucky-break.js#spendWheel',
      targets:'perk-lucky-break.js#offerEligibility',resolution:'perk-lucky-team.js#decide',
      delivery:'perk-lucky-modifier.js#view',undo:'perk-lucky-break.js#restoreWheel'},
    tests:['scripts/test-perk-lucky-team.js','scripts/test-perk-lucky-modifier.js','scripts/test-perk-lucky-spin.js',
      'scripts/test-perk-lucky-batch.js','scripts/test-perk-lucky-find.js','scripts/test-perk-lucky-shards.js',
      'scripts/test-perk-lucky-offer.js','scripts/test-class-screech.js','scripts/test-route-action-commands.js','scripts/test-token-browser.js']},
  'perk:champion-s-tribute':{
    trigger:'After required payout procedures, a winner may release an opposing brought Pokémon to teach a permanent Move',
    modes:['optional-trigger'],phases:['gymPayout'],surfaces:['sheet','referee'],operations:['release-pokemon','grant-move'],
    links:{eligibility:'perk-winner.js#capture',usage:'perk-winner.js#open',targets:'perk-tribute.js#choices',
      response:'referee-response-command.js#apply',protection:'class-presence-choice.js#offers',resolution:'perk-tribute.js#resolve',
      delivery:'perk-winner.js#view',lifecycle:'perk-vulture.js#openForOwner',undo:'perk-winner.js#reverse'},
    tests:['scripts/test-perk-winner.js','scripts/test-token-browser.js']},
  'perk:shadow-realm':{
    trigger:'After required payout procedures, a winner may Ban then Unban different species',
    modes:['optional-trigger'],phases:['gymPayout'],surfaces:['sheet','referee'],operations:['ban-species','unban-species'],
    links:{eligibility:'perk-winner.js#capture',usage:'perk-winner.js#open',targets:'perk-winner.js#banChoices',
      response:'referee-response-command.js#apply',resolution:'token-control-controller.js#resolveFoundationActivity',
      delivery:'perk-winner.js#view',lifecycle:'token-control-effects.js#speciesHasUnbanProtection',undo:'perk-winner.js#reverse'},
    tests:['scripts/test-perk-winner.js','scripts/test-token-browser.js']},
  'perk:reroll':{
    trigger:'Choose one free use or an inventory Token for an eligible pending result',
    modes:['optional-trigger'],phases:[],surfaces:['referee','actions','team-builder','victory-road'],operations:['reroll-result'],
    links:{eligibility:'referee-route-reroll.js#sources',usage:'perk-runtime.js#rerollRemaining',targets:'post-roll-window.js#open',
      response:'referee-response-command.js#apply',resolution:'referee-route-reroll.js#finish',delivery:'perk-runtime.js#rerollSources',
      lifecycle:'post-roll-window.js#finish',undo:'referee-resolution-undo.js#reverse'},
    tests:['scripts/test-route-roll-commands.js','scripts/test-post-roll-window.js','scripts/test-bulletin-commands.js','scripts/test-token-browser.js']},
  'perk:champion-s-path':{
    trigger:'Compare two private Victory Road results and commit one landing',
    modes:['required-choice'],phases:['victoryRoad'],surfaces:['victory-road'],operations:['choose-victory-road-result'],
    links:{eligibility:'victory-road-ledger.js#start',usage:'perk-champions-path.js#start',targets:'perk-champions-path.js#target',
      response:'referee-route-reroll.js#declare',resolution:'perk-champions-path.js#execute',delivery:'perk-champions-path.js#view',
      lifecycle:'victory-road-entitlements.js#complete',undo:'perk-champions-path.js#undo'},
    tests:['scripts/test-perk-champions-path.js','scripts/test-victory-road-server.js','scripts/test-token-browser.js']},
  'perk:call-of-the-goated':{
    trigger:'Choose one obtainable Pokémon and keep the exact link until Perk loss or a successful opposing Negative Effect',
    modes:['required-choice','passive'],phases:[],surfaces:['sheet','referee'],operations:['grant-pokemon','remove-pokemon'],
    links:{eligibility:'perk-runtime.js#obtainableRows',usage:'perk-runtime.js#linkedAssignment',resolution:'perk-goated.js#grant',
      protection:'token-control-effects.js#interceptEffectWithSubstitute',lifecycle:'perk-goated.js#settle',
      delivery:'effect-delivery.js#project',undo:'perk-undo.js#reverse'},
    tests:['scripts/test-perk-goated.js','scripts/test-perk-forced-retirement.js','scripts/test-token-browser.js']},
  'perk:master-class':{
    trigger:'Choose one copy-eligible ability for this Master Class assignment',
    modes:['required-choice','passive'],phases:[],surfaces:['sheet','referee'],operations:['choose-ability','grant-class-ability'],
    links:{eligibility:'class-ability-source.js#master',usage:'class-ability-source.js#forAbility',resolution:'perk-commands.js#execute',
      lifecycle:'team-rule-context.js#grantIsActive',delivery:'effect-delivery.js#project',undo:'perk-undo.js#reverse'},
    tests:['scripts/test-perk-master-class.js','scripts/test-token-browser.js']},
  'perk:forced-retirement':{
    trigger:'Pay $2,000 once per Gym to nominate up to three opposing Active Pokémon. The rival chooses one to sit out.',
    modes:['manual'],phases:['action'],surfaces:['sheet','referee'],operations:['nominate-opposing-pokemon','exclude-from-battle'],
    links:{eligibility:'perk-forced-retirement.js#available',usage:'perk-forced-retirement.js#open',targets:'perk-forced-retirement.js#candidates',
      response:'referee-response-resolution.js#apply',resolution:'perk-forced-retirement.js#resolve',delivery:'perk-forced-retirement.js#view',
      lifecycle:'referee-lifecycle.js#settle',undo:'perk-forced-retirement.js#reverse'},
    tests:['scripts/test-perk-forced-retirement.js','scripts/test-token-browser.js']},
  'perk:birthright':{
    trigger:'Release one owned donor to grant Inheritance to another Active Roster Pokémon',
    modes:['manual'],phases:['action'],surfaces:['sheet','referee'],operations:['spend-perk-use','release-pokemon','grant-inheritance'],
    links:{eligibility:'perk-birthright.js#prepare',targets:'perk-birthright.js#candidates',usage:'perk-birthright.js#open',
      response:'referee-response-command.js#apply',resolution:'perk-birthright.js#resolve',lifecycle:'perk-vulture.js#openForOwner',
      undo:'perk-birthright.js#reverse'},
    tests:['scripts/test-perk-birthright.js','scripts/test-token-browser.js']},
  'perk:imposter':classChange(true),
  'perk:promotion':classChange(false),
  'perk:token-freeze':inventoryControl(true),
  'perk:terminator':inventoryControl(false),
  'perk:the-greater-reset':{
    trigger:'Spend one use to clear eligible permanent development on opposing Active Rosters',
    modes:['manual'],phases:['action','teamBuild','shopping'],surfaces:['sheet','referee'],operations:['clear-development'],
    links:{eligibility:'perk-greater-reset.js#plan',usage:'perk-inventory-control.js#open',targets:'perk-greater-reset.js#targets',
      response:'referee-response-resolution.js#apply',resolution:'perk-greater-reset.js#resolve',delivery:'perk-greater-reset.js#view',
      lifecycle:'referee-haze-repair.js#open',undo:'perk-inventory-control.js#reverse'},
    tests:['scripts/test-perk-greater-reset.js','scripts/test-token-browser.js']},
  'perk:sneak-peek':previewCurse(false),
  'perk:toxic-haze':previewCurse(true),
  'perk:the-move-deleter':freeDeclaration('Declare Move Deleter once per Gym during Team Building',['teamBuild'],'restrict-move'),
  'perk:voodoo':freeDeclaration('Declare a non-Purge Curse once per Gym and each Curse once per Series',['action','teamBuild','shopping','sabotage','teamPreview'],'declare-curse'),
  'perk:magician':redirect('Replace one pending selection with another legal target and reopen priority'),
  'perk:dark-magician':redirect('Redirect one legal selection to yourself or an eligible Pokémon you own'),
  'perk:derek-magician':defense('Delay an eligible Token targeting only other Trainers or their Pokémon','delay-token','test-perk-magician.js'),
  'perk:quick-guard':defense('Use Immunity against an eligible threat to you or your Pokémon','negate-effect','test-perk-protection-response.js'),
  'perk:herbalist':{
    trigger:'Check the current owner before a preventable Curse applies to an Active Roster record',
    modes:['passive'],phases:[],surfaces:['referee'],operations:['prevent-curse'],
    links:{eligibility:'token-control-effects.js#herbalistProtects',resolution:'token-control-effects.js#pokemonHasCurseImmunity',
      lifecycle:'insurance-fraud.js#applyRosterEntry',protection:'token-control-effects.js#interceptEffectWithSubstitute'},
    tests:['scripts/test-perk-protection-response.js','scripts/test-referee-purge.js']},
  'perk:max-guard':{
    trigger:'Apply the ordinary Safeguard check while the Perk is effective',
    modes:['passive'],phases:[],surfaces:['referee','routes'],operations:['safeguard'],
    links:{resolution:'token-control-effects.js#activeSafeguardForPlayer',protection:'token-control-effects.js#playerHasActiveSafeguard'},
    tests:['scripts/test-perk-protection-response.js','scripts/test-referee-safeguard.js']},
  'perk:roid-rage':owned('Apply or extend Rage Candy Bar for one owned Pokémon','rage-enhancement','token-control-effects.js#resolveRageCandyBar'),
  'perk:substitute-doll':owned('Shield one owned Pokémon from the first eligible negative effect this Gym','grant-doll','perk-owned-control.js#resolveDoll'),
  'perk:downgrade':{
    trigger:'Permanently exchange a hit Active Roster Pokémon for a random fully evolved Pokémon exactly one Battle Tier lower',
    modes:['optional-trigger'],phases:[],surfaces:['referee'],operations:['exchange-pokemon'],
    links:{eligibility:'perk-downgrade.js#available',targets:'perk-downgrade.js#candidates',response:'perk-emergency-exit.js#open',
      delivery:'perk-emergency-exit.js#view',resolution:'perk-downgrade.js#act',undo:'referee-resolution-undo.js#reverse'},
    tests:['scripts/test-perk-downgrade-pool.js','scripts/test-perk-emergency-exit.js','scripts/test-token-browser.js']},
  'perk:emergency-exit':{
    trigger:'Shift one newly applied ongoing effect to another eligible owned Active Roster Pokémon',
    modes:['optional-trigger'],phases:[],surfaces:['referee'],operations:['redirect-application'],
    links:{eligibility:'perk-emergency-exit.js#available',targets:'perk-emergency-exit.js#view',response:'perk-emergency-exit.js#open',
      resolution:'perk-emergency-exit.js#execute',protection:'perk-emergency-exit.js#resume',undo:'referee-resolution-undo.js#reverse'},
    tests:['scripts/test-perk-emergency-exit.js','scripts/test-token-browser.js']},
  'perk:iron-barbs':{
    trigger:'Offer each affected owner one bank loss against the opposing Referee source after a successful effect',
    modes:['optional-trigger'],phases:[],surfaces:['referee'],operations:['bank-loss'],
    links:{targets:'perk-iron-barbs.js#recipients',eligibility:'perk-iron-barbs.js#open',response:'perk-iron-barbs.js#execute',
      protection:'perk-iron-barbs.js#resume',resolution:'class-street-performance.js#collect',undo:'referee-resolution-undo.js#reverse'},
    tests:['scripts/test-perk-iron-barbs.js','scripts/test-token-browser.js']},
  'perk:overextension':{
    trigger:'Record direct opposing declarations and award Immunity when the third finishes',
    modes:['automatic'],phases:[],surfaces:['referee','sheet'],operations:['award-immunity'],
    links:{targets:'perk-overextension.js#confirm',usage:'perk-runtime.js#overextensionProgress',
      resolution:'perk-overextension.js#finish',undo:'referee-resolution-undo.js#reverse'},
    tests:['scripts/test-perk-overextension.js','scripts/test-token-browser.js']}
});

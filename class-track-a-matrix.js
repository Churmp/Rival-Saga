'use strict';

// Index the original commands. Acquisition and payout undo belong to the
// transaction that granted the reward, never to a second Class command.
const entries=require('./ui/track-a-abilities');
const bindings={};
function bind(id,modes,phases,operations,surfaces,links,test){
  const key='class:'+id;
  bindings[key]={modes,phases,operations,surfaces:['sheet',...surfaces],
    trigger:entries.find(row=>row.key===key).rule,links,
    tests:['scripts/test-'+test+'.js','scripts/test-class-a-guidance.js']};
}
const acquisition={undo:'rebrand-acquisition.js#reverse',delivery:'class-track-a-guidance.js#setup'};
bind('rich-kid.rental-stable',['required-choice'],[],['select-rentals'],['referee','agenda'],
  {...acquisition,targets:'class-rental-acquisition.js#options',resolution:'class-rental-acquisition.js#choose'},'referee-rebrand-acquisition');
bind('rich-kid.premium-selection',['manual','replacement'],['action','victoryRoad'],['spend-money','replace-encounter'],
  ['routes','referee','agenda','victory-road'],{eligibility:'premium-route-commands.js#review',targets:'premium-route-commands.js#pool',
    cost:'modifier-economy.js#actionPrice',usage:'class-track-a-guidance.js#publicRows',resolution:'premium-route-commands.js#execute',
    lifecycle:'class-rich-kid-lifecycle.js#settle',undo:'premium-route-commands.js#reverse'},'premium-route');
bind('rich-kid.daddys-money',['automatic'],['gymStart'],['credit-money'],[],
  {resolution:'class-rich-kid-lifecycle.js#beginGym',usage:'class-track-a-guidance.js#publicRows'},'class-rich-kid-lifecycle');
bind('rich-kid.compensation-payout',['automatic'],[],['credit-money'],[],
  {eligibility:'class-compensation.js#recipients',resolution:'class-compensation.js#settleRecipients',
    usage:'class-track-a-guidance.js#publicRows',undo:'class-compensation.js#reverse'},'class-compensation');
bind('ace-trainer.elite-recruit',['required-choice'],[],['unban','acquire-pokemon'],['referee','agenda'],
  {...acquisition,targets:'class-ace-acquisition.js#options',resolution:'class-ace-acquisition.js#choose'},'referee-rebrand-acquisition');
bind('ace-trainer.momentum-mastery',['passive'],['gymPayout'],['modify-payout'],['battle'],
  {resolution:'class-ace-runtime.js#payout',undo:'gym-payment-commands.js#execute'},'gym-payment');
bind('ace-trainer.badge-case',['automatic'],['gymPayout'],['grant-badges'],['battle'],
  {resolution:'class-ace-runtime.js#payout',lifecycle:'class-acquisition-prototype.js#obtain',undo:'gym-payment-commands.js#execute'},'gym-payment');
bind('veteran.best-friend',['required-choice','passive'],[],['acquire-pokemon','prevent-consequence','change-ev-cap'],['agenda','referee','team-builder'],
  {...acquisition,targets:'class-veteran-acquisition.js#options',resolution:'class-veteran-acquisition.js#choose',
    protection:'token-control-effects.js#pokemonHasVeteranProtection',lifecycle:'class-veteran-gym-end.js#settle'},'class-veteran-passives');
bind('veteran.legacy-discount',['passive'],['shopping'],['modify-price'],['shop'],
  {cost:'class-veteran-runtime.js#ticketPrice',resolution:'shop-commands.js#execute',undo:'shop-commands.js#reverse'},'class-veteran-passives');
const routeSurfaces=['routes','agenda','referee','victory-road'];
const review='class-track-a-guidance.js#ownerRows';
bind('fisherman.chosen-catch',['optional-trigger','replacement'],['action'],['declare-resident','acquire-pokemon'],
  ['routes','agenda','referee'],{delivery:review,targets:'fisherman-chosen-catch.js#options',eligibility:'fisherman-chosen-catch.js#declare',
    resolution:'fisherman-chosen-catch.js#acquisition',undo:'route-start-undo.js#reverse'},'fisherman-chosen-catch');
bind('fisherman.catch-and-release',['optional-trigger','automatic'],['action','victoryRoad'],['reroll-encounter','credit-money'],
  routeSurfaces,{delivery:review,eligibility:'fisherman-route.js#duplicate',resolution:'route-roll-commands.js#execute',
    lifecycle:'fisherman-route.js#reward',undo:'fisherman-route.js#reverse'},'route-roll-commands');
bind('fisherman.school-of-fish',['automatic','required-choice'],['teamLock'],['grant-token','change-level'],
  ['referee','team-builder'],{targets:'class-school-of-fish.js#view',lifecycle:'class-school-of-fish.js#grant',
    resolution:'class-school-of-fish.js#execute',undo:'class-school-of-fish.js#reverse'},'class-school-of-fish');
bind('bug-catcher.bug-net',['optional-trigger','replacement'],['action','victoryRoad'],['replace-encounter'],
  routeSurfaces,{delivery:review,eligibility:'bug-route-commands.js#reviewNet',targets:'bug-route-commands.js#pool',
    protection:'class-rookie-interference.js#reason',cost:'payday-costs.js#direct',usage:'bug-route-commands.js#used',
    resolution:'bug-route-commands.js#execute',undo:'bug-route-commands.js#reverse'},'bug-route');
bind('bug-catcher.web-harvest',['optional-trigger'],[],['spend-money','grant-token'],
  routeSurfaces,{delivery:review,eligibility:'acquisition-reward-choices.js#offers',cost:'modifier-economy.js#actionPrice',
    usage:'bug-route-commands.js#used',resolution:'acquisition-reward-choices.js#purchase',undo:'bug-route-commands.js#reverse'},'bug-route');
bind('bug-catcher.web-spinner',['passive'],['teamBuild'],['grant-move-access'],['team-builder'],
  {resolution:'server-team-rules.js#createAccess'},'class-web-spinner');
bind('bug-catcher.metamorphosis',['optional-trigger'],['gymPayout'],['transform-pokemon'],['battle','referee'],
  {eligibility:'metamorphosis-authority.js#context',targets:'metamorphosis-authority.js#view',
    resolution:'metamorphosis-commands.js#execute',undo:'referee-resolution-undo.js#reverse'},'metamorphosis-commands');
bind('bug-catcher.spider-web',['replacement'],[],['modify-arena-trap'],['referee','team-builder'],
  {eligibility:'arena-trap-authority.js#spiderWebEligibility',targets:'spider-web-authority.js#plan',
    response:'referee-resolution-command.js#apply',protection:'referee-arena-trap.js#resolve',resolution:'spider-web-authority.js#resolve',
    lifecycle:'spider-web-end-commands.js#execute',undo:'referee-resolution-undo.js#reverse'},'referee-spider-web');
const reviewClass='class-track-a-guidance.js#ownerRows';
bind('ranger.ranger-authority',['optional-trigger'],['action'],['modify-action-cost'],['actions','agenda','referee'],
  {eligibility:'ranger-visit.js#reviewAuthority',cost:'modifier-action-rules.js#visitCost',usage:'modifier-action-rules.js#visits',
    resolution:'ranger-visit.js#start',undo:'ranger-visit.js#reverse'},'ranger-commands');
bind('ranger.natural-adaptation',['automatic','required-choice'],['action','teamBuild','shopping'],['change-level','grant-move'],
  ['referee'],{eligibility:'class-seasonal.js#pendingMove',response:'class-seasonal.js#verify',resolution:'class-seasonal.js#resolve',
    undo:'referee-resolution-undo.js#reverse'},'class-seasonal');
bind('ranger.encounter-expert',['optional-trigger','replacement'],['action','victoryRoad'],['reroll-encounter'],
  routeSurfaces,{delivery:reviewClass,eligibility:'class-encounter-expert.js#offers',usage:'class-encounter-expert.js#used',
    targets:'class-encounter-expert.js#verify',resolution:'route-roll-commands.js#execute',undo:'undo-commands.js#execute'},'route-action-commands');
bind('ranger.field-experience',['passive'],['teamBuild','teamLock','rivalBattles'],['change-level'],
  ['team-builder','battle'],{resolution:'team-rule-context.js#pokemonRules'},'pokemon-levels');
bind('collector.collector-wheel',['automatic'],['action','gymPayout','victoryRoad','shopping'],['grant-encounter'],
  routeSurfaces,{delivery:reviewClass,eligibility:'acquisition-history.js#rewarded',resolution:'class-collector-wheel.js#spin',
    lifecycle:'class-collector-wheel.js#pending',undo:'undo-commands.js#execute'},'route-action-commands');
bind('collector.type-collector',['optional-trigger'],['action','victoryRoad'],['reroll-encounter'],
  routeSurfaces,{delivery:reviewClass,eligibility:'class-collector.js#offers',targets:'class-collector.js#verify',
    usage:'class-collector.js#used',resolution:'route-roll-commands.js#execute',undo:'undo-commands.js#execute'},'route-action-commands');
bind('collector.team-showcase',['passive'],['teamBuild','teamLock','rivalBattles'],['change-level'],
  ['team-builder','battle'],{eligibility:'team-rule-context.js#collectorRoster',resolution:'team-rule-context.js#pokemonRules'},'pokemon-levels');
bind('collector.complete-the-collection',['optional-trigger'],[],['promote-class'],['referee','agenda'],
  {eligibility:'class-collector-promotion.js#view',lifecycle:'class-collector-promotion.js#removalReason',
    resolution:'class-collector-promotion.js#execute',undo:'class-promotion-reward.js#reverse'},'collector-promotion');
bind('blackbelt.fighting-tm',['required-choice'],[],['grant-tm'],['referee','agenda'],
  {...acquisition,targets:'class-acquisition-tm.js#options',resolution:'class-acquisition-prototype.js#choose'},'referee-rebrand-acquisition');
bind('blackbelt.unshaken',['passive'],[],['prevent-consequence'],['referee'],
  {protection:'token-control-effects.js#unshakenProtects',resolution:'token-control-effects.js#unshakenProtects'},'class-blackbelt-training');
for(const id of ['priority-training','limit-break-training']){
  const priority=id==='priority-training';
  bind('blackbelt.'+id,['manual'],['gymPayout'],priority?['grant-move']:['restrict-pokemon','raise-ev-cap'],['referee','agenda'],
    {delivery:reviewClass,eligibility:'class-blackbelt-training.js#context',targets:'class-blackbelt-training.js#view',
      cost:'payday-costs.js#commit',resolution:'class-blackbelt-training.js#execute',undo:'class-blackbelt-training.js#reverse'},'class-blackbelt-training');
}
bind('youngster.partner-pokemon',['required-choice'],['action'],['grant-pokemon','mark-partner'],['referee','agenda'],
  {...acquisition,targets:'class-partner-acquisition.js#options',resolution:'class-partner-acquisition.js#grant',
    lifecycle:'class-partner-replacement.js#execute'},'class-partner-replacement');
bind('youngster.beginners-grit',['required-choice'],['rivalBattles','gymPayout'],['change-level'],['battle','agenda','referee'],
  {delivery:reviewClass,lifecycle:'class-beginners-grit.js#capture',targets:'class-beginners-grit.js#view',
    resolution:'class-beginners-grit.js#execute',undo:'class-beginners-grit.js#reverse'},'class-beginners-grit');
bind('youngster.rookie-interference',['passive','response'],[],['prevent-consequence','redirect-target'],['referee'],
  {eligibility:'class-rookie-response.js#offer',protection:'class-rookie-interference.js#reason',targets:'class-rookie-response.js#targets',
    response:'class-rookie-response.js#declare',resolution:'class-rookie-response.js#redirect',undo:'referee-resolution-undo.js#reverse'},'class-rookie-interference');
bind('youngster.partner-bond',['required-choice'],['endGym'],['change-level','grant-move'],['shop','agenda','referee'],
  {delivery:reviewClass,targets:'class-starter-trial-reward.js#view',resolution:'class-starter-trial-reward.js#execute',
    undo:'class-starter-trial-reward.js#reverse'},'class-partner-bond');
for(const id of ['role-model','breakout-performance']){
  const role=id==='role-model';
  bind('youngster.'+id,[role?'required-choice':'optional-trigger'],['endGym'],role?['grant-move']:['promote-class','grant-item'],
    ['shop','agenda','referee'],{delivery:reviewClass,lifecycle:'class-youngster-gym-end.js#settle',targets:'class-youngster-reward.js#view',
      resolution:'class-youngster-reward.js#execute',undo:'class-youngster-reward.js#reverse'},'youngster-rewards');
}
bind('rocket-grunt.stick-up',['optional-trigger'],['action'],['spend-money','steal-inventory'],['actions','agenda','referee'],
  {delivery:reviewClass,lifecycle:'class-stick-up.js#visit',targets:'temporary-action-options.js#stickUpOptions',
    eligibility:'class-stick-up.js#view',cost:'class-stick-up.js#execute',response:'class-stick-up.js#verify',
    protection:'class-stick-up.js#resolve',resolution:'class-stick-up.js#resolve',undo:'class-stick-up.js#reverse'},'class-stick-up');
bind('rocket-grunt.team-rocket-supply',['automatic'],['gymPayout'],['grant-token'],['agenda','referee'],
  {delivery:reviewClass,eligibility:'token-inventory-runtime.js#itemAvailability',resolution:'class-change.js#finalize',
    lifecycle:'gym-payment-commands.js#execute',undo:'class-acquisition-resources.js#reverse'},'class-rocket-supply');
bind('rocket-grunt.grunt-muscle',['passive'],['rivalBattles'],['change-level'],['battle','team-builder'],
  {delivery:reviewClass,resolution:'team-rule-context.js#pokemonRules'},'class-rocket-grunt');
module.exports=bindings;

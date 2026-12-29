'use strict';

// Static navigation only. The indexed commands retain their own authority and lifecycle.
const bindings={};
function bind(id,mode,phase,surface,operation,handler,test,reader,undo){
  const [file,symbol]=handler.split('#');
  const links={resolution:file+'.js#'+symbol};
  const tests=['scripts/test-'+test+'.js','scripts/test-class-b-guidance.js'];
  if(file==='class-acquisition-fixed-grants'||handler==='class-acquisition-pokemon#forecastPartner'){
    links.undo='rebrand-acquisition.js#reverse';
    tests.push('scripts/test-referee-rebrand-acquisition.js','scripts/test-class-b-browser.js');
  }
  if(reader)links[reader==='used'?'usage':'eligibility']=file+'.js#'+reader;
  if(undo)links.undo=file+'.js#reverse';
  const surfaces=new Set([surface,'sheet']);
  if(['manual','optional-trigger','required-choice','response','replacement'].includes(mode)){
    surfaces.add('referee');
    surfaces.add('agenda');
  }
  const rule=require('./ui/track-b-abilities').find(row=>row.key==='class:'+id).rule;
  bindings['class:'+id]={modes:[mode],phases:phase?phase.split(' '):[],trigger:rule,
    operations:[operation],surfaces:[...surfaces],links,tests};
}
bind('firebreather.flame-act','automatic','teamLock','battle','grant-curse','class-flame-act#grant','class-elemental-lock','',false);
bind('firebreather.will-o-wisp','automatic','','sheet','grant-tm','class-acquisition-fixed-grants#apply','class-acquisition-fixed-grants','',false);
bind('firebreather.smoke-signal','automatic','sabotage','referee','refund-curse','class-smoke-signal#settle','class-smoke-signal','',false);
bind('firebreather.feed-the-flame','optional-trigger','gymPayout','referee','grant-development','class-feed-flame#execute','class-feed-flame','view',true);
bind('firebreather.burn-payout','manual','gymPayout','referee','credit-money','class-burn-payout#execute','class-burn-payout','view',true);
bind('engineer.thunder-wave','automatic','','sheet','grant-tm','class-acquisition-fixed-grants#apply','class-acquisition-fixed-grants','',false);
bind('engineer.live-wire','passive','teamBuild','team-builder','grant-move-access','team-access-context#create','class-elemental-lock','',false);
bind('engineer.current-transfer','manual','teamBuild teamLock sabotage teamPreview','team-builder','move-effect','class-current-transfer#execute','class-current-transfer','view',true);
bind('engineer.volt-switch','manual','rivalBattles','battle','swap-party','class-volt-switch#execute','ancient-roar','view',true);
bind('engineer.paralysis-bounty','manual','gymPayout','referee','credit-money','class-paralysis-bounty#execute','class-paralysis-bounty','view',true);
bind('engineer.fully-paralyzed','manual','gymPayout','referee','suppress-resources','class-fully-paralyzed-command#execute','fully-paralyzed-declaration','used',true);
bind('birdkeeper.heavy-duty-boots','automatic','','sheet','grant-item','class-acquisition-fixed-grants#apply','class-acquisition-fixed-grants','',false);
bind('birdkeeper.fly','replacement','action','routes','replace-encounter','class-birdkeeper-fly#start','birdkeeper-fly','options',false);
bind('birdkeeper.flock-bonus','optional-trigger','','actions','acquire-pokemon','class-flock-bonus#award','flock-automatic-sources','available',true);
bind('birdkeeper.shared-movepool','passive','teamBuild','team-builder','grant-move-access','team-access-context#create','acquisition-history','',false);
bind('mechanic.iron-ball-supply','automatic','teamBuild','battle','grant-curse','class-iron-ball-supply#enter','class-iron-ball-supply','',false);
bind('mechanic.steel-spark','optional-trigger','','routes','grant-encounter','class-steel-spark#start','victory-road-migration','view',false);
bind('mechanic.overload-loop','passive','gymPayout','referee','extra-use','class-scrap-metal#view','scrap-metal','',false);
bind('mechanic.full-shop-access','passive','shopping','shop','shop-access','shop-checkout#regularAvailable','class-mechanic-shop','',true);
bind('mechanic.salvage-market','manual','shopping','shop','sell-inventory','perk-sell-mechanic#commit','class-salvage-market','salvageSource',true);
bind('snowboarder-skier.frost-counters','passive','','sheet','track-counters','class-frost#view','class-frost','',false);
bind('snowboarder-skier.cold-front','automatic','action','actions','add-counter','class-frost#visit','class-frost','',false);
bind('snowboarder-skier.powder-trail','automatic','gymPayout','battle','add-counter','class-frost#settle','class-frost','',false);
bind('snowboarder-skier.cold-tax','optional-trigger','','referee','collect-money','class-stance#resolve','class-stance','',true);
bind('snowboarder-skier.downhill-target','optional-trigger','','referee','battle-levels','class-stance#resolve','class-stance','',true);
bind('snowboarder-skier.permafrost','optional-trigger','','referee','freeze-ability','class-permafrost#freeze','class-permafrost','targets',false);
bind('dragon-tamer.dragon-calling','replacement','action','routes','replace-encounter','class-dragon-calling#start','dragon-calling','view',false);
bind('dragon-tamer.badge-offering','manual','teamBuild','team-builder','spend-badge','class-badge-offering#execute','badge-offering','view',true);
bind('dragon-tamer.dragons-presence','manual','teamBuild','team-builder','suppress-buff','class-dragons-presence#execute','dragons-presence','view',true);
bind('dragon-tamer.dragon-trial','required-choice','endGym','shop','grant-development','class-starter-trial-reward#execute','class-dragon-trial','view',true);
bind('dragon-tamer.ancient-roar','response','teamLock sabotage teamPreview rivalBattles','battle','redirect-swap','class-ancient-roar#execute','ancient-roar','view',false);
bind('fairy-tale-girl.vow-of-silence','manual','teamBuild','team-builder','silence','class-fairy-tale#execute','fairy-tale','view',true);
bind('fairy-tale-girl.silencing-aura','optional-trigger','','referee','silence','class-silencing-aura#choose','fairy-tale','view',false);
bind('fairy-tale-girl.fairy-tale-transformation','required-choice','','team-builder','grant-development','class-fairy-tale#grant','fairy-tale','view',true);
bind('fairy-tale-girl.curtain-call','replacement','teamPreview','referee','upgrade-swap','class-curtain-call#followUp','fairy-tale','view',false);
bind('hiker.random-find','automatic','gymStart','sheet','grant-item','class-liberation-tactics#settle','class-hiker','',true);
bind('hiker.old-trail','automatic','action','routes','reveal-residents','class-old-trail#grant','class-hiker','',false);
bind('hiker.field-work','automatic','','sheet','credit-money','acquisition-history#record','acquisition-history','',false);
bind('hiker.trail-experience','passive','','team-builder','grant-counter','acquisition-history#record','class-stone-ev','',false);
bind('hiker.trailside-trading','manual','shopping','shop','sell-inventory','perk-sell-mechanic#commit','class-stone-ev','trailSource',true);
bind('parasol-lady.forecast-pairing','manual','teamBuild','team-builder','grant-access','class-forecast-pairing#execute','class-forecast-pairing','view',true);
bind('parasol-lady.forecast-transfer','manual','endGym','shop','grant-development','class-forecast-transfer#execute','class-forecast-pairing','validate',true);
bind('parasol-lady.open-forecast','required-choice','gymStart','referee','replace-modifier','class-open-forecast#act','open-forecast','view',false);
bind('parasol-lady.castform-forecast','manual','gymPayout','referee','grant-levels','class-castform-forecast#execute','castform-forecast','view',true);
bind('parasol-lady.weather-ball-coverage','passive','teamBuild','team-builder','grant-move-access','team-access-context#create','class-parasol','',false);
bind('parasol-lady.weather-institute','automatic','','sheet','grant-tm','class-acquisition-fixed-grants#apply','class-acquisition-fixed-grants','',false);
bind('parasol-lady.forecast-partner','automatic','','sheet','acquire-pokemon','class-acquisition-pokemon#forecastPartner','class-acquisition-initialization','',false);
bind('sailor.smuggled-technique','manual','teamBuild','team-builder','grant-move-access','team-access-context#create','class-sailor','',false);
bind('sailor.maroon','manual','sabotage','referee','suppress-ev','class-maroon#execute','class-maroon','offer',true);
bind('sailor.life-on-the-seas','optional-trigger','action','routes','choose-heading','class-sailor-voyage#declare','class-sailor-island','options',false);
for(const id of Object.keys(require('./class-copy-registry'))){
  if(id.includes('.type-package-') && require('./ui/track-b-abilities').some(row=>row.key==='class:'+id))
    bind(id,'manual','action','actions','train-pokemon','type-package-training#execute','type-package-training','view',true);
}
module.exports=bindings;

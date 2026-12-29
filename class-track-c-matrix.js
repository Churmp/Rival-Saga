'use strict';

// Navigation only. The four existing manual launchers remain in effect-matrix-bindings.
const entries=new Map(require('./ui/track-c-abilities').map(row=>[row.key,row]));
const bindings={};
function bind(id,mode,phase,surface,operation,resolution,test,other={}){
  const key='class:'+id;
  if(!entries.has(key)||bindings[key])throw Error('Check Track C binding '+id);
  const links={};
  for(const [facet,path] of Object.entries({resolution,...other})){
    const [file,symbol]=path.split('#');
    links[facet]=file+'.js#'+symbol;
  }
  const surfaces=new Set(['sheet',...surface.split(' ')]);
  const entry=entries.get(key);
  if(!entry.sheetOnly&&(entry.form||entry.selector||entry.focus||entry.copyMode))surfaces.add('agenda');
  bindings[key]={modes:mode.split(' '),phases:phase?phase.split(' '):[],surfaces:[...surfaces],
    operations:operation.split(' '),trigger:entries.get(key).rule,links,
    tests:[...test.split(' '),'class-c-guidance'].map(name=>'scripts/test-'+name+'.js')};
}
bind('professor.starter-research','automatic','','sheet','acquire-pokemon','class-acquisition-pokemon#starterResearch','class-starter-research');
bind('professor.sent-to-the-professor','optional-trigger','','referee','recover-pokemon','perk-vulture#execute','perk-vulture class-c-actor-roles class-c-browser protagonist-performances',{response:'perk-vulture#openForOwner',undo:'perk-vulture#reverse'});
bind('professor.starter-trial','automatic required-choice','endGym shopping','shop','train-pokemon grant-move','class-starter-trial#settle','class-starter-trial',{delivery:'class-starter-trial-reward#view',lifecycle:'class-starter-trial-reward#execute',undo:'class-starter-trial-reward#reverse'});
bind('professor.graduate-research','manual','action','team-builder referee','release-pokemon grant-move-access','class-graduate-research#record','class-graduate-research',{eligibility:'class-graduate-research#validate',targets:'class-graduate-research#candidates',protection:'class-shelter-release#open'});
bind('professor.research-mentor','passive','','sheet','modify-threshold','class-research-mentor#schedule','class-c-research-mentor class-c-research-mentor-server');

bind('breeder.rescue-shelter','replacement optional-trigger','','referee','intercept-release grant-move','class-rescue-shelter#commitResolved','class-c-rescue-shelter class-c-browser',{eligibility:'class-rescue-shelter#available',response:'class-shelter-release#respond',lifecycle:'class-rescue-shelter#returnDue',undo:'class-shelter-release#reverse'});
bind('breeder.daycare-pairing','passive','action','actions','add-training-target','class-breeder-frontier#selection','class-c-breeder-frontier class-c-browser',{eligibility:'class-breeder-frontier#availablePokemon',undo:'frontier-training-commands#reverse'});
bind('breeder.tm-discount','passive','shopping','shop','discount-tm','class-breeder-discount#quote','class-c-breeder-discount class-c-breeder-shop',{eligibility:'class-breeder-discount#available',cost:'class-breeder-discount#withDiscount'});
bind('breeder.selective-breeding','passive','action','actions','expand-training enhance-training','class-breeder-frontier#selection','class-c-breeder-frontier class-c-browser',{eligibility:'class-breeder-frontier#enhancementAvailable',delivery:'class-breeder-frontier#revealedOffers',undo:'frontier-training-commands#reverse'});

bind('winstrate-family.family-archive','required-choice','','referee','move-legacy','class-acquisition-prototype#choose','class-family-archive class-c-browser',{targets:'class-acquisition-legacy#archiveChoices',delivery:'class-owner-choice-view#view'});
bind('winstrate-family.family-visit','optional-trigger required-choice','action','routes','retrieve-legacy','class-family-visit#choose','route-action-server class-c-browser',{eligibility:'class-family-visit#view',usage:'class-family-visit#current',lifecycle:'class-family-visit#open',undo:'class-family-visit#reverse'});
bind('winstrate-family.legacy-substitute','manual','rivalBattles','battle','swap-party','class-legacy-substitute-command#execute','class-c-browser',{targets:'class-legacy-substitute-command#candidates',delivery:'class-legacy-substitute-command#view',undo:'class-legacy-substitute-command#reverse'});
bind('winstrate-family.family-memory','manual','gymPayout','battle referee','release-pokemon grant-development','class-family-memory#grant','class-family-memory',{eligibility:'class-family-memory#validate',delivery:'class-family-memory#view',protection:'class-shelter-release#open',undo:'class-family-memory#reverse'});
bind('winstrate-family.family-business','manual','rivalBattles','battle','rematch','class-family-business-command#execute','class-family-business',{eligibility:'class-family-business#loss',delivery:'class-family-business-command#project',lifecycle:'class-family-business#settle',undo:'class-family-business-command#reverse'});

bind('painter.artists-toolkit','automatic','','sheet','grant-token','class-painter-acquisition#obtain','class-painter-acquisition');
bind('painter.class-smeargle','automatic','','sheet','acquire-pokemon','class-painter-acquisition#obtain','class-painter-acquisition');
bind('painter.paint','manual','action','actions','copy-pokemon','class-paint-action#execute','class-paint-pokemon class-c-browser',{targets:'class-paint-pokemon#candidates',undo:'class-paint-action#reverse'});
bind('painter.copy-the-customization','optional-trigger','','referee','copy-development','class-copy-customization#execute','class-copy-customization',{delivery:'class-copy-customization#offers',cost:'class-copy-customization#purchase',lifecycle:'class-copy-customization#closeWindow',undo:'class-copy-customization#refund'});
bind('painter.sketch-access','passive','teamBuild','team-builder','grant-move-access','team-access-context#create','class-painter-sketch');
bind('painter.sketch-training','optional-trigger','teamLock gymPayout','team-builder battle','train-pokemon','class-sketch-training#settle','class-painter-sketch class-c-browser',{eligibility:'class-sketch-training#lockError',targets:'class-sketch-training#carriers',usage:'class-sketch-training#execute',lifecycle:'class-sketch-training#expire',undo:'class-sketch-training#change'});
bind('painter.full-palette','passive','teamBuild teamLock gymPayout','team-builder battle','grant-tera-access charge-money','class-full-palette#capture','class-full-palette',{cost:'class-full-palette#chargeCount'});

bind('scientist.fusion','passive','','sheet','identify-fusion','class-scientist#isFusion','class-scientist');
bind('scientist.specimen-procurement','automatic','','actions victory-road','acquire-pokemon','class-scientist#procure','class-scientist class-c-browser');
bind('scientist.field-research','automatic','gymPayout','battle','credit-money','class-scientist#fieldResearch','class-scientist');
bind('scientist.contingency-protocol','response','','referee','release-pokemon prevent-effect','class-contingency-protocol#execute','referee-rare-candy protagonist-responses',{usage:'class-scientist#contingencyUses',targets:'class-contingency-protocol#materials',protection:'class-contingency-protocol#protect',cost:'class-contingency-protocol#pay'});
bind('scientist.experimental-stability','passive','','referee','prevent-removal','token-control-effects#experimentalStability','class-scientist');

const slip={delivery:'class-bet-slip#view',undo:'class-bet-slip#reverse'};
bind('gambler.bet-slip','manual','teamPreview rivalBattles','battle','wager','class-bet-slip#execute','class-bet-slip class-c-actor-roles class-c-browser',slip);
bind('gambler.hedge','manual','teamPreview rivalBattles','battle','change-prediction','class-bet-slip#execute','class-bet-slip',slip);
bind('gambler.hot-streak','manual','rivalBattles','battle','reinvest-winnings','class-bet-slip#execute','class-bet-slip',slip);
bind('gambler.parlay','required-choice','teamPreview rivalBattles gymPayout','battle','acquire-pokemon','class-gambler-rewards#claim','class-bet-slip class-c-browser',{lifecycle:'class-gambler-rewards#settle',delivery:'class-gambler-rewards#offer',undo:'class-gambler-rewards#reverse'});
bind('gambler.full-house-jackpot','automatic','gymPayout action','battle actions','waive-price','class-gambler-rewards#settle','class-bet-slip game-corner-commands',{usage:'class-gambler-rewards#jackpot'});
bind('gambler.casino-regular','optional-trigger','action','actions','reroll-result','casino-regular#route','game-corner-commands class-c-browser',{eligibility:'casino-regular#available',delivery:'casino-regular#review'});
bind('gambler.house-odds','optional-trigger passive','','referee shop','reroll-result discount-token','class-house-odds#execute','post-roll-window momentum-entitlements',{eligibility:'class-house-odds#options',cost:'shop-checkout#houseOddsSavings'});

bind('juggler.juggle','manual','action teamBuild shopping sabotage','referee','exchange','class-juggle#execute','class-juggle class-prop-juggle',{usage:'class-juggle#used',delivery:'class-juggle#options',undo:'class-juggle#reverse'});
bind('juggler.keep-one-in-the-air','automatic','','referee','acquire-pokemon','class-juggle#award','class-juggle',{undo:'class-juggle#reverse'});
bind('juggler.hot-potato','response','sabotage','referee','redirect','class-hot-potato#redirect','class-hot-potato',{eligibility:'class-hot-potato#offer'});
bind('juggler.street-performance','automatic','gymPayout','battle referee','steal-money','class-street-performance#settle','class-street-performance',{targets:'class-street-performance#targets',response:'class-street-performance#resume',undo:'class-street-performance#peel'});

const rival={lifecycle:'class-rival-infamy#payout',undo:'class-rival-infamy#restore'};
bind('rival.infamy','automatic','','referee battle','update-infamy','class-rival-infamy#settleEffect','class-rival-infamy',rival);
bind('rival.notorious','automatic','','referee','raise-cap','class-rival-infamy#gain','class-rival-infamy',rival);
bind('rival.bad-reputation','passive','teamLock','battle','grant-levels','class-rival-infamy#lock','class-rival-infamy',{lifecycle:'team-rule-context#pokemonRules'});
bind('rival.dirty-tricks','optional-trigger','','referee actions victory-road','extend-targets','declaration-targets#prepare','declaration-targets provisional-declaration-server fully-paralyzed-rival class-rival-infamy token-browser',{cost:'declaration-targets#payment',eligibility:'declaration-targets#canExtend',targets:'declaration-targets#select',undo:'class-rival-infamy#restore'});
bind('rival.trash-talk','optional-trigger','sabotage','referee','extend-curse','token-control-effects#resolveStandardCurse','provisional-declaration-server',{cost:'declaration-targets#payment',undo:'class-rival-infamy#restore'});
bind('rival.later-loser','manual','action','routes','release-pokemon catch-resident','class-later-loser#charge','class-later-loser',{eligibility:'class-later-loser#validate',delivery:'class-later-loser#view',protection:'class-shelter-release#open',undo:'class-later-loser#reverse'});
bind('rival.bully','required-choice','gymStart','referee','block-player','class-bully#execute','class-bully',{eligibility:'class-bully#pending',protection:'class-bully#blocks',undo:'class-bully#reverse'});

const fame={lifecycle:'class-protagonist-fame#payout',undo:'class-protagonist-fame#restore'};
bind('protagonist.fame','automatic','','referee battle','update-fame','class-protagonist-fame#gain','protagonist-fame',fame);
bind('protagonist.rising-star','automatic','','referee','raise-cap','class-protagonist-fame#gain','protagonist-fame',fame);
bind('protagonist.star-power','passive','teamLock','battle','grant-levels','class-protagonist-fame#lock','protagonist-fame',{lifecycle:'team-rule-context#pokemonRules'});
bind('protagonist.shared-reward','manual','','referee','share-token','class-shared-reward#resolve','shared-reward protagonist-performances class-c-browser',{delivery:'class-shared-reward#view',response:'class-shared-reward#execute',protection:'class-shared-reward#preview',undo:'perk-referee-declaration#remove'});
bind('protagonist.plot-twist','manual','teamPreview','battle','revise-set','class-plot-twist#execute','plot-twist protagonist-performances class-c-browser',{delivery:'class-plot-twist#view',eligibility:'server-team-rules#buildLockedTeam',undo:'class-plot-twist#reverse'});
bind('protagonist.second-chance','optional-trigger','action','referee routes','draw-encounter','class-second-chance#resolve','protagonist-chance protagonist-chance-sources protagonist-performances class-c-browser',{delivery:'class-second-chance#views',protection:'class-rookie-interference#reason',undo:'class-second-chance#reverse'});
bind('protagonist.fan-favorite','automatic','','referee','credit-money','class-protagonist-fame#benefit','shared-reward class-c-actor-roles class-c-browser',{usage:'class-protagonist-fame#fanFavoriteUsed'});
bind('protagonist.save-the-day','response','','referee victory-road','prevent-effect','class-save-the-day#execute','save-the-day save-the-day-extensions',{targets:'class-save-the-day#planRecipients',cost:'class-protagonist-fame#spendForSave',undo:'class-save-the-day#reopen'});
bind('protagonist.supporting-cast','required-choice optional-trigger','','referee','choose-trainer copy-activation','class-actor-response#execute','protagonist-cast protagonist-performances protagonist-responses protagonist-wheels class-c-browser',{targets:'class-supporting-cast#select',delivery:'class-actor-response#offers',usage:'class-actor-response#used',undo:'class-actor-response#reverse'});
// Shared copy destinations only. Each copied ability retains its native resolver and undo.
bind('actor.quick-change','optional-trigger','','referee','copy-activation','class-actor-response#execute','protagonist-performances protagonist-responses protagonist-wheels class-actor class-c-browser',{delivery:'class-actor-response#offers',usage:'class-actor-response#used',undo:'class-actor-response#reverse'});
bind('actor.steal-the-spotlight','response','','referee','take-control','class-actor-response#execute','class-actor class-actor-forecast class-actor-voyage shared-reward class-c-browser',{delivery:'class-actor-response#offers',targets:'class-actor-response#followUps',cost:'class-actor-spotlight#change',undo:'class-actor-response#reverse'});
module.exports=bindings;

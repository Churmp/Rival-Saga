'use strict';
const {randomUUID}=require('node:crypto'),equal=require('node:util').isDeepStrictEqual,authority=require('./room-authority');
const routeChoices=require('./victory-road-route-choices');
const missingPiece=require('./victory-road-missing-piece');
const pokemonRewards=require('./victory-road-pokemon');
const discovery=require('./victory-road-discovery');
const training=require('./victory-road-training'),headstart=require('./victory-road-headstart');
const taxCollector=require('./perk-tax-collector');
const city=require('./victory-road-city');
const gameMaster=require('./victory-road-game-master');
const witness=require('./witness-protection');
const insurance=require('./insurance-policy'),guardian=require('./guardian-angel');
function grantFlockPatch(grant){
 return grant.discoveryPatch?.flockBonus||grant.pokemonPatch?.flockBonus||grant.routeChoicePatches?.find(p=>p.flockBonus)?.flockBonus;
}
const rolls=require('./class-bonus-roll');
const bonusChoice=require('./class-bonus-choice');
function awardFlock(game,patch,roll,prefix,now,trigger=patch){
 const pokemon=game.state.pokemonRecords.find(row=>row.id===trigger.pokemon.id);
 const bonus=require('./class-flock-bonus').award(game,pokemon,{sourceKey:'victory-road:'+roll.id,sourceId:prefix+roll.id,now});
 patch.flockBonus=bonus;
 patch.bounty=[...(patch.bounty||[]),...bonus.payments];
}
function awardDiscoveryBonuses(game,patch,roll,prefix,now,useFlockBonus){
 const pokemon=game.state.pokemonRecords.find(row=>row.id===patch.pokemon.id);
 const {offer,fightingDraw,flockBonus}=bonusChoice.start(game,pokemon,{
  sourceKey:'victory-road:'+roll.id,sourceId:prefix+roll.id,now,useFlockBonus
 });
 if(fightingDraw)patch.fightingDraw=fightingDraw;
 if(flockBonus)patch.flockBonus=flockBonus;
 if(fightingDraw||flockBonus)patch.bounty=[...(patch.bounty||[]),...(fightingDraw?.payments||[]),...(flockBonus?.payments||[])];
 return offer;
}
const supported=r=>gameMaster.supported(r)||r?.gateId==='risk'||r?.gateId==='control'&&r.sliceId==='control-package'||r?.gateId==='sanctuary'&&r.sliceId==='witness-protection'||r?.gateId==='sanctuary'&&r.sliceId==='guardian-angel'||r?.gateId==='sanctuary'&&r.sliceId==='insurance-policy'||require('./victory-road-token-draft').supported(r)||city.supported(r)||r?.gateId==='city'&&r.sliceId==='headstart'||r?.gateId==='token'&&['normal-token-combined','token-vault','token-draft','ditto-duo','token-contract','double-draw','triple-draw'].includes(r.sliceId)||routeChoices.supported(r)||missingPiece.supported(r)||pokemonRewards.supported(r)||discovery.supported(r)||r?.gateId==='discovery'&&r.sliceId==='route-explorer'||r?.gateId==='identity'&&['rebrand-token','roll-a-perk','perk-ascension'].includes(r.sliceId)||r?.gateId==='training'&&['starter-pack','headstart','fast-track','candy-jar'].includes(r.sliceId)||training.supported(r);
const grantItems=g=>g.items||(g.item?[g.item]:[]);
function shinyCandidates(state,playerId) {
 return (state.pokemonRecords||[]).filter(p=>p.trainerId===playerId&&p.rosterType==='Active'&&p.status==='Active'&&!p.rental&&!p.shiny);
}
function known(game,roll) {
 const events=(game.victoryRoad?.events||[]).filter(e=>e.rollId===roll?.id);
 const selected=events.some(e=>e.type==='victory-road-slice-selected');
 // Rerolls and whole-use undo retain history. The authoritative current roll
 // may therefore match either its original draw or a recorded replacement.
 const recorded=events.some(e=>e.type==='victory-road-slice-selected'&&e.sliceId===roll?.sliceId
   ||e.type==='victory-road-rerolled'&&e.stage==='slice'&&e.result===roll?.sliceId);
 return supported(roll)&&selected&&recorded
  &&game.victoryRoad?.entitlements.some(e=>e.id===roll.id&&e.playerId===roll.playerId&&e.status==='started');
}
function hostCanConfirm(game,userId,playerId) {
 return Boolean(userId&&authority.ownerId(game)===userId&&game.victoryRoad?.rolls.some(r=>r.playerId===playerId&&known(game,r)));
}
function execute(game,userId,c,now,shelterResolution=null) {
 if(['begin-migration','choose-migration-route','finish-migration','undo-migration'].includes(c.command))return require('./victory-road-migration').execute(game,userId,c,now);
 if(require('./victory-road-migration').supported(game.victoryRoad?.rolls?.find(r=>r.id===c.rollId))&&['claim','undo-reward'].includes(c.command))return {ok:false,status:409,reason:'Use the saved Migration encounter controls.'};
 if(c.command==='choose-tax-retaliation')return require('./victory-road-tax-choice').execute(game,userId,c,now);
 if(['begin-all-in','confirm-all-in','undo-all-in'].includes(c.command))return require('./victory-road-all-in-command').execute(game,userId,c,now);
 if(game.victoryRoad?.allInRecords?.[c.rollId]&&['choose-risk','claim','undo-reward'].includes(c.command))return {ok:false,status:409,reason:'Use the saved All In confirmation; its consequence cannot be discarded.'};
 if(['choose-mortgage','undo-mortgage'].includes(c.command))return require('./victory-road-mortgage').execute(game,userId,c,now);
 if(c.command==='choose-roulette')return require('./victory-road-roulette-choice').execute(game,userId,c,now);
 if(c.command==='choose-waiver')return require('./victory-road-waiver-choice').execute(game,userId,c,now);
 if(c.command==='choose-perk-shuffle')return require('./victory-road-perk-shuffle-choice').execute(game,userId,c,now);
 if(c.command==='choose-chairs')return require('./victory-road-chairs-choice').execute(game,userId,c,now);
 if(c.command==='choose-redirect-perk')return require('./victory-road-perk-choice').execute(game,userId,c,now);
 const fail=(reason,status=409)=>({ok:false,status,reason});
 if(!userId)return fail('Sign in to confirm this reward.',401);
 const host=authority.ownerId(game)===userId;
 const flock=c.command==='claim'&&c.useFlockBonus===true;
 const dirty=c.dirtyTricks===true;
 if(Object.hasOwn(c,'dirtyTricks')&&(!dirty||c.command!=='claim'))return fail('Invalid Dirty Tricks choice.',400);
 if(Object.hasOwn(c,'useFlockBonus')&&!flock)return fail('Invalid Flock Bonus choice.',400);
 if(flock&&!authority.gameplayTrainerIds(game,userId).includes(c.playerId))return fail('Only the Birdkeeper may choose Flock Bonus.',403);
 if(!authority.gameplayTrainerIds(game,userId).includes(c.playerId)&&!hostCanConfirm(game,userId,c.playerId))return fail('Only the Trainer or host may confirm this saved reward.',403);
 if(['choose-risk','draw-token-draft','draw-pokemon','prepare-swarm'].includes(c.command)&&!authority.gameplayTrainerIds(game,userId).includes(c.playerId))return fail('Only the receiving Trainer may generate this reward; the host may confirm saved results.',403);
 if(!['choose-risk','draw-token-draft','prepare-swarm','reveal-radar','draw-pokemon','reveal-route','draw-candies','claim','undo-reward','choose-shiny','undo-shiny'].includes(c.command)||Object.keys(c).some(k=>!['command','playerId','rollId','requestId','expectedVersion','clientId','useFlockBonus','dirtyTricks',...(['choose-risk','claim','draw-pokemon','reveal-route','prepare-swarm','reveal-radar'].includes(c.command)?['choices']:[]),...(c.command==='choose-shiny'?['pokemonId']:[])].includes(k))||![c.playerId,c.rollId,c.requestId].every(v=>typeof v==='string'&&v.length>0&&v.length<=300))return fail('Invalid Victory Road reward command.',400);
 if(c.command.startsWith('undo-')&&!host)return fail('Only the host can reverse a reward.',403);
 const ledger=game.victoryRoad,identity=JSON.stringify([c.command,c.playerId,c.rollId,c.pokemonId||'',...(c.choices?[c.choices]:[]),...(flock?['flock-bonus']:[]),...(dirty?['dirty-tricks']:[])]);
 const receipt=ledger?.rewardReceipts?.find(r=>r.requestId===c.requestId);
 if(receipt)return receipt.userId===userId&&receipt.identity===identity?{ok:true,duplicate:true,game}:fail('Reward request identity changed.');
 if(c.expectedVersion!==game.version)return fail('The game changed. Refresh before confirming this reward.');
 const roll=ledger?.rolls.find(r=>r.id===c.rollId&&r.playerId===c.playerId);
 if(roll&&require('./victory-road-lucky-spin').pending(roll))return fail('Finish Lucky Break before resolving a reward.');
 if(roll?.screechGuaranteed&&c.command==='claim'){
  if(c.choices!==undefined&&(!Array.isArray(c.choices)||c.choices.length))return fail('Confirm the guaranteed Pokémon without selecting another.');
  const {speciesId,routeId,residentId}=roll.pokemonBatch.options[0];
  c={...c,choices:[roll.sliceId==='swarm'?{routeId,residentId}:{speciesId}]};
 }
 if(flock&&(roll?.gateId!=='discovery'||!['deep-expedition','uncharted-territory','draft-pick','rare-sighting','lottery-pick','missing-piece','swarm','type-radar'].includes(roll.sliceId)))return fail('This reward cannot use Flock Bonus.');
 const donorReward=roll?.gateId==='mastery'&&['inheritance','dna-splice'].includes(roll.sliceId);
 if(donorReward&&c.command==='claim'&&!shelterResolution&&game.undoFoundation?.decisions.some(d=>d.status==='available'&&d.continuation?.masteryRollId===roll.id)){
  return fail('Finish or undo the existing Rescue Shelter declaration before choosing another donor.');
 }
 if(!known(game,roll))return fail('This saved reward is not supported or has no authoritative selection.');
 const tricks=require('./victory-road-dirty-tricks');
 const infamy=dirty&&tricks.payment(game,roll,userId);
 if(dirty&&(!infamy||!Array.isArray(c.choices)||c.choices.length!==tricks.limit(roll,game.state)+1))
   return fail('Dirty Tricks requires 2 Infamy and one additional legal target.');
 if(c.command==='claim'&&gameMaster.supported(roll)){const conflict=gameMaster.reservationReason(game,roll);if(conflict)return fail(conflict);}
 const q=require('./victory-road-runtime').qualification(game.state,c.playerId);
 if(!q.ready||q.resultId!==roll.resultId||q.placement!==roll.placement)return fail('Return to this saved Victory Road window before resolving its reward.');
 if(roll.catalogRevision!==require('./victory-road-catalog').revision)return fail('This saved reward needs catalog reconciliation before confirmation.');
 const promotionUndoSession=c.command==='undo-reward'&&(game.state.classAcquisitions||[]).find(s=>s.status==='awaiting-on-obtain'&&game.rebrandOrigins?.[s.id]?.promotionRollId===roll.id);
 const priorGrant=(ledger.grants||[]).find(g=>g.rollId===roll.id&&!g.reversedAt);
 if(c.command==='undo-reward'&&priorGrant?.bonusEventId){
  game={...game,state:{...game.state}};
  try{bonusChoice.reverse(game,priorGrant);}catch(error){return fail(error.message);}
 }
 if(c.command==='undo-reward'&&priorGrant?.acquisitionBatch){
  try{game={...game,state:require('./acquisition-history').peel(game,priorGrant)};}catch(error){return fail(error.message);}
 }
 if(c.command==='undo-reward' && priorGrant?.coldStorageAwards?.length){
  const cold=require('./class-cold-storage');
  const conflict=cold.sourceReason(game,priorGrant);
  if(conflict)return fail(conflict);
  game={...game,state:{...game.state}};
  cold.reverseSource(game,priorGrant);
 }
 if(c.command==='undo-reward'&&priorGrant?.vultureOffer){
  try{game=require('./perk-vulture').withoutOffer(game,priorGrant.vultureOffer);}catch(error){return fail(error.message);}
 }
 if(c.command==='undo-reward'&&priorGrant?.taxCollector){
  game={...game,state:{...game.state}};
  try{taxCollector.reverse(game,priorGrant.taxCollector);}catch(error){return fail(error.message);}
 }
 // Ignore only this reward's own continuation while reversing its source.
 const boundaryGame=promotionUndoSession?{...game,state:{...game.state,interactionEvents:(game.state.interactionEvents||[]).filter(e=>e.id!==promotionUndoSession.id)}}:game;
 const blocked=require('./post-payout-boundary').entryReason(boundaryGame);if(blocked)return fail(blocked);
 if((game.postRollWindows||[]).some(w=>w.series===game.state.series&&Number(w.gym)===Number(game.state.gym)&&!['accepted','lost','cancelled','undone'].includes(w.status)))return fail('Finish pending roll responses first.');
 if(c.command==='claim'&&roll.gateId==='control'&&roll.sliceId==='control-package'&&(!roll.sliceAcceptedAt||c.choices!==undefined))return fail('Accept Control Package first; no choices are required.');
 const p=game.state.players.find(p=>p.id===c.playerId);
 const candidates=shinyCandidates(game.state,c.playerId);
 if(c.command==='undo-shiny') {
  if(!roll.shiny||roll.shinyStatus!=='completed'||!roll.shinyOutcome)return fail('No resolved Shiny bonus exists to reverse.');
  const original=(game.state.pokemonRecords||[]).find(p=>p.id===roll.shinyPokemonId);
  if(roll.shinyPokemonId&&(!original||original.trainerId!==c.playerId||original.rosterType!=='Active'||original.status!=='Active'||!original.shiny||original.shinySourceId!==roll.id))return fail('Reverse later roster changes before undoing this Shiny award.');
  if(ledger.rolls.some(r=>r.id!==roll.id&&r.playerId===p.id&&r.startedAt>=roll.shinyConfirmedAt))return fail('Reverse later Victory Road outcomes first.');
 }
 if(c.command==='choose-shiny') {
  if(!roll.shiny||roll.shinyStatus!=='pending')return fail('This roll has no pending Shiny bonus.');
  if(candidates.length&&!candidates.some(p=>p.id===c.pokemonId))return fail('Choose a non-Shiny Pokémon from your Active Roster.');
  if(!candidates.length&&c.pokemonId)return fail('No eligible Active Roster Pokémon remains.');
 }
 if(c.command==='draw-candies'&&(roll.sliceId!=='candy-jar'||roll.stage!=='reward-pending'||roll.candyBatch||roll.rewardStatus!=='pending'))return fail('No undrawn Candy Jar is pending.');
 if(c.command==='claim'&&roll.sliceId==='candy-jar'&&(!roll.candyAcceptedAt||!require('./victory-road-candy').valid(roll.candyBatch)))return fail('Accept the saved Candy batch before collecting it.');
 if(c.command==='draw-pokemon'&&roll.gateAcceptedAt&&!roll.sliceAcceptedAt)return fail('Accept the reward spin first.');
 if(c.command==='draw-pokemon'&&(!pokemonRewards.supported(roll)||roll.pokemonBatch||roll.rewardStatus!=='pending'))return fail('No undrawn Pokemon reward is pending.');
 if(c.command==='claim'&&roll.gateId==='token'&&roll.sliceId==='ditto-duo'&&(!roll.sliceAcceptedAt||roll.tokenWheel?.status!=='accepted'||roll.tokenWheel.landing?.rewardId!=='ditto-duo'||c.choices!==undefined))return fail('Accept the Ditto Duo landing; no choices are required.');
 if(c.command==='claim'&&['double-draw','triple-draw'].includes(roll.sliceId)&&(!roll.sliceAcceptedAt||roll.tokenWheel?.status!=='accepted'||roll.tokenWheel.landing?.rewardId!==roll.sliceId||c.choices!==undefined))return fail('Accept the bonus-spin landing first.');
 if(c.command==='draw-token-draft'&&(!require('./victory-road-token-draft').supported(roll)||!roll.sliceAcceptedAt||roll.tokenDraft||roll.rewardStatus!=='pending'))return fail('Accept the reward before revealing its offers.');
 if(c.command==='claim'&&roll.gateId==='token'&&roll.sliceId==='normal-token-combined'&&(!roll.sliceAcceptedAt||roll.tokenWheel?.status!=='accepted'||roll.tokenWheel.landing?.kind!=='normal'))return fail('Accept the final Normal Token landing first.');
 if(c.command==='claim'&&['insurance-policy','guardian-angel','witness-protection'].includes(roll.sliceId)&&(!roll.sliceAcceptedAt||c.choices!==undefined))return fail('Accept this protection reward first; no choices are required.');
 if(c.command==='claim'&&roll.gateId==='city'&&roll.sliceId==='headstart'&&(!roll.sliceAcceptedAt||c.choices!==undefined))return fail('Accept Headstart first; no choices are required.');
 if(c.command==='claim'&&roll.sliceId==='roll-a-perk'&&(!roll.sliceAcceptedAt||c.choices!==undefined))return fail('Accept Roll a Perk first; no targets are required.');
 if(c.command==='claim'&&roll.hostileResponse)return fail('Finish this reward in the Live Referee.');
 if(c.command==='undo-reward'&&priorGrant?.hostileActivityId)return fail('Undo this reward resolution through Live Referee history first.');
 if(c.command==='claim'&&(roll.stage!=='reward-pending'||roll.rewardStatus==='completed'||priorGrant&&!priorGrant.discoveryPending))return fail('This reward has already been confirmed.');
 if(c.command==='reveal-route'&&(!discovery.supported(roll)||roll.discoveryActive||roll.rewardStatus!=='pending'))return fail('No Route reveal is awaiting a choice.');
 if(c.command==='claim'&&discovery.supported(roll)&&(!priorGrant?.discoveryPending||!roll.discoveryActive))return fail('Reveal your chosen Route first.');
 if(c.command==='undo-reward') {
  const queueBlock=require('./victory-road-token-cascade').reason(game,priorGrant?.tokenQueuePatch);if(queueBlock)return fail(queueBlock);
  if(!priorGrant)return fail('This reward has no active grant to reverse.');
  if(grantItems(priorGrant).some(item=>!equal(p.inventory?.find(i=>i.id===item.id),item)))return fail('Reverse later use, transfer or changes to the awarded Token first.');
  if(priorGrant.perkOfferPatch?.linkLoss&&require('./victory-road-all-in-consequences').reason(game.state,priorGrant.perkOfferPatch.linkLoss))return fail('Undo later changes to the linked Pokémon first.');
  if(priorGrant.perkOfferPatch&&(!equal(game.state.perkSystem,priorGrant.perkOfferPatch.after)||!equal(p.perks||[],priorGrant.perkOfferPatch.perksAfter)))return fail('Undo later Perk choices and offers before this reward.');
  if(priorGrant.badgeChange&&!equal(p.badgePoints,priorGrant.badgeChange.after))return fail('Reverse later Badge changes before this reward.');
  const flockPatch=grantFlockPatch(priorGrant);
  if(flockPatch){const blocked=require('./class-flock-bonus').reason(game,flockPatch);if(blocked)return fail(blocked);}
  if(priorGrant.routeChoicePatches){const blocked=routeChoices.reason(game.state,priorGrant.routeChoicePatches);if(blocked)return fail(blocked);}
  if(priorGrant.pokemonPatch){const blocked=pokemonRewards.reason(game.state,priorGrant.pokemonPatch);if(blocked)return fail(blocked);}
  if(priorGrant.discoveryPatch){const blocked=discovery.reason(game.state,priorGrant.discoveryPatch);if(blocked)return fail(blocked);}
  if(priorGrant.cityGrant){const blocked=city.reason(game.state,priorGrant.cityGrant);if(blocked)return fail(blocked);}
  if(priorGrant.witness&&!equal(game.state.lingeringStatuses?.find(s=>s.id===priorGrant.witness.id),priorGrant.witness))return fail('Restore Witness Protection before undoing this reward.');
  if(priorGrant.guardian){const blocked=guardian.reason(game.state,priorGrant.guardian);if(blocked)return fail(blocked);}
  if(priorGrant.insurance){const blocked=insurance.reason(game.state,priorGrant.insurance);if(blocked)return fail(blocked);}
  if(priorGrant.gameMaster){const blocked=gameMaster.reason(game.state,priorGrant.gameMaster);if(blocked)return fail(blocked);}
  if(priorGrant.gameMasterCityGrants){for(const grant of priorGrant.gameMasterCityGrants){const blocked=city.reason(game.state,grant);if(blocked)return fail(blocked);}}
  if(priorGrant.headstart){const blocked=headstart.reason(game.state,priorGrant.headstart);if(blocked)return fail(blocked);}
  if(priorGrant.trainingPatch){const blocked=training.reason(game.state,priorGrant.trainingPatch);if(blocked)return fail(blocked);}
  if(ledger.rolls.some(r=>r.id!==roll.id&&r.id!==roll.tokenRootId&&r.playerId===p.id&&r.startedAt>=priorGrant.at))return fail('Reverse later Victory Road outcomes first.');
 }
 if(['prepare-swarm','reveal-radar'].includes(c.command)&&(roll.rewardStatus!=='pending'||roll.pokemonBatch||roll.radar||roll.gateAcceptedAt&&!roll.sliceAcceptedAt))return fail('Finish the pending reward stage first.');
 let choiceChange,choiceDrawReplay,bonusOffer;
 const queue=[];
 const compare=c.command==='claim'&&roll.gateId==='discovery'&&require('./perk-lucky-break').availableForPlayer(game.state,p.id);
 try{if(c.command==='prepare-swarm'){if(roll.sliceId!=='swarm'||c.choices?.length!==1||Object.keys(c.choices[0]).some(k=>k!=='routeId'))throw Error('Choose one Route.');choiceChange={batch:routeChoices.draw(game.state,roll,c.choices[0].routeId)};}
 if(c.command==='reveal-radar'){if(roll.sliceId!=='type-radar'||c.choices?.length!==1||Object.keys(c.choices[0]).some(k=>k!=='type'))throw Error('Choose one Type.');choiceChange=routeChoices.radar(game.state,roll,c.choices[0].type);}
 if(c.command==='claim'&&routeChoices.supported(roll)){
  const context={fightingDrawReplay:game.fightingDrawReplay};
  choiceChange=routeChoices.claim(game.state,roll,c.choices,now,{onAcquire(state,patch,index){
   context.state=state;
   if(compare&&rolls.enqueue(state,queue,patch.pokemon,'victory-road:'+roll.id+':'+index,'vr-discovery:'+roll.id+':'+index))return;
   const bonus=require('./class-fighting-draw').award(context,state.pokemonRecords.find(p=>p.id===patch.pokemon.id),{sourceKey:'victory-road:'+roll.id+':'+index,sourceId:'vr-discovery:'+roll.id+':'+index,now});
   if(bonus){patch.fightingDraw=bonus;patch.bounty=[...(patch.bounty||[]),...bonus.payments];}
  }});
  choiceDrawReplay=context.fightingDrawReplay;
 }
 }catch(error){return fail(error.message);}
 let tokenDraft,tokenChoices,contract;
 if(c.command==='choose-risk'){if(roll.gateId!=='risk'||!roll.sliceAcceptedAt||roll.riskMode&&roll.riskMode!=='reward'||roll.rewardStatus!=='pending'||!Array.isArray(c.choices)||c.choices.length!==1||!c.choices[0]||Object.keys(c.choices[0]).length!==1||!['cash','draft','reward'].includes(c.choices[0].mode)||c.choices[0].mode==='reward'&&!['blood-price','devil-s-contract','no-insurance','bounty-hunter','ironman-contract','mortgage-the-future','all-in','tax-season','advance-payment'].includes(roll.sliceId))return fail('Choose an available Risk reward or Cash Out before committing.');}
 if(c.command==='claim'&&roll.gateId==='risk'&&!roll.riskMode)return fail('Choose the reward or Cash Out first.');
 try{if(c.command==='claim'&&roll.gateId==='token'&&roll.sliceId==='token-contract')contract=require('./victory-road-token-contract').quote(roll,c.choices);if(c.command==='choose-risk'&&c.choices[0].mode==='draft')tokenDraft=require('./victory-road-token-draft').draw({...roll,riskMode:'draft'});if(c.command==='draw-token-draft')tokenDraft=require('./victory-road-token-draft').draw(roll);if(c.command==='claim'&&require('./victory-road-token-draft').supported(roll))tokenChoices=require('./victory-road-token-draft').choices(roll,c.choices);}catch(error){return fail(error.message);}
 const freeRecovery=c.command==='claim'&&roll.gateId==='sanctuary'&&roll.sliceId==='full-recovery'&&!require('./victory-road-full-recovery').eligible(game.state,c.playerId);
 if(freeRecovery&&(!roll.sliceAcceptedAt||c.choices!==undefined))return fail('Accept Full Recovery first; no target choices are needed.');
 let development,routeChange,pokemonChange,pokemonBatch,cityAward;
 try{if(c.command==='claim'&&city.supported(roll))cityAward=city.apply(game.state,roll,c.choices,now);}catch(error){return fail(error.message);}
 try{if(c.command==='draw-pokemon')pokemonBatch=['experimentation','move-draft','ability-draft'].includes(roll.sliceId)?require('./victory-road-experimentation').prepare(game.state,roll,c.choices):pokemonRewards.draw(game.state,roll);if(c.command==='claim'&&missingPiece.supported(roll))pokemonChange=missingPiece.grant(game.state,roll,c.choices,now);if(c.command==='claim'&&pokemonRewards.supported(roll)&&!['experimentation','move-draft','ability-draft'].includes(roll.sliceId)&&!routeChoices.supported(roll))pokemonChange=pokemonRewards.grant(game.state,roll,c.choices,now);}catch(error){return fail(error.message);}
 try{if(c.command==='reveal-route')routeChange=discovery.reveal(game.state,roll,c.choices,now);
 if(c.command==='claim'&&discovery.supported(roll))routeChange=discovery.acquire(game.state,roll,c.choices,priorGrant.discoveryPatch,now);}catch(error){return fail(error.message);}
 const hostile=c.command==='claim'&&(require('./victory-road-great-reset').supported(roll)||require('./victory-road-perk-shuffle').supported(roll)||require('./victory-road-class-shuffle').supported(roll)||require('./victory-road-new-world-order').supported(roll)||require('./victory-road-tax-season').supported(roll)&&roll.riskMode==='reward'||require('./victory-road-bluntmons').supported(roll)||roll.gateId==='control'||require('./victory-road-new-tricks').supported(roll)||require('./victory-road-roster-roulette').supported(roll)||require('./victory-road-waiver').supported(roll)||require('./victory-road-chairs').supported(roll)||require('./victory-road-loan-shark').supported(roll)||require('./victory-road-takeover').supported(roll)||require('./victory-road-end-road').supported(roll)||require('./victory-road-forced-trade').supported(roll)||require('./victory-road-loadout').supported(roll))&&['the-great-reset','perk-shuffle','class-shuffle','identity-crisis','new-world-order','tax-season','restriction-order','the-smog-thickens','wicked-blow','surging-strikes','incinerate','asset-seizure','new-tricks','no-escape','total-embargo','rebrand','loadout-reroll','perk-rebrand','forced-trade','end-of-the-road','hostile-takeover','loan-shark','musical-chairs','roster-roulette','waiver-claim','bluntmons','monotype','type-clause'].includes(roll.sliceId)&&(['the-great-reset','perk-shuffle','class-shuffle','identity-crisis','new-world-order','tax-season','new-tricks','forced-trade','end-of-the-road','hostile-takeover','loan-shark','musical-chairs','roster-roulette','waiver-claim','bluntmons','monotype','type-clause'].includes(roll.sliceId)||c.choices?.length>0);
 if(c.command==='claim'&&!shelterResolution?.negated&&!freeRecovery&&!hostile&&roll.sliceId!=='perk-ascension'&&training.supported(roll)&&!tokenChoices){try{development=training.apply(game,roll,c.choices,now);}catch(error){return fail(error.message);}}
 const next={...game,state:{...game.state,players:game.state.players.map(row=>row.id===p.id?{...row,inventory:[...(row.inventory||[])]}:row),log:[...(game.state.log||[])]},victoryRoad:{...ledger,rolls:ledger.rolls.map(r=>r.id===roll.id?{...r}:r),grants:[...(ledger.grants||[])],rewardReceipts:[...(ledger.rewardReceipts||[])]}};
 const saved=next.victoryRoad.rolls.find(r=>r.id===roll.id),target=next.state.players.find(p=>p.id===c.playerId),id=randomUUID();
 if(donorReward&&development?.releasedPokemonId&&!shelterResolution){
  const donor=game.state.pokemonRecords.find(p=>p.id===development.releasedPokemonId);
  const continuation={masteryRollId:roll.id,userId,choices:structuredClone(c.choices)};
  const shelter=require('./class-shelter-release');
  if(shelter.canOffer(game.state,donor)){
   const pending=structuredClone(next);
   if(shelter.open(pending,{command:roll.sliceId,requestId:c.requestId},donor,userId,identity,now,continuation)){
    pending.version=game.version;
    return {ok:true,game:pending};
   }
  }
 }
 if(shelterResolution?.negated){
  next.victoryRoad.grants.push({id,rollId:roll.id,playerId:p.id,items:[],negatedBy:shelterResolution.eventId,at:now});
  saved.rewardStatus='completed';
  if(!saved.shiny||saved.shinyStatus==='completed')saved.stage='completed';
 }else if(c.command==='choose-risk'){saved.riskMode=c.choices[0].mode;saved.riskChosenAt=now;if(tokenDraft){saved.tokenDraft=tokenDraft;saved.tokenDraftRevision=1;next.victoryRoad.events=[...ledger.events,{id,type:'victory-road-token-draft-drawn',rollId:roll.id,playerId:p.id,createdAt:now}];}
 }else if(hostile){try{
   require('./victory-road-hostile-response').open(next,roll.id,c.choices,'vr-hostile:'+id,now,dirty);
   if(infamy)require('./class-rival-infamy').commit(next.state,infamy);
 }catch(error){return fail(error.message);}
 }else if(freeRecovery){try{require('./victory-road-full-recovery').freeReroll(next,roll,now);}catch(error){return fail(error.message);}
 }else if(cityAward){next.state.temporaryActionGrants=cityAward.state.temporaryActionGrants;next.victoryRoad.grants.push({id,rollId:roll.id,playerId:p.id,items:[],cityGrant:cityAward.grant,at:now});saved.rewardStatus='completed';if(!saved.shiny||saved.shinyStatus==='completed')saved.stage='completed';
 }else if(contract){const items=contract.ids.map(catalogId=>require('./token-inventory-grant').grant(next.state,{playerId:p.id,catalogId,sourceId:roll.id},now));next.victoryRoad.grants.push({id,rollId:roll.id,playerId:p.id,items:structuredClone(items),contractCredit:contract.credit,choices:structuredClone(c.choices),at:now});saved.rewardStatus='completed';if(!saved.shiny||saved.shinyStatus==='completed')saved.stage='completed';
 }else if(tokenDraft){saved.tokenDraft=tokenDraft;saved.tokenDraftRevision=1;next.victoryRoad.events=[...ledger.events,{id,type:'victory-road-token-draft-drawn',rollId:roll.id,playerId:p.id,createdAt:now}];
 }else if(tokenChoices){const items=tokenChoices.map(catalogId=>require('./token-inventory-grant').grant(next.state,{playerId:p.id,catalogId,sourceId:roll.id},now));next.victoryRoad.grants.push({id,rollId:roll.id,playerId:p.id,items:structuredClone(items),at:now});saved.rewardStatus='completed';if(!saved.shiny||saved.shinyStatus==='completed')saved.stage='completed';
 }else if(choiceChange){
  if(choiceChange.state)next.state={...choiceChange.state,log:next.state.log};
  if(choiceDrawReplay)next.fightingDrawReplay=choiceDrawReplay;
  if(flock){
   const trigger=choiceChange.patches.find(p=>p.pokemon&&require('./class-typed-acquisition-pool').matchesType(p.pokemon.currentSpecies||p.pokemon.name,'Flying'));
   if(!trigger)return fail('Select a Flying-type Pokémon to use Flock Bonus.');
   try{
    if(compare)rolls.enqueueFlock(next,queue,trigger.pokemon,'victory-road:'+roll.id,'vr-discovery:'+roll.id);
    else awardFlock(next,choiceChange.patches.at(-1),roll,'vr-discovery:',now,trigger);
   }catch(error){return fail(error.message);}
  }
  if(queue.length){
   // Commit all selected residents first. Each retained bonus then updates
   // duplicate exclusions for the next, with Flock Bonus last.
   const awards=[];
   try{bonusOffer=rolls.start(next,queue,now,awards);}catch(error){return fail(error.message);}
   const last=choiceChange.patches.at(-1);
   for(const bonus of awards){
    last[bonus.useKey?'flockBonus':'fightingDraw']=bonus;
    last.bounty=[...(last.bounty||[]),...bonus.payments];
   }
  }
  if(c.command==='prepare-swarm'){saved.pokemonBatch=choiceChange.batch;saved.pokemonRevision=1;next.victoryRoad.events=[...ledger.events,{id,type:'victory-road-pokemon-drawn',rollId:roll.id,playerId:p.id,createdAt:now}];}
  else if(c.command==='reveal-radar'){saved.radar=choiceChange.radar;saved.routeChoicePatches=choiceChange.patches;}
  else {saved.routeChoicesUndone=false;saved.routeChoiceSelection=structuredClone(c.choices);next.victoryRoad.grants.push({id,rollId:roll.id,playerId:p.id,items:[],routeChoicePatches:choiceChange.patches,at:now});saved.rewardStatus='completed';if(!saved.shiny||saved.shinyStatus==='completed')saved.stage='completed';}
 }else if(c.command==='claim'&&['roll-a-perk','perk-ascension'].includes(roll.sliceId)){
  const ascension=roll.sliceId==='perk-ascension';if(ascension&&(!roll.sliceAcceptedAt||!Array.isArray(c.choices)||c.choices.length!==1||Object.keys(c.choices[0]||{}).join()!=='perkKey'||typeof c.choices[0].perkKey!=='string'))return fail('Choose one permanent Perk to ascend.');
  let patch=(ledger.grants||[]).find(g=>g.rollId===roll.id&&g.perkOfferPatch)?.perkOfferPatch;
  if(patch){if(!equal(game.state.perkSystem,patch.before)||!equal(p.perks||[],patch.perksBefore)||ascension&&patch.perkKey!==c.choices[0].perkKey)return fail('Restore the earlier Perk state before reclaiming this offer.');}
  else {try{const result=require('./perk-acquisition').createEngine().rewardOffer(game.state,p.id,roll.id,now,ascension?c.choices[0].perkKey:undefined);patch={perksBefore:structuredClone(p.perks||[]),perksAfter:structuredClone(result.state.players.find(row=>row.id===p.id).perks||[]),perkKey:ascension?c.choices[0].perkKey:null,before:structuredClone(game.state.perkSystem),after:structuredClone(result.state.perkSystem),offerId:result.roll.rollId};}catch(error){return fail(error.message);}}
  next.state.perkSystem=structuredClone(patch.after);target.perks=structuredClone(patch.perksAfter);
  if(ascension&&require('./perk-goated').links(game.state).some(a=>a.id===patch.perkKey)){
   const beforeLoss={...next.state};
   require('./perk-goated').lost(game.state,next.state,roll.id,now);
   patch={...patch,linkLoss:require('./victory-road-all-in-consequences').diff(beforeLoss,next.state)};
  }
  next.victoryRoad.grants.push({id,rollId:roll.id,playerId:p.id,items:[],perkOfferPatch:patch,at:now});saved.rewardStatus='completed';if(!saved.shiny||saved.shinyStatus==='completed')saved.stage='completed';
 }else if(c.command==='draw-pokemon'){saved.pokemonBatch=pokemonBatch;saved.pokemonRevision=1;next.victoryRoad.events=[...ledger.events,{id,type:'victory-road-pokemon-drawn',rollId:roll.id,playerId:p.id,createdAt:now}];
 }else if(pokemonChange){saved.pokemonSelectionId=pokemonChange.patch.pokemon.acquiredSpeciesName;next.state={...pokemonChange.state,log:next.state.log};
  if(next.state.lingeringStatuses?.some(status=>status.isCurse&&status.status==='active') || require('./modifier-action-rules').active(next.state).some(row=>['type-bounty','discovery-bonus','catch-release'].includes(row.modifierId))){
   next.state.players=next.state.players.map(player=>player.id===p.id?{...player}:player);
   next.state.moneyLedger=[...(next.state.moneyLedger||[])];
   const bounty=require('./modifier-acquisition-rewards').awardRosterEntry(next.state,next.state.players.find(player=>player.id===p.id),next.state.pokemonRecords.find(row=>row.id===pokemonChange.patch.pokemon.id),'vr-pokemon:'+roll.id,now);
   pokemonChange.patch.pokemon=structuredClone(next.state.pokemonRecords.find(row=>row.id===pokemonChange.patch.pokemon.id));
   if(bounty.length)pokemonChange.patch.bounty=bounty;
  }
  try{
   bonusOffer=awardDiscoveryBonuses(next,pokemonChange.patch,roll,'vr-pokemon:',now,flock);
  }catch(error){return fail(error.message);}
  next.victoryRoad.grants.push({id,rollId:roll.id,playerId:p.id,items:[],pokemonPatch:pokemonChange.patch,at:now});saved.rewardStatus='completed';if(!saved.shiny||saved.shinyStatus==='completed')saved.stage='completed';
 }else if(routeChange){
  next.state={...routeChange.state,log:next.state.log};
  if(routeChange.patch.pokemon){try{
   bonusOffer=awardDiscoveryBonuses(next,routeChange.patch,roll,'vr-discovery:',now,flock);
  }catch(error){return fail(error.message);}}
  if(c.command==='reveal-route'){saved.discovery=routeChange.discovery;saved.discoveryActive=true;next.victoryRoad.grants.push({id,rollId:roll.id,playerId:p.id,items:[],discoveryPatch:routeChange.patch,discoveryPending:['uncharted-territory','deep-expedition'].includes(roll.sliceId),at:now});}
  else next.victoryRoad.grants=next.victoryRoad.grants.map(g=>g.id===priorGrant.id?{...g,discoveryPatch:routeChange.patch,discoveryPending:false}:g);
  if(roll.sliceId==='survey-team'||c.command==='claim'){saved.rewardStatus='completed';if(!saved.shiny||saved.shinyStatus==='completed')saved.stage='completed';}
 }else if(c.command==='draw-candies'){
  saved.candyBatch=require('./victory-road-candy').draw();saved.candyRevision=1;next.victoryRoad.events=[...ledger.events,{id,type:'victory-road-candies-drawn',rollId:roll.id,playerId:p.id,createdAt:now}];
 }else if(c.command==='claim'&&roll.sliceId==='candy-jar'){
  const earlier=(ledger.grants||[]).find(g=>g.rollId===roll.id);
  const items=require('./victory-road-candy').grant(next.state,p.id,saved.candyBatch,roll.id,earlier?grantItems(earlier):[],now);
  next.victoryRoad.grants.push({id,rollId:roll.id,playerId:p.id,items:structuredClone(items),at:now});saved.rewardStatus='completed';if(!saved.shiny||saved.shinyStatus==='completed')saved.stage='completed';
 }else if(c.command==='claim'&&development){
  if(development.patch.classAccess){next.state.doubleMajor=development.state.doubleMajor;if(development.patch.classAccess.perkCopy){next.state.players=development.state.players;next.state.perkSystem=development.state.perkSystem;}}
  if(development.patch.promotion){next.state.players=development.state.players;next.state.moneyLedger=development.state.moneyLedger;next.state.classStateByPlayerId=development.state.classStateByPlayerId;next.state.classChangeRecords=development.state.classChangeRecords;
   const continuation=development.patch.promotion.continuation;
   if(continuation){next.state.classAcquisitions=development.state.classAcquisitions;next.state.interactionEvents=development.state.interactionEvents;next.state.liveTable=development.state.liveTable;
    if(continuation.event)next.activity=[structuredClone(continuation.event),...(next.activity||[])];const s=continuation.session;
    next.rebrandOrigins={...(next.rebrandOrigins||{}),[s.id]:{sourceEventId:roll.id,controllerPlayerId:s.controllerPlayerId,targetPlayerId:s.targetPlayerId,promotionRollId:roll.id}};
   }
  }
  if(development.patch.advancePayment||development.patch.riskCash||development.patch.riskChallenge)next.state.moneyLedger=development.state.moneyLedger;
  if(development.patch.ceasefire){next.state.modifierInstances=development.state.modifierInstances;next.state.moneyLedger=development.state.moneyLedger;}
  if(development.patch.riskContract?.badge)target.badgePoints=development.patch.riskContract.badge.after;
  if(development.patch.payment)target.balance=development.patch.payment.after;
  next.state.pokemonRecords=development.state.pokemonRecords;next.state.lingeringStatuses=development.state.lingeringStatuses;
  if(development.patch.fullRecovery){if(development.patch.fullRecovery.nerfPlayerId)target.nerfs=development.state.players.find(p=>p.id===target.id).nerfs;next.state.globalPokemonRules=development.state.globalPokemonRules;next.state.privateEffectRecords=development.state.privateEffectRecords;}
  if(development.patch.jailbreak){next.state.globalPokemonRules=development.state.globalPokemonRules;next.state.banlistHistory=development.state.banlistHistory;}
  if(development.patch.rosterPlayerId)require('./team-rule-context').syncOwnershipLists(next.state,development.patch.rosterPlayerId);
  const grant={id,rollId:roll.id,playerId:p.id,items:[],trainingPatch:development.patch,choices:structuredClone(c.choices),at:now};
  if(roll.gateId==='training'||roll.gateId==='mastery'||development.patch.riskContract||roll.sliceId==='blood-price'){
   const applications=development.patch.after.flatMap(pokemon=>{
    const old=development.patch.before.find(row=>row.id===pokemon.id);
    return (pokemon.effectBuffs||[]).filter(b=>b.sourceEffectId===roll.id&&b.status==='active'&&!old?.effectBuffs?.some(prior=>prior.id===b.id))
      .map(buff=>({buff,pokemonId:pokemon.id,effectName:buff.sourceName,applicationId:roll.id}));
   });
   try{
    const patch=taxCollector.collect(next,applications,now);
    require('./class-copy-customization').capture(next,applications.map(application=>({...application,playerId:p.id})),now);
    require('./trainer-coin-progress').captureCustomizationDecision(next.state,grant,applications,now);
    if(patch)grant.taxCollector=patch;
   }catch(error){return fail(error.message);}
  }
  next.victoryRoad.grants.push(grant);saved.rewardStatus='completed';if(!saved.shiny||saved.shinyStatus==='completed')saved.stage='completed';
 }else if(c.command==='claim'&&roll.sliceId==='witness-protection'){
  let award;try{award=witness.apply(next.state,roll,now);}catch(error){return fail(error.message);}
  next.state=award.state;next.victoryRoad.grants.push({id,rollId:roll.id,playerId:p.id,items:[],witness:structuredClone(award.effect),at:now});saved.rewardStatus='completed';if(!saved.shiny||saved.shinyStatus==='completed')saved.stage='completed';
 }else if(c.command==='claim'&&roll.sliceId==='guardian-angel'){
  let award;try{award=guardian.apply(next.state,roll,now);}catch(error){return fail(error.message);}
  next.state=award.state;next.victoryRoad.grants.push({id,rollId:roll.id,playerId:p.id,items:[],guardian:structuredClone(award.effect),at:now});saved.rewardStatus='completed';if(!saved.shiny||saved.shinyStatus==='completed')saved.stage='completed';
 }else if(c.command==='claim'&&roll.sliceId==='insurance-policy'){
  let award;try{award=insurance.apply(next.state,roll,now);}catch(error){return fail(error.message);}
  next.state=award.state;next.victoryRoad.grants.push({id,rollId:roll.id,playerId:p.id,items:[],insurance:structuredClone(award.effect),at:now});saved.rewardStatus='completed';if(!saved.shiny||saved.shinyStatus==='completed')saved.stage='completed';
 }else if(c.command==='claim'&&gameMaster.supported(roll)){
  let award;try{award=gameMaster.apply(next.state,roll,c.choices,now);}catch(error){return fail(error.message);}
  next.state=award.state;next.victoryRoad.grants.push({id,rollId:roll.id,playerId:p.id,items:[],gameMaster:award.effect,gameMasterCityGrants:award.cityGrants,at:now});saved.rewardStatus='completed';if(!saved.shiny||saved.shinyStatus==='completed')saved.stage='completed';
 }else if(c.command==='claim'&&['headstart','fast-track'].includes(roll.sliceId)){
  let award;try{award=headstart.apply(next.state,roll,now);}catch(error){return fail(error.message);}
  next.state=award.state;next.victoryRoad.grants.push({id,rollId:roll.id,playerId:p.id,items:[],headstart:award.effect,at:now});saved.rewardStatus='completed';if(!saved.shiny||saved.shinyStatus==='completed')saved.stage='completed';
 }else if(c.command==='claim'&&roll.gateId==='token'){
  require('./victory-road-token-wheel').validate(roll);
  const ids=['double-draw','triple-draw'].includes(roll.sliceId)?[]:roll.sliceId==='ditto-duo'?['ditto-token','ditto-token']:[roll.tokenWheel.landing.tokenId];
  const items=ids.map(catalogId=>require('./token-inventory-grant').grant(next.state,{playerId:p.id,catalogId,sourceId:roll.id},now));
  next.victoryRoad.grants.push({id,rollId:roll.id,playerId:p.id,items:structuredClone(items),at:now});saved.rewardStatus='completed';if(!saved.shiny||saved.shinyStatus==='completed')saved.stage='completed';
 }else if(c.command==='claim') {
  const earlier=next.victoryRoad.grants.find(g=>g.rollId===roll.id);
  const explorer=roll.gateId==='discovery'&&roll.sliceId==='route-explorer',pack=roll.gateId==='training',controlPack=roll.gateId==='control'&&roll.sliceId==='control-package',catalogIds=controlPack?['extra-ban-token','unban-token']:explorer?Array(3).fill('extra-encounter-token'):pack?['extra-encounter-token','reroll-token','reroll-token']:['rebrand'];
  const oldItems=earlier?grantItems(earlier):[];
  const items=catalogIds.map((catalogId,index)=>require('./token-inventory-grant').grant(next.state,{playerId:p.id,catalogId,sourceId:roll.id,...(oldItems[index]?{inventoryId:oldItems[index].id}:{})},now));
  const badgeChange=pack?{existed:Object.hasOwn(p,'badgePoints'),before:p.badgePoints,after:Number(p.badgePoints||0)+1}:null;
  if(pack){if(!Number.isSafeInteger(badgeChange.after)||badgeChange.after<1)return fail('The Badge balance needs correction.');target.badgePoints=badgeChange.after;}
  next.victoryRoad.grants.push({id,rollId:roll.id,playerId:p.id,...(pack||explorer||controlPack?{items:structuredClone(items),badgeChange}:{item:structuredClone(items[0])}),at:now});saved.rewardStatus='completed';
  if(!saved.shiny||saved.shinyStatus==='completed')saved.stage='completed';
 }else if(c.command==='undo-reward') {
  const ids=new Set(grantItems(priorGrant).map(i=>i.id));target.inventory=target.inventory.filter(i=>!ids.has(i.id));
  if(priorGrant.perkOfferPatch?.linkLoss)next.state=require('./victory-road-all-in-consequences').reverse(next.state,priorGrant.perkOfferPatch.linkLoss);
  if(priorGrant.perkOfferPatch){next.state.players.find(row=>row.id===p.id).perks=structuredClone(priorGrant.perkOfferPatch.perksBefore);if(priorGrant.perkOfferPatch.before===undefined)delete next.state.perkSystem;else next.state.perkSystem=structuredClone(priorGrant.perkOfferPatch.before);}
  if(priorGrant.badgeChange){if(priorGrant.badgeChange.existed)target.badgePoints=priorGrant.badgeChange.before;else delete target.badgePoints;}
  if(priorGrant.routeChoicePatches){next.state=routeChoices.undo(next.state,priorGrant.routeChoicePatches);saved.routeChoicesUndone=true;}
  if(priorGrant.pokemonPatch){
   next.state=pokemonRewards.undo(next.state,priorGrant.pokemonPatch);
   require('./modifier-acquisition-rewards').reverse(next.state,priorGrant.pokemonPatch.bounty);
  }
  const flockPatch=grantFlockPatch(priorGrant);
  if(flockPatch){next.flockBonusUses={...next.flockBonusUses};delete next.flockBonusUses[flockPatch.useKey];}
  if(priorGrant.discoveryPatch){next.state=discovery.undo(next.state,priorGrant.discoveryPatch);saved.discoveryActive=false;}
  if(priorGrant.cityGrant)next.state.temporaryActionGrants=(next.state.temporaryActionGrants||[]).filter(g=>g.id!==priorGrant.cityGrant.id);
  if(priorGrant.witness)next.state.lingeringStatuses=(next.state.lingeringStatuses||[]).filter(s=>s.id!==priorGrant.witness.id);
  if(priorGrant.guardian)next.state.lingeringStatuses=(next.state.lingeringStatuses||[]).filter(s=>s.id!==priorGrant.guardian.id);
  if(priorGrant.insurance)next.state.lingeringStatuses=(next.state.lingeringStatuses||[]).filter(s=>s.id!==priorGrant.insurance.id);
  if(priorGrant.gameMaster)next.state.lingeringStatuses=(next.state.lingeringStatuses||[]).filter(s=>s.id!==priorGrant.gameMaster.id);
  if(priorGrant.gameMasterCityGrants){const ids=new Set(priorGrant.gameMasterCityGrants.map(g=>g.id));next.state.temporaryActionGrants=(next.state.temporaryActionGrants||[]).filter(g=>!ids.has(g.id));}
  if(priorGrant.headstart)next.state.lingeringStatuses=(next.state.lingeringStatuses||[]).filter(s=>s.id!==priorGrant.headstart.id);
  if(priorGrant.trainingPatch?.payment)target.balance=priorGrant.trainingPatch.payment.before;
  if(priorGrant.trainingPatch){next.state=training.reverse(next.state,priorGrant.trainingPatch);if(priorGrant.trainingPatch.rosterPlayerId)require('./team-rule-context').syncOwnershipLists(next.state,priorGrant.trainingPatch.rosterPlayerId);
   const continuation=priorGrant.trainingPatch.promotion?.continuation;if(continuation){next.activity=(next.activity||[]).filter(e=>e.id!==continuation.session.id);next.rebrandOrigins={...next.rebrandOrigins};delete next.rebrandOrigins[continuation.session.id];}
  }
  next.victoryRoad.grants=next.victoryRoad.grants.map(g=>g.id===priorGrant.id?{...g,reversedAt:now,reversedBy:userId}:g);
  saved.rewardStatus='pending';saved.stage='reward-pending';
 }else if(c.command==='choose-shiny') {
  saved.shinyStatus='completed';saved.shinyPokemonId=c.pokemonId||'';
  saved.shinyOutcome=candidates.length?'awarded':'forfeited-no-eligible-pokemon';
  saved.shinyConfirmedAt=now;
  if(candidates.length)next.state.pokemonRecords=game.state.pokemonRecords.map(row=>row.id===c.pokemonId?{...row,shiny:true,shinySourceId:roll.id}:row);
  if(saved.rewardStatus==='completed')saved.stage='completed';
 }else {
  next.state.pokemonRecords=(game.state.pokemonRecords||[]).map(row=>{
   if(row.id!==saved.shinyPokemonId)return row;
   const copy={...row};delete copy.shiny;delete copy.shinySourceId;return copy;
  });
  saved.shinyStatus='pending';saved.shinyPokemonId='';delete saved.shinyOutcome;delete saved.shinyConfirmedAt;saved.stage='reward-pending';
 }
 next.state.log.unshift({id:`vr-reward:${id}`,type:'victory-road-reward',action:'reward',category:'tokens',playerId:p.id,actorUserId:userId,rollId:roll.id,series:game.state.series,gym:game.state.gym,timestamp:now,item:c.command==='claim'?`${p.name} received a Rebrand Token from Victory Road.`:`Victory Road reward reversed; the same saved result is pending again.`,undoable:false});
 if(cityAward)next.state.log[0].item=`${p.name} received ${require('./temporary-action-runtime').catalogue[cityAward.grant.type]?.label||(cityAward.grant.type==='high-roller'?'High Roller':cityAward.grant.type==='ranger-contract'?'Ranger Contract':cityAward.grant.type==='graveyard-license'?'Graveyard License':cityAward.grant.type==='pokemon-center-platinum'?'Pokémon Center Platinum':cityAward.grant.type==='bulletin-board-insider'?'Bulletin Board Insider':cityAward.grant.type==='route-pass'?'Route Pass':cityAward.grant.type==='battle-frontier-vip'?'Battle Frontier VIP':'Department Store VIP')} beginning next Gym.`;
 if(routeChange)next.state.log[0].item=c.command==='reveal-route'?`${p.name} privately surveyed a Route.`:`${p.name} encountered ${routeChange.patch.pokemon.name} through ${roll.sliceId==='deep-expedition'?'Deep Expedition':'Uncharted Territory'}.${routeChange.patch.fightingDraw?` Fighting Draw: ${routeChange.patch.fightingDraw.pokemon.name}.`:''}`;

 if(choiceChange){const bonuses=(choiceChange.patches||[]).flatMap(p=>p.fightingDraw?[p.fightingDraw.pokemon.name]:[]);next.state.log[0].item=c.command==='claim'?`${p.name} completed ${roll.sliceId==='swarm'?'Swarm':'Type Radar'}.${bonuses.length?' Fighting Draw: '+bonuses.join(', ')+'.':''}`:`${p.name} prepared a private discovery reward.`;}
 const routeFlock=choiceChange?.patches?.find(p=>p.flockBonus)?.flockBonus;
 if(routeFlock)next.state.log[0].item+=' Flock Bonus: '+routeFlock.pokemon.name+'.';
 if(c.command==='draw-pokemon')next.state.log[0].item=`${p.name} generated a private Pokemon reward.`;
 if(pokemonChange)next.state.log[0].item=`${p.name} received ${pokemonChange.patch.pokemon.name} from Victory Road.${pokemonChange.patch.fightingDraw?` Fighting Draw: ${pokemonChange.patch.fightingDraw.pokemon.name}.`:''}`;
 const awardedFlock=(pokemonChange||routeChange)?.patch.flockBonus;
 if(awardedFlock)next.state.log[0].item+=' Flock Bonus: '+awardedFlock.pokemon.name+'.';
 if(c.command==='draw-token-draft')next.state.log[0].item=`${p.name} revealed ${require('./victory-road-token-draft').size(roll)} Token offers.`;
 if(contract)next.state.log[0].item=`${p.name} used ${contract.credit.spent.toLocaleString('en-US')} of Token Contract credit; ${contract.credit.discarded.toLocaleString('en-US')} expired.`;
 if(c.command==='claim'&&['double-draw','triple-draw'].includes(roll.sliceId))next.state.log[0].item=`${p.name} gained ${roll.sliceId==='double-draw'?'two':'three'} additional Token Gate spins.`;
 if(c.command==='claim'&&roll.sliceId==='ditto-duo')next.state.log[0].item=`${p.name} collected two Ditto Tokens.`;
 if(c.command==='claim'&&require('./victory-road-token-draft').supported(roll))next.state.log[0].item=`${p.name} collected ${require('./victory-road-token-draft').count(roll)} Token choices.`;
 if(c.command==='choose-risk')next.state.log[0].item=`${p.name} chose ${saved.riskMode==='cash'?'Cash Out: $6,000':saved.riskMode==='draft'?'Cash Out: three Token offers':roll.sliceId}; confirmation is pending.`;
 if(c.command==='draw-candies')next.state.log[0].item=`${p.name} drew a pending Candy Jar batch.`;
 if(c.command==='claim'&&roll.sliceId==='candy-jar')next.state.log[0].item=`${p.name} collected ten Candies from Candy Jar.`;
 if(c.command==='choose-shiny')next.state.log[0].item=candidates.length?`${p.name} made an Active Roster Pokémon Shiny.`:`${p.name}'s Shiny bonus expired: no eligible Active Roster Pokémon.`;
 if(c.command==='undo-shiny')next.state.log[0].item='Shiny confirmation reversed; the saved cosmetic bonus is pending again.';
 if(c.command==='claim'&&roll.sliceId==='route-explorer')next.state.log[0].item=`${p.name} received Route Explorer: 3 Extra Encounter Tokens.`;
 if(c.command==='claim'&&roll.sliceId==='starter-pack')next.state.log[0].item=`${p.name} received Starter Pack: 1 Badge, 1 Extra Encounter Token and 2 Rerolls.`;
 if(c.command==='claim'&&gameMaster.supported(roll))next.state.log[0].item=p.name+' received Game Master: next-Gym setup control and three Gyms of Master Access.';
 if(c.command==='claim'&&['headstart','fast-track'].includes(roll.sliceId))next.state.log[0].item=`${p.name} received ${roll.sliceId==='fast-track'?'Fast Track: +1 personal Natural Battle Tier next Gym':'Headstart: +1 Action for the next two Gyms'}.`;
 if(c.command==='claim'&&development)next.state.log[0].item=`${p.name} completed ${roll.gateId==='risk'?(roll.riskMode==='cash'?'Cash Out: $6,000':roll.sliceId==='advance-payment'?'Advance Payment':roll.sliceId==='bounty-hunter'?'Bounty Hunter':roll.sliceId==='ironman-contract'?'Ironman Contract':roll.sliceId==='blood-price'?'Blood Price':roll.sliceId==='devil-s-contract'?"Devil's Contract":'No Insurance'):roll.sliceId==='promotion'?'Promotion':roll.sliceId==='asset-seizure'?'Asset Seizure':roll.sliceId==='incinerate'?'Incinerate':roll.sliceId==='surging-strikes'?'Surging Strikes':roll.sliceId==='wicked-blow'?'Wicked Blow':roll.sliceId==='the-smog-thickens'?'The Smog Thickens':roll.sliceId==='restriction-order'?'Restriction Order':roll.sliceId==='ceasefire'?'Ceasefire: $4,000 and next-Gym protection':roll.sliceId==='full-recovery'?'Full Recovery':roll.sliceId==='jailbreak'?'Jailbreak':roll.sliceId==='masterpiece'?'Masterpiece':roll.sliceId==='tera-crown'?'Tera Crown':roll.sliceId==='dna-splice'?'DNA Splice':roll.sliceId==='stab-technique'?'STAB Technique':['experimentation','move-draft','ability-draft'].includes(roll.sliceId)?(roll.sliceId==='ability-draft'?'Ability Draft':roll.sliceId==='move-draft'?'Move Draft':'Experimentation'):roll.sliceId==='inheritance'?'Inheritance':roll.sliceId==='move-injection'?'Move Injection':roll.sliceId==='almost-any-ability'?'Almost Any Ability':roll.sliceId==='action-replay'?'Action Replay':roll.sliceId==='battle-certification'?'Battle Certification':roll.sliceId==='ace-pass'?'Ace Pass':roll.sliceId==='intensive-training'?'Intensive Training':roll.sliceId==='power-level'?'Power Level':roll.sliceId==='rare-candy-xl'?'Rare Candy XL':'Lake of Rage'}.`;
 if(c.command==='claim'&&['roll-a-perk','perk-ascension'].includes(roll.sliceId))next.state.log[0].item=p.name+(roll.sliceId==='perk-ascension'?' sacrificed a Perk for a three-choice upgrade offer.':' received a three-choice Perk offer from Victory Road.');
 if(freeRecovery)next.state.log[0].item=p.name+' received a free Sanctuary reroll: Full Recovery had no legal effect.';
 if(hostile)next.state.log[0].item=p.name+' confirmed '+require('./victory-road-hostile-response').rewardName(roll)+'; responses are open in the Live Referee.';
 if(infamy)tricks.record(next,saved,infamy);
 if(c.command==='claim'&&!freeRecovery&&!hostile)require('./victory-road-token-cascade').settle(next,roll,next.victoryRoad.grants.find(g=>g.id===id));
 if(shelterResolution?.negated)next.state.log[0].item='Rescue Shelter prevented the donor release. No development was awarded.';
 if(development?.releasedPokemonId){
  const offer=require('./perk-vulture').openForOwner(next,roll.id,p.id,development.releasedPokemonId,now);
  const grant=next.victoryRoad.grants.find(g=>g.id===id);
  if(offer)grant.vultureOffer=offer;
  const donor=game.state.pokemonRecords.find(record=>record.id===development.releasedPokemonId);
  require('./class-cold-storage').attach(next,grant,[donor],now);
 }
 if(c.command==='undo-reward')require('./victory-road-token-cascade').reverse(next,priorGrant.tokenQueuePatch);
 if(c.command==='claim'&&(roll.gateId==='discovery'||development?.patch?.promotion)){
  // A Route reveal and its eventual claim share the original grant.
  const grant=next.victoryRoad.grants.find(g=>g.rollId===roll.id&&!g.reversedAt);
  if(bonusOffer)bonusChoice.attach(next,grant,bonusOffer,now);
  require('./acquisition-history').record(game,next,roll.gateId==='discovery'?'discovery':'class-award',grant);
 }
 next.victoryRoad.rewardReceipts.push({requestId:c.requestId,userId,identity,at:now});return {ok:true,game:next};
}
function snapshotConflict(game,next,options={}) {
 if(!game.state)return '';
 const witnessConflict=witness.snapshotConflict(game,next);if(witnessConflict)return witnessConflict;
 const guardianConflict=guardian.snapshotConflict(game,next,options);if(guardianConflict)return guardianConflict;
 const insuranceConflict=insurance.snapshotConflict(game,next,options);if(insuranceConflict)return insuranceConflict;
 const masterConflict=gameMaster.snapshotConflict(game,next);if(masterConflict)return masterConflict;
 const headstartConflict=headstart.snapshotConflict(game,next);if(headstartConflict)return headstartConflict;
 const developmentConflict=training.snapshotConflict(game,next,options);if(developmentConflict)return developmentConflict;
 const vrPokemon=s=>(s.pokemonRecords||[]).filter(p=>p.acquisitionMetadata?.sourceType==='victory-road');
 if(!equal(vrPokemon(game.state),vrPokemon(next)))return 'Victory Road Pokemon changes require server commands.';
 const cosmetic=s=>(s.pokemonRecords||[]).filter(p=>p.shiny||p.shinySourceId).map(p=>({id:p.id,shiny:Boolean(p.shiny),source:p.shinySourceId||''})).sort((a,b)=>String(a.id).localeCompare(String(b.id)));
 if(!equal(cosmetic(game.state),cosmetic(next)))return 'Shiny awards must use the authoritative reward command.';
 const ids=new Set((game.victoryRoad?.grants||[]).flatMap(g=>grantItems(g).map(i=>i.id)));
 for(const grant of game.victoryRoad?.grants||[])if(grant.badgeChange&&!grant.reversedAt&&!equal(game.state.players.find(p=>p.id===grant.playerId)?.badgePoints,next.players?.find(p=>p.id===grant.playerId)?.badgePoints))return 'Badge rewards must use authoritative commands.';
 const resources=s=>(s.players||[]).flatMap(p=>(p.inventory||[]).filter(i=>ids.has(i.id)||i.sourceType==='victory-road').map(item=>({owner:p.id,item}))).sort((a,b)=>String(a.item.id).localeCompare(String(b.item.id)));
 if(!equal(resources(game.state),resources(next)))return 'Victory Road Tokens must use authoritative inventory commands.';
 const logs=s=>(s.log||[]).filter(r=>r.type==='victory-road-reward');
 const history=logs(game.state),updated=logs(next),decision=options.undoDecision;
 if(decision?.type==='undoVictoryRoadTargets'&&decision.status==='available'){
   const i=history.findIndex(row=>row.id===decision.id&&row.linkedEventId===decision.activityId&&row.rollId===decision.rollId&&!row.undone);
   // Only the host command supplies an undo decision. Permit the standard
   // correction stamp on that one entry and compare the entire retained log.
   if(i>=0&&updated[i]?.undone&&updated[i].undoneBy===authority.ownerId(game)&&updated[i].undoneAt)
     history[i]={...history[i],undone:true,undoneBy:updated[i].undoneBy,undoneAt:updated[i].undoneAt};
 }
 if(!equal(history,updated))return 'Victory Road reward history is server-owned.';
 return '';
}
module.exports={execute,hostCanConfirm,shinyCandidates,snapshotConflict};

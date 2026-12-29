'use strict';
const { isDeepStrictEqual: equal } = require('node:util');
const authority = require('./room-authority');
const catalog = require('./modifier-catalog.json');
const shop = require('./shop-data');
const teamRules = require('./server-team-rules');

const supported = new Set(['tm-giveaway','badge-grant','item-rental','move-tutor-day']);
const choiceModifiers = new Set(['item-rental','move-tutor-day']);
const key = state => `${state.series}:G${state.gym}`;
const phase = state => state.phaseState?.[key(state)]?.currentPhase || state.currentPhase;
const fail = (reason,status=409) => ({ok:false,reason,status});
const activeInstance = (game,gymKey,modifierId) => game.modifierEffectLedger?.instances.find(row=>row.gymKey===gymKey&&row.modifierId===modifierId&&row.status==='active');
const choose = (pool,random) => {
  const roll=random();
  if(!Number.isFinite(roll)||roll<0||roll>=1)throw Error('Invalid Gym Modifier RNG.');
  return {entry:pool[Math.floor(roll*pool.length)],roll};
};
function sample(pool,count,random) {
  const remaining=[...pool],out=[];
  while(out.length<count&&remaining.length){const {entry,roll}=choose(remaining,random);out.push({entry,roll});remaining.splice(remaining.indexOf(entry),1);}
  if(out.length!==count)throw Error('The Gym Modifier pool is too small.');
  return out;
}
const tmPool=()=>shop.tmShopData.filter(row=>!row.cannotPurchase&&!row.disabled);
const itemPool=()=>shop.itemShopData.filter(row=>!row.cannotPurchase&&!row.disabled);
function publicInstance(instance) {
  return {id:instance.id,instanceId:instance.id,modifierId:instance.modifierId,gymKey:instance.gymKey,source:instance.source,status:instance.status,
    activationOrder:instance.activationOrder,contributesToLoad:instance.contributesToLoad!==false,...(instance.parentInstanceId?{parentInstanceId:instance.parentInstanceId}:{}),parameters:structuredClone(instance.parameters||{}),completedPlayerIds:[...new Set([...(instance.usedPlayerIds||[]),...(instance.choices||[]).map(row=>row.playerId)])],
    ...(instance.awardedPlayerIds?{awardedPlayerIds:[...instance.awardedPlayerIds]}:{})};
}
function grantBadges(state,instance){
  const grants=state.players.map(player=>{
    const before=Number(player.badgePoints||0),after=before+1;
    if(!Number.isSafeInteger(before)||!Number.isSafeInteger(after))throw Error('Restore valid Badge Points before granting Badge Grant.');
    return {playerId:player.id,before,after,amount:1};
  });
  state.players=state.players.map((player,index)=>({...player,badgePoints:grants[index].after}));
  instance.grants=grants;
}
function inventoryRecord(product,instance,playerId,now,type,extra={}) {
  return {id:`${instance.id}:${playerId}`,catalogId:product.id,name:product.name,type,sourceType:'gym-modifier',sourceId:instance.id,
    tier:product.tier,price:product.price,originalPrice:product.price,description:product.description||'',acquiredAt:now,...extra};
}
function grantTms(state,instance,now,{random=Math.random,saved=[]}={}){
  const pool=tmPool();
  if(!pool.length)throw Error('TM Giveaway has no eligible TMs.');
  return state.players.map(player=>{
    const previous=saved.find(row=>row.playerId===player.id);
    const {entry,roll}=previous?{entry:pool.find(product=>product.id===previous.catalogId),roll:previous.roll}:choose(pool,random);
    if(!entry)throw Error('The retained TM result needs catalog reconciliation.');
    if(!Number.isFinite(roll)||roll<0||roll>=1)throw Error('Invalid Gym Modifier RNG.');
    const item=inventoryRecord(entry,instance,player.id,now,'TM',{moveType:entry.type||''});
    if(state.players.some(owner=>owner.inventory?.some(row=>row.id===item.id)))throw Error('This reward identity is already in inventory.');
    (player.inventory||=[]).push(item);
    return {playerId:player.id,inventoryId:item.id,catalogId:item.catalogId,roll};
  });
}
function tutorCandidates(state,playerId,pokemonId) {
  const player=state.players.find(row=>row.id===playerId),pokemon=state.pokemonRecords?.find(row=>row.id===pokemonId&&row.trainerId===playerId
    && (row.rosterType||'Active')==='Active'&&!['Released','Removed'].includes(row.status)&&!row.rental);
  if(!player||!pokemon)return [];
  const access=teamRules.createAccess(state);
  const existing=new Set(access.legalMoveOptionsForPokemon(pokemon,player,{pokemonRecord:pokemon}).map(row=>String(row.name).toLowerCase()));
  return access.tmMoveOptionsForPokemon(pokemon,player,{pokemonRecord:pokemon,includeUnavailable:true})
    .filter(row=>!existing.has(String(row.name).toLowerCase())).map(row=>row.name);
}
function execute(game,userId,body,{now,random=Math.random,selectedInstanceId}={}) {
  if(!userId)return fail('Sign in to use Gym Modifiers.',401);
  if(!['apply','choose','undo'].includes(body.command)||!supported.has(body.modifierId)||typeof body.requestId!=='string'||!body.requestId.trim()||body.requestId.length>160)return fail('Invalid Gym Modifier command.',400);
  const isHost=authority.ownerId(game)===userId;
  if(body.command!=='choose'&&!isHost)return fail('Only the host can manage controlled Gym Modifiers.',403);
  const state=game.state,ledger=game.modifierEffectLedger||{schemaVersion:1,instances:[],receipts:[],events:[]};
  if(ledger.schemaVersion!==1)return fail('Unsupported Gym Modifier effect ledger.');
  const fingerprint=JSON.stringify([body.command,body.gymKey,body.modifierId,body.playerId||'',body.optionId||'',body.pokemonId||'',body.moveName||'',...(selectedInstanceId?[selectedInstanceId]:[])]);
  const prior=ledger.receipts.find(row=>row.requestId===body.requestId);
  if(prior)return prior.userId===userId&&prior.fingerprint===fingerprint?{ok:true,duplicate:true,game}:fail('This request ID belongs to another command.');
  let selected;
  if(selectedInstanceId){try{selected=require('./opening-modifier-adapters').validate(game,selectedInstanceId,body.command);}catch(error){return fail(error.message);}}
  if(selected&&(selected.modifierId!==body.modifierId||selected.gymKey!==body.gymKey))return fail('Selected Modifier identity changed.');
  const choiceSource=body.command==='choose'&&activeInstance(game,body.gymKey,body.modifierId);
  const selectedChoice=choiceSource?.selectionId&&game.openingFlowLedger?.generation?.instances.some(row=>row.instanceId===choiceSource.selectionId&&row.modifierId===body.modifierId&&row.gymKey===body.gymKey&&row.status==='resolved');
  const echoedChoice=choiceSource?.source==='rule-echo'&&game.openingFlowLedger?.generation?.instances.some(row=>
    row.instanceId===choiceSource.id&&row.gymKey===body.gymKey&&row.modifierId===body.modifierId&&row.source==='rule-echo'&&row.status==='active');
  const rouletteChoice=choiceSource?.source==='modifier-roulette'&&state.modifierInstances?.some(row=>row.id===choiceSource.id
    &&row.gymKey===body.gymKey&&row.modifierId===body.modifierId&&row.source==='modifier-roulette'&&row.status==='active');
  if(!selected&&!selectedChoice&&!echoedChoice&&!rouletteChoice&&!state?.testingTools?.freeMode)return fail('Named Gym Modifier setup is available only in Demo Mode. Natural generation remains disabled.');
  if(!Number.isInteger(body.expectedVersion)||body.expectedVersion!==game.version)return fail('The game changed. Refresh before continuing.');
  if(body.gymKey!==key(state))return fail('This Gym Modifier belongs to another Gym.');
  const definition=catalog.entries.find(row=>row.id===body.modifierId);
  if(!definition||!['M3.2','M3.3'].includes(definition.implementationBatch))return fail('This development Modifier is unavailable.');
  if(Number(state.gym)<Number(definition.earliestGym||1)||Number(state.gym)>Number(definition.latestGym||9))return fail(`${definition.name} is not eligible at this Gym.`);
  const next=structuredClone(game),s=next.state;
  let instance=activeInstance(next,body.gymKey,body.modifierId);
  if(body.command==='undo'&&instance?.source==='modifier-roulette')return fail('Use Roulette correction to undo this Gym Modifier.');
  if(selected&&instance&&instance.id!==selected.instanceId)return fail('A different source already activated this Modifier.');
  const retained=selected&&ledger.instances.find(row=>row.id===selected.instanceId&&row.status==='undone');
  try {
    if(body.command==='apply') {
      if(phase(state)!=='start')throw Error('Stage Gym Modifiers during the current Gym opening.');
      if(instance||ledger.instances.some(row=>row.gymKey===body.gymKey&&row.modifierId===body.modifierId&&row.status!=='undone'))throw Error(`${definition.name} already exists for this Gym.`);
      instance={id:selected?.instanceId||`modifier:${body.gymKey}:${body.modifierId}`,modifierId:body.modifierId,gymKey:body.gymKey,series:state.series,gym:state.gym,
        ...(selected?{selectionId:selected.instanceId}:{}),source:selected?.source||'controlled-qa',status:'active',activationOrder:selected?.activationOrder||(state.modifierInstances||[]).length+1,rulesVersion:'2026-12-01',createdAt:now,parameters:{},grants:[],choices:[]};
      if(body.modifierId==='tm-giveaway')instance.grants=grantTms(s,instance,now,{random,saved:retained?.grants??[]});
      if(body.modifierId==='tm-giveaway')require('./perk-lucky-modifier').queue(next,instance,now);
      if(body.modifierId==='badge-grant')grantBadges(s,instance);
      if(body.modifierId==='item-rental'){
        if(retained?.parameters.pool){if(retained.parameters.pool.some(row=>!itemPool().some(p=>p.id===row.id)))throw Error('The retained rental pool needs catalog reconciliation.');instance.parameters.pool=structuredClone(retained.parameters.pool);}
        else instance.parameters.pool=sample(itemPool(),5,random).map(({entry,roll})=>({id:entry.id,name:entry.name,tier:entry.tier,roll}));
      }
      if(body.modifierId==='move-tutor-day')instance.parameters.opportunities=1;
    } else if(body.command==='choose') {
      if(!choiceModifiers.has(body.modifierId)||!instance)throw Error('This Modifier has no available player choice.');
      if(!authority.controlledTrainerIds(game,userId).includes(body.playerId))return fail('Only the Trainer account can make this choice.',403);
      if(!['start','action','battle'].includes(phase(state)))throw Error('This Gym Modifier choice is no longer available.');
      if(instance.usedPlayerIds?.includes(body.playerId)||instance.choices.some(row=>row.playerId===body.playerId))throw Error('This Trainer already used this Modifier opportunity.');
      const player=s.players.find(row=>row.id===body.playerId);if(!player)throw Error('Trainer not found.');
      if(next.serverLockedTeams?.[body.gymKey]?.includes(player.id)||s.battleTeams?.[body.gymKey]?.[player.id]?.locked)throw Error('Unlock the team before choosing this Modifier reward.');
      if(body.modifierId==='item-rental') {
        const option=instance.parameters.pool.find(row=>row.id===body.optionId),product=itemPool().find(row=>row.id===option?.id);if(!option||!product)throw Error('Choose an item from the saved rental pool.');
        const item=inventoryRecord(product,instance,player.id,now,'ITEM',{temporary:true,rental:true,expiresAtSeries:s.series,expiresAtGym:s.gym,expiresAtPhase:'battle-results'});
        (player.inventory||=[]).push(item);instance.choices.push({playerId:player.id,optionId:option.id,inventoryId:item.id});
      } else {
        const candidates=tutorCandidates(s,player.id,body.pokemonId);if(!candidates.some(name=>name.toLowerCase()===String(body.moveName).toLowerCase()))throw Error('Choose an owned Active Pokémon and a normally compatible unowned TM move.');
        const pokemon=s.pokemonRecords.find(row=>row.id===body.pokemonId),moveName=candidates.find(name=>name.toLowerCase()===String(body.moveName).toLowerCase());
        const buff={id:`${instance.id}:${player.id}`,type:'moveGrant',status:'active',sourceType:'gym-modifier',sourceEffectId:instance.id,sourceName:'Move Tutor Day',clearable:true,
          duration:'permanent',series:s.series,gym:s.gym,createdAt:now,mode:'specific-moves',moveNames:[moveName],pokemonRecordId:pokemon.id,sourceLabel:'Move Tutor Day',label:`Move Tutor Day: ${moveName}`};
        (pokemon.effectBuffs||=[]).push(buff);instance.choices.push({playerId:player.id,pokemonId:pokemon.id,moveName,buffId:buff.id});
        require('./trainer-coin-progress').captureCustomizationDecision(s,instance.choices.at(-1),[{pokemonId:pokemon.id,buff}],now);
      }
    } else {
      if(!instance)throw Error(`${definition.name} has no active instance to undo.`);
      require('./perk-lucky-modifier').restore(next,instance.id);
      for(const grant of instance.grants||[]) {
        const player=s.players.find(row=>row.id===grant.playerId);if(body.modifierId==='badge-grant'&&Number(player?.badgePoints)!==grant.after)throw Error('Later Badge changes depend on this grant. Undo them first.');
        if(grant.inventoryId&&!player?.inventory?.some(item=>item.id===grant.inventoryId))throw Error('A granted resource was used or moved. Undo dependent actions first.');
      }
      for(const choice of instance.choices||[]) {
        const player=s.players.find(row=>row.id===choice.playerId);
        if(choice.inventoryId&&!player?.inventory?.some(item=>item.id===choice.inventoryId))throw Error('A rental item is in use or missing. Undo dependent actions first.');
        if(choice.buffId&&!s.pokemonRecords.find(row=>row.id===choice.pokemonId)?.effectBuffs?.some(buff=>buff.id===choice.buffId))throw Error('The tutored Pokémon changed. Undo dependent actions first.');
      }
      for(const choice of [...(instance.choices||[])].reverse()){
        if(choice.taxCollector)require('./perk-tax-collector').reverse(next,choice.taxCollector);
      }
      for(const grant of instance.grants||[]){const player=s.players.find(row=>row.id===grant.playerId);if(grant.inventoryId)player.inventory=player.inventory.filter(item=>item.id!==grant.inventoryId);else if(body.modifierId==='badge-grant')player.badgePoints=grant.before;}
      for(const choice of instance.choices||[]){const player=s.players.find(row=>row.id===choice.playerId);if(choice.inventoryId)player.inventory=player.inventory.filter(item=>item.id!==choice.inventoryId);if(choice.buffId){const pokemon=s.pokemonRecords.find(row=>row.id===choice.pokemonId);pokemon.effectBuffs=pokemon.effectBuffs.filter(buff=>buff.id!==choice.buffId);}}
      instance={...instance,status:'undone',undoneAt:now};
    }
    if(body.command==='undo')require('./class-copy-customization').undoModifierChoices(next,instance.id);
    if(body.command==='choose')require('./class-copy-customization').modifierDecision(next,body,instance.id);
    const event={id:`modifier-audit:${body.requestId}`,type:'gym-modifier',command:body.command,instanceId:instance.id,modifierId:instance.modifierId,actorUserId:userId,playerId:body.playerId||'',timestamp:now,
      item:body.command==='choose'?`${s.players.find(row=>row.id===body.playerId)?.name} completed ${definition.name}.`:body.command==='undo'?`Host undid ${definition.name}.`:`${definition.name} activated.`};
    s.modifierInstances=[...(s.modifierInstances||[]).filter(row=>row.id!==instance.id),publicInstance(instance)];s.log=[event,...(s.log||[])];
    if(selected){next.openingFlowLedger.generation.instances.find(row=>row.instanceId===selected.instanceId).status=body.command==='undo'?'pending':'resolved';if(body.command==='undo')s.modifierInstances=s.modifierInstances.filter(row=>row.id!==instance.id);}
    next.modifierEffectLedger={...ledger,instances:[...ledger.instances.filter(row=>row.id!==instance.id),instance],receipts:[...ledger.receipts,{requestId:body.requestId,userId,fingerprint}],events:[...ledger.events,event]};
    if(body.command==='choose'&&body.modifierId==='move-tutor-day'){
      const choice=instance.choices.at(-1);
      const grant={playerId:choice.playerId,pokemonId:choice.pokemonId,effectName:definition.name,applicationId:choice.buffId};
      const patch=require('./perk-tax-collector').collect(next,[grant],now);
      if(patch)choice.taxCollector=patch;
    }
    return {ok:true,game:next};
  } catch(error){return fail(error.message);}
}
function settleAtPayout(game,now) {
  const gymKey=key(game.state),ledger=game.modifierEffectLedger||{instances:[]};
  const expiring=new Set(['badge-grant','item-rental','move-tutor-day','prize-money','hazard-pay','cost-of-living','sale-week','curse-bounty','knockout-bonus','curse-insurance',
    ...require('./modifier-facility-commands').supported]);
  const { settlesAtGymEnd } = require('./modifier-gym-end');
  const instances=ledger.instances.filter(row=>row.gymKey===gymKey&&row.status==='active'&&expiring.has(row.modifierId)&&!settlesAtGymEnd(row.modifierId));
  const canceledInjections=new Set(ledger.instances.filter(row=>row.gymKey===gymKey&&row.modifierId==='type-injection'
    &&row.status==='canceled'&&row.canceledBy==='modifier-roulette').map(row=>row.id));
  const earned=Object.entries(game.state.personalRouteInjections||{}).filter(([,choice])=>
    canceledInjections.has(choice.instanceId)||(choice.paid&&choice.gymKey===gymKey));
  if(!instances.length&&!earned.length)return {patch:null};
  const patch={gymKey,instances:[]};
  if(earned.length){
    patch.canceledInjections=Object.fromEntries(earned);
    for(const [id] of earned)delete game.state.personalRouteInjections[id];
  }
  for(const row of instances){const instance=structuredClone(row),entry={id:row.id,before:structuredClone(row),removed:[]};
    if(row.modifierId==='badge-grant')for(const grant of row.grants){const player=game.state.players.find(p=>p.id===grant.playerId);entry.removed.push({playerId:player.id,badgeBefore:player.badgePoints});player.badgePoints=Math.max(0,Number(player.badgePoints||0)-grant.amount);entry.removed.at(-1).badgeAfter=player.badgePoints;}
    if(row.modifierId==='item-rental')for(const choice of row.choices){const player=game.state.players.find(p=>p.id===choice.playerId),item=player.inventory?.find(i=>i.id===choice.inventoryId);if(item){entry.removed.push({playerId:player.id,item:structuredClone(item),index:player.inventory.indexOf(item)});player.inventory=player.inventory.filter(i=>i.id!==item.id);}}
    if(row.modifierId==='loaner-program')for(const [id,assignment] of Object.entries(game.state.loanerAssignments||{})){
      if(assignment.instanceId!==row.id)continue;
      entry.removed.push({loanerId:id,assignment:structuredClone(assignment)});
      delete game.state.loanerAssignments[id];
    }
    if(row.modifierId==='type-injection')for(const [id,assignment] of Object.entries(game.state.personalRouteInjections||{})){
      if(assignment.instanceId!==row.id)continue;
      entry.removed.push({injectionId:id,assignment:structuredClone(assignment)});
      delete game.state.personalRouteInjections[id];
    }
    if(row.modifierId==='native-season')require('./modifier-route-acquisition').swapSeason(game.state,row.season,true,entry.seasonalChanges={});
    if(row.modifierId==='restricted-list')entry.restrictions=require('./modifier-restricted-list').expire(game.state,row,now);
    instance.status='expired';instance.expiredAt=now;instance.expirationReason='Battle Payout';entry.after=structuredClone(instance);patch.instances.push(entry);
    ledger.instances[ledger.instances.findIndex(item=>item.id===row.id)]=instance;
    game.state.modifierInstances[game.state.modifierInstances.findIndex(item=>item.id===row.id)]=publicInstance(instance);
  }
  return {patch};
}
function payoutReason(game,patch){if(!patch)return '';
  if(Object.keys(patch.canceledInjections||{}).some(id=>Object.hasOwn(game.state.personalRouteInjections||{},id)))return 'Type Injection choices changed after payout.';
  for(const entry of patch.instances){if(!equal(game.modifierEffectLedger?.instances.find(row=>row.id===entry.id),entry.after))return 'Gym Modifier expiry changed after payout.';
  if(entry.restrictions?.some(change=>!equal(game.state.lingeringStatuses?.find(row=>row.id===change.id),change.after)))return 'Restricted List expiry changed after payout.';
}return '';}
function reversePayout(game,patch){if(!patch)return;
  if(patch.canceledInjections)Object.assign(game.state.personalRouteInjections||={},structuredClone(patch.canceledInjections));
  for(const entry of patch.instances){game.modifierEffectLedger.instances[game.modifierEffectLedger.instances.findIndex(row=>row.id===entry.id)]=structuredClone(entry.before);game.state.modifierInstances[game.state.modifierInstances.findIndex(row=>row.id===entry.id)]=publicInstance(entry.before);if(entry.before.modifierId==='native-season')require('./modifier-route-acquisition').swapSeason(game.state,entry.before.season,false,entry.seasonalChanges);
  if(entry.restrictions?.length)game.state.lingeringStatuses=game.state.lingeringStatuses.map(row=>entry.restrictions.find(change=>change.id===row.id)?.before||row);
  for(const removed of entry.removed){
  if(removed.item){const player=game.state.players.find(p=>p.id===removed.playerId);if(!player.inventory.some(i=>i.id===removed.item.id))player.inventory.splice(Math.min(removed.index,player.inventory.length),0,structuredClone(removed.item));}
  if(removed.loanerId)(game.state.loanerAssignments||={})[removed.loanerId]=structuredClone(removed.assignment);
  if(removed.injectionId)(game.state.personalRouteInjections||={})[removed.injectionId]=structuredClone(removed.assignment);
}}}
module.exports={execute,settleAtPayout,payoutReason,reversePayout,tutorCandidates,tmPool,itemPool,supported,grantBadges,grantTms,publicInstance};

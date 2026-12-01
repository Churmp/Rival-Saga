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
    activationOrder:instance.activationOrder,contributesToLoad:true,parameters:structuredClone(instance.parameters||{}),completedPlayerIds:(instance.choices||[]).map(row=>row.playerId),
    ...(instance.awardedPlayerIds?{awardedPlayerIds:[...instance.awardedPlayerIds]}:{})};
}
function inventoryRecord(product,instance,playerId,now,type,extra={}) {
  return {id:`${instance.id}:${playerId}`,catalogId:product.id,name:product.name,type,sourceType:'gym-modifier',sourceId:instance.id,
    tier:product.tier,price:product.price,originalPrice:product.price,description:product.description||'',acquiredAt:now,...extra};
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
function execute(game,userId,body,{now,random=Math.random}={}) {
  if(!userId)return fail('Sign in to use Gym Modifiers.',401);
  if(!['apply','choose','undo'].includes(body.command)||!supported.has(body.modifierId)||typeof body.requestId!=='string'||!body.requestId.trim()||body.requestId.length>160)return fail('Invalid Gym Modifier command.',400);
  const isHost=authority.ownerId(game)===userId;
  if(body.command!=='choose'&&!isHost)return fail('Only the host can manage controlled Gym Modifiers.',403);
  const state=game.state,ledger=game.modifierEffectLedger||{schemaVersion:1,instances:[],receipts:[],events:[]};
  if(ledger.schemaVersion!==1)return fail('Unsupported Gym Modifier effect ledger.');
  const fingerprint=JSON.stringify([body.command,body.gymKey,body.modifierId,body.playerId||'',body.optionId||'',body.pokemonId||'',body.moveName||'']);
  const prior=ledger.receipts.find(row=>row.requestId===body.requestId);
  if(prior)return prior.userId===userId&&prior.fingerprint===fingerprint?{ok:true,duplicate:true,game}:fail('This request ID belongs to another command.');
  if(!state?.testingTools?.freeMode)return fail('Named Gym Modifier setup is available only in Demo Mode. Natural generation remains disabled.');
  if(!Number.isInteger(body.expectedVersion)||body.expectedVersion!==game.version)return fail('The game changed. Refresh before continuing.');
  if(body.gymKey!==key(state))return fail('This Gym Modifier belongs to another Gym.');
  const definition=catalog.entries.find(row=>row.id===body.modifierId);
  if(!definition||!['M3.2','M3.3'].includes(definition.implementationBatch))return fail('This development Modifier is unavailable.');
  if(Number(state.gym)<Number(definition.earliestGym||1)||Number(state.gym)>Number(definition.latestGym||9))return fail(`${definition.name} is not eligible at this Gym.`);
  const next=structuredClone(game),s=next.state;
  let instance=activeInstance(game,body.gymKey,body.modifierId);
  try {
    if(body.command==='apply') {
      if(phase(state)!=='start')throw Error('Stage Gym Modifiers during the current Gym opening.');
      if(instance||ledger.instances.some(row=>row.gymKey===body.gymKey&&row.modifierId===body.modifierId&&row.status!=='undone'))throw Error(`${definition.name} already exists for this Gym.`);
      instance={id:`modifier:${body.gymKey}:${body.modifierId}`,modifierId:body.modifierId,gymKey:body.gymKey,series:state.series,gym:state.gym,
        source:'controlled-qa',status:'active',activationOrder:(state.modifierInstances||[]).length+1,rulesVersion:'2026-12-01',createdAt:now,parameters:{},grants:[],choices:[]};
      if(body.modifierId==='tm-giveaway')for(const player of s.players){const picked=choose(tmPool(),random),item=inventoryRecord(picked.entry,instance,player.id,now,'TM',{moveType:picked.entry.type||''});(player.inventory||=[]).push(item);instance.grants.push({playerId:player.id,inventoryId:item.id,catalogId:item.catalogId,roll:picked.roll});}
      if(body.modifierId==='badge-grant')for(const player of s.players){const before=Number(player.badgePoints||0);player.badgePoints=before+1;instance.grants.push({playerId:player.id,before,after:player.badgePoints,amount:1});}
      if(body.modifierId==='item-rental')instance.parameters.pool=sample(itemPool(),5,random).map(({entry,roll})=>({id:entry.id,name:entry.name,tier:entry.tier,roll}));
      if(body.modifierId==='move-tutor-day')instance.parameters.opportunities=1;
    } else if(body.command==='choose') {
      if(!choiceModifiers.has(body.modifierId)||!instance)throw Error('This Modifier has no available player choice.');
      if(!authority.controlledTrainerIds(game,userId).includes(body.playerId))return fail('Only the Trainer account can make this choice.',403);
      if(!['start','action','battle'].includes(phase(state)))throw Error('This Gym Modifier choice is no longer available.');
      if(instance.choices.some(row=>row.playerId===body.playerId))throw Error('This Trainer already used this Modifier opportunity.');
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
      }
    } else {
      if(!instance)throw Error(`${definition.name} has no active instance to undo.`);
      for(const grant of instance.grants||[]) {
        const player=s.players.find(row=>row.id===grant.playerId);if(body.modifierId==='badge-grant'&&Number(player?.badgePoints)!==grant.after)throw Error('Later Badge changes depend on this grant. Undo them first.');
        if(grant.inventoryId&&!player?.inventory?.some(item=>item.id===grant.inventoryId))throw Error('A granted resource was used or moved. Undo dependent actions first.');
      }
      for(const choice of instance.choices||[]) {
        const player=s.players.find(row=>row.id===choice.playerId);
        if(choice.inventoryId&&!player?.inventory?.some(item=>item.id===choice.inventoryId))throw Error('A rental item is in use or missing. Undo dependent actions first.');
        if(choice.buffId&&!s.pokemonRecords.find(row=>row.id===choice.pokemonId)?.effectBuffs?.some(buff=>buff.id===choice.buffId))throw Error('The tutored Pokémon changed. Undo dependent actions first.');
      }
      for(const grant of instance.grants||[]){const player=s.players.find(row=>row.id===grant.playerId);if(grant.inventoryId)player.inventory=player.inventory.filter(item=>item.id!==grant.inventoryId);else if(body.modifierId==='badge-grant')player.badgePoints=grant.before;}
      for(const choice of instance.choices||[]){const player=s.players.find(row=>row.id===choice.playerId);if(choice.inventoryId)player.inventory=player.inventory.filter(item=>item.id!==choice.inventoryId);if(choice.buffId){const pokemon=s.pokemonRecords.find(row=>row.id===choice.pokemonId);pokemon.effectBuffs=pokemon.effectBuffs.filter(buff=>buff.id!==choice.buffId);}}
      instance={...instance,status:'undone',undoneAt:now};
    }
    const event={id:`modifier-audit:${body.requestId}`,type:'gym-modifier',command:body.command,instanceId:instance.id,modifierId:instance.modifierId,actorUserId:userId,playerId:body.playerId||'',timestamp:now,
      item:body.command==='choose'?`${s.players.find(row=>row.id===body.playerId)?.name} completed ${definition.name}.`:body.command==='undo'?`Host undid ${definition.name}.`:`${definition.name} activated.`};
    s.modifierInstances=[...(s.modifierInstances||[]).filter(row=>row.id!==instance.id),publicInstance(instance)];s.log=[event,...(s.log||[])];
    next.modifierEffectLedger={...ledger,instances:[...ledger.instances.filter(row=>row.id!==instance.id),instance],receipts:[...ledger.receipts,{requestId:body.requestId,userId,fingerprint}],events:[...ledger.events,event]};
    return {ok:true,game:next};
  } catch(error){return fail(error.message);}
}
function settleAtPayout(game,now) {
  const gymKey=key(game.state),ledger=game.modifierEffectLedger;if(!ledger)return {patch:null};
  const expiring=new Set(['badge-grant','item-rental','prize-money','hazard-pay','cost-of-living','sale-week','curse-bounty','knockout-bonus','curse-insurance',
    'move-research-grant','ability-research-grant','frontier-vip','department-store-vip','center-subsidy','ranger-mobilization']);
  const instances=ledger.instances.filter(row=>row.gymKey===gymKey&&row.status==='active'&&expiring.has(row.modifierId));if(!instances.length)return {patch:null};
  const patch={gymKey,instances:[]};
  for(const row of instances){const instance=structuredClone(row),entry={id:row.id,before:structuredClone(row),removed:[]};
    if(row.modifierId==='badge-grant')for(const grant of row.grants){const player=game.state.players.find(p=>p.id===grant.playerId);entry.removed.push({playerId:player.id,badgeBefore:player.badgePoints});player.badgePoints=Math.max(0,Number(player.badgePoints||0)-grant.amount);entry.removed.at(-1).badgeAfter=player.badgePoints;}
    if(row.modifierId==='item-rental')for(const choice of row.choices){const player=game.state.players.find(p=>p.id===choice.playerId),item=player.inventory?.find(i=>i.id===choice.inventoryId);if(item){entry.removed.push({playerId:player.id,item:structuredClone(item),index:player.inventory.indexOf(item)});player.inventory=player.inventory.filter(i=>i.id!==item.id);}}
    instance.status='expired';instance.expiredAt=now;instance.expirationReason='Battle Payout';entry.after=structuredClone(instance);patch.instances.push(entry);
    ledger.instances[ledger.instances.findIndex(item=>item.id===row.id)]=instance;
    game.state.modifierInstances[game.state.modifierInstances.findIndex(item=>item.id===row.id)]=publicInstance(instance);
  }
  return {patch};
}
function payoutReason(game,patch){if(!patch)return '';for(const entry of patch.instances){if(!equal(game.modifierEffectLedger?.instances.find(row=>row.id===entry.id),entry.after))return 'Gym Modifier expiry changed after payout.';}return '';}
function reversePayout(game,patch){if(!patch)return;for(const entry of patch.instances){game.modifierEffectLedger.instances[game.modifierEffectLedger.instances.findIndex(row=>row.id===entry.id)]=structuredClone(entry.before);game.state.modifierInstances[game.state.modifierInstances.findIndex(row=>row.id===entry.id)]=publicInstance(entry.before);for(const removed of entry.removed)if(removed.item){const player=game.state.players.find(p=>p.id===removed.playerId);if(!player.inventory.some(i=>i.id===removed.item.id))player.inventory.splice(Math.min(removed.index,player.inventory.length),0,structuredClone(removed.item));}}}
module.exports={execute,settleAtPayout,payoutReason,reversePayout,tutorCandidates,tmPool,itemPool,supported};

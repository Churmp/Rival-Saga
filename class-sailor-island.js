'use strict';
const {randomInt,randomUUID}=require('node:crypto');
const {isDeepStrictEqual:equal}=require('node:util');
const {sailorPlates,syncOwnershipLists,selectionReferencesPokemon}=require('./team-rule-context');
const forms=require('./team-form-rules');
const typed=require('./class-typed-acquisition-pool');
const cache=require('./class-sailor-cache');
const timing=require('./provisional-declaration-runtime');
const sourceType='sailor-treasure-island',label='Treasure Island';
const ability='sailor.treasure-island';
const types=new Map(Object.entries(sailorPlates).map(([type,name])=>[name,type]));
const current=(s,d)=>d.series===s.series&&Number(d.gym)===Number(s.gym);
const player=(s,id)=>s.players.find(p=>p.id===id);
function plates(s,id){
  const counts=new Map();
  for(const p of s.players)for(const item of p.inventory||[])counts.set(item.id,(counts.get(item.id)||0)+1);
  return (player(s,id)?.inventory||[]).filter(item=>item.id&&counts.get(item.id)===1&&item.type==='ITEM'&&
    types.has(item.name)&&!item.rental&&!item.reserved&&!item.consumed&&item.status!=='unavailable'&&Number.isSafeInteger(item.quantity??1)&&
    require('./fully-paralyzed-access').availableQuantity(s,id,item)>0)
    .map(item=>({id:item.id,name:item.name,type:types.get(item.name)}));
}
function materials(s,id,ids){
  if(!Array.isArray(ids)||ids.length!==3||new Set(ids).size!==3)throw Error('Choose three different Plates.');
  const owned=plates(s,id),chosen=ids.map(key=>owned.find(p=>p.id===key));
  if(chosen.some(p=>!p)||new Set(chosen.map(p=>p.type)).size!==3)throw Error('Choose three available Plates of different types.');
  return chosen.sort((a,b)=>a.type.localeCompare(b.type));
}
function spend(s,id,chosen){
  const inventory=player(s,id).inventory;
  return chosen.map(row=>{
    const index=inventory.findIndex(i=>i.id===row.id),before=structuredClone(inventory[index]);
    if((before.quantity??1)>1)inventory[index].quantity--;
    else inventory.splice(index,1);
    return {index,before,after:structuredClone(inventory.find(i=>i.id===row.id)||null)};
  });
}
function candidates(s,id,headings){
  const tier=forms.tierIndex(forms.gymNaturalTier(s))+1;
  return typed.tierPool(s,id,1).filter(row=>forms.tierIndex(row.tier)===tier&&headings.some(t=>typed.matchesType(row.name,t)));
}
function legal(s,row){
  return require('./frontier-training-commands').options(s,{name:row.name,naturalTier:row.tier},{reward:'silph'});
}
function roll(s,id,headings,prior){
  const available=candidates(s,id,headings);
  if(!available.length)throw Error('No legal Treasure Island Pokémon match these Plates.');
  if(prior){
    for(const row of prior.options){
      const pool=legal(s,row);
      if(!available.some(p=>p.id===row.id&&p.tier===row.tier)||
        ![...pool.moves,...pool.abilities].some(t=>t.kind===row.trait.kind&&t.name===row.trait.name))
        throw Error('Restore the original Treasure Island options before replaying.');
    }
    return prior;
  }
  const options=[];
  while(available.length&&options.length<6){
    const [row]=available.splice(randomInt(available.length),1),pool=legal(s,row);
    const groups=[pool.moves,pool.abilities].filter(g=>g.length);
    if(!groups.length)throw Error('No legal Treasure Island customization is available.');
    const group=groups[randomInt(groups.length)];
    options.push({...row,trait:group[randomInt(group.length)],grantId:randomUUID()});
  }
  // Keep unrevealed cache and exact grant IDs server-side through corrections.
  return {options};
}
function award(game,d,source,choice,now){
  const s=game.state,id=d.playerId,p=player(s,id),chosen=source.draw.options.find(row=>row.id===choice);
  if(!chosen||!candidates(s,id,source.headings).some(row=>row.id===chosen.id&&row.tier===chosen.tier))
    throw Error('Choose an eligible saved Treasure Island Pokémon.');
  const {kind,name}=chosen.trait,pool=legal(s,chosen);
  if(![...pool.moves,...pool.abilities].some(r=>r.kind===kind&&r.name===name))throw Error('Restore the original customization eligibility.');
  const grant=require('./class-typed-acquisition-award').grant(game,{trainerId:id},{chosen,
    source:source.source,sourceId:chosen.grantId,key:chosen.grantId,now,ability:'treasure-island',label});
  const mon=s.pokemonRecords.find(m=>m.id===grant.pokemon.id);
  const buff={id:chosen.grantId,sourceType,sourceName:label,sourceLabel:label,sourceEffectId:d.id,
    sourcePlayerId:id,pokemonRecordId:mon.id,duration:'permanent',status:'active',clearable:true,
    series:s.series,gym:s.gym,createdAt:now,label:label+' · '+name,
    ...(kind==='move'?{type:'moveGrant',mode:'specific-moves',moveNames:[name]}:{type:'abilityGrant',abilityName:name})};
  (mon.effectBuffs||=[]).push(buff);
  d.pokemon=structuredClone(mon);
  require('./trainer-coin-progress').captureCustomizationDecision(s,d,[{pokemonId:mon.id,buff}],now);
  d.payments=grant.payments;
  const bonus=require('./class-bonus-choice').start(game,mon,{sourceKey:chosen.grantId,sourceId:d.id,now});
  d.fightingDraw=bonus.fightingDraw;
  const income=require('./cash-income').quote(s,id,5000);
  const balanceAfter=p.balance+income.amount;
  if(!Number.isSafeInteger(p.balance)||!Number.isSafeInteger(balanceAfter))throw Error('Check the Treasury balance.');
  d.cash={...income,id:randomUUID(),sourceType,sourceLabel:label,sourceEffectId:d.id,playerId:id,
    direction:'gain',balanceBefore:p.balance,balanceAfter,series:s.series,gym:s.gym,phase:timing.phaseFor(s),timestamp:now};
  p.balance=balanceAfter;
  (s.moneyLedger||=[]).unshift(d.cash);
  d.cache??=cache.draw();
  d.tokens=structuredClone(cache.award(s,id,d.id,d.cache,now));
  d.cacheName=cache.packages[d.cache.index].name;
  require('./class-copy-customization').capture(game,[{pokemonId:mon.id,buff}],now);
  d.taxCollector=require('./perk-tax-collector').collect(game,[{pokemonId:mon.id,applicationId:d.id,effectName:label,buff}],now);
  return bonus.offer;
}

const discovery='undoSailorDiscovery',claim='undoSailorClaim';
function history(game,id){
  return (game.undoFoundation?.decisions||[]).filter(d=>d.playerId===id&&current(game.state,d)&&[discovery,claim].includes(d.type));
}
// The discovery stays on the payer. A takeover moves only the right to claim it.
function transfer(game,islandId){
  return game.undoFoundation?.decisions.findLast(d=>d.status==='available'&&d.type==='undoActorTakeover'&&
    d.field==='treasureIsland'&&d.eventId===islandId);
}
function openDiscovery(game){
  const decisions=game.undoFoundation?.decisions||[];
  const closed=new Set();
  return decisions.findLast(d=>{
    if(d.status!=='available')return false;
    if(d.type===claim)closed.add(d.islandId);
    return d.type===discovery&&!closed.has(d.id)&&current(game.state,d);
  });
}
function pending(game,id){
  const start=openDiscovery(game);
  if(!start)return null;
  const taken=transfer(game,start.id);
  if(!taken)return start.playerId===id?start:null;
  return taken.playerId===id?{...start,takeover:taken.id,source:{kind:taken.payment.kind,instanceId:taken.payment.instanceId}}:null;
}
function takeoverOffer(game,id,actor){
  const s=game.state;
  if((actor.record.spotlight??2)<1||!require('./class-copy-registry')[ability]?.performable||timing.phaseFor(s)!=='action')return;
  const start=openDiscovery(game);
  if(!start||start.playerId===id||start.quickChange||start.actorPatch||transfer(game,start.id)||busy(s))return;
  const original=require('./class-ability-source').forNative(s,start.playerId,ability);
  if(!original?.record||original.instanceId!==start.source.instanceId)return;
  // No new draw or substitution of candidates. The complete set must still be legal.
  try{roll(s,id,start.headings,start.draw);}catch{return;}
  return {mode:'steal',playerId:id,originalPlayerId:start.playerId,eventId:start.id,island:true,
    abilityId:ability,followUps:require('./class-actor-response').followUps(ability)};
}
function busy(s){
  const unresolved=(s.v2?.routeEffectOperationsBySeriesId?.[s.series]||[]).some(row=>
    Number(row.gym)===Number(s.gym)&&['pending-encounter','pending-acquisition'].includes(row.settlementStatus));
  return Boolean(unresolved||timing.blockingActivity(s)||timing.actionDecisionContext(s).operation||
    timing.activeDestinationCommit(timing.actionGymState(s)||{}));
}
function blocksAction(game,route){
  if(!['action-destination-commits','route-action','route-roll','encounter-token','legacy','frontier','department-store',
      'game-corner','pokemon-center','graveyard','bulletin','ranger','temporary-action','referee/advance'].includes(route))return false;
  return Boolean(openDiscovery(game));
}
function view(game,id,copySource){
  const s=game.state;
  if(timing.phaseFor(s)!=='action')return null;
  const saved=pending(game,id),src=saved?.source||copySource||require('./class-ability-source').forAbility(s,id,ability);
  if(!src?.instanceId||(!saved&&!src.record))return null;
  const owner={playerId:id,instanceId:src.instanceId,gymId:s.series+':G'+s.gym};
  if(saved)return {...owner,islandId:saved.id,...(saved.quickChange||saved.takeover?{copied:true}:{}),options:saved.draw.options.map(({id,name,tier,trait})=>({id,name,tier,trait}))};
  return {...owner,blocked:busy(s)||Boolean(openDiscovery(game)),plates:plates(s,id)};
}
function guidance(game,id,offers){
  const island=offers?offers.treasureIslandOptions?.find(o=>o.playerId===id):view(game,id);
  const passage=offers?offers.sailorPassages?.find(o=>o.playerId===id):require('./class-sailor-passage').options(game,id)[0];
  if(passage){
    const producer=require('./bug-route-commands').routeProducer(game.state,passage.resultId);
    if(producer)return {status:'ready',reason:'Find a Passage on your voyage encounter.',
      routeActionId:producer.actionId||producer.operationId,routeResultId:passage.resultId};
  }
  if(island?.islandId)return {status:'ready',reason:'Choose a Pokémon from your discovery.'};
  if(!island)return {status:'waiting',reason:'Review during the Action Phase.'};
  if(island.blocked)return {status:'waiting',reason:'Finish the current interaction first.'};
  if(new Set(island.plates.map(p=>p.type)).size<3)return {status:'waiting',reason:'Collect three different Plate types. Silk Scarf counts as Normal.'};
  return {status:'ready',reason:'Review three different Plate types before spending them.'};
}
function execute(game,userId,c,now=new Date().toISOString(),copy){
  const {playerId:id,command,requestId,gymId,instanceId}=c,start=command==='island-discover';
  const fail=(error,status=409)=>({ok:false,error,status});
  if(!userId||!require('./room-authority').gameplayTrainerIds(game,userId).includes(id))return fail('Only the owning Trainer may discover Treasure Island.',403);
  const fields=['command','requestId','expectedVersion','gymId','playerId','instanceId','clientId','buildId','windowId',
    ...(start?['plateIds']:['islandId','speciesId'])];
  if((!start&&command!=='island-claim')||Object.keys(c).some(k=>!fields.includes(k))||
    [requestId,gymId,instanceId,...(start?[]:[c.islandId,c.speciesId])].some(v=>typeof v!=='string'||!v.trim())||
    requestId.length>160)return fail('Invalid Treasure Island request.',400);
  const fingerprint=JSON.stringify([command,id,gymId,instanceId,c.plateIds,c.islandId,c.speciesId]);
  const prior=game.playerTeamReceipts?.find(r=>r.userId===userId&&r.requestId===requestId);
  if(prior)return prior.fingerprint===fingerprint?{ok:true,game,duplicate:true}:fail('Request already used.');
  const copySource=copy&&require('./class-actor-performances').pendingSource(game,copy,id,ability);
  if(copy&&(!start||!copySource))return fail('Refresh this Treasure Island performance.');
  const offer=view(game,id,copySource);
  if(c.expectedVersion!==game.version||!offer||offer.gymId!==gymId||offer.instanceId!==instanceId||
    offer.blocked||(start?offer.islandId:offer.islandId!==c.islandId))return fail('Refresh the current Treasure Island choice.');
  try{
    const next=structuredClone(game),s=next.state,rows=history(next,id);
    const d={id:randomUUID(),type:start?discovery:claim,playerId:id,status:'available',series:s.series,gym:s.gym};
    let item,bonusOffer;
    if(start){
      const chosen=materials(s,id,c.plateIds);
      d.source={kind:(copySource||require('./class-ability-source').forAbility(s,id,ability)).kind,instanceId};
      d.headings=chosen.map(p=>p.type);
      d.ordinal=rows.filter(r=>r.type===discovery&&r.status==='available').length;
      const old=rows.find(r=>r.type===discovery&&r.ordinal===d.ordinal&&equal(r.headings,d.headings));
      d.draw=roll(s,id,d.headings,old?.draw);
      d.spent=spend(s,id,chosen);
      item='Discovered Treasure Island · '+chosen.map(p=>p.name).join(', ');
    }else{
      const source=pending(next,id);
      d.islandId=source.id;
      d.ordinal=source.ordinal;
      // A correction can change the controller, never the cache for the payer's discovery.
      d.payer=source.playerId;
      d.cache=next.undoFoundation.decisions.find(r=>r.type===claim&&current(s,r)&&
        (r.payer||r.playerId)===d.payer&&r.ordinal===d.ordinal)?.cache;
      bonusOffer=award(next,d,source,c.speciesId,now);
      item='Treasure Island · '+d.pokemon.name+' · $'+d.cash.amount.toLocaleString('en-US')+' · '+d.cacheName+' · '+d.tokens.map(t=>t.name).join(', ');
    }
    (s.log||=[]).unshift({id:d.id,playerId:id,type:sourceType,action:'class',category:'classes',series:s.series,gym:s.gym,
      phase:'action',timestamp:now,item,undoable:true});
    (next.undoFoundation||={decisions:[],requests:[],receipts:[]}).decisions.push(d);
    if(start&&!copy)require('./class-actor-roles').commit(game,next,id,ability,d);
    if(!start)require('./acquisition-history').record(game,next,'class-award',d,[d.pokemon.id]);
    if(bonusOffer)require('./class-bonus-choice').attach(next,d,bonusOffer,now);
    (next.playerTeamReceipts||=[]).push({userId,requestId,fingerprint});
    next.version++;next.updatedAt=now;
    return {ok:true,game:next};
  }catch(e){return fail(e.message);}
}

function reason(game,d){
  const s=game.state,p=player(s,d.playerId);
  const check=d.bonusEventId?{...s,interactionEvents:s.interactionEvents?.filter(e=>e.id!==d.bonusEventId)}:s;
  if(!p||!current(s,d)||timing.phaseFor(s)!=='action'||busy(check))return 'Return to an open Action Phase in the same Gym first.';
  if(history(game,p.id).filter(r=>r.status==='available').at(-1)?.id!==d.id)return 'Undo the later Treasure Island decision first.';
  if(d.type===discovery){
    if(transfer(game,d.id))return 'Undo Steal the Spotlight first.';
    for(const {before,after} of d.spent){
      if(!equal(p.inventory.find(i=>i.id===before.id)||null,after)||
        s.players.some(other=>other!==p&&other.inventory?.some(i=>i.id===before.id)))return 'Restore the spent Plate inventory first.';
    }
    return '';
  }
  if(openDiscovery(game))return 'Finish the open Treasure Island choice first.';
  if(d.payer&&d.payer!==p.id&&history(game,d.payer).findLast(r=>r.status==='available')?.id!==d.islandId)
    return 'Undo later Treasure Island decisions first.';
  if(!equal(s.pokemonRecords.find(m=>m.id===d.pokemon.id),d.pokemon)||
    [s.teambuilder,s.battleTeams,s.previousBattleTeams,game.serverLockedTeams].some(v=>selectionReferencesPokemon(v,d.pokemon.id))||
    game.painterCopyOffers?.some(o=>o.originalId===d.pokemon.id&&o.status!=='pending'))return 'Undo later changes to the Treasure Island Pokémon first.';
  if(d.tokens.some(t=>!equal(p.inventory.find(i=>i.id===t.id),t)))return 'Restore the exact Treasure Cache Tokens first.';
  if(p.balance!==d.cash.balanceAfter||!equal(s.moneyLedger.find(r=>r.id===d.cash.id),d.cash))return 'Undo later balance changes first.';
  const preview={...game,state:{...s,players:s.players.map(row=>row===p?{...p,balance:d.cash.balanceBefore}:row)}};
  const draw=require('./class-fighting-draw').reason(preview,d.fightingDraw);
  if(draw)return draw;
  if(d.fightingDraw?.payments?.length)player(preview.state,p.id).balance=d.fightingDraw.payments[0].balanceBefore;
  return require('./modifier-acquisition-rewards').undoReason(preview.state,d.payments);
}
function reverse(game,d){
  const blocked=reason(game,d);if(blocked)throw Error(blocked);
  const s=game.state,p=player(s,d.playerId);
  if(d.type===discovery){
    for(const {before,after,index} of [...d.spent].reverse()){
      if(after)p.inventory[p.inventory.findIndex(i=>i.id===before.id)]=structuredClone(before);
      else p.inventory.splice(index,0,structuredClone(before));
    }
    return;
  }
  p.inventory=p.inventory.filter(i=>!d.tokens.some(t=>t.id===i.id));
  p.balance=d.cash.balanceBefore;
  s.moneyLedger=s.moneyLedger.filter(r=>r.id!==d.cash.id);
  require('./class-fighting-draw').reverse(game,d.fightingDraw);
  require('./modifier-acquisition-rewards').reverse(s,d.payments);
  s.pokemonRecords=s.pokemonRecords.filter(m=>m.id!==d.pokemon.id);
  syncOwnershipLists(s,p.id);
  if(game.painterCopyOffers)game.painterCopyOffers=game.painterCopyOffers.filter(o=>o.originalId!==d.pokemon.id);
}
function snapshotConflict(game,next){
  const s=game.state;
  if(!s?.players||!next?.players)return '';
  if(openDiscovery(game)&&(!current(next,s)||timing.phaseFor(next)!=='action'||busy(next)))return 'Finish the Treasure Island choice first.';
  const grants=state=>state.players.flatMap(p=>(p.inventory||[]).filter(t=>t.sourceType==='sailor-treasure-cache').map(t=>[p.id,t]));
  const prior=grants(s);
  if(grants(next).some(([id,t])=>!prior.some(([owner,old])=>owner===id&&equal(t,old))))return 'Use the server Treasure Island claim.';
  return '';
}
function discoveries(game,id){
  return history(game,id).filter(d=>d.type===discovery&&d.status==='available'&&!d.quickChange&&!d.actorPatch).length;
}
module.exports={view,guidance,pending,takeoverOffer,discoveries,execute,reason,reverse,snapshotConflict,blocksAction};

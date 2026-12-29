'use strict';
const {randomUUID}=require('node:crypto');
const classes=require('./class-ability-source');
const blessing=require('./class-sage-blessing');
const authority=require('./room-authority');
const key=s=>s.series+':G'+Number(s.gym);
const sabotage=s=>s.phaseState?.[key(s)]?.currentPhase==='battle'&&s.phaseState[key(s)].battlePhase?.substep==='sabotage';
const event=(s,id)=>s.interactionEvents?.find(e=>e.id===id);
function current(game,id){
  return game.sageIntercessions?.find(r=>r.gymKey===key(game.state)&&r.playerId===id&&
    event(game.state,r.sourceId)&&event(game.state,r.sourceId).resolution!=='canceledRefunded');
}

// Record only the original legal declaration. Later redirects and negations
// do not determine whether the first targeting event qualified.
function declare(game,e,definition,owners){
  const s=game.state;
  if(!sabotage(s)||definition.id==='purge-curse'||(definition.family!=='Curse'&&definition.timingCategory!=='curse'))return;
  for(const player of s.players){
    const id=player.id,source=classes.forNative(s,id,'sage.intercession');
    if(!source?.record||!owners.some(o=>o!==id&&s.players.some(p=>p.id===o))||current(game,id))continue;
    const team=s.battleTeams?.[key(s)]?.[id];
    const brought=team?.locked?team.lockedSlots.map(t=>t.pokemonRecordId).filter(Boolean):[];
    (game.sageIntercessions||=[]).push({playerId:id,sourceId:e.id,gymKey:key(s),instanceId:source.instanceId,brought});
  }
}
function available(game,id){
  const s=game.state,row=current(game,id);
  if(!row||row.choiceId||!sabotage(s))return;
  const source=classes.forNative(s,id,'sage.intercession');
  if(!source?.record||source.instanceId!==row.instanceId)return;
  if(s.pokemonRecords?.some(p=>blessing.eligible(p,id,row.brought)))return {row,source};
}
function view(game,id){
  const active=available(game,id);
  if(!active)return;
  const {row,source}=active;
  const c=blessing.options(game.state,id,source,row.brought,null,row.sourceId);
  if(c.pokemon.length)return {...c,playerId:id,intercession:true};
}
function pending(game){
  return game.sageIntercessions?.some(r=>r.gymKey===key(game.state)&&!r.choiceId&&available(game,r.playerId))||false;
}
function execute(game,userId,input,now=new Date().toISOString()){
  const fail=(error,status=409)=>({ok:false,status,error});
  const {playerId,requestId,pokemonId,reward,sourceId}=input;
  if(!userId||!authority.controlledTrainerIds(game,userId).includes(playerId))return fail('Only the assigned Sage may choose Intercession.',403);
  if([requestId,pokemonId,reward,sourceId].some(v=>typeof v!=='string'||v.length>200)||!requestId.trim())return fail('Choose a valid Intercession recipient.',400);
  const fingerprint=JSON.stringify(['sage-intercession',playerId,pokemonId,reward,sourceId]);
  const receipt=game.playerTeamReceipts?.find(r=>r.userId===userId&&r.requestId===requestId);
  if(receipt)return receipt.fingerprint===fingerprint?{ok:true,duplicate:true,game}:fail('This request belongs to another choice.');
  const c=view(game,playerId);
  if(input.expectedVersion!==game.version||!c||sourceId!==c.sourceId||!blessing.valid(c,input))return fail('Refresh the Curse and choose an eligible Pokémon and reward.');
  const id='intercession:'+randomUUID(),s=game.state,changes=[],rewards=[];
  const player=s.players.find(p=>p.id===playerId);
  const pick={id,pokemonId,reward,count:c.pokemon.find(p=>p.id===pokemonId).count};
  const next=structuredClone(game);
  const d={id,type:'undoIntercession',series:s.series,gym:s.gym,sourceId,playerId,status:'available',changes,rewards};
  try{
    blessing.grant(next.state,player,c,pick,id,now,changes,rewards);
    next.state=blessing.apply(next.state,d);
    require('./trainer-coin-progress').captureCustomizationChanges(next.state,d,changes,now);
    current(next,playerId).choiceId=id;
    require('./perk-tax-collector').recordDevelopment(next,changes,d,now);
    require('./class-copy-customization').captureChanges(next,changes,now);
  }catch(e){return fail(e.message);}
  return record(next,d,'Intercession granted Blessing '+(pick.count+1)+'/3.'+(c.favor?' Divine Favor granted +1 Level'+(reward?' and '+reward:'')+'.':''),{userId,requestId,fingerprint},now);
}
function record(next,d,item,receipt,now){
  const s=next.state;
  (s.log||=[]).unshift({id:d.id,playerId:d.playerId,playerIds:[d.playerId],type:d.type,category:'classes',action:'class',series:s.series,gym:s.gym,phase:'battle',item,timestamp:now,undoable:true});
  (next.undoFoundation||={receipts:[],requests:[],decisions:[]}).decisions.push(d);
  (next.playerTeamReceipts||=[]).push(receipt);
  next.updatedAt=now;next.version++;
  return {ok:true,game:next};
}
const awarded=d=>new Set(d.changes.flatMap(c=>c.add.map(b=>b.id)));
function reason(game,d){
  if(!sabotage(game.state)||current(game,d.playerId)?.choiceId!==d.id||event(game.state,d.sourceId)?.status==='resolved')
    return 'Restore the pending Curse before correcting Intercession.';
  const ids=awarded(d);
  if(game.painterCopyOffers?.some(o=>ids.has(o.buffId)&&o.status!=='pending'))return 'Undo the dependent Painter decision first.';
  try{blessing.reverseDevelopment(game.state,d);}catch(e){return e.message;}
  return '';
}
function reverse(game,d){
  game.state=blessing.reverseDevelopment(game.state,d);
  delete current(game,d.playerId).choiceId;
  const ids=awarded(d);
  if(game.painterCopyOffers)game.painterCopyOffers=game.painterCopyOffers.filter(o=>!ids.has(o.buffId));
}
// Called only on the working copy after restoring the pending declaration.
function returnUse(game,sourceId,userId,now){
  for(const row of [...(game.sageIntercessions||[])].reverse()){
    if(row.sourceId!==sourceId||!row.choiceId)continue;
    const d=game.undoFoundation?.decisions.find(r=>r.id===row.choiceId&&r.type==='undoIntercession'&&r.status==='available');
    if(!d)throw Error('Restore the Intercession decision first.');
    const blocked=reason(game,d);
    if(blocked)throw Error(blocked);
    if(d.taxCollector)require('./perk-tax-collector').reverse(game,d.taxCollector);
    reverse(game,d);
    d.status='undone';
    const log=game.state.log.find(r=>r.id===d.id);
    if(log)Object.assign(log,{undone:true,undoneAt:now,undoneBy:userId});
  }
}
module.exports={returnUse,declare,view,pending,execute,reason,reverse,record,sabotage,key};


'use strict';

const {isDeepStrictEqual:equal} = require('node:util');
const {forAbility} = require('./class-ability-source');
const {grant} = require('./token-inventory-grant');

const kind = 'class-liberation-tactics';
const gymKey = state => `${state.series}:G${Number(state.gym)}`;
const artifactKind = 'class-artifact-find';
const awards = [
  {className:'Hiker', key:'random-find', name:'Random Find', kind:'class-random-find'},
  {className:'Plasma Grunt', key:'liberation-tactics', name:'Liberation Tactics', kind},
  {className:'Ruin Maniac', key:'artifact-find', name:'Artifact Find', kind:artifactKind}
];
const owns = item => awards.some(award=>item.sourceType===award.kind || String(item.id).startsWith(award.kind+':'));
const inventory = state => (state?.players || []).flatMap(player=>(player.inventory || []).filter(owns)
  .map(item=>({playerId:player.id,item})));
const logs = state => (state?.log || []).filter(row=>awards.some(award=>award.kind===row.type));
const isTrigger = event => event?.sourceType==='class-trigger' && awards.some(award=>award.key===event.payload?.classAbility);
function verify(game,event){
  const source=game.liberationTacticsTriggers?.[event.id];
  if(!isTrigger(event)||!source||event.actorPlayerId!==source.playerId||event.payload.tokenId!==(source.key||'liberation-tactics')||event.payload.classAbility!==event.payload.tokenId||
    (event.payload.tokenId!=='liberation-tactics'&&!source.product?.id)||event.series!==source.series||Number(event.gym)!==source.gym)throw Error('The Gym Start trigger could not be verified.');
  return source;
}
function give(state,playerId,id,product,now,award){
  if(!product)return grant(state,{playerId,catalogId:'wicked-blow',sourceType:kind,sourceId:id,inventoryId:id+':token'},now);
  const item={...structuredClone(product),id:id+':item',catalogId:product.id,type:'ITEM',sourceType:award.kind,sourceId:id};
  state.players.find(player=>player.id===playerId).inventory.push(item);
  return item;
}
function resolve(state,event,game){
  const source=verify(game,event);
  const award=awards.find(a=>a.key===event.payload.tokenId);
  if(source.lucky)return {result:'resolved',reason:award.name+' is ready for its owner to choose an Item.',statusIds:[]};
  const item=give(state,event.actorPlayerId,event.id,source.product,event.createdAt,award);
  return {result:'resolved',reason:source.product?award.name+' awarded '+item.name+'.':'Liberation Tactics awarded a Wicked Blow Token.',statusIds:[]};
}
function undoTriggerReason(game,decision){
  const e=game.state.interactionEvents.find(row=>row.id===decision.activityId);
  return isTrigger(e)&&e.status==='open'&&!e.responses.length?'':'Undo later trigger responses first.';
}
function undoTrigger(game,decision){
  require('./perk-referee-declaration').remove(game,decision.activityId);
  delete game.liberationTacticsTriggers[decision.activityId];
}

function settle(game, now, random=Math.random) {
  const key = gymKey(game.state);
  const recipients = (game.state.players || []).flatMap(player=>awards.flatMap(award=>{
    const source = forAbility(game.state,player.id,award.className.toLowerCase().replaceAll(' ','-')+'.'+award.key);
    const id = `${award.kind}:${key}:${player.id}`;
    return source?.record && !logs(game.state).some(row=>row.id===id) && !game.liberationTacticsTriggers?.[id] ? [{playerId:player.id,source,id,award}] : [];
  }));
  if (!recipients.length) return;
  const state = {...game.state,players:game.state.players.map(player=>({...player,inventory:[...(player.inventory || [])]})),
    log:[...(game.state.log || [])]};
  const undo = game.undoFoundation || {decisions:[],requests:[],receipts:[]};
  const decisions = [...undo.decisions];
  if(game.liberationTacticsTriggers)game.liberationTacticsTriggers={...game.liberationTacticsTriggers};
  for (const {playerId,source,id,award} of recipients) {
    const pool=award.kind!==kind && require('./modifier-development-commands').itemPool();
    const product=pool ? pool[Math.floor(random()*pool.length)] : null;
    if(pool&&!product)throw Error(award.name+' needs a valid Item draw.');
    const summary=product?award.name+' awarded '+product.name+'.':'Liberation Tactics awarded a Wicked Blow Token.';
    const respond=state.players.some(p=>p.id!==playerId && forAbility(state,p.id,'plasma-grunt.dirty-trick')?.record);
    const compare=product&&pool.length>1&&require('./perk-lucky-break').availableForPlayer(state,playerId);
    if(respond||compare){
      (game.liberationTacticsTriggers||={})[id]={playerId,series:state.series,gym:Number(state.gym),instanceId:source.instanceId,key:award.key,
        ...(product?{product}:{}),...(compare?{lucky:{stage:'offer',respond}}:{})};
      if(!respond)continue;
      state.interactionEvents=[...(state.interactionEvents||[])];state.liveTable={...state.liveTable};
      const previousFocus=state.liveTable.currentPendingEventId;
      const staged={state,activity:[...(game.activity||[])],undoFoundation:{...undo,decisions}};
      require('./perk-referee-declaration').publishInSourceWindow(staged,{playerId,activityId:id},null,{
        title:award.name,tokenName:award.name,tokenId:award.key,sourceType:'class-trigger',
        payload:{classAbility:award.key},logType:award.key+'-trigger',undoType:'undoLiberationTacticsTrigger',
        message:'Respond before the award resolves.',summary:award.name+' triggered at Gym Start.'},now);
      if(previousFocus && state.interactionEvents.some(e=>e.id===previousFocus&&e.status==='open'))state.liveTable.currentPendingEventId=previousFocus;
      game.activity=staged.activity;
      continue;
    }
    const item = give(state,playerId,id,product,now,award);
    state.log.unshift({id,playerId,type:award.kind,action:'class',category:'classes',series:state.series,
      gym:state.gym,phase:'start',timestamp:now,item:summary,undoable:true});
    decisions.push({
      id,type:'undoLiberationTactics',status:'available',playerId,series:state.series,gym:state.gym,
      gymKey:key,classInstanceId:source.instanceId,item:structuredClone(item)
    });
  }
  game.state = state;
  game.undoFoundation = {...undo,decisions};
}

function snapshotConflict(game, incoming) {
  return equal(inventory(game.state),inventory(incoming)) && equal(logs(game.state),logs(incoming))
    ? '' : 'Random Find, Artifact Find and Liberation Tactics grants require the Gym Start command or host correction.';
}

function reason(game, decision) {
  return gymKey(game.state)===decision.gymKey &&
    equal(inventory(game.state).find(row=>row.playerId===decision.playerId&&row.item.id===decision.item.id)?.item,decision.item)
    ? '' : (decision.item.sourceType!==kind?'Return the exact Item and correct any later Gym before reversing '+awards.find(a=>a.kind===decision.item.sourceType)?.name+'.':'Return the exact Wicked Blow Token and correct any later Gym before reversing Liberation Tactics.');
}

function reverse(game, decision) {
  const player = game.state.players.find(row=>row.id===decision.playerId);
  player.inventory = player.inventory.filter(item=>item.id!==decision.item.id);
}

module.exports = {give,awards,settle,snapshotConflict,reason,reverse,isTrigger,verify,resolve,undoTrigger,undoTriggerReason};

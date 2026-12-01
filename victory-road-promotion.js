'use strict';
const equal=require('node:util').isDeepStrictEqual;
const classes=require('./rebrand-acquisition');
const supported=r=>r?.gateId==='identity'&&r.sliceId==='promotion';
function candidates(state,playerId){
  if(classes.targetReason(state,playerId,playerId,'class-change'))return [];
  return classes.eligible(state,playerId).map(name=>({name}));
}
function view(state,playerId){
  const p=state.players.find(p=>p.id===playerId);
  return {trainerClass:p?.trainerClass,instance:p?.trainerClassInstanceId,classState:structuredClone(state.classStateByPlayerId?.[playerId]),records:structuredClone((state.classChangeRecords||[]).filter(r=>r.playerId===playerId)),cold:structuredClone((state.lingeringStatuses||[]).filter(s=>s.type==='cold-wave-suppression'&&s.targetPlayerId===playerId))};
}
function apply(game,roll,choices,now){
  if(!supported(roll)||!roll.sliceAcceptedAt||!Array.isArray(choices)||choices.length!==1||Object.keys(choices[0]||{}).join()!=='className'||!candidates(game.state,roll.playerId).some(c=>c.name===choices[0].className))throw Error('Choose one eligible unoccupied Class.');
  const state={...game.state,players:game.state.players.map(p=>({...p})),classStateByPlayerId:structuredClone(game.state.classStateByPlayerId||{}),classChangeRecords:structuredClone(game.state.classChangeRecords||[]),lingeringStatuses:structuredClone(game.state.lingeringStatuses||[])};
  const before=view(game.state,roll.playerId);
  const earlier=(game.victoryRoad?.grants||[]).find(g=>g.rollId===roll.id&&g.trainingPatch?.promotion);
  const retainedStarterSelection=earlier?.trainingPatch?.promotion.after.classState?.starterResearchReceipt?.selection;
  const session={id:`promotion:${roll.id}`,sourceEventId:roll.id,targetPlayerId:roll.playerId,controllerPlayerId:roll.playerId,
    tokenId:'promotion',series:state.series,gym:Number(state.gym),phase:require('./provisional-declaration-runtime').phaseFor(state),
    previousClass:before.trainerClass||'',rolls:[{id:`promotion-result:${roll.id}`,result:choices[0].className}],createdAt:now,
    ...(retainedStarterSelection?{retainedStarterSelection}: {})};
  require('./class-change').finalize({state},roll.playerId,choices[0].className,session,{sourceEventId:roll.id,phase:require('./provisional-declaration-runtime').phaseFor(state),now});
  let continuation;
  if(session.status==='awaiting-on-obtain'){
    if((state.classAcquisitions||[]).some(s=>s.status!=='completed'))throw Error('Finish the current Class acquisition first.');
    const event={id:session.id,title:'Promotion acquisition',sourceType:'class-acquisition',actorPlayerId:roll.playerId,status:'open',series:state.series,gym:Number(state.gym),
      payload:{responsesAllowed:false,promotionRollId:roll.id},responses:[],transactions:[],promptPriority:{},promptResolutions:{},
      situation:{status:'awaiting-input',actingPlayerId:roll.playerId,requiredAction:'Choose your Class acquisition TM.',blockingReason:'Finish Class acquisition before continuing play.'}};
    continuation={session:structuredClone(session),event,previousPendingEventId:state.liveTable?.currentPendingEventId||''};
    state.classAcquisitions=[...(state.classAcquisitions||[]),session];
    state.interactionEvents=[event,...(state.interactionEvents||[])];
    state.liveTable={...(state.liveTable||{}),currentPendingEventId:session.id};
  }
  const resources=require('./class-acquisition-resources').capture(game.state,state,roll.playerId);
  return {state,patch:{promotion:{playerId:roll.playerId,before,after:view(state,roll.playerId),resources,...(continuation?{continuation}: {})},before:[],after:[],beforeStatuses:[],afterStatuses:[]}};
}
function reason(state,patch){
 const c=patch.promotion.continuation;
 if(c&&!equal((state.classAcquisitions||[]).find(s=>s.id===c.session.id),c.session))return 'Undo the Class acquisition choice before reversing Promotion.';
 return equal(view(state,patch.promotion.playerId),patch.promotion.after)?require('./class-acquisition-resources').reason(state,patch.promotion.resources):'Undo later Class changes before reversing Promotion.';
}
function reverse(state,patch){
  const blocked=reason(state,patch);if(blocked)throw Error(blocked);
  state=require('./class-acquisition-resources').reverse(state,patch.promotion.resources);
  const {playerId,before}=patch.promotion,next={...state,players:state.players.map(p=>p.id===playerId?{...p}:p),classStateByPlayerId:{...state.classStateByPlayerId},classChangeRecords:(state.classChangeRecords||[]).filter(r=>r.playerId!==playerId),lingeringStatuses:(state.lingeringStatuses||[]).filter(s=>!(s.type==='cold-wave-suppression'&&s.targetPlayerId===playerId))},p=next.players.find(p=>p.id===playerId);
  for(const [key,value] of [['trainerClass',before.trainerClass],['trainerClassInstanceId',before.instance]]){if(value===undefined)delete p[key];else p[key]=value;}
  if(before.classState===undefined)delete next.classStateByPlayerId[playerId];else next.classStateByPlayerId[playerId]=structuredClone(before.classState);
  next.classChangeRecords.push(...structuredClone(before.records));next.lingeringStatuses.push(...structuredClone(before.cold));
  const c=patch.promotion.continuation;if(c){next.classAcquisitions=next.classAcquisitions.filter(s=>s.id!==c.session.id);next.interactionEvents=next.interactionEvents.filter(e=>e.id!==c.session.id);next.liveTable={...next.liveTable,currentPendingEventId:c.previousPendingEventId};}
  return next;
}
function snapshotConflict(game,next,options={}){
  for(const grant of game.victoryRoad?.grants||[]){const p=grant.trainingPatch?.promotion;if(p&&!grant.reversedAt&&options.classDecisionUndoPlayerId!==p.playerId&&!equal(view(game.state,p.playerId),view(next,p.playerId)))return 'Promotion must use authoritative Class or undo commands.';}
  return '';
}
module.exports={supported,candidates,apply,reason,reverse,snapshotConflict};

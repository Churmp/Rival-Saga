'use strict';
const {randomUUID}=require('node:crypto');
const equal=require('node:util').isDeepStrictEqual;
const perks=require('./perk-runtime');
const declaration=require('./perk-referee-declaration');
const timing=require('./provisional-declaration-runtime');
const names=Object.freeze({imposter:'Imposter',promotion:'Promotion'});
const isRoot=e=>e?.sourceType==='perk-activation'&&Object.hasOwn(names,e.payload?.perkId)&&e.payload.tokenId===e.payload.perkId;
const candidates=(s,id)=>require('./victory-road-promotion').candidates(s,id).map(c=>c.name);
const uses=(s,id)=>perks.recoverConsumables(s,id,'promotion','Promotion',1,'A');
const gymKey=s=>s.series+':G'+Number(s.gym);

function pending(game){
  const s=game.state,f=game.openingFlowLedger;
  if(!f?.imposterOwners?.length||f.stage!=='gym-start'||f.gymKey!==gymKey(s)||
    s.openingFlow?.stage!=='gym-start'||s.openingFlow.gymKey!==f.gymKey||timing.phaseFor(s)!=='start')return '';
  const used=Object.values(game.classPerkDeclarations||{}).filter(d=>d.perkId==='imposter'&&d.gymKey===f.gymKey);
  return f.imposterOwners.find(id=>!used.some(d=>d.playerId===id)&&perks.has(s,id,'imposter')&&candidates(s,id).length)||'';
}
function ready(game){
  const s=game.state;
  return !require('./opening-flow-commands').pendingReason(game,'gym-start')&&
    !require('./class-bully').pending(s)&&!require('./perk-tax-collector').pendingOwner(s)&&
    !require('./perk-tax-collector').pending(s)&&!require('./perk-lucky-find').pending(game)&&
    !require('./perk-dark-sage').current(game)&&!s.openingFlow.metaMakerPlayerId;
}
function view(game,controlled){
  const s=game.state,owner=pending(game),promotions=[];
  for(const playerId of controlled){
    const use=uses(s,playerId)[0];
    if(!use)continue;
    try{declaration.requireOrdinaryWindow(game,playerId);}catch{continue;}
    const choices=candidates(s,playerId);
    if(choices.length)promotions.push({playerId,assignmentId:use.id,choices});
  }
  return {gymKey:gymKey(s),owner:owner&&ready(game)?owner:'',promotions};
}
function open(game,{playerId,perkId,assignmentId,className,pass},now){
  const s=game.state,player=s.players.find(p=>p.id===playerId),activityId='class-perk:'+randomUUID();
  const d={activityId,playerId,perkId,gymKey:gymKey(s),assignmentId,className,pass};
  if((s.classAcquisitions||[]).some(a=>a.status!=='completed'))throw Error('Finish the pending Class choice first.');
  if(perkId==='imposter'){
    if(pending(game)!==playerId||!ready(game))throw Error('Wait for your optional Imposter choice at Gym Start.');
  }else if(perkId==='promotion'){
    declaration.requireOrdinaryWindow(game,playerId);
    const use=uses(s,playerId).find(a=>a.id===assignmentId);
    if(!use||!candidates(s,playerId).includes(className))throw Error('Choose an available Promotion and an eligible unoccupied Class.');
    const rows=(s.perkSystem?.assignments||[]).filter(a=>a.id===assignmentId);
    if(rows.length>1)throw Error('The Promotion assignment is ambiguous.');
    d.previousAssignment=structuredClone(rows[0]||null);
    d.use=perks.spendConsumable(s,player,use);
  }else throw Error('Choose a Class Perk.');
  (game.classPerkDeclarations||={})[activityId]=d;
  const undoType='undoClassPerkDeclaration';
  if(pass){
    const id='pass:'+activityId;
    (s.log||=[]).unshift({id,playerIds:[playerId],type:'imposter-pass',action:'perk',category:'perks',item:'Passed on Imposter this Gym.',timestamp:now,undoable:true});
    (game.undoFoundation||={decisions:[],requests:[],receipts:[]}).decisions.push({id,type:undoType,playerId,activityId,
      status:'available',series:s.series,gym:s.gym,phaseState:structuredClone(s.phaseState)});
    return;
  }
  const name=names[perkId],change=className?'change to '+className:'roll a new primary Class';
  if(perkId==='promotion')require('./opening-flow-commands').recordControl(game,playerId);
  declaration.publishInSourceWindow(game,d,null,{title:name,tokenId:perkId,tokenName:name,logType:'class-perk-declaration',
    undoType,trainerTargetId:playerId,payload:{perkId,assignmentId,className},
    message:'Respond before '+(player.name||'the Trainer')+' can '+change+'.',summary:'Declared '+name+' to '+change+'.'},now);
}
function verify(game,event){
  const id=require('./referee-teleport').consumptionEventId(game,event);
  const d=game.classPerkDeclarations?.[id];
  if(!d||d.pass||!isRoot(event)||d.perkId!==event.payload.perkId||d.className!==event.payload.className||
    d.assignmentId!==event.payload.assignmentId||d.playerId!==event.actorPlayerId||d.playerId!==event.targetPlayerId||
    d.playerId!==event.payload.targetPlayerId)throw Error('The Class Perk declaration changed.');
  return d;
}
function preview(state,event){
  const choices=candidates(state,event.actorPlayerId),name=event.payload.className;
  if(!choices.length||name&&!choices.includes(name))return {result:'noEffect',reason:'The Class change is no longer legal.'};
  return {result:'resolved',reason:name?'Promotion changed the primary Class to '+name+'.':'Imposter opened the Class wheel.',statusIds:[]};
}
function apply(game,event,now){
  const d=verify(game,event);
  if(d.perkId==='imposter')return require('./rebrand-acquisition').openImposter(game,event,now);
  const reward={id:event.id,playerId:d.playerId,retainedStarterSelection:d.starterSelection};
  require('./class-promotion-reward').apply(game,game,reward,d.className,now);
  const result=reward.promotion.promotion;
  const selection=result.after.classState?.starterResearchReceipt?.selection;
  if(selection)d.starterSelection=structuredClone(selection);
  return result.continuation?.session;
}
function reason(game,decision){
  const d=game.classPerkDeclarations?.[decision.activityId];
  if(!d||d.gymKey!==gymKey(game.state))return 'The Class Perk decision changed.';
  if(d.pass)return game.openingFlowLedger?.stage==='gym-start'?'':'Gym Start has ended.';
  const event=game.state.interactionEvents?.find(e=>e.id===d.activityId);
  if(event?.status!=='open'||event.responses?.length)return 'Undo later Referee decisions first.';
  verify(game,event);
  if(d.use){
    const rows=game.state.perkSystem.assignments.filter(a=>a.id===d.assignmentId);
    if(rows.length!==1||!equal(rows[0],d.use.after)||!equal(game.state.players.find(p=>p.id===d.playerId)?.perks,d.use.afterNames)||
      game.state.players.some(p=>p.id!==d.playerId&&perks.sources(game.state,p.id,d.perkId).length))return 'Undo later Promotion changes first.';
  }
  return '';
}
function reverse(game,decision){
  const error=reason(game,decision);if(error)throw Error(error);
  const d=game.classPerkDeclarations[decision.activityId];
  if(d.use){
    const rows=game.state.perkSystem.assignments,index=rows.findIndex(a=>a.id===d.assignmentId);
    if(d.previousAssignment)rows[index]=structuredClone(d.previousAssignment);else rows.splice(index,1);
    game.state.players.find(p=>p.id===d.playerId).perks=structuredClone(d.use.beforeNames);
  }
  if(!d.pass)declaration.remove(game,d.activityId);
  delete game.classPerkDeclarations[d.activityId];
}
module.exports={names,isRoot,pending,view,open,verify,preview,apply,reason,reverse};

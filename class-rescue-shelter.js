'use strict';
// Internal resolver only. The source must suspend BEFORE release and route the
// interception through ordinary Referee protection before calling commitResolved.
const {randomUUID}=require('node:crypto'),equal=require('node:util').isDeepStrictEqual;
const classes=require('./class-ability-source'),effects=require('./token-control-effects');
const context=require('./team-rule-context'),inverse=require('./victory-road-all-in-consequences');
const sources=new Set(['maroon','ability-hex','contingency-protocol','later-loser','fly','forecast-transfer','type-package-training','drag-under','quick-ball','buyback','catch-release','spider-web','birthright','estate-office','dragons-den','inheritance','dna-splice','graduate-research','family-memory']);
const rows=s=>s.effectOperations||[];
function available(state,playerId){
  return !!classes.forAbility(state,playerId,'breeder.rescue-shelter')&&!rows(state).some(r=>r.operationType==='rescueShelter'
    &&r.targetPlayerId===playerId&&r.series===state.series&&Number(r.gym)===Number(state.gym));
}
function target(state,source){
  if(!source||!sources.has(source.kind)||!source.id||source.recoverable!==true||source.voluntary!==true
    ||source.series!==state.series||Number(source.gym)!==Number(state.gym))throw Error('Rescue Shelter requires a current voluntary recoverable release.');
  require('./perk-goated').assertMovable(state,source.pokemonId);
  const matches=(state.pokemonRecords||[]).filter(p=>p.id===source.pokemonId);
  const p=matches.length===1&&matches[0];
  if(!p||p.trainerId!==source.playerId||((p.rosterType||'Active')!=='Active'&&!(source.kind==='family-memory'&&p.rosterType==='Legacy'))||['Released','Removed'].includes(p.status)
    ||p.paintedCopy||p.rental||p.unrecoverable||p.breederStatus?.status||p.dragonDenStatus?.status||p.silphCoStatus?.status)throw Error('The fixed release target is unavailable.');
  if(source.kind==='contingency-protocol')require('./class-scientist').validateContingency(state,source,p);
  return p;
}
function prepare(state,source){
  const p=target(state,source);
  return {source:structuredClone(source),pokemon:structuredClone(p),eligiblePlayerIds:(state.players||[])
    .filter(owner=>owner.id!==p.trainerId&&available(state,owner.id)).map(owner=>owner.id)};
}
function copy(state){
  const next={...state,players:structuredClone(state.players),pokemonRecords:structuredClone(state.pokemonRecords),effectOperations:[...rows(state)]};
  for(const field of ['teambuilder','battleTeams','perkSystem','classStateByPlayerId'])if(state[field]!==undefined)next[field]=structuredClone(state[field]);
  return next;
}
function commitResolved(state,boundary,playerId,now){
  const source=boundary.source,id='rescue-shelter:'+source.id;
  const prior=rows(state).find(r=>r.id===id);
  if(prior){
    if(prior.targetPlayerId!==playerId||prior.pokemonId!==source.pokemonId||!equal(prior.releaseSource,source))throw Error('This interception already belongs to another choice.');
    return {state,duplicate:true,sourceResult:prior.sourceResult,operation:prior};
  }
  const p=target(state,source);
  if(!boundary.eligiblePlayerIds.includes(playerId)||!available(state,playerId)||playerId===p.trainerId||!equal(p,boundary.pokemon))throw Error('The release or Breeder eligibility changed.');
  const next=copy(state);
  // Shelter transfers the substitute from the completed team without retrieving it into its owner's roster.
 if(source.kind==='family-memory')next.pokemonRecords.find(row=>row.id===p.id).rosterType='Active';
 const transfer=effects.resolveStealPokemon(next,{actorPlayerId:playerId,targetPokemonId:p.id,effectTags:['steal'],sourceEffectId:id,sourceTokenName:'Rescue Shelter'},
    {preserveCompletedTeams:['spider-web','inheritance','dna-splice','forecast-transfer','family-memory'].includes(source.kind),series:state.series,gym:state.gym,now,makeId:()=>randomUUID()});
  if(transfer.result==='systemFailure')throw Error(transfer.reason);
  if(transfer.result!=='resolved')return {state,sourceResult:'resume',blocked:true,reason:transfer.reason};
  const rescued=next.pokemonRecords.find(r=>r.id===p.id);
  if(source.kind==='family-memory')delete rescued.legacyPool;
 rescued.rosterType='Daycare';rescued.rosterStatus='daycare';
  if(Object.hasOwn(rescued,'ownerId'))rescued.ownerId=playerId;
  rescued.breederStatus={status:'Daycare',sourceType:'rescue-shelter',sourceEffectId:id,depositId:id,
    placedAtSeries:state.series,placedAtGym:Number(state.gym),pendingFacilityRewards:['+3 Levels','TM Move Pending']};
  const operation={id,operationType:'rescueShelter',sourceEffectId:source.id,targetPlayerId:playerId,previousOwnerPlayerId:p.trainerId,
    pokemonId:p.id,releaseSource:structuredClone(source),sourceResult:'intercepted',series:state.series,gym:Number(state.gym),timestamp:now};
  next.effectOperations.push(operation);
  context.syncOwnershipLists(next);
  return {state:next,operation,sourceResult:operation.sourceResult,patch:inverse.diff(state,next)};
}
function returnDue(state,now){
  if(!(state.pokemonRecords||[]).some(p=>p.breederStatus?.sourceType==='rescue-shelter'&&p.breederStatus.status==='Daycare'&&p.rosterType==='Daycare'
    &&context.gymDistance(p.breederStatus.placedAtSeries,p.breederStatus.placedAtGym,state.series,state.gym,state.seriesOrder||[])>=1))return {state,returned:[],patch:{changes:[],absent:[]}};
  const next=copy(state),returned=[];
  for(const p of next.pokemonRecords){
    const facility=p.breederStatus;
    if(facility?.sourceType!=='rescue-shelter'||facility.status!=='Daycare'||p.rosterType!=='Daycare')continue;
    const receipt=rows(state).find(r=>r.id===facility.sourceEffectId&&r.operationType==='rescueShelter');
    if(!receipt||receipt.targetPlayerId!==p.trainerId)throw Error('Rescue Shelter ownership no longer matches its receipt.');
    if(context.gymDistance(facility.placedAtSeries,facility.placedAtGym,state.series,state.gym,state.seriesOrder||[])<1)continue;
    const id=facility.sourceEffectId+':return';
    if(rows(state).some(r=>r.id===id))throw Error('This Daycare return was already resolved.');
    p.rosterType='Active';p.rosterStatus='active';p.breederStatus=null;
    (p.effectBuffs||=[]).push({id:id+':levels',type:'levelBonus',amount:3,status:'active',sourceType:'class',sourceEffectId:receipt.id,
      sourceName:'Rescue Shelter',duration:'permanent',clearable:true,series:state.series,gym:Number(state.gym),createdAt:now});
    const choices=require('./frontier-training-commands').options(state,p,{reward:'tm'});
    const operation={id,operationType:'rescueShelterReturn',sourceEffectId:receipt.id,targetPlayerId:p.trainerId,pokemonId:p.id,
      choices,series:state.series,gym:Number(state.gym),timestamp:now};
    next.effectOperations.push(operation);returned.push(operation);
  }
  context.syncOwnershipLists(next);
  return {state:next,returned,patch:inverse.diff(state,next)};
}
function chooseTm(state,returnId,playerId,name,now){
  const returned=rows(state).find(r=>r.id===returnId&&r.operationType==='rescueShelterReturn'&&r.targetPlayerId===playerId);
  if(!returned)throw Error('This Daycare reward does not belong to this Trainer.');
  const id=returnId+':tm',prior=rows(state).find(r=>r.id===id);
  if(prior){if(prior.moveName!==name)throw Error('The reward was already chosen.');return {state,duplicate:true};}
  const p=state.pokemonRecords.find(p=>p.id===returned.pokemonId&&p.trainerId===playerId&&p.rosterType==='Active'&&!['Released','Removed'].includes(p.status));
  if(!p||!returned.choices.some(o=>o.name===name)||!require('./frontier-training-commands').options(state,p,{reward:'tm'}).some(o=>o.name===name))throw Error('Choose a legal saved Daycare TM.');
  const next=copy(state),pokemon=next.pokemonRecords.find(r=>r.id===p.id);
  (pokemon.effectBuffs||=[]).push({id,type:'moveGrant',mode:'specific-moves',moveNames:[name],pokemonRecordId:p.id,status:'active',duration:'permanent',clearable:true,
    sourceType:'class',sourceEffectId:returned.sourceEffectId,sourceName:'Rescue Shelter',sourceLabel:'Daycare TM',series:state.series,gym:Number(state.gym),createdAt:now});
  next.effectOperations.push({id,operationType:'rescueShelterTm',sourceEffectId:returned.sourceEffectId,targetPlayerId:playerId,pokemonId:p.id,moveName:name,timestamp:now});
  return {state:next,patch:inverse.diff(state,next),grant:{playerId,pokemonId:p.id,effectName:'Rescue Shelter',applicationId:returned.sourceEffectId}};
}
function chooseTmCommand(game,userId,c,now){
  const fail=(status,error)=>({ok:false,status,error});
  if(!userId)return fail(401,'Sign in to choose a Daycare TM.');
  if(!require('./trainer-control').openingTrainerIds(game,userId).includes(c.playerId))return fail(403,'Only the receiving Trainer can choose this TM.');
  if(![c.requestId,c.returnId,c.playerId,c.moveName].every(v=>typeof v==='string'&&v.length&&v.length<=220))return fail(400,'Choose a saved Daycare reward.');
  const fingerprint=JSON.stringify([c.command,c.returnId,c.playerId,c.moveName]);
  const prior=game.rosterReceipts?.find(r=>r.id===c.requestId&&r.userId===userId);
  if(prior)return prior.fingerprint===fingerprint?{ok:true,duplicate:true,game}:fail(409,'Request ID already used.');
  if(!Number.isInteger(c.expectedVersion)||game.version!==c.expectedVersion)return fail(409,'Refresh the current reward.');
  let result;
  try{result=chooseTm(game.state,c.returnId,c.playerId,c.moveName,now);}catch(error){return fail(409,error.message);}
  if(result.duplicate)return fail(409,'This reward has already been chosen.');
  const state=result.state,id=randomUUID(),type='undoShelterTm';
  const decision={id,type,playerId:c.playerId,series:state.series,gym:state.gym,phaseState:structuredClone(state.phaseState),status:'available',patch:result.patch};
  require('./trainer-coin-progress').captureCustomizationDecision(state,decision,[result.grant],now);
  state.log=[{id,playerId:c.playerId,action:'pokemon',category:'pokemon',item:'Rescue Shelter Daycare TM: '+c.moveName,series:state.series,gym:state.gym,timestamp:now,undoable:true,undoData:{actionType:type,playerId:c.playerId}},...(state.log||[])];
  const foundation=game.undoFoundation||{requests:[],receipts:[],decisions:[]};
  const next={...game,state,version:game.version+1,updatedAt:now,undoFoundation:{...foundation,decisions:[...foundation.decisions,decision]},rosterReceipts:[...(game.rosterReceipts||[]),{id:c.requestId,userId,fingerprint}]};
  try{
    const patch=require('./perk-tax-collector').collect(next,[result.grant],now);
    if(patch)decision.taxCollector=patch;
  }catch(error){return fail(409,error.message);}
  return {ok:true,game:next};
}
function snapshotConflict(before,after){
  const records=s=>rows(s).filter(r=>['rescueShelter','rescueShelterReturn','rescueShelterTm','contingencyProtocol'].includes(r.operationType));
  const deposits=s=>(s.pokemonRecords||[]).filter(p=>p.breederStatus?.sourceType==='rescue-shelter').map(p=>[p.id,p.trainerId,p.rosterType,p.breederStatus]);
  return !equal(records(before),records(after))||!equal(deposits(before),deposits(after));
}
module.exports={available,prepare,commitResolved,returnDue,chooseTm,chooseTmCommand,snapshotConflict,reason:inverse.reason,reverse:inverse.reverse};

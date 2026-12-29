'use strict';
const {randomUUID}=require('node:crypto');
const {isDeepStrictEqual:equal}=require('node:util');
const classes=require('./class-ability-source');
const counters=require('./class-presence-counter');
const gymKey=s=>s.series+':G'+Number(s.gym);
const hasSketch=moves=>moves?.some(move=>String(move).toLowerCase()==='sketch');
const carrier=(team,id)=>team?.lockedSlots?.some(slot=>slot.pokemonRecordId===id&&hasSketch(slot.setSnapshot?.moves));
const source=(s,id)=>classes.forAbility(s,id,'painter.sketch-training');
function correctable(game,id){
  const s=game.state,key=gymKey(s),phase=s.phaseState?.[key],owner=source(s,id);
  return phase?.currentPhase==='battle'&&['teamPreparation','teamSubmissionLock','teamLock','sabotage'].includes(phase.battlePhase?.substep)&&
    s.battleTeams?.[key]?.[id]?.locked&&owner?.record&&!owner.record.sketchTraining?.[key]&&
    game.undoFoundation?.decisions?.some(d=>d.type==='undoSketchTraining'&&d.playerId===id&&d.key===key&&
      d.instanceId===owner.instanceId&&d.kind===owner.kind&&d.status==='undone');
}
// The owner card and the command must use the same source. After a lock
// correction the draft may have changed, so only the sealed slots count.
function carriers(game,id){
  const s=game.state,key=gymKey(s),phase=s.phaseState?.[key],owner=source(s,id);
  if(!owner?.record||phase?.currentPhase!=='battle'||owner.record.sketchTraining?.[key])return [];
  const team=s.battleTeams?.[key]?.[id];
  if(team?.locked){
    if(!correctable(game,id))return [];
    return (team.lockedSlots||[]).filter(slot=>slot.pokemonRecordId&&hasSketch(slot.setSnapshot?.moves));
  }
  const format=game.formatTeamLedger?.[key],step=phase.battlePhase?.substep||'teamPreparation';
  const openRosterLock=step==='teamPreview'&&['selection','counter-team'].includes(format?.stage)&&
    format.participants?.some(p=>p.playerId===id&&p.kind==='open-roster'&&!!p.counter===(format.stage==='counter-team'))&&!format.choices?.[id];
  if(!openRosterLock&&!['teamPreparation','teamSubmissionLock','teamLock'].includes(step))return [];
  const draftId=s.teambuilder?.activeBuildByPlayerId?.[id],draft=s.teambuilder?.buildsByPlayerId?.[id]?.find(b=>b.id===draftId);
  if(draft?.series!==s.series||Number(draft?.gym)!==Number(s.gym))return [];
  return (draft.slots||[]).filter(slot=>slot.pokemonRecordId&&hasSketch(slot.moves));
}
function change(state,row,reverse=false){
  const record=counters.record(state,row.playerId,row.kind),from=reverse?row.after:row.before,to=reverse?row.before:row.after;
  if(record?.instanceId!==row.instanceId||!equal(record.sketchTraining?.[row.key]||null,from))
    throw Error('Restore the corresponding Painter and training decision first.');
  const map={...record.sketchTraining},updated={...record};
  if(to)map[row.key]=to;else delete map[row.key];
  if(Object.keys(map).length)updated.sketchTraining=map;else delete updated.sketchTraining;
  counters.write(state,row.playerId,row.kind,updated);
}
function execute(game,userId,c,now){
  const fail=(error,status=409)=>({ok:false,status,error});
  if(!require('./room-authority').controlledTrainerIds(game,userId).includes(c.playerId))return fail('Choose training for your own Trainer.',403);
  if(![c.requestId,c.pokemonId,c.gymId].every(x=>typeof x==='string'&&x.length&&x.length<=160))return fail('Choose one Sketch carrier.',400);
  const fingerprint=JSON.stringify([c.command,c.playerId,c.gymId,c.pokemonId]);
  const receipt=game.playerTeamReceipts?.find(r=>r.userId===userId&&r.requestId===c.requestId);
  if(receipt)return receipt.fingerprint===fingerprint?{ok:true,game,duplicate:true}:fail('Request ID already used.');
  const s=game.state,id=c.playerId,key=gymKey(s),owner=source(s,id),phase=s.phaseState?.[key];
  if(c.expectedVersion!==game.version||key!==c.gymId||!owner?.record||phase?.currentPhase!=='battle'||owner.record.sketchTraining?.[key])return fail('Refresh the current Painter Team Lock.');
  if(!carriers(game,id).some(slot=>slot.pokemonRecordId===c.pokemonId))
    return fail('Choose a Pokémon carrying Sketch on your current Team Lock draft.');
  const next=structuredClone(game),decisionId=randomUUID();
  const patch={key,playerId:id,kind:owner.kind,instanceId:owner.instanceId,before:null,after:{playerId:id,pokemonId:c.pokemonId,series:s.series,gym:Number(s.gym),earned:false}};
  change(next.state,patch);
  (next.undoFoundation||={decisions:[],requests:[],receipts:[]}).decisions.push({...patch,id:decisionId,type:'undoSketchTraining',status:'available',series:s.series,gym:s.gym});
  (next.state.log||=[]).unshift({id:decisionId,type:'sketch-training',action:'class',category:'classes',playerIds:[id],playerId:id,series:s.series,gym:s.gym,phase:'battle',timestamp:now,item:'Made a private Sketch Training selection.',undoable:true});
  (next.playerTeamReceipts||=[]).push({userId,requestId:c.requestId,fingerprint});
  next.version++;next.updatedAt=now;return {ok:true,game:next};
}
function lockError(state,id,team){
  const pending=source(state,id)?.record?.sketchTraining?.[gymKey(state)];
  return pending&&!carrier(team,pending.pokemonId)?'Bring the selected Sketch carrier or undo the training selection.':'';
}
function settle(state,battle){
  const key=gymKey(battle),patch=[];
  for(const p of battle.players){
    const owner=source(state,p.id),before=owner?.record?.sketchTraining?.[key];
    if(!before||before.earned)continue;
    const team=battle.battleTeams?.[key]?.[p.id];
    const after=team?.locked&&carrier(team,before.pokemonId)?{...before,earned:true}:null;
    const row={key,playerId:p.id,kind:owner.kind,instanceId:owner.instanceId,before,after};
    change(state,row);patch.push(row);
  }
  return patch;
}
function reason(game,d){
  const s=game.state,record=counters.record(s,d.playerId,d.kind);
  if(gymKey(s)!==d.key||record?.instanceId!==d.instanceId||!equal(record.sketchTraining?.[d.key],d.after)||
    s.gymResults?.some(r=>r.key===d.key&&!r.undone))return 'Undo dependent payout or Class changes before Sketch Training.';
  return '';
}
function expire(game,previous,patch,now){
  const state=game.state,timing=require('./provisional-declaration-runtime');
  if(!previous||gymKey(previous)!==gymKey(state)||timing.phaseFor(state)!=='shop'||
    timing.phaseStateRecord(previous)?.flowState==='endGym'||timing.phaseStateRecord(state)?.flowState!=='endGym')return;
  const before=state.classStateByPlayerId,secondary=state.doubleMajor;
  for(const [kind,records] of [['primary',before],['secondary',secondary?.byPlayerId]])for(const [id,record] of Object.entries(records||{})){
    for(const [key,row] of Object.entries(record.sketchTraining||{})){
      if(key===gymKey(state)&&row.earned)continue;
      change(state,{key,kind,instanceId:record.instanceId,playerId:id,before:row,after:null});
    }
  }
  if(state.classStateByPlayerId===before&&state.doubleMajor===secondary)return;
  if(state.doubleMajor!==secondary)
    patch.doubleMajor={before:patch.doubleMajor?.before??secondary,after:structuredClone(state.doubleMajor)};
  if(state.classStateByPlayerId!==before){
    const prior=(patch.fields||=[]).find(field=>field.key==='classStateByPlayerId');
    if(prior)prior.after=structuredClone(state.classStateByPlayerId);
    else patch.fields.push({key:'classStateByPlayerId',before,after:structuredClone(state.classStateByPlayerId)});
  }
  const entry={id:'sketch-expiry:'+gymKey(state),type:'sketch-training-expiry',action:'class',category:'classes',
    series:state.series,gym:state.gym,phase:'shop',timestamp:now,item:'Sketch Training expired.',undoable:false};
  (state.log||=[]).unshift(entry);(patch.log||=[]).push(entry);
}
function snapshotConflict(game,next){
  if(!game.state) return Object.values(next.classStateByPlayerId||{}).some(record=>Object.keys(record?.sketchTraining||{}).length)
    ? 'Sketch Training requires the private Team Lock or payout command.' : '';
  for(const kind of ['primary','secondary'])for(const id of new Set([...(game.state.players||[]),...(next.players||[])].map(p=>p.id))){
    const before=counters.record(game.state,id,kind),after=counters.record(next,id,kind);
    if(!equal(before?.sketchTraining||{},after?.sketchTraining||{}))return 'Sketch Training requires the private Team Lock or payout command.';
  }
  return '';
}
module.exports={execute,lockError,settle,change,reason,expire,snapshotConflict,correctable,carriers};

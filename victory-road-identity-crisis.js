'use strict';
// Temporary primary Classes use the Modifier's exact identity/restore contract.
// Each reward retains its own schedule; copied secondary Classes remain separate.
const equal=require('node:util').isDeepStrictEqual;
const key=s=>`${s.series}:G${Number(s.gym)}`;
const field='victoryRoadIdentityCrisis';
const pending=s=>(s?.[field]||[]).filter(r=>r.status!=='completed');
function reserved(state){return pending(state).flatMap(r=>[...r.allocation.map(a=>a.className),...Object.values(r.originals||{}).map(o=>o.trainerClass)]);}
function locked(state,id){return pending(state).some(r=>r.allocation.some(a=>a.playerId===id));}
function schedule(game,roll,allocation,plan,sourceId,now){
  const state={...game.state,lingeringStatuses:structuredClone(game.state.lingeringStatuses||[]),classStateByPlayerId:structuredClone(game.state.classStateByPlayerId||{})};
  if(pending(state).some(r=>r.sourceId===sourceId))throw Error('This temporary Class assignment is already saved.');
  for(const row of allocation){
    if(require('./class-lifecycle').inspect(state,row.playerId).status!=='active')throw Error('Verify the original Class history before assigning temporary Classes.');
  }
  require('./effect-protection-runtime').commitPrepared(state,plan.presenceChanges);
  for(const c of plan.protectionChanges)state.lingeringStatuses[state.lingeringStatuses.findIndex(s=>s.id===c.id)]=structuredClone(c.after);
  const record={sourceId,rollId:roll.id,series:state.series,gym:Number(state.gym),status:allocation.length?'scheduled':'completed',allocation:structuredClone(allocation),before:structuredClone(plan.before),coveredGymKeys:[],createdAt:now};
  state[field]=[...(state[field]||[]),record];
  return {state,summary:`Identity Crisis scheduled ${allocation.length} temporary Classes for the next two Gyms.`,patch:{before:[],after:[],beforeStatuses:[],afterStatuses:[]}};
}
function patchRecord(patch,name,before,after){patch[name]={before:patch[name]?.before??structuredClone(before),after:structuredClone(after)};}
function activate(game,now,patch={}){
  const state=game.state,rows=pending(state).filter(r=>r.status==='scheduled'&&require('./temporary-vending-rules').elapsed(state,r)>0);
  if(!rows.length)return;
  const before=structuredClone(state[field]);
  for(const record of rows){
    for(const row of record.allocation){
      const p=state.players.find(p=>p.id===row.playerId),old=record.before.find(p=>p.playerId===row.playerId);
      if(!p||p.trainerClassInstanceId!==old.instanceId||p.trainerClass!==old.className)throw Error('A reserved Identity Crisis Class changed before activation.');
    }
    const replacement=require('./modifier-identity-crisis').replaceClasses(state,state,{id:record.sourceId},record.allocation,now).state;
    record.originals=replacement.identityCrisis.originals;record.status='active';record.activatedGymKey=key(state);
    for(const row of record.allocation){
      const a=state.players.find(p=>p.id===row.playerId),b=replacement.players.find(p=>p.id===row.playerId);
      (patch.classIdentities||=[]).push({playerId:a.id,before:{trainerClass:a.trainerClass,trainerClassInstanceId:a.trainerClassInstanceId},after:{trainerClass:b.trainerClass,trainerClassInstanceId:b.trainerClassInstanceId}});
    }
    const earlier=patch.fields?.find(c=>c.key==='classStateByPlayerId');
    if(earlier)earlier.after=structuredClone(replacement.classStateByPlayerId);
    else (patch.fields||=[]).push({key:'classStateByPlayerId',before:structuredClone(state.classStateByPlayerId),after:structuredClone(replacement.classStateByPlayerId)});
    state.players=replacement.players;state.classStateByPlayerId=replacement.classStateByPlayerId;
  }
  patchRecord(patch,field,before,state[field]);
}
function settle(game,previous,patch,now){
  const state=game.state,phase=require('./provisional-declaration-runtime');
  if(!previous)return;
  if(key(previous)!==key(state))activate(game,now,patch);
  if(key(previous)!==key(state)||phase.phaseStateRecord(previous)?.flowState==='endGym'||phase.phaseStateRecord(state)?.flowState!=='endGym')return;
  const rows=pending(state).filter(r=>r.status==='active'&&!r.coveredGymKeys.includes(key(state)));
  if(!rows.length)return;
  const before=structuredClone(state[field]);
  for(const record of rows){
    record.coveredGymKeys.push(key(state));
    if(record.coveredGymKeys.length<2)continue;
    const temporary={state:{...state,identityCrisis:{sourceId:record.sourceId,gymKey:record.activatedGymKey,pausedGymKeys:record.coveredGymKeys,originals:record.originals}}};
    const inverse={fields:patch.fields||[],classIdentities:patch.classIdentities||[]};
    require('./modifier-identity-crisis').settle(temporary,{id:record.sourceId},inverse);
    state.players=temporary.state.players;state.classStateByPlayerId=temporary.state.classStateByPlayerId;
    patch.fields=inverse.fields;patch.classIdentities=inverse.classIdentities;
    record.status='completed';record.restoredAt=now;
  }
  patchRecord(patch,field,before,state[field]);
}
function restore(game,incoming){
  if(Object.hasOwn(incoming,field))return 'Temporary Victory Road Class history requires server commands.';
  const state=game.state||{};
  const identity=s=>(s.players||[]).filter(p=>locked(state,p.id)).map(p=>[p.id,p.trainerClass,p.trainerClassInstanceId,s.classStateByPlayerId?.[p.id]]);
  if(!equal(identity(state),identity(incoming)))return 'Reserved temporary Classes require server commands.';
  if(Object.hasOwn(state,field))incoming[field]=state[field];
  return '';
}
module.exports={schedule,activate,settle,restore,reserved,locked};

'use strict';
const smog=require('./victory-road-smog');
const commands=['smog-lock','smog-protect','smog-presence','smog-undo-lock','smog-restart','smog-reopen'];
function correctable(game){
  const rows=(game.gymEventEngine?.procedures||[]).filter(p=>p.series===game.state.series&&p.gym===game.state.gym&&p.timing==='gym-opening');
  const row=rows.find(p=>p.eventId==='clear-smog'&&p.picks?.length);
  if(!row||rows.slice(rows.indexOf(row)+1).some(p=>!['scheduled','cancelled-by-undo'].includes(p.status)))return null;
  return row;
}
function correct(game,row,playerId){
  if(playerId&&!row.picks.some(p=>p.playerId===playerId))throw Error('That Trainer has no locked choice.');
  if(row.patch){
    const reason=smog.reason(game.state,row.patch);if(reason)throw Error(reason);
    const payments=row.patch.insurancePayments||[];
    for(const payment of payments){
      const owner=game.state.players.find(p=>p.id===payment.playerId);
      const current=game.state.moneyLedger?.find(r=>r.id===payment.id);
      if(owner?.balance!==payment.balanceAfter||!require('node:util').isDeepStrictEqual(current,payment))
        throw Error('Reverse later Insurance Fraud payment or balance changes first.');
    }
    game.state=smog.reverse(game.state,row.patch);
    if(payments.length){
      game.state={...game.state,players:game.state.players.map(p=>{
        const payment=payments.find(r=>r.playerId===p.id);
        return payment?{...p,balance:payment.balanceBefore}:p;
      }),moneyLedger:game.state.moneyLedger.filter(r=>!payments.some(payment=>payment.id===r.id))};
    }
  }
  const {patch,completedAt,guardianChoices,guardian,presenceChoices,presence,revealed,...base}=row;
  const picks=playerId?row.picks.filter(p=>p.playerId!==playerId):[];
  const next={...base,picks,status:'choosing'};
  game.gymEventEngine={...game.gymEventEngine,procedures:game.gymEventEngine.procedures.map(p=>p===row?next:p)};
  return playerId?'Clear Smog · Reopened '+game.state.players.find(p=>p.id===playerId).name+'’s choice.':'Clear Smog restarted. All Trainers choose again.';
}
function view(state,row){
  if(row?.eventId!=='clear-smog')return null;
  const picks=row.picks||[];
  return {waiting:state.players.filter(p=>!picks.some(c=>c.playerId===p.id)).map(p=>p.id),
    canUndo:picks.length>0&&!row.revealed,guardian:row.guardian||null,presence:row.presence||null,
    revealed:row.revealed?picks:null};
}
function act(game,row,body,now){
  const state=game.state,picks=[...(row.picks||[])],choices={...row.guardianChoices};
  const playerId=body.playerId,presenceChoices={...row.presenceChoices};
  let update,summary='Clear Smog choice locked.';
  if(body.command==='smog-undo-lock'){
    if(!picks.length||row.revealed)throw Error('Only a sealed choice can be withdrawn.');
    picks.pop();summary='Latest sealed Clear Smog choice withdrawn.';
  }else if(body.command==='smog-lock'){
    if(row.revealed||picks.some(c=>c.playerId===playerId))throw Error('This choice is already locked.');
    if(body.targetId!==null&&!smog.candidates(state,playerId).some(p=>p.pokemonId===body.targetId&&p.trainerId!==playerId&&state.players.some(t=>t.id===p.trainerId)))throw Error('Choose an eligible rival Pokémon or skip.');
    picks.push({playerId,targetId:body.targetId});
  }else if(body.command==='smog-presence'){
    const pending=row.presence,ids=body.protectedIds;
    if(!pending||pending.playerId!==playerId||!Array.isArray(ids)||ids.length>pending.count||new Set(ids).size!==ids.length||ids.some(id=>!pending.pokemonIds.includes(id))||!require('./class-presence-counter').pendingSource(state,pending))throw Error('Choose only your threatened Pokémon, up to your available Presence.');
    presenceChoices[playerId]={target:structuredClone(pending),protect:ids.length>0,pokemonIds:ids};
  }else{
    const guardian=row.guardian;
    if(!guardian||guardian.playerId!==playerId||!Array.isArray(body.protectedIds)||(guardian.optional?body.protectedIds.length>guardian.count:body.protectedIds.length!==guardian.count)||
      new Set(body.protectedIds).size!==body.protectedIds.length||body.protectedIds.some(id=>!guardian.pokemonIds.includes(id)))throw Error('Choose the required Guardian Angel targets.');
    choices[playerId]=body.protectedIds;
  }
  update={...row,picks,status:'choosing'};
  if(picks.length===state.players.length){
    const ids=[...new Set(picks.filter(c=>c.targetId&&smog.candidates(state,c.playerId).some(p=>p.pokemonId===c.targetId&&p.trainerId!==c.playerId)).map(c=>c.targetId))];
    const result=smog.resolveTargets(game,ids,row.id,id=>picks.find(c=>c.targetId===id).playerId,'',choices,now,presenceChoices);
    Object.assign(update,{revealed:true,guardianChoices:choices,presenceChoices,presence:result.kind==='presence'?result.pending:null,guardian:result.kind==='presence'?null:result.pending||null});
    const names=picks.map(c=>`${state.players.find(p=>p.id===c.playerId)?.name}: ${c.targetId?(state.pokemonRecords.find(p=>p.id===c.targetId)?.name||'unavailable Pokémon'):'skipped'}`).join(' · ');
    summary='Clear Smog · '+names;
    if(result.state){
      game.state=result.state;
      const payments=[];
      for(const outcome of result.patch.smog.outcomes){
        if(outcome.result!=='resolved')continue;
        const owner=state.pokemonRecords.find(p=>p.id===outcome.pokemonId)?.trainerId;
        const actor=picks.find(p=>p.targetId===outcome.pokemonId)?.playerId;
        payments.push(...require('./insurance-fraud').award(state,game.state,{id:row.id,actorPlayerId:actor,phase:'start'},[owner],now));
      }
      if(payments.length)result.patch.insurancePayments=payments;
      Object.assign(update,{status:'completed',completedAt:now,patch:result.patch});
    }
  }
  game.gymEventEngine={...game.gymEventEngine,procedures:game.gymEventEngine.procedures.map(p=>p===row?update:p)};
  return summary;
}
function snapshotConflict(game,incoming){
  for(const row of game.gymEventEngine?.procedures||[]){
    if(row.eventId!=='clear-smog'||!row.patch)continue;
    const targets=row.patch.smog.outcomes.map(o=>o.pokemonId);
    const baseline={...game.state,interactionEvents:[{id:row.id,payload:{tokenId:'clear-smog',mutationState:'completed',targetPokemonIds:targets}}]};
    const ids=new Set([row.id]),project=require('./clear-smog-authority').view;
    if(!require('node:util').isDeepStrictEqual(project(baseline,game.state,ids),project(baseline,incoming,ids)))return 'Clear Smog development changes require authoritative commands.';
  }
  return '';
}
module.exports={commands,view,act,snapshotConflict,correctable,correct};

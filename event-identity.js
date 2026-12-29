'use strict';
const equal=require('node:util').isDeepStrictEqual;
const assignment=require('./class-shuffle-assignment');
const batch=require('./victory-road-class-shuffle');
const reversible=require('./victory-road-all-in-consequences');
const promotion=require('./victory-road-promotion');
const engine=require('./perk-acquisition').createEngine();
const supported=id=>['promotion','class-shuffle','perk-shuffle'].includes(id);
const addedCollections=['classChangeRecords','classAcquisitions','interactionEvents'];
function correctable(game){
  const rows=(game.gymEventEngine?.procedures||[]).filter(r=>r.series===game.state.series&&r.gym===game.state.gym&&r.timing==='gym-opening');
  return rows.findLast((r,i)=>r.identityEvent&&rows.slice(i+1).every(p=>['scheduled','cancelled-by-undo'].includes(p.status)));
}
function protectedParticipants(state,ids,row,now,s){
  const eligible=ids.filter(id=>!require('./token-control-effects').witnessProtectionReason(state,row.id,id)&&!require('./universal-defense').protectTrainer(state,id,row.id,now,s.guardianChoices));
  const protectedIds=require('./effect-protection-runtime').protectReward(state,row.eventId,eligible,s.presenceChoices||{});
  return eligible.filter(id=>!protectedIds.includes(id));
}
function options(state,s,id){
  const reserved=new Set(Object.values(s.choices));
  return promotion.candidates(state,id).map(p=>p.name).filter(name=>!reserved.has(name));
}
function resolve(game,row,s,now,random){
  const before=game.state,state={...before,classStateByPlayerId:structuredClone(before.classStateByPlayerId||{}),lingeringStatuses:structuredClone(before.lingeringStatuses||[])};
  try{
  game.state=state;
  if(row.eventId==='perk-shuffle'){
    const candidates=require('./victory-road-perk-shuffle').candidates(state).filter(p=>p.perkCount).map(p=>p.playerId);
    const ids=protectedParticipants(state,candidates,row,now,s);
    const result=engine.shuffleLoadouts(state,ids,null,row.id,now,s.replay);
    s.replay=result.replay;game.state=result.state;
    s.results=ids.map(playerId=>({playerId,value:s.replay.replays[playerId].results.map(p=>require('./team-access-context').perkDefinitions.find(d=>d.id===p.perkId).name).join(', ')}));
  }else{
    let plan;
    if(row.eventId==='class-shuffle'){
      const ids=protectedParticipants(state,state.players.filter(p=>!require('./class-lock').reason(state,p)).map(p=>p.id),row,now,s);
      plan=s.plan||assignment.allocate(state,row,ids,{draw:n=>Math.floor(random()*n)});
      assignment.validate(state,plan);
      if(!equal(plan.allocation.map(r=>r.playerId),ids))throw Error('Restore the original Class Shuffle participants.');
      s.plan=plan;
      delete s.presence;
      s.careerOffers ||= assignment.counselorOffers(state,plan,n=>Math.floor(random()*n));
      const pending=ids.find(id=>s.careerOffers[id]&&!s.careerSelections?.[id]);
      if(pending){
        // Protection counters commit with the final simultaneous assignment.
        s.careerPlayerId=pending;
        game.state=before;
        return;
      }
      plan={...plan,allocation:plan.allocation.map(p=>({...p,className:s.careerSelections?.[p.playerId]||p.className}))};
      assignment.validate(state,plan);
    }else{
      plan={before:state.players.map(p=>({playerId:p.id,className:p.trainerClass||''})),allocation:s.participants.map(playerId=>({playerId,className:s.choices[playerId]}))};
      if(plan.allocation.some(a=>!promotion.candidates(state,a.playerId).some(c=>c.name===a.className)))throw Error('Restore eligibility for the chosen Classes.');
    }
    const label=row.eventId==='promotion'?'Promotion':'Class Shuffle';
    const result=batch.commit(game,plan.allocation,{...plan,protectionChanges:[]},row.id,now,row.eventId,label);
    game.state=result.state;batch.attach(game,row,result,now);
    s.results=plan.allocation.map(r=>({playerId:r.playerId,value:r.className}));
  }
  }catch(error){game.state=before;if(error.guardianPending){s.guardian=error.guardianPending;return;}if(error.presencePending){s.presence=error.presencePending;return;}throw error;}
  delete s.presence;
  s.inverse=reversible.diff(before,game.state);
  for(const field of addedCollections){
    if(before[field]===game.state[field])continue;
    const existing=new Set((before[field]||[]).map(r=>r.id));
    for(const after of game.state[field]||[])if(!existing.has(after.id))s.inverse.changes.push({field,id:after.id,after:structuredClone(after)});
    if(before[field]===undefined)s.inverse.absent.push(field);
  }
  if(!equal(before.liveTable,game.state.liveTable))s.inverse.changes.push({field:'liveTable',whole:true,before:before.liveTable,after:game.state.liveTable});
}
function reverse(game,row,s){
  // Child decisions use their own authoritative checkpoints. Reverse in causal order.
  const children=(game.rebrandUndo||[]).filter(d=>d.status==='available'&&d.identityEventId===row.id).reverse();
  for(const d of children){
    Object.assign(game,require('./rebrand-acquisition').reverse(game,d.id));
    const entry=game.undoFoundation?.decisions.find(e=>e.id===d.id);if(entry)entry.status='undone';
  }
  if(reversible.reason(game.state,s.inverse))throw Error('Undo later Class or Perk changes before restarting this Event.');
  game.state=reversible.reverse(game.state,s.inverse);
  const childIds=new Set((game.state.players||[]).map(p=>row.id+':class:'+p.id));
  game.activity=(game.activity||[]).filter(e=>!childIds.has(e.id));
  delete s.inverse;delete s.results;
}
function act(game,row,body,now,random){
  const s=structuredClone(row.identityEvent||{choices:{}});
  if(['identity-restart','promotion-reopen'].includes(body.command)){
    if(body.command==='promotion-reopen'&&(row.eventId!=='promotion'||!Object.hasOwn(s.choices,body.playerId)))throw Error('No locked Promotion choice for this Trainer.');
    if(s.inverse)reverse(game,row,s);
    delete s.careerPlayerId;delete s.careerSelections;
    delete s.guardian;delete s.guardianChoices;delete s.presence;delete s.presenceChoices;
    if(body.command==='identity-restart')s.choices={};else delete s.choices[body.playerId];
  }else{
    if(s.inverse)throw Error('This Event has already resolved.');
    if(body.command==='identity-career'){
      const id=s.careerPlayerId;
      if(row.eventId!=='class-shuffle'||!id||id!==body.playerId||!['0','1'].includes(body.targetId)||
        !s.careerOffers[id][body.targetId])throw Error('Choose your current Career Counselor result.');
      (s.careerSelections||={})[id]=s.careerOffers[id][body.targetId];
      delete s.careerPlayerId;
    }else if(s.careerPlayerId)throw Error('Wait for the Career Counselor choice.');
    if(body.command==='identity-guardian'){
      if(!s.guardian || s.guardian.playerId!==body.playerId || typeof body.protect!=='boolean')throw Error('Choose for the current Guardian owner.');
      (s.guardianChoices||={})[body.playerId]=body.protect?[body.playerId]:[];
      delete s.guardian;
    }
    if(body.command==='identity-presence'){
      const pending=s.presence;if(!pending||pending.playerId!==body.playerId||typeof body.protect!=='boolean'||!require('./class-presence-counter').pendingSource(game.state,pending))throw Error('Choose for the current Presence owner.');
      (s.presenceChoices||={})[body.playerId]={target:structuredClone(pending),protect:body.protect};
    }
    if(row.eventId==='promotion'){
      s.participants ||= game.state.players.filter(p=>promotion.candidates(game.state,p.id).length).map(p=>p.id);
      if(body.command==='promotion-pick'){
        if(!s.participants.includes(body.playerId)||s.choices[body.playerId]||!options(game.state,s,body.playerId).includes(body.targetId))throw Error('Choose an available replacement Class for your Trainer.');
        s.choices[body.playerId]=body.targetId;
      }else if(body.command!=='advance'||row.identityEvent)throw Error('Finish the Promotion choices.');
    }else if(!['advance','identity-presence','identity-guardian','identity-career'].includes(body.command))throw Error('Advance to resolve this shuffle.');
    if(row.eventId!=='promotion'||s.participants.every(id=>s.choices[id]))resolve(game,row,s,now,random);
  }
  const status=s.inverse?'completed':'choosing';
  game.gymEventEngine={...game.gymEventEngine,procedures:game.gymEventEngine.procedures.map(r=>r.id===row.id?{...r,identityEvent:s,status}:r)};
  return ({'promotion':'Promotion','class-shuffle':'Class Shuffle','perk-shuffle':'Perk Shuffle'})[row.eventId]+(s.inverse?' resolved.':body.command==='promotion-pick'?' choice locked.':' awaits resolution.');
}
function view(game,row){
  if(!row)return null;
  const s=row.identityEvent;
  return {sourceId:row.id,eventId:row.eventId,careerPlayerId:s.careerPlayerId,presence:s.presence,guardian:s.guardian,results:s.results,choices:s.choices,available:Object.fromEntries((s.participants||[]).filter(id=>!s.choices[id]).map(id=>[id,options(game.state,s,id)]))};
}
module.exports={act,correctable,supported,view};

'use strict';
const rules=require('./ban-point-ballot');
const source=require('./pandaemonium-source');
const consequences=require('./pandaemonium-consequences');
const counter=require('./class-presence-counter');
const direct=require('./direct-bans');
function statusOf(s) {
  return s.consequences.phase==='bans'?'voting':s.consequences.phase;
}

function reopenDirect(game,row,playerId,unbanOnly,now) {
  const s=row.ballot;
  let {state,session}=direct.restart(game,s);
  const keep=new Set();
  // Reopening an earlier turn invalidates every later Ban. Unbans were simultaneous.
  if (playerId) {
    for (const [id,keys] of Object.entries(s.consequences.choices.choices)) {
      if (unbanOnly&&id===playerId) continue;
      ({state,session}=direct.act({state},session,id,keys,true,now));
      keep.add('ban-unban:'+id);
    }
    if (!unbanOnly) for (const p of s.participants) {
      if (p.playerId===playerId) break;
      const keys=s.ballots[p.playerId].map(r=>r.speciesKey);
      ({state,session}=direct.act({state},session,p.playerId,keys,false,now));
      keep.add('ban-lock:'+p.playerId);
    }
  }
  game.state=state;
  const retained=d=>keep.has(d.command+':'+d.playerId);
  session.copyDecisions=(s.copyDecisions||[]).filter(retained);
  for (const d of (s.copyDecisions||[]).slice().reverse()) {
    if (!retained(d)) require('./class-copy-customization').reopen(game,d.id);
  }
  const {completedAt,...base}=row;
  game.gymEventEngine={...game.gymEventEngine,procedures:game.gymEventEngine.procedures.map(p=>
    p===row?{...base,ballot:session,status:statusOf(session)}:p)};
}
function applyBans(game,session,row,now){
 const applied=consequences.begin(game,session,now,source.pool(game.state),row.eventId==='ban-list'?'Ban List':'Pandaemonium');
 applied.session={...applied.session,presence:null};
 return {...applied,status:row.eventId==='pandaemonium'&&applied.session.consequences.choices.requiredCount?'unbans':'completed'};
}
const supported=row=>['ban-list','pandaemonium'].includes(row?.eventId);
function act(game,row,body,now,random){
  let session=row.ballot,status=row.status,message;
  if(body.command==='advance'){
    if(session)throw Error('Finish the current Event ballot first.');
    const state=game.state,previous=Number(state.gym)-1;
    const ranks=source.standings({...state,gym:previous});
    session=direct.create(state,row.id,ranks,row.eventId==='pandaemonium');
    status=statusOf(session);
    message=status==='unbans'?'Each Trainer chooses one Unban.':status==='completed'?'No eligible species to Ban.':'Choose direct Bans in reverse Series order.';
  }else if(session?.direct){
    if(!['ban-lock','ban-unban'].includes(body.command)||body.allocations!==undefined)throw Error('Choose species directly.');
    const unban=body.command==='ban-unban';
    const result=direct.act(game,session,body.playerId,body.speciesKeys,unban,now);
    const name=game.state.players.find(p=>p.id===body.playerId).name;
    game.state=result.state;
    message=unban?name+' chose an Unban.':name+' Banned '+body.speciesKeys.map(k=>session.eligibleSpecies.find(p=>p.speciesKey===k).name).join(', ')+'.';
    session=result.session;
    status=statusOf(session);
    if(unban&&status!=='unbans')message+=' Unbanned '+session.consequences.unbannedSpecies.map(p=>p.name).join(', ')+'.';
  }else{
    const player=session?.participants.find(p=>p.playerId===body.playerId);
    if(!player)throw Error('No Event ballot for this Trainer.');
    if(body.command==='ban-lock'){
      if(status!=='voting'||Object.hasOwn(session.ballots,player.playerId))throw Error('This ballot is already locked or unavailable.');
      session={...session,ballots:{...session.ballots,[player.playerId]:rules.allocationsFor(body.allocations,player,session.eligibleSpecies)}};
      message='Ban Point ballot locked.';
      if(Object.keys(session.ballots).length===session.participants.length){
        const totals=new Map(session.eligibleSpecies.map(p=>[p.speciesKey,0]));
        for(const vote of Object.values(session.ballots).flat())totals.set(vote.speciesKey,totals.get(vote.speciesKey)+vote.points);
        const ranked=Array.from(totals,([speciesKey,points])=>({speciesKey,points})).filter(p=>row.eventId==='ban-list'||p.points>0);
        const outcomeKey=require('node:crypto').createHash('sha256').update(JSON.stringify(ranked)).digest('hex');
        const result=session.savedResults?.[outcomeKey]||rules.resolveCutoff(ranked,{draw:n=>Math.floor(random()*n)});
        session={...session,stage:'resolved',result,savedResults:{...session.savedResults,[outcomeKey]:result},totals:ranked.filter(p=>p.points).sort((a,b)=>b.points-a.points)};
        const applied=applyBans(game,session,row,now);
        session=applied.session;game.state=applied.state;
        status=applied.status;
        const name=k=>session.eligibleSpecies.find(p=>p.speciesKey===k).name;
        message=(status==='presence'?'Ban results saved; waiting for Presence. ':'')+'Ban ballot resolved. Totals: '+(session.totals.map(p=>name(p.speciesKey)+' '+p.points).join(', ')||'no points assigned')+'. Banned: '+(result.selected.map(p=>name(p.speciesKey)).join(', ')||'none')+'.';
      }
    }else{
      if(body.command==='ban-presence'){
        throw Error('Presence cannot prevent species Bans. Reopen the ballot to clear an older pending choice.');
      }
      if(status!=='unbans')throw Error('No direct Unban choices are pending.');
      const applied=consequences.choose(game,session,player.playerId,body.speciesKeys,now);
      session=applied.session;game.state=applied.state;message='Direct Unban choices locked.';
      if(session.consequences.phase==='acquisition'){
        session={...session,consequences:{...session.consequences,phase:'completed'}};
        status='completed';message='Pandaemonium unbanned '+session.consequences.unbannedSpecies.map(p=>p.name).join(', ')+'.';
      }
    }
  }
  if(['ban-lock','ban-unban'].includes(body.command)){
    const id=JSON.stringify([session.id,body.command,body.requestId]);
    session.copyDecisions=[...(session.copyDecisions||[]),{id,playerId:body.playerId,command:body.command}];
    require('./class-copy-customization').closeWindow(game,body.playerId,id,{directUndo:true});
  }
  game.gymEventEngine={...game.gymEventEngine,procedures:game.gymEventEngine.procedures.map(p=>p===row?{...p,status,ballot:session,...(status==='completed'?{completedAt:now}:{})}:p)};
  return message;
}
function view(row){
  if(!supported(row)||!row.ballot)return null;
  const s=row.ballot,unban=row.status==='unbans',locks=unban?s.consequences.choices.choices:s.ballots;
  if(s.direct){
    const turn=direct.turn(s);
    return {direct:true,name:s.panda?'Pandaemonium':'Ban List',unban,
      participants:unban?s.participants.filter(p=>!Object.hasOwn(locks,p.playerId)):turn?[turn]:[],
      pool:unban?s.consequences.choices.pool:s.eligibleSpecies,
      count:unban?1:Math.min(turn?.allowance||0,s.eligibleSpecies.length)};
  }
  return {presence:s.presence||null,name:row.eventId==='ban-list'?'Ban List':'Pandaemonium',unban,participants:s.participants.filter(p=>!Object.hasOwn(locks,p.playerId)),
    pool:unban?s.consequences.choices.pool:s.eligibleSpecies,count:unban?s.consequences.choices.requiredCount:0};
}
function correctable(game){
  const rows=(game.gymEventEngine?.procedures||[]).filter(p=>p.series===game.state.series&&p.gym===game.state.gym&&p.timing==='gym-opening');
  return rows.findLast((r,i)=>supported(r)&&r.ballot&&rows.slice(i+1).every(p=>['scheduled','cancelled-by-undo'].includes(p.status)));
}
function restart(game,row,playerId,unbanOnly,now){
  const s=row.ballot;
  if(playerId&&!Object.hasOwn(unbanOnly?s.consequences?.choices.choices||{}:s.ballots,playerId))throw Error('That Trainer has no locked choice to reopen.');
  if(s.direct)return reopenDirect(game,row,playerId,unbanOnly,now);
  if(s.consequences){if((s.consequences.presencePatches||[]).some(p=>!counter.matches(game.state,p)))throw Error('Reverse later Presence spending before correcting this ballot.');game.state=consequences.undo(game,s).state;for(const p of s.consequences.presencePatches||[])counter.restore(game.state,p);}
  const ballots=playerId?{...s.ballots}:{};
  if(playerId&&!unbanOnly)delete ballots[playerId];
  let ballot={id:row.id,participants:s.participants,eligibleSpecies:s.eligibleSpecies,savedResults:s.savedResults||{},ballots,stage:'voting'};
  if(unbanOnly){
    const applied=applyBans(game,{...ballot,stage:'resolved',result:s.result,totals:s.totals,presenceChoices:s.presenceChoices},row,now);if(applied.status==='presence')throw Error('Restart the ballot to refresh changed Presence targets.');
    game.state=applied.state;ballot=applied.session;
    const choices={...s.consequences.choices.choices};delete choices[playerId];
    ballot.consequences.choices={...ballot.consequences.choices,choices};
  }
  const retained=[];
  for(const decision of (s.copyDecisions||[]).slice().reverse()){
    // Reopening a Ban discards all dependent Unbans. Reopening one Unban
    // preserves every other ballot and choice.
    const removed=unbanOnly ? decision.command==='ban-unban'&&decision.playerId===playerId
      : !playerId||decision.playerId===playerId||decision.command==='ban-unban';
    if(removed)require('./class-copy-customization').reopen(game,decision.id);
    else retained.push(decision);
  }
  if(retained.length)ballot.copyDecisions=retained.reverse();
  const {completedAt,...base}=row;
  game.gymEventEngine={...game.gymEventEngine,procedures:game.gymEventEngine.procedures.map(p=>p===row?{...base,ballot,status:unbanOnly?'unbans':'voting'}:p)};
}
function snapshotConflict(game,incoming){
  const equal=require('node:util').isDeepStrictEqual;
  for(const r of game.gymEventEngine?.procedures||[]){
    if(!r.ballot?.consequences)continue;
    const keys=r.ballot.direct?r.ballot.consequences.keys:[...r.ballot.result.selected,...(r.ballot.consequences.unbannedSpecies||[])].map(p=>p.speciesKey);
    if(!equal(consequences.legalityView(game.state,keys),consequences.legalityView(incoming,keys))||
      !equal((game.state.banlistHistory||[]).filter(h=>h.sourceEffectId===r.id),(incoming.banlistHistory||[]).filter(h=>h.sourceEffectId===r.id)))return 'Event ballot legality and history require authoritative commands.';
  }
  return '';
}
module.exports={act,view,supported,correctable,restart,snapshotConflict};

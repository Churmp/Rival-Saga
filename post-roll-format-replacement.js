'use strict';
const equal=require('node:util').isDeepStrictEqual;
const runtime=require('./victory-road-runtime');
function context(game,id){
  const rows=(game.formatReplacementLedger?.records||[]).filter(r=>r.id===id&&r.status!=='undone');
  if(rows.length!==1)throw Error('The Format replacement is missing or ambiguous.');
  const record=rows[0],state=game.state,rolls=(game.victoryRoad?.rolls||[]).filter(r=>r.id===record.sourceRollId),roll=rolls[0];
  if(rolls.length!==1||roll.gateId!=='format'||!['monotype','type-clause'].includes(roll.sliceId)||roll.rewardStatus!=='completed'||roll.playerId!==record.playerId||roll.placement!==record.placement)throw Error('The original Format reward changed.');
  const phase=state.phaseState?.[state.series+':G'+Number(state.gym)];
  if(record.coveredSeries!==state.series||record.coveredGym!==Number(state.gym)||phase?.currentPhase!=='battle'||!['teamPreparation','teamLock'].includes(phase.battlePhase?.substep))throw Error('Return to the replacement’s Team Building window.');
  if(Object.values(state.battleTeams?.[state.series+':G'+Number(state.gym)]||{}).some(t=>t.locked))throw Error('Resolve the Format replacement before Team Lock.');
  const event=state.interactionEvents?.filter(e=>e.id===record.id);
  if(event?.length!==1||event[0].sourceType!=='format-replacement'||event[0].payload?.formatReplacementId!==id||event[0].actorPlayerId!==record.playerId||!require('./interaction-situation-lifecycle').isBlocking(event[0]))throw Error('The replacement no longer has a pending required choice.');
  const expected=runtime.slicePool('format',roll.wheelPlacement ?? record.placement).map(({id,weight})=>({id,weight}));
  if(!equal(record.weightedCandidates,expected))throw Error('Reconcile the replacement wheel before rolling.');
  return record;
}
function pool(game,record){
  const rivals=(game.state.players||[]).filter(p=>p.id!==record.playerId),feasibility=require('./format-team-feasibility');
  return record.weightedCandidates.filter(candidate=>{
    if(!['monotype','type-clause'].includes(candidate.id))return true;
    const checks=rivals.map(p=>feasibility.assess(game.state,p.id,candidate.id));
    if(checks.some(c=>c.status==='blocked'))throw Error('Resolve the outstanding team feasibility check before rolling.');
    return checks.every(c=>c.status==='feasible');
  });
}
function save(game,record){
  game.formatReplacementLedger={...game.formatReplacementLedger,records:game.formatReplacementLedger.records.map(r=>r.id===record.id?record:r)};
}
function drawResult(candidates,random){
  return runtime.draw(candidates,random||(()=>require('node:crypto').randomInt(0x100000000)/0x100000000));
}
function draw(game,id,{random,now=new Date().toISOString()}={}){
  const record=context(game,id);
  if(record.status!=='awaitingReplacement'||record.draws?.length)throw Error('This replacement already has a saved result.');
  const candidates=pool(game,record),result=drawResult(candidates,random);
  const next={...game};save(next,{...record,...require('./perk-lucky-break').offerEligibility(game.state,record.playerId),status:'review',draws:[{result,at:now}],slicePool:candidates});return next;
}
function read(game,ref,{allowTerminal=false}={}){
  if(ref?.kind!=='format-replacement')throw Error('Select an exact Format replacement.');
  const record=context(game,ref.replacementId);
  if(!(record.status==='review'||allowTerminal&&record.status==='accepted')||!record.draws?.length||record.draws.some(d=>!record.weightedCandidates.some(c=>c.id===d.result)))throw Error('No saved replacement spin is awaiting review.');
  return {record,ownerPlayerId:record.playerId,revision:record.draws.length,identity:{replacementId:record.id,sourceRollId:record.sourceRollId,playerId:record.playerId,placement:record.placement,series:record.coveredSeries,gym:record.coveredGym}};
}
function replace(game,ref,value,{result,additional,random,now=new Date().toISOString()}={}){
  const current=read(game,ref);
  if(!equal(current.identity,value.identity)||current.revision!==value.revision)throw Error('The replacement spin changed.');
  const candidates=pool(game,current.record);
  if(result!==undefined&&!candidates.some(c=>c.id===result))throw Error('The saved replacement is no longer eligible.');
  if(additional!==undefined&&!candidates.some(c=>c.id===additional))throw Error('The extra Format is no longer eligible.');
  const chosen=result??drawResult(candidates,random);
  const {luckyEligible,...base}=current.record;
  const stamp=require('./perk-lucky-break').offerEligibility(game.state,base.playerId);
  save(game,{...base,...stamp,...(additional!==undefined&&stamp.luckyEligible?{additionalLucky:[
    ...(current.record.additionalFormats||[]).map((_,i)=>current.record.additionalLucky?.[i]||null),stamp.luckyEligible]}:{}),
    ...(additional!==undefined?{additionalFormats:[...(current.record.additionalFormats||[]),additional]}:{}),draws:[...current.record.draws,{result:chosen,at:now}],slicePool:candidates});
}
module.exports={context,pool,drawResult,draw,read,replace,canReroll:(game,value,actorId)=>actorId===value.ownerPlayerId};

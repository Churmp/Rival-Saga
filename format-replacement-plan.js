'use strict';
// Server-side, read-only preparation for a whole-reward replacement. The
// transition/roll transaction must persist this lineage before any new draw.
const feasibility=require('./format-team-feasibility');
const runtime=require('./victory-road-runtime');
function prepare(game,rollId,options={}){
  const rolls=(game.victoryRoad?.rolls||[]).filter(r=>r.id===rollId);
  if(rolls.length!==1)throw Error('The original Format reward is missing or ambiguous.');
  const roll=rolls[0],state=game.state;
  if(roll.gateId!=='format'||!['monotype','type-clause'].includes(roll.sliceId)||roll.rewardStatus!=='completed')throw Error('Recheck a completed team-constraint reward.');
  const family=(game.formatReplacementLedger?.records||[]).filter(r=>r.sourceRollId===rollId&&r.status!=='undone');
  const grants=[...(game.victoryRoad.grants||[]).filter(g=>g.rollId===rollId&&!g.reversedAt),...family.flatMap(r=>r.hostileGrants||[])];
  const ids=new Set(grants.flatMap(g=>g.trainingPatch?.restrictionOrder?.ids||[]));
  const statuses=(state.lingeringStatuses||[]).filter(s=>ids.has(s.id)&&s.type==='victory-road-format'&&['monotype','type-clause'].includes(s.format));
  if(!statuses.length)return {status:'unchanged'};
  const order=state.seriesOrder||['Kanto','Johto','Hoenn','Sinnoh','Unova','Kalos','Alola','Galar','Paldea'];
  const current=statuses.filter(s=>s.status==='active'&&(s.sourceType==='format-replacement'?s.payload?.coveredSeries===state.series&&Number(s.payload?.coveredGym)===Number(state.gym):order.includes(s.series)&&order.includes(state.series)&&(order.indexOf(state.series)-order.indexOf(s.series))*9+Number(state.gym)-Number(s.gym)===1));
  if(!current.length)return {status:'unchanged'};
  const checks=current.map(s=>({playerId:s.targetPlayerId,...feasibility.assess(state,s.targetPlayerId,s.format,options)}));
  if(checks.some(c=>c.status==='blocked'))return {status:'blocked',checks};
  if(!checks.some(c=>c.status==='impossible'))return {status:'unchanged',checks};
  return {status:'replacement-required',sourceRollId:roll.id,playerId:roll.playerId,placement:roll.placement,
    coveredSeries:state.series,coveredGym:Number(state.gym),checks,
    cancelStatusIds:statuses.filter(s=>s.status==='active').map(s=>s.id),
    cancelDelayedIds:(state.delayedEffects||[]).filter(d=>[rollId,...family.map(r=>r.id)].includes(d.rewardRollId)&&['pending','awaitingReturnResolution'].includes(d.status)).map(d=>d.id),
    // Preserve all original placement weights. Eligibility must be evaluated by
    // the future draw transaction; this is not a pool of implemented slices.
    weightedCandidates:runtime.slicePool('format',roll.wheelPlacement ?? roll.placement).map(({id,weight})=>({id,weight}))};
}
module.exports={prepare};

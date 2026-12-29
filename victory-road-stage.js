'use strict';
// Deliberately public presentation data. Never spread a roll or a reward choice here.
const runtime = require('./victory-road-runtime');
const catalog = require('./victory-road-catalog');
const entitlements = require('./victory-road-entitlements');

function spin(game, roll) {
  const gate = catalog.gates.find(g => g.id === roll.gateId);
  if (!gate) return null;
  const stage = roll.sliceId ? 'slice' : 'gate';
  const revision = Number(roll[stage === 'gate' ? 'gateRevision' : 'sliceRevision'] || 0);
  const events=game.victoryRoad?.events||[];
  let event;
  for(let i=events.length-1;i>=0;i--){const e=events[i];
    if(e.rollId===roll.id&&(stage==='gate' ? e.type==='victory-road-started'||e.stage==='gate'&&e.type==='victory-road-rerolled'
      : e.type==='victory-road-slice-selected'||e.stage==='slice'&&e.type==='victory-road-rerolled')){event=e;break;}
  }
  let pool, selectedId, name;
  if (stage === 'gate') {
    pool = (roll.gatePool || []).map(r => ({id:r.id, name:runtime.gateById(r.id).name.replace(/ Gate$/, ''), weight:r.weight}));
    selectedId = roll.gateId; name = gate.name;
  } else if (roll.tokenWheel?.landing) {
    // Acceptance refills the landed space; reconstruct only that visible landing, not a new draw.
    pool = roll.tokenWheel.slots.map(s => s.id === roll.tokenWheel.landing.id ? roll.tokenWheel.landing : s)
      .map(s => ({id:s.id, name:s.name, weight:1}));
    selectedId = roll.tokenWheel.landing.id; name = roll.tokenWheel.landing.name;
  } else {
    pool = (roll.slicePool || []).map(r => ({id:r.id, name:gate.slices.find(s => s.id === r.id)?.name || 'Reward', weight:r.weight}));
    selectedId = roll.sliceId; name = gate.slices.find(s => s.id === roll.sliceId)?.name || 'Saved reward';
  }
  // Old records without original odds remain readable; do not invent a wheel distribution.
  if (!pool.some(p => p.id === selectedId)) pool = [];
  return {key:JSON.stringify([roll.id,stage,revision,selectedId]), rollId:roll.id, stage, name,
    gateName:gate.name, selectedId, pool, at:event?.createdAt || roll.startedAt,
    chosen:stage === 'gate' && Boolean(roll.choiceEventId || roll.personalGateIds),
    accepted:Boolean(roll[stage === 'gate' ? 'gateAcceptedAt' : 'sliceAcceptedAt'])};
}
// Only turn ownership and the next destination are public. The wheel's
// result and legal choices still come from its controller-only endpoint.
function handoff(game,queue) {
  if(!queue || queue.length)return null;
  const state=game.state, phase=state.phaseState?.[state.series+':G'+Number(state.gym)];
  if(phase?.flowState!=='victoryRoad'||phase.currentPhase!=='battle-results')return null;
  const boundary=require('./post-payout-boundary');
  const result=boundary.currentResult(game);
  if(!result?.finalizedAt)return null;
  const wheels=(result.momentumRewards||[]).filter(r=>r.kind==='momentum-wheel' &&
    r.sourcePaymentId===result.paymentId && r.status==='pending');
  const pending=wheels.filter(r=>!require('./momentum-wheel').completed(game,result,r)).map(r=>r.playerId);
  const blocked=boundary.victoryRoadCompletionReason(game);
  const next=blocked?'interaction':pending.length?'momentum':boundary.shopReason(game)?'battle':'shopping';
  return {next,pending};
}

function view(game) {
  const queue=entitlements.sequence(game);
  const players = (game.state.players || []).map(player => {
    const q = runtime.qualification(game.state, player.id);
    const rolls = (game.victoryRoad?.rolls || []).filter(r => r.playerId === player.id && r.resultId === q.resultId);
    const latest = rolls.at(-1);
    const extra = (game.victoryRoad?.entitlements || []).filter(e => e.playerId === player.id && e.resultId === q.resultId && e.source === 'extra' && e.status === 'earned').length;
    const pending = rolls.some(r => !entitlements.complete(r));
    const skipped=entitlements.available(game,player.id).some(e=>entitlements.validForfeiture(game,e));
    return {playerId:player.id, name:player.name, placement:q.placement,
      status:pending ? 'Choosing' : extra ? 'Extra roll ready' : rolls.length ? 'Done' : skipped ? 'Forfeited' : q.ready ? 'Ready to roll' : 'Waiting for results',
      spin:latest ? spin(game, latest) : null};
  });
  if(queue)players.sort((a,b)=>a.placement-b.placement);
  return {version:game.version, players,queue,handoff:handoff(game,queue)};
}
module.exports = {spin, view, handoff};

'use strict';
const { isDeepStrictEqual: equal } = require('node:util');
const authority = require('./room-authority');
const timing = require('./provisional-declaration-runtime');
const modifiers = require('./modifier-selection');
const eventModifiers = require('./opening-event-modifiers');
const events = require('./event-pressure-engine');
const stages = ['incoming', 'gym-start', 'modifiers', 'events', 'setup', 'pre-gym', 'complete'];
const fail = reason => ({ ok: false, status: 409, reason });
const key = state => `${state.series}:G${state.gym}`;
function pendingReason(game, stage) {
  const s = game.state;
  if(s.classWindow?.gymKey===key(s)&&s.classWindow.status==='active')return 'Finish Class preparation first.';
  if (timing.blockingActivity(s, require('./interaction-situation-lifecycle').isBlocking)) return 'Resolve the current Live Referee interaction first.';
  if ((game.postRollWindows || []).some(row => ['decision','responding'].includes(row.status))) return 'Confirm the pending wheel result first.';
  if ((s.classAcquisitions || []).some(row => row.status !== 'completed')) return 'Confirm the pending Class result first.';
  if ((s.playerNotifications || []).some(row => ['daycare-tm-move','breeder-egg-move','dragons-den-reward'].includes(row.type) && row.status === 'pending')) return 'Complete the pending facility reward first.';
  if (stage === 'setup') {
    const procedure = game.gymEventEngine?.procedures.find(row => row.series === s.series && row.gym === s.gym && row.timing === 'gym-opening' && !['completed','resolved','cancelled-by-undo'].includes(row.status));
    if (procedure) return `Opening Event awaits its ${procedure.resolverBatch} resolver. It cannot be skipped.`;
    if (game.openingFlowLedger?.generation?.instances.some(row => row.status === 'pending')) return 'Complete the pending Modifier choices first.';
  }
  return '';
}
function order(state) {
  const players = state.players.map(p => p.id);
  if (state.gym === 1) return players;
  const previous = (state.gymResults || []).find(row => !row.undone && row.finalizedAt &&
    ((row.series === state.series && Number(row.gym) === state.gym - 1) || row.key === `${state.series}:G${state.gym - 1}`));
  const ids = previous?.placements?.slice().sort((a,b) => a.rank - b.rank).map(row => row.playerId);
  if (!ids || ids.length !== players.length || new Set(ids).size !== players.length || players.some(id => !ids.includes(id))) throw Error('Previous Gym placements are required for pre-Gym order.');
  return ids;
}
function execute(game, userId, body, { now, random } = {}) {
  const host = authority.ownerId(game) === userId;
  if (!userId) return { ok: false, status: 401, reason: 'Sign in before continuing opening.' };
  if (!host && body.command !== 'pass') return { ok: false, status: 403, reason: 'Only the host can advance automatic opening stages.' };
  if (!['start','advance','pass'].includes(body.command) || typeof body.requestId !== 'string' || !body.requestId.trim() || body.requestId.length > 160) return fail('Invalid opening command.');
  const existing = game.openingFlowLedger;
  const fingerprint = JSON.stringify([body.command,body.gymKey,body.profile || '',body.playerId || '']);
  const receipt = existing?.receipts.find(r => r.requestId === body.requestId);
  if (receipt) return receipt.userId === userId && receipt.fingerprint === fingerprint ? { ok: true, duplicate: true, game } : fail('Opening request identity changed.');
  if (!Number.isInteger(body.expectedVersion) || body.expectedVersion !== game.version) return fail('The game changed. Refresh before continuing opening.');
  if (body.gymKey !== key(game.state) || timing.phaseFor(game.state) !== 'start') return fail('Opening requires the current Gym Start.');
  let next = { ...game, state: { ...game.state } }, flow;
  try {
    if (body.command === 'start') {
      if (!game.state.testingTools?.freeMode) return fail('Combined opening is controlled Demo QA only. Natural generation is not enabled.');
      if (existing && (existing.gymKey === body.gymKey || existing.stage !== 'complete')) return fail('Resume the existing opening.');
      if (!['forecasts','prevented'].includes(body.profile)) return fail('Choose a named QA opening profile.');
      if (body.profile === 'prevented' && game.state.gym < 3) return fail('False Alarm is eligible from Gym 3.');
      if (game.gymEventEngine?.evaluations.some(row => row.gymKey === body.gymKey)) return fail('This Gym already has a separate Event evaluation.');
      flow = { id: `opening-flow:${game.id}:${body.gymKey}`, gymKey: body.gymKey, stage: 'incoming', profile: body.profile,
        order: order(game.state), cursor: 0, receipts: existing?.receipts || [], history: existing?.history || [],
        archives: [...(existing?.archives || []), ...(existing ? [{ id:existing.id,gymKey:existing.gymKey,profile:existing.profile,order:existing.order,generation:existing.generation,draws:existing.draws }] : [])],
        generation: modifiers.create({ id: `combined:${game.id}:${body.gymKey}`, gameId: game.id, series: game.state.series, gym: game.state.gym,
          instances: (game.state.modifierInstances||[]).filter(r=>r.gymKey===body.gymKey), context: { gym: game.state.gym, eventRules: {} }, now }), draws: [] };
    } else {
      if (!existing || existing.gymKey !== body.gymKey || existing.stage === 'complete') return fail('No pending opening.');
      flow = { ...existing, history: [...existing.history], receipts: [...existing.receipts] };
      const reason = pendingReason(game, flow.stage); if (reason) return fail(reason);
      if (flow.stage === 'pre-gym') {
        if (body.command !== 'pass' || body.playerId !== flow.order[flow.cursor]) return fail('Wait for the current Trainer’s pre-Gym decision.');
        if (!authority.controlledTrainerIds(game,userId).includes(body.playerId)) return { ok:false,status:403,reason:'You do not control this Trainer.' };
        flow.cursor++;
        if (flow.cursor === flow.order.length) flow.stage = 'complete';
      } else {
        if (body.command !== 'advance') return fail('This stage does not accept Trainer passes.');
        if (flow.stage === 'modifiers') {
          // Explicit named QA sources, never a reduced natural selection pool.
          if (!game.gymOpeningLedger?.instances.some(row => row.gymKey === flow.gymKey)) {
            const grant = require('./gym-opening-commands');
            for (const command of ['stage','resolve']) {
              const result = grant.execute(next, { command, gymKey: flow.gymKey, requestId: `${flow.id}:${command}`, expectedVersion: game.version }, userId, now);
              if (!result.ok) throw Error(result.reason); next = result.game;
            }
          } else if (game.state.gymOpening?.status !== 'resolved') throw Error('Resolve the staged League Stimulus first.');
          const generation = structuredClone(flow.generation);
          generation.instances.push({ instanceId: `${flow.id}:league-stimulus`, modifierId: 'league-stimulus', gymKey: flow.gymKey, source: 'controlled-qa', status: 'resolved', contributesToLoad: true });
          flow.draws = [...flow.draws];
          for (const id of [...eventModifiers.supported.filter(id => id !== 'false-alarm'), ...(flow.profile === 'prevented' ? ['false-alarm'] : [])]) {
            const definition = modifiers.catalog.entries.find(row => row.id === id);
            const result = modifiers.assess(definition, generation, eventModifiers.providers);
            if (result.status !== 'eligible') throw Error(`Modifier unavailable: ${id} (${result.reason}).`);
            let index = 0;
            if (result.legalParameters.length > 1) { const roll = random(); if (!Number.isFinite(roll) || roll < 0 || roll >= 1) throw Error('Invalid RNG.'); flow.draws.push({ modifierId:id,roll }); index = Math.floor(roll * result.legalParameters.length); }
            const parameters = result.legalParameters[index], applied = eventModifiers.providers[id].activateRules(generation.context, parameters);
            generation.context = applied.context;
            generation.instances.push({ instanceId:`${flow.id}:${id}`, modifierId:id, gymKey:flow.gymKey, series:game.state.series, gym:game.state.gym,
              source:'controlled-qa',activationOrder:generation.instances.length+1,parameters,status:'active',contributesToLoad:true,expiresAt:{series:game.state.series,gym:game.state.gym,boundary:'gym-end'} });
          }
          modifiers.validateInstances(generation.instances, flow.gymKey);
          generation.status = 'complete'; generation.finalLoad = modifiers.modifierLoad(generation.instances, flow.gymKey);
          flow.generation = generation;
        }
        if (flow.stage === 'events') {
          let ledger = events.begin(game.gymEventEngine, { gameId:game.id,series:game.state.series,gym:game.state.gym,now,random });
          ledger = events.evaluate(ledger, { gymKey:flow.gymKey,now,random,rules:flow.generation.context.eventRules });
          next.gymEventEngine = ledger;
        }
        flow.stage = stages[stages.indexOf(flow.stage)+1];
      }
    }
    flow.history = [...flow.history, { id:`opening-flow-log:${body.requestId}`,type:'opening-flow',timestamp:now,actorUserId:userId,stage:flow.stage,item:`Gym opening: ${flow.stage}.` }];
    flow.receipts = [...flow.receipts, { requestId:body.requestId,userId,fingerprint }];
    next.openingFlowLedger = flow;
    next.state = { ...next.state, openingFlow: { id:flow.id,gymKey:flow.gymKey,stage:flow.stage,profile:flow.profile,
      currentPlayerId:flow.stage==='pre-gym'?flow.order[flow.cursor]:null,
      events:(next.gymEventEngine?.procedures || []).filter(row=>row.series===game.state.series && row.gym===game.state.gym).map(row=>({name:events.catalog.entries.find(e=>e.id===row.eventId)?.name,timing:row.timing,status:row.status})),
      modifiers:flow.generation.instances.map(row=>({name:modifiers.catalog.entries.find(d=>d.id===row.modifierId).name,
        detail:row.parameters?.eventId ? events.catalog.entries.find(e=>e.id===row.parameters.eventId)?.name : row.parameters?.family ? events.catalog.families[row.parameters.family]?.name : ''})) },
      log:[flow.history.at(-1),...(next.state.log||[])] };
    if (['pre-gym','complete'].includes(flow.stage)) {
      const currentPhase = flow.stage === 'complete' ? 'action' : 'start';
      next.state.currentPhase = currentPhase; next.state.phase = currentPhase;
      next.state.phaseState = { ...next.state.phaseState, [flow.gymKey]: { ...next.state.phaseState?.[flow.gymKey], currentPhase,flowState:flow.stage==='complete'?'action':'preGym' } };
      if(flow.stage==='complete')next.state=require('./class-window-commands').gymEntry(game,next.state,now);
    }
    return { ok:true,game:next };
  } catch(error) { return fail(error.message); }
}
function snapshotConflict(game, next) {
  if (!equal(game.state?.openingFlow,next.openingFlow) || Object.hasOwn(next,'openingFlowLedger')) return 'Opening progression is server-owned.';
  const flow = game.openingFlowLedger;
  if (!flow) return '';
  for (const log of flow.history) if (!equal((next.log||[]).find(row=>row.id===log.id),log)) return 'Opening history must be retained.';
  if (flow.stage !== 'complete' && (key(next)!==flow.gymKey || !equal(next.phaseState,game.state.phaseState) || next.currentPhase!==game.state.currentPhase || next.phase!==game.state.phase)) return 'Finish all opening procedures and pre-Gym decisions first.';
  return '';
}
module.exports = { execute,snapshotConflict,pendingReason,order,stages };

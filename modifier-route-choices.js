'use strict';
const {createHash, randomInt, randomUUID} = require('node:crypto');
const authority = require('./room-authority');
const timing = require('./provisional-declaration-runtime');
const engine = require('./versions/next-action-phase/implementation/route-encounter-engine');
const signature = route => createHash('sha256').update(JSON.stringify(route)).digest('hex');
const fail = (reason, status = 409) => ({ok:false, status, reason});

function execute(game, userId, body, {now}) {
  const {playerId, modifierId, routeNumber, optionId, requestId} = body;
  const undo = body.command === 'undo-choice', survey = modifierId === 'route-survey';
  if (!userId || !(undo ? authority.ownerId(game) === userId : authority.controlledTrainerIds(game,userId).includes(playerId))) {
    return fail('This Route choice requires the controlling Trainer or an authorized host undo.',userId ? 403 : 401);
  }
  if (typeof requestId !== 'string' || !requestId.trim() || requestId.length > 160) return fail('A request ID is required.',400);
  const fingerprint = JSON.stringify([body.command,modifierId,body.gymKey,playerId,routeNumber,optionId]);
  const receipt = game.modifierEffectLedger?.receipts.find(row=>row.requestId===requestId);
  if (receipt) return receipt.userId===userId && receipt.fingerprint===fingerprint ? {ok:true,duplicate:true,game} : fail('Request ID already used.');
  const next = structuredClone(game), state = next.state, ledger = next.modifierEffectLedger;
  const instance = ledger?.instances.find(row=>row.gymKey===body.gymKey && row.modifierId===modifierId && row.status==='active' && !row.suppressed);
  const publicSource=state.modifierInstances?.find(row=>row.id===instance?.id&&row.status==='active'&&!row.suppressed);
  if (!instance || !publicSource || body.expectedVersion!==game.version || body.gymKey!==state.series+':G'+state.gym || timing.phaseFor(state)!=='action') return fail('Refresh the current Gym Action Phase.');
  const choices = instance.choices ||= [], prior = choices.find(row=>row.playerId===playerId);
  if (undo ? !prior : prior||instance.usedPlayerIds?.includes(playerId)) return fail(undo ? 'No Route choice to undo.' : 'This Trainer already used this Gym Modifier.');
  const series = state.v2?.routeEncounterBySeriesId?.[state.series];
  const route = series?.routes.find(row=>row.routeNumber===(undo ? prior.routeNumber : routeNumber));
  if (!route) return fail('Choose an initialized Route.');
  // A Roulette source can itself be undone and replayed after its Trainer choices are reversed.
  const roulette=instance.source==='modifier-roulette';
  const sourceKey=JSON.stringify([body.gymKey,modifierId,instance.id]);
  const replay=roulette?((ledger.rouletteRouteChoiceReplay||={})[sourceKey]||={}):(instance.routeChoiceReplay||={});
  if(roulette&&instance.routeChoiceReplay){
    Object.assign(replay,instance.routeChoiceReplay);
    delete instance.routeChoiceReplay;
  }
  if (undo) {
    if (signature(route)!==prior.after) return fail('Undo subsequent changes on this Route first.');
    if (survey) {
      if (prior.hadKnowledge) route.privateKnowledgeByPlayerId[playerId]=prior.previousKnowledge;
      else delete route.privateKnowledgeByPlayerId[playerId];
    } else route.suppressions=route.suppressions.filter(row=>row.suppressionId!==prior.suppressionId);
    choices.splice(choices.indexOf(prior),1);
    series.revision++;
  } else {
    const turn = timing.actionDecisionContext(state);
    if (timing.blockingActivity(state) || turn.operation || timing.activeDestinationCommit(turn.gymState)
      || (!(state.testingTools?.freeMode || state.testingTools?.ignoreTurnOrder) && turn.currentPlayerId!==playerId)) return fail('Choose during your open Action turn.');
    if (require('./temporary-vending-rules').locationBlocked(state,playerId,'routes')) return fail('Routes are unavailable this Gym.');
    const key = JSON.stringify([playerId,routeNumber,survey ? null : optionId]);
    const choice = {playerId,routeNumber};
    if (survey) {
      const known = new Set(require('./class-route-vision').known(state,route,playerId));
      const pool = route.residents.filter(row=>row.permanent!==false && !known.has(row.residentId)).map(row=>row.residentId);
      if (!pool.length) return fail('This Route has no unrevealed permanent residents.');
      let ids = replay[key];
      if (ids && !ids.every(id=>pool.includes(id))) return fail('Restore the saved survey residents before replaying this choice.');
      if (!ids) {
        ids=[];
        while (ids.length<5 && pool.length) ids.push(pool.splice(randomInt(pool.length),1)[0]);
        replay[key]=ids;
      }
      route.privateKnowledgeByPlayerId ||= {};
      choice.hadKnowledge=Object.hasOwn(route.privateKnowledgeByPlayerId,playerId);
      choice.previousKnowledge=route.privateKnowledgeByPlayerId[playerId] || [];
      route.privateKnowledgeByPlayerId[playerId]=[...choice.previousKnowledge,...ids].sort();
      series.revision++;
      choice.after=signature(route);
    } else {
      if (typeof optionId!=='string' || !route.residents.some(row=>row.battleTier?.id===optionId)) return fail('Choose an actual Battle Tier on this Route.');
      const scoped = require('./route-repel-context')(state,series);
      const seed = replay[key]?.seed || randomUUID();
      try {
        const result = engine.applyRouteRepel(scoped,{routeNumber,battleTierId:optionId,count:5,seed,
          source:{kind:'repel-grant',sourceEffectId:instance.id,playerId},context:{playerId,gym:Number(state.gym),phase:'action'}});
        const ids=result.suppression.residentIds;
        if (replay[key] && JSON.stringify(ids)!==JSON.stringify(replay[key].ids)) return fail('Restore the saved Repel candidates before replaying this choice.');
        replay[key]={seed,ids};
        state.v2.routeEncounterBySeriesId[state.series]=result.state;
        choice.suppressionId=result.suppression.suppressionId;
        choice.after=signature(result.state.routes.find(row=>row.routeNumber===routeNumber));
      } catch(error) { return fail(error.message); }
    }
    choices.push(choice);
  }
  publicSource.completedPlayerIds=[...new Set([...(instance.usedPlayerIds||[]),...choices.map(row=>row.playerId)])];
  const event={id:'modifier-audit:'+requestId,type:'gym-modifier',command:body.command,modifierId,instanceId:instance.id,
    actorUserId:userId,timestamp:now,item:(undo?'Host reversed ':'A Trainer used ')+(survey?'Route Survey.':'Repel Grant.')};
  ledger.events.push(event); ledger.receipts.push({requestId,userId,fingerprint});
  (state.log ||= []).unshift(event);
  return {ok:true,game:next};
}
module.exports={execute};

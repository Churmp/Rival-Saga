'use strict';
(function(root,factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(
    require('./pokemon-identity'),require('./perk-runtime'),()=>require('./pokemon-build-data').pokemon);
  else root.SagaBulletinGameplay = factory(root.SagaPokemonIdentity,root.SagaPerkRuntime,()=>root.rivalSagaBuildData?.pokemon);
})(globalThis,function(identity,perks,catalog) {
  const rules = {
    'Close A Deal': e => e.trade,
    'First Come, First Served': e => e.firstRolls >= 2,
    'Regional Scout': e => e.routes >= 2,
    'Buff Up': e => e.buff,
    'Beat The House': e => e.corner >= 1,
    'High Roller': e => e.corner >= 2,
    'Hot Streak': e => e.corner >= 3,
    'Training Pays Off': e => e.wins.some(g => g.team.some(p => e.trained.has(p.pokemonId))),
    'Grudge Match': e => e.wins.some(g => e.rites.has(g.opponent)),
    'Perfect Prep': e => e.preview && e.party?.shared === 1,
    'Specialist': e => e.wins.some(g => g.lineup?.shared >= 2),
    'Gym Leader Apprentice': e => e.wins.some(g => g.lineup?.shared >= 3),
    'Monotype Master': e => e.wins.some(g => g.lineup?.shared >= 4),
    'No Repeats': e => e.party?.shared === 1 && e.wins.filter(g => g.lineup?.shared === 1).length >= 2,
    'Regional Pride': e => e.wins.some(g => g.lineup?.regional >= 3),
    'Purist': e => e.wins.some(g => g.lineup?.natural),
    'Bare Knuckle': e => e.wins.some(g => g.lineup?.bare),
    'Bare Knuckle Champion': e => e.wins.filter(g => g.lineup?.bare).length >= 2,
    'Sabotage': e => e.targets.size >= 1,
    'Hit List': e => e.targets.size >= 2,
    'Bully': e => e.targets.size >= 4,
    'Overtime': e => e.effects.size >= 5,
    'Taboo': e => e.taboo,
    'Raw Talent': e => e.endGym && !e.usedSince
  };
  const regions = ['Kanto','Johto','Hoenn','Sinnoh','Unova','Kalos','Alola','Galar','Paldea'];
  const dexEnds = [151,251,386,493,649,721,809,905,1025];
  const key = identity.teambuilderDataKey;
  function region(name,data) {
    const form = name.match(/-(alola|galar|hisui|paldea)(-|$)/)?.[1];
    return form ? ({alola:'Alola',galar:'Galar',hisui:'Sinnoh',paldea:'Paldea'})[form] :
      regions[dexEnds.findIndex(end => data.dex > 0 && data.dex <= end)];
  }
  function lineup(s,slots,selection) {
    if (!slots.length || slots.some(slot=>!slot?.pokemonRecordId)) return null;
    const counts = new Map();
    let regional = 0, bare = true, natural = true, known = true;
    for (const slot of slots) {
      const loadouts=typeof module==='object'&&module.exports?require('./team-loadouts'):globalThis.SagaTeamLoadouts;
      const set=loadouts.selectedSet(slot,selection);
      if (!set || typeof set.item !== 'string' || set.item.trim() || set.itemInventoryItemId) bare = false;
      const name = identity.normalizePokemonApiName(slot.selectedBattleSpecies || set?.species || slot.committedSpeciesAtLock || slot.pokemonName || '');
      const data = catalog()?.[name];
      if (!data?.types?.length) { known = natural = false; continue; }
      for (const type of new Set(data.types)) counts.set(type,(counts.get(type)||0)+1);
      if (region(name,data) === s.series) regional++;
      const abilities = [...(data.abilities||[]),...(data.hiddenAbilities||[])].map(key);
      const moves = new Set((data.levelUpMoves||[]).map(key));
      if (!set?.ability || !abilities.includes(key(set.ability)) || !set.moves?.length ||
        !set.moves.every(move=>moves.has(key(move)))) natural = false;
    }
    return {regional, bare, natural, shared:known ? Math.max(...counts.values()) : 0};
  }

  function cornerWins(v) {
    return [
      v.roulette?.status==='completed' && !v.roulette.completeLoss && v.roulette.rewards?.some(r=>!r.retired),
      v.hunt?.status==='completed' && v.hunt.claimed,
      v.modifierRoulette?.status==='completed' && v.modifierRoulette.step==='complete'
    ].filter(Boolean).length;
  }
  function encounters(s,id) {
    const series = s.series, v2 = s.v2;
    const operations = [...(v2?.actionPhaseBySeriesId?.[series]?.actions||[]),...(v2?.routeEffectOperationsBySeriesId?.[series]||[])];
    const settled = new Set(operations.filter(r=>r.playerId===id && Number(r.gym)===Number(s.gym) &&
      !r.undone && !r.cancelled && r.settlementStatus==='settled').map(r=>r.resultId).filter(Boolean));
    const first = new Set(), routes = new Set();
    for (const route of v2?.routeEncounterBySeriesId?.[series]?.routes||[]) {
      for (const r of route.encounterResults||[]) {
        if (r.playerId!==id || !settled.has(r.resultId) || !['acquired','lost'].includes(r.status)) continue;
        if (r.currentRevision===1) first.add(r.resultId);
        if (r.status==='acquired' && r.finalizedAcquisitionId && route.routeId) routes.add(route.routeId);
      }
    }
    return {firstRolls:first.size,routes:routes.size};
  }

  function activations(s,id,current) {
    const uses = new Map(), targets = new Set(), linked = new Set();
    const rivals = new Set(s.players.map(p=>p.id).filter(p=>p!==id));
    const target = player => { if (rivals.has(player)) targets.add(player); };
    function record(uid,name) { if (uid && name) uses.set(uid,name); }
    function directed(name,row,roster=s.pokemonRecords||[]) {
      if (!row.directedNegativeEffect && !perks.directsNegativeEffect({...s,pokemonRecords:roster},name,id,row)) return;
      if (['purge','purge-curse'].includes(name)) return;
      target(row.targetPlayerId);
      for (const p of row.targetPlayerIds||[]) target(p);
      for (const r of row.resourceSelections||[]) target(r.playerId);
      const ids = new Set([row.targetPokemonId,row.selectedRosterInstanceId,...(row.targetPokemonIds||[]),...(row.selectedRosterInstanceIds||[])].filter(Boolean));
      for (const mon of roster) if (ids.has(mon.id)) target(mon.trainerId);
    }
    for (const event of (s.interactionEvents||[]).filter(current)) {
      const p=event.payload||{};
      linked.add(event.id);
      if (p.appliedTokenEffectId) linked.add(p.appliedTokenEffectId);
      if (['withdrawn','cancelled-by-undo'].includes(event.status) || [event.resolution,p.resolutionResult].includes('canceledRefunded')) continue;
      for (const r of event.responses||[]) {
        if (r.playerId!==id || r.undone || ['canceled','withdrawn'].includes(r.status) || !['token','class','perk'].includes(r.source)) continue;
        const name=r.tokenDefinitionId||r.classAbility||r.perkId||r.sourceId||s.tokenConsumptions?.find(c=>c.id===r.consumptionRecordId)?.tokenDefinitionId||r.tokenName||r.tokenId;
        record(r.id||event.id+':'+name,name);
        if (r.directedNegativeEffect) directed(name,r);
      }
      if (event.actorPlayerId!==id || p.teleportReturn || (p.declarationStage && p.declarationStage!=='confirmed')) continue;
      if (!['token-use','class-activation','perk-activation'].includes(event.sourceType)) continue;
      if (event.sourceType==='token-use' && !(p.confirmedAt||p.consumptionRecordId||p.declarationStage==='confirmed')) continue;
      const name=p.classAbility||p.perkId||p.tokenId||event.sourceId;
      record(event.id,name);
      const draft=p.draftSelections||p;
      directed(p.tokenId||name,{...draft,targetPlayerId:draft.targetPlayerId||p.targetPlayerId||event.targetPlayerId,
        directedNegativeEffect:p.directedNegativeEffect},p.tokenDeclarationUndo?.previousPokemonRecords);
    }
    for (const a of (s.tokenActivations||[]).filter(current)) {
      if (a.actorPlayerId!==id || a.refunded || linked.has(a.eventId) || linked.has(a.id) || linked.has(a.sourceEffectId)) continue;
      const name=a.tokenDefinitionId||a.tokenName;
      record(a.id,name);
      directed(name,a);
    }
    for (const [choiceKey,choice] of Object.entries(s.battlePerkChoices||{})) {
      if (choice.playerId!==id || choiceKey!==JSON.stringify([s.series+':G'+s.gym,id,choice.perkId])) continue;
      if (choice.pokemonIds?.length || choice.targetPlayerId || choice.species || Number.isInteger(choice.slotIndex)) {
        record(choice.id,choice.perkId);
        if (choice.perkId==='badge-bandit') target(choice.targetPlayerId);
      }
    }
    for (const r of s.v2?.routeEffectOperationsBySeriesId?.[s.series]||[]) {
      if (r.playerId!==id || Number(r.gym)!==Number(s.gym) || r.undone || r.status==='undone') continue;
      if (r.tokenInventoryId || r.consumedToken) record(r.operationId,r.consumedToken?.tokenDefinitionId||r.type);
      if (r.laterLoser || r.shardFusionIds) record(r.operationId,r.laterLoser?'later-loser':'shard-fusion');
    }
    for (const v of (s.bulletinBoardSessions||[]).filter(current)) {
      if (v.playerId===id) for (const used of v.rerollTokensUsed||[]) record(used.token?.id||used.questId,'reroll-token');
    }
    for (const trade of (s.transactions||[]).filter(current)) {
      if (trade.status==='completed' && trade.tradeSchool?.[id]?.recipientId) record(trade.id,'trade-school');
    }
    for (const row of (s.log||[]).filter(current)) {
      if (row.playerId!==id || linked.has(row.id) || linked.has(row.activityId) || linked.has(row.linkedEventId)) continue;
      if (row.type==='encounter-token') {
        record(row.id,row.encounterTokenCommand);
        if(row.encounterTokenCommand==='quick-ball')target(row.negativeTargetPlayerId);
      }
      if (row.effectActivation) record(row.id,row.effectActivation);
      if (['ditto-token-copy','beatdown-choice','market-unban','trade-school','perk-rerolled'].includes(row.type)) record(row.id,row.type);
      if (row.type==='tax-collector') record(row.id,row.type);
      if (row.action==='class' && row.undoable && !/acquisition|assignment|class-change|class-lock|decline|class-gym-income|gym-end|school-of-fish|reward$/.test(row.type))
        record(row.id,row.classAbility||row.type);
    }
    return {uses,targets,target};
  }

  function inspect(s,v,e,current,game) {
    const id=v.playerId, gymId=s.series+':G'+Number(s.gym), phase=s.phaseState?.[gymId]||s.phaseState?.[s.series+'-G'+Number(s.gym)];
    const teams=s.battleTeams?.[gymId]||{}, team=teams[id];
    const slots = team?.locked ? (team.lockedSlots||[]).filter(r=>r.pokemonRecordId) : [];
    const byId = new Map(slots.map(slot=>[slot.pokemonRecordId,slot]));
    const preview = Boolean(phase?.battlePhase?.teamPreviewRevealedAt || phase?.battlePhase?.blindPreviewOpenedAt || e.games.length);
    const {uses,targets,target} = activations(s,id,current);
    const rites=new Set(), trained=new Set();
    let corner=0, taboo=false;
    for (const service of e.services) {
      if (service.locationId==='gamecorner') corner=Math.max(corner,cornerWins(service));
      if (service.locationId==='battle-tent') for (const purchase of service.purchases||[]) {
        if (purchase.offerId) for (const mon of purchase.pokemonIds||[]) trained.add(mon);
      }
      if (service.locationId==='graveyard') for(const token of service.destroyedTokens||[]) {
        if (token.stolen && token.ownerId!==id) { rites.add(token.ownerId);target(token.ownerId); }
      }
      if (service.locationId==='graveyard') for (const rite of service.rites||[]) {
        if (rite.status!=='resolved') continue;
        const owners=rite.appliedOwnerIds|| (rite.targetIds||[]).map(mon=>s.pokemonRecords?.find(p=>p.id===mon)?.trainerId);
        for (const owner of owners) if (owner && owner!==id) { rites.add(owner); target(owner); }
      }
    }
    const revealed = new Set(Object.entries(teams).filter(([other,t])=>other!==id && t.locked)
      .flatMap(([,t])=>(t.lockedSlots||[]).map(slot=>slot.pokemonRecordId)).filter(Boolean));
    if (game?.refereeResolutionReceipts) for (const audit of s.effectAuditRecords||[]) {
      if (!current(audit) || audit.userPlayerId!==id || audit.resolutionResult!=='resolved' ||
          audit.undoStatus==='undone' || !audit.id?.startsWith('referee-resolution-audit:')) continue;
      const receipt=game.refereeResolutionReceipts[audit.id.slice('referee-resolution-audit:'.length)];
      for (const owner of receipt?.bulletinNegativeOwners||[]) target(owner);
      if (phase?.battlePhase?.teamPreviewRevealedAt && receipt?.bulletinSabotageCurse &&
          receipt.negativePokemonIds?.some(mon=>revealed.has(mon))) taboo=true;
    }
    for (const row of (s.lingeringStatuses||[]).filter(current)) {
      if (row.actorPlayerId!==id || ['canceled','negated'].includes(row.status) || ['purge','purge-curse'].includes(row.sourceTokenId)) continue;
      if (!row.isCurse && !row.directedNegativeEffect && !String(row.type).startsWith('graveyard-')) continue;
      const mons=new Set([row.targetPokemonId,row.selectedRosterInstanceId,...(row.selectedRosterInstanceIds||[]),
        ...(row.affectedRosterInstanceIds||[])].filter(mon=>mon && !row.excludedRosterInstanceIds?.includes(mon)));
      target(row.targetPlayerId);
      for (const mon of s.pokemonRecords||[]) if (mons.has(mon.id)) target(mon.trainerId);
      if (row.isCurse && (row.phase==='sabotage'||row.appliedDuringSabotage) && phase?.battlePhase?.teamPreviewRevealedAt &&
        [...mons].some(mon=>revealed.has(mon))) taboo=true;
    }
    const needTeam=v.quests.some(q=>needsSpecies(q.title) || q.title?.startsWith('Bare Knuckle'));
    if(needTeam) {
      const loadouts=typeof module==='object'&&module.exports?require('./team-loadouts'):globalThis.SagaTeamLoadouts;
      for (const g of e.wins) g.lineup=lineup(s,g.team.map(p=>byId.get(p.pokemonId)),loadouts.resultChoice(s,id,g.battleId));
    }
    const buff=(s.pokemonRecords||[]).some(p=>p.trainerId===id && p.effectBuffs?.some(b=>current(b) &&
      !['removed','canceled','negated'].includes(b.status) && !b.isCurse && (!b.actorPlayerId||b.actorPlayerId===id)));
    const trade=(s.transactions||[]).some(t=>current(t) && t.status==='completed' && t.fromPlayerId!==t.toPlayerId &&
      [t.fromPlayerId,t.toPlayerId].includes(id) && [t.fromPlayerId,t.toPlayerId].every(pid=>s.players.some(p=>p.id===pid)));
    const prior=new Set(v.priorEffectIds||[]);
    return {...encounters(s,id),preview,party:needTeam && lineup(s,slots),buff,trade,trained,corner,rites,taboo,targets,
      effects:new Set(uses.values()),usedSince:[...uses.keys()].some(uid=>!prior.has(uid)),endGym:phase?.flowState==='endGym'};
  }
  function baseline(s,id) {
    const current=r=>r && !r.undone && r.status!=='undone' && r.series===s.series && Number(r.gym)===Number(s.gym);
    return [...activations(s,id,current).uses.keys()];
  }
  const needsSpecies = title => ['Perfect Prep','Specialist','Gym Leader Apprentice','Monotype Master','No Repeats','Regional Pride','Purist'].includes(title);
  return {rules,inspect,baseline,needsSpecies,ready:()=>Boolean(catalog())};
});

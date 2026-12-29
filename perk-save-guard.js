'use strict';
const { isDeepStrictEqual: equal } = require('node:util');
function protectedState(state) {
  const system = structuredClone(state.perkSystem || {});
  system.pendingRolls ||= [];
  for (const r of system.pendingRolls) { r.choices ||= []; r.claimed = Boolean(r.claimed); r.skipped = Boolean(r.skipped); r.chosenPerkId ||= null; }
  system.assignments ||= [];
  for (const a of system.assignments) {
    const value = String(a.tier || '').toLowerCase();
    a.tier = value === 'a' || value.includes('crystal') || value.includes('platinum') ? 'A' : value === 'b' || value.includes('gold') ? 'B' : 'C';
    if (!['active', 'removed', 'consumed', 'replaced', 'expired'].includes(a.status)) a.status = 'active';
  }
  system.highestThresholdAwardedByPlayerId ||= {};
  system.aTierSafetyTriggered = Boolean(system.aTierSafetyTriggered);
  system.aTierSafetyTriggeringPlayerId ||= '';
  system.aTierSafetyEligiblePlayerIds = [...new Set(system.aTierSafetyEligiblePlayerIds || [])];
  system.aTierSafetyCompletedPlayerIds = [...new Set(system.aTierSafetyCompletedPlayerIds || [])];
  system.adminWarnings ||= [];
  return { system, players: (state.players || []).filter(p => p.perks?.length).map(p => ({ id: p.id, perks: p.perks })).sort((a, b) => a.id.localeCompare(b.id)) };
}
function snapshotConflict(game, incoming) {
  const finish=require('./perk-battle-finish').conflict(game,incoming);
  if(finish)return finish;
  const linkedIds=new Set((game.state?.perkSystem?.assignments||[]).filter(a=>a.perkId==='call-of-the-goated'&&a.linkedPokemonId).map(a=>a.linkedPokemonId));
  if(incoming.pokemonRecords?.some(p=>p.acquisitionMetadata?.perkId==='call-of-the-goated'&&!linkedIds.has(p.id)))
    return 'A Call Of The Goated acquisition requires its original Perk assignment.';
  for(const p of game.state?.pokemonRecords||[]){
    if(p.acquisitionMetadata?.perkId==='call-of-the-goated'||linkedIds.has(p.id)){
      const rows=incoming.pokemonRecords?.filter(row=>row.id===p.id)||[];
      if(rows.length!==1||['trainerId','status','rosterType','unrecoverable'].some(k=>rows[0][k]!==p[k])||
        !equal(p.acquisitionMetadata??null,rows[0].acquisitionMetadata??null))return 'Use the Perk command to change a Call Of The Goated link.';
    }
    if(!p.fusionHistory?.instantGym||!p.unrecoverable)continue;
    const after=incoming.pokemonRecords?.find(row=>row.id===p.id);
    if(!after?.unrecoverable||after.status!==p.status||after.rosterType!==p.rosterType)return 'An Instant Fusion Host cannot be recovered.';
  }
  if(!equal(game.state?.luckyBreakWheelUses||[],incoming?.luckyBreakWheelUses||[]))return 'Use the wheel controls to change Lucky Break.';
  const winners=s=>(s?.interactionEvents||[]).filter(require('./perk-winner').isRoot).map(e=>e.id).sort();
  if(!equal(winners(game.state),winners(incoming)))return 'Use the Gym winner reward command.';
  const birthrights=s=>(s?.interactionEvents||[]).filter(require('./perk-birthright').isRoot).map(e=>e.id).sort();
  if(!equal(birthrights(game.state),birthrights(incoming)))return 'Use the Birthright command to declare Inheritance.';
  const classRoots=s=>(s?.interactionEvents||[]).filter(require('./perk-class-change').isRoot).map(e=>e.id).sort();
  if(!equal(classRoots(game.state),classRoots(incoming)))return 'Use the Class Perk declaration command.';
  const declarations=s=>(s?.interactionEvents||[]).filter(require('./perk-development').isRoot).map(e=>e.id).sort();
  if(!equal(declarations(game.state),declarations(incoming)))return 'Use the Perk declaration command to activate permanent development.';
  const development=s=>(s?.pokemonRecords||[]).flatMap(p=>(p.effectBuffs||[]).filter(b=>b.sourceType==='perk-development').map(b=>[p.id,b])).sort((a,b)=>String(a[1].id).localeCompare(String(b[1].id)));
  if(!equal(development(game.state),development(incoming)))return 'Use the Referee to change permanent Perk development.';
  const dark=s=>[(s?.moneyLedger||[]).filter(l=>l.sourceType==='dark-sage'),
    (s?.effectOperations||[]).filter(o=>o.sourceTokenName==='Dark Sage')];
  const previousDark=dark(game.state);
  const destroyed=new Set(previousDark[1].map(o=>o.targetObjectId).filter(Boolean));
  if(!equal(previousDark,dark(incoming))||destroyed.size&&incoming.players?.some(p=>p.inventory?.some(i=>destroyed.has(i.id))))return 'Resolve Dark Sage through Gym Start.';
  const tax=s=>[s?.taxCollectorGyms||{},(s?.interactionEvents||[]).filter(e=>e.sourceType==='tax-collector'),
    (s?.moneyLedger||[]).filter(r=>r.sourceType==='tax-collector')];
  if(!equal(tax(game.state),tax(incoming)))return 'Tax Collector requires its owner choice or a confirmed buff.';
  const vultureView=s=>({
    choices:(s?.interactionEvents||[]).filter(e=>['vulture-choice','rescue-shelter-choice'].includes(e.sourceType)).map(e=>[e.id,e.status,e.series,e.gym,e.payload]),
    uses:(s?.effectOperations||[]).filter(op=>['vulture','sentToProfessor'].includes(op.operationType)),
    payments:(s?.moneyLedger||[]).filter(row=>['vulture','professor-release-payment'].includes(row.sourceType))
  });
  const oldVulture=vultureView(game.state);
  if(!equal(oldVulture,vultureView(incoming)))return 'Use the Referee to resolve or correct Vulture.';
  for(const [id,status,,,payload] of oldVulture.choices){
    if(status!=='open')continue;
    const source=game.undoFoundation?.decisions?.find(d=>d.vultureOffer?.id===id&&d.type==='undoEncounterToken'&&d.status==='available');
    const ids=new Set(payload.releasedIds);if(source)ids.add(source.theftTargetId);
    const records=s=>(s.pokemonRecords||[]).filter(p=>ids.has(p.id)).map(p=>[p.id,p.trainerId,p.status,p.rosterType,p.releasedByEffectId,p.releaseReason,p.unrecoverable]);
    if(!equal(records(game.state),records(incoming)))return 'Finish the pending Vulture choice before changing these Pokémon.';
  }
  for(const op of oldVulture.uses){
    const roster=s=>{const p=s.pokemonRecords?.find(p=>p.id===op.targetObjectId);return p&&[p.trainerId,p.status,p.rosterType];};
    if(!equal(roster(game.state),roster(incoming)))return 'Vulture roster changes require an authoritative roster command.';
  }
  const backups=s=>(s?.effectOperations||[]).filter(op=>op.operationType==='backupSave');
  if(!equal(backups(game.state),backups(incoming)))return 'Backup Save uses require the release command.';
  const pendingBackups=s=>(s?.interactionEvents||[]).filter(e=>e.payload?.backupSavePending).map(e=>[e.id,e.payload.backupSavePending]);
  if(!equal(pendingBackups(game.state),pendingBackups(incoming)))return 'Confirm the pending Backup Save choice through the Live Referee.';
  if(!equal(game.state?.battlePerkChoices || {},incoming.battlePerkChoices || {}))return 'Battle Perk choices require the Trainer command.';
  const limiterStatuses=s=>(s?.lingeringStatuses||[]).filter(row=>['power-limiter','meta-maker'].includes(row.payload?.perkId));
  const previousLimiter=limiterStatuses(game.state),incomingLimiter=limiterStatuses(incoming);
  if(!equal(previousLimiter,incomingLimiter)){
    const expires=require('./token-control-effects'),order=game.state?.seriesOrder||['Kanto','Johto','Hoenn','Sinnoh','Unova','Kalos','Alola','Galar','Paldea'];
    if(previousLimiter.length!==incomingLimiter.length || previousLimiter.some(old=>{
      const next=incomingLimiter.find(row=>row.id===old.id);
      if(equal(old,next))return false;
      if(!next || old.status!=='active' || next.status!=='expired' || expires.remainingGyms(old,{series:incoming.series,gym:incoming.gym,seriesOrder:order})!==0)return true;
      const expected={...old,status:'expired'};
      for(const field of ['expiredAt','expiredAtPhase','expirationReason'])if(Object.hasOwn(next,field))expected[field]=next[field];
      return !equal(expected,next);
    }))return 'These species Restricts require their Perk command.';
  }
  const banditEvents=state=>(state?.interactionEvents||[]).filter(e=>['badge-bandit-choice','final-gambit'].includes(e.sourceType));
  if(!equal(banditEvents(game.state),banditEvents(incoming)))return 'Battle Perk protection requires its Trainer command.';
  for(const row of Object.values(game.state?.battlePerkChoices||{})){
    if(row.perkId==='showboat' && incoming.series===game.state.series && Number(incoming.gym)===Number(game.state.gym)){
      const rules=require('./perk-showboat');
      if(row.alternateBuildId && row===rules.current(game.state,row.playerId) && rules.inBattle(game.state)){
        const linked=incoming.teambuilder?.buildsByPlayerId?.[row.playerId]?.filter(b=>b.id===row.alternateBuildId);
        if(linked?.length!==1 || linked[0].playerId!==row.playerId || rules.draftError(game.state,row.playerId,linked[0]))
          return 'Showboat locked the second submitted set for this Gym.';
      }
      const error=rules.draftError(game.state,row.playerId,rules.draft(incoming,row.playerId));
      if(error && !(rules.repairOpen(game.state,row.playerId) && !require('./player-revision-scope').draftErrors(game.state,row.playerId,rules.draft(incoming,row.playerId)).length))return error;
    }
    if(row.perkId==='power-limiter' && row.battleId && game.state.series===incoming.series && Number(game.state.gym)===Number(incoming.gym) &&
      game.state.battleRecords?.some(b=>b.id===row.battleId && b.series===incoming.series && Number(b.gym)===Number(incoming.gym)) &&
      !require('./perk-species-restrict').fielded(incoming).some(e=>e.battleId===row.battleId && e.playerId===row.fieldedPlayerId && e.pokemonId===row.fieldedPokemonId && e.species===row.species))
      return 'Correct Power Limiter before changing its fielded species.';
    if(row.perkId!=='badge-bandit' || !row.battleId)continue;
    const match=game.state.battleRecords?.find(b=>b.id===row.battleId);
    if(!match || match.series!==game.state.series || Number(match.gym)!==Number(game.state.gym))continue;
    const updated=incoming.battleRecords?.find(b=>b.id===match.id);
    if(!updated || updated.undone || ['winnerId','player1Id','player2Id','series','gym'].some(k=>updated[k]!==match[k]))
      return 'Correct Badge Bandit before changing its qualifying battle.';
  }
  if (game.state?.perkSystem?.marketUnbans?.some(s => !s.kept && s.series === game.state.series && s.gym === game.state.gym)
      && (incoming.series !== game.state.series || Number(incoming.gym) !== Number(game.state.gym)))
    return 'Choose the permanent Market Unban before advancing the Gym.';
  if(!equal(game.state?.beatdownChoices || {},incoming.beatdownChoices || {}))return 'Beatdown choices require the Trainer command.';
  if (!game.state?.players?.length) {
    const empty = structuredClone(incoming);
    empty.perkSystem = {};
    for (const p of empty.players || []) p.perks = [];
    return equal(protectedState(empty), protectedState(incoming)) ? '' : 'New games cannot import Perk ownership or offers.';
  }
  const actual = protectedState(incoming);
  if (equal(protectedState(game.state), actual)) return '';
  const expected = structuredClone(game.state);
  expected.series = incoming.series; expected.gym = incoming.gym;
  // Only the established expiry resolver may explain ownership differences.
  // Use the authoritative Series order, never an incoming invented timeline.
  require('./temporary-vending-rules.js').applyDue(expected);
  return equal(protectedState(expected), actual) ? '' : 'Perk offers and ownership must change through Perk commands.';
}
module.exports = { snapshotConflict };

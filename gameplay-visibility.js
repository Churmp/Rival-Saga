"use strict";
const authority = require("./room-authority.js");
const {isDeepStrictEqual}=require("node:util");
const previewModifiers=require("./team-preview-modifiers");

// Executable delivery policy. Administrative authority is deliberately absent.
const revealedSteps = new Set(["teamPreview", "rivalBattles", "battleDataReporting"]);
const policies = Object.freeze({
  "team-progress": "public",
  "team-identity": "preview",
  "team-draft": "trainer",
  "team-set": "trainer",
  "revision-instructions": "trainer",
  "battle-report": "recipient-grant"
});
function previewWindowReached(state,gymId){
  return revealedSteps.has(state?.phaseState?.[gymId]?.battlePhase?.substep);
}
function hiddenInformation(state,gymId=`${state?.series}:G${Number(state?.gym)}`){
  return (state?.modifierInstances||[]).some(row=>row.modifierId==='hidden-information'&&row.gymKey===gymId&&
    ['active','expired'].includes(row.status)&&!row.suppressed);
}
function identitiesRevealed(state,gymId,playerId){
  if(!previewWindowReached(state,gymId))return false;
  if(!hiddenInformation(state,gymId))return true;
  return (state.phaseState[gymId].battlePhase.blindBattleStarts||[]).some(row=>!playerId||row.playerIds.includes(playerId));
}
function allows(kind, game, userId, playerId, gymId) {
  const policy = policies[kind];
  if (!policy || policy === "unavailable") return false;
  if (policy === "public") return true;
  const owns = Boolean(userId && authority.controlledTrainerIds(game, userId).includes(playerId));
  if (policy === "recipient-grant") return owns && identitiesRevealed(game.state, gymId)
    && (game.privateGameplayRecords || []).some(record => record.kind === "ranger-battle-report" && record.gymId === gymId
      && record.recipientPlayerId === playerId && !record.revokedAt);
  if (policy === "trainer") return owns;
  return owns || Boolean(game.state?.battleTeams?.[gymId]?.[playerId]?.locked && identitiesRevealed(game.state, gymId,playerId));
}
// Historical copies may reveal only identities still present in the public team.
function publicSlots(game, gymId, playerId, team = game.state?.battleTeams?.[gymId]?.[playerId]) {
  const canonical = game.state?.battleTeams?.[gymId]?.[playerId];
  if (!team?.locked || !allows("team-identity", game, "", playerId, gymId)) return [];
  const species = slot => String(slot?.selectedBattleSpecies || slot?.committedSpeciesAtLock || slot?.pokemonName || "");
  const hidden=hiddenInformation(game.state,gymId);
  const masked=new Set(previewModifiers.partialChoices(game,gymId,true)[playerId]||[]);
  return (Array.isArray(team.lockedSlots) ? team.lockedSlots : []).filter(slot =>species(slot)&&
    (canonical?.lockedSlots || []).some(current => current?.pokemonRecordId === slot?.pokemonRecordId && species(current) === species(slot)&&
      ((!hidden&&!masked.has(current.pokemonRecordId))||current.revealed)));
}
function snapshotRevealConflict(game, nextState) {
  if(Object.hasOwn(nextState,'partialPreviewLedger')||Object.hasOwn(nextState,'partialPreview'))return 'Partial Preview choices require the server command.';
  if(Object.hasOwn(nextState,'shortMatchLedger')||Object.hasOwn(nextState,'shortMatch'))return 'Short Match lineups require the server command.';
  const linked=authority.linked(game);
  for (const gymId of new Set([...Object.keys(game.state?.phaseState||{}),...Object.keys(nextState?.phaseState||{})])) {
    if ((linked||hiddenInformation(game.state,gymId))&&previewWindowReached(nextState,gymId)&&!previewWindowReached(game.state,gymId)) {
      return "Reveal Team Preview through the server command before changing to a public battle step.";
    }
    const before=game.state?.phaseState?.[gymId]?.battlePhase;
    const after=nextState.phaseState?.[gymId]?.battlePhase;
    if(before?.shortMatchOpenedAt!==after?.shortMatchOpenedAt)return 'Open Short Match lineup selection through the server command.';
    if(before?.blindPreviewOpenedAt!==after?.blindPreviewOpenedAt||
      !isDeepStrictEqual(before?.blindBattleStarts,after?.blindBattleStarts))
      return 'Start the matchup through the server command.';
    const openLeads=game.state&&previewModifiers.modifier(game.state,'open-leads',gymId,true);
    const shortMatch=game.state&&previewModifiers.modifier(game.state,'short-match',gymId,true);
    const longMatch=game.state&&previewModifiers.modifier(game.state,'long-match',gymId,true);
    const gambits=game.state?require('./perk-final-gambit').rowsForView(game,gymId):[];
    const applies=b=>gambits.includes(b.id);
    const all=shortMatch||longMatch||(hiddenInformation(game.state,gymId)||openLeads||game.state&&previewModifiers.partialSource(game.state,gymId,true))&&previewWindowReached(nextState,gymId);
    if(all||gambits.length){
      const schedule=game.state.battleSchedules?.[gymId]?.generatedBattles||[];
      if(gambits.some(id=>{
        const b=schedule.find(r=>r.id===id),next=nextState.battleSchedules?.[gymId]?.generatedBattles?.find(r=>r.id===id);
        return !next||!b||next.player1Id!==b.player1Id||next.player2Id!==b.player2Id;
      }))return 'Correct Final Gambit before changing the matchup.';
      const started=before?.blindBattleStarts||[];
      if((nextState.battleSchedules?.[gymId]?.generatedBattles||[]).some(b=>(all||applies(b))&&['In Progress','Completed'].includes(b.status)&&
        !started.some(row=>row.battleId===b.id&&row.playerIds[0]===b.player1Id&&row.playerIds[1]===b.player2Id)))
        return 'Start the matchup before revealing or recording the battle.';
      const oldRecords=new Map((game.state.battleRecords||[]).map(record=>[record.id,record]));
      const newRecords=(nextState.battleRecords||[]).filter(r=>`${r.series}:G${Number(r.gym)}`===gymId&&!isDeepStrictEqual(oldRecords.get(r.id),r));
      for(const record of newRecords){
        if(!all&&!schedule.some(b=>applies(b)&&[b.player1Id,b.player2Id].includes(record.player1Id)&&[b.player1Id,b.player2Id].includes(record.player2Id)))continue;
        const start=started.find(row=>row.battleId===record.scheduledBattleId&&row.playerIds[0]===record.player1Id&&row.playerIds[1]===record.player2Id);
        if(!start)return 'Start the matchup before recording the battle.';
        const lineups=(game.battlePreparationReceipts||[]).find(row=>row.gymId===gymId&&row.battleId===start.battleId)?.lineups;
        for(const side of [1,2]){
          const expected=lineups?.[record[`player${side}Id`]];
          const reported=record[`player${side}Pokemon`];
          if(!expected||!Array.isArray(reported)||reported.length!==expected.length||
            new Set(reported.map(row=>row?.pokemonId)).size!==expected.length||reported.some(row=>!expected.includes(row?.pokemonId)))
            return 'Report only the Pokémon revealed for this matchup.';
          if(openLeads&&reported[0]?.pokemonId!==expected[0])return 'Report the locked Gym lead first.';
        }
      }
    }
  }
  return "";
}
module.exports = { policies, hiddenInformation, previewWindowReached, identitiesRevealed, allows, publicSlots, snapshotRevealConflict };

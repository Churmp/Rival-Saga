"use strict";
const {randomUUID} = require("node:crypto");
const authority = require("./room-authority.js");
const lifecycle = require("./interaction-situation-lifecycle.js");
const rosterRules = require("./team-rule-context.js");
const serverRules = require("./server-team-rules.js");
const visibility = require("./gameplay-visibility.js");
const previewModifiers=require("./team-preview-modifiers");
const openLeads=require('./open-leads');
const shortMatch=require('./short-match');

// The actor's admin capability is computed by the HTTP handler, never the body.
function reveal(game, actor, command, now) {
  if(command.command==='open-lead-selection')return openLeads.open(game,actor,command,now);
  if(command.command==='open-short-match')return shortMatch.open(game,actor,command,now);
  if(['start-hidden-battle','start-battle'].includes(command.command))return startBattle(game,actor,command,now);
  const fail = (status, error) => ({ok:false, status, error});
  if (!actor?.userId) return fail(401, "Sign in before revealing Team Preview.");
  if (authority.ownerId(game) !== actor.userId && !actor.isSiteAdmin) return fail(403, "Only the room owner or a site administrator can reveal Team Preview.");
  if (command.command !== "reveal-preview" || typeof command.requestId !== "string" || !command.requestId.trim() || command.requestId.length > 160
      || typeof command.gymId !== "string") return fail(400, "A reveal-preview command, Gym ID and request ID are required.");
  const receipt = (game.battlePreparationReceipts || []).find(entry => entry.userId === actor.userId && entry.requestId === command.requestId);
  if (receipt) return !receipt.battleId&&receipt.gymId === command.gymId ? {ok:true, duplicate:true, game} : fail(409, "This request ID was already used for another command.");
  if (!Number.isInteger(command.expectedVersion) || command.expectedVersion !== game.version) return fail(409, "The game changed. Refresh before revealing Team Preview.");
  const state = game.state || {};
  const gymId = `${state.series}:G${Number(state.gym)}`;
  const phase = state.phaseState?.[gymId];
  const meta = phase?.battlePhase;
  if (command.gymId !== gymId || phase?.currentPhase !== "battle" || !(meta?.substep === "sabotage" || (["teamPreparation","teamLock"].includes(meta?.substep)&&state.players.every(p=>require("./format-team-commands").open(state,p.id))))) return fail(409, "Team Preview can only begin after the current Gym's Sabotage step.");
  if(require('./class-sage-sabotage').pending(game))return fail(409,'Resolve Intercession before Team Preview.');
  const players = state.players || [];
  if (!players.length || players.some(player => !require("./format-team-commands").readyForPreview(state,player.id))) return fail(409, "All Trainers must have a locked team before Team Preview.");
  for (const player of players) {
    if(require("./format-team-commands").open(state,player.id))continue;
    const slots = state.battleTeams[gymId][player.id].lockedSlots.filter(slot => slot?.pokemonRecordId);
    const ids = slots.map(slot => slot.pokemonRecordId);
    const roster = new Set(rosterRules.battleRoster(state, player.id).map(pokemon => pokemon.id));
    if (!ids.length || new Set(ids).size !== ids.length || ids.some(id => !roster.has(id))) {
      return fail(409, "A locked team contains an unavailable or duplicate Pokemon. Resolve its team revision before revealing Team Preview.");
    }
    const build = {slots:state.battleTeams[gymId][player.id].lockedSlots.map((slot,index) => ({...slot.setSnapshot,
      pokemonRecordId:slot.pokemonRecordId,selectedBattleSpecies:slot.selectedBattleSpecies,
      assignedBadgePoints:slot.assignedBadgePoints,slotIndex:index}))};
    if(require('./open-preparation-authority').teamLockError(game,player.id,build)) {
      return fail(409,"Complete Open Preparation Party Lock and submit its six Pokémon before Team Preview.");
    }
    const borrowed=require('./class-prop-juggle').borrowedSlots(game,player.id,build);
    if (!serverRules.validateTeam(state,player.id,build,Date.parse(now),borrowed).valid) {
      // Hosts may request Preview but must never receive rival validation details.
      return fail(409, "A locked team no longer meets team-building requirements. Its Trainer must resolve the team revision before Team Preview.");
    }
    if (rosterRules.awaitingLateParty(state,player.id) && (rosterRules.gymPartyModifier(state,'late-registration')||require('./team-build-validation').activePartyClauses(state).size) &&
      !require('./format-team-commands').latePoolLegal(state,player.id,state.battleTeams[gymId][player.id],now)) {
      return fail(409, "A locked preview pool no longer contains a legal final Party.");
    }
  }
  if ((meta.revisionWindows || []).some(window => !["confirmed", "canceled"].includes(window.status))
      || (meta.revisionOperations || []).some(operation => !["RESOLVED", "CANCELED"].includes(operation.status)
        || (operation.revisionTasks || []).some(task => !["confirmed", "canceled"].includes(task.status)))) {
    return fail(409, "Confirm all required team revisions before revealing Team Preview.");
  }
  if ((state.interactionEvents || []).some(event => lifecycle.isBlocking(event))) return fail(409, "Resolve the pending Live Referee event before revealing Team Preview.");
  if(previewModifiers.partialPending(game))return fail(409,'Each Trainer with a locked pool must confirm their Partial Preview choices first.');
  if(require('./perk-team-reveals').waiting(game).length)return fail(409,'Finish Minor Inconvenience before Team Preview.');
  const sacrifice=require('./class-martyrdom-transaction').open(game,command,actor.userId,now);
  if(sacrifice)return sacrifice;
  const next = structuredClone(game);
  delete next.martyrdomWindow;
  const nextMeta = next.state.phaseState[gymId].battlePhase;
  nextMeta.substep = "teamPreview";
  next.state.phaseState[gymId].flowState = "teamPreview";
  if(visibility.hiddenInformation(state,gymId))nextMeta.blindPreviewOpenedAt=now;
  else nextMeta.teamPreviewRevealedAt = now;
  try {serverRules.commitPreview(next.state,gymId,now,next,undefined,{previewItems:true});} catch(error){return fail(409,error.message);}
  require('./perk-party-edits').reveal(next,now);
  previewModifiers.captureScouting(next);
  next.battlePreparationReceipts ||= [];
  next.battlePreparationReceipts.push({userId:actor.userId, requestId:command.requestId, gymId,
    ...require("./completed-battle-targets.js").capturePreviewReceipt(next.state, gymId)});
  const structural=require("./format-team-commands").begin(next,now);
  const foresight=require('./foresight-private.js').settlePreview(next,now);
  if(!foresight.ok)return fail(409,foresight.error);
  if(!structural){
  const revenge=require("./revenge-evidence").capture(next,now);
  if(!revenge.ok)return fail(409,revenge.error);
 require('./revenge-equipment').capture(next,now);
 require('./class-feed-flame-evidence').capture(next,now);
  }
  next.roomHistory ||= [];
  next.roomHistory.push({id:randomUUID(), type:visibility.hiddenInformation(state,gymId)?"blind-preview-opened":"team-preview-reveal", actorUserId:actor.userId, gymId, createdAt:now});
  next.version = Number(game.version || 0) + 1;
  next.updatedAt = now;
  return {ok:true, duplicate:false, game:next};
}

function canPrepareBattle(game,gymId,battle) {
  if (!battle || battle.status !== 'Not Started' || battle.battleRecordId) return false;
  const state = game.state;
  if (state.phaseState?.[gymId]?.battlePhase?.blindBattleStarts?.some(row => row.battleId === battle.id) ||
      game.battlePreparationReceipts?.some(row => row.gymId === gymId && row.battleId === battle.id)) return false;
  if (state.pendingBattle?.scheduledBattleId !== battle.id) return true;
  // Older clients preselected the next report. These formats require a separate server start.
  return Boolean(visibility.hiddenInformation(state,gymId) || previewModifiers.partialSource(state,gymId) ||
    openLeads.source(state) || shortMatch.source(state) || rosterRules.gymPartyModifier(state,'long-match'));
}

function startBattle(game,actor,command,now){
  const fail=(status,error)=>({ok:false,status,error});
  if(!actor?.userId)return fail(401,'Sign in before starting a battle.');
  if(authority.ownerId(game)!==actor.userId&&!actor.isSiteAdmin)return fail(403,'Only the room owner or a site administrator can start this battle.');
  const {battleId,requestId,gymId}=command,state=game.state||{};
  if(![battleId,requestId,gymId].every(value=>typeof value==='string'&&value.trim()&&value.length<=160))
    return fail(400,'Choose the scheduled battle to start.');
  const prior=(game.battlePreparationReceipts||[]).find(row=>row.userId===actor.userId&&row.requestId===requestId);
  if(prior)return (prior.battleId??prior.pausedBattleId)===battleId&&prior.gymId===gymId?{ok:true,duplicate:true,game}:fail(409,'This request ID was already used for another command.');
  if(command.expectedVersion!==game.version)return fail(409,'Refresh before starting the battle.');
  const wheel=require('./class-double-grave-wheel');
  if(wheel.pending(game).length)return fail(409,wheel.wait);
  if(require('./class-ancient-roar').blocksBattle(game,battleId))return fail(409,'Finish or undo Ancient Roar before starting this battle.');
  if(game.familyBusinessRematches?.some(r=>r.gymId===gymId&&['drawn','prepared','confirmed'].includes(r.status)))
    return fail(409,'Finish or undo the pending Family Business rematch before starting another battle.');
  const phase=state.phaseState?.[gymId],meta=phase?.battlePhase;
  const hidden=visibility.hiddenInformation(state,gymId);
  const partial=previewModifiers.partialSource(state,gymId);
  const leads=openLeads.source(state);
  const short=shortMatch.source(state), shortRecord=shortMatch.record(game);
  const long=rosterRules.gymPartyModifier(state,'long-match');
  const downhill=require('./class-stance').match(state,state.battleSchedules?.[gymId]?.generatedBattles?.find(b=>b.id===battleId));
  const gambit=require('./perk-final-gambit'),gambitCount=gambit.rows(game,battleId).length;
  if(gymId!==`${state.series}:G${Number(state.gym)}`||!(hidden||partial||leads||short||long||downhill.length||gambitCount)||phase?.currentPhase!=='battle'||
    !(hidden?meta?.blindPreviewOpenedAt:meta?.teamPreviewRevealedAt)||!['teamPreview','rivalBattles'].includes(meta.substep))return fail(409,'Open Team Preview before starting a battle.');
  if(meta.formatSelectionPhase==='preview-curses')return fail(409,'Finish Preview Curses before starting a battle.');
  if(openLeads.pending(game))return fail(409,'Reveal all Gym leads before starting a matchup.');
  if(require('./perk-team-reveals').previewPending(game))return fail(409,'Resolve or pass Threat Assessment before starting a matchup.');
  if(short&&!shortRecord)return fail(409,'Open Short Match lineup selection before starting a matchup.');
  if((meta.revisionWindows||[]).some(window=>!['confirmed','canceled'].includes(window.status))||
    (meta.revisionOperations||[]).some(operation=>!['RESOLVED','CANCELED'].includes(operation.status))||
    (state.interactionEvents||[]).some(event=>lifecycle.isBlocking(event)))return fail(409,'Finish pending choices before starting the battle.');
  const battle=state.battleSchedules?.[gymId]?.generatedBattles?.find(row=>row.id===battleId);
  if(!battle||battle.player1Id===battle.player2Id||battle.status!=='Not Started'||(short||long)&&shortMatch.hasStarted(game,gymId,battleId))
    return fail(409,'Choose an unstarted scheduled battle.');
  const playerIds=[battle.player1Id,battle.player2Id],lineups={},gambitBenched=[];
  for(const id of playerIds){
    if(!(state.players||[]).some(player=>player.id===id))return fail(409,'The scheduled Trainers are unavailable.');
    const team=state.battleTeams?.[gymId]?.[id],slots=team?.lockedSlots?.filter(slot=>slot.pokemonRecordId)||[];
    if(!team?.locked||!slots.length)return fail(409,'Both Trainers must submit their final Party.');
    const ids=slots.map(slot=>slot.pokemonRecordId),reserve=team.rangerReserve?.preparedBattles?.[battleId];
    const testing=require('./limit-testing'),standard=testing.capacity(state,id,6);
    if(testing.slotError(state,id,team.lockedSlots))return fail(409,'Restore the restricted Battle Party slot before battle.');
    if(slots.length>standard&&rosterRules.reserveRegistration(state,id)&&!reserve)return fail(409,'Lock both Reserve lineups before battle.');
    const lead=openLeads.lead(game,id);
    const size=rosterRules.lineupSize(state,id);
    if(long&&ids.length!==size)return fail(409,'Long Match requires every available slot to be filled.');
    const defaultLineup=lead?[lead,...ids.filter(pokemonId=>pokemonId!==lead)].slice(0,size):ids.slice(0,size);
    const selected=short?shortRecord.choices[battleId]?.[id]:reserve?.pokemonIds||defaultLineup;
    if(short){
      if(!selected)return fail(409,'Both Trainers must submit their four-Pokémon lineups.');
      const error=shortMatch.validate(game,id,battleId,selected);if(error)return fail(409,error);
    }
    if(!Array.isArray(selected))return fail(409,'Restore the legal Battle Lineup.');
    if(slots.some(slot=>(slot.adaptiveLoadout||slot.equipmentManager)&&(!short||selected.includes(slot.pokemonRecordId)))&&!team.adaptiveSelections?.[battleId])
      return fail(409,'Choose both Adaptive sets before battle.');
    const leadError=openLeads.lineupError(game,id,selected);if(leadError)return fail(409,leadError);
    if(!short&&(selected.length!==Math.min(size,ids.length)||new Set(selected).size!==selected.length||selected.some(pokemonId=>!ids.includes(pokemonId))))
      return fail(409,'A prepared lineup no longer matches the locked Party.');
    const ordered=lead?[lead,...selected.filter(pokemonId=>pokemonId!==lead)]:selected;
    lineups[id]=gambitCount?gambit.reduce(game,battleId,id,ordered):ordered;
    if(!lineups[id])return fail(409,'Resolve or correct Final Gambit before starting this matchup.');
    if(gambitCount)gambitBenched.push(...ordered.filter(pid=>!lineups[id].includes(pid)));
  }
  const next=structuredClone(game),nextMeta=next.state.phaseState[gymId].battlePhase;
  // Settle the final Party before recording or revealing a hidden matchup.
  try { require('./class-final-party-rewards').settle(game, next, now, {forceStart:true, host:true}); }
  catch (error) { return fail(409, error.message); }
  if(wheel.pending(next).length){
    // A retry acknowledges only the pause. Battle reporting finds the first receipt with a battleId.
    (next.battlePreparationReceipts||=[]).push({userId:actor.userId,requestId,gymId,pausedBattleId:battleId});
    next.version++;next.updatedAt=now;
    return {ok:true,duplicate:false,game:next};
  }
  nextMeta.substep='rivalBattles';
  (nextMeta.blindBattleStarts||=[]).push({battleId,playerIds});
  next.state.battleSchedules[gymId].generatedBattles.find(row=>row.id===battleId).status='In Progress';
  next.state.pendingBattle={scheduledBattleId:battleId,player1Id:battle.player1Id,player2Id:battle.player2Id,winnerId:battle.player1Id};
  if(hidden||partial){
    try{serverRules.commitPreview(next.state,gymId,now,next,lineups);}catch(error){return fail(409,'The locked battle lineups could not be revealed.');}
  }
  const coinClasses=require('./trainer-coin-progress').captureClasses(state.players,playerIds.map(playerId=>({playerId})));
  (next.battlePreparationReceipts||=[]).push({userId:actor.userId,requestId,gymId,battleId,lineups,...(gambitCount?{gambitCount,gambitBenched}:{}),coinClasses,coinStartedAt:now,...(downhill.length?{downhill}:{})});
  next.version=Number(game.version||0)+1;next.updatedAt=now;
  return {ok:true,duplicate:false,game:next};
}
function longMatchResultConflict(game,next){
  const state=game.state;
  if(!state||!rosterRules.gymPartyModifier(state,'long-match'))return '';
  const key=state.series+':G'+state.gym,existing=new Map((state.battleRecords||[]).map(r=>[r.id,r]));
  const starts=new Map((game.battlePreparationReceipts||[]).filter(row=>row.gymId===key&&row.lineups).map(row=>[row.battleId,row.lineups]));
  for(const record of next.battleRecords||[]){
    if(record.series!==state.series||Number(record.gym)!==Number(state.gym)||require('node:util').isDeepStrictEqual(record,existing.get(record.id)))continue;
    for(const side of ['player1','player2']){
      const team=state.battleTeams?.[key]?.[record[side+'Id']];
      const started=starts.get(record.scheduledBattleId);
      const expected=new Set(started?started[record[side+'Id']]:(team?.lockedSlots||[]).map(slot=>slot.pokemonRecordId).filter(Boolean));
      const entries=record[side+'Pokemon'];
      const size=rosterRules.lineupSize(state,record[side+'Id'])-require('./perk-final-gambit').rows(game,record.scheduledBattleId).length;
      if(!team?.locked||expected.size!==size||!Array.isArray(entries)||entries.length!==size||
        new Set(entries.map(row=>row?.pokemonId)).size!==size||entries.some(row=>!expected.has(row?.pokemonId)))
        return size===8?'Long Match results must include all eight locked Pokémon for each Trainer.':'Long Match results must include all '+size+' locked Pokémon for this Trainer.';
    }
  }
  return '';
}
module.exports = { reveal,longMatchResultConflict,canPrepareBattle };

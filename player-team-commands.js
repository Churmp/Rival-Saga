"use strict";
const {randomUUID}=require("node:crypto");
const {isDeepStrictEqual}=require("node:util");
const authority=require("./room-authority.js");
const rules=require("./server-team-rules.js");
const scope=require("./player-revision-scope.js");
const lifecycle=require("./interaction-situation-lifecycle.js");

function execute(game,userId,command,now) {
  const result=require('./class-actor-roles').execute(game,userId,command,now,executeNative);
  if(game.martyrdomWindow&&result.ok&&!result.duplicate&&result.game!==game)
    require('./class-martyrdom-transaction').discardStaleWindow(result.game);
  return result;
}
function executeNative(game,userId,command,now,collective=false) {
  const readiness=require('./team-readiness');
  if(readiness.commands.includes(command.command))
    return readiness.execute(game,userId,command,now,(g,u,c,t)=>executeNative(g,u,c,t,true));
  if(command.command==='maroon')return require('./class-maroon').execute(game,userId,command,now);
  if(['island-discover','island-claim'].includes(command.command))return require('./class-sailor-island').execute(game,userId,command,now);
  if(['vow-of-silence','fairy-tale-transformation','silencing-aura'].includes(command.command))return require('./class-fairy-tale').execute(game,userId,command,now);
  if(command.command==='dragon-redirect')return require('./class-dragons-presence').chooseRedirect(game,userId,command,now);
  if(command.command==='dragons-presence')return require('./class-dragons-presence').execute(game,userId,command,now);
  if(command.command==='badge-offering')return require('./class-badge-offering').execute(game,userId,command,now);
  if(command.command==='bully')return require('./class-bully').execute(game,userId,command,now);
  if(command.command==='type-package-training')return require('./type-package-training').execute(game,userId,command,now);
  if(command.command==='painter-copy')return require('./class-copy-customization').execute(game,userId,command,now);
  if(command.command==='forecast-pairing')return require('./class-forecast-pairing').execute(game,userId,command,now);
  if(command.command==='forecast-transfer')return require('./class-forecast-transfer').execute(game,userId,command,now);
  if(command.command==='shared-technique')return require('./class-shared-technique').execute(game,userId,command,now);
  if(command.command==='sketch-training')return require('./class-sketch-training').execute(game,userId,command,now);
  if(command.command==='beginners-grit')return require('./class-beginners-grit').execute(game,userId,command,now);
  if(command.command==='bet-slip')return require('./class-bet-slip').execute(game,userId,command,now);
  if(command.command==='family-business')return require('./class-family-business-command').execute(game,userId,command,now);
  if(command.command==='ancient-roar')return require('./class-ancient-roar').execute(game,userId,command,now);
  if(['volt-switch','confirm-volt-switch'].includes(command.command))return require('./class-volt-switch').execute(game,userId,command,now);
  if(['legacy-substitute','confirm-legacy-substitute'].includes(command.command))return require('./class-legacy-substitute-command').execute(game,userId,command,now);
  if(['collect-double-grave','grave-reroll'].includes(command.command)||require('./class-double-grave-wheel').luckyCommands.includes(command.command))return require('./class-double-grave-wheel').claim(game,userId,command,now);
  if(require('./class-screech-route').commands.includes(command.command))return require('./class-screech-route').execute(game,userId,command,now);
  if(command.command==='house-odds')return require('./class-house-odds').execute(game,userId,command,now);
  if(command.command==='drag-under')return require('./class-drag-under-command').execute(game,userId,command,now);
  if(command.command==='school-of-fish')return require('./class-school-of-fish').execute(game,userId,command,now);
  if(command.command==='replace-partner')return require('./class-partner-replacement').execute(game,userId,command,now);
  if(command.command==='cold-storage')return require('./class-cold-storage').execute(game,userId,command,now);
  if(command.command==='current-transfer')return require('./class-current-transfer').execute(game,userId,command,now);
  if(command.command==='choose-open-lead')return require('./open-leads').execute(game,userId,command,now);
  if(command.command==='choose-short-lineup')return require('./short-match').choose(game,userId,command,now);
  if(command.command==='choose-partial-preview')return require('./team-preview-modifiers').choosePartial(game,userId,command,now);
  if(command.command==='lock-preparation-party')return require('./open-preparation-authority').execute(game,userId,command,now);
  if(command.command==='old-friends')return require('./class-old-friends').execute(game,userId,command,now);
  if(command.command==='stick-up')return require('./class-stick-up').execute(game,userId,command,now);
  if(command.command==='plot-twist')return require('./class-plot-twist').execute(game,userId,command,now);
  if(command.command==='shared-reward')return require('./class-shared-reward').execute(game,userId,command,now);
  if(command.command==='appraise-collection')return require('./class-appraisal').execute(game,userId,command,now);
  if(command.command==='complete-the-collection')return require('./class-collector-promotion').execute(game,userId,command,now);
  if(command.command==='war-stories')return require('./class-war-stories').execute(game,userId,command,now);
  if(['role-model','breakout-performance'].includes(command.command))return require('./class-youngster-reward').execute(game,userId,command,now);
  if(['starter-trial','partner-bond','dragon-trial'].includes(command.command))return require('./class-starter-trial-reward').execute(game,userId,command,now);
  if(command.command==='castform-forecast')return require('./class-castform-forecast').execute(game,userId,command,now);
  if(command.command==='burn-payout')return require('./class-burn-payout').execute(game,userId,command,now);
  if(command.command==='ninja-hazard-pay')return require('./class-ninja-hazard-pay').execute(game,userId,command,now);
  if(command.command==='sound-ko-report')return require('./class-sound-ko-report').execute(game,userId,command,now);
  if(command.command==='encore-training')return require('./class-encore-training').execute(game,userId,command,now);
  if(['fusion-wicked','rock-slide'].includes(command.command))return require('./class-shard-fusion').execute(game,userId,command,now);
  if(command.command==='stance')return require('./class-stance').execute(game,userId,command,now);
  if(command.command==='ability-hex')return require('./ability-hex-command').execute(game,userId,command,now);
  if(command.command==='juggle')return require('./class-juggle').execute(game,userId,command,now);
  if(command.command==='scientist-lab')return require('./class-scientist-lab').execute(game,userId,command,now);
  if(command.command==='ruin-workshop')return require('./class-ruin-shards').execute(game,userId,command,now);
  if(command.command==='martyrdom')return require('./class-martyrdom-transaction').execute(game,userId,command,now);
  if(command.command==='sage-intercession')return require('./class-sage-sabotage').execute(game,userId,command,now);
  if(command.command==='sage-blessing')return require('./class-sage-blessing').execute(game,userId,command,now);
  if(command.command==='ruin-research')return require('./class-ruin-research').execute(game,userId,command,now);
  if(command.command==='aroma-rewards')return require('./class-aroma-rewards').execute(game,userId,command,now);
  if(command.command==='toxic-cultivation')return require('./class-toxic-cultivation').execute(game,userId,command,now);
  if(command.command==='bitter-fragrance')return require('./class-bitter-fragrance').execute(game,userId,command,now);
  if(command.command==='scrap-metal')return require('./class-scrap-metal').declare(game,userId,command,now);
  if(command.command==='mass-liberation')return require('./class-mass-liberation').declare(game,userId,command,now);
  if(command.command==='mass-liberation-payment')return require('./class-mass-liberation').answer(game,userId,command,now);
  if(command.command==='venom-seal')return require('./class-venom-seal').execute(game,userId,command,now);
  if(command.command==='feed-flame')return require('./class-feed-flame').execute(game,userId,command,now);
  if(command.command==='fully-paralyzed')return require('./class-fully-paralyzed-command').execute(game,userId,command,now);
  if(command.command==='paralysis-bounty')return require('./class-paralysis-bounty').execute(game,userId,command,now);
  if(command.command==='blackbelt-training')return require('./class-blackbelt-training').execute(game,userId,command,now);
  if(command.command==='class-loan')return require('./class-loan-commands').execute(game,userId,command,now);
  if(command.command==='secret-rental')return require('./secret-rental-commands').execute(game,userId,command,now);
  if (command.command === 'seasonal') return require('./class-seasonal').execute(game,userId,command,now);
  if (command.command === 'metamorphosis') return require('./metamorphosis-commands').execute(game,userId,command,now);
  if (command.command === 'spider-web-end') return require('./spider-web-end-commands').execute(game,userId,command,now);
  if (["format-party","format-free-agent","format-keep-party"].includes(command.command)) return require("./format-team-commands").execute(game,userId,command,now);
  if (command.command === "reconfirm-parting-shot") return require("./parting-shot-commands").reconfirm(game,userId,command,now);
  if (command.command === "prepare-parting-shot") return require("./parting-shot-commands").prepare(game,userId,command,now);
  if (command.command === "arena-trap-choice") return require("./arena-trap-owner-commands.js").execute(game,userId,command,now);
  if (command.command === "undo-graveyard-ritual") return require("./graveyard-ritual-commands.js").undo(game,userId,command,now);
  if (command.command === "resolve-graveyard-ritual") return require("./graveyard-ritual-commands.js").execute(game,userId,command,now);
  if (command.command === "repair-adaptive-alternate") return require("./ranger-adaptive-commands.js").repairAlternate(game,userId,command,now);
  if (["costume-change","undo-costume-change"].includes(command.command)) return require("./class-costume-change").execute(game,userId,command,now);
  if (command.command === "choose-adaptive-set") return require("./ranger-adaptive-commands.js").execute(game,userId,command,now);
  if (command.command === "receive-battle-report") return require("./battle-report-commands.js").execute(game,userId,command,now);
  if (command.command === "prepare-reserve") return require("./ranger-reserve-commands.js").execute(game,userId,command,now);
  const fail=(status,error)=>({ok:false,status,error});
  if (!userId) return fail(401,"Sign in before submitting a team.");
  if (!collective&&!authority.controlledTrainerIds(game,userId).includes(command.playerId)) return fail(403,"This Trainer is not assigned to your account.");
  if (!["submit-team","confirm-revision"].includes(command.command) || typeof command.requestId!=="string" || !command.requestId.trim() || command.requestId.length>160
      || typeof command.buildId!=="string" || typeof command.gymId!=="string") return fail(400,"A team command, draft, Gym and request ID are required.");
  const fingerprint=JSON.stringify([command.command,command.playerId,command.gymId,command.buildId,command.windowId || ""]);
  const receipt=(game.playerTeamReceipts || []).find(entry=>entry.userId===userId && entry.requestId===command.requestId);
  if (receipt) return receipt.fingerprint===fingerprint ? {ok:true,duplicate:true,game} : fail(409,"Request ID already used for another team command.");
  if (!Number.isInteger(command.expectedVersion) || command.expectedVersion!==game.version) return fail(409,"The game changed. Refresh before submitting.");
  const technique=require('./class-smuggled-copy');
  const state=command.command==='submit-team'?technique.submissionState(game,command.playerId):game.state;
  const gymId=state.series+":G"+Number(state.gym), phase=state.phaseState?.[gymId], meta=phase?.battlePhase;
  if (command.gymId!==gymId || phase?.currentPhase!=="battle") return fail(409,"Submit a team during the current Battle Phase.");
  const savedBuild=(state.teambuilder?.buildsByPlayerId?.[command.playerId] || []).find(entry=>entry.id===command.buildId);
  let build=savedBuild;
  if (!build || build.playerId!==command.playerId || build.series!==state.series || Number(build.gym)!==Number(state.gym)
      || state.teambuilder?.activeBuildByPlayerId?.[command.playerId]!==build.id) return fail(409,"Use the active draft for the current Gym.");
  if (!Array.isArray(build.slots) || build.slots.length>18 || !build.slots.some(slot=>slot?.pokemonRecordId)
      || build.slots.some(slot=>!slot || typeof slot!=="object" || Array.isArray(slot) || !Array.isArray(slot.moves || [])
        || (slot.moves || []).some(move=>typeof move!=="string") || ["inheritanceDonorId","ability","item","teraType","selectedBattleSpecies"].some(key=>slot[key]!=null && typeof slot[key]!=="string")
        || !Number.isFinite(Number(slot.assignedBadgePoints ?? slot.badgeBoost ?? 0)))) return fail(400,"The saved team draft is malformed or empty.");
  const previous=state.battleTeams?.[gymId]?.[command.playerId];
  let window;
  if (command.command==="submit-team") {
    const preparationError=require('./open-preparation-authority').teamLockError(game,command.playerId,build);
    if(preparationError)return fail(409,preparationError);
    for(const roll of game.victoryRoad?.rolls||[])if(roll.gateId==="format"&&["monotype","type-clause"].includes(roll.sliceId)&&roll.rewardStatus==="completed"){const plan=require("./format-replacement-plan").prepare(game,roll.id);if(["blocked","replacement-required"].includes(plan.status))return fail(409,"Recheck the impossible or unresolved Format reward in Live Referee before Team Lock.");}
    if(require("./format-team-commands").open(state,command.playerId))return fail(409,"Choose your delayed Party privately after the ordinary previews.");
    const poolError=require('./format-team-commands').latePoolSizeError(state,command.playerId,build.slots.filter(slot=>slot.pokemonRecordId).length);
    if(poolError)return fail(409,poolError);
    if (!["teamPreparation","teamSubmissionLock","teamLock"].includes(meta?.substep || "teamPreparation") || previous?.locked) return fail(409,"This team is already locked or Team Preparation has ended.");
    if ((state.interactionEvents || []).some(event=>event.sourceType!=='class-school-of-fish'&&lifecycle.isBlocking(event))) return fail(409,"Resolve the pending Live Referee event before Team Lock.");
  } else {
    window=(meta?.revisionWindows || []).find(entry=>entry.id===command.windowId && entry.affectedPlayerId===command.playerId && entry.status==="open");
    if (!previous?.locked || !window || (!window.requiredChange?.secretRentalReplacement && !build.slots.some(slot=>slot.pokemonRecordId===window.affectedPokemonRecordId))) return fail(409,"The open revision or affected Pokemon is unavailable.");
    const errors=scope.draftErrors(state,command.playerId,build);
    if (errors.length) return fail(409,errors.join(" "));
  }
  if (!window) build=rules.applySlotPerkCosts(state,command.playerId,build,Date.parse(now));
  const validation=rules.validateTeam(state,command.playerId,build,Date.parse(now));
  if (!validation.valid) return fail(409,validation.issues.filter(issue=>issue.severity==="error").map(issue=>issue.message).join(" "));
  const prepared=rules.buildLockedTeam(state,command.playerId,build,now);
  if (!prepared.ok) return fail(409,prepared.error);
  require('./class-rival-infamy').lock(state,command.playerId,prepared.team,previous);
  require('./class-protagonist-fame').lock(state,command.playerId,prepared.team,previous);
  if(!window){
    const revealError=require('./perk-team-reveals').lockError(game,command.playerId,prepared.team);
    if(revealError)return fail(409,revealError);
    const trainingError=require('./class-sketch-training').lockError(state,command.playerId,prepared.team);
    if(trainingError)return fail(409,trainingError);
  }
  if(command.command==="submit-team"&&require("./team-rule-context").partyFormats(state,command.playerId).includes("late-registration")&&!require("./format-team-commands").latePoolLegal(state,command.playerId,prepared.team,now))return fail(409,"Your preview pool must contain a legal final six.");
  const adaptive = require("./ranger-adaptive-commands.js").attachSets(state, command.playerId, build, prepared.team, now);
  if (!adaptive.ok) return fail(409, adaptive.error);
  const next=structuredClone(game);
  if (build!==savedBuild) next.state.teambuilder.buildsByPlayerId[command.playerId].find(row=>row.id===build.id).slots=structuredClone(build.slots);
  next.state.battleTeams ||= {};next.state.battleTeams[gymId] ||= {};
  if (window) {
    const team=next.state.battleTeams[gymId][command.playerId];
    const index=team.lockedSlots.findIndex(slot=>slot.pokemonRecordId===window.affectedPokemonRecordId);
    if (index<0) return fail(409,"The affected Pokemon is absent from the locked team.");
    if(window.requiredChange?.secretRentalReplacement)Object.assign(team,prepared.team);
    else team.lockedSlots[index]=prepared.team.lockedSlots.find(slot=>slot.pokemonRecordId===window.affectedPokemonRecordId);
    Object.assign(team,validation.abilityLicenseAssignments);
    if(prepared.team.aaaExhibitionPokemonId)team.aaaExhibitionPokemonId=prepared.team.aaaExhibitionPokemonId;
    team.revisionNumber=prepared.team.revisionNumber;team.revisedAt=now;
    const nextMeta=next.state.phaseState[gymId].battlePhase;
    const target=nextMeta.revisionWindows.find(entry=>entry.id===window.id);target.status="confirmed";target.confirmedAt=now;
    // Remaining windows in the same operation must treat the confirmed slot as
    // frozen at its newly accepted draft value, not at the pre-revision value.
    if (window.operationId) for (const other of nextMeta.revisionWindows) {
      if (other.status!=="open" || other.operationId!==window.operationId || other.affectedPlayerId!==command.playerId) continue;
      const captured=other.scopeBaseline?.unrelatedSlots?.find(entry=>entry.pokemonRecordId===window.affectedPokemonRecordId);
      if (captured) captured.snapshot=structuredClone(build.slots.find(slot=>slot.pokemonRecordId===window.affectedPokemonRecordId));
    }
    const operation=(nextMeta.revisionOperations || []).find(entry=>entry.operationId===window.operationId);
    if (operation) {
      const task=(operation.revisionTasks || []).find(entry=>entry.revisionWindowId===window.id);
      if (task) task.status="confirmed";
      operation.pendingPlayers=[...new Set((operation.revisionTasks || []).filter(entry=>entry.status==="pending").map(entry=>entry.playerId))];
      if (!(operation.revisionTasks || []).some(entry=>entry.status==="pending")) {operation.status="RESOLVED";operation.resolvedAt=now;}
    }
    const preview=next.battlePreparationReceipts?.findLast(row=>row.gymId===gymId&&row.broughtPokemonByPlayer);
    if(preview)(preview.fullPalette||={})[command.playerId]=require('./class-full-palette').capture(next.state,
      next.state.players.find(player=>player.id===command.playerId),team);
  } else {
    next.state.battleTeams[gymId][command.playerId]=prepared.team;
    if (next.state.players.every(player=>require("./format-team-commands").readyForPreview(next.state,player.id))) {
      if(require('./perk-team-reveals').waiting(game).length)return fail(409,'Finish Minor Inconvenience before Sabotage.');
      next.state.phaseState[gymId].battlePhase ||= {};
      next.state.phaseState[gymId].battlePhase.substep="sabotage";
      next.state.phaseState[gymId].flowState="sabotage";
    }
  }
  require('./limit-testing').commit(next.state,command.playerId,next.state.battleTeams[gymId][command.playerId]);
  if(!window)require('./class-flame-act').grant(next,command.playerId,now);
  if(!window)require('./class-school-of-fish').grant(next,command.playerId,now);
  next.serverLockedTeams ||= {};next.serverLockedTeams[gymId] ||= [];
  if (!next.serverLockedTeams[gymId].includes(command.playerId)) next.serverLockedTeams[gymId].push(command.playerId);
  if(!window)require('./team-preview-modifiers').captureScouting(next);
  next.playerTeamReceipts ||= [];next.playerTeamReceipts.push({userId,requestId:command.requestId,fingerprint});
  next.roomHistory ||= [];next.roomHistory.push({id:randomUUID(),type:command.command,actorUserId:userId,playerId:command.playerId,gymId,createdAt:now});
  next.state.log ||= [];
  next.state.log.unshift({id:randomUUID(),series:state.series,gym:state.gym,phase:"battle",timestamp:now,
    eventOrder:Math.max(0,...next.state.log.map(entry=>Number(entry.eventOrder)||0))+1,
    action:"battle",category:"pokemon",type:window ? "battle-revision-window-confirmed" : "battle-team",
    player:state.players.find(player=>player.id===command.playerId)?.name || command.playerId,
    playerIds:[command.playerId],title:window ? "Revision confirmed" : "Team locked",
    item:window ? "Confirmed a private team revision." : "Submitted and locked a private battle team.",
    summary:"Saved by the server.",categories:["battle","pokemon"],quantity:1,price:0,balanceAfter:0});
  if(!window)technique.record(next,command.playerId,next.state.log[0].id,game);
  if(window?.requiredChange?.downgradeId){
    const entry=next.state.log[0],before=structuredClone(game);
    const drafts=before.state.teambuilder.buildsByPlayerId[command.playerId];
    const baseline=game.undoFoundation?.decisions?.findLast(d=>d.status==='available'&&
      d.downgradeRepair?.eventId===window.requiredChange.downgradeId)?.downgradeRepair.draft;
    if(!baseline||baseline.id!==build.id)return fail(409,'The Downgrade repair checkpoint is unavailable.');
    drafts[drafts.findIndex(d=>d.id===build.id)]=structuredClone(baseline);
    entry.undoable=true;
    entry.linkedEventId=window.requiredChange.downgradeId;
    next.undoFoundation.decisions.push(require('./referee-resolution-undo').capture(before,next,entry));
  }
  if(window?.requiredChange?.currentTransferId){
    const status=next.state.lingeringStatuses?.find(s=>s.currentTransferId===window.requiredChange.currentTransferId);
    if(!status)return fail(409,'The transfer source is unavailable.');
    const before=structuredClone(game),prior=[...(game.undoFoundation?.decisions||[])].reverse().find(d=>d.status==='available'&&(d.id===window.requiredChange.currentTransferId||d.parentTransferId===window.requiredChange.currentTransferId)&&d.afterLocked);
    if(!prior)return fail(409,'The transfer repair checkpoint is unavailable.');
    before.state.teambuilder.buildsByPlayerId[command.playerId]=structuredClone(prior.afterLocked.builds);
    // Restore the exact previous accepted draft, including empty slots and metadata.
    const entry=next.state.log[0];entry.undoable=true;
    next.undoFoundation||={decisions:[],requests:[],receipts:[]};next.undoFoundation.decisions||=[];
    next.undoFoundation.decisions.push(require('./class-current-transfer-curse').captureChoice(before,next,entry,status));
  }
  next.version=Number(game.version || 0)+1;next.updatedAt=now;
  return {ok:true,duplicate:false,game:next};
}
function snapshotConflict(game,incoming,actorId) {
  const disclosure=require('./perk-team-reveals').snapshotConflict(game,incoming);
  if(disclosure)return disclosure;
  const maroonConflict=require('./class-maroon').snapshotConflict(game,incoming);if(maroonConflict)return maroonConflict;
  const islandConflict=require('./class-sailor-island').snapshotConflict(game,incoming);if(islandConflict)return islandConflict;
  const roarConflict=require('./class-ancient-roar').snapshotConflict(game,incoming);
  if(roarConflict)return roarConflict;
  if(!isDeepStrictEqual(game.state?.badgeOfferings||{},incoming.badgeOfferings||{}))return 'Badge Offering requires a team command.';
  if(game.state?.badgeOfferings){
    const s=game.state,phase=s.phaseState?.[s.series+':G'+s.gym]?.currentPhase;
    if(phase==='battle'||phase==='battle-results'){
      for(const player of s.players){
        if(require('./team-form-rules').badgeOffering(s,player.id)&&
          incoming.players?.find(p=>p.id===player.id)?.badgePoints!==player.badgePoints)
          return 'Use the server to change Badge totals after Badge Offering.';
      }
    }
  }
  const actorConflict=require('./class-actor-roles').snapshotConflict(game,incoming);if(actorConflict)return actorConflict;
  const schoolConflict=require('./class-school-of-fish').snapshotConflict(game,incoming);if(schoolConflict)return schoolConflict;
  if (!authority.linked(game) || !game.state) return "";
  const rentalConflict=require('./secret-rental-commands').snapshotConflict(game,incoming);if(rentalConflict)return rentalConflict;
  const formatConflict=require("./format-team-commands").snapshotConflict(game,incoming);if(formatConflict)return formatConflict;
  const reserveConflict=require("./ranger-reserve-commands.js").snapshotConflict(game,incoming);
  if (reserveConflict) return reserveConflict;
  const adaptiveConflict = require("./ranger-adaptive-commands.js").snapshotConflict(game, incoming, actorId);
  if (adaptiveConflict) return adaptiveConflict;
  const before=game.state;
  for(const [gymId,teams] of Object.entries(incoming.battleTeams||{})){
    for(const [id,team] of Object.entries(teams)){
      if(!require('node:util').isDeepStrictEqual(team.costumeChanges,before.battleTeams?.[gymId]?.[id]?.costumeChanges))return 'Use the Costume Change command.';
    }
  }
  for (const [gymId,phase] of Object.entries(before.phaseState||{})) {
    const curseWindows=(phase.battlePhase?.revisionWindows||[]).filter(w=>(w.id?.startsWith('curse-revision:')||w.phase==='teamPreview'&&w.revisionType==='sabotageSetRevision')&&w.status==='open');
    if(curseWindows.length){
      const nextPhase=incoming.phaseState?.[gymId];
      if(incoming.series!==before.series||Number(incoming.gym)!==Number(before.gym)||nextPhase?.currentPhase!=='battle'||
        nextPhase.battlePhase?.substep!==phase.battlePhase?.substep||curseWindows.some(w=>!nextPhase.battlePhase.revisionWindows?.some(v=>v.id===w.id&&v.status==='open')))
        return 'Confirm each affected set before leaving this window.';
    }
    if ((phase.battlePhase?.revisionWindows||[]).some(w=>w.revisionType==="partingShotReconfirmation"&&w.status==="open")
      && (incoming.series!==before.series||Number(incoming.gym)!==Number(before.gym)||incoming.phaseState?.[gymId]?.currentPhase!=="battle"||incoming.phaseState?.[gymId]?.battlePhase?.substep!=="teamPreview")) return "Reconfirm the revised Party before leaving Team Preview.";
  }
  for (const [gymId,players] of Object.entries(incoming.battleTeams || {})) {
    for (const [playerId,team] of Object.entries(players || {})) {
      const previous=before.battleTeams?.[gymId]?.[playerId];
      if (team?.locked && !previous?.locked) return "Use the player team command to lock a team.";
      if (team?.aaaExhibitionPokemonId!==previous?.aaaExhibitionPokemonId) return "AAA Exhibition assignments require an authorized team command.";
    }
  }
  for (const [gymId,players] of Object.entries(game.serverLockedTeams || {})) for (const playerId of players) {
    const a=before.battleTeams?.[gymId]?.[playerId],b=incoming.battleTeams?.[gymId]?.[playerId];
    const immutable=team=>team && {locked:team.locked,selected:team.selected,badgeBoosts:team.badgeBoosts,selectedBattleSpecies:team.selectedBattleSpecies,
      reinforcementsReserve:team.reinforcementsReserve,revisionNumber:team.revisionNumber,lockedSlots:team.lockedSlots || [],adaptiveConfiguration:team.adaptiveConfiguration,flexConfiguration:team.flexConfiguration,equipmentConfiguration:team.equipmentConfiguration,
      weatherLicensePokemonId:team.weatherLicensePokemonId,terrainLicensePokemonId:team.terrainLicensePokemonId,
      aaaExhibitionPokemonId:team.aaaExhibitionPokemonId,badReputation:team.badReputation,starPower:team.starPower,smuggledTechnique:team.smuggledTechnique};
    if (!isDeepStrictEqual(immutable(a),immutable(b))) return "Server-locked teams can only change through authorized team commands.";
    const windows=before.phaseState?.[gymId]?.battlePhase?.revisionWindows || [];
    if (windows.some(window=>window.affectedPlayerId===playerId && window.status==="open"
        && (incoming.phaseState?.[gymId]?.battlePhase?.revisionWindows || []).find(entry=>entry.id===window.id)?.status==="confirmed")) return "Use the player team command to confirm a revision.";
  }
  return "";
}
module.exports={execute,snapshotConflict};

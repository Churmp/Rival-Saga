"use strict";
let pendingRouteActionCommand = null;
// Compatibility for rooms opened on a server predating Action-entry initialization.
// Only a rejected explore can reach here. Keep the same request ID across the retry.
async function recoverMissingRouteOrder(gameId, request, current) {
  const payload = await fetchAuthoritativeGameState();
  const snapshot = payload.state;
  const unchanged = () => current() && pendingRouteActionCommand === request &&
    !backendStateSaveIsDirty() && activePlayer()?.id === request.body.playerId &&
    backendSync.version === request.body.expectedVersion;
  if (!unchanged() || payload.version !== request.body.expectedVersion ||
      snapshot?.series !== state.series || snapshot.gym !== state.gym ||
      provisionalDeclarationRuntime.phaseFor(snapshot) !== 'action') return false;
  const gym = provisionalDeclarationRuntime.actionGymState(snapshot, { create:true });
  if (gym.turnOrderPlayerIds?.length) return false;
  gym.turnOrderPlayerIds = provisionalDeclarationRuntime.placementOrder(snapshot.players, seriesNames.indexOf(snapshot.series));
  const response = await backendFetch('/api/games/'+encodeURIComponent(gameId)+'/state', {
    method:'PUT', body:JSON.stringify({state:snapshot, expectedVersion:payload.version, clientId:backendSync.clientId})
  });
  const saved = await response.json();
  if (!current()) return false;
  if (!response.ok) throw new Error(saved.error || 'Could not save the Action order.');
  if (pendingRouteActionCommand !== request || backendStateSaveIsDirty() ||
      saved.version !== payload.version+1 || backendSync.version > saved.version ||
      activePlayer()?.id !== request.body.playerId || currentPhase() !== 'action' ||
      state.series !== snapshot.series || state.gym !== snapshot.gym) return false;
  backendSync.version = request.body.expectedVersion = saved.version;
  return true;
}

async function sendRouteActionCommand(command, selection, tokenId = "", residentId = "", ballName = "", recoverBallIds, useChosenCatch=false,useFlockBonus=false) {
  const gameId = currentBackendGameId(), userId = siteShellState.authenticatedUserId, epoch = backendSync.saveIdentityEpoch;
  const context = () => gameId === currentBackendGameId() && userId === siteShellState.authenticatedUserId && epoch === backendSync.saveIdentityEpoch;
  const player = activePlayer();
  if (!(command === 'acquire' && canHostConfirmRebrand()) && !requirePrivatePrepAccess(player, "Routes")) return null;
  const dream=command==='beast-in-a-dream';
  if(dream)command='encounter-ball';
  const choice = command === "purchase-injection" ? {routeNumber:Number(selection),primaryType:tokenId}
    : command === "purchase-extra" ? {}
    : command === "find-passage" ? {resultId:selection,passageType:tokenId}
    : ['steel-spark','dragon-claim','fly-claim','fly-reroll','fly-lucky','fly-keep'].includes(command) ? selection
    : command==='explore'&&residentId?.flyMaterialIds ? {routeNumber:Number(selection),flyMaterialIds:residentId.flyMaterialIds}
    : ['premium-choose','premium-lucky','premium-keep'].includes(command) ? {resultId:selection,speciesId:tokenId}
    : command === "premium-selection" ? {resultId:selection}
    : ['bug-net','web-harvest','skip-web-harvest'].includes(command) ? {resultId:selection}
    : command === "duplicate-preference" ? { routeNumber: Number(selection.routeNumber), residentId: selection.residentId, enabled: selection.enabled }
    : command === "acquire" ? { actionId: selection, ...(useFlockBonus?{useFlockBonus:true}:{}), ...(useChosenCatch?{useChosenCatch:true}:{}), ...(tokenId ? {legacyPokemonId:tokenId} : {}), ...(recoverBallIds!==undefined?{recoverBallIds}:{}) }
    : ["chosen-catch-draw","choose-explorer"].includes(command) ? {opportunityId:selection,residentId}
    : command === "encounter-ball" ? { opportunityId: selection, ...(dream?{perkId:"beast-in-a-dream"}:{tokenId}), kind: residentId, name: ballName }
    : command === "repel" ? { routeNumber: Number(selection), tokenId, battleTierId: residentId }
    : command === "later-loser" ? {opportunityId:selection,residentId,releaseIds:tokenId}
    : command === "fusion-master-ball" ? {opportunityId:selection,residentId}
    : command === "master-ball" ? { opportunityId: selection, tokenId, residentId }
    : command === "extra-encounter" ? { routeNumber: Number(selection), tokenId }
    : command.startsWith("family-visit-") ? {opportunityId:selection,pokemonId:tokenId}
    : command === "explore" ? { routeNumber: Number(selection), ...(tokenId ? {passId:tokenId} : {}), ...(residentId?.dragonType?{dragonType:residentId.dragonType}:{}), ...(residentId?.excavate?{excavate:true}:{}), ...(residentId?.familyVisit?{familyVisit:true}:{}), ...(residentId?.useEncounterPro?{useEncounterPro:true}:{}) } : { opportunityId: selection };
  if(['draw','chosen-catch-draw','master-ball','fusion-master-ball','later-loser'].includes(command)&&
    currentPrivateGameplayView()?.sailorHeadings?.some(o=>o.playerId===player.id&&o.opportunityId===selection)){
    const heading=document.querySelector('[data-voyage="'+CSS.escape(selection)+'"] [aria-pressed="true"]')?.dataset.heading;
    if(heading===undefined)throw Error('Choose your voyage Heading first.');
    choice.heading=heading;
  }
  const fingerprint = JSON.stringify([gameId, userId, epoch, player.id, command, choice]);
  if (pendingRouteActionCommand?.fingerprint !== fingerprint) {
    await ensureBackendStateSavedBeforeAuthoritativeMutation();
    if (!context()) return null;
    pendingRouteActionCommand = { fingerprint, body: { command, ...choice, playerId: player.id,
      requestId: crypto.randomUUID(), expectedVersion: backendSync.version, clientId: backendSync.clientId } };
  }
  const request = pendingRouteActionCommand;
  const send = () => backendFetch(`/api/games/${encodeURIComponent(gameId)}/route-action`, { method: "POST", body: JSON.stringify(request.body) });
  let response = await send();
  let result = await response.json();
  if (!context()) return null;
  if (command === 'explore' && response.status === 409 && result.error === 'Initialize the Action turn order before exploring.') {
    if (!await recoverMissingRouteOrder(gameId, request, context)) {
      if (pendingRouteActionCommand === request) pendingRouteActionCommand = null;
      throw new Error('The Action turn changed. Refresh before exploring again.');
    }
    response = await send();
    result = await response.json();
  }
  if (!context()) return null;
  if (!response.ok || result.ballRecovery) {
    pendingRouteActionCommand = null;
    if(command==='acquire'&&result.ballRecovery&&recoverBallIds===undefined){
      const choiceVersion=backendSync.version;
      const selected=await chooseEncounterBallRecovery(result.ballRecovery);
      if(selected===null||!context())return null;
      if(backendSync.version!==choiceVersion||activePlayer().id!==player.id)throw new Error('The encounter changed while choosing recovery. Review it again before accepting.');
      return sendRouteActionCommand(command,selection,tokenId,residentId,ballName,selected,useChosenCatch,useFlockBonus);
    }
    throw new Error(result.error || "Unable to explore Route.");
  }
  pendingRouteActionCommand = null;
  await loadBackendState();
  if (!context()) return null;
  const workspace = v2RouteWorkspaceState(state.series), outcome = result.outcome;
  if(outcome.pendingShelter){render();return outcome;}
  if (command.startsWith("family-visit-") || ['premium-lucky','premium-keep',"repel", "encounter-ball", "duplicate-preference", "purchase-extra", "purchase-injection", "bug-net"].includes(command)) { render(); return outcome; }
  Object.assign(workspace, { selectedActionId: command === "extra-encounter" ? "extra-encounter" : "encounter", selectedRouteNumber: outcome.routeNumber, activeActionId: outcome.actionId,
    activeOpportunityId: outcome.resultId ? "" : outcome.opportunityId, screen: outcome.resultId ? "result" : "route-detail" });
  state.routeUiState.activeRouteActionIdBySeriesId[state.series] = outcome.actionId;
  if (outcome.nextActionId) {
    Object.assign(workspace,{activeActionId:outcome.nextActionId,activeOpportunityId:outcome.nextOpportunityId,screen:'route-detail'});
    state.routeUiState.activeRouteActionIdBySeriesId[state.series] = outcome.nextActionId;
  }
  state.routeUiState.lastRouteAcquisitionMessage = "";
  if(outcome.flyFinished||outcome.dragonMessage){
    state.routeUiState.lastRouteAcquisitionMessage=outcome.dragonMessage||outcome.flyMessage;
    if(!outcome.nextActionId){Object.assign(workspace,{activeActionId:'',activeOpportunityId:'',screen:'route-detail'});state.routeUiState.activeRouteActionIdBySeriesId[state.series]='';}
  }
  if(outcome.shardColors||outcome.shardPending){
    state.routeUiState.lastRouteAcquisitionMessage=outcome.shardPending?'Review your Excavation Shards in Live Referee.':'Excavation granted '+outcome.shardColors.map(c=>c+' Shard').join(', ')+'.';
    if(!outcome.nextActionId){Object.assign(workspace,{activeActionId:'',activeOpportunityId:'',screen:'route-detail'});state.routeUiState.activeRouteActionIdBySeriesId[state.series]='';}
    render();return outcome;
  }
  if (command === "acquire") {
    const pokemon = state.pokemonRecords.find(row => row.id === outcome.pokemonRecordId);
    if (pokemon) state.routeUiState.lastRouteAcquisitionMessage = `${pokemon.name} joined ${player.name}'s roster.` + (outcome.collectorWheel==='miss'?' Collector Wheel missed.':'');
  }
  render();
  if (command === "explore") pushV2RoutePublicActivity({ stage: "exploring", actorPlayerId: player.id, seriesId: state.series, routeNumber: outcome.routeNumber });
  if (command === "acquire") pushV2RoutePublicActivity({ stage: "obtained", actorPlayerId: player.id, seriesId: state.series, routeNumber: outcome.routeNumber, pokemonRecordId: outcome.pokemonRecordId });
  else if (outcome.resultId) pushV2RoutePublicActivity({ stage: "encountered", actorPlayerId: player.id, seriesId: state.series, routeNumber: outcome.routeNumber });
  return outcome;
}
let pendingRouteRollCommand = null;
function renderTypeCollector(player,opportunityId){
  if(!connectedUndoRoom()||!currentProfileCanControlPlayer(player))return '';
  const offer=currentPrivateGameplayView()?.typeCollector?.find(o=>o.playerId===player.id&&o.opportunityId===opportunityId);
  if(!offer)return '';
  return '<button class="ghost-button token-choice-card" type="button" data-type-collector="'+escapeHtml(offer.actionId)+'" data-expert-key="'+escapeHtml(offer.key)+'">Type Collector · Reroll encounter'+
    '<small>'+escapeHtml(offer.matches.join(' / '))+' on your roster · Once per Gym</small></button>';
}
function luckyClassLabel(result){
  if(SagaLuckyBreak.pair(result))return '';
  const source=result.revisions?.at(-1)?.source;
  if(source?.kind==='find-passage')return 'Find a Passage · '+source.passageType;
  return source?.kind==='bug-net'?'Bug Net · Bug':'';
}
function luckyBreakButton(action,result,option){
  const owner=activePlayer();
  if(!globalThis.SagaLuckyBreak||!owner||result.playerId!==owner.id||!currentProfileCanControlPlayer(owner)||!SagaLuckyBreak.available(state,result))return '';
  if(luckyClassLabel(result)&&!connectedUndoRoom())return '';
  return `<button type="button" class="ghost-button route-lucky-button" data-lucky-roll="${escapeHtml(option.residentId)}" data-route-action="${escapeHtml(action.actionId)}" aria-label="Lucky Break on ${escapeHtml(option.displayName)}">Lucky Break</button>`;
}
function renderLuckyComparison(action,result,player){
  if(!globalThis.SagaLuckyBreak)return '<section class="v2-route-empty-reveal"><strong>Lucky Break</strong><p>Restart the game server and refresh to resume this choice.</p></section>';
  const pending=result.luckyBreak.pending;
  if(!currentProfileCanControlPlayer(player)||result.playerId!==player.id||!pending.original)
    return '<section class="v2-route-empty-reveal"><strong>Lucky Break</strong><p>Waiting for the trainer to choose.</p></section>';
  const other=SagaLuckyBreak.pair(result)?.find(o=>o.residentId!==pending.original.residentId);
  const label=luckyClassLabel(result);
  return `<section class="v2-route-encounter-reveal route-lucky-panel">
    <span class="v2-route-kicker">Lucky Break${label?' · '+escapeHtml(label):''}</span><strong>Which result stays?</strong>
    <p>${other?escapeHtml(other.displayName)+' stays available. Choose which result goes beside it.':'Keep one result for this encounter.'}</p>
    <div class="token-choice-grid">${[pending.original,pending.reroll].map((r,i)=>`<button type="button" class="ghost-button token-choice-card" data-lucky-keep="${escapeHtml(r.residentId)}" data-route-action="${escapeHtml(action.actionId)}">
      <small>${i?'Reroll':'Original'}</small><strong>${escapeHtml(r.displayName)}</strong></button>`).join('')}</div>
    </section>`;
}
async function resolveRouteLuckyBreak(button){
  const actionId=button.dataset.routeAction,choose=button.hasAttribute('data-lucky-keep');
  const residentId=choose?button.dataset.luckyKeep:button.dataset.luckyRoll;
  if(connectedUndoRoom())return sendRouteRollCommand(choose?'lucky-break-choose':'lucky-break',actionId,'',residentId);
  const routeState=v2EnsureRouteSeriesState(state.series),playerId=activePlayer().id;
  const action=v2FindRouteActionOrOperation(v2EnsureActionPhase(),state.series,actionId);
  const {route,opportunity}=v2FindOpportunity(routeState,action?.opportunityId);
  const result=action.resultId?v2FindResult(routeState,action.resultId).result:opportunity;
  if(!result||result.playerId!==playerId||!['unresolved','pending'].includes(result.status)||currentPhase()!=='action')throw Error('Choose your pending Route encounter.');
  if(luckyClassLabel(result))throw Error('Reconnect to finish this Class encounter.');
  const residents=v2EligibleResidents(route,action.resultId?[v2CurrentResultRevision(result).residentId]:[],{routeState,opportunityId:result.opportunityId,playerId});
  const pool=SagaLuckyBreak.candidates(result,residents,v2OwnedSpeciesKeysForPlayer(playerId),v2Slugify);
  if(choose){
    if(SagaLuckyBreak.pair(result))SagaLuckyBreak.choose(result,residentId,pool);
    else{
      const trial={...result,luckyBreak:{...result.luckyBreak}};
      if(SagaLuckyBreak.choose(trial,residentId,pool))
        v2RerollRouteResult(result,playerId,{kind:'lucky-break',reason:'lucky-break'},{selectedResidentId:residentId});
      result.luckyBreak=trial.luckyBreak;
    }
  }else{
    const random=v2CreateRng(JSON.stringify([routeState.seed,result.opportunityId,result.currentRevision,'lucky-break']));
    const reveal=SagaLuckyBreak.reveal(state,result,residentId,pool,rows=>SagaInfestation.draw(state,playerId,rows,undefined,random));
    if(reveal.hazard){
      if(action.resultId){
        v2LoseRouteEncounter(routeState,route,result,reveal.hazard);
        delete result.dejaVu;
      }else{
        v2DrawRouteActionEncounter(actionId,{actingPlayerId:playerId,luckyHazard:reveal.hazard});
        delete result.familyReunionChoices;delete result.explorerCandidates;
      }
    }
    result.luckyBreak=reveal.use;
  }
  v2BumpRouteRevision(routeState);
  addLogEntry({action:'pokemon',category:'pokemon',type:'lucky-break',playerId,item:choose?'Lucky Break · Chose a result.':'Lucky Break · Rerolled one result.'});
  v2PersistAndRender();
}
function renderEncounterExpert(player,opportunityId){
  if(!connectedUndoRoom()||!currentProfileCanControlPlayer(player))return '';
  const offer=currentPrivateGameplayView()?.encounterExpert?.find(o=>o.playerId===player.id&&o.opportunityId===opportunityId);
  if(!offer)return '';
  const pair=offer.kind!=='single';
  return '<button class="ghost-button token-choice-card" type="button" data-encounter-expert="'+escapeHtml(offer.actionId)+'" data-expert-key="'+escapeHtml(offer.key)+'">Encounter Expert · '+
    (pair?'Reroll both':'Reroll encounter')+'<small>Once per Gym · '+(pair?'Choose from the new pair':'Keep the new result')+'</small></button>';
}
async function sendRouteRollCommand(command, actionId, tokenId = "", residentId = "", expertKey = "") {
  const gameId = currentBackendGameId(), userId = siteShellState.authenticatedUserId, epoch = backendSync.saveIdentityEpoch;
  const context = () => gameId === currentBackendGameId() && userId === siteShellState.authenticatedUserId && epoch === backendSync.saveIdentityEpoch;
  const player = activePlayer();
  if (!requirePrivatePrepAccess(player, "Route reroll")) return;
  const fingerprint = JSON.stringify([gameId, userId, epoch, player.id, command, actionId, tokenId,residentId,expertKey]);
  if (pendingRouteRollCommand?.fingerprint !== fingerprint) {
    await ensureBackendStateSavedBeforeAuthoritativeMutation();
    if (!context()) return;
    pendingRouteRollCommand = { fingerprint, body: { command, actionId, tokenId, ...(expertKey?{expertKey}:{}), ...(residentId?{residentId}:{}), playerId: player.id,
      requestId: crypto.randomUUID(), expectedVersion: backendSync.version, clientId: backendSync.clientId } };
  }
  const response = await backendFetch(`/api/games/${encodeURIComponent(gameId)}/route-roll`, { method: "POST", body: JSON.stringify(pendingRouteRollCommand.body) });
  const result = await response.json();
  if (!context()) return;
  if (!response.ok) { pendingRouteRollCommand = null; throw new Error(result.error || "Unable to reroll encounter."); }
  pendingRouteRollCommand = null;
  await loadBackendState();
  if (command === "token-reroll") state.liveRefereeCollapsed = false;
  render();
}
let pendingEncounterTokenCommand = null;
async function useRouteEncounterToken(command, tokenId, targetId, releaseId) {
  const gameId = currentBackendGameId(), userId = siteShellState.authenticatedUserId, epoch = backendSync.saveIdentityEpoch;
  const context = () => gameId === currentBackendGameId() && userId === siteShellState.authenticatedUserId && epoch === backendSync.saveIdentityEpoch;
  try {
    const player = activePlayer();
    if (!requirePrivatePrepAccess(player, "Encounter Tokens")) return;
    const fingerprint = JSON.stringify([gameId, userId, epoch, player.id, command, tokenId, targetId, releaseId]);
    if (pendingEncounterTokenCommand?.fingerprint !== fingerprint) {
      await ensureBackendStateSavedBeforeAuthoritativeMutation();
      if (!context()) return;
      pendingEncounterTokenCommand = { fingerprint, body: { command, playerId: player.id, tokenId, targetId, releaseId,
        requestId: crypto.randomUUID(), expectedVersion: backendSync.version, clientId: backendSync.clientId } };
    }
    const response = await backendFetch(`/api/games/${encodeURIComponent(gameId)}/encounter-token`, { method: "POST", body: JSON.stringify(pendingEncounterTokenCommand.body) });
    const result = await response.json();
    if (!context()) return;
    if (!response.ok) { pendingEncounterTokenCommand = null; throw new Error(result.error || "Encounter Token could not resolve."); }
    pendingEncounterTokenCommand = null;
    await loadBackendState(); render();
  } catch (error) { if (context()) alert(error.message || "Unable to use Encounter Token. Retry the same choice if the connection failed."); }
}
function routeEncounterTokenCapabilities(player) {
  if (currentPhase() !== "action") return [];
  const eligible = SagaRouteEncounterEligibility.eligible(state), own = eligible.filter(p => p.trainerId === player.id), rivals = eligible.filter(p => p.trainerId !== player.id);
  return [["quick-ball", "quick-ball-token", "Quick Ball"], ["honey", "honey-token", "Honey"]].flatMap(([command, id, label]) => {
    const token = SagaRouteEncounterEligibility.usableToken(state,player,id);
    if (!token) return [];
    const options = list => list.map(p => `<option value="${escapeHtml(p.id)}">${escapeHtml(p.name)} · ${escapeHtml(state.players.find(owner => owner.id === p.trainerId)?.name || p.trainerId)}</option>`).join("");
    const blocked = controlTokenEffects.ceasefireTokenReason(state,id);
    const offers = command === "quick-ball" ? own : [];
    const usable = !blocked && rivals.length && (command === "honey" || offers.length);
    return [{ id, label, marker: command === "honey" ? "H" : "Q", countLabel: blocked ? "Blocked" : "Ready", sourceLabel: "Inventory",
      description: command === "honey" ? "Copy a rival's Route encounter this Action Phase." : "Release your encounter, then permanently steal a rival's encounter.",
      detailHtml: blocked ? `<p>${escapeHtml(blocked)}</p>` : !usable ? `<p>No eligible ${command === "quick-ball" ? "pair of encounters" : "rival encounters"} this Action Phase.</p>` : `
        ${command === "quick-ball" ? `<label class="v2-route-effect-field">Your encounter to release<select data-v2-route-effect-field="encounterRelease">${options(offers)}</select></label>` : ""}
        <label class="v2-route-effect-field">Rival encounter<select data-v2-route-effect-field="encounterTarget">${options(rivals)}</select></label>
        <p>${command === "honey" ? "Start at the base stage and follow the encounter’s evolution path this Series. Development and held Items stay behind. The original stays with its Trainer." : "The stolen Pokémon keeps its identity and permanent development."}</p>
        <button class="v2-route-effect-apply" type="button" data-v2-route-effect-apply="${command}" data-v2-token-id="${escapeHtml(token.id)}">Use ${label}</button>` }];
  });
}

function chooseEncounterBallRecovery(recovery) {
  if(document.querySelector('.encounter-ball-recovery'))return Promise.resolve(null);
  return new Promise(resolve=>{
    const dialog=document.createElement('dialog');dialog.className='encounter-ball-recovery';
    dialog.innerHTML=`<form method="dialog"><h2>Keep your encounter</h2><p>These customizations could not be applied. Select what to recover. Unchecked uses stay spent.</p><div class="encounter-ball-recovery-options">${recovery.options.map(option=>`<label><input type="checkbox" value="${escapeHtml(option.id)}"><span><strong>${escapeHtml(option.name)}</strong><small>${escapeHtml(option.customization)}</small></span><strong>${formatMoney(option.cost)}</strong></label>`).join('')}</div><footer><strong data-recovery-total>Total: $0</strong><div><button type="button" class="ghost-button" data-recovery-cancel>Cancel</button><button type="submit" class="buy-button">Accept encounter</button></div></footer></form>`;
    const selected=()=>[...dialog.querySelectorAll('input:checked')].map(input=>input.value);
    const update=()=>{const ids=selected(),total=recovery.options.reduce((sum,o)=>sum+(ids.includes(o.id)?o.cost:0),0);dialog.querySelector('[data-recovery-total]').textContent=`Total: ${formatMoney(total)}`;dialog.querySelector('[type=submit]').disabled=total>0&&total>recovery.balance;};
    const finish=value=>{dialog.close();dialog.remove();resolve(value);};
    dialog.addEventListener('change',update);dialog.querySelector('form').addEventListener('submit',event=>{event.preventDefault();finish(selected());});
    dialog.querySelector('[data-recovery-cancel]').addEventListener('click',()=>finish(null));dialog.addEventListener('cancel',event=>{event.preventDefault();finish(null);});
    document.body.append(dialog);update();dialog.showModal();
  });
}

function renderFamilyVisitChoices(family) {
  const attrs=(id,command)=>' data-family-visit-pick="'+escapeHtml(id)+'" data-family-opportunity="'+escapeHtml(family.opportunityId)+'" data-family-command="'+command+'"';
  const {comparison,options,canCompare}=family;
  if(comparison){
    const original=options[comparison.index];
    return '<section class="route-class-choice"><h3>Family Visit</h3>'+
      renderLegacyLuckyComparison(original,comparison.reroll,cmd=>attrs(original.id,cmd))+'</section>';
  }
  return '<section class="route-class-choice"><h3>Family Visit</h3><p>Choose one Battle Box Pokémon to join your Active Roster.</p>'+
    (canCompare?'<p>Lucky Break can reroll one choice. Keeping either result spends your use for this Gym.</p>':'')+
    '<div class="token-choice-grid">'+options.map(o=>{
      const pick='<button type="button" class="ghost-button token-choice-card"'+attrs(o.id,'choose')+'>'+escapeHtml(o.name)+'</button>';
      return canCompare?'<div class="legacy-box-member">'+pick+'<button type="button" class="ghost-button mini-button"'+
        attrs(o.id,'lucky-break')+' aria-label="Use Lucky Break on '+escapeHtml(o.name)+'">Lucky Break</button></div>':pick;
    }).join('')+'</div></section>';
}
document.addEventListener('click',async event=>{
  const button=event.target.closest?.('[data-family-visit-pick]');if(!button)return;
  button.disabled=true;
  try{await sendRouteActionCommand('family-visit-'+button.dataset.familyCommand,button.dataset.familyOpportunity,button.dataset.familyVisitPick);}
  catch(error){alert(error.message);}finally{button.disabled=false;}
});
function renderBugRouteControls(player, result = null) {
  if(!connectedUndoRoom()||!currentProfileCanControlPlayer(player))return '';
  const rows=Object.values(state.v2?.routeEncounterBySeriesId||{}).flatMap(s=>s.routes||[]).flatMap(r=>r.encounterResults||[]);
  const active=ability=>!!SagaClassAbilitySource.forAbility(state,player.id,'bug-catcher.'+ability,controlTokenEffects);
  const used=kind=>rows.some(r=>(kind==='bugNet'?(r.bugNetUses||[r.bugNet]):[r[kind]]).some(use=>use?.playerId===player.id&&use.series===state.series&&Number(use.gym)===Number(state.gym)&&use.status==='used'));
  const tiers=['lc','lc-elite','safari','safari-elite','poke','poke-elite','great','great-elite','ultra','ultra-elite','master','master-elite'];
  const actions=[...(state.v2?.actionPhaseBySeriesId?.[state.series]?.actions||[]),...(state.v2?.routeEffectOperationsBySeriesId?.[state.series]||[])];
  const effects=globalThis.currentPrivateGameplayView?.()?.effectStatus;
  const personal=effects?.version===backendSync.version?effects.byPlayer.find(p=>p.playerId===player.id)?.rows:[];
  const allowed=personal?.find(r=>r.key==='class:bug-catcher.bug-net');
  const offer=personal?.find(r=>r.key==='class:bug-catcher.web-harvest');
  const pending=allowed?rows.filter(r=>allowed.eligibleResultIds?.includes(r.resultId)):
    active('bug-net')&&!used('bugNet')?rows.filter(r=>r.status==='unresolved'&&!r.luckyBreak?.pending&&!r.dejaVu&&!r.secondChance&&!r.encounterExpert&&!r.premiumSelection&&!r.bugNet?.forced&&
    !globalThis.SagaRookieInterference?.reason(state,player.id,r.playerId,true)&&
    actions.some(a=>a.resultId===r.resultId&&Number(a.gym)===Number(state.gym))&&(r.playerId===player.id||tiers.indexOf(r.revisions.find(v=>v.revisionNumber===r.currentRevision)?.battleTier?.id)>0)):[];
  const net=pending.length?`<section class="route-class-choice"><h3>Bug Net</h3><p>Replace one pending encounter with a random Bug Pokémon. Once per Gym.</p><div class="token-choice-grid">${pending.map(r=>`<button class="ghost-button token-choice-card" type="button" data-bug-route-command="bug-net" data-bug-result="${escapeHtml(r.resultId)}">${escapeHtml(state.players.find(p=>p.id===r.playerId)?.name||'Trainer')} · Use Bug Net${r.playerId===player.id?'':' · lower tier, must acquire'}</button>`).join('')}</div></section>`:'';
  const harvest=result?.webHarvest?.status==='pending'&&result.webHarvest.series===state.series&&Number(result.webHarvest.gym)===Number(state.gym)&&result.playerId===player.id?`<section class="route-class-choice"><h3>Web Harvest</h3><p>Gain an Arena Trap for this Gym. It expires at Gym End.</p><div class="v2-route-result-actions">${(offer?offer.routeResultId===result.resultId&&offer.canBuy:active('web-harvest')&&!used('webHarvest'))?`<button class="buy-button" type="button" data-bug-route-command="web-harvest" data-bug-result="${escapeHtml(result.resultId)}">Pay $${SagaModifierActionRules.actionPrice(state,2000).finalPrice.toLocaleString()} · Take Temporary Arena Trap</button>`:''}<button class="ghost-button" type="button" data-bug-route-command="skip-web-harvest" data-bug-result="${escapeHtml(result.resultId)}">Skip Web Harvest</button></div></section>`:'';
  return net+harvest;
}

function renderPremiumSelection(player,result){
 if(!connectedUndoRoom()||!currentProfileCanControlPlayer(player)||result.playerId!==player.id||result.status!=='unresolved')return '';
 const choice=result.premiumSelection;
 if(choice?.status==='choosing'){
   const pending=choice.luckyBreak?.pending;
   const canRoll=!choice.luckyBreak&&globalThis.SagaLuckyBreak?.availableForPlayer(state,player.id);
   const options=pending?[choice.options[pending.index],pending.reroll]:choice.options||[];
   const control=(o,action,label,style)=>`<button class="${style}" type="button" data-premium-command="${action}"
     data-premium-result="${escapeHtml(result.resultId)}" data-premium-species="${escapeHtml(o.speciesId)}"
     aria-label="${label} · ${escapeHtml(o.displayName)}">${label}</button>`;
   return `<section class="route-class-choice"><h3>${pending?'Lucky Break · Premium Selection':'Premium Selection'}</h3>
     <p>${pending?'Keep one option, then choose from the full offer.':'Choose one replacement. Your charge and payment are already committed.'}</p>
     <div class="${pending?'token-choice-grid':'premium-choice-grid'}">${options.map((o,i)=>`<article class="premium-choice-card">
       <span class="live-referee-wicked-sprite">${renderPokemonSpriteContent({name:o.displayName,chosenSpriteKey:normalizePokemonApiName(o.displayName)})}</span>
       <strong>${escapeHtml(o.displayName)}</strong><small>${escapeHtml(choice.tier.label||formatPokemonBalanceTierLabel(choice.tier.id))} · ${escapeHtml(o.types.join(' / '))}</small>
       ${pending?control(o,'premium-keep',i?'Keep reroll':'Keep original','buy-button'):control(o,'premium-choose','Choose this Pokémon','buy-button')}
       ${canRoll?control(o,'premium-lucky','Lucky Break','ghost-button route-lucky-button'):''}
     </article>`).join('')}</div></section>`;
 }
 const source=window.SagaClassAbilitySource.forNative(state,player.id,'rich-kid.premium-selection',controlTokenEffects);
 if(choice||result.luckyBreak?.pending||result.secondChance||result.encounterExpert||result.bugNet?.forced||result.revisions.some(r=>r.reason==='master-ball-selection')||!source)return '';
 const charges=source.record?.premiumSelectionCharges||0,price=SagaModifierActionRules.actionPrice(state,2000).finalPrice;
 return '<section class="route-class-choice"><h3>Premium Selection</h3><p>'+charges+(charges===1?' charge':' charges')+' · Reveal up to 8 Pokémon from this encounter’s exact tier and choose one instead.</p><button class="buy-button" type="button" data-premium-command="premium-selection" data-premium-result="'+escapeHtml(result.resultId)+'" '+(!charges||player.balance<price?'disabled':'')+'>Spend 1 charge + $'+formatMoney(price)+' · Reveal choices</button></section>';
}
function renderDragonCalling(route,view,cost){
  const pending=view.pending;
  const title=pending?pending.dragonType+' · Choose one':'Dragon Calling';
  const detail=pending?'All options locked on reveal. Choose one Pokémon to join your roster.':
    'Replace this encounter with four choices up to two tiers above this Gym. No rerolls or encounter upgrades.';
  const cards=pending?pending.options.map(o=>`<button class="buy-button token-choice-card" type="button"
    data-dragon-pick="${escapeHtml(o.id)}" data-dragon-op="${escapeHtml(pending.opportunityId)}">
    <strong>Take ${escapeHtml(o.name)}</strong><small>${escapeHtml(o.tier)}</small></button>`):
    ['Dragon','Flying'].map(type=>`<button class="buy-button token-choice-card" type="button" data-dragon-call="${type}"
      data-dragon-route="${Number(route.routeNumber)}" ${view.affordable?'':'disabled'}>
      <strong>Call ${type}</strong><small>$2,000${view.fee?' + $'+view.fee.toLocaleString()+' Payday':''} · ${cost?'Route Action':'Free visit'}</small></button>`);
  return `<section class="route-class-choice"><h3>${escapeHtml(title)}</h3><p>${detail}</p>
    <div class="token-choice-grid">${cards.join('')}</div></section>`;
}
document.addEventListener('click',async event=>{
  const button=event.target.closest('[data-dragon-call],[data-dragon-pick]');
  if(!button||button.disabled)return;
  const {dragonPick,dragonOp,dragonCall,dragonRoute}=button.dataset;
  const controls=button.parentElement.querySelectorAll('button');
  controls.forEach(b=>b.disabled=true);
  try{
    if(dragonPick)await sendRouteActionCommand('dragon-claim',{opportunityId:dragonOp,speciesId:dragonPick});
    else{
      const num=Number(dragonRoute);
      const passId=document.querySelector(`[data-route-pass-for="${num}"]`)?.value||'';
      const useEncounterPro=Boolean(document.querySelector(`[data-encounter-pro-for="${num}"]`)?.checked);
      await sendRouteActionCommand('explore',num,passId,{dragonType:dragonCall,useEncounterPro});
    }
  }catch(error){alert(error.message);}
  finally{controls.forEach(b=>b.disabled=false);}
});
document.addEventListener('change',event=>{
  if(!event.target.matches('[data-later-material]'))return;
  const panel=event.target.closest('[data-later-panel]');
  const full=panel.querySelectorAll('[data-later-material]:checked').length===2;
  for(const row of panel.querySelectorAll('[data-later-material]'))row.disabled=full&&!row.checked;
  panel.querySelector('button').disabled=!full;
});
function renderBirdkeeperFly(route,view,pending){
  const v=pending?view.pending:null;
  const comparing=v?.luckyComparison;
  const canRoll=v?.luckyEligible&&globalThis.SagaLuckyBreak?.availableForPlayer(state,view.playerId);
  const grid=(rows,kind)=>`<div class="token-choice-grid">${rows.map(r=>{
    const pick=`<label class="token-choice-card"><input type="checkbox" data-fly-pick="${kind}" value="${escapeHtml(r.id)}">
      ${escapeHtml(r.name)}${r.tier?' · '+escapeHtml(r.tier):''}</label>`;
    if(kind!=='resident'||!canRoll)return pick;
    return `<div class="route-lucky-slot">${pick}<button type="button" class="ghost-button route-lucky-button"
      data-fly-command="lucky" data-fly-resident="${escapeHtml(r.id)}" aria-label="Lucky Break on ${escapeHtml(r.name)}">Lucky Break</button></div>`;
  }).join('')}</div>`;
  if(comparing){
    const pair=[v.options[comparing.index],comparing.reroll];
    return `<section class="route-class-choice route-lucky-panel" data-fly-route="${Number(route.routeNumber)}" data-fly-op="${escapeHtml(v.opportunityId)}">
      <h3>Lucky Break · Fly</h3><p>Keep one option, then choose up to two Pokémon from the full offer.</p>
      <div class="token-choice-grid">${pair.map((r,i)=>`<button type="button" class="ghost-button token-choice-card"
        data-fly-command="keep" data-fly-resident="${escapeHtml(r.id)}"><small>${i?'Reroll':'Original'}</small>
        <strong>${escapeHtml(r.name)}</strong><small>${escapeHtml(r.tier||'')}</small></button>`).join('')}</div></section>`;
  }
  const materials=grid(view.materials,'material');
  return '<section class="route-class-choice" data-fly-route="'+Number(route.routeNumber)+'" data-fly-op="'+escapeHtml(v?.opportunityId||'')+'"><h3>Fly</h3>'+
    (v ? '<p>Choose up to two residents to take.</p>'+grid(v.options,'resident')+'<button class="buy-button" type="button" data-fly-command="claim">Confirm picks</button>'+
      (!v.rerolled&&view.materials.length?'<details><summary>Reroll all options</summary>'+materials+'<button type="button" class="ghost-button" data-fly-command="reroll" disabled>Release one and reroll</button></details>':'')
    : '<p>Choose two Flying Pokémon to release for this Route encounter.</p>'+materials+'<button class="buy-button" type="button" data-fly-command="start" disabled>Release two and reveal · Use Route Action</button>')+'</section>';
}
document.addEventListener('change',event=>{
  const pick=event.target.closest('[data-fly-pick]');if(!pick)return;
  const panel=pick.closest('[data-fly-route]'),kind=pick.dataset.flyPick;
  const inputs=[...panel.querySelectorAll('[data-fly-pick="'+kind+'"]')],n=inputs.filter(e=>e.checked).length;
  const max=kind==='material'&&panel.dataset.flyOp?1:2;
  for(const input of inputs)input.disabled=!input.checked&&n>=max;
  if(kind==='material')panel.querySelector('[data-fly-command="'+(max===1?'reroll':'start')+'"]').disabled=n!==max;
});
document.addEventListener('click',event=>{
  const button=event.target.closest('[data-fly-command]');if(!button||button.disabled)return;
  const panel=button.closest('[data-fly-route]'),cmd=button.dataset.flyCommand,opportunityId=panel.dataset.flyOp;
  const picks=kind=>[...panel.querySelectorAll('[data-fly-pick="'+kind+'"]:checked')].map(input=>input.value);
  const request=cmd==='start'?sendRouteActionCommand('explore',Number(panel.dataset.flyRoute),'',{flyMaterialIds:picks('material')}):
    ['lucky','keep'].includes(cmd)?sendRouteActionCommand('fly-'+cmd,{opportunityId,residentId:button.dataset.flyResident}):
    cmd==='reroll'?sendRouteActionCommand('fly-reroll',{opportunityId,materialId:picks('material')[0]}):sendRouteActionCommand('fly-claim',{opportunityId,residentIds:picks('resident')});
  request.catch(error=>alert(error.message));
});

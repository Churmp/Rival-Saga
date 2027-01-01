function renderGraveyardProgress(player, session, selectedValue = 0) {
  const {threshold} = SagaPerkRuntime.graveyardRiteTerms(state,player.id,session.graveyardLicense);
  const total = session.sacrificeLocked ? Number(session.destroyValue || 0) : selectedValue;
  const metric = (label,value) => '<div><dt>'+label+'</dt><dd>'+value+'</dd></div>';
  return '<dl>'+metric(statusEmblemLabel('Destroy Value','destroy-value'),'$'+formatMoney(Math.max(0,total-Number(session.spentValue || 0))))+
    (session.sacrificeLocked ? metric('Rites resolved',session.rites.filter(rite=>rite.status==='resolved').length+' / '+session.rites.length)
      : metric('Rites from selection',Math.floor(total/threshold))+metric('Until next Rite','$'+formatMoney(threshold-total%threshold)))+
    (session.robberyRemaining > 0 ? metric('Token thefts available',session.robberyRemaining) : '')+'</dl>';
}

"use strict";

// Current Action procedures. Cross-player effects finish through the shared
// resolution record; Action effects do not allow opponent responses.
const graveyardRiteFamilies = Object.freeze([
  ["curse-ritual", "Curse Ritual"], ["badge-hex", "Badge Hex"], ["move-seal", "Move Seal"],
  ["ability-seal", "Ability Seal"], ["item-burial", "Item Burial"], ["lingering-hex", "Lingering Hex"],
  ["restrict-rite", "Restrict Rite"], ["grave-robbery", "Grave Robbery"]
]);

function graveyardRiteText(option) {
  const tier = option.tier;
  return {
    "curse-ritual": `Roll ${tier === 1 ? 2 : 3} Curses; choose ${tier === 3 ? 2 : 1} to receive as Tokens.`,
    "badge-hex": tier === 3 ? "One Pokémon permanently requires +1 Badge." : `${tier === 2 ? "Up to two Pokémon each require" : "One Pokémon requires"} +1 Badge this Gym.`,
    "move-seal": tier === 3 ? "One Pokémon may submit only two Moves this Gym." : `${tier === 2 ? "Up to two Pokémon" : "One Pokémon"} may submit only three Moves this Gym.`,
    "ability-seal": `${tier === 2 ? "Up to two Pokémon" : "One Pokémon"} may use only natural Abilities for ${tier} Gym${tier === 1 ? "" : "s"}.`,
    "item-burial": `Up to ${tier} Pokémon cannot hold Items this Gym.`,
    "lingering-hex": `Extend ${tier === 2 ? "up to two negative effects" : "one negative effect"} by ${tier === 3 ? 2 : 1} Gym${tier === 3 ? "s" : ""}.`,
    "restrict-rite": `Restrict ${tier === 1 ? 1 : 2} Pokémon for ${tier === 3 ? 2 : 1} Gym${tier === 3 ? "s" : ""}.`,
    "grave-robbery": `Steal the first ${tier === 3 ? 2 : 1} Token${tier === 3 ? "s" : ""} you would destroy this visit. Listed value still applies.`
  }[option.family];
}

let pendingGraveyardStart=null;
async function startCurrentGraveyardVisit(passId='',pokemonIds) {
  if(connectedUndoRoom())return sendGraveyardCommand(pokemonIds?'start-sacrifice':'start',{
    ...(passId?{passId}:{}),...(pokemonIds?{pokemonIds}:{})
  });
  if (SagaVendingRules.locationBlocked(state, activePlayer().id, 'graveyard')) return;
  const session = await createFacilityVisit("graveyard", passId, { graveyardLicense: SagaVendingRules.upgradeActive(state, activePlayer().id, 'graveyard',passId ? 0 : undefined), sacrificeLocked: false, destroyValue: 0, spentValue: 0, sacrifices: [], rites: [], destroyedTokens: [], robberyRemaining: 0 });
  if (session && pokemonIds) await lockGraveyardSacrifices(pokemonIds,true);
  return session;
}

function graveyardSacrificeValue(pokemon, playerId = activePlayer().id) {
  const session = modernActionSession('graveyard', playerId);
  return SagaVendingRules.graveyardValue(pokemonReleaseValue(pokemon), session ? session.graveyardLicense : SagaVendingRules.upgradeActive(state, playerId, 'graveyard'));
}

async function sendGraveyardCommand(command,selection={}) {
  if(connectedUndoRoom()){
    const gameId=currentBackendGameId(),userId=siteShellState.authenticatedUserId,epoch=backendSync.saveIdentityEpoch;
    const current=()=>gameId===currentBackendGameId()&&userId===siteShellState.authenticatedUserId&&epoch===backendSync.saveIdentityEpoch;
    try{
      const player=activePlayer();if(!requirePrivatePrepAccess(player,'Graveyard'))return;
      const fingerprint=JSON.stringify([gameId,userId,epoch,player.id,command,selection]);
      if(pendingGraveyardStart?.fingerprint!==fingerprint){await ensureBackendStateSavedBeforeAuthoritativeMutation();if(!current())return;
        pendingGraveyardStart={fingerprint,body:{command,...selection,playerId:player.id,requestId:crypto.randomUUID(),expectedVersion:backendSync.version,clientId:backendSync.clientId}};}
      const response=await backendFetch('/api/games/'+encodeURIComponent(gameId)+'/graveyard',{method:'POST',body:JSON.stringify(pendingGraveyardStart.body)});
      const result=await response.json();if(!current())return;
      if(!response.ok){pendingGraveyardStart=null;throw Error(result.error||'Unable to start Graveyard.');}
      pendingGraveyardStart=null;await loadBackendState({renderAfter:false});if(current() && activePlayer().id===player.id) v2SetSelectedActionDestination('graveyard');render();return modernActionSession('graveyard',player.id);
    }catch(error){if(current())alert(error.message||'Unable to start Graveyard. Retry to recover the same request.');return null;}
  }
  return null;
}

function currentGraveyardSacrificePool(playerId) {
  return frontierEligiblePokemon(playerId).filter((pokemon) => !pokemon.rental && !pokemon.paintedCopy && !(state.rosterLoans||[]).some(l=>l.pokemonId===pokemon.id&&l.status==='active') && !pokemon.reserved && !pokemon.teamLocked && pokemonReleaseValue(pokemon) > 0);
}

async function lockGraveyardSacrifices(ids, confirmed = false) {
  const session = modernActionSessionAccess("graveyard");
  if (!session || session.sacrificeLocked) return;
  const unique = [...new Set(ids)];
  if (!unique.length) {
    if (await SagaDialog.confirm('Leave without sacrificing any Pokémon? This visit still counts.')
      && modernActionSession('graveyard',activePlayer().id)?.id === session.id) await finishCurrentActionOperation();
    return;
  }
  const pool = currentGraveyardSacrificePool(session.playerId);
  const records = unique.map((id) => pool.find((pokemon) => pokemon.id === id));
  if (!records.length || records.some((pokemon) => !pokemon)) return alert("Choose eligible Pokémon to sacrifice.");
  const total = records.reduce((sum, pokemon) => sum + graveyardSacrificeValue(pokemon, session.playerId), 0);
  if (!confirmed && !await SagaDialog.confirm(`Release ${records.map((pokemon) => pokemon.name).join(", ")} irrecoverably for ${formatMoney(total)} Destroy Value?`)) return;
  if(connectedUndoRoom())return sendGraveyardCommand('sacrifice',{pokemonIds:unique});
  records.forEach((pokemon) => {
    session.sacrifices.push({ id: pokemon.id, name: pokemon.name, value: graveyardSacrificeValue(pokemon, session.playerId) });
    Object.assign(pokemon, { status: "Released", rosterType: "Released", releaseReason: "Graveyard", unrecoverable: true,
      releasedSeries: state.series, releasedGym: Number(state.gym), releasedAt: new Date().toISOString() });
    addPokemonLog(pokemon, "Graveyard sacrifice", "Irrecoverable release");
  });
  session.destroyValue = total;
  session.sacrificeLocked = true;
  const {threshold,offerCount} = SagaPerkRuntime.graveyardRiteTerms(state,session.playerId,session.graveyardLicense);
  const eligibility=SagaLuckyBreak.offerEligibility(state,session.playerId);
  session.rites = Array.from({ length: Math.floor(total / threshold) }, (_, index) => ({
    ...eligibility,id: `${session.id}-rite-${index + 1}`, status: "choice",
    options:Array.from({length:offerCount},()=>drawLocalRite(session))
  }));
  session.results.push(`Sacrificed ${records.map((pokemon) => pokemon.name).join(", ")}: ${formatMoney(total)} Destroy Value and ${session.rites.length} Rites`);
  syncPlayerPokemonLists();
  saveModernActionSession(session);
}

function drawLocalRite(session){
  const total=session.destroyValue,weights=total>=24000?[65,27]:total>=18000?[70,24]:total>=12000?[75,21]:[80,18];
  const roll=Math.random()*100,base=roll<weights[0]?1:roll<weights[0]+weights[1]?2:3;
  const tier=session.darkMoonId?Math.min(3,base+1):base;
  const [family,name]=randomEntry(graveyardRiteFamilies.filter(([id])=>tier>1||id!=='grave-robbery'));
  return {family,name,tier};
}
function currentGraveyardRite(session) {
  return session?.rites?.find((rite) => !["resolved", "negated", "canceled"].includes(rite.status));
}

function rollGraveyardCurseOptions(catalog, count, random = Math.random) {
  // Weighted sampling without replacement: Purge has half the weight of each
  // other Curse on every draw. Persist the resulting offers on the Rite.
  const pool = [...new Map(catalog.filter(token => token.tokenType === "curse" || /curse/i.test(token.category || ""))
    .map(token => [token.id, token])).values()];
  const result = [];
  while (pool.length && result.length < count) {
    const weight = token => token.id === "purge-curse" ? 1 : 2;
    let roll = random() * pool.reduce((total, token) => total + weight(token), 0);
    let index = pool.length - 1;
    for (let i = 0; i < pool.length; i += 1) {
      roll -= weight(pool[i]);
      if (roll < 0) { index = i; break; }
    }
    const [token] = pool.splice(index, 1);
    result.push({ id: token.id, name: token.name, description: token.description || "" });
  }
  return result;
}

function chooseGraveyardRite(index) {
  if(connectedUndoRoom()){
    const session=modernActionSessionAccess('graveyard'),rite=currentGraveyardRite(session);
    if(!rite)return;
    return sendGraveyardCommand('choose-rite',{riteId:rite.id,optionIndex:index});
  }
  const session = modernActionSessionAccess("graveyard");
  const rite = currentGraveyardRite(session);
  const option = rite?.options?.[index];
  if (!option || rite.status !== "choice" || session.luckyRite?.stage==='comparing') return;
  delete rite.luckyEligible;
  rite.choice = structuredClone(option);
  rite.status = "targets";
  if (option.family === "grave-robbery") {
    session.robberyRemaining += option.tier === 3 ? 2 : 1;
    rite.status = "resolved";
    session.results.push(`${option.name} ${option.tier}: ${graveyardRiteText(option)}`);
  }
  if (option.family === "curse-ritual") {
    Object.assign(rite,SagaLuckyBreak.offerEligibility(state,session.playerId));
    rite.curseOptions = rollGraveyardCurseOptions(activeTokenCatalog(), option.tier === 1 ? 2 : 3);
  }
  saveModernActionSession(session);
}

function queueGraveyardEffect(session, payload, title, targetPlayerId = "") {
  if (session.pendingEffectId) return;
  const activity = createInteractionEvent({ type: "location-effect", title, message: payload.ruleText || title,
    actorPlayerId: session.playerId, targetPlayerId, sourceType: "graveyard", sourceId: session.id,
    responseTypes: [], eligiblePlayerIds: [],
    payload: { ...payload, actionServiceSessionId: session.id, negativeEffect: true, isNegativeEffect: true, responsesAllowed: false, transactionsAllowed: false } });
  session.pendingEffectId = activity.id;
  session.results.push(`${title}: targets selected`);
  if (graveyardHostCanResolve() && payload.choice?.family !== "curse-ritual") {
    resolveInteractionActivity(activity.id, "resolved", { renderAfter: false });
  }
  saveModernActionSession(session);
}

function submitGraveyardRiteTargets(ids, curseIds = []) {
  const session = modernActionSessionAccess("graveyard");
  const rite = currentGraveyardRite(session);
  if (!rite || (rite.status !== "targets" && !(rite.status === 'awaiting-resolution' && rite.choice?.family === 'curse-ritual'))) return;
  const choice = rite.choice;
  if (choice.family === "curse-ritual") return submitGraveyardCurseRitual(session,rite,curseIds);
  if(connectedUndoRoom())return sendGraveyardCommand('resolve-rite',{riteId:rite.id,targetIds:[...new Set(ids)],
    ...(currentActionServiceInput('#graveyardDirtyTricks')?.checked?{dirtyTricks:true}:{})});
  const targets = [...new Set(ids)];
  let noLegalTarget = false;
  if (choice.family !== "curse-ritual") {
    const validIds = choice.family === "lingering-hex" ? graveyardExtendableStatuses().map((status) => status.id) : graveyardRiteTargetPokemon().map((pokemon) => pokemon.id);
    if (targets.some((id) => !validIds.includes(id))) return alert("A selected target is no longer eligible.");
    noLegalTarget = validIds.length < (choice.family === "restrict-rite" && choice.tier > 1 ? 2 : 1);
  }
  const max = choice.family === "item-burial" ? choice.tier : choice.family === "restrict-rite" && choice.tier > 1 ? 2 : choice.tier === 2 && choice.family !== "curse-ritual" ? 2 : 1;
  if (!noLegalTarget && choice.family !== "curse-ritual" && (!targets.length || targets.length > max)) return alert(`Choose between one and ${max} targets.`);
  if (!noLegalTarget && choice.family === "restrict-rite" && targets.length !== max) return alert(`Choose exactly ${max} Pokémon.`);
  if (choice.family === "curse-ritual" && (new Set(curseIds).size !== (choice.tier === 3 ? 2 : 1) || curseIds.some((id) => !rite.curseOptions.some((curse) => curse.id === id)))) return alert("Choose the required Curse results.");
  rite.status = "awaiting-resolution";
  queueGraveyardEffect(session, { kind: "rite", riteId: rite.id, choice, targetIds: targets, curseIds, noLegalTarget, ruleText: noLegalTarget ? "No legal target selection remains; resolve this Rite without an effect." : graveyardRiteText(choice) }, `${choice.name} · Tier ${choice.tier}`,
    choice.family === "lingering-hex" ? "" : findPokemonRecord(targets[0])?.trainerId || "");
}

function graveyardLuckyButton(rite,index){
  const player=activePlayer();
  if(!rite.luckyEligible||!currentProfileCanControlPlayer(player)||!SagaLuckyBreak.availableForPlayer(state,player.id))return '';
  return '<button type="button" class="ghost-button" data-rite-lucky="lucky-rite" data-option="'+index+'">Lucky Break</button>';
}
function renderLuckyRite(session,rite,player){
  const index=session.luckyRite.index,original=SagaLuckyBreak.ritePool(rite)?.[index];
  const candidate=connectedUndoRoom()?currentPrivateGameplayView()?.luckyRiteOffers?.find(v=>v.sessionId===session.id)?.candidate:session.luckyCandidate;
  if(!original||!candidate||!currentProfileCanControlPlayer(player))return '<p class="gc-rule-note">Waiting for the Graveyard owner to choose.</p>';
  const card=(q,choice,label)=>`<article class="action-training-offer">
    <p class="eyebrow">${q.tier?'Tier '+q.tier:'Curse Ritual'}</p><h3>${statusEmblemLabel(q.name, q.family || q.id)}</h3>
    <p>${escapeHtml(q.tier?graveyardRiteText(q):q.description||activeTokenCatalog().find(t=>t.id===q.id)?.description||'')}</p>
    <button class="buy-button" data-rite-lucky="keep-rite-${choice}" data-option="${index}">Keep ${label}</button></article>`;
  return '<h3>Lucky Break · Keep one option</h3><div class="action-training-offers">'+card(original,'original','Original')+card(candidate,'reroll','Reroll')+'</div>';
}
function chooseLuckyRite(command,optionIndex){
  const session=modernActionSessionAccess('graveyard'),rite=currentGraveyardRite(session);
  if(!rite)return;
  if(connectedUndoRoom())return sendGraveyardCommand(command,{riteId:rite.id,optionIndex});
  try{
    const message=SagaLuckyBreak.decideRite(state,session,rite,command,optionIndex,generate=>{
      if(generate)session.luckyCandidate=rite.status==='choice'?drawLocalRite(session):
        rollGraveyardCurseOptions(activeTokenCatalog().filter(t=>!rite.curseOptions.some(c=>c.id===t.id)),1)[0];
      return session.luckyCandidate;
    });
    if(session.luckyRite.stage==='spent')delete session.luckyCandidate;
    session.results.push(message);saveModernActionSession(session);
  }catch(error){alert(error.message);}
}
function renderGraveyardCurseChoices(rite) {
  return '<div class="graveyard-curse-cards" data-curse-required="'+(rite.choice.tier===3?2:1)+'">'+rite.curseOptions.map((curse,index) => {
    const definition = activeTokenCatalog().find(token=>token.id===curse.id);
    const description = definition?.description || curse.description || 'Effect description unavailable.';
    return '<article class="graveyard-curse-card" data-ritual-curse="'+escapeHtml(curse.id)+'"><h3>'+statusEmblemLabel(curse.name, curse.id)+'</h3><p>'+escapeHtml(description)+'</p><button class="buy-button" type="button" data-take-graveyard-curse="'+escapeHtml(curse.id)+'" aria-pressed="false">Take this curse</button>'+graveyardLuckyButton(rite,index)+'</article>';
  }).join('')+'<p class="graveyard-curse-selection" aria-live="polite">'+(rite.choice.tier===3?'Choose two curses.':'')+'</p></div>';
}
function renderGraveyardRitualRecovery(rite) {
  return '<section class="action-visit-feature"><h3>'+statusEmblemLabel('Curse Ritual','curse-ritual')+'</h3>'+renderGraveyardCurseChoices(rite)+'</section>';
}
async function takeGraveyardCurse(button) {
  const container = button.closest('.graveyard-curse-cards');
  if (!container || container.dataset.busy === 'true') return;
  const selected = button.getAttribute('aria-pressed') !== 'true';
  button.setAttribute('aria-pressed', String(selected));
  button.textContent = selected ? 'Selected · click to change' : 'Take this curse';
  const ids = [...container.querySelectorAll('[data-take-graveyard-curse][aria-pressed="true"]')].map(item=>item.dataset.takeGraveyardCurse);
  const required = Number(container.dataset.curseRequired);
  container.querySelector('.graveyard-curse-selection').textContent = ids.length+' / '+required+' selected';
  if (ids.length !== required) return;
  container.dataset.busy = 'true';
  const buttons = [...container.querySelectorAll('button')]; buttons.forEach(item=>item.disabled=true);
  try { await submitGraveyardRiteTargets([], ids); }
  finally { if(container.isConnected){container.dataset.busy='false';buttons.forEach(item=>item.disabled=false);} }
}
async function submitGraveyardCurseRitual(session,rite,curseIds) {
  if (!privatePrepControlIsEnforced()) return alert('Link your Trainer to an account before resolving a Curse Ritual. Rewards are saved by the server.');
  const required=rite.choice.tier===3?2:1;
  if (new Set(curseIds).size!==required) return alert(`Choose ${required} Curse${required>1?'s':''}.`);
  const choices=curseIds.map(curseId=>({curseId}));
  return requestServerTeamChange('resolve-graveyard-ritual',session.playerId,'','',{sessionId:session.id,riteId:rite.id,choices});
}

function graveyardDestroyableTokens(session) {
  return state.players.flatMap((player) => sortInventoryByValue(player.inventory || []).filter((token) => itemIsTokenLike(token)
    && !globalThis.SagaColdStorageProtection?.blocks(state,token,session.robberyRemaining > 0 ? 'tokenSteal' : 'tokenDestroy')
    && !isLegacyTicket(token) && !token.cannotBeDestroyed && !token.reserved && tokenDisplayValue(token) > 0)
    .map((token) => ({ player, token, value: tokenDisplayValue(token) })))
    .filter((entry) => entry.value <= session.destroyValue - session.spentValue);
}

function renderGraveyardTokens(session) {
  const tokens = graveyardDestroyableTokens(session);
  const confirm = `<button type="button" class="buy-button" data-draft-graveyard-token>${tokens.length ? 'Skip Token removal' : 'Continue'}</button>`;
  return `<section class="action-visit-feature">
    <div class="graveyard-rite-heading">
      <div><h3>${session.robberyRemaining ? 'Steal Tokens first' : 'Destroy Tokens'}</h3>
        <p role="status" data-token-budget>$${formatMoney(session.destroyValue - session.spentValue)} Destroy Value left</p>
      </div>
      ${tokens.length ? confirm : ''}
    </div>
    ${tokens.length ? `<select aria-label="Choose Tokens" id="draftGraveyardToken" multiple>
      ${tokens.map(({player,token,value}) => `<option data-player-id="${escapeHtml(player.id)}" data-cost="${value}" value="${escapeHtml(player.id+'::'+token.id)}">${escapeHtml(player.name+' · '+token.name)} · $${formatMoney(value)}</option>`).join('')}
    </select>` : '<p>No eligible Tokens fit your remaining Destroy Value.</p>'}
    <p role="status" data-graveyard-summary>${tokens.length?'Select Tokens across Trainers to review the total.':''}</p>
    ${confirm}
  </section>`;
}

function updateGraveyardTokens(select) {
  const session = modernActionSession('graveyard',activePlayer().id);
  if (!session) return;
  const choices = [...select.selectedOptions];
  const cost = choices.reduce((sum,o)=>sum+Number(o.dataset.cost),0);
  const left = session.destroyValue - session.spentValue - cost;
  const section = select.closest('section');
  const remaining = '$'+formatMoney(Math.abs(left))+(left<0?' over budget':' Destroy Value left');
  section.querySelector('[data-token-budget]').textContent = remaining;
  section.querySelector('[data-graveyard-summary]').textContent = choices.map(o=>o.textContent).join('  /  ')
    + (choices.length ? ' · ' : 'No Tokens selected · ') + remaining;
  for (const button of section.querySelectorAll('[data-draft-graveyard-token]')) {
    button.disabled = left < 0;
    button.textContent = choices.length ? 'Confirm Token removal' : 'Skip Token removal';
  }
}

let confirmingGraveyard = false;
async function confirmGraveyardTokens(button) {
  const session = modernActionSessionAccess('graveyard');
  if (!session || confirmingGraveyard || currentGraveyardRite(session) || session.pendingEffectId) return;
  const select = button.closest('section').querySelector('#draftGraveyardToken');
  const choices = [...(select?.selectedOptions || [])];
  const left = session.destroyValue - session.spentValue - choices.reduce((sum,o)=>sum+Number(o.dataset.cost),0);
  if (left < 0) return;
  const context = [currentBackendGameId(),siteShellState.authenticatedUserId,session.playerId,session.id];
  const current = () => context[0]===currentBackendGameId() && context[1]===siteShellState.authenticatedUserId
    && activePlayer().id===context[2] && modernActionSession('graveyard',context[2])?.id===context[3];
  confirmingGraveyard = true;
  try {
    const summary = choices.map((o,i)=>(i<session.robberyRemaining?'Steal ':'Destroy ')+o.textContent).join('\n');
    if (select && !await SagaDialog.confirm((summary || 'Remove no Tokens?')+'\nThis ends your visit. $'+formatMoney(left)+' unused Destroy Value expires.')) return;
    // Preserve the existing per-Token authorization, protection and undo boundaries.
    for (const option of choices) {
      if (!current()) return;
      const before = modernActionSession('graveyard',context[2]).spentValue;
      const online = connectedUndoRoom();
      const result = await submitGraveyardToken(option.value);
      if (!current() || (online && !result)) return;
      const after = modernActionSession('graveyard',context[2]);
      if (after.pendingEffectId || !(after.spentValue > before)) return;
    }
    if (current()) await finishCurrentActionOperation();
  } finally {
    confirmingGraveyard = false;
  }
}

function submitGraveyardToken(choice) {
  if(connectedUndoRoom()){const [ownerId,tokenId]=String(choice||'').split('::');return sendGraveyardCommand('remove-token',{ownerId,tokenId});}
  const session = modernActionSessionAccess("graveyard");
  if (!session?.sacrificeLocked || currentGraveyardRite(session)) return;
  const target = graveyardDestroyableTokens(session).find((entry) => `${entry.player.id}::${entry.token.id}` === choice);
  if (!target) return;
  queueGraveyardEffect(session, { kind: "token", tokenId: target.token.id, ownerId: target.player.id, listedValue: target.value,
    ruleText: `${session.robberyRemaining ? "Steal" : "Destroy"} ${target.player.name}'s ${target.token.name} for ${formatMoney(target.value)} Destroy Value.` }, "Graveyard Token removal", target.player.id);
}

function graveyardHostCanResolve(activity = null) {
  const playerId=activity?.actorPlayerId || currentActionOperation()?.playerId || activePlayer()?.id;
  return !privatePrepControlIsEnforced() || privatePrepAccessForPlayer(state.players.find(player=>player.id===playerId), 'Graveyard').allowed;
}

function applyGraveyardActivity(activity, mode, resolutionText = "") {
  const session = (state.actionServiceSessions || []).find((entry) => entry.id === activity.payload?.actionServiceSessionId);
  if (!session || activity.payload.graveyardApplied) return;
  const payload = activity.payload;
  const rite = session.rites?.find((entry) => entry.id === payload.riteId);
  const actor = state.players.find((player) => player.id === session.playerId);
  if (mode === "resolved" && payload.kind === "token") {
    const target = graveyardDestroyableTokens(session).find((entry) => entry.player.id === payload.ownerId && entry.token.id === payload.tokenId);
    if (target && !controlTokenEffects.playerHasStickyHold(state, target.player.id, controlTokenEffectOptions())
      && !controlTokenEffects.playerHasActiveSafeguard(state, target.player.id, session.robberyRemaining > 0 ? "tokenSteal" : "tokenDestroy", controlTokenEffectOptions())) {
      target.player.inventory = target.player.inventory.filter((token) => token.id !== target.token.id);
      const stolen = session.robberyRemaining > 0;
      if (stolen) { actor.inventory.unshift(target.token); session.robberyRemaining -= 1; }
      session.spentValue += target.value;
      session.destroyedTokens.push({ id: target.token.id, name: target.token.name, ownerId: target.player.id, value: target.value, stolen });
      session.results.push(`${stolen ? "Stole" : "Destroyed"} ${target.token.name} · ${formatMoney(target.value)}`);
    } else session.results.push("Token removal had no legal unprotected target at resolution.");
  }
  if (mode === "resolved" && rite && payload.noLegalTarget) session.results.push(`${rite.choice.name}: no legal target selection remained; no effect applied.`);
  if (mode === "resolved" && rite && !payload.noLegalTarget) {
    const choice = rite.choice;
    rite.appliedOwnerIds = [];
    if (choice.family === "curse-ritual") {
      // Curse-specific targets and uncommon resolver procedures are adjudicated
      // in the existing Referee result window in this rough draft.
      rite.refereeResult = resolutionText;
      session.results.push(`Curse Ritual: ${rite.curseOptions.filter((curse) => payload.curseIds.includes(curse.id)).map((curse) => curse.name).join(", ")} · ${resolutionText}`);
    } else if (choice.family === "lingering-hex") {
      payload.targetIds.forEach((id) => {
        const status = graveyardExtendableStatuses().find((entry) => entry.id === id);
        if (!status) return;
        if (status.targetPlayerId) rite.appliedOwnerIds.push(status.targetPlayerId);
        let position = { series: status.expiresAtSeries, gym: Number(status.expiresAtGym) };
        for (let n = 0; n < (choice.tier === 3 ? 2 : 1); n += 1) position = nextSeriesGym(position.series, position.gym) || position;
        status.expiresAtSeries = position.series;
        status.expiresAtGym = position.gym;
        session.results.push(`Extended ${status.name || status.type}`);
      });
    } else {
      const options = controlTokenEffectOptions();
      const interception = controlTokenEffects.interceptEffectWithSubstitute(state, { sourceEffectId: activity.id,
        effectType: choice.family === "restrict-rite" ? "restrict" : choice.family, selectedTargetType: "pokemon",
        applicationScope: "selectedRosterInstances", selectedRosterInstanceIds: payload.targetIds, affectedRosterInstanceIds: payload.targetIds }, options);
      const excluded = new Set(interception.excludedRosterInstanceIds || []);
      payload.targetIds.forEach((id) => {
        const pokemon = findPokemonRecord(id);
        if (!pokemon || !graveyardRiteTargetPokemon().some((entry) => entry.id === id) || excluded.has(id)) return;
        rite.appliedOwnerIds.push(pokemon.trainerId);
        const duration = choice.family === "ability-seal" ? choice.tier : choice.family === "restrict-rite" && choice.tier === 3 ? 2 : 1;
        let expires = { series: state.series, gym: Number(state.gym) };
        for (let n = 0; n < duration; n += 1) expires = nextSeriesGym(expires.series, expires.gym) || expires;
        const permanent = choice.family === "badge-hex" && choice.tier === 3;
        const status = { type: `graveyard-${choice.family}`, name: choice.name, sourceType: "graveyard", sourceEffectId: activity.id,
          actorPlayerId: actor.id, targetPlayerId: pokemon.trainerId, targetPokemonId: id, targetPokemonName: pokemon.name,
          selectedTargetType: "pokemon", applicationScope: "selectedRosterInstances", affectedRosterInstanceIds: [id],
          duration: permanent ? "permanent" : "gym", durationGyms: permanent ? null : duration,
          ...(permanent ? {} : { expiresAtSeries: expires.series, expiresAtGym: expires.gym, expiresAtPhase: "start" }),
          payload: { badgeRequirementIncrease: choice.family === "badge-hex" ? 1 : 0,
            maxMoves: choice.family === "move-seal" ? choice.tier === 3 ? 2 : 3 : 0,
            naturalAbilitiesOnly: choice.family === "ability-seal", cannotHoldItem: choice.family === "item-burial" } };
        if (choice.family === "restrict-rite") controlTokenEffects.createInstanceRestriction(state, { ...status, selectedRosterInstanceIds: [id] }, options);
        else controlTokenEffects.createStatus(state, status, options);
        session.results.push(`${pokemon.name}: ${choice.name} ${choice.tier}`);
      });
    }
  }
  if (rite) rite.status = mode;
  if (mode !== "resolved") session.results.push(`${activity.title}: ${mode}; no effect applied`);
  session.pendingEffectId = "";
  payload.graveyardApplied = true;
  // The interaction lifecycle saves after marking this response terminal.
  // Avoid persisting a half-resolved activity from inside its resolver.
  const log = (state.log || []).find((entry) => entry.actionServiceSessionId === session.id);
  if (log) log.summary = ["Spent 1 Action at Graveyard", ...session.results].join("\n");
}

function graveyardRiteTargetPokemon() {
  return sortPokemonLikePlayerSheet((state.pokemonRecords || []).filter((pokemon) => (pokemon.rosterType || "Active") === "Active" && !["Released", "Removed"].includes(pokemon.status)));
}

function graveyardExtendableStatuses() {
  return controlTokenEffects.activeStatuses(state, controlTokenEffectOptions(), (status) => status.expiresAtSeries && status.expiresAtGym
    && (status.isCurse || /restrict|seal|hex|burial|ban/i.test(status.type)));
}

function graveyardSealAbilities(pokemon) {
  const key = SagaPokemonIdentity.abilityDataKey;
  const species = teambuilderPokemonData(pokemon) || {};
  const natural = new Set([...(species.abilities || []), ...(species.hiddenAbilities || [])].map(key));
  const rules = teambuilderRuleContextForPokemon(pokemon);
  if (rules.naturalAbilitiesOnly) return [];
  const extras = new Map();
  const add = name => {
    if (!name || natural.has(key(name))) return;
    extras.set(key(name),teambuilderDataSource().abilities?.[key(name)]?.name || name);
  };
  // Only public, active development. Never inspect an opponent's chosen set.
  for (const effect of rules.effectBuffs || []) {
    const visibility=effect.visibility?.type || effect.visibility;
    if (effect.private || effect.isPrivate || effect.privateInformation || effect.payload?.privateInformation ||
      effect.hidden || effect.public===false || visibility && !['public','all','all_opponents','all-opponents'].includes(visibility)) continue;
    if (['class-school-of-fish','instant-fusion'].includes(effect.sourceType) &&
      (!effect.series || effect.series===state.series && Number(effect.gym)===Number(state.gym))) continue;
    if (effect.type==='abilityGrant') add(effect.abilityName);
    if (['fusion','inheritance'].includes(effect.type)) (effect.abilityNames || []).forEach(add);
  }
  const recorded=new Set((pokemon.effectBuffs || []).flatMap(b=>[b.abilityName,...(b.abilityNames || [])]).filter(Boolean).map(key));
  for (const label of rules.buffs || []) {
    const name=String(label).match(/^(?:Ability|Buff Ability|Learned Ability|Ability Injection|Silph Co\.? Ability|Dragon's Den Ability)\s*:\s*(.+)$/i)?.[1]?.trim();
    if (name && !recorded.has(key(name))) add(name);
  }
  return SagaBattleChoices.ordered([...extras.values()], 'ability');
}

function graveyardHexOption(status) {
  const name=id=>state.players.find(p=>p.id===id)?.name;
  const scope=controlTokenEffects.canonicalScopeRecord(status);
  const global=scope.applicationScope==='globalSpecies';
  const options=controlTokenEffectOptions();
  const affected=(state.pokemonRecords || []).filter(p=>!['Released','Removed'].includes(p.status) &&
    controlTokenEffects.statusAffectsPokemon(status,p,options));
  const trainer=status.targetPlayerId || status.playerId || affected[0]?.trainerId;
  const targets=affected.map(p=>[name(p.trainerId),p.name].filter(Boolean).join(' · '));
  const subject=global ? (status.targetPokemonName || affected[0]?.name || 'Species')+' · All Trainers'
    : targets.join(', ') || [name(trainer),status.targetPokemonName].filter(Boolean).join(' · ') || 'Table-wide';
  const source=status.sourceName || status.sourceLabel || status.payload?.sourceName || status.payload?.tokenName ||
    (status.sourceType || '').replace(/[-_]/g,' ');
  const origin=[name(status.actorPlayerId || status.sourcePlayerId),source?.replace(/\b\w/g,c=>c.toUpperCase())].filter(Boolean).join(' · ') || 'Source unrecorded';
  const effect=status.payload || {};
  const consequence=effect.preventsBattleTeamSubmission ? 'Cannot join the battle team' :
    effect.badgeRequirementIncrease ? '+'+effect.badgeRequirementIncrease+' Badge requirement' :
    effect.maxMoves ? 'Limited to '+effect.maxMoves+' moves' :
    effect.naturalAbilitiesOnly ? 'Natural abilities only' :
    effect.cannotHoldItem ? 'Cannot hold an item' : '';
  const title=statusDisplayLabel(status);
  const expiry='Expires '+status.expiresAtSeries+' Gym '+status.expiresAtGym+
    (phaseLabels[status.expiresAtPhase]?' · '+phaseLabels[status.expiresAtPhase]:'');
  const group=global || !name(trainer) || affected.some(p=>p.trainerId!==trainer) ? 'table' : trainer;
  return `<option value="${escapeHtml(status.id)}" data-player-id="${escapeHtml(group)}"
    data-hex="${escapeHtml(title)}" data-consequence="${escapeHtml(consequence)}" data-affected="${escapeHtml(subject)}" data-origin="${escapeHtml(origin)}"
    data-expiry="${escapeHtml(expiry)}">${escapeHtml(title+' · '+subject)}</option>`;
}

function graveyardRitePicker(player,rite) {
  const choice=rite.choice, seal=choice.family==='ability-seal', hex=choice.family==='lingering-hex';
  if (seal && !pokemonBuildDataReady()) {
    ensurePokemonBuildDataLoaded({renderOnLoad:false}).then(()=>{
      if (pokemonBuildDataReady() && currentGraveyardRite(modernActionSession('graveyard',player.id))?.id===rite.id &&
        document.querySelector('[data-loading-seal]')) render();
    });
  }
  const options=hex ? graveyardExtendableStatuses().map(graveyardHexOption) : graveyardRiteTargetPokemon().map(p=>{
    const grants=seal ? graveyardSealAbilities(p) : [];
    const trainer=state.players.find(t=>t.id===p.trainerId)?.name || '';
    return `<option value="${escapeHtml(p.id)}" data-player-id="${escapeHtml(p.trainerId)}"
      data-extra="${escapeHtml(grants.join(' · '))}">${escapeHtml(p.name+' · '+trainer)}</option>`;
  });
  const apply='<button type="button" class="buy-button" data-draft-graveyard-targets>Apply Rite</button>';
  return `<div class="graveyard-rite-heading">
    <div><h3>${statusEmblemLabel(choice.name,choice.family)}</h3><p>${graveyardRiteText(choice)}</p></div>${apply}
  </div>${graveyardDirtyTricksOption(player,choice)}
  ${seal ? `<p class="graveyard-seal-note" ${pokemonBuildDataReady()?'':'data-loading-seal'}>Pokémon with ability buffs appear first. Only added abilities are shown.</p>` : ''}
  <p role="status" data-rite-summary></p>
  <select aria-label="Rite targets" data-limit="${graveyardTargetLimit(choice)}" data-family="${choice.family}"
    data-exact="${choice.family==='restrict-rite'}" id="draftGraveyardTargets" multiple size="6">${options.join('')}</select>
  ${apply}`;
}

function refreshGraveyardTargets(select) {
  const section=select.closest('section');
  const dirty=section.querySelector('#graveyardDirtyTricks')?.checked;
  const limit=Number(select.dataset.limit)+(dirty?1:0);
  const exact=dirty || select.dataset.exact==='true';
  const selected=[...select.selectedOptions];
  const short=select.options.length<(exact?limit:1);
  const hint=short ? 'No eligible target set.' : (exact || limit===1 ? 'Choose '+limit : 'Choose up to '+limit);
  section.querySelector('[data-rite-summary]').textContent=hint+(selected.length?' · '+selected.map(o=>o.textContent).join(' / '):'');
  for (const submit of section.querySelectorAll('[data-draft-graveyard-targets]')) {
    submit.textContent=short && !dirty ? 'Resolve without a target' : 'Apply Rite';
    submit.disabled=dirty && short || !short && (!selected.length || selected.length>limit || exact && selected.length!==limit);
  }
}

function graveyardTargetLimit(choice) {
  return choice.family==='item-burial'?choice.tier:choice.family==='restrict-rite'&&choice.tier>1?2:choice.tier===2?2:1;
}

function graveyardDirtyTricksOption(player,choice){
  if(!connectedUndoRoom())return '';
  const owner=window.SagaClassAbilitySource?.forNative(state,player.id,'rival.dirty-tricks');
  if(!owner?.record)return '';
  const limit=graveyardTargetLimit(choice);
  const available=owner.record.infamy?.current||0;
  return `<label class="token-choice-card"><input type="checkbox" id="graveyardDirtyTricks" ${available<2?'disabled':''}> Dirty Tricks · Choose ${limit+1} targets for 2 Infamy (${available} available)</label>`;
}
function renderGraveyardHowTo(player, session, passId = '') {
  const license = session ? session.graveyardLicense : SagaVendingRules.upgradeActive(state, player.id, 'graveyard', passId ? 0 : undefined);
  const {threshold, offerCount} = SagaPerkRuntime.graveyardRiteTerms(state, player.id, license);
  const stage = !session?.sacrificeLocked ? 1 : session.pendingEffectId || currentGraveyardRite(session) ? 2 : 3;
  const steps = [
    ['Choose sacrifices','Select freely. Confirming permanently releases your choices. Battle Tier sets their value.'],
    ['Earn Rites',`Every $${formatMoney(threshold)} earns a Rite. Choose one of ${offerCount} effects. Higher totals improve severity odds.`],
    ['Remove Tokens','A separate benefit. Spend Destroy Value at listed prices. Confirm your choices to end the visit.']
  ];
  return '<div class="graveyard-howto" aria-label="How the Graveyard works">'+steps.map(([title,body],i)=>
    `<div ${i+1===stage?'aria-current="step"':''}><strong><span>${i+1}</span>${title}</strong><p>${body}</p></div>`).join('')+'</div>';
}

function graveyardPreviewSession(player, passId='') {
  return {rites:[],graveyardLicense:SagaVendingRules.upgradeActive(state,player.id,'graveyard',passId?0:undefined)};
}

function graveyardSacrificePicker(player,session,passId='') {
  const terms = session || graveyardPreviewSession(player,passId);
  const pool = currentGraveyardSacrificePool(player.id);
  if (!pool.length && !session) return '<p class="gc-rule-note">No eligible sacrifices on your Active Roster.</p>';
  const controls = session ? '<button type="button" class="ghost-button" data-draft-graveyard-sacrifice>Skip sacrifices</button>'
    : facilityStartControls('graveyard',player).replace('Start Visit','Confirm Sacrifice').replace('data-modern-start=', 'disabled data-modern-start=');
  return `<select aria-label="Choose sacrifices" id="draftGraveyardSacrifices" multiple>
    ${pool.map(p=>{
      const value=SagaVendingRules.graveyardValue(pokemonReleaseValue(p),terms.graveyardLicense);
      return `<option value="${escapeHtml(p.id)}" data-cost="${value}">${escapeHtml(p.name)} · $${formatMoney(value)}</option>`;
    }).join('')}
  </select>${controls}`;
}

async function confirmGraveyardPreview(button) {
  const controls=button.closest('.action-visit-controls');
  const options=[...controls.querySelector('#draftGraveyardSacrifices').selectedOptions];
  if (!options.length || actionServiceInProgress || confirmingGraveyard) return;
  const total=options.reduce((sum,o)=>sum+Number(o.dataset.cost),0);
  const cost=button.querySelector('[data-action-payment]').textContent;
  const playerId=activePlayer().id;
  confirmingGraveyard=true;
  try {
    if (!await SagaDialog.confirm(`${cost} and permanently release ${options.map(o=>findPokemonRecord(o.value).name).join(', ')} for $${formatMoney(total)} Destroy Value?`)) return;
    if (!button.isConnected || playerId!==activePlayer().id || button.matches(':disabled')) return;
    await startCurrentRuleLocation('graveyard',options.map(o=>o.value));
  } finally {
    confirmingGraveyard=false;
  }
}

function renderCurrentGraveyard(location, player, passId = '') {
  const session = modernActionSession("graveyard", player.id);
  if (!session) return renderGraveyardHowTo(player,null,passId)+graveyardSacrificePicker(player,null,passId);
  const rite = currentGraveyardRite(session);
  if(session.luckyRite?.stage==='comparing')return renderLuckyRite(session,rite,player);
  return `
    ${renderGraveyardHowTo(player, session)}
    ${!session.sacrificeLocked ? "" : session.pendingEffectId ? '<p class="graveyard-stage-tip">Complete the pending selection before continuing the ritual.</p>' : rite?.status === "choice" ? '<p class="graveyard-stage-tip"><strong>Choose a Rite:</strong> Compare the revealed negative effects, then choose one to resolve. Higher tiers offer stronger effects.</p>' : ""}
    ${!session.sacrificeLocked ? graveyardSacrificePicker(player,session) : ""}
    ${currentPrivateGameplayView()?.ritualUndoAvailable?.playerId === player.id ? `<button class="ghost-button" data-ritual-undo="${escapeHtml(player.id)}">Undo Latest Ritual</button>` : ''}
    ${session.pendingEffectId ? (rite?.choice?.family === 'curse-ritual' ? renderGraveyardRitualRecovery(rite) : '<p class="gc-rule-note" role="status">Reopen this older pending selection, then confirm its targets in Graveyard. No effect is applied by recovery.</p><button class="buy-button" data-graveyard-recover>Reopen Saved Selection</button>') : rite?.status === "choice" ? `<div class="action-training-offers">${rite.options.map((option, index) => `<article class="action-training-offer"><p class="eyebrow">Tier ${option.tier}</p><h3>${statusEmblemLabel(option.name,option.family)}</h3><p>${graveyardRiteText(option)}</p><button class="buy-button" data-draft-graveyard-rite="${index}" ${controlTokenEffects.ceasefireReason(state,option.family==='restrict-rite'?'restrict':'')?'disabled title="Ceasefire prevents new Restricts this Gym"':''}>Choose Rite</button>${graveyardLuckyButton(rite,index)}</article>`).join("")}</div>` : rite?.status === "targets" ? `<section class="action-visit-feature">${rite.curseOptions ? `<h3>${statusEmblemLabel(rite.choice.name || "Curse Ritual",rite.choice.family)}</h3><p>${graveyardRiteText(rite.choice)}</p>${renderGraveyardCurseChoices(rite)}` : graveyardRitePicker(player,rite)}</section>` : session.sacrificeLocked ? renderGraveyardTokens(session) : ""}`;
}

async function handleDraftActionClick(button) {
  const data = button.dataset;
  if(data.modernStart==='graveyard'){await confirmGraveyardPreview(button);return true;}
  if(data.riteLucky){void chooseLuckyRite(data.riteLucky,Number(data.option));return true;}
  if (data.takeGraveyardCurse) { void takeGraveyardCurse(button); return true; }
  if (Object.hasOwn(data,'ritualUndo')) {requestServerTeamChange('undo-graveyard-ritual',data.ritualUndo,'');return true;}
  if (Object.hasOwn(data, "rangerReserveBuy")) { purchaseRangerReserve(); return true; }
  if (Object.hasOwn(data, "draftGraveyardSacrifice")) { await lockGraveyardSacrifices([...(currentActionServiceInput("#draftGraveyardSacrifices")?.selectedOptions || [])].map((option) => option.value)); return true; }
  if (Object.hasOwn(data, 'graveyardRecover')) { void sendGraveyardCommand('recover-pending'); return true; }
  if (Object.hasOwn(data, "draftGraveyardRite")) { chooseGraveyardRite(Number(data.draftGraveyardRite)); return true; }
  if (Object.hasOwn(data, "draftGraveyardTargets")) { submitGraveyardRiteTargets([...(currentActionServiceInput("#draftGraveyardTargets")?.selectedOptions || [])].map((option) => option.value), [...button.closest(".action-visit-workspace").querySelectorAll("[data-draft-curse]:checked")].map((input) => input.value)); return true; }
  if (Object.hasOwn(data, "draftGraveyardToken")) { await confirmGraveyardTokens(button); return true; }
  return false;
}

function currentRangerReserveRegistration(playerId) {
  return window.SagaTeamRuleContext.reserveRegistration(state,playerId);
}

function purchaseRangerReserve() {
  if(window.SagaTeamRuleContext.gymPartyModifier(state,'late-registration')||window.SagaTeamRuleContext.gymPartyModifier(state,'long-match'))return;
  if(connectedUndoRoom())return sendRangerCommand('reserve');
  const session = modernActionSessionAccess("ranger-base");
  const player = activePlayer();
  const price = rangerFieldServicePrice(3000, player.id);
  if (!session || currentRangerReserveRegistration(player.id) || Number(player.balance || 0) < price) return;
  const money = applyPlayerMoneyChange(player, -price, { direction: "spend", sourceType: "ranger-base", sourceLabel: "Reserve Registration", actionVisitId: session.actionVisitId });
  session.reserveRegistration = { purchasedAt: new Date().toISOString() };
  session.purchases.push({ name: "Reserve Registration", paid: price, ledgerEntryId: money.ledgerEntry?.id || "" });
  session.results.push("Reserve registered: bring and reveal seven Pokémon; choose your battle six before the first Rival Battle.");
  saveModernActionSession(session);
}

function rangerReserveBattle(playerId) {
  return currentBattleSchedule().generatedBattles.find((battle) => !battle.battleRecordId && [battle.player1Id, battle.player2Id].includes(playerId));
}

function renderRangerReservePreparation(player, team) {
  if (!currentRangerReserveRegistration(player.id) || !team.locked || !battleTeamsRevealed()) return "";
  const formatStage=battlePhaseStateMeta().formatSelectionPhase;
  if(formatStage&&formatStage!=='completed')return '<p class="gc-rule-note">Finish the Party choices before preparing a Reserve lineup.</p>';
  const battle = rangerReserveBattle(player.id);
  if (!battle) return '<p class="gc-rule-note">Reserve service complete for this Gym.</p>';
  const reserve = team.rangerReserve;
  const prepared = reserve?.preparedBattles?.[battle.id];
  if (prepared) return `<p class="gc-rule-note">Lineup locked for Rival Battle ${battle.order}. Reserve: ${escapeHtml(findPokemonRecord(prepared.reserveId)?.name || "Unknown")}.</p>`;
  const swapsLeft = Math.max(0, SagaPerkRuntime.reserveSwapLimit(state,player.id) - (reserve?.swaps?.length || 0));
  const leads = currentPrivateGameplayView()?.openLeads;
  if (leads && !leads.revealed) return '<p class="gc-rule-note">Choose your Reserve after the Gym leads are revealed.</p>';
  const lead = leads?.trainers?.find(row => row.playerId === player.id)?.selected;
  const slots = (team.lockedSlots || []).filter(slot => slot.pokemonRecordId && slot.pokemonRecordId !== lead);
  const current = slots.find(slot => slot.pokemonRecordId === reserve?.reserveId);
  const name = slot => slot.selectedBattleSpecies || slot.pokemonName || "Pokémon";
  const choices = slots.filter(slot => !reserve || swapsLeft > 0 || slot === current);
  const instruction = !reserve ? "Pick one Pokémon to sit out. All registered Pokémon still count as brought this Gym."
    : swapsLeft ? "Keep your Reserve or pick a teammate to take its place." : "No swaps left. Confirm your current lineup.";
  const body = `<section data-reserve-lineup>
    <div class="battle-pick-intro"><p>${instruction}</p>${reserve ? `<b>${swapsLeft} swap${swapsLeft===1?"":"s"} left</b>` : ""}</div>
    <div class="battle-pick-grid">${choices.map(slot => battlePickCard(name(slot),
      slot === current ? "Current Reserve" : "Slot " + (team.lockedSlots.indexOf(slot) + 1),
      `data-ranger-reserve-select value="${escapeHtml(slot.pokemonRecordId)}" ${slot === current ? "data-current-reserve" : ""}`,
      slot === current, battle.status !== "Not Started")).join("")}</div>
    <footer class="battle-pick-footer"><output>${current ? escapeHtml(name(current))+" stays in Reserve." : "Choose your Reserve to lock the lineup."}</output>
      <button type="button" class="buy-button" data-ranger-prepare="${escapeHtml(player.id)}" ${!current || battle.status !== "Not Started" ? "disabled" : ""}>Lock lineup</button>
    </footer></section>`;
  return ClassScenes.scene("reserve","Reserve lineup",`${player.name} · Battle ${battle.order}`,body,"data-battle-picks",true);
}

function prepareRangerReserveBattle(playerId, reserveId) {
  const player = state.players.find((entry) => entry.id === playerId);
  if (!player || !requirePrivatePrepAccess(player, "Reserve lineup") || !currentRangerReserveRegistration(playerId) || !battleTeamsRevealed()) return;
  const team = currentPhaseTeams()[playerId];
  const battle = rangerReserveBattle(playerId);
  const ids = (team?.lockedSlots || []).map((slot) => slot.pokemonRecordId).filter(Boolean);
  const count=SagaLimitTesting.capacity(state,playerId,7);
  if (!team?.locked || !battle || battle.status !== "Not Started" || ids.length !== count || new Set(ids).size !== count || SagaLimitTesting.slotError(state,playerId,team.lockedSlots) || !ids.includes(reserveId)) return;
  if (privatePrepControlIsEnforced() || shortMatchActive()) return requestServerTeamChange("prepare-reserve",playerId,"","",{battleId:battle.id,reserveId});
  const reserve = team.rangerReserve || { currentIds: [], reserveId: "", swaps: [], preparedBattles: {} };
  if (reserve.preparedBattles[battle.id]) return;
  const isSwap = Boolean(reserve.reserveId && reserve.reserveId !== reserveId);
  const positions=count<7 && SagaLimitTesting.reservePositions(team,reserveId);
  if (isSwap && reserve.swaps.length >= SagaPerkRuntime.reserveSwapLimit(state,playerId)) return alert("No Reserve swaps remain this Gym.");
  if (isSwap) reserve.swaps.push({ battleId: battle.id, incomingId: reserve.reserveId, outgoingId: reserveId });
  reserve.reserveId = reserveId;
  reserve.currentIds = ids.filter((id) => id !== reserveId);
  reserve.preparedBattles[battle.id] = { pokemonIds: [...reserve.currentIds], reserveId, preparedAt: new Date().toISOString() };
  if(positions){
    reserve.slotPokemonIds=positions;
    reserve.currentIds=positions.filter(Boolean);
    Object.assign(reserve.preparedBattles[battle.id],{pokemonIds:[...reserve.currentIds],slotPokemonIds:[...positions]});
  }
  team.rangerReserve = reserve;
  addLogEntry({ action: "battle", category: "battle", type: "ranger-reserve-lineup", playerId, player: player.name,
    item: `${player.name} locked the battle six for Rival Battle ${battle.order}${isSwap ? " with a Reserve swap" : ""}.`, pokemonIds: [...reserve.currentIds], scheduledBattleId: battle.id });
  saveState();
  renderBattlePhase();
}

function rangerReserveLineup(playerId, battleId = state.pendingBattle?.scheduledBattleId) {
  return currentPhaseTeams()[playerId]?.rangerReserve?.preparedBattles?.[battleId]?.pokemonIds || null;
}

function rangerReserveBattleReady(battle) {
  if (!battle) return true;
  return [battle.player1Id, battle.player2Id].every((id) => !currentRangerReserveRegistration(id) || rangerReserveLineup(id, battle.id)?.length === SagaLimitTesting.capacity(state,id,6));
}

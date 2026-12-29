"use strict";
const infestationChoiceFlights = new Set();
function renderInfestationChoice(activity, selectedPlayerId) {
  const owner=state.players.find(row=>row.id===activity.actorPlayerId),target=state.players.find(row=>row.id===activity.targetPlayerId);
  const canAct=selectedPlayerId===owner?.id&&currentProfileCanControlPlayer(owner);
  const category=activity.payload.category;
  const items=(target?.inventory||[]).filter(item=>{
    if(!item.id||item.consumed||item.reserved||['consumed','reserved','expired'].includes(item.status)||Number(item.quantity??1)<1)return false;
    const type=String(item.type||item.category||'').toUpperCase();
    return category==='token'?type==='TOKEN'&&item.tokenRuntimeState?.status!=='expired':type==='ITEM'&&!globalThis.rivalSagaControlTokenEffects.isMasterBallResource(item);
  });
  const cards=items.map((item,index)=>`<label data-infestation-search-name="${escapeHtml(String(item.name||'Resource').toLowerCase())}"><input type="radio" name="infestation-resource" value="${escapeHtml(item.id)}"><span>${escapeHtml(item.name||'Resource')}${items.filter(row=>row.name===item.name).length>1?` · Copy ${items.slice(0,index+1).filter(row=>row.name===item.name).length}`:''}</span></label>`).join('');
  return `<section class="live-referee-game-screen live-referee-effect-screen" data-infestation-choice="${escapeHtml(activity.id)}">
    ${liveRefereeSituationMarkup('Infestation',canAct?`Choose one ${category==='token'?'Token':'Item'} from ${target?.name||'the affected Trainer'}.`:`Waiting for ${owner?.name||'the Infestation user'} to choose a resource.`)}
    ${canAct?liveRefereePickerScrollMarkup(`<label class="field-label">${escapeHtml(target?.name||'Trainer')}<input type="search" data-infestation-search placeholder="Search resources…" aria-label="Search eligible resources"></label><fieldset class="live-trade-resource-group"><legend>${category==='token'?'Tokens':'Items'}</legend><div>${cards||'<p>No eligible resources remain.</p>'}</div></fieldset>`,'Eligible theft resources'):''}
    ${canAct?liveRefereeNavActionsMarkup([`<button type="button" class="buy-button" data-infestation-confirm="${escapeHtml(activity.id)}" ${items.length?'disabled':''}>${items.length?'Confirm theft':'Continue'}</button>`]):''}
  </section>`;
}
document.addEventListener('input',event=>{
  if(!event.target.matches?.('[data-infestation-search]'))return;
  const query=event.target.value.trim().toLowerCase();
  event.target.closest('[data-infestation-choice]').querySelectorAll('[data-infestation-search-name]').forEach(row=>row.hidden=!row.dataset.infestationSearchName.includes(query));
});
document.addEventListener('change',event=>{
  if(event.target.name!=='infestation-resource')return;
  const button=event.target.closest('[data-infestation-choice]')?.querySelector('[data-infestation-confirm]');
  if(button)button.disabled=false;
});
document.addEventListener('click',async event=>{
  const button=event.target.closest?.('[data-infestation-confirm]');if(!button)return;
  const activity=state.interactionEvents.find(row=>row.id===button.dataset.infestationConfirm&&row.status==='open');if(!activity)return;
  if(!connectedUndoRoom()){
    const owner=state.players.find(row=>row.id===activity.actorPlayerId);
    if(!owner || !currentProfileCanControlPlayer(owner))return;
    try{
      const resourceId=button.closest('[data-infestation-choice]').querySelector('[name="infestation-resource"]:checked')?.value;
      SagaInfestation.settle(state,{statusId:activity.payload.sourceStatusId,resultId:activity.payload.resultId,playerId:owner.id,resourceId},new Date().toISOString());
      activity.status='resolved';
      activity.situation={...activity.situation,status:'resolved',mutationState:'completed',actingPlayerId:''};
      if(state.liveTable.currentPendingEventId===activity.id)state.liveTable.currentPendingEventId='';
      v2PersistAndRender();
    }catch(error){alert(error.message);}
    return;
  }
  const gameId=currentBackendGameId(),userId=siteShellState.authenticatedUserId,epoch=backendSync.saveIdentityEpoch;
  const current=()=>gameId===currentBackendGameId()&&userId===siteShellState.authenticatedUserId&&epoch===backendSync.saveIdentityEpoch;
  const key='rival-saga:infestation:'+JSON.stringify([gameId,userId,activity.id]);
  if(infestationChoiceFlights.has(key))return;infestationChoiceFlights.add(key);button.disabled=true;
  try {
    let body=JSON.parse(sessionStorage.getItem(key)||'null');
    if(!body){const authoritative=await prepareAuthoritativeTimingMutation({refresh:false});if(!current())return;
      body={playerId:activity.actorPlayerId,sourceStatusId:activity.payload.sourceStatusId,resultId:activity.payload.resultId,
        resourceId:button.closest('[data-infestation-choice]').querySelector('[name="infestation-resource"]:checked')?.value||'',
        requestId:crypto.randomUUID(),expectedVersion:authoritative.version,clientId:backendSync.clientId};sessionStorage.setItem(key,JSON.stringify(body));}
    const response=await backendFetch('/api/games/'+encodeURIComponent(gameId)+'/infestation-choice',{
      method:'POST',deferVersionForRefereeUpdate:true,body:JSON.stringify(body)});
    if(!response.ok&&response.status>=400&&response.status<500)sessionStorage.removeItem(key);
    const payload=await readAuthoritativeTimingResponse(response,{isCurrent:current});if(!current())return;
    if(payload.state)applyAuthoritativeTimingPayload(payload);
    else if(!await loadBackendState({renderAfter:true,background:true}))throw Error('The choice was saved. Refresh to continue.');
    sessionStorage.removeItem(key);
  }catch(error){if(current())alert(error.message);}
  finally{infestationChoiceFlights.delete(key);if(current())renderLiveRefereePanel();}
});

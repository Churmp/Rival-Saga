'use strict';
let carryoverBusy=false,pendingCarryoverRequest=null,sagaTiebreakPrompt=null;
function renderSeriesCarryover(player){
 let panel=document.getElementById('seriesCarryoverPanel');
 if(!panel){panel=document.createElement('section');panel.id='seriesCarryoverPanel';panel.className='series-carryover-panel';els.shopView?.prepend(panel);}
 const visible=connectedUndoRoom()&&Number(state.gym)===9&&currentPhase()==='shop';
 panel.hidden=!visible;if(!visible)return;
 panel.toggleAttribute('data-saga-finish',(state.seriesOrder||[]).length===9);
 const choices=state.seriesCarryoverChoices?.[state.series]||{},own=choices[player.id],access=privatePrepAccessForPlayer(player,'carryover').allowed;
 const isOwner=siteGameOwnerMember(activeSiteGame()||{})?.userId===siteShellState.authenticatedUserId;
 if ((state.seriesOrder || []).length === 9) {
  renderSagaFinish(panel,isOwner);
  return;
 }
 const settlement=state.seriesSettlements?.[state.series];
 const rules=window.SagaSeriesCarryover,records=rules.candidates(state,player.id),required=rules.required(records);
 const confirmed=rules.valid(records,own?.pokemonIds);
 const youngster=access&&SagaClassAbilitySource.sourcesForPlayer(state,player.id).find(source=>source.kind==='primary'&&source.className==='Youngster');
 const partner=records.find(p=>p.id===youngster?.record?.partnerPokemonId);
 const partnerNote=partner?'<p>'+escapeHtml(partner.nickname||partner.name)+(confirmed
   ? (own.pokemonIds.includes(partner.id)?' will stay on your Active Roster as your Partner.':' will enter Legacy History.')
   : ' is your Partner. Select it to keep it on your Active Roster, or leave it unchecked to send it to Legacy History.')+'</p>':'';

 const loans=access?state.pokemonRecords.filter(p=>p.trainerId===player.id&&p.status==='Active'&&p.rosterType==='Active'&&rosterLoanNotice(p.id)):[];
 const note=loans.length?'<div class="carryover-loans"><strong>Loans continue automatically</strong> · No slots or Tickets used'+
   loans.map(p=>'<p>'+escapeHtml(legacyPokemonLabel(p))+' · '+escapeHtml(rosterLoanNotice(p.id))+'</p>').join('')+'</div>':'';
 const options=(!access||confirmed?[]:records).map(p=>'<label><input type="checkbox" name="series-carryover" value="'+escapeHtml(p.id)+'"'+
   (own?.pokemonIds?.includes(p.id)?' checked':'')+'>'+legacyMemberMarkup(p)+(p.id===partner?.id?'<small>Partner</small>':'')+'</label>').join('');
 const picker='<div class="series-carryover-choices">'+options+'</div>'+
   '<button class="buy-button" data-confirm-carryover'+(carryoverBusy?' disabled':'')+'>Confirm carryover</button> '+
   '<output data-carryover-limit="'+required+'"></output>';
 const saved='<p><strong>Carryover confirmed</strong> · '+(own?.pokemonIds?.length||0)+' selected. Ask the host to undo this decision to change it.</p>';
 panel.innerHTML='<div><span class="eyebrow">'+escapeHtml(state.series)+' · Series carryover</span><h2>Choose who stays with you</h2>'+
   '<p>Keep up to '+required+' Pokémon on your next Active Roster. The rest join Legacy History for the next Battle Box draw.</p>'+partnerNote+note+
   (!access?'<p>Sign in to this Trainer to choose carryover.</p>':confirmed?saved:picker)+
 '</div><aside aria-label="Trainer carryover status"><h3>Trainer confirmations</h3>'+state.players.map(p=>'<p><strong>'+escapeHtml(p.name)+'</strong> · '+(rules.valid(rules.candidates(state,p.id),choices[p.id]?.pokemonIds)?'Confirmed':'Choosing')+'</p>').join('')+(settlement?'<p><strong>Series payout settled</strong></p>':isOwner?'<button class="ghost-button" data-settle-series'+(carryoverBusy?' disabled':'')+'>Settle Series Saga Points</button>':'<p>Waiting for the host to settle Series Saga Points.</p>')+'<p>Choices are saved. Pokémon stay on your roster until transition completes. After all required steps finish, the host can use Next Series to commit carryover.</p></aside>';
 updateCarryoverCount(panel);
}

function updateCarryoverCount(panel){
  const counter=panel.querySelector('[data-carryover-limit]');
  if(!counter)return;
  const inputs=[...panel.querySelectorAll('[name=series-carryover]')];
  const count=inputs.filter(el=>el.checked).length,limit=Number(counter.dataset.carryoverLimit);
  counter.textContent=count+' / '+limit+' selected';
  for(const el of inputs)el.disabled=carryoverBusy||(!el.checked&&count>=limit);
}
document.addEventListener('change',event=>{
  if(event.target.matches('[name=series-carryover]'))updateCarryoverCount(event.target.closest('.series-carryover-panel'));
});

function renderSagaFinish(panel,isOwner){
 const trainerName=id=>escapeHtml(state.players.find(player=>player.id===id)?.name||'Trainer');
 const result=state.sagaSettlement;
 if(result){
  panel.innerHTML='<div><h2>Final Saga standings</h2><ol>'+result.placements.map(row=>
   '<li>'+trainerName(row.playerId)+' · '+row.points+' Saga Points</li>').join('')+'</ol></div>';
  return;
 }
 const ready=state.phaseState?.[state.series+':G9']?.flowState==='endGym';
 const prompt=sagaTiebreakPrompt;
 const tiebreak=prompt?.gameId===currentBackendGameId()&&prompt.version===backendSync.version?prompt.match:null;
 const disabled=carryoverBusy?' disabled':'';
 let controls='<p>Waiting for the host to finalize Saga standings.</p>';
 if(!ready)controls='<p>Close final Shopping to finalize Saga standings.</p>';
 else if(isOwner){
  controls=tiebreak?'<form data-saga-tiebreak><p>Competitive tiebreak · '+tiebreak.completed+'/'+tiebreak.total+
   '</p><p>'+tiebreak.nextPair.map(trainerName).join(' vs. ')+'</p><label>Winner <select name="winnerId" required>'+
   tiebreak.nextPair.map(id=>'<option value="'+escapeHtml(id)+'">'+trainerName(id)+'</option>').join('')+
   '</select></label> <label>Surviving-Pokémon margin <input name="margin" type="number" min="1" max="8" required></label> '+
   '<button class="buy-button" type="submit"'+disabled+'>Record result</button></form>':
   '<button class="buy-button" data-saga-command="settle-saga"'+disabled+'>Finalize Saga standings</button>';
  if(state.sagaTiebreak?.rounds?.length)controls+=' <button class="ghost-button" data-saga-command="undo-saga-tiebreak"'+disabled+'>Undo latest tiebreak</button>';
 }
 panel.innerHTML='<div><h2>End of Saga</h2>'+controls+'</div>';
}
async function confirmSeriesCarryover(){
 if(carryoverBusy||!requirePrivatePrepAccess(activePlayer(),'carryover'))return;
 const pokemonIds=[...document.querySelectorAll('input[name="series-carryover"]:checked')].map(e=>e.value);
 const rules=window.SagaSeriesCarryover,required=rules.required(rules.candidates(state,activePlayer().id));
 if(pokemonIds.length>required){alert('Choose up to '+required+' Pokémon to carry over.');return;}
 const gameId=currentBackendGameId(),userId=siteShellState.authenticatedUserId,epoch=backendSync.saveIdentityEpoch,playerId=activePlayer().id;
 const current=()=>gameId===currentBackendGameId()&&userId===siteShellState.authenticatedUserId&&epoch===backendSync.saveIdentityEpoch;
 carryoverBusy=true;
 try{
  const fingerprint=JSON.stringify([gameId,userId,epoch,playerId,[...pokemonIds].sort()]);
  if(pendingCarryoverRequest?.fingerprint!==fingerprint){await ensureBackendStateSavedBeforeAuthoritativeMutation();if(!current())return;pendingCarryoverRequest={fingerprint,body:{command:'confirm-carryover',playerId,pokemonIds,requestId:crypto.randomUUID(),expectedVersion:backendSync.version,clientId:backendSync.clientId}};}
  const response=await backendFetch('/api/games/'+encodeURIComponent(gameId)+'/series-transition',{method:'POST',body:JSON.stringify(pendingCarryoverRequest.body)}),result=await response.json();if(!current())return;
  if(!response.ok){pendingCarryoverRequest=null;throw Error(result.error||'Unable to confirm carryover.');}
  pendingCarryoverRequest=null;await loadBackendState();
 }catch(error){if(current())alert(error.message||'Unable to confirm carryover.');}
 finally{carryoverBusy=false;if(current())render();}
}
document.addEventListener('click',event=>{if(event.target.closest('[data-confirm-carryover]'))void confirmSeriesCarryover();});

async function settleCurrentSeries(command="settle-series", nextSeries="", details={}){
 if(carryoverBusy)return false;
 const gameId=currentBackendGameId(),userId=siteShellState.authenticatedUserId,epoch=backendSync.saveIdentityEpoch;
 const current=()=>gameId===currentBackendGameId()&&userId===siteShellState.authenticatedUserId&&epoch===backendSync.saveIdentityEpoch;
 carryoverBusy=true;
 try{
  const fingerprint=JSON.stringify([gameId,userId,epoch,command,nextSeries,details]);
  if(pendingCarryoverRequest?.fingerprint!==fingerprint){await ensureBackendStateSavedBeforeAuthoritativeMutation();if(!current())return;pendingCarryoverRequest={fingerprint,body:{command,...(command==='finalize-series'?{nextSeries}:{}),...details,requestId:crypto.randomUUID(),expectedVersion:backendSync.version,clientId:backendSync.clientId}};}
  const response=await backendFetch('/api/games/'+encodeURIComponent(gameId)+'/series-transition',{method:'POST',body:JSON.stringify(pendingCarryoverRequest.body)}),result=await response.json();if(!current())return;
  if(!response.ok){
   pendingCarryoverRequest=null;
   if(result.sagaTiebreak){sagaTiebreakPrompt={gameId,version:result.currentVersion,match:result.sagaTiebreak};return false;}
   throw Error(result.error||'Unable to settle standings.');
  }
  sagaTiebreakPrompt=null;pendingCarryoverRequest=null;await loadBackendState();return current();
 }catch(error){if(current())alert(error.message);return false;}
 finally{carryoverBusy=false;if(current())render();}
}
document.addEventListener('click',event=>{if(event.target.closest('[data-settle-series]'))void settleCurrentSeries();});
document.addEventListener('click',event=>{
 const button=event.target.closest('[data-saga-command]');
 if(button)void settleCurrentSeries(button.dataset.sagaCommand);
});
document.addEventListener('submit',event=>{
 if(!event.target.matches('[data-saga-tiebreak]'))return;
 event.preventDefault();
 const fields=new FormData(event.target);
 void settleCurrentSeries('record-saga-tiebreak','',{winnerId:fields.get('winnerId'),margin:Number(fields.get('margin'))});
});

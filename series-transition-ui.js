'use strict';
let carryoverBusy=false,pendingCarryoverRequest=null;
function renderSeriesCarryover(player){
 let panel=document.getElementById('seriesCarryoverPanel');
 if(!panel){panel=document.createElement('section');panel.id='seriesCarryoverPanel';panel.className='series-carryover-panel';els.shopView?.prepend(panel);}
 const visible=connectedUndoRoom()&&Number(state.gym)===9&&currentPhase()==='shop';
 panel.hidden=!visible;if(!visible)return;
 const choices=state.seriesCarryoverChoices?.[state.series]||{},own=choices[player.id],access=privatePrepAccessForPlayer(player,'carryover').allowed;
 const isOwner=siteGameOwnerMember(activeSiteGame()||{})?.userId===siteShellState.authenticatedUserId;
 const settlement=state.seriesSettlements?.[state.series];
 const records=(state.pokemonRecords||[]).filter(p=>p.trainerId===player.id&&(p.rosterType||'Active')==='Active'&&!['Released','Removed'].includes(p.status)&&!p.rental);
 panel.innerHTML='<div><span class="eyebrow">'+escapeHtml(state.series)+' · Series carryover</span><h2>Choose who stays with you</h2><p>Preserve up to three Pokémon. Retrieved Legacy Pokémon also use a slot. Confirming zero is allowed.</p>'+
 (!access?'<p>Sign in to this Trainer to choose carryover.</p>':own?'<p><strong>Carryover confirmed</strong> · '+own.pokemonIds.length+' selected. Ask the host to undo this decision to change it.</p>':'<div class="series-carryover-choices">'+records.map(p=>'<label><input type="checkbox" name="series-carryover" value="'+escapeHtml(p.id)+'"'+(carryoverBusy?' disabled':'')+'><span>'+escapeHtml(p.name)+'</span></label>').join('')+'</div><button class="buy-button" data-confirm-carryover'+(carryoverBusy?' disabled':'')+'>Confirm carryover</button>')+
 '</div><aside aria-label="Trainer carryover status"><h3>Trainer confirmations</h3>'+state.players.map(p=>'<p><strong>'+escapeHtml(p.name)+'</strong> · '+(choices[p.id]?'Confirmed':'Choosing')+'</p>').join('')+(settlement?'<p><strong>Series payout settled</strong></p>':isOwner?'<button class="ghost-button" data-settle-series'+(carryoverBusy?' disabled':'')+'>Settle Series Saga Points</button>':'<p>Waiting for the host to settle Series Saga Points.</p>')+'<p>Choices are saved. Pokémon stay on your roster until transition completes. After all required steps finish, the host can use Next Series to commit carryover.</p></aside>';
}
async function confirmSeriesCarryover(){
 if(carryoverBusy||!requirePrivatePrepAccess(activePlayer(),'carryover'))return;
 const pokemonIds=[...document.querySelectorAll('input[name="series-carryover"]:checked')].map(e=>e.value);
 if(pokemonIds.length>3){alert('Choose up to three Pokémon.');return;}
 if(!pokemonIds.length&&!confirm('Preserve none of this Trainer’s current roster?'))return;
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

async function settleCurrentSeries(command="settle-series", nextSeries=""){
 if(carryoverBusy)return false;
 const gameId=currentBackendGameId(),userId=siteShellState.authenticatedUserId,epoch=backendSync.saveIdentityEpoch;
 const current=()=>gameId===currentBackendGameId()&&userId===siteShellState.authenticatedUserId&&epoch===backendSync.saveIdentityEpoch;
 carryoverBusy=true;
 try{
  const fingerprint=JSON.stringify([gameId,userId,epoch,command,nextSeries]);
  if(pendingCarryoverRequest?.fingerprint!==fingerprint){await ensureBackendStateSavedBeforeAuthoritativeMutation();if(!current())return;pendingCarryoverRequest={fingerprint,body:{command,...(command==='finalize-series'?{nextSeries}:{}),requestId:crypto.randomUUID(),expectedVersion:backendSync.version,clientId:backendSync.clientId}};}
  const response=await backendFetch('/api/games/'+encodeURIComponent(gameId)+'/series-transition',{method:'POST',body:JSON.stringify(pendingCarryoverRequest.body)}),result=await response.json();if(!current())return;
  if(!response.ok){pendingCarryoverRequest=null;throw Error(result.error||'Unable to settle Series.');}
  pendingCarryoverRequest=null;await loadBackendState();return current();
 }catch(error){if(current())alert(error.message);return false;}
 finally{carryoverBusy=false;if(current())render();}
}
document.addEventListener('click',event=>{if(event.target.closest('[data-settle-series]'))void settleCurrentSeries();});

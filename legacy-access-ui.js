'use strict';
let legacyAccessView='',legacyAccessDismissed='',legacyAccessBusy=false,pendingLegacyCommand=null;
function legacyAccessKey(){return [currentBackendGameId(),state.series,state.gym,activePlayer().id].join(':');}
function legacyAccessSession(){return modernActionSession('legacy-access',activePlayer().id);}
function legacyAccessVisible(){return legacyAccessView===legacyAccessKey()||(legacyAccessDismissed!==legacyAccessKey()&&Boolean(legacyAccessSession()));}
function legacyAccessRecords(pool){return sortPokemonLikePlayerSheet((state.pokemonRecords||[]).filter(p=>p.trainerId===activePlayer().id&&p.rosterType==='Legacy'&&!['Released','Removed'].includes(p.status)&&!p.rental&&(pool==='battle-box'?p.legacyPool==='battle-box':p.legacyPool!=='battle-box')));}
function legacyAccessTickets(){return (activePlayer().inventory||[]).filter(i=>SagaLegacyTicket.isTicket(i)&&i.id&&!i.reserved&&!i.consumed&&i.status!=='unavailable'&&rivalSagaTokenInventoryRuntime.itemAvailability(i,{series:state.series,gym:state.gym,phase:'action',seriesOrder:state.seriesOrder||[]}).ok);}
function renderLegacyAccess(){
 const player=activePlayer(),access=privatePrepAccessForPlayer(player,'Legacy Access');
 if(!access.allowed)return renderPrivatePrepLock(access,{surfaceLabel:'Legacy Access'})+'<button class="ghost-button" data-legacy-close>Back to Routes</button>';
 const box=legacyAccessRecords('battle-box'),inactive=legacyAccessRecords('inactive'),tickets=legacyAccessTickets().length,session=legacyAccessSession();
 const eligible=p=>!p.reserved&&!p.teamLocked&&!p.breederStatus?.status&&!p.dragonDenStatus?.status&&!p.silphCoStatus?.status;
 const available=box.filter(eligible),stored=inactive.filter(eligible),selection=session?.selection;
 const options=list=>list.map(p=>'<option value="'+escapeHtml(p.id)+'">'+escapeHtml(p.name)+'</option>').join('');
 const disabled=legacyAccessBusy?' disabled':'';
 return '<section class="action-visit-workspace legacy-access-panel" aria-labelledby="legacyAccessTitle">'+
 '<header><button class="ghost-button" data-legacy-close>Back to Routes</button><span class="eyebrow">Legacy Access · '+tickets+' Ticket'+(tickets===1?'':'s')+'</span><h1 id="legacyAccessTitle">Battle Box</h1><p>Your active Legacy pool. Retrieve a Pokémon into your current roster, or swap one in from inactive Legacy.</p></header>'+
 '<div class="legacy-box-pokemon">'+(box.length?box.map(p=>'<article class="legacy-box-member">'+(p.spriteUrl?'<img src="'+escapeHtml(p.spriteUrl)+'" alt="">':'<span class="legacy-pokemon-placeholder" aria-hidden="true">'+escapeHtml(p.name.slice(0,1))+'</span>')+'<strong>'+escapeHtml(p.name)+'</strong></article>').join(''):'<p>No Battle Box Pokémon are assigned in this save. Existing Legacy Pokémon have not been moved automatically.</p>')+'</div>'+
 '<p>'+box.length+' in Battle Box · '+inactive.length+' inactive Legacy Pokémon</p>'+
 (!box.length&&inactive.length&&connectedUndoRoom()&&!state.legacyBoxInitializations?.[JSON.stringify([state.series,player.id])]&&!inactive.some(p=>p.legacyPool)?'<p>Set up this save’s Battle Box with a one-time random selection from inactive Legacy. No Action or Tickets are spent.</p><button class="ghost-button" data-legacy-command="initialize"'+(legacyAccessBusy?' disabled':'')+'>Initialize Battle Box</button>':'')+
 (!connectedUndoRoom()?'<p>Link this game and sign in to your Trainer to use Legacy Access.</p>':!session?
 '<p>Entering costs 1 Action. Each service also costs Legacy Tickets.</p><button class="buy-button" data-legacy-command="start"'+(legacyAccessBusy||!available.length||!tickets||currentPhase()!=='action'?' disabled':'')+'>Enter — 1 Action</button>':selection?.kind==='random'?
 '<h2>Choose your retrieval</h2><p>Your Ticket is paid. Choose one of the saved offers for your current roster.</p><div class="legacy-service-buttons">'+selection.offerIds.map(id=>{const p=box.find(p=>p.id===id);return '<button class="buy-button" data-legacy-command="choose" data-legacy-pokemon="'+escapeHtml(id)+'"'+(legacyAccessBusy||!p?' disabled':'')+'>'+escapeHtml(p?.name||'Unavailable Pokémon')+'</button>';}).join('')+'</div>':
 '<div class="legacy-service-buttons"><button class="buy-button" data-legacy-command="random"'+(legacyAccessBusy||tickets<1||available.length<1?' disabled':'')+'>Random Retrieval · 1 Ticket</button><p>Reveal up to three eligible Battle Box Pokémon and choose one.</p></div>'+
 '<div class="legacy-service-row"><label>Battle Box Pokémon<select id="legacyDirectPokemon"'+disabled+'>'+options(available)+'</select></label><button class="buy-button" data-legacy-command="direct"'+(legacyAccessBusy||tickets<2||!available.length?' disabled':'')+'>Direct Retrieval · 2 Tickets</button></div>'+
 '<div class="legacy-service-row"><label>Inactive Pokémon entering<select id="legacyIncomingPokemon"'+disabled+'>'+options(stored)+'</select></label><label>Battle Box Pokémon leaving<select id="legacyOutgoingPokemon"'+disabled+'>'+options(available)+'</select></label><button class="buy-button" data-legacy-command="transfer"'+(legacyAccessBusy||tickets<1||!stored.length||!available.length?' disabled':'')+'>Legacy Transfer · 1 Ticket</button></div>')+
 '<footer><button class="ghost-button" data-legacy-close>Back to Routes</button>'+(session?'<p>Action committed. Closing keeps your visit and pending choice saved. Resume from Legacy Access; only host undo refunds the visit.</p>':'<p>Preview only — no Action or Tickets spent.</p>')+'</footer></section>';
}
async function sendLegacyAccessCommand(command,selection={}){
 if(legacyAccessBusy||!connectedUndoRoom()||!requirePrivatePrepAccess(activePlayer(),'Legacy Access'))return;
 const gameId=currentBackendGameId(),userId=siteShellState.authenticatedUserId,epoch=backendSync.saveIdentityEpoch,playerId=activePlayer().id;
 const current=()=>gameId===currentBackendGameId()&&userId===siteShellState.authenticatedUserId&&epoch===backendSync.saveIdentityEpoch;
 legacyAccessBusy=true;let commit=null;
 try{
  const fingerprint=JSON.stringify([gameId,userId,epoch,playerId,command,selection]);
  if(pendingLegacyCommand?.fingerprint!==fingerprint){
   await ensureBackendStateSavedBeforeAuthoritativeMutation();if(!current())return;
   if(command==='start')commit=await reserveAuthoritativeActionDestination({player:activePlayer(),location:{id:'legacy-access',name:'Legacy Access'},service:{id:'legacy-access-visit'}});
   if(!current())return;
   pendingLegacyCommand={fingerprint,body:{command,...selection,playerId,requestId:crypto.randomUUID(),expectedVersion:backendSync.version,clientId:backendSync.clientId}};
  }
  const response=await backendFetch('/api/games/'+encodeURIComponent(gameId)+'/legacy',{method:'POST',body:JSON.stringify(pendingLegacyCommand.body)});
  const result=await response.json();if(!current())return;
  if(!response.ok){pendingLegacyCommand=null;if(commit)await releaseAuthoritativeActionDestination(commit,result.error);throw Error(result.error||'Unable to resolve Legacy Access.');}
  pendingLegacyCommand=null;await loadBackendState();
 }catch(error){if(current())alert(error.message||'Unable to resolve Legacy Access. Retry to recover the same request.');}
 finally{legacyAccessBusy=false;if(current())render();}
}
document.addEventListener('click',event=>{
 if(event.target.closest('[data-legacy-open]')){legacyAccessDismissed='';legacyAccessView=legacyAccessKey();render();return;}
 if(event.target.closest('[data-legacy-close]')){legacyAccessDismissed=legacyAccessKey();legacyAccessView='';v2RouteWorkspaceState().screen='route-list';render();return;}
 const button=event.target.closest('[data-legacy-command]');if(!button||button.disabled)return;
 const command=button.dataset.legacyCommand,selection=command==='choose'?{pokemonId:button.dataset.legacyPokemon}:command==='direct'?{pokemonId:document.getElementById('legacyDirectPokemon')?.value}:command==='transfer'?{pokemonId:document.getElementById('legacyIncomingPokemon')?.value,outgoingId:document.getElementById('legacyOutgoingPokemon')?.value}:{};
 void sendLegacyAccessCommand(command,selection);
});

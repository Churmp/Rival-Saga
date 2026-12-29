'use strict';
let legacyAccessView='',legacyAccessDismissed='',legacyAccessBusy=false,pendingLegacyCommand=null;
// Use one order across the roster, box and history so swapping pools never renumbers a copy.
function legacyPokemonLabel(pokemon,training=false){
  const name=recoveryPokemonName(pokemon,[]);
  if(!training)return name;
  const labels=withCurrentBreederBuffs(pokemon);
  return [name,...labels.slice(0,2),...(labels.length>2?['+'+(labels.length-2)+' more']:[])].join(' · ');
}
function legacyMemberMarkup(pokemon){
  return '<span class="legacy-portrait" aria-hidden="true">'+renderPokemonSpriteContent(pokemon)+'</span>'+
    '<span><strong>'+escapeHtml(legacyPokemonLabel(pokemon))+'</strong>'+recoveryTrainingMarkup(pokemon)+'</span>';
}
function legacyAccessKey(){return [currentBackendGameId(),state.series,state.gym,activePlayer().id].join(':');}
function legacyVisitOutcome(selection) {
  if (!selection?.resolved) return "Legacy service complete";
  const pokemon=findPokemonRecord(selection.pokemonId);
  const name=pokemon?legacyPokemonLabel(pokemon):"Pokémon";
  const tickets = selection.tickets?.length || 0;
  const cost = selection.perkId==="bill" ? "Bill covered the transfer" : tickets+" Ticket"+(tickets===1?"":"s");
  const result = selection.kind==="transfer" ? name+" entered the Battle Box" : name+" joined the Active Roster";
  return result+" · "+cost;
}

function legacyAccessSession(){return modernActionSession('legacy-access',activePlayer().id);}
function dismissLegacyAccess(){
 legacyAccessDismissed=legacyAccessKey();legacyAccessView='';
 state.routeUiState.hoveredActionDestination='';
}
function legacyAccessVisible(){return legacyAccessView===legacyAccessKey()||(legacyAccessDismissed!==legacyAccessKey()&&Boolean(legacyAccessSession()));}
function legacyAccessRecords(pool){return sortPokemonLikePlayerSheet((state.pokemonRecords||[]).filter(p=>p.trainerId===activePlayer().id&&p.rosterType==='Legacy'&&!['Released','Removed'].includes(p.status)&&!p.rental&&(pool==='battle-box'?p.legacyPool==='battle-box':p.legacyPool!=='battle-box')));}
function legacyAccessTickets(){return (activePlayer().inventory||[]).filter(i=>SagaLegacyTicket.isTicket(i)&&i.id&&!i.reserved&&!i.consumed&&i.status!=='unavailable'&&rivalSagaTokenInventoryRuntime.itemAvailability(i,{state,playerId:activePlayer().id,series:state.series,gym:state.gym,phase:'action',seriesOrder:state.seriesOrder||[]}).ok);}
function renderLegacyLuckyComparison(original,reroll,attrs,busy=false){
  const card=(p,kind,label)=>{
    return '<button type="button" class="perk-choice-card legacy-lucky-card"'+attrs('lucky-keep-'+kind)+
      (busy||(!p&&kind==='reroll')?' disabled':'')+'><span>'+label+'</span>'+
      (p?'<div class="legacy-box-member">'+legacyMemberMarkup(p)+'</div>':'Unavailable')+'</button>';
  };
  return '<h2>Lucky Break · Keep one</h2><p>Keep one Pokémon in your offer, then choose your retrieval.</p>'+
    '<div class="perk-choice-grid perk-comparison">'+card(original,'original','Original')+card(reroll,'reroll','Reroll')+'</div>';
}
function renderLegacyRetrieval(session,available){
  const selection=session.selection,ids=selection.offerIds,use=selection.luckyBreak;
  const find=id=>available.find(p=>p.id===id);
  const attrs=(command,id)=>' data-legacy-command="'+command+'" data-legacy-pokemon="'+escapeHtml(id)+'"';
  if(use?.stage==='comparing'){
    const originalId=ids[use.index];
    const rerollId=currentPrivateGameplayView()?.luckyLegacyOffers?.find(o=>o.sessionId===session.id)?.rerollId;
    return renderLegacyLuckyComparison(find(originalId),find(rerollId),command=>attrs(command,originalId),legacyAccessBusy);
  }
  const lucky=selection.luckyEligible&&!use&&SagaLuckyBreak.availableForPlayer(state,session.playerId)&&
    available.some(p=>!ids.includes(p.id));
  return '<h2>Choose your retrieval</h2><p>Your Ticket is paid. Choose one Pokémon for your Active Roster.</p>'+
    (lucky?'<p>Lucky Break can reroll one choice. Keeping either result spends your use for this Gym.</p>':'')+
    '<div class="legacy-service-buttons">'+ids.map(id=>{
      const p=find(id),disabled=legacyAccessBusy||!p?' disabled':'';
      return '<div class="legacy-box-member"><button type="button" class="buy-button"'+attrs('choose',id)+disabled+'>'+
        (p?legacyMemberMarkup(p):'Unavailable Pokémon')+'</button>'+
        (lucky?'<button type="button" class="ghost-button mini-button"'+attrs('lucky-break',id)+disabled+
          ' aria-label="Use Lucky Break on '+escapeHtml(p?legacyPokemonLabel(p):'this choice')+'">Lucky Break</button>':'')+'</div>';
    }).join('')+'</div>';
}
function renderLegacyAccess(){
 const player=activePlayer(),access=privatePrepAccessForPlayer(player,'Legacy Access');
 if(!access.allowed)return renderPrivatePrepLock(access,{surfaceLabel:'Legacy Access'})+'<button class="ghost-button" data-legacy-close>Back to Actions</button>';
 const closure=SagaModifierActionRules.closureReason(state,'legacy-access');
 if(closure)return '<section class="action-visit-workspace legacy-access-panel"><header><h1 id="legacyAccessTitle">Legacy Access</h1><p role="status">'+escapeHtml(closure)+'</p><button class="ghost-button" data-legacy-close>Back to Actions</button></header></section>';
 const cost=SagaModifierActionRules.visitCost(state,player.id,'legacy-access').actionCost;
 const box=legacyAccessRecords('battle-box'),inactive=legacyAccessRecords('inactive'),tickets=legacyAccessTickets().length,session=legacyAccessSession();
 const eligible=p=>!p.reserved&&!p.teamLocked&&!p.breederStatus?.status&&!p.dragonDenStatus?.status&&!p.silphCoStatus?.status;
 const available=box.filter(eligible),stored=inactive.filter(eligible),selection=session?.selection;
 const bill=SagaPerkRuntime.billTransferAvailable(state,player.id);
 const options=list=>list.map(p=>'<option value="'+escapeHtml(p.id)+'">'+escapeHtml(legacyPokemonLabel(p,true))+'</option>').join('');
 const capacity=state.legacyBoxInitializations?.[JSON.stringify([state.series,player.id])]?.capacity;
 const ownsRoutes=currentProfileCanControlPlayer(player) && SagaFranchiseOwner.source(state,player.id)?.locationId==='routes';
 const disabled=legacyAccessBusy?' disabled':'';
 return '<section class="action-visit-workspace legacy-access-panel" aria-labelledby="legacyAccessTitle">'+
 (!session ? renderLastVisit('legacy-access',player) : '')+
 '<header><button class="ghost-button" data-legacy-close>Back to Actions</button><span class="eyebrow">Legacy Access · '+tickets+' Ticket'+(tickets===1?'':'s')+'</span><h1 id="legacyAccessTitle">Battle Box</h1><p>Retrieve a Pokémon or swap one with Legacy History.</p>'+(ownsRoutes?'<p class="legacy-scope-note">Your Routes Franchise earns $500 when a rival spends an Action exploring a numbered Route. Legacy Access pays $0.</p>':'')+'</header>'+
 '<p>'+box.length+(capacity?' / '+capacity:'')+' in Battle Box · '+inactive.length+' in Legacy History</p>'+
 '<div class="legacy-box-pokemon">'+(box.length?box.map(p=>'<article class="legacy-box-member">'+legacyMemberMarkup(p)+'</article>').join(''):'<p>No Battle Box Pokémon are assigned in this save. Existing Legacy Pokémon have not been moved automatically.</p>')+'</div>'+
 (!box.length&&inactive.length&&connectedUndoRoom()&&!state.legacyBoxInitializations?.[JSON.stringify([state.series,player.id])]&&!inactive.some(p=>p.legacyPool)?'<p>Set up this save’s Battle Box with a one-time random selection from inactive Legacy. No Action or Tickets are spent.</p><button class="ghost-button" data-legacy-command="initialize"'+(legacyAccessBusy?' disabled':'')+'>Initialize Battle Box</button>':'')+
 (!connectedUndoRoom()?'<p>Link this game and sign in to your Trainer to use Legacy Access.</p>':!session?
 '<p>'+ (bill?'Bill covers one Legacy Transfer this Gym.':'Each service costs Legacy Tickets.')+'</p><button class="buy-button" data-legacy-command="start"'+(legacyAccessBusy||!available.length||(!tickets && !(bill && stored.length))||currentPhase()!=='action'||actionRemainingForPlayer(player.id)<Math.max(1,cost)?' disabled':'')+'>Enter · '+(cost?cost+' Action'+(cost===1?'':'s'):'Free visit')+'</button>':selection?.kind==='random'?
 renderLegacyRetrieval(session,available):
 '<div class="legacy-service-buttons"><button class="buy-button" data-legacy-command="random"'+(legacyAccessBusy||tickets<1||available.length<1?' disabled':'')+'>Random Retrieval · 1 Ticket</button><p>Reveal up to '+SagaPerkRuntime.legacyOfferLimit(state,player.id)+' eligible Battle Box Pokémon and choose one.</p></div>'+
 '<div class="legacy-service-row"><label>Battle Box Pokémon<select id="legacyDirectPokemon"'+disabled+'>'+options(available)+'</select></label><button class="buy-button" data-legacy-command="direct"'+(legacyAccessBusy||tickets<2||!available.length?' disabled':'')+'>Direct Retrieval · 2 Tickets</button></div>'+
 '<div class="legacy-service-row"><label>Inactive Pokémon entering<select id="legacyIncomingPokemon"'+disabled+'>'+options(stored)+'</select></label><label>Battle Box Pokémon leaving<select id="legacyOutgoingPokemon"'+disabled+'>'+options(available)+'</select></label><button class="buy-button" data-legacy-command="transfer"'+(legacyAccessBusy||tickets<1||!stored.length||!available.length?' disabled':'')+'>Legacy Transfer · 1 Ticket</button>'+(bill?'<button class="buy-button" data-legacy-command="transfer" data-use-bill'+(legacyAccessBusy||!stored.length||!available.length?' disabled':'')+'>Use Bill · 0 Tickets</button>':'')+'</div>')+
 (session?'<footer><button class="ghost-button" data-legacy-close>Back to Actions</button><p>Your visit and pending choice stay saved. Only host undo refunds the Action.</p></footer>':'<p>Previewing costs no Actions or Tickets.</p>')+'</section>';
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
 if(event.target.closest('[data-legacy-focus]')){
   document.querySelector('[data-legacy-close]')?.focus();
   return;
 }
 if(event.target.closest('[data-legacy-return]:enabled')){
   dismissLegacyAccess();
   v2SetSelectedActionDestination('routes');
   saveClientUiState();render();
   document.querySelector('[data-legacy-cycle]')?.focus({preventScroll:true});
   return;
 }
 if(event.target.closest('[data-legacy-open]:enabled')){
   state.routeUiState.hoveredActionDestination='';
   legacyAccessDismissed='';legacyAccessView=legacyAccessKey();render();
   document.querySelector('[data-legacy-cycle]')?.focus({preventScroll:true});
   return;
 }
 if(event.target.closest('[data-legacy-close]')){
   dismissLegacyAccess();render();
   document.querySelector('[data-legacy-open]')?.focus({preventScroll:true});
   return;
 }
 const button=event.target.closest('[data-legacy-command]');if(!button||button.disabled)return;
 const command=button.dataset.legacyCommand,selection=command==='choose'||command.startsWith('lucky-')?{pokemonId:button.dataset.legacyPokemon}:command==='direct'?{pokemonId:document.getElementById('legacyDirectPokemon')?.value}:command==='transfer'?{pokemonId:document.getElementById('legacyIncomingPokemon')?.value,outgoingId:document.getElementById('legacyOutgoingPokemon')?.value}:{};
 if(button.hasAttribute('data-use-bill'))selection.useBill=true;
 void sendLegacyAccessCommand(command,selection);
});

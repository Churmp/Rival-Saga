(function(root){
 'use strict';
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 function render(card,entry,onCommit){
  let busy=false,expanded='';
  const m=entry.migration||{};
  card.dataset.migrationStatus=m.status||'ready';
  function draw(){
   const player=state.players.find(p=>p.id===activePlayer().id),series=state.v2?.routeEncounterBySeriesId?.[state.series];
   const route=series?.routes.find(r=>r.routeNumber===m.routeNumber);
   const op=(state.v2?.routeEffectOperationsBySeriesId?.[state.series]||[]).find(o=>o.operationId===m.operationId);
   const result=route?.encounterResults.find(r=>r.resultId===op?.resultId);
   const settled=result&&['acquired','lost'].includes(result.status);
   card.innerHTML=(entry.steelSpark?'<h3>Steel Spark</h3><p>Free encounter · No Action spent</p>':'<h3>Migration</h3><p>Fresh Routes · One free encounter</p>')+
    (!m.status||['ready','undone'].includes(m.status)?'<p>Regenerate all Routes, then choose where to encounter.</p><div class="vr-claim-actions"><button data-migration-command="begin-migration">Regenerate Routes</button></div>':
    m.status==='choose-route'?'<p>Choose your Route.</p><div class="token-choice-grid">'+m.routes.map(r=>'<button class="token-choice-card" data-migration-route="'+r.routeNumber+'">Route '+r.routeNumber+'</button>').join('')+'</div>':
    result?renderV2RouteResultPanel(op,result,player):'<p>Route '+esc(m.routeNumber)+' · Prepare your encounter</p>'+renderV2RouteEffectList(getRouteEffectCapabilitiesForPlayer(series,m.routeNumber,player.id).filter(c=>['encounter-ball','master-ball'].includes(c.action||c.id)||c.id?.includes('ball')),expanded)+'<div class="vr-claim-actions"><button data-migration-draw>Draw encounter</button></div>')+
    '<div class="vr-claim-actions">'+(settled&&!entry.completed?'<button data-migration-command="finish-migration">Finish Migration</button>':'')+(entry.canUndo&&m.status&&!['ready','undone'].includes(m.status)?'<button class="secondary-button" data-migration-command="undo-migration">Correct Migration</button>':'')+'</div><p role="status" data-migration-message></p>';
   card.querySelectorAll('[data-v2-route-continue]').forEach(button=>button.remove());
   for(const img of card.querySelectorAll('.v2-route-reveal-sprite img')){
    const fallback=()=>{const label=document.createElement('span');label.textContent=(result?.revisions?.find(v=>v.revisionNumber===result.currentRevision)?.displayName||'Pokémon').slice(0,1);img.replaceWith(label);};
    img.onerror=fallback;if(img.complete&&!img.naturalWidth)fallback();
   }
   if(busy)card.querySelectorAll('button').forEach(b=>b.disabled=true);
  }
  draw();
  card.onclick=async e=>{
   const b=e.target.closest('button');if(!b||busy)return;
   // Second Chance is a Transaction. Let the shared handler submit it and refresh both views.
   if(b.matches('[data-chance-answer],[data-chance-pick]'))return;
   if(entry.steelSpark)e.stopPropagation();
   const toggle=b.dataset.v2RouteEffectToggle;if(toggle){expanded=expanded===toggle?'':toggle;draw();return;}
   const effect=b.dataset.v2RouteEffectApply,field=b.closest('[data-v2-route-effect-card]');
   const choice=field?.querySelector('[data-v2-route-effect-field="ballChoice"]')?.value;
   const resident=field?.querySelector('[data-v2-route-effect-field="masterResident"]')?.value;
   busy=true;b.disabled=true;
   try{
    if(b.dataset.migrationCommand)await onCommit({command:b.dataset.migrationCommand,rollId:entry.rollId,requestId:crypto.randomUUID()});
    else if(b.dataset.migrationRoute){await ensurePokemonBuildDataLoaded({renderOnLoad:false});await onCommit({command:'choose-migration-route',rollId:entry.rollId,routeNumber:Number(b.dataset.migrationRoute),requestId:crypto.randomUUID()});}
    else if(b.hasAttribute('data-migration-draw'))await sendRouteActionCommand('draw',m.opportunityId);
    else if(b.dataset.v2RouteAcquire)await sendRouteActionCommand('acquire',b.dataset.v2RouteAcquire,b.dataset.legacyCopy||'','', '',undefined,false,b.hasAttribute('data-flock-bonus'));
    else if(b.dataset.v2RouteRerollToken)await sendRouteRollCommand('token-reroll',b.dataset.v2RouteRerollToken,b.dataset.v2TokenId);
    else if(b.dataset.v2RouteReroll)await sendRouteRollCommand('duplicate-reroll',b.dataset.v2RouteReroll);
    else if(b.dataset.luckyRoll||b.dataset.luckyKeep)await resolveRouteLuckyBreak(b);
    else if(b.dataset.dejaVuChoice)await sendRouteRollCommand('deja-vu-choose',b.dataset.routeAction,'',b.dataset.dejaVuChoice);
    else if(effect==='encounter-ball')await sendRouteActionCommand('encounter-ball',m.opportunityId,b.dataset.v2TokenId,b.dataset.v2BallKind,choice||'');
    else if(effect==='master-ball')await sendRouteActionCommand('master-ball',m.opportunityId,b.dataset.v2TokenId,resident||'');
    else if(b.dataset.encounterExpert)await sendRouteRollCommand('encounter-expert',b.dataset.encounterExpert,'','',b.dataset.expertKey);
    else if(b.dataset.typeCollector)await sendRouteRollCommand('type-collector',b.dataset.typeCollector,'','',b.dataset.expertKey);
    else if(b.dataset.v2FishermanReroll)await sendRouteRollCommand('fisherman-reroll',b.dataset.v2FishermanReroll);
    else if(b.dataset.premiumCommand)await sendRouteActionCommand(b.dataset.premiumCommand,b.dataset.premiumResult,b.dataset.premiumSpecies||'');
    else if(b.dataset.bugRouteCommand)await sendRouteActionCommand(b.dataset.bugRouteCommand,b.dataset.bugResult);
    else if(b.dataset.v2CatchRelease){const p=findPokemonRecord(b.dataset.v2CatchRelease);if(p&&await SagaDialog.confirm('Release '+p.name+' for Catch & Release cash?'))await sendRosterCommand('catch-release',p.trainerId,{pokemonId:p.id});}
    if(!b.dataset.migrationCommand&&!b.dataset.migrationRoute)await onCommit(null);
   }catch(error){card.querySelector('[data-migration-message]').textContent=error.message;}
   finally{busy=false;b.disabled=false;if(!entry.steelSpark&&card.isConnected&&!b.dataset.migrationCommand&&!b.dataset.migrationRoute){const message=card.querySelector('[data-migration-message]')?.textContent;draw();if(message)card.querySelector('[data-migration-message]').textContent=message;}}
  };
 }
 function renderSteelSpark(player){
   const button=document.getElementById('steelSparkOpen');
   if(!button)return;
   const offer=currentPrivateGameplayView()?.steelSpark?.find(row=>row.playerId===player.id);
   button.hidden=!offer;
   let dialog=document.getElementById('steelSparkDialog');
   if(dialog&&(!offer||dialog.dataset.player!==player.id)){
     dialog.close();dialog.remove();dialog=null;
   }
   if(!offer)return;
   const show=()=>{
     if(!dialog){
       dialog=document.createElement('dialog');
       dialog.id='steelSparkDialog';
       dialog.dataset.player=player.id;
       dialog.className='steel-spark-dialog';
       dialog.style.width='min(800px, 94vw)';
       dialog.setAttribute('aria-label','Steel Spark');
       dialog.innerHTML='<form method="dialog"><button class="ghost-button">Close</button></form><section></section>';
       document.body.append(dialog);
     }
     render(dialog.querySelector('section'),{migration:offer,steelSpark:true,completed:true},async command=>{
       if(command&&activePlayer().id===player.id)await sendRouteActionCommand('steel-spark',{routeNumber:command.routeNumber});
     });
     if(!dialog.open)dialog.showModal();
   };
   button.onclick=show;
   if(dialog?.open)show();
 }
 root.VictoryRoadMigrationUI={render,renderSteelSpark};
})(globalThis);

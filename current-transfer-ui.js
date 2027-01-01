/* Uses the existing owner-only teambuilder panel and authoritative team command. */
(function(){
 'use strict';
 let draft={key:'',left:'',right:'',donor:'',buff:''},busy=false;
 const option=id=>currentPrivateGameplayView()?.currentTransferOptions?.find(r=>r.playerId===id);
 const roster=ids=>sortPokemonLikePlayerSheet(state.pokemonRecords.filter(p=>ids.includes(p.id)));
 const buttons=(rows,attr,selected)=>'<div class="current-transfer-choices">'+rows.map(r=>'<button class="ghost-button" '+attr+'="'+escapeHtml(r.id)+'" aria-pressed="'+(selected===r.id)+'">'+ClassScenes.sprite(r)+escapeHtml(r.label||r.nickname||r.name)+'</button>').join('')+'</div>';
 function moveSealRepair(player){
  if(!currentProfileCanControlPlayer(player))return null;
  const windows=state.phaseState?.[state.series+':G'+state.gym]?.battlePhase?.revisionWindows||[];
  const window=windows.find(w=>w.status==='open'&&w.affectedPlayerId===player.id&&w.requiredChange?.currentTransferId&&w.id.startsWith('graveyard-move-seal-repair:'));
  if(!window)return null;
  const build=activeTeamBuildDraftForPlayer(player.id),index=build?.slots.findIndex(slot=>slot.pokemonRecordId===window.affectedPokemonRecordId);
  if(index==null||index<0)return null;
  return {window,index,slot:build.slots[index]};
 }
 function render(player){
  const repair=moveSealRepair(player);
  if(repair){
   const choices=(repair.slot.moves||[]).map((move,i)=>move?'<button type="button" class="ghost-button" data-transfer-remove-move="'+i+'">Remove '+escapeHtml(move)+'</button>':'').join('');
   return '<section class="action-visit-feature"><h3>Move Seal</h3><p>'+escapeHtml(repair.window.requiredChanges[0])+'</p><div class="current-transfer-choices">'+choices+'</div></section>';
  }
  const o=option(player.id);if(!o||!o.rosterIds?.length&&!o.effects.length)return '';
  const key=player.id+':'+state.series+':'+state.gym;
  if(draft.key!==key)draft={key,left:'',right:'',donor:'',buff:''};
  const ids=o.rosterIds||[...new Set(o.effects.flatMap(e=>[e.pokemonId,...e.targetIds]))];
  const partners=id=>ids.filter(otherId=>otherId!==id);
  if(!ids.includes(draft.left))draft.left='';
  if(ids.length===1)draft.left=ids[0];
  if(!partners(draft.left).includes(draft.right))draft.right='';
  const pair=[draft.left,draft.right];
  const other=id=>id===draft.left?draft.right:draft.left;
  const eligible=id=>o.effects.filter(e=>e.pokemonId===id&&e.targetIds.includes(other(id)));
  const selected=pair.includes(draft.donor)&&eligible(draft.donor).find(e=>e.buffId===draft.buff);
  const displayName=p=>p.nickname||p.temporarySpeciesOverlay?.speciesName||p.currentSpecies||p.name;
  const effectLabel=(e,rows)=>{
   const copies=rows.filter(row=>row.label===e.label);
   return e.label+(copies.length>1?' #'+(copies.indexOf(e)+1):'');
  };
  const bound=id=>(o.boundEffects||[]).filter(row=>row.pokemonId===id).map(row=>'<div class="transfer-bound"><strong>'+escapeHtml(row.label)+'</strong><small>'+escapeHtml(row.reason)+'</small></div>').join('');
  const card=id=>{
   const p=state.pokemonRecords.find(p=>p.id===id);
   if(!p)return '';
   const species=p.temporarySpeciesOverlay?.speciesName||p.currentSpecies||p.name;
   const types=teambuilderPokemonData(species)?.types||[];
   const rows=eligible(id);
   const chips=rows.map(e=>{
    const negative=['curse','rite','level-penalty'].includes(e.kind);
    const detail=e.type==='curse-devolve'?[e.sourceTrainer,e.originGym&&('Gym '+e.originGym),e.expiryGym&&('expires '+(e.expirySeries||'')+' Gym '+e.expiryGym)].filter(Boolean).join(' · '):'';
    return '<button type="button" class="ghost-button transfer-effect '+(negative?'negative':'positive')+'" data-transfer-buff="'+escapeHtml(e.buffId)+'" data-holder="'+escapeHtml(id)+'" aria-pressed="'+(draft.donor===id&&draft.buff===e.buffId)+'">'+escapeHtml(effectLabel(e,rows))+(detail?'<small>'+escapeHtml(detail)+'</small>':'')+'</button>';
   }).join('');
   return '<article class="transfer-pokemon"><div class="transfer-portrait">'+renderPokemonSpriteContent(species===p.name?p:{name:species},{loading:'eager'})+'</div><h4>'+escapeHtml(displayName(p))+'</h4><small>'+escapeHtml(types.join(' / '))+'</small><div class="transfer-effects">'+(chips||'<small>No eligible effects to send.</small>')+bound(id)+'</div></article>';
  };
  const target=state.pokemonRecords.find(p=>p.id===other(draft.donor));
  const donor=state.pokemonRecords.find(p=>p.id===draft.donor);
  const picker=!draft.left?buttons(roster(ids),'data-transfer-donor',''):!draft.right?buttons(roster(partners(draft.left)),'data-transfer-target',''):'';
  return ClassScenes.scene('current','Current Transfer',ids.length+' eligible','<section data-current-transfer-panel><p>'+
   (ids.length===1?'A second eligible Electric- or Steel-type Pokémon is required to transfer an effect.':draft.right?(o.locked?'Choose a nerf to send to the other Pokémon.':'Choose an effect to send to the other Pokémon.'):draft.left?'Choose a partner for '+escapeHtml(state.pokemonRecords.find(p=>p.id===draft.left)?.name)+'.':'Choose two Pokémon to redistribute their effects.')+'</p>'+
   (draft.left&&ids.length>1?'<button type="button" class="ghost-button mini-button" data-transfer-reset>Change pair</button>':'')+
   bound('')+picker+(draft.right?'<div class="transfer-pair">'+pair.map(card).join('')+'</div>':draft.left&&ids.length===1?card(draft.left):'')+
   (selected&&target?'<p>'+escapeHtml(displayName(donor))+' → '+escapeHtml(displayName(target))+' · '+escapeHtml(effectLabel(selected,eligible(donor.id)))+'</p>'+(selected.replacementIds?.includes(target.id)?'<p>This replaces '+escapeHtml(target.name)+'’s current Inheritance.</p>':'')+(o.paydayCost?'<p>Activation cost: '+formatMoney(o.paydayCost)+'</p>':'')+'<button class="buy-button" data-transfer-confirm="'+escapeHtml(player.id)+'" '+(busy?'disabled':'')+'>Confirm Transfer</button>':'')+'</section>');
 }
 document.addEventListener('click',async event=>{
  const remove=event.target.closest?.('[data-transfer-remove-move]');
  if(remove){
   const repair=moveSealRepair(activePlayer()),i=Number(remove.dataset.transferRemoveMove);
   if(!repair||!repair.slot.moves[i])return;
   const kept=repair.slot.moves.map((name,index)=>({name,index})).filter(row=>row.name&&row.index!==i);
   updateTeamBuildSlot(repair.index,{moves:kept.map(row=>row.name),
    moveProvenance:kept.map(row=>repair.slot.moveProvenance?.[row.index]||{})});
   saveState();renderTeambuilder(activePlayer());
   return;
  }
  const b=event.target.closest?.('[data-transfer-donor],[data-transfer-buff],[data-transfer-target],[data-transfer-confirm],[data-transfer-reset]');if(!b||busy)return;
  const x=window.scrollX,y=window.scrollY;
  if(b.hasAttribute('data-transfer-reset'))Object.assign(draft,{left:'',right:'',donor:'',buff:''});
  else if(b.dataset.transferDonor)Object.assign(draft,{left:b.dataset.transferDonor,right:'',donor:'',buff:''});
  else if(b.dataset.transferTarget)Object.assign(draft,{right:b.dataset.transferTarget,donor:'',buff:''});
  else if(b.dataset.transferBuff)Object.assign(draft,{donor:b.dataset.holder,buff:b.dataset.transferBuff});
  else{
   busy=true;b.disabled=true;
   try{await requestServerTeamChange('current-transfer',b.dataset.transferConfirm,'','',{pokemonId:draft.donor,buffId:draft.buff,targetPokemonId:draft.donor===draft.left?draft.right:draft.left});}
   finally{busy=false;draft.buff='';}
  }
  renderTeambuilder(activePlayer());window.scrollTo(x,y);
 });
 globalThis.SagaCurrentTransferUI={render};
})();

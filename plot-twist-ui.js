'use strict';
globalThis.PlotTwistUI=(()=>{
  const drafts=new Map();
  const key=offer=>privateReportSelectionKey(offer.playerId,'plot-twist:'+offer.revisionNumber+
    (offer.mode?':'+offer.mode+':'+offer.eventId:''));
  function offerFor(id,mode,eventId){
    const view=currentPrivateGameplayView();
    if(!mode)return view?.plotTwists?.find(o=>o.playerId===id);
    const copy=view?.actorCopies?.find(o=>o.playerId===id&&o.mode===mode&&o.eventId===eventId);
    if(copy?.performance?.plot)return {...copy.performance.plot,mode,eventId};
  }
  const label=field=>field==='ability'?'Ability':field==='item'?'Held Item':'Move '+(Number(field)+1);
  const chosen=(slot,field)=>slot.moves[field]||slot[field]||'';
  function changes(slot,draft){
    const result={};
    for(const field of ['ability','item'])if(slot[field]!==draft[field])result[field]=draft[field];
    const moves=draft.moves.filter(Boolean);
    if(JSON.stringify(moves)!==JSON.stringify(slot.moves))result.moves=moves;
    return result;
  }
  function options(player,offer,slot,draft){
    const pokemon=findPokemonRecord(slot.pokemonRecordId),battle=teambuilderBattlePokemonForSlot(slot,pokemon);
    const context={pokemonRecord:pokemon,partySlotIndex:slot.slotIndex,partyPoolSize:offer.slots.length,inheritanceDonorId:slot.inheritanceDonorId};
    const rules=teambuilderRuleContextForPokemon(pokemon,slot.slotIndex);
    if(draft.field==='ability')return rules.forcedAbility?[rules.forcedAbility]:teambuilderAbilityOptionsForPokemon(battle,context);
    if(draft.field==='item')return rules.forcedItem?[rules.forcedItem]:rules.cannotHoldItem?[]:
      legalHeldItemOptionsForPlayer(player,slot).map(o=>o.name).filter(n=>!rules.blockedItemOrMoveNames.includes(n));
    return legalMoveOptionsForPokemon(battle,player,context).map(o=>o.name).filter(n=>!rules.bannedMoveNames.includes(n)&&
      !rules.blockedItemOrMoveNames.includes(n)&&!draft.moves.some((m,i)=>m===n&&String(i)!==draft.field));
  }
  function content(player,offer){
    const draft=drafts.get(key(offer)),slot=offer.slots.find(s=>s.pokemonRecordId===draft?.pokemonRecordId);
    const header=`<header><p class="eyebrow">Team Preview · Once this Gym</p>${offer.mode?'':'<h3>Plot Twist</h3>'}
      <p>${slot?'Edit one set. Your stats and position stay locked.':'Choose one teammate to revise its moves, Ability or held Item.'}</p></header>`;
    if(!slot)return header+`<div class="plot-grid">${offer.slots.map(t=>
      `<button type="button" class="ghost-button" data-plot-slot="${t.slotIndex}">${t.slotIndex+1} · ${escapeHtml(t.selectedBattleSpecies)}</button>`).join('')}</div>`;
    const rules=teambuilderRuleContextForPokemon(findPokemonRecord(slot.pokemonRecordId),slot.slotIndex);
    const fields=['ability','item',...Array.from({length:Math.min(4,rules.maxMoves)},(_,i)=>String(i))];
    const diff=fields.filter(k=>chosen(slot,k)!==chosen(draft,k));
    let picker='';
    if(draft.field){
      const choices=[...new Set(options(player,offer,slot,draft))];
      const item=draft.field==='item';
      const entries=item?choices.sort((a,b)=>a.localeCompare(b)).map(name=>({name})):
        SagaBattleChoices.ranked(choices,draft.field==='ability'?'ability':'move',slot.selectedBattleSpecies,draft);
      picker=`<div class="plot-picker"><div class="inline-actions">
        <input type="search" data-plot-filter placeholder="Find ${label(draft.field)}" aria-label="Filter ${label(draft.field)} choices">
        <button type="button" class="ghost-button" data-plot-option="">Clear</button>
        <button type="button" class="ghost-button" data-plot-close>Back</button></div>
        ${item||draft.field==='ability'?'':BattleChoiceCards.moveTools()}
        <div class="plot-grid">${entries.map(entry=>`<button type="button" class="${item?'ghost-button':'bc-card'}" data-plot-option="${escapeHtml(entry.name)}" aria-pressed="${chosen(draft,draft.field)===entry.name}">${item?escapeHtml(entry.name):BattleChoiceCards.content(entry)}</button>`).join('')}</div>
        <small data-plot-empty ${entries.length?'hidden':''}>No matching choices.</small></div>`;
    }
    return header+`<h4>${escapeHtml(slot.selectedBattleSpecies)}</h4>
      <div class="plot-grid">${fields.map(k=>{
        const fixed=k==='item'&&(rules.forcedItem||rules.cannotHoldItem)||k==='ability'&&rules.forcedAbility;
        return `<button type="button" class="ghost-button" data-plot-field="${k}" aria-pressed="${draft.field===k}" ${fixed?'disabled':''}>
          <small>${label(k)}${fixed?' · Locked':''}</small>${escapeHtml(chosen(draft,k)||'None')}</button>`;
      }).join('')}</div>${picker}
      ${diff.length?`<div class="plot-review" aria-live="polite">${diff.map(k=>`<div>${label(k)} · ${escapeHtml(chosen(slot,k)||'None')} → <strong>${escapeHtml(chosen(draft,k)||'None')}</strong></div>`).join('')}</div>`:''}
      <div class="inline-actions"><button class="buy-button" type="button" data-plot-confirm ${Object.keys(changes(slot,draft)).length?'':'disabled'}>Confirm Plot Twist</button>
        <button type="button" class="ghost-button" data-plot-cancel>Cancel</button></div>`;
  }
  function render(player,copy){
    const offer=offerFor(player.id,copy?.mode,copy?.eventId);
    if(!offer)return '';
    return `<section class="battle-report-panel plot-twist" data-battle-report-panel data-plot-player="${escapeHtml(player.id)}" data-plot-version="${offer.revisionNumber}">${content(player,offer)}</section>`;
  }
  document.addEventListener('input',e=>{
    if(!e.target.matches('[data-plot-filter]'))return;
    const picker=e.target.closest('.plot-picker'),term=e.target.value.trim().toLowerCase();
    const grid=picker.querySelector('.plot-grid');
    let count=0;
    if(picker.querySelector('.bc-sort')){
      count=BattleChoiceCards.filterTraining(grid,b=>b.textContent.toLowerCase().includes(term));
    }else for(const b of grid.children){
      b.hidden=!b.textContent.toLowerCase().includes(term);
      if(!b.hidden)count++;
    }
    picker.querySelector('[data-plot-empty]').hidden=count>0;
  });
  document.addEventListener('click',async e=>{
    const button=e.target.closest('[data-plot-player] button'),panel=button?.closest('[data-plot-player]');
    if(!panel||panel.inert)return;
    const copy=panel.closest('[data-actor-panel]')?.dataset;
    const player=state.players.find(p=>p.id===panel.dataset.plotPlayer),offer=offerFor(player?.id,copy?.mode,copy?.event);
    if(!offer||String(offer.revisionNumber)!==panel.dataset.plotVersion)return;
    const id=key(offer),draft=drafts.get(id),data=button.dataset;
    if(data.plotSlot!==undefined){
      const slot=offer.slots.find(s=>s.slotIndex===Number(data.plotSlot));
      panel.inert=true;
      try{await ensurePokemonBuildDataLoaded({renderOnLoad:false});}finally{panel.inert=false;}
      if(!panel.isConnected||!slot||id!==key(offer)||!pokemonBuildDataReady())return;
      drafts.set(id,structuredClone(slot));
    }else if(!draft)return;
    else if(button.hasAttribute('data-plot-cancel'))drafts.delete(id);
    else if(button.hasAttribute('data-plot-close'))delete draft.field;
    else if(data.plotField!==undefined)draft.field=data.plotField;
    else if(data.plotOption!==undefined&&draft.field){
      if(['item','ability'].includes(draft.field))draft[draft.field]=data.plotOption;
      else {
        draft.moves[Number(draft.field)]=data.plotOption;
        draft.moves=draft.moves.filter(Boolean);
      }
      delete draft.field;
    }else if(button.hasAttribute('data-plot-confirm')){
      const slot=offer.slots.find(s=>s.pokemonRecordId===draft.pokemonRecordId);
      panel.inert=true;
      try{
        const selection={pokemonId:slot.pokemonRecordId,revisionNumber:offer.revisionNumber};
        const details=copy?{eventId:offer.eventId,mode:offer.mode,performance:selection}:selection;
        if(await requestServerTeamChange(copy?'actor-copy':'plot-twist',player.id,'','',
          {...details,changes:changes(slot,draft)}))drafts.delete(id);
      }finally{panel.inert=false;}
      return;
    }else return;
    panel.innerHTML=content(player,offer);
    const focus=panel.querySelector('[data-plot-filter]')||panel.querySelector('[data-plot-field]:not(:disabled), [data-plot-slot]');
    focus?.focus({preventScroll:true});
  });
  return {render,clear:()=>drafts.clear()};
})();

(function(){
  'use strict';
  let draft={};
  function option(){
    const view=currentPrivateGameplayView()?.castformForecast;
    const report=view?.reports?.[0],choice=view?.choices?.find(c=>c.playerId===state.activePlayerId)||view?.choices?.[0];
    return report?{report}:choice?{choice}:null;
  }
  function render(){
    const o=option();
    if(!o)return '';
    const c=o.report||o.choice,review=!!o.report;
    const key=battleResultDraftKey(c.playerId,c.sourceId,c.instanceId,c.id);
    if(key!==draft.key)draft={key,observations:[],pokemonId:c.targets?.length===1?c.targets[0].id:''};
    const selected=review?c.observations:draft.observations;
    const count=new Set(selected.map(r=>r.weather)).size;
    const games=c.battles.map((b,index)=>{
      const picked=selected.filter(r=>r.battleId===b.id).map(r=>r.weather);
      const grid=Object.entries(c.weather).map(([id,label])=>{
        const active=picked.includes(id);
        return `<button type="button" class="live-referee-choice-button${active?' selected':''}" data-forecast-game="${index}" data-forecast-weather="${id}" aria-pressed="${active}">${escapeHtml(label)}</button>`;
      }).join('');
      return '<h4>vs. '+escapeHtml(livePlayerName(b.opponentId))+'</h4>'+(review?
        '<p>'+escapeHtml(picked.map(id=>c.weather[id]).join(', ')||'No weather')+'</p>':'<div class="surging-target-grid">'+grid+'</div>');
    }).join('');
    const targets=review?(c.target?'<p>'+escapeHtml(c.target.name)+' · #'+c.target.number+' · '+escapeHtml(c.target.origin||'Active Roster')+'</p>':''):
      '<h4>Choose one Castform</h4><div class="surging-target-grid">'+c.targets.map((p,i)=>{
        const active=p.id===draft.pokemonId;
        return `<button type="button" class="live-referee-choice-button${active?' selected':''}" data-forecast-target="${i}" aria-pressed="${active}">${renderPokemonSpriteContent({name:'Castform'})}<strong>${escapeHtml(p.name)} · #${i+1}</strong><small>${escapeHtml(p.origin||'Active Roster')}</small></button>`;
      }).join('')+'</div>';
    return liveRefereeGameScreenMarkup({
      situation:review?'Confirm Castform Forecast':'Castform Forecast',
      detail:review?livePlayerName(c.playerId)+' reported the following weather.':'Select weather set by either side in each of your battles. Each condition counts once this Gym.',
      body:liveRefereePickerScrollMarkup(targets+games,'Castform and battle weather'),
      choices:liveRefereeNavActionsMarkup([
        '<strong>+'+count*2+' Levels</strong>',
        ...(review?[liveRefereeChoiceButtonMarkup({label:'Return for correction',attrs:'data-forecast-submit="return"'})]:[]),
        liveRefereeChoiceButtonMarkup({label:review?'Confirm report':count?'Submit report':'Report no weather',
          attrs:'data-forecast-submit="'+(review?'confirm':'report')+'"'+(!review&&count&&!c.targets.some(p=>p.id===draft.pokemonId)?' disabled':''),variant:'primary'})
      ])
    });
  }
  document.addEventListener('click',async e=>{
    const button=e.target.closest?.('[data-forecast-weather],[data-forecast-target],[data-forecast-submit]');
    if(!button||button.disabled)return;
    const o=option();if(!o)return;
    const c=o.report||o.choice,{forecastWeather:weather,forecastTarget:target,forecastSubmit:choice}=button.dataset;
    if(choice){
      button.disabled=true;
      try{
        await requestServerTeamChange('castform-forecast',c.playerId,'','',o.report?{choice,reportId:c.id}:
          {choice,pokemonId:draft.pokemonId,observations:draft.observations,instanceId:c.instanceId,sourceId:c.sourceId});
      }finally{button.disabled=false;}
      return;
    }
    if(!o.choice)return;
    if(weather){
      const battleId=c.battles[button.dataset.forecastGame].id;
      const rest=draft.observations.filter(r=>r.battleId!==battleId||r.weather!==weather);
      draft.observations=rest.length===draft.observations.length?[...rest,{battleId,weather}]:rest;
    }else draft.pokemonId=c.targets[target].id;
    renderLiveRefereePanel();
  });
  globalThis.SagaCastformForecastUI={option,render};
  globalThis.renderOpenForecast=function(opening){
    const f=opening.openForecast,host=currentUserCanUndo();
    const owner=state.players.find(p=>p.id===f.playerId);
    const canPick=owner&&currentProfileCanControlPlayer(owner);
    const buttons=[];
    const action=(label,command,slot)=>liveRefereeChoiceButtonMarkup({
      label,variant:command==='forecast-reopen'||command==='forecast-copy-pass'||command==='forecast-pass-lucky'?'ghost':'primary',
      attrs:'data-opening-flow="'+command+'"'+(slot?' data-opening-instance="'+escapeHtml(slot.instanceId)+'"':'')+
        (slot||command==='forecast-copy-pass'?' data-opening-player="'+escapeHtml(f.playerId)+'"':'')
    });
    if(f.awaitingLock){
      const slot=f.slots[0],choice=currentPrivateGameplayView()?.luckyForecast;
      if(!canPick||choice?.playerId!==f.playerId||choice.gymKey!==opening.gymKey||choice.instanceId!==slot.instanceId)
        return liveRefereeGameScreenMarkup({situation:'Open Forecast',detail:'Waiting for '+livePlayerName(f.playerId)+' to lock a replacement for '+slot.name+'.'});
      const card=(mod,label)=>`<article class="token-choice-summary">
        <small>${label} · ${escapeHtml(mod.rarity)}</small><h4>${escapeHtml(mod.name)}</h4>
        <p>${escapeHtml(mod.detail)}</p></article>`;
      const comparing=!!choice.reroll;
      const cards=comparing?[card(choice.first,'First roll'),card(choice.reroll,'Reroll')]:
        [card(slot,'Current slot'),card(choice.first,'First roll')];
      return liveRefereeGameScreenMarkup({
        situation:'Open Forecast · Lucky Break',
        detail:comparing?'Choose which roll to compare with '+slot.name+'. Lucky Break is spent.':
          'Reroll the extra Modifier once and keep either roll, or save Lucky Break for later this Gym.',
        body:liveRefereePickerScrollMarkup('<div class="open-forecast-grid">'+cards.join('')+'</div>','Forecast rolls'),
        choices:liveRefereeNavActionsMarkup(comparing?
          [action('Keep first roll','forecast-first',slot),action('Keep reroll','forecast-reroll',slot)]:
          [action('Use Lucky Break','forecast-lucky',slot),action('Save Lucky Break','forecast-pass-lucky',slot)],{compact:true})
      });
    }
    if(canPick&&f.copyModes&&!f.offer)buttons.push(action('Pass on copy','forecast-copy-pass'));
    if(host&&f.canReopen)buttons.push(action('Undo Open Forecast choice','forecast-reopen'));
    if(host&&f.settled)buttons.push(action('Continue opening','advance'));
    const pick=(slot,label,command)=>command==='forecast-roll'&&f.copyModes?
      f.copyModes.map(mode=>action(mode==='support'?'Roll with Supporting Cast':'Roll with Quick Change','forecast-'+mode+'-roll',slot)).join(''):
      action(label,command,slot);
    const card=(slot,label,command)=>`<article class="token-choice-summary">
      <small>${escapeHtml(slot.rarity)}</small><h4>${escapeHtml(slot.name)}</h4>
      <p>${escapeHtml(slot.detail)}</p>${canPick?pick(slot,label,command):''}</article>`;
    const cards=f.offer?[card(f.slots[0],'Keep original','forecast-keep'),card(f.offer,'Use replacement','forecast-replace')]:
      f.slots.map(slot=>card(slot,'Roll replacement','forecast-roll'));
    const detail=f.settled?f.last+' selected. The host can reopen this choice before continuing.':
      !canPick?'Waiting for '+livePlayerName(f.playerId)+' to choose.':
      f.offer?'Choose which Modifier stays in this slot.':
      f.copyModes?'Copy Open Forecast or pass. Rolling spends your copy and locks the slot to a new draw of the same rarity.':
      'Choose one slot. Rolling locks the slot and reveals a different Modifier of the same rarity.';
    return liveRefereeGameScreenMarkup({situation:'Open Forecast',detail,
      body:cards.length?liveRefereePickerScrollMarkup('<div class="open-forecast-grid">'+cards.join('')+'</div>','Modifier choices'):'',
      choices:liveRefereeNavActionsMarkup(buttons,{compact:true})});
  };
})();

globalThis.SagaForecastTraining=(()=>{
  let draft={};
  function render(player,transfer){
    const field=transfer?'forecastTransferOptions':'forecastPairingOptions';
    const offer=currentPrivateGameplayView()?.[field]?.find(o=>o.playerId===player?.id);
    if(!offer)return '';
    const roster=sortPokemonLikePlayerSheet(state.pokemonRecords.filter(p=>p.trainerId===player.id));
    const mons=roster.filter(p=>offer.recipientIds.includes(p.id));
    const label=p=>escapeHtml(p?tmShopPokemonDisplayLabel(p,roster):'Unavailable');
    const entries=transfer?offer.selections:offer.entries;
    const key=JSON.stringify([currentBackendGameId(),currentPhaseKey(),offer]);
    if(key!==draft.key)draft={key,recipient:'',entry:-1};
    const selected=entries[draft.entry],target=mons.find(p=>p.id===draft.recipient);
    const button=(attr,i,active,body,disabled=false)=>`<button type="button" data-ft-${attr}="${i}" class="${active?'buy-button':'ghost-button'}" aria-pressed="${active}" ${disabled?'disabled':''}>${body}</button>`;
    const cost='$'+offer.price.toLocaleString('en-US');
    const releases=transfer?entries.map(e=>label(roster.find(p=>p.id===e.pokemonId))).join(' and '):'';
    const affordable=player.balance>=offer.price;
    const grid=kind=>SagaBattleChoices.ranked(entries,null,target).map(({row:e,index:i})=>e.kind===kind?button('entry',i,i===draft.entry,
      escapeHtml(e.name)+(transfer?' · '+label(roster.find(p=>p.id===e.pokemonId)):''),transfer&&!offer.legalIds.includes(e.id)):'').join('');
    return `<section class="action-visit-feature" data-ft-panel="${transfer?'transfer':'pair'}" data-ft-owner="${escapeHtml(player.id)}">
      <h3>${transfer?'Forecast Transfer':'Forecast Pairing · '+offer.remaining+' remaining'}</h3>
      <p>${transfer?'Release '+releases+' to permanently teach one of their selections to another Pokémon.':'Choose a Pokémon and a Move or Ability for this Gym. Each Pokémon can receive one selection.'}</p>
      <div class="premium-choice-grid">${mons.map((p,i)=>button('recipient',escapeHtml(p.id),p.id===draft.recipient,label(p))).join('')}</div>
      ${target?'<div data-ft-pool class="live-referee-picker-scroll" style="max-height:min(36vh,22rem)" tabindex="0" aria-label="Forecast choices">'+
        ['move','ability'].map(k=>{const html=grid(k);return html?'<h4>'+(k==='move'?'Moves':'Abilities')+'</h4><div class="premium-choice-grid">'+html+'</div>':'';}).join('')+'</div>':''}
      <p aria-live="polite">${target&&selected?label(target)+' · '+escapeHtml(selected.name)+(transfer?' · Permanent':' · This Gym'):''}${affordable?'':' Insufficient cash.'}</p>
      <button type="button" class="buy-button" data-ft-confirm ${!target||!selected||!affordable?'disabled':''}>${transfer?'Release both & transfer':'Confirm pairing'} · ${cost}</button>
    </section>`;
  }
  document.addEventListener('click',async event=>{
    const b=event.target.closest('button'),panel=b?.closest('[data-ft-panel]');
    if(!panel||b.disabled)return;
    const player=state.players.find(p=>p.id===panel.dataset.ftOwner),transfer=panel.dataset.ftPanel==='transfer';
    if(!player)return;
    const offer=currentPrivateGameplayView()?.[transfer?'forecastTransferOptions':'forecastPairingOptions']?.find(o=>o.playerId===player.id);
    if(!offer||draft.key!==JSON.stringify([currentBackendGameId(),currentPhaseKey(),offer]))return;
    if(b.hasAttribute('data-ft-confirm')){
      const pokemonId=draft.recipient;
      const e=(transfer?offer.selections:offer.entries)[draft.entry];
      if(!pokemonId||!e)return;
      b.disabled=true;
      try{await requestServerTeamChange(transfer?'forecast-transfer':'forecast-pairing',player.id,'','',
        {pokemonId,instanceId:offer.instanceId,...(transfer?{selectionId:e.id}:{kind:e.kind,name:e.name})});}
      finally{if(b.isConnected)b.disabled=false;}
      return;
    }
    if(b.dataset.ftRecipient!==undefined)draft.recipient=b.dataset.ftRecipient;
    else if(b.dataset.ftEntry!==undefined)draft.entry=Number(b.dataset.ftEntry);
    else return;
    const top=panel.querySelector('[data-ft-pool]')?.scrollTop||0;
    const template=document.createElement('template');
    template.innerHTML=render(player,transfer);
    const next=template.content.firstElementChild;
    panel.replaceWith(next);
    const pool=next.querySelector('[data-ft-pool]');
    if(pool)pool.scrollTop=top;
    next.querySelector(b.dataset.ftRecipient!==undefined?'[data-ft-recipient][aria-pressed=true]':'[data-ft-entry][aria-pressed=true]')?.focus({preventScroll:true});
  });
  return {render};
})();

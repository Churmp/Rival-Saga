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
  // Presentation groups only. Shared weather effects remain in every group.
  const weather={
    Sun:'Sunny Day|Solar Beam|Solar Blade|Growth|Hydro Steam|Morning Sun|Moonlight|Synthesis|Drought|Desolate Land|Chlorophyll|Solar Power|Leaf Guard|Harvest|Flower Gift|Protosynthesis|Dry Skin',
    Rain:'Rain Dance|Thunder|Hurricane|Electro Shot|Bleakwind Storm|Wildbolt Storm|Sandsear Storm|Drizzle|Primordial Sea|Swift Swim|Rain Dish|Hydration|Dry Skin',
    Sand:'Sandstorm|Shore Up|Sand Stream|Sand Spit|Sand Rush|Sand Force|Sand Veil|Overcoat',
    Snow:'Snowscape|Chilly Reception|Blizzard|Aurora Veil|Snow Warning|Slush Rush|Ice Body|Snow Cloak|Overcoat'
  };
  const groups=name=>Object.keys(weather).filter(k=>weather[k].split('|').includes(name)).join(' ');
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
    const grid=()=>SagaBattleChoices.ranked(entries,null,target).map(({row:e,index:i,tier})=>{
      const data=e.kind==='ability'&&pokemonBuildDataReady()?teambuilderAbilityData(e.name):{};
      const info=e.kind==='move'?ClassScenes.moveInfo(e,tier):'<strong>'+escapeHtml(e.name)+'</strong><small>'+SagaBattleChoices.labels[tier]+' Ability</small>'+
        '<span>'+escapeHtml(data.shortDesc||data.description||data.effect||'')+'</span>';
      return button('entry',i,i===draft.entry,info+(transfer?'<small>'+label(roster.find(p=>p.id===e.pokemonId))+'</small>':''),transfer&&!offer.legalIds.includes(e.id))
        .replace('<button','<button data-cs-tier="'+tier+'" data-weather="'+groups(e.name)+'"');
    }).join('');
    const paid=(state.forecastPairings||[]).filter(r=>r.playerId===player.id&&r.gymId===state.series+':G'+state.gym);
    const slots=transfer?entries:paid;
    const portraits=Array.from({length:transfer?entries.length:paid.length+offer.remaining},(_,i)=>{
      const row=slots[i],p=row&&roster.find(p=>p.id===row.pokemonId);
      return '<span>'+(p?ClassScenes.sprite(p)+label(p)+' · '+escapeHtml(row.name):'Pair '+(i+1)+' · Available')+'</span>';
    }).join('');
    const tabs=['All','Sun','Rain','Sand','Snow'].map((key,i)=>'<button type="button" data-sky="'+key+'" aria-pressed="'+(!i)+'">'+['✦','☀','☂','≋','❄'][i]+' '+key+'</button>').join('');
    return ClassScenes.scene(transfer?'transfer':'forecast',transfer?'Forecast Transfer':'Forecast Pairing',transfer?cost+' · Permanent':offer.remaining+' left · '+cost+' each',
    `<section data-ft-panel="${transfer?'transfer':'pair'}" data-ft-owner="${escapeHtml(player.id)}">
      <div class="cs-ribbon">${portraits}</div>
      <p>${transfer?'Release '+releases+' to permanently teach one of their selections to another Pokémon.':'Choose one Move or Ability per Pokémon for this Gym. Spent so far · $'+(paid.length*offer.price).toLocaleString('en-US')}</p>
      <div class="cs-tabs">${mons.map(p=>button('recipient',escapeHtml(p.id),p.id===draft.recipient,ClassScenes.sprite(p)+label(p))).join('')}</div>
      ${target?'<section>'+(transfer?'':'<div class="cs-ribbon">'+tabs+'</div>')+ClassScenes.search('both')+'<div data-ft-pool class="cs-cards" tabindex="0" aria-label="Forecast choices">'+grid()+'</div></section>':''}
      <p aria-live="polite">${target&&selected?label(target)+' · '+escapeHtml(selected.name)+(transfer?' · Permanent':' · This Gym'):''}${affordable?'':' Insufficient cash.'}</p>
      <button type="button" class="buy-button" data-ft-confirm ${!target||!selected||!affordable?'disabled':''}>${transfer?'Release both & transfer':'Confirm pairing'} · ${cost}</button>
    </section>`);
  }
  document.addEventListener('click',async event=>{
    const b=event.target.closest('button'),panel=b?.closest('[data-ft-panel]');
    if(!panel||b.disabled)return;
    const player=state.players.find(p=>p.id===panel.dataset.ftOwner),transfer=panel.dataset.ftPanel==='transfer';
    if(!player)return;
    const offer=currentPrivateGameplayView()?.[transfer?'forecastTransferOptions':'forecastPairingOptions']?.find(o=>o.playerId===player.id);
    if(!offer||draft.key!==JSON.stringify([currentBackendGameId(),currentPhaseKey(),offer]))return;
    if(b.dataset.sky){
      panel.closest('details').dataset.sky=b.dataset.sky;
      panel.querySelectorAll('[data-sky]').forEach(el=>el.setAttribute('aria-pressed',String(b===el)));
      ClassScenes.filter(panel.querySelector('.cs-tools'));
      return;
    }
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
    const scene=panel.closest('details'),sky=scene.dataset.sky;
    const next=ClassScenes.replacePanel(scene,render(player,transfer));
    next.open=true;
    if(sky)next.querySelector('button[data-sky="'+sky+'"]')?.click();
    next.querySelector(b.dataset.ftRecipient!==undefined?'[data-ft-recipient][aria-pressed=true]':'[data-ft-entry][aria-pressed=true]')?.focus({preventScroll:true});
  });
  return {render};
})();

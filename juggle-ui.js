(function(){
  'use strict';
  let draft;
  const choices=()=> (currentPrivateGameplayView()?.juggleOptions||[]).filter(o=>o.playerId===state.activePlayerId);
  const key=()=>JSON.stringify([currentBackendGameId(),state.series,state.gym,state.activePlayerId,backendSync.version]);
  const current=()=>draft&&draft.key===key()&&choices().find(o=>o.ability===draft.ability);
  const button=(label,attrs,active=false,disabled=false)=>liveRefereeChoiceButtonMarkup({label,attrs,variant:active?'primary':'ghost',disabled});
  const launchButton=()=>choices().map(o=>button(o.title,'data-juggle-open="'+escapeHtml(o.ability)+'"')).join('');
  function render(){
    const o=current();
    const owners=new Map(o.roster.map(p=>[p.ownerId,p.ownerName]));
    const tabs=[...owners].map(([id,name])=>button(name,'data-juggle-owner="'+escapeHtml(id)+'"',id===draft.owner));
    const entries=new Map(o.roster.filter(p=>p.ownerId===draft.owner).map(p=>[p.id,p]));
    const roster=sortPokemonLikePlayerSheet(state.pokemonRecords.filter(p=>entries.has(p.id)));
    const cards=o.blind?[...entries.values()].map(t=>button(t.name,'data-juggle-pick="'+escapeHtml(t.id)+'"',draft.pair.some(p=>p.id===t.id))):roster.map((p,i)=>'<button type="button" class="live-referee-choice-button" data-juggle-pick="'+escapeHtml(p.id)+'" aria-pressed="'+draft.pair.some(t=>t.id===p.id)+'">'+
      renderPokemonSpriteContent(p,{loading:i<8?'eager':'lazy'})+'<strong>'+escapeHtml(entries.get(p.id).name)+'</strong></button>');
    const summary=draft.pair.map(t=>t.ownerName+' · '+t.name).join(' ↔ ');
    const fee=SagaPaydayCosts.quote(state,{payerId:o.playerId,affectedPlayerIds:draft.pair.map(p=>p.ownerId)})
      .reduce((sum,charge)=>sum+charge.amount,0);
    const cost=o.cost+fee;
    return liveRefereeGameScreenMarkup({
      situation:o.title,
      detail:summary|| (o.blind?'Choose one occupied slot from each of two rivals. Held Items return after battle.':o.ability==='catch-juggle'?'Choose two rivals’ catches from this Action Phase.':'Choose one active Pokémon from each of two rivals.'),
      body:liveRefereePickerScrollMarkup(liveRefereeChoiceGridMarkup(tabs)+
        (draft.owner?'<div class="surging-target-grid" tabindex="0">'+cards.join('')+'</div>':'<p>Choose a Trainer to open their roster.</p>'),'Rival rosters'),
      choices:liveRefereeNavActionsMarkup([button('Back','data-juggle-close'),button('Clear pair','data-juggle-clear',false,!draft.pair.length),
        button('Confirm exchange'+(cost?' · $'+cost.toLocaleString('en-US'):'')+(fee?' including Payday':''),'data-juggle-confirm',true,draft.pair.length!==2)])
    });
  }
  document.addEventListener('click',async event=>{
    const b=event.target.closest?.('[data-juggle-open],[data-juggle-owner],[data-juggle-pick],[data-juggle-close],[data-juggle-confirm],[data-juggle-clear]');
    if(!b||b.disabled)return;
    const o=current();
    if(b.dataset.juggleOpen)draft={key:key(),ability:b.dataset.juggleOpen,owner:'',pair:[]};
    else if(!o||b.hasAttribute('data-juggle-close'))draft=null;
    else if(b.hasAttribute('data-juggle-clear')){draft.pair=[];draft.owner='';}
    else if(b.dataset.juggleOwner)draft.owner=b.dataset.juggleOwner;
    else if(b.dataset.jugglePick){
      const p=o.roster.find(t=>t.id===b.dataset.jugglePick&&t.ownerId===draft.owner);
      if(!p)return;
      draft.pair=draft.pair.filter(t=>t.ownerId!==p.ownerId);
      if(draft.pair.length===2)draft.pair.pop();
      draft.pair.push(p);
      if(draft.pair.length===1)draft.owner='';
    }else if(draft.pair.length===2){
      b.disabled=true;
      try{
        if(await requestServerTeamChange('juggle',o.playerId,'','',{ability:o.ability,[o.blind?'slotIds':'pokemonIds']:draft.pair.map(p=>p.id)}))draft=null;
      }finally{b.disabled=false;}
      return;
    }
    liveRefereeSetScreen('play');
    renderLiveRefereePanel();
  });
  let redirect;
  function response(prompt,id){
    const o=currentPrivateGameplayView()?.hotPotatoOptions?.find(t=>t.playerId===id&&t.activityId===prompt.pendingEvent?.id&&t.promptId===prompt.currentPromptStep?.id);
    if(!o)return;
    if(redirect?.activityId!==o.activityId||redirect.playerId!==id)return {button:button('Hot Potato','data-hot-open',true)};
    const originals=o.originals.map(m=>button('Replace '+m.name,'data-hot-original="'+escapeHtml(m.id)+'"',redirect.original===m.id));
    const options=o.options.filter(t=>!t.originalId||t.originalId===redirect.original);
    const owners=[...new Set(options.map(t=>t.owner))];
    const tabs=owners.map(owner=>button(livePlayerName(owner,'Trainer'),'data-hot-owner="'+escapeHtml(owner)+'"',owner===redirect.owner));
    const choices=options.filter(t=>t.owner===redirect.owner);
    const selected=choices.find(t=>t.id===redirect.pick);
    const cards=choices[0]?.blind?choices.map(t=>button(t.name,'data-hot-pick="'+escapeHtml(t.id)+'"',selected?.id===t.id)):sortPokemonLikePlayerSheet(state.pokemonRecords.filter(m=>choices.some(t=>t.id===m.id))).map(m=>
      '<button type="button" class="live-referee-choice-button" data-hot-pick="'+escapeHtml(m.id)+'" aria-pressed="'+(m.id===selected?.id)+'">'+
      renderPokemonSpriteContent(m)+'<strong>'+escapeHtml(m.currentSpecies||m.name)+'</strong></button>');
    return {screen:liveRefereeGameScreenMarkup({situation:'Hot Potato',
      detail:selected?o.name+' → '+livePlayerName(selected.owner,'Trainer')+' · '+selected.name:'Choose a new target for the effect on '+o.name+'.',
      body:liveRefereePickerScrollMarkup((originals.length?liveRefereeChoiceGridMarkup(originals):'')+liveRefereeChoiceGridMarkup(tabs)+'<div class="surging-target-grid">'+cards.join('')+'</div>','Redirect targets'),
      choices:liveRefereeNavActionsMarkup([button('Back','data-hot-close'),button('Confirm redirect','data-hot-confirm',true,!selected)])})};
  }
  document.addEventListener('click',async event=>{
    const b=event.target.closest?.('[data-hot-open],[data-hot-original],[data-hot-owner],[data-hot-pick],[data-hot-close],[data-hot-confirm]');
    if(!b||b.disabled)return;
    const prompt=getCurrentLivePrompt();
    if(b.hasAttribute('data-hot-open'))redirect={activityId:prompt.pendingEvent.id,playerId:prompt.currentPriorityPlayerId};
    else if(!redirect||b.hasAttribute('data-hot-close'))redirect=null;
    else if(b.dataset.hotOriginal){redirect.original=b.dataset.hotOriginal;redirect.owner='';redirect.pick='';}
    else if(b.dataset.hotOwner){redirect.owner=b.dataset.hotOwner;redirect.pick='';}
    else if(b.dataset.hotPick)redirect.pick=b.dataset.hotPick;
    else if(redirect.pick&&redirect.activityId===prompt.pendingEvent?.id){
      b.disabled=true;
      try{await runServerRefereeControl('respond',prompt.pendingEvent,redirect.playerId,{replacementId:redirect.pick,originalId:redirect.original||'',hotPotato:true});}
      finally{redirect=null;b.disabled=false;}
    }
    renderLiveRefereePanel();
  });
  globalThis.SagaJuggleUI={response,launchButton,render,isOpen:()=>Boolean(current())};
})();

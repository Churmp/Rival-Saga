(() => {
  'use strict';
  const panel=document.getElementById('fairyTalePanel');
  const dialog=document.createElement('dialog');
  dialog.className='host-controls-dialog fairy-choice';
  dialog.setAttribute('aria-labelledby','fairyChoiceTitle');
  document.body.append(dialog);
  const option=()=>currentPrivateGameplayView()?.fairyTale?.find(r=>r.playerId===activePlayer()?.id);
  let current='',selected={},busy=false;
  let retry;
  async function submit(command,owner,details){
    const game=currentBackendGameId(),epoch=backendSync.saveIdentityEpoch;
    const identity=JSON.stringify([game,epoch,siteShellState.authenticatedUserId,command,owner,details]);
    const valid=()=>epoch===backendSync.saveIdentityEpoch&&game===currentBackendGameId()&&owner===activePlayer()?.id;
    if(retry?.identity!==identity){
      await ensureBackendStateSavedBeforeAuthoritativeMutation();
      if(!valid())return false;
      retry={identity,body:JSON.stringify({...details,command,playerId:owner,expectedVersion:backendSync.version,
        clientId:backendSync.clientId,requestId:crypto.randomUUID()})};
    }
    const res=await backendFetch('/api/games/'+encodeURIComponent(game)+'/player-teams',{method:'POST',body:retry.body});
    const payload=await res.json();
    if(!valid())return false;
    if(!res.ok){retry=null;throw Error(payload.error||'Refresh and try again.');}
    if(!await loadBackendState({renderAfter:true}))throw Error('Retry to synchronize your choice.');
    retry=null;
    return true;
  }
  function render(){
    const offer=option();
    const identity=JSON.stringify([currentBackendGameId(),offer]);
    if(identity===current)return;
    current=identity;
    selected={};
    dialog.close();
    dialog.replaceChildren();
    panel.hidden=!offer;
    panel.replaceChildren();
    if(!offer)return;
    dialog.classList.toggle('fairy-rewards',!!offer.key);
    if(offer.auraId){
      panel.innerHTML='<button class="buy-button" type="button">Silencing Aura</button>';
      panel.firstElementChild.onclick=()=>dialog.showModal();
      dialog.innerHTML='<header><h2 id="fairyChoiceTitle">Silencing Aura</h2></header>'+
        '<div class="host-controls-body"><h3>'+escapeHtml(offer.trainer)+' · '+escapeHtml(offer.name)+'</h3>'+
        '<p>The buff has resolved. Limit this Pokémon to two moves for two Gyms?</p>'+
        (offer.cost?'<p>'+[offer.fee&&'Payday',offer.toll&&'Sanctuary'].filter(Boolean).join(' + ')+' · $'+
          offer.cost.toLocaleString('en-US')+(offer.unaffordable?' · Insufficient funds':'')+'</p>':'')+
        '<strong role="alert"></strong></div>'+
        '<footer class="host-controls-footer"><button class="ghost-button" data-aura="pass">Pass</button>'+
        '<button class="buy-button" data-aura="use"'+(offer.unaffordable?' disabled':'')+'>Silence '+escapeHtml(offer.name)+'</button></footer>';
      for(const button of dialog.querySelectorAll('[data-aura]'))button.onclick=async()=>{
        if(busy||option()?.auraId!==offer.auraId)return;
        busy=true;
        try{
          if(await submit('silencing-aura',offer.playerId,{auraId:offer.auraId,activate:button.dataset.aura==='use',
            ...(offer.cost&&button.dataset.aura==='use'?{auraCost:offer.cost}:{})})&&current===identity)dialog.close();
        }catch(error){if(current===identity)dialog.querySelector('strong').textContent=error.message;}
        finally{busy=false;render();}
      };
      dialog.showModal();
      return;
    }
    const reward=!!offer.key;
    const title=reward?'Fairy Tale Transformation · '+offer.name:'Vow of Silence';
    panel.innerHTML='<section class="route-class-choice"><button type="button" class="buy-button">'+escapeHtml(title)+'</button> '+
      (reward?'Choose both permanent rewards.':'Once per Gym · Limit one of your Pokémon to two moves for two Gyms.')+'</section>';
    dialog.innerHTML='<header><h2 id="fairyChoiceTitle">'+escapeHtml(title)+'</h2><button type="button" class="ghost-button" data-close>Close</button></header>'+
      '<div class="host-controls-body"><p>'+(reward?'Unlock one move and one Ability permanently. Your equipped set stays the same.':'Choose one Pokémon on your Active Roster. Trainers can respond before Silence takes effect.')+'</p>'+
      '<p class="fairy-limit">Silence limits each set to two moves. If a set has more, select the moves to remove in Team Builder. Your Ability is unaffected.</p></div>'+
      '<footer class="host-controls-footer"><strong aria-live="polite"></strong><button type="button" class="buy-button" data-submit disabled>'+(reward?'Grant both rewards':'Declare Vow')+'</button></footer>';
    const body=dialog.querySelector('.host-controls-body');
    const summary=dialog.querySelector('footer strong');
    const submitButton=dialog.querySelector('[data-submit]');
    if(reward){
      const tabs=document.createElement('nav');
      tabs.className='bc-tabs';
      tabs.setAttribute('aria-label','Transformation rewards');
      tabs.innerHTML='<button type="button" data-page="move">1 · Move</button><button type="button" data-page="ability">2 · Ability</button>';
      body.append(tabs);
      const page=field=>{
        body.dataset.page=field;
        for(const tab of tabs.children)tab.setAttribute('aria-pressed',String(tab.dataset.page===field));
      };
      tabs.onclick=event=>{if(event.target.dataset.page)page(event.target.dataset.page);};
      page('move');
      summary.textContent='Choose a move and an Ability';
      const panels={};
      for(const field of ['move','ability']){
        const panel=document.createElement('section');
        panel.dataset.field=field;
        panel.textContent='Loading details…';
        panels[field]=panel;
        body.append(panel);
      }
      function pick(field,entry){
        summary.removeAttribute('role');
        selected[field]=entry.name;
        tabs.querySelector('[data-page="'+field+'"]').textContent='✓ '+entry.name;
        summary.textContent=[selected.move||'Choose a move',selected.ability||'Choose an Ability'].join('  +  ');
        submitButton.disabled=busy||!(selected.move&&selected.ability);
      }
      ensurePokemonBuildDataLoaded({renderOnLoad:false}).then(()=>{
        if(identity!==current || !dialog.contains(body))return;
        BattleChoiceCards.picker(panels.move,'Normal or Fairy move',
          SagaBattleChoices.ranked(offer.moves,'move',offer.name),null,entry=>pick('move',entry));
        BattleChoiceCards.picker(panels.ability,'Ability ending in -ate or -ize',
          SagaBattleChoices.ranked(offer.abilities,'ability'),null,entry=>pick('ability',entry));
      });
    }else{
      const section=document.createElement('section');
      section.innerHTML='<h3>Active Roster</h3><input type="search" aria-label="Filter Active Roster" placeholder="Search roster"><div class="token-choice-grid"></div>';
      const cards=section.lastElementChild;
      for(const item of offer.roster){
        const button=document.createElement('button');
        button.type='button';
        button.className='ghost-button';
        button.textContent=item.name;
        button.dataset.choice='pokemonId';
        button.setAttribute('aria-pressed','false');
        button.onclick=()=>{
          for(const other of cards.children){
            other.setAttribute('aria-pressed',String(other===button));
            other.className=other===button?'buy-button':'ghost-button';
          }
          selected.pokemonId=item.id;
          summary.textContent=item.name;
          submitButton.disabled=busy;
        };
        cards.append(button);
      }
      section.querySelector('input').oninput=e=>{
        for(const b of cards.children)b.hidden=!b.textContent.toLowerCase().includes(e.target.value.trim().toLowerCase());
        cards.classList.toggle('no-match',!cards.querySelector('button:not([hidden])'));
      };
      body.append(section);
    }
    dialog.querySelector('[data-close]').onclick=()=>dialog.close();
    dialog.querySelector('[data-submit]').onclick=async e=>{
      if(busy||identity!==JSON.stringify([currentBackendGameId(),option()]))return;
      busy=true;
      e.target.disabled=true;
      try{
        if(await submit(reward?'fairy-tale-transformation':'vow-of-silence',offer.playerId,
          {...selected,...(reward?{key:offer.key}:{})})&&current===identity)dialog.close();
      }catch(error){
        if(identity===current){summary.setAttribute('role','alert');summary.textContent=error.message;}
      }finally{busy=false;e.target.disabled=false;render();}
    };
    panel.querySelector('button').onclick=()=>dialog.showModal();
    if(reward)dialog.showModal();
  }
  const observer=new MutationObserver(render);
  for(const id of ['teambuilderSummary','gameHeaderContext'])observer.observe(document.getElementById(id),{childList:true});
})();

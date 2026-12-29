(function () {
  'use strict';
  let draft;
  const odds = () => currentPrivateGameplayView()?.houseOdds?.find(row=>row.playerId===state.activePlayerId);
  const choice = () => currentPrivateGameplayView()?.dragUnderOptions?.find(row=>row.playerId===state.activePlayerId);
  const button = (label,attrs,selected=false) => liveRefereeChoiceButtonMarkup({label,attrs,variant:selected?'primary':''});
  const sameRoll=(a,b)=>['momentumSpinId','sessionId','replacementId','draftSourceId','draftModifierId','draftPlayerId','actionId','rollId','spinStage','optionIndex','revision'].every(k=>a[k]===b[k]);
  function rollLabel(row) {
    if(row.momentumSpinId)return 'Momentum Wheel';
    if(row.sessionId)return 'Class wheel';
    if(row.replacementId)return 'Format replacement';
    if (row.draftModifierId==='move-draft') return 'Move Draft';
    if (row.draftModifierId==='ability-draft') return 'Ability Draft';
    if (row.spinStage==='gate') return row.optionIndex===undefined?'Gate wheel':'Festival Gate '+(row.optionIndex+1);
    if (row.spinStage==='slice') return 'Reward wheel';
    if (row.spinStage==='candy') return 'Candy Jar';
    if (row.spinStage==='pokemon') return 'Pokémon reward '+(row.optionIndex+1);
    if (row.spinStage==='token-draft') return 'Token Draft';
    return 'Route';
  }
  function render() {
    if(draft?.houseOdds){
      const c=odds();
      if(!c)return '';
      const selected=c.rolls.find(r=>r.key===draft.rollKey && c.tokenId===draft.tokenId);
      const body='<div class="live-referee-choice-grid">'+c.rolls.map(r=>
        button(r.trainer+' · '+rollLabel(r)+' · Roll '+r.revision,'data-odds-roll="'+r.key+'" aria-pressed="'+(r===selected)+'"',r===selected)
      ).join('')+'</div>';
      return liveRefereeGameScreenMarkup({situation:'House Odds',detail:'Choose another trainer’s roll. They keep the new result if the reroll resolves.',
        body:liveRefereePickerScrollMarkup(body,'House Odds choices'),choices:liveRefereeNavActionsMarkup([
          button('Back','data-drag-back'),...c.rerollSources.map(t=>button(t.label,'data-odds-confirm="'+escapeHtml(t.id)+'" '+(selected?'':'disabled'),true))])});
    }
    const c=choice();
    if (!c || !draft) return '';
    const roll=c.rolls.find(row=>sameRoll(row,draft));
    const donors=sortPokemonLikePlayerSheet(c.donors.map(p=>({...findPokemonRecord(p.id),...p})));
    const grid=(title,buttons)=>'<h3>'+title+'</h3><div class="live-referee-choice-grid">'+buttons.join('')+'</div>';
    const body=grid('Choose a pending roll',c.rolls.map((r,i)=>button(r.trainer+' · '+rollLabel(r)+' · Roll '+r.revision,'data-drag-roll="'+i+'" aria-pressed="'+(r===roll)+'"',r===roll)))+
      grid('Choose a Pokémon to release',donors.map(p=>button(p.name,'data-drag-donor="'+escapeHtml(p.id)+'" aria-pressed="'+(p.id===draft.pokemonId)+'"',p.id===draft.pokemonId)));
    return liveRefereeGameScreenMarkup({situation:'Drag Under',detail:'Release one Water- or Ice-type Pokémon to force a reroll. The release cost is paid even if the reroll is negated.',
      body:liveRefereePickerScrollMarkup(body,'Drag Under choices'),choices:liveRefereeNavActionsMarkup([
        button('Back','data-drag-back'),button('Release and declare Drag Under','data-drag-confirm '+(roll&&donors.some(p=>p.id===draft.pokemonId)?'':'disabled'),true)])});
  }
  document.addEventListener('click',async e=>{
    const b=e.target.closest?.('[data-drag-open],[data-drag-back],[data-drag-roll],[data-drag-donor],[data-drag-confirm],[data-odds-open],[data-odds-roll],[data-odds-confirm]');
    if (!b||b.disabled) return;
    const c=b.matches('[data-odds-open],[data-odds-roll],[data-odds-confirm]') || (draft?.houseOdds && b.hasAttribute('data-drag-back')) ? odds() : choice();
    if(!c)return;
    if(b.hasAttribute('data-odds-open')){
      draft={gameId:currentBackendGameId(),playerId:c.playerId,houseOdds:true,tokenId:c.tokenId,rollKey:c.rolls.length===1?c.rolls[0].key:''};
      liveRefereeSetScreen('play');
    } else if(b.hasAttribute('data-drag-open')) {
      draft={gameId:currentBackendGameId(),playerId:c.playerId,...(c.rolls.length===1?c.rolls[0]:{})};
      liveRefereeSetScreen('play');
    } else if(b.hasAttribute('data-drag-back')) draft=null;
    else if(!draft||draft.gameId!==currentBackendGameId()||draft.playerId!==c.playerId)return;
    else if(b.dataset.oddsRoll) Object.assign(draft,{tokenId:c.tokenId,rollKey:b.dataset.oddsRoll});
    else if(b.hasAttribute('data-odds-confirm')){
      b.disabled=true;
      const {rollKey}=draft,tokenId=b.dataset.oddsConfirm;
      if(await requestServerTeamChange('house-odds',c.playerId,'','',{rollKey,tokenId})) draft=null;
    }
    else if(b.hasAttribute('data-drag-roll')) draft={gameId:draft.gameId,playerId:draft.playerId,pokemonId:draft.pokemonId,...c.rolls[Number(b.dataset.dragRoll)]};
    else if(b.dataset.dragDonor) draft.pokemonId=b.dataset.dragDonor;
    else if(b.hasAttribute('data-drag-confirm')){
      b.disabled=true;
      const {momentumSpinId,sessionId,replacementId,actionId,rollId,spinStage,optionIndex,draftSourceId,draftModifierId,draftPlayerId,revision,pokemonId}=draft;
      if(await requestServerTeamChange('drag-under',c.playerId,'','',{momentumSpinId,sessionId,replacementId,actionId,rollId,spinStage,optionIndex,draftSourceId,draftModifierId,draftPlayerId,revision,pokemonId})) draft=null;
    }
    renderLiveRefereePanel();
  });
  globalThis.SagaDragUnderUI={rollLabel,launchButton:()=>(choice()?button('Drag Under','data-drag-open'):'')+(odds()?button('House Odds','data-odds-open'):''),
    isOpen:()=>Boolean(draft&&draft.playerId===(draft.houseOdds?odds():choice())?.playerId&&draft.gameId===currentBackendGameId()),render};
})();

(function(){
 'use strict';
 let draft={key:'',levelPokemonId:'',movePokemonId:'',move:'',search:''};
 function option(){const list=currentPrivateGameplayView()?.feedFlameOptions||[];return list.find(o=>o.playerId===state.activePlayerId)||list[0]||null;}
 function movePicker(selected){
  if(!selected)return '';
  const ready=pokemonBuildDataReady();
  if(!ready&&pokemonBuildDataRetryAt<=Date.now()){
    ensurePokemonBuildDataLoaded();
    return '<p role="status">Loading Egg Moves...</p>';
  }
  const entries=SagaBattleChoices.ranked(selected.moves,'move',selected);
  const order=draft.order||'best';
  if(order!=='best')entries.sort((a,b)=>SagaBattleChoices.compareMoves(a,b,order));
  const cards=entries.map(entry=>{
    const m=entry.row,match=(m.name+' '+m.type).toLowerCase(),chosen=draft.move===m.name;
    const hidden=!match.includes(draft.search.toLowerCase())||
      (ready&&draft.type&&teambuilderMoveData(m.name).type!==draft.type)||
      (ready&&draft.category&&teambuilderMoveData(m.name).category!==draft.category);
    return `<button type="button" class="bc-card live-referee-choice-button${chosen?' selected':''}"
      data-feed-move="${escapeHtml(m.name)}" data-feed-match="${escapeHtml(match)}" aria-pressed="${chosen}" ${hidden?'hidden':''}>
      ${BattleChoiceCards.content(entry)}</button>`;
  }).join('');
  return `<label>Find an Egg Move<input type="search" data-feed-search value="${escapeHtml(draft.search)}" placeholder="Move name or type"></label>
    ${BattleChoiceCards.moveTools(draft.category,order,draft.type)}
    <div class="surging-target-grid bc-training" data-applied-order="${escapeHtml(order)}">${cards}</div>`;
 }
 function render(){
  const o=option();if(!o)return '';
  const key=battleResultDraftKey(o.playerId);
  if(draft.key!==key)draft={key,levelPokemonId:'',movePokemonId:'',move:'',search:''};
  if(!o.pokemon.some(p=>p.pokemonId===draft.levelPokemonId))draft.levelPokemonId='';
  if(!o.pokemon.some(p=>p.pokemonId===draft.movePokemonId&&p.moves.length)){draft.movePokemonId='';draft.move='';}
  const selected=o.pokemon.find(p=>p.pokemonId===draft.movePokemonId);
  if(!selected?.moves.some(m=>m.name===draft.move))draft.move='';
  const roster=sortPokemonLikePlayerSheet(SagaTeamRuleContext.battleRoster(state,o.playerId).filter(p=>o.pokemon.some(r=>r.pokemonId===p.id)));
  const grid=field=>`<div class="surging-target-grid">${roster.filter(p=>field==='levelPokemonId'||o.pokemon.find(r=>r.pokemonId===p.id).moves.length).map(p=>`<button type="button" class="live-referee-choice-button${draft[field]===p.id?' selected':''}" data-feed-field="${field}" data-feed-pokemon="${escapeHtml(p.id)}" aria-pressed="${draft[field]===p.id}">${renderPokemonSpriteContent(p)}<strong>${escapeHtml(p.nickname||p.name)}</strong></button>`).join('')}</div>`;
  const hasMoves=o.pokemon.some(p=>p.moves.length),ready=(!o.pokemon.length||draft.levelPokemonId)&&(!hasMoves||draft.move);
  return liveRefereeGameScreenMarkup({situation:'Feed The Flame',detail:`${o.count} brought Pokémon held Flame Orbs caused by your Curses.`,
   body:liveRefereePickerScrollMarkup(`<h3>Gain +1 Level</h3>${o.pokemon.length?grid('levelPokemonId'):'<p>No eligible Fire- or Fighting-type recipient remains.</p>'}
    ${o.eggMove?`<h3>Learn an Egg Move</h3>${hasMoves?grid('movePokemonId'):'<p>No legal Egg Move reward is available.</p>'}`:''}
    ${movePicker(selected)}
    ${o.incinerate?`<div class="surging-selection"><strong>+${o.incinerate} Incinerate Token${o.incinerate===1?'':'s'}</strong><p>Included when you confirm your rewards.</p></div>`:''}`,'Feed The Flame rewards'),
   choices:liveRefereeNavActionsMarkup([`<span>${escapeHtml([draft.levelPokemonId?`${o.pokemon.find(p=>p.pokemonId===draft.levelPokemonId).name} +1 Level`:'',draft.move?`${selected.name}: ${draft.move}`:'',o.incinerate?`${o.incinerate} Incinerate`:''].filter(Boolean).join(' · '))}</span>`,liveRefereeChoiceButtonMarkup({label:'Receive rewards',attrs:`data-feed-confirm ${ready?'':'disabled'}`,variant:'primary'})])});
 }
 document.addEventListener('input',e=>{
  if(!e.target.matches?.('[data-feed-search]'))return;
  draft.search=e.target.value;
  const grid=e.target.closest('.live-referee-game-screen').querySelector('.bc-training');
  const tools=grid.previousElementSibling;
  draft.order=tools.querySelector('[data-bc-order]').value;
  draft.category=tools.querySelector('[data-bc-category]').value;
  draft.type=tools.querySelector('[data-bc-type]').value;
  BattleChoiceCards.filterTraining(grid,b=>b.dataset.feedMatch.includes(draft.search.toLowerCase()));
 });
 document.addEventListener('click',async e=>{
  const b=e.target.closest?.('[data-feed-pokemon],[data-feed-move],[data-feed-confirm]');if(!b||b.disabled)return;const o=option();if(!o)return;
  const scroll=document.querySelector('[data-feed-confirm]')?.closest('.live-referee-game-screen')?.querySelector('.live-referee-picker-scroll');
  const top=scroll?.scrollTop;
  if(b.dataset.feedPokemon){draft[b.dataset.feedField]=b.dataset.feedPokemon;if(b.dataset.feedField==='movePokemonId'){draft.move='';draft.search='';draft.category='';draft.order='best';}renderLiveRefereePanel();}
  else if(b.dataset.feedMove){draft.move=b.dataset.feedMove;renderLiveRefereePanel();}
  else{b.disabled=true;try{await requestServerTeamChange('feed-flame',o.playerId,'','',{levelPokemonId:draft.levelPokemonId,movePokemonId:draft.movePokemonId,move:draft.move});}finally{b.disabled=false;}return;}
  if(top!==undefined){const next=document.querySelector('.live-referee-picker-scroll');if(next)next.scrollTop=top;}
 });
 globalThis.SagaFeedFlameUI={option,render};
})();

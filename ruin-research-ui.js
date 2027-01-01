(function(){
  'use strict';
  let key='',levelId='',moveId='',move='';
  function option(){
    const options=currentPrivateGameplayView()?.ruinResearch||[];
    return options.find(o=>o.playerId===state.activePlayerId)||options[0];
  }
  function render(){
    const o=option();
    if(!o)return '';
    if(o.unavailable)return liveRefereeGameScreenMarkup({situation:'Ancient Power',detail:o.unavailable});
    const nextKey=JSON.stringify([currentBackendGameId(),state.series,state.gym,o]);
    if(nextKey!==key){key=nextKey;levelId='';moveId='';move='';}
    const learners=o.pokemon.filter(p=>p.moves.length);
    function recipients(list,selected){
      return '<option value="">Choose a Pokémon</option>'+list.map(p=>{
        const copies=o.pokemon.filter(r=>r.name===p.name);
        const name=copies.length>1?p.name+' (Copy '+(copies.indexOf(p)+1)+')':p.name;
        return '<option value="'+escapeHtml(p.id)+'"'+(p.id===selected?' selected':'')+'>'+escapeHtml(name)+'</option>';
      }).join('');
    }
    let body='<label>Gain +1 Level<select data-ruin-level>'+recipients(o.pokemon,levelId)+'</select></label>';
    if(learners.length){
      body+='<label>Learn a TM Move<select data-ruin-learner>'+recipients(learners,moveId)+'</select></label>';
      const learner=learners.find(p=>p.id===moveId);
      if(learner)body+='<label>TM Move<select data-ruin-move data-recipient-id="'+escapeHtml(learner.id)+'"><option value="">Choose a move</option>'+
        SagaBattleChoices.ordered(learner.moves,'move',learner).map(m=>'<option'+(move===m?' selected':'')+'>'+escapeHtml(m)+'</option>').join('')+'</select></label>'+BattleChoiceCards.browse('move');
    }
    const detail=o.shards?'Field Research awards '+o.shards+' Shards at Gym payment.':'Ancient Power rewards apply at Gym payment.';
    return liveRefereeGameScreenMarkup({situation:'Ancient Power',detail,
      body:liveRefereePickerScrollMarkup(body,'Ancient Power recipients'),choices:liveRefereeNavActionsMarkup([liveRefereeChoiceButtonMarkup({
        label:'Confirm rewards',variant:'primary',attrs:'data-ruin-confirm '+(!levelId||(learners.length&&!move)?'disabled':'')})])});
  }
  document.addEventListener('change',event=>{
    const field=event.target;
    if(field.matches('[data-ruin-level]'))levelId=field.value;
    else if(field.matches('[data-ruin-learner]')){moveId=field.value;move='';}
    else if(field.matches('[data-ruin-move]'))move=field.value;
    else return;
    renderLiveRefereePanel();
    const name=field.getAttributeNames().find(n=>n.startsWith('data-ruin-'));
    if(name)document.querySelector('['+name+']')?.focus({preventScroll:true});
  });
  document.addEventListener('click',async event=>{
    const button=event.target.closest?.('[data-ruin-confirm]'),o=option();
    if(!button||button.disabled||!o)return;
    button.disabled=true;
    try{await requestServerTeamChange('ruin-research',o.playerId,'','',{levelId,moveId,move});}
    finally{button.disabled=false;}
  });
  globalThis.SagaRuinResearch={option,render};
})();

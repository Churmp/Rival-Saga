(function(){
  'use strict';
  let key='',pokemonId='',reward='';
  function option(){
    const options=currentPrivateGameplayView()?.sageBlessing||[];
    return options.find(o=>o.playerId===state.activePlayerId)||options[0];
  }
  function render(){
    const o=option();
    if(!o)return '';
    if(o.unavailable)return liveRefereeGameScreenMarkup({situation:'Blessing',detail:o.unavailable});
    const nextKey=JSON.stringify([currentBackendGameId(),state.series,state.gym,o]);
    if(nextKey!==key){key=nextKey;pokemonId='';reward='';}
    const selected=o.pokemon.find(p=>p.id===pokemonId);
    let body='<label>Blessing recipient<select data-blessing-recipient><option value="">Choose a Pokémon</option>'+
      o.pokemon.map(p=>{
        const copies=o.pokemon.filter(r=>r.name===p.name);
        const name=copies.length>1?p.name+' (Copy '+(copies.indexOf(p)+1)+')':p.name;
        return '<option value="'+escapeHtml(p.id)+'"'+(selected===p?' selected':'')+'>'+escapeHtml(name)+' · '+p.count+'/3 → '+(p.count+1)+'/3</option>';
      }).join('')+'</select></label>';
    if(selected?.kind){
      body+=selected.options.length?'<label>'+selected.kind+'<select data-blessing-reward data-recipient-id="'+escapeHtml(selected.id)+'"><option value="">Choose a reward</option>'+
        SagaBattleChoices.ordered(selected.options,selected.kind==='Ability'?'ability':'move',selected).map(m=>'<option'+(reward===m?' selected':'')+'>'+escapeHtml(m)+'</option>').join('')+'</select></label>'+BattleChoiceCards.browse(selected.kind==='Ability'?'ability':'move'):
        '<p>No legal '+selected.kind+' is available.</p>';
    }
    return liveRefereeGameScreenMarkup({situation:o.intercession?'Intercession':'Blessing',detail:o.favor?'Divine Favor grants +1 Level with each Blessing, an Egg Move at two and an Ability at three.':'Choose one eligible Battle Party member.',
      body:liveRefereePickerScrollMarkup(body,'Blessing'),choices:liveRefereeNavActionsMarkup([liveRefereeChoiceButtonMarkup({
        label:o.intercession?'Grant Blessing':'Confirm Blessing',variant:'primary',attrs:'data-blessing-confirm '+(!selected||selected.options.length&&!reward?'disabled':'')})])});
  }
  document.addEventListener('change',event=>{
    const field=event.target;
    if(field.matches('[data-blessing-recipient]')){pokemonId=field.value;reward='';}
    else if(field.matches('[data-blessing-reward]'))reward=field.value;
    else return;
    renderLiveRefereePanel();
    document.querySelector(field.matches('[data-blessing-recipient]')?'[data-blessing-recipient]':'[data-blessing-reward]')?.focus({preventScroll:true});
  });
  document.addEventListener('click',async event=>{
    const button=event.target.closest?.('[data-blessing-confirm]'),o=option();
    if(!button||button.disabled||!o)return;
    button.disabled=true;
    try{await requestServerTeamChange(o.intercession?'sage-intercession':'sage-blessing',o.playerId,'','',{pokemonId,reward,...(o.intercession?{sourceId:o.sourceId}:{})});}
    finally{button.disabled=false;}
  });
  globalThis.SagaSageBlessing={option,render};
})();

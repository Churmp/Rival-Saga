(function(){
  'use strict';
  let opened='';
  const key=()=>JSON.stringify([currentBackendGameId(),state.series,state.gym,state.activePlayerId,backendSync.version]);
  const option=()=>currentPrivateGameplayView()?.abilityHex?.find(o=>o.playerId===state.activePlayerId);
  const isOpen=()=>opened===key()&&!!option();
  const button=()=>option()?liveRefereeChoiceButtonMarkup({label:'Ability Hex',attrs:'data-hex-open'}):'';
  const species=()=>Object.values(teambuilderDataSource().pokemon||{}).map(p=>p.displayName).filter(Boolean).sort((a,b)=>a.localeCompare(b));
  function fields(o){
    const list='hex-species-'+escapeHtml(o.playerId);
    const cards=o.materials.map((row,i,all)=>{
      const p=state.pokemonRecords.find(r=>r.id===row.id);
      const number=all.filter(m=>m.name===row.name).length>1?' · Copy '+all.slice(0,i+1).filter(m=>m.name===row.name).length:'';
      return '<label class="live-referee-choice-button"><input type="checkbox" data-hex-material value="'+escapeHtml(row.id)+'">'+
        renderPokemonSpriteContent(p||{name:row.name},{loading:i<8?'eager':'lazy'})+'<strong>'+escapeHtml(row.name+number)+'</strong></label>';
    }).join('');
    return '<label>Species<input type="search" data-hex-species list="'+list+'" autocomplete="off" placeholder="Search species"></label>'+
      '<datalist id="'+list+'">'+species().map(name=>'<option value="'+escapeHtml(name)+'"></option>').join('')+'</datalist>'+
      '<label>Required Ability<select data-hex-ability><option value="">Choose Ability</option>'+
      SagaBattleChoices.ordered(o.abilities,'ability').map(a=>'<option>'+escapeHtml(a)+'</option>').join('')+'</select></label>'+BattleChoiceCards.browse('ability')+
      (o.takeover?'<p>The original three Releases stay spent.</p>':'<p>Release three Ghost or Bug Pokémon. Rescue Shelter can stop the Curse. Completed Releases and this Gym’s use stay spent.</p>'+
      '<div class="surging-target-grid" tabindex="0" aria-label="Release candidates">'+cards+'</div>');
  }
  function values(panel){
    return {speciesName:panel.querySelector('[data-hex-species]').value.trim(),
      forcedAbility:panel.querySelector('[data-hex-ability]').value,
      materialIds:Array.from(panel.querySelectorAll('[data-hex-material]:checked'),el=>el.value)};
  }
  function render(){
    return liveRefereeGameScreenMarkup({className:'ability-hex-screen',situation:'Ability Hex',
      detail:'Every unprotected copy of this species must use the chosen Ability this Battle Phase.',
      body:liveRefereePickerScrollMarkup(fields(option()),'Species, Ability and Release cost'),
      choices:liveRefereeNavActionsMarkup([liveRefereeChoiceButtonMarkup({label:'Back',attrs:'data-hex-close'}),
        liveRefereeChoiceButtonMarkup({label:'Release 0/3',variant:'primary',attrs:'data-hex-confirm disabled'})])});
  }
  function refresh(e){
    if(!e.target.matches('[data-hex-species],[data-hex-ability],[data-hex-material]'))return;
    const panel=e.target.closest('[data-actor-panel],.ability-hex-screen');
    if(!panel)return;
    const choice=values(panel),count=choice.materialIds.length;
    const button=panel.querySelector('[data-hex-confirm],[data-actor-confirm]');
    const boxes=panel.querySelectorAll('[data-hex-material]');
    boxes.forEach(el=>el.disabled=!el.checked&&count===3);
    if(button.matches('[data-hex-confirm]'))button.textContent=count===3?'Release 3 and cast':'Release '+count+'/3';
    button.disabled=!!(boxes.length&&count!==3)||!choice.forcedAbility||!choice.speciesName;
  }
  document.addEventListener('input',refresh);
  document.addEventListener('change',refresh);
  document.addEventListener('click',async e=>{
    const b=e.target.closest?.('[data-hex-open],[data-hex-close],[data-hex-confirm]');
    if(!b||b.disabled)return;
    if(b.matches('[data-hex-open]')){
      opened=key();await ensurePokemonBuildDataLoaded();
    }else if(b.matches('[data-hex-confirm]')){
      if(!isOpen())return;
      b.disabled=true;
      try{
        if(await requestServerTeamChange('ability-hex',option().playerId,'','',values(b.closest('.ability-hex-screen'))))opened='';
      }finally{b.disabled=false;}
    }else opened='';
    renderLiveRefereePanel();
  });
  globalThis.SagaAbilityHex={button,fields,isOpen,render,values};
})();

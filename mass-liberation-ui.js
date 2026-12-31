(function () {
  'use strict';
  let opened = false, key = '', picks = [], pair = false, trainer = '';
  const model = () => currentPrivateGameplayView()?.massLiberation || {};
  const launcher = () => model().declarations?.find(row => row.playerId === state.activePlayerId) || model().declarations?.[0];
  const title = offer => offer.ability==='scrap-metal' ? (offer.overload?'Scrap Metal · Overload Loop':'Scrap Metal') : 'Mass Liberation';
  const button = () => launcher() ? liveRefereeChoiceButtonMarkup({label:title(launcher()),attrs:'data-mass-open'}) : '';
  function copyName(row,rows) {
    const copies=rows.filter(r=>r.trainerId===row.trainerId && r.name===row.name);
    return row.name+(copies.length>1?' · Copy '+(copies.indexOf(row)+1):'');
  }

  function render(event) {
    const payment = event && model().payment;
    const offer = event ? payment : launcher();
    if (!offer) return liveRefereeGameScreenMarkup({situation:'Mass Liberation',detail:'Waiting for the threatened Trainer to choose payment.'});
    const scrap = offer.ability==='scrap-metal';
    const nextKey = JSON.stringify([currentBackendGameId(),state.series,state.gym,offer.ability,offer.overload,offer.playerId,offer.activityId,offer.candidates,offer.count,offer.dirtyTricks,offer.fees]);
    const groups = [...new Set(offer.candidates.map(row => row.trainerId))];
    if (key !== nextKey) { key = nextKey; picks = []; pair = false; trainer = groups[0]; }
    const selected=picks.map(id=>offer.candidates.find(r=>r.pokemonId===id));
    const tabs=payment?'':'<div class="release-trainers" role="group" aria-label="Trainers">'+groups.map(id=>{
      const count=selected.filter(row=>row.trainerId===id).length;
      const owner=state.players.find(p=>p.id===id);
      const name=offer.candidates.find(row=>row.trainerId===id).trainerName;
      return '<button type="button" data-mass-trainer="'+escapeHtml(id)+'" aria-pressed="'+(trainer===id)+'">'+
        liveRefereePlayerAvatarMarkup(owner)+'<span>'+escapeHtml(name)+'<small>'+
        (count?count+' selected':offer.candidates.filter(r=>r.trainerId===id).length+' eligible')+'</small></span></button>';
    }).join('')+'</div>';
    const rows=offer.candidates.filter(row=>row.trainerId===trainer);
    const count=selected.filter(row=>row.trainerId===trainer).length;
    const cards='<div class="release-pool" role="group" aria-label="Pokémon">'+rows.map((row,index)=>{
      const picked=picks.includes(row.pokemonId);
      const disabled=!picked&&!payment&&(scrap?pair&&picks.length===2:count>=2);
      const pokemon=findPokemonRecord(row.pokemonId)||{name:row.name};
      return `<button type="button" class="release-candidate" data-mass-pick="${escapeHtml(row.pokemonId)}"
        aria-pressed="${picked}" ${disabled?'disabled':''}>
        ${renderPokemonSpriteContent(pokemon,{loading:index<8?'eager':'lazy'})}
        <strong>${escapeHtml(copyName(row,rows))}</strong>
        <small>${payment?(picked?'Keep · $'+offer.price.toLocaleString('en-US'):'At risk'):picked?'Selected':disabled?'Limit reached':'Select'}</small></button>`;
    }).join('')+'</div>';
    const buttons = [];
    const owners=[...new Set(selected.map(row=>row.trainerId))];
    const status=payment?picks.length+' of '+offer.count+' to keep':scrap?picks.length+' of '+(pair?2:1)+' selected':
      picks.length+' selected · '+owners.length+(owners.length===1?' Trainer':' Trainers');
    const summary='<div class="release-summary" aria-live="polite"><strong>'+escapeHtml(status)+'</strong>'+
      selected.map(row=>{
        const name=(payment?'':row.trainerName+' · ')+copyName(row,offer.candidates);
        return '<button type="button" data-mass-remove="'+escapeHtml(row.pokemonId)+'" aria-label="Remove '+escapeHtml(name)+'">'+
          escapeHtml(name)+' <span aria-hidden="true">×</span></button>';
      }).join('')+'</div>';
    if(scrap && picks.length){
      if(offer.dirtyTricks)buttons.push(liveRefereeChoiceButtonMarkup({label:pair?'Single target':'Dirty Tricks · +1 target for 2 Infamy',attrs:'data-mass-pair'}));
    }
    const fee=payment?0:scrap?owners.reduce((sum,id)=>sum+(offer.fees?.[id]||0),0)
      :localPaydayCharges(offer.playerId,owners).reduce((sum,row)=>sum+row.amount,0);
    const affordable=!fee||state.players.find(p=>p.id===offer.playerId).balance>=fee;
    const confirm=(affordable?(pair?'Confirm':scrap?'Declare Scrap Metal':'Declare Mass Liberation'):'Insufficient cash')+(pair?' · 2 Infamy':'')+(fee?' · $'+fee.toLocaleString()+' Payday':'');
    if(payment && offer.count===2 && !picks.length)
      buttons.push(liveRefereeChoiceButtonMarkup({label:'Select both',attrs:'data-mass-both'}));
    if (!payment) buttons.push(liveRefereeChoiceButtonMarkup({label:'Back',attrs:'data-mass-close'}));
    buttons.push(liveRefereeChoiceButtonMarkup({label:payment?(picks.length?'Pay $'+(offer.price*picks.length).toLocaleString():'Pass payment'):confirm,
      attrs:'data-mass-confirm',disabled:!payment&&(!picks.length||pair&&picks.length!==2||!affordable),variant:'primary'}));
    const detail=payment?'Choose up to '+offer.count+' to keep for $'+offer.price.toLocaleString('en-US')+' each. Unpaid Pokémon face release after protection checks.':
      scrap?(pair?'Choose two Steel types':'Choose one Steel type')+' brought to battle. If at least one is released, gain $3,000 and one Iron Ball Curse.':
      'Target up to two active Pokémon per rival for release. Rivals can pay you $3,000 each to keep them before protection checks.';
    return liveRefereeGameScreenMarkup({className:'mass-screen',situation:payment?'Mass Liberation · Save your Pokémon':title(offer),detail,
      body:'<div class="release-workspace">'+liveRefereePickerScrollMarkup(tabs+cards,payment?'Choose Pokémon to keep':'Release targets')+summary+'</div>',
      choices:liveRefereeNavActionsMarkup(buttons)});
  }
  document.addEventListener('click',async event => {
    const el = event.target.closest?.('[data-mass-open],[data-mass-close],[data-mass-pick],[data-mass-remove],[data-mass-confirm],[data-mass-pair],[data-mass-trainer],[data-mass-both]');
    if (!el || el.disabled) return;
    if (el.hasAttribute('data-mass-open') || el.hasAttribute('data-mass-close')) {
      opened = el.hasAttribute('data-mass-open'); key = ''; liveRefereeSetScreen('play'); renderLiveRefereePanel(); return;
    }
    if (el.dataset.massTrainer) {
      if(trainer!==el.dataset.massTrainer&&!pair&&launcher()?.ability==='scrap-metal')picks=[];
      trainer=el.dataset.massTrainer;
      renderLiveRefereePanel(); return;
    }
    if (el.hasAttribute('data-mass-pair')) {
      pair=!pair;
      if(!pair){
        picks=picks.slice(0,1);
        trainer=launcher().candidates.find(row=>row.pokemonId===picks[0]).trainerId;
      }
      renderLiveRefereePanel(); return;
    }
    if (el.hasAttribute('data-mass-both')) {
      const payment=model().payment;
      if(payment?.count===2)picks=[...payment.pokemonIds];
      renderLiveRefereePanel(); return;
    }
    if (el.dataset.massPick || el.dataset.massRemove) {
      const id = el.dataset.massPick || el.dataset.massRemove;
      const single=model().payment?.count===1 || (!pair&&launcher()?.ability==='scrap-metal');
      picks = picks.includes(id) ? picks.filter(value => value !== id) : single ? [id] : [...picks,id];
      if(!picks.length)pair=false;
      const scroll=el.closest('.mass-screen').querySelector('.live-referee-picker-scroll').scrollTop;
      renderLiveRefereePanel();
      const panel=document.querySelector('.mass-screen');
      if(panel){
        panel.querySelector('.live-referee-picker-scroll').scrollTop=scroll;
        const focus=Array.from(panel.querySelectorAll('[data-mass-pick]')).find(b=>b.dataset.massPick===id);
        (focus || panel.querySelector('[data-mass-remove],[data-mass-trainer][aria-pressed=true]'))?.focus({preventScroll:true});
      }
      return;
    }
    const payment = model().payment, offer = payment || launcher();
    if (!offer) return;
    el.disabled = true;
    try {
      if (await requestServerTeamChange(payment?'mass-liberation-payment':offer.ability || 'mass-liberation',offer.playerId,'','',
        {pokemonIds:picks,...(pair?{dirtyTricks:true}:{}),...(payment?{activityId:payment.activityId}:{})})) {
        opened = false; key = ''; renderLiveRefereePanel();
      }
    } finally {el.disabled = false;}
  });
  globalThis.SagaMassLiberationUI = {button,render,copyName,isOpen:() => opened && !!launcher()};
})();

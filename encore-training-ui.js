(function(){
  'use strict';
  const option=()=>{
    const rows=currentPrivateGameplayView()?.encoreTraining||[];
    return rows.find(r=>r.playerId===state.activePlayerId)||rows[0];
  };
  let key='',recipient='';
  const options=names=>names.map(n=>'<option>'+escapeHtml(n)+'</option>').join('');
  function rewardFields(o,p,prefix=''){
    const moves=p&&p.learned.length<2?o.moves.filter(m=>!p.learned.includes(m)):[];
    return p?'<label>Sound move used in battle<select data-'+prefix+'encore-used><option value="">Choose move used</option>'+options(SagaBattleChoices.ordered(o.moves,'move',p))+'</select></label>'+
      '<label>Permanent reward<select data-'+prefix+'encore-reward><option value="">Choose reward</option><optgroup label="Ability">'+options(SagaBattleChoices.ordered(o.abilities,'ability'))+'</optgroup>'+
      (moves.length?'<optgroup label="Sound move">'+options(SagaBattleChoices.ordered(moves,'move',p))+'</optgroup>':'')+'</select></label>':'';
  }
  function render(){
    const o=option();
    if(!o)return '';
    const identity=JSON.stringify([currentBackendGameId(),o.playerId,o.instanceId,o.sourceId]);
    if(key!==identity){key=identity;recipient='';}
    const p=o.recipients.find(r=>r.id===recipient);
    const cards=o.recipients.map((r,i)=>{
      const copies=o.recipients.slice(0,i+1).filter(x=>x.name===r.name).length;
      const label=o.recipients.filter(x=>x.name===r.name).length>1?r.name+' (Copy '+copies+')':r.name;
      return liveRefereeChoiceButtonMarkup({label,attrs:'data-encore-recipient="'+escapeHtml(r.id)+'" aria-pressed="'+(p===r)+'"',variant:p===r?'primary':''});
    });
    const otherUsers=p&&o.rookie?o.recipients.filter(r=>r!==p).map(r=>{
      const confirmed=o.confirmed.includes(r.id);
      return '<label><input type="checkbox" data-encore-other value="'+escapeHtml(r.id)+'"'+(confirmed?' checked disabled':'')+'>'+escapeHtml(r.name)+(confirmed?' · Confirmed KO':'')+'</label>';
    }):[];
    const selects=rewardFields(o,p)+(otherUsers.length?'<fieldset><legend>Who else used a Sound move?</legend><div class="surging-target-grid">'+otherUsers.join('')+'</div></fieldset>':'');
    return liveRefereeGameScreenMarkup({situation:'Encore Training',detail:'Choose the party member that used a Sound move.',
      body:liveRefereePickerScrollMarkup('<div class="surging-target-grid">'+cards.join('')+'</div>'+selects,'Encore Training'),
      choices:liveRefereeNavActionsMarkup([liveRefereeChoiceButtonMarkup({label:'Train Pokémon',attrs:'data-encore-confirm disabled',variant:'primary'}),
        liveRefereeChoiceButtonMarkup({label:'Pass',attrs:'data-encore-pass'})])});
  }
  document.addEventListener('change',e=>{
    if(!e.target.matches?.('[data-encore-used],[data-encore-reward]'))return;
    document.querySelector('[data-encore-confirm]').disabled=!(document.querySelector('[data-encore-used]').value&&document.querySelector('[data-encore-reward]').value);
  });
  document.addEventListener('click',async e=>{
    const b=e.target.closest?.('[data-encore-recipient],[data-encore-confirm],[data-encore-pass]');
    if(!b||b.disabled)return;
    if(b.dataset.encoreRecipient){recipient=b.dataset.encoreRecipient;renderLiveRefereePanel();return;}
    const o=option();if(!o)return;
    const skip=b.hasAttribute('data-encore-pass');
    const reward=skip?'':document.querySelector('[data-encore-reward]').value;
    b.disabled=true;
    try{await requestServerTeamChange('encore-training',o.playerId,'','',{pokemonId:skip?'':recipient,
      otherSoundUsers:skip?[]:Array.from(document.querySelectorAll('[data-encore-other]:checked:not(:disabled)'),el=>el.value),
      rewardKind:skip?'pass':o.abilities.includes(reward)?'ability':'move',usedMove:skip?'':document.querySelector('[data-encore-used]').value,reward});}
    finally{b.disabled=false;}
  });
  globalThis.SagaEncoreTraining={option,render,rewardFields};
})();

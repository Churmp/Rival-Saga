(function(){
  'use strict';
  let draftKey='',hits=[],dismissed='';
  function currentReport(){
    const view=currentPrivateGameplayView()?.soundKoReport;
    const choice=view?.choices?.find(r=>r.playerId===state.activePlayerId)||view?.choices?.[0];
    return choice||view?.review?.find(r=>r.id!==dismissed);
  }
  // The Agenda recognizes host review separately from a Trainer's own form.
  function option(){
    const row=currentReport();
    return row?.status==='pending'?{report:row}:row;
  }
  function render(){
    const o=currentReport();if(!o)return '';
    const key=JSON.stringify([currentBackendGameId(),state.series,state.gym,o]);
    if(draftKey!==key){draftKey=key;hits=[];}
    const button=(label,attrs)=>liveRefereeChoiceButtonMarkup({label,attrs});
    if(o.status==='pending')return liveRefereeGameScreenMarkup({situation:'Sound KO Silence · Host review',
      detail:'Confirm the knockouts to resolve protection. Silence lasts one Gym. The locked teams keep their battle sets.',body:liveRefereePickerScrollMarkup(
        o.hits.map(h=>'<p>'+escapeHtml(h.attackerName)+' · '+escapeHtml(h.move)+' → '+escapeHtml(h.targetName)+'</p>').join(''),'Reported knockouts'),
      choices:liveRefereeNavActionsMarkup([button('Confirm knockouts','data-sound-ko-confirm'),button('Return for correction','data-sound-ko-return'),button('Review later','data-sound-ko-close')])});
    const labels=rows=>rows.map((r,i)=>'<option value="'+escapeHtml(r.id)+'">'+escapeHtml(r.name)+
      (rows.filter(x=>x.name===r.name).length>1?' (Copy '+rows.slice(0,i+1).filter(x=>x.name===r.name).length+')':'')+'</option>').join('');
    const body=o.battles.map(b=>{
      const targets=b.targets.filter(t=>!hits.some(h=>h.battleId===b.id&&h.targetId===t.id));
      const attackers=b.attackers.filter(a=>hits.filter(h=>h.battleId===b.id&&h.attackerId===a.id).length<a.kos);
      const choices=attackers.length&&targets.length?'<label>Attacker<select data-sound-attacker>'+labels(attackers)+'</select></label>'+
        '<label>Sound move<select data-sound-move><option value="">Choose move</option>'+SagaBattleChoices.ordered(o.moves,'move').map(m=>'<option>'+escapeHtml(m)+'</option>').join('')+'</select></label>'+BattleChoiceCards.browse('move')+
        '<label>Knocked out<select data-sound-target>'+labels(targets)+'</select></label>'+button('Add knockout','data-sound-add'):'';
      return '<section data-sound-battle="'+escapeHtml(b.id)+'"><strong>Battle against '+escapeHtml(livePlayerName(b.opponentId,'opponent'))+'</strong>'+choices+
        hits.filter(h=>h.battleId===b.id).map(h=>button(h.move+' → '+b.targets.find(t=>t.id===h.targetId).name+' · Remove','data-sound-remove="'+hits.indexOf(h)+'"')).join('')+'</section>';
    }).join('');
    return liveRefereeGameScreenMarkup({situation:'Sound KO Silence',detail:'Report knockouts caused by your Sound moves for host review.',
      body:liveRefereePickerScrollMarkup(body,'Sound knockouts'),choices:liveRefereeNavActionsMarkup([button(hits.length?'Submit report':'Report no Sound knockouts','data-sound-submit')])});
  }
  document.addEventListener('click',async e=>{
    const b=e.target.closest?.('[data-sound-add],[data-sound-remove],[data-sound-submit],[data-sound-ko-return],[data-sound-ko-confirm],[data-sound-ko-close]');
    if(!b||b.disabled)return;
    const o=currentReport();if(!o)return;
    if(b.hasAttribute('data-sound-ko-close')){dismissed=o.id;renderLiveRefereePanel();return;}
    if(b.hasAttribute('data-sound-add')){
      const section=b.closest('[data-sound-battle]'),move=section.querySelector('[data-sound-move]');
      if(!move.value){move.focus();return;}
      hits.push({battleId:section.dataset.soundBattle,attackerId:section.querySelector('[data-sound-attacker]').value,move:move.value,targetId:section.querySelector('[data-sound-target]').value});
      renderLiveRefereePanel();return;
    }
    if(b.hasAttribute('data-sound-remove')){hits.splice(Number(b.dataset.soundRemove),1);renderLiveRefereePanel();return;}
    b.disabled=true;
    try{await requestServerTeamChange('sound-ko-report',o.playerId,'','',o.status==='pending'?{choice:b.hasAttribute('data-sound-ko-confirm')?'confirm':'return',reportId:o.id}:{choice:'report',hits});}
    finally{b.disabled=false;}
  });
  globalThis.SagaSoundKoReport={option,render};
})();

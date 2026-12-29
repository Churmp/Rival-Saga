(function(){
  'use strict';
  let windowId='',choices=[];
  const option=()=>currentPrivateGameplayView()?.martyrdom;
  function render(){
    const o=option();
    if(!o)return '';
    if(o.waiting)return liveRefereeGameScreenMarkup({situation:'End of Sabotage',detail:'Waiting for Sage to decide Martyrdom.'});
    if(windowId!==o.windowId){
      windowId=o.windowId;
      choices=o.rows.map(()=>'');
    }
    const used=new Set(o.rows.map((r,i)=>r.targets.find(t=>t.id===choices[i])?.slot).filter(Boolean));
    let ready=true;
    const firstExchange=o.rows.findIndex(r=>r.exchange);
    const body=o.rows.map((row,i)=>{
      if(row.exchange){
        const note=i===firstExchange?'<strong>Prop Juggle</strong><p>Restore both held Item slots without absorbing the exchange.</p>':'';
        return note+'<p>'+escapeHtml(row.owner)+' pays $2,000</p>';
      }
      const title=escapeHtml(row.name)+' · '+escapeHtml(row.owner)+(row.recipient?' / '+escapeHtml(row.recipient):'');
      const options=row.targets.filter(t=>!used.has(t.slot)||t.id===choices[i]);
      let action='';
      if(!row.recipient)action='<p>Transfers to Sage</p>';
      else if(!options.length)action='<p>No legal recipient. Remove this effect.</p>';
      else{
        if(!choices[i])ready=false;
        action='<select aria-label="Absorb '+escapeHtml(row.name)+'" data-martyr-target="'+i+'"><option value="">Choose a Pokémon</option>'+
          options.map(t=>{
            const copies=row.targets.filter(c=>c.name===t.name);
            const name=t.name+(copies.length>1?' (Copy '+(copies.indexOf(t)+1)+')':'');
            return '<option value="'+escapeHtml(t.id)+'"'+(choices[i]===t.id?' selected':'')+'>'+escapeHtml(name)+'</option>';
          }).join('')+'</select>';
      }
      return '<label>'+title+' · $2,000'+action+'</label>';
    }).join('');
    const pay=formatMoney(2000*o.rows.length);
    const absorption=o.rows.some(r=>!r.exchange)?' Absorb each legal effect without protection.':'';
    return liveRefereeGameScreenMarkup({situation:'Martyrdom',detail:'Cleanse every listed effect for '+pay+'.'+absorption+' Give up Sage. You cannot roll or obtain a primary Class through the end of the next Gym. You can keep or gain secondary Classes.',
      body:liveRefereePickerScrollMarkup(body,'Effects to remove'),
      choices:liveRefereeNavActionsMarkup([
        liveRefereeChoiceButtonMarkup({label:'Pass',attrs:'data-martyr-choice="pass"'}),
        liveRefereeChoiceButtonMarkup({label:'Confirm sacrifice',variant:'primary',attrs:'data-martyr-choice="use" '+(ready?'':'disabled')})
      ])});
  }
  document.addEventListener('change',event=>{
    const field=event.target;
    if(!field.matches('[data-martyr-target]'))return;
    choices[Number(field.dataset.martyrTarget)]=field.value;
    renderLiveRefereePanel();
    document.querySelector('[data-martyr-target="'+field.dataset.martyrTarget+'"]')?.focus({preventScroll:true});
  });
  document.addEventListener('click',async event=>{
    const button=event.target.closest?.('[data-martyr-choice]');
    if(!button||button.disabled)return;
    const o=option(),activate=button.dataset.martyrChoice==='use';
    if(!o||o.waiting||o.windowId!==windowId)return;
    button.disabled=true;
    try{await requestServerTeamChange('martyrdom',o.playerId,'',windowId,{activate,choices:activate?[...choices]:[]});}
    finally{button.disabled=false;}
  });
  globalThis.SagaMartyrdom={option,render};
})();

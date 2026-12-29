(function(){
 'use strict';
 let draft={key:'',ids:[],search:''};
 function option(){
  const view=currentPrivateGameplayView()?.burnPayout,report=view?.reports?.find(r=>r.canConfirm);
  return report?{report}:view?.choices?.length?{choice:view.choices.find(r=>r.playerId===state.activePlayerId)||view.choices[0]}:null;
 }
 function render(){
  const o=option();if(!o)return '';
  if(o.report){const r=o.report;return liveRefereeGameScreenMarkup({situation:'Confirm Burn Payout',detail:livePlayerName(r.playerId)+' reported '+r.targets.length+' unique species burned across this Battle Phase.',
   body:liveRefereePickerScrollMarkup(`<div class="surging-selection">${r.targets.map(t=>`<p>${escapeHtml(t.name)}</p>`).join('')||'<p>No burns reported.</p>'}</div><p>Base reward: $${formatMoney(r.grossAmount)}. Normal income adjustments apply.</p>`,'Reported species'),
   choices:liveRefereeNavActionsMarkup([liveRefereeChoiceButtonMarkup({label:'Return for correction',attrs:'data-burn-submit="return"'}),liveRefereeChoiceButtonMarkup({label:'Confirm payout',attrs:'data-burn-submit="confirm"',variant:'primary'})])});}
  const c=o.choice,key=battleResultDraftKey(c.playerId);
  if(draft.key!==key)draft={key,ids:[],search:''};draft.ids=draft.ids.filter(id=>c.targets.some(t=>t.speciesKey===id));
  return liveRefereeGameScreenMarkup({situation:'Burn Payout',detail:'Select the species burned in any battle this Gym, including your own Pokémon. Each species counts once across the league; the host confirms your report.',
   body:liveRefereePickerScrollMarkup(`<label>Find species<input type="search" data-burn-search value="${escapeHtml(draft.search)}" placeholder="Species name"></label><div class="surging-target-grid">${c.targets.map(t=>`<button type="button" class="live-referee-choice-button${draft.ids.includes(t.speciesKey)?' selected':''}" data-burn-species="${escapeHtml(t.speciesKey)}" data-burn-match="${escapeHtml(t.name.toLowerCase())}" aria-pressed="${draft.ids.includes(t.speciesKey)}" ${t.name.toLowerCase().includes(draft.search.toLowerCase())?'':'hidden'}>${renderPokemonSpriteContent({name:t.name})}<strong>${escapeHtml(t.name)}</strong></button>`).join('')}</div>`,'Burned species'),
   choices:liveRefereeNavActionsMarkup([`<span>${draft.ids.length} species selected · $${formatMoney(draft.ids.length*200)} base reward</span>`,liveRefereeChoiceButtonMarkup({label:draft.ids.length?'Submit report':'Report no burns',attrs:'data-burn-submit="report"',variant:'primary'})])});
 }
 document.addEventListener('input',e=>{if(!e.target.matches?.('[data-burn-search]'))return;draft.search=e.target.value;document.querySelectorAll('[data-burn-match]').forEach(b=>b.hidden=!b.dataset.burnMatch.includes(draft.search.toLowerCase()));});
 document.addEventListener('click',async e=>{
  const b=e.target.closest?.('[data-burn-species],[data-burn-submit]');if(!b||b.disabled)return;const o=option();if(!o)return;
  if(b.dataset.burnSpecies){const id=b.dataset.burnSpecies;draft.ids=draft.ids.includes(id)?draft.ids.filter(x=>x!==id):[...draft.ids,id];renderLiveRefereePanel();return;}
  b.disabled=true;try{await requestServerTeamChange('burn-payout',(o.report||o.choice).playerId,'','',{choice:b.dataset.burnSubmit,reportId:o.report?.id,speciesKeys:draft.ids});}finally{b.disabled=false;}
 });
 globalThis.SagaBurnPayoutUI={option,render};
})();

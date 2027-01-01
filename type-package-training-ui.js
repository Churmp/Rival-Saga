(function() {
  'use strict';
  const pendingPurchases=new Set();
  const rememberedDrafts=new Map();
  const choices = () => currentPrivateGameplayView()?.typePackageTraining || [];
  const valueOption = (value,label) => '<option value="'+escapeHtml(value)+'">'+escapeHtml(label)+'</option>';
  function monOptions(rows, all) {
    return rows.map(p=>valueOption(p.id,SagaTemporaryActionOptions.pokemonLabel(p,all))).join('');
  }
  function render(player) {
    return choices().filter(o=>o.playerId===player?.id).map(o=>{
      const context=JSON.stringify([currentBackendGameId(),activeSiteProfileId(),player.id,state.series,state.gym,o.acquisitionId]);
      return '<details class="live-referee-effect-card action-visit-feature" data-package-training="'+escapeHtml(o.acquisitionId)+'" data-training-player="'+escapeHtml(player.id)+'" data-training-context="'+escapeHtml(context)+'"><summary><strong>'+
        escapeHtml(o.className)+' · Type Package training</strong></summary><form><p>Release two '+escapeHtml(o.primary)+'- or '+escapeHtml(o.secondary)+
        '-type Pokémon to teach one permanent move or Ability.</p><label>Recipient<select required name="recipient"><option value="">Choose a Pokémon</option>'+
        monOptions(o.recipients,o.recipients)+'</select></label><label>First release<select required name="first"></select></label>'+
        '<label>Second release<select required name="second"></select></label><label>Training<select required name="trait"></select></label>'+BattleChoiceCards.browse('mixed')+
        '<button type="submit" class="primary-button" disabled>Release and train</button></form></details>';
    }).join('');
  }
  function fill(select,placeholder,options) {
    const markup=valueOption('',placeholder)+options;
    if(select._packageOptions===markup)return select;
    const previous=select.value, next=document.createElement('select');
    next.name=select.name;next.required=true;
    next.innerHTML=markup;next._packageOptions=markup;
    if([...next.options].some(o=>o.value===previous))next.value=previous;
    if(select.nextElementSibling?.matches('.action-choice-picker'))select.nextElementSibling.remove();
    select.replaceWith(next);
    return next;
  }
  function restoreSelection(select,value) {
    if(value!==undefined)select.value=[...select.options].some(option=>option.value===value)?value:'';
  }
  function refresh(form,offer,draft) {
    const {recipient}=form.elements;
    restoreSelection(recipient,draft?.recipient);
    const target=offer.recipients.find(p=>p.id===recipient.value);
    const eligible=offer.materials.filter(p=>p.id!==target?.id);
    const first=fill(form.elements.first,'Choose first material',monOptions(eligible,offer.recipients));
    restoreSelection(first,draft?.first);
    const second=fill(form.elements.second,'Choose second material',monOptions(eligible.filter(p=>p.id!==first.value),offer.recipients));
    restoreSelection(second,draft?.second);
    const group=(label,rows)=>'<optgroup label="'+escapeHtml(label)+'">'+rows.map(([source,name,id])=>
      '<option data-battle-kind="'+(source==='move'?'move':'ability')+'" data-battle-name="'+escapeHtml(name)+'" value="'+
      escapeHtml(JSON.stringify([source,name,id]))+'">'+escapeHtml(source==='move'?name:name+' · '+label)+'</option>').join('')+'</optgroup>';
    let options=group(offer.primary+' moves',SagaBattleChoices.ordered(offer.moves,'move',target).map(m=>['move',m]))+
      group('Class Ability list',SagaBattleChoices.ordered(offer.listed,'ability').map(a=>['listed',a]));
    for(const p of eligible.filter(p=>[first.value,second.value].includes(p.id)))
      options+=group('Inherit from '+SagaTemporaryActionOptions.pokemonLabel(p,offer.recipients),SagaBattleChoices.ordered(p.abilities,'ability').map(a=>['donor',a,p.id]));
    const trait=fill(form.elements.trait,'Choose a move or Ability',options);
    trait.dataset.recipientId=recipient.value;
    restoreSelection(trait,draft?.trait);
    const button=form.querySelector('button[type=submit]');
    const pending=pendingPurchases.has(form.closest('[data-training-context]').dataset.trainingContext);
    button.dataset.price=target?.price ?? '';
    button.textContent=pending?'Submitting training…':target?'Release both and train · $'+target.price.toLocaleString('en-US'):'Release and train';
    const balance=state.players.find(p=>p.id===offer.playerId)?.balance;
    button.disabled=pending||!(target&&balance>=target.price&&first.value&&second.value&&trait.value);
    enhanceActionChoiceGrids(form);
  }
  function offerFor(form) {
    const parent=form?.closest('[data-package-training]');
    if(!parent||getCurrentLivePrompt().pendingEvent)return;
    const player=liveRefereeControlledPlayer();
    return player&&currentProfileCanControlPlayer(player)&&parent.dataset.trainingPlayer===player.id
      && choices().find(o=>o.acquisitionId===parent.dataset.packageTraining && o.playerId===player.id);
  }
  document.addEventListener('change',e=>{
    const form=e.target.closest('form'),offer=offerFor(form);
    if(offer)refresh(form,offer);
  });
  document.addEventListener('submit',async e=>{
    const form=e.target,offer=offerFor(form);
    if(!offer)return;
    e.preventDefault();
    const button=form.querySelector('button[type=submit]');
    const context=form.closest('[data-training-context]').dataset.trainingContext;
    if(button.disabled||pendingPurchases.has(context))return;
    const {recipient,first,second,trait}=form.elements;
    const [source,name,donorId]=JSON.parse(trait.value);
    pendingPurchases.add(context);
    button.disabled=true;
    button.textContent='Submitting training…';
    try {
      await requestServerTeamChange('type-package-training',offer.playerId,'','',{acquisitionId:offer.acquisitionId,
        recipientId:recipient.value,expectedPrice:Number(button.dataset.price),materialIds:[first.value,second.value],source,trait:name,...(donorId?{donorId}:{})});
    } finally {
      pendingPurchases.delete(context);
      const panel=[...document.querySelectorAll('[data-training-context]')].find(p=>p.dataset.trainingContext===context);
      const currentForm=panel?.querySelector('form'),currentOffer=offerFor(currentForm);
      if(currentOffer)refresh(currentForm,currentOffer);
    }
  });
  function capture(board) {
    if(rememberedDrafts.size>30)rememberedDrafts.clear();
    for(const panel of board.querySelectorAll('[data-training-context]')) {
      const fields=panel.querySelector('form').elements;
      rememberedDrafts.set(panel.dataset.trainingContext,{open:panel.open,recipient:fields.recipient.value,
        first:fields.first.value,second:fields.second.value,trait:fields.trait.value});
    }
    return rememberedDrafts;
  }
  function restore(board,drafts) {
    for(const panel of board.querySelectorAll('[data-training-context]')) {
      const form=panel.querySelector('form'),offer=offerFor(form),draft=drafts.get(panel.dataset.trainingContext);
      if(!offer)continue;
      panel.open=!!draft?.open;
      refresh(form,offer,draft);
    }
  }
  globalThis.SagaTypePackageTrainingUI={render,capture,restore};
})();

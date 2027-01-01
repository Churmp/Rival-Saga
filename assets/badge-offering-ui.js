// Owner-only Team Builder controls for Dragon Tamer.
(() => {
  'use strict';
  const panel=document.getElementById('badgeOfferingPanel');
  function markup(){
    const player=activePlayer();
    if(!player||!currentProfileCanControlPlayer(player)||!SagaBattlePerkChoices.teamBuilding(state,player.id))return '';
    const used=SagaTeamFormRules.badgeOffering(state,player.id);
    const option=currentPrivateGameplayView()?.badgeOfferingOptions?.find(row=>row.playerId===player.id);
    if(!used&&!option)return '';
    const build=existingTeamBuildDraftForPlayer(player.id);
    const dragons=[];
    build?.slots?.slice(0,battleTeamSlotCount(player.id)).forEach((slot,index)=>{
      const pokemon=slot.pokemonRecordId&&teambuilderPokemonForSlot(slot);
      if(!pokemon||pokemon.trainerId!==player.id)return;
      const name=teambuilderSelectedBattleSpecies(slot,pokemon);
      if(getPokemonTypes(name).includes('Dragon'))dragons.push({name,index,id:pokemon.id});
    });
    if(used){
      const active=dragons.some(d=>d.index===used.slotIndex);
      return ClassScenes.scene('offering','Badge Offering','Slot '+(used.slotIndex+1)+(active?' · +3 tiers':' · Inactive'),`
        <p>${active?'Dragon support active · +3 tiers':'No boost without a Dragon in this slot.'} You spent 1 Badge and will earn no Badges from this Gym’s results.</p>`);
    }
    const buttons=dragons.map(d=>`<button type="button" class="buy-button token-choice-card"
      data-badge-slot="${d.index}" data-badge-owner="${escapeHtml(player.id)}" data-badge-build="${escapeHtml(build.id)}" data-badge-mon="${escapeHtml(d.id)}">
      ${ClassScenes.sprite(d.name)}<strong>Slot ${d.index+1} · ${escapeHtml(d.name)}</strong><small>Spend 1 Badge · +3 tiers</small></button>`).join('');
    return ClassScenes.scene('offering','Badge Offering',option.ordinary+' ordinary Badge'+(option.ordinary===1?'':'s'),`
      <p>Permanently spend 1 Badge for +3 tiers on one slot this Gym. Keep a Dragon there to retain the boost. You’ll earn no Badges from Gym completion or battle results.</p>
      ${!option.ordinary?'<strong>You need an ordinary Badge.</strong>':buttons?'<div class="token-choice-grid">'+buttons+'</div>':'<strong>Add a Dragon to your party to choose a slot.</strong>'}`);
  }
  // The party summary is replaced after a draft edit or a change of Trainer.
  new MutationObserver(()=>{
    const html=markup();
    const owner=activePlayer()?.id;
    if(html===panel.lastMarkup&&panel.lastOwner===owner)return;
    const opened=owner===panel.lastOwner&&panel.querySelector('details[open]');
    panel.hidden=!html;
    panel.innerHTML=html;
    panel.lastMarkup=html;
    panel.lastOwner=owner;
    if(opened&&html)panel.querySelector('details').open=true;
  }).observe(document.getElementById('teambuilderSummary'),{childList:true});
  panel.addEventListener('click',async event=>{
    const button=event.target.closest('[data-badge-slot]');
    if(!button||button.disabled)return;
    const {badgeOwner,badgeBuild,badgeSlot,badgeMon}=button.dataset;
    if(badgeOwner!==activePlayer()?.id)return;
    const buttons=panel.querySelectorAll('button');
    buttons.forEach(b=>b.disabled=true);
    try{
      await requestServerTeamChange('badge-offering',badgeOwner,badgeBuild,'',{slotIndex:Number(badgeSlot),pokemonId:badgeMon});
    }finally{buttons.forEach(b=>b.disabled=false);}
  });
})();

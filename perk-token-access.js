(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory(()=>require('./perk-runtime'),()=>require('./token-effect-contract'));
  else root.SagaPerkTokenAccess=factory(()=>root.SagaPerkRuntime,()=>root.rivalSagaTokenEffectContract);
})(globalThis,function(perks,catalog){
  'use strict';
  const names={'the-move-deleter':'The Move Deleter',voodoo:'Voodoo'};
  const key=id=>'perk-declaration:'+id;
  function source(def){
    if(def?.id==='move-deleter')return 'the-move-deleter';
    return def?.timingCategory==='curse'&&def.id!=='purge-curse'?'voodoo':'';
  }
  function choices(state,playerId){
    const owned=Object.keys(names).filter(id=>perks().has(state,playerId,id));
    if(!owned.length)return [];
    const uses=(state.tokenConsumptions||[]).filter(r=>r.isVirtualActivation&&r.playerId===playerId&&
      r.perkSeries===state.series&&r.status!=='refunded'&&owned.includes(r.fundingPerk));
    return Object.values(catalog().definitions).flatMap(def=>{
      const perk=source(def);
      if(!owned.includes(perk))return [];
      const used=uses.find(r=>r.fundingPerk===perk&&r.tokenDefinitionId===def.id);
      const spent=uses.some(r=>r.fundingPerk===perk&&Number(r.perkGym)===Number(state.gym));
      const reason=perk==='voodoo'&&used?'Used in Gym '+used.perkGym:spent?(perk==='voodoo'?'Voodoo spent this Gym':'Used this Gym'):'';
      return [{perk,definition:def,reason,claimId:key(perk)}];
    });
  }
  function claim(state,playerId,claimId,tokenId){
    if(claimId==='perk-declaration:toxic-haze'&&typeof module==='object')
      return require('./perk-preview-curse').claim(state,playerId,tokenId);
    const row=choices(state,playerId).find(r=>r.claimId===claimId&&r.definition.id===tokenId);
    if(!row||row.reason)return {ok:false,reason:row?.reason||'This Perk cannot declare that effect.'};
    const {perk,definition}=row;
    if(perk==='the-move-deleter'){
      const phase=state.phaseState?.[state.series+':G'+state.gym];
      if(phase?.currentPhase!=='battle'||(phase.battlePhase?.substep||'teamPreparation')!=='teamPreparation')
        return {ok:false,reason:'The Move Deleter requires Team Building.'};
    }
    return {ok:true,perk,definition,item:{id:claimId},player:state.players.find(p=>p.id===playerId)};
  }
  // Receipt identity for response and undo checks only. Never add this to inventory.
  function receipt(state,exact,eventId){
    return {id:'perk-use:'+eventId,name:exact.definition.name,tokenDefinitionId:exact.definition.id,
      isVirtualActivation:true,fundingPerk:exact.perk,perkSeries:state.series,perkGym:Number(state.gym)};
  }
  return {names,choices,claim,receipt};
});

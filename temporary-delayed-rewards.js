(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.SagaTemporaryDelayedRewards=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
  const order=['Kanto','Johto','Hoenn','Sinnoh','Unova','Kalos','Alola','Galar','Paldea'];
  const position=(series,gym)=>order.indexOf(series)*9+Number(gym)-1;
  function managedStatus(state,status) {
    if(status.sourceType!=='location')return false;
    const session=(state.actionServiceSessions || []).find(v=>v.id===status.sourceEffectId && v.locationId==='dragons-den' && v.serverOwned && v.status==='completed');
    return Boolean(session && session.pokemonId===status.targetPokemonId && (status.type==='dragon-badge-penalty' && session.offerId==='bargain'
      || status.type==='instance-restrict' && session.offerId==='trial' && (state.temporaryDelayedRewards || []).some(r=>r.sourceEffectId===session.id)));
  }
  function elapsed(state,reward) {
    if(!reward.startsAtSeries)return position(state.series,state.gym)-position(reward.dueSeries,reward.dueGym)+2;
    const sequence=state.seriesOrder?.includes(state.series) && state.seriesOrder.includes(reward.startsAtSeries)?state.seriesOrder:order;
    const start=sequence.indexOf(reward.startsAtSeries),current=sequence.indexOf(state.series);
    return start<0 || current<start?-1:(current-start)*9+Number(state.gym)-Number(reward.startsAtGym);
  }
  function applyDue(state) {
    if(!order.includes(state.series) || !Number.isInteger(Number(state.gym)) || Number(state.gym)<1 || Number(state.gym)>9)return;
    for(const reward of state.temporaryDelayedRewards || []) {
      if(reward.status!=='pending' || elapsed(state,reward)<2)continue;
      const pokemon=(state.pokemonRecords || []).find(p=>p.id===reward.pokemonId),player=(state.players || []).find(p=>p.id===reward.playerId);
      if(!pokemon || !player)continue;
      pokemon.effectBuffs ||= [];
      for(const buff of reward.buffs)if(!pokemon.effectBuffs.some(b=>b.id===buff.id))pokemon.effectBuffs.push({...buff});
      player.badgePoints=Number(player.badgePoints || 0)+Number(reward.badges || 0);
      reward.status='resolved';reward.resolvedSeries=state.series;reward.resolvedGym=Number(state.gym);
      (state.log ||= []).unshift({id:reward.id+':arrival',type:'temporary-delayed-reward',playerId:player.id,category:'action',summary:`Trial by Fire: ${pokemon.name} received its scheduled development and +1 Badge.`,series:state.series,gym:Number(state.gym),undoable:false});
    }
  }
  return {order,position,elapsed,applyDue,managedStatus};
});

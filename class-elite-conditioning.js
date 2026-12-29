(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory(require('./class-ability-source'),require('./team-rule-context'),
    require('./pokemon-identity'),require('./perk-runtime'),require('./perk-party-levels'),require('./class-presence-counter'),require('node:util').isDeepStrictEqual);
  else root.SagaEliteConditioning=factory(root.SagaClassAbilitySource,root.SagaTeamRuleContext,root.SagaPokemonIdentity,
    root.SagaPerkRuntime,root.SagaPartyLevels,root.SagaPresenceCounter,(a,b)=>JSON.stringify(a)===JSON.stringify(b));
})(globalThis,function(classes,teams,identity,perks,changes,counters,equal){
  'use strict';
  const isBonus=b=>b?.sourceType==='elite-conditioning';
  const species=p=>identity.pokemonRuleKey(p.currentSpecies||p.name);
  const eligible=p=>p && !p.unrecoverable && !['Released','Removed','Inactive','Legacy'].includes(p.status)
    && !['Released','Removed','Inactive','Legacy'].includes(p.rosterType);
  const regions=['Kanto','Johto','Hoenn','Sinnoh','Unova','Kalos','Alola','Galar','Paldea'];
  const ageOf=(state,row)=>teams.gymDistance(row.series,row.gym,state.series,state.gym,state.seriesOrder?.length?state.seriesOrder:regions);

  // Old payments stored one grant per roster instance. Duplicate copies of a
  // species contribute only their largest surviving amount from the latest Gym.
  function legacyHistory(state,records,playerId,source){
    let history=null,age=Infinity;
    for(const p of records)for(const b of p.effectBuffs||[]){
      if(!isBonus(b)||b.sourcePlayerId!==playerId||b.classSourceKind!==source.kind||b.classInstanceId!==source.instanceId||
        b.status!=='active'||!Number.isSafeInteger(b.amount)||b.amount<=0)continue;
      const distance=ageOf(state,b);
      if(distance>age)continue;
      if(!history||distance<age){history={series:b.series,gym:Number(b.gym),bySpecies:{}};age=distance;}
      const key=species(p);if(key)history.bySpecies[key]=Math.max(history.bySpecies[key]||0,b.amount);
    }
    return history;
  }
  function capacity(state,pokemon){
    if(!eligible(pokemon))return 0;
    const source=classes.forNative(state,pokemon.trainerId,'ace-trainer.elite-conditioning');
    if(!source?.record)return 0;
    const history=source.record.eliteConditioning||legacyHistory(state,[...(state.pokemonRecords||[]),...teams.rentals(state)],pokemon.trainerId,source);
    return history?.bySpecies[species(pokemon)]||0;
  }

  function plan(state,archive,battleState=state){
    const rentals=teams.rentals(state),records=[...(state.pokemonRecords||[]),...rentals];
    const participants=battleState===state?records:[...(battleState.pokemonRecords||[]),...teams.rentals(battleState)];
    const sources=[],legacy=[];
    for(const p of records){
      const remove=(p.effectBuffs||[]).flatMap((buff,index)=>isBonus(buff)?[{buff,index}]:[]);
      if(remove.length)legacy.push({pokemonId:p.id,remove,add:[],hadBuffs:true,...(rentals.includes(p)?{rental:true}:{})});
    }
    for(const player of state.players||[]){
      const active=classes.forNative(state,player.id,'ace-trainer.elite-conditioning');
      for(const source of classes.sourcesForPlayer(state,player.id).filter(s=>s.className==='Ace Trainer'&&s.record)){
        const before=source.record.eliteConditioning||null;
        const prior=before||(legacy.length?legacyHistory(state,records,player.id,source):null);
        const earning=active?.record && active.instanceId===source.instanceId && active.kind===source.kind;
        if(!prior && (!earning||!participants.some(p=>eligible(p)&&p.trainerId===player.id)))continue;
        const brought=perks.registeredPartyIds(battleState,state.series,state.gym,player.id,archive);
        if(!brought)throw Error('Restore the locked Battle Party before settling Elite Conditioning.');
        const bySpecies={};
        const age=prior?ageOf(state,prior):Infinity;
        for(const p of participants){
          if(p.trainerId!==player.id||!eligible(p)||!brought.includes(p.id))continue;
          const key=species(p);if(!key)throw Error('Restore the species of each Elite Conditioning participant.');
          if(Object.hasOwn(bySpecies,key))continue;
          const previous=prior?.bySpecies[key]||0;
          let amount=previous;
          if(earning&&age!==0)amount=50+(age===1?previous:0);
          if(!Number.isSafeInteger(amount)||amount<0)throw Error('Recover the Elite Conditioning streak before settling payment.');
          if(amount)bySpecies[key]=amount;
        }
        const after=Object.keys(bySpecies).length?{series:earning?state.series:prior.series,gym:earning?Number(state.gym):prior.gym,bySpecies}:null;
        if(!equal(before,after))sources.push({playerId:player.id,kind:source.kind,instanceId:source.instanceId,before,after});
      }
    }
    return sources.length||legacy.length?{sources,legacy}:null;
  }
  function apply(state,patch,reverse=false){
    if(!patch)return state;
    // Original payment receipts remain reversible under their recorded format.
    if(Array.isArray(patch))return changes.apply(state,patch,reverse);
    const next={...changes.apply(state,patch.legacy,reverse)};
    for(const row of patch.sources){
      const record=row.kind==='secondary'?next.doubleMajor?.byPlayerId?.[row.playerId]:next.classStateByPlayerId?.[row.playerId];
      if(record?.instanceId!==row.instanceId||!equal(record.eliteConditioning||null,reverse?row.after:row.before))
        throw Error('Reverse later Elite Conditioning or Class changes first.');
      const updated={...record},value=reverse?row.before:row.after;
      if(value)updated.eliteConditioning=value;else delete updated.eliteConditioning;
      counters.write(next,row.playerId,row.kind,updated);
    }
    return next;
  }
  return {capacity,plan,apply,isBonus};
});

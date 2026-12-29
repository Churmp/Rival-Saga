(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.SagaClassAbilitySource=api;
})(globalThis,function(){
  'use strict';
  const server=typeof module==='object'&&module.exports;

  function sourcesForPlayer(state,playerId){
    const player=(state.players||[]).find(row=>row.id===playerId);
    if(!player)return [];
    const sources=[];
    const primary=state.classStateByPlayerId?.[playerId];
    if(player.trainerClass)sources.push({kind:'primary',className:player.trainerClass,instanceId:player.trainerClassInstanceId||'',
      record:player.trainerClassInstanceId&&primary?.instanceId===player.trainerClassInstanceId&&primary.className===player.trainerClass?primary:null});

    const projected=server?null:globalThis.currentPrivateGameplayView?.()?.secondaryClassView;
    const gymKey=`${state.series}:G${Number(state.gym)}`,assignment=server?state.doubleMajor:projected;
    const phase=state.phaseState?.[gymKey]||state.phaseState?.[`${state.series}-G${Number(state.gym)}`];
    const secondary=server?require('./copied-class-access').current(state,playerId):assignment?.gymKey===gymKey&&Object.hasOwn(assignment.byPlayerId||{},playerId)?assignment.byPlayerId[playerId]:null;
    if(secondary?.className&&(!server||secondary.instanceId)&&phase?.flowState!=='endGym'&&(server||secondary.copied||
      (state.modifierInstances||[]).some(row=>row.id===assignment.sourceId&&row.modifierId==='double-major'&&row.gymKey===gymKey&&row.status==='active'&&!row.suppressed))){
      sources.push({kind:'secondary',className:secondary.className,instanceId:secondary.instanceId||'',record:secondary});
    }

    return sources;
  }

  function activeSources(state,playerId,effects){
    effects??=typeof module==='object'&&module.exports?require('./token-control-effects'):globalThis.rivalSagaControlTokenEffects;
    return sourcesForPlayer(state,playerId).filter(source=>(server||source.kind!=='secondary'||!source.record.suppressed)
      &&!effects.playerSystemSuppressed(state,playerId,'class',{classSource:source}));
  }

  function forClass(state,playerId,className,effects){
    return activeSources(state,playerId,effects).find(source=>source.className===className);
  }

  function frozen(source,id){
    return !!source?.record?.frozenAbilities?.some(row=>row.abilityId===id&&row.instanceId===source.instanceId);
  }

  // A native-only check must not give an Actor a new way to use a Role.
  function forNative(state,playerId,id,effects){
    const ability=(server?require('./class-copy-registry'):globalThis.SagaClassCopyRegistry)?.[id];
    if(!ability)return;
    const source=forClass(state,playerId,ability.className,effects);
    if(!frozen(source,id))return source;
  }

  function retained(state,record){
    const clock=server?require('./temporary-vending-rules'):globalThis.SagaVendingRules;
    const ended=state.phaseState?.[state.series+':G'+state.gym]?.flowState==='endGym';
    return (record?.actorRoles?.stored||[]).filter(row=>{
      const age=clock.elapsed(state,row);
      return age===0||age===1&&!ended;
    });
  }

  // A Master Class assignment owns one ability, never its Class or an Actor Role.
  function master(state,playerId,effects){
    const assignments=state.perkSystem?.assignments;
    if(!assignments?.some(a=>a.playerId===playerId&&a.masterClassAbilityId))return;
    const perks=server?require('./perk-runtime'):globalThis.SagaPerkRuntime;
    const owner=perks?.effectiveSources(state,playerId,'master-class')[0];
    if(!owner?.assignmentId)return;
    const grant=assignments.find(a=>a.id===owner.assignmentId&&a.playerId===playerId);
    const ability=(server?require('./class-copy-registry'):globalThis.SagaClassCopyRegistry)?.[grant?.masterClassAbilityId];
    if(!ability?.copyEligible)return;
    const instanceId='master-class:'+grant.id,className=ability.className;
    const source={kind:'master-class',masterAbilityId:ability.id,className,instanceId,
      record:{...grant.masterClassState,className,instanceId}};
    effects??=server?require('./token-control-effects'):globalThis.rivalSagaControlTokenEffects;
    if(!effects.playerSystemSuppressed(state,playerId,'class',{classSource:source}))return source;
  }

  // A Role is an individual permission. It never enters sourcesForPlayer.
  function forAbility(state,playerId,id,effects,continuationId){
    const ability=(server?require('./class-copy-registry'):globalThis.SagaClassCopyRegistry)?.[id];
    if(!ability?.className)return;
    const native=forClass(state,playerId,ability.className,effects);
    if(frozen(native,id))return;
    if(native||!ability.copyEligible)return native;
    const grant=master(state,playerId,effects);
    if(grant?.masterAbilityId===id&&!frozen(grant,id))return grant;
    const actor=forClass(state,playerId,'Actor',effects), roles=actor?.record?.actorRoles;
    if(!roles)return;
    const current=roles.current?.id===id&&(!roles.current.spent||
      !!continuationId&&roles.current.declarationId===continuationId);
    if(current||ability.copyMode==='PASSIVE'&&retained(state,actor.record).some(row=>row.id===id))
      return {...actor,roleId:id};
  }

  return {sourcesForPlayer,activeSources,forClass,forNative,forAbility,master,frozen,retained};
});

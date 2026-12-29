(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.SagaAceRuntime=api;})(globalThis,function(){
  'use strict';
  function payout(state,player,rank,{strict=false}={}){
    const effects=typeof module==='object'&&module.exports?require('./token-control-effects'):globalThis.rivalSagaControlTokenEffects;
    const classes=typeof module==='object'&&module.exports?require('./class-ability-source'):globalThis.SagaClassAbilitySource;
    const base={momentumRate:500,classBadgePoints:0,classPayout:[]};
    const source=classes.forClass(state,player?.id,'Ace Trainer',effects);
    if(!source)return classes.forAbility(state,player?.id,'ace-trainer.momentum-mastery',effects)?.record?{...base,momentumRate:750}:base;
    if(!source.record){
      if(strict)throw Error('Recover Ace Trainer Class history before settling its rewards.');
      return base;
    }
    const badge=rank===1&&!classes.frozen(source,'ace-trainer.badge-case');
    return {momentumRate:classes.frozen(source,'ace-trainer.momentum-mastery')?500:750,classBadgePoints:badge?1:0,classPayout:badge?[{name:'Badge Case',badges:1,classInstanceId:source.instanceId}]:[]};
  }
  return {payout};
});

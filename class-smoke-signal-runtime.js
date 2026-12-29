(function(root,factory){
 const api=factory();
 if(typeof module==='object'&&module.exports)module.exports=api;
 else root.SagaSmokeSignal=api;
})(globalThis,function(){
 'use strict';
 function currentUse(state,playerId){
  return (state.smokeSignalUses||[]).find(row=>row.playerId===playerId&&row.series===state.series&&Number(row.gym)===Number(state.gym));
 }
 function declarationReason(state,playerId,definition){
  const use=currentUse(state,playerId);
  if(!use)return '';
  const phase=state.phaseState?.[state.series+':G'+Number(state.gym)];
  if(phase?.currentPhase!=='battle'||phase.battlePhase?.substep!=='sabotage')return '';
  if(definition?.family==='Curse'||definition?.tokenType==='curse'||definition?.category==='Curse'||definition?.category==='Curses'||definition?.isCurse)
    return 'Smoke Signal prevents further Curse use during this Sabotage.';
  return '';
 }
 return {currentUse,declarationReason};
});

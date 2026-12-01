'use strict';
function fixture(){
  const g=require('./pandaemonium-test-fixture').fixture('format',3,'monotype'),r=g.victoryRoad.rolls[0];r.rewardStatus='completed';r.stage='completed';
  g.state.gym=2;g.state.phaseState['Kanto:G2']={currentPhase:'battle',battlePhase:{substep:'teamPreparation'}};
  g.state.lingeringStatuses=['b','c'].map(id=>({id:'format-'+id,type:'victory-road-format',format:'monotype',status:'active',targetPlayerId:id,series:'Kanto',gym:1}));
  g.victoryRoad.grants=[{rollId:r.id,trainingPatch:{before:[],after:[],beforeStatuses:[],afterStatuses:[],restrictionOrder:{ids:['format-b','format-c']}}}];
  g.state.delayedEffects=[{id:'delay',rewardRollId:r.id,status:'awaitingReturnResolution',returnInteractionEventId:'return'},{id:'unrelated',status:'pending'}];
  g.state.interactionEvents=[{id:'return',status:'open',situation:{status:'awaitingRequiredChoice'}}];g.activity=structuredClone(g.state.interactionEvents);
  g.state.liveTable={currentPendingEventId:'return',untouched:true};
  return g;
}
function command(g,name='recheck-format',requestId='replace'){return {command:name,rollId:g.victoryRoad.rolls[0].id,expectedVersion:g.version,requestId};}
module.exports={fixture,command};

'use strict';
const assert=require('node:assert/strict');
const drafts=require('../modifier-battle-drafts');
const now='2026-12-21T21:00:00Z',gymKey='Kanto:G2';
const reload=g=>JSON.parse(JSON.stringify(g));
const ok=r=>{assert.ok(r.ok,r.error||r.reason);return reload(r.game);};
const spin=(g,command='accept-format-spin',replacementId=g.formatReplacementLedger.records[0].id,user='a')=>
  require(command.endsWith('spin')?'../format-replacement-spin-commands':'../format-replacement-collection').execute(g,user,
    {command,replacementId,requestId:command+g.version,expectedVersion:g.version},now);
const draft=(g,patch={},user='a')=>drafts.execute(g,user,{gymKey,playerId:'a',modifierId:g.state.modifierInstances[0].modifierId,
  expectedVersion:g.version,requestId:'draft-'+g.version+'-'+g.state.log.length,command:'draw',...patch},now);
function fixture(kind,draw=true,random){
  const {fixture,command}=require('./format-replacement-test-fixture');
  let g=fixture();
  Object.assign(g.state.players[1],{trainerClass:'Guitarist',trainerClassInstanceId:'guitar',balance:10000});
  g.state.classStateByPlayerId={b:{instanceId:'guitar',className:'Guitarist'}};
  g.state.currentPhase='battle';
  if(kind==='format'){
    for(const status of g.state.lingeringStatuses)status.payload={};
    g=ok(require('../format-replacement-commands').execute(g,'a',command(g),now));
    if(random){
      const replacementId=g.formatReplacementLedger.records[0].id;
      const result=require('../post-roll-format-replacement').draw(g,replacementId,{random,now});
      return require('../post-roll-window').open(result,{kind:'format-replacement',replacementId}).game;
    }
    return draw?ok(spin(g,'draw-format-spin')):g;
  }
  const state=g.state;
  state.lingeringStatuses=[];state.delayedEffects=[];state.interactionEvents=[];g.activity=[];state.liveTable={};
  delete g.victoryRoad;
  state.modifierInstances=[{id:'source',modifierId:kind,gymKey,status:'active'}];
  state.pokemonRecords=[{id:'ordinary',name:'Pikachu',naturalTier:'LC',trainerId:'a',status:'Active',rosterType:'Active'}];
  return draw?ok(draft(g)):g;
}
module.exports={fixture,spin,draft};

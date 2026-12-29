'use strict';
const assert=require('node:assert/strict');
const gymId='Kanto:G3',playerId='a';
module.exports=function ready(secondary=false,now='2026-12-21T20:30:00Z',adaptive=false){
  const game=require('./class-elemental-fixture')('Protagonist',2,secondary);
  game.state.players[0].inventory.push({id:'l',type:'ITEM',name:'Leftovers'});
  game.state.teambuilder.buildsByPlayerId.a[0].slots[0].moves=['Scratch'];
  if(adaptive){
    const s=game.state,builds=s.teambuilder.buildsByPlayerId.a;
    s.actionPhaseState={selections:{'Kanto-G3':{playerVisits:{a:[{id:'visit',locationId:'ranger-base'}]}}}};
    s.actionServiceSessions=[{id:'ranger',actionVisitId:'visit',playerId,locationId:'ranger-base',series:'Kanto',gym:3,status:'completed',adaptiveLoadout:{}}];
    builds.push({...builds[0],id:'alternate',slots:[{pokemonRecordId:'mon0',moves:['Growl'],ability:'Blaze'}]});
    builds[0].adaptiveLoadout={pokemonRecordId:'mon0',alternateBuildId:'alternate'};
  }
  const lock=require('../player-team-commands').execute(game,'alice',{command:'submit-team',playerId,buildId:'draft',
    gymId,requestId:'lock',expectedVersion:game.version},now);
  assert.ok(lock.ok,lock.error);
  const result=require('../battle-preparation-commands').reveal(lock.game,{userId:'host'},{command:'reveal-preview',
    gymId,requestId:'preview',expectedVersion:lock.game.version},now);
  assert.ok(result.ok,result.error);
  return JSON.parse(JSON.stringify(result.game));
};

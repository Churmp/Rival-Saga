'use strict';
const assert=require('node:assert/strict');
module.exports=function check(game){
  game.version ||= 1;
  game.members=[{userId:'host',role:'owner'},{userId:'bettor'}];
  const token={id:'exact',name:'Reroll',type:'TOKEN',tokenDefinitionId:'reroll-token'};
  game.state.players.push({id:'bet',name:'Gambler',siteUserId:'bettor',trainerClass:'Gambler',trainerClassInstanceId:'instance',inventory:[token],balance:5000});
  (game.state.classStateByPlayerId||={}).bet={className:'Gambler',instanceId:'instance'};
  const offer=g=>require('../class-house-odds').options(g,'bet');
  const run=(g,cmd,user='bettor')=>require('../player-team-commands').execute(g,user,cmd,'now');
  const row=offer(game)?.rolls[0];assert.ok(row);
  const cmd={command:'house-odds',requestId:'play',expectedVersion:game.version,playerId:'bet',tokenId:token.id,rollKey:row.key};
  assert.equal(run(game,cmd,'host').ok,false);
  assert.equal(run(game,{...cmd,rollKey:'fake'}).ok,false);
  assert.equal(run(game,{...cmd,tokenId:'foreign'}).ok,false);
  const play=(g,input)=>{
    const r=run(g,input);assert.ok(r.ok,r.error);
    assert.ok(run(r.game,input).duplicate);
    assert.equal(r.game.state.players.at(-1).inventory.length,0);
    const saved=require('./referee-response-fixture').passAll(JSON.parse(JSON.stringify(r.game)));
    const event=saved.state.interactionEvents[0];
    assert.equal(event.actorPlayerId,'bet');
    assert.equal(event.payload.houseOddsOwnerId,saved.postRollWindows.find(w=>w.id===event.payload.postRollWindowId).ownerPlayerId);
    const result=require('../referee-resolution-command').apply(saved,{requestId:'resolve-'+saved.version,expectedVersion:saved.version,
      activityId:event.id,promptId:'event:'+event.id,playerId:'bet'},'now');assert.ok(result.ok,result.error);
    return JSON.parse(JSON.stringify(result.game));
  };
  const resolved=play(game,cmd);
  assert.equal(resolved.postRollWindows.at(-1).revision,row.revision+1);
  const undo=require('../undo-commands').execute(resolved,'host',{command:'undo-referee-use',decisionId:resolved.undoFoundation.decisions.at(-1).id,
    requestId:'undo',expectedVersion:resolved.version},'later');assert.ok(undo.ok,undo.error);
  assert.deepEqual(undo.game.state.players.at(-1).inventory,[token]);
  assert.equal(offer(undo.game).rolls[0].key,row.key);
  const replay=play(undo.game,{...cmd,requestId:'replay',expectedVersion:undo.game.version});
  assert.deepEqual(replay.postRollReplay,resolved.postRollReplay);
};

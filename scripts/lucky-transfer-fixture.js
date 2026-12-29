'use strict';
const assert=require('node:assert/strict');
const picks=require('../class-bonus-choice'),api=require('../roster-commands'),undo=require('../undo-commands');
const checked=r=>{assert.ok(r.ok,r.error||r.reason);return JSON.parse(JSON.stringify(r.game));};
module.exports=function verifyTransferBonus(game,count){
  const root=game.undoFoundation.decisions.at(-1);
  const roster=structuredClone(game.state.pokemonRecords);
  const view=id=>picks.view(game,[id]);
  const first=picks.pending(game.state).actorPlayerId,initial=view(first);
  const steps=[];
  for(let i=0;i<count;i++){
    const playerId=picks.pending(game.state).actorPlayerId,original=view(playerId).name;
    const user=game.state.players.find(p=>p.id===playerId).siteUserId;
    assert.equal(view('other'),undefined);
    let expected=original;
    for(const choice of i===count-1?['compare','reroll']:['pass']){
      const body={command:picks.type,stepId:view(playerId).stepId,playerId,choice,expectedVersion:game.version,requestId:'choice'+steps.length};
      game=checked(api.execute(game,user,body,'now'));
      assert.ok(api.execute(game,user,body,'later').duplicate);
      if(choice==='compare')expected=view(playerId).reroll;
      steps.push(game.undoFoundation.decisions.at(-1).id);
    }
    const bonus=game.state.pokemonRecords.at(-1);
    assert.equal(bonus.trainerId,playerId);
    assert.equal(bonus.name,expected);
    assert.equal(bonus.acquisitionMetadata.ability,'fighting-draw');
  }
  assert.equal(picks.pending(game.state),undefined);
  assert.ok(undo.reason(game,root));
  for(const decisionId of steps.reverse())game=checked(undo.execute(game,'host',{command:'undo',decisionId,expectedVersion:game.version,requestId:'undo'+decisionId},'now'));
  assert.deepEqual(game.state.pokemonRecords,roster);
  assert.deepEqual(view(first),initial);
  assert.equal(undo.reason(game,root),'');
  const reversed=checked(undo.execute(game,'host',{command:'undo',decisionId:root.id,expectedVersion:game.version,requestId:'undo-root'},'now'));
  assert.equal(picks.pending(reversed.state),undefined);
  return reversed;
};

'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const declare=require('../class-fully-paralyzed-command').execute;
const {advance}=require('../referee-auto-resolution');
const {execute:choose}=require('../class-presence-choice');
const reload=value=>JSON.parse(JSON.stringify(value));

test('Automatic advancement waits through both Presence decisions and correction reopens only the final answer',()=>{
  let game=require('./paralysis-bounty-fixture')();
  const defender=game.state.players.find(p=>p.id==='b');
  defender.siteUserId='defender';
  defender.inventory=[{id:'held',type:'ITEM',name:'Leftovers'}];
  game.members.push({userId:'defender',role:'player'});
  Object.assign(require('./double-major-test-fixture')(game.state,'b','Ace Trainer'),{presence:1,presenceGymKey:'Kanto:G3'});
  const declaration=declare(game,'owner',{requestId:'declare',expectedVersion:game.version,playerId:'a',
    selections:[{playerId:'b',resources:{pokemon:'rival',item:'held'}}]});
  assert.ok(declaration.ok,declaration.error);
  game=require('./referee-response-fixture').passAll(declaration.game);
  const id=game.state.interactionEvents[0].id;
  const opened=advance(game,id);
  assert.equal(opened.waiting,'owner-choice');assert.equal(opened.steps.length,1);
  game=reload(opened.game);
  function waiting(scope){
    assert.equal(game.state.interactionEvents.find(e=>e.id===id).payload.presencePending.presenceScope,scope);
    const result=advance(game,id);
    assert.equal(result.waiting,'owner-choice');assert.deepEqual(result.steps,[]);assert.equal(result.game,game);
  }
  const submit=(fields)=>{
    const input={activityId:id,playerId:'b',expectedVersion:game.version,...fields};
    const result=choose(game,'defender',input);
    assert.ok(result.ok,result.error);game=reload(result.game);return input;
  };
  waiting('roster');
  submit({requestId:'pass-pokemon',protect:false,pokemonIds:[]});
  waiting('inventory');
  const original=submit({requestId:'save-inventory',protect:true});
  assert.equal(game.state.doubleMajor.byPlayerId.b.presence,0);
  const corrected=require('../undo-commands').execute(game,'host',{command:'undo',decisionId:game.undoFoundation.decisions.at(-1).id,
    expectedVersion:game.version,requestId:'undo'});
  assert.ok(corrected.ok,corrected.error);game=reload(corrected.game);
  waiting('inventory');
  const saved=game.state.interactionEvents.find(e=>e.id===id).payload.scopedPresenceChoices.b;
  assert.equal(saved.roster.protect,false);assert.equal(saved.inventory,undefined);
  assert.equal(choose(game,'defender',original).duplicate,true);
  assert.equal(game.state.doubleMajor.byPlayerId.b.presence,1);
  submit({requestId:'pass-inventory',protect:false});
  assert.equal(game.state.doubleMajor.byPlayerId.b.presence,1);
  assert.ok(game.state.lingeringStatuses.some(s=>s.targetPokemonId==='rival'&&s.type==='fully-paralyzed-pokemon'));
  assert.ok(game.state.lingeringStatuses.some(s=>s.payload?.resourceId==='held'&&s.type==='fully-paralyzed-resource'));
});

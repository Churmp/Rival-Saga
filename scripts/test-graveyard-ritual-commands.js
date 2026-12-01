"use strict";
const {test}=require('node:test');
const assert=require('node:assert/strict');
const commands=require('../graveyard-ritual-commands.js');
const delivery=require('../private-gameplay-delivery.js');
const now='2026-10-02T12:00:00Z';
function fixture(curseId) {
  return {version:1,members:[{userId:'host',role:'owner'}],state:{series:'Kanto',gym:1,
    players:[{id:'a',siteUserId:'alice',name:'Alice',inventory:[]},{id:'b',siteUserId:'bob',name:'Bob',inventory:[]}],
    pokemonRecords:['Garchomp','Pikachu','Machamp','Gengar','Blastoise','Venusaur'].map((name,i)=>({id:'p'+i,name,trainerId:'b',rosterType:'Active',status:'Active'})),
    lingeringStatuses:[],log:[],phaseState:{'Kanto:G1':{currentPhase:'action'}},
    actionPhaseState:{selections:{'Kanto-G1':{playerVisits:{a:[{id:'visit',locationId:'graveyard'}]}}}},
    actionServiceSessions:[{id:'session',actionVisitId:'visit',locationId:'graveyard',playerId:'a',series:'Kanto',gym:1,status:'active',sacrificeLocked:true,results:[],rites:[
      {id:'rite',status:'targets',choice:{family:'curse-ritual',tier:1},curseOptions:[{id:curseId}]}]}]}};
}
const request=(id,extra={})=>({playerId:'a',sessionId:'session',riteId:'rite',requestId:'request',expectedVersion:1,choices:[{curseId:id,targetIds:['p0'],...extra}]});

for(const id of ['toxic-curse','iron-ball-curse','flame-curse','silencing-curse','imprison-curse','devolve-token','haze-curse','purge-curse','foresight-curse','knock-off-curse']) test(id+' awards inventory without applying any Curse',()=>{
  const game=fixture(id),before=structuredClone(game),command=request(id);
  command.choices=[{curseId:id}];
  const result=commands.execute(game,'alice',command,now);assert.equal(result.ok,true,result.error);
  assert.deepEqual(game,before);
  const state=result.game.state,token=state.players[0].inventory[0];
  assert.equal(token.type,'TOKEN');assert.equal(token.definitionId,id);assert.ok(token.id);
  assert.deepEqual(state.pokemonRecords,game.state.pokemonRecords);
  assert.deepEqual(state.lingeringStatuses,[]);assert.equal(state.interactionEvents,undefined);
  assert.equal(result.game.privateGameplayRecords,undefined);assert.equal(state.privateEffectRecords,undefined);
  assert.equal(commands.execute(result.game,'alice',command,now).duplicate,true);
  assert.equal(result.game.state.players[0].inventory.length,1);
});
test('Tier III awards exactly two distinct offered Tokens atomically and supports undo/retry',()=>{
  const game=fixture('toxic-curse'),rite=game.state.actionServiceSessions[0].rites[0];rite.choice.tier=3;rite.curseOptions.push({id:'purge-curse'});
  const command=request('toxic-curse');command.choices=[{curseId:'toxic-curse'},{curseId:'purge-curse'}];
  const result=commands.execute(game,'alice',command,now);assert.equal(result.ok,true,result.error);
  assert.equal(new Set(result.game.state.players[0].inventory.map(t=>t.id)).size,2);
  const undo={playerId:'a',requestId:'undo',expectedVersion:result.game.version};
  const restored=commands.undo(result.game,'host',undo,now);assert.equal(restored.ok,true,restored.error);
  assert.deepEqual({...restored.game.state,log:[]},{...game.state,log:[]});
  assert.equal(restored.game.state.log[0].type,'undo-review');
  assert.equal(restored.game.state.log[1].undone,true);
  assert.equal(commands.undo(restored.game,'host',undo,now).duplicate,true);
  assert.equal(commands.undo({...result.game,version:3},'host',undo,now).ok,false);
  command.choices[1].curseId='control';assert.equal(commands.execute(game,'alice',command,now).ok,false);assert.equal(game.state.players[0].inventory.length,0);
});
test('awards reject wrong actors, stale versions and forged or duplicate choices',()=>{
 const game=fixture('toxic-curse'),before=structuredClone(game);
 assert.equal(commands.execute(game,'host',request('toxic-curse'),now).status,403);
 for(const command of [request('purge-curse'),{...request('toxic-curse'),expectedVersion:0},{...request('toxic-curse'),choices:[{curseId:'toxic-curse'},{curseId:'toxic-curse'}]}])assert.equal(commands.execute(game,'alice',command,now).ok,false);
 assert.deepEqual(game,before);
});
test('legacy pending manual Ritual awards Tokens and closes its obsolete event',()=>{
 const game=fixture('knock-off-curse'),session=game.state.actionServiceSessions[0];session.rites[0].status='awaiting-resolution';session.pendingEffectId='old';
 game.state.interactionEvents=[{id:'old',sourceType:'graveyard',status:'open',payload:{riteId:'rite',choice:{family:'curse-ritual'}}}];
 const result=commands.execute(game,'alice',request('knock-off-curse'),now);assert.equal(result.ok,true,result.error);
 assert.equal(result.game.state.players[0].inventory[0].definitionId,'knock-off-curse');assert.equal(result.game.state.interactionEvents[0].status,'resolved');
 assert.deepEqual(result.game.state.pokemonRecords,game.state.pokemonRecords);
});

test('shared undo reverses Curse rewards, preserves unrelated inventory, and recovers old checkpoints',()=>{
 const game=fixture('toxic-curse'),beforeSession=structuredClone(game.state.actionServiceSessions[0]);
 const choice={id:'choice',type:'undoGraveyardRiteChoice',playerId:'a',sessionId:'session',series:'Kanto',gym:1,
 phaseState:structuredClone(game.state.phaseState),status:'available',afterSession:beforeSession};
 game.undoFoundation={decisions:[choice],requests:[],receipts:[]};
 game.state.log.push({id:'choice',timestamp:'2026-10-02T11:59:00Z'});
 const awarded=commands.execute(game,'alice',request('toxic-curse'),now).game;
 const id=awarded.state.log[0].id;
 awarded.state.players[0].inventory.push({id:'unrelated',name:'Other'});
 const undo=require('../undo-commands');
 const restored=undo.execute(awarded,'host',{command:'undo',decisionId:id,requestId:'shared',expectedVersion:awarded.version},now);
 assert.equal(restored.ok,true,restored.error);
 assert.deepEqual(restored.game.state.actionServiceSessions[0],beforeSession);
 assert.deepEqual(restored.game.state.players[0].inventory,[{id:'unrelated',name:'Other'}]);
 const old=structuredClone(awarded);old.undoFoundation.decisions.pop();old.state.log[0].undoable=false;
 const original=structuredClone(old);
 const recovered=undo.execute(old,'host',{command:'undo',decisionId:id,requestId:'recovered',expectedVersion:old.version},now);
 assert.equal(recovered.ok,true,recovered.error);assert.deepEqual(old,original);
 assert.deepEqual(recovered.game.state.players[0].inventory,[{id:'unrelated',name:'Other'}]);
 awarded.state.players[0].inventory.shift();
 assert.equal(undo.execute(awarded,'host',{command:'undo',decisionId:id,requestId:'used',expectedVersion:awarded.version},now).ok,false);
});

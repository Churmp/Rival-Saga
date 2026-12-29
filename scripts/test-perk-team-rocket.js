'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const commands=require('../perk-commands'),rocket=require('../perk-team-rocket');
const {passAll}=require('./referee-response-fixture');
function fixture(){
  return {id:'game',version:1,members:[{userId:'alex',role:'owner'},{userId:'blair',role:'player'}],
    state:{series:'Kanto',gym:2,currentPhase:'battle-results',phaseState:{'Kanto:G2':{currentPhase:'battle-results',flowState:'gymPayout'}},
      gymResults:[{id:'win',series:'Kanto',gym:2,finalizedAt:'now',placements:[{playerId:'a',rank:1},{playerId:'b',rank:2}]}],
      players:[{id:'a',name:'Alex',siteUserId:'alex',balance:2000,inventory:[],perks:['Team Rocket']},
        {id:'b',name:'Blair',siteUserId:'blair',balance:0,inventory:[],perks:['Insurance Fraud']}],
      pokemonRecords:[{id:'mine',name:'Abra',trainerId:'a'},{id:'target',name:'Abra',trainerId:'b',level:37,rosterType:'Active'},
        {id:'box',name:'Ditto',trainerId:'b',rosterType:'Battle Box'}]}};
}
const command={command:'declare-team-rocket',playerId:'a',targetPokemonId:'target',requestId:'declare',expectedVersion:1};
const owner=g=>g.state.pokemonRecords.find(p=>p.id==='target').trainerId;
test('Team Rocket checks the finalized winning rank, owned Perk, seat, target and payout window',()=>{
  const fixtureGame=fixture();
  assert.equal(commands.execute(fixtureGame,'blair',command,'now').status,403);
  for(const change of [s=>s.gymResults[0].placements[0].rank=2,s=>s.gymResults[0].undone=true,s=>s.gymResults=[],
    s=>s.phaseState['Kanto:G2'].flowState='victoryRoad',s=>s.players[0].perks=[],s=>s.players[1].perks=['Sticky Hold'],
    s=>s.pokemonRecords.push({...s.pokemonRecords[1]})]){
    const game=fixture();change(game.state);
    assert.equal(commands.execute(game,'alex',command,'now').status,409);
  }
  fixtureGame.state.gymResults[0].placements[1].rank=1;
  assert.deepEqual(rocket.options(fixtureGame,'a').map(p=>p.pokemonId),['target']);
  for(const id of ['mine','box'])assert.equal(commands.execute(fixtureGame,'alex',{...command,targetPokemonId:id},'now').status,409);
});
for(const reaction of ['pass','substitute','immunity','teleport','presence'])test('Team Rocket canonical Steal, reload and correction with '+reaction,()=>{
  const g=fixture(),effects=require('../token-control-effects');
  if(reaction==='substitute')effects.resolveSubstitutePlacement(g.state,{targetPokemonId:'target',sourceEffectId:'shield'},{series:'Kanto',gym:2});
  if(reaction==='presence'){
    Object.assign(g.state.players[1],{trainerClass:'Ace Trainer',trainerClassInstanceId:'ace'});
    g.state.classStateByPlayerId={b:{className:'Ace Trainer',instanceId:'ace',presence:2,presenceGymKey:'Kanto:G2'}};
  }
  effects.resolvePayday(g.state,{actorPlayerId:'b',targetPlayerId:'b',sourceEffectId:'fee'},{series:'Kanto',gym:2});
  const opened=commands.execute(g,'alex',command,'now');assert.ok(opened.ok,opened.error);
  let game=JSON.parse(JSON.stringify(opened.game)),event=game.state.interactionEvents[0];
  assert.equal(owner(game),'b');assert.equal(game.state.players[0].balance,1000);
  assert.ok(commands.execute(game,'alex',command,'now').duplicate);
  assert.equal(commands.execute(game,'alex',{...command,requestId:'again',expectedVersion:game.version},'now').status,409);
  const input={activityId:event.id,promptId:'event:'+event.id,playerId:'a',requestId:'root'};
  const resolve=g=>require('../referee-resolution-command').apply(g,{...input,expectedVersion:g.version},'later');
  assert.equal(resolve(game).status,409);
  if(['immunity','teleport'].includes(reaction)){
    game.state.players[1].inventory=[{id:'response',type:'TOKEN',name:reaction,tokenDefinitionId:reaction}];
    const r=require('../referee-response-command').apply(game,{...input,playerId:'b',inventoryRecordId:'response',requestId:'respond',expectedVersion:game.version},'now');
    assert.ok(r.ok,r.error);game=passAll(r.game);
    const step=require('../referee-priority').currentInteractionPromptStep(game.state.interactionEvents[0]);
    const response=require('../referee-response-resolution').apply(game,{...input,playerId:'b',promptId:step.id,expectedVersion:game.version},'now');
    assert.ok(response.ok,response.error);game=response.game;
    assert.equal(owner(game),'b');assert.equal(game.state.players[1].balance,1000);
    if(reaction==='immunity'){assert.equal(game.state.interactionEvents[0].resolution,'negated');return;}
    game.state.gym++;require('../referee-teleport').settle(game,{log:[],statuses:[]},'next');
    event=game.state.interactionEvents.find(e=>e.payload?.teleportReturn);input.activityId=event.id;input.promptId='event:'+event.id;input.requestId='returned';
  }
  game=passAll(game);let done=resolve(game);assert.ok(done.ok,done.error);
  if(reaction==='presence'){
    assert.ok(done.game.state.interactionEvents[0].payload.presencePending);
    done=require('../class-presence-choice').execute(done.game,'blair',{activityId:event.id,playerId:'b',protect:true,expectedVersion:done.game.version,requestId:'protect'},'later');
    assert.ok(done.ok,done.error);
  }
  game=JSON.parse(JSON.stringify(done.game));
  const transferred=['pass','teleport'].includes(reaction);
  assert.equal(owner(game),transferred?'a':'b');assert.equal(game.state.pokemonRecords.find(p=>p.id==='target').level,37);
  assert.equal(game.state.players[1].balance,transferred?4000:1000);
  assert.equal((game.state.tokenConsumptions||[]).some(c=>c.playerId==='a'),false);
  const undo=require('../referee-resolution-undo'),decision=game.undoFoundation.decisions.at(-1);
  assert.equal(undo.reason(game,decision),'');undo.reverse(game,decision);assert.equal(owner(game),'b');
});
test('Smokescreen redirects Team Rocket to an exact third-trainer Pokémon and keeps the winner as thief',t=>{
  const game=fixture();
  game.state.players.push({id:'c',name:'Casey',inventory:[],balance:0,perks:['Insurance Fraud']});
  game.state.pokemonRecords.push({id:'redirect',trainerId:'c',name:'Pikachu',rosterType:'Active',status:'Active'});
  game.state.players[1].inventory=[{id:'screen',type:'TOKEN',name:'Smokescreen',tokenDefinitionId:'smokescreen'}];
  let next=commands.execute(game,'alex',command,'now').game;
  const id=next.state.interactionEvents[0].id,input={activityId:id,promptId:'event:'+id,playerId:'b'};
  t.mock.method(require('node:crypto'),'randomInt',()=>2);
  const r=require('../referee-response-command').apply(next,{...input,inventoryRecordId:'screen',expectedVersion:next.version,requestId:'screen'},'now');
  assert.ok(r.ok,r.error);next=passAll(r.game);
  const step=require('../referee-priority').currentInteractionPromptStep(next.state.interactionEvents[0]);
  const redirected=require('../referee-response-resolution').apply(next,{...input,promptId:step.id,targetPokemonId:'redirect',expectedVersion:next.version,requestId:'redirect'},'now');
  assert.ok(redirected.ok,redirected.error);next=passAll(redirected.game);
  const done=require('../referee-resolution-command').apply(next,{...input,playerId:'a',expectedVersion:next.version,requestId:'resolve'},'later');
  assert.ok(done.ok,done.error);assert.equal(owner(done.game),'b');
  assert.equal(done.game.state.pokemonRecords.find(p=>p.id==='redirect').trainerId,'a');
  assert.deepEqual(done.game.state.players.map(p=>p.balance),[2000,0,3000]);
});

test('Team Rocket declaration undo restores the winning use and exact Payday payment',()=>{
  const g=fixture();require('../token-control-effects').resolvePayday(g.state,{actorPlayerId:'b',targetPlayerId:'b',sourceEffectId:'fee'});
  const started=commands.execute(g,'alex',command,'now').game;
  const undone=require('../undo-commands').execute(started,'alex',{command:'undo',decisionId:started.undoFoundation.decisions[0].id,expectedVersion:started.version,requestId:'undo'},'later');
  assert.ok(undone.ok,undone.error);assert.deepEqual(undone.game.state.players,g.state.players);
  assert.deepEqual(rocket.options(undone.game,'a').map(p=>p.pokemonId),['target']);
});

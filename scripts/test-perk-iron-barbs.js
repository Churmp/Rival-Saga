'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const commands=require('../perk-commands'),root=require('../referee-resolution-command');
const {passAll,undeclaredFixture}=require('./referee-response-fixture');
const now='2026-12-29T10:00:00Z',reload=g=>JSON.parse(JSON.stringify(g));
function ok(result){assert.ok(result.ok,result.error);return reload(result.game);}
function room(token='rare-candy'){
  const g=undeclaredFixture(),s=g.state,e=s.interactionEvents[0],r=s.tokenConsumptions[0];
  g.members=[{userId:'host',role:'owner'},{userId:'blair',role:'player'},{userId:'casey',role:'player'}];
  for(const [i,p] of s.players.entries())Object.assign(p,{siteUserId:g.members[i].userId,perks:['Iron Barbs'],balance:500,inventory:[]});
  const name=require('../token-effect-contract').definitionFor(token).name;
  Object.assign(e.payload,{tokenId:token,tokenName:name,targetPokemonId:'abra',targetPlayerId:'b',selectedRosterInstanceIds:['abra']});
  Object.assign(r,{tokenDefinitionId:token,tokenName:name});
  Object.assign(r.inventoryItem,{tokenDefinitionId:token,name});
  g.activity=structuredClone(s.interactionEvents);
  return g;
}
function resolve(g){
  g=passAll(g);
  const input={activityId:'root',promptId:'event:root',playerId:'a',requestId:'root',expectedVersion:g.version};
  const next=ok(root.apply(g,input,now));
  assert.ok(root.apply(next,input,now).duplicate);
  return next;
}
const pending=g=>g.state.interactionEvents.find(e=>e.sourceType==='iron-barbs'&&e.status==='open');
const cmd=(g,choice='use')=>({command:'iron-barbs',activityId:pending(g).id,playerId:pending(g).actorPlayerId,choice,requestId:'use-'+g.version,expectedVersion:g.version});
const act=(g,choice,user='blair')=>ok(commands.execute(g,user,cmd(g,choice),now));
function undo(g){
  return ok(require('../undo-commands').execute(g,'host',{command:'undo',requestId:'undo-'+g.version,
    decisionId:g.undoFoundation.decisions.findLast(d=>d.status==='available').id,expectedVersion:g.version},now));
}
test('Iron Barbs on a beneficial Rare Candy, debt, no retaliation loop, retry and ordered correction',()=>{
  const g=resolve(room());
  assert.ok(pending(g));
  const c=cmd(g);
  assert.equal(commands.execute(g,'casey',c,now).ok,false);
  assert.equal(commands.execute(g,'blair',{...c,amount:1200},now).ok,false);
  const paid=act(g);
  assert.equal(pending(paid),undefined);
  assert.ok(commands.execute(paid,'blair',c,now).duplicate);
  assert.equal(commands.execute(paid,'blair',{...c,choice:'pass'},now).ok,false);
  assert.deepEqual(paid.state.players.map(p=>p.balance),[-500,500,500]);
  assert.equal(paid.state.moneyLedger[0].sourceType,'iron-barbs');
  const forged=reload(paid.state);forged.moneyLedger=[];
  assert.ok(require('../referee-save-guard').snapshotConflict(paid,forged));
  const back=undo(paid);
  assert.equal(pending(back).id,c.activityId);
  assert.equal(back.state.players[0].balance,500);
  assert.equal(pending(undo(back)),undefined);
  const declined=act(back,'pass');
  assert.ok(!pending(declined));
  assert.equal(declined.state.players[0].balance,500);
});
test('one offer per affected owner for a species-wide Curse, skipping protected copies',()=>{
  const g=room('iron-ball-curse'),s=g.state;
  s.pokemonRecords.push({...s.pokemonRecords[0],id:'second'},{...s.pokemonRecords[0],id:'other',trainerId:'c'});
  const first=resolve(g);
  assert.equal(pending(first).actorPlayerId,'b');
  const second=act(first,'pass');
  assert.equal(pending(second).actorPlayerId,'c');
  assert.ok(!pending(act(second,'use','casey')));
  s.players[1].perks.push('Herbalist');
  const only=resolve(g);
  assert.equal(pending(only).actorPlayerId,'c');
  assert.ok(!pending(act(only,'pass','casey')));
  s.players[2].perks.push('Herbalist');
  assert.ok(!pending(resolve(g)));
});
test('Max Guard prevents the bank loss and Insurance Fraud responds only to an actual loss',()=>{
  const g=room();
  g.state.players[0].perks.push('Insurance Fraud','Max Guard');
  const blocked=act(resolve(g));
  assert.equal(blocked.state.players[0].balance,500);
  assert.ok(!blocked.state.moneyLedger?.length);
  g.state.players[0].perks.pop();
  const paid=act(resolve(g));
  assert.equal(paid.state.players[0].balance,2500);
  assert.deepEqual(paid.state.moneyLedger.map(r=>r.sourceType),['insurance-fraud','iron-barbs']);
});
test('Presence may block the bank loss before settlement and correction restores the decision',()=>{
  const g=room();
  Object.assign(require('./double-major-test-fixture')(g.state,'a','Ace Trainer'),{presenceGymKey:'Kanto:G1',presence:1});
  const offer=act(resolve(g));
  assert.ok(pending(offer).payload.presencePending);
  const c={activityId:pending(offer).id,playerId:'a',protect:true,requestId:'defend',expectedVersion:offer.version};
  const api=require('../class-presence-choice');
  const saved=ok(api.execute(offer,'host',c,now));
  assert.ok(!pending(saved));
  assert.equal(saved.state.players[0].balance,500);
  assert.ok(api.execute(saved,'host',c,now).duplicate);
  const restored=undo(saved);
  assert.ok(pending(restored).payload.presencePending);
  const paid=ok(api.execute(restored,'host',{...c,protect:false,expectedVersion:restored.version,requestId:'take'},now));
  assert.equal(paid.state.players[0].balance,-500);
});

test('Guardian Angel protects the Trainer or passes to Presence, with separate undo',()=>{
  const g=room();
  g.state.series='Johto';
  g.state.interactionEvents[0].series='Johto';
  g.state.phaseState={'Johto:G1':{currentPhase:'action'}};
  Object.assign(require('./double-major-test-fixture')(g.state,'a','Ace Trainer'),{presenceGymKey:'Johto:G1',presence:1});
  g.state.lingeringStatuses.push({id:'angel',type:'victory-road-guardian-angel',series:'Kanto',gym:9,status:'active',targetPlayerId:'a',payload:{uses:{}}});
  const offer=act(resolve(g)),e=pending(offer);
  assert.ok(e.payload.guardianPending);
  const answer=(game,ids)=>ok(require('../guardian-choice').execute(game,'host',{requestId:'guard-'+game.version,
    activityId:e.id,playerId:'a',pokemonIds:ids,expectedVersion:game.version},now));
  const protectedGame=answer(offer,['a']);
  assert.equal(protectedGame.state.players[0].balance,500);
  assert.equal(pending(protectedGame),undefined);
  const again=undo(protectedGame);
  assert.ok(pending(again).payload.guardianPending);
  const deferred=answer(again,[]);
  assert.ok(pending(deferred).payload.presencePending);
});

test('a successful league Unban affects matching owners only, even when they did not request it',()=>{
  const g=room('unban-token'),s=g.state,e=s.interactionEvents[0];
  Object.assign(e.payload,{targetText:'Abra',speciesName:'Abra',targetPokemonId:'',targetPlayerId:''});
  s.lingeringStatuses.push({id:'ban',type:'ban',series:'Kanto',gym:1,status:'active',applicationScope:'globalSpecies',targetPokemonName:'Abra',speciesId:'abra'});
  const awarded=resolve(g);
  assert.equal(pending(awarded)?.actorPlayerId,'b',JSON.stringify(awarded.state.log[0]));
  assert.ok(!pending(act(awarded,'pass')));
});
test('a consumed Substitute prevents Iron Barbs and no fresh decision appears on a canceled result',()=>{
  const g=room('common-candy');
  require('../token-control-effects').resolveSubstitutePlacement(g.state,{targetPokemonId:'abra'},{series:'Kanto',gym:1,makeId:()=> 'sub'});
  const protectedGame=resolve(g);
  assert.ok(!pending(protectedGame));
  assert.equal(protectedGame.state.lingeringStatuses[0].status,'consumed');
});

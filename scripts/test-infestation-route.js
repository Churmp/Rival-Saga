'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const timing=require('../provisional-declaration-runtime');
const runtime=require('../infestation-runtime');
function fixture() {
  const state = { series: "Kanto", gym: 3, currentPhase: "action", phaseState: {}, log: [], pokemonRecords: [],
    players: [{ id: "a", name: "A", siteUserId: "actor", inventory: [] }, { id: "b", name: "B", siteUserId: "rival", inventory: [] }],
    v2: { routeEncounterBySeriesId: { Kanto: { seriesId: "Kanto", revision: 0, counters: {}, routes: [{ routeId: "route-1", routeNumber: 1,
      residents: ["Pikachu", "Eevee", "Abra"].map(name => ({ residentId: name, speciesId: name.toLowerCase(), displayName: name, permanent: true, encounterWeight: 1, battleTier: { id: "lc" }, routeId: "route-1" })),
      pendingEncounterOpportunities: [], encounterResults: [], publicDiscoveryResidentIds: [], privateKnowledgeByPlayerId: {}, suppressions: [] }] } } } };
  timing.actionGymState(state, { create: true }).turnOrderPlayerIds = ["a", "b"];
  return { version: 1, members: [{ userId: "host", role: "owner" }, { userId: "actor" }, { userId: "rival" }], state };
}
const routeOf=game=>game.state.v2.routeEncounterBySeriesId.Kanto.routes[0];
function prepare(t, category) {
  const game=fixture();game.state.players[0].balance=1400;game.state.players[1].balance=100;
  runtime.establish(game.state,{actorPlayerId:'b',targetPlayerId:'a',sourceEffectId:'hazard'},'now');
  let seed;
  for(let n=0;n<500;n++) { const candidate=String(n),selected=runtime.draw(game.state,'a',routeOf(game).residents,candidate);
    if(selected.kind==='infestation'&&selected.category===category){seed=candidate;break;}}
  assert.ok(seed);
  t.mock.method(require('node:crypto'),'randomUUID',()=>seed);
  delete require.cache[require.resolve('../route-action-commands')];
  return {game,commands:require('../route-action-commands')};
}
for(const category of ['money','item','token'])test('Dirty Tricks Route losses and host undo are isolated by recipient across reload: '+category,t=>{
  const game=fixture(),s=game.state;
  s.players.push({id:'c',name:'C',siteUserId:'source',inventory:[]});
  game.members.push({userId:'source'});
  Object.assign(s.players[2],{trainerClass:'Rival',trainerClassInstanceId:'rival'});
  s.classStateByPlayerId={c:{className:'Rival',instanceId:'rival',infamy:{current:1,max:5}}};
  for(const p of s.players){p.balance=5000;p.perks=['Insurance Fraud'];}
  if(category!=='money')for(const p of s.players.slice(0,2))p.inventory.push({id:'resource-'+p.id,type:category.toUpperCase(),name:'Example'});
  const originalInventories=structuredClone(s.players.map(p=>p.inventory));
  const {undeclaredFixture,passAll}=require('./referee-response-fixture');
  const ref=undeclaredFixture(),event=ref.state.interactionEvents[0],spent=ref.state.tokenConsumptions[0];
  Object.assign(event,{actorPlayerId:'c',targetPlayerId:'a',title:'Infestation',gym:s.gym});
  Object.assign(event.payload,{tokenId:'infestation',tokenName:'Infestation',targetPlayerId:'a',targetPlayerIds:['a','b'],dirtyTricks:true,speciesName:''});
  Object.assign(spent,{playerId:'c',tokenDefinitionId:'infestation',tokenName:'Infestation'});
  Object.assign(spent.inventoryItem,{tokenDefinitionId:'infestation',name:'Infestation'});
  Object.assign(s,{interactionEvents:[event],liveTable:ref.state.liveTable,tokenConsumptions:[spent],lingeringStatuses:[],moneyLedger:[]});
  game.activity=[structuredClone(event)];
  const passed=passAll(game);
  const resolved=require('../referee-resolution-command').apply(passed,{requestId:'pair',activityId:'root',promptId:'event:root',playerId:'c',expectedVersion:passed.version});
  assert.equal(resolved.ok,true,resolved.error);
  assert.equal(resolved.game.state.classStateByPlayerId.c.infamy.current,1);
  const rootDecision=resolved.game.undoFoundation.decisions.at(-1);
  const original=structuredClone(resolved.game.state.lingeringStatuses);
  assert.equal(original.length,2);
  const seeds=[];
  for(let n=0;seeds.length<2&&n<500;n++){
    const draw=runtime.draw(resolved.game.state,'a',routeOf(game).residents,String(n));
    if(draw.kind==='infestation'&&draw.category===category)seeds.push(String(n));
  }
  assert.equal(seeds.length,2);
  let turn=0;
  t.mock.method(require('node:crypto'),'randomUUID',()=>seeds[turn]);
  delete require.cache[require.resolve('../route-action-commands')];
  const commands=require('../route-action-commands'),undo=require('../undo-commands');
  const reload=g=>JSON.parse(JSON.stringify(g));
  let current=reload(resolved.game);
  const decisions=[],choices=[];
  for(const [playerId,user] of [['a','actor'],['b','rival']]){
    const body={command:'explore',playerId,routeNumber:1,requestId:'roll-'+playerId,expectedVersion:current.version};
    const result=commands.execute(current,user,body,'now');
    assert.equal(result.ok,true,result.error);
    current=reload(result.game);
    assert.equal(commands.execute(current,user,body,'retry').duplicate,true);
    assert.equal(runtime.active(current.state,playerId).length,0);
    assert.equal(current.state.classStateByPlayerId.c.infamy.current,2+turn);
    assert.deepEqual(current.state.classStateByPlayerId.c.infamy.credited,['a','b'].slice(0,turn+1));
    const status=current.state.lingeringStatuses[turn];
    assert.equal(status.trigger.status,category==='money'?'resolved':'pending');
    if(!turn)assert.deepEqual(current.state.lingeringStatuses[1],original[1]);
    assert.ok(require('../referee-resolution-undo').reason(current,rootDecision));
    decisions.push(current.undoFoundation.decisions.at(-1).id);
    if(category!=='money'){
      const choice=require('../infestation-choice');
      const selection={playerId:'c',sourceStatusId:status.id,resultId:status.trigger.resultId,resourceId:'resource-'+playerId,
        requestId:'choose-'+playerId,expectedVersion:current.version};
      assert.equal(choice.execute(current,'source',{...selection,sourceStatusId:original[1-turn].id},'now').ok,false);
      const selected=choice.execute(current,'source',selection,'now');
      assert.equal(selected.ok,true,selected.error);
      current=reload(selected.game);
      assert.equal(choice.execute(current,'source',selection,'retry').duplicate,true);
      assert.ok(current.state.players[2].inventory.some(row=>row.id===selection.resourceId));
      choices.push(current.undoFoundation.decisions.at(-1).id);
    }
    turn++;
  }
  assert.equal(current.state.moneyLedger.filter(row=>row.sourceType==='insurance-fraud').length,2);
  for(const index of [1,0]){
    if(choices[index]){
      const choiceUndo=undo.execute(current,'host',{command:'undo',decisionId:choices[index],requestId:'choice-undo-'+index,expectedVersion:current.version},'later');
      assert.equal(choiceUndo.ok,true,choiceUndo.error);
      current=reload(choiceUndo.game);
    }
    const reversed=undo.execute(current,'host',{command:'undo',decisionId:decisions[index],requestId:'undo-'+index,expectedVersion:current.version},'later');
    assert.equal(reversed.ok,true,reversed.error);
    current=reload(reversed.game);
    assert.deepEqual(current.state.lingeringStatuses.find(row=>row.id===original[index].id),original[index]);
    assert.equal(current.state.classStateByPlayerId.c.infamy.current,1+index);
    if(index)assert.equal(runtime.active(current.state,'a').length,0);
  }
  assert.deepEqual(current.state.lingeringStatuses,original);
  assert.deepEqual(current.state.players.map(p=>p.inventory),originalInventories);
  assert.deepEqual(current.state.players.map(p=>p.balance),[5000,5000,5000]);
  const reversed=undo.execute(current,'host',{command:'undo',decisionId:rootDecision.id,requestId:'undo-root',expectedVersion:current.version},'later');
  assert.equal(reversed.ok,true,reversed.error);
  assert.equal(reversed.game.state.lingeringStatuses.length,0);
});
for(const category of ['money','item','token'])test(`Route ${category} hazard consumes encounter, persists and replays after undo`,t=>{
  const {game,commands}=prepare(t,category);
  game.state.players[0].perks=['Insurance Fraud','Route Cartographer'];
  const body={command:'explore',playerId:'a',routeNumber:1,requestId:'roll',expectedVersion:game.version};
  const result=commands.execute(game,'actor',body,'now');assert.equal(result.ok,true,result.error);
  let next=JSON.parse(JSON.stringify(result.game));
  const encounter=routeOf(next).encounterResults[0];
  const privateReveal=routeOf(next).privateKnowledgeByPlayerId.a;assert.equal(privateReveal.length,1);
  assert.equal(encounter.status,'lost');assert.equal(next.state.pokemonRecords.length,0);
  assert.deepEqual(routeOf(next).publicDiscoveryResidentIds,[]);
  assert.equal(next.state.v2.actionPhaseBySeriesId.Kanto.actions[0].settlementStatus,'settled');
  assert.equal(next.state.lingeringStatuses[0].trigger.status,category==='money'?'resolved':'empty');
  assert.equal(commands.execute(next,'actor',body,'retry').duplicate,true);
  const acquire=commands.execute(next,'actor',{command:'acquire',playerId:'a',actionId:result.outcome.actionId,
    requestId:'acquire',expectedVersion:next.version},'now');assert.equal(acquire.ok,false);
  assert.equal(next.state.players[0].balance,category==='money'?1400:4400);
  assert.equal((next.state.moneyLedger||[]).filter(r=>r.sourceType==='insurance-fraud').length,1);
  if(category==='money')assert.equal(next.state.players[1].balance,3100);
  const decision=next.undoFoundation?.decisions.find(row=>row.type==='undoRouteStart');assert.ok(decision);
  const undo=require('../undo-commands').execute(next,'host',{command:'undo',decisionId:decision.id,requestId:'undo',expectedVersion:next.version},'later');
  assert.equal(undo.ok,true,undo.error);next=undo.game;
  assert.equal(runtime.active(next.state,'a').length,1);
  assert.deepEqual(routeOf(next).privateKnowledgeByPlayerId,{});
  assert.ok(!next.state.moneyLedger.some(r=>r.sourceType==='insurance-fraud'));
  assert.equal(next.state.players[0].balance,1400);assert.equal(next.state.players[1].balance,100);
  const replay=commands.execute(next,'actor',{...body,requestId:'replay',expectedVersion:next.version},'later');
  assert.equal(replay.ok,true,replay.error);
  assert.equal(replay.game.state.lingeringStatuses[0].trigger.category,category);
  assert.deepEqual(routeOf(replay.game).privateKnowledgeByPlayerId.a,privateReveal);
});
test('Item theft opens only its source Trainer choice and blocks further Route play',t=>{
  const {game,commands}=prepare(t,'item');game.state.players[0].inventory=[{id:'leftovers',type:'ITEM',name:'Leftovers'}];
  const result=commands.execute(game,'actor',{command:'explore',playerId:'a',routeNumber:1,requestId:'roll',expectedVersion:1},'now');
  assert.equal(result.ok,true,result.error);
  const event=result.game.state.interactionEvents.find(row=>row.sourceType==='infestation-choice');
  assert.equal(event.actorPlayerId,'b');assert.equal(event.payload.responsesAllowed,false);
  assert.deepEqual(event.eligiblePlayerIds,[]);assert.equal(require('../interaction-situation-lifecycle').isBlocking(event),true);
  const blocked=commands.execute(result.game,'actor',{command:'explore',playerId:'a',routeNumber:1,requestId:'blocked',expectedVersion:result.game.version},'now');
  assert.equal(blocked.ok,false);
});
for(const category of ['item','token'])test(`${category} owner command persists exact transfer and supports ordered choice/Route undo`,t=>{
  const {game,commands}=prepare(t,category);
  const item={id:'resource',type:category.toUpperCase(),name:'Example',tokenRuntimeState:{kind:'cooldown',marker:'preserve'}};
  game.state.players[0].perks=['Insurance Fraud'];
  game.state.players[0].inventory=[item];
  const rolled=commands.execute(game,'actor',{command:'explore',playerId:'a',routeNumber:1,requestId:'roll',expectedVersion:1},'now');
  assert.equal(rolled.ok,true,rolled.error);
  let current=JSON.parse(JSON.stringify(rolled.game));
  assert.equal(current.state.players[0].balance,4400);
  const status=current.state.lingeringStatuses[0];
  const choice=require('../infestation-choice'),body={playerId:'b',sourceStatusId:status.id,resultId:status.trigger.resultId,
    resourceId:'resource',requestId:'choose',expectedVersion:current.version};
  const before=structuredClone(current);
  assert.equal(choice.execute(current,'actor',body,'now').status,403);
  assert.equal(choice.execute(current,'rival',{...body,resourceId:'forged'},'now').ok,false);
  assert.deepEqual(current,before);
  const selected=choice.execute(current,'rival',body,'now');assert.equal(selected.ok,true,selected.error);
  assert.deepEqual(current,before,'command must not mutate its input');
  current=JSON.parse(JSON.stringify(selected.game));
  assert.equal(current.state.players[0].balance,4400);
  assert.deepEqual(current.state.players[0].inventory,[]);assert.deepEqual(current.state.players[1].inventory,[item]);
  assert.equal(choice.execute(current,'rival',body,'retry').duplicate,true);
  const start=current.undoFoundation.decisions.find(row=>row.type==='undoRouteStart');
  assert.ok(require('../route-start-undo').reason(current,start));
  const decision=current.undoFoundation.decisions.find(row=>row.type==='undoInfestationChoice');
  let reversed=require('../undo-commands').execute(current,'host',{command:'undo',decisionId:decision.id,requestId:'undo-choice',expectedVersion:current.version},'later');
  assert.equal(reversed.ok,true,reversed.error);current=reversed.game;
  assert.equal(current.state.interactionEvents.find(row=>row.sourceType==='infestation-choice').status,'open');
  assert.deepEqual(current.state.players[0].inventory,[item]);
  assert.equal(current.state.players[0].balance,4400);
  assert.ok(current.state.moneyLedger.some(r=>r.sourceType==='insurance-fraud'));
  reversed=require('../undo-commands').execute(current,'host',{command:'undo',decisionId:start.id,requestId:'undo-route',expectedVersion:current.version},'later');
  assert.equal(reversed.ok,true,reversed.error);
  assert.equal(runtime.active(reversed.game.state,'a').length,1);
  assert.equal(reversed.game.state.players[0].balance,1400);
  assert.ok(!reversed.game.state.moneyLedger.some(r=>r.sourceType==='insurance-fraud'));
});
test('a lost first Route Pass encounter unlocks its second opportunity without acquiring a Pokemon',t=>{
  const {game,commands}=prepare(t,'money');
  game.state.temporaryVendingEffects=[{type:'upgrade',playerId:'a',locationId:'routes',series:'Kanto',gym:3,status:'active'}];
  const first=commands.execute(game,'actor',{command:'explore',playerId:'a',routeNumber:1,requestId:'first',expectedVersion:1},'now');
  assert.equal(first.ok,true,first.error);
  const child=first.game.state.v2.actionPhaseBySeriesId.Kanto.actions.find(row=>row.routePassParentId);
  const next=commands.execute(first.game,'actor',{command:'draw',playerId:'a',opportunityId:child.opportunityId,requestId:'second',expectedVersion:first.game.version},'now');
  assert.equal(next.ok,true,next.error);assert.equal(routeOf(next.game).encounterResults.length,2);
  assert.equal(next.game.state.pokemonRecords.length,0);
  const lost=routeOf(next.game).encounterResults.find(row=>row.status==='lost');
  const action=next.game.state.v2.actionPhaseBySeriesId.Kanto.actions.find(row=>row.resultId===lost.resultId);
  const reroll=require('../route-roll-commands').execute(next.game,'actor',{command:'duplicate-reroll',playerId:'a',
    actionId:action.actionId,requestId:'escape',expectedVersion:next.game.version},'now');
  assert.equal(reroll.ok,false);
});
test('browser saves cannot forge or remove an Infestation theft choice',t=>{
  const {game,commands}=prepare(t,'item');game.state.players[0].inventory=[{id:'item',type:'ITEM',name:'Leftovers'}];
  const result=commands.execute(game,'actor',{command:'explore',playerId:'a',routeNumber:1,requestId:'roll',expectedVersion:1},'now');
  assert.equal(result.ok,true,result.error);
  const forged=structuredClone(result.game.state);forged.interactionEvents=[];
  assert.ok(require('../referee-legacy-authority').snapshotConflict(result.game,forged));
});

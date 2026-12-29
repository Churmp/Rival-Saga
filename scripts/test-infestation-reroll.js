'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const runtime=require('../infestation-runtime');
function fixture() {
  const residents = ["Pikachu", "Eevee", "Abra"].map(name => ({ residentId: name, speciesId: name.toLowerCase(), displayName: name, permanent: true, encounterWeight: 1, battleTier: { id: "lc" }, routeId: "route-1" }));
  const result = { resultId: "result", playerId: "a", opportunityId: "opportunity", routeId: "route-1", routeNumber: 1, status: "unresolved", currentRevision: 1,
    revisions: [{ ...residents[0], revisionNumber: 1 }], publicDiscoveryEvents: [], finalizedAcquisitionId: "" };
  return { version: 1, members: [{ userId: "host", role: "owner" }, { userId: "actor" }], state: { series: "Kanto", gym: 3, currentPhase: "action", phaseState: {}, log: [],
    players: [{ id: "a", name: "A", siteUserId: "actor", inventory: [{ id: "token", canonicalId: "reroll-token" }] }],
    pokemonRecords: [{ id: "owned", trainerId: "a", name: "Pikachu", status: "Active" }],
    v2: { actionPhaseBySeriesId: { Kanto: { actions: [{ actionId: "action", playerId: "a", gym: 3, resultId: "result" }] } },
      routeEffectOperationsBySeriesId: { Kanto: [] }, routeEncounterBySeriesId: { Kanto: { seriesId: "Kanto", revision: 1, counters: {}, routes: [{ routeId: "route-1", routeNumber: 1, residents,
        suppressions: [], publicDiscoveryResidentIds: ["Pikachu"], pendingEncounterOpportunities: [{ opportunityId: "opportunity", playerId: "a", status: "consumed", temporaryResidents: [] }], encounterResults: [result] }] } } } } };
}
const resultOf=game=>game.state.v2.routeEncounterBySeriesId.Kanto.routes[0].encounterResults[0];
for(const position of [1,2])test('Déjà Vu ends immediately on Infestation roll '+position+' and replays the loss after undo',t=>{
  let game=fixture();
  const s=game.state,owner=s.players[0];
  Object.assign(owner,{balance:1500,perks:['Déjà Vu','Insurance Fraud']});
  s.players.push({id:'b',name:'Blair',balance:100,inventory:[]});
  const hazard=runtime.establish(s,{actorPlayerId:'b',targetPlayerId:'a',sourceEffectId:'source'},'now');
  if(position===2)require('../token-control-effects').resolveSafeguard(s,{actorPlayerId:'a',targetPlayerId:'a'},
    {series:s.series,gym:s.gym,phase:'action',makeId:()=>'shield'});
  let count=0;
  t.mock.method(runtime,'draw',(_s,id,pool)=>{
    assert.equal(id,'a');assert.ok(!pool.some(r=>r.residentId==='Pikachu'));
    assert.ok(++count<=position,'no further rolls after Infestation');
    return count===position?{kind:'infestation',id:hazard.id,category:'money'}:{kind:'resident',id:'Eevee'};
  });
  const req={command:'duplicate-reroll',actionId:'action',playerId:'a',requestId:'roll',expectedVersion:game.version};
  const commands=require('../route-roll-commands'),first=commands.execute(game,'actor',req,'now');
  assert.ok(first.ok,first.error);game=JSON.parse(JSON.stringify(first.game));
  const result=resultOf(game);
  assert.equal(count,position);assert.equal(result.status,'lost');assert.equal(result.dejaVu,undefined);
  assert.equal(result.revisions.length,2);assert.equal(result.revisions[1].hazardId,hazard.id);
  assert.equal(game.state.lingeringStatuses[0].trigger.safeguardBlocked,position===2);
  assert.equal(game.state.players[0].balance,position===2?4500:1500);
  assert.equal(game.state.players[1].balance,position===2?100:3100);
  assert.ok(commands.execute(game,'actor',req,'retry').duplicate);
  assert.equal(commands.execute(game,'actor',{...req,command:'deja-vu-choose',residentId:'Eevee',requestId:'escape',expectedVersion:game.version},'later').ok,false);
  const undo=require('../undo-commands').execute(game,'host',{command:'undo',decisionId:game.undoFoundation.decisions.at(-1).id,requestId:'undo',expectedVersion:game.version},'later');
  assert.ok(undo.ok,undo.error);game=undo.game;
  assert.equal(resultOf(game).status,'unresolved');assert.equal(runtime.active(game.state,'a').length,1);
  assert.equal(game.state.players[0].balance,1500);
  const again=commands.execute(game,'actor',{...req,requestId:'replay',expectedVersion:game.version},'later');
  assert.ok(again.ok,again.error);assert.equal(resultOf(again.game).status,'lost');assert.equal(count,position);
});
for(const command of ['token-reroll','fisherman-reroll','encounter-expert','type-collector'])test(`${command} can hit Infestation, settles immediately and replays through undo`,t=>{
  let game=fixture();game.state.players[0].balance=1500;
  game.state.players.push({id:'b',name:'B',siteUserId:'rival',inventory:[],balance:100});game.members.push({userId:'rival'});
  runtime.establish(game.state,{actorPlayerId:'b',targetPlayerId:'a',sourceEffectId:'hazard'},'now');
  game.state.players[0].perks=['Insurance Fraud'];
  if(command==='fisherman-reroll'){require('./fisherman-class-fixture')(game.state);game.state.pokemonRecords=[];resultOf(game).revisions[0].types=['Water'];}
  const pool=game.state.v2.routeEncounterBySeriesId.Kanto.routes[0].residents.filter(row=>row.residentId!=='Pikachu');
  let seed;for(let n=0;n<1000;n++){const pick=runtime.draw(game.state,'a',pool,String(n));if(pick.kind==='infestation'&&pick.category==='money'){seed=String(n);break;}}
  // Force only the hazard draw, keeping independent decision and log IDs.
  const draw=runtime.draw,commands=require('../route-roll-commands');
  assert.ok(seed);let fixed=seed;
  t.mock.method(runtime,'draw',(state,id,pool)=>draw(state,id,pool,fixed));
  let expert={};
  if(command==='encounter-expert'||command==='type-collector'){
    const ranger=command==='encounter-expert',className=ranger?'Ranger':'Collector';
    Object.assign(game.state.players[0],{trainerClass:className,trainerClassInstanceId:'source'});
    game.state.classStateByPlayerId={a:{className,instanceId:'source'}};
    Object.assign(game.state.v2.actionPhaseBySeriesId.Kanto.actions[0],{type:'route-exploration',opportunityId:'opportunity'});
    expert={expertKey:require(ranger?'../class-encounter-expert':'../class-collector').offers(game,'a')[0].key};
  }
  Object.assign(game.state.players[1],{trainerClass:'Rival',trainerClassInstanceId:'rival'});
  (game.state.classStateByPlayerId||={}).b={className:'Rival',instanceId:'rival',infamy:{current:0,max:5}};
  const run=requestId=>commands.execute(game,'actor',{command,playerId:'a',actionId:'action',...expert,tokenId:command==='token-reroll'?'token':'',requestId,expectedVersion:game.version},'now');
  const settle=()=>{game=require('./referee-response-fixture').passAll(game);const event=game.state.interactionEvents.find(row=>row.payload?.tokenId==='reroll-token'&&row.status==='open');
    const result=require('../referee-resolution-command').apply(game,{requestId:'resolve-'+game.version,expectedVersion:game.version,
      activityId:event.id,promptId:'event:'+event.id,playerId:'a'},'now');assert.equal(result.ok,true,result.error);game=result.game;};
  const first=run('first');assert.equal(first.ok,true,first.error);game=first.game;
  if(command==='token-reroll'){assert.equal(resultOf(game).status,'unresolved');settle();}
  game=JSON.parse(JSON.stringify(game));assert.equal(resultOf(game).status,'lost');assert.equal(resultOf(game).currentRevision,2);
  assert.equal(game.state.players[0].balance,1500);assert.equal(game.state.players[1].balance,3100);
  assert.equal(game.state.classStateByPlayerId.b.infamy.current,1);
  assert.equal(run('escape').ok,false);
  const decision=game.undoFoundation.decisions.at(-1);
  const undo=require('../undo-commands').execute(game,'host',{command:command==='token-reroll'?'undo-referee-use':'undo',decisionId:decision.id,
    requestId:'undo',expectedVersion:game.version},'later');assert.equal(undo.ok,true,undo.error);game=undo.game;
  assert.equal(resultOf(game).status,'unresolved');assert.equal(game.state.players[0].balance,1500);
  assert.equal(runtime.active(game.state,'a').length,1);
  assert.ok(!(game.state.moneyLedger||[]).some(row=>row.sourceType==='insurance-fraud'));
  assert.equal(game.state.classStateByPlayerId.b.infamy.current,0);
  fixed=seed+'-replay';
  const replay=run('replay');assert.equal(replay.ok,true,replay.error);game=replay.game;if(command==='token-reroll')settle();
  assert.equal(resultOf(game).status,'lost');assert.equal(game.state.lingeringStatuses[0].trigger.category,'money');
  assert.equal(game.state.classStateByPlayerId.b.infamy.current,1);
});

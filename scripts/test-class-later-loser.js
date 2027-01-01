'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const route=require('../route-action-commands'),undo=require('../undo-commands');
const later=require('../class-later-loser');
const save=g=>JSON.parse(JSON.stringify(g));
function setup(breeder=false){
  const game=require('./premium-route-fixture')(),s=game.state;
  s.players[0].trainerClass=s.classStateByPlayerId.a.className='Rival';
  s.classStateByPlayerId.a.infamy={current:2,max:5};
  s.pokemonRecords=['Charizard','Garchomp','Caterpie','Sylveon'].map((name,i)=>({id:'p'+i,name,status:'Active',rosterType:'Active',trainerId:'a'}));
  s.players[0].pokemonIds=s.pokemonRecords.map(p=>p.id);
  s.v2.routeEncounterBySeriesId.Kanto.routes[0].privateKnowledgeByPlayerId.a=['caterpie'];
  if(breeder){
    s.players.push({id:'b',siteUserId:'breeder',name:'Breeder',trainerClass:'Breeder',balance:1000,inventory:[]});
    game.members.push({userId:'breeder'});
  }
  const visit=route.execute(game,'alice',{command:'explore',playerId:'a',routeNumber:1,requestId:'visit',expectedVersion:game.version},'now');
  assert.ok(visit.ok,visit.error);
  assert.ok(!visit.outcome.resultId);
  return {g:visit.game,c:{command:'later-loser',playerId:'a',releaseIds:['p0','p1'],residentId:'caterpie',
    requestId:'select',opportunityId:visit.outcome.opportunityId,expectedVersion:visit.game.version}};
}
function reverse(g){
  const d=g.undoFoundation.decisions.findLast(r=>r.status==='available');
  const result=undo.execute(g,'host',{command:'undo',decisionId:d.id,requestId:'undo'+g.version,expectedVersion:g.version},'later');
  assert.ok(result.ok,result.error);
  return save(result.game);
}
test('Later, Loser validates both releases, spends once, restores payment and pending Route on host undo',()=>{
  const {g,c}=setup();
  const delivery=require('../private-gameplay-delivery');
  assert.ok(delivery.project(g,'alice').laterLoser.a.includes('p0'));
  assert.deepEqual(delivery.project(g,'host').laterLoser,{});
  assert.equal(route.execute(g,'host',c,'now').status,403);
  for(const patch of [{releaseIds:['p0','p0']},{releaseIds:['p0','p2']},{tokenId:'forged'},{residentId:'eevee'}])
    assert.equal(route.execute(g,'alice',{...c,...patch},'now').ok,false);
  for(const edit of [s=>s.classStateByPlayerId.a.infamy.current=0,s=>s.pokemonRecords[0].teamLocked=true,
    s=>s.pokemonRecords[0].trainerId='b',s=>s.pokemonRecords[0].paintedCopy=true]){
    const changed=save(g);edit(changed.state);
    assert.equal(route.execute(changed,'alice',c,'now').ok,false);
  }
  const use=route.execute(g,'alice',c,'now');
  assert.ok(use.ok,use.error);
  const used=save(use.game),s=used.state;
  assert.equal(route.execute(used,'alice',c,'now').duplicate,true);
  assert.equal(route.execute(used,'alice',{...c,releaseIds:['p1','p0']},'now').ok,false);
  assert.equal(s.classStateByPlayerId.a.infamy.current,1);
  assert.deepEqual(s.players[0].inventory,[]);
  assert.deepEqual(s.pokemonRecords.filter(p=>p.status==='Released').map(p=>p.id),c.releaseIds);
  assert.equal(s.v2.routeEncounterBySeriesId.Kanto.routes[0].encounterResults[0].revisions[0].residentId,'caterpie');
  assert.deepEqual(later.options(used,'a'),[]);
  const restored=reverse(used);
  assert.deepEqual(restored.state.pokemonRecords,g.state.pokemonRecords);
  assert.deepEqual(restored.state.players,g.state.players);
  assert.deepEqual(restored.state.classStateByPlayerId,g.state.classStateByPlayerId);
  assert.equal(restored.state.v2.routeEncounterBySeriesId.Kanto.routes[0].pendingEncounterOpportunities[0].status,'pending');
  assert.ok(later.options(restored,'a').includes('p0'));
});
function respond(game,choice){
  const event=game.state.interactionEvents.find(e=>e.status==='open');
  const result=require('../roster-commands').execute(game,'breeder',{command:'shelter-response',choice,playerId:'b',activityId:event.id,requestId:'reply'+game.version,expectedVersion:game.version},'later');
  assert.ok(result.ok,result.error);
  return save(result.game);
}
for(const second of [false,true])for(const choice of ['replace','abandon'])test('Shelter intercepts '+(second?'second':'first')+' release, '+choice+' and host undo restores both',()=>{
  const {g,c}=setup(true);
  const opened=save(route.execute(g,'alice',c,'now').game);
  const before=second?respond(opened,'pass'):opened;
  const rescued=respond(before,'claim'),menu=require('../private-gameplay-delivery').project(rescued,'alice').shelterReplacement;
  assert.deepEqual(menu.donors.map(d=>d.id),['p3']);
  const answer=require('../roster-commands').execute(rescued,'alice',{command:'shelter-response',choice,playerId:'a',
    activityId:menu.activityId,requestId:'decision',expectedVersion:rescued.version,replacement:{donorId:'p3'}},'later');
  assert.ok(answer.ok,answer.error);
  const result=save(answer.game),s=result.state;
  assert.equal(s.pokemonRecords.find(p=>p.id===(second?'p1':'p0')).rosterType,'Daycare');
  assert.equal(s.pokemonRecords.find(p=>p.id===(second?'p0':'p1')).status,'Released');
  assert.equal(s.classStateByPlayerId.a.infamy.current,1);
  assert.deepEqual(later.options(result,'a'),[]);
  assert.equal(s.pokemonRecords.find(p=>p.id==='p3').status,choice==='replace'?'Released':'Active');
  if(choice==='abandon')assert.equal(s.v2.routeEncounterBySeriesId.Kanto.routes[0].pendingEncounterOpportunities[0].status,'pending');
  else assert.equal(s.v2.routeEncounterBySeriesId.Kanto.routes[0].encounterResults.length,1);
  const reopened=reverse(choice==='replace'?reverse(result):result);
  assert.ok(reopened.state.interactionEvents.find(e=>e.id===menu.activityId).payload.replacement);
  const restored=reverse(reopened);
  assert.deepEqual(restored.state.pokemonRecords,before.state.pokemonRecords);
  assert.deepEqual(restored.state.players,before.state.players);
  assert.deepEqual(restored.state.classStateByPlayerId,before.state.classStateByPlayerId);
  assert.ok(later.options(restored,'a').includes('p0'));
});
test('Later, Loser resumes exactly once after two Shelter passes and undo reopens the response',()=>{
  const {g,c}=setup(true);
  const start=route.execute(g,'alice',c,'now');
  assert.ok(start.outcome?.pendingShelter,start.error);
  const passed=respond(save(start.game),'pass');
  const result=respond(passed,'pass');
  assert.equal(result.state.classStateByPlayerId.a.infamy.current,1);
  assert.deepEqual(reverse(reverse(result)).state.pokemonRecords,passed.state.pokemonRecords);
});

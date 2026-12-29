'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const route=require('../route-action-commands'),undo=require('../undo-commands'),groups=require('../action-undo-groups'),timing=require('../provisional-declaration-runtime');
function setup(){
  const state={series:'Kanto',gym:3,currentPhase:'action',phaseState:{},log:[],players:[{id:'a',siteUserId:'actor',name:'A',balance:1000,trainerClass:'Birdkeeper',inventory:[]}],
    pokemonRecords:['Pidgey','Pidgeotto','Fearow'].map((name,i)=>({id:'p'+i,name,trainerId:'a',status:'Active',rosterType:'Active'})),
    v2:{routeEncounterBySeriesId:{Kanto:{seriesId:'Kanto',revision:0,counters:{},routes:[{routeId:'route-5',routeNumber:5,
    residents:['Pikachu','Gastly','Abra'].map(name=>({residentId:name,speciesId:name.toLowerCase(),displayName:name,permanent:true,encounterWeight:1,battleTier:{id:'lc'},routeId:'route-5'})),
    pendingEncounterOpportunities:[],encounterResults:[],publicDiscoveryResidentIds:[],privateKnowledgeByPlayerId:{},suppressions:[]}]}}}};
  require('../team-rule-context').syncOwnershipLists(state,'a');
  timing.actionGymState(state,{create:true}).turnOrderPlayerIds=['a'];
  return {version:1,members:[{userId:'host',role:'owner'},{userId:'actor'}],state};
}
let n=0;
function run(api,g,c,user='actor'){const input={playerId:'a',expectedVersion:g.version,requestId:'fly-test'+(++n),...c};const r=api.execute(g,user,input,'now');assert.equal(r.ok,true,r.error);const saved=JSON.parse(JSON.stringify(r.game));assert.equal(api.execute(saved,user,input,'retry').duplicate,true);return saved;}
const start={command:'explore',routeNumber:5,flyMaterialIds:['p0','p1']};
const current=g=>Object.values(g.flyVisits)[0];
test('a Flying Fly pick offers Flock Bonus to its owner and Activity Log reverses the entire visit',()=>{
 const original=setup(),resident=original.state.v2.routeEncounterBySeriesId.Kanto.routes[0].residents[0];
 Object.assign(resident,{residentId:'Starly',speciesId:'starly',displayName:'Starly'});
 let g=run(route,original,start);
 g=run(route,g,{command:'fly-claim',opportunityId:current(g).opportunityId,residentIds:['Starly','Abra']});
 const [offer]=require('../acquisition-reward-choices').offers(g,'a',true);assert.equal(offer.name,'Starly');
 g=run(require('../roster-commands'),g,{command:offer.command,pokemonId:offer.pokemonId,sourceId:offer.sourceId,choice:'take'});
 const group=groups.groups(g)[0];assert.equal(group.decisionIds.length,3);
 const reversal=undo.execute(g,'host',{command:'undo-action',decisionId:group.id,expectedVersion:g.version,requestId:'all'},'later');
 assert.ok(reversal.ok,reversal.error);assert.deepEqual(reversal.game.state.pokemonRecords,original.state.pokemonRecords);
 assert.equal(require('../class-flock-bonus').available(reversal.game,'a'),true);
});
test('a larger Route offers four distinct residents and neither Ball can attach after the optional reroll',()=>{
 const original=setup(),pool=original.state.v2.routeEncounterBySeriesId.Kanto.routes[0].residents;
 for(const name of ['Eevee','Sandshrew','Diglett'])pool.push({...pool[0],residentId:name,speciesId:name.toLowerCase(),displayName:name});
 let game=run(route,original,start);
 const first=current(game),opportunityId=first.opportunityId;
 assert.equal(new Set(first.options.map(r=>r.id)).size,4);
 game=run(route,game,{command:'fly-reroll',opportunityId,materialId:'p2'});
 assert.equal(new Set(current(game).options.map(r=>r.id)).size,4);
 for(const kind of ['move','ability']){
   const result=route.execute(game,'actor',{command:'encounter-ball',kind,name:kind==='move'?'Surf':'Levitate',tokenId:'ball',playerId:'a',requestId:kind,opportunityId,expectedVersion:game.version},'now');
   assert.equal(result.ok,false);assert.match(result.error,/Fly/);
 }
});
test('a Fly release opens recovery for Professor and grouped undo removes its untouched offer',()=>{
 const original=setup();
 original.state.players.push({id:'b',name:'Professor',trainerClass:'Professor',balance:1000,inventory:[]});
 const game=run(route,original,start);
 const event=game.state.interactionEvents.find(e=>e.payload?.releaseRecovery);
 assert.deepEqual(event.payload.releasedIds,start.flyMaterialIds);
 const result=undo.execute(game,'host',{command:'undo-action',requestId:'recover-undo',expectedVersion:game.version,decisionId:groups.groups(game)[0].id},'later');
 assert.equal(result.ok,true,result.error);
 assert.deepEqual(result.game.state.pokemonRecords,original.state.pokemonRecords);
 assert.ok(!result.game.state.interactionEvents?.some(e=>e.id===event.id));
});
test('Fly: short pool, Ball rejection, reroll, two acquisitions, grouped undo and retained replay',()=>{
 const original=setup();let g=run(route,original,start),v=current(g);
 assert.equal(v.options.length,3);assert.equal(g.state.pokemonRecords.filter(p=>p.status==='Released').length,2);
 for(const kind of ['move','ability']){
  const r=route.execute(g,'actor',{command:'encounter-ball',playerId:'a',opportunityId:v.opportunityId,requestId:kind,expectedVersion:g.version,tokenId:'ball',kind,name:'Surf'},'now');
  assert.equal(r.ok,false);assert.match(r.error,/Fly/);
 }
 const first=v.options;
 g=run(route,g,{command:'fly-reroll',opportunityId:v.opportunityId,materialId:'p2'});const second=current(g).options;
 g=run(route,g,{command:'fly-claim',opportunityId:v.opportunityId,residentIds:second.slice(0,2).map(o=>o.id)});
 assert.equal(g.state.rosterAcquisitions.filter(r=>r.kind==='fly').length,2);
 const group=groups.groups(g)[0];assert.equal(group.decisionIds.length,3);
 const r=undo.execute(g,'host',{command:'undo-action',requestId:'group',expectedVersion:g.version,decisionId:group.id},'later');
 assert.equal(r.ok,true,r.error);g=r.game;assert.deepEqual(g.state.pokemonRecords,original.state.pokemonRecords);
 assert.equal(g.state.rosterAcquisitions?.length||0,0);
 g=run(route,g,start);assert.deepEqual(current(g).options,first);
 g=run(route,g,{command:'fly-reroll',opportunityId:current(g).opportunityId,materialId:'p2'});assert.deepEqual(current(g).options,second);
});

test('Infestation loses the entire Fly encounter; undo restores hazard, costs and Action',()=>{
 const g=setup(),s=g.state;s.players.push({id:'b',name:'B',balance:1000,inventory:[]});
 require('./double-major-test-fixture')(s,'b','Rival');
 const hazard=require('../infestation-runtime');hazard.establish(s,{actorPlayerId:'b',targetPlayerId:'a',sourceEffectId:'h'},'now');
 s.v2.routeEncounterBySeriesId.Kanto.routes[0].residents=[];
 const done=run(route,g,start),v=current(done);
 assert.equal(v.status,'lost');assert.deepEqual(v.options,[]);
 assert.equal(done.state.doubleMajor.byPlayerId.b.infamy.current,1);
 assert.equal(g.state.doubleMajor.byPlayerId.b.infamy,undefined);
 assert.equal(route.execute(done,'actor',{command:'fly-claim',playerId:'a',requestId:'claim',expectedVersion:done.version,opportunityId:v.opportunityId,residentIds:[]},'now').ok,false);
 const corrected=undo.execute(done,'host',{command:'undo-action',requestId:'undo',decisionId:groups.groups(done)[0].id,expectedVersion:done.version},'later');
 assert.equal(corrected.ok,true,corrected.error);
 assert.deepEqual(corrected.game.state.players,g.state.players);assert.deepEqual(corrected.game.state.lingeringStatuses,g.state.lingeringStatuses);
 assert.deepEqual(corrected.game.state.doubleMajor,g.state.doubleMajor);
});
test('Fly rejects unauthorized, stale, duplicate or ineligible materials, repeated rerolls and unoffered picks',()=>{
 const g=setup(),before=structuredClone(g);
 for(const [user,ids] of [['host',['p0','p1']],['actor',['p0','p0']],['actor',['p0','missing']]]){
  const r=route.execute(g,user,{...start,flyMaterialIds:ids,playerId:'a',expectedVersion:g.version,requestId:'try'},'now');assert.equal(r.ok,false);assert.deepEqual(g,before);
 }
 const opened=run(route,g,start),v=current(opened);
 const c={command:'fly-reroll',opportunityId:v.opportunityId,materialId:'p2'};
 const rerolled=run(route,opened,c);
 for(const body of [c,{command:'fly-claim',opportunityId:v.opportunityId,residentIds:['not-offered']}])assert.equal(route.execute(rerolled,'actor',{...body,playerId:'a',expectedVersion:rerolled.version,requestId:'bad'},'now').ok,false);
 assert.equal(route.execute(rerolled,'actor',{command:'fly-claim',opportunityId:v.opportunityId,residentIds:[],playerId:'a',expectedVersion:opened.version,requestId:'stale'},'now').ok,false);
 const done=run(route,rerolled,{command:'fly-claim',opportunityId:v.opportunityId,residentIds:[]});
 assert.equal(current(done).status,'completed');assert.deepEqual(current(done).acquired,[]);
});
test('Rescue Shelter can intercept before either Fly material is released or the Action is spent',()=>{
 const g=setup();g.state.players.push({id:'b',siteUserId:'breeder',name:'Breeder',trainerClass:'Breeder',balance:1000,inventory:[]});g.members.push({userId:'breeder'});
 const opened=run(route,g,start);
 assert.equal(opened.state.pokemonRecords.filter(p=>p.status==='Released').length,0);assert.equal(current({...opened,flyVisits:{}}),undefined);
 const event=opened.state.interactionEvents.find(e=>e.status==='open');
 const r=require('../roster-commands').execute(opened,'breeder',{command:'shelter-response',choice:'claim',playerId:'b',activityId:event.id,requestId:'rescue',expectedVersion:opened.version},'later');
 assert.equal(r.ok,true,r.error);assert.equal(r.game.state.pokemonRecords.find(p=>p.id==='p0').rosterType,'Daycare');
 assert.equal(r.game.state.pokemonRecords.find(p=>p.id==='p1').status,'Active');assert.equal(r.game.flyVisits,undefined);
});
test('two Shelter passes resume Fly once; each material stays owned until both responses clear',()=>{
 const g=setup();g.state.players.push({id:'b',siteUserId:'breeder',name:'Breeder',trainerClass:'Breeder',balance:1000,inventory:[]});g.members.push({userId:'breeder'});
 let game=run(route,g,start);
 for(const target of ['p0','p1']){
  const event=game.state.interactionEvents.find(e=>e.status==='open');assert.ok(event);
  assert.equal(game.state.pokemonRecords.find(p=>p.id===target).status,'Active');
  const r=require('../roster-commands').execute(game,'breeder',{command:'shelter-response',choice:'pass',playerId:'b',activityId:event.id,requestId:'pass'+target,expectedVersion:game.version},'later');
  assert.equal(r.ok,true,r.error);game=JSON.parse(JSON.stringify(r.game));
 }
 assert.equal(current(game).options.length,3);assert.equal(game.state.pokemonRecords.filter(p=>p.status==='Released').length,2);
});
test('individual claim and reroll undo retain exact identities, previous options and earlier Pokémon history',()=>{
 const g=setup();g.state.pokemonLog=[{id:'existing',notes:'Earlier acquisition'}];
 let game=run(route,g,start);const first=current(game).options,opportunityId=current(game).opportunityId;
 game=run(route,game,{command:'fly-reroll',opportunityId,materialId:'p2'});const second=current(game).options;
 const chosen={command:'fly-claim',opportunityId,residentIds:[second[0].id]};
 const correct=g=>{const r=undo.execute(g,'host',{command:'undo',decisionId:g.undoFoundation.decisions.findLast(d=>d.status==='available').id,expectedVersion:g.version,requestId:'u'+(++n)},'later');assert.equal(r.ok,true,r.error);return r.game;};
 game=run(route,game,chosen);const acquired=current(game).acquired;
 game=correct(game);assert.deepEqual(game.state.pokemonLog,g.state.pokemonLog);assert.deepEqual(current(game).options,second);
 game=run(route,game,chosen);assert.deepEqual(current(game).acquired,acquired);
 game=correct(correct(game));assert.equal(game.state.pokemonRecords.find(p=>p.id==='p2').status,'Active');assert.deepEqual(current(game).options,first);
});

const lucky=require('../perk-lucky-break');
const seriesRoute=g=>g.state.v2.routeEncounterBySeriesId.Kanto.routes[0];
const correct=g=>run(undo,g,{command:'undo',decisionId:g.undoFoundation.decisions.findLast(d=>d.status==='available').id},'host');
const correctAll=g=>run(undo,g,{command:'undo-action',decisionId:groups.groups(g)[0].id},'host');
function luckyRoom(){
  const g=setup(),residents=seriesRoute(g).residents;
  g.state.players[0].perks=['Lucky Break'];
  for(const name of ['Eevee','Sandshrew','Diglett'])residents.push({...residents[0],residentId:name,speciesId:name.toLowerCase(),displayName:name});
  return g;
}
const tryFly=(g,command,fields={},user='actor')=>route.execute(g,user,{playerId:'a',command,opportunityId:current(g).opportunityId,
  expectedVersion:g.version,requestId:'attempt-'+ ++n,...fields},'now');
const compareFly=(g,residentId,command='fly-lucky')=>run(route,g,{command,opportunityId:current(g).opportunityId,residentId});
for(const keep of [true,false])test('Fly · Lucky Break changes one option, private choices, retry, exact replay and undo · keep original '+keep,()=>{
  const room=luckyRoom(),g=run(route,room,start),{options,opportunityId}=current(g);
  assert.ok(current(g).luckyEligible);
  const {id:residentId}=options[1];
  assert.equal(tryFly(g,'fly-lucky',{residentId},'host').status,403);
  for(const fields of [{residentId:'bogus'},{residentId,materialId:'p2'},{residentId,expectedVersion:1}])
    assert.equal(tryFly(g,'fly-lucky',fields).ok,false);
  const rolled=compareFly(g,residentId),comparison=current(rolled).luckyComparison;
  assert.equal(comparison.index,1);
  assert.ok(options.every(o=>o.id!==comparison.reroll.id));
  assert.deepEqual(seriesRoute(rolled).publicDiscoveryResidentIds,seriesRoute(g).publicDiscoveryResidentIds);
  const view=user=>require('../private-gameplay-delivery').project(rolled,user).flyOptions;
  assert.deepEqual(view('host'),[]);
  assert.deepEqual(view('actor')[0].pending.luckyComparison,comparison);
  assert.equal(lucky.availableForPlayer(rolled.state,'a'),false);
  assert.deepEqual(rolled.state.pokemonRecords,g.state.pokemonRecords);
  for(const [cmd,fields] of [['fly-claim',{residentIds:[]}],['fly-reroll',{materialId:'p2'}],['fly-lucky',{residentId}],['fly-keep',{residentId:options[0].id}]])
    assert.equal(tryFly(rolled,cmd,fields).ok,false);
  const winner=keep?options[1]:comparison.reroll;
  const chosen=compareFly(rolled,winner.id,'fly-keep');
  assert.deepEqual(current(chosen).options,[options[0],winner,...options.slice(2)]);
  assert.equal(seriesRoute(chosen).publicDiscoveryResidentIds.includes(comparison.reroll.id),!keep);
  assert.equal(current(chosen).rerolled,false);
  assert.equal(tryFly(chosen,'fly-lucky',{residentId:winner.id}).ok,false);
  const acquired=run(route,chosen,{command:'fly-claim',opportunityId,residentIds:[winner.id,options[3].id]});
  assert.deepEqual(current(acquired).acquired.map(id=>acquired.state.pokemonRecords.find(p=>p.id===id).name),[winner.name,options[3].name]);
  assert.deepEqual(current(correct(correct(acquired))),current(rolled));
  const paid=correct(rolled);
  assert.deepEqual(current(paid),current(g));
  assert.ok(lucky.availableForPlayer(paid.state,'a'));
  assert.deepEqual(current(compareFly(paid,options[0].id)).luckyComparison.reroll,comparison.reroll);
  const reset=correctAll(acquired);
  assert.deepEqual(reset.state.pokemonRecords,room.state.pokemonRecords);
  assert.ok(lucky.availableForPlayer(reset.state,'a'));
  const again=run(route,reset,start);
  assert.deepEqual(current(again).options,options);
  assert.deepEqual(current(compareFly(again,residentId)).luckyComparison,comparison);
});
test('Fly · the full reroll has its own cost and never refreshes Lucky Break',()=>{
  const first=run(route,luckyRoom(),start),{opportunityId,options}=current(first);
  const full={command:'fly-reroll',materialId:'p2',opportunityId};
  const compared=compareFly(first,options[0].id);
  const kept=compareFly(compared,options[0].id,'fly-keep');
  const rerolled=run(route,kept,full);
  assert.equal(rerolled.state.pokemonRecords.filter(p=>p.status==='Released').length,3);
  assert.equal(tryFly(rerolled,'fly-lucky',{residentId:current(rerolled).options[0].id}).ok,false);
  assert.equal(lucky.availableForPlayer(correct(rerolled).state,'a'),false);
  const passed=run(route,first,full);
  assert.ok(current(passed).luckyEligible);
  const after=compareFly(passed,current(passed).options[2].id);
  assert.deepEqual(current(correct(after)),current(passed));
  assert.ok(lucky.availableForPlayer(correctAll(after).state,'a'));
});
test('Fly · short offer, suppression and prior use cannot spend a charge or draw an excluded resident',()=>{
  const short=setup();short.state.players[0].perks=['Lucky Break'];
  const used=luckyRoom();
  used.state=lucky.spendWheel(used.state,{id:'prior',playerId:'a'});
  for(const room of [short,used]){
    const g=run(route,room,start);
    assert.ok(!current(g).luckyEligible);
    assert.equal(tryFly(g,'fly-lucky',{residentId:current(g).options[0].id}).ok,false);
    assert.equal(lucky.availableForPlayer(g.state,'a'),room===short);
  }
  const room=luckyRoom();
  seriesRoute(room).suppressions.push({suppressionId:'repel',status:'active',residentIds:['Diglett']});
  const g=run(route,room,start),draw=compareFly(g,current(g).options[0].id);
  const {options,luckyComparison}=current(draw);
  assert.ok([...options,luckyComparison.reroll].every(o=>o.id!=='Diglett'));
});
test('Fly · Lucky Break Infestation loses all options, keeps releases, honors Safeguard, pays Insurance Fraud and replays',t=>{
  const room=luckyRoom(),s=room.state,hazards=require('../infestation-runtime');
  s.players[0].perks.push('Insurance Fraud');
  s.players.push({id:'b',name:'B',inventory:[],balance:0});
  const hazard=hazards.establish(s,{actorPlayerId:'b',targetPlayerId:'a',sourceEffectId:'trap'},'now');
  require('../token-control-effects').resolveSafeguard(s,{actorPlayerId:'a',targetPlayerId:'a'},{series:s.series,gym:s.gym,phase:'action',makeId:()=>'shield'});
  let hits=0;
  t.mock.method(hazards,'draw',(state,id,pool,seed)=>{
    if(seed.endsWith(':lucky')){hits++;return {kind:'infestation',id:hazard.id,category:'money'};}
    return {kind:'resident',id:pool[0].residentId};
  });
  const g=run(route,room,start),options=current(g).options;
  const lost=compareFly(g,options[0].id);
  assert.equal(current(lost).status,'lost');
  assert.deepEqual(current(lost).options,[]);
  assert.equal(tryFly(lost,'fly-claim',{residentIds:[options[0].id]}).ok,false);
  assert.deepEqual(lost.state.players.map(p=>p.balance),[4000,0]);
  assert.equal(lost.state.pokemonRecords.filter(p=>p.status==='Released').length,2);
  assert.equal(lucky.availableForPlayer(lost.state,'a'),false);
  const restored=correct(lost);
  assert.deepEqual(restored.state.players,g.state.players);
  assert.deepEqual(restored.state.lingeringStatuses,g.state.lingeringStatuses);
  assert.deepEqual(current(restored),current(g));
  assert.ok(lucky.availableForPlayer(restored.state,'a'));
  const replay=compareFly(run(route,correctAll(lost),start),options[3].id);
  assert.equal(current(replay).status,'lost');
  assert.equal(hits,1);
});

test('Fly keeps both Fighting picks before separate Lucky Break windows and reverses as one Action',()=>{
 const original=setup(),s=original.state,picks=require('../class-bonus-choice');
 s.players[0].perks=['Lucky Break'];
 s.classStateByPlayerId={a:{className:'Birdkeeper',instanceId:'bird'}};
 require('./double-major-test-fixture')(s,'a','Blackbelt');
 const residentIds=['Machop','Mankey'];
 residentIds.forEach((name,i)=>Object.assign(s.v2.routeEncounterBySeriesId.Kanto.routes[0].residents[i],
   {residentId:name,speciesId:name.toLowerCase(),displayName:name}));
 let g=run(route,original,start);
 g=run(route,g,{command:'fly-claim',opportunityId:current(g).opportunityId,residentIds});
 const peek=()=>picks.view(g,['a']),choose=choice=>g=run(require('../roster-commands'),g,{command:picks.type,stepId:peek().stepId,choice});
 const first=peek().name;
 assert.ok(!residentIds.includes(first));
 assert.equal(Object.keys(g.fightingDrawReplay).length,1);
 assert.equal(picks.view(g,[]),undefined);
 choose('pass');
 assert.notEqual(peek().name,first);
 choose('compare');
 const second=peek().reroll;
 assert.ok(![...residentIds,first,peek().name].includes(second));
 choose('reroll');
 assert.equal(peek(),undefined);
 assert.equal(g.state.pokemonRecords.filter(p=>p.acquisitionMetadata?.ability==='fighting-draw').length,2);
 const group=groups.groups(g)[0];
 assert.equal(group.decisionIds.length,5);
 const r=undo.execute(g,'host',{command:'undo-action',decisionId:group.id,expectedVersion:g.version,requestId:'reverse-picks'},'later');
 assert.ok(r.ok,r.error);
 assert.deepEqual(r.game.state.pokemonRecords,original.state.pokemonRecords);
 assert.equal(require('../perk-lucky-break').availableForPlayer(r.game.state,'a'),true);
});

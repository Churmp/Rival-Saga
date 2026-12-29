'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {protagonist,now}=require('./save-the-day-fixture');
const api=require('../transaction-commands'),chance=require('../class-second-chance');
const copy=g=>JSON.parse(JSON.stringify(g));
const done=r=>{assert.ok(r.ok,r.reason||r.error);return copy(r.game);};
const route=g=>g.state.v2.routeEncounterBySeriesId.Kanto.routes[0];
const result=g=>route(g).encounterResults[0];
const offer=g=>chance.views(g,['b']).offers[0];
const choice=g=>chance.views(g,['a']).choices[0];
const latest=g=>g.undoFoundation.decisions.filter(d=>d.status==='available').at(-1);
function undo(g,d=latest(g)){
  return require('../undo-commands').execute(g,'host',{command:'undo',decisionId:d.id,requestId:'undo-'+g.version,expectedVersion:g.version},now);
}
function action(g,command,details={}){
  return require('../route-action-commands').execute(g,'alice',{command,playerId:'a',requestId:'route-'+g.version,expectedVersion:g.version,...details},now);
}
function room(extra=false){
  const g=require('./premium-route-fixture')();
  g.members.push({userId:'hero',role:'player'});
  g.state.players.push({id:'b',name:'Hero',siteUserId:'hero',balance:5000,inventory:[]});
  protagonist(g.state,'b');
  route(g).suppressions=[];
  route(g).residents=route(g).residents.slice(0,2);
  route(g).residents[1].encounterWeight=1;
  if(extra){
    g.state.players[0].inventory.push({id:'extra1',name:'Extra Encounter Token',canonicalId:'extra-encounter-token'});
    return done(action(g,'extra-encounter',{routeNumber:1,tokenId:'extra1'}));
  }
  return done(action(g,'explore',{routeNumber:1}));
}
function send(g,command,extra={},user=command==='second-chance'?'hero':'alice'){
  let data;
  if(command==='second-chance'){
    const {routeNumber,...fields}=offer(g)||{};
    data=fields;
  }else data={transactionId:g.state.transactions[0].id,playerId:'a'};
  return api.execute(g,user,{command,expectedVersion:g.version,requestId:'trade-'+g.version,...data,...extra},now);
}
const acquire=g=>action(g,'acquire',{actionId:g.state.v2.actionPhaseBySeriesId.Kanto.actions[0].actionId});
const fame=g=>g.state.classStateByPlayerId.b.fame.current;
test('Second Chance is private, excludes the original and unwinds acquisition, decision, Fame and offer',()=>{
  const g=room(),o=offer(g);
  assert.ok(o);
  assert.equal(send(g,'second-chance',{},'host').ok,false);
  assert.equal(send(g,'second-chance',{revision:7}).ok,false);
  const pending=done(send(g,'second-chance'));
  assert.equal(acquire(pending).ok,false);
  assert.equal(send(pending,'accept',{},'hero').ok,false);
  const accepted=done(send(pending,'accept'));
  assert.equal(fame(accepted),4);
  assert.equal(route(accepted).publicDiscoveryResidentIds.length,2);
  assert.equal(acquire(accepted).ok,false);
  assert.equal(chance.views(accepted,['b']).choices.length,0);
  const [original,additional]=choice(accepted).options;
  assert.notEqual(original.name,additional.name);
  const chosen=done(send(accepted,'choose-second-chance',{choice:'additional'}));
  assert.equal(result(chosen).revisions.at(-1).displayName,additional.name);
  assert.equal(undo(chosen,latest(accepted)).ok,false);
  const acquired=done(acquire(chosen));
  assert.equal(acquired.state.pokemonRecords.length,1);
  assert.equal(acquired.state.pokemonRecords[0].name,additional.name);
  assert.equal(undo(acquired,latest(chosen)).ok,false);
  const back=done(undo(done(undo(acquired))));
  assert.deepEqual(choice(back),choice(accepted));
  const again=done(undo(back));
  assert.equal(fame(again),3);
  assert.equal(route(again).publicDiscoveryResidentIds.length,2);
  assert.deepEqual(choice(done(send(again,'accept'))),choice(accepted));
  const initial=done(undo(again));
  assert.deepEqual(offer(initial),o);
  assert.ok(undo(initial).ok);
});

test('Decline, empty pool, blocked offers, retry, keeping original and once per recipient',()=>{
  const g=room(),o=offer(g);
  const blocked=copy(g);
  blocked.state.classStateByPlayerId.b.frozenAbilities=[{instanceId:'pro-b',abilityId:'protagonist.second-chance'}];
  assert.equal(offer(blocked),undefined);
  const pending=done(send(g,'second-chance'));
  const empty=copy(pending);
  route(empty).residents=route(empty).residents.filter(r=>r.residentId===result(empty).revisions[0].residentId);
  assert.equal(send(empty,'accept').ok,false);
  assert.equal(fame(empty),3);
  const declined=done(send(pending,'decline'));
  assert.deepEqual(offer(declined),o);
  assert.equal(fame(declined),3);
  const next=done(send(declined,'second-chance'));
  protagonist(next.state,'a');
  const accepted=done(send(next,'accept'));
  assert.equal(send(accepted,'accept',{requestId:'trade-'+next.version,expectedVersion:next.version}).duplicate,true);
  assert.equal(accepted.state.players[0].balance,6000);
  assert.equal(accepted.state.classStateByPlayerId.a.fame.current,4);
  assert.equal(done(undo(accepted)).state.players[0].balance,5000);
  const chosen=done(send(accepted,'choose-second-chance',{choice:'original'}));
  assert.equal(result(chosen).currentRevision,1);
  assert.equal(done(acquire(chosen)).state.pokemonRecords[0].name,result(g).revisions[0].displayName);
  const used=copy(chosen);
  delete result(used).secondChance;
  assert.equal(offer(used),undefined);
});
test('Infestation consumes the whole encounter, marks the post-roll window lost and reverses theft before replay',t=>{
  let g=room();
  g=require('../post-roll-window').open(g,{kind:'route',actionId:offer(g).actionId}).game;
  g.state.perkSystem={assignments:[{id:'map',playerId:'a',perkId:'route-cartographer',status:'active'}]};
  const runtime=require('../infestation-runtime');
  const hazard=runtime.establish(g.state,{actorPlayerId:'b',targetPlayerId:'a',sourceEffectId:'hazard'},now);
  const mock=t.mock.method(runtime,'draw',()=>({kind:'infestation',id:hazard.id,category:'money'}));
  const pending=done(send(g,'second-chance'));
  const lost=done(send(pending,'accept'));
  assert.equal(lost.postRollWindows[0].status,'lost');
  assert.equal(route(lost).privateKnowledgeByPlayerId.a.length,1);
  assert.equal(result(lost).status,'lost');
  assert.equal(lost.state.players[0].balance,2000);
  assert.equal(fame(lost),4);
  assert.equal(choice(lost),undefined);
  assert.equal(acquire(lost).ok,false);
  assert.equal(send(lost,'choose-second-chance',{choice:'original'}).ok,false);
  const restored=done(undo(lost));
  assert.deepEqual(restored.state.players,pending.state.players);
  assert.deepEqual(restored.state.lingeringStatuses,pending.state.lingeringStatuses);
  assert.deepEqual(result(restored),result(pending));
  assert.deepEqual(route(restored).privateKnowledgeByPlayerId,route(pending).privateKnowledgeByPlayerId);
  assert.equal(restored.state.moneyLedger.length,0);
  assert.equal(fame(restored),3);
  assert.equal(restored.postRollWindows[0].status,'decision');
  assert.equal(result(done(send(restored,'accept'))).status,'lost');
  assert.equal(mock.mock.callCount(),1);
});

test('Extra Encounter uses one Token and one opportunity, with retained discoveries through full undo',()=>{
  const g=room(true);
  assert.equal(g.state.players[0].inventory.length,0);
  const {actionId}=offer(g);
  const pending=done(send(g,'second-chance')),accepted=done(send(pending,'accept'));
  const chosen=done(send(accepted,'choose-second-chance',{choice:'additional'}));
  assert.equal(route(chosen).pendingEncounterOpportunities.length,1);
  assert.equal(route(chosen).encounterResults.length,1);
  const acquired=done(action(chosen,'acquire',{actionId}));
  assert.equal(acquired.state.pokemonRecords.length,1);
  let back=acquired;
  for(let i=0;i<5;i++)back=done(undo(back));
  assert.equal(back.state.players[0].inventory[0].id,'extra1');
  assert.equal(route(back).publicDiscoveryResidentIds.length,2);
  const replay=done(action(back,'extra-encounter',{routeNumber:1,tokenId:'extra1'}));
  const acceptedAgain=done(send(done(send(replay,'second-chance')),'accept'));
  assert.deepEqual(choice(acceptedAgain).options,choice(accepted).options);
  assert.equal(Object.keys(acceptedAgain.secondChanceReplay).length,1);
});
test('Post-roll decisions, snapshot guards and forged choices cannot bypass Second Chance',()=>{
  const g=room(),post=require('../post-roll-window');
  const {game,window}=post.open(g,{kind:'route',actionId:offer(g).actionId});
  assert.equal(offer(post.begin(game,window.id,'a','reroll').game),undefined);
  const pending=done(send(game,'second-chance'));
  assert.throws(()=>post.begin(pending,window.id,'a','reroll'),/cannot reroll/);
  const forged=copy(pending);
  delete result(forged).secondChance;
  assert.ok(require('../route-roll-commands').snapshotConflict(pending,forged.state));
  const trade=copy(pending);
  trade.state.transactions[0].secondChance.revision++;
  assert.ok(api.snapshotConflict(pending,trade.state));
  const accepted=done(send(pending,'accept'));
  assert.equal(send(accepted,'choose-second-chance',{choice:'additional',residentId:'fake'}).ok,false);
  assert.equal(send(accepted,'choose-second-chance',{choice:'additional'},'hero').ok,false);
  const chosen=done(send(accepted,'choose-second-chance',{choice:'additional'}));
  assert.equal(chosen.postRollWindows[0].revision,2);
  assert.equal(done(undo(chosen)).postRollWindows[0].revision,1);
  assert.throws(()=>post.begin(chosen,window.id,'a','reroll'),/cannot reroll/);
});

test('Second Chance Role rechecks authority at acceptance and preserves the recipient’s private draw through correction',()=>{
  const g=room(),s=g.state,roles=require('../class-actor-roles'),delivery=require('../private-gameplay-delivery');
  s.players[1].trainerClass=s.classStateByPlayerId.b.className='Actor';
  delete s.classStateByPlayerId.b.fame;
  roles.replace(s,'b','protagonist.second-chance',false,'casting:chance');
  const replace=game=>roles.replace(game.state,'b','protagonist.plot-twist',false,'casting:next');
  const view=(game,user)=>delivery.project(game,user).secondChance;
  assert.deepEqual(view(g,'hero').offers,[offer(g)]);
  for(const user of ['alice','host','']){
    assert.deepEqual(view(g,user).offers,[]);
    assert.equal(send(g,'second-chance',{},user).ok,false);
  }
  const pending=done(send(g,'second-chance')),expired=copy(pending),blocked=copy(pending);
  replace(expired);
  require('../token-control-effects').resolveEmbargo(blocked.state,{targetPlayerId:'a',sourceEffectId:'lock'});
  for(const game of [expired,blocked]){
    assert.equal(send(game,'accept').ok,false);
    assert.equal(result(done(send(game,'decline'))).secondChance,undefined);
  }
  const accepted=done(send(pending,'accept')),draw=choice(accepted);
  assert.ok(send(accepted,'accept',{requestId:'trade-'+pending.version,expectedVersion:pending.version}).duplicate);
  assert.equal(accepted.state.classStateByPlayerId.b.fame,undefined);
  assert.equal(accepted.state.classStateByPlayerId.b.actorRoles.current.spent,false);
  for(const user of ['hero','host','']){
    assert.deepEqual(view(accepted,user).choices,[]);
    assert.equal(send(accepted,'choose-second-chance',{choice:'additional'},user).ok,false);
  }
  const changed=copy(accepted);replace(changed);
  assert.deepEqual(view(changed,'alice').choices,[draw]);
  assert.ok(send(changed,'choose-second-chance',{choice:'additional'}).ok);
  const chosen=done(send(accepted,'choose-second-chance',{choice:'additional'})),acquired=done(acquire(chosen));
  assert.equal(acquired.state.pokemonRecords[0].name,draw.options[1].name);
  const back=done(undo(done(undo(acquired))));
  assert.deepEqual(choice(back),draw);
  const again=done(undo(back));
  assert.deepEqual(choice(done(send(again,'accept'))),draw);
  assert.deepEqual(offer(done(undo(again))),offer(g));
});
test('Quick Change copies only an accepted Second Chance, using a different pending encounter',()=>{
  const f=require('./protagonist-performance-fixture'),g=f.chanceOffer(),s=g.state;
  Object.assign(s.players[1],{trainerClass:'Actor',trainerClassInstanceId:'actor'});
  s.classStateByPlayerId.b={className:'Actor',instanceId:'actor',spotlight:2};
  const offers=game=>require('../class-actor-response').offers(game,'b');
  assert.deepEqual(offers(g),[]);
  assert.deepEqual(offers(done(f.answer(g,'decline'))),[]);
  const original=done(f.answer(g)),o=offers(original)[0];
  assert.equal(o.mode,'quick');
  const [{actionId,resultId,revision,toPlayerId}]=o.performance.encounters;
  assert.equal(toPlayerId,'a');
  const pending=done(f.send(original,'actor-copy',{eventId:o.eventId,mode:o.mode,performance:{actionId,resultId,revision}},'b'));
  const accepted=done(f.answer(pending)),draw=choice(accepted);
  assert.equal(accepted.state.classStateByPlayerId.b.fame,undefined);
  assert.deepEqual(chance.views(accepted,['b']).choices,[]);
  const back=done(undo(accepted));
  assert.deepEqual(choice(done(f.answer(back))),draw);
  const restored=done(undo(back));
  assert.deepEqual(restored.state.transactions,original.state.transactions);
  assert.deepEqual(offers(restored),[o]);
});
test('Embargo on either party prevents acceptance without spending a use or locking out decline',()=>{
  for(const id of ['a','b']){
    const g=room(),pending=done(send(g,'second-chance'));
    for(const game of [g,pending])require('../token-control-effects').resolveEmbargo(game.state,{targetPlayerId:id,sourceEffectId:'lock'});
    assert.equal(offer(g),undefined);
    assert.match(send(pending,'accept').error,/Embargo/);
    const declined=done(send(pending,'decline'));
    assert.equal(fame(declined),3);
    assert.equal(result(declined).secondChance,undefined);
    assert.equal(acquire(declined).ok,true);
  }
});
test('Safeguard protects resources, while Infestation still consumes the entire encounter',()=>{
  const g=room(),s=g.state;
  require('../token-control-effects').resolveSafeguard(s,{targetPlayerId:'a',actorPlayerId:'a'},
    {series:s.series,gym:s.gym,phase:'action',makeId:()=>'shield'});
  require('../infestation-runtime').establish(s,{actorPlayerId:'b',targetPlayerId:'a',sourceEffectId:'bug'},now);
  route(g).residents=route(g).residents.filter(r=>r.residentId===result(g).revisions[0].residentId);
  const pending=done(send(g,'second-chance')),lost=done(send(pending,'accept'));
  assert.equal(result(lost).status,'lost');
  assert.equal(lost.state.lingeringStatuses.find(r=>r.type==='infestation').trigger.safeguardBlocked,true);
  assert.deepEqual(lost.state.players,s.players);
  assert.deepEqual(done(undo(lost)).state.lingeringStatuses,s.lingeringStatuses);
});

test('Infestation item choice is owner-only and must unwind before the Second Chance loss',t=>{
  const g=room(),runtime=require('../infestation-runtime');
  const status=runtime.establish(g.state,{actorPlayerId:'b',targetPlayerId:'a',sourceEffectId:'bug'},now);
  g.state.players[0].inventory.push({id:'berry',type:'ITEM',name:'Oran Berry'});
  t.mock.method(runtime,'draw',()=>({kind:'infestation',id:status.id,category:'item'}));
  const pending=done(send(g,'second-chance')),lost=done(send(pending,'accept'));
  const steal=user=>require('../infestation-choice').execute(lost,user,{playerId:'b',sourceStatusId:status.id,
    resultId:result(lost).resultId,resourceId:'berry',requestId:'steal',expectedVersion:lost.version},now);
  assert.equal(steal('alice').status,403);
  const taken=done(steal('hero'));
  assert.equal(taken.state.players[1].inventory[0].id,'berry');
  assert.equal(undo(taken,latest(lost)).ok,false);
  const restored=done(undo(done(undo(taken))));
  assert.deepEqual(restored.state.players,pending.state.players);
  assert.equal(restored.state.interactionEvents.length,0);
  assert.equal(fame(restored),3);
});

const lucky=require('../perk-lucky-break');
function luckyEncounter(){
  const g=room(),r=route(g);
  g.state.players[0].perks=['Lucky Break'];
  for(const name of ['Abra','Eevee'])r.residents.push({...r.residents[0],residentId:name,speciesId:name.toLowerCase(),displayName:name});
  return g;
}
const pick=(g,choice)=>send(g,'choose-second-chance',{choice});
for(const keep of ['keep-additional','keep-reroll'])test('Second Chance · Lucky Break belongs to the recipient, preserves the first result, Fame and undo · '+keep,()=>{
  const g=luckyEncounter(),post=require('../post-roll-window');
  const opened=post.open(g,{kind:'route',actionId:offer(g).actionId});
  const accepted=done(send(done(send(opened.game,'second-chance')),'accept'));
  const [original,extra]=choice(accepted).options;
  assert.equal(choice(accepted).canUseLuckyBreak,true);
  assert.equal(send(accepted,'choose-second-chance',{choice:'lucky'},'hero').status,403);
  assert.equal(pick(accepted,'keep-reroll').ok,false);
  const request={command:'choose-second-chance',transactionId:accepted.state.transactions[0].id,choice:'lucky',playerId:'a',
    requestId:'lucky',expectedVersion:accepted.version};
  const compared=done(api.execute(accepted,'alice',request,now)),{challenger}=choice(compared);
  assert.ok(api.execute(compared,'alice',request,now).duplicate);
  assert.equal(api.execute(compared,'alice',{...request,choice:'original'},now).status,409);
  assert.ok(![original.name,extra.name].includes(challenger.name));
  assert.equal(route(compared).publicDiscoveryResidentIds.length,3);
  assert.equal(lucky.availableForPlayer(compared.state,'a'),false);
  assert.deepEqual(chance.views(compared,['b']).choices,[]);
  assert.equal(undo(compared,latest(accepted)).ok,false);
  assert.equal(acquire(compared).ok,false);
  for(const bad of ['original','additional','lucky'])assert.equal(pick(compared,bad).ok,false);
  const kept=done(pick(compared,keep)),winner=keep==='keep-reroll'?challenger:extra;
  assert.deepEqual(choice(kept).options,[original,winner]);
  assert.equal(pick(kept,'lucky').ok,false);
  assert.equal(pick(kept,'keep-additional').ok,false);
  assert.equal(result(done(pick(kept,'original'))).revisions.at(-1).displayName,original.name);
  const chosen=done(pick(kept,'additional')),caught=done(acquire(chosen));
  assert.equal(post.windowFor(chosen,opened.window.id).window.revision,2);
  assert.equal(caught.state.pokemonRecords.length,1);
  assert.equal(caught.state.pokemonRecords[0].name,winner.name);
  assert.equal(fame(caught),fame(accepted));
  assert.deepEqual(caught.state.moneyLedger,accepted.state.moneyLedger);
  let back=caught;
  for(let i=0;i<3;i++)back=done(undo(back));
  assert.deepEqual(choice(back),choice(compared));
  back=done(undo(back));
  assert.ok(lucky.availableForPlayer(back.state,'a'));
  assert.deepEqual(choice(back),choice(accepted));
  assert.deepEqual(choice(done(pick(back,'lucky'))).challenger,challenger);
  assert.equal(fame(done(undo(back))),fame(g));
});
test('Second Chance · no third resident and prior spending leave no Lucky Break button',()=>{
  const short=room(),used=luckyEncounter();
  short.state.players[0].perks=['Lucky Break'];
  used.state=lucky.spendWheel(used.state,{playerId:'a',id:'earlier'});
  for(const game of [short,used]){
    const accepted=done(send(done(send(game,'second-chance')),'accept'));
    assert.ok(!choice(accepted).canUseLuckyBreak);
    assert.equal(pick(accepted,'lucky').ok,false);
    assert.equal(lucky.availableForPlayer(accepted.state,'a'),game===short);
  }
});
test('Second Chance · Lucky Break hazard ends the encounter, keeps the accepted Transaction and restores its choices on undo',t=>{
  const g=luckyEncounter(),s=g.state,hazards=require('../infestation-runtime');
  s.players[0].perks.push('Insurance Fraud');
  require('../token-control-effects').resolveSafeguard(s,{targetPlayerId:'a',actorPlayerId:'a'},
    {series:s.series,gym:s.gym,phase:'action',makeId:()=>'shield'});
  const hazard=hazards.establish(s,{actorPlayerId:'b',targetPlayerId:'a',sourceEffectId:'bug'},now);
  let n=0;
  t.mock.method(hazards,'draw',(state,id,pool)=>++n===1?{kind:'resident',id:pool[0].residentId}:{kind:'infestation',id:hazard.id,category:'money'});
  const accepted=done(send(done(send(g,'second-chance')),'accept'));
  const lost=done(pick(accepted,'lucky'));
  assert.equal(result(lost).status,'lost');
  assert.equal(choice(lost),undefined);
  assert.equal(lost.state.players[0].balance,accepted.state.players[0].balance+3000);
  assert.equal(fame(lost),fame(accepted));
  assert.equal(acquire(lost).ok,false);
  assert.equal(lucky.availableForPlayer(lost.state,'a'),false);
  const back=done(undo(lost));
  assert.deepEqual(back.state.players,accepted.state.players);
  assert.deepEqual(choice(back),choice(accepted));
  assert.equal(result(done(pick(back,'lucky'))).status,'lost');
  assert.equal(n,2);
});
test('Second Chance · Find a Passage preserves the chosen type, tier, discovery and voyage after Lucky Break',()=>{
  const g=require('./premium-route-fixture')(),s=g.state;
  g.members.push({userId:'hero',role:'player'});
  s.players.push({id:'b',name:'Hero',siteUserId:'hero',balance:5000,inventory:[]});
  protagonist(s,'b');
  s.players[0].trainerClass=s.classStateByPlayerId.a.className='Sailor';
  s.players[0].perks=['Lucky Break'];
  const opened=done(action(g,'explore',{routeNumber:1}));
  const {opportunityId}=opened.state.v2.actionPhaseBySeriesId.Kanto.actions[0];
  const rolled=done(action(opened,'draw',{opportunityId,heading:'Water'}));
  const revised=done(action(rolled,'find-passage',{resultId:result(rolled).resultId,passageType:'Water'}));
  const original=result(revised).revisions.at(-1);
  const accepted=done(send(done(send(revised,'second-chance')),'accept'));
  const compared=done(pick(accepted,'lucky'));
  const offers=[...choice(compared).options,choice(compared).challenger];
  const pool=require('../class-sailor-passage').pool(s,'a','Water',original.source.cap);
  assert.equal(new Set(offers.map(o=>o.name)).size,3);
  assert.ok(offers.every(o=>pool.some(p=>p.displayName===o.name)));
  assert.deepEqual(route(compared).publicDiscoveryResidentIds,route(revised).publicDiscoveryResidentIds);
  assert.deepEqual(choice(done(pick(done(undo(compared)),'lucky'))),choice(compared));
  const selected=done(pick(done(pick(compared,'keep-reroll')),'additional'));
  assert.deepEqual(result(selected).revisions.at(-1).source,original.source);
  const acquired=done(acquire(selected));
  assert.equal(acquired.state.pokemonRecords[0].name,offers[2].name);
  assert.equal(acquired.state.players[0].inventory.length,1);
});
test('Second Chance · the additional Bug Net result and its Lucky Break use the self Net pool',()=>{
  const g=room(),s=g.state;
  s.players[0].trainerClass=s.classStateByPlayerId.a.className='Bug Catcher';
  s.players[0].perks=['Lucky Break'];
  const net=done(action(g,'bug-net',{resultId:result(g).resultId}));
  const accepted=done(send(done(send(net,'second-chance')),'accept'));
  const compared=done(pick(accepted,'lucky'));
  const offers=[...choice(compared).options,choice(compared).challenger];
  assert.equal(new Set(offers.map(o=>o.name)).size,3);
  const bugs=require('../bug-route-commands').pool(result(g).revisions[0],true);
  assert.ok(offers.every(o=>bugs.some(p=>p.displayName===o.name)));
  assert.deepEqual(route(compared).publicDiscoveryResidentIds,route(g).publicDiscoveryResidentIds);
  const selected=done(pick(done(pick(compared,'keep-reroll')),'additional'));
  const acquired=done(acquire(selected));
  assert.equal(acquired.state.pokemonRecords[0].name,offers[2].name);
  assert.equal(result(acquired).webHarvest.status,'pending');
});

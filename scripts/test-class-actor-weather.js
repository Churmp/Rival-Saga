'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {cast,team,battles,opening,open,forecast,coverage,gymId}=require('./actor-weather-fixture');
const {done,reload}=require('./protagonist-performance-fixture');
const {now,step,request,ready}=require('./protagonist-wheel-fixture');
const commands=require('../player-team-commands'),roles=require('../class-actor-roles');
const reports=require('../class-castform-forecast'),openingApi=require('../opening-flow-commands');
const used=require('../class-actor-response').used;
const actor=(g,id='a')=>g.state.classStateByPlayerId[id];
const last=g=>g.undoFoundation.decisions.findLast(d=>d.status==='available');
const undo=(g,d=last(g))=>require('../undo-commands').execute(g,'host',{command:'undo',decisionId:d.id,requestId:'undo-'+g.version,expectedVersion:g.version});
function suppress(g){
  const h=reload(g);
  h.state.modifierInstances=[{id:'off',modifierId:'classless-gym',gymKey:gymId,status:'active'}];
  return h;
}
function denied(g,user,command){
  assert.equal(openingApi.execute(g,user,request(g,command,'b','slot1'),{now,random:()=>0}).ok,false);
}
function guidance(g,user){
  const project=require('../private-gameplay-delivery').project;
  const rows=v=>v.byPlayer.flatMap(p=>p.rows.filter(r=>r.actorRole&&r.key.startsWith('class:parasol-lady.')));
  const owner=rows(project(g,user).effectStatus);
  assert.deepEqual(rows(require('../effect-delivery').project(g,user)),owner);
  assert.deepEqual(rows(project(g,'host').effectStatus),[]);
  return owner.map(r=>[r.key.slice(6),r.status]);
}
test('Private Sheet and compact delivery follow only the relevant current and retained Roles',()=>{
  const start=opening();
  assert.deepEqual(guidance(start,'bob'),[[open,'ready']]);
  assert.deepEqual(guidance(step(start,'forecast-roll','b','slot1',()=>0),'bob'),[[open,'ready']]);
  roles.replace(start.state,'b',open,false,'reacquired');
  assert.deepEqual(guidance(start,'bob'),[[open,'waiting']]);
  const g=battles();
  assert.deepEqual(guidance(g,'owner'),[[forecast,'ready']]);
  assert.deepEqual(guidance(suppress(g),'owner'),[]);
  const submitted=done(commands.execute(g,'owner',report(g),now));
  assert.deepEqual(guidance(submitted,'owner'),[[forecast,'waiting']]);
  assert.deepEqual(guidance(done(commands.execute(submitted,'host',review(submitted),now)),'owner'),[[forecast,'spent']]);
  const h=team();
  roles.replace(h.state,'a',open,true,'later');
  assert.deepEqual(guidance(h,'alice'),[[open,'waiting'],[coverage,'passive']]);
  h.state.players[0].trainerClass='Scientist';
  assert.deepEqual(guidance(h,'alice'),[]);
});
test('An unowned Class can supply the sole Open Forecast trigger, never after rolls begin',()=>{
  const api=require('../class-open-forecast');
  const g=cast(require('./class-elemental-fixture')('Actor'),open);
  const flow={order:['a'],generation:{context:{},attempts:[]}};
  api.prepare(flow,g.state);
  assert.deepEqual(flow.forecast.owners,['a']);
  assert.equal(flow.forecast.roles.a.origin,actor(g).actorRoles.current.origin);
  delete flow.forecast;
  api.prepare(flow,suppress(g).state);
  assert.ok(!flow.forecast);
  flow.generation.attempts.push({status:'selected'});
  api.prepare(flow,g.state);
  assert.ok(!flow.forecast);
});
test('Casting Call opens an independent native turn with no Quick Change or reroll on host correction',()=>{
  let g=opening();
  assert.equal(g.state.openingFlow.openForecast.copyModes,undefined);
  denied(g,'alice','forecast-roll');
  denied(g,'bob','forecast-quick-roll');
  denied(suppress(g),'bob','forecast-roll');
  g=step(g,'forecast-roll','b','slot1',()=>0.3);
  const offer=g.openingFlowLedger.forecast.offer;
  assert.equal(offer.role.origin,actor(g,'b').actorRoles.current.origin);
  assert.equal(g.state.openingFlow.openForecast.offer.role,undefined);
  denied(g,'bob','forecast-roll');
  denied(suppress(g),'bob','forecast-keep');
  const stale=reload(g);
  roles.replace(stale.state,'b',open,false,'other');
  denied(stale,'bob','forecast-replace');
  g=step(g,'forecast-replace','b','slot1');
  assert.equal(g.openingFlowLedger.generation.instances[1].modifierId,offer.modifierId);
  assert.ok(g.state.openingFlow.openForecast.settled);
  assert.equal(actor(g,'b').actorRoles.current.spent,false);
  assert.ok(!used(g,'b'));
  g=step(g,'forecast-reopen');
  assert.deepEqual(g.openingFlowLedger.forecast.offer,offer);
  assert.equal(g.openingFlowLedger.generation.instances[1].modifierId,'token-drop');
  g=step(g,'forecast-keep','b','slot1');
  assert.equal(g.openingFlowLedger.forecast.decisions.length,2);
  assert.equal(actor(g,'b').spotlight,2);
});
test('Quick Change has its own draw and one use, no free Parasol Lady or second copy',()=>{
  const g=ready(true);
  denied(suppress(g),'bob','forecast-quick-roll');
  const rolled=step(g,'forecast-quick-roll','b','slot1',()=>0);
  assert.ok(used(rolled,'b'));
  const decided=step(rolled,'forecast-keep','b','slot1');
  assert.ok(decided.state.openingFlow.openForecast.settled);
  assert.equal(actor(decided,'b').actorRoles,undefined);
  assert.equal(actor(decided,'b').spotlight,2);
});
const forecastOffers=(g,user='bob')=>require('../private-gameplay-delivery').project(g,user).forecastTakeovers;
const noRoll=()=>{throw Error('Takeover cannot draw another Modifier.');};
const native=()=>require('./protagonist-wheel-fixture').rolled(true,game=>{
  roles.replace(game.state,'b','sage.sanctuary',false,'casting:original');
});
function stealRequest(g){
  const [offer]=forecastOffers(g);
  return {...request(g,'forecast-steal','b',offer.forecastSlot),eventId:offer.eventId,followUp:coverage,additional:true,retain:false};
}
const submit=(g,body,user='bob')=>openingApi.execute(g,user,body,{now,random:noRoll});
function steal(g,input=stealRequest(g)){
  const before=reload(g),result=submit(g,input);
  assert.ok(result.ok,result.reason);
  assert.deepEqual(reload(g),before);
  const saved=reload(result.game);
  saved.version=g.version+1;
  assert.ok(submit(saved,input).duplicate);
  assert.equal(submit(saved,{...input,additional:!input.additional}).ok,false);
  return saved;
}
test('Spotlight transfers only the saved pair, spends the native turn and keeps the paid Passive on correction',()=>{
  const g=native(),input=stealRequest(g),old=request(g,'forecast-keep','a','slot0');
  const saved=steal(g,input);
  const f=saved.openingFlowLedger.forecast;
  assert.deepEqual(f.offer,g.openingFlowLedger.forecast.offer);
  assert.deepEqual(saved.openingFlowLedger.generation,g.openingFlowLedger.generation);
  assert.deepEqual(f.slots,['slot0']);
  assert.equal(f.playerId,'b');
  assert.equal(f.takeover.originalPlayerId,'a');
  assert.equal(f.takeover.eventId,input.eventId);
  assert.equal(actor(saved,'b').spotlight,1);
  const rolesAfter=actor(saved,'b').actorRoles;
  assert.equal(rolesAfter.current.id,'sage.sanctuary');
  assert.deepEqual(rolesAfter.stored.map(r=>[r.id,r.kind,r.paidBy]),[[coverage,'spotlight',f.takeover.id]]);
  assert.deepEqual(forecastOffers(saved),[]);
  assert.equal(submit(saved,old,'alice').ok,false);
  assert.equal(submit(saved,{...old,requestId:'retry-owner',expectedVersion:saved.version},'alice').ok,false);
  for(const [command,slot] of [['forecast-roll','slot0'],['forecast-keep','slot1'],['forecast-quick-roll','slot0']])
    assert.equal(submit(saved,request(saved,command,'b',slot)).ok,false);
  const replaced=step(saved,'forecast-replace','b','slot0');
  assert.equal(replaced.openingFlowLedger.generation.instances[0].modifierId,f.offer.modifierId);
  assert.equal(replaced.state.openingFlow.openForecast.settled,true);
  assert.ok(!used(replaced,'b'));
  const reopened=step(replaced,'forecast-reopen');
  assert.deepEqual(reopened.openingFlowLedger.forecast.offer,f.offer);
  assert.deepEqual(reopened.openingFlowLedger.forecast.takeover,f.takeover);
  assert.deepEqual(forecastOffers(reopened),[]);
  const kept=step(reopened,'forecast-keep','b','slot0');
  assert.deepEqual(kept.openingFlowLedger.generation,g.openingFlowLedger.generation);
  assert.equal(kept.openingFlowLedger.forecast.decisions.length,1);
  assert.ok(kept.state.openingFlow.openForecast.settled);
  assert.deepEqual(actor(kept,'b'),actor(saved,'b'));
  assert.ok(submit(kept,input).duplicate);
  assert.equal(kept.state.log.filter(e=>e.item.includes('Steal the Spotlight')).length,1);
});
test('Only the live Actor can take a pending native choice, with exact request, eligible follow-up and affordable payment',()=>{
  const g=native(),input=stealRequest(g);
  for(const user of ['alice','carol','host']){
    assert.deepEqual(forecastOffers(g,user),[]);
    assert.equal(submit(g,input,user).status,403);
  }
  assert.doesNotMatch(JSON.stringify(g.state.openingFlow.openForecast),/followUps|forecastSlot|spotlight/i);
  for(const bad of [{instanceId:'slot1'},{eventId:'stale'},{followUp:open},{followUp:'sage.indulgence'},{followUp:forecast},
    {followUp:'parasol-lady.forecast-partner'},{retain:true},{additional:'false'},{expectedVersion:0}]){
    const before=reload(g);
    assert.equal(submit(g,{...input,...bad}).ok,false);
    assert.deepEqual(reload(g),before);
  }
  const empty=reload(g),frozen=reload(g);
  actor(empty,'b').spotlight=0;
  actor(frozen,'b').frozenAbilities=[{abilityId:'actor.steal-the-spotlight',instanceId:'actor'}];
  for(const blocked of [empty,frozen,suppress(g)]){
    assert.deepEqual(forecastOffers(blocked),[]);
    assert.equal(submit(blocked,input).ok,false);
  }
  const changed=steal(g,{...input,followUp:forecast,additional:false,retain:true});
  assert.equal(actor(changed,'b').actorRoles.current.id,forecast);
  assert.equal(actor(changed,'b').actorRoles.stored[0].kind,'free');
  assert.equal(actor(changed,'b').spotlight,1);
});
test('Native confirmation closes theft, correction and copied rolls never create another takeover',()=>{
  const g=native(),input=stealRequest(g);
  const kept=step(g,'forecast-keep','a','slot0'),again=step(kept,'forecast-reopen');
  const quick=step(kept,'forecast-quick-roll','b','slot1',()=>0.2);
  for(const game of [kept,again,quick]){
    assert.deepEqual(forecastOffers(game),[]);
    assert.equal(submit(game,{...input,requestId:'again',expectedVersion:game.version}).ok,false);
    assert.equal(actor(game,'b').spotlight,2);
  }
  const own=require('./protagonist-wheel-fixture').rolled(true,game=>roles.replace(game.state,'b',open,false,'casting:own'));
  assert.deepEqual(forecastOffers(own),[]);
  assert.equal(submit(own,{...input,eventId:own.openingFlowLedger.forecast.rollId,expectedVersion:own.version}).ok,false);
});
function report(g){
  const {sourceId,instanceId}=reports.context(g,'a');
  return {command:'castform-forecast',choice:'report',requestId:'report',playerId:'a',expectedVersion:g.version,sourceId,instanceId,pokemonId:'second',
    observations:[{battleId:'battle',weather:'raindance'},{battleId:'a-c',weather:'sunnyday'},{battleId:'a-c',weather:'raindance'}]};
}
const review=(g,choice='confirm')=>({command:'castform-forecast',playerId:'a',choice,requestId:choice,reportId:g.castformForecastReports[0].id,expectedVersion:g.version});
const buffs=g=>g.state.pokemonRecords.flatMap(p=>p.effectBuffs||[]);
test('Battle Results require actual owned Castform, no partner acquisition, foreign or rental recipient',()=>{
  const g=battles(),input=report(g);
  assert.equal(reports.context(suppress(g),'a'),undefined);
  assert.equal(reports.view(g,'host').choices.length,0);
  assert.equal(commands.execute(g,'host',input,now).status,403);
  assert.equal(commands.execute(g,'owner',{...input,observations:[{battleId:'b-c',weather:'raindance'}]},now).ok,false);
  g.state.pokemonRecords.find(p=>p.id==='second').rental=true;
  assert.equal(commands.execute(g,'owner',input,now).ok,false);
  g.state.pokemonRecords.find(p=>p.id==='first').trainerId='b';
  assert.equal(reports.context(g,'a'),undefined);
  assert.ok(!reports.blocksExit(g));
});
test('One benched Castform earns permanent Levels once per weather, exact report survives reload and ordered host undo',()=>{
  const g=battles(),input=report(g),pending=done(commands.execute(g,'owner',input,now));
  assert.ok(commands.execute(pending,'owner',input,now).duplicate);
  assert.equal(reports.view(pending,'owner').reports.length,0);
  assert.ok(reports.blocksExit(pending));
  assert.deepEqual(buffs(pending),[]);
  const confirm=review(pending);
  assert.equal(commands.execute(pending,'owner',confirm,now).status,403);
  assert.equal(commands.execute(suppress(pending),'host',confirm,now).ok,false);
  const saved=done(commands.execute(pending,'host',confirm,now));
  assert.ok(commands.execute(saved,'host',confirm,now).duplicate);
  assert.ok(!reports.blocksExit(saved));
  assert.equal(saved.castformForecastReports[0].role.origin,actor(g).actorRoles.current.origin);
  assert.deepEqual(buffs(saved).map(b=>[b.roleId,b.pokemonRecordId,b.amount,b.duration]),[[forecast,'second',4,'permanent']]);
  const replaced=reload(saved);
  roles.replace(replaced.state,'a',coverage,false,'later');
  assert.deepEqual(buffs(replaced),buffs(saved));
  assert.equal(undo(saved,last(pending)).ok,false);
  const restored=done(undo(saved));
  assert.deepEqual(buffs(restored),[]);
  assert.deepEqual(restored.castformForecastReports,pending.castformForecastReports);
  assert.equal(done(undo(restored)).castformForecastReports.length,0);
});
test('Forecast grants trigger one Tax Collector payment and ordered undo restores both balances',()=>{
  const g=battles(),tax=require('../perk-tax-collector');
  g.state.players[1].perks=['Tax Collector'];
  tax.open(g.state);
  tax.current(g.state).marks.push({id:'weather-mark',playerId:'b',targetId:'a',status:'active'});
  const pending=done(commands.execute(g,'owner',report(g),now));
  const confirm=review(pending),paid=done(commands.execute(pending,'host',confirm,now));
  assert.ok(commands.execute(paid,'host',confirm,now).duplicate);
  assert.equal(tax.current(paid.state).charges.length,1);
  assert.equal(paid.state.players[0].balance,g.state.players[0].balance-750);
  assert.ok(reports.snapshotConflict(g,paid.state));
  const back=done(undo(paid));
  assert.deepEqual(back.state.players.map(p=>p.balance),g.state.players.map(p=>p.balance));
  assert.deepEqual(back.state.pokemonRecords,g.state.pokemonRecords);
  assert.deepEqual(tax.current(back.state),tax.current(g.state));
});
test('A new Role origin invalidates old report and review but permits host return and fresh zero-weather report',()=>{
  const g=battles(),input=report(g),pending=done(commands.execute(g,'owner',input,now));
  roles.replace(pending.state,'a',forecast,false,'new');
  assert.equal(commands.execute(pending,'host',review(pending),now).ok,false);
  const back=done(commands.execute(pending,'host',review(pending,'return'),now));
  assert.equal(commands.execute(back,'owner',{...input,expectedVersion:back.version,requestId:'old'},now).ok,false);
  const fresh=done(commands.execute(back,'owner',{...report(back),requestId:'fresh',observations:[]},now));
  const saved=done(commands.execute(fresh,'host',review(fresh),now));
  assert.deepEqual(buffs(saved),[]);
  assert.ok(!reports.blocksExit(saved));
});
const weather=(s,p=s.pokemonRecords[0])=>require('../server-team-rules').createAccess(s).legalMoveOptionsForPokemon(p,s.players[0]).filter(m=>m.name==='Weather Ball');
test('Weather Ball Coverage grants only move access, survives free storage once, expires and respects independent access',()=>{
  const g=team(),s=g.state;
  assert.equal(s.pokemonRecords.length,2);
  assert.deepEqual(s.players[0].inventory,[]);
  assert.equal(weather(s)[0].sourceLabel,'Weather Ball Coverage');
  assert.equal(weather(suppress(g).state).length,0);
  roles.replace(s,'a',forecast,true,'change');
  assert.equal(weather(s).length,1);
  roles.replace(s,'a',coverage,false,'again');
  assert.equal(weather(s).length,1);
  roles.replace(s,'a',open,true,'refreshed');
  assert.equal(actor(g).spotlight,2);
  s.gym=4;
  assert.equal(weather(s).length,1);
  s.phaseState['Kanto:G4']={flowState:'endGym'};
  assert.equal(weather(s).length,0);
  assert.ok(weather(s,{...s.pokemonRecords[0],name:'Castform'})[0].assignable);
});
test('Weather Ball private team lock, stale access rejection and Casting Call undo',()=>{
  const g=team(),input={command:'submit-team',playerId:'a',buildId:'draft',gymId,requestId:'lock',expectedVersion:g.version};
  assert.equal(commands.execute(g,'host',input,now).ok,false);
  assert.equal(commands.execute(suppress(g),'alice',input,now).ok,false);
  const saved=done(commands.execute(g,'alice',input,now));
  assert.ok(commands.execute(saved,'alice',input,now).duplicate);
  assert.deepEqual(saved.state.battleTeams[gymId].a.lockedSlots.filter(p=>p.pokemonRecordId).map(p=>p.setSnapshot.moves),[['Weather Ball'],['Weather Ball']]);
  assert.doesNotMatch(JSON.stringify(require('../player-delivery').project(saved,'host')),/Weather Ball/);
  g.state.currentPhase=g.state.phase='start';
  g.state.phaseState[gymId]={currentPhase:'start',flowState:'preGym'};
  assert.equal(weather(done(undo(g)).state).length,0);
});

test('Open Forecast · Steal the Spotlight can take only the final pair after the owner resolves Lucky Break',()=>{
  let g=require('./protagonist-wheel-fixture').rolled(true,game=>{
    roles.replace(game.state,'b','sage.sanctuary',false,'casting:original');
    for(const p of game.state.players)p.perks=['Lucky Break'];
  });
  assert.deepEqual(forecastOffers(g),[]);
  g=step(g,'forecast-lucky','a','slot0',()=>0.5);
  assert.deepEqual(forecastOffers(g),[]);
  const saved=g.openingFlowLedger.forecast.lucky.reroll;
  g=step(g,'forecast-reroll','a','slot0');
  assert.equal(forecastOffers(g).length,1);
  g=steal(g);
  assert.equal(g.openingFlowLedger.forecast.offer.modifierId,saved.modifierId);
  assert.equal(require('../perk-lucky-break').availableForPlayer(g.state,'b'),true);
  assert.equal(require('../perk-lucky-break').availableForPlayer(g.state,'a'),false);
  assert.equal(submit(g,request(g,'forecast-lucky','b','slot0')).ok,false);
  g=step(g,'forecast-keep','b','slot0');
  g=step(g,'forecast-reopen');
  assert.equal(g.openingFlowLedger.forecast.playerId,'b');
  assert.equal(g.openingFlowLedger.forecast.offer.modifierId,saved.modifierId);
  assert.equal(g.state.luckyBreakWheelUses.length,1);
});

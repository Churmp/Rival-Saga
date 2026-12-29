'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const forecast=require('../class-open-forecast'),selection=require('../modifier-selection');
const adapters=require('../opening-modifier-adapters'),{providers}=adapters;
const now='2026-12-21T19:15:00Z';
function fixture(){
  const game=require('./class-elemental-fixture')('Parasol Lady',1),s=game.state;
  s.currentPhase=s.phase='start';s.phaseState['Kanto:G3']={currentPhase:'start',flowState:'gymStart'};
  s.players.push({id:'b',siteUserId:'bob',inventory:[],balance:10000});
  s.modifierInstances=[];
  const generation=selection.create({id:'opening',gameId:game.id,series:s.series,gym:s.gym,context:adapters.context(s),now});
  const flow=game.openingFlowLedger={id:'opening',order:['a','b'],profile:'weighted',stage:'modifiers',gymKey:generation.gymKey,generation,history:[],receipts:[]};
  forecast.prepare(flow,s);
  return game;
}
function roll(flow,modifierId){
  const def=selection.catalog.entries.find(d=>d.id===modifierId);
  const parameters=selection.assess(def,flow.generation,providers).legalParameters[0];
  const index=flow.generation.instances.length;
  flow.generation=selection.selectSaved(flow.generation,{modifierId,parameters,instanceId:'slot'+index,providers,now});
  flow.generation.instances[index].source='natural';
  return flow.generation.instances[index];
}
test('Open Forecast replaces an Event multiplier with the same rarity without another saturation roll',()=>{
  const flow=fixture().openingFlowLedger;
  roll(flow,'event-surge');roll(flow,'token-drop');
  const [original,second]=flow.generation.instances,before=structuredClone(flow);
  const options=forecast.pool(flow,original,providers);
  assert.ok(options.some(r=>r.modifierId==='modifier-jackpot'));
  assert.ok(!options.some(r=>r.modifierId==='event-surge'));
  assert.ok(!options.some(r=>r.modifierId==='league-stimulus'));
  assert.ok(options.every(r=>selection.catalog.entries.find(d=>d.id===r.modifierId).frequency==='Uncommon'));
  const award=forecast.draw(options.filter(r=>r.modifierId==='modifier-jackpot'),()=>0);
  const result=forecast.replacement(flow,original,award,providers,now);
  assert.equal(result.instances.length,2);
  assert.equal(result.instances[0].instanceId,original.instanceId);
  assert.equal(result.instances[0].source,'natural');
  assert.equal(result.instances[0].modifierId,'modifier-jackpot');
  assert.deepEqual(result.instances[1],second);
  assert.deepEqual(result.context.eventRules,flow.forecast.baseRules);
  assert.deepEqual(flow,before);
  assert.throws(()=>forecast.replacement(flow,original,{modifierId:'league-stimulus',parameters:{}},providers,now),/rarity/);
});
test('Open Forecast reuses exact saved parameters and preserves unrelated Event weights',()=>{
  const flow=fixture().openingFlowLedger;
  roll(flow,'token-drop');roll(flow,'event-surge');
  const original=flow.generation.instances[0];
  const options=forecast.pool(flow,original,providers).filter(r=>r.modifierId==='event-forecast');
  const offer=forecast.draw(options,()=>0.35);
  const restored=JSON.parse(JSON.stringify(flow));
  const result=forecast.replacement(restored,restored.generation.instances[0],offer,providers,now);
  assert.deepEqual(result.context.eventRules.familyMultipliers,flow.generation.context.eventRules.familyMultipliers);
  assert.equal(result.context.eventRules.eventMultipliers[offer.parameters.eventId],1.75);
  assert.deepEqual(result.instances[0].parameters,offer.parameters);
  assert.throws(()=>forecast.replacement(flow,{...original},offer,providers,now),/rolled slot/);
  for(const source of ['game-master','rule-echo','city-festival']){
    const copy=structuredClone(flow),row=copy.generation.instances[0];
    row.source=source;
    assert.deepEqual(forecast.pool(copy,row,providers),[]);
  }
});
test('Open Forecast respects Class suppression and does not use a newly acquired Class midway through a roll',()=>{
  const game=fixture(),flow=game.openingFlowLedger;
  delete flow.forecast;
  game.state.classStateByPlayerId.a.frozenAbilities=[{instanceId:'primary',abilityId:'parasol-lady.open-forecast'}];
  forecast.prepare(flow,game.state);
  assert.equal(forecast.pending(flow),false);
  delete game.state.classStateByPlayerId.a.frozenAbilities;
  flow.generation.attempts.push({status:'selected'});
  forecast.prepare(flow,game.state);
  assert.equal(forecast.pending(flow),false);
});

const opening=require('../opening-flow-commands');
const noRoll=()=>{throw Error('Unexpected new roll');};
function request(g,command,requestId,instanceId){
  return {command,requestId,gymKey:'Kanto:G3',expectedVersion:g.version,instanceId,playerId:'a'};
}
function step(g,user,c,random=noRoll){
  const before=structuredClone(g),result=opening.execute(g,user,c,{now,random});
  assert.deepEqual(g,before);
  assert.equal(result.ok,true,result.reason);
  const saved=JSON.parse(JSON.stringify(result.game));
  saved.version=g.version+1;
  assert.equal(opening.execute(saved,user,c,{now,random:noRoll}).duplicate,true);
  return saved;
}
function completedRolls(){
  const g=fixture(),flow=g.openingFlowLedger;
  roll(flow,'event-surge');roll(flow,'token-drop');
  return step(g,'host',request(g,'advance','finish'),()=>0.99);
}
test('Open Forecast commands preserve slot, draw and parameters through retry, host correction and reload',()=>{
  let g=completedRolls();
  const reject=(who,c)=>assert.equal(opening.execute(g,who,c,{now,random:noRoll}).ok,false);
  assert.equal(g.state.openingFlow.openForecast.slots.length,2);
  assert.deepEqual(g.state.openingFlow.selectionActions,[]);
  assert.throws(()=>adapters.validate(g,'slot1','apply'),/Open Forecast/);
  reject('host',request(g,'advance','early'));
  const cmd=request(g,'forecast-roll','roll','slot0');
  reject('host',cmd);
  g=step(g,'alice',cmd,()=>0.4);
  const offer=g.openingFlowLedger.forecast.offer;
  assert.notEqual(offer.modifierId,'event-surge');
  assert.equal(g.state.openingFlow.openForecast.offer.rarity,'Uncommon');
  reject('alice',{...cmd,instanceId:'slot1'});
  reject('alice',request(g,'forecast-roll','again','slot0'));
  reject('alice',request(g,'forecast-replace','switch','slot1'));
  reject('host',request(g,'forecast-replace','host','slot0'));
  g=step(g,'alice',request(g,'forecast-replace','replace','slot0'));
  assert.equal(g.openingFlowLedger.generation.instances[0].modifierId,offer.modifierId);
  assert.equal(g.state.openingFlow.openForecast.settled,true);
  reject('alice',request(g,'forecast-reopen','unauthorized'));
  g=step(g,'host',request(g,'forecast-reopen','undo'));
  assert.deepEqual(g.openingFlowLedger.forecast.offer,offer);
  assert.equal(g.openingFlowLedger.generation.instances[0].modifierId,'event-surge');
  reject('alice',request(g,'forecast-roll','reroll','slot1'));
  reject('alice',request(g,'forecast-keep','other','slot1'));
  g=step(g,'alice',request(g,'forecast-keep','keep','slot0'));
  g=step(g,'host',request(g,'advance','events'));
  assert.equal(g.state.openingFlow.stage,'events');
  assert.equal(g.state.openingFlow.openForecast,null);
  assert.equal(g.openingFlowLedger.generation.instances[0].modifierId,'event-surge');
  reject('host',request(g,'forecast-reopen','late'));
});
test('A second Parasol Lady cannot reopen a previous slot or inherit the first replacement',()=>{
  const game=fixture(),s=game.state,flow=game.openingFlowLedger;
  game.members.push({userId:'bob',role:'player'});
  Object.assign(s.players[1],{trainerClass:'Parasol Lady',trainerClassInstanceId:'second'});
  s.classStateByPlayerId.b={className:'Parasol Lady',instanceId:'second'};
  delete flow.forecast;
  forecast.prepare(flow,s);
  roll(flow,'event-surge');roll(flow,'token-drop');
  let g=step(game,'host',request(game,'advance','finish'),()=>0.99);
  g=step(g,'alice',request(g,'forecast-roll','first','slot0'),()=>0);
  g=step(g,'alice',request(g,'forecast-keep','choice1','slot0'));
  assert.equal(g.state.openingFlow.openForecast.playerId,'b');
  const other=(command,id)=>({...request(g,command,id,'slot1'),playerId:'b'});
  g=step(g,'bob',other('forecast-roll','second'),()=>0.4);
  const locked=g.openingFlowLedger.forecast.offer;
  assert.equal(opening.execute(g,'host',request(g,'forecast-reopen','undo1'),{now,random:noRoll}).ok,false);
  g=step(g,'bob',other('forecast-keep','choice2'));
  g=step(g,'host',request(g,'forecast-reopen','undo2'));
  assert.deepEqual(g.openingFlowLedger.forecast.offer,locked);
  assert.equal(g.openingFlowLedger.forecast.decisions[0].playerId,'a');
  assert.equal(g.state.openingFlow.openForecast.playerId,'b');
});
test('No eligible alternate means no prompt and no additional random draw',()=>{
  const game=fixture(),flow=game.openingFlowLedger;
  roll(flow,'token-drop');
  flow.generation.status='complete';
  assert.equal(forecast.advance(flow,game.state,{}),false);
  assert.equal(forecast.view(flow),null);
});
test('City Festival children remain part of one slot and disappear together on replacement',()=>{
  const flow=fixture().openingFlowLedger;
  roll(flow,'city-festival');
  const row=flow.generation.instances[0];
  assert.ok(flow.generation.instances.length>1);
  for(const child of flow.generation.instances.slice(1))assert.deepEqual(forecast.pool(flow,child,providers),[]);
  const candidates=forecast.pool(flow,row,providers);
  assert.ok(candidates.length);
  const next=forecast.replacement(flow,row,forecast.draw(candidates,()=>0),providers,now);
  assert.equal(next.instances.length,1);
  assert.equal(selection.modifierLoad(next.instances,flow.gymKey),1);
});
test('Modifier Jackpot waits until the final choice and pays only once',()=>{
  const game=fixture(),flow=game.openingFlowLedger;
  for(const id of ['modifier-jackpot','event-surge','token-drop','league-stimulus'])roll(flow,id);
  let g=step(game,'host',request(game,'advance','finish'),()=>0.99);
  assert.equal(g.openingFlowLedger.generation.jackpot,undefined);
  g=step(g,'alice',request(g,'forecast-roll','roll','slot0'),()=>0);
  g=step(g,'alice',request(g,'forecast-keep','keep','slot0'));
  assert.equal(g.state.players[0].balance,10000);
  g=step(g,'host',request(g,'advance','pay'));
  assert.equal(g.state.players[0].balance,12000);
  assert.equal(g.openingFlowLedger.generation.jackpot.entries.length,2);
});

const lucky=require('../perk-lucky-break');
const privateChoice=(game,user='alice')=>require('../private-gameplay-delivery').project(game,user).luckyForecast;
for(const choice of ['pass-lucky','first','reroll'])test('Lucky Break · Open Forecast '+choice+' locks only the retained alternative',()=>{
  let g=completedRolls();
  g.state.players[0].perks=['Lucky Break'];
  const base=structuredClone(g.openingFlowLedger.generation);
  const act=(command,id=command)=>request(g,'forecast-'+command,id,'slot0');
  const reject=(cmd,user='alice')=>assert.equal(opening.execute(g,user,cmd,{now,random:noRoll}).ok,false);
  reject(act('lucky'));
  g=step(g,'alice',act('roll'),()=>0.15);
  const first=structuredClone(g.openingFlowLedger.forecast.offer);
  assert.equal(g.state.openingFlow.openForecast.offer,null);
  assert.equal(privateChoice(g).first.rarity,'Uncommon');
  assert.equal(privateChoice(g,'host'),null);
  assert.ok(lucky.availableForPlayer(g.state,'a'));
  for(const cmd of ['roll','replace','keep','first','reroll'])reject(act(cmd,'reject'+cmd));
  reject(act('lucky'),'host');reject({...act('lucky'),offer:first});
  reject({...act('lucky'),instanceId:'slot1'});reject({...act('lucky'),expectedVersion:0});
  reject(request(g,'advance','early'),'host');
  let expected=first;
  if(choice!=='pass-lucky'){
    g=step(g,'alice',act('lucky'),()=>0.7);
    assert.equal(lucky.availableForPlayer(g.state,'a'),false);
    assert.equal(g.state.luckyBreakWheelUses.length,1);
    const challenger=g.openingFlowLedger.forecast.lucky.reroll;
    assert.notEqual(challenger.modifierId,first.modifierId);
    assert.notEqual(challenger.modifierId,'event-surge');
    assert.equal(privateChoice(g).reroll.rarity,'Uncommon');
    assert.equal(privateChoice(g,'host'),null);
    assert.equal(g.state.openingFlow.openForecast.offer,null);
    assert.deepEqual(g.openingFlowLedger.generation,base);
    for(const cmd of ['lucky','pass-lucky','replace','keep'])reject(act(cmd,'later'+cmd));
    reject(act('first','lucky'));
    if(choice==='reroll')expected={...first,...challenger};
  }
  g=step(g,'alice',act(choice));
  assert.equal(privateChoice(g),null);
  assert.equal(lucky.availableForPlayer(g.state,'a'),choice==='pass-lucky');
  assert.deepEqual(g.openingFlowLedger.forecast.offer,expected);
  reject(act('lucky','late'));reject(act('reroll','late'));
  g=step(g,'alice',act('replace'));
  const result=g.openingFlowLedger.generation.instances[0];
  assert.equal(result.modifierId,expected.modifierId);
  assert.deepEqual(result.parameters,expected.parameters);
  assert.equal(result.instanceId,'slot0');
  assert.deepEqual(g.openingFlowLedger.generation.instances[1],base.instances[1]);
  g=step(g,'host',request(g,'forecast-reopen','undo'));
  assert.deepEqual(g.openingFlowLedger.forecast.offer,expected);
  assert.deepEqual(g.openingFlowLedger.generation,base);
  reject(act('lucky','correction'));
  assert.equal(lucky.availableForPlayer(g.state,'a'),choice==='pass-lucky');
  g=step(g,'alice',act('keep'));
  assert.equal(g.openingFlowLedger.generation.instances[0].modifierId,'event-surge');
});
test('Lucky Break · Open Forecast respects an earlier use, suppression and the eligibility at roll time',()=>{
  for(const mode of ['spent','suppressed','late']){
    let g=completedRolls();
    if(mode!=='late')g.state.players[0].perks=['Lucky Break'];
    if(mode==='spent')g.state=lucky.spendWheel(g.state,{playerId:'a',id:'dark-sage'});
    if(mode==='suppressed')g.state.lingeringStatuses=[{type:'cold-wave-suppression',status:'active',targetPlayerId:'a',series:'Kanto',gym:3,payload:{suppressedSystem:'perks'}}];
    g=step(g,'alice',request(g,'forecast-roll','roll','slot0'),()=>0.5);
    g.state.players[0].perks=['Lucky Break'];
    assert.ok(g.state.openingFlow.openForecast.offer,mode);
    assert.equal(privateChoice(g),null);
    assert.equal(opening.execute(g,'alice',request(g,'forecast-lucky','late','slot0'),{now,random:noRoll}).ok,false);
  }
});

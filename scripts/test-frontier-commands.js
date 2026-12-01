"use strict";
const {test}=require('node:test'),assert=require('node:assert/strict');
const commands=require('../frontier-commands.js'),timing=require('../provisional-declaration-runtime.js'),undo=require('../undo-commands.js');
function fixture(){
 const game={version:1,members:[{userId:'host',role:'owner'},{userId:'actor',role:'player'}],state:{series:'Kanto',gym:3,currentPhase:'action',phaseState:{},log:[],
 players:[{id:'a',siteUserId:'actor',name:'A'}],pokemonRecords:[{id:'p',trainerId:'a',name:'Rotom-Wash',status:'Active',rosterType:'Active',effectBuffs:[]}],actionServiceSessions:[]}};
 timing.actionGymState(game.state,{create:true}).turnOrderPlayerIds=['a'];reserve(game);return game;
}
function reserve(g){return timing.reserveDestination(g.state,{playerId:'a',locationId:'battle-tent',serviceId:'battle-tent-visit',actionNumber:1,requestId:'reserve'},'now');}
const cmd=(g,command,pokemonId='')=>({command,playerId:'a',pokemonId,requestId:command+g.version,expectedVersion:g.version});
test('Frontier start/ready spend once, defer offers and preserve them through host undo',()=>{
 const before=fixture(),start=cmd(before,'start');let result=commands.execute(before,'actor',start,'now');assert.equal(result.ok,true,result.error);
 let game=result.game;assert.deepEqual(game.state.actionServiceSessions[0].offers,[]);
 assert.equal(commands.execute(game,'actor',start,'now').duplicate,true);
 assert.equal(timing.actionUsed(timing.actionGymState(game.state),'a',game.state),1);
 assert.equal(commands.execute(game,'host',cmd(game,'ready','p'),'now').status,403);
 assert.equal(commands.execute(game,'actor',cmd(game,'ready','not-owned'),'now').status,409);
 result=commands.execute(game,'actor',cmd(game,'ready','p'),'now');assert.equal(result.ok,true,result.error);game=result.game;
 const offers=game.state.actionServiceSessions[0].offers;assert.equal(offers.length,3);
 assert.equal(game.state.pokemonRecords[0].effectBuffs[0].duration,'gym');
 assert.equal(commands.execute(game,'actor',cmd(game,'ready','p'),'now').status,409);
 for(const type of ['undoFrontierReady','undoFrontierStart']){
  game=JSON.parse(JSON.stringify(game));const d=game.undoFoundation.decisions.find(d=>d.type===type);
  result=undo.execute(game,'host',{command:'undo',decisionId:d.id,requestId:type,expectedVersion:game.version},'later');assert.equal(result.ok,true,result.error);game=result.game;
 }
 assert.equal(game.state.pokemonRecords[0].effectBuffs.length,0);assert.equal(reserve(game).ok,true);
 game=commands.execute(game,'actor',cmd(game,'start'),'later').game;
 game=commands.execute(game,'actor',cmd(game,'ready','p'),'later').game;
 assert.deepEqual(game.state.actionServiceSessions[0].offers,offers);
 const forged=structuredClone(game.state);forged.actionServiceSessions[0].battleReadyPokemonId='forged';assert.ok(commands.snapshotConflict(game,forged));
});
test('M5.1 guarantees move and Ability offers while Frontier VIP reveals four and adds credit',()=>{
 let game=fixture();const ids=['move-research-grant','ability-research-grant','frontier-vip'];game.state.modifierInstances=ids.map((modifierId,index)=>({id:'m'+index,modifierId,gymKey:'Kanto:G3',status:'active'}));
 let result=commands.execute(game,'actor',cmd(game,'start'),'now');assert.equal(result.ok,true,result.error);game=result.game;
 result=commands.execute(game,'actor',cmd(game,'ready','p'),'now');assert.equal(result.ok,true,result.error);game=result.game;
 const session=game.state.actionServiceSessions[0],catalog=require('../frontier-training-data');assert.equal(session.offers.length,4);assert.equal(session.trainingCredit,3500);
 assert.ok(session.offers.some(id=>require('../modifier-facilities').moveFocused(catalog.find(row=>row.id===id))));assert.ok(session.offers.some(id=>require('../modifier-facilities').abilityFocused(catalog.find(row=>row.id===id))));
 assert.deepEqual(session.modifierOfferGuarantees,{move:true,ability:true});
});
test('every training offer charges server prices, targets the selected record and reverses rewards',()=>{
 for(const offer of require('../frontier-training-data.js')) {
  let game=fixture();game.state.players[0].balance=20000;game.state.players[0].badgePoints=0;
  game=commands.execute(game,'actor',cmd(game,'start'),'now').game;
  game=commands.execute(game,'actor',cmd(game,'ready','p'),'now').game;
  game.state.actionServiceSessions[0].offers=[offer.id];
  const buy={...cmd(game,'purchase'),offerId:offer.id,useCredit:true,category:'Special'};
  let result=commands.execute(game,'actor',buy,'now');assert.equal(result.ok,true,offer.id+': '+result.error);game=result.game;
  assert.equal(game.state.players[0].balance,20000-Math.max(0,offer.price-2500));
  assert.equal(commands.execute(game,'actor',buy,'now').duplicate,true);
  if(offer.reward) {
   assert.ok(game.state.actionServiceSessions[0].pending.choices[0].options.length,offer.id);
   if(offer.researchChoices)assert.equal(game.state.actionServiceSessions[0].pending.choices[0].options.length,offer.researchChoices);
   result=commands.execute(game,'actor',{...cmd(game,'resolve'),choiceIndex:0},'now');assert.equal(result.ok,true,result.error);game=result.game;
   const grant=game.state.pokemonRecords[0].effectBuffs.at(-1);assert.equal(grant.duration,offer.temporary?'gym':'permanent');
   const d=game.undoFoundation.decisions.at(-1);
   result=undo.execute(game,'host',{command:'undo',decisionId:d.id,requestId:'undo-reward',expectedVersion:game.version},'later');assert.equal(result.ok,true,result.error);game=result.game;
  }
  const purchase=game.undoFoundation.decisions.find(d=>d.type==='undoFrontierTraining'&&d.ledger.length);
  result=undo.execute(JSON.parse(JSON.stringify(game)),'host',{command:'undo',decisionId:purchase.id,requestId:'undo-purchase',expectedVersion:game.version},'later');
  assert.equal(result.ok,true,result.error);assert.equal(result.game.state.players[0].balance,20000);assert.equal(result.game.state.actionServiceSessions[0].trainingCredit,2500);
 }
});
test('Ability Research reroll preserves replacement after undo and refuses a second reroll',()=>{
 let game=fixture();game.state.players[0].balance=20000;
 game=commands.execute(game,'actor',cmd(game,'start'),'now').game;game=commands.execute(game,'actor',cmd(game,'ready','p'),'now').game;
 game.state.actionServiceSessions[0].offers=['ability-research'];
 game=commands.execute(game,'actor',{...cmd(game,'purchase'),offerId:'ability-research',useCredit:true,category:''},'now').game;
 const original=structuredClone(game.state.actionServiceSessions[0].pending.choices);
 let result=commands.execute(game,'actor',cmd(game,'reroll'),'now');assert.equal(result.ok,true,result.error);game=result.game;
 const replacement=structuredClone(game.state.actionServiceSessions[0].pending.choices);
 assert.equal(commands.execute(game,'actor',cmd(game,'reroll'),'now').status,409);
 const d=game.undoFoundation.decisions.at(-1);result=undo.execute(game,'host',{command:'undo',decisionId:d.id,requestId:'undo-reroll',expectedVersion:game.version},'later');assert.equal(result.ok,true,result.error);game=result.game;
 assert.deepEqual(game.state.actionServiceSessions[0].pending.choices,original);
 game=commands.execute(JSON.parse(JSON.stringify(game)),'actor',cmd(game,'reroll'),'later').game;
 assert.deepEqual(game.state.actionServiceSessions[0].pending.choices,replacement);
});
test('Frontier injection pools enforce Apex and Forbidden eligibility',()=>{
 const training=require('../frontier-training-commands.js'),game=fixture(),p=game.state.pokemonRecords[0];
 const ability=require('../frontier-training-data.js').find(o=>o.id==='ability-injection');
 p.naturalTier='Great';let pool=training.options(game.state,p,ability,'');
 assert.equal(pool.some(o=>o.name==='Huge Power'),false);assert.equal(pool.some(o=>o.name==='Wonder Guard'),false);
 p.naturalTier='Safari';pool=training.options(game.state,p,ability,'');
 assert.equal(pool.some(o=>o.name==='Huge Power'),true);assert.equal(pool.some(o=>o.name==='Wonder Guard'),false);
});

test('Selected entry validates before spending and atomically applies Battle Ready',()=>{
 const game=fixture(),old=structuredClone(game);
 assert.equal(commands.execute(game,'actor',cmd(game,'enter'),'now').status,400);
 assert.equal(commands.execute(game,'actor',cmd(game,'enter','missing'),'now').status,409);
 assert.deepEqual(game,old);
 const input=cmd(game,'enter','p'),r=commands.execute(game,'actor',input,'now');assert.equal(r.ok,true,r.error);
 assert.equal(r.game.version,game.version+1);assert.equal(r.game.state.actionServiceSessions[0].battleReadyPokemonId,'p');
 assert.equal(r.game.state.actionServiceSessions[0].offers.length,3);
 assert.equal(timing.actionUsed(timing.actionGymState(r.game.state),'a',r.game.state),1);
 assert.equal(commands.execute(r.game,'actor',input,'now').duplicate,true);
});
test('Group Training, Move Injection and Move Research undo in reverse decision order',()=>{
 let g=fixture();g.state.players[0].balance=30000;g.state.players[0].badgePoints=0;
 g=commands.execute(g,'actor',cmd(g,'enter','p'),'now').game;
 g.state.actionServiceSessions[0].offers=['group-training','move-injection','move-research'];
 const baseline=structuredClone(g),ids=[];
 for(const offerId of g.state.actionServiceSessions[0].offers.slice()){
  let r=commands.execute(g,'actor',{...cmd(g,'purchase'),offerId,useCredit:true,category:'Special'},'now');assert.equal(r.ok,true,r.error);g=r.game;ids.push(g.undoFoundation.decisions.at(-1).id);
  if(g.state.actionServiceSessions[0].pending){r=commands.execute(g,'actor',{...cmd(g,'resolve'),choiceIndex:0},'now');assert.equal(r.ok,true,r.error);g=r.game;ids.push(g.undoFoundation.decisions.at(-1).id);}
 }
 for(const id of ids.reverse()){
  const r=undo.execute(JSON.parse(JSON.stringify(g)),'host',{command:'undo',decisionId:id,requestId:'undo-'+id,expectedVersion:g.version},'later');assert.equal(r.ok,true,r.error);g=r.game;
 }
 assert.deepEqual(g.state.pokemonRecords,baseline.state.pokemonRecords);assert.equal(g.state.players[0].balance,30000);assert.deepEqual(g.state.actionServiceSessions,baseline.state.actionServiceSessions);
});

function groupedFrontierFixture(){
 let g=fixture();g.state.players[0].balance=30000;g.state.players[0].badgePoints=0;
 g.frontierReplay={[JSON.stringify(['Kanto',3,'a',1])]:['group-training','move-injection','move-research']};
 g=commands.execute(g,'actor',cmd(g,'enter','p'),'now').game;
 for(const offerId of ['group-training','move-injection','move-research']){
  let r=commands.execute(g,'actor',{...cmd(g,'purchase'),offerId,useCredit:true,category:'Special'},'now');assert.equal(r.ok,true,r.error);g=r.game;
  if(g.state.actionServiceSessions[0].pending){r=commands.execute(g,'actor',{...cmd(g,'resolve'),choiceIndex:0},'now');assert.equal(r.ok,true,r.error);g=r.game;}
 }
 return g;
}
test('Whole Frontier undo is atomic, host-only, retry safe and preserves random replay',()=>{
 const g=groupedFrontierFixture(),original=structuredClone(g),group=undo.view(g,'host').actionGroups[0];assert.equal(group.blockedReason,'');
 const c={command:'undo-action',decisionId:group.id,requestId:'whole',expectedVersion:g.version};
 assert.equal(undo.execute(g,'actor',c,'later').status,403);
 const r=undo.execute(g,'host',c,'later');assert.equal(r.ok,true,r.error);assert.deepEqual(g,original);
 assert.equal(r.game.version,g.version+1);assert.equal(r.game.state.players[0].balance,30000);assert.equal(r.game.state.pokemonRecords[0].effectBuffs.length,0);
 assert.equal(timing.actionUsed(timing.actionGymState(r.game.state),'a',r.game.state),0);assert.equal(r.game.state.actionServiceSessions.length,0);
 assert.deepEqual(r.game.frontierReplay,g.frontierReplay);assert.deepEqual(r.game.frontierResearchReplay,g.frontierResearchReplay);
 assert.equal(undo.execute(r.game,'host',c,'later').duplicate,true);
});
test('Whole Action request and dependency failure never partially reverse steps',()=>{
 const g=groupedFrontierFixture(),group=undo.view(g,'host').actionGroups[0];
 const c={command:'request-action',decisionId:group.id,requestId:'request',expectedVersion:g.version};
 assert.equal(undo.execute(g,'outsider',c,'later').status,403);
 const requested=undo.execute(g,'actor',c,'later');assert.equal(requested.ok,true,requested.error);
 assert.equal(requested.game.undoFoundation.requests[0].scope,'action');
 const blocked=structuredClone(g);blocked.state.players[0].balance++;const before=structuredClone(blocked);
 const result=undo.execute(blocked,'host',{...c,command:'undo-action'},'later');assert.equal(result.ok,false);assert.deepEqual(blocked,before);
 const approved=undo.execute(requested.game,'host',{...c,command:'undo-action',requestId:'approve',expectedVersion:requested.game.version},'later');assert.equal(approved.ok,true,approved.error);assert.equal(approved.game.undoFoundation.requests[0].status,'approved');
});

test('Whole undo rolls back nothing when a final visit reversal fails after valid training reversals',()=>{
 const g=groupedFrontierFixture();timing.actionGymState(g.state).turnOrderPlayerIds.push('later-player');
 const before=structuredClone(g),root=g.undoFoundation.decisions.find(d=>d.type==='undoFrontierStart');
 const r=undo.execute(g,'host',{command:'undo-action',decisionId:root.id,requestId:'late-failure',expectedVersion:g.version},'later');
 assert.equal(r.ok,false);assert.deepEqual(g,before);
});

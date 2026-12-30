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
test('Frontier Pass uses the selected pass without an unrelated Payday fee, survives reload and refunds on start undo',()=>{
 const g=fixture(),p=g.state.players[0];p.perks=['Breeder Pass'];p.balance=1500;
 g.state.players.push({id:'b',name:'B',balance:0});
 require('../token-control-effects').resolvePayday(g.state,{actorPlayerId:'b',targetPlayerId:'b',sourceEffectId:'payday'});
 g.state.perkSystem={assignments:[{id:'pass',perkId:'breeder-pass',perkName:'Breeder Pass',playerId:'a',status:'active',tier:'C',usesRemaining:1}]};
 const c={...cmd(g,'enter','p'),passId:'pass'};
 assert.equal(commands.execute(g,'host',c,'now').status,403);
 assert.equal(commands.execute(g,'actor',{...c,passId:'missing'},'now').status,409);
 p.balance=999;assert.equal(commands.execute(g,'actor',c,'now').ok,true);
 assert.equal(g.state.perkSystem.assignments[0].usesRemaining,1);p.balance=1500;
 let r=commands.execute(g,'actor',c,'now');assert.equal(r.ok,true,r.error);
 let current=JSON.parse(JSON.stringify(r.game));
 assert.equal(current.state.players[0].balance,1500);assert.equal(current.state.players[1].balance,0);
 assert.deepEqual(current.state.players[0].perks,[]);
 assert.equal(current.state.perkSystem.assignments[0].status,'consumed');
 assert.equal(timing.actionUsed(timing.actionGymState(current.state),'a',current.state),0);
 assert.equal(commands.execute(current,'actor',c,'retry').duplicate,true);
 for(const type of ['undoFrontierReady','undoFrontierStart']){
   const d=current.undoFoundation.decisions.find(x=>x.type===type);
   r=undo.execute(current,'host',{command:'undo',decisionId:d.id,requestId:type,expectedVersion:current.version},'later');
   assert.equal(r.ok,true,r.error);current=r.game;
 }
 assert.deepEqual(current.state.perkSystem,g.state.perkSystem);
 assert.deepEqual(current.state.players.map(p=>p.balance),[1500,0]);
 assert.deepEqual(current.state.players[0].perks,['Breeder Pass']);
});
test('Training Account respects suppression and temporary expiry at Frontier entry', () => {
  for (const mode of ['active','replaced','expired','suppressed']) {
    const g=fixture();
    g.state.players[0].perks=['Training Account'];
    g.state.perkSystem={assignments:[{id:'training',playerId:'a',perkId:'training-account',
      status:mode==='replaced'?'replaced':'active',...(mode==='expired'?{vendingTemporary:true,series:'Kanto',gym:1,mirroredPerkAdded:true}:{})}]};
    if (mode==='suppressed') require('../token-control-effects').resolveColdWave(g.state,{sourceEffectId:'cold',targetPlayerId:'a',choiceKind:'perks'},{series:'Kanto',gym:3});
    const r=commands.execute(g,'actor',cmd(g,'start'),'now');
    assert.equal(r.ok,true,r.error);
    const session=r.game.state.actionServiceSessions[0];
    assert.equal(session.trainingCredit,mode==='active'?3500:2500,mode);
    assert.equal(session.trainingAccount,mode==='active',mode);
  }
});
test('M5.5 Research Breakthrough doubles the rare roll and preserves VIP and both guarantees',()=>{
 const catalog=require('../frontier-training-data'),facilities=require('../modifier-facilities');
 const hasRare=ids=>ids.filter(id=>catalog.find(row=>row.id===id).rare).length;
 for(const [rules,expected] of [[{},[1,0,0]],[{researchBreakthroughId:'research'},[1,1,0]]]){
  const result=[0,1,2].map(roll=>{
    let calls=0;
    return hasRare(commands.rollOffers(false,rules,()=>calls++===3?roll:0));
  });
  assert.deepEqual(result,expected);
 }
 const vip=commands.rollOffers(true,{researchBreakthroughId:'research',move:true,ability:true},()=>0);
 assert.equal(vip.length,5);
 assert.equal(hasRare(vip),1);
 const composed=facilities.ensureFrontierOffers(['day-care','tm-workshop','certification'],catalog,{move:true,ability:true},pool=>pool[0]);
 assert.equal(hasRare(composed),1);
 assert.ok(composed.includes('ability-research'));
});

test('M5.5 Frontier persists the Research visit roll and grants +4 only for Day Care with its normal TM choice',()=>{
 let game=fixture();
 game.state.players[0].balance=20000;
 game.state.modifierInstances=['research-breakthrough','intensive-training'].map(modifierId=>({id:modifierId,modifierId,gymKey:'Kanto:G3',status:'active'}));
 const key=JSON.stringify(['Kanto',3,'a',1,'research-breakthrough','intensive-training']);
 const entered=commands.execute(game,'actor',cmd(game,'enter','p'),'now');
 assert.equal(entered.ok,true,entered.error);
 const visit=entered.game.state.actionServiceSessions[0];
 assert.equal(entered.game.frontierVisitReplayKeys[visit.id],key);
 assert.deepEqual(entered.game.frontierReplay[key],visit.offers);
 const forged=structuredClone(entered.game.state);
 delete forged.actionServiceSessions[0].researchBreakthroughId;
 assert.ok(commands.snapshotConflict(entered.game,forged));
 function reverse(current,type){
   const d=current.undoFoundation.decisions.filter(d=>d.status==='available'&&d.type===type).at(-1);
   const result=undo.execute(current,'host',{command:'undo',decisionId:d.id,requestId:type+current.version,expectedVersion:current.version},'later');
   assert.equal(result.ok,true,result.error);
   return result.game;
 }
 let replay=reverse(reverse(JSON.parse(JSON.stringify(entered.game)),'undoFrontierReady'),'undoFrontierStart');
 assert.equal(reserve(replay).ok,true);
 replay=commands.execute(replay,'actor',cmd(replay,'enter','p'),'later').game;
 assert.deepEqual(replay.state.actionServiceSessions[0].offers,visit.offers);

 // Pick a valid saved lineup so these two purchases are independent of the random visit lineup above.
 game.frontierReplay={[key]:['day-care','group-training','certification']};
 game=commands.execute(game,'actor',cmd(game,'enter','p'),'now').game;
 const baseline=JSON.parse(JSON.stringify(game));
 for (const [offerId,levels] of [['day-care',4],['group-training',3]]) {
  const buy={...cmd(game,'purchase'),offerId,useCredit:false,category:''};
  const bought=commands.execute(game,'actor',buy,'now');
  assert.equal(bought.ok,true,bought.error);
  let current=JSON.parse(JSON.stringify(bought.game));
  const grant=current.state.pokemonRecords[0].effectBuffs.at(-1);
  assert.equal(grant.amount,levels);assert.equal(grant.duration,'permanent');
  assert.equal(current.state.players[0].balance,17500);
  assert.equal(commands.execute(current,'actor',buy,'later').duplicate,true);
  if(offerId==='day-care'){
   assert.equal(grant.modifierInstanceId,'intensive-training');
   assert.ok(current.state.actionServiceSessions[0].pending.choices[0].options.length);
   current=commands.execute(current,'actor',{...cmd(current,'resolve'),choiceIndex:0},'now').game;
   assert.equal(current.state.pokemonRecords[0].effectBuffs.at(-1).type,'moveGrant');
   current=reverse(current,'undoFrontierTraining');
  }else assert.equal(grant.modifierInstanceId,undefined);
  current=reverse(current,'undoFrontierTraining');
  assert.deepEqual(current.state.pokemonRecords,baseline.state.pokemonRecords);
  assert.equal(current.state.players[0].balance,baseline.state.players[0].balance);
 }
});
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
 const {readCustomizationProgress,readSpendingProgress}=require('../trainer-coin-progress');
 for(const offer of require('../frontier-training-data.js')) {
  let game=fixture();game.state.players[0].balance=20000;game.state.players[0].badgePoints=0;
  game=commands.execute(game,'actor',cmd(game,'start'),'now').game;
  game=commands.execute(game,'actor',cmd(game,'ready','p'),'now').game;
  game.state.actionServiceSessions[0].offers=[offer.id];
  const buy={...cmd(game,'purchase'),offerId:offer.id,useCredit:true,category:'Special'};
  let result=commands.execute(game,'actor',buy,'now');assert.equal(result.ok,true,offer.id+': '+result.error);game=result.game;
  assert.equal(game.state.players[0].balance,20000-Math.max(0,offer.price-2500));
  assert.equal(readSpendingProgress(game,'a').career.spending,Math.max(0,offer.price-2500));
  assert.equal(readCustomizationProgress(game,'a').career.customizedPokemon,0);
  assert.equal(commands.execute(game,'actor',buy,'now').duplicate,true);
  if(offer.reward) {
   assert.ok(game.state.actionServiceSessions[0].pending.choices[0].options.length,offer.id);
   if(offer.researchChoices)assert.equal(game.state.actionServiceSessions[0].pending.choices[0].options.length,offer.researchChoices);
   result=commands.execute(game,'actor',{...cmd(game,'resolve'),choiceIndex:0},'now');assert.equal(result.ok,true,result.error);game=result.game;
   const grant=game.state.pokemonRecords[0].effectBuffs.at(-1);assert.equal(grant.duration,offer.temporary?'gym':'permanent');
   assert.equal(readCustomizationProgress(JSON.parse(JSON.stringify(game)),'a').career.customizedPokemon,offer.temporary?0:1);
   const d=game.undoFoundation.decisions.at(-1);
   result=undo.execute(game,'host',{command:'undo',decisionId:d.id,requestId:'undo-reward',expectedVersion:game.version},'later');assert.equal(result.ok,true,result.error);game=result.game;
   assert.equal(readCustomizationProgress(game,'a').career.customizedPokemon,0);
  }
  const purchase=game.undoFoundation.decisions.find(d=>d.type==='undoFrontierTraining'&&d.ledger.length);
  result=undo.execute(JSON.parse(JSON.stringify(game)),'host',{command:'undo',decisionId:purchase.id,requestId:'undo-purchase',expectedVersion:game.version},'later');
  assert.equal(result.ok,true,result.error);assert.equal(result.game.state.players[0].balance,20000);assert.equal(result.game.state.actionServiceSessions[0].trainingCredit,2500);
  assert.equal(readSpendingProgress(result.game,'a').career.spending,0);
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
test('connected Frontier recovers each name-only predecessor without pooling charges',()=>{
  for(const [name,id] of [['Dragon Pass','dragon-pass'],['Frontier Pass','dragon-pass'],['Breeder Pass','breeder-pass'],['R&D Trial','r-d-trial']]){
    const game=fixture();game.state.players[0].perks=[name];
    const c={...cmd(game,'enter','p'),passId:'legacy-perk:a:'+id};
    const result=commands.execute(game,'actor',c,'now');assert.equal(result.ok,true,result.error);
    const saved=JSON.parse(JSON.stringify(result.game));
    assert.equal(saved.state.perkSystem.assignments[0].usesRemaining,1);
    assert.equal(saved.state.actionServiceSessions[0].battleReadyPokemonId,'p');
    assert.equal(commands.execute(saved,'actor',c,'retry').duplicate,true);
  }
});

test('Tax Collector takes one charge when Group Training commits and restores it on host correction',()=>{
 let g=fixture();g.state.players[0].balance=2600;g.state.players.push({id:'b',name:'B',balance:100,perks:['Tax Collector']});
 const tax=require('../perk-tax-collector');tax.open(g.state);tax.current(g.state).marks.push({id:'mark',playerId:'b',targetId:'a',status:'active'});
 g.frontierReplay={[JSON.stringify(['Kanto',3,'a',1])]:['group-training','certification','day-care']};
 let result=commands.execute(g,'actor',cmd(g,'enter','p'),'now');assert.equal(result.ok,true,result.error);
 g=result.game;const body={...cmd(g,'purchase'),offerId:'group-training',useCredit:false,category:''};
 result=commands.execute(g,'actor',body,'now');assert.equal(result.ok,true,result.error);
 g=JSON.parse(JSON.stringify(result.game));assert.equal(commands.execute(g,'actor',body,'retry').duplicate,true);
 assert.deepEqual(g.state.players.map(p=>p.balance),[-650,850]);assert.equal(g.state.pokemonRecords[0].effectBuffs.find(b=>b.type==='levelBonus').amount,3);
 result=undo.execute(g,'host',{command:'undo',decisionId:g.undoFoundation.decisions.at(-1).id,requestId:'undo-buy',expectedVersion:g.version},'later');
 assert.equal(result.ok,true,result.error||result.reason);assert.deepEqual(result.game.state.players.map(p=>p.balance),[2600,100]);
 assert.equal(tax.current(result.game.state).charges.length,0);
});

test('Tax Collector treats Day Care Levels and its later TM choice as one effect and a second purchase as another',()=>{
 const tax=require('../perk-tax-collector');let g=fixture();g.state.players[0].balance=20000;
 g.state.players.push({id:'b',name:'B',balance:0,perks:['Tax Collector']});tax.open(g.state);
 tax.current(g.state).marks.push({id:'mark',playerId:'b',targetId:'a',status:'active'});
 g.frontierReplay={[JSON.stringify(['Kanto',3,'a',1])]:['day-care','group-training','certification']};
 const act=(command,extra={})=>{const body={...cmd(g,command,command==='enter'?'p':''),...extra};
   const reply=commands.execute(g,'actor',body,'now');assert.ok(reply.ok,reply.error);
   g=JSON.parse(JSON.stringify(reply.game));assert.ok(commands.execute(g,'actor',body,'retry').duplicate);};
 const buy=offerId=>act('purchase',{offerId,useCredit:false,category:''});
 act('enter');buy('day-care');assert.equal(g.state.players[1].balance,750);
 act('resolve',{choiceIndex:0});assert.equal(g.state.players[1].balance,750);
 assert.ok(g.state.pokemonRecords[0].effectBuffs.some(b=>b.type==='moveGrant'));
 buy('group-training');buy('certification');
 assert.deepEqual(tax.current(g.state).charges.map(c=>c.effectName),['Day Care','Group Training']);
 assert.equal(g.state.players[1].balance,1500);
});

test('Victory Road training catalogs follow tier overrides and current Gym format without sharing mutable choices',()=>{
 const {options}=require('../frontier-training-commands');
 const policy=require('../encounter-customization-rules'),pools=require('../silph-data');
 const {customizationLegality}=require('../token-control-effects');
 const state=fixture().state,pokemon={name:'Rotom-Wash'};
 function check(apex){
  const choices=options(state,pokemon,{id:'silph-rd',reward:'silph'});
  for(const [kind,plural] of [['move','moves'],['ability','abilities']]){
   const expected=pools[plural].filter(name=>policy.allowed(kind,name,apex,customizationLegality,state));
   assert.deepEqual(choices[plural].map(o=>o.name),expected);
   choices[plural][0].name='mutated';
   choices[plural].pop();
  }
 }
 state.pokemonTierOverrides={'Rotom-Wash':{balanceTier:'LC'}};
 check(false);
 state.pokemonTierOverrides['Rotom-Wash'].balanceTier='Safari';
 check(true);
 pokemon.naturalTier='LC';
 check(false);
 state.modifierInstances=[{modifierId:'open-format',status:'active',gymKey:'Kanto:G3'}];
 check(false);
 state.modifierInstances[0].suppressed=true;
 check(false);
 delete state.pokemonTierOverrides;
 delete pokemon.naturalTier;
 const baseline=options(state,pokemon,{reward:'ability'});
 state.pokemonTierOverrides={'Rotom-Wash':{balanceTier:'Safari'}};
 check(true);
 delete state.pokemonTierOverrides;
 assert.deepEqual(options(state,pokemon,{reward:'ability'}),baseline);
});

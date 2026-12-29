'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createEngine}=require('../perk-acquisition');
const {createHandler,luckyOffers}=require('../perk-commands');
const lucky=require('../perk-lucky-break');
const undo=require('../undo-commands');
const definitions=['A','B','C'].flatMap(tier=>Array.from({length:5},(_,i)=>({id:tier+i,name:tier+' choice '+i,tier})));
const roll=g=>g.state.perkSystem.pendingRolls[0];
const reload=g=>JSON.parse(JSON.stringify(g));
let seq=0;
function fixture({tier=.8,brokerFirst=false,safety=false,forced=false,defs=definitions,perks=['Lucky Break','Perk Broker']}={}){
  const game={version:1,members:[{userId:'owner',role:'owner'},{userId:'actor',role:'player'}],
    state:{series:'Kanto',gym:1,players:[{id:'p',name:'Alex',siteUserId:'actor',perks,sagaPoints:8},
      {id:'q',name:'Blair',perks:[]}],log:[],perkSystem:{aTierSafetyEligiblePlayerIds:safety?['p']:[]}}};
  let samples=[];
  const engine=createEngine([...defs,{id:'lucky-break',name:'Lucky Break',tier:'C',offerBanned:true}],()=>samples.shift()??0,()=>String(++seq));
  const handler=createHandler(engine);
  const initial=forced?{...game,state:engine.rewardOffer(game.state,'p','road','now','legacy:C0').state}:
    handler.execute(game,'actor',{command:'award-earned',playerId:'p',expectedVersion:1,requestId:'earn'},'now').game;
  samples=brokerFirst?[0,tier,0]:[tier,0];
  const send=(g,command='lucky-offer',perkId=roll(g).luckyBreak?.originalId||roll(g).choices[0].perkId,extra={},user='actor')=>
    handler.execute(g,user,{command,perkId,playerId:'p',rollId:roll(g).rollId,expectedVersion:g.version,requestId:String(++seq),...extra},'later');
  const run=(...args)=>{const result=send(...args);assert.equal(result.ok,true,result.error);return reload(result.game);};
  return {initial,send,run};
}
function correct(g,id=g.state.log[0].id){
  const result=undo.execute(g,'owner',{command:'undo',requestId:String(++seq),decisionId:id,expectedVersion:g.version},'undo');
  assert.equal(result.ok,true,result.error);return reload(result.game);
}
const replacement=g=>luckyOffers(g,['p'])[0].reroll;

for(const [sample,expected] of [[0,'C'],[.66999,'C'],[.67,'B'],[.94999,'B'],[.95,'A'],[.99999,'A']]){
  test('Lucky Break uses normal Perk tier odds at '+sample+' and updates just the selected position',()=>{
    const {initial,run}=fixture({tier:sample});
    const before=roll(initial).choices;
    const compared=run(initial,'lucky-offer',before[1].perkId);
    const next=replacement(compared);
    assert.equal(next.tier,expected);
    assert.ok(!before.some(c=>c.perkId===next.perkId));
    assert.deepEqual(roll(compared).choices,before);
    assert.ok(!compared.state.perkSystem.aTierSafetyTriggered);
    const kept=run(compared,'keep-offer-reroll');
    assert.deepEqual(roll(kept).choices,[before[0],next,before[2]]);
    assert.deepEqual(kept.state.perkSystem.aTierSafetyEligiblePlayerIds,expected==='A'?['q']:[]);
    assert.equal(roll(kept).claimed,false);
    const claimed=run(kept,'claim',next.perkId);
    assert.equal(roll(claimed).chosenPerkId,next.perkId);
    assert.equal(lucky.availableForPlayer(claimed.state,'p'),false);
    assert.equal(lucky.availableForPlayer({...claimed.state,gym:2},'p'),true);
  });
}

test('private Perk comparison enforces seat, stale commands, save guard, duplicate retry and dependent undo',()=>{
  const {initial,send,run}=fixture({tier:.97});
  const request={requestId:'compare',expectedVersion:initial.version};
  assert.equal(send(initial,'lucky-offer',undefined,request,'owner').status,403);
  assert.equal(send(initial,'lucky-offer',undefined,{tier:'A'}).status,400);
  assert.equal(send(initial,'lucky-offer','invented').status,409);
  const compared=run(initial,'lucky-offer',undefined,request);
  assert.deepEqual(luckyOffers(compared,['q']),[]);
  assert.ok(!JSON.stringify(compared.state).includes(replacement(compared).perkName));
  assert.ok(require('../perk-save-guard').snapshotConflict(compared,initial.state));
  assert.equal(send(compared,'lucky-offer',undefined,request).duplicate,true);
  assert.equal(send(compared,'lucky-offer','C1',request).status,409);
  assert.equal(send(compared,'keep-offer-original',undefined,{expectedVersion:initial.version}).status,409);
  for(const command of ['claim','decline','broker-reroll','lucky-offer'])assert.equal(send(compared,command).status,409);
  assert.equal(send(compared,'keep-offer-reroll',replacement(compared).perkId).status,409);
  const kept=run(compared,'keep-offer-reroll');
  assert.deepEqual(luckyOffers(kept,['p']),[]);
  assert.equal(undo.execute(kept,'owner',{command:'undo',decisionId:compared.state.log[0].id,requestId:'early',expectedVersion:kept.version},'undo').status,409);
  const reopened=correct(kept);
  assert.deepEqual(reopened.state.perkSystem,compared.state.perkSystem);
  assert.deepEqual(replacement(reopened),replacement(compared));
  const restored=correct(reopened,compared.state.log[0].id);
  assert.deepEqual(restored.state.perkSystem,initial.state.perkSystem);
  assert.deepEqual(replacement(run(restored,'lucky-offer','C2')),replacement(compared));
});

test('keeping the original and skipping spends the shared use, not Perk Broker or Crystal Safety',()=>{
  const {initial,run}=fixture({tier:.99});
  const compared=run(initial);
  assert.throws(()=>lucky.spendWheel(compared.state,{id:'wheel',playerId:'p'}),/unavailable/);
  const kept=run(compared,'keep-offer-original');
  assert.deepEqual(roll(kept).choices,roll(initial).choices);
  assert.ok(!kept.state.perkSystem.aTierSafetyTriggered);
  const broker=run(kept,'broker-reroll');
  assert.equal(roll(broker).choices[0].tier,'C');
  assert.ok(roll(broker).brokerReplacement);
  assert.equal(lucky.availableForPlayer(run(broker,'decline').state,'p'),false);
});

test('forced Ascension and guaranteed choices retain the required tier, ordinary positions roll freely',()=>{
  const guaranteed=fixture({safety:true,tier:0});
  assert.equal(replacement(guaranteed.run(guaranteed.initial)).tier,'A');
  const other=fixture({safety:true,tier:.8});
  assert.equal(replacement(other.run(other.initial,'lucky-offer','C0')).tier,'B');
  const ascension=fixture({forced:true,perks:['Lucky Break','C choice 0'],tier:.99});
  assert.equal(roll(ascension.initial).forcedTier,'B');
  assert.equal(replacement(ascension.run(ascension.initial)).tier,'B');
  const empty=fixture({safety:true,defs:definitions.filter(d=>d.tier!=='A'||d.id==='A0')});
  assert.match(empty.send(empty.initial).error,/No new eligible/);
  assert.ok(lucky.availableForPlayer(empty.initial.state,'p'));
});

test('offer eligibility is pinned at generation and rechecked across sources, ownership and Gym boundaries',()=>{
  const {initial,send}=fixture();
  for(const change of [g=>g.state.gym++,g=>g.state.players[0].perks=[],g=>g.state=lucky.spendWheel(g.state,{id:'wheel',playerId:'p'})]){
    const copy=reload(initial);change(copy);
    assert.equal(send(copy).status,409);
  }
  const suppressed=reload(initial);
  suppressed.state.lingeringStatuses=[{type:'cold-wave-suppression',status:'active',series:'Kanto',gym:1,
    targetPlayerId:'p',payload:{suppressedSystem:'perks'}}];
  assert.equal(send(suppressed).status,409);
  const late=fixture({perks:[]});
  late.initial.state.players[0].perks.push('Lucky Break');
  assert.equal(late.send(late.initial).status,409);
});

test('a competing claim cannot duplicate a Perk, strand a comparison or reopen Lucky Break',()=>{
  for(const stale of ['original','reroll']){
    const {initial,run}=fixture();
    const compared=run(initial);
    const id=stale==='original'?roll(compared).choices[0].perkId:replacement(compared).perkId;
    compared.state.players[1].perks.push(definitions.find(d=>d.id===id).name);
    const resolved=run(compared,'keep-offer-reroll');
    assert.ok(!roll(resolved).choices.some(c=>c.perkId===id));
    assert.equal(roll(resolved).luckyBreak.stage,'spent');
    assert.equal(lucky.availableForPlayer(resolved.state,'p'),false);
    assert.ok(roll(run(resolved,'decline')).skipped);
  }
});

test('Broker first leaves the other two positions intact, with no owned, banned or stale Lucky Break draw',()=>{
  const {initial,run}=fixture({brokerFirst:true,defs:definitions.map(d=>({...d,offerBanned:d.id==='B0'}))});
  initial.state.players[1].perks.push('B choice 1');
  const broker=run(initial,'broker-reroll','C1');
  const compared=run(broker,'lucky-offer',roll(broker).choices[1].perkId);
  assert.equal(replacement(compared).perkId,'B2');
  assert.deepEqual(roll(compared).brokerReplacement,roll(broker).brokerReplacement);
  assert.deepEqual(roll(run(compared,'keep-offer-reroll')).choices,[roll(initial).choices[0],replacement(compared),roll(initial).choices[2]]);
  initial.state.players[1].perks.push('C choice 0');
  const refreshed=run(initial);
  assert.equal(refreshed.state.log[0].type,'perk-refreshed');
  assert.ok(lucky.availableForPlayer(refreshed.state,'p'));
  assert.deepEqual(luckyOffers(refreshed,['p']),[]);
});

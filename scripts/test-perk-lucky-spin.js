'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const spins=require('../victory-road-roll-commands'),lucky=require('../victory-road-lucky-spin');
const {gateFixture,rewardFixture,festivalFixture}=require('./screech-fixture');
const roll=g=>g.victoryRoad.rolls[0],now='2026-12-28T04:10:00Z',reload=g=>JSON.parse(JSON.stringify(g));
const available=g=>require('../perk-lucky-break').availableForPlayer(g.state,'ninja');
function setup(kind){
  const g=kind==='festival'?festivalFixture(kind):kind==='gate'?gateFixture(kind):rewardFixture(kind,{},undefined,kind==='token');
  g.members=[{userId:'other',role:'owner'}];
  g.state.players[0].perks=['Lucky Break'];
  return reload(g);
}
const stage=g=>roll(g).stage==='gate-selected'?'gate':'slice';
const cmd=(g,command,extra={})=>({command,playerId:'ninja',rollId:roll(g).id,requestId:command+'-'+(g.victoryRoad.spinReceipts||[]).length,
  spinStage:stage(g),expectedVersion:g.version,...extra});
const view=(g,owner=true,host=false)=>lucky.view(g,roll(g),stage(g),owner,host);
function run(g,command,details={},actor='owner',rng=()=>.05){
  const c=cmd(g,command,details),out=spins.execute(g,actor,c,now,rng);
  assert.ok(out.ok,out.reason);
  const next=reload(out.game);
  assert.ok(spins.execute(next,actor,c,now,()=>{throw Error('redraw');}).duplicate);
  return next;
}
for(const shiny of [false,true])test('Cosmetic Shiny check stays final and leaves Lucky Break available · '+shiny,()=>{
  let g=setup('gate');
  const shinyStatus=shiny?'pending':'not-earned';
  Object.assign(roll(g),{shiny,shinyStatus,shinyPokemonId:''});
  const before=reload(g);
  assert.deepEqual(lucky.view(g,roll(g),'shiny',true,false),{});
  assert.equal(spins.execute(g,'owner',cmd(g,'use-spin-lucky',{spinStage:'shiny'}),now,
    ()=>assert.fail('The cosmetic check must never be rolled again.')).ok,false);
  assert.deepEqual(g,before);
  assert.ok(available(g));
  assert.ok(view(g).canUseSpinLucky);
  g=run(g,'use-spin-lucky');
  g=run(g,'choose-spin-lucky',{optionIndex:1});
  assert.equal(roll(g).shiny,shiny);
  assert.equal(roll(g).shinyStatus,shinyStatus);
  assert.equal(roll(g).shinyPokemonId,'');
});
for(const kind of ['gate','reward','token','festival'])for(const keep of [0,1]){
  test('Lucky Break · '+kind+' private comparison, correction, acceptance · keep '+keep,()=>{
    let g=setup(kind);
    const original=reload(roll(g)),use=kind==='festival'?{optionIndex:1}:{};
    const reject=(name,details={},actor='owner')=>assert.equal(spins.execute(g,actor,cmd(g,name,details),now).ok,false,name);
    assert.equal(view(g).canUseSpinLucky,true);
    assert.deepEqual(view(g,false,true),{});
    reject('use-spin-lucky',use,'other');reject('use-spin-lucky',use,'guitarist');
    for(const patch of [{optionIndex:0},{optionIndex:2},{tokenId:'free'},{expectedVersion:-1}])reject('use-spin-lucky',patch);
    g=run(g,'use-spin-lucky',use);
    assert.equal(available(g),false);
    const names=view(g).luckySpins;
    assert.equal(names.length,2);
    assert.deepEqual(view(g,false,true),{waitingSpinLucky:true,canUndoSpinLucky:true});
    assert.deepEqual(view(g,false,false),{waitingSpinLucky:true});
    assert.equal(require('../perk-road-scholar').publicRoll(roll(g)).luckySpin,undefined);
    const {luckySpin,...rest}=roll(g);assert.deepEqual(rest,original);
    reject('choose-spin-lucky',{optionIndex:1},'other');reject('undo-spin-lucky');
    for(const optionIndex of [2,'1',-1,undefined])reject('choose-spin-lucky',{optionIndex});
    for(const command of ['accept-spin','reroll-spin','use-spin-lucky','draw-reward','pay-road-toll'])reject(command,use);
    reject('accept-spin',use,'other');
    assert.throws(()=>require('../post-roll-window').open(g,{kind:'victory-road',rollId:original.id,stage:stage(g)}),/Lucky Break/);
    g=run(g,'choose-spin-lucky',{optionIndex:1});
    const winning=reload(roll(g));
    assert.equal(winning[stage(g)+'Revision'],Number(original[stage(g)+'Revision']||1)+1);
    assert.equal(winning.shiny,original.shiny);
    reject('choose-spin-lucky',{optionIndex:0});reject('use-spin-lucky',use);
    g=run(g,'undo-spin-lucky',{},'other');
    assert.deepEqual(view(g).luckySpins,names);assert.equal(available(g),false);
    g=run(g,'undo-spin-lucky',{},'other');
    assert.deepEqual(roll(g),original);assert.ok(available(g));
    g=run(g,'use-spin-lucky',use,'owner',()=>{throw Error('reroll after undo');});
    assert.deepEqual(view(g).luckySpins,names);
    g=run(g,'choose-spin-lucky',{optionIndex:keep});
    const selected=keep?winning:original;
    assert.equal(roll(g).sliceId,selected.sliceId);assert.equal(roll(g).gateId,selected.gateId);
    assert.deepEqual(roll(g).tokenWheel,selected.tokenWheel);
    if(kind==='festival'){
      assert.equal(roll(g).personalGateIds[0],original.personalGateIds[0]);
      assert.equal(roll(g).personalGateIds[1],selected.personalGateIds[1]);
      assert.deepEqual(roll(g).roadToll,original.roadToll);
    }
    g=run(g,'accept-spin',use);
    assert.ok(roll(g)[stage(g)+'AcceptedAt']);
    assert.equal(available(g),false);reject('undo-spin-lucky',{},'other');reject('use-spin-lucky',use);
    if(kind==='token'){
      const slots=wheel=>wheel.slots.filter(s=>s.id!==selected.tokenWheel.landing.id);
      assert.deepEqual(slots(roll(g).tokenWheel),slots(original.tokenWheel));
      assert.equal(roll(g).tokenWheel.status,'accepted');
    }
  });
}
test('Lucky Break · direct Gate choices, used allowances and selected Road Scholar offers stay closed',()=>{
  for(const kind of ['choice','used','scholar']){
    const g=setup(kind==='scholar'?'reward':'gate');
    if(kind==='choice')roll(g).choiceEventId='choice';
    if(kind==='used')g.state.luckyBreakWheelUses=[{playerId:'ninja',series:g.state.series,gym:Number(g.state.gym),rollId:'another'}];
    if(kind==='scholar')roll(g).roadScholar={selected:1};
    assert.deepEqual(view(g),{});
    assert.equal(spins.execute(g,'owner',cmd(g,'use-spin-lucky'),now).ok,false);
  }
});

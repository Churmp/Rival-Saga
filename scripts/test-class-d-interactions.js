'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {fixture,role,command,now,gymId}=require('./ability-hex-fixture');
const hex=require('../ability-hex-command'),priority=require('../referee-priority');
const {passAll}=require('./referee-response-fixture');
const reload=g=>JSON.parse(JSON.stringify(g));
const ok=r=>{assert.ok(r.ok,r.error||r.reason);return reload(r.game);};
const root=g=>g.state.interactionEvents.findLast(hex.isRoot);
const marks=g=>g.state.lingeringStatuses.filter(t=>t.type==='class-cursed-mark').map(t=>t.targetPokemonId);
const released=g=>g.state.pokemonRecords.filter(p=>p.status==='Released').map(p=>p.id);
const latest=g=>g.undoFoundation.decisions.findLast(d=>d.status==='available');
const undo=(g,d=latest(g),user='host')=>require('../undo-commands').execute(g,user,{command:'undo',
  decisionId:d.id,expectedVersion:g.version,requestId:'undo-'+g.version},now);
const cast=(g,patch={})=>require('../player-team-commands').execute(g,'third-user',command(g,patch),now);
const input=(g,extra={})=>({activityId:root(g).id,promptId:priority.currentInteractionPromptStep(root(g)).id,
  playerId:'ninja',requestId:'response-'+g.version,expectedVersion:g.version,...extra});
const respond=(g,c)=>require('../referee-response-command').apply(g,c,now);
const settle=g=>require('../referee-response-resolution').apply(g,input(g),now);
const player=g=>g.state.players.find(p=>p.id==='ninja');
function setup(name){
  const g=fixture();
  role(g.state,'ninja',name);
  player(g).balance=10000;
  if(name==='Ruin Maniac')player(g).inventory=require('./shard-fusion-fixture')('negate').state.players[1].inventory;
  return g;
}
for(const [name,paymentSource,price] of [['Mystic','emergency-escape-immunity',4500],['Mystic','emergency-escape-teleport',1750],['Ruin Maniac','fusion-negate',0]]){
  test(paymentSource+' against Ability Hex commits the exact defense, preserves Releases and supports ordered undo',()=>{
    const g=setup(name),active=ok(cast(g)),c=input(active,{paymentSource});
    const key=name==='Mystic'?'emergencyEscapeOptions':'fusionNegate';
    const view=id=>require('../private-gameplay-delivery').project(active,id)[key];
    assert.ok(view('ninja-user').some(o=>o.affordable));
    assert.deepEqual(view('third-user'),[]);
    assert.equal(respond(active,{...c,playerId:'third'}).ok,false);
    const paid=ok(respond(active,c));
    assert.ok(respond(paid,c).duplicate);
    assert.equal(player(paid).balance,player(g).balance-price);
    assert.deepEqual(player(paid).inventory,name==='Mystic'?player(g).inventory:[]);
    const ready=passAll(paid,root(paid).id),result=ok(settle(ready));
    assert.equal(root(result).resolution,price===1750?'delayed':'negated');
    assert.deepEqual(released(result),command(g).materialIds);
    assert.deepEqual(marks(result),price===1750?[]:['bench']);
    assert.deepEqual(result.state.players[2].inventory,g.state.players[2].inventory);
    assert.ok(!result.state.phaseState[gymId].battlePhase.revisionWindows?.length);
    assert.equal(undo(result,latest(result),'ninja-user').status,403);
    let back=ok(undo(result));
    assert.deepEqual(marks(back),[]);
    assert.equal(undo(back,latest(active)).ok,false);
    for(let i=0;i<10&&root(back);i++)back=ok(undo(back));
    assert.equal(root(back),undefined);
    assert.deepEqual(released(back),[]);
    assert.deepEqual(player(back).inventory,player(g).inventory);
    assert.equal(player(back).balance,player(g).balance);
  });
}
test('Ninja cannot redirect a species-wide Ability Hex as if it had a single Pokémon target',()=>{
  const active=ok(cast(setup('Ninja')));
  assert.deepEqual(require('../private-gameplay-delivery').project(active,'ninja-user').smokeBombOptions,[]);
  assert.equal(respond(active,input(active,{paymentSource:'smoke-bomb'})).ok,false);
});

const screech=require('../class-screech-route');
const fee=(s,id)=>require('../token-control-effects').resolvePayday(s,{actorPlayerId:id,targetPlayerId:id,sourceEffectId:'fee'});
for(const kind of ['routeFixture','gateFixture','rewardFixture','format','ability-draft','move-draft']){
  test(kind+' allows zero-cash Screech while in debt, with Payday still enforced',()=>{
    const simple=kind.endsWith('Fixture');
    const game=simple?require('./screech-fixture')[kind]('debt'):require('./screech-team-fixture').fixture(kind);
    const [owner,actor]=game.state.players;
    actor.balance=-500;
    const row=screech.view(game,actor.id)[0];
    assert.ok(row);
    const c={playerId:actor.id,command:'route-improved-screech',requestId:'free',expectedVersion:game.version,
      actionId:row.actionId,rollId:row.rollId,teamRoll:row.teamRoll,revision:row.revision,spinStage:row.spinStage};
    const use=g=>screech.execute(g,actor.siteUserId,c,now);
    const active=ok(use(game));
    assert.equal(active.state.players[1].balance,-500);
    assert.equal(require('../class-screech').allowance(active.state,actor.id).ordinary,1);
    fee(game.state,owner.id);
    assert.deepEqual(screech.view(game,actor.id),[]);
    assert.equal(use(game).ok,false);
    assert.equal(actor.balance,-500);
    actor.balance=1000;
    assert.equal(ok(use(game)).state.players[1].balance,0);
  });
}
for(const negate of [false,true])test('Shard Fusion '+(negate?'Negate':'Wicked Blow')+' honors debt, required Shards and Payday',()=>{
  const fusion=require('../class-shard-fusion');
  const g=require('./shard-fusion-fixture')(negate?'negate':'wicked'),p=g.state.players[1];
  const option=()=>negate?fusion.negateOptions(g,['b'])[0]:fusion.view(g,'b').targets[0];
  const c={playerId:'b',requestId:'shards',expectedVersion:g.version};
  const play=()=>negate?respond(g,{...c,paymentSource:'fusion-negate',activityId:'root',promptId:'event:root'}):
    fusion.execute(g,'ninja',{...c,command:'fusion-wicked',pokemonId:'abra'},now);
  p.balance=-500;
  assert.equal(option().affordable,true);
  const opened=ok(play());
  assert.equal(opened.state.players[1].balance,-500);
  assert.deepEqual(opened.state.players[1].inventory,[]);
  fee(g.state,'a');
  assert.equal(option().affordable,false);
  assert.equal(play().ok,false);
  assert.equal(p.inventory.length,4);
  p.balance=1000;
  assert.equal(ok(play()).state.players[1].balance,0);
});

for(const call of ['heads','tails'])test('Dirty Trick '+call+' versus Ability Hex retains costs, private priority and replay-safe undo',t=>{
  t.mock.method(require('node:crypto'),'randomInt',()=>0);
  const g=setup('Plasma Grunt'),active=ok(cast(g));
  const c=input(active,{classAbility:'dirty-trick',call});
  const visible=id=>require('../private-gameplay-delivery').project(active,id).dirtyTrickOptions;
  assert.equal(visible('ninja-user')[0].remaining,2);
  assert.deepEqual(visible('third-user'),[]);
  assert.equal(respond(active,{...c,playerId:'third'}).ok,false);
  const paid=ok(respond(active,c));
  assert.ok(respond(paid,c).duplicate);
  const ready=passAll(paid,root(paid).id),done=ok(settle(ready));
  assert.ok(require('../referee-response-resolution').apply(done,input(ready),now).duplicate);
  assert.deepEqual(released(done),command(g).materialIds);
  assert.equal(hex.offer(done,'third',true,true),undefined);
  assert.deepEqual(marks(done),[]);
  assert.equal(done.state.lingeringStatuses.some(r=>r.isCurse),false);
  if(call==='heads')assert.equal(root(done).resolution,'negated');
  else{
    assert.equal(root(done).status,'open');
    const after=ok(require('./ability-hex-fixture').settle(done,root(done).id));
    assert.ok(after.state.lingeringStatuses.some(r=>r.isCurse));
  }
  let back=ok(undo(done));
  assert.deepEqual(released(back),command(g).materialIds);
  for(let i=0;i<10&&root(back);i++)back=ok(undo(back));
  assert.deepEqual(released(back),[]);
  assert.ok(hex.offer(back,'third'));
});

const sage=require('../class-sage');
const money=g=>g.state.players.map(p=>p.balance);
function mark(g,id){
  g.state.lingeringStatuses.push({id:'mark-'+id,type:'class-cursed-mark',label:'Cursed Mark',status:'active',
    sourceEffectId:'old-'+id,sourcePlayerId:'third',sourceClassInstanceId:g.state.classStateByPlayerId.third.instanceId,
    targetPlayerId:'ninja',targetPokemonId:id,series:g.state.series,gym:g.state.gym,durationGyms:3,payload:{}});
}
function finishHex(g){
  const result=require('./ability-hex-fixture').settle(g,root(g).id);
  return ok(result);
}
test('All species Curses include eligible unfielded owners without using locked teams, exact selections stay exact',()=>{
  const g=setup('Sage'),s=g.state;
  Object.defineProperty(s,'battleTeams',{get(){throw Error('private team read');}});
  const draft={targetPokemonId:'a-1',targetPokemonIds:['a-1']};
  for(const id of require('../modifier-economy').curseTokenIds){
    const targets=sage.token(s,'third',id,{draft});
    assert.equal(targets.owners.includes('ninja'),!['knock-off-curse','foresight-curse'].includes(id),id);
  }
  const extra={targetPokemonId:'donor3',targetPokemonIds:['donor3','a-1'],dirtyTricks:true};
  assert.ok(sage.token(s,'third','toxic-curse',{draft:extra}).owners.includes('ninja'));
  const bench=s.pokemonRecords.find(p=>p.id==='bench');
  for(const status of ['Released','Removed','Reserve','Daycare','Temporary']){
    bench.status=status;
    assert.ok(!sage.token(s,'third','toxic-curse',{draft}).owners.includes('ninja'));
  }
});
function retainSanctuary(s){
  const roles=require('../class-actor-roles');
  roles.replace(s,'ninja','sage.sanctuary',false,'casting:sanctuary');
  roles.replace(s,'ninja','sage.indulgence',true,'casting:indulgence');
}
function sageSetup(copied){
  const g=setup(copied?'Actor':'Sage');
  if(copied)retainSanctuary(g.state);
  return g;
}
for(const copied of [false,true])test('Ability Hex charges each matching Sanctuary once and undoes both stages, retained '+copied,()=>{
  const g=sageSetup(copied);role(g.state,'aroma','Sage');
  const pay={sanctuaryIds:['ninja','aroma']};
  assert.deepEqual(cast(g).sanctuaryQuote.ids,pay.sanctuaryIds);
  assert.ok(!cast(g,{sanctuaryIds:['ninja']}).ok);
  g.state.players[2].balance=1999;
  assert.match(cast(g,pay).error,/Insufficient/);
  assert.deepEqual(released(g),[]);
  g.state.players[2].balance=2000;
  mark(g,'n-1');
  const active=ok(cast(g,pay));
  assert.ok(cast(active,pay).duplicate);
  assert.deepEqual(money(active),[10000,0,0]);
  const done=finishHex(active);
  assert.deepEqual(money(done),[11000,1000,0]);
  assert.ok(!done.state.moneyLedger.some(r=>r.cursedMarkPayment||r.sourceType==='sage-indulgence'));
  let back=ok(undo(done));
  assert.deepEqual(money(back),money(active));
  for(let i=0;i<8&&root(back);i++)back=ok(undo(back));
  assert.deepEqual(money(back),money(g));
  assert.deepEqual(released(back),[]);
});
for(const copied of [false,true])for(const protectedMark of [false,true])
test('Cursed Mark forces one Sanctuary payment across marks and users, protected '+protectedMark+', retained '+copied,()=>{
  const g=sageSetup(copied),s=g.state;
  s.players[2].balance=0;
  s.pokemonRecords.find(p=>p.id==='bench').status='Released';
  mark(g,'n-1');mark(g,'n-2');
  if(protectedMark)for(const id of ['n-1','n-2'])require('../token-control-effects').resolveSubstitutePlacement(s,
    {targetPokemonId:id},{series:s.series,gym:s.gym,makeId:()=>'shield-'+id});
  const active=ok(cast(g)),done=finishHex(active);
  assert.deepEqual(money(done),[11000,0,-1000]);
  const rows=done.state.moneyLedger.filter(r=>r.cursedMarkPayment);
  assert.equal(rows.length,1);assert.equal(rows[0].paymentType,'Forced Payment');
  assert.equal(done.state.lingeringStatuses.filter(t=>t.type==='curse-ability-hex'&&t.targetPlayerId==='ninja').length,protectedMark?0:2);
  const back=ok(undo(done));
  assert.deepEqual(money(back),money(g));
  assert.ok(!back.state.moneyLedger?.some(r=>r.cursedMarkPayment));
  const next=reload(done),state=next.state;
  const effect=(id,target='t-1')=>({id,phase:'battle',sourceType:'token-use',actorPlayerId:'aroma',
    payload:{tokenId:'silencing-curse',targetPokemonId:target}});
  sage.settle(next,effect('capped'),now,['ninja']);
  assert.deepEqual(money(next),money(done));
  sage.settle(next,effect('later'),now);
  assert.deepEqual(money(next),[11000,500,-1000]);
  state.players[1].balance=1000;
  const direct=effect('direct','n-1');
  assert.ok(sage.commit(state,'aroma',direct.id,sage.token(state,'aroma','silencing-curse',{draft:direct.payload}),['ninja'],now).rows);
  sage.settle(next,direct,now,['ninja']);
  assert.deepEqual(money(next),[12000,0,-1000]);
  state.gym++;state.phaseState['Kanto:G4']=state.phaseState[gymId];
  sage.settle(next,effect('new-gym'),now,['ninja']);
  assert.deepEqual(money(next),[13000,-1000,-1000]);
});


for(const copied of [false,true])test('Negation keeps direct Sanctuary and never establishes Cursed Mark targets, Actor '+copied,t=>{
  t.mock.method(require('node:crypto'),'randomInt',()=>0);
  for(const direct of [false,true]){
    const g=setup('Plasma Grunt');
    const s=g.state;
    require('./double-major-test-fixture')(s,'ninja',copied?'Actor':'Sage');
    if(copied)retainSanctuary(s);
    if(!direct)s.pokemonRecords.find(p=>p.id==='bench').status='Released';
    mark(g,'n-1');
    const opened=ok(cast(g,direct?{sanctuaryIds:['ninja']}:{}));
    const paid=ok(respond(opened,input(opened,{classAbility:'dirty-trick',call:'heads'})));
    const done=ok(settle(passAll(paid,root(paid).id)));
    assert.equal(root(done).resolution,'negated');
    assert.ok(!done.state.moneyLedger?.some(r=>r.cursedMarkPayment));
    assert.deepEqual(money(done),direct?[11000,0,9000]:[10000,0,10500]);
    assert.deepEqual(money(ok(undo(done))),money(opened));
  }
});
for(const copied of [false,true])test('Rescue Shelter waits for consent and interrupts unpaid Ability Hex, retained '+copied,()=>{
  const g=sageSetup(copied);
  role(g.state,'aroma','Breeder');
  assert.deepEqual(cast(g).sanctuaryQuote.ids,['ninja']);
  const active=ok(cast(g,{sanctuaryIds:['ninja']}));
  assert.deepEqual(money(active),money(g));
  const e=active.state.interactionEvents.find(e=>e.title==='Rescue Shelter');
  const done=ok(require('../roster-commands').execute(active,'aroma-user',{command:'shelter-response',
    activityId:e.id,playerId:'aroma',requestId:'claim',expectedVersion:active.version,choice:'claim'},now));
  assert.equal(root(done),undefined);
  assert.ok(!done.state.moneyLedger?.some(r=>r.sourceType?.startsWith('sage-')));
  assert.equal(done.state.players[2].balance,10000);
  assert.equal(hex.offer(done,'third',true,true),undefined);
});


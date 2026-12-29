'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {project}=require('../effect-delivery');
const now='2026-12-21T20:00:00Z';
const reload=g=>JSON.parse(JSON.stringify(g));
function rewardRow(game,user,playerId,key){
  const compact=project(reload(game),user);
  assert.deepEqual(compact,require('../private-gameplay-delivery').project(reload(game),user).effectStatus);
  return compact.byPlayer.find(p=>p.playerId===playerId)?.rows.find(r=>r.key===key);
}
for(const fly of [true,false])test('Original owner guidance follows Spotlight and ordered correction · '+(fly?'Fly':'Maroon'),()=>{
  const f=require('./protagonist-performance-fixture');
  const game=fly?f.routeCopy(true,true,true):f.maroonCopy(true,true);
  game.members.push({userId:'watch',role:'spectator'});
  const key=fly?'class:birdkeeper.fly':'class:sailor.maroon';
  const row=g=>rewardRow(g,'alice','a',key);
  const original=row(game);
  assert.equal(original.status,fly?'ready':'spent');
  const {eventId}=require('../class-actor-response').offers(game,'b')[0];
  const taken=reload(f.done(f.send(game,'actor-copy',{mode:'steal',eventId,
    followUp:fly?'birdkeeper.flock-bonus':'sailor.life-on-the-seas'},'b')));
  for(const user of ['host','bob','watch'])assert.equal(rewardRow(taken,user,'a',key),undefined);
  if(fly){
    const visit=Object.values(taken.flyVisits)[0];
    const pending=(g,user)=>native.project(reload(g),user).flyOptions.find(v=>v.pending)?.pending;
    assert.equal(row(taken).status,'waiting');
    assert.match(row(taken).reason,/Actor is choosing/);
    assert.ok(!row(taken).routeOpportunityId);
    for(const user of ['alice','host','watch'])assert.equal(pending(taken,user),undefined);
    assert.deepEqual(pending(taken,'bob').options,visit.options);
    const pick={opportunityId:visit.opportunityId,residentIds:[visit.options[0].id]};
    const api=require('../route-action-commands');
    assert.equal(f.send(taken,'fly-claim',pick,'a',api).ok,false);
    const completed=f.done(f.send(taken,'fly-claim',pick,'b',api));
    assert.doesNotMatch(row(completed).reason,/Actor is choosing/);
    assert.deepEqual(row(undo(completed)),row(taken));
  }else{
    assert.deepEqual(row(taken),original);
    assert.ok(!native.project(taken,'alice').maroon.length);
    assert.equal(project(taken,'watch').usage.find(r=>r.key===key&&r.playerId==='a').used,true);
  }
  const restored=undo(taken);
  assert.deepEqual(row(restored),original);
  const reset=undo(restored);
  assert.equal(row(reset).status,'ready');
  assert.ok(!row(reset).routeOpportunityId);
});
for(const secondary of [false,true])test('Smoke Signal private evidence and public use follow resolution and undo · secondary '+secondary,()=>{
  const f=require('./smoke-signal-fixture'),before=f.protect(f.fixture(secondary));
  before.members.push({userId:'watch',role:'spectator'});
  const key='class:firebreather.smoke-signal',snapshots=require('../private-draft-snapshots');
  assert.equal(rewardRow(before,'alice','a',key).status,'passive');
  const game=reload(f.resolve(before)),use=game.state.smokeSignalUses[0];
  assert.equal(rewardRow(game,'alice','a',key).status,'spent');
  for(const user of ['host','bob','watch']){
    assert.equal(rewardRow(game,user,'a',key),undefined);
    assert.deepEqual(project(game,user).usage.find(r=>r.key===key),
      {key,playerId:'a',kind:secondary?'secondary':'primary',used:true});
    const visible=snapshots.project({state:game.state,stateUpdate:{smokeSignalUses:[use]}},game,user);
    assert.deepEqual(visible.stateUpdate.smokeSignalUses,[{playerId:'a',series:'Kanto',gym:1}]);
    assert.deepEqual(snapshots.restore(game,visible.state,user).state.smokeSignalUses,[use]);
  }
  const reversed=undo(game);
  assert.equal(rewardRow(reversed,'alice','a',key).status,'passive');
  assert.equal(project(reversed,'watch').usage.find(r=>r.key===key).used,false);
});
test('An omitted or empty private effect collection cannot erase server history',()=>{
  const snapshots=require('../private-draft-snapshots'),game=require('./smoke-signal-fixture').fixture();
  const restore=state=>snapshots.restore(game,state,'host');
  assert.ok(!Object.hasOwn(restore({privateEffectRecords:[]}).state,'privateEffectRecords'));
  game.state.privateEffectRecords=[{id:'private'}];
  for(const input of [{},{privateEffectRecords:[]}])
    assert.deepEqual(restore(input).state.privateEffectRecords,game.state.privateEffectRecords);
  assert.equal(restore({privateEffectRecords:[{id:'forged'}]}).ok,false);
});
for(const [name,ability,expected] of [
  ['Parasol Lady','parasol-lady.weather-institute',/3 weather TMs received · \$1,000 credited/],
  ['Parasol Lady','parasol-lady.forecast-partner',/Castform joined/],
  ['Firebreather','firebreather.will-o-wisp'],['Engineer','engineer.thunder-wave'],['Birdkeeper','birdkeeper.heavy-duty-boots']
])test('Acquisition evidence follows the owner and original grant · '+ability,()=>{
  const fixture=require('./class-elemental-fixture'),game=fixture(name),s=game.state,p=s.players[0];
  s.classStateByPlayerId={a:{instanceId:'primary',className:name}};
  game.members.push({userId:'watch',role:'spectator'},{userId:'bob',role:'player'});
  s.players.push({id:'b',siteUserId:'bob',name:'Bob',inventory:[]});
  if(name==='Parasol Lady'){
    p.inventory.push({id:'rain',type:'TM',name:'Rain Dance'});
    require('./advance-payment-fixture')(s,'a');
  }
  const row=(g,user='alice')=>rewardRow(g,user,'a','class:'+ability);
  require('../class-acquisition-prototype').obtain(game,p,{id:'grant',classInstanceId:'primary'},name,now);
  assert.equal(row(game).status,'passive');
  assert.match(row(game).reason,expected||/Received when you obtained/);
  for(const user of ['host','bob','watch'])assert.equal(row(game,user),undefined);
  assert.match(row(fixture(name,1,true)).reason,/Copied Class/);
  const stale=reload(game);
  stale.state.classStateByPlayerId.a.acquisitionInitialized.sessionId='other';
  assert.ok(!row(stale).reason);
  const suppressed=reload(game);
  suppressed.state.lingeringStatuses.push({type:'cold-wave-suppression',status:'active',series:s.series,gym:s.gym,
    targetPlayerId:'a',payload:{suppressedSystem:'class',suppressedClassInstanceId:'primary'}});
  assert.equal(row(suppressed)?.status??'blocked','blocked');
  const partner=s.classStateByPlayerId.a.forecastPartnerReceipt?.pokemonId;
  const items=reload(p.inventory);
  require('../class-change').replace(s,'a','Sage',{sourceEventId:'replace',phase:'shop',now});
  assert.equal(row(game),undefined);
  assert.deepEqual(s.players[0].inventory,items);
  if(name==='Parasol Lady')assert.ok(s.pokemonRecords.some(mon=>mon.id===partner&&mon.trainerId==='a'));
});
for(const secondary of [false,true])test('Flock private follow-up, exact pass, stale claim and host correction · secondary '+secondary,()=>{
  const g=require('./class-elemental-fixture')('Birdkeeper',1,secondary),s=g.state;
  s.currentPhase=s.phase=s.phaseState['Kanto:G3'].currentPhase='action';
  s.players.push({id:'b',name:'Bob',siteUserId:'bob',inventory:[]});
  g.members.push({userId:'bob',role:'player'},{userId:'watch',role:'spectator'});
  const before=reload(g);
  for(const id of ['one','two'])s.pokemonRecords.push({id,name:'Pidgey',status:'Active',rosterType:'Active',trainerId:'a'});
  require('../acquisition-history').record(before,g,'trade',{id:'birds'});
  const key='class:birdkeeper.flock-bonus',row=game=>rewardRow(game,'alice','a',key);
  assert.equal(row(g).status,'ready');
  const send=(game,user,input)=>require('../roster-commands').execute(game,user,input,now);
  const pass={command:'acquisition-flock',playerId:'a',pokemonId:'one',sourceId:'birds',choice:'pass',requestId:'pass',expectedVersion:g.version};
  for(const user of ['host','bob','watch']){
    assert.equal(rewardRow(g,user,'a',key),undefined);
    assert.equal(send(g,user,pass).status,403);
  }
  const passed=send(g,'alice',pass);
  assert.ok(passed.ok,passed.error);
  const pending=reload(passed.game);
  assert.equal(send(pending,'alice',pass).duplicate,true);
  assert.equal(row(pending).status,'ready');
  const take={...pass,requestId:'take',choice:'take',expectedVersion:pending.version};
  assert.equal(send(pending,'alice',take).status,409);
  take.pokemonId='two';
  assert.equal(send(pending,'alice',{...take,expectedVersion:g.version}).status,409);
  const result=send(pending,'alice',take);
  assert.ok(result.ok,result.error);
  const saved=reload(result.game);
  assert.equal(row(saved).status,'spent');
  assert.equal(project(saved,'host').usage.find(r=>r.key===key).used,true);
  assert.equal(send(saved,'alice',take).duplicate,true);
  const undo={command:'undo',decisionId:saved.undoFoundation.decisions.at(-1).id,expectedVersion:saved.version,requestId:'reverse'};
  const changed=reload(saved);
  changed.state.phaseState['Kanto:G3'].currentPhase='battle';
  assert.equal(require('../undo-commands').execute(changed,'host',undo,now).ok,false);
  const corrected=require('../undo-commands').execute(saved,'host',undo,now);
  assert.ok(corrected.ok,corrected.error);
  assert.equal(row(corrected.game).status,'ready');
  assert.deepEqual(require('../acquisition-reward-choices').offers(corrected.game,'a',true).map(o=>o.pokemonId),['two']);
});
for(const secondary of [false,true])test('Dragon Trial counts exact private claims and restores the pending count · secondary '+secondary,()=>{
  const g=require('./blackbelt-training-fixture').fixture(),s=g.state;
  if(secondary)require('./double-major-test-fixture')(s,'a','Dragon Tamer');
  else s.players[0].trainerClass=s.classStateByPlayerId.a.className='Dragon Tamer';
  g.members.push({userId:'watch',role:'spectator'});
  s.currentPhase='shop';
  s.phaseState['Kanto:G3']={currentPhase:'shop',flowState:'shopping'};
  s.battleTeams['Kanto:G3'].a.lockedSlots.forEach((slot,i)=>slot.selectedBattleSpecies=s.pokemonRecords[i].name='Dratini');
  s.battleRecords[0].player1Pokemon.forEach(p=>p.kos=4);
  const previous=reload(s);
  s.phaseState['Kanto:G3'].flowState='endGym';
  require('../class-dragon-trial').settle(g,previous,{},now);
  const key='class:dragon-tamer.dragon-trial',row=game=>rewardRow(game,'owner','a',key);
  assert.match(row(g).reason,/2 Dragon Trial rewards remaining/);
  const options=game=>require('../class-starter-trial-reward').view(game,'a','dragon-trial');
  const [first,second]=options(g);
  const take={command:'dragon-trial',playerId:'a',pokemonId:first.pokemonId,move:first.moves[0].name,requestId:'trial',expectedVersion:g.version};
  const send=(game,user,input)=>require('../player-team-commands').execute(game,user,input,now);
  const busy=reload(g);
  busy.state.interactionEvents.push({id:'pending',status:'open'});
  assert.equal(row(busy).status,'waiting');
  assert.equal(send(busy,'owner',take).status,409);
  for(const user of ['host','watch']){
    assert.equal(rewardRow(g,user,'a',key),undefined);
    assert.equal(send(g,user,take).status,403);
  }
  const claimed=send(g,'owner',take);
  assert.ok(claimed.ok,claimed.error);
  const saved=reload(claimed.game);
  assert.equal(send(saved,'owner',take).duplicate,true);
  assert.equal(send(saved,'owner',{...take,pokemonId:second.pokemonId,requestId:'stale'}).status,409);
  assert.match(row(saved).reason,/1 Dragon Trial reward remaining/);
  assert.deepEqual(options(saved).map(o=>o.pokemonId),[second.pokemonId]);
  const done=send(saved,'owner',{...take,pokemonId:second.pokemonId,requestId:'second',expectedVersion:saved.version});
  assert.ok(done.ok,done.error);
  assert.deepEqual(options(done.game),[]);
  if(secondary)assert.equal(row(done.game),undefined);
  else assert.equal(row(done.game).status,'waiting');
  assert.equal(send(done.game,'owner',{...take,requestId:'again',expectedVersion:done.game.version}).status,409);
  const corrected=require('../undo-commands').execute(saved,'host',{command:'undo',decisionId:saved.undoFoundation.decisions.at(-1).id,
    expectedVersion:saved.version,requestId:'undo'},now);
  assert.ok(corrected.ok,corrected.error);
  assert.deepEqual(row(corrected.game),row(g));
});
for(const secondary of [false,true])test('Mechanic private shopping and Steel Spark review follows exact pending operation · secondary '+secondary,()=>{
  const game=require('./victory-road-migration-fixture')(),s=game.state;
  const shop=require('./mechanic-shop-fixture')(secondary).state;
  Object.assign(s.players[0],shop.players[0],{siteUserId:'actor'});
  Object.assign(s,{classStateByPlayerId:shop.classStateByPlayerId,modifierInstances:shop.modifierInstances,
    doubleMajor:shop.doubleMajor,phase:'shop',currentPhase:'shop',phaseState:shop.phaseState,lingeringStatuses:[]});
  game.members.push({userId:'watch',role:'spectator'});
  delete game.victoryRoad;
  const read=g=>{
    const compact=project(reload(g),'actor');
    assert.deepEqual(compact,require('../private-gameplay-delivery').project(reload(g),'actor').effectStatus);
    return Object.fromEntries(compact.byPlayer[0].rows.map(r=>[r.key.split('.')[1],r]));
  };
  const initial=read(game);
  assert.equal(initial['full-shop-access'].status,'passive');
  assert.equal(initial['salvage-market'].status,'waiting');
  assert.equal(initial['steel-spark'].status,'waiting');
  s.players[0].inventory.push({id:'orb',catalogId:'iron-ball-curse',type:'TOKEN',name:'Iron Ball Curse'});
  const before=reload(game);
  s.pokemonRecords.push({id:'steel',trainerId:'a',name:'Magnemite',status:'Active',rosterType:'Active'});
  require('../acquisition-history').record(before,game,'trade',{id:'acquire'});
  const available=read(game);
  assert.equal(available['salvage-market'].status,'ready');
  assert.match(available['steel-spark'].reason,/Choose a Route/);
  const input={playerId:'a',command:'steel-spark',routeNumber:2,requestId:'spark',expectedVersion:game.version};
  const result=require('../route-action-commands').execute(game,'actor',input,now);
  assert.ok(result.ok,result.error);
  const pending=read(result.game)['steel-spark'];
  assert.equal(pending.status,'ready');
  assert.match(pending.reason,/Resume.*Route 2/);
  for(const user of ['rival','host','watch']){
    const external=project(result.game,user);
    assert.ok(!external.byPlayer.some(p=>p.playerId==='a'));
    assert.doesNotMatch(JSON.stringify(external),/Route 2|Iron Ball Curse/);
  }
});
function fixture(){
  const g=require('./class-elemental-fixture')('Sailor'),s=g.state;
  s.currentPhase=s.phase='action';
  s.phaseState['Kanto:G3']={currentPhase:'action',flowState:'action'};
  s.players.push({id:'b',siteUserId:'bob',name:'Bob',balance:1000,inventory:[]});
  g.members.push({userId:'bob',role:'player'});
  require('../provisional-declaration-runtime').actionGymState(s,{create:true}).turnOrderPlayerIds=['a','b'];
  s.players[0].inventory=['Silk Scarf','Flame Plate','Splash Plate'].map((name,i)=>({id:'i'+i,type:'ITEM',name}));
  return g;
}
function check(g,name,status,uses){
  const before=structuredClone(g),key='class:sailor.'+name;
  const owner=project(g,'alice'),row=owner.byPlayer[0].rows.find(r=>r.key===key);
  assert.equal(row.status,status,row.reason);
  assert.deepEqual(Object.keys(row).sort(),['key','reason','status']);
  for(const user of ['host','bob']){
    const other=project(g,user);
    assert.ok(!other.byPlayer.some(p=>p.playerId==='a'));
    assert.deepEqual(other.usage.find(r=>r.key===key),{playerId:'a',kind:'primary',key,uses,used:uses>0});
  }
  assert.deepEqual(g,before);
}
function command(g,api,body,user='alice'){
  const c={playerId:'a',expectedVersion:g.version,requestId:'guide'+g.version,...body};
  const run=(state,id)=>api.execute(state,id,c,now);
  assert.equal(run(g,user==='host'?'bob':'host').ok,false);
  const result=run(g,user);
  assert.ok(result.ok,result.error);
  const saved=reload(result.game);
  assert.equal(run(saved,user).duplicate,true);
  return saved;
}
function undo(g){
  return command(g,require('../undo-commands'),{playerId:undefined,command:'undo',
    decisionId:g.undoFoundation.decisions.findLast(d=>d.status==='available').id},'host');
}
test('Helping Hand shares accepted count only and undo reopens the original offer',()=>{
  const tx=require('../transaction-commands'),g=fixture(),name='helping-hand';
  check(g,name,'ready',0);
  const sent=command(g,tx,{command:name,toPlayerId:'b',gymId:'Kanto:G3',instanceId:'primary'});
  check(sent,name,'waiting',0);
  const accepted=command(sent,tx,{command:'accept',playerId:'b',transactionId:sent.state.transactions[0].id},'bob');
  check(accepted,name,'waiting',1);
  const restored=undo(accepted);
  check(restored,name,'waiting',0);
  check(undo(restored),name,'ready',0);
});
test('Treasure Island counts the discovery once across claim, replay and ordered undo',()=>{
  const api=require('../player-team-commands'),g=fixture(),name='treasure-island';
  const source={instanceId:'primary',gymId:'Kanto:G3'};
  check(g,name,'ready',0);
  const open=command(g,api,{...source,command:'island-discover',plateIds:['i0','i1','i2']});
  check(open,name,'ready',1);
  const {islandId,options}=require('../class-sailor-island').view(open,'a');
  const claimed=command(open,api,{...source,command:'island-claim',islandId,speciesId:options[0].id});
  check(claimed,name,'waiting',1);
  const restored=undo(claimed);
  check(restored,name,'ready',1);
  check(undo(restored),name,'ready',0);
});
test('Sailor guidance respects phase, distinct types and exact ability suppression',()=>{
  const g=fixture(),s=g.state;
  s.players[0].inventory[2].name='Flame Plate';
  check(g,'treasure-island','waiting',0);
  s.classStateByPlayerId.a.frozenAbilities=[{abilityId:'sailor.helping-hand',instanceId:'primary'}];
  check(g,'helping-hand','blocked',0);
  s.phase=s.currentPhase=s.phaseState['Kanto:G3'].currentPhase='shop';
  check(g,'treasure-island','waiting',0);
});

const registry=require('../class-copy-registry');
const native=require('../private-gameplay-delivery');
test('Fully Paralyzed uses the private Payday quote without blocking Paralysis Bounty',()=>{
  const g=require('./paralysis-bounty-fixture')();
  require('../token-control-effects').resolvePayday(g.state,{targetPlayerId:'b',actorPlayerId:'b',sourceEffectId:'fee'});
  const owner=native.project(g,'owner');
  const fee=owner.fullyParalyzedOpponents[0].fee;
  assert.equal(fee,1000);
  const before=project(g,'host');
  for(const balance of [fee-1,fee]){
    g.state.players[0].balance=balance;
    const compact=project(reload(g),'owner');
    assert.deepEqual(compact,native.project(g,'owner').effectStatus);
    const rows=compact.byPlayer.find(row=>row.playerId==='a').rows;
    const choice=rows.find(row=>row.key==='class:engineer.fully-paralyzed');
    assert.equal(choice.status,balance<fee?'waiting':'ready');
    if(balance<fee)assert.match(choice.reason,/Payday.*1,000/);
    assert.equal(rows.find(row=>row.key==='class:engineer.paralysis-bounty').status,'ready');
    assert.deepEqual(project(g,'host'),before);
  }
});
for(const stance of ['Skier','Snowboarder'])test(stance+' · only the current follow-up reaches the owner after reload',()=>{
  const game=require('./type-package-training-fixture')(true),s=game.state;
  game.members.push({userId:'watch',role:'spectator'});
  s.players[0].trainerClass=s.classStateByPlayerId.a.className='Snowboarder Skier';
  Object.assign(s.classStateByPlayerId.a,{stance,frostCounters:{counts:{b:stance==='Skier'?3:2}}});
  const timing=require('../provisional-declaration-runtime'),gym=timing.actionGymState(s,{create:true});
  for(const playerId of ['b','a']){
    const visit={id:'visit-'+playerId,playerId,locationId:'graveyard'};
    gym.playerVisits[playerId]=[visit];
    timing.recordActionGrant(s,playerId,visit,visit.locationId);
  }
  function checkStance(g,expected){
    const detail=key=>rewardRow(g,'alice','a','class:snowboarder-skier.'+key).reason;
    assert.equal(detail('frost-counters'),expected+' stance · Breeder 3/3');
    assert.match(detail('cold-front'),expected==='Skier'?/Inactive in Skier/:/Active for new/);
    assert.match(detail('powder-trail'),expected==='Skier'?/Active at the end/:/Inactive in Snowboarder/);
    for(const user of ['bob','host','watch'])assert.deepEqual(native.project(g,user).frostProgress,[]);
  }
  checkStance(game,stance);
  s.players[1].balance=2000;
  const api=require('../player-team-commands');
  const declared=command(game,api,{command:'stance',ability:'stance-swap'});
  checkStance(declared,stance);
  const activityId=declared.state.liveTable.currentPendingEventId;
  const passed=require('./referee-response-fixture').passAll(declared,activityId);
  const result=require('../referee-resolution-command').apply(passed,{activityId,playerId:'a',promptId:'event:'+activityId,
    expectedVersion:passed.version,requestId:'guide-swap'},now);
  assert.ok(result.ok,result.error);
  function checkFollowup(g,ability){
    const owner=native.project(reload(g),'alice');
    assert.equal(owner.stanceOptions[0].ability,ability);
    assert.equal(owner.stanceOptions[0].choiceId,g.state.liveTable.currentPendingEventId);
    const compact=project(g,'alice');
    assert.deepEqual(owner.effectStatus,compact);
    const keys=compact.byPlayer[0].rows.filter(row=>row.key.startsWith('class:snowboarder-skier.')&&row.status==='ready');
    assert.deepEqual(keys.map(r=>r.key),['class:snowboarder-skier.'+ability]);
    for(const user of ['bob','watch','host']){
      const other=native.project(g,user);
      assert.ok(!other.stanceOptions?.length);
      assert.ok(!other.effectStatus.byPlayer.some(row=>row.playerId==='a'));
      assert.deepEqual(other.effectStatus.usage,compact.usage);
    }
  }
  const swapped=reload(result.game);
  checkStance(swapped,stance==='Skier'?'Snowboarder':'Skier');
  checkStance(undo(swapped),stance);
  checkFollowup(swapped,stance==='Skier'?'cold-tax':'downhill-target');
  const skipped=command(swapped,api,{command:'stance',ability:'skip',choiceId:swapped.state.liveTable.currentPendingEventId});
  checkFollowup(skipped,'permafrost');
});
const cards=require('../ui/track-b-abilities');
const bindings=require('../class-track-b-matrix');
const names=["Firebreather","Engineer","Birdkeeper","Mechanic","Snowboarder Skier","Dragon Tamer","Fairy Tale Girl","Hiker","Parasol Lady","Sailor"];
test('Track B native registry reconciles with shared bindings and training cards',()=>{
  const matrix=require('../effect-matrix-bindings');
  const entries=Object.values(registry).filter(entry=>names.includes(entry.className));
  assert.equal(entries.length,64);
  for(const entry of entries)assert.ok(matrix['class:'+entry.id],entry.id);
  const packages=entries.filter(entry=>entry.id.includes('.type-package-'));
  assert.equal(packages.length,8);
  for(const entry of packages){
    const key='class:'+entry.id;
    assert.equal(matrix[key].links.resolution,'type-package-training.js#execute');
    assert.equal(matrix[key].links.undo,'type-package-training.js#reverse');
    assert.equal(cards.filter(c=>c.key===key&&c.page==='training').length,1);
  }
});
const trainingSpecies={Fire:'Charmander',Fighting:'Machop',Electric:'Pichu',Steel:'Klink',Flying:'Rookidee',
  Normal:'Rattata',Ice:'Snorunt',Ghost:'Shuppet',Dragon:'Dratini',Fairy:'Cleffa',Psychic:'Abra',Ground:'Diglett',Rock:'Roggenrola'};
for(const name of names.filter(n=>require('../class-type-package').hasPackage(n))){
  test('Package guidance checks distinct identities, payment and private offers · '+name,()=>{
    const g=require('./type-package-training-fixture')(true),s=g.state,p=s.players[0];
    p.trainerClass=s.classStateByPlayerId.a.className=name;
    s.players[1].trainerClass=s.classStateByPlayerId.b.className='Sage';
    g.members.push({userId:'viewer',role:'spectator'});
    const [primary,secondary]=require('../class-type-package').packageTypes[name];
    const key='class:'+Object.values(registry).find(r=>r.className===name&&r.id.includes('.type-package-')).id;
    const card=cards.find(c=>c.key===key);
    for(const word of [primary,secondary,'$5,000','$7,500'])assert.ok(card.rule.includes(word));
    s.pokemonRecords.length=3;
    const assign=(i,species)=>Object.assign(s.pokemonRecords[i],{name:species,currentSpecies:species,acquiredSpecies:species});
    assign(0,trainingSpecies[primary]);assign(1,trainingSpecies[secondary]);assign(2,'Squirtle');
    require('../team-rule-context').syncOwnershipLists(s,'a');
    require('../provisional-declaration-runtime').actionGymState(s,{create:true}).turnOrderPlayerIds=['a','b'];
    const row=()=>rewardRow(g,'alice','a',key);
    p.balance=5000;
    assert.match(row().reason,/7,500/);
    p.balance=7500;
    assert.equal(row().status,'ready');
    for(const user of ['host','bob','viewer']){
      assert.equal(rewardRow(g,user,'a',key),undefined);
      assert.ok(!native.project(g,user).typePackageTraining?.some(o=>o.playerId==='a'));
    }
    assign(2,trainingSpecies[primary]);
    p.balance=4999;
    assert.match(row().reason,/5,000/);
    p.balance=5000;
    assert.equal(row().status,'ready');
    s.pokemonRecords[2].reserved=true;
    assert.match(row().reason,/different recipient/);
    s.pokemonRecords[2].reserved=false;
    s.modifierInstances=[{modifierId:'classless-gym',gymKey:'Kanto:G3',status:'active'}];
    assert.notEqual(row()?.status,'ready');
  });
}
for(const name of names)test(name+' · full and compact owner guidance, reload, host and spectator boundaries',()=>{
  const game=require('./class-elemental-fixture')(name,3);
  game.members.push({userId:'watch',role:'spectator'});
  const keys=Object.values(registry).filter(r=>r.className===name).map(r=>'class:'+r.id).sort();
  const before=structuredClone(game);
  const compact=project(game,'alice');
  const full=native.project(reload(game),'alice').effectStatus;
  assert.deepEqual(full,compact);
  const rows=compact.byPlayer[0].rows.filter(r=>r.key.startsWith('class:'));
  assert.deepEqual(rows.map(r=>r.key).sort(),keys);
  for(const row of rows){
    assert.doesNotMatch(row.reason||'',/Unable to verify/);
    if(!bindings[row.key])continue;
    assert.equal(cards.filter(c=>c.key===row.key).length,1);
    assert.ok(Object.keys(row).every(k=>['key','status','reason'].includes(k)));
  }
  for(const user of ['host','watch']){
    const other=native.project(game,user).effectStatus;
    assert.deepEqual(other.byPlayer,[]);
    assert.deepEqual(other.usage,full.usage);
    for(const row of other.usage)assert.ok(Object.keys(row).every(k=>
      ['key','kind','playerId','used','uses','remainingCharges','maximumCharges'].includes(k)));
  }
  assert.deepEqual(game,before);
});
test('Forecast Pairing counts native paid selections, keeps affordability private and respects Permafrost',()=>{
  const game=require('./class-elemental-fixture')('Parasol Lady',3),s=game.state;
  const key='class:parasol-lady.forecast-pairing';
  const row=()=>project(game,'alice').byPlayer[0].rows.find(r=>r.key===key);
  const left=()=>project(game,'host').usage.find(r=>r.key===key).remainingCharges;
  assert.equal(row().status,'ready');
  assert.equal(left(),2);
  s.players[0].balance=2999;
  assert.equal(row().status,'waiting');
  assert.equal(left(),2);
  s.players[0].balance=3000;
  s.forecastPairings=[{id:'p',instanceId:'primary',playerId:'a',pokemonId:'mon0',gymId:'Kanto:G3'}];
  assert.equal(left(),1);
  assert.equal(row().status,'ready');
  s.classStateByPlayerId.a.frozenAbilities=[{abilityId:key.slice(6),instanceId:'primary'}];
  assert.equal(row().status,'blocked');
  assert.equal(left(),1);
});
test('native usage excludes copied, undone, previous Gym and passed declarations',()=>{
  const g=require('./class-elemental-fixture')('Dragon Tamer',1);
  const read=()=>project(reload(g),'host').usage.find(r=>r.key==='class:dragon-tamer.ancient-roar').used;
  const d={type:'undoAncientRoar',playerId:'a',series:'Kanto',gym:3,status:'available'};
  g.undoFoundation={decisions:[d]};
  assert.equal(read(),false);
  d.incomingId='other';
  assert.equal(read(),true);
  for(const patch of [{status:'undone'},{quickChange:{}},{gym:2},{playerId:'b'}]){
    g.undoFoundation.decisions=[{...d,...patch}];
    assert.equal(read(),false);
  }
});
test('Ancient Roar distinguishes an incoming choice from preparing your own redirected set',()=>{
  const g=require('./class-elemental-fixture')('Dragon Tamer'),key='class:dragon-tamer.ancient-roar';
  const prepare={playerId:'a',owner:'a',prepareId:'private'};
  const choose={playerId:'a',owner:'b',options:[{id:'other'}]};
  const read=ancientRoar=>project(g,'alice',undefined,{ancientRoar}).byPlayer[0].rows.find(r=>r.key===key);
  assert.equal(read([prepare]).status,'waiting');
  assert.equal(read([prepare,choose]).status,'ready');
  assert.equal(read([{...choose,playerId:'b'}]).status,'waiting');
  assert.equal(read([{...choose,options:[]}]).status,'waiting');
});
test('Dragon’s Presence offers only affordable activation and keeps the Payday reason private',()=>{
  const g=require('./class-elemental-fixture')('Dragon Tamer'),s=g.state;
  const read=()=>project(reload(g),'alice').byPlayer[0].rows.find(r=>r.key==='class:dragon-tamer.dragons-presence');
  const rival=id=>{
    s.players.push({id,siteUserId:id,name:id,inventory:[],balance:0});
    s.pokemonRecords.push({id:'mon-'+id,name:'Gible',trainerId:id,status:'Active',rosterType:'Active',
      effectBuffs:[{id:'ev-'+id,type:'evCapBonus',amount:50,label:'EV Cap +50'}]});
  };
  rival('b');
  s.players[0].balance=999;
  require('../token-control-effects').resolvePayday(s,{actorPlayerId:'b',targetPlayerId:'b',sourceEffectId:'fee'},{series:s.series,gym:s.gym});
  assert.equal(read().status,'waiting');
  assert.match(read().reason,/Payday/);
  assert.doesNotMatch(JSON.stringify(project(g,'host')),/Payday|mon-b/);
  s.players[0].balance=1000;
  assert.equal(read().status,'ready');
  s.players[0].balance=0;
  rival('c');
  assert.equal(read().status,'ready');
});
test('Smuggled Technique follows exact Plate access without revealing or committing an Item',()=>{
  const game=require('./class-elemental-fixture')('Sailor',2),s=game.state;
  const read=()=>{
    const before=structuredClone(game);
    const compact=project(game,'alice');
    assert.deepEqual(native.project(reload(game),'alice').effectStatus,compact);
    assert.doesNotMatch(JSON.stringify(project(game,'host')),/scarf-id|Silk Scarf/);
    assert.deepEqual(game,before);
    return compact.byPlayer[0].rows.find(r=>r.key==='class:sailor.smuggled-technique').status;
  };
  const item={type:'ITEM',name:'Silk Scarf',id:'scarf-id'};
  s.players[0].inventory=[item];
  assert.equal(read(),'ready');
  item.rental=true;
  assert.equal(read(),'waiting');
  delete item.rental;
  s.players[0].inventory.push({...item});
  assert.equal(read(),'waiting');
  s.players[0].inventory.pop();
  game.serverLockedTeams={'Kanto:G3':['a']};
  assert.equal(read(),'waiting');
  delete game.serverLockedTeams;
  s.pokemonRecords=[];
  assert.equal(read(),'waiting');
});
test('Maroon requires five releases with independently assignable natural types',()=>{
  const {fixture,role,add}=require('./ability-hex-fixture');
  const game=fixture();
  role(game.state,'third','Sailor');
  const read=()=>project(game,'third-user').byPlayer.find(p=>p.playerId==='third').rows.find(r=>r.key==='class:sailor.maroon').status;
  add(game.state,'extra','third','Gengar');
  assert.equal(read(),'waiting');
  add(game.state,'stone','third','Pikachu');
  assert.equal(read(),'ready');
});
test('Dragon Calling reminders respect Route turn order, unfinished encounters and affordability',()=>{
  const g=fixture(),s=g.state;
  s.players[0].trainerClass=s.classStateByPlayerId.a.className='Dragon Tamer';
  const gym=require('../provisional-declaration-runtime').actionGymState(s);
  const route={pendingEncounterOpportunities:[],encounterResults:[]};
  s.v2={routeEncounterBySeriesId:{Kanto:{routes:[route]}}};
  const status=()=>project(g,'alice').byPlayer[0].rows.find(r=>r.key==='class:dragon-tamer.dragon-calling').status;
  assert.equal(status(),'ready');
  gym.turnOrderPlayerIds=['b','a'];
  assert.equal(status(),'waiting');
  gym.turnOrderPlayerIds=['a','b'];
  route.encounterResults.push({playerId:'a',status:'unresolved'});
  assert.equal(status(),'waiting');
  route.encounterResults=[];
  s.players[0].balance=1999;
  assert.equal(status(),'waiting');
});
for(const kind of ['normal-route-action','extra-encounter-token','collector-wheel'])
test('Heading review follows the exact private '+kind+' through reload and stale changes',()=>{
  const game=fixture(),s=game.state;
  game.members.push({userId:'watch',role:'spectator'});
  const op={opportunityId:'private-op',playerId:'a',kind,status:'pending',createdRevision:2};
  const source={playerId:'a',gym:3,opportunityId:op.opportunityId,type:kind};
  const actions=[],operations=[];
  if(kind==='normal-route-action')actions.push(Object.assign(source,{actionId:'private-source'}));
  else operations.push(Object.assign(source,{operationId:'private-source'}));
  s.v2={actionPhaseBySeriesId:{Kanto:{actions}},routeEffectOperationsBySeriesId:{Kanto:operations},
    routeEncounterBySeriesId:{Kanto:{routes:[{routeNumber:2,pendingEncounterOpportunities:[op]}]}}};
  const row=offers=>project(reload(game),'alice',undefined,offers).byPlayer[0].rows.find(r=>r.key==='class:sailor.life-on-the-seas');
  const full={sailorHeadings:require('../class-sailor-voyage').options(s,'a')};
  assert.equal(row().routeActionId,'private-source');
  assert.equal(row().routeOpportunityId,'private-op');
  assert.deepEqual(row(full),row());
  for(const user of ['host','bob','watch'])assert.doesNotMatch(JSON.stringify(project(game,user)),/private-source|private-op/);
  s.interactionEvents=[{status:'open'}];
  assert.equal(row(full).status,'waiting');
  s.interactionEvents=[];
  source.gym=2;
  assert.equal(row(full).status,'waiting');
  source.gym=3;
  op.playerId='b';
  assert.equal(row(full).status,'waiting');
  op.playerId='a';
  op.status='drawn';
  assert.equal(row(full).status,'waiting');
});
test('Only resolved uses become public, never the pending report, swap, or encounter',()=>{
  for(const [name,ability,field,confirmed] of [
    ['Firebreather','burn-payout','burnPayoutReports','confirmed'],
    ['Engineer','paralysis-bounty','paralysisBountyReports','confirmed'],
    ['Parasol Lady','castform-forecast','castformForecastReports','confirmed'],
    ['Dragon Tamer','dragon-calling','dragonCallingVisits','completed'],
    ['Engineer','volt-switch','voltSwitchReceipts','confirmed']
  ]){
    const g=require('./class-elemental-fixture')(name,3);
    const data=field.startsWith('burn')||field.startsWith('paralysis')?g.state:g;
    const read=()=>project(reload(g),'host').usage.find(row=>row.key.endsWith('.'+ability));
    const initial=read();
    const report={series:'Kanto',gym:3,gymId:'Kanto:G3',playerId:'a',status:'pending',source:{kind:'primary'},
      classSourceKind:'primary',instanceId:'primary',targets:['private'],incomingSet:{moves:['private']}};
    data[field]=[report];
    assert.deepEqual(read(),initial);
    if(field.endsWith('Reports')){
      const owner=()=>project(reload(g),'alice').byPlayer[0].rows.find(row=>row.key.endsWith('.'+ability));
      assert.match(owner().reason,/Waiting for host review/);
      report.gym=2;
      assert.doesNotMatch(owner().reason,/Waiting for host review/);
      report.gym=3;
    }
    report.status=confirmed;
    assert.deepEqual(read(),{...initial,used:true});
    data[field]=[];
    assert.deepEqual(read(),initial);
  }
});

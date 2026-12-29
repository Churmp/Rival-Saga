'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {protagonist,choice,now}=require('./save-the-day-fixture');
const reload=g=>JSON.parse(JSON.stringify(g));
const done=r=>{assert.ok(r.ok,r.error||r.reason);return reload(r.game);};
const open=g=>g.state.interactionEvents.find(e=>e.status==='open');
const prompt=g=>open(g)?.payload.presencePending;
const fame=(g,id='c')=>g.state.classStateByPlayerId[id].fame;
const undo=g=>done(require('../undo-commands').execute(g,'host',{command:'undo',expectedVersion:g.version,
  decisionId:g.undoFoundation.decisions.at(-1).id,requestId:'undo-'+g.version},now));
const {reward,resolve,restrict,delayed}=require('./save-the-day-reward-fixture');
function answer(g,recipientId){
  const playerId=prompt(g).playerId,user=g.state.players.find(p=>p.id===playerId).siteUserId;
  const c={kind:'save-the-day',activityId:open(g).id,recipientId,playerId,requestId:'save-'+g.version,expectedVersion:g.version};
  const before=reload(g),r=choice.execute(g,user,c,now),after=done(r);
  assert.deepEqual(reload(g),before);
  assert.equal(choice.execute(after,user,c,now).duplicate,true);
  return after;
}
test('Victory Road cash loss protects one Trainer and host undo restores both ledger and Fame',()=>{
  let g=reward();protagonist(g.state,'c');
  const pending=resolve(g);
  assert.deepEqual(prompt(pending).trainerIds,['b','c']);
  g=answer(pending,'b');
  assert.deepEqual(g.state.players.map(p=>p.balance),[2000,10115,4000]);
  assert.equal(fame(g).current,2);
  assert.deepEqual(fame(g).credited,['b']);
  assert.match(g.state.log[0].item,/Save the Day/);
  const back=undo(g);
  assert.deepEqual(fame(back),fame(pending));
  assert.deepEqual(prompt(back),prompt(pending));
  assert.deepEqual(back.state.players.map(p=>p.balance),[1000,10115,5000]);
  assert.equal(back.victoryRoad.rolls[0].rewardStatus,'pending');
  assert.deepEqual(answer(back,'').state.players.map(p=>p.balance),[4020,8095,4000]);
});
test('Restriction Order protects every affected copy of one owner across species, after Presence',()=>{
  let g=restrict();protagonist(g.state,'c');
  Object.assign(g.state.players[1],{trainerClass:'Ace Trainer',trainerClassInstanceId:'ace'});
  g.state.classStateByPlayerId.b={className:'Ace Trainer',instanceId:'ace',presence:1,presenceGymKey:'Kanto:G1'};
  g=resolve(g);
  assert.equal(prompt(g).playerId,'b');
  g=done(choice.execute(g,'b',{activityId:open(g).id,playerId:'b',protect:true,pokemonIds:['bAbra'],requestId:'ace',expectedVersion:g.version},now));
  assert.deepEqual(prompt(g).trainerIds,['b','c']);
  g=answer(g,'c');
  assert.equal(fame(g).current,1);
  assert.deepEqual(fame(g).credited,[]);
  assert.equal(g.state.classStateByPlayerId.b.presence,0);
  const statuses=g.state.lingeringStatuses.filter(s=>s.payload?.restrictionOrder);
  assert.deepEqual(statuses.map(s=>s.excludedRosterInstanceIds.sort()),[['bAbra','cAbra'],['cMew']]);
  const back=undo(g);
  assert.equal(back.state.classStateByPlayerId.b.presence,1);
  assert.equal(fame(back).current,3);
  assert.equal(back.state.lingeringStatuses.length,0);
});
for(const restriction of [false,true])test('Delayed '+(restriction?'Restriction Order':'New World Order')+' offers only returning victims, refunds on undo and permits a pass',()=>{
  let g=delayed(restriction?restrict():reward());
  if(!restriction)g=resolve(g);
  assert.equal(open(g).payload.responsesAllowed,false);
  assert.deepEqual(prompt(g).trainerIds,['b']);
  const prior=reload(g);
  g=answer(g,'b');
  assert.equal(fame(g).current,2);
  assert.equal(fame(g).gymKey,'Kanto:G2');
  assert.equal(g.state.delayedEffects[0].status,'resolved');
  assert.equal(g.state.lingeringStatuses.some(s=>s.payload?.teleportPortion),false);
  assert.equal(g.state.players[1].balance,10115);
  assert.deepEqual(g.victoryRoad.rolls,prior.victoryRoad.rolls);
  const back=undo(g);
  assert.deepEqual(back.state.delayedEffects,prior.state.delayedEffects);
  assert.deepEqual(prompt(back),prompt(prior));
  assert.equal(fame(back).current,3);
  const passed=answer(back,'');
  if(restriction)assert.equal(passed.state.lingeringStatuses.filter(s=>s.payload?.teleportPortion).length,2);
  else assert.equal(passed.state.players[1].balance,8095);
});
test('Cursed Mark can be saved separately after passing on the original Curse, with one charge and one undo',()=>{
  const g=require('./cursed-mark-fixture')();
  protagonist(g.state,'b');
  let pending=resolve(g);
  assert.deepEqual(prompt(pending).trainerIds,['b']);
  pending=answer(pending,'');
  assert.equal(prompt(pending).stage,'cursed-mark');
  assert.deepEqual(prompt(pending).trainerIds,['c']);
  const saved=answer(pending,'c');
  assert.equal(fame(saved,'b').current,2);
  assert.deepEqual(fame(saved,'b').credited,['c']);
  assert.equal(saved.state.lingeringStatuses.filter(s=>s.isCurse).length,1);
  const back=undo(saved);
  assert.equal(fame(back,'b').current,3);
  assert.deepEqual(prompt(back).trainerIds,['b']);
  assert.equal(answer(answer(back,''),'').state.lingeringStatuses.filter(s=>s.isCurse).length,2);
});
test('A saved original owner also protects their extra marked copies when the saver has less than 2 Fame left',()=>{
  const g=require('./cursed-mark-fixture')(),s=g.state;
  protagonist(s,'c',2);
  s.pokemonRecords.push({...s.pokemonRecords[0],id:'third',trainerId:'c'});
  s.pokemonRecords.find(p=>p.id==='marked').trainerId='b';
  s.lingeringStatuses.find(r=>r.id==='mark').targetPlayerId='b';
  const saved=answer(resolve(g),'b');
  assert.equal(open(saved),undefined);
  assert.equal(fame(saved).current,1);
  assert.equal(saved.state.lingeringStatuses.filter(s=>s.isCurse).length,1);
  assert.ok(saved.state.lingeringStatuses.find(s=>s.isCurse).excludedRosterInstanceIds.includes('abra'));
});

test('Revealed Musical Chairs allocation retains protection through retry and undo without another draw',()=>{
  const ids=['a','b','c'];
  let g=reward('roster',3,'musical-chairs',ids.map(pokemonId=>({pokemonId})),s=>{
    s.pokemonRecords=ids.map(id=>({id,trainerId:id,name:'Abra',status:'Active',rosterType:'Active'}));
    protagonist(s,'c');
  });
  const staged=answer(resolve(g),'b');
  assert.equal(fame(staged).current,3);
  const plan=open(staged).payload.chairsPlan;
  assert.deepEqual(plan.participants.map(p=>p.ownerId),['a','c']);
  const finish=g=>require('../victory-road-rewards').execute(g,'a',{command:'choose-chairs',playerId:'a',
    rollId:open(g).payload.chairsPending.rollId,activityId:open(g).id,swapPlayerIds:[],expectedVersion:g.version,requestId:'chairs-'+g.version},now);
  const changed=reload(staged);fame(changed).current=1;
  assert.equal(finish(changed).ok,false);
  const saved=done(finish(staged));
  assert.equal(fame(saved).current,2);
  assert.equal(saved.state.pokemonRecords.find(p=>p.id==='b').trainerId,'b');
  const back=undo(saved);
  assert.deepEqual(open(back).payload.chairsPlan,plan);
  assert.equal(fame(back).current,3);
  const replay=done(finish(back));
  assert.equal(fame(replay).current,2);
  const owners=g=>g.state.pokemonRecords.map(p=>[p.id,p.trainerId]);
  assert.deepEqual(owners(replay),owners(saved));
});
test('Incinerate shields both inventory records of one rival and reverses with the save',()=>{
  const choices=['b','c'].flatMap(playerId=>[1,2].map(n=>({playerId,resourceId:playerId+n})));
  const g=reward('control',2,'incinerate',choices,s=>{
    for(const p of s.players.slice(1))p.inventory=[{id:p.id+1,type:'ITEM',name:'Leftovers'},{id:p.id+2,type:'TM',moveName:'Recover',name:'Recover'}];
    protagonist(s,'c',4,['b']);
  });
  const pending=resolve(g);
  assert.deepEqual(prompt(pending).trainerIds,['b','c']);
  const saved=answer(pending,'b');
  assert.equal(fame(saved).current,2);
  assert.deepEqual(saved.state.players.map(p=>p.inventory.length),[0,2,0]);
  const back=undo(saved);
  assert.equal(fame(back).current,4);
  assert.deepEqual(back.state.players.map(p=>p.inventory.length),[0,2,2]);
});
test('Invalidated return targets neither cost Fame nor open a save prompt',()=>{
  const g=delayed(reward());
  g.state.players[1].balance=0;
  const done=resolve(g);
  assert.equal(open(done),undefined);
  assert.equal(fame(done).current,3);
  assert.equal(done.state.delayedEffects[0].status,'resolved');
});
test('One activation cannot charge the same saver for both the Curse and another owner’s Mark',()=>{
  const g=require('./cursed-mark-fixture')(),s=g.state;
  protagonist(s,'c',5);
  s.pokemonRecords.push({...s.pokemonRecords[0],id:'also',trainerId:'a'});
  const saved=answer(resolve(g),'b');
  assert.equal(open(saved),undefined);
  assert.equal(fame(saved).current,4);
  assert.equal(saved.state.lingeringStatuses.filter(s=>s.isCurse).length,2);
  assert.equal(fame(undo(saved)).current,5);
});
test('Cursed Mark Save defends multiple copies before Substitute, and Fan Favorite refunds with it',()=>{
  const g=require('./cursed-mark-fixture')(),s=g.state;
  protagonist(s,'b',3);protagonist(s,'c',1);
  s.players[2].balance=4000;
  s.lingeringStatuses.push({...s.lingeringStatuses.find(r=>r.id==='mark'),id:'second-mark',targetPokemonId:'same-species'});
  require('../token-control-effects').resolveSubstitutePlacement(s,{targetPokemonId:'marked'},{series:'Kanto',gym:1,now});
  const pending=answer(resolve(g),'');
  const saved=answer(pending,'c');
  assert.equal(saved.state.players[2].balance,5000);
  assert.equal(saved.state.lingeringStatuses.filter(s=>s.isCurse).length,1);
  assert.equal(saved.state.lingeringStatuses.find(s=>s.type==='substitute-attached').status,'active');
  const back=undo(saved);
  assert.equal(back.state.players[2].balance,4000);
  assert.equal(back.state.moneyLedger?.some(r=>r.sourceType==='protagonist-fan-favorite')||false,false);
});

test('Forced Trade between two rivals offers both owners together, one save cancels the exchange and undo allows a pass',()=>{
  const ids=['a','b','c'];
  const g=reward('roster',2,'forced-trade',[{pokemonId:'b'},{pokemonId:'c'}],(s,g)=>{
    s.pokemonRecords=ids.map(id=>({id,trainerId:id,name:'Abra',status:'Active',rosterType:'Active'}));
    g.battlePreparationReceipts=[{gymId:'Kanto:G1',requestId:'preview',
      broughtPokemonByPlayer:ids.map(playerId=>({playerId,pokemonIds:[playerId]}))}];
    s.battleRecords=['ab','ac','bc'].map(id=>({id,series:'Kanto',gym:1,player1Id:id[0],player2Id:id[1],winnerId:id[0],
      player1Pokemon:[{pokemonId:id[0]}],player2Pokemon:[{pokemonId:id[1]}]}));
    protagonist(s,'a');protagonist(s,'c');
  });
  const pending=resolve(g);
  assert.deepEqual(prompt(pending).trainerIds,['b','c']);
  const saved=answer(pending,'c');
  assert.equal(open(saved),undefined);
  assert.doesNotMatch(saved.state.log[0].item,/Untouchable/);
  assert.deepEqual(saved.state.pokemonRecords,g.state.pokemonRecords);
  assert.equal(fame(saved,'a').current,2);
  assert.equal(fame(saved).current,3);
  assert.equal(saved.state.players[2].balance,6000);
  const back=undo(saved);
  assert.equal(back.state.players[2].balance,5000);
  assert.equal(fame(back,'a').current,3);
  const traded=answer(answer(back,''),'');
  assert.deepEqual(traded.state.pokemonRecords.map(p=>p.trainerId),['a','c','b']);
});
for(const token of ['common-candy','restrict-token'])test('Ordinary Teleport preserves the original protection scope and Token cost for '+token,()=>{
  const {teleport}=require('./save-the-day-reward-fixture');
  const g=teleport(require('./save-the-day-fixture').fixture(token));
  g.state.gym=2;g.state.currentPhase='action';
  g.state.phaseState['Kanto:G2']={currentPhase:'action'};
  const patch=require('../referee-lifecycle').settle(g.state,now);
  require('../referee-teleport').settle(g,patch,now);
  assert.ok(open(g).payload.teleportReturn);
  const pending=resolve(g);
  if(token==='restrict-token'){
    assert.equal(open(pending),undefined);
    assert.equal(fame(pending).current,3);
    assert.ok(pending.state.lingeringStatuses.some(s=>s.type==='restrict'));
    return;
  }
  assert.deepEqual(prompt(pending).trainerIds,['b']);
  const saved=answer(pending,'b');
  assert.equal(fame(saved).current,2);
  assert.equal(saved.state.tokenConsumptions.length,2);
  assert.equal(saved.state.delayedEffects[0].status,'resolved');
  const back=undo(saved);
  assert.deepEqual(back.state.delayedEffects,pending.state.delayedEffects);
  assert.deepEqual(fame(back),fame(pending));
  assert.equal(back.state.tokenConsumptions.length,2);
});

test('Automatic Perk Shuffle cannot replay a refunded exclusion for free or reroll a repeated save',()=>{
  const g=reward('chaos',4,'perk-shuffle',[],s=>{
    const pool=require('../team-access-context').perkDefinitions.filter(d=>!d.isConsumable&&!d.consumable&&!d.offerBanned&&!d.bannedFromOffers);
    s.players.slice(1).forEach((p,i)=>p.perks=[pool[i].name]);
    s.perkSystem={assignments:[]};
    protagonist(s,'c');
  });
  const pending=resolve(g),key=open(pending).id+':perk-shuffle';
  const first=answer(pending,'b');
  assert.deepEqual(first.victoryRoadLoadoutResults[key].ids,['c']);
  const back=undo(first);
  assert.equal(fame(back).current,3);
  const passed=answer(back,'');
  assert.equal(fame(passed).current,3);
  assert.deepEqual(passed.victoryRoadLoadoutResults[key].ids,['b','c']);
  const replay=answer(undo(passed),'b');
  assert.equal(fame(replay).current,2);
  assert.deepEqual(replay.victoryRoadLoadoutResults[key].replay,first.victoryRoadLoadoutResults[key].replay);
});
test('Class Shuffle pays before replacing the saver and host undo restores that exact Class instance',()=>{
  const g=reward('chaos',4,'class-shuffle',[],s=>{
    s.players.forEach((p,i)=>Object.assign(p,{trainerClass:['Fisherman','Ranger','Breeder'][i],
      trainerClassInstanceId:'old-'+p.id,badgePoints:0,pokemon:[],pokemonIds:[]}));
    protagonist(s,'c');
  });
  const pending=answer(resolve(g),'b'),e=open(pending);
  assert.equal(fame(pending).current,3);
  const saved=done(require('../victory-road-rewards').execute(pending,'a',{command:'choose-chairs',playerId:'a',
    rollId:e.payload.chairsPending.rollId,activityId:e.id,swapPlayerIds:[],expectedVersion:pending.version,requestId:'finish'},now));
  assert.equal(saved.state.players[1].trainerClass,'Ranger');
  assert.notEqual(saved.state.players[2].trainerClassInstanceId,'pro-c');
  assert.ok(saved.state.log.some(r=>r.item?.includes('spent 2 Fame')));
  const back=undo(saved);
  assert.equal(back.state.players[2].trainerClassInstanceId,'pro-c');
  assert.deepEqual(fame(back),fame(g));
  assert.deepEqual(open(back).payload.chairsPlan,e.payload.chairsPlan);
});
test('Passing on the original owner covers additional marked copies owned by that same Trainer',()=>{
  const g=require('./cursed-mark-fixture')(),s=g.state;
  protagonist(s,'c');
  s.pokemonRecords.find(p=>p.id==='marked').trainerId='b';
  s.lingeringStatuses.find(r=>r.id==='mark').targetPlayerId='b';
  const passed=answer(resolve(g),'');
  assert.equal(open(passed),undefined);
  assert.equal(fame(passed).current,3);
  assert.equal(passed.state.lingeringStatuses.filter(s=>s.isCurse).length,2);
});

test('A delayed return fully blocked by Presence never asks a Protagonist or spends their Fame',()=>{
  const g=delayed(restrict(),s=>{
    Object.assign(s.players[1],{trainerClass:'Ace Trainer',trainerClassInstanceId:'ace'});
    s.classStateByPlayerId.b={className:'Ace Trainer',instanceId:'ace',presence:2,presenceGymKey:'Kanto:G2'};
  });
  assert.deepEqual([...prompt(g).pokemonIds].sort(),['bAbra','bMew']);
  const saved=done(choice.execute(g,'b',{activityId:open(g).id,playerId:'b',protect:true,pokemonIds:['bAbra','bMew'],
    requestId:'return-ace',expectedVersion:g.version},now));
  assert.equal(open(saved),undefined);
  assert.equal(saved.state.classStateByPlayerId.b.presence,0);
  assert.deepEqual(fame(saved),fame(g));
  assert.equal(undo(saved).state.classStateByPlayerId.b.presence,2);
});
test('Multiple savers keep reward answers private and restore both payments and Fan Favorite bonuses',()=>{
  const g=reward();protagonist(g.state,'b');protagonist(g.state,'c');
  const pending=answer(resolve(g),'c');
  assert.deepEqual(prompt(pending).trainerIds,['b']);
  const delivery=require('../private-draft-snapshots');
  for(const user of ['host','a','c','']){
    const projected=delivery.project(open(pending),pending,user);
    assert.deepEqual(projected.payload.saveTheDayChoices,{});
    if(user!=='c')assert.equal(projected.payload.presencePending.trainerIds,undefined);
  }
  const saved=answer(pending,'b');
  assert.deepEqual(saved.state.players.map(p=>p.balance),[1000,11115,6000]);
  const back=undo(saved);
  assert.deepEqual(back.state.players.map(p=>p.balance),[1000,10115,5000]);
  for(const id of ['b','c']){
    assert.equal(fame(saved,id).current,2);
    assert.deepEqual(fame(back,id),fame(g,id));
  }
});

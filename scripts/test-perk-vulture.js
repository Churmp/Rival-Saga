'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const vulture=require('../perk-vulture'),root=require('../referee-resolution-command');
const {fixture}=require('./revenge-test-fixture'),{passAll}=require('./referee-response-fixture');
const reload=game=>JSON.parse(JSON.stringify(game)),mon=(g,id)=>g.state.pokemonRecords.find(p=>p.id===id);
const offer=g=>g.state.interactionEvents.find(e=>e.sourceType==='vulture-choice'&&e.status==='open');
function prepared({owner='c',balance=2000}={}){
  const g=fixture();g.members=[{userId:'host',role:'owner'}];
  Object.assign(g.state.players.find(p=>p.id===owner),{perks:['Vulture'],siteUserId:'owner',balance});
  mon(g,'b-revenge-1').effectBuffs=[{id:'original',amount:2}];return passAll(g);
}
function resolve(g){
  const r=root.apply(g,{activityId:'root',promptId:'event:root',playerId:'a',expectedVersion:g.version,requestId:'release'},'now');
  assert.equal(r.ok,true,r.error);return r.game;
}
test('an uncommitted or unrecoverable release cannot open an interception window',()=>{
  for(const changes of [{status:'Active'},{releasedByEffectId:'another'},{releaseReason:'Purge'},
    {releaseReason:'Graveyard'},{unrecoverable:true},{rental:true}]){
    const game=prepared(),s=game.state,pokemon=mon(game,'b-revenge-1');
    s.players.find(p=>p.id==='b').perks=['Backup Save'];
    s.players.find(p=>p.id==='a').trainerClass='Professor';
    Object.assign(pokemon,{status:'Released',releasedByEffectId:'release',releasedSeries:s.series,releasedGym:s.gym},changes);
    const before=structuredClone(game);
    assert.equal(vulture.openForOwner(game,'release','b',pokemon.id,'now'),undefined);assert.deepEqual(game,before);
  }
});
function select(g,command='claim'){
  return {activityId:offer(g).id,playerId:offer(g).payload.playerId,command,...(command==='claim'?{pokemonId:'b-revenge-1'}:{}),expectedVersion:g.version,requestId:'selection'};
}
for(const command of ['claim','pass'])test('Vulture '+command+' after Revenge reloads, retries and undoes before the release',()=>{
  const start=prepared(),released=reload(resolve(start)),pending=offer(released),body=select(released,command);
  assert.deepEqual(pending.payload.releasedIds,['b-revenge-0','b-revenge-1']);assert.equal(pending.payload.playerId,'c');
  assert.equal(mon(released,'b-revenge-1').status,'Released');
  assert.equal(vulture.execute(released,'host',body,'now').status,403);
  assert.equal(vulture.execute(released,'owner',{...body,expectedVersion:0},'now').status,409);
  assert.equal(vulture.execute(released,'owner',{...body,command:'claim',pokemonId:'b-revenge-2'},'now').status,409);
  const result=vulture.execute(released,'owner',body,'now');assert.equal(result.ok,true,result.error);
  const saved=reload(result.game),claimed=command==='claim';
  assert.equal(offer(saved),undefined);
  assert.equal(saved.state.players.find(p=>p.id==='c').balance,claimed?0:2000);
  assert.equal(mon(saved,'b-revenge-1').trainerId,claimed?'c':'b');assert.equal(mon(saved,'b-revenge-1').status,claimed?'Active':'Released');
  assert.deepEqual(mon(saved,'b-revenge-1').effectBuffs,mon(start,'b-revenge-1').effectBuffs);
  assert.equal(mon(saved,'b-revenge-0').status,'Released');
  assert.equal((saved.state.effectOperations||[]).filter(op=>op.operationType==='vulture').length,claimed?1:0);
  assert.equal(vulture.execute(saved,'owner',body,'later').duplicate,true);
  assert.equal(vulture.execute(saved,'owner',{...body,command:claimed?'pass':'claim',pokemonId:claimed?undefined:'b-revenge-1'},'later').status,409);
  const [source,choice]=saved.undoFoundation.decisions.slice(-2);
  if(claimed){
    const drafted=structuredClone(saved);drafted.state.teambuilder={buildsByPlayerId:{c:[{slots:[{pokemonRecordId:body.pokemonId}]}]}};
    assert.match(vulture.reason(drafted,choice),/team first/);
  }
  assert.ok(require('../referee-resolution-undo').reason(saved,source));
  const u=require('../undo-commands').execute(saved,'host',{command:'undo',decisionId:choice.id,requestId:'undo',expectedVersion:saved.version},'later');
  assert.equal(u.ok,true,u.error);assert.deepEqual(offer(u.game),pending);assert.deepEqual(u.game.state.pokemonRecords,released.state.pokemonRecords);
  assert.equal(require('../referee-resolution-undo').reason(u.game,source),'');
});
test('Vulture excludes the former owner, unaffordable claims, and the Pokémon protected by Backup Save',()=>{
  for(const setup of [{owner:'b'},{balance:1999}])assert.equal(offer(resolve(prepared(setup))),undefined);
  const g=prepared();g.state.players.find(p=>p.id==='b').perks=['Backup Save'];g.state.players.find(p=>p.id==='b').siteUserId='bob';
  const waiting=resolve(g);assert.equal(offer(waiting),undefined);
  const r=require('../perk-backup-save').execute(waiting,'bob',{activityId:'root',playerId:'b',pokemonIds:['b-revenge-1'],requestId:'save',expectedVersion:waiting.version},'now');
  assert.equal(r.ok,true,r.error);assert.deepEqual(offer(r.game).payload.releasedIds,['b-revenge-0']);
});
test('Vulture rechecks current funds and suppression, and a prior claim expires with its Gym',()=>{
  const g=resolve(prepared()),body=select(g);
  for(const change of [s=>s.players.find(p=>p.id==='c').balance=1999,s=>s.lingeringStatuses.push({id:'wave',type:'cold-wave-suppression',status:'active',series:s.series,gym:s.gym,targetPlayerId:'c',payload:{suppressedSystem:'perks'}})]){
    const changed=reload(g);change(changed.state);const before=structuredClone(changed);assert.equal(vulture.execute(changed,'owner',body,'now').status,409);assert.deepEqual(changed,before);
    assert.equal(vulture.execute(changed,'owner',select(changed,'pass'),'now').ok,true);
  }
  const claimed=vulture.execute(g,'owner',body,'now').game,player=claimed.state.players.find(p=>p.id==='c');player.balance=4000;
  const remaining=mon(claimed,'b-revenge-0');remaining.releasedByEffectId='second';
  vulture.open(claimed,{id:'second'},[remaining.id],'later');assert.equal(offer(claimed),undefined);
  claimed.state.gym++;remaining.releasedGym=claimed.state.gym;remaining.releasedByEffectId='third';
  vulture.open(claimed,{id:'third'},[remaining.id],'next Gym');assert.ok(offer(claimed));
});
test('a copied Vulture uses ordinary priority and each Pokémon can be claimed only once',()=>{
  const g=prepared();Object.assign(g.state.players.find(p=>p.id==='a'),{perks:['Vulture'],balance:3000,siteUserId:'other'});
  const first=resolve(g),choice=select(first);assert.equal(choice.playerId,'c');
  const after=vulture.execute(first,'owner',choice,'now').game;const second={...select(after),requestId:'other-choice'};assert.equal(second.playerId,'a');
  assert.equal(vulture.execute(after,'other',second,'now').status,409);
  const result=vulture.execute(after,'other',{...second,pokemonId:'b-revenge-0'},'now');assert.equal(result.ok,true,result.error);assert.equal(offer(result.game),undefined);
});
test('Final Cut offers only unpicked opposing Pokémon and reversing the pick removes its Vulture offer',()=>{
  const roster=require('../event-roster'),players=['a','b'].map(id=>({id,name:id,balance:3000,perks:id==='b'?['Vulture']:[]}));
  const pokemonRecords=players.flatMap(p=>[1,2].map(n=>({id:p.id+n,trainerId:p.id,name:'Abra',status:'Active',rosterType:'Active'})));
  let g={state:{series:'Johto',gym:1,players,pokemonRecords,lingeringStatuses:[]},gymEventEngine:{procedures:[{id:'cut',eventId:'final-cut'}]},
    latestCompletedBattleTargets:{series:'Kanto',gym:1,previewRequestId:'first',pokemonIds:pokemonRecords.map(p=>p.id)}};
  const act=body=>roster.act(g,g.gymEventEngine.procedures[0],body,'now',()=>0);
  act({command:'advance'});for(const playerId of g.gymEventEngine.procedures[0].rosterEvent.order)act({command:'cut-pick',playerId,targetId:playerId+'1'});
  g=reload(g);const event=offer(g);assert.equal(event.payload.playerId,'b');assert.ok(event.payload.releasedIds.includes('a2'));
  act({command:'cut-undo'});assert.equal(offer(g),undefined);assert.deepEqual(g.state.pokemonRecords,pokemonRecords);
});
test('Birdkeeper chooses Flock Bonus on Vulture or a Professor request; only completed acquisition spends it',()=>{
  const F=require('./fighting-draw-followups-fixture'),flock=require('../class-flock-bonus');
  const base=F.fixture('vulture'),s=base.state;
  Object.assign(s.players.find(p=>p.id==='c'),{trainerClass:'Professor'});
  s.classStateByPlayerId.c.className='Professor';
  require('./double-major-test-fixture')(s,'c','Birdkeeper');
  const bird=mon(base,'b-revenge-1');
  Object.assign(bird,{name:'Pidgey',currentSpecies:'Pidgey',status:'Released',releasedByEffectId:'release',releasedSeries:s.series,releasedGym:s.gym});
  const id=vulture.openForOwner(base,'release','b',bird.id,'now').id;
  const run=(game,user,playerId,command,params={})=>vulture.execute(game,user,{activityId:id,playerId,command,requestId:command,expectedVersion:game.version,...params},'now');
  for(const command of ['claim','professor']){
    const choice={pokemonId:bird.id,useFlockBonus:true};
    const r=run(base,'owner','c',command,choice);assert.ok(r.ok,r.error);
    assert.ok(run(reload(r.game),'owner','c',command,choice).duplicate);
    assert.equal(run(r.game,'owner','c',command,{pokemonId:bird.id}).status,409);
    let won=r.game;
    if(command==='professor'){
      assert.ok(flock.available(won,'c'));
      assert.equal(run(won,'other-b','b','allow-professor',{useFlockBonus:true}).status,400);
      const paid=run(won,'other-b','b','pay-professor');assert.ok(paid.ok,paid.error);
      assert.ok(flock.available(paid.game,'c'));
      const allowed=run(reload(won),'other-b','b','allow-professor');assert.ok(allowed.ok,allowed.error);won=allowed.game;
    }
    assert.equal(flock.available(won,'c'),false);
    const d=won.undoFoundation.decisions.at(-1);
    assert.equal(d.flock.pokemon.trainerId,'c');
    const undone=require('../undo-commands').execute(reload(won),'host',{command:'undo',decisionId:d.id,requestId:'undo',expectedVersion:won.version},'later');
    assert.ok(undone.ok,undone.error);assert.ok(flock.available(undone.game,'c'));
    assert.deepEqual(undone.game.state.pokemonRecords,base.state.pokemonRecords);
    assert.deepEqual(undone.game.flockBonusReplay,won.flockBonusReplay);
  }
});

for(const command of ['claim','professor'])test(command+' offers Lucky Break only after the Pokémon actually changes owners',()=>{
 const F=require('./fighting-draw-followups-fixture'),picks=require('../class-bonus-choice');
 const base=F.fixture('vulture'),s=base.state,player=s.players.find(p=>p.id==='c');
 player.perks.push('Lucky Break');
 player.trainerClass=s.classStateByPlayerId.c.className='Professor';
 require('./double-major-test-fixture')(s,'c','Blackbelt');
 const pokemon=mon(base,'b-revenge-1');
 Object.assign(pokemon,{status:'Released',releasedByEffectId:'release',releasedSeries:s.series,releasedGym:s.gym});
 const activityId=vulture.openForOwner(base,'release','b',pokemon.id,'now').id;
 const run=(game,user,playerId,cmd,params={})=>{
   const input={activityId,playerId,command:cmd,requestId:cmd,expectedVersion:game.version,...params};
   const r=vulture.execute(game,user,input,'now');assert.ok(r.ok,r.error);
   assert.ok(vulture.execute(reload(r.game),user,input,'again').duplicate);
   return reload(r.game);
 };
 let g=run(base,'owner','c',command,{pokemonId:pokemon.id});
 if(command==='professor'){
   assert.equal(picks.view(g,['c']),undefined);
   const blocked=run(g,'other-b','b','pay-professor');
   assert.equal(picks.view(blocked,['c']),undefined);
   assert.equal(blocked.fightingDrawReplay,undefined);
   g=run(g,'other-b','b','allow-professor');
 }
 assert.equal(mon(g,pokemon.id).trainerId,'c');
 assert.equal(picks.view(g,['b']),undefined);
 const first=picks.view(g,['c']).name;
 for(const choice of ['compare','original']){
   const input={command:picks.type,choice,stepId:picks.view(g,['c']).stepId,playerId:'c',requestId:choice,expectedVersion:g.version};
   const r=require('../roster-commands').execute(g,'owner',input,'now');
   assert.ok(r.ok,r.error);g=reload(r.game);
 }
 const bonus=g.state.pokemonRecords.find(p=>p.acquisitionMetadata?.ability==='fighting-draw');
 assert.equal(bonus.name,first);
 assert.equal(g.state.players.find(p=>p.id==='c').balance,player.balance-(command==='claim'?2000:0));
 assert.ok(g.state.pokemonLog.some(l=>l.pokemonId===bonus.id));
 for(let i=0;i<3;i++){
   const d=g.undoFoundation.decisions.findLast(d=>d.status==='available');
   const r=require('../undo-commands').execute(g,'host',{command:'undo',decisionId:d.id,requestId:'undo-'+i,expectedVersion:g.version},'later');
   assert.ok(r.ok,r.error);g=reload(r.game);
 }
 assert.deepEqual(g.state.pokemonRecords,s.pokemonRecords);
 assert.equal(g.state.players.find(p=>p.id==='c').balance,player.balance);
 assert.equal(require('../perk-lucky-break').availableForPlayer(g.state,'c'),true);
});

'use strict';
const assert=require('node:assert/strict'),test=require('node:test');
const family=require('../class-family-business'),runtime=require('../class-family-business-command'),commands=require('../player-team-commands'),undo=require('../undo-commands');
const now='2026-12-12T12:00:00Z';
const {fixture,legalSets}=require('./family-business-fixture');
test('recorded loss, exact-tier draw, legal private sets, host result, stable replay and four Activity Log corrections',()=>{
 let g=fixture();const s=g.state,original=structuredClone(s.battleRecords),mons=structuredClone(s.pokemonRecords);
 s.familyBusinessProgress={a:{instanceId:'family',count:3}};
 const gymId=family.gymKey(s);
 const command=(step,data={})=>({command:'family-business',step,gymId,requestId:step,recordId:'record',playerId:'a',expectedVersion:g.version,...data});
 const run=(user,c)=>{const r=commands.execute(g,user,c,now);assert.ok(r.ok,r.error);g=JSON.parse(JSON.stringify(r.game));};
 assert.deepEqual(runtime.project(g,'actor')[0].survivors,['other']);assert.deepEqual(runtime.project(g,'host'),[]);
 assert.equal(commands.execute(g,'host',command('declare'),now).status,403);
 run('actor',command('declare'));const row=g.familyBusinessRematches[0], sets=legalSets(row,g.state);
 assert.equal(row.pokemon.length,3);assert.ok(row.pokemon.every(p=>p.sourceTier===require('../team-form-rules').gymNaturalTier(s)));
 assert.equal(commands.execute(g,'actor',command('declare'),now).duplicate,true);
 const forged=structuredClone(g.state);forged.battleRecords=[];assert.ok(runtime.snapshotConflict(g,forged));
 assert.equal(commands.execute(g,'actor',command('prepare',{sets:[]}),now).status,409);
 run('actor',command('prepare',{sets}));assert.equal(runtime.project(g,'host')[0].sets,undefined);
 assert.equal(commands.execute(g,'actor',command('confirm'),now).status,403);
 run('host',command('confirm'));
 run('host',command('finish',{winnerId:'a',challengerAlive:2,opponentAlive:0}));
 assert.deepEqual(g.state.pokemonRecords,mons);assert.equal(g.state.battleRecords.length,1);
 const result=g.state.battleRecords[0];assert.equal(result.winnerId,'a');assert.equal(result.player1Differential,2);
 assert.deepEqual(result.player2Pokemon,original[0].player2Pokemon);assert.deepEqual(result.player1Pokemon,original[0].player1Pokemon);
 assert.equal(result.familyBusinessOriginal.winnerId,'b');assert.deepEqual(runtime.project(g,'actor'),[]);
 const stats=require('../pokemon-mvp-stats').derivePokemonStats;
 assert.deepEqual(stats(g.state),stats(s));
 const completedGame=structuredClone(g);
 completedGame.state.phaseState[gymId].currentPhase='battle-results';
 const completed=require('../completed-battle-targets').completionCandidate(completedGame,s.series,s.gym);
 assert.ok(completed.ok,completed.reason);assert.deepEqual(completed.source.pokemonIds,['fainted','other','out']);
 for(let i=0;i<4;i++){const d=g.undoFoundation.decisions.findLast(d=>d.status==='available');
 const corrected=undo.execute(g,'host',{command:'undo',requestId:'undo'+i,decisionId:d.id,expectedVersion:g.version},now);assert.ok(corrected.ok,corrected.error);g=corrected.game;}
 assert.deepEqual(g.state.battleRecords,original);run('actor',command('declare',{requestId:'replay'}));
 assert.deepEqual(g.familyBusinessRematches.at(-1).pokemon,row.pokemon);
});
for(const choice of ['keep-original','keep-reroll','pass-lucky'])test('Family Business · Lucky Break before sets · '+choice,()=>{
 let g=fixture();
 const s=g.state,gymId=family.gymKey(s),available=()=>require('../perk-lucky-break').availableForPlayer(g.state,'a');
 s.players[0].perks=['Lucky Break'];
 s.familyBusinessProgress={a:{instanceId:'family',count:3}};
 const command=(step,data={})=>({command:'family-business',step,gymId,requestId:step,recordId:'record',playerId:'a',expectedVersion:g.version,...data});
 const run=c=>{
   const r=commands.execute(g,'actor',c,now);assert.ok(r.ok,r.error);g=JSON.parse(JSON.stringify(r.game));
   assert.equal(commands.execute(g,'actor',c,now).duplicate,true);
 };
 const revert=(d,requestId)=>undo.execute(g,'host',{command:'undo',requestId,decisionId:d.id,expectedVersion:g.version},now);
 const view=()=>runtime.project(g,'actor')[0];
 run(command('declare'));
 const initial=g.familyBusinessRematches[0],declaration=g.undoFoundation.decisions.at(-1);
 assert.ok(view().canUseLuckyBreak);
 assert.equal(commands.execute(g,'host',command('lucky',{index:1}),now).status,403);
 assert.equal(commands.execute(g,'actor',command('lucky',{index:3}),now).status,409);
 let extra;
 if(choice!=='pass-lucky'){
   run(command('lucky',{index:1}));
   extra=g.familyBusinessRematches[0].luckyReplay;
   assert.deepEqual(view().comparison,{index:1,name:extra.name});
   assert.ok(extra.temporary&&!initial.pokemon.some(p=>p.name===extra.name));
   assert.equal(extra.sourceTier,initial.pokemon[1].sourceTier);
   assert.deepEqual(runtime.project(g,'host'),[]);
   assert.equal(available(),false);
   assert.equal(commands.execute(g,'actor',command('prepare',{sets:legalSets(initial,s)}),now).status,409);
   assert.equal(commands.execute(g,'actor',command(choice,{index:2}),now).status,409);
   assert.ok(!revert(declaration,'early').ok);
 }
 run(command(choice,{index:1}));
 assert.equal(available(),choice==='pass-lucky');
 assert.equal(view().canUseLuckyBreak,undefined);
 const row=g.familyBusinessRematches[0];
 assert.deepEqual(row.pokemon,[initial.pokemon[0],choice==='keep-reroll'?extra:initial.pokemon[1],initial.pokemon[2]]);
 run(command('prepare',{sets:legalSets(row,g.state)}));
 assert.deepEqual(g.state.pokemonRecords,s.pokemonRecords);
 for(let i=0;i<(extra?4:3);i++){
   const result=revert(g.undoFoundation.decisions.findLast(d=>d.status==='available'),'reverse'+i);
   assert.ok(result.ok,result.error);g=result.game;
 }
 assert.ok(available());
 run(command('declare',{requestId:'redeclare'}));
 assert.deepEqual(g.familyBusinessRematches.at(-1).pokemon,initial.pokemon);
 if(extra){
   run(command('lucky',{index:0,requestId:'retry'}));
   assert.deepEqual(g.familyBusinessRematches.at(-1).luckyReplay,extra);
 }
});
test('Gym End increments once, caps at three and resets after a completed rematch',()=>{
 const g=fixture(),s=g.state,source=require('../class-ability-source').forClass(s,'a','Winstrate Family');
 for(const [gym,expected] of [[3,2],[4,3],[5,3],[6,1]]){
   s.gym=gym;const key=family.gymKey(s);s.phaseState[key]={currentPhase:'shop',flowState:'shopping'};
   if(gym===6)g.familyBusinessRematches=[{playerId:'a',gymId:key,status:'completed'}];
   const previous=structuredClone(s);s.phaseState[key].flowState='endGym';const patch={};
   family.settle(g,previous,patch,now);assert.equal(family.count(s,'a',source),expected);
   family.settle(g,previous,patch,now);assert.equal(patch.log.length,1);
   assert.ok(require('../referee-lifecycle').merge(previous,patch));
 }
});

test('real Gym End save persists the unused count; only boundary undo restores it',async()=>{
 const F=require('./token-controller-test-fixture'),server=await F.startTemporaryServer('family-business-growth');
 try {
  let cookie='';async function req(path,method,body){
   const r=await fetch(server.baseUrl+path,{method,headers:{'content-type':'application/json',cookie},body:body&&JSON.stringify(body)});
   if(r.headers.get('set-cookie'))cookie=r.headers.get('set-cookie').split(';')[0];
   return {status:r.status,body:await r.json()};
  }
  const owner=await req('/api/users','POST',{loginId:'family-business-host',displayName:'Family',password:'test-password',createOnly:true});
  await req('/api/games','POST',{id:'family-business'});const endpoint='/api/games/family-business';
  const store=require('../game-record-store').createStore(),file=require('node:path').join(server.dataDir,'games','family-business.json'),record=store.read(file);
  const g=require('./blackbelt-training-fixture').fixture(),s=g.state;
  s.currentPhase='shop';s.phaseState['Kanto:G3']={currentPhase:'shop',flowState:'marketWatcher'};s.transactions=[];
  s.activeView='shop';s.shopLevelTimingVersion=1;s.actionLevelNormalizeVersion=1;s.players[0].shopLevels={items:1,tms:1};
  s.players[0].trainerClass=s.classStateByPlayerId.a.className='Winstrate Family';s.players[0].siteUserId=owner.body.user.id;
  Object.assign(record,{state:s,battlePreparationReceipts:g.battlePreparationReceipts,latestCompletedBattleTargets:g.latestCompletedBattleTargets});store.write(file,record);
  const init=await req(endpoint+'/state','PUT',{state:s,expectedVersion:record.version});assert.equal(init.status,200,init.body.error);
  const baseline=(await req(endpoint+'/state','GET')).body;
  const forged=structuredClone(baseline.state);forged.familyBusinessProgress={a:{count:3}};
  assert.equal((await req(endpoint+'/state','PUT',{state:forged,expectedVersion:baseline.version})).status,409);
  const ending=structuredClone(baseline.state);ending.phaseState['Kanto:G3'].flowState='endGym';
  ending.activeView='sheet';delete ending.shopLevelTimingVersion;delete ending.actionLevelNormalizeVersion;delete ending.players[0].shopLevels;
  ending.log.unshift({id:'end-gym',type:'gameflow-advance',undoable:true,undoData:{actionType:'undoPhaseAdvance'}});
  const settled=await req(endpoint+'/state','PUT',{state:ending,expectedVersion:baseline.version});assert.equal(settled.status,200,settled.body.error);
  const earned=store.read(file);assert.equal(earned.state.familyBusinessProgress.a.count,2);
  const result=await req(endpoint+'/undo','POST',{command:'undo',decisionId:'end-gym',requestId:'undo',expectedVersion:earned.version});
  assert.equal(result.status,200,result.body.error);assert.equal(store.read(file).state.familyBusinessProgress,undefined);
  const restored=store.read(file).state;
  assert.equal(restored.phaseState['Kanto:G3'].flowState,'marketWatcher');
  assert.equal(restored.players[0].shopLevels,undefined);
  assert.equal(restored.activeView,'sheet');
 }finally{await F.stopTemporaryServer(server);}
});

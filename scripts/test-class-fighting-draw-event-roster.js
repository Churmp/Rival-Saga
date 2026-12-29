'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),F=require('./fighting-draw-event-roster-fixture'),api=require('../opening-flow-commands');
let seq=0;const bonuses=g=>g.state.pokemonRecords.filter(p=>p.acquisitionMetadata?.ability==='fighting-draw'),row=g=>g.gymEventEngine.procedures[0].rosterEvent;
function request(g,body,user=body.playerId||'host',random=()=>0){return api.execute(g,user,{gymKey:'Kanto:G3',requestId:'event-'+(++seq),expectedVersion:g.version,...body},{now:'now',random});}
function run(g,body,user,random){const before=structuredClone(g),r=request(g,body,user,random);assert.equal(r.ok,true,r.reason);assert.deepEqual(g,before);return JSON.parse(JSON.stringify(r.game));}
function finish(g){if(!row(g)?.plan)g=run(g,{command:'advance'});while(!row(g).result)g=run(g,F.pick(g));return g;}
for(const backup of [false,true])test('Final Cut earns Cold Storage only on a completed release; Backup Save '+backup,()=>{
 const initial=F.fixture('final-cut'),s=initial.state,owner=s.players.find(p=>p.id==='a');
 owner.trainerClass=s.classStateByPlayerId.a.className='Fisherman';
 owner.inventory=[{id:'honey',type:'TOKEN',name:'Honey'}];
 if(backup)owner.perks=['Backup Save'];
 // a0 is drafted by the opponent. Only the unclaimed a1 can earn the choice.
 for(const p of s.pokemonRecords.filter(p=>p.trainerId==='a'))p.name='Lapras';
 const cold=require('../class-cold-storage'),done=finish(initial);
 assert.deepEqual(cold.pending(done).map(a=>a.pokemonId),backup?[]:['a1']);
 assert.equal(done.state.pokemonRecords.find(p=>p.id==='a1').rosterType,backup?'Legacy':'Released');
 let game=done;
 if(!backup){
  const body={command:'cold-storage',requestId:'protect',expectedVersion:game.version,playerId:'a',awardId:cold.view(game,'a').awardId,inventoryId:'honey'};
  const applied=cold.execute(game,'a',body,'now');assert.ok(applied.ok,applied.error);game=JSON.parse(JSON.stringify(applied.game));
  assert.ok(cold.execute(game,'a',body,'now').duplicate);
  assert.match(request(game,{command:'cut-undo'}).reason,/Cold Storage/);
  const undone=require('../undo-commands').execute(game,'host',{command:'undo',requestId:'undo-choice',expectedVersion:game.version,decisionId:game.undoFoundation.decisions.at(-1).id},'now');
  assert.ok(undone.ok,undone.error);game=undone.game;
 }
 const reopened=run(game,{command:'cut-undo'});
 assert.equal(cold.pending(reopened).length,0);
 assert.deepEqual(reopened.state.pokemonRecords,initial.state.pokemonRecords);
 assert.deepEqual(cold.pending(finish(reopened)).map(a=>a.pokemonId),backup?[]:['a1']);
 const restart=run(done,{command:'roster-restart'});
 assert.deepEqual(restart.state.players,initial.state.players);
 assert.equal(restart.coldStorageAwards?.length||0,0);
});
for(const eventId of ['roster-roulette','final-cut']){
 for(const secondary of [false,true])test('CA02f '+eventId+' copied='+secondary+' actual acquisitions, source correction and stable replay',()=>{
  const original=F.fixture(eventId,{secondary}),done=finish(original),moved=row(done).result.allocation.filter(c=>original.state.pokemonRecords.find(p=>p.id===c.pokemonId).trainerId!==c.playerId&&['a0','b0'].includes(c.pokemonId));
  assert.equal(moved.length,2);assert.equal(bonuses(done).length,moved.length);assert.equal(bonuses(done).find(p=>p.trainerId==='a').acquisitionMetadata.classSourceKind,secondary?'secondary':'primary');
  assert.ok(done.state.log.some(l=>(l.item||'').includes('Fighting Draw')));assert.equal(done.state.pokemonRecords.filter(p=>p.acquisitionMetadata?.ability==='fighting-draw').length,2);
  const undo=run(done,{command:'roster-restart'});assert.deepEqual(undo.state.pokemonRecords,original.state.pokemonRecords);assert.deepEqual(undo.state.players,original.state.players);assert.ok(undo.fightingDrawReplay);
  assert.deepEqual(bonuses(finish(undo)).map(p=>[p.trainerId,p.name]),bonuses(done).map(p=>[p.trainerId,p.name]));
 });
 for(const protection of ['substitute','insurance','guardian','presence'])test('CA02f '+eventId+' '+protection+' settles before allocation and bonus',()=>{
  const original=F.fixture(eventId,{protection});let g=run(original,{command:'advance'});
  if(row(g).pending){assert.equal(bonuses(g).length,0);assert.equal(g.fightingDrawReplay,undefined);const p=row(g).pending;assert.equal(request(g,{command:'roster-protect',playerId:p.playerId,protectedIds:['b0']},'a').ok,false);g=run(g,{command:'roster-protect',playerId:p.playerId,protectedIds:['b0']});}
  while(!row(g).result)g=run(g,F.pick(g));assert.equal(g.state.pokemonRecords.find(p=>p.id==='b0').trainerId,'b');assert.ok(!bonuses(g).some(p=>p.acquisitionMetadata.sourceEventId==='event-roster:b0'));
  const undone=run(g,{command:'roster-restart'});assert.deepEqual(undone.state.pokemonRecords,original.state.pokemonRecords);assert.deepEqual(undone.state.lingeringStatuses,original.state.lingeringStatuses);if(protection==='presence')assert.equal(undone.state.classStateByPlayerId.b.presence,2);
 });
 test('CA02f '+eventId+' suppression, nonfighter and unchanged ownership grant no bonus',()=>{
  for(const mode of ['suppressed','nonfighter','same']){const g=F.fixture(eventId);if(mode==='suppressed')g.state.modifierInstances.push({id:'off',modifierId:'classless-gym',gymKey:'Kanto:G3',status:'active'});if(mode==='nonfighter')g.state.pokemonRecords.forEach(p=>p.name='Abra');
   let done;if(mode==='same'){done=run(g,{command:'advance'},'host',()=>.999);while(!row(done).result){const s=row(done),playerId=s.order[s.choices.length],targetId=s.plan.participants.find(p=>p.ownerId===playerId&&!s.choices.some(c=>c.pokemonId===p.pokemonId)).pokemonId;done=run(done,{command:'cut-pick',playerId,targetId});}}else done=finish(g);
   assert.equal(bonuses(done).length,0);
  }
 });
 test('CA02f '+eventId+' correction checks bonus private teams, later development and payment dependencies',()=>{
  const g=F.fixture(eventId);g.state.modifierInstances.push({id:'bounty',modifierId:'type-bounty',gymKey:'Kanto:G3',status:'active',parameters:{types:['Fighting']}});const done=finish(g);assert.equal(done.state.moneyLedger.filter(r=>r.sourceType==='type-bounty').length,2);
  for(const mutate of [x=>x.serverLockedTeams={slots:[bonuses(x)[0].id]},x=>bonuses(x)[0].effectBuffs.push({id:'later'})]){const changed=structuredClone(done);mutate(changed);const before=structuredClone(changed);assert.equal(request(changed,{command:'roster-restart'}).ok,false);assert.deepEqual(changed,before);}
  const undone=run(done,{command:'roster-restart'});assert.deepEqual(undone.state.players,g.state.players);assert.deepEqual(undone.state.moneyLedger,g.state.moneyLedger);
 });
 test('CA02f '+eventId+' later bonus exhaustion leaves original allocations and random results untouched',()=>{
  const g=F.fixture(eventId);for(const [i,p] of require('../class-fighting-draw').pool(g.state,'b').entries())g.state.pokemonRecords.push({id:'kept-'+i,name:p.name,trainerId:'b',status:'Active',rosterType:'Active'});g.state.pokemonRecords.push({id:'kept-machop',name:'Machop',trainerId:'b',status:'Active',rosterType:'Active'});
  let ready=g,body={command:'advance'};if(eventId==='final-cut'){ready=run(g,body);ready=run(ready,F.pick(ready));body=F.pick(ready);}const before=structuredClone(ready),r=request(ready,body);assert.equal(r.ok,false);assert.match(r.reason,/No eligible Fighting Draw/);assert.deepEqual(ready,before);
 });
}
test('CA02f Final Cut last-pick correction removes all bonuses and restores unclaimed releases',()=>{
 const original=F.fixture('final-cut'),done=finish(original),undone=run(done,{command:'cut-undo'});assert.equal(bonuses(undone).length,0);assert.deepEqual(undone.state.pokemonRecords,original.state.pokemonRecords);assert.equal(row(undone).choices.length,1);assert.deepEqual(bonuses(finish(undone)).map(p=>p.name),bonuses(done).map(p=>p.name));
});

test('CA02f opening saves allow empty revision hydration but retain phase and revision authority',()=>{
 const g=F.fixture('roster-roulette');g.state.phaseState['Kanto:G3'].battlePhase={};
 const next=structuredClone(g.state);Object.assign(next.phaseState['Kanto:G3'].battlePhase,{revisionWindows:[],revisionOperations:[]});
 assert.equal(api.snapshotConflict(g,next),'');assert.deepEqual(g.state.phaseState['Kanto:G3'].battlePhase,{});
 for(const mutate of [s=>s.phaseState['Kanto:G3'].flowState='action',s=>s.currentPhase='action',s=>s.gym=4,s=>s.phaseState['Kanto:G3'].battlePhase.revisionWindows.push({id:'forged'}),s=>s.phaseState['Kanto:G3'].battlePhase.revisionOperations.push({id:'forged'})]){
  const changed=structuredClone(next);mutate(changed);assert.match(api.snapshotConflict(g,changed),/Finish all opening procedures|Begin Gym Start through the weighted opening/);
 }
 const saved=structuredClone(g);saved.state.phaseState['Kanto:G3'].battlePhase.revisionWindows=[{id:'real'}];assert.match(api.snapshotConflict(saved,next),/Finish all opening procedures/);
});

for(const eventId of ['final-cut','roster-roulette'])test(eventId+' · shared Event remains fixed, each recipient controls the subsequent bonus',()=>{
 const initial=F.fixture(eventId),picks=require('../class-bonus-choice');
 for(const p of initial.state.players)p.perks=['Lucky Break'];
 let game=run(initial,{command:'advance'});
 const selected=structuredClone(row(game).selected);
 if(eventId==='final-cut'){
  assert.equal(picks.pending(game.state),undefined);
  for(const p of initial.state.players)assert.ok(require('../perk-lucky-break').availableForPlayer(game.state,p.id));
 }
 if(!row(game).result)game=finish(game);
 assert.equal(bonuses(game).length,0);
 const checked=r=>{assert.ok(r.ok,r.error||r.reason);return JSON.parse(JSON.stringify(r.game));};
 const actor=()=>picks.pending(game.state).actorPlayerId;
 const view=id=>picks.view(game,[id]);
 const first=actor(),other=first==='a'?'b':'a',saved=view(first).name;
 const choose=choice=>{
  const playerId=actor(),input={command:picks.type,stepId:view(playerId).stepId,choice,playerId,expectedVersion:game.version,requestId:'bonus'+ ++seq};
  game=checked(require('../roster-commands').execute(game,playerId,input,'now'));
  assert.ok(require('../roster-commands').execute(game,playerId,input,'later').duplicate);
 };
 assert.equal(view(other),undefined);
 choose('pass');
 assert.equal(actor(),other);assert.equal(bonuses(game)[0].name,saved);
 choose('compare');const extra=view(other).reroll;choose('reroll');
 assert.equal(bonuses(game).find(p=>p.trainerId===other).name,extra);
 assert.equal(request(game,{command:'roster-restart'}).ok,false);
 assert.deepEqual(row(game).selected,selected);
 for(let i=0;i<3;i++)game=checked(require('../undo-commands').execute(game,'host',{command:'undo',requestId:'undo'+ ++seq,
  decisionId:game.undoFoundation.decisions.findLast(d=>d.status==='available').id,expectedVersion:game.version},'now'));
 game=run(game,{command:'roster-restart'});
 assert.deepEqual(game.state.pokemonRecords,initial.state.pokemonRecords);
 game=finish(game);assert.deepEqual(row(game).selected,selected);
 assert.equal(view(first).name,saved);
 choose('pass');choose('compare');assert.equal(view(other).reroll,extra);
});
test('Final Cut · picking your own endangered Pokémon leaves Lucky Break unused',()=>{
 const initial=F.fixture('final-cut');
 for(const p of initial.state.players)p.perks=['Lucky Break'];
 let game=run(initial,{command:'advance'});
 for(const playerId of row(game).order)game=run(game,{command:'cut-pick',playerId,targetId:playerId+'0'});
 assert.equal(require('../class-bonus-choice').pending(game.state),undefined);
 assert.equal(bonuses(game).length,0);
 for(const p of game.state.players)assert.ok(require('../perk-lucky-break').availableForPlayer(game.state,p.id));
});

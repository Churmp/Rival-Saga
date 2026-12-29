'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fixture=require('./class-elemental-fixture'),teams=require('../player-team-commands'),rules=require('../server-team-rules');
const now='2026-12-11T18:00:00Z',command=g=>({command:'submit-team',playerId:'a',buildId:'draft',gymId:'Kanto:G3',requestId:'lock',expectedVersion:g.version});
function checkPassive(g,key,status){
 const before=structuredClone(g);
 const full=require('../private-gameplay-delivery').project(g,'alice').effectStatus;
 const compact=require('../effect-delivery').project(JSON.parse(JSON.stringify(g)),'alice');
 assert.deepEqual(full,compact);
 const row=full.byPlayer.find(p=>p.playerId==='a').rows.find(r=>r.key==='class:'+key);
 assert.equal(row.status,status,row.reason);
 for(const user of ['host','watch']){
   const other=require('../effect-delivery').project(g,user);
   assert.deepEqual(other.byPlayer,[]);
   assert.deepEqual(other.usage,full.usage);
   assert.doesNotMatch(JSON.stringify(other),/lockedSlots|setSnapshot|inventoryIds|pokemonRecordId/);
 }
 assert.deepEqual(g,before);
 return row;
}
for(const secondary of [false,true])for(const [name,ability,move] of [
 ['Engineer','engineer.live-wire','Volt Switch'],
 ['Parasol Lady','parasol-lady.weather-ball-coverage','Weather Ball'],
 ['Firebreather','firebreather.flame-act']
])test(ability+' · frozen assignment and restored Team Lock · secondary '+secondary,()=>{
 const g=fixture(name,1,secondary);
 g.members.push({userId:'watch',role:'spectator'});
 if(move)g.state.teambuilder.buildsByPlayerId.a[0].slots[0].moves=[move];
 checkPassive(g,ability,'passive');
 const frozen=structuredClone(g);
 const source=require('../class-ability-source').forNative(frozen.state,'a',ability);
 require('../class-permafrost').freeze(frozen.state,{playerId:'b',instanceId:'skier',targetId:'a',
   targetInstanceId:source.instanceId,abilityId:ability},'freeze');
 checkPassive(frozen,ability,'blocked');
 const stopped=teams.execute(frozen,'alice',command(frozen),now);
 if(move){
   assert.equal(stopped.ok,false,'Frozen access must not authorize the submitted move');
 }else{
   assert.ok(stopped.ok,stopped.error);
   assert.equal(stopped.game.state.players[0].inventory.length,0);
   assert.ok(!stopped.game.playerTeamReceipts.some(row=>row.type==='flame-act'));
 }
 const result=teams.execute(g,'alice',command(g),now);
 assert.ok(result.ok,result.error);
 if(move){
   checkPassive(result.game,ability,'passive');
   assert.deepEqual(result.game.state.battleTeams['Kanto:G3'].a.lockedSlots[0].setSnapshot.moves,[move]);
 }else assert.equal(result.game.state.players[0].inventory.length,1);
});
for(const secondary of [false,true])test('Live Wire '+secondary+': shared legal move access, private Team Lock, retry, source loss and recovery',()=>{
 const g=fixture('Engineer',1,secondary),s=g.state,before=structuredClone(g);
 const opts=state=>rules.createAccess(state).legalMoveOptionsForPokemon(state.pokemonRecords[0],state.players[0]);
 assert.equal(opts(s).find(m=>m.name==='Volt Switch')?.sourceLabel,'Live Wire');assert.deepEqual(g,before);
 const r=teams.execute(g,'alice',command(g),now);assert.equal(r.ok,true,r.error);assert.deepEqual(g,before);
 const saved=JSON.parse(JSON.stringify(r.game));assert.deepEqual(saved.state.battleTeams['Kanto:G3'].a.lockedSlots[0].setSnapshot.moves,['Volt Switch']);
 assert.equal(teams.execute(saved,'alice',command(g),now).duplicate,true);assert.doesNotMatch(JSON.stringify(require('../player-delivery').project(saved,'host')),/Volt Switch/);
 const suppressed=structuredClone(g);suppressed.state.lingeringStatuses=[{id:'cold',type:'cold-wave-suppression',status:'active',series:'Kanto',gym:3,targetPlayerId:'a',payload:{suppressedSystem:'class'}}];
 suppressed.state.lingeringStatuses[0].payload.suppressedClassInstanceId=require('../class-ability-source').forClass(s,'a','Engineer').instanceId;
 assert.ok(!opts(suppressed.state).some(m=>m.name==='Volt Switch'));assert.equal(teams.execute(suppressed,'alice',command(suppressed),now).ok,false);
 const lost=structuredClone(g);if(secondary)lost.state.modifierInstances[0].status='expired';else lost.state.players[0].trainerClass='Sage';
 assert.ok(!opts(lost.state).some(m=>m.name==='Volt Switch'));
 lost.state=structuredClone(s);assert.ok(opts(lost.state).some(m=>m.name==='Volt Switch'),'Restoring source restores access without permanent grants');
 const rival=structuredClone(s);rival.pokemonRecords[0].trainerId='other';assert.ok(!opts(rival).some(m=>m.name==='Volt Switch'));
 assert.equal(s.players[0].inventory.length,0);assert.ok(!s.pokemonRecords[0].customMoves);
});
for(const secondary of [false,true])for(const count of [0,1,2,3])test('Flame Act '+secondary+' / '+count+': once-only canonical Tokens at authoritative Team Lock',()=>{
 const g=fixture('Firebreather',count,secondary),before=structuredClone(g),c=command(g);
 assert.equal(teams.execute(g,'host',c,now).status,403);
 const r=teams.execute(g,'alice',c,now);assert.equal(r.ok,true,r.error);assert.deepEqual(g,before);const saved=JSON.parse(JSON.stringify(r.game));
 const expected=count>=3?3:count?1:0,items=saved.state.players[0].inventory;assert.equal(items.length,expected);
 const result=checkPassive(saved,'firebreather.flame-act','passive');
 assert.match(result.reason,expected?new RegExp('awarded '+expected+' Flame Orb Curse'):/No Fire or Fighting/);
 const spent=structuredClone(saved);
 spent.state.players[0].inventory=[];
 assert.deepEqual(checkPassive(spent,'firebreather.flame-act','passive'),result);
 spent.state.gym++;
 if(secondary)assert.doesNotMatch(JSON.stringify(require('../effect-delivery').project(spent,'alice')),/firebreather.flame-act/);
 else assert.doesNotMatch(checkPassive(spent,'firebreather.flame-act','passive').reason,/awarded|qualified/);
 assert.ok(items.every(i=>i.catalogId==='flame-curse'&&i.tokenDefinitionId==='flame-curse'&&i.sourceType==='class-flame-act'));
 assert.equal(saved.playerTeamReceipts.find(r=>r.type==='flame-act').classSourceKind,secondary?'secondary':'primary');
 assert.equal(teams.execute(saved,'alice',c,now).duplicate,true);
 assert.equal(require('../class-flame-act').grant(saved,'a',now),null);assert.equal(items.length,expected);
 assert.equal(saved.state.phaseState['Kanto:G3'].battlePhase.substep,'sabotage');assert.equal(saved.state.interactionEvents.length,0);
 const forged=structuredClone(saved.state);forged.battleTeams['Kanto:G3'].a.locked=false;assert.ok(teams.snapshotConflict(saved,forged),'Team Lock cannot be undone through client state');
 saved.state.players[0].trainerClass='Sage';assert.equal(saved.state.players[0].inventory.length,expected,'Resolved Token grants survive Class loss');
});
test('Flame Act counts a dual Fire and Fighting member only once and ignores Tera',()=>{
 const g=fixture('Firebreather',2);
 g.state.pokemonRecords[0].name='Combusken';
 const locked=teams.execute(g,'alice',command(g),now);
 assert.ok(locked.ok,locked.error);
 assert.equal(locked.game.state.players[0].inventory.length,1);
 const other=fixture('Firebreather',0);
 other.state.teambuilder.buildsByPlayerId.a[0].slots[0].teraType='Fire';
 const result=teams.execute(other,'alice',command(other),now);
 assert.ok(result.ok,result.error);
 assert.equal(result.game.state.players[0].inventory.length,0);
});
test('Flame Act suppression awards nothing; failed team validation grants nothing',()=>{
 for(const mode of ['suppressed','invalid']){
  const g=fixture('Firebreather',3);if(mode==='suppressed')g.state.lingeringStatuses=[{id:'cold',type:'cold-wave-suppression',status:'active',series:'Kanto',gym:3,targetPlayerId:'a',payload:{suppressedSystem:'class'}}];
  else g.state.teambuilder.buildsByPlayerId.a[0].slots[0].moves=['Nonexistent Move'];
  const before=structuredClone(g),r=teams.execute(g,'alice',command(g),now);assert.deepEqual(g,before);
  if(mode==='suppressed'){assert.equal(r.ok,true,r.error);assert.equal(r.game.state.players[0].inventory.length,0);}else assert.equal(r.ok,false);
 }
});
test('Flame Act set repair cannot grant another reward',()=>{
 const g=fixture('Firebreather',1),locked=teams.execute(g,'alice',command(g),now).game;
 const meta=locked.state.phaseState['Kanto:G3'].battlePhase;meta.revisionWindows=[{id:'repair',status:'open',revisionType:'sabotageSetRevision',affectedPlayerId:'a',affectedPokemonRecordId:'mon0',scopeBaseline:{teamPokemonRecordIds:['mon0'],badgeAssignments:[0],unrelatedSlots:[]}}];
 const r=teams.execute(locked,'alice',{...command(locked),command:'confirm-revision',windowId:'repair',requestId:'repair'},now);assert.equal(r.ok,true,r.error);assert.equal(r.game.state.players[0].inventory.length,1);
});

test('Late Registration awards from its first locked pool and final-six selection does not award again',()=>{
 const f=require('./format-team-test-fixture');let g=f.fixture();
 g.state.players[0].trainerClass='Firebreather';g.state.players[0].trainerClassInstanceId='fire';
 let r=teams.execute(g,'a',f.command(g,'a'),now);assert.equal(r.ok,true,r.error);g=r.game;
 assert.equal(g.state.players[0].inventory.length,1);
 r=require('../battle-preparation-commands').reveal(g,{userId:'host'},{command:'reveal-preview',gymId:'Kanto:G2',requestId:'preview',expectedVersion:g.version},now);assert.equal(r.ok,true,r.error);g=r.game;
 for(const id of ['a','b','c']){r=teams.execute(g,id,f.command(g,id,'format-party',id==='a'?{pokemonIds:['a0','a2','a3','a4','a6','a7']}:{}),now);assert.equal(r.ok,true,r.error);g=r.game;}
 assert.equal(g.state.players[0].inventory.length,1);assert.equal(g.playerTeamReceipts.filter(r=>r.type==='flame-act').length,1);
});

for(const protect of [false,true])test('Flame Act Token uses ordinary Curse resolution, Presence and exact whole-use refund: '+protect,()=>{
 const award=teams.execute(fixture('Firebreather'), 'alice',command(fixture('Firebreather')),now).game.state.players[0].inventory[0];
 const F=require('./referee-response-fixture');let g=F.undeclaredFixture();
 g.members=[{userId:'host',role:'owner'},{userId:'bob',role:'player'}];
 const e=g.state.interactionEvents[0],spent=g.state.tokenConsumptions[0];
 Object.assign(e.payload,{tokenId:'flame-curse',tokenName:'Flame Orb',consumedTokenId:award.id,targetPokemonId:'abra',targetPlayerId:'b'});
 Object.assign(spent,{tokenId:award.id,tokenDefinitionId:'flame-curse',tokenName:'Flame Orb',inventoryItem:structuredClone(award)});
 if(protect){Object.assign(g.state.players[1],{siteUserId:'bob',trainerClass:'Ace Trainer',trainerClassInstanceId:'ace'});g.state.classStateByPlayerId={b:{className:'Ace Trainer',instanceId:'ace',presence:2,presenceGymKey:'Kanto:G1'}};}
 const before=structuredClone(g.state.lingeringStatuses);g=F.passAll(g);
 let r=require('../referee-resolution-command').apply(g,{activityId:'root',promptId:'event:root',playerId:'a',requestId:'resolve',expectedVersion:g.version},now);assert.equal(r.ok,true,r.error);
 if(protect){assert.equal(r.resolution.result,'presenceChoice');const saved=JSON.parse(JSON.stringify(r.game));r=require('../class-presence-choice').execute(saved,'bob',{activityId:'root',playerId:'b',protect:true,pokemonIds:['abra'],requestId:'protect',expectedVersion:saved.version},now);assert.equal(r.ok,true,r.error);assert.equal(r.game.state.classStateByPlayerId.b.presence,1);}
 else assert.equal(r.resolution.result,'resolved',r.resolution.reason);
 const saved=JSON.parse(JSON.stringify(r.game)),u=require('../referee-resolution-undo'),d=saved.undoFoundation.decisions.at(-1);
 assert.equal(u.reason(saved,d),'');u.reverse(saved,d,{wholeUse:true});
 assert.deepEqual(saved.state.players[0].inventory.find(i=>i.id===award.id),award);
 assert.deepEqual(saved.state.lingeringStatuses,before);if(protect)assert.equal(saved.state.classStateByPlayerId.b.presence,2);
});

test('HTTP Live Wire and Flame Act persist once, reject forged locks, and preserve private sets',async()=>{
 const {startTemporaryServer,stopTemporaryServer}=require('./token-controller-test-fixture');
 const server=await startTemporaryServer('class-b-elemental');try{
  const req=async(path,body,cookie='',method=body?'POST':'GET')=>{const r=await fetch(server.baseUrl+path,{method,headers:{'content-type':'application/json',cookie},body:body?JSON.stringify(body):undefined});return {status:r.status,body:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]||''};};
  const alice=await req('/api/users',{loginId:'alice',displayName:'Alice',password:'team-password',createOnly:true});
  for(const name of ['Engineer','Firebreather']){
   const id=name.toLowerCase(),created=await req('/api/games',{id},alice.cookie);
   assert.equal(created.status,201,JSON.stringify(created.body));
   const store=require('../game-record-store').createStore(),file=require('node:path').join(server.dataDir,'games',id+'.json'),record=store.read(file);
   record.state=fixture.readyParty(name,3);store.write(file,record);
   const view=await req(`/api/games/${id}/player-view`,null,alice.cookie),c={...command({version:view.body.version})};
   const r=await req(`/api/games/${id}/player-teams`,c,alice.cookie);assert.equal(r.status,200,JSON.stringify(r.body));
   assert.equal((await req(`/api/games/${id}/player-teams`,c,alice.cookie)).body.duplicate,true);
   const saved=await req(`/api/games/${id}/state`,null,alice.cookie),s=saved.body.state;
   if(name==='Engineer'){assert.deepEqual(s.battleTeams['Kanto:G3'].a.lockedSlots[0].setSnapshot.moves,['Volt Switch']);assert.doesNotMatch(JSON.stringify((await req(`/api/games/${id}/player-view`)).body),/Volt Switch/);}
   else{
    assert.equal(s.players[0].inventory.length,3);assert.equal(s.log.filter(e=>e.type==='class-flame-act').length,1);
    const forged=structuredClone(s);forged.players[0].inventory=[];
    assert.equal((await req(`/api/games/${id}/state`,{state:forged,expectedVersion:r.body.view.version},alice.cookie,'PUT')).status,409,'Client snapshots cannot erase automatic Class awards');
   }
   s.battleTeams['Kanto:G3'].a.locked=false;
   assert.equal((await req(`/api/games/${id}/state`,{state:s,expectedVersion:r.body.view.version},alice.cookie,'PUT')).status,409);
  }
 }finally{await stopTemporaryServer(server);}
});

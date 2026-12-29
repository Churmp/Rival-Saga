'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),F=require('./fighting-draw-class-fixture'),R=require('../rebrand-acquisition');
const reload=g=>JSON.parse(JSON.stringify(g)),bonuses=g=>g.state.pokemonRecords.filter(p=>p.acquisitionMetadata?.ability==='fighting-draw');
function choose(g,species='machop',request='choose'){const before=structuredClone(g),body=F.command(g,species,request),r=R.execute(g,'target',body,'now');assert.equal(r.ok,true,r.error);assert.deepEqual(g,before);const saved=reload(r.game);assert.equal(R.execute(saved,'target',body,'later').duplicate,true);return saved;}
for(const name of ['Youngster','Veteran']){
 test('CA02e '+name+' copied Blackbelt grants one canonical bonus and source undo retains it',()=>{
  const g=F.fixture(name),done=choose(g),parent=done.state.pokemonRecords.find(p=>p.name==='Machop'&&p.acquisitionMetadata.ability!=='fighting-draw'),bonus=bonuses(done)[0];
  assert.equal(done.state.pokemonRecords.length,2);assert.equal(bonuses(done).length,1);assert.equal(bonus.acquisitionMetadata.classSourceKind,'secondary');assert.notEqual(parent.id,bonus.id);
  const owned=done.state.classStateByPlayerId.b;assert.equal(name==='Youngster'?owned.partnerPokemonId:owned.bestFriendPokemonId,parent.id);
  assert.ok(done.state.log[0].item.includes('Fighting Draw'));assert.equal(done.state.pokemonLog.filter(p=>p.pokemonId===bonus.id).length,1);
  const d=done.rebrandUndo.at(-1);assert.equal(R.reason(done,d),'');const undone=R.reverse(done,d.id);assert.deepEqual(undone.state,g.state);assert.ok(undone.fightingDrawReplay);
  assert.equal(bonuses(choose(undone,'machop','replay'))[0].name,bonus.name);
  assert.ok(require('pokemon-showdown').Dex.species.get(bonus.name).types.includes('Fighting'));const forms=require('../team-form-rules');assert.ok(forms.tierIndex(bonus.gameCornerMetadata.battleTierLabel)<=forms.tierIndex(forms.gymNaturalTier(done.state)));
 });
 for(const mode of ['no-copy','expired','suppressed','nonfighter'])test('CA02e '+name+' '+mode+' does not add a bonus',()=>{
  const g=F.fixture(name,{secondary:mode!=='no-copy'});if(mode==='expired')g.state.doubleMajor.gymKey='Kanto:G2';if(mode==='suppressed')g.state.modifierInstances.push({id:'off',modifierId:'classless-gym',gymKey:'Kanto:G3',status:'active'});
  assert.equal(bonuses(choose(g,mode==='nonfighter'?'abra':'machop')).length,0);
 });
 test('CA02e '+name+' rejects wrong owner, stale, forged source and illegal species without mutation',()=>{
  const g=F.fixture(name),before=structuredClone(g),body=F.command(g);
  assert.equal(R.execute(g,'actor',body).status,403);assert.equal(R.execute(g,'',body).status,401);
  for(const change of [{expectedVersion:0},{speciesId:'invalid'},{sessionId:'forged'},{pokemonIds:['invented'],speciesId:'invalid'}])assert.equal(R.execute(g,'target',{...body,...change}).ok,false);
  assert.deepEqual(g,before);
 });
 test('CA02e '+name+' exhausted pool rolls back parent, bonus, payments and private cache',()=>{
  const g=F.fixture(name);g.state.pokemonRecords=require('../class-fighting-draw').pool(g.state,'b').map((p,i)=>({id:'owned-'+i,name:p.name,trainerId:'b',status:'Active',rosterType:'Active'}));
  const before=structuredClone(g),r=R.execute(g,'target',F.command(g),'now');assert.equal(r.ok,false);assert.match(r.error,/No eligible Fighting Draw/);assert.deepEqual(g,before);
 });
 test('CA02e '+name+' source undo blocks private parent and bonus selections and later development',()=>{
  const done=choose(F.fixture(name)),d=done.rebrandUndo.at(-1);
  for(const p of done.state.pokemonRecords){const g=structuredClone(done);g.serverLockedTeams={slots:[p.id]};assert.match(R.reason(g,d),/team selections/);assert.throws(()=>R.reverse(g,d.id));}
  const g=structuredClone(done);bonuses(g)[0].effectBuffs.push({id:'later',type:'levelBonus',amount:1});assert.match(R.reason(g,d),/later changes/);
 });
 test('CA02e '+name+' preserves acquisition payment chain and refunds once',()=>{
  const g=F.fixture(name);g.state.modifierInstances.push({id:'bounty',modifierId:'type-bounty',gymKey:'Kanto:G3',status:'active',parameters:{types:['Fighting']}});
  const done=choose(g),d=done.rebrandUndo.at(-1);assert.ok(done.state.moneyLedger.some(p=>p.sourceType==='type-bounty'));assert.equal(R.reason(done,d),'');const undone=R.reverse(done,d.id);
  assert.deepEqual(undone.state.players,g.state.players);assert.deepEqual(undone.state.moneyLedger,g.state.moneyLedger);assert.throws(()=>R.reverse(undone,d.id));
 });
}
test('CA02e Partner retains unrestricted high-tier acquisition while bonus uses natural tier',()=>{
 const g=F.fixture('Youngster');g.state.players.find(p=>p.id==='b').badgePoints=0;const identity=require('../pokemon-identity');const p=require('../class-partner-acquisition').options().find(p=>p.tier==='Master Elite'&&require('pokemon-showdown').Dex.species.get(identity.normalizePokemonApiName(p.name)).types.includes('Fighting'));assert.ok(p);
 g.state.lingeringStatuses.push({id:'ban',type:'ban',speciesName:p.name,status:'active'},{id:'restrict',type:'restrict',speciesName:p.name,status:'active'});const done=choose(g,p.id);assert.ok(done.state.pokemonRecords.some(q=>q.name===p.name));assert.equal(bonuses(done).length,1);assert.deepEqual(done.state.lingeringStatuses,g.state.lingeringStatuses);
});
test('CA02e Best Friend cannot bypass its Great-tier acquisition ceiling',()=>{
 const g=F.fixture('Veteran'),p=require('../class-partner-acquisition').options().find(p=>p.tier==='Master Elite'),before=structuredClone(g),r=R.execute(g,'target',F.command(g,p.id),'now');assert.equal(r.ok,false);assert.deepEqual(g,before);
});
for(const name of ['Youngster','Veteran'])test('CA02e '+name+' navigation and empty revision hydration preserve undo but real gameplay blocks it',()=>{
 const done=choose(F.fixture(name)),d=done.rebrandUndo.at(-1),g=structuredClone(done);
 Object.assign(g.state,{liveRefereeCollapsed:false,activeTab:'log',activityLogCollapsed:false,activityLogFilters:{search:'Fighting Draw'},opponentDrawer:{playerId:'a'}});
 g.state.phaseState['Kanto:G3'].battlePhase={revisionWindows:[],revisionOperations:[]};
 // Hydration fills fields on an existing battlePhase record, not a new phase.
 d.after.state.phaseState['Kanto:G3'].battlePhase={};g.rebrandUndo.find(r=>r.id===d.id).after.state.phaseState['Kanto:G3'].battlePhase={};
 assert.equal(R.reason(g,d),'');const undone=R.reverse(g,d.id);assert.equal(undone.state.activeTab,'log');assert.deepEqual(undone.state.activityLogFilters,g.state.activityLogFilters);
 for(const mutate of [s=>s.players[1].balance++,s=>s.phaseState['Kanto:G3'].battlePhase.revisionWindows.push({id:'real'}),s=>s.gym++,s=>s.players[1].inventory.push({id:'new',name:'Rare Candy'})]){const changed=structuredClone(g);mutate(changed.state);assert.ok(R.reason(changed,d));}
});

for(const name of ['Youngster','Veteran'])test(name+' recipient may compare a Fighting Draw without changing the selected Class Pokémon',()=>{
 const parent=F.fixture(name),picks=require('../class-bonus-choice');
 parent.state.players[1].perks=['Lucky Break'];
 let g=choose(parent);
 const first=picks.view(g,['b']);
 assert.ok(first);
 assert.equal(picks.view(g,['a']),undefined);
 assert.equal(bonuses(g).length,0);
 for(const choice of ['compare','original']){
   const body={command:picks.type,choice,stepId:picks.view(g,['b']).stepId,playerId:'b',requestId:choice,expectedVersion:g.version};
   const r=require('../roster-commands').execute(g,'target',body,'later');
   assert.ok(r.ok,r.error);g=reload(r.game);
 }
 assert.equal(bonuses(g)[0].name,first.name);
 assert.ok(g.state.pokemonLog.some(l=>l.pokemonId===bonuses(g)[0].id));
 for(let i=0;i<3;i++){
   const d=g.undoFoundation.decisions.findLast(d=>d.status==='available');
   const r=require('../undo-commands').execute(g,'actor',{command:'undo',decisionId:d.id,requestId:'undo-'+i,expectedVersion:g.version},'later');
   assert.ok(r.ok,r.error);g=reload(r.game);
 }
 assert.deepEqual(g.state.pokemonRecords,parent.state.pokemonRecords);
 assert.equal(picks.view(choose(g,'machop','again'),['b']).name,first.name);
});

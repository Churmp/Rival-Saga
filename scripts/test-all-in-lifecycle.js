'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const A=require('../victory-road-all-in'),E=require('../token-control-effects');
function fixture(){return {series:'Kanto',gym:9,seriesOrder:['Kanto','Johto'],players:[{id:'a',badgePoints:20},{id:'b',badgePoints:20}],pokemonRecords:[{id:'p',name:'Pikachu',trainerId:'a',status:'Active',rosterType:'Active',effectBuffs:[{id:'permanent',type:'levelBonus',amount:5,duration:'permanent'}]}],lingeringStatuses:[{id:'all',type:'arena-trap',status:'active',sourceType:'victory-road',actorPlayerId:'a',targetPlayerId:'a',targetPokemonId:'p',applicationScope:'rosterInstance',affectedRosterInstanceIds:['p'],series:'Kanto',gym:9,persistsAcrossSeries:true,payload:{allIn:true,startsAfterGyms:1,coveredGyms:4,completedGymKeys:[],forcedTeamMember:true,mustBeBrought:true,curseImmune:true}}],gymResults:[]};}
for(const count of [2,4])test('All In counts '+count+' finalized Gyms across Series, not openings or duplicate results',()=>{
 let s=fixture();s.lingeringStatuses[0].payload.coveredGyms=count;
 s.gymResults=[{series:'Kanto',gym:9,finalizedAt:'award'},{series:'Johto',gym:9,undone:true,finalizedAt:'undone'},{series:'Johto',gym:8}];
 s={...s,series:'Johto',gym:1};assert.deepEqual(A.settle(s,'open').patch.changes,[]);
 for(let gym=1;gym<=count;gym++){
  s.gym=gym;s.gymResults.push({series:'Johto',gym,finalizedAt:'done'},{series:'Johto',gym,finalizedAt:'duplicate'});
  const before=structuredClone(s),r=A.settle(s,'done');assert.deepEqual(s,before);
  assert.equal(r.state.lingeringStatuses[0].payload.completedGymKeys.length,gym);
  assert.equal(r.state.lingeringStatuses[0].status,gym===count?'expired':'active');
  assert.deepEqual(A.reverse(JSON.parse(JSON.stringify(r.state)),JSON.parse(JSON.stringify(r.patch))),before);
  assert.deepEqual(A.settle(r.state,'retry').patch.changes,[]);s=r.state;
 }
 assert.equal(s.pokemonRecords[0].effectBuffs[0].amount,5);
});
test('All In starts next Gym, survives ordinary Arena Trap expiry, and follows actual current holder',()=>{
 const s=fixture(),status=s.lingeringStatuses[0];
 assert.equal(E.statusIsActive(status,{series:'Kanto',gym:9,seriesOrder:s.seriesOrder}),false);
 s.series='Johto';s.gym=1;
 assert.deepEqual(E.forcedTeamRequirements(s,'a').rosterInstanceIds,['p']);
 E.expireArenaTrapsAtBattleEnd(s,{series:s.series,gym:s.gym,now:'done'});assert.equal(status.status,'active');
 s.pokemonRecords[0].trainerId='b';
 assert.deepEqual(E.forcedTeamRequirements(s,'a').rosterInstanceIds,[]);
 assert.deepEqual(E.forcedTeamRequirements(s,'b').rosterInstanceIds,['p']);
 assert.ok(E.opposingTeamLockReason(s,'b','a'));
 assert.equal(require('../arena-trap-save-guard').active(s,'b')[0].targetPlayerId,'b');
 s.pokemonRecords[0].status='Released';assert.deepEqual(E.forcedTeamRequirements(s,'b').rosterInstanceIds,[]);
});
test('Transferred All In respects an existing opposing slot; pending trap reserves no second slot',()=>{
 const s=fixture();s.series='Johto';s.gym=1;s.pokemonRecords[0].trainerId='b';
 s.pokemonRecords.push({id:'other',name:'Abra',trainerId:'b',status:'Active',rosterType:'Active'});
 s.lingeringStatuses.push({...s.lingeringStatuses[0],id:'ordinary',targetPlayerId:'b',targetPokemonId:'other',affectedRosterInstanceIds:['other'],series:'Johto',gym:1,payload:{mustBeBrought:true}});
 assert.deepEqual(E.forcedTeamRequirements(s,'b').rosterInstanceIds,['other']);
});
test('All In correction refuses changed statuses and never recreates unavailable Pokémon',()=>{
 const s=fixture();s.pokemonRecords=[];s.gymResults=[{series:'Johto',gym:1,finalizedAt:'done'}];
 const r=A.settle(s,'done');assert.deepEqual(r.state.pokemonRecords,[]);
 r.state.lingeringStatuses[0].payload.curseImmune=false;assert.match(A.reason(r.state,r.patch),/later/);assert.throws(()=>A.reverse(r.state,r.patch),/later/);
});
test('All In preserves status through Series cleanup without granting roster preservation',()=>{
 const g=require('./series-transition-fixture')();g.state.lingeringStatuses=fixture().lingeringStatuses;
 const keep=g.state.pokemonRecords.find(p=>p.id==='keep');
 for(const id of ['second','third'])g.state.pokemonRecords.push({...structuredClone(keep),id});
 g.state.seriesCarryoverChoices.Kanto.a.pokemonIds=['keep','second','third'];
 g.state.lingeringStatuses[0].targetPokemonId='out';g.state.lingeringStatuses[0].affectedRosterInstanceIds=['out'];
 const preview=require('../series-transition-preview').preview(g,'Johto');
 assert.ok(!preview.blockers.some(x=>x.includes('lingering')));
 assert.ok(preview.trainers[0].archiveIds.includes('out'));
 assert.ok(!preview.trainers[0].preserveIds.includes('out'));
});
test('Customization validates owned approved traits, persists each equally weighted consequence and guards replay',()=>{
 const g={state:fixture()};g.state.lingeringStatuses=[];
 const row=A.candidates(g.state,'a')[0];assert.ok(row);
 const choice={pokemonId:row.pokemonId,move:row.moves[0],ability:row.abilities[0]},roll={id:'roll',gateId:'risk',sliceId:'all-in',sliceAcceptedAt:'now',riskMode:'reward',playerId:'a'};
 const before=structuredClone(g);
 for(let index=0;index<6;index++){
  const r=A.prepare(g,roll,[choice],'now',{random:()=>(index+.5)/6});
  assert.equal(r.record.outcome,A.outcomes[index]);assert.deepEqual(g,before);
  assert.equal(r.state.pokemonRecords[0].effectBuffs.length,4);
  assert.deepEqual(A.reverse(r.state,r.record),g.state);
  const loaded=JSON.parse(JSON.stringify(r.record));
  assert.equal(A.prepare(g,roll,[choice],'later',{replay:loaded,random:()=>{throw Error('Do not redraw');}}).record.outcome,r.record.outcome);
  assert.throws(()=>A.prepare({state:r.state},roll,[choice],'duplicate'),/eligible|committed/);
 }
 assert.throws(()=>A.prepare(g,roll,[{...choice,ability:'forged'}],'now'),/approved/);
 assert.throws(()=>A.prepare(g,{...roll,playerId:'b'},[choice],'now'),/owned/);
 assert.throws(()=>A.prepare(g,roll,[choice],'now',{replay:{choice:{...choice,move:'different'},outcome:'repo'}}),/original/);
 assert.throws(()=>A.prepare(g,roll,[choice],'now',{random:()=>1}),/Invalid/);
});

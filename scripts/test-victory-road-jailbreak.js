'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),J=require('../victory-road-jailbreak');
function fixture(){return {series:'Kanto',gym:3,globalPokemonRules:{abra:{name:'Abra',status:'Banned'},mew:{name:'Mew',status:'Banned'}},lingeringStatuses:[{id:'ban',type:'ban',targetPokemonName:'Abra',applicationScope:'globalSpecies',status:'active',series:'Kanto',gym:1},{id:'restrict',type:'restrict',targetPokemonName:'Abra',applicationScope:'globalSpecies',status:'active',series:'Kanto',gym:3,durationGyms:2}],banlistHistory:[]};}
test('Jailbreak lists distinct current Ban species across legacy and structured records',()=>{
 const s=fixture(),before=structuredClone(s);assert.deepEqual(J.bannedSpecies(s).map(r=>r.name),['Abra','Mew']);assert.deepEqual(s,before);
});
test('Jailbreak non-Token Unban removes corresponding Ban records without Restrict cleanup or re-Ban protection',()=>{
 const s=fixture(),restrict=structuredClone(s.lingeringStatuses[1]);J.unban(s,['Abra'],'reward','now');assert.equal(s.globalPokemonRules.abra.status,'Unbanned');assert.equal(s.globalPokemonRules.mew.status,'Banned');assert.equal(s.lingeringStatuses[0].status,'removed');assert.deepEqual(s.lingeringStatuses[1],restrict);assert.equal(s.lingeringStatuses.length,2);assert.equal(s.banlistHistory[0].sourceEffectId,'reward');
});
test('Invalid or repeated Unban selections fail before any mutation',()=>{
 for(const choices of [['Abra','Abra'],['Abra','Pikachu']]){const s=fixture(),before=structuredClone(s);assert.throws(()=>J.unban(s,choices,'reward','now'),/currently Banned/);assert.deepEqual(s,before);}
});
test('Structured-only Ban gains a non-protective Unbanned rule and undo restores its absence',()=>{
 const s=fixture();delete s.globalPokemonRules.abra;delete s.globalPokemonRules.mew;
 const r=J.apply({state:s},{id:'only-status',playerId:'a',sliceAcceptedAt:'yes'},[{speciesName:'Abra'}],'now');assert.equal(r.state.globalPokemonRules.abra.status,'Unbanned');assert.equal(r.state.lingeringStatuses.some(s=>s.type==='unban-protection'),false);assert.deepEqual(J.reverse(r.state,r.patch).globalPokemonRules,{});
});
test('Authoritative Jailbreak claim handles zero, one and two Unbans with ownership, retries, reload, guards and undo',()=>{
 for(const n of [0,1,3]){
  const g=rewardFixture('jailbreak');g.state.globalPokemonRules=Object.fromEntries(['Abra','Mew','Pikachu'].slice(0,n).map(name=>[name.toLowerCase(),{name,status:'Banned'}]));
  const choices=J.bannedSpecies(g.state).slice(0,2).map(p=>({speciesName:p.name})),c=command(g,'claim',choices);assert.equal(R.execute(g,'stranger',c,'now').ok,false);
  const r=R.execute(g,'alice',c,'now');assert.equal(r.ok,true,r.reason);assert.equal(R.execute(r.game,'alice',c,'later').duplicate,true);assert.match(r.game.state.log[0].item,/Jailbreak/);
  const saved=JSON.parse(JSON.stringify(r.game));assert.equal(saved.state.lingeringStatuses.filter(s=>s.type==='victory-road-jailbreak').length,1);assert.equal(J.bannedSpecies(saved.state).length,Math.max(0,n-2));
  const forged=structuredClone(saved.state);forged.lingeringStatuses=[];assert.ok(R.snapshotConflict(saved,forged));
  const u=R.execute(saved,'host',command(saved,'undo-reward'),'later');assert.equal(u.ok,true,u.reason);assert.deepEqual(u.game.state.globalPokemonRules,g.state.globalPokemonRules);assert.equal(u.game.state.lingeringStatuses.length,0);
  if(n){saved.state.globalPokemonRules[choices[0].speciesName.toLowerCase()].status='Banned';assert.equal(R.execute(saved,'host',command(saved,'undo-reward'),'later').ok,false);}
 }
});
test('Existing and new Restricts stay active for others and resume after the next Gym; exemption follows current Trainer',()=>{
 let s={...fixture(),players:[{id:'a'},{id:'b'}],pokemonRecords:[{id:'one',name:'Abra',trainerId:'a'},{id:'two',name:'Abra',trainerId:'b'}]};s.lingeringStatuses[1].durationGyms=8;
 s=J.apply({state:s},{id:'reward',playerId:'a',sliceAcceptedAt:'yes'},[{speciesName:'Abra'},{speciesName:'Mew'}],'now').state;
 for(const gym of [3,4]){s.gym=gym;assert.equal(E.battleLegality(s,s.pokemonRecords[0],'Abra',{series:'Kanto',gym}).legal,true);assert.equal(E.battleLegality(s,s.pokemonRecords[1],'Abra',{series:'Kanto',gym}).legal,false);}
 E.createInstanceRestriction(s,{selectedRosterInstanceIds:['one'],durationGyms:8},{series:'Kanto',gym:4,makeId:()=> 'new'});assert.equal(E.battleLegality(s,s.pokemonRecords[0],'Abra',{series:'Kanto',gym:4}).legal,true);
 s.pokemonRecords[0].trainerId='b';assert.equal(E.pokemonHasRestrictImmunity(s,s.pokemonRecords[0]),false);s.pokemonRecords[0].trainerId='a';s.gym=5;assert.equal(E.battleLegality(s,s.pokemonRecords[0],'Abra',{series:'Kanto',gym:5}).legal,false);assert.equal(s.lingeringStatuses.find(s=>s.id==='restrict').status,'active');
});
test('Actual server team submission permits protected legacy/structured Restricts and rejects them after expiry',()=>{
 for(const structured of [false,true])for(const protectedNow of [false,true]){
  let g=teamFixture();g.state.globalPokemonRules={gible:{name:'Gible',status:'Restricted',lastSeries:'Kanto',lastGym:1,durationGyms:8}};
  if(structured)g.state.lingeringStatuses=[{id:'restrict',type:'restrict',status:'active',targetPokemonName:'Gible',applicationScope:'globalSpecies',series:'Kanto',gym:1,durationGyms:8}];
  g.state=J.apply(g,{id:'reward',playerId:'a',sliceAcceptedAt:'yes'},[],'now').state;
  if(!protectedNow){g.state.gym=3;g.state.phaseState={'Kanto:G3':{currentPhase:'battle',battlePhase:{substep:'teamPreparation'}}};g.state.teambuilder.buildsByPlayerId.a[0].gym=3;}
  const result=require('../player-team-commands').execute(g,'alice',{command:'submit-team',playerId:'a',buildId:'draft',gymId:'Kanto:G'+g.state.gym,requestId:'submit',expectedVersion:1},'2026-11-25T20:00:00Z');assert.equal(result.ok,protectedNow,result.error);if(!protectedNow)assert.match(result.error,/restricted|unavailable/i);
 }
});
test('Gym 9 Jailbreak carries through actual Series transition and expires after the next Gym',()=>{
 const g=require('./series-transition-fixture')();g.state=J.apply(g,{id:'carry',playerId:'a',sliceAcceptedAt:'yes'},[],'now').state;
 const r=require('../series-transition-commands').execute(g,'host',{command:'finalize-series',nextSeries:'Hoenn',requestId:'carry',expectedVersion:g.version},'later');assert.equal(r.ok,true,r.error);const p=r.game.state.pokemonRecords.find(p=>p.id==='keep');assert.equal(E.pokemonHasRestrictImmunity(r.game.state,p),true);assert.equal(require('../server-team-rules').createValidationContext(r.game.state).teambuilderRuleContextForPokemon(p).restrictImmune,true);r.game.state.gym=2;assert.equal(E.pokemonHasRestrictImmunity(r.game.state,p),false);
});

const L=require('../victory-road-ledger'),R=require('../victory-road-rewards'),E=require('../token-control-effects');
function rewardFixture(sliceId){
 const g={version:1,members:[{userId:'host',role:'owner'}],state:{series:'Kanto',gym:2,players:[{id:'a',name:'A',siteUserId:'alice',inventory:[],balance:0}],pokemonRecords:[{id:'one',name:'Abra',naturalTier:'Safari',trainerId:'a',status:'Active',rosterType:'Active',effectBuffs:[]},{id:'other',name:'Abra',trainerId:'b',status:'Active',rosterType:'Active'}],lingeringStatuses:[],phaseState:{'Kanto:G2':{currentPhase:'battle-results',flowState:'victoryRoad'}},gymResults:[{id:'result',key:'Kanto:G2',finalizedAt:'now',placements:[{playerId:'a',rank:1}]}]}};
 const values=[.8,.99],start=L.start(g,{playerId:'a',expectedVersion:1,requestId:'start'},{now:'now',random:()=>values.shift()});assert.equal(start.ok,true,start.reason);g.victoryRoad=start.ledger;
 const selected=L.select(g,{playerId:'a',rollId:start.roll.id,expectedVersion:1,requestId:'select'},{now:'now',eligibility:()=>true,random:()=>.5});assert.equal(selected.ok,true,selected.reason);g.victoryRoad=selected.ledger;assert.equal(selected.roll.sliceId,sliceId);g.victoryRoad.rolls[0].sliceAcceptedAt="now";return g;
}
function command(g,command='claim',choices){return {command,playerId:'a',rollId:g.victoryRoad.rolls[0].id,expectedVersion:g.version,requestId:command,...(choices?{choices}:{})};}


function teamFixture(){return {id:"team-test",version:1,members:[{userId:"host",role:"owner"}],state:{interactionEvents:[],transactions:[],log:[],lingeringStatuses:[],series:"Kanto",gym:1,players:[{id:"a",siteUserId:"alice",badgePoints:0}],pokemonRecords:[{id:"one",trainerId:"a",name:"Gible"}],phaseState:{"Kanto:G1":{currentPhase:"battle",battlePhase:{substep:"teamPreparation"}}},teambuilder:{activeBuildByPlayerId:{a:"draft"},buildsByPlayerId:{a:[{id:"draft",playerId:"a",series:"Kanto",gym:1,slots:[{pokemonRecordId:"one",moves:["Tackle"],ability:"Sand Veil",level:999,evs:{hp:999,atk:999,def:999},ivs:{atk:999},setSnapshot:{ability:"FORGED"},effectiveTierCap:"Master Elite"}]}]}}}};}

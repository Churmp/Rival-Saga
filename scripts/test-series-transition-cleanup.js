'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),commands=require('../series-transition-commands.js'),fixture=require('./series-transition-fixture.js'),preview=require('../series-transition-preview.js').preview;
const c={command:'finalize-series',nextSeries:'Johto',requestId:'cleanup',expectedVersion:1};
for(const legacy of [false,true])test('Meta Maker and Bitter Fragrance end before the chosen region, former carryover save '+legacy,()=>{
 const g=fixture(),s=g.state,meta=require('../perk-species-restrict'),effects=require('../token-control-effects');
 s.seriesOrder=['Kanto'];
 s.players.push({id:'b',name:'Blair',perks:['Meta Maker'],inventory:[]});
 s.seriesCarryoverChoices.Kanto.b={pokemonIds:[]};
 g.victoryRoad.rolls.push({...g.victoryRoad.rolls[0],playerId:'b'});
 s.pokemonRecords[1].name='Kadabra';
 s.gym=8;
 const option=meta.metaMakerOptions(s,'b').entries.find(row=>row.species==='Rotom-Wash');
 meta.confirmMetaMaker(s,'b',[option],'meta','now');
 const result=require('../class-bitter-fragrance').resolve(s,{actorPlayerId:'b',id:'bitter',payload:{targetPokemonId:'out'}},
  {series:s.series,gym:8,seriesOrder:s.seriesOrder,now:'now'});
 assert.equal(result.result,'resolved');
 s.gym=9;
 if(legacy)for(const row of s.lingeringStatuses){
  row.gym=9;row.persistsAcrossSeries=true;
  if(row.type==='restrict')row.durationGyms=3;
 }
 const input={...c,nextSeries:'Hoenn'},before=structuredClone(g);
 assert.deepEqual(preview(g,'Hoenn').cleanup.expiredStatusIds,s.lingeringStatuses.map(e=>e.id));
 const done=commands.execute(g,'host',input,'transition');
 assert.ok(done.ok,done.error);assert.deepEqual(g,before);
 const saved=JSON.parse(JSON.stringify(done.game)),state=saved.state;
 assert.ok(commands.execute(saved,'host',input,'retry').duplicate);
 const [league,exact]=state.lingeringStatuses;
 assert.equal(league.targetPokemonName,'Rotom-Wash');
 assert.deepEqual(exact.selectedRosterInstanceIds,['out']);
 assert.deepEqual([league.status,exact.status],['expired','expired']);
 const ctx={series:state.series,gym:1,seriesOrder:state.seriesOrder,phase:'teamBuild'};
 assert.ok(s.lingeringStatuses.every(row=>!effects.statusIsActive(row,ctx)));
});
test('Fully Paralyzed applied for outgoing Gym 9 ends without removing owned inventory or blocking transition',()=>{
 const g=fixture(),s=g.state,access=require('../fully-paralyzed-access');
 s.seriesOrder=['Kanto'];
 const item={type:'ITEM',name:'Leftovers',id:'item'};
 s.players[0].inventory.push(item);
 const plan={ownerId:'opponent',targetId:'a',selected:{pokemon:'keep',item:item.id},due:{series:'Kanto',gym:9}};
 g.state=require('../class-fully-paralyzed').resolveSelected(s,plan,'suppression').state;
 assert.equal(access.availableQuantity(g.state,'a',item),0);
 assert.equal(access.preventsFielding(g.state,s.pokemonRecords[0]),true);
 const result=commands.execute(g,'host',c,'now');assert.ok(result.ok,result.error);
 const next=result.game.state;
 assert.deepEqual(next.seriesRosterTransitions.Kanto.cleanup.expiredStatusIds,
  ['fully-paralyzed:suppression:item','fully-paralyzed:suppression:pokemon']);
 assert.equal(access.availableQuantity(next,'a',next.players[0].inventory.find(i=>i.id===item.id)),1);
 assert.equal(access.preventsFielding(next,next.pokemonRecords[0]),false);
});

test('Former Fully Paralyzed carryover records expire even if the selected stack and Pokémon are retained',()=>{
 const g=fixture(),s=g.state,access=require('../fully-paralyzed-access');
 const item={id:'stack',type:'ITEM',name:'Leftovers',quantity:2};
 s.players[0].inventory.push(item);
 const old={sourceType:'class',targetPlayerId:'a',afterSeries:'Kanto',gym:1,durationGyms:1,persistsAcrossSeries:true};
 s.lingeringStatuses=[
  {...old,id:'pending',type:'fully-paralyzed-pokemon',targetPokemonId:'keep',status:'pending-series',series:''},
  {...old,id:'scheduled',type:'fully-paralyzed-resource',status:'active',series:'Johto',
   payload:{kind:'item',resourceId:item.id,useSeries:'Johto',useGym:1}}
 ];
 const incoming={...s,series:'Johto',gym:1,lingeringStatuses:s.lingeringStatuses.map(e=>({...e,status:'active',series:'Johto'}))};
 assert.equal(access.preventsFielding(incoming,s.pokemonRecords[0]),false);
 assert.equal(access.availableQuantity(incoming,'a',item),2);
 assert.deepEqual(preview(g,'Johto').cleanup.expiredStatusIds,['pending','scheduled']);
 const moved=commands.execute(g,'host',c,'now');
 assert.ok(moved.ok,moved.error);
 const next=moved.game.state;
 assert.deepEqual(next.lingeringStatuses.map(e=>e.status),['expired','expired']);
 assert.deepEqual(next.players[0].inventory.find(i=>i.id==='stack'),item);
});

test('Gym 9 Sound KO Silence takes effect and expires on the exact carried Pokémon',()=>{
 const g=fixture(),s=g.state;
 s.lingeringStatuses=[];
 g.soundKoReports=[{playerId:'guitar',gymKey:'Kanto:G9',status:'confirmed',activityId:'report',
  targetIds:['keep'],hits:[{targetId:'keep',targetPlayerId:'a'}]}];
 const event={id:'report',sourceType:'class-trigger',actorPlayerId:'guitar',
  payload:{classAbility:'sound-ko-silence',tokenId:'sound-ko-silence'}};
 const result=require('../class-sound-ko-report').resolve(g,s,event,{series:'Kanto',gym:9,phase:'battle-results',now:'before',seriesOrder:s.seriesOrder});
 assert.deepEqual(result.resultData.affectedRosterInstanceIds,['keep']);
 assert.equal(s.lingeringStatuses[0].status,'active');
 const sameSpecies={...s.pokemonRecords[0],id:'other'};
 assert.equal(require('../token-control-effects').statusAffectsPokemon(s.lingeringStatuses[0],sameSpecies),false);
 const moved=commands.execute(g,'host',c,'now');
 assert.ok(moved.ok,moved.error);
 const next=moved.game.state,kept=next.pokemonRecords.find(p=>p.id==='keep');
 assert.equal(kept.rosterType,'Active');
 assert.deepEqual(kept.effectBuffs[0],s.pokemonRecords[0].effectBuffs[0]);
 assert.equal(next.lingeringStatuses[0].status,'expired');
 assert.deepEqual(next.seriesRosterTransitions.Kanto.cleanup.expiredStatusIds,result.statusIds);
});

test('unused Substitute survives Legacy transition without reviving consumed attachments',()=>{
 const g=fixture();
 g.state.lingeringStatuses=[{id:'substitute',type:'substitute-attached',status:'active',targetPokemonId:'keep',series:'Kanto',gym:9,durationGyms:1},
  {id:'spent-substitute',type:'substitute-attached',status:'consumed',targetPokemonId:'keep',series:'Kanto',gym:8,durationGyms:1}];
 const r=commands.execute(g,'host',c,'now');assert.equal(r.ok,true,r.error);
 assert.equal(r.game.state.lingeringStatuses[0].status,'active');assert.equal(r.game.state.lingeringStatuses[1].status,'consumed');
});
function timed(){const g=fixture(),p=g.state.pokemonRecords[0];g.state.lingeringStatuses=[{id:'rage',type:'rage-candy-enhancement',status:'active',series:'Kanto',gym:9,durationGyms:1},{id:'devolve',type:'curse-devolve',status:'active',series:'Kanto',gym:9,durationGyms:1,payload:{restorationSnapshots:[{rosterInstanceId:'keep',originalTemporarySpeciesOverlay:null}]}}];p.temporarySpeciesOverlay={sourceStatusId:'devolve',speciesName:'Rotom'};p.buffs=['Rage +5'];p.effectBuffs.push({id:'rage-buff',sourceStatusId:'rage',duration:'permanent',status:'active',label:'Rage +5'});g.state.globalPokemonRules={rotom:{status:'Restricted',lastSeries:'Kanto',lastGym:9,durationGyms:1}};g.state.players[0].inventory.push({id:'loan-item',temporary:true,expiresAtSeries:'Kanto',expiresAtGym:9});return g;}
test('due Series cleanup restores overlays and linked enhancements through existing resolvers',()=>{const g=timed(),before=structuredClone(g),plan=preview(g,'Johto');assert.deepEqual(g,before);assert.deepEqual(plan.blockers,[]);assert.deepEqual(plan.cleanup.expiredStatusIds,['rage','devolve']);const r=commands.execute(g,'host',c,'now');assert.equal(r.ok,true,r.error);const s=JSON.parse(JSON.stringify(r.game.state)),p=s.pokemonRecords[0];assert.equal(p.temporarySpeciesOverlay,null);assert.equal(p.currentSpecies,'Rotom-Wash');assert.equal(p.effectBuffs.find(e=>e.id==='rage-buff').status,'expired');assert.deepEqual(p.buffs,[]);assert.equal(p.effectBuffs[0].move,'Steam Eruption');assert.equal(s.globalPokemonRules.rotom.status,'Normal');assert.ok(!s.players[0].inventory.some(i=>i.id==='loan-item'));assert.deepEqual(s.seriesRosterTransitions.Kanto.cleanup.expiredStatusIds,['rage','devolve']);assert.deepEqual(g,before);});
test('unresolved durations and facility choices still block without applying partial cleanup',()=>{for(const mutate of [g=>g.state.lingeringStatuses.push({id:'unknown',status:'active'}),g=>g.state.pokemonRecords[0].breederStatus={status:'active'},g=>g.state.globalPokemonRules.other={status:'Banned'}]){const g=timed();mutate(g);const before=structuredClone(g);assert.equal(commands.execute(g,'host',c,'now').ok,false);assert.deepEqual(g,before);}});

test('late Gym timed effects expire at Series end with linked cleanup and audit history',()=>{
 const g=timed();for(const e of g.state.lingeringStatuses){e.durationGyms=6;e.expiresAtPhase='action';}
 g.state.globalPokemonRules.rotom.durationGyms=6;
 g.state.teambuilder.setRepairByStatusId={devolve:{status:'required'}};
 const before=structuredClone(g),plan=preview(g,'Johto');assert.deepEqual(plan.blockers,[]);assert.deepEqual(g,before);
 const r=commands.execute(g,'host',c,'now');assert.equal(r.ok,true,r.error);
 const p=r.game.state.pokemonRecords[0];assert.equal(p.temporarySpeciesOverlay,null);
 assert.equal(p.effectBuffs.find(e=>e.id==='rage-buff').status,'expired');assert.equal(p.effectBuffs[0].move,'Steam Eruption');
 assert.equal(r.game.state.globalPokemonRules.rotom.status,'Normal');
 assert.ok(r.game.state.lingeringStatuses.every(e=>e.expirationReason==='Outgoing Series temporary effect cleanup'));
 assert.deepEqual(r.game.state.seriesRosterTransitions.Kanto.cleanup.expiredStatusIds,['rage','devolve']);
 assert.deepEqual(g,before);
});
test('reward-bearing, unknown and explicitly surviving effects are not silently discarded',()=>{
 for(const extra of [{type:'instance-restrict'},{type:'curse-purge'},{type:'unknown'},{type:'rage-candy-enhancement',persistsAcrossSeries:true}]){
  const g=timed();g.state.lingeringStatuses.push({id:'pending',status:'active',series:'Kanto',gym:9,durationGyms:6,...extra});
  const before=structuredClone(g),r=commands.execute(g,'host',c,'now');assert.equal(r.ok,false);assert.deepEqual(g,before);
 }
});

test('due unsupported effects still block before either timer path can discard their reward',()=>{
 for(const type of ['instance-restrict','curse-purge','unknown-reward'])for(const expiresAtPhase of [undefined,'start']){
  const g=timed();g.state.lingeringStatuses.push({id:'pending-reward',type,status:'active',series:'Kanto',gym:9,durationGyms:1,expiresAtPhase});
  const before=structuredClone(g);assert.ok(preview(g,'Johto').unresolvedEffectIds.includes('pending-reward'));
  const r=commands.execute(g,'host',c,'now');assert.equal(r.ok,false);assert.deepEqual(g,before);
 }
});

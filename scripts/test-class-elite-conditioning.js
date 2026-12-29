'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const elite=require('../class-elite-conditioning'),teams=require('../team-rule-context'),tax=require('../perk-tax-collector');
function fixture(){return {series:'Kanto',seriesOrder:['Kanto','Johto'],gym:1,currentPhase:'battle-results',
  players:[{id:'a',balance:1000,trainerClass:'Ace Trainer',trainerClassInstanceId:'ace'},{id:'b',balance:0,perks:['Tax Collector']}],
  classStateByPlayerId:{a:{className:'Ace Trainer',instanceId:'ace'}},
  pokemonRecords:[['first','Pikachu'],['second','Pikachu'],['bench','Eevee']].map(([id,name])=>({id,name,trainerId:'a',status:'Active',rosterType:'Active'})),
  battleTeams:{'Kanto:G1':{a:{locked:true,lockedSlots:[{pokemonRecordId:'first'}]}}},log:[]};}
function advance(s,gym,ids,series='Kanto'){s.gym=gym;s.series=series;s.battleTeams[series+':G'+gym]={a:{locked:true,lockedSlots:ids.map(pokemonRecordId=>({pokemonRecordId}))}};return s;}
function settle(s){return elite.apply(s,elite.plan(s,null));}
function caps(s,p=s.pokemonRecords[0]){const ctx=require('../server-team-rules').createValidationContext(s);return require('../team-set-rules').create(ctx).teambuilderEvCapsForSlot({},p);}
function legacy(id,amount){return {id,type:'evCapBonus',sourceType:'elite-conditioning',sourcePlayerId:'a',classSourceKind:'primary',classInstanceId:'ace',series:'Kanto',gym:1,amount,status:'active',duration:'permanent',clearable:true};}
const history=s=>s.classStateByPlayerId.a.eliteConditioning;

test('Consecutive species participation survives switching copies, duplicate brings, Series changes, misses and reload',()=>{
 let s=settle(advance(fixture(),9,['first','second']));
 assert.deepEqual(history(s).bySpecies,{pikachu:50});assert.equal(elite.plan(s,null),null);
 s=settle(advance(JSON.parse(JSON.stringify(s)),1,['second'],'Johto'));assert.equal(caps(s).total,610);
 assert.deepEqual(s.pokemonRecords,fixture().pokemonRecords);
 s=settle(advance(s,2,['bench'],'Johto'));assert.deepEqual(history(s).bySpecies,{eevee:50});assert.equal(caps(s).total,510);
 s=settle(advance(s,4,['first','bench'],'Johto'));assert.deepEqual(history(s).bySpecies,{pikachu:50,eevee:50});
});
test('The EV cap follows owner, species and active Class source; it stacks with attached training',()=>{
 const s=settle(fixture()),p=s.pokemonRecords[0];
 p.effectBuffs=[{id:'training',type:'evCapBonus',amount:20}];assert.equal(caps(s).total,580);assert.equal(caps(s).perStat,272);
 const other=s.pokemonRecords[1];other.trainerId='b';assert.equal(caps(s,other).total,510);
 other.trainerId='a';assert.equal(caps(s,other).total,560);other.currentSpecies='Raichu';assert.equal(caps(s,other).total,510);
 require('../class-change').replace(s,'a','Sage',{sourceEventId:'loss',now:'now'});assert.equal(caps(s).total,530);
 s.players[0].trainerClass='Ace Trainer';s.players[0].trainerClassInstanceId='new';s.classStateByPlayerId.a={instanceId:'new',className:'Ace Trainer'};
 assert.equal(caps(s).total,530);assert.equal(caps(settle(advance(s,2,['first']))).total,580);
});
test('Copied Ace access projects its own streak privately and expires with the source',()=>{
 const s=fixture();s.players[0].trainerClass='Sage';delete s.classStateByPlayerId.a;
 require('./double-major-test-fixture')(s,'a','Ace Trainer');
 const paid=settle(s);assert.equal(caps(paid).total,560);
 const view=require('../modifier-double-major').view;
 assert.deepEqual(view({state:paid},['a']).byPlayerId.a.eliteConditioning.bySpecies,{pikachu:50});
 assert.equal(view({state:paid},['b']).byPlayerId.a.eliteConditioning,undefined);
 paid.modifierInstances[0].status='expired';assert.equal(caps(paid).total,510);
});
test('Class suppression disables capacity and a missed species resets during suppression',()=>{
 let s=advance(settle(fixture()),2,['bench']);s.lingeringStatuses=[{id:'cold',type:'cold-wave-suppression',status:'active',series:'Kanto',gym:2,targetPlayerId:'a',payload:{suppressedSystem:'class'}}];
 assert.equal(caps(s).total,510);s=settle(s);assert.equal(history(s),undefined);
});
test('Rental participation counts for the species and never attaches development to the rental',()=>{
 const s=fixture();s.secretRentals={a:{series:'Kanto',gym:1,pokemon:{id:'rental',name:'Pikachu',trainerId:'a',status:'Active',rosterType:'Rental'}}};
 advance(s,1,['rental']);const patch=elite.plan(s,null),paid=elite.apply(s,patch);
 assert.equal(caps(paid).total,560);assert.equal(caps(paid,paid.secretRentals.a.pokemon).total,560);assert.deepEqual(paid.secretRentals,s.secretRentals);
 assert.deepEqual(elite.apply(paid,patch,true),s);
});
test('Old attached saves read as a species benefit and migrate once with exact undo',()=>{
 const s=fixture();s.pokemonRecords[0].effectBuffs=[legacy('old-a',50),{id:'independent',type:'evCapBonus',amount:20}];
 s.pokemonRecords[1].effectBuffs=[legacy('old-b',100)];
 assert.equal(caps(s).total,630);assert.equal(caps(s,s.pokemonRecords[1]).perStat,252);
 advance(s,2,['first']);const patch=elite.plan(s,null),paid=JSON.parse(JSON.stringify(elite.apply(s,patch)));
 assert.equal(caps(paid).total,680);assert.deepEqual(paid.pokemonRecords[0].effectBuffs,[s.pokemonRecords[0].effectBuffs[1]]);
 assert.equal(elite.plan(paid,null),null);assert.deepEqual(elite.apply(paid,patch,true),s);
 history(paid).bySpecies.pikachu++;assert.throws(()=>elite.apply(paid,patch,true),/later Elite Conditioning/);
});
test('Beneficial Effect classification reads retention separately from acquisition, removal and historical duration labels',()=>{
 const {classifyBeneficialEffect}=require('../token-control-effects');
 for(const [buff,expected] of [
   [{type:'levelBonus',sourceType:'party-level-perk',perkId:'pokerus',duration:'permanent'},'Conditional Buff'],
   [{type:'levelBonus',sourceType:'party-level-perk',perkId:'homegrown',duration:'permanent'},'Conditional Buff'],
   [{type:'evCapBonus',requiresClass:'Blackbelt',duration:'permanent'},'Conditional Buff'],
   [{type:'evCapBonus',sourceDerived:true,retentionCondition:'participation'},'Source-Derived Benefit'],
   [legacy('older-save',50),'Source-Derived Benefit'],
   [{type:'levelBonus',expiresAtPhase:'battle-results'},'Temporary Buff'],
   [{type:'abilityGrant',duration:'Current Battle Phase'},'Temporary Buff'],
   [{type:'moveGrant',duration:'permanent',eligibility:{},clearable:true},'Permanent Buff'],
   [{type:'abilityGrant',clearable:false},'Permanent Buff'],
   [{type:'levelBonus',amount:-1,duration:'permanent'},null],
   [{type:'levelBonus',duration:'unknown'},null],
   [{},null]
 ]) assert.equal(classifyBeneficialEffect(buff),expected,JSON.stringify(buff));
});
test('Clear Smog, Current Transfer and Tax Collector distinguish source benefits from attached permanent development',()=>{
 const s=settle(fixture());tax.open(s);tax.current(s).marks.push({id:'mark',playerId:'b',targetId:'a',status:'active'});
 const game={state:s},effects=require('../token-control-effects');
 for(const b of [legacy('old',50),{id:'projection',sourceDerived:true,type:'evCapBonus',amount:50,duration:'permanent'}]){
   b.sourceEffectId='source';
   assert.equal(effects.clearSmogRemovableDevelopment(b,s),false);assert.equal(teams.grantIsActive(s,b),false);
   assert.ok(require('../current-transfer-contracts').reason(b));assert.deepEqual(tax.developmentGrants([{pokemonId:'first',add:[b]}]),[]);
   assert.equal(tax.collect(game,[{buff:b,pokemonId:'first',applicationId:'source'}],'now'),null);
 }
 assert.deepEqual(tax.current(game.state).charges,[]);
 for(const id of ['paid-1','paid-2'])tax.collect(game,[{buff:{type:'levelBonus',duration:'permanent'},pokemonId:'first',effectName:'Rare Candy',applicationId:id}],'now');
 assert.deepEqual(tax.current(game.state).charges.map(c=>c.status),['paid','paid']);assert.equal(game.state.players[0].balance,-500);
});
test('A missing Party rejects payment without changing records',()=>{
 const s=fixture();delete s.battleTeams;const before=structuredClone(s);
 assert.throws(()=>elite.plan(s,null),/locked Battle Party/);assert.deepEqual(s,before);
});
test('Clear Smog removes independent development and preserves the Class streak, including an old save',()=>{
 const effects=require('../token-control-effects');
 for(const oldSave of [false,true]){
   const s=oldSave?fixture():settle(fixture()),p=s.pokemonRecords[0];
   p.effectBuffs=oldSave?[legacy('old',50)]:[];
   p.effectBuffs.push({id:'candy',type:'levelBonus',amount:1,status:'active',duration:'permanent'});
   effects.resolveClearSmog(s,{targetPokemonId:p.id,sourceEffectId:'smog'},{now:'now'});
   assert.equal(p.effectBuffs.at(-1).status,'removed');assert.equal(caps(s).total,560);
   assert.equal(caps(settle(advance(s,2,['second']))).total,610);
 }
});
test('Historical payment receipts can still reverse an exact attached grant',()=>{
 const before=fixture(),old={pokemonId:'first',hadBuffs:false,remove:[],add:[legacy('old',50)]};
 const paid=require('../perk-party-levels').apply(before,[old]);
 assert.equal(caps(paid).total,560);
 assert.deepEqual(elite.apply(JSON.parse(JSON.stringify(paid)),[old],true),before);
});

for(const oldSave of [false,true])test('Temporary replacement pauses only the Ace streak across Series, legacy save: '+oldSave,()=>{
 const replacement=require('../modifier-identity-crisis'),levels=require('../perk-party-levels');
 const reload=value=>JSON.parse(JSON.stringify(value));
 let s=fixture();
 s.seriesOrder=['Kanto','Paldea','Johto'];
 s.players[0].perks=['Pokerus','Homegrown'];
 const ids=['first','bench','third'];
 s.pokemonRecords.push({...s.pokemonRecords[2],id:'third',name:'Abra'});
 const payLevels=()=>{s=levels.apply(s,levels.plan(s,null,'now'));};
 advance(s,6,['first']);advance(s,7,ids);payLevels();
 advance(s,8,ids);payLevels();
 if(oldSave)s.pokemonRecords[0].effectBuffs.push({...legacy('old',50),gym:8});
 else s=settle(s);
 assert.equal(caps(s).total,560);
 const source={id:'swap'};
 advance(s,9,['second','bench','third']);
 s=replacement.replaceClasses(s,s,source,[{playerId:'a',className:'Ranger'}],'swap').state;
 assert.equal(caps(s).total,510);
 payLevels();s=reload(settle(s));
 assert.deepEqual(s.pokemonRecords[0].effectBuffs.filter(levels.isPartyLevel),[]);
 assert.equal(s.pokemonRecords[2].effectBuffs.filter(levels.isPartyLevel).length,4);
 replacement.settle({state:s},source,{});
 s=reload(advance(s,1,['second','bench','third'],'Paldea'));
 assert.equal(caps(s,s.pokemonRecords[1]).total,560);
 payLevels();
 assert.deepEqual(s.pokemonRecords[1].effectBuffs.map(b=>b.perkId),['pokerus','pokerus','homegrown']);
 const patch=elite.plan(s,null),paid=reload(elite.apply(s,patch));
 assert.equal(history(paid).bySpecies.pikachu,100);
 assert.equal(elite.plan(paid,null),null);
 assert.deepEqual(elite.apply(paid,reload(patch),true),s);
 const missed=settle(advance(paid,3,['first'],'Paldea'));
 assert.equal(history(missed).bySpecies.pikachu,50);
});

test('Only distinct replacement Gyms inside the current streak gap are skipped',()=>{
 let s=settle(advance(fixture(),8,['first']));
 s.classStateByPlayerId.a.pausedGymKeys=['Kanto:G5','Kanto:G9','Kanto:G9','Johto:G1','Johto:G6'];
 const restored=settle(advance(s,2,['second'],'Johto'));
 assert.equal(history(restored).bySpecies.pikachu,100);
 assert.equal(history(settle(advance(s,3,['first'],'Johto'))).bySpecies.pikachu,50);
 delete restored.players[0].trainerClass;
 assert.equal(caps(restored).total,510);
});

test('Nine Series keep party Levels separate from each new Ace instance through swaps and ownership changes',()=>{
 const classes=require('../class-lifecycle'),replacement=require('../modifier-identity-crisis');
 const levels=require('../perk-party-levels'),reload=value=>JSON.parse(JSON.stringify(value));
 const order=['Paldea','Kanto','Galar','Johto','Alola','Hoenn','Kalos','Sinnoh','Unova'];
 let s=fixture(),age=9,streak=0,consecutive=0;
 s.players[0].perks=['Pokerus','Homegrown'];
 s.pokemonRecords.push({...s.pokemonRecords[2],id:'third',name:'Abra'});
 s.battleTeams={};s.seriesOrder=[];
 for(const series of order){
  s.seriesOrder.push(series);
  for(let gym=1;gym<=9;gym++){
   const key=series+':G'+gym,swap=gym===9;
   const member=gym%2?'first':'second',other=member==='first'?'second':'first';
   const ids=[member,'bench','third'];
   advance(s,gym,ids,series);
   s.currentPhase='start';
   if(age===9){
    if(s.classStateByPlayerId.a.obtainedAt)assert.equal(classes.inspect(s,'a').status,'expiration-due',key);
    s.players[0].trainerClassInstanceId=key;
    s.classStateByPlayerId.a={className:'Ace Trainer',instanceId:key,lifetimeGyms:9,obtainedAt:key,obtainedSeries:series,obtainedGym:gym,obtainedPhase:'start'};
    age=0;streak=0;
   }
   assert.equal(classes.inspect(s,'a').completedGyms,age,key);
   const source={id:'swap-'+key};
   if(swap)s=replacement.replaceClasses(s,s,source,[{playerId:'a',className:'Ranger'}],key).state;
   else {age++;streak+=50;}
   s.currentPhase='battle-results';
   s.battleTeams[key].b={locked:true,lockedSlots:[{pokemonRecordId:other}]};
   for(const p of s.pokemonRecords)p.trainerId=p.id===other?'b':'a';
   const plan=levels.plan(s,null,key),paid=reload(levels.apply(s,plan));
   assert.deepEqual(levels.apply(paid,reload(plan),true),s,key);
   s=reload(settle(paid));
   assert.equal(elite.capacity(s,s.pokemonRecords.find(p=>p.id===member)),swap?0:streak,key);
   assert.equal(elite.capacity(s,s.pokemonRecords.find(p=>p.id===other)),0,key);
   assert.equal(s.pokemonRecords.find(p=>p.id===other).effectBuffs?.length||0,0,key);
   // Gym 9 and the next Gym 1 repeat all three IDs. Only two repeat within a Series.
   consecutive++;
   const grants=s.pokemonRecords[2].effectBuffs;
   assert.equal(grants.filter(b=>b.perkId==='pokerus').length,consecutive,key);
   assert.equal(grants.filter(b=>b.perkId==='homegrown').length,s.seriesOrder.length-1,key);
   if(swap)replacement.settle({state:s},source,{});
   s=reload(s);
  }
 }
});

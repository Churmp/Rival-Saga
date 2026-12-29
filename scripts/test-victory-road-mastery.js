'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const L=require('../victory-road-ledger'),R=require('../victory-road-rewards'),M=require('../victory-road-mastery');
function fixture(sliceId){
 const g={version:1,members:[{userId:'host',role:'owner'}],state:{series:'Kanto',gym:2,players:[{id:'a',name:'A',siteUserId:'alice',inventory:[],balance:0}],pokemonRecords:[{id:'one',name:'Abra',naturalTier:'Safari',trainerId:'a',status:'Active',rosterType:'Active',effectBuffs:[]},{id:'other',name:'Abra',trainerId:'b',status:'Active',rosterType:'Active'}],lingeringStatuses:[],phaseState:{'Kanto:G2':{currentPhase:'battle-results',flowState:'victoryRoad'}},gymResults:[{id:'result',key:'Kanto:G2',finalizedAt:'now',placements:[{playerId:'a',rank:1}]}]}};
 const values=[.36,.99],start=L.start(g,{playerId:'a',expectedVersion:1,requestId:'start'},{now:'now',random:()=>values.shift()});assert.equal(start.ok,true,start.reason);g.victoryRoad=start.ledger;
 const selected=L.select(g,{playerId:'a',rollId:start.roll.id,expectedVersion:1,requestId:'select'},{now:'now',eligibility:()=>true,random:()=>sliceId==='masterpiece'?.999:sliceId==='tera-crown'?.9:sliceId==='dna-splice'?.8:sliceId==='stab-technique'?.7:sliceId==='inheritance'?.12:sliceId==='move-injection'?.01:.07});assert.equal(selected.ok,true,selected.reason);g.victoryRoad=selected.ledger;assert.equal(selected.roll.sliceId,sliceId);return g;
}
function command(g,command='claim',choices){return {command,playerId:'a',rollId:g.victoryRoad.rolls[0].id,expectedVersion:g.version,requestId:command,...(choices?{choices}:{})};}
test('A saved pending Mastery payment can be undone with the reward before Presence is spent',()=>{
 const g=fixture('move-injection'),tax=require('../perk-tax-collector');g.activity=[];
 Object.assign(require('./double-major-test-fixture')(g.state,'a','Ace Trainer'),{presence:1,presenceGymKey:'Kanto:G2',lifetimeGyms:9});
 g.state.players.push({id:'collector',balance:0,perks:['Tax Collector']});tax.open(g.state);
 tax.current(g.state).marks.push({id:'mark',playerId:'collector',targetId:'a',status:'active'});
 const r=R.execute(g,'alice',command(g,'claim',[{pokemonId:'one',move:'Shell Smash'}]),'now');assert.ok(r.ok,r.reason);
 const saved=JSON.parse(JSON.stringify(r.game)),event=tax.pending(saved.state);
 assert.equal(event.payload.effectName,'Move Injection');assert.equal(saved.activity[0].id,event.id);
 const undone=R.execute(saved,'host',command(saved,'undo-reward'),'later');assert.ok(undone.ok,undone.reason);
 assert.deepEqual(undone.game.state.pokemonRecords,g.state.pokemonRecords);assert.deepEqual(tax.current(undone.game.state).charges,[]);
 assert.equal(tax.pending(undone.game.state),undefined);assert.equal(undone.game.activity.some(e=>e.id===event.id),false);
 assert.equal(saved.activity[0].status,'open');assert.equal(saved.state.doubleMajor.byPlayerId.a.presence,1);
});
test('Masterpiece applies two permanent buffs with one tax after the purchase and refunds both payments on correction',()=>{
 const g=fixture('masterpiece'),tax=require('../perk-tax-collector');
 g.state.players[0].balance=5000;g.state.players.push({id:'collector',balance:1000,perks:['Tax Collector']});
 tax.open(g.state);tax.current(g.state).marks.push({id:'mark',playerId:'collector',targetId:'a',status:'active'});
 const pick=command(g,'claim',[{pokemonId:'one',move:'Shell Smash',ability:'Huge Power'}]);
 const result=R.execute(g,'alice',pick,'now');assert.ok(result.ok,result.reason);
 const saved=JSON.parse(JSON.stringify(result.game));
 assert.equal(saved.state.pokemonRecords[0].effectBuffs.length,2);assert.equal(R.execute(saved,'alice',pick,'later').duplicate,true);
 assert.deepEqual(tax.current(saved.state).charges.map(c=>[c.applicationId,c.effectName]),[[pick.rollId,'Masterpiece']]);
 assert.equal(saved.state.players[0].balance,-750);assert.equal(saved.state.players.at(-1).balance,1750);
 const changed=structuredClone(saved);changed.state.players.at(-1).balance++;
 assert.equal(R.execute(changed,'host',command(changed,'undo-reward'),'later').ok,false);
 const undone=R.execute(saved,'host',command(saved,'undo-reward'),'later');assert.ok(undone.ok,undone.reason);
 assert.deepEqual(undone.game.state.players,g.state.players);assert.deepEqual(undone.game.state.pokemonRecords,g.state.pokemonRecords);
 assert.deepEqual(tax.current(undone.game.state).charges,[]);assert.deepEqual(undone.game.state.moneyLedger,g.state.moneyLedger);
});
for(const slice of ['inheritance','dna-splice'])test(slice+' keeps donor development when the released Pokémon is intercepted',()=>{
 const g=fixture(slice),checks=require('./release-reward-test-helpers');checks.addClaimant(g);
 g.state.pokemonRecords.push({id:'recipient',trainerId:'a',name:'Lucario',status:'Active',rosterType:'Active',effectBuffs:[]});
 const donor=require('../victory-road-dna-splice').candidates(g.state,'a').find(p=>p.pokemonId==='one');
 const choice={donorId:'one',pokemonId:'recipient',...(slice==='dna-splice'?{move:donor.moves[0],ability:donor.abilities[0]}:{})};
 const source=command(g,'claim',[choice]),result=R.execute(g,'alice',source,'2026-12-12');assert.ok(result.ok,result.reason);
 assert.ok(result.game.state.pokemonRecords.find(p=>p.id==='recipient').effectBuffs.length);
 assert.ok(R.execute(result.game,'alice',source,'later').duplicate);
 checks.checkClaim(result.game,'one',slice==='inheritance'?'professor':'claim',game=>R.execute(game,'host',command(game,'undo-reward'),'later'));
});
for(const slice of ['move-injection','almost-any-ability'])test(`Mastery ${slice} validates exact ownership/legality and persists one permanent grant with retry, guard and dependent undo`,()=>{
 const g=fixture(slice),name=slice==='move-injection'?'Shell Smash':'Huge Power',choices=[{pokemonId:'one',move:name}],c=command(g,'claim',choices),before=structuredClone(g);
 assert.ok(M.candidates(g.state,'a',slice)[0].moves.includes(name));
 assert.equal(R.execute(g,'stranger',c,'now').ok,false);
 for(const choice of [{pokemonId:'other',move:name},{pokemonId:'one',move:'forged'},{pokemonId:'one',move:name,amount:50}])assert.equal(R.execute(g,'alice',{...c,choices:[choice]},'now').ok,false);
 assert.deepEqual(g,before);
 const result=R.execute(g,'alice',c,'now');assert.equal(result.ok,true,result.reason);const saved=JSON.parse(JSON.stringify(result.game)),buff=saved.state.pokemonRecords[0].effectBuffs[0];
 assert.equal(buff.type,slice==='move-injection'?'moveGrant':'abilityGrant');assert.equal(buff.duration,'permanent');assert.equal(buff.clearable,true);assert.equal(buff.sourceEffectId,c.rollId);assert.equal(buff.abilityName||buff.moveNames[0],name);
 assert.deepEqual(saved.state.players,g.state.players);assert.equal(saved.victoryRoad.rolls[0].rewardStatus,'completed');assert.equal(saved.state.log.length,1);
 assert.equal(R.execute(saved,'alice',c,'now').duplicate,true);assert.equal(R.execute(saved,'alice',{...c,choices:[{pokemonId:'one',move:'Tackle'}]},'now').ok,false);
 const changed=structuredClone(saved);changed.state.pokemonRecords[0].effectBuffs=[];assert.ok(R.snapshotConflict(saved,changed.state));assert.equal(R.execute(changed,'host',command(changed,'undo-reward'),'later').ok,false);
 const undone=R.execute(saved,'host',command(saved,'undo-reward'),'later');assert.equal(undone.ok,true,undone.reason);assert.deepEqual(undone.game.state.pokemonRecords,g.state.pokemonRecords);
 assert.equal(R.execute(undone.game,'host',command(saved,'undo-reward'),'later').duplicate,true);
});
test('Mastery uses shared Natural Tier customization pools, not current Battle Tier; forbidden and unavailable targets reject',()=>{
 const g=fixture('almost-any-ability'),p=g.state.pokemonRecords[0];p.battleTier='Master Elite';
 assert.ok(M.candidates(g.state,'a','almost-any-ability')[0].moves.includes('Huge Power'));
 assert.ok(!M.candidates(g.state,'a','almost-any-ability')[0].moves.includes('Wonder Guard'));
 p.naturalTier='Ultra';p.battleTier='Safari';
 assert.ok(!M.candidates(g.state,'a','almost-any-ability')[0].moves.includes('Huge Power'));
 assert.ok(!M.candidates(g.state,'a','move-injection')[0].moves.includes('Shell Smash'));
 assert.ok(M.candidates(g.state,'a','move-injection')[0].moves.includes('Shift Gear'));
 p.rental=true;assert.equal(M.candidates(g.state,'a','move-injection').length,0);
 const E=require('../victory-road-eligibility');assert.equal(E.forRoll(g,g.victoryRoad.rolls[0])('almost-any-ability'),false);assert.throws(()=>E.pool(g,g.victoryRoad.rolls[0]),/No legal slice/);
});

test('Inheritance atomically releases its exact donor, preserves added access lifetimes, restores native identity on Haze/Clear Smog, and reverses',()=>{
 const g=fixture('inheritance'),p=g.state.pokemonRecords[0];p.name='Pikachu';
 p.effectBuffs=[{id:'extra',type:'moveGrant',pokemonRecordId:'one',mode:'specific-moves',moveNames:['Spore'],duration:'permanent',status:'active'},{id:'temporary',type:'abilityGrant',abilityName:'Levitate',duration:'gym',series:'Kanto',gym:2,status:'active'}];
 g.state.pokemonRecords.push({id:'recipient',name:'Lucario',trainerId:'a',status:'Active',rosterType:'Active',effectBuffs:[]});
 g.state.battleTeams={'Kanto:G2':{a:{locked:true,selected:['one','recipient']}}};
 const before=structuredClone(g),choices=[{donorId:'one',pokemonId:'recipient'}],c=command(g,'claim',choices);
 for(const invalid of [{donorId:'one',pokemonId:'one'},{donorId:'other',pokemonId:'recipient'},{donorId:'one',pokemonId:'other'}])assert.equal(R.execute(g,'alice',{...c,choices:[invalid]},'2026-11-23').ok,false);
 assert.deepEqual(g,before);
 const result=R.execute(g,'alice',c,'2026-11-23');assert.equal(result.ok,true,result.reason);const saved=JSON.parse(JSON.stringify(result.game)),state=saved.state,recipient=state.pokemonRecords[2],access=require('../server-team-rules');
 assert.equal(state.pokemonRecords[0].status,'Released');assert.deepEqual(state.players[0].pokemonIds,['recipient']);assert.deepEqual(state.battleTeams,g.state.battleTeams);
 const moves=()=>access.createAccess(state).legalMoveOptionsForPokemon(recipient,state.players[0]).map(m=>m.name),abilities=()=>access.createAccess(state).teambuilderAbilityOptionsForPokemon(recipient);
 assert.ok(moves().includes('Spore'));assert.ok(!moves().includes('Aura Sphere'));assert.ok(abilities().includes('Static'));assert.ok(!abilities().includes('Inner Focus'));assert.ok(abilities().includes('Levitate'));
 assert.equal(R.execute(saved,'alice',c,'2026-11-23').duplicate,true);
 const forged=structuredClone(state);forged.pokemonRecords[0].status='Active';assert.ok(require('../roster-commands').snapshotConflict(saved,forged));
 const undo=R.execute(saved,'host',command(saved,'undo-reward'),'2026-11-23');assert.equal(undo.ok,true,undo.reason);assert.deepEqual(undo.game.state.pokemonRecords,g.state.pokemonRecords);assert.deepEqual(undo.game.state.players[0].pokemonIds,['one','recipient']);
 const changed=structuredClone(saved);changed.state.pokemonRecords[2].trainerId='other';assert.equal(R.execute(changed,'host',command(changed,'undo-reward'),'now').ok,false);
 state.gym=3;assert.ok(!abilities().includes('Levitate'));assert.ok(moves().includes('Spore'));
 state.lingeringStatuses=[{id:'haze',type:'hazeCurse',status:'active',targetPokemonId:'recipient',duration:'permanent',payload:{negateBuffs:true}}];
 assert.ok(abilities().includes('Inner Focus'));
 state.lingeringStatuses=[];const clear=require('../token-control-effects').resolveClearSmog(state,{targetPokemonId:'recipient'},{series:'Kanto',gym:3});assert.equal(clear.result,'resolved');assert.ok(abilities().includes('Inner Focus'));assert.ok(!moves().includes('Spore'));assert.equal(state.pokemonRecords[0].status,'Released');
});

test('STAB Technique uses either committed species Type, enforces injection legality and persists/undoes a direct move grant',()=>{
 const g=fixture('stab-technique'),p=g.state.pokemonRecords[0];p.name='Lucario';p.naturalTier='Ultra';
 let rows=M.candidates(g.state,'a','stab-technique'),moves=rows[0].moves;
 assert.ok(moves.includes('Aura Sphere'));assert.ok(moves.includes('Flash Cannon'));assert.ok(!moves.includes('Spore'));assert.ok(!moves.includes('Double Iron Bash'));
 p.naturalTier='Safari';assert.ok(M.candidates(g.state,'a','stab-technique')[0].moves.includes('Double Iron Bash'));
 const c=command(g,'claim',[{pokemonId:'one',move:'Flash Cannon'}]),before=structuredClone(g);
 assert.equal(R.execute(g,'stranger',c,'now').ok,false);
 assert.equal(R.execute(g,'alice',{...c,choices:[{pokemonId:'one',move:'Spore'}]},'now').ok,false);assert.deepEqual(g,before);
 const r=R.execute(g,'alice',c,'now');assert.equal(r.ok,true,r.reason);const saved=JSON.parse(JSON.stringify(r.game)),buff=saved.state.pokemonRecords[0].effectBuffs[0];
 assert.deepEqual(buff.moveNames,['Flash Cannon']);assert.equal(buff.sourceName,'STAB Technique');assert.equal(buff.duration,'permanent');assert.equal(saved.victoryRoad.rolls[0].pokemonBatch,undefined);
 assert.equal(R.execute(saved,'alice',c,'now').duplicate,true);assert.ok(R.snapshotConflict(saved,g.state));
 const changed=structuredClone(saved);changed.state.pokemonRecords[0].trainerId='b';assert.equal(R.execute(changed,'host',command(changed,'undo-reward'),'now').ok,false);
 const undo=R.execute(saved,'host',command(saved,'undo-reward'),'now');assert.equal(undo.ok,true,undo.reason);assert.deepEqual(undo.game.state.pokemonRecords,g.state.pokemonRecords);
 p.currentSpecies='Pikachu';moves=M.candidates(g.state,'a','stab-technique')[0].moves;assert.ok(moves.includes('Thunderbolt'));assert.ok(!moves.includes('Flash Cannon'));
});


test('DNA Splice permanently grafts active traits, atomically releases donor, retains native identity and supports retry/reload/dependent undo',()=>{
 const g=fixture('dna-splice'),p=g.state.pokemonRecords[0];p.name='Pikachu';
 p.effectBuffs=[{id:'extra',type:'moveGrant',pokemonRecordId:'one',mode:'specific-moves',moveNames:['Spore'],duration:'gym',series:'Kanto',gym:2,status:'active'},{id:'temporary',type:'abilityGrant',abilityName:'Levitate',duration:'gym',series:'Kanto',gym:2,status:'active'},{id:'expired',type:'abilityGrant',abilityName:'Drizzle',duration:'gym',series:'Kanto',gym:1,status:'active'}];
 g.state.pokemonRecords.push({id:'recipient',name:'Lucario',trainerId:'a',status:'Active',rosterType:'Active',effectBuffs:[]});
 g.state.battleTeams={'Kanto:G2':{a:{locked:true,selected:['one','recipient']}}};
 const D=require('../victory-road-dna-splice'),rows=D.candidates(g.state,'a');assert.ok(rows[0].moves.includes('Spore'));assert.ok(rows[0].abilities.includes('Levitate'));assert.ok(!rows[0].abilities.includes('Drizzle'));
 const choices=[{donorId:'one',pokemonId:'recipient',move:'Spore',ability:'Levitate'}],c=command(g,'claim',choices),before=structuredClone(g);
 assert.equal(R.execute(g,'stranger',c,'2026-11-24').ok,false);
 for(const invalid of [{...choices[0],donorId:'other'},{...choices[0],pokemonId:'one'},{...choices[0],move:'forged'},{...choices[0],ability:'Drizzle'}])assert.equal(R.execute(g,'alice',{...c,choices:[invalid]},'2026-11-24').ok,false);
 assert.deepEqual(g,before);
 const result=R.execute(g,'alice',c,'2026-11-24');assert.equal(result.ok,true,result.reason);const saved=JSON.parse(JSON.stringify(result.game)),state=saved.state,recipient=state.pokemonRecords[2],access=require('../server-team-rules');
 assert.equal(state.pokemonRecords[0].status,'Released');assert.deepEqual(state.players[0].pokemonIds,['recipient']);assert.deepEqual(state.battleTeams,g.state.battleTeams);assert.equal(recipient.effectBuffs.length,2);assert.ok(recipient.effectBuffs.every(b=>b.duration==='permanent'));
 const moves=()=>access.createAccess(state).legalMoveOptionsForPokemon(recipient,state.players[0]).map(m=>m.name),abilities=()=>access.createAccess(state).teambuilderAbilityOptionsForPokemon(recipient);
 assert.ok(moves().includes('Spore'));assert.ok(moves().includes('Aura Sphere'));assert.ok(abilities().includes('Levitate'));assert.ok(abilities().includes('Inner Focus'));
 assert.equal(R.execute(saved,'alice',c,'2026-11-24').duplicate,true);
 const changed=structuredClone(saved);changed.state.pokemonRecords[2].trainerId='other';assert.equal(R.execute(changed,'host',command(changed,'undo-reward'),'now').ok,false);
 const forged=structuredClone(state);forged.pokemonRecords[2].effectBuffs=[];assert.ok(R.snapshotConflict(saved,forged));forged.pokemonRecords[0].status='Active';assert.ok(require('../roster-commands').snapshotConflict(saved,forged));
 const undo=R.execute(saved,'host',command(saved,'undo-reward'),'2026-11-24');assert.equal(undo.ok,true,undo.reason);assert.deepEqual(undo.game.state.pokemonRecords,g.state.pokemonRecords);assert.equal(R.execute(undo.game,'host',command(saved,'undo-reward'),'2026-11-24').duplicate,true);
 state.gym=3;assert.ok(moves().includes('Spore'));assert.ok(abilities().includes('Levitate'));
 state.lingeringStatuses=[{id:'haze',type:'hazeCurse',status:'active',targetPokemonId:'recipient',duration:'permanent',payload:{negateBuffs:true}}];assert.ok(!moves().includes('Spore'));assert.ok(abilities().includes('Inner Focus'));
 state.lingeringStatuses=[];require('../token-control-effects').resolveClearSmog(state,{targetPokemonId:'recipient'},{series:'Kanto',gym:3});assert.ok(!moves().includes('Spore'));assert.ok(!abilities().includes('Levitate'));assert.ok(moves().includes('Aura Sphere'));assert.equal(state.pokemonRecords[0].status,'Released');
});

test('DNA Splice grants remain usable alongside an existing Inheritance identity',()=>{
 const g=fixture('dna-splice');g.state.pokemonRecords[0].effectBuffs=[{type:'inheritance',duration:'permanent',status:'active',moveNames:['Spore'],abilityNames:['Levitate']},{type:'moveGrant',pokemonRecordId:'one',moveNames:['Ice Beam'],duration:'permanent',status:'active'},{type:'abilityGrant',abilityName:'Drizzle',duration:'permanent',status:'active'}];
 g.state.pokemonRecords.push({id:'recipient',name:'Lucario',trainerId:'a',status:'Active',rosterType:'Active',effectBuffs:[{type:'inheritance',duration:'permanent',status:'active',moveNames:['Tackle'],abilityNames:['Static']}]});
 const result=R.execute(g,'alice',command(g,'claim',[{donorId:'one',pokemonId:'recipient',move:'Ice Beam',ability:'Drizzle'}]),'2026-11-24');assert.equal(result.ok,true,result.reason);
 const state=result.game.state,p=state.pokemonRecords[2],a=require('../server-team-rules').createAccess(state);assert.ok(a.legalMoveOptionsForPokemon(p,state.players[0]).some(m=>m.name==='Ice Beam'));assert.ok(a.legalMoveOptionsForPokemon(p,state.players[0]).some(m=>m.name==='Tackle'));assert.ok(a.teambuilderAbilityOptionsForPokemon(p).includes('Drizzle'));assert.ok(a.teambuilderAbilityOptionsForPokemon(p).includes('Static'));
});


test('Tera Crown grants exact permanent all-Type access with authorization, retry, reload, suppression, removal and undo',()=>{
 const g=fixture('tera-crown'),c=command(g,'claim',[{pokemonId:'one'}]),before=structuredClone(g),rules=require('../server-team-rules');
 const allowed=(state,type,id='one')=>rules.createPermissions(state).teambuilderSlotTeraAccess(state.players[0],{pokemonRecordId:id,teraType:type},{slots:[]}).ok;
 assert.equal(allowed(g.state,'Fire'),false);assert.equal(R.execute(g,'stranger',c,'2026-11-24').ok,false);
 for(const choice of [{pokemonId:'other'},{pokemonId:'one',move:'Spore'},{pokemonId:'missing'}])assert.equal(R.execute(g,'alice',{...c,choices:[choice]},'2026-11-24').ok,false);assert.deepEqual(g,before);
 const result=R.execute(g,'alice',c,'2026-11-24');assert.equal(result.ok,true,result.reason);const saved=JSON.parse(JSON.stringify(result.game)),buff=saved.state.pokemonRecords[0].effectBuffs[0];assert.equal(buff.type,'teraCrown');assert.equal(buff.duration,'permanent');assert.equal(buff.clearable,true);
 for(const type of require('../shop-choice-data').shopChoicePokemonTypes)assert.equal(allowed(saved.state,type),true,type);assert.equal(allowed(saved.state,'Fake'),false);assert.equal(allowed(saved.state,'Fire','other'),false);assert.deepEqual(saved.state.players,g.state.players);
 assert.equal(R.execute(saved,'alice',c,'2026-11-24').duplicate,true);const changed=structuredClone(saved);changed.state.pokemonRecords[0].effectBuffs=[];assert.ok(R.snapshotConflict(saved,changed.state));assert.equal(R.execute(changed,'host',command(changed,'undo-reward'),'now').ok,false);
 const undo=R.execute(saved,'host',command(saved,'undo-reward'),'2026-11-24');assert.equal(undo.ok,true,undo.reason);assert.deepEqual(undo.game.state.pokemonRecords,g.state.pokemonRecords);assert.equal(allowed(undo.game.state,'Fire'),false);assert.equal(R.execute(undo.game,'host',command(saved,'undo-reward'),'now').duplicate,true);
 saved.state.gym=3;assert.equal(allowed(saved.state,'Fire'),true);saved.state.lingeringStatuses=[{id:'haze',type:'hazeCurse',status:'active',targetPokemonId:'one',duration:'permanent',payload:{negateBuffs:true}}];assert.equal(allowed(saved.state,'Fire'),false);saved.state.lingeringStatuses=[];assert.equal(allowed(saved.state,'Fire'),true);require('../token-control-effects').resolveClearSmog(saved.state,{targetPokemonId:'one'},{series:'Kanto',gym:3});assert.equal(allowed(saved.state,'Fire'),false);
});

for(const mode of ['move','ability','both'])test('Masterpiece '+mode+' grants atomically with exact-once payment/refund, retries and dependency guards',()=>{
 const g=fixture('masterpiece');g.state.players[0].balance=6000;const choice={pokemonId:'one',...(mode!=='ability'?{move:'Shell Smash'}:{}),...(mode!=='move'?{ability:'Huge Power'}:{})},c=command(g,'claim',[choice]),before=structuredClone(g),cost=mode==='both'?5000:0;
 assert.equal(R.execute(g,'stranger',c,'now').ok,false);assert.equal(R.execute(g,'alice',{...c,choices:[{...choice,pokemonId:'other'}]},'now').ok,false);assert.equal(R.execute(g,'alice',{...c,choices:[{...choice,ability:'Wonder Guard'}]},'now').ok,false);
 const poor=structuredClone(g);poor.state.players[0].balance=0;assert.equal(R.execute(poor,'alice',c,'now').ok,mode!=='both');assert.deepEqual(g,before);
 const result=R.execute(g,'alice',c,'now');assert.equal(result.ok,true,result.reason);const saved=JSON.parse(JSON.stringify(result.game));assert.equal(saved.state.players[0].balance,6000-cost);assert.equal(saved.state.pokemonRecords[0].effectBuffs.length,mode==='both'?2:1);assert.ok(saved.state.pokemonRecords[0].effectBuffs.every(b=>b.sourceName==='Masterpiece'));
 assert.equal(R.execute(saved,'alice',c,'now').duplicate,true);assert.equal(saved.state.players[0].balance,6000-cost);assert.equal(R.execute(saved,'alice',{...c,choices:[{pokemonId:'one',move:'Tackle'}]},'now').ok,false);
 const changed=structuredClone(saved);changed.state.pokemonRecords[0].name='Kadabra';assert.equal(R.execute(changed,'host',command(changed,'undo-reward'),'now').ok,false);
 if(cost){const later=structuredClone(saved);later.state.players[0].balance+=10;assert.equal(R.execute(later,'host',command(later,'undo-reward'),'now').ok,false);assert.ok(R.snapshotConflict(saved,later.state));}
 const undo=R.execute(saved,'host',command(saved,'undo-reward'),'now');assert.equal(undo.ok,true,undo.reason);assert.equal(undo.game.state.players[0].balance,6000);assert.deepEqual(undo.game.state.pokemonRecords,g.state.pokemonRecords);assert.equal(R.execute(undo.game,'host',command(saved,'undo-reward'),'now').duplicate,true);
});

for(const slice of ['inheritance','dna-splice'])for(const choice of ['claim','pass']){
 test(slice+' Rescue Shelter '+choice+' locks both targets, persists, and supports ordered host undo',()=>{
  let g=fixture(slice);
  g.state.players.push({id:'b',siteUserId:'breeder',name:'Breeder',trainerClass:'Breeder',balance:0,inventory:[],perks:['Tax Collector']});
  const tax=require('../perk-tax-collector');
  tax.open(g.state);tax.current(g.state).marks.push({id:'mastery-mark',playerId:'b',targetId:'a',status:'active'});
  g.members.push({userId:'breeder',role:'player'});
  g.state.pokemonRecords.push({id:'recipient',name:'Lucario',trainerId:'a',rosterType:'Active',status:'Active',effectBuffs:[]});
  const initial=structuredClone(g.state.pokemonRecords);
  const donor=require('../victory-road-dna-splice').candidates(g.state,'a').find(p=>p.pokemonId==='one');
  const selection={donorId:'one',pokemonId:'recipient',...(slice==='dna-splice'?{move:donor.moves[0],ability:donor.abilities[0]}:{})};
  const req=command(g,'claim',[selection]),accept=r=>{assert.ok(r.ok,r.reason||r.error);g=JSON.parse(JSON.stringify(r.game));};
  accept(R.execute(g,'alice',req,'2026-12-13'));
  assert.ok(R.execute(g,'alice',req,'retry').duplicate);assert.deepEqual(g.state.pokemonRecords,initial);
  assert.equal(g.victoryRoad.grants.length,0);
  assert.deepEqual(tax.current(g.state).charges,[]);
  const event=g.state.interactionEvents[0],reply={command:'shelter-response',choice,playerId:'b',activityId:event.id,requestId:'answer',expectedVersion:g.version};
  const roster=require('../roster-commands');
  assert.equal(roster.execute(g,'alice',reply,'later').ok,false);
  accept(roster.execute(g,'breeder',reply,'2026-12-13'));
  assert.ok(roster.execute(g,'breeder',reply,'retry').duplicate);
  const rescued=choice==='claim';
  assert.equal(g.state.pokemonRecords[0].rosterType,rescued?'Daycare':'Released');
  assert.equal(g.state.pokemonRecords.at(-1).effectBuffs.length,rescued?0:slice==='dna-splice'?2:1);
  assert.equal(tax.current(g.state).charges.length,rescued?0:1);
  assert.deepEqual(g.state.players.map(p=>p.balance),rescued?[0,0]:[-750,750]);
  assert.equal(g.victoryRoad.rolls[0].rewardStatus,'completed');
  const decisions=g.undoFoundation.decisions;
  const undo=d=>require('../undo-commands').execute(g,'host',{command:'undo',decisionId:d.id,requestId:'undo-'+d.id,expectedVersion:g.version},'later');
  assert.equal(undo(decisions.at(-1)).ok,false);
  accept(R.execute(g,'host',command(g,'undo-reward'),'later'));
  assert.deepEqual(tax.current(g.state).charges,[]);
  assert.deepEqual(g.state.players.map(p=>p.balance),[0,0]);
  assert.equal(R.execute(g,'alice',{...req,requestId:'new',expectedVersion:g.version},'retry').ok,false);
  accept(undo(decisions.at(-1)));
  assert.deepEqual(g.state.interactionEvents[0],event);
  accept(undo(decisions[0]));
  assert.deepEqual(g.state.pokemonRecords,initial);
  accept(R.execute(g,'alice',{...req,requestId:'replay',expectedVersion:g.version},'replay'));
  assert.equal(g.state.interactionEvents[0].status,'open');
 });
}

test('Painter sees each new permanent Masterpiece customization once and undo withdraws both opportunities',()=>{
 const g=fixture('masterpiece'),copy=require('../class-copy-customization');
 g.state.players[0].balance=5000;
 g.state.players.push({id:'b',siteUserId:'bob',trainerClass:'Painter',trainerClassInstanceId:'paint'});
 const c=command(g,'claim',[{pokemonId:'one',move:'Shell Smash',ability:'Huge Power'}]);
 const result=R.execute(g,'alice',c,'now');assert.ok(result.ok,result.reason);
 assert.equal(g.painterCopyOffers,undefined);
 const saved=JSON.parse(JSON.stringify(result.game));
 assert.deepEqual(saved.painterCopyOffers.map(o=>[o.playerId,o.kind,o.name]).sort(),[['b','ability','Huge Power'],['b','move','Shell Smash']]);
 assert.ok(saved.painterCopyOffers.every(o=>copy.sourceEligible(saved,o)));
 copy.capture(saved,[{pokemonId:'one',applicationId:g.victoryRoad.rolls[0].id}], 'later');
 assert.equal(saved.painterCopyOffers.length,2);
 const undone=R.execute(saved,'host',command(saved,'undo-reward'),'later');assert.ok(undone.ok,undone.reason);
 assert.ok(saved.painterCopyOffers.every(o=>!copy.sourceEligible(undone.game,o)));
});

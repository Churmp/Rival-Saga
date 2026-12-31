'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const runtime = require('../temporary-action-runtime.js');
const commands = require('../temporary-action-commands.js');
const timing = require('../provisional-declaration-runtime.js');
const undo = require('../undo-commands.js');
const effects = require('../token-control-effects.js');
function fixture(type = 'black-market') {
  const game = {id:'temp',version:1,members:[{userId:'host',role:'owner'},{userId:'actor',role:'player'}],state:{series:'Kanto',gym:3,phaseState:{phase:'action'},players:[{id:'a',name:'A',siteUserId:'actor',balance:10000,inventory:[]}],log:[],globalPokemonRules:{mew:{name:'Mew',status:'Banned'}}}};
  const s = game.state; s.currentPhase = 'action';
  const gym = timing.actionGymState(s,{create:true});
  gym.turnOrderPlayerIds = ['a']; gym.destinationCommit = {id:'reserve',playerId:'a',status:timing.DESTINATION_STATES.ACCEPTED,locationId:type,serviceId:type+'-visit',actionNumber:1};
  runtime.grant(s,{id:'grant',playerId:'a',type,sourceId:'reward',startsAtGym:3,now:'now'});
  return game;
}
const command = (g,speciesName='') => ({command:'visit',playerId:'a',grantId:'grant',speciesName,requestId:'request',expectedVersion:g.version});

for(const [type,fee] of [['reassignment-office',0],['estate-office',2000],['fusion-lab',5000]]){
  test(type+' applies one Tax Collector charge per visit and restores the price and tax together',()=>{
    const g=fixture(type),tax=require('../perk-tax-collector');
    g.state.players.push({id:'b',balance:0,perks:['Tax Collector']});tax.open(g.state);
    tax.current(g.state).marks.push({id:'mark',playerId:'b',targetId:'a',status:'active'});
    const buff={id:'prior',type:'levelBonus',amount:2,duration:'permanent',status:'active'};
    g.state.pokemonRecords=[{id:'one',trainerId:'a',name:'Pikachu',status:'Active',rosterType:'Active',effectBuffs:[buff]},
      {id:'two',trainerId:'a',name:'Lucario',status:'Active',rosterType:'Active',effectBuffs:[]}];
    const c={...command(g),pokemonId:'one',...(type==='reassignment-office'?{moves:[{pokemonId:'one',targetPokemonId:'two',buffId:'prior'}]}:{targetPokemonId:'two'})};
    const result=commands.execute(g,'actor',c,'now',{random:()=>0.9});assert.ok(result.ok,result.error);
    const saved=JSON.parse(JSON.stringify(result.game)),decision=saved.undoFoundation.decisions.at(-1);
    assert.equal(commands.execute(saved,'actor',c,'retry').duplicate,true);
    assert.deepEqual(tax.current(saved.state).charges.map(c=>c.applicationId),[decision.visitId]);
    assert.deepEqual(saved.state.players.map(p=>p.balance),[10000-fee-750,750]);
    const undone=undo.execute(saved,'host',{command:'undo',decisionId:decision.id,requestId:'undo',expectedVersion:saved.version},'later');
    assert.ok(undone.ok,undone.error);assert.deepEqual(undone.game.state.players,g.state.players);
    assert.deepEqual(undone.game.state.pokemonRecords,g.state.pokemonRecords);assert.deepEqual(tax.current(undone.game.state).charges,[]);
  });
}

test('Sanctions are species-wide, two-Gym restrictions preserve immunity and undo after reload',()=>{
  const g=fixture('sanctions-office');g.state.players.push({id:'b',name:'B',balance:0,inventory:[],perks:['Insurance Fraud']});
  g.state.pokemonRecords=[{id:'one',name:'Pikachu',trainerId:'a',rosterType:'Active'},{id:'copy',name:'Pikachu',trainerId:'b',rosterType:'Active'},{id:'two',name:'Lucario',trainerId:'b',rosterType:'Active'}];
  const c={...command(g),sanction:'restrain',targetIds:['one','two']};
  const r=commands.execute(g,'actor',c,'now',{random:()=>0.9});assert.equal(r.ok,true,r.error);
  const statuses=r.game.state.lingeringStatuses;assert.equal(statuses.length,2);
  assert.equal(r.game.state.players[1].balance,0);
  assert.equal(statuses[0].applicationScope,'globalSpecies');assert.equal(statuses[0].expiresAtGym,5);
  assert.ok(statuses.find(s=>s.targetPokemonName==='Pikachu').affectedRosterInstanceIds.includes('copy'));
  assert.equal(effects.activeStatuses(r.game.state,{series:'Kanto',gym:5,phase:'start'}).length,0);
  const reloaded=JSON.parse(JSON.stringify(r.game)),d=reloaded.undoFoundation.decisions[0];
  const u=undo.execute(reloaded,'host',{command:'undo',decisionId:d.id,requestId:'undo-sanction',expectedVersion:reloaded.version},'later');assert.equal(u.ok,true,u.error);
  assert.deepEqual(u.game.state.lingeringStatuses,g.state.lingeringStatuses);
  const duplicate={...c,targetIds:['one','copy']};assert.equal(commands.execute(g,'actor',duplicate,'now').ok,false);
  effects.resolveRageCandyBar(g.state,{targetPokemonId:'copy',actorPlayerId:'b'},{series:'Kanto',gym:3});
  const immune=commands.execute(g,'actor',c,'now',{random:()=>0.9});assert.equal(immune.ok,true,immune.error);
  assert.ok(immune.game.state.lingeringStatuses.find(s=>s.type==='restrict' && s.targetPokemonName==='Pikachu').excludedRosterInstanceIds.includes('copy'));
});

test('Sanctions Ban observes Unban protection and Substitute; League requires each rival',()=>{
  const g=fixture('sanctions-office');g.state.players.push({id:'b',name:'B',balance:0,perks:['Insurance Fraud'],inventory:[]},{id:'c',name:'C',inventory:[]});
  g.state.pokemonRecords=[{id:'p',name:'Pikachu',trainerId:'b',rosterType:'Active'},{id:'q',name:'Lucario',trainerId:'c',rosterType:'Active'}];
  const c={...command(g),sanction:'ban',targetIds:['p']};
  effects.createStatus(g.state,{type:'unban-protection',targetPokemonName:'Pikachu',duration:'permanent'},{series:'Kanto',gym:3});
  assert.equal(commands.execute(g,'actor',c,'now').ok,false);
  g.state.lingeringStatuses=[];
  const r=commands.execute(g,'actor',c,'now',{random:()=>0.9});assert.equal(r.ok,true,r.error);assert.equal(r.game.state.players[0].balance,6000);
  assert.equal(r.game.state.lingeringStatuses[0].type,'ban');
  assert.equal(r.game.state.players[1].balance,0);
  g.state.lingeringStatuses=[];
  effects.createStatus(g.state,{type:'substitute-attached',targetPokemonId:'p',targetPokemonName:'Pikachu',duration:'permanent',payload:{blocksNextAffectingEffect:true}},{series:'Kanto',gym:3});
  const blocked=commands.execute(g,'actor',c,'now',{random:()=>0.9});assert.equal(blocked.ok,true,blocked.error);
  assert.ok(!blocked.game.state.lingeringStatuses.some(s=>s.type==='ban'));assert.equal(blocked.game.state.lingeringStatuses[0].status,'consumed');
  g.state.lingeringStatuses=[];
  assert.equal(commands.execute(g,'actor',{...c,sanction:'league',targetIds:['p']},'now').ok,false);
  assert.equal(commands.execute(g,'actor',{...c,sanction:'league',targetIds:['p','q']},'now').ok,true);
});

test('Temporary choice labels hide server IDs while duplicate copies remain distinguishable', () => {
  const options=require('../temporary-action-options.js');
  const roster=[{id:'secret-id-one',name:'Pikachu',trainerId:'a'},{id:'secret-id-two',name:'Pikachu',trainerId:'a'}];
  assert.equal(options.pokemonLabel(roster[0],roster),'Pikachu · Copy 1');
  assert.equal(options.pokemonLabel(roster[1],roster),'Pikachu · Copy 2');
  const s={players:[{id:'a',name:'A'},{id:'b',name:'B',inventory:[{id:'secret-item-one',catalogId:'class-change',name:'Class Change',type:'TOKEN'},{id:'secret-item-two',catalogId:'class-change',name:'Class Change',type:'TOKEN'}]}],pokemonRecords:roster};
  const assets=options.repoOptions(s,'a');assert.equal(assets.length,2);assert.notEqual(assets[0].name,assets[1].name);
  assert.ok(assets.every(a=>!a.name.includes('secret') && !a.name.includes('#')));
  assert.deepEqual(assets.map(a=>a.inventoryId),['secret-item-one','secret-item-two']);
});

test('Indexed temporary labels preserve exact copy order with linear roster reads', () => {
  const options=require('../temporary-action-options.js');
  let reads=0;
  const roster=Array.from({length:150},(_,i)=>({id:'p'+i,trainerId:'t'+(i%5),nickname:i%3===0?'Partner':i%3===1?undefined:'',
    get name(){reads++;return i%2?'Pikachu':'Lucario';},status:i%9===0?'Released':'Active'}));
  const expected=roster.map(p=>options.pokemonLabel(p,roster.filter(r=>r.trainerId===p.trainerId)));
  const previousReads=reads;reads=0;
  const label=options.pokemonLabelsByTrainer(roster);
  assert.deepEqual(roster.map(label),expected);
  assert.ok(reads<previousReads/5,`indexed reads ${reads} vs ${previousReads}`);
  console.log('Temporary label name reads:',previousReads,'to',reads);
  const own=roster.filter(p=>p.trainerId==='t0'),index=options.pokemonLabelIndex(own);
  assert.deepEqual(own.map(index),own.map(p=>options.pokemonLabel(p,own)));
  const assets=options.repoOptions({players:[{id:'a'},{id:'b',inventory:[
    {id:'one',catalogId:'class-change',name:'Class Change',type:'TOKEN',reserved:true},
    {id:'two',catalogId:'class-change',name:'Class Change',type:'TOKEN'}]}]},'a');
  assert.equal(assets[0].name,'Class Change · Copy 2');
});

test('Fusion unions access, permits Apex, consumes donor, preserves history after removal, and supports undo', () => {
  const g=fixture('fusion-lab');
  g.state.pokemonRecords=[{id:'donor',name:'Dracovish',trainerId:'a',status:'Active',rosterType:'Active',effectBuffs:[{id:'forbidden',type:'abilityGrant',abilityName:'Wonder Guard',duration:'permanent',status:'active'}]},
    {id:'host',name:'Lucario',trainerId:'a',status:'Active',rosterType:'Active',level:100,effectBuffs:[]}];
  const c={...command(g),pokemonId:'donor',targetPokemonId:'host'};
  const r=commands.execute(g,'actor',c,'2026-10-22T12:00:00Z',{random:()=>0.9});assert.equal(r.ok,true,r.error);
  const s=r.game.state,[donor,host]=s.pokemonRecords,rules=require('../server-team-rules.js');
  assert.equal(donor.status,'Removed');assert.equal(donor.unrecoverable,true);assert.equal(host.level,100);assert.equal(s.players[0].balance,5000);
  const access=rules.createAccess(s),moves=access.legalMoveOptionsForPokemon(host,s.players[0]).map(m=>m.name);
  assert.ok(moves.includes('Fishious Rend'));assert.ok(moves.includes('Aura Sphere'));
  assert.ok(access.teambuilderAbilityOptionsForPokemon(host).includes('Strong Jaw'));assert.ok(!access.teambuilderAbilityOptionsForPokemon(host).includes('Wonder Guard'));
  assert.equal(require('../temporary-action-options.js').fusionPokemon(s,'a').length,0);
  const reload=JSON.parse(JSON.stringify(r.game)),d=reload.undoFoundation.decisions[0];
  const restored=undo.execute(reload,'host',{command:'undo',decisionId:d.id,requestId:'undo-fusion',expectedVersion:reload.version},'later');
  assert.equal(restored.ok,true,restored.error);assert.deepEqual(restored.game.state.pokemonRecords,g.state.pokemonRecords);
  s.lingeringStatuses=[{id:'haze',type:'hazeCurse',status:'active',targetPokemonId:'host',duration:'permanent',payload:{negateBuffs:true}}];
  assert.ok(!rules.createAccess(s).teambuilderAbilityOptionsForPokemon(host).includes('Strong Jaw'));
  assert.ok(rules.createAccess(s).legalMoveOptionsForPokemon(host,s.players[0]).some(m=>m.name==='Aura Sphere'));
  s.lingeringStatuses=[];assert.equal(effects.resolveClearSmog(s,{targetPokemonId:'host'},{series:s.series,gym:s.gym}).result,'resolved');
  assert.ok(!rules.createAccess(s).teambuilderAbilityOptionsForPokemon(host).includes('Strong Jaw'));
  assert.equal(require('../temporary-action-options.js').fusionPokemon(s,'a').length,0);assert.equal(donor.status,'Removed');
  const forged=structuredClone(s);delete forged.pokemonRecords[1].fusionHistory;assert.ok(commands.snapshotConflict(r.game,forged));
});

test('a Flying Specimen Procurement offers its owner Flock Bonus and the source can be reversed after the choice',t=>{
 const g=fixture('fusion-lab'),s=g.state;
 Object.assign(s.players[0],{trainerClass:'Scientist',trainerClassInstanceId:'sci'});
 s.classStateByPlayerId={a:{className:'Scientist',instanceId:'sci'}};
 require('./double-major-test-fixture')(s,'a','Birdkeeper');
 s.pokemonRecords=['Pikachu','Lucario'].map((name,i)=>({id:'m'+i,name,trainerId:'a',status:'Active',rosterType:'Active'}));
 const typed=require('../class-typed-acquisition-award'),draw=typed.award;
 t.mock.method(typed,'award',(game,pokemon,args)=>{
   if(args.ability==='specimen-procurement'){
     const i=args.pool.findIndex(p=>require('pokemon-showdown').Dex.species.get(p.name).types.includes('Flying'));
     assert.ok(i>=0);args={...args,random:()=>(i+.5)/args.pool.length};
   }
   return draw(game,pokemon,args);
 });
 const result=commands.execute(g,'actor',{...command(g),pokemonId:'m0',targetPokemonId:'m1'},'now');
 assert.ok(result.ok,result.error);let game=result.game;
 const sourceId=game.undoFoundation.decisions.at(-1).id;
 const [offer]=require('../acquisition-reward-choices').offers(game,'a',true);assert.ok(offer);
 const r=require('../roster-commands').execute(game,'actor',{command:offer.command,sourceId:offer.sourceId,pokemonId:offer.pokemonId,playerId:'a',requestId:'flock',choice:'take',expectedVersion:game.version},'now');
 assert.ok(r.ok,r.error);game=JSON.parse(JSON.stringify(r.game));
 for(const id of [game.undoFoundation.decisions.at(-1).id,sourceId]){
   const u=undo.execute(game,'host',{command:'undo',decisionId:id,requestId:'undo-'+id,expectedVersion:game.version},'later');
   assert.ok(u.ok,u.error);game=u.game;
 }
 assert.deepEqual(game.state.pokemonRecords,s.pokemonRecords);
});
test('Scientist City Gate Fusion procures one specimen, survives reload and refunds through source undo',()=>{
  const g=fixture('fusion-lab'),s=g.state;
  Object.assign(s.players[0],{trainerClass:'Scientist',trainerClassInstanceId:'sci'});
  s.classStateByPlayerId={a:{className:'Scientist',instanceId:'sci'}};
  s.pokemonRecords=['Pikachu','Lucario'].map((name,i)=>({id:'m'+i,name,trainerId:'a',status:'Active',rosterType:'Active'}));
  const c={...command(g),pokemonId:'m0',targetPokemonId:'m1'};
  const r=commands.execute(g,'actor',c,'2026-12-15T12:00:00Z');
  assert.ok(r.ok,r.error);
  const saved=JSON.parse(JSON.stringify(r.game)),[donor,host,specimen]=saved.state.pokemonRecords;
  assert.equal(saved.state.pokemonRecords.length,3);
  assert.match(specimen.gameCornerMetadata.battleTier,/^safari(-elite)?$/);
  assert.equal(specimen.acquisitionMetadata.ability,'specimen-procurement');
  assert.equal(effects.resolveClearSmog(saved.state,{targetPokemonId:host.id}).result,'noEffect');
  assert.equal(donor.unrecoverable,true);
  const undone=undo.execute(saved,'host',{command:'undo',decisionId:saved.undoFoundation.decisions[0].id,requestId:'undo-sci',expectedVersion:saved.version},'later');
  assert.ok(undone.ok,undone.error);
  assert.deepEqual(undone.game.state.pokemonRecords,s.pokemonRecords);
  assert.deepEqual(undone.game.scientistSpecimenReplay,saved.scientistSpecimenReplay);
});
test('Fusion rejects unavailable pairs, prior participants and insufficient money without mutation', () => {
  const g=fixture('fusion-lab');g.state.pokemonRecords=[{id:'donor',name:'Pikachu',trainerId:'a'},{id:'host',name:'Lucario',trainerId:'a'}];
  for(const mutate of [s=>s.players[0].balance=4999,s=>s.pokemonRecords[0].fusionHistory={role:'host'},s=>s.pokemonRecords[1].effectBuffs=[{type:'fusion',status:'removed'}],s=>s.pokemonRecords[0].trainerId='rival',s=>s.battleTeams={'Kanto:G3':{a:{selected:['donor']}}}]) {
    const bad=structuredClone(g);mutate(bad.state);const before=structuredClone(bad);
    assert.equal(commands.execute(bad,'actor',{...command(bad),pokemonId:'donor',targetPokemonId:'host'},'now').ok,false);assert.deepEqual(bad,before);
  }
});

test('Demo choices are automatic, nonmutating, and remain closed across mode toggles', () => {
  const g=fixture(); g.state.temporaryActionGrants=[];
  assert.equal(runtime.choices(g.state,'a').length,0);
  g.state.testingTools={freeMode:true}; const before=structuredClone(g.state);
  assert.equal(runtime.choices(g.state,'a').length,9); assert.deepEqual(g.state,before);
  const c={...command(g),grantId:runtime.demoId(g.state,'a','black-market')};
  const r=commands.execute(g,'actor',c,'now');assert.equal(r.ok,true,r.error);
  assert.equal(runtime.choices(r.game.state,'a')[0].status,'closed');
  r.game.state.testingTools.freeMode=false;assert.equal(runtime.available(r.game.state,'a').length,0);
  assert.equal(commands.execute({...g,state:{...g.state,testingTools:{freeMode:false}}},'actor',c,'now').ok,false);
  r.game.state.testingTools.freeMode=true;assert.equal(runtime.choices(r.game.state,'a')[0].status,'closed');
});

test('Reassignment moves exact permanent records and bound Badge reward; reload, undo and replay preserve closure', () => {
  const g=fixture('reassignment-office');
  const buff={id:'buff',type:'levelBonus',amount:3,label:'+3 Levels',duration:'permanent',status:'active',sourceEffectId:'original'};
  const second={id:'badge',type:'badgeReduction',amount:1,label:'Certification',duration:'permanent',status:'active'};
  g.state.pokemonRecords=[{id:'one',name:'Mew',trainerId:'a',effectBuffs:[buff],buffs:['+3 Levels']},{id:'two',name:'Pikachu',trainerId:'a',effectBuffs:[second],buffs:[]}];
  const c={...command(g),pokemonId:'two',moves:[{pokemonId:'one',buffId:'buff',targetPokemonId:'two'},{pokemonId:'two',buffId:'badge',targetPokemonId:'one'}]};
  const r=commands.execute(g,'actor',c,'now',{random:()=>0.2});assert.equal(r.ok,true,r.error);
  const [one,two]=r.game.state.pokemonRecords;
  assert.deepEqual(two.effectBuffs.find(b=>b.id==='buff'),buff);assert.deepEqual(one.effectBuffs,[second]);
  assert.deepEqual(one.buffs,[]);assert.deepEqual(two.buffs,['+3 Levels']);
  const reward=two.effectBuffs.find(b=>b.sourceName==='Reassignment Office');assert.equal(reward.identityBound,true);assert.equal(reward.amount,1);
  assert.equal(require('../temporary-action-options.js').reassignmentOptions(r.game.state,'a').some(b=>b.buffId===reward.id),false);
  assert.equal(r.game.state.players[0].balance,10000);assert.equal(r.outcome.closed,true);
  assert.equal(commands.execute(r.game,'actor',c,'later').duplicate,true);
  const reloaded=JSON.parse(JSON.stringify(r.game)),d=reloaded.undoFoundation.decisions[0];
  const u=undo.execute(reloaded,'host',{command:'undo',decisionId:d.id,requestId:'undo',expectedVersion:reloaded.version},'later');
  assert.equal(u.ok,true,u.error);assert.deepEqual(u.game.state.pokemonRecords,g.state.pokemonRecords);
  timing.actionGymState(u.game.state).destinationCommit=structuredClone(timing.actionGymState(g.state).destinationCommit);
  const replay=commands.execute(u.game,'actor',{...c,requestId:'again',expectedVersion:u.game.version},'later',{random:()=>{throw Error('rerolled');}});
  assert.equal(replay.ok,true,replay.error);assert.equal(replay.outcome.closed,true);
  for(const mutate of [s=>s.pokemonRecords[0].effectBuffs[0].identityBound=true,s=>s.pokemonRecords[0].effectBuffs[0].duration='gym',s=>s.pokemonRecords[1].trainerId='rival',s=>s.pokemonRecords[0].effectBuffs[0].amount=-1]) {
    const bad=structuredClone(g);mutate(bad.state);const before=structuredClone(bad);
    assert.equal(commands.execute(bad,'actor',c,'now').ok,false);assert.deepEqual(bad,before);
  }
  for(const override of [{moves:[]},{moves:[c.moves[0],c.moves[0]]},{pokemonId:'unrelated'},{moves:[{...c.moves[0],targetPokemonId:'one'}]}])assert.equal(commands.execute(g,'actor',{...c,...override},'now').ok,false);
});

test('Repo transfers the exact cooldown-bearing asset at canonical quarter price; undo/replay cannot reroll', () => {
  const g=fixture('repo-office');
  const item={id:'asset',catalogId:'class-change',name:'Class Change',type:'TOKEN',price:1,cooldownUntilGym:7,uses:2,attachedState:{value:'preserve'}};
  g.state.players.push({id:'b',name:'B',inventory:[item]});
  const c={...command(g),ownerId:'b',inventoryId:'asset'};
  const r=commands.execute(g,'actor',c,'now',{random:()=>0.2});assert.equal(r.ok,true,r.error);
  assert.equal(r.game.state.players[0].balance,9350); assert.deepEqual(r.game.state.players[0].inventory[0],item);
  assert.equal(r.game.state.players[1].inventory.length,0); assert.equal(r.outcome.closed,true);
  assert.equal(commands.execute(r.game,'actor',c,'later').duplicate,true);
  const reloaded=JSON.parse(JSON.stringify(r.game)),d=reloaded.undoFoundation.decisions[0];
  const u=undo.execute(reloaded,'host',{command:'undo',decisionId:d.id,requestId:'undo',expectedVersion:reloaded.version},'later');
  assert.equal(u.ok,true,u.error);assert.deepEqual(u.game.state.players[1].inventory[0],item);
  timing.actionGymState(u.game.state).destinationCommit=structuredClone(timing.actionGymState(g.state).destinationCommit);
  const replay=commands.execute(u.game,'actor',{...c,requestId:'replay',expectedVersion:u.game.version},'later',{random:()=>{throw Error('rerolled');}});
  assert.equal(replay.ok,true,replay.error);assert.equal(replay.outcome.closed,true);
  for (const mutate of [s=>s.players[0].balance=0,s=>s.players[1].inventory[0].catalogId='steal-token',s=>s.players[1].inventory[0].type='POKEMON']) {
    const bad=structuredClone(g);mutate(bad.state);const before=structuredClone(bad);
    assert.equal(commands.execute(bad,'actor',c,'now').ok,false);assert.deepEqual(bad,before);
  }
});

test('Reassignment Frontier grants preserve provenance and retarget exact access; original target legality is enforced', () => {
  const g=fixture('reassignment-office');
  const buff={id:'move',type:'moveGrant',mode:'specific-moves',moveNames:['Earthquake'],pokemonRecordId:'one',sourceName:'Battle Frontier',sourceLabel:'STAB Injection',label:'STAB Injection: Earthquake',duration:'permanent',status:'active',sourceEffectId:'original'};
  const ability={id:'ability',type:'abilityGrant',abilityName:'Levitate',sourceName:'Battle Frontier',label:'Ability Injection: Levitate',duration:'permanent',status:'active'};
  g.state.pokemonRecords=[{id:'one',name:'Garchomp',trainerId:'a',effectBuffs:[buff,ability]},{id:'two',name:'Excadrill',trainerId:'a',effectBuffs:[]},{id:'three',name:'Pikachu',trainerId:'a',effectBuffs:[]}];
  const opts=require('../temporary-action-options.js').reassignmentOptions(g.state,'a');
  assert.ok(opts.find(b=>b.buffId==='move').targetIds.includes('two'));assert.ok(!opts.find(b=>b.buffId==='move').targetIds.includes('three'));
  const c={...command(g),pokemonId:'two',moves:[{pokemonId:'one',buffId:'move',targetPokemonId:'two'},{pokemonId:'one',buffId:'ability',targetPokemonId:'two'}]};
  const r=commands.execute(g,'actor',c,'now',{random:()=>0.9});assert.equal(r.ok,true,r.error);
  assert.deepEqual(r.game.state.pokemonRecords[1].effectBuffs.find(b=>b.id==='move'),{...buff,pokemonRecordId:'two'});
  assert.deepEqual(r.game.state.pokemonRecords[1].effectBuffs.find(b=>b.id==='ability'),ability);
  assert.equal(g.state.pokemonRecords[0].effectBuffs.length,2);
  const bad={...c,moves:[{pokemonId:'one',buffId:'move',targetPokemonId:'three'}]};assert.equal(commands.execute(g,'actor',bad,'now').ok,false);
  const illegal=structuredClone(g);illegal.state.pokemonRecords[0].effectBuffs[1].abilityName='Wonder Guard';assert.equal(commands.execute(illegal,'actor',c,'now').ok,false);
  const reloaded=JSON.parse(JSON.stringify(r.game)),d=reloaded.undoFoundation.decisions[0];
  const u=undo.execute(reloaded,'host',{command:'undo',decisionId:d.id,requestId:'undo-access',expectedVersion:reloaded.version},'later');assert.equal(u.ok,true,u.error);assert.deepEqual(u.game.state.pokemonRecords,g.state.pokemonRecords);
});

test('Swap preserves development and species restrictions, cleans current drafts, reloads and undoes', () => {
  const g=fixture('swap-meet');g.state.players.push({id:'b',name:'B',inventory:[]});
  g.state.pokemonRecords=[{id:'one',name:'Mew',trainerId:'a',rosterType:'Active',level:80,buffs:{attack:3},customMoves:['V-create'],log:[]},{id:'two',name:'Pikachu',trainerId:'b',rosterType:'Active',level:72,customAbility:'Levitate',log:[]}];
  g.state.teambuilder={buildsByPlayerId:{a:[{series:'Kanto',gym:3,slots:[{pokemonRecordId:'one',moves:['private']}]}]}};
  g.state.battleTeams={'Kanto:G3':{a:{selected:['one'],badgeBoosts:[2]}}};
  for(const p of g.state.pokemonRecords)p.ownerId=p.trainerId;
  const before=structuredClone(g.state),c={...command(g),pokemonId:'one',targetPokemonId:'two'};
  const r=commands.execute(g,'actor',c,'now',{random:()=>0.9});assert.equal(r.ok,true,r.error);
  assert.equal(r.game.state.players[0].balance,6000);assert.equal(r.game.state.pokemonRecords[0].trainerId,'b');
  assert.equal(r.game.state.pokemonRecords[1].trainerId,'a');assert.deepEqual(r.game.state.pokemonRecords[0].buffs,{attack:3});
  assert.deepEqual(r.game.state.pokemonRecords.map(p=>p.ownerId),['b','a']);
  assert.deepEqual(r.game.state.pokemonRecords[0].customMoves,['V-create']);assert.equal(r.game.state.pokemonRecords[1].customAbility,'Levitate');
  assert.deepEqual(r.game.state.globalPokemonRules,before.globalPokemonRules);
  assert.deepEqual(r.game.state.teambuilder.buildsByPlayerId.a[0].slots,[{pokemonRecordId:''}]);
  assert.deepEqual(r.game.state.battleTeams['Kanto:G3'].a.selected,[]);
  const reload=JSON.parse(JSON.stringify(r.game)),d=reload.undoFoundation.decisions[0];
  const u=undo.execute(reload,'host',{command:'undo',decisionId:d.id,requestId:'undo',expectedVersion:reload.version},'later');
  assert.equal(u.ok,true,u.error);assert.deepEqual(u.game.state.pokemonRecords,before.pokemonRecords);assert.deepEqual(u.game.state.teambuilder,before.teambuilder);
  for(const mutate of [s=>s.pokemonRecords[1].rosterType='Legacy',s=>s.players[0].balance=3999,s=>s.pokemonRecords[0].reserved=true]) {
    const bad=structuredClone(g);mutate(bad.state);const original=structuredClone(bad);
    assert.equal(commands.execute(bad,'actor',c,'now').ok,false);assert.deepEqual(bad,original);
  }
});
test('Black Market: guaranteed token, one Action, paid Unban, no protection, retry and host undo after reload', () => {
  const g = fixture();
  g.state.lingeringStatuses = [{id:'restrict',type:'restrict',status:'active',targetPokemonName:'Mew',series:'Kanto',gym:3,duration:'permanent'}];
  const c = command(g,'Mew'), r = commands.execute(g,'actor',c,'now');
  assert.equal(r.ok,true,r.error);
  const s = r.game.state;
  assert.equal(s.players[0].balance,5000); assert.equal(s.players[0].inventory[0].name,'Unban Token');
  assert.equal(s.globalPokemonRules.mew.status,'Unbanned'); assert.equal(s.lingeringStatuses[0].status,'active');
  assert.equal(s.lingeringStatuses.length,1); assert.equal(timing.actionUsed(timing.actionGymState(s),'a',s),1);
  assert.equal(runtime.available(s,'a').length,0);
  assert.equal(commands.execute(r.game,'actor',c,'later').duplicate,true);
  const reloaded = JSON.parse(JSON.stringify(r.game));
  const d = reloaded.undoFoundation.decisions[0];
  const reversed = undo.execute(reloaded,'host',{command:'undo',decisionId:d.id,requestId:'undo',expectedVersion:reloaded.version},'later');
  assert.equal(reversed.ok,true,reversed.error);
  assert.equal(reversed.game.state.players[0].balance,10000); assert.equal(reversed.game.state.players[0].inventory.length,0);
  assert.equal(reversed.game.state.globalPokemonRules.mew.status,'Banned'); assert.equal(runtime.available(reversed.game.state,'a').length,1);
  assert.equal(timing.actionUsed(timing.actionGymState(reversed.game.state),'a',reversed.game.state),0);
});
test('Black Market: no banned species required; invalid payment, authority, reservation and forged grants fail atomically', () => {
  const g=fixture(); g.state.globalPokemonRules={};
  assert.equal(commands.execute(g,'actor',command(g),'now').ok,true);
  for (const [mutate,user] of [[x=>x.state.players[0].balance=100,'actor'],[x=>{},'host'],[x=>timing.actionGymState(x.state).destinationCommit=null,'actor']]) {
    const bad=fixture();mutate(bad);const before=structuredClone(bad);
    assert.equal(commands.execute(bad,user,command(bad,'Mew'),'now').ok,false);assert.deepEqual(bad,before);
  }
  const forged=structuredClone(g.state);forged.temporaryActionGrants=[];assert.ok(commands.snapshotConflict(g,forged));
});
test('Grant lifecycle: scoped availability, explicit lifetime, idempotent award and persisted closure rolls', () => {
  const s=fixture('repo-office').state;
  const grant=s.temporaryActionGrants[0];
  assert.equal(runtime.available(s,'other').length,0);
  const first=runtime.finish(s,'grant','one',()=>0.33,'now');assert.equal(first.closed,false);
  assert.equal(runtime.finish(s,'grant','one',()=>{throw Error('must not reroll');},'later'),first);
  assert.equal(runtime.finish(s,'grant','two',()=>0.49,'later').closed,true);
  assert.equal(runtime.available(s,'a').length,0);assert.equal(grant.completedVisits.length,2);
  for(const [series,gym,expected] of [['Kanto',2,0],['Kanto',3,1],['Kanto',5,1],['Kanto',6,0],['Johto',3,0]]) {
    const state=fixture('vending-machine').state;state.series=series;state.gym=gym;assert.equal(runtime.available(state,'a').length,expected);
  }
  const v=fixture('vending-machine').state;
  for(let i=0;i<3;i++)runtime.finish(v,'grant','v'+i,()=>{throw Error('Vending has no closure roll');},'now');
  assert.equal(runtime.available(v,'a').length,0);
});
test('Unban removes only Ban, grants Ban-only protection and permits subsequent Restrict', () => {
  const s={series:'Kanto',gym:3,lingeringStatuses:[{id:'ban',type:'ban',status:'active',targetPokemonName:'Mew',duration:'permanent'},{id:'restrict',type:'restrict',status:'active',targetPokemonName:'Mew',duration:'permanent'}]};
  const opts={series:'Kanto',gym:3,now:'now'};
  const r=effects.resolveUnban(s,{speciesName:'Mew',selectedStatusId:'ban'},opts);
  assert.equal(r.result,'resolved');assert.equal(s.lingeringStatuses.find(v=>v.id==='restrict').status,'active');assert.equal(r.status.payload.blocksRestrict,false);
  s.lingeringStatuses.find(v=>v.id==='restrict').status='removed';
  assert.equal(effects.resolveRestrict(s,{speciesName:'Mew'},opts).result,'resolved');
  assert.equal(effects.resolveUnban(s,{speciesName:'Mew',selectedStatusId:'restrict'},opts).result,'noEffect');
});

test('Estate releases exact donor, replaces access, preserves identity and restores through reload/undo', () => {
  const g=fixture('estate-office');
  const checks=require('./release-reward-test-helpers');checks.addClaimant(g);
  g.state.pokemonRecords=[{id:'donor',name:'Pikachu',trainerId:'a',rosterType:'Active',status:'Active',effectBuffs:[]},
    {id:'recipient',name:'Lucario',trainerId:'a',rosterType:'Active',status:'Active',level:62,types:['Fighting','Steel'],effectBuffs:[{id:'level',type:'levelBonus',amount:3,duration:'permanent',status:'active'}]}];
  const c={...command(g),pokemonId:'donor',targetPokemonId:'recipient'};
  const r=commands.execute(g,'actor',c,'now',{random:()=>0.9});assert.equal(r.ok,true,r.error);
  const s=r.game.state,donor=s.pokemonRecords[0],recipient=s.pokemonRecords[1];
  checks.checkClaim(r.game,donor.id,'professor',game=>checks.correctDecision(game,r.game.undoFoundation.decisions.at(-1).id));
  assert.equal(donor.status,'Released');assert.equal(donor.releaseReason,'Roster release');assert.notEqual(donor.unrecoverable,true);
  assert.equal(s.players[0].balance,8000);assert.equal(s.moneyLedger[0].amount,-2000);assert.equal(timing.actionUsed(timing.actionGymState(s),'a',s),1);
  assert.equal(recipient.name,'Lucario');assert.equal(recipient.level,62);assert.deepEqual(recipient.types,['Fighting','Steel']);
  const access=require('../server-team-rules.js').createAccess(s);
  assert.ok(access.legalMoveOptionsForPokemon(recipient,s.players[0]).some(m=>m.name==='Thunder Shock'));
  assert.ok(!access.legalMoveOptionsForPokemon(recipient,s.players[0]).some(m=>m.name==='Aura Sphere'));
  assert.ok(access.teambuilderAbilityOptionsForPokemon(recipient).includes('Static'));
  assert.ok(!access.teambuilderAbilityOptionsForPokemon(recipient).includes('Inner Focus'));
  const forged=structuredClone(s);forged.pokemonRecords[1].effectBuffs.pop();assert.ok(commands.snapshotConflict(r.game,forged));
  const issues=require('../server-team-rules.js').accessIssues(s,'a',{slots:[{pokemonRecordId:'recipient',moves:['Aura Sphere'],ability:'Inner Focus'}]});
  assert.ok(issues.some(i=>i.severity==='error' && /Ability/.test(i.message)));assert.ok(issues.some(i=>/move/.test(i.message)));
  assert.equal(commands.execute(r.game,'actor',c,'later').duplicate,true);
  const reloaded=JSON.parse(JSON.stringify(r.game)),d=reloaded.undoFoundation.decisions[0];
  const u=undo.execute(reloaded,'host',{command:'undo',decisionId:d.id,requestId:'undo-estate',expectedVersion:reloaded.version},'later');
  assert.equal(u.ok,true,u.error);assert.deepEqual(u.game.state.pokemonRecords,g.state.pokemonRecords);assert.equal(u.game.state.players[0].balance,10000);
});

test('Estate Inheritance follows Haze suppression, expiry and Clear Smog removal without reviving donor', () => {
  const g=fixture('estate-office');g.state.pokemonRecords=[{id:'donor',name:'Pikachu',trainerId:'a',effectBuffs:[]},{id:'recipient',name:'Lucario',trainerId:'a',effectBuffs:[]}];
  const r=commands.execute(g,'actor',{...command(g),pokemonId:'donor',targetPokemonId:'recipient'},'2026-10-22T12:00:00Z',{random:()=>0.9});assert.equal(r.ok,true,r.error);
  const s=r.game.state,recipient=s.pokemonRecords[1],rules=require('../server-team-rules.js');
  s.lingeringStatuses=[{id:'haze',type:'hazeCurse',status:'active',targetPokemonId:'recipient',duration:'permanent',payload:{negateBuffs:true}}];
  assert.ok(rules.createAccess(s).teambuilderAbilityOptionsForPokemon(recipient).includes('Inner Focus'));
  assert.ok(rules.createAccess(s).legalMoveOptionsForPokemon(recipient,s.players[0]).some(m=>m.name==='Aura Sphere'));
  s.lingeringStatuses[0].status='expired';assert.ok(rules.createAccess(s).teambuilderAbilityOptionsForPokemon(recipient).includes('Static'));
  const cleared=effects.resolveClearSmog(s,{targetPokemonId:'recipient'},{series:s.series,gym:s.gym});assert.equal(cleared.result,'resolved');
  assert.ok(rules.createAccess(s).teambuilderAbilityOptionsForPokemon(recipient).includes('Inner Focus'));assert.equal(s.pokemonRecords[0].status,'Released');
});

test('Estate rejects unavailable, same, rival and team-selected donors atomically', () => {
  const g=fixture('estate-office');g.state.pokemonRecords=[{id:'donor',name:'Pikachu',trainerId:'a',effectBuffs:[]},{id:'recipient',name:'Lucario',trainerId:'a',effectBuffs:[]}];
  for(const mutate of [s=>s.players[0].balance=1999,s=>s.pokemonRecords[0].trainerId='rival',s=>s.pokemonRecords[0].status='Released',s=>s.pokemonRecords[0].reserved=true,
    s=>s.battleTeams={'Kanto:G3':{a:{selected:['donor']}}}]) {
    const bad=structuredClone(g);mutate(bad.state);const before=structuredClone(bad);
    assert.equal(commands.execute(bad,'actor',{...command(bad),pokemonId:'donor',targetPokemonId:'recipient'},'now').ok,false);assert.deepEqual(bad,before);
  }
  assert.equal(commands.execute(g,'actor',{...command(g),pokemonId:'donor',targetPokemonId:'donor'},'now').ok,false);
});

test('Inheritance includes donor added access with original expiry, exact grants and chained identity', () => {
  const g=fixture('estate-office');
  const permanent={id:'permanent-move',type:'moveGrant',mode:'specific-moves',moveNames:['Spore'],pokemonRecordId:'donor',duration:'permanent',status:'active'};
  const temporary={id:'temporary-ability',type:'abilityGrant',abilityName:'Levitate',duration:'gym',series:'Kanto',gym:3,status:'active'};
  g.state.pokemonRecords=[{id:'donor',name:'Pikachu',trainerId:'a',effectBuffs:[permanent,temporary],buffs:['Ability: Intimidate','Ability: Levitate']},
    {id:'recipient',name:'Lucario',trainerId:'a',effectBuffs:[]},{id:'third',name:'Garchomp',trainerId:'a',effectBuffs:[]}];
  g.state.players[0].moveAccessGrants=[{id:'exact',pokemonRecordId:'donor',moveNames:['Recover'],duration:'permanent',status:'active'},
    {id:'unrelated',pokemonRecordId:'third',moveNames:['Aeroblast'],duration:'permanent',status:'active'}];
  const c={...command(g),pokemonId:'donor',targetPokemonId:'recipient'},r=commands.execute(g,'actor',c,'2026-10-22T12:00:00Z',{random:()=>0.9});
  assert.equal(r.ok,true,r.error);const s=r.game.state,p=s.pokemonRecords[1],rules=require('../server-team-rules.js');
  const moves=()=>rules.createAccess(s).legalMoveOptionsForPokemon(p,s.players[0]).map(m=>m.name);
  const abilities=()=>rules.createAccess(s).teambuilderAbilityOptionsForPokemon(p);
  assert.ok(moves().includes('Spore'));assert.ok(moves().includes('Recover'));assert.ok(!moves().includes('Aeroblast'));
  assert.ok(abilities().includes('Levitate'));assert.ok(abilities().includes('Intimidate'));
  assert.deepEqual(s.pokemonRecords[0].effectBuffs,[permanent,temporary]);
  const reloaded=JSON.parse(JSON.stringify(r.game)),d=reloaded.undoFoundation.decisions[0];
  const u=undo.execute(reloaded,'host',{command:'undo',decisionId:d.id,requestId:'custom-undo',expectedVersion:reloaded.version},'later');
  assert.equal(u.ok,true,u.error);assert.deepEqual(u.game.state.pokemonRecords,g.state.pokemonRecords);
  // A second inheritance copies the effective donor identity, not Lucario's native list.
  timing.actionGymState(s).destinationCommit={id:'next',playerId:'a',status:timing.DESTINATION_STATES.ACCEPTED,locationId:'estate-office',serviceId:'estate-office-visit',actionNumber:2};
  const chain=commands.execute(r.game,'actor',{...c,pokemonId:'recipient',targetPokemonId:'third',requestId:'chain',expectedVersion:r.game.version},'2026-10-22T12:01:00Z',{random:()=>0.9});
  assert.equal(chain.ok,true,chain.error);const cs=chain.game.state,cp=cs.pokemonRecords[2];
  assert.ok(rules.createAccess(cs).legalMoveOptionsForPokemon(cp,cs.players[0]).some(m=>m.name==='Spore'));
  assert.ok(!rules.createAccess(cs).legalMoveOptionsForPokemon(cp,cs.players[0]).some(m=>m.name==='Aura Sphere'));
  cs.gym=4;assert.ok(!rules.createAccess(cs).teambuilderAbilityOptionsForPokemon(cp).includes('Levitate'));
  assert.ok(rules.createAccess(cs).teambuilderAbilityOptionsForPokemon(cp).includes('Intimidate'));
  s.gym=4;assert.ok(!abilities().includes('Levitate'));assert.ok(moves().includes('Spore'));
  effects.resolveClearSmog(s,{targetPokemonId:p.id},{series:s.series,gym:s.gym});assert.ok(!moves().includes('Spore'));assert.ok(abilities().includes('Inner Focus'));
});

for(const compare of [false,true])test('Fusion Lab · Lucky Break on '+(compare?'Specimen Procurement':'the subsequent Fighting Draw'),t=>{
 const g=fixture('fusion-lab'),s=g.state,scientist=require('../class-scientist'),picks=require('../class-bonus-choice');
 Object.assign(s.players[0],{trainerClass:'Scientist',trainerClassInstanceId:'sci',perks:['Lucky Break']});
 s.classStateByPlayerId={a:{className:'Scientist',instanceId:'sci'}};
 require('./double-major-test-fixture')(s,'a','Blackbelt');
 s.pokemonRecords=['Pikachu','Lucario'].map((name,i)=>({id:'m'+i,name,trainerId:'a',status:'Active',rosterType:'Active'}));
 require('../team-rule-context').syncOwnershipLists(s);
 const pool=scientist.specimenPool(s,'a'),i=pool.findIndex(row=>require('../class-typed-acquisition-pool').matchesType(row.name,'Fighting'));
 assert.ok(i>=0);
 const key=JSON.stringify([s.series,s.gym,'a',JSON.stringify(['fusion-lab','grant',1])]);
 g.scientistSpecimenReplay={[key]:{sample:(i+.5)/pool.length}};
 const checked=r=>{assert.ok(r.ok,r.error);return JSON.parse(JSON.stringify(r.game));};
 let next=checked(commands.execute(g,'actor',{...command(g),pokemonId:'m0',targetPokemonId:'m1'},'now'));
 const choose=choice=>next=checked(require('../roster-commands').execute(next,'actor',{command:picks.type,playerId:'a',
   choice,stepId:picks.view(next,['a']).stepId,requestId:'choose-'+next.version,expectedVersion:next.version},'now'));
 assert.equal(picks.view(next,['a']).name,pool[i].name);
 assert.ok(!next.fightingDrawReplay);
 if(compare){choose('compare');choose('original');}
 else{
   choose('pass');assert.equal(picks.pending(next.state).title,'Fighting Draw');
   choose('compare');choose('reroll');
 }
 assert.equal(picks.pending(next.state),undefined);
 assert.deepEqual(next.state.pokemonRecords.slice(2).map(p=>p.acquisitionMetadata.ability),['specimen-procurement','fighting-draw']);
 assert.equal(next.state.players[0].balance,5000);
 assert.equal(next.state.luckyBreakWheelUses.length,1);
 for(let i=0;i<(compare?3:4);i++)next=checked(undo.execute(next,'host',{command:'undo',decisionId:next.undoFoundation.decisions.findLast(d=>d.status==='available').id,
   requestId:'reverse-'+i,expectedVersion:next.version},'later'));
 assert.deepEqual(next.state.pokemonRecords,s.pokemonRecords);
 assert.deepEqual(next.state.players,s.players);
});

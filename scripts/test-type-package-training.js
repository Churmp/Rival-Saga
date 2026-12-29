'use strict';
const test=require('node:test'), assert=require('node:assert/strict');
const training=require('../type-package-training');
const teams=require('../player-team-commands');
const undo=require('../undo-commands');
const now='2026-12-14T20:00:00Z';
const fixture=require('./type-package-training-fixture');
test('First save allows an ordinary roster but cannot seed custom Abilities',()=>{
  assert.equal(training.snapshotConflict({state:null},{pokemonRecords:[{id:'new'}]}),'');
  assert.match(training.snapshotConflict({state:null},{pokemonRecords:[{id:'new',customAbility:'Wonder Guard'}]}),/custom Ability/);
});
const cmd={command:'type-package-training',requestId:'train',playerId:'a',acquisitionId:'primary',recipientId:'p0',
  materialIds:['p1','p2'],source:'listed',trait:'Wonder Guard',expectedVersion:1};
function run(g,c=cmd,user='alice') {
  const result=teams.execute(g,user,{...c,expectedVersion:g.version},now);
  assert.equal(result.ok,true,result.error);
  return JSON.parse(JSON.stringify(result.game));
}
function reverse(g) {
  const d=g.undoFoundation.decisions.findLast(d=>d.status==='available');
  const r=undo.execute(g,'host',{command:'undo',decisionId:d.id,requestId:'undo'+d.id,expectedVersion:g.version},now);
  assert.equal(r.ok,true,r.error);return r.game;
}
for(const choice of [{source:'move',trait:'Bug Bite'},{source:'listed',trait:'Swarm'}]){
  test('Painter can copy Type Package '+choice.trait+' and correct both decisions in order',()=>{
    let g=fixture(true);
    const painter=g.state.players.find(p=>p.id==='b');
    Object.assign(painter,{trainerClass:'Painter',balance:3000});
    g.state.classStateByPlayerId.b.className='Painter';
    g.state.pokemonRecords.push({id:'canvas',name:'Ditto',trainerId:'b',status:'Active',rosterType:'Active'});
    g=run(g,{...cmd,...choice});
    const original=g.undoFoundation.decisions.at(-1);
    const copy=require('../class-copy-customization');
    const [offer]=copy.offers(g,'b');
    assert.equal(offer.name,choice.trait);
    g=run(g,{command:'painter-copy',choice:'copy',requestId:'copy',offerId:offer.id,pokemonId:'canvas',playerId:'b'},'bob');
    assert.equal(g.state.players.find(p=>p.id==='b').balance,1000);
    assert.match(training.reason(g,original),/Painter/);
    g=reverse(g);
    assert.equal(g.state.players.find(p=>p.id==='b').balance,3000);
    assert.equal(copy.offers(g,'b').length,1);
    g=reverse(g);
    assert.deepEqual(copy.offers(g,'b'),[]);
    assert.equal(g.state.players[0].balance,30000);
  });
}
test('listed and donor Wonder Guard pay once, persist independently and undo in order',()=>{
  let g=fixture();
  const before=structuredClone(g.state.pokemonRecords);
  const first={...cmd,materialIds:['p3','p4']};
  g=run(g,first);
  assert.ok(teams.execute(g,'alice',first,now).duplicate);
  assert.equal(g.state.players[0].balance,25000);
  assert.equal(training.options(g,'a')[0].listed.includes('Wonder Guard'),false);
  const second={...cmd,requestId:'donate',source:'donor',donorId:'p1',recipientId:'p5'};
  g=run(g,second);
  assert.equal(g.state.players[0].balance,17500);
  g.state.players[0].trainerClass='Sage';
  const recipient=g.state.pokemonRecords[5];
  assert.ok(require('../server-team-rules').createAccess(g.state).teambuilderAbilityOptionsForPokemon(recipient).includes('Wonder Guard'));
  g.state.players[0].trainerClass='Bug Catcher';
  g=reverse(reverse(g));
  assert.deepEqual(g.state.pokemonRecords,before);
  assert.equal(g.state.moneyLedger.length,0);
  assert.equal(g.state.players[0].balance,30000);
  assert.ok(training.options(g,'a')[0].listed.includes('Wonder Guard'));
});
test('Engineer and Double Major Birdkeeper each spend and recover their own listed Wind Power',()=>{
  let game=fixture();
  const primary=require('../class-change').replace(game.state,'a','Engineer',{sourceEventId:'engineer',phase:'action',now});
  const secondary=require('./double-major-test-fixture')(game.state,'a','Birdkeeper').instanceId;
  const species=['Caterpie','Magnemite','Klink','Pidgey','Rattata','Pikachu'];
  game.state.pokemonRecords.forEach((record,i)=>Object.assign(record,{name:species[i],currentSpecies:species[i]}));
  require('../team-rule-context').syncOwnershipLists(game.state,'a');
  const initialRoster=structuredClone(game.state.pokemonRecords);
  function listed(current){
    const offers=require('../player-delivery').project(current,'alice').private.typePackageTraining;
    return Object.fromEntries(offers.map(o=>[o.className,o.listed.includes('Wind Power')]));
  }
  assert.deepEqual(listed(game),{Engineer:true,Birdkeeper:true});
  const engineer={...cmd,acquisitionId:primary,recipientId:'p5',trait:'Wind Power',expectedPrice:5000};
  const birdkeeper={...cmd,acquisitionId:secondary,materialIds:['p3','p4'],requestId:'birdkeeper',trait:'Wind Power',expectedPrice:7500};
  const wrongMaterials=teams.execute(game,'alice',{...birdkeeper,materialIds:engineer.materialIds},now);
  assert.match(wrongMaterials.error,/matching either Class type/i);
  game=run(game,engineer);
  assert.deepEqual(listed(game),{Engineer:false,Birdkeeper:true});
  const afterEngineer=structuredClone(game.state.pokemonRecords);
  game=run(game,birdkeeper);
  assert.deepEqual(listed(game),{Engineer:false,Birdkeeper:false});
  assert.equal(game.state.pokemonRecords[0].effectBuffs[0].classInstanceId,secondary);
  assert.equal(game.state.pokemonRecords[5].effectBuffs[0].classInstanceId,primary);
  assert.equal(game.state.players[0].balance,17500);
  game=reverse(game);
  assert.deepEqual(listed(game),{Engineer:false,Birdkeeper:true});
  assert.deepEqual(game.state.pokemonRecords,afterEngineer);
  assert.equal(game.state.players[0].balance,25000);
  game=reverse(game);
  assert.deepEqual(listed(game),{Engineer:true,Birdkeeper:true});
  assert.deepEqual(game.state.pokemonRecords,initialRoster);
  assert.equal(game.state.players[0].balance,30000);
  assert.deepEqual(game.state.moneyLedger,[]);
});

test('regaining Bug Catcher refreshes its listed Ability while preserving earlier training',()=>{
  let game=run(fixture());
  const change=require('../class-change');
  change.replace(game.state,'a','Sage',{sourceEventId:'leave-package',phase:'action',now});
  assert.deepEqual(training.view(game,'a'),[]);
  const acquired=change.finalize(game,'a','Bug Catcher',{id:'regain-package'},
    {sourceEventId:'regain-package',phase:'action',now});
  assert.equal(acquired.status,'completed');
  const [offer]=training.view(game,'a');
  assert.equal(offer.acquisitionId,acquired.classInstanceId);
  assert.notEqual(offer.acquisitionId,cmd.acquisitionId);
  assert.ok(offer.listed.includes(cmd.trait));
  const next={...cmd,recipientId:'p5',materialIds:['p3','p4'],requestId:'train-again',expectedVersion:game.version};
  const before=structuredClone(game);
  assert.equal(teams.execute(game,'alice',next,now).ok,false);
  assert.deepEqual(game,before);
  game=run(game,{...next,acquisitionId:offer.acquisitionId});
  assert.ok(!training.view(game,'a')[0].listed.includes(cmd.trait));
  assert.deepEqual([0,5].map(i=>game.state.pokemonRecords[i].effectBuffs[0].classInstanceId),[cmd.acquisitionId,offer.acquisitionId]);
  const restored=reverse(game);
  assert.deepEqual(restored.state.pokemonRecords,before.state.pokemonRecords);
  assert.deepEqual(restored.state.moneyLedger,before.state.moneyLedger);
  assert.ok(training.view(restored,'a')[0].listed.includes(cmd.trait));
});

test('restoring the same Double Major assignment keeps its listed Wonder Guard spent',()=>{
  let game=fixture();
  require('../class-change').replace(game.state,'a','Sage',{sourceEventId:'leave-package',phase:'action',now});
  const secondary=require('./double-major-test-fixture')(game.state,'a','Bug Catcher');
  game=run(game,{...cmd,acquisitionId:secondary.instanceId,materialIds:['p3','p4']});
  game.state.modifierInstances[0].suppressed=true;
  assert.deepEqual(training.view(game,'a'),[]);
  game.state.modifierInstances[0].suppressed=false;
  const [offer]=training.view(game,'a');
  assert.equal(offer.acquisitionId,secondary.instanceId);
  assert.ok(!offer.listed.includes(cmd.trait));
  const next={...cmd,acquisitionId:offer.acquisitionId,requestId:'second',recipientId:'p5',expectedVersion:game.version};
  assert.match(teams.execute(game,'alice',next,now).error,/training source/i);
  game=run(game,{...next,source:'donor',donorId:'p1'});
  assert.equal(game.state.pokemonRecords[5].effectBuffs[0].donorId,'p1');
  assert.ok(!training.view(reverse(game),'a')[0].listed.includes(cmd.trait));
});

test('legacy custom Ability passes once from its donor and honors structured grant lifetime',()=>{
  const game=fixture(),donor=game.state.pokemonRecords.find(p=>p.id==='p2');
  donor.customAbility='wonder-guard';
  assert.equal(training.snapshotConflict(game,structuredClone(game.state)),'');
  const edited=structuredClone(game.state);
  edited.pokemonRecords.find(p=>p.id===donor.id).customAbility='Levitate';
  assert.match(training.snapshotConflict(game,edited),/custom Ability/);
  const purchase={...cmd,source:'donor',donorId:donor.id};
  const saved=run(game,purchase);
  assert.equal(saved.state.pokemonRecords[0].effectBuffs[0].abilityName,'Wonder Guard');
  assert.equal(saved.state.pokemonRecords[0].effectBuffs[0].donorId,donor.id);
  assert.ok(training.view(saved,'a')[0].listed.includes('Wonder Guard'));
  assert.deepEqual(reverse(saved).state.pokemonRecords,game.state.pokemonRecords);
  for(const effect of [
    {type:'abilityGrant',abilityName:'Wonder Guard',status:'removed'},
    {type:'abilityGrant',abilityName:'Wonder Guard',duration:'gym',series:game.state.series,gym:game.state.gym-1},
    {type:'inheritance',status:'active',abilityNames:['Synchronize']}
  ]){
    donor.effectBuffs=[effect];
    const material=training.view(game,'a')[0].materials.find(p=>p.id===donor.id);
    assert.ok(!material.abilities.includes('Wonder Guard'));
    assert.match(teams.execute(game,'alice',purchase,now).error,/training source/i);
  }
});

test('a stale display label cannot pass an ended Ability grant to a Type Package recipient',()=>{
  const game=fixture(),donor=game.state.pokemonRecords.find(p=>p.id==='p2');
  donor.buffs=['Learned Ability: Wonder Guard','Ability: Levitate'];
  const purchase={...cmd,source:'donor',donorId:donor.id};
  const grant={type:'abilityGrant',abilityName:'Wonder Guard',duration:'gym',series:game.state.series,gym:game.state.gym};
  for(const ended of [{...grant,gym:game.state.gym-1},{...grant,status:'removed'}]){
    donor.effectBuffs=[ended];
    const abilities=training.view(game,'a')[0].materials.find(p=>p.id===donor.id).abilities;
    assert.ok(!abilities.includes('Wonder Guard'));
    assert.ok(abilities.includes('Levitate'));
    const before=structuredClone(game);
    assert.match(teams.execute(game,'alice',purchase,now).error,/training source/i);
    assert.deepEqual(game,before);
  }
  donor.effectBuffs.push({...grant,status:'active'});
  const available=training.view(game,'a')[0].materials.find(p=>p.id===donor.id).abilities;
  assert.equal(available.filter(a=>a==='Wonder Guard').length,1);
  const trained=run(game,purchase);
  assert.equal(trained.state.pokemonRecords[0].effectBuffs[0].donorId,donor.id);
  assert.ok(training.view(trained,'a')[0].listed.includes('Wonder Guard'));
  assert.deepEqual(reverse(trained).state.pokemonRecords,game.state.pokemonRecords);
});

test('rentals are unavailable for training and Painted copies cannot pay a release cost',()=>{
  const game=fixture(),state=game.state;
  state.players.push({id:'rival',inventory:[]});
  state.pokemonRecords.push({id:'original',name:'Shedinja',trainerId:'rival',status:'Active',rosterType:'Active'});
  const copy=require('../class-paint-pokemon').snapshot(state,{playerId:'a',targetPlayerId:'rival',pokemonId:'original',
    sourceId:'earlier-paint',classInstanceId:'earlier-painter'},now);
  const rental={...state.pokemonRecords[1],id:'rental',rental:true};
  state.pokemonRecords.push(copy,rental);
  const [offer]=training.view(game,'a');
  assert.ok(offer.recipients.some(p=>p.id===copy.id));
  assert.ok(!offer.recipients.some(p=>p.id===rental.id));
  const before=structuredClone(game);
  for(const id of [copy.id,rental.id]){
    assert.ok(!offer.materials.some(p=>p.id===id));
    assert.equal(teams.execute(game,'alice',{...cmd,materialIds:[id,'p2'],source:'donor',donorId:id},now).ok,false);
  }
  assert.equal(teams.execute(game,'alice',{...cmd,recipientId:rental.id},now).ok,false);
  assert.deepEqual(game,before);
  const trained=run(game,{...cmd,recipientId:copy.id});
  assert.ok(trained.state.pokemonRecords.find(p=>p.id===copy.id).effectBuffs.some(b=>b.abilityName==='Wonder Guard'));
  assert.deepEqual(trained.state.pokemonRecords.find(p=>p.id==='original'),before.state.pokemonRecords.find(p=>p.id==='original'));
  assert.deepEqual(reverse(trained).state.pokemonRecords,before.state.pokemonRecords);
});

test('Loan Shark returns the trained recipient and leaves the released donor unavailable',()=>{
  const game=fixture(),s=game.state;
  s.players.push({id:'lender',inventory:[]});
  s.rosterLoans=['p1','p5'].map(pokemonId=>({id:'loan-'+pokemonId,pokemonId,originalLenderId:'lender',
    initialBorrowerId:'a',awardSeries:s.series,awardGym:2,status:'active',completedGymKeys:[],completedGymCount:0}));
  const trained=run(game,{...cmd,recipientId:'p5',source:'donor',donorId:'p1'});
  assert.ok(training.view(trained,'a')[0].listed.includes(cmd.trait));
  const loan=require('../roster-loans');
  trained.state.gymResults=[{key:'Kanto:G3',finalizedAt:now}];
  const first=loan.settle(trained.state,now).state;
  first.gym=4;
  first.gymResults.push({key:'Kanto:G4',finalizedAt:now});
  const {state:returned,patch}=loan.settle(first,now);
  const recipient=returned.pokemonRecords.find(p=>p.id==='p5');
  assert.equal(recipient.trainerId,'lender');
  assert.equal(recipient.effectBuffs[0].donorId,'p1');
  assert.ok(require('../server-team-rules').createAccess(returned).teambuilderAbilityOptionsForPokemon(recipient).includes(cmd.trait));
  assert.deepEqual(returned.rosterLoans.map(l=>l.returnResult),['unavailable','returned']);
  assert.equal(returned.pokemonRecords.find(p=>p.id==='p1').status,'Released');
  assert.equal(returned.players[0].balance,22500);
  assert.deepEqual(loan.settle(returned,now).patch.changes,[]);
  assert.equal(loan.reason(returned,patch),'');
  assert.deepEqual(loan.reverse(returned,patch).pokemonRecords,first.pokemonRecords);
});

test('Current Transfer moves trained Rage Powder and donor Wonder Guard with their original permissions',()=>{
  let game=fixture();
  game.state.pokemonRecords.push({id:'magnet',name:'Magnemite',trainerId:'a',status:'Active',rosterType:'Active'});
  game=run(game,{...cmd,recipientId:'p5',source:'move',trait:'Rage Powder',materialIds:['p3','p4']});
  game=run(game,{...cmd,requestId:'inherit',recipientId:'p5',source:'donor',donorId:'p1'});
  require('../class-change').replace(game.state,'a','Engineer',{sourceEventId:'transfer-class',phase:'action',now});
  const battle=require('./current-transfer-fixture')().state;
  Object.assign(game.state,{phase:'battle',currentPhase:'battle',phaseState:battle.phaseState,teambuilder:battle.teambuilder});
  const before=structuredClone(game.state.pokemonRecords);
  const grants=before.find(p=>p.id==='p5').effectBuffs;
  const api=require('../class-current-transfer');
  for(const buff of grants){
    const option=api.view(game,'a').effects.find(e=>e.buffId===buff.id);
    assert.deepEqual(option?.targetIds,['magnet']);
    const transfer={command:'current-transfer',playerId:'a',pokemonId:'p5',targetPokemonId:'magnet',buffId:buff.id,
      requestId:'move-'+buff.id,expectedVersion:game.version};
    game=run(game,transfer);
    assert.ok(teams.execute(game,'alice',transfer,now).duplicate);
    const moved=game.state.pokemonRecords.find(p=>p.id==='magnet').effectBuffs.find(b=>b.id===buff.id);
    assert.deepEqual(moved,{...buff,pokemonRecordId:'magnet'});
  }
  const access=require('../server-team-rules').createAccess(game.state);
  for(const [id,available] of [['p5',false],['magnet',true]]){
    const p=game.state.pokemonRecords.find(row=>row.id===id);
    assert.equal(access.teambuilderAbilityOptionsForPokemon(p).includes('Wonder Guard'),available);
    assert.equal(access.legalMoveOptionsForPokemon(p,game.state.players[0]).some(m=>m.name==='Rage Powder'),available);
  }
  const locked=require('../server-team-rules').buildLockedTeam(game.state,'a',{slots:[{
    pokemonRecordId:'magnet',moves:['Rage Powder'],ability:'Wonder Guard',assignedBadgePoints:0
  }]},now);
  assert.ok(locked.ok,locked.error);
  game=reverse(reverse(game));
  assert.deepEqual(game.state.pokemonRecords,before);
  assert.equal(game.state.players[0].balance,15000);
});

test('Paint copies a trained Forbidden move for the Gym without consuming another package use',()=>{
  let game=run(fixture(),{...cmd,source:'move',trait:'Rage Powder',recipientId:'p5'});
  game=run(game,{...cmd,source:'listed',recipientId:'p5',materialIds:['p3','p4'],requestId:'ability'});
  const s=game.state;
  s.players.push({id:'artist',trainerClass:'Painter',trainerClassInstanceId:'paint',badgePoints:20,inventory:[]});
  const original=s.pokemonRecords.find(p=>p.id==='p5');
  const originalGrants=structuredClone(original.effectBuffs);
  const copy=require('../class-paint-pokemon').snapshot(s,{playerId:'artist',targetPlayerId:'a',pokemonId:original.id,
    sourceId:'paint-action',classInstanceId:'paint'},now);
  s.pokemonRecords.push(copy);
  require('../team-rule-context').syncOwnershipLists(s,'artist');
  assert.deepEqual(original.effectBuffs,originalGrants);
  assert.ok(!training.view(game,'a')[0].listed.includes('Wonder Guard'));
  const painted=copy.effectBuffs.find(b=>b.type==='moveGrant');
  assert.equal(painted.duration,'gym');
  assert.equal(painted.sourceEffectId,'paint-action');
  const saved=JSON.parse(JSON.stringify(s));
  const build={slots:[{pokemonRecordId:copy.id,moves:['Rage Powder'],ability:'Wonder Guard',assignedBadgePoints:0}]};
  const rules=require('../server-team-rules');
  const locked=rules.buildLockedTeam(saved,'artist',build,now);
  assert.ok(locked.ok,locked.error);
  assert.deepEqual(locked.team.lockedSlots[0].setSnapshot.moves,['Rage Powder']);
  assert.equal(locked.team.lockedSlots[0].setSnapshot.ability,'Wonder Guard');
  const altered=structuredClone(saved);
  altered.pokemonRecords.find(p=>p.id===copy.id).effectBuffs.find(b=>b.type==='moveGrant').moveNames=['Fissure'];
  assert.ok(training.snapshotConflict({state:saved},altered));
  saved.gym++;
  const expired=rules.createAccess(saved).legalMoveOptionsForPokemon(copy,saved.players.find(p=>p.id==='artist'));
  assert.ok(!expired.some(m=>m.name==='Rage Powder'));
});

test('an ambiguous recipient cannot redirect training to another trainer on a legacy roster',()=>{
  const game=fixture(),s=game.state;
  const copy=require('./double-major-test-fixture')(s,'a','Engineer');
  s.pokemonRecords.unshift({...s.pokemonRecords[0],trainerId:'rival'});
  const before=structuredClone(game);
  const offers=training.view(game,'a');
  assert.equal(offers.length,2);
  for(const offer of offers){
    assert.ok(!offer.recipients.some(p=>p.id==='p0'));
    assert.ok(!offer.materials.some(p=>p.id==='p0'));
    assert.ok(offer.recipients.some(p=>p.id==='p5'));
  }
  for(const acquisitionId of ['primary',copy.instanceId]){
    assert.match(teams.execute(game,'alice',{...cmd,acquisitionId},now).error,/recipient/i);
  }
  assert.deepEqual(game,before);
  assert.equal(run(game,{...cmd,recipientId:'p5'}).state.players[0].balance,22500);
});

test('Family Memory replaces the Ability list a Type Package donor can pass on',()=>{
  let game=require('./family-memory-fixture').fixture();
  const legacy=game.state.pokemonRecords.find(p=>p.id==='legacy');
  Object.assign(legacy,{name:'Shedinja',currentSpecies:'Shedinja',effectBuffs:[
    {id:'trial',type:'abilityGrant',abilityName:'Levitate',status:'active',duration:'gym',series:game.state.series,gym:game.state.gym}
  ]});
  const memory=require('../roster-commands').execute(game,'actor',{command:'family-memory',playerId:'a',pokemonId:'legacy',
    recipientId:'out',requestId:'family-memory',expectedVersion:game.version},now);
  assert.ok(memory.ok,memory.error);
  game=JSON.parse(JSON.stringify(memory.game));
  const s=game.state;
  s.gym++;
  s.currentPhase=s.phase='action';
  s.phaseState[s.series+':G'+s.gym]={currentPhase:'action',flowState:'action'};
  const acquisitionId=require('../class-change').replace(s,'a','Bug Catcher',{sourceEventId:'new-package',phase:'action',now});
  s.players[0].balance=30000;
  for(const [id,name] of [['material','Diglett'],['recipient','Pikachu']]){
    s.pokemonRecords.push({id,name,trainerId:'a',rosterType:'Active',status:'Active'});
  }
  require('../team-rule-context').syncOwnershipLists(s,'a');
  const [offer]=training.view(game,'a');
  const donor=offer.materials.find(p=>p.id==='out');
  assert.equal(donor.species,'Gible');
  assert.ok(donor.abilities.includes('Wonder Guard'));
  const purchase={...cmd,acquisitionId,source:'donor',donorId:donor.id,recipientId:'recipient',materialIds:[donor.id,'material']};
  const before=structuredClone(game);
  for(const trait of ['Rough Skin','Levitate']){
    assert.ok(!donor.abilities.includes(trait));
    const rejected=teams.execute(game,'actor',{...purchase,trait,expectedVersion:game.version},now);
    assert.match(rejected.error,/training source/i);
  }
  assert.deepEqual(game,before);
  game=run(game,purchase,'actor');
  const grant=game.state.pokemonRecords.find(p=>p.id==='recipient').effectBuffs[0];
  assert.equal(grant.abilityName,'Wonder Guard');
  assert.equal(grant.donorId,donor.id);
  assert.ok(training.view(game,'a')[0].listed.includes(grant.abilityName));
  assert.equal(game.state.players[0].balance,22500);
  game=reverse(game);
  assert.deepEqual(game.state.pokemonRecords,before.state.pokemonRecords);
  assert.equal(game.state.players[0].balance,30000);
});

test('a trained donor carries its grant into the next purchase and requires newest-first undo',()=>{
  let game=fixture();
  const initialRoster=structuredClone(game.state.pokemonRecords);
  game=run(game,cmd);
  const original=game.undoFoundation.decisions.at(-1);
  game=run(game,{...cmd,requestId:'pass-trained-ability',recipientId:'p5',materialIds:['p0','p3'],source:'donor',donorId:'p0'});
  assert.equal(game.state.pokemonRecords[5].effectBuffs[0].abilityName,'Wonder Guard');
  assert.equal(game.state.pokemonRecords[5].effectBuffs[0].donorId,'p0');
  assert.ok(!training.options(game,'a')[0].listed.includes('Wonder Guard'));

  // Later income can bring the balance back to the amount after the first purchase.
  const credited=structuredClone(game);
  credited.state.players[0].balance+=7500;
  const before=structuredClone(credited);
  const denied=undo.execute(credited,'host',{command:'undo',decisionId:original.id,requestId:'undo-original',expectedVersion:credited.version},now);
  assert.equal(denied.ok,false);
  assert.match(denied.error,/later Type Package training/i);
  assert.deepEqual(credited,before);

  game=reverse(game);
  assert.deepEqual(game.state.pokemonRecords[0].effectBuffs,[original.buff]);
  assert.ok(!training.options(game,'a')[0].listed.includes('Wonder Guard'));
  game=reverse(game);
  assert.deepEqual(game.state.pokemonRecords,initialRoster);
  assert.equal(game.state.players[0].balance,30000);
  assert.equal(game.state.moneyLedger.length,0);
  assert.ok(training.options(game,'a')[0].listed.includes('Wonder Guard'));
});
test('training rejects stale, unauthorized and invalid materials or traits without changing state',()=>{
  const g=fixture(),before=structuredClone(g);
  assert.equal(teams.execute(g,'host',cmd,now).status,403);
  for(const change of [{expectedVersion:0},{materialIds:['p1','p1']},{recipientId:'p1'},{materialIds:['p1','p5']},
    {source:'donor',donorId:'p4'},{source:'move',trait:'Water Gun'},{acquisitionId:'expired'}])
    assert.equal(teams.execute(g,'alice',{...cmd,...change},now).ok,false);
  assert.deepEqual(g,before);
});
for(const move of ['Quiver Dance','Rage Powder'])test('permanent primary move: '+move,()=>{
  let g=fixture();
  g=run(g,{...cmd,source:'move',trait:move,recipientId:'p5'});
  const p=g.state.pokemonRecords[5];
  assert.ok(require('../server-team-rules').createAccess(g.state).legalMoveOptionsForPokemon(p,g.state.players[0],{pokemonRecord:p}).some(m=>m.name===move));
});
for(const intercept of [false,true])test('Rescue Shelter responds to both materials, second intercepted: '+intercept,()=>{
  let g=run(fixture(true));
  for(const choice of ['pass',intercept?'claim':'pass']){
    const r=require('../roster-commands').execute(g,'bob',{command:'shelter-response',activityId:g.state.liveTable.currentPendingEventId,
      playerId:'b',requestId:'answer'+g.version,choice,expectedVersion:g.version},now);
    assert.equal(r.ok,true,r.error);g=JSON.parse(JSON.stringify(r.game));
  }
  assert.equal(g.state.players[0].balance,intercept?30000:25000);
  assert.equal(g.state.pokemonRecords[1].rosterType,intercept?'Active':'Released');
  assert.equal(g.state.pokemonRecords[2].rosterType,intercept?'Daycare':'Released');
  while(g.undoFoundation.decisions.some(d=>d.status==='available'))g=reverse(g);
  assert.equal(g.state.pokemonRecords[2].rosterType,'Active');
});


for(const withShelter of [false,true])test('timed donor Ability expires at the command timestamp, Shelter '+withShelter,()=>{
  const base=fixture(withShelter);
  const expiry='2026-12-14T20:01:00Z';
  base.state.pokemonRecords[2].effectBuffs=[{type:'abilityGrant',abilityName:'Wonder Guard',expiresAt:expiry}];
  const purchase={...cmd,source:'donor',donorId:'p2'};
  let pending=base;
  let submit=at=>teams.execute(base,'alice',purchase,at);
  if(withShelter){
    pending=run(base,purchase);
    const pass=at=>require('../roster-commands').execute(pending,'bob',{command:'shelter-response',choice:'pass',
      requestId:'pass'+pending.version,playerId:'b',activityId:pending.state.liveTable.currentPendingEventId,expectedVersion:pending.version},at);
    const first=pass(now);
    assert.ok(first.ok,first.error);
    pending=JSON.parse(JSON.stringify(first.game));
    submit=pass;
  }
  const before=structuredClone(pending);
  assert.match(submit(expiry).error,/training source/);
  assert.deepEqual(pending,before);
  const accepted=submit('2026-12-14T20:00:59.999Z');
  assert.ok(accepted.ok,accepted.error);
  assert.equal(accepted.game.state.players[0].balance,25000);
  assert.equal(accepted.game.state.pokemonRecords[0].effectBuffs[0].donorId,'p2');
  assert.ok(training.options(accepted.game,'a')[0].listed.includes('Wonder Guard'));
  assert.deepEqual(reverse(accepted.game).state.pokemonRecords,base.state.pokemonRecords);
});

test('training rechecks the quoted price at purchase and after a Shelter pass',()=>{
  const base=fixture(true),before=structuredClone(base);
  const wrongPrice=teams.execute(base,'alice',{...cmd,expectedPrice:7500},now);
  assert.match(wrongPrice.error,/price changed/i);
  assert.deepEqual(base,before);
  // Older callers omit the displayed price. A new Shelter window still records the server quote.
  const first=run(base);
  function pass(game){
    return require('../roster-commands').execute(game,'bob',{command:'shelter-response',choice:'pass',
      playerId:'b',activityId:game.state.liveTable.currentPendingEventId,requestId:'pass'+game.version,expectedVersion:game.version},now);
  }
  const advanced=pass(first);
  assert.ok(advanced.ok,advanced.error);
  const second=JSON.parse(JSON.stringify(advanced.game));
  second.state.pokemonRecords[0].currentSpecies='Pikachu';
  const changed=structuredClone(second);
  assert.match(pass(second).error,/price changed to \$7,500.*Activity Log/i);
  assert.deepEqual(second,changed);
  assert.equal(second.state.players[0].balance,30000);
  assert.ok(training.options(second,'a')[0].listed.includes('Wonder Guard'));

  // The host can unwind the two windows and the intervening pass, retaining the new species.
  let reopened=second;
  while(reopened.undoFoundation.decisions.some(d=>d.status==='available'))reopened=reverse(reopened);
  assert.deepEqual(reopened.state.pokemonRecords,changed.state.pokemonRecords);
  const [offer]=training.view(reopened,'a');
  const newPrice=offer.recipients.find(p=>p.id===cmd.recipientId).price;
  assert.equal(newPrice,7500);
  assert.ok(offer.listed.includes(cmd.trait));
  const replacement={...cmd,expectedPrice:newPrice,requestId:'accept-new-price'};
  const retried=teams.execute(reopened,'alice',cmd,now);
  assert.ok(retried.duplicate);
  assert.equal(retried.game.state.liveTable.currentPendingEventId,'');
  let accepted=run(reopened,replacement);
  for(let i=0;i<2;i++){
    const response=pass(accepted);
    assert.ok(response.ok,response.error);
    accepted=JSON.parse(JSON.stringify(response.game));
  }
  assert.deepEqual(accepted.state.moneyLedger.map(row=>row.amount),[-7500]);
  assert.equal(accepted.state.players[0].balance,22500);
  assert.deepEqual(accepted.state.pokemonRecords.slice(1,3).map(p=>p.status),['Released','Released']);
  assert.equal(accepted.state.pokemonRecords[0].effectBuffs[0].abilityName,cmd.trait);
  assert.ok(!training.options(accepted,'a')[0].listed.includes(cmd.trait));
  const refunded=reverse(accepted);
  assert.equal(refunded.state.players[0].balance,30000);
  assert.deepEqual(refunded.state.pokemonRecords,reopened.state.pokemonRecords);
  assert.ok(training.options(refunded,'a')[0].listed.includes(cmd.trait));

  second.state.pokemonRecords[0].currentSpecies='Caterpie';
  const completed=pass(second);
  assert.ok(completed.ok,completed.error);
  assert.equal(completed.game.state.moneyLedger[0].amount,-5000);
  assert.equal(reverse(completed.game).state.players[0].balance,30000);
});

test('Rescue Shelter preserves the selected donor through both release responses',()=>{
  const roster=require('../roster-commands');
  const base=fixture(true);
  // Both materials can pass Wonder Guard, and Bug Catcher still has its listed use.
  base.state.pokemonRecords[2].effectBuffs=[{id:'learned',type:'abilityGrant',abilityName:'Wonder Guard',status:'active',duration:'permanent'}];
  const purchase={...cmd,source:'donor',donorId:'p2',materialIds:['p2','p1']};
  const pending=run(base,purchase);
  function answer(game,choice){
    const response={command:'shelter-response',playerId:'b',activityId:game.state.liveTable.currentPendingEventId,
      requestId:'shelter-'+game.version,expectedVersion:game.version,choice};
    const result=roster.execute(game,'bob',response,now);
    assert.ok(result.ok,result.error);
    const saved=JSON.parse(JSON.stringify(result.game));
    assert.ok(roster.execute(saved,'bob',response,now).duplicate);
    return saved;
  }
  const claimed=answer(pending,'claim');
  assert.equal(claimed.state.pokemonRecords[2].rosterType,'Daycare');
  assert.equal(claimed.state.pokemonRecords[1].rosterType,'Active');
  assert.deepEqual(claimed.state.pokemonRecords[0],base.state.pokemonRecords[0]);
  assert.equal(claimed.state.players[0].balance,30000);
  assert.ok(training.options(claimed,'a')[0].listed.includes('Wonder Guard'));
  assert.ok(!claimed.state.moneyLedger?.length);

  const second=answer(pending,'pass');
  const stale=structuredClone(second);
  stale.state.pokemonRecords[2].effectBuffs[0].status='removed';
  const before=structuredClone(stale);
  const refused=roster.execute(stale,'bob',{command:'shelter-response',playerId:'b',activityId:stale.state.liveTable.currentPendingEventId,
    requestId:'stale-pass',expectedVersion:stale.version,choice:'pass'},now);
  assert.match(refused.error,/training source/i);
  assert.deepEqual(stale,before);
  const completed=answer(second,'pass');
  assert.equal(completed.state.pokemonRecords[0].effectBuffs[0].donorId,'p2');
  assert.equal(completed.state.players[0].balance,25000);
  assert.equal(completed.state.moneyLedger.length,1);
  assert.ok(training.options(completed,'a')[0].listed.includes('Wonder Guard'));
  assert.deepEqual(reverse(completed).state.pokemonRecords,base.state.pokemonRecords);
});

const typedSpecies={Water:'Squirtle',Ice:'Snorunt',Grass:'Chikorita',Fairy:'Cleffa',Fire:'Charmander',Fighting:'Machop',Electric:'Pichu',
  Steel:'Klink',Poison:'Ekans',Psychic:'Abra',Dragon:'Dratini',Ghost:'Shuppet',Bug:'Caterpie',Ground:'Diglett',Flying:'Rookidee',
  Normal:'Rattata',Dark:'Poochyena',Rock:'Roggenrola'};
for(const [name,[primary,secondary]] of Object.entries(require('../class-type-package').packageTypes)){
  test(name+' equips every offered move after paid training and reload',()=>{
    const base=fixture(),state=base.state;
    state.players[0].trainerClass=state.classStateByPlayerId.a.className=name;
    for(const [i,species] of ['Ditto',typedSpecies[primary],typedSpecies[secondary]].entries())
      Object.assign(state.pokemonRecords[i],{name:species,currentSpecies:species});
    const battle=require('./class-elemental-fixture')('Sage',0).state;
    for(const move of training.view(base,'a')[0].moves){
      const paid=run(base,{...cmd,source:'move',trait:move});
      Object.assign(paid.state,{phase:'battle',currentPhase:'battle',phaseState:battle.phaseState,teambuilder:structuredClone(battle.teambuilder)});
      Object.assign(paid.state.teambuilder.buildsByPlayerId.a[0].slots[0],{pokemonRecordId:'p0',moves:[move]});
      const locked=teams.execute(paid,'alice',{command:'submit-team',playerId:'a',buildId:'draft',gymId:'Kanto:G3',
        requestId:'submit',expectedVersion:paid.version},now);
      assert.ok(locked.ok,move+': '+locked.error);
      assert.deepEqual(locked.game.state.battleTeams['Kanto:G3'].a.lockedSlots[0].setSnapshot.moves,[move]);
    }
  });
  test(name+' can equip and pass on every listed Ability',()=>{
    const base=fixture(),s=base.state;
    s.players[0].trainerClass=s.classStateByPlayerId.a.className=name;
    for(const [i,species] of [typedSpecies[primary],typedSpecies[primary],typedSpecies[secondary],typedSpecies[secondary]].entries())
      Object.assign(s.pokemonRecords[i],{name:species,currentSpecies:species});
    const dex=require('../pokemon-build-data'),identity=require('../pokemon-identity');
    for(const trait of training.view(base,'a')[0].listed){
      let game=run(base,{...cmd,trait});
      const offer=training.view(game,'a')[0];
      assert.ok(!offer.listed.includes(trait));
      assert.ok(offer.materials.find(p=>p.id==='p0').abilities.includes(trait),trait);
      game=run(game,{...cmd,requestId:'inherit',source:'donor',donorId:'p0',materialIds:['p0','p3'],recipientId:'p5',trait});
      const state=game.state;
      const battle=require('./class-elemental-fixture')('Sage',0).state;
      Object.assign(state,{currentPhase:'battle',phase:'battle',phaseState:battle.phaseState,teambuilder:battle.teambuilder});
      // The picker submits the catalog spelling, which can use a typographic apostrophe.
      const catalogName=dex.abilities[identity.abilityDataKey(trait)]?.name;
      assert.ok(catalogName,trait);
      Object.assign(state.teambuilder.buildsByPlayerId.a[0].slots[0],{pokemonRecordId:'p5',ability:catalogName});
      game=run(game,{command:'submit-team',playerId:'a',buildId:'draft',gymId:'Kanto:G3',requestId:'submit'});
      assert.equal(game.state.battleTeams['Kanto:G3'].a.lockedSlots[0].setSnapshot.ability,catalogName);
      assert.equal(game.state.pokemonRecords[5].effectBuffs[0].donorId,'p0');
    }
  });
  test(name+' retains purchased moves and Abilities at Team Lock across separate Gym embargoes',()=>{
    let game=fixture();
    const state=game.state,recipientId='p5';
    state.players[0].trainerClass=state.classStateByPlayerId.a.className=name;
    for(const [index,species] of ['Ditto',typedSpecies[primary],typedSpecies[secondary],typedSpecies[secondary],typedSpecies[primary],'Ditto'].entries())
      Object.assign(state.pokemonRecords[index],{name:species,currentSpecies:species});
    const offer=training.view(game,'a')[0];
    const forbidden=require('../encounter-customization-rules').hardForbidden;
    const move=offer.moves.find(m=>forbidden('move',m)) || offer.moves.find(m=>m!=='Transform');
    const listed=offer.listed[0];
    game=run(game,{...cmd,recipientId,source:'move',trait:move});
    game=run(game,{...cmd,requestId:'ability',recipientId,trait:listed,materialIds:['p3','p4']});
    const s=game.state;
    const grants=structuredClone(s.pokemonRecords[5].effectBuffs);
    require('../class-change').replace(s,'a','Sage',{sourceEventId:'change',phase:'action',now});
    const battle=require('./class-elemental-fixture')('Sage',0).state;
    Object.assign(s,{currentPhase:'battle',phase:'battle',phaseState:battle.phaseState,teambuilder:battle.teambuilder});
    const slot=s.teambuilder.buildsByPlayerId.a[0].slots[0];
    Object.assign(slot,{pokemonRecordId:recipientId,moves:[move],ability:listed});
    const lock={command:'submit-team',playerId:'a',buildId:'draft',gymId:'Kanto:G3',requestId:'lock',expectedVersion:game.version};
    const rules=require('../server-team-rules');
    function checkOptions(id,moveAvailable,abilityAvailable){
      const runtime=rules.createAccess(s),mon=s.pokemonRecords.find(p=>p.id===id);
      assert.equal(runtime.legalMoveOptionsForPokemon(mon,s.players[0]).some(m=>m.name===move),moveAvailable,move);
      assert.equal(runtime.teambuilderAbilityOptionsForPokemon(mon).includes(listed),abilityAvailable,listed);
    }
    checkOptions('p0',false,false);
    slot.pokemonRecordId='p0';
    assert.equal(teams.execute(game,'alice',lock,now).ok,false);
    slot.pokemonRecordId=recipientId;
    for(const kind of ['move','ability']){
      s.modifierInstances=[{id:kind,modifierId:kind+'-embargo',gymKey:'Kanto:G3',status:'active'}];
      checkOptions(recipientId,kind!=='move',kind!=='ability');
      const before=structuredClone(game);
      assert.equal(teams.execute(game,'alice',lock,now).ok,false);
      assert.deepEqual(game,before);
      s.modifierInstances[0].status='expired';
      checkOptions(recipientId,true,true);
    }
    game=run(game,lock);
    const locked=game.state.battleTeams['Kanto:G3'].a.lockedSlots[0].setSnapshot;
    assert.deepEqual(locked.moves,[move]);
    assert.equal(locked.ability,listed);
    assert.deepEqual(game.state.pokemonRecords[5].effectBuffs,grants);
    assert.equal(game.state.moneyLedger.filter(r=>r.sourceType==='type-package-training').length,2);
    assert.ok(teams.execute(game,'alice',lock,now).duplicate);
  });
  for(const reward of ['classy','dual-citizenship'])test(name+' permissions and training across Series with '+reward,()=>{
    let game=fixture();
    const s=game.state,dual=reward==='dual-citizenship';
    s.seriesOrder=['Kanto','Johto'];
    s.gym=8;
    s.phaseState={'Kanto:G8':{currentPhase:'action',flowState:'action'}};
    s.players[0].trainerClass=s.classStateByPlayerId.a.className='Sage';
    s.players.push({id:'b',name:'Blair',trainerClass:dual?name:'Actor',trainerClassInstanceId:'rival',
      perks:['Secret Badge'],inventory:[]});
    s.classStateByPlayerId.b={instanceId:'rival',className:s.players[1].trainerClass};
    [primary,primary,secondary].forEach((type,i)=>Object.assign(s.pokemonRecords[i],{name:typedSpecies[type],currentSpecies:typedSpecies[type]}));
    require('../team-rule-context').syncOwnershipLists(s,'a');
    const choices=dual?[{className:name,playerId:'b',perkId:'secret-badge'}]:[{className:name}];
    const award=require('../victory-road-class-access').apply(game,{id:'copy',gateId:'identity',sliceId:reward,
      sliceAcceptedAt:now,playerId:'a'},choices,now);
    game.state=award.state;
    const id=game.state.doubleMajor.byPlayerId.a.instanceId;
    const route={residents:[primary,secondary].map(type=>({residentId:type,types:[type],permanent:true}))};
    function checkAccess(enabled){
      const state=game.state,player=state.players[0];
      const permissions=require('../server-team-rules').createPermissions(state);
      assert.deepEqual(require('../class-route-vision').residentIds(state,route,'a'),enabled?[primary,secondary]:[]);
      assert.equal(permissions.playerDirectTeraTypeAccess(player,primary).ok,enabled);
      assert.equal(permissions.playerDirectTeraTypeAccess(player,secondary).ok,false);
      const crystals=permissions.legalHeldItemOptionsForPlayer(player).filter(item=>item.source==='type-package');
      assert.deepEqual(crystals.map(item=>item.name),enabled?[require('../class-type-package').crystalForType(primary)]:[]);
      assert.deepEqual(training.view(game,'a').map(o=>o.acquisitionId),enabled?[id]:[]);
    }
    function enter(series,gym){
      Object.assign(game.state,{series,gym,phaseState:{[series+':G'+gym]:{currentPhase:'action',flowState:'action'}}});
    }
    checkAccess(false);
    enter('Kanto',9);
    checkAccess(true);
    const [offer]=training.view(game,'a');
    const purchase={...cmd,acquisitionId:id,trait:offer.listed[0]};
    game=run(game,purchase);
    const grant=structuredClone(game.state.pokemonRecords[0].effectBuffs[0]);
    assert.equal(grant.classInstanceId,id);
    game.state.lingeringStatuses.push({id:'cold',type:'cold-wave-suppression',status:'active',series:'Kanto',gym:9,
      targetPlayerId:'a',payload:{suppressedSystem:'class',suppressedClassInstanceId:id}});
    checkAccess(false);
    game.state.lingeringStatuses=[];
    enter('Johto',1);
    checkAccess(true);
    assert.ok(!training.view(game,'a')[0].listed.includes(purchase.trait));
    if(dual)assert.ok(training.view(game,'b')[0].listed.includes(purchase.trait));
    enter('Johto',dual?2:4);
    checkAccess(false);
    const access=require('../server-team-rules').createAccess(game.state);
    assert.deepEqual(game.state.pokemonRecords[0].effectBuffs,[grant]);
    assert.ok(access.teambuilderAbilityOptionsForPokemon(game.state.pokemonRecords[0]).includes(purchase.trait));
    assert.equal(game.state.players[0].balance,25000);
    assert.ok(!game.state.players[0].inventory.length);
  });
  test(name+' trains listed Abilities, primary moves and donor Abilities using mixed materials',()=>{
    const g=fixture(),s=g.state;
    s.players[0].trainerClass=name;s.classStateByPlayerId.a.className=name;
    [primary,primary,secondary,secondary].forEach((type,i)=>{s.pokemonRecords[i].name=s.pokemonRecords[i].currentSpecies=typedSpecies[type];});
    require('../team-rule-context').syncOwnershipLists(s,'a');
    const {listed,moves}=training.view(g,'a')[0];
    const dex=require('../pokemon-build-data');
    const primaryMoves=Object.values(dex.moves).filter(m=>m.type===primary).map(m=>m.name).sort();
    assert.deepEqual(moves,primaryMoves);
    const donorSpecies=dex.pokemon[typedSpecies[secondary].toLowerCase()];
    const inherited=donorSpecies.hiddenAbilities[0]||donorSpecies.abilities[0];
    for(const choice of [
      {source:'listed',trait:listed[0],recipientId:'p0',expectedPrice:5000},
      {source:'move',trait:primaryMoves[0],recipientId:'p3',expectedPrice:7500},
      {source:'donor',trait:inherited,donorId:'p2',recipientId:'p0',expectedPrice:5000}
    ]){
      const purchase={...cmd,...choice};
      const saved=run(g,purchase);
      assert.ok(teams.execute(saved,'alice',purchase,now).duplicate);
      const recipient=saved.state.pokemonRecords.find(p=>p.id===choice.recipientId);
      const [grant]=recipient.effectBuffs;
      assert.equal(grant.donorId,choice.donorId);
      assert.equal(grant.duration,'permanent');
      if(choice.source==='move')assert.deepEqual(grant.moveNames,[choice.trait]);
      else assert.equal(grant.abilityName,choice.trait);
      assert.equal(saved.state.players[0].balance,30000-choice.expectedPrice);
      assert.deepEqual(saved.state.moneyLedger.map(r=>r.amount),[-choice.expectedPrice]);
      assert.deepEqual(saved.state.pokemonRecords.slice(1,3).map(p=>p.status),['Released','Released']);
      const guard=require('../roster-commands').snapshotConflict;
      assert.equal(guard(saved,structuredClone(saved.state)),'');
      for(const id of purchase.materialIds){
        const incoming=structuredClone(saved.state);
        incoming.pokemonRecords.find(p=>p.id===id).releasedByEffectId='different purchase';
        assert.match(guard(saved,incoming),/recovery/);
      }
      assert.deepEqual(training.view(saved,'a')[0].listed,choice.source==='listed'?listed.filter(a=>a!==choice.trait):listed);
      const restored=reverse(saved);
      assert.deepEqual(restored.state.pokemonRecords,s.pokemonRecords);
      assert.equal(restored.state.players[0].balance,30000);
      assert.deepEqual(restored.state.moneyLedger,[]);
      assert.deepEqual(training.view(restored,'a')[0].listed,listed);
    }
  });
}

test('Vulture recovers the selected training donor and undoes before the purchase',()=>{
  const base=fixture(true);
  Object.assign(base.state.players[1],{trainerClass:'Sage',perks:['Vulture'],balance:2000});
  base.state.classStateByPlayerId.b.className='Sage';
  const saved=run(base,{...cmd,source:'donor',donorId:'p1'});
  const event=saved.state.interactionEvents.find(e=>e.sourceType==='vulture-choice');
  const choice={command:'claim',playerId:'b',pokemonId:'p1',activityId:event.id,requestId:'recover',expectedVersion:saved.version};
  const vulture=require('../perk-vulture');
  const result=vulture.execute(saved,'bob',choice,now);
  assert.ok(result.ok,result.error);
  const recovered=JSON.parse(JSON.stringify(result.game));
  assert.equal(recovered.state.pokemonRecords[1].trainerId,'b');
  assert.equal(recovered.state.pokemonRecords[2].status,'Released');
  assert.equal(recovered.state.players[1].balance,0);
  assert.equal(recovered.state.pokemonRecords[0].effectBuffs[0].donorId,'p1');
  assert.ok(vulture.execute(recovered,'bob',choice,now).duplicate);
  const purchase=saved.undoFoundation.decisions.find(d=>d.type==='undoTypePackageTraining');
  assert.equal(undo.execute(recovered,'host',{command:'undo',decisionId:purchase.id,requestId:'early',expectedVersion:recovered.version},now).ok,false);
  const released=reverse(recovered);
  assert.deepEqual(released.state.pokemonRecords,saved.state.pokemonRecords);
  assert.equal(released.state.players[1].balance,2000);
  const restored=reverse(released);
  assert.deepEqual(restored.state.pokemonRecords,base.state.pokemonRecords);
  assert.equal(restored.state.players[0].balance,30000);
});

test('Cold Storage, release recovery and Tax Collector follow a committed training and reverse together',()=>{
  const g=fixture(true),s=g.state;
  s.players[0].trainerClass='Fisherman';s.classStateByPlayerId.a.className='Fisherman';
  s.players[0].inventory=[{id:'honey',name:'Honey',type:'TOKEN'}];
  s.players[0].perks=['Backup Save'];
  s.players[1].trainerClass='Professor';s.classStateByPlayerId.b.className='Professor';
  require('./family-memory-fixture').designateForTax(s);
  s.players[0].balance=30000;
  for(const [i,name] of ['Squirtle','Magikarp','Snorunt'].entries())
    s.pokemonRecords[i].name=s.pokemonRecords[i].currentSpecies=name;
  const saved=run(g,{...cmd,trait:'Drizzle'});
  const decision=saved.undoFoundation.decisions.at(-1);
  assert.equal(decision.coldStorageAwards.length,2);
  assert.ok(decision.taxCollector);
  assert.deepEqual(saved.state.interactionEvents.find(e=>e.sourceType==='vulture-choice').payload.releasedIds,['p1','p2']);
  const restored=reverse(saved);
  assert.equal(restored.state.players[0].balance,30000);
  assert.deepEqual(restored.state.pokemonRecords,s.pokemonRecords);
  assert.ok(!restored.state.interactionEvents.length);
});
test('owner delivery, copied Class suppression, phase, cash and snapshot authority',()=>{
  const g=fixture(),s=g.state;
  s.players[0].trainerClass=s.classStateByPlayerId.a.className='Sage';
  require('./double-major-test-fixture')(s,'a','Bug Catcher');
  const [offer]=training.options(g,'a');
  assert.ok(offer);
  assert.deepEqual(require('../player-delivery').project(g,'').private.typePackageTraining,[]);
  const c={...cmd,acquisitionId:offer.acquisitionId};
  s.players[0].balance=4999;
  assert.equal(teams.execute(g,'alice',c,now).ok,false);
  s.players[0].balance=5000;
  s.lingeringStatuses.push({id:'cold',type:'cold-wave-suppression',targetPlayerId:'a',series:s.series,gym:s.gym,status:'active',
    payload:{suppressedSystem:'class',suppressedClassInstanceId:offer.acquisitionId}});
  assert.equal(teams.execute(g,'alice',c,now).ok,false);
  s.lingeringStatuses=[];
  const saved=run(g,c);
  assert.ok(training.snapshotConflict(g,saved.state));
  const forged=structuredClone(saved.state);forged.moneyLedger[0].amount=0;
  assert.ok(training.snapshotConflict(saved,forged));
  s.phase=s.currentPhase=s.phaseState['Kanto:G3'].currentPhase='shop';
  assert.equal(teams.execute(g,'alice',c,now).ok,false);
});

test('trained Forbidden move and donor Ability survive Class loss together at Team Lock',()=>{
  let game=run(fixture(),{...cmd,recipientId:'p5',materialIds:['p3','p4'],source:'move',trait:'Rage Powder'});
  game=run(game,{...cmd,recipientId:'p5',source:'donor',donorId:'p1',requestId:'inherit'});
  const s=game.state;
  const battle=require('./class-elemental-fixture')('Sage',0).state;
  Object.assign(s.players[0],{trainerClass:'Sage',trainerClassInstanceId:'sage'});
  s.classStateByPlayerId.a={className:'Sage',instanceId:'sage'};
  Object.assign(s,{currentPhase:'battle',phase:'battle',phaseState:battle.phaseState,teambuilder:battle.teambuilder});
  Object.assign(s.teambuilder.buildsByPlayerId.a[0].slots[0],{pokemonRecordId:'p5',moves:['Rage Powder'],ability:'Wonder Guard'});
  const submit={command:'submit-team',playerId:'a',buildId:'draft',gymId:'Kanto:G3',requestId:'submit'};
  const control=structuredClone(game);
  control.state.pokemonRecords.find(p=>p.id==='p5').effectBuffs=[];
  assert.equal(teams.execute(control,'alice',{...submit,expectedVersion:control.version},now).ok,false);
  game=run(game,submit);
  const set=game.state.battleTeams['Kanto:G3'].a.lockedSlots[0].setSnapshot;
  assert.deepEqual(set.moves,['Rage Powder']);
  assert.equal(set.ability,'Wonder Guard');
});

for(const [tokenId,tokenName] of [['haze-curse','Haze'],['clear-smog','Clear Smog']]){
  test(tokenName+' affects trained move access and donor eligibility without refunding the listed use',()=>{
    const {undeclaredFixture,passAll}=require('./referee-response-fixture');
    const opponent=undeclaredFixture().state;
    let game=fixture();
    game.state.players.push(opponent.players[1]);
    game.state.pokemonRecords.push({...game.state.pokemonRecords[3],id:'spare'});
    game=run(game);
    game=run(game,{...cmd,source:'move',trait:'Rage Powder',materialIds:['p3','p4'],requestId:'move'});
    const donate={...cmd,recipientId:'p5',materialIds:['p0','spare'],source:'donor',donorId:'p0',requestId:'pass-on'};
    function checkAccess(current,available){
      const state=current.state,mon=state.pokemonRecords.find(p=>p.id==='p0');
      const access=require('../server-team-rules').createAccess(state);
      assert.equal(access.legalMoveOptionsForPokemon(mon,state.players[0]).some(m=>m.name==='Rage Powder'),available);
      assert.equal(access.teambuilderAbilityOptionsForPokemon(mon).includes('Wonder Guard'),available);
      const [offer]=training.options(current,'a');
      assert.equal(offer.materials.find(p=>p.id==='p0').abilities.includes('Wonder Guard'),available);
      assert.equal(offer.listed.includes('Wonder Guard'),false);
    }
    checkAccess(game,true);
    const event=opponent.interactionEvents[0],spent=opponent.tokenConsumptions[0];
    Object.assign(event,{actorPlayerId:'b',gym:game.state.gym,eligiblePlayerIds:['a','b']});
    Object.assign(event.payload,{tokenId,tokenName,targetPokemonId:'p0',targetPlayerId:'a',speciesName:'Caterpie',selectedRosterInstanceIds:['p0']});
    Object.assign(spent,{playerId:'b',tokenDefinitionId:tokenId,tokenName});
    Object.assign(spent.inventoryItem,{tokenDefinitionId:tokenId,name:tokenName});
    Object.assign(game.state,{interactionEvents:[event],tokenConsumptions:[spent],liveTable:opponent.liveTable});
    game.activity=[structuredClone(event)];
    game=passAll(game);
    const resolved=require('../referee-resolution-command').apply(game,{activityId:event.id,promptId:'event:root',
      playerId:'b',requestId:'resolve',expectedVersion:game.version});
    assert.ok(resolved.ok,resolved.error);
    game=JSON.parse(JSON.stringify(resolved.game));
    checkAccess(game,false);
    const blocked=teams.execute(game,'alice',{...donate,expectedVersion:game.version},now);
    assert.match(blocked.error,/training source/i);
    assert.equal(game.state.players[0].balance,20000);
    if(tokenId==='haze-curse'){
      assert.ok(game.state.pokemonRecords[0].effectBuffs.every(buff=>buff.status==='active'));
      game.state.gym+=2;
      game.state.phaseState['Kanto:G5']={currentPhase:'action',flowState:'action'};
      assert.equal(require('../referee-lifecycle').settle(game.state,now).statuses.length,1);
    }else{
      assert.ok(game.state.pokemonRecords[0].effectBuffs.every(buff=>buff.status==='removed'));
      const decision=game.undoFoundation.decisions.at(-1);
      const correction=undo.execute(game,'host',{command:'undo-referee-use',decisionId:decision.id,
        requestId:'undo-smog',expectedVersion:game.version},now);
      assert.ok(correction.ok,correction.error);
      game=correction.game;
    }
    checkAccess(game,true);
    game=run(game,donate);
    assert.equal(game.state.pokemonRecords.find(p=>p.id==='p5').effectBuffs[0].donorId,'p0');
  });
}

for(const [trait,source] of [['Wonder Guard','listed'],['Rage Powder','move'],['Quiver Dance','move']]){
  test('Painter applies recipient eligibility when copying Type Package '+trait,()=>{
    let game=fixture(true);
    Object.assign(game.state.players[1],{trainerClass:'Painter',balance:3000});
    game.state.classStateByPlayerId.b.className='Painter';
    for(const [id,naturalTier] of [['eligible','Safari'],['other','Master']])
      game.state.pokemonRecords.push({id,name:'Ditto',trainerId:'b',status:'Active',rosterType:'Active',naturalTier});
    game=run(game,{...cmd,trait,source});
    const copy=require('../class-copy-customization');
    const saved=game.painterCopyOffers.find(o=>o.name===trait);
    const visible=copy.offers(game,'b');
    const apex=trait==='Quiver Dance';
    assert.deepEqual(visible.map(o=>o.recipientIds),apex?[['eligible']]:[]);
    const purchase={command:'painter-copy',choice:'copy',playerId:'b',offerId:saved.id,requestId:'copy',expectedVersion:game.version};
    for(const pokemonId of apex?['other']:['other','eligible']){
      const result=teams.execute(game,'bob',{...purchase,pokemonId},now);
      assert.equal(result.ok,false);
      assert.equal(game.state.players[1].balance,3000);
    }
    if(apex){
      game=run(game,{...purchase,pokemonId:'eligible'},'bob');
      assert.equal(game.state.players[1].balance,1000);
      assert.deepEqual(game.state.pokemonRecords.find(p=>p.id==='eligible').effectBuffs[0].moveNames,[trait]);
    }
  });
}

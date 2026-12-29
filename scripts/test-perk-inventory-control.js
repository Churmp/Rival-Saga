'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const commands=require('../perk-commands'),control=require('../perk-inventory-control'),effects=require('../token-control-effects');
const priority=require('../referee-priority'),pass=require('../referee-pass-command');
const root=require('../referee-resolution-command'),undo=require('../undo-commands');
const reload=g=>JSON.parse(JSON.stringify(g));
function fixture(){
  return {version:1,members:[{userId:'alex',role:'owner'},{userId:'blair'}],state:{
    series:'Kanto',gym:1,phaseState:{'Kanto:G1':{currentPhase:'action'}},
    players:[{id:'a',siteUserId:'alex',perks:['Token Freeze','Terminator'],inventory:[],balance:1000},{id:'b',siteUserId:'blair',perks:[],inventory:[{id:'x',name:'Immunity',type:'Token'},{id:'y',name:'Immunity',type:'Token'},
      ...['i','j','k'].map(id=>({id,name:'Leftovers',type:'Item'}))],balance:2000}],
    pokemonRecords:['a','b'].map(trainerId=>({id:trainerId+'-abra',name:'Abra',status:'Active',rosterType:'Active',trainerId,naturalTier:'Ultra'}))}};
}

function body(g,id,inventoryRecordId,targetPlayerId='b'){
  return {command:'declare-inventory-control',requestId:'open-'+g.version,expectedVersion:g.version,playerId:'a',perkId:id,inventoryRecordId,targetPlayerId};
}
function ok(r){assert.ok(r.ok,r.error);return r.game;}
function pending(g){return g.state.interactionEvents.find(e=>e.status==='open'&&e.sourceType==='perk-activation');}
function input(g){
  const event=pending(g),step=priority.currentInteractionPromptStep(event);
  return {activityId:event.id,promptId:step.id,playerId:step.actorPlayerId,requestId:'decision-'+g.version,expectedVersion:g.version};
}
function passes(g){
  for(let i=0;i<5;i++){
    const event=pending(g),step=priority.currentInteractionPromptStep(event),p=priority.ensureInteractionPromptPriority(event,step,g.state);
    if(p.complete)return g;
    g=ok(pass.apply(g,{...input(g),playerId:p.currentPriorityPlayerId}));
  }
  throw Error('Priority did not advance.');
}


const freeze='token-freeze',term='terminator',runtime=require('../token-inventory-runtime');
function declare(g,id,item,target){
  const c=body(g,id,item,target);
  g=reload(ok(commands.execute(g,'alex',c,'now')));
  assert.ok(commands.execute(g,'alex',c,'again').duplicate);
  return g;
}
function resolve(g){
  g=passes(g);
  const c=input(g);
  g=reload(ok(root.apply(g,c,'later')));
  assert.ok(root.apply(g,c,'again').duplicate);
  return g;
}
for(const [id,item] of [[freeze,'x'],[term,'i']]){
  test(id+' validates ownership, duplicate identity, resource type and timing before spending',()=>{
    const g=fixture(),b=g.state.players[1],c=body(g,id,item);
    assert.equal(commands.execute(g,'blair',c).ok,false);
    assert.equal(commands.execute(g,'alex',{...c,inventoryRecordId:id===freeze?'i':'x'}).ok,false);
    b.inventory.push({id:item,name:'Master Ball',type:'Item'});
    assert.equal(commands.execute(g,'alex',c).ok,false);
    b.inventory.pop();
    g.state.phaseState['Kanto:G1'].currentPhase='sabotage';
    assert.equal(commands.execute(g,'alex',c).ok,false);
  });
  test(id+' Quick Guard protects a hostile inventory target and confirmed use stays spent',()=>{
    let g=fixture();
    g.state.players[1].perks=['Quick Guard','Overextension'];
    g=declare(g,id,item);
    assert.ok(pending(g).payload.overextension);
    const choice={...input(g),playerId:'b',paymentSource:'quick-guard'};
    g=ok(require('../referee-response-command').apply(g,choice));
    g=passes(g);
    g=ok(require('../referee-response-resolution').apply(g,input(g)));
    assert.equal(g.state.interactionEvents[0].resolution,'negated');
    assert.equal(g.state.players[1].inventory.length,5);
    if(id===term)assert.equal(g.state.perkSystem.assignments[0].usesRemaining,2);
    else assert.equal(commands.execute(g,'alex',body(g,freeze,'y')).ok,false);
  });
  test(id+' Payday charges once and reverses with declaration',()=>{
    let g=fixture();
    g.state.lingeringStatuses=[{id:'cost',type:'payday',status:'active',targetPlayerId:'b',series:'Kanto',gym:1}];
    g=declare(g,id,item);
    assert.equal(g.state.players[0].balance,0);
    g=reverse(resolve(g));
    assert.equal(g.state.players[0].balance,1000);
  });
}
test('The chosen Immunity can respond before freezing and a missing copy is never replaced',()=>{
  let g=declare(fixture(),freeze,'x');
  const choice={...input(g),playerId:'b',inventoryRecordId:'x'};
  g=ok(require('../referee-response-command').apply(g,choice));
  g=passes(g);
  g=ok(require('../referee-response-resolution').apply(g,input(g)));
  assert.equal(g.state.interactionEvents[0].resolution,'negated');
  assert.equal(g.state.players[1].inventory[0].id,'y');
  g=declare(fixture(),freeze,'x');
  g.state.players[1].inventory.shift();
  g=resolve(g);
  assert.ok(!g.state.lingeringStatuses?.length);
});
test('Max Guard protects a TM, Master Ball is excluded, self destruction is allowed',()=>{
  let g=fixture();
  g.state.players[1].perks=['Max Guard'];
  g.state.players[1].inventory.push({id:'tm',name:'Psychic',type:'TM'},{id:'mb',name:'Master Ball',type:'Item'});
  assert.equal(commands.execute(g,'alex',body(g,term,'mb')).ok,false);
  g=resolve(declare(g,term,'tm'));
  assert.ok(g.state.players[1].inventory.some(r=>r.id==='tm'));
  g.state.players[0].inventory.push({id:'own',name:'Leftovers',type:'Item'});
  g=resolve(declare(g,term,'own','a'));
  assert.equal(g.state.players[0].inventory.length,0);
});
for(const copies of [1,2])test('Terminator opens only required locked TM repairs with '+copies+' copies',()=>{
  let g=fixture();
  const s=g.state,key='Kanto:G1';
  s.phaseState[key]={currentPhase:'battle',flowState:'teamBuild',battlePhase:{substep:'teamPreparation'}};
  const m=s.pokemonRecords[1];m.name='Gible';
  for(let i=1;i<=copies;i++)s.players[1].inventory.push({id:'tm'+i,type:'TM',moveName:'Fire Blast',name:'TM: Fire Blast'});
  const slot={pokemonRecordId:m.id,moves:['Fire Blast'],moveProvenance:[{moveName:'Fire Blast',source:'tm',inventoryRecordId:'tm1'}]};
  s.teambuilder={activeBuildByPlayerId:{b:'draft'},buildsByPlayerId:{b:[{id:'draft',playerId:'b',slots:[slot]}]}};
  s.battleTeams={[key]:{b:{locked:true,lockedSlots:[{pokemonRecordId:m.id,setSnapshot:reload(slot)}]}}};
  g=resolve(declare(g,term,'tm1'));
  const windows=g.state.phaseState[key].battlePhase.revisionWindows||[];
  assert.deepEqual(windows.map(w=>w.affectedPokemonRecordId),copies===1?[m.id]:[]);
  assert.ok(!g.state.players[1].inventory.some(r=>r.id==='tm1'));
  g=reverse(g);
  assert.ok(g.state.players[1].inventory.some(r=>r.id==='tm1'));
});
test('Frozen Immunity cannot respond, a second copy can, and Undo removes the freeze',()=>{
  let g=resolve(declare(fixture(),freeze,'x'));
  g=declare(g,term,'i');
  const choice={...input(g),playerId:'b',inventoryRecordId:'x'};
  const response=require('../referee-response-command');
  assert.match(response.apply(g,choice).error,/Freeze/);
  ok(response.apply(g,{...choice,inventoryRecordId:'y'}));
  g=reverse(g);
  assert.ok(!g.state.lingeringStatuses?.length);
});
test('Temporary Curse expires normally and successful hostile Freeze triggers Iron Barbs',()=>{
  let g=fixture();
  const b=g.state.players[1];
  b.perks=['Iron Barbs'];
  b.inventory.push(runtime.temporaryCopy({id:'base',name:'Haze',tokenDefinitionId:'haze-curse',type:'Token'},
    {id:'temp',ownerPlayerId:'b',series:'Kanto',gym:1,phase:'action'}));
  g=resolve(declare(g,freeze,'temp'));
  assert.ok(g.state.interactionEvents.some(e=>e.sourceType==='iron-barbs'));
  assert.equal(runtime.expireInventory(g.state.players,{state:g.state,series:'Kanto',gym:2,phase:'action'}).removedTemporaryCopies.length,1);
});
test('Presence can decline or protect a targeted Item',()=>{
  let g=fixture(),s=g.state;
  Object.assign(s.players[1],{trainerClass:'Ace Trainer',trainerClassInstanceId:'ace'});
  s.classStateByPlayerId={b:{className:'Ace Trainer',instanceId:'ace',presenceGymKey:'Kanto:G1',presence:2}};
  g=passes(declare(g,term,'i'));
  g=ok(root.apply(g,input(g),'now'));
  const event=pending(g);
  assert.ok(event?.payload.presencePending);
  for(const protect of [true,false]){
    const result=ok(require('../class-presence-choice').execute(reload(g),'blair',{playerId:'b',activityId:event.id,
      requestId:'presence',expectedVersion:g.version,protect},'now'));
    assert.equal(result.state.players[1].inventory.some(i=>i.id==='i'),protect);
  }
});
test('Teleport returns the original Item choice without a second Terminator charge',()=>{
  let g=fixture();
  g.state.players[1].inventory.push({id:'tp',name:'Teleport',type:'TOKEN',tokenDefinitionId:'teleport'});
  g=declare(g,term,'i');
  g=passes(ok(require('../referee-response-command').apply(g,{...input(g),playerId:'b',inventoryRecordId:'tp'})));
  g=reload(ok(require('../referee-response-resolution').apply(g,input(g))));
  assert.equal(g.state.interactionEvents[0].resolution,'delayed');
  g.state.gym=2;g.state.currentPhase='action';g.state.phaseState['Kanto:G2']={currentPhase:'action'};
  const patch=require('../referee-lifecycle').settle(g.state,'boundary');
  require('../referee-teleport').settle(g,patch,'return');
  g=resolve(g);
  assert.equal(g.state.perkSystem.assignments[0].usesRemaining,2);
  assert.ok(!g.state.players[1].inventory.some(r=>r.id==='i'));
});
test('Gym End retires Freeze and preserves an unfinished Counterspell cooldown',()=>{
  const g=fixture(),b=g.state.players[1];
  b.inventory[0]=runtime.cooldownRestoration(b.inventory[0],{series:'Kanto',gym:1,phase:'action',
    ownerPlayerId:'b',sourceResponseId:'counter',sourceDefinitionId:'immunity'});
  const s=resolve(declare(g,freeze,'x')).state;
  const context={state:s,playerId:'b',series:'Kanto',gym:1,phase:'shop'};
  s.phaseState['Kanto:G1']={currentPhase:'shop',flowState:'endGym'};
  require('../referee-lifecycle').settle(s,'end');
  assert.equal(s.lingeringStatuses.find(r=>r.type===freeze).status,'expired');
  assert.equal(runtime.itemAvailability(s.players[1].inventory[0],context).status,'cooldown');
});
function reverse(g){
  for(const d of [...g.undoFoundation.decisions].reverse())
    g=reload(ok(undo.execute(g,'alex',{command:'undo',decisionId:d.id,requestId:'undo-'+g.version,expectedVersion:g.version},'undo')));
  return g;
}
test('Freeze follows the selected copy, leaves duplicates usable and ends at Gym End',()=>{
  let g=fixture();
  g.state.players[1].perks=['Max Guard'];
  g=resolve(declare(g,freeze,'x'));
  const s=g.state,[a,b]=s.players;
  assert.equal(runtime.itemAvailability(b.inventory[0],{state:s}).ok,false);
  assert.equal(commands.execute(g,'alex',body(g,freeze,'y'),'now').ok,false);
  const copy=b.inventory.shift();a.inventory.push(copy);a.perks=[];
  assert.ok(runtime.itemAvailability(b.inventory[0],{state:s}).ok);
  assert.match(runtime.itemAvailability(copy,{state:s}).reason,/Freeze/);
  s.phaseState['Kanto:G1'].flowState='endGym';
  assert.ok(runtime.itemAvailability(copy,{state:s}).ok);
});
test('Terminator clears only the exact assignment, spends three times and restores in order',()=>{
  let g=fixture();
  g.state.teambuilder={buildsByPlayerId:{b:[{slots:['i','j'].map(itemInventoryItemId=>({itemInventoryItemId,item:'Leftovers'}))}]}};
  for(const item of ['i','j','k']){
    g=resolve(declare(g,term,item));
    assert.ok(!g.state.players[1].inventory.some(i=>i.id===item));
    if(item==='i')assert.deepEqual(g.state.teambuilder.buildsByPlayerId.b[0].slots.map(r=>r.item),['','Leftovers']);
  }
  assert.deepEqual(g.state.players[0].perks,['Token Freeze']);
  g=reverse(g);
  assert.equal(g.state.players[1].inventory.length,5);
  assert.equal(control.view(g,['a']).find(r=>r.perkId===term).uses,3);
});

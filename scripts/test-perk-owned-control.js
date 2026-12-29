'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const commands=require('../perk-commands'),control=require('../perk-owned-control'),effects=require('../token-control-effects');
const priority=require('../referee-priority'),pass=require('../referee-pass-command');
const root=require('../referee-resolution-command'),undo=require('../undo-commands');
const reload=g=>JSON.parse(JSON.stringify(g));
function fixture(){
  return {version:1,members:[{userId:'alex',role:'owner'},{userId:'blair'}],state:{
    series:'Kanto',gym:1,phaseState:{'Kanto:G1':{currentPhase:'action'}},
    players:[{id:'a',siteUserId:'alex',perks:['Roid Rage','Substitute Doll'],inventory:[],balance:1000},{id:'b',siteUserId:'blair',perks:[],balance:2000}],
    pokemonRecords:['a','b'].map(trainerId=>({id:trainerId+'-abra',name:'Abra',status:'Active',rosterType:'Active',trainerId,naturalTier:'Ultra'}))}};
}

function body(g,id,targetPokemonId='a-abra'){
  return {command:'declare-owned-control',requestId:'open-'+g.version,expectedVersion:g.version,playerId:'a',perkId:id,targetPokemonId};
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

const rage='roid-rage',doll='substitute-doll';
function resolve(g,id){
  const command=body(g,id);
  g=reload(ok(commands.execute(g,'alex',command,'now')));
  assert.ok(commands.execute(g,'alex',command,'again').duplicate);
  g=passes(g);
  const request=input(g);
  g=reload(ok(root.apply(g,request,'later')));
  assert.ok(root.apply(g,request,'again').duplicate);
  const event=g.state.interactionEvents.find(e=>e.id===request.activityId);
  assert.equal(event.status,'resolved',JSON.stringify(event.resolution));
  return g;
}
test('Pre-Gym Perk uses the same priority and wraps to the first seat',()=>{
 const g=fixture(),s=g.state,gymKey='Kanto:G1';
 s.phase=s.currentPhase='start';s.phaseState[gymKey]={currentPhase:'start',flowState:'preGym'};
 s.classWindow={gymKey,status:'complete'};
 s.openingFlow={gymKey,stage:'pre-gym',currentPlayerId:'a'};
 g.openingFlowLedger={gymKey,stage:'pre-gym',order:['b','a'],cursor:1};
 const next=ok(commands.execute(g,'alex',body(g,doll),'now'));
 assert.equal(next.state.openingFlow.currentPlayerId,'b');
 assert.equal(next.openingFlowLedger.consecutivePasses,0);
});
for(const id of [rage,doll]){
  test(id+' verifies recipient, timing, owner and spend through ordered undo',()=>{
    let g=fixture();
    for(const c of [body(g,id,'b-abra'),{...body(g,id),tokenId:'rare-candy'}])assert.equal(commands.execute(g,'alex',c,'now').ok,false);
    assert.equal(commands.execute(g,'blair',body(g,id),'now').ok,false);
    assert.deepEqual(control.view(g,['b']),[]);
    g.state.phaseState['Kanto:G1'].currentPhase='sabotage';
    assert.equal(commands.execute(g,'alex',body(g,id),'now').ok,false);
    g.state.phaseState['Kanto:G1'].currentPhase='action';
    g=resolve(g,id);
    assert.equal(g.state.lingeringStatuses.length,1);
    assert.equal(g.state.lingeringStatuses[0].targetPokemonId,'a-abra');
    assert.equal(control.remaining(g,'a',id),2);
    assert.deepEqual(g.state.players[0].inventory,[]);
    assert.equal(commands.execute(g,'alex',body(g,id),'next').ok,false);
    for(const d of [...g.undoFoundation.decisions].reverse()){
      g=reload(ok(undo.execute(g,'alex',{command:'undo',decisionId:d.id,requestId:'undo-'+g.version,expectedVersion:g.version},'undo')));
    }
    assert.equal(control.remaining(g,'a',id),0);
    assert.ok(!g.state.lingeringStatuses?.length);
    assert.ok(!g.state.pokemonRecords[0].effectBuffs?.length);
  });
}
test('independent rolling cooldowns span Series and never accumulate',()=>{
  let g=fixture();
  g.state.seriesOrder=['Kanto','Johto'];
  g.state.gym=9;
  g.state.phaseState['Kanto:G9']={currentPhase:'action'};
  g=resolve(g,rage);
  assert.equal(control.remaining(g,'a',doll),0);
  g=resolve(g,doll);
  assert.equal(g.state.lingeringStatuses.length,2);
  g.state.series='Johto';
  for(const gym of [1,2,6]){
    g.state.gym=gym;
    for(const id of [rage,doll])assert.equal(control.remaining(g,'a',id),gym===1?1:0);
  }
  g.state.phaseState['Johto:G6']={currentPhase:'action'};
  g=resolve(g,rage);
  assert.equal(control.remaining(g,'a',rage),2);
});
test('Roid Rage shares duration and exact-record protection with a Rage Candy Bar',()=>{
  const s=resolve(fixture(),rage).state;
  const options={series:'Kanto',gym:1,seriesOrder:['Kanto','Johto']};
  effects.resolveRageCandyBar(s,{targetPokemonId:'a-abra'},options);
  assert.equal(s.lingeringStatuses.length,1);
  assert.equal(s.lingeringStatuses[0].durationGyms,4);
  assert.deepEqual(s.pokemonRecords[0].effectBuffs.map(b=>b.amount),[3,252]);
  for(const m of s.pokemonRecords)assert.equal(effects.pokemonHasRestrictImmunity(s,m,options),m.trainerId==='a');
  s.gym=5;
  s.phaseState['Kanto:G5']={currentPhase:'action'};
  require('../referee-lifecycle').settle(s,'now');
  assert.equal(s.lingeringStatuses[0].status,'expired');
  assert.ok(s.pokemonRecords[0].effectBuffs.every(b=>b.status==='expired'));
  assert.equal(effects.pokemonHasRestrictImmunity(s,s.pokemonRecords[0],{...options,gym:5}),false);
});
function hit(s,effectType,extra={}){
  return effects.interceptEffectWithSubstitute(s,{effectType,sourcePlayerId:'b',applicationScope:'selectedRosterInstances',
    selectedRosterInstanceIds:['a-abra','b-abra'],sourceEffectId:'hit',...extra},{series:'Kanto',gym:1});
}
test('Doll checks prior protections, blocks only one recipient, then leaves ordinary Substitute',()=>{
  const s=resolve(fixture(),doll).state,shield=s.lingeringStatuses[0];
  for(const type of ['rare-candy','purge','ban','restrict'])hit(s,type);
  s.players[0].perks.push('Herbalist');
  hit(s,'haze-curse',{isCurse:true});
  s.players[0].perks.pop();
  assert.equal(shield.status,'active');
  effects.resolveSubstitutePlacement(s,{targetPokemonId:'a-abra'},{series:'Kanto',gym:1,makeId:()=> 'sub'});
  const sub=s.lingeringStatuses.at(-1);
  assert.notEqual(sub.id,shield.id);
  const old={id:'old',type:'old-reliable',targetPokemonId:'a-abra',targetPlayerId:'a',series:'Kanto',gym:1,status:'active'};
  s.lingeringStatuses.push(old);
  for(const next of [old,shield,sub]){
    assert.equal(next.status,'active');
    const r=hit(s,'common-candy');
    assert.deepEqual(r.excludedRosterInstanceIds,['a-abra']);
    assert.notEqual(next.status,'active');
  }
  assert.deepEqual(hit(s,'common-candy').excludedRosterInstanceIds,[]);
});
test('unused Doll expires at Gym End without a cooldown refund',()=>{
  const g=resolve(fixture(),doll),s=g.state;
  s.phaseState['Kanto:G1'].flowState='endGym';
  require('../referee-lifecycle').settle(s,'now');
  assert.equal(s.lingeringStatuses[0].status,'expired');
  assert.equal(control.remaining(g,'a',doll),2);
});

for(const id of [rage,doll]){
  test(id+' stays spent after Immunity, even after losing and regaining the Perk',()=>{
    let g=fixture();
    g.state.players[1].inventory=[{id:'shield',type:'TOKEN',tokenDefinitionId:'immunity',name:'Immunity'}];
    g=ok(commands.execute(g,'alex',body(g,id),'now'));
    g=ok(pass.apply(g,{...input(g),playerId:'a'}));
    g=ok(require('../referee-response-command').apply(g,{...input(g),playerId:'b',inventoryRecordId:'shield'},'now'));
    g=passes(g);
    g=reload(ok(require('../referee-response-resolution').apply(g,input(g),'response')));
    assert.equal(g.state.interactionEvents[0].resolution,'negated');
    assert.ok(!g.state.lingeringStatuses?.length);
    assert.equal(g.state.players[1].inventory.length,0);
    const owner=g.state.players[0],owned=owner.perks;
    owner.perks=[];
    assert.deepEqual(control.view(g,['a']),[]);
    owner.perks=owned;
    assert.equal(control.view(g,['a']).find(o=>o.perkId===id).wait,2);
  });
}

test('Snatch can redirect a Doll to a Pokémon already carrying an ordinary Substitute',()=>{
  let g=fixture();
  effects.resolveSubstitutePlacement(g.state,{targetPokemonId:'b-abra'},{series:'Kanto',gym:1,makeId:()=> 'sub'});
  g.state.players[1].inventory=[{id:'snatch',type:'TOKEN',tokenDefinitionId:'snatch',name:'Snatch'}];
  g=ok(commands.execute(g,'alex',body(g,doll),'now'));
  g=ok(pass.apply(g,{...input(g),playerId:'a'}));
  g=ok(require('../referee-response-command').apply(g,{...input(g),playerId:'b',inventoryRecordId:'snatch',targetPokemonId:'b-abra'},'now'));
  g=passes(g);
  g=ok(require('../referee-response-resolution').apply(g,input(g),'response'));
  g=passes(g);
  g=reload(ok(root.apply(g,input(g),'later')));
  const applied=g.state.lingeringStatuses.filter(s=>s.status==='active'&&s.targetPokemonId==='b-abra');
  assert.deepEqual(applied.map(s=>s.type),['substitute-attached','substitute-doll']);
  assert.equal(control.remaining(g,'a',doll),2);
  assert.equal(control.remaining(g,'b',doll),0);
});

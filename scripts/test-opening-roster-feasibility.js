'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const adapters=require('../opening-modifier-adapters'),selection=require('../modifier-selection');
const now='2026-12-04T12:00:00.000Z';
function fixture(){
 const state={series:'Kanto',gym:3,currentPhase:'start',players:[{id:'a',badgePoints:100,inventory:[]},{id:'b',badgePoints:100,inventory:[]}],modifierInstances:[],pokemonRecords:[],log:[]};
 for(const p of state.players)state.pokemonRecords.push(...['Bulbasaur','Charmander','Squirtle','Geodude','Gastly','Magnemite'].map((name,i)=>({id:p.id+i,name,trainerId:p.id,status:'Active',rosterType:'Active'})));
 const generation=selection.create({id:'g',gameId:'game',series:'Kanto',gym:3,context:adapters.context(state),now});
 return {version:1,members:[{userId:'host',role:'owner'}],state,openingFlowLedger:{gymKey:'Kanto:G3',stage:'modifiers',generation}};
}
function assess(game,id,providers=adapters.providersFor(game.state,now,game)){
 return selection.assess(selection.catalog.entries.find(r=>r.id===id),game.openingFlowLedger.generation,providers);
}
test('Weighted Monotype Cup activates immediately for qualifying Parties and accepts different qualifying Types',()=>{
 const game=fixture(),state=game.state,now=new Date().toISOString();
 state.gym=4;
 for(const row of state.pokemonRecords)row.name=row.trainerId==='a'?'Pikachu':'Charmander';
 const live=adapters.providersFor(state,now,game),providers=Object.fromEntries(selection.catalog.entries.map(row=>
  [row.id,row.id==='monotype-cup'?live[row.id]:{inspect:()=>({status:'ineligible',reason:'fixture'}),activateRules(){}}]));
 const session=selection.create({id:'immediate',gameId:'match',series:state.series,gym:state.gym,...adapters.openingInputs(state),now});
 const generation=selection.step(session,{providers,now,random:()=>0});
 assert.equal(generation.instances[0].modifierId,'monotype-cup');assert.equal(generation.campaign,null);
 require('../monotype-campaign').publish(game,generation);
 const rules=require('../server-team-rules').createValidationContext(game.state);
 for(const p of state.players){
   const slots=state.pokemonRecords.filter(row=>row.trainerId===p.id).map(row=>({pokemonRecordId:row.id}));
   assert.deepEqual(rules.formatTeamErrors({slots},p.id),[]);
   assert.match(rules.formatTeamErrors({slots:slots.slice(1)},p.id)[0].message,/all 6/);
 }
});
test('Campaign rechecks at opening, carries one load across a Series, and stops after its fourth Gym',()=>{
 const {state}=fixture(),campaign=require('../monotype-campaign'),phase=require('../modifier-gym-end');
 const initial={id:'origin',modifierId:'monotype-campaign',series:'Kanto',gym:9,gymKey:'Kanto:G9',status:'expired',
   parameters:{remainingGyms:4,focusTypes:['Water','Water']}};
 state.seriesOrder=['Kanto','Johto'];state.series='Johto';state.modifierInstances=[initial];
 for(const row of state.pokemonRecords)row.name='Pikachu';
 for(const gym of [1,2,3,4]){
   state.gym=gym;
   const inputs=adapters.openingInputs(state);
   if(gym===4){assert.equal(inputs.campaign,null);assert.equal(inputs.instances.length,0);break;}
   assert.equal(inputs.campaign.remainingGyms,4-gym);
   assert.equal(selection.modifierLoad(inputs.instances,'Johto:G'+gym),1);
   const game={state};campaign.publish(game,inputs);
   const before=structuredClone(state),gymKey='Johto:G'+gym;
   before.currentPhase='shop';before.phaseState={[gymKey]:{currentPhase:'shop',flowState:'shopping'}};
   state.currentPhase='shop';state.phaseState={[gymKey]:{currentPhase:'shop',flowState:'endGym'}};
   const patch={};phase.settle(game,before,patch,now);
   assert.equal(patch.modifiers[0].after.status,'expired');
 }
 state.series='Kanto';state.gym=5;
 state.modifierInstances=[{...initial,gym:4,gymKey:'Kanto:G4'}];
 const qualified=adapters.openingInputs(state);assert.equal(qualified.campaign,null);
 assert.equal(qualified.instances[0].modifierId,'monotype-cup');
 campaign.publish({state},qualified);
 assert.ok(require('../team-permission-rules').activeModifier(state,'monotype-cup'));
});
test('Monotype Cup checks a complete common-Type Party for every Trainer',()=>{
 const {state}=fixture(),blocked=()=>require('../modifier-party-types').firstTrainerWithoutLegalParty(state,'monotype-cup',Date.parse(now));
 for(const row of state.pokemonRecords)row.name=row.id==='b5'?'Charmander':'Pikachu';
 assert.equal(blocked()?.id,'b');
 state.pokemonRecords.find(row=>row.id==='b5').name='Magnemite';
 assert.equal(blocked(),undefined);
});
test('M9.12 opening checks live typing and excludes Inheritance only when both Embargoes suppress it',()=>{
 const game=fixture(),generation=game.openingFlowLedger.generation;
 assert.equal(assess(game,'half-monotype').reason,'no_legal_party');
 for(const player of game.state.players){
  for(let index=6;index<=7;index++)game.state.pokemonRecords.push({
   id:player.id+index,trainerId:player.id,name:'Bulbasaur',status:'Active',rosterType:'Active'
  });
 }
 assert.equal(assess(game,'half-monotype').status,'eligible');
 assert.equal(assess(game,'type-clause').reason,'gym_eligibility');
 for(const id of ['move-embargo','ability-embargo']){
  generation.instances.push({instanceId:id,modifierId:id,gymKey:'Kanto:G3',status:'active',source:'natural',contributesToLoad:true,parameters:{}});
  assert.equal(assess(game,'inheritance-exhibition').status,id==='move-embargo'?'eligible':'ineligible');
 }
 assert.equal(assess(game,'inheritance-exhibition').reason,'fully_suppressed');
 generation.instances[0].suppressed=true;
 assert.equal(assess(game,'inheritance-exhibition').status,'eligible');
});
for(const id of ['bluntmons-exhibition','alphabet-cup-exhibition','aaa-exhibition'])test(id+' selected setup preserves source identity through retry, reload and correction',()=>{
 const game=fixture();assert.equal(assess(game,id).status,'eligible');
 if(id==='bluntmons-exhibition'){
  const missing=structuredClone(game);missing.state.pokemonRecords=missing.state.pokemonRecords.filter(p=>p.id!=='b5');
  assert.equal(assess(missing,id).status,'ineligible');
 }
 game.openingFlowLedger.generation.instances.push({instanceId:'exhibition',modifierId:id,gymKey:'Kanto:G3',status:'pending',source:'natural',contributesToLoad:true,parameters:{},activationOrder:1});
 const body={command:'apply',instanceId:'exhibition',requestId:'apply',expectedVersion:game.version};
 assert.equal(adapters.resolve(game,'outsider',body,{now}).ok,false);
 const applied=adapters.resolve(game,'host',body,{now});assert.ok(applied.ok,applied.reason);
 const saved=JSON.parse(JSON.stringify(applied.game));assert.equal(saved.state.modifierInstances[0].id,'exhibition');
 assert.equal(adapters.resolve(saved,'host',body,{now}).duplicate,true);
 const undone=adapters.resolve(saved,'host',{...body,command:'undo',requestId:'undo',expectedVersion:saved.version},{now});assert.ok(undone.ok,undone.reason);
 assert.equal(undone.game.state.modifierInstances.length,0);assert.deepEqual(undone.game.state.pokemonRecords,game.state.pokemonRecords);
});
test('roster eligibility uses live server state without persisting rosters in generation context',()=>{
 const game=fixture(),before=structuredClone(game);
 assert.equal(assess(game,'type-diversity',adapters.providers).status,'unsupported');
 assert.equal(assess(game,'type-diversity').status,'eligible');
 assert.equal(assess(game,'type-rivalry').status,'eligible');
 assert.deepEqual(game,before);
 assert.ok(!JSON.stringify(game.openingFlowLedger.generation.context).includes('Bulbasaur'));
 game.state.pokemonRecords=game.state.pokemonRecords.filter(p=>p.trainerId==='a');
 assert.equal(assess(game,'type-diversity').status,'ineligible');
 assert.equal(assess(game,'type-rivalry').status,'ineligible');
});
test('pending roster setup and missing authoritative Party history remain unresolved, not ineligible',()=>{
 const game=fixture();
 for(const id of ['fresh-faces','old-reliables'])assert.equal(assess(game,id).status,'unsupported');
 game.openingFlowLedger.generation.instances.push({instanceId:'audit',modifierId:'roster-audit',gymKey:'Kanto:G3',status:'pending',source:'natural',contributesToLoad:true,parameters:{}});
 assert.equal(assess(game,'type-diversity').reason,'pending_party_setup');
 assert.equal(assess(game,'type-rivalry').reason,'pending_party_setup');
});
test('selected Type Rivalry retains its exact pair and rejects a stale roster before mutation',()=>{
 const game=fixture(),options=assess(game,'type-rivalry').legalParameters;
 const parameters=options.find(p=>p.types.includes('Electric'));assert.ok(parameters);
 game.openingFlowLedger.generation.instances.push({instanceId:'pair',modifierId:'type-rivalry',gymKey:'Kanto:G3',status:'pending',source:'natural',contributesToLoad:true,parameters,activationOrder:1});
 const body={command:'apply',instanceId:'pair',requestId:'apply',expectedVersion:1};
 const stale=structuredClone(game);stale.state.pokemonRecords=stale.state.pokemonRecords.filter(p=>p.trainerId!=='b');
 const before=structuredClone(stale);
 assert.equal(adapters.resolve(stale,'host',body,{now}).ok,false);assert.deepEqual(stale,before);
 const result=adapters.resolve(game,'host',body,{now,draw:()=>{throw Error('Saved pair must not redraw');}});assert.ok(result.ok,result.reason);
 const saved=JSON.parse(JSON.stringify(result.game));assert.deepEqual(saved.state.modifierInstances[0].parameters,parameters);
 assert.equal(adapters.resolve(saved,'host',body,{now}).duplicate,true);
 const undone=adapters.resolve(saved,'host',{...body,command:'undo',requestId:'undo',expectedVersion:saved.version},{now});assert.ok(undone.ok,undone.reason);
 assert.deepEqual(undone.game.openingFlowLedger.generation.instances[0].parameters,parameters);
});

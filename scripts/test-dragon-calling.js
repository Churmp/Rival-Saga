'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const route=require('../route-action-commands'),undo=require('../undo-commands'),dragon=require('../class-dragon-calling');
const setup=()=>{
  const player={id:'a',siteUserId:'owner',name:'A',inventory:[],balance:5000,trainerClass:'Dragon Tamer',trainerClassInstanceId:'dragon'};
  const resident={residentId:'Abra',speciesId:'abra',displayName:'Abra',permanent:true,encounterWeight:1,battleTier:{id:'lc'},routeId:'route-1'};
  const r={routeId:'route-1',routeNumber:1,residents:[resident],pendingEncounterOpportunities:[],encounterResults:[],
    suppressions:[],publicDiscoveryResidentIds:[],privateKnowledgeByPlayerId:{}};
  const state={series:'Kanto',gym:3,currentPhase:'action',phaseState:{},players:[player],log:[],pokemonRecords:[],
    classStateByPlayerId:{a:{instanceId:'dragon',className:'Dragon Tamer'}},
    v2:{routeEncounterBySeriesId:{Kanto:{seriesId:'Kanto',revision:0,counters:{},routes:[r]}}}};
  require('../team-rule-context').syncOwnershipLists(state,'a');
  require('../provisional-declaration-runtime').actionGymState(state,{create:true}).turnOrderPlayerIds=['a'];
  return {version:1,members:[{userId:'host',role:'owner'},{userId:'owner',role:'player'}],state};
};
const reload=x=>JSON.parse(JSON.stringify(x));
let serial=0;
const start={command:'explore',routeNumber:1,dragonType:'Dragon'};
const send=(g,c,user='owner')=>route.execute(g,user,{requestId:'cmd'+ ++serial,expectedVersion:g.version,playerId:'a',...c},'now');
const checked=r=>{assert.ok(r.ok,r.error);return reload(r.game);};
const reverse=(g,all=false)=>checked(undo.execute(g,'host',{command:all?'undo-action':'undo',expectedVersion:g.version,
  decisionId:all?require('../action-undo-groups').groups(g)[0].id:g.undoFoundation.decisions.findLast(d=>d.status==='available').id,requestId:'undo'+ ++serial},'later'));
for(const dragonType of ['Dragon','Flying'])test(dragonType+' reveal, exact choice, payment, replay and grouped undo',()=>{
  const g=setup(),cmd={...start,dragonType,requestId:'start'};
  const open=checked(send(g,cmd)),v=dragon.view(open,'a').pending;
  assert.ok(send(open,cmd).duplicate);
  assert.equal(open.state.players[0].balance,3000);
  assert.equal(new Set(v.options.map(o=>o.id)).size,4);
  const forms=require('../team-form-rules');
  for(const o of v.options){
    assert.ok(require('../class-typed-acquisition-pool').matchesType(o.name,dragonType));
    assert.ok(forms.tierIndex(o.tier)<=forms.tierIndex(forms.gymNaturalTier(g.state))+2);
  }
  const pick={command:'dragon-claim',opportunityId:v.opportunityId,speciesId:v.options[0].id,requestId:'pick'};
  assert.equal(send(open,pick,'host').status,403);
  for(const change of [{speciesId:'fake'},{command:'draw'},{command:'fly-claim'},{tokenId:'ball'},{expectedVersion:1}])
    assert.equal(send(open,{...pick,...change}).ok,false);
  const taken=checked(send(open,pick));
  assert.ok(send(taken,pick).duplicate);
  assert.equal(taken.state.pokemonRecords[0].name,v.options[0].name);
  assert.equal(taken.state.rosterAcquisitions[0].kind,'dragon-calling');
  assert.equal(dragon.view(taken,'a'),undefined);
  assert.equal(send(taken,start).ok,false);
  const routeState=taken.state.v2.routeEncounterBySeriesId.Kanto.routes[0];
  assert.deepEqual(routeState.residents,g.state.v2.routeEncounterBySeriesId.Kanto.routes[0].residents);
  assert.deepEqual(routeState.publicDiscoveryResidentIds,[]);
  assert.deepEqual(routeState.encounterResults,[]);
  const pending=reverse(taken);
  assert.deepEqual(dragon.view(pending,'a').pending.options,v.options);
  assert.equal(pending.state.players[0].balance,3000);
  const again=checked(send(pending,{...pick,requestId:'again'}));
  assert.equal(again.state.pokemonRecords[0].id,taken.state.pokemonRecords[0].id);
  const restored=reverse(again,true);
  assert.equal(restored.state.players[0].balance,5000);
  assert.equal(restored.state.pokemonRecords.length,0);
  const repeated=checked(send(restored,{...cmd,requestId:'replay'}));
  assert.deepEqual(dragon.view(repeated,'a').pending.options,v.options);
});
test('Dragon Calling leaves Infestation for a later Route draw through claim, reload and undo',()=>{
  const g=setup(),hazard=require('../infestation-runtime');
  g.state.players.push({id:'b',name:'B',balance:1000,inventory:[]});
  const status=hazard.establish(g.state,{actorPlayerId:'b',targetPlayerId:'a',sourceEffectId:'infest'},'now');
  // Force an Infestation hit if the replacement ever draws from the Route.
  g.state.v2.routeEncounterBySeriesId.Kanto.routes[0].residents=[];
  const open=checked(send(g,start)),v=dragon.view(open,'a').pending;
  assert.equal(v.options.length,4);
  const taken=checked(send(open,{command:'dragon-claim',opportunityId:v.opportunityId,speciesId:v.options[0].id}));
  assert.equal(taken.state.pokemonRecords[0].name,v.options[0].name);
  for(const game of [open,taken,reverse(taken),reverse(taken,true)]){
    assert.deepEqual(game.state.lingeringStatuses,[status]);
    assert.equal(hazard.draw(game.state,'a',[],'next-draw').id,status.id);
  }
});
test('Invalid declarations, unaffordable costs and Permafrost fail without a charge',()=>{
  const g=setup();
  for(const change of [{familyVisit:true},{dragonType:'Water'},{excavate:true},{flyMaterialIds:['a','b']}])
    assert.equal(send(g,{...start,...change}).ok,false);
  g.state.players[0].balance=1999;
  assert.equal(send(g,start).ok,false);
  g.state.players[0].balance=2000;
  require('../class-permafrost').freeze(g.state,{playerId:'b',instanceId:'ice',targetId:'a',targetInstanceId:'dragon',
    abilityId:'dragon-tamer.dragon-calling'},'freeze');
  assert.equal(send(g,start).ok,false);
  assert.equal(g.state.players[0].balance,2000);
  assert.equal(g.dragonCallingVisits,undefined);
});
test('Only the $2,000 cost applies and undo restores both balances',()=>{
  const g=setup(),s=g.state;
  s.players.push({id:'b',name:'B',inventory:[],balance:0});
  s.lingeringStatuses=[{id:'tax',type:'payday',status:'active',targetPlayerId:'b',series:s.series,gym:3}];
  s.players[0].balance=1999;
  assert.equal(dragon.view(g,'a').affordable,false);
  assert.equal(send(g,start).ok,false);
  assert.deepEqual(s.players.map(p=>p.balance),[1999,0]);
  s.players[0].balance=3000;
  const pending=checked(send(g,start));
  assert.deepEqual(pending.state.players.map(p=>p.balance),[1000,0]);
  const corrected=reverse(pending);
  assert.deepEqual(corrected.state.players.map(p=>p.balance),[3000,0]);
});
test('A copied Dragon Calling Role is spent at declaration and restored with the Action',()=>{
  const g=setup(),s=g.state;
  s.players[0].trainerClass=s.classStateByPlayerId.a.className='Actor';
  require('../class-actor-roles').replace(s,'a','dragon-tamer.dragon-calling',false,'casting:test');
  const pending=checked(send(g,start));
  assert.ok(pending.state.classStateByPlayerId.a.actorRoles.current.spent);
  const corrected=reverse(pending);
  assert.equal(corrected.state.classStateByPlayerId.a.actorRoles.current.spent,false);
});
test('Route Festival keeps its second encounter separate and waits for the owner',()=>{
  const g=setup();
  g.state.modifierInstances=[{id:'festival',gymKey:'Kanto:G3',modifierId:'route-festival',status:'active',parameters:{routeNumber:1}}];
  const open=checked(send(g,start)),v=dragon.view(open,'a').pending;
  const [,child]=open.state.v2.actionPhaseBySeriesId.Kanto.actions;
  const draw={command:'draw',opportunityId:child.opportunityId};
  assert.equal(send(open,draw).status,409);
  const claim=send(open,{command:'dragon-claim',opportunityId:v.opportunityId,speciesId:v.options[1].id});
  const taken=checked(claim);
  assert.equal(claim.outcome.nextOpportunityId,child.opportunityId);
  assert.ok(checked(send(taken,draw)).state.v2.routeEncounterBySeriesId.Kanto.routes[0].encounterResults.length);
  assert.equal(reverse(taken,true).state.players[0].balance,5000);
});
test('The host cannot preview or replace a pending choice through shared state',()=>{
  const g=checked(send(setup(),start));
  const privateView=require('../private-gameplay-delivery');
  assert.deepEqual(privateView.project(g,'host').dragonCallingOptions,[]);
  const [offer]=privateView.project(g,'owner').dragonCallingOptions;
  assert.equal(offer.pending.options[0].grantId,undefined);
  assert.ok(dragon.snapshotConflict(g,{...g.state,moneyLedger:[]}));
  assert.ok(dragon.snapshotConflict(g,{...g.state,gym:4}));
});

for(const dragonType of ['Dragon','Flying'])test('Dragon Calling · '+dragonType+' locks all four at reveal and leaves Lucky Break available',()=>{
  const original=setup(),lucky=require('../perk-lucky-break'),roll=require('../route-roll-commands');
  original.state.players[0].perks=['Lucky Break'];
  const open=checked(send(original,{...start,dragonType})),{options,opportunityId}=dragon.view(open,'a').pending;
  const {actionId}=open.dragonCallingVisits[opportunityId],before=reload(open);
  assert.equal(options.length,4);
  for(const option of options){
    for(const command of ['lucky-break','lucky-break-choose']){
      const attempt=roll.execute(open,'owner',{command,playerId:'a',actionId,residentId:option.id,
        requestId:'lucky-'+ ++serial,expectedVersion:open.version},'now');
      assert.equal(attempt.status,409);
      assert.match(attempt.error,/locks every option/);
    }
    assert.equal(send(open,{command:'fly-lucky',opportunityId,residentId:option.id}).ok,false);
  }
  assert.deepEqual(open,before);
  const chosen=checked(send(open,{command:'dragon-claim',opportunityId,speciesId:options[2].id}));
  assert.equal(chosen.state.pokemonRecords[0].name,options[2].name);
  const restored=reverse(chosen),replay=checked(send(reverse(chosen,true),{...start,dragonType}));
  for(const g of [open,restored,replay]){
    assert.deepEqual(dragon.view(g,'a').pending.options,options);
    assert.equal(g.state.players[0].balance,3000);
  }
  for(const g of [open,chosen,restored,replay])assert.ok(lucky.availableForPlayer(g.state,'a'));
});

test('Dragon Calling locks its four options while Blackbelt may compare a subsequent Fighting Draw',()=>{
 const g=setup(),s=g.state,picks=require('../class-bonus-choice');
 s.players[0].perks=['Lucky Break'];
 require('./double-major-test-fixture')(s,'a','Blackbelt');
 const candidates=require('../class-typed-acquisition-pool').tierPool(s,'a',2).filter(p=>require('../class-typed-acquisition-pool').matchesType(p.name,'Dragon'));
 const options=[candidates.find(p=>p.name==='Hakamo-o'),...candidates.filter(p=>p.name!=='Hakamo-o').slice(0,3)].map(p=>({...p,grantId:'saved-'+p.id}));
 g.dragonCallingReplay={[JSON.stringify([s.series,s.gym,'a','Dragon'])]:options};
 const open=checked(send(g,start)),v=dragon.view(open,'a').pending;
 assert.equal(picks.view(open,['a']),undefined);
 let next=checked(send(open,{command:'dragon-claim',opportunityId:v.opportunityId,speciesId:options[0].id}));
 for(const choice of ['compare','reroll'])next=checked(require('../roster-commands').execute(next,'owner',{
   command:picks.type,stepId:picks.view(next,['a']).stepId,playerId:'a',choice,requestId:choice,expectedVersion:next.version},'now'));
 assert.equal(next.state.pokemonRecords.length,2);
 assert.ok(next.state.pokemonRecords.some(p=>p.name==='Hakamo-o'));
 assert.deepEqual(next.dragonCallingReplay,g.dragonCallingReplay);
 assert.deepEqual(reverse(next,true).state.pokemonRecords,[]);
});

'use strict';
const assert=require('node:assert/strict');
const teams=require('../player-team-commands'),trade=require('../transaction-commands');
const {protagonist,now}=require('./save-the-day-fixture');
const gymId='Kanto:G3',reload=g=>JSON.parse(JSON.stringify(g));
const done=r=>{assert.ok(r.ok,r.error||r.reason);return reload(r.game);};
function send(g,command,fields={},playerId='a',api=teams){
  const user=g.state.players.find(p=>p.id===playerId).siteUserId;
  return api.execute(g,user,{command,playerId,...fields,expectedVersion:g.version,requestId:'use-'+g.version},now);
}
function fixture(name,phase='battle',quick=false){
  let g=require('./class-elemental-fixture')(name);
  const s=g.state,start=s.phaseState[gymId];
  for(const [id,user] of [['b','bob'],['c','carol']]){
    s.players.push({id,name:user,siteUserId:user,balance:10000,badgePoints:5,inventory:[]});
    g.members.push({userId:user,role:'player'});
  }
  if(quick){
    Object.assign(s.players[1],{trainerClass:'Actor',trainerClassInstanceId:'actor'});
    s.classStateByPlayerId.b={className:'Actor',instanceId:'actor',spotlight:2};
  }else{
    protagonist(s,'b');
    s.currentPhase=s.phase='start';
    s.phaseState[gymId]={currentPhase:'start',flowState:'preGym'};
    g=done(send(g,'supporting-cast',{gymId,targetPlayerId:'a'},'b'));
  }
  const st=g.state;
  st.currentPhase=st.phase=phase;
  st.phaseState[gymId]=phase==='battle'?start:{currentPhase:phase,flowState:phase==='shop'?'shopping':'action'};
  if(phase==='action')require('../provisional-declaration-runtime').actionGymState(st,{create:true}).turnOrderPlayerIds=['a','b','c'];
  return g;
}
function settle(g){
  const activityId=g.state.liveTable.currentPendingEventId;
  const ready=require('./referee-response-fixture').passAll(g,activityId);
  const playerId=g.state.interactionEvents.find(e=>e.id===activityId).actorPlayerId;
  return done(require('../referee-resolution-command').apply(ready,{activityId,playerId,promptId:'event:'+activityId,
    expectedVersion:ready.version,requestId:'resolve-'+activityId},now));
}
function answer(g,command='accept'){
  const t=g.state.transactions.find(t=>t.status==='pendingAcceptance');
  return send(g,command,{transactionId:t.id},t.toPlayerId,trade);
}
function appraisal(){
  const g=fixture('Collector','action'),s=g.state;
  s.pokemonRecords=['a','b','c'].map(id=>({id,trainerId:id,name:'Pikachu',status:'Active',rosterType:'Active'}));
  s.rosterAcquisitions=s.pokemonRecords.map(p=>({playerId:p.id,pokemonId:p.id,decisionId:'get'+p.id,
    types:['Electric'],species:'pikachu',series:'Kanto',gym:3,phase:'action',rewardKeys:[]}));
  return done(send(g,'appraise-collection',{sourceId:'primary',owner:'a',pokemonId:'a',choice:'cash'}));
}
function dragons(quick=false){
  const g=fixture('Dragon Tamer','battle',quick),s=g.state;
  for(const id of ['a','b']){
    s.pokemonRecords.push({id,trainerId:id,name:'Gible',status:'Active',rosterType:'Active'});
    s.teambuilder.activeBuildByPlayerId[id]=id;
    s.teambuilder.buildsByPlayerId[id]=[{id,playerId:id,series:'Kanto',gym:3,
      slots:[{pokemonRecordId:id,moves:['Tackle'],ability:'Sand Veil'}]}];
  }
  return done(send(g,'badge-offering',{gymId,buildId:'a',slotIndex:0,pokemonId:'a'}));
}
function workshop(plasma=false){
  const g=fixture('Ruin Maniac','shop');
  if(plasma){
    Object.assign(g.state.players[2],{trainerClass:'Plasma Grunt',trainerClassInstanceId:'grunt'});
    g.state.classStateByPlayerId.c={className:'Plasma Grunt',instanceId:'grunt'};
  }
  for(const [i,color] of ['Red','Blue'].entries())g.state.players[i].inventory=[1,2,3].map(n=>({
    id:color+n,name:color+' Shard',color,type:'SHARD',sourceType:'class-ruin-research'}));
  const tmId=require('../shop-data').tmShopData.find(p=>p.category==='Physical'&&!p.cannotPurchase&&!p.shopAction).id;
  return done(send(g,'ruin-workshop',{color:'Red',tmId}));
}
function chanceOffer(){
  let g=fixture('Protagonist','action');
  g.state.v2=require('./premium-route-fixture')().state.v2;
  const route=g.state.v2.routeEncounterBySeriesId.Kanto.routes[0];
  route.suppressions=[];
  route.residents[1].encounterWeight=1;
  for(const id of ['a','c']){
    g.state.players.find(p=>p.id===id).inventory.push({id:id+'tok',name:'Extra Encounter Token',canonicalId:'extra-encounter-token'});
    g=done(send(g,'extra-encounter',{routeNumber:1,tokenId:id+'tok'},id,require('../route-action-commands')));
  }
  const chance=require('../class-second-chance');
  const {routeNumber,...row}=chance.views(g,['a']).offers[0];
  return done(send(g,'second-chance',row,'a',trade));
}
module.exports={done,reload,fixture,send,settle,answer,appraisal,dragons,workshop,chanceOffer};

function visit(s,id,locationId='graveyard'){
  const timing=require('../provisional-declaration-runtime');
  const rows=timing.actionGymState(s).playerVisits;
  const v={id:locationId+'-'+id,playerId:id,locationId,locationName:locationId==='graveyard'?'Graveyard':'Battle Frontier'};
  (rows[id]||=[]).push(v);
  timing.recordActionGrant(s,id,v,locationId);
  return v;
}
function save(g,recipientId=''){
  const activityId=g.state.liveTable.currentPendingEventId;
  return done(require('../class-presence-choice').execute(g,'bob',{activityId,playerId:'b',recipientId,
    kind:'save-the-day',expectedVersion:g.version,requestId:'hero-'+g.version},now));
}
function hostile(kind,{quick=false,noVisit=false,paired=false}={}){
  const stick=kind==='stick-up';
  const g=fixture(stick?'Rocket Grunt':'Dragon Tamer',stick?'action':'battle',quick),s=g.state;
  if(paired)require('./double-major-test-fixture')(s,'a','Rival').infamy={current:3,max:5};
  let input;
  if(stick){
    s.players[1].inventory.push({id:'extra',type:'TM',name:'Earthquake'});
    s.players[2].inventory.push({id:'item',type:'ITEM',name:'Leftovers'},{id:'copy',type:'ITEM',name:'Leftovers'},
      {id:'tm',type:'TM',name:'Master Ball'},{id:'excluded',type:'ITEM',name:'Master Ball'});
    visit(s,'c');
    if(!noVisit)visit(s,'b');
    const v=visit(s,'a');
    input={sourceId:'primary',visitId:v.id,ownerId:'c',inventoryId:'item',
      ...(paired?{dirtyTricks:true,secondOwnerId:'b',secondInventoryId:'extra'}:{})};
  }else{
    s.pokemonRecords=['c','b','a'].map(id=>({id:'mon-'+id,trainerId:id,name:'Gible',status:'Active',rosterType:'Active',
      effectBuffs:[{id:'growth-'+id,type:'levelBonus',amount:3,label:'+3 Levels'},
        {id:'skill-'+id,type:'abilityGrant',abilityName:'Levitate'},{id:'badge-'+id,type:'badgeReduction',amount:1}]}));
    input={targetPlayerId:'c',pokemonId:'mon-c',buffId:'growth-c',
      ...(paired?{dirtyTricks:true,secondTarget:{targetPlayerId:'b',pokemonId:'mon-b',buffId:'growth-b'}}:{})};
  }
  const sent=done(send(g,kind,input)),result=settle(sent);
  return quick?result:save(result);
}
Object.assign(module.exports,{hostile,save,visit});

function rosterCopy(kind,{quick=false,tradeFirst=false}={}){
  const vow=kind==='vow-of-silence';
  const g=fixture(vow?'Fairy Tale Girl':'Ranger',vow?'battle':'action',quick),s=g.state;
  s.pokemonRecords=['a','b','c'].map(id=>({id,trainerId:id,name:'Diglett',status:'Active',rosterType:'Active'}));
  for(const p of s.players)require('../team-rule-context').syncOwnershipLists(s,p.id);
  if(vow){
    const staged=settle(done(send(g,kind,{pokemonId:'a'})));
    return quick?staged:save(staged);
  }
  const form={fromSpecies:'Diglett',targetSpecies:'Diglett-Alola'};
  if(tradeFirst)return done(send(g,'offer',{draft:{fromPlayerId:'a',toPlayerId:'c',seasonal:{pokemonId:'c',...form}}},'a',trade));
  return settle(done(send(g,kind,{pokemonId:'a',...form,move:'Memento'})));
}
module.exports.rosterCopy=rosterCopy;

function teamCopy(kind,{quick=false,curse=false}={}){
  const forecast=kind==='forecast-pairing';
  const g=fixture(forecast?'Parasol Lady':'Engineer','battle',quick),s=g.state;
  const base=require('./current-transfer-fixture')().state.pokemonRecords;
  s.pokemonRecords=[...base,...base.map(p=>({...structuredClone(p),id:'my-'+p.id,trainerId:'b'}))];
  s.pokemonRecords[3].effectBuffs[0].id='boost';
  s.teambuilder={buildsByPlayerId:{a:[],b:[]}};
  if(curse){
    s.pokemonRecords[3].effectBuffs=[];
    const status=require('./current-transfer-curse-fixture')().state.lingeringStatuses[0];
    s.lingeringStatuses=[{...status,sourcePlayerId:'c',affectedRosterInstanceIds:['my-donor'],excludedRosterInstanceIds:['donor']}];
  }
  for(const p of s.players)require('../team-rule-context').syncOwnershipLists(s,p.id);
  const input=forecast?{gymId,instanceId:'primary',pokemonId:'donor',kind:'move',name:'Rain Dance'}:
    {pokemonId:'donor',targetPokemonId:'target',buffId:'gain'};
  return done(send(g,kind,input));
}
module.exports.teamCopy=teamCopy;

function lockedTransfer(substep='sabotage'){
  const g=fixture('Engineer'),s=g.state;
  const base=require('./current-transfer-locked-fixture')('curse-flame-orb',substep).state;
  s.phaseState=base.phaseState;
  s.pokemonRecords=base.pokemonRecords.filter(p=>p.trainerId==='a');
  s.pokemonRecords.push(...s.pokemonRecords.map(p=>({...structuredClone(p),id:'my-'+p.id,trainerId:'b'})));
  s.lingeringStatuses=[{...base.lingeringStatuses[0],sourcePlayerId:'c',affectedRosterInstanceIds:['donor','my-donor']}];
  const builds=base.teambuilder.buildsByPlayerId,teams=base.battleTeams[gymId];
  const mine=slot=>({...slot,pokemonRecordId:'my-'+slot.pokemonRecordId});
  builds.b=builds.a.map(b=>({...b,playerId:'b',id:'mine',slots:b.slots.map(mine)}));
  teams.b={...teams.a,sourceBuildId:'mine',selected:teams.a.selected.map(id=>'my-'+id),
    lockedSlots:teams.a.lockedSlots.map(slot=>({...mine(slot),setSnapshot:mine(slot.setSnapshot)}))};
  s.teambuilder=base.teambuilder;
  s.teambuilder.activeBuildByPlayerId.b='mine';
  s.battleTeams=base.battleTeams;
  g.serverLockedTeams={[gymId]:['a','b']};
  return done(send(g,'current-transfer',{pokemonId:'donor',targetPokemonId:'target',buffId:'curse'}));
}
module.exports.lockedTransfer=lockedTransfer;

function morphCopy({quick=false,skip=false}={}){
  const g=fixture('Bug Catcher','battle-results',quick),s=g.state;
  const history=require('./metamorphosis-fixture').fixture();
  s.players.pop();
  Object.assign(s,{battleRecords:history.state.battleRecords,pokemonRecords:history.state.pokemonRecords,
    phaseState:history.state.phaseState});
  g.battlePreparationReceipts=history.battlePreparationReceipts;
  g.latestCompletedBattleTargets=history.latestCompletedBattleTargets;
  s.pokemonRecords.push({id:'unused',name:'Caterpie',trainerId:'b',status:'Active',rosterType:'Active'});
  s.pokemonRecords.find(p=>p.id==='rival').effectBuffs=[{id:'extra',type:'levelBonus',amount:3,permanent:true}];
  return done(send(g,'metamorphosis',skip?{choice:'skip'}:{choice:'transform',pokemonId:'bug',targetSpecies:'Accelgor'}));
}
function paintCopy({quick=false}={}){
  const g=fixture('Painter','action',quick),s=g.state;
  s.players[2].inventory=[{id:'ward',type:'TOKEN',name:'Immunity',tokenDefinitionId:'immunity'}];
  s.pokemonRecords.push({id:'model',name:'Pikachu',trainerId:'c',status:'Active',rosterType:'Active',
    effectBuffs:[{id:'level',type:'levelBonus',amount:3}]});
  return done(send(g,'paint',{targetPlayerId:'c',pokemonId:'model',inventoryId:'ward'},'a',require('../temporary-action-commands')));
}
Object.assign(module.exports,{morphCopy,paintCopy});

function routeCopy(fly,quick=false,pending=false,prepare){
  const g=fixture(fly?'Birdkeeper':'Dragon Tamer','action',quick),s=g.state;
  s.v2=require('./premium-route-fixture')().state.v2;
  const r=s.v2.routeEncounterBySeriesId.Kanto.routes[0];
  r.suppressions=[];
  r.residents=['Pikachu','Abra','Gastly','Eevee','Sandshrew','Oddish'].map(name=>({
    residentId:name,speciesId:name.toLowerCase(),displayName:name,permanent:true,encounterWeight:1,battleTier:{id:'lc'},routeId:r.routeId
  }));
  s.pokemonRecords=['a','b'].flatMap(id=>['Pidgey','Pidgeotto','Fearow'].map((name,i)=>({
    id:id+i,name,trainerId:id,status:'Active',rosterType:'Active'
  })));
  for(const id of ['a','b'])require('../team-rule-context').syncOwnershipLists(s,id);
  const api=require('../route-action-commands');
  if(prepare)return prepare(g);
  const opened=done(send(g,'explore',{routeNumber:1,...(fly?{flyMaterialIds:['a0','a1']}:{dragonType:'Dragon'})},'a',api));
  if(pending)return opened;
  const v=Object.values(fly?opened.flyVisits:opened.dragonCallingVisits)[0];
  return done(send(opened,fly?'fly-claim':'dragon-claim',{opportunityId:v.opportunityId,
    ...(fly?{residentIds:[v.options[0].id]}:{speciesId:v.options[0].id})},'a',api));
}
module.exports.routeCopy=routeCopy;

function encounterCopy(kind,quick=false,preview=false){
  const name={fishing:'Fisherman',collector:'Collector',expert:'Ranger',explorer:'Ranger',harvest:'Bug Catcher',passage:'Sailor'}[kind];
  let g=fixture(name,'action',quick);
  const s=g.state,api=require('../route-action-commands'),roll=require('../route-roll-commands');
  s.v2=require('./premium-route-fixture')().state.v2;
  const r=s.v2.routeEncounterBySeriesId.Kanto.routes[0];
  const bug=kind==='harvest';
  r.suppressions=[];
  r.residents=(bug?['Caterpie','Weedle']:['Squirtle','Poliwag','Seel','Krabby','Horsea','Magikarp']).map(name=>({
    displayName:name,speciesId:name.toLowerCase(),residentId:name,types:[bug?'Bug':'Water'],primaryType:bug?'Bug':'Water',
    permanent:true,encounterWeight:1,battleTier:{id:'lc'},routeId:r.routeId
  }));
  s.pokemonRecords=['a','b'].map(id=>({id:id+'mon',trainerId:id,name:'Psyduck',rosterType:'Active',status:'Active'}));
  if(kind==='passage')require('./double-major-test-fixture')(s,'b','Sailor');
  if(kind==='explorer'){
    s.modifierInstances=[{id:'luck',gymKey:gymId,status:'active',modifierId:'explorers-luck'}];
    require('../provisional-declaration-runtime').actionGymState(s).turnOrderPlayerIds=['b','a','c'];
  }
  for(const id of ['b','a']){
    const owner=g.state.players.find(p=>p.id===id);
    owner.inventory.push({id:id+'token',name:'Extra Encounter Token',canonicalId:'extra-encounter-token'});
    const opened=kind==='explorer'&&id==='b'?send(g,'explore',{routeNumber:1},id,api):
      send(g,'extra-encounter',{routeNumber:1,tokenId:id+'token'},id,api);
    g=done(opened);
    if(kind==='passage')g=done(send(g,'draw',{opportunityId:opened.outcome.opportunityId,heading:'Water'},id,api));
    if(bug)g=done(send(g,'acquire',{actionId:opened.outcome.actionId},id,api));
  }
  const route=g.state.v2.routeEncounterBySeriesId.Kanto.routes[0];

  if(preview)return g;
  const resultId=route.encounterResults.find(r=>r.playerId==='a').resultId;
  if(bug)return done(send(g,'web-harvest',{resultId},'a',require('../bug-route-commands')));
  if(kind==='passage')return done(send(g,'find-passage',{resultId,passageType:'Water'},'a',api));
  const record=g.state.v2.routeEffectOperationsBySeriesId.Kanto.find(op=>op.resultId===resultId);
  if(kind==='fishing')return done(send(g,'fisherman-reroll',{actionId:record.operationId},'a',roll));
  const collector=kind==='collector';
  const [view]=require(collector?'../class-collector':'../class-encounter-expert').offers(g,'a');
  return done(send(g,collector?'type-collector':'encounter-expert',{actionId:view.actionId,expertKey:view.key},'a',roll));
}
module.exports.encounterCopy=encounterCopy;

function dragCopy(quick=false){
  const g=encounterCopy('fishing',quick,true);
  const roll=require('../class-drag-under-command').options(g,'a').rolls[0];
  return settle(done(send(g,'drag-under',{pokemonId:'amon',actionId:roll.actionId,revision:roll.revision})));
}
function shardCopy(quick=false){
  let g=fixture('Ruin Maniac','action',quick);
  const s=g.state,api=require('../route-action-commands');
  s.v2=require('./premium-route-fixture')().state.v2;
  s.v2.routeEncounterBySeriesId.Kanto.routes[0].privateKnowledgeByPlayerId={a:['caterpie'],b:['eevee']};
  for(const id of ['b','a']){
    const p=g.state.players.find(row=>row.id===id);
    p.inventory=['Green','Red','Green','Blue','Red'].map((color,i)=>({id:id+i,type:'SHARD',name:color+' Shard',color}));
    p.inventory.push({id:id+'token',name:'Extra Encounter Token',canonicalId:'extra-encounter-token'});
    if(id==='b')p.inventory.push({id:'ball',name:'Beast Ball',canonicalId:'beast-ball'});
    const opened=send(g,'extra-encounter',{routeNumber:1,tokenId:id+'token'},id,api);
    g=done(opened);
    if(id==='a')g=done(send(g,'fusion-master-ball',{opportunityId:opened.outcome.opportunityId,residentId:'caterpie'},'a',api));
  }
  return g;
}
Object.assign(module.exports,{dragCopy,shardCopy});

function islandCopy(quick=false,pending=false){
  let g=fixture('Sailor','action',quick);
  for(const p of g.state.players.slice(0,2))p.inventory=['Silk Scarf','Splash Plate','Flame Plate','Flame Plate'].map((name,i)=>
    ({name,id:p.id+i,type:'ITEM',quantity:i===0?2:1}));
  g=done(send(g,'island-discover',{instanceId:'primary',gymId,plateIds:['a0','a1','a2']}));
  if(pending)return g;
  const view=require('../class-sailor-island').view(g,'a');
  return done(send(g,'island-claim',{instanceId:'primary',gymId,islandId:view.islandId,speciesId:view.options[0].id}));
}
function rollCopy(kind,quick=false){
  let g=fixture('Fisherman','battle',quick);
  if(kind==='format'){
    const f=require('./format-replacement-test-fixture');
    let base=f.fixture();
    base=done(require('../format-replacement-commands').execute(base,'a',f.command(base),now));
    const replacementId=base.formatReplacementLedger.records[0].id;
    base=done(require('../format-replacement-spin-commands').execute(base,'a',
      {command:'draw-format-spin',requestId:'init',replacementId,expectedVersion:base.version},now));
    Object.assign(g,{...base,members:g.members,undoFoundation:{decisions:[...(g.undoFoundation?.decisions||[]).map(d=>({...d,gym:2})),
      ...(base.undoFoundation?.decisions||[])],requests:[]},state:{...base.state,players:g.state.players,classStateByPlayerId:g.state.classStateByPlayerId}});
  }else if(kind==='rebrand'){
    g.state.players[2].trainerClass='Youngster';
    const event={id:'rebrand',status:'resolved',actorPlayerId:'c',payload:{tokenId:'rebrand',consumptionRecordId:'spent',targetPlayerId:'a'}};
    g.state.interactionEvents=[event];
    g.refereeDeclarationReceipts={rebrand:{identity:JSON.stringify(['rebrand','spent','c'])}};
    const rebrand=require('../rebrand-acquisition'),opened=rebrand.open(g,event);
    g=done(send(opened.game,'roll',{sessionId:opened.session.id},'c',rebrand));
  }else if(['move-draft','ability-draft'].includes(kind)){
    g.state.modifierInstances=[{id:'source',modifierId:kind,gymKey:gymId,status:'active'}];
    g=done(send(g,'draw',{gymKey:gymId,modifierId:kind},'a',require('../modifier-battle-drafts')));
  }else{
    const s=g.state;
    s.currentPhase=s.phase='battle-results';
    s.phaseState[gymId]={currentPhase:'battle-results',flowState:'victoryRoad'};
    const result={id:'result',key:gymId,finalizedAt:now,placements:s.players.map((p,i)=>({playerId:p.id,rank:i+1}))};
    s.gymResults=[result];
    if(kind==='momentum'){
      result.paymentId='payment';
      result.momentumRewards=[{id:'wheel',kind:'momentum-wheel',playerId:'a',sourcePaymentId:'payment',status:'pending'}];
      g.victoryRoad=require('../victory-road-entitlements').prepare(g,now);
      g.victoryRoad.rolls=g.victoryRoad.entitlements.map(row=>({...row,stage:'completed',rewardStatus:'completed'}));
      g=done(send(g,'spin',{entitlementId:'wheel'},'a',require('../momentum-wheel')));
    }else{
      const ledger=require('../victory-road-ledger');
      const draws=[kind==='token-draft'?.45:kind==='pokemon'?.2:0,.99];
      const start=ledger.start(g,{playerId:'a',expectedVersion:g.version,requestId:'start'},{now,random:()=>draws.shift()});
      assert.ok(start.ok,start.reason);
      g.victoryRoad=start.ledger;
      if(kind==='festival'){
        g.victoryRoad.rolls[0].personalGateIds=[start.roll.gateId,'discovery'];
      }else if(kind==='token-draft'){
        const wheel=require('../victory-road-token-wheel'),roll=g.victoryRoad.rolls[0];
        roll.gateAcceptedAt=now;
        roll.tokenWheel=wheel.create(1,()=>.6);
        g.victoryRoad.rolls=[wheel.landing(roll,'slot-6')];
        g.victoryRoad.events.push({type:'victory-road-slice-selected',rollId:roll.id,playerId:'a',sliceId:'token-draft'});
        g=done(send(g,'accept-spin',{rollId:roll.id,spinStage:'slice'},'a',require('../victory-road-roll-commands')));
      }else if(kind!=='gate'){
        const pick=ledger.select(g,{playerId:'a',rollId:start.roll.id,expectedVersion:g.version,requestId:'slice'},
          {now,eligibility:()=>true,random:()=>kind==='pokemon'?.45:kind==='candy'?.7:.2});
        assert.ok(pick.ok,pick.reason);
        g.victoryRoad=pick.ledger;
      }
      const command={pokemon:'draw-pokemon',candy:'draw-candies','token-draft':'draw-token-draft'}[kind];
      if(command)g=done(send(g,command,{rollId:start.roll.id},'a',require('../victory-road-rewards')));
    }
  }
  for(const id of ['a','b'])g.state.pokemonRecords.push({id:id+'mon',trainerId:id,name:'Psyduck',status:'Active',rosterType:'Active'});
  const roll=require('../class-drag-under-command').options(g,'a').rolls[0];
  return settle(done(send(g,'drag-under',{...roll,pokemonId:'amon'})));
}
Object.assign(module.exports,{islandCopy,rollCopy});

function fusionShards(id,first='Green'){
  return [first,'Blue',first,'Blue'].map((color,i)=>({id:id+'-shard-'+i,name:color+' Shard',type:'SHARD',color}));
}
function wickedCopy(quick=false,pending=false){
  const g=fixture('Ruin Maniac','shop',quick),s=g.state;
  for(const p of s.players.slice(0,2))p.inventory=fusionShards(p.id);
  s.pokemonRecords=[['original','c','Charizard'],['target','a','Blastoise'],['redirect','c','Venusaur'],['bench','a','Pikachu']]
    .map(([id,trainerId,name])=>({id,trainerId,name,currentSpecies:name,rosterType:'Active',status:'Active'}));
  for(const p of s.players)require('../team-rule-context').syncOwnershipLists(s,p.id);
  g.latestCompletedBattleTargets={series:'Kanto',gym:3,previewRequestId:'bound-party',pokemonIds:['original','target','redirect']};
  const start=done(send(g,'fusion-wicked',{pokemonId:'original'}));
  return pending?start:wickedSave(settle(start));
}
function wickedSave(g,recipientId=''){
  const activityId=g.state.liveTable.currentPendingEventId;
  if(!activityId)return g;
  return done(require('../class-presence-choice').execute(g,'bob',{kind:'save-the-day',playerId:'b',activityId,
    recipientId,expectedVersion:g.version,requestId:'save-'+g.version},now));
}
Object.assign(module.exports,{wickedCopy,wickedSave,fusionShards});

function confirmSwap(g,command,playerId){
  const request=g.undoFoundation.decisions.findLast(d=>d.playerId===playerId&&!d.confirm&&d.status==='available'&&
    d.type===(command==='volt-switch'?'undoVoltSwitch':'undoLegacySubstitute'));
  return teams.execute(g,'host',{command:'confirm-'+command,playerId,declarationId:request.id,battleId:'match',
    gymId,requestId:'host-'+g.version,expectedVersion:g.version},now);
}
function swapCopy(command,quick=false,pending=false){
  const volt=command==='volt-switch',g=fixture(volt?'Engineer':'Winstrate Family','battle',quick),s=g.state;
  s.phaseState[gymId].battlePhase.substep='rivalBattles';
  s.phaseState[gymId].battlePhase.teamPreviewRevealedAt=now;
  s.scoringResetVersion=1;
  s.battleSchedules={[gymId]:{scheduleVersion:2,series:'Kanto',gym:3,seedOrder:['a','b','c'],
    generatedBattles:[['match','a','b'],['second','a','c'],['third','b','c']].map(([id,player1Id,player2Id])=>
      ({id,player1Id,player2Id,status:'Not Started'}))}};
  g.serverLockedTeams={[gymId]:['a','b']};
  s.battleTeams={[gymId]:{}};
  s.pokemonRecords=[];
  for(const id of ['a','b']){
    const mon=(key,name)=>({id:id+key,name,trainerId:id,status:'Active',rosterType:'Active'});
    const incoming=mon('in','Magnemite');
    if(!volt)Object.assign(incoming,{rosterType:'Legacy',legacyPool:'inactive'});
    s.pokemonRecords.push(mon('out','Gible'),incoming,mon('other','Pidgey'));
    s.battleTeams[gymId][id]={locked:true,lockedSlots:[{pokemonRecordId:id+'out',selectedBattleSpecies:'Gible',
      assignedBadgePoints:1,setSnapshot:{ability:'Sand Veil',moves:['Tackle']}}]};
  }
  const declared=done(send(g,command,{battleId:'match',gymId,incomingPokemonId:'ain',outgoingPokemonId:'aout',
    incomingSet:{selectedBattleSpecies:'Magnemite',ability:'Magnet Pull',moves:['Tackle']}}));
  return pending?declared:done(confirmSwap(declared,command,'a'));
}
Object.assign(module.exports,{swapCopy,confirmSwap});

function releaseCopy(command,quick=false,shelter=false){
  const family=command==='family-memory';
  let game;
  if(family){
    game=swapCopy('legacy-substitute',quick);
    // A genuine earlier substitution, independent of this Gym's instant copy.
    require('./double-major-test-fixture')(game.state,'b','Winstrate Family');
    game=done(send(game,'legacy-substitute',{gymId,battleId:'match',outgoingPokemonId:'bout',incomingPokemonId:'bin',
      incomingSet:{selectedBattleSpecies:'Magnemite',ability:'Magnet Pull',moves:['Tackle']}},'b'));
    game=done(confirmSwap(game,'legacy-substitute','b'));
    const s=game.state;
    delete s.doubleMajor;
    s.modifierInstances=[];
    s.currentPhase=s.phase='battle-results';
    s.phaseState[gymId]={currentPhase:'battle-results'};
    game.battlePreparationReceipts=[{gymId,requestId:'preview',broughtPokemonByPlayer:['a','b'].map(playerId=>({playerId,pokemonIds:[playerId+'out']}))}];
    s.battleRecords=[{id:'record',series:s.series,gym:s.gym,scheduledBattleId:'match',player1Id:'a',player2Id:'b',winnerId:'a',
      player1Pokemon:[{pokemonId:'ain'}],player2Pokemon:[{pokemonId:'bin'}]}];
    const check=require('../completed-battle-targets').recordCompletion(game,s.series,s.gym);
    assert.ok(check.ok,check.reason);
  }else{
    game=fixture('Professor','action',quick);
    game.state.pokemonRecords=['a','b'].flatMap(trainerId=>[
      {id:trainerId+'in',name:'Bulbasaur',trainerId,status:'Active',rosterType:'Active',
        starterTrials:[{sourceId:'trial-'+trainerId,rewardStatus:'received'}]},
      {id:trainerId+'out',name:'Charmander',trainerId,status:'Active',rosterType:'Active'}]);
  }
  if(shelter){
    Object.assign(game.state.players[2],{trainerClass:'Breeder',trainerClassInstanceId:'breeder'});
    game.state.classStateByPlayerId.c={className:'Breeder',instanceId:'breeder'};
  }
  require('../team-rule-context').syncOwnershipLists(game.state);
  return done(send(game,command,{pokemonId:'ain',...(family?{recipientId:'aout'}:{})},'a',require('../roster-commands')));
}
function shelterReply(game,choice,playerId='c'){
  return send(game,'shelter-response',{activityId:game.state.liveTable.currentPendingEventId,choice},playerId,require('../roster-commands'));
}
Object.assign(module.exports,{releaseCopy,shelterReply});

function recoveryTrigger(shelter,quick=false){
  const g=fixture(shelter?'Breeder':'Professor','action',quick),s=g.state;
  Object.assign(s.players[2],{trainerClass:'Professor',trainerClassInstanceId:'releaser'});
  s.classStateByPlayerId.c={className:'Professor',instanceId:'releaser'};
  s.pokemonRecords.push({id:'released',name:'Bulbasaur',trainerId:'c',status:'Active',rosterType:'Active',
    starterTrials:[{sourceId:'trial',rewardStatus:'received'}]});
  return done(send(g,'graduate-research',{pokemonId:'released'},'c',require('../roster-commands')));
}
function privateTeams(name,quick){
  const g=fixture(name,'battle',quick);
  const s=g.state;
  s.players.pop();
  s.scoringResetVersion=1;
  s.pokemonRecords=[];
  for(const id of ['a','b']){
    s.pokemonRecords.push({id:id+'mon',name:'Charmander',trainerId:id,status:'Active',rosterType:'Active'});
    s.players.find(p=>p.id===id).inventory.push({id:id+'item',type:'ITEM',name:'Leftovers'});
    s.teambuilder.activeBuildByPlayerId[id]=id;
    s.teambuilder.buildsByPlayerId[id]=[{id,playerId:id,series:'Kanto',gym:3,
      slots:[{pokemonRecordId:id+'mon',moves:['Scratch'],assignedBadgePoints:0}]}];
  }
  return g;
}
function lockTeams(g){
  for(const id of ['a','b'])g=done(send(g,'submit-team',{gymId,buildId:id},id));
  return g;
}
function previewCopy(quick=false,costume=false){
  let g=lockTeams(privateTeams(costume?'Actor':'Protagonist',quick));
  g=done(require('../battle-preparation-commands').reveal(g,{userId:'host'},{command:'reveal-preview',
    gymId,requestId:'preview',expectedVersion:g.version},now));
  if(costume){
    g.state.battleSchedules={[gymId]:{scheduleVersion:2,series:'Kanto',gym:3,seedOrder:['a','b'],
      generatedBattles:[{id:'match',label:'Opening match',player1Id:'a',player2Id:'b',status:'Not Started'}]}};
    return done(send(g,'costume-change',{gymId,battleId:'match',pokemonId:'amon'}));
  }
  return done(send(g,'plot-twist',{gymId,pokemonId:'amon',revisionNumber:g.state.battleTeams[gymId].a.revisionNumber,changes:{moves:['Growl']}}));
}
Object.assign(module.exports,{recoveryTrigger,previewCopy});

function maroonCopy(quick=false,pending=false,prepare){
  let g=privateTeams('Sailor',quick);
  for(const id of ['a','b']){
    const names=id==='a'?['Shedinja','Gastly','Weedle','Onix','Pikachu']:['Vulpix','Squirtle','Machop','Clefairy','Abra'];
    for(const [i,name] of names.entries())require('./ability-hex-fixture').add(g.state,id+i,id,name);
  }
  g=lockTeams(g);
  if(prepare)return prepare(g);
  const declared=done(send(g,'maroon',{gymId,instanceId:'primary',materialIds:['a0','a1','a2','a3','a4'],
    chosenTypes:['Ghost','Poison','Bug','Ground','Electric']}));
  return pending?declared:settle(declared);
}
function actorReleaseRoom(fly,shield=false){
  const {cast}=require('./actor-weather-fixture');
  if(fly)return routeCopy(true,true,false,g=>{
    g.state.players[0].trainerClass=g.state.classStateByPlayerId.a.className='Actor';
    return cast(g,'birdkeeper.fly');
  });
  return maroonCopy(true,false,g=>{
    if(shield)require('../token-control-effects').resolveSubstitutePlacement(g.state,{targetPokemonId:'amon'},
      {series:'Kanto',gym:3,makeId:()=>'shield'});
    return cast(g,'sailor.maroon','b');
  });
}
Object.assign(module.exports,{maroonCopy,privateTeams,actorReleaseRoom});

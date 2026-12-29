'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),F=require('./referee-response-fixture'),root=require('../referee-resolution-command'),choice=require('../class-presence-choice');
function fixture(token='common-candy'){
 const g=F.undeclaredFixture(),e=g.state.interactionEvents[0];g.members=[{userId:'host',role:'owner'},{userId:'bob',role:'player'}];
 Object.assign(g.state.players.find(p=>p.id==='b'),{siteUserId:'bob',trainerClass:'Ace Trainer',trainerClassInstanceId:'ace'});g.state.classStateByPlayerId={b:{className:'Ace Trainer',instanceId:'ace',presence:2,presenceGymKey:'Kanto:G1'}};
 e.targetPlayerId='b';Object.assign(e.payload,{tokenId:token,tokenName:token,targetPokemonId:'abra',targetPlayerId:'b',speciesName:'Abra'});
 if(token==='cold-wave')e.payload.choiceKind='class';
 if(token==='arena-trap')g.state.players.find(p=>p.id==='b').badgePoints=10;
 if(token==='taunt'){e.payload.inventoryRecordId='forced';g.state.players.find(p=>p.id==='b').inventory.push({id:'forced',name:'Restrict',type:'TOKEN',tokenDefinitionId:'restrict-token'});}
 g.state.tokenConsumptions[0].tokenDefinitionId=token;g.state.tokenConsumptions[0].inventoryItem.tokenDefinitionId=token;return g;
}
function pending(g){g=F.passAll(g);return root.apply(g,{requestId:'resolve',activityId:'root',promptId:'event:root',playerId:'a',expectedVersion:g.version},'2026-12-04T12:00:00Z');}
function input(g,protect=true){return {activityId:'root',playerId:'b',protect,requestId:'pick',expectedVersion:g.version};}
for(const [reward,token] of [['devil-s-contract','common-candy'],['devil-s-contract','flame-curse'],['all-in','common-candy']])test(reward+' retains Presence against separate harm ('+token+') without removing its built-in restriction',()=>{
 const g=fixture(token),now='2026-12-10T12:00:00Z';
 g.state.players.forEach(p=>p.badgePoints=20);
 const adapter=require(reward==='all-in'?'../victory-road-all-in':'../victory-road-risk-contracts');
 const row=adapter.candidates(g.state,reward==='all-in'?'b':reward).find(p=>p.pokemonId==='abra');assert.ok(row);
 const roll={id:'prior-risk-award',gateId:'risk',sliceId:reward,playerId:reward==='all-in'?'b':'a',sliceAcceptedAt:now,riskMode:'reward'};
 const selections=[{pokemonId:row.pokemonId,move:row.moves[0],ability:row.abilities[0]}];
 // Award in the previous Series so the next-Gym restriction is active during the attack.
 const awardGame={...g,state:{...g.state,series:'Johto',gym:9,seriesOrder:['Johto','Kanto']}};
 const awarded=reward==='all-in'?adapter.prepare(awardGame,roll,selections,now,{random:()=>0}).state:adapter.apply(awardGame,roll,selections,now).state;
 g.state={...awarded,series:'Kanto',gym:1};
 if(reward==='devil-s-contract')assert.equal(require('../token-control-effects').riskContractActive(g.state,reward,'abra'),true);
 const statuses=structuredClone(g.state.lingeringStatuses),pokemon=structuredClone(g.state.pokemonRecords);
 const staged=pending(g);assert.equal(staged.ok,true,staged.error);assert.equal(staged.resolution.result,'presenceChoice');
 const saved=JSON.parse(JSON.stringify(staged.game)),body={...input(saved),...(token==='flame-curse'?{pokemonIds:['abra']}:{})};assert.equal(choice.execute(saved,'host',body).status,403);
 const r=choice.execute(saved,'bob',body,now);assert.equal(r.ok,true,r.error);assert.equal(r.resolution.result,token==='flame-curse'?'noEffect':'negated');assert.equal(r.game.state.classStateByPlayerId.b.presence,1);
 assert.deepEqual(r.game.state.lingeringStatuses,statuses);assert.deepEqual(r.game.state.pokemonRecords,pokemon);assert.equal(r.game.state.tokenConsumptions[0].status,'consumed');assert.equal(choice.execute(r.game,'bob',body).duplicate,true);
 const undo=require('../referee-resolution-undo'),d=r.game.undoFoundation.decisions.at(-1);assert.equal(undo.reason(r.game,d),'');undo.reverse(r.game,d,{wholeUse:true});
 assert.equal(r.game.state.classStateByPlayerId.b.presence,2);assert.deepEqual(r.game.state.lingeringStatuses,statuses);assert.deepEqual(r.game.state.pokemonRecords,pokemon);
});
for(const token of ['common-candy','clear-smog','steal-token','arena-trap','embargo','cold-wave','taunt','rebrand','infestation'])test('Presence owner choice, retained cost, reload and source undo: '+token,()=>{
 const g=fixture(token);if(token==='clear-smog')g.state.pokemonRecords[0].effectBuffs=[{id:'boost',type:'levelDelta',amount:1}];
 const staged=pending(g);assert.equal(staged.ok,true,staged.error);assert.equal(staged.resolution.result,'presenceChoice');assert.equal(staged.game.state.classStateByPlayerId.b.presence,2);
 const saved=JSON.parse(JSON.stringify(staged.game)),body=input(saved);assert.equal(choice.execute(saved,'host',body).status,403);
 const r=choice.execute(saved,'bob',body,'2026-12-04T12:00:01Z');assert.equal(r.ok,true,r.error);assert.equal(r.resolution.result,'negated');assert.match(r.resolution.reason,/Presence/);assert.equal(r.game.state.classStateByPlayerId.b.presence,1);assert.equal(r.game.state.tokenConsumptions[0].status,'consumed');assert.equal(choice.execute(r.game,'bob',body).duplicate,true);assert.equal(choice.execute(r.game,'bob',{...body,protect:false}).status,409);
 const undo=require('../referee-resolution-undo'),d=r.game.undoFoundation.decisions.at(-1);assert.equal(undo.reason(r.game,d),'');undo.reverse(r.game,d,{wholeUse:true});assert.equal(r.game.state.classStateByPlayerId.b.presence,2);
});
for(const token of ['knock-off-curse','steal-token','wicked-blow','common-candy','clear-smog'])for(const protect of [true,false]){
 test('Dirty Tricks '+token+' respects '+(protect?'Presence':'Substitute')+' on only one target',()=>{
  const game=fixture(token),s=game.state,event=s.interactionEvents[0];
  s.pokemonRecords.push({id:'second',name:'Abra',trainerId:'c',status:'Active',rosterType:'Active'});
  Object.assign(event.payload,{dirtyTricks:true,targetPokemonIds:['abra','second'],targetPlayerIds:['b','c']});
  if(token==='knock-off-curse'){
    Object.assign(event.payload,{choiceKind:'item',moveName:'Leftovers',secondGuess:{choiceKind:'item',moveName:'Choice Scarf'}});
    const builds=s.teambuilder={activeBuildByPlayerId:{},buildsByPlayerId:{}};
    for(const p of s.players){
      const slots=s.pokemonRecords.filter(m=>m.trainerId===p.id).map(m=>{
        const id='held-'+m.id;
        const item=m.id==='second'?'Choice Scarf':'Leftovers';
        (p.inventory||=[]).push({id,type:'ITEM',name:item});
        return {pokemonRecordId:m.id,item,itemInventoryItemId:id};
      });
      builds.activeBuildByPlayerId[p.id]='draft';
      builds.buildsByPlayerId[p.id]=[{id:'draft',slots}];
    }
  }
  if(token==='wicked-blow'){
    for(const p of s.pokemonRecords)p.name=p.id==='abra'?'Charizard':'Blastoise';
    game.latestCompletedBattleTargets={series:'Kanto',gym:1,previewRequestId:'prior',pokemonIds:s.pokemonRecords.map(p=>p.id)};
    require('../wicked-blow-runtime').bind(game,event);
  }
  if(token==='clear-smog')for(const p of s.pokemonRecords)p.effectBuffs=[{id:'buff-'+p.id,type:'levelBonus',amount:2,clearable:true,status:'active'}];
  if(!protect)require('../token-control-effects').resolveSubstitutePlacement(s,{targetPokemonId:'abra'},{series:'Kanto',gym:1,makeId:()=>'shield'});
  const staged=pending(game);assert.equal(staged.resolution.result,'presenceChoice');
  const saved=JSON.parse(JSON.stringify(staged.game));
  const result=choice.execute(saved,'bob',{...input(saved,protect),pokemonIds:protect?['abra']:[]},'2026-12-04T12:00:01Z');
  assert.ok(result.ok,result.error);
  assert.deepEqual(result.resolution.appliedPokemonIds,['second']);
  assert.equal(result.game.state.classStateByPlayerId.b.presence,protect?1:2);
  const undo=require('../referee-resolution-undo'),decision=result.game.undoFoundation.decisions.at(-1);
  assert.equal(undo.reason(result.game,decision),'');undo.reverse(result.game,decision);
  assert.deepEqual(result.game.state.pokemonRecords,s.pokemonRecords);
  assert.deepEqual(result.game.state.lingeringStatuses,s.lingeringStatuses);
 });
}
test('Keeping Presence allows the effect, stale choices fail, and automatic Substitute follows an owner pass',()=>{
 const p=pending(fixture());assert.equal(p.ok,true,p.error);const body=input(p.game,false);assert.equal(choice.execute(p.game,'bob',{...body,expectedVersion:0}).status,409);
 const r=choice.execute(p.game,'bob',body,'now');assert.equal(r.ok,true,r.error);assert.equal(r.resolution.result,'resolved');assert.equal(r.game.state.classStateByPlayerId.b.presence,2);
 const g=fixture();require('../token-control-effects').resolveSubstitutePlacement(g.state,{targetPokemonId:'abra',targetPokemonIds:['abra']},{series:'Kanto',gym:1,makeId:()=> 'sub'});const protectedResult=pending(g);assert.equal(protectedResult.resolution.result,'presenceChoice');const pass=choice.execute(protectedResult.game,'bob',input(protectedResult.game,false),'now');assert.ok(pass.ok,pass.error);assert.equal(pass.game.state.classStateByPlayerId.b.presence,2);assert.equal(pass.game.state.lingeringStatuses.find(r=>r.id==='sub').status,'consumed');
});
test('Suppression, wrong Class instance and expired counters cannot offer Presence',()=>{
 for(const mutate of [g=>g.state.players[1].trainerClassInstanceId='wrong',g=>g.state.classStateByPlayerId.b.presenceExpiredGymKey='Kanto:G1',g=>g.state.lingeringStatuses.push({id:'cold',type:'cold-wave-suppression',status:'active',series:'Kanto',gym:1,targetPlayerId:'b',payload:{suppressedSystem:'class'}})]){const g=fixture();mutate(g);const r=pending(g);assert.equal(r.ok,true,r.error);assert.notEqual(r.resolution.result,'presenceChoice');}
});
test('A saved Presence prompt cannot spend from a changed or suppressed secondary source',()=>{
 const g=fixture();Object.assign(g.state.players[1],{trainerClass:'Sage',trainerClassInstanceId:'sage'});
 g.state.classStateByPlayerId.b={className:'Sage',instanceId:'sage'};
 const source=require('./double-major-test-fixture')(g.state,'b','Ace Trainer');Object.assign(source,{presence:2,presenceGymKey:'Kanto:G1'});
 const staged=pending(g);assert.equal(staged.ok,true,staged.error);assert.equal(staged.resolution.result,'presenceChoice');
 for(const change of [
  state=>state.doubleMajor.byPlayerId.b.instanceId='different-instance',
  state=>state.doubleMajor.byPlayerId.b.presence=1,
  state=>state.modifierInstances.push({id:'classless',modifierId:'classless-gym',gymKey:'Kanto:G1',status:'active'})
 ]){
  const copy=structuredClone(staged.game);change(copy.state);const before=structuredClone(copy);
  assert.equal(choice.execute(copy,'bob',input(copy)).status,409);assert.deepEqual(copy,before);
 }
});
module.exports={fixture,pending,input};
function multiFixture(token){const g=fixture(token);g.state.pokemonRecords.push({...g.state.pokemonRecords[0],id:'copy'},{...g.state.pokemonRecords[0],id:'third'},{...g.state.pokemonRecords[0],id:'rival',trainerId:'c'});return g;}
for(const token of ['inverse-candy','silencing-curse','imprison-curse','toxic-curse','iron-ball-curse','flame-curse'])test('Presence protects chosen exact copies from '+token+' and source undo restores counters',()=>{
 const g=multiFixture(token),staged=pending(g);assert.equal(staged.ok,true,staged.error);assert.equal(staged.resolution.result,'presenceChoice');assert.deepEqual(staged.game.state.interactionEvents[0].payload.presencePending.pokemonIds,['abra','copy','third']);
 const body={...input(staged.game),pokemonIds:['copy','third']};for(const ids of [['copy','copy'],['rival'],['abra','copy','third'],[]])assert.equal(choice.execute(staged.game,'bob',{...body,pokemonIds:ids}).status,409);
 const r=choice.execute(JSON.parse(JSON.stringify(staged.game)),'bob',body);assert.equal(r.ok,true,r.error);assert.equal(r.game.state.classStateByPlayerId.b.presence,0);assert.equal(r.resolution.result,'resolved');const status=r.game.state.lingeringStatuses.find(s=>s.sourceEffectId==='root');assert.ok(status);assert.ok(status.excludedRosterInstanceIds.includes('copy'));assert.ok(status.excludedRosterInstanceIds.includes('third'));assert.ok(!status.excludedRosterInstanceIds.includes('abra'));assert.ok(!status.excludedRosterInstanceIds.includes('rival'));assert.equal(choice.execute(r.game,'bob',body).duplicate,true);
 const undo=require('../referee-resolution-undo'),d=r.game.undoFoundation.decisions.at(-1);assert.equal(undo.reason(r.game,d),'');undo.reverse(r.game,d,{wholeUse:true});assert.equal(r.game.state.classStateByPlayerId.b.presence,2);assert.equal(r.game.state.lingeringStatuses.length,0);
});
test('Multiple owners choose before atomic spending; decline preserves Presence and protects only chosen copies',()=>{
 const g=multiFixture('toxic-curse');Object.assign(g.state.players.find(p=>p.id==='c'),{siteUserId:'carol',trainerClass:'Ace Trainer',trainerClassInstanceId:'ace-c'});g.members.push({userId:'carol',role:'player'});g.state.classStateByPlayerId.c={...g.state.classStateByPlayerId.b,instanceId:'ace-c'};
 let r=pending(g);const first={...input(r.game),pokemonIds:['copy']};r=choice.execute(r.game,'bob',first);assert.equal(r.ok,true,r.error);assert.equal(r.resolution.result,'presenceChoice');assert.equal(r.game.state.interactionEvents[0].payload.presencePending.playerId,'c');assert.equal(r.game.state.classStateByPlayerId.b.presence,2);assert.equal(r.game.state.lingeringStatuses.length,0);
 assert.equal(choice.execute(r.game,'bob',first).duplicate,true);r=choice.execute(JSON.parse(JSON.stringify(r.game)),'carol',{...input(r.game,false),playerId:'c',pokemonIds:[],requestId:'carol'});assert.equal(r.ok,true,r.error);assert.equal(r.game.state.classStateByPlayerId.b.presence,1);assert.equal(r.game.state.classStateByPlayerId.c.presence,2);assert.deepEqual(r.game.state.lingeringStatuses[0].excludedRosterInstanceIds,['copy']);
 const undo=require('../referee-resolution-undo'),d=r.game.undoFoundation.decisions.at(-1);assert.equal(undo.reason(r.game,d),'');undo.reverse(r.game,d,{wholeUse:true});assert.equal(r.game.state.classStateByPlayerId.b.presence,2);
});
test('Protecting every current copy uses the existing Curse no-effect outcome without refunding its source',()=>{
 const staged=pending(fixture('toxic-curse'));const r=choice.execute(staged.game,'bob',{...input(staged.game),pokemonIds:['abra']});assert.equal(r.ok,true,r.error);assert.equal(r.resolution.result,'noEffect');assert.equal(r.game.state.lingeringStatuses.length,0);assert.equal(r.game.state.classStateByPlayerId.b.presence,1);assert.equal(r.game.state.tokenConsumptions[0].status,'consumed');
});
test('Spider Web Presence protects one recipient without canceling its other Trainer target',()=>{
 const g=fixture('arena-trap'),e=g.state.interactionEvents[0];g.state.players[0].trainerClass='Bug Catcher';g.state.players.forEach(p=>p.badgePoints=20);g.state.pokemonRecords[0].name='Gible';g.state.pokemonRecords.push({id:'self',name:'Gible',trainerId:'a',status:'Active',rosterType:'Active'});Object.assign(e.payload,{speciesName:'Gible',choiceKind:'spider-web',targetPokemonIds:['abra','self'],selectedRosterInstanceIds:['abra','self']});
 const staged=pending(g);assert.equal(staged.ok,true,staged.error);assert.equal(staged.resolution.result,'presenceChoice');const r=choice.execute(staged.game,'bob',{...input(staged.game),pokemonIds:['abra']});assert.equal(r.ok,true,r.error);assert.equal(r.resolution.result,'resolved');assert.equal(r.game.state.battleTeams['Kanto:G1'].b,undefined);assert.deepEqual(r.game.state.battleTeams['Kanto:G1'].a.selected,['self']);assert.equal(r.game.state.classStateByPlayerId.b.presence,1);
 const undo=require('../referee-resolution-undo'),d=r.game.undoFoundation.decisions.at(-1);assert.equal(undo.reason(r.game,d),'');undo.reverse(r.game,d,{wholeUse:true});assert.equal(r.game.state.classStateByPlayerId.b.presence,2);assert.equal(r.game.state.battleTeams,undefined);
});
test('Repeated pending resolution is stable, forged decisions are guarded, and later Class changes block undo',()=>{
 const p=pending(fixture()),g=p.game;assert.equal(pending(g).duplicate,true);
 const forged=structuredClone(g.state);forged.interactionEvents[0].payload.presenceChoice={target:g.state.interactionEvents[0].payload.presencePending,protect:true};assert.ok(require('../referee-save-guard').snapshotConflict(g,forged));
 const r=choice.execute(g,'bob',input(g));assert.equal(r.ok,true,r.error);const d=r.game.undoFoundation.decisions.at(-1);r.game.state.classStateByPlayerId.b.presence=0;assert.ok(require('../referee-resolution-undo').reason(r.game,d));
});

for(const secondary of [false,true])test('Extra Ban changes legality without spending Presence '+secondary,()=>{
 const g=multiFixture('extra-ban-token');
 if(secondary){Object.assign(g.state.players.find(p=>p.id==='b'),{trainerClass:'Sage',trainerClassInstanceId:'sage'});g.state.classStateByPlayerId.b={className:'Sage',instanceId:'sage'};Object.assign(require('./double-major-test-fixture')(g.state,'b','Ace Trainer'),{presence:2,presenceGymKey:'Kanto:G1'});}
 const r=pending(g);assert.equal(r.ok,true,r.error);assert.equal(r.resolution.result,'resolved');
 assert.equal((secondary?r.game.state.doubleMajor.byPlayerId.b:r.game.state.classStateByPlayerId.b).presence,2);
 const ban=r.game.state.lingeringStatuses.find(s=>s.type==='ban');assert.ok(ban);assert.deepEqual(ban.excludedRosterInstanceIds,[]);
 for(const mon of r.game.state.pokemonRecords)assert.equal(require('../token-control-effects').battleLegality(r.game.state,mon,'Abra',{series:'Kanto',gym:1}).banned,true);
 const u=require('../referee-resolution-undo'),d=r.game.undoFoundation.decisions.at(-1);assert.equal(u.reason(r.game,d),'');u.reverse(r.game,d,{wholeUse:true});assert.equal(r.game.state.lingeringStatuses.some(s=>s.type==='ban'),false);
});

for(const token of ['restrict-token','extra-ban-token'])test('Dirty Tricks preserves species protections and undo for '+token,()=>{
  const game=multiFixture(token),effects=require('../token-control-effects');
  const ban=token==='extra-ban-token';
  const event=game.state.interactionEvents[0];
  Object.assign(event.payload,{dirtyTricks:true,selectedSpeciesNames:['Abra','Eevee']});
  game.state.pokemonRecords.push(...['second','second-copy'].map(id=>({...game.state.pokemonRecords[0],id,name:'Eevee'})));
  effects.resolveSubstitutePlacement(game.state,{targetPokemonId:ban?'abra':'second'},{series:'Kanto',gym:1,makeId:()=>'shield'});
  const r=pending(game);
  assert.equal(r.ok,true,r.error);
  assert.equal(r.resolution.result,ban?'negated':'resolved');
  const saved=JSON.parse(JSON.stringify(r.game));
  assert.equal(saved.state.classStateByPlayerId.b.presence,2);
  const shield=()=>saved.state.lingeringStatuses.find(s=>s.id==='shield');
  assert.equal(shield().status,'consumed');
  const statuses=saved.state.lingeringStatuses.filter(s=>s.type===(ban?'ban':'restrict'));
  assert.equal(statuses.length,ban?0:2);
  if(!ban){
    assert.deepEqual(statuses.find(s=>s.targetPokemonName==='Eevee').excludedRosterInstanceIds,['second']);
    assert.deepEqual(statuses.find(s=>s.targetPokemonName==='Abra').excludedRosterInstanceIds,[]);
  }
  const u=require('../referee-resolution-undo'),d=saved.undoFoundation.decisions.at(-1);
  assert.equal(u.reason(saved,d),'');
  u.reverse(saved,d);
  assert.equal(shield().status,'active');
  assert.equal(saved.state.lingeringStatuses.length,1);
});
for(const token of ['embargo','cold-wave','infestation','rebrand','taunt'])test('Dirty Tricks allows one Trainer to spend Presence while the other is affected by '+token,()=>{
  const g=fixture(token),event=g.state.interactionEvents[0];
  Object.assign(event.payload,{dirtyTricks:true,targetPlayerIds:['c','b'],targetPlayerId:'c'});
  event.targetPlayerId='c';
  if(token==='taunt'){
    g.state.players.find(p=>p.id==='c').inventory.push({id:'second',name:'Restrict',type:'TOKEN',tokenDefinitionId:'restrict-token'});
    Object.assign(event.payload,{inventoryRecordId:'second',resourceSelections:[{playerId:'c',resourceId:'second'},{playerId:'b',resourceId:'forced'}]});
  }
  if(token==='rebrand'||token==='taunt')g.refereeDeclarationReceipts={[event.id]:{identity:JSON.stringify([event.id,event.payload.consumptionRecordId,event.actorPlayerId])}};
  const staged=pending(g);
  assert.equal(staged.ok,true,staged.error);
  assert.equal(staged.resolution.result,'presenceChoice');
  const saved=JSON.parse(JSON.stringify(staged.game));
  const r=choice.execute(saved,'bob',input(saved),'2026-12-04T12:00:01Z');
  assert.equal(r.ok,true,r.error);
  assert.equal(r.resolution.result,'resolved');
  const affected=token==='taunt'?r.game.state.interactionEvents.filter(e=>e.payload.tauntParentId).map(e=>({targetPlayerId:e.actorPlayerId})):
    token==='rebrand'?r.game.state.classAcquisitions:r.game.state.lingeringStatuses;
  assert.deepEqual(affected.map(row=>row.targetPlayerId),['c']);
  assert.equal(r.game.state.classStateByPlayerId.b.presence,1);
  const u=require('../referee-resolution-undo'),d=r.game.undoFoundation.decisions.at(-1);
  assert.equal(u.reason(r.game,d),'');
  u.reverse(r.game,d);
  assert.equal(r.game.state.classStateByPlayerId.b.presence,2);
  assert.equal(r.game.state.lingeringStatuses.length,0);
});
test('Standard Restrict changes species legality without offering or spending Presence',()=>{
 const r=pending(multiFixture('restrict-token'));assert.equal(r.ok,true,r.error);assert.equal(r.resolution.result,'resolved');
 const state=JSON.parse(JSON.stringify(r.game.state)),effects=require('../token-control-effects');state.pokemonRecords.push({...state.pokemonRecords[0],id:'future'});
 for(const mon of state.pokemonRecords)assert.equal(effects.battleLegality(state,mon,'Abra',{series:'Kanto',gym:1}).restricted,true);
 assert.equal(state.classStateByPlayerId.b.presence,2);
 const u=require('../referee-resolution-undo'),d=r.game.undoFoundation.decisions.at(-1);assert.equal(u.reason(r.game,d),'');u.reverse(r.game,d);assert.equal(r.game.state.classStateByPlayerId.b.presence,2);assert.equal(r.game.state.lingeringStatuses.length,0);
});

for(const token of ['extra-ban-token','restrict-token'])test('Historical Presence eligibility exclusions no longer bypass legality; unrelated exclusions remain '+token,()=>{
 const r=pending(multiFixture(token));assert.equal(r.ok,true,r.error);const state=r.game.state,ban=state.lingeringStatuses.find(s=>s.type===(token==='restrict-token'?'restrict':'ban'));
 ban.excludedRosterInstanceIds=['copy','third'];const event=state.interactionEvents.find(e=>e.id===ban.sourceEffectId);assert.ok(event);
 event.payload.presenceChoices={b:{protect:true,pokemonIds:['copy']}};
 const effects=require('../token-control-effects');
 assert.equal(effects.battleLegality(state,state.pokemonRecords.find(p=>p.id==='copy'),'Abra')[token==='restrict-token'?'restricted':'banned'],true);
 assert.equal(effects.battleLegality(state,state.pokemonRecords.find(p=>p.id==='third'),'Abra')[token==='restrict-token'?'restricted':'banned'],false);
 assert.deepEqual(ban.excludedRosterInstanceIds,['copy','third']);
});

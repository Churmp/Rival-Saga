'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {fixture}=require('./blackbelt-training-fixture'),api=require('../player-team-commands'),training=require('../class-blackbelt-training');
const now='2026-12-10T20:00:00Z';
const command=(g,kind='priority-training',extra={})=>({command:'blackbelt-training',kind,choice:'train',playerId:'a',pokemonId:'bug',move:'Aqua Jet',requestId:kind,expectedVersion:g.version,...extra});
const run=(g,kind,extra={})=>{const r=api.execute(g,'owner',command(g,kind,extra),now);assert.equal(r.ok,true,r.error);return r.game;};
const rules=g=>require('../server-team-rules').createValidationContext(g.state);
const hasMove=g=>rules(g).legalMoveOptionsForPokemon(g.state.pokemonRecords[0],g.state.players[0],{pokemonRecord:g.state.pokemonRecords[0]}).some(m=>m.name==='Aqua Jet');
const undo=g=>{const d=g.undoFoundation.decisions.filter(d=>d.status==='available').at(-1),r=require('../undo-commands').execute(g,'host',{command:'undo',decisionId:d.id,requestId:'undo:'+d.id,expectedVersion:g.version},now);assert.equal(r.ok,true,r.error);return r.game;};

test('Blackbelt can train a finalized Party member left out of Short Match, but not an unregistered bench copy',()=>{
  const g=fixture(),gymId='Kanto:G3',r=g.state.battleRecords[0];
  delete g.latestCompletedBattleTargets;
  g.state.modifierInstances=[{modifierId:'short-match',gymKey:gymId,status:'active',id:'four'}];
  r.scheduledBattleId='match';
  const lineups={a:['ground','a2','a3','a4'],b:['rival','b2','b3','b4']};
  for(const [index,p] of g.battlePreparationReceipts[0].broughtPokemonByPlayer.entries()){
    p.pokemonIds=[...lineups[p.playerId],index?'b5':'bug',p.playerId+'6'];
    r['player'+(index+1)+'Pokemon']=lineups[p.playerId].map(pokemonId=>({pokemonId}));
  }
  g.battlePreparationReceipts.push({gymId,battleId:'match',lineups});
  assert.ok(require('../completed-battle-targets').recordCompletion(g,'Kanto',3).ok);
  for(const ability of training.view(g,'a').abilities){
    assert.deepEqual(ability.pokemon.map(p=>p.pokemonId).sort(),['bug','ground']);
    assert.equal(api.execute(g,'owner',command(g,ability.kind,{pokemonId:'bench'}),now).ok,false);
    assert.equal(run(g,ability.kind).state.blackbeltTrainingUses.length,1);
  }
});

for(const secondary of [false,true])for(const kind of ['priority-training','limit-break-training'])test(`${kind}: ${secondary?'secondary':'primary'} source, private choice, reload, retry and host undo`,()=>{
 const g=fixture();if(secondary){g.state.players[0].trainerClass='Sage';delete g.state.classStateByPlayerId.a;require('./double-major-test-fixture')(g.state,'a','Blackbelt');}
 const before=structuredClone(g),input=command(g,kind),privateView=require('../private-gameplay-delivery');
 assert.equal(privateView.project(g,'owner').blackbeltTrainingOptions.length,1);assert.deepEqual(privateView.project(g,'host').blackbeltTrainingOptions,[]);
 assert.equal(api.execute(g,'host',input,now).status,403);assert.equal(api.execute(g,'',input,now).status,401);
 const r=api.execute(g,'owner',input,now);assert.equal(r.ok,true,r.error);assert.deepEqual(g,before);
 const saved=JSON.parse(JSON.stringify(r.game));assert.equal(api.execute(saved,'owner',input,now).duplicate,true);
 const coin=require('../trainer-coin-progress');
 const progress=coin.readCustomizationProgress(saved,'a');
 assert.equal(progress.career.customizedPokemon,kind==='priority-training'?1:0);
 if(kind==='priority-training')assert.equal(progress.byClass[secondary?'Sage':'Blackbelt'].customizedPokemon,1);
 assert.equal(api.execute(saved,'owner',{...input,move:'Fake Out'},now).status,409);
 const grant=saved.state.pokemonRecords[0].effectBuffs[0];assert.equal(grant.classSourceKind,secondary?'secondary':'primary');
 if(kind==='priority-training')assert.equal(hasMove(saved),true);
 else {assert.equal(rules(saved).teambuilderRuleContextForPokemon(saved.state.pokemonRecords[0]).evCapBonuses[0].amount,252);assert.equal(saved.state.lingeringStatuses[0].type,'instance-restrict');}
 const restored=undo(saved);assert.deepEqual(restored.state.pokemonRecords,before.state.pokemonRecords);assert.deepEqual(restored.state.lingeringStatuses,before.state.lingeringStatuses);
 assert.equal(coin.readCustomizationProgress(restored,'a').career.customizedPokemon,0);
 assert.equal(training.view(restored,'a').abilities.length,2);assert.equal(restored.undoFoundation.decisions.at(-1).status,'undone');
});
test('Priority Training survives Class loss; Limit Break source vanishes without erasing the permanent move',()=>{
 let g=run(fixture(),'priority-training');g=run(g,'limit-break-training');
 require('../class-change').replace(g.state,'a','Sage',{sourceEventId:'loss',now});
 assert.equal(hasMove(g),true);assert.deepEqual(rules(g).teambuilderRuleContextForPokemon(g.state.pokemonRecords[0]).evCapBonuses,[]);
 g.state.players[0].trainerClass='Blackbelt';g.state.players[0].trainerClassInstanceId='new';g.state.classStateByPlayerId.a={className:'Blackbelt',instanceId:'new'};
 assert.deepEqual(rules(g).teambuilderRuleContextForPokemon(g.state.pokemonRecords[0]).evCapBonuses,[]);
});
test('Only captured actual participants are eligible; forged targets, timing, moves and source fail atomically',()=>{
 for(const edit of [c=>c.pokemonId='bench',c=>c.pokemonId='rival',c=>c.move='Tackle',c=>c.move='Fishious Rend',c=>c.expectedVersion=0]){
  const g=fixture(),before=structuredClone(g),c=command(g);edit(c);assert.equal(api.execute(g,'owner',c,now).status,409);assert.deepEqual(g,before);
 }
 for(const mutate of [g=>g.state.phaseState['Kanto:G3'].currentPhase='shop',g=>g.state.players[0].trainerClass='Sage',g=>g.latestCompletedBattleTargets.gym=2,g=>g.state.battleRecords=[]]){
  const g=fixture();mutate(g);assert.equal(training.view(g,'a'),null);assert.equal(api.execute(g,'owner',command(g),now).status,409);
 }
});
test('Limit Break rejects existing personal/species restriction, immunity and global prevention without charging',()=>{
 for(const setup of [s=>s.pokemonRecords[0].ruleStatus='Restricted',s=>s.globalPokemonRules={scyther:{status:'Restricted'}},
  s=>require('../token-control-effects').createInstanceRestriction(s,{targetPokemonId:'bug',durationGyms:2}),
  s=>s.modifierInstances=[{id:'amnesty',modifierId:'roster-amnesty',gymKey:'Kanto:G3',status:'active'}],
  s=>s.lingeringStatuses.push({id:'immune',type:'buff-restrict-immune',targetPokemonId:'bug',status:'active',payload:{restrictImmune:true}})]){
  const g=fixture();setup(g.state);const before=structuredClone(g);assert.equal(api.execute(g,'owner',command(g,'limit-break-training'),now).status,409);assert.deepEqual(g,before);
 }
});
test('Voluntary Restrict cost retains Substitute and does not ask for or spend Presence',()=>{
 const g=fixture(),effects=require('../token-control-effects');
 require('./double-major-test-fixture')(g.state,'a','Ace Trainer');Object.assign(g.state.doubleMajor.byPlayerId.a,{presence:2,presenceGymKey:'Kanto:G3'});
 effects.resolveSubstitutePlacement(g.state,{targetPokemonId:'bug'},{series:'Kanto',gym:3,makeId:()=> 'sub'});
 const result=run(g,'limit-break-training');assert.equal(result.state.lingeringStatuses.find(s=>s.id==='sub').status,'active');
 assert.equal(result.state.doubleMajor.byPlayerId.a.presence,2);assert.deepEqual(result.state.interactionEvents,[]);
 assert.equal(result.state.lingeringStatuses.find(s=>s.type==='instance-restrict').payload.voluntaryTrainingCost,true);
});
test('Limit Break Restrict lasts through the next Gym, including a Series boundary',()=>{
 const g=run(fixture(),'limit-break-training'),effects=require('../token-control-effects'),status=g.state.lingeringStatuses[0];
 assert.equal(effects.statusIsActive(status,{series:'Kanto',gym:4,phase:'shop',seriesOrder:['Kanto','Johto']}),true);
 assert.equal(effects.statusIsActive(status,{series:'Kanto',gym:5,phase:'start',seriesOrder:['Kanto','Johto']}),false);
 Object.assign(status,{gym:9});assert.equal(status.persistsAcrossSeries,true);
 const transition=require('./series-transition-fixture')();
 transition.state.pokemonRecords[0].id='bug';
 transition.state.seriesCarryoverChoices.Kanto.a.pokemonIds=['bug'];
 transition.state.lingeringStatuses=[status];
 const result=require('../series-transition-commands').execute(transition,'host',{
  command:'finalize-series',nextSeries:'Johto',requestId:'training',expectedVersion:1},now);
 assert.ok(result.ok,result.error);
 assert.deepEqual(result.game.state.lingeringStatuses,[status]);
 assert.equal(effects.statusIsActive(status,{series:'Johto',gym:1,phase:'shop',seriesOrder:['Kanto','Johto']}),true);
 assert.equal(effects.statusIsActive(status,{series:'Johto',gym:2,phase:'start',seriesOrder:['Kanto','Johto']}),false);
});
test('Each training has an independent once-per-Gym choice, free skip and ordered undo',()=>{
 let g=run(fixture(),'priority-training');assert.equal(training.view(g,'a').abilities.length,1);
 g=run(g,'limit-break-training');assert.equal(training.view(g,'a'),null);
 const first=g.undoFoundation.decisions[0];assert.match(training.reason(g,first),/later changes/);
 g=undo(g);assert.equal(hasMove(g),true);g=undo(g);assert.equal(hasMove(g),false);
 g=run(g,'priority-training',{requestId:'skip',choice:'skip',pokemonId:'',move:''});assert.deepEqual(g.state.pokemonRecords,fixture().state.pokemonRecords);assert.equal(g.state.players[0].balance,5000);
});
test('Training leaves unrelated Payday holders untouched even at zero balance',()=>{
 const g=fixture();g.state.lingeringStatuses.push({id:'payday',type:'payday',targetPlayerId:'b',status:'active',series:'Kanto',gym:3});
 const result=run(g,'priority-training');assert.equal(result.state.players[0].balance,5000);assert.equal(result.state.players[1].balance,5000);
 const restored=undo(result);assert.equal(restored.state.players[0].balance,5000);assert.equal(restored.state.players[1].balance,5000);
 g.state.players[0].balance=0;const before=structuredClone(g);assert.equal(api.execute(g,'owner',command(g),now).ok,true);assert.deepEqual(g,before);
});
test('Training owns its source and state; legacy saves cannot forge or delete grants, costs or usage',()=>{
 const g=run(fixture(),'limit-break-training');
 for(const mutate of [s=>s.blackbeltTrainingUses=[],s=>s.pokemonRecords[0].effectBuffs[0].amount=999,s=>s.lingeringStatuses=[]]){
  const incoming=structuredClone(g.state);mutate(incoming);assert.ok(training.snapshotConflict(g,incoming));
 }
 const changed=structuredClone(g.state);changed.phaseState={'Kanto:G3':{currentPhase:'battle'}};assert.equal(require('../completed-battle-targets').prepareSnapshot(g,changed).ok,false);
 const after=undo(g);assert.equal(require('../completed-battle-targets').prepareSnapshot(after,changed).ok,true);
});

test('Later eligible bring can train again after Restrict expires, with exact second-use undo',()=>{
 let g=run(fixture(),'limit-break-training');
 for(const gym of [4,5]){
  g.state.gym=gym;g.state.phaseState['Kanto:G'+gym]={currentPhase:'battle-results'};
  g.state.battleRecords=[{...g.state.battleRecords[0],id:'battle-'+gym,gym}];
  g.battlePreparationReceipts=[{...g.battlePreparationReceipts[0],gymId:'Kanto:G'+gym,requestId:'preview-'+gym}];
  assert.equal(require('../completed-battle-targets').recordCompletion(g,'Kanto',gym).ok,true);
  if(gym===4)assert.match(training.limitReason(g.state,g.state.pokemonRecords[0]),/already Restricted/);
 }
 const before=structuredClone(g.state.pokemonRecords);g=run(g,'limit-break-training',{requestId:'second'});
 assert.equal(rules(g).teambuilderRuleContextForPokemon(g.state.pokemonRecords[0]).evCapBonuses.reduce((n,b)=>n+b.amount,0),504);
 g=undo(g);assert.deepEqual(g.state.pokemonRecords,before);
});

test('Class suppression and copied-source expiry disable Limit Break without erasing the permanent move',()=>{
 for(const secondary of [false,true]){
  let g=fixture();if(secondary){g.state.players[0].trainerClass='Sage';delete g.state.classStateByPlayerId.a;require('./double-major-test-fixture')(g.state,'a','Blackbelt');}
  g=run(run(g,'priority-training'),'limit-break-training');
  if(secondary)g.state.modifierInstances[0].status='expired';
  else g.state.lingeringStatuses.push({id:'suppression',type:'cold-wave-suppression',status:'active',series:'Kanto',gym:3,targetPlayerId:'a',payload:{suppressedSystem:'class'}});
  assert.equal(hasMove(g),true);assert.deepEqual(rules(g).teambuilderRuleContextForPokemon(g.state.pokemonRecords[0]).evCapBonuses,[]);
 }
});

test('Unshaken protects both training grants from opposing Clear Smog without consuming Substitute or Presence; host undo restores exact state',()=>{
 const F=require('./referee-response-fixture'),root=require('../referee-resolution-command');
 for(const secondary of [false,true]){
  const trained=run(run(fixture(),'priority-training'),'limit-break-training');
  let g=F.undeclaredFixture();const p=g.state.players.find(p=>p.id==='b');
  Object.assign(p,{trainerClass:secondary?'Ace Trainer':'Blackbelt',trainerClassInstanceId:'class'});
  g.state.classStateByPlayerId={b:{className:p.trainerClass,instanceId:'class',presence:2,presenceGymKey:'Kanto:G1'}};
  if(secondary)require('./double-major-test-fixture')(g.state,'b','Blackbelt');
  const source=require('../class-ability-source').forClass(g.state,'b','Blackbelt');
  g.state.pokemonRecords[0].effectBuffs=trained.state.pokemonRecords[0].effectBuffs.map(b=>({...b,sourcePlayerId:'b',pokemonRecordId:'abra',classInstanceId:source.instanceId,classSourceKind:source.kind}));
  Object.assign(g.state.interactionEvents[0].payload,{tokenId:'clear-smog',tokenName:'Clear Smog',targetPokemonId:'abra',targetPlayerId:'b'});
  Object.assign(g.state.tokenConsumptions[0],{tokenDefinitionId:'clear-smog',tokenName:'Clear Smog'});
  Object.assign(g.state.tokenConsumptions[0].inventoryItem,{tokenDefinitionId:'clear-smog',name:'Clear Smog'});
  require('../token-control-effects').resolveSubstitutePlacement(g.state,{targetPokemonId:'abra'},{series:'Kanto',gym:1,makeId:()=> 'sub'});
  g=F.passAll(g);const before=structuredClone(g.state.pokemonRecords);
  const r=root.apply(g,{requestId:'smog-training',activityId:'root',promptId:'event:root',playerId:'a',expectedVersion:g.version});
  assert.equal(r.ok,true,r.error);assert.deepEqual(r.game.state.pokemonRecords,before);
  assert.equal(r.game.state.lingeringStatuses.find(s=>s.id==='sub').status,'active');assert.equal(r.game.state.classStateByPlayerId.b.presence,2);
  const u=require('../referee-resolution-undo'),d=r.game.undoFoundation.decisions.at(-1);assert.equal(u.reason(r.game,d),'');u.reverse(r.game,d);assert.deepEqual(r.game.state.pokemonRecords,before);
 }
});

test('Unshaken applies to opposing buff changes only and obeys Class suppression',()=>{
 const g=run(run(fixture(),'priority-training'),'limit-break-training'),e=require('../token-control-effects'),p=g.state.pokemonRecords[0];
 assert.equal(e.unshakenProtects(g.state,p,'b'),true);assert.equal(e.unshakenProtects(g.state,p,'a'),false);assert.equal(e.unshakenProtects(g.state,p,''),false);
 const input={effectType:'haze-curse',isCurse:true,applicationScope:'rosterInstance',selectedRosterInstanceIds:['bug'],sourcePlayerId:'b'};
 assert.deepEqual(e.interceptEffectWithSubstitute(g.state,input).unshakenRosterInstanceIds,['bug']);
 assert.deepEqual(e.interceptEffectWithSubstitute(g.state,{...input,effectType:'restrict',isCurse:false}).unshakenRosterInstanceIds,[]);
 g.state.modifierInstances=[{id:'classless',modifierId:'classless-gym',gymKey:'Kanto:G3',status:'active'}];
 assert.equal(e.unshakenProtects(g.state,p,'b'),false);
 assert.deepEqual(e.interceptEffectWithSubstitute(g.state,input).unshakenRosterInstanceIds,[]);
});

for(const storage of ['secret','ranger','loaner','temporary'])for(const kind of ['priority-training','limit-break-training'])test(`${storage} participant: ${kind}, source lifetime, reload and exact undo`,()=>{
 const g=fixture(),p=g.state.pokemonRecords[0];
 if(storage==='temporary'){p.temporary=true;p.temporarySourceId='temporary';}
 else{
  g.state.pokemonRecords=g.state.pokemonRecords.filter(p=>p.id!=='bug');p.rosterType='Rental';p.rental=true;
  if(storage==='secret')g.state.secretRentals={a:{series:'Kanto',gym:3,pokemon:p}};
  if(storage==='ranger')g.state.actionServiceSessions=[{id:'ranger',locationId:'ranger-base',series:'Kanto',gym:3,rental:{pokemon:p}}];
  if(storage==='loaner'){g.state.modifierInstances=[{id:'loaner',modifierId:'loaner-program',gymKey:'Kanto:G3',status:'active'}];g.state.loanerAssignments={a:{instanceId:'loaner',pokemon:p}};}
 }
 const before=structuredClone(g),result=run(g,kind);assert.deepEqual(g,before);
 const saved=JSON.parse(JSON.stringify(result)),teams=require('../team-rule-context'),mon=teams.findPokemon(saved.state,'bug');
 assert.equal(mon.effectBuffs.length,1);
 if(kind==='limit-break-training'){
  assert.equal(rules(saved).teambuilderRuleContextForPokemon(mon).evCapBonuses[0].amount,252);
  assert.equal(require('../token-control-effects').battleLegality(saved.state,mon,mon.name,{series:'Kanto',gym:3,phase:'battle-results'}).restricted,true);
 }
 const restored=undo(saved);for(const field of ['pokemonRecords','secretRentals','actionServiceSessions','loanerAssignments'])assert.deepEqual(restored.state[field],before.state[field]);
 const forged=structuredClone(result.state);teams.findPokemon(forged,'bug').effectBuffs=[];assert.ok(training.snapshotConflict(result,forged));
 if(storage!=='temporary'){result.state.gym=4;assert.equal(teams.findPokemon(result.state,'bug'),undefined);assert.match(training.reason(result,result.undoFoundation.decisions.at(-1)),/later changes/);}
});

test('Training rejects duplicate rental identity and unavailable returned participants',()=>{
 const g=fixture();g.state.secretRentals={a:{series:'Kanto',gym:3,pokemon:structuredClone(g.state.pokemonRecords[0])}};
 assert.equal(training.view(g,'a').abilities[0].pokemon.some(p=>p.pokemonId==='bug'),false);
 g.state.pokemonRecords=g.state.pokemonRecords.filter(p=>p.id!=='bug');g.state.secretRentals.a.pokemon.status='Released';
 assert.equal(api.execute(g,'owner',command(g),now).ok,false);
});

test('Tax Collector charges permanent Priority Training and preserves the next charge for class-dependent Limit Break Training',()=>{
 const tax=require('../perk-tax-collector'),g=fixture();g.state.players[1].perks=['Tax Collector'];tax.open(g.state);
 tax.current(g.state).marks.push({id:'mark',playerId:'b',targetId:'a',status:'active'});
 const first=run(g,'priority-training'),saved=JSON.parse(JSON.stringify(run(first,'limit-break-training')));
 assert.deepEqual(tax.current(saved.state).charges.map(c=>c.effectName),['Priority Training']);
 assert.deepEqual(saved.state.players.map(p=>p.balance),[4250,5750]);
 assert.ok(api.execute(saved,'owner',command(first,'limit-break-training'),now).duplicate);
 const restored=undo(undo(saved));assert.deepEqual(restored.state.players,g.state.players);assert.deepEqual(tax.current(restored.state).charges,[]);
});

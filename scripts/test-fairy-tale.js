'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {undeclaredFixture,passAll}=require('./referee-response-fixture');
const fairy=require('../class-fairy-tale');
const effects=require('../token-control-effects');
const development=require('../perk-party-levels');
const reload=value=>JSON.parse(JSON.stringify(value));
const now='2026-12-21T00:00:00.000Z';

function resolve({shield=false}={}){
  const game=undeclaredFixture(),s=game.state,event=s.interactionEvents[0],spent=s.tokenConsumptions[0];
  Object.assign(event.payload,{tokenId:'silencing-curse',tokenName:'Silencing',targetPokemonId:'abra',targetPlayerId:'b',speciesName:'Gible'});
  Object.assign(spent,{tokenDefinitionId:'silencing-curse',tokenName:'Silencing'});
  Object.assign(spent.inventoryItem,{tokenDefinitionId:'silencing-curse',name:'Silencing'});
  s.pokemonRecords=['b','a','c'].map((trainerId,i)=>({trainerId,id:['abra','copy','ordinary'][i],name:'Gible',status:'Active',rosterType:'Active'}));
  s.classStateByPlayerId={};
  for(const player of s.players.slice(0,2)){
    const instanceId='class-'+player.id,className='Fairy Tale Girl';
    Object.assign(player,{trainerClass:className,trainerClassInstanceId:instanceId});
    s.classStateByPlayerId[player.id]={className,instanceId};
  }
  if(shield)effects.resolveSubstitutePlacement(s,{targetPokemonId:'abra'},{series:'Kanto',gym:1,makeId:()=>'shield'});
  const ready=passAll(game),before=reload(ready.state);
  const result=require('../referee-resolution-command').apply(ready,{requestId:'silence',activityId:event.id,
    promptId:'event:'+event.id,playerId:'a',expectedVersion:ready.version});
  assert.equal(result.ok,true,result.error);
  const saved=reload(result.game),state=saved.state;
  const ids=state.lingeringStatuses.filter(row=>row.type==='curse-silencing').map(row=>row.id);
  assert.equal(ids.length,1);
  return {before,saved,state,ids,rows:fairy.applications(before,state,ids)};
}

test('Silencing records each eligible owner and exact copy once, excluding protected copies',()=>{
  const {rows,before,state,ids}=resolve();
  assert.deepEqual(rows.map(r=>[r.playerId,r.pokemonId,r.alreadySilenced]).sort(),[['a','copy',false],['b','abra',false]]);
  assert.deepEqual(fairy.applications(before,state,ids.concat(ids)),rows);
  assert.deepEqual(fairy.applications(state,reload(state),ids),[]);
  assert.deepEqual(fairy.applications(before,state,[]),[]);
  assert.deepEqual(resolve({shield:true}).rows.map(r=>r.pokemonId),['copy']);
  const earlier=reload(state);
  earlier.lingeringStatuses.find(r=>r.id===ids[0]).id='earlier';
  assert.deepEqual(fairy.applications(earlier,state,ids).map(r=>r.alreadySilenced),[true,true]);
});

test('Permafrost and replacement Class instances invalidate a pending Transformation',()=>{
  const {before,state,rows,ids}=resolve();
  const row=rows.find(r=>r.playerId==='b'),record=state.classStateByPlayerId.b;
  record.frozenAbilities=[{abilityId:'fairy-tale-girl.fairy-tale-transformation',instanceId:record.instanceId}];
  assert.deepEqual(fairy.applications(before,state,ids).map(r=>r.playerId),['a']);
  assert.throws(()=>fairy.grant(state,row,{},null,now),/changed/);
  state.players[1].trainerClassInstanceId=record.instanceId='replacement';
  assert.throws(()=>fairy.grant(state,row,{},null,now),/changed/);
});

test('Transformation filters a supplied training pool and reverses permanent grants together before Silence undo',()=>{
  const {state,saved,rows}=resolve(),row=rows.find(r=>r.pokemonId==='abra');
  const pool=require('../frontier-training-commands').options(state,state.pokemonRecords[0],{reward:'silph'});
  const options=fairy.matchingChoices(pool);
  for(const move of ['Moonblast','Tackle'])assert.ok(options.moves.includes(move));
  for(const ability of ['Pixilate','Normalize'])assert.ok(options.abilities.includes(ability));
  const choice={move:'Moonblast',ability:'Pixilate'};
  const grant=(s=state,r=row,c=choice)=>fairy.grant(s,r,c,pool,now);
  assert.throws(()=>grant(state,row,{...choice,move:'Ember'}),/legal/);
  assert.throws(()=>grant(state,row,{...choice,ability:'Blaze'}),/legal/);
  assert.throws(()=>grant(state,{...row,playerId:'a'}),/changed/);
  const result=reload(grant());
  assert.throws(()=>grant(result.state),/already/);
  assert.deepEqual(result.state.pokemonRecords[0].effectBuffs.map(b=>[b.type,b.duration]),[['moveGrant','permanent'],['abilityGrant','permanent']]);
  assert.deepEqual(result.state.pokemonRecords.slice(1),state.pokemonRecords.slice(1));
  const expired=reload(result.state);
  expired.players[1].trainerClass='';
  delete expired.classStateByPlayerId.b;
  expired.gym=3;
  expired.phaseState['Kanto:G3']={currentPhase:'action'};
  assert.equal(require('../referee-lifecycle').settle(expired,'boundary').statuses.length,1);
  assert.throws(()=>grant(expired),/changed/);
  const access=require('../server-team-rules').createAccess(expired);
  for(const pokemonRecord of expired.pokemonRecords){
    const owner=expired.players.find(p=>p.id===pokemonRecord.trainerId);
    const moves=access.legalMoveOptionsForPokemon(pokemonRecord,owner,{pokemonRecord});
    const abilities=access.teambuilderAbilityOptionsForPokemon(pokemonRecord,{pokemonRecord});
    assert.equal(moves.some(m=>m.name===choice.move),pokemonRecord.id==='abra');
    assert.equal(require('../team-build-validation').hasAbilityOption(abilities,choice.ability),pokemonRecord.id==='abra');
  }
  saved.state=development.apply(result.state,result.changes,true);
  assert.deepEqual(saved.state,state);
  const decision=saved.undoFoundation.decisions.at(-1),undo=require('../referee-resolution-undo');
  assert.equal(undo.reason(saved,decision),'');
  undo.reverse(saved,decision);
  assert.equal(saved.state.lingeringStatuses.length,0);
});

function room(){
  return {version:1,members:[{userId:'host',role:'owner'}],state:{series:'Kanto',gym:2,currentPhase:'battle',
    phaseState:{'Kanto:G2':{currentPhase:'battle',battlePhase:{substep:'teamPreparation'}}},
    players:[{id:'a',name:'Alice',trainerClass:'Fairy Tale Girl',trainerClassInstanceId:'fa',siteUserId:'alice',balance:2000,inventory:[]},
      {id:'b',name:'Bob',siteUserId:'bob',balance:0,inventory:[]}],
    classStateByPlayerId:{a:{className:'Fairy Tale Girl',instanceId:'fa'}},
    pokemonRecords:['a','b','a'].map((trainerId,i)=>({id:'p'+i,trainerId,name:'Gible',status:'Active',rosterType:'Active'})),
    log:[],lingeringStatuses:[],interactionEvents:[],transactions:[],moneyLedger:[]}};
}
function use(game,extra={},user='alice'){
  return require('../player-team-commands').execute(game,user,{command:'vow-of-silence',playerId:'a',
    pokemonId:'p0',requestId:'declare',expectedVersion:game.version,...extra},now);
}
function undo(game){
  const d=game.undoFoundation.decisions.findLast(d=>d.status==='available');
  const result=require('../undo-commands').execute(game,'host',{command:'undo',decisionId:d.id,expectedVersion:game.version,requestId:'undo'+game.version},now);
  assert.ok(result.ok,result.error);
  return reload(result.game);
}
function settle(game){
  const activityId=game.state.interactionEvents.find(e=>e.status==='open').id,ready=passAll(reload(game),activityId);
  const playerId=ready.state.interactionEvents.find(e=>e.id===activityId).actorPlayerId;
  const result=root.apply(ready,{requestId:'resolve'+ready.version,activityId,promptId:'event:'+activityId,playerId,expectedVersion:ready.version},now);
  assert.ok(result.ok,result.error);
  return reload(result.game);
}
const root=require('../referee-resolution-command');
for(const count of [2,4])test('Blastoise Vow undo after Transformation, reload and '+count+' original moves',()=>{
  const g=room(),api=require('../undo-commands');
  g.state.pokemonRecords[0].name='Blastoise';
  const moves=['Water Gun','Tackle','Bite','Rapid Spin'].slice(0,count);
  const original={pokemonRecordId:'p0',ability:'Torrent',moves,moveProvenance:moves.map(moveName=>({moveName,source:'natural'}))};
  g.state.teambuilder={activeBuildByPlayerId:{a:'draft'},buildsByPlayerId:{a:[{id:'draft',slots:[reload(original)]}]}};
  const slot=game=>game.state.teambuilder.buildsByPlayerId.a[0].slots[0];
  const done=settle(use(g).game),declaration=done.undoFoundation.decisions[0];
  const status=done.state.lingeringStatuses[0];
  assert.equal(status.payload.repairStatus,count===2?'completed':'required');
  const key=fairy.view(done,'a').key;
  let saved=reload(use(done,{command:'fairy-tale-transformation',key,move:'Moonblast',ability:'Levitate',requestId:'grant'}).game);
  const grant=saved.undoFoundation.decisions.at(-1);
  if(count>2){
    const kept=moves.slice(1,3);
    const result=require('../silencing-repair-commands').execute(saved,'alice',{command:'silencing-choice',playerId:'a',
      requestId:'keep',expectedVersion:saved.version,buildId:'draft',slotIndex:0,rosterInstanceId:'p0',sourceStatusId:status.id,moveNames:kept},now);
    assert.ok(result.ok,result.error);
    saved=reload(result.game);
    assert.deepEqual(slot(saved).moveProvenance.slice(0,2).map(m=>m.moveName),kept);
  }
  slot(saved).moves[0]='Moonblast';
  slot(saved).ability='Levitate';
  const command=(game,d)=>({command:'undo',decisionId:d.id,expectedVersion:game.version,requestId:'undo-'+d.id});
  const locked=reload(saved);
  locked.state.battleTeams={'Kanto:G2':{a:{locked:true,lockedSlots:[{pokemonRecordId:'p0',setSnapshot:slot(locked)}]}}};
  assert.equal(api.execute(locked,'host',command(locked,grant),now).status,409);
  assert.match(api.reason(saved,declaration),/Transformation/);
  const restored=api.execute(saved,'host',command(saved,grant),now);
  assert.ok(restored.ok,restored.error);
  const pending=reload(restored.game);
  assert.equal(fairy.view(pending,'a').key,key);
  assert.ok(!slot(pending).moves.includes('Moonblast'));
  assert.equal(slot(pending).ability,'Torrent');
  pending.state.players[1].inventory.push({id:'independent'});
  const request=command(pending,declaration);
  assert.equal(api.execute(pending,'alice',request,now).status,403);
  const changed=reload(pending);
  changed.state.lingeringStatuses[0].expiresAtGym++;
  assert.equal(api.execute(changed,'host',request,now).ok,false);
  const answered=reload(pending);
  answered.state.interactionEvents[0].responses[0].type='immunity';
  assert.equal(api.execute(answered,'host',request,now).ok,false);
  const unrelated=reload(pending);
  slot(unrelated).nature='Modest';
  const retained=api.execute(unrelated,'host',request,now);
  assert.equal(slot(retained.game).nature,'Modest');
  if(count===4){
    const legacy=reload(saved);
    delete legacy.undoFoundation.decisions.find(d=>d.id===grant.id).previousSets;
    const without=api.execute(legacy,'host',command(legacy,grant),now);
    assert.ok(without.ok,without.error);
    assert.ok(!slot(without.game).moves.includes('Moonblast'));
  }
  const result=api.execute(pending,'host',request,now);
  assert.ok(result.ok,result.error);
  const final=reload(result.game);
  assert.ok(api.execute(final,'host',request,now).duplicate);
  assert.deepEqual(final.state.players[1].inventory,[{id:'independent'}]);
  assert.deepEqual(slot(final).moves,moves);
  assert.deepEqual(slot(final).moveProvenance,original.moveProvenance);
  assert.equal(final.state.lingeringStatuses.length,0);
  assert.equal(final.state.interactionEvents.length,0);
  assert.equal(final.activity.length,0);
  assert.ok(final.undoFoundation.decisions.every(d=>d.status==='undone'));
  assert.ok(final.state.log.filter(l=>l.undoable).every(l=>l.undone));
  assert.ok(fairy.view(final,'a').roster);
});
const aura=require('../class-silencing-aura');
test('Only a successfully resolved Sabotage Aura supplies an exact Martyrdom application',()=>{
  const g=require('./martyrdom-fixture')(),s=g.state;
  s.players[2].trainerClass=s.classStateByPlayerId.third.className='Fairy Tale Girl';
  aura.seed(g);
  const mon=s.pokemonRecords.find(p=>p.id==='a-1');
  (mon.effectBuffs||=[]).push({id:'new',type:'levelBonus',amount:1});
  aura.collect(g);
  const offer=fairy.view(g,'third');
  const declared=require('../player-team-commands').execute(g,'third-user',{command:'silencing-aura',playerId:'third',
    requestId:'activate',expectedVersion:g.version,auraId:offer.auraId,activate:true},now);
  assert.ok(declared.ok,declared.error);
  const done=settle(declared.game);
  const status=done.state.lingeringStatuses.find(r=>r.type==='curse-silencing');
  const candidates=()=>require('../class-martyrdom').candidates(done,'ninja').filter(r=>r.statusId===status.id);
  assert.deepEqual(candidates().map(r=>r.pokemonId),['a-1']);
  delete done.undoFoundation.decisions.at(-1).auraSabotage;
  assert.deepEqual(candidates(),[]);
});
test('Aura commits one decision per attached application and exact recipient, with pass, retry, owner and undo',()=>{
  const g=room(),s=g.state;
  aura.seed(g);
  for(const mon of s.pokemonRecords.slice(0,2))mon.effectBuffs=[
    {id:'one',sourceEffectId:'composite',type:'levelBonus',amount:3,temporary:true},
    {id:'two',sourceEffectId:'composite',type:'evCapBonus',amount:252},
    {id:'three',sourceEffectId:'next',type:'moveGrant',duration:'conditional'},
    {id:'conditioning',type:'evCapBonus',sourceType:'elite-conditioning'},
    {id:'derived',type:'evCapBonus',sourceDerived:true},
    {id:'four',type:'moveGrant',sourceType:'fairy-tale-transformation'}
  ];
  aura.collect(g);aura.collect(g);
  assert.equal(g.fairyAura.offers.length,4);
  s.pokemonRecords[0].effectBuffs.push({id:'restored',type:'levelBonus',amount:2});
  aura.collect(g,{undo:true});aura.collect(g);
  assert.equal(g.fairyAura.offers.length,4);
  const offer=fairy.view(g,'a');
  const c={command:'silencing-aura',requestId:'aura',auraId:offer.auraId,activate:false};
  assert.equal(use(g,c,'bob').status,403);
  const passed=use(g,c);
  assert.ok(passed.ok,passed.error);
  assert.ok(use(passed.game,c).duplicate);
  assert.notEqual(fairy.view(passed.game,'a').auraId,c.auraId);
  const restored=undo(passed.game);
  assert.equal(fairy.view(restored,'a').auraId,c.auraId);
  const declared=use(restored,{...c,activate:true,requestId:'use'});
  assert.ok(declared.ok,declared.error);
  const done=settle(declared.game);
  assert.ok(fairy.view(done,'a').key);
  assert.deepEqual(done.state.lingeringStatuses.at(-1).affectedRosterInstanceIds,['p0']);
  assert.deepEqual(done.state.pokemonRecords[0].effectBuffs,s.pokemonRecords[0].effectBuffs);
});
function parting(){
  const g=undeclaredFixture(),s=g.state,e=s.interactionEvents[0],spent=s.tokenConsumptions[0];
  Object.assign(s.players[0],room().state.players[0],{badgePoints:2});
  s.classStateByPlayerId=room().state.classStateByPlayerId;
  s.pokemonRecords=room().state.pokemonRecords;
  s.phaseState['Kanto:G1']={currentPhase:'battle',battlePhase:{substep:'teamPreview'}};
  s.currentPhase=e.phase='battle';
  g.serverLockedTeams={'Kanto:G1':['a']};
  const team={locked:true,lockedSlots:[{pokemonRecordId:'p0',selectedBattleSpecies:'Gible',assignedBadgePoints:1,setSnapshot:{ability:'Sand Veil',moves:['Tackle']}}]};
  s.battleTeams={'Kanto:G1':{a:team}};
  Object.assign(e.payload,{tokenId:'parting-shot',effectContractId:'parting-shot',tokenName:'Parting Shot',targetPokemonIds:['p0','p2']});
  for(const row of [spent,spent.inventoryItem])Object.assign(row,{tokenDefinitionId:'parting-shot',tokenName:'Parting Shot'});
  spent.inventoryItem.name='Parting Shot';
  const input={playerId:'a',outgoingPokemonId:'p0',incomingPokemonId:'p2'};
  g.privateGameplayRecords=[{kind:'parting-shot-preparation',sourceEffectId:e.id,recipientPlayerId:'a',gymId:'Kanto:G1',input,
    incomingSet:{selectedBattleSpecies:'Gible',ability:'Sand Veil',moves:['Tackle']},baseTeam:reload(team)}];
  return g;
}
test('Curtain Call waits for the incoming locked move repair before reconfirmation',()=>{
  const g=parting();
  g.state.players[0].siteUserId='alice';
  g.refereeDeclarationReceipts={root:{identity:JSON.stringify(['root',g.state.tokenConsumptions[0].id,'a'])}};
  g.privateGameplayRecords[0].incomingSet.moves=['Tackle','Sand Attack','Sand Tomb'];
  const done=settle(settle(g));
  const command={command:'reconfirm-parting-shot',playerId:'a',activityId:'root',requestId:'ack'};
  const confirm=game=>use(game,command);
  assert.match(confirm(done).error,/two moves/);
  const status=done.state.lingeringStatuses.find(r=>r.type==='curse-silencing');
  const row=done.state.teambuilder.setRepairByStatusId[status.id+':a'].affectedBuilds[0];
  const repair=require('../silencing-repair-commands').execute(done,'alice',{command:'silencing-choice',playerId:'a',
    requestId:'repair',expectedVersion:done.version,sourceStatusId:status.id,buildId:row.buildId,slotIndex:row.slotIndex,
    rosterInstanceId:'p2',moveNames:['Sand Attack','Tackle']},now);
  assert.ok(repair.ok,repair.error);
  const confirmed=confirm(reload(repair.game));
  assert.ok(confirmed.ok,confirmed.error);
});
test('Devil’s Contract keeps the outgoing Curse but allows the swap and incoming Silence',()=>{
  const g=parting(),s=g.state;
  s.lingeringStatuses.push({id:'bound',type:'devil-s-contract',status:'active',series:'Paldea',gym:9,targetPokemonId:'p0'},
    {id:'one',type:'curse-silencing',name:'Silencing',isCurse:true,targetPokemonId:'p0',applicationScope:'rosterInstance',
      affectedRosterInstanceIds:['p0'],status:'active',payload:{maxMoves:2}});
  s.seriesOrder=['Paldea','Kanto'];
  const api=require('../class-curtain-call');
  assert.ok(api.selection(s,g.privateGameplayRecords[0].input,'one').error);
  const done=settle(settle(g));
  assert.equal(done.state.lingeringStatuses[1].status,'active');
  assert.ok(fairy.view(done,'a').key);
});
for(const shield of [true,false])test('Curtain Call cleanses one, swaps once, then opens a separate Silence with protection '+shield,()=>{
  const g=parting(),s=g.state;
  for(const id of ['one','two'])s.lingeringStatuses.push({id,type:'curse-silencing',name:'Silencing',isCurse:true,
    targetPokemonId:'p0',applicationScope:'rosterInstance',affectedRosterInstanceIds:['p0'],status:'active',payload:{maxMoves:2}});
  const prep=g.privateGameplayRecords[0],api=require('../class-curtain-call');
  assert.ok(api.selection(s,prep.input).error);
  Object.assign(prep,api.selection(s,prep.input,'two'));
  if(shield)effects.resolveSubstitutePlacement(s,{targetPokemonId:'p2'},{series:'Kanto',gym:1,makeId:()=>'shield'});
  const swapped=settle(g);
  assert.equal(swapped.state.lingeringStatuses[0].status,'active');
  assert.equal(swapped.state.lingeringStatuses[1].status,'cleansed');
  assert.equal(swapped.state.battleTeams['Kanto:G1'].a.lockedSlots[0].pokemonRecordId,'p2');
  const parent=swapped.undoFoundation.decisions.at(-1);
  const done=settle(swapped);
  assert.equal(Boolean(fairy.view(done,'a')?.key),!shield);
  assert.equal(done.state.battleTeams['Kanto:G1'].a.lockedSlots[0].pokemonRecordId,'p2');
  const rollback=require('../referee-resolution-undo');
  assert.equal(rollback.reason(swapped,parent),'');
  rollback.reverse(swapped,parent);
  assert.equal(swapped.state.lingeringStatuses[1].status,'active');
  assert.equal(swapped.state.battleTeams['Kanto:G1'].a.lockedSlots[0].pokemonRecordId,'p0');
  assert.ok(!swapped.activity.some(e=>e.payload?.classAbility==='curtain-call'));
});
test('Martyrdom absorbs remaining Silence before losing Sage with Fairy Tale Girl secondary',()=>{
  const g=require('./martyrdom-fixture')(),s=g.state;
  require('./double-major-test-fixture')(s,'ninja','Fairy Tale Girl');
  const toxic=s.lingeringStatuses.find(r=>r.id==='toxic');
  Object.assign(toxic,{type:'curse-silencing',payload:{maxMoves:2},expiresAtSeries:'Kanto',expiresAtGym:4,expiresAtPhase:'battle'});
  const opened=require('../class-martyrdom-transaction').open(g,{gymId:'Kanto:G3',requestId:'start'},'host',now).game;
  const result=require('../player-team-commands').execute(opened,'ninja-user',{command:'martyrdom',requestId:'take',playerId:'ninja',activate:true,
    choices:['n-1','n-2',''],expectedVersion:opened.version,windowId:opened.martyrdomWindow.id},now);
  assert.ok(result.ok,result.error);
  const saved=reload(result.game);
  assert.equal(saved.state.lingeringStatuses.find(r=>r.martyrdomOriginId==='toxic').expiresAtGym,4);
  assert.ok(fairy.view(saved,'ninja')?.key);
});
test('Consecutive Gym Vows only reward after the final overlapping Silence ends',()=>{
  let g=room();
  for(const gym of [2,3,4,5]){
    const s=g.state;
    s.gym=gym;
    s.phaseState['Kanto:G'+gym]={currentPhase:'battle',battlePhase:{substep:'teamPreparation'}};
    require('../referee-lifecycle').settle(s,now);
    if(gym===4){
      assert.equal(s.lingeringStatuses.filter(r=>r.type==='curse-silencing'&&r.status==='active').length,1);
      continue;
    }
    const declared=use(g,{requestId:'declare-'+gym});
    assert.ok(declared.ok,declared.error);
    g=settle(declared.game);
    const offer=fairy.view(g,'a');
    if(gym===3){assert.equal(offer,undefined);continue;}
    const result=use(g,{command:'fairy-tale-transformation',key:offer.key,move:gym===2?'Moonblast':'Tackle',
      ability:gym===2?'Intimidate':'Synchronize',requestId:'reward-'+gym});
    assert.ok(result.ok,result.error);
    g=reload(result.game);
  }
  assert.equal(g.state.pokemonRecords[0].effectBuffs.length,4);
});
test('Silencing Aura sees newly committed buffs only and never recursively sees Transformation',()=>{
  const g=room(),before=g.state;
  const changes=[{pokemonId:'p0',remove:[],add:[
    {id:'boost',type:'levelBonus',amount:3},
    {id:'loss',type:'levelBonus',amount:-1},
    {id:'temporary',type:'abilityGrant',duration:'gym',abilityName:'Blaze'},
    {id:'transformation',type:'moveGrant',sourceType:'fairy-tale-transformation'}
  ]}];
  const after=development.apply(before,changes);
  assert.deepEqual(fairy.auraTriggers(before,before,changes),[]);
  assert.deepEqual(fairy.auraTriggers(before,after,changes).map(t=>t.buffId),['boost','temporary']);
  assert.deepEqual(fairy.auraTriggers(after,reload(after),changes),[]);
});
test('Curtain Call checks the actual prepared swap and leaves locked set information private',()=>{
  const g=room(),s=g.state;
  s.players[0].badgePoints=2;
  s.phaseState['Kanto:G2'].battlePhase.substep='teamPreview';
  g.serverLockedTeams={'Kanto:G2':['a']};
  const team={locked:true,lockedSlots:[{pokemonRecordId:'p0',selectedBattleSpecies:'Gible',assignedBadgePoints:1,setSnapshot:{ability:'Sand Veil',moves:['Tackle']}}]};
  s.battleTeams={'Kanto:G2':{a:team}};
  const event={id:'shot',actorPlayerId:'a',status:'open',payload:{tokenId:'parting-shot',targetPokemonIds:['p0','p2']}};
  assert.equal(fairy.curtainContext(g,event,now),undefined);
  g.privateGameplayRecords=[{kind:'parting-shot-preparation',sourceEffectId:'shot',recipientPlayerId:'a',gymId:'Kanto:G2',
    input:{playerId:'a',outgoingPokemonId:'p0',incomingPokemonId:'p2'},incomingSet:{selectedBattleSpecies:'Gible',ability:'Sand Veil',moves:['Tackle']},baseTeam:reload(team)}];
  const before=reload(g);
  assert.deepEqual(fairy.curtainContext(g,event,now),{playerId:'a',outgoingPokemonId:'p0',incomingPokemonId:'p2',curses:[]});
  assert.deepEqual(g,before);
  team.revisionNumber=2;
  assert.equal(fairy.curtainContext(g,event,now),undefined);
});
test('Current Transfer moves Silence to the exact Fairy Tale Girl recipient',()=>{
  const g=require('./current-transfer-curse-fixture')('curse-silencing');
  require('./double-major-test-fixture')(g.state,'a','Fairy Tale Girl');
  const r=require('../class-current-transfer').execute(g,'alice',{command:'current-transfer',playerId:'a',pokemonId:'donor',
    targetPokemonId:'target',buffId:'curse',requestId:'transfer',expectedVersion:g.version},now);
  assert.ok(r.ok,r.error);
  const offer=fairy.view(reload(r.game),'a');
  assert.equal(JSON.parse(offer.key)[2],'target');
});
test('Transformation uses ordinary Injection pools and cannot borrow Type Package exceptions',()=>{
  for(const tier of ['Master','Safari']){
    const g=room();
    g.state.pokemonRecords[0].naturalTier=tier;
    const done=settle(use(g).game);
    const offer=fairy.view(done,'a');
    assert.equal(offer.moves.includes('Geomancy'),tier==='Safari');
    assert.equal(offer.moves.includes('Shell Smash'),tier==='Safari');
    assert.ok(!offer.abilities.includes('Wonder Guard'));
    assert.equal(use(done,{command:'fairy-tale-transformation',key:offer.key,move:'Moonblast',ability:'Huge Power',requestId:'invalid'}).ok,false);
  }
});
test('Vow respects the Team Building boundary, Substitute on the exact target, and the once per Gym cost',()=>{
  const g=room();
  for(const substep of ['sabotage','teamPreview']){
    const late=reload(g);
    late.state.phaseState['Kanto:G2'].battlePhase.substep=substep;
    assert.equal(use(late).ok,false);
  }
  for(const targetPokemonId of ['p0','p1']){
    const copy=reload(g);
    effects.resolveSubstitutePlacement(copy.state,{targetPokemonId},{series:'Kanto',gym:2,makeId:()=>'shield'});
    const done=settle(use(copy).game);
    assert.equal(done.state.lingeringStatuses.find(r=>r.id==='shield').status,targetPokemonId==='p0'?'consumed':'active');
    assert.equal(Boolean(fairy.view(done,'a')?.key),targetPokemonId!=='p0');
    assert.equal(use(done,{requestId:'retry-declaration'}).ok,false);
  }
});
for(const token of ['Immunity','Teleport'])test(token+' can interrupt Vow before a reward exists',()=>{
  const g=room();
  g.state.players[1].inventory.push({id:'response',name:token,type:'TOKEN',tokenDefinitionId:token.toLowerCase()});
  const opened=use(g).game,activityId=opened.state.interactionEvents[0].id;
  const pass=require('../referee-pass-command').apply(opened,{activityId,requestId:'pass',promptId:'event:'+activityId,playerId:'a',expectedVersion:opened.version});
  assert.ok(pass.ok,pass.error);
  const declared=pass.game;
  const response=require('../referee-response-command').apply(declared,{requestId:'immune',activityId,promptId:'event:'+activityId,playerId:'b',inventoryRecordId:'response',expectedVersion:declared.version});
  assert.ok(response.ok,response.error);
  const ready=passAll(reload(response.game));
  const answer=require('../referee-response-resolution').apply(ready,{requestId:'immune-done',activityId,promptId:response.response.promptStepId,playerId:'b',expectedVersion:ready.version});
  assert.ok(answer.ok,answer.error);
  assert.equal(answer.game.state.interactionEvents[0].resolution,token==='Teleport'?'delayed':'negated');
  assert.equal(fairy.view(answer.game,'a'),undefined);
  if(token==='Teleport'){
    const returned=reload(answer.game),s=returned.state;
    s.gym=3;
    s.phaseState['Kanto:G3']={currentPhase:'battle',battlePhase:{substep:'teamPreparation'}};
    const patch=require('../referee-lifecycle').settle(s,now);
    require('../referee-teleport').settle(returned,patch,now);
    const done=settle(returned);
    assert.equal(done.state.lingeringStatuses.find(r=>r.type==='curse-silencing').expiresAtGym,5);
    assert.ok(fairy.view(done,'a').key);
  }
});
test('Ordinary Silence opens owner choices, an overlap does not, and reapplication after cleansing qualifies',()=>{
  const {saved,state,ids}=resolve();
  assert.ok(fairy.view(saved,'a').key);
  assert.ok(fairy.view(saved,'b').key);
  const previous=reload(state);
  previous.lingeringStatuses.find(r=>r.id===ids[0]).id='previous';
  const overlap={};
  fairy.capture(previous,saved,overlap,ids);
  assert.equal(overlap.fairyApplications,undefined);
  previous.lingeringStatuses[0].status='cleansed';
  fairy.capture(previous,saved,overlap,ids);
  assert.equal(overlap.fairyApplications.length,2);
});
test('Vow on bench, response window, exact targeting, private Transformation, Tax Collector, retry and Activity Log undo',()=>{
  const g=room();
  g.state.taxCollectorGyms={'Kanto:G2':{owners:['b'],marks:[{id:'m',playerId:'b',targetId:'a',status:'active'}],charges:[]}};
  assert.equal(use(g,{},'host').status,403);
  assert.equal(use(g,{pokemonId:'p1'}).ok,false);
  const declared=use(g);
  assert.ok(declared.ok,declared.error);
  assert.ok(use(declared.game).duplicate);
  const event=declared.game.state.interactionEvents[0];
  assert.equal(event.status,'open');
  assert.ok(require('../referee-legacy-authority').hasAuthoritativeDeclaration(declared.game,event.id));
  const done=settle(declared.game);
  assert.equal(use(done,{requestId:'again'}).ok,false);
  assert.equal(done.state.players[0].balance,2000);
  const status=done.state.lingeringStatuses.find(r=>r.type==='curse-silencing');
  assert.deepEqual(status.affectedRosterInstanceIds,['p0']);
  assert.equal(status.expiresAtGym,4);
  assert.equal(status.expiresAtPhase,'battle');
  const privateView=user=>require('../private-gameplay-delivery').project(done,user);
  const offer=privateView('alice').fairyTale[0];
  assert.equal(privateView('bob').fairyTale.length,0);
  assert.ok(['Intimidate','Levitate','Synchronize'].every(n=>offer.abilities.includes(n)));
  const choice={command:'fairy-tale-transformation',key:offer.key,move:'Moonblast',ability:'Levitate',requestId:'grant'};
  assert.equal(use(done,choice,'bob').status,403);
  assert.equal(use(done,{...choice,move:'Ember'}).ok,false);
  const reward=use(done,choice);
  assert.ok(reward.ok,reward.error);
  const saved=reload(reward.game);
  assert.equal(saved.state.players[0].balance,1250);
  assert.ok(use(saved,choice).duplicate);
  assert.equal(use(saved,{...choice,requestId:'extra'}).ok,false);
  assert.equal(saved.state.pokemonRecords[0].effectBuffs.length,2);
  const forged=reload(saved.state);
  forged.pokemonRecords[0].effectBuffs[0].moveNames=['Ember'];
  assert.match(require('../referee-save-guard').snapshotConflict(saved,forged),/Transformation/);
  const restored=undo(saved);
  assert.equal(restored.state.players[0].balance,2000);
  assert.equal(fairy.view(restored,'a').key,choice.key);
  const open=undo(restored);
  assert.equal(open.state.lingeringStatuses.length,0);
  let current=open;
  while(current.undoFoundation.decisions.some(d=>d.status==='available'))current=undo(current);
  assert.ok(fairy.view(current,'a').roster);
});

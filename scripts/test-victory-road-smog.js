'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const smog=require('../victory-road-smog'),effects=require('../token-control-effects');
const roll={id:'smog-reward',gateId:'control',sliceId:'the-smog-thickens',playerId:'a',sliceAcceptedAt:'accepted'};
function fixture(){
  const buff=id=>({id,type:'levelBonus',amount:2,status:'active',duration:'permanent',label:'+2 Levels'});
  const shared=id=>({id,pokemonRecordIds:['one','two'],moveNames:['Recover'],active:true,duration:'permanent'});
  return {state:{series:'Kanto',gym:2,currentPhase:'battle-results',seriesOrder:['Kanto'],players:[{id:'a',name:'A'},
    {id:'b',name:'B',moveAccessGrants:[shared('player-grant')]}],pokemonRecords:['one','two','three'].map(id=>({id,name:'Abra',trainerId:'b',status:'Active',rosterType:'Active',buffs:['+2 Levels'],effectBuffs:[buff(id)]})),
    lingeringStatuses:[],teambuilder:{moveAccessGrantsByPlayerId:{b:[shared('team-grant')]}},
    perkSystem:{moveAccessGrantsByPlayerId:{b:[shared('perk-grant')]}},classStateByPlayerId:{b:{moveAccessGrants:[shared('class-grant')]}}}};
}
const select=(...ids)=>ids.map(pokemonId=>({pokemonId}));
test('Smog removes exact permanent development across four grant stores and reverses after reload',()=>{
  const g=fixture(),before=structuredClone(g);
  g.state.pokemonRecords[0].effectBuffs.push({id:'temp',type:'levelBonus',duration:'2 Gyms',durationGyms:2,status:'active',label:'+2 Levels'},
    {id:'protected',type:'abilityGrant',clearable:false,status:'active'});
  const initial=structuredClone(g),r=smog.apply(g,roll,select('one'),'now');assert.deepEqual(g,initial);
  assert.equal(r.state.pokemonRecords[0].effectBuffs[0].status,'removed');
  assert.equal(r.state.pokemonRecords[0].effectBuffs[1].status,'active');
  assert.equal(r.state.pokemonRecords[0].effectBuffs[2].status,'active');
  assert.deepEqual(r.state.pokemonRecords[0].buffs,['+2 Levels']);
  for(const grants of [r.state.players[1].moveAccessGrants,r.state.teambuilder.moveAccessGrantsByPlayerId.b,
    r.state.perkSystem.moveAccessGrantsByPlayerId.b,r.state.classStateByPlayerId.b.moveAccessGrants]){
    assert.deepEqual(grants[0].pokemonRecordIds,['two']);assert.equal(grants[0].active,true);
  }
  assert.deepEqual(r.state.pokemonRecords[1],before.state.pokemonRecords[1]);
  const saved=JSON.parse(JSON.stringify(r));assert.equal(smog.reason(saved.state,saved.patch),'');
  assert.deepEqual(smog.reverse(saved.state,saved.patch),initial.state);
  saved.state.pokemonRecords[0].effectBuffs[0].status='active';assert.ok(smog.reason(saved.state,saved.patch));
});
test('Exact identity, three-target cap, inactive rosters and unavailable Pokémon are enforced',()=>{
  const g=fixture();for(const choices of [select('one','one'),select('one','two','three','missing'),[{pokemonId:'one',amount:99}],select('missing')])assert.throws(()=>smog.apply(g,roll,choices,'now'));
  for(const change of [p=>p.status='Released',p=>p.rosterType='Legacy',p=>p.breederStatus={status:'active'},p=>p.dragonDenStatus={status:'active'}]){
    const copy=fixture();change(copy.state.pokemonRecords[0]);assert.throws(()=>smog.apply(copy,roll,select('one'),'now'));
  }
  g.state.pokemonRecords.push({...g.state.pokemonRecords[0]});assert.throws(()=>smog.apply(g,roll,select('one'),'now'));
  assert.deepEqual(smog.apply(fixture(),roll,[],'now').patch.smog.changes,[]);
});
test('Guardian Angel precedes Substitute; pending owner choice commits no partial effects',()=>{
  const g=fixture();effects.resolveSubstitutePlacement(g.state,{targetPokemonId:'one',actorPlayerId:'b'},{series:'Kanto',gym:2,makeId:()=> 'sub'});
  g.state.lingeringStatuses.push({id:'angel',type:'victory-road-guardian-angel',status:'active',targetPlayerId:'b',series:'Kanto',gym:1,payload:{uses:{}}});
  const before=structuredClone(g),pending=smog.apply(g,roll,select('one','two','three'),'now');
  assert.deepEqual(pending.pending,{playerId:'b',pokemonIds:['one','two','three'],count:1,optional:true});assert.deepEqual(g,before);
  const r=smog.apply(g,roll,select('one','two','three'),'now',{guardianChoices:{b:['three']}});
  assert.equal(r.state.pokemonRecords[0].effectBuffs[0].status,'active');assert.equal(r.state.pokemonRecords[1].effectBuffs[0].status,'removed');assert.equal(r.state.pokemonRecords[2].effectBuffs[0].status,'active');
  assert.equal(r.state.lingeringStatuses.find(s=>s.id==='sub').status,'consumed');
  assert.deepEqual(smog.reverse(r.state,r.patch),before.state);
});
test('Response exemptions and temporary-only targets do not consume protection',()=>{
  const g=fixture();effects.resolveSubstitutePlacement(g.state,{targetPokemonId:'one',actorPlayerId:'b'},{series:'Kanto',gym:2,makeId:()=> 'sub'});
  const excluded=smog.apply(g,roll,select('one','two'),'now',{excludedPokemonIds:['one']});
  assert.equal(excluded.state.lingeringStatuses[0].status,'active');assert.equal(excluded.state.pokemonRecords[1].effectBuffs[0].status,'removed');
  g.state.pokemonRecords[0].effectBuffs[0].durationGyms=2;for(const store of [g.state.players[1].moveAccessGrants,g.state.teambuilder.moveAccessGrantsByPlayerId.b,g.state.perkSystem.moveAccessGrantsByPlayerId.b,g.state.classStateByPlayerId.b.moveAccessGrants])store[0].temporary=true;
  const none=smog.apply(g,roll,select('one'),'now');assert.deepEqual(none.patch.smog.changes,[]);assert.equal(none.state.lingeringStatuses[0].status,'active');
});
test('Ceasefire excludes opponents but permits the acting Trainer’s Pokémon',()=>{
  const g=fixture();g.state.pokemonRecords[0].trainerId='a';g.state.modifierInstances=[{modifierId:'ceasefire',gymKey:'Kanto:G2',status:'active'}];
  assert.deepEqual(smog.candidates(g.state,'a').map(p=>p.pokemonId),['one']);
  assert.throws(()=>smog.apply(g,roll,select('two'),'now'));assert.equal(smog.apply(g,roll,select('one'),'now').state.pokemonRecords[0].effectBuffs[0].status,'removed');
});

function production(ids=['one']){
  const g=fixture();g.version=1;g.members=[{userId:'host',role:'owner'}];g.state.players[0].siteUserId='alice';g.state.players[1].siteUserId='bob';
  g.state.players.forEach(p=>{p.inventory=[];p.balance=5000;});
  g.state.phaseState={'Kanto:G2':{currentPhase:'battle-results',flowState:'victoryRoad'}};
  g.state.gymResults=[{id:'result',key:'Kanto:G2',finalizedAt:'now',placements:[{playerId:'a',rank:2},{playerId:'b',rank:1}]}];
  const ledger=require('../victory-road-ledger'),runtime=require('../victory-road-runtime');
  const draw=(pool,id)=>{const i=pool.findIndex(p=>p.id===id);assert.ok(i>=0);return (pool.slice(0,i).reduce((n,p)=>n+p.weight,0)+.001)/pool.reduce((n,p)=>n+p.weight,0);};
  const values=[draw(runtime.gatePool(2),'control'),.99];
  const started=ledger.start(g,{playerId:'a',requestId:'start',expectedVersion:1},{now:'now',random:()=>values.shift()});assert.equal(started.ok,true,started.reason);g.victoryRoad=started.ledger;
  const chosen=ledger.select(g,{playerId:'a',rollId:started.roll.id,requestId:'select',expectedVersion:1},{now:'now',eligibility:()=>true,random:()=>draw(runtime.slicePool('control',2),smog.sliceId)});assert.equal(chosen.ok,true,chosen.reason);g.victoryRoad=chosen.ledger;
  const accepted=require('../victory-road-roll-commands').execute(g,'alice',{command:'accept-spin',spinStage:'slice',playerId:'a',rollId:started.roll.id,requestId:'accept',expectedVersion:1},'now');assert.equal(accepted.ok,true,accepted.reason);
  const command={command:'claim',playerId:'a',rollId:started.roll.id,choices:select(...ids),requestId:'claim',expectedVersion:accepted.game.version};
  const result=require('../victory-road-rewards').execute(accepted.game,'alice',command,'now');assert.equal(result.ok,true,result.reason);
  assert.equal(require('../victory-road-rewards').execute(result.game,'alice',command,'again').duplicate,true);
  return result.game;
}
function respond(game,name){
  const id='owned-'+name.toLowerCase();game.state.players[1].inventory.push({id,name,type:'TOKEN',tokenDefinitionId:name.toLowerCase()});
  const priority=require('../referee-priority');
  for(let n=0;n<5;n++){
    const e=game.state.interactionEvents[0],s=priority.currentInteractionPromptStep(e),p=priority.ensureInteractionPromptPriority(e,s,game.state);
    if(p.currentPriorityPlayerId==='b'){
      const r=require('../referee-response-command').apply(game,{activityId:e.id,promptId:s.id,playerId:'b',inventoryRecordId:id,requestId:'respond-'+name,expectedVersion:game.version});
      return r;
    }
    const pass=require('../referee-pass-command').apply(game,{activityId:e.id,promptId:s.id,playerId:p.currentPriorityPlayerId,requestId:'pass-'+game.version,expectedVersion:game.version});assert.equal(pass.ok,true,pass.error);game=pass.game;
  }
  assert.fail('No response priority');
}
const passed=g=>require('./referee-response-fixture').passAll(g);
const finish=g=>require('../referee-auto-resolution').advance(passed(g),g.state.interactionEvents[0].id,'later');

for (const mode of ['primary', 'secondary', 'suppressed']) test('Unshaken Smog production protection, unaffected rival, reload and root undo ' + mode, () => {
  const g = production(['one', 'two']);
  require('./blackbelt-unshaken-fixture')(g.state, 'b', mode);
  g.state.players.push({ id: 'c', name: 'C', inventory: [], balance: 5000 });
  g.state.pokemonRecords.find(p => p.id === 'two').trainerId = 'c';
  const before = structuredClone(g.state.pokemonRecords);
  const result = finish(JSON.parse(JSON.stringify(g)));
  assert.equal(result.waiting, '', result.error);
  const saved = JSON.parse(JSON.stringify(result.game));
  assert.equal(saved.state.pokemonRecords[0].effectBuffs[0].status, mode === 'suppressed' ? 'removed' : 'active');
  assert.equal(saved.state.pokemonRecords[1].effectBuffs[0].status, 'removed');
  assert.equal(saved.victoryRoad.rolls[0].rewardStatus, 'completed');
  const undo = require('../referee-resolution-undo'), decision = saved.undoFoundation.decisions.at(-1);
  assert.equal(undo.reason(saved, decision), '');
  undo.reverse(saved, decision);
  assert.deepEqual(saved.state.pokemonRecords, before);
});

for (const mode of ['primary', 'secondary', 'suppressed']) test('Unshaken protects player-directed Event Clear Smog with source correction ' + mode, () => {
  const g = fixture();
  require('./blackbelt-unshaken-fixture')(g.state, 'b', mode);
  const row = { id: 'unshaken-event', eventId: 'clear-smog', series: 'Kanto', gym: 2, timing: 'gym-opening', status: 'scheduled' };
  g.gymEventEngine = { procedures: [row] };
  const before = structuredClone(g.state), api = require('../event-clear-smog');
  api.act(g, row, { command: 'smog-lock', playerId: 'a', targetId: 'one' }, 'now');
  api.act(g, g.gymEventEngine.procedures[0], { command: 'smog-lock', playerId: 'b', targetId: null }, 'now');
  const saved = JSON.parse(JSON.stringify(g));
  assert.equal(saved.gymEventEngine.procedures[0].status, 'completed');
  assert.equal(saved.state.pokemonRecords[0].effectBuffs[0].status, mode === 'suppressed' ? 'removed' : 'active');
  api.correct(saved, saved.gymEventEngine.procedures[0]);
  assert.deepEqual(saved.state, before);
});

test('Unshaken is not a self-directed or source-less buff-removal exemption', () => {
  for (const actor of ['b', '']) {
    const g = fixture(); require('./blackbelt-unshaken-fixture')(g.state, 'b');
    const before = structuredClone(g.state);
    const result = smog.resolveTargets(g, ['one'], 'non-rival', () => actor, actor, {}, 'now', {});
    assert.equal(result.state.pokemonRecords[0].effectBuffs[0].status, 'removed');
    assert.deepEqual(smog.reverse(result.state, result.patch), before);
  }
});
test('Production reward commits targets without removal; personal Immunity, reload and root undo remain authoritative',()=>{
  const g=production(['one','two']);assert.equal(g.state.pokemonRecords[0].effectBuffs[0].status,'active');
  const r=respond(g,'Immunity');assert.equal(r.ok,true,r.error);
  const done=finish(r.game);assert.equal(done.waiting,'',done.error);
  assert.ok(done.game.state.pokemonRecords.every(p=>p.effectBuffs[0].status==='active'));
  const saved=JSON.parse(JSON.stringify(done.game)),undo=require('../referee-resolution-undo'),d=saved.undoFoundation.decisions.at(-1);
  assert.equal(undo.reason(saved,d),'');undo.reverse(saved,d);assert.equal(saved.victoryRoad.rolls[0].rewardStatus,'pending');
});
for(const immunity of [false,true])test('Insurance Fraud on two Smog targets with Immunity '+immunity,()=>{
  const g=production(['one','two']);
  g.state.players[1].perks=['Insurance Fraud'];
  const result=finish(immunity?respond(g,'Immunity').game:g);
  assert.equal(result.waiting,'',result.error);
  const saved=JSON.parse(JSON.stringify(result.game));
  assert.equal(saved.state.players[1].balance,immunity?5000:8000);
  const undo=require('../referee-resolution-undo'),decision=saved.undoFoundation.decisions.at(-1);
  assert.equal(undo.reason(saved,decision),'');
  undo.reverse(saved,decision);
  assert.equal(saved.state.players[1].balance,5000);
  assert.ok(!saved.state.moneyLedger?.some(row=>row.sourceType==='insurance-fraud'&&!row.undone));
});
test('Single-target Smokescreen redirects exactly once; multi-target Smog rejects it before spending',t=>{
  t.mock.method(require('node:crypto'),'randomInt',()=>0);
  let g=production(['one']);g.state.pokemonRecords.push({id:'other-owner',trainerId:'a',name:'Mew',status:'Active',rosterType:'Active',effectBuffs:[{id:'own-buff',status:'active',duration:'permanent',type:'levelBonus'}]});
  const r=respond(g,'Smokescreen');assert.equal(r.ok,true,r.error);g=passed(r.game);
  const e=g.state.interactionEvents[0],resolved=require('../referee-response-resolution').apply(g,{activityId:e.id,promptId:r.response.promptStepId,playerId:'b',targetPokemonId:'other-owner',requestId:'redirect',expectedVersion:g.version});assert.equal(resolved.ok,true,resolved.error);
  g=JSON.parse(JSON.stringify(resolved.game));const priority=require('../referee-priority');assert.equal(priority.ensureInteractionPromptPriority(g.state.interactionEvents[0],priority.currentInteractionPromptStep(g.state.interactionEvents[0]),g.state).complete,true);
  const done=require('../referee-auto-resolution').advance(g,e.id,'done');assert.equal(done.waiting,'',done.error);
  assert.equal(done.game.state.pokemonRecords[0].effectBuffs[0].status,'active');assert.equal(done.game.state.pokemonRecords.at(-1).effectBuffs[0].status,'removed');
  const multi=production(['one','two']),rejected=respond(multi,'Smokescreen');assert.equal(rejected.ok,false);assert.ok(multi.state.players[1].inventory.some(i=>i.name==='Smokescreen'));
});
test('Guardian owner choice resolves through its existing authenticated command without repeating responses',()=>{
  let g=production(['one','two']);g.state.lingeringStatuses.push({id:'angel',type:'victory-road-guardian-angel',status:'active',targetPlayerId:'b',series:'Kanto',gym:1,payload:{uses:{}}});
  const pending=finish(g);assert.equal(pending.waiting,'insurance');g=pending.game;
  assert.equal(g.state.pokemonRecords[0].effectBuffs[0].status,'active');
  const command={activityId:g.state.interactionEvents[0].id,playerId:'b',pokemonIds:['two'],requestId:'guardian',expectedVersion:g.version};
  assert.equal(require('../guardian-choice').execute(g,'alice',command).ok,false);
  const chosen=require('../guardian-choice').execute(g,'bob',command);assert.equal(chosen.ok,true,chosen.error);
  assert.equal(chosen.game.state.pokemonRecords[0].effectBuffs[0].status,'removed');assert.equal(chosen.game.state.pokemonRecords[1].effectBuffs[0].status,'active');
  assert.equal(require('../guardian-choice').execute(chosen.game,'bob',command).duplicate,true);
});
test('Teleport defers only its exact Smog targets and returns without another response window',()=>{
  let g=production(['one']);const response=respond(g,'Teleport');assert.equal(response.ok,true,response.error);
  const done=finish(response.game);assert.equal(done.waiting,'',done.error);g=done.game;
  assert.equal(g.state.pokemonRecords[0].effectBuffs[0].status,'active');
  g.state.gym=3;g.state.phaseState={'Kanto:G3':{currentPhase:'battle-results'}};
  require('../referee-teleport').settle(g,{log:[]},'return');const e=g.state.interactionEvents.find(e=>e.payload?.delayedSmogReturn);assert.ok(e);assert.equal(e.payload.responsesAllowed,false);
  const returned=require('../referee-auto-resolution').advance(g,e.id,'returned');assert.equal(returned.waiting,'',returned.error);
  assert.equal(returned.game.state.pokemonRecords[0].effectBuffs[0].status,'removed');assert.equal(returned.game.state.delayedEffects[0].status,'resolved');
});

test('Best Friend survives Event Clear Smog and preserves exact development through correction',()=>{
 const g=fixture();Object.assign(g.state.players[1],{trainerClass:'Veteran',trainerClassInstanceId:'v'});Object.assign(g.state.classStateByPlayerId.b,{className:'Veteran',instanceId:'v',bestFriendPokemonId:'one'});
 const row={id:'event-smog',eventId:'clear-smog',series:'Kanto',gym:2,timing:'gym-opening',status:'scheduled'};g.gymEventEngine={procedures:[row]};const before=structuredClone(g.state),api=require('../event-clear-smog');
 api.act(g,row,{command:'smog-lock',playerId:'a',targetId:'one'},'now');api.act(g,g.gymEventEngine.procedures[0],{command:'smog-lock',playerId:'b',targetId:null},'now');
 const saved=JSON.parse(JSON.stringify(g));assert.equal(saved.gymEventEngine.procedures[0].status,'completed');assert.deepEqual(saved.state.pokemonRecords,before.pokemonRecords);assert.deepEqual(saved.state.players,before.players);
 api.correct(saved,saved.gymEventEngine.procedures[0]);assert.deepEqual(saved.state.pokemonRecords,before.pokemonRecords);
});

for(const delayed of [false,true])for(const protect of [false,true])for(const secondary of [false,true])test('Smog Presence preserves exact development and grants with reload, retry and undo '+delayed+' '+protect+' '+(secondary?'secondary':'primary'),()=>{
 let g=production(['one','two']);if(delayed){g=finish(respond(g,'Teleport').game).game;g.state.gym=3;g.state.phaseState={'Kanto:G3':{currentPhase:'battle-results'}};require('../referee-teleport').settle(g,{log:[]},'return');}
 const kind=secondary?'Sage':'Ace Trainer';
 Object.assign(g.state.players[1],{trainerClass:kind,trainerClassInstanceId:'owned'});Object.assign(g.state.classStateByPlayerId.b,{className:kind,instanceId:'owned'});
 const record=state=>secondary?state.doubleMajor.byPlayerId.b:state.classStateByPlayerId.b;
 if(secondary)require('./double-major-test-fixture')(g.state,'b','Ace Trainer');
 Object.assign(record(g.state),{presence:2,presenceGymKey:'Kanto:G'+g.state.gym});
 const before=structuredClone(g),e=g.state.interactionEvents.find(e=>e.status==='open');const pending=require('../referee-auto-resolution').advance(passed(g),e.id,'pending');const staged=pending.game,event=staged.state.interactionEvents.find(row=>row.id===e.id&&row.status==='open');assert.ok(event.payload.presencePending);assert.deepEqual(g,before);assert.deepEqual(staged.state.pokemonRecords,g.state.pokemonRecords);assert.deepEqual(staged.state.players,g.state.players);
 const api=require('../class-presence-choice'),body={playerId:'b',activityId:event.id,protect,pokemonIds:protect?['one']:[],requestId:'presence',expectedVersion:staged.version};assert.equal(api.execute(staged,'host',body).status,403);const r=api.execute(JSON.parse(JSON.stringify(staged)),'bob',body,'chosen');assert.equal(r.ok,true,r.error);assert.equal(api.execute(r.game,'bob',body).duplicate,true);assert.equal(record(r.game.state).presence,protect?1:2);assert.equal(r.game.state.pokemonRecords[0].effectBuffs[0].status,protect?'active':'removed');assert.equal(r.game.state.pokemonRecords[1].effectBuffs[0].status,'removed');
 for(const grants of [r.game.state.players[1].moveAccessGrants,r.game.state.teambuilder.moveAccessGrantsByPlayerId.b,r.game.state.perkSystem.moveAccessGrantsByPlayerId.b,r.game.state.classStateByPlayerId.b.moveAccessGrants])assert.equal(grants.some(x=>x.active!==false&&x.pokemonRecordIds.includes('one')),protect);
 const saved=JSON.parse(JSON.stringify(r.game)),u=require('../referee-resolution-undo'),d=saved.undoFoundation.decisions.at(-1);assert.equal(u.reason(saved,d),'');u.reverse(saved,d);assert.deepEqual(saved.state.pokemonRecords,staged.state.pokemonRecords);assert.deepEqual(saved.state.classStateByPlayerId,staged.state.classStateByPlayerId);assert.deepEqual(saved.state.doubleMajor,staged.state.doubleMajor);assert.deepEqual(saved.state.players,staged.state.players);
});

for(const originalIds of [['one'],['one','two']])test('Rookie redirects one of '+originalIds.length+' Smog reward targets across owners and preserves the roll on undo',()=>{
  const game=production(originalIds),state=game.state,event=state.interactionEvents[0];
  Object.assign(state.players[1],{trainerClass:'Youngster',trainerClassInstanceId:'young'});
  Object.assign(state.classStateByPlayerId.b,{className:'Youngster',instanceId:'young'});
  state.players.push({id:'c',name:'C',inventory:[]});
  for(const player of state.players)player.seriesPerformance=[{label:state.series,sagaPoints:player.id==='a'?9:1}];
  state.pokemonRecords[2].trainerId='c';
  state.pokemonRecords.push({...structuredClone(state.pokemonRecords[2]),id:'leader',trainerId:'a'});
  const rookie=require('../class-rookie-response'),offer=rookie.offer(game,event,'b');
  assert.ok(offer);
  assert.deepEqual(offer.originals.map(slot=>slot.id),originalIds);
  assert.ok(!offer.options.some(option=>option.id==='leader'));
  const input={playerId:'b',activityId:event.id,promptId:offer.promptId,classAbility:'rookie-interference',originalId:'one',replacementId:'three',requestId:'rookie',expectedVersion:game.version};
  const declared=require('../referee-response-command').apply(game,input);
  assert.ok(declared.ok,declared.error);
  const ready=passed(declared.game);
  const redirected=require('../referee-response-resolution').apply(ready,{...input,promptId:declared.response.promptStepId,requestId:'redirect',expectedVersion:ready.version});
  assert.ok(redirected.ok,redirected.error);
  const reloaded=JSON.parse(JSON.stringify(redirected.game)),root=reloaded.state.interactionEvents[0];
  const hostile=require('../victory-road-hostile-response');
  assert.deepEqual(hostile.ownTargets(reloaded,root,'c'),['three']);
  assert.deepEqual(hostile.ownTargets(reloaded,root,'b'),originalIds.slice(1));
  assert.deepEqual(root.payload.rewardCommitment.choices,select(...originalIds));
  const result=finish(reloaded);assert.equal(result.waiting,'',result.error);
  const saved=result.game;
  assert.deepEqual(saved.state.pokemonRecords.map(p=>p.effectBuffs[0].status),['active',originalIds.length===2?'removed':'active','removed','active']);
  const undo=require('../referee-resolution-undo'),decision=saved.undoFoundation.decisions.at(-1);
  assert.equal(undo.reason(saved,decision),'');undo.reverse(saved,decision);
  assert.deepEqual(saved.state.pokemonRecords,reloaded.state.pokemonRecords);
  assert.equal(saved.victoryRoad.rolls[0].rewardStatus,'pending');
});

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fixture = require('./emergency-escape-fixture');
const {passAll} = require('./referee-response-fixture');
const {startTemporaryServer,stopTemporaryServer} = require('./token-controller-test-fixture');
const {seed} = require('./class-d-payout-fixture');
const command = require('../referee-response-command');
const response = require('../referee-response-resolution');
const root = require('../referee-resolution-command');
const priority = require('../referee-priority');
const undo = require('../referee-resolution-undo');
const escape = require('../class-emergency-escape');
const hexproof = require('../class-hexproof-breaker');
const now = '2026-12-13T15:00:00.000Z';
const input = (game, token = 'immunity') => ({activityId:'root',promptId:'event:root',playerId:'b',
  requestId:'buy-'+token,paymentSource:'emergency-escape-'+token,expectedVersion:game.version});
const settle = (g, r) => response.apply(g,{activityId:'root',promptId:r.promptStepId,playerId:'b',
  requestId:'resolve-'+r.id,expectedVersion:g.version},now);

test('discounted Teleport uses the ordinary delay and pays no bag Token', () => {
  const game = fixture();
  assert.deepEqual(escape.options(game,['b']).map(row=>[row.tokenName,row.price]),[['Immunity',4500],['Teleport',1750]]);
  assert.deepEqual(escape.options(game,['c']),[]);
  const order = input(game,'teleport'), opened = command.apply(game,order,now);
  assert.ok(opened.ok,opened.error);
  assert.equal(opened.game.state.players[1].balance,8250);
  assert.deepEqual(opened.game.state.players[1].inventory,game.state.players[1].inventory);
  assert.equal(command.apply(opened.game,order,now).duplicate,true);
  const ready = passAll(opened.game), done = settle(ready,opened.response);
  assert.ok(done.ok,done.error);
  assert.equal(done.game.state.delayedEffects[0].status,'pending');
  assert.equal(done.game.state.tokenConsumptions.find(row=>row.id==='spent-root').status,'consumed');
  assert.deepEqual(hexproof.activeMarks(done.game.state,'a'),[]);
  const decision = done.game.undoFoundation.decisions.at(-1);
  assert.equal(undo.reason(done.game,decision),'');
  undo.reverse(done.game,decision);
  assert.equal(done.game.state.delayedEffects?.length || 0,0);
  assert.equal(done.game.state.players[1].balance,8250);
});

test('payment binds exact Class access, price and separate Payday', () => {
  const game = fixture();
  const order = input(game);
  require('../token-control-effects').resolvePayday(game.state,{actorPlayerId:'a',targetPlayerId:'a',sourceEffectId:'fee'},
    {series:'Kanto',gym:1});
  game.state.players[1].balance = 5499;
  assert.match(command.apply(game,order,now).error,/\$5,500/);
  game.state.players[1].balance = 10000;
  const bought = command.apply(game,order,now);
  assert.ok(bought.ok,bought.error);
  assert.equal(bought.game.state.players[1].balance,4500);
  assert.equal(bought.game.state.players[0].balance,11000);
  const tampered = passAll(bought.game);
  tampered.state.moneyLedger.find(row=>row.sourceType===order.paymentSource).amount=-1;
  assert.match(settle(tampered,bought.response).error,/exact Emergency Escape purchase/);
  game.state.lingeringStatuses.push({type:'cold-wave-suppression',status:'active',series:'Kanto',gym:1,targetPlayerId:'b',
    payload:{suppressedSystem:'class',suppressedClassInstanceId:'mystic-instance'}});
  assert.deepEqual(escape.options(game,['b']),[]);
  assert.match(command.apply(game,order,now).error,/active Mystic/);
});

test('Substitute marks an exact instance; an affected teammate prevents the Curse refund', () => {
  const game = fixture(), s = game.state;
  s.pokemonRecords.push({...s.pokemonRecords[0],id:'same-species'});
  require('../token-control-effects').resolveSubstitutePlacement(s,{targetPokemonId:'abra'},{series:'Kanto',gym:1,now});
  const ready = passAll(game);
  const resolved = root.apply(ready,{activityId:'root',promptId:'event:root',playerId:'a',requestId:'sub-case',expectedVersion:ready.version},now);
  assert.ok(resolved.ok,resolved.error);
  const after = resolved.game, state = after.state;
  const marks = hexproof.activeMarks(state,'a');
  assert.deepEqual(marks.map(row=>row.targetPokemonId),['abra']);
  assert.equal(marks[0].payload.checkFinalParty,true);
  assert.equal(state.tokenConsumptions.find(row=>row.id==='spent-root').status,'consumed');
  const gymId = 'Kanto:G1';
  state.phaseState[gymId] = {battlePhase:{substep:'rivalBattles'}};
  state.battleTeams = {[gymId]:{b:{locked:true,lockedSlots:[{pokemonRecordId:'same-species'}]}}};
  assert.deepEqual(hexproof.settlePending(after,now),[]);
  assert.equal(state.players[0].inventory.some(row=>row.id==='item-root'),false);
  const swapped = structuredClone(after);
  swapped.state.battleTeams[gymId].b.lockedSlots = [{pokemonRecordId:'abra'}];
  const report = hexproof.escaped(after,swapped,{id:'swap'},now);
  assert.equal(report[0].refundedTokenId,'item-root');
  assert.equal(swapped.state.players[0].inventory.find(row=>row.id==='item-root').customMetadata,'must not copy');
  assert.deepEqual(hexproof.activeMarks(swapped.state,'a').map(row=>row.targetPokemonId).sort(),['abra','same-species']);
  swapped.state.players[0].trainerClassInstanceId='later-class';
  assert.deepEqual(hexproof.activeMarks(swapped.state,'a'),[]);
});

function resolvedCurse() {
  const ready = passAll(fixture());
  const resolved = root.apply(ready,{activityId:'root',promptId:'event:root',playerId:'a',requestId:'prior-curse',expectedVersion:ready.version},now);
  assert.ok(resolved.ok,resolved.error);
  return resolved.game;
}

test('the authoritative Parting Shot swap and inverse move the exact Curse refund and mark together', () => {
  const game = resolvedCurse(), s = game.state, gymId = 'Kanto:G1';
  s.currentPhase = 'battle';
  s.phaseState[gymId] = {currentPhase:'battle',battlePhase:{substep:'teamPreview'}};
  s.pokemonRecords.push({id:'incoming',name:'Rattata',trainerId:'b',status:'Active',rosterType:'Active'});
  s.players[1].badgePoints = 2;
  s.battleTeams = {[gymId]:{b:{locked:true,lockedSlots:[{pokemonRecordId:'abra',selectedBattleSpecies:'Abra',
    assignedBadgePoints:1,setSnapshot:{ability:'Synchronize',moves:['Teleport']}}]}}};
  game.serverLockedTeams = {[gymId]:['b']};
  const shot = fixture().state.interactionEvents[0];
  Object.assign(shot,{id:'shot',actorPlayerId:'b',title:'Parting Shot',phase:'battle'});
  shot.payload = {tokenId:'parting-shot',effectContractId:'parting-shot',tokenName:'Parting Shot',targetPokemonIds:['abra','incoming'],
    declarationStage:'confirmed',responsesAllowed:true,consumedTokenId:'item-shot',consumptionRecordId:'spent-shot'};
  shot.promptResolutions = {};
  s.interactionEvents.unshift(shot);
  s.liveTable.currentPendingEventId = shot.id;
  s.tokenConsumptions.unshift({id:'spent-shot',playerId:'b',tokenId:'item-shot',tokenDefinitionId:'parting-shot',
    status:'consumed',source:'provisional-declaration-confirmation',linkedEventId:shot.id,
    inventoryItem:{id:'item-shot',name:'Parting Shot',type:'TOKEN',tokenDefinitionId:'parting-shot'}});
  game.privateGameplayRecords = [{kind:'parting-shot-preparation', sourceEffectId:shot.id, recipientPlayerId:'b',gymId,
    input:{playerId:'b',outgoingPokemonId:'abra',incomingPokemonId:'incoming'},baseTeam:structuredClone(s.battleTeams[gymId].b),
    incomingSet:{selectedBattleSpecies:'Rattata',ability:'Run Away',moves:['Tackle']}}];
  const ready = passAll(game);
  const resolved = root.apply(ready,{activityId:'shot',promptId:'event:shot',playerId:'b',requestId:'swap',expectedVersion:ready.version},now);
  assert.ok(resolved.ok,resolved.error);
  const saved = resolved.game;
  assert.equal(saved.state.battleTeams[gymId].b.lockedSlots[0].pokemonRecordId,'incoming');
  assert.equal(saved.state.players[0].inventory.filter(row=>row.id==='item-root').length,1);
  assert.deepEqual(hexproof.activeMarks(saved.state,'a').map(row=>row.targetPokemonId),['abra']);
  const decision = saved.undoFoundation.decisions.at(-1);
  assert.equal(undo.reason(saved,decision),'');
  undo.reverse(saved,decision);
  assert.equal(saved.state.battleTeams[gymId].b.lockedSlots[0].pokemonRecordId,'abra');
  assert.deepEqual(hexproof.activeMarks(saved.state,'a'),[]);
  assert.equal(saved.state.players[0].inventory.some(row=>row.id==='item-root'),false);
});

test('Center cleansing marks the Pokémon and returns the Curse with the treatment inverse', () => {
  const game = resolvedCurse(), s = game.state;
  const status = s.lingeringStatuses.find(row=>row.isCurse), session = {id:'visit',actionVisitId:'action'};
  s.pokemonCenterSessions = [session];
  const center = require('../pokemon-center-treatment');
  center.treat(game,s.players[1],session,{requestId:'cleanse',treatmentType:'curse',targetId:'lingering::'+status.id},now);
  assert.equal(status.status,'removed');
  assert.equal(s.players[0].inventory.some(row=>row.id==='item-root'),true);
  assert.deepEqual(hexproof.activeMarks(s,'a').map(row=>row.targetPokemonId),['abra']);
  const decision = game.undoFoundation.decisions.at(-1);
  assert.equal(center.reason(game,decision),'');
  center.reverse(game,decision);
  assert.equal(s.lingeringStatuses.find(row=>row.id===status.id).status,'active');
  assert.deepEqual(hexproof.activeMarks(s,'a'),[]);
  assert.equal(s.players[0].inventory.some(row=>row.id==='item-root'),false);
});

test('the final Party check settles a recorded Free Agent swap and undoes the exact refund', () => {
  const game = resolvedCurse(), s = game.state, gymId = 'Kanto:G1';
  const finalParty = require('../class-final-party-rewards');
  const slot = (pokemonRecordId,selectedBattleSpecies) => ({pokemonRecordId,selectedBattleSpecies});
  s.currentPhase = 'battle';
  s.phaseState[gymId] = {currentPhase:'battle',flowState:'teamPreview',battlePhase:{
    substep:'teamPreview',teamPreviewRevealedAt:now,formatSelectionPhase:'free-agent'}};
  s.battleTeams = {[gymId]:{a:{locked:true,lockedSlots:[slot('other','Mew')]},b:{locked:true,lockedSlots:[slot('abra','Abra')]}}};
  const record = {stage:'free-agent'};
  hexproof.recordFormatSwap(game,record,'b','abra');
  s.battleTeams[gymId].b.lockedSlots = [slot('replacement','Rattata')];
  s.pokemonRecords.push({id:'replacement',trainerId:'b',name:'Rattata',status:'Active',rosterType:'Active'});
  record.stage = s.phaseState[gymId].battlePhase.formatSelectionPhase = 'completed';
  game.formatTeamLedger = {[gymId]:record};
  game.battlePreparationReceipts = [{gymId, broughtPokemonByPlayer:require('../completed-battle-targets').capturePreview(s,gymId)}];
  const next = structuredClone(game), phase = next.state.phaseState[gymId];
  phase.flowState = phase.battlePhase.substep = 'rivalBattles';
  assert.equal(finalParty.settle(game,next,now,{host:true}),true);
  assert.equal(next.state.players[0].inventory.some(row=>row.id==='item-root'),true);
  assert.deepEqual(hexproof.activeMarks(next.state,'a').map(mark=>mark.targetPokemonId),['abra']);
  const decision = next.undoFoundation.decisions.at(-1);
  assert.equal(finalParty.reason(next,decision),'');
  finalParty.reverse(next,decision);
  assert.equal(next.state.players[0].inventory.some(row=>row.id==='item-root'),false);
  assert.deepEqual(hexproof.activeMarks(next.state,'a'),[]);
  assert.equal(next.state.phaseState[gymId].flowState,'teamPreview');
});

test('production paid Immunity and exact Hexproof refund survive reload and undo together',async()=>{
  const server=await startTemporaryServer('emergency-escape-http');
  try {
    const {request,base,host,owner,other,read,write}=await seed(server,'emergency-escape-http');
    const pending=fixture(), saved=read(), accounts={a:host,b:owner,c:other};
    Object.assign(saved,{state:pending.state,activity:pending.activity,refereeDeclarationReceipts:pending.refereeDeclarationReceipts});
    for(const p of saved.state.players)p.siteUserId=accounts[p.id].body.user.id;
    write(saved);
    async function post(route,data,account,status=200){
      const r=await request(base+route,data,account.cookie);
      assert.equal(r.status,status,JSON.stringify(r.body));return r.body;
    }
    const load = account => request(base+'/state',undefined,account.cookie);
    assert.deepEqual((await load(other)).body.privateGameplay.emergencyEscapeOptions,[]);
    assert.equal((await load(owner)).body.privateGameplay.emergencyEscapeOptions[0].price,4500);
    const order=input(read());
    await post('/referee/respond',order,other,403);
    const opened=await post('/referee/respond',order,owner);
    const purchaseId=read().undoFoundation.decisions.at(-1).id;
    assert.equal((await post('/referee/respond',order,owner)).duplicate,true);
    async function passResponses(label) {
      for(let index=0;index<10;index++){
        const current=read(), a=current.state.interactionEvents[0], step=priority.currentInteractionPromptStep(a);
        const turn=priority.ensureInteractionPromptPriority(a,step,current.state);
        if(turn.complete)return;
        await post('/referee/pass',{activityId:a.id,promptId:step.id,playerId:turn.currentPriorityPlayerId,
          requestId:`pass-${label}-${index}`,expectedVersion:current.version},accounts[turn.currentPriorityPlayerId]);
      }
      assert.fail('The Referee response chain did not finish.');
    }
    await passResponses('immunity');
    const resolveInput={activityId:'root',promptId:opened.response.promptStepId,playerId:'b',requestId:'resolution',expectedVersion:read().version};
    await post('/referee/resolve-response',resolveInput,owner);
    assert.equal((await post('/referee/resolve-response',resolveInput,owner)).duplicate,true);
    const live=(await load(owner)).body.state;
    assert.equal(live.players[1].balance,5500);
    assert.equal(live.players[1].inventory.some(row=>row.id===opened.response.tokenId),false);
    assert.equal(live.players[0].inventory.filter(row=>row.id==='item-root').length,1);
    assert.deepEqual(hexproof.activeMarks(read().state,'a').map(row=>row.targetPokemonId),['abra']);
    const forged=(await load(host)).body.state;
    forged.lingeringStatuses.find(row=>row.type==='class-cursed-mark').targetPokemonId='other';
    assert.equal((await request(base+'/state',{expectedVersion:read().version,state:forged},host.cookie,'PUT')).status,409);
    const decisions=read().undoFoundation.decisions;
    const reverse=decisionId=>post('/undo',{command:'undo',decisionId,requestId:'undo-'+decisionId,expectedVersion:read().version},host);
    await reverse(decisions.at(-1).id);
    assert.equal(read().state.players[1].balance,5500);
    assert.deepEqual(hexproof.activeMarks(read().state,'a'),[]);
    assert.equal(read().state.players[0].inventory.some(row=>row.id==='item-root'),false);
    for(const d of decisions.slice(decisions.findIndex(row=>row.id===purchaseId)+1,-1).reverse()) await reverse(d.id);
    await reverse(purchaseId);
    assert.equal(read().state.players[1].balance,10000);
    const teleport=await post('/referee/respond',input(read(),'teleport'),owner);
    await passResponses('teleport');
    await post('/referee/resolve-response',{activityId:'root',promptId:teleport.response.promptStepId,playerId:'b',
      requestId:'resolve-paid-teleport',expectedVersion:read().version},owner);
    assert.equal(read().state.delayedEffects[0].status,'pending');
    assert.equal((await load(owner)).body.state.players[1].balance,8250);
    assert.equal(read().state.players[0].inventory.some(row=>row.id==='item-root'),false);
  }finally{await stopTemporaryServer(server);}
});

'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { seed, gymKey } = require('./class-d-payout-fixture');
const { startTemporaryServer, stopTemporaryServer } = require('./token-controller-test-fixture');
const { passAll } = require('./referee-response-fixture');
const seal = require('../class-venom-seal');
const validation = require('../team-build-validation');
const priority = require('../referee-priority');
const roots = require('../referee-resolution-command');
const now = '2026-12-12T19:00:00.000Z';
const setup = require('./venom-seal-fixture');

test('Venom Seal eligibility uses the active Ninja source and closes at the first Team Lock', () => {
  const { state } = setup();
  assert.equal(seal.eligibility(state, 'ninja').source.className, 'Ninja');
  assert.match(seal.eligibility(state, 'aroma').reason, /active Ninja/);
  state.lingeringStatuses.push({ id:'cold', type:'cold-wave-suppression', status:'active', series:state.series, gym:state.gym,
    targetPlayerId:'ninja', payload:{suppressedSystem:'class',suppressedClassInstanceId:state.players[0].trainerClassInstanceId} });
  assert.match(seal.eligibility(state, 'ninja').reason, /active Ninja/);
  state.lingeringStatuses = [];
  state.battleTeams[gymKey] = { third: { locked: true } };
  assert.match(seal.eligibility(state, 'ninja').reason, /before any Trainer locks/);
  state.battleTeams = {};
  state.phaseState[gymKey].battlePhase.substep = 'teamSubmissionLock';
  assert.match(seal.eligibility(state, 'ninja').reason, /during Team Building/);
});

test('a committed Venom Seal covers both Battle Types for its Gym and cannot be used twice by its Trainer', () => {
  const { state } = setup();
  assert.ok(seal.types.includes('Grass'));
  state.venomSeals = [{ id:'seal', gymKey, playerId:'ninja', type:'Grass' }];
  const issues = pokemonTypes => validation.partyModifierIssues(new Set(), [{ slot:{}, index:0, name:'Test Pokémon' }], null,
    { state, speciesTypes:() => pokemonTypes });
  assert.match(issues(['Grass', 'Poison'])[0].message, /Grass-type/);
  assert.match(issues(['Poison', 'Grass'])[0].message, /Grass-type/);
  assert.deepEqual(issues(['Rock', 'Poison']), []);
  assert.match(seal.eligibility(state, 'ninja').reason, /already used/);
  state.gym++;
  assert.deepEqual(issues(['Poison', 'Grass']), []);
});

for (const answer of ['pass', 'immunity', 'teleport']) {
  test('Venom Seal Root and ordered correction with ' + answer, () => {
    const game = setup(), state = game.state;
    game.members = [{ userId:'host', role:'owner' }, { userId:'owner', role:'player' }];
    state.players[0].siteUserId = 'owner';
    state.players[1].inventory = [
      { id:'mask', name:'Smokescreen', type:'TOKEN', tokenDefinitionId:'smokescreen' },
      { id:'answer', name:answer, type:'TOKEN', tokenDefinitionId:answer }
    ];
    Object.assign(state.players[1], { trainerClass:'Ace Trainer', trainerClassInstanceId:'ace' });
    state.classStateByPlayerId.aroma={ className:'Ace Trainer', instanceId:'ace', presence:2, presenceGymKey:gymKey };
    const input={ playerId:'ninja', type:'Poison', requestId:'declare', expectedVersion:game.version };
    const opened=seal.execute(game,'owner',input,now);
    assert.ok(opened.ok,opened.error);
    let current=opened.game, event=current.state.interactionEvents[0];
    assert.equal(current.state.venomSeals,undefined);
    assert.equal(seal.execute(current,'owner',input).duplicate,true);
    assert.equal(seal.options(current,'ninja'),null);
    const resolve=(g,e)=>roots.apply(g,{activityId:e.id,promptId:'event:'+e.id,playerId:'ninja',
      requestId:'resolve',expectedVersion:g.version},now);
    assert.equal(resolve(current,event).status,409);
    const response=require('../referee-response-command'), respond=inventoryRecordId=>response.apply(current,{
      activityId:event.id,promptId:'event:'+event.id,playerId:'aroma',requestId:'response',inventoryRecordId,expectedVersion:current.version},now);
    assert.match(respond('mask').error,/league-wide/);
    if(answer!=='pass'){
      const sent=respond('answer');
      assert.ok(sent.ok,sent.error);
      current=passAll(sent.game);
      const step=priority.currentInteractionPromptStep(current.state.interactionEvents[0]);
      const reacted=require('../referee-response-resolution').apply(current,{ activityId:event.id,promptId:step.id,
        playerId:'aroma',requestId:'answer',expectedVersion:current.version },now);
      assert.ok(reacted.ok,reacted.error);
      current=reacted.game;
      if(answer==='immunity'){
        assert.equal(current.state.interactionEvents[0].resolution,'negated');
        assert.equal(current.state.venomSeals,undefined);
        assert.equal(seal.options(current,'ninja'),null);
        assert.equal(current.state.classStateByPlayerId.aroma.presence,2);
        return;
      }
      assert.equal(current.state.delayedEffects[0].dueAt.substep,'teamPreparation');
      current.state.gym=4;
      current.state.phaseState['Kanto:G4']={currentPhase:'battle',battlePhase:{substep:'teamPreparation'}};
      require('../referee-teleport').settle(current,{ log:[],statuses:[] },now);
      event=current.state.interactionEvents.find(row=>row.payload.teleportReturn);
      assert.ok(event);
    }
    const result=resolve(passAll(current),event);
    assert.ok(result.ok,result.error);
    current=JSON.parse(JSON.stringify(result.game));
    assert.equal(current.state.venomSeals[0].type,'Poison');
    assert.equal(current.state.venomSeals[0].gymKey,answer==='teleport'?'Kanto:G4':gymKey);
    if(answer==='teleport')assert.ok(seal.options(current,'ninja'),'The original use belongs to the preceding Gym');
    assert.equal(current.state.classStateByPlayerId.aroma.presence,2);
    const undo=require('../referee-resolution-undo'),decision=current.undoFoundation.decisions.at(-1);
    assert.equal(undo.reason(current,decision),'');
    undo.reverse(current,decision);
    assert.equal(current.state.venomSeals,undefined);
  });
}

test('production Venom Seal gates Team Lock, survives reload, and corrects the saved declaration and rule', async () => {
  const server = await startTemporaryServer('venom-seal-http');
  try {
    const { request, base, host, owner, other, read, write } = await seed(server,'venom-seal-http');
    const initial=setup(read());
    initial.state.players[2].siteUserId=host.body.user.id;
    initial.state.pokemonRecords.find(row=>row.id==='a-1').name='Bulbasaur';
    initial.state.pokemonRecords.find(row=>row.id==='a-1').currentSpecies='Bulbasaur';
    write(initial);
    await request(base+'/state',undefined,owner.cookie);
    const accounts={ninja:owner,aroma:other,third:host};
    const post = async (path, data, account, status=200) => {
      const response = await request(base+path,data,account.cookie);
      assert.equal(response.status,status,JSON.stringify(response.body));
      return response.body;
    };
    const choose = current => ({ command:'venom-seal', playerId:'ninja', type:'Poison', requestId:'declare', expectedVersion:current.version });
    const lock = (playerId, status) => post('/player-teams',{ command:'submit-team', playerId, buildId:playerId+'-draft',
      gymId:gymKey, requestId:'lock-'+playerId, expectedVersion:read().version},accounts[playerId],status);
    const orderOf = game => {
      const event=game.state.interactionEvents[0],step=priority.currentInteractionPromptStep(event);
      return {event,step,order:priority.ensureInteractionPromptPriority(event,step,game.state)};
    };
    const initialChoice=choose(read());
    await post('/player-teams',initialChoice,other,403);
    await post('/player-teams',initialChoice,owner);
    assert.equal((await post('/player-teams',initialChoice,owner)).duplicate,true);
    assert.match((await lock('third',409)).error,/pending Live Referee/);
    const before=read();
    await post('/undo',{ command:'undo', decisionId:before.undoFoundation.decisions[0].id, requestId:'undo-open', expectedVersion:before.version },host);
    await post('/player-teams',{...choose(read()),requestId:'declare-again'},owner);
    for(let turn=0;turn<4;turn++){
      const current=read(),{event,step,order}=orderOf(current);
      if(order.complete)break;
      await post('/referee/pass',{ activityId:event.id, promptId:step.id, playerId:order.currentPriorityPlayerId,
        requestId:'pass-'+turn, expectedVersion:current.version },accounts[order.currentPriorityPlayerId]);
    }
    const ready=read(),{event,step}=orderOf(ready);
    const result=await post('/referee/resolve',{activityId:event.id,promptId:step.id,playerId:'ninja',
      requestId:'resolve',expectedVersion:ready.version},owner);
    assert.equal(result.resolution.result,'resolved');
    const loaded=await request(base+'/state',undefined,other.cookie);
    assert.equal(loaded.body.state.venomSeals[0].type,'Poison');
    assert.deepEqual(loaded.body.privateGameplay.venomSealOptions,[]);
    assert.match((await lock('ninja',409)).error,/Venom Seal.*Poison-type/);
    assert.match((await lock('aroma',409)).error,/Venom Seal.*Poison-type/);
    const saved=read(), decision=saved.undoFoundation.decisions.at(-1);
    const forged=await request(base+'/state',{ state:{...loaded.body.state,venomSealDeclarations:{}}, expectedVersion:saved.version},host.cookie,'PUT');
    assert.match(forged.body.error,/Venom Seal requires/);
    await post('/undo',{command:'undo',decisionId:decision.id,requestId:'undo-rule',expectedVersion:read().version},host);
    assert.deepEqual(read().state.venomSeals||[],[]);
    assert.match((await lock('third',409)).error,/pending Live Referee/);
  } finally {
    await stopTemporaryServer(server);
  }
});

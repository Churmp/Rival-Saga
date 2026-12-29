'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {fixture} = require('./mystic-foresight-fixture');
const {seed} = require('./class-d-payout-fixture');
const {startTemporaryServer,stopTemporaryServer} = require('./token-controller-test-fixture');
const priority = require('../referee-priority');
const timing = require('../referee-control-timing');

test('Foresight Preview is available only to an exact Mystic source after Party choices',()=>{
  const game=fixture('foresight-timing'), s=game.state;
  assert.equal(timing(s,'foresight-curse','','ninja').open,true);
  assert.equal(timing(s,'foresight-curse','','aroma').open,false);
  const phase=s.phaseState['Kanto:G3'].battlePhase;
  phase.formatSelectionPhase='free-agent';
  assert.equal(timing(s,'foresight-curse','','ninja').open,false);
  phase.formatSelectionPhase='completed';
  s.lingeringStatuses.push({type:'cold-wave-suppression',status:'active',series:'Kanto',gym:3,targetPlayerId:'ninja',
    payload:{suppressedSystem:'class',suppressedClassInstanceId:s.players[0].trainerClassInstanceId}});
  assert.equal(timing(s,'foresight-curse','','ninja').open,false);
});

for (const tokenId of ['immunity','teleport']) test(`${tokenId} resolves ahead of Mystic’s private choices`,()=>{
  const game=fixture('mystic-response'), s=game.state;
  const source=s.players[0].trainerClassInstanceId;
  const token=s.players[0].inventory.pop();
  const activity={id:'foresight-root',sourceType:'token-use',actorPlayerId:'ninja',status:'open',series:s.series,gym:s.gym,phase:'battle',
    eligiblePlayerIds:s.players.map(p=>p.id),responses:[],promptResolutions:{},
    payload:{mysticForesightInstanceId:source,tokenId:'foresight-curse',tokenName:'Foresight',consumptionRecordId:'spent',
      consumedTokenId:token.id,declarationStage:'confirmed',responsesAllowed:true}};
  s.interactionEvents=[activity];
  s.tokenConsumptions=[{id:'spent',playerId:'ninja',tokenId:token.id,inventoryItem:token,
    tokenDefinitionId:'foresight-curse',status:'consumed',linkedEventId:activity.id,source:'provisional-declaration-confirmation'}];
  game.refereeDeclarationReceipts={one:{identity:JSON.stringify([activity.id,'spent','ninja'])}};
  const actor=priority.ensureInteractionPromptPriority(activity,priority.currentInteractionPromptStep(activity),s).currentPriorityPlayerId;
  const player=s.players.find(row=>row.id===actor);
  player.inventory.push({id:'answer',name:tokenId==='teleport'?'Teleport':'Immunity',type:'TOKEN',tokenDefinitionId:tokenId});
  const responded=require('../referee-response-command').apply(game,{activityId:activity.id,promptId:'event:'+activity.id,
    playerId:actor,inventoryRecordId:'answer',expectedVersion:game.version,requestId:'answer'});
  assert.ok(responded.ok,responded.error);
  const ready=require('./referee-response-fixture').passAll(responded.game);
  const result=require('../referee-response-resolution').apply(ready,{activityId:activity.id,promptId:responded.response.promptStepId,
    playerId:actor,expectedVersion:ready.version,requestId:'settle-answer'});
  assert.ok(result.ok,result.error);
  assert.equal(result.game.privateGameplayRecords?.length||0,0);
  assert.equal(result.game.state.interactionEvents[0].resolution,tokenId==='teleport'?'delayed':'negated');
  if(tokenId==='teleport'){
    assert.equal(result.game.state.delayedEffects[0].dueAt.substep,'teamPreview');
    const next=result.game, nextState=next.state;
    nextState.gym=4;
    nextState.phaseState['Kanto:G4']={currentPhase:'battle',battlePhase:{substep:'sabotage'}};
    require('../referee-teleport').settle(next,{log:[]},'2026-12-13T17:00:00.000Z');
    assert.equal(nextState.delayedEffects[0].status,'pending');
    nextState.phaseState['Kanto:G4'].battlePhase={substep:'teamPreview',teamPreviewRevealedAt:'2026-12-13T17:10:00.000Z'};
    require('../referee-teleport').settle(next,{log:[]},'2026-12-13T17:10:00.000Z');
    assert.equal(nextState.delayedEffects[0].status,'awaitingReturnResolution');
    assert.equal(nextState.interactionEvents[0].payload.mysticForesightInstanceId,source);
  }
});

test('production declaration, private choices, report, retry and causal undo',async()=>{
  const server=await startTemporaryServer('mystic-foresight');
  try {
    const id='mystic-foresight', room=await seed(server,id), {read,write,request,base,host,owner,other}=room;
    const accounts={ninja:owner,aroma:other,third:host};
    const game={...read(),...fixture(id)};
    game.state.players.forEach(p=>{p.siteUserId=accounts[p.id].body.user.id;});
    game.state.players[1].trainerClass='Ace Trainer';
    game.state.classStateByPlayerId.aroma={className:'Ace Trainer',instanceId:game.state.players[1].trainerClassInstanceId,
      presence:1,presenceGymKey:'Kanto:G3'};
    const effects=require('../token-control-effects');
    effects.resolveSubstitutePlacement(game.state,{targetPokemonId:'a-2',sourceEffectId:'sub'},{series:'Kanto',gym:3});
    game.state.lingeringStatuses.push({id:'guardian',type:'victory-road-guardian-angel',status:'active',targetPlayerId:'aroma',
      series:'Kanto',gym:2,payload:{uses:{}}});
    write(game);
    const post=async(route,data,account,status=200)=>{
      const answer=await request(base+route,data,account.cookie);
      assert.equal(answer.status,status,JSON.stringify(answer.body));return answer.body;
    };
    const load=account=>request(base+'/state',undefined,account.cookie);
    await load(host);
    const activityId='mystic-root';
    const claim={declarationId:activityId,claimKey:'mystic',declaringPlayerId:'ninja',effectContractId:'foresight-curse',
      inventoryRecordId:'mystic-foresight-token',expectedVersion:read().version};
    await post('/provisional-declarations',claim,owner,201);
    const confirm={expectedVersion:read().version,expectedDeclarationRevision:1,declaringPlayerId:'ninja',requestId:'confirm',draftSelections:{}};
    await post('/provisional-declarations/'+activityId+'/confirm',{...confirm,draftSelections:{targetPokemonIds:['a-1']}},owner,409);
    await post('/provisional-declarations/'+activityId+'/confirm',confirm,owner);
    assert.equal(read().state.players[0].inventory.some(item=>item.id===claim.inventoryRecordId),false);
    for(let i=0;i<8;i++){
      const current=read(), event=current.state.interactionEvents.find(row=>row.id===activityId);
      const step=priority.currentInteractionPromptStep(event), turn=priority.ensureInteractionPromptPriority(event,step,current.state);
      if(turn.complete)break;
      await post('/referee/pass',{activityId,promptId:step.id,playerId:turn.currentPriorityPlayerId,
        requestId:'pass-'+i,expectedVersion:current.version},accounts[turn.currentPriorityPlayerId]);
    }
    const ready=read(), resolve={activityId,promptId:'event:'+activityId,playerId:'ninja',requestId:'resolve',expectedVersion:ready.version};
    await post('/referee/resolve',resolve,owner);
    assert.equal((await post('/referee/resolve',resolve,owner)).duplicate,true);
    const rootUndo=read().undoFoundation.decisions.at(-1).id;
    const preview=(await load(other)).body.privateGameplay;
    assert.deepEqual(preview.foresightReports,[]);
    const offer=preview.mysticForesightOptions[0];
    assert.deepEqual(offer.options.map(row=>row.id),['a-1','a-2','a-3']);
    const hostProjection=await load(host);
    assert.equal(JSON.stringify(hostProjection).includes('Foresight fixture private item'),false);
    assert.equal(hostProjection.body.state.interactionEvents.find(row=>row.id===activityId).payload.tokenDeclarationUndo,undefined);
    const rollback=await request(base+'/provisional-declarations/'+activityId+'/rollback',null,host.cookie);
    assert.equal(rollback.status,403);
    assert.deepEqual((await load(owner)).body.privateGameplay.foresightReports,[]);
    const choose=(row,ids,requestId)=>({activityId:row.id,playerId:row.playerId,stage:row.stage,pokemonIds:ids,requestId,expectedVersion:read().version});
    await post('/mystic-foresight-choice',choose(offer,['a-1','a-2','a-3'],'wrong-seat'),host,403);
    await post('/mystic-foresight-choice',choose(offer,['a-1','a-2','n-1'],'foreign-slot'),other,409);
    for(const [player,account] of Object.entries(accounts)){
      const option=(await load(account)).body.privateGameplay.mysticForesightOptions[0];
      const body=choose(option,option.options.slice(0,option.count).map(row=>row.id),'choose-'+player);
      await post('/mystic-foresight-choice',body,account);
      assert.equal((await post('/mystic-foresight-choice',body,account)).duplicate,true);
      if(player==='aroma'){
        const guardian=(await load(other)).body.privateGameplay.mysticForesightOptions[0];
        assert.equal(guardian.stage,'guardian');
        await post('/mystic-foresight-choice',choose(guardian,['a-3'],'guardian'),other);
        const presence=(await load(other)).body.privateGameplay.mysticForesightOptions[0];
        assert.deepEqual([presence.stage,presence.options.map(row=>row.id)],['presence',['a-1','a-2']]);
        await post('/mystic-foresight-choice',choose(presence,[],'decline-presence'),other);
      }
    }
    const report=(await load(owner)).body.privateGameplay.foresightReports[0];
    assert.equal(report.targets.length,5);
    assert.equal(report.targets.find(row=>row.pokemonRecordId==='a-1').set.item,'Foresight fixture private item');
    for(const account of [host,other])assert.deepEqual((await load(account)).body.privateGameplay.foresightReports,[]);
    const hostState=(await load(host)).body.state;
    const resaved=await request(base+'/state',{state:hostState,expectedVersion:read().version},host.cookie,'PUT');
    assert.equal(resaved.status,200,JSON.stringify(resaved.body));
    const reverse=(decisionId,expectedStatus=200)=>post('/undo',{command:'undo',decisionId,
      requestId:'undo-'+decisionId,expectedVersion:read().version},host,expectedStatus);
    // A wrong-order attempt does not retract the report or the Token use.
    await reverse(rootUndo,409);
    const decisions=read().undoFoundation.decisions.filter(row=>row.foresightPrivate?.expected?.some(record=>record.kind==='mystic-foresight-preview'));
    for(const decision of decisions.reverse())await reverse(decision.id);
    assert.deepEqual((await load(owner)).body.privateGameplay.foresightReports,[]);
    assert.equal(read().privateGameplayRecords?.some(row=>row.kind==='mystic-foresight-preview'),false);
    assert.equal(read().state.lingeringStatuses.find(row=>row.targetPokemonId==='a-2').status,'active');
    assert.deepEqual(read().state.lingeringStatuses.find(row=>row.id==='guardian').payload.uses,{});
  }finally{await stopTemporaryServer(server);}
});

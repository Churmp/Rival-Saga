'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {closureReason} = require('../modifier-action-rules');
const {seed} = require('./class-d-payout-fixture');
const {action} = require('./mystic-shrine-fixture');
const priority = require('../referee-priority');
const {startTemporaryServer,stopTemporaryServer} = require('./token-controller-test-fixture');
const center = 'pokemon-center';

test('Shutdown follows each active Class independently and stacks with a facility closure',()=>{
  const s=action('center').state;
  s.players[1].trainerClass=s.classStateByPlayerId.aroma.className='Plasma Grunt';
  const copy=require('./double-major-test-fixture')(s,'ninja','Plasma Grunt');
  assert.match(closureReason(s,center),/Plasma Grunt/);
  assert.equal(closureReason(s,'pc'),'');
  s.players[1].trainerClass=s.classStateByPlayerId.aroma.className='Sage';
  assert.match(closureReason(s,center),/Plasma Grunt/);
  s.lingeringStatuses.push({id:'cold',type:'cold-wave-suppression',status:'active',series:'Kanto',gym:3,
    targetPlayerId:'ninja',payload:{suppressedSystem:'class',suppressedClassInstanceId:copy.instanceId}});
  assert.equal(closureReason(s,center),'');
  s.modifierInstances.push({id:'maint',modifierId:'maintenance-day',gymKey:'Kanto:G3',status:'active',parameters:{closedLocationIds:[center]}});
  assert.match(closureReason(s,center),/Maintenance Day/);
});

test('production Center rejects reservations and services; undoing Cold Wave closes it again',async()=>{
  const server=await startTemporaryServer('center-shutdown');
  try {
    const {request,base,host,owner,other,read,write}=await seed(server,'shutdown-http');
    const g={...read(),...action('shutdown-http')};
    const accounts={ninja:host,aroma:owner,third:other};
    for(const p of g.state.players)p.siteUserId=accounts[p.id].body.user.id;
    g.state.players[1].trainerClass=g.state.classStateByPlayerId.aroma.className='Plasma Grunt';
    g.state.players[0].inventory.push({type:'TOKEN',name:'Cold Wave',tokenDefinitionId:'cold-wave',id:'wave'});
    write(g);
    const post=(route,input,account=host)=>request(base+route,{...input,expectedVersion:read().version},account.cookie);
    const reserve=()=>post('/action-destination-commits',{playerId:'ninja',actionNumber:1,locationId:center,serviceId:'pokemon-center-visit',requestId:'center'});
    const original=read();
    assert.match((await reserve()).body.reason,/Plasma Grunt/);
    for(const command of ['start','treat','restore','immunity']){
      const fields=command==='start'?{passId:'team-medic'}:command==='restore'?{pokemonId:'abra'}:{};
      const response=await post('/pokemon-center',{playerId:'aroma',command,...fields,requestId:command},owner);
      assert.equal(response.status,409,JSON.stringify(response.body));
      assert.match(response.body.error,/Plasma Grunt/);
    }
    assert.deepEqual(read(),original);
    const claim=await post('/provisional-declarations',{declarationId:'root',claimKey:'wave',declaringPlayerId:'ninja',
      effectContractId:'cold-wave',inventoryRecordId:'wave'});
    assert.equal(claim.status,201,JSON.stringify(claim.body));
    const confirm=await post('/provisional-declarations/root/confirm',{expectedDeclarationRevision:1,declaringPlayerId:'ninja',
      requestId:'confirm',draftSelections:{targetPlayerId:'aroma',choiceKind:'class'}});
    assert.equal(confirm.status,200,JSON.stringify(confirm.body));
    for(let i=0;i<8;i++){
      const s=read().state,event=s.interactionEvents.find(row=>row.id==='root'),step=priority.currentInteractionPromptStep(event);
      const turn=priority.ensureInteractionPromptPriority(event,step,s);
      if(turn.complete)break;
      const passed=await post('/referee/pass',{activityId:'root',promptId:step.id,playerId:turn.currentPriorityPlayerId,
        requestId:'pass-'+i},accounts[turn.currentPriorityPlayerId]);
      assert.equal(passed.status,200,JSON.stringify(passed.body));
    }
    const beforeResolve=read();
    const result=await post('/referee/resolve',{activityId:'root',promptId:'event:root',playerId:'ninja',requestId:'wave'});
    assert.equal(result.status,200,JSON.stringify(result.body));
    const muted=read();
    assert.equal(closureReason(muted.state,center),'');
    const decisionId=muted.undoFoundation.decisions.at(-1).id;
    const reversed=await post('/undo',{decisionId,command:'undo',requestId:'undo-wave'});
    assert.equal(reversed.status,200,JSON.stringify(reversed.body));
    assert.match((await reserve()).body.reason,/Plasma Grunt/);
    assert.deepEqual(read().state.players,beforeResolve.state.players);
    const replay=await post('/referee/resolve',{activityId:'root',promptId:'event:root',playerId:'ninja',requestId:'replay-wave'});
    assert.equal(replay.status,200,JSON.stringify(replay.body));
    const reserved=await reserve();
    assert.equal(reserved.status,201,JSON.stringify(reserved.body));
    const started=await post('/pokemon-center',{playerId:'ninja',command:'start',requestId:'visit'});
    assert.equal(started.status,200,JSON.stringify(started.body));
    const visit=read().state.pokemonCenterSessions[0];
    assert.equal(visit.playerId,'ninja');
    assert.equal(visit.status,'active');
  }finally{await stopTemporaryServer(server);}
});

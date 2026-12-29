'use strict';

const assert=require('node:assert/strict');
const base=require('./campaign-interference');
const {actions,battle}=require('./campaign-chaos').helpers;
const {player,record,token,theft,settle}=require('./campaign-hostile-interactions').helpers;
const classes=require('../class-ability-source');
const actor=require('../class-actor-response');
const delays=s=>s.delayedEffects.filter(d=>d.type==='teleport');
const has=(s,id,item)=>player(s,id).inventory.some(i=>i.id===item);
const open=s=>s.interactionEvents.filter(e=>e.status==='open');
const live="state.liveRefereeCollapsed=false;liveRefereeSetScreen('play');renderLiveRefereePanel()";
const save="(async()=>{await saveState({immediate:true,immediateBackend:true});await ensureBackendStateSavedBeforeAuthoritativeMutation()})()";

function prepare(game){
  base.prepare(game);
  const s=game.state;
  s.perkSystem.assignments.push({id:'silver-derek',playerId:'silver',perkId:'derek-magician',status:'active',series:s.series,gym:1});
  player(s,'gold').inventory.push({id:'copy-delay',name:'Teleport',type:'TOKEN',tokenDefinitionId:'teleport'});
}

async function deferCopy(room){
  const {read,seat,post,t}=room;
  await theft(room,'green','blue');
  const before=read(),red=player(before.state,'red');
  const item=player(before.state,'gold').inventory.find(i=>i.name==='Air Balloon');
  const copy=actor.offers(before,'red').find(o=>o.mode==='quick'&&o.abilityId==='rocket-grunt.stick-up');
  assert.ok(copy&&item);
  const cmd={command:'actor-copy',mode:'quick',playerId:'red',eventId:copy.eventId,
    performance:{ownerId:'gold',inventoryId:item.id},requestId:'red-paid-copy'};
  await post('player-teams',seat('red'),cmd);
  const pending=open(read().state)[0];
  assert.equal(pending.payload.inventoryRecordId,item.id);
  assert.equal(player(read().state,'red').balance,red.balance-3000);
  const result=await settle(room,pending.id,{responses:[{playerId:'gold',inventoryRecordId:'copy-delay'}]});
  assert.equal(result.resolution,'delayed');
  const s=read().state;
  assert.ok(has(s,'gold',item.id)&&!has(s,'red',item.id));
  assert.equal(player(s,'red').balance,red.balance-3000);
  assert.ok(!actor.offers(read(),'red').some(o=>o.mode==='quick'));
  t.diagnostic('Red paid $3,000 for a secondary Actor copy of Stick-Up while Sage was suppressed. Gold delayed the transfer.');
  return item.id;
}

async function play(room){
  const {read,seats,t,switchBrowserSeat,evaluate,pauseBrowser,post,timing}=room;
  room.seat=id=>seats.find(p=>p.id===id);
  await evaluate(save);
  const target={targetPlayerId:'red',targetPokemonId:'red-spare'};
  const first=await token(room,'gold','take-silver',target,{responses:[{playerId:'blue',paymentSource:'emergency-escape-teleport'}]});
  assert.equal(first.resolution,'delayed');
  await token(room,'green','take-red',target);
  assert.equal(record(read().state,'red-spare').trainerId,'green');
  const wave={targetPlayerId:'red',choiceKind:'class'};
  const second=await token(room,'blue','blue-wave',wave,{responses:[{playerId:'silver',paymentSource:'derek-magician'}]});
  assert.equal(second.resolution,'delayed');
  await token(room,'silver','silver-wave',wave);
  assert.ok(!classes.forClass(read().state,'red','Sage'));
  assert.equal(classes.forClass(read().state,'red','Actor')?.kind,'secondary');
  t.diagnostic('Mystic delayed Steal. Green took the exact Abra. Derek Magician delayed Cold Wave before another Cold Wave suppressed Sage.');
  let item;
  room.afterFirstCircuit=async r=>{item=await deferCopy(r);};
  await actions(room,{stickUp:false});
  const prepareNext=room.prepareWeightedGym;
  room.prepareWeightedGym=async(...args)=>{
    assert.ok(item);
    assert.deepEqual(delays(read().state).map(r=>r.status),['pending','pending','pending']);
    await prepareNext(...args);
    const s=read().state;
    assert.deepEqual(delays(s).map(r=>r.status),['resolvedNoEffect','awaitingReturnResolution','pending']);
    assert.match(delays(s)[0].resolutionReason,/declared Trainer/);
    assert.equal(open(s)[0].payload.tokenId,'cold-wave');
    assert.equal(s.identityCrisis.originals.red.trainerClass,'Sage');
    assert.equal(player(s,'red').trainerClass,'Mystic');
    assert.ok(!s.doubleMajor&&!classes.forClass(s,'red','Actor'));
    assert.ok(classes.forClass(s,'red','Mystic'));
    t.diagnostic('Gym 4 opening pass returned '+delays(s).map(d=>d.status).join(', ')+'. Actor expired and Identity Crisis granted Mystic.');
  };
  await battle(room,{...base.helpers,splash:true});
  for(const [index,tokenId] of [[1,'cold-wave'],[2,'stick-up']]){
    await pauseBrowser();
    const s=read().state;
    assert.equal(delays(s)[0].status,'resolvedNoEffect');
    assert.equal(record(s,'red-spare').trainerId,'green');
    const rows=open(s);
    assert.equal(rows.length,1,JSON.stringify(delays(s).map(r=>[r.status,r.resolutionReason])));
    const e=rows[0];
    assert.equal(e.payload.tokenId,tokenId);
    assert.equal(e.id,delays(s)[index].returnInteractionEventId);
    const {currentPlayerId:playerId,actionNumber}=timing.actionDecisionContext(s);
    await post('action-destination-commits',room.seat(playerId),{playerId,locationId:'pokemon-center',
      serviceId:'pokemon-center-visit',actionNumber,requestId:'blocked-'+index},{status:409});
    await switchBrowserSeat(room.seat(index===1?'red':'gold'),{page:'actionPhase',panel:null});
    await evaluate(live);
    assert.equal(await evaluate('getCurrentLivePrompt().currentPendingEventId'),e.id);
    const text=await evaluate('els.liveRefereePanel.innerText');
    assert.match(text,/returns from Gym 3 after Teleport/i);
    assert.match(text,index===1?/current Class abilities stop working/i:/Stick-Up on Gold/i);
    t.diagnostic(text.split('\n').find(line=>/returns from Gym 3/i.test(line)));
    await pauseBrowser();
    const beforeBalance=player(s,'red').balance;
    assert.equal((await settle(room,e.id)).resolution,'resolved');
    const after=read().state;
    assert.equal(player(after,'red').balance,beforeBalance);
    if(index===1){
      assert.ok(!classes.forClass(after,'red','Mystic'));
      assert.equal(after.identityCrisis.originals.red.trainerClass,'Sage');
      assert.equal(delays(after)[2].status,'awaitingReturnResolution');
      assert.equal(after.liveTable.currentPendingEventId,delays(after)[2].returnInteractionEventId);
    }else assert.ok(has(after,'red',item)&&!has(after,'gold',item));
  }
  const done=read().state;
  assert.deepEqual(delays(done).map(r=>r.status),['resolvedNoEffect','resolved','resolved']);
  const history=done.log.filter(r=>r.type==='teleport-return');
  assert.equal(history.length,3);
  assert.equal(new Set(history.map(r=>r.delayedEffectId)).size,3);
  assert.ok(history.some(r=>r.title==='Steal ended without effect'&&r.item.includes('declared Trainer')));
  assert.ok(history.some(r=>r.item==='Cold Wave is ready for responses.'));
  assert.equal(open(done).length,0);
  assert.equal(done.players.flatMap(p=>p.inventory).filter(i=>i.id===item).length,1);
  assert.equal(record(done,'red-spare').trainerId,'green');
  const {currentPlayerId:playerId,actionNumber}=timing.actionDecisionContext(done);
  await post('action-destination-commits',room.seat(playerId),{playerId,locationId:'pokemon-center',serviceId:'pokemon-center-visit',actionNumber,requestId:'resume'},{status:201});
  await post('pokemon-center',room.seat(playerId),{command:'start',playerId,requestId:'resume-start'});
  const commit=timing.actionGymState(read().state).destinationCommit;
  await post('action-destination-commits/'+commit.id+'/complete',room.seat(playerId),{operationId:commit.operationId});
  await switchBrowserSeat(room.seat('red'),{page:'actionPhase',panel:null});
  assert.ok(await evaluate("state.players.find(p=>p.id==='red').inventory.some(i=>i.id==="+JSON.stringify(item)+")"));
  t.diagnostic('Moved Abra stayed with Green. Temporary Mystic was suppressed. The paid Actor copy moved the original Item once, then the Center visit finished.');
}
module.exports={...base,marker:'five-trainer-handover',prepare,play};

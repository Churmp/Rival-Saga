'use strict';

const assert=require('node:assert/strict');
const cascade=require('./campaign-cascade');
const classes=require('../class-ability-source');
const {player,token,settle}=require('./campaign-hostile-interactions').helpers;
const inherited='blackbelt.fighting-draw';
const nextClass='Snowboarder Skier';
const live="state.liveRefereeCollapsed=false;liveRefereeSetScreen('play');renderLiveRefereePanel()";
const stance='[data-rebrand-command=choose-stance]';

function prepare(game){
  cascade.prepare(game);
  const s=game.state;
  s.perkSystem.assignments.push(
    {id:'green-master',playerId:'green',perkId:'master-class',status:'active',masterClassAbilityId:inherited},
    ...['green','blue'].map(playerId=>({id:playerId+'-promotion',playerId,perkId:'promotion',status:'active',usesRemaining:1}))
  );
  player(s,'silver').inventory.push({id:'freeze',name:'Cold Wave',type:'TOKEN',tokenDefinitionId:'cold-wave'});
}
function checkIdentity(s){
  assert.equal(player(s,'green').trainerClass,nextClass);
  assert.equal(classes.forAbility(s,'green',inherited)?.instanceId,'master-class:green-master');
  assert.ok(!classes.forAbility(s,'green','blackbelt.priority-training'));
  assert.ok(!classes.forAbility(s,'green','blackbelt.unshaken'));
  assert.equal(s.perkSystem.assignments.find(p=>p.id==='green-promotion').usesRemaining,0);
  assert.equal(s.classChangeRecords.filter(c=>c.playerId==='green').length,1);
}
const bluePromotion={command:'declare-class-perk',playerId:'blue',perkId:'promotion',assignmentId:'blue-promotion',className:'Professor'};
async function claimRoster(room){
  await cascade.claimRoster({...room,duringComparison:async()=>{
    const before=room.read();
    await room.post('perk',room.seats.find(p=>p.id==='blue'),{...bluePromotion,requestId:'during-reward'},{status:409});
    assert.equal(room.read().version,before.version);
  }});
}
async function professor(room){
  const {read,seat,post,seats,switchBrowserSeat,evaluate,waitUntil,click}=room;
  const previous=read().state;
  const ownedBefore=previous.pokemonRecords.map(p=>p.id).sort();
  const protectedRoll=s=>player(s,'blue').inventory.find(item=>item.coldStorageProtection);
  const original=protectedRoll(previous);
  assert.ok(original);
  await switchBrowserSeat(seat('blue'),{page:'actionPhase',panel:null});
  await evaluate(live);
  await click('#liveRefereePanel [data-live-referee-screen=declareEffects],#liveRefereePanel [data-live-referee-screen=effects]');
  await click('[data-live-referee-screen=promotion]');
  await click('[data-promotion-class=Professor]');
  await click('[data-promotion-confirm]');
  await waitUntil("!perkCommandBusy&&state.interactionEvents.some(e=>e.status==='open'&&e.payload?.perkId==='promotion')");
  await room.pauseBrowser();
  const root=read().state.interactionEvents.find(e=>e.status==='open'&&e.payload?.perkId==='promotion');
  await settle(room,root.id);
  const awarded=read(),receipt=s=>s.classStateByPlayerId.blue.starterResearchReceipt;
  const starterNames=receipt(awarded.state).selection;
  assert.equal(starterNames.length,3);
  const resolution=awarded.undoFoundation.decisions.findLast(d=>d.id.startsWith('referee-resolution-log:')&&d.status==='available');
  assert.ok(resolution);
  const undo={command:'undo',decisionId:resolution.id,requestId:'recheck-starters'};
  await post('undo',seats[0],undo);
  const back=read().state;
  assert.equal(player(back,'blue').trainerClass,'Fisherman');
  assert.deepEqual(back.pokemonRecords.map(p=>p.id).sort(),ownedBefore);
  assert.deepEqual(protectedRoll(back),original);
  for(const id of ['green','blue']){
    await switchBrowserSeat(seat(id),{page:'actionPhase',panel:null});
    await evaluate(live);
    await waitUntil("!!document.querySelector('#liveRefereePanel .referee-resume')");
    const stage=await evaluate("document.querySelector('#liveRefereePanel .live-referee-stage').innerText");
    assert.match(stage,/Blue chose Professor with Promotion/);
    assert.match(stage,/Resolution paused/);
    assert.doesNotMatch(stage,/Resolving the event/);
    assert.equal(await evaluate("!!document.querySelector('.referee-resume [data-live-resolve]')"),id==='blue');
    assert.equal(read().state.pokemonRecords.length,ownedBefore.length);
  }
  await room.capturePromotion('resume');
  await click('.referee-resume [data-live-resolve]');
  await waitUntil("state.players.find(p=>p.id==='blue').trainerClass==='Professor'");
  await switchBrowserSeat(seat('blue'));
  const s=read().state;
  assert.equal(player(s,'blue').trainerClass,'Professor');
  assert.ok(!classes.forAbility(s,'blue','fisherman.school-of-fish'));
  assert.deepEqual(receipt(s).selection,starterNames);
  assert.deepEqual(s.pokemonRecords.filter(p=>!ownedBefore.includes(p.id)).map(p=>p.id).sort(),receipt(s).pokemonIds.slice().sort());
  assert.equal(s.perkSystem.assignments.find(p=>p.id==='blue-promotion').usesRemaining,0);
  assert.deepEqual(protectedRoll(s),original);
  assert.ok(require('../class-cold-storage-protection').active(s,original));
  assert.deepEqual(await evaluate('state.classStateByPlayerId.blue.starterResearchReceipt.selection'),starterNames);
  room.t.diagnostic('Professor replay retained all three starters, one Promotion cost and the exact Cold Storage Token.');
}
async function play(room){
  const {read,seats,post,switchBrowserSeat,click,evaluate,waitUntil,t}=room;
  const seat=room.seat=id=>seats.find(p=>p.id===id);
  await evaluate('saveState({immediate:true,immediateBackend:true});ensureBackendStateSavedBeforeAuthoritativeMutation()');
  assert.equal(classes.forAbility(read().state,'green',inherited).kind,'primary');
  const wave=await token(room,'silver','freeze',{targetPlayerId:'green',choiceKind:'class'});
  assert.equal(wave.resolution,'resolved');
  assert.ok(!classes.forClass(read().state,'green','Blackbelt'));
  await switchBrowserSeat(seat('green'),{page:'actionPhase',panel:null});
  await evaluate(live);
  const enter=async()=>{
    await click('#liveRefereePanel [data-live-referee-screen=declareEffects],#liveRefereePanel [data-live-referee-screen=effects]');
    await click('[data-live-referee-screen=promotion]');
    await waitUntil('!!document.querySelector("[data-promotion-search]")');
  };
  await enter();
  const filter=term=>evaluate("(()=>{const s=document.querySelector('[data-promotion-search]');s.value="+JSON.stringify(term)+";s.dispatchEvent(new Event('input',{bubbles:true}))})()");
  const confirm='[data-promotion-confirm]';
  assert.ok(await evaluate("document.querySelector('[data-promotion-confirm]').disabled"));
  assert.equal(await evaluate("!!document.querySelector('[data-promotion-class=Fisherman]')"),false);
  assert.equal(await evaluate("document.querySelector('#liveRefereePanel .live-referee-context-actor strong').textContent"),'Green');
  await filter('snow');
  await click('[data-promotion-class="Snowboarder Skier"]');
  await filter('nonexistent');
  assert.ok(await evaluate("document.querySelector('[data-promotion-confirm]').disabled&&!document.querySelector('[data-no-classes]').hidden"));
  await click('.promotion-screen [data-live-referee-screen=play]');
  await enter();
  await click('[data-promotion-class="Snowboarder Skier"]');
  await evaluate("document.querySelector('.promotion-grid').closest('.live-referee-picker-scroll').scrollTop=9999");
  assert.ok(await evaluate("(()=>{const b=document.querySelector('[data-promotion-confirm]'),r=b.getBoundingClientRect();return !b.disabled&&r.width>0&&b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))})()"));
  await room.capturePromotion();
  await click(confirm);
  await waitUntil("!perkCommandBusy&&state.interactionEvents.some(e=>e.status==='open'&&e.payload?.perkId==='promotion')");
  await room.pauseBrowser();
  const root=read().state.interactionEvents.find(e=>e.status==='open'&&e.payload?.perkId==='promotion');
  await settle(room,root.id);
  const pending=read(),session=pending.state.classAcquisitions.find(c=>c.status==='awaiting-on-obtain');
  assert.equal(session.targetPlayerId,'green');
  checkIdentity(pending.state);
  const choose={command:'choose-stance',sessionId:session.id,playerId:'green',stance:'Snowboarder',requestId:'wrong-owner'};
  await post('rebrand',seat('blue'),choose,{status:403});
  await post('perk',seat('blue'),{...bluePromotion,requestId:'interrupt'},{status:409});
  assert.equal(read().version,pending.version);
  for(const id of ['green','blue','green']){
    await switchBrowserSeat(seat(id),{page:'actionPhase',panel:null});
    await evaluate(live);
    assert.equal(await evaluate("document.querySelectorAll('#liveRefereePanel [data-rebrand-command=choose-stance]').length"),id==='green'?2:0);
  }
  await click(stance+'[data-rebrand-product=Snowboarder]');
  await waitUntil("state.classStateByPlayerId.green.stance==='Snowboarder'");
  const saved=read();
  const requestId=saved.rebrandReceipts.at(-1).requestId;
  assert.ok((await post('rebrand',seat('green'),{...choose,requestId},{expectedVersion:0})).duplicate);
  assert.equal(read().version,saved.version);
  assert.equal(saved.state.classAcquisitions.find(c=>c.id===session.id).status,'completed');
  const change=saved.undoFoundation.decisions.findLast(d=>d.type==='undoRebrandDecision'&&d.status==='available');
  assert.ok(change);
  await switchBrowserSeat(seats[0]);
  await evaluate('sendUndoCommand("undo",'+JSON.stringify(change.id)+')');
  await switchBrowserSeat(seat('green'),{page:'actionPhase',panel:null});
  await evaluate(live);
  checkIdentity(read().state);
  assert.ok(!read().state.classStateByPlayerId.green.stance);
  await click(stance+'[data-rebrand-product=Snowboarder]');
  await waitUntil("state.classStateByPlayerId.green.stance==='Snowboarder'");
  t.diagnostic('Cold Wave, Promotion, blocked competing Promotion and owner-only stance confirmation survived reconnect and retry.');
  await switchBrowserSeat(seats[0]);
  await cascade.play(room);
  const final=read().state;
  checkIdentity(final);
  assert.equal(final.classStateByPlayerId.green.stance,'Snowboarder');
  assert.deepEqual(final.classStateByPlayerId.green.frostCounters,{settledGym:'Kanto:G3',counts:{gold:1,red:1,blue:1,silver:1}});
  const grants=final.pokemonRecords.filter(p=>p.acquisitionMetadata?.ability==='fighting-draw');
  assert.ok(grants.every(p=>p.acquisitionMetadata.classInstanceId==='master-class:green-master'));
  assert.equal(final.perkSystem.assignments.find(p=>p.id==='blue-promotion').usesRemaining,1);
  t.diagnostic('Master Class retained only Fighting Draw. Both Waiver and Vulture awards persisted into Gym 4.');
  await professor(room);
}
module.exports={...cascade,marker:'five-trainer-class-handoff',prepare,play,claimRoster,finishBattleRewards:undefined};

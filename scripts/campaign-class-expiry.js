'use strict';

const assert=require('node:assert/strict');
const hostile=require('./campaign-hostile-interactions');
const classes=require('../class-ability-source');
const training=require('../class-blackbelt-training');
const {player,record}=hostile.helpers;
const ability='blackbelt.priority-training';
const live="state.liveRefereeCollapsed=false;liveRefereeSetScreen('play');renderLiveRefereePanel()";
const retained=id=>'master-class:'+id+'-master';
const uses=(s,id,gym)=>s.blackbeltTrainingUses.filter(u=>u.playerId===id&&u.gym===gym&&u.kind==='priority-training');

function prepare(game){
  hostile.prepare(game);
  for(const playerId of ['silver','blue'])game.state.perkSystem.assignments.push({
    id:playerId+'-master',playerId,perkId:'master-class',status:'active',masterClassAbilityId:ability
  });
}
async function teach(room,id,gym){
  const {read,post,seat,switchBrowserSeat,evaluate,click,waitUntil}=room;
  const game=read();
  assert.deepEqual(training.view(game,id)?.abilities.map(a=>a.kind),['priority-training']);
  assert.equal(classes.forAbility(game.state,id,ability)?.instanceId,retained(id));
  const skip={command:'blackbelt-training',playerId:id,kind:'priority-training',choice:'skip',requestId:'skip-'+id+gym};
  await post('player-teams',seat('red'),skip,{status:403});
  await post('player-teams',seat(id),{...skip,kind:'limit-break-training'},{status:409});
  assert.equal(read().version,game.version);
  await switchBrowserSeat(seat(id),{page:'battlePhase',panel:null});
  await evaluate(live);
  const pokemonId=id+'-party-'+(gym-2);
  await click('[data-blackbelt-pokemon="'+pokemonId+'"]');
  await click('[data-blackbelt-move="Aqua Jet"]');
  assert.match(await evaluate("document.querySelector('.blackbelt-training-screen header p strong').innerText"), /Master Class$/);
  assert.equal(await evaluate("document.querySelector('[data-actor-summary]')?.offsetHeight||0"),0);
  const search=value=>evaluate("(()=>{const q=document.querySelector('[data-blackbelt-search]');q.value="+JSON.stringify(value)+";q.dispatchEvent(new Event('input',{bubbles:true}))})()");
  await search('no such move');
  assert.ok(await evaluate("document.querySelector('[data-blackbelt-confirm=train]').disabled&&!!document.querySelector('[data-training-empty]').offsetWidth"));
  await search('');
  assert.ok(await evaluate("document.querySelector('[data-blackbelt-confirm=train]').disabled"));
  await click('[data-blackbelt-move="Aqua Jet"]');
  assert.ok(await evaluate(`(()=>{
    const list=document.querySelector('.training-options .live-referee-picker-scroll');
    list.scrollTop=list.scrollHeight;
    return ['[data-blackbelt-search]','[data-blackbelt-confirm=train]','[data-blackbelt-confirm=skip]'].every(selector=>{
      const b=document.querySelector(selector),r=b.getBoundingClientRect();
      return b.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2));
    });
  })()`));
  await evaluate("document.querySelector('.training-options .live-referee-picker-scroll').scrollTop=0");
  await room.captureTraining(id+gym);
  await click('[data-blackbelt-confirm=train]');
  await waitUntil("!pendingTeamCommand&&!document.querySelector('[data-blackbelt-confirm]')");
  const saved=read(),rows=uses(saved.state,id,gym);
  assert.equal(rows.length,1);
  assert.equal(rows[0].classInstanceId,retained(id));
  assert.equal(rows[0].move,'Aqua Jet');
  const requestId=saved.blackbeltTrainingReceipts.at(-1).requestId;
  const retry={...skip,requestId,choice:'train',pokemonId,move:rows[0].move};
  await post('player-teams',seat(id),retry,{expectedVersion:0});
  await post('player-teams',seat(id),skip,{status:409});
  assert.equal(read().version,saved.version);
}
async function beforeShopping(room,gym){
  const s=room.read().state;
  if(gym===3){
    assert.equal(uses(s,'silver',3)[0].classInstanceId,s.doubleMajor.byPlayerId.silver.instanceId);
    assert.ok(!training.view(room.read(),'silver'));
  }else{
    assert.equal(player(s,'silver').trainerClass,'Rocket Grunt');
    assert.equal(player(s,'blue').trainerClass,'Ace Trainer');
    assert.ok(!classes.forClass(s,'blue','Actor'));
    assert.ok(!classes.forClass(s,'silver','Blackbelt'));
    await teach(room,'silver',gym);
  }
  await teach(room,'blue',gym);
  await room.switchBrowserSeat(room.seats[0]);
  room.t.diagnostic('Gym '+gym+' training resolved once per Trainer, with no extra use from overlapping sources.');
}
async function play(room){
  await hostile.play({...room,beforeShopping});
  await room.switchBrowserSeat(room.seats.find(p=>p.id==='silver'));
  const s=room.read().state;
  assert.equal(s.gym,5);
  for(const id of ['silver','blue']){
    assert.equal(classes.forAbility(s,id,ability)?.instanceId,retained(id));
    assert.ok(!classes.forAbility(s,id,'blackbelt.limit-break-training'));
    for(const gym of [3,4]){
      const grants=uses(s,id,gym);
      assert.equal(grants.length,1);
      const buffs=record(s,grants[0].pokemonId).effectBuffs.filter(b=>b.sourceEffectId===grants[0].id);
      assert.equal(buffs.length,1);
      assert.equal(buffs[0].classInstanceId,grants[0].classInstanceId);
    }
  }
  assert.ok(!classes.forClass(s,'silver','Rocket Grunt'));
  assert.ok(!classes.forClass(s,'blue','Ace Trainer'));
  // Actor restores its current Role. Casting Call must replace it before the next Gym starts.
  assert.equal(classes.forAbility(s,'blue','ranger.ranger-authority')?.roleId,'ranger.ranger-authority');
  assert.deepEqual(require('../class-actor-roles').pending(s).map(p=>p.id),['blue']);
  await room.pauseBrowser();
  await room.post('opening-flow',room.seats[0],{command:'start',profile:'weighted',gymKey:'Kanto:G5',requestId:'fifth-gym'});
  assert.equal(room.read().state.openingFlow.stage,'incoming');
  const opening={command:'advance',gymKey:'Kanto:G5',requestId:'before-cast'};
  const held=await room.post('opening-flow',room.seats[0],opening,{status:409});
  assert.match(held.error||held.reason,/Casting Call/);
  const blue=room.seats.find(p=>p.id==='blue');
  await room.switchBrowserSeat(blue,{page:'actionPhase',panel:null});
  await room.evaluate(live);
  await room.waitUntil("!!document.querySelector('[data-mode=cast] [data-actor-search]')");
  await room.evaluate(`(()=>{const q=document.querySelector('[data-mode=cast] [data-actor-search]');
    q.value='Field Experience';q.dispatchEvent(new Event('input',{bubbles:true}))})()`);
  assert.equal(await room.evaluate("document.querySelector('[data-mode=cast] [data-actor-role]').value"),'ranger.field-experience');
  await room.click('[data-mode=cast] [data-actor-confirm]');
  await room.waitUntil("!pendingTeamCommand&&state.classStateByPlayerId.blue.actorRoles.current.id==='ranger.field-experience'");
  await room.switchBrowserSeat(blue);
  const after=room.read().state;
  assert.ok(!classes.forAbility(after,'blue','ranger.ranger-authority'));
  assert.equal(classes.forAbility(after,'blue','ranger.field-experience')?.roleId,'ranger.field-experience');
  assert.equal(classes.forAbility(after,'blue',ability)?.instanceId,retained('blue'));
  await room.post('opening-flow',room.seats[0],{...opening,requestId:'after-cast'});
  assert.equal(room.read().state.openingFlow.stage,'gym-start');
  room.t.diagnostic('Four permanent move grants survived both expirations. Only the retained training remained available.');
}
module.exports={...hostile,marker:'five-trainer-expiry',prepare,play};

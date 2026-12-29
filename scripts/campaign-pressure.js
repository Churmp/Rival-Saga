'use strict';

const assert=require('node:assert/strict');
const base=require('./campaign-interference');
const {actions,battle}=require('./campaign-chaos').helpers;
const {player,token,settle}=require('./campaign-hostile-interactions').helpers;
const {transfer}=require('./campaign-debt');
const ability=require('../class-dragons-presence');
const actor=require('../class-actor-response');
const live="state.liveRefereeCollapsed=false;liveRefereeSetScreen('play');renderLiveRefereePanel()";
const balance=(g,id)=>player(g.state,id).balance;
const pending=g=>g.state.interactionEvents.find(e=>e.status==='open'&&e.sourceType==='class-activation');
const balloon=(g,id)=>player(g.state,id).inventory.find(i=>i.name==='Air Balloon');

function prepare(game){
  base.prepare(game);
  const s=game.state;
  s.perkSystem.assignments.push({playerId:'silver',id:'silver-dragon',perkId:'master-class',
    masterClassAbilityId:'dragon-tamer.dragons-presence',status:'active',series:s.series,gym:1});
  for(const id of ['blue','blue','gold'])player(s,id).inventory.push({id:id+'-fee-'+player(s,id).inventory.length,
    name:'Payday',tokenDefinitionId:'payday',type:'TOKEN'});
}

async function thefts(room){
  const {read,seat,post,evaluate,click,waitUntil,switchBrowserSeat,pauseBrowser,capturePressure,t}=room;
  const open=id=>switchBrowserSeat(seat(id),{page:'actionPhase',panel:null});
  const blue=balloon(read(),'blue'),gold=balloon(read(),'gold');
  assert.ok(blue&&gold);
  for(const [id,amount] of [['green',4995],['red',4000]])
    await transfer(room,id,'silver',balance(read(),id)-amount,'reserve-'+id);
  const visit=require('../class-stick-up').view(read(),'green');
  const input={command:'stick-up',sourceId:visit.sourceId,visitId:visit.visitId,ownerId:'blue',
    playerId:'green',inventoryId:blue.id,requestId:'short'};
  const before=read();
  await post('player-teams',seat('green'),input,{status:409});
  assert.equal(read().version,before.version);
  const pick=async()=>{
    await open('green');
    await click('[data-stick-pick=owner][value=blue]');
    await click('[data-stick-pick=asset][value="'+blue.id+'"]');
  };
  await pick();
  assert.ok(await evaluate("document.querySelector('[data-stick-confirm]').disabled"));
  assert.match(await evaluate("document.querySelector('[data-stick-confirm]').textContent"),/Need \$5 more/);
  await capturePressure('short');
  await pauseBrowser();
  await transfer(room,'silver','green',5,'top-up');
  await pick();
  await click('[data-stick-confirm]');
  await waitUntil("!pendingTeamCommand&&state.interactionEvents.some(e=>e.status==='open'&&e.payload.classAbility==='stick-up')");
  await pauseBrowser();
  const root=pending(read());
  assert.equal(balance(read(),'green'),0);
  await settle(room,root.id);
  assert.ok(player(read().state,'green').inventory.some(i=>i.id===blue.id));
  assert.equal(balloon(read(),'blue'),undefined);
  assert.equal(balance(read(),'blue'),balance(before,'blue')+2000);
  t.diagnostic('Green was $5 short, received a top-up and spent exactly $5,000 on Blue’s purchase.');

  const copy=actor.offers(read(),'red').find(o=>o.mode==='quick'&&o.abilityId==='rocket-grunt.stick-up');
  assert.ok(copy);
  await open('red');
  await evaluate(live);
  const box='#liveRefereePanel [data-mode=quick]';
  for(const text of ['Gold','Air Balloon']){
    const index=await evaluate(`Array.from(document.querySelectorAll('${box} [data-performance-pick]')).find(b=>b.innerText.includes('${text}'))?.dataset.performancePick`);
    assert.ok(index,await evaluate("els.liveRefereePanel.innerText.slice(0,500)"));
    await click(box+' [data-performance-pick="'+index+'"]');
  }
  await capturePressure('copy');
  assert.match(await evaluate(`document.querySelector('${box}').textContent`),/\$0 left.*Pay \$4,000/s);
  await click(box+' [data-performance-confirm]');
  await waitUntil("!pendingTeamCommand&&state.interactionEvents.some(e=>e.status==='open'&&e.actorPlayerId==='red')");
  await pauseBrowser();
  const taken=read(),copied=pending(taken);
  assert.equal(balance(taken,'red'),0);
  assert.equal(balance(taken,'gold'),balance(before,'gold')+1000);
  assert.equal(copied.payload.inventoryRecordId,gold.id);
  const blocked=await settle(room,copied.id,{responses:[{playerId:'gold',inventoryRecordId:'gold-shield'}]});
  assert.equal(blocked.resolution,'negated');
  assert.equal(balloon(read(),'gold').id,gold.id);
  assert.ok(actor.used(read(),'red'));
  assert.equal(balance(read(),'red'),0);
  assert.equal(balance(read(),'gold'),balance(taken,'gold'));
  t.diagnostic('Red paid the last $4,000 for Quick Change. Gold negated the copy and retained the Item. No refund or repeat fee.');
  for(const id of ['green','red'])await transfer(room,'silver',id,18000,'reimburse-'+id);
}

async function redirect(room){
  const {read,post,seat,click,evaluate,waitUntil,switchBrowserSeat,pauseBrowser,capturePressure,t}=room;
  await pauseBrowser();
  const g=read(),offer=ability.view(g,'silver');
  const original=offer?.rivals.find(r=>r.id==='gold')?.records.find(p=>p.id==='gold-party-3');
  assert.ok(original,JSON.stringify(offer)?.slice(0,380));
  const request={command:'dragons-presence',playerId:'silver',targetPlayerId:'gold',pokemonId:original.id,
    buffId:original.buffs[0].id,requestId:'presence'};
  await post('player-teams',seat('silver'),request);
  assert.ok((await post('player-teams',seat('silver'),request,{expectedVersion:0})).duplicate);
  const root=pending(read());
  assert.equal(balance(read(),'silver'),2000);
  const target='blue-party-3';
  let paid=false;
  await settle(room,root.id,{responses:[{playerId:'green',classAbility:'rookie-interference',replacementId:target}],
    onRedirectFee:async e=>{
      assert.equal(paid,false);
      assert.equal(e.paydayRedirect.amount,2000);
      assert.equal(e.payload.targetPokemonId,original.id);
      await post('referee/resolve-response',seat('green'),{activityId:e.id,playerId:'green',promptId:e.paydayRedirect.promptId,
        requestId:'wrong-seat',paydayChoice:'pay'},{status:403});
      await switchBrowserSeat(seat('silver'),{page:'battlePhase',panel:null});
      await evaluate(live);
      await capturePressure('redirect');
      assert.equal(await evaluate("document.querySelector('.live-referee-context-actor strong').textContent"),'Silver');
      assert.match(await evaluate("document.querySelector('[data-payday-redirect=pay]').textContent"),/\$2,000.*Blue/);
      assert.match(await evaluate("document.querySelector('[data-payday-redirect=keep]').textContent"),/Gold/);
      await click('[data-payday-redirect=pay]');
      await waitUntil("!!document.querySelector('[data-dragon-redirect]')");
      await click('[data-dragon-redirect]');
      await waitUntil("!pendingTeamCommand&&!document.querySelector('[data-dragon-redirect]')");
      await pauseBrowser();
      paid=true;
    }});
  assert.ok(paid);
  const done=read();
  assert.equal(balance(done,'silver'),0);
  assert.equal(balance(done,'gold'),balance(g,'gold')+1000);
  assert.equal(balance(done,'blue'),balance(g,'blue')+2000);
  const statuses=done.state.lingeringStatuses.filter(r=>r.type==='dragons-presence'&&r.sourceEffectId===root.id);
  assert.deepEqual(statuses.map(r=>r.targetPokemonId),[target]);
  t.diagnostic('Youngster redirected Master Class Dragon’s Presence. Silver paid the new stacked fee and selected the replacement buff.');
  await switchBrowserSeat(room.seats[0],{page:'battlePhase',panel:null});
  const saved=await evaluate("createPersistableStateSnapshot(state).interactionEvents.find(e=>e.payload?.classAbility==='dragons-presence')");
  assert.deepEqual(saved,done.state.interactionEvents.find(e=>e.id===root.id));
  assert.deepEqual(await evaluate("createPersistableStateSnapshot(state).lingeringStatuses.filter(r=>r.type==='dragons-presence')"),statuses);
}
async function play(room){
  room.seat=id=>room.seats.find(p=>p.id===id);
  await room.evaluate("saveState({immediate:true,immediateBackend:true});ensureBackendStateSavedBeforeAuthoritativeMutation()");
  for(const id of ['blue','blue','gold']){
    const item=player(room.read().state,id).inventory.find(i=>i.tokenDefinitionId==='payday');
    await token(room,id,item.id,{targetPlayerId:id});
  }
  room.afterFirstCircuit=thefts;
  await actions(room,{stickUp:false});
  await transfer(room,'silver','red',balance(room.read(),'silver')-3000,'last-fee');
  const lock=room.lockAndRevealTeams;
  room.lockAndRevealTeams=async(...args)=>{await redirect(room);return lock(...args);};
  await battle(room,{...base.helpers,splash:true});
  assert.equal(room.read().state.gym,4);
}
module.exports={...base,marker:'five-trainer-pressure',prepare,play};

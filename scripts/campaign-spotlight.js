'use strict';

const assert=require('node:assert/strict');
const base=require('./campaign-interference');
const {actions,battle}=require('./campaign-chaos').helpers;
const {player,record,token,settle}=require('./campaign-hostile-interactions').helpers;
const {transfer}=require('./campaign-debt');
const priority=require('../referee-priority');
const actor=require('../class-actor-response');
const role=g=>require('../class-ability-source').forClass(g.state,'red','Actor').record;
const balance=(g,id)=>player(g.state,id).balance;
const air=(g,id)=>player(g.state,id).inventory.find(i=>i.name==='Air Balloon');
const live="state.liveRefereeCollapsed=false;liveRefereeSetScreen('play');renderLiveRefereePanel()";
const fees=['blue','blue','gold','red','green'];

function prepare(game){
  base.prepare(game);
  const s=game.state;
  s.perkSystem.assignments.push({id:'blue-guard',playerId:'blue',perkId:'quick-guard',status:'active',series:s.series,gym:1});
  for(const id of fees){
    const items=player(s,id).inventory;
    items.push({id:id+'-pay-'+items.length,name:'Payday',tokenDefinitionId:'payday',type:'TOKEN'});
  }
}

async function passTo(room,id,target){
  for(let i=0;i<5;i++){
    const game=room.read(),e=game.state.interactionEvents.find(r=>r.id===id);
    const step=priority.currentInteractionPromptStep(e);
    const turn=priority.ensureInteractionPromptPriority(e,step,game.state);
    assert.ok(!turn.complete,'Missed '+target+' priority');
    const playerId=turn.currentPriorityPlayerId;
    if(playerId===target)return;
    await room.post('referee/pass',room.seat(playerId),{activityId:id,promptId:step.id,playerId,requestId:'before-'+target+i});
  }
  assert.fail('No response priority for '+target);
}

async function contest(room){
  const {read,seat,post,t,click,evaluate,waitUntil,switchBrowserSeat,pauseBrowser,captureSpotlight}=room;
  const open=async id=>{
    await switchBrowserSeat(seat(id),{page:'actionPhase',panel:null});
    await evaluate(live);
  };
  for(const [id,cash] of [['green',7000],['red',1000],['blue',3500]])
    await transfer(room,id,'silver',balance(read(),id)-cash,'limit-'+id);
  const start=read(),blue=air(start,'blue'),gold=air(start,'gold');
  const visit=require('../class-stick-up').view(start,'green');
  const command={command:'stick-up',playerId:'green',ownerId:'blue',inventoryId:blue.id,
    sourceId:visit.sourceId,visitId:visit.visitId,requestId:'theft'};
  await post('player-teams',seat('green'),command);
  assert.ok((await post('player-teams',seat('green'),command,{expectedVersion:0})).duplicate);
  const root=read().state.interactionEvents.find(e=>e.status==='open'&&e.payload.classAbility==='stick-up');
  assert.equal(balance(read(),'green'),2000);
  assert.equal(balance(read(),'blue'),5500);
  await passTo(room,root.id,'red');
  const offer=actor.offers(read(),'red').find(o=>o.mode==='steal');
  assert.ok(offer?.stickUp,'Missing Spotlight on Stick-Up');
  const pick=offer.stickUp.options.findIndex(o=>o.inventoryId===gold.id);
  assert.ok(pick>=0);
  const before=read();
  const forged={command:'actor-copy',mode:'steal',eventId:root.id,playerId:'red',followUp:offer.followUps[0],
    stickTarget:{visitId:offer.stickUp.visitId,picks:[{ownerId:'gold',inventoryId:gold.id}],fee:0,amount:0},requestId:'skip-fee'};
  await post('player-teams',seat('blue'),forged,{status:403});
  await post('player-teams',seat('red'),forged,{status:409});
  assert.equal(read().version,before.version);
  await open('red');
  const box='#liveRefereePanel [data-actor-panel][data-mode=steal]';
  assert.ok(await evaluate("!!document.querySelector('"+box+"')"),await evaluate("els.liveRefereePanel.innerText.slice(0,500)"));
  await evaluate("(()=>{const f=document.querySelector('"+box+" [data-actor-stick]');f.value='"+pick+"';f.dispatchEvent(new Event('change',{bubbles:true}))})()");
  assert.equal(await evaluate("document.querySelector('"+box+" [data-actor-role]').value"),'rocket-grunt.grunt-muscle');
  await captureSpotlight('takeover');
  assert.match(await evaluate("document.querySelector('[data-stick-review]').textContent"),/\$1,000 for Payday.*\$0 left/);
  assert.match(await evaluate("document.querySelector('"+box+" [data-actor-confirm]').textContent"),/1 Spotlight.*\$1,000/);
  for(const button of [box+' [data-actor-confirm]','[data-live-referee-no-response]']){
    assert.ok(await evaluate(`(()=>{const b=document.querySelector('${button}'),r=b.getBoundingClientRect();
      return b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))})()`),button+' must be clickable without scrolling');
  }
  await click(box+' [data-actor-confirm]');
  await waitUntil("!pendingTeamCommand&&state.interactionEvents.some(e=>e.payload?.actorCopy?.originalPlayerId==='green')");
  await pauseBrowser();
  const taken=read(),source=role(taken);
  assert.equal(source.spotlight,1);
  assert.equal(balance(taken,'red'),0);
  assert.equal(balance(taken,'gold'),balance(start,'gold')+1000);
  assert.equal(taken.state.interactionEvents.find(e=>e.id===root.id).payload.inventoryRecordId,gold.id);
  assert.equal(source.actorRoles.current.id,'rocket-grunt.grunt-muscle');
  t.diagnostic('Red took control, paid only the new Payday and gained Grunt Muscle.');
  assert.equal((await settle(room,root.id)).resolution,'resolved');
  assert.equal(air(read(),'red').id,gold.id);
  assert.equal(air(read(),'blue').id,blue.id);
  // Blue already passed on the original theft. Use a new declaration for Emergency Escape.
  const target={targetPlayerId:'red',targetPokemonId:'red-spare'};
  await token(room,'red','red-sub',target);
  await open('green');
  const attack=await room.declareBrowserToken('green','take-red','steal-token',target);
  await pauseBrowser();
  assert.equal(balance(read(),'green'),1000);
  await passTo(room,attack.id,'blue');
  await open('blue');
  await evaluate("window.confirm=m=>m.startsWith('Payday fee')&&m.includes('$1,000 to Green')");
  const escape='[data-emergency-escape=emergency-escape-immunity]';
  await captureSpotlight('mystic');
  assert.match(await evaluate("document.querySelector('"+escape+"').textContent"),/5,500.*1,000 Payday.*\$0 left/s);
  await click(escape);
  await waitUntil("state.interactionEvents.some(e=>e.status==='open'&&e.responses.some(r=>r.playerId==='blue'&&r.type!=='pass'))");
  await pauseBrowser();
  assert.equal(balance(read(),'blue'),0);
  assert.equal(balance(read(),'red'),1000);
  const resolved=await settle(room,attack.id,{responses:[{playerId:'green',inventoryRecordId:'green-counter'}]});
  assert.equal(resolved.resolution,'negated');
  const final=read();
  assert.equal(balance(final,'green'),0);
  assert.equal(balance(final,'blue'),2000);
  assert.equal(air(final,'blue').id,blue.id);
  assert.equal(air(final,'red').id,gold.id);
  assert.equal(air(final,'gold'),undefined);
  assert.deepEqual(role(final),source);
  assert.equal(record(final.state,'red-spare').trainerId,'red');
  const shield=g=>g.state.lingeringStatuses.find(s=>s.type==='substitute-attached');
  assert.equal(shield(final).status,'active');
  const restored=player(final.state,'green').inventory.filter(i=>i.id==='take-red');
  assert.equal(restored.length,1);
  assert.equal(restored[0].tokenRuntimeState.kind,'cooldown');
  assert.equal(restored[0].tokenRuntimeState.cooldownGyms,1);
  t.diagnostic('Blue spent the last $5,500 on Emergency Escape. Counterspell returned Steal on cooldown and left Substitute intact.');

  await open('gold');
  const next=await room.declareBrowserToken('gold','take-silver','steal-token',{targetPlayerId:'blue',targetPokemonId:'blue-spare'});
  await pauseBrowser();
  await passTo(room,next.id,'blue');
  assert.equal(balance(read(),'blue'),4000);
  await open('blue');
  await captureSpotlight('short');
  assert.ok(await evaluate("document.querySelector('"+escape+"').disabled"));
  assert.match(await evaluate("document.querySelector('"+escape+"').textContent"),/Need \$1,500 more/);
  await evaluate("window.confirm=m=>m.startsWith('Payday fee')&&m.includes('$1,000 to Gold')");
  await click('[data-quick-guard]');
  await waitUntil("state.interactionEvents.some(e=>e.status==='open'&&e.responses.some(r=>r.perkId==='quick-guard'))");
  await pauseBrowser();
  const saved=await settle(room,next.id);
  assert.equal(saved.resolution,'negated');
  assert.equal(record(read().state,'blue-spare').trainerId,'blue');
  assert.ok(saved.responses.some(r=>r.perkId==='quick-guard'));
  assert.equal(balance(read(),'blue'),3000);
  await transfer(room,'silver','green',1000,'one-more');
  await token(room,'green','take-again',target);
  assert.equal(balance(read(),'green'),0);
  assert.equal(shield(read()).status,'consumed');
  assert.equal(record(read().state,'red-spare').trainerId,'red');
  t.diagnostic('Quick Guard saved Blue’s Abra with $1,500 missing for Mystic Immunity. A fresh Steal spent Red’s Substitute.');
  for(const id of ['green','red','blue'])await transfer(room,'silver',id,17000,'fund-'+id);
}

async function play(room){
  room.seat=id=>room.seats.find(s=>s.id===id);
  const declare=room.declareBrowserToken;
  room.declareBrowserToken=async(...args)=>{
    await room.evaluate("window.confirm=m=>m.startsWith('Payday fee')");
    return declare(...args);
  };
  await room.evaluate('saveState({immediate:true,immediateBackend:true});ensureBackendStateSavedBeforeAuthoritativeMutation()');
  for(const id of fees){
    const item=player(room.read().state,id).inventory.find(i=>i.tokenDefinitionId==='payday');
    await token(room,id,item.id,{targetPlayerId:id});
  }
  room.afterFirstCircuit=contest;
  await actions(room,{stickUp:false});
  await battle(room,{...base.helpers,splash:true});
  assert.equal(room.read().state.gym,4);
}
module.exports={...base,marker:'five-trainer-spotlight',prepare,play};

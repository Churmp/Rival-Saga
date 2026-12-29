'use strict';
const assert=require('node:assert/strict');
const research=require('./campaign-research');
const {player,settle,token}=require('./campaign-hostile-interactions').helpers;
const classes=require('../class-ability-source');
const inventory=(s,id)=>player(s,id).inventory;
const workshop=(s,id)=>classes.forAbility(s,id,'ruin-maniac.workshop');
const promotion=id=>({command:'declare-class-perk',playerId:id,perkId:'promotion',assignmentId:id+'-change',
  className:id==='gold'?'Plasma Grunt':'Professor'});
const wave={clientId:'c35',declarationId:'before-collection',claimKey:'before-collection',declaringPlayerId:'silver',
  effectContractId:'cold-wave',inventoryRecordId:'freeze-gold',draftSelections:{}};
const craft={command:'ruin-workshop',playerId:'blue',color:'Green',tmId:'tm-aqua-ring'};
const fusion={command:'fusion-wicked',playerId:'blue',pokemonId:'red-party-2'};

function prepareHandoff(s,now){
  research.prepareHandoff(s,now);
  for(const playerId of ['gold','blue']){
    s.perkSystem.assignments.push({id:playerId+'-change',playerId,perkId:'promotion',status:'active',usesRemaining:1});
  }
  // Guarantee a second available recipe during Workshop responses, with enough
  // Red and Blue to answer Dirty Trick, regardless of the two research draws.
  const blue=inventory(s,'blue');
  for(const color of ['Green','Blue'])blue.push({id:'blue-'+color+'-3',name:color+' Shard',type:'SHARD',color});
  inventory(s,'silver').push({id:'freeze-gold',name:'Cold Wave',type:'TOKEN',tokenDefinitionId:'cold-wave'});
}
prepareHandoff.opening=research.prepareHandoff.opening;

async function interrupt({read,seat,post}){
  const before=read();
  assert.ok(require('../perk-lucky-shards').pending(before.state));
  await post('provisional-declarations',seat('silver'),wave,{status:409});
  await post('perk',seat('gold'),{...promotion('gold'),requestId:'early-promotion'},{status:409});
  assert.equal(read().version,before.version);
}

async function promote(room,id){
  const {post,read,seat}=room;
  const before=read(),command={...promotion(id),requestId:'promote-'+id};
  await post('perk',seat(id),command);
  const event=read().state.interactionEvents.find(e=>e.status==='open'&&e.payload.perkId==='promotion');
  assert.ok(event);
  assert.equal((await settle(room,event.id)).resolution,'resolved');
  const done=read();
  assert.equal(player(done.state,id).trainerClass,command.className);
  assert.ok((await post('perk',seat(id),command,{expectedVersion:before.version})).duplicate);
  assert.equal(read().version,done.version);
}

async function play(room){
  await research.throughShopping(room,interrupt);
  const {read,post,seat,switchBrowserSeat,evaluate,click,waitUntil,advance,t}=room;
  const original=read().state;
  const old=inventory(original,'gold').find(i=>i.sourceType==='class-ruin-research');
  const choice={...craft,playerId:'gold',color:old.color,tmId:{Red:'tm-earthquake',Blue:'tm-ice-beam',Green:'tm-aqua-ring'}[old.color]};
  const shop=async id=>{
    await switchBrowserSeat(seat(id));
    await click('[data-game-ribbon="shop"]');
    await waitUntil("!!document.querySelector('#shopView')?.getClientRects().length");
  };
  const select=async command=>{
    const selector='[data-ruin-workshop='+command.color+']';
    await waitUntil('!!document.querySelector("'+selector+'")').catch(async err=>{
      const detail=await evaluate(`JSON.stringify([activePlayer()?.id,currentPrivateGameplayView()?.ruinWorkshop,pokemonBuildDataReady(),state.activePage,els.shopView?.innerText.slice(0,250)])`);
      throw Error(err.message.split('\n')[0]+' '+detail);
    });
    assert.equal(await evaluate(`(()=>{
      const f=document.querySelector('${selector}');f.closest('details').open=true;
      f.elements.tm.value='${command.tmId}';f.elements.tm.dispatchEvent(new Event('change',{bubbles:true}));
      return f.elements.tm.value;
    })()`),command.tmId);
  };
  await shop('gold');
  await select(choice);
  const cold=await token(room,'silver','freeze-gold',{targetPlayerId:'gold',choiceKind:'class'});
  assert.equal(cold.resolution,'resolved');
  for(const step of ['suppressed','replaced']){
    if(step==='replaced')await promote(room,'gold');
    const g=read();
    assert.ok(!workshop(g.state,'gold'));
    assert.equal(workshop(g.state,'blue')?.kind,'secondary');
    await post('player-teams',seat('gold'),{...choice,requestId:step},{status:409});
    assert.equal(read().version,g.version);
    assert.deepEqual(inventory(g.state,'gold'),inventory(original,'gold'));
    await shop('gold');
    assert.equal(await evaluate("document.querySelectorAll('[data-ruin-workshop]').length"),0);
    await room.pauseBrowser();
  }
  assert.ok(classes.forAbility(read().state,'gold','plasma-grunt.dirty-trick'));
  t.diagnostic('Cold Wave and Promotion blocked before Shard collection. A prepared recipe failed after suppression and replacement. Copied access remained.');
  const before=read(),bag=inventory(before.state,'blue');
  const payment=bag.filter(i=>i.color==='Green').slice(0,3);
  assert.equal(payment.length,3,JSON.stringify(bag.map(i=>[i.name,i.color])));
  assert.deepEqual(require('../class-ruin-shards').workshop(before,'blue').colors.slice(-2),['Blue','Green']);
  assert.ok(require('../class-shard-fusion').view(before,'blue').targets.some(p=>p.id===fusion.pokemonId));
  const start=async()=>{
    await shop('blue');
    await select(craft);
    await click('[data-ruin-workshop=Green] button[type=submit]');
    await waitUntil("!pendingTeamCommand&&state.interactionEvents.some(e=>e.status==='open'&&e.payload?.tokenId==='ruin-workshop')");
    const g=read(),d=g.undoFoundation.decisions.findLast(d=>d.type==='undoRuinWorkshop'&&d.status==='available');
    assert.deepEqual(d.spent.map(r=>r.item),payment);
    assert.deepEqual(inventory(g.state,'blue'),bag.filter(i=>!payment.some(p=>p.id===i.id)));
    const command={...craft,requestId:g.playerTeamReceipts.at(-1).requestId};
    assert.ok((await post('player-teams',seat('blue'),command,{expectedVersion:0})).duplicate);
    assert.equal(read().version,g.version);
    return d;
  };
  const first=await start();
  await shop('blue');
  const pending=read();
  assert.ok((await evaluate('currentPrivateGameplayView().ruinWorkshop')).some(r=>r.colors.includes('Blue')));
  assert.ok(await evaluate("!!document.querySelector('[data-workshop-wait]')&&!document.querySelector('[data-ruin-workshop]')"));
  await post('perk',seat('blue'),{...promotion('blue'),requestId:'interrupt-workshop'},{status:409});
  await post('player-teams',seat('blue'),{...fusion,requestId:'during-workshop'},{status:409});
  await post('player-teams',seat('blue'),{...craft,requestId:'duplicate-workshop'},{status:409});
  assert.equal(read().version,pending.version);
  await room.pauseBrowser();
  const undo={command:'undo',decisionId:first.id,requestId:'restore-shards'};
  await post('undo',seat('gold'),undo);
  assert.deepEqual(inventory(read().state,'blue'),bag);
  assert.ok((await post('undo',seat('gold'),undo,{expectedVersion:0})).duplicate);
  await promote(room,'blue');
  assert.ok(read().state.classStateByPlayerId.blue.starterResearchReceipt.selection.length===3);
  assert.equal(workshop(read().state,'blue')?.kind,'secondary');
  const second=await start();
  await room.pauseBrowser();
  const outcome=await settle(room,second.activityId,{responses:[
    {playerId:'gold',classAbility:'dirty-trick',call:'heads'},
    {playerId:'blue',paymentSource:'fusion-negate'}
  ]});
  assert.equal(outcome.resolution,'resolved');
  const crafted=read();
  const negate=['Red','Blue'].flatMap(color=>bag.filter(i=>i.color===color).slice(0,2));
  assert.deepEqual(inventory(crafted.state,'blue').filter(i=>i.type==='SHARD'),
    bag.filter(i=>i.type==='SHARD'&&![...payment,...negate].some(copy=>copy.id===i.id)));
  assert.equal(inventory(crafted.state,'blue').filter(i=>i.id===second.item.id).length,1);
  assert.ok(!inventory(crafted.state,'blue').some(i=>i.id===first.item.id));
  t.diagnostic('Workshop held exact payment during responses, survived reload, blocked a second activation and returned all copies on correction. Professor acquired three starters.');
  await shop('gold');
  await advance('End Shopping','shop','endGym');
  const end=read();
  const boundary=end.undoFoundation.decisions.findLast(d=>d.type==='undoRefereeBoundary'&&d.status==='available');
  assert.equal(require('../referee-boundary-undo').reason(end,boundary),'');
  await room.pauseBrowser();
  await post('undo',seat('gold'),{command:'undo',decisionId:boundary.id,requestId:'undo-end-shop'});
  assert.equal(workshop(read().state,'blue')?.kind,'secondary');
  assert.deepEqual(inventory(read().state,'blue'),inventory(crafted.state,'blue'));
  await shop('gold');
  await advance('End Shopping','shop','endGym');
  await advance('Start Gym 2','start','preGym');
  await switchBrowserSeat(seat('blue'));
  const s=read().state;
  assert.equal(s.gym,2);
  assert.ok(!workshop(s,'blue'));
  assert.equal(inventory(s,'blue').filter(i=>i.id===second.item.id).length,1);
  assert.deepEqual(s.classStateByPlayerId.blue.starterResearchReceipt,crafted.state.classStateByPlayerId.blue.starterResearchReceipt);
  assert.ok(s.pokemonRecords.find(p=>p.id==='gold-party-2').effectBuffs.some(b=>b.sourceType==='class-ruin-research'));
  t.diagnostic('Dirty Trick met Shard Fusion. End Shopping, undo and replay retained the exact TM and starters across copied Class expiry.');
}
module.exports={marker:research.marker,prepareHandoff,play,sabotage:research.sabotage};

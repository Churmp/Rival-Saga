'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),M=require('../victory-road-mortgage'),E=require('../victory-road-entitlements');
function fixture(){const g=require('./pandaemonium-test-fixture').fixture('risk',3,'mortgage-the-future');g.victoryRoad.rolls[0].riskMode='reward';g.state.seriesOrder=['Kanto','Johto'];return g;}
const choice={gateId:'training',sliceId:'starter-pack'};
test('Mortgage bypasses placement Gate exclusions only with a recorded parent handoff',()=>{
 const g=fixture(),parent=g.victoryRoad.rolls[0];assert.ok(!require('../victory-road-runtime').gatePool(parent.placement).some(g=>g.id==='chaos'));
 assert.equal(M.options(g,parent).some(p=>p.sliceId==='pandaemonium'&&p.status==='available'),false);
 g.state.globalPokemonRules={abra:{name:'Abra',status:'Banned'}};
 const r=M.execute(g,'a',{command:'choose-mortgage',playerId:'a',rollId:parent.id,requestId:'chaos',expectedVersion:g.version,choices:[{gateId:'chaos',sliceId:'pandaemonium'}]},'now');assert.equal(r.ok,true,r.reason);
 const child=r.game.victoryRoad.rolls.find(r=>r.mortgageParentId);assert.equal(M.isReplacement(r.game,child),true);assert.equal(M.isReplacement(g,child),false);
 assert.throws(()=>require('../post-roll-victory-road').read(r.game,{kind:'victory-road',rollId:child.id,stage:'slice'}),/only its inner random/);
});
test('Mortgage Normal Token paid Reroll preserves reward identity, placement floor and whole-use undo',()=>{
 const R=require('../victory-road-rewards'),C=require('../victory-road-roll-commands'),g=fixture(),parent=g.victoryRoad.rolls[0];
 g.state.players[0].inventory=[{id:'rr',name:'Reroll',type:'TOKEN',tokenDefinitionId:'reroll-token'}];
 let r=R.execute(g,'a',{command:'choose-mortgage',playerId:'a',rollId:parent.id,requestId:'normal',expectedVersion:g.version,choices:[{gateId:'token',sliceId:'normal-token-combined'}]},'now');assert.equal(r.ok,true,r.reason);
 const original=JSON.parse(JSON.stringify(r.game)),child=original.victoryRoad.rolls.find(r=>r.mortgageParentId),before=structuredClone(child.tokenWheel);
 const c={command:'reroll-spin',playerId:'a',rollId:child.id,spinStage:'slice',tokenId:'rr',requestId:'reroll',expectedVersion:original.version};r=C.execute(original,'a',c,'now');assert.equal(r.ok,true,r.reason);
 let next=require('./referee-response-fixture').passAll(r.game);const event=next.state.interactionEvents.find(e=>e.payload?.tokenId==='reroll-token');next=require('../referee-auto-resolution').advance(next,event.id).game;
 assert.equal(next.state.interactionEvents.find(e=>e.id===event.id).status,'resolved');const updated=next.victoryRoad.rolls.find(r=>r.id===child.id);assert.equal(updated.sliceId,'normal-token-combined');assert.ok(require('../victory-road-token-wheel').pool(child.placement).some(t=>t.id===updated.tokenWheel.landing.tokenId));assert.equal(updated.sliceRevision,child.sliceRevision+1);
 const decision=next.undoFoundation.decisions.at(-1),u=require('../undo-commands').execute(next,'host',{command:'undo-referee-use',decisionId:decision.id,requestId:'undo-normal',expectedVersion:next.version},'later');assert.equal(u.ok,true,u.error);assert.deepEqual(u.game.victoryRoad.rolls.find(r=>r.id===child.id).tokenWheel,before);assert.ok(u.game.state.players[0].inventory.some(t=>t.id==='rr'));
 const key=Object.keys(u.game.postRollReplay)[0],landing=updated.tokenWheel.landing;
 assert.deepEqual(u.game.postRollReplay[key],{slotId:landing.id,tokenId:landing.tokenId});
 for(const retained of [u.game.postRollReplay[key],landing.id]){
   const restored=JSON.parse(JSON.stringify(u.game));restored.postRollReplay[key]=retained;
   const replay=C.execute(restored,'a',{...c,requestId:'again',expectedVersion:restored.version},'later');
   assert.ok(replay.ok,replay.reason);
   const pending=require('./referee-response-fixture').passAll(replay.game);
   const done=require('../referee-auto-resolution').advance(pending,pending.state.interactionEvents[0].id);
   assert.ok(!done.error,done.error);
   assert.deepEqual(done.game.victoryRoad.rolls.find(r=>r.id===child.id).tokenWheel,updated.tokenWheel);
 }

});
test('Mortgage Token Draft uses the ordinary draft and collection pipeline',()=>{
 const R=require('../victory-road-rewards'),C=require('../victory-road-roll-commands');let g=fixture();let seq=0;
 function run(api,command,rollId,extra={}){const r=api.execute(g,'a',{command,playerId:'a',rollId,requestId:'draft-'+(++seq),expectedVersion:g.version,...extra},'now');assert.equal(r.ok,true,r.reason);g=r.game;}
 run(R,'choose-mortgage',g.victoryRoad.rolls[0].id,{choices:[{gateId:'token',sliceId:'token-draft'}]});const id=g.victoryRoad.rolls[1].id;
 run(R,'draw-token-draft',id);run(C,'accept-spin',id,{spinStage:'token-draft'});run(R,'claim',id,{choices:g.victoryRoad.rolls[1].tokenDraft.slice(0,3).map(tokenId=>({tokenId}))});assert.equal(g.victoryRoad.grants.at(-1).items.length,3);
});
test('authenticated Mortgage command delivers the child through its existing production reward resolver',()=>{
 const g=fixture(),id=g.victoryRoad.rolls[0].id,R=require('../victory-road-rewards'),c={command:'choose-mortgage',playerId:'a',rollId:id,requestId:'choose',expectedVersion:g.version,choices:[choice]};
 assert.equal(R.execute(g,'unknown',c,'now').ok,false);assert.equal(R.execute(g,'a',{...c,expectedVersion:-1},'now').ok,false);
 const r=R.execute(g,'a',c,'now');assert.equal(r.ok,true,r.reason);assert.equal(R.execute(r.game,'a',c,'now').duplicate,true);
 const loaded=JSON.parse(JSON.stringify(r.game)),child=loaded.victoryRoad.rolls.find(r=>r.mortgageParentId===id);
 const claim=R.execute(loaded,'a',{command:'claim',playerId:'a',rollId:child.id,requestId:'claim-child',expectedVersion:loaded.version,choices:[]},'now');assert.equal(claim.ok,true,claim.reason);
 assert.equal(claim.game.victoryRoad.rolls.find(r=>r.id===child.id).rewardStatus,'completed');assert.equal(claim.game.victoryRoad.forfeitures.length,1);
 assert.match(M.reason(claim.game,loaded.victoryRoad.mortgagePatches[id]),/replacement/);
});
test('Mortgage names a reward without rerolling Gate/Shiny or mutating the original; safe untouched undo',()=>{
 const g=fixture(),parent=g.victoryRoad.rolls[0],before=structuredClone(g),r=M.handoff(g,parent.id,choice,'now');assert.deepEqual(g,before);
 assert.equal(r.game.victoryRoad.rolls[1].sliceId,'starter-pack');assert.equal(r.game.victoryRoad.rolls[1].shiny,false);assert.equal(r.game.victoryRoad.rolls[0].sliceId,'mortgage-the-future');assert.equal(r.game.victoryRoad.forfeitures.length,1);
 assert.deepEqual(M.reverse(r.game,r.patch).victoryRoad.rolls,before.victoryRoad.rolls);assert.throws(()=>M.handoff(r.game,parent.id,choice,'later'),/unfinished/);
});
test('Mortgage rejects recursion and distinguishes unfinished integration from gameplay ineligibility',t=>{
 const g=fixture(),id=g.victoryRoad.rolls[0].id;
 assert.throws(()=>M.handoff(g,id,{gateId:'risk',sliceId:'mortgage-the-future'},'now'),/non-recursive/);
 const classy={gateId:'identity',sliceId:'classy'};
 assert.equal(M.handoff(g,id,classy,'now').patch.child.sliceId,'classy');
 // Exercise the missing-adapter boundary independently of the live catalog.
 const eligibility=require('../victory-road-eligibility'),forRoll=eligibility.forRoll;
 t.mock.method(eligibility,'forRoll',(game,roll)=>slice=>
   roll.gateId==='identity' && slice==='classy'?undefined:forRoll(game,roll)(slice));
 assert.throws(()=>M.handoff(g,id,classy,'now'),/not gameplay-ineligible/);
 assert.ok(M.options(g,g.victoryRoad.rolls[0]).some(o=>o.status==='pending-integration'));
});
test('Mortgage preserves generated replacement outcomes against parent undo',()=>{
 const g=fixture(),r=M.handoff(g,g.victoryRoad.rolls[0].id,choice,'now');r.game.victoryRoad.grants=[{rollId:r.patch.child.id,reversedAt:'later'}];assert.match(M.reason(r.game,r.patch),/generated outcomes/);
});
for(const cross of [false,true])test('Mortgage forfeits only the next base reward, preserving extra rolls '+cross,()=>{
 const g=fixture();if(cross){g.state.gym=9;const result=g.state.gymResults[0];result.key='Kanto:G9';result.gym=9;g.state.phaseState={'Kanto:G9':{currentPhase:'battle-results',flowState:'victoryRoad'}};for(const r of [...g.victoryRoad.rolls,...g.victoryRoad.entitlements])r.gym=9;}
 const parent=g.victoryRoad.rolls[0],r=M.handoff(g,parent.id,choice,'now'),next=JSON.parse(JSON.stringify(r.game));next.state.series=cross?'Johto':'Kanto';next.state.gym=cross?1:2;
 const result={...next.state.gymResults[0],id:'next-result',series:next.state.series,gym:next.state.gym,key:next.state.series+':G'+next.state.gym};next.state.gymResults.unshift(result);
 next.state.phaseState={[result.key]:{currentPhase:'battle-results',flowState:'victoryRoad'}};
 next.victoryRoad=E.prepare(next,'next');next.victoryRoad=E.issueExtra(next,{sourceId:'unrelated',playerId:parent.playerId},'next');
 const available=E.available(next,parent.playerId);assert.equal(available.find(e=>e.source==='base').status,'forfeited');assert.equal(available.find(e=>e.source==='extra').status,'earned');assert.equal(E.validForfeiture(next,available.find(e=>e.source==='base')),true);
 assert.match(M.reason(next,r.patch),/forfeiture/);
});

test('Drag Under on a Mortgage Normal Token rerolls its Token and retains the exact result after undo',async()=>{
 const g=fixture();g.state.players=g.state.players.slice(0,1);
 const result=M.execute(g,'a',{command:'choose-mortgage',playerId:'a',rollId:g.victoryRoad.rolls[0].id,requestId:'normal',expectedVersion:g.version,choices:[{gateId:'token',sliceId:'normal-token-combined'}]},'now');
 assert.ok(result.ok,result.reason);await require('./drag-under-reward-fixture')(result.game,'slice');
});

test('House Odds on a Mortgage Normal Token rerolls its Token and retains the exact result after undo',()=>{
 const g=fixture();g.state.players=g.state.players.slice(0,1);
 const result=M.execute(g,'a',{command:'choose-mortgage',playerId:'a',rollId:g.victoryRoad.rolls[0].id,requestId:'normal',expectedVersion:g.version,choices:[{gateId:'token',sliceId:'normal-token-combined'}]},'now');
 assert.ok(result.ok,result.reason);require('./house-odds-fixture')(result.game);
});

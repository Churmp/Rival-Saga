'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const master=require('../victory-road-game-master'),api=require('../victory-road-rewards');
const fixture=()=>require('./pandaemonium-test-fixture').fixture('chaos',4,'game-master');
const claim=g=>({command:'claim',playerId:'a',rollId:g.victoryRoad.rolls[0].id,expectedVersion:g.version,requestId:'master-claim'});
test('Confirmed Game Master setup replaces natural generation and runs only the selected Event',()=>{
 const original=fixture(),g=api.execute(original,'a',claim(original),'now').game;
 g.state.gym=2;g.state.currentPhase='start';g.state.phaseState={'Kanto:G2':{currentPhase:'start'}};
 const effect=g.state.lingeringStatuses[0],setup=effect.payload.setup;
 Object.assign(setup,{gymKey:'Kanto:G2',modifierOffers:[{modifierId:'extended-hours',parameters:{}}]});
 const event=require('../event-catalog.json').entries.find(e=>e.earliestGym<=2&&e.latestGym>=2&&e.id!=='great-reset');
 const commands=require('../game-master-commands'),body={command:'confirm',effectId:effect.id,playerId:'a',eventId:event.id,modifierIds:['extended-hours'],requestId:'confirm',expectedVersion:g.version};
 assert.equal(commands.execute(g,'b',body,'now').status,403);
 assert.equal(commands.execute(g,'a',{...body,modifierIds:['forged']},'now').status,409);
 const delegated=structuredClone(g);
 const takeover=require('../trainer-control').change(delegated,{id:'host'},{command:'take',playerId:'a',expectedVersion:g.version,requestId:'take-master'},'now');
 assert.ok(takeover.changed);
 const pick={...body,expectedVersion:delegated.version};
 assert.equal(commands.execute(delegated,'a',pick,'now').status,403);
 const hostChoice=commands.execute(delegated,'host',pick,'now');
 assert.ok(hostChoice.ok,hostChoice.error);
 assert.equal(hostChoice.game.state.lingeringStatuses[0].payload.setup.eventId,event.id);
 const confirmed=commands.execute(g,'a',body,'now');assert.equal(confirmed.ok,true,confirmed.error);
 assert.equal(commands.execute(confirmed.game,'a',body,'retry').duplicate,true);
 const reopened=commands.execute(confirmed.game,'a',{...body,command:'reopen',requestId:'reopen',expectedVersion:confirmed.game.version},'later');assert.equal(reopened.ok,true,reopened.error);assert.equal(reopened.game.state.lingeringStatuses[0].payload.setup.status,'pending');
 let game=confirmed.game;const inputs=require('../opening-modifier-adapters').openingInputs(game.state);
 game.openingFlowLedger={id:'opening',gymKey:'Kanto:G2',profile:'weighted',stage:'gym-start',order:['a','b'],cursor:0,history:[],receipts:[],draws:[],generation:require('../modifier-selection').create({id:'generation',gameId:game.id,series:'Kanto',gym:2,...inputs,now:'now'})};
 const opening=require('../opening-flow-commands');
 const step=requestId=>{const r=opening.execute(game,'host',{command:'advance',gymKey:'Kanto:G2',requestId,expectedVersion:game.version},{now:'later',random:()=>.5});assert.equal(r.ok,true,r.reason);game=r.game;};
 step('enter-modifiers');step('modifiers');assert.equal(game.openingFlowLedger.generation.instances.filter(i=>i.source==='game-master').length,1);
 assert.equal(game.openingFlowLedger.generation.attempts.length,0);
 step('events');assert.deepEqual(game.gymEventEngine.procedures.map(p=>p.eventId),[event.id]);
 assert.equal(commands.execute(game,'a',{...body,command:'reopen',requestId:'late-reopen',expectedVersion:game.version},'later').status,409);
});
test('Old Game Master City access recovers once without restoring closed grants or trusting the browser',()=>{
 const initial=fixture(),g=api.execute(initial,'a',claim(initial),'now').game;
 delete g.victoryRoad.grants[0].gameMasterCityGrants;delete g.state.temporaryActionGrants;
 const command={command:'recover-city',effectId:g.state.lingeringStatuses[0].id,playerId:'a',requestId:'recover',expectedVersion:g.version};
 const commands=require('../game-master-commands'),result=commands.execute(g,'a',command,'later');assert.equal(result.ok,true,result.error);
 assert.equal(result.game.state.temporaryActionGrants.length,9);assert.equal(g.state.temporaryActionGrants,undefined);
 assert.equal(commands.execute(result.game,'a',command,'retry').duplicate,true);assert.equal(commands.execute(g,'b',command,'later').status,403);
 result.game.state.temporaryActionGrants[0].status='closed';
 const second=commands.execute(result.game,'a',{...command,requestId:'again',expectedVersion:result.game.version},'later');assert.equal(second.game.state.temporaryActionGrants[0].status,'closed');
 const restored=api.execute(result.game,'host',{...claim(initial),command:'undo-reward',requestId:'undo',expectedVersion:result.game.version},'later');assert.equal(restored.ok,false);
});
test('Game Master City access covers three Gyms across Series, retains closure and undoes the exact grants',()=>{
 const g=fixture();g.state.seriesOrder=['Kanto','Johto'];
 const runtime=require('../temporary-action-runtime'),state=master.apply({...g.state,gym:9},g.victoryRoad.rolls[0],undefined,'now').state;
 assert.equal(state.temporaryActionGrants.length,9);assert.equal(runtime.available(state,'a').length,0);
 state.series='Johto';state.gym=1;assert.equal(runtime.available(state,'a').length,9);assert.equal(runtime.available(state,'b').length,0);
 const grant=runtime.available(state,'a').find(g=>g.type==='black-market');runtime.finish(state,grant.id,'visit',()=>{throw Error('No closure roll');},'later');
 assert.equal(runtime.available(state,'a').length,8);
 state.gym=2;assert.equal(runtime.available(state,'a').length,8);state.gym=3;assert.equal(runtime.available(state,'a').length,8);
 state.gym=4;assert.equal(runtime.available(state,'a').length,0);
 const fresh=api.execute(g,'a',claim(g),'now').game;
 const undo=api.execute(fresh,'host',{...claim(g),command:'undo-reward',requestId:'undo-city',expectedVersion:fresh.version},'later');
 assert.equal(undo.ok,true,undo.reason);assert.equal(undo.game.state.temporaryActionGrants.length,0);
});
test('Game Master reservation starts at acceptance, not a discarded landing; later Gyms remain eligible',()=>{
 const g=fixture(),roll=g.victoryRoad.rolls[0],other={...roll,id:'other',playerId:'b'};
 delete roll.sliceAcceptedAt;g.victoryRoad.rolls.push(other);delete other.sliceAcceptedAt;
 assert.equal(master.reservationReason(g,roll),'');
 other.sliceAcceptedAt='accepted';assert.match(master.reservationReason(g,roll),/already controls/);
 assert.equal(require('../victory-road-eligibility').forRoll(g,roll)('game-master'),false);
 assert.equal(master.reservationReason(g,{...roll,gym:2}),'');
 other.sliceId='migration';assert.equal(master.reservationReason(g,roll),'');
});
test('Game Master rejects stale competing acceptance and claims without mutation',()=>{
 const g=fixture(),roll=g.victoryRoad.rolls[0];g.victoryRoad.rolls.push({...roll,id:'other',playerId:'b'});
 const before=structuredClone(g);assert.equal(api.execute(g,'a',claim(g),'now').ok,false);assert.deepEqual(g,before);
 delete roll.sliceAcceptedAt;
 const r=require('../victory-road-roll-commands').execute(g,'a',{command:'accept-spin',playerId:'a',rollId:roll.id,spinStage:'slice',requestId:'second-accept',expectedVersion:g.version},'later');
 assert.equal(r.ok,false);assert.match(r.reason,/already controls/);assert.equal(roll.sliceAcceptedAt,undefined);
});
test('Game Master retains reservation after reward undo and through Gym 9, without blocking a later award Gym',()=>{
 const g=fixture(),c=claim(g),awarded=api.execute(g,'a',c,'now').game;
 const undone=api.execute(awarded,'host',{...c,command:'undo-reward',requestId:'undo',expectedVersion:awarded.version},'later').game;
 assert.match(master.reservationReason(undone,{...g.victoryRoad.rolls[0],id:'rival'}),/already controls/);
 g.victoryRoad.rolls[0].gym=9;assert.match(master.reservationReason(g,{...g.victoryRoad.rolls[0],id:'rival'}),/already controls/);
 assert.equal(master.reservationReason(g,{...g.victoryRoad.rolls[0],id:'rival',series:'Johto',gym:1}),'');
});
test('Game Master authoritative award, exact retry, reload and host correction',()=>{
 const g=fixture(),c=claim(g),r=api.execute(g,'a',c,'now');assert.equal(r.ok,true,r.reason);
 assert.equal(r.game.state.lingeringStatuses.length,1);assert.equal(api.execute(r.game,'a',c,'again').duplicate,true);
 const loaded=JSON.parse(JSON.stringify(r.game));assert.equal(master.pending(loaded.state).length,0);
 const undone=api.execute(loaded,'host',{...c,command:'undo-reward',requestId:'undo',expectedVersion:loaded.version},'later');assert.equal(undone.ok,true,undone.reason);
 assert.deepEqual(undone.game.state.lingeringStatuses,[]);assert.equal(undone.game.victoryRoad.rolls[0].rewardStatus,'pending');
});
test('Game Master requires accepted source, correct owner, no client setup injection',()=>{
 const g=fixture(),c=claim(g);assert.equal(api.execute(g,'b',c,'now').ok,false);
 assert.equal(api.execute(g,'a',{...c,choices:[{eventId:'forged'}]},'now').ok,false);
 delete g.victoryRoad.rolls[0].sliceAcceptedAt;assert.equal(api.execute(g,'a',c,'now').ok,false);
});
test('Game Master covers exactly the next three Gyms and carries source identity across Series',()=>{
 const g=fixture();g.state.seriesOrder=['Kanto','Johto'];g.state.gym=9;
 const r=master.apply(g.state,g.victoryRoad.rolls[0],undefined,'now');
 assert.equal(master.active(r.state,'a').length,0);
 for(let gym=1;gym<=4;gym++){const s={...r.state,series:'Johto',gym};assert.equal(master.active(s,'a').length,gym<=3?1:0);assert.equal(master.pending(s).length,gym===1?1:0);}
 assert.equal(master.active({...r.state,series:'Johto',gym:1},'b').length,0);
 assert.match(master.reason({...r.state,series:'Johto',gym:1},r.effect),/award Gym/);
});
test('Game Master rejects forged snapshots and dependent award undo',()=>{
 const original=fixture(),g=api.execute(original,'a',claim(original),'now');assert.equal(g.ok,true,g.reason);
 const next=structuredClone(g.game.state);next.lingeringStatuses[0].payload.setup.status='completed';
 assert.match(api.snapshotConflict(g.game,next),/Game Master/);
 assert.match(master.reason(next,g.game.state.lingeringStatuses[0]),/setup/);
 assert.equal(master.snapshotConflict(g.game,structuredClone(g.game.state)),'');
});
test('Pending Game Master cannot be bypassed by advancing ordinary opening',()=>{
 const original=fixture(),g=api.execute(original,'a',claim(original),'now').game;
 g.state.gym=2;g.state.phaseState={'Kanto:G2':{currentPhase:'start'}};
 g.openingFlowLedger={gymKey:'Kanto:G2',stage:'incoming',history:[],receipts:[]};
 const r=require('../opening-flow-commands').execute(g,'host',{command:'advance',gymKey:'Kanto:G2',expectedVersion:g.version,requestId:'advance'},{now:'later'});
 assert.equal(r.ok,false);assert.match(r.reason,/Game Master/);
});

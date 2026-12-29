'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),purge=require('../modifier-inventory-purge'),choice=require('../class-presence-choice');
test('Inventory Purge preflight permits initial game saves without prior state',()=>{
 assert.equal(purge.preflight({state:null},{series:'Kanto',gym:1},'now'),false);
 assert.equal(purge.preflight({state:{series:'Kanto',gym:1}},null,'now'),false);
});
function fixture(secondary=false){
 const modifier={id:'purge',modifierId:'inventory-purge',status:'active',gymKey:'Kanto:G2',createdAt:'2026-01-01',parameters:{markedTokenIds:['a1','a2','b1']}};
 const state={series:'Kanto',gym:2,currentPhase:'shop',phaseState:{'Kanto:G2':{currentPhase:'shop',flowState:'shopping'}},players:['a','b'].map(id=>({id,siteUserId:id,trainerClass:'Ace Trainer',trainerClassInstanceId:id,inventory:(id==='a'?['a1','a2']:['b1']).map(id=>({id,type:'TOKEN',name:'Reroll'}))})),classStateByPlayerId:Object.fromEntries(['a','b'].map(id=>[id,{className:'Ace Trainer',instanceId:id,presence:2,presenceGymKey:'Kanto:G2'}])),modifierInstances:[modifier],log:[]};
 if(secondary){state.players[0].trainerClass='Fisherman';state.classStateByPlayerId.a={className:'Fisherman',instanceId:'a'};Object.assign(require('./double-major-test-fixture')(state,'a','Ace Trainer'),{presence:2,presenceGymKey:'Kanto:G2'});}
 return {version:1,members:[{userId:'host',role:'owner'}],state};
}
for(const secondary of [false,true])test('Inventory Purge collects owners before spending; primary/secondary '+secondary,()=>{
 let g=fixture(secondary),incoming=structuredClone(g.state);incoming.phaseState['Kanto:G2'].flowState='endGym';assert.equal(purge.preflight(g,incoming,'now'),true);
 const select=(protect)=>{const e=g.state.interactionEvents.find(e=>e.status==='open'),p=e.payload.presencePending,c={playerId:p.playerId,activityId:e.id,protect,requestId:p.playerId,expectedVersion:g.version};assert.equal(choice.execute(g,'host',c).status,403);const r=choice.execute(JSON.parse(JSON.stringify(g)),p.playerId,c,'now');assert.ok(r.ok,r.error);g=r.game;};
 select(true);assert.equal(g.state.players[0].inventory.length,2);select(false);assert.equal(purge.preflight(g,incoming,'now'),false);
 const previous=structuredClone(g.state),patch={items:[],log:[]};g.state.phaseState['Kanto:G2'].flowState='endGym';purge.settle(g,g.state.modifierInstances[0],patch,'now',previous);
 assert.equal(g.state.players[0].inventory.length,2);assert.equal(g.state.players[1].inventory.length,0);assert.equal((secondary?g.state.doubleMajor.byPlayerId.a:g.state.classStateByPlayerId.a).presence,1);
 if(secondary){require('../modifier-double-major').settle(g,g.state.modifierInstances[1],patch);assert.equal(patch.doubleMajor.before.byPlayerId.a.presence,2);assert.equal(patch.doubleMajor.after,null);}
 const merged=structuredClone(previous);merged.phaseState['Kanto:G2'].flowState='endGym';assert.equal(require('../referee-lifecycle').merge(merged,patch),true);assert.deepEqual(merged.players,g.state.players);
});
test('Inventory Purge does not offer Presence for used or absent marked Tokens',()=>{const g=fixture();g.state.players[1].inventory=[];g.state.tokenConsumptions=['a1','a2'].map(tokenId=>({tokenId,status:'restored',consumedAt:'2026-01-02'}));const next=structuredClone(g.state);next.phaseState['Kanto:G2'].flowState='endGym';assert.equal(purge.preflight(g,next,'now'),false);assert.equal(g.state.interactionEvents,undefined);});

for(const secondary of [false,true])for(const first of ['inventory-purge','trade-deadline'])test('Combined Gym-end Presence reserves sequential counters and merges undo patches '+secondary+' '+first,()=>{
 let g=fixture(secondary);g.state.players.forEach(p=>p.balance=5000);g.state.modifierInstances.push({id:'deadline',modifierId:'trade-deadline',status:'active',gymKey:'Kanto:G2'});
 g.state.modifierInstances.sort((a,b)=>a.modifierId===first?-1:b.modifierId===first?1:0);
 const shared=require('../gym-end-presence'),incoming=structuredClone(g.state);incoming.phaseState['Kanto:G2'].flowState='endGym';assert.equal(shared.preflight(g,incoming,'now'),true);
 let count=0;
 while(g.state.interactionEvents.some(e=>e.status==='open')){
  const event=g.state.interactionEvents.find(e=>e.status==='open'),pending=event.payload.presencePending;
  const body={playerId:pending.playerId,activityId:event.id,protect:true,requestId:'choice-'+count++,expectedVersion:g.version};
  assert.equal(choice.execute(g,'host',body).status,403);const result=choice.execute(JSON.parse(JSON.stringify(g)),pending.playerId,body,'now');assert.equal(result.ok,true,result.error);assert.equal(choice.execute(result.game,pending.playerId,body,'again').duplicate,true);g=result.game;
  assert.equal(g.state.classStateByPlayerId.b.presence,2);assert.equal(g.state.players[1].balance,5000);
 }
 assert.equal(count,4);assert.equal(shared.preflight(g,incoming,'now'),false);
 const previous=structuredClone(g.state),patch={items:[],log:[]};g.state.phaseState['Kanto:G2'].flowState='endGym';
 for(const modifier of g.state.modifierInstances){if(modifier.modifierId==='inventory-purge')purge.settle(g,modifier,patch,'now',previous);if(modifier.modifierId==='trade-deadline')require('../modifier-trade-deadline').settle(g,modifier,patch,'now',previous);}
 assert.equal(g.state.players[0].inventory.length,2);assert.equal(g.state.players[1].inventory.length,1);assert.equal(g.state.players[0].balance,5000);assert.equal(g.state.classStateByPlayerId.b.presence,0);
 const merged=structuredClone(previous);merged.phaseState['Kanto:G2'].flowState='endGym';assert.equal(require('../referee-lifecycle').merge(merged,patch),true);assert.deepEqual(merged.players,g.state.players);assert.deepEqual(merged.classStateByPlayerId,g.state.classStateByPlayerId);
 assert.equal(patch.fields.filter(p=>p.key==='classStateByPlayerId').length,1);
});
test('One Presence cannot protect two Gym-end losses',()=>{
 let g=fixture();g.state.players.forEach(p=>p.balance=5000);for(const p of Object.values(g.state.classStateByPlayerId))p.presence=1;
 g.state.modifierInstances.push({id:'deadline',modifierId:'trade-deadline',status:'active',gymKey:'Kanto:G2'});const shared=require('../gym-end-presence'),incoming=structuredClone(g.state);incoming.phaseState['Kanto:G2'].flowState='endGym';shared.preflight(g,incoming,'now');
 for(let i=0;i<2;i++){const e=g.state.interactionEvents.find(e=>e.status==='open'),p=e.payload.presencePending;const r=choice.execute(g,p.playerId,{playerId:p.playerId,activityId:e.id,protect:true,requestId:'one-'+i,expectedVersion:g.version},'now');assert.equal(r.ok,true,r.error);g=r.game;}
 assert.equal(g.state.interactionEvents.some(e=>e.status==='open'),false);
 const previous=structuredClone(g.state),patch={items:[],log:[]};g.state.phaseState['Kanto:G2'].flowState='endGym';purge.settle(g,g.state.modifierInstances[0],patch,'now',previous);require('../modifier-trade-deadline').settle(g,g.state.modifierInstances[1],patch,'now',previous);assert.deepEqual(g.state.players.map(p=>p.balance),[2000,2000]);
});
test('Trade Deadline excludes qualified traders and Ceasefire without Presence',()=>{
 const g=fixture();g.state.modifierInstances=[{id:'deadline',modifierId:'trade-deadline',status:'active',gymKey:'Kanto:G2'}];g.state.transactions=[{id:'trade',status:'completed'}];g.undoFoundation={decisions:[{type:'undoServerTransaction',status:'available',series:'Kanto',gym:2,tradeId:'trade',before:{pokemon:[{id:'mon',trainerId:'a'}]},after:{trade:{status:'completed',fromPlayerId:'a',toPlayerId:'b'},pokemon:[{id:'mon',trainerId:'b'}]}}]};
 const incoming=structuredClone(g.state);incoming.phaseState['Kanto:G2'].flowState='endGym';assert.equal(require('../gym-end-presence').preflight(g,incoming,'now'),false);
 g.undoFoundation.decisions=[];g.state.modifierInstances.push({id:'peace',modifierId:'ceasefire',status:'active',gymKey:'Kanto:G2'});assert.equal(require('../gym-end-presence').preflight(g,incoming,'now'),false);
});

test('Inventory Purge lets the affected owner keep both marked Tokens with one Guardian',()=>{
 let game=fixture();game.state.classStateByPlayerId={};
 const guardian=require('../guardian-angel');
 game.state.lingeringStatuses=[guardian.apply({...game.state,gym:1},{id:'award',playerId:'a'},'award').effect];
 const incoming=structuredClone(game.state);incoming.phaseState['Kanto:G2'].flowState='endGym';
 assert.equal(purge.preflight(game,incoming,'now'),true);
 const event=game.state.interactionEvents.at(-1),answer={playerId:'a',activityId:event.id,pokemonIds:['a'],expectedVersion:game.version,requestId:'save-both'};
 const handled=require('../guardian-choice').execute(game,'a',answer,'now');assert.ok(handled.ok,handled.error);game=handled.game;
 assert.equal(guardian.available(game.state,'a').length,1);
 const previous=structuredClone(game.state),patch={items:[],log:[]};
 game.state.phaseState['Kanto:G2'].flowState='endGym';
 purge.settle(game,game.state.modifierInstances[0],patch,'now',previous);
 assert.equal(guardian.available(game.state,'a').length,0);
 assert.deepEqual(game.state.players.map(p=>p.inventory.length),[2,0]);
 assert.equal(patch.fields.find(f=>f.key==='lingeringStatuses').before[0].payload.uses[JSON.stringify(['Kanto',2])],undefined);
});

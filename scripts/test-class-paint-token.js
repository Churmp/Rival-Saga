'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const paint=require('../class-paint-token'),runtime=require('../token-inventory-runtime');
const choice={playerId:'a',targetPlayerId:'b',inventoryId:'source',copyId:'paint-copy',sourceId:'paint-action'};
function game(){
  const g=require('./class-elemental-fixture')('Painter');
  g.state.players.push({id:'b',inventory:[{id:'source',name:'Immunity',type:'TOKEN',tokenDefinitionId:'immunity',quantity:3,
    classLease:{playerId:'b'},privateNote:'source only'}]});
  return g;
}
test('Paint copies exactly one rival Token and preserves its definition without copying account or Class data',()=>{
  const g=game(),s=g.state,before=structuredClone(s);
  const item=paint.snapshot(s,choice,'now');
  assert.deepEqual(s,before);
  assert.equal(item.tokenDefinitionId,'immunity');
  assert.equal(item.quantity??1,1);assert.equal(item.privateNote,undefined);assert.equal(item.classLease,undefined);
  assert.equal(item.tokenRuntimeState.ownerPlayerId,'a');assert.equal(item.tokenRuntimeState.sourceTokenId,'source');
  assert.throws(()=>paint.snapshot(s,{...choice,targetPlayerId:'a'},'now'),/another trainer/);
  s.lingeringStatuses.push({id:'ward',type:'safeguard',targetPlayerId:'b',status:'active',series:'Kanto',gym:3});
  assert.throws(()=>paint.snapshot(s,choice,'now'),/Safeguard/);
  s.players[0].inventory.push(item);
  assert.equal(require('../action-phase-balance').resaleEligible(item),false);
  const trade=require('../transaction-commands').execute(g,'alice',{command:'offer',playerId:'a',requestId:'trade',expectedVersion:g.version,
    draft:{fromPlayerId:'a',toPlayerId:'b',tokens:[{tokenRecordId:item.id}]}});
  assert.match(trade.error,/Painted Tokens cannot be traded/);
});

test('Counterspell restores a spent Painted Token on cooldown, and Gym cleanup expires just the copy',()=>{
  const s=game().state,ctx={series:'Kanto',gym:3,phase:'action'};
  const item=paint.snapshot(s,choice,'now');
  assert.equal(runtime.itemAvailability(item,ctx).ok,true);
  s.tokenConsumptions=[{id:'consumed',playerId:'a',status:'consumed',inventoryItem:item}];
  const restored=runtime.restoreConsumedToken(s,{...ctx,ownerPlayerId:'a',consumptionId:'consumed',restoringResponseId:'counter'});
  assert.equal(restored.id,item.id);assert.equal(runtime.itemAvailability(restored,ctx).status,'cooldown');
  const lifecycle=require('../referee-lifecycle');
  assert.deepEqual(lifecycle.settle(s,'same-gym').items,[]);
  const loaded=JSON.parse(JSON.stringify(s));loaded.phaseState['Kanto:G3']={currentPhase:'shop',flowState:'endGym'};
  assert.equal(runtime.itemAvailability(restored,{...ctx,gym:4}).status,'expired');
  const patch=lifecycle.settle(loaded,'end-of-gym');
  assert.deepEqual(patch.items.map(row=>row.before),[restored]);
  assert.deepEqual(loaded.players[0].inventory,[]);
  assert.deepEqual(loaded.players[1].inventory,s.players[1].inventory);
  assert.deepEqual(lifecycle.settle(loaded,'again').items,[]);
});

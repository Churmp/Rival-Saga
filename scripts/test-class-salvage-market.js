'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const commands=require('../shop-commands'),undo=require('../undo-commands'),orders=require('../shop-orders');
const fixture=require('./mechanic-shop-fixture'),settle=require('./shop-order-test-settlement');
const sale=(id,assignmentId,quantity=1)=>({shopType:'salvage',id,assignmentId,quantity});
function draft(game,lines){
  return commands.execute(game,'alice',{command:'edit-order',playerId:'a',requestId:'edit',expectedOrder:[],
    expectedVersion:game.version,lines},'now');
}
for(const copied of [false,true])test('Salvage Market sells exact inventory, settles once and restores the order on undo, copied='+copied,()=>{
  const game=fixture(copied),player=game.state.players[0],source=require('../perk-sell-mechanic').salvageSource(game.state,'a');
  player.inventory=[{id:'x',type:'TM',catalogId:'tm-strength',name:'Strength',price:1},
    {id:'y',type:'ITEM',catalogId:'item-scope-lens',name:'Scope Lens'},
    {id:'z',type:'TOKEN',catalogId:'iron-ball-curse',name:'Iron Ball Curse',quantity:3}];
  const inventory=structuredClone(player.inventory);
  const lines=[sale('x',source),sale('y',source),sale('z',source,2)];
  const edited=draft(game,lines);assert.ok(edited.ok,edited.error);
  const saved=settle(JSON.parse(JSON.stringify(edited.game))),owner=saved.state.players[0];
  assert.equal(owner.balance-player.balance,8000);
  assert.deepEqual(owner.inventory,[{...inventory[2],quantity:1}]);
  assert.equal(saved.state.moneyLedger[0].sourceType,'class-salvage-market');
  const decision=saved.undoFoundation.decisions.at(-1),cmd={command:'undo',decisionId:decision.id,requestId:'undo',expectedVersion:saved.version};
  assert.equal(undo.execute(saved,'alice',cmd,'later').status,403);
  const reverted=undo.execute(saved,'host',cmd,'later');assert.ok(reverted.ok,reverted.error);
  assert.deepEqual(reverted.game.state.players[0].inventory,inventory);
  assert.deepEqual(orders.orders(reverted.game).a,lines);
});
test('Salvage rechecks suppression, exact source, quantity and competing sales before payment',()=>{
  const game=fixture(),p=game.state.players[0];p.perks=['The Sell Mechanic'];
  p.inventory=[{id:'tm',catalogId:'tm-strength',type:'TM'},{id:'orb',catalogId:'iron-ball-curse',type:'TOKEN',quantity:2}];
  game.state.lingeringStatuses.push({type:'fully-paralyzed-resource',status:'active',targetPlayerId:'a',
    payload:{resourceId:'orb',useSeries:'Kanto',useGym:3}});
  const perk={shopType:'sale',id:'tm',quantity:1,assignmentId:'legacy-perk:a:the-sell-mechanic'};
  for(const lines of [[sale('orb','primary',2)],[sale('tm','other')],[sale('tm','primary'),perk]])
    assert.equal(draft(game,lines).ok,false);
  const edited=draft(game,[perk,sale('orb','primary')]);assert.ok(edited.ok,edited.error);
  const changed=structuredClone(edited.game);changed.state.players[0].trainerClass='Sage';
  assert.throws(()=>settle(changed),/Salvage Market/);
  const suppressed=structuredClone(edited.game);
  suppressed.state.lingeringStatuses.push({id:'cold',type:'cold-wave-suppression',status:'active',series:'Kanto',gym:3,
    targetPlayerId:'a',payload:{suppressedSystem:'class',suppressedClassInstanceId:'primary'}});
  assert.throws(()=>settle(suppressed),/Salvage Market/);
  require('./payday-test-helper').attach(edited.game);
  const saved=settle(edited.game);
  assert.equal(saved.undoFoundation.decisions.at(-1).salePaymentIds?.length||0,0);
  assert.equal(saved.state.players[0].inventory[0].quantity,1);
  assert.equal(saved.state.players[0].balance,edited.game.state.players[0].balance+1500+3000);
  const result=undo.execute(saved,'host',{command:'undo',decisionId:saved.undoFoundation.decisions.at(-1).id,
    requestId:'mixed-undo',expectedVersion:saved.version},'later');
  assert.ok(result.ok,result.error);
  assert.deepEqual(result.game.state.players,edited.game.state.players);
});

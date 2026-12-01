"use strict";
const assert=require('node:assert/strict');
function attach(game){
 const s=game.state; if(!s.players.some(p=>p.id==='payee'))s.players.push({id:'payee',name:'Payee',inventory:[]});
 for(const p of s.players)p.balance=5000;
 require('../token-control-effects.js').resolvePayday(s,{actorPlayerId:'payee',targetPlayerId:'payee',sourceEffectId:'payday-fixture'});
 return game;
}
function verify(game, commands, command){
 attach(game); const before=structuredClone(game);
 const poor=structuredClone(game);poor.state.players.find(p=>p.id===command.playerId).balance=999;
 assert.equal(commands.execute(poor,'actor',command,'now').ok,false);assert.equal(poor.state.players.find(p=>p.id===command.playerId).balance,999);
 let result=commands.execute(game,'actor',command,'now');assert.equal(result.ok,true,result.error);assert.deepEqual(game,before);
 const paid=JSON.parse(JSON.stringify(result.game));
 assert.equal(paid.state.players.find(p=>p.id===command.playerId).balance,4000);assert.equal(paid.state.players.find(p=>p.id==='payee').balance,6000);
 assert.equal(commands.execute(paid,'actor',command,'later').duplicate,true);
 const decision=paid.undoFoundation.decisions.find(d=>d.directPaydayPaymentIds?.length);
 const body={command:'undo',decisionId:decision.id,requestId:'payday-undo',expectedVersion:paid.version};
 const undo=require('../undo-commands.js');
 const spent=structuredClone(paid);spent.state.players.find(p=>p.id==='payee').balance--;
 assert.equal(undo.execute(spent,'host',body,'later').ok,false);
 result=undo.execute(paid,'host',body,'later');assert.equal(result.ok,true,result.error);
 assert.equal(result.game.state.players.find(p=>p.id===command.playerId).balance,5000);
 assert.equal(result.game.state.players.find(p=>p.id==='payee').balance,5000);
 assert.equal(undo.execute(result.game,'host',body,'later').duplicate,true);
 return paid;
}
module.exports={attach,verify};

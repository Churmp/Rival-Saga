'use strict';
const assert=require('node:assert/strict');
const base=require('./campaign-interference');
const {actions,battle}=require('./campaign-chaos').helpers;
const {player,token}=require('./campaign-hostile-interactions').helpers;

function prepare(game){
  base.prepare(game);
  for(const [owner,id,name,tokenDefinitionId] of [
    ['blue','blue-fee-1','Payday','payday'],['blue','blue-fee-2','Payday','payday'],
    ['gold','gold-fee','Payday','payday'],['green','green-fee','Payday','payday'],
    ['green','hazard','Infestation','infestation'],['green','hazard-2','Infestation','infestation'],
    ['red','guard-red','Safeguard','safeguard'],['red','second-wave','Cold Wave','cold-wave']
  ])player(game.state,owner).inventory.push({id,type:'TOKEN',name,tokenDefinitionId});
}

async function play(room){
  const {read,seats,evaluate,t}=room;
  room.seat=id=>seats.find(p=>p.id===id);
  const declare=room.declareBrowserToken;
  const prompts=[];
  room.declareBrowserToken=async(...args)=>{
    await evaluate("window.fees=[];window.confirm=m=>{if(!m.startsWith('Payday fee'))return false;fees.push(m);return true}");
    const event=await declare(...args);
    prompts.push(...await evaluate("window.fees"));
    return event;
  };
  await evaluate("saveState({immediate:true,immediateBackend:true});ensureBackendStateSavedBeforeAuthoritativeMutation()");
  for(const [id,owner] of [['blue-fee-1','blue'],['blue-fee-2','blue'],['gold-fee','gold']]){
    const e=await token(room,owner,id,{targetPlayerId:owner});
    assert.equal(e.resolution,'resolved');
  }
  const before=read().state;
  const stopped=await token(room,'green','blockade',{targetPlayerId:'blue'},{defender:'blue'});
  assert.equal(stopped.resolution,'negated');
  assert.equal(prompts.length,1);
  assert.match(prompts[0],/\$2,000 to Blue/);
  const s=read().state;
  assert.equal(player(s,'blue').balance-player(before,'blue').balance,2000-4500);
  assert.equal(player(s,'green').balance-player(before,'green').balance,-2000);
  assert.equal(s.moneyLedger.filter(m=>m.sourceType==='payday'&&m.linkedEventId===stopped.id).length,2);
  t.diagnostic('Two stacked Paydays charged once even though Mystic paid to negate Blockade.');
  await actions(room,{copyTheft:true,theftFees:{blue:2000,gold:1000}});
  await battle(room,{splash:true,...base.helpers});
  const next=read().state;
  assert.equal(next.moneyLedger.filter(m=>m.playerId==='green'&&m.sourceLabel==='Advance Payment'&&m.amount===40000).length,1);
  assert.equal(require('../cash-income').quote(next,'green',3000).amount,1500);
  assert.equal(next.lingeringStatuses.filter(r=>r.type==='payday'&&r.status==='active').length,0);
  await require('./campaign-debt')(room);
}
module.exports={...base,marker:'five-trainer-finance',prepare,play,
  sanctuary:(key,id)=>key==='Kanto:G3'&&({red:'insurance-policy',blue:'guardian-angel',gold:'witness-protection'})[id],
  riskReward:(key,id)=>key==='Kanto:G3'&&id==='green'&&'advance-payment'};

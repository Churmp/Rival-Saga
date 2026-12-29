'use strict';
const assert=require('node:assert/strict');
const relay=require('./campaign-relay');
const extra={
  gold:['stubborn','fan-favorite','old-reliable'],
  green:['homegrown','specialist-bonus'],
  blue:['pokerus'],
  silver:['iron-wall','interest','hype-sponsor'],
  red:['cursed-blessing','fresh-rotation']
};
function prepare(game){
  relay.prepare(game);
  const s=game.state;
  for(const [playerId,ids] of Object.entries(extra))for(const perkId of ids){
    s.perkSystem.assignments.push({id:playerId+'-'+perkId,playerId,perkId,status:'active',series:s.series,gym:1});
  }
}
async function play(room){
  const {read,t,settleGym}=room;
  const payments=[];
  const checks=async(...args)=>{
    const paid=await settleGym(...args);
    const s=read().state;
    payments.push(paid.id);
    assert.equal(s.gymResults.filter(r=>!r.undone&&r.id===paid.id).length,1);
    const levels=s.pokemonRecords.flatMap(p=>p.effectBuffs||[]).filter(b=>b.sourceType==='party-level-perk');
    assert.equal(new Set(levels.map(b=>b.id)).size,levels.length);
    for(const id of ['homegrown','pokerus','iron-wall']){
      const count=levels.filter(b=>b.perkId===id&&Number(b.gym)===Number(s.gym)).length;
      t.diagnostic('Gym '+s.gym+' '+id+' grants '+count);
      if(id==='iron-wall'){
        const kos=new Map();
        for(const b of args[1]){
          const lineup=b.player1Id==='silver'?b.player1Pokemon:b.player2Id==='silver'?b.player2Pokemon:[];
          for(const mon of lineup)kos.set(mon.pokemonId,(kos.get(mon.pokemonId)||0)+Number(mon.kos));
        }
        assert.equal(kos.size,6);
        const earned=s.pokemonRecords.filter(p=>p.effectBuffs?.some(b=>b.perkId===id&&b.gym===s.gym));
        assert.deepEqual(earned.map(p=>p.id).sort(),[...kos.keys()].filter(k=>!kos.get(k)).sort());
      }else assert.equal(count,6);
    }
    const shields=s.lingeringStatuses.filter(r=>r.type==='old-reliable'&&r.status==='active'&&r.gym===s.gym+1);
    assert.ok(shields.length>0);
    assert.equal(new Set(shields.map(r=>r.targetPokemonId)).size,shields.length);
    for(const row of paid.placements){
      assert.equal(new Set((row.perkPayout||[]).map(p=>p.perkId)).size,(row.perkPayout||[]).length);
    }
    t.diagnostic('Gym '+s.gym+' shields '+shields.length+' payout perks '+paid.placements.flatMap(r=>(r.perkPayout||[]).map(p=>p.perkId)).join(', '));
    return paid;
  };
  let retries=0;
  const post=async(route,seat,body,options)=>{
    if(route!=='department-store'||body.command!=='buy')return room.post(route,seat,body,options);
    const expectedVersion=read().version;
    const result=await room.post(route,seat,body,options);
    const after=read();
    const duplicate=await room.post(route,seat,body,{expectedVersion});
    assert.equal(duplicate.duplicate,true);
    // A stale tab cannot turn the same receipt into another discounted purchase.
    await room.post(route,seat,{...body,useShopRegular:body.useShopRegular?undefined:true},{status:409,expectedVersion:after.version});
    await room.post(route,seat,{...body,requestId:body.requestId+'-stale'},{status:409,expectedVersion});
    const saved=read();
    assert.equal(saved.version,after.version);
    assert.deepEqual(saved.state.moneyLedger,after.state.moneyLedger);
    assert.deepEqual(saved.state.players,after.state.players);
    retries++;
    return result;
  };
  await relay.play({...room,post,settleGym:checks});
  assert.ok(retries>=10);
  t.diagnostic(retries+' purchases resisted duplicate charges, changed discounts and stale requests.');
  const s=read().state;
  assert.equal(new Set(payments).size,2);
  assert.equal(s.gym,5);
  for(const p of s.players){
    const cash=s.moneyLedger.filter(r=>r.playerId===p.id&&!r.undone).reduce((total,r)=>{
      const delta=r.direction==='spend'?-Math.abs(r.amount):r.amount;
      assert.equal(r.balanceAfter-r.balanceBefore,delta,r.sourceType);
      return total+delta;
    },30000);
    assert.equal(p.balance,cash,p.id);
  }
  assert.ok(s.players.every(p=>Number.isSafeInteger(p.balance)&&p.balance%5===0));
  assert.equal(s.lingeringStatuses.filter(r=>r.type==='old-reliable'&&r.gym===4&&r.status==='active').length,0);
  t.diagnostic('Gym 5 balances '+s.players.map(p=>p.id+' '+p.balance).join(', '));
}
module.exports={...relay,marker:'five-trainer-qa2-stack',prepare,play};

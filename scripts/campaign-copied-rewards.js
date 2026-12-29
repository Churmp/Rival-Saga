'use strict';

const assert=require('node:assert/strict');
const cascade=require('./campaign-cascade');
const {player}=require('./campaign-hostile-interactions').helpers;
const classes=require('../class-ability-source');
const perks=require('../perk-runtime');
const borrowed=[
  ['green','blue','Blackbelt','battle-pass','blackbelt.fighting-draw','blackbelt.priority-training'],
  ['blue','gold','Fisherman','elite-sponsor','fisherman.cold-storage','fisherman.school-of-fish']
];
function prepare(game){
  cascade.prepare(game);
  const s=game.state;
  // Reconstruct two Gym 1 awards with the reward authority. The donors have
  // changed Classes since then. No live Class, Perk or clock edits during play.
  for(const [id,primary] of [['blue','Mystic'],['green','Rocket Grunt']]){
    player(s,id).trainerClass=s.classStateByPlayerId[id].className=primary;
  }
  const earlier=structuredClone(s);
  earlier.gym=1;
  for(const [,donor,name] of borrowed)player(earlier,donor).trainerClass=earlier.classStateByPlayerId[donor].className=name;
  let history=earlier;
  const now='2026-12-10T12:00:00Z';
  for(const [id,donor,className,perkId,ability] of borrowed){
    const roll={gateId:'identity',sliceId:'dual-citizenship',id:'dual-'+id,playerId:id,sliceAcceptedAt:now};
    history=require('../victory-road-class-access').apply({state:history},roll,[{playerId:donor,className,perkId}],now).state;
    player(s,id).perks=history.players.find(p=>p.id===id).perks;
    history.perkSystem.assignments.push({id:'keep-'+id,playerId:id,perkId:'master-class',masterClassAbilityId:ability,status:'active'});
  }
  s.doubleMajor=history.doubleMajor;
  s.perkSystem=history.perkSystem;
  for(const [id,,,perkId,ability] of borrowed){
    assert.equal(classes.forAbility(s,id,ability)?.instanceId,'vr-class-access:dual-'+id);
    assert.ok(perks.has(s,id,perkId));
  }
}
async function claimRoster(room){
  await cascade.claimRoster({...room,duringComparison:async()=>{
    const game=room.read();
    const green=room.seats.find(p=>p.id==='green');
    await room.post('player-teams',green,{command:'blackbelt-training',playerId:'green',choice:'skip',kind:'priority-training',requestId:'interrupt-copy'},{status:409});
    assert.equal(room.read().version,game.version);
  }});
}
async function play(room){
  await cascade.play({...room,settleGym:async(...args)=>{
    const paid=await room.settleGym(...args);
    const green=paid.placements.find(p=>p.playerId==='green');
    assert.deepEqual(green.perkPayout.filter(p=>p.perkId==='battle-pass').map(p=>p.amount),[1700]);
    return paid;
  }});
  const {state:s}=room.read();
  assert.equal(s.gym,4);
  for(const [id,donor,className,perkId,ability,lost] of borrowed){
    assert.ok(!classes.forClass(s,id,className));
    assert.equal(classes.forAbility(s,id,ability)?.instanceId,'master-class:keep-'+id);
    assert.ok(!classes.forAbility(s,id,lost));
    assert.ok(!perks.has(s,id,perkId));
    assert.ok(perks.has(s,donor,perkId));
    await room.switchBrowserSeat(room.seats.find(p=>p.id===id));
    assert.equal(await room.evaluate("SagaClassAbilitySource.forAbility(state,'"+id+"','"+ability+"')?.instanceId"),'master-class:keep-'+id);
    assert.equal(await room.evaluate("!!SagaClassAbilitySource.forAbility(state,'"+id+"','"+lost+"')"),false);
  }
  assert.ok(!s.doubleMajor);
  assert.equal(s.moneyLedger.filter(r=>r.gym===3&&r.sourceType==='elite-sponsor'&&r.playerId==='blue').length,1);
  const grants=s.pokemonRecords.filter(p=>p.acquisitionMetadata?.ability==='fighting-draw');
  assert.equal(grants.length,2);
  assert.ok(grants.every(p=>p.acquisitionMetadata.classInstanceId==='vr-class-access:dual-green'));
  assert.equal(s.blackbeltTrainingUses.filter(r=>r.classInstanceId==='vr-class-access:dual-green').length,2);
  const rules=require('../team-rule-context');
  for(const use of s.blackbeltTrainingUses){
    const grant=rules.findPokemon(s,use.pokemonId).effectBuffs.find(r=>r.sourceEffectId===use.id);
    assert.equal(rules.grantIsActive(s,grant),use.kind==='priority-training');
    if(use.kind==='limit-break-training'){
      const cost=s.lingeringStatuses.find(r=>r.sourceEffectId===use.id&&r.type==='instance-restrict');
      assert.ok(cost?.payload.voluntaryTrainingCost);
      assert.ok(require('../token-control-effects').statusIsActive(cost,{series:s.series,gym:s.gym,phase:'action',seriesOrder:s.seriesOrder}));
    }
  }
  room.t.diagnostic('Both copied Classes and borrowed Perks expired. Master Class retained exactly one ability each across reconnects.');
}
module.exports={...cascade,marker:'five-trainer-copied-rewards',prepare,claimRoster,play};

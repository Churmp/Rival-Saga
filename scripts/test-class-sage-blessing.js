'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const sage=require('../class-sage-blessing'),payment=require('../gym-payment-commands');
const reload=g=>JSON.parse(JSON.stringify(g));
const pay=(g,command='pay',extra={})=>payment.execute(g,'host',{command,requestId:command+g.version,expectedVersion:g.version,gymKey:'Kanto:G3',...extra},new Date().toISOString());
function fixture(){
  const g=require('./ruin-research-fixture').researchGame(),s=g.state;
  s.players[0].trainerClass=s.classStateByPlayerId.ninja.className='Sage';
  s.pokemonRecords[1].sageBlessings=1;
  s.pokemonRecords[2].sageBlessings=2;
  return g;
}
test('Blessing only accepts a fresh owner choice during unpaid Battle Results',()=>{
  const game=fixture(),option=sage.view(game,'ninja').pokemon[0];
  const choose=g=>sage.execute(g,'owner',{command:'sage-blessing',playerId:'ninja',
    pokemonId:option.id,reward:'',requestId:'blessing-'+g.version,expectedVersion:g.version});
  for(const phase of ['start','action','battle','shop']){
    const other=reload(game);
    other.state.currentPhase=other.state.phaseState['Kanto:G3'].currentPhase=phase;
    const before=reload(other);
    assert.equal(sage.view(other,'ninja'),undefined);
    assert.equal(choose(other).status,409);
    assert.deepEqual(other,before);
  }
  const chosen=choose(game);
  assert.ok(chosen.ok,chosen.error);
  const paid=pay(reload(chosen.game));
  assert.ok(paid.ok,paid.reason);
  const saved=reload(paid.game);
  assert.equal(sage.view(saved,'ninja'),undefined);
  assert.equal(choose(saved).status,409);
  assert.deepEqual(saved,reload(paid.game));
});
for(const count of [0,1,2])test('Blessing '+(count+1)+' and Divine Favor survive reload and reverse once',()=>{
  let g=fixture();
  const option=sage.view(g,'ninja').pokemon[count],reward=option.options[0]||'';
  assert.equal(option.count,count);
  if(count)assert.ok(reward);
  const cmd={command:'sage-blessing',playerId:'ninja',requestId:'pick',expectedVersion:g.version,pokemonId:option.id,reward};
  assert.equal(pay(g).ok,false);
  assert.equal(sage.execute(g,'host',cmd).status,403);
  for(const bad of [{expectedVersion:-1},{pokemonId:'a-1'},{reward:'Wonder Guard'}])
    assert.equal(sage.execute(g,'owner',{...cmd,...bad}).ok,false);
  const chosen=sage.execute(g,'owner',cmd);assert.ok(chosen.ok,chosen.error);
  g=reload(chosen.game);
  assert.ok(sage.execute(g,'owner',cmd).duplicate);
  assert.equal(sage.view(g,'ninja'),undefined);
  const result=pay(g);assert.ok(result.ok,result.reason);
  const saved=reload(result.game),p=saved.state.pokemonRecords[count],paymentId=saved.gymPayments.payments[0].id;
  assert.equal(p.sageBlessings,count+1);
  const buffs=p.effectBuffs.filter(b=>b.sourceName==='Divine Favor');
  assert.deepEqual(buffs.map(b=>b.type),['levelBonus',...(!count?[]:[count===1?'moveGrant':'abilityGrant'])]);
  assert.equal(buffs[0].amount,1);
  if(count)assert.equal(buffs[1].abilityName||buffs[1].moveNames[0],reward);
  assert.match(saved.state.log[0].item,/Blessing/);
  const stale=reload(saved);stale.state.pokemonRecords[count].sageBlessings=0;
  assert.match(sage.snapshotConflict(saved,stale.state),/Blessing/);
  assert.equal(pay(stale,'undo',{paymentId}).ok,false);
  const undone=pay(saved,'undo',{paymentId});assert.ok(undone.ok,undone.reason);
  assert.deepEqual(undone.game.state.pokemonRecords,g.state.pokemonRecords);
  assert.ok(pay(undone.game).ok);
  require('../class-change').replace(saved.state,'ninja','Guitarist',{sourceEventId:'loss',now:new Date().toISOString()});
  assert.equal(saved.state.pokemonRecords[count].sageBlessings,count+1);
  assert.ok(saved.state.pokemonRecords[count].effectBuffs.some(b=>b.id===buffs[0].id));
});
test('Protection, self effects, negation and a corrected hit preserve eligibility',()=>{
  const g=fixture(),s=g.state;
  const active={id:'hit',type:'curse-toxic',isCurse:true,status:'active',series:s.series,gym:s.gym,applicationScope:'selectedRosterInstances',
    affectedRosterInstanceIds:['n-1','n-2'],excludedRosterInstanceIds:['n-2']};
  const result={result:'resolved',statusIds:['hit']},event={id:'root',actorPlayerId:'third',payload:{tokenId:'toxic-curse'}};
  const negativePokemonIds=sage.hits(s,{...s,lingeringStatuses:[active]},event,result);
  assert.deepEqual(negativePokemonIds,['n-1']);
  for(const [actor,status] of [['ninja','resolved'],['third','negated']]){
    const r={result:status,statusIds:['hit']};
    assert.deepEqual(sage.hits(s,{...s,lingeringStatuses:[active]},{...event,actorPlayerId:actor},r),[]);
  }
  g.refereeResolutionReceipts={hit:{resolution:result,negativePokemonIds}};
  s.effectAuditRecords=[{id:'referee-resolution-audit:hit',series:s.series,gym:s.gym,userPlayerId:'third',resolutionResult:'resolved'}];
  assert.deepEqual(sage.view(reload(g),'ninja').pokemon.map(p=>p.id),['n-2','n-3']);
  s.effectAuditRecords=[];
  assert.equal(sage.view(g,'ninja').pokemon.length,3);
  for(const p of s.pokemonRecords)p.sageBlessings=3;
  assert.equal(sage.view(g,'ninja'),undefined);
  assert.ok(pay(g).ok);
});
for(const mode of ['pass','choose'])test('Toxic Orb through Guardian Angel and Substitute · '+mode,()=>{
  const g=require('./class-compensation-fixture').fixture('toxic-curse','Toxic Orb'),s=g.state;
  s.players[1].siteUserId='bob';s.seriesOrder=['Previous',s.series];
  s.lingeringStatuses.push(require('../guardian-angel').apply({...s,series:'Previous',gym:9},{id:'guardian',playerId:'b'},'award').effect);
  require('../token-control-effects').resolveSubstitutePlacement(s,{targetPokemonId:'one'},{gym:s.gym,series:s.series,makeId:()=>'shield'});
  const ready=require('./referee-response-fixture').passAll(g);
  const r=require('../referee-resolution-command').apply(ready,{requestId:'resolve',activityId:'root',promptId:'event:root',playerId:'a',expectedVersion:ready.version},'now');
  assert.equal(r.resolution.result,'guardianChoice');
  assert.equal(sage.harmed(r.game,'b').size,0);
  const answer={playerId:'b',activityId:'root',pokemonIds:mode==='pass'?[]:['one'],expectedVersion:r.game.version,requestId:'choose'};
  const c=require('../guardian-choice').execute(reload(r.game),'bob',answer,'chosen');
  assert.ok(c.ok,c.error);
  const saved=reload(c.game);
  assert.deepEqual([...sage.harmed(saved,'b')],['two']);
  const expired=reload(saved);expired.state.lingeringStatuses=[];
  assert.deepEqual([...sage.harmed(expired,'b')],['two']);
  assert.equal(c.resolution.negativePokemonIds,undefined);
  assert.equal(saved.state.lingeringStatuses.find(r=>r.id==='shield').status,mode==='pass'?'consumed':'active');
  const u=require('../referee-resolution-undo'),d=saved.undoFoundation.decisions.at(-1);
  assert.equal(u.reason(saved,d),'');u.reverse(saved,d);
  assert.equal(sage.harmed(saved,'b').size,0);
});
test('A beneficial Blessing preserves Substitute and a suppressed Sage has no choice',()=>{
  const g=fixture(),s=g.state;
  require('../token-control-effects').resolveSubstitutePlacement(s,{targetPokemonId:'n-1'},{gym:3,series:'Kanto',makeId:()=>'shield'});
  const chosen=sage.execute(g,'owner',{playerId:'ninja',pokemonId:'n-1',reward:'',requestId:'pick',expectedVersion:g.version});
  const paid=pay(chosen.game);
  assert.equal(paid.game.state.lingeringStatuses.find(r=>r.id==='shield').status,'active');
  s.lingeringStatuses.push({id:'cold',type:'cold-wave-suppression',status:'active',series:'Kanto',gym:3,targetPlayerId:'ninja',payload:{suppressedSystem:'class'}});
  assert.equal(sage.view(g,'ninja'),undefined);
});
test('Only successful Surging Strikes count, and other Gym hits expire',()=>{
  const g=fixture(),s=g.state;
  const negativePokemonIds=sage.hits(s,s,{actorPlayerId:'third',payload:{tokenId:'surging-strikes'}},
    {result:'resolved',outcomes:['resolved','negated','noEffect'].map((result,i)=>({result,pokemonId:'n-'+(i+1)}))});
  assert.deepEqual(negativePokemonIds,['n-1']);
  g.refereeResolutionReceipts={past:{negativePokemonIds}};
  s.effectAuditRecords=[{id:'referee-resolution-audit:past',userPlayerId:'third',gym:2,series:s.series,resolutionResult:'resolved'}];
  assert.equal(sage.view(g,'ninja').pokemon.length,3);
});
test('Freezing Divine Favor keeps the Blessing without granting a reward retroactively',()=>{
  const g=fixture(),r=g.state.classStateByPlayerId.ninja;
  r.frozenAbilities=[{abilityId:'sage.divine-favor',instanceId:r.instanceId}];
  const option=sage.view(g,'ninja');
  assert.equal(option.favor,false);
  const choice=sage.execute(g,'owner',{requestId:'frozen',playerId:'ninja',pokemonId:'n-2',reward:'',expectedVersion:g.version});
  const paid=pay(choice.game);assert.ok(paid.ok,paid.reason);
  const p=paid.game.state.pokemonRecords[1];
  assert.equal(p.sageBlessings,2);
  assert.ok(!p.effectBuffs?.some(b=>b.sourceName==='Divine Favor'));
  const corrected=pay(reload(paid.game),'undo',{paymentId:paid.game.gymPayments.payments[0].id});
  assert.equal(corrected.game.state.pokemonRecords[1].sageBlessings,1);
});

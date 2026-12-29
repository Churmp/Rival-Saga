'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {startTemporaryServer,stopTemporaryServer}=require('./token-controller-test-fixture');
const {seed,gymKey:gymId}=require('./class-d-payout-fixture');
const {privateTeams}=require('./protagonist-performance-fixture');
const {cast}=require('./actor-weather-fixture');
const {slot,draft}=require('./smuggled-copy-fixture');

// Use the linked HTTP route. The internal submit-team command alone skips the
// readiness check that turns the last approval into a collective Team Lock.
async function room(t,id,fixture){
  const server=await startTemporaryServer(id);
  t.after(()=>stopTemporaryServer(server));
  const {read,write,owner,other,request,base}=await seed(server,id);
  const initial=read(),game={...initial,...fixture,id,members:initial.members};
  delete game.battlePreparationReceipts;
  delete game.latestCompletedBattleTargets;
  for(const [i,user] of [owner,other].entries())game.state.players[i].siteUserId=user.body.user.id;
  write(game);
  const input=(playerId,command='ready-team')=>({command,gymId,playerId,buildId:playerId,
    requestId:command+'-'+playerId+'-'+read().version,expectedVersion:read().version});
  const send=(cmd,user=cmd.playerId==='a'?owner:other)=>request(base+'/player-teams',cmd,user.cookie);
  const confirm=async cmd=>{
    const result=await send(cmd);
    assert.equal(result.status,200,result.body.error);
    const saved=read(),retry=await send(cmd);
    assert.equal(retry.status,200,retry.body.error);
    if(cmd.command==='submit-team')assert.equal(retry.body.duplicate,true);
    else assert.equal(retry.body.version,saved.version);
    assert.deepEqual(read(),saved);
    return saved;
  };
  const offer=async ()=>{
    const view=await request(base+'/player-view',null,other.cookie);
    assert.equal(view.status,200);
    assert.deepEqual(view.body.private.trainers.map(p=>p.playerId),['b']);
    return view.body.private.actorCopies.find(o=>o.abilityId==='sailor.smuggled-technique');
  };
  return {read,write,owner,input,send,confirm,offer};
}

for(const live of [true,false])test('Linked Actor '+(live?'Live Wire':'Flame Act')+' waits for both legal parties',async t=>{
  const ability=live?'engineer.live-wire':'firebreather.flame-act';
  const g=cast(privateTeams('Blackbelt',true),ability,'b');
  const s=g.state;
  slot(g,'a').ability='Blaze';
  s.players[1].inventory=[];
  if(live){
    s.pokemonRecords.find(p=>p.id==='bmon').name='Gible';
    slot(g).moves=['Volt Switch'];
  }else{
    slot(g).moves=[];
    slot(g).ability='Blaze';
  }
  const {input,send,confirm,read,write,owner}=await room(t,live?'actor-wire':'actor-flame',g);
  const first=input('b','submit-team'),version=read().version;
  assert.equal((await send(first,owner)).status,403);
  const rejected=await send(first);
  assert.equal(rejected.status,409);
  assert.match(rejected.body.error,/Choose an Ability and at least one move/);
  const fixed=read();
  assert.equal(fixed.version,version);
  assert.equal(fixed.state.teamReadiness,undefined);
  // Only the test draft changes. Neither Class nor access source changes.
  if(live)slot(fixed).ability='Sand Veil';
  else slot(fixed).moves=['Scratch'];
  write(fixed);
  const ready=await confirm(first);
  assert.deepEqual(ready.state.teamReadiness.playerIds,['b']);
  assert.equal(ready.state.battleTeams?.[gymId]?.b?.locked,undefined);
  assert.deepEqual(ready.state.players[1].inventory,[]);
  const withdrawn=await confirm(input('b','unready-team'));
  assert.deepEqual(withdrawn.state.teamReadiness.playerIds,[]);
  await confirm(input('b'));
  const final=await confirm(input('a'));
  assert.deepEqual(final.serverLockedTeams[gymId],['a','b']);
  assert.equal(final.state.phaseState[gymId].battlePhase.substep,'sabotage');
  assert.equal(final.state.classStateByPlayerId.b.actorRoles.current.spent,false);
  if(live){
    assert.deepEqual(final.state.battleTeams[gymId].b.lockedSlots[0].setSnapshot.moves,['Volt Switch']);
    const view=require('../private-team-snapshots').project(final.state.battleTeams,final,owner.body.user.id);
    assert.doesNotMatch(JSON.stringify(view[gymId].b),/Volt Switch/);
  }else{
    assert.equal(final.state.players[1].inventory.length,1);
    assert.equal(final.state.log.filter(l=>l.type==='class-flame-act').length,1);
  }
});

for(const first of ['a','b'])test('Linked Smuggled Technique commits at collective lock, first ready '+first,async t=>{
  const g=draft(true);
  for(const id of ['a','b'])slot(g,id).ability='Blaze';
  const {input,confirm,send,read,offer}=await room(t,'actor-smuggled-'+first,g);
  const waiting=await confirm(input(first));
  assert.equal(waiting.state.battleTeams?.[gymId]?.a?.locked,undefined);
  assert.ok(require('../class-smuggled-copy').eligible(waiting,'b'));
  assert.equal(await offer(),undefined);
  const locked=await confirm(input(first==='a'?'b':'a'));
  assert.equal(locked.state.battleTeams[gymId].a.smuggledTechnique.move,'Surf');
  assert.equal(locked.state.battleTeams[gymId].b.locked,true);
  const source=locked.playerTeamReceipts.find(r=>r.smuggledOrigin)?.smuggledOrigin;
  assert.equal(source.playerId,'a');
  assert.equal(require('../class-smuggled-copy').eligible(locked,'b'),false);
  assert.equal(await offer(),undefined);
  const forged={...input('b','actor-copy'),mode:'quick',eventId:source.logId,performance:{choice:'enable'}};
  assert.equal((await send(forged)).status,409);
  assert.deepEqual(read(),locked);
  assert.ok(!require('../class-actor-response').used(locked,'b'));
});

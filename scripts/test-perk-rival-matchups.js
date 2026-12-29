'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {fixture,gymId,now}=require('./team-reveal-fixture');
const commands=require('../perk-commands'),teams=require('../player-team-commands'),prep=require('../battle-preparation-commands');
const gambit=require('../perk-final-gambit');
const cmd=(g,command,playerId='a',extra={})=>({command,playerId,gymId,expectedVersion:g.version,requestId:command+g.version,...extra});
const send=(g,c,user='a')=>commands.execute(g,user,c,now);
function ok(r){assert.ok(r.ok,r.error||r.reason);return JSON.parse(JSON.stringify(r.game));}
function setup(){
  const g=fixture();
  g.state.players[0].perks=['Grudge Match','Final Gambit'];
  g.state.battleSchedules={[gymId]:{generatedBattles:[{id:'one',player1Id:'a',player2Id:'b',status:'Not Started'}]}};
  return g;
}
function preview(hidden=false,privateId){
  let g=setup();
  if(privateId){
    g.state.pokemonRecords.find(p=>p.id==='b2').id=privateId;
    g.state.teambuilder.buildsByPlayerId.b[0].slots[1].pokemonRecordId=privateId;
  }
  if(hidden)g.state.modifierInstances=[{modifierId:'hidden-information',id:'hidden',status:'active',gymKey:gymId}];
  for(const id of ['a','b'])g=ok(teams.execute(g,id,cmd(g,'submit-team',id,{buildId:'draft-'+id}),now));
  return ok(prep.reveal(g,{userId:'host'},cmd(g,'reveal-preview'),now));
}
const pick=g=>cmd(g,'final-gambit','a',{battleId:'one',ownSlot:0,rivalSlot:1,targetPlayerId:'b'});
const start=g=>prep.reveal(g,{userId:'host'},cmd(g,'start-battle','a',{battleId:'one'}),now);
const undo=g=>require('../undo-commands').execute(g,'host',cmd(g,'undo','a',{decisionId:g.undoFoundation.decisions.at(-1).id}),now);
test('Grudge Match commits one public scheduled rival and only pays on a direct loss',()=>{
  const g=setup(),c=cmd(g,'choose-battle-perk','a',{perkId:'grudge-match',pokemonIds:[],targetPlayerId:'b'});
  assert.equal(send(g,c,'b').status,403);
  assert.equal(send(g,{...c,targetPlayerId:'a'}).ok,false);
  const saved=ok(send(g,c));
  assert.ok(send(saved,c).duplicate);
  const visible=require('../private-draft-snapshots').project({state:saved.state},saved,'b').state;
  assert.equal(require('../perk-battle-choices').choice(visible,'a','grudge-match').targetPlayerId,'b');
  assert.equal(send(saved,{...c,requestId:'twice',expectedVersion:saved.version}).ok,false);
  assert.ok(!require('../perk-battle-choices').choice(ok(undo(saved)).state,'a','grudge-match'));
  const payout=rows=>require('../perk-runtime').gymResultPerks(saved.state,'a',rows).awards;
  const b={series:'Kanto',gym:1,player1Id:'a',player2Id:'b',winnerId:'b'};
  assert.equal(payout([b])[0].amount,1000);
  for(const rows of [[],[{...b,winnerId:''}],[{...b,winnerId:'a'}],[{...b,player2Id:'c',winnerId:'c'}]])assert.deepEqual(payout(rows),[]);
});
for(const hidden of [false,true])test('Final Gambit narrows only this matchup and keeps both registrations, hidden='+hidden,()=>{
  const g=preview(hidden),c=pick(g);
  const view=gambit.task(g,'a');
  assert.equal(view.rival[0].label,hidden?'Slot 1':'Slot 1 · Gible');
  assert.ok(!JSON.stringify(view).includes('b1'));
  assert.equal(send(g,c,'b').status,403);
  assert.equal(send(g,{...c,rivalSlot:2}).ok,false);
  const saved=ok(send(g,c));
  assert.ok(send(saved,c).duplicate);
  assert.equal(send(saved,pick(saved)).ok,false);
  assert.ok(gambit.task(ok(undo(saved)),'a'));
  const started=ok(start(saved));
  assert.deepEqual(started.battlePreparationReceipts.at(-1).lineups,{a:['a2'],b:['b1']});
  assert.equal(started.state.battleTeams[gymId].a.lockedSlots.filter(r=>r.pokemonRecordId).length,2);
  assert.equal(undo(started).ok,false);
  const forged=structuredClone(started.state);
  forged.battleRecords=[{series:'Kanto',gym:1,scheduledBattleId:'one',player1Id:'a',player2Id:'b',player1Pokemon:[{pokemonId:'a1'}],player2Pokemon:[{pokemonId:'b1'}]}];
  assert.ok(require('../gameplay-visibility').snapshotRevealConflict(started,forged));
  const record=forged.battleRecords[0];
  Object.assign(record,{id:'finished',winnerId:'a',player1Pokemon:[{pokemonId:'a2'}]});
  assert.equal(require('../gameplay-visibility').snapshotRevealConflict(started,forged),'');
  started.state.battleRecords=[record];
  started.state.phaseState[gymId].currentPhase='battle-results';
  const completed=require('../completed-battle-targets').completionCandidate(started,'Kanto',1);
  assert.ok(completed.ok,completed.reason);
  assert.deepEqual(completed.source.pokemonIds,['a1','a2','b1','b2']);
  assert.deepEqual(gambit.reduce(started,'other','a',['a1','a2']),['a1','a2']);
});
test('A pending Volt Switch reserves its outgoing Pokémon without blocking the other Final Gambit slot',()=>{
  const game=preview(),s=game.state;
  Object.assign(s.players[1],{trainerClass:'Engineer',trainerClassInstanceId:'eng',badgePoints:10});
  s.classStateByPlayerId={b:{className:'Engineer',instanceId:'eng'}};
  s.pokemonRecords.push({id:'new',trainerId:'b',name:'Magnemite',status:'Active',rosterType:'Active'});
  const swap=cmd(game,'volt-switch','b',{battleId:'one',outgoingPokemonId:'b2',incomingPokemonId:'new',
    incomingSet:{selectedBattleSpecies:'Magnemite',ability:'Magnet Pull',moves:['Tackle']}});
  const pending=ok(teams.execute(game,'b',swap,now));
  assert.deepEqual(gambit.task(pending,'a').rival.map(row=>row.index),[0]);
  assert.equal(send(pending,pick(pending)).ok,false);
  const hit=ok(send(pending,{...pick(pending),rivalSlot:0}));
  const confirmed=ok(teams.execute(hit,'host',cmd(hit,'confirm-volt-switch','b',{
    battleId:'one',declarationId:pending.voltSwitchReceipts[0].id}),now));
  assert.deepEqual(ok(start(confirmed)).battlePreparationReceipts.at(-1).lineups.b,['new']);
});

test('Final Gambit preserves the last usable Pokémon and respects Old Reliable',()=>{
  const g=preview();
  g.state.players[1].perks=['Final Gambit'];
  const after=ok(send(g,pick(g)));
  assert.equal(gambit.task(after,'b'),undefined);
  const statuses=g.state.lingeringStatuses;
  statuses.push({id:'shield',type:'old-reliable',status:'active',series:'Kanto',gym:1,targetPokemonId:'b2',targetPlayerId:'b'});
  const protectedGame=ok(send(g,pick(g)));
  assert.deepEqual(gambit.rows(protectedGame,'one'),[]);
  assert.equal(protectedGame.state.lingeringStatuses.at(-1).status,'consumed');
  assert.equal(ok(undo(protectedGame)).state.lingeringStatuses.at(-1).status,'active');
});
test('Guardian Angel cancels both exclusions, Payday charges once and undo restores both',()=>{
  const privateId='hidden-guardian-pokemon';
  const g=preview(true,privateId);
  g.state.seriesOrder=['Johto','Kanto'];
  g.state.lingeringStatuses.push({id:'guardian',type:'victory-road-guardian-angel',status:'active',series:'Johto',gym:9,targetPlayerId:'b',payload:{}},
    {id:'pay',type:'payday',series:'Kanto',gym:1,targetPlayerId:'b',status:'active'});
  const c=pick(g),saved=ok(send(g,c));
  assert.ok(send(saved,c).duplicate);
  assert.ok(saved.state.players[0].balance<5000);
  const event=saved.state.interactionEvents.find(e=>e.sourceType==='final-gambit');
  assert.ok(!JSON.stringify(event).includes(privateId));
  const body={playerId:'b',activityId:event.id,pokemonIds:['b'],requestId:'guardian',expectedVersion:saved.version};
  const api=require('../guardian-choice');
  assert.equal(api.execute(saved,'a',body,now).status,403);
  const done=ok(api.execute(saved,'b',body,now));
  assert.equal(gambit.rows(done,'one').length,0);
  assert.ok(done.state.lingeringStatuses[0].payload.uses);
  const reversed=ok(undo(done));
  assert.equal(reversed.state.players[0].balance,5000);
  assert.equal(reversed.state.lingeringStatuses[0].payload.uses,undefined);
});
test('Final Gambit cancels both exclusions on Presence and restores the allowance on undo',()=>{
  const g=preview();
  Object.assign(g.state.players[1],{trainerClass:'Ace Trainer',trainerClassInstanceId:'ace'});
  g.state.classStateByPlayerId={b:{className:'Ace Trainer',instanceId:'ace',presence:2,presenceGymKey:gymId}};
  const saved=ok(send(g,pick(g)));
  assert.equal(start(saved).ok,false);
  const event=saved.state.interactionEvents.find(e=>e.sourceType==='final-gambit');
  const resolved=ok(require('../class-presence-choice').execute(saved,'b',{playerId:'b',activityId:event.id,protect:true,requestId:'protect',expectedVersion:saved.version}));
  assert.equal(gambit.rows(resolved,'one').length,0);
  assert.equal(resolved.state.classStateByPlayerId.b.presence,1);
  assert.equal(ok(undo(resolved)).state.classStateByPlayerId.b.presence,2);
});

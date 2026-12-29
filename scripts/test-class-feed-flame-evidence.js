'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const evidence=require('../class-feed-flame-evidence');
const effects=require('../token-control-effects');
const now='2026-12-12T18:00:00Z';
function fixture(){
  const g=require('./burn-payout-fixture')(),s=g.state;
  s.pokemonRecords.find(p=>p.id==='bug').name='Charmander';
  s.pokemonRecords.find(p=>p.id==='ground').name='Machop';
  s.battleTeams={'Kanto:G3':{}};
  for(const player of s.players)s.battleTeams['Kanto:G3'][player.id]={locked:true,lockedSlots:s.pokemonRecords.filter(p=>p.trainerId===player.id)
    .map(p=>({pokemonRecordId:p.id,selectedBattleSpecies:p.name,setSnapshot:{item:'Flame Orb'}}))};
  g.serverLockedTeams={'Kanto:G3':s.players.map(p=>p.id)};
  return g;
}
function curse(g,pokemonId,actor='a'){
  const s=g.state,result=effects.resolveStandardCurse(s,{tokenId:'flame-curse',actorPlayerId:actor,targetPokemonId:pokemonId,sourceEffectId:'flame:'+pokemonId},
    {state:s,series:s.series,gym:s.gym,phase:'battle',seriesOrder:s.seriesOrder,now});
  assert.equal(result.result,'resolved',result.reason);
  return s.lingeringStatuses.at(-1);
}
test('ordinary Flame Orbs never qualify; canonical own and rival Curse provenance is retained',()=>{
  const g=fixture();evidence.capture(g,now);assert.equal(evidence.completed(g,'a').count,0);
  curse(g,'bug');curse(g,'rival','b');evidence.capture(g,now);
  assert.equal(evidence.completed(g,'a').count,1);assert.equal(evidence.completed(g,'b').count,1);
  assert.deepEqual(evidence.completed(g,'a').recipientPokemonIds,['bug','ground']);
  const saved=JSON.parse(JSON.stringify(g));saved.state.lingeringStatuses=[];
  saved.state.pokemonRecords.find(p=>p.id==='bug').name='Blastoise';
  assert.deepEqual(evidence.completed(saved,'a'),evidence.completed(g,'a'));
});
test('species-wide application counts distinct brought copies and respects exact protection exclusions',()=>{
  const g=fixture();g.state.pokemonRecords.find(p=>p.id==='rival').name='Charmander';
  const status=curse(g,'bug');evidence.capture(g,now);assert.equal(evidence.completed(g,'a').count,2);
  status.excludedRosterInstanceIds=['rival'];status.payload.excludedRosterInstanceIds=['rival'];
  evidence.capture(g,now);assert.equal(evidence.completed(g,'a').count,1);
  g.state.battleTeams['Kanto:G3'].a.lockedSlots[0].setSnapshot.item='Leftovers';
  evidence.capture(g,now);assert.equal(evidence.completed(g,'a').count,0);
});
test('thresholds are cumulative and bench equipment cannot inflate the completed count',()=>{
  const g=fixture();for(const p of g.state.pokemonRecords)curse(g,p.id);
  evidence.capture(g,now);assert.deepEqual(evidence.completed(g,'a').thresholds,{level:true,eggMove:true,incinerate:1});
  const row=g.privateGameplayRecords[0];
  g.privateGameplayRecords.push({...row,id:'bench',pokemonId:'bench'});
  assert.equal(evidence.completed(g,'a').count,3);
  const b=g.state.battleRecords[0];
  // Repeated participants in a second round-robin matchup still count once.
  const third={id:'c',name:'Third'};g.state.players.push(third);
  const newIds=['c1','c2'];g.battlePreparationReceipts[0].broughtPokemonByPlayer.push({playerId:'c',pokemonIds:newIds});
  for(const id of newIds)g.privateGameplayRecords.push({...row,id,pokemonId:id,playerId:'c'});
  for(const side of [1,2])g.state.battleRecords.push({id:'vs-c-'+side,series:'Kanto',gym:3,player1Id:b['player'+side+'Id'],player2Id:'c',winnerId:'c',player1Pokemon:structuredClone(b['player'+side+'Pokemon']),player2Pokemon:newIds.map(pokemonId=>({pokemonId}))});
  g.latestCompletedBattleTargets=require('../completed-battle-targets').completionCandidate(g,'Kanto',3).source;
  assert.equal(evidence.completed(g,'a').count,5);
  assert.deepEqual(evidence.completed(g,'a').thresholds,{level:true,eggMove:true,incinerate:2});
});
test('missing, ambiguous or untrusted equipment evidence does not fabricate a reward',()=>{
  const g=fixture();assert.equal(evidence.completed(g,'a'),null);
  evidence.capture(g,now);g.privateGameplayRecords.push(structuredClone(g.privateGameplayRecords[0]));assert.equal(evidence.completed(g,'a'),null);
  g.serverLockedTeams={};evidence.capture(g,now);assert.equal(evidence.completed(g,'a'),null);
  const legacy=fixture(),status=curse(legacy,'bug');delete status.sourceEffectId;delete status.payload.sourceEffectId;
  evidence.capture(legacy,now);assert.equal(evidence.completed(legacy,'a'),null);
});
test('recapture replaces Party evidence without mutating old records; private source inverse restores it',()=>{
  const g=fixture();curse(g,'bug');evidence.capture(g,now);
  g.state.interactionEvents=[{id:'swap',payload:{tokenId:'parting-shot'}}];
  const before=structuredClone(g),oldRecords=g.privateGameplayRecords;
  g.state.battleTeams['Kanto:G3'].a.lockedSlots.shift();evidence.capture(g,now);
  assert.deepEqual(oldRecords,before.privateGameplayRecords);
  assert.equal(g.privateGameplayRecords.some(r=>r.pokemonId==='bug'),false);
  const inverse=require('../referee-parting-shot'),d={partingShotPrivate:inverse.captureUndo(before,g,'swap')};
  assert.equal(inverse.undoReason(g,d),'');inverse.reverse(g,d);assert.deepEqual(g.privateGameplayRecords,before.privateGameplayRecords);
});
test('source details remain private for owner, host, rival and spectator delivery',()=>{
  const g=fixture();curse(g,'bug');evidence.capture(g,now);
  for(const user of ['owner','host','rival',''])assert.doesNotMatch(JSON.stringify(require('../player-delivery').project(g,user)),/feed-flame-equipment/);
});
test('delayed Open Roster captures only after final Party lock and survives reload',()=>{
  const F=require('./flame-open-roster-fixture'),g=F.fixture();
  assert.equal((g.privateGameplayRecords||[]).some(r=>r.kind==='feed-flame-equipment'),false);
  const r=require('../player-team-commands').execute(g,'b',F.command(g,'b','format-party'),F.now);assert.equal(r.ok,true,r.error);
  const kept=require('../player-team-commands').execute(r.game,'b',F.command(r.game,'b','format-keep-party'),F.now);assert.equal(kept.ok,true,kept.error);
  const records=JSON.parse(JSON.stringify(kept.game)).privateGameplayRecords.filter(r=>r.kind==='feed-flame-equipment');
  assert.ok(records.some(r=>r.playerId==='b'&&r.types.includes('Fire')));
  assert.equal(records.length,Object.values(kept.game.state.battleTeams['Kanto:G2']).reduce((n,t)=>n+t.lockedSlots.filter(s=>s.pokemonRecordId).length,0));
});
test('ordinary production Preview captures private equipment, retries without duplication',()=>{
  const teams=require('../player-team-commands');let g=require('./class-elemental-fixture')('Firebreather',3);
  let r=teams.execute(g,'alice',{command:'submit-team',playerId:'a',gymId:'Kanto:G3',buildId:'draft',requestId:'lock',expectedVersion:g.version},now);assert.equal(r.ok,true,r.error);g=r.game;
  g.state.phaseState['Kanto:G3'].battlePhase.substep='sabotage';
  const c={command:'reveal-preview',gymId:'Kanto:G3',requestId:'reveal',expectedVersion:g.version},before=structuredClone(g);
  r=require('../battle-preparation-commands').reveal(g,{userId:'host'},c,now);assert.equal(r.ok,true,r.error);assert.deepEqual(g,before);
  const saved=JSON.parse(JSON.stringify(r.game));assert.equal(saved.privateGameplayRecords.filter(r=>r.kind==='feed-flame-equipment').length,3);
  assert.equal(require('../battle-preparation-commands').reveal(saved,{userId:'host'},c,now).duplicate,true);
});
test('actual Parting Shot resolution and source undo include the equipment evidence',()=>{
  const F=require('./referee-response-fixture');let g=F.undeclaredFixture(),s=g.state,e=s.interactionEvents[0],spent=s.tokenConsumptions[0];
  g.serverLockedTeams={'Kanto:G1':['a']};s.players[0].badgePoints=2;
  s.pokemonRecords=['out','in'].map(id=>({id,trainerId:'a',name:'Gible',status:'Active',rosterType:'Active'}));
  s.phaseState={'Kanto:G1':{currentPhase:'battle',battlePhase:{substep:'teamPreview'}}};
  s.battleTeams={'Kanto:G1':{a:{locked:true,lockedSlots:[{pokemonRecordId:'out',selectedBattleSpecies:'Gible',assignedBadgePoints:1,setSnapshot:{ability:'Sand Veil',moves:['Tackle']}}]}}};
  Object.assign(e.payload,{tokenId:'parting-shot',effectContractId:'parting-shot',tokenName:'Parting Shot',targetPokemonIds:['out','in']});
  Object.assign(spent,{tokenDefinitionId:'parting-shot',tokenName:'Parting Shot'});Object.assign(spent.inventoryItem,{tokenDefinitionId:'parting-shot',name:'Parting Shot'});
  g.privateGameplayRecords=[{kind:'parting-shot-preparation',sourceEffectId:e.id,recipientPlayerId:'a',gymId:'Kanto:G1',input:{playerId:'a',outgoingPokemonId:'out',incomingPokemonId:'in'},incomingSet:{selectedBattleSpecies:'Gible',ability:'Sand Veil',moves:['Tackle']},baseTeam:structuredClone(s.battleTeams['Kanto:G1'].a)}];
  evidence.capture(g,now);const before=structuredClone(g.privateGameplayRecords);g=F.passAll(g);
  const r=require('../referee-resolution-command').apply(g,{requestId:'swap',activityId:e.id,promptId:'event:'+e.id,playerId:'a',expectedVersion:g.version},now);assert.equal(r.ok,true,r.error);
  const saved=JSON.parse(JSON.stringify(r.game));assert.deepEqual(saved.privateGameplayRecords.filter(r=>r.kind==='feed-flame-equipment').map(r=>r.pokemonId),['in']);
  const undo=require('../referee-resolution-undo'),d=saved.undoFoundation.decisions.at(-1);assert.equal(undo.reason(saved,d),'');undo.reverse(saved,d);assert.deepEqual(saved.privateGameplayRecords,before);
});

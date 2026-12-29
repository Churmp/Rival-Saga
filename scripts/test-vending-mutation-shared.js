'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const mutation=require('../temporary-vending-mutation.js'),effects=require('../temporary-vending-effects.js');
const commands=require('../temporary-action-commands.js'),undo=require('../undo-commands.js');
const now='2026-10-24T12:00:00Z';
function fixture(offerId='mutation') {
  const player={id:'a',name:'A',siteUserId:'alice',balance:1000,inventory:[]};
  const session={id:'session',replayKey:'visit-1',actionVisitId:'visit',locationId:'vending-machine',playerId:'a',series:'Kanto',gym:3,serverOwned:true,status:'active',offers:[offerId]};
  const game={version:1,members:[{userId:'host',role:'owner'}],state:{series:'Kanto',gym:3,currentPhase:'action',phaseState:{},players:[player,{id:'b',name:'B',siteUserId:'bob'}],
    pokemonRecords:[{id:'p',trainerId:'a',name:'Lucario',status:'Active',rosterType:'Active',nickname:'Keep Me',effectBuffs:[{id:'buff',type:'levelBonus',amount:7,duration:'permanent'}]},
      {id:'q',trainerId:'a',name:'Gible',status:'Active'},{id:'r',trainerId:'b',name:'Pikachu',status:'Active'}],actionServiceSessions:[session]}};
  return {game,player,session};
}
test('Mutation odds use ordered Battle Tiers and cap rather than excluding the highest tiers',()=>{
  for(const [roll,tier] of [[0,'Great'],[.449999,'Great'],[.45,'Great Elite'],[.849999,'Great Elite'],[.85,'Ultra']])assert.equal(mutation.targetTier('Great',roll),tier);
  for(const roll of [0,.45,.85])assert.equal(mutation.targetTier('Master Elite',roll),'Master Elite');
  assert.equal(mutation.targetTier('Master',.85),'Master Elite');
  assert.throws(()=>mutation.targetTier('unknown',0));assert.throws(()=>mutation.targetTier('Great',1));
});
test('Mutation preserves exact identity and development, writes history, and reuses rolls after reload/undo',()=>{
  const f=fixture(),before=structuredClone(f.game.state),rolls=[.9,.4,.6];
  effects.apply(f.game,f.player,f.session,{offerId:'mutation',pokemonId:'p'},now,()=>rolls.shift());
  const changed=structuredClone(f.game.state.pokemonRecords[0]);
  assert.equal(changed.id,'p');assert.equal(changed.trainerId,'a');assert.equal(changed.nickname,'Keep Me');assert.deepEqual(changed.effectBuffs,before.pokemonRecords[0].effectBuffs);
  assert.equal(f.game.state.pokemonLog.length,1);assert.equal(changed.log.length,1);
  assert.equal(f.player.pokemonIds.includes('p'),true);
  f.game.state=before;const reload=JSON.parse(JSON.stringify(f.game));
  effects.apply(reload,reload.state.players[0],reload.state.actionServiceSessions[0],{offerId:'mutation',pokemonId:'p'},now,()=>assert.fail('must reuse saved randomness'));
  assert.equal(reload.state.pokemonRecords[0].name,changed.name);
  assert.equal(reload.state.pokemonRecords[0].acquiredSpeciesName,changed.acquiredSpeciesName);
});
test('Mutation excludes team references, rentals, unavailable records and temporary species overlays',()=>{
  for(const mutate of [f=>f.game.state.pokemonRecords[0].rental=true,f=>f.game.state.pokemonRecords[0].status='Released',
    f=>f.game.state.pokemonRecords[0].temporarySpeciesOverlay={status:'active'},
    f=>f.game.state.teambuilder={buildsByPlayerId:{a:[{series:'Kanto',gym:3,slots:[{pokemonRecordId:'p'}]}]}}]) {
    const f=fixture();mutate(f);assert.ok(!mutation.eligible(f.game.state,'a').some(p=>p.id==='p'));
    const before=structuredClone(f.game);assert.throws(()=>mutation.apply(f.game,f.player,f.session,{pokemonId:'p'},now));assert.deepEqual(f.game,before);
  }
});
test('Mutation pools honor species Bans and reject empty target tiers without mutation',()=>{
  const f=fixture(),tier='Master Elite',pool=mutation.pool(f.game.state,tier).flat();
  f.game.state.globalPokemonRules={};
  for(const entry of pool)f.game.state.globalPokemonRules[require('../pokemon-identity.js').pokemonRuleKey(entry.displayName)]={status:'Banned'};
  assert.equal(mutation.pool(f.game.state,tier).length,0);
});
function awarded() {
  const f=fixture('cosigned');effects.apply(f.game,f.player,f.session,{offerId:'cosigned',pokemonIds:['p','q']},now,()=>0);
  f.session.status='completed';f.session.offerId='cosigned';return f;
}
const claim=f=>({command:'vending-followup',playerId:'b',followupId:f.game.state.temporaryVendingFollowups[0].id,pokemonId:'r',requestId:'claim',expectedVersion:f.game.version});
test('Co-Signed validates two exact owned recipients before awarding anything',()=>{
  for(const pokemonIds of [['p','p'],['p','r'],['p'],['p','missing']]) {
    const f=fixture('cosigned'),before=structuredClone(f.game);
    assert.throws(()=>effects.apply(f.game,f.player,f.session,{offerId:'cosigned',pokemonIds},now,()=>assert.fail('no draw')));
    assert.deepEqual(f.game,before);
  }
  const f=awarded();assert.equal(f.game.state.pokemonRecords[0].effectBuffs.at(-1).amount,1);assert.equal(f.game.state.pokemonRecords[1].effectBuffs.at(-1).amount,1);
  assert.equal(f.game.state.temporaryVendingFollowups[0].playerId,'b');assert.equal(f.game.state.pokemonRecords[2].effectBuffs,undefined);
});
test('Co-Signed rival claim is authorized, idempotent, persistent and host-undoable without spending an Action',()=>{
  const f=awarded(),c=claim(f),tax=require('../perk-tax-collector');
  f.game.state.players[0].perks=['Tax Collector'];f.game.state.players.forEach(p=>p.balance=1000);
  tax.open(f.game.state);tax.current(f.game.state).marks.push({id:'mark',playerId:'a',targetId:'b',status:'active'});
  assert.equal(commands.execute(f.game,'alice',c,now).status,403);
  const result=commands.execute(f.game,'bob',c,now);assert.equal(result.ok,true,result.error);
  assert.equal(result.game.state.pokemonRecords[2].effectBuffs[0].type,'badgeReduction');assert.equal(result.game.state.actionPhaseState,undefined);
  assert.equal(commands.execute(result.game,'bob',c,now).duplicate,true);
  assert.equal(commands.execute(result.game,'bob',{...c,requestId:'again',expectedVersion:result.game.version},now).ok,false);
  const reloaded=JSON.parse(JSON.stringify(result.game)),decision=reloaded.undoFoundation.decisions.at(-1);
  assert.deepEqual(tax.current(reloaded.state).charges.map(c=>c.effectName),['Co-Signed Certification']);
  assert.equal(reloaded.state.players.find(p=>p.id==='b').balance,250);
  const reversed=undo.execute(reloaded,'host',{command:'undo',decisionId:decision.id,requestId:'undo',expectedVersion:reloaded.version},now);
  assert.equal(reversed.ok,true,reversed.error);assert.equal(reversed.game.state.pokemonRecords[2].effectBuffs,undefined);
  assert.equal(reversed.game.state.temporaryVendingFollowups[0].status,'pending');
  assert.deepEqual(tax.current(reversed.game.state).charges,[]);assert.equal(reversed.game.state.players[0].balance,1000);
  const forged=structuredClone(result.game.state);forged.temporaryVendingFollowups=[];assert.ok(commands.snapshotConflict(result.game,forged));
});
test('Co-Signed supports declining and rejects stale, locked, wrong-phase or unrelated claims atomically',()=>{
  const f=awarded();let result=commands.execute(f.game,'bob',{...claim(f),decline:true,pokemonId:''},now);assert.equal(result.ok,true,result.error);assert.equal(result.game.state.temporaryVendingFollowups[0].status,'declined');
  for(const mutate of [f=>f.game.version++,f=>f.game.state.currentPhase='battle',f=>f.game.state.actionServiceSessions[0].offerId='sponsor',f=>f.game.state.battleTeams={'Kanto:G3':{b:{locked:true}}}]) {
    const f=awarded(),c=claim(f);mutate(f);const before=structuredClone(f.game);result=commands.execute(f.game,'bob',c,now);assert.equal(result.ok,false);assert.deepEqual(f.game,before);
  }
});

test('Perk Parasite grants outside slots, copies only active non-consumables, and shares the original expiry',()=>{
  const f=fixture('parasite'),perks=require('../temporary-vending-perks.js'),rules=require('../temporary-vending-rules.js');
  effects.apply(f.game,f.player,f.session,{offerId:'parasite'},now,()=>0);
  f.session.status='completed';f.session.offerId='parasite';
  const original=f.game.state.perkSystem.assignments[0],followup=f.game.state.temporaryVendingFollowups[0];
  assert.equal(original.tier,'B');assert.equal(original.beyondSlots,true);assert.ok(f.player.perks.includes(original.perkName));
  assert.ok(perks.choices(f.game.state,followup).every(p=>!p.isConsumable));
  f.game.state.gym=4;
  const c={command:'vending-followup',playerId:'b',followupId:followup.id,perkId:original.perkId,requestId:'copy',expectedVersion:1};
  const result=commands.execute(f.game,'bob',c,now);assert.equal(result.ok,true,result.error);
  const copied=result.game.state.perkSystem.assignments[1];assert.equal(copied.gym,3);assert.equal(copied.perkId,original.perkId);
  result.game.state.gym=5;rules.applyDue(result.game.state);
  assert.ok(result.game.state.perkSystem.assignments.every(a=>a.status==='expired'));
  assert.ok(result.game.state.players.every(p=>!(p.perks || []).includes(original.perkName)));
  rules.applyDue(result.game.state);assert.equal(result.game.state.perkSystem.assignments.length,2);
});
test('Perk copy undo restores pending choice, rejects consumables, and preserves preexisting owned copies at expiry',()=>{
  const f=fixture('parasite'),rules=require('../temporary-vending-rules.js');
  effects.apply(f.game,f.player,f.session,{offerId:'parasite'},now,()=>0);f.session.status='completed';f.session.offerId='parasite';
  const original=f.game.state.perkSystem.assignments[0],followup=f.game.state.temporaryVendingFollowups[0];
  f.game.state.players[1].perks=[original.perkName];
  const c={command:'vending-followup',playerId:'b',followupId:followup.id,perkId:original.perkId,requestId:'copy',expectedVersion:1};
  assert.equal(commands.execute(f.game,'bob',{...c,perkId:'unowned'},now).ok,false);
  const consumable=require('../team-access-context.js').perkDefinitions.find(d=>d.isConsumable);
  f.player.perks.push(consumable.name);
  assert.equal(commands.execute(f.game,'bob',{...c,perkId:consumable.id},now).ok,false);
  const result=commands.execute(f.game,'bob',c,now);assert.equal(result.ok,true,result.error);
  const decision=result.game.undoFoundation.decisions.at(-1);
  const reversed=undo.execute(JSON.parse(JSON.stringify(result.game)),'host',{command:'undo',decisionId:decision.id,requestId:'undo-copy',expectedVersion:result.game.version},now);
  assert.equal(reversed.ok,true,reversed.error);assert.equal(reversed.game.state.temporaryVendingFollowups[0].status,'pending');
  result.game.state.gym=5;rules.applyDue(result.game.state);assert.deepEqual(result.game.state.players[1].perks,[original.perkName]);
});
test('Perk expiry crosses played Series and snapshot protection permits only the scheduled change',()=>{
  const f=fixture('parasite'),rules=require('../temporary-vending-rules.js');f.game.state.gym=9;f.session.gym=9;f.game.state.seriesOrder=['Kanto','Hoenn'];
  effects.apply(f.game,f.player,f.session,{offerId:'parasite'},now,()=>0);
  const next=structuredClone(f.game.state);next.series='Hoenn';next.gym=1;rules.applyDue(next);
  assert.equal(next.perkSystem.assignments[0].status,'active');assert.equal(commands.snapshotConflict(f.game,next),'');
  next.gym=2;rules.applyDue(next);assert.equal(next.perkSystem.assignments[0].status,'expired');assert.equal(commands.snapshotConflict(f.game,next),'');
  next.perkSystem.assignments[0].status='active';assert.match(commands.snapshotConflict(f.game,next),/Perks/);
});

test('Overlapping temporary copies expire without removing a later permanent Perk or leaving a stale mirror',()=>{
  const f=fixture(),perks=require('../temporary-vending-perks.js'),rules=require('../temporary-vending-rules.js');
  const definition=perks.goldPool(f.game.state)[0];
  perks.grant(f.game.state,'a',definition,{id:'first',series:'Kanto',gym:3},now);
  perks.grant(f.game.state,'a',definition,{id:'second',series:'Kanto',gym:4},now);
  f.game.state.gym=5;rules.applyDue(f.game.state);assert.ok(f.player.perks.includes(definition.name));
  f.game.state.gym=6;rules.applyDue(f.game.state);assert.ok(!f.player.perks.includes(definition.name));
  f.player.perks.push(definition.name);rules.applyDue(f.game.state);assert.ok(f.player.perks.includes(definition.name));
});

test('Temporary Perks expire on authoritative reload and remain expired after a saved round trip',async()=>{
  const fs=require('node:fs'),path=require('node:path'),fixtureTools=require('./token-controller-test-fixture.js');
  const server=await fixtureTools.startTemporaryServer('vending-perk-expiry');
  try {
    const f=fixture('parasite');effects.apply(f.game,f.player,f.session,{offerId:'parasite'},now,()=>0);
    const created=await fetch(server.baseUrl+'/api/games',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({id:'vending-expiry'})});assert.equal(created.ok,true);
    const file=path.join(server.dataDir,'games','vending-expiry.json'),record=JSON.parse(fs.readFileSync(file,'utf8'));
    record.state={interactionEvents:[],transactions:[],log:[],lingeringStatuses:[],...f.game.state};record.state.gym=5;record.state.players.forEach(p=>delete p.siteUserId);fs.writeFileSync(file,JSON.stringify(record));
    const loaded=await fixtureTools.loadGame(server.baseUrl,'vending-expiry');
    assert.equal(loaded.state.perkSystem.assignments[0].status,'expired');assert.equal(loaded.state.players[0].perks.length,0);
    await fixtureTools.saveGame(server.baseUrl,'vending-expiry',loaded.state,loaded.version);
    const reloaded=await fixtureTools.loadGame(server.baseUrl,'vending-expiry');assert.equal(reloaded.state.perkSystem.assignments[0].status,'expired');
  }finally{await fixtureTools.stopTemporaryServer(server);}
});

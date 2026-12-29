'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fixture=require('./class-elemental-fixture'),pairing=require('../class-forecast-pairing');
const teams=require('../player-team-commands'),rules=require('../server-team-rules');
const config={moves:['Snowscape'],abilities:['Drizzle'],distinctRecipients:true,distinctEntries:false};
const service=pairing.create(config),now='2026-12-21T20:00:00Z';
const cmd=(g,extra={})=>({command:'forecast-pairing',playerId:'a',requestId:'one',gymId:'Kanto:G3',instanceId:'primary',
  expectedVersion:g.version,pokemonId:'mon0',kind:'move',name:'Snowscape',...extra});
const purchase=(g,c)=>{
  const before=structuredClone(g),result=service.execute(g,'alice',c,now);
  assert.equal(result.ok,true,result.error);
  assert.deepEqual(g,before);
  const saved=JSON.parse(JSON.stringify(result.game));
  assert.equal(service.execute(saved,'alice',c,now).duplicate,true);
  return saved;
};
test('Forecast Pool refuses blocked, unknown, injected and wrong-kind entries',()=>{
  for(const name of ['Mega Sol','Orichalcum Pulse','Unknown'])assert.throws(()=>pairing.create({...config,abilities:[name]}),/Invalid/);
  const g=fixture('Parasol Lady',2);
  assert.equal(service.execute(g,'host',cmd(g),now).status,403);
  for(const extra of [{name:'Sunny Day',moves:['Sunny Day']},{name:'Drizzle'},{kind:'ability',name:'Mega Sol'},
    {kind:'ability',name:'Orichalcum Pulse'},{instanceId:'stale'},{gymId:'Kanto:G2'},{expectedVersion:0}]){
    assert.equal(service.execute(g,'alice',cmd(g,extra),now).ok,false);
  }
  g.state.players[0].balance=2999;
  assert.equal(service.execute(g,'alice',cmd(g,{price:0}),now).ok,false);
  assert.equal(g.state.players[0].balance,2999);
});
test('Forecast Pairing spends per selection, restores exact access in reverse and rejects forged saves',()=>{
  const g=fixture('Parasol Lady',3);
  const one=purchase(g,cmd(g)),d1=one.undoFoundation.decisions.at(-1);
  assert.equal(one.state.players[0].balance,7000);
  assert.equal(service.execute(one,'alice',cmd(one,{requestId:'repeat'}),now).ok,false);
  const two=purchase(one,cmd(one,{requestId:'two',pokemonId:'mon1',kind:'ability',name:'Drizzle'}));
  assert.equal(two.state.players[0].balance,4000);
  assert.equal(service.view(two,'a'),null);
  assert.equal(service.execute(two,'alice',cmd(two,{requestId:'three',pokemonId:'mon2'}),now).ok,false);
  assert.equal(pairing.choices(two.state,'a').length,2);
  assert.ok(pairing.reason(two,d1));
  const forged=structuredClone(two.state);forged.pokemonRecords[1].effectBuffs[0].duration='permanent';
  assert.ok(pairing.snapshotConflict(two,forged));
  assert.ok(pairing.snapshotConflict(two,one.state));
  const d2=two.undoFoundation.decisions.at(-1);
  pairing.reverse(two,d2);
  assert.deepEqual(two.state.pokemonRecords,one.state.pokemonRecords);
  pairing.reverse(two,d1);
  assert.deepEqual(two.state.pokemonRecords,g.state.pokemonRecords);
  assert.equal(two.state.players[0].balance,10000);
  assert.deepEqual(two.state.moneyLedger,[]);
});
test('Temporary grants work at genuine Team Lock and expire next Gym',()=>{
  const g=fixture('Parasol Lady',2);
  const one=purchase(g,cmd(g));
  const two=purchase(one,cmd(one,{requestId:'two',pokemonId:'mon1',kind:'ability',name:'Drizzle'}));
  const slots=two.state.teambuilder.buildsByPlayerId.a[0].slots;
  slots[0].moves=['Snowscape'];slots[1].ability='Drizzle';
  const result=teams.execute(two,'alice',{command:'submit-team',playerId:'a',buildId:'draft',gymId:'Kanto:G3',requestId:'lock',expectedVersion:two.version},now);
  assert.equal(result.ok,true,result.error);
  const locked=result.game.state.battleTeams['Kanto:G3'].a.lockedSlots;
  assert.deepEqual(locked[0].setSnapshot.moves,['Snowscape']);
  assert.equal(locked[1].setSnapshot.ability,'Drizzle');
  assert.ok(pairing.reason(result.game,two.undoFoundation.decisions.at(-1)));
  const s=two.state;s.gym=4;
  const access=rules.createAccess(s);
  assert.equal(access.legalMoveOptionsForPokemon(s.pokemonRecords[0],s.players[0]).some(m=>m.name==='Snowscape'),false);
  assert.equal(access.teambuilderGrantedAbilityOptionsForPokemon(s.pokemonRecords[1]).includes('Drizzle'),false);
  assert.deepEqual(pairing.choices(s,'a'),[]);
});
test('Forecast Transfer preview requires both paid instances, a different recipient and $5,000 at Gym end',()=>{
  const g=fixture('Parasol Lady',3);
  g.state.players[0].balance=11000;
  const one=purchase(g,cmd(g));
  const two=purchase(one,cmd(one,{requestId:'two',pokemonId:'mon1',kind:'ability',name:'Drizzle'}));
  assert.equal(service.transferOptions(two,'a'),null);
  for(const game of [one,two]){
    game.state.phaseState['Kanto:G3']={currentPhase:'shop',flowState:'endGym'};
    game.state.currentPhase='shop';
    for(const mon of game.state.pokemonRecords)delete mon.effectBuffs;
  }
  assert.equal(service.transferOptions(one,'a'),null);
  const offer=service.transferOptions(two,'a');
  assert.deepEqual(offer.recipientIds,['mon2']);
  assert.deepEqual(offer.selections.map(r=>r.name),['Snowscape','Drizzle']);
  two.state.players[0].balance=4999;
  assert.equal(service.transferOptions(two,'a'),null);
  two.state.players[0].balance=5000;
  two.state.pokemonRecords.push({...two.state.pokemonRecords[0],id:'same-species'});
  two.state.pokemonRecords[0].trainerId='b';
  assert.equal(service.transferOptions(two,'a'),null);
});
test('Forecast Pairing only before lock with an active source and exact owner',()=>{
  const g=fixture('Parasol Lady',2,true);
  assert.equal(service.view(g,'a').remaining,2);
  g.state.modifierInstances[0].status='expired';
  assert.equal(service.view(g,'a'),null);
  const p=fixture('Parasol Lady',1);
  p.state.pokemonRecords[0].trainerId='b';
  assert.equal(service.view(p,'a'),null);
  p.state.pokemonRecords[0].trainerId='a';
  p.serverLockedTeams={'Kanto:G3':['a']};
  assert.equal(service.view(p,'a'),null);
});

const undo=require('../undo-commands');
const reload=g=>JSON.parse(JSON.stringify(g));
function run(g,c){
  const r=teams.execute(g,'alice',c,now);
  assert.equal(r.ok,true,r.error);
  const saved=reload(r.game);
  assert.equal(teams.execute(saved,'alice',c,now).duplicate,true);
  return saved;
}
function back(g){
  const decisionId=g.undoFoundation.decisions.findLast(d=>d.status==='available').id;
  const c={command:'undo',decisionId,requestId:'reverse'+decisionId,expectedVersion:g.version};
  assert.equal(undo.execute(g,'alice',c,now).status,403);
  const result=undo.execute(g,'host',c,now);
  assert.equal(result.ok,true,result.error);
  return reload(result.game);
}
function paid(mode){
  let g=fixture('Parasol Lady',3);
  const s=g.state;
  if(mode==='tax'){
    s.players.push({id:'b',name:'Bob',inventory:[]});
    require('./family-memory-fixture').designateForTax(s);
  }
  if(mode==='shelter'){
    const breeder=require('./type-package-training-fixture')(true);
    s.players.push(breeder.state.players[1]);
    s.classStateByPlayerId.b=breeder.state.classStateByPlayerId.b;
    g.members.push(breeder.members.at(-1));
  }
  s.players[0].balance=15000;
  g=run(g,cmd(g));
  g=run(g,cmd(g,{pokemonId:'mon1',requestId:'two',...(mode==='ability'?{kind:'ability',name:'Flower Gift'}:{})}));
  assert.equal(g.state.players[0].balance,9000);
  g.state.currentPhase=g.state.phase='shop';
  g.state.phaseState['Kanto:G3']={currentPhase:'shop',flowState:'endGym'};
  return g;
}
const transfer=g=>({command:'forecast-transfer',playerId:'a',requestId:'transfer',instanceId:'primary',gymId:'Kanto:G3',
  pokemonId:'mon2',selectionId:g.state.forecastPairings[1].id,expectedVersion:g.version});
test('Production Forecast Pool is exact, with no Past, Forbidden or injected selections',()=>{
  const g=fixture('Parasol Lady',3),v=pairing.view(g,'a');
  assert.deepEqual(v.entries.filter(r=>r.kind==='move').map(r=>r.name),["Sunny Day","Rain Dance","Sandstorm","Snowscape","Chilly Reception","Solar Beam","Solar Blade","Growth","Hydro Steam","Morning Sun","Moonlight","Synthesis","Thunder","Hurricane","Electro Shot","Bleakwind Storm","Wildbolt Storm","Sandsear Storm","Blizzard","Aurora Veil","Shore Up","Weather Ball"]);
  assert.deepEqual(v.entries.filter(r=>r.kind==='ability').map(r=>r.name),["Drought","Drizzle","Sand Stream","Snow Warning","Sand Spit","Desolate Land","Primordial Sea","Delta Stream","Chlorophyll","Solar Power","Leaf Guard","Harvest","Flower Gift","Protosynthesis","Swift Swim","Rain Dish","Hydration","Dry Skin","Sand Rush","Sand Force","Sand Veil","Slush Rush","Ice Body","Snow Cloak","Cloud Nine","Air Lock","Overcoat"]);
  for(const name of ['Hail','Forecast','Ice Face','Magic Guard','Mega Sol','Orichalcum Pulse','Wonder Guard'])
    assert.equal(teams.execute(g,'alice',cmd(g,{kind:name==='Hail'?'move':'ability',name}),now).ok,false);
  assert.equal(pairing.snapshotConflict({state:null},g.state),'');
  const bought=run(g,cmd(g));
  assert.equal(teams.execute(bought,'alice',cmd(bought,{requestId:'same'}),now).ok,false);
  assert.deepEqual(back(bought).state.pokemonRecords,g.state.pokemonRecords);
});
test('Transfer rejects forged selections, stale or missing materials, unaffordable costs, lost Class and nonowners',()=>{
  const g=paid(),c=transfer(g);
  assert.equal(teams.execute(g,'host',c,now).status,403);
  for(const extra of [{pokemonId:'mon0'},{pokemonId:'mon1'},{selectionId:'other'},{expectedVersion:1},{instanceId:'wrong'}])
    assert.equal(teams.execute(g,'alice',{...c,...extra},now).ok,false);
  for(const change of [g=>g.state.forecastPairings.pop(),g=>g.state.forecastPairings[1].name='Rain Dance',
    g=>g.playerTeamReceipts.pop(),g=>g.state.players[0].balance=4999,g=>g.state.pokemonRecords[1].reserved=true,
    g=>g.state.pokemonRecords[0].trainerId='b',g=>g.state.players[0].trainerClass=g.state.classStateByPlayerId.a.className='Sage']){
    const copy=reload(g);change(copy);
    assert.equal(teams.execute(copy,'alice',c,now).ok,false);
  }
});
for(const mode of ['tax','ability'])test('Permanent transfer survives Class loss and host restores both purchases, '+mode,()=>{
  const g=paid(mode),result=run(g,transfer(g)),s=result.state;
  const coin=require('../trainer-coin-progress');
  assert.equal(coin.readCustomizationProgress(g,'a').career.customizedPokemon,0);
  assert.equal(coin.readSpendingProgress(g,'a').career.spending,6000);
  assert.equal(coin.readSpendingProgress(result,'a').career.spending,11000);
  assert.equal(coin.readCustomizationProgress(JSON.parse(JSON.stringify(result)),'a').byClass['Parasol Lady'].customizedPokemon,1);
  assert.equal(s.players[0].balance,mode==='tax'?3250:4000);
  assert.deepEqual(s.pokemonRecords.map(p=>p.rosterType),['Released','Released','Active']);
  const grant=s.pokemonRecords[2].effectBuffs[0];
  assert.equal(grant.duration,'permanent');
  assert.equal(grant.abilityName||grant.moveNames[0],mode==='ability'?'Flower Gift':'Snowscape');
  assert.equal(pairing.transferOptions(result,'a'),null);
  assert.ok(pairing.snapshotConflict(result,g.state));
  const restored=back(result);
  assert.equal(coin.readSpendingProgress(restored,'a').career.spending,6000);
  assert.equal(coin.readCustomizationProgress(restored,'a').career.customizedPokemon,0);
  assert.deepEqual(restored.state.pokemonRecords,g.state.pokemonRecords);
  assert.deepEqual(restored.state.players.map(p=>p.balance),g.state.players.map(p=>p.balance));
  assert.ok(pairing.transferOptions(restored,'a'));
  s.gym=4;s.players[0].trainerClass=s.classStateByPlayerId.a.className='Sage';
  const access=rules.createAccess(s);
  if(mode==='tax')assert.ok(access.legalMoveOptionsForPokemon(s.pokemonRecords[2],s.players[0]).some(m=>m.name==='Snowscape'));
  else assert.ok(access.teambuilderAbilityOptionsForPokemon(s.pokemonRecords[2]).includes('Flower Gift'));
});
for(const intercept of [true,false])test('Forecast Transfer Rescue Shelter revalidates both releases and reverses, interception '+intercept,()=>{
  let g=paid('shelter');g=run(g,transfer(g));
  for(const choice of ['pass',intercept?'claim':'pass']){
    const result=require('../roster-commands').execute(g,'bob',{command:'shelter-response',activityId:g.state.liveTable.currentPendingEventId,
      playerId:'b',requestId:'answer'+g.version,choice,expectedVersion:g.version},now);
    assert.equal(result.ok,true,result.error);g=reload(result.game);
  }
  assert.equal(g.state.players[0].balance,intercept?9000:4000);
  assert.equal(g.state.pokemonRecords[1].rosterType,intercept?'Daycare':'Released');
  while(g.undoFoundation.decisions.some(d=>d.status==='available'&&d.type!=='undoForecastPairing'))g=back(g);
  assert.deepEqual(g.state.pokemonRecords.map(p=>p.rosterType),['Active','Active','Active']);
});

test('All 49 production entries grant usable access, with no persistent grant next Gym',()=>{
  const g=fixture('Parasol Lady',3);
  for(const entry of pairing.view(g,'a').entries){
    const {state:s}=run(g,cmd(g,entry)),p=s.pokemonRecords[0];
    const has=()=>entry.kind==='move'?rules.createAccess(s).legalMoveOptionsForPokemon(p,s.players[0]).some(m=>m.name===entry.name):
      rules.createAccess(s).teambuilderAbilityOptionsForPokemon(p).includes(entry.name);
    assert.ok(has(),entry.name);
    s.gym++;
    const clean=reload(s);delete clean.pokemonRecords[0].effectBuffs;
    const access=rules.createAccess(clean);
    const natural=entry.kind==='move'?access.legalMoveOptionsForPokemon(clean.pokemonRecords[0],clean.players[0]).some(m=>m.name===entry.name):
      access.teambuilderAbilityOptionsForPokemon(clean.pokemonRecords[0]).includes(entry.name);
    assert.equal(has(),natural,entry.name);
  }
});
test('Duplicate species and identical entries remain distinct through Team Lock, exact cash and host reversal',()=>{
  const initial=fixture('Parasol Lady',3);initial.state.players[0].balance=11000;
  initial.state.pokemonRecords[1].name='Charmander';
  const one=run(initial,cmd(initial));
  const two=run(one,cmd(one,{requestId:'two',pokemonId:'mon1'}));
  assert.equal(teams.execute(two,'alice',cmd(two,{requestId:'three',pokemonId:'mon2'}),now).ok,false);
  const build=two.state.teambuilder.buildsByPlayerId.a[0];
  build.slots=[build.slots[0],build.slots[2]];build.slots[0].moves=['Snowscape'];
  const g=run(two,{command:'submit-team',playerId:'a',buildId:'draft',gymId:'Kanto:G3',requestId:'lock',expectedVersion:two.version});
  const locked=reload(g.state.battleTeams);
  g.state.currentPhase=g.state.phase='shop';
  g.state.phaseState['Kanto:G3'].flowState='endGym';g.state.phaseState['Kanto:G3'].currentPhase='shop';
  const result=run(g,transfer(g));
  assert.equal(result.state.players[0].balance,0);
  assert.deepEqual(result.state.battleTeams,locked);
  assert.deepEqual(result.state.pokemonRecords.map(p=>p.status),['Released','Released','Active']);
  assert.deepEqual(back(result).state.pokemonRecords,g.state.pokemonRecords);
});

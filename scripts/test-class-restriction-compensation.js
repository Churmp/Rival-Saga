'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const F=require('./class-restriction-compensation-fixture'),opening=require('../opening-flow-commands'),undo=require('../undo-commands');
const perks=require('../perk-commands').createHandler(require('../perk-acquisition').createEngine(require('../team-access-context').perkDefinitions));
const effects=require('../token-control-effects');
const execute=(g,kind,c=F.command(g,kind),user='actor')=>kind==='meta'?opening.execute(g,user,c,{now:'now',random:()=>.5}):perks.execute(g,user,c,'now');
const prepared=(kind,secondary=false)=>{
  const g=kind==='meta'?F.prepareMeta(F.fixture(kind)):F.fixture(kind);
  if(secondary){g.state.players[1].trainerClass='Sage';g.state.classStateByPlayerId.b.className='Sage';require('./double-major-test-fixture')(g.state,'b','Rich Kid');}
  return g;
};
function reverse(g,kind,user='host'){
  return kind==='meta'?opening.execute(g,user,{command:'meta-maker-reopen',playerId:'a',gymKey:'Kanto:G1',requestId:'reopen',expectedVersion:g.version},{now:'later'}):
    undo.execute(g,user,{command:'undo',decisionId:g.undoFoundation.decisions.at(-1).id,requestId:'reverse',expectedVersion:g.version},'later');
}
for(const kind of ['meta','power']){
  for(const compensation of [false,true])test(kind+' Infamy credits actual owners once and reverses with the restriction, compensation '+compensation,()=>{
    const g=prepared(kind),s=g.state;
    s.players[0].trainerClass=s.classStateByPlayerId.a.className='Rival';
    if(!compensation)for(const p of s.players.slice(1))p.trainerClass=s.classStateByPlayerId[p.id].className='Sage';
    const c=F.command(g,kind),r=execute(g,kind,c);
    assert.ok(r.ok,r.error);
    const saved=JSON.parse(JSON.stringify(r.game));
    assert.ok(execute(saved,kind,c).duplicate);
    assert.deepEqual(saved.state.classStateByPlayerId.a.infamy.credited,kind==='meta'?['b','c']:['b']);
    const back=reverse(saved,kind);assert.ok(back.ok,back.error);
    assert.deepEqual(back.game.state.classStateByPlayerId,s.classStateByPlayerId);
    assert.deepEqual(back.game.state.players,s.players);
  });
  for(const secondary of [false,true])test(kind+' compensation: primary/copied source, once per owner, persistence, retry and exact correction '+secondary,()=>{
    const g=prepared(kind,secondary),before=structuredClone(g),c=F.command(g,kind),r=execute(g,kind,c);
    assert.equal(r.ok,true,r.error);assert.deepEqual(g,before);
    assert.deepEqual(r.game.state.players.map(p=>p.balance),kind==='meta'?[5000,6000,6000]:[5000,6000,5000]);
    assert.equal(r.game.state.classCompensationPayouts.length,kind==='meta'?2:1);
    assert.match(r.game.state.log[0].item,/Compensation Payout/);
    assert.deepEqual(r.game.state.interactionEvents,g.state.interactionEvents,'no new response window');
    const saved=JSON.parse(JSON.stringify(r.game));assert.equal(execute(saved,kind,c).duplicate,true);
    assert.ok(require('../class-compensation').snapshotConflict(saved,{...saved.state,classCompensationPayouts:[]}));
    assert.equal(reverse(saved,kind,'actor').status,403);
    const committed=structuredClone(saved),back=reverse(saved,kind);assert.equal(back.ok,true,back.error);assert.deepEqual(saved,committed);
    assert.deepEqual(back.game.state.players,g.state.players);assert.deepEqual(back.game.state.moneyLedger,g.state.moneyLedger);
    assert.equal(back.game.state.classCompensationPayouts?.length||0,0);
    assert.deepEqual(back.game.state.lingeringStatuses,g.state.lingeringStatuses);
    assert.equal(execute(back.game,kind,c).duplicate,true,'old acknowledgement cannot pay again');
  });
  test(kind+' compensation respects exact Substitute exclusions and correction restores protection',()=>{
    const g=prepared(kind);g.state.pokemonRecords=g.state.pokemonRecords.filter(p=>!['b-pika2','b-gengar'].includes(p.id));
    effects.resolveSubstitutePlacement(g.state,{targetPokemonId:'b-pika',sourceEffectId:'shield'},{series:'Kanto',gym:g.state.gym,makeId:()=> 'shield'});
    const r=execute(g,kind);assert.equal(r.ok,true,r.error);assert.equal(r.game.state.players[1].balance,5000);
    assert.equal(r.game.state.lingeringStatuses.find(s=>s.id==='shield').status,'consumed');
    const back=reverse(r.game,kind);assert.equal(back.ok,true,back.error);assert.equal(back.game.state.lingeringStatuses.find(s=>s.id==='shield').status,'active');
  });
  test(kind+' compensation counts unprotected copies and existing income reduction',()=>{
    const g=prepared(kind);effects.resolveSubstitutePlacement(g.state,{targetPokemonId:'b-pika',sourceEffectId:'shield'},{series:'Kanto',gym:g.state.gym});
    g.state.seriesOrder=['Johto','Kanto'];
    g.state.lingeringStatuses.push({id:'advance-payment',type:'advance-payment',status:'active',sourceType:'victory-road',series:kind==='meta'?'Johto':'Kanto',gym:kind==='meta'?9:1,targetPlayerId:'b'});
    const r=execute(g,kind);assert.equal(r.ok,true,r.error);assert.equal(r.game.state.players[1].balance,5500);
  });
  test(kind+' compensation excludes self, rentals, released records and suppressed or stale Class sources',()=>{
    for(const mode of ['self','rental','released','suppressed','stale']){
      const g=prepared(kind),s=g.state;
      if(mode==='self'){s.players[0].trainerClass='Rich Kid';s.classStateByPlayerId.a.className='Rich Kid';}
      else if(mode==='rental')s.pokemonRecords.filter(p=>p.trainerId==='b').forEach(p=>p.rental=true);
      else if(mode==='released')s.pokemonRecords.filter(p=>p.trainerId==='b').forEach(p=>p.status='Released');
      else if(mode==='stale')s.classStateByPlayerId.b.instanceId='stale';
      else s.modifierInstances=[{modifierId:'classless-gym',gymKey:'Kanto:G'+s.gym,status:'active'}];
      // Direct adapter checks scope exclusions without changing owner-choice eligibility.
      const target={id:'restriction',type:'restrict',status:'active',sourceEffectId:'effect',applicationScope:'globalSpecies',targetPokemonName:'Pikachu'};
      const next=structuredClone(s);require('../class-restriction-compensation').settle(s,next,{id:'effect',actorPlayerId:'a'},[target],'now');
      assert.equal(next.players[0].balance,5000);
      if(mode!=='self')assert.equal(next.players[1].balance,5000,mode);
    }
  });
  test(kind+' compensation rejects unauthorized/stale/overflow commands atomically and blocks spent payout correction',()=>{
    const g=prepared(kind),c=F.command(g,kind),before=structuredClone(g);
    assert.equal(execute(g,kind,c,'host').status,403);assert.equal(execute(g,kind,{...c,expectedVersion:0}).ok,false);assert.deepEqual(g,before);
    g.state.players[kind==='meta'?2:1].balance=Number.MAX_SAFE_INTEGER;
    const original=structuredClone(g),failed=execute(g,kind);assert.equal(failed.ok,false);assert.match(failed.error||failed.reason,/balance/);assert.deepEqual(g,original);
    const r=execute(prepared(kind),kind);assert.equal(r.ok,true,r.error);r.game.state.players[1].balance--;
    const spent=structuredClone(r.game),blocked=reverse(r.game,kind);assert.equal(blocked.ok,false);assert.deepEqual(r.game,spent);
  });
}
test('Power Limiter reverses compensation before its own Payday fee, without hiding later spending',()=>{
  const g=prepared('power');effects.resolvePayday(g.state,{actorPlayerId:'b',targetPlayerId:'b',sourceEffectId:'tax'},{series:'Kanto',gym:2});
  const r=execute(g,'power');assert.equal(r.ok,true,r.error);assert.deepEqual(r.game.state.players.map(p=>p.balance),[4000,7000,5000]);
  const saved=JSON.parse(JSON.stringify(r.game)),before=structuredClone(saved),back=reverse(saved,'power');
  assert.equal(back.ok,true,back.error);assert.deepEqual(saved,before);assert.deepEqual(back.game.state.players,g.state.players);
  assert.deepEqual(back.game.state.moneyLedger,g.state.moneyLedger);assert.equal(back.game.state.classCompensationPayouts.length,0);
  saved.state.players[1].balance--;assert.equal(reverse(saved,'power').ok,false);
});

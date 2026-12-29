'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const sage=require('../class-sage'),roles=require('../class-actor-roles'),classes=require('../class-ability-source');
const reload=g=>JSON.parse(JSON.stringify(g)),now='2026-12-22T12:00:00Z';
const passive='sage.sanctuary',trigger='sage.indulgence';
const record=g=>g.state.classStateByPlayerId.third;
const money=g=>g.state.players.map(p=>p.balance);
const ok=r=>{assert.ok(r.ok,r.error);return reload(r.game);};
function setup(id){
  const g=require('./prop-juggle-fixture')(),s=g.state;
  s.players[2].trainerClass=record(g).className='Actor';
  if(id)roles.replace(s,'third',id,false,'casting:'+id);
  return g;
}
function cast(g,id,retain=false){
  const s=g.state,gymId=s.series+':G'+s.gym;
  const phase=s.phaseState[gymId];
  s.phase=s.currentPhase='start';
  s.phaseState[gymId]={currentPhase:'start',flowState:'preGym'};
  const c={command:'casting-call',abilityId:id,retain,requestId:'choose-'+s.gym,expectedVersion:g.version,playerId:'third',gymId};
  const send=(game,user)=>require('../player-team-commands').execute(game,user,c,now);
  assert.equal(send(g,'ninja-user').status,403);
  const next=ok(send(g,'third-user'));
  assert.equal(send(next,'third-user').duplicate,true);
  next.state.phase=next.state.currentPhase='battle';
  next.state.phaseState[gymId]=phase;
  return next;
}
function advance(g){
  const s=g.state,previous=s.phaseState['Kanto:G'+s.gym];
  s.gym++;
  s.phaseState['Kanto:G'+s.gym]=structuredClone(previous);
  return g;
}
function settle(g,id,target='a-1',actorPlayerId='ninja'){
  const e={id,actorPlayerId,phase:'battle',sourceType:'token-use',payload:{tokenId:'toxic-curse',targetPokemonId:target}};
  return sage.settle(g,e,now);
}
const quote=g=>sage.quote(g.state,'ninja',{owners:['third','third'],negative:true});

for(const id of [trigger,passive])test(id+' · private Casting Call grants only the selected ability and stays unspent',()=>{
  const g=cast(setup(),id),s=g.state,before=reload(record(g));
  assert.equal(classes.forClass(s,'third','Sage'),undefined);
  assert.equal(classes.forAbility(s,'third','sage.intercession'),undefined);
  assert.equal(classes.forAbility(s,'third',id).roleId,id);
  assert.equal(classes.forAbility(s,'third',id===trigger?passive:trigger),undefined);
  assert.deepEqual(quote(g).sanctuaryQuote?.ids,id===passive?['third']:undefined);
  assert.equal(settle(g,'own','n-1','third'),'');
  if(id===trigger){
    assert.equal(settle(g,'disqualified','t-1'),'');
    assert.equal(settle(g,'self','a-1','aroma'),'');
    assert.match(settle(g,'first'),/Indulgence/);
    assert.equal(settle(g,'first'),'');
    assert.equal(settle(g,'again'),'');
    assert.match(settle(g,'other','n-1','aroma'),/Indulgence/);
    assert.deepEqual(money(g),[10500,10500,10000]);
    assert.ok(s.moneyLedger.every(r=>r.sageId==='third'));
  }else{
    assert.equal(settle(g,'no-companion'),'');
    s.players[0].balance=999;
    assert.match(quote(g).error,/Insufficient/);
    assert.equal(sage.commit(s,'ninja','bad',{owners:['third']},['third'],now).rows,undefined);
    assert.deepEqual(money(g),[999,10000,10000]);
  }
  assert.deepEqual(record(g),before);
  assert.equal(record(g).actorRoles.current.spent,false);
});

test('Indulgence · no retroactive reward, recopy, secondary access and multiple sources share one allowance per user',()=>{
  const g=setup(passive),s=g.state;
  assert.equal(settle(g,'earlier'),'');
  roles.replace(s,'third',trigger,false,'steal:initial');
  assert.deepEqual(money(g),[10000,10000,10000]);
  assert.match(settle(g,'qualifies'),/Indulgence/);
  roles.replace(s,'third',passive,false,'steal:passive');
  roles.replace(s,'third',trigger,false,'steal:again');
  assert.equal(settle(reload(g),'again'),'');
  require('./double-major-test-fixture')(s,'third','Sage');
  assert.equal(settle(g,'secondary'),'');
  assert.match(settle(advance(g),'new-gym'),/Indulgence/);
  assert.deepEqual(money(g),[11000,10000,10000]);
});

test('Sanctuary · retained protection coexists with Indulgence until expiry and can never stack',()=>{
  const g=cast(advance(cast(setup(),passive)),trigger,true),s=g.state;
  assert.equal(record(g).actorRoles.stored[0].kind,'free');
  const held=sage.commit(s,'ninja','direct',{owners:['third','third']},['third'],now);
  assert.equal(held.rows.length,1);
  assert.equal(held.rows[0].paymentType,'Activation Cost');
  const saved=reload(g);
  assert.match(settle(saved,'direct','t-1'),/Sanctuary/);
  assert.equal(settle(saved,'direct','t-1'),'');
  assert.deepEqual(money(saved),[9000,10000,11000]);
  assert.match(settle(saved,'later'),/Indulgence/);
  advance(g);
  assert.deepEqual(quote(g).sanctuaryQuote.ids,['third']);
  const refreshed=reload(g);
  roles.replace(refreshed.state,'third',passive,false,'steal:recopy');
  assert.deepEqual(quote(refreshed).sanctuaryQuote.ids,['third']);
  roles.replace(refreshed.state,'third',trigger,true,'steal:other');
  assert.equal(record(refreshed).actorRoles.stored.length,1);
  assert.deepEqual(quote(advance(refreshed)).sanctuaryQuote.ids,['third']);
  assert.deepEqual(quote(advance(g)),{});
  assert.match(settle(g,'still-active'),/Indulgence/);
});

test('A paid Sanctuary follows Actor suppression, expiry and Class loss without erasing history',()=>{
  const g=setup('professor.research-mentor'),s=g.state;
  roles.replace(s,'third',passive,true,'steal:1');
  roles.replace(s,'third',trigger,true,'steal:2');
  assert.equal(record(g).spotlight,1);
  assert.equal(record(g).actorRoles.stored.find(r=>r.id===passive).kind,'paid');
  assert.match(settle(g,'active'),/Indulgence/);
  const before=reload(record(g).actorRoles);
  require('../token-control-effects').resolveColdWave(s,{targetPlayerId:'third',choiceKind:'class',sourceEffectId:'wave'},{series:s.series,gym:s.gym});
  assert.deepEqual(quote(g),{});
  assert.equal(settle(g,'suppressed','n-1','aroma'),'');
  assert.deepEqual(record(g).actorRoles,before);
  s.lingeringStatuses=s.lingeringStatuses.filter(t=>t.type!=='cold-wave-suppression');
  assert.deepEqual(quote(g).sanctuaryQuote.ids,['third']);
  assert.equal(settle(g,'no-refresh'),'');
  require('../class-change').replace(s,'third','Guitarist',{sourceEventId:'loss',now});
  assert.deepEqual(quote(g),{});
  assert.equal(settle(g,'lost','n-1','aroma'),'');
  assert.deepEqual(money(g),[10500,10000,10000]);
});

test('Sanctuary alone does not make Actor a Sage for a separate Indulgence source',()=>{
  const g=setup(passive),s=g.state;
  s.players[1].trainerClass=s.classStateByPlayerId.aroma.className='Sage';
  assert.equal(sage.commit(s,'ninja','both',{owners:['third']},['third'],now).rows.length,1);
  assert.match(settle(g,'both','t-1'),/Sanctuary.*Indulgence/);
  assert.equal(settle(g,'both','t-1'),'');
  assert.deepEqual(money(g),[9500,10000,11000]);
  assert.equal(s.moneyLedger.find(r=>r.sourceType==='sage-indulgence').sageId,'aroma');
});

test('An unused Sanctuary reservation returns on retarget, and expired or canceled use pays nothing',()=>{
  const g=setup(passive),s=g.state;
  roles.replace(s,'third',trigger,true,'casting:both');
  const held=sage.commit(s,'ninja','away',{owners:['third']},['third'],now);
  assert.equal(held.rows.length,1);
  assert.match(settle(g,'away'),/reservation returned.*Indulgence/);
  assert.deepEqual(money(g),[10500,10000,10000]);
  assert.equal(settle(g,'away'),'');
  const canceled={id:'stopped',actorPlayerId:'aroma',phase:'battle',sourceType:'token-use',
    resolution:'canceledRefunded',payload:{tokenId:'toxic-curse',targetPokemonId:'t-1'}};
  assert.equal(sage.settle(g,canceled,now),'');
  s.phaseState['Kanto:G3'].battlePhase.substep='teamPreview';
  assert.deepEqual(quote(g),{});
  assert.equal(settle(g,'too-late','n-1','aroma'),'');
  assert.deepEqual(money(g),[10500,10000,10000]);
});

test('Multiple Indulgence sources never duplicate the reward or reward targeting a holder',()=>{
  const g=setup(trigger),s=g.state;
  s.players[1].trainerClass=s.classStateByPlayerId.aroma.className='Sage';
  const copy={...s.pokemonRecords[0],id:'fourth-1',trainerId:'fourth',name:'Ditto',currentSpecies:'Ditto'};
  s.players.push({id:'fourth',name:'Fourth',balance:0,inventory:[]});
  s.pokemonRecords.push(copy);
  assert.equal(settle(g,'actor','t-1'),'');
  assert.match(settle(g,'other','fourth-1'),/Indulgence/);
  assert.deepEqual(money(g),[10500,10000,10000,0]);
  assert.equal(s.moneyLedger.filter(r=>r.sourceType==='sage-indulgence').length,1);
});

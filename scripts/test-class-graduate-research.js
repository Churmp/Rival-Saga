'use strict';
const test=require('node:test'), assert=require('node:assert/strict');
const roster=require('../roster-commands'), rules=require('../server-team-rules');
const release={command:'graduate-research',playerId:'a',pokemonId:'a',expectedVersion:1,requestId:'graduate'};
function fixture(breeder=false){
  const game=require('./route-encounter-test-fixture').fixture(),s=game.state;
  Object.assign(s.players[0],{trainerClass:'Professor',trainerClassInstanceId:'prof'});
  s.classStateByPlayerId={a:{className:'Professor',instanceId:'prof'}};
  if(breeder)Object.assign(s.players[1],{trainerClass:'Breeder',siteUserId:'breeder'});
  Object.assign(s.pokemonRecords[0],{name:'Bulbasaur',starterTrials:[{sourceId:'previous',rewardStatus:'received'}]});
  return game;
}
test('the owning Professor can spend a qualified starter once and undo the recorded release',()=>{
  const game=fixture();
  assert.deepEqual(require('../class-graduate-research').candidates(game,'a'),['a']);
  assert.equal(roster.execute(game,'host',release,'now').status,403);
  const result=roster.execute(game,'actor',release,'now');assert.ok(result.ok,result.error);
  const g=JSON.parse(JSON.stringify(result.game)),d=g.undoFoundation.decisions.at(-1);
  assert.equal(g.state.pokemonRecords[0].status,'Released');assert.equal(g.state.graduateResearchUses[0].earned,true);
  const forged=structuredClone(g.state);forged.graduateResearchUses=[];
  assert.match(roster.snapshotConflict(g,forged),/Graduate Research/);
  const other={...game.state.pokemonRecords[0],id:'second'};
  g.state.pokemonRecords.push(other);
  assert.equal(roster.execute(g,'actor',{...release,pokemonId:'second',requestId:'again',expectedVersion:g.version},'later').status,409);
  assert.equal(roster.execute(g,'actor',release,'later').duplicate,true);
  assert.equal(roster.reason(g,d),'');roster.reverse(g,d);
  assert.deepEqual(g.state.pokemonRecords[0],game.state.pokemonRecords[0]);assert.deepEqual(g.state.graduateResearchUses,[]);
  delete game.state.pokemonRecords[0].starterTrials;
  assert.equal(roster.execute(game,'actor',release,'now').status,409);
});
test('the extra move is limited to one primary-type move in the following Gym’s first slot',()=>{
  const g=roster.execute(fixture(),'actor',release,'now').game,s=g.state;
  const p={id:'lead',trainerId:'a',name:'Charmander',status:'Active',rosterType:'Active'};
  s.pokemonRecords.push(p);
  function moves(index){return rules.createAccess(s).legalMoveOptionsForPokemon(p,s.players[0],{pokemonRecord:p,partySlotIndex:index}).filter(m=>m.sourceLabel==='Graduate Research');}
  assert.deepEqual(moves(0),[]);
  s.gym=4;
  const choices=moves(0);
  assert.ok(choices.length>1);assert.ok(choices.every(m=>m.type==='Fire'));
  assert.deepEqual(moves(1),[]);
  const slot={pokemonRecordId:p.id,moves:choices.slice(0,2).map(m=>m.name)};
  assert.ok(rules.accessIssues(s,'a',{slots:[slot]}).some(i=>i.message.includes('one extra move')));
  slot.moves.pop();
  assert.ok(!rules.accessIssues(s,'a',{slots:[slot]}).some(i=>i.message.includes('one extra move')));
  s.gym=5;assert.deepEqual(moves(0),[]);
  s.graduateResearchUses[0].gym=9;s.gym=1;s.series='Johto';s.seriesOrder=['Kanto','Johto'];
  assert.ok(moves(0).length);s.gym=2;assert.deepEqual(moves(0),[]);
});
for(const choice of ['claim','pass','substitute'])test('Rescue Shelter '+choice+' preserves the Graduate Research decision through reload and host undo',async()=>{
  const F=require('./token-controller-test-fixture'),server=await F.startTemporaryServer('graduate-'+choice);
  try{
    async function req(path,body,cookie=''){
      const r=await fetch(server.baseUrl+'/api/'+path,{method:'POST',headers:{'content-type':'application/json',cookie},body:JSON.stringify(body)});
      const response=await r.json(); assert.ok(r.ok,response.error);return {...response,cookie:r.headers.get('set-cookie')?.split(';')[0]};
    }
    const signup=name=>req('users',{loginId:name,displayName:name,password:'test-password',createOnly:true});
    const owner=await signup('graduate-owner'),breeder=await signup('graduate-breeder'),id='graduate-'+choice;
    await req('games',{id},owner.cookie);
    const store=require('../game-record-store').createStore(),file=require('node:path').join(server.dataDir,'games',id+'.json'),read=()=>store.read(file);
    const game=read();game.state=fixture(true).state;
    if(choice==='substitute')game.state.lingeringStatuses=[{id:'shield',type:'substitute-attached',targetPokemonId:'a',status:'active',series:'Kanto',gym:3,payload:{blocksNextAffectingEffect:true}}];
    game.state.players[0].siteUserId=owner.user.id;game.state.players[1].siteUserId=breeder.user.id;
    game.members.push({userId:breeder.user.id,role:'player'});store.write(file,game);
    const cmd=(path,c,cookie)=>req('games/'+id+'/'+path,{...c,expectedVersion:read().version},cookie);
    await cmd('roster',release,owner.cookie);
    const opened=read(),event=opened.state.interactionEvents[0],start=opened.undoFoundation.decisions.at(-1);
    assert.equal(opened.state.graduateResearchUses,undefined);
    const response={command:'shelter-response',requestId:'respond',activityId:event.id,playerId:'b',choice:choice==='substitute'?'claim':choice};
    await cmd('roster',response,breeder.cookie);assert.equal((await cmd('roster',response,breeder.cookie)).duplicate,true);
    const resolved=read();assert.equal(resolved.state.graduateResearchUses[0].earned,choice!=='claim');
    assert.equal(resolved.state.pokemonRecords[0].rosterType,choice==='claim'?'Daycare':'Released');
    await cmd('undo',{command:'undo',requestId:'undo-response',decisionId:resolved.undoFoundation.decisions.at(-1).id},owner.cookie);
    assert.equal(read().state.interactionEvents[0].status,'open');assert.equal(read().state.graduateResearchUses?.length||0,0);
    await cmd('undo',{command:'undo',requestId:'undo-start',decisionId:start.id},owner.cookie);
    assert.deepEqual(read().state.pokemonRecords[0],game.state.pokemonRecords[0]);
    if(choice==='substitute')assert.deepEqual(read().state.lingeringStatuses,game.state.lingeringStatuses);
  }finally{await F.stopTemporaryServer(server);}
});

'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const trial = require('../class-starter-trial');
const boundary = require('../referee-boundary-undo');
function fixture() {
  const game = require('./blackbelt-training-fixture').fixture(), s = game.state;
  s.currentPhase = 'shop';
  s.phaseState['Kanto:G3'] = {currentPhase:'shop',flowState:'shopping'};
  s.players[0].trainerClass = s.classStateByPlayerId.a.className = 'Professor';
  const team = s.battleTeams['Kanto:G3'].a;
  team.lockedSlots[0].selectedBattleSpecies = 'Typhlosion-Hisui';
  team.lockedSlots[1].selectedBattleSpecies = 'Quaxly';
  s.battleRecords[0].player1Pokemon.forEach(p => { p.kos = '5'; });
  return game;
}
function end(game) {
  const before = structuredClone(game);
  game.state.phaseState['Kanto:G3'].flowState = 'endGym';
  const patch = {};
  trial.settle(game,before.state,patch,'now');
  return {before,patch};
}
test('two starters qualify independently at Gym end, survive reload, and reverse with the phase', () => {
  const game = fixture(), {before,patch} = end(game);
  const mons = game.state.pokemonRecords;
  assert.deepEqual(mons.map(p=>p.starterTrials?.length || 0),[1,1,0,0]);
  trial.settle(game,before.state,patch,'later');
  assert.equal(game.state.log.length,2);
  const reload = JSON.parse(JSON.stringify(game));
  assert.equal(trial.snapshotConflict(game.state,reload.state),'');
  assert.ok(trial.snapshotConflict(game.state,before.state));
  const decision = boundary.capture(before,reload,{id:'end',type:'gameflow-advance'},patch);
  assert.ok(decision);
  assert.equal(boundary.reason(reload,decision),'');
  boundary.reverse(reload,decision,'later');
  assert.deepEqual(reload.state.pokemonRecords,before.state.pokemonRecords);
  assert.ok(reload.state.log.every(r=>r.undone));
});
test('a second distinct starter is required and KOs belong to the individual', () => {
  const one = fixture();
  one.state.battleTeams['Kanto:G3'].a.lockedSlots[1].selectedBattleSpecies='Pikachu';
  assert.deepEqual(end(one).patch,{});
  const two = fixture();
  two.state.battleRecords[0].player1Pokemon[1].kos = 4;
  end(two);
  assert.ok(two.state.pokemonRecords[0].starterTrials);
  assert.equal(two.state.pokemonRecords[1].starterTrials,undefined);
});
test('missing KOs cannot produce an award and other classes receive no records', () => {
  const game = fixture();
  delete game.state.battleRecords[0].player1Pokemon[1].kos;
  assert.throws(()=>end(game),/KOs/);
  assert.equal(game.state.log.length,0);
  const other = fixture();
  other.state.players[0].trainerClass = 'Blackbelt';
  assert.deepEqual(end(other).patch,{});
});
test('owner chooses a legal Egg Move, retries once, and host correction restores the same pending reward', () => {
  const reward = require('../class-starter-trial-reward');
  const game = fixture();
  game.state.pokemonRecords[0].name = 'Charmander';
  end(game);
  const [option] = reward.view(game,'a');
  assert.ok(option.moves.length);
  const cmd = {command:'starter-trial',playerId:'a',pokemonId:option.pokemonId,move:option.moves[0].name,requestId:'pick',expectedVersion:game.version};
  assert.equal(reward.execute(game,'stranger',cmd,'now').status,403);
  assert.equal(reward.execute(game,'owner',{...cmd,move:'invalid'},'now').status,409);
  const result = reward.execute(game,'owner',cmd,'now');
  assert.ok(result.ok,result.error);
  const next = JSON.parse(JSON.stringify(result.game));
  assert.equal(reward.execute(next,'owner',cmd,'later').duplicate,true);
  const mon = next.state.pokemonRecords[0];
  assert.equal(mon.effectBuffs[0].amount,2);
  assert.deepEqual(mon.effectBuffs[1].moveNames,[cmd.move]);
  assert.equal(mon.starterTrials[0].rewardStatus,'received');
  const decision = next.undoFoundation.decisions.at(-1);
  assert.equal(reward.reason(next,decision),'');
  reward.reverse(next,decision);
  assert.deepEqual(next.state.pokemonRecords[0],game.state.pokemonRecords[0]);
});

test('resuming a Starter Trial after an older first payment reuses the paid application',()=>{
  const game=fixture(), tax=require('../perk-tax-collector'), reward=require('../class-starter-trial-reward');
  game.state.players[1].perks=['Tax Collector'];tax.open(game.state);
  tax.current(game.state).marks.push({id:'trial-mark',playerId:game.state.players[1].id,targetId:'a',status:'active'});
  end(game);
  const [first,second]=reward.view(game,'a');
  function claim(g,option){
    const r=reward.execute(g,'owner',{playerId:'a',pokemonId:option.pokemonId,move:option.moves[0]?.name||'',
      requestId:'pick-'+option.pokemonId,expectedVersion:g.version},'now');
    assert.ok(r.ok,r.error);return JSON.parse(JSON.stringify(r.game));
  }
  const partial=claim(game,first),old=partial.undoFoundation.decisions.at(-1);
  delete old.taxApplicationId;
  const resumed=claim(partial,second);
  assert.deepEqual(tax.current(resumed.state).charges,tax.current(partial.state).charges);
  assert.equal(resumed.undoFoundation.decisions.at(-1).taxApplicationId,old.id);
  assert.match(reward.reason(resumed,old),/other Pokémon/);
});
for(const command of ['starter-trial','dragon-trial'])test(command+' signed-in owner receives the private choice and host undo restores it on disk', async () => {
  const F=require('./token-controller-test-fixture'), server=await F.startTemporaryServer(command);
  const dragon=command==='dragon-trial';
  try {
    async function req(path,body,cookie,method=body?'POST':'GET') {
      const r=await fetch(server.baseUrl+path,{method,headers:{'content-type':'application/json',cookie:cookie||''},body:body&&JSON.stringify(body)});
      return {status:r.status,body:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]};
    }
    const account=name=>req('/api/users',{loginId:name,displayName:name,password:'test-password',createOnly:true});
    const host=await account('host'), owner=await account('owner'), id='trial', endpoint='/api/games/'+id;
    assert.equal((await req('/api/games',{id},host.cookie)).status,201);
    const store=require('../game-record-store').createStore(), file=require('node:path').join(server.dataDir,'games',id+'.json');
    const saved=store.read(file), g=fixture(); g.state.transactions=[];
    const tax=require('../perk-tax-collector');
    g.state.players[1].perks=['Tax Collector'];
    tax.open(g.state);tax.current(g.state).marks.push({id:'trial-mark',playerId:g.state.players[1].id,targetId:'a',status:'active'});
    g.state.pokemonRecords[0].name='Charmander';
    if(dragon){
      const s=g.state;
      s.players[0].trainerClass=s.classStateByPlayerId.a.className='Dragon Tamer';
      s.pokemonRecords[0].name='Dratini';
      s.battleTeams['Kanto:G3'].a.lockedSlots.forEach((slot,i)=>slot.selectedBattleSpecies=s.pokemonRecords[i].name);
    }
    Object.assign(saved,{state:g.state,battlePreparationReceipts:g.battlePreparationReceipts,latestCompletedBattleTargets:g.latestCompletedBattleTargets});
    saved.members=[{userId:host.body.user.id,role:'owner'},{userId:owner.body.user.id,role:'player'}];
    saved.state.players[0].siteUserId=owner.body.user.id;
    store.write(file,saved);
    const initialized=await req(endpoint+'/state',{state:saved.state,expectedVersion:saved.version},host.cookie,'PUT');
    assert.equal(initialized.status,200,JSON.stringify(initialized.body));
    const baseline=(await req(endpoint+'/state',undefined,host.cookie)).body, ending=structuredClone(baseline.state);
    ending.phaseState['Kanto:G3'].flowState='endGym';
    ending.log.unshift({id:'end-gym',type:'gameflow-advance',undoable:true,undoData:{actionType:'undoPhaseAdvance'}});
    const settled=await req(endpoint+'/state',{state:ending,expectedVersion:baseline.version},host.cookie,'PUT');
    assert.equal(settled.status,200,JSON.stringify(settled.body));
    const earned=store.read(file);
    assert.deepEqual(tax.current(earned.state).charges,[]);
    assert.ok(earned.undoFoundation?.decisions.some(d=>d.id==='end-gym'),JSON.stringify({keys:Object.keys(earned.state).filter(k=>!require('node:util').isDeepStrictEqual(saved.state[k],earned.state[k])),log:earned.state.log.map(l=>l.type)}));
    const getView=async user=>(await req(endpoint+'/player-view',undefined,user.cookie)).body;
    const projection=await getView(owner);
    const options=projection.private.starterTrialOptions;
    assert.ok(options?.length,Object.keys(projection).join(','));
    const hostProjection=await getView(host);
    assert.deepEqual(hostProjection.private.starterTrialOptions,[]);
    const cmd={command,playerId:'a',pokemonId:options[0].pokemonId,move:options[0].moves[0].name,expectedVersion:earned.version,requestId:'pick'};
    if(dragon){
      assert.ok(options.every(o=>o.dragonTrial&&o.levels===3));
      assert.equal((await req(endpoint+'/player-teams',{...cmd,move:'forged'},owner.cookie)).status,409);
      assert.equal((await req(endpoint+'/player-teams',{...cmd,command:'starter-trial'},owner.cookie)).status,409);
    }
    assert.equal((await req(endpoint+'/player-teams',cmd,host.cookie)).status,403);
    const result=await req(endpoint+'/player-teams',cmd,owner.cookie);
    assert.equal(result.status,200,JSON.stringify(result.body));
    assert.equal((await req(endpoint+'/player-teams',cmd,owner.cookie)).body.duplicate,true);
    const after=store.read(file), decision=after.undoFoundation.decisions.at(-1);
    assert.deepEqual(tax.current(after.state).charges.map(c=>c.status),['paid']);
    assert.deepEqual(after.state.players.slice(0,2).map(p=>p.balance),[4250,5750]);
    const second={...cmd,pokemonId:options[1].pokemonId,move:options[1].moves[0]?.name||'',requestId:'pick-second',expectedVersion:after.version};
    const claimed=await req(endpoint+'/player-teams',second,owner.cookie);
    assert.equal(claimed.status,200,JSON.stringify(claimed.body));
    assert.equal((await req(endpoint+'/player-teams',second,owner.cookie)).body.duplicate,true);
    const both=store.read(file);
    assert.deepEqual(tax.current(both.state).charges,tax.current(after.state).charges);
    assert.deepEqual(both.state.players.slice(0,2).map(p=>p.balance),[4250,5750]);
    for(const pick of [cmd,second]){
      const buffs=both.state.pokemonRecords.find(p=>p.id===pick.pokemonId).effectBuffs;
      assert.ok(buffs.some(b=>b.sourceName===(dragon?'Dragon Trial':'Starter Trial')&&b.amount===(dragon?3:2)));
      if(pick.move)assert.ok(buffs.some(b=>b.moveNames?.includes(pick.move)));
    }
    const undo={command:'undo',requestId:'undo',decisionId:decision.id,expectedVersion:both.version};
    assert.equal((await req(endpoint+'/undo',undo,host.cookie)).status,409);
    const undoSecond=await req(endpoint+'/undo',{...undo,decisionId:both.undoFoundation.decisions.at(-1).id,requestId:'undo-second'},host.cookie);
    assert.equal(undoSecond.status,200,JSON.stringify(undoSecond.body));
    const firstOnly=store.read(file);
    assert.deepEqual(tax.current(firstOnly.state).charges,tax.current(after.state).charges);
    undo.expectedVersion=firstOnly.version;
    assert.equal((await req(endpoint+'/undo',undo,owner.cookie)).status,403);
    const reversed=await req(endpoint+'/undo',undo,host.cookie);
    assert.equal(reversed.status,200,JSON.stringify(reversed.body));
    const pending=store.read(file);
    assert.deepEqual(tax.current(pending.state).charges,[]);
    assert.deepEqual(pending.state.players.slice(0,2).map(p=>p.balance),[5000,5000]);
    assert.deepEqual(pending.state.pokemonRecords[0],earned.state.pokemonRecords[0]);
    const reverseEnd=await req(endpoint+'/undo',{...undo,decisionId:'end-gym',requestId:'undo-end',expectedVersion:pending.version},host.cookie);
    const changed=Object.keys({...earned.state,...pending.state}).filter(k=>!require('node:util').isDeepStrictEqual(earned.state[k],pending.state[k]));
    assert.equal(reverseEnd.status,200,JSON.stringify({response:reverseEnd.body,changed}));
    assert.deepEqual(store.read(file).state.pokemonRecords[0],saved.state.pokemonRecords[0]);
  } finally { await F.stopTemporaryServer(server); }
});

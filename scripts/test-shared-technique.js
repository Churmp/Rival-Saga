'use strict';
const assert=require('node:assert/strict'),test=require('node:test');
const fixture=require('./shared-technique-fixture'),teams=require('../player-team-commands');
const rules=require('../server-team-rules'),ability=require('../class-shared-technique');
const gymId='Kanto:G3';
const choose=(pokemonIds=['mon1','mon2'])=>({command:'shared-technique',playerId:'a',gymId,pokemonIds});
const lock={command:'submit-team',playerId:'a',gymId,buildId:'draft'};
test('Shared Technique cannot relay a move borrowed through Shared Movepool',()=>{
  const g=fixture(),s=g.state;
  require('./double-major-test-fixture')(s,'a','Birdkeeper');
  s.pokemonRecords[1].name='Delibird';
  s.pokemonRecords[4].name='Gyarados';
  s.rosterAcquisitions=[{playerId:'a',pokemonId:'mon4',types:['Flying']}];
  const saved=run(g,choose());
  assert.ok(saved.ok,saved.error);
  const state=saved.game.state,access=rules.createAccess(state);
  const moves=i=>access.moveOptionsForPokemon(state.pokemonRecords[i],state.players[0]).filter(m=>m.assignable);
  assert.ok(moves(1).some(m=>m.name==='Aqua Tail'&&m.sourceLabel.startsWith('Shared Movepool')));
  assert.ok(moves(0).some(m=>m.name==='Drill Peck'&&m.sourceLabel==='Shared Technique · Delibird'));
  state.teambuilder.buildsByPlayerId.a[0].slots[0].moves=['Drill Peck'];
  assert.ok(run(saved.game,lock).ok);
  assert.ok(!moves(0).some(m=>m.name==='Aqua Tail'));
  state.teambuilder.buildsByPlayerId.a[0].slots[0].moves=['Aqua Tail'];
  assert.equal(run(saved.game,lock).ok,false);
});
const run=(g,c)=>teams.execute(g,'alice',{...c,requestId:'cmd-'+g.version,expectedVersion:g.version},new Date().toISOString());
for(const secondary of [false,true])test('Shared Technique exact donors, TM copies, lock and expiry · secondary '+secondary,()=>{
  const g=fixture(secondary);
  assert.equal(run(g,lock).ok,false);
  assert.equal(run(g,choose(['mon1','mon1'])).status,400);
  assert.equal(run(g,choose(['mon1','mon4'])).status,409);
  assert.equal(run(g,choose(['mon1'])).status,409);
  const saved=run(g,choose());
  assert.ok(saved.ok,saved.error);
  const s=saved.game.state;
  const moves=(index=0)=>rules.createAccess(s).moveOptionsForPokemon(s.pokemonRecords[index],s.players[0])
    .filter(m=>m.sourceLabel.startsWith('Shared Technique'));
  assert.deepEqual(moves(4),[]);
  assert.deepEqual(moves(1),[]);
  const tm=moves().find(m=>m.source==='tm-unowned');
  assert.ok(tm&&!tm.assignable);
  s.players[0].inventory.push({id:'tm',name:tm.name,moveName:tm.name,type:'TM'});
  assert.ok(moves().some(m=>m.name===tm.name&&m.inventoryRecordId==='tm'&&m.assignable));
  assert.ok(!rules.pokemonAvailableForLock(s,s.pokemonRecords[2],rules.ruleOptions(s)));
  assert.ok(rules.pokemonAvailableForLock(s,s.pokemonRecords[3],rules.ruleOptions(s)));
  const invalid=structuredClone(saved.game);
  invalid.state.teambuilder.buildsByPlayerId.a[0].slots.push({pokemonRecordId:'mon2',moves:[]});
  assert.match(run(invalid,lock).error,/Shared Technique/);
  const locked=run(saved.game,lock);
  assert.ok(locked.ok,locked.error);
  assert.equal(run(locked.game,choose([])).status,409);
  assert.ok(ability.reason(locked.game,saved.game.undoFoundation.decisions.at(-1)));
  s.phaseState[gymId].currentPhase='battle-results';
  assert.deepEqual(moves(),[]);
  assert.equal(ability.view(saved.game,'a'),null);
});
test('Shared Technique lends only permanent development, with independent recipient restrictions',()=>{
  const game=run(fixture(),choose()).game,s=game.state,[recipient,donor]=s.pokemonRecords;
  const moves=()=>rules.createAccess(s).moveOptionsForPokemon(recipient,s.players[0])
    .filter(m=>m.assignable&&m.sourceLabel.startsWith('Shared Technique')).map(m=>m.name);
  recipient.naturalTier='Master Elite';
  const grant=(move,patch={})=>({id:move,type:'moveGrant',duration:'permanent',status:'active',sourceType:'token',
    mode:'specific-moves',moveNames:[move],pokemonRecordId:donor.id,...patch});
  donor.effectBuffs=[grant('Steam Eruption'),grant('Ancient Power'),grant('Quiver Dance',{sourceType:'type-package-training'}),
    grant('Spore',{duration:'gym'}),grant('Helping Hand',{sourceType:'type-package-training'}),
    grant('Blue Flare',{sourceType:'shared-movepool'}),grant('V-create',{type:'fusion'}),grant('Sacred Fire',{pokemonRecordId:'mon3'}),grant('Boomburst',{sourceType:'battle-frontier'})];
  donor.moveAccessGrants=[grant('Blue Flare',{sourceType:'shared-movepool'})];
  const ordinary=moves();
  for(const move of ['Steam Eruption','Ancient Power','Boomburst'])assert.ok(ordinary.includes(move),move);
  for(const move of ['Quiver Dance','Helping Hand','Spore','V-create','Sacred Fire','Blue Flare'])assert.ok(!ordinary.includes(move),move);
  recipient.naturalTier='Safari';
  assert.ok(moves().includes('Quiver Dance'));
  assert.ok(!moves().includes('Helping Hand'));
  const slot=s.teambuilder.buildsByPlayerId.a[0].slots[0];
  slot.moves=['Steam Eruption','Ancient Power','Quiver Dance'];
  const locked=run(game,lock);
  assert.ok(locked.ok,locked.error);
  assert.equal(locked.game.state.pokemonRecords[0].effectBuffs,undefined);
  recipient.naturalTier='Master Elite';
  assert.equal(run(game,lock).ok,false);
  donor.effectBuffs=[];
  assert.ok(!moves().includes('Steam Eruption'));
});

test('One available Ice donor, class loss and reacquisition do not carry donor restrictions forward',()=>{
  const g=fixture();
  g.state.pokemonRecords=g.state.pokemonRecords.filter(p=>['mon0','mon4'].includes(p.id));
  assert.equal(ability.view(g,'a').count,1);
  const result=run(g,choose(['mon0']));
  assert.ok(result.ok,result.error);
  const s=result.game.state;
  const available=()=>rules.pokemonAvailableForLock(s,s.pokemonRecords[0],rules.ruleOptions(s));
  assert.equal(available(),false);
  s.players[0].trainerClass='Sage';
  assert.equal(available(),true);
  s.players[0].trainerClass='Snowboarder Skier';
  s.classStateByPlayerId.a.instanceId=s.players[0].trainerClassInstanceId='new-instance';
  assert.equal(available(),true);
  assert.deepEqual(ability.view(result.game,'a').selected,[]);
});

test('Open Roster donor selection follows its delayed lock',()=>{
  const g=fixture();
  g.state.phaseState[gymId].battlePhase.substep='teamPreview';
  assert.equal(ability.view(g,'a'),null);
  g.formatTeamLedger={[gymId]:{stage:'selection',participants:[{playerId:'a',kind:'open-roster'}],choices:{}}};
  assert.ok(run(g,choose()).ok);
  g.formatTeamLedger[gymId].choices.a={};
  assert.equal(ability.view(g,'a'),null);
});

test('Private owner selection survives HTTP reload, edit, clear, host undo and Team Lock',async()=>{
  const servers=require('./token-controller-test-fixture'),server=await servers.startTemporaryServer('technique');
  try{
    const {read,write,base,request,owner,host}=await require('./class-d-payout-fixture').seed(server,'technique');
    const game=read();
    game.state={...servers.controlStateFixture('technique'),...fixture().state,activePlayerId:'a',testingTools:{demoMode:false}};
    game.state.players[0].siteUserId=owner.body.user.id;
    write(game);
    const load=async account=>(await request(base+'/state',null,account.cookie,'GET')).body;
    let seq=0;
    async function post(command,account=owner,status=200,path='/player-teams'){
      const result=await request(base+path,{expectedVersion:read().version,requestId:'cmd-'+ ++seq,...command},account.cookie);
      assert.equal(result.status,status,JSON.stringify(result.body).slice(0,240));
    }
    await post(choose(),host,403);
    const first={...choose(),requestId:'first',expectedVersion:read().version};
    await post(first);
    const version=read().version;
    await post(first);
    assert.equal(read().version,version);
    await post({...choose([]),expectedVersion:first.expectedVersion},owner,409);
    const hidden=await load(host),visible=await load(owner);
    assert.deepEqual(hidden.privateGameplay.sharedTechniqueOptions,[]);
    assert.equal(hidden.state.sharedTechniqueSelections?.a,undefined);
    assert.deepEqual(visible.state.sharedTechniqueSelections.a.pokemonIds,first.pokemonIds);
    visible.state.sharedTechniqueSelections.a.pokemonIds=['mon0','mon1'];
    const forged=await request(base+'/state',{expectedVersion:version,state:visible.state},owner.cookie,'PUT');
    assert.ok([403,409].includes(forged.status),forged.status);
    await post(choose(['mon2','mon3']));
    await post(choose([]));
    const undo=()=>post({command:'undo',decisionId:read().undoFoundation.decisions.filter(d=>d.status==='available').at(-1).id},host,200,'/undo');
    await undo();
    assert.deepEqual(read().state.sharedTechniqueSelections.a.pokemonIds,['mon2','mon3']);
    await undo();
    assert.deepEqual(read().state.sharedTechniqueSelections.a.pokemonIds,first.pokemonIds);
    await post(lock);
    assert.deepEqual(read().state.battleTeams[gymId].a.lockedSlots[0].setSnapshot.moves,['Amnesia']);
    await post(choose([]),owner,409);
  }finally{await servers.stopTemporaryServer(server);}
});

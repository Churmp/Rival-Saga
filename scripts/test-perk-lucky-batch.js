'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const spins=require('../victory-road-roll-commands'),rewards=require('../victory-road-rewards');
const lucky=require('../perk-lucky-break'),batch=require('../victory-road-lucky-batch');
const draft=require('../victory-road-token-draft'),windows=require('../post-roll-window');
const now='2026-12-27T21:00:00Z',roll=g=>g.victoryRoad.rolls[0],reload=g=>JSON.parse(JSON.stringify(g));
const stage=g=>roll(g).pokemonBatch?'pokemon':roll(g).candyBatch?'candy':'token-draft';
const command=(g,name,extra={})=>({command:name,playerId:'a',rollId:roll(g).id,expectedVersion:g.version,
  requestId:name+'-'+g.victoryRoad.events.length,...extra});
const spin=(g,name,extra={})=>command(g,name,{spinStage:stage(g),...extra});
function ok(result){assert.ok(result.ok,result.error||result.reason);return reload(result.game);}
function act(g,name,extra={},user='a',rng=()=>.98){
  const c=spin(g,name,extra),next=ok(spins.execute(g,user,c,now,rng));
  assert.ok(spins.execute(next,user,c,now,()=>{throw Error('redraw');}).duplicate);
  return next;
}
function revealed(gate,slice){
  const fixture=require('./pandaemonium-test-fixture').fixture;
  let g;
  if(gate==='token'){
    const wheel=require('../victory-road-token-wheel');
    const {state,members,version}=fixture('training',1,'candy-jar');
    g={state,members,version};
    const samples=[.45,.99];
    const start=require('../victory-road-ledger').start(g,{playerId:'a',expectedVersion:version,requestId:'start'},{now,random:()=>samples.shift()});
    assert.ok(start.ok,start.reason);g.victoryRoad=start.ledger;
    g=act(g,'accept-spin',{spinStage:'gate'});
    g=act(g,'prepare-token-wheel',{spinStage:'gate'});
    roll(g).tokenWheel=wheel.create(1,()=>slice==='token-draft' ? .6 : .7);
    g.victoryRoad.rolls=[wheel.landing(roll(g),'slot-6')];
    g.victoryRoad.events.push({type:'victory-road-slice-selected',rollId:roll(g).id,playerId:'a',sliceId:slice});
    assert.equal(roll(g).sliceId,slice);
    g=act(g,'accept-spin',{spinStage:'slice'});
  }else g=fixture(gate,3,slice);
  g.state.perkSystem={assignments:[{id:'luck',playerId:'a',perkId:'lucky-break',status:'active'}]};
  g.state.players[0].inventory.push({id:'rr',name:'Reroll',type:'TOKEN',tokenDefinitionId:'reroll-token'});
  const c=gate==='risk'?command(g,'choose-risk',{choices:[{mode:'draft'}]}):
    command(g,gate==='training'?'draw-candies':'draw-token-draft');
  g=ok(rewards.execute(g,'a',c,now));
  // Force a known original so a losing-only offer can be tested without relying on luck.
  if(gate==='training')roll(g).candyBatch=require('../victory-road-candy').draw(()=>0);
  else roll(g).tokenDraft=draft.draw(roll(g),()=>0);
  return g;
}
const sources=[
  ['token','token-draft',6,3],['token','token-vault',8,4],['sanctuary','protection-package',5,3],
  ['risk','blood-price',3,1],['training','candy-jar',10,10]
];
for(const [gate,slice,size,count] of sources)for(const kept of [0,1]){
  test('Lucky Break · '+(gate==='risk'?'Cash Out':slice)+' keeps '+(kept?'reroll':'original')+' intact through claim and undo',()=>{
    let g=revealed(gate,slice);
    const field=stage(g)==='candy'?'candyBatch':'tokenDraft';
    const original=roll(g)[field];
    const ref={kind:'victory-road',rollId:roll(g).id,stage:stage(g)};
    g=windows.open(g,ref).game;
    const view=(owner,host)=>batch.view(g,roll(g),stage(g),owner,host);
    assert.ok(view(true,false).canUseBatchLucky);
    assert.deepEqual(view(false,true),{});
    const reject=(name,extra={},user='a')=>assert.equal(spins.execute(g,user,spin(g,name,extra),now).ok,false,name);
    for(const patch of [{expectedVersion:0},{tokenId:'rr'},{optionIndex:0},{choices:[]},{spinStage:'slice'}])reject('use-batch-lucky',patch);
    for(const actor of ['host','b'])reject('use-batch-lucky',{},actor);
    g=act(g,'use-batch-lucky');
    const saved=Object.entries(g.postRollReplay).find(([key])=>key.includes('lucky-batch'))[1];
    assert.deepEqual(saved[0],original);
    assert.deepEqual(saved.map(b=>b.length),[size,size]);
    assert.deepEqual(roll(g)[field],original);
    assert.equal(lucky.availableForPlayer(g.state,'a'),false);
    assert.equal(g.state.players[0].inventory.length,1);
    assert.deepEqual(view(false,true),{waitingBatchLucky:true,canUndoBatchLucky:true});
    assert.equal(view(true,false).luckyBatches.length,2);
    assert.equal(require('../perk-road-scholar').publicRoll(roll(g)).luckyBatch,undefined);
    assert.throws(()=>windows.open(g,ref),/Lucky Break/);
    assert.throws(()=>require('../class-screech-gate').read(g,ref),/Lucky Break/);
    reject('accept-spin');reject('accept-spin',{},'host');reject('reroll-spin',{tokenId:'rr'});
    reject('use-batch-lucky');reject('undo-batch-lucky');
    reject('choose-batch-lucky',{optionIndex:0},'host');
    for(const optionIndex of [2,'1',-1,undefined])reject('choose-batch-lucky',{optionIndex});
    assert.equal(rewards.execute(g,'a',command(g,'claim'),now).ok,false);
    g=act(g,'choose-batch-lucky',{optionIndex:kept});
    assert.deepEqual(roll(g)[field],saved[kept]);
    assert.equal(windows.open(g,ref).window.revision,1+kept);
    reject('use-batch-lucky');reject('choose-batch-lucky',{optionIndex:1-kept});
    g=act(g,'undo-batch-lucky',{},'host');
    assert.deepEqual(roll(g)[field],original);
    assert.equal(lucky.availableForPlayer(g.state,'a'),false);
    g=act(g,'undo-batch-lucky',{},'host');
    assert.ok(lucky.availableForPlayer(g.state,'a'));
    assert.equal(windows.open(g,ref).window.revision,1);
    g=act(g,'use-batch-lucky',{},'a',()=>{throw Error('correction must replay');});
    g=act(g,'choose-batch-lucky',{optionIndex:kept});
    g=act(g,'accept-spin');
    reject('undo-batch-lucky',{},'host');
    const ids=saved[kept].slice(0,count),selection=ids.map(tokenId=>({tokenId}));
    if(field==='tokenDraft'){
      const loser=saved[1-kept].find(id=>!saved[kept].includes(id));
      assert.ok(loser);
      const mixed=command(g,'claim',{choices:[{tokenId:loser},...selection.slice(1)]});
      assert.equal(rewards.execute(g,'a',mixed,now).ok,false);
    }
    const claim=command(g,'claim',field==='tokenDraft'?{choices:selection}:{});
    g=ok(rewards.execute(g,'a',claim,now));
    assert.ok(rewards.execute(g,'a',claim,now).duplicate);
    const items=g.victoryRoad.grants[0].items;
    assert.deepEqual(items.map(i=>i.tokenDefinitionId||i.catalogId),ids);
    g=ok(rewards.execute(g,'host',command(g,'undo-reward'),now));
    assert.deepEqual(roll(g)[field],saved[kept]);
    assert.deepEqual(g.state.players[0].inventory.map(i=>i.id),['rr']);
    assert.equal(lucky.availableForPlayer(g.state,'a'),false);
    reject('use-batch-lucky');
    g.state.gym++;assert.ok(lucky.availableForPlayer(g.state,'a'));
  });
}
test('Lucky Break · shared allowance, response lock and a later paid Reroll of the full draft',()=>{
  let g=revealed('token','token-draft');
  for(const state of [{luckyBreakWheelUses:[{series:'Kanto',gym:1,playerId:'a',rollId:'earlier'}]},
      {classAcquisitions:[{targetPlayerId:'a',series:'Kanto',gym:1,rolls:[{luckyBreak:{stage:'spent'}}]}]},
      {perkSystem:{assignments:[]}}]){
    const spent={...g,state:{...g.state,...state}};
    assert.equal(spins.execute(spent,'a',spin(spent,'use-batch-lucky'),now).ok,false);
  }
  g=act(g,'use-batch-lucky');
  g=act(g,'choose-batch-lucky',{optionIndex:1});
  g=act(g,'reroll-spin',{tokenId:'rr'});
  assert.equal(spins.execute(g,'host',spin(g,'undo-batch-lucky'),now).ok,false);
  g=require('./referee-response-fixture').passAll(g);
  g=require('../referee-auto-resolution').advance(g,g.state.interactionEvents[0].id).game;
  assert.equal(roll(g).tokenDraftRevision,3);
  assert.equal(spins.execute(g,'host',spin(g,'undo-batch-lucky'),now).ok,false);
  assert.equal(g.state.players[0].inventory.length,0);
  assert.ok(draft.valid(roll(g),roll(g).tokenDraft));
  assert.equal(lucky.availableForPlayer(g.state,'a'),false);
});
function pokemonOffer(slice){
  const mastery=['move-draft','ability-draft','experimentation'].includes(slice);
  const g=require('./pandaemonium-test-fixture').fixture(mastery?'mastery':'discovery',3,slice);
  g.state.perkSystem={assignments:[{id:'luck',playerId:'a',perkId:'lucky-break',status:'active'}]};
  let choices;
  if(mastery){
    g.state.pokemonRecords=['Pikachu','Lucario','Garchomp'].map((name,i)=>({
      id:String(i),name,trainerId:'a',status:'Active',rosterType:'Active',naturalTier:i===0?'Safari':'Ultra'
    }));
    choices=g.state.pokemonRecords.map(p=>({pokemonId:p.id}));
  }
  if(slice==='swarm'){
    const names=['Pikachu','Eevee','Bulbasaur','Gible','Scyther','Onix','Magikarp','Snorlax','Pidgey'];
    g.state.v2={routeEncounterBySeriesId:{Kanto:{seriesId:'Kanto',counters:{},revision:1,routes:[{routeId:'route-1',routeNumber:1,
      residents:names.map(name=>({residentId:name,displayName:name,speciesId:name.toLowerCase(),permanent:true,
        encounterWeight:1,battleTier:{id:'lc'},routeId:'route-1'})),
      suppressions:[],pendingEncounterOpportunities:[],encounterResults:[],finalizedAcquisitions:[],
      publicDiscoveryResidentIds:['Pidgey'],privateKnowledgeByPlayerId:{}}]}}};
    g.state.pokemonRecords=[{id:'owned',name:'Eevee',trainerId:'a',status:'Active',rosterType:'Active'}];
    choices=[{routeId:'route-1'}];
  }
  return ok(rewards.execute(g,'a',command(g,slice==='swarm'?'prepare-swarm':'draw-pokemon',choices?{choices}:{}),now));
}
for(const slice of ['draft-pick','rare-sighting','lottery-pick','swarm','move-draft','ability-draft','experimentation']){
  test('Lucky Break · '+slice+' compares one slot and leaves every other option intact',()=>{
    let g=pokemonOffer(slice);
    const before=roll(g).pokemonBatch,original=before.options,slot=original.length>1?1:0;
    const untouched=g.state.pokemonRecords;
    const view=()=>batch.view(g,roll(g),'pokemon',true,false);
    assert.equal(view().canUseBatchLucky,true);
    const use={optionIndex:slot};
    assert.equal(spins.execute(g,'a',spin(g,'use-batch-lucky',{optionIndex:original.length}),now).ok,false);
    g=act(g,'use-batch-lucky',use);
    const comparison=view();
    assert.equal(comparison.luckyRecipient,original[slot].name);
    assert.equal(comparison.luckyBatches[0].length,original[slot].choices?.length||1);
    assert.deepEqual(roll(g).pokemonBatch,before);
    assert.deepEqual(g.state.pokemonRecords,untouched);
    const noDraw=()=>{throw Error('correction redrew');};
    g=act(g,'undo-batch-lucky',{},'host');
    if(slot){
      g=act(g,'use-batch-lucky',{optionIndex:0},'a',noDraw);
      g=act(g,'undo-batch-lucky',{},'host');
    }
    g=act(g,'use-batch-lucky',use,'a',noDraw);
    assert.deepEqual(view(),comparison);
    g=act(g,'choose-batch-lucky',{optionIndex:1});
    const options=roll(g).pokemonBatch.options;
    assert.deepEqual(options.filter((_,i)=>i!==slot),original.filter((_,i)=>i!==slot));
    const chosen=options[slot];
    assert.deepEqual(chosen.choices?.map(c=>c.name)||[chosen.name],comparison.luckyBatches[1]);
    if(slice==='swarm'){
      assert.ok(!['Eevee','Pidgey'].includes(chosen.name));
      assert.deepEqual(g.state.v2.routeEncounterBySeriesId.Kanto.routes[0].privateKnowledgeByPlayerId,{});
    }
    g=act(g,'accept-spin');
    let choices;
    if(chosen.choices)choices=options.map(p=>({pokemonId:p.pokemonId,...p.choices[0]}));
    else if(slice==='swarm')choices=[{routeId:chosen.routeId,residentId:chosen.residentId}];
    else if(slice!=='lottery-pick')choices=[{speciesId:chosen.speciesId}];
    const claim=command(g,'claim',choices?{choices}:{});
    g=ok(rewards.execute(g,'a',claim,now));
    assert.ok(rewards.execute(g,'a',claim,now).duplicate);
    if(chosen.choices)assert.equal(g.state.pokemonRecords.filter(p=>p.effectBuffs?.length===1).length,options.length);
    else assert.equal(g.state.pokemonRecords.at(-1).name,chosen.name);
    g=ok(rewards.execute(g,'host',command(g,'undo-reward'),now));
    assert.deepEqual(roll(g).pokemonBatch.options,options);
    assert.equal(g.state.pokemonRecords.length,untouched.length);
    assert.equal(lucky.availableForPlayer(g.state,'a'),false);
  });
}

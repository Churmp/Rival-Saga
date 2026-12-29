'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const draft=require('../modifier-battle-drafts'),format=require('../format-replacement-commands');
const spin=require('../format-replacement-spin-commands'),lucky=require('../perk-lucky-break');
const reload=g=>JSON.parse(JSON.stringify(g));
function ok(r){assert.ok(r.ok,r.error||r.reason);return reload(r.game);}
function undo(g,owner){
  const d=g.undoFoundation.decisions.findLast(d=>d.status==='available');
  return ok(require('../undo-commands').execute(g,owner,{command:'undo',decisionId:d.id,requestId:'undo-'+g.version,expectedVersion:g.version},now));
}
const now='2026-12-05T01:00:00Z',gymKey='Kanto:G2';
function fixture(modifierId,apex=true){
 return {id:'draft-apex-contract',version:1,members:[{userId:'owner',role:'owner'}],state:{series:'Kanto',gym:2,
  currentPhase:'battle',phaseState:{[gymKey]:{currentPhase:'battle',battlePhase:{substep:'teamPreparation'}}},
  players:[{id:'p',siteUserId:'owner',badgePoints:30,inventory:[]},{id:'rival',siteUserId:'rival',inventory:[]}],
  pokemonRecords:[{id:'ordinary',name:'Pikachu',naturalTier:'LC',trainerId:'p',status:'Active',rosterType:'Active'},
   ...(apex?[{id:'apex',name:'Pikachu',naturalTier:'Safari',trainerId:'p',status:'Active',rosterType:'Active'}]:[])],
  modifierInstances:[{id:'source',modifierId,gymKey,status:'active'}],lingeringStatuses:[],interactionEvents:[]}};
}

function formatGame(){
  const setup=require('./format-replacement-test-fixture'),g=setup.fixture();
  g.state.players.find(p=>p.id==='a').perks=['Lucky Break'];
  return ok(format.execute(g,'a',setup.command(g),now));
}
for(const source of ['move-draft','ability-draft','format']){
  const wheel=source==='format',playerId=wheel?'a':'p',owner=wheel?'a':'owner';
  const start=()=>{if(wheel)return formatGame();const g=fixture(source);g.state.players[0].perks=['Lucky Break'];return g;};
  const cmd=(g,command)=>({command,expectedVersion:g.version,requestId:command+'-'+g.version,
    ...(wheel?{replacementId:g.formatReplacementLedger.records[0].id}:{playerId,modifierId:source,gymKey})});
  const execute=(g,c,user=owner)=>wheel?spin.execute(g,user,c,now):draft.execute(g,user,c,now,()=>0);
  const view=(g,user=owner)=>wheel?format.view(g,user)[0]?.luckyResults?.[0]:draft.project(g,user).offers[0]?.lucky;
  const draw=g=>ok(execute(g,cmd(g,wheel?'draw-format-spin':'draw')));
  const result=g=>wheel?g.formatReplacementLedger.records[0].draws.at(-1).result:g.battleDraftLedger.source.offers.p;
  const accept=g=>wheel?cmd(g,'accept-format-spin'):{...cmd(g,'choose'),optionId:result(g)[0]};
  test(source+' retained extra can be compared independently before a later ordinary Reroll',()=>{
    const windows=require('../post-roll-window');
    let g=draw(start());
    const ref=wheel?{kind:'format-replacement',replacementId:g.formatReplacementLedger.records[0].id}:
      {kind:'battle-draft',sourceId:'source',modifierId:source,playerId};
    const opened=windows.open(g,ref),id=opened.window.id;
    g=windows.begin(opened.game,id,playerId,'screech').game;
    assert.equal(execute(g,cmd(g,'lucky-team')).ok,false);
    g=windows.finish(g,id,'screech','resolved',{additional:result(g)}).game;
    const retained=result(g);
    g=ok(execute(g,{...cmd(g,'lucky-team'),batchIndex:1}));
    assert.throws(()=>windows.begin(g,id,playerId,'later'));
    const candidate=g.postRollWindows.find(w=>w.id===id).comparison.challenger;
    g=ok(execute(g,{...cmd(g,'keep-team-reroll'),batchIndex:1}));
    assert.deepEqual(result(g),retained);
    assert.deepEqual(wheel?g.formatReplacementLedger.records[0].additionalFormats[0]:g.battleDraftLedger.source.additionalBatches.p[0],candidate);
    g=windows.finish(windows.begin(g,id,playerId,'later').game,id,'later','resolved').game;
    assert.equal(view(g)?.canCompare,undefined);
  });
  for(const keep of ['original','reroll'])test(source+' private comparison, keep '+keep+', retry and commitment',()=>{
    let g=draw(start());
    const original=result(g),c=cmd(g,'lucky-team');
    assert.ok(view(g)?.canCompare);
    assert.equal(execute(g,c,'rival').ok,false);
    assert.equal(execute(g,{...c,result:'forged'}).ok,false);
    g=ok(execute(g,c));
    assert.ok(execute(g,c).duplicate);
    assert.deepEqual(result(g),original);
    assert.equal(lucky.availableForPlayer(g.state,playerId),false);
    assert.equal(view(g,wheel?'host':'rival'),undefined);
    assert.ok(view(g).challenger);
    assert.equal(execute(g,accept(g),wheel?'host':owner).ok,false);
    const candidate=g.postRollWindows.find(w=>w.status==='lucky').comparison.challenger;
    const confirm=cmd(g,'keep-team-'+keep);
    g=ok(execute(g,confirm));
    assert.ok(execute(g,confirm).duplicate);
    assert.deepEqual(result(g),keep==='original'?original:candidate);
    assert.equal(execute(g,{...cmd(g,'lucky-team'),requestId:'again'}).ok,false);
    g=ok(execute(g,accept(g)));
    assert.equal(lucky.availableForPlayer(g.state,playerId),false);
  });
  test(source+' corrections restore the pending choice, use and saved challenger',()=>{
    let g=draw(start());
    const original=result(g);
    g=ok(execute(g,cmd(g,'lucky-team')));
    const comparison=view(g);
    g=ok(execute(g,cmd(g,'keep-team-reroll')));
    g=undo(g,wheel?'host':'owner');
    assert.deepEqual(view(g),comparison);
    g=undo(g,wheel?'host':'owner');
    assert.deepEqual(result(g),original);
    assert.ok(lucky.availableForPlayer(g.state,playerId));
    g=ok(execute(g,cmd(g,'lucky-team')));
    assert.deepEqual(view(g),comparison);
  });
  test(source+' accepting directly saves the use, later ownership cannot reopen a draw',()=>{
    let g=draw(start());
    g=ok(execute(g,accept(g)));
    assert.ok(lucky.availableForPlayer(g.state,playerId));
    assert.equal(execute(g,cmd(g,'lucky-team')).ok,false);
    g=start();g.state.players.find(p=>p.id===playerId).perks=[];
    g=draw(g);g.state.players.find(p=>p.id===playerId).perks=['Lucky Break'];
    assert.equal(execute(g,cmd(g,'lucky-team')).ok,false);
  });
}

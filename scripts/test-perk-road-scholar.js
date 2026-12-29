'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const perks=require('../perk-commands'),ledger=require('../victory-road-ledger'),spins=require('../victory-road-roll-commands');
const scholar=require('../perk-road-scholar'),wheel=require('../victory-road-token-wheel'),rewards=require('../victory-road-rewards');
const now='2026-12-27T17:00:00Z',reload=g=>JSON.parse(JSON.stringify(g));
function fixture(){
  const choices=require('../team-access-context').perkDefinitions.filter(d=>['road-scholar','quest-log','flex-slot'].includes(d.id))
    .map(d=>({perkId:d.id,perkName:d.name,tier:d.tier,description:d.description,isConsumable:d.isConsumable,uses:d.uses}));
  return {version:1,id:'scholar',members:[{userId:'host',role:'owner'}],state:{
    series:'Kanto',gym:1,players:[{id:'a',siteUserId:'alice',name:'A',balance:10000,inventory:[]}],
    perkSystem:{assignments:[],pendingRolls:[{rollId:'offer',playerId:'a',choices,claimed:false}]},
    interactionEvents:[],log:[],pokemonRecords:[],phaseState:{'Kanto:G1':{currentPhase:'battle-results',flowState:'victoryRoad'}},
    gymResults:[{id:'r',key:'Kanto:G1',finalizedAt:now,placements:[{playerId:'a',rank:1}]}]}};
}
const claim={command:'claim',playerId:'a',perkId:'road-scholar',rollId:'offer',gateId:'token',expectedVersion:1,requestId:'claim'};
function ok(result){assert.ok(result.ok,result.reason||result.error);return result.game;}
const root=g=>g.victoryRoad.rolls[0];
const start=(game,first=.45)=>{
  const values=[first,.99];
  const result=ledger.start(game,{playerId:'a',expectedVersion:game.version,requestId:'start'},{now,random:()=>values.shift()});
  assert.ok(result.ok,result.reason);return {...game,victoryRoad:result.ledger};
};
function request(g,command,spinStage='gate',extra={}){
  return {command,playerId:'a',rollId:root(g).id,expectedVersion:g.version,requestId:command+'-'+g.victoryRoad.events.length,spinStage,...extra};
}
const tick=g=>new Date(Date.parse(now)+1000*g.victoryRoad.events.length).toISOString();
function run(g,cmd,user='alice',random){
  const result=spins.execute(g,user,cmd,tick(g),random);
  const next=reload(ok(result));
  assert.ok(spins.execute(next,user,cmd,now,()=>{throw Error('redraw');}).duplicate);
  return next;
}
function ready(gateId='token',sample=.45){
  let g=start(ok(perks.execute(fixture(),'alice',{...claim,gateId},now)),sample);
  g=run(g,request(g,'accept-spin'));
  if(root(g).gateId==='token'){
    g=run(g,request(g,'prepare-token-wheel'));
    root(g).tokenWheel=wheel.create(1,()=>.1);
    assert.equal(root(g).tokenWheel.slots[6].rewardId,'double-draw');
  }
  return g;
}
function offered(g){
  const samples=[0,.51];
  return run(g,request(g,'draw-reward'),'alice',()=>samples.shift());
}
test('Gold Road Scholar requires a real Gate on acquisition, preserves identity on retry and protects dependent undo',()=>{
  const game=fixture();
  assert.equal(game.state.perkSystem.pendingRolls[0].choices.find(d=>d.perkId==='road-scholar').tier,'B');
  for(const gateId of [undefined,'invalid'])assert.equal(perks.execute(game,'alice',{...claim,gateId},now).ok,false);
  assert.equal(perks.execute(game,'host',claim,now).status,403);
  const granted=reload(ok(perks.execute(game,'alice',claim,now)));
  assert.equal(granted.state.perkSystem.assignments[0].roadScholarGateId,'token');
  assert.ok(perks.execute(granted,'alice',claim,now).duplicate);
  assert.equal(perks.execute(granted,'alice',{...claim,gateId:'training'},now).status,409);
  const forged=structuredClone(granted.state);forged.perkSystem.assignments[0].roadScholarGateId='city';
  assert.ok(require('../perk-save-guard').snapshotConflict(granted,forged));
  const undo=g=>require('../undo-commands').execute(g,'host',{command:'undo',decisionId:g.undoFoundation.decisions.at(-1).id,requestId:'undo',expectedVersion:g.version},now);
  assert.equal(ok(undo(granted)).state.perkSystem.assignments.length,0);
  assert.equal(undo(start(granted)).ok,false);
});
test('Road Scholar offers the same unchanged Token wheel, consumes only Double Spin and permits the untouched Normal Token on a bonus',()=>{
  const base=ready(),original=structuredClone(root(base).tokenWheel);
  let g=offered(base),r=root(g);
  assert.deepEqual(r.tokenWheel,original);assert.equal(r.sliceId,undefined);
  assert.deepEqual(r.roadScholar.options.map(o=>o.id),['slot-0','slot-6']);
  assert.deepEqual(g.state.players[0].inventory,[]);
  assert.equal(g.postRollWindows.length,1);
  assert.equal(scholar.publicRoll(r).roadScholar,undefined);
  assert.deepEqual(scholar.view(g,r,false,true).scholarOptions,[]);
  assert.equal(scholar.view(g,r,true,false).scholarOptions.length,2);
  for(const command of ['draw-reward','load-token-wheel','undo-token-load','accept-spin','reroll-spin']){
    assert.equal(spins.execute(g,'alice',request(g,command),now).ok,false);
  }
  const select=request(g,'choose-road-scholar','gate',{optionIndex:1});
  for(const patch of [{optionIndex:2},{optionIndex:'1'},{expectedVersion:-1},{slotId:'slot-2'}])
    assert.equal(spins.execute(g,'alice',{...select,...patch},now).ok,false);
  assert.equal(spins.execute(g,'host',select,now).status,403);
  g=run(g,select);
  assert.equal(spins.execute(g,'alice',{...select,optionIndex:0},now).status,409);
  assert.equal(root(g).sliceId,'double-draw');
  assert.deepEqual(root(g).tokenWheel.slots,original.slots);
  assert.equal(g.postRollWindows.at(-1).status,'decision');
  g=run(g,request(g,'accept-spin','slice'));
  assert.equal(spins.execute(g,'host',request(g,'reopen-road-scholar','slice'),now).ok,false);
  const slots=root(g).tokenWheel.slots;
  assert.equal(slots[6].kind,'normal');assert.deepEqual(slots.filter((_,i)=>i!==6),original.slots.filter((_,i)=>i!==6));
  const cash=(command,id,user='alice')=>{
    const c={command,playerId:'a',rollId:id,requestId:command+'-'+id,expectedVersion:g.version};
    g=reload(ok(rewards.execute(g,user,c,tick(g))));assert.ok(rewards.execute(g,user,c,now).duplicate);
  };
  cash('claim',root(g).id);
  assert.equal(root(g).tokenQueue.remaining,2);
  const children=[];
  for(const n of [0,.11]){
    g=run(g,request(g,'next-token-spin','slice'),'alice',()=>n);
    const child=g.victoryRoad.rolls.at(-1);children.push(child.id);
    assert.equal(child.roadScholar,undefined);assert.equal(child.scholarSource,undefined);
    if(!n)assert.deepEqual(child.tokenWheel.landing,original.slots[0]);
    g=run(g,request(g,'accept-spin','slice',{rollId:child.id}));
    cash('claim',child.id);
  }
  assert.equal(root(g).tokenQueue.remaining,0);assert.equal(g.state.players[0].inventory.length,2);
  for(const id of children.reverse()){
    cash('undo-reward',id,'host');
    g=run(g,request(g,'undo-token-spin','slice'),'host');
  }
  cash('undo-reward',root(g).id,'host');
  assert.deepEqual(root(g).tokenWheel.slots,slots);assert.equal(root(g).tokenQueue,undefined);
  assert.equal(g.state.players[0].inventory.length,0);
});
test('host correction restores the same two options before acceptance without another random draw',()=>{
  const original=offered(ready());
  let g=run(original,request(original,'choose-road-scholar','gate',{optionIndex:1}));
  const undo=request(g,'reopen-road-scholar','slice');
  assert.equal(spins.execute(g,'alice',undo,now).status,403);
  g=run(g,undo,'host');assert.deepEqual(root(g),root(original));
  g=run(g,request(g,'choose-road-scholar','gate',{optionIndex:0}));
  assert.equal(root(g).tokenWheel.landing.id,'slot-0');
});
test('matching weighted Gates use their eligible reward pool, other Gates keep the ordinary single reward',()=>{
  const other=ready('city');
  const ordinary=run(other,request(other,'draw-reward'));
  assert.equal(root(ordinary).roadScholar,undefined);assert.ok(root(ordinary).sliceId);
  const g=offered(ready('training',0)),r=root(g);
  assert.equal(r.roadScholar.options.length,2);
  assert.notEqual(r.roadScholar.options[0].id,r.roadScholar.options[1].id);
  const picked=run(g,request(g,'choose-road-scholar','gate',{optionIndex:1}));
  assert.equal(root(picked).sliceId,r.roadScholar.options[1].id);
  assert.deepEqual(root(picked).slicePool,r.roadScholar.pool);
  assert.ok(root(run(picked,request(picked,'accept-spin','slice'))).sliceAcceptedAt);
});

test('Road Scholar redraws from the full pool even when both options land on the same space',()=>{
  const g=ready(),before=root(g).tokenWheel;
  const pair=run(g,request(g,'draw-reward'),'alice',()=>0);
  assert.deepEqual(root(pair).roadScholar.options.map(o=>o.id),['slot-0','slot-0']);
  const selected=run(pair,request(pair,'choose-road-scholar','gate',{optionIndex:1}));
  const after=root(run(selected,request(selected,'accept-spin','slice'))).tokenWheel;
  assert.deepEqual(after.slots.slice(1),before.slots.slice(1));
  assert.equal(after.status,'accepted');
});
test('an automatic Road Scholar grant needs a one-time owner choice before the Gate spin',()=>{
  const g=reload(ok(perks.execute(fixture(),'alice',claim,now)));
  const a=g.state.perkSystem.assignments[0];
  delete a.roadScholarGateId;
  const cmd={command:'choose-scholar-gate',assignmentId:a.id,playerId:'a',gateId:'city',requestId:'configure',expectedVersion:g.version};
  assert.equal(ledger.start(g,{playerId:'a',expectedVersion:g.version,requestId:'start'},{now,random:()=>0}).ok,false);
  assert.equal(perks.execute(g,'host',cmd,now).status,403);
  for(const patch of [{assignmentId:'other'},{gateId:'invalid'}])assert.equal(perks.execute(g,'alice',{...cmd,...patch},now).ok,false);
  const saved=reload(ok(perks.execute(g,'alice',cmd,now)));
  assert.ok(perks.execute(saved,'alice',cmd,now).duplicate);
  assert.equal(perks.execute(saved,'alice',{...cmd,requestId:'again',gateId:'token',expectedVersion:saved.version},now).ok,false);
  assert.equal(root(start(saved)).scholarSource.gateId,'city');
  const undo=require('../undo-commands').execute(saved,'host',{command:'undo',decisionId:saved.undoFoundation.decisions.at(-1).id,requestId:'undo',expectedVersion:saved.version},now);
  assert.deepEqual(ok(undo).state.perkSystem.assignments,[a]);
});

function luckyOffer(...args){
  const g=offered(ready(...args));
  g.state.perkSystem.assignments.push({id:'luck',perkId:'lucky-break',playerId:'a',status:'active'});
  return g;
}
const luckyCmd=(g,command,index)=>request(g,command+'-scholar-lucky','gate',index===undefined?{}:{optionIndex:index});
const canUse=g=>require('../perk-lucky-break').availableForPlayer(g.state,'a');
test('Lucky Break · compare one Road Scholar space privately, correct and replay without consuming a space',()=>{
  let g=luckyOffer();
  const original=root(g).roadScholar.options,w=root(g).tokenWheel;
  assert.equal(scholar.view(g,root(g),true,false).canUseScholarLucky,true);
  const cmd=luckyCmd(g,'use',1);
  assert.equal(spins.execute(g,'host',cmd,now).status,403);
  for(const patch of [{optionIndex:-1},{optionIndex:'0'},{tokenId:'extra'},{expectedVersion:-1},{spinStage:'slice'}])
    assert.equal(spins.execute(g,'alice',{...cmd,...patch},now).ok,false);
  g=run(g,cmd,'alice',()=>.9);
  const use=root(g).roadScholar.luckyBreak;
  assert.equal(use.original.id,'slot-6');assert.equal(use.reroll.id,'slot-10');
  assert.deepEqual(scholar.view(g,root(g),true,false).luckyComparison,{index:1,options:[use.original.name,use.reroll.name]});
  assert.deepEqual(scholar.view(g,root(g),false,true),{scholarOptions:[],canUndoScholarLucky:true});
  assert.deepEqual(scholar.view(g,root(g),false,false),{scholarOptions:[]});
  assert.equal(scholar.publicRoll(root(g)).roadScholar,undefined);
  assert.equal(canUse(g),false);
  assert.match(require('../perk-save-guard').snapshotConflict(g,{...g.state,luckyBreakWheelUses:[]}),/Lucky Break/);
  assert.equal(spins.execute(g,'host',luckyCmd(g,'choose',0),now).status,403);
  for(const bad of [luckyCmd(g,'use',0),luckyCmd(g,'undo'),luckyCmd(g,'choose',2),request(g,'choose-road-scholar','gate',{optionIndex:0})])
    assert.equal(spins.execute(g,'alice',bad,now).ok,false);
  g=run(g,luckyCmd(g,'choose',1));
  assert.deepEqual(root(g).roadScholar.options,[original[0],use.reroll]);
  assert.deepEqual(root(g).tokenWheel,w);
  g=run(g,request(g,'choose-road-scholar','gate',{optionIndex:1}));
  assert.equal(root(g).tokenWheel.landing.id,use.reroll.id);
  assert.equal(spins.execute(g,'host',luckyCmd(g,'undo'),now).ok,false);
  g=run(g,request(g,'reopen-road-scholar','slice'),'host');
  g=run(g,luckyCmd(g,'undo'),'host');
  assert.deepEqual(root(g).roadScholar.options,original);assert.equal(canUse(g),false);
  g=run(g,luckyCmd(g,'undo'),'host');
  assert.equal(canUse(g),true);
  g=run(g,luckyCmd(g,'use',0),'alice',()=>{throw Error('no fresh roll');});
  assert.deepEqual(root(g).roadScholar.luckyBreak.reroll,use.reroll);
  g=run(g,luckyCmd(g,'choose',0));
  assert.deepEqual(root(g).roadScholar.options,original);assert.equal(canUse(g),false);
  g=run(g,request(g,'choose-road-scholar','gate',{optionIndex:1}));
  g=run(g,request(g,'accept-spin','slice'));
  assert.deepEqual(root(g).tokenWheel.slots.filter((_,i)=>i!==6),w.slots.filter((_,i)=>i!==6));
  assert.equal(spins.execute(g,'host',luckyCmd(g,'undo'),now).ok,false);
  g.state.gym++;assert.equal(canUse(g),true);
});
test('Lucky Break · Road Scholar draws from the unchanged weighted Gate and respects Route or Class spending',()=>{
  let g=luckyOffer('training',0);
  const original=root(g).roadScholar.options;
  const classUse={targetPlayerId:'a',gym:1,series:'Kanto',rolls:[{luckyBreak:{stage:'spent'}}]};
  const routeUse={playerId:'a',luckyBreak:{series:'Kanto',gym:1}};
  for(const previous of [{classAcquisitions:[classUse]},{v2:{routeEncounterBySeriesId:{Kanto:{routes:[{encounterResults:[routeUse]}]}}}}]){
    const spent={...g,state:{...g.state,...previous}};
    assert.equal(scholar.view(spent,root(spent),true,false).canUseScholarLucky,undefined);
    assert.equal(spins.execute(spent,'alice',luckyCmd(spent,'use',0),now).ok,false);
    assert.ok(run(spent,request(spent,'choose-road-scholar','gate',{optionIndex:0})));
  }
  g=run(g,luckyCmd(g,'use',1),'alice',()=>0);
  assert.deepEqual(root(g).roadScholar.luckyBreak.reroll,original[0]);
  g=run(g,luckyCmd(g,'choose',1));
  assert.deepEqual(root(g).roadScholar.options,[original[0],original[0]]);
  g=run(g,request(g,'choose-road-scholar','gate',{optionIndex:1}));
  assert.equal(root(g).sliceId,original[0].id);
});

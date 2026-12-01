'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),C=require('../victory-road-ceasefire'),E=require('../token-control-effects'),R=require('../victory-road-rewards'),L=require('../victory-road-ledger');
test('Ceasefire authoritative payment/schedule persist and retry exactly once, reject forgeries and undo together',()=>{
 const g=rewardFixture('ceasefire'),before=structuredClone(g);assert.equal(R.execute(g,'stranger',command(g),'now').ok,false);
 const r=R.execute(g,'alice',command(g),'now');assert.equal(r.ok,true,r.reason);assert.deepEqual(g,before);assert.equal(r.game.state.players[0].balance,4000);assert.equal(r.game.state.moneyLedger.length,1);assert.equal(r.game.state.modifierInstances[0].gymKey,'Kanto:G3');assert.equal(E.ceasefireActive(r.game.state),false);
 assert.equal(R.execute(r.game,'alice',command(g),'later').duplicate,true);const saved=JSON.parse(JSON.stringify(r.game));saved.state.gym=3;assert.equal(E.ceasefireActive(saved.state),true);saved.state.gym=4;assert.equal(E.ceasefireActive(saved.state),false);
 const forged=structuredClone(r.game.state);forged.modifierInstances=[];assert.ok(R.snapshotConflict(r.game,forged));
 const dependent=structuredClone(r.game);dependent.state.players[0].balance=3999;assert.equal(R.execute(dependent,'host',command(dependent,'undo-reward'),'later').ok,false);
 const u=R.execute(r.game,'host',command(r.game,'undo-reward'),'later');assert.equal(u.ok,true,u.reason);assert.equal(u.game.state.players[0].balance,0);assert.equal(u.game.state.moneyLedger.length,0);assert.equal(u.game.state.modifierInstances.length,0);
});
test('Duplicate awards share one nonstacking Gym; each cash award and source has independent ordered undo',()=>{
 const g=rewardFixture('ceasefire'),roll=g.victoryRoad.rolls[0],first=C.apply(g,roll,undefined,'now');first.state.players=first.state.players.map(p=>({...p,balance:4000}));const second=C.apply({state:first.state},{...roll,id:'second'},undefined,'later');second.state.players=second.state.players.map(p=>({...p,balance:8000}));assert.equal(second.state.modifierInstances.length,1);assert.equal(second.state.modifierInstances[0].awardSourceIds.length,2);assert.equal(second.state.moneyLedger.length,2);assert.ok(C.reason(second.state,first.patch));assert.equal(C.reason(second.state,second.patch),'');const undo=C.reverse(second.state,second.patch);assert.deepEqual(undo.modifierInstances,first.state.modifierInstances);assert.equal(require('../modifier-selection').modifierLoad(undo.modifierInstances,'Kanto:G3'),1);
});
test('Actual Series transition carries the scheduled Modifier into next Series Gym 1, with no later extension',()=>{
 const g=require('./series-transition-fixture')();g.state.players.find(p=>p.id==='a').balance=0;const award=C.apply(g,{id:'carry',playerId:'a',sliceAcceptedAt:'yes'},undefined,'now');g.state=award.state;const result=require('../series-transition-commands').execute(g,'host',{command:'finalize-series',nextSeries:'Hoenn',requestId:'ceasefire',expectedVersion:g.version},'2026-11-26T10:00:00Z');assert.equal(result.ok,true,result.error);assert.equal(E.ceasefireActive(result.game.state),true);assert.equal(result.game.state.modifierInstances[0].gymKey,'Hoenn:G1');result.game.state.gym=2;assert.equal(E.ceasefireActive(result.game.state),false);
});
test('Bans, Restricts, Curses, forced trades/releases and theft are blocked; resource effects remain legal',()=>{
 const g=rewardFixture('ceasefire'),s=C.apply(g,g.victoryRoad.rolls[0],undefined,'now').state;s.gym=3;
 const contract=require('../token-effect-contract');for(const d of contract.list.filter(d=>d.family==='Curse'||['extra-ban-token','restrict-token','steal-token','revenge'].includes(d.id)))assert.ok(E.ceasefireTokenReason(s,d),d.id);
 for(const id of ['snatch','incinerate','infestation','unban-token','immunity','clear-smog','wicked-blow','surging-strikes','parting-shot'])assert.equal(E.ceasefireTokenReason(s,id),'',id);
 assert.ok(E.ceasefireReason(s,'forced-trade'));assert.equal(E.ceasefireReason(s,'resource-theft'),'');
 const act={actorPlayerId:'a',payload:{declaringPlayerId:'a'}};assert.match(require('../token-declaration-legality').validate(s,act,contract.list.find(d=>d.id==='steal-token'),{}).reason,/Ceasefire/);
 s.lingeringStatuses=[{id:'old',type:'restrict',status:'active',targetPokemonName:'Abra',applicationScope:'globalSpecies',series:'Kanto',gym:2,durationGyms:3}];assert.equal(E.battleLegality(s,s.pokemonRecords[0],'Abra',{series:'Kanto',gym:3}).legal,false,'existing effects are not removed');
});
test('Forced trades and sanctions are blocked while resource destinations remain available',()=>{
 const g=rewardFixture('ceasefire');g.state=C.apply(g,g.victoryRoad.rolls[0],undefined,'now').state;g.state.gym=3;g.state.testingTools={freeMode:true};
 const choices=require('../temporary-action-runtime').choices(g.state,'a');assert.equal(choices.some(g=>g.type==='swap-meet'),false);assert.equal(choices.some(g=>g.type==='sanctions-office'),false);assert.equal(choices.some(g=>g.type==='repo-office'),true);
 assert.throws(()=>require('../temporary-action-sanctions').apply(g,g.state.players[0],{},'visit','now'),/Ceasefire/);assert.throws(()=>require('../temporary-action-transfers').applySwap(g,g.state.players[0],{},'now'),/Ceasefire/);
});
test('Opening imports the scheduled canonical instance into load, duplicate and suppression checks',()=>{
 const g=rewardFixture('ceasefire');g.id='opening';g.state=C.apply(g,g.victoryRoad.rolls[0],undefined,'now').state;g.state.gym=3;g.state.testingTools={freeMode:true};g.state.phaseState['Kanto:G3']={currentPhase:'start'};
 const result=require('../opening-flow-commands').execute(g,'host',{command:'start',profile:'forecasts',gymKey:'Kanto:G3',requestId:'opening',expectedVersion:g.version},{now:'2026-11-26T12:00:00Z',random:()=>0});assert.equal(result.ok,true,result.reason);
 const selection=require('../modifier-selection'),generation=result.game.openingFlowLedger.generation;assert.equal(generation.startingLoad,1);
 for(const id of ['restricted-list','trade-deadline'])assert.equal(selection.assess(selection.catalog.entries.find(d=>d.id===id),generation,{}).reason,'fully_suppressed');
 assert.equal(selection.assess(selection.catalog.entries.find(d=>d.id==='ceasefire'),generation,{}).reason,'already_active_nonstackable');
});
test('Trial by Fire retains ordinary legality',()=>{
 const g=rewardFixture('ceasefire'),s=C.apply(g,g.victoryRoad.rolls[0],undefined,'now').state;s.gym=3;s.players[0].balance=100000;
 const deals=require('../temporary-dragon-deals'),offer=require('../temporary-offer-data').dragons.find(d=>d.delayed);assert.ok(offer);assert.equal(deals.legal(s,s.pokemonRecords[0],offer,{tms:['a','b','c'],moves:['a'],abilities:['a'],stab:['a'],donors:[]}),true);
});
test('Existing Foresight activation revalidation does not treat its Teleport return as a new declaration',()=>{
 const g=rewardFixture('ceasefire'),s=C.apply(g,g.victoryRoad.rolls[0],undefined,'now').state;s.gym=3;
 s.pokemonRecords=Array.from({length:5},(_,i)=>({id:'p'+i,name:'Abra',trainerId:'a',status:'Active',rosterType:'Active'}));
 const definition=require('../token-effect-contract').definitionFor('foresight-curse'),activity={actorPlayerId:'a',payload:{declaringPlayerId:'a'}},draft={targetPokemonIds:s.pokemonRecords.map(p=>p.id)};
 const validate=require('../token-declaration-legality').validate;assert.match(validate(s,activity,definition,draft,{...g,state:s}).reason,/Ceasefire/);const returning=validate(s,activity,definition,draft,{...g,state:s},{existingActivation:true});assert.equal(returning.ok,true,returning.reason);
});
function rewardFixture(sliceId){
 const g={version:1,members:[{userId:'host',role:'owner'}],state:{series:'Kanto',gym:2,players:[{id:'a',name:'A',siteUserId:'alice',inventory:[],balance:0}],pokemonRecords:[{id:'one',name:'Abra',naturalTier:'Safari',trainerId:'a',status:'Active',rosterType:'Active',effectBuffs:[]},{id:'other',name:'Abra',trainerId:'b',status:'Active',rosterType:'Active'}],lingeringStatuses:[],phaseState:{'Kanto:G2':{currentPhase:'battle-results',flowState:'victoryRoad'}},gymResults:[{id:'result',key:'Kanto:G2',finalizedAt:'now',placements:[{playerId:'a',rank:1}]}]}};
 const values=[.8,.99],start=L.start(g,{playerId:'a',expectedVersion:1,requestId:'start'},{now:'now',random:()=>values.shift()});assert.equal(start.ok,true,start.reason);g.victoryRoad=start.ledger;
 const selected=L.select(g,{playerId:'a',rollId:start.roll.id,expectedVersion:1,requestId:'select'},{now:'now',eligibility:()=>true,random:()=>.9});assert.equal(selected.ok,true,selected.reason);g.victoryRoad=selected.ledger;assert.equal(selected.roll.sliceId,sliceId);g.victoryRoad.rolls[0].sliceAcceptedAt="now";return g;
}
function command(g,command='claim',choices){return {command,playerId:'a',rollId:g.victoryRoad.rolls[0].id,expectedVersion:g.version,requestId:command,...(choices?{choices}:{})};}


function teamFixture(){return {id:"team-test",version:1,members:[{userId:"host",role:"owner"}],state:{interactionEvents:[],transactions:[],log:[],lingeringStatuses:[],series:"Kanto",gym:1,players:[{id:"a",siteUserId:"alice",badgePoints:0}],pokemonRecords:[{id:"one",trainerId:"a",name:"Gible"}],phaseState:{"Kanto:G1":{currentPhase:"battle",battlePhase:{substep:"teamPreparation"}}},teambuilder:{activeBuildByPlayerId:{a:"draft"},buildsByPlayerId:{a:[{id:"draft",playerId:"a",series:"Kanto",gym:1,slots:[{pokemonRecordId:"one",moves:["Tackle"],ability:"Sand Veil",level:999,evs:{hp:999,atk:999,def:999},ivs:{atk:999},setSnapshot:{ability:"FORGED"},effectiveTierCap:"Master Elite"}]}]}}}};}

test('Negative exact-target effects allow self targets but reject opposing and mixed selections before consumption',()=>{
 const g=rewardFixture('ceasefire');g.state=C.apply(g,g.victoryRoad.rolls[0],undefined,'now').state;g.state.gym=3;
 const validate=require('../token-declaration-legality').validate,contract=require('../token-effect-contract');
 for(const id of ['clear-smog','wicked-blow','surging-strikes','common-candy','arena-trap']){
  assert.equal(E.ceasefirePokemonReason(g.state,id,'a',['one']),'');
  assert.match(E.ceasefirePokemonReason(g.state,id,'a',['one','other']),/Ceasefire/);
  const before=JSON.stringify(g),activity={actorPlayerId:'a',payload:{declaringPlayerId:'a'}};
  const result=validate(g.state,activity,contract.definitionFor(id),{targetPokemonId:'other',targetPokemonIds:['one','other']},g);
  assert.equal(result.ok,false);assert.match(result.reason,/Ceasefire/);assert.equal(JSON.stringify(g),before);
 }
});

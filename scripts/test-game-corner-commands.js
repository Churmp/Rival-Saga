'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),commands=require('../game-corner-commands.js'),timing=require('../provisional-declaration-runtime.js'),undo=require('../undo-commands.js');
test('M5.3 Casino Night grants House Credit through the real visit and Roulette spends it before cash',()=>{
  const g=fixture(['House Player']);
  Object.assign(g.state.players[0],{balance:0,inventory:[]});
  g.state.modifierInstances=[{id:'casino',modifierId:'casino-night',gymKey:'Kanto:G3',status:'active'}];
  const start={command:'start',playerId:'a',requestId:'casino-visit',expectedVersion:g.version};
  const visited=commands.execute(g,'actor',start,'now');
  assert.equal(visited.ok,true,visited.error);
  const reloaded=JSON.parse(JSON.stringify(visited.game));
  assert.equal(reloaded.state.actionServiceSessions[0].houseCredit,5000);
  assert.equal(commands.execute(reloaded,'actor',start,'later').duplicate,true);
  const played=commands.execute(reloaded,'actor',{...start,requestId:'play',command:'roulette-start',expectedVersion:reloaded.version},'later');
  assert.equal(played.ok,true,played.error);
  assert.equal(played.game.state.actionServiceSessions[0].houseCredit,2000);
  const d=played.game.undoFoundation.decisions.at(-1);
  const reversed=undo.execute(played.game,'host',{command:'undo',decisionId:d.id,requestId:'undo',expectedVersion:played.game.version},'later');
  assert.equal(reversed.ok,true,reversed.error);
  assert.equal(reversed.game.state.actionServiceSessions[0].houseCredit,5000);
});
function fixture(perks=[]){const g={version:1,members:[{userId:'host',role:'owner'},{userId:'actor',role:'player'}],state:{series:'Kanto',gym:3,currentPhase:'action',phaseState:{},players:[{id:'a',siteUserId:'actor',name:'A',perks}],actionServiceSessions:[],log:[]}};const gym=timing.actionGymState(g.state,{create:true});gym.turnOrderPlayerIds=['a'];timing.reserveDestination(g.state,{playerId:'a',locationId:'gamecorner',serviceId:'gamecorner-visit',actionNumber:1,requestId:'reserve'},'now');return g;}

function modifierVisit(active=[],gambler=false,beforeStart){
 const now='2026-12-10T12:00:00Z',game=fixture(),state=game.state,key='Kanto:G1';
 if(gambler)state.players[0].trainerClass='Gambler';
 state.gym=1;state.currentPhase='start';state.phaseState={[key]:{currentPhase:'start'}};
 Object.assign(state.players[0],{balance:5000,inventory:[]});
 require('../route-action-commands').ensureRoutes(state);
 require('../modifier-facilities').captureGymStart(game);
 state.currentPhase='action';state.phaseState[key].currentPhase='action';
 const gym=timing.actionGymState(state,{create:true});gym.turnOrderPlayerIds=['a'];
 timing.reserveDestination(state,{playerId:'a',locationId:'gamecorner',serviceId:'gamecorner-visit',actionNumber:1,requestId:'reserve-g1'},now);
 for(const modifierId of active)require('../modifier-roulette-effects').apply(game,{addModifierId:modifierId,instanceId:modifierId},now);
 if(beforeStart)beforeStart(game);
 const started=commands.execute(game,'actor',{command:'start',playerId:'a',requestId:'visit',expectedVersion:game.version},now);
 assert.equal(started.ok,true,started.error);
 return started.game;
}

for(const [wheel,roll,active] of [['add',0.45,[]],['change',0.15,['prize-money','hazard-pay']],
 ['remove',0.8,['prize-money','hazard-pay']],['rigged',0.96,['prize-money','hazard-pay']],
 ['empty-change',0.15,[]],['empty-remove',0.8,[]]])test('M15.3 Game Corner resolves '+wheel+' once and replays it after refund',t=>{
 const rng=t.mock.method(require('../event-engine-commands'),'random',()=>roll);
 const game=modifierVisit(active),now='2026-12-10T12:00:00Z';
 game.state.actionServiceSessions[0].houseCredit=400;
 const run=(g,command,requestId,user='actor',extra={})=>commands.execute(g,user,
  {command,playerId:'a',requestId,expectedVersion:g.version,...extra},now);
 const spin=(g,id)=>run(g,'modifier-roulette-start',id);
 const view=g=>g.state.actionServiceSessions[0].modifierRoulette;
 const choice=(g,id,choiceId,user='actor')=>run(g,'modifier-roulette-choose',id,user,{choiceId});
 assert.equal(run(game,'modifier-roulette-start','foreign','host').status,403);
 assert.equal(run(game,'modifier-roulette-start','forged','actor',{roll:0.99}).status,400);
 const first=spin(game,'first');assert.equal(first.ok,true,first.error);
 let current=JSON.parse(JSON.stringify(first.game));
 assert.equal(spin({...current,version:game.version},'first').duplicate,true);
 assert.equal(current.state.moneyLedger.filter(row=>row.sourceLabel==='Gym Modifier Roulette').length,1);
 assert.equal(current.state.actionServiceSessions[0].houseCredit,0);
 assert.equal(view(current).converted,wheel.startsWith('empty'));
 const decisions=[];
 if(view(current).step==='target'){
  assert.equal(choice(current,'foreign-choice','prize-money','host').status,403);
  assert.equal(choice(current,'invalid-choice','forged').status,409);
  decisions.push('prize-money');
 }
 if(wheel==='rigged')decisions.push('sale-week');
 function chooseAll(saved,prefix){
  for(const [i,id] of decisions.entries()){
   const chosen=choice(saved,prefix+i,id);assert.equal(chosen.ok,true,chosen.error);
   assert.equal(choice(chosen.game,prefix+i,id).duplicate,true);
   saved=JSON.parse(JSON.stringify(chosen.game));
  }
  return saved;
 }
 current=chooseAll(current,'choose');
 assert.equal(view(current).status,'completed');
 if(wheel==='rigged'){
  assert.equal(current.state.modifierInstances.find(row=>row.id==='prize-money').status,'canceled');
  assert.equal(require('../modifier-economy').active(current.state,'sale-week').modifierId,'sale-week');
 }
 if(wheel==='remove')assert.equal(current.state.modifierInstances.filter(row=>row.status==='active').length,1);
 const decision=current.undoFoundation.decisions.at(-1);
 assert.equal(decision.type,'undoModifierRoulette');
 if(decision.effect.addModifierId)assert.ok(!decision.effect.instanceId.includes(decision.effect.routeSeed));
 assert.equal(spin(current,'already-played').status,409);
 const forged=structuredClone(current.state);forged.actionServiceSessions[0].modifierRoulette.status='playing';
 assert.match(commands.snapshotConflict(current,forged),/Game Corner decisions/);
 const reversed=undo.execute(current,'host',{command:'undo',decisionId:decision.id,requestId:'reverse',expectedVersion:current.version},now);
 assert.equal(reversed.ok,true,reversed.error);
 assert.deepEqual(reversed.game.state.modifierInstances,game.state.modifierInstances);
 assert.equal(reversed.game.state.players[0].balance,5000);
 assert.equal(reversed.game.state.actionServiceSessions[0].houseCredit,400);
 assert.equal(reversed.game.state.moneyLedger.length,0);
 const replay=spin(reversed.game,'replay');assert.equal(replay.ok,true,replay.error);
 const replayed=chooseAll(replay.game,'replay-choice');
 assert.equal(view(replayed).message,view(current).message);
 assert.deepEqual(replayed.state.modifierInstances,current.state.modifierInstances);
 assert.equal(rng.mock.callCount(),1);
});

test('M15.3 rejects unresolved preflight and insufficient funds before any draw or charge',t=>{
 const rng=t.mock.method(require('../event-engine-commands'),'random',()=>0.45);
 const game=modifierVisit(),run=g=>commands.execute(g,'actor',
  {command:'modifier-roulette-start',playerId:'a',requestId:'spin',expectedVersion:g.version},'2026-12-10T12:00:00Z');
 const missing=structuredClone(game);delete missing.facilityGymStart;
 assert.match(run(missing).error,/waiting for current Gym/);
 game.state.actionServiceSessions[0].houseCredit=0;
 game.state.players[0].balance=999;
 assert.match(run(game).error,/Insufficient funds/);
 assert.equal(rng.mock.callCount(),0);
 assert.equal(game.state.actionServiceSessions[0].purchases.length,0);
});

test('M15.3 Presence pauses a rolled Class modifier and only its owner can complete the spin',t=>{
 const game=modifierVisit(),state=game.state,key='Kanto:G3',now='2026-12-10T12:00:00Z';
 const player=state.players[0],visit=state.actionServiceSessions[0];
 const action=timing.actionGymState(state);
 state.gym=3;state.phaseState={[key]:{currentPhase:'action'}};
 visit.gym=3;action.gym=3;state.actionPhaseState.selections={'Kanto-G3':action};
 Object.assign(player,{trainerClass:'Ace Trainer',trainerClassInstanceId:'ace'});
 state.classStateByPlayerId={a:{instanceId:'ace',className:'Ace Trainer',presence:2,presenceGymKey:key}};
 // Isolate the Class outcome so this test exercises the protected continuation.
 t.mock.method(require('../modifier-roulette-effects'),'preflight',()=>({ready:true,emptyGym:true,targets:[],
  add:{eligible:[{modifierId:'classless-gym',weight:1,legalParameters:[{}]}]}}));
 t.mock.method(require('../event-engine-commands'),'random',()=>0.45);
 const started=commands.execute(game,'actor',{command:'modifier-roulette-start',playerId:'a',requestId:'spin',expectedVersion:game.version},now);
 assert.equal(started.ok,true,started.error);
 const paused=JSON.parse(JSON.stringify(started.game));
 assert.equal(paused.state.actionServiceSessions[0].modifierRoulette.step,'presence');
 assert.equal(paused.state.players[0].balance,5000);
 assert.equal(paused.state.moneyLedger.length,1);
 assert.ok(!paused.state.modifierInstances?.length);
 const activity=paused.state.interactionEvents[0];
 const presence=require('../class-presence-choice');
 const choice={playerId:'a',activityId:activity.id,protect:true,expectedVersion:paused.version,requestId:'presence'};
 assert.equal(presence.execute(paused,'host',choice,now).status,403);
 const chosen=presence.execute(paused,'actor',choice,now);assert.equal(chosen.ok,true,chosen.error);
 const resolved=chosen.game;
 assert.equal(presence.execute(resolved,'actor',choice,now).duplicate,true);
 assert.equal(resolved.state.actionServiceSessions[0].modifierRoulette.status,'completed');
 assert.equal(resolved.state.classStateByPlayerId.a.presence,1);
 assert.equal(require('../token-control-effects').playerSystemSuppressed(resolved.state,'a','class'),false);
 const decision=resolved.undoFoundation.decisions.at(-1);
 const reversed=undo.execute(resolved,'host',{command:'undo',decisionId:decision.id,requestId:'reverse',expectedVersion:resolved.version},now);
 assert.equal(reversed.ok,true,reversed.error);
 assert.equal(reversed.game.state.classStateByPlayerId.a.presence,2);
 assert.equal(reversed.game.state.moneyLedger.length,0);
 assert.equal(reversed.game.state.actionServiceSessions[0].houseCredit,2000);
});
test('Game Corner server visit grants credit once, checks actor, persists and refunds Action on host undo',()=>{
 for(const perks of [[],['House Player']]){const g=fixture(perks),c={command:'start',playerId:'a',requestId:'start',expectedVersion:g.version};assert.equal(commands.execute(g,'host',c,'now').status,403);const r=commands.execute(g,'actor',c,'now');assert.equal(r.ok,true,r.error);const game=r.game;assert.equal(game.state.actionServiceSessions[0].houseCredit,perks.length?3000:2000);assert.equal(commands.execute(game,'actor',c,'now').duplicate,true);
 const forged=structuredClone(game.state);timing.actionGymState(forged).playerVisits.a=[];assert.ok(commands.snapshotConflict(game,forged));
 const d=game.undoFoundation.decisions[0],reverted=undo.execute(JSON.parse(JSON.stringify(game)),'host',{command:'undo',decisionId:d.id,requestId:'undo',expectedVersion:game.version},'later');assert.equal(reverted.ok,true,reverted.error);assert.equal(reverted.game.state.actionServiceSessions.length,0);assert.equal(timing.actionUsed(timing.actionGymState(reverted.game.state),'a',reverted.game.state),0);
 const changed=structuredClone(game);changed.state.actionServiceSessions[0].houseCredit=0;assert.ok(require('../game-corner-visit.js').reason(changed,d));
 }
});

test('Roulette charges once, retains wheels and spins through undo, and resolves every space type',()=>{
 for(const index of [0,4,5,6,7,8,9]){const g=fixture();g.state.players[0].balance=10000;g.state.players[0].inventory=[];let game=commands.execute(g,'actor',{command:'start',playerId:'a',requestId:'visit',expectedVersion:g.version},'now').game;
 const run=(g,command,extra={})=>commands.execute(g,'actor',{command,playerId:'a',requestId:command+g.version,expectedVersion:g.version,...extra},'now');
 let r=run(game,'roulette-start');assert.equal(r.ok,true,r.error);game=r.game;assert.equal(game.state.players[0].balance,9000);const wheel=structuredClone(game.state.actionServiceSessions[0].roulette.spaces);assert.equal(wheel.length,12);
 const replay=Object.values(game.rouletteReplay)[0];replay.spins=[{index,options:require('../token-shop-data.js').slice(0,index===8?5:3)}];
 r=run(game,'roulette-spin');assert.equal(r.ok,true,r.error);game=r.game;const d=game.undoFoundation.decisions.at(-1),outcome=game.state.actionServiceSessions[0].roulette.spins[0].index;
 r=undo.execute(JSON.parse(JSON.stringify(game)),'host',{command:'undo',decisionId:d.id,requestId:'undo-spin',expectedVersion:game.version},'later');assert.equal(r.ok,true,r.error);
 r=run(r.game,'roulette-spin');assert.equal(r.ok,true,r.error);game=r.game;assert.equal(game.state.actionServiceSessions[0].roulette.spins[0].index,outcome);
 if([4,8].includes(index)){const count=index===8?2:1;r=run(game,'roulette-choice',{indices:Array.from({length:count},(_,i)=>i)});assert.equal(r.ok,true,r.error);assert.equal(r.game.state.players[0].inventory.length,count);}
 if([5,6].includes(index))assert.equal(game.state.actionServiceSessions[0].roulette.remainingSpins,index===5?2:3);
 const forged=structuredClone(game.state);forged.actionServiceSessions[0].roulette.remainingSpins=99;assert.ok(commands.snapshotConflict(game,forged));
 }
});

test('Roulette loss credit requires another eligible game and is restored on undo',()=>{
 for(const huntPlayed of [false,true]){const g=fixture();Object.assign(g.state.players[0],{balance:10000,inventory:[]});if(huntPlayed)g.state.actionServiceSessions.push({id:'old-hunt',locationId:'gamecorner',playerId:'a',series:'Kanto',gym:3,status:'completed',hunt:{status:'completed'}});
 let game=commands.execute(g,'actor',{command:'start',playerId:'a',requestId:'visit',expectedVersion:g.version},'now').game;
 game.state.actionServiceSessions[0].playedGames.push('alter-ego');
 game=commands.execute(game,'actor',{command:'roulette-start',playerId:'a',requestId:'play',expectedVersion:game.version},'now').game;Object.values(game.rouletteReplay)[0].spins=[{index:9}];
 const c={command:'roulette-spin',playerId:'a',requestId:'spin',expectedVersion:game.version};const r=commands.execute(game,'actor',c,'2026-12-10T12:00:00Z');assert.equal(r.ok,true,r.error);game=r.game;assert.equal(game.state.actionServiceSessions[0].houseCredit,huntPlayed?0:1000);assert.equal(commands.execute(game,'actor',c,'now').duplicate,true);
 }
});

test('A complete loss funds an unplayed Modifier Roulette when it is the last eligible game',()=>{
 const now='2026-12-10T12:00:00Z',game=modifierVisit();
 const run=(game,command)=>commands.execute(game,'actor',{command,playerId:'a',requestId:command,expectedVersion:game.version},now);
 const visit=game.state.actionServiceSessions[0];
 visit.playedGames.push('legendary-hunt','alter-ego');
 const start=run(game,'roulette-start');assert.equal(start.ok,true,start.error);
 Object.values(start.game.rouletteReplay)[0].spins=[{index:9}];
 const lost=run(start.game,'roulette-spin');assert.equal(lost.ok,true,lost.error);
 assert.equal(lost.game.state.actionServiceSessions[0].houseCredit,1000);
 const next=run(lost.game,'modifier-roulette-start');assert.equal(next.ok,true,next.error);
 assert.equal(next.game.state.actionServiceSessions[0].purchases.at(-1).paid,0);
});

test('Hunt reward catalog claims and undoes every reward type and Legendary package',()=>{
 const hunt=require('../legendary-hunt-commands.js'),data=require('../legendary-hunt.js'),tokens=require('../token-shop-data.js');
 for(const reward of [...Object.keys(data.rewards),'legendary']){
  const g=fixture();Object.assign(g.state.players[0],{balance:10000,inventory:[],pokemon:['Pikachu'],pokemonIds:['p']});g.state.pokemonRecords=[{id:'p',name:'Pikachu',trainerId:'a',status:'Active',rosterType:'Active',effectBuffs:[]}];
  let game=commands.execute(g,'actor',{command:'start',playerId:'a',requestId:'visit',expectedVersion:g.version},'now').game;
  const offer=reward==='legendary'?hunt.offers(game.state,4)[0]:{id:reward,label:data.rewards[reward].label,tokens:data.rewards[reward].tokenCap?tokens.slice(0,data.rewards[reward].draft?3:1):[]};
  const session=game.state.actionServiceSessions[0];session.hunt={status:'playing',stage:'choice',round:reward==='legendary'?4:1,offers:[offer],rewards:[],bonusActions:0};
  const taxable=['training','certification'].includes(reward),tax=require('../perk-tax-collector');
  if(taxable||reward==='legendary'){
   game.state.players.push({id:'collector',balance:0,perks:['Tax Collector']});tax.open(game.state);
   tax.current(game.state).marks.push({id:'mark',playerId:'collector',targetId:'a',status:'active'});
   if(reward==='legendary')offer.bonuses=['certification'];
  }
  const before=structuredClone(game),c={command:'hunt-claim',playerId:'a',offerIndex:0,pokemonId:'p',tokenIndex:0,requestId:'claim',expectedVersion:game.version};let r=commands.execute(game,'actor',c,'now');assert.equal(r.ok,true,reward+': '+r.error);game=r.game;assert.equal(game.state.actionServiceSessions[0].hunt.status,'completed');assert.equal(commands.execute(game,'actor',c,'now').duplicate,true);
  const d=game.undoFoundation.decisions.at(-1);r=undo.execute(JSON.parse(JSON.stringify(game)),'host',{command:'undo',decisionId:d.id,requestId:'undo',expectedVersion:game.version},'later');assert.equal(r.ok,true,reward+': '+r.error);assert.deepEqual(r.game.state.players,before.state.players);assert.deepEqual(r.game.state.pokemonRecords,before.state.pokemonRecords);
  if(taxable){
   assert.equal(game.state.players.at(-1).balance,750);
   assert.deepEqual(tax.current(game.state).charges.map(c=>c.applicationId),[d.id]);assert.deepEqual(tax.current(r.game.state).charges,[]);
  }
  if(reward==='legendary'){
   assert.ok(game.state.pokemonRecords.find(p=>p.source==='Legendary Hunt').effectBuffs.some(b=>b.type==='badgeReduction'));
   assert.deepEqual(tax.current(game.state).charges,[]);
  }
 }
});
test('Hunt rounds retain outcomes through undo, enforce once per Gym and charge once',()=>{
 const g=fixture();Object.assign(g.state.players[0],{balance:10000,inventory:[]});let game=commands.execute(g,'actor',{command:'start',playerId:'a',requestId:'visit',expectedVersion:g.version},'now').game;
 const run=(g,command)=>commands.execute(g,'actor',{command,playerId:'a',requestId:command+g.version,expectedVersion:g.version},'now');
 let r=run(game,'hunt-start');assert.equal(r.ok,true,r.error);game=r.game;assert.equal(game.state.players[0].balance,9000);assert.equal(run(game,'hunt-start').status,409);
 const cache=Object.values(game.huntReplay)[0];cache[1]={roll:0.1,offers:require('../legendary-hunt-commands.js').offers(game.state,1)};
 r=run(game,'hunt-roll');assert.equal(r.ok,true,r.error);game=r.game;const saved=structuredClone(game.state.actionServiceSessions[0].hunt.offers),d=game.undoFoundation.decisions.at(-1);
 r=undo.execute(JSON.parse(JSON.stringify(game)),'host',{command:'undo',decisionId:d.id,requestId:'undo-roll',expectedVersion:game.version},'later');assert.equal(r.ok,true,r.error);r=run(r.game,'hunt-roll');assert.equal(r.ok,true,r.error);assert.deepEqual(r.game.state.actionServiceSessions[0].hunt.offers,saved);
 r=run(r.game,'hunt-continue');assert.equal(r.ok,true,r.error);assert.equal(r.game.state.actionServiceSessions[0].hunt.round,2);
});

test('Hunt rejects rival development targets and protects team-referenced acquisitions from undo',()=>{
 const g=fixture();Object.assign(g.state.players[0],{balance:10000,inventory:[]});g.state.pokemonRecords=[{id:'rival-mon',trainerId:'rival',status:'Active',rosterType:'Active'}];let game=commands.execute(g,'actor',{command:'start',playerId:'a',requestId:'visit',expectedVersion:g.version},'now').game;
 const v=game.state.actionServiceSessions[0];v.hunt={status:'playing',stage:'choice',round:2,offers:[{id:'training',label:'Training',tokens:[]}],rewards:[],bonusActions:0};
 const c={command:'hunt-claim',playerId:'a',offerIndex:0,pokemonId:'rival-mon',requestId:'claim',expectedVersion:game.version};assert.equal(commands.execute(game,'actor',c,'now').status,409);
 v.hunt.round=4;v.hunt.offers=require('../legendary-hunt-commands.js').offers(game.state,4);const r=commands.execute(game,'actor',c,'now');assert.equal(r.ok,true,r.error);const d=r.game.undoFoundation.decisions.at(-1);r.game.state.teambuilder={drafts:{a:{slots:[{pokemonRecordId:d.changed.find(x=>!x.before).id}]}}};assert.ok(require('../legendary-hunt-commands.js').reason(r.game,d));
});

test('B7.3 saved Roulette retired rewards close without replacement and current rewards mint canonical records',()=>{
 const g=fixture();Object.assign(g.state.players[0],{balance:10000,inventory:[]});
 let game=commands.execute(g,'actor',{command:'start',playerId:'a',requestId:'visit',expectedVersion:g.version},'now').game;
 game=commands.execute(game,'actor',{command:'roulette-start',playerId:'a',requestId:'play',expectedVersion:game.version},'now').game;
 Object.values(game.rouletteReplay)[0].spins=[{index:0}];
 game.state.actionServiceSessions[0].roulette.spaces[0]={type:'token',token:{id:'after-you',name:'After You'}};
 const c={command:'roulette-spin',playerId:'a',requestId:'spin',expectedVersion:game.version},before=structuredClone(game);
 const removed=commands.execute(game,'actor',c,'now');assert.equal(removed.ok,true,removed.error);assert.equal(removed.game.state.players[0].inventory.length,0);assert.equal(removed.game.state.actionServiceSessions[0].roulette.status,'completed');assert.equal(removed.game.state.actionServiceSessions[0].roulette.rewards[0].retired,true);assert.deepEqual(game,before);
 game.state.actionServiceSessions[0].roulette.spaces[0].token={id:'master-ball-token',name:'Old name',price:12500,tokenRuntimeState:{kind:'cooldown'},copyProvenance:{source:'old'}};
 const r=commands.execute(game,'actor',c,'now');assert.equal(r.ok,true,r.error);
 const item=r.game.state.players[0].inventory[0];assert.equal(item.catalogId,'master-ball-token');assert.equal(item.price,8500);assert.equal(item.tokenRuntimeState,undefined);assert.equal(item.copyProvenance,undefined);
});

test('B7.3 host confirms saved Roulette and Hunt choices without permission to roll',()=>{
 for(const kind of ['roulette','hunt']){
 const g=fixture();Object.assign(g.state.players[0],{balance:10000,inventory:[]});let game=commands.execute(g,'actor',{command:'start',playerId:'a',requestId:'visit',expectedVersion:g.version},'now').game;
 const v=game.state.actionServiceSessions[0],token={id:'after-you',name:'After You'};
 if(kind==='roulette'){v.roulette={status:'playing',remainingSpins:0,rewards:[],spins:[],spaces:[]};v.pending={type:'roulette-choice',count:1,options:[token]};}
 else{const data=require('../legendary-hunt');const id=Object.keys(data.rewards).find(id=>data.rewards[id].tokenCap&&!data.rewards[id].target);v.hunt={status:'playing',stage:'choice',round:1,offers:[{id,label:data.rewards[id].label,tokens:[token]}],rewards:[],bonusActions:0};}
 const c={command:kind==='roulette'?'roulette-choice':'hunt-claim',playerId:'a',requestId:'confirm',expectedVersion:game.version,...(kind==='roulette'?{indices:[0]}:{offerIndex:0,tokenIndex:0})};
 assert.equal(commands.execute(game,'host',{...c,command:kind==='roulette'?'roulette-spin':'hunt-roll'},'now').status,403);
 const pending=structuredClone(game);pending.state.interactionEvents=[{id:'response',status:'open',sourceType:'token',payload:{tokenId:'immunity'}}];assert.equal(commands.execute(pending,'host',c,'now').ok,false);
 const stranger=commands.execute(game,'stranger',c,'now');assert.equal(stranger.status,403);
 const r=commands.execute(game,'host',c,'now');assert.equal(r.ok,true,r.error);assert.equal(r.game.state.players[0].inventory.length,0);assert.equal(r.game.state.actionServiceSessions[0][kind].status,'completed');assert.equal(commands.execute(r.game,'host',c,'now').duplicate,true);
 const d=r.game.undoFoundation.decisions.at(-1),rev=undo.execute(JSON.parse(JSON.stringify(r.game)),'host',{command:'undo',decisionId:d.id,requestId:'undo-choice',expectedVersion:r.game.version},'later');assert.equal(rev.ok,true,rev.error);assert.deepEqual(rev.game.state.players,game.state.players);assert.deepEqual(rev.game.state.actionServiceSessions,game.state.actionServiceSessions);
 }
});

test('Casino Regular uses the shared visit, keeps its own replay and restores the free visit on undo',()=>{
  const game=fixture(['House Player']),s=game.state;
  Object.assign(s.players[0],{trainerClass:'Gambler',trainerClassInstanceId:'g',balance:10000,inventory:[]});
  s.classStateByPlayerId={a:{className:'Gambler',instanceId:'g'}};
  const rules=require('../modifier-action-rules');
  const start={command:'start',playerId:'a',requestId:'casino',expectedVersion:game.version};
  const result=commands.execute(game,'actor',start,'now');
  assert.ok(result.ok,result.error);
  const saved=JSON.parse(JSON.stringify(result.game)),gym=timing.actionGymState(saved.state);
  const visit=saved.state.actionServiceSessions[0];
  assert.equal(visit.houseCredit,3000);
  assert.equal(visit.casinoRegular,true);
  assert.equal(timing.actionUsed(gym,'a',saved.state),0);
  assert.equal(rules.visitCost(saved.state,'a','gamecorner').actionCost,1);
  assert.ok(commands.execute(saved,'actor',start,'later').duplicate);
  const played=commands.execute(saved,'actor',{...start,command:'roulette-start',requestId:'spin',expectedVersion:saved.version},'later');
  assert.ok(played.ok,played.error);
  assert.ok(played.game.rouletteReplay[JSON.stringify(['Kanto',3,'a',1,'casino-regular'])]);
  let current=played.game;
  for(const decision of [...current.undoFoundation.decisions].reverse()){
    const reversed=undo.execute(current,'host',{command:'undo',decisionId:decision.id,requestId:'undo-'+decision.id,expectedVersion:current.version},'later');
    assert.ok(reversed.ok,reversed.error);
    current=reversed.game;
  }
  assert.equal(current.state.actionServiceSessions.length,0);
  assert.equal(rules.visitCost(current.state,'a','gamecorner').casinoRegular,true);
  assert.deepEqual(current.rouletteReplay,played.game.rouletteReplay);
});

test('Casino Regular respects closures and uses active copied Class access',()=>{
  const game=fixture(),s=game.state,rules=require('../modifier-action-rules');
  require('./double-major-test-fixture')(s,'a','Gambler');
  assert.equal(rules.visitCost(s,'a','gamecorner').casinoRegular,true);
  s.modifierInstances.push({id:'closed',modifierId:'maintenance-day',gymKey:'Kanto:G3',status:'active',parameters:{closedLocationIds:['gamecorner']}});
  const blocked=commands.execute(game,'actor',{command:'start',requestId:'closed',expectedVersion:game.version,playerId:'a'},'now');
  assert.match(blocked.error,/closed/);
  s.modifierInstances=[];
  assert.equal(rules.visitCost(s,'a','gamecorner').actionCost,1);
});

test('Express Service covers the first visit and Casino Regular covers the next eligible visit',()=>{
  const s=fixture().state,rules=require('../modifier-action-rules');
  s.players[0].trainerClass='Gambler';
  s.modifierInstances=[{id:'express',modifierId:'express-service',gymKey:'Kanto:G3',status:'active',parameters:{locationId:'gamecorner'}}];
  const quote=()=>rules.visitCost(s,'a','gamecorner');
  assert.deepEqual(quote(),{actionCost:0,actionModifierId:'express'});
  const gym=timing.actionGymState(s);
  gym.playerVisits.a=[{id:'first',locationId:'gamecorner',...quote()}];
  assert.equal(quote().casinoRegular,true);
  gym.playerVisits.a.push({id:'second',locationId:'gamecorner',...quote()});
  assert.equal(quote().actionCost,1);
  assert.deepEqual(rules.freeVisitReplaySuffix(gym,'a','first'),['express']);
  assert.deepEqual(rules.freeVisitReplaySuffix(gym,'a','second'),['casino-regular']);
  s.gym=4;
  assert.equal(quote().casinoRegular,true);
});

for(const gameName of ['roulette','hunt','modifier'])test('Casino Regular review, retry, undo and retained replacement · '+gameName,t=>{
 const now='2026-12-10T12:00:00Z';
 let game=modifierVisit(['prize-money'],true);
 const visit=g=>g.state.actionServiceSessions[0];
 const reload=g=>JSON.parse(JSON.stringify(g));
 const input=(g,command)=>({playerId:'a',command,expectedVersion:g.version,requestId:command+g.version});
 const run=(g,command)=>{
   const c=input(g,command),result=commands.execute(g,'actor',c,now);
   assert.ok(result.ok,result.error);
   const saved=reload(result.game);
   assert.ok(commands.execute(saved,'actor',c,now).duplicate);
   return saved;
 };
 const correct=(g,decision=g.undoFoundation.decisions.at(-1),command='undo')=>{
   const result=undo.execute(g,'host',{command,decisionId:decision.id,expectedVersion:g.version,requestId:'undo'+g.version},now);
   assert.ok(result.ok,result.error);
   return reload(result.game);
 };
 let spin;
 if(gameName==='roulette'){
   game=run(game,'roulette-start');
   Object.values(game.rouletteReplay)[0].spins=[{index:9,replacement:{index:7}}];
   spin='roulette-spin';
 }else if(gameName==='hunt'){
   game=run(game,'hunt-start');
   Object.values(game.huntReplay)[0][1]={roll:0.999,replacement:0,offers:require('../legendary-hunt-commands').offers(game.state,1,'a')};
   spin='hunt-roll';
 }else{
   let draws=0;
   t.mock.method(require('../event-engine-commands'),'random',()=>draws++===0?0.96:0.8);
   spin='modifier-roulette-start';
 }
 const review=run(game,spin),session=visit(review);
 assert.ok(session.casinoReview);
 assert.equal(session.roulette?.spins.length??0,0);
 assert.equal(session.hunt?.rolls.length??0,0);
 assert.equal(session.hunt?.offers.length??0,0);
 assert.equal(session.modifierRoulette?.options.length??0,0);
 assert.equal(commands.execute(review,'actor',input(review,spin),now).status,409);
 assert.equal(commands.execute(review,'host',input(review,'casino-reroll'),now).status,403);
 const kept=run(review,'casino-keep');
 assert.ok(!visit(kept).casinoRerollUsed);
 assert.deepEqual(visit(correct(kept)),session);
 const result=run(review,'casino-reroll');
 assert.equal(visit(result).casinoRerollUsed,true);
 assert.equal(visit(result).casinoReview,undefined);
 assert.equal(visit(result).purchases.length,1);
 assert.equal(commands.execute(result,'actor',input(result,'casino-reroll'),now).status,409);
 const restored=correct(result);
 assert.deepEqual(visit(restored),session);
 const replay=run(restored,'casino-reroll');
 if(gameName==='roulette'){
   assert.equal(visit(kept).roulette.completeLoss,true);
   assert.equal(replay.state.players[0].inventory[0].name,'Ditto');
   assert.equal(restored.state.players[0].inventory.length,0);
   const hunt=run(run(replay,'hunt-start'),'hunt-roll');
   assert.equal(visit(hunt).casinoReview,undefined);
 }else if(gameName==='hunt'){
   assert.equal(visit(kept).hunt.status,'failed');
   assert.equal(visit(replay).hunt.stage,'choice');
   assert.deepEqual(visit(replay).hunt.offers,visit(result).hunt.offers);
 }else{
   assert.equal(visit(kept).modifierRoulette.step,'target');
   assert.equal(visit(replay).modifierRoulette.wheel,'remove');
   assert.equal(replay.state.modifierInstances[0].status,'canceled');
   assert.equal(restored.state.modifierInstances[0].status,'active');
 }
 const root=replay.undoFoundation.decisions.find(d=>d.type==='undoGameCornerVisit');
 const refunded=correct(replay,root,'undo-action');
 assert.equal(refunded.state.actionServiceSessions.length,0);
 assert.equal(refunded.state.players[0].balance,5000);
});
for(const command of ['hunt-start','roulette-start','modifier-roulette-start'])test('Full House Jackpot covers '+command+' and restores on visit undo',()=>{
  const now='2026-12-10T12:00:00Z';
  const started=modifierVisit(['prize-money'],true,g=>{
    g.state.players[0].balance=0;
    g.gymPayments={payments:[{gymKey:'Johto:G9',gamblerRewards:[{perfect:true,playerId:'a'}]}]};
  });
  const run=(game,cmd)=>commands.execute(game,'actor',{command:cmd,requestId:cmd+game.version,expectedVersion:game.version,playerId:'a'},now);
  const saved=JSON.parse(JSON.stringify(started)),visit=saved.state.actionServiceSessions[0];
  assert.ok(visit.fullHouseJackpot);
  assert.equal(require('../class-gambler-rewards').jackpot(saved,'a'),undefined);
  const fake=structuredClone(saved.state);delete fake.actionServiceSessions[0].fullHouseJackpot;
  assert.ok(commands.snapshotConflict(saved,fake));
  const played=run(saved,command);assert.ok(played.ok,played.error);
  const after=played.game.state.actionServiceSessions[0];
  assert.equal(after.purchases[0].paid,0);
  assert.equal(after.houseCredit,visit.houseCredit);
  assert.equal(run(played.game,command).ok,false);
  const correct=game=>{
    const result=undo.execute(game,'host',{command:'undo',decisionId:game.undoFoundation.decisions.findLast(d=>d.status==='available').id,
      requestId:'undo'+game.version,expectedVersion:game.version},now);
    assert.ok(result.ok,result.error);return result.game;
  };
  const back=correct(JSON.parse(JSON.stringify(played.game)));
  assert.deepEqual(back.state.actionServiceSessions[0],visit);
  const refunded=correct(back);
  assert.ok(require('../class-gambler-rewards').jackpot(refunded,'a'));
});

for(const modifierId of ['identity-crisis','double-major'])test('Career Counselor resumes '+modifierId+' in Modifier Roulette without a second spin or payment',t=>{
 const game=modifierVisit(),state=game.state,gymKey='Kanto:G3',now='2026-12-10T12:00:00Z';
 const player=state.players[0],visit=state.actionServiceSessions[0],action=timing.actionGymState(state);
 state.gym=3;state.phaseState={[gymKey]:{currentPhase:'action'}};
 visit.gym=3;action.gym=3;state.actionPhaseState.selections={'Kanto-G3':action};
 Object.assign(player,{trainerClass:'Sage',trainerClassInstanceId:'owned'});
 state.classStateByPlayerId={a:{instanceId:'owned',className:'Sage',classAge:1,lifetimeGyms:9,obtainedSeries:'Kanto',obtainedGym:1,obtainedPhase:'start'}};
 state.perkSystem={assignments:[{id:'cc',playerId:'a',perkId:'career-counselor',status:'active'}]};
 t.mock.method(require('../modifier-roulette-effects'),'preflight',()=>({ready:true,emptyGym:true,targets:[],
  add:{eligible:[{modifierId,weight:1,legalParameters:[{}]}]}}));
 t.mock.method(require('../event-engine-commands'),'random',()=>0.45);
 const started=commands.execute(game,'actor',{command:'modifier-roulette-start',playerId:'a',requestId:'spin',expectedVersion:game.version},now);
 assert.ok(started.ok,started.error);
 const paused=JSON.parse(JSON.stringify(started.game)),view=require('../class-owner-choice-view').view;
 const event=paused.state.interactionEvents[0],api=require('../modifier-facility-commands');
 assert.equal(event.payload.careerPending.playerId,'a');
 assert.equal(paused.state.players[0].trainerClass,'Sage');
 assert.deepEqual(view(paused,'host').choices,[]);
 const [offer]=view(paused,'actor').choices;
 assert.equal(new Set(offer.options).size,2);
 assert.ok(!offer.options.includes('Sage'));
 const pick={command:'choose-career',playerId:'a',rouletteId:event.payload.decisionId,modifierId,optionIndex:1,
   expectedVersion:paused.version,gymKey,requestId:'select'};
 assert.equal(api.execute(paused,'host',pick,{now}).status,403);
 assert.equal(api.execute(paused,'actor',{...pick,optionIndex:8},{now}).ok,false);
 const result=api.execute(paused,'actor',pick,{now});
 assert.ok(result.ok,result.reason);
 const done=JSON.parse(JSON.stringify(result.game));
 assert.ok(api.execute(done,'actor',pick,{now}).duplicate);
 assert.equal(done.state.actionServiceSessions[0].modifierRoulette.status,'completed');
 assert.deepEqual(done.state.moneyLedger,paused.state.moneyLedger);
 assert.equal(modifierId==='identity-crisis'?done.state.players[0].trainerClass:done.state.doubleMajor.byPlayerId.a.className,offer.options[1]);
 assert.equal(done.state.classAcquisitions,undefined);
 const reversed=undo.execute(done,'host',{command:'undo',decisionId:pick.rouletteId,requestId:'reverse',expectedVersion:done.version},now);
 assert.ok(reversed.ok,reversed.error);
 assert.equal(reversed.game.state.players[0].trainerClassInstanceId,'owned');
 assert.ok(!reversed.game.state.doubleMajor);
 assert.deepEqual(reversed.game.state.moneyLedger||[],game.state.moneyLedger||[]);
});

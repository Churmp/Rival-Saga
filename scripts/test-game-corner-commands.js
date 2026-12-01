'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),commands=require('../game-corner-commands.js'),timing=require('../provisional-declaration-runtime.js'),undo=require('../undo-commands.js');
function fixture(perks=[]){const g={version:1,members:[{userId:'host',role:'owner'},{userId:'actor',role:'player'}],state:{series:'Kanto',gym:3,currentPhase:'action',phaseState:{},players:[{id:'a',siteUserId:'actor',name:'A',perks}],actionServiceSessions:[],log:[]}};const gym=timing.actionGymState(g.state,{create:true});gym.turnOrderPlayerIds=['a'];timing.reserveDestination(g.state,{playerId:'a',locationId:'gamecorner',serviceId:'gamecorner-visit',actionNumber:1,requestId:'reserve'},'now');return g;}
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
 game=commands.execute(game,'actor',{command:'roulette-start',playerId:'a',requestId:'play',expectedVersion:game.version},'now').game;Object.values(game.rouletteReplay)[0].spins=[{index:9}];
 const c={command:'roulette-spin',playerId:'a',requestId:'spin',expectedVersion:game.version};const r=commands.execute(game,'actor',c,'now');assert.equal(r.ok,true,r.error);game=r.game;assert.equal(game.state.actionServiceSessions[0].houseCredit,huntPlayed?0:1000);assert.equal(commands.execute(game,'actor',c,'now').duplicate,true);
 }
});

test('Hunt reward catalog claims and undoes every reward type and Legendary package',()=>{
 const hunt=require('../legendary-hunt-commands.js'),data=require('../legendary-hunt.js'),tokens=require('../token-shop-data.js');
 for(const reward of [...Object.keys(data.rewards),'legendary']){
  const g=fixture();Object.assign(g.state.players[0],{balance:10000,inventory:[],pokemon:['Pikachu'],pokemonIds:['p']});g.state.pokemonRecords=[{id:'p',name:'Pikachu',trainerId:'a',status:'Active',rosterType:'Active',effectBuffs:[]}];
  let game=commands.execute(g,'actor',{command:'start',playerId:'a',requestId:'visit',expectedVersion:g.version},'now').game;
  const offer=reward==='legendary'?hunt.offers(game.state,4)[0]:{id:reward,label:data.rewards[reward].label,tokens:data.rewards[reward].tokenCap?tokens.slice(0,data.rewards[reward].draft?3:1):[]};
  const session=game.state.actionServiceSessions[0];session.hunt={status:'playing',stage:'choice',round:reward==='legendary'?4:1,offers:[offer],rewards:[],bonusActions:0};
  const before=structuredClone(game),c={command:'hunt-claim',playerId:'a',offerIndex:0,pokemonId:'p',tokenIndex:0,requestId:'claim',expectedVersion:game.version};let r=commands.execute(game,'actor',c,'now');assert.equal(r.ok,true,reward+': '+r.error);game=r.game;assert.equal(game.state.actionServiceSessions[0].hunt.status,'completed');assert.equal(commands.execute(game,'actor',c,'now').duplicate,true);
  const d=game.undoFoundation.decisions.at(-1);r=undo.execute(JSON.parse(JSON.stringify(game)),'host',{command:'undo',decisionId:d.id,requestId:'undo',expectedVersion:game.version},'later');assert.equal(r.ok,true,reward+': '+r.error);assert.deepEqual(r.game.state.players,before.state.players);assert.deepEqual(r.game.state.pokemonRecords,before.state.pokemonRecords);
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

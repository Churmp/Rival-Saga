'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),L=require('../victory-road-ledger');
function fixture(_slice,_gate,rank=3){const g={version:1,state:{series:'Kanto',gym:1,players:[{id:'a'}],pokemonRecords:[{id:'own',name:'Abra',trainerId:'a',status:'Active',rosterType:'Active',effectBuffs:[]}],lingeringStatuses:[{id:'restrict',type:'restrict',status:'active',applicationScope:'globalSpecies',targetPokemonName:'Abra',series:'Kanto',gym:1,durationGyms:3}],phaseState:{'Kanto:G1':{currentPhase:'battle-results',flowState:'victoryRoad'}},gymResults:[{id:'r',key:'Kanto:G1',finalizedAt:'now',placements:[{playerId:'a',rank}]}]}};const runtime=require('../victory-road-runtime'),pool=runtime.gatePool(rank);let sum=0;for(const p of pool){if(p.id==='risk')break;sum+=p.weight;}const draws=[(sum+.01)/100,.99];const start=L.start(g,{playerId:'a',expectedVersion:1,requestId:'start'},{now:'now',random:()=>draws.shift()});assert.equal(start.ok,true,start.reason);g.victoryRoad=start.ledger;assert.equal(start.roll.gateId,'risk');g.state.pokemonRecords.push({id:'second',name:'Pikachu',trainerId:'a',status:'Active',rosterType:'Active',effectBuffs:[]});if(!_slice)return {g,ref:{kind:'victory-road',rollId:start.roll.id,stage:'gate'}};const selected=L.select(g,{playerId:'a',rollId:start.roll.id,expectedVersion:1,requestId:'slice'},{now:'now',eligibility:require('../victory-road-eligibility').forRoll(g,start.roll),random:()=>.5});assert.equal(selected.ok,true,selected.reason);g.victoryRoad=selected.ledger;return {g,ref:{kind:'victory-road',rollId:start.roll.id,stage:'slice'}};}
test('Risk V3 actual Immunity negates a self reward Reroll without changing its saved result',()=>{
 const {g,ref}=fixture(true,'risk'),F=require('../referee-route-reroll'),P=require('../referee-priority'),pass=require('../referee-pass-command'),responses=require('../referee-response-command'),resolve=require('../referee-response-resolution');
 const token={id:'rr',name:'Reroll',type:'TOKEN',tokenDefinitionId:'reroll-token'};
 Object.assign(g.state.players[0],{name:'A',balance:5000,inventory:[token]});g.state.players.push({id:'b',name:'B',balance:0,inventory:[{id:'imm',name:'Immunity',type:'TOKEN',tokenDefinitionId:'immunity'}]});
 require('../token-control-effects').resolvePayday(g.state,{actorPlayerId:'b',targetPlayerId:'b',sourceEffectId:'payday'});
 let next=F.declare(g,{playerId:'a',victoryRoadRollId:ref.rollId,spinStage:'slice'},token,'now');
 assert.deepEqual(next.state.players.map(p=>p.balance),[5000,0]);const activityId=next.state.interactionEvents[0].id;
 let event=next.state.interactionEvents[0],step=P.currentInteractionPromptStep(event),priority=P.ensureInteractionPromptPriority(event,step,next.state);
 if(priority.currentPriorityPlayerId==='a'){const r=pass.apply(next,{requestId:'a-pass',activityId,promptId:step.id,playerId:'a',expectedVersion:next.version});assert.equal(r.ok,true,r.error);next=r.game;}
 const responded=responses.apply(next,{requestId:'immunity',activityId,promptId:step.id,playerId:'b',inventoryRecordId:'imm',expectedVersion:next.version});assert.equal(responded.ok,true,responded.error);
 next=require('./referee-response-fixture').passAll(responded.game);step=P.currentInteractionPromptStep(next.state.interactionEvents[0]);
 const resolved=resolve.apply(next,{requestId:'resolve-imm',activityId,promptId:step.id,playerId:'b',expectedVersion:next.version});assert.equal(resolved.ok,true,resolved.error);
 next=resolved.game;
 const advance=require('../referee-auto-resolution').advance(next,activityId);next=advance.game;
 assert.equal(next.victoryRoad.rolls[0].sliceId,g.victoryRoad.rolls[0].sliceId);assert.equal(next.victoryRoad.rolls[0].sliceRevision,undefined);
 assert.deepEqual(next.state.players.map(p=>p.balance),[5000,0]);assert.equal(next.postRollWindows[0].status,'decision');
 assert.equal(next.state.tokenConsumptions.filter(c=>c.tokenDefinitionId==='reroll-token').length,1);
});
test('Risk V3 whole-use undo restores private reward result, exact Token and unchanged Payday balances',()=>{
 const {g,ref}=fixture(true,'risk'),C=require('../victory-road-roll-commands'),U=require('../undo-commands');g.members=[{userId:'host',role:'owner'}];
 Object.assign(g.state.players[0],{siteUserId:'alice',name:'A',balance:5000,inventory:[{id:'rr',name:'Reroll',type:'TOKEN',tokenDefinitionId:'reroll-token'}]});g.state.players.push({id:'b',name:'B',balance:0,inventory:[]});
 require('../token-control-effects').resolvePayday(g.state,{actorPlayerId:'b',targetPlayerId:'b',sourceEffectId:'payday'});
 const c={command:'reroll-spin',playerId:'a',rollId:ref.rollId,spinStage:'slice',tokenId:'rr',requestId:'declare',expectedVersion:1};
 let next=C.execute(g,'alice',c,'now').game;next=require('./referee-response-fixture').passAll(next);
 const event=next.state.interactionEvents[0];next=require('../referee-auto-resolution').advance(next,event.id).game;assert.equal(next.state.interactionEvents[0].status,'resolved');assert.equal(next.victoryRoad.rolls[0].sliceRevision,2);
 const decision=next.undoFoundation.decisions.at(-1),undo={command:'undo-referee-use',decisionId:decision.id,requestId:'whole-undo',expectedVersion:next.version};
 const result=U.execute(next,'host',undo,'later');assert.equal(result.ok,true,result.error);
 assert.equal(result.game.victoryRoad.rolls[0].sliceId,g.victoryRoad.rolls[0].sliceId);assert.equal(result.game.victoryRoad.rolls[0].sliceRevision,undefined);
 assert.deepEqual(result.game.state.players.map(p=>p.balance),[5000,0]);assert.equal(result.game.state.players[0].inventory.filter(i=>i.id==='rr').length,1);
 assert.equal(U.execute(result.game,'host',undo,'later').duplicate,true);assert.equal(C.execute(result.game,'alice',c,'later').duplicate,true);
});
test('Risk combined pool classifies every reward and preserves placement weights; replacements retain Gate and Shiny',()=>{
 const E=require('../victory-road-eligibility'),R=require('../victory-road-runtime'),W=require('../post-roll-window');
 for(let rank=2;rank<=5;rank++){
  const {g,ref}=fixture(true,'risk',rank),roll=g.victoryRoad.rolls[0];
  g.state.players.push({id:'rival',name:'Rival'});const pool=E.pool(g,{...roll,placement:rank}),baseline=R.slicePool('risk',rank);
  assert.equal(pool.length,rank===2?8:9);assert.equal(pool.some(p=>p.id==='tax-season'),rank>=3);
  assert.deepEqual(pool.map(p=>[p.id,p.weight]),baseline.map(p=>[p.id,p.weight]));
  for(const entry of pool){
   let opened=W.open(g,ref),next=W.begin(opened.game,opened.window.id,'a','replace').game;
   next=W.finish(next,opened.window.id,'replace','resolved',{result:entry.id}).game;
   assert.equal(next.victoryRoad.rolls[0].sliceId,entry.id);
   assert.equal(next.victoryRoad.rolls[0].gateId,'risk');
   assert.equal(next.victoryRoad.rolls[0].shiny,roll.shiny);
   assert.deepEqual(next.state,g.state);
  }
 }
});



test('Normal Risk draw and repeated self Rerolls preserve separate windows before reward acceptance',()=>{
 let {g,ref}=fixture(false,'risk');g.members=[{userId:'host',role:'owner'}];Object.assign(g.state.players[0],{siteUserId:'alice',name:'A',balance:5000,inventory:[0,1].map(i=>({id:'rr'+i,name:'Reroll',type:'TOKEN',tokenDefinitionId:'reroll-token'}))});
 const C=require('../victory-road-roll-commands');let tick=0;function run(command,spinStage,extra={}){const c={command,playerId:'a',rollId:ref.rollId,spinStage,requestId:'step'+(++tick),expectedVersion:g.version,...extra};const r=C.execute(g,'alice',c,'now');assert.equal(r.ok,true,r.reason);g=JSON.parse(JSON.stringify(r.game));assert.equal(C.execute(g,'alice',c,'later').duplicate,true);}
 run('accept-spin','gate');run('draw-reward','gate');const shiny=g.victoryRoad.rolls[0].shiny;
 assert.equal(C.execute(g,'alice',{command:'reroll-spin',playerId:'a',rollId:ref.rollId,spinStage:'gate',tokenId:'rr0',requestId:'late-gate',expectedVersion:g.version},'now').ok,false);
 for(let i=0;i<2;i++){
  run('reroll-spin','slice',{tokenId:'rr'+i});
  assert.equal(C.execute(g,'alice',{command:'accept-spin',playerId:'a',rollId:ref.rollId,spinStage:'slice',requestId:'pending'+i,expectedVersion:g.version},'now').ok,false);
  g=require('./referee-response-fixture').passAll(g);const event=g.state.interactionEvents.find(e=>e.payload?.victoryRoadRollId===ref.rollId&&e.status!=='resolved');g=require('../referee-auto-resolution').advance(g,event.id).game;g=JSON.parse(JSON.stringify(g));
  assert.equal(g.victoryRoad.rolls[0].sliceRevision,i+2);assert.equal(g.victoryRoad.rolls[0].shiny,shiny);assert.equal((g.victoryRoad.grants||[]).length,0);
 }
 run('accept-spin','slice');assert.ok(g.victoryRoad.rolls[0].sliceAcceptedAt);assert.equal((g.victoryRoad.grants||[]).length,0);assert.equal(g.state.tokenConsumptions.filter(t=>t.tokenDefinitionId==='reroll-token').length,2);
});

test('Risk Cash Out commits after spin acceptance and blocks returning to the wheel',()=>{
 let {g,ref}=fixture(true,'risk');g.members=[{userId:'host',role:'owner'}];Object.assign(g.state.players[0],{siteUserId:'alice',balance:1000,inventory:[{id:'rr',name:'Reroll',type:'TOKEN',tokenDefinitionId:'reroll-token'}]});
 const C=require('../victory-road-roll-commands'),R=require('../victory-road-rewards');let n=0;
 const run=(command,extra={})=>{const c={command,playerId:'a',rollId:ref.rollId,requestId:'cash'+(++n),expectedVersion:g.version,...extra},r=(command==='accept-spin'?C:R).execute(g,'alice',c,'now');assert.equal(r.ok,true,r.reason);g=JSON.parse(JSON.stringify(r.game));return c;};
 run('accept-spin',{spinStage:'slice'});run('choose-risk',{choices:[{mode:'cash'}]});const c=run('claim',{choices:[]});assert.equal(g.state.players[0].balance,7000);assert.equal(R.execute(g,'alice',c,'later').duplicate,true);
 assert.equal(C.execute(g,'alice',{command:'reroll-spin',playerId:'a',rollId:ref.rollId,spinStage:'slice',tokenId:'rr',requestId:'late',expectedVersion:g.version},'now').ok,false);assert.ok(g.state.players[0].inventory.some(i=>i.id==='rr'));
});

test('Risk live eligibility classifies empty rosters without treating unfinished mechanics as illegal',()=>{
 const {g}=fixture(false,'risk'),E=require('../victory-road-eligibility'),R=require('../victory-road-runtime'),roll=g.victoryRoad.rolls[0];g.state.pokemonRecords=[];
 const check=E.forRoll(g,roll);for(const s of R.slicePool('risk',3))assert.equal(typeof check(s.id),'boolean');
 for(const id of ['blood-price','devil-s-contract','no-insurance','all-in','bounty-hunter'])assert.equal(check(id),false,id);
 for(const id of ['ironman-contract','mortgage-the-future','advance-payment','tax-season'])assert.equal(check(id),true,id);
 assert.equal(R.gatePool(1).some(x=>x.id==='risk'),false);
});

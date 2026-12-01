'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),L=require('../victory-road-ledger');
function fixture(_slice,_gate,rank=1){const g={version:1,state:{series:'Kanto',gym:1,players:[{id:'a'}],pokemonRecords:[{id:'own',name:'Abra',trainerId:'a',status:'Active',rosterType:'Active',effectBuffs:[]}],lingeringStatuses:[{id:'restrict',type:'restrict',status:'active',applicationScope:'globalSpecies',targetPokemonName:'Abra',series:'Kanto',gym:1,durationGyms:3}],phaseState:{'Kanto:G1':{currentPhase:'battle-results',flowState:'victoryRoad'}},gymResults:[{id:'r',key:'Kanto:G1',finalizedAt:'now',placements:[{playerId:'a',rank}]}]}};const runtime=require('../victory-road-runtime'),pool=runtime.gatePool(rank);let sum=0;for(const p of pool){if(p.id==='sanctuary')break;sum+=p.weight;}const draws=[(sum+.01)/100,.99];const start=L.start(g,{playerId:'a',expectedVersion:1,requestId:'start'},{now:'now',random:()=>draws.shift()});assert.equal(start.ok,true,start.reason);g.victoryRoad=start.ledger;assert.equal(start.roll.gateId,'sanctuary');if(!_slice)return {g,ref:{kind:'victory-road',rollId:start.roll.id,stage:'gate'}};const selected=L.select(g,{playerId:'a',rollId:start.roll.id,expectedVersion:1,requestId:'slice'},{now:'now',eligibility:require('../victory-road-eligibility').forRoll(g,start.roll),random:()=>.5});assert.equal(selected.ok,true,selected.reason);g.victoryRoad=selected.ledger;return {g,ref:{kind:'victory-road',rollId:start.roll.id,stage:'slice'}};}
test('Sanctuary V3 actual Immunity negates a charged reward Reroll without changing its saved result',()=>{
 const {g,ref}=fixture(true,'sanctuary'),F=require('../referee-route-reroll'),P=require('../referee-priority'),pass=require('../referee-pass-command'),responses=require('../referee-response-command'),resolve=require('../referee-response-resolution');
 const token={id:'rr',name:'Reroll',type:'TOKEN',tokenDefinitionId:'reroll-token'};
 Object.assign(g.state.players[0],{name:'A',balance:5000,inventory:[token]});g.state.players.push({id:'b',name:'B',balance:0,inventory:[{id:'imm',name:'Immunity',type:'TOKEN',tokenDefinitionId:'immunity'}]});
 require('../token-control-effects').resolvePayday(g.state,{actorPlayerId:'b',targetPlayerId:'b',sourceEffectId:'payday'});
 let next=F.declare(g,{playerId:'a',victoryRoadRollId:ref.rollId,spinStage:'slice'},token,'now');
 assert.deepEqual(next.state.players.map(p=>p.balance),[4000,1000]);const activityId=next.state.interactionEvents[0].id;
 let event=next.state.interactionEvents[0],step=P.currentInteractionPromptStep(event),priority=P.ensureInteractionPromptPriority(event,step,next.state);
 if(priority.currentPriorityPlayerId==='a'){const r=pass.apply(next,{requestId:'a-pass',activityId,promptId:step.id,playerId:'a',expectedVersion:next.version});assert.equal(r.ok,true,r.error);next=r.game;}
 const responded=responses.apply(next,{requestId:'immunity',activityId,promptId:step.id,playerId:'b',inventoryRecordId:'imm',expectedVersion:next.version});assert.equal(responded.ok,true,responded.error);
 next=require('./referee-response-fixture').passAll(responded.game);step=P.currentInteractionPromptStep(next.state.interactionEvents[0]);
 const resolved=resolve.apply(next,{requestId:'resolve-imm',activityId,promptId:step.id,playerId:'b',expectedVersion:next.version});assert.equal(resolved.ok,true,resolved.error);
 next=resolved.game;
 const advance=require('../referee-auto-resolution').advance(next,activityId);next=advance.game;
 assert.equal(next.victoryRoad.rolls[0].sliceId,g.victoryRoad.rolls[0].sliceId);assert.equal(next.victoryRoad.rolls[0].sliceRevision,undefined);
 assert.deepEqual(next.state.players.map(p=>p.balance),[4000,1000]);assert.equal(next.postRollWindows[0].status,'decision');
 assert.equal(next.state.tokenConsumptions.filter(c=>c.tokenDefinitionId==='reroll-token').length,1);
});
test('Sanctuary V3 whole-use undo restores private reward result, exact Token and Payday payment once',()=>{
 const {g,ref}=fixture(true,'sanctuary'),C=require('../victory-road-roll-commands'),U=require('../undo-commands');g.members=[{userId:'host',role:'owner'}];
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
test('Sanctuary combined pool classifies every reward and preserves placement weights; replacements retain Gate and Shiny',()=>{
 const E=require('../victory-road-eligibility'),R=require('../victory-road-runtime'),W=require('../post-roll-window');
 for(let rank=1;rank<=5;rank++){
  const {g,ref}=fixture(true,'sanctuary',rank),roll=g.victoryRoad.rolls[0];
  const pool=E.pool(g,{...roll,placement:rank}),baseline=R.slicePool('sanctuary',rank);
  assert.equal(pool.length,rank<=3?9:8);assert.equal(pool.some(p=>p.id==='full-recovery'),rank<=3);
  assert.deepEqual(pool.map(p=>[p.id,p.weight]),baseline.map(p=>[p.id,p.weight]));
  for(const entry of pool){
   let opened=W.open(g,ref),next=W.begin(opened.game,opened.window.id,'a','replace').game;
   next=W.finish(next,opened.window.id,'replace','resolved',{result:entry.id}).game;
   assert.equal(next.victoryRoad.rolls[0].sliceId,entry.id);
   assert.equal(next.victoryRoad.rolls[0].gateId,'sanctuary');
   assert.equal(next.victoryRoad.rolls[0].shiny,roll.shiny);
   assert.deepEqual(next.state,g.state);
  }
 }
});



function finishReward(g){
 const R=require('../victory-road-rewards'),C=require('../victory-road-roll-commands');let roll=g.victoryRoad.rolls[0],choices;
 if(roll.sliceId==='protection-package'){
  let r=R.execute(g,'alice',{command:'draw-token-draft',playerId:'a',rollId:roll.id,requestId:'draw',expectedVersion:g.version},'now');assert.equal(r.ok,true,r.reason);g=r.game;
  r=C.execute(g,'alice',{command:'accept-spin',spinStage:'token-draft',playerId:'a',rollId:roll.id,requestId:'accept-draft',expectedVersion:g.version},'now');assert.equal(r.ok,true,r.reason);g=r.game;choices=g.victoryRoad.rolls[0].tokenDraft.slice(0,3).map(tokenId=>({tokenId}));
 } else if(['safe-haven','protective-custody'].includes(roll.sliceId))choices=[{pokemonId:'own'}];
 else if(roll.sliceId==='jailbreak')choices=[];
 const c={command:'claim',playerId:'a',rollId:roll.id,requestId:'claim',expectedVersion:g.version,...(choices?{choices}:{})};
 const r=R.execute(g,'alice',c,'now');assert.equal(r.ok,true,roll.sliceId+': '+r.reason);g=JSON.parse(JSON.stringify(r.game));assert.equal(R.execute(g,'alice',c,'later').duplicate,true);assert.equal(g.victoryRoad.rolls[0].rewardStatus,'completed');return g;
}
test('Every Sanctuary landing accepts its spin, persists its reward once and supports correction',()=>{
 const E=require('../victory-road-eligibility'),C=require('../victory-road-roll-commands'),R=require('../victory-road-rewards'),W=require('../post-roll-window');
 const base=fixture(true,'sanctuary').g;
 for(const entry of E.pool(base,base.victoryRoad.rolls[0])){
  let {g,ref}=fixture(true,'sanctuary');g.members=[{userId:'host',role:'owner'}];Object.assign(g.state.players[0],{siteUserId:'alice',name:'A',inventory:[],balance:10000});
  const before=structuredClone(g.state),opened=W.open(g,ref);g=W.begin(opened.game,opened.window.id,'a','replace').game;g=W.finish(g,opened.window.id,'replace','resolved',{result:entry.id}).game;
  const accept={command:'accept-spin',playerId:'a',rollId:ref.rollId,spinStage:'slice',requestId:'accept',expectedVersion:g.version};const r=C.execute(g,'alice',accept,'now');assert.equal(r.ok,true,r.reason);g=JSON.parse(JSON.stringify(r.game));assert.equal(C.execute(g,'alice',accept,'later').duplicate,true);
  g=finishReward(g);
  const u=R.execute(g,'host',{command:'undo-reward',playerId:'a',rollId:ref.rollId,requestId:'undo',expectedVersion:g.version},'later');assert.equal(u.ok,true,entry.id+': '+u.reason);
  assert.deepEqual(u.game.state.pokemonRecords,before.pokemonRecords);assert.deepEqual(u.game.state.lingeringStatuses,before.lingeringStatuses);assert.equal(u.game.state.players[0].balance,10000);assert.equal(u.game.state.players[0].inventory.length,0);
 }
});
test('Normal Sanctuary draw and repeated paid Rerolls preserve separate windows and grant only accepted results',()=>{
 let {g,ref}=fixture(false,'sanctuary');g.members=[{userId:'host',role:'owner'}];Object.assign(g.state.players[0],{siteUserId:'alice',name:'A',balance:5000,inventory:[0,1].map(i=>({id:'rr'+i,name:'Reroll',type:'TOKEN',tokenDefinitionId:'reroll-token'}))});
 const C=require('../victory-road-roll-commands');let tick=0;function run(command,spinStage,extra={}){const c={command,playerId:'a',rollId:ref.rollId,spinStage,requestId:'step'+(++tick),expectedVersion:g.version,...extra};const r=C.execute(g,'alice',c,'now');assert.equal(r.ok,true,r.reason);g=JSON.parse(JSON.stringify(r.game));assert.equal(C.execute(g,'alice',c,'later').duplicate,true);}
 run('accept-spin','gate');run('draw-reward','gate');const shiny=g.victoryRoad.rolls[0].shiny;
 assert.equal(C.execute(g,'alice',{command:'reroll-spin',playerId:'a',rollId:ref.rollId,spinStage:'gate',tokenId:'rr0',requestId:'late-gate',expectedVersion:g.version},'now').ok,false);
 for(let i=0;i<2;i++){
  run('reroll-spin','slice',{tokenId:'rr'+i});
  assert.equal(C.execute(g,'alice',{command:'accept-spin',playerId:'a',rollId:ref.rollId,spinStage:'slice',requestId:'pending'+i,expectedVersion:g.version},'now').ok,false);
  g=require('./referee-response-fixture').passAll(g);const event=g.state.interactionEvents.find(e=>e.payload?.victoryRoadRollId===ref.rollId&&e.status!=='resolved');g=require('../referee-auto-resolution').advance(g,event.id).game;g=JSON.parse(JSON.stringify(g));
  assert.equal(g.victoryRoad.rolls[0].sliceRevision,i+2);assert.equal(g.victoryRoad.rolls[0].shiny,shiny);assert.equal((g.victoryRoad.grants||[]).length,0);
 }
 run('accept-spin','slice');g=finishReward(g);assert.equal(g.victoryRoad.grants.length,1);assert.equal(g.state.tokenConsumptions.filter(t=>t.tokenDefinitionId==='reroll-token').length,2);
});
test('Dynamic Sanctuary eligibility excludes dead recovery and empty custody without losing supported classification',()=>{
 const E=require('../victory-road-eligibility');const {g}=fixture(true,'sanctuary');g.state.lingeringStatuses=[];g.state.pokemonRecords=[];
 const roll=g.victoryRoad.rolls[0],pool=E.pool(g,roll);assert.equal(pool.length,7);assert.equal(pool.some(p=>['full-recovery','protective-custody'].includes(p.id)),false);
 for(const p of require('../victory-road-runtime').slicePool('sanctuary',1))assert.equal(typeof E.forRoll(g,roll)(p.id),'boolean');
});

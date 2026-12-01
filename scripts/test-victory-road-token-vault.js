'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),W=require('../victory-road-token-wheel'),L=require('../victory-road-ledger'),C=require('../victory-road-roll-commands'),R=require('../victory-road-rewards');
function fixture(){const g={version:1,members:[{userId:'host',role:'owner'}],state:{series:'Kanto',gym:1,players:[{id:'a',siteUserId:'alice',name:'A',balance:10000,inventory:[{id:'rr',name:'Reroll',type:'TOKEN',tokenDefinitionId:'reroll-token'}]}],pokemonRecords:[],phaseState:{'Kanto:G1':{currentPhase:'battle-results',flowState:'victoryRoad'}},gymResults:[{id:'r',key:'Kanto:G1',finalizedAt:'now',placements:[{playerId:'a',rank:1}]}]}};const values=[.45,.99],start=L.start(g,{playerId:'a',expectedVersion:1,requestId:'start'},{now:'now',random:()=>values.shift()});assert.equal(start.ok,true,start.reason);g.victoryRoad=start.ledger;assert.equal(start.roll.gateId,'token');return g;}
const cmd=(g,command,spinStage='gate',extra={})=>({command,playerId:'a',rollId:g.victoryRoad.rolls[0].id,spinStage,requestId:command,expectedVersion:g.version,...extra});
function run(g,command,stage='gate',extra={}){const r=C.execute(g,'alice',cmd(g,command,stage,extra),'now');assert.equal(r.ok,true,r.reason);return r.game;}

const D=require('../victory-road-token-draft');
function prepared(){let g=run(run(fixture(),'accept-spin'),'prepare-token-wheel');let roll=g.victoryRoad.rolls[0];roll.tokenWheel=W.create(1,()=>.7);roll=W.landing(roll,'slot-6');g.victoryRoad.rolls=[roll];g.victoryRoad.events.push({type:'victory-road-slice-selected',rollId:roll.id,playerId:'a',sliceId:'token-vault'});return run(g,'accept-spin','slice',{requestId:'accept-draft'});}
const reward=(g,command,extra={})=>({command,playerId:'a',rollId:g.victoryRoad.rolls[0].id,expectedVersion:g.version,requestId:command,...extra});
function reveal(g){const c=reward(g,'draw-token-draft'),r=R.execute(g,'alice',c,'now');assert.equal(r.ok,true,r.reason);assert.equal(R.execute(r.game,'alice',c,'now').duplicate,true);return r.game;}
test('Token Vault uses placement pool/weights and saves eight distinct eligible offers',()=>{for(let rank=1;rank<=5;rank++){const r={placement:rank,sliceId:'token-vault'},batch=D.draw(r,()=>.5);assert.equal(D.valid(r,batch),true);assert.equal(new Set(batch).size,8);assert.ok(batch.every(id=>W.pool(rank).some(t=>t.id===id)));}const g=prepared(),c=reward(g,'draw-token-draft');assert.equal(R.execute(g,'stranger',c,'now').ok,false);const next=reveal(g);assert.deepEqual(g.state.players,next.state.players);assert.deepEqual(g.state.pokemonRecords,next.state.pokemonRecords);assert.equal(R.execute(next,'alice',{...c,requestId:'another'},'now').ok,false);});
test('Token Vault whole-batch response flow closes wheel and supports exact grants, retries, reload and undo',()=>{
 let g=reveal(prepared()),roll=g.victoryRoad.rolls[0],wheel=structuredClone(roll.tokenWheel),old=structuredClone(roll.tokenDraft);assert.equal(C.execute(g,'alice',cmd(g,'reroll-spin','slice',{tokenId:'rr'}),'now').ok,false);assert.equal(C.execute(g,'alice',cmd(g,'reroll-spin','token-draft',{tokenId:'rr',optionIndex:0}),'now').ok,false);
 g=run(g,'reroll-spin','token-draft',{tokenId:'rr'});assert.equal(C.execute(g,'alice',cmd(g,'accept-spin','token-draft',{requestId:'early'}),'now').ok,false);g=require('./referee-response-fixture').passAll(g);g=require('../referee-auto-resolution').advance(g,g.state.interactionEvents[0].id).game;assert.equal(g.victoryRoad.rolls[0].tokenDraftRevision,2);assert.deepEqual(g.victoryRoad.rolls[0].tokenWheel,wheel);assert.ok(D.valid(g.victoryRoad.rolls[0],g.victoryRoad.rolls[0].tokenDraft));assert.equal(g.state.tokenConsumptions.filter(c=>c.tokenDefinitionId==='reroll-token').length,1);
 g=JSON.parse(JSON.stringify(g));const choices=g.victoryRoad.rolls[0].tokenDraft.slice(0,4).map(tokenId=>({tokenId}));assert.equal(R.execute(g,'alice',reward(g,'claim',{choices}),'now').ok,false);g=run(g,'accept-spin','token-draft',{requestId:'accept-offers'});
 for(const invalid of [choices.slice(0,2),[choices[0],choices[0],choices[1],choices[2]],[...choices.slice(0,3),{tokenId:'ditto-token'}]])assert.equal(R.execute(g,'alice',reward(g,'claim',{choices:invalid}),'now').ok,false);
 const claim=reward(g,'claim',{choices}),r=R.execute(g,'alice',claim,'now');assert.equal(r.ok,true,r.reason);g=r.game;assert.equal(g.victoryRoad.grants[0].items.length,4);assert.equal(R.execute(g,'alice',claim,'now').duplicate,true);assert.equal(C.execute(g,'alice',cmd(g,'reroll-spin','token-draft',{requestId:'after',tokenId:'rr'}),'now').ok,false);
 const changed=structuredClone(g);changed.state.players[0].inventory.pop();assert.equal(R.execute(changed,'host',reward(changed,'undo-reward'),'now').ok,false);const undo=reward(g,'undo-reward'),reversed=R.execute(g,'host',undo,'now');assert.equal(reversed.ok,true,reversed.reason);assert.equal(reversed.game.state.players[0].inventory.length,0);assert.deepEqual(reversed.game.victoryRoad.rolls[0].tokenDraft,g.victoryRoad.rolls[0].tokenDraft);assert.equal(R.execute(reversed.game,'host',undo,'now').duplicate,true);
});

test('Token Vault actual Immunity negates a charged reward Reroll without changing its saved result',()=>{
 const g=reveal(prepared()),ref={rollId:g.victoryRoad.rolls[0].id},F=require('../referee-route-reroll'),P=require('../referee-priority'),pass=require('../referee-pass-command'),responses=require('../referee-response-command'),resolve=require('../referee-response-resolution');
 const token={id:'rr',name:'Reroll',type:'TOKEN',tokenDefinitionId:'reroll-token'};
 Object.assign(g.state.players[0],{name:'A',balance:5000,inventory:[token]});g.state.players.push({id:'b',name:'B',balance:0,inventory:[{id:'imm',name:'Immunity',type:'TOKEN',tokenDefinitionId:'immunity'}]});
 require('../token-control-effects').resolvePayday(g.state,{actorPlayerId:'b',targetPlayerId:'b',sourceEffectId:'payday'});
 let next=F.declare(g,{playerId:'a',victoryRoadRollId:ref.rollId,spinStage:'token-draft'},token,'now');
 assert.deepEqual(next.state.players.map(p=>p.balance),[4000,1000]);const activityId=next.state.interactionEvents[0].id;
 let event=next.state.interactionEvents[0],step=P.currentInteractionPromptStep(event),priority=P.ensureInteractionPromptPriority(event,step,next.state);
 if(priority.currentPriorityPlayerId==='a'){const r=pass.apply(next,{requestId:'a-pass',activityId,promptId:step.id,playerId:'a',expectedVersion:next.version});assert.equal(r.ok,true,r.error);next=r.game;}
 const responded=responses.apply(next,{requestId:'immunity',activityId,promptId:step.id,playerId:'b',inventoryRecordId:'imm',expectedVersion:next.version});assert.equal(responded.ok,true,responded.error);
 next=require('./referee-response-fixture').passAll(responded.game);step=P.currentInteractionPromptStep(next.state.interactionEvents[0]);
 const resolved=resolve.apply(next,{requestId:'resolve-imm',activityId,promptId:step.id,playerId:'b',expectedVersion:next.version});assert.equal(resolved.ok,true,resolved.error);
 next=resolved.game;
 const advance=require('../referee-auto-resolution').advance(next,activityId);next=advance.game;
 assert.equal(next.victoryRoad.rolls[0].sliceId,g.victoryRoad.rolls[0].sliceId);assert.equal(next.victoryRoad.rolls[0].tokenDraftRevision,1);assert.deepEqual(next.victoryRoad.rolls[0].tokenDraft,g.victoryRoad.rolls[0].tokenDraft);
 assert.deepEqual(next.state.players.map(p=>p.balance),[4000,1000]);assert.equal(next.postRollWindows.find(w=>w.source.stage==='token-draft').status,'decision');
 assert.equal(next.state.tokenConsumptions.filter(c=>c.tokenDefinitionId==='reroll-token').length,1);
});

test('Token Vault whole-use undo restores private reward result, exact Token and Payday payment once',()=>{
 const g=reveal(prepared()),ref={rollId:g.victoryRoad.rolls[0].id},C=require('../victory-road-roll-commands'),U=require('../undo-commands');g.members=[{userId:'host',role:'owner'}];
 Object.assign(g.state.players[0],{siteUserId:'alice',name:'A',balance:5000,inventory:[{id:'rr',name:'Reroll',type:'TOKEN',tokenDefinitionId:'reroll-token'}]});g.state.players.push({id:'b',name:'B',balance:0,inventory:[]});
 require('../token-control-effects').resolvePayday(g.state,{actorPlayerId:'b',targetPlayerId:'b',sourceEffectId:'payday'});
 const c={command:'reroll-spin',playerId:'a',rollId:ref.rollId,spinStage:'token-draft',tokenId:'rr',requestId:'declare',expectedVersion:1};
 let next=C.execute(g,'alice',c,'now').game;next=require('./referee-response-fixture').passAll(next);
 const event=next.state.interactionEvents[0];next=require('../referee-auto-resolution').advance(next,event.id).game;assert.equal(next.state.interactionEvents[0].status,'resolved');assert.equal(next.victoryRoad.rolls[0].tokenDraftRevision,2);
 const decision=next.undoFoundation.decisions.at(-1),undo={command:'undo-referee-use',decisionId:decision.id,requestId:'whole-undo',expectedVersion:next.version};
 const result=U.execute(next,'host',undo,'later');assert.equal(result.ok,true,result.error);
 assert.deepEqual(result.game.victoryRoad.rolls[0].tokenDraft,g.victoryRoad.rolls[0].tokenDraft);assert.deepEqual(result.game.victoryRoad.rolls[0].tokenWheel,g.victoryRoad.rolls[0].tokenWheel);assert.equal(result.game.victoryRoad.rolls[0].tokenDraftRevision,1);
 assert.deepEqual(result.game.state.players.map(p=>p.balance),[5000,0]);assert.equal(result.game.state.players[0].inventory.filter(i=>i.id==='rr').length,1);
 assert.equal(U.execute(result.game,'host',undo,'later').duplicate,true);assert.equal(C.execute(result.game,'alice',c,'later').duplicate,true);
});


test('Token Vault inside a bonus queue blocks continuation until four choices are collected and reverses its queue update',()=>{
 let g=run(run(fixture(),'accept-spin'),'prepare-token-wheel'),root=g.victoryRoad.rolls[0];root.tokenWheel=W.create(1,()=>.7);root.tokenWheel.slots[6]=W.create(1,()=>.1).slots[6];g.victoryRoad.rolls=[W.landing(root,'slot-6')];g.victoryRoad.events.push({type:'victory-road-slice-selected',rollId:root.id,playerId:'a',sliceId:'double-draw'});g=run(g,'accept-spin','slice',{requestId:'root-accept'});let r=R.execute(g,'alice',reward(g,'claim'),'now');assert.equal(r.ok,true,r.reason);g=run(r.game,'next-token-spin','slice');
 const id=g.victoryRoad.rolls.at(-1).id,ref={kind:'victory-road',rollId:id,stage:'slice'},source=require('../post-roll-victory-road');source.replace(g,ref,source.read(g,ref),{result:'slot-7'});g.postRollWindows=g.postRollWindows.filter(w=>w.source.rollId!==id);g=run(g,'accept-spin','slice',{rollId:id,requestId:'child-accept'});
 r=R.execute(g,'alice',reward(g,'draw-token-draft',{rollId:id,requestId:'child-draw'}),'now');assert.equal(r.ok,true,r.reason);g=r.game;assert.equal(g.victoryRoad.rolls[0].tokenQueue.remaining,2);assert.equal(C.execute(g,'alice',cmd(g,'next-token-spin','slice',{requestId:'early-next'}),'now').ok,false);
 g=run(g,'accept-spin','token-draft',{rollId:id,requestId:'child-offers'});const choices=g.victoryRoad.rolls.at(-1).tokenDraft.slice(0,4).map(tokenId=>({tokenId}));r=R.execute(g,'alice',reward(g,'claim',{rollId:id,requestId:'child-claim',choices}),'now');assert.equal(r.ok,true,r.reason);g=r.game;assert.equal(g.victoryRoad.rolls[0].tokenQueue.remaining,1);assert.equal(g.state.players[0].inventory.length,5);
 r=R.execute(g,'host',reward(g,'undo-reward',{rollId:id,requestId:'child-undo'}),'now');assert.equal(r.ok,true,r.reason);assert.equal(r.game.victoryRoad.rolls[0].tokenQueue.remaining,2);assert.equal(r.game.victoryRoad.rolls[0].tokenQueue.activeRollId,id);assert.equal(r.game.state.players[0].inventory.length,1);
});

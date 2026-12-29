'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {fixture}=require('./screech-fixture'),rebrand=require('../rebrand-acquisition'),priority=require('../referee-priority');
const source=require('../class-screech');
function act(g,cmd,indices,who='aroma'){
 const session=g.state.classAcquisitions[0],p=g.state.players.find(p=>p.id===who);
 return rebrand.execute(g,p.siteUserId,{command:cmd,playerId:who,sessionId:session.id,...(source.commands.includes(cmd)?{revision:session.rolls.length,indices,eventId:session.screechUses?.at(-1)?.eventId}:{}),requestId:cmd+g.version,expectedVersion:g.version});
}
function settle(g){
 const event=g.state.interactionEvents.findLast(source.isRoot),prompt=priority.currentInteractionPromptStep(event).id;
 for(let i=0;i<5;i++){
   const e=g.state.interactionEvents.findLast(source.isRoot),turn=priority.ensureInteractionPromptPriority(e,priority.currentInteractionPromptStep(e),g.state);
   if(turn.complete)break;
   const r=require('../referee-pass-command').apply(g,{activityId:e.id,promptId:prompt,playerId:turn.currentPriorityPlayerId,requestId:'pass'+g.version,expectedVersion:g.version});
   assert.ok(r.ok,r.error);g=r.game;
 }
 const r=require('../referee-resolution-command').apply(g,{activityId:event.id,promptId:prompt,playerId:event.actorPlayerId,requestId:'resolve'+g.version,expectedVersion:g.version});
 assert.ok(r.ok,r.error);return r.game;
}
for(const improved of [false,true])test('Class wheel '+(improved?'Improved Screech':'Screech')+' protects the original and restores exact choices on undo',()=>{
 const g=fixture('screech'),verb=improved?'improved-screech':'screech';
 assert.equal(act(g,verb,[],'third').ok,false);
 const start=act(g,verb,[]);assert.ok(start.ok,start.error);
 assert.equal(act(start.game,'lock',[],'ninja').ok,false);
 assert.equal(act(start.game,'screech-select',[1]).ok,false);
 const done=settle(start.game),session=done.state.classAcquisitions[0],use=session.screechUses[0];
 assert.equal(use.options.length,3);
 assert.deepEqual(source.allowance(done.state,'aroma'),{ordinary:1,improved:improved?1:2});
 assert.ok(!act(done,'screech-select',improved?[0,0]:[3]).ok);
 const picked=act(done,'screech-select',improved?[0,2]:[2]);assert.ok(picked.ok,picked.error);
 let final=picked;
 if(improved){
   assert.equal(picked.game.state.classAcquisitions[0].rolls.at(-1).result,'Actor');
   assert.ok(!act(picked.game,'screech-owner',[2]).ok);
   assert.ok(!act(picked.game,'screech-owner',[1],'ninja').ok);
   final=act(picked.game,'screech-owner',[2],'ninja');assert.ok(final.ok,final.error);
 }
 assert.equal(final.game.state.classAcquisitions[0].rolls.at(-1).result,use.options[2]);
 const reversed=rebrand.reverse(final.game,final.game.rebrandUndo.at(-1).id);
 assert.equal(reversed.state.classAcquisitions[0].rolls.at(-1).result,'Actor');
 assert.deepEqual(reversed.state.classAcquisitions[0].screechUses[0].options,use.options);
});
for(const improved of [false,true])test('Lucky Break · only the finalized '+(improved?'Improved ':'')+'Screech Class reaches the recipient',()=>{
 const g=fixture('lucky-class');
 g.state.players[0].perks=['Lucky Break','Career Counselor'];
 g.state.players[1].perks=['Lucky Break'];
 const counselor=require('../perk-career-counselor'),read=game=>counselor.choices(game,game.state.classAcquisitions[0]);
 const done=settle(act(g,improved?'improved-screech':'screech',[]).game);
 const selected=done.state.classAcquisitions[0].screechUses[0].options[2];
 assert.equal(read(done),undefined);
 let next=act(done,'screech-select',improved?[1,2]:[2]).game;
 if(improved){
   assert.equal(read(next),undefined);
   next=act(next,'screech-owner',[2],'ninja').game;
 }
 const choice=read(next);
 assert.equal(choice.kind,'lucky-break');assert.deepEqual(choice.options,[selected]);
 assert.equal(act(next,'lock',[],'ninja').ok,false);
 const lucky=(game,command,optionIndex,user='owner')=>rebrand.execute(game,user,{
   command,playerId:'ninja',sessionId:choice.sessionId,rollId:choice.rollId,optionIndex,expectedVersion:game.version,requestId:command
 });
 assert.equal(lucky(next,'use-lucky-break',0,'guitarist').ok,false);
 assert.equal(lucky(next,'use-lucky-break',2).ok,false);
 const passed=lucky(next,'pass-lucky-break',0);
 assert.ok(passed.ok,passed.error);
 assert.equal(passed.game.state.classAcquisitions[0].rolls.at(-1).result,selected);
 assert.ok(require('../perk-lucky-break').availableForPlayer(passed.game.state,'ninja'));
 const used=lucky(next,'use-lucky-break',0);assert.ok(used.ok,used.error);
 const saved=JSON.parse(JSON.stringify(used.game)),comparison=read(saved);
 assert.equal(comparison.options[0],selected);assert.equal(comparison.options.length,2);
 const kept=lucky(saved,'choose-lucky-break',1);assert.ok(kept.ok,kept.error);
 assert.equal(kept.game.state.classAcquisitions[0].rolls.at(-1).result,comparison.options[1]);
 assert.equal(require('../perk-lucky-break').availableForPlayer(kept.game.state,'ninja'),false);
 assert.deepEqual(read(rebrand.reverse(kept.game,kept.game.rebrandUndo.at(-1).id)),comparison);
});
const discoverySlots=['draft-pick','rare-sighting','swarm'];
const masterySlots=['experimentation','move-draft','ability-draft'];
const pokemonSlots=[...discoverySlots,...masterySlots];
const extraDrafts=['token-vault','protection-package','cash-out'];
for(const route of [false,true,'gate','reward','festival','candy','token-draft','pokemon',...pokemonSlots,...extraDrafts])for(const defense of ['immunity','teleport','dirty-trick'])test((['candy','token-draft','pokemon',...pokemonSlots,...extraDrafts].includes(route)?route:route==='festival'?'Festival':route==='reward'?'Reward':route==='gate'?'Gate':route?'Route':'Class wheel')+' response: '+defense,t=>{
 t.mock.method(require('node:crypto'),'randomInt',()=>0);
 const g=['candy','token-draft','pokemon',...pokemonSlots,...extraDrafts].includes(route)?require('./screech-fixture').batchFixture('protected',undefined,undefined,pokemonSlots.includes(route)?'pokemon':extraDrafts.includes(route)?'token-draft':route,[...pokemonSlots,...extraDrafts].includes(route)?route:undefined):route?require('./screech-fixture')[route==='festival'?'festivalFixture':route==='reward'?'rewardFixture':route==='gate'?'gateFixture':'routeFixture']('protected'):fixture('protected');
 if(route&&defense==='dirty-trick')require('../token-control-effects').resolvePayday(g.state,{actorPlayerId:'ninja',targetPlayerId:'ninja',sourceEffectId:'test-payday'});
 let next=(route?routeAct(g,'route-improved-screech',undefined,'aroma',route==='festival'||pokemonSlots.includes(route)?1:undefined):act(g,'improved-screech',[])).game,e=next.state.interactionEvents.findLast(source.isRoot);
 if(route&&defense==='dirty-trick')assert.equal(next.state.players[1].balance,g.state.players[1].balance-1000);
 const step=priority.currentInteractionPromptStep(e),id=priority.ensureInteractionPromptPriority(e,step,next.state).currentPriorityPlayerId;
 const p=next.state.players.find(p=>p.id===id);
 const choice=defense==='dirty-trick'?{classAbility:'dirty-trick',call:'heads'}:{inventoryRecordId:'shield'};
 if(defense==='dirty-trick')require('./double-major-test-fixture')(next.state,id,'Plasma Grunt');
 else p.inventory.push({id:'shield',type:'TOKEN',tokenDefinitionId:defense,name:defense==='teleport'?'Teleport':'Immunity'});
 let r=require('../referee-response-command').apply(next,{activityId:e.id,promptId:step.id,playerId:id,...choice,requestId:'shield',expectedVersion:next.version});
 assert.ok(r.ok,r.error);next=r.game;
 for(let i=0;i<5;i++){
   e=next.state.interactionEvents.findLast(source.isRoot);
   const current=priority.currentInteractionPromptStep(e),turn=priority.ensureInteractionPromptPriority(e,current,next.state);
   if(turn.complete){
     r=require('../referee-response-resolution').apply(next,{activityId:e.id,promptId:current.id,playerId:current.actorPlayerId,requestId:'settle-shield',expectedVersion:next.version});
     assert.ok(r.ok,r.error);next=r.game;break;
   }
   r=require('../referee-pass-command').apply(next,{activityId:e.id,promptId:current.id,playerId:turn.currentPriorityPlayerId,requestId:'shield-pass'+i,expectedVersion:next.version});
   assert.ok(r.ok,r.error);next=r.game;
 }
 if(route){
   if(g.victoryRoad)assert.deepEqual(next.victoryRoad,g.victoryRoad);
   else assert.equal(next.state.v2.routeEncounterBySeriesId.Kanto.routes[0].encounterResults[0].currentRevision,1);
   assert.ok(!next.state.interactionEvents.some(e=>e.sourceType==='route-screech-choice'));
   assert.equal(source.allowance(next.state,'aroma').ordinary,1);
   if(defense==='dirty-trick')assert.equal(next.state.players[1].balance,g.state.players[1].balance-1000);
   return;
 }
 const session=next.state.classAcquisitions[0];assert.equal(session.rolls.length,1);
 assert.ok(!source.pending(next.state,session));assert.ok(!session.screechUses[0].options);
 assert.equal(source.allowance(next.state,'aroma').ordinary,1);
 assert.ok(act(next,'lock',[],'ninja').ok);
});
test('Own-wheel uses, Gym and Series caps, replay, suppression, and accepted results',()=>{
 const g=fixture('own-wheel'),s=g.state,who='ninja',p=s.players[0];
 p.trainerClass=s.classStateByPlayerId[who].className='Guitarist';s.classAcquisitions[0].previousClass='Guitarist';
 s.lingeringStatuses.push({id:'cold',type:'cold-wave-suppression',status:'active',series:s.series,gym:s.gym,targetPlayerId:who,
   payload:{suppressedSystem:'class',suppressedClassInstanceId:p.trainerClassInstanceId}});
 assert.ok(!act(g,'improved-screech',[],who).ok);s.lingeringStatuses.pop();
 let current=g;
 for(let i=0;i<2;i++){
   const r=act(current,'improved-screech',[],who);assert.ok(r.ok,r.error);
   assert.ok(act(r.game,'improved-screech',[],who).ok===false);
   const original=r.game.state.classAcquisitions[0],key=original.screechUses.at(-1).drawKey;
   const beforeChoices=r.game.rebrandOrigins[original.id].screechDraws[key];
   if(!i){
     const undone=rebrand.reverse(r.game,r.game.rebrandUndo.at(-1).id);
     assert.equal(source.allowance(undone.state,who).ordinary,2);
     const replay=rebrand.execute(undone,'owner',{command:'improved-screech',sessionId:original.id,playerId:who,
       expectedVersion:undone.version,requestId:'different-request',revision:1});
     assert.ok(replay.ok,replay.error);assert.deepEqual(replay.game.rebrandOrigins[original.id].screechDraws[key],beforeChoices);
   }
   current=settle(r.game);
   let selected=act(current,'screech-select',[0,2],who);assert.ok(selected.ok,selected.error);
   selected=act(selected.game,'screech-owner',[0],who);assert.ok(selected.ok,selected.error);
   current=selected.game;
 }
 assert.ok(!act(current,'screech',[],who).ok);
 current.state.gym++;assert.deepEqual(source.allowance(current.state,who),{ordinary:2,improved:0});
 current.state.series='Johto';assert.deepEqual(source.allowance(current.state,who),{ordinary:2,improved:2});
});
test('A Game Corner roll cannot be substituted for a verified Class wheel',()=>{
 const g=fixture('game-corner'),s=g.state,before=structuredClone(g);
 const input={command:'improved-screech',playerId:'aroma',revision:1,sessionId:'game-corner-roll',
   requestId:'outside-reroll',expectedVersion:g.version};
 assert.ok(!require('../game-corner-commands').execute(g,'guitarist',input,'now').ok);
 assert.ok(!rebrand.execute(g,'guitarist',input).ok);
 assert.deepEqual(g,before);
});
test('An opposing Guitarist changes a Rebrand result while the original controller keeps acceptance',t=>{
 const g=fixture('opposing-rebrand');g.state.classAcquisitions=[];g.state.interactionEvents=[];
 const pool=rebrand.eligible(g.state,'third');
 t.mock.method(require('node:crypto'),'randomInt',()=>pool.indexOf('Actor'));
 const e={id:'rebrand-root',status:'resolved',actorPlayerId:'ninja',payload:{tokenId:'rebrand',consumptionRecordId:'spent',targetPlayerId:'third'}};
 g.state.interactionEvents.push(e);g.refereeDeclarationReceipts={[e.id]:{identity:JSON.stringify([e.id,'spent','ninja'])}};
 const opened=rebrand.open(g,e),roll=rebrand.execute(opened.game,'owner',{command:'roll',sessionId:opened.session.id,playerId:'ninja',requestId:'roll',expectedVersion:g.version});
 assert.ok(roll.ok,roll.error);
 const begun=act(roll.game,'improved-screech',[]);assert.ok(begun.ok,begun.error);
 const done=settle(begun.game),pair=act(done,'screech-select',[1,2]);assert.ok(pair.ok,pair.error);
 assert.ok(!act(pair.game,'screech-owner',[1],'third').ok);
 const chosen=act(pair.game,'screech-owner',[1],'ninja');assert.ok(chosen.ok,chosen.error);
 const original=g.state.players[2].trainerClass,selected=chosen.game.state.classAcquisitions[0].rolls.at(-1).result;
 assert.equal(chosen.game.state.players[2].trainerClass,original);
 const accepted=act(chosen.game,'lock',undefined,'ninja');assert.ok(accepted.ok,accepted.error);
 assert.equal(accepted.game.state.players[2].trainerClass,selected);
 const corrected=rebrand.reverse(accepted.game,accepted.game.rebrandUndo.at(-1).id);
 assert.equal(corrected.state.players[2].trainerClass,original);
});

function routeAct(game,command,indices,playerId='aroma',slot){
 const player=game.state.players.find(p=>p.id===playerId),event=game.state.interactionEvents.findLast(source.isRoot);
 return require('../player-team-commands').execute(game,player.siteUserId,{command,playerId,indices,...(game.victoryRoad?{rollId:game.victoryRoad.rolls[0].id,...(game.victoryRoad.rolls[0].stage==='reward-pending'?{spinStage:game.victoryRoad.rolls[0].pokemonBatch?'pokemon':game.victoryRoad.rolls[0].tokenDraft?'token-draft':game.victoryRoad.rolls[0].candyBatch?'candy':'slice'}:{})}:{actionId:game.state.v2.actionPhaseBySeriesId.Kanto.actions[0].actionId}),revision:game.victoryRoad?.rolls[0].gateRevision||1,...(slot!==undefined?{optionIndex:slot}:{}),eventId:event?.id,
   expectedVersion:game.version,requestId:command+game.version},new Date().toISOString());
}
for(const improved of [false,true])test('Route '+(improved?'Improved Screech':'Screech')+' selects one encounter with private choices and correction',()=>{
 const api=require('../class-screech-route'),g=require('./screech-fixture').routeFixture('route');
 const started=routeAct(g,improved?'route-improved-screech':'route-screech');assert.ok(started.ok,started.error);
 const done=settle(started.game),choices=api.view(done,'aroma')[0].options;
 assert.equal(choices.length,3);assert.deepEqual(api.view(done,'ninja'),[]);
 let result=routeAct(done,'route-screech-select',improved?[0,2]:[2]);assert.ok(result.ok,result.error);
 if(improved){
   assert.deepEqual(api.view(result.game,'ninja')[0].options,[choices[0],choices[2]]);
   assert.deepEqual(api.view(result.game,'aroma'),[]);
   assert.ok(!routeAct(result.game,'route-screech-owner',[1],'ninja').ok);
   assert.ok(!routeAct(result.game,'route-screech-owner',[2],'aroma').ok);
   result=routeAct(result.game,'route-screech-owner',[2],'ninja');assert.ok(result.ok,result.error);
 }
 const route=game=>game.state.v2.routeEncounterBySeriesId.Kanto.routes[0],final=route(result.game);
 assert.equal(final.encounterResults.length,1);assert.equal(final.encounterResults[0].revisions[1].displayName,choices[2].name);
 const acquire=game=>require('../route-action-commands').execute(game,'owner',{command:'acquire',playerId:'ninja',
   actionId:game.state.v2.actionPhaseBySeriesId.Kanto.actions[0].actionId,requestId:'capture',expectedVersion:game.version},new Date().toISOString());
 assert.ok(!acquire(done).ok);
 const captured=acquire(result.game);assert.ok(captured.ok,captured.error);
 assert.equal(captured.game.state.pokemonRecords.length,result.game.state.pokemonRecords.length+1);
 assert.equal(captured.game.state.v2.actionPhaseBySeriesId.Kanto.spends.length,1);
 const undo=require('../referee-resolution-undo'),d=result.game.undoFoundation.decisions.at(-1);
 assert.ok(!undo.reason(result.game,d));undo.reverse(result.game,d);
 assert.equal(route(result.game).encounterResults[0].currentRevision,1);
 assert.deepEqual(api.view(result.game,improved?'ninja':'aroma')[0].options,improved?[choices[0],choices[2]]:choices);
});
test('Route declaration retries, saved choices and payment survive correction',()=>{
 const g=require('./screech-fixture').routeFixture('correction'),api=require('../class-screech-route');
 require('../token-control-effects').resolvePayday(g.state,{actorPlayerId:'ninja',targetPlayerId:'ninja',sourceEffectId:'payday'});
 const input={command:'route-improved-screech',playerId:'aroma',actionId:g.state.v2.actionPhaseBySeriesId.Kanto.actions[0].actionId,
   requestId:'declare',expectedVersion:g.version,revision:1};
 const invoke=(game,fields={})=>api.execute(game,'guitarist',{...input,...fields},new Date().toISOString());
 const start=invoke(g);assert.ok(start.ok,start.error);
 const next=JSON.parse(JSON.stringify(start.game)),e=next.state.interactionEvents.findLast(source.isRoot);
 assert.equal(invoke(next).duplicate,true);assert.ok(!invoke(next,{revision:2}).ok);
 assert.equal(next.state.players[1].balance,g.state.players[1].balance-1000);
 const draws=Object.values(next.postRollReplay)[0],guard=require('../referee-save-guard');
 assert.ok(guard.snapshotConflict(g,{...g.state,interactionEvents:[...g.state.interactionEvents,e]}));
 const undo=require('../referee-resolution-undo'),d=next.undoFoundation.decisions.at(-1);
 assert.ok(!undo.reason(next,d));undo.reverse(next,d);
 assert.ok(!next.activity.some(row=>row.id===e.id));assert.deepEqual(next.state.players,g.state.players);
 assert.deepEqual(source.allowance(next.state,'aroma'),{ordinary:2,improved:2});
 const again=invoke(next,{requestId:'redeclaration',expectedVersion:next.version});assert.ok(again.ok,again.error);
 assert.deepEqual(Object.values(again.game.postRollReplay),[draws]);
});
for(const position of [1,2,3])test('Screech loses the encounter on hazard roll '+position+' before either trainer chooses',t=>{
 const g=require('./screech-fixture').routeFixture('hazard'),hazards=require('../infestation-runtime');
 const hazard=hazards.establish(g.state,{actorPlayerId:'third',targetPlayerId:'ninja',sourceEffectId:'hazard'},'now');
 let count=0;
 t.mock.method(hazards,'draw',(_s,_id,residents)=>{
   assert.ok(++count<=position);
   return count===position?{kind:'infestation',id:hazard.id,category:'money'}:{kind:'resident',id:residents[0].residentId};
 });
 const declared=routeAct(g,'route-improved-screech').game;
 assert.equal(declared.state.lingeringStatuses[0].status,'active');
 const struck=settle(declared);
 assert.equal(count,position);
 assert.equal(struck.postRollWindows.at(-1).status,'lost');
 assert.equal(struck.state.v2.routeEncounterBySeriesId.Kanto.routes[0].encounterResults[0].status,'lost');
 assert.ok(!struck.state.interactionEvents.some(e=>e.sourceType==='route-screech-choice'));
 assert.ok(struck.state.players[0].balance<g.state.players[0].balance);
 const undo=require('../referee-resolution-undo'),d=struck.undoFoundation.decisions.at(-1);
 assert.ok(!undo.reason(struck,d));undo.reverse(struck,d);
 assert.deepEqual(struck.state.players,declared.state.players);
 assert.deepEqual(struck.postRollWindows||[],declared.postRollWindows||[]);
 assert.equal(hazards.active(struck.state,'ninja').length,1);
});

for(const improved of [false,true])test('Victory Road '+(improved?'Improved Screech keeps two Gates':'Screech keeps one Gate'),t=>{
 const api=require('../class-screech-route'),game=require('./screech-fixture').gateFixture('gate');
 t.mock.method(require('node:crypto'),'randomInt',()=>0);
 const start=routeAct(game,improved?'route-improved-screech':'route-screech');assert.ok(start.ok,start.error);
 function spin(g,id,command){
   return require('../victory-road-roll-commands').execute(g,'owner',{command,playerId:'ninja',rollId:id,spinStage:'gate',requestId:command+id,expectedVersion:g.version},'now');
 }
 const first=game.victoryRoad.rolls[0];
 assert.ok(!spin(start.game,first.id,'accept-spin').ok);
 const done=settle(start.game),choices=api.view(done,'aroma')[0].options;
 assert.equal(choices.length,improved?4:3);assert.deepEqual(api.view(done,'ninja'),[]);
 if(improved)assert.equal(new Set(choices.map(row=>row.name)).size,4);
 const picked=routeAct(done,'route-screech-select',improved?[0,1]:[2]);assert.ok(picked.ok,picked.error);
 const next=picked.game,rolls=next.victoryRoad.rolls;
 assert.equal(rolls.length,improved?2:1);
 assert.deepEqual(rolls.map(r=>require('../victory-road-runtime').gateById(r.gateId).name),(improved?[0,1]:[2]).map(i=>choices[i].name));
 const undo=require('../referee-resolution-undo'),d=next.undoFoundation.decisions.at(-1);
 let current=next;
 for(const roll of rolls){
   const accepted=spin(current,roll.id,'accept-spin');assert.ok(accepted.ok,accepted.reason);
   assert.ok(undo.reason(accepted.game,d));
   const drawn=spin(accepted.game,roll.id,'draw-reward');assert.ok(drawn.ok,drawn.reason);
   current=drawn.game;
 }
 assert.equal(current.victoryRoad.events.filter(e=>e.type==='victory-road-slice-selected').length,rolls.length);
 assert.equal(current.victoryRoad.events.filter(e=>e.type==='victory-road-rerolled'&&e.stage==='slice').length,0);
 assert.ok(!undo.reason(next,d));undo.reverse(next,d);
 assert.deepEqual(next.victoryRoad,game.victoryRoad);
 assert.deepEqual(api.view(next,'aroma')[0].options,choices);
});
test('Gate Screech checks the exact open spin, personal Gate exclusions and own-roll cost',()=>{
 const g=require('./screech-fixture').gateFixture('closed'),api=require('../class-screech-route');
 for(const patch of [{gateAcceptedAt:'now'}, {personalGateIds:['token']},{choiceEventId:'event'},{rewardStatus:'completed'},{stage:'reward-pending'}]){
   const copy=structuredClone(g);Object.assign(copy.victoryRoad.rolls[0],patch);
   assert.deepEqual(api.view(copy,'aroma'),[]);assert.ok(!routeAct(copy,'route-screech').ok);
 }
 const owner=g.state.players[0];owner.trainerClass='Guitarist';
 g.state.classStateByPlayerId[owner.id]={className:'Guitarist',instanceId:owner.trainerClassInstanceId};
 require('../token-control-effects').resolvePayday(g.state,{actorPlayerId:'third',targetPlayerId:'third',sourceEffectId:'payday'});
 const used=routeAct(g,'route-improved-screech',[],owner.id);assert.ok(used.ok,used.error);
 assert.equal(used.game.state.players[0].balance,owner.balance);
 assert.deepEqual(source.allowance(used.game.state,owner.id),{ordinary:1,improved:1});
});
for(const token of [false,true])test('Screech replaces the '+(token?'loaded Token landing':'reward slice')+' through acceptance and claim',t=>{
 const game=require('./screech-fixture').rewardFixture('claim',undefined,undefined,token);
 const roll=game.victoryRoad.rolls[0],api=require('../class-screech-route');
 const target=token?roll.tokenWheel.slots.findIndex(s=>s.kind==='normal'):null;
 const pool=token?null:require('../victory-road-eligibility').pool(game,roll);
 const index=pool?.findIndex(s=>s.id==='starter-pack');
 const fraction=token?(target+0.5)/12:(pool.slice(0,index).reduce((n,s)=>n+s.weight,0)+pool[index].weight/2)/pool.reduce((n,s)=>n+s.weight,0);
 t.mock.method(require('node:crypto'),'randomInt',()=>Math.floor(fraction*0x100000000));
 const start=routeAct(game,'route-screech');assert.ok(start.ok,start.error);
 const done=settle(start.game),privateChoices=api.view(done,'aroma')[0].options;
 assert.equal(privateChoices.length,3);assert.deepEqual(api.view(done,'ninja'),[]);
 const pick=routeAct(done,'route-screech-select',[2]);assert.ok(pick.ok,pick.error);
 const next=pick.game,after=next.victoryRoad.rolls[0];
 assert.equal(after.gateId,roll.gateId);assert.equal(after.sliceId,token?'normal-token-combined':'starter-pack');
 if(token){assert.equal(after.tokenWheel.landing.id,roll.tokenWheel.slots[target].id);assert.deepEqual(after.tokenWheel.slots,roll.tokenWheel.slots);}
 assert.deepEqual(next.state.players,game.state.players);
 const command={playerId:roll.playerId,rollId:roll.id};
 const accept=require('../victory-road-roll-commands').execute(next,'owner',{...command,command:'accept-spin',spinStage:'slice',requestId:'accept-reward',expectedVersion:next.version},'now');
 assert.ok(accept.ok,accept.reason);assert.deepEqual(api.view(accept.game,'aroma'),[]);
 const claim=require('../victory-road-rewards').execute(accept.game,'owner',{...command,command:'claim',requestId:'claim',expectedVersion:accept.game.version},'now');
 assert.ok(claim.ok,claim.reason);assert.equal(claim.game.victoryRoad.grants.length,1);
 assert.ok(claim.game.state.players[0].inventory.length>game.state.players[0].inventory.length);
 const undo=require('../referee-resolution-undo'),d=next.undoFoundation.decisions.at(-1);
 assert.ok(undo.reason(claim.game,d));assert.ok(!undo.reason(next,d));undo.reverse(next,d);
 assert.deepEqual(next.victoryRoad,game.victoryRoad);assert.deepEqual(api.view(next,'aroma')[0].options,privateChoices);
});
test('Reward-wheel declarations bind the stage, request and revision',()=>{
 const game=require('./screech-fixture').rewardFixture('stage'),roll=game.victoryRoad.rolls[0];
 const api=require('../class-screech-route'),now=new Date().toISOString();
 const body={command:'route-screech',playerId:'aroma',rollId:roll.id,spinStage:'slice',revision:1,expectedVersion:game.version,requestId:'stage'};
 for(const change of [{spinStage:undefined},{revision:2},{actionId:'route'},{spinStage:'candy'}])
   assert.ok(!api.execute(game,'guitarist',{...body,...change},now).ok);
 assert.ok(!api.execute(game,'owner',body,now).ok);
 const started=api.execute(game,'guitarist',body,now);assert.ok(started.ok,started.error);
 const reload=JSON.parse(JSON.stringify(started.game));
 assert.equal(api.execute(reload,'guitarist',body,now).duplicate,true);
 assert.ok(!api.execute(reload,'guitarist',{...body,spinStage:undefined},now).ok);
 for(const change of [{sliceAcceptedAt:now},{rewardStatus:'completed'},{riskMode:'committed',gateId:'risk'},{pokemonBatch:{options:[]}}]){
   const altered=structuredClone(game);Object.assign(altered.victoryRoad.rolls[0],change);
   assert.deepEqual(api.view(altered,'aroma'),[]);assert.ok(!api.execute(altered,'guitarist',body,now).ok);
 }
});
for(const token of [false,true])test('Improved Screech grants two selected '+(token?'Token landings':'Training rewards')+' exactly once',t=>{
 const game=require('./screech-fixture').rewardFixture('two-awards',undefined,undefined,token),roll=game.victoryRoad.rolls[0];
 const r=token?null:require('../victory-road-eligibility').pool(game,roll),index=r?.findIndex(s=>s.id==='starter-pack');
 const fraction=token?(roll.tokenWheel.slots.findIndex(s=>s.kind==='normal')+0.5)/12:(r.slice(0,index).reduce((n,s)=>n+s.weight,0)+r[index].weight/2)/r.reduce((n,s)=>n+s.weight,0);
 t.mock.method(require('node:crypto'),'randomInt',()=>Math.floor(fraction*0x100000000));
 const api=require('../class-screech-route'),undo=require('../referee-resolution-undo');
 const start=routeAct(game,'route-improved-screech');assert.ok(start.ok,start.error);
 const done=settle(start.game),options=api.view(done,'aroma')[0].options;
 assert.equal(options.length,4);assert.deepEqual(api.view(done,'ninja'),[]);
 assert.ok(!routeAct(done,'route-screech-select',[1,1]).ok);
 assert.ok(!routeAct(done,'route-screech-select',[0,1],'ninja').ok);
 const original=routeAct(done,'route-screech-select',[0,3]);assert.ok(original.ok,original.error);
 assert.equal(original.game.victoryRoad.rolls[0].sliceId,roll.sliceId);
 for(const row of [original.game.victoryRoad.rolls[1]]){assert.equal(row.shiny,false);assert.equal(row.gateId,roll.gateId);}
 const d=original.game.undoFoundation.decisions.at(-1);
 assert.ok(!undo.reason(original.game,d));undo.reverse(original.game,d);assert.deepEqual(original.game.victoryRoad,game.victoryRoad);
 assert.deepEqual(api.view(original.game,'aroma')[0].options,options);
 const both=routeAct(done,'route-screech-select',[1,3]);assert.ok(both.ok,both.error);
 let next=JSON.parse(JSON.stringify(both.game));const rolls=next.victoryRoad.rolls;
 assert.equal(rolls.length,2);assert.equal(rolls[1].sliceId,rolls[0].sliceId);
 assert.equal(rolls[0].sliceId,token?'normal-token-combined':'starter-pack');
 assert.deepEqual(next.state.players,game.state.players);
 for(const item of rolls){
   const accepted=require('../victory-road-roll-commands').execute(next,'owner',{command:'accept-spin',spinStage:'slice',playerId:roll.playerId,rollId:item.id,requestId:'accept-'+item.id,expectedVersion:next.version},'now');
   assert.ok(accepted.ok,accepted.reason);next=accepted.game;
 }
 const rewards=require('../victory-road-rewards');
 for(const item of rolls){
   const body={command:'claim',rollId:item.id,playerId:roll.playerId,requestId:'claim-'+item.id,expectedVersion:next.version};
   const claimed=rewards.execute(next,'owner',body,'now');assert.ok(claimed.ok,claimed.reason);next=claimed.game;
   assert.ok(rewards.execute(next,'owner',body,'later').duplicate);
 }
 assert.equal(next.victoryRoad.grants.length,2);
 assert.ok(undo.reason(next,both.game.undoFoundation.decisions.at(-1)));
});

for(const paidIndex of [0,1])test('Festival Screech preserves Road Toll on slot '+(paidIndex+1),()=>{
 const g=require('./screech-fixture').festivalFixture('festival',undefined,undefined,paidIndex);
 const api=require('../class-screech-route'),r=g.victoryRoad.rolls[0],slot=1-paidIndex;
 assert.deepEqual(api.view(g,'aroma').map(v=>v.optionIndex),[slot]);
 for(const bad of [undefined,paidIndex,2,-1,'0'])assert.ok(!routeAct(g,'route-screech',undefined,'aroma',bad).ok);
 const started=routeAct(g,'route-screech',undefined,'aroma',slot);assert.ok(started.ok,started.error);
 const done=settle(started.game),choices=api.view(done,'aroma')[0].options;
 assert.equal(choices.length,3);
 assert.ok(choices.every(c=>c.name!==require('../victory-road-runtime').gateById(r.personalGateIds[paidIndex]).name));
 assert.ok(!routeAct(done,'route-screech-select',[0],'aroma',paidIndex).ok);
 const picked=routeAct(done,'route-screech-select',[0],'aroma',slot);assert.ok(picked.ok,picked.error);
 const next=picked.game,newRoll=next.victoryRoad.rolls[0];
 assert.equal(require('../victory-road-runtime').gateById(newRoll.personalGateIds[slot]).name,choices[0].name);
 assert.equal(newRoll.personalGateIds[paidIndex],r.personalGateIds[paidIndex]);
 assert.deepEqual(newRoll.roadToll,r.roadToll);assert.equal(newRoll.breachedGateId,r.breachedGateId);
 assert.deepEqual(next.state.moneyLedger,g.state.moneyLedger);
 for(const gate of new Set([newRoll.personalGateIds[paidIndex],newRoll.personalGateIds[slot],newRoll.breachedGateId])){
   const accept=require('../victory-road-roll-commands').execute(next,'owner',{command:'accept-spin',rollId:r.id,playerId:r.playerId,spinStage:'gate',
     optionIndex:require('../victory-road-runtime').gateChoices(newRoll).indexOf(gate),expectedVersion:next.version,requestId:'accept-'+gate},'now');
   assert.ok(accept.ok,accept.reason);assert.equal(accept.game.victoryRoad.rolls[0].gateId,gate);
   assert.deepEqual(api.view(accept.game,'aroma'),[]);
 }
 const undo=require('../referee-resolution-undo'),d=next.undoFoundation.decisions.at(-1);
 assert.ok(!undo.reason(next,d));undo.reverse(next,d);assert.deepEqual(next.victoryRoad,g.victoryRoad);
 assert.deepEqual(api.view(next,'aroma')[0].options,choices);
});
test('Unpaid Festival declarations bind the exact personal Gate across retries and reload',()=>{
 const g=require('./screech-fixture').festivalFixture('both',undefined,undefined,null),r=g.victoryRoad.rolls[0];
 const api=require('../class-screech-route');
 assert.deepEqual(api.view(g,'aroma').map(v=>v.optionIndex),[0,1]);
 const cmd={command:'route-screech',rollId:r.id,playerId:'aroma',requestId:'festival-bind',expectedVersion:g.version,revision:1,optionIndex:1};
 const start=api.execute(g,'guitarist',cmd,'now');assert.ok(start.ok,start.error);
 const next=JSON.parse(JSON.stringify(start.game));
 assert.ok(api.execute(next,'guitarist',cmd,'later').duplicate);
 assert.ok(!api.execute(next,'guitarist',{...cmd,optionIndex:0},'later').ok);
 const done=settle(next);
 assert.ok(!routeAct(done,'route-screech-select',[0],'aroma',0).ok);
 assert.ok(!routeAct(done,'route-screech-select',[0],'ninja',1).ok);
 assert.ok(routeAct(done,'route-screech-select',[0],'aroma',1).ok);
});
for(const locked of [0,1])test('Improved Festival Screech assigns either Gate role and preserves paid slot '+locked,t=>{
 const g=require('./screech-fixture').festivalFixture('roles',undefined,undefined,locked);
 const slot=1-locked,original=g.victoryRoad.rolls[0],api=require('../class-screech-route');
 t.mock.method(require('node:crypto'),'randomInt',()=>0);
 const started=routeAct(g,'route-improved-screech',undefined,'aroma',slot);assert.ok(started.ok,started.error);
 const done=settle(started.game),choices=api.view(done,'aroma')[0].options;
 assert.equal(new Set(choices.map(c=>c.name)).size,4);
 assert.deepEqual(api.view(done,'ninja'),[]);
 const runtime=require('../victory-road-runtime'),undo=require('../referee-resolution-undo');
 for(const indices of [[1,2],[2,1]]){
   const picked=routeAct(done,'route-screech-select',indices,'aroma',slot);assert.ok(picked.ok,picked.error);
   const next=picked.game,[parent,bonus]=next.victoryRoad.rolls;
   assert.equal(runtime.gateById(parent.personalGateIds[slot]).name,choices[indices[0]].name);
   assert.equal(runtime.gateById(bonus.gateId).name,choices[indices[1]].name);
   assert.equal(bonus.playerId,parent.playerId);assert.ok(bonus.gateAcceptedAt);
   assert.equal(parent.personalGateIds[locked],original.personalGateIds[locked]);assert.deepEqual(parent.roadToll,original.roadToll);
   assert.deepEqual(next.state.moneyLedger,g.state.moneyLedger);
   assert.ok(!api.view(next,'aroma').some(row=>row.rollId===bonus.id));
   const d=next.undoFoundation.decisions.at(-1);
   function spin(game,roll,command,details={}){
     const res=require('../victory-road-roll-commands').execute(game,'owner',{command,playerId:roll.playerId,rollId:roll.id,
       spinStage:'gate',expectedVersion:game.version,requestId:command+roll.id,...details},'now');assert.ok(res.ok,res.reason);return res.game;
   }
   for(const [optionIndex,gateId] of runtime.gateChoices(parent).entries()){
     let current=spin(next,parent,'accept-spin',{optionIndex});
     for(const roll of current.victoryRoad.rolls){
       if(roll.gateId==='token')current=spin(current,roll,'prepare-token-wheel');
       current=spin(current,roll,'draw-reward');
     }
     assert.deepEqual(current.victoryRoad.rolls.map(r=>r.gateId),[gateId,bonus.gateId]);
     assert.equal(current.victoryRoad.events.filter(e=>e.type==='victory-road-slice-selected').length,2);
     assert.ok(undo.reason(current,d));
   }
   assert.ok(!undo.reason(next,d));undo.reverse(next,d);
   assert.deepEqual(next.victoryRoad,g.victoryRoad);assert.deepEqual(next.postRollWindows,g.postRollWindows);
   assert.deepEqual(api.view(next,'aroma')[0].options,choices);
 }
});

for(const slice of masterySlots)for(const improved of [false,true])test(slice+' '+(improved?'Improved Screech':'Screech')+' grants the saved customizations and supports correction',()=>{
 const game=require('./screech-fixture').batchFixture('mastery',undefined,undefined,'pokemon',slice);
 game.members=[{userId:'other',role:'owner'}];
 const original=game.victoryRoad.rolls[0],slot=1,api=require('../class-screech-route');
 const declared=routeAct(game,improved?'route-improved-screech':'route-screech',undefined,'aroma',slot);
 assert.ok(declared.ok,declared.error);
 const done=settle(declared.game),options=api.view(done,'aroma')[0].options;
 assert.equal(options.length,improved?4:3);assert.deepEqual(api.view(done,'ninja'),[]);
 const picked=routeAct(done,'route-screech-select',improved?[2,0]:[2],'aroma',slot);assert.ok(picked.ok,picked.error);
 const [parent,bonus]=picked.game.victoryRoad.rolls,rows=parent.pokemonBatch.options;
 assert.ok(rows[slot].choices.every(c=>options[2].name.includes(c.name)));
 assert.deepEqual(rows.filter((_,i)=>i!==slot),original.pokemonBatch.options.filter((_,i)=>i!==slot));
 if(improved)assert.deepEqual(bonus.pokemonBatch.options,[original.pokemonBatch.options[slot]]);
 const undo=require('../referee-resolution-undo'),decision=picked.game.undoFoundation.decisions.at(-1),restored=structuredClone(picked.game);
 undo.reverse(restored,decision);assert.deepEqual(restored.victoryRoad,game.victoryRoad);assert.deepEqual(api.view(restored,'aroma')[0].options,options);
 const base={playerId:parent.playerId},accepted=require('../victory-road-roll-commands').execute(picked.game,'owner',{...base,command:'accept-spin',rollId:parent.id,spinStage:'pokemon',requestId:'accept',expectedVersion:picked.game.version},'now');
 assert.ok(accepted.ok,accepted.reason);
 let current=JSON.parse(JSON.stringify(accepted.game));const rewards=require('../victory-road-rewards');
 for(const roll of current.victoryRoad.rolls){
   const choices=roll.pokemonBatch.options.map(row=>({pokemonId:row.pokemonId,...row.choices[0]}));
   const cmd={...base,rollId:roll.id,command:'claim',choices,requestId:'claim'+roll.id,expectedVersion:current.version};
   assert.ok(!rewards.execute(current,'owner',{...cmd,choices:[{...choices[0],pokemonId:'other'}]},'now').ok);
   const grant=rewards.execute(current,'owner',cmd,'now');assert.ok(grant.ok,grant.reason);current=grant.game;
   for(const choice of choices){
     const buff=current.state.pokemonRecords.find(p=>p.id===choice.pokemonId).effectBuffs.find(b=>b.sourceEffectId===roll.id);
     assert.equal(buff.abilityName||buff.moveNames[0],choice.name);assert.equal(buff.duration,'permanent');
   }
   assert.ok(rewards.execute(current,'owner',cmd,'now').duplicate);
 }
 assert.ok(undo.reason(current,decision));
 for(const roll of [...current.victoryRoad.rolls].reverse()){
   const corrected=rewards.execute(current,'other',{...base,rollId:roll.id,command:'undo-reward',requestId:'undo'+roll.id,expectedVersion:current.version},'later');
   assert.ok(corrected.ok,corrected.reason);current=corrected.game;
 }
 assert.deepEqual(current.state.pokemonRecords,game.state.pokemonRecords);
});
for(const slice of discoverySlots)for(const pair of [[0,2],[2,0]])test('Improved Screech '+slice+' assigns replacement and guaranteed Pokémon '+pair,()=>{
 const g=require('./screech-fixture').batchFixture('pair',undefined,undefined,'pokemon',slice),slot=1;
 g.members=[{userId:'other',role:'owner'}];
 const declared=routeAct(g,'route-improved-screech',undefined,'aroma',slot);assert.ok(declared.ok,declared.error);
 const done=settle(declared.game),options=require('../class-screech-route').view(done,'aroma')[0].options;
 const picked=routeAct(done,'route-screech-select',pair,'aroma',slot);assert.ok(picked.ok,picked.error);
 const [normal,bonus]=picked.game.victoryRoad.rolls;
 assert.equal(normal.pokemonBatch.options[slot].name,options[pair[0]].name);
 assert.deepEqual(normal.pokemonBatch.options.filter((_,i)=>i!==slot),g.victoryRoad.rolls[0].pokemonBatch.options.filter((_,i)=>i!==slot));
 assert.deepEqual(bonus.pokemonBatch.options.map(p=>p.name),[options[pair[1]].name]);
 const decision=picked.game.undoFoundation.decisions.at(-1),undo=require('../referee-resolution-undo'),restored=structuredClone(picked.game);
 undo.reverse(restored,decision);assert.deepEqual(restored.victoryRoad,g.victoryRoad);
 let current=JSON.parse(JSON.stringify(picked.game));
 const ref={playerId:normal.playerId,expectedVersion:current.version},rewards=require('../victory-road-rewards');
 const accept=require('../victory-road-roll-commands').execute(current,'owner',{...ref,command:'accept-spin',spinStage:'pokemon',rollId:normal.id,requestId:'accept'},'now');
 assert.ok(accept.ok,accept.reason);current=accept.game;
 const normalPicks=normal.pokemonBatch.options.filter((_,i)=>i!==slot).slice(0,slice==='swarm'?2:1);
 for(const roll of [normal,bonus]){
   const choices=roll===bonus?[]:normalPicks.map(({routeId,residentId,speciesId})=>slice==='swarm'?{routeId,residentId}:{speciesId});
   const cmd={...ref,command:'claim',rollId:roll.id,choices,requestId:'claim'+roll.id,expectedVersion:current.version};
   if(roll===bonus)assert.ok(!rewards.execute(current,'owner',{...cmd,choices:[{speciesId:'invalid'}]},'now').ok);
   const result=rewards.execute(current,'owner',cmd,'now');assert.ok(result.ok,result.reason);
   current=result.game;assert.ok(rewards.execute(current,'owner',cmd,'now').duplicate);
 }
 const expected=[...normalPicks.map(p=>p.name),options[pair[1]].name];
 assert.deepEqual(current.state.pokemonRecords.slice(-expected.length).map(p=>p.name),expected);
 assert.ok(undo.reason(current,decision));
 const correction=rewards.execute(current,'other',{...ref,command:'undo-reward',rollId:bonus.id,requestId:'reverse-bonus',expectedVersion:current.version},'later');
 assert.ok(correction.ok,correction.reason);
 assert.deepEqual(correction.game.state.pokemonRecords.slice(-normalPicks.length).map(p=>p.name),normalPicks.map(p=>p.name));
});
for(const slice of discoverySlots)test('Screech replaces one '+slice+' slot and restores the original offer',()=>{
 const g=require('./screech-fixture').batchFixture('slots',undefined,undefined,'pokemon',slice);
 const roll=g.victoryRoad.rolls[0],api=require('../class-screech-route'),slot=1;
 assert.deepEqual(api.view(g,'aroma').map(row=>row.optionIndex),roll.pokemonBatch.options.map((_,i)=>i));
 assert.ok(!routeAct(g,'route-screech').ok);
 const declared=routeAct(g,'route-screech',undefined,'aroma',slot);assert.ok(declared.ok,declared.error);
 const done=settle(declared.game),opts=api.view(done,'aroma')[0].options;
 assert.ok(!routeAct(done,'route-screech-select',[2],'aroma',0).ok);
 const picked=routeAct(done,'route-screech-select',[2],'aroma',slot);assert.ok(picked.ok,picked.error);
 const next=picked.game,options=next.victoryRoad.rolls[0].pokemonBatch.options;
 assert.equal(options[slot].name,opts[2].name);
 assert.deepEqual(options.filter((_,i)=>i!==slot),roll.pokemonBatch.options.filter((_,i)=>i!==slot));
 const decision=next.undoFoundation.decisions.at(-1),undo=require('../referee-resolution-undo');
 const accepted=require('../victory-road-roll-commands').execute(next,'owner',{command:'accept-spin',spinStage:'pokemon',playerId:roll.playerId,rollId:roll.id,requestId:'accept',expectedVersion:next.version},'now');
 assert.ok(accepted.ok,accepted.reason);
 const {speciesId,routeId,residentId}=options[slot],choices=[slice==='swarm'?{routeId,residentId}:{speciesId}];
 const claimed=require('../victory-road-rewards').execute(accepted.game,'owner',{command:'claim',choices,playerId:roll.playerId,rollId:roll.id,requestId:'claim',expectedVersion:accepted.game.version},'now');
 assert.ok(claimed.ok,claimed.reason);
 assert.ok(claimed.game.state.pokemonRecords.some(p=>p.trainerId===roll.playerId&&p.name===options[slot].name));
 assert.ok(undo.reason(claimed.game,decision));
 assert.ok(!undo.reason(next,decision));undo.reverse(next,decision);
 assert.deepEqual(next.victoryRoad,g.victoryRoad);assert.deepEqual(api.view(next,'aroma')[0].options,opts);
});
for(const reward of ['candy','token-draft','pokemon',...extraDrafts])for(const improved of [false,true])test(reward+' inner '+(improved?'Improved Screech':'Screech')+' privately replaces and collects its rewards',()=>{
 const stage=extraDrafts.includes(reward)?'token-draft':reward;
 const g=require('./screech-fixture').batchFixture('batch',undefined,undefined,stage,extraDrafts.includes(reward)?reward:undefined),token=stage==='token-draft',field=stage==='pokemon'?'pokemonBatch':token?'tokenDraft':'candyBatch';
 const count=reward==='cash-out'?1:reward==='token-vault'?4:3;
 if(extraDrafts.includes(reward))g.members=[{userId:'other',role:'owner'}];
 const api=require('../class-screech-route'),original=g.victoryRoad.rolls[0];
 assert.equal(api.view(g,'aroma')[0].spinStage,stage);
 const start=routeAct(g,improved?'route-improved-screech':'route-screech');assert.ok(start.ok,start.error);
 const done=settle(start.game),opts=api.view(done,'aroma')[0].options;assert.equal(opts.length,improved?4:3);
 assert.ok(opts.every(o=>o.name&&!o.name.includes('undefined')));assert.deepEqual(api.view(done,'ninja'),[]);
 const picked=routeAct(done,'route-screech-select',improved?[0,2]:[2]);assert.ok(picked.ok,picked.error);
 const next=picked.game,rolls=next.victoryRoad.rolls,undo=require('../referee-resolution-undo'),decision=next.undoFoundation.decisions.at(-1);
 assert.equal(rolls.length,improved?2:1);assert.deepEqual(next.state.players,g.state.players);
 const draws=Object.values(next.postRollReplay).at(-1);
 assert.deepEqual(rolls.map(r=>r[field]),improved?[original[field],draws[1].result]:[draws[2].result]);
 let current=JSON.parse(JSON.stringify(next));
 for(const r of rolls){
   if(extraDrafts.includes(reward)){
     assert.equal(r.sliceId,reward==='cash-out'?original.sliceId:reward);assert.equal(r.tokenDraft.length,reward==='cash-out'?3:reward==='token-vault'?8:5);
     assert.ok(require('../victory-road-token-draft').valid(r,r.tokenDraft));
   }
   const accepted=require('../victory-road-roll-commands').execute(current,'owner',{command:'accept-spin',spinStage:stage,playerId:r.playerId,rollId:r.id,requestId:'accept'+r.id,expectedVersion:current.version},'now');
   assert.ok(accepted.ok,accepted.reason);current=accepted.game;
 }
 for(const r of rolls){
   const cmd={command:'claim',playerId:r.playerId,rollId:r.id,...(token?{choices:r[field].slice(0,count).map(tokenId=>({tokenId}))}:{}),requestId:'claim'+r.id,expectedVersion:current.version};
   if(reward==='cash-out'){
     assert.equal(r.riskMode,'draft');assert.equal(r.riskChosenAt,original.riskChosenAt);
     for(const mode of ['cash','reward','draft']){
       const change=require('../victory-road-rewards').execute(current,'owner',{...cmd,command:'choose-risk',choices:[{mode}]},'later');
       assert.ok(!change.ok);assert.match(change.reason,/before committing/);
     }
     for(const stage of ['gate','slice'])assert.throws(()=>require('../post-roll-victory-road').read(current,{kind:'victory-road',stage,rollId:r.id}),/committed/);
   }
   const rewards=require('../victory-road-rewards'),claim=rewards.execute(current,'owner',cmd,'now');assert.ok(claim.ok,claim.reason);
   current=claim.game;assert.ok(rewards.execute(current,'owner',cmd,'later').duplicate);
 }
 if(stage==='pokemon')assert.deepEqual(current.state.pokemonRecords.filter(p=>rolls.some(r=>r.id===p.acquisitionMetadata?.rollId)).map(p=>p.name),rolls.map(r=>r[field].options[0].name));
 else assert.equal(current.state.players[0].inventory.length-g.state.players[0].inventory.length,(token?count:10)*rolls.length);
 if(extraDrafts.includes(reward)){
   const initial=g.state.players[0].inventory,expected=rolls.flatMap(r=>r.tokenDraft.slice(0,count));
   assert.deepEqual(current.state.players[0].inventory.slice(initial.length).map(i=>i.tokenDefinitionId),expected);
   const last=rolls.at(-1);
   const correction=require('../victory-road-rewards').execute(current,'other',{command:'undo-reward',playerId:last.playerId,rollId:last.id,requestId:'undo-grant',expectedVersion:current.version},'later');
   assert.ok(correction.ok,correction.reason);
   assert.deepEqual(correction.game.state.players[0].inventory,current.state.players[0].inventory.slice(0,-count));
   if(reward==='cash-out'){
     assert.equal(current.state.players[0].balance,g.state.players[0].balance);
     assert.equal(correction.game.victoryRoad.rolls.at(-1).riskMode,'draft');
     assert.deepEqual(correction.game.victoryRoad.rolls.at(-1).tokenDraft,last.tokenDraft);
   }
 }
 assert.ok(undo.reason(current,decision));assert.ok(!undo.reason(next,decision));undo.reverse(next,decision);
 assert.deepEqual(next.victoryRoad,g.victoryRoad);assert.deepEqual(api.view(next,'aroma')[0].options,opts);
});
for(const kind of ['gate','reward','token','token-draft'])for(const spent of [false,true]){
 test('Lucky Break · '+kind+' waits for Screech and respects prior use '+spent,()=>{
   const f=require('./screech-fixture'),batch=kind==='token-draft';
   const g=batch?f.batchFixture('luck',undefined,undefined,'token-draft'):
     kind==='gate'?f.gateFixture('luck'):f.rewardFixture('luck',{},undefined,kind==='token');
   const spins=require('../victory-road-roll-commands'),unit=batch?'batch':'spin';
   const stage=batch?kind:kind==='gate'?'gate':'slice';
   g.state.players[0].perks=['Lucky Break'];g.state.players[1].perks=['Lucky Break'];
   if(spent)g.state.luckyBreakWheelUses=[{series:g.state.series,gym:g.state.gym,playerId:'ninja',rollId:'prior'}];
   const roll=game=>game.victoryRoad.rolls[0];
   const command=(game,action,extra={},user='owner')=>spins.execute(game,user,{
     playerId:'ninja',rollId:roll(game).id,spinStage:stage,command:action+'-'+unit+'-lucky',
     expectedVersion:game.version,requestId:'lucky-'+action+'-'+game.victoryRoad.events.length,...extra
   },'now',()=>.25);
   const start=routeAct(g,'route-screech');assert.ok(start.ok,start.error);
   const done=settle(start.game);
   assert.equal(command(done,'use').ok,false);
   const selected=routeAct(done,'route-screech-select',[2]);assert.ok(selected.ok,selected.error);
   const next=selected.game,chosen=next.postRollReplay[next.rosterReceipts.find(r=>r.screech).screech.key][2];
   assert.equal(command(next,'use',{},'guitarist').status,403);
   assert.equal(command(next,'use',{optionIndex:0}).ok,false);
   if(!spent){
     // Accepting directly passes on this replacement, even with a charge left.
     const accepted=spins.execute(structuredClone(next),'owner',{
       playerId:'ninja',rollId:roll(next).id,spinStage:stage,command:'accept-spin',
       expectedVersion:next.version,requestId:'accept-screech-result'
     },'now');
     assert.ok(accepted.ok,accepted.reason||accepted.error);
     const saved=JSON.parse(JSON.stringify(accepted.game));
     assert.ok(require('../perk-lucky-break').availableForPlayer(saved.state,'ninja'));
     assert.equal(command(saved,'use').ok,false);
   }
   const use=command(next,'use');
   if(spent){assert.equal(use.ok,false);return;}
   assert.ok(use.ok,use.reason);
   const comparing=JSON.parse(JSON.stringify(use.game)),r=roll(comparing);
   const view=require('../victory-road-lucky-'+unit).view(comparing,r,stage,true,false);
   if(batch){
     assert.deepEqual(view.luckyBatches[0],chosen.result.map(id=>require('../token-effect-contract').definitionFor(id).name));
     assert.equal(view.luckyBatches.length,2);
   }else assert.equal(view.luckySpins[0],chosen.name);
   assert.equal(command(comparing,'choose',{optionIndex:2}).ok,false);
   const keep=command(comparing,'choose',{optionIndex:0});
   assert.ok(keep.ok,keep.reason);
   const {luckyBatch,luckySpin,...retained}=roll(keep.game);
   assert.deepEqual(retained,JSON.parse(JSON.stringify(roll(next))));
   assert.equal(require('../perk-lucky-break').availableForPlayer(keep.game.state,'ninja'),false);
   assert.ok(require('../perk-lucky-break').availableForPlayer(keep.game.state,'aroma'));
   const d=next.undoFoundation.decisions.at(-1);
   assert.ok(require('../referee-resolution-undo').reason(keep.game,d));
 });
}
test('Lucky Break · the Route comparison starts with the finalized Screech encounter',()=>{
 const g=require('./screech-fixture').routeFixture('lucky-route');
 g.state.players[0].perks=['Lucky Break'];
 const done=settle(routeAct(g,'route-screech').game);
 const selected=routeAct(done,'route-screech-select',[2]);assert.ok(selected.ok,selected.error);
 const next=selected.game,actionId=next.state.v2.actionPhaseBySeriesId.Kanto.actions[0].actionId;
 const result=game=>game.state.v2.routeEncounterBySeriesId.Kanto.routes[0].encounterResults[0];
 const original=result(next).revisions.at(-1);
 const use=require('../route-roll-commands').execute(next,'owner',{command:'lucky-break',playerId:'ninja',actionId,
   requestId:'use',residentId:original.residentId,expectedVersion:next.version},'now');
 assert.ok(use.ok,use.error);
 assert.equal(result(use.game).luckyBreak.pending.original.residentId,original.residentId);
});

for(const empty of [false,true])test('Lucky Break · correcting Screech replaces the comparison baseline without redrawing the spare · prior empty list '+empty,()=>{
 const g=require('./screech-fixture').batchFixture('correction',undefined,undefined,'token-draft');
 g.members=[{userId:'other',role:'owner'}];g.state.players[0].perks=['Lucky Break'];
 if(empty)g.state.luckyBreakWheelUses=[];
 const done=settle(routeAct(g,'route-screech').game);
 const original=routeAct(done,'route-screech-select',[2]).game;
 const decision=original.undoFoundation.decisions.at(-1);
 const {execute}=require('../victory-road-roll-commands'),undo=require('../referee-resolution-undo');
 const spin=(game,name,actor='owner',rng=()=>.7)=>{
   const result=execute(game,actor,{command:name+'-batch-lucky',playerId:'ninja',rollId:game.victoryRoad.rolls[0].id,
     requestId:name+game.version,expectedVersion:game.version,spinStage:'token-draft'},'now',rng);
   assert.ok(result.ok,result.reason);return result.game;
 };
 const used=spin(original,'use');
 const pair=game=>Object.entries(game.postRollReplay).find(([key])=>key.includes('lucky-batch'))[1];
 assert.ok(undo.reason(used,decision));
 const restored=spin(used,'undo','other');
 assert.ok(!undo.reason(restored,decision),undo.reason(restored,decision));
 undo.reverse(restored,decision);
 restored.version++;
 const revised=routeAct(restored,'route-screech-select',[1]);assert.ok(revised.ok,revised.error);
 const again=spin(revised.game,'use','owner',()=>{throw Error('fresh spare');});
 assert.deepEqual(pair(again)[0],revised.game.victoryRoad.rolls[0].tokenDraft);
 assert.deepEqual(pair(again)[1],pair(used)[1]);
});

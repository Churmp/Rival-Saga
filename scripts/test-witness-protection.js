'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),W=require('../witness-protection');
function fixture(){return W.apply({series:'Kanto',gym:9,players:[{id:'a'},{id:'b'}],lingeringStatuses:[]},{id:'reward',playerId:'b'},'award').state;}
const F=require('./referee-response-fixture'),root=require('../referee-resolution-command'),effects=require('../token-control-effects');
function protect(g){g.state.seriesOrder=['Previous',g.state.series];g.state=W.apply({...g.state,series:'Previous',gym:9},{id:'protection',playerId:'b'},'award').state;g.state.series='Kanto';g.state.gym=1;return g;}
function gameFor(id){const g=protect(F.undeclaredFixture()),e=g.state.interactionEvents[0],c=g.state.tokenConsumptions[0];Object.assign(e.payload,{tokenId:id,tokenName:id,targetPokemonId:'abra',targetPlayerId:'b',choiceKind:'perks'});e.targetPlayerId='b';Object.assign(c,{tokenDefinitionId:id,tokenName:id});Object.assign(c.inventoryItem,{tokenDefinitionId:id,name:id});return g;}
function resolve(g){g=F.passAll(g);return root.apply(g,{requestId:'resolve',activityId:'root',promptId:'event:root',playerId:'a',expectedVersion:g.version},'now');}
for(const id of ['embargo','cold-wave','taunt','rebrand','infestation'])test(id+' rejects protected declarations and prevents stale resolution without using Guardian',()=>{
 const g=gameFor(id),e=g.state.interactionEvents[0],def=require('../token-effect-contract').definitionFor(id),before=structuredClone(g);
 const legal=require('../token-declaration-legality').validate(g.state,e,def,{targetPlayerId:'b',choiceKind:'perks'},g);assert.equal(legal.ok,false);assert.match(legal.reason,/Witness/);assert.deepEqual(g,before);
 const r=resolve(g);assert.equal(r.ok,true,r.error);assert.equal(r.resolution.result,'negated');assert.equal(W.active(r.game.state,'b').length,1);
 const saved=JSON.parse(JSON.stringify(r.game)),d=saved.undoFoundation.decisions.at(-1),u=require('../referee-resolution-undo');assert.equal(u.reason(saved,d),'');u.reverse(saved,d,{wholeUse:true});assert.equal(W.active(saved.state,'b').length,1);
});
test('Incinerate skips protected inventory while other targets resolve and undo normally',()=>{
 const g=gameFor('incinerate');g.state.players[1].inventory.push({id:'item',name:'Leftovers',type:'ITEM'});g.state.players[2].inventory.push({id:'tm',name:'Recover',type:'TM'});g.state.interactionEvents[0].payload.resourceSelections=[{playerId:'b',resourceId:'item'},{playerId:'c',resourceId:'tm'}];
 const r=resolve(g);assert.equal(r.ok,true,r.error);assert.ok(r.game.state.players[1].inventory.some(i=>i.id==='item'));assert.ok(!r.game.state.players[2].inventory.some(i=>i.id==='tm'));assert.equal(W.active(r.game.state,'b').length,1);
 const d=r.game.undoFoundation.decisions.at(-1),u=require('../referee-resolution-undo');assert.equal(u.reason(r.game,d),'');u.reverse(r.game,d,{wholeUse:true});assert.ok(r.game.state.players[2].inventory.some(i=>i.id==='tm'));
});
test('Steal and Revenge remain legal against the protected Trainer’s Pokemon',()=>{
 let r=resolve(gameFor('steal-token'));assert.equal(r.ok,true,r.error);assert.equal(r.game.state.pokemonRecords[0].trainerId,'a');
 r=resolve(protect(require('./revenge-test-fixture').fixture()));assert.equal(r.ok,true,r.error);assert.equal(r.resolution.resultData.releasedPokemonIds.length,2);
});
test('Witness Protection blocks existing Infestation resource theft without changing its encounter outcome',()=>{
 const g=protect(F.undeclaredFixture());g.state.lingeringStatuses.push({id:'hazard',type:'infestation',status:'active',actorPlayerId:'a',targetPlayerId:'b'});const api=require('../infestation-runtime');
 const r=api.trigger(g.state,{statusId:'hazard',playerId:'b',category:'money',resultId:'roll'},'now');assert.equal(r.encounterLost,true);assert.equal(r.status,'blocked');assert.equal(r.witnessBlocked,true);assert.equal(r.safeguardBlocked,false);
 const before=structuredClone(g.state.players);api.settle(g.state,{statusId:'hazard',playerId:'a',resultId:'roll'},'later');assert.deepEqual(g.state.players,before);
});
test('Smokescreen cannot redirect a Trainer-targeted root onto Witness Protection',()=>{
 const g=gameFor('embargo');g.state.lingeringStatuses[0].targetPlayerId='c';const e=g.state.interactionEvents[0];Object.assign(e.payload,{targetType:'player',targetScope:'singlePlayer'});
 const r=require('../referee-smokescreen').plan(g,e,{playerId:'b',respondingToPromptId:'event:root',smokescreenWheelResultPlayerId:'c'},'',true);
 assert.equal(r.noLegalCorrespondingTarget,true);assert.equal(W.active(g.state,'c').length,1);
});
test('Witness Protection starts next Gym, carries across Series, and ends after two Gyms',()=>{
  const s=fixture();assert.equal(W.active(s,'b').length,0);s.series='Johto';
  for(const gym of [1,2]){s.gym=gym;assert.equal(W.active(s,'b').length,1);}
  s.gym=3;assert.equal(W.active(s,'b').length,0);
});
test('Trainer targeting is rejected repeatedly without consuming protection; Pokemon and voluntary effects remain legal',()=>{
  const s=fixture();s.series='Johto';s.gym=1;const before=structuredClone(s),input={actorPlayerId:'a',targetPlayerId:'b',negative:true,targetScope:'singlePlayer'};
  for(let i=0;i<3;i++)assert.match(W.reason(s,input),/Witness Protection/);
  assert.equal(W.reason(s,{...input,targetScope:'rosterInstance'}),'');
  assert.equal(W.reason(s,{...input,actorPlayerId:'b'}),'');
  assert.equal(W.reason(s,{...input,negative:false}),'');assert.deepEqual(s,before);
});
test('Reward instances retain separate sources and expiry; client replacement is rejected',()=>{
  let s=fixture();s.series='Johto';s.gym=1;s=W.apply(s,{id:'second',playerId:'b'},'later').state;
  const forged=structuredClone(s);forged.lingeringStatuses[0].gym=1;assert.ok(W.snapshotConflict({state:s},forged));
  s.gym=2;assert.equal(W.active(s,'b').length,2);s.gym=3;assert.equal(W.active(s,'b').length,1);
  assert.throws(()=>W.apply(s,{id:'second',playerId:'b'},'retry'),/already/);
});

test('Witness Protection reward source claims, retries, reloads and rejects undo after usage',()=>{
 const L=require('../victory-road-ledger'),R=require('../victory-road-rewards');let g={version:1,members:[{userId:'host',role:'owner'}],state:{series:'Kanto',gym:2,players:[{id:'a',siteUserId:'alice',name:'A',inventory:[]}],pokemonRecords:[],lingeringStatuses:[],phaseState:{'Kanto:G2':{currentPhase:'battle-results',flowState:'victoryRoad'}},gymResults:[{id:'result',key:'Kanto:G2',finalizedAt:'now',placements:[{playerId:'a',rank:1}]}]}};
 const values=[.8,.99],start=L.start(g,{playerId:'a',expectedVersion:1,requestId:'start'},{now:'now',random:()=>values.shift()});g.victoryRoad=start.ledger;const select=L.select(g,{playerId:'a',rollId:start.roll.id,expectedVersion:1,requestId:'select'},{now:'now',eligibility:()=>true,random:()=>.99});g.victoryRoad=select.ledger;assert.equal(select.roll.sliceId,'witness-protection');g.victoryRoad.rolls[0].sliceAcceptedAt='now';
 const c={command:'claim',playerId:'a',rollId:start.roll.id,requestId:'claim',expectedVersion:1};const r=R.execute(g,'alice',c,'now');assert.equal(r.ok,true,r.reason);assert.equal(R.execute(r.game,'alice',c).duplicate,true);const saved=JSON.parse(JSON.stringify(r.game));assert.equal(saved.state.lingeringStatuses[0].durationGyms,3);
 const undo={...c,command:'undo-reward',requestId:'undo',expectedVersion:saved.version};assert.equal(R.execute(saved,'host',undo).ok,true);saved.state.lingeringStatuses[0].gym=99;assert.equal(R.execute(saved,'host',undo).ok,false);
});

const timing=require('../provisional-declaration-runtime'),runtime=require('../temporary-action-runtime');
test('Repo Office rejects all protected inventory categories atomically; Swap Meet still exchanges Pokemon',()=>{
 for(const type of ['TOKEN','ITEM','TM']){
  const g=swapFixture('repo-office');g.state.players.push({id:'b',name:'B',inventory:[{id:'resource',name:type==='TOKEN'?'Reroll Token':type==='ITEM'?'Leftovers':'Recover',type,price:5000}]});g.state=W.apply({...g.state,gym:2},{id:'witness',playerId:'b'},'award').state;g.state.gym=3;
  assert.equal(require('../temporary-action-options').repoOptions(g.state,'a').length,0);const before=structuredClone(g),r=require('../temporary-action-commands').execute(g,'actor',{...command(g),ownerId:'b',inventoryId:'resource'},'now');assert.equal(r.ok,false);assert.deepEqual(g,before);
 }
 const g=swapFixture('swap-meet');g.state.players.push({id:'b',name:'B',inventory:[]});g.state.pokemonRecords=[{id:'own',name:'Pikachu',trainerId:'a',status:'Active',rosterType:'Active'},{id:'rival',name:'Abra',trainerId:'b',status:'Active',rosterType:'Active'}];g.state=W.apply({...g.state,gym:2},{id:'witness',playerId:'b'},'award').state;g.state.gym=3;
 const r=require('../temporary-action-commands').execute(g,'actor',{...command(g),pokemonId:'own',targetPokemonId:'rival'},'now');assert.equal(r.ok,true,r.error);assert.equal(r.game.state.pokemonRecords[0].trainerId,'b');assert.equal(r.game.state.pokemonRecords[1].trainerId,'a');
});
test('Graveyard cannot spend Destroy Value to destroy or steal protected Tokens',()=>{
 for(const robbery of [0,1]){
  const g={version:1,members:[{userId:'actor',role:'player'}],state:{series:'Kanto',gym:3,currentPhase:'action',players:[{id:'a',siteUserId:'actor',inventory:[]},{id:'b',inventory:[{id:'token',name:'Reroll Token',type:'TOKEN',tokenValue:1500}]}],phaseState:{},log:[],actionServiceSessions:[]}};
  timing.actionGymState(g.state,{create:true}).turnOrderPlayerIds=['a'];timing.reserveDestination(g.state,{playerId:'a',locationId:'graveyard',serviceId:'graveyard-visit',actionNumber:1,requestId:'reserve'},'now');const api=require('../graveyard-commands'),started=api.execute(g,'actor',{command:'start',playerId:'a',requestId:'start',expectedVersion:g.version},'now');assert.equal(started.ok,true,started.error);const game=started.game;Object.assign(game.state.actionServiceSessions[0],{sacrificeLocked:true,destroyValue:6000,robberyRemaining:robbery});game.state=W.apply({...game.state,gym:2},{id:'witness',playerId:'b'},'award').state;game.state.gym=3;
  const before=structuredClone(game),r=api.execute(game,'actor',{command:'remove-token',playerId:'a',ownerId:'b',tokenId:'token',requestId:'remove',expectedVersion:game.version},'now');assert.equal(r.ok,false);assert.match(r.error,/Witness/);assert.deepEqual(game,before);
 }
});
test('Actual Series finalization carries Witness Protection with correct remaining duration',()=>{
 let g=require('./series-transition-fixture')();g.state=W.apply(g.state,{id:'carry',playerId:'a'},'award').state;
 const r=require('../series-transition-commands').execute(g,'host',{command:'finalize-series',nextSeries:'Hoenn',requestId:'carry',expectedVersion:g.version},'later');assert.equal(r.ok,true,r.error);
 for(const gym of [1,2]){r.game.state.gym=gym;assert.equal(W.active(r.game.state,'a').length,1);}r.game.state.gym=3;assert.equal(W.active(r.game.state,'a').length,0);
});
function swapFixture(type = 'black-market') {
  const game = {id:'temp',version:1,members:[{userId:'host',role:'owner'},{userId:'actor',role:'player'}],state:{series:'Kanto',gym:3,phaseState:{phase:'action'},players:[{id:'a',name:'A',siteUserId:'actor',balance:10000,inventory:[]}],log:[],globalPokemonRules:{mew:{name:'Mew',status:'Banned'}}}};
  const s = game.state; s.currentPhase = 'action';
  const gym = timing.actionGymState(s,{create:true});
  gym.turnOrderPlayerIds = ['a']; gym.destinationCommit = {id:'reserve',playerId:'a',status:timing.DESTINATION_STATES.ACCEPTED,locationId:type,serviceId:type+'-visit',actionNumber:1};
  runtime.grant(s,{id:'grant',playerId:'a',type,sourceId:'reward',startsAtGym:3,now:'now'});
  return game;
}
const command = (g,speciesName='') => ({command:'visit',playerId:'a',grantId:'grant',speciesName,requestId:'request',expectedVersion:g.version});



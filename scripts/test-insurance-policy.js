'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const I=require('../insurance-policy'),F=require('./referee-response-fixture'),root=require('../referee-resolution-command'),choice=require('../insurance-choice');
function insure(g,playerId='b',count=1){g.state.seriesOrder=['Previous',g.state.series];for(let i=0;i<count;i++){const source={...g.state,series:'Previous',gym:9};const effect=I.apply(source,{id:'policy-'+i,playerId},'award').effect;(g.state.lingeringStatuses||=[]).push(effect);}return g;}
function resolve(g){g=F.passAll(g);return root.apply(g,{requestId:'resolve',activityId:'root',promptId:'event:root',playerId:'a',expectedVersion:g.version},'now');}
function revenge(count=1){const g=insure(require('./revenge-test-fixture').fixture(),'b',count);g.state.players.find(p=>p.id==='b').siteUserId='bob';return g;}
function cmd(g,ids=['b-revenge-1']){return {playerId:'b',activityId:'root',pokemonIds:ids,expectedVersion:g.version,requestId:'choose'};}
test('Revenge pauses without mutations, owner selects one, retry/reload and undo restore policy and exact resources',()=>{
 const initial=revenge(),r=resolve(initial);assert.equal(r.ok,true,r.error);assert.equal(r.resolution.result,'insuranceChoice');
 assert.equal(r.game.state.pokemonRecords.filter(p=>p.status==='Released').length,0);assert.equal(I.available(r.game.state,'b').length,1);
 const saved=JSON.parse(JSON.stringify(r.game)),c=cmd(saved);
 assert.equal(choice.execute(saved,'alice',c).ok,false);assert.equal(choice.execute(saved,'bob',{...c,pokemonIds:['b-revenge-2']}).ok,false);
 const result=choice.execute(saved,'bob',c,'later');assert.equal(result.ok,true,result.error);
 assert.deepEqual(result.resolution.resultData.releasedPokemonIds,['b-revenge-0']);assert.deepEqual(result.resolution.resultData.destroyedInventoryIds,['b-item-0']);assert.equal(I.available(result.game.state,'b').length,0);
 assert.equal(choice.execute(JSON.parse(JSON.stringify(result.game)),'bob',c).duplicate,true);
 const undo=require('../referee-resolution-undo'),d=result.game.undoFoundation.decisions.at(-1);assert.equal(undo.reason(result.game,d),'');undo.reverse(result.game,d,{wholeUse:true});assert.equal(I.available(result.game.state,'b').length,1);assert.equal(result.game.state.pokemonRecords.filter(p=>p.status==='Released').length,0);
});
test('Owner allocates two policies to both Revenge losses; a single loss consumes only one',()=>{
 const offered=resolve(revenge(2));const r=choice.execute(offered.game,'bob',cmd(offered.game,['b-revenge-0','b-revenge-1']));assert.equal(r.ok,true,r.error);assert.equal(r.resolution.result,'negated');assert.equal(I.available(r.game.state,'b').length,0);assert.equal(r.game.state.pokemonRecords.filter(p=>p.status==='Released').length,0);
 const g=revenge(2);I.prevent(g.state,{actorPlayerId:'a',pokemonIds:['b-revenge-0'],choices:{b:['b-revenge-0']},sourceId:'loss',now:'now'});assert.equal(I.available(g.state,'b').length,1);
});
test('Insurance on the second recipient leaves Substitute to protect the first',()=>{
 const g=revenge();require('../token-control-effects').resolveSubstitutePlacement(g.state,{targetPokemonId:'b-revenge-0',targetPokemonIds:['b-revenge-0']},{series:'Kanto',gym:1,makeId:()=> 'sub'});
 const offered=resolve(g),r=choice.execute(offered.game,'bob',cmd(offered.game));assert.equal(r.ok,true,r.error);assert.equal(r.resolution.result,'negated');assert.equal(I.available(r.game.state,'b').length,0);assert.equal(r.game.state.lingeringStatuses.find(s=>s.id==='sub').status,'consumed');
});
test('Steal consumes exactly one prevention, preserves ownership, retries and undoes',()=>{
 const g=insure(F.undeclaredFixture()),e=g.state.interactionEvents[0],token='steal-token';Object.assign(e.payload,{tokenId:token,targetPokemonId:'abra',targetPlayerId:'b',speciesName:'Abra'});g.state.tokenConsumptions[0].tokenDefinitionId=token;g.state.tokenConsumptions[0].inventoryItem.tokenDefinitionId=token;
 g.state.players[1].siteUserId='bob';const offered=resolve(g),c=cmd(offered.game,['abra']),r=choice.execute(offered.game,'bob',c);assert.equal(r.ok,true,r.error);assert.equal(r.resolution.result,'negated');assert.equal(r.game.state.pokemonRecords[0].trainerId,'b');assert.equal(I.available(r.game.state,'b').length,0);assert.equal(choice.execute(r.game,'bob',c).duplicate,true);
 const undo=require('../referee-resolution-undo'),d=r.game.undoFoundation.decisions.at(-1);assert.equal(undo.reason(r.game,d),'');undo.reverse(r.game,d,{wholeUse:true});assert.equal(I.available(r.game.state,'b').length,1);
});
test('Independent Gym counters, next-three-Gym duration, voluntary losses and snapshot authority',()=>{
 const g=revenge(2);const loss={actorPlayerId:'a',pokemonIds:['b-revenge-0'],choices:{b:['b-revenge-0']},sourceId:'one',now:'now'};
 assert.deepEqual(I.prevent(g.state,{...loss,actorPlayerId:'b'}).protectedIds,[]);
 for(let gym=1;gym<=3;gym++){g.state.gym=gym;assert.equal(I.available(g.state,'b').length,2);I.prevent(g.state,loss);I.prevent(g.state,{...loss,sourceId:'two'});assert.equal(I.available(g.state,'b').length,0);assert.deepEqual(I.prevent(g.state,loss).protectedIds,[]);}
 g.state.gym=4;assert.equal(I.available(g.state,'b').length,0);const forged=structuredClone(g.state);forged.lingeringStatuses.pop();assert.ok(I.snapshotConflict(g,forged));
});
test('Insurance reward source claims, retries, reloads and rejects undo after usage',()=>{
 const L=require('../victory-road-ledger'),R=require('../victory-road-rewards');let g={version:1,members:[{userId:'host',role:'owner'}],state:{series:'Kanto',gym:2,players:[{id:'a',siteUserId:'alice',name:'A',inventory:[]}],pokemonRecords:[],lingeringStatuses:[],phaseState:{'Kanto:G2':{currentPhase:'battle-results',flowState:'victoryRoad'}},gymResults:[{id:'result',key:'Kanto:G2',finalizedAt:'now',placements:[{playerId:'a',rank:1}]}]}};
 const values=[.8,.99],start=L.start(g,{playerId:'a',expectedVersion:1,requestId:'start'},{now:'now',random:()=>values.shift()});g.victoryRoad=start.ledger;const select=L.select(g,{playerId:'a',rollId:start.roll.id,expectedVersion:1,requestId:'select'},{now:'now',eligibility:()=>true,random:()=>.15});g.victoryRoad=select.ledger;assert.equal(select.roll.sliceId,'insurance-policy');g.victoryRoad.rolls[0].sliceAcceptedAt='now';
 const c={command:'claim',playerId:'a',rollId:start.roll.id,requestId:'claim',expectedVersion:1};const r=R.execute(g,'alice',c,'now');assert.equal(r.ok,true,r.reason);assert.equal(R.execute(r.game,'alice',c).duplicate,true);const saved=JSON.parse(JSON.stringify(r.game));assert.equal(saved.state.lingeringStatuses[0].durationGyms,4);
 const undo={...c,command:'undo-reward',requestId:'undo',expectedVersion:saved.version};assert.equal(R.execute(saved,'host',undo).ok,true);saved.state.lingeringStatuses[0].payload.uses.x={sourceId:'later'};assert.equal(R.execute(saved,'host',undo).ok,false);
});
module.exports={insure,revenge};

test('Pending choices and policy usage resist client snapshots; authoritative undo may restore usage only',()=>{
 const g=resolve(revenge()).game,forged=structuredClone(g.state);
 forged.interactionEvents[0].payload.insuranceChoices={b:['b-revenge-0']};
 assert.ok(require('../referee-save-guard').snapshotConflict(g,forged));
 const chosen=choice.execute(g,'bob',cmd(g),'later').game,restored=structuredClone(chosen.state);
 restored.lingeringStatuses.find(s=>s.type==='victory-road-insurance-policy').payload.uses={};
 assert.ok(I.snapshotConflict(chosen,restored));assert.equal(I.snapshotConflict(chosen,restored,{allowInsuranceUsageUndo:true}),'');
 restored.lingeringStatuses.find(s=>s.type==='victory-road-insurance-policy').durationGyms=99;
 assert.ok(I.snapshotConflict(chosen,restored,{allowInsuranceUsageUndo:true}));
});

test('Distinct policies retain individual expiry and the earliest-expiring policy covers a single loss',()=>{
 const g=revenge();g.state.seriesOrder=['Kanto','Johto'];g.state.series='Kanto';g.state.gym=5;
 const old=I.apply({...g.state,gym:2},{id:'older',playerId:'b'},'old').effect;
 const recent=I.apply({...g.state,gym:4},{id:'recent',playerId:'b'},'recent').effect;g.state.lingeringStatuses=[recent,old];
 const r=I.prevent(g.state,{actorPlayerId:'a',pokemonIds:['b-revenge-0'],choices:{b:['b-revenge-0']},sourceId:'loss',now:'now'});assert.deepEqual(r.policyIds,[old.id]);
 assert.deepEqual(recent.payload.uses,{});g.state.gym=6;assert.deepEqual(I.available(g.state,'b').map(s=>s.id),[recent.id]);g.state.gym=8;assert.equal(I.available(g.state,'b').length,0);
});

const runtime=require('../temporary-action-runtime'),timing=require('../provisional-declaration-runtime');
function swapFixture(type = 'black-market') {
  const game = {id:'temp',version:1,members:[{userId:'host',role:'owner'},{userId:'actor',role:'player'}],state:{series:'Kanto',gym:3,phaseState:{phase:'action'},players:[{id:'a',name:'A',siteUserId:'actor',balance:10000,inventory:[]}],log:[],globalPokemonRules:{mew:{name:'Mew',status:'Banned'}}}};
  const s = game.state; s.currentPhase = 'action';
  const gym = timing.actionGymState(s,{create:true});
  gym.turnOrderPlayerIds = ['a']; gym.destinationCommit = {id:'reserve',playerId:'a',status:timing.DESTINATION_STATES.ACCEPTED,locationId:type,serviceId:type+'-visit',actionNumber:1};
  runtime.grant(s,{id:'grant',playerId:'a',type,sourceId:'reward',startsAtGym:3,now:'now'});
  return game;
}
const command = (g,speciesName='') => ({command:'visit',playerId:'a',grantId:'grant',speciesName,requestId:'request',expectedVersion:g.version});


test('Swap Meet prevention is atomic, retains costs, persists and undoes once',()=>{
 const g=swapFixture('swap-meet');g.state.players.push({id:'b',name:'B',siteUserId:'bob',inventory:[]});g.state.pokemonRecords=[{id:'own',name:'Pikachu',trainerId:'a',status:'Active',rosterType:'Active'},{id:'rival',name:'Abra',trainerId:'b',status:'Active',rosterType:'Active'}];
 g.state.lingeringStatuses=[I.apply({...g.state,gym:2},{id:'swap-policy',playerId:'b'},'award').effect];
 const c={...command(g),pokemonId:'own',targetPokemonId:'rival'},commands=require('../temporary-action-commands');const r=commands.execute(g,'actor',c,'now',{random:()=>.9});assert.equal(r.ok,true,r.error);r.game=require('./choose-defensive-resource')(r.game);assert.deepEqual(r.game.state.pokemonRecords,g.state.pokemonRecords);assert.equal(r.game.state.players[0].balance,6000);assert.equal(I.available(r.game.state,'b').length,0);assert.equal(commands.execute(r.game,'actor',c,'retry').duplicate,true);
 const saved=JSON.parse(JSON.stringify(r.game)),d=saved.undoFoundation.decisions.at(-1);const u=require('../undo-commands').execute(saved,'host',{command:'undo',decisionId:d.id,requestId:'undo-swap',expectedVersion:saved.version},'undo');assert.equal(u.ok,true,u.error);assert.equal(I.available(u.game.state,'b').length,1);assert.equal(u.game.state.players[0].balance,10000);
});
test('Insurance survives actual Series finalization and expires after the next three Gyms',()=>{
 let g=require('./series-transition-fixture')();g.state=I.apply(g.state,{id:'carry',playerId:'a'},'award').state;const r=require('../series-transition-commands').execute(g,'host',{command:'finalize-series',nextSeries:'Hoenn',requestId:'carry',expectedVersion:g.version},'later');assert.equal(r.ok,true,r.error);for(const gym of [1,2,3]){r.game.state.gym=gym;assert.equal(I.available(r.game.state,'a').length,1);}r.game.state.gym=4;assert.equal(I.available(r.game.state,'a').length,0);
});

const purge=require('../referee-purge');
function purgeFixture(){
 const game=require('./referee-response-fixture').undeclaredFixture(),event=game.state.interactionEvents[0],spent=game.state.tokenConsumptions[0];
 game.state.phaseState={'Kanto:G1':{currentPhase:'battle',battlePhase:{substep:'sabotage'}}};
 Object.assign(event.payload,{tokenId:'purge-curse',effectContractId:'purge-curse',tokenName:'Purge Curse',responsesAllowed:false,targetPokemonId:'',speciesName:'',targetPlayerId:'',targetType:'table',targetScope:'tableWide'});
 Object.assign(spent,{tokenDefinitionId:'purge-curse',tokenName:'Purge Curse'});Object.assign(spent.inventoryItem,{tokenDefinitionId:'purge-curse',name:'Purge Curse'});
 game.refereeDeclarationReceipts={root:{identity:JSON.stringify(['root',spent.id,'a'])}};
 return game;
}
function declare(game=purgeFixture()) {return require('../referee-auto-resolution').advance(game,'root','2026-11-17T20:00:00Z');}
function purgeCompleted(){
 const declared=declare();assert.equal(declared.waiting,'',declared.error);const g=declared.game;
 // Reuse only the purgeCompleted team purgeFixture, then retain the actual Purge receipt.
 require('./revenge-test-fixture').prepare(g,'a','b');
 g.state.phaseState['Kanto:G1']={currentPhase:'battle-results'};
 return g;
}

test('Purge bypasses Insurance without consuming it',()=>{const g=insure(purgeCompleted());const before=structuredClone(g.state.lingeringStatuses.find(s=>s.type==='victory-road-insurance-policy'));purge.settle(g,{},'now');assert.equal(g.state.pokemonRecords.filter(p=>p.trainerId==='b'&&p.status==='Released').length,6);assert.deepEqual(g.state.lingeringStatuses.find(s=>s.id===before.id),before);});

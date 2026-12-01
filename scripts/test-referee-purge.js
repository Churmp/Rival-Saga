'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const purge=require('../referee-purge');
function fixture(){
 const game=require('./referee-response-fixture').undeclaredFixture(),event=game.state.interactionEvents[0],spent=game.state.tokenConsumptions[0];
 game.state.phaseState={'Kanto:G1':{currentPhase:'battle',battlePhase:{substep:'sabotage'}}};
 Object.assign(event.payload,{tokenId:'purge-curse',effectContractId:'purge-curse',tokenName:'Purge Curse',responsesAllowed:false,targetPokemonId:'',speciesName:'',targetPlayerId:'',targetType:'table',targetScope:'tableWide'});
 Object.assign(spent,{tokenDefinitionId:'purge-curse',tokenName:'Purge Curse'});Object.assign(spent.inventoryItem,{tokenDefinitionId:'purge-curse',name:'Purge Curse'});
 game.refereeDeclarationReceipts={root:{identity:JSON.stringify(['root',spent.id,'a'])}};
 return game;
}
function declare(game=fixture()) {return require('../referee-auto-resolution').advance(game,'root','2026-11-17T20:00:00Z');}
function completed(){
 const declared=declare();assert.equal(declared.waiting,'',declared.error);const g=declared.game;
 // Reuse only the completed team fixture, then retain the actual Purge receipt.
 require('./revenge-test-fixture').prepare(g,'a','b');
 g.state.phaseState['Kanto:G1']={currentPhase:'battle-results'};
 return g;
}
test('Purge confirms without response priority and remains Sabotage-only',()=>{
 const g=fixture(),result=declare(g);assert.equal(result.waiting,'',result.error);assert.equal(result.game.state.interactionEvents[0].resolution,'resolved');assert.equal(result.game.state.lingeringStatuses.filter(s=>s.type==='curse-purge').length,1);assert.equal(result.game.state.interactionEvents[0].responses.length,0);
 const illegal=fixture();illegal.state.phaseState['Kanto:G1'].battlePhase.substep='teamPreview';assert.equal(declare(illegal).waiting,'attention');assert.equal(illegal.state.lingeringStatuses.some(s=>s.type==='curse-purge'),false);
 for(const id of ['immunity','teleport','counterspell','smokescreen']){const game=fixture();game.state.players[1].inventory.push({id:'response',name:id,type:'TOKEN',tokenDefinitionId:id});assert.equal(require('../referee-response-command').apply(game,{requestId:id,activityId:'root',promptId:'event:root',playerId:'b',inventoryRecordId:'response',expectedVersion:game.version}).ok,false);}
});
test('Purge releases all actual participants, including its user and rentals, without spending protections or destroying Items',()=>{
 const g=completed();g.state.pokemonRecords.push({id:'unbrought',trainerId:'a',name:'Abra',status:'Active',rosterType:'Active'});
 const rented=g.state.pokemonRecords.find(p=>p.id==='b-revenge-0');g.state.pokemonRecords=g.state.pokemonRecords.filter(p=>p!==rented);g.state.actionServiceSessions=[{id:'rental',locationId:'ranger-base',series:'Kanto',gym:1,rental:{pokemon:rented}}];
 require('../token-control-effects').resolveSubstitutePlacement(g.state,{targetPokemonId:'a-revenge-0',targetPokemonIds:['a-revenge-0']},{series:'Kanto',gym:1,makeId:()=> 'shield'});
 const inventories=structuredClone(g.state.players.map(p=>p.inventory)),patch={};const entries=purge.settle(g,patch,'now');assert.equal(entries.length,1);
 assert.equal(g.state.pokemonRecords.filter(p=>p.unrecoverable).length,17);assert.equal(rented.unrecoverable,true);assert.equal(require('../team-rule-context').rentals(g.state).length,0);
 assert.equal(g.state.pokemonRecords.find(p=>p.id==='unbrought').status,'Active');assert.equal(g.state.lingeringStatuses.find(s=>s.id==='shield').status,'active');assert.deepEqual(g.state.players.map(p=>p.inventory),inventories);
 const saved=JSON.parse(JSON.stringify(g)),before=structuredClone(saved);assert.deepEqual(purge.settle(saved,{},'retry'),[]);assert.deepEqual(saved,before);
});
test('incomplete or missing participant history fails atomically, while payout remains a prerequisite',()=>{
 for(const change of [g=>g.state.battleRecords.pop(),g=>g.state.pokemonRecords.pop(),g=>g.refereeResolutionReceipts={},g=>g.battlePreparationReceipts=[]]){const g=completed();change(g);const before=structuredClone(g);assert.throws(()=>purge.settle(g,{},'now'));assert.deepEqual(g,before);}
 const g=completed();g.state.gymResults=[];assert.deepEqual(purge.settle(g,{},'now'),[]);g.state.phaseState['Kanto:G1'].currentPhase='shop';assert.throws(()=>purge.settle(g,{},'now'),/payout/);
});
test('Purge boundary host undo restores payout, rosters and prior history and blocks later dependencies',()=>{
 const g=completed(),before=structuredClone(g);before.state.phaseState['Kanto:G1'].currentPhase='battle';before.state.gymResults=[];before.state.players[0].balance=2000;
 g.state.players[0].balance=7000;const entry=purge.settle(g,{},'now')[0],decision=purge.capture(before,g,entry);assert.equal(purge.reason(g,decision),'');
 const changed=structuredClone(g);changed.state.players[0].balance++;assert.ok(purge.reason(changed,decision));purge.reverse(g,decision,'undo');assert.deepEqual(g.state.pokemonRecords,before.state.pokemonRecords);assert.equal(g.state.players[0].balance,2000);assert.equal(g.state.phaseState['Kanto:G1'].currentPhase,'battle');assert.deepEqual(g.state.gymResults,[]);
});
test('Purge snapshot authority rejects restoration and removal of the unrecoverable marker',()=>{
 const g=completed();purge.settle(g,{},'now');const guard=require('../referee-save-guard').snapshotConflict;
 assert.equal(guard(g,structuredClone(g.state)),'');
 for(const change of [s=>s.pokemonRecords[0].unrecoverable=false,s=>s.pokemonRecords[0].status='Active',s=>s.pokemonRecords[0].releaseReason='normal']){const s=structuredClone(g.state);change(s);assert.ok(guard(g,s));}
});
test('Purge binds completed history and lifecycle delivery applies atomically without losing prior history',()=>{
 const g=completed(),before=structuredClone(g.state),patch={};purge.settle(g,patch,'now');
 assert.equal(require('../referee-lifecycle').merge(before,patch),true);assert.deepEqual(before.pokemonRecords,g.state.pokemonRecords);assert.deepEqual(before.lingeringStatuses,g.state.lingeringStatuses);
 g.latestCompletedBattleTargets=require('../completed-battle-targets').completionCandidate(g,'Kanto',1).source;
 const corrected=structuredClone(g.state);corrected.battleRecords[0].id='changed-result';assert.equal(require('../completed-battle-targets').prepareSnapshot(g,corrected).ok,false);
});
test('Purge settlement undo is host-only, retry-safe, and never refunds the declaration Token',()=>{
 const g=completed(),before=structuredClone(g);before.state.phaseState['Kanto:G1'].currentPhase='battle';before.state.gymResults=[];
 g.members=[{userId:'host',role:'owner'},{userId:'player',role:'player'}];g.state.players[0].siteUserId='player';before.members=g.members;before.state.players[0].siteUserId='player';
 const entry=purge.settle(g,{},'now')[0],decision=purge.capture(before,g,entry);g.undoFoundation.decisions.push(decision);
 const command={command:'undo',decisionId:decision.id,requestId:'undo-purge',expectedVersion:g.version},api=require('../undo-commands');
 assert.equal(api.execute(g,'player',command).status,403);const result=api.execute(g,'host',command);assert.equal(result.ok,true,result.error);assert.equal(result.game.state.tokenConsumptions[0].status,'consumed');assert.equal(api.execute(result.game,'host',command).duplicate,true);
});
module.exports={fixture,completed};

test('receipt-backed Purge blocks an otherwise legal Parting Shot at Preview without spending either source',()=>{
 const game=declare().game,key='Kanto:G1';
 game.state.phaseState[key]={currentPhase:'battle',battlePhase:{substep:'teamPreview'}};
 game.serverLockedTeams={[key]:['a']};
 game.state.pokemonRecords.push({id:'swap-out',trainerId:'a',name:'Gible',status:'Active',rosterType:'Active'},{id:'swap-in',trainerId:'a',name:'Gible',status:'Active',rosterType:'Active'});
 game.state.battleTeams={[key]:{a:{locked:true,lockedSlots:[{pokemonRecordId:'swap-out',assignedBadgePoints:1}]}}};
 const input={playerId:'a',outgoingPokemonId:'swap-out',incomingPokemonId:'swap-in'},api=require('../parting-shot-authority'),before=structuredClone(game);
 assert.match(api.selection(game,input).reason,/Purge/);assert.deepEqual(game,before);
 const withoutPurge=structuredClone(game);withoutPurge.state.lingeringStatuses=[];
 assert.equal(api.selection(withoutPurge,input).ok,true);
});

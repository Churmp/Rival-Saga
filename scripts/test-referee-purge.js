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
 g.state.players.find(p=>p.id==='a').perks=['Backup Save','Herbalist'];
 g.state.lingeringStatuses.push({id:'doll',type:'substitute-doll',status:'active',series:'Kanto',gym:1,targetPokemonId:'a-revenge-0',targetPlayerId:'a'});
 const rented=g.state.pokemonRecords.find(p=>p.id==='b-revenge-0');g.state.pokemonRecords=g.state.pokemonRecords.filter(p=>p!==rented);g.state.actionServiceSessions=[{id:'rental',locationId:'ranger-base',series:'Kanto',gym:1,rental:{pokemon:rented}}];
 require('../token-control-effects').resolveSubstitutePlacement(g.state,{targetPokemonId:'a-revenge-0',targetPokemonIds:['a-revenge-0']},{series:'Kanto',gym:1,makeId:()=> 'shield'});
 const inventories=structuredClone(g.state.players.map(p=>p.inventory)),patch={};const entries=purge.settle(g,patch,'now');assert.equal(entries.length,1);
 assert.equal(g.state.effectOperations?.some(op=>op.operationType==='backupSave')||false,false);
 assert.equal(g.state.pokemonRecords.filter(p=>p.unrecoverable).length,17);assert.equal(rented.unrecoverable,true);assert.equal(require('../team-rule-context').rentals(g.state).length,0);
 assert.equal(g.state.pokemonRecords.find(p=>p.id==='unbrought').status,'Active');assert.equal(g.state.lingeringStatuses.find(s=>s.id==='shield').status,'active');assert.equal(g.state.lingeringStatuses.find(s=>s.id==='doll').status,'active');assert.deepEqual(g.state.players.map(p=>p.inventory),inventories);
 const saved=JSON.parse(JSON.stringify(g)),before=structuredClone(saved);assert.deepEqual(purge.settle(saved,{},'retry'),[]);assert.deepEqual(saved,before);
});
test('incomplete or missing participant history fails atomically, while payout remains a prerequisite',()=>{
 for(const change of [g=>g.state.battleRecords.pop(),g=>g.state.pokemonRecords.pop(),g=>g.refereeResolutionReceipts={},g=>g.battlePreparationReceipts=[]]){const g=completed();change(g);const before=structuredClone(g);assert.throws(()=>purge.settle(g,{},'now'));assert.deepEqual(g,before);}
 const g=completed();g.state.gymResults=[];assert.deepEqual(purge.settle(g,{},'now'),[]);g.state.phaseState['Kanto:G1'].currentPhase='shop';assert.throws(()=>purge.settle(g,{},'now'),/payout/);
});
test('An opposing Purge ends the link on actual release and host correction restores it',()=>{
 const g=completed(),s=g.state;
 s.players.find(p=>p.id==='b').perks=['Call Of The Goated'];
 s.perkSystem={assignments:[{id:'link',playerId:'b',status:'active',perkId:'call-of-the-goated',linkedPokemonId:'b-revenge-0'}]};
 const before=structuredClone(g),patch={},entry=purge.settle(g,patch,'now')[0];
 const client=structuredClone(before.state);
 for(let i=0;i<2;i++)assert.equal(require('../referee-lifecycle').merge(client,patch),true);
 assert.deepEqual(client.perkSystem,s.perkSystem);
 assert.deepEqual(client.pokemonRecords,s.pokemonRecords);
 assert.equal(s.perkSystem.assignments[0].status,'removed');
 assert.equal(s.pokemonRecords.find(p=>p.id==='b-revenge-0').status,'Removed');
 const decision=purge.capture(before,g,entry);
 assert.equal(purge.reason(g,decision),'');
 purge.reverse(g,decision,'undo');
 assert.deepEqual(g.state.perkSystem,before.state.perkSystem);
 assert.deepEqual(g.state.pokemonRecords,before.state.pokemonRecords);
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
test('Rival Infamy follows actual Purge releases through standalone delivery, retry and correction',()=>{
 const game=require('./rival-infamy-fixture')(completed()),before=structuredClone(game),patch={};
 const entry=purge.settle(game,patch,'now')[0],client=structuredClone(before.state);
 assert.ok(require('../referee-lifecycle').merge(client,patch));
 assert.deepEqual(client.classStateByPlayerId,game.state.classStateByPlayerId);
 assert.equal(client.classStateByPlayerId.a.infamy.current,2);
 assert.deepEqual(purge.settle(game,{},'retry'),[]);
 const saved=JSON.parse(JSON.stringify(game)),d=purge.capture(before,saved,entry);
 assert.equal(purge.reason(saved,d),'');
 purge.reverse(saved,d,'later');
 assert.deepEqual(saved.state.classStateByPlayerId,before.state.classStateByPlayerId);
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

function richPurge(g){for(const p of g.state.players){p.balance=2000;p.trainerClass='Rich Kid';p.trainerClassInstanceId='rich-'+p.id;(g.state.classStateByPlayerId||={})[p.id]={className:'Rich Kid',instanceId:p.trainerClassInstanceId};}return g;}
test('Compensation Purge waits for releases, pays each opposing owner once and follows boundary undo',()=>{const early=declare(richPurge(fixture()));assert.equal(early.waiting,'',early.error);assert.ok(early.game.state.players.every(p=>p.balance===2000));const g=richPurge(completed()),before=structuredClone(g),patch={};const entry=purge.settle(g,patch,'now')[0];assert.equal(g.state.players.find(p=>p.id==='a').balance,2000);for(const p of g.state.players.filter(p=>p.id!=='a'))assert.equal(p.balance,3000);assert.equal(g.state.classCompensationPayouts.length,g.state.players.length-1);const client=structuredClone(before.state);assert.equal(require('../referee-lifecycle').merge(client,patch),true);assert.deepEqual(client.players.map(p=>p.balance),g.state.players.map(p=>p.balance));const saved=JSON.parse(JSON.stringify(g)),d=purge.capture(before,saved,entry);assert.deepEqual(purge.settle(saved,{},'retry'),[]);assert.equal(purge.reason(saved,d),'');purge.reverse(saved,d,'undo');assert.ok(saved.state.players.every(p=>p.balance===2000));assert.equal(saved.state.classCompensationPayouts?.length||0,0);});
test('Compensation Purge invalid balance fails before releases or payment mutations',()=>{const g=richPurge(completed());g.state.players[1].balance=Number.MAX_SAFE_INTEGER;const before=structuredClone(g);assert.throws(()=>purge.settle(g,{},'now'),/balance/);assert.deepEqual(g,before);});

test('Purge undo tolerates empty activity normalization but blocks real later responses',()=>{const g=richPurge(completed()),before=structuredClone(g),entry=purge.settle(g,{},'now')[0],d=purge.capture(before,g,entry);g.state.liveRefereeCollapsed=true;for(const e of g.state.interactionEvents){e.transactions||=[];e.responses||=[];e.promptPriority||={};e.promptResolutions||={};}assert.equal(purge.reason(g,d),'');g.state.interactionEvents[0].transactions.push({id:'later'});assert.ok(purge.reason(g,d));});

test('Best Friend survives Purge; released identities, reload, client patch and host undo stay exact',()=>{
 const g=completed(),p=g.state.players.find(p=>p.id==='a'),friend=g.state.pokemonRecords.find(p=>p.id==='a-revenge-0');
 Object.assign(p,{trainerClass:'Veteran',trainerClassInstanceId:'v',pokemonIds:g.state.pokemonRecords.filter(p=>p.trainerId==='a').map(p=>p.id)});
 g.state.classStateByPlayerId={a:{className:'Veteran',instanceId:'v',bestFriendPokemonId:friend.id}};
 const before=structuredClone(g),patch={},entry=purge.settle(g,patch,'now')[0];
 assert.equal(friend.status,'Active');assert.ok(p.pokemonIds.includes(friend.id));
 assert.equal(g.state.pokemonRecords.find(p=>p.id==='a-revenge-1').status,'Released');
 const marker=g.state.lingeringStatuses.find(s=>s.type==='curse-purge');assert.equal(marker.payload.releasedRosterInstanceIds.includes(friend.id),false);
 const client=structuredClone(before.state);assert.equal(require('../referee-lifecycle').merge(client,patch),true);assert.deepEqual(client.pokemonRecords,g.state.pokemonRecords);
 const saved=JSON.parse(JSON.stringify(g)),d=purge.capture(before,saved,entry);assert.deepEqual(purge.settle(saved,{},'retry'),[]);assert.equal(purge.reason(saved,d),'');purge.reverse(saved,d,'undo');assert.deepEqual(saved.state.pokemonRecords,before.state.pokemonRecords);
 const lost=structuredClone(before);lost.state.players.find(p=>p.id==='a').trainerClassInstanceId='new';purge.settle(lost,{},'again');assert.equal(lost.state.pokemonRecords.find(p=>p.id===friend.id).status,'Released');
});

test('Insurance Fraud and Rich Kid stack at release and the same lifecycle patch can be delivered twice',()=>{
 const g=richPurge(completed());for(const p of g.state.players)p.perks=['Insurance Fraud'];
 const client=structuredClone(g.state),patch={};
 purge.settle(g,patch,'now');
 const merge=require('../referee-lifecycle').merge;
 const conflict=structuredClone(client);conflict.players.find(p=>p.id==='b').balance++;
 const unchanged=structuredClone(conflict);assert.equal(merge(conflict,patch),false);assert.deepEqual(conflict,unchanged);
 assert.equal(merge(client,patch),true);assert.equal(merge(client,patch),true);
 assert.deepEqual(client.moneyLedger,g.state.moneyLedger);
 assert.deepEqual(client.players.map(p=>p.balance),g.state.players.map(p=>p.id==='a'?2000:6000));
});
test('Cold Storage Purge Curse releases before awarding protection and boundary undo removes its prompt',()=>{
 const g=completed(),p=g.state.players[1];
 Object.assign(p,{trainerClass:'Fisherman',trainerClassInstanceId:'fish',inventory:[{id:'token',type:'TOKEN',canonicalId:'honey-token'}]});
 g.state.classStateByPlayerId={[p.id]:{className:'Fisherman',instanceId:'fish'}};
 g.state.pokemonRecords.find(mon=>mon.trainerId===p.id).name='Seel';
 const before=structuredClone(g),patch={},entry=purge.settle(g,patch,'now')[0];
 assert.equal(g.coldStorageAwards.length,1);
 const changed=structuredClone(before.state);assert.ok(require('../referee-lifecycle').merge(changed,patch));
 assert.deepEqual(changed.interactionEvents,g.state.interactionEvents);
 const d=purge.capture(before,g,entry);assert.equal(purge.reason(g,d),'');
 purge.reverse(g,d,'undo');assert.equal(g.coldStorageAwards.length,0);assert.deepEqual(g.state.pokemonRecords,before.state.pokemonRecords);
});
test('Purge at payout releases the brought Painted copy independently of its original',()=>{
 for(const eventOnly of [false,true]){
   const g=completed(),s=g.state,copy=s.pokemonRecords.find(p=>p.id==='a-revenge-0');
   const original={...structuredClone(copy),id:'unbrought-source',trainerId:'b'};
   copy.paintedCopy={sourcePokemonId:original.id,series:s.series,gym:s.gym};
   s.pokemonRecords.push(original);
   Object.assign(s.players.find(p=>p.id===copy.trainerId),{trainerClass:'Veteran',trainerClassInstanceId:'vet'});
   (s.classStateByPlayerId||={})[copy.trainerId]={className:'Veteran',instanceId:'vet',bestFriendPokemonId:copy.id};
   if(eventOnly){
     s.lingeringStatuses=s.lingeringStatuses.filter(row=>row.type!=='curse-purge');
     g.gymEventEngine={procedures:[{id:'scheduled-purge',eventId:'the-purge',timing:'post-payout',series:s.series,gym:s.gym,status:'scheduled'}]};
     Object.assign(s.gymResults[0],{paymentId:'paid',finalizedAt:'now'});
   }
   const before=structuredClone(original);
   assert.equal(purge.settle(g,{},'now',{paymentId:'paid'}).length,1);
   assert.equal(copy.status,'Released');assert.equal(copy.unrecoverable,true);assert.deepEqual(original,before);
 }
});

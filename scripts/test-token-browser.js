"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawn } = require("node:child_process");
const { test, before, after } = require("node:test");
const {
  controlStateFixture,
  loadGame,
  saveGame,
  startTemporaryServer,
  stopTemporaryServer
} = require("./token-controller-test-fixture.js");

test('[REF-B5-PURGE] [BROWSER-030] production no-response declaration, authoritative payment/release and reload',async()=>{
 const marker='browser-b5-purge',errorStart=browserErrors.length,initial={...controlStateFixture(marker),perkSystem:{},gym:3};initial.phaseState={'Kanto:G3':{currentPhase:'action'}};
 initial.players.forEach(p=>{p.balance=5000;p.badgePoints=20;});initial.players.find(p=>p.id==='gold').inventory.push({id:'purge-browser',name:'Purge Curse',type:'TOKEN',tokenDefinitionId:'purge-curse'});
 const gameId=await navigateProduction(initial,marker),store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json'),game=store.read(file);
 require('./revenge-test-fixture').prepare(game,'gold','red');const records=structuredClone(game.state.battleRecords);
 records.forEach(b=>{b.player1Differential=2;b.player2Differential=-2;});
 const brought=game.state.pokemonRecords[0];
 game.state.pokemonRecords.push({...structuredClone(brought),id:'purge-unbrought-copy'},{...structuredClone(brought),id:'purge-later-copy'});
 game.state.interactionEvents=[];game.state.lingeringStatuses=[];game.refereeDeclarationReceipts={};game.refereeResolutionReceipts={};game.state.gymResults=[];game.state.battleRecords=[];game.battlePreparationReceipts=[];game.privateGameplayRecords=[];
 game.state.phaseState['Kanto:G3']={currentPhase:'battle',battlePhase:{substep:'sabotage',revisionWindows:[]}};
 require('../token-control-effects').resolveSubstitutePlacement(game.state,{sourceEffectId:'purge-shield',targetPokemonId:brought.id,requiredOwnerPlayerId:brought.trainerId},{series:'Kanto',gym:3});
 const usersPath=path.join(server.dataDir,'users.json'),users=JSON.parse(fs.readFileSync(usersPath,'utf8'));users.users.push({id:'purge-host',loginId:'purge-host',displayName:'Purge QA',role:'admin',gameIds:[gameId],passwordSalt:'salt',passwordHash:require('node:crypto').createHash('sha256').update('salt:password').digest('hex')});fs.writeFileSync(usersPath,JSON.stringify(users));
 game.members=[{userId:'purge-host',role:'owner'}];game.state.players.find(p=>p.id==='gold').siteUserId='purge-host';game.state.testingTools={...game.state.testingTools,freeMode:true};store.write(file,game);
 await evaluate('fetch("/api/users/login",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({loginId:"purge-host",password:"password"})}).then(r=>r.json())');await evaluate('loadSiteShellData()');await evaluate('loadBackendState({renderAfter:false})');
 assert.equal(await evaluate("getUsableEffectsForContext({playerId:'gold'}).groups.some(g=>g.definition.id==='purge-curse')"),true);
 await evaluate("claimProvisionalEffect({playerId:'gold',inventoryRecordId:'purge-browser',effectContractId:'purge-curse'})");await evaluate('window.confirm=()=>true');const activity=await evaluate('confirmProvisionalDeclaration()');assert.equal(activity.payload.responsesAllowed,false);assert.equal(activity.status,'resolved');
 assert.equal(await evaluate("state.lingeringStatuses.filter(s=>s.type==='curse-purge').length"),1);
 assert.equal(await evaluate("state.pokemonRecords.some(p=>p.unrecoverable)"),false);
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');
 const preview=await evaluate('fetch("/api/games/'+gameId+'/battle-preparation",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({command:"reveal-preview",gymId:"Kanto:G3",requestId:"purge-preview",expectedVersion:backendSync.version})}).then(async r=>({status:r.status,body:await r.json()}))');assert.equal(preview.status,200,JSON.stringify(preview.body));await evaluate('loadBackendState({renderAfter:false})');
 await evaluate('state.phaseState["Kanto:G3"]={currentPhase:"battle-results",battlePhase:{substep:"rivalBattles"}};state.battleRecords='+JSON.stringify(records)+';');
 await evaluate('saveState({immediate:true,immediateBackend:true})');await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation()');await evaluate('loadBackendState({renderAfter:false})');
 await evaluate('finalizeGymResults()');await waitUntil('state.gymResults.some(r=>r.paymentId) && !gymPaymentBusy',30000);
 assert.equal(await evaluate("state.pokemonRecords.filter(p=>p.unrecoverable&&p.status==='Released').length"),18);
 assert.equal(await evaluate("state.pokemonRecords.filter(p=>['purge-unbrought-copy','purge-later-copy'].includes(p.id)&&p.status==='Active').length"),2);
 const saved=store.read(file);assert.equal(saved.gymPayments.payments[0].purgePatch.log.length,1);assert.equal(saved.state.log.filter(r=>r.type==='purge-post-battle').length,1);
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');assert.equal(await evaluate("state.pokemonRecords.filter(p=>p.unrecoverable).length"),18);
 assert.equal(await evaluate("state.players.find(p=>p.id==='gold').balance"),11500);assert.equal(await evaluate("state.gymResults.length"),1);
 assert.equal(await evaluate("state.lingeringStatuses.find(s=>s.type==='curse-purge').status"),'resolved');
 assert.equal(await evaluate("state.pokemonRecords.filter(p=>p.unrecoverable&&!p.releasedByEffectId).length"),0);
 await evaluate('window.confirm=()=>true;renderGymResultsPreview();document.querySelector("[data-undo-gym-payment]").click()');
 await waitUntil('state.gymResults[0].undone && !gymPaymentBusy',30000);
 assert.equal(await evaluate("state.pokemonRecords.filter(p=>p.unrecoverable).length"),0);
 assert.equal(await evaluate("state.players.find(p=>p.id==='gold').balance"),5000);
 assert.equal(await evaluate("state.lingeringStatuses.filter(s=>s.type==='curse-purge'&&s.status==='active').length"),1);
 assert.equal(await evaluate("state.log.filter(r=>r.type==='purge-post-battle').length"),1,'retain original Purge evidence');
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');
 assert.equal(await evaluate('state.gymResults[0].undone'),true);
 await evaluate('finalizeGymResults()');await waitUntil('state.gymResults.some(r=>r.paymentId&&!r.undone) && !gymPaymentBusy',30000);
 assert.equal(await evaluate("state.pokemonRecords.filter(p=>p.unrecoverable).length"),18);
 assert.equal(await evaluate("state.players.find(p=>p.id==='gold').balance"),11500);
 assertNoNewBrowserErrors(errorStart);
});

for(const pack of [false,true])test(`[${pack?'V4-STARTER':'V2-REWARD'}] saved reward and Shiny controls persist through reload and host reversal`,async()=>{
 const marker=pack?'v4-starter':'v2-reward',errorStart=browserErrors.length;
 const gameId=await navigateProduction(controlStateFixture(marker),marker);await enableFixtureHost(gameId);
 await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation()');
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json'),g=store.read(file),playerId=g.state.activePlayerId;
 g.state.phaseState[`${g.state.series}:G${g.state.gym}`]={currentPhase:'battle-results',flowState:'victoryRoad'};
 g.state.interactionEvents=[];g.state.lingeringStatuses=[];
 g.state.gymResults=[{id:'v2-result',key:`${g.state.series}:G${g.state.gym}`,finalizedAt:'2026-11-21T00:00:00Z',placements:g.state.players.map((p,i)=>({playerId:p.id,rank:p.id===playerId?1:i+2}))}];
 const initialBadges=Number(g.state.players.find(p=>p.id===playerId).badgePoints||0);
 const L=require('../victory-road-ledger'),values=[pack?0:.7,0];
 const start=L.start(g,{playerId,expectedVersion:g.version,requestId:'v2-start'},{now:'2026-11-21T00:00:01Z',random:()=>values.shift()});assert.equal(start.ok,true,start.reason);g.victoryRoad=start.ledger;
 const selected=L.select(g,{playerId,rollId:start.roll.id,expectedVersion:g.version,requestId:'v2-select'},{now:'2026-11-21T00:00:02Z',eligibility:()=>true,random:()=>pack?.2:.5});assert.equal(selected.ok,true,selected.reason);g.victoryRoad=selected.ledger;store.write(file,g);
 await evaluate('loadBackendState({renderAfter:false});');await evaluate('renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');
 await waitUntil('!!document.querySelector("[data-vr-command=claim]")');await evaluate('document.querySelector("[data-vr-command=claim]").click()');
 await waitUntil('!!document.querySelector("[data-vr-command=undo-reward]")');
 if(pack){const player=store.read(file).state.players.find(p=>p.id===playerId);assert.equal(player.badgePoints,initialBadges+1);assert.equal(player.inventory.filter(i=>i.sourceId===start.roll.id).length,3);}
 await evaluate('state.activePage="battlePhase";render();document.querySelector("[data-vr-saved]").click()');
 await waitUntil('!!document.querySelector("[data-vr-command=undo-reward]")');
 await evaluate('document.querySelector(".vr-claim").scrollIntoView({block:"center"})');
 const shot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,`../artifacts/${pack?'v4-starter':'v2-reward'}-picker.png`),Buffer.from(shot.data,'base64'));
 await evaluate('document.querySelector(".vr-shiny-grid input").click();document.querySelector("[data-vr-command=choose-shiny]").click()');
 await waitUntil('state.pokemonRecords.some(p=>p.shinySourceId)');
 await reloadProduction(marker);await evaluate('renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');
 await waitUntil('!!document.querySelector("[data-vr-command=undo-shiny]")');
 assert.equal(await evaluate('state.pokemonRecords.filter(p=>p.shinySourceId).length'),1);
 await evaluate('document.querySelector("[data-vr-command=undo-shiny]").click()');await waitUntil('!state.pokemonRecords.some(p=>p.shinySourceId)');
 assert.equal(store.read(file).victoryRoad.rolls[0].shinyStatus,'pending');
 await waitUntil('!!document.querySelector("[data-vr-command=undo-reward]")');await evaluate('document.querySelector("[data-vr-command=undo-reward]").click()');
 await waitUntil('!!document.querySelector("[data-vr-command=claim]")');assert.equal(store.read(file).victoryRoad.rolls[0].sliceId,pack?'starter-pack':'rebrand-token');
 if(pack)assert.equal(store.read(file).state.players.find(p=>p.id===playerId).badgePoints,initialBadges);
 assertNoNewBrowserErrors(errorStart);
});
for(const kind of ['missing-piece'])test(`[V4-MISSING] ${kind} production choices, reload and reversal`,async()=>{
 const marker='v4-pokemon-'+kind,errorStart=browserErrors.length;
 const gameId=await navigateProduction(controlStateFixture(marker),marker);await enableFixtureHost(gameId);await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation()');
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json'),g=store.read(file),playerId=g.state.activePlayerId;
 g.state.phaseState[`${g.state.series}:G${g.state.gym}`]={currentPhase:'battle-results',flowState:'victoryRoad'};g.state.interactionEvents=[];g.state.lingeringStatuses=[];
 g.state.gymResults=[{id:marker,key:`${g.state.series}:G${g.state.gym}`,finalizedAt:'2026-11-22',placements:g.state.players.map((p,i)=>({playerId:p.id,rank:p.id===playerId?1:i+2}))}];
 g.state.v2={...g.state.v2,routeEncounterBySeriesId:{[g.state.series]:{seriesId:g.state.series,revision:0,counters:{},routes:[{routeId:'route-1',routeNumber:1,residents:['Gardevoir','Eevee','Abra'].map(name=>({residentId:name,speciesId:name.toLowerCase(),displayName:name,permanent:true,encounterWeight:1,battleTier:{id:'lc'},routeId:'route-1'})),publicDiscoveryResidentIds:[],privateKnowledgeByPlayerId:{},suppressions:[],pendingEncounterOpportunities:[],encounterResults:[],finalizedAcquisitions:[]}]}}};
 g.state.players.find(p=>p.id===playerId).inventory.push({id:'pokemon-reroll',name:'Reroll',type:'TOKEN',tokenDefinitionId:'reroll-token'});
 const L=require('../victory-road-ledger'),values=[.2,.99],start=L.start(g,{playerId,expectedVersion:g.version,requestId:marker},{now:'2026-11-22',random:()=>values.shift()});assert.equal(start.ok,true,start.reason);g.victoryRoad=start.ledger;
 const selected=L.select(g,{playerId,rollId:start.roll.id,expectedVersion:g.version,requestId:marker+'-select'},{now:'2026-11-22',eligibility:()=>true,random:()=>({'draft-pick':.45,'rare-sighting':.6,'lottery-pick':.65,'missing-piece':.69}[kind])});assert.equal(selected.ok,true,selected.reason);g.victoryRoad=selected.ledger;store.write(file,g);
 await evaluate('loadBackendState({renderAfter:false})');await evaluate('state.activePage="battlePhase";render();document.querySelector("[data-vr-saved]").click()');
 await waitUntil('!!document.querySelector("[data-vr-missing-piece] [data-vr-species]")');
 await evaluate('document.querySelector("[data-vr-missing-piece] [data-vr-species]").click();document.querySelector("[data-vr-missing-piece] [data-vr-command=claim]").click()');
 await waitUntil('!!document.querySelector("[data-vr-missing-piece] [data-vr-command=undo-reward]:not(:disabled)")');assert.equal(store.read(file).state.pokemonRecords.filter(p=>p.acquisitionMetadata?.sliceId==='missing-piece').length,1);
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');await evaluate('state.activePage="battlePhase";render();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-vr-missing-piece] [data-vr-command=undo-reward]")');
 await evaluate('document.querySelector("[data-vr-missing-piece] [data-vr-command=undo-reward]").click()');await waitUntil('!!document.querySelector("[data-vr-missing-piece] [data-vr-species]")');assert.equal(store.read(file).state.pokemonRecords.filter(p=>p.acquisitionMetadata?.sliceId==='missing-piece').length,0);assertNoNewBrowserErrors(errorStart);
 await evaluate('state.liveRefereeCollapsed=true;renderLiveRefereePanel();document.querySelector("[data-vr-missing-piece]").scrollIntoView({block:"center"})');const shot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,'../artifacts/v4-missing-piece.png'),Buffer.from(shot.data,'base64'));
});
for(const kind of ['swarm','type-radar'])test(`[V4-ROUTE3] ${kind} production choices, reload and reversal`,async()=>{
 const marker='v4-pokemon-'+kind,errorStart=browserErrors.length;
 const gameId=await navigateProduction(controlStateFixture(marker),marker);await enableFixtureHost(gameId);await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation()');
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json'),g=store.read(file),playerId=g.state.activePlayerId;
 g.state.phaseState[`${g.state.series}:G${g.state.gym}`]={currentPhase:'battle-results',flowState:'victoryRoad'};g.state.interactionEvents=[];g.state.lingeringStatuses=[];
 g.state.gymResults=[{id:marker,key:`${g.state.series}:G${g.state.gym}`,finalizedAt:'2026-11-22',placements:g.state.players.map((p,i)=>({playerId:p.id,rank:p.id===playerId?1:i+2}))}];
 g.state.v2={...g.state.v2,routeEncounterBySeriesId:{[g.state.series]:{seriesId:g.state.series,revision:0,counters:{},routes:[{routeId:'route-1',routeNumber:1,residents:['Gardevoir','Eevee','Abra'].map(name=>({residentId:name,speciesId:name.toLowerCase(),displayName:name,permanent:true,encounterWeight:1,battleTier:{id:'lc'},routeId:'route-1'})),publicDiscoveryResidentIds:[],privateKnowledgeByPlayerId:{},suppressions:[],pendingEncounterOpportunities:[],encounterResults:[],finalizedAcquisitions:[]}]}}};
 g.state.players.find(p=>p.id===playerId).inventory.push({id:'pokemon-reroll',name:'Reroll',type:'TOKEN',tokenDefinitionId:'reroll-token'});
 const L=require('../victory-road-ledger'),values=[.2,.99],start=L.start(g,{playerId,expectedVersion:g.version,requestId:marker},{now:'2026-11-22',random:()=>values.shift()});assert.equal(start.ok,true,start.reason);g.victoryRoad=start.ledger;
 const selected=L.select(g,{playerId,rollId:start.roll.id,expectedVersion:g.version,requestId:marker+'-select'},{now:'2026-11-22',eligibility:()=>true,random:()=>({'draft-pick':.45,'rare-sighting':.6,'lottery-pick':.65,'swarm':.85,'type-radar':.75}[kind])});assert.equal(selected.ok,true,selected.reason);g.victoryRoad=selected.ledger;store.write(file,g);
 await evaluate('loadBackendState({renderAfter:false})');await evaluate('state.activePage="battlePhase";render();document.querySelector("[data-vr-saved]").click()');
 await waitUntil('!!document.querySelector("[data-vr-route-choices] input")');
 if(kind==='type-radar')await evaluate('[...document.querySelectorAll("[data-vr-route-choices] label")].find(l=>l.textContent.trim()==="Psychic").querySelector("input").click()');else await evaluate('document.querySelector("[data-vr-route-choices] input").click()');
 await evaluate('document.querySelector("[data-route-command]").click()');
 if(kind==='swarm'){
 await waitUntil('!!document.querySelector("[data-vr-command=accept-spin]")');
 await evaluate('document.querySelector("[data-vr-command=reroll-spin]").click()');await waitUntil('state.interactionEvents.some(e=>e.payload?.victoryRoadRollId)');
 for(let n=0;n<6;n++){
  if(await evaluate('state.interactionEvents.find(e=>e.payload?.victoryRoadRollId)?.status!=="open"'))break;
  if(await evaluate('getCurrentLivePrompt().priorityComplete'))break;
  await evaluate('liveRefereeQaSeat=getCurrentLivePrompt().currentPriorityPlayerId;state.liveRefereeSelectedPlayerId=liveRefereeQaSeat;state.liveRefereeScreen="play";state.liveRefereeCollapsed=false;renderLiveRefereePanel()');
  const before=await evaluate('state.interactionEvents.find(e=>e.payload?.victoryRoadRollId).responses.length');
  assert.equal(await evaluate('!!document.querySelector("[data-live-referee-no-response]")'),true,await evaluate('document.getElementById("liveRefereePanel").textContent'));
  await evaluate('document.querySelector("[data-live-referee-no-response]").click()');
  await waitUntil(`state.interactionEvents.find(e=>e.payload?.victoryRoadRollId).responses.length>${before}`);
 }
 await waitUntil('state.interactionEvents.find(e=>e.payload?.victoryRoadRollId)?.status==="resolved"');
 assert.equal(store.read(file).victoryRoad.rolls[0].pokemonRevision,2);
 assert.equal(store.read(file).state.tokenConsumptions.filter(c=>c.tokenDefinitionId==='reroll-token').length,1);
 await evaluate('renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-vr-command=accept-spin]")');
 await evaluate('document.querySelector("[data-vr-command=accept-spin]").click()');
 }
 await waitUntil('!!document.querySelector("[data-route-command=claim]")');
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');await evaluate('state.activePage="battlePhase";render();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-route-command=claim]")');
 await evaluate('document.querySelector("[data-vr-route-choices] input").click()');if(kind==='swarm')await evaluate('document.querySelectorAll("[data-vr-route-choices] input")[1].click()');
 await evaluate('state.liveRefereeCollapsed=true;renderLiveRefereePanel();document.querySelector("[data-vr-route-choices]").scrollIntoView({block:"center"})');const shot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,'../artifacts/v4-'+kind+'-choices.png'),Buffer.from(shot.data,'base64'));
 await evaluate('document.querySelector("[data-route-command=claim]").click()');await waitUntil('!!document.querySelector("[data-route-command=undo-reward]:not(:disabled)")');
 const acquired=store.read(file).state.pokemonRecords.filter(p=>p.routeEncounterMetadata?.acquisitionId?.startsWith('vr-discovery:'));assert.equal(acquired.length,kind==='swarm'?2:1);
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');await evaluate('state.activePage="battlePhase";render();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-route-command=undo-reward]")');
 await evaluate('document.querySelector("[data-route-command=undo-reward]").click()');await waitUntil('!!document.querySelector("[data-route-command=claim]")');assert.equal(store.read(file).state.pokemonRecords.filter(p=>p.routeEncounterMetadata?.acquisitionId?.startsWith('vr-discovery:')).length,0);assertNoNewBrowserErrors(errorStart);
});
for(const kind of ['draft-pick','rare-sighting','lottery-pick'])test(`[V4-POKEMON] ${kind} production choices, reload and reversal`,async()=>{
 const marker='v4-pokemon-'+kind,errorStart=browserErrors.length;
 const gameId=await navigateProduction(controlStateFixture(marker),marker);await enableFixtureHost(gameId);await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation()');
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json'),g=store.read(file),playerId=g.state.activePlayerId;
 g.state.phaseState[`${g.state.series}:G${g.state.gym}`]={currentPhase:'battle-results',flowState:'victoryRoad'};g.state.interactionEvents=[];g.state.lingeringStatuses=[];
 g.state.gymResults=[{id:marker,key:`${g.state.series}:G${g.state.gym}`,finalizedAt:'2026-11-22',placements:g.state.players.map((p,i)=>({playerId:p.id,rank:p.id===playerId?1:i+2}))}];
 g.state.v2={...g.state.v2,routeEncounterBySeriesId:{[g.state.series]:{seriesId:g.state.series,revision:0,counters:{},routes:[{routeId:'route-1',routeNumber:1,residents:['Gardevoir','Eevee','Abra'].map(name=>({residentId:name,speciesId:name.toLowerCase(),displayName:name,permanent:true,encounterWeight:1,battleTier:{id:'lc'},routeId:'route-1'})),publicDiscoveryResidentIds:[],privateKnowledgeByPlayerId:{},suppressions:[],pendingEncounterOpportunities:[],encounterResults:[],finalizedAcquisitions:[]}]}}};
 g.state.players.find(p=>p.id===playerId).inventory.push({id:'pokemon-reroll',name:'Reroll',type:'TOKEN',tokenDefinitionId:'reroll-token'});
 const L=require('../victory-road-ledger'),values=[.2,.99],start=L.start(g,{playerId,expectedVersion:g.version,requestId:marker},{now:'2026-11-22',random:()=>values.shift()});assert.equal(start.ok,true,start.reason);g.victoryRoad=start.ledger;
 const selected=L.select(g,{playerId,rollId:start.roll.id,expectedVersion:g.version,requestId:marker+'-select'},{now:'2026-11-22',eligibility:()=>true,random:()=>({'draft-pick':.45,'rare-sighting':.6,'lottery-pick':.65}[kind])});assert.equal(selected.ok,true,selected.reason);g.victoryRoad=selected.ledger;store.write(file,g);
 await evaluate('loadBackendState({renderAfter:false})');await evaluate('state.activePage="battlePhase";render();document.querySelector("[data-vr-saved]").click()');
 await waitUntil('!!document.querySelector("[data-vr-command=draw-pokemon]")');await evaluate('document.querySelector("[data-vr-command=draw-pokemon]").click()');
 await waitUntil('!!document.querySelector("[data-vr-command=accept-spin]")');const batch=store.read(file).victoryRoad.rolls[0].pokemonBatch;
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');await evaluate('state.activePage="battlePhase";render();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-vr-command=accept-spin]")');assert.deepEqual(store.read(file).victoryRoad.rolls[0].pokemonBatch,batch);
 await evaluate('document.querySelector("[data-vr-command=reroll-spin]").click()');await waitUntil('state.interactionEvents.some(e=>e.payload?.victoryRoadRollId)');
 for(let n=0;n<6;n++){
  if(await evaluate('state.interactionEvents.find(e=>e.payload?.victoryRoadRollId)?.status!=="open"'))break;
  if(await evaluate('getCurrentLivePrompt().priorityComplete'))break;
  await evaluate('liveRefereeQaSeat=getCurrentLivePrompt().currentPriorityPlayerId;state.liveRefereeSelectedPlayerId=liveRefereeQaSeat;state.liveRefereeScreen="play";state.liveRefereeCollapsed=false;renderLiveRefereePanel()');
  const before=await evaluate('state.interactionEvents.find(e=>e.payload?.victoryRoadRollId).responses.length');
  assert.equal(await evaluate('!!document.querySelector("[data-live-referee-no-response]")'),true,await evaluate('document.getElementById("liveRefereePanel").textContent'));
  await evaluate('document.querySelector("[data-live-referee-no-response]").click()');
  await waitUntil(`state.interactionEvents.find(e=>e.payload?.victoryRoadRollId).responses.length>${before}`);
 }
 await waitUntil('state.interactionEvents.find(e=>e.payload?.victoryRoadRollId)?.status==="resolved"');
 assert.equal(store.read(file).victoryRoad.rolls[0].pokemonRevision,2);
 assert.equal(store.read(file).state.tokenConsumptions.filter(c=>c.tokenDefinitionId==='reroll-token').length,1);
 await evaluate('renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-vr-command=accept-spin]")');
 await evaluate('document.querySelector("[data-vr-command=accept-spin]").click()');await waitUntil('!!document.querySelector("[data-vr-pokemon] [data-vr-command=claim]")');
 await evaluate('state.liveRefereeCollapsed=true;renderLiveRefereePanel();document.querySelector("[data-vr-pokemon]").scrollIntoView({block:"center"})');const choiceShot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,'../artifacts/'+marker+'-choices.png'),Buffer.from(choiceShot.data,'base64'));
 if(kind!=='lottery-pick')await evaluate('document.querySelector("[data-vr-species]").click()');else assert.equal(await evaluate('!!document.querySelector("[data-vr-species]")'),false);
 await evaluate('document.querySelector("[data-vr-pokemon] [data-vr-command=claim]").click()');await waitUntil('!!document.querySelector("[data-vr-pokemon] [data-vr-command=undo-reward]:not(:disabled)")');
 assert.equal(store.read(file).state.pokemonRecords.filter(p=>p.acquisitionMetadata?.sourceType==='victory-road').length,1);
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');await evaluate('state.activePage="battlePhase";render();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-vr-pokemon] [data-vr-command=undo-reward]")');
 await evaluate('document.querySelector("[data-vr-pokemon]").scrollIntoView({block:"center"})');const shot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,'../artifacts/'+marker+'.png'),Buffer.from(shot.data,'base64'));
 await evaluate('document.querySelector("[data-vr-pokemon] [data-vr-command=undo-reward]").click()');await waitUntil('!!document.querySelector("[data-vr-pokemon] [data-vr-command=claim]")');
 assert.equal(store.read(file).state.pokemonRecords.filter(p=>p.acquisitionMetadata?.sourceType==='victory-road').length,0);assertNoNewBrowserErrors(errorStart);
});
for(const kind of ['experimentation'])test(`[V4-EXPERIMENT] ${kind} production choices, reload and reversal`,async()=>{
 const marker='v4-pokemon-'+kind,errorStart=browserErrors.length;
 const gameId=await navigateProduction(controlStateFixture(marker),marker);await enableFixtureHost(gameId);await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation()');
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json'),g=store.read(file),playerId=g.state.activePlayerId;
 g.state.phaseState[`${g.state.series}:G${g.state.gym}`]={currentPhase:'battle-results',flowState:'victoryRoad'};g.state.interactionEvents=[];g.state.lingeringStatuses=[];
 g.state.gymResults=[{id:marker,key:`${g.state.series}:G${g.state.gym}`,finalizedAt:'2026-11-22',placements:g.state.players.map((p,i)=>({playerId:p.id,rank:p.id===playerId?1:i+2}))}];
 g.state.v2={...g.state.v2,routeEncounterBySeriesId:{[g.state.series]:{seriesId:g.state.series,revision:0,counters:{},routes:[{routeId:'route-1',routeNumber:1,residents:['Gardevoir','Eevee','Abra'].map(name=>({residentId:name,speciesId:name.toLowerCase(),displayName:name,permanent:true,encounterWeight:1,battleTier:{id:'lc'},routeId:'route-1'})),publicDiscoveryResidentIds:[],privateKnowledgeByPlayerId:{},suppressions:[],pendingEncounterOpportunities:[],encounterResults:[],finalizedAcquisitions:[]}]}}};
 g.state.players.find(p=>p.id===playerId).inventory.push({id:'pokemon-reroll',name:'Reroll',type:'TOKEN',tokenDefinitionId:'reroll-token'});
 g.state.pokemonRecords.push(...['Pikachu','Lucario'].map((name,i)=>({id:'experiment-'+i,name,trainerId:playerId,status:'Active',rosterType:'Active',effectBuffs:[]})));
 const L=require('../victory-road-ledger'),values=[.36,.99],start=L.start(g,{playerId,expectedVersion:g.version,requestId:marker},{now:'2026-11-22',random:()=>values.shift()});assert.equal(start.ok,true,start.reason);g.victoryRoad=start.ledger;
 const selected=L.select(g,{playerId,rollId:start.roll.id,expectedVersion:g.version,requestId:marker+'-select'},{now:'2026-11-22',eligibility:()=>true,random:()=>.2});assert.equal(selected.ok,true,selected.reason);g.victoryRoad=selected.ledger;store.write(file,g);
 await evaluate('loadBackendState({renderAfter:false})');await evaluate('state.activePage="battlePhase";render();document.querySelector("[data-vr-saved]").click()');
 await waitUntil('document.querySelectorAll("[data-experiment-pokemon]").length>=3');for(let i=0;i<3;i++)await evaluate(`document.querySelectorAll('[data-experiment-pokemon]')[${i}].click()`);await evaluate('document.querySelector("[data-experiment-draw]").click()');
 await waitUntil('!!document.querySelector("[data-vr-command=accept-spin]")');const batch=store.read(file).victoryRoad.rolls[0].pokemonBatch;
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');await evaluate('state.activePage="battlePhase";render();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-vr-command=accept-spin]")');assert.deepEqual(store.read(file).victoryRoad.rolls[0].pokemonBatch,batch);
 await evaluate('document.querySelectorAll("[data-vr-reroll-index]")[1].click();document.querySelector("[data-vr-command=reroll-spin]").click()');await waitUntil('state.interactionEvents.some(e=>e.payload?.victoryRoadRollId)');
 for(let n=0;n<6;n++){
  if(await evaluate('state.interactionEvents.find(e=>e.payload?.victoryRoadRollId)?.status!=="open"'))break;
  if(await evaluate('getCurrentLivePrompt().priorityComplete'))break;
  await evaluate('liveRefereeQaSeat=getCurrentLivePrompt().currentPriorityPlayerId;state.liveRefereeSelectedPlayerId=liveRefereeQaSeat;state.liveRefereeScreen="play";state.liveRefereeCollapsed=false;renderLiveRefereePanel()');
  const before=await evaluate('state.interactionEvents.find(e=>e.payload?.victoryRoadRollId).responses.length');
  assert.equal(await evaluate('!!document.querySelector("[data-live-referee-no-response]")'),true,await evaluate('document.getElementById("liveRefereePanel").textContent'));
  await evaluate('document.querySelector("[data-live-referee-no-response]").click()');
  await waitUntil(`state.interactionEvents.find(e=>e.payload?.victoryRoadRollId).responses.length>${before}`);
 }
 await waitUntil('state.interactionEvents.find(e=>e.payload?.victoryRoadRollId)?.status==="resolved"');
 assert.equal(store.read(file).victoryRoad.rolls[0].pokemonRevision,2);
 assert.equal(store.read(file).state.tokenConsumptions.filter(c=>c.tokenDefinitionId==='reroll-token').length,1);
 await evaluate('renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-vr-command=accept-spin]")');
 
assert.deepEqual(store.read(file).victoryRoad.rolls[0].pokemonBatch.options[0],batch.options[0]);assert.deepEqual(store.read(file).victoryRoad.rolls[0].pokemonBatch.options[2],batch.options[2]);
 await evaluate('document.querySelector("[data-vr-command=accept-spin]").click()');await waitUntil('!!document.querySelector("[data-experiment-choice]")');
 for(let i=0;i<3;i++)await evaluate(`document.querySelector('[data-experiment-choice="${i}:0"]').click()`);
 await evaluate('state.liveRefereeCollapsed=true;renderLiveRefereePanel();document.querySelector("[data-vr-training]").scrollIntoView({block:"center"})');const shot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,'../artifacts/v4-experimentation-choices.png'),Buffer.from(shot.data,'base64'));
 await evaluate('document.querySelector("[data-experiment-confirm]").click()');await waitUntil('!!document.querySelector("[data-experiment-undo]")');
 assert.equal(store.read(file).state.pokemonRecords.filter(p=>p.effectBuffs?.some(b=>b.sourceName==='Experimentation')).length,3);
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');await evaluate('state.activePage="battlePhase";render();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-experiment-undo]")');
 await evaluate('document.querySelector("[data-experiment-undo]").click()');await waitUntil('!!document.querySelector("[data-experiment-confirm]")');
 assert.equal(store.read(file).state.pokemonRecords.filter(p=>p.effectBuffs?.some(b=>b.sourceName==='Experimentation')).length,0);assertNoNewBrowserErrors(errorStart);
});
for(const kind of ['move-draft'])test(`[V4-MOVE-DRAFT] ${kind} production choices, reload and reversal`,async()=>{
 const marker='v4-pokemon-'+kind,errorStart=browserErrors.length;
 const gameId=await navigateProduction(controlStateFixture(marker),marker);await enableFixtureHost(gameId);await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation()');
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json'),g=store.read(file),playerId=g.state.activePlayerId;
 g.state.phaseState[`${g.state.series}:G${g.state.gym}`]={currentPhase:'battle-results',flowState:'victoryRoad'};g.state.interactionEvents=[];g.state.lingeringStatuses=[];
 g.state.gymResults=[{id:marker,key:`${g.state.series}:G${g.state.gym}`,finalizedAt:'2026-11-22',placements:g.state.players.map((p,i)=>({playerId:p.id,rank:p.id===playerId?1:i+2}))}];
 g.state.v2={...g.state.v2,routeEncounterBySeriesId:{[g.state.series]:{seriesId:g.state.series,revision:0,counters:{},routes:[{routeId:'route-1',routeNumber:1,residents:['Gardevoir','Eevee','Abra'].map(name=>({residentId:name,speciesId:name.toLowerCase(),displayName:name,permanent:true,encounterWeight:1,battleTier:{id:'lc'},routeId:'route-1'})),publicDiscoveryResidentIds:[],privateKnowledgeByPlayerId:{},suppressions:[],pendingEncounterOpportunities:[],encounterResults:[],finalizedAcquisitions:[]}]}}};
 g.state.players.find(p=>p.id===playerId).inventory.push({id:'pokemon-reroll',name:'Reroll',type:'TOKEN',tokenDefinitionId:'reroll-token'});
 g.state.pokemonRecords.push(...['Pikachu','Lucario'].map((name,i)=>({id:'experiment-'+i,name,trainerId:playerId,status:'Active',rosterType:'Active',effectBuffs:[]})));
 const L=require('../victory-road-ledger'),values=[.36,.99],start=L.start(g,{playerId,expectedVersion:g.version,requestId:marker},{now:'2026-11-22',random:()=>values.shift()});assert.equal(start.ok,true,start.reason);g.victoryRoad=start.ledger;
 const selected=L.select(g,{playerId,rollId:start.roll.id,expectedVersion:g.version,requestId:marker+'-select'},{now:'2026-11-22',eligibility:()=>true,random:()=>.4});assert.equal(selected.ok,true,selected.reason);g.victoryRoad=selected.ledger;store.write(file,g);
 await evaluate('loadBackendState({renderAfter:false})');await evaluate('state.activePage="battlePhase";render();document.querySelector("[data-vr-saved]").click()');
 await waitUntil('document.querySelectorAll("[data-experiment-pokemon]").length>=3');for(let i=0;i<3;i++)await evaluate(`document.querySelectorAll('[data-experiment-pokemon]')[${i}].click()`);await evaluate('document.querySelector("[data-experiment-draw]").click()');
 await waitUntil('!!document.querySelector("[data-vr-command=accept-spin]")');const batch=store.read(file).victoryRoad.rolls[0].pokemonBatch;
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');await evaluate('state.activePage="battlePhase";render();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-vr-command=accept-spin]")');assert.deepEqual(store.read(file).victoryRoad.rolls[0].pokemonBatch,batch);
 await evaluate('document.querySelectorAll("[data-vr-reroll-index]")[1].click();document.querySelector("[data-vr-command=reroll-spin]").click()');await waitUntil('state.interactionEvents.some(e=>e.payload?.victoryRoadRollId)');
 for(let n=0;n<6;n++){
  if(await evaluate('state.interactionEvents.find(e=>e.payload?.victoryRoadRollId)?.status!=="open"'))break;
  if(await evaluate('getCurrentLivePrompt().priorityComplete'))break;
  await evaluate('liveRefereeQaSeat=getCurrentLivePrompt().currentPriorityPlayerId;state.liveRefereeSelectedPlayerId=liveRefereeQaSeat;state.liveRefereeScreen="play";state.liveRefereeCollapsed=false;renderLiveRefereePanel()');
  const before=await evaluate('state.interactionEvents.find(e=>e.payload?.victoryRoadRollId).responses.length');
  assert.equal(await evaluate('!!document.querySelector("[data-live-referee-no-response]")'),true,await evaluate('document.getElementById("liveRefereePanel").textContent'));
  await evaluate('document.querySelector("[data-live-referee-no-response]").click()');
  await waitUntil(`state.interactionEvents.find(e=>e.payload?.victoryRoadRollId).responses.length>${before}`);
 }
 await waitUntil('state.interactionEvents.find(e=>e.payload?.victoryRoadRollId)?.status==="resolved"');
 assert.equal(store.read(file).victoryRoad.rolls[0].pokemonRevision,2);
 assert.equal(store.read(file).state.tokenConsumptions.filter(c=>c.tokenDefinitionId==='reroll-token').length,1);
 await evaluate('renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-vr-command=accept-spin]")');
 
assert.deepEqual(store.read(file).victoryRoad.rolls[0].pokemonBatch.options[0],batch.options[0]);assert.deepEqual(store.read(file).victoryRoad.rolls[0].pokemonBatch.options[2],batch.options[2]);
 await evaluate('document.querySelector("[data-vr-command=accept-spin]").click()');await waitUntil('!!document.querySelector("[data-experiment-choice]")');
 for(let i=0;i<3;i++)await evaluate(`document.querySelector('[data-experiment-choice="${i}:0"]').click()`);
 await evaluate('state.liveRefereeCollapsed=true;renderLiveRefereePanel();document.querySelector("[data-vr-training]").scrollIntoView({block:"center"})');const shot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,'../artifacts/v4-move-draft-choices.png'),Buffer.from(shot.data,'base64'));
 await evaluate('document.querySelector("[data-experiment-confirm]").click()');await waitUntil('!!document.querySelector("[data-experiment-undo]")');
 assert.equal(store.read(file).state.pokemonRecords.filter(p=>p.effectBuffs?.some(b=>b.sourceName==='Move Draft')).length,3);
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');await evaluate('state.activePage="battlePhase";render();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-experiment-undo]")');
 await evaluate('document.querySelector("[data-experiment-undo]").click()');await waitUntil('!!document.querySelector("[data-experiment-confirm]")');
 assert.equal(store.read(file).state.pokemonRecords.filter(p=>p.effectBuffs?.some(b=>b.sourceName==='Move Draft')).length,0);assertNoNewBrowserErrors(errorStart);
});
for(const kind of ['ability-draft'])test(`[V4-ABILITY-DRAFT] ${kind} production choices, reload and reversal`,async()=>{
 const marker='v4-pokemon-'+kind,errorStart=browserErrors.length;
 const gameId=await navigateProduction(controlStateFixture(marker),marker);await enableFixtureHost(gameId);await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation()');
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json'),g=store.read(file),playerId=g.state.activePlayerId;
 g.state.phaseState[`${g.state.series}:G${g.state.gym}`]={currentPhase:'battle-results',flowState:'victoryRoad'};g.state.interactionEvents=[];g.state.lingeringStatuses=[];
 g.state.gymResults=[{id:marker,key:`${g.state.series}:G${g.state.gym}`,finalizedAt:'2026-11-22',placements:g.state.players.map((p,i)=>({playerId:p.id,rank:p.id===playerId?1:i+2}))}];
 g.state.v2={...g.state.v2,routeEncounterBySeriesId:{[g.state.series]:{seriesId:g.state.series,revision:0,counters:{},routes:[{routeId:'route-1',routeNumber:1,residents:['Gardevoir','Eevee','Abra'].map(name=>({residentId:name,speciesId:name.toLowerCase(),displayName:name,permanent:true,encounterWeight:1,battleTier:{id:'lc'},routeId:'route-1'})),publicDiscoveryResidentIds:[],privateKnowledgeByPlayerId:{},suppressions:[],pendingEncounterOpportunities:[],encounterResults:[],finalizedAcquisitions:[]}]}}};
 g.state.players.find(p=>p.id===playerId).inventory.push({id:'pokemon-reroll',name:'Reroll',type:'TOKEN',tokenDefinitionId:'reroll-token'});
 g.state.pokemonRecords.push(...['Pikachu','Lucario'].map((name,i)=>({id:'experiment-'+i,name,trainerId:playerId,status:'Active',rosterType:'Active',effectBuffs:[]})));
 const L=require('../victory-road-ledger'),values=[.36,.99],start=L.start(g,{playerId,expectedVersion:g.version,requestId:marker},{now:'2026-11-22',random:()=>values.shift()});assert.equal(start.ok,true,start.reason);g.victoryRoad=start.ledger;
 const selected=L.select(g,{playerId,rollId:start.roll.id,expectedVersion:g.version,requestId:marker+'-select'},{now:'2026-11-22',eligibility:()=>true,random:()=>.55});assert.equal(selected.ok,true,selected.reason);g.victoryRoad=selected.ledger;store.write(file,g);
 await evaluate('loadBackendState({renderAfter:false})');await evaluate('state.activePage="battlePhase";render();document.querySelector("[data-vr-saved]").click()');
 await waitUntil('document.querySelectorAll("[data-experiment-pokemon]").length>=3');for(let i=0;i<3;i++)await evaluate(`document.querySelectorAll('[data-experiment-pokemon]')[${i}].click()`);await evaluate('document.querySelector("[data-experiment-draw]").click()');
 await waitUntil('!!document.querySelector("[data-vr-command=accept-spin]")');const batch=store.read(file).victoryRoad.rolls[0].pokemonBatch;
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');await evaluate('state.activePage="battlePhase";render();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-vr-command=accept-spin]")');assert.deepEqual(store.read(file).victoryRoad.rolls[0].pokemonBatch,batch);
 await evaluate('document.querySelectorAll("[data-vr-reroll-index]")[1].click();document.querySelector("[data-vr-command=reroll-spin]").click()');await waitUntil('state.interactionEvents.some(e=>e.payload?.victoryRoadRollId)');
 for(let n=0;n<6;n++){
  if(await evaluate('state.interactionEvents.find(e=>e.payload?.victoryRoadRollId)?.status!=="open"'))break;
  if(await evaluate('getCurrentLivePrompt().priorityComplete'))break;
  await evaluate('liveRefereeQaSeat=getCurrentLivePrompt().currentPriorityPlayerId;state.liveRefereeSelectedPlayerId=liveRefereeQaSeat;state.liveRefereeScreen="play";state.liveRefereeCollapsed=false;renderLiveRefereePanel()');
  const before=await evaluate('state.interactionEvents.find(e=>e.payload?.victoryRoadRollId).responses.length');
  assert.equal(await evaluate('!!document.querySelector("[data-live-referee-no-response]")'),true,await evaluate('document.getElementById("liveRefereePanel").textContent'));
  await evaluate('document.querySelector("[data-live-referee-no-response]").click()');
  await waitUntil(`state.interactionEvents.find(e=>e.payload?.victoryRoadRollId).responses.length>${before}`);
 }
 await waitUntil('state.interactionEvents.find(e=>e.payload?.victoryRoadRollId)?.status==="resolved"');
 assert.equal(store.read(file).victoryRoad.rolls[0].pokemonRevision,2);
 assert.equal(store.read(file).state.tokenConsumptions.filter(c=>c.tokenDefinitionId==='reroll-token').length,1);
 await evaluate('renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-vr-command=accept-spin]")');
 
assert.deepEqual(store.read(file).victoryRoad.rolls[0].pokemonBatch.options[0],batch.options[0]);assert.deepEqual(store.read(file).victoryRoad.rolls[0].pokemonBatch.options[2],batch.options[2]);
 await evaluate('document.querySelector("[data-vr-command=accept-spin]").click()');await waitUntil('!!document.querySelector("[data-experiment-choice]")');
 for(let i=0;i<3;i++)await evaluate(`document.querySelector('[data-experiment-choice="${i}:0"]').click()`);
 await evaluate('state.liveRefereeCollapsed=true;renderLiveRefereePanel();document.querySelector("[data-vr-training]").scrollIntoView({block:"center"})');const shot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,'../artifacts/v4-ability-draft-choices.png'),Buffer.from(shot.data,'base64'));
 await evaluate('document.querySelector("[data-experiment-confirm]").click()');await waitUntil('!!document.querySelector("[data-experiment-undo]")');
 assert.equal(store.read(file).state.pokemonRecords.filter(p=>p.effectBuffs?.some(b=>b.sourceName==='Ability Draft')).length,3);
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');await evaluate('state.activePage="battlePhase";render();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-experiment-undo]")');
 await evaluate('document.querySelector("[data-experiment-undo]").click()');await waitUntil('!!document.querySelector("[data-experiment-confirm]")');
 assert.equal(store.read(file).state.pokemonRecords.filter(p=>p.effectBuffs?.some(b=>b.sourceName==='Ability Draft')).length,0);assertNoNewBrowserErrors(errorStart);
});

for(const uncharted of ['deep-expedition'])test(`[V4-DEEP] Deep Expedition production choices, reload and reversal`,async()=>{
 const marker='v4-discovery-'+uncharted,errorStart=browserErrors.length;
 const gameId=await navigateProduction(controlStateFixture(marker),marker);await enableFixtureHost(gameId);await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation()');
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json'),g=store.read(file),playerId=g.state.activePlayerId;
 g.state.phaseState[`${g.state.series}:G${g.state.gym}`]={currentPhase:'battle-results',flowState:'victoryRoad'};g.state.interactionEvents=[];g.state.lingeringStatuses=[];
 g.state.gymResults=[{id:marker,key:`${g.state.series}:G${g.state.gym}`,finalizedAt:'2026-11-22',placements:g.state.players.map((p,i)=>({playerId:p.id,rank:p.id===playerId?1:i+2}))}];
 g.state.v2={...g.state.v2,routeEncounterBySeriesId:{[g.state.series]:{seriesId:g.state.series,revision:0,counters:{},routes:[{routeId:'route-1',routeNumber:1,residents:['Gardevoir','Eevee','Abra'].map(name=>({residentId:name,speciesId:name.toLowerCase(),displayName:name,permanent:true,encounterWeight:1,battleTier:{id:'lc'},routeId:'route-1'})),publicDiscoveryResidentIds:[],privateKnowledgeByPlayerId:{},suppressions:[],pendingEncounterOpportunities:[],encounterResults:[],finalizedAcquisitions:[]}]}}};
 const L=require('../victory-road-ledger'),values=[.2,.99],start=L.start(g,{playerId,expectedVersion:g.version,requestId:marker},{now:'2026-11-22',random:()=>values.shift()});assert.equal(start.ok,true,start.reason);g.victoryRoad=start.ledger;
 const selected=L.select(g,{playerId,rollId:start.roll.id,expectedVersion:g.version,requestId:marker+'-select'},{now:'2026-11-22',eligibility:()=>true,random:()=>.95});assert.equal(selected.ok,true,selected.reason);g.victoryRoad=selected.ledger;store.write(file,g);
 await evaluate('loadBackendState({renderAfter:false})');await evaluate('state.activePage="battlePhase";render();document.querySelector("[data-vr-saved]").click()');
 await waitUntil('!!document.querySelector("[data-discovery-roll] input")');await evaluate('document.querySelector("[data-discovery-roll] input").click();document.querySelector("[data-discovery-confirm]").click()');
 await waitUntil('!!document.querySelector("[data-discovery-undo]:not(:disabled)")');
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');await evaluate('state.activePage="battlePhase";render();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-discovery-undo]:not(:disabled)")');
 if(uncharted){await evaluate('document.querySelector("[data-discovery-roll] input").click();document.querySelector("[data-discovery-confirm]").click()');await waitUntil('!!document.querySelector("[data-discovery-undo]:not(:disabled)")');assert.ok(store.read(file).state.pokemonRecords.some(p=>p.name==='Gardevoir'&&p.routeEncounterMetadata?.acquisitionId===`vr-discovery:${start.roll.id}`));}
 await evaluate('document.querySelector("[data-discovery-roll]").scrollIntoView({block:"center"})');
 const shot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,`../artifacts/${marker}.png`),Buffer.from(shot.data,'base64'));
 await evaluate('document.querySelector("[data-discovery-undo]").click()');await waitUntil('!!document.querySelector("[data-discovery-confirm]")');
 assert.equal(store.read(file).victoryRoad.rolls[0].discoveryActive,false);assertNoNewBrowserErrors(errorStart);
});
for(const uncharted of [false,true])test(`[V4-DISCOVERY] ${uncharted?'Uncharted Territory':'Survey Team'} production choices, reload and reversal`,async()=>{
 const marker='v4-discovery-'+uncharted,errorStart=browserErrors.length;
 const gameId=await navigateProduction(controlStateFixture(marker),marker);await enableFixtureHost(gameId);await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation()');
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json'),g=store.read(file),playerId=g.state.activePlayerId;
 g.state.phaseState[`${g.state.series}:G${g.state.gym}`]={currentPhase:'battle-results',flowState:'victoryRoad'};g.state.interactionEvents=[];g.state.lingeringStatuses=[];
 g.state.gymResults=[{id:marker,key:`${g.state.series}:G${g.state.gym}`,finalizedAt:'2026-11-22',placements:g.state.players.map((p,i)=>({playerId:p.id,rank:p.id===playerId?1:i+2}))}];
 g.state.v2={...g.state.v2,routeEncounterBySeriesId:{[g.state.series]:{seriesId:g.state.series,revision:0,counters:{},routes:[{routeId:'route-1',routeNumber:1,residents:['Gardevoir','Eevee','Abra'].map(name=>({residentId:name,speciesId:name.toLowerCase(),displayName:name,permanent:true,encounterWeight:1,battleTier:{id:'lc'},routeId:'route-1'})),publicDiscoveryResidentIds:[],privateKnowledgeByPlayerId:{},suppressions:[],pendingEncounterOpportunities:[],encounterResults:[],finalizedAcquisitions:[]}]}}};
 const L=require('../victory-road-ledger'),values=[.2,.99],start=L.start(g,{playerId,expectedVersion:g.version,requestId:marker},{now:'2026-11-22',random:()=>values.shift()});assert.equal(start.ok,true,start.reason);g.victoryRoad=start.ledger;
 const selected=L.select(g,{playerId,rollId:start.roll.id,expectedVersion:g.version,requestId:marker+'-select'},{now:'2026-11-22',eligibility:()=>true,random:()=>uncharted?.3:.2});assert.equal(selected.ok,true,selected.reason);g.victoryRoad=selected.ledger;store.write(file,g);
 await evaluate('loadBackendState({renderAfter:false})');await evaluate('state.activePage="battlePhase";render();document.querySelector("[data-vr-saved]").click()');
 await waitUntil('!!document.querySelector("[data-discovery-roll] input")');await evaluate('document.querySelector("[data-discovery-roll] input").click();document.querySelector("[data-discovery-confirm]").click()');
 await waitUntil('!!document.querySelector("[data-discovery-undo]:not(:disabled)")');
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');await evaluate('state.activePage="battlePhase";render();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-discovery-undo]:not(:disabled)")');
 if(uncharted){await evaluate('document.querySelector("[data-discovery-roll] input").click();document.querySelector("[data-discovery-confirm]").click()');await waitUntil('!!document.querySelector("[data-discovery-undo]:not(:disabled)")');assert.ok(store.read(file).state.pokemonRecords.some(p=>p.name==='Gardevoir'&&p.routeEncounterMetadata?.acquisitionId===`vr-discovery:${start.roll.id}`));}
 await evaluate('document.querySelector("[data-discovery-roll]").scrollIntoView({block:"center"})');
 const shot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,`../artifacts/${marker}.png`),Buffer.from(shot.data,'base64'));
 await evaluate('document.querySelector("[data-discovery-undo]").click()');await waitUntil('!!document.querySelector("[data-discovery-confirm]")');
 assert.equal(store.read(file).victoryRoad.rolls[0].discoveryActive,false);assertNoNewBrowserErrors(errorStart);
});
for(const pack of [false])test(`[${'V4-EXPLORER'}] saved reward and Shiny controls persist through reload and host reversal`,async()=>{
 const marker='v4-explorer',errorStart=browserErrors.length;
 const gameId=await navigateProduction(controlStateFixture(marker),marker);await enableFixtureHost(gameId);
 await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation()');
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json'),g=store.read(file),playerId=g.state.activePlayerId;
 g.state.phaseState[`${g.state.series}:G${g.state.gym}`]={currentPhase:'battle-results',flowState:'victoryRoad'};
 g.state.interactionEvents=[];g.state.lingeringStatuses=[];
 g.state.gymResults=[{id:'v2-result',key:`${g.state.series}:G${g.state.gym}`,finalizedAt:'2026-11-21T00:00:00Z',placements:g.state.players.map((p,i)=>({playerId:p.id,rank:p.id===playerId?1:i+2}))}];
 const initialBadges=Number(g.state.players.find(p=>p.id===playerId).badgePoints||0);
 const L=require('../victory-road-ledger'),values=[.2,0];
 const start=L.start(g,{playerId,expectedVersion:g.version,requestId:'v2-start'},{now:'2026-11-21T00:00:01Z',random:()=>values.shift()});assert.equal(start.ok,true,start.reason);g.victoryRoad=start.ledger;
 const selected=L.select(g,{playerId,rollId:start.roll.id,expectedVersion:g.version,requestId:'v2-select'},{now:'2026-11-21T00:00:02Z',eligibility:()=>true,random:()=>.01});assert.equal(selected.ok,true,selected.reason);g.victoryRoad=selected.ledger;store.write(file,g);
 await evaluate('loadBackendState({renderAfter:false});');await evaluate('renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');
 await waitUntil('!!document.querySelector("[data-vr-command=claim]")');await evaluate('document.querySelector("[data-vr-command=claim]").click()');
 await waitUntil('!!document.querySelector("[data-vr-command=undo-reward]")');
 assert.equal(store.read(file).state.players.find(p=>p.id===playerId).inventory.filter(i=>i.sourceId===start.roll.id).length,3);
 if(pack){const player=store.read(file).state.players.find(p=>p.id===playerId);assert.equal(player.badgePoints,initialBadges+1);assert.equal(player.inventory.filter(i=>i.sourceId===start.roll.id).length,3);}
 await evaluate('state.activePage="battlePhase";render();document.querySelector("[data-vr-saved]").click()');
 await waitUntil('!!document.querySelector("[data-vr-command=undo-reward]")');
 await evaluate('document.querySelector(".vr-claim").scrollIntoView({block:"center"})');
 const shot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,`../artifacts/${'v4-explorer'}-picker.png`),Buffer.from(shot.data,'base64'));
 await evaluate('document.querySelector(".vr-shiny-grid input").click();document.querySelector("[data-vr-command=choose-shiny]").click()');
 await waitUntil('state.pokemonRecords.some(p=>p.shinySourceId)');
 await reloadProduction(marker);await evaluate('renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');
 await waitUntil('!!document.querySelector("[data-vr-command=undo-shiny]")');
 assert.equal(await evaluate('state.pokemonRecords.filter(p=>p.shinySourceId).length'),1);
 await evaluate('document.querySelector("[data-vr-command=undo-shiny]").click()');await waitUntil('!state.pokemonRecords.some(p=>p.shinySourceId)');
 assert.equal(store.read(file).victoryRoad.rolls[0].shinyStatus,'pending');
 await waitUntil('!!document.querySelector("[data-vr-command=undo-reward]")');await evaluate('document.querySelector("[data-vr-command=undo-reward]").click()');
 await waitUntil('!!document.querySelector("[data-vr-command=claim]")');assert.equal(store.read(file).victoryRoad.rolls[0].sliceId,'route-explorer');
 if(pack)assert.equal(store.read(file).state.players.find(p=>p.id===playerId).badgePoints,initialBadges);
 assertNoNewBrowserErrors(errorStart);
});
for(const pack of [false])test(`[${'V4-HEADSTART'}] saved reward and Shiny controls persist through reload and host reversal`,async()=>{
 const marker='v4-headstart',errorStart=browserErrors.length;
 const gameId=await navigateProduction(controlStateFixture(marker),marker);await enableFixtureHost(gameId);
 await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation()');
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json'),g=store.read(file),playerId=g.state.activePlayerId;
 g.state.phaseState[`${g.state.series}:G${g.state.gym}`]={currentPhase:'battle-results',flowState:'victoryRoad'};
 g.state.interactionEvents=[];g.state.lingeringStatuses=[];
 g.state.gymResults=[{id:'v2-result',key:`${g.state.series}:G${g.state.gym}`,finalizedAt:'2026-11-21T00:00:00Z',placements:g.state.players.map((p,i)=>({playerId:p.id,rank:p.id===playerId?1:i+2}))}];
 const initialBadges=Number(g.state.players.find(p=>p.id===playerId).badgePoints||0);
 const L=require('../victory-road-ledger'),values=[0,0];
 const start=L.start(g,{playerId,expectedVersion:g.version,requestId:'v2-start'},{now:'2026-11-21T00:00:01Z',random:()=>values.shift()});assert.equal(start.ok,true,start.reason);g.victoryRoad=start.ledger;
 const selected=L.select(g,{playerId,rollId:start.roll.id,expectedVersion:g.version,requestId:'v2-select'},{now:'2026-11-21T00:00:02Z',eligibility:()=>true,random:()=>.45});assert.equal(selected.ok,true,selected.reason);g.victoryRoad=selected.ledger;store.write(file,g);
 await evaluate('loadBackendState({renderAfter:false});');await evaluate('renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');
 await waitUntil('!!document.querySelector("[data-vr-command=claim]")');await evaluate('document.querySelector("[data-vr-command=claim]").click()');
 await waitUntil('!!document.querySelector("[data-vr-command=undo-reward]")');
 if(pack){const player=store.read(file).state.players.find(p=>p.id===playerId);assert.equal(player.badgePoints,initialBadges+1);assert.equal(player.inventory.filter(i=>i.sourceId===start.roll.id).length,3);}
 assert.equal(store.read(file).state.lingeringStatuses.filter(s=>s.type==='victory-road-headstart').length,1);
 await evaluate('state.activePage="battlePhase";render();document.querySelector("[data-vr-saved]").click()');
 await waitUntil('!!document.querySelector("[data-vr-command=undo-reward]")');
 await evaluate('document.querySelector(".vr-claim").scrollIntoView({block:"center"})');
 const shot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,`../artifacts/${'v4-headstart'}-picker.png`),Buffer.from(shot.data,'base64'));
 await evaluate('document.querySelector(".vr-shiny-grid input").click();document.querySelector("[data-vr-command=choose-shiny]").click()');
 await waitUntil('state.pokemonRecords.some(p=>p.shinySourceId)');
 await reloadProduction(marker);await evaluate('renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');
 await waitUntil('!!document.querySelector("[data-vr-command=undo-shiny]")');
 assert.equal(await evaluate('state.pokemonRecords.filter(p=>p.shinySourceId).length'),1);
 await evaluate('document.querySelector("[data-vr-command=undo-shiny]").click()');await waitUntil('!state.pokemonRecords.some(p=>p.shinySourceId)');
 assert.equal(store.read(file).victoryRoad.rolls[0].shinyStatus,'pending');
 await waitUntil('!!document.querySelector("[data-vr-command=undo-reward]")');await evaluate('document.querySelector("[data-vr-command=undo-reward]").click()');
 await waitUntil('!!document.querySelector("[data-vr-command=claim]")');assert.equal(store.read(file).victoryRoad.rolls[0].sliceId,'headstart');
 if(pack)assert.equal(store.read(file).state.players.find(p=>p.id===playerId).badgePoints,initialBadges);
 assert.equal(store.read(file).state.lingeringStatuses.filter(s=>s.type==='victory-road-headstart').length,0);
 assertNoNewBrowserErrors(errorStart);
});
for(const pack of [false])test(`[${'V4-FAST-TRACK'}] saved reward and Shiny controls persist through reload and host reversal`,async()=>{
 const marker='v4-fast-track',errorStart=browserErrors.length;
 const gameId=await navigateProduction(controlStateFixture(marker),marker);await enableFixtureHost(gameId);
 await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation()');
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json'),g=store.read(file),playerId=g.state.activePlayerId;
 g.state.phaseState[`${g.state.series}:G${g.state.gym}`]={currentPhase:'battle-results',flowState:'victoryRoad'};
 g.state.interactionEvents=[];g.state.lingeringStatuses=[];
 g.state.gymResults=[{id:'v2-result',key:`${g.state.series}:G${g.state.gym}`,finalizedAt:'2026-11-21T00:00:00Z',placements:g.state.players.map((p,i)=>({playerId:p.id,rank:p.id===playerId?1:i+2}))}];
 const initialBadges=Number(g.state.players.find(p=>p.id===playerId).badgePoints||0);
 const L=require('../victory-road-ledger'),values=[0,0];
 const start=L.start(g,{playerId,expectedVersion:g.version,requestId:'v2-start'},{now:'2026-11-21T00:00:01Z',random:()=>values.shift()});assert.equal(start.ok,true,start.reason);g.victoryRoad=start.ledger;
 const selected=L.select(g,{playerId,rollId:start.roll.id,expectedVersion:g.version,requestId:'v2-select'},{now:'2026-11-21T00:00:02Z',eligibility:()=>true,random:()=>.65});assert.equal(selected.ok,true,selected.reason);g.victoryRoad=selected.ledger;store.write(file,g);
 await evaluate('loadBackendState({renderAfter:false});');await evaluate('renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');
 await waitUntil('!!document.querySelector("[data-vr-command=claim]")');await evaluate('document.querySelector("[data-vr-command=claim]").click()');
 await waitUntil('!!document.querySelector("[data-vr-command=undo-reward]")');
 if(pack){const player=store.read(file).state.players.find(p=>p.id===playerId);assert.equal(player.badgePoints,initialBadges+1);assert.equal(player.inventory.filter(i=>i.sourceId===start.roll.id).length,3);}
 assert.equal(store.read(file).state.lingeringStatuses.filter(s=>s.type==='victory-road-fast-track').length,1);
 await evaluate('state.activePage="battlePhase";render();document.querySelector("[data-vr-saved]").click()');
 await waitUntil('!!document.querySelector("[data-vr-command=undo-reward]")');
 await evaluate('document.querySelector(".vr-claim").scrollIntoView({block:"center"})');
 const shot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,`../artifacts/${'v4-fast-track'}-picker.png`),Buffer.from(shot.data,'base64'));
 await evaluate('document.querySelector(".vr-shiny-grid input").click();document.querySelector("[data-vr-command=choose-shiny]").click()');
 await waitUntil('state.pokemonRecords.some(p=>p.shinySourceId)');
 await reloadProduction(marker);await evaluate('renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');
 await waitUntil('!!document.querySelector("[data-vr-command=undo-shiny]")');
 assert.equal(await evaluate('state.pokemonRecords.filter(p=>p.shinySourceId).length'),1);
 await evaluate('document.querySelector("[data-vr-command=undo-shiny]").click()');await waitUntil('!state.pokemonRecords.some(p=>p.shinySourceId)');
 assert.equal(store.read(file).victoryRoad.rolls[0].shinyStatus,'pending');
 await waitUntil('!!document.querySelector("[data-vr-command=undo-reward]")');await evaluate('document.querySelector("[data-vr-command=undo-reward]").click()');
 await waitUntil('!!document.querySelector("[data-vr-command=claim]")');assert.equal(store.read(file).victoryRoad.rolls[0].sliceId,'fast-track');
 if(pack)assert.equal(store.read(file).state.players.find(p=>p.id===playerId).badgePoints,initialBadges);
 assert.equal(store.read(file).state.lingeringStatuses.filter(s=>s.type==='victory-road-fast-track').length,0);
 assertNoNewBrowserErrors(errorStart);
});
for(const pack of [false])test(`[${'V4-CANDY'}] saved reward and Shiny controls persist through reload and host reversal`,async()=>{
 const marker='v4-candy',errorStart=browserErrors.length;
 const gameId=await navigateProduction(controlStateFixture(marker),marker);await enableFixtureHost(gameId);
 await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation()');
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json'),g=store.read(file),playerId=g.state.activePlayerId;
 g.state.phaseState[`${g.state.series}:G${g.state.gym}`]={currentPhase:'battle-results',flowState:'victoryRoad'};
 g.state.interactionEvents=[];g.state.lingeringStatuses=[];
 g.state.gymResults=[{id:'v2-result',key:`${g.state.series}:G${g.state.gym}`,finalizedAt:'2026-11-21T00:00:00Z',placements:g.state.players.map((p,i)=>({playerId:p.id,rank:p.id===playerId?1:i+2}))}];
 g.state.players.find(p=>p.id===playerId).inventory.push({id:'jar-reroll',name:'Reroll',type:'TOKEN',tokenDefinitionId:'reroll-token'});
 const initialBadges=Number(g.state.players.find(p=>p.id===playerId).badgePoints||0);
 const L=require('../victory-road-ledger'),values=[0,0];
 const start=L.start(g,{playerId,expectedVersion:g.version,requestId:'v2-start'},{now:'2026-11-21T00:00:01Z',random:()=>values.shift()});assert.equal(start.ok,true,start.reason);g.victoryRoad=start.ledger;
 const selected=L.select(g,{playerId,rollId:start.roll.id,expectedVersion:g.version,requestId:'v2-select'},{now:'2026-11-21T00:00:02Z',eligibility:()=>true,random:()=>.7});assert.equal(selected.ok,true,selected.reason);g.victoryRoad=selected.ledger;store.write(file,g);
 await evaluate('loadBackendState({renderAfter:false});');await evaluate('renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');
 await waitUntil('!!document.querySelector("[data-vr-command=draw-candies]")');await evaluate('document.querySelector("[data-vr-command=draw-candies]").click()');
 await waitUntil('!!document.querySelector("[data-vr-command=accept-spin]")');
 const batch=store.read(file).victoryRoad.rolls[0].candyBatch;assert.equal(batch.length,10);
 await reloadProduction(marker);await evaluate('renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-vr-command=accept-spin]")');assert.deepEqual(store.read(file).victoryRoad.rolls[0].candyBatch,batch);
 await evaluate('document.querySelector("[data-vr-command=reroll-spin]").click()');await waitUntil('state.interactionEvents.some(e=>e.payload?.victoryRoadRollId)');
 for(let n=0;n<6;n++){
  if(await evaluate('state.interactionEvents.find(e=>e.payload?.victoryRoadRollId)?.status!=="open"'))break;
  if(await evaluate('getCurrentLivePrompt().priorityComplete'))break;
  await evaluate('liveRefereeQaSeat=getCurrentLivePrompt().currentPriorityPlayerId;state.liveRefereeSelectedPlayerId=liveRefereeQaSeat;state.liveRefereeScreen="play";state.liveRefereeCollapsed=false;renderLiveRefereePanel()');
  const before=await evaluate('state.interactionEvents.find(e=>e.payload?.victoryRoadRollId).responses.length');
  assert.equal(await evaluate('!!document.querySelector("[data-live-referee-no-response]")'),true,await evaluate('document.getElementById("liveRefereePanel").textContent'));
  await evaluate('document.querySelector("[data-live-referee-no-response]").click()');
  await waitUntil(`state.interactionEvents.find(e=>e.payload?.victoryRoadRollId).responses.length>${before}`);
 }
 await waitUntil('state.interactionEvents.find(e=>e.payload?.victoryRoadRollId)?.status==="resolved"');
 assert.equal(store.read(file).victoryRoad.rolls[0].candyRevision,2);
 assert.equal(store.read(file).state.tokenConsumptions.filter(c=>c.tokenDefinitionId==='reroll-token').length,1);
 await evaluate('renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-vr-command=accept-spin]")');
 await evaluate('document.querySelector("[data-vr-command=accept-spin]").click()');await waitUntil('!!document.querySelector("[data-vr-command=claim]")');await evaluate('document.querySelector("[data-vr-command=claim]").click()');
 await waitUntil('!!document.querySelector("[data-vr-command=undo-reward]:not(:disabled)")');
 if(pack){const player=store.read(file).state.players.find(p=>p.id===playerId);assert.equal(player.badgePoints,initialBadges+1);assert.equal(player.inventory.filter(i=>i.sourceId===start.roll.id).length,3);}
 
 await evaluate('state.activePage="battlePhase";render();document.querySelector("[data-vr-saved]").click()');
 await waitUntil('!!document.querySelector("[data-vr-command=undo-reward]:not(:disabled)")');
 await evaluate('document.querySelector(".vr-claim").scrollIntoView({block:"center"})');
 const shot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,`../artifacts/${'v4-candy'}-picker.png`),Buffer.from(shot.data,'base64'));
 await evaluate('document.querySelector(".vr-shiny-grid input").click();document.querySelector("[data-vr-command=choose-shiny]").click()');
 await waitUntil('state.pokemonRecords.some(p=>p.shinySourceId)');
 await reloadProduction(marker);await evaluate('renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');
 await waitUntil('!!document.querySelector("[data-vr-command=undo-shiny]")');
 assert.equal(await evaluate('state.pokemonRecords.filter(p=>p.shinySourceId).length'),1);
 await evaluate('document.querySelector("[data-vr-command=undo-shiny]").click()');await waitUntil('!state.pokemonRecords.some(p=>p.shinySourceId)');
 assert.equal(store.read(file).victoryRoad.rolls[0].shinyStatus,'pending');
 await waitUntil('!!document.querySelector("[data-vr-command=undo-reward]:not(:disabled)")');await evaluate('document.querySelector("[data-vr-command=undo-reward]").click()');
 await waitUntil('!!document.querySelector("[data-vr-command=claim]") || [...document.querySelectorAll("[data-vr-message]")].some(e=>e.textContent)');assert.equal(await evaluate('[...document.querySelectorAll("[data-vr-message]")].map(e=>e.textContent).join("")'),'');assert.equal(store.read(file).victoryRoad.rolls[0].sliceId,'candy-jar');
 if(pack)assert.equal(store.read(file).state.players.find(p=>p.id===playerId).badgePoints,initialBadges);
 
 assertNoNewBrowserErrors(errorStart);
});
test('[V3-GATE] saved Gate controls declare a Reroll and render its Live Referee response flow',async()=>{
 const marker='v3-gate',errorStart=browserErrors.length;
 const gameId=await navigateProduction(controlStateFixture(marker),marker);await enableFixtureHost(gameId);await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation()');
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json'),g=store.read(file),playerId=g.state.activePlayerId;
 g.state.phaseState[`${g.state.series}:G${g.state.gym}`]={currentPhase:'battle-results',flowState:'victoryRoad'};g.state.interactionEvents=[];g.state.lingeringStatuses=[];
 g.state.gymResults=[{id:'v3-result',key:`${g.state.series}:G${g.state.gym}`,finalizedAt:'now',placements:g.state.players.map((p,i)=>({playerId:p.id,rank:p.id===playerId?1:i+2}))}];
 g.state.players.find(p=>p.id===playerId).inventory.push({id:'v3-reroll',name:'Reroll',type:'TOKEN',tokenDefinitionId:'reroll-token'});
 const started=require('../victory-road-ledger').start(g,{playerId,expectedVersion:g.version,requestId:'start'},{now:'now',random:()=>.7});assert.equal(started.ok,true,started.reason);g.victoryRoad=started.ledger;store.write(file,g);
 await evaluate('loadBackendState({renderAfter:false})');await evaluate('state.activePage="battlePhase";render();document.querySelector("[data-vr-saved]").click()');
 await waitUntil('!!document.querySelector("[data-vr-command=reroll-spin]")');await evaluate('document.querySelector("[data-vr-command=reroll-spin]").click()');
 await waitUntil('state.interactionEvents.some(e=>e.payload?.victoryRoadRollId)');
 await evaluate('renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');
 await waitUntil('document.querySelector("[data-vr-spins]").textContent.includes("Resolve responses")');
 await evaluate('state.liveRefereeCollapsed=false;renderLiveRefereePanel()');
 assert.match(await evaluate('document.getElementById("liveRefereePanel").textContent'),/Reroll/);
 assert.equal(store.read(file).state.tokenConsumptions.filter(c=>c.tokenDefinitionId==='reroll-token').length,1);
 await reloadProduction(marker);await evaluate('renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');
 await waitUntil('document.querySelector("[data-vr-spins]").textContent.includes("Resolve responses")');assert.equal(await evaluate('!!document.querySelector("[data-vr-command=accept-spin]")'),false);
 for(let n=0;n<6;n++){
  if(await evaluate('state.interactionEvents.find(e=>e.payload?.victoryRoadRollId)?.status!=="open"'))break;
  if(await evaluate('getCurrentLivePrompt().priorityComplete'))break;
  await evaluate('liveRefereeQaSeat=getCurrentLivePrompt().currentPriorityPlayerId;state.liveRefereeSelectedPlayerId=liveRefereeQaSeat;state.liveRefereeScreen="play";state.liveRefereeCollapsed=false;renderLiveRefereePanel()');
  const before=await evaluate('state.interactionEvents.find(e=>e.payload?.victoryRoadRollId).responses.length');
  assert.equal(await evaluate('!!document.querySelector("[data-live-referee-no-response]")'),true,await evaluate('document.getElementById("liveRefereePanel").textContent'));
  await evaluate('document.querySelector("[data-live-referee-no-response]").click()');
  await waitUntil(`state.interactionEvents.find(e=>e.payload?.victoryRoadRollId).responses.length>${before}`);
 }
 await waitUntil('state.interactionEvents.find(e=>e.payload?.victoryRoadRollId)?.status==="resolved"');
 await evaluate('renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-vr-command=accept-spin]")');
 await evaluate('document.querySelector("[data-vr-command=accept-spin]").click()');
 await waitUntil('document.querySelector("[data-vr-spins]").textContent.includes("Gate accepted")');
 assert.equal(store.read(file).victoryRoad.rolls[0].gateRevision,2);assert.equal(store.read(file).postRollWindows[0].status,'accepted');assertNoNewBrowserErrors(errorStart);
});
test('[V3-REWARD] saved Gate controls declare a Reroll and render its Live Referee response flow',async()=>{
 const marker='v3-reward',errorStart=browserErrors.length;
 const gameId=await navigateProduction(controlStateFixture(marker),marker);await enableFixtureHost(gameId);await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation()');
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json'),g=store.read(file),playerId=g.state.activePlayerId;
 g.state.phaseState[`${g.state.series}:G${g.state.gym}`]={currentPhase:'battle-results',flowState:'victoryRoad'};g.state.interactionEvents=[];g.state.lingeringStatuses=[];
 g.state.gymResults=[{id:'v3-result',key:`${g.state.series}:G${g.state.gym}`,finalizedAt:'now',placements:g.state.players.map((p,i)=>({playerId:p.id,rank:p.id===playerId?1:i+2}))}];
 g.state.players.find(p=>p.id===playerId).inventory.push({id:'v3-reroll',name:'Reroll',type:'TOKEN',tokenDefinitionId:'reroll-token'});
 const started=require('../victory-road-ledger').start(g,{playerId,expectedVersion:g.version,requestId:'start'},{now:'now',random:()=>0});assert.equal(started.ok,true,started.reason);g.victoryRoad=started.ledger;store.write(file,g);
 await evaluate('loadBackendState({renderAfter:false})');await evaluate('state.activePage="battlePhase";render();document.querySelector("[data-vr-saved]").click()');
 await waitUntil('!!document.querySelector("[data-vr-command=accept-spin]")');await evaluate('document.querySelector("[data-vr-command=accept-spin]").click()');try{await waitUntil('document.querySelector("[data-vr-spins]").textContent.includes("Gate accepted")||[...document.querySelectorAll("[data-vr-message]")].some(e=>e.textContent)');}catch{throw Error(JSON.stringify({roll:store.read(file).victoryRoad.rolls[0],html:await evaluate('document.querySelector("[data-vr-spins]").outerHTML')}));}assert.equal(await evaluate('!!document.querySelector("[data-vr-command=draw-reward]")'),true,await evaluate('document.querySelector("[data-vr-spins]").outerHTML'));await evaluate('document.querySelector("[data-vr-command=draw-reward]").click()');await waitUntil('document.querySelector("[data-vr-command=reroll-spin]")?.dataset.spinStage==="slice"');
 await waitUntil('!!document.querySelector("[data-vr-command=reroll-spin]")');await evaluate('document.querySelector("[data-vr-command=reroll-spin]").click()');
 await waitUntil('state.interactionEvents.some(e=>e.payload?.victoryRoadRollId)');
 await evaluate('renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');
 await waitUntil('document.querySelector("[data-vr-spins]").textContent.includes("Resolve responses")');
 await evaluate('state.liveRefereeCollapsed=false;renderLiveRefereePanel()');
 assert.match(await evaluate('document.getElementById("liveRefereePanel").textContent'),/Reroll/);
 assert.equal(store.read(file).state.tokenConsumptions.filter(c=>c.tokenDefinitionId==='reroll-token').length,1);
 await reloadProduction(marker);await evaluate('renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');
 await waitUntil('document.querySelector("[data-vr-spins]").textContent.includes("Resolve responses")');assert.equal(await evaluate('!!document.querySelector("[data-vr-command=accept-spin]")'),false);
 for(let n=0;n<6;n++){
  if(await evaluate('state.interactionEvents.find(e=>e.payload?.victoryRoadRollId)?.status!=="open"'))break;
  if(await evaluate('getCurrentLivePrompt().priorityComplete'))break;
  await evaluate('liveRefereeQaSeat=getCurrentLivePrompt().currentPriorityPlayerId;state.liveRefereeSelectedPlayerId=liveRefereeQaSeat;state.liveRefereeScreen="play";state.liveRefereeCollapsed=false;renderLiveRefereePanel()');
  const before=await evaluate('state.interactionEvents.find(e=>e.payload?.victoryRoadRollId).responses.length');
  assert.equal(await evaluate('!!document.querySelector("[data-live-referee-no-response]")'),true,await evaluate('document.getElementById("liveRefereePanel").textContent'));
  await evaluate('document.querySelector("[data-live-referee-no-response]").click()');
  await waitUntil(`state.interactionEvents.find(e=>e.payload?.victoryRoadRollId).responses.length>${before}`);
 }
 await waitUntil('state.interactionEvents.find(e=>e.payload?.victoryRoadRollId)?.status==="resolved"');
 await evaluate('renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-vr-command=accept-spin]")');
 await evaluate('document.querySelector("[data-vr-command=accept-spin]").click()');
 await waitUntil('document.querySelector("[data-vr-spins]").textContent.includes("Reward accepted")');
 assert.equal(store.read(file).victoryRoad.rolls[0].sliceRevision,2);assert.equal(store.read(file).postRollWindows.find(w=>w.source.stage==='slice').status,'accepted');const reward=store.read(file).victoryRoad.rolls[0].sliceId;
 if(['action-replay','lake-of-rage','battle-certification','ace-pass','intensive-training','power-level','rare-candy-xl'].includes(reward)){
  await waitUntil('!!document.querySelector("[data-training-pokemon]")');
  const count=reward==='action-replay'?3:['lake-of-rage','intensive-training'].includes(reward)?2:1;
  for(let n=0;n<count;n++){await evaluate('document.querySelector("[data-training-pokemon]").click()');if(['action-replay','intensive-training'].includes(reward))await evaluate('document.querySelector("[data-training-move]").click()');}
  await evaluate('document.querySelector("[data-training-confirm]").click()');await waitUntil('!!document.querySelector("[data-training-undo]")');
 }else{
  if(reward==='candy-jar'){await evaluate('document.querySelector("[data-vr-command=draw-candies]").click()');await waitUntil('document.querySelector("[data-vr-command=accept-spin]")?.dataset.spinStage==="candy"');await evaluate('document.querySelector("[data-vr-command=accept-spin]").click()');}
  await waitUntil('!!document.querySelector("[data-vr-command=claim]")');await evaluate('document.querySelector("[data-vr-command=claim]").click()');await waitUntil('!!document.querySelector("[data-vr-command=undo-reward]")');
 }
 assert.equal(store.read(file).victoryRoad.rolls[0].rewardStatus,'completed');
 await reloadProduction(marker);assert.equal(store.read(file).victoryRoad.rolls[0].rewardStatus,'completed');assertNoNewBrowserErrors(errorStart);
});
test('[V3-DISCOVERY] saved Gate controls declare a Reroll and render its Live Referee response flow',async()=>{
 const marker='v3-discovery',errorStart=browserErrors.length;
 const gameId=await navigateProduction(controlStateFixture(marker),marker);await enableFixtureHost(gameId);await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation()');
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json'),g=store.read(file),playerId=g.state.activePlayerId;
 g.state.phaseState[`${g.state.series}:G${g.state.gym}`]={currentPhase:'battle-results',flowState:'victoryRoad'};g.state.interactionEvents=[];g.state.lingeringStatuses=[];
 g.state.gymResults=[{id:'v3-result',key:`${g.state.series}:G${g.state.gym}`,finalizedAt:'now',placements:g.state.players.map((p,i)=>({playerId:p.id,rank:p.id===playerId?1:i+2}))}];
 g.state.players.find(p=>p.id===playerId).inventory.push({id:'v3-reroll',name:'Reroll',type:'TOKEN',tokenDefinitionId:'reroll-token'});
 const started=require('../victory-road-ledger').start(g,{playerId,expectedVersion:g.version,requestId:'start'},{now:'now',random:()=>.2});assert.equal(started.ok,true,started.reason);g.victoryRoad=started.ledger;store.write(file,g);
 await evaluate('loadBackendState({renderAfter:false})');await evaluate('state.activePage="battlePhase";render();document.querySelector("[data-vr-saved]").click()');
 await waitUntil('!!document.querySelector("[data-vr-command=accept-spin]")');await evaluate('document.querySelector("[data-vr-command=accept-spin]").click()');try{await waitUntil('document.querySelector("[data-vr-spins]").textContent.includes("Gate accepted")||[...document.querySelectorAll("[data-vr-message]")].some(e=>e.textContent)');}catch{throw Error(JSON.stringify({roll:store.read(file).victoryRoad.rolls[0],html:await evaluate('document.querySelector("[data-vr-spins]").outerHTML')}));}assert.equal(await evaluate('!!document.querySelector("[data-vr-command=draw-reward]")'),true,await evaluate('document.querySelector("[data-vr-spins]").outerHTML'));await evaluate('document.querySelector("[data-vr-command=draw-reward]").click()');await waitUntil('document.querySelector("[data-vr-command=reroll-spin]")?.dataset.spinStage==="slice"');
 await waitUntil('!!document.querySelector("[data-vr-command=reroll-spin]")');await evaluate('document.querySelector("[data-vr-command=reroll-spin]").click()');
 await waitUntil('state.interactionEvents.some(e=>e.payload?.victoryRoadRollId)');
 await evaluate('renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');
 await waitUntil('document.querySelector("[data-vr-spins]").textContent.includes("Resolve responses")');
 await evaluate('state.liveRefereeCollapsed=false;renderLiveRefereePanel()');
 assert.match(await evaluate('document.getElementById("liveRefereePanel").textContent'),/Reroll/);
 assert.equal(store.read(file).state.tokenConsumptions.filter(c=>c.tokenDefinitionId==='reroll-token').length,1);
 await reloadProduction(marker);await evaluate('renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');
 await waitUntil('document.querySelector("[data-vr-spins]").textContent.includes("Resolve responses")');assert.equal(await evaluate('!!document.querySelector("[data-vr-command=accept-spin]")'),false);
 for(let n=0;n<6;n++){
  if(await evaluate('state.interactionEvents.find(e=>e.payload?.victoryRoadRollId)?.status!=="open"'))break;
  if(await evaluate('getCurrentLivePrompt().priorityComplete'))break;
  await evaluate('liveRefereeQaSeat=getCurrentLivePrompt().currentPriorityPlayerId;state.liveRefereeSelectedPlayerId=liveRefereeQaSeat;state.liveRefereeScreen="play";state.liveRefereeCollapsed=false;renderLiveRefereePanel()');
  const before=await evaluate('state.interactionEvents.find(e=>e.payload?.victoryRoadRollId).responses.length');
  assert.equal(await evaluate('!!document.querySelector("[data-live-referee-no-response]")'),true,await evaluate('document.getElementById("liveRefereePanel").textContent'));
  await evaluate('document.querySelector("[data-live-referee-no-response]").click()');
  await waitUntil(`state.interactionEvents.find(e=>e.payload?.victoryRoadRollId).responses.length>${before}`);
 }
 await waitUntil('state.interactionEvents.find(e=>e.payload?.victoryRoadRollId)?.status==="resolved"');
 await evaluate('renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-vr-command=accept-spin]")');
 await evaluate('document.querySelector("[data-vr-command=accept-spin]").click()');
 await waitUntil('document.querySelector("[data-vr-spins]").textContent.includes("Reward accepted")');
 assert.equal(store.read(file).victoryRoad.rolls[0].sliceRevision,2);assert.equal(store.read(file).postRollWindows.find(w=>w.source.stage==='slice').status,'accepted');const reward=store.read(file).victoryRoad.rolls[0].sliceId;
 assert.equal(store.read(file).victoryRoad.rolls[0].gateId,'discovery');
 assert.ok(require('../victory-road-runtime').slicePool('discovery',1).some(s=>s.id===reward));
 await reloadProduction(marker);
 assert.equal(store.read(file).victoryRoad.rolls[0].sliceId,reward);
 assertNoNewBrowserErrors(errorStart);
});


test('[V3-MASTERY] saved Gate controls declare a Reroll and render its Live Referee response flow',async()=>{
 const marker='v3-mastery',errorStart=browserErrors.length;
 const gameId=await navigateProduction(controlStateFixture(marker),marker);await enableFixtureHost(gameId);await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation()');
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json'),g=store.read(file),playerId=g.state.activePlayerId;
 g.state.phaseState[`${g.state.series}:G${g.state.gym}`]={currentPhase:'battle-results',flowState:'victoryRoad'};g.state.interactionEvents=[];g.state.lingeringStatuses=[];
 g.state.gymResults=[{id:'v3-result',key:`${g.state.series}:G${g.state.gym}`,finalizedAt:'now',placements:g.state.players.map((p,i)=>({playerId:p.id,rank:p.id===playerId?1:i+2}))}];
 for(const [i,name] of ['Abra','Pikachu','Lucario'].entries())g.state.pokemonRecords.push({id:'mastery-target-'+i,name,trainerId:playerId,status:'Active',rosterType:'Active',naturalTier:'Safari',effectBuffs:[]});
 g.state.players.find(p=>p.id===playerId).inventory.push({id:'v3-reroll',name:'Reroll',type:'TOKEN',tokenDefinitionId:'reroll-token'});
 const started=require('../victory-road-ledger').start(g,{playerId,expectedVersion:g.version,requestId:'start'},{now:'now',random:()=>.36});assert.equal(started.ok,true,started.reason);g.victoryRoad=started.ledger;store.write(file,g);
 await evaluate('loadBackendState({renderAfter:false})');await evaluate('state.activePage="battlePhase";render();document.querySelector("[data-vr-saved]").click()');
 await waitUntil('!!document.querySelector("[data-vr-command=accept-spin]")');await evaluate('document.querySelector("[data-vr-command=accept-spin]").click()');try{await waitUntil('document.querySelector("[data-vr-spins]").textContent.includes("Gate accepted")||[...document.querySelectorAll("[data-vr-message]")].some(e=>e.textContent)');}catch{throw Error(JSON.stringify({roll:store.read(file).victoryRoad.rolls[0],html:await evaluate('document.querySelector("[data-vr-spins]").outerHTML')}));}assert.equal(await evaluate('!!document.querySelector("[data-vr-command=draw-reward]")'),true,await evaluate('document.querySelector("[data-vr-spins]").outerHTML'));await evaluate('document.querySelector("[data-vr-command=draw-reward]").click()');await waitUntil('document.querySelector("[data-vr-command=reroll-spin]")?.dataset.spinStage==="slice"');
 await waitUntil('!!document.querySelector("[data-vr-command=reroll-spin]")');await evaluate('document.querySelector("[data-vr-command=reroll-spin]").click()');
 await waitUntil('state.interactionEvents.some(e=>e.payload?.victoryRoadRollId)');
 await evaluate('renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');
 await waitUntil('document.querySelector("[data-vr-spins]").textContent.includes("Resolve responses")');
 await evaluate('state.liveRefereeCollapsed=false;renderLiveRefereePanel()');
 assert.match(await evaluate('document.getElementById("liveRefereePanel").textContent'),/Reroll/);
 assert.equal(store.read(file).state.tokenConsumptions.filter(c=>c.tokenDefinitionId==='reroll-token').length,1);
 await reloadProduction(marker);await evaluate('renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');
 await waitUntil('document.querySelector("[data-vr-spins]").textContent.includes("Resolve responses")');assert.equal(await evaluate('!!document.querySelector("[data-vr-command=accept-spin]")'),false);
 for(let n=0;n<6;n++){
  if(await evaluate('state.interactionEvents.find(e=>e.payload?.victoryRoadRollId)?.status!=="open"'))break;
  if(await evaluate('getCurrentLivePrompt().priorityComplete'))break;
  await evaluate('liveRefereeQaSeat=getCurrentLivePrompt().currentPriorityPlayerId;state.liveRefereeSelectedPlayerId=liveRefereeQaSeat;state.liveRefereeScreen="play";state.liveRefereeCollapsed=false;renderLiveRefereePanel()');
  const before=await evaluate('state.interactionEvents.find(e=>e.payload?.victoryRoadRollId).responses.length');
  assert.equal(await evaluate('!!document.querySelector("[data-live-referee-no-response]")'),true,await evaluate('document.getElementById("liveRefereePanel").textContent'));
  await evaluate('document.querySelector("[data-live-referee-no-response]").click()');
  await waitUntil(`state.interactionEvents.find(e=>e.payload?.victoryRoadRollId).responses.length>${before}`);
 }
 await waitUntil('state.interactionEvents.find(e=>e.payload?.victoryRoadRollId)?.status==="resolved"');
 await evaluate('renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-vr-command=accept-spin]")');
 await evaluate('document.querySelector("[data-vr-command=accept-spin]").click()');
 await waitUntil('document.querySelector("[data-vr-spins]").textContent.includes("Reward accepted")');
 assert.equal(store.read(file).victoryRoad.rolls[0].sliceRevision,2);assert.equal(store.read(file).postRollWindows.find(w=>w.source.stage==='slice').status,'accepted');const reward=store.read(file).victoryRoad.rolls[0].sliceId;
 assert.equal(store.read(file).victoryRoad.rolls[0].gateId,'mastery');
 assert.ok(require('../victory-road-runtime').slicePool('mastery',1).some(s=>s.id===reward));
 await reloadProduction(marker);
 assert.equal(store.read(file).victoryRoad.rolls[0].sliceId,reward);
 assertNoNewBrowserErrors(errorStart);
});

for(const sliceId of ['action-replay','lake-of-rage','battle-certification','ace-pass','intensive-training','power-level','rare-candy-xl'])test(`[V4-TRAINING] ${sliceId} choices apply, reload and reverse through production controls`,async()=>{
 const marker='v4-'+sliceId,errorStart=browserErrors.length,gameId=await navigateProduction(controlStateFixture(marker),marker);await enableFixtureHost(gameId);await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation()');
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json'),g=store.read(file),playerId=g.state.activePlayerId;
 if(sliceId==='power-level')g.state.gym=9;
 g.state.phaseState[`${g.state.series}:G${g.state.gym}`]={currentPhase:'battle-results',flowState:'victoryRoad'};g.state.interactionEvents=[];g.state.lingeringStatuses=[];
 g.state.gymResults=[{id:'training-result',key:`${g.state.series}:G${g.state.gym}`,finalizedAt:'now',placements:g.state.players.map((p,i)=>({playerId:p.id,rank:p.id===playerId?1:i+2}))}];
 const L=require('../victory-road-ledger'),draws=[0,sliceId==='action-replay'?0:.99],start=L.start(g,{playerId,expectedVersion:g.version,requestId:'start'},{now:'now',random:()=>draws.shift()});assert.equal(start.ok,true,start.reason);g.victoryRoad=start.ledger;
 const selected=L.select(g,{playerId,rollId:start.roll.id,expectedVersion:g.version,requestId:'select'},{now:'now',eligibility:()=>true,random:()=>sliceId==='action-replay'?.01:sliceId==='battle-certification'?.55:sliceId==='ace-pass'?.62:sliceId==='intensive-training'?.8:sliceId==='power-level'?.9:sliceId==='rare-candy-xl'?.99:.3});assert.equal(selected.ok,true,selected.reason);g.victoryRoad=selected.ledger;assert.equal(selected.roll.sliceId,sliceId);store.write(file,g);
 await evaluate('loadBackendState({renderAfter:false})');await evaluate('state.activePage="battlePhase";render();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-training-pokemon]")');
 for(let i=0;i<(sliceId==='action-replay'?3:['battle-certification','ace-pass','power-level','rare-candy-xl'].includes(sliceId)?1:2);i++){
  await evaluate('document.querySelector("[data-training-pokemon]").click()');if(['action-replay','intensive-training'].includes(sliceId))await evaluate('document.querySelector("[data-training-move]").click()');
 }
 await evaluate('document.querySelector("[data-vr-training]").scrollIntoView({block:"center"})');const choicesShot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,`../artifacts/v4-${sliceId}-choices.png`),Buffer.from(choicesShot.data,'base64'));
 await evaluate('document.querySelector("[data-training-confirm]").click()');await waitUntil('!!document.querySelector("[data-training-undo]")');
 const awarded=store.read(file),grant=awarded.victoryRoad.grants[0];assert.equal(grant.choices.length,sliceId==='action-replay'?3:['battle-certification','ace-pass','power-level','rare-candy-xl'].includes(sliceId)?1:2);assert.equal(awarded.victoryRoad.rolls[0].rewardStatus,'completed');
 await evaluate('document.querySelector("[data-vr-training]").scrollIntoView({block:"center"})');const shot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,`../artifacts/v4-${sliceId}.png`),Buffer.from(shot.data,'base64'));
 await reloadProduction(marker);await evaluate('renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-training-undo]")');
 if(sliceId==='action-replay'){
  await evaluate('document.querySelector("[data-vr-claims] input").click();document.querySelector("[data-vr-command=choose-shiny]").click()');await waitUntil('state.pokemonRecords.some(p=>p.shinySourceId)');
  // Reopen the saved result after the cosmetic completes: training undo is
  // dependency-aware and must not silently remove a later Shiny decision.
  await waitUntil('!!document.querySelector("[data-vr-command=undo-shiny]")');await evaluate('document.querySelector("[data-vr-command=undo-shiny]").click()');await waitUntil('!state.pokemonRecords.some(p=>p.shinySourceId)');
  await evaluate('loadBackendState({renderAfter:false})');await evaluate('renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-training-undo]")');
 }
 await evaluate('document.querySelector("[data-training-undo]").click()');await waitUntil('!!document.querySelector("[data-training-confirm]")');
 const undone=store.read(file);assert.equal(undone.victoryRoad.rolls[0].rewardStatus,'pending');for(const p of grant.trainingPatch.before)assert.deepEqual(undone.state.pokemonRecords.find(r=>r.id===p.id),p);assertNoNewBrowserErrors(errorStart);
});
for(const sliceId of ['move-injection','almost-any-ability'])test(`[V4-MASTERY] ${sliceId} choices apply, reload and reverse through production controls`,async()=>{
 const marker='v4-'+sliceId,errorStart=browserErrors.length,gameId=await navigateProduction(controlStateFixture(marker),marker);await enableFixtureHost(gameId);await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation()');
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json'),g=store.read(file),playerId=g.state.activePlayerId;
 if(sliceId==='power-level')g.state.gym=9;
 g.state.phaseState[`${g.state.series}:G${g.state.gym}`]={currentPhase:'battle-results',flowState:'victoryRoad'};g.state.interactionEvents=[];g.state.lingeringStatuses=[];
 g.state.gymResults=[{id:'training-result',key:`${g.state.series}:G${g.state.gym}`,finalizedAt:'now',placements:g.state.players.map((p,i)=>({playerId:p.id,rank:p.id===playerId?1:i+2}))}];
 const L=require('../victory-road-ledger'),draws=[.36,sliceId==='move-injection'?0:.99],start=L.start(g,{playerId,expectedVersion:g.version,requestId:'start'},{now:'now',random:()=>draws.shift()});assert.equal(start.ok,true,start.reason);g.victoryRoad=start.ledger;
 const selected=L.select(g,{playerId,rollId:start.roll.id,expectedVersion:g.version,requestId:'select'},{now:'now',eligibility:()=>true,random:()=>sliceId==='move-injection'?.01:.07});assert.equal(selected.ok,true,selected.reason);g.victoryRoad=selected.ledger;assert.equal(selected.roll.sliceId,sliceId);store.write(file,g);
 await evaluate('loadBackendState({renderAfter:false})');await evaluate('state.activePage="battlePhase";render();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-training-pokemon]")');
 for(let i=0;i<(1);i++){
  await evaluate('document.querySelector("[data-training-pokemon]").click()');await evaluate('document.querySelector("[data-training-move]").click()');
 }
 await evaluate('document.querySelector("[data-vr-training]").scrollIntoView({block:"center"})');const choicesShot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,`../artifacts/v4-${sliceId}-choices.png`),Buffer.from(choicesShot.data,'base64'));
 await evaluate('document.querySelector("[data-training-confirm]").click()');await waitUntil('!!document.querySelector("[data-training-undo]")');
 const awarded=store.read(file),grant=awarded.victoryRoad.grants[0];assert.equal(grant.choices.length,1);assert.equal(awarded.victoryRoad.rolls[0].rewardStatus,'completed');
 await evaluate('document.querySelector("[data-vr-training]").scrollIntoView({block:"center"})');const shot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,`../artifacts/v4-${sliceId}.png`),Buffer.from(shot.data,'base64'));
 await reloadProduction(marker);await evaluate('renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-training-undo]")');
 if(sliceId==='move-injection'){
  await evaluate('document.querySelector("[data-vr-claims] input").click();document.querySelector("[data-vr-command=choose-shiny]").click()');await waitUntil('state.pokemonRecords.some(p=>p.shinySourceId)');
  // Reopen the saved result after the cosmetic completes: training undo is
  // dependency-aware and must not silently remove a later Shiny decision.
  await waitUntil('!!document.querySelector("[data-vr-command=undo-shiny]")');await evaluate('document.querySelector("[data-vr-command=undo-shiny]").click()');await waitUntil('!state.pokemonRecords.some(p=>p.shinySourceId)');
  await evaluate('loadBackendState({renderAfter:false})');await evaluate('renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-training-undo]")');
 }
 await evaluate('document.querySelector("[data-training-undo]").click()');await waitUntil('!!document.querySelector("[data-training-confirm]")');
 const undone=store.read(file);assert.equal(undone.victoryRoad.rolls[0].rewardStatus,'pending');for(const p of grant.trainingPatch.before)assert.deepEqual(undone.state.pokemonRecords.find(r=>r.id===p.id),p);assertNoNewBrowserErrors(errorStart);
});
for(const sliceId of ['stab-technique'])test(`[V4-STAB] ${sliceId} choices apply, reload and reverse through production controls`,async()=>{
 const marker='v4-'+sliceId,errorStart=browserErrors.length,gameId=await navigateProduction(controlStateFixture(marker),marker);await enableFixtureHost(gameId);await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation()');
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json'),g=store.read(file),playerId=g.state.activePlayerId;
 if(sliceId==='power-level')g.state.gym=9;
 g.state.phaseState[`${g.state.series}:G${g.state.gym}`]={currentPhase:'battle-results',flowState:'victoryRoad'};g.state.interactionEvents=[];g.state.lingeringStatuses=[];
 g.state.gymResults=[{id:'training-result',key:`${g.state.series}:G${g.state.gym}`,finalizedAt:'now',placements:g.state.players.map((p,i)=>({playerId:p.id,rank:p.id===playerId?1:i+2}))}];
 const L=require('../victory-road-ledger'),draws=[.36,sliceId==='move-injection'?0:.99],start=L.start(g,{playerId,expectedVersion:g.version,requestId:'start'},{now:'now',random:()=>draws.shift()});assert.equal(start.ok,true,start.reason);g.victoryRoad=start.ledger;
 const selected=L.select(g,{playerId,rollId:start.roll.id,expectedVersion:g.version,requestId:'select'},{now:'now',eligibility:()=>true,random:()=>.7});assert.equal(selected.ok,true,selected.reason);g.victoryRoad=selected.ledger;assert.equal(selected.roll.sliceId,sliceId);store.write(file,g);
 await evaluate('loadBackendState({renderAfter:false})');await evaluate('state.activePage="battlePhase";render();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-training-pokemon]")');
 for(let i=0;i<(1);i++){
  await evaluate('document.querySelector("[data-training-pokemon]").click()');await evaluate('document.querySelector("[data-training-move]").click()');
 }
 await evaluate('document.querySelector("[data-vr-training]").scrollIntoView({block:"center"})');const choicesShot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,`../artifacts/v4-${sliceId}-choices.png`),Buffer.from(choicesShot.data,'base64'));
 await evaluate('document.querySelector("[data-training-confirm]").click()');await waitUntil('!!document.querySelector("[data-training-undo]")');
 const awarded=store.read(file),grant=awarded.victoryRoad.grants[0];assert.equal(grant.choices.length,1);assert.equal(awarded.victoryRoad.rolls[0].rewardStatus,'completed');
 await evaluate('document.querySelector("[data-vr-training]").scrollIntoView({block:"center"})');const shot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,`../artifacts/v4-${sliceId}.png`),Buffer.from(shot.data,'base64'));
 await reloadProduction(marker);await evaluate('renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-training-undo]")');
 if(sliceId==='move-injection'){
  await evaluate('document.querySelector("[data-vr-claims] input").click();document.querySelector("[data-vr-command=choose-shiny]").click()');await waitUntil('state.pokemonRecords.some(p=>p.shinySourceId)');
  // Reopen the saved result after the cosmetic completes: training undo is
  // dependency-aware and must not silently remove a later Shiny decision.
  await waitUntil('!!document.querySelector("[data-vr-command=undo-shiny]")');await evaluate('document.querySelector("[data-vr-command=undo-shiny]").click()');await waitUntil('!state.pokemonRecords.some(p=>p.shinySourceId)');
  await evaluate('loadBackendState({renderAfter:false})');await evaluate('renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-training-undo]")');
 }
 await evaluate('document.querySelector("[data-training-undo]").click()');await waitUntil('!!document.querySelector("[data-training-confirm]")');
 const undone=store.read(file);assert.equal(undone.victoryRoad.rolls[0].rewardStatus,'pending');for(const p of grant.trainingPatch.before)assert.deepEqual(undone.state.pokemonRecords.find(r=>r.id===p.id),p);assertNoNewBrowserErrors(errorStart);
});
for(const sliceId of ['masterpiece'])test(`[V4-MASTERPIECE] ${sliceId} choices apply, reload and reverse through production controls`,async()=>{
 const marker='v4-'+sliceId,errorStart=browserErrors.length,gameId=await navigateProduction(controlStateFixture(marker),marker);await enableFixtureHost(gameId);await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation()');
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json'),g=store.read(file),playerId=g.state.activePlayerId;
 g.state.players.find(p=>p.id===playerId).balance=6000;
 g.state.phaseState[`${g.state.series}:G${g.state.gym}`]={currentPhase:'battle-results',flowState:'victoryRoad'};g.state.interactionEvents=[];g.state.lingeringStatuses=[];
 g.state.gymResults=[{id:'training-result',key:`${g.state.series}:G${g.state.gym}`,finalizedAt:'now',placements:g.state.players.map((p,i)=>({playerId:p.id,rank:p.id===playerId?1:i+2}))}];
 const L=require('../victory-road-ledger'),draws=[.36,sliceId==='move-injection'?0:.99],start=L.start(g,{playerId,expectedVersion:g.version,requestId:'start'},{now:'now',random:()=>draws.shift()});assert.equal(start.ok,true,start.reason);g.victoryRoad=start.ledger;
 const selected=L.select(g,{playerId,rollId:start.roll.id,expectedVersion:g.version,requestId:'select'},{now:'now',eligibility:()=>true,random:()=>.999});assert.equal(selected.ok,true,selected.reason);g.victoryRoad=selected.ledger;assert.equal(selected.roll.sliceId,sliceId);store.write(file,g);
 await evaluate('loadBackendState({renderAfter:false})');await evaluate('state.activePage="battlePhase";render();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-master-pokemon]")');
 await evaluate('document.querySelector("[data-master-mode=both]").click()');
 for(let i=0;i<(1);i++){
  await evaluate('document.querySelector("[data-master-pokemon]").click()');await evaluate('document.querySelector("[data-master-trait]").click()');await evaluate('document.querySelector("[data-master-trait]").click()');
 }
 await evaluate('document.querySelector("[data-vr-training]").scrollIntoView({block:"center"})');const choicesShot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,`../artifacts/v4-${sliceId}-choices.png`),Buffer.from(choicesShot.data,'base64'));
 await evaluate('document.querySelector("[data-master-confirm]").click()');await waitUntil('!!document.querySelector("[data-master-undo]")');
 const awarded=store.read(file),grant=awarded.victoryRoad.grants[0];assert.equal(grant.choices.length,1);assert.equal(awarded.state.players.find(p=>p.id===playerId).balance,1000);assert.equal(awarded.victoryRoad.rolls[0].rewardStatus,'completed');
 await evaluate('document.querySelector("[data-vr-training]").scrollIntoView({block:"center"})');const shot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,`../artifacts/v4-${sliceId}.png`),Buffer.from(shot.data,'base64'));
 await reloadProduction(marker);await evaluate('renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-master-undo]")');
 if(sliceId==='move-injection'){
  await evaluate('document.querySelector("[data-vr-claims] input").click();document.querySelector("[data-vr-command=choose-shiny]").click()');await waitUntil('state.pokemonRecords.some(p=>p.shinySourceId)');
  // Reopen the saved result after the cosmetic completes: training undo is
  // dependency-aware and must not silently remove a later Shiny decision.
  await waitUntil('!!document.querySelector("[data-vr-command=undo-shiny]")');await evaluate('document.querySelector("[data-vr-command=undo-shiny]").click()');await waitUntil('!state.pokemonRecords.some(p=>p.shinySourceId)');
  await evaluate('loadBackendState({renderAfter:false})');await evaluate('renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-master-undo]")');
 }
 await evaluate('document.querySelector("[data-master-undo]").click()');await waitUntil('!!document.querySelector("[data-master-confirm]")');
 const undone=store.read(file);assert.equal(undone.state.players.find(p=>p.id===playerId).balance,6000);assert.equal(undone.victoryRoad.rolls[0].rewardStatus,'pending');for(const p of grant.trainingPatch.before)assert.deepEqual(undone.state.pokemonRecords.find(r=>r.id===p.id),p);assertNoNewBrowserErrors(errorStart);
});
for(const sliceId of ['tera-crown'])test(`[V4-TERA] ${sliceId} choices apply, reload and reverse through production controls`,async()=>{
 const marker='v4-'+sliceId,errorStart=browserErrors.length,gameId=await navigateProduction(controlStateFixture(marker),marker);await enableFixtureHost(gameId);await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation()');
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json'),g=store.read(file),playerId=g.state.activePlayerId;
 if(sliceId==='power-level')g.state.gym=9;
 g.state.phaseState[`${g.state.series}:G${g.state.gym}`]={currentPhase:'battle-results',flowState:'victoryRoad'};g.state.interactionEvents=[];g.state.lingeringStatuses=[];
 g.state.gymResults=[{id:'training-result',key:`${g.state.series}:G${g.state.gym}`,finalizedAt:'now',placements:g.state.players.map((p,i)=>({playerId:p.id,rank:p.id===playerId?1:i+2}))}];
 const L=require('../victory-road-ledger'),draws=[.36,sliceId==='move-injection'?0:.99],start=L.start(g,{playerId,expectedVersion:g.version,requestId:'start'},{now:'now',random:()=>draws.shift()});assert.equal(start.ok,true,start.reason);g.victoryRoad=start.ledger;
 const selected=L.select(g,{playerId,rollId:start.roll.id,expectedVersion:g.version,requestId:'select'},{now:'now',eligibility:()=>true,random:()=>.9});assert.equal(selected.ok,true,selected.reason);g.victoryRoad=selected.ledger;assert.equal(selected.roll.sliceId,sliceId);store.write(file,g);
 await evaluate('loadBackendState({renderAfter:false})');await evaluate('state.activePage="battlePhase";render();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-training-pokemon]")');
 for(let i=0;i<(1);i++){
  await evaluate('document.querySelector("[data-training-pokemon]").click()');
 }
 await evaluate('document.querySelector("[data-vr-training]").scrollIntoView({block:"center"})');const choicesShot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,`../artifacts/v4-${sliceId}-choices.png`),Buffer.from(choicesShot.data,'base64'));
 await evaluate('document.querySelector("[data-training-confirm]").click()');await waitUntil('!!document.querySelector("[data-training-undo]")');
 const awarded=store.read(file),grant=awarded.victoryRoad.grants[0];assert.equal(grant.choices.length,1);assert.equal(awarded.victoryRoad.rolls[0].rewardStatus,'completed');
 await evaluate('document.querySelector("[data-vr-training]").scrollIntoView({block:"center"})');const shot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,`../artifacts/v4-${sliceId}.png`),Buffer.from(shot.data,'base64'));
 await reloadProduction(marker);await evaluate('renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-training-undo]")');
 if(sliceId==='move-injection'){
  await evaluate('document.querySelector("[data-vr-claims] input").click();document.querySelector("[data-vr-command=choose-shiny]").click()');await waitUntil('state.pokemonRecords.some(p=>p.shinySourceId)');
  // Reopen the saved result after the cosmetic completes: training undo is
  // dependency-aware and must not silently remove a later Shiny decision.
  await waitUntil('!!document.querySelector("[data-vr-command=undo-shiny]")');await evaluate('document.querySelector("[data-vr-command=undo-shiny]").click()');await waitUntil('!state.pokemonRecords.some(p=>p.shinySourceId)');
  await evaluate('loadBackendState({renderAfter:false})');await evaluate('renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-training-undo]")');
 }
 await evaluate('document.querySelector("[data-training-undo]").click()');await waitUntil('!!document.querySelector("[data-training-confirm]")');
 const undone=store.read(file);assert.equal(undone.victoryRoad.rolls[0].rewardStatus,'pending');for(const p of grant.trainingPatch.before)assert.deepEqual(undone.state.pokemonRecords.find(r=>r.id===p.id),p);assertNoNewBrowserErrors(errorStart);
});
for(const sliceId of ['inheritance'])test(`[V4-INHERITANCE] ${sliceId} choices apply, reload and reverse through production controls`,async()=>{
 const marker='v4-'+sliceId,errorStart=browserErrors.length,gameId=await navigateProduction(controlStateFixture(marker),marker);await enableFixtureHost(gameId);await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation()');
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json'),g=store.read(file),playerId=g.state.activePlayerId;
 if(sliceId==='power-level')g.state.gym=9;
 g.state.phaseState[`${g.state.series}:G${g.state.gym}`]={currentPhase:'battle-results',flowState:'victoryRoad'};g.state.interactionEvents=[];g.state.lingeringStatuses=[];
 g.state.gymResults=[{id:'training-result',key:`${g.state.series}:G${g.state.gym}`,finalizedAt:'now',placements:g.state.players.map((p,i)=>({playerId:p.id,rank:p.id===playerId?1:i+2}))}];
 g.state.pokemonRecords.push({id:'inheritance-recipient',name:'Lucario',trainerId:playerId,status:'Active',rosterType:'Active',effectBuffs:[]});
 const L=require('../victory-road-ledger'),draws=[.36,sliceId==='move-injection'?0:.99],start=L.start(g,{playerId,expectedVersion:g.version,requestId:'start'},{now:'now',random:()=>draws.shift()});assert.equal(start.ok,true,start.reason);g.victoryRoad=start.ledger;
 const selected=L.select(g,{playerId,rollId:start.roll.id,expectedVersion:g.version,requestId:'select'},{now:'now',eligibility:()=>true,random:()=>.12});assert.equal(selected.ok,true,selected.reason);g.victoryRoad=selected.ledger;assert.equal(selected.roll.sliceId,sliceId);store.write(file,g);
 await evaluate('loadBackendState({renderAfter:false})');await evaluate('state.activePage="battlePhase";render();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-inherit-pokemon]")');
 for(let i=0;i<(1);i++){
  await evaluate('document.querySelector("[data-inherit-pokemon]").click()');await evaluate('document.querySelector("[data-inherit-pokemon]").click()');
 }
 await evaluate('document.querySelector("[data-vr-training]").scrollIntoView({block:"center"})');const choicesShot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,`../artifacts/v4-${sliceId}-choices.png`),Buffer.from(choicesShot.data,'base64'));
 await evaluate('document.querySelector("[data-inherit-confirm]").click()');await waitUntil('!!document.querySelector("[data-inherit-undo]")');
 const awarded=store.read(file),grant=awarded.victoryRoad.grants[0];assert.equal(grant.choices.length,1);assert.equal(awarded.victoryRoad.rolls[0].rewardStatus,'completed');
 await evaluate('document.querySelector("[data-vr-training]").scrollIntoView({block:"center"})');const shot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,`../artifacts/v4-${sliceId}.png`),Buffer.from(shot.data,'base64'));
 await reloadProduction(marker);await evaluate('renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-inherit-undo]")');
 if(sliceId==='move-injection'){
  await evaluate('document.querySelector("[data-vr-claims] input").click();document.querySelector("[data-vr-command=choose-shiny]").click()');await waitUntil('state.pokemonRecords.some(p=>p.shinySourceId)');
  // Reopen the saved result after the cosmetic completes: training undo is
  // dependency-aware and must not silently remove a later Shiny decision.
  await waitUntil('!!document.querySelector("[data-vr-command=undo-shiny]")');await evaluate('document.querySelector("[data-vr-command=undo-shiny]").click()');await waitUntil('!state.pokemonRecords.some(p=>p.shinySourceId)');
  await evaluate('loadBackendState({renderAfter:false})');await evaluate('renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-inherit-undo]")');
 }
 await evaluate('document.querySelector("[data-inherit-undo]").click()');await waitUntil('!!document.querySelector("[data-inherit-confirm]")');
 const undone=store.read(file);assert.equal(undone.victoryRoad.rolls[0].rewardStatus,'pending');for(const p of grant.trainingPatch.before)assert.deepEqual(undone.state.pokemonRecords.find(r=>r.id===p.id),p);assertNoNewBrowserErrors(errorStart);
});

for(const sliceId of ['dna-splice'])test(`[V4-DNA] ${sliceId} choices apply, reload and reverse through production controls`,async()=>{
 const marker='v4-'+sliceId,errorStart=browserErrors.length,gameId=await navigateProduction(controlStateFixture(marker),marker);await enableFixtureHost(gameId);await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation()');
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json'),g=store.read(file),playerId=g.state.activePlayerId;
 if(sliceId==='power-level')g.state.gym=9;
 g.state.phaseState[`${g.state.series}:G${g.state.gym}`]={currentPhase:'battle-results',flowState:'victoryRoad'};g.state.interactionEvents=[];g.state.lingeringStatuses=[];
 g.state.gymResults=[{id:'training-result',key:`${g.state.series}:G${g.state.gym}`,finalizedAt:'now',placements:g.state.players.map((p,i)=>({playerId:p.id,rank:p.id===playerId?1:i+2}))}];
 g.state.pokemonRecords.push({id:'inheritance-recipient',name:'Lucario',trainerId:playerId,status:'Active',rosterType:'Active',effectBuffs:[]});
 const L=require('../victory-road-ledger'),draws=[.36,sliceId==='move-injection'?0:.99],start=L.start(g,{playerId,expectedVersion:g.version,requestId:'start'},{now:'now',random:()=>draws.shift()});assert.equal(start.ok,true,start.reason);g.victoryRoad=start.ledger;
 const selected=L.select(g,{playerId,rollId:start.roll.id,expectedVersion:g.version,requestId:'select'},{now:'now',eligibility:()=>true,random:()=>.8});assert.equal(selected.ok,true,selected.reason);g.victoryRoad=selected.ledger;assert.equal(selected.roll.sliceId,sliceId);store.write(file,g);
 await evaluate('loadBackendState({renderAfter:false})');await evaluate('state.activePage="battlePhase";render();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-dna-pokemon]")');
 for(let i=0;i<(1);i++){
  await evaluate('document.querySelector("[data-dna-pokemon]").click()');await evaluate('document.querySelector("[data-dna-pokemon]").click()');
 }
 await evaluate('document.querySelector("[data-dna-trait]").click()');await evaluate('document.querySelector("[data-dna-trait]").click()');
 await evaluate('document.querySelector("[data-vr-training]").scrollIntoView({block:"center"})');const choicesShot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,`../artifacts/v4-${sliceId}-choices.png`),Buffer.from(choicesShot.data,'base64'));
 await evaluate('document.querySelector("[data-dna-confirm]").click()');await waitUntil('!!document.querySelector("[data-dna-undo]")');
 const awarded=store.read(file),grant=awarded.victoryRoad.grants[0];assert.equal(grant.choices.length,1);assert.equal(awarded.state.pokemonRecords.find(p=>p.id===grant.choices[0].donorId).status,'Released');assert.equal(awarded.state.pokemonRecords.find(p=>p.id===grant.choices[0].pokemonId).effectBuffs.filter(b=>b.sourceEffectId===selected.roll.id).length,2);assert.equal(awarded.victoryRoad.rolls[0].rewardStatus,'completed');
 await evaluate('document.querySelector("[data-vr-training]").scrollIntoView({block:"center"})');const shot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,`../artifacts/v4-${sliceId}.png`),Buffer.from(shot.data,'base64'));
 await reloadProduction(marker);await evaluate('renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-dna-undo]")');
 if(sliceId==='move-injection'){
  await evaluate('document.querySelector("[data-vr-claims] input").click();document.querySelector("[data-vr-command=choose-shiny]").click()');await waitUntil('state.pokemonRecords.some(p=>p.shinySourceId)');
  // Reopen the saved result after the cosmetic completes: training undo is
  // dependency-aware and must not silently remove a later Shiny decision.
  await waitUntil('!!document.querySelector("[data-vr-command=undo-shiny]")');await evaluate('document.querySelector("[data-vr-command=undo-shiny]").click()');await waitUntil('!state.pokemonRecords.some(p=>p.shinySourceId)');
  await evaluate('loadBackendState({renderAfter:false})');await evaluate('renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-dna-undo]")');
 }
 await evaluate('document.querySelector("[data-dna-undo]").click()');await waitUntil('!!document.querySelector("[data-dna-confirm]")');
 const undone=store.read(file);assert.equal(undone.victoryRoad.rolls[0].rewardStatus,'pending');for(const p of grant.trainingPatch.before)assert.deepEqual(undone.state.pokemonRecords.find(r=>r.id===p.id),p);assertNoNewBrowserErrors(errorStart);
});

test('[V0-CATALOG] Token Gate preview uses current wheel rules without changing game state',async()=>{
 const marker='v0-catalog',errorStart=browserErrors.length;
 const gameId=await navigateProduction(controlStateFixture(marker),marker);await enableFixtureHost(gameId);
 await evaluate('renderGymResultsPreview();ensureBackendStateSavedBeforeAuthoritativeMutation()');
 const before=await evaluate('JSON.stringify({players:state.players,log:state.log,pokemonRecords:state.pokemonRecords})');
 await evaluate('document.querySelector("[data-vr-gate=token]").click()');
 assert.match(await evaluate('document.querySelector(".victory-road-rewards").textContent'),/12 spaces: 6 Tokens/);
 assert.match(await evaluate('document.querySelector(".victory-road-rewards").textContent'),/30% per Wildcard/);
 assert.match(await evaluate('document.querySelector(".victory-road-rewards").textContent'),/Double Spin/);
 await evaluate('const select=document.querySelector("[data-vr-placement]");select.value="5";select.dispatchEvent(new Event("change",{bubbles:true}))');
 assert.match(await evaluate('document.querySelector(".victory-road-rewards").textContent'),/\$9,000/);
 assert.equal(await evaluate('JSON.stringify({players:state.players,log:state.log,pokemonRecords:state.pokemonRecords})'),before);
 await reloadProduction(marker);await evaluate('renderGymResultsPreview();document.querySelector("[data-vr-gate=token]").click()');
 assert.match(await evaluate('document.querySelector(".victory-road-rewards").textContent'),/Wildcard generation/);
 assertNoNewBrowserErrors(errorStart);
});

test('[F43-SEQUENCE] production payout, Victory Road gate, reload and guarded Shopping controls',async()=>{
 const marker='f43-sequence',errorStart=browserErrors.length;
 const fixture={...controlStateFixture(marker),scoringResetVersion:1,perkSystem:{},gym:1,currentPhase:'battle-results',phaseState:{'Kanto:G1':{currentPhase:'battle-results',flowState:'gymPayout'}},battleRecords:[],gymResults:[]};
 fixture.players.forEach(p=>{p.sagaPoints=0;p.momentum=0;p.seriesPerformance=[];});
 const ids=fixture.players.map(p=>p.id);
 for(let i=0;i<ids.length;i++)for(let j=i+1;j<ids.length;j++)fixture.battleRecords.push({id:`f43-${i}-${j}`,series:'Kanto',gym:1,player1Id:ids[i],player2Id:ids[j],winnerId:ids[i],player1Differential:2,player2Differential:-2,player1Pokemon:[],player2Pokemon:[]});
 const gameId=await navigateProduction(fixture,marker);await enableFixtureHost(gameId);
 await evaluate('window.f43Alerts=[];window.alert=m=>window.f43Alerts.push(m);openPhaseAdvanceConfirm();confirmPhaseAdvance()');
 assert.match(await evaluate('window.f43Alerts.at(-1)'),/Finalize/);assert.equal(await evaluate('currentLiveRefereeFlowState()'),'gymPayout');
 await evaluate('finalizeGymResults()');await waitUntil('state.gymResults.some(r=>r.paymentId)&&!gymPaymentBusy',30000);
 await evaluate('openPhaseAdvanceConfirm();confirmPhaseAdvance()');await waitUntil('currentLiveRefereeFlowState()==="victoryRoad"',10000);
 await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation()');
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:true});window.f43Alerts=[];window.alert=m=>window.f43Alerts.push(m)');
 await evaluate('openPhaseAdvanceConfirm();confirmPhaseAdvance()');assert.match(await evaluate('window.f43Alerts.at(-1)'),/base Victory Road/);
 assert.equal(await evaluate('currentPhase()'),'battle-results');assert.equal(await evaluate('backendStateSaveIsDirty()'),false);
 // Future reward resolution is represented by trusted fixture receipts only.
 // This proves exit integration, not automated Victory Road rewards.
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json'),g=store.read(file),result=g.state.gymResults[0];
 g.victoryRoad={rolls:g.state.players.map(p=>({id:`victory-road:${result.id}:${p.id}:base`,source:'base',resultId:result.id,series:'Kanto',gym:1,playerId:p.id,placement:result.placements.find(r=>r.playerId===p.id).rank,stage:'completed'}))};store.write(file,g);
 await evaluate('openPhaseAdvanceConfirm();confirmPhaseAdvance()');await waitUntil('currentPhase()==="shop"',10000);await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation()');
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');assert.equal(await evaluate('currentPhase()'),'shop');
 assert.equal(store.read(file).gymPayments.payments.length,1);
 assertNoNewBrowserErrors(errorStart);
});

test('[F41-PAYMENT] shared placement preview, authoritative finalization and reload',async()=>{
  const errorStart=browserErrors.length,marker='f41-payment';
  const fixture={...controlStateFixture(marker),scoringResetVersion:1,perkSystem:{},gym:1,currentPhase:'battle-results',phaseState:{'Kanto:G1':{currentPhase:'battle-results',flowState:'gymPayout'}},battleRecords:[],gymResults:[]};
  fixture.players.forEach(p=>{p.sagaPoints=0;p.momentum=0;p.seriesPerformance=[];});
  const ids=fixture.players.map(p=>p.id);assert.equal(ids.length,3);
  for(let i=0;i<3;i++)for(let j=i+1;j<3;j++)fixture.battleRecords.push({id:`f41-${i}-${j}`,series:'Kanto',gym:1,player1Id:ids[i],player2Id:ids[j],winnerId:i===0&&j===2?ids[j]:ids[i],player1Differential:i===0&&j===2?-2:2,player2Differential:i===0&&j===2?2:-2,player1Pokemon:[],player2Pokemon:[]});
  const gameId=await navigateProduction(fixture,marker);await enableFixtureHost(gameId);
  const balances=await evaluate('state.players.map(p=>p.balance)');
  assert.deepEqual(await evaluate('calculateGymResults().placements.map(p=>p.rank)'),[1,1,1]);
  await evaluate('finalizeGymResults()');
  await waitUntil('state.gymResults.some(r=>r.paymentId) && !gymPaymentBusy',30000);
  assert.deepEqual(await evaluate('state.players.map(p=>p.balance)'),balances.map(n=>n+5750));
  const gameUrl=await evaluate('location.href');
  const blank=cdp.once('Page.loadEventFired');await cdp.send('Page.navigate',{url:'about:blank'});await blank;
  const exited=new Promise(resolve=>server.processHandle.once('exit',resolve));server.processHandle.kill();await exited;
  server.processHandle=spawn(process.execPath,[path.join(__dirname,'..','server.js')],{cwd:path.join(__dirname,'..'),env:{...process.env,PORT:new URL(server.baseUrl).port,RIVAL_SAGA_DATA_DIR:server.dataDir},stdio:['ignore','ignore','pipe']});
  await waitForJson(server.baseUrl+'/api/games');
  const loaded=cdp.once('Page.loadEventFired');await cdp.send('Page.navigate',{url:gameUrl});await loaded;
  await waitUntil(`typeof state==='object' && state?.marker===${JSON.stringify(marker)}`,30000);
  await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:true})');
  assert.deepEqual(await evaluate('state.gymResults[0].placements.map(p=>p.rank)'),[1,1,1]);
  assert.deepEqual(await evaluate("state.players.map(p=>p.inventory.filter(i=>i.sourceType==='gym-winner').length)"),[1,1,1]);
  const saved=require('../game-record-store').createStore().read(path.join(server.dataDir,'games',gameId+'.json'));
  assert.equal(saved.gymPayments.payments.length,1);assert.equal(saved.state.moneyLedger.filter(r=>r.paymentId).length,3);
  assert.equal(saved.victoryRoad.entitlements.filter(e=>e.source==='base'&&e.status==='earned').length,3);
  await evaluate('renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');
  await waitUntil('document.querySelector("[data-vr-saved-status]")?.textContent.includes("1 base roll earned")',10000);
  await evaluate('window.confirm=()=>true;renderGymResultsPreview();document.querySelector("[data-undo-gym-payment]").click()');
  await waitUntil('state.gymResults[0].undone && !gymPaymentBusy',30000);
  assert.deepEqual(await evaluate('state.players.map(p=>p.balance)'),balances);
  assert.deepEqual(await evaluate("state.players.map(p=>p.inventory.filter(i=>i.sourceType==='gym-winner').length)"),[0,0,0]);
  await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:true})');
  assert.equal(await evaluate('state.gymResults[0].undone'),true);
  const afterUndo=require('../game-record-store').createStore().read(path.join(server.dataDir,'games',gameId+'.json'));
  assert.equal(afterUndo.victoryRoad.entitlements.filter(e=>e.status==='cancelled').length,3);
  await evaluate('finalizeGymResults()');await waitUntil('state.gymResults.some(r=>r.paymentId&&!r.undone) && !gymPaymentBusy',30000);
  assert.deepEqual(await evaluate('state.players.map(p=>p.balance)'),balances.map(n=>n+5750));
  assert.equal(await evaluate('state.moneyLedger.filter(r=>r.sourceType==="gym-payout-reversal").length'),3);
  assertNoNewBrowserErrors(errorStart);
});

test('[F3-OPENING] production combined stages, saved targets, compact actions and ordered Action entry', async () => {
  const errorStart=browserErrors.length, marker='f3-opening';
  const fixture={...controlStateFixture(marker),scoringResetVersion:1,perkSystem:{},gym:3,currentPhase:'start',phaseState:{'Kanto:G3':{currentPhase:'start',flowState:'preGym'}}};
  const order=fixture.players.map(p=>p.id).reverse();
  fixture.gymResults=[{key:'Kanto:G2',series:'Kanto',gym:2,finalizedAt:'2026-11-20',placements:order.map((playerId,i)=>({playerId,rank:i+1}))}];
  const gameId=await navigateProduction(fixture,marker); await enableFixtureHost(gameId);
  await evaluate("state.liveRefereeCollapsed=false; liveRefereeSetScreen('host')");
  const balances=await evaluate('state.players.map(p=>p.balance)');
  await evaluate("document.querySelector('[data-opening-profile=prevented]').click()");
  await waitUntil("state.openingFlow?.stage==='incoming' && !gymOpeningBusy",30000);
  for (const stage of ['gym-start','modifiers','events']) {
    await evaluate("document.querySelector('[data-opening-flow=advance]').click()");
    await waitUntil(`state.openingFlow?.stage===${JSON.stringify(stage)} && !gymOpeningBusy`,30000);
  }
  assert.deepEqual(await evaluate('state.players.map(p=>p.balance)'),balances.map(n=>n+3000));
  const targets=await evaluate('state.openingFlow.modifiers'); assert.equal(targets.length,5);
  // Real process restart on the same temporary store; no runtime saves touched.
  const gameUrl=await evaluate('location.href');
  const blank=cdp.once('Page.loadEventFired'); await cdp.send('Page.navigate',{url:'about:blank'}); await blank;
  const exited=new Promise(resolve=>server.processHandle.once('exit',resolve)); server.processHandle.kill(); await exited;
  server.processHandle=spawn(process.execPath,[path.join(__dirname,'..','server.js')],{
    cwd:path.join(__dirname,'..'),env:{...process.env,PORT:new URL(server.baseUrl).port,RIVAL_SAGA_DATA_DIR:server.dataDir},stdio:['ignore','ignore','pipe']
  });
  await waitForJson(server.baseUrl+'/api/games');
  const loaded=cdp.once('Page.loadEventFired'); await cdp.send('Page.navigate',{url:gameUrl}); await loaded;
  await waitUntil(`typeof state==='object' && state?.marker===${JSON.stringify(marker)}`,30000);
  await reloadProduction(marker); await evaluate('loadBackendState({renderAfter:true})');
  await evaluate('state.liveRefereeCollapsed=false;renderLiveRefereePanel()');
  assert.deepEqual(await evaluate('state.openingFlow.modifiers'),targets);
  for(const stage of ['setup','pre-gym']) {
    await evaluate("document.querySelector('[data-opening-flow=advance]').click()");
    await waitUntil(`state.openingFlow?.stage===${JSON.stringify(stage)} && !gymOpeningBusy`,30000);
  }
  await evaluate("document.querySelector('[data-opening-use]').click()");
  assert.equal(await evaluate('liveRefereeCurrentScreen()'),'declareEffects');
  await evaluate("liveRefereeSetScreen('play')");
  const shot=await cdp.send('Page.captureScreenshot',{format:'png'});
  fs.writeFileSync(path.join(__dirname,'../artifacts/f3-opening.png'),Buffer.from(shot.data,'base64'));
  assert.ok(await evaluate("(()=>{const b=document.querySelector('[data-opening-flow=pass]').getBoundingClientRect(),p=els.liveRefereePanel.getBoundingClientRect();return b.top>=p.top&&b.bottom<=p.bottom;})()"));
  for(const playerId of order) {
    assert.equal(await evaluate('state.openingFlow.currentPlayerId'),playerId);
    if(playerId==='gold') {
      await evaluate("document.querySelector('[data-opening-use]').click()");
      assert.ok(await evaluate("Boolean(document.querySelector('[data-effect-contract-id=substitute]'))"));
      await evaluate("document.querySelector('[data-effect-contract-id=substitute]').click()");
      await waitUntil('Boolean(currentProvisionalDeclaration())',10000);
      assert.equal(await evaluate('currentProvisionalDeclaration().payload.declaringPlayerId'),'gold');
      await evaluate('withdrawProvisionalDeclaration()');
      await waitUntil('!currentProvisionalDeclaration()',10000);
      assert.ok(await evaluate("state.players.find(p=>p.id==='gold').inventory.some(i=>i.id==='gold-sub-1')"));
      await evaluate("liveRefereeSetScreen('play')");
    }
    await evaluate("document.querySelector('[data-opening-flow=pass]').click()");
    await waitUntil(`!gymOpeningBusy && state.openingFlow.currentPlayerId!==${JSON.stringify(playerId)}`,30000);
  }
  await reloadProduction(marker); await evaluate('loadBackendState({renderAfter:true})');
  assert.equal(await evaluate('currentPhase()'),'action');
  assert.deepEqual(await evaluate('state.players.map(p=>p.balance)'),balances.map(n=>n+3000));
  const saved=require('../game-record-store').createStore().read(path.join(server.dataDir,'games',gameId+'.json'));
  assert.equal(saved.openingFlowLedger.stage,'complete'); assert.equal(saved.gymEventEngine.evaluations.length,1);
  assertNoNewBrowserErrors(errorStart);
});

test('[F1-OPENING] production host setup, grant, reload, undo and Action entry', async () => {
  const errorStart = browserErrors.length, marker = 'f1-opening';
  const fixture = { ...controlStateFixture(marker), perkSystem: {}, currentPhase: 'start',
    phaseState: { 'Kanto:G1': { currentPhase: 'start', flowState: 'preGym' } }, gym: 1 };
  const gameId = await navigateProduction(fixture, marker); await enableFixtureHost(gameId);
  await evaluate("state.liveRefereeCollapsed=false; liveRefereeSetScreen('host')");
  assert.equal(await evaluate("Boolean(document.querySelector('[data-gym-opening=stage]'))"), true,
    JSON.stringify(await evaluate("({phase:currentPhase(),series:state.series,gym:state.gym,host:currentUserCanUndo(),connected:connectedUndoRoom(),demo:state.testingTools,screen:liveRefereeCurrentScreen(),text:document.querySelector('.live-referee-stage')?.textContent})")));
  const balances = await evaluate('state.players.map(p=>p.balance)');
  await evaluate("document.querySelector('[data-gym-opening=stage]').click()");
  await waitUntil("state.gymOpening?.status==='pending' && !gymOpeningBusy", 30000);
  await reloadProduction(marker); await evaluate('loadBackendState({renderAfter:true})');
  await evaluate('state.liveRefereeCollapsed=false; renderLiveRefereePanel()');
  assert.equal(await evaluate("Boolean(document.querySelector('[data-gym-opening=resolve]'))"), true);
  await evaluate("document.querySelector('[data-gym-opening=resolve]').click()");
  await waitUntil("state.gymOpening?.status==='resolved' && !gymOpeningBusy", 30000);
  assert.deepEqual(await evaluate('state.players.map(p=>p.balance)'), balances.map(n => n + 3000));
  await reloadProduction(marker); await evaluate('loadBackendState({renderAfter:true})');
  await evaluate('state.liveRefereeCollapsed=false; renderLiveRefereePanel()');
  assert.ok(await evaluate("document.querySelector('.live-referee-stage').textContent.includes('Opening complete')"));
  const shot = await cdp.send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(__dirname, '../artifacts/f1-opening.png'), Buffer.from(shot.data, 'base64'));
  assert.ok(await evaluate("(()=>{const b=document.querySelector('[data-gym-opening=undo]').getBoundingClientRect(),p=els.liveRefereePanel.getBoundingClientRect();return b.top>=p.top && b.bottom<=p.bottom;})()"));
  await evaluate("document.querySelector('[data-gym-opening=undo]').click()");
  await waitUntil("state.gymOpening?.status==='pending' && !gymOpeningBusy", 30000);
  assert.deepEqual(await evaluate('state.players.map(p=>p.balance)'), balances);
  await evaluate("document.querySelector('[data-gym-opening=resolve]').click()");
  await waitUntil("state.gymOpening?.status==='resolved' && !gymOpeningBusy", 30000);
  await evaluate('performPhaseAdvance(nextPhaseTarget())');
  if (await evaluate("currentPhase()==='start'")) await evaluate('performPhaseAdvance(nextPhaseTarget())');
  await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation()');
  await reloadProduction(marker); await evaluate('loadBackendState({renderAfter:true})');
  assert.equal(await evaluate('currentPhase()'), 'action');
  assert.deepEqual(await evaluate('state.players.map(p=>p.balance)'), balances.map(n => n + 3000));
  const saved = require('../game-record-store').createStore().read(path.join(server.dataDir, 'games', gameId + '.json'));
  assert.equal(saved.gymOpeningLedger.events.filter(e => e.command === 'resolve').length, 2);
  assertNoNewBrowserErrors(errorStart);
});

test('[M3.1-MODIFIERS] production resource grants apply, reload and causally undo', async () => {
  const errorStart=browserErrors.length,marker='m31-modifier-grants';
  const fixture={...controlStateFixture(marker),perkSystem:{},currentPhase:'start',
    phaseState:{'Kanto:G1':{currentPhase:'start',flowState:'preGym'}},gym:1};
  const gameId=await navigateProduction(fixture,marker);await enableFixtureHost(gameId);
  await evaluate("state.liveRefereeCollapsed=false;liveRefereeSetScreen('host')");
  for(const id of ['encounter-grant','reroll-grant','token-drop']) {
    assert.equal(await evaluate(`Boolean(document.querySelector('[data-gym-modifier=apply][data-modifier-id="${id}"]'))`),true,`missing ${id}`);
    await evaluate(`document.querySelector('[data-gym-modifier=apply][data-modifier-id="${id}"]').click()`);
    await waitUntil(`state.modifierInstances?.some(row=>row.modifierId==='${id}'&&row.status==='resolved')&&!gymOpeningBusy`,30000);
  }
  assert.ok(await evaluate("state.players.every(player=>player.inventory.filter(item=>item.sourceType==='gym-modifier').length===3)"));
  await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:true})');
  await evaluate("state.liveRefereeCollapsed=false;liveRefereeSetScreen('host')");
  assert.equal(await evaluate("document.querySelectorAll('[data-gym-modifier=undo]').length"),3);
  const shot=await cdp.send('Page.captureScreenshot',{format:'png'});
  fs.writeFileSync(path.join(__dirname,'../artifacts/m31-modifier-grants.png'),Buffer.from(shot.data,'base64'));
  await evaluate("document.querySelector('[data-gym-modifier=undo][data-modifier-id=encounter-grant]').click()");
  await waitUntil("state.modifierInstances?.some(row=>row.modifierId==='encounter-grant'&&row.status==='undone')&&!gymOpeningBusy",30000);
  assert.ok(await evaluate("state.players.every(player=>!player.inventory.some(item=>item.sourceType==='gym-modifier'&&item.catalogId==='extra-encounter-token'))"));
  const saved=require('../game-record-store').createStore().read(path.join(server.dataDir,'games',gameId+'.json'));
  assert.equal(saved.modifierEffectLedger.instances.length,3);
  assertNoNewBrowserErrors(errorStart);
});

test('[M3.2-M3.3-MODIFIERS] production development grants, player choices and reload',async()=>{
  const errorStart=browserErrors.length,marker='m32-development-modifiers';
  const fixture={...controlStateFixture(marker),perkSystem:{},gym:2,currentPhase:'start',phaseState:{'Kanto:G2':{currentPhase:'start',flowState:'preGym'}}};
  fixture.pokemonRecords.push({id:'steevee-bulbasaur-modifier',name:'Bulbasaur',currentSpecies:'Bulbasaur',trainerId:'steevee',status:'Active',rosterType:'Active',effectBuffs:[]});
  const gameId=await navigateProduction(fixture,marker);await enableFixtureHost(gameId);
  await evaluate("state.liveRefereeCollapsed=false;liveRefereeSetScreen('host')");
  const playerId=await evaluate('liveRefereeControlledPlayerId()');assert.ok(playerId);
  const beforeBadges=await evaluate(`state.players.find(p=>p.id===${JSON.stringify(playerId)}).badgePoints`);
  for(const id of ['tm-giveaway','badge-grant','item-rental','move-tutor-day']){
    await evaluate(`document.querySelector('[data-gym-modifier=apply][data-modifier-id="${id}"]').click()`);
    await waitUntil(`state.modifierInstances?.some(row=>row.modifierId==='${id}'&&row.status==='active')&&!gymOpeningBusy`,30000);
  }
  assert.equal(await evaluate(`state.players.find(p=>p.id===${JSON.stringify(playerId)}).badgePoints`),beforeBadges+1);
  assert.ok(await evaluate(`state.players.find(p=>p.id===${JSON.stringify(playerId)}).inventory.some(i=>i.sourceType==='gym-modifier'&&i.type==='TM')`));
  assert.ok(await evaluate("Boolean(document.querySelector('[data-gym-modifier-choice][data-modifier-id=item-rental]'))"));
  await evaluate("document.querySelector('[data-gym-modifier-choice][data-modifier-id=item-rental]').click()");
  await waitUntil(`state.modifierInstances.find(row=>row.modifierId==='item-rental')?.completedPlayerIds.includes(${JSON.stringify(playerId)})&&!gymOpeningBusy`,30000);
  assert.ok(await evaluate(`state.players.find(p=>p.id===${JSON.stringify(playerId)}).inventory.some(i=>i.rental&&i.temporary)`));
  await waitUntil("Boolean(document.querySelector('[data-gym-modifier-choice][data-modifier-id=move-tutor-day]'))",30000);
  await evaluate("document.querySelector('[data-gym-modifier-choice][data-modifier-id=move-tutor-day]').click()");
  await waitUntil(`state.modifierInstances.find(row=>row.modifierId==='move-tutor-day')?.completedPlayerIds.includes(${JSON.stringify(playerId)})&&!gymOpeningBusy`,30000);
  assert.ok(await evaluate(`state.pokemonRecords.some(p=>p.trainerId===${JSON.stringify(playerId)}&&p.effectBuffs?.some(b=>b.sourceName==='Move Tutor Day'))`));
  await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:true})');await evaluate("state.liveRefereeCollapsed=false;liveRefereeSetScreen('host')");
  const shot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,'../artifacts/m32-development-modifiers.png'),Buffer.from(shot.data,'base64'));
  assert.equal(await evaluate("document.querySelectorAll('[data-gym-modifier=undo]').length"),4);
  assertNoNewBrowserErrors(errorStart);
});

test('[M4.1-M4.3-MODIFIERS] production economy modifiers apply, reload and remain compact',async()=>{
  const errorStart=browserErrors.length,marker='m41-economy-modifiers';
  const fixture={...controlStateFixture(marker),perkSystem:{},gym:2,currentPhase:'start',phaseState:{'Kanto:G2':{currentPhase:'start',flowState:'preGym'}}};
  const gameId=await navigateProduction(fixture,marker);await enableFixtureHost(gameId);
  await evaluate("state.liveRefereeCollapsed=false;liveRefereeSetScreen('host')");
  const ids=['prize-money','hazard-pay','cost-of-living','sale-week','knockout-bonus','curse-bounty','curse-insurance'];
  for(const id of ids){
    assert.equal(await evaluate(`Boolean(document.querySelector('[data-gym-modifier=apply][data-modifier-id="${id}"]'))`),true);
    await evaluate(`document.querySelector('[data-gym-modifier=apply][data-modifier-id="${id}"]').click()`);
    await waitUntil(`state.modifierInstances?.some(row=>row.modifierId==='${id}'&&row.status==='active')&&!gymOpeningBusy`,30000);
  }
  assert.equal(await evaluate("state.modifierInstances.filter(row=>row.gymKey==='Kanto:G2'&&row.status==='active').length"),7);
  await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:true})');await evaluate("state.liveRefereeCollapsed=false;liveRefereeSetScreen('host')");
  assert.equal(await evaluate("document.querySelectorAll('[data-gym-modifier=undo]').length"),7);
  assert.ok(await evaluate("(()=>{const p=els.liveRefereePanel;return p.scrollHeight>=p.clientHeight;})()"));
  const shot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,'../artifacts/m41-economy-modifiers.png'),Buffer.from(shot.data,'base64'));
  const saved=require('../game-record-store').createStore().read(path.join(server.dataDir,'games',gameId+'.json'));
  assert.equal(saved.modifierEffectLedger.instances.filter(row=>ids.includes(row.modifierId)).length,7);
  assertNoNewBrowserErrors(errorStart);
});

test('[M5.1-M5.2-MODIFIERS] production facility modifiers apply, reload and remain compact',async()=>{
  const errorStart=browserErrors.length,marker='m51-facility-modifiers';
  await cdp.send('Network.clearBrowserCache');
  const fixture={...controlStateFixture(marker),perkSystem:{},gym:2,currentPhase:'start',phaseState:{'Kanto:G2':{currentPhase:'start',flowState:'preGym'}}};
  const gameId=await navigateProduction(fixture,marker);await enableFixtureHost(gameId);
  await evaluate("state.liveRefereeCollapsed=false;liveRefereeSetScreen('host')");
  const ids=['move-research-grant','ability-research-grant','frontier-vip','department-store-vip','center-subsidy','ranger-mobilization'];
  await waitUntil("Boolean(document.querySelector('[data-gym-modifier=apply][data-modifier-id=move-research-grant]'))",30000);
  for(const id of ids){
    assert.equal(await evaluate(`Boolean(document.querySelector('[data-gym-modifier=apply][data-modifier-id="${id}"]'))`),true,`missing ${id}`);
    await evaluate(`document.querySelector('[data-gym-modifier=apply][data-modifier-id="${id}"]').click()`);
    await waitUntil(`state.modifierInstances?.some(row=>row.modifierId==='${id}'&&row.status==='active')&&!gymOpeningBusy`,30000);
  }
  await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:true})');await evaluate("state.liveRefereeCollapsed=false;liveRefereeSetScreen('host')");
  assert.equal(await evaluate("document.querySelectorAll('[data-gym-modifier=undo]').length"),6);
  assert.ok(await evaluate("(()=>{const p=els.liveRefereePanel;return p.scrollHeight>=p.clientHeight;})()"));
  const shot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,'../artifacts/m51-facility-modifiers.png'),Buffer.from(shot.data,'base64'));
  const saved=require('../game-record-store').createStore().read(path.join(server.dataDir,'games',gameId+'.json'));
  assert.equal(saved.modifierEffectLedger.instances.filter(row=>ids.includes(row.modifierId)).length,6);
  assertNoNewBrowserErrors(errorStart);
});

test('[REF-B5-REVENGE] [BROWSER-012] production two-target selection, authoritative release and reload',async()=>{
 const errorStart=browserErrors.length,marker='browser-b5-revenge';
 const state={...controlStateFixture(marker),perkSystem:{},gym:3};state.phaseState={'Kanto:G3':{currentPhase:'action'}};
 state.players.forEach(p=>{p.balance=5000;p.badgePoints=20;});
 state.players.find(p=>p.id==='gold').inventory.push({id:'revenge-browser',name:'Revenge',type:'TOKEN',tokenDefinitionId:'revenge'});
 const gameId=await navigateProduction(state,marker),store=require('../game-record-store').createStore();
 const file=path.join(server.dataDir,'games',gameId+'.json'),game=store.read(file);
 require('./revenge-test-fixture').prepare(game,'gold','red');
 const usersPath=path.join(server.dataDir,'users.json'),users=JSON.parse(fs.readFileSync(usersPath,'utf8'));
 users.users.push({id:'revenge-host',loginId:'revenge-host',displayName:'Revenge QA',role:'admin',gameIds:[gameId],passwordSalt:'salt',passwordHash:require('node:crypto').createHash('sha256').update('salt:password').digest('hex')});fs.writeFileSync(usersPath,JSON.stringify(users));
 game.members=[{userId:'revenge-host',role:'owner'}];game.state.players.find(p=>p.id==='gold').siteUserId='revenge-host';game.state.testingTools={...game.state.testingTools,freeMode:true};
 game.state.lingeringStatuses.push({id:'revenge-payday',type:'payday',status:'active',series:'Kanto',gym:3,targetPlayerId:'red'});
 store.write(file,game);
 await evaluate('fetch("/api/users/login",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({loginId:"revenge-host",password:"password"})}).then(r=>r.json())');
 await evaluate('loadSiteShellData()');await evaluate('loadBackendState({renderAfter:false})');
 assert.ok(await evaluate("currentPrivateGameplayView().revengeOptions.find(r=>r.playerId==='gold').offenders.length"));
 assert.equal(await evaluate("getUsableEffectsForContext({playerId:'gold'}).groups.some(g=>g.definition.id==='revenge')"),true);
 await evaluate("claimProvisionalEffect({playerId:'gold',inventoryRecordId:'revenge-browser',effectContractId:'revenge'})");
 assert.ok(await evaluate("document.querySelectorAll('[data-surging-toggle]').length"));
 await evaluate("document.querySelector('[data-surging-toggle=\"red-revenge-0\"]').click()");
 await evaluate("document.querySelector('[data-surging-toggle=\"red-revenge-1\"]').click()");
 assert.deepEqual(await evaluate("liveRefereeEffectDraftFromForm(document.querySelector('[data-live-referee-effect-form]')).targetPokemonIds"),['red-revenge-0','red-revenge-1']);
 const shot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,'../artifacts/b55-revenge-picker.png'),Buffer.from(shot.data,'base64'));
 const anonymous=await fetch(server.baseUrl+'/api/games/'+gameId+'/provisional-declarations',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({declaringPlayerId:'gold',inventoryRecordId:'revenge-browser',effectContractId:'revenge',expectedVersion:0})});assert.ok([401,403].includes(anonymous.status));
 await evaluate('window.confirm=()=>true');const activity=await evaluate('confirmProvisionalDeclaration()');assert.equal(activity.payload.serverRefereeOwned,true);
 await evaluate('(async()=>{for(let i=0;i<12;i++){const a=state.interactionEvents.find(e=>e.id==='+JSON.stringify(activity.id)+'),p=currentInteractionPromptPriority(a,currentInteractionPromptStep(a),state);if(p.complete||a.status==="resolved")return;await handleLiveTablePass(a.id,p.currentPriorityPlayerId);}throw Error("priority incomplete");})()');
 await waitUntil('state.interactionEvents.find(e=>e.id==='+JSON.stringify(activity.id)+').status==="resolved"');
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');
 assert.equal(await evaluate("state.pokemonRecords.find(p=>p.id==='red-revenge-0').status"),'Released');
 assert.equal(await evaluate("state.players.find(p=>p.id==='red').inventory.some(i=>i.id==='red-item-0'||i.id==='red-item-1')"),false);
 assert.equal(await evaluate("state.players.find(p=>p.id==='gold').balance"),4000);
 const delivered=await evaluate('fetch("/api/games/'+gameId+'/state").then(r=>r.json())');assert.equal(delivered.game?.revengeSources,undefined);assert.equal(delivered.revengeSources,undefined);
 const saved=store.read(file);assert.equal(saved.revengeSources[activity.id].equipment.length,2);assert.equal(saved.state.log.filter(r=>r.linkedEventId===activity.id&&r.type==='interaction-resolved').length,1);
 const decision=saved.undoFoundation.decisions.findLast(d=>d.activityId===activity.id);
 assert.ok(decision);await evaluate('sendUndoCommand("undo",'+JSON.stringify(decision.id)+')');
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');
 assert.equal(await evaluate("state.pokemonRecords.find(p=>p.id==='red-revenge-0').status"),'Active');
 assert.equal(await evaluate("state.players.find(p=>p.id==='red').inventory.filter(i=>i.id==='red-item-0'||i.id==='red-item-1').length"),2);
 assertNoNewBrowserErrors(errorStart);
});

test('[REF-B5-PARTING] production private preparation swap and reconfirmation',async()=>{
 const atomicWrite=(file,data)=>{const temp=file+'.parting-fixture';fs.writeFileSync(temp,data);fs.renameSync(temp,file);};
 const errorStart=browserErrors.length,marker='browser-b5-parting';
 const fixture={...controlStateFixture(marker),perkSystem:{},gym:3};
 fixture.phaseState={'Kanto:G3':{currentPhase:'action'}};
 fixture.players.find(p=>p.id==='gold').inventory.push({id:'arena-browser',name:'Parting Shot',type:'TOKEN',tokenDefinitionId:'parting-shot'});
 const target=fixture.pokemonRecords.find(p=>p.id==='red-garchomp');target.name='Gible';target.currentSpecies='Gible';
 fixture.players.forEach(p=>p.badgePoints=20);
 fixture.players.forEach(p=>p.balance=5000);
 for(let i=0;i<6;i++) {fixture.pokemonRecords.push({id:`arena-other-${i}`,name:'Gible',trainerId:'red',status:'Active',rosterType:'Active'});}
 const gameId=await navigateProduction(fixture,marker);
 const usersPath=path.join(server.dataDir,'users.json'),users=JSON.parse(fs.readFileSync(usersPath,'utf8'));
 users.users.push({id:'arena-host',loginId:'arena-host',displayName:'Arena Host',role:'admin',gameIds:[gameId],passwordSalt:'salt',passwordHash:require('node:crypto').createHash('sha256').update('salt:password').digest('hex')});atomicWrite(usersPath,JSON.stringify(users));
 const gamePath=path.join(server.dataDir,'games',`${gameId}.json`),seeded=JSON.parse(fs.readFileSync(gamePath,'utf8'));
 seeded.members=[{userId:'arena-host',role:'owner'}];seeded.state.players.find(p=>p.id==='red').siteUserId='arena-host';seeded.state.testingTools={...seeded.state.testingTools,freeMode:true};atomicWrite(gamePath,JSON.stringify(seeded));
 seeded.state.lingeringStatuses.push({id:'arena-payday',type:'payday',status:'active',series:'Kanto',gym:3,targetPlayerId:'red'});atomicWrite(gamePath,JSON.stringify(seeded));
 seeded.state.actionPhaseState ||= {selections:{}};seeded.state.actionPhaseState.selections ||= {};
 seeded.state.actionPhaseState.selections['Kanto-G3']={series:'Kanto',gym:3,turnOrderPlayerIds:seeded.state.players.map(p=>p.id),playerVisits:Object.fromEntries(seeded.state.players.map(p=>[p.id,[{id:`qa-completed-${p.id}`,status:'completed',actionCost:3}]])),actionOperations:[],activeActionOperationId:''};atomicWrite(gamePath,JSON.stringify(seeded));
 seeded.state.players.find(p=>p.id==='gold').siteUserId='arena-host';
 seeded.state.phaseState['Kanto:G3']={currentPhase:'battle',battlePhase:{substep:'teamPreview',revisionWindows:[]}};
 seeded.state.pokemonRecords.find(p=>p.id==='red-garchomp').trainerId='gold';seeded.state.pokemonRecords.find(p=>p.id==='arena-other-0').trainerId='gold';
 seeded.serverLockedTeams={'Kanto:G3':['gold']};seeded.state.battleTeams={'Kanto:G3':{gold:{locked:true,revisionNumber:1,lockedSlots:[{pokemonRecordId:'red-garchomp',selectedBattleSpecies:'Gible',assignedBadgePoints:0,revealed:true,setSnapshot:{ability:'Sand Veil',moves:['Tackle']}}]}}};
 atomicWrite(gamePath,JSON.stringify(seeded));
 await evaluate('fetch("/api/users/login",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({loginId:"arena-host",password:"password"})}).then(r=>r.json())');
 await evaluate('loadSiteShellData()');await evaluate('loadBackendState({renderAfter:false})');
 await evaluate("claimProvisionalEffect({playerId:'gold',inventoryRecordId:'arena-browser',effectContractId:'parting-shot'})");
 assert.ok(await evaluate("document.querySelectorAll('[data-parting-choice]').length"));
 await evaluate("document.querySelector('[data-parting-choice=\"red-garchomp\"]').click()");
 await evaluate("document.querySelector('[data-parting-choice=\"arena-other-0\"]').click()");
 await evaluate("for(const [key,value] of Object.entries({selectedBattleSpecies:'Gible',ability:'Sand Veil',move0:'Tackle'})){const input=document.querySelector('[data-parting-set=\"'+key+'\"]');input.value=value;input.dispatchEvent(new Event('input',{bubbles:true}));}");
 assert.deepEqual(await evaluate("liveRefereeEffectDraftFromForm(document.querySelector('[data-live-referee-effect-form]')).targetPokemonIds"),['red-garchomp','arena-other-0']);
 await evaluate('window.confirm=()=>true');
 const activity=await evaluate('confirmProvisionalDeclaration()');assert.equal(activity.payload.serverRefereeOwned,true);
 await evaluate(`(async()=>{for(let i=0;i<8;i++){const a=state.interactionEvents.find(e=>e.id===${JSON.stringify(activity.id)}),p=currentInteractionPromptPriority(a,currentInteractionPromptStep(a),state);if(p.complete||a.status==='resolved')return;await handleLiveTablePass(a.id,p.currentPriorityPlayerId);}throw Error('priority incomplete');})()`);
 await waitUntil(`state.interactionEvents.find(e=>e.id===${JSON.stringify(activity.id)}).status==='resolved'`);
 assert.equal(await evaluate("state.battleTeams['Kanto:G3'].gold.lockedSlots[0].pokemonRecordId"),'arena-other-0');
 assert.equal(await evaluate(`requestServerTeamChange('reconfirm-parting-shot','gold','','',{activityId:${JSON.stringify(activity.id)}})`),true);
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');
 assert.equal(await evaluate("state.phaseState['Kanto:G3'].battlePhase.revisionWindows.find(w=>w.revisionType==='partingShotReconfirmation').status"),'confirmed');
 assertNoNewBrowserErrors(errorStart);
});

test('[REF-B5-FORESIGHT] production five-target declaration and private root',async()=>{
 const errorStart=browserErrors.length,marker='browser-b5-foresight';
 const fixture={...controlStateFixture(marker),perkSystem:{},gym:3};
 fixture.phaseState={'Kanto:G3':{currentPhase:'action'}};
 fixture.players.find(p=>p.id==='gold').inventory.push({id:'arena-browser',name:'Foresight Curse',type:'TOKEN',tokenDefinitionId:'foresight-curse'});
 const target=fixture.pokemonRecords.find(p=>p.id==='red-garchomp');target.name='Gible';target.currentSpecies='Gible';
 fixture.players.forEach(p=>p.badgePoints=20);
 fixture.players.forEach(p=>p.balance=5000);
 for(let i=0;i<6;i++) {fixture.pokemonRecords.push({id:`arena-other-${i}`,name:'Gible',trainerId:'red',status:'Active',rosterType:'Active'});}
 const gameId=await navigateProduction(fixture,marker);
 const usersPath=path.join(server.dataDir,'users.json'),users=JSON.parse(fs.readFileSync(usersPath,'utf8'));
 users.users.push({id:'arena-host',loginId:'arena-host',displayName:'Arena Host',role:'admin',gameIds:[gameId],passwordSalt:'salt',passwordHash:require('node:crypto').createHash('sha256').update('salt:password').digest('hex')});fs.writeFileSync(usersPath,JSON.stringify(users));
 const gamePath=path.join(server.dataDir,'games',`${gameId}.json`),seeded=JSON.parse(fs.readFileSync(gamePath,'utf8'));
 seeded.members=[{userId:'arena-host',role:'owner'}];seeded.state.players.find(p=>p.id==='red').siteUserId='arena-host';seeded.state.testingTools={...seeded.state.testingTools,freeMode:true};fs.writeFileSync(gamePath,JSON.stringify(seeded));
 seeded.state.lingeringStatuses.push({id:'arena-payday',type:'payday',status:'active',series:'Kanto',gym:3,targetPlayerId:'red'});fs.writeFileSync(gamePath,JSON.stringify(seeded));
 seeded.state.actionPhaseState ||= {selections:{}};seeded.state.actionPhaseState.selections ||= {};
 seeded.state.actionPhaseState.selections['Kanto-G3']={series:'Kanto',gym:3,turnOrderPlayerIds:seeded.state.players.map(p=>p.id),playerVisits:Object.fromEntries(seeded.state.players.map(p=>[p.id,[{id:`qa-completed-${p.id}`,status:'completed',actionCost:3}]])),actionOperations:[],activeActionOperationId:''};fs.writeFileSync(gamePath,JSON.stringify(seeded));
 await evaluate('fetch("/api/users/login",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({loginId:"arena-host",password:"password"})}).then(r=>r.json())');
 await evaluate('loadSiteShellData()');await evaluate('loadBackendState({renderAfter:false})');
 await evaluate('saveState({immediate:true,immediateBackend:true})');
 await evaluate("claimProvisionalEffect({playerId:'gold',inventoryRecordId:'arena-browser',effectContractId:'foresight-curse'})");
 await evaluate("state.liveRefereeEffectDraft={...state.liveRefereeEffectDraft,targetPokemonIds:['red-garchomp','arena-other-0','arena-other-1','arena-other-2','arena-other-3'],targetPokemonId:'red-garchomp',targetPlayerId:'red'}");
 const markup=await evaluate("liveRefereeSurgingStrikesMarkup({prompt:{},tokenName:'Foresight Curse',metadata:tokenEffectMetadataByName('Foresight Curse'),actor:state.players.find(p=>p.id==='gold')})");assert.match(markup,/5\/5 selected/);assert.match(markup,/Confirm Foresight/);assert.match(markup,/data-surging-trainer/);
 await evaluate('window.confirm=()=>true');
 const activity=await evaluate('confirmProvisionalDeclaration()');assert.equal(activity.payload.serverRefereeOwned,true);

 await evaluate(`(async()=>{for(let i=0;i<8;i++){const a=state.interactionEvents.find(e=>e.id===${JSON.stringify(activity.id)}),p=currentInteractionPromptPriority(a,currentInteractionPromptStep(a),state);if(p.complete || a.status==='resolved')return;await handleLiveTablePass(a.id,p.currentPriorityPlayerId);}throw Error('priority did not finish');})()`);
 await waitUntil(`state.interactionEvents.find(e=>e.id===${JSON.stringify(activity.id)}).status==='resolved'`);
 await evaluate('saveState({immediate:true,immediateBackend:true})');
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');
 const saved=require('../game-record-store').createStore().read(gamePath);assert.equal(saved.privateGameplayRecords.filter(r=>r.kind==='foresight-marker').length,1);
 assert.equal(await evaluate('Boolean(state.privateEffectRecords?.length)'),false);
 assert.equal(saved.state.interactionEvents.find(e=>e.id===activity.id).resolution,'resolved');

 const store=require('../game-record-store').createStore();
 saved.state.phaseState['Kanto:G3'].currentPhase='battle';saved.state.phaseState['Kanto:G3'].battlePhase={substep:'teamPreview'};
 saved.serverLockedTeams={'Kanto:G3':['red']};saved.state.battleTeams={'Kanto:G3':{red:{locked:true,revisionNumber:1,lockedSlots:[{pokemonRecordId:'red-garchomp',selectedBattleSpecies:'Gible',setSnapshot:{ability:'Sand Veil',moves:['Tackle'],nature:'Jolly',level:50,item:'Leftovers',teraType:'Ground',evs:{hp:4},ivs:{atk:31}}}]}}};
 assert.equal(require('../foresight-private').settlePreview(saved,new Date().toISOString()).ok,true);
 const accountData=JSON.parse(fs.readFileSync(usersPath,'utf8'));accountData.users.push({id:'scout-user',loginId:'scout-user',displayName:'Scout',role:'player',gameIds:[gameId],passwordSalt:'salt',passwordHash:require('node:crypto').createHash('sha256').update('salt:password').digest('hex')});fs.writeFileSync(usersPath,JSON.stringify(accountData));
 saved.state.players.find(p=>p.id==='gold').siteUserId='scout-user';saved.members.push({userId:'scout-user',role:'player'});store.write(gamePath,saved);
 const login=await fetch(server.baseUrl+'/api/users/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({loginId:'scout-user',password:'password'})});assert.equal(login.ok,true);const cookie=login.headers.get('set-cookie').split(';')[0];
 const privateResponse=await fetch(server.baseUrl+'/api/games/'+gameId+'/state',{headers:{cookie}});assert.equal(privateResponse.ok,true);const delivered=await privateResponse.json();assert.equal(delivered.privateGameplay.foresightReports[0].targets[0].set.nature,'Jolly');
 const hostView=await evaluate(`fetch('/api/games/${gameId}/state').then(r=>r.json())`);assert.deepEqual(hostView.privateGameplay.foresightReports,[]);assert.equal(hostView.privateGameplayRecords,undefined);
 assertNoNewBrowserErrors(errorStart);
});

test('[REF-B5-ARENA] production root, owner compensation, overflow, reload and expiry',async()=>{
 const errorStart=browserErrors.length,marker='browser-b5-arena';
 const fixture={...controlStateFixture(marker),perkSystem:{},gym:3};
 fixture.phaseState={'Kanto:G3':{currentPhase:'action'}};
 fixture.players.find(p=>p.id==='gold').inventory.push({id:'arena-browser',name:'Arena Trap',type:'TOKEN',tokenDefinitionId:'arena-trap'});
 const target=fixture.pokemonRecords.find(p=>p.id==='red-garchomp');target.name='Gible';target.currentSpecies='Gible';
 fixture.players.forEach(p=>p.badgePoints=20);
 fixture.players.forEach(p=>p.balance=5000);
 fixture.teambuilder={activeBuildByPlayerId:{red:'arena-draft'},buildsByPlayerId:{red:[{id:'arena-draft',playerId:'red',series:'Kanto',gym:3,slots:[]} ]}};
 for(let i=0;i<6;i++) {fixture.pokemonRecords.push({id:`arena-other-${i}`,name:'Gible',trainerId:'red',status:'Active',rosterType:'Active'});fixture.teambuilder.buildsByPlayerId.red[0].slots.push({pokemonRecordId:`arena-other-${i}`,selectedBattleSpecies:'Gible',assignedBadgePoints:0,moves:['Tackle'],ability:'Sand Veil'});}
 const gameId=await navigateProduction(fixture,marker);
 const usersPath=path.join(server.dataDir,'users.json'),users=JSON.parse(fs.readFileSync(usersPath,'utf8'));
 users.users.push({id:'arena-host',loginId:'arena-host',displayName:'Arena Host',role:'admin',gameIds:[gameId],passwordSalt:'salt',passwordHash:require('node:crypto').createHash('sha256').update('salt:password').digest('hex')});fs.writeFileSync(usersPath,JSON.stringify(users));
 const gamePath=path.join(server.dataDir,'games',`${gameId}.json`),seeded=JSON.parse(fs.readFileSync(gamePath,'utf8'));
 seeded.members=[{userId:'arena-host',role:'owner'}];seeded.state.players.find(p=>p.id==='red').siteUserId='arena-host';seeded.state.testingTools={...seeded.state.testingTools,freeMode:true};fs.writeFileSync(gamePath,JSON.stringify(seeded));
 seeded.state.lingeringStatuses.push({id:'arena-payday',type:'payday',status:'active',series:'Kanto',gym:3,targetPlayerId:'red'});fs.writeFileSync(gamePath,JSON.stringify(seeded));
 seeded.state.actionPhaseState ||= {selections:{}};seeded.state.actionPhaseState.selections ||= {};
 seeded.state.actionPhaseState.selections['Kanto-G3']={series:'Kanto',gym:3,turnOrderPlayerIds:seeded.state.players.map(p=>p.id),playerVisits:Object.fromEntries(seeded.state.players.map(p=>[p.id,[{id:`qa-completed-${p.id}`,status:'completed',actionCost:3}]])),actionOperations:[],activeActionOperationId:''};fs.writeFileSync(gamePath,JSON.stringify(seeded));
 await evaluate('fetch("/api/users/login",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({loginId:"arena-host",password:"password"})}).then(r=>r.json())');
 await evaluate('loadSiteShellData()');await evaluate('loadBackendState({renderAfter:false})');
 await evaluate('saveState({immediate:true,immediateBackend:true})');
 assert.equal(await evaluate("(()=>{const old=state.lingeringStatuses;try{state.lingeringStatuses=[...old,{id:'qa-other-lock',type:'class-team-lock',status:'active',series:state.series,gym:state.gym,targetPlayerId:'red',actorPlayerId:'gold',payload:{mustBeBrought:true}}];return arenaTrapBringLegalityForPokemon(state.pokemonRecords.find(p=>p.id==='red-garchomp'),'gold').ok;}finally{state.lingeringStatuses=old;}})()"),false);
 await evaluate("claimProvisionalEffect({playerId:'gold',inventoryRecordId:'arena-browser',effectContractId:'arena-trap'})");
 await evaluate("state.liveRefereeEffectDraft={...state.liveRefereeEffectDraft,targetPokemonId:'red-garchomp',targetPlayerId:'red'}");
 await evaluate('window.confirm=()=>true');
 const activity=await evaluate('confirmProvisionalDeclaration()');assert.equal(activity.payload.serverRefereeOwned,true);
 await evaluate(`(async()=>{for(let i=0;i<8;i++){const a=state.interactionEvents.find(e=>e.id===${JSON.stringify(activity.id)}),p=currentInteractionPromptPriority(a,currentInteractionPromptStep(a),state);if(p.complete||a.status==='resolved')return;await handleLiveTablePass(a.id,p.currentPriorityPlayerId);}throw Error('Arena priority did not finish');})()`);
 await waitUntil('state.interactionEvents.find(e=>e.id==='+JSON.stringify(activity.id)+').status==="resolved"');await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');
 assert.equal(await evaluate("state.teambuilder.teamRepairByPlayerId.red.requiredRemovalCount"),1);
 assert.equal(await evaluate("(async()=>{const status=state.lingeringStatuses.find(s=>s.type==='arena-trap');const form=document.createElement('form');for(const [key,value] of Object.entries({statusId:status.id,kind:'ability',name:'Adaptability'})){const input=document.createElement('input');input.dataset.arenaTrapCustomizationField=key;input.value=value;form.append(input);}return completeArenaTrapCustomizationFromForm(form);})()"),true);
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');
 assert.equal(await evaluate("findPokemonRecord('red-garchomp').effectBuffs.some(b=>b.abilityName==='Adaptability' && b.permanent===false)"),true);
 const saved=JSON.parse(fs.readFileSync(gamePath,'utf8'));assert.ok(saved.arenaTrapChoiceReceipts.length);
 const anonymous=await fetch(`${server.baseUrl}/api/games/${gameId}/player-teams`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({command:'arena-trap-choice',playerId:'red'})});assert.equal(anonymous.status,401);
 const otherUsers=JSON.parse(fs.readFileSync(usersPath,'utf8'));otherUsers.users.push({id:'arena-outsider',loginId:'arena-outsider',displayName:'Rival',role:'player',gameIds:[gameId],passwordSalt:'salt',passwordHash:require('node:crypto').createHash('sha256').update('salt:password').digest('hex')});fs.writeFileSync(usersPath,JSON.stringify(otherUsers));
 const login=await fetch(`${server.baseUrl}/api/users/login`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({loginId:'arena-outsider',password:'password'})});assert.equal(login.ok,true);
 const cookie=login.headers.get('set-cookie').split(';')[0];
 const wrongSeat=await fetch(`${server.baseUrl}/api/games/${gameId}/player-teams`,{method:'POST',headers:{'content-type':'application/json',cookie},body:JSON.stringify({command:'arena-trap-choice',playerId:'red'})});assert.equal(wrongSeat.status,403);
 assert.equal(saved.state.players.find(p=>p.id==='gold').balance,4000);assert.equal(saved.state.players.find(p=>p.id==='red').balance,6000);
 assert.equal(saved.paydayPaymentReceipts.filter(r=>r.sourceEffectId===activity.id).length,1);
 const choiceDecision=saved.undoFoundation.decisions.findLast(d=>d.id.startsWith('arena-choice:'));
 assert.ok(choiceDecision);await evaluate(`sendUndoCommand('undo',${JSON.stringify(choiceDecision.id)})`);
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');
 assert.equal(await evaluate("state.lingeringStatuses.find(s=>s.type==='arena-trap').payload.customization.status"),'pending');
 assert.equal(await evaluate("requestServerTeamChange('arena-trap-choice','red','','',{sourceStatusId:state.lingeringStatuses.find(s=>s.type==='arena-trap').id,kind:'ability',name:'Adaptability'})"),true);
 const payload=await evaluate(`fetch('/api/games/${gameId}').then(r=>r.json())`);assert.equal(JSON.stringify(payload).includes('arenaTrapChoiceReceipts'),false);
 // Exercise the same draft persistence used by the editor, keeping the forced slot.
 assert.equal(await evaluate("(async()=>{const build=state.teambuilder.buildsByPlayerId.red.find(b=>b.id===state.teambuilder.activeBuildByPlayerId.red);build.slots=build.slots.filter(s=>s.pokemonRecordId!=='arena-other-0');return saveState({immediate:true,immediateBackend:true});})()"),true);
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');
 assert.equal(await evaluate("state.teambuilder.buildsByPlayerId.red[0].slots.filter(s=>s.pokemonRecordId).length"),6);
 assert.equal(await evaluate("Boolean(state.teambuilder.teamRepairByPlayerId.red)"),false);
 assert.equal(await evaluate("(async()=>{setCurrentGymPhase('battle-results');return saveState({immediate:true,immediateBackend:true});})()"),true,await evaluate("backendSync.saveError"));
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');
 assert.equal(await evaluate("state.lingeringStatuses.find(s=>s.type==='arena-trap').status"),'expired');
 assert.equal(await evaluate("findPokemonRecord('red-garchomp').effectBuffs.find(b=>b.abilityName==='Adaptability').status"),'expired');
 assertNoNewBrowserErrors(errorStart);
});

test('[REF-QA-SEATS] Demo host controls four generated bot seats through real Referee commands',async()=>{
 const marker='browser-qa-seats',errorStart=browserErrors.length,fixture={...controlStateFixture(marker),perkSystem:{}};
 fixture.phaseState={'Kanto:G1':{currentPhase:'action'}};fixture.currentPhase='action';
 fixture.players=[fixture.players[0],...Array.from({length:4},(_,i)=>({...structuredClone(fixture.players[1]),id:`bot-${i+1}`,name:`Test Player ${i+1}`,inventory:[{id:`bot-candy-${i+1}`,type:'TOKEN',name:'Rare Candy',tokenDefinitionId:'rare-candy'}]}))];
 fixture.pokemonRecords=fixture.players.map(p=>({id:`pokemon-${p.id}`,name:'Gible',trainerId:p.id,status:'Active',rosterType:'Active'}));
 fixture.players[1].inventory.push({id:'bot-immunity',name:'Immunity',type:'TOKEN',tokenDefinitionId:'immunity'});
 const gameId=await navigateProduction(fixture,marker),gamePath=path.join(server.dataDir,'games',`${gameId}.json`),usersPath=path.join(server.dataDir,'users.json');
 const users=JSON.parse(fs.readFileSync(usersPath,'utf8')),game=JSON.parse(fs.readFileSync(gamePath,'utf8'));
 users.users.push({id:'qa-host',loginId:'qa-host',displayName:'QA Host',role:'admin',gameIds:[gameId],passwordSalt:'salt',passwordHash:require('node:crypto').createHash('sha256').update('salt:password').digest('hex')});
 game.members=[{userId:'qa-host',role:'owner'}];game.state.players[0].siteUserId='qa-host';game.state.testingTools={...game.state.testingTools,freeMode:true};
 for(let i=1;i<=4;i++) {const id=`${gameId}-test-player-${i}`;users.users.push({id,loginId:id,displayName:`Test Player ${i}`,role:'player',gameIds:[gameId],passwordHash:''});game.members.push({userId:id,role:'player'});game.state.players[i].siteUserId=id;}
 fs.writeFileSync(usersPath,JSON.stringify(users));fs.writeFileSync(gamePath,JSON.stringify(game));
 await evaluate('fetch("/api/users/login",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({loginId:"qa-host",password:"password"})}).then(r=>r.json())');
 await evaluate('loadSiteShellData()');await evaluate('loadBackendState({renderAfter:false})');
 await evaluate("state.liveRefereeCollapsed=false;renderLiveRefereePanel()");
 assert.equal(await evaluate('liveRefereeQaPlayers().length'),5);
 for(let i=1;i<=4;i++) {
   await evaluate(`els.liveRefereePanel.querySelector('[data-live-qa-seat="bot-${i}"]').click()`);
   assert.equal(await evaluate('liveRefereeControlledPlayerId()'),`bot-${i}`);
   assert.equal(await evaluate('liveRefereeControlAccess().allowed'),true);
 }
 await evaluate("claimProvisionalEffect({playerId:liveRefereeControlledPlayerId(),inventoryRecordId:'bot-candy-4',effectContractId:'rare-candy'})");
 await evaluate("state.liveRefereeEffectDraft={...state.liveRefereeEffectDraft,targetPokemonId:'pokemon-bot-4',targetPlayerId:'bot-4'}");
 const activity=await evaluate('confirmProvisionalDeclaration()');assert.equal(activity.actorPlayerId,'bot-4');
 await evaluate("renderLiveRefereePanel();els.liveRefereePanel.querySelector('[data-live-qa-seat=\"\"]').click()");
 const resolved=await evaluate(`(async()=>{for(let i=0;i<100;i++){const a=state.interactionEvents.find(e=>e.id===${JSON.stringify(activity.id)}),p=currentInteractionPromptPriority(a,currentInteractionPromptStep(a),state);const access=liveRefereeControlAccess();if(!access.allowed)throw Error('QA seat cannot act: '+JSON.stringify(access));if(a.status==='resolved')return {resolution:{result:a.resolution}};if(p.complete){await new Promise(r=>setTimeout(r,30));continue;}if(liveRefereeControlledPlayerId()!==p.currentPriorityPlayerId)throw Error('Did not follow responder');await handleLiveTablePass(a.id,liveRefereeControlledPlayerId());}throw Error('Priority did not finish');})()`);
 assert.equal(resolved.resolution.result,'resolved');await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');
 assert.equal(await evaluate("state.players.find(p=>p.id==='bot-4').inventory.some(i=>i.id==='bot-candy-4')"),false);
 assert.equal(await evaluate("findPokemonRecord('pokemon-bot-4').effectBuffs.some(b=>b.type==='levelBonus')"),true);
 await evaluate("state.liveRefereeCollapsed=false;renderLiveRefereePanel();els.liveRefereePanel.querySelector('[data-live-qa-seat=\"bot-3\"]').click()");
 await evaluate("claimProvisionalEffect({playerId:liveRefereeControlledPlayerId(),inventoryRecordId:'bot-candy-3',effectContractId:'rare-candy'})");
 await evaluate("state.liveRefereeEffectDraft={...state.liveRefereeEffectDraft,targetPokemonId:'pokemon-bot-3',targetPlayerId:'bot-3'}");
 const second=await evaluate('confirmProvisionalDeclaration()');
 await evaluate("renderLiveRefereePanel();els.liveRefereePanel.querySelector('[data-live-qa-seat=\"\"]').click()");
 await evaluate(`(async()=>{for(let i=0;i<8;i++){const a=state.interactionEvents.find(e=>e.id===${JSON.stringify(second.id)}),p=currentInteractionPromptPriority(a,currentInteractionPromptStep(a),state);if(liveRefereeControlledPlayerId()!==p.currentPriorityPlayerId)throw Error('Wrong responder');if(p.currentPriorityPlayerId==='bot-1')return sendRefereeCommand('respond',{activityId:a.id,promptId:'event:'+a.id,playerId:liveRefereeControlledPlayerId(),inventoryRecordId:'bot-immunity'});await handleLiveTablePass(a.id,liveRefereeControlledPlayerId());}throw Error('No bot response turn');})()`);
 await evaluate(`(async()=>{for(let i=0;i<100;i++){const a=state.interactionEvents.find(e=>e.id===${JSON.stringify(second.id)}),p=currentInteractionPromptPriority(a,currentInteractionPromptStep(a),state);if(!liveRefereeControlAccess().allowed)throw Error('Cannot finish response');if(a.status==='resolved')return;if(p.complete){await new Promise(r=>setTimeout(r,30));continue;}await handleLiveTablePass(a.id,liveRefereeControlledPlayerId());}throw Error('Response did not finish');})()`);
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');
 assert.equal(await evaluate(`state.interactionEvents.find(e=>e.id===${JSON.stringify(second.id)}).resolution`),'negated');
 assert.equal(await evaluate("state.players.find(p=>p.id==='bot-1').inventory.some(i=>i.id==='bot-immunity')"),false);
 await evaluate("state.liveRefereeCollapsed=false;renderLiveRefereePanel();els.liveRefereePanel.scrollIntoView()");
 assert.equal(await evaluate("els.liveRefereePanel.querySelector('[data-referee-disclosure=demo]').open"),false);
 await evaluate("els.liveRefereePanel.querySelector('[data-referee-disclosure=demo] summary').click();renderLiveRefereePanel()");
 assert.equal(await evaluate("els.liveRefereePanel.querySelector('[data-referee-disclosure=demo]').open"),true);
 await evaluate("els.liveRefereePanel.querySelector('[data-referee-disclosure=demo] summary').click();els.liveRefereePanel.querySelector('[data-referee-disclosure=table] summary').click();renderLiveRefereePanel()");
 assert.equal(await evaluate("els.liveRefereePanel.querySelector('[data-referee-disclosure=table]').open"),true);
 assert.equal(await evaluate("!!els.liveRefereePanel.querySelector('[data-live-referee-drag-handle]') && !!els.liveRefereePanel.querySelector('[data-live-referee-resize-handle]')"),true);
 await evaluate("els.liveRefereePanel.querySelector('[data-referee-disclosure=table] summary').click();renderLiveRefereePanel()");
 const shot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(os.tmpdir(),'rival-saga-qa-seats.png'),Buffer.from(shot.data,'base64'));
 fs.writeFileSync(path.join(__dirname,'../artifacts/referee-cleanup-desktop.png'),Buffer.from(shot.data,'base64'));
 await evaluate("els.liveRefereePanel.querySelector('[data-referee-disclosure=table] summary').click();renderLiveRefereePanel()");
 const tableShot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,'../artifacts/referee-cleanup-table.png'),Buffer.from(tableShot.data,'base64'));
 await evaluate("els.liveRefereePanel.querySelector('[data-referee-disclosure=table] summary').click();state.liveRefereeWidth=440;state.liveRefereeHeight=540;renderLiveRefereePanel()");
 assert.equal(await evaluate("els.liveRefereePanel.scrollWidth <= els.liveRefereePanel.clientWidth+1"),true);
 await evaluate("els.liveRefereePanel.querySelector('[data-referee-disclosure=demo] summary').click();renderLiveRefereePanel()");
 const narrowShot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,'../artifacts/referee-cleanup-narrow.png'),Buffer.from(narrowShot.data,'base64'));
 // Mode revocation must remove all host impersonation controls immediately.
 await evaluate('state.testingTools.freeMode=false;state.testingTools.ignoreTurnOrder=false');assert.equal(await evaluate('liveRefereeQaPlayers().length'),0);
 assert.equal(await evaluate('liveRefereeControlledPlayerId()'),'gold');
 assertNoNewBrowserErrors(errorStart);
});

test('[REF-CHOICE-UI] shared searchable Token cards preserve exact targets and multi-Trainer selections',async()=>{
 const marker='browser-token-choice-ui',errorStart=browserErrors.length,fixture={...controlStateFixture(marker),perkSystem:{}};
 fixture.players[0].inventory.push({id:'choice-haze',name:'Haze',type:'TOKEN',tokenDefinitionId:'haze'});
 fixture.phaseState={'Kanto:G1':{currentPhase:'action'}};fixture.currentPhase='action';
 fixture.pokemonRecords.push({...structuredClone(fixture.pokemonRecords.find(p=>p.id==='red-garchomp')),id:'red-copy-private-identifier'});
 await navigateProduction(fixture,marker);
 await evaluate("state.liveRefereeCollapsed=false;state.activePlayerId='gold';liveRefereeSetScreen('tokenTarget','Clear Smog')");
 assert.equal(await evaluate("els.liveRefereePanel.querySelector('select[data-live-referee-effect-field=\"targetPokemonId\"]').hidden"),true);
 await evaluate("els.liveRefereePanel.querySelector('[data-choice-trainer=\"red\"]').click()");
 assert.equal(await evaluate("[...els.liveRefereePanel.querySelectorAll('[data-choice-value]')].every(b=>findPokemonRecord(b.dataset.choiceValue).trainerId==='red')"),true);
 await evaluate("const search=els.liveRefereePanel.querySelector('.token-choice-search');search.value='Garchomp';search.dispatchEvent(new Event('input',{bubbles:true}))");
 assert.equal(await evaluate("els.liveRefereePanel.querySelectorAll('[data-choice-value]').length"),3);
 assert.doesNotMatch(await evaluate('els.liveRefereePanel.innerText'),/red-copy-private-identifier|Exact ID/);
 assert.match(await evaluate('els.liveRefereePanel.innerText'),/Copy 1/i);
 await evaluate("els.liveRefereePanel.querySelector('[data-choice-value=\"red-copy-private-identifier\"]').click()");
 assert.equal(await evaluate('state.liveRefereeEffectDraft.targetPokemonId'),'red-copy-private-identifier');
 assert.match(await evaluate("els.liveRefereePanel.querySelector('.token-choice-summary').innerText"),/Copy 3.*Red/);
 assert.equal(await evaluate("els.liveRefereePanel.querySelector('[data-live-referee-effect-submit]').disabled"),false);
 await evaluate("els.liveRefereePanel.querySelector('.token-choice-clear').click()");
 assert.equal(await evaluate('state.liveRefereeEffectDraft.targetPokemonId'),'');
 assert.equal(await evaluate("els.liveRefereePanel.querySelector('[data-live-referee-effect-submit]').disabled"),true);
 await evaluate("els.liveRefereePanel.querySelector('[data-choice-trainer=\"steevee\"]').click()");
 assert.equal(await evaluate('state.liveRefereeEffectDraft.targetPokemonId'),'');
 await evaluate("liveRefereeSetScreen('tokenTarget','Toxic Orb')");
 assert.equal(await evaluate("[...els.liveRefereePanel.querySelectorAll('.live-referee-wicked-player')].filter(c=>!c.hidden).length"),1);
 assert.doesNotMatch(await evaluate('els.liveRefereePanel.innerText'),/Exact ID|red-copy-private-identifier/);
 await evaluate("state.liveRefereeSelectedEffectName='Haze';state.liveRefereeEffectDraft=null;state.liveRefereeScreen='tokenTarget';renderLiveRefereePanel()");
 await evaluate("els.liveRefereePanel.querySelector('[data-haze-curse-target]:not(:disabled)').click()");
 await evaluate("els.liveRefereePanel.querySelectorAll('.token-choice-tabs button')[1].click()");
 assert.equal(await evaluate("els.liveRefereePanel.querySelectorAll('[data-haze-curse-target]:checked').length"),1);
 assert.match(await evaluate('els.liveRefereePanel.innerText'),/Selections stay selected/);
 await evaluate("liveRefereeSetScreen('tokenTarget','Clear Smog');els.liveRefereePanel.scrollIntoView()");
 const desktop=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(os.tmpdir(),'rival-token-choices-desktop.png'),Buffer.from(desktop.data,'base64'));
 await evaluate("els.liveRefereePanel.style.width='360px';renderLiveRefereePanel()");
 assert.equal(await evaluate("(()=>{const grid=els.liveRefereePanel.querySelector('.token-choice-grid');return grid.scrollWidth<=grid.clientWidth+1;})()"),true);
 assert.equal(await evaluate("(()=>{const panel=els.liveRefereePanel.getBoundingClientRect(),picker=els.liveRefereePanel.querySelector('.token-choice-picker').getBoundingClientRect();return picker.right<=panel.right && picker.left>=panel.left;})()"),true,'Chooser fits the narrow panel');
 const narrow=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(os.tmpdir(),'rival-token-choices-narrow.png'),Buffer.from(narrow.data,'base64'));
 await evaluate("els.liveRefereePanel.style.width='900px';ensurePokemonBuildDataLoaded({renderOnLoad:false})");
 await evaluate("state.players[0].inventory.push({id:'choice-move',name:'Move Deleter',type:'TOKEN',tokenDefinitionId:'move-deleter'});liveRefereeSetScreen('tokenTarget','Move Deleter')");
 assert.ok(await evaluate("els.liveRefereePanel.querySelectorAll('.token-choice-description').length"));
 assert.equal(await evaluate("els.liveRefereePanel.querySelectorAll('[data-choice-value]').length"),48);
 await evaluate("els.liveRefereePanel.querySelector('.token-choice-more').click()");
 assert.equal(await evaluate("els.liveRefereePanel.querySelectorAll('[data-choice-value]').length"),96);
 await evaluate("els.liveRefereePanel.querySelector('[data-choice-value]').click()");
 assert.ok(await evaluate('state.liveRefereeEffectDraft.targetText'));
 for(const width of [900,360]){
  const geometry=await evaluate(`(()=>{const p=els.liveRefereePanel;p.style.width='${width}px';p.style.height='500px';const content=p.querySelector('.live-referee-scroll-content'),button=p.querySelector('[data-live-referee-effect-submit]'),before=button.getBoundingClientRect();content.scrollTop=content.scrollHeight;const after=button.getBoundingClientRect(),panel=p.getBoundingClientRect();return {scrolls:content.scrollHeight>content.clientHeight,visible:after.top>=panel.top&&after.bottom<=panel.bottom&&after.height>0,fixed:Math.abs(before.top-after.top)<1};})()`);
  assert.equal(geometry.scrolls,true);assert.equal(geometry.visible,true,'Confirmation remains inside resized panel');assert.equal(geometry.fixed,true,'Scrolling choices does not move confirmation');
 }
 const details=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(os.tmpdir(),'rival-token-move-details.png'),Buffer.from(details.data,'base64'));
 assertNoNewBrowserErrors(errorStart);
});

for (const onLoad of [true,false]) test(`[REF-AUTO-COMPLETE] automatic completion ${onLoad?'on load':'after last pass'} without host finalization`, async () => {
 const marker='browser-auto-complete-'+onLoad, errorStart=browserErrors.length;
 const chain=require('./referee-response-fixture');
 const ready=onLoad ? chain.passAll(chain.undeclaredFixture()) : chain.undeclaredFixture();
 const gameId=await navigateProduction({...controlStateFixture(marker),...ready.state,marker,perkSystem:{}},marker);
 await evaluate("state.liveRefereeCollapsed=false;renderLiveRefereePanel()");
 if(!onLoad){
  const direct=await evaluate("(async()=>{const requests=[],original=backendFetch;backendFetch=(url,options)=>{requests.push({url,method:options?.method||'GET'});return original(url,options);};try{const a=state.interactionEvents.find(a=>a.id==='root'),step=currentInteractionPromptStep(a),priority=currentInteractionPromptPriority(a,step,state);const result=await sendRefereeCommand('pass',{activityId:a.id,promptId:step.id,playerId:priority.currentPriorityPlayerId});return {requests,delta:!!result.refereeUpdate,version:backendSync.version,expected:result.version};}finally{backendFetch=original;}})()");
  assert.equal(direct.delta,true);assert.equal(direct.version,direct.expected);
  assert.equal(direct.requests.filter(r=>r.method==='GET'&&r.url.endsWith('/state')).length,0,'No Response updates without a full-state request');
 }
 if(!onLoad) await evaluate("(async()=>{for(let i=0;i<5;i++){const a=state.interactionEvents.find(a=>a.id==='root');if(a.status!=='open')return;const s=currentInteractionPromptStep(a),p=currentInteractionPromptPriority(a,s,state);if(p.complete)return;await sendRefereeCommand('pass',{activityId:a.id,promptId:s.id,playerId:p.currentPriorityPlayerId});}})()");
 await waitUntil("state.interactionEvents.find(a=>a.id==='root').status==='resolved'");
 const saved=await loadGame(server.baseUrl,gameId);
 assert.equal(saved.state.interactionEvents.find(a=>a.id==='root').status,'resolved');
 const count=saved.state.log.filter(l=>l.type==='interaction-resolved').length;
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:true})');
 assert.equal(await evaluate("state.log.filter(l=>l.type==='interaction-resolved').length"),count);
 assert.equal(await evaluate("getCurrentLivePrompt().pendingEvent?.id==='root'"),false);
 assertNoNewBrowserErrors(errorStart);
});

let server;
let browserProcess;
let browserProfile;
let cdp;
const browserErrors = [];
const browserDiagnostics = [];
const pendingBrowserRequests = new Map();

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function availablePort() {
  const net = require("node:net");
  const listener = net.createServer();
  await new Promise((resolve, reject) => listener.listen(0, "127.0.0.1", resolve).once("error", reject));
  const port = listener.address().port;
  await new Promise((resolve) => listener.close(resolve));
  return port;
}

function browserExecutable() {
  const candidates = [
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe"
  ];
  const executable = candidates.find((candidate) => fs.existsSync(candidate));
  if (!executable) throw new Error("No supported Chromium browser was found for Token browser QA.");
  return executable;
}

async function waitForJson(url, timeoutMs = 10000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const response = await fetch(url);
      if (response.ok) return response.json();
    } catch {
      // Chromium is still opening its debugging endpoint.
    }
    await delay(50);
  }
  throw new Error(`Timed out waiting for ${url}`);
}

class CdpClient {
  constructor(url) {
    this.socket = new WebSocket(url);
    this.sequence = 0;
    this.pending = new Map();
    this.listeners = new Map();
  }

  async open() {
    await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error("Timed out opening the Chromium debugging socket.")), 10000);
      this.socket.addEventListener("open", () => {
        clearTimeout(timeout);
        resolve();
      }, { once: true });
      this.socket.addEventListener("error", (event) => {
        clearTimeout(timeout);
        reject(event);
      }, { once: true });
    });
    this.socket.addEventListener("message", (event) => {
      const message = JSON.parse(event.data);
      if (message.id) {
        const pending = this.pending.get(message.id);
        if (!pending) return;
        this.pending.delete(message.id);
        if (message.error) pending.reject(new Error(message.error.message));
        else pending.resolve(message.result || {});
        return;
      }
      (this.listeners.get(message.method) || []).forEach((listener) => listener(message.params || {}));
    });
    this.socket.addEventListener("close", () => {
      const diagnostic = browserDiagnostics.join(" ").trim();
      this.pending.forEach(({ reject, method }) => reject(new Error(
        `Chromium closed the debugging socket while waiting for ${method}.${diagnostic ? ` ${diagnostic}` : ""}`
      )));
      this.pending.clear();
    });
  }

  send(method, params = {}, timeoutMs = 10000) {
    const id = ++this.sequence;
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`Timed out waiting for Chromium command ${method}.`));
      }, timeoutMs);
      this.pending.set(id, {
        method,
        resolve: (value) => {
          clearTimeout(timeout);
          resolve(value);
        },
        reject: (error) => {
          clearTimeout(timeout);
          reject(error);
        }
      });
      this.socket.send(JSON.stringify({ id, method, params }));
    });
  }

  on(method, listener) {
    const listeners = this.listeners.get(method) || [];
    listeners.push(listener);
    this.listeners.set(method, listeners);
  }

  once(method, timeoutMs = 10000) {
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error(`Timed out waiting for CDP event ${method}`)), timeoutMs);
      const listener = (params) => {
        clearTimeout(timeout);
        const listeners = this.listeners.get(method) || [];
        this.listeners.set(method, listeners.filter((entry) => entry !== listener));
        resolve(params);
      };
      this.on(method, listener);
    });
  }

  async close() {
    if (this.socket.readyState === WebSocket.CLOSED) return;
    const closed = new Promise((resolve) => {
      const timeout = setTimeout(resolve, 1000);
      this.socket.addEventListener("close", () => {
        clearTimeout(timeout);
        resolve();
      }, { once: true });
    });
    this.socket.close();
    await closed;
  }
}

async function evaluate(expression, timeoutMs = 10000) {
  let result;
  try {
    result = await cdp.send("Runtime.evaluate", {
      expression,
      awaitPromise: true,
      returnByValue: true
    }, timeoutMs);
  } catch (error) {
    console.error(`Browser command failed: ${error.message}; expression: ${String(expression).replace(/\s+/g, " ").slice(0, 240)}; recent browser errors: ${browserErrors.slice(-5).join(" | ")}`);
    console.error('Recent pending browser requests:', [...pendingBrowserRequests.values()].slice(-8));
    throw new Error(`${error.message} Expression: ${String(expression).replace(/\s+/g, " ").slice(0, 240)}`);
  }
  if (result.exceptionDetails) {
    throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text || "Browser evaluation failed.");
  }
  return result.result?.value;
}

async function waitUntil(expression, timeoutMs = 10000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    const errorText = await evaluate("document.querySelector('#qa-error:not([hidden])')?.textContent || ''");
    if (errorText) throw new Error(errorText);
    if (await evaluate(expression)) return;
    await delay(40);
  }
  const diagnostic = await evaluate(`JSON.stringify({
    url: location.href,
    title: document.title,
    readyState: document.readyState,
    busy: document.body?.dataset.busy,
    error: document.getElementById('qa-error')?.textContent || '',
    scripts: [...document.scripts].map((script) => script.src)
  })`);
  throw new Error(`Timed out waiting for browser condition: ${expression}\n${diagnostic}\nBrowser errors: ${browserErrors.join(" | ")}`);
}

async function persistBrowserState(gameId) {
  const snapshot = await evaluate("createPersistableStateSnapshot(state)", 30000);
  const current = await loadGame(server.baseUrl, gameId);
  await saveGame(server.baseUrl, gameId, snapshot, Number(current.version || 0));
  return snapshot;
}

// Current browser scenarios use real commands; only account setup is fixture data.
async function enableFixtureHost(gameId) {
  const usersPath = path.join(server.dataDir, 'users.json');
  const users = JSON.parse(fs.readFileSync(usersPath, 'utf8'));
  const id = `host-${gameId}`;
  users.users.push({ id, loginId: id, displayName: 'QA Host', role: 'admin', gameIds: [gameId],
    passwordSalt: 'salt', passwordHash: require('node:crypto').createHash('sha256').update('salt:password').digest('hex') });
  fs.writeFileSync(usersPath, JSON.stringify(users));
  const file = path.join(server.dataDir, 'games', `${gameId}.json`);
  const store = require('../game-record-store').createStore();
  const game = store.read(file);
  game.members = [{ userId: id, role: 'owner' }];
  game.state.testingTools = { ...game.state.testingTools, freeMode: true };
  store.write(file, game);
  await evaluate(`fetch('/api/users/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({loginId:${JSON.stringify(id)},password:'password'})}).then(r=>r.json())`);
  await evaluate('loadSiteShellData()');
  await evaluate('loadBackendState({renderAfter:false})');
  await evaluate('saveState({immediate:true,immediateBackend:true})');
}

async function declareBrowserToken(playerId, inventoryRecordId, effectContractId, draft) {
  await evaluate('saveState({immediate:true,immediateBackend:true})');
  assert.equal(await evaluate('backendSync.saveStatus === "conflict"'), false, inventoryRecordId + ': ' + await evaluate('JSON.stringify({error:backendSync.saveError,dirty:backendStateSaveIsDirty(),version:backendSync.version,conflicts:window.qaConflicts})'));
  await evaluate(`claimProvisionalEffect(${JSON.stringify({playerId, inventoryRecordId, effectContractId})})`);
  await evaluate(`state.liveRefereeEffectDraft={...state.liveRefereeEffectDraft,...${JSON.stringify(draft)}}`);
  const activity = await evaluate('confirmProvisionalDeclaration()');
  assert.equal(activity?.payload?.serverRefereeOwned, true, 'declaration must be server-owned');
  return activity;
}

test('[V4-FULL-RECOVERY] production recovery, exact recipients, reload and undo',async()=>{
 const marker='v4-full-recovery',errorStart=browserErrors.length,gameId=await navigateProduction(controlStateFixture(marker),marker);await enableFixtureHost(gameId);await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation()');
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json'),g=store.read(file),playerId=g.state.activePlayerId;
 g.state.phaseState[g.state.series+':G'+g.state.gym]={currentPhase:'battle-results',flowState:'victoryRoad'};g.state.interactionEvents=[];g.state.lingeringStatuses=[];const owned=g.state.pokemonRecords.find(p=>p.trainerId===playerId&&p.status==='Active');g.state.globalPokemonRules={[require('../pokemon-identity').pokemonRuleKey(owned.name)]:{name:owned.name,status:'Restricted',lastSeries:g.state.series,lastGym:g.state.gym,durationGyms:3}};g.state.lingeringStatuses=[{id:'recovery-curse',type:'curse-flame-orb',isCurse:true,status:'active',targetPokemonName:owned.name,applicationScope:'globalSpecies',series:g.state.series,gym:g.state.gym,durationGyms:3}];g.state.pokemonRecords.push({id:'recovery-released',trainerId:playerId,name:'Abra',status:'Released',rosterType:'Released',releasedSeries:g.state.series,releasedGym:g.state.gym,releasedAt:'2026-11-25T20:00:00Z'});
 g.state.gymResults=[{id:'jailbreak-result',key:g.state.series+':G'+g.state.gym,finalizedAt:'now',placements:g.state.players.map((p,i)=>({playerId:p.id,rank:p.id===playerId?1:i+2}))}];
 const L=require('../victory-road-ledger'),draws=[.8,.99],start=L.start(g,{playerId,expectedVersion:g.version,requestId:'start'},{now:'now',random:()=>draws.shift()});assert.equal(start.ok,true,start.reason);g.victoryRoad=start.ledger;
 const selected=L.select(g,{playerId,rollId:start.roll.id,expectedVersion:g.version,requestId:'select'},{now:'now',eligibility:()=>true,random:()=>.65});assert.equal(selected.ok,true,selected.reason);g.victoryRoad=selected.ledger;assert.equal(selected.roll.sliceId,'full-recovery');g.victoryRoad.rolls[0].gateAcceptedAt='now';g.victoryRoad.rolls[0].sliceAcceptedAt='now';const windows=require('../post-roll-window'),opened=windows.open(g,{kind:'victory-road',rollId:start.roll.id,stage:'slice'});Object.assign(g,windows.accept(opened.game,opened.window.id,playerId).game);store.write(file,g);
 await evaluate('loadBackendState({renderAfter:false})');await evaluate('state.activePage="battlePhase";render();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-recovery-confirm]")');
await evaluate('document.querySelector("[data-vr-training]").scrollIntoView({block:"center"})');await waitUntil('document.getElementById("gameHydrationScreen").classList.contains("hidden")');const shot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,'../artifacts/v4-full-recovery-choices.png'),Buffer.from(shot.data,'base64'));
 await evaluate('document.querySelector("[data-recovery-confirm]").click()');await waitUntil('!!document.querySelector("[data-recovery-undo]")');const saved=store.read(file);assert.equal(saved.state.pokemonRecords.find(p=>p.id==='recovery-released').status,'Active');assert.ok(saved.state.lingeringStatuses.find(s=>s.id==='recovery-curse').excludedRosterInstanceIds.includes(owned.id));
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');assert.equal(await evaluate('state.pokemonRecords.find(p=>p.id==="recovery-released").status'),'Active');assert.equal(await evaluate('controlTokenEffects.pokemonHasRestrictImmunity(state,state.pokemonRecords.find(p=>p.id==='+JSON.stringify(owned.id)+'),controlTokenEffectOptions())'),true);
 await evaluate('renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-recovery-undo]")');await evaluate('document.querySelector("[data-recovery-undo]").click()');await waitUntil('!!document.querySelector("[data-recovery-confirm]")');const undone=store.read(file);assert.equal(undone.state.pokemonRecords.find(p=>p.id==='recovery-released').status,'Released');assert.equal(undone.state.lingeringStatuses.find(s=>s.id==='recovery-curse').excludedRosterInstanceIds,undefined);const empty=store.read(file);empty.state.globalPokemonRules={};empty.state.lingeringStatuses=[];empty.state.pokemonRecords.find(p=>p.id==='recovery-released').status='Active';empty.state.pokemonRecords.find(p=>p.id==='recovery-released').rosterType='Active';store.write(file,empty);
 await evaluate('loadBackendState({renderAfter:false});renderGymResultsPreview()');await evaluate('document.querySelector("[data-vr-saved]").click()');await waitUntil('document.querySelector("[data-recovery-confirm]")?.textContent.includes("Free")');await evaluate('document.querySelector("[data-recovery-confirm]").click()');await waitUntil('!document.querySelector("[data-recovery-confirm]")');const replacement=store.read(file);assert.notEqual(replacement.victoryRoad.rolls[0].sliceId,'full-recovery');assert.equal(replacement.victoryRoad.events.at(-1).free,true);assert.deepEqual(replacement.state.players.map(p=>p.inventory),empty.state.players.map(p=>p.inventory));assertNoNewBrowserErrors(errorStart);
});

test('[V4-CEASEFIRE] production payment, schedule, reload, undo and next-Gym declaration gate',async()=>{
 const marker='v4-ceasefire',errorStart=browserErrors.length,gameId=await navigateProduction(controlStateFixture(marker),marker);await enableFixtureHost(gameId);await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation()');
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json'),g=store.read(file),playerId=g.state.activePlayerId;
 g.state.phaseState[g.state.series+':G'+g.state.gym]={currentPhase:'battle-results',flowState:'victoryRoad'};g.state.interactionEvents=[];g.state.lingeringStatuses=[];g.state.globalPokemonRules={};const balance=g.state.players.find(p=>p.id===playerId).balance;
 g.state.gymResults=[{id:'jailbreak-result',key:g.state.series+':G'+g.state.gym,finalizedAt:'now',placements:g.state.players.map((p,i)=>({playerId:p.id,rank:p.id===playerId?1:i+2}))}];
 const L=require('../victory-road-ledger'),draws=[.8,.99],start=L.start(g,{playerId,expectedVersion:g.version,requestId:'start'},{now:'now',random:()=>draws.shift()});assert.equal(start.ok,true,start.reason);g.victoryRoad=start.ledger;
 const selected=L.select(g,{playerId,rollId:start.roll.id,expectedVersion:g.version,requestId:'select'},{now:'now',eligibility:()=>true,random:()=>.9});assert.equal(selected.ok,true,selected.reason);g.victoryRoad=selected.ledger;assert.equal(selected.roll.sliceId,'ceasefire');g.victoryRoad.rolls[0].gateAcceptedAt='now';const opened=require('../post-roll-window').open(g,{kind:'victory-road',rollId:start.roll.id,stage:'slice'});Object.assign(g,opened.game);store.write(file,g);
 await evaluate('loadBackendState({renderAfter:false})');await evaluate('state.activePage="battlePhase";render();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-vr-command=accept-spin]")');await evaluate('document.querySelector("[data-vr-command=accept-spin]").click()');await waitUntil('!!document.querySelector("[data-ceasefire-confirm]")');
await evaluate('document.querySelector("[data-vr-training]").scrollIntoView({block:"center"})');await waitUntil('document.getElementById("gameHydrationScreen").classList.contains("hidden")');const shot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,'../artifacts/v4-ceasefire-choices.png'),Buffer.from(shot.data,'base64'));
 await evaluate('document.querySelector("[data-ceasefire-confirm]").click()');await waitUntil('!!document.querySelector("[data-ceasefire-undo]")');const saved=store.read(file);assert.equal(saved.state.players.find(p=>p.id===playerId).balance,balance+4000);assert.equal(saved.state.modifierInstances.length,1);
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');assert.equal(await evaluate('state.players.find(p=>p.id==='+JSON.stringify(playerId)+').balance'),balance+4000);
 await evaluate('renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-ceasefire-undo]")');await evaluate('document.querySelector("[data-ceasefire-undo]").click()');await waitUntil('!!document.querySelector("[data-ceasefire-confirm]")');const undone=store.read(file);assert.equal(undone.state.players.find(p=>p.id===playerId).balance,balance);assert.equal(undone.state.modifierInstances.length,0);
 const next=store.read(file);next.state.modifierInstances=saved.state.modifierInstances;next.state.gym=Number(next.state.gym)+1;next.state.phaseState[next.state.series+':G'+next.state.gym]={currentPhase:'action'};next.state.interactionEvents=[];const actor=next.state.players.find(p=>p.id===playerId);actor.inventory.push({id:'ceasefire-steal',name:'Steal',type:'TOKEN',tokenDefinitionId:'steal-token'});store.write(file,next);await evaluate('loadBackendState({renderAfter:false})');
 assert.equal(await evaluate('getUsableEffectsForContext({playerId:'+JSON.stringify(playerId)+'}).groups.some(g=>g.definition.id==="steal-token")'),false);
 const before=store.read(file);const response=await evaluate('fetch('+JSON.stringify('/api/games/'+gameId+'/provisional-declarations')+',{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify('+JSON.stringify({declaringPlayerId:playerId,inventoryRecordId:'ceasefire-steal',effectContractId:'steal-token',expectedVersion:before.version})+')}).then(async r=>({status:r.status,body:await r.json()}))');assert.equal(response.status,409,JSON.stringify(response));assert.match(JSON.stringify(response.body),/Ceasefire/);assert.equal(store.read(file).version,before.version);assert.equal(store.read(file).state.players.find(p=>p.id===playerId).inventory.some(i=>i.id==='ceasefire-steal'),true);

 // Exercise the actual Clear Smog picker and authoritative confirmation under Ceasefire.
 const seeded=store.read(file),seat=seeded.state.players.find(p=>p.id===playerId);
 seat.inventory.push({id:'ceasefire-smog',name:'Clear Smog',type:'TOKEN',tokenDefinitionId:'clear-smog'});
 const own=seeded.state.pokemonRecords.find(p=>p.trainerId===playerId&&(p.rosterType||'Active')==='Active'),rival=seeded.state.pokemonRecords.find(p=>p.trainerId!==playerId&&(p.rosterType||'Active')==='Active');
 assert.ok(own&&rival);store.write(file,seeded);await evaluate('loadBackendState({renderAfter:false})');
 await evaluate('claimProvisionalEffect('+JSON.stringify({playerId,inventoryRecordId:'ceasefire-smog',effectContractId:'clear-smog'})+')');
 const options=await evaluate('Array.from(document.querySelectorAll("[data-live-referee-effect-field=targetPokemonId] option")).map(o=>o.value)');
 assert.ok(options.includes(own.id));assert.equal(options.includes(rival.id),false);
 const pending=store.read(file),event=pending.state.interactionEvents.find(e=>e.payload?.declarationStage==='provisional');
 assert.ok(event);
 const bad={expectedVersion:pending.version,expectedDeclarationRevision:event.payload.declarationRevision||1,declaringPlayerId:playerId,draftSelections:{targetPokemonId:rival.id}};
 const rejected=await evaluate('fetch('+JSON.stringify('/api/games/'+gameId+'/provisional-declarations/'+event.id+'/confirm')+',{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify('+JSON.stringify(bad)+')}).then(async r=>({status:r.status,body:await r.json()}))');
 assert.equal(rejected.status,409);assert.match(JSON.stringify(rejected.body),/Ceasefire/);assert.equal(store.read(file).version,pending.version);
 const rejectedError=browserErrors.findIndex((e,i)=>i>=errorStart&&e.includes('409 (Conflict)')&&e.includes('/'+event.id+'/confirm'));if(rejectedError>=0)browserErrors.splice(rejectedError,1);
 const expected=browserErrors.findIndex((e,i)=>i>=errorStart&&e.includes('409 (Conflict)')&&e.includes('/provisional-declarations'));if(expected>=0)browserErrors.splice(expected,1);
 assertNoNewBrowserErrors(errorStart);
});

test('[V4-JAILBREAK] production Unban choices, personal exemption, reload and undo',async()=>{
 const marker='v4-jailbreak',errorStart=browserErrors.length,gameId=await navigateProduction(controlStateFixture(marker),marker);await enableFixtureHost(gameId);await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation()');
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json'),g=store.read(file),playerId=g.state.activePlayerId;
 g.state.phaseState[g.state.series+':G'+g.state.gym]={currentPhase:'battle-results',flowState:'victoryRoad'};g.state.interactionEvents=[];g.state.lingeringStatuses=[];g.state.globalPokemonRules=Object.fromEntries(['Abra','Mew','Pikachu'].map(name=>[name.toLowerCase(),{name,status:'Banned'}]));
 g.state.gymResults=[{id:'jailbreak-result',key:g.state.series+':G'+g.state.gym,finalizedAt:'now',placements:g.state.players.map((p,i)=>({playerId:p.id,rank:p.id===playerId?1:i+2}))}];
 const L=require('../victory-road-ledger'),draws=[.8,.99],start=L.start(g,{playerId,expectedVersion:g.version,requestId:'start'},{now:'now',random:()=>draws.shift()});assert.equal(start.ok,true,start.reason);g.victoryRoad=start.ledger;
 const selected=L.select(g,{playerId,rollId:start.roll.id,expectedVersion:g.version,requestId:'select'},{now:'now',eligibility:()=>true,random:()=>.5});assert.equal(selected.ok,true,selected.reason);g.victoryRoad=selected.ledger;assert.equal(selected.roll.sliceId,'jailbreak');g.victoryRoad.rolls[0].gateAcceptedAt='now';g.victoryRoad.rolls[0].sliceAcceptedAt='now';store.write(file,g);
 await evaluate('loadBackendState({renderAfter:false})');await evaluate('state.activePage="battlePhase";render();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-jailbreak-species]")');
 await evaluate('document.querySelector("[data-jailbreak-species=Abra]").click();document.querySelector("[data-jailbreak-species=Mew]").click()');await evaluate('document.querySelector("[data-vr-training]").scrollIntoView({block:"center"})');await waitUntil('document.getElementById("gameHydrationScreen").classList.contains("hidden")');const shot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,'../artifacts/v4-jailbreak-choices.png'),Buffer.from(shot.data,'base64'));
 await evaluate('document.querySelector("[data-jailbreak-confirm]").click()');await waitUntil('!!document.querySelector("[data-jailbreak-undo]")');const saved=store.read(file);assert.equal(saved.state.globalPokemonRules.abra.status,'Unbanned');assert.equal(saved.state.globalPokemonRules.mew.status,'Unbanned');assert.equal(saved.state.globalPokemonRules.pikachu.status,'Banned');assert.equal(saved.state.lingeringStatuses.filter(s=>s.type==='victory-road-jailbreak').length,1);
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');assert.equal(await evaluate('controlTokenEffects.pokemonHasRestrictImmunity(state,{id:"probe",trainerId:'+JSON.stringify(playerId)+'},controlTokenEffectOptions())'),true);
 await evaluate('renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-jailbreak-undo]")');await evaluate('document.querySelector("[data-jailbreak-undo]").click()');await waitUntil('!!document.querySelector("[data-jailbreak-confirm]")');const undone=store.read(file);assert.ok(Object.values(undone.state.globalPokemonRules).every(r=>r.status==='Banned'));assert.equal(undone.state.lingeringStatuses.filter(s=>s.type==='victory-road-jailbreak').length,0);assertNoNewBrowserErrors(errorStart);
});

test('[V4-WITNESS-TARGETS] production picker hides protected Trainer and server rejects forged confirmation without spending',async()=>{
 const marker='v4-witness-targets',errorStart=browserErrors.length,gameId=await navigateProduction(controlStateFixture(marker),marker);await enableFixtureHost(gameId);
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json'),g=store.read(file),actor=g.state.players.find(p=>p.id===g.state.activePlayerId),target=g.state.players.find(p=>p.id!==actor.id);
 g.state.gym=2;g.state.currentPhase='action';g.state.phaseState={'Kanto:G2':{currentPhase:'action'}};g.state.interactionEvents=[];actor.inventory.push({id:'witness-embargo',name:'Embargo',type:'TOKEN',tokenDefinitionId:'embargo'});
 g.state=require('../witness-protection').apply({...g.state,gym:1},{id:'witness',playerId:target.id},'award').state;g.state.gym=2;store.write(file,g);
 await evaluate('loadBackendState({renderAfter:false})');await evaluate('claimProvisionalEffect('+JSON.stringify({playerId:actor.id,inventoryRecordId:'witness-embargo',effectContractId:'embargo'})+')');
 assert.equal(await evaluate('Array.from(document.querySelectorAll("[data-live-referee-effect-field=targetPlayerId] option")).some(o=>o.value==='+JSON.stringify(target.id)+')'),false);
 const shot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,'../artifacts/v4-witness-targets.png'),Buffer.from(shot.data,'base64'));
 const before=store.read(file),e=before.state.interactionEvents.find(e=>e.payload?.declarationStage==='provisional');assert.ok(e);
 const body={expectedVersion:before.version,expectedDeclarationRevision:e.payload.declarationRevision||1,declaringPlayerId:actor.id,draftSelections:{targetPlayerId:target.id}};
 const result=await evaluate('fetch('+JSON.stringify('/api/games/'+gameId+'/provisional-declarations/'+e.id+'/confirm')+',{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify('+JSON.stringify(body)+')}).then(async r=>({status:r.status,body:await r.json()}))');assert.equal(result.status,409,JSON.stringify(result));assert.match(JSON.stringify(result.body),/Witness Protection/);
 assert.deepEqual(store.read(file).state.players,before.state.players);assert.equal(store.read(file).version,before.version);
 const expectedError=browserErrors.findIndex((text,i)=>i>=errorStart&&text.includes('409 (Conflict)')&&text.includes('/'+e.id+'/confirm'));if(expectedError>=0)browserErrors.splice(expectedError,1);
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');assert.equal(await evaluate('state.players.find(p=>p.id==='+JSON.stringify(actor.id)+').inventory.some(i=>i.id==="witness-embargo")'),true);assertNoNewBrowserErrors(errorStart);
});

async function seedCompletedBattleTargets(gameId, targetIds) {
  const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json');
  const game=store.read(file);
  game.state.gym=2;game.state.currentPhase='action';game.state.phaseState['Kanto:G2']={currentPhase:'action'};
  game.state.phaseState['Kanto:G1']={currentPhase:'shop'};
  const brought=['red','gold'].map(playerId=>({playerId,pokemonIds:Array.from({length:6},(_,i)=>playerId==='red'&&targetIds[i]?targetIds[i]:playerId+'-prior-'+i)}));
  game.battlePreparationReceipts=[{requestId:'browser-prior-battle',gymId:'Kanto:G1',broughtPokemonByPlayer:brought}];
  game.state.battleRecords=[{id:'browser-prior-battle',series:'Kanto',gym:1,player1Id:'red',player2Id:'gold',winnerId:'gold',player1Pokemon:brought[0].pokemonIds.map(pokemonId=>({pokemonId})),player2Pokemon:brought[1].pokemonIds.map(pokemonId=>({pokemonId}))}];
  game.latestCompletedBattleTargets=require('../completed-battle-targets').completionCandidate(game,'Kanto',1).source;
  assert.ok(game.latestCompletedBattleTargets);store.write(file,game);
  await evaluate('loadBackendState({renderAfter:false})');
  await evaluate('saveState({immediate:true,immediateBackend:true})');
}

async function finishBrowserResponses(activityId) {
  await evaluate(`(async()=>{
    for(let i=0;i<16;i++) {
      const a=state.interactionEvents.find(e=>e.id===${JSON.stringify(activityId)});
      if(a.status==='resolved') return;
      const p=currentInteractionPromptPriority(a,currentInteractionPromptStep(a),state);
      if(p.complete) await handleLiveTableResolve(a.id);
      else await handleLiveTablePass(a.id,p.currentPriorityPlayerId);
      while(refereeAutoFlight) await new Promise(resolve=>setTimeout(resolve,10));
    }
    throw Error('Response priority did not finish');
  })()`);
  await waitUntil(`state.interactionEvents.find(e=>e.id===${JSON.stringify(activityId)})?.status==='resolved' && !refereeAutoFlight && refereeCommandFlights.size===0`);
}

async function undoBrowserResolution(gameId, activityId = '') {
  const stored = require('../game-record-store').createStore().read(path.join(server.dataDir, 'games', `${gameId}.json`));
  const decision = stored.undoFoundation.decisions.findLast(d => d.status !== 'undone' && d.type === 'undoRefereeResolution' && (!activityId || d.activityId === activityId));
  assert.ok(decision, 'resolution must have a server undo decision');
  const blocked = require('../referee-resolution-undo').reason(stored, decision);
  if (blocked) {
    fs.writeFileSync(path.join(__dirname, '../artifacts/b74-undo-blocker.json'), JSON.stringify({decision, state:stored.state}, null, 2));
    assert.fail(decision.id + ': ' + blocked);
  }
  await evaluate(`sendUndoCommand('undo-referee-use',${JSON.stringify(decision.id)})`);
}

async function navigate(scenarioId, { local = false } = {}) {
  const gameId = `${scenarioId.toLowerCase()}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const bootstrap = await fetch(`${server.baseUrl}/api/games`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ id: gameId, name: `Token QA ${scenarioId}` })
  });
  if (!bootstrap.ok) throw new Error(`Could not bootstrap browser QA game: ${bootstrap.status}`);
  const loaded = cdp.once("Page.loadEventFired");
  await cdp.send("Page.navigate", {
    url: `${server.baseUrl}/token-qa-harness.html?scenario=${encodeURIComponent(scenarioId)}&gameId=${encodeURIComponent(gameId)}${local ? "&storage=local" : ""}`
  });
  await loaded;
  await waitUntil("document.body?.dataset.busy === 'false'");
}

async function reload() {
  const loaded = cdp.once("Page.loadEventFired");
  await cdp.send("Page.reload", { ignoreCache: true });
  await loaded;
  await waitUntil("document.body?.dataset.busy === 'false'");
  assert.equal(await evaluate(`(async () => {
    const params = new URLSearchParams(location.search);
    if (params.get('storage') !== 'local') return true;
    const game = await fetch('/api/games/' + encodeURIComponent(params.get('gameId')) + '/state').then(r => r.json());
    return game.state === null;
  })()`), true, 'isolated controller scenarios must not upload client-resolved effects');
}

async function reloadProduction(marker) {
  const loaded = cdp.once("Page.loadEventFired", 60000);
  await cdp.send("Page.reload", { ignoreCache: true }, 60000);
  await loaded;
  await waitUntil(`(() => { try { return typeof state === "object" && state?.marker === ${JSON.stringify(marker)}; } catch { return false; } })()`, 30000);
  await waitUntil('backendSync.gameId === new URLSearchParams(location.search).get("game")',30000);
}

async function navigateProduction(state, scenarioId) {
  const gameId = `${scenarioId.toLowerCase()}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const bootstrap = await fetch(`${server.baseUrl}/api/games`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ id: gameId, name: `Production QA ${scenarioId}` })
  });
  const payload = await bootstrap.json();
  if (!bootstrap.ok) throw new Error(`Could not bootstrap production browser QA game: ${bootstrap.status}`);
  await saveGame(server.baseUrl, gameId, state, Number(payload.game?.version || 0));
  // Response/lifecycle fixtures deliberately begin after confirmation. Install
  // their private declaration receipts at setup, never through a client save.
  // Claim/confirmation tests above still use the real HTTP declaration path.
  const confirmed = (state.interactionEvents || []).filter(event => event.payload?.declarationStage === 'confirmed');
  if (confirmed.length) {
    const file = path.join(server.dataDir, 'games', `${gameId}.json`);
    const fixtureStore = require('../game-record-store').createStore();
    const seeded = fixtureStore.read(file);
    seeded.refereeDeclarationReceipts ||= {};
    for (const entry of confirmed) {
      const saved = seeded.state.interactionEvents.find(event=>event.id===entry.id);
      assert.ok(saved.payload.consumptionRecordId, 'Server-declared fixture requires an exact consumption');
      saved.payload.serverRefereeOwned = true;
      saved.eventOrder ??= 0; saved.responseTypes ||= [];
      for(const consumption of seeded.state.tokenConsumptions || []) {
        if(consumption.linkedEventId!==saved.id)continue;
        const defaults={quantity:1,consumedAt:saved.createdAt,promptId:'',consumptionMode:'refundIfCanceled',refundStatus:'not-refunded',refundedAt:'',refundReason:'',restoredTokenId:'',restoredByResponseId:'',restoredAt:'',eventOrder:0};
        for(const [key,value] of Object.entries(defaults))if(consumption[key]===undefined)consumption[key]=value;
      }
      seeded.refereeDeclarationReceipts[saved.id] = {identity:JSON.stringify([saved.id,saved.payload.consumptionRecordId,saved.actorPlayerId])};
    }
    fixtureStore.write(file,seeded);
  }

  const loaded = cdp.once("Page.loadEventFired", 60000);
  await cdp.send("Page.navigate", {
    url: `${server.baseUrl}/?view=game&game=${encodeURIComponent(gameId)}`
  }, 60000);
  await loaded;
  await waitUntil(`(() => { try {
    return typeof liveRefereeWickedBlowTargetScreenMarkup === "function"
      && typeof state === "object"
      && state?.marker === ${JSON.stringify(state.marker)};
  } catch { return false; } })()`, 60000);
  if(confirmed.length && !confirmed.some(event => (event.responses || []).some(r=>r.type==='pass'))) {
    const snapshot=await evaluate('createPersistableStateSnapshot(state)');
    const file=path.join(server.dataDir,'games',gameId+'.json'),fixtureStore=require('../game-record-store').createStore(),seeded=fixtureStore.read(file);
    if(seeded.state.interactionEvents.every(event=>event.status!=='resolved')) {seeded.state=snapshot;fixtureStore.write(file,seeded);}
  }
  return gameId;
}

async function click(action) {
  const point = await evaluate(`(() => {
    const button = document.querySelector('[data-action="${action}"]');
    if (!button) throw new Error('Visible action ${action} was not found.');
    const rect = button.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) throw new Error('Visible action ${action} has no clickable area.');
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
  })()`);
  await cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", x: point.x, y: point.y, button: "left", clickCount: 1 });
  await cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: point.x, y: point.y, button: "left", clickCount: 1 });
  await waitUntil("document.body?.dataset.busy === 'false'");
}

async function check(key) {
  return evaluate(`document.querySelector('[data-check="${key}"]')?.textContent || ''`);
}

async function step() {
  return Number(await evaluate("document.body?.dataset.step || '-1'"));
}

function assertNoNewBrowserErrors(startIndex) {
  assert.deepEqual(browserErrors.slice(startIndex), []);
}

before(async () => {
  server = await startTemporaryServer("token-browser");
  const debuggingPort = await availablePort();
  browserProfile = fs.mkdtempSync(path.join(os.tmpdir(), "rival-saga-token-browser-profile-"));
  browserProcess = spawn(browserExecutable(), [
    "--headless=new",
    `--remote-debugging-port=${debuggingPort}`,
    "--remote-allow-origins=*",
    `--user-data-dir=${browserProfile}`,
    "--disable-background-networking",
    "--disable-component-update",
    "--disable-default-apps",
    "--disable-extensions",
    "--disable-gpu",
    "--disable-gpu-sandbox",
    "--no-sandbox",
    "--no-first-run",
    "--no-default-browser-check",
    "--window-size=1280,900",
    "about:blank"
  ], { stdio: ["ignore", "ignore", "pipe"] });
  browserProcess.stderr.on("data", (chunk) => {
    if (browserDiagnostics.join("").length < 20000) browserDiagnostics.push(String(chunk).trim());
  });
  browserProcess.on("exit", (code, signal) => browserDiagnostics.push(`Chromium exited with code ${code} and signal ${signal || "none"}.`));

  await waitForJson(`http://127.0.0.1:${debuggingPort}/json/version`);
  const targets = await waitForJson(`http://127.0.0.1:${debuggingPort}/json/list`);
  const page = targets.find((target) => target.type === "page");
  if (!page?.webSocketDebuggerUrl) throw new Error("Chromium did not expose a debuggable page.");
  cdp = new CdpClient(page.webSocketDebuggerUrl);
  await cdp.open();
  await Promise.all([
    cdp.send("Page.enable"),
    cdp.send("Runtime.enable"),
    cdp.send("Log.enable"),
    cdp.send("Network.enable")
  ]);
  await cdp.send("Network.setBlockedURLs", { urls: ["https://img.pokemondb.net/*"] });
 // This account's decorative badge loads an external sprite. Keep gameplay
 // QA deterministic in network-restricted environments; retain all error checks.
 cdp.on('Fetch.requestPaused',event=> {
   // app.js uses this endpoint only for optional sprite discovery. An empty
   // sprite response exercises its fallback without an external network dependency.
   const spriteLookup = event.request.url.startsWith('https://pokeapi.co/api/v2/pokemon/');
   return cdp.send('Fetch.fulfillRequest',{requestId:event.requestId,responseCode:200,
     responseHeaders:[{name:'Content-Type',value:spriteLookup?'application/json':'image/png'}, {name:'Access-Control-Allow-Origin',value:'*'}],
     body:spriteLookup?Buffer.from(JSON.stringify({sprites:{}})).toString('base64'):'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aD1sAAAAASUVORK5CYII='}).catch(()=>{});
 });
 await cdp.send('Fetch.enable',{patterns:[{urlPattern:'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/items/master-ball.png'},{urlPattern:'https://pokeapi.co/api/v2/pokemon/*'}]});
  cdp.on("Network.requestWillBeSent", p => pendingBrowserRequests.set(p.requestId, p.request.url));
  const failedRefereeRequests = new Set();
  cdp.on('Network.responseReceived', p => { if(p.response.status >= 400 && p.response.url.includes('/api/games/')) failedRefereeRequests.add(p.requestId); });
  cdp.on('Network.loadingFinished', async p => {
    if(!failedRefereeRequests.delete(p.requestId))return;
    try { const result=await cdp.send('Network.getResponseBody',{requestId:p.requestId});console.log('Referee advance rejection:',result.body); } catch {}
  });
  cdp.on("Network.loadingFinished", p => pendingBrowserRequests.delete(p.requestId));
  cdp.on("Network.loadingFailed", p => pendingBrowserRequests.delete(p.requestId));
  cdp.on("Runtime.exceptionThrown", (params) => browserErrors.push(params.exceptionDetails?.exception?.description || params.exceptionDetails?.text || "Uncaught exception"));
  cdp.on("Runtime.consoleAPICalled", (params) => {
    if (params.type === "error") browserErrors.push(params.args.map((arg) => arg.value || arg.description || "").join(" "));
  });
  cdp.on("Log.entryAdded", ({ entry }) => {
    const message = `${entry?.text || "Browser log error"}${entry?.url ? ` (${entry.url})` : ""}`;
    if (entry?.level === "error" && !/img\.pokemondb\.net/.test(message)) {
      browserErrors.push(message);
    }
  });
  cdp.on("Page.javascriptDialogOpening", ({ message = "", type = "dialog" } = {}) => {
    browserErrors.push(`Unexpected ${type}: ${message}`);
    cdp.send("Page.handleJavaScriptDialog", { accept: false }).catch(() => {});
  });
});

after(async () => {
  if (cdp) {
    try {
      await cdp.send("Browser.close", {}, 3000);
    } catch {
      // Chromium may close the socket before acknowledging its shutdown command.
    }
    await cdp.close();
  }
  if (browserProcess && browserProcess.exitCode === null) {
    const exited = new Promise((resolve) => browserProcess.once("exit", resolve));
    browserProcess.kill();
    await Promise.race([exited, delay(3000)]);
  }
  if (browserProfile && fs.existsSync(browserProfile)) {
    try {
      fs.rmSync(browserProfile, { recursive: true, force: true, maxRetries: 3, retryDelay: 50 });
    } catch {
      // A Chromium child may briefly retain a profile lock after the parent exits.
    }
  }
  await stopTemporaryServer(server);
});

test("[BROWSER-001] local controller Rage Restrict Ban and Unban survive isolated reload", async () => {
  const errorStart = browserErrors.length;
  await navigate("BROWSER-001", { local: true });
  assert.equal(await step(), 0);
  await click("rage");
  assert.equal(await step(), 1);
  assert.equal(await check("gold-legality"), "Legal");
  await click("restrict");
  assert.equal(await step(), 2);
  assert.equal(await check("gold-legality"), "Legal");
  assert.equal(await check("red-legality"), "Illegal");
  assert.equal(await check("restrict-count"), "1");
  await reload();
  assert.equal(await step(), 2);
  assert.equal(await check("gold-legality"), "Legal");
  assert.equal(await check("red-legality"), "Illegal");
  assert.equal(await check("restrict-count"), "1");
  await click("unban");
  assert.equal(await step(), 3);
  assert.equal(await check("gold-legality"), "Legal");
  assert.equal(await check("red-legality"), "Illegal");
  assert.equal(await check("restrict-count"), "1");
  assert.equal(await check("unban-count"), "1");
  await click("retryProtected");
  assert.equal(await step(), 4);
  assert.equal(await check("restrict-retry"), "Already Restricted");
  assert.equal(await check("extra-ban-retry"), "Rejected");
  await reload();
  assert.equal(await step(), 4);
  assert.equal(await check("unban-count"), "1");
  assert.match(await evaluate("document.getElementById('save-state').textContent"), /Reloaded revision/);
  assertNoNewBrowserErrors(errorStart);
});

test("[BROWSER-002] local controller Substitute negation and undo survive isolated reload", async () => {
  const errorStart = browserErrors.length;
  await navigate("BROWSER-002", { local: true });
  await click("substituteRed");
  await click("substituteGold");
  await click("extraBan");
  assert.equal(await step(), 3);
  assert.equal(await check("red-substitute"), "consumed");
  assert.equal(await check("gold-substitute"), "active");
  assert.equal(await check("ban-count"), "0");
  assert.equal(await check("phase-protection-count"), "1");
  await reload();
  assert.equal(await check("red-substitute"), "consumed");
  assert.equal(await check("gold-substitute"), "active");
  await click("undoBan");
  assert.equal(await step(), 4);
  assert.equal(await check("red-substitute"), "active");
  assert.equal(await check("gold-substitute"), "active");
  assert.equal(await check("phase-protection-count"), "0");
  await reload();
  assert.equal(await check("red-substitute"), "active");
  assert.equal(await check("gold-substitute"), "active");
  assertNoNewBrowserErrors(errorStart);
});

test("[BROWSER-003] local compatibility preserves temporary buffs across browser reload", async () => {
  const errorStart = browserErrors.length;
  await navigate("BROWSER-003", { local: true });
  await click("arena");
  assert.equal(await check("arena-exact"), "Blocked");
  assert.equal(await check("arena-replacement"), "Rejected");
  assert.equal(await check("arena-curse"), "Blocked");
  assert.equal(await check("arena-draft-member"), "Inserted");
  assert.equal(await check("arena-team-member"), "Inserted");
  assert.equal(await check("arena-slot-lock"), "Locked");
  assert.equal(await check("arena-compensation"), "Choice required");
  assert.equal(await check("arena-custom-move"), "Not selected");
  await click("arenaCompensation");
  assert.equal(await check("arena-exact"), "Yes");
  assert.equal(await check("arena-compensation"), "Move: Recover");
  assert.equal(await check("arena-custom-move"), "Recover");
  await click("rageForClear");
  assert.equal(await check("rage-buff-count"), "2");
  assert.equal(await check("move-grant"), "active");
  assert.equal(await check("rage-immunity"), "Active");
  await click("clear");
  assert.equal(await step(), 4);
  assert.equal(await check("rage-buff-count"), "2");
  assert.equal(await check("move-grant"), "removed");
  assert.equal(await check("rage-immunity"), "Active");
  await reload();
  assert.equal(await check("arena-replacement"), "Rejected");
  assert.equal(await check("arena-curse"), "Blocked");
  assert.equal(await check("arena-draft-member"), "Inserted");
  assert.equal(await check("arena-team-member"), "Inserted");
  assert.equal(await check("arena-slot-lock"), "Locked");
  assert.equal(await check("arena-compensation"), "Move: Recover");
  assert.equal(await check("arena-custom-move"), "Recover");
  assert.equal(await check("rage-buff-count"), "2");
  assert.equal(await check("move-grant"), "removed");
  assert.equal(await evaluate('(async()=>{const gameId=new URLSearchParams(location.search).get("gameId");return (await (await fetch("/api/games/"+encodeURIComponent(gameId)+"/state")).json()).state;})()'),null,"local compatibility must not persist client-resolved effects to the server");
  assertNoNewBrowserErrors(errorStart);
});

test("[BROWSER-004] local controller Incinerate and Steal survive isolated reload", async () => {
  const errorStart = browserErrors.length;
  await navigate("BROWSER-004", { local: true });
  await click("incinerate");
  assert.equal(await step(), 1);
  assert.equal(await check("gold-leftovers"), "0");
  assert.equal(await check("red-leftovers"), "2");
  assert.equal(await check("red-recover"), "0");
  assert.equal(await check("steevee-leftovers"), "1");
  assert.equal(await check("destroy-operations"), "2");
  await reload();
  assert.equal(await check("gold-leftovers"), "0");
  assert.equal(await check("red-leftovers"), "2");
  assert.equal(await check("red-recover"), "0");
  assert.equal(await check("destroy-operations"), "2");
  await click("steal");
  assert.equal(await step(), 2);
  assert.equal(await check("lucario-owner"), "Steevee");
  assert.equal(await check("red-team-reference"), "Reference removed");
  assert.equal(await check("red-build-reference"), "Reference removed");
  assert.equal(await check("transfer-operations"), "1");
  await reload();
  assert.equal(await check("lucario-owner"), "Steevee");
  assert.equal(await check("transfer-operations"), "1");
  assert.match(await evaluate("document.getElementById('save-state').textContent"), /Reloaded revision/);
  assertNoNewBrowserErrors(errorStart);
});

test("[BROWSER-005] local controller Wicked Blow exact-instance replacement survives isolated reload", async () => {
  const errorStart = browserErrors.length;
  await navigate("BROWSER-005", { local: true });
  assert.equal(await check("wicked-stable-id"), "red-garchomp-2");
  assert.equal(await check("wicked-roster-species"), "Garchomp");
  await click("wicked");
  assert.equal(await step(), 1);
  assert.equal(await check("wicked-stable-id"), "red-garchomp-2");
  assert.equal(await check("wicked-roster-species"), "Barbaracle");
  assert.equal(await check("wicked-team-membership"), "Not added");
  assert.equal(await check("wicked-build-species"), "Barbaracle");
  assert.equal(await check("wicked-build-reset"), "Reset");
  assert.equal(await check("wicked-operation-count"), "1");
  assert.equal(await check("wicked-tier-roll"), "Great Elite -> Poke");
  await reload();
  assert.equal(await check("wicked-stable-id"), "red-garchomp-2");
  assert.equal(await check("wicked-roster-species"), "Barbaracle");
  assert.equal(await check("wicked-team-membership"), "Not added");
  assert.equal(await check("wicked-build-species"), "Barbaracle");
  assert.equal(await check("wicked-operation-count"), "1");
  assert.match(await evaluate("document.getElementById('save-state').textContent"), /Reloaded revision/);
  assertNoNewBrowserErrors(errorStart);
});

test("[BROWSER-006] local controller Curse enforcement, repair, reload, and expiration", async () => {
  const errorStart = browserErrors.length;
  await navigate("BROWSER-006", { local: true });
  await click("flameCurse");
  assert.equal(await check("curse-configured-item"), "Leftovers");
  assert.equal(await check("curse-effective-item"), "Flame Orb");
  await click("silencingCurse");
  assert.equal(await check("curse-silencing-repair"), "required");
  assert.equal(await check("curse-silenced-moves"), "4");
  await click("repairSilencing");
  assert.equal(await check("curse-silencing-repair"), "completed");
  assert.equal(await check("curse-silenced-moves"), "2");
  await click("imprisonCurse");
  assert.equal(await check("curse-configured-nature"), "Jolly");
  assert.equal(await check("curse-effective-nature"), "Neutral");
  assert.equal(await check("curse-effective-ev-total"), "0");
  await click("toxicCurse");
  await click("ironCurse");
  assert.equal(await step(), 6);
  assert.equal(await check("curse-active-count"), "5");
  await reload();
  assert.equal(await check("curse-active-count"), "5");
  assert.equal(await check("curse-effective-item"), "Flame Orb");
  assert.equal(await check("curse-silencing-repair"), "completed");
  await click("expireCurses");
  assert.equal(await step(), 7);
  assert.equal(await check("curse-active-count"), "0");
  assert.equal(await check("curse-effective-item"), "Leftovers");
  assert.equal(await check("curse-configured-nature"), "Jolly");
  await reload();
  assert.equal(await check("curse-active-count"), "0");
  assertNoNewBrowserErrors(errorStart);
});

test("[BROWSER-007] production Wicked Blow hydration and Sabotage Token authority", async () => {
 const errorStart=browserErrors.length,marker='browser-007-current',fixture=controlStateFixture(marker);
 fixture.pokemonRecords.push({id:'red-eevee',name:'Eevee',currentSpecies:'Eevee',trainerId:'red',status:'Active',rosterType:'Active'});
 const gameId=await navigateProduction(fixture,'BROWSER-007');await enableFixtureHost(gameId);await seedCompletedBattleTargets(gameId,['red-garchomp','red-eevee']);
 await evaluate('wickedBlowReadModel();wickedBlowViewCache.flight');
 const loading=await evaluate(`(()=>{document.querySelectorAll('script[data-rival-saga-build-data],script[src*="pokemon-build-data.js"]').forEach(s=>s.remove());delete window.rivalSagaBuildData;pokemonBuildDataLoadPromise=null;liveRefereeWickedBlowDataState='idle';liveRefereeWickedBlowDataPromise=null;return liveRefereeWickedBlowTargetScreenMarkup({tokenName:'Wicked Blow',metadata:tokenEffectMetadataByName('Wicked Blow'),actor:state.players.find(p=>p.id==='steevee')});})()`);
 assert.match(loading,/data-wicked-blow-loading-state="loading"/);
 await waitUntil("pokemonBuildDataReady()&&liveRefereeWickedBlowDataState==='ready'",30000);
 const targets=await evaluate("liveRefereeWickedBlowActiveRosterTargets().flatMap(r=>r.targets).map(t=>({id:t.pokemon.id,preview:t.preview}))");
 assert.equal(targets.find(t=>t.id==='red-garchomp').preview.ok,true);
 assert.ok(targets.find(t=>t.id==='red-eevee'),'owner branch choice must retain the eligible unevolved target');
 assert.equal(targets.some(t=>t.id==='red-garchomp-2'),false,'unbrought copies are excluded');
 // Seed only the next timing boundary; test filtering and rejection with unchanged inventory.
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json'),game=store.read(file);
 game.state.phaseState['Kanto:G2']={currentPhase:'battle',battlePhase:{substep:'sabotage'}};game.state.currentPhase='battle';store.write(file,game);
 await evaluate('loadBackendState({renderAfter:false})');await evaluate('saveState({immediate:true,immediateBackend:true})');
 assert.equal(await evaluate("getUsableEffectsForContext({playerId:'steevee'}).groups.some(g=>g.definition.id==='wicked-blow')"),false);
 const curseGroups=await evaluate("getUsableEffectsForContext({playerId:'steevee'}).groups.map(g=>({id:g.definition.id,count:g.count}))");
 for(const id of ['toxic-curse','iron-ball-curse','flame-curse']) assert.ok(curseGroups.some(g=>g.id===id&&g.count>0),id+' is available during Sabotage');
 const before=await evaluate("JSON.stringify(state.players.find(p=>p.id==='steevee').inventory)");
 const rejected=await evaluate("claimProvisionalEffect({playerId:'steevee',inventoryRecordId:'steevee-wicked-1',effectContractId:'wicked-blow'}).then(()=>false).catch(e=>/Control|timing|phase|Battle/i.test(e.message))");
 assert.equal(rejected,true);assert.equal(await evaluate("JSON.stringify(state.players.find(p=>p.id==='steevee').inventory)"),before);
 assertNoNewBrowserErrors(errorStart);
});

test("[BROWSER-008] production Brick Break exact inventory, response resolution, reload and whole-use undo", async () => {
  const errorStart=browserErrors.length,marker='browser-008-current';
  const fixture=controlStateFixture(marker);
  fixture.players.find(p=>p.id==='steevee').inventory.push({id:'counter-browser',name:'Brick Break',type:'TOKEN',tokenDefinitionId:'brick-break'});
  const gameId=await navigateProduction(fixture,'BROWSER-008');await enableFixtureHost(gameId);
  const root=await declareBrowserToken('steevee','steevee-restrict-1','restrict-token',{targetText:'Garchomp'});
  const immunity=await evaluate('sendRefereeCommand("respond",'+JSON.stringify({activityId:root.id,promptId:'event:'+root.id,playerId:'gold',inventoryRecordId:'gold-immunity-1'})+')');
  const counter=await evaluate('sendRefereeCommand("respond",'+JSON.stringify({activityId:root.id,promptId:immunity.response.promptStepId,playerId:'steevee',inventoryRecordId:'counter-browser'})+')');
  assert.ok(counter.response);
  await finishBrowserResponses(root.id);await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');
  const inventory=await evaluate("state.players.find(p=>p.id==='steevee').inventory");
  assert.equal(inventory.some(i=>i.id==='counter-browser'),false);
  const copy=inventory.filter(i=>i.tokenRuntimeState?.kind==='temporaryCopy');assert.equal(copy.length,1);assert.equal(copy[0].name,'Immunity');assert.equal(copy[0].tokenRuntimeState.sourceTokenId,'gold-immunity-1');
  assert.equal(await evaluate("state.lingeringStatuses.some(s=>s.type==='restrict'&&s.status==='active')"),true);
  await undoBrowserResolution(gameId);await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');
  for(const token of ['counter-browser','steevee-restrict-1','gold-immunity-1']) assert.equal(await evaluate('state.players.flatMap(p=>p.inventory).filter(i=>i.id==='+JSON.stringify(token)+').length'),1,token);
  assert.equal(await evaluate("state.players.flatMap(p=>p.inventory).filter(i=>['temporaryCopy','cooldown'].includes(i.tokenRuntimeState?.kind)).length"),0);
  assertNoNewBrowserErrors(errorStart);
});

test("[BROWSER-008-COUNTER] production Counterspell exact inventory, response resolution, reload and whole-use undo", async () => {
  const errorStart=browserErrors.length,marker='browser-008-counter-current';
  const fixture=controlStateFixture(marker);
  fixture.players.find(p=>p.id==='steevee').inventory.push({id:'counter-browser',name:'Counterspell',type:'TOKEN',tokenDefinitionId:'counterspell'});
  const gameId=await navigateProduction(fixture,'BROWSER-008-COUNTER');await enableFixtureHost(gameId);
  const root=await declareBrowserToken('steevee','steevee-restrict-1','restrict-token',{targetText:'Garchomp'});
  const immunity=await evaluate('sendRefereeCommand("respond",'+JSON.stringify({activityId:root.id,promptId:'event:'+root.id,playerId:'gold',inventoryRecordId:'gold-immunity-1'})+')');
  const counter=await evaluate('sendRefereeCommand("respond",'+JSON.stringify({activityId:root.id,promptId:immunity.response.promptStepId,playerId:'steevee',inventoryRecordId:'counter-browser'})+')');
  assert.ok(counter.response);
  await finishBrowserResponses(root.id);await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');
  const inventory=await evaluate("state.players.find(p=>p.id==='steevee').inventory");
  assert.equal(inventory.some(i=>i.id==='counter-browser'),false);
  const restored=inventory.filter(i=>i.id==='steevee-restrict-1');assert.equal(restored.length,1);assert.equal(restored[0].tokenRuntimeState.kind,'cooldown');assert.equal(restored[0].tokenRuntimeState.cooldownGyms,1);
  assert.equal(await evaluate("tokenInventoryRecordAvailability(state.players.find(p=>p.id==='steevee').inventory.find(i=>i.id==='steevee-restrict-1')).ok"),false);
  assert.equal(await evaluate("state.lingeringStatuses.some(s=>s.type==='restrict'&&s.status==='active')"),false);
  await undoBrowserResolution(gameId);await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');
  for(const token of ['counter-browser','steevee-restrict-1','gold-immunity-1']) assert.equal(await evaluate('state.players.flatMap(p=>p.inventory).filter(i=>i.id==='+JSON.stringify(token)+').length'),1,token);
  assert.equal(await evaluate("state.players.flatMap(p=>p.inventory).filter(i=>['temporaryCopy','cooldown'].includes(i.tokenRuntimeState?.kind)).length"),0);
  assertNoNewBrowserErrors(errorStart);
});

test("[BROWSER-009] provisional Action Control declaration survives refresh, withdraws, and can be claimed again", async () => {
  const errorStart = browserErrors.length;
  const productionState = controlStateFixture("browser-009-provisional");
  productionState.currentPhase = "action";
  productionState.phaseState = { "Kanto-G1": { currentPhase: "action" } };
  productionState.actionPhaseState = {
    selections: {
      "Kanto-G1": {
        series: "Kanto",
        gym: 1,
        playerVisits: { gold: [], red: [], steevee: [] },
        selectedLocationId: "encounter",
        turnOrderPlayerIds: ["gold", "red", "steevee"],
        actionOperations: [],
        activeActionOperationId: "",
        destinationCommit: null
      }
    },
    seriesTrackers: {}
  };
  productionState.activePlayerId = "steevee";
  productionState.liveRefereeCollapsed = false;
  const gameId = await navigateProduction(productionState, "BROWSER-009-PROVISIONAL");
  await evaluate("state.activePlayerId='steevee';state.liveRefereeCollapsed=false;liveRefereeSetScreen('play');renderLiveRefereePanel()");

  await waitUntil(`document.querySelector('[data-live-referee-screen="declareEffects"]')`);
  assert.match(await evaluate("document.querySelector('#liveRefereePanel')?.textContent || ''"), /Use an available effect before Gold commits/i);
  await evaluate(`document.querySelector('[data-live-referee-screen="declareEffects"]').click()`);
  await waitUntil(`document.querySelector('[data-provisional-effect-claim][data-effect-contract-id="incinerate"]')`);
  await evaluate(`document.querySelector('[data-provisional-effect-claim][data-effect-contract-id="incinerate"]').click()`);
  await waitUntil(`currentProvisionalDeclaration()?.payload?.effectContractId === "incinerate"`);
  assert.equal(await evaluate(`state.players.find((player) => player.id === "steevee").inventory.filter((item) => item.name === "Incinerate").length`), 3);
  assert.equal(await evaluate(`currentProvisionalDeclaration().payload.consumptionState`), "notConsumed");
  assert.equal(await evaluate(`currentProvisionalDeclaration().payload.mutationState`), "notStarted");

  await evaluate(`document.querySelector('[data-live-referee-toggle]').click()`);
  assert.equal(await evaluate(`state.liveRefereeCollapsed`), true);
  assert.equal(await evaluate(`Boolean(currentProvisionalDeclaration())`), true);
  await evaluate(`document.querySelector('#liveRefereeLauncher').click()`);
  await waitUntil(`document.querySelector('[data-incinerate-target-form]')`);
  const declarationId = await evaluate(`currentProvisionalDeclaration().id`);
  await reloadProduction("browser-009-provisional");
  await evaluate("state.activePlayerId='steevee';state.liveRefereeCollapsed=false;hydrateLiveRefereeFromProvisionalDeclaration();renderLiveRefereePanel()");
  await waitUntil(`document.querySelector('[data-incinerate-target-form]')`);
  assert.equal(await evaluate(`currentProvisionalDeclaration().id`), declarationId);

  await evaluate(`(() => {
    const choices = [...document.querySelectorAll('[data-incinerate-player-card]:not(.empty)')];
    choices.forEach((card) => {
      const input = card.querySelector('[data-incinerate-target]');
      if (input) { input.checked = true; input.dispatchEvent(new Event('change', { bubbles: true })); }
    });
  })()`);
  await delay(500);
  const persisted = await fetch(`${server.baseUrl}/api/games/${gameId}/state`).then((response) => response.json());
  const persistedDeclaration = persisted.state.interactionEvents.find((entry) => entry.id === declarationId);
  assert.ok(persistedDeclaration.payload.draftSelections.resourceSelections.length >= 1);

  await evaluate(`document.querySelector('[data-provisional-declaration-withdraw]').click()`);
  await waitUntil(`!currentProvisionalDeclaration()`);
  assert.equal(await evaluate(`state.players.find((player) => player.id === "steevee").inventory.filter((item) => item.name === "Incinerate").length`), 3);
  assert.equal(await evaluate(`actionTurnInfo().currentPlayerId`), "gold");
  assert.equal(await evaluate(`actionTurnInfo().totalActionUnits`), 0);

  await waitUntil(`document.querySelector('[data-live-referee-screen="declareEffects"]')`);
  await evaluate(`document.querySelector('[data-live-referee-screen="declareEffects"]').click()`);
  await waitUntil(`document.querySelector('[data-provisional-effect-claim][data-effect-contract-id="incinerate"]')`);
  await evaluate(`document.querySelector('[data-provisional-effect-claim][data-effect-contract-id="incinerate"]').click()`);
  await waitUntil(`document.querySelector('[data-incinerate-target-form]')`);
  await evaluate(`(() => {
    [...document.querySelectorAll('[data-incinerate-player-card]:not(.empty)')].forEach((card) => {
      const input = card.querySelector('[data-incinerate-target]');
      if (input) { input.checked = true; input.dispatchEvent(new Event('change', { bubbles: true })); }
    });
  })()`);
  await waitUntil(`document.querySelector('[data-incinerate-confirm]') && !document.querySelector('[data-incinerate-confirm]').disabled`);
  await evaluate(`document.querySelector('[data-incinerate-confirm]').click()`);
  await waitUntil(`getCurrentPendingEvent()?.payload?.declarationStage === "confirmed"`);
  assert.equal(await evaluate(`state.players.find((player) => player.id === "steevee").inventory.filter((item) => item.name === "Incinerate").length`), 2);
  assert.equal(await evaluate(`state.tokenConsumptions.filter((entry) => entry.tokenName === "Incinerate").length`), 1);
  assert.equal(await evaluate(`actionTurnInfo().currentPlayerId`), "gold");
  assert.equal(await evaluate(`actionTurnInfo().totalActionUnits`), 0);
  await reloadProduction("browser-009-provisional");
  assert.equal(await evaluate(`Boolean(currentProvisionalDeclaration())`), false);
  assert.equal(await evaluate(`state.interactionEvents.filter((entry) => entry.id === ${JSON.stringify(declarationId)} && entry.status === "open").length`), 0);
  assert.equal(await evaluate(`getCurrentPendingEvent()?.payload?.declarationStage`), "confirmed");
  assert.equal(await evaluate(`state.tokenConsumptions.filter((entry) => entry.tokenName === "Incinerate").length`), 1);
  assertNoNewBrowserErrors(errorStart);
});

test("[BROWSER-010] Extra Encounter uses the Route command, reloads and reverses its unrevealed start", async () => {
 const errorStart=browserErrors.length,marker='browser-010-current',fixture=controlStateFixture(marker);
 fixture.gym=3;fixture.currentPhase='action';fixture.phaseState={'Kanto:G3':{currentPhase:'action'}};
 fixture.players.find(p=>p.id==='gold').inventory.push({id:'extra-browser',name:'Extra Encounter Token',type:'TOKEN',tokenDefinitionId:'extra-encounter-token'});
 fixture.players.find(p=>p.id==='gold').inventory.push({id:'extra-ball',name:'Dream Ball',type:'TOKEN',tokenDefinitionId:'dream-ball-token'});
 fixture.v2={routeEncounterBySeriesId:{Kanto:{seriesId:'Kanto',revision:0,counters:{},routes:[{routeId:'route-1',routeNumber:1,residents:['Pikachu','Eevee','Abra'].map(name=>({residentId:name,speciesId:name.toLowerCase(),displayName:name,permanent:true,encounterWeight:1,battleTier:{id:'lc'},routeId:'route-1'})),pendingEncounterOpportunities:[],encounterResults:[],publicDiscoveryResidentIds:[],privateKnowledgeByPlayerId:{},suppressions:[]}]}}};
 const gameId=await navigateProduction(fixture,'BROWSER-010');await enableFixtureHost(gameId);await evaluate("state.activePlayerId='gold'");
 const opened=await evaluate("sendRouteActionCommand('extra-encounter',1,'extra-browser')");assert.ok(opened.opportunityId);
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');
 assert.equal(await evaluate("state.players.find(p=>p.id==='gold').inventory.filter(i=>i.id==='extra-browser').length"),0);
 const pending=await evaluate('v2FindOpportunity(v2EnsureRouteSeriesState(state.series),'+JSON.stringify(opened.opportunityId)+').opportunity');assert.equal(pending.status,'pending');
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json'),game=store.read(file);
 const decision=game.undoFoundation.decisions.at(-1);assert.ok(decision);
 await evaluate('sendUndoCommand("undo",'+JSON.stringify(decision.id)+')');await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');
 assert.equal(await evaluate("state.players.find(p=>p.id==='gold').inventory.filter(i=>i.id==='extra-browser').length"),1);
 assert.equal(await evaluate('Boolean(v2FindOpportunity(v2EnsureRouteSeriesState(state.series),'+JSON.stringify(opened.opportunityId)+').opportunity)'),false);
 assertNoNewBrowserErrors(errorStart);
});

test("[BROWSER-011] [BROWSER-027] Teleport returns once, persists terminal history and guards cross-Gym whole-use refunds", async () => {
 const errorStart=browserErrors.length,marker='browser-teleport-current',fixture=controlStateFixture(marker);
 fixture.players.find(p=>p.id==='gold').inventory.push({id:'teleport-browser',name:'Teleport',type:'TOKEN',tokenDefinitionId:'teleport'});
 const gameId=await navigateProduction(fixture,'BROWSER-TELEPORT');await enableFixtureHost(gameId);
 const root=await declareBrowserToken('steevee','steevee-restrict-1','restrict-token',{targetText:'Garchomp'});
 await evaluate('sendRefereeCommand("respond",'+JSON.stringify({activityId:root.id,promptId:'event:'+root.id,playerId:'gold',inventoryRecordId:'teleport-browser'})+')');
 await finishBrowserResponses(root.id);await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');
 assert.equal(await evaluate('state.delayedEffects.length'),1);
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json');
 for(const phase of ['start','action']) {
   // The fixture supplies the completed intervening Gym; this case tests the
   // delayed source boundary, not bypassing Actions/Battles through a UI save.
   const advanced=store.read(file);advanced.state.gym=2;advanced.state.currentPhase=phase;
   advanced.state.phaseState['Kanto:G1'].currentPhase='shop';
   advanced.state.phaseState['Kanto:G2']={currentPhase:phase};store.write(file,advanced);
   await evaluate('loadBackendState({renderAfter:false})');
   await evaluate('processDueTeleportDelayedEffects();saveState({immediate:true,immediateBackend:true})');
   assert.equal(await evaluate('backendStateSaveIsDirty()'),false,await evaluate('backendSync.saveError'));
 }
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');
 const returned=await evaluate('state.interactionEvents.find(a=>a.payload?.teleportReturn)');assert.ok(returned);
 await finishBrowserResponses(returned.id);await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');
 assert.equal(await evaluate('state.delayedEffects[0].status'),'resolved');
 assert.equal(await evaluate('state.interactionEvents.filter(a=>a.payload?.teleportReturn).length'),1);
 assert.equal(await evaluate('processDueTeleportDelayedEffects().opened'),0);
 const game=store.read(file);
 const decision=game.undoFoundation.decisions.findLast(d=>d.activityId===returned.id&&d.type==='undoRefereeResolution');assert.ok(decision);
 assert.ok(require('../referee-resolution-undo').wholeUseReason(game,decision),'returned resolution cannot independently refund the previous Gym root and response');
 const before=JSON.stringify(game.state.players);
 const rejected=require('../undo-commands').execute(game,game.members[0].userId,{command:'undo-referee-use',decisionId:decision.id,requestId:'invalid-return-refund',expectedVersion:game.version});
 assert.equal(rejected.ok,false);assert.equal(JSON.stringify(game.state.players),before);
 await evaluate('sendUndoCommand("undo",'+JSON.stringify(decision.id)+')');await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');
 assert.equal(await evaluate("state.lingeringStatuses.some(s=>s.type==='restrict'&&s.status==='active')"),false);
 assert.equal(await evaluate("state.players.flatMap(p=>p.inventory).some(i=>['teleport-browser','steevee-restrict-1'].includes(i.id))"),false);
 await finishBrowserResponses(returned.id);await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');
 assert.equal(await evaluate('state.delayedEffects.length'),1);assert.equal(await evaluate('state.interactionEvents.filter(a=>a.payload?.teleportReturn).length'),1);
 assert.equal(await evaluate("state.lingeringStatuses.filter(s=>s.type==='restrict'&&s.status==='active').length"),1);
 assertNoNewBrowserErrors(errorStart);
});

// BROWSER-012 is consolidated into REF-B5-REVENGE above: current server declaration, exact targets, reload and undo.

test("[BROWSER-013] retired After You stays unavailable after saved inventory reload", async () => {
  const errorStart = browserErrors.length, marker = 'retired-after-you';
  const fixture = controlStateFixture(marker);
  fixture.players[0].inventory.push({id:'historical-token',name:'After You',type:'TOKEN',tokenDefinitionId:'after-you'});
  const gameId = await navigateProduction(fixture, marker);
  for (let attempt=0; attempt<2; attempt++) {
    const result = await evaluate(`(() => {
      const before = JSON.stringify(state.players);
      const gate = tokenRuntimeUsabilityCheck('After You');
      const timing = tokenUseTimingCheck({player:state.players[0],tokenName:'After You'});
      return {available:gate.ok,timing:timing.ok,unchanged:before===JSON.stringify(state.players),count:state.players[0].inventory.filter(i=>i.id==='historical-token').length};
    })()`);
    assert.deepEqual(result,{available:false,timing:false,unchanged:true,count:1});
    if(!attempt) await reloadProduction(marker);
  }
  const saved = await loadGame(server.baseUrl,gameId);
  assert.equal(saved.state.tokenConsumptions.length,0);
  assertNoNewBrowserErrors(errorStart);
});

test("[BROWSER-014] Haze selector shows chosen species and disables duplicate names", async () => {
  const errorStart = browserErrors.length;
  const hazeState = {...controlStateFixture("browser-014-haze-ui"),perkSystem:{}};
  hazeState.players.find((player) => player.id === "steevee").inventory.push({
    id: "steevee-haze-ui-1",
    canonicalId: "haze-curse",
    name: "Haze Curse",
    type: "TOKEN",
    tokenType: "curse"
  });
  await navigateProduction(hazeState, "BROWSER-014-HAZE");
  const presentation = await evaluate(`(() => {
    const actor = state.players.find((player) => player.id === "steevee");
    const draft = liveRefereeEffectDraftFor("Haze Curse", actor.id);
    draft.targetPokemonIds = ["gold-garchomp"];
    state.liveRefereeEffectDraft = draft;
    const markup = liveRefereeHazeTargetScreenMarkup({
      tokenName: "Haze Curse",
      metadata: tokenEffectMetadataByName("Haze Curse"),
      actor
    });
    const documentCopy = new DOMParser().parseFromString(markup, "text/html");
    const inputFor = (id) => [...documentCopy.querySelectorAll("[data-haze-curse-target]")].find((input) => input.value === id);
    return {
      situation: documentCopy.querySelector(".live-referee-situation")?.textContent || documentCopy.body.textContent,
      selectedText: documentCopy.querySelector('[data-haze-selected-species="garchomp"]')?.textContent.trim() || "",
      selectedChecked: Boolean(inputFor("gold-garchomp")?.checked),
      selectedDisabled: Boolean(inputFor("gold-garchomp")?.disabled),
      duplicateOneDisabled: Boolean(inputFor("red-garchomp")?.disabled),
      duplicateTwoDisabled: Boolean(inputFor("red-garchomp-2")?.disabled),
      differentSpeciesDisabled: Boolean(inputFor("gold-lucario")?.disabled),
      duplicateExplanation: markup.includes("Species already selected")
    };
  })()`);
  assert.match(presentation.situation, /one or two Pokémon of different species/i);
  assert.match(presentation.selectedText, /Garchomp/i);
  assert.equal(presentation.selectedChecked, true);
  assert.equal(presentation.selectedDisabled, false);
  assert.equal(presentation.duplicateOneDisabled, true);
  assert.equal(presentation.duplicateTwoDisabled, true);
  assert.equal(presentation.differentSpeciesDisabled, false);
  assert.equal(presentation.duplicateExplanation, true);
  assertNoNewBrowserErrors(errorStart);
});

test("[BROWSER-015] Ditto transforms one exact record, survives refresh, and undoes from History", async () => {
  const errorStart=browserErrors.length,marker='browser-015-ditto';
  const fixture=controlStateFixture(marker);
  fixture.players[0].inventory.push({id:'gold-ditto-1',name:'Ditto',type:'TOKEN',tokenDefinitionId:'ditto-token'});
  const gameId=await navigateProduction(fixture,'BROWSER-015');await enableFixtureHost(gameId);
  const picker=await evaluate("liveRefereeDittoTargetScreenMarkup({tokenName:'Ditto',metadata:tokenEffectMetadataByName('Ditto'),actor:state.players.find(p=>p.id==='gold')})");
  assert.match(picker,/value="immunity"/);assert.doesNotMatch(picker,/value="ditto-token"/);
  const result=await evaluate("resolveDittoInventoryCopyUse({actor:state.players.find(p=>p.id==='gold'),actorPlayerId:'gold',tokenName:'Ditto',tokenInventoryId:'gold-ditto-1',resourceDefinitionId:'immunity'},tokenEffectMetadataByName('Ditto'))");
  assert.ok(result,'server inventory conversion must succeed');
  await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');
  const copies=await evaluate("state.players.find(p=>p.id==='gold').inventory.filter(i=>i.copyProvenance?.copySourceType==='ditto')");
  assert.equal(copies.length,1);assert.equal(copies[0].name,'Immunity');assert.equal(copies[0].copyProvenance.sourceInventoryRecordId,'gold-ditto-1');
  assert.equal(await evaluate("state.interactionEvents.length"),0,'copy does not activate');
  const stored=require('../game-record-store').createStore().read(path.join(server.dataDir,'games',gameId+'.json'));
  const decision=stored.undoFoundation.decisions.at(-1);assert.ok(decision);
  await evaluate('sendUndoCommand("undo",'+JSON.stringify(decision.id)+')');
  await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');
  assert.equal(await evaluate("state.players.find(p=>p.id==='gold').inventory.filter(i=>i.id==='gold-ditto-1').length"),1);
  assert.equal(await evaluate("state.players.find(p=>p.id==='gold').inventory.filter(i=>i.copyProvenance?.copySourceType==='ditto').length"),0);
  assertNoNewBrowserErrors(errorStart);
});

test("[BROWSER-016] retired Lingering Aroma stays unavailable after saved inventory reload", async () => {
  const errorStart = browserErrors.length, marker = 'retired-lingering-aroma';
  const fixture = controlStateFixture(marker);
  fixture.players[0].inventory.push({id:'historical-token',name:'Lingering Aroma',type:'TOKEN',tokenDefinitionId:'lingering-aroma'});
  const gameId = await navigateProduction(fixture, marker);
  for (let attempt=0; attempt<2; attempt++) {
    const result = await evaluate(`(() => {
      const before = JSON.stringify(state.players);
      const gate = tokenRuntimeUsabilityCheck('Lingering Aroma');
      const timing = tokenUseTimingCheck({player:state.players[0],tokenName:'Lingering Aroma'});
      return {available:gate.ok,timing:timing.ok,unchanged:before===JSON.stringify(state.players),count:state.players[0].inventory.filter(i=>i.id==='historical-token').length};
    })()`);
    assert.deepEqual(result,{available:false,timing:false,unchanged:true,count:1});
    if(!attempt) await reloadProduction(marker);
  }
  const saved = await loadGame(server.baseUrl,gameId);
  assert.equal(saved.state.tokenConsumptions.length,0);
  assertNoNewBrowserErrors(errorStart);
});

test("[BROWSER-017] Move Deleter rejects current-Gym selection, import, export, and validation through expiration and undo", async () => {
  const errorStart = browserErrors.length;
  const productionState = controlStateFixture("browser-017-move-deleter");
  productionState.perkSystem = {};
  productionState.players.find((player) => player.id === "gold").inventory.push({
    id: "gold-move-deleter-1", canonicalId: "move-deleter", name: "Move Deleter", type: "TOKEN", tokenType: "control"
  });
  const gameId=await navigateProduction(productionState,'BROWSER-017');await enableFixtureHost(gameId);
  const activity=await declareBrowserToken('gold','gold-move-deleter-1','move-deleter',{targetText:'Recover'});
  await finishBrowserResponses(activity.id);
  await reloadProduction('browser-017-move-deleter');await evaluate('loadBackendState({renderAfter:false})');
  const enforced = await evaluate(`(async () => {
    await ensurePokemonBuildDataLoaded({ renderOnLoad: false });
    state.gym = 1;
    const player = state.players.find((entry) => entry.id === "gold");
    const slot = normalizeTeamBuildSlot({ pokemonRecordId: "gold-lucario", selectedBattleSpecies: "Lucario", moves: ["Recover"] }, player.id);
    const build = normalizeTeamBuildDraft({ id: "move-deleter-build", playerId: player.id, series: "Kanto", gym: 1, slots: [slot] }, player.id);
    const rules = teambuilderRuleContextForPokemon(findPokemonRecord("gold-lucario"));
    const validation = validateTeamBuildDraft(build, player.id);
    const alertMessages = [];
    const originalAlert = window.alert;
    window.alert = (message) => alertMessages.push(String(message || ""));
    const imported = importShowdownTeamToActiveBuild("Lucario\\n- Recover", player);
    window.alert = originalAlert;
    const exported = teambuilderExportShowdownText(build, player);
    return {
      bannedNames: rules.bannedMoveNames,
      validationBlocks: validation.issues.some((issue) => /Move Deleter/.test(issue.message)),
      imported,
      exported,
      importRejection: alertMessages[0] || ""
    };
  })()`);
  assert.deepEqual(enforced, {
    bannedNames: ["Recover"],
    validationBlocks: true,
    imported: false,
    exported: "",
    importRejection: "Import rejected: Recover is unavailable because of Move Deleter."
  });
  // Expiry is a lifecycle projection here, without forging a persisted status mutation.
  assert.deepEqual(await evaluate("(()=>{const copy=structuredClone(state);const expired=controlTokenEffects.expireMoveRestrictionsAtGymEnd(copy,{...controlTokenEffectOptions(),series:'Kanto',gym:1});return {expired:expired.length,active:controlTokenEffects.activeMoveRestrictions(copy,controlTokenEffectOptions()).length};})()"),{expired:1,active:0});
  await undoBrowserResolution(gameId);await reloadProduction('browser-017-move-deleter');await evaluate('loadBackendState({renderAfter:false})');
  assert.equal(await evaluate("state.players.find(p=>p.id==='gold').inventory.filter(i=>i.id==='gold-move-deleter-1').length"),1);
  assert.equal(await evaluate("controlTokenEffects.activeMoveRestrictions(state,controlTokenEffectOptions()).length"),0);
  assertNoNewBrowserErrors(errorStart);
});

// BROWSER-018 migrated to REF-B4-KNOCK-TM below: blind guessing, real server resolution and server undo.

test('[REF-BROWSER-009] Move Deleter opens locked-team repair through the picker and expires at Gym end', async () => {
  const errorStart = browserErrors.length, marker = 'referee-move-deleter';
  const fixture = {...controlStateFixture(marker),perkSystem:{}};
  fixture.players.find(p=>p.id==='steevee').inventory.push({id:'move-deleter-test',type:'TOKEN',name:'Move Deleter',tokenDefinitionId:'move-deleter'});
  fixture.currentPhase = 'battle';
  fixture.phaseState = {'Kanto:G1':{currentPhase:'battle',flowState:'teamBuild',battlePhase:{substep:'teamPreparation'}}};
  fixture.pokemonRecords.push({id:'repair-gible',trainerId:'steevee',name:'Gible',rosterType:'Active',status:'Active'});
  const draft = {id:'repair-draft',playerId:'steevee',series:'Kanto',gym:1,slots:[{pokemonRecordId:'repair-gible',moves:['Tackle'],ability:'Sand Veil'}]};
  fixture.teambuilder = {activeBuildByPlayerId:{steevee:draft.id},buildsByPlayerId:{steevee:[draft]}};
  const locked = require('../server-team-rules.js').buildLockedTeam(fixture,'steevee',draft,new Date().toISOString());
  assert.equal(locked.ok,true,locked.error);
  fixture.battleTeams = {'Kanto:G1':{steevee:locked.team}};
  const gameId = await navigateProduction(fixture,'REF-MOVE-DELETER');
  await evaluate('saveState({ immediate: true, immediateBackend: true })');
  await evaluate("state.activePlayerId='steevee'; state.liveRefereeSelectedPlayerId='steevee'; pickLiveRefereeEffect({dataset:{liveRefereeEffectPick:'Move Deleter'}})");
  assert.equal(await evaluate("currentProvisionalDeclaration()?.payload?.effectContractId"),'move-deleter');
  await evaluate("state.liveRefereeEffectDraft = {...state.liveRefereeEffectDraft,targetText:'Tackle'}");
  const activity = await evaluate('confirmProvisionalDeclaration()');
  assert.equal(activity.payload.serverRefereeOwned,true);
  assert.equal(activity.payload.resourceName,'Tackle');
  const result = await evaluate(`(async () => {
    for (let i=0;i<6;i++) {
      const a=state.interactionEvents.find(a=>a.id===${JSON.stringify(activity.id)});
      const p=currentInteractionPromptPriority(a,currentInteractionPromptStep(a),state);
      if(p.complete) return handleLiveTableResolve(a.id);
      await handleLiveTablePass(a.id,p.currentPriorityPlayerId);
    }
  })()`);
  assert.equal(result.resolution.result,'resolved');
  await reloadProduction(marker); await evaluate('loadBackendState({ renderAfter: false })');
  await evaluate('saveState({ immediate: true, immediateBackend: true })');
  assert.equal(await evaluate('backendStateSaveIsDirty()'),false,await evaluate('backendSync.saveError'));
  let saved = await loadGame(server.baseUrl,gameId);
  const effects = require('../token-control-effects.js');
  assert.ok(effects.moveRestrictionForName(saved.state,'Tackle',{series:'Kanto',gym:1}));
  assert.equal(effects.moveRestrictionForName(saved.state,'Tackle',{series:'Kanto',gym:2}),null);
  assert.equal(saved.state.phaseState['Kanto:G1'].battlePhase.revisionWindows.length,1);
  await evaluate('ensurePokemonBuildDataLoaded({ renderOnLoad: false })');
  const repair = await evaluate(`(() => {
    const window = currentBattleRevisionWindows()[0], build = activeTeamBuildDraftForPlayer('steevee',{create:false});
    const blocked = validateBattleRevisionWindow(window).valid;
    build.slots.find(slot=>slot.pokemonRecordId==='repair-gible').moves=['Sand Attack'];
    const valid = validateBattleRevisionWindow(window);
    renderBattleRevisionWindowList();
    const actual=build.slots[0], original=window.scopeBaseline.unrelatedSlots[0].snapshot;
    return {blocked,valid:valid.valid,errors:valid.errors,diff:Object.keys({...actual,...original}).filter(k=>k!=='moves' && JSON.stringify(actual[k])!==JSON.stringify(original[k])).map(k=>[k,original[k],actual[k]]),copy:els.battleRevisionWindowList?.textContent || ''};
  })()`);
  assert.equal(repair.blocked,false); assert.equal(repair.valid,true,JSON.stringify({errors:repair.errors,diff:repair.diff}));
  assert.match(repair.copy,/Move Deleter|Tackle/);
  await evaluate(`(async () => { setCurrentGymPhase('shop','Kanto',1); state.phaseState['Kanto:G1'].flowState='endGym';
    await saveState({ immediate: true, immediateBackend: true }); })()`);
  assert.equal(await evaluate('backendStateSaveIsDirty()'),false,await evaluate('backendSync.saveError'));
  await reloadProduction(marker); await evaluate('loadBackendState({ renderAfter: false })');
  await evaluate('saveState({ immediate: true, immediateBackend: true })');
  assert.equal(await evaluate('backendStateSaveIsDirty()'),false,await evaluate('backendSync.saveError'));
  saved = await loadGame(server.baseUrl,gameId);
  assert.equal(saved.state.lingeringStatuses.find(s=>s.type==='global-move-restriction').status,'expired');
  assertNoNewBrowserErrors(errorStart);
});

for (const tokenId of ['restrict-token', 'extra-ban-token', 'unban-token']) test(`[REF-BROWSER-008] ${tokenId} is server-owned from confirmation through reload`, async () => {
  const errorStart = browserErrors.length;
  const marker = `server-species-${tokenId}`;
  const fixture = { ...controlStateFixture(marker), perkSystem: {} };
  const names = { 'restrict-token':'Restrict', 'extra-ban-token':'Extra Ban', 'unban-token':'Unban' };
  if (tokenId === 'restrict-token') {
    fixture.currentPhase = 'shop';
    fixture.phaseState = {'Kanto:G1':{currentPhase:'shop',flowState:'shopping'}};
    const owner = fixture.players.find(player => player.id === 'steevee');
    owner.inventory = owner.inventory.filter(item => require('../token-effect-contract.js').inventoryDefinitionFor(item)?.id !== tokenId);
  }
  fixture.players.find(p => p.id === 'steevee').inventory.push({id:'species-root-token',type:'TOKEN',name:names[tokenId],tokenDefinitionId:tokenId});
  if (tokenId === 'unban-token') fixture.globalPokemonRules = { garchomp: { status: 'Banned', speciesName: 'Garchomp' } };
  const banId = tokenId === 'unban-token' ? 'legacy-ban:garchomp' : '';
  const gameId = await navigateProduction(fixture, 'REF-SPECIES');
  await evaluate('saveState({ immediate: true, immediateBackend: true })');
  if (tokenId === 'restrict-token') {
    await evaluate("state.activePlayerId='steevee'; state.liveRefereeSelectedPlayerId='steevee'; pickLiveRefereeEffect({dataset:{liveRefereeEffectPick:'Restrict'}})");
    assert.equal(await evaluate("currentProvisionalDeclaration()?.payload?.effectContractId"),'restrict-token');
  } else await evaluate(`claimProvisionalEffect({playerId:'steevee',inventoryRecordId:'species-root-token',effectContractId:${JSON.stringify(tokenId)}})`);
  await evaluate(`state.liveRefereeEffectDraft = {...state.liveRefereeEffectDraft,targetPokemonId:'',targetPlayerId:'',targetText:'Garchomp',selectedStatusId:${JSON.stringify(banId)}}`);
  const picker = await evaluate(`(() => {
    state.liveRefereeSelectedEffectName = ${JSON.stringify(names[tokenId])};
    return liveRefereeEffectUseScreenMarkup(getCurrentLivePrompt(), 'steevee');
  })()`);
  assert.match(picker, /data-live-referee-effect-field="(?:targetText|selectedStatusId)"/);
  assert.doesNotMatch(picker, /data-live-referee-effect-field="targetPokemonId"/);
  const activity = await evaluate('confirmProvisionalDeclaration()');
  assert.equal(activity.payload.serverRefereeOwned, true);
  await reloadProduction(marker); await evaluate('loadBackendState({ renderAfter: false })');
  await evaluate('saveState({ immediate: true, immediateBackend: true })');
  assert.equal(await evaluate('backendStateSaveIsDirty()'), false, await evaluate('backendSync.saveError'));
  const result = await evaluate(`(async () => {
    for (let i = 0; i < 6; i++) {
      const a = state.interactionEvents.find(a => a.id === ${JSON.stringify(activity.id)});
      const p = currentInteractionPromptPriority(a, currentInteractionPromptStep(a), state);
      if (p.complete) return handleLiveTableResolve(a.id);
      await handleLiveTablePass(a.id, p.currentPriorityPlayerId);
    }
    throw new Error('Priority did not complete');
  })()`);
  assert.equal(result.resolution.result, 'resolved');
  await reloadProduction(marker); await evaluate('loadBackendState({ renderAfter: false })');
  await evaluate('saveState({ immediate: true, immediateBackend: true })');
  assert.equal(await evaluate('backendStateSaveIsDirty()'), false, await evaluate('backendSync.saveError'));
  const saved = await loadGame(server.baseUrl, gameId);
  const statusType = tokenId === 'restrict-token' ? 'restrict' : tokenId === 'extra-ban-token' ? 'ban' : 'unban-protection';
  assert.ok(saved.state.lingeringStatuses.some(s => s.type === statusType && s.status === 'active'));
  if (tokenId === 'unban-token') assert.equal(saved.state.globalPokemonRules.garchomp.status, 'Unbanned');
  assert.equal(saved.state.players.flatMap(p=>p.inventory).some(i=>i.id==='species-root-token'), false);
  assertNoNewBrowserErrors(errorStart);
});

for (const counter of ['', 'counterspell', 'brick-break']) test(`[REF-BROWSER-007] Incinerate Immunity ${counter || 'alone'} survives server controls and reload`, async () => {
  const errorStart = browserErrors.length;
  const marker = `incinerate-immunity-${counter || 'alone'}`;
  const fixture = { ...controlStateFixture(marker), perkSystem: {} };
  if (counter) fixture.players.find(p => p.id === 'steevee').inventory.push({
    id: 'incinerate-counter', type: 'TOKEN', name: counter === 'counterspell' ? 'Counterspell' : 'Brick Break', tokenDefinitionId: counter
  });
  const gameId = await navigateProduction(fixture, 'REF-IMMUNITY');
  await evaluate('saveState({ immediate: true, immediateBackend: true })');
  await evaluate("claimProvisionalEffect({playerId:'steevee', inventoryRecordId:'steevee-incinerate-1', effectContractId:'incinerate'})");
  await evaluate("state.liveRefereeEffectDraft = {...state.liveRefereeEffectDraft, incinerateCards:{gold:{resourceId:'gold-leftovers'},red:{resourceId:'red-recover'}}}");
  const activity = await evaluate('confirmProvisionalDeclaration()');
  assert.equal(activity.payload.serverRefereeOwned, true);
  async function declare(playerId, inventoryRecordId) {
    return evaluate(`(async () => {
      for (let i = 0; i < 6; i++) {
        const a = state.interactionEvents.find(a => a.id === ${JSON.stringify(activity.id)});
        const step = currentInteractionPromptStep(a);
        const p = currentInteractionPromptPriority(a, step, state);
        if (p.currentPriorityPlayerId === ${JSON.stringify(playerId)}) return sendRefereeCommand('respond', {
          activityId:a.id, promptId:step.id, playerId:${JSON.stringify(playerId)}, inventoryRecordId:${JSON.stringify(inventoryRecordId)}
        });
        if (p.complete) throw new Error('Response seat unavailable');
        await handleLiveTablePass(a.id, p.currentPriorityPlayerId);
      }
      throw new Error('Response priority did not reach player');
    })()`);
  }
  await declare('gold', 'gold-immunity-1');
  if (counter) await declare('steevee', 'incinerate-counter');
  await reloadProduction(marker); await evaluate('loadBackendState({ renderAfter: false })');
  await evaluate(`(async () => {
    for (let i = 0; i < 20; i++) {
      const a = state.interactionEvents.find(a => a.id === ${JSON.stringify(activity.id)});
      if (a.status !== 'open') return;
      const p = currentInteractionPromptPriority(a, currentInteractionPromptStep(a), state);
      if (p.complete) await handleLiveTableResolve(a.id);
      else await handleLiveTablePass(a.id, p.currentPriorityPlayerId);
    }
    throw new Error('Response chain did not finish');
  })()`);
  await reloadProduction(marker); await evaluate('loadBackendState({ renderAfter: false })');
  await evaluate('saveState({ immediate: true, immediateBackend: true })');
  assert.equal(await evaluate('backendStateSaveIsDirty()'), false, await evaluate('backendSync.saveError'));
  const saved = await loadGame(server.baseUrl, gameId);
  const inventory = saved.state.players.flatMap(p => p.inventory);
  assert.equal(inventory.filter(i => ['gold-leftovers','red-recover'].includes(i.id)).length, counter === 'brick-break' ? 0 : 2);
  const original = saved.state.tokenConsumptions.find(c => c.tokenId === 'steevee-incinerate-1');
  assert.equal(original.status, counter === 'counterspell' ? 'restored-cooldown' : 'consumed');
  assert.equal(inventory.some(i => i.id === 'gold-immunity-1'), false);
  assert.notEqual(saved.state.interactionEvents.find(a => a.id === activity.id).status, 'open');
  assertNoNewBrowserErrors(errorStart);
});

test("[REF-BROWSER-006] Incinerate confirmation and exact destruction survive production controls and reload", async () => {
  const errorStart = browserErrors.length;
  const fixture = { ...controlStateFixture("referee-incinerate"), perkSystem: {} };
  const gameId = await navigateProduction(fixture, "REF-INCINERATE");
  await evaluate('saveState({ immediate: true, immediateBackend: true })');
  await evaluate("claimProvisionalEffect({playerId:'steevee', inventoryRecordId:'steevee-incinerate-1', effectContractId:'incinerate'})");
  await evaluate("state.liveRefereeEffectDraft = {...state.liveRefereeEffectDraft, incinerateCards:{gold:{resourceId:'gold-leftovers'},red:{resourceId:'red-recover'}}}");
  const activity = await evaluate('confirmProvisionalDeclaration()');
  assert.equal(activity.payload.serverRefereeOwned, true);
  await reloadProduction('referee-incinerate'); await evaluate('loadBackendState({ renderAfter: false })');
  await evaluate('saveState({ immediate: true, immediateBackend: true })');
  assert.equal(await evaluate('backendStateSaveIsDirty()'), false, await evaluate('backendSync.saveError'));
  const result = await evaluate(`(async () => {
    for (let i = 0; i < 6; i++) {
      const a = state.interactionEvents.find(a => a.id === ${JSON.stringify(activity.id)});
      const p = currentInteractionPromptPriority(a, currentInteractionPromptStep(a), state);
      if (p.complete) return handleLiveTableResolve(a.id);
      await handleLiveTablePass(a.id, p.currentPriorityPlayerId);
    }
  })()`);
  assert.equal(result.resolution.result, 'resolved');
  assert.deepEqual(result.resolution.destroyedResourceIds.sort(), ['gold-leftovers','red-recover']);
  await reloadProduction('referee-incinerate'); await evaluate('loadBackendState({ renderAfter: false })');
  await evaluate('saveState({ immediate: true, immediateBackend: true })');
  assert.equal(await evaluate('backendStateSaveIsDirty()'), false, await evaluate('backendSync.saveError'));
  const saved = await loadGame(server.baseUrl, gameId);
  assert.equal(saved.state.effectOperations.filter(o => o.sourceEffectId === activity.id).length, 2);
  assert.equal(saved.state.players.flatMap(p=>p.inventory).filter(i=>['gold-leftovers','red-recover'].includes(i.id)).length, 0);
  assertNoNewBrowserErrors(errorStart);
});

test("[REF-BROWSER-005] Safeguard activates through server controls and expires after final Shopping", async () => {
  const errorStart = browserErrors.length;
  const fixture = { ...controlStateFixture("referee-safeguard"), perkSystem: {} };
  fixture.players.find(p => p.id === 'gold').inventory.push({ id: 'gold-safeguard', name: 'Safeguard', type: 'TOKEN', tokenDefinitionId: 'safeguard' });
  const gameId = await navigateProduction(fixture, "REF-SAFEGUARD");
  await evaluate('saveState({ immediate: true, immediateBackend: true })');
  await evaluate("claimProvisionalEffect({playerId:'gold', inventoryRecordId:'gold-safeguard', effectContractId:'safeguard'})");
  await evaluate("state.liveRefereeEffectDraft = {...state.liveRefereeEffectDraft, targetPlayerId:'gold'}");
  const activity = await evaluate('confirmProvisionalDeclaration()');
  assert.equal(activity.payload.serverRefereeOwned, true);
  assert.equal(await evaluate("state.lingeringStatuses.filter(s => s.type === 'safeguard').length"), 0);
  const result = await evaluate(`(async () => {
    for (let i = 0; i < 6; i++) {
      const a = state.interactionEvents.find(a => a.id === ${JSON.stringify(activity.id)});
      const p = currentInteractionPromptPriority(a, currentInteractionPromptStep(a), state);
      if (p.complete) return handleLiveTableResolve(a.id);
      await handleLiveTablePass(a.id, p.currentPriorityPlayerId);
    }
  })()`);
  assert.equal(result.resolution.result, 'resolved');
  await reloadProduction('referee-safeguard'); await evaluate('loadBackendState({ renderAfter: false })');
  assert.equal(await evaluate("hasProtectionAgainst(state, 'gold', {protectionKeys:['tmDestroy']})"), true);
  await evaluate(`(async () => { setCurrentGymPhase('shop', 'Kanto', 1); state.phaseState['Kanto:G1'].flowState = 'endGym';
    await saveState({ immediate: true, immediateBackend: true }); })()`);
  assert.equal(await evaluate('backendStateSaveIsDirty()'), false, await evaluate('backendSync.saveError'));
  await reloadProduction('referee-safeguard'); await evaluate('loadBackendState({ renderAfter: false })');
  await evaluate('saveState({ immediate: true, immediateBackend: true })');
  assert.equal(await evaluate('backendStateSaveIsDirty()'), false, await evaluate('backendSync.saveError'));
  const saved = await loadGame(server.baseUrl, gameId);
  assert.equal(saved.state.lingeringStatuses.find(s => s.type === 'safeguard').status, 'expired');
  assertNoNewBrowserErrors(errorStart);
});

for (const protectedTarget of [false, true]) test(`[REF-COMMON-BROWSER] Common Candy ${protectedTarget ? "Substitute" : "penalty"} claim, resolution and reload`, async () => {
  const errorStart = browserErrors.length, marker = `common-browser-${protectedTarget}`;
  const fixture = { ...controlStateFixture(marker), perkSystem: {} };
  fixture.players.find(player => player.id === "gold").inventory.push({ id: "common-browser-token", name: "Common Candy", type: "TOKEN", tokenDefinitionId: "common-candy" });
  if (protectedTarget) require("../token-control-effects.js").resolveSubstitutePlacement(fixture, { targetPokemonId: "red-garchomp" }, {
    series: "Kanto", gym: 1, makeId: () => "common-browser-substitute"
  });
  const gameId = await navigateProduction(fixture, marker);
  const terminalStates = await evaluate(`(() => {
    const copy = structuredClone(state);
    copy.lingeringStatuses = ['active', 'consumed', 'replaced', 'expired', 'removed', 'undone'].map((status, index) => ({ id: 'normalization-check-' + index, type: 'substitute-attached', status }));
    return normalizeState(copy).lingeringStatuses.map(entry => entry.status);
  })()`);
  assert.deepEqual(terminalStates, ['active', 'consumed', 'replaced', 'expired', 'removed', 'undone']);
  await evaluate('saveState({ immediate: true, immediateBackend: true })');
  await evaluate("claimProvisionalEffect({playerId:'gold', inventoryRecordId:'common-browser-token', effectContractId:'common-candy'})");
  await evaluate("state.liveRefereeEffectDraft = {...state.liveRefereeEffectDraft, targetPokemonId:'red-garchomp', targetPlayerId:'red'}");
  const activity = await evaluate("confirmProvisionalDeclaration()");
  assert.equal(activity.payload.serverRefereeOwned, true);
  const hasPenalty = "state.pokemonRecords.find(p => p.id === 'red-garchomp').effectBuffs?.some(buff => buff.sourceDefinitionId === 'common-candy') || false";
  assert.equal(await evaluate(hasPenalty), false);
  await reloadProduction(marker);
  await evaluate('loadBackendState({ renderAfter: false })');
  const result = await evaluate(`(async () => {
    for (let i = 0; i < 8; i++) {
      const activity = state.interactionEvents.find(entry => entry.id === ${JSON.stringify(activity.id)});
      const priority = currentInteractionPromptPriority(activity, currentInteractionPromptStep(activity), state);
      if (priority.complete) return handleLiveTableResolve(activity.id);
      await handleLiveTablePass(activity.id, priority.currentPriorityPlayerId);
    }
    throw new Error('Common Candy priority did not complete');
  })()`);
  assert.equal(result.resolution.result, protectedTarget ? "negated" : "resolved");
  for (let pass = 0; pass < 2; pass++) {
    await reloadProduction(marker);
    await evaluate('loadBackendState({ renderAfter: false })');
    await evaluate('saveState({ immediate: true, immediateBackend: true })');
    if (await evaluate('backendStateSaveIsDirty()')) {
      const remote = JSON.parse(fs.readFileSync(path.join(server.dataDir, 'games', `${gameId}.json`), 'utf8')).state;
      const local = await evaluate('createPersistableStateSnapshot(state)'), differences = [];
      function diff(a, b, key = '') {
        if (JSON.stringify(a) === JSON.stringify(b)) return;
        if (a && b && typeof a === 'object' && typeof b === 'object') for (const field of new Set([...Object.keys(a), ...Object.keys(b)])) diff(a[field], b[field], `${key}.${field}`);
        else differences.push({ key, remote: a, local: b });
      }
      diff(remote, local);assert.fail(JSON.stringify(differences));
    }
    assert.equal(await evaluate(hasPenalty), !protectedTarget);
  }
  const saved = await loadGame(server.baseUrl, gameId);
  if (protectedTarget) assert.equal(saved.state.lingeringStatuses.find(status => status.id === 'common-browser-substitute').status, 'consumed');
  else {
    const buffs = saved.state.pokemonRecords.find(pokemon => pokemon.id === 'red-garchomp').effectBuffs.filter(buff => buff.sourceDefinitionId === 'common-candy');
    assert.equal(buffs.length, 1);assert.equal(buffs[0].amount, -1);
  }
  assert.equal(saved.state.players.find(player => player.id === 'gold').inventory.some(item => item.id === 'common-browser-token'), false);
  assertNoNewBrowserErrors(errorStart);
});

test("[REF-BROWSER-004] Substitute claim and confirmation wait for server resolution before attaching", async () => {
  const errorStart = browserErrors.length;
  const fixture = { ...controlStateFixture("referee-substitute"), perkSystem: {} };
  const gameId = await navigateProduction(fixture, "REF-SUBSTITUTE");
  await evaluate('saveState({ immediate: true, immediateBackend: true })');
  await evaluate("claimProvisionalEffect({playerId:'gold', inventoryRecordId:'gold-sub-1', effectContractId:'substitute'})");
  await evaluate("state.liveRefereeEffectDraft = {...state.liveRefereeEffectDraft, targetPokemonId:'gold-garchomp', targetPlayerId:'gold'}");
  const activity = await evaluate("confirmProvisionalDeclaration()");
  assert.equal(activity.payload.serverRefereeOwned, true);
  assert.equal(await evaluate("state.lingeringStatuses.filter(s => s.type === 'substitute-attached').length"), 0);
  await reloadProduction("referee-substitute");
  await evaluate('loadBackendState({ renderAfter: false })');
  await evaluate('saveState({ immediate: true, immediateBackend: true })');
  if (await evaluate('backendStateSaveIsDirty()')) {
    const remote = (await loadGame(server.baseUrl, gameId)).state;
    const local = await evaluate('createPersistableStateSnapshot(state)');
    const differences = [];
    function diff(a, b, path = "") {
      if (JSON.stringify(a) === JSON.stringify(b)) return;
      if (a && b && typeof a === 'object' && typeof b === 'object') {
        for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) diff(a[key], b[key], path + '.' + key);
      } else differences.push({ path, remote: a, local: b });
    }
    diff(remote, local); assert.fail(JSON.stringify(differences));
  }
  assert.equal(await evaluate('backendStateSaveIsDirty()'), false, await evaluate('backendSync.saveError'));
  const result = await evaluate(`(async () => {
    for (let i = 0; i < 6; i++) {
      const a = state.interactionEvents.find(a => a.id === ${JSON.stringify(activity.id)});
      const p = currentInteractionPromptPriority(a, currentInteractionPromptStep(a), state);
      if (p.complete) return handleLiveTableResolve(a.id);
      await handleLiveTablePass(a.id, p.currentPriorityPlayerId);
    }
  })()`);
  assert.equal(result.resolution.result, "resolved");
  await reloadProduction("referee-substitute");
  await evaluate('loadBackendState({ renderAfter: false })');
  await evaluate('saveState({ immediate: true, immediateBackend: true })');
  assert.equal(await evaluate('backendStateSaveIsDirty()'), false, await evaluate('backendSync.saveError'));
  const saved = await loadGame(server.baseUrl, gameId);
  const attachments = saved.state.lingeringStatuses.filter(s => s.type === 'substitute-attached');
  assert.equal(attachments.length, 1); assert.equal(attachments[0].targetPokemonId, 'gold-garchomp');
  assert.equal(attachments[0].durationGyms, null);
  assertNoNewBrowserErrors(errorStart);
});

for (const rootToken of ['restrict-token', 'common-candy']) test(`[REF-BROWSER-003] Teleport ${rootToken} returns once through saved timing and production Referee controls`, async () => {
  const errorStart = browserErrors.length;
  const chain = require("./referee-response-fixture.js").undeclaredFixture();
  const marker = `referee-teleport-${rootToken}`;
  if (rootToken === 'common-candy') {
    Object.assign(chain.state.interactionEvents[0].payload, { tokenId: rootToken, tokenName: 'Common Candy', targetPokemonId: 'abra', targetPlayerId: 'b' });
    Object.assign(chain.state.tokenConsumptions[0], { tokenDefinitionId: rootToken, tokenName: 'Common Candy' });
    Object.assign(chain.state.tokenConsumptions[0].inventoryItem, { tokenDefinitionId: rootToken, name: 'Common Candy' });
  }
  chain.state.players[1].inventory.push({ id: "browser-teleport", type: "TOKEN", name: "Teleport", tokenDefinitionId: "teleport" });
  const fixture = { ...controlStateFixture(marker), ...chain.state, perkSystem: {}, marker };
  const gameId = await navigateProduction(fixture, `REF-TELEPORT-${rootToken}`);
  await evaluate('saveState({ immediate: true, immediateBackend: true })');
  await evaluate("sendRefereeCommand('respond', {activityId:'root', promptId:'event:root', playerId:'b', inventoryRecordId:'browser-teleport'})");
  async function finishCurrent() {
    return evaluate(`(async () => {
      const id = state.interactionEvents.find(a => a.status === 'open' && a.payload?.declarationStage === 'confirmed').id;
      for (let i = 0; i < 5; i++) {
        const activity = state.interactionEvents.find(a => a.id === id);
        const p = currentInteractionPromptPriority(activity, currentInteractionPromptStep(activity), state);
        if (p.complete) return handleLiveTableResolve(id);
        await handleLiveTablePass(id, p.currentPriorityPlayerId);
      }
      throw Error('Priority did not finish');
    })()`);
  }
  assert.equal((await finishCurrent()).resolution.result, "resolved");
  await reloadProduction(marker);
  await evaluate('loadBackendState({ renderAfter: false })');
  for (const phase of ["start", "action"]) {
    await evaluate(`(async () => {
      state.gym = 2; state.currentPhase = ${JSON.stringify(phase)};
      setCurrentGymPhase(${JSON.stringify(phase)}, 'Kanto', 2);
      processDueTeleportDelayedEffects();
      await saveState({ immediate: true, immediateBackend: true });
    })()`);
    if (rootToken === 'common-candy') {
      assert.equal(await evaluate("state.pokemonRecords.some(pokemon => pokemon.effectBuffs?.some(buff => buff.sourceDefinitionId === 'common-candy'))"), false);
      if (phase === 'start') assert.equal(await evaluate("state.interactionEvents.filter(a => a.payload?.teleportReturn).length"), 0);
    }
    if (await evaluate('backendStateSaveIsDirty()')) {
      const remote = (await loadGame(server.baseUrl, gameId)).state;
      const local = await evaluate('createPersistableStateSnapshot(state)');
      assert.fail(JSON.stringify({ error: await evaluate('backendSync.saveError'), phase, differences: Object.keys(remote)
        .filter(key => JSON.stringify(remote[key]) !== JSON.stringify(local[key])).map(key => ({ key, remote: remote[key], local: local[key] })) }));
    }
  }
  assert.equal(await evaluate("state.interactionEvents.filter(a => a.payload?.teleportReturn).length"), 1);
  assert.equal(await evaluate("serverOwnsRefereeActivity(state.interactionEvents.find(a => a.payload?.teleportReturn))"), true);
  await reloadProduction(marker);
  await evaluate('loadBackendState({ renderAfter: false })');
  await evaluate('saveState({ immediate: true, immediateBackend: true })');
  if (await evaluate('backendStateSaveIsDirty()')) {
    const remote = (await loadGame(server.baseUrl, gameId)).state;
    const local = await evaluate('createPersistableStateSnapshot(state)');
    const differences = [];
    function diff(a, b, path = "") {
      if (JSON.stringify(a) === JSON.stringify(b)) return;
      if (a && b && typeof a === 'object' && typeof b === 'object') {
        for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) diff(a[key], b[key], path + '.' + key);
      } else differences.push({ path, remote: a, local: b });
    }
    diff(remote, local); assert.fail(JSON.stringify(differences));
  }
  assert.equal(await evaluate('backendStateSaveIsDirty()'), false, await evaluate('backendSync.saveError'));
  assert.equal((await finishCurrent()).resolution.result, "resolved");
  await reloadProduction(marker);
  await evaluate('loadBackendState({ renderAfter: false })');
  await evaluate('saveState({ immediate: true, immediateBackend: true })');
  assert.equal(await evaluate('backendStateSaveIsDirty()'), false, await evaluate('backendSync.saveError'));
  const saved = await loadGame(server.baseUrl, gameId);
  assert.equal(saved.state.delayedEffects[0].status, "resolved");
  assert.equal(saved.state.interactionEvents.filter(a => a.payload?.teleportReturn).length, 1);
  assert.equal(saved.state.tokenConsumptions.length, 2);
  if (rootToken === 'common-candy') {
    const returned = saved.state.interactionEvents.find(activity => activity.payload?.teleportReturn);
    assert.equal(returned.payload.targetPokemonId, 'abra');
    assert.equal(returned.payload.targetPlayerId, 'b');
    const buffs = saved.state.pokemonRecords.find(pokemon => pokemon.id === 'abra').effectBuffs;
    assert.equal(buffs.length, 1);assert.equal(buffs[0].amount, -1);
  } else assert.equal(saved.state.lingeringStatuses.filter(s => s.type === 'restrict').length, 1);
  assertNoNewBrowserErrors(errorStart);
});

for (const scenario of ["substitute", "safeguard", "rare-candy", "rare-candy-nested", "rage-candy-bar", "rage-candy-bar-legacy"]) test(`[REF-SNATCH-BROWSER] Snatch ${scenario} adapter preserves its recipient through server resolution and reload`, async () => {
  const legacyRage = scenario === "rage-candy-bar-legacy";
  const nestedSnatch = scenario === "rare-candy-nested";
  const snatchRoot = legacyRage ? "rage-candy-bar" : nestedSnatch ? "rare-candy" : scenario;
  const errorStart = browserErrors.length;
  const marker = `snatch-browser-${scenario}`;
  const chain = require("./referee-response-fixture.js").undeclaredFixture();
  const activity = chain.state.interactionEvents[0], consumption = chain.state.tokenConsumptions[0];
  const tokenName = { substitute: "Substitute", safeguard: "Safeguard", "rare-candy": "Rare Candy", "rage-candy-bar": "Rage Candy Bar" }[snatchRoot];
  Object.assign(activity.payload, { tokenId: snatchRoot, tokenName, targetPlayerId: "a", targetPokemonId: snatchRoot !== "safeguard" ? "own" : "", targetScope: snatchRoot !== "safeguard" ? "rosterInstance" : "singlePlayer", targetType: snatchRoot !== "safeguard" ? "pokemon" : "player", serverRefereeOwned: true });
  Object.assign(consumption, { tokenDefinitionId: snatchRoot, tokenName });
  Object.assign(consumption.inventoryItem, { tokenDefinitionId: snatchRoot, name: tokenName });
  chain.state.pokemonRecords.push({ id: "own", name: "Abra", trainerId: "a", status: "Active", rosterType: "Active" });
  chain.state.players.forEach(player => { player.inventory = []; });
  chain.state.players[1].inventory.push({ id: "browser-snatch", name: "Follow Me", type: "TOKEN", tokenDefinitionId: "follow-me" });
  if (nestedSnatch) chain.state.players[0].inventory.push({ id: 'nested-snatch', name: 'Snatch', type: 'TOKEN', tokenDefinitionId: 'snatch' });
  if (legacyRage) {
    let sequence = 0;
    require("../token-control-effects.js").resolveRageCandyBar(chain.state, { targetPokemonId: "abra", requiredOwnerPlayerId: "b", actorPlayerId: "b" }, {
      series: chain.state.series, gym: 1, seriesOrder: [chain.state.series], makeId: prefix => `legacy-${prefix}-${++sequence}`
    });
  }
  const fixture = { ...controlStateFixture(marker), ...chain.state, perkSystem: {}, marker,
    testingTools: { ignoreTurnOrder: false, freeMode: true, controlledPlayerId: "b", activeScenario: null } };
  const gameId = await navigateProduction(fixture, `SNATCH-BROWSER-${scenario}`);
  // Unlinked local fixtures use the selected Trainer, not obsolete free-mode impersonation.
  await evaluate("state.activePlayerId = 'b'");
  await evaluate('saveState({ immediate: true, immediateBackend: true })');
  await evaluate(`(async () => {
    for (let i = 0; i < 5; i++) {
      const activity = state.interactionEvents.find(entry => entry.id === 'root');
      const step = currentInteractionPromptStep(activity), priority = currentInteractionPromptPriority(activity, step, state);
      if (priority.currentPriorityPlayerId === 'b') return;
      await handleLiveTablePass('root', priority.currentPriorityPlayerId);
    }
    throw new Error('Snatch responder never received priority');
  })()`);
  const recipient = snatchRoot !== "safeguard" ? "abra" : "";
  const eligibility = await evaluate(`tokenUseTimingCheck({ player: state.players.find(p => p.id === 'b'), tokenName: 'Snatch', context: { pendingEvent: state.interactionEvents.find(entry => entry.id === 'root') } })`);
  if (snatchRoot === 'safeguard') {
    assert.equal(eligibility.ok, false, 'Snatch now requires a new Pokemon buff, not a Trainer benefit');
    assert.equal(await evaluate("state.players.find(p => p.id === 'b').inventory.some(i => i.id === 'browser-snatch')"), true);
    assertNoNewBrowserErrors(errorStart);return;
  }
  assert.equal(eligibility.ok, true, JSON.stringify(eligibility));
  const choices = await evaluate("getUsableEffectsForContext({ playerId: 'b' }).groups.map(group => group.name)");
  assert.ok(choices.includes('Snatch'), JSON.stringify(choices));
  assert.equal(await evaluate("tokenRuntimeUsabilityCheck('Snatch').ok"), false, 'context-free activation stays blocked');
  const gates = await evaluate(`(() => {
    const activity = state.interactionEvents.find(entry => entry.id === 'root');
    const unsupported = structuredClone(activity);unsupported.payload.tokenId = 'common-candy';
    const unsupportedAllowed = tokenRuntimeUsabilityCheck('Snatch', { playerId: 'b', pendingEvent: unsupported }).ok;
    const enabled = backendSync.enabled;backendSync.enabled = false;
    try { return { unsupportedAllowed, offlineAllowed: tokenRuntimeUsabilityCheck('Snatch', { playerId: 'b', pendingEvent: activity }).ok }; }
    finally { backendSync.enabled = enabled; }
  })()`);
  assert.deepEqual(gates, { unsupportedAllowed: false, offlineAllowed: false });
  const declared = await evaluate(`(async () => {
    const activity = state.interactionEvents.find(entry => entry.id === 'root');
    const wrapper = document.createElement('div');
    wrapper.innerHTML = liveRefereeFollowMeTargetScreenMarkup({ prompt: { pendingEvent: activity, currentPromptStep: currentInteractionPromptStep(activity) }, tokenName: 'Snatch', metadata: tokenEffectMetadataByName('Snatch'), actor: state.players.find(p => p.id === 'b') });
    document.body.append(wrapper);
    try {
      const form = wrapper.querySelector('[data-live-referee-effect-form]');
      const select = form.querySelector('[data-live-referee-effect-field="targetPokemonId"]');
      if (${JSON.stringify(recipient)}) {
        if (!select || ![...select.options].some(option => option.value === ${JSON.stringify(recipient)})) throw new Error('Snatch recipient is missing from the rendered picker');
        select.value = ${JSON.stringify(recipient)};
      }
      return await recordLiveRefereeEffectFromForm(form);
    } finally { wrapper.remove(); }
  })()`);
  assert.ok(declared?.response, JSON.stringify({ declared, errors: browserErrors.slice(errorStart), access: await evaluate('liveRefereeControlAccess()') }));
  assert.equal(declared.response.snatchTargetPokemonId, recipient);
  if (nestedSnatch) {
    await evaluate(`(async () => {
      for (let i = 0; i < 5; i++) {
        const a = state.interactionEvents.find(a => a.id === 'root'), s = currentInteractionPromptStep(a);
        const p = currentInteractionPromptPriority(a, s, state);
        if (p.currentPriorityPlayerId === 'a') break;
        await handleLiveTablePass('root', p.currentPriorityPlayerId);
      }
      state.activePlayerId = 'a';state.testingTools.controlledPlayerId = 'a';goToLiveRefereeFromGuard();liveRefereeSetScreen('play');
      const button = els.liveRefereePanel.querySelector('[data-live-referee-effect-pick="Snatch"]');
      if (!button) throw Error(els.liveRefereePanel.textContent);button.click();
      const select = els.liveRefereePanel.querySelector('[data-live-referee-effect-field="targetPokemonId"]');
      if (!select || ![...select.options].some(o => o.value === 'own')) throw Error('Missing nested Snatch recipient');
      select.value = 'own';els.liveRefereePanel.querySelector('[data-live-referee-effect-submit]').click();
    })()`);
    await waitUntil("state.interactionEvents.find(a => a.id === 'root').responses.filter(r => r.tokenName === 'Snatch').length === 2");
  }
  await reloadProduction(marker);
  await evaluate('loadBackendState({ renderAfter: false })');
  assert.equal(await evaluate("state.lingeringStatuses.length"), legacyRage ? 1 : 0);
  for (let stage = 0; stage < 1; stage++) {
    await evaluate(`(async () => {
      for (let i = 0; i < 15; i++) {
        const activity = state.interactionEvents.find(entry => entry.id === 'root');
        const step = currentInteractionPromptStep(activity), priority = currentInteractionPromptPriority(activity, step, state);
        if (priority.complete) return;
        await handleLiveTablePass('root', priority.currentPriorityPlayerId);
      }
      throw new Error('Snatch priority did not finish');
    })()`);
    await waitUntil("state.interactionEvents.find(entry => entry.id === 'root').status === 'resolved' && !refereeAutoFlight");
    await reloadProduction(marker);
    await evaluate('loadBackendState({ renderAfter: false })');
    await evaluate('saveState({ immediate: true, immediateBackend: true })');
    if (await evaluate('backendStateSaveIsDirty()')) {
      const remote = JSON.parse(fs.readFileSync(path.join(server.dataDir, 'games', `${gameId}.json`), 'utf8')).state, local = await evaluate('createPersistableStateSnapshot(state)'), differences = [];
      function diff(a, b, key = "") {
        if (JSON.stringify(a) === JSON.stringify(b)) return;
        if (a && b && typeof a === 'object' && typeof b === 'object') for (const field of new Set([...Object.keys(a), ...Object.keys(b)])) diff(a[field], b[field], `${key}.${field}`);
        else differences.push({ key, remote: a, local: b });
      }
      diff(remote, local);assert.fail(JSON.stringify({ stage, differences }));
    }

  }
  const saved = await loadGame(server.baseUrl, gameId);
  if (snatchRoot === "rare-candy") {
    const buffs = saved.state.pokemonRecords.find(pokemon => pokemon.id === (nestedSnatch ? 'own' : 'abra')).effectBuffs;
    assert.equal(buffs.length, 1);assert.equal(buffs[0].amount, 1);assert.equal(buffs[0].sourcePlayerId, 'a');
    assert.equal((saved.state.pokemonRecords.find(pokemon => pokemon.id === (nestedSnatch ? 'abra' : 'own')).effectBuffs || []).length, 0);
  } else if (snatchRoot === "rage-candy-bar") {
    const pokemon = saved.state.pokemonRecords.find(entry => entry.id === 'abra');
    assert.deepEqual(pokemon.effectBuffs.map(buff => buff.amount), [3, 252]);
    assert.equal(pokemon.effectBuffs.every(buff => buff.actorPlayerId === 'a'), true);
    assert.equal(saved.state.lingeringStatuses.find(status => status.type === 'rage-candy-enhancement').targetPokemonId, 'abra');
    assert.equal((saved.state.pokemonRecords.find(entry => entry.id === 'own').effectBuffs || []).length, 0);
    if (legacyRage) {
      const status = saved.state.lingeringStatuses.find(entry => entry.type === 'rage-candy-enhancement');
      assert.ok(status.id.startsWith('legacy-'));
      assert.equal(status.serverManaged, true);
      assert.equal(status.durationGyms, 4);
    }
    const expiryGym = legacyRage ? 5 : 3;
    for (const gym of legacyRage ? [2, 3, 4, 5] : [2, 3]) {
      await evaluate(`(async () => {
        state.gym = ${gym};state.currentPhase = 'start';
        state.phaseState['Kanto:G' + ${gym}] = { currentPhase: 'start', flowState: 'gymStart' };
        await saveState({ immediate: true, immediateBackend: true });
      })()`);
      assert.equal(await evaluate('backendStateSaveIsDirty()'), false, await evaluate('backendSync.saveError'));
      const expected = gym < expiryGym ? 'active' : 'expired';
      assert.equal(await evaluate("state.lingeringStatuses.find(status => status.type === 'rage-candy-enhancement').status"), expected);
      assert.equal(await evaluate(`state.pokemonRecords.find(p => p.id === 'abra').effectBuffs.every(buff => buff.status === ${JSON.stringify(expected)})`), true);
      await reloadProduction(marker);
      await evaluate('loadBackendState({ renderAfter: false })');
      assert.equal(await evaluate("state.lingeringStatuses.find(status => status.type === 'rage-candy-enhancement').status"), expected);
    }
    await evaluate('saveState({ immediate: true, immediateBackend: true })');
    assert.equal(await evaluate('backendStateSaveIsDirty()'), false, await evaluate('backendSync.saveError'));
  } else {
    const statuses = saved.state.lingeringStatuses.filter(status => status.type === (snatchRoot === "substitute" ? "substitute-attached" : "safeguard"));
    assert.equal(statuses.length, 1);
    assert.equal(statuses[0].targetPlayerId, 'b');
    if (recipient) assert.equal(statuses[0].targetPokemonId, recipient);
  }
  assert.equal(saved.state.tokenConsumptions.length, nestedSnatch ? 3 : 2);
  assert.equal((saved.state.copiedTokenRelationships || []).length, 0);
  assertNoNewBrowserErrors(errorStart);
});

for (const negate of [false, true]) test(`[REF-SMOKESCREEN] player controls and server roll${negate ? ' with Immunity' : ''} survive reload through Common Candy resolution`, async (t) => {
  const errorStart = browserErrors.length, marker = `smokescreen-server-browser-${negate}`;
  const chain = require('./referee-response-fixture.js').undeclaredFixture();
  Object.assign(chain.state.interactionEvents[0].payload, { tokenId: 'common-candy', tokenName: 'Common Candy', targetPokemonId: 'abra', targetPlayerId: 'b', targetType: 'pokemon', targetScope: 'rosterInstance', serverRefereeOwned: true });
  Object.assign(chain.state.tokenConsumptions[0], { tokenDefinitionId: 'common-candy', tokenName: 'Common Candy' });
  Object.assign(chain.state.tokenConsumptions[0].inventoryItem, { tokenDefinitionId: 'common-candy', name: 'Common Candy' });
  chain.state.players[1].inventory.push({ id: 'smoke', name: 'Smokescreen', type: 'TOKEN', tokenDefinitionId: 'smokescreen' });
  chain.state.players[1].inventory.push({ id: 'teleport-choice', name: 'Teleport', type: 'TOKEN', tokenDefinitionId: 'teleport' });
  if (negate) chain.state.players[0].inventory.push({ id: 'smoke-immunity', name: 'Immunity', type: 'TOKEN', tokenDefinitionId: 'immunity' });
  for (const trainerId of ['a', 'c']) chain.state.pokemonRecords.push({ id: `smoke-${trainerId}`, name: 'Mew', trainerId, status: 'Active', rosterType: 'Active' });
  const gameId = await navigateProduction({ ...controlStateFixture(marker), ...chain.state, marker, perkSystem: {}, testingTools: { freeMode: true, controlledPlayerId: 'b', ignoreTurnOrder: false, activeScenario: null } }, marker);
  await evaluate('saveState({ immediate: true, immediateBackend: true })');
  // Use actual Demo host authority; the removed controlledPlayerId override is not authorization.
  const usersPath = path.join(server.dataDir, 'users.json'), users = JSON.parse(fs.readFileSync(usersPath, 'utf8'));
  const hostId = marker + '-host';
  users.users.push({id:hostId,loginId:hostId,displayName:'Smoke Host',role:'admin',gameIds:[gameId],passwordSalt:'salt',passwordHash:require('node:crypto').createHash('sha256').update('salt:password').digest('hex')});
  fs.writeFileSync(usersPath,JSON.stringify(users));
  const gamePath=path.join(server.dataDir,'games',gameId+'.json'),game=JSON.parse(fs.readFileSync(gamePath,'utf8'));
  game.members=[{userId:hostId,role:'owner'}];fs.writeFileSync(gamePath,JSON.stringify(game));
  await evaluate('fetch("/api/users/login",{method:"POST",headers:{"content-type":"application/json"},body:'+JSON.stringify(JSON.stringify({loginId:hostId,password:'password'}))+'}).then(r=>r.json())');
  await evaluate('loadSiteShellData()');await evaluate('loadBackendState({renderAfter:false})');
  const available = await evaluate("getUsableEffectsForContext({ playerId: 'b' }).groups.map(group => group.name)");
  assert.ok(available.includes('Smokescreen'), JSON.stringify(available));
  assert.ok(available.includes('Teleport'), JSON.stringify(available));
  assert.deepEqual(await evaluate(`(() => {
    const activity = structuredClone(state.interactionEvents.find(a => a.id === 'root'));
    const check = playerId => tokenRuntimeUsabilityCheck('Smokescreen', { playerId, pendingEvent: activity }).ok;
    const wrongOwner = check('a');activity.payload.tokenId = 'incinerate';
    return { wrongOwner, globalEffect: check('b') };
  })()`), { wrongOwner: false, globalEffect: false });
  await evaluate("goToLiveRefereeFromGuard(); liveRefereeSetScreen('play')");
  await evaluate(`(() => { const button = els.liveRefereePanel.querySelector('[data-live-referee-effect-pick="Smokescreen"]'); if (!button) throw Error(els.liveRefereePanel.textContent); button.click(); })()`);
  await evaluate(`(() => { const button = els.liveRefereePanel.querySelector('[data-live-referee-effect-submit]'); if (!button) throw Error(els.liveRefereePanel.textContent); button.click(); })()`);
  await waitUntil("state.interactionEvents.find(a => a.id === 'root').responses?.some(r => r.tokenName === 'Smokescreen')");
  const landed = await evaluate("state.interactionEvents.find(a => a.id === 'root').responses[0].smokescreenWheelResultPlayerId");
  assert.equal(await evaluate("tokenRuntimeUsabilityCheck('Smokescreen', { playerId: 'b', pendingEvent: state.interactionEvents.find(a => a.id === 'root') }).ok"), false);
  t.diagnostic(`Server wheel selected ${landed}; ${landed === 'b' ? 'original-target fallback' : 'replacement picker'} exercised.`);
  await reloadProduction(marker);await evaluate('loadBackendState({ renderAfter: false })');
  assert.equal(await evaluate("state.interactionEvents.find(a => a.id === 'root').responses[0].smokescreenWheelResultPlayerId"), landed);
  if (negate) {
    await evaluate(`(async () => {
      for (let i = 0; i < 5; i++) {
        const a = state.interactionEvents.find(a => a.id === 'root'), s = currentInteractionPromptStep(a);
        const p = currentInteractionPromptPriority(a, s, state);
        if (p.currentPriorityPlayerId === 'a') break;await handleLiveTablePass('root', p.currentPriorityPlayerId);
      }
      state.activePlayerId = 'a';state.testingTools.controlledPlayerId = 'a';goToLiveRefereeFromGuard();liveRefereeSetScreen('play');
      const pick = els.liveRefereePanel.querySelector('[data-live-referee-effect-pick="Immunity"]');
      if (!pick) throw Error(els.liveRefereePanel.textContent);pick.click();
      els.liveRefereePanel.querySelector('[data-live-referee-effect-submit]').click();
    })()`);
    await waitUntil("state.interactionEvents.find(a => a.id === 'root').responses.some(r => r.tokenName === 'Immunity')");
  }
  async function passPriority() {
    await evaluate(`(async () => { for (let i = 0; i < 6; i++) {
      const a = state.interactionEvents.find(a => a.id === 'root'), step = currentInteractionPromptStep(a), p = currentInteractionPromptPriority(a, step, state);
      if (p.complete) return;await handleLiveTablePass('root', p.currentPriorityPlayerId);
    } throw Error('Priority did not finish'); })()`);
  }
  await passPriority();
  const choice = negate || landed === 'b' ? '' : `smoke-${landed}`;
  if (!negate && choice) {
    try { await waitUntil("Boolean(els.liveRefereePanel.querySelector('[data-smokescreen-confirm]'))"); } catch { throw Error(await evaluate("JSON.stringify({error:refereeAutoError,attempt:refereeAutoAttempt,screen:state.liveRefereeScreen,collapsed:state.liveRefereeCollapsed,flight:refereeAutoFlight,prompt:getCurrentLivePrompt().type,text:els.liveRefereePanel.innerText})")); }
    await evaluate(`(() => {
      const card=els.liveRefereePanel.querySelector('[data-choice-value="${choice}"]');
      if(!card)throw Error('Missing visible replacement card');
      card.click();els.liveRefereePanel.querySelector('[data-smokescreen-confirm]').click();
    })()`);
  }
  await waitUntil("state.interactionEvents.find(a=>a.id==='root').status==='resolved'");
  if(negate) assert.equal(await evaluate("state.interactionEvents.find(a=>a.id==='root').responses[0].resolutionStatus"),'negated');
  await reloadProduction(marker);await evaluate('loadBackendState({ renderAfter: false })');
  await evaluate('saveState({ immediate: true, immediateBackend: true })');
  assert.equal(await evaluate('backendStateSaveIsDirty()'), false, await evaluate('backendSync.saveError'));
  const saved = await loadGame(server.baseUrl, gameId), target = choice || 'abra';
  assert.equal(saved.state.pokemonRecords.find(p => p.id === target).effectBuffs[0].amount, -1);
  assert.equal(saved.state.pokemonRecords.filter(p => p.effectBuffs?.length).length, 1);
  // Exercise the restored-document branch as well as real reloads above.
  assert.deepEqual(await evaluate(`(() => {
    const old = backendSync.eventSource;
    window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }));
    const closed = old?.readyState === EventSource.CLOSED && backendSync.eventSource === null;
    window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
    return { closed, reconnected: Boolean(backendSync.eventSource && backendSync.eventSource !== old) };
  })()`), { closed: true, reconnected: true });
  await waitUntil("backendSync.eventSource?.readyState === EventSource.OPEN");
  assertNoNewBrowserErrors(errorStart);
});

for (const restore of [false, true]) test(`[REF-COMMON-RESPONSE] Common Candy Immunity${restore ? " and Counterspell" : ""} persists through browser reload`, async () => {
  const errorStart = browserErrors.length, marker = `common-response-${restore}`;
  const chain = require("./referee-response-fixture.js").undeclaredFixture();
  Object.assign(chain.state.interactionEvents[0].payload, { tokenId: "common-candy", tokenName: "Common Candy", targetPokemonId: "abra", targetPlayerId: "b", serverRefereeOwned: true });
  Object.assign(chain.state.tokenConsumptions[0], { tokenDefinitionId: "common-candy", tokenName: "Common Candy" });
  Object.assign(chain.state.tokenConsumptions[0].inventoryItem, { tokenDefinitionId: "common-candy", name: "Common Candy" });
  const counter = chain.state.players[1].inventory.find(item => item.id === "item-counter");
  chain.state.players[1].inventory = chain.state.players[1].inventory.filter(item => item !== counter);
  chain.state.players[0].inventory.push(counter);
  const fixture = { ...controlStateFixture(marker), ...chain.state, marker, perkSystem: {} };
  const gameId = await navigateProduction(fixture, marker);
  await evaluate('saveState({ immediate: true, immediateBackend: true })');
  let parent = 'event:root';
  for (const [playerId, inventoryRecordId] of [['b', 'item-immunity'], ...(restore ? [['a', 'item-counter']] : [])]) {
    await evaluate(`(async () => {
      for (let i = 0; i < 6; i++) {
        const activity = state.interactionEvents.find(entry => entry.id === 'root');
        const priority = currentInteractionPromptPriority(activity, currentInteractionPromptStep(activity), state);
        if (priority.currentPriorityPlayerId === ${JSON.stringify(playerId)}) return;
        await handleLiveTablePass('root', priority.currentPriorityPlayerId);
      }
      throw new Error('Responder did not receive priority');
    })()`);
    const result = await evaluate(`sendRefereeCommand('respond', ${JSON.stringify({ activityId: 'root', promptId: parent, playerId, inventoryRecordId })})`);
    parent = result.response.promptStepId;
    await reloadProduction(marker);await evaluate('loadBackendState({ renderAfter: false })');
  }
  for (let stepIndex = 0; stepIndex < (restore ? 2 : 1); stepIndex++) {
    const result = await evaluate(`(async () => {
      for (let i = 0; i < 6; i++) {
        const activity = state.interactionEvents.find(entry => entry.id === 'root');
        const priority = currentInteractionPromptPriority(activity, currentInteractionPromptStep(activity), state);
        if (priority.complete) return handleLiveTableResolve('root');
        await handleLiveTablePass('root', priority.currentPriorityPlayerId);
      }
      throw new Error('Response priority did not finish');
    })()`);
    // The last pass may already have completed the response on the server.
    // Check the authoritative outcome below instead of requiring a second,
    // manual resolve acknowledgement from an already finished prompt.
    if (result) assert.equal(result.resolution.result, 'resolved');
    await waitUntil('!refereeAutoFlight && refereeCommandFlights.size === 0');
    await evaluate('saveState({ immediate: true, immediateBackend: true })');
    assert.equal(await evaluate('backendStateSaveIsDirty()'), false, await evaluate('backendSync.saveError'));
    await reloadProduction(marker);await evaluate('loadBackendState({ renderAfter: false })');
    await evaluate('saveState({ immediate: true, immediateBackend: true })');
    assert.equal(await evaluate('backendStateSaveIsDirty()'), false, await evaluate('backendSync.saveError'));
  }
  const saved = await loadGame(server.baseUrl, gameId);
  assert.equal(saved.state.interactionEvents.find(entry => entry.id === 'root').resolution, 'negated');
  assert.equal(saved.state.pokemonRecords.some(pokemon => pokemon.effectBuffs?.some(buff => buff.sourceDefinitionId === 'common-candy')), false);
  const returned = saved.state.players[0].inventory.find(item => item.id === 'item-root');
  assert.equal(Boolean(returned), restore);
  if (restore) {
    assert.equal(returned.tokenRuntimeState.cooldownGyms, 1);assert.equal(returned.tokenDefinitionId, 'common-candy');
    for (const phase of ['start', 'action']) {
      await evaluate(`(async () => {
        state.gym = 2;state.currentPhase = ${JSON.stringify(phase)};
        setCurrentGymPhase(${JSON.stringify(phase)}, 'Kanto', 2);
        await saveState({ immediate: true, immediateBackend: true });
      })()`);
      assert.equal(await evaluate('backendStateSaveIsDirty()'), false, await evaluate('backendSync.saveError'));
      await reloadProduction(marker);await evaluate('loadBackendState({ renderAfter: false })');
      const status = await evaluate("state.players.find(player => player.id === 'a').inventory.find(item => item.id === 'item-root').tokenRuntimeState.status");
      assert.equal(status, phase === 'start' ? 'active' : 'expired');
      await evaluate('saveState({ immediate: true, immediateBackend: true })');
      assert.equal(await evaluate('backendStateSaveIsDirty()'), false, await evaluate('backendSync.saveError'));
    }
  }
  assertNoNewBrowserErrors(errorStart);
});

test("[REF-BROWSER-002] server counter-response chain survives normalization, reload and exact inventory persistence", async () => {
  const errorStart = browserErrors.length;
  const chain = require("./referee-response-fixture.js").undeclaredFixture();
  const fixture = { ...controlStateFixture("referee-counter-chain"), ...chain.state, perkSystem: {}, marker: "referee-counter-chain" };
  const gameId = await navigateProduction(fixture, "REF-COUNTER-CHAIN");
  await evaluate('saveState({ immediate: true, immediateBackend: true })');
  const responsePrompts = {};
  let parentPromptId = "event:root";
  for (const [id, playerId] of [["immunity", "b"], ["brick", "a"], ["counter", "b"]]) {
    const selection = { activityId: "root", promptId: parentPromptId, playerId, inventoryRecordId: `item-${id}` };
    if (id === "immunity") {
      const lost = await evaluate(`(async () => {
        const original = backendFetch;
        backendFetch = async (...args) => {
          const result = await original(...args);
          if (String(args[0]).endsWith('/referee/respond') && result.ok) throw new Error('Lost declaration acknowledgement');
          return result;
        };
        try { await sendRefereeCommand('respond', ${JSON.stringify(selection)}); return ''; }
        catch (error) { return error.message; }
        finally { backendFetch = original; }
      })()`);
      assert.equal(lost, "Lost declaration acknowledgement");
      await reloadProduction("referee-counter-chain");
      await evaluate('loadBackendState({ renderAfter: false })');
    }
    const result = await evaluate(`sendRefereeCommand('respond', ${JSON.stringify(selection)})`);
    assert.equal(result.duplicate, id === "immunity");
    responsePrompts[id] = result.response.promptStepId;
    parentPromptId = result.response.promptStepId;
    await reloadProduction("referee-counter-chain");
    await evaluate('loadBackendState({ renderAfter: false })');
    await evaluate('saveState({ immediate: true, immediateBackend: true })');
    assert.equal(await evaluate('backendStateSaveIsDirty()'), false, await evaluate('backendSync.saveError'));
  }
  for (const [promptId, playerId, command] of [[responsePrompts.counter, "b", "resolve-response"], [responsePrompts.brick, "a", "resolve-response"], ["event:root", "a", "resolve"]]) {
    await evaluate(`(async () => {
      for (let i = 0; i < 5; i++) {
        const activity = state.interactionEvents.find(entry => entry.id === 'root');
        const step = currentInteractionPromptStep(activity);
        const priority = currentInteractionPromptPriority(activity, step, state);
        if (priority.complete) return;
        await handleLiveTablePass('root', priority.currentPriorityPlayerId);
      }
      throw new Error('Priority did not finish');
    })()`);
    await waitUntil(`state.interactionEvents.find(entry => entry.id === 'root').promptResolutions[${JSON.stringify(promptId)}]?.status !== 'open' && !refereeAutoFlight`);
    await reloadProduction("referee-counter-chain");
    await evaluate('loadBackendState({ renderAfter: false })');
    await evaluate('saveState({ immediate: true, immediateBackend: true })');
    const dirty = await evaluate('backendStateSaveIsDirty()');
    if (dirty) {
      const remote = (await loadGame(server.baseUrl, gameId)).state;
      const local = await evaluate('createPersistableStateSnapshot(state)');
      const differences = Object.keys(remote).filter(key => JSON.stringify(remote[key]) !== JSON.stringify(local[key]))
        .map(key => ({ key, remote: remote[key], local: local[key] }));
      assert.fail(JSON.stringify({ error: await evaluate('backendSync.saveError'), differences }));
    }
    const persisted = JSON.parse(fs.readFileSync(path.join(server.dataDir, "games", `${gameId}.json`), "utf8"));
    assert.equal(require("../referee-resolution-undo.js").reason(persisted, persisted.undoFoundation.decisions.at(-1)), "", "normalized save preserves undo boundary");
  }
  const final = await loadGame(server.baseUrl, gameId);
  assert.equal(final.state.players.find(p => p.id === "b").inventory.find(i => i.id === "item-immunity").tokenRuntimeState.cooldownGyms, 1);
  assert.equal(final.state.players.find(p => p.id === "a").inventory.filter(i => i.source === "Brick Break temporary copy").length, 1);
  assert.equal(final.state.interactionEvents.find(e => e.id === "root").status, "resolved");
  for (const [gym, phase] of [[2, "start"], [2, "action"], [3, "start"]]) {
    await evaluate(`(async () => {
      state.gym = ${gym}; state.currentPhase = ${JSON.stringify(phase)};
      setCurrentGymPhase(${JSON.stringify(phase)}, 'Kanto', ${gym});
      expireLingeringStatuses(); expireTokenInventoryRuntimeRecords();
      await saveState({ immediate: true, immediateBackend: true });
    })()`);
    if (await evaluate('backendStateSaveIsDirty()')) {
      const remote = (await loadGame(server.baseUrl, gameId)).state;
      const local = await evaluate('createPersistableStateSnapshot(state)');
      assert.fail(JSON.stringify({ gym, phase, error: await evaluate('backendSync.saveError'), differences: Object.keys(remote)
        .filter(key => JSON.stringify(remote[key]) !== JSON.stringify(local[key])).map(key => ({ key, remote: remote[key], local: local[key] })) }));
    }
    await reloadProduction("referee-counter-chain");
    await evaluate('loadBackendState({ renderAfter: false })');
    await evaluate('saveState({ immediate: true, immediateBackend: true })');
    assert.equal(await evaluate('backendStateSaveIsDirty()'), false, await evaluate('backendSync.saveError'));
  }
  const expired = await loadGame(server.baseUrl, gameId);
  assert.equal(expired.state.players.find(p => p.id === "a").inventory.filter(i => i.source === "Brick Break temporary copy").length, 0);
  assert.equal(expired.state.players.find(p => p.id === "b").inventory.find(i => i.id === "item-immunity").tokenRuntimeState.status, "expired");
  assert.equal(expired.state.lingeringStatuses.find(s => s.type === "restrict").status, "expired");
  assertNoNewBrowserErrors(errorStart);
});

test("[REF-BROWSER-001] server-managed Pass and Restrict resolution survive browser normalization and save", async () => {
  const errorStart = browserErrors.length;
  const fixture = controlStateFixture("referee-roundtrip");
  fixture.perkSystem = {};
  const actor = fixture.players.find(player => player.id === "steevee");
  const token = actor.inventory.find(item => item.id === "steevee-restrict-1");
  assert.ok(token);
  actor.inventory = actor.inventory.filter(item => item.id !== token.id);
  fixture.tokenConsumptions = [{ id: "roundtrip-consumption", tokenId: token.id, tokenDefinitionId: "restrict-token", playerId: actor.id,
    linkedEventId: "managed-roundtrip", inventoryItem: token, status: "consumed", source: "provisional-declaration-confirmation" }];
  fixture.interactionEvents = [{ id: "managed-roundtrip", status: "open", sourceType: "token-use",
    actorPlayerId: "steevee", eligiblePlayerIds: ["steevee", "red"], responses: [],
    title: "Restrict", series: "Kanto", gym: 1, payload: { responsesAllowed: true, declarationStage: "confirmed", tokenId: "restrict-token", tokenName: "Restrict",
      consumedTokenId: token.id, consumptionRecordId: "roundtrip-consumption", targetPokemonName: "Garchomp", targetScope: "species" } }];
  const gameId = await navigateProduction(fixture, "REF-ROUNDTRIP");
  await evaluate('saveState({ immediate: true, immediateBackend: true })');
  const current = await loadGame(server.baseUrl, gameId);
  const activity = current.state.interactionEvents.find(entry => entry.id === "managed-roundtrip");
  const priority = require("../referee-priority.js");
  const step = priority.currentInteractionPromptStep(activity);
  const nextPlayer = priority.ensureInteractionPromptPriority(activity, step, current.state).currentPriorityPlayerId;
  const selection = { activityId: activity.id, promptId: step.id, playerId: nextPlayer };
  const lost = await evaluate(`(async () => {
    const original = backendFetch;
    let requestId = '';
    backendFetch = async (...args) => {
      const response = await original(...args);
      if (String(args[0]).endsWith('/referee/pass')) {
        requestId = JSON.parse(args[1].body).requestId;
        if (!response.ok) throw new Error(await response.text());
        throw new Error('Simulated lost acknowledgement');
      }
      return response;
    };
    try { await sendRefereeCommand('pass', ${JSON.stringify(selection)}); return {unexpected:true}; }
    catch (error) { return { requestId, message: error.message }; }
    finally { backendFetch = original; }
  })()`);
  assert.equal(lost.message, "Simulated lost acknowledgement");
  assert.ok(lost.requestId);
  await reloadProduction("referee-roundtrip");
  await waitUntil(`backendSync.hydrated && state.interactionEvents.some(event => event.responses?.some(response => response.id === ${JSON.stringify(`referee-pass:${lost.requestId}`)}))`);
  const retried = await evaluate(`sendRefereeCommand('pass', ${JSON.stringify(selection)})`);
  assert.equal(retried.duplicate, true);
  assert.equal(retried.response.id, `referee-pass:${lost.requestId}`);
  const rejected = await evaluate(`(async () => { try { await sendRefereeCommand('pass', ${JSON.stringify(selection)}); return 0; } catch (error) { return error.status; } })()`);
  assert.equal(rejected, 409, "a fresh second pass is rejected rather than added optimistically");
  const snapshot = await evaluate("createPersistableStateSnapshot(state)");
  const authoritative = await loadGame(server.baseUrl, gameId);
  const saved = await fetch(`${server.baseUrl}/api/games/${gameId}/state`, { method: "PUT", headers: { "content-type": "application/json" },
    body: JSON.stringify({ state: snapshot, expectedVersion: authoritative.version }) });
  assert.equal(saved.status, 200, JSON.stringify({ error: await saved.text(), before: authoritative.state.interactionEvents, after: snapshot.interactionEvents, beforeLog: authoritative.state.log.filter(e => e.linkedEventId === activity.id), afterLog: snapshot.log.filter(e => e.linkedEventId === activity.id) }));
  let latest = await loadGame(server.baseUrl, gameId);
  await evaluate('loadBackendState({renderAfter:false})');
  const lastPass = await evaluate(`sendRefereeCommand('pass', ${JSON.stringify({ ...selection, playerId: 'steevee' })})`);
  assert.equal(lastPass.duplicate, false);
  latest = await loadGame(server.baseUrl, gameId);
  await waitUntil("state.interactionEvents.some(event => event.id === 'managed-roundtrip' && event.status === 'resolved') && !refereeAutoFlight");
  await reloadProduction("referee-roundtrip");
  await waitUntil("backendSync.hydrated && state.interactionEvents.some(event => event.id === 'managed-roundtrip' && event.status === 'resolved')");
  const resolvedSnapshot = await evaluate("createPersistableStateSnapshot(state)");
  latest = await loadGame(server.baseUrl, gameId);
  const resaved = await fetch(`${server.baseUrl}/api/games/${gameId}/state`, { method: "PUT", headers: { "content-type": "application/json" },
    body: JSON.stringify({ state: resolvedSnapshot, expectedVersion: latest.version }) });
  assert.equal(resaved.status, 200, JSON.stringify({error:await resaved.text(),before:latest.state.interactionEvents,after:resolvedSnapshot.interactionEvents}));
  const persisted = JSON.parse(fs.readFileSync(path.join(server.dataDir, "games", `${gameId}.json`), "utf8"));
  const decision = persisted.undoFoundation.decisions.find(entry => entry.id.startsWith("referee-resolution-log:"));
  assert.equal(require("../referee-resolution-undo.js").reason(persisted, decision), "", "normalization-only saves must not block resolution undo");
  assert.deepEqual(browserErrors.slice(errorStart), [
    `Failed to load resource: the server responded with a status of 409 (Conflict) (${server.baseUrl}/api/games/${gameId}/referee/pass)`
  ], "only the deliberately rejected duplicate Pass may report a browser resource error");
});

test("[BROWSER-019] production Restrict declaration, rendered response, refresh, and causal History undo", async () => {
  const errorStart=browserErrors.length, marker='browser-019-restrict';
  const gameId=await navigateProduction(controlStateFixture(marker),'BROWSER-019');
  await enableFixtureHost(gameId);
  const activity=await declareBrowserToken('steevee','steevee-restrict-1','restrict-token',{targetText:'Garchomp'});
  assert.match(await evaluate('liveRefereeOtherResponseScreenMarkup(getCurrentLivePrompt())'),/response|Protection|Pass/i);
  await finishBrowserResponses(activity.id);
  await reloadProduction(marker); await evaluate('loadBackendState({renderAfter:false})');
  await evaluate('ensurePokemonBuildDataLoaded()');
  const blocked="validateTeamBuildDraft({playerId:'red',gym:1,slots:[normalizeTeamBuildSlot({pokemonRecordId:'red-garchomp',selectedBattleSpecies:'Garchomp'},'red')]},'red').issues.some(i=>/restricted/i.test(i.message))";
  assert.equal(await evaluate(blocked),true);
  assert.equal(await evaluate("currentRosterSnapshot('red').find(p=>p.pokemonId==='red-garchomp').available"),false);
  assert.equal(await evaluate("state.lingeringStatuses.find(s=>s.type==='restrict'&&s.status==='active').durationGyms"),2);
  await undoBrowserResolution(gameId);
  await reloadProduction(marker); await evaluate('loadBackendState({renderAfter:false})');
  await evaluate('ensurePokemonBuildDataLoaded()');
  assert.equal(await evaluate(blocked),false);
  assert.equal(await evaluate("state.players.find(p=>p.id==='steevee').inventory.filter(i=>i.id==='steevee-restrict-1').length"),1);
  assertNoNewBrowserErrors(errorStart);
});

test("[BROWSER-020] connected legacy B1 activation and forced resolution fail without local mutation", async () => {
  const errorStart = browserErrors.length;
  const fixture = {...controlStateFixture("browser-020-authority"),perkSystem:{}};
  const gameId = await navigateProduction(fixture,"BROWSER-020-AUTHORITY");
  const result = await evaluate(`(() => {
    const actor=state.players.find(player=>player.id==='steevee');
    const before=JSON.stringify({players:state.players,statuses:state.lingeringStatuses,events:state.interactionEvents});
    const oldAlert=window.alert;window.alert=()=>{};
    try {
      const created=createTokenPendingEventFromUse({actor,actorPlayerId:actor.id,tokenName:'Extra Ban',category:TOKEN_TIMING_CATEGORIES.CONTROL,targetPokemonId:'red-garchomp',targetPokemonName:'Garchomp'});
      const legacy={id:'legacy-client',status:'open',sourceType:'token-use',payload:{tokenId:'rare-candy'}};
      const resolved=resolveCurrentInteractionPrompt(legacy,{force:true});
      const consumed=consumeTokenForEffect({player:actor,tokenName:'Extra Ban'});
      return {created,blocked:resolved.blocked,consumed,unchanged:before===JSON.stringify({players:state.players,statuses:state.lingeringStatuses,events:state.interactionEvents})};
    } finally {window.alert=oldAlert;}
  })()`);
  assert.deepEqual(result,{created:null,blocked:true,consumed:null,unchanged:true});
  await evaluate('saveState({ immediate: true, immediateBackend: true })');
  assert.equal(await evaluate('backendStateSaveIsDirty()'),false,await evaluate('backendSync.saveError'));
  const saved=await loadGame(server.baseUrl,gameId);
  assert.equal(saved.state.lingeringStatuses.some(status=>status.type==='ban'),false);
  assertNoNewBrowserErrors(errorStart);
});

test("[BROWSER-021] production Unban exact-status picker, refresh, and causal restoration", async () => {
  const errorStart=browserErrors.length,marker='browser-021-unban';
  const fixture=controlStateFixture(marker);
  fixture.lingeringStatuses.push(
    {id:'restrict-exact',type:'restrict',name:'Restricted',status:'active',targetPokemonName:'Lucario',speciesId:'lucario',applicationScope:'globalSpecies',series:'Kanto',gym:1,durationGyms:6,expiresAtSeries:'Kanto',expiresAtGym:7,payload:{preventsBattleTeamSubmission:true}},
    {id:'ban-other',type:'ban',name:'Banned',status:'active',targetPokemonName:'Lucario',speciesId:'lucario',applicationScope:'globalSpecies',series:'Kanto',gym:1,duration:'Indefinite',payload:{preventsBattleTeamSubmission:true}});
  const gameId=await navigateProduction(fixture,'BROWSER-021');await enableFixtureHost(gameId);
  await evaluate("claimProvisionalEffect({playerId:'steevee',inventoryRecordId:'steevee-unban-1',effectContractId:'unban-token'})");
  await evaluate("state.liveRefereeSelectedEffectName='Unban';state.liveRefereeEffectDraft={...state.liveRefereeEffectDraft,selectedStatusId:'ban-other',targetText:'Lucario'}");
  const picker=await evaluate("liveRefereeEffectUseScreenMarkup(getCurrentLivePrompt(),'steevee')");
  assert.match(picker,/ban-other/);assert.doesNotMatch(picker,/value="restrict-exact"/);
  const activity=await evaluate('confirmProvisionalDeclaration()');assert.equal(activity.payload.serverRefereeOwned,true);
  await finishBrowserResponses(activity.id);await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');
  const statuses="(()=>({restrict:state.lingeringStatuses.find(s=>s.id==='restrict-exact').status,expiry:state.lingeringStatuses.find(s=>s.id==='restrict-exact').expiresAtGym,ban:state.lingeringStatuses.find(s=>s.id==='ban-other').status,protection:state.lingeringStatuses.some(s=>s.type==='unban-protection'&&s.status==='active')}))()";
  assert.deepEqual(await evaluate(statuses),{restrict:'active',expiry:7,ban:'removed',protection:true});
  await undoBrowserResolution(gameId);await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');
  assert.deepEqual(await evaluate(statuses),{restrict:'active',expiry:7,ban:'active',protection:false});
  assertNoNewBrowserErrors(errorStart);
});

test("[REF-B3-CLEAR-SMOG] production selection, server removal, refresh and undo", async () => {
  const errorStart = browserErrors.length, marker = "browser-022-clear-smog";
  const fixture = { ...controlStateFixture(marker), perkSystem: {} };
  fixture.players.find(player => player.id === "gold").inventory.push({ id: "smog-browser", name: "Clear Smog", type: "TOKEN", tokenDefinitionId: "clear-smog" });
  const target = fixture.pokemonRecords.find(pokemon => pokemon.id === "red-garchomp");
  target.effectBuffs = [{ id: "smog-level", type: "levelBonus", amount: 3, label: "+3 Levels", status: "active", clearable: true }];
  target.buffs = ["+3 Levels", "Native Ribbon"];
  const gameId = await navigateProduction(fixture, marker);
  const usersPath = path.join(server.dataDir, "users.json"), users = JSON.parse(fs.readFileSync(usersPath, "utf8"));
  users.users.push({ id: "smog-host", loginId: "smog-host", displayName: "Smog Host", role: "admin", gameIds: [gameId],
    passwordSalt: "salt", passwordHash: require("node:crypto").createHash("sha256").update("salt:password").digest("hex") });
  fs.writeFileSync(usersPath, JSON.stringify(users));
  const gamePath = path.join(server.dataDir, "games", `${gameId}.json`), seeded = JSON.parse(fs.readFileSync(gamePath, "utf8"));
  seeded.members = [{ userId: "smog-host", role: "owner" }];
  seeded.state.testingTools = { ...seeded.state.testingTools, freeMode: true };
  fs.writeFileSync(gamePath, JSON.stringify(seeded));
  await evaluate('fetch("/api/users/login",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({loginId:"smog-host",password:"password"})}).then(r=>r.json())');
  await evaluate('loadSiteShellData()');
  await evaluate('loadBackendState({renderAfter:false})');
  await evaluate('saveState({ immediate: true, immediateBackend: true })');
  await evaluate("claimProvisionalEffect({playerId:'gold', inventoryRecordId:'smog-browser', effectContractId:'clear-smog'})");
  await evaluate("state.liveRefereeEffectDraft = {...state.liveRefereeEffectDraft, targetPokemonId:'red-garchomp', targetPlayerId:'red'}");
  const activity = await evaluate("confirmProvisionalDeclaration()");
  assert.equal(activity.payload.serverRefereeOwned, true);
  await reloadProduction(marker);
  await evaluate('loadBackendState({ renderAfter: false })');
  const result = await evaluate(`(async () => {
    for (let i = 0; i < 8; i++) {
      const activity = state.interactionEvents.find(entry => entry.id === ${JSON.stringify(activity.id)});
      const priority = currentInteractionPromptPriority(activity, currentInteractionPromptStep(activity), state);
      if (priority.complete) return handleLiveTableResolve(activity.id);
      await handleLiveTablePass(activity.id, priority.currentPriorityPlayerId);
    }
    throw new Error('Clear Smog priority did not complete');
  })()`);
  assert.equal(result.resolution.result, "resolved");
  await reloadProduction(marker);
  await evaluate('loadBackendState({ renderAfter: false })');
  const saved = await evaluate("(() => { const p = findPokemonRecord('red-garchomp'); return { status: p.effectBuffs.find(b => b.id === 'smog-level').status, labels: p.buffs }; })()");
  assert.deepEqual(saved, { status: "removed", labels: ["Native Ribbon"] });
  const stored = JSON.parse(fs.readFileSync(gamePath, "utf8"));
  const decision = stored.undoFoundation.decisions.findLast(entry => entry.kind === "referee-resolution" || entry.id.startsWith("referee-resolution-log:"));
  assert.ok(decision, "Server resolution must expose an undo decision");
  await evaluate(`sendUndoCommand('undo-referee-use', ${JSON.stringify(decision.id)})`);
  await reloadProduction(marker);
  await evaluate('loadBackendState({renderAfter:false})');
  assert.equal(await evaluate("findPokemonRecord('red-garchomp').effectBuffs.find(b => b.id === 'smog-level').status"), "active");
  assert.equal(await evaluate("state.players.find(p=>p.id==='gold').inventory.filter(i=>i.id==='smog-browser').length"), 1);
  assertNoNewBrowserErrors(errorStart);
});
// @qa-template-test-id REF-B4-KNOCK-TM: Knock Off blind TM choice, server resolution, reload and undo
for (const [curseId,curseName,catalogId,statusType,caseLabel] of [["inverse-candy","Inverse Candy","inverse-candy","curse-inverse-candy","INVERSE"],["devolve-token","Devolve","devolve-token","curse-devolve","DEVOLVE"],["knock-off-curse","Knock Off","knock-off","curse-knock-off","KNOCK"],["haze-curse","Haze","haze","curse-haze","HAZE"],["silencing-curse","Silencing","silencing","curse-silencing","SILENCING"],["imprison-curse","Imprison","imprison","curse-imprison","IMPRISON"],["toxic-curse","Toxic Orb","toxic-orb","curse-toxic-orb","TOXIC"],["iron-ball-curse","Iron Ball","iron-ball","curse-iron-ball","IRON"],["flame-curse","Flame Orb","flame-orb","curse-flame-orb","FLAME"]]) {
for (const sabotage of curseId === "knock-off-curse" ? [false,true,"miss","tm"] : curseId === "silencing-curse" ? [false,true,"recover"] : ["inverse-candy","devolve-token","knock-off-curse","haze-curse","imprison-curse"].includes(curseId) ? [false,true] : [false]) test(`[REF-B4-${caseLabel}${sabotage === "tm" ? "-TM" : sabotage === "miss" ? "-MISS" : sabotage === "recover" ? "-RECOVERY" : sabotage ? "-SABOTAGE" : ""}] production selection, set constraints, refresh and undo`, async () => {
  const errorStart = browserErrors.length, marker = `browser-b4-${catalogId}${sabotage ? "-sabotage" : ""}`;
  const fixture = { ...controlStateFixture(marker), perkSystem: {} };
  fixture.players.find(player => player.id === "gold").inventory.push({ id: "toxic-browser", name: curseName, type: "TOKEN", tokenDefinitionId: catalogId });
  const target = fixture.pokemonRecords.find(pokemon => pokemon.id === "red-garchomp");
  target.effectBuffs = [{ id: "smog-level", type: "levelBonus", amount: 3, label: "+3 Levels", status: "active", clearable: true }];
  target.buffs = ["+3 Levels", "Native Ribbon"];
  const gameId = await navigateProduction(fixture, marker);
  const usersPath = path.join(server.dataDir, "users.json"), users = JSON.parse(fs.readFileSync(usersPath, "utf8"));
  users.users.push({ id: "smog-host", loginId: "smog-host", displayName: "Smog Host", role: "admin", gameIds: [gameId],
    passwordSalt: "salt", passwordHash: require("node:crypto").createHash("sha256").update("salt:password").digest("hex") });
  fs.writeFileSync(usersPath, JSON.stringify(users));
  const gamePath = path.join(server.dataDir, "games", `${gameId}.json`), seeded = JSON.parse(fs.readFileSync(gamePath, "utf8"));
  if (sabotage) {
    seeded.state.currentPhase="battle";seeded.state.phaseState={"Kanto:G1":{currentPhase:"battle",flowState:"sabotage",battlePhase:{substep:"sabotage",revisionWindows:[],revisionOperations:[]}}};
    seeded.state.battleTeams={"Kanto:G1":{red:{locked:true,lockedSlots:[{pokemonRecordId:target.id,setSnapshot:{nature:"Adamant",evs:{atk:252},ivs:{atk:31},moves:["Earthquake"],item:"Leftovers"}}]}}};
  }
  if(curseId === "knock-off-curse") {
    seeded.state.players.find(p=>p.id==='red').inventory.push({id:'knock-held',type:'ITEM',name:'Leftovers'});
    seeded.state.teambuilder={buildsByPlayerId:{red:[{id:'knock-draft',playerId:'red',series:'Kanto',gym:1,slots:[{pokemonRecordId:target.id,item:'Leftovers',itemInventoryItemId:'knock-held',moves:['Earthquake']}]}]},activeBuildByPlayerId:{red:'knock-draft'}};
    if(sabotage)seeded.state.battleTeams['Kanto:G1'].red.lockedSlots[0].setSnapshot.itemInventoryItemId='knock-held';
  }
  if(curseId === "knock-off-curse" && sabotage === "tm") {
    const red=seeded.state.players.find(p=>p.id==='red');red.inventory.push({id:'knock-tm',type:'TM',name:'TM: Fire Blast',moveName:'Fire Blast'});
    const build=seeded.state.teambuilder.buildsByPlayerId.red[0];build.slots[0].moves=['Fire Blast'];build.slots[0].moveProvenance=[{moveName:'Fire Blast',source:'tm',inventoryRecordId:'knock-tm'}];
    Object.assign(seeded.state.battleTeams['Kanto:G1'].red.lockedSlots[0].setSnapshot,{moves:['Fire Blast'],moveProvenance:build.slots[0].moveProvenance});
  }
  if(curseId === "devolve-token" && sabotage) {
    seeded.state.players.find(p=>p.id==='red').badgePoints=10;
    seeded.state.teambuilder={buildsByPlayerId:{red:[{id:'devolve-draft',playerId:'red',series:'Kanto',gym:1,slots:[{pokemonRecordId:target.id,selectedBattleSpecies:'Garchomp',moves:['Tackle'],ability:'Sand Veil',assignedBadgePoints:10}]}]},activeBuildByPlayerId:{red:'devolve-draft'}};
  }
  if(curseId === "haze-curse") {
    seeded.state.pokemonRecords.push({id:'haze-second',name:'Gible',trainerId:'red',status:'Active',rosterType:'Active'});
    if(sabotage) seeded.state.teambuilder={buildsByPlayerId:{red:[{id:'haze-draft',playerId:'red',series:'Kanto',gym:1,slots:[{pokemonRecordId:target.id,moves:['Earthquake'],nature:'Adamant',ability:'Rough Skin',evs:{atk:252},ivs:{atk:31}}]}]},activeBuildByPlayerId:{red:'haze-draft'}};
  }
  if(curseId === "silencing-curse") {
    seeded.state.players.find(p=>p.id==='red').siteUserId='smog-host';
    seeded.state.teambuilder={buildsByPlayerId:{red:[{id:'silencing-draft',playerId:'red',series:'Kanto',gym:1,slots:[{pokemonRecordId:target.id,moves:['Earthquake','Protect','Dragon Claw','Tackle']}]}]},activeBuildByPlayerId:{red:'silencing-draft'}};
    if(sabotage)seeded.state.battleTeams['Kanto:G1'].red.lockedSlots[0].setSnapshot.moves=['Earthquake','Protect','Dragon Claw','Tackle'];
  }
  seeded.members = [{ userId: "smog-host", role: "owner" }];
  seeded.state.testingTools = { ...seeded.state.testingTools, freeMode: true };
  fs.writeFileSync(gamePath, JSON.stringify(seeded));
  await evaluate('fetch("/api/users/login",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({loginId:"smog-host",password:"password"})}).then(r=>r.json())');
  await evaluate('loadSiteShellData()');
  await evaluate('loadBackendState({renderAfter:false})');
  await evaluate('saveState({ immediate: true, immediateBackend: true })');
  await evaluate(`claimProvisionalEffect({playerId:'gold', inventoryRecordId:'toxic-browser', effectContractId:${JSON.stringify(curseId)}})`);
  await evaluate("state.liveRefereeEffectDraft = {...state.liveRefereeEffectDraft, targetPokemonId:'red-garchomp', targetPlayerId:'red'}");
  if(curseId === "haze-curse") await evaluate("state.liveRefereeEffectDraft.targetPokemonIds=['red-garchomp','haze-second']");
  if(curseId === "knock-off-curse") await evaluate("Object.assign(state.liveRefereeEffectDraft,{choiceKind:'item',moveName:'Leftovers'})");
  if(curseId === "knock-off-curse") {
    if(sabotage==='tm')await evaluate("Object.assign(state.liveRefereeEffectDraft,{choiceKind:'tm',moveName:'Fire Blast'})");
    if(sabotage==='miss')await evaluate("state.liveRefereeEffectDraft.moveName='Choice Scarf'");
    const picker=await evaluate("liveRefereeKnockOffTargetScreenMarkup({tokenName:'Knock Off',metadata:tokenEffectMetadataByName('Knock Off'),actor:state.players.find(p=>p.id==='gold')})");
    assert.match(picker,/data-knock-off-trainer/);assert.match(picker,/maxlength="120"/);assert.doesNotMatch(picker,/data-knock-off-choice|knock-held|Earthquake/);
  }
  const activity = await evaluate("confirmProvisionalDeclaration()");
  assert.equal(activity.payload.serverRefereeOwned, true);
  await reloadProduction(marker);
  await evaluate('loadBackendState({ renderAfter: false })');
  const result = await evaluate(`(async () => {
    for (let i = 0; i < 8; i++) {
      const activity = state.interactionEvents.find(entry => entry.id === ${JSON.stringify(activity.id)});
      const priority = currentInteractionPromptPriority(activity, currentInteractionPromptStep(activity), state);
      if (priority.complete) return handleLiveTableResolve(activity.id);
      await handleLiveTablePass(activity.id, priority.currentPriorityPlayerId);
    }
    throw new Error('Toxic Orb priority did not complete');
  })()`);
  assert.equal(result.resolution.result, sabotage === "miss" ? "noEffect" : "resolved");
  await reloadProduction(marker);
  await evaluate('loadBackendState({ renderAfter: false })');
  const saved = await evaluate("(() => { const p = findPokemonRecord('red-garchomp'); return { status: p.effectBuffs.find(b => b.id === 'smog-level').status, labels: p.buffs }; })()");
  assert.deepEqual(saved, { status: "active", labels: ["+3 Levels", "Native Ribbon"] });
  assert.equal(await evaluate(`state.lingeringStatuses.filter(s=>s.type===${JSON.stringify(statusType)} && s.status==='active').length`), curseId === 'haze-curse' ? 2 : curseId === 'knock-off-curse' ? 0 : 1);
  const authoritative = JSON.parse(fs.readFileSync(gamePath, "utf8"));
  const context = require("../server-team-rules.js").createValidationContext(authoritative.state, Date.now());
  if (curseId === "silencing-curse") {
    assert.equal(authoritative.state.teambuilder.buildsByPlayerId.red[0].slots[0].moves.filter(Boolean).length,4,'Server waits for owner choice');
    let recoveryDecision;
    if(sabotage === "recover") {
      const interrupted=JSON.parse(fs.readFileSync(gamePath,'utf8'));
      interrupted.state.teambuilder.buildsByPlayerId.red=[];
      delete interrupted.state.teambuilder.activeBuildByPlayerId.red;
      fs.writeFileSync(gamePath,JSON.stringify(interrupted));
      await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');
      await evaluate("state.activePlayerId='red';renderTeambuilder(activePlayer());els.teambuilderSlots.querySelector('[data-recover-silencing-repair]').click()");
      for(let tries=0;tries<60;tries++){if(await evaluate("!pendingTeamCommand && state.teambuilder?.buildsByPlayerId?.red?.some(b=>b.id.startsWith('silencing-recovery:'))"))break;await delay(100);}
      const recovered=JSON.parse(fs.readFileSync(gamePath,'utf8'));
      assert.ok(recovered.state.teambuilder.buildsByPlayerId.red.some(b=>b.id.startsWith('silencing-recovery:')),'Missing draft recovered through player UI');
      recoveryDecision=recovered.undoFoundation.decisions.at(-1);
    }
    await evaluate(`(()=>{window.silencingOriginalAlert=window.alert;window.silencingTestAlerts=[];window.alert=m=>window.silencingTestAlerts.push(String(m));state.activePlayerId='red';const build=state.teambuilder.buildsByPlayerId.red[0],p=findPokemonRecord('red-garchomp'),status=state.lingeringStatuses.find(s=>s.type==='curse-silencing');
      renderTeambuilder(activePlayer());
      const choices=els.teambuilderSlots.querySelectorAll('[data-silencing-repair-move]');choices[0].checked=true;choices[1].checked=true;els.teambuilderSlots.querySelector('[data-confirm-silencing-repair]').click();})()`);
    for(let tries=0;tries<60;tries++){if(await evaluate("!pendingTeamCommand && state.teambuilder?.buildsByPlayerId?.red?.[0]?.slots?.[0]?.moves?.filter(Boolean).length===2"))break;await delay(100);}
    await evaluate('window.alert=window.silencingOriginalAlert');
    const chosen=JSON.parse(fs.readFileSync(gamePath,'utf8'));assert.ok(chosen.silencingRepairReceipts?.length,'Owner choice reached server: '+JSON.stringify(await evaluate('({alerts:window.silencingTestAlerts,player:activePlayer().id,pending:pendingTeamCommand})')));
    assert.deepEqual(chosen.state.teambuilder.buildsByPlayerId.red[0].slots[0].moves,['Earthquake','Protect','','']);
    if(sabotage)assert.deepEqual(chosen.state.battleTeams['Kanto:G1'].red.lockedSlots[0].setSnapshot.moves,['Earthquake','Protect','','']);
    await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');
    const repairUndo=chosen.undoFoundation.decisions.at(-1);await evaluate(`sendUndoCommand('undo',${JSON.stringify(repairUndo.id)})`);
    await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');
    assert.equal(JSON.parse(fs.readFileSync(gamePath,'utf8')).state.teambuilder.buildsByPlayerId.red[0].slots[0].moves.filter(Boolean).length,4);
    if(recoveryDecision){await evaluate(`sendUndoCommand('undo',${JSON.stringify(recoveryDecision.id)})`);await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');}
  } else if (curseId === "knock-off-curse") {
    if(sabotage==='tm') {
      assert.equal(authoritative.state.players.find(p=>p.id==='red').inventory.some(i=>i.id==='knock-tm'),false);
      assert.equal(authoritative.state.phaseState['Kanto:G1'].battlePhase.revisionWindows.filter(w=>w.status==='open').length,1);
      assert.ok(authoritative.state.teambuilder.buildsByPlayerId.red[0].slots[0].moves.includes('Fire Blast'),'Owner repairs the move; no silent deletion');
    } else assert.equal(authoritative.state.players.find(p=>p.id==='red').inventory.some(i=>i.id==='knock-held'),sabotage==='miss');
    if(sabotage)assert.equal(authoritative.state.battleTeams['Kanto:G1'].red.lockedSlots[0].setSnapshot.item,['miss','tm'].includes(sabotage)?'Leftovers':'');
  } else if (curseId === "haze-curse") {
    assert.equal(context.teambuilderRuleContextForPokemon(authoritative.state.pokemonRecords.find(p=>p.id===target.id)).buffsNegated,true);
    assert.equal(authoritative.state.lingeringStatuses.filter(s=>s.type==='curse-haze').length,2);
    if(sabotage)assert.equal(authoritative.state.battleTeams['Kanto:G1'].red.lockedSlots[0].setSnapshot.level,100);
  } else if (curseId === "devolve-token") {
    assert.equal(authoritative.state.pokemonRecords.find(p=>p.id===target.id).temporarySpeciesOverlay.speciesName,'Gabite');
    if(sabotage) {
      assert.equal(authoritative.state.phaseState['Kanto:G1'].battlePhase.revisionWindows.filter(w=>w.status==='open' && w.affectedPlayerId==='red').length,1);
      const repair = await evaluate("(async()=>{state.activePlayerId='red';const build=state.teambuilder.buildsByPlayerId.red[0];build.slots[0].selectedBattleSpecies='Gabite';const window=state.phaseState['Kanto:G1'].battlePhase.revisionWindows.find(w=>w.status==='open');return requestServerTeamChange('confirm-revision','red',build.id,window.id)})()");
      assert.equal(repair,true,'Owner repair is accepted through production client');
      await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');
      const repaired=JSON.parse(fs.readFileSync(gamePath,'utf8'));
      assert.equal(repaired.state.battleTeams['Kanto:G1'].red.lockedSlots[0].selectedBattleSpecies,'Gabite');
      assert.equal(repaired.state.pokemonRecords.find(p=>p.id===target.id).name,'Garchomp');
      assert.equal(repaired.state.phaseState['Kanto:G1'].battlePhase.revisionWindows[0].status,'confirmed');
      const parent=authoritative.undoFoundation.decisions.findLast(d=>d.status==='available');
      assert.ok(require('../referee-resolution-undo.js').reason(repaired,parent),'Owner repair blocks stale parent undo');
      assertNoNewBrowserErrors(errorStart);return;
    }
  } else if (curseId === "inverse-candy") {
    const pokemon=authoritative.state.pokemonRecords.find(p=>p.id===target.id);
    assert.equal(require('../team-set-rules.js').create(context).teambuilderEffectiveLevelForPokemon(pokemon),97);
    assert.equal(await evaluate("teambuilderEffectiveLevelForPokemon(findPokemonRecord('red-garchomp'))"),97);
    assert.equal(pokemon.effectBuffs.find(b=>b.id==='smog-level').amount,3);
    if(sabotage)assert.equal(authoritative.state.battleTeams['Kanto:G1'].red.lockedSlots[0].setSnapshot.level,97);
  } else if (curseId === "imprison-curse") {
    const configured = {pokemonRecordId:target.id,nature:"Adamant",evs:{hp:252},ivs:{atk:31},item:"Leftovers"};
    const effective=context.teambuilderEffectiveSlot(configured,authoritative.state.pokemonRecords.find(p=>p.id===target.id));
    assert.equal(effective.nature,"");assert.deepEqual(Object.values(effective.evs),[0,0,0,0,0,0]);assert.deepEqual(Object.values(effective.ivs),[0,0,0,0,0,0]);assert.equal(effective.item,"Leftovers");
  } else {
  assert.equal(context.teambuilderEffectiveSlot({pokemonRecordId: target.id, item: "Leftovers"}, authoritative.state.pokemonRecords.find(p=>p.id===target.id)).item, curseName);
  }
  if(sabotage && curseId==="imprison-curse") { const set=authoritative.state.battleTeams["Kanto:G1"].red.lockedSlots[0].setSnapshot;assert.equal(set.nature,"");assert.equal(set.evs.atk,0);assert.equal(set.ivs.atk,0); }
  const stored = JSON.parse(fs.readFileSync(gamePath, "utf8"));
  const decision = stored.undoFoundation.decisions.findLast(entry => entry.status === "available" && (entry.kind === "referee-resolution" || entry.id.startsWith("referee-resolution-log:")));
  assert.ok(decision, "Server resolution must expose an undo decision");
  if(curseId === "silencing-curse" && sabotage === "recover") {
    assert.match(require("../referee-resolution-undo.js").reason(stored,decision),/Gameplay changed/,'External draft loss prevents unsafe parent reversal');
    assertNoNewBrowserErrors(errorStart);return;
  }
  if(curseId === "silencing-curse") assert.equal(require("../referee-resolution-undo.js").reason(stored,decision), "");
  await evaluate(`sendUndoCommand('undo-referee-use', ${JSON.stringify(decision.id)})`);
  await reloadProduction(marker);
  await evaluate('loadBackendState({renderAfter:false})');
  assert.equal(await evaluate("findPokemonRecord('red-garchomp').effectBuffs.find(b => b.id === 'smog-level').status"), "active");
  assert.equal(await evaluate("state.players.find(p=>p.id==='gold').inventory.filter(i=>i.id==='toxic-browser').length"), 1);
  if(curseId==='knock-off-curse' && sabotage==='tm') {
    const restored=JSON.parse(fs.readFileSync(gamePath,'utf8')).state;
    assert.ok(restored.players.find(p=>p.id==='red').inventory.some(i=>i.id==='knock-tm'));
    assert.equal(restored.phaseState['Kanto:G1'].battlePhase.revisionWindows.length,0);
    assert.ok(restored.teambuilder.buildsByPlayerId.red[0].slots[0].moves.includes('Fire Blast'));
  }
  if(sabotage && curseId==="imprison-curse") { const set=JSON.parse(fs.readFileSync(gamePath,"utf8")).state.battleTeams["Kanto:G1"].red.lockedSlots[0].setSnapshot;assert.equal(set.nature,"Adamant");assert.equal(set.evs.atk,252);assert.equal(set.ivs.atk,31); }
  assertNoNewBrowserErrors(errorStart);
});
test(`[REF-B4-${caseLabel}-IMMUNITY] production response, species negation and refresh`, async () => {
  const errorStart = browserErrors.length, marker = `browser-b4-${catalogId}-immunity`;
  const fixture = { ...controlStateFixture(marker), perkSystem: {} };
  fixture.players.find(player => player.id === "gold").inventory.push({ id: "toxic-browser", name: curseName, type: "TOKEN", tokenDefinitionId: catalogId });
  fixture.players.find(p=>p.id==="red").inventory.push({id:"toxic-immunity",name:"Immunity",type:"TOKEN",tokenDefinitionId:"immunity"});
  const target = fixture.pokemonRecords.find(pokemon => pokemon.id === "red-garchomp");
  target.effectBuffs = [{ id: "smog-level", type: "levelBonus", amount: 3, label: "+3 Levels", status: "active", clearable: true }];
  target.buffs = ["+3 Levels", "Native Ribbon"];
  const gameId = await navigateProduction(fixture, marker);
  const usersPath = path.join(server.dataDir, "users.json"), users = JSON.parse(fs.readFileSync(usersPath, "utf8"));
  users.users.push({ id: "smog-host", loginId: "smog-host", displayName: "Smog Host", role: "admin", gameIds: [gameId],
    passwordSalt: "salt", passwordHash: require("node:crypto").createHash("sha256").update("salt:password").digest("hex") });
  fs.writeFileSync(usersPath, JSON.stringify(users));
  const gamePath = path.join(server.dataDir, "games", `${gameId}.json`), seeded = JSON.parse(fs.readFileSync(gamePath, "utf8"));
  seeded.members = [{ userId: "smog-host", role: "owner" }];
  seeded.state.testingTools = { ...seeded.state.testingTools, freeMode: true };
  fs.writeFileSync(gamePath, JSON.stringify(seeded));
  await evaluate('fetch("/api/users/login",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({loginId:"smog-host",password:"password"})}).then(r=>r.json())');
  await evaluate('loadSiteShellData()');
  await evaluate('loadBackendState({renderAfter:false})');
  await evaluate('saveState({ immediate: true, immediateBackend: true })');
  await evaluate(`claimProvisionalEffect({playerId:'gold', inventoryRecordId:'toxic-browser', effectContractId:${JSON.stringify(curseId)}})`);
  await evaluate("state.liveRefereeEffectDraft = {...state.liveRefereeEffectDraft, targetPokemonId:'red-garchomp', targetPlayerId:'red'}");
  if(curseId === "haze-curse") await evaluate("state.liveRefereeEffectDraft.targetPokemonIds=['red-garchomp']");
  if(curseId === "knock-off-curse") await evaluate("Object.assign(state.liveRefereeEffectDraft,{choiceKind:'item',moveName:'Leftovers'})");
  const activity = await evaluate("confirmProvisionalDeclaration()");
  assert.equal(activity.payload.serverRefereeOwned, true);
  await reloadProduction(marker);
  await evaluate('loadBackendState({ renderAfter: false })');
  await evaluate(`(async()=>{for(let i=0;i<6;i++){const a=state.interactionEvents.find(e=>e.id===${JSON.stringify(activity.id)});const p=currentInteractionPromptPriority(a,currentInteractionPromptStep(a),state);if(p.currentPriorityPlayerId==="red")return sendRefereeCommand("respond",{activityId:a.id,promptId:"event:"+a.id,playerId:"red",inventoryRecordId:"toxic-immunity"});await handleLiveTablePass(a.id,p.currentPriorityPlayerId);}throw Error("No red priority");})()`);
  const result = await evaluate(`(async () => {
    for (let i = 0; i < 8; i++) {
      const activity = state.interactionEvents.find(entry => entry.id === ${JSON.stringify(activity.id)});
      const priority = currentInteractionPromptPriority(activity, currentInteractionPromptStep(activity), state);
      if (priority.complete) return handleLiveTableResolve(activity.id);
      await handleLiveTablePass(activity.id, priority.currentPriorityPlayerId);
    }
    throw new Error('Toxic Orb priority did not complete');
  })()`);
  assert.equal(result.resolution.result, "resolved");
  await reloadProduction(marker);
  await evaluate('loadBackendState({ renderAfter: false })');
  const saved = await evaluate("(() => { const p = findPokemonRecord('red-garchomp'); return { status: p.effectBuffs.find(b => b.id === 'smog-level').status, labels: p.buffs }; })()");
  assert.deepEqual(saved, { status: "active", labels: ["+3 Levels", "Native Ribbon"] });
  assert.equal(await evaluate(`state.lingeringStatuses.filter(s=>s.type===${JSON.stringify(statusType)} && s.status==='active').length`), 0);
  const authoritative = JSON.parse(fs.readFileSync(gamePath, "utf8"));
  const context = require("../server-team-rules.js").createValidationContext(authoritative.state, Date.now());
  assert.equal(context.teambuilderEffectiveSlot({pokemonRecordId: target.id, item: "Leftovers"}, authoritative.state.pokemonRecords.find(p=>p.id===target.id)).item, "Leftovers");
  assertNoNewBrowserErrors(errorStart);
});
}
test("[REF-B3-STEAL] production selection, server removal, refresh and undo", async () => {
  const errorStart = browserErrors.length, marker = "browser-022-steal-token";
  const fixture = { ...controlStateFixture(marker), perkSystem: {} };
  fixture.players.find(player => player.id === "gold").inventory.push({ id: "steal-browser", name: "Steal", type: "TOKEN", tokenDefinitionId: "steal-token" });
  const target = fixture.pokemonRecords.find(pokemon => pokemon.id === "red-garchomp");
  target.effectBuffs = [{ id: "steal-level", type: "levelBonus", amount: 3, label: "+3 Levels", status: "active", clearable: true }];
  target.buffs = ["+3 Levels", "Native Ribbon"];
  const gameId = await navigateProduction(fixture, marker);
  const usersPath = path.join(server.dataDir, "users.json"), users = JSON.parse(fs.readFileSync(usersPath, "utf8"));
  users.users.push({ id: "steal-host", loginId: "steal-host", displayName: "Smog Host", role: "admin", gameIds: [gameId],
    passwordSalt: "salt", passwordHash: require("node:crypto").createHash("sha256").update("salt:password").digest("hex") });
  fs.writeFileSync(usersPath, JSON.stringify(users));
  const gamePath = path.join(server.dataDir, "games", `${gameId}.json`), seeded = JSON.parse(fs.readFileSync(gamePath, "utf8"));
  seeded.members = [{ userId: "steal-host", role: "owner" }];
  seeded.state.testingTools = { ...seeded.state.testingTools, freeMode: true };
  fs.writeFileSync(gamePath, JSON.stringify(seeded));
  await evaluate('fetch("/api/users/login",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({loginId:"steal-host",password:"password"})}).then(r=>r.json())');
  await evaluate('loadSiteShellData()');
  await evaluate('loadBackendState({renderAfter:false})');
  await evaluate('saveState({ immediate: true, immediateBackend: true })');
  await evaluate("claimProvisionalEffect({playerId:'gold', inventoryRecordId:'steal-browser', effectContractId:'steal-token'})");
  await evaluate("state.liveRefereeEffectDraft = {...state.liveRefereeEffectDraft, targetPokemonId:'red-garchomp', targetPlayerId:'red'}");
  const activity = await evaluate("confirmProvisionalDeclaration()");
  assert.equal(activity.payload.serverRefereeOwned, true);
  await reloadProduction(marker);
  await evaluate('loadBackendState({ renderAfter: false })');
  const result = await evaluate(`(async () => {
    for (let i = 0; i < 8; i++) {
      const activity = state.interactionEvents.find(entry => entry.id === ${JSON.stringify(activity.id)});
      const priority = currentInteractionPromptPriority(activity, currentInteractionPromptStep(activity), state);
      if (priority.complete) return true;
      await handleLiveTablePass(activity.id, priority.currentPriorityPlayerId);
    }
    throw new Error('Steal priority did not complete');
  })()`);
  assert.equal(result, true);
  await waitUntil(`state.interactionEvents.find(entry => entry.id === ${JSON.stringify(activity.id)})?.status === 'resolved' && !refereeAutoFlight`);
  await reloadProduction(marker);
  await evaluate('loadBackendState({ renderAfter: false })');
  const saved = await evaluate("(() => { const p = findPokemonRecord('red-garchomp'); return { status: p.effectBuffs.find(b => b.id === 'steal-level').status, labels: p.buffs }; })()");
  assert.deepEqual(saved, { status: "active", labels: ["+3 Levels", "Native Ribbon"] });
  assert.equal(await evaluate("findPokemonRecord('red-garchomp').trainerId"), "gold");
  const stored = JSON.parse(fs.readFileSync(gamePath, "utf8"));
  const decision = stored.undoFoundation.decisions.findLast(entry => entry.kind === "referee-resolution" || entry.id.startsWith("referee-resolution-log:"));
  assert.ok(decision, "Server resolution must expose an undo decision");
  await evaluate(`sendUndoCommand('undo-referee-use', ${JSON.stringify(decision.id)})`);
  await reloadProduction(marker);
  await evaluate('loadBackendState({renderAfter:false})');
  assert.equal(await evaluate("findPokemonRecord('red-garchomp').effectBuffs.find(b => b.id === 'steal-level').status"), "active");
  assert.equal(await evaluate("state.players.find(p=>p.id==='gold').inventory.filter(i=>i.id==='steal-browser').length"), 1);
  assert.equal(await evaluate("findPokemonRecord('red-garchomp').trainerId"), "red");
  assertNoNewBrowserErrors(errorStart);
});
test("[BROWSER-023] production Rage Candy extension, generated rules, refresh, and ordered causal undo", async () => {
  const errorStart=browserErrors.length,marker='browser-023-rage';
  const gameId=await navigateProduction(controlStateFixture(marker),'BROWSER-023');await enableFixtureHost(gameId);
  const activities=[];
  for(const inventoryId of ['gold-rage-1','gold-rage-2']) {
    const a=await declareBrowserToken('gold',inventoryId,'rage-candy-bar',{targetPokemonId:'gold-garchomp',targetPlayerId:'gold'});
    activities.push(a.id);
    await finishBrowserResponses(a.id);
  }
  await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');
  const duration="state.lingeringStatuses.find(s=>s.type==='rage-candy-enhancement'&&s.status==='active')?.durationGyms || 0";
  assert.equal(await evaluate(duration),4);
  assert.equal(await evaluate("teambuilderEffectiveLevelForPokemon(findPokemonRecord('gold-garchomp'))"),103);
  assert.equal(await evaluate("teambuilderRuleContextForPokemon(findPokemonRecord('gold-garchomp')).evCapBonuses.reduce((n,b)=>n+b.amount,0)"),252);
  await undoBrowserResolution(gameId,activities[1]);await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');
  assert.equal(await evaluate(duration),2);
  const retained=await evaluate('JSON.stringify({event:state.interactionEvents.find(e=>e.id==='+JSON.stringify(activities[1])+'),costs:state.tokenConsumptions.filter(c=>c.linkedEventId==='+JSON.stringify(activities[1])+'),audit:state.effectAuditRecords.filter(r=>r.effectId==='+JSON.stringify(activities[1])+')})');
  await undoBrowserResolution(gameId,activities[0]);await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');
  assert.equal(await evaluate('JSON.stringify({event:state.interactionEvents.find(e=>e.id==='+JSON.stringify(activities[1])+'),costs:state.tokenConsumptions.filter(c=>c.linkedEventId==='+JSON.stringify(activities[1])+'),audit:state.effectAuditRecords.filter(r=>r.effectId==='+JSON.stringify(activities[1])+')})'),retained,'earlier undo preserves later refunded history exactly');
  assert.equal(await evaluate(duration),0);
  assert.equal(await evaluate("state.players.find(p=>p.id==='gold').inventory.filter(i=>['gold-rage-1','gold-rage-2'].includes(i.id)).length"),2);
  assertNoNewBrowserErrors(errorStart);
});

test("[BROWSER-024] production Safeguard response lifecycle, category scope, refresh, and causal undo", async () => {
  const errorStart=browserErrors.length,marker='browser-024-safeguard';
  const fixture=controlStateFixture(marker);
  fixture.players.find(p=>p.id==='gold').inventory.push({id:'gold-safeguard-1',name:'Safeguard',type:'TOKEN',tokenDefinitionId:'safeguard'});
  const gameId=await navigateProduction(fixture,'BROWSER-024');await enableFixtureHost(gameId);
  const a=await declareBrowserToken('gold','gold-safeguard-1','safeguard',{targetPlayerId:'gold'});
  assert.equal(await evaluate("state.lingeringStatuses.some(s=>s.type==='safeguard')"),false,'benefit waits for responses');
  await finishBrowserResponses(a.id);await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');
  for(const category of ['moneySteal','moneyDestroy','moneyCopy','tokenSteal','tokenDestroy','tokenCopy','itemSteal','itemDestroy','itemCopy','tmSteal','tmDestroy','tmCopy','followMe','embargo']) {
    assert.equal(await evaluate('controlTokenEffects.playerHasActiveSafeguard(state,"gold",'+JSON.stringify(category)+',controlTokenEffectOptions())'),true,category);
    assert.equal(await evaluate('controlTokenEffects.playerHasActiveSafeguard(state,"red",'+JSON.stringify(category)+',controlTokenEffectOptions())'),false,category+' other Trainer');
  }
  for(const category of ['pokemonSteal','forcedPayment','counterspellRestoration']) assert.equal(await evaluate('controlTokenEffects.playerHasActiveSafeguard(state,"gold",'+JSON.stringify(category)+',controlTokenEffectOptions())'),false,category);
  await undoBrowserResolution(gameId);await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');
  assert.equal(await evaluate("state.lingeringStatuses.some(s=>s.type==='safeguard'&&s.status==='active')"),false);
  assert.equal(await evaluate("state.players.find(p=>p.id==='gold').inventory.filter(i=>i.id==='gold-safeguard-1').length"),1);
  assertNoNewBrowserErrors(errorStart);
});

test("[BROWSER-025] production Cold Wave suppresses selected Perks without suppressing unrelated statuses", async () => {
  const errorStart=browserErrors.length,marker='browser-025-cold-wave',fixture=controlStateFixture(marker);
  fixture.players.find(p=>p.id==='steevee').inventory.push({id:'cold-browser',name:'Cold Wave',type:'TOKEN',tokenDefinitionId:'cold-wave'});
  fixture.lingeringStatuses.push({id:'unrelated-ongoing',type:'test-ongoing',status:'active',isOngoingEffect:true,targetPlayerId:'gold',series:'Kanto',gym:1});
  const gameId=await navigateProduction(fixture,'BROWSER-025');await enableFixtureHost(gameId);
  const a=await declareBrowserToken('steevee','cold-browser','cold-wave',{targetPlayerId:'gold',choiceKind:'perks'});
  await finishBrowserResponses(a.id);await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');
  assert.equal(await evaluate("controlTokenEffects.playerSystemSuppressed(state,'gold','perks')"),true);
  assert.equal(await evaluate("controlTokenEffects.playerSystemSuppressed(state,'red','perks')"),false);
  assert.equal(await evaluate("controlTokenEffects.statusSuppressedByColdWave(state,state.lingeringStatuses.find(s=>s.id==='unrelated-ongoing'),controlTokenEffectOptions())"),false);
  assert.equal(await evaluate("(()=>{const copy=structuredClone(state);controlTokenEffects.expireColdWaveAtGymEnd(copy,{...controlTokenEffectOptions(),phase:'end'});return controlTokenEffects.playerSystemSuppressed(copy,'gold','perks');})()"),false);
  await undoBrowserResolution(gameId);await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');
  assert.equal(await evaluate("controlTokenEffects.playerSystemSuppressed(state,'gold','perks')"),false);
  assert.equal(await evaluate("state.lingeringStatuses.find(s=>s.id==='unrelated-ongoing').status"),'active');
  assert.equal(await evaluate("state.players.find(p=>p.id==='steevee').inventory.filter(i=>i.id==='cold-browser').length"),1);
  assertNoNewBrowserErrors(errorStart);
});

test("[BROWSER-026] production Wicked Blow retains exact roster identity, draft references, history and undo", async () => {
 const errorStart=browserErrors.length,marker='browser-026-current',fixture=controlStateFixture(marker);
 fixture.teambuilder={activeBuildByPlayerId:{red:'red-build'},buildsByPlayerId:{red:[{id:'red-build',playerId:'red',series:'Kanto',gym:2,slots:[{pokemonRecordId:'red-garchomp',selectedBattleSpecies:'Garchomp',moves:['Earthquake'],ability:'Rough Skin'}]}]}};
 const gameId=await navigateProduction(fixture,'BROWSER-026');await enableFixtureHost(gameId);await seedCompletedBattleTargets(gameId,['red-garchomp']);
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json');
 const before=store.read(file),source=JSON.stringify(before.latestCompletedBattleTargets);
 const a=await declareBrowserToken('steevee','steevee-wicked-1','wicked-blow',{targetPokemonId:'red-garchomp',targetPlayerId:'red'});
 await finishBrowserResponses(a.id);await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');
 const changed=store.read(file),pokemon=changed.state.pokemonRecords.find(p=>p.id==='red-garchomp');
 assert.notEqual(pokemon.name,'Garchomp');assert.equal(pokemon.trainerId,'red');assert.equal(changed.state.pokemonRecords.length,before.state.pokemonRecords.length);
 assert.equal(changed.state.teambuilder.buildsByPlayerId.red[0].slots[0].pokemonRecordId,'red-garchomp');
 assert.equal(changed.state.teambuilder.buildsByPlayerId.red[0].slots[0].selectedBattleSpecies,pokemon.name);
 assert.equal(JSON.stringify(changed.latestCompletedBattleTargets),source,'completed Battle history is immutable');
 await undoBrowserResolution(gameId,a.id);await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');
 const restored=store.read(file);
 assert.equal(restored.state.pokemonRecords.find(p=>p.id==='red-garchomp').name,'Garchomp');
 assert.equal(restored.state.teambuilder.buildsByPlayerId.red[0].slots[0].selectedBattleSpecies,'Garchomp');
 assert.equal(restored.state.players.find(p=>p.id==='steevee').inventory.filter(i=>i.id==='steevee-wicked-1').length,1);
 assert.equal(JSON.stringify(restored.latestCompletedBattleTargets),source);
 assertNoNewBrowserErrors(errorStart);
});


test("[BROWSER-028] legacy Reroll and Class wheels reject connected mutations and Game Corner exclusions", async () => {
  const errorStart=browserErrors.length,fixture={...controlStateFixture('legacy-reroll-exclusion'),perkSystem:{}};
  fixture.randomPokemonSessions=[{id:'legacy',sourceType:'encounter',status:'pending',rerollable:true,playerId:'gold',resultDisplayName:'Abra'},{id:'corner',sourceType:'game-corner-token',status:'pending',rerollable:true,playerId:'gold',resultDisplayName:'Abra'}];
  await navigateProduction(fixture,'legacy-reroll-exclusion');
  const result=await evaluate(`(async()=>{
    const before=JSON.stringify({players:state.players,sessions:state.randomPokemonSessions,wheels:state.wheelSessions});
    const messages=[];window.alert=message=>messages.push(message);
    await rerollRandomPokemonSession('corner');
    if(!messages.some(m=>m.includes('Game Corner results cannot')))throw Error('Game Corner exclusion missing');
    await rerollRandomPokemonSession('legacy');
    const targets=pendingRerollTargets();
    const spun=completeTrainerClassWheelSpin({wheelId:'trainerClassWheel',status:'review'},{});
    const started=startTrainerClassWheelActivation(state.players[0],{}, {},state.players[1]);
    return {same:before===JSON.stringify({players:state.players,sessions:state.randomPokemonSessions,wheels:state.wheelSessions}),targets:targets.length,spun,started};
  })()`);
  assert.deepEqual(result,{same:true,targets:0,spun:false,started:false});
  assertNoNewBrowserErrors(errorStart);
});

test("[BROWSER-029] production Honey copies current encounter form without development and undoes exactly", async () => {
 const errorStart=browserErrors.length,marker='browser-029-current';
 const fixture={...controlStateFixture(marker),...require('./route-encounter-test-fixture').fixture().state,marker};
 fixture.players.forEach(p=>{p.siteUserId='';p.balance=5000;});fixture.activePlayerId='a';
 const target=fixture.pokemonRecords.find(p=>p.id==='b');Object.assign(target,{name:'Gardevoir',currentSpecies:'Gardevoir',baseSpecies:'Ralts'});
 const gameId=await navigateProduction(fixture,'BROWSER-029');
 // Normalize this intentionally minimal completed-acquisition fixture before
 // linking the account. No gameplay command has run at this setup boundary.
 const fixtureStore=require('../game-record-store').createStore(),fixturePath=path.join(server.dataDir,'games',gameId+'.json'),seeded=fixtureStore.read(fixturePath);
 seeded.state=await evaluate('createPersistableStateSnapshot(state)');fixtureStore.write(fixturePath,seeded);
 await enableFixtureHost(gameId);await evaluate("state.activePlayerId='a'");
 const before=await evaluate("JSON.stringify(state.pokemonRecords.find(p=>p.id==='b'))");
 const result=await evaluate("useRouteEncounterToken('honey','honey','b','')");
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');
 const copy=await evaluate("state.pokemonRecords.find(p=>p.honeySource?.pokemonId==='b')");assert.ok(copy);assert.notEqual(copy.id,'b');assert.equal(copy.name,'Gardevoir');assert.equal(copy.trainerId,'a');assert.equal(copy.effectBuffs.length,0);
 assert.equal(await evaluate("JSON.stringify(state.pokemonRecords.find(p=>p.id==='b'))"),before);
 assert.equal(await evaluate("state.players.find(p=>p.id==='a').inventory.some(i=>i.id==='honey')"),false);
 const game=require('../game-record-store').createStore().read(path.join(server.dataDir,'games',gameId+'.json'));
 const decision=game.undoFoundation.decisions.at(-1);assert.ok(decision);await evaluate('sendUndoCommand("undo",'+JSON.stringify(decision.id)+')');
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');
 assert.equal(await evaluate('state.pokemonRecords.some(p=>p.id==='+JSON.stringify(copy.id)+')'),false);
 assert.equal(await evaluate("state.players.find(p=>p.id==='a').inventory.filter(i=>i.id==='honey').length"),1);
 assert.equal(await evaluate("JSON.stringify(state.pokemonRecords.find(p=>p.id==='b'))"),before);
 assertNoNewBrowserErrors(errorStart);
});

test('[REF-B2-TRADE] production offer, recipient acceptance, reload and duplicate-safe resources', async()=>{
 const errorStart=browserErrors.length, marker='b2-trade-production',fixture={...controlStateFixture(marker),perkSystem:{}};


 fixture.players.find(p=>p.id==='steevee').balance=10000;
 const gameId=await navigateProduction(fixture,'REF-B2-TRADE');
 const usersPath=path.join(server.dataDir,'users.json');
 const users=JSON.parse(fs.readFileSync(usersPath,'utf8'));
 users.users.push({id:'trade-host',loginId:'trade-host',displayName:'Trade Host',role:'admin',gameIds:[gameId],passwordSalt:'salt',passwordHash:require('node:crypto').createHash('sha256').update('salt:password').digest('hex')});
 fs.writeFileSync(usersPath,JSON.stringify(users));
 const gamePath=path.join(server.dataDir,'games',gameId+'.json'),game=JSON.parse(fs.readFileSync(gamePath,'utf8'));
 game.members=[{userId:'trade-host',role:'owner'}];game.state.testingTools={...game.state.testingTools,freeMode:true};
 fs.writeFileSync(gamePath,JSON.stringify(game));
 await evaluate('fetch("/api/users/login",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({loginId:"trade-host",password:"password"})}).then(r=>r.json())');
 await evaluate('loadSiteShellData()');await evaluate('loadBackendState({renderAfter:false})');
 assert.equal(await evaluate('connectedUndoRoom()'),true);

 await evaluate('saveState({immediate:true,immediateBackend:true})');
 const before=await evaluate('state.players.find(p=>p.id==="gold").balance');
 await evaluate(`state.activePlayerId='steevee';state.liveRefereeSelectedPlayerId='steevee';liveRefereeQaSeat='steevee';state.liveRefereeCollapsed=false;liveRefereeSetScreen('deal');`);
 await waitUntil(`!!els.liveRefereePanel.querySelector('[data-live-transaction-field="fromPlayerId"]')`);
 assert.equal(await evaluate(`els.liveRefereePanel.querySelector('[data-live-transaction-field="fromPlayerId"]').value`),'steevee');
 await evaluate(`(()=>{const form=els.liveRefereePanel.querySelector('[data-live-transaction-form]');form.querySelector('[data-live-transaction-field="toPlayerId"]').value='gold';form.querySelector('[data-live-transaction-field="moneyAmount"]').value='200';form.querySelector('[data-trade-filter="token"]').click();const search=form.querySelector('[data-trade-search]');search.value='Incinerate';search.dispatchEvent(new Event('input',{bubbles:true}));form.querySelector('[value="steevee-incinerate-1"]').click();})()`);
 const requestedId=await evaluate(`(()=>{const side=els.liveRefereePanel.querySelector('[data-trade-side="requested"]');side.querySelector('[data-trade-filter="token"]').click();const input=side.querySelector('[data-live-transaction-resource="token"]');input.click();side.querySelector('input[type="number"]').value='25';side.querySelector('input[type="number"]').dispatchEvent(new Event('input',{bubbles:true}));return input.value;})()`);
 assert.match(await evaluate(`els.liveRefereePanel.querySelector('[data-trade-selection-summary]').innerText`),/Request: 1 selected/);
 assert.doesNotMatch(await evaluate('els.liveRefereePanel.innerText'),/steevee-incinerate-1/);
 await evaluate(`(()=>{const form=els.liveRefereePanel.querySelector('[data-live-transaction-form]');form.querySelector('[data-trade-filter="pokemon"]').click();form.querySelector('[data-trade-filter="token"]').click();})()`);
 assert.equal(await evaluate(`els.liveRefereePanel.querySelector('[value="steevee-incinerate-1"]').checked`),true);
 assert.equal(await evaluate(`[...els.liveRefereePanel.querySelector('[data-live-transaction-field="toPlayerId"]').options].some(o=>o.value==='steevee')`),false);
 await evaluate(`els.liveRefereePanel.style.width='380px';els.liveRefereePanel.style.height='500px';els.liveRefereePanel.querySelector('.live-referee-scroll-content').scrollTop=9999`);
 assert.equal(await evaluate(`(()=>{const p=els.liveRefereePanel.getBoundingClientRect(),b=els.liveRefereePanel.querySelector('[data-live-transaction-submit]').getBoundingClientRect();return b.top>=p.top&&b.bottom<=p.bottom&&b.right<=p.right;})()`),true);
 const narrowTrade=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(os.tmpdir(),'rival-trade-narrow.png'),Buffer.from(narrowTrade.data,'base64'));
 await evaluate(`els.liveRefereePanel.style.width='900px';els.liveRefereePanel.style.height='640px';els.liveRefereePanel.querySelector('.live-referee-scroll-content').scrollTop=170`);
 const tradeImage=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(os.tmpdir(),'rival-trade-compose.png'),Buffer.from(tradeImage.data,'base64'));
 await evaluate(`els.liveRefereePanel.querySelector('[data-live-transaction-submit]').click()`);
 await waitUntil(`state.transactions.some(t=>t.status==='pendingAcceptance'&&t.fromPlayerId==='steevee')`);
 let offered=await evaluate(`state.transactions.find(t=>t.status==='pendingAcceptance'&&t.fromPlayerId==='steevee')`);
 assert.equal(offered?.status,'pendingAcceptance',JSON.stringify(browserErrors.slice(errorStart)));
 await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation()');
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');
 await evaluate('state.activePlayerId="gold";state.liveRefereeSelectedPlayerId="gold"');
 await evaluate(`liveRefereeQaSeat='gold';state.liveRefereeCollapsed=false;liveRefereeSetScreen('deal');`);
 assert.match(await evaluate('els.liveRefereePanel.innerText'),/Incinerate/);
 const originalOfferId=offered.id;
 await evaluate(`els.liveRefereePanel.querySelector('[data-live-trade-counter]').click()`);
 assert.equal(await evaluate(`els.liveRefereePanel.querySelector('[data-trade-side="offered"] input[type="number"]').value`),'25');
 assert.equal(await evaluate(`els.liveRefereePanel.querySelector('[data-trade-side="requested"] input[type="number"]').value`),'200');
 assert.match(await evaluate('els.liveRefereePanel.innerText'),/Previous offer/);
 await evaluate(`els.liveRefereePanel.querySelector('[data-trade-side="offered"] input[type="number"]').value='50';els.liveRefereePanel.querySelector('[data-live-transaction-submit]').click()`);
 await waitUntil(`state.transactions.some(t=>t.counterOf===${JSON.stringify(originalOfferId)})`);
 await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation()');
 offered=await evaluate(`state.transactions.find(t=>t.counterOf===${JSON.stringify(originalOfferId)})`);
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');
 await evaluate(`state.activePlayerId='steevee';state.liveRefereeSelectedPlayerId='steevee';liveRefereeQaSeat='steevee';state.liveRefereeCollapsed=false;liveRefereeSetScreen('deal')`);
 assert.equal(await evaluate(`state.transactions.find(t=>t.id===${JSON.stringify(originalOfferId)}).status`),'countered');

 const reviewImage=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(os.tmpdir(),'rival-trade-review.png'),Buffer.from(reviewImage.data,'base64'));
 await evaluate(`els.liveRefereePanel.querySelector('[data-live-transaction-accept]').click()`);
 await waitUntil(`state.transactions.find(t=>t.id===${JSON.stringify(offered.id)})?.status==='completed'`);
 const accepted=await evaluate(`state.transactions.find(t=>t.id===${JSON.stringify(offered.id)})`);
 assert.equal(accepted?.status,'completed',JSON.stringify(browserErrors.slice(errorStart)));
 await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation()');
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');
 await evaluate('saveState({immediate:true,immediateBackend:true})');
 assert.equal(await evaluate('backendStateSaveIsDirty()'),false,await evaluate('backendSync.saveError'));
 const saved=await loadGame(server.baseUrl,gameId);
 assert.equal(saved.state.players.find(p=>p.id==='gold').balance,before+150);
 assert.equal(saved.state.players.find(p=>p.id==='gold').inventory.filter(i=>i.id==='steevee-incinerate-1').length,1);
 assert.equal(saved.state.moneyLedger.filter(l=>l.transactionId===offered.id).length,4);
 assert.equal(saved.state.players.find(p=>p.id==='steevee').inventory.filter(i=>i.id===requestedId).length,1);
 const stored=JSON.parse(fs.readFileSync(gamePath,'utf8')),decision=stored.undoFoundation.decisions.at(-1);
 const undoBody={command:'undo',decisionId:decision.id,requestId:'browser-undo',expectedVersion:stored.version};
 const undoResult=await evaluate('fetch("/api/games/'+gameId+'/undo",{method:"POST",headers:{"content-type":"application/json"},body:'+JSON.stringify(JSON.stringify(undoBody))+'}).then(async r=>({status:r.status,body:await r.json()}))');
 assert.equal(undoResult.status,200,JSON.stringify(undoResult.body));
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');
 assert.equal(await evaluate('state.players.find(p=>p.id==="gold").balance'),before);

 await evaluate(`liveRefereeQaSeat='steevee';state.liveRefereeCollapsed=false;liveRefereeSetScreen('deal');els.liveRefereePanel.querySelector('[data-live-transaction-decline]').click();`);
 await waitUntil(`state.transactions.find(t=>t.id===${JSON.stringify(offered.id)})?.status==='declined'`);
 await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation()');
 assert.equal(await evaluate('state.players.find(p=>p.id==="gold").balance'),before);
 assertNoNewBrowserErrors(errorStart);
});

for (const tokenId of ['embargo', 'cold-wave', 'payday', 'rebrand']) test(`[REF-B2-TRAINER] ${tokenId} is server-owned from confirmation through reload`, async () => {
  const errorStart = browserErrors.length, marker = 'b75-trainer-' + tokenId;
  const fixture = {...controlStateFixture(marker), perkSystem:{}};
  fixture.players.find(p=>p.id==='steevee').trainerClass='Sage';
  fixture.players.find(p=>p.id==='gold').trainerClass='Youngster';
  fixture.players.find(p=>p.id==='steevee').inventory.push({id:'trainer-token',type:'TOKEN',name:tokenId,tokenDefinitionId:tokenId});
  const gameId=await navigateProduction(fixture,marker);await enableFixtureHost(gameId);
  await evaluate("state.activePlayerId='steevee';liveRefereeQaSeat='steevee';state.liveRefereeSelectedPlayerId='steevee'");
  const draft={targetPlayerId:tokenId==='payday'?'steevee':'gold',...(tokenId==='cold-wave'?{choiceKind:'class'}:{})};
  const root=await declareBrowserToken('steevee','trainer-token',tokenId,draft);
  await finishBrowserResponses(root.id);await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');
  assert.equal(await evaluate('state.interactionEvents.find(e=>e.id==='+JSON.stringify(root.id)+').status'),'resolved');
  assert.equal(await evaluate("state.players.find(p=>p.id==='steevee').inventory.some(i=>i.id==='trainer-token')"),false);
  if(tokenId==='rebrand') {
    await evaluate("state.activePlayerId='steevee';liveRefereeQaSeat='steevee';state.liveRefereeCollapsed=false;render()");
    await waitUntil('Boolean(document.querySelector("[data-rebrand-command=roll]"))');
    await evaluate('document.querySelector("[data-rebrand-command=roll]").click()');
    await waitUntil('Boolean(document.querySelector("[data-rebrand-command=lock]"))');
    const rolled=await evaluate('state.classAcquisitions.at(-1).rolls.at(-1).result');
    await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');
    assert.equal(await evaluate('state.classAcquisitions.at(-1).rolls.at(-1).result'),rolled);
    await evaluate("state.activePlayerId='steevee';liveRefereeQaSeat='steevee';state.liveRefereeCollapsed=false;render()");
    await waitUntil('Boolean(document.querySelector("[data-rebrand-command=lock]"))');
    await evaluate('document.querySelector("[data-rebrand-command=lock]").click()');
    await waitUntil('state.classAcquisitions.at(-1).status==="completed"');
    await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');
    assert.equal(await evaluate("state.players.find(p=>p.id==='gold').trainerClass"),rolled);
    const decision=await evaluate("state.log.find(e=>e.type==='rebrand-lock'&&!e.undone).id");
    await evaluate('sendUndoCommand("undo",'+JSON.stringify(decision)+')');
    await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');
    assert.equal(await evaluate("state.players.find(p=>p.id==='gold').trainerClass"),'Youngster');
  } else {
    const statuses=await evaluate('state.lingeringStatuses');
    const statusType=tokenId==='cold-wave'?'cold-wave-suppression':tokenId;
    assert.ok(statuses.some(s=>s.type===statusType&&s.status==='active'),JSON.stringify(statuses));
    await undoBrowserResolution(gameId,root.id);await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');
    assert.equal(await evaluate("state.players.find(p=>p.id==='steevee').inventory.filter(i=>i.id==='trainer-token').length"),1);
    assert.equal(await evaluate('state.lingeringStatuses.some(s=>s.type==='+JSON.stringify(statusType)+'&&s.status==="active")'),false);
  }
  assertNoNewBrowserErrors(errorStart);
});

test('[REF-B2-TAUNT] production owner handoff survives reload and completes normal Token use', async()=>{
 const errorStart=browserErrors.length,marker='b2-taunt-production',fixture={...controlStateFixture(marker),perkSystem:{}};
 fixture.currentPhase='shop';fixture.phaseState={'Kanto:G1':{currentPhase:'shop',flowState:'shopping'}};
 fixture.players.find(p=>p.id==='steevee').inventory.push({id:'taunt-production',type:'TOKEN',name:'Taunt',tokenDefinitionId:'taunt'});
 fixture.players.find(p=>p.id==='gold').inventory.push({id:'forced-production',type:'TOKEN',name:'Rare Candy',tokenDefinitionId:'rare-candy'});
 const gameId=await navigateProduction(fixture,'REF-TAUNT');
 await evaluate('saveState({immediate:true,immediateBackend:true})');
 await evaluate("state.activePlayerId='steevee';state.liveRefereeSelectedPlayerId='steevee';pickLiveRefereeEffect({dataset:{liveRefereeEffectPick:'Taunt'}})");
 assert.equal(await evaluate('currentProvisionalDeclaration()?.payload?.effectContractId'),'taunt');
 await evaluate("state.liveRefereeEffectDraft={...state.liveRefereeEffectDraft,targetPlayerId:'gold',inventoryRecordId:'forced-production'}");
 const picker=await evaluate("liveRefereeEffectUseScreenMarkup(getCurrentLivePrompt(),'steevee')");
 assert.match(picker,/data-live-referee-effect-field="inventoryRecordId"/);
 const root=await evaluate('confirmProvisionalDeclaration()');
 async function resolve(id){return evaluate(`(async()=>{for(let i=0;i<6;i++){const a=state.interactionEvents.find(a=>a.id===${JSON.stringify(id)}),p=currentInteractionPromptPriority(a,currentInteractionPromptStep(a),state);if(p.complete)return handleLiveTableResolve(a.id);await handleLiveTablePass(a.id,p.currentPriorityPlayerId);}throw Error('priority');})()`);}
 await resolve(root.id);
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');
 assert.equal(await evaluate('currentProvisionalDeclaration()?.payload?.tauntParentId'),root.id);
 assert.equal(await evaluate('currentProvisionalDeclaration()?.actorPlayerId'),'gold');
 await evaluate("state.activePlayerId='gold';state.liveRefereeSelectedPlayerId='gold';state.liveRefereeSelectedEffectName='Rare Candy'");
 const target=await evaluate("state.pokemonRecords.find(p=>p.trainerId==='gold' && (p.rosterType||'Active')==='Active')?.id");
 assert.ok(target,'fixture requires a gold-owned Active Pokemon');
 await evaluate(`state.liveRefereeEffectDraft={...state.liveRefereeEffectDraft,targetPokemonId:${JSON.stringify(target)}}`);
 const child=await evaluate('confirmProvisionalDeclaration()');assert.equal(child.payload.serverRefereeOwned,true);
 await resolve(child.id);await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');
 const saved=await loadGame(server.baseUrl,gameId);
 assert.equal(saved.state.players.flatMap(p=>p.inventory).some(i=>i.id==='forced-production'),false);
 assert.equal(saved.state.interactionEvents.find(e=>e.id===child.id).status,'resolved');
 assert.equal(await evaluate('currentProvisionalDeclaration()'),null);
 assertNoNewBrowserErrors(errorStart);
});

for(const lcFloor of [false,true])test(`[REF-B3-WICKED${lcFloor?"-LC-FLOOR":""}] production selection, server removal, refresh and undo`, async () => {
  const errorStart = browserErrors.length, marker = "browser-022-wicked-blow"+(lcFloor?"-lc":"");
  const fixture = { ...controlStateFixture(marker), perkSystem: {} };
  fixture.players.find(player => player.id === "gold").inventory.push({ id: "wicked-browser", name: "Wicked Blow", type: "TOKEN", tokenDefinitionId: "wicked-blow" });
  const target = fixture.pokemonRecords.find(pokemon => pokemon.id === "red-garchomp");
  target.effectBuffs = [{ id: "wicked-level", type: "levelBonus", amount: 3, label: "+3 Levels", status: "active", clearable: true }];
  target.buffs = ["+3 Levels", "Native Ribbon"]; target.name=lcFloor?"Eevee":"Sylveon";target.currentSpecies=target.name;target.seriesEvolutionLockSpeciesId="";target.seriesEvolutionLockSpeciesName="";
  const gameId = await navigateProduction(fixture, marker);
  const usersPath = path.join(server.dataDir, "users.json"), users = JSON.parse(fs.readFileSync(usersPath, "utf8"));
  users.users.push({ id: "wicked-host", loginId: "wicked-host", displayName: "Smog Host", role: "admin", gameIds: [gameId],
    passwordSalt: "salt", passwordHash: require("node:crypto").createHash("sha256").update("salt:password").digest("hex") });
  fs.writeFileSync(usersPath, JSON.stringify(users));
  const gamePath = path.join(server.dataDir, "games", `${gameId}.json`), seeded = JSON.parse(fs.readFileSync(gamePath, "utf8"));
  seeded.members = [{ userId: "wicked-host", role: "owner" }];
  seeded.state.testingTools = { ...seeded.state.testingTools, freeMode: true };
  seeded.state.gym=2;seeded.state.currentPhase='action';seeded.state.phaseState ||= {};seeded.state.phaseState['Kanto:G2']={currentPhase:'action'};
  seeded.state.phaseState['Kanto:G1']={currentPhase:'shop'};
  const brought=['red','gold'].map(playerId=>({playerId,pokemonIds:Array.from({length:6},(_,i)=>i===0&&playerId==='red'?'red-garchomp':playerId+'-prior-'+i)}));
  seeded.battlePreparationReceipts=[{requestId:'wicked-history',gymId:'Kanto:G1',broughtPokemonByPlayer:brought}];
  seeded.state.battleRecords=[{id:'prior-battle',series:'Kanto',gym:1,player1Id:'red',player2Id:'gold',winnerId:'gold',
    player1Pokemon:brought[0].pokemonIds.map(pokemonId=>({pokemonId})),player2Pokemon:brought[1].pokemonIds.map(pokemonId=>({pokemonId}))}];
  seeded.latestCompletedBattleTargets=require('../completed-battle-targets.js').completionCandidate(seeded,'Kanto',1).source;
  fs.writeFileSync(gamePath, JSON.stringify(seeded));
  await evaluate('fetch("/api/users/login",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({loginId:"wicked-host",password:"password"})}).then(r=>r.json())');
  await evaluate('loadSiteShellData()');
  await evaluate('loadBackendState({renderAfter:false})');
  await evaluate('saveState({ immediate: true, immediateBackend: true })');
  await evaluate("claimProvisionalEffect({playerId:'gold', inventoryRecordId:'wicked-browser', effectContractId:'wicked-blow'})");
  await evaluate("state.liveRefereeEffectDraft = {...state.liveRefereeEffectDraft, targetPokemonId:'red-garchomp', targetPlayerId:'red'}");
  const activity = await evaluate("confirmProvisionalDeclaration()");
  assert.equal(activity.payload.serverRefereeOwned, true);
  await reloadProduction(marker);
  await evaluate('loadBackendState({ renderAfter: false })');
  const result = await evaluate(`(async () => {
    for (let i = 0; i < 8; i++) {
      const activity = state.interactionEvents.find(entry => entry.id === ${JSON.stringify(activity.id)});
      const priority = currentInteractionPromptPriority(activity, currentInteractionPromptStep(activity), state);
      if (priority.complete) return true;
      await handleLiveTablePass(activity.id, priority.currentPriorityPlayerId);
    }
    throw new Error('Wicked Blow priority did not complete');
  })()`);
  await evaluate('state.liveRefereeCollapsed=false;renderLiveRefereePanel()');
  assert.equal(await evaluate('Boolean(document.querySelector("[data-wicked-owner-choice]"))'), false);
  // Final passes resolve automatically; do not race a second manual resolve.
  await waitUntil(`state.interactionEvents.find(entry => entry.id === ${JSON.stringify(activity.id)})?.status === 'resolved' && !refereeAutoFlight`);
  await reloadProduction(marker);
  await evaluate('loadBackendState({renderAfter:false})');
  if(!lcFloor)assert.notEqual(await evaluate("findPokemonRecord('red-garchomp').name"),'Sylveon');
  const ceilings=await evaluate("state.lingeringStatuses.filter(s=>s.type==='evolutionary-ceiling')");assert.equal(ceilings.length,lcFloor?0:1);
  assert.ok(ceilings.every(s=>s.sourceEffectId===activity.id&&s.maximumEvolutionTier&&s.status==='active'));
  if(lcFloor)assert.equal(ceilings.length,0,"Unevolved Eevee creates no ceiling");
  assert.equal(Boolean(await evaluate("window.SagaTeamFormRules.evolutionCeilingReason(state,findPokemonRecord('red-garchomp'),'Master Elite')")),!lcFloor);
  const stored = JSON.parse(fs.readFileSync(gamePath, "utf8"));
  assert.equal(stored.state.interactionEvents.find(entry => entry.id === activity.id).status, 'resolved');
  const decision = stored.undoFoundation.decisions.findLast(entry => entry.kind === "referee-resolution" || entry.id.startsWith("referee-resolution-log:"));
  assert.ok(decision, "Server resolution must expose an undo decision");
  await evaluate(`sendUndoCommand('undo-referee-use', ${JSON.stringify(decision.id)})`);
  await reloadProduction(marker);
  await evaluate('loadBackendState({renderAfter:false})');
  assert.equal(await evaluate("findPokemonRecord('red-garchomp').effectBuffs.find(b => b.id === 'wicked-level').status"), "active");
  assert.equal(await evaluate("state.players.find(p=>p.id==='gold').inventory.filter(i=>i.id==='wicked-browser').length"), 1);
  assert.equal(await evaluate("findPokemonRecord('red-garchomp').trainerId"), "red");
  assert.equal(await evaluate("state.lingeringStatuses.filter(s=>s.type==='evolutionary-ceiling').length"),0);
  assertNoNewBrowserErrors(errorStart);
});

test("[REF-B3-SURGING] production selection, server removal, refresh and undo", async () => {
  const errorStart = browserErrors.length, marker = "browser-023-surging-strikes";
  const fixture = { ...controlStateFixture(marker), perkSystem: {} };
  fixture.players.find(player => player.id === "gold").inventory.push({ id: "surging-browser", name: "Surging Strikes", type: "TOKEN", tokenDefinitionId: "surging-strikes" });
  const target = fixture.pokemonRecords.find(pokemon => pokemon.id === "red-garchomp");
  target.effectBuffs = [{ id: "wicked-level", type: "levelBonus", amount: 3, label: "+3 Levels", status: "active", clearable: true }];
  target.buffs = ["+3 Levels", "Native Ribbon"]; target.name="Sylveon";target.currentSpecies="Sylveon";target.seriesEvolutionLockSpeciesId="";target.seriesEvolutionLockSpeciesName="";
  fixture.pokemonRecords.push({id:'surging-second',name:'Charizard',currentSpecies:'Charizard',trainerId:'gold',status:'Active',rosterType:'Active'});
  const gameId = await navigateProduction(fixture, marker);
  const usersPath = path.join(server.dataDir, "users.json"), users = JSON.parse(fs.readFileSync(usersPath, "utf8"));
  users.users.push({ id: "surging-host", loginId: "surging-host", displayName: "Smog Host", role: "admin", gameIds: [gameId],
    passwordSalt: "salt", passwordHash: require("node:crypto").createHash("sha256").update("salt:password").digest("hex") });
  fs.writeFileSync(usersPath, JSON.stringify(users));
  const gamePath = path.join(server.dataDir, "games", `${gameId}.json`), seeded = JSON.parse(fs.readFileSync(gamePath, "utf8"));
  seeded.members = [{ userId: "surging-host", role: "owner" }];
  seeded.state.testingTools = { ...seeded.state.testingTools, freeMode: true };
  seeded.state.gym=2;seeded.state.currentPhase='action';seeded.state.phaseState ||= {};seeded.state.phaseState['Kanto:G2']={currentPhase:'action'};
  seeded.state.phaseState['Kanto:G1']={currentPhase:'shop'};
  const brought=['red','gold'].map(playerId=>({playerId,pokemonIds:Array.from({length:6},(_,i)=>i===0?(playerId==='red'?'red-garchomp':'surging-second'):playerId+'-prior-'+i)}));
  seeded.battlePreparationReceipts=[{requestId:'surging-history',gymId:'Kanto:G1',broughtPokemonByPlayer:brought}];
  seeded.state.battleRecords=[{id:'prior-battle',series:'Kanto',gym:1,player1Id:'red',player2Id:'gold',winnerId:'gold',
    player1Pokemon:brought[0].pokemonIds.map(pokemonId=>({pokemonId})),player2Pokemon:brought[1].pokemonIds.map(pokemonId=>({pokemonId}))}];
  seeded.latestCompletedBattleTargets=require('../completed-battle-targets.js').completionCandidate(seeded,'Kanto',1).source;
  fs.writeFileSync(gamePath, JSON.stringify(seeded));
  await evaluate('fetch("/api/users/login",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({loginId:"surging-host",password:"password"})}).then(r=>r.json())');
  await evaluate('loadSiteShellData()');
  await evaluate('loadBackendState({renderAfter:false})');
  await evaluate('saveState({ immediate: true, immediateBackend: true })');
  await evaluate("claimProvisionalEffect({playerId:'gold', inventoryRecordId:'surging-browser', effectContractId:'surging-strikes'})");
  assert.equal(await evaluate(`(() => {
    const declaration = currentProvisionalDeclaration(state), before = JSON.stringify(declaration);
    normalizeInteractionActivity(declaration, state);
    currentInteractionPromptStep(declaration);
    currentInteractionPromptPriority(declaration);
    syncInteractionSituation(declaration);
    return JSON.stringify(declaration) === before;
  })()`), true, 'rendering a provisional choice must not alter server-owned declaration fields');
  await evaluate('state.liveRefereeCollapsed=false;renderLiveRefereePanel()');
  await waitUntil('Boolean(document.querySelector("[data-surging-trainer]"))');
  await evaluate(`document.querySelector('[data-surging-trainer="red"]').click()`);
  await evaluate(`document.querySelector('[data-surging-toggle="red-garchomp"]').click()`);
  await evaluate('persistProvisionalDeclarationDraft({immediate:true})');
  await evaluate(`document.querySelector('[data-surging-trainer="gold"]').click()`);
  await waitUntil(`Boolean(document.querySelector('[data-surging-toggle="surging-second"]'))`);
  await evaluate(`document.querySelector('[data-surging-toggle="surging-second"]').click()`);
  await evaluate('persistProvisionalDeclarationDraft({immediate:true})');
  await waitUntil('document.querySelectorAll("[data-surging-selected]").length === 2');
  assert.equal(await evaluate('document.querySelector(".surging-target-screen").innerText.includes("surging-second")'),false);
  await evaluate('document.querySelectorAll("[data-dismiss-activity-toast]").forEach(button=>button.click())');
  assert.equal(await evaluate('getComputedStyle(document.querySelector(".surging-target-grid")).gridTemplateColumns.split(" ").length'),4);
  await evaluate('document.querySelector(".surging-target-screen .live-referee-menu-form").scrollTop=10000');
  fs.writeFileSync(path.join(os.tmpdir(),'rival-surging-picker.png'),Buffer.from((await cdp.send('Page.captureScreenshot',{format:'png'})).data,'base64'));
  await cdp.send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:false});
  assert.equal(await evaluate('getComputedStyle(document.querySelector(".surging-target-grid")).gridTemplateColumns.split(" ").length'),2);
  assert.equal(await evaluate('(()=>{const grid=document.querySelector(".surging-target-grid");return grid.scrollWidth<=grid.clientWidth+1;})()'),true);
  await evaluate('document.querySelector(".surging-target-screen .live-referee-menu-form").scrollTop=10000');
  fs.writeFileSync(path.join(os.tmpdir(),'rival-surging-picker-mobile.png'),Buffer.from((await cdp.send('Page.captureScreenshot',{format:'png'})).data,'base64'));
  await cdp.send('Emulation.clearDeviceMetricsOverride');
  const confirmation = await evaluate(`(async()=>{const messages=[],old=window.alert;window.alert=m=>messages.push(m);try{return {activity:await recordLiveRefereeEffectFromForm(document.querySelector(".surging-target-screen")),messages};}finally{window.alert=old;}})()`);
  if (!confirmation.activity) {
    const remote = (await loadGame(server.baseUrl, gameId)).state;
    const local = await evaluate('createPersistableStateSnapshot(state)');
    assert.fail(JSON.stringify({ messages: confirmation.messages, remote: remote.interactionEvents, local: local.interactionEvents }));
  }
  const activity = confirmation.activity;
  assert.equal(activity.payload.serverRefereeOwned, true);
  await reloadProduction(marker);
  await evaluate('loadBackendState({ renderAfter: false })');
  const result = await evaluate(`(async () => {
    for (let i = 0; i < 8; i++) {
      const activity = state.interactionEvents.find(entry => entry.id === ${JSON.stringify(activity.id)});
      const priority = currentInteractionPromptPriority(activity, currentInteractionPromptStep(activity), state);
      if (priority.complete) return true;
      await handleLiveTablePass(activity.id, priority.currentPriorityPlayerId);
    }
    throw new Error('Surging Strikes priority did not complete');
  })()`);
  await evaluate('state.liveRefereeCollapsed=false;renderLiveRefereePanel()');
  assert.equal(await evaluate('Boolean(document.querySelector("[data-wicked-owner-choice]"))'), false);
  await waitUntil(`state.interactionEvents.find(e=>e.id===${JSON.stringify(activity.id)}).status==='resolved'`);
  assert.equal(await evaluate(`state.interactionEvents.find(e=>e.id===${JSON.stringify(activity.id)}).resolution`),'resolved');
  await reloadProduction(marker);
  await evaluate('loadBackendState({renderAfter:false})');
  assert.notEqual(await evaluate("findPokemonRecord('red-garchomp').name"),'Sylveon');
  const ceilings=await evaluate("state.lingeringStatuses.filter(s=>s.type==='evolutionary-ceiling')");assert.equal(ceilings.length,2);
  assert.ok(ceilings.every(s=>s.sourceEffectId===activity.id&&s.maximumEvolutionTier&&s.status==='active'));
  assert.ok(await evaluate("window.SagaTeamFormRules.evolutionCeilingReason(state,findPokemonRecord('red-garchomp'),'Master Elite')"));
  const stored = JSON.parse(fs.readFileSync(gamePath, "utf8"));
  const decision = stored.undoFoundation.decisions.findLast(entry => entry.kind === "referee-resolution" || entry.id.startsWith("referee-resolution-log:"));
  assert.ok(decision, "Server resolution must expose an undo decision");
  await evaluate(`sendUndoCommand('undo-referee-use', ${JSON.stringify(decision.id)})`);
  await reloadProduction(marker);
  await evaluate('loadBackendState({renderAfter:false})');
  assert.equal(await evaluate("findPokemonRecord('red-garchomp').effectBuffs.find(b => b.id === 'wicked-level').status"), "active");
  assert.equal(await evaluate("state.players.find(p=>p.id==='gold').inventory.filter(i=>i.id==='surging-browser').length"), 1);
  assert.equal(await evaluate("findPokemonRecord('red-garchomp').trainerId"), "red");
  assert.equal(await evaluate("state.lingeringStatuses.filter(s=>s.type==='evolutionary-ceiling').length"),0);
  assertNoNewBrowserErrors(errorStart);
});

test("[REF-B4-ITEM-FILTER] item Curse targets and activation availability follow current species conflicts",async()=>{
 const marker='browser-item-curse-filter',fixture={...controlStateFixture(marker),perkSystem:{}};
 fixture.pokemonRecords=[{id:'legal',name:'Gible',trainerId:'gold',status:'Active',rosterType:'Active'},{id:'blocked',name:'Abra',trainerId:'red',status:'Active',rosterType:'Active'}];
 fixture.lingeringStatuses=[{id:'existing-item',type:'curse-toxic-orb',status:'active',series:'Kanto',gym:1,targetPokemonName:'Abra',applicationScope:'globalSpecies',payload:{forcedItem:'Toxic Orb'}}];
 await navigateProduction(fixture,marker);
 const result=await evaluate(`(()=>{
   const ids=['toxic-curse','iron-ball-curse','flame-curse'];
   const rows=ids.map(id=>{const metadata=tokenEffectMetadataByName(id),targets=liveRefereeStandardCurseActiveRosterTargets(id).flatMap(r=>r.targets);
     state.liveRefereeEffectDraft={tokenName:metadata.name,playerId:'gold',targetPokemonId:'blocked'};
     const html=liveRefereeStandardCurseTargetScreenMarkup({tokenName:metadata.name,metadata,actor:state.players.find(p=>p.id==='gold')});
     const holder=document.createElement('div');holder.innerHTML=html;
     return {id,usable:tokenRuntimeUsabilityCheck(metadata).ok,legal:targets.find(t=>t.pokemon.id==='legal')?.legality.ok,blocked:targets.find(t=>t.pokemon.id==='blocked')?.legality.ok,disabled:holder.querySelector('input[value="blocked"][data-standard-curse-target]')?.disabled};});
   const previous=structuredClone(state.lingeringStatuses);
   state.lingeringStatuses.push({...previous[0],id:'other-item',targetPokemonName:'Gible'});
   const unavailable=ids.map(id=>tokenRuntimeUsabilityCheck(tokenEffectMetadataByName(id)).ok);
   state.lingeringStatuses=previous;
   return {rows,unavailable};
 })()`);
 for(const row of result.rows){assert.equal(row.usable,true,JSON.stringify(row));assert.equal(row.legal,true);assert.equal(row.blocked,false);assert.equal(row.disabled,true);}
 assert.deepEqual(result.unavailable,[false,false,false]);
});



for(const [id,name,legacy] of [['toxic-curse','Toxic Orb','Toxic Curse'],['iron-ball-curse','Iron Ball','Iron Ball Curse'],['flame-curse','Flame Orb','Flame Curse']]) test('[REF-CURSE-OWNERSHIP] '+name+' accepts the Token without a held Item',async()=>{
 const marker='curse-ownership-'+id,fixture={...controlStateFixture(marker),perkSystem:{},currentPhase:'action',phaseState:{'Kanto:G1':{currentPhase:'action'}}};
 fixture.players[0].inventory=[{id:'exact-curse',type:'TOKEN',name:legacy,tokenDefinitionId:id}];
 await navigateProduction(fixture,marker);
 assert.equal(await evaluate('playerHasTokenForEffect(state.players[0],'+JSON.stringify(name)+',tokenEffectMetadataByName('+JSON.stringify(name)+'))'),true,'Confirmation recognizes legacy Token name');
 const result=await evaluate('controlTokenDraftLegality('+JSON.stringify({tokenName:name,actorPlayerId:'gold',targetPokemonId:'red-garchomp'})+')');
 assert.equal(result.ok,true,result.reason);
 await evaluate("window.claimRequests=[];window.claimDecodeCount=0;window.originalClaimFetch=backendFetch;window.originalCodecParse=SagaGameCodec.parse;SagaGameCodec.parse=(text)=>{window.claimDecodeCount++;return window.originalCodecParse(text);};backendFetch=async(url,options)=>{const response=await window.originalClaimFetch(url,options);const packet=await response.json();window.claimRequests.push({url:String(url),method:options?.method||'GET',encoding:response.headers.get('X-Saga-Encoding'),delta:!!packet.stateUpdate,full:!!packet.state});return response;}");
 const claimStarted=Date.now();
 await evaluate('claimProvisionalEffect('+JSON.stringify({playerId:'gold',inventoryRecordId:'exact-curse',effectContractId:id})+')');
 const claimStats=await evaluate("backendFetch=window.originalClaimFetch;SagaGameCodec.parse=window.originalCodecParse;({requests:window.claimRequests,decodes:window.claimDecodeCount})");
 assert.equal(claimStats.requests.filter(r=>r.method==='GET'&&r.url.endsWith('/state')).length,0,'Use does not prefetch full state');
 assert.equal(claimStats.requests.filter(r=>r.method==='POST'&&r.url.endsWith('/provisional-declarations')).length,1);
 assert.equal(claimStats.requests.find(r=>r.url.endsWith('/provisional-declarations')).encoding,'lossless-v1');
 assert.equal(claimStats.decodes,1,'Acknowledgement and UI share one decoded claim response');
 assert.equal(claimStats.requests[0].delta,true);assert.equal(claimStats.requests[0].full,false);
 console.log(name+' isolated Use: '+(Date.now()-claimStarted)+'ms');
 await evaluate('state.activePlayerId="gold";state.liveRefereeCollapsed=false;liveRefereeSetScreen("tokenTarget",'+JSON.stringify(name)+')');
 await evaluate("(()=>{const input=els.liveRefereePanel.querySelector('input[value=red-garchomp]');if(!input)throw Error('Missing Curse target '+els.liveRefereePanel.innerText);input.checked=true;input.dispatchEvent(new Event('change',{bubbles:true}));})()");
 await evaluate("window.confirmRequests=[];window.originalConfirmFetch=backendFetch;backendFetch=(url,options)=>{window.confirmRequests.push({url:String(url),method:options?.method||'GET'});return window.originalConfirmFetch(url,options);}");
 const started=Date.now();
 const confirmed=await evaluate("recordLiveRefereeEffectFromForm(els.liveRefereePanel.querySelector('[data-live-referee-effect-form]'))");
 const requests=await evaluate("backendFetch=window.originalConfirmFetch;window.confirmRequests");
 assert.equal(requests.filter(r=>r.url.endsWith('/confirm')).length,1);
 assert.equal(requests.filter(r=>r.url.endsWith('/draft')).length,0,'Confirmation does not resave the draft');
 assert.equal(requests.filter(r=>r.method==='GET'&&r.url.includes('/state')).length,0,'Confirmation does not refetch full state');
 console.log(name+' isolated confirmation: '+(Date.now()-started)+'ms');
 assert.ok(confirmed,'Confirm Curse succeeds with legacy Token and no Item');
 assert.equal(await evaluate("state.players[0].inventory.some(i=>i.id==='exact-curse')"),false);

});



test('[REF-RENDER-PERF] Referee navigation does not rebuild the page',async()=>{
 const marker='render-scope';await navigateProduction({...controlStateFixture(marker),perkSystem:{}},marker);
 const counts=await evaluate("(()=>{const original=render;let calls=0;render=()=>{calls++;};try{liveRefereeSetScreen('play');return calls;}finally{render=original;}})()");
 assert.equal(counts,0);
});


test('[REF-CACHE-LOSSLESS] synchronous cache preserves history, isolates undo and reads legacy JSON',async()=>{
 const marker='cache-lossless',id=await navigateProduction({...controlStateFixture(marker),perkSystem:{}},marker);
 const result=await evaluate("(()=>{const original=structuredClone(state),copy=structuredClone(state);copy.cacheProof={history:[{text:'history'.repeat(1000)}],undo:[{before:structuredClone(copy.players)}]};copy.routeUiState={transient:true};const before=JSON.stringify(copy);writeStoredState(copy);const raw=localStorage.getItem(STORAGE_KEY),decoded=SagaGameCodec.parse(raw);const result={encoded:JSON.parse(raw).storageFormat,history:decoded.cacheProof.history[0].text===copy.cacheProof.history[0].text,undo:JSON.stringify(decoded.cacheProof.undo)===JSON.stringify(copy.cacheProof.undo),inputUnchanged:JSON.stringify(copy)===before,noTransient:!decoded.routeUiState};decoded.players[0].name='mutated';result.independent=decoded.cacheProof.undo[0].before[0].name!==decoded.players[0].name;localStorage.setItem(STORAGE_KEY,JSON.stringify(original));result.legacy=loadState().players[0].id===original.players[0].id;writeStoredState(state);return result;})()");
 assert.deepEqual(result,{encoded:'rival-saga-lossless-v1',history:true,undo:true,inputUnchanged:true,noTransient:true,independent:true,legacy:true});
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');
 assert.equal(await evaluate('state.marker'),marker);
});



test('[REF-PERF-USE] large-history production Use measurement',{skip:!process.env.RIVAL_PERF_SOURCE},async()=>{
 const marker='large-history-use',source=require('../game-record-store').createStore().read(path.resolve(process.env.RIVAL_PERF_SOURCE));
 const fixture={...controlStateFixture(marker),perkSystem:{},currentPhase:'action',phaseState:{'Kanto:G1':{currentPhase:'action'}}};
 fixture.players[0].inventory=[{id:'perf-curse',type:'TOKEN',name:'Flame Orb',tokenDefinitionId:'flame-curse'}];
 fixture.interactionEvents=source.state.interactionEvents.filter(entry=>entry.status!=='open');fixture.log=source.state.log;
 const gameId=await navigateProduction(fixture,marker),file=path.join(server.dataDir,'games',gameId+'.json'),store=require('../game-record-store').createStore();
 const seeded=store.read(file);seeded.undoFoundation=source.undoFoundation;store.write(file,seeded);
 await evaluate("window.refPerf={};window.refPerfOriginals={};for(const name of ['normalizeState','writeStoredState','render','createPersistableStateSnapshot','clientLocalStateSnapshot']){const fn=eval(name);window.refPerfOriginals[name]=fn;const wrapped=(...args)=>{const start=performance.now();try{return fn(...args);}finally{const stat=window.refPerf[name]||={calls:0,ms:0};stat.calls++;stat.ms+=performance.now()-start;}};eval(name+'=wrapped');}");
 const result=await evaluate("(async()=>{const rows=[],original=backendFetch;backendFetch=async(url,options)=>{const start=performance.now(),r=await original(url,options);const packet=await r.json();rows.push({url:String(url),method:options?.method||'GET',ms:Math.round(performance.now()-start),encoding:r.headers.get('X-Saga-Encoding'),delta:!!packet.stateUpdate,full:!!packet.state,characters:JSON.stringify(packet).length});return r;};try{const start=performance.now();await claimProvisionalEffect({playerId:'gold',inventoryRecordId:'perf-curse',effectContractId:'flame-curse'});return {ms:Math.round(performance.now()-start),requests:rows};}finally{backendFetch=original;}})()",60000);
 assert.equal(result.requests.filter(r=>r.url.endsWith('/state')).length,0);
 assert.equal(result.requests.filter(r=>r.url.endsWith('/provisional-declarations')).length,1);
 assert.ok(await evaluate('Boolean(currentProvisionalDeclaration())'));
 assert.deepEqual(store.read(file).undoFoundation,source.undoFoundation,'Use preserves existing undo');
 console.log('Large-history Use measurement: '+JSON.stringify(result));
 await evaluate('state.activePlayerId="gold";state.liveRefereeCollapsed=false;liveRefereeSetScreen("tokenTarget","Flame Orb")');
 await evaluate("(()=>{const input=els.liveRefereePanel.querySelector('input[value=red-garchomp]');input.checked=true;input.dispatchEvent(new Event('change',{bubbles:true}));})()");
 const drafted=await evaluate("(async()=>{const rows=[],original=backendFetch;backendFetch=async(url,options)=>{const start=performance.now(),r=await original(url,options);const packet=await r.json();rows.push({url:String(url),ms:Math.round(performance.now()-start),delta:!!packet.stateUpdate,full:!!packet.state,characters:JSON.stringify(packet).length});return r;};try{const start=performance.now();await persistProvisionalDeclarationDraft({immediate:true});return {ms:Math.round(performance.now()-start),requests:rows};}finally{backendFetch=original;}})()",60000);
 console.log('Large-history draft measurement: '+JSON.stringify(drafted));
 const beforeConfirmation=store.read(file).state.interactionEvents.filter(entry=>entry.payload?.declarationStage!=='provisional' && entry.payload?.declarationStage!=='draft');
 const confirmation=await evaluate("(async()=>{const rows=[],original=backendFetch;backendFetch=async(url,options)=>{const start=performance.now(),r=await original(url,options);const packet=await r.json();rows.push({url:String(url),method:options?.method||'GET',ms:Math.round(performance.now()-start),delta:!!packet.stateUpdate,full:!!packet.state,characters:JSON.stringify(packet).length});return r;};try{const start=performance.now();const ok=await recordLiveRefereeEffectFromForm(els.liveRefereePanel.querySelector('[data-live-referee-effect-form]'));return {ok:!!ok,ms:Math.round(performance.now()-start),requests:rows};}finally{backendFetch=original;}})()",60000);
 assert.ok(confirmation.ok);assert.deepEqual(store.read(file).undoFoundation,source.undoFoundation);
 const saved=store.read(file),confirmedActivity=saved.state.interactionEvents.find(entry=>entry.payload?.exactInventoryRecordId==='perf-curse');
 const restored=require('../declaration-rollback').resolve(saved,confirmedActivity.payload.tokenDeclarationUndo);
 assert.deepEqual(restored.previousInteractionEvents,beforeConfirmation.filter(entry=>entry.id!==confirmedActivity.id));
 assert.ok(confirmation.requests.find(r=>r.url.endsWith('/confirm')).characters<100000,'Confirmation does not include historical rollback rows');
 console.log('Large-history confirmation measurement: '+JSON.stringify(confirmation));
 console.log('Browser processing: '+JSON.stringify(await evaluate("(()=>{for(const [name,fn]of Object.entries(window.refPerfOriginals))eval(name+'=fn');return window.refPerf;})()")));
 const cacheProof=await evaluate("(()=>{const head=JSON.parse(localStorage.getItem(STORAGE_KEY));const recovered=normalizeState(SagaRefereeCache.read(localStorage,STORAGE_KEY,SagaGameCodec));return {journal:head.cacheFormat,history:JSON.stringify(recovered.interactionEvents)===JSON.stringify(state.interactionEvents),players:JSON.stringify(recovered.players)===JSON.stringify(state.players),consumptions:JSON.stringify(recovered.tokenConsumptions)===JSON.stringify(state.tokenConsumptions),baseKey:head.baseKey};})()");
 assert.equal(cacheProof.journal,'referee-recovery-cache-v1');assert.equal(cacheProof.history,true);assert.equal(cacheProof.players,true);assert.equal(cacheProof.consumptions,true);
 await reloadProduction(marker);
 assert.equal(await evaluate("state.players[0].inventory.some(row=>row.id==='perf-curse')"),false);
 assert.equal(await evaluate('localStorage.getItem('+JSON.stringify(cacheProof.baseKey)+')'),null,'Reload full checkpoint removes old journal base');


});




test('[V4-TOKEN1] Token wheel reveal, Load/refund, normal landing, reload, collection and undo use production controls',async()=>{
 const marker='v4-token1',errorStart=browserErrors.length,gameId=await navigateProduction(controlStateFixture(marker),marker);await enableFixtureHost(gameId);await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation()');
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json'),g=store.read(file),playerId=g.state.activePlayerId;
 g.state.phaseState[g.state.series+':G'+g.state.gym]={currentPhase:'battle-results',flowState:'victoryRoad'};g.state.interactionEvents=[];g.state.lingeringStatuses=[];g.state.players.find(p=>p.id===playerId).balance=10000;
 g.state.gymResults=[{id:'token-result',key:g.state.series+':G'+g.state.gym,finalizedAt:'now',placements:g.state.players.map((p,i)=>({playerId:p.id,rank:p.id===playerId?1:i+2}))}];
 const values=[.45,.99],start=require('../victory-road-ledger').start(g,{playerId,expectedVersion:g.version,requestId:'start'},{now:'now',random:()=>values.shift()});assert.equal(start.ok,true,start.reason);g.victoryRoad=start.ledger;store.write(file,g);
 await evaluate('loadBackendState({renderAfter:false})');await evaluate('state.activePage="battlePhase";render();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-vr-command=accept-spin]")');await evaluate('document.querySelector("[data-vr-command=accept-spin]").click()');await waitUntil('!!document.querySelector("[data-vr-command=prepare-token-wheel]")');await evaluate('document.querySelector("[data-vr-command=prepare-token-wheel]").click()');await waitUntil('!!document.querySelector("[data-vr-command=load-token-wheel]")');
 assert.equal(store.read(file).victoryRoad.rolls[0].tokenWheel.slots.length,12);
 await evaluate('document.querySelector("[data-vr-command=load-token-wheel]").click()');await waitUntil('!!document.querySelector("[data-vr-command=undo-token-load]")');assert.equal(store.read(file).state.players.find(p=>p.id===playerId).balance,7500);
 await evaluate('document.querySelector("[data-vr-spins]").scrollIntoView({block:"center"})');const shot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,'../artifacts/v4-token1-wheel.png'),Buffer.from(shot.data,'base64'));
 await evaluate('document.querySelector("[data-vr-command=undo-token-load]").click()');await waitUntil('!document.querySelector("[data-vr-command=undo-token-load]")');assert.equal(store.read(file).state.players.find(p=>p.id===playerId).balance,10000);
 // A normal-only saved wheel represents depleted Wildcards; isolate normal delivery without probabilistic browser retries.
 const ready=store.read(file),wheel=ready.victoryRoad.rolls[0].tokenWheel;wheel.slots=wheel.slots.map((p,i)=>p.kind==='normal'?p:{...wheel.slots[i%6],id:p.id});store.write(file,ready);
 await reloadProduction(marker);await evaluate('renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-vr-command=draw-reward]")');await evaluate('document.querySelector("[data-vr-command=draw-reward]").click()');await waitUntil('document.querySelector("[data-vr-command=accept-spin]")?.dataset.spinStage==="slice"');const landing=store.read(file).victoryRoad.rolls[0].tokenWheel.landing;
 await evaluate('document.querySelector("[data-vr-command=accept-spin]").click()');await waitUntil('!!document.querySelector("[data-vr-command=claim]")');await evaluate('document.querySelector("[data-vr-command=claim]").click()');await waitUntil('!!document.querySelector("[data-vr-command=undo-reward]")');const granted=store.read(file);assert.equal(granted.victoryRoad.grants[0].items[0].catalogId,landing.tokenId);
 await reloadProduction(marker);await evaluate('renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-vr-command=undo-reward]")');await evaluate('document.querySelector("[data-vr-command=undo-reward]").click()');await waitUntil('!!document.querySelector("[data-vr-command=claim]")');assert.equal(store.read(file).state.players.find(p=>p.id===playerId).inventory.some(i=>i.id===granted.victoryRoad.grants[0].items[0].id),false);assertNoNewBrowserErrors(errorStart);
});

test('[V4-TOKEN2] saved Gate controls declare a Reroll and render its Live Referee response flow',async()=>{
 const marker='v4-token2',errorStart=browserErrors.length;
 const gameId=await navigateProduction(controlStateFixture(marker),marker);await enableFixtureHost(gameId);await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation()');
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json'),g=store.read(file),playerId=g.state.activePlayerId;
 g.state.phaseState[`${g.state.series}:G${g.state.gym}`]={currentPhase:'battle-results',flowState:'victoryRoad'};g.state.interactionEvents=[];g.state.lingeringStatuses=[];
 g.state.gymResults=[{id:'v3-result',key:`${g.state.series}:G${g.state.gym}`,finalizedAt:'now',placements:g.state.players.map((p,i)=>({playerId:p.id,rank:p.id===playerId?1:i+2}))}];
 for(const [i,name] of ['Abra','Pikachu','Lucario'].entries())g.state.pokemonRecords.push({id:'mastery-target-'+i,name,trainerId:playerId,status:'Active',rosterType:'Active',naturalTier:'Safari',effectBuffs:[]});
 g.state.players.find(p=>p.id===playerId).inventory.push({id:'v3-reroll',name:'Reroll',type:'TOKEN',tokenDefinitionId:'reroll-token'});
 const started=require('../victory-road-ledger').start(g,{playerId,expectedVersion:g.version,requestId:'start'},{now:'now',random:()=>.45});assert.equal(started.ok,true,started.reason);g.victoryRoad=started.ledger;const original=g.victoryRoad.rolls[0];original.gateAcceptedAt='now';original.tokenWheel=require('../victory-road-token-wheel').create(original.placement,()=>.6);g.victoryRoad.rolls=[require('../victory-road-token-wheel').landing(original,'slot-6')];g.victoryRoad.events.push({type:'victory-road-slice-selected',rollId:original.id,playerId, sliceId:'token-draft'});store.write(file,g);
 await evaluate('loadBackendState({renderAfter:false})');await evaluate('state.activePage="battlePhase";render();document.querySelector("[data-vr-saved]").click()');
 await waitUntil('!!document.querySelector("[data-vr-command=accept-spin]")');await evaluate('document.querySelector("[data-vr-command=accept-spin]").click()');await waitUntil('!!document.querySelector("[data-vr-command=draw-token-draft]")');await evaluate('document.querySelector("[data-vr-command=draw-token-draft]").click()');await waitUntil('document.querySelector("[data-vr-command=reroll-spin]")?.dataset.spinStage==="token-draft"');
 await waitUntil('!!document.querySelector("[data-vr-command=reroll-spin]")');await evaluate('document.querySelector("[data-vr-command=reroll-spin]").click()');
 await waitUntil('state.interactionEvents.some(e=>e.payload?.victoryRoadRollId)');
 await evaluate('renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');
 await waitUntil('document.querySelector("[data-vr-spins]").textContent.includes("Resolve responses")');
 await evaluate('state.liveRefereeCollapsed=false;renderLiveRefereePanel()');
 assert.match(await evaluate('document.getElementById("liveRefereePanel").textContent'),/Reroll/);
 assert.equal(store.read(file).state.tokenConsumptions.filter(c=>c.tokenDefinitionId==='reroll-token').length,1);
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');await evaluate('renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');
 await waitUntil('document.querySelector("[data-vr-spins]").textContent.includes("Resolve responses")');assert.equal(await evaluate('!!document.querySelector("[data-vr-command=accept-spin]")'),false);
 for(let n=0;n<6;n++){
  if(await evaluate('state.interactionEvents.find(e=>e.payload?.victoryRoadRollId)?.status!=="open"'))break;
  if(await evaluate('getCurrentLivePrompt().priorityComplete'))break;
  await evaluate('liveRefereeQaSeat=getCurrentLivePrompt().currentPriorityPlayerId;state.liveRefereeSelectedPlayerId=liveRefereeQaSeat;state.liveRefereeScreen="play";state.liveRefereeCollapsed=false;renderLiveRefereePanel()');
  const before=await evaluate('state.interactionEvents.find(e=>e.payload?.victoryRoadRollId).responses.length');
  assert.equal(await evaluate('!!document.querySelector("[data-live-referee-no-response]")'),true,await evaluate('document.getElementById("liveRefereePanel").textContent'));
  await evaluate('document.querySelector("[data-live-referee-no-response]").click()');
  await waitUntil(`state.interactionEvents.find(e=>e.payload?.victoryRoadRollId).responses.length>${before}`);
 }
 await waitUntil('state.interactionEvents.find(e=>e.payload?.victoryRoadRollId)?.status==="resolved"');
 await evaluate('renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-vr-command=accept-spin]")');
 await evaluate('document.querySelector("[data-vr-command=accept-spin]").click()');
 await waitUntil('document.querySelector("[data-vr-spins]").textContent.includes("Offers accepted")');
 assert.equal(store.read(file).victoryRoad.rolls[0].tokenDraftRevision,2);assert.equal(store.read(file).postRollWindows.find(w=>w.source.stage==='token-draft').status,'accepted');const reward=store.read(file).victoryRoad.rolls[0].sliceId;
 assert.equal(store.read(file).victoryRoad.rolls[0].gateId,'token');
 assert.equal(reward,'token-draft');
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');
 assert.equal(store.read(file).victoryRoad.rolls[0].sliceId,reward);
 await evaluate('renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');await evaluate('document.querySelector("[data-game-ribbon=battlePhase]").click()');await evaluate('renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');await waitUntil('document.querySelectorAll("[data-vr-draft-choice]").length===6');await evaluate('[...document.querySelectorAll("[data-vr-draft-choice]")].slice(0,3).forEach(e=>e.click())');
 await evaluate('document.querySelector("[data-vr-draft-claim]").scrollIntoView({block:"center"})');const shot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,'../artifacts/v4-token2-choices.png'),Buffer.from(shot.data,'base64'));
 await evaluate('document.querySelector("[data-vr-draft-claim]").click()');await waitUntil('!!document.querySelector("[data-vr-command=undo-reward]")');const grant=store.read(file).victoryRoad.grants[0];assert.equal(grant.items.length,3);
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');await evaluate('renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-vr-command=undo-reward]")');await evaluate('document.querySelector("[data-vr-command=undo-reward]").click()');await waitUntil('!!document.querySelector("[data-vr-draft-claim]")');assert.ok(grant.items.every(item=>!store.read(file).state.players.some(p=>p.inventory.some(i=>i.id===item.id))));assertNoNewBrowserErrors(errorStart);
});

test('[V4-TOKEN3] Ditto Duo accepts, grants two copies, reloads and reverses',async()=>{
 const marker='v4-token3',errorStart=browserErrors.length;
 const gameId=await navigateProduction(controlStateFixture(marker),marker);await enableFixtureHost(gameId);await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation()');
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json'),g=store.read(file),playerId=g.state.activePlayerId;
 g.state.phaseState[`${g.state.series}:G${g.state.gym}`]={currentPhase:'battle-results',flowState:'victoryRoad'};g.state.interactionEvents=[];g.state.lingeringStatuses=[];
 g.state.gymResults=[{id:'v3-result',key:`${g.state.series}:G${g.state.gym}`,finalizedAt:'now',placements:g.state.players.map((p,i)=>({playerId:p.id,rank:p.id===playerId?1:i+2}))}];
 for(const [i,name] of ['Abra','Pikachu','Lucario'].entries())g.state.pokemonRecords.push({id:'mastery-target-'+i,name,trainerId:playerId,status:'Active',rosterType:'Active',naturalTier:'Safari',effectBuffs:[]});
 g.state.players.find(p=>p.id===playerId).inventory.push({id:'v3-reroll',name:'Reroll',type:'TOKEN',tokenDefinitionId:'reroll-token'});
 const started=require('../victory-road-ledger').start(g,{playerId,expectedVersion:g.version,requestId:'start'},{now:'now',random:()=>.45});assert.equal(started.ok,true,started.reason);g.victoryRoad=started.ledger;const original=g.victoryRoad.rolls[0];original.gateAcceptedAt='now';original.tokenWheel=require('../victory-road-token-wheel').create(original.placement,()=>.85);g.victoryRoad.rolls=[require('../victory-road-token-wheel').landing(original,'slot-6')];g.victoryRoad.events.push({type:'victory-road-slice-selected',rollId:original.id,playerId, sliceId:'ditto-duo'});store.write(file,g);
 await evaluate('loadBackendState({renderAfter:false})');await evaluate('state.activePage="battlePhase";render();document.querySelector("[data-vr-saved]").click()');

 await waitUntil('!!document.querySelector("[data-vr-command=accept-spin]")');await evaluate('document.querySelector("[data-vr-command=accept-spin]").click()');await waitUntil('!!document.querySelector("[data-vr-command=claim]")');
 await evaluate('document.querySelector("[data-game-ribbon=battlePhase]").click();renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-vr-command=claim]")');assert.match(await evaluate('document.querySelector("[data-vr-claims]").textContent'),/2 Ditto Tokens/);
 await evaluate('document.querySelector("[data-vr-claims]").scrollIntoView({block:"center"})');const shot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,'../artifacts/v4-token3-claim.png'),Buffer.from(shot.data,'base64'));
 await evaluate('document.querySelector("[data-vr-command=claim]").click()');await waitUntil('!!document.querySelector("[data-vr-command=undo-reward]")');const grant=store.read(file).victoryRoad.grants[0];assert.equal(grant.items.length,2);assert.ok(grant.items.every(i=>i.catalogId==='ditto-token'));assert.notEqual(grant.items[0].id,grant.items[1].id);
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');await evaluate('renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-vr-command=undo-reward]")');await evaluate('document.querySelector("[data-vr-command=undo-reward]").click()');await waitUntil('!!document.querySelector("[data-vr-command=claim]")');assert.ok(grant.items.every(item=>!store.read(file).state.players.some(p=>p.inventory.some(i=>i.id===item.id))));assertNoNewBrowserErrors(errorStart);
});

test('[V4-TOKEN4] Token Contract spends credit on duplicates, reloads and reverses',async()=>{
 const marker='v4-token4',errorStart=browserErrors.length;
 const gameId=await navigateProduction(controlStateFixture(marker),marker);await enableFixtureHost(gameId);await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation()');
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json'),g=store.read(file),playerId=g.state.activePlayerId;
 g.state.phaseState[`${g.state.series}:G${g.state.gym}`]={currentPhase:'battle-results',flowState:'victoryRoad'};g.state.interactionEvents=[];g.state.lingeringStatuses=[];
 g.state.gymResults=[{id:'v3-result',key:`${g.state.series}:G${g.state.gym}`,finalizedAt:'now',placements:g.state.players.map((p,i)=>({playerId:p.id,rank:p.id===playerId?1:i+2}))}];
 for(const [i,name] of ['Abra','Pikachu','Lucario'].entries())g.state.pokemonRecords.push({id:'mastery-target-'+i,name,trainerId:playerId,status:'Active',rosterType:'Active',naturalTier:'Safari',effectBuffs:[]});
 g.state.players.find(p=>p.id===playerId).inventory.push({id:'v3-reroll',name:'Reroll',type:'TOKEN',tokenDefinitionId:'reroll-token'});
 const started=require('../victory-road-ledger').start(g,{playerId,expectedVersion:g.version,requestId:'start'},{now:'now',random:()=>.45});assert.equal(started.ok,true,started.reason);g.victoryRoad=started.ledger;const original=g.victoryRoad.rolls[0];original.gateAcceptedAt='now';original.tokenWheel=require('../victory-road-token-wheel').create(original.placement,()=>.95);g.victoryRoad.rolls=[require('../victory-road-token-wheel').landing(original,'slot-6')];g.victoryRoad.events.push({type:'victory-road-slice-selected',rollId:original.id,playerId, sliceId:'token-contract'});store.write(file,g);
 await evaluate('loadBackendState({renderAfter:false})');await evaluate('state.activePage="battlePhase";render();document.querySelector("[data-vr-saved]").click()');

 await waitUntil('!!document.querySelector("[data-vr-command=accept-spin]")');await evaluate('document.querySelector("[data-vr-command=accept-spin]").click()');await waitUntil('!!document.querySelector("[data-vr-command=claim]")');
 await evaluate('document.querySelector("[data-game-ribbon=battlePhase]").click();renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-vr-command=claim]")');assert.match(await evaluate('document.querySelector("[data-vr-claims]").textContent'),/Token Credit/);
 await evaluate('const input=document.querySelector("[data-vr-contract-quantity][data-token-id=restrict-token]");input.value=2;input.dispatchEvent(new Event("input",{bubbles:true}))');
 await evaluate('document.querySelector("[data-vr-claims]").scrollIntoView({block:"center"})');const shot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,'../artifacts/v4-token4-claim.png'),Buffer.from(shot.data,'base64'));
 await evaluate('document.querySelector("[data-vr-command=claim]").click()');await waitUntil('!!document.querySelector("[data-vr-command=undo-reward]")');const grant=store.read(file).victoryRoad.grants[0];assert.equal(grant.items.length,2);assert.equal(grant.contractCredit.spent,10000);assert.equal(grant.contractCredit.discarded,5000);assert.equal(store.read(file).state.players.find(p=>p.id===playerId).balance,g.state.players.find(p=>p.id===playerId).balance);assert.ok(grant.items.every(i=>i.catalogId==='restrict-token'));assert.notEqual(grant.items[0].id,grant.items[1].id);
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');await evaluate('renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-vr-command=undo-reward]")');await evaluate('document.querySelector("[data-vr-command=undo-reward]").click()');await waitUntil('!!document.querySelector("[data-vr-command=claim]")');assert.ok(grant.items.every(item=>!store.read(file).state.players.some(p=>p.inventory.some(i=>i.id===item.id))));assertNoNewBrowserErrors(errorStart);
});

test('[V4-TOKEN5] Double Spin completes two queued rewards across reload and reverses dependencies',async()=>{
 const marker='v4-token5',errorStart=browserErrors.length;
 const gameId=await navigateProduction(controlStateFixture(marker),marker);await enableFixtureHost(gameId);await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation()');
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json'),g=store.read(file),playerId=g.state.activePlayerId;
 g.state.phaseState[`${g.state.series}:G${g.state.gym}`]={currentPhase:'battle-results',flowState:'victoryRoad'};g.state.interactionEvents=[];g.state.lingeringStatuses=[];
 g.state.gymResults=[{id:'v3-result',key:`${g.state.series}:G${g.state.gym}`,finalizedAt:'now',placements:g.state.players.map((p,i)=>({playerId:p.id,rank:p.id===playerId?1:i+2}))}];
 for(const [i,name] of ['Abra','Pikachu','Lucario'].entries())g.state.pokemonRecords.push({id:'mastery-target-'+i,name,trainerId:playerId,status:'Active',rosterType:'Active',naturalTier:'Safari',effectBuffs:[]});
 g.state.players.find(p=>p.id===playerId).inventory.push({id:'v3-reroll',name:'Reroll',type:'TOKEN',tokenDefinitionId:'reroll-token'});
 const started=require('../victory-road-ledger').start(g,{playerId,expectedVersion:g.version,requestId:'start'},{now:'now',random:()=>.45});assert.equal(started.ok,true,started.reason);g.victoryRoad=started.ledger;const original=g.victoryRoad.rolls[0];original.gateAcceptedAt='now';original.tokenWheel=require('../victory-road-token-wheel').create(original.placement,()=>.1);g.victoryRoad.rolls=[require('../victory-road-token-wheel').landing(original,'slot-6')];g.victoryRoad.events.push({type:'victory-road-slice-selected',rollId:original.id,playerId, sliceId:'double-draw'});store.write(file,g);
 await evaluate('loadBackendState({renderAfter:false})');await evaluate('state.activePage="battlePhase";render();document.querySelector("[data-vr-saved]").click()');


 await waitUntil('!!document.querySelector("[data-vr-command=accept-spin]")');await evaluate('document.querySelector("[data-vr-command=accept-spin]").click()');await waitUntil('!!document.querySelector("[data-vr-command=claim]")');await evaluate('document.querySelector("[data-vr-command=claim]").click()');await waitUntil('!!document.querySelector("[data-vr-command=next-token-spin]")');
 await evaluate('document.querySelector("[data-game-ribbon=battlePhase]").click();renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-vr-command=next-token-spin]")');await evaluate('document.querySelector("[data-vr-command=next-token-spin]").scrollIntoView({block:"center"})');const shot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,'../artifacts/v4-token5-queue.png'),Buffer.from(shot.data,'base64'));
 const prepared=store.read(file),rootId=prepared.victoryRoad.rolls[0].id,w=prepared.victoryRoad.rolls[0].tokenWheel;w.slots=w.slots.map((p,i)=>p.kind==='normal'?p:{...w.slots[i%6],id:p.id});store.write(file,prepared);
 const childIds=[];
 for(let n=2;n>0;n--){
  await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');await evaluate('renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-vr-command=next-token-spin]")');await evaluate('document.querySelector("[data-vr-command=next-token-spin]").click()');await waitUntil('!!document.querySelector("[data-vr-command=accept-spin]")');
  childIds.push(store.read(file).victoryRoad.rolls[0].tokenQueue.activeRollId);await evaluate('document.querySelector("[data-vr-command=accept-spin]").click()');await waitUntil('!!document.querySelector("[data-vr-command=claim]")');await evaluate('document.querySelector("[data-vr-command=claim]").click()');await waitUntil('!document.querySelector("[data-vr-command=claim]")');assert.equal(store.read(file).victoryRoad.rolls[0].tokenQueue.remaining,n-1);
 }
 assert.equal(require('../victory-road-entitlements').complete(store.read(file).victoryRoad.rolls[0]),true);
 for(const id of childIds.reverse()){
  await evaluate('document.querySelector('+JSON.stringify('[data-vr-roll="'+id+'"] [data-vr-command=undo-reward]')+').click()');await waitUntil('!!document.querySelector("[data-vr-command=undo-token-spin]")');await evaluate('document.querySelector("[data-vr-command=undo-token-spin]").click()');await waitUntil('!document.querySelector("[data-vr-command=undo-token-spin]")');
 }
 await evaluate('document.querySelector('+JSON.stringify('[data-vr-roll="'+rootId+'"] [data-vr-command=undo-reward]')+').click()');await waitUntil('!!document.querySelector("[data-vr-command=claim]")');assert.equal(store.read(file).victoryRoad.rolls[0].tokenQueue,undefined);assert.equal(store.read(file).victoryRoad.rolls.length,1);assert.equal(Object.keys(store.read(file).victoryRoad.tokenSpinReplay).length,2);assertNoNewBrowserErrors(errorStart);
});

test('[V4-TOKEN6] Triple Spin completes three queued rewards across reload and reverses dependencies',async()=>{
 const marker='v4-token6',errorStart=browserErrors.length;
 const gameId=await navigateProduction(controlStateFixture(marker),marker);await enableFixtureHost(gameId);await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation()');
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json'),g=store.read(file),playerId=g.state.activePlayerId;
 g.state.phaseState[`${g.state.series}:G${g.state.gym}`]={currentPhase:'battle-results',flowState:'victoryRoad'};g.state.interactionEvents=[];g.state.lingeringStatuses=[];
 g.state.gymResults=[{id:'v3-result',key:`${g.state.series}:G${g.state.gym}`,finalizedAt:'now',placements:g.state.players.map((p,i)=>({playerId:p.id,rank:p.id===playerId?1:i+2}))}];
 for(const [i,name] of ['Abra','Pikachu','Lucario'].entries())g.state.pokemonRecords.push({id:'mastery-target-'+i,name,trainerId:playerId,status:'Active',rosterType:'Active',naturalTier:'Safari',effectBuffs:[]});
 g.state.players.find(p=>p.id===playerId).inventory.push({id:'v3-reroll',name:'Reroll',type:'TOKEN',tokenDefinitionId:'reroll-token'});
 const started=require('../victory-road-ledger').start(g,{playerId,expectedVersion:g.version,requestId:'start'},{now:'now',random:()=>.45});assert.equal(started.ok,true,started.reason);g.victoryRoad=started.ledger;const original=g.victoryRoad.rolls[0];original.gateAcceptedAt='now';original.tokenWheel=require('../victory-road-token-wheel').create(original.placement,()=>.35);g.victoryRoad.rolls=[require('../victory-road-token-wheel').landing(original,'slot-6')];g.victoryRoad.events.push({type:'victory-road-slice-selected',rollId:original.id,playerId, sliceId:'triple-draw'});store.write(file,g);
 await evaluate('loadBackendState({renderAfter:false})');await evaluate('state.activePage="battlePhase";render();document.querySelector("[data-vr-saved]").click()');


 await waitUntil('!!document.querySelector("[data-vr-command=accept-spin]")');await evaluate('document.querySelector("[data-vr-command=accept-spin]").click()');await waitUntil('!!document.querySelector("[data-vr-command=claim]")');await evaluate('document.querySelector("[data-vr-command=claim]").click()');await waitUntil('!!document.querySelector("[data-vr-command=next-token-spin]")');
 await evaluate('document.querySelector("[data-game-ribbon=battlePhase]").click();renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-vr-command=next-token-spin]")');await evaluate('document.querySelector("[data-vr-command=next-token-spin]").scrollIntoView({block:"center"})');const shot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,'../artifacts/v4-token6-queue.png'),Buffer.from(shot.data,'base64'));
 const prepared=store.read(file),rootId=prepared.victoryRoad.rolls[0].id,w=prepared.victoryRoad.rolls[0].tokenWheel;w.slots=w.slots.map((p,i)=>p.kind==='normal'?p:{...w.slots[i%6],id:p.id});store.write(file,prepared);
 const childIds=[];
 for(let n=3;n>0;n--){
  await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');await evaluate('renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-vr-command=next-token-spin]")');await evaluate('document.querySelector("[data-vr-command=next-token-spin]").click()');await waitUntil('!!document.querySelector("[data-vr-command=accept-spin]")');
  childIds.push(store.read(file).victoryRoad.rolls[0].tokenQueue.activeRollId);await evaluate('document.querySelector("[data-vr-command=accept-spin]").click()');await waitUntil('!!document.querySelector("[data-vr-command=claim]")');await evaluate('document.querySelector("[data-vr-command=claim]").click()');await waitUntil('!document.querySelector("[data-vr-command=claim]")');assert.equal(store.read(file).victoryRoad.rolls[0].tokenQueue.remaining,n-1);
 }
 assert.equal(require('../victory-road-entitlements').complete(store.read(file).victoryRoad.rolls[0]),true);
 for(const id of childIds.reverse()){
  await evaluate('document.querySelector('+JSON.stringify('[data-vr-roll="'+id+'"] [data-vr-command=undo-reward]')+').click()');await waitUntil('!!document.querySelector("[data-vr-command=undo-token-spin]")');await evaluate('document.querySelector("[data-vr-command=undo-token-spin]").click()');await waitUntil('!document.querySelector("[data-vr-command=undo-token-spin]")');
 }
 await evaluate('document.querySelector('+JSON.stringify('[data-vr-roll="'+rootId+'"] [data-vr-command=undo-reward]')+').click()');await waitUntil('!!document.querySelector("[data-vr-command=claim]")');assert.equal(store.read(file).victoryRoad.rolls[0].tokenQueue,undefined);assert.equal(store.read(file).victoryRoad.rolls.length,1);assert.equal(Object.keys(store.read(file).victoryRoad.tokenSpinReplay).length,3);assertNoNewBrowserErrors(errorStart);
});

test('[V4-TOKEN7] saved Gate controls declare a Reroll and render its Live Referee response flow',async()=>{
 const marker='v4-token7',errorStart=browserErrors.length;
 const gameId=await navigateProduction(controlStateFixture(marker),marker);await enableFixtureHost(gameId);await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation()');
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json'),g=store.read(file),playerId=g.state.activePlayerId;
 g.state.phaseState[`${g.state.series}:G${g.state.gym}`]={currentPhase:'battle-results',flowState:'victoryRoad'};g.state.interactionEvents=[];g.state.lingeringStatuses=[];
 g.state.gymResults=[{id:'v3-result',key:`${g.state.series}:G${g.state.gym}`,finalizedAt:'now',placements:g.state.players.map((p,i)=>({playerId:p.id,rank:p.id===playerId?1:i+2}))}];
 for(const [i,name] of ['Abra','Pikachu','Lucario'].entries())g.state.pokemonRecords.push({id:'mastery-target-'+i,name,trainerId:playerId,status:'Active',rosterType:'Active',naturalTier:'Safari',effectBuffs:[]});
 g.state.players.find(p=>p.id===playerId).inventory.push({id:'v3-reroll',name:'Reroll',type:'TOKEN',tokenDefinitionId:'reroll-token'});
 const started=require('../victory-road-ledger').start(g,{playerId,expectedVersion:g.version,requestId:'start'},{now:'now',random:()=>.45});assert.equal(started.ok,true,started.reason);g.victoryRoad=started.ledger;const original=g.victoryRoad.rolls[0];original.gateAcceptedAt='now';original.tokenWheel=require('../victory-road-token-wheel').create(original.placement,()=>.7);g.victoryRoad.rolls=[require('../victory-road-token-wheel').landing(original,'slot-6')];g.victoryRoad.events.push({type:'victory-road-slice-selected',rollId:original.id,playerId, sliceId:'token-vault'});store.write(file,g);
 await evaluate('loadBackendState({renderAfter:false})');await evaluate('state.activePage="battlePhase";render();document.querySelector("[data-vr-saved]").click()');
 await waitUntil('!!document.querySelector("[data-vr-command=accept-spin]")');await evaluate('document.querySelector("[data-vr-command=accept-spin]").click()');await waitUntil('!!document.querySelector("[data-vr-command=draw-token-draft]")');await evaluate('document.querySelector("[data-vr-command=draw-token-draft]").click()');await waitUntil('document.querySelector("[data-vr-command=reroll-spin]")?.dataset.spinStage==="token-draft"');
 await waitUntil('!!document.querySelector("[data-vr-command=reroll-spin]")');await evaluate('document.querySelector("[data-vr-command=reroll-spin]").click()');
 await waitUntil('state.interactionEvents.some(e=>e.payload?.victoryRoadRollId)');
 await evaluate('renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');
 await waitUntil('document.querySelector("[data-vr-spins]").textContent.includes("Resolve responses")');
 await evaluate('state.liveRefereeCollapsed=false;renderLiveRefereePanel()');
 assert.match(await evaluate('document.getElementById("liveRefereePanel").textContent'),/Reroll/);
 assert.equal(store.read(file).state.tokenConsumptions.filter(c=>c.tokenDefinitionId==='reroll-token').length,1);
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');await evaluate('renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');
 await waitUntil('document.querySelector("[data-vr-spins]").textContent.includes("Resolve responses")');assert.equal(await evaluate('!!document.querySelector("[data-vr-command=accept-spin]")'),false);
 for(let n=0;n<6;n++){
  if(await evaluate('state.interactionEvents.find(e=>e.payload?.victoryRoadRollId)?.status!=="open"'))break;
  if(await evaluate('getCurrentLivePrompt().priorityComplete'))break;
  await evaluate('liveRefereeQaSeat=getCurrentLivePrompt().currentPriorityPlayerId;state.liveRefereeSelectedPlayerId=liveRefereeQaSeat;state.liveRefereeScreen="play";state.liveRefereeCollapsed=false;renderLiveRefereePanel()');
  const before=await evaluate('state.interactionEvents.find(e=>e.payload?.victoryRoadRollId).responses.length');
  assert.equal(await evaluate('!!document.querySelector("[data-live-referee-no-response]")'),true,await evaluate('document.getElementById("liveRefereePanel").textContent'));
  await evaluate('document.querySelector("[data-live-referee-no-response]").click()');
  await waitUntil(`state.interactionEvents.find(e=>e.payload?.victoryRoadRollId).responses.length>${before}`);
 }
 await waitUntil('state.interactionEvents.find(e=>e.payload?.victoryRoadRollId)?.status==="resolved"');
 await evaluate('renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-vr-command=accept-spin]")');
 await evaluate('document.querySelector("[data-vr-command=accept-spin]").click()');
 await waitUntil('document.querySelector("[data-vr-spins]").textContent.includes("Offers accepted")');
 assert.equal(store.read(file).victoryRoad.rolls[0].tokenDraftRevision,2);assert.equal(store.read(file).postRollWindows.find(w=>w.source.stage==='token-draft').status,'accepted');const reward=store.read(file).victoryRoad.rolls[0].sliceId;
 assert.equal(store.read(file).victoryRoad.rolls[0].gateId,'token');
 assert.equal(reward,'token-vault');
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');
 assert.equal(store.read(file).victoryRoad.rolls[0].sliceId,reward);
 await evaluate('renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');await evaluate('document.querySelector("[data-game-ribbon=battlePhase]").click()');await evaluate('renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');await waitUntil('document.querySelectorAll("[data-vr-draft-choice]").length===8');await evaluate('[...document.querySelectorAll("[data-vr-draft-choice]")].slice(0,4).forEach(e=>e.click())');
 await evaluate('document.querySelector("[data-vr-draft-claim]").scrollIntoView({block:"center"})');const shot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,'../artifacts/v4-token7-choices.png'),Buffer.from(shot.data,'base64'));
 await evaluate('document.querySelector("[data-vr-draft-claim]").click()');await waitUntil('!!document.querySelector("[data-vr-command=undo-reward]")');const grant=store.read(file).victoryRoad.grants[0];assert.equal(grant.items.length,4);
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');await evaluate('renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-vr-command=undo-reward]")');await evaluate('document.querySelector("[data-vr-command=undo-reward]").click()');await waitUntil('!!document.querySelector("[data-vr-draft-claim]")');assert.ok(grant.items.every(item=>!store.read(file).state.players.some(p=>p.inventory.some(i=>i.id===item.id))));assertNoNewBrowserErrors(errorStart);
});


test('[V4-CITY1] City Black Market grants next-Gym access, reloads and reverses',async()=>{
 const marker='v4-city1',errorStart=browserErrors.length;
 const gameId=await navigateProduction(controlStateFixture(marker),marker);await enableFixtureHost(gameId);await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation()');
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json'),g=store.read(file),playerId=g.state.activePlayerId;
 g.state.phaseState[`${g.state.series}:G${g.state.gym}`]={currentPhase:'battle-results',flowState:'victoryRoad'};g.state.interactionEvents=[];g.state.lingeringStatuses=[];
 g.state.gymResults=[{id:'v3-result',key:`${g.state.series}:G${g.state.gym}`,finalizedAt:'now',placements:g.state.players.map((p,i)=>({playerId:p.id,rank:p.id===playerId?1:i+2}))}];
 for(const [i,name] of ['Abra','Pikachu','Lucario'].entries())g.state.pokemonRecords.push({id:'mastery-target-'+i,name,trainerId:playerId,status:'Active',rosterType:'Active',naturalTier:'Safari',effectBuffs:[]});
 g.state.players.find(p=>p.id===playerId).inventory.push({id:'v3-reroll',name:'Reroll',type:'TOKEN',tokenDefinitionId:'reroll-token'});

 const values=[.6,.99],started=require('../victory-road-ledger').start(g,{playerId,expectedVersion:g.version,requestId:'start'},{now:'now',random:()=>values.shift()});assert.equal(started.ok,true,started.reason);g.victoryRoad=started.ledger;const roll=g.victoryRoad.rolls[0];Object.assign(roll,{gateAcceptedAt:'now',sliceId:'black-market-access',stage:'reward-pending'});g.victoryRoad.events.push({type:'victory-road-slice-selected',rollId:roll.id,playerId,sliceId:roll.sliceId});store.write(file,g);
 await evaluate('loadBackendState({renderAfter:false})');await evaluate('document.querySelector("[data-game-ribbon=battlePhase]").click();renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-vr-command=accept-spin]")');await evaluate('document.querySelector("[data-vr-command=accept-spin]").click()');await waitUntil('!!document.querySelector("[data-vr-command=claim]")');
 await evaluate('document.querySelector("[data-vr-command=claim]").scrollIntoView({block:"center"})');const shot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,'../artifacts/v4-city1-claim.png'),Buffer.from(shot.data,'base64'));
 await evaluate('document.querySelector("[data-vr-command=claim]").click()');await waitUntil('!!document.querySelector("[data-vr-command=undo-reward]")');const grant=store.read(file).state.temporaryActionGrants.find(x=>x.sourceId===roll.id);assert.equal(grant.type,'black-market');assert.equal(grant.startsAtGym,g.state.gym+1);assert.equal(grant.completedVisits.length,0);assert.equal(store.read(file).state.players.find(p=>p.id===playerId).balance,g.state.players.find(p=>p.id===playerId).balance);
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');await evaluate('renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-vr-command=undo-reward]")');await evaluate('document.querySelector("[data-vr-command=undo-reward]").click()');await waitUntil('!!document.querySelector("[data-vr-command=claim]")');assert.ok(!store.read(file).state.temporaryActionGrants.some(x=>x.id===grant.id));assertNoNewBrowserErrors(errorStart);
});

for(const office of ['reassignment-office','estate-office','fusion-lab'])test('[V4-CITY2] '+office+' grants next-Gym access, reloads and reverses',async()=>{
 const marker='v4-city2-'+office,errorStart=browserErrors.length;
 const gameId=await navigateProduction(controlStateFixture(marker),marker);await enableFixtureHost(gameId);await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation()');
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json'),g=store.read(file),playerId=g.state.activePlayerId;
 g.state.phaseState[`${g.state.series}:G${g.state.gym}`]={currentPhase:'battle-results',flowState:'victoryRoad'};g.state.interactionEvents=[];g.state.lingeringStatuses=[];
 g.state.gymResults=[{id:'v3-result',key:`${g.state.series}:G${g.state.gym}`,finalizedAt:'now',placements:g.state.players.map((p,i)=>({playerId:p.id,rank:p.id===playerId?1:i+2}))}];
 for(const [i,name] of ['Abra','Pikachu','Lucario'].entries())g.state.pokemonRecords.push({id:'mastery-target-'+i,name,trainerId:playerId,status:'Active',rosterType:'Active',naturalTier:'Safari',effectBuffs:[]});
 g.state.players.find(p=>p.id===playerId).inventory.push({id:'v3-reroll',name:'Reroll',type:'TOKEN',tokenDefinitionId:'reroll-token'});

 const values=[.6,.99],started=require('../victory-road-ledger').start(g,{playerId,expectedVersion:g.version,requestId:'start'},{now:'now',random:()=>values.shift()});assert.equal(started.ok,true,started.reason);g.victoryRoad=started.ledger;const roll=g.victoryRoad.rolls[0];Object.assign(roll,{gateAcceptedAt:'now',sliceId:office,stage:'reward-pending'});g.victoryRoad.events.push({type:'victory-road-slice-selected',rollId:roll.id,playerId,sliceId:roll.sliceId});store.write(file,g);
 await evaluate('loadBackendState({renderAfter:false})');await evaluate('document.querySelector("[data-game-ribbon=battlePhase]").click();renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-vr-command=accept-spin]")');await evaluate('document.querySelector("[data-vr-command=accept-spin]").click()');await waitUntil('!!document.querySelector("[data-vr-command=claim]")');
 await evaluate('document.querySelector("[data-vr-command=claim]").scrollIntoView({block:"center"})');const shot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,'../artifacts/v4-city2-'+office+'.png'),Buffer.from(shot.data,'base64'));
 await evaluate('document.querySelector("[data-vr-command=claim]").click()');await waitUntil('!!document.querySelector("[data-vr-command=undo-reward]")');const grant=store.read(file).state.temporaryActionGrants.find(x=>x.sourceId===roll.id);assert.equal(grant.type,office);assert.equal(grant.startsAtGym,g.state.gym+1);assert.equal(grant.completedVisits.length,0);assert.equal(store.read(file).state.players.find(p=>p.id===playerId).balance,g.state.players.find(p=>p.id===playerId).balance);
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');await evaluate('renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-vr-command=undo-reward]")');await evaluate('document.querySelector("[data-vr-command=undo-reward]").click()');await waitUntil('!!document.querySelector("[data-vr-command=claim]")');assert.ok(!store.read(file).state.temporaryActionGrants.some(x=>x.id===grant.id));assertNoNewBrowserErrors(errorStart);
});

for(const office of ['vending-machine','dragon-s-den'])test('[V4-CITY3] '+office+' grants next-Gym access, reloads and reverses',async()=>{
 const marker='v4-city3-'+office,errorStart=browserErrors.length;
 const gameId=await navigateProduction(controlStateFixture(marker),marker);await enableFixtureHost(gameId);await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation()');
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json'),g=store.read(file),playerId=g.state.activePlayerId;
 g.state.phaseState[`${g.state.series}:G${g.state.gym}`]={currentPhase:'battle-results',flowState:'victoryRoad'};g.state.interactionEvents=[];g.state.lingeringStatuses=[];
 g.state.gymResults=[{id:'v3-result',key:`${g.state.series}:G${g.state.gym}`,finalizedAt:'now',placements:g.state.players.map((p,i)=>({playerId:p.id,rank:p.id===playerId?1:i+2}))}];
 for(const [i,name] of ['Abra','Pikachu','Lucario'].entries())g.state.pokemonRecords.push({id:'mastery-target-'+i,name,trainerId:playerId,status:'Active',rosterType:'Active',naturalTier:'Safari',effectBuffs:[]});
 g.state.players.find(p=>p.id===playerId).inventory.push({id:'v3-reroll',name:'Reroll',type:'TOKEN',tokenDefinitionId:'reroll-token'});

 const values=[.6,.99],started=require('../victory-road-ledger').start(g,{playerId,expectedVersion:g.version,requestId:'start'},{now:'now',random:()=>values.shift()});assert.equal(started.ok,true,started.reason);g.victoryRoad=started.ledger;const roll=g.victoryRoad.rolls[0];Object.assign(roll,{gateAcceptedAt:'now',sliceId:office,stage:'reward-pending'});g.victoryRoad.events.push({type:'victory-road-slice-selected',rollId:roll.id,playerId,sliceId:roll.sliceId});store.write(file,g);
 await evaluate('loadBackendState({renderAfter:false})');await evaluate('document.querySelector("[data-game-ribbon=battlePhase]").click();renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-vr-command=accept-spin]")');await evaluate('document.querySelector("[data-vr-command=accept-spin]").click()');await waitUntil('!!document.querySelector("[data-vr-command=claim]")');
 await evaluate('document.querySelector("[data-vr-command=claim]").scrollIntoView({block:"center"})');const shot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,'../artifacts/v4-city3-'+office+'.png'),Buffer.from(shot.data,'base64'));
 await evaluate('document.querySelector("[data-vr-command=claim]").click()');await waitUntil('!!document.querySelector("[data-vr-command=undo-reward]")');const grant=store.read(file).state.temporaryActionGrants.find(x=>x.sourceId===roll.id);assert.equal(grant.type,office==='dragon-s-den'?'dragons-den':office);assert.equal(grant.startsAtGym,g.state.gym+1);assert.equal(grant.completedVisits.length,0);assert.equal(store.read(file).state.players.find(p=>p.id===playerId).balance,g.state.players.find(p=>p.id===playerId).balance);
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');await evaluate('renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-vr-command=undo-reward]")');await evaluate('document.querySelector("[data-vr-command=undo-reward]").click()');await waitUntil('!!document.querySelector("[data-vr-command=claim]")');assert.ok(!store.read(file).state.temporaryActionGrants.some(x=>x.id===grant.id));assertNoNewBrowserErrors(errorStart);
});

for(const office of ['sanctions-office','repo-office','swap-meet'])test('[V4-CITY4] '+office+' grants next-Gym access, reloads and reverses',async()=>{
 const marker='v4-city4-'+office,errorStart=browserErrors.length;
 const gameId=await navigateProduction(controlStateFixture(marker),marker);await enableFixtureHost(gameId);await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation()');
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json'),g=store.read(file),playerId=g.state.activePlayerId;
 g.state.phaseState[`${g.state.series}:G${g.state.gym}`]={currentPhase:'battle-results',flowState:'victoryRoad'};g.state.interactionEvents=[];g.state.lingeringStatuses=[];
 g.state.gymResults=[{id:'v3-result',key:`${g.state.series}:G${g.state.gym}`,finalizedAt:'now',placements:g.state.players.map((p,i)=>({playerId:p.id,rank:p.id===playerId?2:i+3}))}];
 for(const [i,name] of ['Abra','Pikachu','Lucario'].entries())g.state.pokemonRecords.push({id:'mastery-target-'+i,name,trainerId:playerId,status:'Active',rosterType:'Active',naturalTier:'Safari',effectBuffs:[]});
 g.state.players.find(p=>p.id===playerId).inventory.push({id:'v3-reroll',name:'Reroll',type:'TOKEN',tokenDefinitionId:'reroll-token'});

 const values=[.5,.99],started=require('../victory-road-ledger').start(g,{playerId,expectedVersion:g.version,requestId:'start'},{now:'now',random:()=>values.shift()});assert.equal(started.ok,true,started.reason);g.victoryRoad=started.ledger;const roll=g.victoryRoad.rolls[0];Object.assign(roll,{gateAcceptedAt:'now',sliceId:office,stage:'reward-pending'});g.victoryRoad.events.push({type:'victory-road-slice-selected',rollId:roll.id,playerId,sliceId:roll.sliceId});store.write(file,g);
 await evaluate('loadBackendState({renderAfter:false})');await evaluate('document.querySelector("[data-game-ribbon=battlePhase]").click();renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-vr-command=accept-spin]")');await evaluate('document.querySelector("[data-vr-command=accept-spin]").click()');await waitUntil('!!document.querySelector("[data-vr-command=claim]")');
 await evaluate('document.querySelector("[data-vr-command=claim]").scrollIntoView({block:"center"})');const shot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,'../artifacts/v4-city4-'+office+'.png'),Buffer.from(shot.data,'base64'));
 await evaluate('document.querySelector("[data-vr-command=claim]").click()');await waitUntil('!!document.querySelector("[data-vr-command=undo-reward]")');const grant=store.read(file).state.temporaryActionGrants.find(x=>x.sourceId===roll.id);assert.equal(grant.type,office);assert.equal(grant.startsAtGym,g.state.gym+1);assert.equal(grant.completedVisits.length,0);assert.equal(store.read(file).state.players.find(p=>p.id===playerId).balance,g.state.players.find(p=>p.id===playerId).balance);
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');await evaluate('renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-vr-command=undo-reward]")');await evaluate('document.querySelector("[data-vr-command=undo-reward]").click()');await waitUntil('!!document.querySelector("[data-vr-command=claim]")');assert.ok(!store.read(file).state.temporaryActionGrants.some(x=>x.id===grant.id));assertNoNewBrowserErrors(errorStart);
});


test('[V4-CITY5] City Department Store VIP grants next-Gym access, reloads and reverses',async()=>{
 const marker='v4-city5',errorStart=browserErrors.length;
 const gameId=await navigateProduction(controlStateFixture(marker),marker);await enableFixtureHost(gameId);await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation()');
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json'),g=store.read(file),playerId=g.state.activePlayerId;
 g.state.phaseState[`${g.state.series}:G${g.state.gym}`]={currentPhase:'battle-results',flowState:'victoryRoad'};g.state.interactionEvents=[];g.state.lingeringStatuses=[];
 g.state.gymResults=[{id:'v3-result',key:`${g.state.series}:G${g.state.gym}`,finalizedAt:'now',placements:g.state.players.map((p,i)=>({playerId:p.id,rank:p.id===playerId?1:i+2}))}];
 for(const [i,name] of ['Abra','Pikachu','Lucario'].entries())g.state.pokemonRecords.push({id:'mastery-target-'+i,name,trainerId:playerId,status:'Active',rosterType:'Active',naturalTier:'Safari',effectBuffs:[]});
 g.state.players.find(p=>p.id===playerId).inventory.push({id:'v3-reroll',name:'Reroll',type:'TOKEN',tokenDefinitionId:'reroll-token'});

 const values=[.6,.99],started=require('../victory-road-ledger').start(g,{playerId,expectedVersion:g.version,requestId:'start'},{now:'now',random:()=>values.shift()});assert.equal(started.ok,true,started.reason);g.victoryRoad=started.ledger;const roll=g.victoryRoad.rolls[0];Object.assign(roll,{gateAcceptedAt:'now',sliceId:'department-store-vip',stage:'reward-pending'});g.victoryRoad.events.push({type:'victory-road-slice-selected',rollId:roll.id,playerId,sliceId:roll.sliceId});store.write(file,g);
 await evaluate('loadBackendState({renderAfter:false})');await evaluate('document.querySelector("[data-game-ribbon=battlePhase]").click();renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-vr-command=accept-spin]")');await evaluate('document.querySelector("[data-vr-command=accept-spin]").click()');await waitUntil('!!document.querySelector("[data-vr-command=claim]")');
 await evaluate('document.querySelector("[data-vr-command=claim]").scrollIntoView({block:"center"})');const shot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,'../artifacts/v4-city5-claim.png'),Buffer.from(shot.data,'base64'));
 await evaluate('document.querySelector("[data-vr-command=claim]").click()');await waitUntil('!!document.querySelector("[data-vr-command=undo-reward]")');const grant=store.read(file).state.temporaryActionGrants.find(x=>x.sourceId===roll.id);assert.equal(grant.type,'department-store-vip');assert.equal(grant.startsAtGym,g.state.gym+1);assert.equal(grant.expiresAfterGym,Math.min(9,g.state.gym+3));assert.equal(store.read(file).state.players.find(p=>p.id===playerId).balance,g.state.players.find(p=>p.id===playerId).balance);
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');await evaluate('renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-vr-command=undo-reward]")');await evaluate('document.querySelector("[data-vr-command=undo-reward]").click()');await waitUntil('!!document.querySelector("[data-vr-command=claim]")');assert.ok(!store.read(file).state.temporaryActionGrants.some(x=>x.id===grant.id));assertNoNewBrowserErrors(errorStart);
});


test('[V4-CITY6] City Battle Frontier VIP grants next-Gym access, reloads and reverses',async()=>{
 const marker='v4-city6',errorStart=browserErrors.length;
 const gameId=await navigateProduction(controlStateFixture(marker),marker);await enableFixtureHost(gameId);await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation()');
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json'),g=store.read(file),playerId=g.state.activePlayerId;
 g.state.phaseState[`${g.state.series}:G${g.state.gym}`]={currentPhase:'battle-results',flowState:'victoryRoad'};g.state.interactionEvents=[];g.state.lingeringStatuses=[];
 g.state.gymResults=[{id:'v3-result',key:`${g.state.series}:G${g.state.gym}`,finalizedAt:'now',placements:g.state.players.map((p,i)=>({playerId:p.id,rank:p.id===playerId?1:i+2}))}];
 for(const [i,name] of ['Abra','Pikachu','Lucario'].entries())g.state.pokemonRecords.push({id:'mastery-target-'+i,name,trainerId:playerId,status:'Active',rosterType:'Active',naturalTier:'Safari',effectBuffs:[]});
 g.state.players.find(p=>p.id===playerId).inventory.push({id:'v3-reroll',name:'Reroll',type:'TOKEN',tokenDefinitionId:'reroll-token'});

 const values=[.6,.99],started=require('../victory-road-ledger').start(g,{playerId,expectedVersion:g.version,requestId:'start'},{now:'now',random:()=>values.shift()});assert.equal(started.ok,true,started.reason);g.victoryRoad=started.ledger;const roll=g.victoryRoad.rolls[0];Object.assign(roll,{gateAcceptedAt:'now',sliceId:'battle-frontier-vip',stage:'reward-pending'});g.victoryRoad.events.push({type:'victory-road-slice-selected',rollId:roll.id,playerId,sliceId:roll.sliceId});store.write(file,g);
 await evaluate('loadBackendState({renderAfter:false})');await evaluate('document.querySelector("[data-game-ribbon=battlePhase]").click();renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-vr-command=accept-spin]")');await evaluate('document.querySelector("[data-vr-command=accept-spin]").click()');await waitUntil('!!document.querySelector("[data-vr-command=claim]")');
 await evaluate('document.querySelector("[data-vr-command=claim]").scrollIntoView({block:"center"})');const shot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,'../artifacts/v4-city6-claim.png'),Buffer.from(shot.data,'base64'));
 await evaluate('document.querySelector("[data-vr-command=claim]").click()');await waitUntil('!!document.querySelector("[data-vr-command=undo-reward]")');const grant=store.read(file).state.temporaryActionGrants.find(x=>x.sourceId===roll.id);assert.equal(grant.type,'battle-frontier-vip');assert.equal(grant.startsAtGym,g.state.gym+1);assert.equal(grant.expiresAfterGym,Math.min(9,g.state.gym+3));assert.equal(store.read(file).state.players.find(p=>p.id===playerId).balance,g.state.players.find(p=>p.id===playerId).balance);
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');await evaluate('renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-vr-command=undo-reward]")');await evaluate('document.querySelector("[data-vr-command=undo-reward]").click()');await waitUntil('!!document.querySelector("[data-vr-command=claim]")');assert.ok(!store.read(file).state.temporaryActionGrants.some(x=>x.id===grant.id));assertNoNewBrowserErrors(errorStart);
});


test('[V4-CITY7] City Route Pass grants next-Gym access, reloads and reverses',async()=>{
 const marker='v4-city7',errorStart=browserErrors.length;
 const gameId=await navigateProduction(controlStateFixture(marker),marker);await enableFixtureHost(gameId);await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation()');
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json'),g=store.read(file),playerId=g.state.activePlayerId;
 g.state.phaseState[`${g.state.series}:G${g.state.gym}`]={currentPhase:'battle-results',flowState:'victoryRoad'};g.state.interactionEvents=[];g.state.lingeringStatuses=[];
 g.state.gymResults=[{id:'v3-result',key:`${g.state.series}:G${g.state.gym}`,finalizedAt:'now',placements:g.state.players.map((p,i)=>({playerId:p.id,rank:p.id===playerId?1:i+2}))}];
 for(const [i,name] of ['Abra','Pikachu','Lucario'].entries())g.state.pokemonRecords.push({id:'mastery-target-'+i,name,trainerId:playerId,status:'Active',rosterType:'Active',naturalTier:'Safari',effectBuffs:[]});
 g.state.players.find(p=>p.id===playerId).inventory.push({id:'v3-reroll',name:'Reroll',type:'TOKEN',tokenDefinitionId:'reroll-token'});

 const values=[.6,.99],started=require('../victory-road-ledger').start(g,{playerId,expectedVersion:g.version,requestId:'start'},{now:'now',random:()=>values.shift()});assert.equal(started.ok,true,started.reason);g.victoryRoad=started.ledger;const roll=g.victoryRoad.rolls[0];Object.assign(roll,{gateAcceptedAt:'now',sliceId:'route-pass',stage:'reward-pending'});g.victoryRoad.events.push({type:'victory-road-slice-selected',rollId:roll.id,playerId,sliceId:roll.sliceId});store.write(file,g);
 await evaluate('loadBackendState({renderAfter:false})');await evaluate('document.querySelector("[data-game-ribbon=battlePhase]").click();renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-vr-command=accept-spin]")');await evaluate('document.querySelector("[data-vr-command=accept-spin]").click()');await waitUntil('!!document.querySelector("[data-vr-command=claim]")');
 await evaluate('document.querySelector("[data-vr-command=claim]").scrollIntoView({block:"center"})');const shot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,'../artifacts/v4-city7-claim.png'),Buffer.from(shot.data,'base64'));
 await evaluate('document.querySelector("[data-vr-command=claim]").click()');await waitUntil('!!document.querySelector("[data-vr-command=undo-reward]")');const grant=store.read(file).state.temporaryActionGrants.find(x=>x.sourceId===roll.id);assert.equal(grant.type,'route-pass');assert.equal(grant.startsAtGym,g.state.gym+1);assert.equal(grant.expiresAfterGym,Math.min(9,g.state.gym+3));assert.equal(store.read(file).state.players.find(p=>p.id===playerId).balance,g.state.players.find(p=>p.id===playerId).balance);
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');await evaluate('renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-vr-command=undo-reward]")');await evaluate('document.querySelector("[data-vr-command=undo-reward]").click()');await waitUntil('!!document.querySelector("[data-vr-command=claim]")');assert.ok(!store.read(file).state.temporaryActionGrants.some(x=>x.id===grant.id));assertNoNewBrowserErrors(errorStart);
});


test('[V4-CITY8] City Bulletin Board Insider grants next-Gym access, reloads and reverses',async()=>{
 const marker='v4-city8',errorStart=browserErrors.length;
 const gameId=await navigateProduction(controlStateFixture(marker),marker);await enableFixtureHost(gameId);await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation()');
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json'),g=store.read(file),playerId=g.state.activePlayerId;
 g.state.phaseState[`${g.state.series}:G${g.state.gym}`]={currentPhase:'battle-results',flowState:'victoryRoad'};g.state.interactionEvents=[];g.state.lingeringStatuses=[];
 g.state.gymResults=[{id:'v3-result',key:`${g.state.series}:G${g.state.gym}`,finalizedAt:'now',placements:g.state.players.map((p,i)=>({playerId:p.id,rank:p.id===playerId?1:i+2}))}];
 for(const [i,name] of ['Abra','Pikachu','Lucario'].entries())g.state.pokemonRecords.push({id:'mastery-target-'+i,name,trainerId:playerId,status:'Active',rosterType:'Active',naturalTier:'Safari',effectBuffs:[]});
 g.state.players.find(p=>p.id===playerId).inventory.push({id:'v3-reroll',name:'Reroll',type:'TOKEN',tokenDefinitionId:'reroll-token'});

 const values=[.6,.99],started=require('../victory-road-ledger').start(g,{playerId,expectedVersion:g.version,requestId:'start'},{now:'now',random:()=>values.shift()});assert.equal(started.ok,true,started.reason);g.victoryRoad=started.ledger;const roll=g.victoryRoad.rolls[0];Object.assign(roll,{gateAcceptedAt:'now',sliceId:'bulletin-board-insider',stage:'reward-pending'});g.victoryRoad.events.push({type:'victory-road-slice-selected',rollId:roll.id,playerId,sliceId:roll.sliceId});store.write(file,g);
 await evaluate('loadBackendState({renderAfter:false})');await evaluate('document.querySelector("[data-game-ribbon=battlePhase]").click();renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-vr-command=accept-spin]")');await evaluate('document.querySelector("[data-vr-command=accept-spin]").click()');await waitUntil('!!document.querySelector("[data-vr-command=claim]")');
 await evaluate('document.querySelector("[data-vr-command=claim]").scrollIntoView({block:"center"})');const shot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,'../artifacts/v4-city8-claim.png'),Buffer.from(shot.data,'base64'));
 await evaluate('document.querySelector("[data-vr-command=claim]").click()');await waitUntil('!!document.querySelector("[data-vr-command=undo-reward]")');const grant=store.read(file).state.temporaryActionGrants.find(x=>x.sourceId===roll.id);assert.equal(grant.type,'bulletin-board-insider');assert.equal(grant.startsAtGym,g.state.gym+1);assert.equal(grant.expiresAfterGym,Math.min(9,g.state.gym+3));assert.equal(store.read(file).state.players.find(p=>p.id===playerId).balance,g.state.players.find(p=>p.id===playerId).balance);
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');await evaluate('renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-vr-command=undo-reward]")');await evaluate('document.querySelector("[data-vr-command=undo-reward]").click()');await waitUntil('!!document.querySelector("[data-vr-command=claim]")');assert.ok(!store.read(file).state.temporaryActionGrants.some(x=>x.id===grant.id));assertNoNewBrowserErrors(errorStart);
});


test('[V4-CITY9] City Pokémon Center Platinum grants next-Gym access, reloads and reverses',async()=>{
 const marker='v4-city9',errorStart=browserErrors.length;
 const gameId=await navigateProduction(controlStateFixture(marker),marker);await enableFixtureHost(gameId);await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation()');
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json'),g=store.read(file),playerId=g.state.activePlayerId;
 g.state.phaseState[`${g.state.series}:G${g.state.gym}`]={currentPhase:'battle-results',flowState:'victoryRoad'};g.state.interactionEvents=[];g.state.lingeringStatuses=[];
 g.state.gymResults=[{id:'v3-result',key:`${g.state.series}:G${g.state.gym}`,finalizedAt:'now',placements:g.state.players.map((p,i)=>({playerId:p.id,rank:p.id===playerId?1:i+2}))}];
 for(const [i,name] of ['Abra','Pikachu','Lucario'].entries())g.state.pokemonRecords.push({id:'mastery-target-'+i,name,trainerId:playerId,status:'Active',rosterType:'Active',naturalTier:'Safari',effectBuffs:[]});
 g.state.players.find(p=>p.id===playerId).inventory.push({id:'v3-reroll',name:'Reroll',type:'TOKEN',tokenDefinitionId:'reroll-token'});

 const values=[.6,.99],started=require('../victory-road-ledger').start(g,{playerId,expectedVersion:g.version,requestId:'start'},{now:'now',random:()=>values.shift()});assert.equal(started.ok,true,started.reason);g.victoryRoad=started.ledger;const roll=g.victoryRoad.rolls[0];Object.assign(roll,{gateAcceptedAt:'now',sliceId:'pok-mon-center-platinum',stage:'reward-pending'});g.victoryRoad.events.push({type:'victory-road-slice-selected',rollId:roll.id,playerId,sliceId:roll.sliceId});store.write(file,g);
 await evaluate('loadBackendState({renderAfter:false})');await evaluate('document.querySelector("[data-game-ribbon=battlePhase]").click();renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-vr-command=accept-spin]")');await evaluate('document.querySelector("[data-vr-command=accept-spin]").click()');await waitUntil('!!document.querySelector("[data-vr-command=claim]")');
 await evaluate('document.querySelector("[data-vr-command=claim]").scrollIntoView({block:"center"})');const shot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,'../artifacts/v4-city9-claim.png'),Buffer.from(shot.data,'base64'));
 await evaluate('document.querySelector("[data-vr-command=claim]").click()');await waitUntil('!!document.querySelector("[data-vr-command=undo-reward]")');const grant=store.read(file).state.temporaryActionGrants.find(x=>x.sourceId===roll.id);assert.equal(grant.type,'pokemon-center-platinum');assert.equal(grant.startsAtGym,g.state.gym+1);assert.equal(grant.expiresAfterGym,Math.min(9,g.state.gym+3));assert.equal(store.read(file).state.players.find(p=>p.id===playerId).balance,g.state.players.find(p=>p.id===playerId).balance);
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');await evaluate('renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-vr-command=undo-reward]")');await evaluate('document.querySelector("[data-vr-command=undo-reward]").click()');await waitUntil('!!document.querySelector("[data-vr-command=claim]")');assert.ok(!store.read(file).state.temporaryActionGrants.some(x=>x.id===grant.id));assertNoNewBrowserErrors(errorStart);
});


test('[V4-CITY10] City Ranger Contract grants next-Gym access, reloads and reverses',async()=>{
 const marker='v4-city10-ranger-contract',errorStart=browserErrors.length;
 const gameId=await navigateProduction(controlStateFixture(marker),marker);await enableFixtureHost(gameId);await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation()');
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json'),g=store.read(file),playerId=g.state.activePlayerId;
 g.state.phaseState[`${g.state.series}:G${g.state.gym}`]={currentPhase:'battle-results',flowState:'victoryRoad'};g.state.interactionEvents=[];g.state.lingeringStatuses=[];
 g.state.gymResults=[{id:'v3-result',key:`${g.state.series}:G${g.state.gym}`,finalizedAt:'now',placements:g.state.players.map((p,i)=>({playerId:p.id,rank:p.id===playerId?1:i+2}))}];
 for(const [i,name] of ['Abra','Pikachu','Lucario'].entries())g.state.pokemonRecords.push({id:'mastery-target-'+i,name,trainerId:playerId,status:'Active',rosterType:'Active',naturalTier:'Safari',effectBuffs:[]});
 g.state.players.find(p=>p.id===playerId).inventory.push({id:'v3-reroll',name:'Reroll',type:'TOKEN',tokenDefinitionId:'reroll-token'});

 const values=[.6,.99],started=require('../victory-road-ledger').start(g,{playerId,expectedVersion:g.version,requestId:'start'},{now:'now',random:()=>values.shift()});assert.equal(started.ok,true,started.reason);g.victoryRoad=started.ledger;const roll=g.victoryRoad.rolls[0];Object.assign(roll,{gateAcceptedAt:'now',sliceId:'ranger-contract',stage:'reward-pending'});g.victoryRoad.events.push({type:'victory-road-slice-selected',rollId:roll.id,playerId,sliceId:roll.sliceId});store.write(file,g);
 await evaluate('loadBackendState({renderAfter:false})');await evaluate('document.querySelector("[data-game-ribbon=battlePhase]").click();renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-vr-command=accept-spin]")');await evaluate('document.querySelector("[data-vr-command=accept-spin]").click()');await waitUntil('!!document.querySelector("[data-vr-command=claim]")');
 await evaluate('document.querySelector("[data-vr-command=claim]").scrollIntoView({block:"center"})');const shot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,'../artifacts/v4-city10-ranger-contract-claim.png'),Buffer.from(shot.data,'base64'));
 await evaluate('document.querySelector("[data-vr-command=claim]").click()');await waitUntil('!!document.querySelector("[data-vr-command=undo-reward]")');const grant=store.read(file).state.temporaryActionGrants.find(x=>x.sourceId===roll.id);assert.equal(grant.type,'ranger-contract');assert.equal(grant.startsAtGym,g.state.gym+1);assert.equal(grant.expiresAfterGym,Math.min(9,g.state.gym+3));assert.equal(store.read(file).state.players.find(p=>p.id===playerId).balance,g.state.players.find(p=>p.id===playerId).balance);
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');await evaluate('renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-vr-command=undo-reward]")');await evaluate('document.querySelector("[data-vr-command=undo-reward]").click()');await waitUntil('!!document.querySelector("[data-vr-command=claim]")');assert.ok(!store.read(file).state.temporaryActionGrants.some(x=>x.id===grant.id));assertNoNewBrowserErrors(errorStart);
});


test('[V4-CITY10] City Graveyard License grants next-Gym access, reloads and reverses',async()=>{
 const marker='v4-city10-graveyard-license',errorStart=browserErrors.length;
 const gameId=await navigateProduction(controlStateFixture(marker),marker);await enableFixtureHost(gameId);await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation()');
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json'),g=store.read(file),playerId=g.state.activePlayerId;
 g.state.phaseState[`${g.state.series}:G${g.state.gym}`]={currentPhase:'battle-results',flowState:'victoryRoad'};g.state.interactionEvents=[];g.state.lingeringStatuses=[];
 g.state.gymResults=[{id:'v3-result',key:`${g.state.series}:G${g.state.gym}`,finalizedAt:'now',placements:g.state.players.map((p,i)=>({playerId:p.id,rank:p.id===playerId?1:i+2}))}];
 for(const [i,name] of ['Abra','Pikachu','Lucario'].entries())g.state.pokemonRecords.push({id:'mastery-target-'+i,name,trainerId:playerId,status:'Active',rosterType:'Active',naturalTier:'Safari',effectBuffs:[]});
 g.state.players.find(p=>p.id===playerId).inventory.push({id:'v3-reroll',name:'Reroll',type:'TOKEN',tokenDefinitionId:'reroll-token'});

 const values=[.6,.99],started=require('../victory-road-ledger').start(g,{playerId,expectedVersion:g.version,requestId:'start'},{now:'now',random:()=>values.shift()});assert.equal(started.ok,true,started.reason);g.victoryRoad=started.ledger;const roll=g.victoryRoad.rolls[0];Object.assign(roll,{gateAcceptedAt:'now',sliceId:'graveyard-license',stage:'reward-pending'});g.victoryRoad.events.push({type:'victory-road-slice-selected',rollId:roll.id,playerId,sliceId:roll.sliceId});store.write(file,g);
 await evaluate('loadBackendState({renderAfter:false})');await evaluate('document.querySelector("[data-game-ribbon=battlePhase]").click();renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-vr-command=accept-spin]")');await evaluate('document.querySelector("[data-vr-command=accept-spin]").click()');await waitUntil('!!document.querySelector("[data-vr-command=claim]")');
 await evaluate('document.querySelector("[data-vr-command=claim]").scrollIntoView({block:"center"})');const shot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,'../artifacts/v4-city10-graveyard-license-claim.png'),Buffer.from(shot.data,'base64'));
 await evaluate('document.querySelector("[data-vr-command=claim]").click()');await waitUntil('!!document.querySelector("[data-vr-command=undo-reward]")');const grant=store.read(file).state.temporaryActionGrants.find(x=>x.sourceId===roll.id);assert.equal(grant.type,'graveyard-license');assert.equal(grant.startsAtGym,g.state.gym+1);assert.equal(grant.expiresAfterGym,Math.min(9,g.state.gym+3));assert.equal(store.read(file).state.players.find(p=>p.id===playerId).balance,g.state.players.find(p=>p.id===playerId).balance);
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');await evaluate('renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-vr-command=undo-reward]")');await evaluate('document.querySelector("[data-vr-command=undo-reward]").click()');await waitUntil('!!document.querySelector("[data-vr-command=claim]")');assert.ok(!store.read(file).state.temporaryActionGrants.some(x=>x.id===grant.id));assertNoNewBrowserErrors(errorStart);
});


test('[V4-CITY11] City High Roller grants next-Gym access, reloads and reverses',async()=>{
 const marker='v4-city11',errorStart=browserErrors.length;
 const gameId=await navigateProduction(controlStateFixture(marker),marker);await enableFixtureHost(gameId);await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation()');
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json'),g=store.read(file),playerId=g.state.activePlayerId;
 g.state.phaseState[`${g.state.series}:G${g.state.gym}`]={currentPhase:'battle-results',flowState:'victoryRoad'};g.state.interactionEvents=[];g.state.lingeringStatuses=[];
 g.state.gymResults=[{id:'v3-result',key:`${g.state.series}:G${g.state.gym}`,finalizedAt:'now',placements:g.state.players.map((p,i)=>({playerId:p.id,rank:p.id===playerId?1:i+2}))}];
 for(const [i,name] of ['Abra','Pikachu','Lucario'].entries())g.state.pokemonRecords.push({id:'mastery-target-'+i,name,trainerId:playerId,status:'Active',rosterType:'Active',naturalTier:'Safari',effectBuffs:[]});
 g.state.players.find(p=>p.id===playerId).inventory.push({id:'v3-reroll',name:'Reroll',type:'TOKEN',tokenDefinitionId:'reroll-token'});

 const values=[.6,.99],started=require('../victory-road-ledger').start(g,{playerId,expectedVersion:g.version,requestId:'start'},{now:'now',random:()=>values.shift()});assert.equal(started.ok,true,started.reason);g.victoryRoad=started.ledger;const roll=g.victoryRoad.rolls[0];Object.assign(roll,{gateAcceptedAt:'now',sliceId:'high-roller',stage:'reward-pending'});g.victoryRoad.events.push({type:'victory-road-slice-selected',rollId:roll.id,playerId,sliceId:roll.sliceId});store.write(file,g);
 await evaluate('loadBackendState({renderAfter:false})');await evaluate('document.querySelector("[data-game-ribbon=battlePhase]").click();renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-vr-command=accept-spin]")');await evaluate('document.querySelector("[data-vr-command=accept-spin]").click()');await waitUntil('!!document.querySelector("[data-vr-command=claim]")');
 await evaluate('document.querySelector("[data-vr-command=claim]").scrollIntoView({block:"center"})');const shot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,'../artifacts/v4-city11-claim.png'),Buffer.from(shot.data,'base64'));
 await evaluate('document.querySelector("[data-vr-command=claim]").click()');await waitUntil('!!document.querySelector("[data-vr-command=undo-reward]")');const grant=store.read(file).state.temporaryActionGrants.find(x=>x.sourceId===roll.id);assert.equal(grant.type,'high-roller');assert.equal(grant.startsAtGym,g.state.gym+1);assert.equal(grant.expiresAfterGym,Math.min(9,g.state.gym+3));assert.equal(store.read(file).state.players.find(p=>p.id===playerId).balance,g.state.players.find(p=>p.id===playerId).balance);
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');await evaluate('renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-vr-command=undo-reward]")');await evaluate('document.querySelector("[data-vr-command=undo-reward]").click()');await waitUntil('!!document.querySelector("[data-vr-command=claim]")');assert.ok(!store.read(file).state.temporaryActionGrants.some(x=>x.id===grant.id));assertNoNewBrowserErrors(errorStart);
});



test('[V4-CITY12] City Headstart grants next-Gym access, reloads and reverses',async()=>{
 const marker='v4-city12',errorStart=browserErrors.length;
 const gameId=await navigateProduction(controlStateFixture(marker),marker);await enableFixtureHost(gameId);await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation()');
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json'),g=store.read(file),playerId=g.state.activePlayerId;
 g.state.phaseState[`${g.state.series}:G${g.state.gym}`]={currentPhase:'battle-results',flowState:'victoryRoad'};g.state.interactionEvents=[];g.state.lingeringStatuses=[];
 g.state.gymResults=[{id:'v3-result',key:`${g.state.series}:G${g.state.gym}`,finalizedAt:'now',placements:g.state.players.map((p,i)=>({playerId:p.id,rank:p.id===playerId?1:i+2}))}];
 for(const [i,name] of ['Abra','Pikachu','Lucario'].entries())g.state.pokemonRecords.push({id:'mastery-target-'+i,name,trainerId:playerId,status:'Active',rosterType:'Active',naturalTier:'Safari',effectBuffs:[]});
 g.state.players.find(p=>p.id===playerId).inventory.push({id:'v3-reroll',name:'Reroll',type:'TOKEN',tokenDefinitionId:'reroll-token'});

 const values=[.6,.99],started=require('../victory-road-ledger').start(g,{playerId,expectedVersion:g.version,requestId:'start'},{now:'now',random:()=>values.shift()});assert.equal(started.ok,true,started.reason);g.victoryRoad=started.ledger;const roll=g.victoryRoad.rolls[0];Object.assign(roll,{gateAcceptedAt:'now',sliceId:'headstart',stage:'reward-pending'});g.victoryRoad.events.push({type:'victory-road-slice-selected',rollId:roll.id,playerId,sliceId:roll.sliceId});store.write(file,g);
 await evaluate('loadBackendState({renderAfter:false})');await evaluate('document.querySelector("[data-game-ribbon=battlePhase]").click();renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-vr-command=accept-spin]")');await evaluate('document.querySelector("[data-vr-command=accept-spin]").click()');await waitUntil('!!document.querySelector("[data-vr-command=claim]")');
 await evaluate('document.querySelector("[data-vr-command=claim]").scrollIntoView({block:"center"})');const shot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,'../artifacts/v4-city12-claim.png'),Buffer.from(shot.data,'base64'));
 await evaluate('document.querySelector("[data-vr-command=claim]").click()');await waitUntil('!!document.querySelector("[data-vr-command=undo-reward]")');const grant=store.read(file).state.lingeringStatuses.find(x=>x.sourceEffectId===roll.id);assert.equal(grant.type,'victory-road-headstart');assert.equal(require('../provisional-declaration-runtime').actionAllowance(store.read(file).state,playerId,g.state.series,g.state.gym+1),4);assert.equal(store.read(file).state.players.find(p=>p.id===playerId).balance,g.state.players.find(p=>p.id===playerId).balance);
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');await evaluate('renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-vr-command=undo-reward]")');await evaluate('document.querySelector("[data-vr-command=undo-reward]").click()');await waitUntil('!!document.querySelector("[data-vr-command=claim]")');assert.ok(!store.read(file).state.lingeringStatuses.some(x=>x.id===grant.id));assertNoNewBrowserErrors(errorStart);
});



test('[V4-SANCTUARY1] saved Gate controls declare a Reroll and render its Live Referee response flow',async()=>{
 const marker='v4-sanctuary1',errorStart=browserErrors.length;
 const gameId=await navigateProduction(controlStateFixture(marker),marker);await enableFixtureHost(gameId);await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation()');
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json'),g=store.read(file),playerId=g.state.activePlayerId;
 g.state.phaseState[`${g.state.series}:G${g.state.gym}`]={currentPhase:'battle-results',flowState:'victoryRoad'};g.state.interactionEvents=[];g.state.lingeringStatuses=[];
 g.state.gymResults=[{id:'v3-result',key:`${g.state.series}:G${g.state.gym}`,finalizedAt:'now',placements:g.state.players.map((p,i)=>({playerId:p.id,rank:p.id===playerId?1:i+2}))}];
 for(const [i,name] of ['Abra','Pikachu','Lucario'].entries())g.state.pokemonRecords.push({id:'mastery-target-'+i,name,trainerId:playerId,status:'Active',rosterType:'Active',naturalTier:'Safari',effectBuffs:[]});
 g.state.players.find(p=>p.id===playerId).inventory.push({id:'v3-reroll',name:'Reroll',type:'TOKEN',tokenDefinitionId:'reroll-token'});
 const started=require('../victory-road-ledger').start(g,{playerId,expectedVersion:g.version,requestId:'start'},{now:'now',random:()=>.8});assert.equal(started.ok,true,started.reason);g.victoryRoad=started.ledger;const original=g.victoryRoad.rolls[0];original.gateAcceptedAt='now';Object.assign(original,{sliceId:'protection-package',stage:'reward-pending'});g.victoryRoad.events.push({type:'victory-road-slice-selected',rollId:original.id,playerId, sliceId:'protection-package'});store.write(file,g);
 await evaluate('loadBackendState({renderAfter:false})');await evaluate('state.activePage="battlePhase";render();document.querySelector("[data-vr-saved]").click()');
 await waitUntil('!!document.querySelector("[data-vr-command=accept-spin]")');await evaluate('document.querySelector("[data-vr-command=accept-spin]").click()');await waitUntil('!!document.querySelector("[data-vr-command=draw-token-draft]")');await evaluate('document.querySelector("[data-vr-command=draw-token-draft]").click()');await waitUntil('document.querySelector("[data-vr-command=reroll-spin]")?.dataset.spinStage==="token-draft"');
 await waitUntil('!!document.querySelector("[data-vr-command=reroll-spin]")');await evaluate('document.querySelector("[data-vr-command=reroll-spin]").click()');
 await waitUntil('state.interactionEvents.some(e=>e.payload?.victoryRoadRollId)');
 await evaluate('renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');
 await waitUntil('document.querySelector("[data-vr-spins]").textContent.includes("Resolve responses")');
 await evaluate('state.liveRefereeCollapsed=false;renderLiveRefereePanel()');
 assert.match(await evaluate('document.getElementById("liveRefereePanel").textContent'),/Reroll/);
 assert.equal(store.read(file).state.tokenConsumptions.filter(c=>c.tokenDefinitionId==='reroll-token').length,1);
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');await evaluate('renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');
 await waitUntil('document.querySelector("[data-vr-spins]").textContent.includes("Resolve responses")');assert.equal(await evaluate('!!document.querySelector("[data-vr-command=accept-spin]")'),false);
 for(let n=0;n<6;n++){
  if(await evaluate('state.interactionEvents.find(e=>e.payload?.victoryRoadRollId)?.status!=="open"'))break;
  if(await evaluate('getCurrentLivePrompt().priorityComplete'))break;
  await evaluate('liveRefereeQaSeat=getCurrentLivePrompt().currentPriorityPlayerId;state.liveRefereeSelectedPlayerId=liveRefereeQaSeat;state.liveRefereeScreen="play";state.liveRefereeCollapsed=false;renderLiveRefereePanel()');
  const before=await evaluate('state.interactionEvents.find(e=>e.payload?.victoryRoadRollId).responses.length');
  assert.equal(await evaluate('!!document.querySelector("[data-live-referee-no-response]")'),true,await evaluate('document.getElementById("liveRefereePanel").textContent'));
  await evaluate('document.querySelector("[data-live-referee-no-response]").click()');
  await waitUntil(`state.interactionEvents.find(e=>e.payload?.victoryRoadRollId).responses.length>${before}`);
 }
 await waitUntil('state.interactionEvents.find(e=>e.payload?.victoryRoadRollId)?.status==="resolved"');
 await evaluate('renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-vr-command=accept-spin]")');
 await evaluate('document.querySelector("[data-vr-command=accept-spin]").click()');
 await waitUntil('document.querySelector("[data-vr-spins]").textContent.includes("Offers accepted")');
 assert.equal(store.read(file).victoryRoad.rolls[0].tokenDraftRevision,2);assert.equal(store.read(file).postRollWindows.find(w=>w.source.stage==='token-draft').status,'accepted');const reward=store.read(file).victoryRoad.rolls[0].sliceId;
 assert.equal(store.read(file).victoryRoad.rolls[0].gateId,'sanctuary');
 assert.equal(reward,'protection-package');
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');
 assert.equal(store.read(file).victoryRoad.rolls[0].sliceId,reward);
 await evaluate('renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');await evaluate('document.querySelector("[data-game-ribbon=battlePhase]").click()');await evaluate('renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');await waitUntil('document.querySelectorAll("[data-vr-draft-choice]").length===5');await evaluate('[...document.querySelectorAll("[data-vr-draft-choice]")].slice(0,3).forEach(e=>e.click())');
 await evaluate('document.querySelector("[data-vr-draft-claim]").scrollIntoView({block:"center"})');const shot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,'../artifacts/v4-sanctuary1-choices.png'),Buffer.from(shot.data,'base64'));
 await evaluate('document.querySelector("[data-vr-draft-claim]").click()');await waitUntil('!!document.querySelector("[data-vr-command=undo-reward]")');const grant=store.read(file).victoryRoad.grants[0];assert.equal(grant.items.length,3);
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');await evaluate('renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-vr-command=undo-reward]")');await evaluate('document.querySelector("[data-vr-command=undo-reward]").click()');await waitUntil('!!document.querySelector("[data-vr-draft-claim]")');assert.ok(grant.items.every(item=>!store.read(file).state.players.some(p=>p.inventory.some(i=>i.id===item.id))));assertNoNewBrowserErrors(errorStart);
});



for(const sliceId of ['safe-haven'])test(`[V4-SAFEHAVEN] ${sliceId} choices apply, reload and reverse through production controls`,async()=>{
 const marker='v4-'+sliceId,errorStart=browserErrors.length,gameId=await navigateProduction(controlStateFixture(marker),marker);await enableFixtureHost(gameId);await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation()');
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json'),g=store.read(file),playerId=g.state.activePlayerId;
 if(sliceId==='power-level')g.state.gym=9;
 g.state.phaseState[`${g.state.series}:G${g.state.gym}`]={currentPhase:'battle-results',flowState:'victoryRoad'};g.state.interactionEvents=[];g.state.lingeringStatuses=[];
 g.state.gymResults=[{id:'training-result',key:`${g.state.series}:G${g.state.gym}`,finalizedAt:'now',placements:g.state.players.map((p,i)=>({playerId:p.id,rank:p.id===playerId?1:i+2}))}];
 const L=require('../victory-road-ledger'),draws=[.8,sliceId==='move-injection'?0:.99],start=L.start(g,{playerId,expectedVersion:g.version,requestId:'start'},{now:'now',random:()=>draws.shift()});assert.equal(start.ok,true,start.reason);g.victoryRoad=start.ledger;
 const selected=L.select(g,{playerId,rollId:start.roll.id,expectedVersion:g.version,requestId:'select'},{now:'now',eligibility:()=>true,random:()=>.01});assert.equal(selected.ok,true,selected.reason);g.victoryRoad=selected.ledger;assert.equal(selected.roll.sliceId,sliceId);store.write(file,g);
 await evaluate('loadBackendState({renderAfter:false})');await evaluate('state.activePage="battlePhase";render();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-training-pokemon]")');
 const targetCount=Math.min(3,await evaluate('document.querySelectorAll("[data-training-pokemon]").length'));for(let i=0;i<targetCount;i++){
  await evaluate('document.querySelectorAll("[data-training-pokemon]")['+i+'].click()');
 }
 await evaluate('document.querySelector("[data-vr-training]").scrollIntoView({block:"center"})');const choicesShot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,`../artifacts/v4-${sliceId}-choices.png`),Buffer.from(choicesShot.data,'base64'));
 await evaluate('document.querySelector("[data-training-confirm]").click()');await waitUntil('!!document.querySelector("[data-training-undo]")');
 const awarded=store.read(file),grant=awarded.victoryRoad.grants[0];assert.equal(grant.choices.length,targetCount);assert.equal(awarded.victoryRoad.rolls[0].rewardStatus,'completed');
 await evaluate('document.querySelector("[data-vr-training]").scrollIntoView({block:"center"})');const shot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,`../artifacts/v4-${sliceId}.png`),Buffer.from(shot.data,'base64'));
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');await evaluate('renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-training-undo]")');
 if(sliceId==='move-injection'){
  await evaluate('document.querySelector("[data-vr-claims] input").click();document.querySelector("[data-vr-command=choose-shiny]").click()');await waitUntil('state.pokemonRecords.some(p=>p.shinySourceId)');
  // Reopen the saved result after the cosmetic completes: training undo is
  // dependency-aware and must not silently remove a later Shiny decision.
  await waitUntil('!!document.querySelector("[data-vr-command=undo-shiny]")');await evaluate('document.querySelector("[data-vr-command=undo-shiny]").click()');await waitUntil('!state.pokemonRecords.some(p=>p.shinySourceId)');
  await evaluate('loadBackendState({renderAfter:false})');await evaluate('renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-training-undo]")');
 }
 await evaluate('document.querySelector("[data-training-undo]").click()');await waitUntil('!!document.querySelector("[data-training-confirm]")');
 const undone=store.read(file);assert.equal(undone.victoryRoad.rolls[0].rewardStatus,'pending');for(const p of grant.trainingPatch.before)assert.deepEqual(undone.state.pokemonRecords.find(r=>r.id===p.id),p);assertNoNewBrowserErrors(errorStart);
});

for(const sliceId of ['protective-custody'])test(`[V4-CUSTODY] ${sliceId} choices apply, reload and reverse through production controls`,async()=>{
 const marker='v4-'+sliceId,errorStart=browserErrors.length,gameId=await navigateProduction(controlStateFixture(marker),marker);await enableFixtureHost(gameId);await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation()');
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json'),g=store.read(file),playerId=g.state.activePlayerId;
 if(sliceId==='power-level')g.state.gym=9;
 g.state.phaseState[`${g.state.series}:G${g.state.gym}`]={currentPhase:'battle-results',flowState:'victoryRoad'};g.state.interactionEvents=[];g.state.lingeringStatuses=[];
 g.state.gymResults=[{id:'training-result',key:`${g.state.series}:G${g.state.gym}`,finalizedAt:'now',placements:g.state.players.map((p,i)=>({playerId:p.id,rank:p.id===playerId?1:i+2}))}];
 const L=require('../victory-road-ledger'),draws=[.8,sliceId==='move-injection'?0:.99],start=L.start(g,{playerId,expectedVersion:g.version,requestId:'start'},{now:'now',random:()=>draws.shift()});assert.equal(start.ok,true,start.reason);g.victoryRoad=start.ledger;
 const selected=L.select(g,{playerId,rollId:start.roll.id,expectedVersion:g.version,requestId:'select'},{now:'now',eligibility:()=>true,random:()=>.8});assert.equal(selected.ok,true,selected.reason);g.victoryRoad=selected.ledger;assert.equal(selected.roll.sliceId,sliceId);store.write(file,g);
 await evaluate('loadBackendState({renderAfter:false})');await evaluate('state.activePage="battlePhase";render();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-training-pokemon]")');
 const targetCount=Math.min(1,await evaluate('document.querySelectorAll("[data-training-pokemon]").length'));for(let i=0;i<targetCount;i++){
  await evaluate('document.querySelectorAll("[data-training-pokemon]")['+i+'].click()');
 }
 await evaluate('document.querySelector("[data-vr-training]").scrollIntoView({block:"center"})');const choicesShot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,`../artifacts/v4-${sliceId}-choices.png`),Buffer.from(choicesShot.data,'base64'));
 await evaluate('document.querySelector("[data-training-confirm]").click()');await waitUntil('!!document.querySelector("[data-training-undo]")');
 const awarded=store.read(file),grant=awarded.victoryRoad.grants[0];assert.equal(grant.choices.length,targetCount);assert.equal(awarded.victoryRoad.rolls[0].rewardStatus,'completed');
 await evaluate('document.querySelector("[data-vr-training]").scrollIntoView({block:"center"})');const shot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,`../artifacts/v4-${sliceId}.png`),Buffer.from(shot.data,'base64'));
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');await evaluate('renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-training-undo]")');
 if(sliceId==='move-injection'){
  await evaluate('document.querySelector("[data-vr-claims] input").click();document.querySelector("[data-vr-command=choose-shiny]").click()');await waitUntil('state.pokemonRecords.some(p=>p.shinySourceId)');
  // Reopen the saved result after the cosmetic completes: training undo is
  // dependency-aware and must not silently remove a later Shiny decision.
  await waitUntil('!!document.querySelector("[data-vr-command=undo-shiny]")');await evaluate('document.querySelector("[data-vr-command=undo-shiny]").click()');await waitUntil('!state.pokemonRecords.some(p=>p.shinySourceId)');
  await evaluate('loadBackendState({renderAfter:false})');await evaluate('renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-training-undo]")');
 }
 await evaluate('document.querySelector("[data-training-undo]").click()');await waitUntil('!!document.querySelector("[data-training-confirm]")');
 const undone=store.read(file);assert.equal(undone.victoryRoad.rolls[0].rewardStatus,'pending');for(const p of grant.trainingPatch.before)assert.deepEqual(undone.state.pokemonRecords.find(r=>r.id===p.id),p);assertNoNewBrowserErrors(errorStart);
});

test('[V4-INSURANCE-CHOICE] [BROWSER-012] production two-target selection, authoritative release and reload',async()=>{
 const errorStart=browserErrors.length,marker='browser-insurance-choice';
 const state={...controlStateFixture(marker),perkSystem:{},gym:3};state.phaseState={'Kanto:G3':{currentPhase:'action'}};
 state.players.forEach(p=>{p.balance=5000;p.badgePoints=20;});
 state.players.find(p=>p.id==='gold').inventory.push({id:'revenge-browser',name:'Revenge',type:'TOKEN',tokenDefinitionId:'revenge'});
 const gameId=await navigateProduction(state,marker),store=require('../game-record-store').createStore();
 const file=path.join(server.dataDir,'games',gameId+'.json'),game=store.read(file);
 require('./revenge-test-fixture').prepare(game,'gold','red');
 const usersPath=path.join(server.dataDir,'users.json'),users=JSON.parse(fs.readFileSync(usersPath,'utf8'));
 users.users.push({id:'insurance-host',loginId:'insurance-host',displayName:'Revenge QA',role:'admin',gameIds:[gameId],passwordSalt:'salt',passwordHash:require('node:crypto').createHash('sha256').update('salt:password').digest('hex')});fs.writeFileSync(usersPath,JSON.stringify(users));
 game.members=[{userId:'insurance-host',role:'owner'}];game.state.players.find(p=>p.id==='gold').siteUserId='insurance-host';game.state.testingTools={...game.state.testingTools,freeMode:true};
 game.state.lingeringStatuses.push({id:'revenge-payday',type:'payday',status:'active',series:'Kanto',gym:3,targetPlayerId:'red'});
 game.state.lingeringStatuses.push(require('../insurance-policy').apply({...game.state,gym:2},{id:'insurance-browser',playerId:'red'},'award').effect);
 store.write(file,game);
 await evaluate('fetch("/api/users/login",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({loginId:"insurance-host",password:"password"})}).then(r=>r.json())');
 await evaluate('loadSiteShellData()');await evaluate('loadBackendState({renderAfter:false})');
 assert.ok(await evaluate("currentPrivateGameplayView().revengeOptions.find(r=>r.playerId==='gold').offenders.length"));
 assert.equal(await evaluate("getUsableEffectsForContext({playerId:'gold'}).groups.some(g=>g.definition.id==='revenge')"),true);
 await evaluate("claimProvisionalEffect({playerId:'gold',inventoryRecordId:'revenge-browser',effectContractId:'revenge'})");
 assert.ok(await evaluate("document.querySelectorAll('[data-surging-toggle]').length"));
 await evaluate("document.querySelector('[data-surging-toggle=\"red-revenge-0\"]').click()");
 await evaluate("document.querySelector('[data-surging-toggle=\"red-revenge-1\"]').click()");
 assert.deepEqual(await evaluate("liveRefereeEffectDraftFromForm(document.querySelector('[data-live-referee-effect-form]')).targetPokemonIds"),['red-revenge-0','red-revenge-1']);
 const shot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,'../artifacts/v4-insurance-declaration.png'),Buffer.from(shot.data,'base64'));
 const anonymous=await fetch(server.baseUrl+'/api/games/'+gameId+'/provisional-declarations',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({declaringPlayerId:'gold',inventoryRecordId:'revenge-browser',effectContractId:'revenge',expectedVersion:0})});assert.ok([401,403].includes(anonymous.status));
 await evaluate('window.confirm=()=>true');const activity=await evaluate('confirmProvisionalDeclaration()');assert.equal(activity.payload.serverRefereeOwned,true);
 await evaluate('(async()=>{for(let i=0;i<12;i++){const a=state.interactionEvents.find(e=>e.id==='+JSON.stringify(activity.id)+'),p=currentInteractionPromptPriority(a,currentInteractionPromptStep(a),state);if(p.complete||a.status==="resolved")return;await handleLiveTablePass(a.id,p.currentPriorityPlayerId);}throw Error("priority incomplete");})()');
 await waitUntil('!!document.querySelector("[data-insurance-pokemon]")');
 await reloadProduction(marker);await evaluate('(async()=>{await loadBackendState({renderAfter:false});state.liveRefereeCollapsed=false;renderLiveRefereePanel();})()');await waitUntil('document.getElementById("gameHydrationScreen").classList.contains("hidden") && !!document.querySelector("[data-insurance-pokemon]")');
 assert.equal(await evaluate("state.pokemonRecords.filter(p=>p.status==='Released').length"),0);
 await evaluate('document.querySelectorAll("[data-insurance-pokemon]")[1].click()');
 const insuranceShot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,'../artifacts/v4-insurance-choice.png'),Buffer.from(insuranceShot.data,'base64'));
 await evaluate('document.querySelector("[data-insurance-confirm]").click()');
 await waitUntil('state.interactionEvents.find(e=>e.id==='+JSON.stringify(activity.id)+').status==="resolved"');
 assert.equal(await evaluate("state.pokemonRecords.find(p=>p.id==='red-revenge-1').status"),'Active');
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');
 assert.equal(await evaluate("state.pokemonRecords.find(p=>p.id==='red-revenge-0').status"),'Released');
 assert.equal(await evaluate("state.players.find(p=>p.id==='red').inventory.some(i=>i.id==='red-item-0')"),false);
 assert.equal(await evaluate("state.players.find(p=>p.id==='gold').balance"),4000);
 const delivered=await evaluate('fetch("/api/games/'+gameId+'/state").then(r=>r.json())');assert.equal(delivered.game?.revengeSources,undefined);assert.equal(delivered.revengeSources,undefined);
 const saved=store.read(file);assert.equal(saved.revengeSources[activity.id].equipment.length,2);assert.equal(saved.state.log.filter(r=>r.linkedEventId===activity.id&&r.type==='interaction-resolved').length,1);
 const decision=saved.undoFoundation.decisions.findLast(d=>d.activityId===activity.id);
 assert.ok(decision);await evaluate('sendUndoCommand("undo",'+JSON.stringify(decision.id)+')');
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');
 assert.equal(await evaluate("state.pokemonRecords.find(p=>p.id==='red-revenge-0').status"),'Active');
 assert.equal(await evaluate("state.players.find(p=>p.id==='red').inventory.filter(i=>i.id==='red-item-0'||i.id==='red-item-1').length"),2);
 assertNoNewBrowserErrors(errorStart);
});


test('[V4-INSURANCE-REWARD] production collection, reload and reward undo',async()=>{
 const marker='v4-insurance-reward',errorStart=browserErrors.length,gameId=await navigateProduction(controlStateFixture(marker),marker);await enableFixtureHost(gameId);await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation()');
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json'),g=store.read(file),playerId=g.state.activePlayerId;
 g.state.phaseState[g.state.series+':G'+g.state.gym]={currentPhase:'battle-results',flowState:'victoryRoad'};g.state.interactionEvents=[];g.state.lingeringStatuses=[];
 g.state.gymResults=[{id:'insurance-result',key:g.state.series+':G'+g.state.gym,finalizedAt:'now',placements:g.state.players.map((p,i)=>({playerId:p.id,rank:p.id===playerId?1:i+2}))}];
 const L=require('../victory-road-ledger'),draws=[.8,.99],start=L.start(g,{playerId,expectedVersion:g.version,requestId:'start'},{now:'now',random:()=>draws.shift()});assert.equal(start.ok,true,start.reason);g.victoryRoad=start.ledger;
 const selected=L.select(g,{playerId,rollId:start.roll.id,expectedVersion:g.version,requestId:'select'},{now:'now',eligibility:()=>true,random:()=>.15});assert.equal(selected.ok,true,selected.reason);g.victoryRoad=selected.ledger;assert.equal(selected.roll.sliceId,'insurance-policy');g.victoryRoad.rolls[0].gateAcceptedAt='now';g.victoryRoad.rolls[0].sliceAcceptedAt='now';store.write(file,g);
 await evaluate('loadBackendState({renderAfter:false})');await evaluate('state.activePage="battlePhase";render();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-vr-command=claim]")');
 await evaluate('document.querySelector("[data-vr-command=claim]").click()');await waitUntil('!!document.querySelector("[data-vr-command=undo-reward]")');assert.equal(store.read(file).state.lingeringStatuses.filter(s=>s.type==='victory-road-insurance-policy').length,1);
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');await evaluate('renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-vr-command=undo-reward]")');
 await evaluate('document.querySelector("[data-vr-command=undo-reward]").click()');await waitUntil('!!document.querySelector("[data-vr-command=claim]")');assert.equal(store.read(file).state.lingeringStatuses.filter(s=>s.type==='victory-road-insurance-policy').length,0);assertNoNewBrowserErrors(errorStart);
});

test('[V4-GUARDIAN-CHOICE] [BROWSER-012] production two-target selection, authoritative release and reload',async()=>{
 const errorStart=browserErrors.length,marker='browser-guardian-choice';
 const state={...controlStateFixture(marker),perkSystem:{},gym:3};state.phaseState={'Kanto:G3':{currentPhase:'action'}};
 state.players.forEach(p=>{p.balance=5000;p.badgePoints=20;});
 state.players.find(p=>p.id==='gold').inventory.push({id:'revenge-browser',name:'Revenge',type:'TOKEN',tokenDefinitionId:'revenge'});
 const gameId=await navigateProduction(state,marker),store=require('../game-record-store').createStore();
 const file=path.join(server.dataDir,'games',gameId+'.json'),game=store.read(file);
 require('./revenge-test-fixture').prepare(game,'gold','red');
 const usersPath=path.join(server.dataDir,'users.json'),users=JSON.parse(fs.readFileSync(usersPath,'utf8'));
 users.users.push({id:'guardian-host',loginId:'guardian-host',displayName:'Revenge QA',role:'admin',gameIds:[gameId],passwordSalt:'salt',passwordHash:require('node:crypto').createHash('sha256').update('salt:password').digest('hex')});fs.writeFileSync(usersPath,JSON.stringify(users));
 game.members=[{userId:'guardian-host',role:'owner'}];game.state.players.find(p=>p.id==='gold').siteUserId='guardian-host';game.state.testingTools={...game.state.testingTools,freeMode:true};
 game.state.lingeringStatuses.push({id:'revenge-payday',type:'payday',status:'active',series:'Kanto',gym:3,targetPlayerId:'red'});
 game.state.lingeringStatuses.push(require('../guardian-angel').apply({...game.state,gym:2},{id:'guardian-browser',playerId:'red'},'award').effect);
 store.write(file,game);
 await evaluate('fetch("/api/users/login",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({loginId:"guardian-host",password:"password"})}).then(r=>r.json())');
 await evaluate('loadSiteShellData()');await evaluate('loadBackendState({renderAfter:false})');
 assert.ok(await evaluate("currentPrivateGameplayView().revengeOptions.find(r=>r.playerId==='gold').offenders.length"));
 assert.equal(await evaluate("getUsableEffectsForContext({playerId:'gold'}).groups.some(g=>g.definition.id==='revenge')"),true);
 await evaluate("claimProvisionalEffect({playerId:'gold',inventoryRecordId:'revenge-browser',effectContractId:'revenge'})");
 assert.ok(await evaluate("document.querySelectorAll('[data-surging-toggle]').length"));
 await evaluate("document.querySelector('[data-surging-toggle=\"red-revenge-0\"]').click()");
 await evaluate("document.querySelector('[data-surging-toggle=\"red-revenge-1\"]').click()");
 assert.deepEqual(await evaluate("liveRefereeEffectDraftFromForm(document.querySelector('[data-live-referee-effect-form]')).targetPokemonIds"),['red-revenge-0','red-revenge-1']);
 const shot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,'../artifacts/v4-guardian-declaration.png'),Buffer.from(shot.data,'base64'));
 const anonymous=await fetch(server.baseUrl+'/api/games/'+gameId+'/provisional-declarations',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({declaringPlayerId:'gold',inventoryRecordId:'revenge-browser',effectContractId:'revenge',expectedVersion:0})});assert.ok([401,403].includes(anonymous.status));
 await evaluate('window.confirm=()=>true');const activity=await evaluate('confirmProvisionalDeclaration()');assert.equal(activity.payload.serverRefereeOwned,true);
 await evaluate('(async()=>{for(let i=0;i<12;i++){const a=state.interactionEvents.find(e=>e.id==='+JSON.stringify(activity.id)+'),p=currentInteractionPromptPriority(a,currentInteractionPromptStep(a),state);if(p.complete||a.status==="resolved")return;await handleLiveTablePass(a.id,p.currentPriorityPlayerId);}throw Error("priority incomplete");})()');
 await waitUntil('!!document.querySelector("[data-insurance-pokemon]")');
 await reloadProduction(marker);await evaluate('(async()=>{await loadBackendState({renderAfter:false});state.liveRefereeCollapsed=false;renderLiveRefereePanel();})()');await waitUntil('document.getElementById("gameHydrationScreen").classList.contains("hidden") && !!document.querySelector("[data-insurance-pokemon]")');
 assert.equal(await evaluate("state.pokemonRecords.filter(p=>p.status==='Released').length"),0);
 await evaluate('document.querySelectorAll("[data-insurance-pokemon]")[1].click()');
 const insuranceShot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,'../artifacts/v4-guardian-choice.png'),Buffer.from(insuranceShot.data,'base64'));
 await evaluate('document.querySelector("[data-insurance-confirm]").click()');
 await waitUntil('state.interactionEvents.find(e=>e.id==='+JSON.stringify(activity.id)+').status==="resolved"');
 assert.equal(await evaluate("state.pokemonRecords.find(p=>p.id==='red-revenge-1').status"),'Active');
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');
 assert.equal(await evaluate("state.pokemonRecords.find(p=>p.id==='red-revenge-0').status"),'Released');
 assert.equal(await evaluate("state.players.find(p=>p.id==='red').inventory.some(i=>i.id==='red-item-0')"),false);
 assert.equal(await evaluate("state.players.find(p=>p.id==='gold').balance"),4000);
 const delivered=await evaluate('fetch("/api/games/'+gameId+'/state").then(r=>r.json())');assert.equal(delivered.game?.revengeSources,undefined);assert.equal(delivered.revengeSources,undefined);
 const saved=store.read(file);assert.equal(saved.revengeSources[activity.id].equipment.length,2);assert.equal(saved.state.log.filter(r=>r.linkedEventId===activity.id&&r.type==='interaction-resolved').length,1);
 const decision=saved.undoFoundation.decisions.findLast(d=>d.activityId===activity.id);
 assert.ok(decision);await evaluate('sendUndoCommand("undo",'+JSON.stringify(decision.id)+')');
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');
 assert.equal(await evaluate("state.pokemonRecords.find(p=>p.id==='red-revenge-0').status"),'Active');
 assert.equal(await evaluate("state.players.find(p=>p.id==='red').inventory.filter(i=>i.id==='red-item-0'||i.id==='red-item-1').length"),2);
 assertNoNewBrowserErrors(errorStart);
});


test('[V4-GUARDIAN-REWARD] production collection, reload and reward undo',async()=>{
 const marker='v4-guardian-reward',errorStart=browserErrors.length,gameId=await navigateProduction(controlStateFixture(marker),marker);await enableFixtureHost(gameId);await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation()');
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json'),g=store.read(file),playerId=g.state.activePlayerId;
 g.state.phaseState[g.state.series+':G'+g.state.gym]={currentPhase:'battle-results',flowState:'victoryRoad'};g.state.interactionEvents=[];g.state.lingeringStatuses=[];
 g.state.gymResults=[{id:'guardian-result',key:g.state.series+':G'+g.state.gym,finalizedAt:'now',placements:g.state.players.map((p,i)=>({playerId:p.id,rank:p.id===playerId?1:i+2}))}];
 const L=require('../victory-road-ledger'),draws=[.8,.99],start=L.start(g,{playerId,expectedVersion:g.version,requestId:'start'},{now:'now',random:()=>draws.shift()});assert.equal(start.ok,true,start.reason);g.victoryRoad=start.ledger;
 const selected=L.select(g,{playerId,rollId:start.roll.id,expectedVersion:g.version,requestId:'select'},{now:'now',eligibility:()=>true,random:()=>.25});assert.equal(selected.ok,true,selected.reason);g.victoryRoad=selected.ledger;assert.equal(selected.roll.sliceId,'guardian-angel');g.victoryRoad.rolls[0].gateAcceptedAt='now';g.victoryRoad.rolls[0].sliceAcceptedAt='now';store.write(file,g);
 await evaluate('loadBackendState({renderAfter:false})');await evaluate('state.activePage="battlePhase";render();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-vr-command=claim]")');
 await evaluate('document.querySelector("[data-vr-command=claim]").click()');await waitUntil('!!document.querySelector("[data-vr-command=undo-reward]")');assert.equal(store.read(file).state.lingeringStatuses.filter(s=>s.type==='victory-road-guardian-angel').length,1);
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');await evaluate('renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-vr-command=undo-reward]")');
 await evaluate('document.querySelector("[data-vr-command=undo-reward]").click()');await waitUntil('!!document.querySelector("[data-vr-command=claim]")');assert.equal(store.read(file).state.lingeringStatuses.filter(s=>s.type==='victory-road-guardian-angel').length,0);assertNoNewBrowserErrors(errorStart);
});

test('[V4-WITNESS-REWARD] production collection, reload and reward undo',async()=>{
 const marker='v4-witness-reward',errorStart=browserErrors.length,gameId=await navigateProduction(controlStateFixture(marker),marker);await enableFixtureHost(gameId);await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation()');
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json'),g=store.read(file),playerId=g.state.activePlayerId;
 g.state.phaseState[g.state.series+':G'+g.state.gym]={currentPhase:'battle-results',flowState:'victoryRoad'};g.state.interactionEvents=[];g.state.lingeringStatuses=[];
 g.state.gymResults=[{id:'guardian-result',key:g.state.series+':G'+g.state.gym,finalizedAt:'now',placements:g.state.players.map((p,i)=>({playerId:p.id,rank:p.id===playerId?1:i+2}))}];
 const L=require('../victory-road-ledger'),draws=[.8,.99],start=L.start(g,{playerId,expectedVersion:g.version,requestId:'start'},{now:'now',random:()=>draws.shift()});assert.equal(start.ok,true,start.reason);g.victoryRoad=start.ledger;
 const selected=L.select(g,{playerId,rollId:start.roll.id,expectedVersion:g.version,requestId:'select'},{now:'now',eligibility:()=>true,random:()=>.99});assert.equal(selected.ok,true,selected.reason);g.victoryRoad=selected.ledger;assert.equal(selected.roll.sliceId,'witness-protection');g.victoryRoad.rolls[0].gateAcceptedAt='now';g.victoryRoad.rolls[0].sliceAcceptedAt='now';store.write(file,g);
 await evaluate('loadBackendState({renderAfter:false})');await evaluate('state.activePage="battlePhase";render();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-vr-command=claim]")');
 await evaluate('document.querySelector("[data-vr-command=claim]").click()');await waitUntil('!!document.querySelector("[data-vr-command=undo-reward]")');assert.equal(store.read(file).state.lingeringStatuses.filter(s=>s.type==='victory-road-witness-protection').length,1);
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');await evaluate('renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-vr-command=undo-reward]")');
 await evaluate('document.querySelector("[data-vr-command=undo-reward]").click()');await waitUntil('!!document.querySelector("[data-vr-command=claim]")');assert.equal(store.read(file).state.lingeringStatuses.filter(s=>s.type==='victory-road-witness-protection').length,0);assertNoNewBrowserErrors(errorStart);
});

test('[V4-SANCTUARY-COMBINED] normal Gate draw and reward Reroll use separate production windows',async()=>{
 const marker='v4-sanctuary-combined',errorStart=browserErrors.length;
 const gameId=await navigateProduction(controlStateFixture(marker),marker);await enableFixtureHost(gameId);await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation()');
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json'),g=store.read(file),playerId=g.state.activePlayerId;
 g.state.phaseState[`${g.state.series}:G${g.state.gym}`]={currentPhase:'battle-results',flowState:'victoryRoad'};g.state.interactionEvents=[];g.state.lingeringStatuses=[];
 g.state.gymResults=[{id:'v3-result',key:`${g.state.series}:G${g.state.gym}`,finalizedAt:'now',placements:g.state.players.map((p,i)=>({playerId:p.id,rank:p.id===playerId?1:i+2}))}];
 for(const [i,name] of ['Abra','Pikachu','Lucario'].entries())g.state.pokemonRecords.push({id:'mastery-target-'+i,name,trainerId:playerId,status:'Active',rosterType:'Active',naturalTier:'Safari',effectBuffs:[]});
 g.state.players.find(p=>p.id===playerId).inventory.push({id:'v3-reroll',name:'Reroll',type:'TOKEN',tokenDefinitionId:'reroll-token'});
 const started=require('../victory-road-ledger').start(g,{playerId,expectedVersion:g.version,requestId:'start'},{now:'now',random:()=>.8});assert.equal(started.ok,true,started.reason);g.victoryRoad=started.ledger;const original=g.victoryRoad.rolls[0];assert.equal(original.gateId,'sanctuary');store.write(file,g);
 await evaluate('loadBackendState({renderAfter:false})');await evaluate('state.activePage="battlePhase";render();document.querySelector("[data-vr-saved]").click()');

 await waitUntil('document.querySelector("[data-vr-command=accept-spin]")?.dataset.spinStage==="gate"');
 await evaluate('document.querySelector("[data-vr-command=accept-spin]").click()');
 await waitUntil('!!document.querySelector("[data-vr-command=draw-reward]")');
 await evaluate('document.querySelector("[data-vr-command=draw-reward]").click()');
 await waitUntil('document.querySelector("[data-vr-command=reroll-spin]")?.dataset.spinStage==="slice"');
 const shiny=store.read(file).victoryRoad.rolls[0].shiny;

 await waitUntil('!!document.querySelector("[data-vr-command=reroll-spin]")');await evaluate('document.querySelector("[data-vr-command=reroll-spin]").click()');
 await waitUntil('state.interactionEvents.some(e=>e.payload?.victoryRoadRollId)');
 await evaluate('renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');
 await waitUntil('document.querySelector("[data-vr-spins]").textContent.includes("Resolve responses")');
 await evaluate('state.liveRefereeCollapsed=false;renderLiveRefereePanel()');
 assert.match(await evaluate('document.getElementById("liveRefereePanel").textContent'),/Reroll/);
 assert.equal(store.read(file).state.tokenConsumptions.filter(c=>c.tokenDefinitionId==='reroll-token').length,1);
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');await evaluate('renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');
 await waitUntil('document.querySelector("[data-vr-spins]").textContent.includes("Resolve responses")');assert.equal(await evaluate('!!document.querySelector("[data-vr-command=accept-spin]")'),false);
 for(let n=0;n<6;n++){
  if(await evaluate('state.interactionEvents.find(e=>e.payload?.victoryRoadRollId)?.status!=="open"'))break;
  if(await evaluate('getCurrentLivePrompt().priorityComplete'))break;
  await evaluate('liveRefereeQaSeat=getCurrentLivePrompt().currentPriorityPlayerId;state.liveRefereeSelectedPlayerId=liveRefereeQaSeat;state.liveRefereeScreen="play";state.liveRefereeCollapsed=false;renderLiveRefereePanel()');
  const before=await evaluate('state.interactionEvents.find(e=>e.payload?.victoryRoadRollId).responses.length');
  assert.equal(await evaluate('!!document.querySelector("[data-live-referee-no-response]")'),true,await evaluate('document.getElementById("liveRefereePanel").textContent'));
  await evaluate('document.querySelector("[data-live-referee-no-response]").click()');
  await waitUntil(`state.interactionEvents.find(e=>e.payload?.victoryRoadRollId).responses.length>${before}`);
 }
 await waitUntil('state.interactionEvents.find(e=>e.payload?.victoryRoadRollId)?.status==="resolved"');
 await evaluate('renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-vr-command=accept-spin]")');
 await evaluate('document.querySelector("[data-vr-command=accept-spin]").click()');

 await waitUntil('!document.querySelector("[data-vr-spins] [data-vr-command=accept-spin]")');
 const accepted=store.read(file).victoryRoad.rolls[0];assert.ok(accepted.sliceAcceptedAt);assert.equal(accepted.sliceRevision,2);assert.equal(accepted.shiny,shiny);assert.equal(accepted.gateId,'sanctuary');
 assert.equal(store.read(file).postRollWindows.find(w=>w.source.stage==='slice').status,'accepted');
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');assert.equal(store.read(file).victoryRoad.rolls[0].sliceId,accepted.sliceId);
 assert.equal((store.read(file).victoryRoad.grants||[]).length,0);assertNoNewBrowserErrors(errorStart);
});

test('[V4-CONTROL1] Control Package accepts, banks ordinary Tokens, reloads and undoes',async()=>{
 const pack=true;
 const marker='v4-control1',errorStart=browserErrors.length;
 const gameId=await navigateProduction(controlStateFixture(marker),marker);await enableFixtureHost(gameId);
 await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation()');
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json'),g=store.read(file),playerId=g.state.activePlayerId;
 g.state.phaseState[`${g.state.series}:G${g.state.gym}`]={currentPhase:'battle-results',flowState:'victoryRoad'};
 g.state.interactionEvents=[];g.state.lingeringStatuses=[];
 g.state.gymResults=[{id:'v2-result',key:`${g.state.series}:G${g.state.gym}`,finalizedAt:'2026-11-21T00:00:00Z',placements:g.state.players.map((p,i)=>({playerId:p.id,rank:p.id===playerId?2:i+3}))}];
 const initialBadges=Number(g.state.players.find(p=>p.id===playerId).badgePoints||0);
 const L=require('../victory-road-ledger'),values=[(()=>{let n=0;for(const p of require('../victory-road-runtime').gatePool(2)){if(p.id==='control')break;n+=p.weight;}return (n+.01)/100;})(),0];
 const start=L.start(g,{playerId,expectedVersion:g.version,requestId:'v2-start'},{now:'2026-11-21T00:00:01Z',random:()=>values.shift()});assert.equal(start.ok,true,start.reason);g.victoryRoad=start.ledger;
 const selected=L.select(g,{playerId,rollId:start.roll.id,expectedVersion:g.version,requestId:'v2-select'},{now:'2026-11-21T00:00:02Z',eligibility:()=>true,random:()=>0});assert.equal(selected.ok,true,selected.reason);g.victoryRoad=selected.ledger;assert.equal(selected.roll.gateId,'control');assert.equal(selected.roll.sliceId,'control-package');g.victoryRoad.rolls[0].gateAcceptedAt='now';store.write(file,g);
 await evaluate('loadBackendState({renderAfter:false});');await evaluate('renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');
 await waitUntil('!!document.querySelector("[data-vr-command=accept-spin]")');await evaluate('document.querySelector("[data-vr-command=accept-spin]").click()');
 await waitUntil('!!document.querySelector("[data-vr-command=claim]")');await evaluate('document.querySelector("[data-vr-command=claim]").click()');
 await waitUntil('!!document.querySelector("[data-vr-command=undo-reward]")');
 if(pack){const player=store.read(file).state.players.find(p=>p.id===playerId);assert.equal(Number(player.badgePoints||0),initialBadges);assert.deepEqual(player.inventory.filter(i=>i.sourceId===start.roll.id).map(i=>i.tokenDefinitionId),['extra-ban-token','unban-token']);}
 await evaluate('state.activePage="battlePhase";render();document.querySelector("[data-vr-saved]").click()');
 await waitUntil('!!document.querySelector("[data-vr-command=undo-reward]")');
 await evaluate('document.querySelector(".vr-claim").scrollIntoView({block:"center"})');
 const shot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,`../artifacts/v4-control1-picker.png`),Buffer.from(shot.data,'base64'));
 await evaluate('document.querySelector(".vr-shiny-grid input").click();document.querySelector("[data-vr-command=choose-shiny]").click()');
 await waitUntil('state.pokemonRecords.some(p=>p.shinySourceId)');
 await reloadProduction(marker);await evaluate('renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');
 await waitUntil('!!document.querySelector("[data-vr-command=undo-shiny]")');
 assert.equal(await evaluate('state.pokemonRecords.filter(p=>p.shinySourceId).length'),1);
 await evaluate('document.querySelector("[data-vr-command=undo-shiny]").click()');await waitUntil('!state.pokemonRecords.some(p=>p.shinySourceId)');
 assert.equal(store.read(file).victoryRoad.rolls[0].shinyStatus,'pending');
 await waitUntil('!!document.querySelector("[data-vr-command=undo-reward]")');await evaluate('document.querySelector("[data-vr-command=undo-reward]").click()');
 await waitUntil('!!document.querySelector("[data-vr-command=claim]")');assert.equal(store.read(file).victoryRoad.rolls[0].sliceId,'control-package');
 if(pack)assert.equal(Number(store.read(file).state.players.find(p=>p.id===playerId).badgePoints||0),initialBadges);
 assertNoNewBrowserErrors(errorStart);
});

for(const variant of [3,4,5])test(`[V4-CONTROL${variant}] hostile reward production selection, personal Immunity, persistence and undo`,async()=>{
 const wicked=variant>=4,surging=variant===5;
 const marker='v4-control'+variant,errorStart=browserErrors.length;
 const gameId=await navigateProduction(controlStateFixture(marker),marker);await enableFixtureHost(gameId);await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation()');
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json'),g=store.read(file),playerId=g.state.activePlayerId;
 g.state.phaseState[`${g.state.series}:G${g.state.gym}`]={currentPhase:'battle-results',flowState:'victoryRoad'};g.state.interactionEvents=[];g.state.lingeringStatuses=[];
 const owners=g.state.players.slice(0,2).map(p=>p.id);
 for(const [i,owner] of owners.entries())g.state.pokemonRecords.push({id:'smog-browser-'+i,name:wicked?(i?'Eevee':'Charizard'):(i?'Pikachu':'Abra'),trainerId:owner,status:'Active',rosterType:'Active',effectBuffs:[{id:'smog-buff-'+i,type:'levelBonus',amount:2,status:'active',duration:'permanent',label:'+2 Levels'}]});
 if(surging)for(const i of [0,1])for(const j of [1,2])g.state.pokemonRecords.push({...structuredClone(g.state.pokemonRecords.find(p=>p.id==='smog-browser-'+i)),id:'smog-browser-'+i+'-'+j});
 g.state.players.forEach(p=>p.inventory.push({id:'smog-immunity:'+p.id,name:'Immunity',type:'TOKEN',tokenDefinitionId:'immunity'}));
 g.state.gymResults=[{id:'smog-result',key:`${g.state.series}:G${g.state.gym}`,finalizedAt:'now',placements:g.state.players.map((p,i)=>({playerId:p.id,rank:p.id===playerId?2:i+3}))}];
 const L=require('../victory-road-ledger'),R=require('../victory-road-runtime'),draw=(pool,id)=>(pool.slice(0,pool.findIndex(p=>p.id===id)).reduce((n,p)=>n+p.weight,0)+.001)/pool.reduce((n,p)=>n+p.weight,0),values=[draw(R.gatePool(2),'control'),.99];
 const started=L.start(g,{playerId,expectedVersion:g.version,requestId:'start'},{now:'now',random:()=>values.shift()});assert.equal(started.ok,true,started.reason);g.victoryRoad=started.ledger;
 const selected=L.select(g,{playerId,rollId:started.roll.id,expectedVersion:g.version,requestId:'select'},{now:'now',eligibility:()=>true,random:()=>draw(R.slicePool('control',2),surging?'surging-strikes':wicked?'wicked-blow':'the-smog-thickens')});assert.equal(selected.ok,true,selected.reason);g.victoryRoad=selected.ledger;g.victoryRoad.rolls[0].gateAcceptedAt='now';store.write(file,g);
 await evaluate('loadBackendState({renderAfter:false})');await evaluate('state.activePage="battlePhase";render();document.querySelector("[data-vr-saved]").click()');
 await waitUntil('!!document.querySelector("[data-vr-command=accept-spin]")');await evaluate('document.querySelector("[data-vr-command=accept-spin]").click()');await waitUntil('!!document.querySelector("[data-smog-confirm]")');
 for(const [i,owner] of owners.entries()){await evaluate('document.querySelector('+JSON.stringify('[data-smog-trainer="'+owner+'"]')+').click()');await evaluate('document.querySelector("[data-smog-pokemon=smog-browser-'+i+']").click()');if(surging){for(const j of [1,2])await evaluate('document.querySelector("[data-smog-pokemon=smog-browser-'+i+'-'+j+']").click()');assert.ok(await evaluate('Array.from(document.querySelectorAll("[data-smog-pokemon]")).filter(b=>b.getAttribute("aria-pressed")!=="true").every(b=>b.disabled)'));}}
 await evaluate('document.querySelector("[data-vr-training]").scrollIntoView({block:"center"})');const shot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,'../artifacts/'+marker+'-picker.png'),Buffer.from(shot.data,'base64'));
 await evaluate('document.querySelector("[data-smog-confirm]").click()');await waitUntil('state.interactionEvents.some(e=>e.sourceType==="victory-road-hostile")');
 assert.equal(store.read(file).state.pokemonRecords.find(p=>p.id==='smog-browser-0').effectBuffs[0].status,'active');
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');
 const protectedOwner=await evaluate("(async()=>{let protectedOwner='';for(let i=0;i<100;i++){const a=state.interactionEvents.find(e=>e.sourceType==='victory-road-hostile');if(a.status==='resolved')return protectedOwner;const s=currentInteractionPromptStep(a),p=currentInteractionPromptPriority(a,s,state);if(p.complete){scheduleRefereeCompletion();await new Promise(r=>setTimeout(r,50));continue;}const player=state.players.find(t=>t.id===p.currentPriorityPlayerId);if(!protectedOwner&&s.kind==='event'&&state.pokemonRecords.some(t=>t.trainerId===player.id&&a.payload.targetPokemonIds.includes(t.id))){if(!liveRefereeTokenCanUseNow({name:'Immunity',metadata:tokenEffectMetadataByName('Immunity')},{pendingEvent:a,currentPromptStep:s},player))throw Error('Immunity unavailable');await sendRefereeCommand('respond',{activityId:a.id,promptId:s.id,playerId:player.id,inventoryRecordId:'smog-immunity:'+player.id});protectedOwner=player.id;}else await sendRefereeCommand('pass',{activityId:a.id,promptId:s.id,playerId:player.id});}throw Error('Smog did not finish');})()");assert.ok(protectedOwner);
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');
 const saved=store.read(file);for(const [i,owner] of owners.entries())assert.equal(saved.state.pokemonRecords.find(p=>p.id==='smog-browser-'+i).effectBuffs[0].status,wicked||owner===protectedOwner?'active':'removed');
 if(wicked){assert.equal(Object.keys(saved.victoryRoadDowngradeRolls).length,surging?3:1);const affected=owners.findIndex(o=>o!==protectedOwner);const changed=saved.state.pokemonRecords.find(p=>p.id==='smog-browser-'+affected);assert.notEqual(changed.name,g.state.pokemonRecords.find(p=>p.id===changed.id).name);assert.equal(saved.state.lingeringStatuses.filter(s=>s.type==='evolutionary-ceiling').length,affected===0?(surging?3:1):0);const delivered=await evaluate('fetch("/api/games/'+gameId+'/state").then(r=>r.json())');assert.equal(delivered.game?.victoryRoadDowngradeRolls,undefined);}
 const decision=saved.undoFoundation.decisions.at(-1),undone=await evaluate('fetch("/api/games/'+gameId+'/undo",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify('+JSON.stringify({command:'undo',decisionId:decision.id,requestId:'smog-root-undo',expectedVersion:saved.version})+')}).then(async r=>({status:r.status,body:await r.json()}))');assert.equal(undone.status,200,JSON.stringify(undone.body));
 assert.ok(store.read(file).state.pokemonRecords.filter(p=>p.id.startsWith('smog-browser-')).every(p=>p.effectBuffs[0].status==='active'));assertNoNewBrowserErrors(errorStart);
});

for(const responseToken of ['Immunity','Teleport'])test(`[V4-CONTROL2] Restriction Order ${responseToken}, responses, reload and undo`,async()=>{
 const pack=true;
 const marker='v4-control2-'+responseToken.toLowerCase(),errorStart=browserErrors.length;
 const gameId=await navigateProduction(controlStateFixture(marker),marker);await enableFixtureHost(gameId);
 await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation()');
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json'),g=store.read(file),playerId=g.state.activePlayerId;
 g.state.phaseState[`${g.state.series}:G${g.state.gym}`]={currentPhase:'battle-results',flowState:'victoryRoad'};
 g.state.interactionEvents=[];g.state.lingeringStatuses=[];g.state.players.forEach(p=>p.inventory.push({id:'vr-immunity:'+p.id,name:responseToken,type:'TOKEN',tokenDefinitionId:responseToken.toLowerCase()}));
 g.state.gymResults=[{id:'v2-result',key:`${g.state.series}:G${g.state.gym}`,finalizedAt:'2026-11-21T00:00:00Z',placements:g.state.players.map((p,i)=>({playerId:p.id,rank:p.id===playerId?2:i+3}))}];
 const initialBadges=Number(g.state.players.find(p=>p.id===playerId).badgePoints||0);
 const L=require('../victory-road-ledger'),values=[(()=>{let n=0;for(const p of require('../victory-road-runtime').gatePool(2)){if(p.id==='control')break;n+=p.weight;}return (n+.01)/100;})(),0];
 const start=L.start(g,{playerId,expectedVersion:g.version,requestId:'v2-start'},{now:'2026-11-21T00:00:01Z',random:()=>values.shift()});assert.equal(start.ok,true,start.reason);g.victoryRoad=start.ledger;
 const selected=L.select(g,{playerId,rollId:start.roll.id,expectedVersion:g.version,requestId:'v2-select'},{now:'2026-11-21T00:00:02Z',eligibility:()=>true,random:()=>.11});assert.equal(selected.ok,true,selected.reason);g.victoryRoad=selected.ledger;assert.equal(selected.roll.gateId,'control');assert.equal(selected.roll.sliceId,'restriction-order');g.victoryRoad.rolls[0].gateAcceptedAt='now';store.write(file,g);
 await evaluate('loadBackendState({renderAfter:false});');await evaluate('state.activePage="battlePhase";render();document.querySelector("[data-vr-saved]").click()');
 await waitUntil('!!document.querySelector("[data-vr-command=accept-spin]")');await evaluate('document.querySelector("[data-vr-command=accept-spin]").click()');

 await waitUntil('!!document.querySelector("[data-order-confirm]")');
 await evaluate(`for(const id of [...document.querySelectorAll('[data-order-trainer]')].map(b=>b.dataset.orderTrainer)){[...document.querySelectorAll('[data-order-trainer]')].find(b=>b.dataset.orderTrainer===id).click();for(const name of [...document.querySelectorAll('[data-order-species]')].map(b=>b.dataset.orderSpecies)){const button=[...document.querySelectorAll('[data-order-species]')].find(b=>b.dataset.orderSpecies===name);if(button.getAttribute('aria-pressed')!=='true')button.click();if(!document.querySelector('[data-order-confirm]').disabled)break;}if(!document.querySelector('[data-order-confirm]').disabled)break;}`);
 assert.equal(await evaluate('document.querySelector("[data-order-confirm]").disabled'),false);
 await evaluate('document.querySelector("[data-vr-training]").scrollIntoView({block:"center"})');
 const shot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,'../artifacts/v4-control2-picker.png'),Buffer.from(shot.data,'base64'));
 await evaluate('document.querySelector("[data-order-confirm]").click()');await waitUntil('state.interactionEvents.some(e=>e.sourceType==="victory-road-hostile"&&e.status==="open")');
 assert.equal(store.read(file).state.lingeringStatuses.filter(s=>s.payload?.restrictionOrder).length,0);
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');
 const protectedPlayer=await evaluate("(async()=>{let protectedPlayer='';for(let i=0;i<80;i++){const a=state.interactionEvents.find(e=>e.sourceType==='victory-road-hostile');if(a.status!=='open')return protectedPlayer;const s=currentInteractionPromptStep(a),p=currentInteractionPromptPriority(a,s,state);if(p.complete){scheduleRefereeCompletion();await new Promise(r=>setTimeout(r,50));continue;}const player=state.players.find(t=>t.id===p.currentPriorityPlayerId);const affected=state.pokemonRecords.some(t=>t.trainerId===player.id&&a.payload.rewardCommitment.choices.some(c=>pokemonRuleKey(c.speciesName)===pokemonRuleKey(t.name)));if(!protectedPlayer&&s.kind==='event'&&affected){const metadata=tokenEffectMetadataByName('"+responseToken+"');if(!liveRefereeTokenCanUseNow({name:'"+responseToken+"',metadata},{pendingEvent:a,currentPromptStep:s},player))throw Error('Immunity is hidden for an affected Trainer');await sendRefereeCommand('respond',{activityId:a.id,promptId:s.id,playerId:player.id,inventoryRecordId:'vr-immunity:'+player.id});protectedPlayer=player.id;}else await sendRefereeCommand('pass',{activityId:a.id,promptId:s.id,playerId:player.id});}throw Error('Response flow did not finish');})()");assert.ok(protectedPlayer);
 await waitUntil("state.interactionEvents.some(e=>e.sourceType==='victory-road-hostile'&&e.status==='resolved')");
 const saved=store.read(file),statuses=saved.state.lingeringStatuses.filter(s=>s.payload?.restrictionOrder);assert.equal(statuses.length,2);assert.equal(statuses[0].durationGyms,3);assert.ok(statuses.some(s=>s.excludedRosterInstanceIds.some(id=>saved.state.pokemonRecords.find(p=>p.id===id)?.trainerId===protectedPlayer)));
 assert.equal(saved.state.players.find(p=>p.id===playerId).badgePoints,g.state.players.find(p=>p.id===playerId).badgePoints);
 assert.equal(saved.state.interactionEvents.find(e=>e.sourceType==='victory-road-hostile').status,'resolved');
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');await evaluate('renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');await waitUntil('document.querySelector("[data-vr-training]")?.textContent.includes("Restrictions scheduled")');
 assert.equal(store.read(file).state.lingeringStatuses.filter(s=>s.payload?.restrictionOrder).length,2);
 const decision=store.read(file).undoFoundation.decisions.at(-1);
 const reversed=await evaluate('fetch("/api/games/'+gameId+'/undo",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify('+JSON.stringify({command:'undo',decisionId:decision.id,requestId:'vr-response-undo',expectedVersion:store.read(file).version})+')}).then(async r=>({status:r.status,body:await r.json()}))');assert.equal(reversed.status,200,JSON.stringify(reversed.body));
 await evaluate('loadBackendState({renderAfter:false})');
 assert.equal(store.read(file).state.lingeringStatuses.filter(s=>s.payload?.restrictionOrder).length,0);
 if(responseToken==='Teleport'){
  // Isolated fixture jumps to the already-confirmed return boundary. The
  // browser's normal save triggers production settlement; no resolver is called here.
  const dueGame=structuredClone(saved),delay=dueGame.state.delayedEffects.find(r=>r.rewardPortion);
  dueGame.version=store.read(file).version+1;
  dueGame.state.gym=delay.dueAt.gym;dueGame.state.currentPhase=delay.dueAt.phase;
  dueGame.state.phaseState[`${dueGame.state.series}:G${dueGame.state.gym}`]={currentPhase:delay.dueAt.phase};
  dueGame.victoryRoad.rolls.forEach(r=>{r.shinyStatus='completed';r.stage='completed';});store.write(file,dueGame);
  await evaluate('loadBackendState({renderAfter:false})');
  await evaluate('saveState({immediate:true,immediateBackend:true});ensureBackendStateSavedBeforeAuthoritativeMutation()');
  await evaluate('loadBackendState({renderAfter:false})');
  const returned=store.read(file),portions=returned.state.lingeringStatuses.filter(s=>s.payload?.teleportPortion===delay.id);
  assert.ok(portions.length);assert.equal(portions[0].gym,delay.dueAt.gym);assert.equal(portions[0].durationGyms,2);assert.equal(portions[0].expiresAtPhase,delay.dueAt.phase);
  assert.equal(returned.state.interactionEvents.filter(e=>e.status==='open').length,0);
  await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');
  assert.equal(store.read(file).state.lingeringStatuses.filter(s=>s.payload?.teleportPortion===delay.id).length,portions.length);
  const returnDecision=store.read(file).undoFoundation.decisions.find(d=>d.id==='vr-hostile-return:'+delay.id);
  assert.ok(returnDecision);
  const undone=await evaluate('fetch("/api/games/'+gameId+'/undo",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify('+JSON.stringify({command:'undo',decisionId:returnDecision.id,requestId:'vr-return-undo',expectedVersion:store.read(file).version})+')}).then(async r=>({status:r.status,body:await r.json()}))');
  assert.equal(undone.status,200,JSON.stringify(undone.body));
  assert.equal(store.read(file).state.lingeringStatuses.some(s=>s.payload?.teleportPortion===delay.id),false);
 }
 assertNoNewBrowserErrors(errorStart);
});

for(const variant of [6])test(`[V4-CONTROL${variant}] hostile reward production selection, personal Immunity, persistence and undo`,async()=>{
 const wicked=false,surging=false;
 const marker='v4-control'+variant,errorStart=browserErrors.length;
 const gameId=await navigateProduction(controlStateFixture(marker),marker);await enableFixtureHost(gameId);await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation()');
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json'),g=store.read(file),playerId=g.state.activePlayerId;
 g.state.phaseState[`${g.state.series}:G${g.state.gym}`]={currentPhase:'battle-results',flowState:'victoryRoad'};g.state.interactionEvents=[];g.state.lingeringStatuses=[];
 const owners=g.state.players.filter(p=>p.id!==playerId).map(p=>p.id);for(const owner of owners)g.state.players.find(p=>p.id===owner).inventory=[{id:'burn-'+owner+'-1',name:'Leftovers',type:'ITEM'},{id:'burn-'+owner+'-2',name:'Recover',type:'TM',moveName:'Recover'}];
 for(const [i,owner] of owners.entries())g.state.pokemonRecords.push({id:'smog-browser-'+i,name:wicked?(i?'Eevee':'Charizard'):(i?'Pikachu':'Abra'),trainerId:owner,status:'Active',rosterType:'Active',effectBuffs:[{id:'smog-buff-'+i,type:'levelBonus',amount:2,status:'active',duration:'permanent',label:'+2 Levels'}]});
 if(surging)for(const i of [0,1])for(const j of [1,2])g.state.pokemonRecords.push({...structuredClone(g.state.pokemonRecords.find(p=>p.id==='smog-browser-'+i)),id:'smog-browser-'+i+'-'+j});
 g.state.players.forEach(p=>p.inventory.push({id:'smog-immunity:'+p.id,name:'Immunity',type:'TOKEN',tokenDefinitionId:'immunity'}));
 g.state.gymResults=[{id:'smog-result',key:`${g.state.series}:G${g.state.gym}`,finalizedAt:'now',placements:g.state.players.map((p,i)=>({playerId:p.id,rank:p.id===playerId?2:i+3}))}];
 const L=require('../victory-road-ledger'),R=require('../victory-road-runtime'),draw=(pool,id)=>(pool.slice(0,pool.findIndex(p=>p.id===id)).reduce((n,p)=>n+p.weight,0)+.001)/pool.reduce((n,p)=>n+p.weight,0),values=[draw(R.gatePool(2),'control'),.99];
 const started=L.start(g,{playerId,expectedVersion:g.version,requestId:'start'},{now:'now',random:()=>values.shift()});assert.equal(started.ok,true,started.reason);g.victoryRoad=started.ledger;
 const selected=L.select(g,{playerId,rollId:started.roll.id,expectedVersion:g.version,requestId:'select'},{now:'now',eligibility:()=>true,random:()=>draw(R.slicePool('control',2),'incinerate')});assert.equal(selected.ok,true,selected.reason);g.victoryRoad=selected.ledger;g.victoryRoad.rolls[0].gateAcceptedAt='now';store.write(file,g);
 await evaluate('loadBackendState({renderAfter:false})');await evaluate('state.activePage="battlePhase";render();document.querySelector("[data-vr-saved]").click()');
 await waitUntil('!!document.querySelector("[data-vr-command=accept-spin]")');await evaluate('document.querySelector("[data-vr-command=accept-spin]").click()');await waitUntil('!!document.querySelector("[data-burn-confirm]")');
 for(const owner of owners){await evaluate('document.querySelector('+JSON.stringify('[data-burn-trainer="'+owner+'"]')+').click()');for(const n of [1,2])await evaluate('document.querySelector('+JSON.stringify('[data-burn-resource="burn-'+owner+'-'+n+'"]')+').click()');}
 await evaluate('document.querySelector("[data-vr-training]").scrollIntoView({block:"center"})');const shot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,'../artifacts/'+marker+'-picker.png'),Buffer.from(shot.data,'base64'));
 await evaluate('document.querySelector("[data-burn-confirm]").click()');await waitUntil('state.interactionEvents.some(e=>e.sourceType==="victory-road-hostile")');
 assert.equal(store.read(file).state.pokemonRecords.find(p=>p.id==='smog-browser-0').effectBuffs[0].status,'active');
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');
 const protectedOwner=await evaluate("(async()=>{let protectedOwner='';for(let i=0;i<100;i++){const a=state.interactionEvents.find(e=>e.sourceType==='victory-road-hostile');if(a.status==='resolved')return protectedOwner;const s=currentInteractionPromptStep(a),p=currentInteractionPromptPriority(a,s,state);if(p.complete){scheduleRefereeCompletion();await new Promise(r=>setTimeout(r,50));continue;}const player=state.players.find(t=>t.id===p.currentPriorityPlayerId);if(!protectedOwner&&s.kind==='event'&&a.payload.resourceSelections.some(t=>t.playerId===player.id)){if(!liveRefereeTokenCanUseNow({name:'Immunity',metadata:tokenEffectMetadataByName('Immunity')},{pendingEvent:a,currentPromptStep:s},player))throw Error('Immunity unavailable');await sendRefereeCommand('respond',{activityId:a.id,promptId:s.id,playerId:player.id,inventoryRecordId:'smog-immunity:'+player.id});protectedOwner=player.id;}else await sendRefereeCommand('pass',{activityId:a.id,promptId:s.id,playerId:player.id});}throw Error('Smog did not finish');})()");assert.ok(protectedOwner);
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');
 const saved=store.read(file);for(const owner of owners){const remaining=saved.state.players.find(p=>p.id===owner).inventory.filter(r=>r.id.startsWith('burn-'));assert.equal(remaining.length,owner===protectedOwner?2:0);}
 const decision=saved.undoFoundation.decisions.at(-1),undone=await evaluate('fetch("/api/games/'+gameId+'/undo",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify('+JSON.stringify({command:'undo',decisionId:decision.id,requestId:'smog-root-undo',expectedVersion:saved.version})+')}).then(async r=>({status:r.status,body:await r.json()}))');assert.equal(undone.status,200,JSON.stringify(undone.body));
 assert.ok(store.read(file).state.players.filter(p=>owners.includes(p.id)).every(p=>p.inventory.filter(r=>r.id.startsWith('burn-')).length===2));assertNoNewBrowserErrors(errorStart);
});


for(const variant of [7])test(`[V4-CONTROL${variant}] hostile reward production selection, personal Immunity, persistence and undo`,async()=>{
 const wicked=false,surging=false;
 const marker='v4-control'+variant,errorStart=browserErrors.length;
 const gameId=await navigateProduction(controlStateFixture(marker),marker);await enableFixtureHost(gameId);await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation()');
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json'),g=store.read(file),playerId=g.state.activePlayerId;
 g.state.phaseState[`${g.state.series}:G${g.state.gym}`]={currentPhase:'battle-results',flowState:'victoryRoad'};g.state.interactionEvents=[];g.state.lingeringStatuses=[];
 const owners=g.state.players.filter(p=>p.id!==playerId).map(p=>p.id);for(const owner of owners)g.state.players.find(p=>p.id===owner).inventory=[{id:'burn-'+owner+'-1',name:'Restrict',type:'TOKEN',tokenDefinitionId:'restrict-token'},{id:'burn-'+owner+'-2',name:'Extra Ban',type:'TOKEN',tokenDefinitionId:'extra-ban-token'}];
 for(const [i,owner] of owners.entries())g.state.pokemonRecords.push({id:'smog-browser-'+i,name:wicked?(i?'Eevee':'Charizard'):(i?'Pikachu':'Abra'),trainerId:owner,status:'Active',rosterType:'Active',effectBuffs:[{id:'smog-buff-'+i,type:'levelBonus',amount:2,status:'active',duration:'permanent',label:'+2 Levels'}]});
 if(surging)for(const i of [0,1])for(const j of [1,2])g.state.pokemonRecords.push({...structuredClone(g.state.pokemonRecords.find(p=>p.id==='smog-browser-'+i)),id:'smog-browser-'+i+'-'+j});
 g.state.players.forEach(p=>p.inventory.push({id:'smog-immunity:'+p.id,name:'Immunity',type:'TOKEN',tokenDefinitionId:'immunity'}));
 g.state.gymResults=[{id:'smog-result',key:`${g.state.series}:G${g.state.gym}`,finalizedAt:'now',placements:g.state.players.map((p,i)=>({playerId:p.id,rank:p.id===playerId?2:i+3}))}];
 const L=require('../victory-road-ledger'),R=require('../victory-road-runtime'),draw=(pool,id)=>(pool.slice(0,pool.findIndex(p=>p.id===id)).reduce((n,p)=>n+p.weight,0)+.001)/pool.reduce((n,p)=>n+p.weight,0),values=[draw(R.gatePool(2),'control'),.99];
 const started=L.start(g,{playerId,expectedVersion:g.version,requestId:'start'},{now:'now',random:()=>values.shift()});assert.equal(started.ok,true,started.reason);g.victoryRoad=started.ledger;
 const selected=L.select(g,{playerId,rollId:started.roll.id,expectedVersion:g.version,requestId:'select'},{now:'now',eligibility:()=>true,random:()=>draw(R.slicePool('control',2),'asset-seizure')});assert.equal(selected.ok,true,selected.reason);g.victoryRoad=selected.ledger;g.victoryRoad.rolls[0].gateAcceptedAt='now';store.write(file,g);
 await evaluate('loadBackendState({renderAfter:false})');await evaluate('state.activePage="battlePhase";render();document.querySelector("[data-vr-saved]").click()');
 await waitUntil('!!document.querySelector("[data-vr-command=accept-spin]")');await evaluate('document.querySelector("[data-vr-command=accept-spin]").click()');await waitUntil('!!document.querySelector("[data-burn-confirm]")');
 for(const owner of owners){await evaluate('document.querySelector('+JSON.stringify('[data-burn-trainer="'+owner+'"]')+').click()');for(const n of [1,2])await evaluate('document.querySelector('+JSON.stringify('[data-burn-resource="burn-'+owner+'-'+n+'"]')+').click()');}
 await evaluate('document.querySelector("[data-vr-training]").scrollIntoView({block:"center"})');const shot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,'../artifacts/'+marker+'-picker.png'),Buffer.from(shot.data,'base64'));
 await evaluate('document.querySelector("[data-burn-confirm]").click()');await waitUntil('state.interactionEvents.some(e=>e.sourceType==="victory-road-hostile")');
 assert.equal(store.read(file).state.pokemonRecords.find(p=>p.id==='smog-browser-0').effectBuffs[0].status,'active');
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');
 const protectedOwner=await evaluate("(async()=>{let protectedOwner='';for(let i=0;i<100;i++){const a=state.interactionEvents.find(e=>e.sourceType==='victory-road-hostile');if(a.status==='resolved')return protectedOwner;const s=currentInteractionPromptStep(a),p=currentInteractionPromptPriority(a,s,state);if(p.complete){scheduleRefereeCompletion();await new Promise(r=>setTimeout(r,50));continue;}const player=state.players.find(t=>t.id===p.currentPriorityPlayerId);if(!protectedOwner&&s.kind==='event'&&a.payload.resourceSelections.some(t=>t.playerId===player.id)){if(!liveRefereeTokenCanUseNow({name:'Immunity',metadata:tokenEffectMetadataByName('Immunity')},{pendingEvent:a,currentPromptStep:s},player))throw Error('Immunity unavailable');await sendRefereeCommand('respond',{activityId:a.id,promptId:s.id,playerId:player.id,inventoryRecordId:'smog-immunity:'+player.id});protectedOwner=player.id;}else await sendRefereeCommand('pass',{activityId:a.id,promptId:s.id,playerId:player.id});}throw Error('Smog did not finish');})()");assert.ok(protectedOwner);
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');
 const saved=store.read(file);for(const owner of owners){const remaining=saved.state.players.find(p=>p.id===owner).inventory.filter(r=>r.id.startsWith('burn-'));assert.equal(remaining.length,owner===protectedOwner?2:0);}
 const decision=saved.undoFoundation.decisions.at(-1),undone=await evaluate('fetch("/api/games/'+gameId+'/undo",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify('+JSON.stringify({command:'undo',decisionId:decision.id,requestId:'smog-root-undo',expectedVersion:saved.version})+')}).then(async r=>({status:r.status,body:await r.json()}))');assert.equal(undone.status,200,JSON.stringify(undone.body));
 assert.ok(store.read(file).state.players.filter(p=>owners.includes(p.id)).every(p=>p.inventory.filter(r=>r.id.startsWith('burn-')).length===2));assertNoNewBrowserErrors(errorStart);
});


for(const variant of [8])test(`[V4-CONTROL${variant}] hostile reward production selection, personal Immunity, persistence and undo`,async()=>{
 const wicked=false,surging=false;
 const marker='v4-control'+variant,errorStart=browserErrors.length;
 const gameId=await navigateProduction(controlStateFixture(marker),marker);await enableFixtureHost(gameId);await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation()');
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json'),g=store.read(file),playerId=g.state.activePlayerId;
 g.state.phaseState[`${g.state.series}:G${g.state.gym}`]={currentPhase:'battle-results',flowState:'victoryRoad'};g.state.interactionEvents=[];g.state.lingeringStatuses=[];
 const owners=g.state.players.filter(p=>p.id!==playerId).map(p=>p.id);for(const owner of owners)g.state.players.find(p=>p.id===owner).inventory=[{id:'burn-'+owner+'-1',name:'Leftovers',type:'ITEM'},{id:'burn-'+owner+'-2',name:'Recover',type:'TM',moveName:'Recover'}];
 for(const [i,owner] of owners.entries())g.state.pokemonRecords.push({id:'smog-browser-'+i,name:wicked?(i?'Eevee':'Charizard'):(i?'Pikachu':'Abra'),trainerId:owner,status:'Active',rosterType:'Active',effectBuffs:[{id:'smog-buff-'+i,type:'levelBonus',amount:2,status:'active',duration:'permanent',label:'+2 Levels'}]});
 if(surging)for(const i of [0,1])for(const j of [1,2])g.state.pokemonRecords.push({...structuredClone(g.state.pokemonRecords.find(p=>p.id==='smog-browser-'+i)),id:'smog-browser-'+i+'-'+j});
 g.state.players.forEach(p=>p.inventory.push({id:'smog-immunity:'+p.id,name:'Immunity',type:'TOKEN',tokenDefinitionId:'immunity'}));
 const gymKey=g.state.series+':G'+g.state.gym;
 const names=['Abra','Pikachu','Eevee','Charmander','Squirtle','Bulbasaur'];
 for(const owner of g.state.players.map(p=>p.id))for(let j=0;j<6;j++)g.state.pokemonRecords.push({id:'tricks-'+owner+'-'+j,name:names[j],trainerId:owner,status:'Active',rosterType:'Active'});
 const participants=g.state.players.map(p=>({playerId:p.id,pokemonIds:Array.from({length:6},(_,j)=>'tricks-'+p.id+'-'+j)}));
 g.battlePreparationReceipts=[{gymId:gymKey,requestId:'tricks-preview',broughtPokemonByPlayer:participants}];g.state.battleRecords=[];
 for(let i=0;i<participants.length;i++)for(let j=i+1;j<participants.length;j++)g.state.battleRecords.push({id:'battle-'+i+'-'+j,series:g.state.series,gym:g.state.gym,player1Id:participants[i].playerId,player2Id:participants[j].playerId,winnerId:participants[i].playerId,player1Pokemon:participants[i].pokemonIds.map(pokemonId=>({pokemonId})),player2Pokemon:participants[j].pokemonIds.map(pokemonId=>({pokemonId}))});
 g.state.gymResults=[{id:'smog-result',key:`${g.state.series}:G${g.state.gym}`,finalizedAt:'now',placements:g.state.players.map((p,i)=>({playerId:p.id,rank:p.id===playerId?2:i+3}))}];
 const L=require('../victory-road-ledger'),R=require('../victory-road-runtime'),draw=(pool,id)=>(pool.slice(0,pool.findIndex(p=>p.id===id)).reduce((n,p)=>n+p.weight,0)+.001)/pool.reduce((n,p)=>n+p.weight,0),values=[draw(R.gatePool(2),'control'),.99];
 const started=L.start(g,{playerId,expectedVersion:g.version,requestId:'start'},{now:'now',random:()=>values.shift()});assert.equal(started.ok,true,started.reason);g.victoryRoad=started.ledger;
 const selected=L.select(g,{playerId,rollId:started.roll.id,expectedVersion:g.version,requestId:'select'},{now:'now',eligibility:()=>true,random:()=>draw(R.slicePool('control',2),'new-tricks')});assert.equal(selected.ok,true,selected.reason);g.victoryRoad=selected.ledger;g.victoryRoad.rolls[0].gateAcceptedAt='now';store.write(file,g);
 await evaluate('loadBackendState({renderAfter:false})');await evaluate('state.activePage="battlePhase";render();document.querySelector("[data-vr-saved]").click()');
 await waitUntil('!!document.querySelector("[data-vr-command=accept-spin]")');await evaluate('document.querySelector("[data-vr-command=accept-spin]").click()');await waitUntil('!!document.querySelector("[data-tricks-confirm]")');
 await evaluate('document.querySelector("[data-vr-training]").scrollIntoView({block:"center"})');const shot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,'../artifacts/'+marker+'-picker.png'),Buffer.from(shot.data,'base64'));
 await evaluate('document.querySelector("[data-tricks-confirm]").click()');await waitUntil('state.interactionEvents.some(e=>e.sourceType==="victory-road-hostile")');
 assert.equal(store.read(file).state.pokemonRecords.find(p=>p.id==='smog-browser-0').effectBuffs[0].status,'active');
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');
 const protectedOwner=await evaluate("(async()=>{let protectedOwner='';for(let i=0;i<100;i++){const a=state.interactionEvents.find(e=>e.sourceType==='victory-road-hostile');if(a.status==='resolved')return protectedOwner;const s=currentInteractionPromptStep(a),p=currentInteractionPromptPriority(a,s,state);if(p.complete){scheduleRefereeCompletion();await new Promise(r=>setTimeout(r,50));continue;}const player=state.players.find(t=>t.id===p.currentPriorityPlayerId);if(!protectedOwner&&s.kind==='event'&&state.pokemonRecords.some(t=>t.trainerId===player.id&&a.payload.targetPokemonIds.includes(t.id))){if(!liveRefereeTokenCanUseNow({name:'Immunity',metadata:tokenEffectMetadataByName('Immunity')},{pendingEvent:a,currentPromptStep:s},player))throw Error('Immunity unavailable');await sendRefereeCommand('respond',{activityId:a.id,promptId:s.id,playerId:player.id,inventoryRecordId:'smog-immunity:'+player.id});protectedOwner=player.id;}else await sendRefereeCommand('pass',{activityId:a.id,promptId:s.id,playerId:player.id});}throw Error('Smog did not finish');})()");assert.ok(protectedOwner);
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');
 const saved=store.read(file);const restrictions=saved.state.lingeringStatuses.filter(s=>s.payload?.newTricks);assert.equal(restrictions.length,6);assert.ok(restrictions.every(s=>saved.state.pokemonRecords.find(p=>p.id===s.targetPokemonId).trainerId!==protectedOwner));
 const decision=saved.undoFoundation.decisions.at(-1),undone=await evaluate('fetch("/api/games/'+gameId+'/undo",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify('+JSON.stringify({command:'undo',decisionId:decision.id,requestId:'smog-root-undo',expectedVersion:saved.version})+')}).then(async r=>({status:r.status,body:await r.json()}))');assert.equal(undone.status,200,JSON.stringify(undone.body));
 assert.equal(store.read(file).state.lingeringStatuses.filter(s=>s.payload?.newTricks).length,0);assertNoNewBrowserErrors(errorStart);
});



for(const variant of [9])test(`[V4-CONTROL${variant}] hostile reward production selection, personal Immunity, persistence and undo`,async()=>{
 const wicked=false,surging=variant===5;
 const marker='v4-control'+variant,errorStart=browserErrors.length;
 const gameId=await navigateProduction(controlStateFixture(marker),marker);await enableFixtureHost(gameId);await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation()');
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json'),g=store.read(file),playerId=g.state.activePlayerId;
 g.state.phaseState[`${g.state.series}:G${g.state.gym}`]={currentPhase:'battle-results',flowState:'victoryRoad'};g.state.interactionEvents=[];g.state.lingeringStatuses=[];
 const owners=g.state.players.slice(0,2).map(p=>p.id);
 for(const [i,owner] of owners.entries())g.state.pokemonRecords.push({id:'smog-browser-'+i,name:wicked?(i?'Eevee':'Charizard'):(i?'Pikachu':'Abra'),trainerId:owner,status:'Active',rosterType:'Active',effectBuffs:[{id:'smog-buff-'+i,type:'levelBonus',amount:2,status:'active',duration:'permanent',label:'+2 Levels'}]});
 if(surging)for(const i of [0,1])for(const j of [1,2])g.state.pokemonRecords.push({...structuredClone(g.state.pokemonRecords.find(p=>p.id==='smog-browser-'+i)),id:'smog-browser-'+i+'-'+j});
 g.state.players.forEach(p=>p.inventory.push({id:'smog-immunity:'+p.id,name:'Immunity',type:'TOKEN',tokenDefinitionId:'immunity'}));
 g.state.gymResults=[{id:'smog-result',key:`${g.state.series}:G${g.state.gym}`,finalizedAt:'now',placements:g.state.players.map((p,i)=>({playerId:p.id,rank:p.id===playerId?2:i+3}))}];
 const L=require('../victory-road-ledger'),R=require('../victory-road-runtime'),draw=(pool,id)=>(pool.slice(0,pool.findIndex(p=>p.id===id)).reduce((n,p)=>n+p.weight,0)+.001)/pool.reduce((n,p)=>n+p.weight,0),values=[draw(R.gatePool(2),'control'),.99];
 const started=L.start(g,{playerId,expectedVersion:g.version,requestId:'start'},{now:'now',random:()=>values.shift()});assert.equal(started.ok,true,started.reason);g.victoryRoad=started.ledger;
 const selected=L.select(g,{playerId,rollId:started.roll.id,expectedVersion:g.version,requestId:'select'},{now:'now',eligibility:()=>true,random:()=>draw(R.slicePool('control',2),'no-escape')});assert.equal(selected.ok,true,selected.reason);g.victoryRoad=selected.ledger;g.victoryRoad.rolls[0].gateAcceptedAt='now';store.write(file,g);
 await evaluate('loadBackendState({renderAfter:false})');await evaluate('state.activePage="battlePhase";render();document.querySelector("[data-vr-saved]").click()');
 await waitUntil('!!document.querySelector("[data-vr-command=accept-spin]")');await evaluate('document.querySelector("[data-vr-command=accept-spin]").click()');await waitUntil('!!document.querySelector("[data-smog-confirm]")');
 for(const [i,owner] of owners.entries()){await evaluate('document.querySelector('+JSON.stringify('[data-smog-trainer="'+owner+'"]')+').click()');await evaluate('document.querySelector("[data-smog-pokemon=smog-browser-'+i+']").click()');if(surging){for(const j of [1,2])await evaluate('document.querySelector("[data-smog-pokemon=smog-browser-'+i+'-'+j+']").click()');assert.ok(await evaluate('Array.from(document.querySelectorAll("[data-smog-pokemon]")).filter(b=>b.getAttribute("aria-pressed")!=="true").every(b=>b.disabled)'));}}
 await evaluate('document.querySelector("[data-vr-training]").scrollIntoView({block:"center"})');const shot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,'../artifacts/'+marker+'-picker.png'),Buffer.from(shot.data,'base64'));
 await evaluate('document.querySelector("[data-smog-confirm]").click()');await waitUntil('state.interactionEvents.some(e=>e.sourceType==="victory-road-hostile")');
 assert.equal(store.read(file).state.pokemonRecords.find(p=>p.id==='smog-browser-0').effectBuffs[0].status,'active');
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');
 const protectedOwner=await evaluate("(async()=>{let protectedOwner='';for(let i=0;i<100;i++){const a=state.interactionEvents.find(e=>e.sourceType==='victory-road-hostile');if(a.status==='resolved')return protectedOwner;const s=currentInteractionPromptStep(a),p=currentInteractionPromptPriority(a,s,state);if(p.complete){scheduleRefereeCompletion();await new Promise(r=>setTimeout(r,50));continue;}const player=state.players.find(t=>t.id===p.currentPriorityPlayerId);if(!protectedOwner&&s.kind==='event'&&state.pokemonRecords.some(t=>t.trainerId===player.id&&a.payload.targetPokemonIds.includes(t.id))){if(!liveRefereeTokenCanUseNow({name:'Immunity',metadata:tokenEffectMetadataByName('Immunity')},{pendingEvent:a,currentPromptStep:s},player))throw Error('Immunity unavailable');await sendRefereeCommand('respond',{activityId:a.id,promptId:s.id,playerId:player.id,inventoryRecordId:'smog-immunity:'+player.id});protectedOwner=player.id;}else await sendRefereeCommand('pass',{activityId:a.id,promptId:s.id,playerId:player.id});}throw Error('Smog did not finish');})()");assert.ok(protectedOwner);
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');
 const saved=store.read(file);for(const [i,owner] of owners.entries())assert.equal(saved.state.pokemonRecords.find(p=>p.id==='smog-browser-'+i).effectBuffs[0].status,'active');
 if(wicked){assert.equal(Object.keys(saved.victoryRoadDowngradeRolls).length,surging?3:1);const affected=owners.findIndex(o=>o!==protectedOwner);const changed=saved.state.pokemonRecords.find(p=>p.id==='smog-browser-'+affected);assert.notEqual(changed.name,g.state.pokemonRecords.find(p=>p.id===changed.id).name);assert.equal(saved.state.lingeringStatuses.filter(s=>s.type==='evolutionary-ceiling').length,affected===0?(surging?3:1):0);const delivered=await evaluate('fetch("/api/games/'+gameId+'/state").then(r=>r.json())');assert.equal(delivered.game?.victoryRoadDowngradeRolls,undefined);}
 assert.deepEqual(saved.state.lingeringStatuses.filter(s=>s.payload?.noEscape).map(s=>s.targetPlayerId),owners.filter(o=>o!==protectedOwner));
 const decision=saved.undoFoundation.decisions.at(-1),undone=await evaluate('fetch("/api/games/'+gameId+'/undo",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify('+JSON.stringify({command:'undo',decisionId:decision.id,requestId:'smog-root-undo',expectedVersion:saved.version})+')}).then(async r=>({status:r.status,body:await r.json()}))');assert.equal(undone.status,200,JSON.stringify(undone.body));
 assert.ok(store.read(file).state.pokemonRecords.filter(p=>p.id.startsWith('smog-browser-')).every(p=>p.effectBuffs[0].status==='active'));assert.equal(store.read(file).state.lingeringStatuses.filter(s=>s.payload?.noEscape).length,0);assertNoNewBrowserErrors(errorStart);
});


for(const negate of [false,true])test(`[V4-CONTROL10] Total Embargo negate=${negate}, persistence and undo`,async()=>{
 const variant=10,wicked=false,surging=false;
 const marker='v4-control'+variant+'-'+negate,errorStart=browserErrors.length;
 const gameId=await navigateProduction(controlStateFixture(marker),marker);await enableFixtureHost(gameId);await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation()');
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json'),g=store.read(file),playerId=g.state.activePlayerId;
 g.state.phaseState[`${g.state.series}:G${g.state.gym}`]={currentPhase:'battle-results',flowState:'victoryRoad'};g.state.interactionEvents=[];g.state.lingeringStatuses=[];
 const owners=g.state.players.slice(0,2).map(p=>p.id);
 for(const [i,owner] of owners.entries())g.state.pokemonRecords.push({id:'smog-browser-'+i,name:wicked?(i?'Eevee':'Charizard'):(i?'Pikachu':'Abra'),trainerId:owner,status:'Active',rosterType:'Active',effectBuffs:[{id:'smog-buff-'+i,type:'levelBonus',amount:2,status:'active',duration:'permanent',label:'+2 Levels'}]});
 if(surging)for(const i of [0,1])for(const j of [1,2])g.state.pokemonRecords.push({...structuredClone(g.state.pokemonRecords.find(p=>p.id==='smog-browser-'+i)),id:'smog-browser-'+i+'-'+j});
 g.state.players.forEach(p=>p.inventory.push({id:'smog-immunity:'+p.id,name:'Immunity',type:'TOKEN',tokenDefinitionId:'immunity'}));
 g.state.gymResults=[{id:'smog-result',key:`${g.state.series}:G${g.state.gym}`,finalizedAt:'now',placements:g.state.players.map((p,i)=>({playerId:p.id,rank:p.id===playerId?2:i+3}))}];
 const L=require('../victory-road-ledger'),R=require('../victory-road-runtime'),draw=(pool,id)=>(pool.slice(0,pool.findIndex(p=>p.id===id)).reduce((n,p)=>n+p.weight,0)+.001)/pool.reduce((n,p)=>n+p.weight,0),values=[draw(R.gatePool(2),'control'),.99];
 const started=L.start(g,{playerId,expectedVersion:g.version,requestId:'start'},{now:'now',random:()=>values.shift()});assert.equal(started.ok,true,started.reason);g.victoryRoad=started.ledger;
 const selected=L.select(g,{playerId,rollId:started.roll.id,expectedVersion:g.version,requestId:'select'},{now:'now',eligibility:()=>true,random:()=>draw(R.slicePool('control',2),'total-embargo')});assert.equal(selected.ok,true,selected.reason);g.victoryRoad=selected.ledger;g.victoryRoad.rolls[0].gateAcceptedAt='now';store.write(file,g);
 await evaluate('loadBackendState({renderAfter:false})');await evaluate('state.activePage="battlePhase";render();document.querySelector("[data-vr-saved]").click()');
 await waitUntil('!!document.querySelector("[data-vr-command=accept-spin]")');await evaluate('document.querySelector("[data-vr-command=accept-spin]").click()');await waitUntil('!!document.querySelector("[data-embargo-confirm]")');
 await evaluate('document.querySelector('+JSON.stringify('[data-embargo-trainer="'+owners[0]+'"]')+').click()');
 await evaluate('document.querySelector("[data-vr-training]").scrollIntoView({block:"center"})');const shot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,'../artifacts/'+marker+'-picker.png'),Buffer.from(shot.data,'base64'));
 await evaluate('document.querySelector("[data-embargo-confirm]").click()');await waitUntil('state.interactionEvents.some(e=>e.sourceType==="victory-road-hostile")');
 assert.equal(store.read(file).state.pokemonRecords.find(p=>p.id==='smog-browser-0').effectBuffs[0].status,'active');
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');
 const protectedOwner=await evaluate("(async()=>{let protectedOwner='';for(let i=0;i<100;i++){const a=state.interactionEvents.find(e=>e.sourceType==='victory-road-hostile');if(a.status==='resolved')return protectedOwner;const s=currentInteractionPromptStep(a),p=currentInteractionPromptPriority(a,s,state);if(p.complete){scheduleRefereeCompletion();await new Promise(r=>setTimeout(r,50));continue;}const player=state.players.find(t=>t.id===p.currentPriorityPlayerId);if("+JSON.stringify(negate)+"&&!protectedOwner&&s.kind==='event'&&a.payload.targetPlayerId===player.id){if(!liveRefereeTokenCanUseNow({name:'Immunity',metadata:tokenEffectMetadataByName('Immunity')},{pendingEvent:a,currentPromptStep:s},player))throw Error('Immunity unavailable');await sendRefereeCommand('respond',{activityId:a.id,promptId:s.id,playerId:player.id,inventoryRecordId:'smog-immunity:'+player.id});protectedOwner=player.id;}else await sendRefereeCommand('pass',{activityId:a.id,promptId:s.id,playerId:player.id});}throw Error('Smog did not finish');})()");assert.equal(Boolean(protectedOwner),negate);
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');
 const saved=store.read(file);for(const [i,owner] of owners.entries())assert.equal(saved.state.pokemonRecords.find(p=>p.id==='smog-browser-'+i).effectBuffs[0].status,'active');
 if(wicked){assert.equal(Object.keys(saved.victoryRoadDowngradeRolls).length,surging?3:1);const affected=owners.findIndex(o=>o!==protectedOwner);const changed=saved.state.pokemonRecords.find(p=>p.id==='smog-browser-'+affected);assert.notEqual(changed.name,g.state.pokemonRecords.find(p=>p.id===changed.id).name);assert.equal(saved.state.lingeringStatuses.filter(s=>s.type==='evolutionary-ceiling').length,affected===0?(surging?3:1):0);const delivered=await evaluate('fetch("/api/games/'+gameId+'/state").then(r=>r.json())');assert.equal(delivered.game?.victoryRoadDowngradeRolls,undefined);}
 assert.deepEqual(saved.state.lingeringStatuses.filter(s=>s.payload?.totalEmbargo).map(s=>s.targetPlayerId),negate?[]:[owners[0]]);
 const decision=saved.undoFoundation.decisions.at(-1),undone=await evaluate('fetch("/api/games/'+gameId+'/undo",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify('+JSON.stringify({command:'undo',decisionId:decision.id,requestId:'smog-root-undo',expectedVersion:saved.version})+')}).then(async r=>({status:r.status,body:await r.json()}))');assert.equal(undone.status,200,JSON.stringify(undone.body));
 assert.ok(store.read(file).state.pokemonRecords.filter(p=>p.id.startsWith('smog-browser-')).every(p=>p.effectBuffs[0].status==='active'));assert.equal(store.read(file).state.lingeringStatuses.filter(s=>s.payload?.totalEmbargo).length,0);assertNoNewBrowserErrors(errorStart);
});


for(const negate of [false])test(`[V4-CONTROL11] Rebrand negate=${negate}, persistence and undo`,async()=>{
 const variant=11,wicked=false,surging=false;
 const marker='v4-control'+variant+'-'+negate,errorStart=browserErrors.length;
 const gameId=await navigateProduction(controlStateFixture(marker),marker);await enableFixtureHost(gameId);await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation()');
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json'),g=store.read(file),playerId=g.state.activePlayerId;
 g.state.phaseState[`${g.state.series}:G${g.state.gym}`]={currentPhase:'battle-results',flowState:'victoryRoad'};g.state.interactionEvents=[];g.state.lingeringStatuses=[];
 const owners=g.state.players.slice(0,2).map(p=>p.id);
 for(const [i,owner] of owners.entries())g.state.pokemonRecords.push({id:'smog-browser-'+i,name:wicked?(i?'Eevee':'Charizard'):(i?'Pikachu':'Abra'),trainerId:owner,status:'Active',rosterType:'Active',effectBuffs:[{id:'smog-buff-'+i,type:'levelBonus',amount:2,status:'active',duration:'permanent',label:'+2 Levels'}]});
 if(surging)for(const i of [0,1])for(const j of [1,2])g.state.pokemonRecords.push({...structuredClone(g.state.pokemonRecords.find(p=>p.id==='smog-browser-'+i)),id:'smog-browser-'+i+'-'+j});
 g.state.players.forEach((p,i)=>p.trainerClass=['Hiker','Fisherman','Ranger'][i%3]);
 g.state.players.forEach(p=>p.inventory.push({id:'smog-immunity:'+p.id,name:'Immunity',type:'TOKEN',tokenDefinitionId:'immunity'}));
 g.state.gymResults=[{id:'smog-result',key:`${g.state.series}:G${g.state.gym}`,finalizedAt:'now',placements:g.state.players.map((p,i)=>({playerId:p.id,rank:p.id===playerId?2:i+3}))}];
 const L=require('../victory-road-ledger'),R=require('../victory-road-runtime'),draw=(pool,id)=>(pool.slice(0,pool.findIndex(p=>p.id===id)).reduce((n,p)=>n+p.weight,0)+.001)/pool.reduce((n,p)=>n+p.weight,0),values=[draw(R.gatePool(2),'control'),.99];
 const started=L.start(g,{playerId,expectedVersion:g.version,requestId:'start'},{now:'now',random:()=>values.shift()});assert.equal(started.ok,true,started.reason);g.victoryRoad=started.ledger;
 const selected=L.select(g,{playerId,rollId:started.roll.id,expectedVersion:g.version,requestId:'select'},{now:'now',eligibility:()=>true,random:()=>draw(R.slicePool('control',2),'rebrand')});assert.equal(selected.ok,true,selected.reason);g.victoryRoad=selected.ledger;g.victoryRoad.rolls[0].gateAcceptedAt='now';store.write(file,g);
 await evaluate('loadBackendState({renderAfter:false})');await evaluate('state.activePage="battlePhase";render();document.querySelector("[data-vr-saved]").click()');
 await waitUntil('!!document.querySelector("[data-vr-command=accept-spin]")');await evaluate('document.querySelector("[data-vr-command=accept-spin]").click()');await waitUntil('!!document.querySelector("[data-rebrand-confirm]")');
 for(const owner of owners)await evaluate('document.querySelector('+JSON.stringify('[data-rebrand-trainer="'+owner+'"]')+').click()');
 await evaluate('document.querySelector("[data-vr-training]").scrollIntoView({block:"center"})');const shot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,'../artifacts/'+marker+'-picker.png'),Buffer.from(shot.data,'base64'));
 await evaluate('document.querySelector("[data-rebrand-confirm]").click()');await waitUntil('state.interactionEvents.some(e=>e.sourceType==="victory-road-hostile")');
 assert.equal(store.read(file).state.pokemonRecords.find(p=>p.id==='smog-browser-0').effectBuffs[0].status,'active');
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');
 const protectedOwner=await evaluate("(async()=>{let protectedOwner='';for(let i=0;i<100;i++){const a=state.interactionEvents.find(e=>e.sourceType==='victory-road-hostile');if(a.status==='resolved')return protectedOwner;const s=currentInteractionPromptStep(a),p=currentInteractionPromptPriority(a,s,state);if(p.complete){scheduleRefereeCompletion();await new Promise(r=>setTimeout(r,50));continue;}const player=state.players.find(t=>t.id===p.currentPriorityPlayerId);if("+JSON.stringify(negate)+"&&!protectedOwner&&s.kind==='event'&&a.payload.targetPlayerId===player.id){if(!liveRefereeTokenCanUseNow({name:'Immunity',metadata:tokenEffectMetadataByName('Immunity')},{pendingEvent:a,currentPromptStep:s},player))throw Error('Immunity unavailable');await sendRefereeCommand('respond',{activityId:a.id,promptId:s.id,playerId:player.id,inventoryRecordId:'smog-immunity:'+player.id});protectedOwner=player.id;}else await sendRefereeCommand('pass',{activityId:a.id,promptId:s.id,playerId:player.id});}throw Error('Smog did not finish');})()");assert.equal(Boolean(protectedOwner),negate);
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');
 const saved=store.read(file);for(const [i,owner] of owners.entries())assert.equal(saved.state.pokemonRecords.find(p=>p.id==='smog-browser-'+i).effectBuffs[0].status,'active');
 if(wicked){assert.equal(Object.keys(saved.victoryRoadDowngradeRolls).length,surging?3:1);const affected=owners.findIndex(o=>o!==protectedOwner);const changed=saved.state.pokemonRecords.find(p=>p.id==='smog-browser-'+affected);assert.notEqual(changed.name,g.state.pokemonRecords.find(p=>p.id===changed.id).name);assert.equal(saved.state.lingeringStatuses.filter(s=>s.type==='evolutionary-ceiling').length,affected===0?(surging?3:1):0);const delivered=await evaluate('fetch("/api/games/'+gameId+'/state").then(r=>r.json())');assert.equal(delivered.game?.victoryRoadDowngradeRolls,undefined);}
 assert.equal(saved.state.classAcquisitions.length,2);
 for(let i=0;i<2;i++){
  await evaluate('state.liveRefereeCollapsed=false;render()');await waitUntil('!!document.querySelector("[data-rebrand-command=roll]")');await evaluate('document.querySelector("[data-rebrand-command=roll]").click()');await waitUntil('!!document.querySelector("[data-rebrand-command=lock]")');
  await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');await evaluate('state.liveRefereeCollapsed=false;render()');await waitUntil('!!document.querySelector("[data-rebrand-command=lock]")');await evaluate('document.querySelector("[data-rebrand-command=lock]").click()');await waitUntil('state.classAcquisitions.filter(s=>s.status==="completed").length==='+ (i+1));
 }
 assert.equal(store.read(file).state.classChangeRecords.length,2);
 for(let i=0;i<4;i++){const current=store.read(file),d=current.undoFoundation.decisions.filter(d=>d.type==='undoRebrandDecision'&&d.status==='available').at(-1);assert.ok(d);const result=await evaluate('fetch("/api/games/'+gameId+'/undo",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify('+JSON.stringify({command:'undo',decisionId:d.id,requestId:'class-undo-'+i,expectedVersion:current.version})+')}).then(async r=>({status:r.status,body:await r.json()}))');assert.equal(result.status,200,JSON.stringify(result.body));}
 const restored=store.read(file);

 const decision=restored.undoFoundation.decisions.filter(d=>d.type==='undoRefereeResolution'&&d.status==='available').at(-1),undone=await evaluate('fetch("/api/games/'+gameId+'/undo",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify('+JSON.stringify({command:'undo',decisionId:decision.id,requestId:'smog-root-undo',expectedVersion:restored.version})+')}).then(async r=>({status:r.status,body:await r.json()}))');assert.equal(undone.status,200,JSON.stringify(undone.body));
 assert.ok(store.read(file).state.pokemonRecords.filter(p=>p.id.startsWith('smog-browser-')).every(p=>p.effectBuffs[0].status==='active'));assert.equal(store.read(file).state.lingeringStatuses.filter(s=>s.payload?.totalEmbargo).length,0);assertNoNewBrowserErrors(errorStart);
});


for(const negate of [false,true])test(`[V4-CONTROL12] Loadout Reroll negate=${negate}, persistence and undo`,async()=>{
 const variant=12,wicked=false,surging=false;
 const marker='v4-control'+variant+'-'+negate,errorStart=browserErrors.length;
 const gameId=await navigateProduction(controlStateFixture(marker),marker);await enableFixtureHost(gameId);await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation()');
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json'),g=store.read(file),playerId=g.state.activePlayerId;
 g.state.phaseState[`${g.state.series}:G${g.state.gym}`]={currentPhase:'battle-results',flowState:'victoryRoad'};g.state.interactionEvents=[];g.state.lingeringStatuses=[];
 const owners=g.state.players.slice(0,2).map(p=>p.id);
 for(const [i,owner] of owners.entries())g.state.pokemonRecords.push({id:'smog-browser-'+i,name:wicked?(i?'Eevee':'Charizard'):(i?'Pikachu':'Abra'),trainerId:owner,status:'Active',rosterType:'Active',effectBuffs:[{id:'smog-buff-'+i,type:'levelBonus',amount:2,status:'active',duration:'permanent',label:'+2 Levels'}]});
 if(surging)for(const i of [0,1])for(const j of [1,2])g.state.pokemonRecords.push({...structuredClone(g.state.pokemonRecords.find(p=>p.id==='smog-browser-'+i)),id:'smog-browser-'+i+'-'+j});
 g.state.players.find(p=>p.id===owners[0]).perks=['Clearance Hunter'];
 g.state.players.forEach(p=>p.inventory.push({id:'smog-immunity:'+p.id,name:'Immunity',type:'TOKEN',tokenDefinitionId:'immunity'}));
 g.state.gymResults=[{id:'smog-result',key:`${g.state.series}:G${g.state.gym}`,finalizedAt:'now',placements:g.state.players.map((p,i)=>({playerId:p.id,rank:p.id===playerId?2:i+3}))}];
 const L=require('../victory-road-ledger'),R=require('../victory-road-runtime'),draw=(pool,id)=>(pool.slice(0,pool.findIndex(p=>p.id===id)).reduce((n,p)=>n+p.weight,0)+.001)/pool.reduce((n,p)=>n+p.weight,0),values=[draw(R.gatePool(2),'control'),.99];
 const started=L.start(g,{playerId,expectedVersion:g.version,requestId:'start'},{now:'now',random:()=>values.shift()});assert.equal(started.ok,true,started.reason);g.victoryRoad=started.ledger;
 const selected=L.select(g,{playerId,rollId:started.roll.id,expectedVersion:g.version,requestId:'select'},{now:'now',eligibility:()=>true,random:()=>draw(R.slicePool('control',2),'loadout-reroll')});assert.equal(selected.ok,true,selected.reason);g.victoryRoad=selected.ledger;g.victoryRoad.rolls[0].gateAcceptedAt='now';store.write(file,g);
 await evaluate('loadBackendState({renderAfter:false})');await evaluate('state.activePage="battlePhase";render();document.querySelector("[data-vr-saved]").click()');
 await waitUntil('!!document.querySelector("[data-vr-command=accept-spin]")');await evaluate('document.querySelector("[data-vr-command=accept-spin]").click()');await waitUntil('!!document.querySelector("[data-embargo-confirm]")');
 await evaluate('document.querySelector('+JSON.stringify('[data-embargo-trainer="'+owners[0]+'"]')+').click()');
 await evaluate('document.querySelector("[data-vr-training]").scrollIntoView({block:"center"})');const shot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,'../artifacts/'+marker+'-picker.png'),Buffer.from(shot.data,'base64'));
 await evaluate('document.querySelector("[data-embargo-confirm]").click()');await waitUntil('state.interactionEvents.some(e=>e.sourceType==="victory-road-hostile")');
 assert.equal(store.read(file).state.pokemonRecords.find(p=>p.id==='smog-browser-0').effectBuffs[0].status,'active');
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');
 const protectedOwner=await evaluate("(async()=>{let protectedOwner='';for(let i=0;i<100;i++){const a=state.interactionEvents.find(e=>e.sourceType==='victory-road-hostile');if(a.status==='resolved')return protectedOwner;const s=currentInteractionPromptStep(a),p=currentInteractionPromptPriority(a,s,state);if(p.complete){scheduleRefereeCompletion();await new Promise(r=>setTimeout(r,50));continue;}const player=state.players.find(t=>t.id===p.currentPriorityPlayerId);if("+JSON.stringify(negate)+"&&!protectedOwner&&s.kind==='event'&&a.payload.targetPlayerId===player.id){if(!liveRefereeTokenCanUseNow({name:'Immunity',metadata:tokenEffectMetadataByName('Immunity')},{pendingEvent:a,currentPromptStep:s},player))throw Error('Immunity unavailable');await sendRefereeCommand('respond',{activityId:a.id,promptId:s.id,playerId:player.id,inventoryRecordId:'smog-immunity:'+player.id});protectedOwner=player.id;}else await sendRefereeCommand('pass',{activityId:a.id,promptId:s.id,playerId:player.id});}throw Error('Smog did not finish');})()");assert.equal(Boolean(protectedOwner),negate);
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');
 const saved=store.read(file);for(const [i,owner] of owners.entries())assert.equal(saved.state.pokemonRecords.find(p=>p.id==='smog-browser-'+i).effectBuffs[0].status,'active');
 if(wicked){assert.equal(Object.keys(saved.victoryRoadDowngradeRolls).length,surging?3:1);const affected=owners.findIndex(o=>o!==protectedOwner);const changed=saved.state.pokemonRecords.find(p=>p.id==='smog-browser-'+affected);assert.notEqual(changed.name,g.state.pokemonRecords.find(p=>p.id===changed.id).name);assert.equal(saved.state.lingeringStatuses.filter(s=>s.type==='evolutionary-ceiling').length,affected===0?(surging?3:1):0);const delivered=await evaluate('fetch("/api/games/'+gameId+'/state").then(r=>r.json())');assert.equal(delivered.game?.victoryRoadDowngradeRolls,undefined);}
 assert.equal((saved.state.perkSystem?.assignments||[]).filter(a=>a.playerId===owners[0]&&a.status==='active').length,negate?0:1);const delivery=await evaluate('fetch("/api/games/'+gameId+'/state").then(r=>r.json())');assert.equal(delivery.game?.victoryRoadLoadoutResults,undefined);
 const decision=saved.undoFoundation.decisions.at(-1),undone=await evaluate('fetch("/api/games/'+gameId+'/undo",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify('+JSON.stringify({command:'undo',decisionId:decision.id,requestId:'smog-root-undo',expectedVersion:saved.version})+')}).then(async r=>({status:r.status,body:await r.json()}))');assert.equal(undone.status,200,JSON.stringify(undone.body));
 assert.ok(store.read(file).state.pokemonRecords.filter(p=>p.id.startsWith('smog-browser-')).every(p=>p.effectBuffs[0].status==='active'));assert.equal(store.read(file).state.lingeringStatuses.filter(s=>s.payload?.totalEmbargo).length,0);assert.deepEqual(store.read(file).state.players.find(p=>p.id===owners[0]).perks,['Clearance Hunter']);assertNoNewBrowserErrors(errorStart);
});



test('[V4-CONTROL-COMBINED] normal Gate draw and reward Reroll use separate production windows',async()=>{
 const marker='v4-control-combined',errorStart=browserErrors.length;
 const gameId=await navigateProduction(controlStateFixture(marker),marker);await enableFixtureHost(gameId);await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation()');
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json'),g=store.read(file),playerId=g.state.activePlayerId;
 g.state.phaseState[`${g.state.series}:G${g.state.gym}`]={currentPhase:'battle-results',flowState:'victoryRoad'};g.state.interactionEvents=[];g.state.lingeringStatuses=[];
 g.state.gymResults=[{id:'v3-result',key:`${g.state.series}:G${g.state.gym}`,finalizedAt:'now',placements:g.state.players.map((p,i)=>({playerId:p.id,rank:p.id===playerId?2:i+3}))}];
 for(const [i,name] of ['Abra','Pikachu','Lucario'].entries())g.state.pokemonRecords.push({id:'mastery-target-'+i,name,trainerId:playerId,status:'Active',rosterType:'Active',naturalTier:'Safari',effectBuffs:[]});
 g.state.players.find(p=>p.id===playerId).inventory.push({id:'v3-reroll',name:'Reroll',type:'TOKEN',tokenDefinitionId:'reroll-token'});
 const started=require('../victory-road-ledger').start(g,{playerId,expectedVersion:g.version,requestId:'start'},{now:'now',random:()=>{const pool=require('../victory-road-runtime').gatePool(2);return (pool.slice(0,pool.findIndex(p=>p.id==='control')).reduce((n,p)=>n+p.weight,0)+.01)/pool.reduce((n,p)=>n+p.weight,0);}});assert.equal(started.ok,true,started.reason);g.victoryRoad=started.ledger;const original=g.victoryRoad.rolls[0];assert.equal(original.gateId,'control');store.write(file,g);
 await evaluate('loadBackendState({renderAfter:false})');await evaluate('state.activePage="battlePhase";render();document.querySelector("[data-vr-saved]").click()');

 await waitUntil('document.querySelector("[data-vr-command=accept-spin]")?.dataset.spinStage==="gate"');
 await evaluate('document.querySelector("[data-vr-command=accept-spin]").click()');
 await waitUntil('!!document.querySelector("[data-vr-command=draw-reward]")');
 await evaluate('document.querySelector("[data-vr-command=draw-reward]").click()');
 await waitUntil('document.querySelector("[data-vr-command=reroll-spin]")?.dataset.spinStage==="slice"');
 const shiny=store.read(file).victoryRoad.rolls[0].shiny;

 await waitUntil('!!document.querySelector("[data-vr-command=reroll-spin]")');await evaluate('document.querySelector("[data-vr-command=reroll-spin]").click()');
 await waitUntil('state.interactionEvents.some(e=>e.payload?.victoryRoadRollId)');
 await evaluate('renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');
 await waitUntil('document.querySelector("[data-vr-spins]").textContent.includes("Resolve responses")');
 await evaluate('state.liveRefereeCollapsed=false;renderLiveRefereePanel()');
 assert.match(await evaluate('document.getElementById("liveRefereePanel").textContent'),/Reroll/);
 assert.equal(store.read(file).state.tokenConsumptions.filter(c=>c.tokenDefinitionId==='reroll-token').length,1);
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');await evaluate('renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');
 await waitUntil('document.querySelector("[data-vr-spins]").textContent.includes("Resolve responses")');assert.equal(await evaluate('!!document.querySelector("[data-vr-command=accept-spin]")'),false);
 for(let n=0;n<6;n++){
  if(await evaluate('state.interactionEvents.find(e=>e.payload?.victoryRoadRollId)?.status!=="open"'))break;
  if(await evaluate('getCurrentLivePrompt().priorityComplete'))break;
  await evaluate('liveRefereeQaSeat=getCurrentLivePrompt().currentPriorityPlayerId;state.liveRefereeSelectedPlayerId=liveRefereeQaSeat;state.liveRefereeScreen="play";state.liveRefereeCollapsed=false;renderLiveRefereePanel()');
  const before=await evaluate('state.interactionEvents.find(e=>e.payload?.victoryRoadRollId).responses.length');
  assert.equal(await evaluate('!!document.querySelector("[data-live-referee-no-response]")'),true,await evaluate('document.getElementById("liveRefereePanel").textContent'));
  await evaluate('document.querySelector("[data-live-referee-no-response]").click()');
  await waitUntil(`state.interactionEvents.find(e=>e.payload?.victoryRoadRollId).responses.length>${before}`);
 }
 await waitUntil('state.interactionEvents.find(e=>e.payload?.victoryRoadRollId)?.status==="resolved"');
 await evaluate('renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-vr-command=accept-spin]")');
 await evaluate('document.querySelector("[data-vr-command=accept-spin]").click()');

 await waitUntil('!document.querySelector("[data-vr-spins] [data-vr-command=accept-spin]")');
 const accepted=store.read(file).victoryRoad.rolls[0];assert.ok(accepted.sliceAcceptedAt);assert.equal(accepted.sliceRevision,2);assert.equal(accepted.shiny,shiny);assert.equal(accepted.gateId,'control');
 assert.equal(store.read(file).postRollWindows.find(w=>w.source.stage==='slice').status,'accepted');
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');assert.equal(store.read(file).victoryRoad.rolls[0].sliceId,accepted.sliceId);
 assert.equal((store.read(file).victoryRoad.grants||[]).length,0);assertNoNewBrowserErrors(errorStart);
});


for(const negate of [false,true])test(`[V4-IDENTITY6] Loadout Reroll negate=${negate}, persistence and undo`,async()=>{
 const variant=12,wicked=false,surging=false;
 const marker='v4-identity'+variant+'-'+negate,errorStart=browserErrors.length;
 const gameId=await navigateProduction(controlStateFixture(marker),marker);await enableFixtureHost(gameId);await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation()');
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json'),g=store.read(file),playerId=g.state.activePlayerId;
 g.state.phaseState[`${g.state.series}:G${g.state.gym}`]={currentPhase:'battle-results',flowState:'victoryRoad'};g.state.interactionEvents=[];g.state.lingeringStatuses=[];
 const owners=g.state.players.slice(0,2).map(p=>p.id);
 for(const [i,owner] of owners.entries())g.state.pokemonRecords.push({id:'smog-browser-'+i,name:wicked?(i?'Eevee':'Charizard'):(i?'Pikachu':'Abra'),trainerId:owner,status:'Active',rosterType:'Active',effectBuffs:[{id:'smog-buff-'+i,type:'levelBonus',amount:2,status:'active',duration:'permanent',label:'+2 Levels'}]});
 if(surging)for(const i of [0,1])for(const j of [1,2])g.state.pokemonRecords.push({...structuredClone(g.state.pokemonRecords.find(p=>p.id==='smog-browser-'+i)),id:'smog-browser-'+i+'-'+j});
 g.state.players.find(p=>p.id===owners[0]).perks=['Clearance Hunter'];
 g.state.players.forEach(p=>p.inventory.push({id:'smog-immunity:'+p.id,name:'Immunity',type:'TOKEN',tokenDefinitionId:'immunity'}));
 g.state.gymResults=[{id:'smog-result',key:`${g.state.series}:G${g.state.gym}`,finalizedAt:'now',placements:g.state.players.map((p,i)=>({playerId:p.id,rank:p.id===playerId?2:i+3}))}];
 const L=require('../victory-road-ledger'),R=require('../victory-road-runtime'),draw=(pool,id)=>(pool.slice(0,pool.findIndex(p=>p.id===id)).reduce((n,p)=>n+p.weight,0)+.001)/pool.reduce((n,p)=>n+p.weight,0),values=[draw(R.gatePool(2),'identity'),.99];
 const started=L.start(g,{playerId,expectedVersion:g.version,requestId:'start'},{now:'now',random:()=>values.shift()});assert.equal(started.ok,true,started.reason);g.victoryRoad=started.ledger;
 const selected=L.select(g,{playerId,rollId:started.roll.id,expectedVersion:g.version,requestId:'select'},{now:'now',eligibility:()=>true,random:()=>draw(R.slicePool('identity',2),'loadout-reroll')});assert.equal(selected.ok,true,selected.reason);g.victoryRoad=selected.ledger;g.victoryRoad.rolls[0].gateAcceptedAt='now';store.write(file,g);
 await evaluate('loadBackendState({renderAfter:false})');await evaluate('state.activePage="battlePhase";render();document.querySelector("[data-vr-saved]").click()');
 await waitUntil('!!document.querySelector("[data-vr-command=accept-spin]")');await evaluate('document.querySelector("[data-vr-command=accept-spin]").click()');await waitUntil('!!document.querySelector("[data-embargo-confirm]")');
 await evaluate('document.querySelector('+JSON.stringify('[data-embargo-trainer="'+owners[0]+'"]')+').click()');
 await evaluate('document.querySelector("[data-vr-training]").scrollIntoView({block:"center"})');const shot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,'../artifacts/'+marker+'-picker.png'),Buffer.from(shot.data,'base64'));
 await evaluate('document.querySelector("[data-embargo-confirm]").click()');await waitUntil('state.interactionEvents.some(e=>e.sourceType==="victory-road-hostile")');
 assert.equal(store.read(file).state.pokemonRecords.find(p=>p.id==='smog-browser-0').effectBuffs[0].status,'active');
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');
 const protectedOwner=await evaluate("(async()=>{let protectedOwner='';for(let i=0;i<100;i++){const a=state.interactionEvents.find(e=>e.sourceType==='victory-road-hostile');if(a.status==='resolved')return protectedOwner;const s=currentInteractionPromptStep(a),p=currentInteractionPromptPriority(a,s,state);if(p.complete){scheduleRefereeCompletion();await new Promise(r=>setTimeout(r,50));continue;}const player=state.players.find(t=>t.id===p.currentPriorityPlayerId);if("+JSON.stringify(negate)+"&&!protectedOwner&&s.kind==='event'&&a.payload.targetPlayerId===player.id){if(!liveRefereeTokenCanUseNow({name:'Immunity',metadata:tokenEffectMetadataByName('Immunity')},{pendingEvent:a,currentPromptStep:s},player))throw Error('Immunity unavailable');await sendRefereeCommand('respond',{activityId:a.id,promptId:s.id,playerId:player.id,inventoryRecordId:'smog-immunity:'+player.id});protectedOwner=player.id;}else await sendRefereeCommand('pass',{activityId:a.id,promptId:s.id,playerId:player.id});}throw Error('Smog did not finish');})()");assert.equal(Boolean(protectedOwner),negate);
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');
 const saved=store.read(file);for(const [i,owner] of owners.entries())assert.equal(saved.state.pokemonRecords.find(p=>p.id==='smog-browser-'+i).effectBuffs[0].status,'active');
 if(wicked){assert.equal(Object.keys(saved.victoryRoadDowngradeRolls).length,surging?3:1);const affected=owners.findIndex(o=>o!==protectedOwner);const changed=saved.state.pokemonRecords.find(p=>p.id==='smog-browser-'+affected);assert.notEqual(changed.name,g.state.pokemonRecords.find(p=>p.id===changed.id).name);assert.equal(saved.state.lingeringStatuses.filter(s=>s.type==='evolutionary-ceiling').length,affected===0?(surging?3:1):0);const delivered=await evaluate('fetch("/api/games/'+gameId+'/state").then(r=>r.json())');assert.equal(delivered.game?.victoryRoadDowngradeRolls,undefined);}
 assert.equal((saved.state.perkSystem?.assignments||[]).filter(a=>a.playerId===owners[0]&&a.status==='active').length,negate?0:1);const delivery=await evaluate('fetch("/api/games/'+gameId+'/state").then(r=>r.json())');assert.equal(delivery.game?.victoryRoadLoadoutResults,undefined);
 const decision=saved.undoFoundation.decisions.at(-1),undone=await evaluate('fetch("/api/games/'+gameId+'/undo",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify('+JSON.stringify({command:'undo',decisionId:decision.id,requestId:'smog-root-undo',expectedVersion:saved.version})+')}).then(async r=>({status:r.status,body:await r.json()}))');assert.equal(undone.status,200,JSON.stringify(undone.body));
 assert.ok(store.read(file).state.pokemonRecords.filter(p=>p.id.startsWith('smog-browser-')).every(p=>p.effectBuffs[0].status==='active'));assert.equal(store.read(file).state.lingeringStatuses.filter(s=>s.payload?.totalEmbargo).length,0);assert.deepEqual(store.read(file).state.players.find(p=>p.id===owners[0]).perks,['Clearance Hunter']);assertNoNewBrowserErrors(errorStart);
});




for(const negate of [false,true])test(`[V4-IDENTITY5] Perk Rebrand negate=${negate}, persistence and undo`,async()=>{
 const variant=12,wicked=false,surging=false;
 const marker='v4-identity-perk'+variant+'-'+negate,errorStart=browserErrors.length;
 const gameId=await navigateProduction(controlStateFixture(marker),marker);await enableFixtureHost(gameId);await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation()');
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json'),g=store.read(file),playerId=g.state.activePlayerId;
 g.state.phaseState[`${g.state.series}:G${g.state.gym}`]={currentPhase:'battle-results',flowState:'victoryRoad'};g.state.interactionEvents=[];g.state.lingeringStatuses=[];
 const owners=g.state.players.slice(0,2).map(p=>p.id);
 for(const [i,owner] of owners.entries())g.state.pokemonRecords.push({id:'smog-browser-'+i,name:wicked?(i?'Eevee':'Charizard'):(i?'Pikachu':'Abra'),trainerId:owner,status:'Active',rosterType:'Active',effectBuffs:[{id:'smog-buff-'+i,type:'levelBonus',amount:2,status:'active',duration:'permanent',label:'+2 Levels'}]});
 if(surging)for(const i of [0,1])for(const j of [1,2])g.state.pokemonRecords.push({...structuredClone(g.state.pokemonRecords.find(p=>p.id==='smog-browser-'+i)),id:'smog-browser-'+i+'-'+j});
 g.state.players.find(p=>p.id===owners[0]).perks=['Clearance Hunter'];
 g.state.players.forEach(p=>p.inventory.push({id:'smog-immunity:'+p.id,name:'Immunity',type:'TOKEN',tokenDefinitionId:'immunity'}));
 g.state.gymResults=[{id:'smog-result',key:`${g.state.series}:G${g.state.gym}`,finalizedAt:'now',placements:g.state.players.map((p,i)=>({playerId:p.id,rank:p.id===playerId?2:i+3}))}];
 const L=require('../victory-road-ledger'),R=require('../victory-road-runtime'),draw=(pool,id)=>(pool.slice(0,pool.findIndex(p=>p.id===id)).reduce((n,p)=>n+p.weight,0)+.001)/pool.reduce((n,p)=>n+p.weight,0),values=[draw(R.gatePool(2),'identity'),.99];
 const started=L.start(g,{playerId,expectedVersion:g.version,requestId:'start'},{now:'now',random:()=>values.shift()});assert.equal(started.ok,true,started.reason);g.victoryRoad=started.ledger;
 const selected=L.select(g,{playerId,rollId:started.roll.id,expectedVersion:g.version,requestId:'select'},{now:'now',eligibility:()=>true,random:()=>draw(R.slicePool('identity',2),'perk-rebrand')});assert.equal(selected.ok,true,selected.reason);g.victoryRoad=selected.ledger;g.victoryRoad.rolls[0].gateAcceptedAt='now';store.write(file,g);
 await evaluate('loadBackendState({renderAfter:false})');await evaluate('state.activePage="battlePhase";render();document.querySelector("[data-vr-saved]").click()');
 await waitUntil('!!document.querySelector("[data-vr-command=accept-spin]")');await evaluate('document.querySelector("[data-vr-command=accept-spin]").click()');await waitUntil('!!document.querySelector("[data-perk-confirm]")');
 await evaluate('document.querySelector('+JSON.stringify('[data-perk-trainer="'+owners[0]+'"]')+').click()');
 await evaluate('document.querySelector("[data-perk-key]").click()');
 await evaluate('document.querySelector("[data-vr-training]").scrollIntoView({block:"center"})');const shot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,'../artifacts/'+marker+'-picker.png'),Buffer.from(shot.data,'base64'));
 await evaluate('document.querySelector("[data-perk-confirm]").click()');await waitUntil('state.interactionEvents.some(e=>e.sourceType==="victory-road-hostile")');
 assert.equal(store.read(file).state.pokemonRecords.find(p=>p.id==='smog-browser-0').effectBuffs[0].status,'active');
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');
 const protectedOwner=await evaluate("(async()=>{let protectedOwner='';for(let i=0;i<100;i++){const a=state.interactionEvents.find(e=>e.sourceType==='victory-road-hostile');if(a.status==='resolved')return protectedOwner;const s=currentInteractionPromptStep(a),p=currentInteractionPromptPriority(a,s,state);if(p.complete){scheduleRefereeCompletion();await new Promise(r=>setTimeout(r,50));continue;}const player=state.players.find(t=>t.id===p.currentPriorityPlayerId);if("+JSON.stringify(negate)+"&&!protectedOwner&&s.kind==='event'&&a.payload.targetPlayerId===player.id){if(!liveRefereeTokenCanUseNow({name:'Immunity',metadata:tokenEffectMetadataByName('Immunity')},{pendingEvent:a,currentPromptStep:s},player))throw Error('Immunity unavailable');await sendRefereeCommand('respond',{activityId:a.id,promptId:s.id,playerId:player.id,inventoryRecordId:'smog-immunity:'+player.id});protectedOwner=player.id;}else await sendRefereeCommand('pass',{activityId:a.id,promptId:s.id,playerId:player.id});}throw Error('Smog did not finish');})()");assert.equal(Boolean(protectedOwner),negate);
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');
 const saved=store.read(file);for(const [i,owner] of owners.entries())assert.equal(saved.state.pokemonRecords.find(p=>p.id==='smog-browser-'+i).effectBuffs[0].status,'active');
 if(wicked){assert.equal(Object.keys(saved.victoryRoadDowngradeRolls).length,surging?3:1);const affected=owners.findIndex(o=>o!==protectedOwner);const changed=saved.state.pokemonRecords.find(p=>p.id==='smog-browser-'+affected);assert.notEqual(changed.name,g.state.pokemonRecords.find(p=>p.id===changed.id).name);assert.equal(saved.state.lingeringStatuses.filter(s=>s.type==='evolutionary-ceiling').length,affected===0?(surging?3:1):0);const delivered=await evaluate('fetch("/api/games/'+gameId+'/state").then(r=>r.json())');assert.equal(delivered.game?.victoryRoadDowngradeRolls,undefined);}
 assert.equal((saved.state.perkSystem?.assignments||[]).filter(a=>a.playerId===owners[0]&&a.status==='active').length,negate?0:1);const delivery=await evaluate('fetch("/api/games/'+gameId+'/state").then(r=>r.json())');assert.equal(delivery.game?.victoryRoadLoadoutResults,undefined);
 const decision=saved.undoFoundation.decisions.at(-1),undone=await evaluate('fetch("/api/games/'+gameId+'/undo",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify('+JSON.stringify({command:'undo',decisionId:decision.id,requestId:'smog-root-undo',expectedVersion:saved.version})+')}).then(async r=>({status:r.status,body:await r.json()}))');assert.equal(undone.status,200,JSON.stringify(undone.body));
 assert.ok(store.read(file).state.pokemonRecords.filter(p=>p.id.startsWith('smog-browser-')).every(p=>p.effectBuffs[0].status==='active'));assert.equal(store.read(file).state.lingeringStatuses.filter(s=>s.payload?.totalEmbargo).length,0);assert.deepEqual(store.read(file).state.players.find(p=>p.id===owners[0]).perks,['Clearance Hunter']);assertNoNewBrowserErrors(errorStart);
});




test('[V4-IDENTITY5-REDIRECT] attacker chooses after Smokescreen through Live Referee and reload',async t=>{
 const marker='v4-identity-perk-redirect',errorStart=browserErrors.length;
 const gameId=await navigateProduction(controlStateFixture(marker),marker);await enableFixtureHost(gameId);await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation()');
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json');let g=store.read(file);const playerId=g.state.activePlayerId,target=g.state.players.find(p=>p.id!==playerId).id;
 g.state.phaseState[g.state.series+':G'+g.state.gym]={currentPhase:'battle-results',flowState:'victoryRoad'};g.state.interactionEvents=[];g.state.lingeringStatuses=[];
 g.state.players.find(p=>p.id===target).perks=['Clearance Hunter'];g.state.players.find(p=>p.id===playerId).perks=['Quest Log'];
 g.state.players.find(p=>p.id===target).inventory.push({id:'redirect-smoke',name:'Smokescreen',type:'TOKEN',tokenDefinitionId:'smokescreen'});
 g.state.gymResults=[{id:'redirect-result',key:g.state.series+':G'+g.state.gym,finalizedAt:'now',placements:g.state.players.map((p,i)=>({playerId:p.id,rank:p.id===playerId?2:i+3}))}];
 const L=require('../victory-road-ledger'),R=require('../victory-road-runtime'),draw=(pool,id)=>(pool.slice(0,pool.findIndex(p=>p.id===id)).reduce((n,p)=>n+p.weight,0)+.001)/pool.reduce((n,p)=>n+p.weight,0),values=[draw(R.gatePool(2),'identity'),.99];
 let r=L.start(g,{playerId,expectedVersion:g.version,requestId:'start'},{now:'now',random:()=>values.shift()});assert.equal(r.ok,true,r.reason);g.victoryRoad=r.ledger;const rollId=r.roll.id;
 r=L.select(g,{playerId,rollId,expectedVersion:g.version,requestId:'select'},{now:'now',eligibility:()=>true,random:()=>draw(R.slicePool('identity',2),'perk-rebrand')});assert.equal(r.ok,true,r.reason);g.victoryRoad=r.ledger;
 const user=require('../room-authority').ownerId(g);r=require('../victory-road-roll-commands').execute(g,user,{command:'accept-spin',spinStage:'slice',playerId,rollId,expectedVersion:g.version,requestId:'accept'},'now');assert.equal(r.ok,true,r.reason);g=r.game;
 const perkKey=require('../victory-road-loadout').candidates(g.state,true).find(p=>p.playerId===target).perks[0].key;
 r=require('../victory-road-rewards').execute(g,user,{command:'claim',playerId,rollId,expectedVersion:g.version,requestId:'claim',choices:[{playerId:target,perkKey}]},'now');assert.equal(r.ok,true,r.reason);g=r.game;
 const priority=require('../referee-priority'),passAll=require('./referee-response-fixture').passAll;
 for(let n=0;n<10;n++){const e=g.state.interactionEvents[0],step=priority.currentInteractionPromptStep(e),p=priority.ensureInteractionPromptPriority(e,step,g.state);if(p.currentPriorityPlayerId===target)break;r=require('../referee-pass-command').apply(g,{activityId:e.id,promptId:step.id,playerId:p.currentPriorityPlayerId,requestId:'pass-'+n,expectedVersion:g.version});assert.equal(r.ok,true,r.error);g=r.game;}
 const e=g.state.interactionEvents[0],step=priority.currentInteractionPromptStep(e),wheel=require('../token-control-effects').smokescreenWheelPlayers(g.state);t.mock.method(require('node:crypto'),'randomInt',()=>wheel.findIndex(p=>p.id===playerId));
 r=require('../referee-response-command').apply(g,{activityId:e.id,promptId:step.id,playerId:target,inventoryRecordId:'redirect-smoke',requestId:'smoke',expectedVersion:g.version});assert.equal(r.ok,true,r.error);g=passAll(r.game);
 const response=priority.currentInteractionPromptStep(g.state.interactionEvents[0]);r=require('../referee-response-resolution').apply(g,{activityId:e.id,promptId:response.id,playerId:target,requestId:'smoke-resolve',expectedVersion:g.version},'now');assert.equal(r.ok,true,r.error);g=passAll(r.game);
 r=require('../referee-resolution-command').apply(g,{activityId:e.id,promptId:'event:'+e.id,playerId,requestId:'root',expectedVersion:g.version},'now');assert.equal(r.ok,true,r.error);g=r.game;assert.ok(g.state.interactionEvents[0].payload.perkRedirectPending);store.write(file,g);
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');await evaluate('state.liveRefereeCollapsed=false;liveRefereeScreen="play";renderLiveRefereePanel()');
 await waitUntil('!!document.querySelector("[data-redirect-perk]")');assert.equal(await evaluate('!!document.querySelector("[data-live-referee-no-response]")'),false);
 await evaluate('document.querySelector("[data-redirect-perk]").click()');const shot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,'../artifacts/'+marker+'.png'),Buffer.from(shot.data,'base64'));
 await evaluate('document.querySelector("[data-redirect-perk-confirm]").click()');await waitUntil('state.interactionEvents.some(e=>e.sourceType==="victory-road-hostile"&&e.status==="resolved")');
 const saved=store.read(file);assert.equal(saved.state.interactionEvents[0].responses.length,g.state.interactionEvents[0].responses.length);assert.equal(saved.state.perkSystem.assignments.filter(a=>a.playerId===playerId&&a.status==='active').length,1);assert.deepEqual(saved.state.players.find(p=>p.id===target).perks,['Clearance Hunter']);assertNoNewBrowserErrors(errorStart);
});

for(const slice of ['roll-a-perk','perk-ascension','rebrand-token'])test(`[V4-IDENTITY34] ${slice} saved reward production flow`,async()=>{
 const variant=34,wicked=false,surging=false;
 const marker='v4-identity34-'+slice,errorStart=browserErrors.length;
 const gameId=await navigateProduction(controlStateFixture(marker),marker);await enableFixtureHost(gameId);await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation()');
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json'),g=store.read(file),playerId=g.state.activePlayerId;
 g.state.phaseState[`${g.state.series}:G${g.state.gym}`]={currentPhase:'battle-results',flowState:'victoryRoad'};g.state.interactionEvents=[];g.state.lingeringStatuses=[];
 const owners=g.state.players.slice(0,2).map(p=>p.id);
 for(const [i,owner] of owners.entries())g.state.pokemonRecords.push({id:'smog-browser-'+i,name:wicked?(i?'Eevee':'Charizard'):(i?'Pikachu':'Abra'),trainerId:owner,status:'Active',rosterType:'Active',effectBuffs:[{id:'smog-buff-'+i,type:'levelBonus',amount:2,status:'active',duration:'permanent',label:'+2 Levels'}]});
 if(surging)for(const i of [0,1])for(const j of [1,2])g.state.pokemonRecords.push({...structuredClone(g.state.pokemonRecords.find(p=>p.id==='smog-browser-'+i)),id:'smog-browser-'+i+'-'+j});
 g.state.players.find(p=>p.id===playerId).perks=['Quest Log'];
 g.state.players.forEach(p=>p.inventory.push({id:'smog-immunity:'+p.id,name:'Immunity',type:'TOKEN',tokenDefinitionId:'immunity'}));
 g.state.gymResults=[{id:'smog-result',key:`${g.state.series}:G${g.state.gym}`,finalizedAt:'now',placements:g.state.players.map((p,i)=>({playerId:p.id,rank:p.id===playerId?2:i+3}))}];
 const L=require('../victory-road-ledger'),R=require('../victory-road-runtime'),draw=(pool,id)=>(pool.slice(0,pool.findIndex(p=>p.id===id)).reduce((n,p)=>n+p.weight,0)+.001)/pool.reduce((n,p)=>n+p.weight,0),values=[draw(R.gatePool(2),'identity'),.99];
 const started=L.start(g,{playerId,expectedVersion:g.version,requestId:'start'},{now:'now',random:()=>values.shift()});assert.equal(started.ok,true,started.reason);g.victoryRoad=started.ledger;
 const selected=L.select(g,{playerId,rollId:started.roll.id,expectedVersion:g.version,requestId:'select'},{now:'now',eligibility:()=>true,random:()=>draw(R.slicePool('identity',2),slice)});assert.equal(selected.ok,true,selected.reason);g.victoryRoad=selected.ledger;g.victoryRoad.rolls[0].gateAcceptedAt='now';store.write(file,g);

 await evaluate('loadBackendState({renderAfter:false})');await evaluate('state.activePage="battlePhase";render();document.querySelector("[data-vr-saved]").click()');
 await waitUntil('!!document.querySelector("[data-vr-command=accept-spin]")');await evaluate('document.querySelector("[data-vr-command=accept-spin]").click()');
 if(slice==='perk-ascension'){await waitUntil('!!document.querySelector("[data-ascend-perk]")');await evaluate('document.querySelector("[data-ascend-perk]").click()');await evaluate('document.querySelector("[data-ascend-confirm]").click()');}
 else{await waitUntil('!!document.querySelector("[data-vr-command=claim]")');await evaluate('document.querySelector("[data-vr-command=claim]").click()');}
 await waitUntil('!backendSync.saveInFlight');await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');await evaluate('state.activePage="battlePhase";render();document.querySelector("[data-vr-saved]").click()');
 if(slice==='rebrand-token'){await waitUntil('!!document.querySelector("[data-vr-command=undo-reward]")');assert.ok(store.read(file).state.players.find(p=>p.id===playerId).inventory.some(i=>i.sourceType==='victory-road'&&i.tokenDefinitionId==='rebrand'));}
 else{await waitUntil('document.querySelectorAll("[data-vr-perk-offer]").length===3');const saved=store.read(file),offer=saved.state.perkSystem.pendingRolls.find(r=>r.victoryRoadSourceId===started.roll.id);assert.equal(offer.choices.length,3);if(slice==='perk-ascension'){assert.ok(offer.choices.every(p=>p.tier==='B'));await evaluate('document.querySelector("[data-vr-perk-offer]").scrollIntoView({block:"center"})');const shot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,'../artifacts/v4-identity34-offer.png'),Buffer.from(shot.data,'base64'));}await evaluate('document.querySelector("[data-vr-perk-offer]").click()');await waitUntil('state.perkSystem.pendingRolls.some(r=>r.victoryRoadSourceId&&r.claimed)');assert.ok(store.read(file).state.perkSystem.assignments.some(a=>a.sourceRollId===offer.rollId&&a.status==='active'));}
 assertNoNewBrowserErrors(errorStart);
});

test('[V4-IDENTITY1] Promotion selection, reload and HTTP undo',async()=>{
 const slice='promotion';
 const variant=34,wicked=false,surging=false;
 const marker='v4-identity1-promotion',errorStart=browserErrors.length;
 const gameId=await navigateProduction(controlStateFixture(marker),marker);await enableFixtureHost(gameId);await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation()');
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json'),g=store.read(file),playerId=g.state.activePlayerId;
 g.state.phaseState[`${g.state.series}:G${g.state.gym}`]={currentPhase:'battle-results',flowState:'victoryRoad'};g.state.interactionEvents=[];g.state.lingeringStatuses=[];
 const owners=g.state.players.slice(0,2).map(p=>p.id);
 for(const [i,owner] of owners.entries())g.state.pokemonRecords.push({id:'smog-browser-'+i,name:wicked?(i?'Eevee':'Charizard'):(i?'Pikachu':'Abra'),trainerId:owner,status:'Active',rosterType:'Active',effectBuffs:[{id:'smog-buff-'+i,type:'levelBonus',amount:2,status:'active',duration:'permanent',label:'+2 Levels'}]});
 if(surging)for(const i of [0,1])for(const j of [1,2])g.state.pokemonRecords.push({...structuredClone(g.state.pokemonRecords.find(p=>p.id==='smog-browser-'+i)),id:'smog-browser-'+i+'-'+j});
 g.state.players.find(p=>p.id===playerId).perks=['Quest Log'];
 g.state.players.forEach(p=>p.inventory.push({id:'smog-immunity:'+p.id,name:'Immunity',type:'TOKEN',tokenDefinitionId:'immunity'}));
 g.state.gymResults=[{id:'smog-result',key:`${g.state.series}:G${g.state.gym}`,finalizedAt:'now',placements:g.state.players.map((p,i)=>({playerId:p.id,rank:p.id===playerId?2:i+3}))}];
 const L=require('../victory-road-ledger'),R=require('../victory-road-runtime'),draw=(pool,id)=>(pool.slice(0,pool.findIndex(p=>p.id===id)).reduce((n,p)=>n+p.weight,0)+.001)/pool.reduce((n,p)=>n+p.weight,0),values=[draw(R.gatePool(2),'identity'),.99];
 const started=L.start(g,{playerId,expectedVersion:g.version,requestId:'start'},{now:'now',random:()=>values.shift()});assert.equal(started.ok,true,started.reason);g.victoryRoad=started.ledger;
 const selected=L.select(g,{playerId,rollId:started.roll.id,expectedVersion:g.version,requestId:'select'},{now:'now',eligibility:()=>true,random:()=>draw(R.slicePool('identity',2),slice)});assert.equal(selected.ok,true,selected.reason);g.victoryRoad=selected.ledger;g.victoryRoad.rolls[0].gateAcceptedAt='now';store.write(file,g);


 const before=store.read(file).state.players.find(p=>p.id===playerId).trainerClass;
 await evaluate('loadBackendState({renderAfter:false})');await evaluate('state.activePage="battlePhase";render();document.querySelector("[data-vr-saved]").click()');
 await waitUntil('!!document.querySelector("[data-vr-command=accept-spin]")');await evaluate('document.querySelector("[data-vr-command=accept-spin]").click()');await waitUntil('!!document.querySelector("[data-promotion-class]")');
 const chosen=await evaluate('document.querySelector("[data-promotion-class]").dataset.promotionClass');await evaluate('document.querySelector("[data-promotion-class]").click()');
 await evaluate('document.querySelector("[data-promotion-confirm]").scrollIntoView({block:"center"})');const shot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,'../artifacts/v4-identity1-picker.png'),Buffer.from(shot.data,'base64'));
 await evaluate('document.querySelector("[data-promotion-confirm]").click()');await waitUntil('!!document.querySelector("[data-promotion-undo]")');
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');assert.equal(store.read(file).state.players.find(p=>p.id===playerId).trainerClass,chosen);
 await evaluate('state.activePage="battlePhase";render();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-promotion-undo]")');await evaluate('document.querySelector("[data-promotion-undo]").click()');await waitUntil('!!document.querySelector("[data-promotion-class]")');assert.equal(store.read(file).state.players.find(p=>p.id===playerId).trainerClass,before);assertNoNewBrowserErrors(errorStart);
});

for(const variant of [8])test(`[V4-ROSTER2] hostile reward production selection, personal Immunity, persistence and undo`,async()=>{
 const wicked=false,surging=false;
 const marker='v4-roster2',errorStart=browserErrors.length;
 const gameId=await navigateProduction(controlStateFixture(marker),marker);await enableFixtureHost(gameId);await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation()');
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json'),g=store.read(file),playerId=g.state.activePlayerId;
 g.state.phaseState[`${g.state.series}:G${g.state.gym}`]={currentPhase:'battle-results',flowState:'victoryRoad'};g.state.interactionEvents=[];g.state.lingeringStatuses=[];
 const owners=g.state.players.filter(p=>p.id!==playerId).map(p=>p.id);for(const owner of owners)g.state.players.find(p=>p.id===owner).inventory=[{id:'burn-'+owner+'-1',name:'Leftovers',type:'ITEM'},{id:'burn-'+owner+'-2',name:'Recover',type:'TM',moveName:'Recover'}];
 for(const [i,owner] of owners.entries())g.state.pokemonRecords.push({id:'smog-browser-'+i,name:wicked?(i?'Eevee':'Charizard'):(i?'Pikachu':'Abra'),trainerId:owner,status:'Active',rosterType:'Active',effectBuffs:[{id:'smog-buff-'+i,type:'levelBonus',amount:2,status:'active',duration:'permanent',label:'+2 Levels'}]});
 if(surging)for(const i of [0,1])for(const j of [1,2])g.state.pokemonRecords.push({...structuredClone(g.state.pokemonRecords.find(p=>p.id==='smog-browser-'+i)),id:'smog-browser-'+i+'-'+j});
 g.state.players.forEach(p=>p.inventory.push({id:'smog-immunity:'+p.id,name:'Immunity',type:'TOKEN',tokenDefinitionId:'immunity'}));
 const gymKey=g.state.series+':G'+g.state.gym;
 const names=['Abra','Pikachu','Eevee','Charmander','Squirtle','Bulbasaur'];
 for(const owner of g.state.players.map(p=>p.id))for(let j=0;j<6;j++)g.state.pokemonRecords.push({id:'tricks-'+owner+'-'+j,name:names[j],trainerId:owner,status:'Active',rosterType:'Active'});
 const participants=g.state.players.map(p=>({playerId:p.id,pokemonIds:Array.from({length:6},(_,j)=>'tricks-'+p.id+'-'+j)}));
 g.battlePreparationReceipts=[{gymId:gymKey,requestId:'tricks-preview',broughtPokemonByPlayer:participants}];g.state.battleRecords=[];
 for(let i=0;i<participants.length;i++)for(let j=i+1;j<participants.length;j++)g.state.battleRecords.push({id:'battle-'+i+'-'+j,series:g.state.series,gym:g.state.gym,player1Id:participants[i].playerId,player2Id:participants[j].playerId,winnerId:participants[i].playerId,player1Pokemon:participants[i].pokemonIds.map(pokemonId=>({pokemonId})),player2Pokemon:participants[j].pokemonIds.map(pokemonId=>({pokemonId}))});
 g.state.gymResults=[{id:'smog-result',key:`${g.state.series}:G${g.state.gym}`,finalizedAt:'now',placements:g.state.players.map((p,i)=>({playerId:p.id,rank:p.id===playerId?2:i+3}))}];
 const L=require('../victory-road-ledger'),R=require('../victory-road-runtime'),draw=(pool,id)=>(pool.slice(0,pool.findIndex(p=>p.id===id)).reduce((n,p)=>n+p.weight,0)+.001)/pool.reduce((n,p)=>n+p.weight,0),values=[draw(R.gatePool(2),'roster'),.99];
 const started=L.start(g,{playerId,expectedVersion:g.version,requestId:'start'},{now:'now',random:()=>values.shift()});assert.equal(started.ok,true,started.reason);g.victoryRoad=started.ledger;
 const selected=L.select(g,{playerId,rollId:started.roll.id,expectedVersion:g.version,requestId:'select'},{now:'now',eligibility:()=>true,random:()=>draw(R.slicePool('roster',2),'new-tricks')});assert.equal(selected.ok,true,selected.reason);g.victoryRoad=selected.ledger;g.victoryRoad.rolls[0].gateAcceptedAt='now';store.write(file,g);
 await evaluate('loadBackendState({renderAfter:false})');await evaluate('state.activePage="battlePhase";render();document.querySelector("[data-vr-saved]").click()');
 await waitUntil('!!document.querySelector("[data-vr-command=accept-spin]")');await evaluate('document.querySelector("[data-vr-command=accept-spin]").click()');await waitUntil('!!document.querySelector("[data-tricks-confirm]")');
 await evaluate('document.querySelector("[data-vr-training]").scrollIntoView({block:"center"})');const shot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,'../artifacts/'+marker+'-picker.png'),Buffer.from(shot.data,'base64'));
 await evaluate('document.querySelector("[data-tricks-confirm]").click()');await waitUntil('state.interactionEvents.some(e=>e.sourceType==="victory-road-hostile")');
 assert.equal(store.read(file).state.pokemonRecords.find(p=>p.id==='smog-browser-0').effectBuffs[0].status,'active');
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');
 const protectedOwner=await evaluate("(async()=>{let protectedOwner='';for(let i=0;i<100;i++){const a=state.interactionEvents.find(e=>e.sourceType==='victory-road-hostile');if(a.status==='resolved')return protectedOwner;const s=currentInteractionPromptStep(a),p=currentInteractionPromptPriority(a,s,state);if(p.complete){scheduleRefereeCompletion();await new Promise(r=>setTimeout(r,50));continue;}const player=state.players.find(t=>t.id===p.currentPriorityPlayerId);if(!protectedOwner&&s.kind==='event'&&state.pokemonRecords.some(t=>t.trainerId===player.id&&a.payload.targetPokemonIds.includes(t.id))){if(!liveRefereeTokenCanUseNow({name:'Immunity',metadata:tokenEffectMetadataByName('Immunity')},{pendingEvent:a,currentPromptStep:s},player))throw Error('Immunity unavailable');await sendRefereeCommand('respond',{activityId:a.id,promptId:s.id,playerId:player.id,inventoryRecordId:'smog-immunity:'+player.id});protectedOwner=player.id;}else await sendRefereeCommand('pass',{activityId:a.id,promptId:s.id,playerId:player.id});}throw Error('Smog did not finish');})()");assert.ok(protectedOwner);
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');
 const saved=store.read(file);const restrictions=saved.state.lingeringStatuses.filter(s=>s.payload?.newTricks);assert.equal(restrictions.length,6);assert.ok(restrictions.every(s=>saved.state.pokemonRecords.find(p=>p.id===s.targetPokemonId).trainerId!==protectedOwner));
 const decision=saved.undoFoundation.decisions.at(-1),undone=await evaluate('fetch("/api/games/'+gameId+'/undo",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify('+JSON.stringify({command:'undo',decisionId:decision.id,requestId:'smog-root-undo',expectedVersion:saved.version})+')}).then(async r=>({status:r.status,body:await r.json()}))');assert.equal(undone.status,200,JSON.stringify(undone.body));
 assert.equal(store.read(file).state.lingeringStatuses.filter(s=>s.payload?.newTricks).length,0);assertNoNewBrowserErrors(errorStart);
});




for(const protectedTrade of [false,true])test(`[V4-ROSTER1A] atomic Forced Trade protection=${protectedTrade}, reload and undo`,async()=>{
 const variant=1;
 const wicked=false,surging=false;
 const marker='v4-roster1a-'+protectedTrade,errorStart=browserErrors.length;
 const gameId=await navigateProduction(controlStateFixture(marker),marker);await enableFixtureHost(gameId);await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation()');
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json'),g=store.read(file),playerId=g.state.activePlayerId;
 g.state.phaseState[`${g.state.series}:G${g.state.gym}`]={currentPhase:'battle-results',flowState:'victoryRoad'};g.state.interactionEvents=[];g.state.lingeringStatuses=[];
 const owners=g.state.players.filter(p=>p.id!==playerId).map(p=>p.id);for(const owner of owners)g.state.players.find(p=>p.id===owner).inventory=[{id:'burn-'+owner+'-1',name:'Leftovers',type:'ITEM'},{id:'burn-'+owner+'-2',name:'Recover',type:'TM',moveName:'Recover'}];
 for(const [i,owner] of owners.entries())g.state.pokemonRecords.push({id:'smog-browser-'+i,name:wicked?(i?'Eevee':'Charizard'):(i?'Pikachu':'Abra'),trainerId:owner,status:'Active',rosterType:'Active',effectBuffs:[{id:'smog-buff-'+i,type:'levelBonus',amount:2,status:'active',duration:'permanent',label:'+2 Levels'}]});
 if(surging)for(const i of [0,1])for(const j of [1,2])g.state.pokemonRecords.push({...structuredClone(g.state.pokemonRecords.find(p=>p.id==='smog-browser-'+i)),id:'smog-browser-'+i+'-'+j});
 g.state.players.forEach(p=>p.inventory.push({id:'smog-immunity:'+p.id,name:'Immunity',type:'TOKEN',tokenDefinitionId:'immunity'}));
 const gymKey=g.state.series+':G'+g.state.gym;
 const names=['Abra','Pikachu','Eevee','Charmander','Squirtle','Bulbasaur'];
 for(const owner of g.state.players.map(p=>p.id))for(let j=0;j<6;j++)g.state.pokemonRecords.push({id:'tricks-'+owner+'-'+j,name:names[j],trainerId:owner,status:'Active',rosterType:'Active'});
 const participants=g.state.players.map(p=>({playerId:p.id,pokemonIds:Array.from({length:6},(_,j)=>'tricks-'+p.id+'-'+j)}));
 g.battlePreparationReceipts=[{gymId:gymKey,requestId:'tricks-preview',broughtPokemonByPlayer:participants}];g.state.battleRecords=[];
 for(let i=0;i<participants.length;i++)for(let j=i+1;j<participants.length;j++)g.state.battleRecords.push({id:'battle-'+i+'-'+j,series:g.state.series,gym:g.state.gym,player1Id:participants[i].playerId,player2Id:participants[j].playerId,winnerId:participants[i].playerId,player1Pokemon:participants[i].pokemonIds.map(pokemonId=>({pokemonId})),player2Pokemon:participants[j].pokemonIds.map(pokemonId=>({pokemonId}))});
 g.state.gymResults=[{id:'smog-result',key:`${g.state.series}:G${g.state.gym}`,finalizedAt:'now',placements:g.state.players.map((p,i)=>({playerId:p.id,rank:p.id===playerId?2:i+3}))}];
 const L=require('../victory-road-ledger'),R=require('../victory-road-runtime'),draw=(pool,id)=>(pool.slice(0,pool.findIndex(p=>p.id===id)).reduce((n,p)=>n+p.weight,0)+.001)/pool.reduce((n,p)=>n+p.weight,0),values=[draw(R.gatePool(2),'roster'),.99];
 const started=L.start(g,{playerId,expectedVersion:g.version,requestId:'start'},{now:'now',random:()=>values.shift()});assert.equal(started.ok,true,started.reason);g.victoryRoad=started.ledger;
 const selected=L.select(g,{playerId,rollId:started.roll.id,expectedVersion:g.version,requestId:'select'},{now:'now',eligibility:()=>true,random:()=>draw(R.slicePool('roster',2),'forced-trade')});assert.equal(selected.ok,true,selected.reason);g.victoryRoad=selected.ledger;g.victoryRoad.rolls[0].gateAcceptedAt='now';store.write(file,g);

 await evaluate('loadBackendState({renderAfter:false})');await evaluate('state.activePage="battlePhase";render();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-vr-command=accept-spin]")');await evaluate('document.querySelector("[data-vr-command=accept-spin]").click()');await waitUntil('!!document.querySelector("[data-trade-confirm]")');
 const tradeTargets=[];for(const owner of owners.slice(0,2)){await evaluate('document.querySelector('+JSON.stringify('[data-trade-trainer="'+owner+'"]')+').click()');const id=await evaluate('document.querySelector("[data-trade-pokemon]").dataset.tradePokemon');tradeTargets.push({id,owner});await evaluate('document.querySelector("[data-trade-pokemon]").click()');}
 await evaluate('document.querySelector("[data-trade-confirm]").scrollIntoView({block:"center"})');const shot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,'../artifacts/'+marker+'.png'),Buffer.from(shot.data,'base64'));
 await evaluate('document.querySelector("[data-trade-confirm]").click()');await waitUntil('state.interactionEvents.some(e=>e.sourceType==="victory-road-hostile")');await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');
 await evaluate("(async()=>{let replied=false;for(let i=0;i<100;i++){const a=state.interactionEvents.find(e=>e.sourceType==='victory-road-hostile');if(a.status==='resolved')return;const step=currentInteractionPromptStep(a),p=currentInteractionPromptPriority(a,step,state);if(p.complete){scheduleRefereeCompletion();await new Promise(r=>setTimeout(r,50));continue;}const player=state.players.find(t=>t.id===p.currentPriorityPlayerId);if("+JSON.stringify(protectedTrade)+"&&!replied&&step.kind==='event'&&state.pokemonRecords.some(t=>t.trainerId===player.id&&a.payload.targetPokemonIds.includes(t.id))){if(!liveRefereeTokenCanUseNow({name:'Immunity',metadata:tokenEffectMetadataByName('Immunity')},{pendingEvent:a,currentPromptStep:step},player))throw Error('Immunity unavailable');await sendRefereeCommand('respond',{activityId:a.id,promptId:step.id,playerId:player.id,inventoryRecordId:'smog-immunity:'+player.id});replied=true;}else await sendRefereeCommand('pass',{activityId:a.id,promptId:step.id,playerId:player.id});}throw Error('Forced Trade did not finish');})()");
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');const saved=store.read(file);for(let i=0;i<2;i++)assert.equal(saved.state.pokemonRecords.find(p=>p.id===tradeTargets[i].id).trainerId,tradeTargets[protectedTrade?i:1-i].owner);
 const decision=saved.undoFoundation.decisions.at(-1),undone=await evaluate('fetch("/api/games/'+gameId+'/undo",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify('+JSON.stringify({command:'undo',decisionId:decision.id,requestId:'forced-undo',expectedVersion:saved.version})+')}).then(async r=>({status:r.status,body:await r.json()}))');assert.equal(undone.status,200,JSON.stringify(undone.body));for(const t of tradeTargets)assert.equal(store.read(file).state.pokemonRecords.find(p=>p.id===t.id).trainerId,t.owner);assertNoNewBrowserErrors(errorStart);
});

for(const protectedTrade of [true])test(`[V4-ROSTER1B] atomic End of the Road protection=${protectedTrade}, reload and undo`,async()=>{
 const variant=1;
 const wicked=false,surging=false;
 const marker='v4-roster1b-'+protectedTrade,errorStart=browserErrors.length;
 const gameId=await navigateProduction(controlStateFixture(marker),marker);await enableFixtureHost(gameId);await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation()');
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json'),g=store.read(file),playerId=g.state.activePlayerId;
 g.state.phaseState[`${g.state.series}:G${g.state.gym}`]={currentPhase:'battle-results',flowState:'victoryRoad'};g.state.interactionEvents=[];g.state.lingeringStatuses=[];
 const owners=g.state.players.filter(p=>p.id!==playerId).map(p=>p.id);for(const owner of owners)g.state.players.find(p=>p.id===owner).inventory=[{id:'burn-'+owner+'-1',name:'Leftovers',type:'ITEM'},{id:'burn-'+owner+'-2',name:'Recover',type:'TM',moveName:'Recover'}];
 for(const [i,owner] of owners.entries())g.state.pokemonRecords.push({id:'smog-browser-'+i,name:wicked?(i?'Eevee':'Charizard'):(i?'Pikachu':'Abra'),trainerId:owner,status:'Active',rosterType:'Active',effectBuffs:[{id:'smog-buff-'+i,type:'levelBonus',amount:2,status:'active',duration:'permanent',label:'+2 Levels'}]});
 if(surging)for(const i of [0,1])for(const j of [1,2])g.state.pokemonRecords.push({...structuredClone(g.state.pokemonRecords.find(p=>p.id==='smog-browser-'+i)),id:'smog-browser-'+i+'-'+j});
 g.state.players.forEach(p=>p.inventory.push({id:'smog-immunity:'+p.id,name:'Immunity',type:'TOKEN',tokenDefinitionId:'immunity'}));
 const gymKey=g.state.series+':G'+g.state.gym;
 const names=['Abra','Pikachu','Eevee','Charmander','Squirtle','Bulbasaur'];
 for(const owner of g.state.players.map(p=>p.id))for(let j=0;j<6;j++)g.state.pokemonRecords.push({id:'tricks-'+owner+'-'+j,name:names[j],trainerId:owner,status:'Active',rosterType:'Active'});
 const participants=g.state.players.map(p=>({playerId:p.id,pokemonIds:Array.from({length:6},(_,j)=>'tricks-'+p.id+'-'+j)}));
 g.battlePreparationReceipts=[{gymId:gymKey,requestId:'tricks-preview',broughtPokemonByPlayer:participants}];g.state.battleRecords=[];
 for(let i=0;i<participants.length;i++)for(let j=i+1;j<participants.length;j++)g.state.battleRecords.push({id:'battle-'+i+'-'+j,series:g.state.series,gym:g.state.gym,player1Id:participants[i].playerId,player2Id:participants[j].playerId,winnerId:participants[i].playerId,player1Pokemon:participants[i].pokemonIds.map(pokemonId=>({pokemonId})),player2Pokemon:participants[j].pokemonIds.map(pokemonId=>({pokemonId}))});
 g.state.gymResults=[{id:'smog-result',key:`${g.state.series}:G${g.state.gym}`,finalizedAt:'now',placements:g.state.players.map((p,i)=>({playerId:p.id,rank:p.id===playerId?2:i+3}))}];
 const L=require('../victory-road-ledger'),R=require('../victory-road-runtime'),draw=(pool,id)=>(pool.slice(0,pool.findIndex(p=>p.id===id)).reduce((n,p)=>n+p.weight,0)+.001)/pool.reduce((n,p)=>n+p.weight,0),values=[draw(R.gatePool(2),'roster'),.99];
 const started=L.start(g,{playerId,expectedVersion:g.version,requestId:'start'},{now:'now',random:()=>values.shift()});assert.equal(started.ok,true,started.reason);g.victoryRoad=started.ledger;
 const selected=L.select(g,{playerId,rollId:started.roll.id,expectedVersion:g.version,requestId:'select'},{now:'now',eligibility:()=>true,random:()=>draw(R.slicePool('roster',2),'end-of-the-road')});assert.equal(selected.ok,true,selected.reason);g.victoryRoad=selected.ledger;g.victoryRoad.rolls[0].gateAcceptedAt='now';store.write(file,g);

 await evaluate('loadBackendState({renderAfter:false})');await evaluate('state.activePage="battlePhase";render();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-vr-command=accept-spin]")');await evaluate('document.querySelector("[data-vr-command=accept-spin]").click()');await waitUntil('!!document.querySelector("[data-release-confirm]")');
 const tradeTargets=[];for(const owner of owners){await evaluate('document.querySelector('+JSON.stringify('[data-release-trainer="'+owner+'"]')+').click()');const id=await evaluate('document.querySelector("[data-release-pokemon]").dataset.releasePokemon');tradeTargets.push({id,owner});await evaluate('document.querySelector("[data-release-pokemon]").click()');}
 await evaluate('document.querySelector("[data-release-confirm]").scrollIntoView({block:"center"})');const shot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,'../artifacts/'+marker+'.png'),Buffer.from(shot.data,'base64'));
 await evaluate('document.querySelector("[data-release-confirm]").click()');await waitUntil('state.interactionEvents.some(e=>e.sourceType==="victory-road-hostile")');await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');
 await evaluate("(async()=>{let replied=false;for(let i=0;i<100;i++){const a=state.interactionEvents.find(e=>e.sourceType==='victory-road-hostile');if(a.status==='resolved')return;const step=currentInteractionPromptStep(a),p=currentInteractionPromptPriority(a,step,state);if(p.complete){scheduleRefereeCompletion();await new Promise(r=>setTimeout(r,50));continue;}const player=state.players.find(t=>t.id===p.currentPriorityPlayerId);if("+JSON.stringify(protectedTrade)+"&&!replied&&step.kind==='event'&&state.pokemonRecords.some(t=>t.trainerId===player.id&&a.payload.targetPokemonIds.includes(t.id))){if(!liveRefereeTokenCanUseNow({name:'Immunity',metadata:tokenEffectMetadataByName('Immunity')},{pendingEvent:a,currentPromptStep:step},player))throw Error('Immunity unavailable');await sendRefereeCommand('respond',{activityId:a.id,promptId:step.id,playerId:player.id,inventoryRecordId:'smog-immunity:'+player.id});replied=true;}else await sendRefereeCommand('pass',{activityId:a.id,promptId:step.id,playerId:player.id});}throw Error('End of the Road did not finish');})()");
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');const saved=store.read(file);assert.equal(tradeTargets.filter(t=>saved.state.pokemonRecords.find(p=>p.id===t.id).status==='Active').length,1);assert.equal(tradeTargets.filter(t=>saved.state.pokemonRecords.find(p=>p.id===t.id).status==='Released').length,tradeTargets.length-1);
 const decision=saved.undoFoundation.decisions.at(-1),undone=await evaluate('fetch("/api/games/'+gameId+'/undo",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify('+JSON.stringify({command:'undo',decisionId:decision.id,requestId:'forced-undo',expectedVersion:saved.version})+')}).then(async r=>({status:r.status,body:await r.json()}))');assert.equal(undone.status,200,JSON.stringify(undone.body));for(const t of tradeTargets)assert.equal(store.read(file).state.pokemonRecords.find(p=>p.id===t.id).status,'Active');assertNoNewBrowserErrors(errorStart);
});

for(const protectedTrade of [false,true])test(`[V4-ROSTER3] atomic Hostile Takeover protection=${protectedTrade}, reload and undo`,async()=>{
 const variant=1;
 const wicked=false,surging=false;
 const marker='v4-roster3-'+protectedTrade,errorStart=browserErrors.length;
 const gameId=await navigateProduction(controlStateFixture(marker),marker);await enableFixtureHost(gameId);await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation()');
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json'),g=store.read(file),playerId=g.state.activePlayerId;
 g.state.phaseState[`${g.state.series}:G${g.state.gym}`]={currentPhase:'battle-results',flowState:'victoryRoad'};g.state.interactionEvents=[];g.state.lingeringStatuses=[];
 const owners=g.state.players.filter(p=>p.id!==playerId).map(p=>p.id);for(const owner of owners)g.state.players.find(p=>p.id===owner).inventory=[{id:'burn-'+owner+'-1',name:'Leftovers',type:'ITEM'},{id:'burn-'+owner+'-2',name:'Recover',type:'TM',moveName:'Recover'}];
 for(const [i,owner] of owners.entries())g.state.pokemonRecords.push({id:'smog-browser-'+i,name:wicked?(i?'Eevee':'Charizard'):(i?'Pikachu':'Abra'),trainerId:owner,status:'Active',rosterType:'Active',effectBuffs:[{id:'smog-buff-'+i,type:'levelBonus',amount:2,status:'active',duration:'permanent',label:'+2 Levels'}]});
 if(surging)for(const i of [0,1])for(const j of [1,2])g.state.pokemonRecords.push({...structuredClone(g.state.pokemonRecords.find(p=>p.id==='smog-browser-'+i)),id:'smog-browser-'+i+'-'+j});
 g.state.players.forEach(p=>p.inventory.push({id:'smog-immunity:'+p.id,name:'Immunity',type:'TOKEN',tokenDefinitionId:'immunity'}));
 const gymKey=g.state.series+':G'+g.state.gym;
 const names=['Abra','Pikachu','Eevee','Charmander','Squirtle','Bulbasaur'];
 for(const owner of g.state.players.map(p=>p.id))for(let j=0;j<6;j++)g.state.pokemonRecords.push({id:'tricks-'+owner+'-'+j,name:names[j],trainerId:owner,status:'Active',rosterType:'Active'});
 const participants=g.state.players.map(p=>({playerId:p.id,pokemonIds:Array.from({length:6},(_,j)=>'tricks-'+p.id+'-'+j)}));
 g.battlePreparationReceipts=[{gymId:gymKey,requestId:'tricks-preview',broughtPokemonByPlayer:participants}];g.state.battleRecords=[];
 for(let i=0;i<participants.length;i++)for(let j=i+1;j<participants.length;j++)g.state.battleRecords.push({id:'battle-'+i+'-'+j,series:g.state.series,gym:g.state.gym,player1Id:participants[i].playerId,player2Id:participants[j].playerId,winnerId:participants[i].playerId,player1Pokemon:participants[i].pokemonIds.map(pokemonId=>({pokemonId})),player2Pokemon:participants[j].pokemonIds.map(pokemonId=>({pokemonId}))});
 g.state.gymResults=[{id:'smog-result',key:`${g.state.series}:G${g.state.gym}`,finalizedAt:'now',placements:g.state.players.map((p,i)=>({playerId:p.id,rank:p.id===playerId?3:i+1}))}];
 const L=require('../victory-road-ledger'),R=require('../victory-road-runtime'),draw=(pool,id)=>(pool.slice(0,pool.findIndex(p=>p.id===id)).reduce((n,p)=>n+p.weight,0)+.001)/pool.reduce((n,p)=>n+p.weight,0),values=[draw(R.gatePool(3),'roster'),.99];
 const started=L.start(g,{playerId,expectedVersion:g.version,requestId:'start'},{now:'now',random:()=>values.shift()});assert.equal(started.ok,true,started.reason);g.victoryRoad=started.ledger;
 const selected=L.select(g,{playerId,rollId:started.roll.id,expectedVersion:g.version,requestId:'select'},{now:'now',eligibility:()=>true,random:()=>draw(R.slicePool('roster',3),'hostile-takeover')});assert.equal(selected.ok,true,selected.reason);g.victoryRoad=selected.ledger;g.victoryRoad.rolls[0].gateAcceptedAt='now';store.write(file,g);

 await evaluate('loadBackendState({renderAfter:false})');await evaluate('state.activePage="battlePhase";render();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-vr-command=accept-spin]")');await evaluate('document.querySelector("[data-vr-command=accept-spin]").click()');await waitUntil('!!document.querySelector("[data-release-confirm]")');
 const tradeTargets=[];for(const owner of owners.slice(0,2)){await evaluate('document.querySelector('+JSON.stringify('[data-release-trainer="'+owner+'"]')+').click()');const id=await evaluate('document.querySelector("[data-release-pokemon]").dataset.releasePokemon');tradeTargets.push({id,owner});await evaluate('document.querySelector("[data-release-pokemon]").click()');}
 await evaluate('document.querySelector("[data-release-confirm]").scrollIntoView({block:"center"})');const shot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,'../artifacts/'+marker+'.png'),Buffer.from(shot.data,'base64'));
 await evaluate('document.querySelector("[data-release-confirm]").click()');await waitUntil('state.interactionEvents.some(e=>e.sourceType==="victory-road-hostile")');await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');
 await evaluate("(async()=>{let replied=false;for(let i=0;i<100;i++){const a=state.interactionEvents.find(e=>e.sourceType==='victory-road-hostile');if(a.status==='resolved')return;const step=currentInteractionPromptStep(a),p=currentInteractionPromptPriority(a,step,state);if(p.complete){scheduleRefereeCompletion();await new Promise(r=>setTimeout(r,50));continue;}const player=state.players.find(t=>t.id===p.currentPriorityPlayerId);if("+JSON.stringify(protectedTrade)+"&&!replied&&step.kind==='event'&&state.pokemonRecords.some(t=>t.trainerId===player.id&&a.payload.targetPokemonIds.includes(t.id))){if(!liveRefereeTokenCanUseNow({name:'Immunity',metadata:tokenEffectMetadataByName('Immunity')},{pendingEvent:a,currentPromptStep:step},player))throw Error('Immunity unavailable');await sendRefereeCommand('respond',{activityId:a.id,promptId:step.id,playerId:player.id,inventoryRecordId:'smog-immunity:'+player.id});replied=true;}else await sendRefereeCommand('pass',{activityId:a.id,promptId:step.id,playerId:player.id});}throw Error('Hostile Takeover did not finish');})()");
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');const saved=store.read(file);assert.equal(tradeTargets.filter(t=>saved.state.pokemonRecords.find(p=>p.id===t.id).trainerId===playerId).length,protectedTrade?1:2);assert.equal(tradeTargets.filter(t=>saved.state.pokemonRecords.find(p=>p.id===t.id).trainerId===t.owner).length,protectedTrade?1:0);
 const decision=saved.undoFoundation.decisions.at(-1),undone=await evaluate('fetch("/api/games/'+gameId+'/undo",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify('+JSON.stringify({command:'undo',decisionId:decision.id,requestId:'forced-undo',expectedVersion:saved.version})+')}).then(async r=>({status:r.status,body:await r.json()}))');assert.equal(undone.status,200,JSON.stringify(undone.body));for(const t of tradeTargets)assert.equal(store.read(file).state.pokemonRecords.find(p=>p.id===t.id).trainerId,t.owner);assertNoNewBrowserErrors(errorStart);
});

for(const protectedTrade of [false,true])test(`[V4-ROSTER4] atomic Loan Shark protection=${protectedTrade}, reload and undo`,async()=>{
 const variant=1;
 const wicked=false,surging=false;
 const marker='v4-roster4-'+protectedTrade,errorStart=browserErrors.length;
 const gameId=await navigateProduction(controlStateFixture(marker),marker);await enableFixtureHost(gameId);await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation()');
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json'),g=store.read(file),playerId=g.state.activePlayerId;
 g.state.phaseState[`${g.state.series}:G${g.state.gym}`]={currentPhase:'battle-results',flowState:'victoryRoad'};g.state.interactionEvents=[];g.state.lingeringStatuses=[];
 const owners=g.state.players.filter(p=>p.id!==playerId).map(p=>p.id);for(const owner of owners)g.state.players.find(p=>p.id===owner).inventory=[{id:'burn-'+owner+'-1',name:'Leftovers',type:'ITEM'},{id:'burn-'+owner+'-2',name:'Recover',type:'TM',moveName:'Recover'}];
 for(const [i,owner] of owners.entries())g.state.pokemonRecords.push({id:'smog-browser-'+i,name:wicked?(i?'Eevee':'Charizard'):(i?'Pikachu':'Abra'),trainerId:owner,status:'Active',rosterType:'Active',effectBuffs:[{id:'smog-buff-'+i,type:'levelBonus',amount:2,status:'active',duration:'permanent',label:'+2 Levels'}]});
 if(surging)for(const i of [0,1])for(const j of [1,2])g.state.pokemonRecords.push({...structuredClone(g.state.pokemonRecords.find(p=>p.id==='smog-browser-'+i)),id:'smog-browser-'+i+'-'+j});
 g.state.players.forEach(p=>p.inventory.push({id:'smog-immunity:'+p.id,name:'Immunity',type:'TOKEN',tokenDefinitionId:'immunity'}));
 const gymKey=g.state.series+':G'+g.state.gym;
 const names=['Abra','Pikachu','Eevee','Charmander','Squirtle','Bulbasaur'];
 for(const owner of g.state.players.map(p=>p.id))for(let j=0;j<6;j++)g.state.pokemonRecords.push({id:'tricks-'+owner+'-'+j,name:names[j],trainerId:owner,status:'Active',rosterType:'Active'});
 const participants=g.state.players.map(p=>({playerId:p.id,pokemonIds:Array.from({length:6},(_,j)=>'tricks-'+p.id+'-'+j)}));
 g.battlePreparationReceipts=[{gymId:gymKey,requestId:'tricks-preview',broughtPokemonByPlayer:participants}];g.state.battleRecords=[];
 for(let i=0;i<participants.length;i++)for(let j=i+1;j<participants.length;j++)g.state.battleRecords.push({id:'battle-'+i+'-'+j,series:g.state.series,gym:g.state.gym,player1Id:participants[i].playerId,player2Id:participants[j].playerId,winnerId:participants[i].playerId,player1Pokemon:participants[i].pokemonIds.map(pokemonId=>({pokemonId})),player2Pokemon:participants[j].pokemonIds.map(pokemonId=>({pokemonId}))});
 g.state.gymResults=[{id:'smog-result',key:`${g.state.series}:G${g.state.gym}`,finalizedAt:'now',placements:g.state.players.map((p,i)=>({playerId:p.id,rank:p.id===playerId?3:i+1}))}];
 const L=require('../victory-road-ledger'),R=require('../victory-road-runtime'),draw=(pool,id)=>(pool.slice(0,pool.findIndex(p=>p.id===id)).reduce((n,p)=>n+p.weight,0)+.001)/pool.reduce((n,p)=>n+p.weight,0),values=[draw(R.gatePool(3),'roster'),.99];
 const started=L.start(g,{playerId,expectedVersion:g.version,requestId:'start'},{now:'now',random:()=>values.shift()});assert.equal(started.ok,true,started.reason);g.victoryRoad=started.ledger;
 const selected=L.select(g,{playerId,rollId:started.roll.id,expectedVersion:g.version,requestId:'select'},{now:'now',eligibility:()=>true,random:()=>draw(R.slicePool('roster',3),'loan-shark')});assert.equal(selected.ok,true,selected.reason);g.victoryRoad=selected.ledger;g.victoryRoad.rolls[0].gateAcceptedAt='now';store.write(file,g);

 await evaluate('loadBackendState({renderAfter:false})');await evaluate('state.activePage="battlePhase";render();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-vr-command=accept-spin]")');await evaluate('document.querySelector("[data-vr-command=accept-spin]").click()');await waitUntil('!!document.querySelector("[data-release-confirm]")');
 const tradeTargets=[];for(const owner of owners.slice(0,2)){await evaluate('document.querySelector('+JSON.stringify('[data-release-trainer="'+owner+'"]')+').click()');const id=await evaluate('document.querySelector("[data-release-pokemon]").dataset.releasePokemon');tradeTargets.push({id,owner});await evaluate('document.querySelector("[data-release-pokemon]").click()');}
 await evaluate('document.querySelector("[data-release-confirm]").scrollIntoView({block:"center"})');const shot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,'../artifacts/'+marker+'.png'),Buffer.from(shot.data,'base64'));
 await evaluate('document.querySelector("[data-release-confirm]").click()');await waitUntil('state.interactionEvents.some(e=>e.sourceType==="victory-road-hostile")');await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');
 await evaluate("(async()=>{let replied=false;for(let i=0;i<100;i++){const a=state.interactionEvents.find(e=>e.sourceType==='victory-road-hostile');if(a.status==='resolved')return;const step=currentInteractionPromptStep(a),p=currentInteractionPromptPriority(a,step,state);if(p.complete){scheduleRefereeCompletion();await new Promise(r=>setTimeout(r,50));continue;}const player=state.players.find(t=>t.id===p.currentPriorityPlayerId);if("+JSON.stringify(protectedTrade)+"&&!replied&&step.kind==='event'&&state.pokemonRecords.some(t=>t.trainerId===player.id&&a.payload.targetPokemonIds.includes(t.id))){if(!liveRefereeTokenCanUseNow({name:'Immunity',metadata:tokenEffectMetadataByName('Immunity')},{pendingEvent:a,currentPromptStep:step},player))throw Error('Immunity unavailable');await sendRefereeCommand('respond',{activityId:a.id,promptId:step.id,playerId:player.id,inventoryRecordId:'smog-immunity:'+player.id});replied=true;}else await sendRefereeCommand('pass',{activityId:a.id,promptId:step.id,playerId:player.id});}throw Error('Loan Shark did not finish');})()");
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');const saved=store.read(file);assert.equal(tradeTargets.filter(t=>saved.state.pokemonRecords.find(p=>p.id===t.id).trainerId===playerId).length,protectedTrade?1:2);assert.equal(tradeTargets.filter(t=>saved.state.pokemonRecords.find(p=>p.id===t.id).trainerId===t.owner).length,protectedTrade?1:0);

 assert.equal(saved.state.rosterLoans.filter(l=>l.status==='active').length,protectedTrade?1:2);
 assert.equal(await evaluate('state.rosterLoans.filter(l=>l.status==="active").length'),protectedTrade?1:2);
 assert.equal(await evaluate('currentGraveyardSacrificePool('+JSON.stringify(playerId)+').some(p=>state.rosterLoans.some(l=>l.pokemonId===p.id&&l.status==="active"))'),false);
 if(!protectedTrade){
  for(const gym of [2,3]){
   const current=store.read(file);current.state.seriesOrder=[current.state.series];current.state.gym=gym;current.state.currentPhase='battle-results';current.state.phaseState[current.state.series+':G'+gym]={currentPhase:'battle-results',flowState:'gymPayout'};
   for(let i=0;i<current.state.players.length;i++)for(let j=i+1;j<current.state.players.length;j++)current.state.battleRecords.push({id:'loan-battle-'+gym+i+j,series:current.state.series,gym,player1Id:current.state.players[i].id,player2Id:current.state.players[j].id,winnerId:current.state.players[i].id,player1Differential:2,player2Differential:-2});
   store.write(file,current);
   const command={command:'pay',gymKey:current.state.series+':G'+gym,expectedVersion:current.version,requestId:'loan-pay-'+gym};
   const result=await evaluate('fetch("/api/games/'+gameId+'/gym-payment",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify('+JSON.stringify(command)+')}).then(async r=>({status:r.status,body:await r.json()}))');assert.equal(result.status,200,JSON.stringify(result.body));
   const paid=store.read(file);assert.ok(paid.state.rosterLoans.every(l=>l.completedGymCount===gym-1));for(const t of tradeTargets)assert.equal(paid.state.pokemonRecords.find(p=>p.id===t.id).trainerId,gym===2?playerId:t.owner);
   await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');
   assert.equal(await evaluate('state.rosterLoans.every(l=>l.completedGymCount==='+String(gym-1)+')'),true);
   const retry=await evaluate('fetch("/api/games/'+gameId+'/gym-payment",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify('+JSON.stringify(command)+')}).then(r=>r.json())');assert.equal(retry.duplicate,true);
  }
  assertNoNewBrowserErrors(errorStart);return;
 }
 const decision=saved.undoFoundation.decisions.at(-1),undone=await evaluate('fetch("/api/games/'+gameId+'/undo",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify('+JSON.stringify({command:'undo',decisionId:decision.id,requestId:'forced-undo',expectedVersion:saved.version})+')}).then(async r=>({status:r.status,body:await r.json()}))');assert.equal(undone.status,200,JSON.stringify(undone.body));for(const t of tradeTargets)assert.equal(store.read(file).state.pokemonRecords.find(p=>p.id===t.id).trainerId,t.owner);assertNoNewBrowserErrors(errorStart);
});

for(const protectedTrade of [false])test(`[V4-ROSTER4-SERIES] atomic Loan Shark protection=${protectedTrade}, reload and undo`,async()=>{
 const variant=1;
 const wicked=false,surging=false;
 const marker='v4-roster4-series-'+protectedTrade,errorStart=browserErrors.length;
 const gameId=await navigateProduction(controlStateFixture(marker),marker);await enableFixtureHost(gameId);await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation()');
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json'),g=store.read(file),playerId=g.state.activePlayerId;g.state.gym=9;g.state.seriesOrder=[g.state.series];
 g.state.phaseState[`${g.state.series}:G${g.state.gym}`]={currentPhase:'battle-results',flowState:'victoryRoad'};g.state.interactionEvents=[];g.state.lingeringStatuses=[];
 const owners=g.state.players.filter(p=>p.id!==playerId).map(p=>p.id);for(const owner of owners)g.state.players.find(p=>p.id===owner).inventory=[{id:'burn-'+owner+'-1',name:'Leftovers',type:'ITEM'},{id:'burn-'+owner+'-2',name:'Recover',type:'TM',moveName:'Recover'}];
 for(const [i,owner] of owners.entries())g.state.pokemonRecords.push({id:'smog-browser-'+i,name:wicked?(i?'Eevee':'Charizard'):(i?'Pikachu':'Abra'),trainerId:owner,status:'Active',rosterType:'Active',effectBuffs:[{id:'smog-buff-'+i,type:'levelBonus',amount:2,status:'active',duration:'permanent',label:'+2 Levels'}]});
 if(surging)for(const i of [0,1])for(const j of [1,2])g.state.pokemonRecords.push({...structuredClone(g.state.pokemonRecords.find(p=>p.id==='smog-browser-'+i)),id:'smog-browser-'+i+'-'+j});
 g.state.players.forEach(p=>p.inventory.push({id:'smog-immunity:'+p.id,name:'Immunity',type:'TOKEN',tokenDefinitionId:'immunity'}));
 const gymKey=g.state.series+':G'+g.state.gym;
 const names=['Abra','Pikachu','Eevee','Charmander','Squirtle','Bulbasaur'];
 for(const owner of g.state.players.map(p=>p.id))for(let j=0;j<6;j++)g.state.pokemonRecords.push({id:'tricks-'+owner+'-'+j,name:names[j],trainerId:owner,status:'Active',rosterType:'Active'});
 const participants=g.state.players.map(p=>({playerId:p.id,pokemonIds:Array.from({length:6},(_,j)=>'tricks-'+p.id+'-'+j)}));
 g.battlePreparationReceipts=[{gymId:gymKey,requestId:'tricks-preview',broughtPokemonByPlayer:participants}];g.state.battleRecords=[];
 for(let i=0;i<participants.length;i++)for(let j=i+1;j<participants.length;j++)g.state.battleRecords.push({id:'battle-'+i+'-'+j,series:g.state.series,gym:g.state.gym,player1Id:participants[i].playerId,player2Id:participants[j].playerId,winnerId:participants[i].playerId,player1Pokemon:participants[i].pokemonIds.map(pokemonId=>({pokemonId})),player2Pokemon:participants[j].pokemonIds.map(pokemonId=>({pokemonId}))});
 g.state.gymResults=[{id:'smog-result',key:`${g.state.series}:G${g.state.gym}`,finalizedAt:'now',placements:g.state.players.map((p,i)=>({playerId:p.id,rank:p.id===playerId?3:i+1}))}];
 const L=require('../victory-road-ledger'),R=require('../victory-road-runtime'),draw=(pool,id)=>(pool.slice(0,pool.findIndex(p=>p.id===id)).reduce((n,p)=>n+p.weight,0)+.001)/pool.reduce((n,p)=>n+p.weight,0),values=[draw(R.gatePool(3),'roster'),.99];
 const started=L.start(g,{playerId,expectedVersion:g.version,requestId:'start'},{now:'now',random:()=>values.shift()});assert.equal(started.ok,true,started.reason);g.victoryRoad=started.ledger;
 const selected=L.select(g,{playerId,rollId:started.roll.id,expectedVersion:g.version,requestId:'select'},{now:'now',eligibility:()=>true,random:()=>draw(R.slicePool('roster',3),'loan-shark')});assert.equal(selected.ok,true,selected.reason);g.victoryRoad=selected.ledger;g.victoryRoad.rolls[0].gateAcceptedAt='now';store.write(file,g);

 await evaluate('loadBackendState({renderAfter:false})');await evaluate('state.activePage="battlePhase";render();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-vr-command=accept-spin]")');await evaluate('document.querySelector("[data-vr-command=accept-spin]").click()');await waitUntil('!!document.querySelector("[data-release-confirm]")');
 const tradeTargets=[];for(const owner of owners.slice(0,2)){await evaluate('document.querySelector('+JSON.stringify('[data-release-trainer="'+owner+'"]')+').click()');const id=await evaluate('document.querySelector("[data-release-pokemon]").dataset.releasePokemon');tradeTargets.push({id,owner});await evaluate('document.querySelector("[data-release-pokemon]").click()');}
 await evaluate('document.querySelector("[data-release-confirm]").scrollIntoView({block:"center"})');const shot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,'../artifacts/'+marker+'.png'),Buffer.from(shot.data,'base64'));
 await evaluate('document.querySelector("[data-release-confirm]").click()');await waitUntil('state.interactionEvents.some(e=>e.sourceType==="victory-road-hostile")');await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');
 await evaluate("(async()=>{let replied=false;for(let i=0;i<100;i++){const a=state.interactionEvents.find(e=>e.sourceType==='victory-road-hostile');if(a.status==='resolved')return;const step=currentInteractionPromptStep(a),p=currentInteractionPromptPriority(a,step,state);if(p.complete){scheduleRefereeCompletion();await new Promise(r=>setTimeout(r,50));continue;}const player=state.players.find(t=>t.id===p.currentPriorityPlayerId);if("+JSON.stringify(protectedTrade)+"&&!replied&&step.kind==='event'&&state.pokemonRecords.some(t=>t.trainerId===player.id&&a.payload.targetPokemonIds.includes(t.id))){if(!liveRefereeTokenCanUseNow({name:'Immunity',metadata:tokenEffectMetadataByName('Immunity')},{pendingEvent:a,currentPromptStep:step},player))throw Error('Immunity unavailable');await sendRefereeCommand('respond',{activityId:a.id,promptId:step.id,playerId:player.id,inventoryRecordId:'smog-immunity:'+player.id});replied=true;}else await sendRefereeCommand('pass',{activityId:a.id,promptId:step.id,playerId:player.id});}throw Error('Loan Shark did not finish');})()");
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');const saved=store.read(file);assert.equal(tradeTargets.filter(t=>saved.state.pokemonRecords.find(p=>p.id===t.id).trainerId===playerId).length,protectedTrade?1:2);assert.equal(tradeTargets.filter(t=>saved.state.pokemonRecords.find(p=>p.id===t.id).trainerId===t.owner).length,protectedTrade?1:0);

 assert.equal(saved.state.rosterLoans.filter(l=>l.status==='active').length,protectedTrade?1:2);
 assert.equal(await evaluate('state.rosterLoans.filter(l=>l.status==="active").length'),protectedTrade?1:2);
 assert.equal(await evaluate('currentGraveyardSacrificePool('+JSON.stringify(playerId)+').some(p=>state.rosterLoans.some(l=>l.pokemonId===p.id&&l.status==="active"))'),false);
 if(!protectedTrade){
  
  const transition=store.read(file),outgoing=transition.state.series;
  Object.assign(transition.state.gymResults.find(r=>r.id==='smog-result'),{series:outgoing,gym:9});
  transition.state.currentPhase='shop';transition.state.phaseState[outgoing+':G9']={currentPhase:'shop',flowState:'endGym'};
  transition.state.seriesSettlements={[outgoing]:{placements:[],resultIds:[],battleIds:[]}};
  transition.state.seriesCarryoverChoices={[outgoing]:Object.fromEntries(transition.state.players.map(p=>[p.id,{pokemonIds:[]}]))};
  for(const p of transition.state.players.filter(p=>p.id!==playerId))transition.victoryRoad.rolls.push({id:'victory-road:smog-result:'+p.id+':base',series:outgoing,gym:9,playerId:p.id,resultId:'smog-result',stage:'completed'});
  store.write(file,transition);
  const switched=await evaluate('fetch("/api/games/'+gameId+'/series-transition",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify('+JSON.stringify({command:'finalize-series',nextSeries:'Johto',requestId:'loan-next-series',expectedVersion:transition.version})+')}).then(async r=>({status:r.status,body:await r.json()}))');assert.equal(switched.status,200,JSON.stringify(switched.body));
  await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');
  const carried=store.read(file);for(const t of tradeTargets){const p=carried.state.pokemonRecords.find(p=>p.id===t.id);assert.equal(p.trainerId,playerId);assert.equal(p.rosterType,'Active');assert.equal(carried.state.pokemonRecords.filter(p=>p.id===t.id).length,1);}
  assert.ok(carried.state.rosterLoans.every(l=>l.completedGymCount===0));assert.ok(!Object.values(carried.state.seriesRosterTransitions[outgoing].boxes).flat().some(id=>tradeTargets.some(t=>t.id===id)));
  for(const gym of [1,2]){

   const current=store.read(file);current.state.gym=gym;current.state.currentPhase='battle-results';current.state.phaseState[current.state.series+':G'+gym]={currentPhase:'battle-results',flowState:'gymPayout'};
   for(let i=0;i<current.state.players.length;i++)for(let j=i+1;j<current.state.players.length;j++)current.state.battleRecords.push({id:'loan-battle-'+gym+i+j,series:current.state.series,gym,player1Id:current.state.players[i].id,player2Id:current.state.players[j].id,winnerId:current.state.players[i].id,player1Differential:2,player2Differential:-2});
   store.write(file,current);
   const command={command:'pay',gymKey:current.state.series+':G'+gym,expectedVersion:current.version,requestId:'loan-pay-'+gym};
   const result=await evaluate('fetch("/api/games/'+gameId+'/gym-payment",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify('+JSON.stringify(command)+')}).then(async r=>({status:r.status,body:await r.json()}))');assert.equal(result.status,200,JSON.stringify(result.body));
   const paid=store.read(file);assert.ok(paid.state.rosterLoans.every(l=>l.completedGymCount===gym));for(const t of tradeTargets)assert.equal(paid.state.pokemonRecords.find(p=>p.id===t.id).trainerId,gym===1?playerId:t.owner);
   await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');
   assert.equal(await evaluate('state.rosterLoans.every(l=>l.completedGymCount==='+String(gym)+')'),true);
   const retry=await evaluate('fetch("/api/games/'+gameId+'/gym-payment",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify('+JSON.stringify(command)+')}).then(r=>r.json())');assert.equal(retry.duplicate,true);
  }
  assertNoNewBrowserErrors(errorStart);return;
 }
 const decision=saved.undoFoundation.decisions.at(-1),undone=await evaluate('fetch("/api/games/'+gameId+'/undo",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify('+JSON.stringify({command:'undo',decisionId:decision.id,requestId:'forced-undo',expectedVersion:saved.version})+')}).then(async r=>({status:r.status,body:await r.json()}))');assert.equal(undone.status,200,JSON.stringify(undone.body));for(const t of tradeTargets)assert.equal(store.read(file).state.pokemonRecords.find(p=>p.id===t.id).trainerId,t.owner);assertNoNewBrowserErrors(errorStart);
});

for(const protectedTrade of [false,true])test(`[V4-ROSTER5] atomic Musical Chairs protection=${protectedTrade}, reload and undo`,async()=>{
 const variant=1;
 const wicked=false,surging=false;
 const marker='v4-roster5-'+protectedTrade,errorStart=browserErrors.length;
 const gameId=await navigateProduction(controlStateFixture(marker),marker);await enableFixtureHost(gameId);await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation()');
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json'),g=store.read(file),playerId=g.state.activePlayerId;
 g.state.phaseState[`${g.state.series}:G${g.state.gym}`]={currentPhase:'battle-results',flowState:'victoryRoad'};g.state.interactionEvents=[];g.state.lingeringStatuses=[];
 const owners=g.state.players.filter(p=>p.id!==playerId).map(p=>p.id);for(const owner of owners)g.state.players.find(p=>p.id===owner).inventory=[{id:'burn-'+owner+'-1',name:'Leftovers',type:'ITEM'},{id:'burn-'+owner+'-2',name:'Recover',type:'TM',moveName:'Recover'}];
 for(const [i,owner] of owners.entries())g.state.pokemonRecords.push({id:'smog-browser-'+i,name:wicked?(i?'Eevee':'Charizard'):(i?'Pikachu':'Abra'),trainerId:owner,status:'Active',rosterType:'Active',effectBuffs:[{id:'smog-buff-'+i,type:'levelBonus',amount:2,status:'active',duration:'permanent',label:'+2 Levels'}]});
 if(surging)for(const i of [0,1])for(const j of [1,2])g.state.pokemonRecords.push({...structuredClone(g.state.pokemonRecords.find(p=>p.id==='smog-browser-'+i)),id:'smog-browser-'+i+'-'+j});
 g.state.players.forEach(p=>p.inventory.push({id:'smog-immunity:'+p.id,name:'Immunity',type:'TOKEN',tokenDefinitionId:'immunity'}));
 const gymKey=g.state.series+':G'+g.state.gym;
 const names=['Abra','Pikachu','Eevee','Charmander','Squirtle','Bulbasaur'];
 for(const owner of g.state.players.map(p=>p.id))for(let j=0;j<6;j++)g.state.pokemonRecords.push({id:'tricks-'+owner+'-'+j,name:names[j],trainerId:owner,status:'Active',rosterType:'Active'});
 const participants=g.state.players.map(p=>({playerId:p.id,pokemonIds:Array.from({length:6},(_,j)=>'tricks-'+p.id+'-'+j)}));
 g.battlePreparationReceipts=[{gymId:gymKey,requestId:'tricks-preview',broughtPokemonByPlayer:participants}];g.state.battleRecords=[];
 for(let i=0;i<participants.length;i++)for(let j=i+1;j<participants.length;j++)g.state.battleRecords.push({id:'battle-'+i+'-'+j,series:g.state.series,gym:g.state.gym,player1Id:participants[i].playerId,player2Id:participants[j].playerId,winnerId:participants[i].playerId,player1Pokemon:participants[i].pokemonIds.map(pokemonId=>({pokemonId})),player2Pokemon:participants[j].pokemonIds.map(pokemonId=>({pokemonId}))});
 g.state.gymResults=[{id:'smog-result',key:`${g.state.series}:G${g.state.gym}`,finalizedAt:'now',placements:g.state.players.map((p,i)=>({playerId:p.id,rank:p.id===playerId?3:i+1}))}];
 const L=require('../victory-road-ledger'),R=require('../victory-road-runtime'),draw=(pool,id)=>(pool.slice(0,pool.findIndex(p=>p.id===id)).reduce((n,p)=>n+p.weight,0)+.001)/pool.reduce((n,p)=>n+p.weight,0),values=[draw(R.gatePool(3),'roster'),.99];
 const started=L.start(g,{playerId,expectedVersion:g.version,requestId:'start'},{now:'now',random:()=>values.shift()});assert.equal(started.ok,true,started.reason);g.victoryRoad=started.ledger;
 const selected=L.select(g,{playerId,rollId:started.roll.id,expectedVersion:g.version,requestId:'select'},{now:'now',eligibility:()=>true,random:()=>draw(R.slicePool('roster',3),'musical-chairs')});assert.equal(selected.ok,true,selected.reason);g.victoryRoad=selected.ledger;g.victoryRoad.rolls[0].gateAcceptedAt='now';store.write(file,g);

 await evaluate('loadBackendState({renderAfter:false})');await evaluate('state.activePage="battlePhase";render();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-vr-command=accept-spin]")');await evaluate('document.querySelector("[data-vr-command=accept-spin]").click()');await waitUntil('!!document.querySelector("[data-release-confirm]")');
 const tradeTargets=[];for(const owner of g.state.players.map(p=>p.id)){await evaluate('document.querySelector('+JSON.stringify('[data-release-trainer="'+owner+'"]')+').click()');const id=await evaluate('document.querySelector("[data-release-pokemon]").dataset.releasePokemon');tradeTargets.push({id,owner});await evaluate('document.querySelector("[data-release-pokemon]").click()');}
 await evaluate('document.querySelector("[data-release-confirm]").scrollIntoView({block:"center"})');const shot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,'../artifacts/'+marker+'.png'),Buffer.from(shot.data,'base64'));
 await evaluate('document.querySelector("[data-release-confirm]").click()');await waitUntil('state.interactionEvents.some(e=>e.sourceType==="victory-road-hostile")');await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');
 await evaluate("(async()=>{let replied=false;for(let i=0;i<100;i++){const a=state.interactionEvents.find(e=>e.sourceType==='victory-road-hostile');if(a.status==='resolved'||a.payload.chairsPending)return;const step=currentInteractionPromptStep(a),p=currentInteractionPromptPriority(a,step,state);if(p.complete){scheduleRefereeCompletion();await new Promise(r=>setTimeout(r,50));continue;}const player=state.players.find(t=>t.id===p.currentPriorityPlayerId);if("+JSON.stringify(protectedTrade)+"&&!replied&&player.id!==a.actorPlayerId&&step.kind==='event'&&state.pokemonRecords.some(t=>t.trainerId===player.id&&a.payload.targetPokemonIds.includes(t.id))){if(!liveRefereeTokenCanUseNow({name:'Immunity',metadata:tokenEffectMetadataByName('Immunity')},{pendingEvent:a,currentPromptStep:step},player))throw Error('Immunity unavailable');await sendRefereeCommand('respond',{activityId:a.id,promptId:step.id,playerId:player.id,inventoryRecordId:'smog-immunity:'+player.id});replied=true;}else await sendRefereeCommand('pass',{activityId:a.id,promptId:step.id,playerId:player.id});}throw Error('Musical Chairs did not finish');})()");

 const pending=store.read(file).state.interactionEvents.find(e=>e.payload.chairsPending),plan=structuredClone(pending.payload.chairsPlan);assert.equal(plan.participants.length,protectedTrade?g.state.players.length-1:g.state.players.length);
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');await evaluate('state.liveRefereeCollapsed=false;liveRefereeScreen="play";renderLiveRefereePanel()');await waitUntil('!!document.querySelector("[data-chairs-confirm]")');assert.deepEqual(store.read(file).state.interactionEvents.find(e=>e.payload.chairsPending).payload.chairsPlan,plan);
 const swapIds=protectedTrade?[]:plan.allocation.slice(0,2).map(r=>r.playerId);for(const id of swapIds)await evaluate('document.querySelector('+JSON.stringify('[data-chairs-player="'+id+'"]')+').click()');
 const screenshot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,'../artifacts/'+marker+'-allocation.png'),Buffer.from(screenshot.data,'base64'));
 await evaluate('document.querySelector('+JSON.stringify('[data-chairs-mode="'+(swapIds.length?'swap':'keep')+'"]')+').click()');await waitUntil('state.interactionEvents.some(e=>e.sourceType==="victory-road-hostile"&&e.status==="resolved")');
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');const saved=store.read(file),expected=structuredClone(plan.allocation);if(swapIds.length)[expected[0].pokemonId,expected[1].pokemonId]=[expected[1].pokemonId,expected[0].pokemonId];for(const row of expected)assert.equal(saved.state.pokemonRecords.find(p=>p.id===row.pokemonId).trainerId,row.playerId);for(const row of plan.excluded)assert.equal(saved.state.pokemonRecords.find(p=>p.id===row.pokemonId).trainerId,row.ownerId);
 const decision=saved.undoFoundation.decisions.at(-1),undone=await evaluate('fetch("/api/games/'+gameId+'/undo",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify('+JSON.stringify({command:'undo',decisionId:decision.id,requestId:'forced-undo',expectedVersion:saved.version})+')}).then(async r=>({status:r.status,body:await r.json()}))');assert.equal(undone.status,200,JSON.stringify(undone.body));for(const t of tradeTargets)assert.equal(store.read(file).state.pokemonRecords.find(p=>p.id===t.id).trainerId,t.owner);assertNoNewBrowserErrors(errorStart);
});


for(const protectedTrade of [false,true])test(`[V4-ROSTER6] atomic Roster Roulette protection=${protectedTrade}, reload and undo`,async()=>{
 const variant=1;
 const wicked=false,surging=false;
 const marker='v4-roster6-'+protectedTrade,errorStart=browserErrors.length;
 const gameId=await navigateProduction(controlStateFixture(marker),marker);await enableFixtureHost(gameId);await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation()');
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json'),g=store.read(file),playerId=g.state.activePlayerId;
 g.state.phaseState[`${g.state.series}:G${g.state.gym}`]={currentPhase:'battle-results',flowState:'victoryRoad'};g.state.interactionEvents=[];g.state.lingeringStatuses=[];
 const owners=g.state.players.filter(p=>p.id!==playerId).map(p=>p.id);for(const owner of owners)g.state.players.find(p=>p.id===owner).inventory=[{id:'burn-'+owner+'-1',name:'Leftovers',type:'ITEM'},{id:'burn-'+owner+'-2',name:'Recover',type:'TM',moveName:'Recover'}];
 for(const [i,owner] of owners.entries())g.state.pokemonRecords.push({id:'smog-browser-'+i,name:wicked?(i?'Eevee':'Charizard'):(i?'Pikachu':'Abra'),trainerId:owner,status:'Active',rosterType:'Active',effectBuffs:[{id:'smog-buff-'+i,type:'levelBonus',amount:2,status:'active',duration:'permanent',label:'+2 Levels'}]});
 if(surging)for(const i of [0,1])for(const j of [1,2])g.state.pokemonRecords.push({...structuredClone(g.state.pokemonRecords.find(p=>p.id==='smog-browser-'+i)),id:'smog-browser-'+i+'-'+j});
 g.state.players.forEach(p=>p.inventory.push({id:'smog-immunity:'+p.id,name:'Immunity',type:'TOKEN',tokenDefinitionId:'immunity'}));
 const gymKey=g.state.series+':G'+g.state.gym;
 const names=['Abra','Pikachu','Eevee','Charmander','Squirtle','Bulbasaur'];
 for(const owner of g.state.players.map(p=>p.id))for(let j=0;j<6;j++)g.state.pokemonRecords.push({id:'tricks-'+owner+'-'+j,name:names[j],trainerId:owner,status:'Active',rosterType:'Active'});
 const participants=g.state.players.map(p=>({playerId:p.id,pokemonIds:Array.from({length:6},(_,j)=>'tricks-'+p.id+'-'+j)}));
 g.battlePreparationReceipts=[{gymId:gymKey,requestId:'tricks-preview',broughtPokemonByPlayer:participants}];g.state.battleRecords=[];
 for(let i=0;i<participants.length;i++)for(let j=i+1;j<participants.length;j++)g.state.battleRecords.push({id:'battle-'+i+'-'+j,series:g.state.series,gym:g.state.gym,player1Id:participants[i].playerId,player2Id:participants[j].playerId,winnerId:participants[i].playerId,player1Pokemon:participants[i].pokemonIds.map(pokemonId=>({pokemonId})),player2Pokemon:participants[j].pokemonIds.map(pokemonId=>({pokemonId}))});
 g.state.gymResults=[{id:'smog-result',key:`${g.state.series}:G${g.state.gym}`,finalizedAt:'now',placements:g.state.players.map((p,i)=>({playerId:p.id,rank:p.id===playerId?3:i+1}))}];
 const L=require('../victory-road-ledger'),R=require('../victory-road-runtime'),draw=(pool,id)=>(pool.slice(0,pool.findIndex(p=>p.id===id)).reduce((n,p)=>n+p.weight,0)+.001)/pool.reduce((n,p)=>n+p.weight,0),values=[draw(R.gatePool(3),'roster'),.99];
 const started=L.start(g,{playerId,expectedVersion:g.version,requestId:'start'},{now:'now',random:()=>values.shift()});assert.equal(started.ok,true,started.reason);g.victoryRoad=started.ledger;
 const selected=L.select(g,{playerId,rollId:started.roll.id,expectedVersion:g.version,requestId:'select'},{now:'now',eligibility:()=>true,random:()=>draw(R.slicePool('roster',3),'roster-roulette')});assert.equal(selected.ok,true,selected.reason);g.victoryRoad=selected.ledger;g.victoryRoad.rolls[0].gateAcceptedAt='now';if(protectedTrade)require('../token-control-effects').resolveSubstitutePlacement(g.state,{targetPokemonId:'tricks-'+owners[0]+'-0'},{series:g.state.series,gym:g.state.gym,makeId:()=> 'roulette-sub'});store.write(file,g);

 await evaluate('loadBackendState({renderAfter:false})');await evaluate('state.activePage="battlePhase";render();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-vr-command=accept-spin]")');await evaluate('document.querySelector("[data-vr-command=accept-spin]").click()');await waitUntil('!!document.querySelector("[data-roulette-confirm]")');
 const tradeTargets=participants.flatMap(p=>p.pokemonIds.map(id=>({id,owner:p.playerId})));
 await evaluate('document.querySelector("[data-roulette-confirm]").scrollIntoView({block:"center"})');const shot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,'../artifacts/'+marker+'.png'),Buffer.from(shot.data,'base64'));
 await evaluate('document.querySelector("[data-roulette-confirm]").click()');await waitUntil('state.interactionEvents.some(e=>e.sourceType==="victory-road-hostile")');await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');
 await evaluate("(async()=>{let replied=false;for(let i=0;i<100;i++){const a=state.interactionEvents.find(e=>e.sourceType==='victory-road-hostile');if(a.status==='resolved'||a.payload.roulettePending)return;const step=currentInteractionPromptStep(a),p=currentInteractionPromptPriority(a,step,state);if(p.complete){scheduleRefereeCompletion();await new Promise(r=>setTimeout(r,50));continue;}const player=state.players.find(t=>t.id===p.currentPriorityPlayerId);if("+JSON.stringify(false)+"&&!replied&&player.id!==a.actorPlayerId&&step.kind==='event'&&state.pokemonRecords.some(t=>t.trainerId===player.id&&a.payload.targetPokemonIds.includes(t.id))){if(!liveRefereeTokenCanUseNow({name:'Immunity',metadata:tokenEffectMetadataByName('Immunity')},{pendingEvent:a,currentPromptStep:step},player))throw Error('Immunity unavailable');await sendRefereeCommand('respond',{activityId:a.id,promptId:step.id,playerId:player.id,inventoryRecordId:'smog-immunity:'+player.id});replied=true;}else await sendRefereeCommand('pass',{activityId:a.id,promptId:step.id,playerId:player.id});}throw Error('Roster Roulette did not finish');})()");

 const pending=store.read(file).state.interactionEvents.find(e=>e.payload.roulettePending),plan=structuredClone(pending.payload.roulettePlan);assert.equal(plan.participants.length,protectedTrade?17:18);
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');await evaluate('state.liveRefereeCollapsed=false;liveRefereeScreen="play";renderLiveRefereePanel()');await waitUntil('!!document.querySelector("[data-roulette-confirm]")');assert.deepEqual(store.read(file).state.interactionEvents.find(e=>e.payload.roulettePending).payload.roulettePlan,plan);
 const chosen=plan.groups[1];await evaluate('document.querySelector('+JSON.stringify('[data-roulette-group="'+chosen.id+'"]')+').click()');
 const screenshot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,'../artifacts/'+marker+'-allocation.png'),Buffer.from(screenshot.data,'base64'));

 await evaluate('document.querySelector("[data-roulette-confirm]").click()');await waitUntil('state.interactionEvents.some(e=>e.sourceType==="victory-road-hostile"&&e.status==="resolved")');
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');const saved=store.read(file);for(const id of chosen.pokemonIds)assert.equal(saved.state.pokemonRecords.find(p=>p.id===id).trainerId,playerId);for(const id of g.state.players.map(p=>p.id))assert.equal(tradeTargets.filter(t=>saved.state.pokemonRecords.find(p=>p.id===t.id).trainerId===id).length,6);if(protectedTrade)assert.equal(saved.state.pokemonRecords.find(p=>p.id==='tricks-'+owners[0]+'-0').trainerId,owners[0]);
 const decision=saved.undoFoundation.decisions.at(-1),undone=await evaluate('fetch("/api/games/'+gameId+'/undo",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify('+JSON.stringify({command:'undo',decisionId:decision.id,requestId:'forced-undo',expectedVersion:saved.version})+')}).then(async r=>({status:r.status,body:await r.json()}))');assert.equal(undone.status,200,JSON.stringify(undone.body));for(const t of tradeTargets)assert.equal(store.read(file).state.pokemonRecords.find(p=>p.id===t.id).trainerId,t.owner);assertNoNewBrowserErrors(errorStart);
});


for(const protectedTrade of [false,true])test(`[V4-ROSTER7] atomic Waiver Claim protection=${protectedTrade}, reload and undo`,async()=>{
 const variant=1;
 const wicked=false,surging=false;
 const marker='v4-roster7-'+protectedTrade,errorStart=browserErrors.length;
 const gameId=await navigateProduction(controlStateFixture(marker),marker);await enableFixtureHost(gameId);await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation()');
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json'),g=store.read(file),playerId=g.state.activePlayerId;
 g.state.phaseState[`${g.state.series}:G${g.state.gym}`]={currentPhase:'battle-results',flowState:'victoryRoad'};g.state.interactionEvents=[];g.state.lingeringStatuses=[];
 const owners=g.state.players.filter(p=>p.id!==playerId).map(p=>p.id);for(const owner of owners)g.state.players.find(p=>p.id===owner).inventory=[{id:'burn-'+owner+'-1',name:'Leftovers',type:'ITEM'},{id:'burn-'+owner+'-2',name:'Recover',type:'TM',moveName:'Recover'}];
 for(const [i,owner] of owners.entries())g.state.pokemonRecords.push({id:'smog-browser-'+i,name:wicked?(i?'Eevee':'Charizard'):(i?'Pikachu':'Abra'),trainerId:owner,status:'Active',rosterType:'Active',effectBuffs:[{id:'smog-buff-'+i,type:'levelBonus',amount:2,status:'active',duration:'permanent',label:'+2 Levels'}]});
 if(surging)for(const i of [0,1])for(const j of [1,2])g.state.pokemonRecords.push({...structuredClone(g.state.pokemonRecords.find(p=>p.id==='smog-browser-'+i)),id:'smog-browser-'+i+'-'+j});
 g.state.players.forEach(p=>p.inventory.push({id:'smog-immunity:'+p.id,name:'Immunity',type:'TOKEN',tokenDefinitionId:'immunity'}));
 const gymKey=g.state.series+':G'+g.state.gym;
 const names=['Abra','Pikachu','Eevee','Charmander','Squirtle','Bulbasaur'];
 for(const owner of owners)for(let j=0;j<6;j++)g.state.pokemonRecords.push({id:'tricks-'+owner+'-'+j,name:names[j],trainerId:owner,status:'Active',rosterType:'Active'});
 const participants=g.state.players.map(p=>({playerId:p.id,pokemonIds:Array.from({length:6},(_,j)=>'tricks-'+p.id+'-'+j)}));
 g.battlePreparationReceipts=[{gymId:gymKey,requestId:'tricks-preview',broughtPokemonByPlayer:participants}];g.state.battleRecords=[];
 for(let i=0;i<participants.length;i++)for(let j=i+1;j<participants.length;j++)g.state.battleRecords.push({id:'battle-'+i+'-'+j,series:g.state.series,gym:g.state.gym,player1Id:participants[i].playerId,player2Id:participants[j].playerId,winnerId:participants[i].playerId,player1Pokemon:participants[i].pokemonIds.map(pokemonId=>({pokemonId})),player2Pokemon:participants[j].pokemonIds.map(pokemonId=>({pokemonId}))});
 g.state.gymResults=[{id:'smog-result',key:`${g.state.series}:G${g.state.gym}`,finalizedAt:'now',placements:g.state.players.map((p,i)=>({playerId:p.id,rank:p.id===playerId?3:i+1}))}];
 const L=require('../victory-road-ledger'),R=require('../victory-road-runtime'),draw=(pool,id)=>(pool.slice(0,pool.findIndex(p=>p.id===id)).reduce((n,p)=>n+p.weight,0)+.001)/pool.reduce((n,p)=>n+p.weight,0),values=[draw(R.gatePool(3),'roster'),.99];
 const started=L.start(g,{playerId,expectedVersion:g.version,requestId:'start'},{now:'now',random:()=>values.shift()});assert.equal(started.ok,true,started.reason);g.victoryRoad=started.ledger;
 const selected=L.select(g,{playerId,rollId:started.roll.id,expectedVersion:g.version,requestId:'select'},{now:'now',eligibility:()=>true,random:()=>draw(R.slicePool('roster',3),'waiver-claim')});assert.equal(selected.ok,true,selected.reason);g.victoryRoad=selected.ledger;g.victoryRoad.rolls[0].gateAcceptedAt='now';store.write(file,g);

 await evaluate('loadBackendState({renderAfter:false})');await evaluate('state.activePage="battlePhase";render();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-vr-command=accept-spin]")');await evaluate('document.querySelector("[data-vr-command=accept-spin]").click()');await waitUntil('!!document.querySelector("[data-release-confirm]")');
 const tradeTargets=[];for(const owner of owners){await evaluate('document.querySelector('+JSON.stringify('[data-release-trainer="'+owner+'"]')+').click()');const id=await evaluate('document.querySelector("[data-release-pokemon]").dataset.releasePokemon');tradeTargets.push({id,owner});await evaluate('document.querySelector("[data-release-pokemon]").click()');}
 await evaluate('document.querySelector("[data-release-confirm]").scrollIntoView({block:"center"})');const shot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,'../artifacts/'+marker+'.png'),Buffer.from(shot.data,'base64'));
 await evaluate('document.querySelector("[data-release-confirm]").click()');await waitUntil('state.interactionEvents.some(e=>e.sourceType==="victory-road-hostile")');await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');
 await evaluate("(async()=>{let replied=false;for(let i=0;i<100;i++){const a=state.interactionEvents.find(e=>e.sourceType==='victory-road-hostile');if(a.status==='resolved'||a.payload.waiverPending)return;const step=currentInteractionPromptStep(a),p=currentInteractionPromptPriority(a,step,state);if(p.complete){scheduleRefereeCompletion();await new Promise(r=>setTimeout(r,50));continue;}const player=state.players.find(t=>t.id===p.currentPriorityPlayerId);if("+JSON.stringify(protectedTrade)+"&&!replied&&player.id!==a.actorPlayerId&&step.kind==='event'&&state.pokemonRecords.some(t=>t.trainerId===player.id&&a.payload.targetPokemonIds.includes(t.id))){if(!liveRefereeTokenCanUseNow({name:'Immunity',metadata:tokenEffectMetadataByName('Immunity')},{pendingEvent:a,currentPromptStep:step},player))throw Error('Immunity unavailable');await sendRefereeCommand('respond',{activityId:a.id,promptId:step.id,playerId:player.id,inventoryRecordId:'smog-immunity:'+player.id});replied=true;}else await sendRefereeCommand('pass',{activityId:a.id,promptId:step.id,playerId:player.id});}throw Error('Waiver Claim did not finish');})()");

 const pending=store.read(file).state.interactionEvents.find(e=>e.payload.waiverPending),plan=structuredClone(pending.payload.waiverPlan);assert.equal(plan.released.length,protectedTrade?1:2);
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');await evaluate('state.liveRefereeCollapsed=false;liveRefereeScreen="play";renderLiveRefereePanel()');await waitUntil('!!document.querySelector("[data-waiver-confirm]")');assert.deepEqual(store.read(file).state.interactionEvents.find(e=>e.payload.waiverPending).payload.waiverPlan,plan);
 const chosen=plan.released[0].pokemonId;await evaluate('document.querySelector('+JSON.stringify('[data-waiver-pokemon="'+chosen+'"]')+').click()');
 const screenshot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,'../artifacts/'+marker+'-allocation.png'),Buffer.from(screenshot.data,'base64'));

 await evaluate('document.querySelector("[data-waiver-confirm]").click()');await waitUntil('state.interactionEvents.some(e=>e.sourceType==="victory-road-hostile"&&e.status==="resolved")');
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');const saved=store.read(file);assert.equal(saved.state.pokemonRecords.find(p=>p.id===chosen).trainerId,playerId);assert.equal(saved.state.pokemonRecords.find(p=>p.id===chosen).status,'Active');assert.equal(tradeTargets.filter(t=>saved.state.pokemonRecords.find(p=>p.id===t.id).status==='Released').length,protectedTrade?0:1);
 const decision=saved.undoFoundation.decisions.at(-1),undone=await evaluate('fetch("/api/games/'+gameId+'/undo",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify('+JSON.stringify({command:'undo',decisionId:decision.id,requestId:'forced-undo',expectedVersion:saved.version})+')}).then(async r=>({status:r.status,body:await r.json()}))');assert.equal(undone.status,200,JSON.stringify(undone.body));for(const t of tradeTargets)assert.equal(store.read(file).state.pokemonRecords.find(p=>p.id===t.id).trainerId,t.owner);assertNoNewBrowserErrors(errorStart);
});



for(const gate of ['roster','format'])test(`[V4-${gate.toUpperCase()}-COMBINED] normal reward draw and paid Reroll survive responses and reload`,async()=>{
 const marker='v4-'+gate+'-combined',errorStart=browserErrors.length,gameId=await navigateProduction(controlStateFixture(marker),marker);await enableFixtureHost(gameId);await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation()');
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json'),g=store.read(file),playerId=g.state.activePlayerId;
 g.state.phaseState[g.state.series+':G'+g.state.gym]={currentPhase:'battle-results',flowState:'victoryRoad'};g.state.interactionEvents=[];g.state.lingeringStatuses=[];
 g.state.gymResults=[{id:'roster-result',key:g.state.series+':G'+g.state.gym,finalizedAt:'now',placements:g.state.players.map((p,i)=>({playerId:p.id,rank:p.id===playerId?3:i+1}))}];
 g.state.players.find(p=>p.id===playerId).inventory.push({id:'roster-reroll',name:'Reroll',type:'TOKEN',tokenDefinitionId:'reroll-token'});
 const R=require('../victory-road-runtime'),pool=R.gatePool(3),index=pool.findIndex(p=>p.id===gate),value=(pool.slice(0,index).reduce((n,p)=>n+p.weight,0)+.01)/pool.reduce((n,p)=>n+p.weight,0),values=[value,.99];
 const r=require('../victory-road-ledger').start(g,{playerId,expectedVersion:g.version,requestId:'start'},{now:'now',random:()=>values.shift()});assert.equal(r.ok,true,r.reason);g.victoryRoad=r.ledger;store.write(file,g);
 await evaluate('loadBackendState({renderAfter:false})');await evaluate('state.activePage="battlePhase";render();document.querySelector("[data-vr-saved]").click()');
 await waitUntil('!!document.querySelector("[data-vr-command=accept-spin]")');await evaluate('document.querySelector("[data-vr-command=accept-spin]").click()');await waitUntil('!!document.querySelector("[data-vr-command=draw-reward]")');await evaluate('document.querySelector("[data-vr-command=draw-reward]").click()');
 await waitUntil('document.querySelector("[data-vr-command=reroll-spin]")?.dataset.spinStage==="slice"');await evaluate('document.querySelector("[data-vr-command=reroll-spin]").click()');await waitUntil('state.interactionEvents.some(e=>e.payload?.victoryRoadRollId)');
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');await evaluate('state.liveRefereeCollapsed=false;liveRefereeScreen="play";renderLiveRefereePanel()');
 for(let n=0;n<8;n++){
  if(await evaluate('state.interactionEvents.find(e=>e.payload?.victoryRoadRollId)?.status==="resolved"'))break;
  if(await evaluate('getCurrentLivePrompt().priorityComplete'))break;
  await evaluate('liveRefereeQaSeat=getCurrentLivePrompt().currentPriorityPlayerId;state.liveRefereeSelectedPlayerId=liveRefereeQaSeat;liveRefereeScreen="play";state.liveRefereeCollapsed=false;renderLiveRefereePanel()');
  const count=await evaluate('state.interactionEvents.find(e=>e.payload?.victoryRoadRollId).responses.length');await waitUntil('!!document.querySelector("[data-live-referee-no-response]")');await evaluate('document.querySelector("[data-live-referee-no-response]").click()');await waitUntil('state.interactionEvents.find(e=>e.payload?.victoryRoadRollId).responses.length>'+count);
 }
 await waitUntil('state.interactionEvents.find(e=>e.payload?.victoryRoadRollId)?.status==="resolved"');await evaluate('renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-vr-command=accept-spin]")');await evaluate('document.querySelector("[data-vr-command=accept-spin]").click()');
 await waitUntil('!document.querySelector("[data-vr-command=accept-spin]")');const saved=store.read(file),roll=saved.victoryRoad.rolls[0];assert.equal(roll.gateId,gate);assert.equal(roll.sliceRevision,2);assert.ok(roll.sliceAcceptedAt);assert.equal(saved.state.tokenConsumptions.filter(t=>t.tokenDefinitionId==='reroll-token').length,1);assert.equal(saved.postRollWindows.find(w=>w.source.stage==='slice').status,'accepted');assertNoNewBrowserErrors(errorStart);
});

test('[V4-PANDA-P2] production ballot multi-seat locks, roller totals, reload and correction',async()=>{
 const marker='v4-panda-p2',errorStart=browserErrors.length,gameId=await navigateProduction(controlStateFixture(marker),marker);await enableFixtureHost(gameId);await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation()');
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json'),g=store.read(file),playerId=g.state.activePlayerId;
 g.state.phaseState[g.state.series+':G'+g.state.gym]={currentPhase:'battle-results',flowState:'victoryRoad'};g.state.interactionEvents=[];g.state.lingeringStatuses=[];g.state.battleRecords=[];
 for(const p of g.state.players)p.seriesPerformance=[{label:g.state.series,sagaPoints:5}];
 g.state.gymResults=[{id:'panda-result',key:g.state.series+':G'+g.state.gym,series:g.state.series,gym:g.state.gym,finalizedAt:'now',placements:g.state.players.map((p,i)=>({playerId:p.id,rank:p.id===playerId?3:i+1}))}];
 const L=require('../victory-road-ledger'),R=require('../victory-road-runtime'),draw=(pool,id)=>(pool.slice(0,pool.findIndex(p=>p.id===id)).reduce((n,p)=>n+p.weight,0)+.001)/pool.reduce((n,p)=>n+p.weight,0),values=[draw(R.gatePool(3),'roster'),.99];
 let r=L.start(g,{playerId,expectedVersion:g.version,requestId:'start'},{now:'now',random:()=>values.shift()});assert.equal(r.ok,true,r.reason);g.victoryRoad=r.ledger;const rollId=r.roll.id;r=L.select(g,{playerId,rollId,expectedVersion:g.version,requestId:'select'},{now:'now',eligibility:()=>true,random:()=>draw(R.slicePool('roster',3),'pandaemonium')});assert.equal(r.ok,true,r.reason);g.victoryRoad=r.ledger;g.victoryRoad.rolls[0].gateAcceptedAt='now';store.write(file,g);
 await evaluate('loadBackendState({renderAfter:false})');await evaluate('state.activePage="battlePhase";render();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-vr-command=accept-spin]")');await evaluate('document.querySelector("[data-vr-command=accept-spin]").click()');await waitUntil('!!document.querySelector("[data-pandaemonium-start]")');await evaluate('document.querySelector("[data-pandaemonium-start]").click()');await waitUntil('!!document.querySelector("[data-ballot-lock]")');
 const id=Object.keys(store.read(file).pandaemoniumBallots)[0],others=g.state.players.filter(p=>p.id!==playerId);
 for(const p of others){await evaluate('document.querySelector('+JSON.stringify('[data-ballot-seat="'+p.id+'"]')+').click()');await evaluate('(()=>{const input=document.querySelector("[data-ballot-points]");input.value="1";input.dispatchEvent(new Event("input",{bubbles:true}));})()');await evaluate('document.querySelector("[data-ballot-lock]").click()');await waitUntil('state.interactionEvents.find(e=>e.sourceType==="pandaemonium-ballot")?.payload.waitingPlayerIds.every(id=>id!=='+JSON.stringify(p.id)+')');await waitUntil('pandaemoniumFlights.size===0');}
 const before=store.read(file);assert.equal(before.pandaemoniumBallots[id].stage,'roller');
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');await evaluate('state.liveRefereeCollapsed=false;liveRefereeScreen="play";renderLiveRefereePanel()');await waitUntil('!!document.querySelector("[data-ballot-lock]")');await evaluate('document.querySelector('+JSON.stringify('[data-ballot-seat="'+playerId+'"]')+').click()');
 assert.equal(await evaluate('document.querySelector("#live-referee-panel")?.textContent.includes("Combined votes")||document.body.textContent.includes("Combined votes")'),true);
 const shot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,'../artifacts/'+marker+'.png'),Buffer.from(shot.data,'base64'));
 await evaluate('document.querySelector("[data-ballot-lock]").click()');await waitUntil('state.interactionEvents.find(e=>e.sourceType==="pandaemonium-ballot")?.payload.ballotStage==="resolved"');await waitUntil('pandaemoniumFlights.size===0');
 const saved=store.read(file);assert.equal(saved.pandaemoniumBallots[id].result.selected.length,1);assert.equal(saved.pandaemoniumBallots[id].result.selected[0].points,others.length);assert.equal(saved.state.interactionEvents.find(e=>e.id===id).status,'open');
 await evaluate('sendPandaemoniumCommand('+JSON.stringify({command:'undo-last',sessionId:id})+')');await waitUntil('state.interactionEvents.find(e=>e.sourceType==="pandaemonium-ballot")?.payload.ballotStage==="roller"');assert.equal(store.read(file).pandaemoniumBallots[id].stage,'roller');assertNoNewBrowserErrors(errorStart);
});

test('[V4-PANDA-P3] production Ban application, shared Unbans, acquisition and compound correction',async()=>{
 const marker='v4-panda-p3',errorStart=browserErrors.length,gameId=await navigateProduction(controlStateFixture(marker),marker);await enableFixtureHost(gameId);await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation()');
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json'),g=store.read(file),playerId=g.state.activePlayerId;
 g.state.phaseState[g.state.series+':G'+g.state.gym]={currentPhase:'battle-results',flowState:'victoryRoad'};g.state.interactionEvents=[];g.state.lingeringStatuses=[];g.state.battleRecords=[];
 for(const p of g.state.players)p.seriesPerformance=[{label:g.state.series,sagaPoints:5}];
 g.state.gymResults=[{id:'panda-result',key:g.state.series+':G'+g.state.gym,series:g.state.series,gym:g.state.gym,finalizedAt:'now',placements:g.state.players.map((p,i)=>({playerId:p.id,rank:p.id===playerId?3:i+1}))}];
 const L=require('../victory-road-ledger'),R=require('../victory-road-runtime'),draw=(pool,id)=>(pool.slice(0,pool.findIndex(p=>p.id===id)).reduce((n,p)=>n+p.weight,0)+.001)/pool.reduce((n,p)=>n+p.weight,0),values=[draw(R.gatePool(3),'roster'),.99];
 let r=L.start(g,{playerId,expectedVersion:g.version,requestId:'start'},{now:'now',random:()=>values.shift()});assert.equal(r.ok,true,r.reason);g.victoryRoad=r.ledger;const rollId=r.roll.id;r=L.select(g,{playerId,rollId,expectedVersion:g.version,requestId:'select'},{now:'now',eligibility:()=>true,random:()=>draw(R.slicePool('roster',3),'pandaemonium')});assert.equal(r.ok,true,r.reason);g.victoryRoad=r.ledger;g.victoryRoad.rolls[0].gateAcceptedAt='now';store.write(file,g);
 await evaluate('loadBackendState({renderAfter:false})');await evaluate('state.activePage="battlePhase";render();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-vr-command=accept-spin]")');await evaluate('document.querySelector("[data-vr-command=accept-spin]").click()');await waitUntil('!!document.querySelector("[data-pandaemonium-start]")');await evaluate('document.querySelector("[data-pandaemonium-start]").click()');await waitUntil('!!document.querySelector("[data-ballot-lock]")');
 const id=Object.keys(store.read(file).pandaemoniumBallots)[0],others=g.state.players.filter(p=>p.id!==playerId);
 for(const p of others){await evaluate('document.querySelector('+JSON.stringify('[data-ballot-seat="'+p.id+'"]')+').click()');await evaluate('(()=>{const input=document.querySelector("[data-ballot-points]");input.value="1";input.dispatchEvent(new Event("input",{bubbles:true}));})()');await evaluate('document.querySelector("[data-ballot-lock]").click()');await waitUntil('state.interactionEvents.find(e=>e.sourceType==="pandaemonium-ballot")?.payload.waitingPlayerIds.every(id=>id!=='+JSON.stringify(p.id)+')');await waitUntil('pandaemoniumFlights.size===0');}
 const before=store.read(file);assert.equal(before.pandaemoniumBallots[id].stage,'roller');
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');await evaluate('state.liveRefereeCollapsed=false;liveRefereeScreen="play";renderLiveRefereePanel()');await waitUntil('!!document.querySelector("[data-ballot-lock]")');await evaluate('document.querySelector('+JSON.stringify('[data-ballot-seat="'+playerId+'"]')+').click()');
 assert.equal(await evaluate('document.querySelector("#live-referee-panel")?.textContent.includes("Combined votes")||document.body.textContent.includes("Combined votes")'),true);
 const shot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,'../artifacts/'+marker+'.png'),Buffer.from(shot.data,'base64'));
 await evaluate('document.querySelector("[data-ballot-lock]").click()');await waitUntil('state.interactionEvents.find(e=>e.sourceType==="pandaemonium-ballot")?.payload.ballotStage==="resolved"');await waitUntil('pandaemoniumFlights.size===0');
 const saved=store.read(file);assert.equal(saved.pandaemoniumBallots[id].result.selected.length,1);assert.equal(saved.pandaemoniumBallots[id].result.selected[0].points,others.length);assert.equal(saved.state.interactionEvents.find(e=>e.id===id).status,'open');

 await waitUntil('!!document.querySelector("[data-panda-confirm]")');await evaluate('document.querySelector("[data-panda-confirm]").click()');await waitUntil('state.interactionEvents.find(e=>e.sourceType==="pandaemonium-ballot")?.payload.ballotStage==="unbans"');await waitUntil('pandaemoniumFlights.size===0');
 const unbanShot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,'../artifacts/v4-panda-p3-unbans.png'),Buffer.from(unbanShot.data,'base64'));
 const pool=store.read(file).pandaemoniumBallots[id].consequences.choices.pool,keys=pool.slice(0,Math.min(2,pool.length)).map(p=>p.speciesKey);
 for(const p of g.state.players){await waitUntil('!!document.querySelector("[data-ballot-seat]")');await evaluate('document.querySelector('+JSON.stringify('[data-ballot-seat="'+p.id+'"]')+').click()');for(const key of keys)await evaluate('document.querySelector('+JSON.stringify('[data-panda-species="'+key+'"]')+').click()');await evaluate('document.querySelector("[data-panda-confirm]").click()');await waitUntil('pandaemoniumFlights.size===0');await waitUntil('!state.interactionEvents.find(e=>e.sourceType==="pandaemonium-ballot")?.payload.waitingPlayerIds.includes('+JSON.stringify(p.id)+')||state.interactionEvents.find(e=>e.sourceType==="pandaemonium-ballot")?.payload.ballotStage==="acquisition"');}
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');await evaluate('state.liveRefereeCollapsed=false;liveRefereeScreen="play";renderLiveRefereePanel()');await waitUntil('!!document.querySelector("[data-panda-species]")');await evaluate('document.querySelector("[data-panda-species]").click()');await evaluate('document.querySelector("[data-panda-confirm]").click()');await waitUntil('state.interactionEvents.find(e=>e.sourceType==="pandaemonium-ballot")?.status==="resolved"');await waitUntil('pandaemoniumFlights.size===0');
 const completed=store.read(file),award=completed.pandaemoniumBallots[id].consequences.pokemonPatch.pokemon;assert.ok(completed.state.pokemonRecords.some(p=>p.id===award.id));assert.equal(completed.victoryRoad.rolls[0].rewardStatus,'completed');
 await evaluate('sendPandaemoniumCommand('+JSON.stringify({command:'undo-consequences',sessionId:id})+')');await waitUntil('state.interactionEvents.find(e=>e.sourceType==="pandaemonium-ballot")?.payload.ballotStage==="resolved"');await waitUntil('pandaemoniumFlights.size===0');assert.ok(!store.read(file).state.pokemonRecords.some(p=>p.id===award.id));assertNoNewBrowserErrors(errorStart);
});

test('[V4-PANDA-P4-CHAOS] production Ban application, shared Unbans, acquisition and compound correction',async()=>{
 const marker='v4-panda-p4-chaos',errorStart=browserErrors.length,gameId=await navigateProduction(controlStateFixture(marker),marker);await enableFixtureHost(gameId);await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation()');
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json'),g=store.read(file),playerId=g.state.activePlayerId;
 g.state.phaseState[g.state.series+':G'+g.state.gym]={currentPhase:'battle-results',flowState:'victoryRoad'};g.state.interactionEvents=[];g.state.lingeringStatuses=[];g.state.battleRecords=[];
 for(const p of g.state.players)p.seriesPerformance=[{label:g.state.series,sagaPoints:5}];
 g.state.gymResults=[{id:'panda-result',key:g.state.series+':G'+g.state.gym,series:g.state.series,gym:g.state.gym,finalizedAt:'now',placements:g.state.players.map((p,i)=>({playerId:p.id,rank:p.id===playerId?4:i+1}))}];
 const L=require('../victory-road-ledger'),R=require('../victory-road-runtime'),draw=(pool,id)=>(pool.slice(0,pool.findIndex(p=>p.id===id)).reduce((n,p)=>n+p.weight,0)+.001)/pool.reduce((n,p)=>n+p.weight,0),values=[draw(R.gatePool(4),'chaos'),.99];
 let r=L.start(g,{playerId,expectedVersion:g.version,requestId:'start'},{now:'now',random:()=>values.shift()});assert.equal(r.ok,true,r.reason);g.victoryRoad=r.ledger;const rollId=r.roll.id;r=L.select(g,{playerId,rollId,expectedVersion:g.version,requestId:'select'},{now:'now',eligibility:()=>true,random:()=>draw(R.slicePool('chaos',4),'pandaemonium')});assert.equal(r.ok,true,r.reason);g.victoryRoad=r.ledger;g.victoryRoad.rolls[0].gateAcceptedAt='now';store.write(file,g);
 await evaluate('loadBackendState({renderAfter:false})');await evaluate('state.activePage="battlePhase";render();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-vr-command=accept-spin]")');await evaluate('document.querySelector("[data-vr-command=accept-spin]").click()');await waitUntil('!!document.querySelector("[data-pandaemonium-start]")');await evaluate('document.querySelector("[data-pandaemonium-start]").click()');await waitUntil('!!document.querySelector("[data-ballot-lock]")');
 const id=Object.keys(store.read(file).pandaemoniumBallots)[0],others=g.state.players.filter(p=>p.id!==playerId);
 for(const p of others){await evaluate('document.querySelector('+JSON.stringify('[data-ballot-seat="'+p.id+'"]')+').click()');await evaluate('(()=>{const input=document.querySelector("[data-ballot-points]");input.value="1";input.dispatchEvent(new Event("input",{bubbles:true}));})()');await evaluate('document.querySelector("[data-ballot-lock]").click()');await waitUntil('state.interactionEvents.find(e=>e.sourceType==="pandaemonium-ballot")?.payload.waitingPlayerIds.every(id=>id!=='+JSON.stringify(p.id)+')');await waitUntil('pandaemoniumFlights.size===0');}
 const before=store.read(file);assert.equal(before.pandaemoniumBallots[id].stage,'roller');
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');await evaluate('state.liveRefereeCollapsed=false;liveRefereeScreen="play";renderLiveRefereePanel()');await waitUntil('!!document.querySelector("[data-ballot-lock]")');await evaluate('document.querySelector('+JSON.stringify('[data-ballot-seat="'+playerId+'"]')+').click()');
 assert.equal(await evaluate('document.querySelector("#live-referee-panel")?.textContent.includes("Combined votes")||document.body.textContent.includes("Combined votes")'),true);
 const shot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,'../artifacts/'+marker+'.png'),Buffer.from(shot.data,'base64'));
 await evaluate('document.querySelector("[data-ballot-lock]").click()');await waitUntil('state.interactionEvents.find(e=>e.sourceType==="pandaemonium-ballot")?.payload.ballotStage==="resolved"');await waitUntil('pandaemoniumFlights.size===0');
 const saved=store.read(file);assert.equal(saved.pandaemoniumBallots[id].result.selected.length,1);assert.equal(saved.pandaemoniumBallots[id].result.selected[0].points,others.length);assert.equal(saved.state.interactionEvents.find(e=>e.id===id).status,'open');

 await waitUntil('!!document.querySelector("[data-panda-confirm]")');await evaluate('document.querySelector("[data-panda-confirm]").click()');await waitUntil('state.interactionEvents.find(e=>e.sourceType==="pandaemonium-ballot")?.payload.ballotStage==="unbans"');await waitUntil('pandaemoniumFlights.size===0');
 const unbanShot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,'../artifacts/v4-panda-p4-chaos-unbans.png'),Buffer.from(unbanShot.data,'base64'));
 const pool=store.read(file).pandaemoniumBallots[id].consequences.choices.pool,keys=pool.slice(0,Math.min(2,pool.length)).map(p=>p.speciesKey);
 for(const p of g.state.players){await waitUntil('!!document.querySelector("[data-ballot-seat]")');await evaluate('document.querySelector('+JSON.stringify('[data-ballot-seat="'+p.id+'"]')+').click()');for(const key of keys)await evaluate('document.querySelector('+JSON.stringify('[data-panda-species="'+key+'"]')+').click()');await evaluate('document.querySelector("[data-panda-confirm]").click()');await waitUntil('pandaemoniumFlights.size===0');await waitUntil('!state.interactionEvents.find(e=>e.sourceType==="pandaemonium-ballot")?.payload.waitingPlayerIds.includes('+JSON.stringify(p.id)+')||state.interactionEvents.find(e=>e.sourceType==="pandaemonium-ballot")?.payload.ballotStage==="acquisition"');}
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');await evaluate('state.liveRefereeCollapsed=false;liveRefereeScreen="play";renderLiveRefereePanel()');await waitUntil('!!document.querySelector("[data-panda-species]")');await evaluate('document.querySelector("[data-panda-species]").click()');await evaluate('document.querySelector("[data-panda-confirm]").click()');await waitUntil('state.interactionEvents.find(e=>e.sourceType==="pandaemonium-ballot")?.status==="resolved"');await waitUntil('pandaemoniumFlights.size===0');
 const completed=store.read(file),award=completed.pandaemoniumBallots[id].consequences.pokemonPatch.pokemon;assert.ok(completed.state.pokemonRecords.some(p=>p.id===award.id));assert.equal(completed.victoryRoad.rolls[0].rewardStatus,'completed');
 await evaluate('state.activePage="battlePhase";render();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-pandaemonium-undo]")');await evaluate('document.querySelector("[data-pandaemonium-undo]").click()');await waitUntil('state.interactionEvents.find(e=>e.sourceType==="pandaemonium-ballot")?.payload.ballotStage==="resolved"');await waitUntil('pandaemoniumFlights.size===0');assert.ok(!store.read(file).state.pokemonRecords.some(p=>p.id===award.id));assertNoNewBrowserErrors(errorStart);
});

for(const slice of ['stabmons','alphabet-cup'])test('[V4-FORMAT-MOVES] '+slice+' claim, reload and host undo',async()=>{
 const marker='v4-format-'+slice,errorStart=browserErrors.length,gameId=await navigateProduction(controlStateFixture(marker),marker);await enableFixtureHost(gameId);await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation()');
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json'),g=store.read(file),playerId=g.state.activePlayerId;
 g.state.phaseState[g.state.series+':G'+g.state.gym]={currentPhase:'battle-results',flowState:'victoryRoad'};g.state.interactionEvents=[];g.state.lingeringStatuses=[];g.state.battleRecords=[];
 for(const p of g.state.players)p.seriesPerformance=[{label:g.state.series,sagaPoints:5}];
 g.state.gymResults=[{id:'panda-result',key:g.state.series+':G'+g.state.gym,series:g.state.series,gym:g.state.gym,finalizedAt:'now',placements:g.state.players.map((p,i)=>({playerId:p.id,rank:p.id===playerId?3:i+1}))}];
 const L=require('../victory-road-ledger'),R=require('../victory-road-runtime'),draw=(pool,id)=>(pool.slice(0,pool.findIndex(p=>p.id===id)).reduce((n,p)=>n+p.weight,0)+.001)/pool.reduce((n,p)=>n+p.weight,0),values=[draw(R.gatePool(3),'format'),.99];
 let r=L.start(g,{playerId,expectedVersion:g.version,requestId:'start'},{now:'now',random:()=>values.shift()});assert.equal(r.ok,true,r.reason);g.victoryRoad=r.ledger;const rollId=r.roll.id;r=L.select(g,{playerId,rollId,expectedVersion:g.version,requestId:'select'},{now:'now',eligibility:()=>true,random:()=>draw(R.slicePool('format',3),slice)});assert.equal(r.ok,true,r.reason);g.victoryRoad=r.ledger;g.victoryRoad.rolls[0].gateAcceptedAt='now';store.write(file,g);

 await evaluate('loadBackendState({renderAfter:false})');await evaluate('state.activePage="battlePhase";render();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-vr-command=accept-spin]")');await evaluate('document.querySelector("[data-vr-command=accept-spin]").click()');await waitUntil('!!document.querySelector("[data-format-confirm]")');await evaluate('document.querySelector("[data-format-confirm]").click()');await waitUntil('state.lingeringStatuses.some(s=>s.type==="victory-road-format")');
 const saved=store.read(file);assert.equal(saved.victoryRoad.rolls[0].rewardStatus,'completed');assert.equal(saved.state.lingeringStatuses.find(s=>s.type==='victory-road-format').format,slice);
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');await evaluate('state.activePage="battlePhase";render();document.querySelector("[data-vr-saved]").click()');await waitUntil('document.querySelector("[data-format-confirm]")?.textContent==="Undo reward"');
 await evaluate('document.querySelector("[data-format-confirm]").scrollIntoView({block:"center"})');
 await evaluate('ensurePokemonBuildDataLoaded({renderOnLoad:false})');await waitUntil('pokemonBuildDataReady()');
 const moveCheck=await evaluate('(()=>{const old=state.gym;try{state.gym=old+1;const player=state.players.find(p=>p.id==='+JSON.stringify(playerId)+'),pokemon={name:"Pikachu",id:"qa-moves",trainerId:player.id};return [0,2].map(index=>moveOptionsForPokemon(pokemon,player,{pokemonRecord:pokemon,partySlotIndex:index}).some(m=>m.name==='+JSON.stringify(slice==='stabmons'?'Thunder Cage':'Precipice Blades')+'));}finally{state.gym=old;}})()');assert.deepEqual(moveCheck,[true,false]);
 const shot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,'../artifacts/'+marker+'.png'),Buffer.from(shot.data,'base64'));
 await evaluate('document.querySelector("[data-format-confirm]").click()');await waitUntil('!state.lingeringStatuses.some(s=>s.type==="victory-road-format")');assert.equal(store.read(file).victoryRoad.rolls[0].rewardStatus,'pending');assertNoNewBrowserErrors(errorStart);
});

for(const slice of ['bluntmons','monotype','type-clause'])test('[V4-FORMAT-ORDINARY] '+slice+' production claim, personal response, reload and undo',async()=>{
 const marker='v4-format-'+slice,errorStart=browserErrors.length,gameId=await navigateProduction(controlStateFixture(marker),marker);await enableFixtureHost(gameId);await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation()');
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json'),g=store.read(file),playerId=g.state.activePlayerId;
 g.state.phaseState[g.state.series+':G'+g.state.gym]={currentPhase:'battle-results',flowState:'victoryRoad'};g.state.interactionEvents=[];g.state.lingeringStatuses=[];g.state.battleRecords=[];
 for(const p of g.state.players)p.seriesPerformance=[{label:g.state.series,sagaPoints:5}];
 g.state.gymResults=[{id:'panda-result',key:g.state.series+':G'+g.state.gym,series:g.state.series,gym:g.state.gym,finalizedAt:'now',placements:g.state.players.map((p,i)=>({playerId:p.id,rank:p.id===playerId?3:i+1}))}];
 const L=require('../victory-road-ledger'),R=require('../victory-road-runtime'),draw=(pool,id)=>(pool.slice(0,pool.findIndex(p=>p.id===id)).reduce((n,p)=>n+p.weight,0)+.001)/pool.reduce((n,p)=>n+p.weight,0),values=[draw(R.gatePool(3),'format'),.99];
 let r=L.start(g,{playerId,expectedVersion:g.version,requestId:'start'},{now:'now',random:()=>values.shift()});assert.equal(r.ok,true,r.reason);g.victoryRoad=r.ledger;const rollId=r.roll.id;r=L.select(g,{playerId,rollId,expectedVersion:g.version,requestId:'select'},{now:'now',eligibility:()=>true,random:()=>draw(R.slicePool('format',3),slice)});assert.equal(r.ok,true,r.reason);g.victoryRoad=r.ledger;g.victoryRoad.rolls[0].gateAcceptedAt='now';g.state.players.forEach(p=>p.inventory.push({id:'blunt-immunity:'+p.id,name:'Immunity',type:'TOKEN',tokenDefinitionId:'immunity'}));store.write(file,g);


 await evaluate('loadBackendState({renderAfter:false})');await evaluate('state.activePage="battlePhase";render();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-vr-command=accept-spin]")');await evaluate('document.querySelector("[data-vr-command=accept-spin]").click()');await waitUntil('!!document.querySelector("[data-bluntmons-confirm]")');
 await evaluate('document.querySelector("[data-bluntmons-confirm]").scrollIntoView({block:"center"})');const shot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,'../artifacts/'+marker+'.png'),Buffer.from(shot.data,'base64'));
 await evaluate('document.querySelector("[data-bluntmons-confirm]").click()');await waitUntil('state.interactionEvents.some(e=>e.sourceType==="victory-road-hostile")');await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');
 const protectedOwner=await evaluate("(async()=>{let protectedOwner='';for(let i=0;i<100;i++){const a=state.interactionEvents.find(e=>e.sourceType==='victory-road-hostile');if(a.status==='resolved')return protectedOwner;const s=currentInteractionPromptStep(a),p=currentInteractionPromptPriority(a,s,state);if(p.complete){scheduleRefereeCompletion();await new Promise(r=>setTimeout(r,50));continue;}const player=state.players.find(t=>t.id===p.currentPriorityPlayerId);if(!protectedOwner&&s.kind==='event'&&a.payload.targetPlayerIds.includes(player.id)){if(!liveRefereeTokenCanUseNow({name:'Immunity',metadata:tokenEffectMetadataByName('Immunity')},{pendingEvent:a,currentPromptStep:s},player))throw Error('Immunity unavailable');await sendRefereeCommand('respond',{activityId:a.id,promptId:s.id,playerId:player.id,inventoryRecordId:'blunt-immunity:'+player.id});protectedOwner=player.id;}else await sendRefereeCommand('pass',{activityId:a.id,promptId:s.id,playerId:player.id});}throw Error('Bluntmons did not finish');})()");assert.ok(protectedOwner);
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');const saved=store.read(file),statuses=saved.state.lingeringStatuses.filter(s=>s.format===slice);assert.equal(statuses.length,g.state.players.length-2);assert.ok(statuses.every(s=>s.targetPlayerId!==protectedOwner&&s.targetPlayerId!==playerId));assert.equal(saved.victoryRoad.rolls[0].rewardStatus,'completed');
 await evaluate('ensurePokemonBuildDataLoaded({renderOnLoad:false})');await waitUntil('pokemonBuildDataReady()');const affected=statuses[0].targetPlayerId;
 const moveCheck=await evaluate('(()=>{const old=state.gym;try{state.gym=old+1;const player=state.players.find(p=>p.id==='+JSON.stringify(affected)+'),pokemon={name:"Pikachu",id:"qa-moves",trainerId:player.id};return [0,1,2].map(index=>moveOptionsForPokemon(pokemon,player,{pokemonRecord:pokemon,partySlotIndex:index}).find(m=>m.name==="Thunderbolt")?.assignable!==false);}finally{state.gym=old;}})()');if(slice==='bluntmons')assert.deepEqual(moveCheck,[false,false,true]);
 const decision=saved.undoFoundation.decisions.at(-1),undone=await evaluate('fetch("/api/games/'+gameId+'/undo",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify('+JSON.stringify({command:'undo',decisionId:decision.id,requestId:'blunt-root-undo',expectedVersion:saved.version})+')}).then(async r=>({status:r.status,body:await r.json()}))');assert.equal(undone.status,200,JSON.stringify(undone.body));assert.equal(store.read(file).state.lingeringStatuses.filter(s=>s.format===slice).length,0);assertNoNewBrowserErrors(errorStart);
});

for(const slice of ['almost-any-ability'])test('[V4-FORMAT-AAA] '+slice+' claim, reload and host undo',async()=>{
 const marker='v4-format-'+slice,errorStart=browserErrors.length,gameId=await navigateProduction(controlStateFixture(marker),marker);await enableFixtureHost(gameId);await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation()');
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json'),g=store.read(file),playerId=g.state.activePlayerId;
 g.state.phaseState[g.state.series+':G'+g.state.gym]={currentPhase:'battle-results',flowState:'victoryRoad'};g.state.interactionEvents=[];g.state.lingeringStatuses=[];g.state.battleRecords=[];
 for(const p of g.state.players)p.seriesPerformance=[{label:g.state.series,sagaPoints:5}];
 g.state.gymResults=[{id:'panda-result',key:g.state.series+':G'+g.state.gym,series:g.state.series,gym:g.state.gym,finalizedAt:'now',placements:g.state.players.map((p,i)=>({playerId:p.id,rank:p.id===playerId?3:i+1}))}];
 const L=require('../victory-road-ledger'),R=require('../victory-road-runtime'),draw=(pool,id)=>(pool.slice(0,pool.findIndex(p=>p.id===id)).reduce((n,p)=>n+p.weight,0)+.001)/pool.reduce((n,p)=>n+p.weight,0),values=[draw(R.gatePool(3),'format'),.99];
 let r=L.start(g,{playerId,expectedVersion:g.version,requestId:'start'},{now:'now',random:()=>values.shift()});assert.equal(r.ok,true,r.reason);g.victoryRoad=r.ledger;const rollId=r.roll.id;r=L.select(g,{playerId,rollId,expectedVersion:g.version,requestId:'select'},{now:'now',eligibility:()=>true,random:()=>draw(R.slicePool('format',3),slice)});assert.equal(r.ok,true,r.reason);g.victoryRoad=r.ledger;g.victoryRoad.rolls[0].gateAcceptedAt='now';store.write(file,g);

 await evaluate('loadBackendState({renderAfter:false})');await evaluate('state.activePage="battlePhase";render();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-vr-command=accept-spin]")');await evaluate('document.querySelector("[data-vr-command=accept-spin]").click()');await waitUntil('!!document.querySelector("[data-format-confirm]")');await evaluate('document.querySelector("[data-format-confirm]").click()');await waitUntil('state.lingeringStatuses.some(s=>s.type==="victory-road-format")');
 const saved=store.read(file);assert.equal(saved.victoryRoad.rolls[0].rewardStatus,'completed');assert.equal(saved.state.lingeringStatuses.find(s=>s.type==='victory-road-format').format,slice);
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');await evaluate('state.activePage="battlePhase";render();document.querySelector("[data-vr-saved]").click()');await waitUntil('document.querySelector("[data-format-confirm]")?.textContent==="Undo reward"');
 await evaluate('document.querySelector("[data-format-confirm]").scrollIntoView({block:"center"})');
 await evaluate('ensurePokemonBuildDataLoaded({renderOnLoad:false})');await waitUntil('pokemonBuildDataReady()');
 const moveCheck=await evaluate('(()=>{const old=state.gym;try{state.gym=old+1;const player=state.players.find(p=>p.id==='+JSON.stringify(playerId)+'),pokemon={name:"Pikachu",id:"qa-moves",trainerId:player.id};return [0,2].map(index=>teambuilderAbilityCatalogOptions(pokemon,pokemon,index).some(m=>m.available&&m.name==='+JSON.stringify('Intimidate')+'));}finally{state.gym=old;}})()');assert.deepEqual(moveCheck,[true,false]);
 const shot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,'../artifacts/'+marker+'.png'),Buffer.from(shot.data,'base64'));
 await evaluate('document.querySelector("[data-format-confirm]").click()');await waitUntil('!state.lingeringStatuses.some(s=>s.type==="victory-road-format")');assert.equal(store.read(file).victoryRoad.rolls[0].rewardStatus,'pending');assertNoNewBrowserErrors(errorStart);
});

for(const slice of ['inheritance'])test('[V4-FORMAT-INHERITANCE] '+slice+' claim, reload and host undo',async()=>{
 const marker='v4-format-'+slice,errorStart=browserErrors.length,gameId=await navigateProduction(controlStateFixture(marker),marker);await enableFixtureHost(gameId);await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation()');
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json'),g=store.read(file),playerId=g.state.activePlayerId;
 g.state.phaseState[g.state.series+':G'+g.state.gym]={currentPhase:'battle-results',flowState:'victoryRoad'};g.state.interactionEvents=[];g.state.lingeringStatuses=[];g.state.battleRecords=[];
 for(const p of g.state.players)p.seriesPerformance=[{label:g.state.series,sagaPoints:5}];
 g.state.gymResults=[{id:'panda-result',key:g.state.series+':G'+g.state.gym,series:g.state.series,gym:g.state.gym,finalizedAt:'now',placements:g.state.players.map((p,i)=>({playerId:p.id,rank:p.id===playerId?3:i+1}))}];
 const L=require('../victory-road-ledger'),R=require('../victory-road-runtime'),draw=(pool,id)=>(pool.slice(0,pool.findIndex(p=>p.id===id)).reduce((n,p)=>n+p.weight,0)+.001)/pool.reduce((n,p)=>n+p.weight,0),values=[draw(R.gatePool(3),'format'),.99];
 let r=L.start(g,{playerId,expectedVersion:g.version,requestId:'start'},{now:'now',random:()=>values.shift()});assert.equal(r.ok,true,r.reason);g.victoryRoad=r.ledger;const rollId=r.roll.id;r=L.select(g,{playerId,rollId,expectedVersion:g.version,requestId:'select'},{now:'now',eligibility:()=>true,random:()=>draw(R.slicePool('format',3),slice)});assert.equal(r.ok,true,r.reason);g.victoryRoad=r.ledger;g.victoryRoad.rolls[0].gateAcceptedAt='now';store.write(file,g);

 await evaluate('loadBackendState({renderAfter:false})');await evaluate('state.activePage="battlePhase";render();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-vr-command=accept-spin]")');await evaluate('document.querySelector("[data-vr-command=accept-spin]").click()');await waitUntil('!!document.querySelector("[data-format-confirm]")');await evaluate('document.querySelector("[data-format-confirm]").click()');await waitUntil('state.lingeringStatuses.some(s=>s.type==="victory-road-format")');
 const saved=store.read(file);assert.equal(saved.victoryRoad.rolls[0].rewardStatus,'completed');assert.equal(saved.state.lingeringStatuses.find(s=>s.type==='victory-road-format').format,slice);
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');await evaluate('state.activePage="battlePhase";render();document.querySelector("[data-vr-saved]").click()');await waitUntil('document.querySelector("[data-format-confirm]")?.textContent==="Undo reward"');
 await evaluate('document.querySelector("[data-format-confirm]").scrollIntoView({block:"center"})');
 await evaluate('ensurePokemonBuildDataLoaded({renderOnLoad:false})');await waitUntil('pokemonBuildDataReady()');
 const moveCheck=await evaluate('(()=>{const old=state.gym;try{state.gym=old+1;const player=state.players.find(p=>p.id==='+JSON.stringify(playerId)+'),pokemon={name:"Pikachu",id:"qa-moves",trainerId:player.id};state.pokemonRecords.push({id:"qa-donor",name:"Gastly",trainerId:player.id,status:"Active",rosterType:"Active"});return [0,2].map(index=>teambuilderAbilityCatalogOptions(pokemon,pokemon,index,"qa-donor").some(m=>m.available&&m.name==='+JSON.stringify('Levitate')+'));}finally{state.gym=old;state.pokemonRecords=state.pokemonRecords.filter(p=>p.id!=="qa-donor");}})()');assert.deepEqual(moveCheck,[true,false]);
 const shot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,'../artifacts/'+marker+'.png'),Buffer.from(shot.data,'base64'));
 await evaluate('document.querySelector("[data-format-confirm]").click()');await waitUntil('!state.lingeringStatuses.some(s=>s.type==="victory-road-format")');assert.equal(store.read(file).victoryRoad.rolls[0].rewardStatus,'pending');assertNoNewBrowserErrors(errorStart);
 // Advance this isolated accepted-source fixture to its covered Gym for real editor interaction.
 const editor=structuredClone(saved);editor.version=store.read(file).version+1;editor.state.gym+=1;const key=editor.state.series+':G'+editor.state.gym;editor.state.phaseState[key]={currentPhase:'battle',battlePhase:{substep:'teamPreparation'}};editor.state.players.find(p=>p.id===playerId).badgePoints=100;editor.state.players.find(p=>p.id===playerId).siteUserId=editor.members.find(m=>m.role==='owner').userId;
 editor.state.pokemonRecords=[...editor.state.pokemonRecords,...['Pikachu','Gastly','Charmander'].map((name,i)=>({id:'format-editor-'+i,name,trainerId:playerId,status:'Active',rosterType:'Active'}))];const draft={id:'format-editor',playerId,series:editor.state.series,gym:editor.state.gym,slots:editor.state.pokemonRecords.filter(p=>p.id.startsWith('format-editor-')).map(p=>({pokemonRecordId:p.id,moves:[],assignedBadgePoints:9}))};editor.state.teambuilder={activeBuildByPlayerId:{[playerId]:draft.id},buildsByPlayerId:{[playerId]:[draft]}};store.write(file,editor);
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');await evaluate('state.activePlayerId='+JSON.stringify(playerId)+';state.activePage="playerHub";state.activeView="teambuilder";setSelectedTeamBuildSlotIndex(0);render();document.querySelector("[data-game-ribbon=teambuilder]").click();renderTeambuilder(activePlayer())');await evaluate('ensurePokemonBuildDataLoaded({renderOnLoad:false})');await waitUntil('pokemonBuildDataReady()');await evaluate('render()');assert.ok(await evaluate('!!document.querySelector("[data-format-donor=format-editor-1]")'),JSON.stringify(await evaluate('({player:activePlayer().id,gym:state.gym,view:state.activeView,build:activeTeamBuildDraftForPlayer(activePlayer().id),statuses:state.lingeringStatuses,access:privatePrepAccessForPlayer(activePlayer(),"teambuilder")})')));
 await evaluate('document.querySelector("[data-format-donor=format-editor-1]").closest("details").open=true;document.querySelector("[data-format-donor=format-editor-1]").click()');await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation()');
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');assert.equal(await evaluate('activeTeamBuildDraftForPlayer('+JSON.stringify(playerId)+').slots[0].inheritanceDonorId'),'format-editor-1');
 await evaluate('state.activePlayerId='+JSON.stringify(playerId)+';state.activePage="playerHub";state.activeView="teambuilder";setSelectedTeamBuildSlotIndex(0);render();document.querySelector("[data-game-ribbon=teambuilder]").click();renderTeambuilder(activePlayer())');await evaluate('ensurePokemonBuildDataLoaded({renderOnLoad:false})');await waitUntil('pokemonBuildDataReady()');await evaluate('renderTeambuilder(activePlayer())');await evaluate('document.querySelector("[data-format-donor=format-editor-1]").closest("details").open=true;document.querySelector("[data-format-donor=format-editor-1]").scrollIntoView({block:"center"})');const pickerShot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,'../artifacts/v4-format-inheritance-picker.png'),Buffer.from(pickerShot.data,'base64'));
 assert.equal(store.read(file).state.pokemonRecords.find(p=>p.id==='format-editor-1').status,'Active');assertNoNewBrowserErrors(errorStart);

});

test('[V4-FORMAT-COLLECTION] same-Gym replacement collection, reload and host undo through Live Referee',async()=>{
 const marker='v4-format-collection',errorStart=browserErrors.length,gameId=await navigateProduction(controlStateFixture(marker),marker);await enableFixtureHost(gameId);await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation()');
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json'),g=store.read(file),ids=g.state.players.map(p=>p.id);
 const prepared=JSON.parse(JSON.stringify(require('./format-collection-test-fixture').accepted('stabmons'),(k,v)=>typeof v==='string'&&['a','b','c'].includes(v)?ids[['a','b','c'].indexOf(v)]:v));
 for(const key of ['victoryRoad','formatReplacementLedger','postRollWindows','activity'])g[key]=prepared[key];
 Object.assign(g.state,{series:'Kanto',gym:2,interactionEvents:prepared.state.interactionEvents,lingeringStatuses:prepared.state.lingeringStatuses,delayedEffects:prepared.state.delayedEffects,liveTable:prepared.state.liveTable,battleTeams:{}});
 g.state.phaseState={'Kanto:G2':{currentPhase:'battle',battlePhase:{substep:'teamPreparation',revisionWindows:[],revisionOperations:[]}}};store.write(file,g);
 await evaluate('loadBackendState({renderAfter:false})');await evaluate('state.liveRefereeCollapsed=false;liveRefereeScreen="play";renderLiveRefereePanel()');
 await waitUntil('!!document.querySelector("[data-format-replacement-command=collect-format]")');
 assert.equal(await evaluate('document.querySelector(".live-referee-context-progress").textContent.includes("Choice")'),true);
 const shot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,'../artifacts/v4-format-collection.png'),Buffer.from(shot.data,'base64'));
 await evaluate('document.querySelector("[data-format-replacement-command=collect-format]").click()');await waitUntil('state.lingeringStatuses.some(s=>s.sourceType==="format-replacement")');
 let saved=store.read(file);assert.equal(saved.formatReplacementLedger.records[0].status,'completed');assert.equal(saved.state.lingeringStatuses.find(s=>s.sourceType==='format-replacement').payload.coveredGym,2);
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');await evaluate('state.liveRefereeCollapsed=false;liveRefereeSetScreen("format-replacement")');await waitUntil('!!document.querySelector("[data-format-replacement-command=undo-format-collection]")');
 await evaluate('document.querySelector("[data-format-replacement-command=undo-format-collection]").click()');await waitUntil('!state.lingeringStatuses.some(s=>s.sourceType==="format-replacement")');saved=store.read(file);assert.equal(saved.formatReplacementLedger.records[0].status,'accepted');assertNoNewBrowserErrors(errorStart);
});

test('[V4-FORMAT-HOSTILE] replacement collection opens responses, resolves, reloads and reverses through production',async()=>{
 const marker='v4-format-hostile',errorStart=browserErrors.length,gameId=await navigateProduction(controlStateFixture(marker),marker);await enableFixtureHost(gameId);await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation()');
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json'),g=store.read(file),ids=g.state.players.map(p=>p.id);
 const prepared=JSON.parse(JSON.stringify(require('./format-collection-test-fixture').accepted('bluntmons'),(k,v)=>typeof v==='string'&&['a','b','c'].includes(v)?ids[['a','b','c'].indexOf(v)]:v));
 for(const key of ['victoryRoad','formatReplacementLedger','postRollWindows','activity'])g[key]=prepared[key];
 Object.assign(g.state,{gymResults:prepared.state.gymResults,series:'Kanto',gym:2,interactionEvents:prepared.state.interactionEvents,lingeringStatuses:prepared.state.lingeringStatuses,delayedEffects:prepared.state.delayedEffects,liveTable:prepared.state.liveTable,battleTeams:{}});
 g.state.phaseState={'Kanto:G2':{currentPhase:'battle',battlePhase:{substep:'teamPreparation',revisionWindows:[],revisionOperations:[]}}};
 for(const p of g.state.players)p.inventory.push({id:'format-immunity:'+p.id,name:'Immunity',type:'TOKEN',tokenDefinitionId:'immunity'});
 store.write(file,g);
 await evaluate('loadBackendState({renderAfter:false})');await evaluate('state.liveRefereeCollapsed=false;liveRefereeSetScreen("play")');await waitUntil('!!document.querySelector("[data-format-replacement-command=collect-format]")');
 await evaluate('document.querySelector("[data-format-replacement-command=collect-format]").click()');await waitUntil('state.interactionEvents.some(e=>e.sourceType==="victory-road-hostile")');
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');
 const protectedOwner=await evaluate("(async()=>{let protectedOwner='';for(let i=0;i<100;i++){const a=state.interactionEvents.find(e=>e.sourceType==='victory-road-hostile');if(a.status==='resolved')return protectedOwner;const s=currentInteractionPromptStep(a),p=currentInteractionPromptPriority(a,s,state);if(p.complete){scheduleRefereeCompletion();await new Promise(r=>setTimeout(r,50));continue;}const player=state.players.find(t=>t.id===p.currentPriorityPlayerId);if(!protectedOwner&&s.kind==='event'&&a.payload.targetPlayerIds.includes(player.id)){if(!liveRefereeTokenCanUseNow({name:'Immunity',metadata:tokenEffectMetadataByName('Immunity')},{pendingEvent:a,currentPromptStep:s},player))throw Error('Immunity unavailable');await sendRefereeCommand('respond',{activityId:a.id,promptId:s.id,playerId:player.id,inventoryRecordId:'format-immunity:'+player.id});protectedOwner=player.id;}else await sendRefereeCommand('pass',{activityId:a.id,promptId:s.id,playerId:player.id});}throw Error('Format did not finish');})()");assert.ok(protectedOwner);
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');const saved=store.read(file),statuses=saved.state.lingeringStatuses.filter(s=>s.sourceType==='format-replacement');
 assert.equal(statuses.length,g.state.players.length-2);assert.ok(statuses.every(s=>s.targetPlayerId!==protectedOwner&&s.payload.coveredGym===2));assert.deepEqual(saved.victoryRoad,g.victoryRoad);assert.equal(saved.formatReplacementLedger.records[0].status,'completed');
 const decision=saved.undoFoundation.decisions.at(-1);const undone=await evaluate('fetch("/api/games/'+gameId+'/undo",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify('+JSON.stringify({command:'undo',decisionId:decision.id,requestId:'format-root-undo',expectedVersion:saved.version})+')}).then(async r=>({status:r.status,body:await r.json()}))');
 assert.equal(undone.status,200,JSON.stringify(undone.body));assert.equal(store.read(file).formatReplacementLedger.records[0].status,'responding');assertNoNewBrowserErrors(errorStart);
});

test('[V4-FORMAT-STRUCTURAL] private joint Party choices and Free Agent through the production Referee',async()=>{
 const marker='v4-format-structural',errorStart=browserErrors.length,gameId=await navigateProduction(controlStateFixture(marker),marker);await enableFixtureHost(gameId);await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation()');
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json'),g=store.read(file),ids=g.state.players.slice(0,3).map(p=>p.id),names=['a','b','c'];
 const raw=require('./format-team-test-fixture').fixture();let prepared=require('../player-team-commands').execute(raw,'a',require('./format-team-test-fixture').command(raw,'a'),'2026-11-30T20:00:00Z');assert.equal(prepared.ok,true,prepared.error);
 // Map object keys as well as identity values, retaining real accounts and demo control.
 const map=value=>Array.isArray(value)?value.map(map):value&&typeof value==='object'?Object.fromEntries(Object.entries(value).map(([k,v])=>[names.includes(k)?ids[names.indexOf(k)]:k,map(v)])):typeof value==='string'&&names.includes(value)?ids[names.indexOf(value)]:value;
 prepared=map(prepared.game);g.state.players=g.state.players.slice(0,3).map(p=>({...p,badgePoints:100}));
 for(const field of ['series','gym','pokemonRecords','lingeringStatuses','interactionEvents','phaseState','teambuilder','battleTeams'])g.state[field]=prepared.state[field];require('../team-rule-context').syncOwnershipLists(g.state);g.serverLockedTeams=prepared.serverLockedTeams;g.state.liveTable={...g.state.liveTable,currentPendingEventId:''};store.write(file,g);
 await evaluate('loadBackendState({renderAfter:false})');await evaluate('requestServerTeamPreview()');await waitUntil('state.interactionEvents.some(e=>e.sourceType==="format-team-choice")');await evaluate('state.liveRefereeCollapsed=false;liveRefereeSetScreen("play")');
 await waitUntil('document.querySelectorAll("[data-format-pokemon]").length===8');
 await evaluate('(()=>{for(let i=0;i<6;i++)document.querySelectorAll("[data-format-pokemon]")[i].click();})()');await evaluate('document.querySelector("[data-format-team-command=format-party]").click()');await waitUntil('state.phaseState["Kanto:G2"].battlePhase.formatSelectionPhase==="selection" && !document.querySelector("[data-format-pokemon]")');
 let saved=store.read(file);assert.equal(saved.formatTeamLedger['Kanto:G2'].choices[ids[0]].selected.length,6);assert.equal(saved.state.battleTeams['Kanto:G2'][ids[0]].selected.length,8);
 for(const id of ids.slice(1)){await evaluate('liveRefereeQaSeat='+JSON.stringify(id)+';renderLiveRefereePanel()');await evaluate('liveRefereeSetScreen("play")');
 // Demo seat selection uses the same controlled-player selector as the panel.
 await evaluate('liveRefereeQaSeat='+JSON.stringify(id)+';renderLiveRefereePanel()');
 await waitUntil('!!document.querySelector("[data-format-team-command=format-party][data-format-player=\\"'+id+'\\"]")');await evaluate('document.querySelector("[data-format-team-command=format-party][data-format-player=\\"'+id+'\\"]").click()');await waitUntil('!document.querySelector("[data-format-team-command=format-party][data-format-player=\\"'+id+'\\"]")');}
 saved=store.read(file);assert.equal(saved.formatTeamLedger['Kanto:G2'].stage,'free-agent');assert.ok(ids.every(id=>saved.state.battleTeams['Kanto:G2'][id].selected.length===6));
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');await evaluate('state.liveRefereeCollapsed=false;liveRefereeQaSeat="";liveRefereeSetScreen("play")');await waitUntil('!!document.querySelector("[data-format-team-command=format-keep-party]")');
 const shot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,'../artifacts/v4-format-structural.png'),Buffer.from(shot.data,'base64'));
 await evaluate('document.querySelector("[data-format-editor]").click()');await evaluate('ensurePokemonBuildDataLoaded({renderOnLoad:false})');await waitUntil('pokemonBuildDataReady()');await evaluate('render()');
 await waitUntil('!!document.querySelector("[data-teambuilder-select-slot=\\"5\\"]")');await evaluate('document.querySelector("[data-teambuilder-select-slot=\\"5\\"]").click()');
 await waitUntil('!!document.querySelector("[data-teambuilder-roster-pokemon=b6]")');await evaluate('document.querySelector("[data-teambuilder-roster-pokemon=b6]").click()');
 await evaluate('state.liveRefereeCollapsed=false;renderLiveRefereePanel()');await waitUntil('!!document.querySelector("[data-format-team-command=format-free-agent]")');await evaluate('document.querySelector("[data-format-team-command=format-free-agent]").click()');await waitUntil('state.phaseState["Kanto:G2"].battlePhase.formatSelectionPhase==="completed"');assert.equal(store.read(file).battlePreparationReceipts[0].broughtPokemonByPlayer.length,3);assert.ok(store.read(file).battlePreparationReceipts[0].broughtPokemonByPlayer.find(p=>p.playerId===ids[1]).pokemonIds.includes('b6'));assertNoNewBrowserErrors(errorStart);
});

test('[V4-FORMAT-SPIN] replacement draw, paid Reroll, confirmation and collection through production',async()=>{
 const marker='v4-format-spin',errorStart=browserErrors.length,gameId=await navigateProduction(controlStateFixture(marker),marker);await enableFixtureHost(gameId);await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation()');
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json'),g=store.read(file),ids=g.state.players.map(p=>p.id),f=require('./format-replacement-test-fixture'),raw=f.fixture();let prepared=require('../format-replacement-commands').execute(raw,'a',f.command(raw),'2026-11-30T20:00:00Z');assert.equal(prepared.ok,true,prepared.reason);
 prepared=JSON.parse(JSON.stringify(prepared.game,(k,v)=>typeof v==='string'&&['a','b','c'].includes(v)?ids[['a','b','c'].indexOf(v)]:v));for(const k of ['victoryRoad','formatReplacementLedger','activity'])g[k]=prepared[k];
 Object.assign(g.state,{series:'Kanto',gym:2,pokemonRecords:[],interactionEvents:prepared.state.interactionEvents,lingeringStatuses:prepared.state.lingeringStatuses,delayedEffects:prepared.state.delayedEffects,liveTable:prepared.state.liveTable,gymResults:prepared.state.gymResults,battleTeams:{},phaseState:{'Kanto:G2':{currentPhase:'battle',battlePhase:{substep:'teamPreparation'}}}});require('../team-rule-context').syncOwnershipLists(g.state);
 g.state.players[0].inventory.push({id:'spin-reroll',name:'Reroll',type:'TOKEN',tokenDefinitionId:'reroll-token'});store.write(file,g);
 await evaluate('loadBackendState({renderAfter:false})');await evaluate('state.liveRefereeCollapsed=false;liveRefereeQaSeat="";liveRefereeSetScreen("play")');await waitUntil('!!document.querySelector("[data-format-replacement-command=draw-format-spin]")');await evaluate('document.querySelector("[data-format-replacement-command=draw-format-spin]").click()');await waitUntil('!!document.querySelector("[data-format-replacement-command=reroll-format-spin]")');await evaluate('document.querySelector("[data-format-replacement-command=reroll-format-spin]").click()');await waitUntil('state.interactionEvents.some(e=>e.payload?.tokenId==="reroll-token"&&e.status==="open")');
 await evaluate("(async()=>{for(let i=0;i<100;i++){const a=state.interactionEvents.find(e=>e.payload?.tokenId==='reroll-token');if(a.status==='resolved')return;const s=currentInteractionPromptStep(a),p=currentInteractionPromptPriority(a,s,state);if(p.complete){scheduleRefereeCompletion();await new Promise(r=>setTimeout(r,50));continue;}await sendRefereeCommand('pass',{activityId:a.id,promptId:s.id,playerId:p.currentPriorityPlayerId});}throw Error('Reroll did not resolve');})()");
 await reloadProduction(marker);await evaluate('loadBackendState({renderAfter:false})');await evaluate('state.liveRefereeCollapsed=false;liveRefereeSetScreen("format-replacement")');await waitUntil('!!document.querySelector("[data-format-replacement-command=accept-format-spin]")');assert.equal(store.read(file).formatReplacementLedger.records[0].draws.length,2);assert.equal(store.read(file).state.players[0].inventory.some(t=>t.id==='spin-reroll'),false);
 await evaluate('document.querySelector("[data-format-replacement-command=accept-format-spin]").click()');await waitUntil('!!document.querySelector("[data-format-replacement-command=collect-format]")');await evaluate('document.querySelector("[data-format-replacement-command=collect-format]").click()');await waitUntil('!document.querySelector("[data-format-replacement-command=collect-format]")');
 if(store.read(file).formatReplacementLedger.records[0].status==='responding')await evaluate("(async()=>{for(let i=0;i<100;i++){const a=state.interactionEvents.find(e=>e.sourceType==='victory-road-hostile');if(a.status==='resolved')return;const s=currentInteractionPromptStep(a),p=currentInteractionPromptPriority(a,s,state);if(p.complete){scheduleRefereeCompletion();await new Promise(r=>setTimeout(r,50));continue;}await sendRefereeCommand('pass',{activityId:a.id,promptId:s.id,playerId:p.currentPriorityPlayerId});}throw Error('Format did not resolve');})()");
 assert.equal(store.read(file).formatReplacementLedger.records[0].status,'completed');assert.deepEqual(store.read(file).victoryRoad,g.victoryRoad);assertNoNewBrowserErrors(errorStart);
});

for(const mode of ['cash','reward','draft'])test('[V4-RISK-1] '+mode+' production choices, reload and undo',async()=>{
 const marker='v4-risk-'+mode,errorStart=browserErrors.length,gameId=await navigateProduction(controlStateFixture(marker),marker);await enableFixtureHost(gameId);await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation()');
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json'),g=store.read(file),playerId=g.state.activePlayerId;
 g.state.phaseState[g.state.series+':G'+g.state.gym]={currentPhase:'battle-results',flowState:'victoryRoad'};g.state.interactionEvents=[];g.state.lingeringStatuses=[];
 g.state.gymResults=[{id:'risk-result',key:g.state.series+':G'+g.state.gym,finalizedAt:'now',placements:g.state.players.map((p,i)=>({playerId:p.id,rank:p.id===playerId?3:i+1}))}];
 g.state.pokemonRecords.push({id:'risk-recipient',name:'Abra',trainerId:playerId,status:'Active',rosterType:'Active',effectBuffs:[]});require('../team-rule-context').syncOwnershipLists(g.state,playerId);
 const L=require('../victory-road-ledger'),R=require('../victory-road-runtime'),pool=R.gatePool(3),index=pool.findIndex(p=>p.id==='risk'),draws=[(pool.slice(0,index).reduce((n,p)=>n+p.weight,0)+.01)/pool.reduce((n,p)=>n+p.weight,0),.99];
 let r=L.start(g,{playerId,expectedVersion:g.version,requestId:'risk-start'},{now:'now',random:()=>draws.shift()});assert.equal(r.ok,true,r.reason);g.victoryRoad=r.ledger;
 r=L.select(g,{playerId,rollId:r.roll.id,expectedVersion:g.version,requestId:'risk-select'},{now:'now',eligibility:()=>true,random:()=>0});assert.equal(r.ok,true,r.reason);g.victoryRoad=r.ledger;const rollId=r.roll.id;assert.equal(r.roll.sliceId,'blood-price');g.victoryRoad.rolls[0].gateAcceptedAt='now';
 r=require('../victory-road-roll-commands').execute(g,g.state.players.find(p=>p.id===playerId).siteUserId||g.members.find(m=>m.role==='owner').userId,{command:'accept-spin',playerId,rollId,spinStage:'slice',requestId:'risk-accept',expectedVersion:g.version},'now');assert.equal(r.ok,true,r.reason);store.write(file,r.game);const balance=r.game.state.players.find(p=>p.id===playerId).balance;
 await evaluate('loadBackendState({renderAfter:false})');await evaluate('state.activePage="battlePhase";render();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-risk-mode]")');
 await evaluate('document.querySelector('+JSON.stringify('[data-risk-mode="'+mode+'"]')+').click()');
 if(mode==='reward'){await waitUntil('!!document.querySelector("[data-risk-pokemon]")');await evaluate('document.querySelector("[data-risk-pokemon]").click();document.querySelector("[data-risk-pokemon]").click();document.querySelector("[data-risk-trait]").click()');}
 if(mode==='reward'){await evaluate('document.querySelector("[data-risk-confirm]").scrollIntoView({block:"center"})');const shot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,'../artifacts/v4-risk-blood-price-choices.png'),Buffer.from(shot.data,'base64'));}
 if(mode==='draft'){await waitUntil('!!document.querySelector("[data-vr-command=accept-spin][data-spin-stage=token-draft]")');await evaluate('document.querySelector("[data-vr-command=accept-spin][data-spin-stage=token-draft]").click()');await waitUntil('!!document.querySelector("[data-vr-draft-choice]:not(:disabled)")');await evaluate('document.querySelector("[data-vr-draft-choice]").click();document.querySelector("[data-vr-draft-claim]").click()');}
 else {await waitUntil('!!document.querySelector("[data-risk-confirm]:not(:disabled)")');await evaluate('document.querySelector("[data-risk-confirm]").click()');}
 await waitUntil(mode==='draft'?'!!document.querySelector("[data-vr-command=undo-reward]")':'!!document.querySelector("[data-risk-undo]")');
 const awarded=store.read(file),grant=awarded.victoryRoad.grants[0];assert.equal(awarded.victoryRoad.rolls[0].rewardStatus,'completed');
 if(mode==='cash')assert.equal(awarded.state.players.find(p=>p.id===playerId).balance,balance+6000);
 if(mode==='draft')assert.equal(grant.items.length,1);
 if(mode==='reward'){assert.equal(awarded.state.pokemonRecords.find(p=>p.id===grant.choices[0].donorId).unrecoverable,true);assert.equal(await evaluate('pokemonCenterRestorationEligible(state.pokemonRecords.find(p=>p.id==='+JSON.stringify(grant.choices[0].donorId)+'),'+JSON.stringify(playerId)+')'),false);}
 await reloadProduction(marker);await evaluate('renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');await waitUntil(mode==='draft'?'!!document.querySelector("[data-vr-command=undo-reward]")':'!!document.querySelector("[data-risk-undo]")');
 if(mode==='reward'){const shot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,'../artifacts/v4-risk-blood-price.png'),Buffer.from(shot.data,'base64'));}
 await evaluate(mode==='draft'?'document.querySelector("[data-vr-command=undo-reward]").click()':'document.querySelector("[data-risk-undo]").click()');await waitUntil(mode==='draft'?'!!document.querySelector("[data-vr-draft-claim]")':'!!document.querySelector("[data-risk-confirm]")');
 const undone=store.read(file);assert.equal(undone.victoryRoad.rolls[0].rewardStatus,'pending');assert.equal(undone.victoryRoad.rolls[0].riskMode,mode);assertNoNewBrowserErrors(errorStart);
});

test('[CLASS-OWNER-UI] Family Archive selection, filtering and fixed confirmation; TM grid scrolls',async()=>{
 const marker='class-owner-ui';await navigateProduction(controlStateFixture(marker),marker);
 const options=require('../class-acquisition-tm').options('sound-normal-electric-tm');
 await evaluate(`window.ownerChoiceQaOriginal={archive:classArchiveReadModel,control:currentProfileCanControlPlayer};
 classArchiveReadModel=()=>({choices:[{sessionId:'ui-archive',stage:'legacy-to-box',count:2,outgoingCount:2,incoming:Array.from({length:24},(_,i)=>({id:'in-'+i,name:i%2?'Pikachu':'Abra',rosterType:'Legacy'})),outgoing:Array.from({length:24},(_,i)=>({id:'out-'+i,name:i%2?'Eevee':'Abra',rosterType:'Legacy'}))}]});
 currentProfileCanControlPlayer=()=>true;
 window.ownerChoiceQaSession={id:'ui-archive',status:'awaiting-on-obtain',targetPlayerId:state.players[0].id,requiredEffects:[{kind:'family-archive',status:'pending'}]};
 const panel=document.createElement('div');panel.id='owner-choice-qa';panel.style.cssText='position:fixed;z-index:999999;inset:20px;width:900px;height:500px;background:var(--surface);color:var(--ink);display:grid;padding:16px;border-radius:16px;box-shadow:var(--shadow-soft);';document.body.append(panel);panel.innerHTML=renderRebrandWheel(window.ownerChoiceQaSession);`);
 for(const kind of ['incoming','outgoing'])for(const index of [0,1])await evaluate(`document.querySelectorAll('[data-class-archive-pick="${kind}"]')[${index}].click()`);
 assert.equal(await evaluate("document.querySelector('#owner-choice-qa [data-rebrand-command]').disabled"),false);
 const before=await evaluate("document.querySelector('#owner-choice-qa [data-rebrand-command]').getBoundingClientRect().top");
 await evaluate("const input=document.querySelector('[data-class-archive-filter]');input.value='Pikachu';input.dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('.class-archive-grid').scrollTop=500");
 assert.equal(await evaluate("document.querySelectorAll('[data-class-archive-pick]:checked').length"),4);
 assert.equal(await evaluate("document.querySelector('#owner-choice-qa [data-rebrand-command]').getBoundingClientRect().top"),before);
 const familyShot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,'../artifacts/class-family-archive-ui.png'),Buffer.from(familyShot.data,'base64'));
 await evaluate(`document.querySelector('#owner-choice-qa').innerHTML=renderRebrandWheel({...window.ownerChoiceQaSession,requiredEffects:[{kind:'sound-normal-electric-tm',status:'pending',options:${JSON.stringify(options)}}]});`);
 const scroll=await evaluate("(()=>{const g=document.querySelector('.class-tm-grid');g.scrollTop=300;return {top:g.scrollTop,height:g.clientHeight,content:g.scrollHeight,overflow:getComputedStyle(g).overflowY};})()");
 assert.ok(scroll.top>0,JSON.stringify(scroll));assert.ok(['auto','scroll'].includes(scroll.overflow),JSON.stringify(scroll));
 await evaluate("document.querySelector('#owner-choice-qa').style.width='330px';document.querySelector('#owner-choice-qa').innerHTML=renderClassArchive(window.ownerChoiceQaSession,state.players[0],true)");
 assert.equal(await evaluate("(()=>{const p=document.querySelector('#owner-choice-qa');return p.scrollWidth<=p.clientWidth+1})()"),true);
 await evaluate("classArchiveReadModel=()=>({choices:[{sessionId:'ui-archive',options:[{id:'mewtwo',name:'Mewtwo',tier:'Master Elite'}]}]});document.querySelector('#owner-choice-qa').innerHTML=renderRebrandWheel({...window.ownerChoiceQaSession,requiredEffects:[{kind:'partner-pokemon',status:'pending'}]})");
 assert.equal(await evaluate("document.querySelector('[data-rebrand-command=choose-partner]').textContent"),'Choose Partner');
 assert.ok(await evaluate("document.querySelector('#owner-choice-qa').textContent.includes('Master Elite')"));
 await evaluate("classArchiveReadModel=()=>({choices:[{sessionId:'ui-archive',options:[]}]});document.querySelector('#owner-choice-qa').innerHTML=renderRebrandWheel({...window.ownerChoiceQaSession,requiredEffects:[{kind:'unban',status:'pending'}]})");
 assert.equal(await evaluate("document.querySelector('[data-rebrand-command=ace-unban]').textContent"),'Continue');
 await evaluate("classArchiveReadModel=()=>({choices:[{sessionId:'ui-archive',tier:'LC',step:1,total:12,options:[{id:'abra',name:'Abra',tier:'LC'}]}]});document.querySelector('#owner-choice-qa').innerHTML=renderRebrandWheel({...window.ownerChoiceQaSession,requiredEffects:[{kind:'rental-stable',status:'pending'}]})");
 assert.equal(await evaluate("document.querySelector('[data-rebrand-command=choose-rental]').textContent"),'Add to Rental Stable');
 await evaluate("document.querySelector('#owner-choice-qa').innerHTML=renderRebrandWheel({...window.ownerChoiceQaSession,requiredEffects:[{kind:'best-friend',status:'pending'}]})");
 assert.equal(await evaluate("document.querySelector('[data-rebrand-command=choose-best-friend]').textContent"),'Choose Best Friend');
 await evaluate("classArchiveReadModel=()=>({choices:[{sessionId:'ui-archive',stage:'rebuild',count:0,outgoingCount:0,incoming:[],outgoing:[]}]});document.querySelector('#owner-choice-qa').innerHTML=renderRebrandWheel({...window.ownerChoiceQaSession,requiredEffects:[{kind:'battle-box-rebuild',status:'pending'}]})");
 assert.equal(await evaluate("document.querySelector('[data-rebrand-skip]').textContent"),'Keep current Battle Box');
 assert.equal(await evaluate("document.querySelector('[data-rebrand-skip]').disabled"),false);
 await evaluate("window.classWindowQaSaved={phase:state.currentPhase,phaseState:state.phaseState,opening:state.openingFlow,window:state.classWindow,acquisitions:state.classAcquisitions,screen:liveRefereeCurrentScreen};state.currentPhase='start';state.phaseState={[state.series+':G'+state.gym]:{currentPhase:'start'}};state.openingFlow=null;state.classAcquisitions=[];state.classWindow={gymKey:state.series+':G'+state.gym,status:'active',currentPlayerId:state.players[0].id,freeAvailable:true,position:1,total:state.players.length};liveRefereeCurrentScreen=()=> 'play';document.querySelector('#owner-choice-qa').style.width='700px';document.querySelector('#owner-choice-qa').innerHTML=renderLiveRefereeScreenBody({pendingEvent:null})");
 assert.equal(await evaluate("document.querySelectorAll('[data-class-window]').length"),2);
 assert.ok(await evaluate("document.querySelector('#owner-choice-qa').textContent.includes('Keep Class')"));
 const classShot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,'../artifacts/class-window-ui.png'),Buffer.from(classShot.data,'base64'));
 await evaluate("state.currentPhase=classWindowQaSaved.phase;state.phaseState=classWindowQaSaved.phaseState;state.openingFlow=classWindowQaSaved.opening;state.classWindow=classWindowQaSaved.window;state.classAcquisitions=classWindowQaSaved.acquisitions;liveRefereeCurrentScreen=classWindowQaSaved.screen");
 await evaluate("classArchiveReadModel=window.ownerChoiceQaOriginal.archive;currentProfileCanControlPlayer=window.ownerChoiceQaOriginal.control;document.querySelector('#owner-choice-qa').remove()");
});

for(const slice of ['devil-s-contract','no-insurance'])test('[V4-RISK-2] '+slice+' gifted injections, reload and undo',async()=>{const mode='reward';
 const marker='v4-risk-'+slice,errorStart=browserErrors.length,gameId=await navigateProduction(controlStateFixture(marker),marker);await enableFixtureHost(gameId);await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation()');
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json'),g=store.read(file),playerId=g.state.activePlayerId;
 g.state.phaseState[g.state.series+':G'+g.state.gym]={currentPhase:'battle-results',flowState:'victoryRoad'};g.state.interactionEvents=[];g.state.lingeringStatuses=[];
 g.state.gymResults=[{id:'risk-result',key:g.state.series+':G'+g.state.gym,finalizedAt:'now',placements:g.state.players.map((p,i)=>({playerId:p.id,rank:p.id===playerId?3:i+1}))}];
 g.state.pokemonRecords.push({id:'risk-recipient',name:'Abra',trainerId:playerId,status:'Active',rosterType:'Active',effectBuffs:[]});require('../team-rule-context').syncOwnershipLists(g.state,playerId);
 const L=require('../victory-road-ledger'),R=require('../victory-road-runtime'),pool=R.gatePool(3),index=pool.findIndex(p=>p.id==='risk'),draws=[(pool.slice(0,index).reduce((n,p)=>n+p.weight,0)+.01)/pool.reduce((n,p)=>n+p.weight,0),.99];
 let r=L.start(g,{playerId,expectedVersion:g.version,requestId:'risk-start'},{now:'now',random:()=>draws.shift()});assert.equal(r.ok,true,r.reason);g.victoryRoad=r.ledger;
 r=L.select(g,{playerId,rollId:r.roll.id,expectedVersion:g.version,requestId:'risk-select'},{now:'now',eligibility:()=>true,random:()=>{const pool=R.slicePool('risk',3),i=pool.findIndex(p=>p.id===slice);return (pool.slice(0,i).reduce((n,p)=>n+p.weight,0)+.001)/pool.reduce((n,p)=>n+p.weight,0);}});assert.equal(r.ok,true,r.reason);g.victoryRoad=r.ledger;const rollId=r.roll.id;assert.equal(r.roll.sliceId,slice);g.victoryRoad.rolls[0].gateAcceptedAt='now';
 r=require('../victory-road-roll-commands').execute(g,g.state.players.find(p=>p.id===playerId).siteUserId||g.members.find(m=>m.role==='owner').userId,{command:'accept-spin',playerId,rollId,spinStage:'slice',requestId:'risk-accept',expectedVersion:g.version},'now');assert.equal(r.ok,true,r.reason);store.write(file,r.game);const balance=r.game.state.players.find(p=>p.id===playerId).balance;
 await evaluate('loadBackendState({renderAfter:false})');await evaluate('state.activePage="battlePhase";render();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-risk-mode]")');
 await evaluate('document.querySelector('+JSON.stringify('[data-risk-mode="'+mode+'"]')+').click()');
 if(mode==='reward'){await waitUntil('!!document.querySelector("[data-contract-pokemon]")');await evaluate('[...document.querySelectorAll("[data-contract-trainer]")].find(b=>b.dataset.contractTrainer!=='+JSON.stringify(playerId)+').click();document.querySelector("[data-contract-pokemon]").click();document.querySelector("[data-contract-trait]").click()');if(slice==='devil-s-contract')await evaluate('document.querySelector("[data-contract-trait]").click()');}
 if(mode==='reward'){await evaluate('document.querySelector("[data-contract-confirm]").scrollIntoView({block:"center"})');const shot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,'../artifacts/v4-risk-'+slice+'-choices.png'),Buffer.from(shot.data,'base64'));}
 if(mode==='draft'){await waitUntil('!!document.querySelector("[data-vr-command=accept-spin][data-spin-stage=token-draft]")');await evaluate('document.querySelector("[data-vr-command=accept-spin][data-spin-stage=token-draft]").click()');await waitUntil('!!document.querySelector("[data-vr-draft-choice]:not(:disabled)")');await evaluate('document.querySelector("[data-vr-draft-choice]").click();document.querySelector("[data-vr-draft-claim]").click()');}
 else {await waitUntil('!!document.querySelector("[data-contract-confirm]:not(:disabled)")');await evaluate('document.querySelector("[data-contract-confirm]").click()');}
 await waitUntil(mode==='draft'?'!!document.querySelector("[data-vr-command=undo-reward]")':'!!document.querySelector("[data-contract-undo]")');
 const awarded=store.read(file),grant=awarded.victoryRoad.grants[0];assert.equal(awarded.victoryRoad.rolls[0].rewardStatus,'completed');
 if(mode==='cash')assert.equal(awarded.state.players.find(p=>p.id===playerId).balance,balance+6000);
 if(mode==='draft')assert.equal(grant.items.length,1);
 if(mode==='reward'){const recipient=awarded.state.pokemonRecords.find(p=>p.id===grant.choices[0].pokemonId);assert.notEqual(recipient.trainerId,playerId);assert.equal(recipient.effectBuffs.filter(b=>b.sourceEffectId===rollId).length,slice==='devil-s-contract'?2:1);assert.ok(awarded.state.lingeringStatuses.some(s=>s.type===slice));}
 await reloadProduction(marker);await evaluate('renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');await waitUntil(mode==='draft'?'!!document.querySelector("[data-vr-command=undo-reward]")':'!!document.querySelector("[data-contract-undo]")');
 if(mode==='reward'){const shot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,'../artifacts/v4-risk-'+slice+'.png'),Buffer.from(shot.data,'base64'));}
 await evaluate(mode==='draft'?'document.querySelector("[data-vr-command=undo-reward]").click()':'document.querySelector("[data-contract-undo]").click()');await waitUntil(mode==='draft'?'!!document.querySelector("[data-vr-draft-claim]")':'!!document.querySelector("[data-contract-confirm]")');
 const undone=store.read(file);assert.equal(undone.victoryRoad.rolls[0].rewardStatus,'pending');assert.equal(undone.victoryRoad.rolls[0].riskMode,mode);assertNoNewBrowserErrors(errorStart);
});

for(const slice of ['bounty-hunter','ironman-contract'])test('[V4-RISK-3] '+slice+' challenge claim, reload and undo',async()=>{const mode='reward';
 const marker='v4-risk-'+slice,errorStart=browserErrors.length,gameId=await navigateProduction(controlStateFixture(marker),marker);await enableFixtureHost(gameId);await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation()');
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json'),g=store.read(file),playerId=g.state.activePlayerId;
 g.state.phaseState[g.state.series+':G'+g.state.gym]={currentPhase:'battle-results',flowState:'victoryRoad'};g.state.interactionEvents=[];g.state.lingeringStatuses=[];
 g.state.gymResults=[{id:'risk-result',key:g.state.series+':G'+g.state.gym,finalizedAt:'now',placements:g.state.players.map((p,i)=>({playerId:p.id,rank:p.id===playerId?3:i+1}))}];
 g.state.pokemonRecords.push({id:'risk-recipient',name:'Abra',trainerId:playerId,status:'Active',rosterType:'Active',effectBuffs:[]});require('../team-rule-context').syncOwnershipLists(g.state,playerId);
 const L=require('../victory-road-ledger'),R=require('../victory-road-runtime'),pool=R.gatePool(3),index=pool.findIndex(p=>p.id==='risk'),draws=[(pool.slice(0,index).reduce((n,p)=>n+p.weight,0)+.01)/pool.reduce((n,p)=>n+p.weight,0),.99];
 let r=L.start(g,{playerId,expectedVersion:g.version,requestId:'risk-start'},{now:'now',random:()=>draws.shift()});assert.equal(r.ok,true,r.reason);g.victoryRoad=r.ledger;
 r=L.select(g,{playerId,rollId:r.roll.id,expectedVersion:g.version,requestId:'risk-select'},{now:'now',eligibility:()=>true,random:()=>{const pool=R.slicePool('risk',3),i=pool.findIndex(p=>p.id===slice);return (pool.slice(0,i).reduce((n,p)=>n+p.weight,0)+.001)/pool.reduce((n,p)=>n+p.weight,0);}});assert.equal(r.ok,true,r.reason);g.victoryRoad=r.ledger;const rollId=r.roll.id;assert.equal(r.roll.sliceId,slice);g.victoryRoad.rolls[0].gateAcceptedAt='now';
 r=require('../victory-road-roll-commands').execute(g,g.state.players.find(p=>p.id===playerId).siteUserId||g.members.find(m=>m.role==='owner').userId,{command:'accept-spin',playerId,rollId,spinStage:'slice',requestId:'risk-accept',expectedVersion:g.version},'now');assert.equal(r.ok,true,r.reason);store.write(file,r.game);const balance=r.game.state.players.find(p=>p.id===playerId).balance;
 await evaluate('loadBackendState({renderAfter:false})');await evaluate('state.activePage="battlePhase";render();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-risk-mode]")');
 await evaluate('document.querySelector('+JSON.stringify('[data-risk-mode="'+mode+'"]')+').click()');

 await waitUntil('!!document.querySelector("[data-challenge-confirm]")');
 if(slice==='bounty-hunter')await evaluate('document.querySelector("[data-risk-rival]").click()');
 await evaluate('document.querySelector("[data-challenge-confirm]").scrollIntoView({block:"center"})');
 const shot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,'../artifacts/v4-risk-'+slice+'-choices.png'),Buffer.from(shot.data,'base64'));
 await evaluate('document.querySelector("[data-challenge-confirm]").click()');await waitUntil('!!document.querySelector("[data-challenge-undo]")');
 const awarded=store.read(file);assert.equal(awarded.victoryRoad.rolls[0].rewardStatus,'completed');assert.ok(awarded.state.lingeringStatuses.some(s=>s.type===slice));
 assert.equal(awarded.state.players.find(p=>p.id===playerId).balance,balance+(slice==='bounty-hunter'?3000:0));
 await reloadProduction(marker);await evaluate('renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-challenge-undo]")');
 await evaluate('document.querySelector("[data-challenge-undo]").click()');await waitUntil('!!document.querySelector("[data-challenge-confirm]")');
 const undone=store.read(file);assert.equal(undone.victoryRoad.rolls[0].rewardStatus,'pending');assert.equal(undone.state.players.find(p=>p.id===playerId).balance,balance);assertNoNewBrowserErrors(errorStart);
});

test('[V4-MORTGAGE] picker, source handoff, reload and untouched undo',async()=>{const slice='mortgage-the-future',mode='reward';
 const marker='v4-risk-'+slice,errorStart=browserErrors.length,gameId=await navigateProduction(controlStateFixture(marker),marker);await enableFixtureHost(gameId);await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation()');
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json'),g=store.read(file),playerId=g.state.activePlayerId;
 g.state.phaseState[g.state.series+':G'+g.state.gym]={currentPhase:'battle-results',flowState:'victoryRoad'};g.state.interactionEvents=[];g.state.lingeringStatuses=[];
 g.state.gymResults=[{id:'risk-result',key:g.state.series+':G'+g.state.gym,finalizedAt:'now',placements:g.state.players.map((p,i)=>({playerId:p.id,rank:p.id===playerId?3:i+1}))}];
 g.state.pokemonRecords.push({id:'risk-recipient',name:'Abra',trainerId:playerId,status:'Active',rosterType:'Active',effectBuffs:[]});require('../team-rule-context').syncOwnershipLists(g.state,playerId);
 const L=require('../victory-road-ledger'),R=require('../victory-road-runtime'),pool=R.gatePool(3),index=pool.findIndex(p=>p.id==='risk'),draws=[(pool.slice(0,index).reduce((n,p)=>n+p.weight,0)+.01)/pool.reduce((n,p)=>n+p.weight,0),.99];
 let r=L.start(g,{playerId,expectedVersion:g.version,requestId:'risk-start'},{now:'now',random:()=>draws.shift()});assert.equal(r.ok,true,r.reason);g.victoryRoad=r.ledger;
 r=L.select(g,{playerId,rollId:r.roll.id,expectedVersion:g.version,requestId:'risk-select'},{now:'now',eligibility:()=>true,random:()=>{const pool=R.slicePool('risk',3),i=pool.findIndex(p=>p.id===slice);return (pool.slice(0,i).reduce((n,p)=>n+p.weight,0)+.001)/pool.reduce((n,p)=>n+p.weight,0);}});assert.equal(r.ok,true,r.reason);g.victoryRoad=r.ledger;const rollId=r.roll.id;assert.equal(r.roll.sliceId,slice);g.victoryRoad.rolls[0].gateAcceptedAt='now';
 r=require('../victory-road-roll-commands').execute(g,g.state.players.find(p=>p.id===playerId).siteUserId||g.members.find(m=>m.role==='owner').userId,{command:'accept-spin',playerId,rollId,spinStage:'slice',requestId:'risk-accept',expectedVersion:g.version},'now');assert.equal(r.ok,true,r.reason);store.write(file,r.game);const balance=r.game.state.players.find(p=>p.id===playerId).balance;
 await evaluate('loadBackendState({renderAfter:false})');await evaluate('state.activePage="battlePhase";render();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-risk-mode]")');
 await evaluate('document.querySelector('+JSON.stringify('[data-risk-mode="'+mode+'"]')+').click()');


 await waitUntil('!!document.querySelector("[data-mortgage-choice]")');
 await evaluate('[...document.querySelectorAll("[data-mortgage-choice]")].find(b=>b.dataset.mortgageChoice==="training:starter-pack").click()');
 await evaluate('document.querySelector("[data-mortgage-confirm]").scrollIntoView({block:"center"})');
 const shot=await cdp.send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(__dirname,'../artifacts/v4-mortgage-picker.png'),Buffer.from(shot.data,'base64'));
 await evaluate('document.querySelector("[data-mortgage-confirm]").click()');await waitUntil('!!document.querySelector("[data-mortgage-undo]")');
 assert.equal(store.read(file).victoryRoad.forfeitures.length,1);assert.equal(store.read(file).victoryRoad.rolls.filter(r=>r.mortgageParentId).length,1);
 await reloadProduction(marker);await evaluate('renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-mortgage-undo]")');
 await evaluate('document.querySelector("[data-mortgage-undo]").click()');await waitUntil('!!document.querySelector("[data-mortgage-confirm]")');
 const undone=store.read(file);assert.equal(undone.victoryRoad.forfeitures.length,0);assert.equal(undone.victoryRoad.rolls.length,1);assertNoNewBrowserErrors(errorStart);
});

test('[V4-MORTGAGE-NORMAL] paid Token Reroll and collection',async()=>{const slice='mortgage-the-future',mode='reward';
 const marker='v4-risk-'+slice,errorStart=browserErrors.length,gameId=await navigateProduction(controlStateFixture(marker),marker);await enableFixtureHost(gameId);await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation()');
 const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json'),g=store.read(file),playerId=g.state.activePlayerId;
 g.state.phaseState[g.state.series+':G'+g.state.gym]={currentPhase:'battle-results',flowState:'victoryRoad'};g.state.interactionEvents=[];g.state.lingeringStatuses=[];
 g.state.gymResults=[{id:'risk-result',key:g.state.series+':G'+g.state.gym,finalizedAt:'now',placements:g.state.players.map((p,i)=>({playerId:p.id,rank:p.id===playerId?3:i+1}))}];
 g.state.pokemonRecords.push({id:'risk-recipient',name:'Abra',trainerId:playerId,status:'Active',rosterType:'Active',effectBuffs:[]});require('../team-rule-context').syncOwnershipLists(g.state,playerId);
 const L=require('../victory-road-ledger'),R=require('../victory-road-runtime'),pool=R.gatePool(3),index=pool.findIndex(p=>p.id==='risk'),draws=[(pool.slice(0,index).reduce((n,p)=>n+p.weight,0)+.01)/pool.reduce((n,p)=>n+p.weight,0),.99];
 let r=L.start(g,{playerId,expectedVersion:g.version,requestId:'risk-start'},{now:'now',random:()=>draws.shift()});assert.equal(r.ok,true,r.reason);g.victoryRoad=r.ledger;
 r=L.select(g,{playerId,rollId:r.roll.id,expectedVersion:g.version,requestId:'risk-select'},{now:'now',eligibility:()=>true,random:()=>{const pool=R.slicePool('risk',3),i=pool.findIndex(p=>p.id===slice);return (pool.slice(0,i).reduce((n,p)=>n+p.weight,0)+.001)/pool.reduce((n,p)=>n+p.weight,0);}});assert.equal(r.ok,true,r.reason);g.victoryRoad=r.ledger;const rollId=r.roll.id;assert.equal(r.roll.sliceId,slice);g.victoryRoad.rolls[0].gateAcceptedAt='now';
 r=require('../victory-road-roll-commands').execute(g,g.state.players.find(p=>p.id===playerId).siteUserId||g.members.find(m=>m.role==='owner').userId,{command:'accept-spin',playerId,rollId,spinStage:'slice',requestId:'risk-accept',expectedVersion:g.version},'now');assert.equal(r.ok,true,r.reason);r.game.state.players.find(p=>p.id===playerId).inventory.push({id:'mortgage-reroll',name:'Reroll',type:'TOKEN',tokenDefinitionId:'reroll-token'});store.write(file,r.game);const balance=r.game.state.players.find(p=>p.id===playerId).balance;
 await evaluate('loadBackendState({renderAfter:false})');await evaluate('state.activePage="battlePhase";render();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-risk-mode]")');
 await evaluate('document.querySelector('+JSON.stringify('[data-risk-mode="'+mode+'"]')+').click()');



 await waitUntil('!!document.querySelector("[data-mortgage-choice]")');await evaluate('document.querySelector("[data-mortgage-gate=token]").click();[...document.querySelectorAll("[data-mortgage-choice]")].find(b=>b.dataset.mortgageChoice==="token:normal-token-combined").click();document.querySelector("[data-mortgage-confirm]").click()');
 await waitUntil('!!document.querySelector("[data-vr-command=reroll-spin]")');await evaluate('document.querySelector("[data-vr-command=reroll-spin]").click()');
 await waitUntil('state.interactionEvents.some(e=>e.payload?.tokenId==="reroll-token"&&e.status==="open")');
 await evaluate("(async()=>{for(let i=0;i<100;i++){const a=state.interactionEvents.find(e=>e.payload?.tokenId==='reroll-token');if(a.status==='resolved')return;const s=currentInteractionPromptStep(a),p=currentInteractionPromptPriority(a,s,state);if(p.complete){scheduleRefereeCompletion();await new Promise(r=>setTimeout(r,50));continue;}await sendRefereeCommand('pass',{activityId:a.id,promptId:s.id,playerId:p.currentPriorityPlayerId});}throw Error('Reroll did not resolve');})()");
 await reloadProduction(marker);await evaluate('renderGymResultsPreview();document.querySelector("[data-vr-saved]").click()');await waitUntil('!!document.querySelector("[data-vr-command=accept-spin]")');
 await evaluate('document.querySelector("[data-vr-command=accept-spin]").click()');await waitUntil('!!document.querySelector("[data-vr-command=claim]")');await evaluate('document.querySelector("[data-vr-command=claim]").click()');await waitUntil('!!document.querySelector("[data-vr-command=undo-reward]")');
 const done=store.read(file),child=done.victoryRoad.rolls.find(r=>r.mortgageParentId);assert.equal(child.sliceId,'normal-token-combined');assert.equal(child.rewardStatus,'completed');assert.equal(child.sliceRevision,2);assert.equal(done.state.players.find(p=>p.id===playerId).inventory.some(t=>t.id==='mortgage-reroll'),false);assert.equal(done.victoryRoad.forfeitures.length,1);assertNoNewBrowserErrors(errorStart);
});

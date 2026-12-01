'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const passAll=require('./referee-response-fixture').passAll;
const reward=require('../victory-road-no-escape'),history=require('../completed-battle-targets');
function fixture(){
 const players=['a','b'].map(id=>({id,name:id,siteUserId:id==='a'?'alice':'bob',inventory:[]}));
 const pokemonRecords=players.flatMap(p=>Array.from({length:6},(_,i)=>({id:p.id+i,name:'Abra',trainerId:p.id,status:'Active',rosterType:'Active'})));
 const state={series:'Kanto',gym:2,currentPhase:'battle-results',seriesOrder:['Kanto','Johto'],players,pokemonRecords,lingeringStatuses:[],log:[],gymResults:[{id:'payout',key:'Kanto:G2',finalizedAt:'now',placements:[{playerId:'a',rank:2},{playerId:'b',rank:1}]}],phaseState:{'Kanto:G2':{currentPhase:'battle-results',flowState:'victoryRoad'}},
  battleTeams:{'Kanto:G2':Object.fromEntries(players.map(p=>[p.id,{lockedSlots:pokemonRecords.filter(r=>r.trainerId===p.id).map(r=>({pokemonRecordId:r.id}))}]))},
  battleRecords:[{id:'result',series:'Kanto',gym:2,player1Id:'a',player2Id:'b',winnerId:'a',
   player1Pokemon:pokemonRecords.filter(p=>p.trainerId==='a').map(p=>({pokemonId:p.id})),
   player2Pokemon:pokemonRecords.filter(p=>p.trainerId==='b').map(p=>({pokemonId:p.id}))}]};
 return {version:1,members:[{userId:'host',role:'owner'}],state,battlePreparationReceipts:[{gymId:'Kanto:G2',requestId:'preview',broughtPokemonByPlayer:history.capturePreview(state,'Kanto:G2')}]};
}
const roll={gateId:'control',sliceId:'no-escape',playerId:'a',series:'Kanto',gym:2};
function production(){
 const g=fixture(),L=require('../victory-road-ledger'),R=require('../victory-road-runtime');
 const draw=(pool,id)=>(pool.slice(0,pool.findIndex(p=>p.id===id)).reduce((n,p)=>n+p.weight,0)+.001)/pool.reduce((n,p)=>n+p.weight,0);
 const values=[draw(R.gatePool(2),'control'),.99];
 let r=L.start(g,{playerId:'a',expectedVersion:1,requestId:'start'},{now:'now',random:()=>values.shift()});assert.equal(r.ok,true,r.reason);g.victoryRoad=r.ledger;
 const id=r.roll.id;r=L.select(g,{playerId:'a',rollId:id,expectedVersion:1,requestId:'select'},{now:'now',eligibility:()=>true,random:()=>draw(R.slicePool('control',2),'no-escape')});assert.equal(r.ok,true,r.reason);g.victoryRoad=r.ledger;
 r=require('../victory-road-roll-commands').execute(g,'alice',{command:'accept-spin',spinStage:'slice',playerId:'a',rollId:id,expectedVersion:1,requestId:'accept'},'now');assert.equal(r.ok,true,r.reason);
 r=require('../victory-road-rewards').execute(r.game,'alice',{command:'claim',playerId:'a',rollId:id,expectedVersion:r.game.version,requestId:'claim',choices:[{pokemonId:'b0'}]},'now');assert.equal(r.ok,true,r.reason);return r.game;
}

test('production schedules next Battle, preserves identity, reloads and undoes',()=>{
 const pending=production(),done=resolve(pending),effects=require('../token-control-effects');
 const status=done.state.lingeringStatuses.find(s=>s.payload?.noEscape);assert.ok(status);
 for(const gym of [2,3,4])assert.equal(effects.statusIsActive(status,{series:'Kanto',gym,seriesOrder:['Kanto','Johto']}),gym===3);
 const saved=JSON.parse(JSON.stringify(done)),undo=require('../referee-resolution-undo'),decision=saved.undoFoundation.decisions.at(-1);
 assert.equal(undo.reason(saved,decision),'');undo.reverse(saved,decision);assert.deepEqual(saved.state.lingeringStatuses,pending.state.lingeringStatuses);
});
test('personal Immunity protects recipient from No Escape',()=>{
 assert.equal(resolve(respond(production(),'Immunity')).state.lingeringStatuses.filter(s=>s.payload?.noEscape).length,0);
});
test('Substitute blocks No Escape and is consumed',()=>{
 const g=production();require('../token-control-effects').resolveSubstitutePlacement(g.state,{targetPokemonId:'b0'},{series:'Kanto',gym:2,makeId:()=> 'sub'});
 assert.equal(resolve(g).state.lingeringStatuses.filter(s=>s.payload?.noEscape).length,0);
});
test('Teleport retains original ownership and returns without a response window',()=>{
 let g=resolve(respond(production(),'Teleport'));assert.equal(g.state.lingeringStatuses.filter(s=>s.payload?.noEscape).length,0);
 g.state.gym=3;g.state.phaseState['Kanto:G3']={currentPhase:'battle-results',flowState:'victoryRoad'};
 require('../victory-road-hostile-response').settleDelayed(g,g.state.delayedEffects[0],{log:[]},'return');
 assert.equal(g.state.interactionEvents.find(e=>e.status==='open').payload.responsesAllowed,false);
 const result=resolve(g,'return');assert.ok(result.state.lingeringStatuses.some(s=>s.payload?.noEscape));
});
function resolve(g,suffix=""){g=passAll(g);const e=g.state.interactionEvents.find(e=>e.status==='open');const r=require('../referee-resolution-command').apply(g,{activityId:e.id,promptId:'event:'+e.id,playerId:'a',expectedVersion:g.version,requestId:'resolve-'+e.id+suffix},'now');assert.equal(r.ok,true,r.error);return r.game;}
function respond(g,name){
 g.state.players.find(p=>p.id==='b').inventory.push({id:'reply',name,type:'TOKEN',tokenDefinitionId:name.toLowerCase()});
 const priority=require('../referee-priority');
 for(let i=0;i<8;i++){
  const e=g.state.interactionEvents[0],step=priority.currentInteractionPromptStep(e),p=priority.ensureInteractionPromptPriority(e,step,g.state);
  if(p.currentPriorityPlayerId==='b'){
   const r=require('../referee-response-command').apply(g,{activityId:e.id,promptId:step.id,playerId:'b',inventoryRecordId:'reply',requestId:'reply',expectedVersion:g.version});assert.equal(r.ok,true,r.error);g=passAll(r.game);
   const responseStep=priority.currentInteractionPromptStep(g.state.interactionEvents[0]);
   const result=require('../referee-response-resolution').apply(g,{activityId:e.id,promptId:responseStep.id,playerId:'b',requestId:'response-result',expectedVersion:g.version},'now');assert.equal(result.ok,true,result.error);return result.game;
  }
  const r=require('../referee-pass-command').apply(g,{activityId:e.id,promptId:step.id,playerId:p.currentPriorityPlayerId,requestId:'pass-'+g.version,expectedVersion:g.version});assert.equal(r.ok,true,r.error);g=r.game;
 }
 throw Error('No response turn');
}

test('team authority requires the exact Pokémon only next Gym and lifecycle expires after Battle',()=>{
 const g=resolve(production()),effects=require('../token-control-effects'),controller=require('../token-control-controller'),lifecycle=require('../referee-lifecycle');
 g.state.players.forEach(p=>p.badgePoints=20);
 const options=()=>require('../server-team-rules').createValidationContext(g.state).controlTokenEffectOptions();
 assert.equal(controller.validateLockedTeamArenaTrapRequirements(g.state,'b',[],options()).valid,true);
 g.state.gym=3;g.state.phaseState['Kanto:G3']={currentPhase:'battle',battleStep:'teamBuilding'};
 assert.equal(controller.validateLockedTeamArenaTrapRequirements(g.state,'b',[],options()).valid,false);
 assert.equal(controller.validateLockedTeamArenaTrapRequirements(g.state,'b',['b0'],options()).valid,true);
 g.state.phaseState['Kanto:G3'].currentPhase='battle-results';const patch=lifecycle.settle(g.state,'end');
 assert.ok(patch.statuses.some(s=>s.after.status==='expired'));
 assert.equal(effects.forcedTeamRequirements(g.state,'b',options()).rosterInstanceIds.length,0);
});
test('transfer or release lapses exact obligation durably without replacement',()=>{
 for(const change of [{trainerId:'a'},{status:'Released'}]){
  const g=resolve(production());Object.assign(g.state.pokemonRecords.find(p=>p.id==='b0'),change);
  const patch=require('../referee-lifecycle').settle(g.state,'moved');
  assert.ok(patch.statuses.some(s=>s.after.status==='lapsed'));
  assert.equal(g.state.lingeringStatuses.filter(s=>s.payload?.noEscape&&s.status==='active').length,0);
 }
});
test('next-Gym Ban makes the obligation lapse rather than blocking team construction',()=>{
 const g=resolve(production()),effects=require('../token-control-effects');g.state.gym=3;g.state.phaseState['Kanto:G3']={currentPhase:'battle',battleStep:'teamBuilding'};
 effects.resolveExtraBan(g.state,{speciesName:'Abra',sourceEffectId:'ban'},{series:'Kanto',gym:3,makeId:()=> 'ban'});
 assert.ok(effects.noEscapeTargetReason(g.state,g.state.lingeringStatuses.find(s=>s.payload?.noEscape)));
 require('../referee-lifecycle').settle(g.state,'ban');assert.equal(g.state.lingeringStatuses.find(s=>s.payload?.noEscape).status,'lapsed');
});

test('Gym 9 obligations survive actual Series transition only for retained original-owner Pokémon',()=>{
 const g=require('./series-transition-fixture')();g.state.players.push({id:'rival',name:'Rival',inventory:[]});g.state.seriesCarryoverChoices.Kanto.rival={pokemonIds:[]};g.victoryRoad.rolls.push({series:'Kanto',gym:9,playerId:'rival',resultId:'r9',stage:'completed'});
 const result=reward.apply(g,{gateId:'control',sliceId:'no-escape',id:'carry',playerId:'rival',sliceAcceptedAt:'yes'},[{pokemonId:'keep',targetPlayerId:'a'}],'now',{confirmed:true});g.state=result.state;
 assert.ok(g.state.lingeringStatuses.some(s=>s.payload?.noEscape));
 const transition=require('../series-transition-commands').execute(g,'host',{command:'finalize-series',nextSeries:'Johto',requestId:'escape-carry',expectedVersion:g.version},'2026-11-27T12:00:00Z');assert.equal(transition.ok,true,transition.error);
 const state=transition.game.state,options=require('../server-team-rules').createValidationContext(state).controlTokenEffectOptions();
 assert.equal(state.lingeringStatuses.find(s=>s.payload?.noEscape).status,'active');
 assert.deepEqual(require('../token-control-effects').forcedTeamRequirements(state,'a',options).rosterInstanceIds,[]);
 const active=structuredClone(state);active.pokemonRecords.find(p=>p.id==='keep').rosterType='Active';active.players.find(p=>p.id==='a').badgePoints=20;
 assert.deepEqual(require('../token-control-effects').forcedTeamRequirements(active,'a',require('../server-team-rules').createValidationContext(active).controlTokenEffectOptions()).rosterInstanceIds,['keep']);
 require('../referee-lifecycle').settle(state,'legacy');assert.equal(state.lingeringStatuses.find(s=>s.payload?.noEscape).status,'lapsed');
});
test('resolution retry cannot duplicate scheduled obligations',()=>{
 const pending=production(),done=resolve(pending),event=pending.state.interactionEvents[0];
 const again=require('../referee-resolution-command').apply(done,{requestId:'resolve-'+event.id,activityId:event.id,promptId:'event:'+event.id,playerId:'a',expectedVersion:pending.version});assert.equal(again.duplicate,true);
 assert.equal(done.state.lingeringStatuses.filter(s=>s.payload?.noEscape).length,1);
});
test('teleported selection transferred before return cannot lock its new owner',()=>{
 let g=resolve(respond(production(),'Teleport'));g.state.pokemonRecords.find(p=>p.id==='b0').trainerId='a';
 g.state.gym=3;g.state.phaseState['Kanto:G3']={currentPhase:'battle-results',flowState:'victoryRoad'};
 require('../victory-road-hostile-response').settleDelayed(g,g.state.delayedEffects[0],{log:[]},'return');
 assert.equal(resolve(g,'moved').state.lingeringStatuses.filter(s=>s.payload?.noEscape).length,0);
});


test('single-target Smokescreen finishes without opening another response window',t=>{
 t.mock.method(require('node:crypto'),'randomInt',()=>0);
 const g=resolve(respond(production(),'Smokescreen'));assert.equal(g.state.interactionEvents[0].status,'resolved');
 assert.equal(g.state.lingeringStatuses.filter(s=>s.payload?.noEscape).length,1);
});
test('Guardian Angel prevents the forced slot without consuming unrelated protections',()=>{
 const g=production();g.state.lingeringStatuses.push({id:'angel',type:'victory-road-guardian-angel',status:'active',series:'Kanto',gym:1,targetPlayerId:'b',payload:{uses:{}}});
 assert.equal(resolve(g).state.lingeringStatuses.filter(s=>s.payload?.noEscape).length,0);
});

test('server rejects forged removal and unaffordable next-Battle obligation lapses',()=>{
 const g=resolve(production()),forged=structuredClone(g.state);forged.lingeringStatuses=[];
 assert.ok(require('../victory-road-training').snapshotConflict(g,forged));
 g.state.gym=3;g.state.phaseState['Kanto:G3']={currentPhase:'battle',battleStep:'teamBuilding'};
 const p=g.state.pokemonRecords.find(p=>p.id==='b0');p.name='Mewtwo';p.currentSpecies='Mewtwo';g.state.players.find(p=>p.id==='b').badgePoints=0;
 const patch=require('../referee-lifecycle').settle(g.state,'unaffordable');
 assert.equal(g.state.lingeringStatuses.find(s=>s.payload?.noEscape).status,'lapsed');assert.ok(patch.log.some(l=>l.title==='No Escape lapsed'));
});

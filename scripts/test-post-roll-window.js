'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),api=require('../post-roll-window');
function fixture(){
 const residents=['Pikachu','Abra','Eevee'].map(name=>({residentId:name,speciesId:name.toLowerCase(),displayName:name,permanent:true,encounterWeight:1,battleTier:{id:'lc'},routeId:'route-1'}));
 const result={resultId:'result',playerId:'a',opportunityId:'op',routeId:'route-1',routeNumber:1,status:'unresolved',currentRevision:1,revisions:[{...residents[0],revisionNumber:1}],publicDiscoveryEvents:[]};
 return {state:{series:'Kanto',gym:1,currentPhase:'action',players:[{id:'a',inventory:[{id:'token'}]},{id:'b',inventory:[]}],pokemonRecords:[],
  v2:{actionPhaseBySeriesId:{Kanto:{actions:[{actionId:'action',playerId:'a',gym:1,resultId:'result'}]}},routeEncounterBySeriesId:{Kanto:{seriesId:'Kanto',revision:1,counters:{},routes:[{routeId:'route-1',routeNumber:1,residents,pendingEncounterOpportunities:[{opportunityId:'op',playerId:'a',status:'consumed',temporaryResidents:[]}],encounterResults:[result],publicDiscoveryResidentIds:['Pikachu'],suppressions:[]}]}}}}};
}
const open=()=>api.open(fixture(),{kind:'route',actionId:'action'});
test('post-roll source opens once, survives reload, and stores references rather than private pools',()=>{
 const g=fixture(),before=structuredClone(g),r=api.open(g,{kind:'route',actionId:'action'});assert.deepEqual(g,before);
 assert.equal(r.game.state,g.state,'opening a window must not clone gameplay/history');
 const saved=JSON.parse(JSON.stringify(r.game)),retry=api.open(saved,{kind:'route',actionId:'action'});assert.equal(retry.duplicate,true);assert.equal(retry.window.id,r.window.id);assert.equal(JSON.stringify(r.window).includes('Abra'),false);
 for(const kind of ['game-corner','class-wheel','unknown'])assert.throws(()=>api.open(g,{kind,actionId:'action'}),/adapter/);
});
test('pending declarations block acceptance and another reroll; negation resumes the unchanged result',()=>{
 const {game,window}=open(),pending=api.begin(game,window.id,'a','effect').game;
 assert.throws(()=>api.accept(pending,window.id,'a'),/response/);assert.throws(()=>api.begin(pending,window.id,'a','other'),/Finish/);
 assert.equal(api.begin(pending,window.id,'a','effect').duplicate,true);
 const before=structuredClone(pending),done=api.finish(pending,window.id,'effect','negated');assert.deepEqual(pending,before);assert.deepEqual(done.game.state,game.state);
 assert.equal(api.windowFor(done.game,window.id).window.status,'decision');assert.equal(api.finish(done.game,window.id,'effect','negated').duplicate,true);
 assert.throws(()=>api.finish(done.game,window.id,'effect','resolved'),/another outcome/);
});
test('successive resolved rerolls retain the source and original inventory until the outer transaction accounts for costs',()=>{
 let {game,window}=open();const identity=structuredClone(window.identity),inventory=structuredClone(game.state.players);
 for(let n=0;n<6;n++){
  game=api.begin(game,window.id,'a','effect-'+n).game;
  const before=structuredClone(game),prior=game;
  game=api.finish(game,window.id,'effect-'+n,'resolved',{seed:'saved-'+n}).game;assert.deepEqual(prior,before);assert.equal(game.state.players,prior.state.players);
  game=JSON.parse(JSON.stringify(game));assert.equal(api.windowFor(game,window.id).window.revision,n+2);
  assert.deepEqual(api.windowFor(game,window.id).window.identity,identity);
 }
 assert.deepEqual(game.state.players,inventory);
 const accepted=api.accept(game,window.id,'a');assert.equal(api.accept(accepted.game,window.id,'a').duplicate,true);
 assert.throws(()=>api.begin(accepted.game,window.id,'a','another'),/Finish/);
});
test('owner, exact identity, revision and Action boundary are independently checked',()=>{
 const {game,window}=open();assert.throws(()=>api.begin(game,window.id,'b','effect'),/Trainer/);assert.throws(()=>api.accept(game,window.id,'b'),/owner/);
 for(const mutate of [g=>g.state.gym++,g=>g.state.currentPhase='battle',g=>g.state.v2.routeEncounterBySeriesId.Kanto.routes[0].encounterResults[0].currentRevision++,
  g=>g.state.v2.routeEncounterBySeriesId.Kanto.routes[0].encounterResults[0].status='acquired',g=>g.state.v2.actionPhaseBySeriesId.Kanto.actions.push({...g.state.v2.actionPhaseBySeriesId.Kanto.actions[0]})]){
  const altered=structuredClone(game);mutate(altered);const before=structuredClone(altered);assert.throws(()=>api.begin(altered,window.id,'a','effect'));assert.deepEqual(altered,before);
 }
});
test('failed replacement is atomic and an unresolved chain cannot finish under a different declaration',()=>{
 const opened=open(),pending=api.begin(opened.game,opened.window.id,'a','effect').game;
 assert.throws(()=>api.finish(pending,opened.window.id,'wrong','resolved'),/pending/);
 pending.state.v2.routeEncounterBySeriesId.Kanto.routes[0].suppressions=[{status:'active',residentIds:['Pikachu','Abra','Eevee']}];
 const before=structuredClone(pending);assert.throws(()=>api.finish(pending,opened.window.id,'effect','resolved'));assert.deepEqual(pending,before);
});

test('Route adapter preserves a saved undo replacement instead of drawing fresh randomness',()=>{
 const opened=open(),game=opened.game;
 game.state.v2.routeEncounterBySeriesId.Kanto.routes[0].encounterResults[0].undoRerollReplay=[{fromRevision:1,replacement:{residentId:'Abra'}}];
 const pending=api.begin(game,opened.window.id,'a','effect').game,done=api.finish(pending,opened.window.id,'effect','resolved',{seed:'different-seed'});
 const result=done.game.state.v2.routeEncounterBySeriesId.Kanto.routes[0].encounterResults[0];
 assert.equal(result.revisions.at(-1).residentId,'Abra');assert.deepEqual(result.undoRerollReplay,[]);
 assert.equal(game.state.v2.routeEncounterBySeriesId.Kanto.routes[0].encounterResults[0].currentRevision,1);
});

'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const change=require('../class-change'),acquisition=require('../class-acquisition-prototype');
function fixture(name='Gambler'){
 const game={state:{series:'Kanto',gym:3,players:[{id:'p',trainerClass:'',inventory:[]}],pokemonRecords:[],
  modifierInstances:[{id:'classless',modifierId:'classless-gym',gymKey:'Kanto:G3',status:'active'}],
  lingeringStatuses:[],log:[]}};
 const session={id:'acquire',sourceEventId:'source',targetPlayerId:'p'};
 change.finalize(game,'p',name,session,{sourceEventId:'source',phase:'action',now:'acquired'});
 game.state.classAcquisitions=[session];
 return game;
}
function obtain(game,now='retry'){
 const target=game.state.players[0];
 acquisition.obtain(game,target,game.state.classAcquisitions[0],target.trainerClass,now);
}
test('releasing Classless resumes the retained Rowlet acquisition and its copied Birdkeeper choice exactly once',()=>{
 const g=fixture('Professor'),s=g.state,session=s.classAcquisitions[0],key='Kanto:G3';
 g.version=1;g.members=[{userId:'host',role:'owner'},{userId:'owner',role:'player'}];s.players[0].siteUserId='owner';
 s.currentPhase='action';s.phaseState={[key]:{currentPhase:'action'}};s.modifierInstances[0].status='expired';
 g.rebrandOrigins={acquire:{sourceEventId:session.sourceEventId,targetPlayerId:'p',starterResearchSelection:['Rowlet','Charmander','Squirtle']}};
 require('./double-major-test-fixture')(s,'p','Birdkeeper');
 const patch={},release=require('../modifier-classless');
 release.resume(g,patch,'now',{modifierId:'classless',phase:'action'});
 const rows=s.rosterAcquisitions;assert.equal(rows.length,3);
 release.resume(g,{},'later',{modifierId:'classless',phase:'action'});assert.deepEqual(s.rosterAcquisitions,rows);
 const [offer]=require('../acquisition-reward-choices').offers(g,'p',true);assert.equal(offer?.name,'Rowlet');
 const r=require('../roster-commands').execute(g,'owner',{command:offer.command,playerId:'p',sourceId:offer.sourceId,pokemonId:offer.pokemonId,choice:'take',requestId:'flock',expectedVersion:g.version},'later');
 assert.ok(r.ok,r.error);const game=JSON.parse(JSON.stringify(r.game));
 const u=require('../undo-commands').execute(game,'host',{command:'undo',decisionId:game.undoFoundation.decisions.at(-1).id,requestId:'undo',expectedVersion:game.version},'later');
 assert.ok(u.ok,u.error);assert.deepEqual(u.game.state.pokemonRecords,s.pokemonRecords);
 assert.ok(patch.classlessResumption.some(c=>c.key==='rosterAcquisitions'&&c.after.length===3));
});
test('Classless defers the exact acquisition without granting Tokens or blocking the Gym; reload and retries preserve it',()=>{
 let g=fixture();
 assert.equal(g.state.players[0].inventory.length,0);
 assert.equal(g.state.classAcquisitions[0].status,'completed');
 assert.equal(g.state.classAcquisitions[0].deferredAcquisition.status,'pending');
 assert.equal(g.state.classStateByPlayerId.p.acquisitionInitialized,undefined);
 g=JSON.parse(JSON.stringify(g));const before=structuredClone(g);obtain(g);
 assert.deepEqual(g,before);
 g.state.modifierInstances[0].status='expired';obtain(g,'resumed');
 assert.equal(g.state.players[0].inventory.length,5);
 assert.equal(g.state.classAcquisitions[0].deferredAcquisition.status,'resumed');
 const awarded=structuredClone(g);obtain(g,'again');assert.deepEqual(g,awarded);
});
test('Owner choices are created only when the deferred bundle resumes',()=>{
 const g=fixture('Guitarist'),session=g.state.classAcquisitions[0];
 assert.deepEqual(session.requiredEffects,[]);
 g.state.modifierInstances[0].status='expired';obtain(g);
 assert.equal(session.status,'awaiting-on-obtain');
 assert.equal(session.requiredEffects[0].status,'pending');
 assert.ok(session.requiredEffects[0].options.length>0);
 assert.equal(g.state.players[0].inventory.length,0);
});
test('A deferred bundle cannot be replayed against a replacement Class identity',()=>{
 const g=fixture();g.state.modifierInstances[0].status='expired';
 g.state.players[0].trainerClassInstanceId='replacement';g.state.classStateByPlayerId.p.instanceId='replacement';
 const before=structuredClone(g);assert.throws(()=>obtain(g),/different Class instance/);assert.deepEqual(g,before);
});

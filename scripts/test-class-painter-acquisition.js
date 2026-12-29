"use strict";
const test=require('node:test'),assert=require('node:assert/strict');
const change=require('../class-change'),resources=require('../class-acquisition-resources');
function fixture(){
 const game={state:{series:'Kanto',gym:3,players:[{id:'a',trainerClass:'Sage',inventory:[]},{id:'b',inventory:[]}],pokemonRecords:[{id:'ordinary',name:'Smeargle',trainerId:'a',status:'Active',rosterType:'Active'}],lingeringStatuses:[]}};
 const session={id:'painter',sourceEventId:'source',targetPlayerId:'a'};
 change.finalize(game,'a','Painter',session,{sourceEventId:'source',phase:'action',now:'now'});return {game,session};
}
test('Painter grants the exact permanent Toolkit and a distinct class-bound Smeargle atomically and only once',()=>{
 const {game,session}=fixture(),p=game.state.players[0],owned=game.state.classStateByPlayerId.a;
 assert.equal(session.status,'completed');assert.deepEqual(p.inventory.map(i=>i.catalogId),require('../class-painter-acquisition').toolkit);
 assert.equal(new Set(p.inventory.map(i=>i.id)).size,10);assert.ok(p.inventory.every(i=>!i.classLease));
 assert.equal(game.state.pokemonRecords.length,2);assert.notEqual(owned.classSmearglePokemonId,'ordinary');
 assert.equal(require('../class-lock').reason(game.state,p).includes('locked'),true);
 const saved=JSON.parse(JSON.stringify(game)),before=structuredClone(saved);
 require('../class-acquisition-prototype').obtain(saved,saved.state.players[0],session,'Painter','later');assert.deepEqual(saved,before);
});
test('Class loss retires exact Smeargle wherever owned, retains development and Toolkit, and inverse restores safely',()=>{
 const {game}=fixture(),s=game.state,pokemon=s.pokemonRecords[1];
 pokemon.trainerId='b';pokemon.customMoves=['Steam Eruption'];pokemon.level=110;s.gym=5;
 require('../team-rule-context').syncOwnershipLists(s);
 const before=structuredClone(s);change.replace(s,'a','Sage',{sourceEventId:'new',phase:'shop',now:'later'});
 assert.equal(s.pokemonRecords[0].status,'Active');assert.equal(s.pokemonRecords[1].status,'Removed');assert.deepEqual(s.pokemonRecords[1].customMoves,['Steam Eruption']);
 assert.equal(require('../team-rule-context').activeRoster(s,'b').length,0);assert.equal(s.players[0].inventory.length,10);
 const patch=resources.capture(before,s,'a');assert.equal(patch.changedPokemon.length,1);
 s.pokemonRecords.push({id:'unrelated',name:'Abra',trainerId:'b',status:'Active',rosterType:'Active'});
 const restored=resources.reverse(s,patch);assert.deepEqual(restored.pokemonRecords[1],before.pokemonRecords[1]);assert.ok(restored.players[1].pokemonIds.includes('unrelated'));assert.ok(restored.players[1].pokemonIds.includes(pokemon.id));
 const altered=structuredClone(s);altered.pokemonRecords[1].level++;assert.match(resources.reason(altered,patch),/exact retired/);
 const nextSession={id:'new-painter',sourceEventId:'new-painter',targetPlayerId:'a'};
 change.finalize(game,'a','Painter',nextSession,{sourceEventId:'new-painter',phase:'shop',now:'later'});
 assert.notEqual(game.state.classStateByPlayerId.a.classSmearglePokemonId,pokemon.id);assert.equal(game.state.pokemonRecords[1].status,'Removed');
});
test('Late Toolkit failure never commits a partial grant or Smeargle',t=>{
 const {game}=fixture();game.state.gym=5;change.replace(game.state,'a','Painter',{sourceEventId:'next',phase:'shop',now:'later'});
 const session={id:'failed',classInstanceId:game.state.players[0].trainerClassInstanceId},before=structuredClone(game);
 const grant=require('../token-inventory-grant'),original=grant.classGrant;let count=0;
 t.mock.method(grant,'classGrant',(...args)=>{if(++count===5)throw Error('catalog failure');return original(...args);});
 assert.throws(()=>require('../class-acquisition-prototype').obtain(game,game.state.players[0],session,'Painter','later'),/catalog failure/);assert.deepEqual(game,before);
});

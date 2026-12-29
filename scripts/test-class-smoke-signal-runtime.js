'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),api=require('../class-smoke-signal-runtime');
function state(){return {series:'Kanto',gym:3,phaseState:{'Kanto:G3':{currentPhase:'battle',battlePhase:{substep:'sabotage'}}},
 smokeSignalUses:[{playerId:'a',series:'Kanto',gym:3,sourceEffectId:'flame',protectedPokemonIds:['rival']}],players:[{id:'a',trainerClass:'Firebreather'}]};}
test('Smoke Signal consequence blocks every canonical Curse, but not ordinary Tokens',()=>{
 const contract=require('../token-effect-contract');
 for(const id of ['flame-curse','toxic-curse','iron-ball-curse','purge-curse','foresight-curse','knock-off-curse','haze-curse','silencing-curse','imprison-curse','devolve-token','inverse-candy'])
  assert.match(api.declarationReason(state(),'a',contract.definitionFor(id)),/Smoke Signal/,id);
 for(const id of ['immunity','rare-candy','steal-token'])assert.equal(api.declarationReason(state(),'a',contract.definitionFor(id)),'',id);
});
test('restriction is exact player/Gym/Sabotage and is not erased by changing Class',()=>{
 const s=state(),curse={tokenType:'curse'};assert.equal(api.declarationReason(s,'b',curse),'');
 s.players[0].trainerClass='Youngster';assert.ok(api.declarationReason(s,'a',curse));
 s.phaseState['Kanto:G3'].battlePhase.substep='teamPreview';assert.equal(api.declarationReason(s,'a',curse),'');
 s.gym=4;s.phaseState['Kanto:G4']={currentPhase:'battle',battlePhase:{substep:'sabotage'}};assert.equal(api.declarationReason(s,'a',curse),'');
});

'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const effects=require('../token-control-effects'),ace=require('../class-ace-runtime');
function state(){return {series:'Kanto',gym:3,players:[{id:'p',trainerClass:'Ace Trainer',trainerClassInstanceId:'original',inventory:[]}],
 classStateByPlayerId:{p:{className:'Ace Trainer',instanceId:'original',classAge:4,presence:2}},
 modifierInstances:[{id:'modifier',modifierId:'classless-gym',gymKey:'Kanto:G3',status:'active'}],lingeringStatuses:[]};}
test('Classless suppression retains Class identity and counters, leaves Perks alone, and follows its Gym lifecycle',()=>{
 const s=state(),before=structuredClone(s);
 assert.equal(effects.playerSystemSuppressed(s,'p','class'),true);
 assert.equal(effects.playerSystemSuppressed(s,'p','perks'),false);
 assert.equal(effects.playerSystemSuppressed(s,'missing','class'),false);
 assert.equal(ace.payout(s,s.players[0],1).classBadgePoints,0);
 assert.deepEqual(s,before);
 s.players[0].trainerClass='Rich Kid';s.players[0].trainerClassInstanceId='new';
 assert.equal(effects.playerSystemSuppressed(s,'p','class'),true,'Changing Class cannot evade a Gym-wide modifier');
 s.modifierInstances[0].status='expired';assert.equal(effects.playerSystemSuppressed(s,'p','class'),false);
 s.modifierInstances[0].status='active';assert.equal(effects.playerSystemSuppressed(s,'p','class'),true);
 s.gym=4;assert.equal(effects.playerSystemSuppressed(s,'p','class'),false);
});
test('Classless suppression uses the existing server team-access consumer',()=>{
 const s=state();s.players[0].trainerClass='Bug Catcher';s.players[0].trainerClassInstanceId='bug';
 s.pokemonRecords=[{id:'mon',name:'Gible',trainerId:'p',status:'Active',rosterType:'Active'}];
 const moves=()=>require('../server-team-rules').createAccess(s).legalMoveOptionsForPokemon(s.pokemonRecords[0],s.players[0]).map(m=>m.name);
 assert.equal(moves().includes('Sticky Web'),false);
 s.modifierInstances[0].status='expired';assert.ok(moves().includes('Sticky Web'));
});

test('Opening Presence exempts only the protected Trainer and only that Classless instance',()=>{
 const s=state();s.players.push({id:'rival',trainerClass:'Ace Trainer'});s.openingClassPresenceExemptions={modifier:['p']};
 assert.equal(effects.playerSystemSuppressed(s,'p','class'),false);assert.equal(effects.playerSystemSuppressed(s,'rival','class'),true);
 s.modifierInstances[0].id='replacement';assert.equal(effects.playerSystemSuppressed(s,'p','class'),true);
});

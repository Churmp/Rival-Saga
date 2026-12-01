'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const identity=require('../test-account-identity.js'),authority=require('../room-authority.js');
function fixture(){return {game:{id:'demo',members:[{userId:'host',role:'owner'},{userId:'demo-test-player-1',role:'player'},{userId:'human',role:'player',testAccount:true}],state:{testingTools:{freeMode:true},players:[{id:'bot',siteUserId:'demo-test-player-1'},{id:'human',siteUserId:'human'}]}},users:[{id:'demo-test-player-1',loginId:'demo-test-player-1',displayName:'Test Player 1',role:'player',gameIds:['demo'],passwordHash:''},{id:'human',passwordHash:'credential',role:'player',gameIds:['demo']}]};}
test('Generated passwordless room bots are controllable only by the Demo host',()=>{
 const {game,users}=fixture();identity.decorate(game,users);
 assert.deepEqual(authority.controlledTrainerIds(game,'host'),['bot']);
 assert.deepEqual(authority.controlledTrainerIds(game,'human'),['human']);
 assert.deepEqual(authority.controlledTrainerIds(game,''),[]);
 assert.equal(game.members[2].testAccount,undefined);
 game.state.testingTools.freeMode=false;
 assert.deepEqual(authority.controlledTrainerIds(game,'host'),[]);
});
test('Password registration, different room, renamed users and forged flags revoke bot access',()=>{
 for(const mutate of [u=>u.passwordHash='registered',u=>u.gameIds=['other'],u=>u.displayName='Real Player',u=>u.loginId='another',u=>u.role='admin']){
  const {game,users}=fixture();game.members[1].testAccount=true;mutate(users[0]);identity.decorate(game,users);
  assert.deepEqual(authority.controlledTrainerIds(game,'host'),[]);
 }
});

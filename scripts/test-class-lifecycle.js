"use strict";
const test=require('node:test'),assert=require('node:assert/strict');
const lifecycle=require('../class-lifecycle'),change=require('../class-change'),rebrand=require('../rebrand-acquisition');
function fixture(phase='start',gym=1){
 const game={version:1,members:[{userId:'host',role:'owner'}],state:{series:'Kanto',gym,currentPhase:phase,
   players:[{id:'a',siteUserId:'alice',trainerClass:'',inventory:[]},{id:'b',siteUserId:'bob',trainerClass:'Hiker',inventory:[]}],pokemonRecords:[],interactionEvents:[],lingeringStatuses:[],log:[]}};
 change.finalize(game,'a','Sage',{id:'source',sourceEventId:'source',targetPlayerId:'a'},{sourceEventId:'source',phase,now:'obtained'});return game;
}
for(const phase of ['start','action','battle-results','shop'])test(`Nine counted Gyms for ${phase} acquisition; source timing, not stored age, controls expiration`,()=>{
 const g=fixture(phase),s=g.state;s.players=s.players.slice(0,1);
 const pre=phase==='start';
 assert.equal(lifecycle.inspect(s,'a').ageAtGymStart,pre?1:0);
 s.currentPhase='start';
 const first=pre?1:2;
 for(let ordinal=first;ordinal<first+9;ordinal++){
  s.series=ordinal>9?'Johto':'Kanto';s.gym=ordinal>9?ordinal-9:ordinal;
  const before=structuredClone(s),next=lifecycle.beginGym(s,'begin-'+ordinal);assert.deepEqual(s,before);
  assert.equal(next.classStateByPlayerId.a.classAge,ordinal-first+1);
  assert.deepEqual(lifecycle.beginGym(JSON.parse(JSON.stringify(next)),'retry'),next);
 }
 s.series='Johto';s.gym=pre?1:2;s.classStateByPlayerId.a.classAge=0;
 assert.equal(lifecycle.inspect(s,'a').status,'expiration-due');assert.throws(()=>lifecycle.beginGym(s,'later'),/expiration/);
});
test('Lifetime supports mid-Series acquisition, custom Series order and missing history recovery without guesses',()=>{
 const s=fixture('shop',8).state;s.seriesOrder=['Kanto','Kalos'];s.series='Kalos';s.gym=8;
 assert.equal(lifecycle.inspect(s,'a').completedGyms,8);s.gym=9;assert.equal(lifecycle.inspect(s,'a').status,'expiration-due');
 for(const mutate of [s=>delete s.classStateByPlayerId.a,s=>s.classStateByPlayerId.a.obtainedGym=0,s=>s.classStateByPlayerId.a.instanceId='wrong',s=>s.series='unknown']){
  const copy=structuredClone(s);mutate(copy);assert.equal(lifecycle.inspect(copy,'a').status,'recovery-required');
 }
});
test('Forced lifetime wheel is source-bound, owner-controlled, reloadable and uses normal acquisition and layered undo',()=>{
 let g=fixture();g.state.series='Johto';g.state.gym=1;g.state.currentPhase='start';
 const before=structuredClone(g),opened=rebrand.openExpiredClass(g,'a','now');assert.deepEqual(g,before);g=opened.game;
 assert.equal(rebrand.openExpiredClass(g,'a','retry').duplicate,true);
 assert.equal(g.state.players[0].trainerClass,'Sage');assert.equal(g.state.players[0].inventory.length,0);
 const command=verb=>({command:verb,playerId:'a',sessionId:opened.session.id,requestId:verb,expectedVersion:g.version});
 assert.equal(rebrand.execute(g,'bob',command('roll'),'now').ok,false);
 assert.equal(rebrand.execute(g,'host',command('roll'),'now').ok,false);
 let result=rebrand.execute(g,'alice',command('roll'),'now');assert.equal(result.ok,true,result.error);g=JSON.parse(JSON.stringify(result.game));
 const session=g.state.classAcquisitions[0];assert.notEqual(session.rolls[0].result,'Sage');assert.notEqual(session.rolls[0].result,'Hiker');
 const wheel=require('../post-roll-rebrand').read(g,{sessionId:session.id});assert.equal(wheel.ownerPlayerId,'a');
 assert.equal(require('../post-roll-rebrand').canReroll(g,wheel,'a'),true);assert.equal(require('../post-roll-rebrand').canReroll(g,wheel,'b'),false);
 session.rolls[0].result='Firebreather';const reviewed=structuredClone(g),input=command('lock');
 result=rebrand.execute(g,'alice',input,'now');assert.equal(result.ok,true,result.error);g=result.game;
 assert.equal(g.state.players[0].trainerClass,'Firebreather');assert.equal(g.state.players[0].inventory.length,1);assert.equal(g.state.classStateByPlayerId.a.classAge,0);
 assert.equal(lifecycle.inspect(g.state,'a').ageAtGymStart,1);assert.equal(rebrand.execute(g,'alice',input,'retry').duplicate,true);
 const restored=rebrand.reverse(g,g.rebrandUndo.at(-1).id);assert.deepEqual(restored.state,reviewed.state);assert.equal(restored.state.classAcquisitions[0].status,'review');
});
test('Expiration refuses active-Gym, premature and untracked sources; aging refuses pending acquisitions',()=>{
 const g=fixture('action');assert.throws(()=>rebrand.openExpiredClass(g,'a','now'),/pre-Gym/);
 g.state.currentPhase='start';assert.throws(()=>rebrand.openExpiredClass(g,'a','now'),/not due/);
 g.state.classAcquisitions=[{status:'review'}];assert.throws(()=>lifecycle.beginGym(g.state,'now'),/Finish/);
});

test('Forced Class wheel permits its owner to spend a Reroll through the existing response flow',()=>{
 let g=fixture();g.state.series='Johto';g.state.gym=1;g.state.currentPhase='start';
 g.state.openingFlow={gymKey:'Johto:G1',stage:'pre-gym',currentPlayerId:'a'};
 g.state.players[0].inventory.push({id:'rr',name:'Reroll',type:'TOKEN',tokenDefinitionId:'reroll-token'});
 const opened=rebrand.openExpiredClass(g,'a','now');g=opened.game;
 const cmd=(verb,extra={})=>({command:verb,playerId:'a',sessionId:opened.session.id,requestId:verb,expectedVersion:g.version,...extra});
 g=rebrand.execute(g,'alice',cmd('roll'),'now').game;
 const input=cmd('reroll',{tokenId:'rr'}),r=rebrand.execute(g,'alice',input,'now');assert.equal(r.ok,true,r.error);g=r.game;
 assert.equal(g.state.players[0].inventory.length,0);assert.equal(g.state.classAcquisitions[0].rolls.length,1);
 assert.equal(rebrand.execute(g,'alice',input,'later').duplicate,true);
 g=require('./referee-response-fixture').passAll(g);
 const event=g.state.interactionEvents.find(e=>e.payload?.tokenId==='reroll-token');
 const resolved=require('../referee-resolution-command').apply(g,{requestId:'settle-reroll',expectedVersion:g.version,activityId:event.id,promptId:'event:'+event.id,playerId:'a'});
 assert.equal(resolved.ok,true,resolved.error);assert.equal(resolved.game.state.classAcquisitions[0].rolls.length,2);
 assert.equal(resolved.game.state.players[0].trainerClass,'Sage');
});

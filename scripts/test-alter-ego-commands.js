'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const corner=require('../game-corner-commands'),timing=require('../provisional-declaration-runtime'),undo=require('../undo-commands'),runtime=require('../perk-runtime'),copied=require('../copied-class-access');
const now='2026-12-30T15:00:00Z';
let n=0;
function run(g,command,extra={},user='actor'){const r=corner.execute(g,user,{command,playerId:'a',requestId:'ae-'+(++n),expectedVersion:g.version,...extra},now);assert.equal(r.ok,true,r.error);return r.game;}
function fixture(){
 const g={version:1,members:[{userId:'host',role:'owner'},{userId:'actor',role:'player'}],state:{series:'Kanto',gym:3,currentPhase:'action',phaseState:{},players:[{id:'a',siteUserId:'actor',name:'A',balance:10000,inventory:[],perks:[],trainerClass:'Fisherman',trainerClassInstanceId:'primary'}],classStateByPlayerId:{a:{className:'Fisherman',instanceId:'primary',classAge:2}},actionServiceSessions:[],log:[],pokemonRecords:[]}};
 const gym=timing.actionGymState(g.state,{create:true});gym.turnOrderPlayerIds=['a'];timing.reserveDestination(g.state,{playerId:'a',locationId:'gamecorner',serviceId:'gamecorner-visit',actionNumber:1,requestId:'reserve'},now);
 return run(g,'start');
}
const v=g=>g.state.actionServiceSessions[0],a=g=>v(g).alterEgo;
function flip(g,saved){g=run(g,'alter-ego-start');const replay=Object.values(g.alterEgoReplay)[0];assert.equal(replay.deck.length,12);assert.equal(Object.hasOwn(a(g),'deck'),false);replay.reveals[0]=saved;return run(JSON.parse(JSON.stringify(g)),'alter-ego-reveal',{cardIndex:0});}
function reverse(g){const d=g.undoFoundation.decisions.at(-1),r=undo.execute(g,'host',{command:'undo',decisionId:d.id,requestId:'undo-'+(++n),expectedVersion:g.version},now);assert.equal(r.ok,true,r.error);return r.game;}
const perk={kind:'perk',id:'secret-badge',name:'Secret Badge',tier:'C'};
test('Alter Ego server owns a full deck, funds entry, rejects foreign and invalid cards, retries and refunds',()=>{
 let g=fixture();const cmd={command:'alter-ego-start',playerId:'a',requestId:'paid',expectedVersion:g.version};
 assert.equal(corner.execute(g,'host',cmd,now).status,403);
 const r=corner.execute(g,'actor',cmd,now);assert.equal(r.ok,true,r.error);g=r.game;
 assert.equal(g.state.players[0].balance,9000);assert.equal(v(g).houseCredit,0);
 assert.equal(corner.execute(g,'actor',cmd,now).duplicate,true);
 const counts=Object.values(g.alterEgoReplay)[0].deck.reduce((m,x)=>(m[x]=(m[x]||0)+1,m),{});
 assert.deepEqual(counts,{'class-overlay':4,'perk-overlay':3,'identity-draft':1,'double-life':1,bust:3});
 assert.equal(corner.execute(g,'actor',{...cmd,command:'alter-ego-reveal',requestId:'bad',expectedVersion:g.version,cardIndex:12},now).status,400);
 assert.equal(corner.execute(g,'actor',{...cmd,command:'roulette-start',requestId:'busy',expectedVersion:g.version},now).status,409);
 const forged=structuredClone(g.state);forged.actionServiceSessions[0].alterEgo.stage='resolved';assert.ok(corner.snapshotConflict(g,forged));
 g=reverse(g);assert.equal(g.state.players[0].balance,10000);assert.equal(v(g).houseCredit,2000);
});
test('Alter Ego Class Overlay preserves primary identity, age, activates now and reverses exact secondary access',()=>{
 let g=flip(fixture(),{result:'class-overlay',className:'Rich Kid'});
 assert.equal(a(g).status,'completed');assert.equal(g.state.players[0].trainerClass,'Fisherman');assert.equal(g.state.classStateByPlayerId.a.classAge,2);
 assert.equal(copied.current(g.state,'a').className,'Rich Kid');assert.equal(g.state.classChangeRecords?.length||0,0);
 const next=structuredClone(g.state);next.gym=4;assert.equal(copied.current(next,'a'),null);
 g=reverse(g);assert.equal(a(g).stage,'cards');assert.equal(copied.current(g.state,'a'),null);
 g=run(g,'alter-ego-reveal',{cardIndex:0});assert.equal(copied.current(g.state,'a').className,'Rich Kid');
});
test('Alter Ego Perk Overlay and Double Life grant usable beyond-slot access and expire this Gym',()=>{
 for(const result of ['perk-overlay','double-life']){
  let g=flip(fixture(),{result,perk,...(result==='double-life'?{className:'Rich Kid'}:{})});
  assert.equal(runtime.has(g.state,'a','secret-badge'),true);
  const assignment=g.state.perkSystem.assignments[0];assert.equal(assignment.beyondSlots,true);assert.equal(assignment.alterEgoOverlay,true);
  if(result==='double-life')assert.equal(copied.current(g.state,'a').className,'Rich Kid');
  const expired=structuredClone(g.state);expired.gym=4;require('../temporary-vending-rules').applyDue(expired);
  assert.equal(runtime.has(expired,'a','secret-badge'),false);assert.deepEqual(expired.players[0].perks,[]);
  g=reverse(g);assert.equal(runtime.has(g.state,'a','secret-badge'),false);assert.equal(copied.current(g.state,'a'),null);
 }
});
test('Alter Ego Bust pays loss credit once and resumes the floor',()=>{
 let g=flip(fixture(),{result:'bust'});assert.equal(a(g).lossCredit,1000);assert.equal(v(g).houseCredit,1000);
 g=reverse(g);assert.equal(v(g).houseCredit,0);g=run(g,'alter-ego-reveal',{cardIndex:0});assert.equal(v(g).houseCredit,1000);
});
test('Identity Draft claims a permanent Class or Perk using canonical acquisition, rejects non-revealed choices and reverses',()=>{
 const choices=[{kind:'class',id:'Rich Kid',name:'Rich Kid'},{kind:'class',id:'Aroma Lady',name:'Aroma Lady'},perk,{kind:'perk',id:'sixth-man',name:'Sixth Man',tier:'C'}];
 for(const choiceId of ['Aroma Lady','secret-badge']){
  let g=flip(fixture(),{result:'identity-draft',choices});assert.equal(a(g).stage,'draft');assert.equal(a(g).choices.length,4);
  assert.equal(corner.execute(g,'actor',{command:'alter-ego-claim',playerId:'a',requestId:'invalid',expectedVersion:g.version,choiceId:'Fisherman'},now).status,409);
  g=run(g,'alter-ego-claim',{choiceId});assert.equal(a(g).status,'completed');
  if(choiceId==='Aroma Lady'){assert.equal(g.state.players[0].trainerClass,choiceId);assert.equal(g.state.classStateByPlayerId.a.classAge,0);}
  else{assert.equal(runtime.has(g.state,'a',choiceId),true);assert.ok(!g.state.perkSystem.assignments[0].beyondSlots);const next=structuredClone(g.state);next.gym++;assert.equal(runtime.has(next,'a',choiceId),true);}
  g=reverse(g);assert.equal(a(g).stage,'draft');assert.equal(g.state.players[0].trainerClass,'Fisherman');assert.equal(runtime.has(g.state,'a','secret-badge'),false);
 }
});

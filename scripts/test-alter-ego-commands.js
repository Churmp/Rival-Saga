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

const goated={kind:'perk',id:runtime.goatedId,name:'Call Of The Goated',tier:'A'};
test('Alter Ego Goated overlay waits for a legal species, grants linked Pokémon beyond slots, and undoes without losing the reveal',()=>{
 for(const result of ['perk-overlay','double-life']){
  let g=flip(fixture(),{result,perk:goated,...(result==='double-life'?{className:'Rich Kid'}:{})});
  assert.equal(a(g).stage,'overlay-setup');assert.ok(require('../alter-ego-commands').availablePerks(g.state,true).some(d=>d.id===goated.id));
  assert.equal(runtime.has(g.state,'a',goated.id),false);
  for(const extra of [{choiceId:goated.id},{choiceId:goated.id,destinationId:'not-a-species'},{choiceId:goated.id,destinationId:'Pikachu',replacementId:'fake'}]){
   const r=corner.execute(g,'actor',{command:'alter-ego-claim',playerId:'a',requestId:'bad-'+(++n),expectedVersion:g.version,...extra},now);
   assert.equal(r.ok,false);
  }
  g=run(JSON.parse(JSON.stringify(g)),'alter-ego-claim',{choiceId:goated.id,destinationId:'Pikachu'});
  const link=g.state.perkSystem.assignments[0],mon=g.state.pokemonRecords[0];
  assert.equal(link.linkedPokemonId,mon.id);assert.equal(link.beyondSlots,true);assert.equal(mon.name,'Pikachu');assert.equal(a(g).stage,'resolved');
  assert.equal(runtime.has(g.state,'a',goated.id),true);assert.throws(()=>require('../perk-goated').assertMovable(g.state,mon.id));
  assert.equal(g.state.rosterAcquisitions[0].pokemonId,mon.id);
  if(result==='double-life')assert.equal(copied.current(g.state,'a').className,'Rich Kid');
  g=reverse(g);assert.equal(g.state.pokemonRecords.length,0);assert.equal(a(g).stage,'overlay-setup');assert.equal(runtime.has(g.state,'a',goated.id),false);
  g=run(g,'alter-ego-claim',{choiceId:goated.id,destinationId:'Bulbasaur'});assert.equal(g.state.pokemonRecords[0].name,'Bulbasaur');
 }
});
test('Goated overlay Gym End removes exactly its linked roster record, clears draft, and produces reversible lifecycle evidence',()=>{
 let g=flip(fixture(),{result:'perk-overlay',perk:goated});g=run(g,'alter-ego-claim',{choiceId:goated.id,destinationId:'Pikachu'});
 const s=g.state,id=s.pokemonRecords[0].id;
 s.currentPhase='shop';s.phaseState={'Kanto:G3':{currentPhase:'shop',flowState:'shopping'}};
 s.teambuilder={buildsByPlayerId:{a:[{series:'Kanto',gym:3,slots:[{pokemonRecordId:id}]}]}};
 s.battleTeams={'Kanto:G3':{a:{selected:[id],locked:false}}};
 const before=structuredClone(g),patch={};s.phaseState['Kanto:G3'].flowState='endGym';
 require('../copied-perk-expiry').settle(g,before.state,patch,now);
 assert.equal(s.pokemonRecords[0].status,'Removed');assert.equal(s.pokemonRecords[0].unrecoverable,true);
 assert.equal(s.perkSystem.assignments[0].status,'expired');assert.equal(runtime.has(s,'a',goated.id),false);
 assert.equal(s.teambuilder.buildsByPlayerId.a[0].slots[0].pokemonRecordId,'');assert.deepEqual(s.battleTeams['Kanto:G3'].a.selected,['']);
 const expected=structuredClone(before.state);expected.phaseState=structuredClone(s.phaseState);
 assert.equal(require('../referee-lifecycle').merge(expected,patch),true);assert.deepEqual(expected,s);
 const decision=require('../referee-boundary-undo').capture(before,g,{id:'end',type:'gameflow-advance'},patch);assert.ok(decision);
 require('../referee-boundary-undo').reverse(g,decision,now);assert.equal(g.state.pokemonRecords[0].status,before.state.pokemonRecords[0].status);
 assert.equal(runtime.has(g.state,'a',goated.id),true);
});
test('Identity Draft Goated permanent acquisition survives Gym End and can be undone',()=>{
 let g=flip(fixture(),{result:'identity-draft',choices:[goated,perk]});
 g=run(g,'alter-ego-claim',{choiceId:goated.id,destinationId:'Pikachu'});assert.equal(g.state.pokemonRecords.length,1);
 assert.equal(g.state.perkSystem.assignments[0].beyondSlots,undefined);
 const next=structuredClone(g);next.state.gym++;assert.equal(runtime.has(next.state,'a',goated.id),true);
 g=reverse(g);assert.equal(g.state.pokemonRecords.length,0);assert.equal(a(g).stage,'draft');
});

test('Alter Ego privately pre-deals distinct overlay rewards and reveals eleven unordered missed faces after completion',()=>{
 let g=run(fixture(),'alter-ego-start');
 const replay=Object.values(g.alterEgoReplay)[0],dealt=structuredClone(replay.dealt);
 assert.equal(dealt.length,12);
 assert.deepEqual(dealt.map(card=>card.result),replay.deck);
 assert.equal(new Set(dealt.flatMap(card=>card.className?[card.className]:[])).size,5);
 assert.equal(new Set(dealt.flatMap(card=>card.perk?[card.perk.id]:[])).size,4);
 assert.equal(Object.hasOwn(a(g),'missedCards'),false);
 assert.equal(Object.hasOwn(a(g),'dealt'),false);
 const i=dealt.findIndex(card=>card.result==='class-overlay');
 g=run(JSON.parse(JSON.stringify(g)),'alter-ego-reveal',{cardIndex:i});
 assert.equal(a(g).className,dealt[i].className);
 assert.equal(a(g).missedCards.length,11);
 assert.ok(a(g).missedCards.every(card=>!Object.hasOwn(card,'index')&&!Object.hasOwn(card,'cardIndex')));
 const names=a(g).missedCards.flatMap(card=>card.className?[card.className]:[]);
 assert.equal(names.length,4);assert.ok(!names.includes(dealt[i].className));
 const missed=structuredClone(a(g).missedCards);
 g=reverse(g);assert.equal(Object.hasOwn(a(g),'missedCards'),false);
 g=run(g,'alter-ego-reveal',{cardIndex:i});assert.deepEqual(a(g).missedCards,missed);
});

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

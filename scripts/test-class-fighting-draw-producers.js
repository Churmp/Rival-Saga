'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fixture=require('./fighting-draw-producer-fixture');
const draw=require('../class-fighting-draw'),undo=require('../undo-commands'),trade=require('../transaction-commands'),hunt=require('../game-corner-commands');
let seq=0;
const bonuses=g=>g.state.pokemonRecords.filter(p=>p.acquisitionMetadata?.ability==='fighting-draw');
function run(api,g,user,body){const r=api.execute(g,user,{...body,requestId:'draw-producer-'+(++seq),expectedVersion:g.version},'now');assert.equal(r.ok,true,r.error);return JSON.parse(JSON.stringify(r.game));}
function reverse(g){return run(undo,g,'host',{command:'undo',decisionId:g.undoFoundation.decisions.findLast(d=>d.status==='available').id});}
function propose(g){return run(trade,g,'alice',{command:'offer',playerId:'a',draft:{fromPlayerId:'a',toPlayerId:'b',pokemon:[{pokemonRecordId:'mon-0'}],requested:{pokemon:[{pokemonRecordId:'mon-1'}]}}});}
function accept(g){return run(trade,g,'bob',{command:'accept',playerId:'b',transactionId:g.state.transactions[0].id});}
const claim=g=>run(hunt,g,'alice',{command:'hunt-claim',playerId:'a',offerIndex:0});
for(const secondary of [false,true])for(const kind of ['hunt','trade'])test('Fighting Draw '+kind+' '+secondary+': authoritative benefit, reload, dependency guards, parent undo and saved replay',()=>{
 let g=fixture(kind,{secondary});if(kind==='trade')g=propose(g);
 const before=structuredClone(g),body={...(kind==='hunt'?{command:'hunt-claim',playerId:'a',offerIndex:0}:{command:'accept',playerId:'b',transactionId:g.state.transactions[0].id}),requestId:'original',expectedVersion:g.version};
 const api=kind==='hunt'?hunt:trade,user=kind==='hunt'?'alice':'bob',r=api.execute(g,user,body,'now');assert.equal(r.ok,true,r.error);assert.deepEqual(g,before);g=JSON.parse(JSON.stringify(r.game));
 assert.equal(bonuses(g).length,kind==='hunt'?1:2);assert.equal(api.execute(g,user,body,'later').duplicate,true);
 const chosen=bonuses(g).map(p=>[p.trainerId,p.name]);
 assert.equal(bonuses(g).find(p=>p.trainerId==='a').acquisitionMetadata.classSourceKind,secondary?'secondary':'primary');
 for(const p of bonuses(g)){assert.equal(require('pokemon-showdown').Dex.species.get(p.name).types.includes('Fighting'),true);const tier=require('../team-form-rules').tierIndex(p.gameCornerMetadata.battleTierLabel);assert.ok(tier>=0&&tier<=require('../team-form-rules').tierIndex(require('../team-form-rules').gymNaturalTier(g.state)));}
 if(kind==='hunt'){
  assert.equal(g.state.pokemonRecords.find(p=>p.name==='Terrakion').effectBuffs.length,2);
  assert.equal(bonuses(g)[0].effectBuffs.length,0,'Hunt package training belongs only to its Legendary');
 }
 const decision=g.undoFoundation.decisions.at(-1),resolver=kind==='hunt'?require('../legendary-hunt-commands'):trade;
 const used=structuredClone(g);bonuses(used)[0].effectBuffs.push({id:'later',type:'levelBonus',amount:1});assert.ok(resolver.reason(used,decision));
 for(const field of ['teambuilder','previousBattleTeams','serverLockedTeams']){const selected=structuredClone(g);(field==='serverLockedTeams'?selected:selected.state)[field]={slots:[bonuses(g)[0].id]};assert.ok(resolver.reason(selected,decision));}
 assert.match(g.state.log[0].item,/Fighting Draw/);
 g=reverse(g);assert.deepEqual(g.state.pokemonRecords,before.state.pokemonRecords);assert.deepEqual(g.state.players,before.state.players);
 if(kind==='trade'){g=reverse(g);g=propose(g);}
 g=kind==='hunt'?claim(g):accept(g);assert.deepEqual(bonuses(g).map(p=>[p.trainerId,p.name]),chosen);
});
for(const kind of ['hunt','trade'])test('Fighting Draw '+kind+': acquisition income reverses once with its parent',()=>{
 let g=fixture(kind);g.state.modifierInstances=[{id:'bounty',modifierId:'type-bounty',gymKey:'Kanto:G3',status:'active',parameters:{types:['Fighting','Fire','Water']}}];
 if(kind==='trade')g=propose(g);const before=structuredClone(g);
 g=kind==='hunt'?claim(g):accept(g);const amounts=g.state.moneyLedger.filter(r=>r.sourceType==='type-bounty');assert.equal(amounts.length,kind==='hunt'?2:4);
 g=reverse(g);assert.deepEqual(g.state.players,before.state.players);assert.equal(g.state.moneyLedger?.length||0,0);
});
for(const kind of ['hunt','trade'])test('Fighting Draw '+kind+': failed bonus leaves the entire source untouched',()=>{
 let g=fixture(kind);if(kind==='trade')g=propose(g);
 for(const id of ['a','b'])for(const [i,p] of draw.pool({...g.state,pokemonRecords:[]},id).entries())g.state.pokemonRecords.push({id:id+'-all-'+i,name:p.name,trainerId:id,status:'Active',rosterType:'Active'});
 const before=structuredClone(g),api=kind==='hunt'?hunt:trade;
 const r=api.execute(g,kind==='hunt'?'alice':'bob',{...(kind==='hunt'?{command:'hunt-claim',playerId:'a',offerIndex:0}:{command:'accept',playerId:'b',transactionId:g.state.transactions[0].id}),requestId:'exhausted',expectedVersion:g.version},'now');
 assert.equal(r.ok,false);assert.match(r.error,/No eligible Fighting Draw/);assert.deepEqual(g,before);
});
test('Fighting Draw trades: offers and declines grant nothing; non-Fighting and bonus Pokémon do not trigger it',()=>{
 for(const mode of ['decline','non-fighting','bonus']){
  let g=fixture('trade');if(mode==='non-fighting')for(const p of g.state.pokemonRecords)p.name=p.currentSpecies='Pikachu';
  if(mode==='bonus')for(const p of g.state.pokemonRecords)p.acquisitionMetadata={ability:'fighting-draw'};
  g=propose(g);assert.equal(bonuses(g).length,mode==='bonus'?2:0);
  g=mode==='decline'?run(trade,g,'bob',{command:'decline',playerId:'b',transactionId:g.state.transactions[0].id}):accept(g);
  assert.equal(g.state.pokemonRecords.length,2);assert.ok(!g.fightingDrawReplay);
 }
});
for(const kind of ['hunt','trade'])test('Fighting Draw '+kind+': recipient authority and suppressed Class remain enforced',()=>{
 let g=fixture(kind);if(kind==='trade')g=propose(g);
 const api=kind==='hunt'?hunt:trade,body={...(kind==='hunt'?{command:'hunt-claim',playerId:'a',offerIndex:0}:{command:'accept',playerId:'b',transactionId:g.state.transactions[0].id}),requestId:'authority',expectedVersion:g.version};
 const before=structuredClone(g);assert.equal(api.execute(g,kind==='hunt'?'bob':'alice',body,'now').status,403);assert.deepEqual(g,before);
 g.state.modifierInstances=[{id:'classless',modifierId:'classless-gym',gymKey:'Kanto:G3',status:'active'}];
 const r=api.execute(g,kind==='hunt'?'alice':'bob',body,'now');assert.equal(r.ok,true,r.error);assert.equal(bonuses(r.game).length,0);
});
test('Fighting Draw trades: same exact Pokémon refreshes history without rewarding the same trainer twice',()=>{
 let g=fixture('trade');
 function transfer(from,to,id){
  const user=id=>id==='a'?'alice':'bob';
  g=run(trade,g,user(from),{command:'offer',playerId:from,draft:{fromPlayerId:from,toPlayerId:to,pokemon:[{pokemonRecordId:id}]}});
  g=run(trade,g,user(to),{command:'accept',playerId:to,transactionId:g.state.transactions[0].id});
 }
 transfer('a','b','mon-0');transfer('b','a','mon-0');transfer('a','b','mon-0');
 assert.equal(bonuses(g).length,2);assert.equal(Object.keys(g.fightingDrawReplay).length,2);
 assert.equal(g.state.rosterAcquisitions.filter(r=>r.pokemonId==='mon-0'&&r.playerId==='b').length,2);
 g=reverse(g);g=accept(g);assert.equal(bonuses(g).length,2);assert.equal(g.undoFoundation.decisions.at(-1).fightingDraws,undefined);
});
const lucky=require('../perk-lucky-break'),draws=require('../trade-fighting-draw');
function doubleTrade(school=false){
 let g=fixture('trade');
 g.state.pokemonRecords[1].trainerId='a';
 g.state.players[1].perks=['Lucky Break',...(school?['Trade School']:[])];
 g=run(trade,g,'alice',{command:'offer',playerId:'a',draft:{fromPlayerId:'a',toPlayerId:'b',pokemon:[{pokemonRecordId:'mon-0'},{pokemonRecordId:'mon-1'}]}});
 return accept(g);
}
const peek=g=>draws.view(g,['b']);
const respond=(g,choice)=>({command:draws.type,playerId:'b',transactionId:peek(g).tradeId,stepId:peek(g).stepId,choice});
const choose=(g,choice)=>run(trade,g,'bob',respond(g,choice));
for(const slot of [0,1])for(const keep of ['original','reroll'])test('Fighting Draw trades · Lucky Break slot '+slot+' · '+keep,()=>{
 let g=doubleTrade(),first=peek(g);
 assert.equal(bonuses(g).length,0);
 assert.equal(draws.view(g,['a']),undefined);
 assert.equal(Object.keys(g.fightingDrawReplay).length,1);
 assert.ok(!JSON.stringify(g.state.interactionEvents).includes(first.name));
 assert.ok(!['Mankey','Machop'].includes(first.name));
 assert.ok(g.state.pokemonRecords.every(p=>p.trainerId==='b'));
 assert.ok(lucky.availableForPlayer(g.state,'b'));
 const stale=respond(g,'pass');
 if(slot){
   g=choose(g,'pass');
   assert.equal(bonuses(g)[0].name,first.name);
   assert.equal(Object.keys(g.fightingDrawReplay).length,2);
   assert.notEqual(first.name,peek(g).name);
   assert.ok(lucky.availableForPlayer(g.state,'b'));
   assert.equal(trade.execute(g,'bob',{...stale,requestId:'stale',expectedVersion:g.version},'now').ok,false);
 }
 const original=peek(g),cmd={...respond(g,'compare'),expectedVersion:g.version,requestId:'compare'};
 assert.equal(trade.execute(g,'alice',cmd,'now').status,403);
 const r=trade.execute(g,'bob',cmd,'now');assert.ok(r.ok,r.error);g=JSON.parse(JSON.stringify(r.game));
 assert.ok(trade.execute(g,'bob',cmd,'now').duplicate);
 assert.equal(trade.execute(g,'bob',{...cmd,choice:'pass'},'now').status,409);
 const extra=peek(g).reroll;
 assert.ok(extra&&extra!==original.name&&!g.state.pokemonRecords.some(p=>p.name===extra));
 assert.ok(!lucky.availableForPlayer(g.state,'b'));
 assert.equal(bonuses(g).length,slot);
 assert.equal(Object.keys(g.fightingDrawReplay).length,slot+1);
 assert.equal(trade.execute(g,'bob',{...respond(g,'pass'),requestId:'skip',expectedVersion:g.version},'now').status,409);
 assert.equal(trade.execute(g,'bob',{...respond(g,'compare'),requestId:'again',expectedVersion:g.version},'now').status,409);
 g=choose(g,keep);
 assert.equal(peek(g),undefined);
 assert.equal(bonuses(g).length,2);
 assert.equal(bonuses(g)[slot].name,keep==='original'?original.name:extra);
 assert.equal(new Set(g.state.pokemonRecords.map(p=>p.name)).size,4);
 assert.equal(g.state.rosterAcquisitions.length,4);
 for(const id of ['mon-0','mon-1'])assert.ok(require('../acquisition-history').rewarded(g.state,'b',id,'fighting-draw'));
 const winners=bonuses(g).map(p=>p.name);
 g=reverse(g);assert.equal(peek(g).reroll,extra);
 g=reverse(g);assert.deepEqual(peek(g),original);assert.ok(lucky.availableForPlayer(g.state,'b'));
 if(slot)g=reverse(g);
 g=reverse(g);
 assert.equal(g.state.pokemonRecords.length,2);assert.ok(g.state.pokemonRecords.every(p=>p.trainerId==='a'));
 g=accept(g);assert.equal(peek(g).name,first.name);
 if(slot)g=choose(g,'pass');
 g=choose(g,'compare');assert.equal(peek(g).reroll,extra);
 g=choose(g,keep);assert.deepEqual(bonuses(g).map(p=>p.name),winners);
});
test('Fighting Draw trades · two passes preserve the use, then Trade School opens for the originals',()=>{
 let g=doubleTrade(true);
 assert.equal(g.state.interactionEvents.some(e=>e.sourceType==='trade-school'),false);
 const forged=structuredClone(g.state);forged.interactionEvents=[];
 assert.match(trade.snapshotConflict(g,forged),/Fighting Draw/);
 g=choose(choose(g,'pass'),'pass');
 assert.ok(lucky.availableForPlayer(g.state,'b'));
 assert.equal(bonuses(g).length,2);
 assert.equal(g.state.interactionEvents[0].sourceType,'trade-school');
 assert.deepEqual(g.state.transactions[0].tradeSchool.b.pokemonIds,['mon-0','mon-1']);
 g=run(trade,g,'bob',{command:'trade-school',choice:'grant',transactionId:g.state.transactions[0].id,pokemonId:'mon-1',playerId:'b'});
 g=reverse(reverse(g));assert.ok(peek(g));assert.equal(bonuses(g).length,1);
});
test('Fighting Draw trades · each side sees its own offer and bonus income reverses once',()=>{
 let g=fixture('trade');
 for(const p of g.state.players)p.perks=['Lucky Break'];
 g.state.modifierInstances=[{id:'bounty',modifierId:'type-bounty',gymKey:'Kanto:G3',status:'active',parameters:{types:['Fighting','Fire','Water']}}];
 g=accept(propose(g));
 assert.ok(peek(g));assert.equal(draws.view(g,['a']),undefined);
 const balances=g.state.players.map(p=>p.balance);
 g=choose(choose(g,'compare'),'original');
 assert.equal(peek(g),undefined);
 const a=draws.view(g,['a']);assert.ok(a&&!a.reroll);
 assert.ok(lucky.availableForPlayer(g.state,'a'));assert.ok(!lucky.availableForPlayer(g.state,'b'));
 g=run(trade,g,'alice',{command:draws.type,playerId:'a',stepId:a.stepId,transactionId:a.tradeId,choice:'pass'});
 assert.equal(bonuses(g).length,2);
 assert.ok(g.state.players.every((p,i)=>p.balance>balances[i]));
 g=reverse(reverse(reverse(g)));
 assert.deepEqual(g.state.players.map(p=>p.balance),balances);
 assert.equal(bonuses(g).length,0);
 g=reverse(g);
 assert.deepEqual(g.state.players.map(p=>p.balance),[10000,10000]);
});
test('Fighting Draw trades · a short pool rejects the whole trade before any offers',()=>{
 let g=fixture('trade');g.state.players[1].perks=['Lucky Break'];
 g.state.pokemonRecords[1].trainerId='a';
 for(const p of draw.pool(g.state,'b').filter(p=>!['Mankey','Machop'].includes(p.name)).slice(1)){
   g.state.pokemonRecords.push({id:'owned-'+p.id,name:p.name,trainerId:'b',status:'Active',rosterType:'Active'});
 }
 g=run(trade,g,'alice',{command:'offer',playerId:'a',draft:{fromPlayerId:'a',toPlayerId:'b',pokemon:[{pokemonRecordId:'mon-0'},{pokemonRecordId:'mon-1'}]}});
 const before=structuredClone(g);
 const r=trade.execute(g,'bob',{command:'accept',playerId:'b',transactionId:g.state.transactions[0].id,requestId:'short',expectedVersion:g.version},'now');
 assert.equal(r.status,409);assert.match(r.error,/No eligible Fighting Draw/);assert.deepEqual(g,before);
});
test('Fighting Draw trades · undo allows a different first winner without duplicating or fishing the later bonus',()=>{
 let g=doubleTrade();
 const compared=choose(g,'compare');
 const rival=peek(compared).reroll;
 const taken=choose(compared,'reroll');
 const second=bonuses(taken)[1];
 assert.equal(bonuses(taken)[0].name,rival);
 assert.notEqual(second.name,rival);
 const back=reverse(taken);
 const changed=choose(back,'original');
 const names=bonuses(changed).map(p=>p.name);
 assert.equal(names[0],peek(g).name);assert.notEqual(names[0],names[1]);
 assert.deepEqual(bonuses(choose(reverse(changed),'reroll')).map(p=>p.name),[rival,second.name]);
 const forfeited=choose(reverse(reverse(changed)),'pass');
 assert.equal(peek(forfeited).name,names[1]);
 assert.ok(lucky.availableForPlayer(forfeited.state,'b'));
});
test('Fighting Draw trades · a later bonus choice cannot erase a separate Flying acquisition from this trade',()=>{
 let g=fixture('trade');
 require('./double-major-test-fixture')(g.state,'b','Birdkeeper');
 g.state.players[1].perks=['Lucky Break'];
 Object.assign(g.state.pokemonRecords[1],{trainerId:'a',name:'Pidgey',currentSpecies:'Pidgey'});
 g=run(trade,g,'alice',{command:'offer',playerId:'a',draft:{fromPlayerId:'a',toPlayerId:'b',pokemon:[{pokemonRecordId:'mon-0'},{pokemonRecordId:'mon-1'}]}});
 const accepted=accept(g),kept=choose(choose(accepted,'compare'),'original');
 const offers=require('../acquisition-reward-choices').offers(kept,'b',true);
 assert.ok(offers.some(o=>o.pokemonId==='mon-1'));
});
test('Fighting Draw trades: all incoming Pokémon enter before bonus pools are computed',()=>{
 let g=fixture('trade');g.state.pokemonRecords[1].trainerId='a';
 g=run(trade,g,'alice',{command:'offer',playerId:'a',draft:{fromPlayerId:'a',toPlayerId:'b',pokemon:[{pokemonRecordId:'mon-0'},{pokemonRecordId:'mon-1'}]}});g=accept(g);
 assert.equal(bonuses(g).length,2);const names=g.state.pokemonRecords.filter(p=>p.trainerId==='b').map(p=>p.name);assert.equal(new Set(names).size,names.length);
 g=reverse(g);assert.equal(g.state.pokemonRecords.length,2);assert.ok(g.state.pokemonRecords.every(p=>p.trainerId==='a'));
});

const roster=require('../roster-commands'),picks=require('../class-bonus-choice'),choices=require('../acquisition-reward-choices');
const decide=(g,choice)=>run(roster,g,'bob',{command:picks.type,playerId:'b',stepId:picks.view(g,['b']).stepId,choice});
for(const primary of ['Birdkeeper','Blackbelt'])for(const spendFirst of [true,false])test('Trade Hawlucha · '+primary+' primary · spend on '+(spendFirst?'Fighting Draw':'Flock Bonus'),()=>{
 let g=fixture('trade'),s=g.state;
 s.players[1].perks=['Lucky Break'];
 s.players[1].trainerClass=s.classStateByPlayerId.b.className=primary;
 require('./double-major-test-fixture')(s,'b',primary==='Birdkeeper'?'Blackbelt':'Birdkeeper');
 s.pokemonRecords[0].name=s.pokemonRecords[0].currentSpecies='Hawlucha';
 g=run(trade,g,'alice',{command:'offer',playerId:'a',draft:{fromPlayerId:'a',toPlayerId:'b',pokemon:[{pokemonRecordId:'mon-0'}]}});
 const before=g;
 g=accept(g);
 const first=peek(g),sourceId=g.undoFoundation.decisions.at(-1).id;
 const take={command:'acquisition-flock',sourceId,pokemonId:'mon-0',playerId:'b',choice:'take'};
 assert.deepEqual(choices.offers(g,'b',true),[]);
 assert.equal(roster.execute(g,'bob',{...take,requestId:'early',expectedVersion:g.version},'now').status,409);
 assert.ok(!g.flockBonusReplay);
 g=spendFirst?choose(choose(g,'compare'),'original'):choose(g,'pass');
 assert.equal(bonuses(g)[0].name,first.name);
 assert.ok(choices.offers(g,'b',true).some(r=>r.pokemonId==='mon-0'&&r.sourceId===sourceId));
 g=run(roster,g,'bob',take);
 assert.equal(require('../class-flock-bonus').available(g,'b'),false);
 if(spendFirst)assert.equal(picks.view(g,['b']),undefined);
 else{
   assert.equal(picks.view(g,['a']),undefined);
   g=decide(g,'compare');
   const second=picks.view(g,['b']);
   assert.ok(![second.name,second.reroll].includes(first.name));
   g=decide(g,'reroll');
   assert.ok(g.state.pokemonRecords.some(p=>p.name===second.reroll));
 }
 assert.equal(g.state.pokemonRecords.length,4);
 assert.equal(lucky.availableForPlayer(g.state,'b'),false);
 while(g.undoFoundation.decisions.filter(d=>d.status==='available').length>1)g=reverse(g);
 assert.deepEqual(g.state.pokemonRecords,before.state.pokemonRecords);
 assert.equal(peek(accept(g)).name,first.name);
});
test('Bonus undo permits sparse phase hydration and rejects flow changes and completed history',()=>{
 const key='Kanto:G3',base={currentPhase:'action',flowState:'takingActions'},d={series:'Kanto',gym:3,phaseState:{[key]:base}};
 const check=extra=>picks.hydratedPhase({phaseState:{[key]:{...base,series:'Kanto',gym:3,...extra}}},d);
 assert.equal(check({}),true);
 assert.equal(check({flowState:'finished'}),false);
 base.battlePhase={};
 assert.equal(check({battlePhase:{revisionWindows:[],revisionOperations:[]}}),true);
 assert.equal(check({battlePhase:{revisionWindows:[{id:'actual'}],revisionOperations:[]}}),false);
 assert.equal(check({phaseHistory:[{series:'Kanto',gym:3,phase:'action',completedAt:'now'}]}),false);
});

test('Hunt cannot reroll its package but the subsequent Fighting Draw belongs to the trainer',()=>{
 const original=fixture('hunt');
 original.state.players[0].perks=['Lucky Break'];
 let g=claim(original);
 const first=picks.view(g,['a']).name;
 assert.equal(g.state.pokemonRecords.length,1);
 for(const choice of ['compare','reroll'])g=run(roster,g,'alice',{command:picks.type,playerId:'a',stepId:picks.view(g,['a']).stepId,choice});
 assert.notEqual(bonuses(g)[0].name,first);
 assert.equal(g.state.pokemonRecords.find(p=>p.name==='Terrakion').effectBuffs.length,2);
 g=reverse(reverse(reverse(g)));
 assert.deepEqual(g.state.pokemonRecords,original.state.pokemonRecords);
 assert.equal(picks.view(claim(g),['a']).name,first);
});
test('Parlay keeps the chosen Flying reward and offers Lucky Break on Flock Bonus',()=>{
 const g=fixture('trade'),s=g.state;
 s.currentPhase='battle-results';
 s.phaseState['Kanto:G3']={currentPhase:'battle-results',flowState:'gymPayout'};
 s.players[1].trainerClass=s.classStateByPlayerId.b.className='Gambler';
 s.players[1].perks=['Lucky Break'];
 require('./double-major-test-fixture')(s,'b','Birdkeeper');
 g.gymPayments={payments:[{id:'paid',gymKey:'Kanto:G3',gamblerRewards:[{playerId:'b',source:{kind:'primary',instanceId:'belt-b'},choices:[{id:'pidgey',name:'Pidgey',tier:'LC'}]}]}]};
 const after=run({execute:require('../class-gambler-rewards').claim},g,'bob',{playerId:'b',paymentId:'paid',speciesId:'pidgey',useFlockBonus:true});
 assert.equal(after.state.pokemonRecords.length,3);
 const result=decide(decide(after,'compare'),'original');
 assert.ok(result.state.pokemonRecords.some(p=>p.name==='Pidgey'));
 assert.equal(result.state.pokemonRecords.length,4);
 assert.deepEqual(reverse(reverse(reverse(result))).state.pokemonRecords,s.pokemonRecords);
});

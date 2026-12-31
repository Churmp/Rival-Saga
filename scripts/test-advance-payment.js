'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),A=require('../advance-payment');
const roll={id:'award',gateId:'risk',sliceId:'advance-payment',playerId:'a',riskMode:'reward',sliceAcceptedAt:'now',rewardStatus:'pending'};
const fixture=()=>({series:'Kanto',gym:8,seriesOrder:['Kanto','Johto'],players:[{id:'a',balance:1000},{id:'b',balance:2000}],moneyLedger:[],lingeringStatuses:[]});
test('Advance Payment prepares exactly $40,000 and a source status without mutating input',()=>{
 const s=fixture(),before=structuredClone(s),r=A.award(s,roll,'now');assert.deepEqual(s,before);assert.equal(r.patch.payment.after,41000);assert.equal(r.patch.advancePayment.money.amount,40000);
 assert.throws(()=>A.award(r.state,roll,'now'),/already/);assert.equal(A.active(r.state,'a').length,0);
});
test('Advance Payment covers the next four Gyms, including Series transition and reload',()=>{
 const r=A.award(fixture(),roll,'now'),s=JSON.parse(JSON.stringify(r.state));
 for(const [series,gym,expected] of [['Kanto',8,0],['Kanto',9,1],['Johto',1,1],['Johto',2,1],['Johto',3,1],['Johto',4,0]]){Object.assign(s,{series,gym});assert.equal(A.active(s,'a').length,expected,series+gym);assert.equal(A.active(s,'b').length,0);}
});
test('Each overlapping award grants unreduced cash and retains independent provenance',()=>{
 let s=A.award(fixture(),roll,'now').state;s.gym=9;s.players=s.players.map(p=>({...p}));s.players[0].balance=41000;
 const r=A.award(s,{...roll,id:'second'},'later');assert.equal(r.patch.payment.after,81000);s=r.state;s.series='Johto';s.gym=1;assert.equal(A.active(s,'a').length,2);s.gym=4;assert.equal(A.active(s,'a').length,1);
});
test('Award undo requires unchanged payment, source status and award Gym',()=>{
 const r=A.award(fixture(),roll,'now');r.state.players=r.state.players.map(p=>({...p,balance:p.id==='a'?41000:p.balance}));assert.equal(A.reason(r.state,r.patch),'');
 const restored=A.reverse(r.state,r.patch);assert.equal(restored.moneyLedger.length,0);assert.equal(restored.lingeringStatuses.length,0);
 r.state.players[0].balance--;assert.ok(A.reason(r.state,r.patch));r.state.players[0].balance++;r.state.gym++;assert.ok(A.reason(r.state,r.patch));
});

test('Income is halved once, rounded down to $50; committed outgoings remain exact',()=>{
 const C=require('../cash-income'),s=A.award(fixture(),roll,'now').state;s.gym=9;
 for(const [gross,net] of [[101,50],[115,50],[9,0],[4000,2000],[0,0],[-101,-101]])assert.equal(C.quote(s,'a',gross).amount,net);
 s.lingeringStatuses.push({...s.lingeringStatuses[0],id:'overlap'});assert.equal(C.quote(s,'a',1000).amount,500);assert.equal(C.quote(s,'b',101).amount,100);
});
test('Global $50 rounding quotes costs, income, free, discounts and exact historical reversals',()=>{
 const C=require('../cash-income'),s=fixture();
 for(const [raw,up,down] of [[0,0,0],[1,50,0],[49,50,0],[50,50,50],[51,100,50],[562.5,600,550],[750,750,750]]){
  assert.equal(C.roundCost(raw),up);assert.equal(C.roundIncome(raw),down);
 }
 assert.deepEqual(C.purchasePrice(750,187.5),{finalPrice:600,discount:150});
 assert.deepEqual(C.purchasePrice(750,750),{finalPrice:0,discount:750});
 assert.equal(C.payment(625,562,C.activationCost).balanceAfter,25);
 assert.throws(()=>C.payment(575,562,C.activationCost),/Insufficient/);
 assert.equal(C.quote(s,'a',115).amount,100);
 assert.equal(C.quote(s,'a',115,{exact:true}).amount,115);
 assert.equal(C.quote(s,'a',-115).amount,-115);
});
test('Production Advance Payment claim authorizes, persists, retries and reverses its exact award',()=>{
 let g=require('./pandaemonium-test-fixture').fixture('risk',3,'advance-payment');g.state.players.forEach(p=>p.balance=1000);const api=require('../victory-road-rewards'),id=g.victoryRoad.rolls[0].id;
 const command=(command,choices)=>({command,...(choices===undefined?{}:{choices}),playerId:'a',rollId:id,expectedVersion:g.version,requestId:command});
 assert.equal(api.execute(g,'b',command('choose-risk',[{mode:'reward'}]),'now').ok,false);
 let r=api.execute(g,'a',command('choose-risk',[{mode:'reward'}]),'now');assert.equal(r.ok,true,r.reason);g=r.game;
 const c=command('claim',[]);r=api.execute(g,'a',c,'now');assert.equal(r.ok,true,r.reason);g=JSON.parse(JSON.stringify(r.game));assert.equal(g.state.players.find(p=>p.id==='a').balance,41000);assert.equal(api.execute(g,'a',c,'now').duplicate,true);
 const forged=structuredClone(g.state);forged.lingeringStatuses=[];assert.match(api.snapshotConflict(g,forged),/Advance Payment/);
 const edited=structuredClone(g.state);edited.players.find(p=>p.id==='a').balance++;
 assert.match(api.snapshotConflict(g,edited),/balance commands/);
 assert.match(api.snapshotConflict(g,edited,{undoDecision:{status:'available'}}),/balance commands/);
 const undoDecision={type:'undoRouteStart',status:'available'};
 const correcting={...g,undoFoundation:{decisions:[undoDecision]}};
 edited.moneyLedger=edited.moneyLedger.filter(row=>row.sourceType!=='victory-road');
 edited.players.find(p=>p.id==='a').balance=1000;
 assert.match(api.snapshotConflict(correcting,edited,{undoDecision}),/balance commands/);
 r=api.execute(g,'host',{...command('undo-reward',undefined),requestId:'undo'},'now');assert.equal(r.ok,true,r.reason);assert.equal(r.game.state.players.find(p=>p.id==='a').balance,1000);assert.equal(r.game.state.lingeringStatuses.some(s=>s.type==='advance-payment'),false);
});
test('Server lifecycle retains future penalty and expires it after four covered Gyms',()=>{
 const s=A.award(fixture(),roll,'now').state,L=require('../referee-lifecycle');s.phaseState={'Kanto:G8':{currentPhase:'battle-results'}};L.settle(s,'now');assert.equal(s.lingeringStatuses[0].status,'active');
 s.series='Johto';s.gym=3;s.phaseState['Johto:G3']={currentPhase:'shop'};L.settle(s,'later');assert.equal(s.lingeringStatuses[0].status,'active');
 s.gym=4;s.phaseState['Johto:G4']={currentPhase:'start'};L.settle(s,'expiry');assert.equal(s.lingeringStatuses[0].status,'expired');
});

test('Fisherman duplicate bonus reduces once',()=>{
 const s=fixture();require('./advance-payment-fixture')(s,'a');require('./fisherman-class-fixture')(s);s.pokemonRecords=[{id:'mon',name:'Magikarp',trainerId:'a',status:'Active',rosterType:'Active'}];
 const r={playerId:'a',resultId:'catch',currentRevision:1,revisions:[{revisionNumber:1,types:['Water'],displayName:'Magikarp'}]},f=require('../fisherman-route');f.reward(s,r,'now');assert.equal(s.players[0].balance,1250);f.reward(s,r,'again');assert.equal(s.players[0].balance,1250);
});

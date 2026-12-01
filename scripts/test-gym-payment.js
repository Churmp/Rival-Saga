'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{createHash}=require('node:crypto');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'saga-payment-'));fs.mkdirSync(path.join(root,'games'));
fs.writeFileSync(path.join(root,'users.json'),JSON.stringify({users:['host','guest'].map(id=>({id,loginId:id,displayName:id,role:'player',gameIds:[],passwordSalt:'test',passwordHash:createHash('sha256').update('test:password').digest('hex')}))}));
process.env.RIVAL_SAGA_DATA_DIR=root;
const {server}=require('../server'),store=require('../game-record-store').createStore();
let origin;const cookies={};
const read=id=>require('../game-record-store').createStore().read(path.join(root,'games',id+'.json'));
function seed(id,gym=1,modify=()=>{}) {
  const players=Array.from({length:5},(_,i)=>({id:'p'+i,name:'Player '+i,balance:1000,sagaPoints:0,momentum:0,badgePoints:2,inventory:[],siteUserId:i===0?'host':''}));
  const g={id,name:id,version:1,status:'active',activity:[],members:[{userId:'host',role:'owner'}],state:{series:'Kanto',gym,currentPhase:'battle-results',phaseState:{[`Kanto:G${gym}`]:{currentPhase:'battle-results',flowState:'gymPayout'}},players,battleRecords:[],gymResults:[],pokemonRecords:[],interactionEvents:[],lingeringStatuses:[],moneyLedger:[],log:[],transactions:[]}};
  for(let i=0;i<5;i++)for(let j=i+1;j<5;j++)g.state.battleRecords.push({id:`b${i}${j}`,series:'Kanto',gym,player1Id:'p'+i,player2Id:'p'+j,winnerId:'p'+i,player1Differential:2,player2Differential:-2});
  modify(g);store.write(path.join(root,'games',id+'.json'),g);return g;
}
async function request(route,body,user='host',method='POST') {
  const r=await fetch(origin+route,{method,headers:{'content-type':'application/json',...(cookies[user]?{cookie:cookies[user]}:{})},body:body?JSON.stringify(body):undefined});
  return {status:r.status,body:await r.json(),cookie:r.headers.get('set-cookie')};
}
const pay=(id,extra={},user='host')=>{const g=read(id);return request(`/api/games/${id}/gym-payment`,{command:'pay',gymKey:`Kanto:G${g.state.gym}`,requestId:'payment',expectedVersion:g.version,...extra},user);};
const undo=(id,extra={},user='host')=>pay(id,{command:'undo',paymentId:read(id).gymPayments.payments[0].id,requestId:'reverse',...extra},user);

test('All In completed-Gym timer persists through payment, retry and exact correction',async()=>{
 const initial=seed('all-in-payment',3,g=>{
  g.state.gymResults=[{id:'prior',series:'Kanto',gym:2,finalizedAt:'earlier'}];
  g.state.lingeringStatuses=[{id:'all',type:'arena-trap',status:'active',series:'Kanto',gym:1,sourceType:'victory-road',payload:{allIn:true,coveredGyms:2,completedGymKeys:['Kanto:G2']}}];
 });
 assert.equal((await pay('all-in-payment')).status,200);let g=read('all-in-payment');
 assert.equal(g.state.lingeringStatuses[0].status,'expired');
 assert.deepEqual(g.state.lingeringStatuses[0].payload.completedGymKeys,['Kanto:G2','Kanto:G3']);
 assert.equal((await pay('all-in-payment')).body.duplicate,true);
 assert.equal((await undo('all-in-payment')).status,200);g=read('all-in-payment');
 assert.deepEqual(g.state.lingeringStatuses,initial.state.lingeringStatuses);
 assert.equal((await undo('all-in-payment')).body.duplicate,true);
});

test('Risk challenges settle in authoritative payment and correction refunds exactly once',async()=>{
 const initial=seed('risk-challenges',2,g=>{
  g.state.lingeringStatuses=['bounty-hunter','ironman-contract'].map(type=>({id:type,type,status:'active',sourceType:'victory-road',sourceEffectId:type,targetPlayerId:'p0',series:'Kanto',gym:1,payload:{rivalPlayerId:'p1'}}));
  g.state.pokemonRecords=[0,1,2].map(i=>({id:'iron'+i,trainerId:'p0',effectBuffs:[]}));
  g.state.battleTeams={'Kanto:G2':{p0:{locked:true,lockedSlots:g.state.pokemonRecords.map(p=>({pokemonRecordId:p.id}))}}};
 });
 assert.equal((await pay('risk-challenges')).status,200);let g=read('risk-challenges');
 assert.equal(g.state.players[0].balance,15000);assert.equal(g.state.players[0].badgePoints,4);assert.ok(g.state.pokemonRecords.every(p=>p.effectBuffs.length===1));
 assert.equal((await pay('risk-challenges')).body.duplicate,true);
 assert.equal((await undo('risk-challenges')).status,200);g=read('risk-challenges');
 assert.equal(g.state.players[0].balance,initial.state.players[0].balance);assert.equal(g.state.players[0].badgePoints,2);
 assert.deepEqual(g.state.pokemonRecords,initial.state.pokemonRecords);assert.deepEqual(g.state.lingeringStatuses,initial.state.lingeringStatuses);
 assert.equal((await undo('risk-challenges')).body.duplicate,true);
});
test.before(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));origin=`http://127.0.0.1:${server.address().port}`;for(const id of ['host','guest'])cookies[id]=(await request('/api/users/login',{loginId:id,password:'password'},'')).cookie.split(';')[0];});
test.after(async()=>{await new Promise(r=>server.close(r));fs.rmSync(root,{recursive:true,force:true});});
test('payment auth, stale version, incomplete battles and pending inputs reject atomically',async()=>{
  seed('auth');assert.equal((await pay('auth',{},'')).status,401);assert.equal((await pay('auth',{},'guest')).status,403);assert.equal((await pay('auth',{expectedVersion:0})).status,409);
  for(const [id,change] of [['missing',g=>g.state.battleRecords.pop()],['pending',g=>g.state.interactionEvents.push({id:'open',status:'open'})],['input',g=>g.state.postPayoutProcedures=[{timing:'payout-input',status:'pending'}]],['money',g=>g.state.players[4].balance=Number.MAX_SAFE_INTEGER]]) {
    const before=seed(id,1,change);assert.equal((await pay(id)).status,409);assert.deepEqual(read(id),before);
  }
});
test('payment grants fixed economy once, saves receipts/history and refuses replay under a new identity',async()=>{
  seed('pay');const results=await Promise.all([pay('pay',{expectedVersion:1,placements:[{playerId:'p0',totalGymPayout:999999}],amount:999999}),pay('pay',{expectedVersion:1})]);
  assert.deepEqual(results.map(r=>r.status),[200,200]);assert.equal(results.filter(r=>r.body.duplicate).length,1);assert.ok(results.find(r=>!r.body.duplicate).body.stateUpdate);
  const g=read('pay');assert.deepEqual(g.state.players.map(p=>p.balance),[10000,8750,7500,6750,6000]);
  assert.deepEqual(g.state.players.map(p=>p.sagaPoints),[3,2,1,0,0]);assert.deepEqual(g.state.players.map(p=>p.momentum),[0,0,0,1,2]);
  assert.equal(g.state.players[0].inventory.filter(i=>i.catalogId==='legacy-ticket').length,1);assert.equal(g.state.moneyLedger.length,5);assert.equal(g.gymPayments.payments.length,1);
  assert.equal((await pay('pay',{requestId:'another'})).status,409);
  const delivered=await request('/api/games/pay',null,'host','GET');assert.equal(JSON.stringify(delivered.body).includes('gymPayments'),false);
});
test('M3.2 payment expires temporary Badges and rental items, then correction restores the pre-payout Gym state',async()=>{
  seed('modifier-expiry',2,g=>{
    const gymKey='Kanto:G2',badge={id:`modifier:${gymKey}:badge-grant`,modifierId:'badge-grant',gymKey,status:'active',source:'controlled-qa',activationOrder:1,
      grants:g.state.players.map(p=>{const before=p.badgePoints;p.badgePoints++;return {playerId:p.id,before,after:p.badgePoints,amount:1};}),choices:[],parameters:{}};
    const rental={id:`modifier:${gymKey}:item-rental`,modifierId:'item-rental',gymKey,status:'active',source:'controlled-qa',activationOrder:2,grants:[],parameters:{pool:[]},choices:[]};
    for(const p of g.state.players){const item={id:`${rental.id}:${p.id}`,catalogId:'item-leftovers',name:'Leftovers',type:'ITEM',sourceType:'gym-modifier',sourceId:rental.id,temporary:true,rental:true};p.inventory.push(item);rental.choices.push({playerId:p.id,optionId:'item-leftovers',inventoryId:item.id});}
    g.modifierEffectLedger={schemaVersion:1,instances:[badge,rental],receipts:[],events:[]};
    g.state.modifierInstances=[badge,rental].map(r=>({id:r.id,modifierId:r.modifierId,gymKey:r.gymKey,status:r.status,source:r.source,activationOrder:r.activationOrder,parameters:r.parameters,completedPlayerIds:r.choices.map(c=>c.playerId)}));
  });
  assert.equal((await pay('modifier-expiry')).status,200);let g=read('modifier-expiry');
  assert.ok(g.state.players.every(p=>p.badgePoints===3&&p.inventory.every(i=>!i.rental)));
  assert.ok(g.modifierEffectLedger.instances.every(r=>r.status==='expired'));
  assert.equal((await undo('modifier-expiry')).status,200);g=read('modifier-expiry');
  assert.ok(g.state.players.every(p=>p.badgePoints===3&&p.inventory.some(i=>i.rental)));
  assert.ok(g.modifierEffectLedger.instances.every(r=>r.status==='active'));
});
test('M4.1-M4.3 economy modifiers save evidence, expire at payment and restore on correction',async()=>{
  const initial=seed('modifier-economy-payout',2,g=>{
    const ids=['prize-money','hazard-pay','knockout-bonus','sale-week','curse-insurance'],gymKey='Kanto:G2';
    const instances=ids.map((modifierId,index)=>({id:`modifier:${gymKey}:${modifierId}`,instanceId:`modifier:${gymKey}:${modifierId}`,modifierId,gymKey,status:'active',source:'controlled-qa',activationOrder:index+1,contributesToLoad:true,awardedPlayerIds:[],awards:[]}));
    g.modifierEffectLedger={schemaVersion:1,instances:structuredClone(instances),receipts:[],events:[]};g.state.modifierInstances=structuredClone(instances);
    for(const battle of g.state.battleRecords){battle.player1Pokemon=[{kos:2}];battle.player2Pokemon=[{kos:1}];}
  });
  const paid=await pay('modifier-economy-payout');assert.equal(paid.status,200,JSON.stringify(paid.body));let g=read('modifier-economy-payout');
  const winner=g.state.gymResults[0].placements.find(row=>row.playerId==='p0');
  assert.equal(winner.modifierMoney,4700);assert.deepEqual(winner.modifierPayout.map(row=>row.type),['prize-money','hazard-pay','knockout-bonus']);
  assert.equal(g.state.players[0].balance,14700);assert.ok(g.modifierEffectLedger.instances.every(row=>row.status==='expired'));
  assert.equal((await undo('modifier-economy-payout')).status,200);g=read('modifier-economy-payout');
  assert.deepEqual(g.state.players,initial.state.players);assert.ok(g.modifierEffectLedger.instances.every(row=>row.status==='active'));
});
test('M5.1/M5.2 facility modifiers expire at payment and return unchanged on correction',async()=>{
 const ids=['move-research-grant','ability-research-grant','frontier-vip','department-store-vip','center-subsidy','ranger-mobilization'];
 seed('modifier-facility-expiry',2,g=>{const instances=ids.map((modifierId,index)=>({id:'facility-'+index,instanceId:'facility-'+index,modifierId,gymKey:'Kanto:G2',status:'active',source:'controlled-qa',activationOrder:index+1,contributesToLoad:true}));g.modifierEffectLedger={schemaVersion:1,instances:structuredClone(instances),receipts:[],events:[]};g.state.modifierInstances=structuredClone(instances);});
 assert.equal((await pay('modifier-facility-expiry')).status,200);let g=read('modifier-facility-expiry');assert.ok(g.modifierEffectLedger.instances.every(row=>row.status==='expired'));
 assert.equal((await undo('modifier-facility-expiry')).status,200);g=read('modifier-facility-expiry');assert.ok(g.modifierEffectLedger.instances.every(row=>row.status==='active'));
});
test('Gym 9 has fixed placement salary and preserves Badge and purchase counters; historical results are never repaid',async()=>{
  seed('nine',9,g=>g.state.players.forEach(p=>{p.badgePurchasesThisSeries=3;p.legacyTicketPurchasesThisSeries=2;}));
  assert.equal((await pay('nine')).status,200);const g=read('nine');assert.equal(g.state.players[0].balance,10000);assert.equal(g.state.players[0].badgePoints,2);assert.equal(g.state.players[0].badgePurchasesThisSeries,3);
  const old=seed('old',4,g=>g.state.gymResults=[{id:'legacy',series:'Kanto',gym:4,finalizedAt:'2026-10-01',placements:[]}]);
  assert.equal((await pay('old')).status,409);assert.deepEqual(read('old'),old);
});
test('payment input/result/history forgery and legacy replacement are blocked',async()=>{
  seed('guard');await pay('guard');const g=read('guard');
  for(const change of [s=>s.gymResults=[],s=>s.battleRecords[0].winnerId='p1',s=>s.moneyLedger=[],s=>s.log=[]]) {
    const state=structuredClone(g.state);change(state);assert.equal((await request('/api/games/guard/state',{state,expectedVersion:g.version},'host','PUT')).status,409);
  }
});

test('F42 exact-once payment correction preserves evidence and unrelated history across reload and repay',async()=>{
  const initial=seed('reverse');await pay('reverse');const paid=read('reverse');
  paid.state.log.unshift({id:'unrelated',type:'note',item:'Keep this history'});store.write(path.join(root,'games','reverse.json'),paid);
  assert.equal((await undo('reverse',{},'guest')).status,403);
  assert.equal((await undo('reverse',{expectedVersion:0})).status,409);
  const responses=await Promise.all([undo('reverse'),undo('reverse')]);
  assert.deepEqual(responses.map(r=>r.status),[200,200]);assert.equal(responses.filter(r=>r.body.duplicate).length,1);
  const reversed=read('reverse');assert.deepEqual(reversed.state.players,initial.state.players);
  assert.equal(reversed.state.moneyLedger.length,10);assert.equal(reversed.state.gymResults[0].undone,true);
  assert.ok(reversed.state.log.some(r=>r.id==='unrelated'));assert.ok(reversed.state.log.some(r=>r.id===paid.gymPayments.payments[0].log.id));
  assert.deepEqual(reversed.gymPayments.payments[0].result,paid.gymPayments.payments[0].result);
  assert.equal((await undo('reverse',{requestId:'different'})).status,409);
  assert.equal((await undo('reverse',{paymentId:'other'})).status,409);
  assert.equal((await pay('reverse')).body.duplicate,true);assert.deepEqual(read('reverse'),reversed);
  const corrected=structuredClone(reversed.state);corrected.battleRecords[0].winnerId='p1';corrected.battleRecords[0].player1Differential=-2;corrected.battleRecords[0].player2Differential=2;
  const saved=await request('/api/games/reverse/state',{state:corrected,expectedVersion:reversed.version},'host','PUT');assert.equal(saved.status,200,JSON.stringify(saved.body));
  assert.equal((await pay('reverse',{requestId:'corrected-payment'})).status,200);
  const repaid=read('reverse');assert.equal(repaid.gymPayments.payments.length,2);assert.equal(repaid.state.gymResults.filter(r=>!r.undone).length,1);
  assert.equal(repaid.state.players.find(p=>p.id==='p1').inventory.filter(i=>i.sourceType==='gym-winner').length,1);
  assert.equal(repaid.state.players.find(p=>p.id==='p0').inventory.filter(i=>i.sourceType==='gym-winner').length,0);
  for(const change of [s=>s.moneyLedger.shift(),s=>s.log=s.log.filter(r=>r.type!=='undo-review'),s=>s.gymResults=s.gymResults.filter(r=>!r.undone)]) {
    const state=structuredClone(repaid.state);change(state);assert.equal((await request('/api/games/reverse/state',{state,expectedVersion:repaid.version},'host','PUT')).status,409);
  }
});

test('F42 dependency gates reject atomically; properly reversed spending permits payment undo',async()=>{
  seed('dependencies');await pay('dependencies');const base=read('dependencies'),payment=base.gymPayments.payments[0],execute=require('../gym-payment-commands').execute;
  const run=g=>execute(g,'host',{command:'undo',gymKey:'Kanto:G1',paymentId:payment.id,requestId:'reverse',expectedVersion:g.version},'2026-11-21');
  const changes=[
    g=>g.state.players[0].balance--,
    g=>g.state.players[0].inventory.pop(),
    g=>g.state.players[0].sagaPoints++,
    g=>g.state.moneyLedger.unshift({id:'spend',amount:1,direction:'loss'}),
    g=>g.state.gymResults[0].momentumRewards[0].status='completed',
    g=>g.victoryRoad={rolls:[{resultId:payment.result.id,stage:'completed'}]},
    g=>g.state.seriesSettlements={Kanto:{id:'settled'}},
    g=>g.state.postPayoutProcedures=[{series:'Kanto',gym:1,status:'completed'}],
    g=>g.gymEventEngine={procedures:[{timing:'post-payout',status:'resolved'}]},
    g=>g.state.interactionEvents.push({id:'later-effect',status:'resolved'}),
    g=>g.latestCompletedBattleTargets={series:'Kanto',gym:2},
    g=>g.state.gym=2,
    g=>g.state.series='Johto',
    g=>g.state.battleRecords[0].winnerId='p1',
    g=>g.state.moneyLedger.pop(),
    g=>g.state.log=[],
    g=>delete g.gymPayments.payments[0].undo
  ];
  for(const change of changes){const g=structuredClone(base);change(g);const before=structuredClone(g);assert.equal(run(g).ok,false);assert.deepEqual(g,before);}
  const restored=structuredClone(base);restored.state.log.push({id:'spending-undo',type:'undo-review'});restored.state.moneyLedger.push({id:'reversed-spend',undone:true});
  assert.equal(run(restored).ok,true);
});

test('F42 known random Perk offers are not discarded or rerolled through payment undo',async()=>{
  seed('perk-undo',1,g=>g.state.players[0].sagaPoints=6);await pay('perk-undo');const before=read('perk-undo');
  const result=await undo('perk-undo');assert.equal(result.status,409);assert.match(result.body.error,/random Perk offers/);assert.deepEqual(read('perk-undo'),before);
});

test('F43 authoritative entry/exit checks reject unpaid, missing base/extra rewards, pending Events and forged completion',async()=>{
  seed('sequence');
  const status=()=>request('/api/games/sequence/gym-payment',null,'host','GET');
  assert.match((await status()).body.victoryRoadReason,/Finalize/);
  assert.equal((await request('/api/games/sequence/gym-payment',null,'guest','GET')).status,403);
  const attempt=async change=>{const g=(await request('/api/games/sequence',null,'host','GET')).body.game,state=g.state;change(state);return request('/api/games/sequence/state',{state,expectedVersion:g.version},'host','PUT');};
  assert.equal((await attempt(s=>s.phaseState['Kanto:G1'].flowState='victoryRoad')).status,409);
  await pay('sequence');assert.equal((await status()).body.victoryRoadReason,'');assert.match((await status()).body.shop,/base Victory Road/);
  assert.equal((await attempt(s=>{s.phaseState['Kanto:G1'].currentPhase='shop';s.gymResults[0].momentumRewards=[];s.victoryRoad={rolls:[]};})).status,409);
  assert.equal((await attempt(s=>s.phaseState['Kanto:G1'].flowState='victoryRoad')).status,200);
  let g=read('sequence');const result=g.state.gymResults[0];
  // Trusted test receipts stand in for future V-owned reward resolvers. There
  // is deliberately no production command that manufactures these outcomes.
  g.victoryRoad={rolls:g.state.players.map(p=>({id:`victory-road:${result.id}:${p.id}:base`,source:'base',resultId:result.id,series:'Kanto',gym:1,playerId:p.id,placement:result.placements.find(r=>r.playerId===p.id).rank,stage:'completed'})),entitlements:[{id:'extra',resultId:result.id,playerId:'p0',source:'test'}]};
  const persist=()=>store.write(path.join(root,'games','sequence.json'),g);
  persist();assert.match((await status()).body.shop,/entitlement/);
  g.victoryRoad.rolls.push({id:'extra',resultId:result.id,series:'Kanto',gym:1,playerId:'p0',placement:1,stage:'reward-pending'});persist();assert.match((await status()).body.shop,/additional/);
  g.victoryRoad.rolls.at(-1).stage='completed';persist();assert.match((await status()).body.shop,/Momentum Wheel/);
  result.momentumRewards.forEach(r=>{if(r.kind==='momentum-wheel')r.status='completed';});g.gymPayments.payments[0].result=structuredClone(result);persist();assert.equal((await status()).body.shop,'');
  g.gymEventEngine={schemaVersion:1,evaluations:[],procedures:[{id:'pending',series:'Kanto',gym:1,timing:'post-payout',status:'pending'}]};persist();assert.match((await status()).body.shop,/Gym Event/);
  assert.equal((await attempt(s=>{s.phaseState['Kanto:G1'].currentPhase='shop';s.postPayoutProcedures=[];})).status,409);
  g.gymEventEngine.procedures[0].status='resolved';persist();
  const entered=await attempt(s=>{s.phaseState['Kanto:G1'].currentPhase='shop';s.phaseState['Kanto:G1'].flowState='shopping';s.currentPhase='shop';});assert.equal(entered.status,200,JSON.stringify(entered.body));
});

test('F43 Gym 9 cannot skip Shopping or leave unresolved base/extra/ Momentum entitlements',()=>{
  const boundary=require('../post-payout-boundary'),g=seed('nine-boundary',9);
  const paid=require('../gym-payment-commands').execute(g,'host',{command:'pay',gymKey:'Kanto:G9',requestId:'nine',expectedVersion:1},'now').game;
  const next={...paid.state,series:'Johto',gym:1,phaseState:{'Johto:G1':{currentPhase:'start'}}};
  assert.match(boundary.snapshotConflict(paid,next),/Shopping/);
  paid.state.phaseState['Kanto:G9']={currentPhase:'shop',flowState:'endGym'};
  assert.match(boundary.snapshotConflict(paid,next),/base Victory Road/);
  const preview=require('../series-transition-preview').preview(paid,'Johto');assert.ok(preview.blockers.some(r=>r.includes('Victory Road')));
  const result=paid.state.gymResults[0];paid.victoryRoad={rolls:paid.state.players.map(p=>({id:`victory-road:${result.id}:${p.id}:base`,playerId:p.id,resultId:result.id,series:'Kanto',gym:9,stage:'completed'}))};
  result.momentumRewards.filter(r=>r.kind==='momentum-wheel').forEach(r=>r.status='completed');
  paid.state.phaseState['Kanto:G9'].flowState='shopping';assert.match(boundary.snapshotConflict(paid,next),/Shopping/);
  paid.state.phaseState['Kanto:G9'].flowState='endGym';assert.equal(boundary.snapshotConflict(paid,next),'');
});

test('shared first receives full rewards for every winner and skips occupied ranks',async()=>{
  seed('ties',1,g=>{
    // Three 3-1 Trainers: A beats B, B beats C, C beats A; identical differential.
    const b=g.state.battleRecords.find(b=>b.player1Id==='p0'&&b.player2Id==='p2');
    b.winnerId='p2';b.player1Differential=-2;b.player2Differential=2;
  });
  assert.equal((await pay('ties')).status,200);
  const g=read('ties'),rows=g.state.gymResults[0].placements;
  assert.deepEqual(rows.map(r=>r.rank),[1,1,1,4,5]);
  assert.deepEqual(rows.slice(0,3).map(r=>r.placementSalary),[4000,4000,4000]);
  assert.deepEqual(g.state.players.slice(0,3).map(p=>p.sagaPoints),[3,3,3]);
  assert.deepEqual(g.state.players.map(p=>p.inventory.filter(i=>i.catalogId==='legacy-ticket').length),[1,1,1,0,0]);
  const before=structuredClone(g);assert.equal((await pay('ties')).body.duplicate,true);assert.deepEqual(read('ties'),before);
});

test('Gym ranking uses head-to-head before differential; shared ranks are independent of roster order',()=>{
  const rank=require('../gym-placement').rank;
  const rows=[{playerId:'a',wins:2,differential:-1},{playerId:'b',wins:2,differential:8},{playerId:'c',wins:0,differential:-7}];
  assert.deepEqual(rank(rows,[{player1Id:'a',player2Id:'b',winnerId:'a'}]).map(r=>r.playerId),['a','b','c']);
  const tied=['a','b','c'].map(playerId=>({playerId,wins:1,differential:0}));
  const cycle=[{player1Id:'a',player2Id:'b',winnerId:'a'},{player1Id:'b',player2Id:'c',winnerId:'b'},{player1Id:'a',player2Id:'c',winnerId:'c'}];
  assert.ok(rank(tied,cycle).every(r=>r.rank===1&&r.sharedPlacement));
  assert.ok(rank(tied.reverse(),cycle).every(r=>r.rank===1&&r.sharedPlacement));
  tied.find(r=>r.playerId==='a').differential=2;
  assert.deepEqual(rank(tied,cycle).map(r=>r.rank),[1,2,2]);
});

test('updated Gym mini-table uses current Gym only and does not repeat head-to-head for a smaller tied subset',()=>{
  const rank=require('../gym-placement').rank;
  const rows=['a','b','c','d'].map(playerId=>({playerId,wins:2,differential:playerId==='b'?4:0}));
  const battles=[['a','b','a'],['a','c','a'],['a','d','d'],['b','c','b'],['b','d','b'],['c','d','c']]
    .map(([player1Id,player2Id,winnerId])=>({player1Id,player2Id,winnerId,series:'Kanto',gym:2}));
  battles.push(...Array.from({length:10},()=>({player1Id:'c',player2Id:'a',winnerId:'c',series:'Kanto',gym:1})));
  const ranked=rank(rows,battles,{series:'Kanto',gym:2});
  assert.deepEqual(ranked.map(r=>[r.playerId,r.rank]),[['b',1],['a',2],['c',3],['d',3]]);
});

test('Momentum pays after decay, awards every reached threshold, and retry retains the same entitlements',async()=>{
  seed('momentum',2,g=>{
    g.state.players[4].momentum=6;
    g.state.gymResults=[{id:'previous',series:'Kanto',gym:1,finalizedAt:'2026-11-20',placements:g.state.players.map((p,i)=>({playerId:p.id,rank:i+1,wins:0,record:'0-0'}))}];
  });
  assert.equal((await pay('momentum')).status,200);
  const g=read('momentum'),row=g.state.gymResults[0].placements.find(p=>p.playerId==='p4');
  assert.equal(row.momentumDecay,5);assert.equal(row.momentumChange,4);assert.equal(row.momentumAfter,5);
  const rewards=g.state.gymResults[0].momentumRewards.filter(r=>r.playerId==='p4');
  assert.deepEqual(rewards.map(r=>r.threshold),[2,3,5]);assert.ok(rewards.every(r=>r.status==='pending'));
  assert.equal(g.state.players[4].momentum,5);
  assert.equal((await pay('momentum')).body.duplicate,true);assert.deepEqual(read('momentum'),g);
  const result=g.state.gymResults[0];
  g.victoryRoad={rolls:g.state.players.map(p=>({id:`victory-road:${result.id}:${p.id}:base`,playerId:p.id,resultId:result.id,series:'Kanto',gym:2,stage:'completed'}))};
  const next=structuredClone(g.state);next.currentPhase='shop';next.phaseState['Kanto:G2'].currentPhase='shop';
  assert.match(require('../post-payout-boundary').snapshotConflict(g,next),/Momentum Wheel/);
});

test('new payment and authoritative Purge commit atomically; missing participant prevents the entire payment',()=>{
  const game=require('./referee-response-fixture').undeclaredFixture(),event=game.state.interactionEvents[0],spent=game.state.tokenConsumptions[0];
  game.state.phaseState={'Kanto:G1':{currentPhase:'battle',battlePhase:{substep:'sabotage'}}};
  Object.assign(event.payload,{tokenId:'purge-curse',effectContractId:'purge-curse',tokenName:'Purge Curse',responsesAllowed:false,targetPokemonId:'',speciesName:'',targetPlayerId:'',targetType:'table',targetScope:'tableWide'});
  Object.assign(spent,{tokenDefinitionId:'purge-curse',tokenName:'Purge Curse'});Object.assign(spent.inventoryItem,{tokenDefinitionId:'purge-curse',name:'Purge Curse'});
  game.refereeDeclarationReceipts={root:{identity:JSON.stringify(['root',spent.id,'a'])}};
  const declared=require('../referee-auto-resolution').advance(game,'root','2026-11-21T14:00:00Z');assert.equal(declared.waiting,'',declared.error);
  const g=declared.game;require('./revenge-test-fixture').prepare(g,'a','b');
  g.members=[{userId:'host',role:'owner'}];g.state.gymResults=[];g.state.currentPhase='battle-results';g.state.phaseState['Kanto:G1']={currentPhase:'battle-results'};
  g.state.battleRecords.forEach(b=>{b.player1Differential=2;b.player2Differential=-2;});
  g.state.players.forEach(p=>{p.sagaPoints=0;p.momentum=0;p.badgePoints=0;p.balance=1000;});
  const api=require('../gym-payment-commands'),command={command:'pay',gymKey:'Kanto:G1',expectedVersion:g.version,requestId:'purge-pay'},before=structuredClone(g);
  const result=api.execute(g,'host',command,'2026-11-21T14:01:00Z');assert.equal(result.ok,true,result.reason);
  assert.equal(result.game.state.pokemonRecords.filter(p=>p.unrecoverable).length,18);
  assert.equal(result.game.state.moneyLedger.filter(r=>r.paymentId).length,3);assert.equal(result.game.gymPayments.payments[0].purgePatch.log.length,1);
  assert.deepEqual(g,before);
  const paid=result.game,payment=paid.gymPayments.payments[0],reverseCommand={command:'undo',gymKey:'Kanto:G1',expectedVersion:paid.version,requestId:'purge-undo',paymentId:payment.id};
  const reversed=api.execute(paid,'host',reverseCommand,'2026-11-21T14:02:00Z');assert.equal(reversed.ok,true,reversed.reason);
  assert.deepEqual(reversed.game.state.pokemonRecords,g.state.pokemonRecords);assert.deepEqual(reversed.game.state.players,g.state.players);
  assert.deepEqual(reversed.game.state.lingeringStatuses,g.state.lingeringStatuses);assert.deepEqual(reversed.game.state.interactionEvents,g.state.interactionEvents);
  assert.equal(reversed.game.state.log.filter(r=>r.type==='purge-post-battle').length,1);assert.equal(reversed.game.state.moneyLedger.filter(r=>r.sourceType==='gym-payout-reversal').length,3);
  const dependent=structuredClone(paid);dependent.state.pokemonRecords[0].status='Active';const dependencyBefore=structuredClone(dependent);
  assert.equal(api.execute(dependent,'host',reverseCommand,'now').ok,false);assert.deepEqual(dependent,dependencyBefore);
  const broken=structuredClone(g);broken.state.pokemonRecords.pop();const original=structuredClone(broken);
  assert.equal(api.execute(broken,'host',command,'now').ok,false);assert.deepEqual(broken,original);
});

test('new Saga Point threshold creates a saved Perk offer only once',async()=>{
  seed('perk',1,g=>{g.state.players[0].sagaPoints=6;});assert.equal((await pay('perk')).status,200);
  const g=read('perk');assert.equal(g.state.players[0].sagaPoints,9);
  assert.equal(g.state.perkSystem.pendingRolls.filter(r=>r.playerId==='p0').length,1);
  assert.equal((await pay('perk')).body.duplicate,true);assert.deepEqual(read('perk').state.perkSystem,g.state.perkSystem);
});

test('catch-up uses the Series points leader and top-two streaks still reward shared ranks',()=>{
  const g=seed('series-leader',3);
  g.state.players[1].seriesPerformance=[{label:'Kanto',sagaPoints:20}];
  g.state.gymResults=[{id:'prior',series:'Kanto',gym:2,finalizedAt:'then',placements:g.state.players.map((p,i)=>({playerId:p.id,rank:i<2?1:i+1,wins:i===0?8:0,record:i===0?'8-0':'0-4'}))}];
  const result=require('../gym-payment-calculation').inputs(g.state);
  assert.equal(result.placements.find(r=>r.playerId==='p4').momentumChange,4,'two bottom finishes; no catch-up to a non-leading Trainer');
  assert.deepEqual(result.placements.slice(0,2).map(r=>r.topTwoBonus),[1,1]);
});

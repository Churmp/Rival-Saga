'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),api=require('../class-loan-commands');
function fixture(){return {version:1,members:[{userId:'host',role:'owner'}],state:{series:'Kanto',gym:1,currentPhase:'action',phaseState:{'Kanto:G1':{currentPhase:'action'}},players:[{id:'a',siteUserId:'owner',name:'A',balance:0,trainerClass:'Rich Kid',trainerClassInstanceId:'rich'}],classStateByPlayerId:{a:{className:'Rich Kid',instanceId:'rich'}},log:[]}};}
function run(g,choice,amount,user='owner'){return api.execute(g,user,{command:'class-loan',playerId:'a',choice,amount,requestId:choice+g.version,expectedVersion:g.version},'now');}
test('Secondary Rich Kid can borrow; debt remains repayable after secondary expiry',()=>{
 const g=fixture();g.state.players[0].trainerClass='Sage';g.state.classStateByPlayerId.a={className:'Sage',instanceId:'rich'};
 require('./double-major-test-fixture')(g.state,'a','Rich Kid');
 const r=run(g,'borrow');assert.equal(r.ok,true,r.error);const saved=JSON.parse(JSON.stringify(r.game));
 saved.state.doubleMajor=null;saved.state.currentPhase='shop';saved.state.phaseState['Kanto:G1']={currentPhase:'shop',flowState:'endGym'};
 assert.equal(api.view(saved,'a').repay,true);assert.equal(run(saved,'repay',3000).ok,true);
});
test('Loan borrowing is owner-authorized, durable, singular and reversible',()=>{const g=fixture();assert.equal(run(g,'borrow',undefined,'host').status,403);const r=run(g,'borrow');assert.equal(r.ok,true,r.error);const s=JSON.parse(JSON.stringify(r.game));assert.equal(s.state.players[0].balance,10000);assert.equal(s.state.classLoans.a.remaining,11000);assert.equal(run(s,'borrow').ok,false);assert.ok(api.boundaryReason(s.state));const d=s.undoFoundation.decisions[0];assert.equal(api.reason(s,d),'');api.reverse(s,d);assert.equal(s.state.players[0].balance,0);assert.equal(s.state.classLoans.a,undefined);});
test('Repayment minimum, shortfall, Class loss, once per Gym and undo',()=>{for(const balance of [0,1200,6000]){const g=run(fixture(),'borrow').game;g.state.currentPhase='shop';g.state.phaseState['Kanto:G1'].currentPhase='shop';g.state.phaseState['Kanto:G1'].flowState='endGym';g.state.players[0].balance=balance;g.state.players[0].trainerClass='Youngster';const minimum=Math.min(3000,balance);assert.equal(api.view(g,'a').minimum,minimum);if(minimum)assert.equal(run(g,'repay',minimum-1).ok,false);const r=run(g,'repay',minimum);assert.equal(r.ok,true,r.error);assert.equal(r.game.state.classLoans.a.remaining,11000-minimum);assert.equal(api.boundaryReason(r.game.state),'');assert.equal(run(r.game,'repay',0).ok,false);const d=r.game.undoFoundation.decisions.at(-1);api.reverse(r.game,d);assert.ok(api.boundaryReason(r.game.state));assert.equal(r.game.state.players[0].balance,balance);}});
test('Loan guards receipt retries, dependent spending and forged debt',()=>{const g=fixture(),r=run(g,'borrow');assert.equal(run(r.game,'borrow').ok,false);const d=r.game.undoFoundation.decisions[0];r.game.state.players[0].balance--;assert.ok(api.reason(r.game,d));const incoming=structuredClone(r.game.state);incoming.classLoans.a.remaining=0;assert.ok(api.snapshotConflict(r.game,incoming));});
test('Final repayment is capped by outstanding debt and survives Gym movement',()=>{const g=run(fixture(),'borrow').game;g.state.currentPhase='shop';g.state.phaseState['Kanto:G1'].currentPhase='shop';g.state.phaseState['Kanto:G1'].flowState='endGym';g.state.classLoans.a.remaining=500;const r=run(g,'repay',500);assert.equal(r.ok,true,r.error);assert.equal(api.boundaryReason(r.game.state),'');assert.equal(r.game.state.players[0].balance,9500);});

test('Loan retries do not duplicate cash and owner delivery excludes other accounts',()=>{
 const g=fixture(),command={command:'class-loan',playerId:'a',choice:'borrow',requestId:'stable',expectedVersion:1};
 const r=require('../player-team-commands').execute(g,'owner',command,'now');assert.equal(r.ok,true,r.error);
 const saved=JSON.parse(JSON.stringify(r.game));assert.equal(api.execute(saved,'owner',command,'now').duplicate,true);
 assert.equal(saved.state.players[0].balance,10000);assert.equal(saved.state.moneyLedger.length,1);
 assert.equal(api.execute(saved,'host',command,'now').status,403);
 assert.equal(api.execute(saved,'owner',{...command,amount:1},'now').ok,false);
 const delivery=require('../private-gameplay-delivery');
 assert.deepEqual(delivery.project(saved,'host').classLoanOptions,[]);
 saved.state.currentPhase='shop';saved.state.phaseState['Kanto:G1'].currentPhase='shop';saved.state.phaseState['Kanto:G1'].flowState='endGym';
 assert.equal(delivery.project(saved,'owner').classLoanOptions[0].repay,true);
 assert.deepEqual(delivery.project(saved,'host').classLoanOptions,[]);
});

test('Loan repayment waits for End of Gym and blocks advancing until chosen',()=>{
 const g=run(fixture(),'borrow').game;
 g.state.currentPhase='shop';g.state.phaseState['Kanto:G1'].currentPhase='shop';
 assert.equal(api.view(g,'a'),null);assert.equal(run(g,'repay',3000).ok,false);
 const incoming=structuredClone(g.state);incoming.gym=2;assert.ok(api.snapshotConflict(g,incoming));
 g.state.phaseState['Kanto:G1'].flowState='endGym';assert.equal(run(g,'repay',3000).ok,true);
});
test('Loan activation ignores unrelated Payday and reverses borrowing',()=>{
 const g=fixture();g.state.players.push({id:'b',balance:0});g.state.lingeringStatuses=[{id:'payday',type:'payday',status:'active',targetPlayerId:'b',series:'Kanto',gym:1}];
 const original=structuredClone(g);assert.equal(run(g,'borrow').ok,true);assert.deepEqual(g,original);
 g.state.players[0].balance=1000;const r=run(g,'borrow');assert.equal(r.ok,true,r.error);
 assert.equal(r.game.state.players[0].balance,11000);assert.equal(r.game.state.players[1].balance,0);
 const d=r.game.undoFoundation.decisions[0];assert.equal(api.reason(r.game,d),'');
 const spent=structuredClone(r.game);spent.state.players[0].balance--;assert.ok(api.reason(spent,d));
 api.reverse(r.game,d);assert.equal(r.game.state.players[0].balance,1000);assert.equal(r.game.state.players[1].balance,0);assert.equal(r.game.paydayPaymentReceipts?.length||0,0);
});

test('HTTP Loan borrow and boundary repayment persist, retry and undo through the Activity Log',async()=>{
 const {startTemporaryServer,stopTemporaryServer}=require('./token-controller-test-fixture');const server=await startTemporaryServer('class-loan');
 try{
 const request=async(url,cookie='',body,method=body?'POST':'GET')=>{const r=await fetch(server.baseUrl+url,{method,headers:{'content-type':'application/json',cookie},body:body?JSON.stringify(body):undefined});return {status:r.status,body:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]||''};};
 const host=(await request('/api/users','',{loginId:'loan-host',password:'loan-testing-password',createOnly:true})).cookie;
 const owner=(await request('/api/users','',{loginId:'loan-owner',password:'loan-testing-password',createOnly:true})).cookie;
 await request('/api/games',host,{id:'loan-room',members:[{userId:'loan-owner'}]});
 const fs=require('node:fs'),path=require('node:path'),file=path.join(server.dataDir,'games','loan-room.json');
 const initial=JSON.parse(fs.readFileSync(file,'utf8'));initial.state=fixture().state;initial.state.players[0].siteUserId='loan-owner';fs.writeFileSync(file,JSON.stringify(initial));
 const base='/api/games/loan-room';let loaded=(await request(base+'/state',owner)).body;
 const c={command:'class-loan',playerId:'a',choice:'borrow',requestId:'borrow-http',expectedVersion:loaded.version};
 assert.equal((await request(base+'/player-teams',host,c)).status,403);
 const borrowed=await request(base+'/player-teams',owner,c);assert.equal(borrowed.status,200,JSON.stringify(borrowed.body));
 assert.equal((await request(base+'/player-teams',owner,c)).body.duplicate,true);
 loaded=(await request(base+'/state',owner)).body;assert.equal(loaded.state.classLoans.a.remaining,11000);assert.equal(loaded.state.players[0].balance,10000);
 let list=(await request(base+'/undo',host)).body;const borrowId=list.decisions.find(d=>d.id.startsWith('class-loan:')).id;
 let reverted=await request(base+'/undo',host,{command:'undo',decisionId:borrowId,requestId:'undo-borrow-http',expectedVersion:loaded.version});assert.equal(reverted.status,200,JSON.stringify(reverted.body));
 loaded=(await request(base+'/state',owner)).body;assert.equal(loaded.state.players[0].balance,0);
 c.requestId='borrow-again';c.expectedVersion=loaded.version;assert.equal((await request(base+'/player-teams',owner,c)).status,200);
 // Isolated boundary fixture: the general phase coordinator has separate coverage.
 const boundary=JSON.parse(fs.readFileSync(file,'utf8'));boundary.state.currentPhase='shop';boundary.state.phaseState['Kanto:G1']={currentPhase:'shop',flowState:'endGym'};fs.writeFileSync(file,JSON.stringify(boundary));
 loaded=(await request(base+'/state',owner)).body;
 const pay={...c,choice:'repay',amount:3000,requestId:'pay-http',expectedVersion:loaded.version};
 const paid=await request(base+'/player-teams',owner,pay);assert.equal(paid.status,200,JSON.stringify(paid.body));
 assert.equal((await request(base+'/player-teams',owner,pay)).body.duplicate,true);
 loaded=(await request(base+'/state',owner)).body;assert.equal(loaded.state.classLoans.a.remaining,8000);assert.equal(loaded.state.players[0].balance,7000);
 const decision=loaded.state.log.find(r=>r.type==='class-loan'&&!r.undone).id;
 reverted=await request(base+'/undo',host,{command:'undo',decisionId:decision,requestId:'undo-pay-http',expectedVersion:loaded.version});assert.equal(reverted.status,200,JSON.stringify(reverted.body));
 loaded=(await request(base+'/state',owner)).body;assert.equal(loaded.state.classLoans.a.remaining,11000);assert.equal(loaded.state.players[0].balance,10000);assert.ok(api.boundaryReason(loaded.state));
 }finally{await stopTemporaryServer(server);}
});

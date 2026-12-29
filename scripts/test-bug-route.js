"use strict";
const test=require('node:test'),assert=require('node:assert/strict'),api=require('../route-action-commands'),undo=require('../undo-commands');
function fixture(){const state={series:'Kanto',gym:3,currentPhase:'action',phaseState:{},players:[{id:'a',name:'A',siteUserId:'alice',trainerClass:'Bug Catcher',trainerClassInstanceId:'fisher',inventory:[],balance:5000}],pokemonRecords:[],log:[],v2:{routeEncounterBySeriesId:{Kanto:{seriesId:'Kanto',revision:0,counters:{},routes:[{routeId:'route-1',routeNumber:1,
 residents:[['caterpie','Caterpie','Bug'],['lapras','Lapras','Ice'],['eevee','Eevee','Normal']].map(([id,name,type])=>({residentId:id,speciesId:id,displayName:name,types:[type],permanent:true,premium:id==='lapras',encounterWeight:id==='caterpie'?1:0,battleTier:{id:'lc'},routeId:'route-1'})),publicDiscoveryResidentIds:[],privateKnowledgeByPlayerId:{},suppressions:[{suppressionId:'test',residentIds:['lapras','eevee'],status:'active'}],pendingEncounterOpportunities:[],encounterResults:[],finalizedAcquisitions:[]}]}}}};
 require('../provisional-declaration-runtime').actionGymState(state,{create:true}).turnOrderPlayerIds=['a'];return {version:1,members:[{userId:'host',role:'owner'},{userId:'alice'}],state};}
const route=g=>g.state.v2.routeEncounterBySeriesId.Kanto.routes[0];
let seq=0;function command(g,name,more={}){return {command:name,playerId:'a',expectedVersion:g.version,requestId:'request-'+(++seq),...more};}
function run(g,name,more={}){const r=api.execute(g,'alice',command(g,name,more),'now');assert.equal(r.ok,true,r.error);return r.game;}
const result=g=>route(g).encounterResults[0];
function caught(){let g=run(fixture(),'explore',{routeNumber:1});return run(g,'acquire',{actionId:g.state.v2.actionPhaseBySeriesId.Kanto.actions[0].actionId});}
function reverse(g){const d=g.undoFoundation.decisions.findLast(d=>d.status==='available'),r=undo.execute(g,'host',{command:'undo',decisionId:d.id,requestId:'undo-'+(++seq),expectedVersion:g.version},'later');assert.equal(r.ok,true,r.error);return r.game;}

test('Secondary Bug Catcher supports Bug Net and exact-source Web Harvest with reload, retry and undo',()=>{
 let g=fixture();g.state.players[0].trainerClass='Sage';g.state.players[0].trainerClassInstanceId='sage';
 const primary={instanceId:'sage',className:'Sage',counter:7};g.state.classStateByPlayerId={a:primary};
 const source=require('./double-major-test-fixture')(g.state,'a','Bug Catcher');
 g=run(g,'explore',{routeNumber:1});const resultId=result(g).resultId;
 g=run(g,'bug-net',{resultId});const rolled=structuredClone(result(g).revisions.at(-1));
 assert.equal(result(g).bugNet.classInstanceId,source.instanceId);
 g=reverse(g);g=run(g,'bug-net',{resultId});assert.deepEqual(result(g).revisions.at(-1),rolled);
 g=run(g,'acquire',{actionId:g.state.v2.actionPhaseBySeriesId.Kanto.actions[0].actionId});
 assert.equal(result(g).webHarvest.classInstanceId,source.instanceId);
 for(const invalidate of [s=>s.doubleMajor.byPlayerId.a.instanceId='replacement',s=>s.modifierInstances[0].status='expired',
  s=>s.modifierInstances.push({id:'classless',modifierId:'classless-gym',gymKey:'Kanto:G3',status:'active'})]){
  const copy=structuredClone(g);invalidate(copy.state);const before=structuredClone(copy);
  assert.equal(api.execute(copy,'alice',command(copy,'web-harvest',{resultId}),'now').ok,false);assert.deepEqual(copy,before);
 }
 const request=command(g,'web-harvest',{resultId});const purchased=api.execute(g,'alice',request,'now');assert.equal(purchased.ok,true,purchased.error);
 g=JSON.parse(JSON.stringify(purchased.game));assert.equal(api.execute(g,'alice',request,'retry').duplicate,true);
 assert.equal(g.state.players[0].balance,3000);assert.equal(g.state.players[0].inventory.length,1);
 assert.deepEqual(g.state.classStateByPlayerId.a,primary);
 g=reverse(g);assert.equal(g.state.players[0].balance,5000);assert.equal(g.state.players[0].inventory.length,0);
 assert.equal(result(g).webHarvest.status,'pending');assert.deepEqual(g.state.classStateByPlayerId.a,primary);
});
test('Web Harvest finalizes after catch, pays once, persists, expires and supports grouped undo',()=>{
 let g=caught();assert.equal(result(g).webHarvest.status,'pending');const c=command(g,'web-harvest',{resultId:result(g).resultId});let r=api.execute(g,'alice',c,'now');assert.equal(r.ok,true,r.error);g=JSON.parse(JSON.stringify(r.game));assert.equal(api.execute(g,'alice',c,'later').duplicate,true);assert.equal(g.state.players[0].balance,3000);const token=g.state.players[0].inventory[0];assert.equal(token.name,'Arena Trap');
 const runtime=require('../token-inventory-runtime');assert.equal(runtime.itemAvailability(token,{series:'Kanto',gym:3,phase:'action'}).ok,true);const players=structuredClone(g.state.players);runtime.expireInventory(players,{series:'Kanto',gym:4,phase:'start'});assert.equal(players[0].inventory.length,0);
 const group=require('../action-undo-groups').groups(g)[0];r=undo.execute(g,'host',{command:'undo-action',decisionId:group.id,requestId:'undo-all',expectedVersion:g.version},'later');assert.equal(r.ok,true,r.error);assert.equal(r.game.state.players[0].balance,5000);assert.equal(r.game.state.players[0].inventory.length,0);assert.equal(r.game.state.pokemonRecords.length,0);
});
test('Web Harvest rejects foreign, suppressed, unaffordable, duplicate and stale choices',()=>{
 let g=caught(),c=command(g,'web-harvest',{resultId:result(g).resultId});assert.equal(api.execute(g,'host',c,'now').status,403);
 for(const edit of [s=>s.players[0].balance=1999,s=>s.players[0].trainerClass='Sage',s=>s.players[0].trainerClassInstanceId='changed',s=>s.log.unshift({id:'later',playerId:'a',undoable:true})]){const copy=structuredClone(g);edit(copy.state);assert.equal(api.execute(copy,'alice',c,'now').ok,false);}
 g=run(g,'web-harvest',{resultId:result(g).resultId});assert.equal(api.execute(g,'alice',command(g,'web-harvest',{resultId:result(g).resultId}),'now').ok,false);const used=structuredClone(g);used.state.players[0].inventory=[];const d=used.undoFoundation.decisions.at(-1);assert.ok(undo.reason(used,d));
 g=reverse(g);assert.equal(result(g).webHarvest.status,'pending');assert.equal(g.state.players[0].balance,5000);g=run(g,'skip-web-harvest',{resultId:result(g).resultId});assert.equal(result(g).webHarvest.status,'skipped');
});
test('Bug Net self replacement preserves Route discoveries and residents, once per Gym and retained undo replay',()=>{
 let g=run(fixture(),'explore',{routeNumber:1}),before=structuredClone(route(g)),original=structuredClone(result(g));const c=command(g,'bug-net',{resultId:result(g).resultId});let r=api.execute(g,'alice',c,'now');assert.equal(r.ok,true,r.error);g=JSON.parse(JSON.stringify(r.game));assert.equal(api.execute(g,'alice',c,'later').duplicate,true);
 assert.deepEqual(route(g).residents,before.residents);assert.deepEqual(route(g).publicDiscoveryResidentIds,before.publicDiscoveryResidentIds);const replacement=result(g).revisions.at(-1);assert.ok(replacement.types.includes('Bug'));assert.equal(replacement.permanentResident,false);assert.equal(api.execute(g,'alice',command(g,'bug-net',{resultId:result(g).resultId}),'now').ok,false);
 g=reverse(g);assert.deepEqual(result(g),original);g=run(g,'bug-net',{resultId:result(g).resultId});assert.equal(result(g).revisions.at(-1).speciesId,replacement.speciesId);
 g=run(g,'acquire',{actionId:g.state.v2.actionPhaseBySeriesId.Kanto.actions[0].actionId});assert.equal(g.state.pokemonRecords[0].name,replacement.displayName);g=reverse(g);g=reverse(g);assert.deepEqual(result(g),original);
});
test('Youngster with Bug Net cannot replace the sole leader’s encounter',()=>{
 const g=run(fixture(),'explore',{routeNumber:1});
 g.state.players.push({id:'b',siteUserId:'bob',trainerClass:'Bug Catcher',inventory:[],balance:5000});
 g.members.push({userId:'bob'});
 require('./double-major-test-fixture')(g.state,'b','Youngster');
 for(const p of g.state.players)p.seriesPerformance=[{label:g.state.series,sagaPoints:p.id==='a'?6:1}];
 result(g).revisions[0].battleTier.id='lc-elite';
 const c={...command(g,'bug-net',{resultId:result(g).resultId}),playerId:'b'};
 const before=structuredClone(g);
 assert.match(api.execute(g,'bob',c,'now').error,/leader/);
 assert.deepEqual(g,before);
 g.state.players.at(-1).seriesPerformance[0].sagaPoints=6;
 assert.ok(api.execute(g,'bob',c,'now').ok);
});
test('Bug Net rival requires a lower tier and cannot be rerolled or replaced by Chosen Catch',()=>{
 let g=run(fixture(),'explore',{routeNumber:1});g.state.players.push({id:'b',siteUserId:'bob',trainerClass:'Bug Catcher',inventory:[],balance:5000});g.members.push({userId:'bob'});
 let c={...command(g,'bug-net',{resultId:result(g).resultId}),playerId:'b'};assert.equal(api.execute(g,'bob',c,'now').ok,false);result(g).revisions[0].battleTier.id='lc-elite';const r=api.execute(g,'bob',c,'now');assert.equal(r.ok,true,r.error);g=r.game;assert.equal(result(g).bugNet.forced,true);assert.equal(result(g).revisions.at(-1).battleTier.id,'lc');
 g.state.players[0].perks=['Lucky Break'];
 const forced=command(g,'lucky-break',{actionId:g.state.v2.actionPhaseBySeriesId.Kanto.actions[0].actionId,residentId:result(g).revisions.at(-1).residentId});
 assert.match(require('../route-roll-commands').execute(g,'alice',forced,'now').error,/must be acquired/);
 assert.ok(require('../perk-lucky-break').availableForPlayer(g.state,'a'));
 assert.throws(()=>require('../versions/next-action-phase/implementation/route-encounter-engine').rerollRouteEncounterResult(g.state.v2.routeEncounterBySeriesId.Kanto,{resultId:result(g).resultId}),/must be acquired/);
 assert.equal(api.execute(g,'alice',command(g,'acquire',{actionId:g.state.v2.actionPhaseBySeriesId.Kanto.actions[0].actionId,useChosenCatch:true}),'now').ok,false);
 g=run(g,'acquire',{actionId:g.state.v2.actionPhaseBySeriesId.Kanto.actions[0].actionId});assert.equal(g.state.pokemonRecords.length,1);
});
test('Self Bug Net and Web Harvest owe no Payday to another Trainer',()=>{
 for(const kind of ['bug-net','web-harvest']){let g=require('./payday-test-helper').attach(fixture());g=run(g,'explore',{routeNumber:1});if(kind==='web-harvest')g=run(g,'acquire',{actionId:g.state.v2.actionPhaseBySeriesId.Kanto.actions[0].actionId});g=run(g,kind,{resultId:result(g).resultId});assert.equal(g.state.players[0].balance,kind==='web-harvest'?3000:5000);g=reverse(g);assert.equal(g.state.players[0].balance,5000);assert.equal(g.state.players.find(p=>p.id==='payee').balance,5000);}
});

test('rival Bug Net pays only the encounter owner and host undo refunds the exact stacked cost',()=>{
 let g=run(require('./payday-test-helper').attach(fixture()),'explore',{routeNumber:1});
 result(g).revisions[0].battleTier.id='lc-elite';
 g.state.players.push({id:'b',name:'Bug Catcher',siteUserId:'bob',trainerClass:'Bug Catcher',balance:2000,inventory:[]});
 g.members.push({userId:'bob'});
 const effects=require('../token-control-effects');
 for(const sourceEffectId of ['first','second'])effects.resolvePayday(g.state,{actorPlayerId:'a',targetPlayerId:'a',sourceEffectId});
 const c=command(g,'bug-net',{resultId:result(g).resultId,playerId:'b'});
 const poor=structuredClone(g);poor.state.players.at(-1).balance=1999;
 const before=structuredClone(poor);
 assert.equal(api.execute(poor,'bob',c,'now').ok,false);assert.deepEqual(poor,before);
 const r=api.execute(g,'bob',c,'now');assert.ok(r.ok,r.error);g=JSON.parse(JSON.stringify(r.game));
 assert.deepEqual(g.state.players.map(p=>p.balance),[7000,5000,0]);
 assert.ok(api.execute(g,'bob',c,'later').duplicate);
 assert.deepEqual(g.paydayPaymentReceipts.at(-1).charges.map(row=>row.playerId),['a']);
 g=reverse(g);
 assert.deepEqual(g.state.players.map(p=>p.balance),[5000,5000,2000]);
 assert.equal(result(g).bugNet,undefined);
});

test('host undo refunds a self-use Payday receipt saved under the previous fee rule',()=>{
 let g=require('./payday-test-helper').attach(fixture());
 g=run(g,'explore',{routeNumber:1});
 g=run(g,'bug-net',{resultId:result(g).resultId});
 const d=g.undoFoundation.decisions.at(-1);
 const old=require('../payday-costs').commit(g,{affectedPlayerId:'payee',payerId:'a',sourceEffectId:d.id,paymentId:'old-bug-fee'},'then');
 d.directPaydayPaymentIds=[old.id];
 assert.equal(g.state.players[0].balance,4000);
 g=reverse(JSON.parse(JSON.stringify(g)));
 assert.deepEqual(g.state.players.map(p=>p.balance),[5000,5000]);
 assert.equal(g.paydayPaymentReceipts.at(-1).status,'reversed');
});

test('Bug Net rejects unauthorized, suppressed, old-Gym and forged inputs atomically',()=>{
 let g=run(fixture(),'explore',{routeNumber:1}),c=command(g,'bug-net',{resultId:result(g).resultId});assert.equal(api.execute(g,'host',c,'now').status,403);
 for(const edit of [s=>s.players[0].trainerClass='Sage',s=>s.lingeringStatuses=[{id:'cold',type:'cold-wave-suppression',status:'active',series:'Kanto',gym:3,targetPlayerId:'a',payload:{suppressedSystem:'class'}}],s=>s.v2.actionPhaseBySeriesId.Kanto.actions[0].gym=2]){const copy=structuredClone(g);edit(copy.state);const before=structuredClone(copy);assert.equal(api.execute(copy,'alice',c,'now').ok,false);assert.deepEqual(copy,before);}
 assert.equal(api.execute(g,'alice',{...c,residentId:'scizor'},'now').status,400);
 g=run(g,'bug-net',{resultId:result(g).resultId});for(const field of ['bugNet','webHarvest']){const incoming=structuredClone(g.state);result({state:incoming})[field]={status:'unused'};assert.ok(require('../route-roll-commands').snapshotConflict(g,incoming));}
});
test('Bug Net whole Action undo retains the random replacement',()=>{
 let g=run(fixture(),'explore',{routeNumber:1});g=run(g,'bug-net',{resultId:result(g).resultId});const chosen=result(g).revisions.at(-1).speciesId;
 const group=require('../action-undo-groups').groups(g)[0],r=undo.execute(g,'host',{command:'undo-action',decisionId:group.id,requestId:'undo-net-root',expectedVersion:g.version},'later');assert.equal(r.ok,true,r.error);
 g=run(r.game,'explore',{routeNumber:1});g=run(g,'bug-net',{resultId:result(g).resultId});assert.equal(result(g).revisions.at(-1).speciesId,chosen);
});
test('Forced Bug Net rejects paid reroll before consuming its Token or opening a window',()=>{
 let g=run(fixture(),'explore',{routeNumber:1});result(g).revisions[0].battleTier.id='lc-elite';g.state.players.push({id:'b',siteUserId:'bob',trainerClass:'Bug Catcher',inventory:[],balance:5000});g.members.push({userId:'bob'});const c={...command(g,'bug-net',{resultId:result(g).resultId}),playerId:'b'};g=api.execute(g,'bob',c,'now').game;g.state.players[0].inventory=[{id:'reroll',name:'Reroll Token'}];const before=structuredClone(g);
 const r=require('../route-roll-commands').execute(g,'alice',{command:'token-reroll',playerId:'a',actionId:g.state.v2.actionPhaseBySeriesId.Kanto.actions[0].actionId,tokenId:'reroll',requestId:'forbidden-reroll',expectedVersion:g.version},'now');assert.equal(r.ok,false);assert.deepEqual(g,before);
});

test('Actor uses only the selected Bug Role and can undo the catch payment and replacement',()=>{
 let g=fixture();
 const s=g.state,p=s.players[0];
 p.trainerClass='Actor';
 s.classStateByPlayerId={a:{instanceId:p.trainerClassInstanceId,className:'Actor'}};
 const roles=require('../class-actor-roles');
 roles.replace(s,'a','bug-catcher.web-harvest',false,'casting:test');
 g=run(g,'explore',{routeNumber:1});
 const resultId=result(g).resultId;
 assert.equal(api.execute(g,'alice',command(g,'bug-net',{resultId}),'now').ok,false);
 roles.replace(g.state,'a','bug-catcher.bug-net',false,'steal:test');
 const net=run(g,'bug-net',{resultId});
 assert.equal(result(net).bugNet.playerId,'a');
 assert.deepEqual(result(reverse(net)),result(g));
 const acquire={actionId:g.state.v2.actionPhaseBySeriesId.Kanto.actions[0].actionId};
 assert.equal(result(run(net,'acquire',acquire)).webHarvest,undefined);
 roles.replace(g.state,'a','bug-catcher.web-harvest',false,'steal:2');
 g=run(g,'acquire',acquire);
 const taken=run(g,'web-harvest',{resultId});
 assert.equal(taken.state.players[0].balance,3000);
 assert.equal(reverse(JSON.parse(JSON.stringify(taken))).state.players[0].balance,5000);
});

test('Quick Change repeats only a live Bug Net with a lower tier, retains Actor Role and undoes independently',t=>{
 const responses=require('../class-actor-response');
 let g=run(fixture(),'explore',{routeNumber:1});
 g.state.players.push({id:'b',siteUserId:'bob',trainerClass:'Actor',trainerClassInstanceId:'actor',inventory:[],balance:5000});
 g.members.push({userId:'bob'});
 g.state.classStateByPlayerId={b:{className:'Actor',instanceId:'actor'}};
 require('../class-actor-roles').replace(g.state,'b','mechanic.steel-spark',false,'casting:test');
 const resultId=result(g).resultId;
 assert.deepEqual(responses.offers(run(g,'bug-net',{resultId}),'b'),[]);
 result(g).revisions[0].battleTier.id='poke';
 t.mock.method(require('node:crypto'),'randomInt',n=>Math.min(1,n-1));
 const pending=run(g,'bug-net',{resultId});
 const [offer]=responses.offers(pending,'b');
 assert.equal(offer?.abilityId,'bug-catcher.bug-net');
 const c={command:'actor-copy',mode:'quick',eventId:offer.eventId,requestId:'quick-net',playerId:'b',expectedVersion:pending.version};
 const finished=run(pending,'acquire',{actionId:g.state.v2.actionPhaseBySeriesId.Kanto.actions[0].actionId});
 assert.deepEqual(responses.offers(finished,'b'),[]);
 assert.equal(responses.execute(pending,'alice',c,'now').status,403);
 const taken=responses.execute(pending,'bob',c,'now');assert.ok(taken.ok,taken.error);
 const loaded=JSON.parse(JSON.stringify(taken.game));
 assert.equal(responses.execute(loaded,'bob',c,'now').duplicate,true);
 assert.equal(result(loaded).bugNet.forced,true);
 assert.equal(loaded.state.classStateByPlayerId.b.actorRoles.current.id,'mechanic.steel-spark');
 assert.deepEqual(responses.offers(loaded,'b'),[]);
 assert.deepEqual(result(reverse(loaded)),result(pending));
});

for(const keep of [true,false])test('Lucky Break · self Net retains the pre-Net ceiling, exact catch and replay · keep original '+keep,()=>{
  const rolls=require('../route-roll-commands'),tools=require('../bug-route-commands'),lucky=require('../perk-lucky-break');
  let g=run(fixture(),'explore',{routeNumber:1});
  g.state.players[0].perks=['Lucky Break'];
  const prior=result(g).revisions[0],{actionId}=g.state.v2.actionPhaseBySeriesId.Kanto.actions[0];
  prior.battleTier.id='lc-elite';
  const bugs=tools.pool(prior,true),first=bugs.find(p=>p.battleTierId==='lc'),second=bugs.find(p=>p.battleTierId==='lc-elite');
  const own=p=>({id:p.speciesId,trainerId:'a',status:'Active',name:p.displayName});
  g.state.pokemonRecords=bugs.filter(p=>p!==first&&p!==second).map(own);
  g.bugNetReplay={[JSON.stringify(['Kanto',3,'a'])]:{signature:JSON.stringify(bugs.filter(p=>p===first||p===second).map(p=>p.speciesId)),chosen:first}};
  g=run(g,'bug-net',{resultId:result(g).resultId});
  const original=result(g).revisions.at(-1),before=structuredClone(result(g));
  const request=(name,residentId)=>command(g,name,{residentId,actionId});
  function roll(name,id){
    const c=request(name,id),r=rolls.execute(g,'alice',c,'now');
    assert.ok(r.ok,r.error);
    g=JSON.parse(JSON.stringify(r.game));
    assert.ok(rolls.execute(g,'alice',c,'retry').duplicate);
  }
  const attempt=request('lucky-break',original.residentId);
  assert.equal(rolls.execute(g,'host',attempt,'now').status,403);
  g.state.pokemonRecords.push(own(second));
  assert.match(rolls.execute(g,'alice',attempt,'now').error,/No other eligible/);
  assert.ok(lucky.availableForPlayer(g.state,'a'));
  g.state.pokemonRecords.pop();
  roll('lucky-break',original.residentId);
  const pending=result(g).luckyBreak.pending;
  assert.equal(pending.reroll.residentId,'bug-net:'+second.speciesId);
  assert.equal(result({state:require('../route-private-runtime').project(g.state,g,'host')}).luckyBreak.pending,true);
  assert.equal(api.execute(g,'alice',command(g,'acquire',{actionId}),'now').ok,false);
  assert.equal(rolls.execute(g,'alice',request('lucky-break-choose',prior.residentId),'now').ok,false);
  g.state.pokemonRecords.push(own(second));
  assert.match(rolls.execute(g,'alice',request('lucky-break-choose',pending.reroll.residentId),'now').error,/no longer eligible/);
  g.state.pokemonRecords.pop();
  const chosen=keep?first:second;
  roll('lucky-break-choose','bug-net:'+chosen.speciesId);
  assert.deepEqual(result(g).bugNetUses,before.bugNetUses);
  assert.equal(result(g).revisions.at(-1).battleTier.id,chosen.battleTierId);
  assert.equal(result(g).revisions.at(-1).permanentResident,false);
  assert.equal(lucky.availableForPlayer(g.state,'a'),false);
  g=run(g,'acquire',{actionId});
  assert.ok(g.state.pokemonRecords.some(p=>p.name===chosen.displayName));
  assert.equal(result(g).webHarvest.status,'pending');
  g=reverse(reverse(g));
  assert.deepEqual(result(g).luckyBreak.pending,pending);
  g=reverse(g);
  assert.deepEqual(result(g),before);
  assert.ok(lucky.availableForPlayer(g.state,'a'));
  roll('lucky-break',original.residentId);
  assert.deepEqual(result(g).luckyBreak.pending,pending);
});

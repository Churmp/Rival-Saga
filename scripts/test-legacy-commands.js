'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),commands=require('../legacy-commands.js'),timing=require('../provisional-declaration-runtime.js'),undo=require('../undo-commands.js');
function fixture(){const g={version:1,members:[{userId:'host',role:'owner'},{userId:'actor',role:'player'}],state:{series:'Kanto',gym:3,currentPhase:'action',phaseState:{},players:[{id:'a',siteUserId:'actor',name:'A',inventory:[]}],actionServiceSessions:[],log:[]}};timing.actionGymState(g.state,{create:true}).turnOrderPlayerIds=['a'];timing.reserveDestination(g.state,{playerId:'a',locationId:'legacy-access',serviceId:'legacy-access-visit',actionNumber:1,requestId:'reserve'},'now');return g;}
const c={command:'start',playerId:'a',requestId:'start',expectedVersion:1};
test('Legacy visit spends one shared Action, persists, retries once and host undo refunds',()=>{
 const original=fixture();let r=commands.execute(original,'actor',c,'now');assert.equal(r.ok,true,r.error);const g=JSON.parse(JSON.stringify(r.game)),gym=timing.actionGymState(g.state);assert.equal(timing.actionUsed(gym,'a',g.state),1);assert.equal(g.state.actionServiceSessions[0].locationId,'legacy-access');assert.equal(commands.execute(g,'actor',c,'later').duplicate,true);assert.equal(timing.actionUsed(timing.actionGymState(original.state),'a',original.state),0);
 const d=g.undoFoundation.decisions.at(-1),u={command:'undo',decisionId:d.id,requestId:'undo',expectedVersion:g.version};assert.equal(undo.execute(g,'actor',u,'later').status,403);r=undo.execute(g,'host',u,'later');assert.equal(r.ok,true,r.error);assert.equal(r.game.state.actionServiceSessions.length,0);assert.equal(timing.actionUsed(timing.actionGymState(r.game.state),'a',r.game.state),0);
});
test('Legacy visit rejects wrong actor, stale state, wrong reservation and repeated starts',()=>{
 const g=fixture();assert.equal(commands.execute(g,'host',c,'now').status,403);assert.equal(commands.execute(g,'actor',{...c,expectedVersion:0},'now').status,409);const x=structuredClone(g);timing.actionGymState(x.state).destinationCommit.locationId='ranger-base';assert.equal(commands.execute(x,'actor',c,'now').status,409);
 const next=commands.execute(g,'actor',c,'now').game;assert.equal(commands.execute(next,'actor',{...c,requestId:'second',expectedVersion:next.version},'now').status,409);
});
test('Legacy visit cannot be forged, erased, mutated or completed before its service resolves',()=>{
 const original=fixture(),g=commands.execute(original,'actor',c,'now').game;
 assert.equal(commands.snapshotConflict(g,structuredClone(g.state)),'');assert.ok(commands.snapshotConflict(original,g.state));
 for(const change of [s=>s.actionServiceSessions=[],s=>s.actionServiceSessions[0].selection={resolved:true},s=>timing.actionGymState(s).playerVisits.a[0].actionCost=0]){const x=structuredClone(g.state);change(x);assert.ok(commands.snapshotConflict(g,x));}
 const op=timing.actionDecisionContext(g.state).operation;assert.match(require('../action-operation-readiness.js').completionBlockReason(g.state,op),/Legacy service/);
 const changed=structuredClone(g);changed.state.actionServiceSessions[0].selection={resolved:true};assert.ok(require('../legacy-visit.js').reason(changed,g.undoFoundation.decisions[0]));
});

function funded(g=fixture()){g.state.players[0].inventory=[1,2,3].map(n=>({id:'ticket'+n,catalogId:'legacy-ticket',name:'Legacy Ticket',type:'TICKET'}));g.state.pokemonRecords=[1,2,3].map(n=>({id:'box'+n,name:'Pikachu',trainerId:'a',status:'Active',rosterType:'Legacy',legacyPool:'battle-box',effectBuffs:[{move:'Steam Eruption'}]}));g.state.pokemonRecords.push({id:'inactive',name:'Eevee',trainerId:'a',status:'Active',rosterType:'Legacy'});return commands.execute(g,'actor',c,'now').game;}
function run(g,command,extra={}){return commands.execute(g,'actor',{command,playerId:'a',requestId:command+g.version,expectedVersion:g.version,...extra},'later');}
function reverse(g){const d=g.undoFoundation.decisions.filter(d=>d.status==='available').at(-1);const r=undo.execute(g,'host',{command:'undo',decisionId:d.id,requestId:'undo'+g.version,expectedVersion:g.version},'later');assert.equal(r.ok,true,r.error);return r.game;}
test('Legacy Access and its Tickets pay the Routes Franchise Owner nothing through retry, reload and undo',()=>{
 const g=fixture();
 g.state.players.push({id:'b',balance:1500,inventory:[]});
 g.state.perkSystem={assignments:[{id:'routes',status:'active',playerId:'b',perkId:'franchise-owner',franchiseLocationId:'routes'}]};
 const visit=funded(g),request={command:'direct',pokemonId:'box1',playerId:'a',requestId:'direct',expectedVersion:visit.version};
 const result=commands.execute(visit,'actor',request,'now');
 assert.ok(result.ok,result.error);
 const saved=JSON.parse(JSON.stringify(result.game));
 assert.equal(saved.state.players[0].inventory.length,1);
 assert.equal(commands.execute(saved,'actor',request,'later').duplicate,true);
 const restored=reverse(saved);
 for(const game of [visit,saved,restored,reverse(restored)]){
   assert.equal(game.state.players[1].balance,1500);
   assert.ok(!game.state.moneyLedger?.some(r=>r.sourceType==='franchise-owner'));
 }
});
test('Direct retrieval charges two exact Tickets, preserves development, completes Action and reverses',()=>{
 const probe=run(funded(),'direct',{pokemonId:'box1'}).game;
 assert.deepEqual(probe.state.rosterAcquisitions.map(row=>[row.kind,row.playerId,row.pokemonId]),[['legacy-retrieval','a','box1']]);
 assert.equal(reverse(probe).state.rosterAcquisitions?.length||0,0);
 const g=funded(),r=run(g,'direct',{pokemonId:'box1'});assert.equal(r.ok,true,r.error);let next=JSON.parse(JSON.stringify(r.game));assert.equal(next.state.players[0].inventory.length,1);assert.equal(next.state.pokemonRecords[0].rosterType,'Active');assert.equal(next.state.pokemonRecords[0].effectBuffs[0].move,'Steam Eruption');assert.equal(timing.actionDecisionContext(next.state).operation,null);next=reverse(next);assert.deepEqual(next.state.pokemonRecords,g.state.pokemonRecords);assert.deepEqual(next.state.players[0].inventory,g.state.players[0].inventory);
});
test('Random reveal charges once and retains offers across choice undo, reveal undo and visit replay',()=>{
 let g=funded(),r=run(g,'random');assert.equal(r.ok,true,r.error);g=JSON.parse(JSON.stringify(r.game));const ids=g.state.actionServiceSessions[0].selection.offerIds;assert.equal(g.state.players[0].inventory.length,2);assert.equal(run(g,'choose',{pokemonId:'inactive'}).status,409);r=run(g,'choose',{pokemonId:ids[0]});assert.equal(r.ok,true,r.error);g=reverse(r.game);assert.equal(g.state.players[0].inventory.length,2);g=reverse(g);assert.equal(g.state.players[0].inventory.length,3);g=reverse(g);
 timing.reserveDestination(g.state,{playerId:'a',locationId:'legacy-access',serviceId:'legacy-access-visit',actionNumber:1,requestId:'again'},'later');g=run(g,'start').game;r=run(g,'random');assert.equal(r.ok,true,r.error);assert.deepEqual(r.game.state.actionServiceSessions[0].selection.offerIds,ids);
});
test('Transfer costs one Ticket, swaps pools and host undo restores both instances',()=>{
 const g=funded(),r=run(g,'transfer',{pokemonId:'inactive',outgoingId:'box1'});assert.equal(r.ok,true,r.error);const next=r.game;assert.equal(next.state.players[0].inventory.length,2);assert.equal(next.state.pokemonRecords[0].legacyPool,'inactive');assert.equal(next.state.pokemonRecords[3].legacyPool,'battle-box');assert.ok(next.state.pokemonRecords.every(p=>p.rosterType==='Legacy'));assert.deepEqual(reverse(next).state.pokemonRecords,g.state.pokemonRecords);
});
test('Insufficient Tickets, forged selections and current team references reject atomically',()=>{
 for(const change of [g=>g.state.players[0].inventory=[],g=>g.state.teambuilder={slots:[{pokemonRecordId:'box1'}]},g=>g.serverLockedTeams={'Kanto:G3':{a:{slots:[{pokemonRecordId:'box1'}]}}}]){const g=funded();change(g);const old=structuredClone(g);assert.equal(run(g,'direct',{pokemonId:'box1'}).status,409);assert.deepEqual(g,old);}
 const g=funded();assert.equal(run(g,'direct',{pokemonId:'inactive'}).status,409);assert.equal(run(g,'choose',{pokemonId:'box1'}).status,409);
});

test('Shared saves cannot change explicit Legacy pools or reverse a paid retrieval',()=>{
 const g=funded(),next=run(g,'direct',{pokemonId:'box1'}).game;
 for(const base of [g,next]){const changed=structuredClone(base.state);changed.pokemonRecords[0].rosterType=changed.pokemonRecords[0].rosterType==='Active'?'Legacy':'Active';assert.ok(commands.snapshotConflict(base,changed));assert.equal(commands.snapshotConflict(base,structuredClone(base.state)),'');}
});

test('Previously granted Legacy Tickets and Tokens can pay without changing their stored identity',()=>{
 for(const item of [{id:'old-ticket',name:'Legacy Ticket',type:'TICKET'},{id:'old-token',name:'Legacy Token',tokenType:'legacy',type:'TOKEN'}]){
 const g=funded();g.state.players[0].inventory=[item];const r=run(g,'random');assert.equal(r.ok,true,r.error);assert.equal(r.game.state.players[0].inventory.length,0);assert.deepEqual(reverse(r.game).state.players[0].inventory,[item]);
 }
 for(const item of [{id:'fake',catalogId:'potion',name:'Legacy Ticket'},{id:'fake',name:'Legacy Ticket',type:'TM'}]){const g=funded();g.state.players[0].inventory=[item];assert.equal(run(g,'random').status,409);}
});

test('Existing-save initialization fills capacity once without Action or Ticket cost',()=>{
 const g=fixture();timing.actionGymState(g.state).destinationCommit=null;
 g.state.pokemonRecords=Array.from({length:12},(_,i)=>({id:'old'+i,name:'Pikachu',trainerId:'a',rosterType:'Legacy',status:'Active',effectBuffs:[{move:'Steam Eruption'}]}));
 const r=run(g,'initialize');assert.equal(r.ok,true,r.error);const next=JSON.parse(JSON.stringify(r.game));assert.equal(next.state.pokemonRecords.filter(p=>p.legacyPool==='battle-box').length,8);assert.equal(next.state.pokemonRecords.filter(p=>p.legacyPool==='inactive').length,4);assert.equal(timing.actionUsed(timing.actionGymState(next.state),'a',next.state),0);assert.equal(next.state.players[0].inventory.length,0);assert.ok(next.state.pokemonRecords.every(p=>p.effectBuffs[0].move==='Steam Eruption'));assert.equal(next.state.log[0].undoable,false);
 assert.equal(run(next,'initialize').status,409);const forged=structuredClone(next.state);delete forged.legacyBoxInitializations;assert.ok(commands.snapshotConflict(next,forged));assert.deepEqual(g.state.pokemonRecords.map(p=>p.legacyPool),Array(12).fill(undefined));
});
test('Initialization includes small pools, respects later-Series capacity and refuses existing Legacy activity',()=>{
 for(const [series,count,expected]of [['Kanto',2,2],['Johto',15,11]]){const g=fixture();g.state.series=series;timing.actionGymState(g.state,{create:true}).destinationCommit=null;g.state.pokemonRecords=Array.from({length:count},(_,i)=>({id:'old'+i,name:'Eevee',trainerId:'a',status:'Active',rosterType:'Legacy'}));const r=run(g,'initialize');assert.equal(r.ok,true,r.error);assert.equal(r.game.state.pokemonRecords.filter(p=>p.legacyPool==='battle-box').length,expected);}
 const g=funded();assert.equal(run(g,'initialize').status,409);
});

test('Family Business funds one Old Friends retrieval, preserving saved choices and the exact Ticket on undo',()=>{
 const g=funded(),owner=g.state.players[0],perks=require('../perk-runtime');
 owner.perks=['Family Business','Old Friends'];owner.inventory=[];
 const grants=()=>perks.gymStartInventoryGrants(g.state,require('../token-shop-data'),require('../token-effect-contract'));
 owner.inventory=[{id:'old',name:'Legacy Token',type:'TOKEN'},{id:'ticket',catalogId:'legacy-ticket'}];
 assert.deepEqual(grants(),[]);
 owner.inventory.pop();
 const [{item}]=grants();assert.equal(item.type,'TICKET');assert.equal(item.catalogId,'legacy-ticket');
 owner.inventory=[item];
 for(const n of [4,5,6])g.state.pokemonRecords.push({...g.state.pokemonRecords[0],id:'box'+n});
 const reveal=run(g,'random');assert.equal(reveal.ok,true,reveal.error);
 const saved=JSON.parse(JSON.stringify(reveal.game)),ids=saved.state.actionServiceSessions[0].selection.offerIds;
 assert.equal(new Set(ids).size,5);assert.deepEqual(saved.state.players[0].inventory,[]);
 const chosen=run(saved,'choose',{pokemonId:ids[4]});assert.equal(chosen.ok,true,chosen.error);
 const restored=reverse(reverse(chosen.game));assert.deepEqual(restored.state.players[0].inventory,[item]);
 require('../token-control-effects').resolveColdWave(restored.state,{targetPlayerId:'a',choiceKind:'perks',sourceEffectId:'freeze'},{series:'Kanto',gym:3});
 assert.deepEqual(run(restored,'random').game.state.actionServiceSessions[0].selection.offerIds,ids.slice(0,3));
 assert.deepEqual(run(reverse(reveal.game),'random').game.state.actionServiceSessions[0].selection.offerIds,ids);
});

test('Bill waives one legal Transfer per Gym, preserves the Action and restores the use on undo',()=>{
 const game=funded(),player=game.state.players[0],perks=require('../perk-runtime');
 player.perks=['Bill'];player.inventory=[];
 const selection={pokemonId:'inactive',outgoingId:'box1',useBill:true};
 assert.equal(run(game,'direct',selection).status,400);
 assert.equal(run(game,'transfer',{...selection,outgoingId:'inactive'}).status,409);
 const input={command:'transfer',playerId:'a',requestId:'bill',expectedVersion:game.version,...selection};
 assert.equal(commands.execute(game,'host',input,'now').status,403);
 const result=commands.execute(game,'actor',input,'now');
 assert.equal(result.ok,true,result.error);
 const saved=JSON.parse(JSON.stringify(result.game)),session=saved.state.actionServiceSessions[0];
 assert.equal(session.selection.perkId,'bill');assert.deepEqual(session.selection.tickets,[]);
 assert.equal(timing.actionUsed(timing.actionGymState(saved.state),'a',saved.state),1);
 assert.equal(commands.execute(saved,'actor',input,'later').duplicate,true);
 assert.equal(commands.execute(saved,'actor',{...input,useBill:false},'later').status,409);
 const nextVisit=funded();nextVisit.state.players[0].perks=['Bill'];
 nextVisit.state.actionServiceSessions.push(session);
 assert.equal(run(nextVisit,'transfer',selection).status,409);
 assert.equal(run(nextVisit,'transfer',{...selection,useBill:false}).ok,true);
 nextVisit.state.gym++;assert.ok(perks.billTransferAvailable(nextVisit.state,'a'));
 const restored=reverse(saved);assert.ok(perks.billTransferAvailable(restored.state,'a'));
 assert.equal(restored.state.pokemonRecords.find(p=>p.id==='inactive').legacyPool,undefined);
 require('../token-control-effects').resolveColdWave(restored.state,{targetPlayerId:'a',choiceKind:'perks',sourceEffectId:'freeze'},{series:'Kanto',gym:3});
 assert.equal(run(restored,'transfer',selection).status,409);
});

test('Bill transfers without a fee for an unaffected Payday holder',()=>{
 const game=funded(),p=game.state.players[0];p.perks=['Bill'];p.inventory=[];p.balance=999;
 game.state.players.push({id:'b',balance:0});
 game.state.lingeringStatuses=[{id:'fee',type:'payday',status:'active',targetPlayerId:'b',series:'Kanto',gym:3}];
 const input={command:'transfer',playerId:'a',requestId:'bill-fee',expectedVersion:game.version,pokemonId:'inactive',outgoingId:'box1',useBill:true};
 const before=structuredClone(game);assert.equal(commands.execute(game,'actor',input,'now').ok,true);assert.deepEqual(game,before);
 p.balance=1000;const paid=commands.execute(game,'actor',input,'now');assert.equal(paid.ok,true,paid.error);
 assert.deepEqual(paid.game.state.players.map(p=>p.balance),[1000,0]);
 assert.equal(commands.execute(paid.game,'actor',input,'later').duplicate,true);
 assert.deepEqual(reverse(paid.game).state.players.map(p=>p.balance),[1000,0]);
});
for(const previous of [false,true])test('Legacy retrieval checks first application of the original rival Curse '+previous,()=>{
 const g=funded();Object.assign(g.state.players[0],{balance:500,perks:['Insurance Fraud']});
 g.state.players.push({id:'rival',name:'Rival',inventory:[]});
 g.state.lingeringStatuses=[{id:'toxic',sourceEffectId:'original',actorPlayerId:'rival',status:'active',isCurse:true,type:'curse-toxic-orb',
   series:'Kanto',gym:2,durationGyms:2,applicationScope:'globalSpecies',targetPokemonName:'Pikachu',affectedRosterInstanceIds:previous?['box1']:['earlier']}];
 const r=run(g,'direct',{pokemonId:'box1'});assert.ok(r.ok,r.error);
 const saved=JSON.parse(JSON.stringify(r.game));
 assert.equal(saved.state.players[0].balance,previous?500:3500);
 if(!previous)assert.equal(saved.state.moneyLedger[0].sourceEffectId,'original');
 const reversed=reverse(saved);assert.equal(reversed.state.players[0].balance,500);assert.deepEqual(reversed.state.pokemonRecords,g.state.pokemonRecords);
});

const lucky=require('../perk-lucky-break'),legacy=require('../legacy-services');
const reloadLegacy=g=>JSON.parse(JSON.stringify(g));
const offer=g=>g.state.actionServiceSessions[0].selection;
const challenger=g=>legacy.luckyOffers(g,['a'])[0]?.rerollId;
function luckyVisit(old=false,count=6){
  const g=funded();
  g.state.players[0].perks=['Lucky Break',...(old?['Old Friends']:[])];
  for(let n=4;n<=count;n++)g.state.pokemonRecords.push({...g.state.pokemonRecords[0],id:'box'+n});
  g.state.pokemonRecords.push({...g.state.pokemonRecords[0],id:'locked',teamLocked:true});
  return g;
}
function legacyStep(g,command,pokemonId){
  const req={command,playerId:'a',requestId:'check-'+g.version,expectedVersion:g.version,...(pokemonId?{pokemonId}:{})};
  const result=commands.execute(g,'actor',req,'now');
  assert.ok(result.ok,result.error);
  const saved=reloadLegacy(result.game);
  assert.equal(commands.execute(saved,'actor',req,'retry').duplicate,true);
  assert.equal(commands.execute(saved,'actor',{...req,pokemonId:'forged'},'retry').status,409);
  return saved;
}
for(const old of [false,true])for(const keep of ['original','reroll']){
  test('Lucky Break · Random Retrieval · Old Friends '+old+' · keep '+keep+' · one Ticket, exact identity and ordered undo',()=>{
    const visit=luckyVisit(old),first=legacyStep(visit,'random'),ids=offer(first).offerIds;
    assert.equal(ids.length,old?5:3);
    const compared=legacyStep(first,'lucky-break',ids[1]),other=challenger(compared);
    assert.match(other,/^box[1-6]$/);
    assert.ok(!ids.includes(other));
    assert.deepEqual(legacy.luckyOffers(compared,['rival']),[]);
    assert.deepEqual(offer(compared).offerIds,ids);
    assert.ok(!JSON.stringify(offer(compared)).includes(other));
    assert.ok(commands.snapshotConflict(compared,first.state));
    assert.equal(lucky.availableForPlayer(compared.state,'a'),false);
    assert.throws(()=>lucky.spendWheel(compared.state,{id:'vr',playerId:'a'}),/unavailable/);
    for(const command of ['choose','direct','random','transfer','lucky-break','lucky-keep-original','lucky-keep-reroll']){
      assert.equal(run(compared,command,{pokemonId:ids[0],...(command==='transfer'?{outgoingId:ids[1]}:{})}).status,409,command);
    }
    const kept=legacyStep(compared,'lucky-keep-'+keep,ids[1]);
    const expected=ids.slice();if(keep==='reroll')expected[1]=other;
    assert.deepEqual(offer(kept).offerIds,expected);
    assert.deepEqual(legacy.luckyOffers(kept,['a']),[]);
    assert.equal(run(kept,'choose',{pokemonId:keep==='reroll'?ids[1]:other}).status,409);
    assert.equal(run(kept,'lucky-break',{pokemonId:ids[0]}).status,409);
    const claimed=legacyStep(kept,'choose',expected[1]);
    assert.deepEqual(claimed.state.players[0].inventory,visit.state.players[0].inventory.slice(1));
    assert.deepEqual(claimed.state.rosterAcquisitions.map(a=>a.pokemonId),[expected[1]]);
    assert.equal(claimed.state.pokemonRecords.find(p=>p.id===expected[1]).effectBuffs[0].move,'Steam Eruption');
    assert.equal(timing.actionUsed(timing.actionGymState(claimed.state),'a',claimed.state),1);
    assert.equal(lucky.availableForPlayer(claimed.state,'a'),false);
    assert.equal(lucky.availableForPlayer({...claimed.state,gym:4},'a'),true);
    const back=reverse(claimed);assert.deepEqual(offer(back),offer(kept));
    const reopened=reverse(back);assert.equal(challenger(reopened),other);
    const restored=reverse(reopened);
    assert.ok(lucky.availableForPlayer(restored.state,'a'));
    assert.deepEqual(offer(restored),offer(first));
    assert.equal(challenger(legacyStep(restored,'lucky-break',ids[0])),other);
    const refunded=reverse(restored);
    assert.deepEqual(refunded.state.players[0].inventory,visit.state.players[0].inventory);
    const replay=legacyStep(refunded,'random');
    assert.deepEqual(offer(replay).offerIds,ids);
    assert.equal(challenger(legacyStep(replay,'lucky-break',ids[2])),other);
  });
}
test('Lucky Break · Legacy rejects wrong seat, stale offers, forged IDs, suppression and empty pools without spending',()=>{
  const g=legacyStep(luckyVisit(),'random'),pokemonId=offer(g).offerIds[0];
  assert.equal(commands.execute(g,'host',{command:'lucky-break',playerId:'a',pokemonId,requestId:'host',expectedVersion:g.version},'now').status,403);
  assert.equal(run(g,'lucky-break',{pokemonId,expectedVersion:1}).status,409);
  assert.equal(run(g,'lucky-break',{pokemonId,rerollId:'box3'}).status,400);
  assert.equal(run(g,'lucky-break',{pokemonId:'inactive'}).status,409);
  assert.equal(run(g,'lucky-break',{pokemonId:'locked'}).status,409);
  assert.equal(run({...g,state:lucky.spendWheel(g.state,{id:'r',playerId:'a'})},'lucky-break',{pokemonId}).status,409);
  for(const old of [true,false]){
    const short=legacyStep(luckyVisit(old,old?5:3),'random');
    assert.equal(run(short,'lucky-break',{pokemonId:offer(short).offerIds[0]}).status,409);
    assert.ok(lucky.availableForPlayer(short.state,'a'));
  }
  const blocked=reloadLegacy(g);
  blocked.state.lingeringStatuses=[{type:'cold-wave-suppression',status:'active',series:'Kanto',gym:3,targetPlayerId:'a',payload:{suppressedSystem:'perks'}}];
  assert.equal(run(blocked,'lucky-break',{pokemonId}).status,409);
  const compared=legacyStep(g,'lucky-break',pokemonId);
  compared.state.pokemonRecords.find(p=>p.id===challenger(compared)).reserved=true;
  assert.equal(run(compared,'lucky-keep-reroll',{pokemonId}).status,409);
  assert.ok(run(compared,'lucky-keep-original',{pokemonId}).ok);
});

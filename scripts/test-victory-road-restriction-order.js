'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const L=require('../victory-road-ledger'),R=require('../victory-road-rewards'),C=require('../victory-road-roll-commands');
function fixture(slice='restriction-order',gate='control'){
 const g={version:1,members:[{userId:'host',role:'owner'}],state:{series:'Kanto',gym:2,players:[{id:'a',siteUserId:'alice',name:'A',inventory:[],balance:5000,badgePoints:3}],pokemonRecords:[],lingeringStatuses:[],phaseState:{'Kanto:G2':{currentPhase:'battle-results',flowState:'victoryRoad'}},gymResults:[{id:'result',key:'Kanto:G2',finalizedAt:'now',placements:[{playerId:'a',rank:2}]}]}};
 const pool=require('../victory-road-runtime').gatePool(2);let weight=0;for(const row of pool){if(row.id===gate)break;weight+=row.weight;}
 const draws=[(weight+.01)/100,.99],start=L.start(g,{playerId:'a',expectedVersion:1,requestId:'start'},{now:'now',random:()=>draws.shift()});assert.equal(start.ok,true,start.reason);g.victoryRoad=start.ledger;assert.equal(start.roll.gateId,gate);
 const slices=require('../victory-road-runtime').slicePool(gate,2);
 const point=slices.slice(0,slices.findIndex(s=>s.id===slice)).reduce((n,s)=>n+s.weight,.01)/100;
 const selected=L.select(g,{playerId:'a',rollId:start.roll.id,expectedVersion:1,requestId:'select'},{now:'now',eligibility:()=>true,random:()=>point});assert.equal(selected.ok,true,selected.reason);g.victoryRoad=selected.ledger;assert.equal(selected.roll.sliceId,slice);
 return g;
}
function completeReward(g,user,c,now){
 const r=R.execute(g,user,c,now);if(!r.ok)return r;
 const event=r.game.state.interactionEvents?.find(e=>e.sourceType==='victory-road-hostile'&&e.status==='open');if(!event)return r;
 assert.deepEqual(r.game.state.lingeringStatuses,g.state.lingeringStatuses);
 assert.equal(r.game.victoryRoad.rolls[0].rewardStatus,'pending');
 const passed=require('./referee-response-fixture').passAll(r.game),finished=require('../referee-auto-resolution').advance(passed,event.id,now);
 assert.equal(finished.waiting,'',finished.error);return {...r,game:finished.game};
}
function reverseReward(g){const undo=require('../referee-resolution-undo'),decision=g.undoFoundation?.decisions.at(-1);if(!decision)return R.execute(g,'host',command(g,'undo-reward'),'later');const reason=undo.reason(g,decision);if(reason)return {ok:false,reason};const next=structuredClone(g);undo.reverse(next,decision);return {ok:true,game:next};}
const command=(g,command='claim',requestId=command)=>({command,playerId:'a',rollId:g.victoryRoad.rolls[0].id,expectedVersion:g.version,requestId});
function accept(g){const r=C.execute(g,'alice',{...command(g,'accept-spin'),spinStage:'slice'},'now');assert.equal(r.ok,true,r.reason);return r.game;}

function targets(g){g.state.pokemonRecords=[{id:'own',name:'Abra',trainerId:'a',status:'Active',rosterType:'Active'},{id:'rival',name:'Abra',trainerId:'b',status:'Active',rosterType:'Active'},{id:'second',name:'Pikachu',trainerId:'b',status:'Active',rosterType:'Active'}];g.state.players.push({id:'b',name:'B',inventory:[],balance:0});return g;}
function rivalGame(slice,gate){
 const g=accept(targets(fixture(slice,gate)));
 const rows=g.state.pokemonRecords;
 rows.push({...rows[2],id:'third',name:'Eevee'},{...rows[2],id:'fourth',name:'Mew'});
 for(const p of rows)p.effectBuffs=[{id:p.id+'-buff',type:'levelBonus',amount:2,status:'active',duration:'permanent',label:'+2 Levels'}];
 require('./double-major-test-fixture')(g.state,'a','Rival').infamy={current:3,max:5};
 return g;
}
const infamy=g=>g.state.doubleMajor.byPlayerId.a.infamy.current;
const reload=g=>JSON.parse(JSON.stringify(g));
test('Dirty Tricks cannot override fixed Control limits or choose automatic Battle targets',()=>{
 for(const slice of ['wicked-blow','surging-strikes','no-escape','new-tricks']){
  const g=rivalGame(slice),before=reload(g);
  assert.equal(require('../victory-road-dirty-tricks').payment(g,g.victoryRoad.rolls[0],'alice'),undefined);
  const attempt=R.execute(g,'alice',{...command(g),dirtyTricks:true,choices:[{pokemonId:'second'},{pokemonId:'third'}]},'now');
  assert.equal(attempt.ok,false,slice);
  assert.deepEqual(reload(g),before);
 }
});
for(const [slice,choices] of [
 ['restriction-order',['Abra','Pikachu','Eevee'].map(speciesName=>({speciesName}))],
 ['the-smog-thickens',['own','rival','second','third'].map(pokemonId=>({pokemonId}))]
]){
 test(slice+' Dirty Tricks checks ownership, distinct targets, replay and host undo without rerolling',()=>{
  const g=rivalGame(slice),before=reload(g),c={...command(g),choices,dirtyTricks:true};
  for(const bad of [choices.slice(1),[...choices,choices[0]],[...choices.slice(1),choices[1]]])
    assert.equal(R.execute(g,'alice',{...c,choices:bad},'now').ok,false);
  assert.equal(R.execute(g,'host',c,'now').ok,false);
  assert.equal(R.execute(g,'alice',{...command(g),choices},'now').ok,false);
  const poor=reload(g);poor.state.doubleMajor.byPlayerId.a.infamy.current=1;
  assert.equal(R.execute(poor,'alice',c,'now').ok,false);
  const start=R.execute(g,'alice',c,'now');assert.ok(start.ok,start.reason);
  const pending=reload(start.game),decision=pending.undoFoundation.decisions.at(-1);
  assert.deepEqual(reload(g),before);
  assert.equal(infamy(pending),1);
  assert.equal(R.execute(pending,'alice',c,'later').duplicate,true);
  assert.equal(R.execute(pending,'alice',{...command(pending),choices:choices.slice(1)},'later').ok,false);
  assert.ok(require('../victory-road-dirty-tricks').reason(require('./referee-response-fixture').passAll(reload(pending)),decision));
  const undo=require('../undo-commands').execute(pending,'host',{command:'undo',decisionId:decision.id,requestId:'undo',expectedVersion:pending.version},'corrected');
  assert.ok(undo.ok,undo.reason);
  assert.equal(infamy(undo.game),3);
  assert.match(R.snapshotConflict(pending,undo.game.state),/history/);
  assert.equal(R.snapshotConflict(pending,undo.game.state,{undoDecision:decision}),'');
  const tampered=reload(undo.game.state);
  tampered.log.find(row=>row.id===decision.id).item='changed';
  assert.match(R.snapshotConflict(pending,tampered,{undoDecision:decision}),/history/);
  assert.equal(undo.game.state.interactionEvents.length,0);
  assert.deepEqual(reload(undo.game).victoryRoad.rolls,before.victoryRoad.rolls);
  const done=completeReward(undo.game,'alice',{...c,expectedVersion:undo.game.version,requestId:'again'},'later');
  assert.ok(done.ok,done.reason);
  const saved=reload(done.game);
  if(slice==='restriction-order')assert.equal(saved.state.lingeringStatuses.length,3);
  else assert.equal(saved.state.pokemonRecords.filter(p=>p.effectBuffs[0].status==='removed').length,4);
  assert.equal(infamy(saved),2);
  const reverse=reverseReward(saved);assert.ok(reverse.ok,reverse.reason);
  assert.equal(infamy(reverse.game),1);
  assert.deepEqual(reverse.game.state.pokemonRecords,before.state.pokemonRecords);
  assert.deepEqual(reverse.game.state.lingeringStatuses,[]);
 });
}
for(const [gate,slice] of [['identity','loadout-reroll'],...['incinerate','asset-seizure','total-embargo','loadout-reroll','rebrand'].map(name=>['control',name])]){
 test(gate+' '+slice+' Dirty Tricks keeps normal rival quotas and resolves one more legal target',()=>{
  const g=rivalGame(slice,gate),s=g.state;
  s.players.push({id:'c',name:'C',inventory:[]},{id:'d',name:'D',inventory:[]});
  const resource=['incinerate','asset-seizure'].includes(slice);
  let choices=['b','c',...(slice==='rebrand'?['d']:[])].map(playerId=>({playerId}));
  if(resource){
   choices=[];
   for(const p of s.players.slice(1,3)){
    for(let i=0;i<4;i++){
     const id=p.id+i;
     p.inventory.push(slice==='incinerate'?{id,name:'Leftovers',type:'ITEM'}:{id,name:'Restrict',type:'TOKEN',tokenDefinitionId:'restrict-token'});
     if(i<2||p.id==='c'&&i===2)choices.push({playerId:p.id,resourceId:id});
    }
   }
   const invalid=[...choices.slice(1),{playerId:'c',resourceId:'c3'}];
   assert.equal(R.execute(g,'alice',{...command(g),dirtyTricks:true,choices:invalid},'now').ok,false);
  }
  if(slice==='loadout-reroll'){s.players[1].perks=['Clearance Hunter'];s.players[2].perks=['Quest Log'];}
  if(slice==='rebrand')s.players.forEach((p,i)=>p.trainerClass=['Ranger','Hiker','Fisherman','Youngster'][i]);
  const c={...command(g),choices,dirtyTricks:true};
  assert.equal(R.execute(g,'alice',{...command(g),choices},'now').ok,false);
  assert.equal(R.execute(g,'alice',{...c,choices:[...choices.slice(1),choices.at(-1)]},'now').ok,false);
  const pending=R.execute(g,'alice',c,'now');
  assert.ok(pending.ok,pending.reason);
  const start=reload(pending.game);
  assert.equal(infamy(start),1);
  assert.equal(R.execute(start,'alice',c,'later').duplicate,true);
  const done=completeReward(g,'alice',c,'later');
  assert.ok(done.ok,done.reason);
  const saved=reload(done.game);
  if(resource)assert.deepEqual(saved.state.players.slice(1).map(p=>p.inventory.length),[2,1,0]);
  if(slice==='total-embargo')assert.deepEqual(saved.state.lingeringStatuses.map(s=>s.targetPlayerId),['b','c']);
  if(slice==='loadout-reroll')assert.equal(Object.keys(saved.victoryRoadLoadoutResults).length,2);
  if(slice==='rebrand')assert.deepEqual(saved.state.classAcquisitions.map(r=>r.status),['awaiting-roll','queued','queued']);
  if(slice!=='rebrand')assert.equal(infamy(saved),3);
  const reverse=reverseReward(saved);assert.ok(reverse.ok,reverse.reason);
  assert.equal(infamy(reverse.game),1);
  assert.deepEqual(reverse.game.state.players.map(p=>p.inventory),s.players.map(p=>p.inventory));
  assert.deepEqual(reverse.game.state.lingeringStatuses,[]);
 });
}
test('Rookie redirects only the extra Total Embargo rival, preserving the paid declaration through resolution undo',()=>{
 const g=rivalGame('total-embargo'),s=g.state;
 s.players.push({id:'c',name:'C',inventory:[]},{id:'d',name:'D',inventory:[]});
 Object.assign(s.players[1],{trainerClass:'Youngster',trainerClassInstanceId:'young'});
 s.classStateByPlayerId={b:{className:'Youngster',instanceId:'young'}};
 for(const player of s.players)player.seriesPerformance=[{label:s.series,sagaPoints:player.id==='a'?9:1}];
 const choices=[{playerId:'b'},{playerId:'c'}];
 const pending=R.execute(g,'alice',{...command(g),choices,dirtyTricks:true},'now');
 assert.ok(pending.ok,pending.reason);
 const e=pending.game.state.interactionEvents[0];
 const offer=require('../class-rookie-response').offer(pending.game,e,'b');
 assert.deepEqual(offer.originals.map(row=>row.id),['b','c']);
 const input={activityId:e.id,playerId:'b',classAbility:'rookie-interference',requestId:'rookie',
  promptId:offer.promptId,originalId:'c',replacementId:'d',expectedVersion:pending.game.version};
 const response=require('../referee-response-command');
 assert.equal(response.apply(pending.game,{...input,replacementId:'b'}).ok,false);
 const declared=response.apply(pending.game,input);assert.ok(declared.ok,declared.error);
 const pass=require('./referee-response-fixture').passAll,passed=pass(declared.game);
 const changed=require('../referee-response-resolution').apply(passed,{...input,requestId:'redirect',
  promptId:declared.response.promptStepId,expectedVersion:passed.version});
 assert.ok(changed.ok,changed.error);
 const done=require('../referee-auto-resolution').advance(pass(reload(changed.game)),e.id,'later');
 assert.equal(done.waiting,'',done.error);
 assert.deepEqual(done.game.state.lingeringStatuses.map(r=>r.targetPlayerId),['b','d']);
 assert.deepEqual(done.game.state.doubleMajor.byPlayerId.a.infamy.credited,['b','d']);
 const reversed=reverseReward(reload(done.game));assert.ok(reversed.ok,reversed.reason);
 assert.equal(infamy(reversed.game),1);
 assert.deepEqual(reversed.game.victoryRoad.rolls[0].hostileResponse.choices,choices);
});
test('Restriction Order authoritative selection, species copies, next-two-Gym duration, persistence and undo',()=>{
 const g=accept(targets(fixture())),before=structuredClone(g),c={...command(g),choices:[{speciesName:'Abra'},{speciesName:'Pikachu'}]},E=require('../token-control-effects');
 for(const choices of [[{speciesName:'Abra'}],[{speciesName:'Abra'},{speciesName:'Abra'}],[{speciesName:'Mew'},{speciesName:'Abra'}]])assert.equal(R.execute(g,'alice',{...c,choices},'now').ok,false);
 assert.equal(R.execute(g,'stranger',c,'now').ok,false);
 const r=completeReward(g,'alice',c,'now');assert.equal(r.ok,true,r.reason);assert.deepEqual(g,before);const saved=JSON.parse(JSON.stringify(r.game));assert.equal(R.execute(saved,'alice',c,'later').duplicate,true);assert.equal(saved.state.lingeringStatuses.length,2);assert.equal(saved.state.interactionEvents[0].status,'resolved');
 const s=saved.state,opts=gym=>({state:s,series:'Kanto',gym,seriesOrder:['Kanto']});for(const p of s.pokemonRecords){assert.equal(E.statusAffectsPokemon(s.lingeringStatuses.find(t=>t.targetPokemonName===p.name),p,opts(2)),false);assert.equal(E.battleLegality({...s,gym:3},p,p.name,opts(3)).legal,false);assert.equal(E.battleLegality({...s,gym:4},p,p.name,opts(4)).legal,false);assert.equal(E.battleLegality({...s,gym:5},p,p.name,opts(5)).legal,true);}
 const forged=structuredClone(s);forged.lingeringStatuses=[];assert.ok(R.snapshotConflict(saved,forged));
 const changed=structuredClone(saved);changed.state.lingeringStatuses[0].status='removed';assert.equal(R.execute(changed,'host',command(changed,'undo-reward'),'later').ok,false);
 const u=reverseReward(saved);assert.equal(u.ok,true,u.reason);assert.deepEqual(u.game.state.lingeringStatuses,[]);
});
test('Shortfalls and Ceasefire do not invent targets; nonempty rewards complete through responses',()=>{
 for(const empty of [false,true]){const g=accept(targets(fixture()));g.state.pokemonRecords=empty?[]:g.state.pokemonRecords.filter(p=>p.name==='Abra');const r=completeReward(g,'alice',{...command(g),choices:empty?[]:[{speciesName:'Abra'}]},'now');assert.equal(r.ok,true,r.reason);assert.equal(r.game.state.lingeringStatuses.length,empty?0:1);}
 const g=accept(targets(fixture()));g.state.modifierInstances=[{modifierId:'ceasefire',gymKey:'Kanto:G2',status:'active'}];assert.equal(R.execute(g,'alice',{...command(g),choices:[{speciesName:'Abra'}]},'now').ok,false);assert.equal(R.execute(g,'alice',{...command(g),choices:[]},'now').ok,true);
});
test('Substitute excludes only its copy, consumes once, and reward undo restores it',()=>{
 const g=accept(targets(fixture())),E=require('../token-control-effects');E.resolveSubstitutePlacement(g.state,{targetPokemonId:'rival',actorPlayerId:'b',sourceEffectId:'sub'},{series:'Kanto',gym:2,makeId:()=> 'sub'});const before=structuredClone(g.state.lingeringStatuses);
 const r=completeReward(g,'alice',{...command(g),choices:[{speciesName:'Abra'},{speciesName:'Pikachu'}]},'now');assert.equal(r.ok,true,r.reason);
 const status=r.game.state.lingeringStatuses.find(s=>s.type==='restrict'&&s.targetPokemonName==='Abra');assert.ok(status.excludedRosterInstanceIds.includes('rival'));assert.equal(r.game.state.lingeringStatuses.find(s=>s.id==='sub').status,'consumed');
 const u=reverseReward(r.game);assert.equal(u.ok,true,u.reason);assert.deepEqual(u.game.state.lingeringStatuses,before);
});
for(const sourceType of ['victory-road','momentum-wheel'])test(`Scheduled ${sourceType} Restriction Order survives actual Series transition and ends after next two Gyms`,()=>{
 const g=require('./series-transition-fixture')(),order=require('../victory-road-restriction-order'),E=require('../token-control-effects');g.state.players.find(p=>p.id==='a').balance=0;g.state.pokemonRecords.push({id:'test',name:'Abra',trainerId:'a',status:'Active',rosterType:'Active'});
 const legal=order.candidates(g.state),r=order.apply(g,{id:'carry',playerId:'a',placement:2,sliceAcceptedAt:'yes',sourceType},legal.slice(0,2).map(p=>({speciesName:p.name})),'now');g.state=r.state;
 const result=require('../series-transition-commands').execute(g,'host',{command:'finalize-series',nextSeries:'Hoenn',requestId:'order-carry',expectedVersion:g.version},'2026-11-26T12:00:00Z');assert.equal(result.ok,true,result.error);const s=result.game.state,st=s.lingeringStatuses.find(t=>t.payload?.restrictionOrder);assert.equal(st.status,'active');assert.equal(st.sourceType,sourceType);
 for(const [gym,active] of [[1,true],[2,true],[3,false]])assert.equal(E.statusIsActive(st,{series:'Hoenn',gym,seriesOrder:s.seriesOrder}),active);
});

test('Existing personal Restrict immunity and Safe Haven protect only their exact recipients',()=>{
 const g=accept(targets(fixture()));g.state.lingeringStatuses=[
 {id:'haven',type:'victory-road-safe-haven',targetPokemonId:'rival',targetPlayerId:'b',status:'active',series:'Kanto',gym:1,durationGyms:3},
 {id:'immunity',type:'victory-road-jailbreak',targetPlayerId:'a',status:'active',series:'Kanto',gym:2,durationGyms:2}
 ];
 const r=completeReward(g,'alice',{...command(g),choices:[{speciesName:'Abra'},{speciesName:'Pikachu'}]},'now');assert.equal(r.ok,true,r.reason);
 const st=r.game.state.lingeringStatuses.find(s=>s.type==='restrict'&&s.targetPokemonName==='Abra');assert.ok(st.excludedRosterInstanceIds.includes('rival'));assert.ok(st.excludedRosterInstanceIds.includes('own'));assert.equal(r.game.state.lingeringStatuses.find(s=>s.id==='haven').status,'active');
});

function compensationRich(g){for(const p of g.state.players){p.balance=2000;p.trainerClass='Rich Kid';p.trainerClassInstanceId='rich-'+p.id;(g.state.classStateByPlayerId||={})[p.id]={className:'Rich Kid',instanceId:p.trainerClassInstanceId,premiumSelectionCharges:2};}return g;}
test('Compensation Restriction Order pays once per rival for scheduled species and excludes protected copies',()=>{for(const protectAll of [false,true]){const g=compensationRich(accept(targets(fixture())));if(protectAll){const E=require('../token-control-effects');for(const id of ['rival','second'])E.resolveSubstitutePlacement(g.state,{targetPokemonId:id,actorPlayerId:'b',sourceEffectId:'sub-'+id},{series:'Kanto',gym:2,makeId:()=> 'sub-'+id});}const r=completeReward(g,'alice',{...command(g),choices:[{speciesName:'Abra'},{speciesName:'Pikachu'}]},'now');assert.equal(r.ok,true,r.reason);assert.equal(r.game.state.players.find(p=>p.id==='b').balance,protectAll?2000:3000);assert.equal(r.game.state.players[0].balance,2000);const u=reverseReward(JSON.parse(JSON.stringify(r.game)));assert.equal(u.ok,true,u.reason);assert.equal(u.game.state.players.find(p=>p.id==='b').balance,2000);assert.equal(u.game.state.classCompensationPayouts?.length||0,0);}});

test('Best Friend escapes Restriction Order while other species copies remain restricted; reload and undo',()=>{
 const g=accept(targets(fixture()));Object.assign(g.state.players.find(p=>p.id==='b'),{trainerClass:'Veteran',trainerClassInstanceId:'v'});g.state.classStateByPlayerId={b:{className:'Veteran',instanceId:'v',bestFriendPokemonId:'rival'}};
 const c={...command(g),choices:[{speciesName:'Abra'},{speciesName:'Pikachu'}]},r=completeReward(g,'alice',c,'now');assert.ok(r.ok,r.reason);const saved=JSON.parse(JSON.stringify(r.game)),E=require('../token-control-effects');assert.equal(R.execute(saved,'alice',c,'retry').duplicate,true);
 for(const gym of [3,4]){const state={...saved.state,gym},options={series:'Kanto',gym,seriesOrder:['Kanto']};assert.equal(E.battleLegality(state,state.pokemonRecords.find(p=>p.id==='rival'),'Abra',options).legal,true);assert.equal(E.battleLegality(state,state.pokemonRecords.find(p=>p.id==='own'),'Abra',options).legal,false);}
 const u=reverseReward(saved);assert.ok(u.ok,u.reason);assert.deepEqual(u.game.state.lingeringStatuses,[]);
});
function addLegacyCopies(state,trainerId) {
 const rows=[
  {id:trainerId+'-history',trainerId,name:'Abra',rosterType:'Legacy',status:'Active'},
  {id:trainerId+'-box',trainerId,name:'Pikachu',rosterType:'Legacy',legacyPool:'battle-box',status:'Active'}
 ];
 state.pokemonRecords.push(...rows);
 return rows;
}
for(const protectedCount of [0,1,2])test('Restriction Order ignores both Legacy pools with '+protectedCount+' protected Active copies',()=>{
 const g=accept(targets(fixture())),E=require('../token-control-effects');
 g.state.players.push({id:'c',name:'C',inventory:[],balance:0});
 compensationRich(g);
 const stored=[...addLegacyCopies(g.state,'b'),...addLegacyCopies(g.state,'c')];
 for(const id of ['rival','second'].slice(0,protectedCount)){
  E.resolveSubstitutePlacement(g.state,{targetPokemonId:id,actorPlayerId:'b',sourceEffectId:'sub-'+id},{series:'Kanto',gym:2,makeId:()=> 'sub-'+id});
 }
 const before=reload(g.state);
 const result=completeReward(g,'alice',{...command(g),choices:[{speciesName:'Abra'},{speciesName:'Pikachu'}]},'now');
 assert.ok(result.ok,result.reason);
 const saved=reload(result.game),s=saved.state;
 assert.deepEqual(s.players.map(p=>p.balance),[2000,protectedCount===2?2000:3000,2000]);
 const paid=protectedCount===2?[]:['b'];
 assert.deepEqual((s.classCompensationPayouts||[]).map(r=>r.playerId),paid);
 assert.deepEqual((s.moneyLedger||[]).filter(r=>r.sourceType==='class-compensation').map(r=>r.playerId),paid);
 const restrictions=s.lingeringStatuses.filter(r=>r.payload?.restrictionOrder);
 assert.equal(restrictions.length,2);
 for(const p of stored)assert.ok(restrictions.every(r=>!r.affectedRosterInstanceIds.includes(p.id)&&!r.excludedRosterInstanceIds.includes(p.id)));
 assert.deepEqual(s.pokemonRecords,before.pokemonRecords);
 // A later retrieval still respects the scheduled species Restrict.
 const retrieved=require('../legacy-roster').retrieve(s,'b','b-box');
 const box=retrieved.pokemonRecords.find(p=>p.id==='b-box');
 for(const gym of [3,4,5])assert.equal(E.battleLegality({...retrieved,gym},box,box.name,{series:'Kanto',gym,seriesOrder:['Kanto']}).legal,gym===5);
 const u=reverseReward(saved);assert.ok(u.ok,u.reason);
 assert.deepEqual(u.game.state.lingeringStatuses,before.lingeringStatuses);
 assert.deepEqual(u.game.state.pokemonRecords,before.pokemonRecords);
 assert.deepEqual(u.game.state.players.map(p=>p.balance),[2000,2000,2000]);
 assert.deepEqual(u.game.state.moneyLedger||[],before.moneyLedger||[]);
 assert.deepEqual(u.game.state.classCompensationPayouts||[],[]);
});

for(const protect of [false,true])test('Presence protects exact Restriction Order copies, preserves future species rule, and undoes '+protect,()=>{
 let g=accept(targets(fixture()));Object.assign(g.state.players[1],{siteUserId:'bob',trainerClass:'Ace Trainer',trainerClassInstanceId:'ace'});
 addLegacyCopies(g.state,'b');
 g.state.classStateByPlayerId={b:{className:'Ace Trainer',instanceId:'ace',presence:2,presenceGymKey:'Kanto:G2'}};
 const claim=R.execute(g,'alice',{...command(g),choices:[{speciesName:'Abra'},{speciesName:'Pikachu'}]},'now');assert.ok(claim.ok,claim.reason);
 g=require('./referee-response-fixture').passAll(claim.game);const e=g.state.interactionEvents.find(e=>e.status==='open');
 const staged=require('../referee-resolution-command').apply(g,{activityId:e.id,promptId:'event:'+e.id,playerId:'a',expectedVersion:g.version,requestId:'finish'},'now');assert.ok(staged.ok,staged.error);g=staged.game;
 assert.equal(g.state.lingeringStatuses.length,0);assert.equal(g.state.classStateByPlayerId.b.presence,2);
 const pending=g.state.interactionEvents.find(e=>e.payload.presencePending);assert.deepEqual(new Set(pending.payload.presencePending.pokemonIds),new Set(['rival','second']));
 const api=require('../class-presence-choice'),body={playerId:'b',activityId:e.id,protect,pokemonIds:protect?['rival','second']:[],expectedVersion:g.version,requestId:'choose-presence'};
 assert.equal(api.execute(g,'host',body).status,403);
 const r=api.execute(JSON.parse(JSON.stringify(g)),'bob',body);assert.ok(r.ok,r.error);assert.equal(api.execute(r.game,'bob',body).duplicate,true);
 const s=r.game.state,E=require('../token-control-effects');assert.equal(s.classStateByPlayerId.b.presence,protect?0:2);assert.equal(s.lingeringStatuses.filter(s=>s.type==='restrict').length,2);
 for(const p of s.pokemonRecords.filter(p=>p.rosterType==='Active')){const opts={state:s,series:'Kanto',gym:3,seriesOrder:['Kanto']};assert.equal(E.battleLegality({...s,gym:3},p,p.name,opts).legal,protect&&p.trainerId==='b');}
 const future={id:'future',name:'Abra',trainerId:'b',status:'Active',rosterType:'Active'};assert.equal(E.battleLegality({...s,gym:3,pokemonRecords:[...s.pokemonRecords,future]},future,'Abra',{series:'Kanto',gym:3,seriesOrder:['Kanto']}).legal,false);
 const u=reverseReward(r.game);assert.ok(u.ok,u.reason);assert.equal(u.game.state.classStateByPlayerId.b.presence,2);assert.equal(u.game.state.lingeringStatuses.length,0);
});

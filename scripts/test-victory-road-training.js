'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),T=require('../victory-road-training');
function fixture(){return {state:{series:'Kanto',gym:2,seriesOrder:['Kanto'],players:[{id:'a'}],pokemonRecords:[{id:'abra',name:'Abra',trainerId:'a',status:'Active',rosterType:'Active',effectBuffs:[]},{id:'other',name:'Abra',trainerId:'b',status:'Active',rosterType:'Active'}],lingeringStatuses:[]}};}
test('Headstart and Fast Track expire on their authoritative Gym boundaries',()=>{
 const reward=require('../victory-road-headstart'),lifecycle=require('../referee-lifecycle');
 let {state}=fixture();
 for(const sliceId of ['headstart','fast-track'])state=reward.apply(state,{id:sliceId,sliceId,playerId:'a'},'now').state;
 const advance=gym=>{
  state.gym=gym;
  state.phaseState={[`Kanto:G${gym}`]:{currentPhase:'start'}};
  const before=structuredClone(state);
  const patch=lifecycle.settle(state,'later');
  assert.equal(lifecycle.merge(before,patch),true);
  assert.deepEqual(before.lingeringStatuses,state.lingeringStatuses);
  return patch.statuses.map(row=>row.after.type);
 };
 assert.deepEqual(advance(3),[]);
 assert.deepEqual(advance(4),['victory-road-fast-track']);
 assert.deepEqual(advance(5),['victory-road-headstart']);
 assert.deepEqual(advance(5),[]);
});
test('Training Gate now explicitly classifies all weighted rewards without dropping unsupported slices',()=>{
 const g=fixture(),roll={gateId:'training',playerId:'a',placement:1};
 const eligibility=require('../victory-road-eligibility'),runtime=require('../victory-road-runtime');
 for(const row of runtime.slicePool('training',1))assert.equal(typeof eligibility.forRoll(g,roll)(row.id),'boolean',row.id);
 const pool=eligibility.pool(g,roll);assert.ok(pool.some(row=>row.id==='rare-candy-xl'));assert.ok(!pool.some(row=>row.id==='power-level'));
 g.state.gym=9;g.state.pokemonRecords[0].name='Butterfree';assert.ok(eligibility.pool(g,roll).some(row=>row.id==='power-level'));
});
test('Power Level requires a fully evolved exact target and awards uncapped tier-distance levels; XL gives ten',()=>{
 const g=fixture();g.state.gym=9;g.state.pokemonRecords[0].name='Butterfree';
 let roll={id:'power',gateId:'training',sliceId:'power-level',playerId:'a'};
 assert.equal(T.candidates(g.state,'a',roll.sliceId)[0].levels,28);
 const applied=T.apply(g,roll,[{pokemonId:'abra'}],'now');assert.equal(applied.state.pokemonRecords[0].effectBuffs[0].amount,28);
 assert.deepEqual(T.reverse(applied.state,applied.patch),g.state);
 g.state.pokemonRecords[0].name='Caterpie';assert.equal(T.candidates(g.state,'a',roll.sliceId).length,0);assert.throws(()=>T.apply(g,roll,[{pokemonId:'abra'}],'now'));
 g.state.pokemonRecords[0].name='Alakazam';g.state.gym=8;assert.equal(T.candidates(g.state,'a',roll.sliceId).length,0);
 g.state.gym=9;assert.equal(T.candidates(g.state,'a',roll.sliceId)[0].levels,8);
 roll={...roll,sliceId:'rare-candy-xl'};assert.equal(T.apply(g,roll,[{pokemonId:'abra'}],'now').state.pokemonRecords[0].effectBuffs[0].amount,10);
});
test('Intensive Training grants five levels once and two distinct legal moves to one Pokemon',()=>{
 const g=fixture(),roll={id:'intensive',gateId:'training',sliceId:'intensive-training',playerId:'a'};
 const moves=T.candidates(g.state,'a',roll.sliceId)[0].moves;
 const choices=moves.slice(0,2).map(move=>({pokemonId:'abra',move})),result=T.apply(g,roll,choices,'now');
 const buffs=result.state.pokemonRecords[0].effectBuffs;
 assert.deepEqual(buffs.filter(b=>b.type==='levelBonus').map(b=>b.amount),[5]);
 assert.deepEqual(buffs.filter(b=>b.type==='moveGrant').flatMap(b=>b.moveNames),moves.slice(0,2));
 assert.deepEqual(T.reverse(result.state,result.patch),g.state);
 assert.throws(()=>T.apply(g,roll,[choices[0],choices[0]],'now'));
 assert.throws(()=>T.apply(g,roll,[choices[0],{...choices[1],pokemonId:'other'}],'now'));
});
test('Ace Pass waives exact Pokemon Badge costs in the next two Gyms through the second Battle, then expires',()=>{
 const g=fixture();g.state.gym=9;g.state.seriesOrder=['Kanto','Johto'];
 const result=T.apply(g,{id:'ace',gateId:'training',sliceId:'ace-pass',playerId:'a'},[{pokemonId:'abra'}],'now');
 const p=result.state.pokemonRecords[0],context=require('../team-rule-context'),forms=require('../team-form-rules'),validation=require('../team-build-validation');
 for(const [series,gym,phase,expected] of [['Kanto',9,'battle-results',false],['Johto',1,'action',true],['Johto',1,'shop',true],['Johto',2,'battle',true],['Johto',2,'battle-results',false],['Johto',2,'shop',false],['Johto',3,'action',false]]){
  const state={...result.state,series,gym,phaseState:{[`${series}:G${gym}`]:{currentPhase:phase}}};
  const rules=validation.ruleContext({activeEffectBuffs:p.effectBuffs.filter(b=>context.grantIsActive(state,b))});
  rules.badgeRequirementIncrease=2;
  assert.equal(forms.requiredSlotBadges('Master Elite',gym,rules),expected?0:forms.requiredBadges('Master Elite',gym)+2,`${series} ${gym} ${phase}`);
  if(expected)assert.equal(forms.slotCap({assignedBadgePoints:0},gym,rules),'Master Elite');
 }
 assert.equal(result.state.pokemonRecords[1].effectBuffs,undefined);
 assert.deepEqual(T.reverse(result.state,result.patch),g.state);
 const changed=structuredClone(result.state);changed.pokemonRecords[0].trainerId='b';assert.ok(T.reason(changed,result.patch));
});
test('Battle Certification reduces exact Pokemon Badge cost without changing Battle Tier and persists across Gyms',()=>{
 const g=fixture(),roll={id:'certification',gateId:'training',sliceId:'battle-certification',playerId:'a'};
 g.state.pokemonRecords[0].battleTier='Ultra';
 const result=T.apply(g,roll,[{pokemonId:'abra'}],'now'),p=result.state.pokemonRecords[0];
 assert.equal(p.battleTier,'Ultra');assert.equal(result.state.pokemonRecords[1].effectBuffs,undefined);
 const forms=require('../team-form-rules'),context=require('../team-build-validation'),active=require('../team-rule-context');
 for(const gym of [2,3,9]){
  const rules=context.ruleContext({activeEffectBuffs:p.effectBuffs.filter(b=>active.grantIsActive({...result.state,gym},b))});
  assert.equal(forms.requiredSlotBadges('Ultra',gym,rules),Math.max(0,forms.requiredBadges('Ultra',gym)-1));
 }
 assert.deepEqual(T.reverse(result.state,result.patch),g.state);
 assert.throws(()=>T.apply(g,roll,[{pokemonId:'other'}],'now'));
});
test('Action Replay applies three ordinary Day Care packages without costs and reverses only selected development',()=>{
 const g=fixture(),roll={id:'roll',gateId:'training',sliceId:'action-replay',playerId:'a'},rows=T.candidates(g.state,'a',roll.sliceId);assert.equal(rows.length,1);assert.ok(rows[0].moves.length);
 const choices=Array.from({length:3},()=>({pokemonId:'abra',move:rows[0].moves[0]})),before=structuredClone(g);
 const r=T.apply(g,roll,choices,'now');assert.deepEqual(g,before);assert.equal(r.state.pokemonRecords[0].effectBuffs.filter(b=>b.type==='levelBonus').reduce((s,b)=>s+b.amount,0),9);assert.equal(r.state.pokemonRecords[0].effectBuffs.filter(b=>b.type==='moveGrant').length,3);
 assert.equal(T.reason(r.state,r.patch),'');assert.deepEqual(T.reverse(r.state,r.patch),g.state);
 assert.throws(()=>T.apply(g,roll,[...choices.slice(0,2),{pokemonId:'other',move:rows[0].moves[0]}],'now'));
 assert.throws(()=>T.apply(g,roll,[...choices.slice(0,2),{pokemonId:'abra',move:'not-a-move'}],'now'));
});
test('Lake of Rage uses canonical duration extension and preserves prior effects on undo',()=>{
 const g=fixture(),roll={id:'roll',gateId:'training',sliceId:'lake-of-rage',playerId:'a'};
 require('../token-control-effects').resolveRageCandyBar(g.state,{targetPokemonId:'abra',requiredOwnerPlayerId:'a',sourceEffectId:'prior'},{series:'Kanto',gym:2,now:'before'});
 const original=structuredClone(g.state),r=T.apply(g,roll,[{pokemonId:'abra'},{pokemonId:'abra'}],'now');
 assert.equal(r.state.lingeringStatuses[0].durationGyms,6);assert.equal(r.state.pokemonRecords[0].effectBuffs.filter(b=>b.type==='levelBonus').length,1);assert.deepEqual(T.reverse(r.state,r.patch),original);
 const changed=structuredClone(r.state);changed.pokemonRecords[0].trainerId='b';assert.match(T.reason(changed,r.patch),/later/);
 const saved={state:r.state,victoryRoad:{grants:[{trainingPatch:r.patch}]}};assert.equal(T.snapshotConflict(saved,structuredClone(r.state)),'');changed.pokemonRecords[0].effectBuffs=[];assert.ok(T.snapshotConflict(saved,changed));
});
for(const sliceId of ['action-replay','lake-of-rage','battle-certification','ace-pass','intensive-training','power-level','rare-candy-xl'])test(`${sliceId} authoritative claim binds choices, survives persistence and blocks dependent undo`,()=>{
 const g=fixture(),L=require('../victory-road-ledger'),R=require('../victory-road-rewards');g.version=1;g.members=[{userId:'host',role:'owner'}];g.state.players[0].siteUserId='alice';g.state.players[0].inventory=[];
 if(sliceId==='power-level'){g.state.pokemonRecords[0].name='Butterfree';g.state.gym=5;}
 const tax=require('../perk-tax-collector');g.state.players[0].balance=500;
 g.state.players.push({id:'b',balance:100,perks:['Tax Collector']});tax.open(g.state);
 tax.current(g.state).marks.push({id:'mark',playerId:'b',targetId:'a',status:'active'});
 g.state.phaseState={[`Kanto:G${g.state.gym}`]:{currentPhase:'battle-results',flowState:'victoryRoad'}};g.state.gymResults=[{id:'result',key:`Kanto:G${g.state.gym}`,finalizedAt:'now',placements:[{playerId:'a',rank:1}]}];
 g.state.gymResults[0].placements.push({playerId:'b',rank:2});
 const values=[0,.99],start=L.start(g,{playerId:'a',requestId:'start',expectedVersion:1},{now:'now',random:()=>values.shift()});assert.ok(start.ok,start.reason);g.victoryRoad=start.ledger;
 const select=L.select(g,{playerId:'a',rollId:start.roll.id,requestId:'select',expectedVersion:1},{now:'now',eligibility:()=>true,random:()=>sliceId==='action-replay'?.01:sliceId==='battle-certification'?.55:sliceId==='ace-pass'?.62:sliceId==='intensive-training'?.8:sliceId==='power-level'?.9:sliceId==='rare-candy-xl'?.99:.3});g.victoryRoad=select.ledger;
 const choices=Array.from({length:sliceId==='action-replay'?3:['battle-certification','ace-pass','power-level','rare-candy-xl'].includes(sliceId)?1:2},(_,i)=>({pokemonId:'abra',...(['action-replay','intensive-training'].includes(sliceId)?{move:T.candidates(g.state,'a',sliceId)[0].moves[sliceId==='intensive-training'?i:0]}:{})}));
 const c={command:'claim',playerId:'a',rollId:start.roll.id,choices,requestId:'claim',expectedVersion:1};
 assert.equal(R.execute(g,'stranger',c,'now').ok,false);const result=R.execute(g,'alice',c,'now');assert.equal(result.ok,true,result.reason);
 const saved=JSON.parse(JSON.stringify(result.game));assert.equal(R.execute(saved,'alice',c,'now').duplicate,true);assert.equal(R.execute(saved,'alice',{...c,choices:[]},'now').ok,false);
 const permanent=!['ace-pass','lake-of-rage'].includes(sliceId);
 assert.deepEqual(tax.current(saved.state).charges.map(c=>c.applicationId),permanent?[start.roll.id]:[]);
 assert.deepEqual(saved.state.players.map(p=>p.balance),permanent?[-250,850]:[500,100]);
 const undo={command:'undo-reward',playerId:'a',rollId:start.roll.id,requestId:'undo',expectedVersion:1};
 const changed=structuredClone(saved);changed.state.pokemonRecords[0].trainerId='b';assert.equal(R.execute(changed,'host',undo,'later').ok,false);
 const reversed=R.execute(saved,'host',undo,'later');assert.equal(reversed.ok,true,reversed.reason);assert.deepEqual(reversed.game.state.pokemonRecords,g.state.pokemonRecords);
 assert.deepEqual(tax.current(reversed.game.state).charges,[]);assert.deepEqual(reversed.game.state.players.map(p=>p.balance),[500,100]);
 assert.equal(R.execute(reversed.game,'alice',c,'later').duplicate,true);assert.equal(reversed.game.victoryRoad.rolls[0].rewardStatus,'pending');
});

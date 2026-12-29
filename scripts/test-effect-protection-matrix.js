'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),matrix=require('../effect-protection-matrix');
test('Protection matrix covers every reward without silently treating unknown coverage as immunity',()=>{
 const catalog=require('../victory-road-catalog');assert.equal(matrix.rows.length,catalog.gates.reduce((n,g)=>n+g.slices.length,0));assert.equal(new Set(matrix.rows.map(r=>r.gateId+':'+r.effectId)).size,matrix.rows.length);
 for(const row of matrix.rows){assert.ok(row.ruleSource);assert.ok(['connected','not-applicable','classified-pending','unassessed'].includes(row.presence));if(row.presence==='connected')assert.equal(matrix.rewardPolicy(row.effectId),row.prevention);if(row.presence==='not-applicable'){assert.ok(row.boundary);assert.ok(require('node:fs').existsSync(require('node:path').join(__dirname,'..',row.adapter)));}}
 assert.equal(matrix.rewardPolicy('restriction-order'),'exclude-targets');assert.throws(()=>matrix.rewardPolicy('unknown'),/No connected/);
});

test('Award-only classifications do not exempt later hostile effects or uncertain mixed rewards',()=>{
 const row=(gate,id)=>matrix.rows.find(r=>r.gateId===gate&&r.effectId===id);
 assert.equal(row('city','repo-office').presence,'not-applicable');
 assert.match(row('city','repo-office').boundary,/later service/);
 assert.equal(row('control','control-package').presence,'not-applicable');
 assert.equal(matrix.tokenScope({payload:{tokenId:'incinerate'}}),'players');
 assert.equal(matrix.rewardPolicy('asset-seizure'),'exclude-players');
 for(const id of ['devil-s-contract','all-in']){
  assert.equal(row('risk',id).presence,'not-applicable');
  assert.match(row('risk',id).boundary,/built-in consequences excluded/);
  assert.match(row('risk',id).boundary,/separately applied eligible Negative Effects retain Presence/);
 }
 assert.equal(row('chaos','black-market-crash').presence,'not-applicable');
 assert.match(row('chaos','black-market-crash').boundary,/voluntary/);
 assert.match(row('chaos','game-master').boundary,/Events\/Modifiers retain their own protection/);
 assert.match(row('risk','mortgage-the-future').boundary,/child reward retains its own protection/);
 assert.equal(row('identity','classy').presence,'not-applicable');
 assert.equal(row('identity','dual-citizenship').presence,'not-applicable');
 assert.equal(row('identity','identity-crisis').presence,'connected');
 assert.throws(()=>matrix.rewardPolicy('devil-s-contract'),/No connected/);
});
test('Current catalog has explicit assessed boundaries while new unknown policies remain fail-closed',()=>{
 assert.deepEqual(matrix.rows.filter(r=>r.presence==='unassessed'),[]);
 assert.deepEqual(matrix.rows.filter(r=>r.presence==='classified-pending').map(r=>r.effectId),[]);
 assert.equal(matrix.rewardPolicy('identity-crisis'),'exclude-players');
});
test('Token and Class scopes use explicit source declarations',()=>{
 assert.equal(matrix.tokenScope({payload:{tokenId:'common-candy'}}),'pokemon');assert.equal(matrix.tokenScope({payload:{tokenId:'taunt'}}),'player');assert.equal(matrix.tokenScope({payload:{choiceKind:'spider-web'}}),'roster');assert.equal(matrix.tokenScope({payload:{tokenId:'not-connected'}}),null);
});
test('Connected reward adapters cannot bypass the shared Presence boundary',()=>{
 const fs=require('node:fs');for(const row of matrix.rows.filter(r=>r.presence==='connected')){
  const source=fs.readFileSync(require.resolve('../'+row.adapter),'utf8');
  if(row.delegatedAdapter){assert.ok(source.includes("require('./"+row.delegatedAdapter.replace('.js','')+"')"));assert.ok(matrix.rows.some(r=>r.adapter===row.delegatedAdapter&&r.presence==='connected'));}
  else {
   const usesRewardBoundary=/require\('\.\/effect-protection-runtime'\)\.(protectReward|prepareReward)/.test(source);
   const usesExactThreats=source.includes("require('./universal-defense').resolve(") && /offerRosterPresence:\s*true/.test(source);
   assert.ok(usesRewardBoundary||usesExactThreats,row.adapter);
  }
  assert.equal(source.includes('.protectRoster('),false,row.adapter);
 }
});

test('Published protection matrix matches runtime contracts',()=>{const fs=require('node:fs');assert.equal(fs.readFileSync(require('node:path').join(__dirname,'../EFFECT_PROTECTION_MATRIX.md'),'utf8').replace(/\r\n/g,'\n'),require('./generate-effect-protection-matrix').render().replace(/\r\n/g,'\n'));});

test('Shared player protection collects every owner before spending and rejects stale choices',()=>{
 const state={series:'Kanto',gym:1,players:['a','b'].map(id=>({id,trainerClass:'Ace Trainer',trainerClassInstanceId:id})),classStateByPlayerId:Object.fromEntries(['a','b'].map(id=>[id,{className:'Ace Trainer',instanceId:id,presence:2,presenceGymKey:'Kanto:G1'}]))};
 const run=choices=>require('../effect-protection-runtime').protectReward(state,'total-embargo',['a','b'],choices);let first,second;
 try{run({});}catch(e){first=e.presencePending;}assert.equal(first.playerId,'a');
 const choices={a:{target:first,protect:true}};try{run(choices);}catch(e){second=e.presencePending;}assert.equal(second.playerId,'b');assert.equal(state.classStateByPlayerId.a.presence,2);
 choices.b={target:second,protect:false};assert.deepEqual(run(choices),['a']);assert.equal(state.classStateByPlayerId.a.presence,1);assert.equal(state.classStateByPlayerId.b.presence,2);assert.throws(()=>run(choices),e=>e.presencePending.playerId==='a');
});

test('Prepared protection commits the active secondary Class counter and rejects a disabled source',()=>{
 const s={series:'Kanto',gym:1,players:[{id:'b',trainerClass:'Ranger',trainerClassInstanceId:'r'}],pokemonRecords:[{id:'mon',trainerId:'b'}],classStateByPlayerId:{b:{className:'Ranger',instanceId:'r'}}};const secondary=require('./double-major-test-fixture')(s,'b','Ace Trainer');Object.assign(secondary,{presence:2,presenceGymKey:'Kanto:G1'});const runtime=require('../effect-protection-runtime');let pending;try{runtime.prepareReward(s,'musical-chairs',['mon']);}catch(e){pending=e.presencePending;}assert.equal(pending.playerId,'b');const before=structuredClone(s),plan=runtime.prepareReward(s,'musical-chairs',['mon'],{b:{target:pending,protect:true,pokemonIds:['mon']}});assert.deepEqual(s,before);assert.equal(plan.presenceChanges[0].sourceKind,'secondary');const changed=structuredClone(s);runtime.commitPrepared(changed,plan.presenceChanges);assert.equal(changed.doubleMajor.byPlayerId.b.presence,1);assert.deepEqual(changed.classStateByPlayerId,s.classStateByPlayerId);const disabled=structuredClone(s);disabled.modifierInstances[0].status='expired';assert.throws(()=>runtime.commitPrepared(disabled,plan.presenceChanges),/Presence changed/);assert.equal(disabled.doubleMajor.byPlayerId.b.presence,2);
});

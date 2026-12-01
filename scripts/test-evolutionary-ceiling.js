'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),forms=require('../team-form-rules');
const ceiling=(id,tier='Safari')=>({id,type:'evolutionary-ceiling',status:'active',series:'Kanto',targetPokemonId:'one',maximumEvolutionTier:tier,sourceEffectId:id,expiresAtBoundary:'series-transition'});
test('lowest independent ceiling follows identity regardless of owner, roster or suppression flags',()=>{
 const state={series:'Kanto',lingeringStatuses:[ceiling('first','Ultra'),ceiling('second','Great')]},p={id:'one'};
 assert.equal(forms.evolutionCeilingReason(state,p,'Great'),'');assert.match(forms.evolutionCeilingReason(state,p,'Great Elite'),/Great/);
 for(const status of ['Active','Released']){Object.assign(p,{trainerId:'other',rosterType:'Legacy',status});assert.ok(forms.evolutionCeilingReason(state,p,'Ultra'));}
 state.lingeringStatuses[1].suppressed=true;assert.ok(forms.evolutionCeilingReason(state,p,'Ultra'));
 assert.equal(forms.evolutionCeilingReason(state,{id:'different'},'Master Elite'),'');
 const saved=JSON.parse(JSON.stringify(state));assert.ok(forms.evolutionCeilingReason(saved,p,'Ultra'));
 saved.series='Johto';assert.equal(forms.evolutionCeilingReason(saved,p,'Master Elite'),'');
});
test('shared saves cannot forge, erase, suppress or rewrite ceilings',()=>{
 const guard=require('../evolutionary-ceiling-authority'),game={state:{lingeringStatuses:[ceiling('one')]}};
 for(const mutate of [s=>s.lingeringStatuses=[],s=>s.lingeringStatuses[0].maximumEvolutionTier='Master Elite',s=>s.lingeringStatuses[0].suppressed=true,s=>s.lingeringStatuses.push(ceiling('two'))]){
  const incoming=structuredClone(game.state);mutate(incoming);assert.ok(guard.snapshotConflict(game,incoming));
 }
 assert.equal(guard.snapshotConflict(game,structuredClone(game.state)),'');
 assert.equal(guard.snapshotConflict({state:null},{lingeringStatuses:[]}),'');
 assert.ok(guard.snapshotConflict({state:null},game.state));
});
test('server evolution rejects the ceiling independently of Badges and allows evolution after expiration',()=>{
 const game={version:1,members:[{userId:'actor',role:'player'}],state:{series:'Kanto',gym:9,phaseState:{},players:[{id:'a',siteUserId:'actor',name:'A',badgePoints:99}],pokemonRecords:[{id:'one',name:'Eevee',currentSpecies:'Eevee',trainerId:'a',status:'Active',rosterType:'Active'}],lingeringStatuses:[ceiling('limit','LC')]}};
 const command={command:'evolve',playerId:'a',pokemonId:'one',targetSpecies:'Sylveon',requestId:'evolve',expectedVersion:1},execute=require('../roster-evolution').execute;
 const blocked=execute(game,'actor',command,'now');assert.equal(blocked.ok,false);assert.match(blocked.error,/Evolutionary Ceiling/);
 game.state.lingeringStatuses[0].status='expired';assert.equal(execute(game,'actor',command,'now').ok,true);
});
test('actual Series finalization expires all ceilings, retains provenance and does not evolve the survivor',()=>{
 const game=require('./series-transition-fixture')();game.state.lingeringStatuses=[{...ceiling('first','Ultra'),targetPokemonId:'keep'},{...ceiling('second','Great'),targetPokemonId:'out'}];
 const result=require('../series-transition-commands').execute(game,'host',{command:'finalize-series',nextSeries:'Johto',requestId:'ceilings',expectedVersion:1},'now');
 assert.equal(result.ok,true,result.error);assert.ok(result.game.state.lingeringStatuses.every(s=>s.status==='expired'));
 assert.equal(result.game.state.pokemonRecords.find(p=>p.id==='keep').currentSpecies,'Rotom-Wash');
 assert.deepEqual(result.game.state.lingeringStatuses.map(s=>s.sourceEffectId),['first','second']);
 assert.ok(game.state.lingeringStatuses.every(s=>s.status==='active'));
});
test('current intrinsic tier controls exact downgrade; high future evolutions do not exclude LC replacements',()=>{
 const p={id:'one',name:'Garchomp',currentSpecies:'Garchomp',trainerId:'a',status:'Active',rosterType:'Active'};
 const game={state:{series:'Kanto',gym:9,players:[{id:'a',badgePoints:99}],pokemonRecords:[p],pokemonTierOverrides:{garchomp:{displayName:'Garchomp',balanceTier:'safari'},bagon:{displayName:'Bagon',balanceTier:'lc'}}},latestCompletedBattleTargets:{series:'Kanto',gym:8,previewRequestId:'completed',pokemonIds:['one']}};
 const plan=require('../wicked-blow-plan').plan,preview=plan(game,p,{preview:true});assert.equal(preview.ok,true,preview.reason);
 assert.equal(preview.tierCalculation.currentTier,'Safari');assert.equal(preview.tierCalculation.replacementTier,'LC');
 let found;for(let i=0;i<preview.poolSize;i++){let first=true;const result=plan(game,p,{randomInt:()=>{if(first){first=false;return i;}return 0;}});if(result.rolledSpecies==='Bagon'){found=result;break;}}
 assert.ok(found,'LC Bagon remains obtainable despite its stronger final evolution');
 game.state.pokemonTierOverrides.garchomp.balanceTier='lc-elite';assert.equal(plan(game,p,{preview:true}).tierCalculation.replacementTier,'LC','downgrades stop at LC');
});
test('team form choices apply the ceiling independently of a generous Badge cap',()=>{
 const identity=require('../pokemon-identity'),catalog=require('../reroll-evolution-catalog').createCatalog();
 const state={series:'Kanto',lingeringStatuses:[ceiling('one','Safari')]},p={id:'one',name:'Eevee',currentSpecies:'Eevee'};
 const runtime=forms.createBattleForms({getState:()=>state,catalog,key:identity.teambuilderDataKey,tier:name=>name==='Eevee'?'LC':'Ultra'});
 const choices=runtime.getBattleFormOptionsForSlot(p,'Master Elite');assert.ok(choices.some(c=>c.wouldEvolve));
 assert.ok(choices.filter(c=>c.wouldEvolve).every(c=>!c.isLegal&&c.illegalReasons.some(r=>r.includes('Evolutionary Ceiling'))));
 assert.equal(choices.find(c=>!c.wouldEvolve).isLegal,true);
});
test('successful repeated rerolls append ceilings; Clear Smog preserves them and permanent development remains until explicitly cleared',()=>{
 const effects=require('../token-control-effects'),p={id:'one',trainerId:'a',name:'Garchomp',currentSpecies:'Garchomp',status:'Active',rosterType:'Active',effectBuffs:[{id:'permanent',type:'levelBonus',amount:2,status:'active',duration:'permanent'}]};
 const state={series:'Kanto',gym:5,players:[{id:'a',name:'A'}],pokemonRecords:[p],lingeringStatuses:[]};
 for(const [id,tier,name] of [['first','Ultra','Sylveon'],['second','Great','Eevee']]){
  const r=effects.resolveWickedBlow(state,{actorPlayerId:'a',targetPokemonId:'one',sourceEffectId:id,sourceActivationId:id,sourceTokenId:id==='first'?'wicked-blow':'surging-strikes'},
    {series:'Kanto',gym:5,now:'now',wickedBlowHistoricalTarget:()=>({ok:true}),wickedBlowReplacementPlan:()=>({ok:true,originalEvolution:require('../evolutionary-ceiling-authority').originalEvolution(p),replacementSpecies:name,pokemonPatch:{...structuredClone(p),name,currentSpecies:name},tierCalculation:{currentTier:tier}})});
  assert.equal(r.result,'resolved',r.reason);
 }
 assert.deepEqual(state.lingeringStatuses.map(s=>s.maximumEvolutionTier),['Ultra','Great']);
 assert.equal(p.effectBuffs[0].status,'active');assert.equal(p.id,'one');
 const before=structuredClone(state.lingeringStatuses);effects.resolveClearSmog(state,{targetPokemonId:'one',sourceEffectId:'clear'},{series:'Kanto',gym:5});
 assert.deepEqual(state.lingeringStatuses,before);assert.equal(p.effectBuffs[0].status,'removed');
});
for(const name of ['Eevee','Ivysaur','Venusaur','Tauros'])for(const token of ['wicked-blow','surging-strikes'])test(`${token}: original ${name} determines new ceiling eligibility`,()=>{
 const p={id:'one',name,currentSpecies:name,trainerId:'a',status:'Active',rosterType:'Active',effectBuffs:[{id:'dev',type:'levelBonus',amount:2,duration:'permanent'}]};
 const prior=ceiling('prior','Safari'),state={series:'Kanto',gym:5,players:[{id:'a',name:'A'}],pokemonRecords:[p],lingeringStatuses:[prior]};
 const game={state,latestCompletedBattleTargets:{series:'Kanto',gym:4,previewRequestId:'previous',pokemonIds:['one']}};
 const planner=token==='wicked-blow'?require('../wicked-blow-plan').plan:require('../surging-strikes-plan').planTarget;
 const plan=planner(game,p,{randomInt:()=>0});assert.equal(plan.ok,true,plan.reason);
 const qualified=['Venusaur','Tauros'].includes(name);assert.equal(plan.originalEvolution.ceilingEligible,qualified);
 const result=require('../token-control-effects').resolveWickedBlow(state,{actorPlayerId:'a',targetPokemonId:'one',sourceEffectId:'attack',sourceActivationId:'attack',sourceTokenId:token},{series:'Kanto',gym:5,wickedBlowHistoricalTarget:()=>({ok:true}),wickedBlowReplacementPlan:()=>plan});
 assert.equal(result.result,'resolved',result.reason);assert.equal(state.lingeringStatuses.length,qualified?2:1);
 assert.deepEqual(state.lingeringStatuses[0],prior);assert.equal(p.id,'one');assert.equal(p.effectBuffs[0].id,'dev');
 if(qualified){const row=state.lingeringStatuses[1];assert.equal(row.originalSpecies,name);assert.equal(row.maximumEvolutionTier,plan.tierCalculation.currentTier);}
});
test('both planners keep LC and LC Elite targets legal at the LC floor',()=>{
 for(const sourceTier of ['lc','lc-elite'])for(const planner of [require('../wicked-blow-plan').plan,require('../surging-strikes-plan').planTarget]){
  const p={id:'one',name:'Eevee',currentSpecies:'Eevee',trainerId:'a',status:'Active',rosterType:'Active'};
  const game={state:{series:'Kanto',gym:2,players:[{id:'a'}],pokemonRecords:[p],pokemonTierOverrides:{eevee:{displayName:'Eevee',balanceTier:sourceTier}}},latestCompletedBattleTargets:{series:'Kanto',gym:1,previewRequestId:'finished',pokemonIds:['one']}};
  const result=planner(game,p,{randomInt:()=>0});assert.equal(result.ok,true,result.reason);
  assert.equal(result.tierCalculation.replacementTier,'LC');
  assert.equal(result.tierCalculation.currentTier,sourceTier==='lc'?'LC':'LC Elite');
 }
});

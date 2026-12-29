'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fixture=require('./current-transfer-fixture'),api=require('../class-current-transfer');
const command=g=>({command:'current-transfer',playerId:'a',pokemonId:'donor',targetPokemonId:'target',buffId:'gain',requestId:'transfer',expectedVersion:g.version});
function trial(g,kind='move'){
 const buff={id:'gain',sourceName:'Battle Frontier',sourceEffectId:'original-trial',sourcePlayerId:'a',duration:'gym',series:'Kanto',gym:3,status:'active',createdAt:'original-time',
  ...(kind==='move'?{type:'moveGrant',mode:'specific-moves',moveNames:['Surf'],pokemonRecordId:'donor',sourceLabel:'Move Trial',label:'Move Trial: Surf'}:
   {type:'abilityGrant',abilityName:'Levitate',sourceLabel:'Ability Trial',label:'Ability Trial: Levitate'})};
 g.state.pokemonRecords[0].effectBuffs=[buff];g.state.pokemonRecords[0].buffs=[];return buff;
}
function markForTax(g){
 const tax=require('../perk-tax-collector');
 g.state.players.push({id:'b',balance:0,perks:['Tax Collector']});
 tax.open(g.state);tax.current(g.state).marks.push({id:'mark',playerId:'b',targetId:'a',status:'active'});
 return tax;
}
test('Current Transfer charges by successful application even when the same buff moves again',()=>{
 const g=fixture(),tax=markForTax(g),original=structuredClone(g.state.pokemonRecords[0].effectBuffs[0]);
 let game=g;
 for(let i=0;i<3;i++){
  const c={...command(game),requestId:'transfer-'+i,...(i===1?{pokemonId:'target',targetPokemonId:'donor'}:{})};
  const result=api.execute(game,'alice',c,'now');assert.ok(result.ok,result.error);
  game=JSON.parse(JSON.stringify(result.game));
  assert.deepEqual(game.state.pokemonRecords.find(p=>p.id===c.targetPokemonId).effectBuffs,[original]);
  assert.equal(api.execute(game,'alice',c,'retry').duplicate,true);
  assert.equal(tax.current(game.state).charges.length,Math.min(i+1,2));
 }
 assert.equal(game.state.players[0].balance,8500);
 assert.deepEqual(tax.current(game.state).charges.map(c=>c.applicationId),game.state.currentTransferUses.slice(0,2).map(r=>r.id));
});
test('Current Transfer pays immediately under Haze and expiration restores the Levels without charging the new Gym',()=>{
 const g=fixture(),tax=markForTax(g),effects=require('../token-control-effects');
 const haze=effects.resolveHazeCurse(g.state,{sourceEffectId:'haze',actorPlayerId:'b',targetPokemonIds:['target']},
  {series:'Kanto',gym:3,phase:'battle',seriesOrder:['Kanto'],now:'before'});
 assert.equal(haze.result,'resolved');
 const c=command(g),moved=api.execute(g,'alice',c,'transfer');assert.ok(moved.ok,moved.error);
 const saved=JSON.parse(JSON.stringify(moved.game)),s=saved.state,target=s.pokemonRecords.find(p=>p.id==='target');
 const levels=()=>require('../server-team-rules').createValidationContext(s).teambuilderRuleContextForPokemon(target).levelBonuses.map(b=>b.amount);
 assert.deepEqual(target.effectBuffs,g.state.pokemonRecords[0].effectBuffs);assert.deepEqual(levels(),[]);
 assert.deepEqual(s.players.map(p=>p.balance),[9250,750]);assert.equal(tax.current(s).charges.length,1);
 assert.equal(api.execute(saved,'alice',c,'retry').duplicate,true);
 const undo=require('../undo-commands').execute(saved,'host',{command:'undo',decisionId:s.currentTransferUses[0].id,requestId:'undo',expectedVersion:saved.version},'undo');
 assert.ok(undo.ok,undo.error);assert.deepEqual(undo.game.state.pokemonRecords,g.state.pokemonRecords);
 assert.deepEqual(undo.game.state.players.map(p=>p.balance),[10000,0]);assert.deepEqual(tax.current(undo.game.state).charges,[]);
 const status=s.lingeringStatuses.find(r=>r.type==='curse-haze');
 s.gym=status.gym+status.durationGyms;s.phaseState[tax.key(s)]={currentPhase:status.expiresAtPhase};
 tax.open(s);tax.current(s).marks.push({id:'next-mark',playerId:'b',targetId:'a',status:'active'});
 const lifecycle=require('../referee-lifecycle');assert.equal(lifecycle.settle(s,'expiry').statuses.length,1);
 assert.deepEqual(levels(),[2]);assert.equal(lifecycle.settle(s,'retry').statuses.length,0);
 assert.deepEqual(tax.current(s).charges,[]);assert.deepEqual(s.players.map(p=>p.balance),[9250,750]);
});
test('Current Transfer offers Presence on the payment after the transfer and reverses both decisions in order',()=>{
 const g=fixture(),tax=markForTax(g);g.activity=[];
 Object.assign(require('./double-major-test-fixture')(g.state,'a','Ace Trainer'),{presence:2,presenceGymKey:'Kanto:G3',lifetimeGyms:9});
 const moved=api.execute(g,'alice',command(g),'move');assert.ok(moved.ok,moved.error);
 const saved=JSON.parse(JSON.stringify(moved.game)),event=tax.pending(saved.state);
 assert.equal(event.payload.effectName,'Current Transfer');assert.equal(saved.activity[0].id,event.id);
 const answer={command:'tax-collector-answer',targetId:event.id,protect:true,playerId:'a',requestId:'protect',expectedVersion:saved.version};
 const protectedGame=require('../perk-commands').createHandler().execute(saved,'alice',answer,'protect');assert.ok(protectedGame.ok,protectedGame.error);
 const resolved=protectedGame.game;
 assert.equal(resolved.state.players[0].balance,10000);assert.equal(resolved.state.pokemonRecords[1].effectBuffs[0].id,'gain');
 assert.equal(tax.current(resolved.state).charges[0].status,'prevented');
 const undo=(game,id)=>require('../undo-commands').execute(game,'host',{command:'undo',decisionId:id,requestId:'undo-'+id,expectedVersion:game.version},'later');
 const [transfer,protection]=resolved.undoFoundation.decisions;
 assert.equal(undo(resolved,transfer.id).ok,false);
 const reopened=undo(resolved,protection.id);assert.ok(reopened.ok,reopened.error);
 assert.equal(tax.pending(reopened.game.state).id,event.id);assert.equal(reopened.game.state.doubleMajor.byPlayerId.a.presence,2);
 const restored=undo(reopened.game,transfer.id);assert.ok(restored.ok,restored.error);
 assert.deepEqual(restored.game.state.pokemonRecords,g.state.pokemonRecords);assert.deepEqual(tax.current(restored.game.state).charges,[]);
 assert.equal(restored.game.activity.some(e=>e.id===event.id),false);
});
test('Temporary development and transferred Curses preserve both Tax Collector charges',()=>{
 for(const kind of ['move','ability','curse']){
  const g=kind==='curse'?require('./current-transfer-curse-fixture')():fixture(),tax=markForTax(g);
  if(kind!=='curse')trial(g,kind);
  const option=api.view(g,'a').effects.find(row=>row.targetIds.includes('target'));
  const result=api.execute(g,'alice',{...command(g),buffId:option.buffId},'now');assert.ok(result.ok,result.error);
  assert.deepEqual(tax.current(result.game.state).charges,[]);assert.equal(result.game.state.players[0].balance,10000);
 }
});
for(const kind of ['move','ability'])test('Temporary Frontier '+kind+' transfer preserves original expiry/source and ordinary undo',()=>{
 const g=fixture(),buff=trial(g,kind),before=structuredClone(g),r=api.execute(g,'alice',command(g),'now');assert.equal(r.ok,true,r.error);
 const saved=JSON.parse(JSON.stringify(r.game)),target=saved.state.pokemonRecords[1];
 assert.deepEqual(target.effectBuffs,[{...buff,...(kind==='move'?{pokemonRecordId:'target'}:{})}]);assert.deepEqual(g,before);
 assert.equal(api.view(saved,'a').effects[0].duration,'gym');
 const d=saved.undoFoundation.decisions.at(-1);assert.equal(api.reason(saved,d),'');api.reverse(saved,d);assert.deepEqual(saved.state.pokemonRecords,before.state.pokemonRecords);
});
test('Temporary Move transfer is consumed by the real team validator and expires at the original Gym',()=>{
 const g=fixture();trial(g);const r=api.execute(g,'alice',command(g),'now');assert.equal(r.ok,true,r.error);
 const s=r.game.state,options=()=>require('../server-team-rules').createAccess(s).legalMoveOptionsForPokemon(s.pokemonRecords[1],s.players[0],{pokemonRecord:s.pokemonRecords[1]});
 assert.ok(options().some(m=>m.name==='Surf'));s.players[0].trainerClass='Youngster';assert.ok(options().some(m=>m.name==='Surf'),'Class loss does not erase already transferred trial access');
 s.gym=4;assert.equal(options().some(m=>m.name==='Surf'),false);
});
test('Expired/inactive trials and forbidden customization cannot transfer; Reassignment retains permanent-only behavior',()=>{
 for(const mode of ['old-gym','old-series','expired','forbidden','bound']){
  const g=fixture(),buff=trial(g,'ability');if(mode==='old-gym')buff.gym=2;if(mode==='old-series')buff.series='Johto';if(mode==='expired')buff.status='expired';if(mode==='forbidden')buff.abilityName='Wonder Guard';if(mode==='bound')buff.identityBound=true;
  assert.equal(api.execute(g,'alice',command(g),'now').ok,false,mode);
 }
 const g=fixture(),buff=trial(g);assert.equal(require('../reassignment-legality').frontierOffer(buff),null);assert.deepEqual(require('../temporary-action-options').reassignmentOptions(g.state,'a'),[]);
});
for(const copied of [false,true])test('Current Transfer permanent development preserves source, exact identity, retry/reload and inverse '+copied,()=>{
 const g=fixture(copied),before=structuredClone(g),c=command(g),r=api.execute(g,'alice',c,'now');assert.equal(r.ok,true,r.error);assert.deepEqual(g,before);
 const saved=JSON.parse(JSON.stringify(r.game)),[donor,target]=saved.state.pokemonRecords;
 assert.deepEqual(target.effectBuffs,before.state.pokemonRecords[0].effectBuffs);assert.equal(donor.effectBuffs.length,0);assert.deepEqual(donor.buffs,[]);assert.deepEqual(target.buffs,['+2 Levels']);
 assert.equal(api.execute(saved,'alice',c,'later').duplicate,true);assert.equal(api.execute(saved,'alice',{...c,targetPokemonId:'wrong'},'later').ok,false);
 const d=saved.undoFoundation.decisions.at(-1);assert.equal(api.reason(saved,d),'');api.reverse(saved,d);
 assert.deepEqual(saved.state.pokemonRecords,before.state.pokemonRecords);assert.deepEqual(saved.state.currentTransferUses,[]);
});
test('Current Transfer rejects wrong owner/type, duplicate identities and stale requests atomically',()=>{
 for(const mode of ['host','anonymous','wrong-type','other-owner','same','duplicate-buff','duplicate-mon','stale','injected']){
  const g=fixture(),c=command(g);if(mode==='wrong-type')c.targetPokemonId='wrong';if(mode==='other-owner')g.state.pokemonRecords[1].trainerId='b';
  if(mode==='same')c.targetPokemonId='donor';if(mode==='duplicate-buff')g.state.pokemonRecords[1].effectBuffs.push(structuredClone(g.state.pokemonRecords[0].effectBuffs[0]));
  if(mode==='duplicate-mon')g.state.pokemonRecords.push(structuredClone(g.state.pokemonRecords[0]));if(mode==='stale')c.expectedVersion=0;if(mode==='injected')c.price=0;
  const before=structuredClone(g),r=api.execute(g,mode==='host'?'host':mode==='anonymous'?'':'alice',c,'now');assert.equal(r.ok,false,mode);assert.deepEqual(g,before,mode);
 }
});
test('Current Transfer does not move Partner/Best Friend, class-linked benefits or global rules',()=>{
 const g=fixture(),s=g.state;
 s.globalRules=[{species:'Pikachu',status:'Restricted'}];s.lingeringStatuses=[{id:'global',type:'ban',status:'active',applicationScope:'globalSpecies',targetPokemonName:'Pikachu'}];
 const b=s.pokemonRecords[0].effectBuffs[0];
 for(const property of [{identityBound:true},{nontransferable:true},{requiresClass:'Veteran'},{classInstanceId:'partner'},{sourceStatusId:'status'}]){
  const next=structuredClone(g);Object.assign(next.state.pokemonRecords[0].effectBuffs[0],property);assert.equal(api.execute(next,'alice',command(next),'now').ok,false);
 }
 assert.equal(api.execute(g,'alice',{...command(g),buffId:'global'},'now').ok,false);
 const r=api.execute(g,'alice',command(g),'now');assert.equal(r.ok,true,r.error);assert.deepEqual(r.game.state.globalRules,s.globalRules);assert.deepEqual(r.game.state.lingeringStatuses,s.lingeringStatuses);assert.equal(b.sourceEffectId,'original');
});
test('Permanent benefits cannot move after lock, outside preparation, or while Class suppressed',()=>{
 for(const mode of ['locked','private-lock','sabotage','loss','suppressed']){
  const g=fixture(),s=g.state;if(mode==='locked')s.battleTeams={'Kanto:G3':{a:{locked:true}}};if(mode==='private-lock')g.serverLockedTeams={'Kanto:G3':['a']};
  if(mode==='sabotage')s.phaseState['Kanto:G3'].battlePhase.substep='sabotage';if(mode==='loss')s.players[0].trainerClass='Youngster';
  if(mode==='suppressed')s.lingeringStatuses.push({id:'cold',type:'cold-wave-suppression',status:'active',series:'Kanto',gym:3,targetPlayerId:'a',payload:{suppressedSystem:'class'}});
  assert.equal(api.view(g,'a')?.effects.length||0,0,mode);assert.equal(api.execute(g,'alice',command(g),'now').ok,false,mode);
 }
});
test('Transfer inverse rejects dependent development, team/phase changes and forged snapshots',()=>{
 const g=fixture(),r=api.execute(g,'alice',command(g),'now'),d=r.game.undoFoundation.decisions.at(-1);
 for(const mutate of [s=>s.pokemonRecords[1].effectBuffs[0].amount++,s=>s.teambuilder.buildsByPlayerId.a.push({id:'new'}),s=>s.phaseState['Kanto:G3'].battlePhase.substep='sabotage']){
  const changed=structuredClone(r.game);mutate(changed.state);assert.ok(api.reason(changed,d));
 }
 const next=structuredClone(r.game.state);next.currentTransferUses=[];assert.ok(api.snapshotConflict(r.game,next));
 const moved=structuredClone(r.game.state);moved.pokemonRecords[0].effectBuffs=moved.pokemonRecords[1].effectBuffs;moved.pokemonRecords[1].effectBuffs=[];assert.ok(api.snapshotConflict(r.game,moved));
});
test('Frontier move and Ability transfers retain original grant metadata and recipient legality',()=>{
 for(const kind of ['move','ability']){
  const g=fixture(),buff={id:'gain',duration:'permanent',status:'active',sourceEffectId:'frontier-source',sourceName:'Battle Frontier',
   ...(kind==='move'?{type:'moveGrant',mode:'specific-moves',moveNames:['Thunderbolt'],pokemonRecordId:'donor',sourceLabel:'Move Injection',label:'Move Injection: Thunderbolt'}:
    {type:'abilityGrant',abilityName:'Levitate',sourceLabel:'Ability Injection',label:'Ability Injection: Levitate'})};
  g.state.pokemonRecords[0].effectBuffs=[buff];g.state.pokemonRecords[0].buffs=[];
  const r=api.execute(g,'alice',command(g),'now');assert.equal(r.ok,true,r.error);
  assert.deepEqual(r.game.state.pokemonRecords[1].effectBuffs,[{...buff,...(kind==='move'?{pokemonRecordId:'target'}:{})}]);
  const d=r.game.undoFoundation.decisions.at(-1);assert.equal(api.reason(r.game,d),'');api.reverse(r.game,d);assert.deepEqual(r.game.state.pokemonRecords,g.state.pokemonRecords);
 }
 const g=fixture();g.state.pokemonRecords[0].effectBuffs=[{id:'gain',type:'abilityGrant',abilityName:'Wonder Guard',duration:'permanent',status:'active',sourceName:'Battle Frontier',sourceLabel:'Ability Injection'}];
 assert.equal(api.execute(g,'alice',command(g),'now').ok,false);
});
test('Current Transfer preserves existing protections without paying an unaffected rival',()=>{
 const g=fixture();g.state.players.push({id:'b',balance:0,inventory:[]});
 g.state.lingeringStatuses.push({id:'payday',type:'payday',targetPlayerId:'b',status:'active',series:'Kanto',gym:3},
  {id:'substitute',type:'substitute-attached',targetPokemonId:'target',status:'active',series:'Kanto',gym:3,payload:{blocksNextAffectingEffect:true}});
 const before=structuredClone(g),r=api.execute(g,'alice',command(g),'now');assert.equal(r.ok,true,r.error);
 assert.deepEqual(r.game.state.lingeringStatuses,before.state.lingeringStatuses);assert.equal(r.game.state.players[0].balance,before.state.players[0].balance);
 const d=r.game.undoFoundation.decisions.at(-1);assert.equal(api.reason(r.game,d),'');api.reverse(r.game,d);
 assert.equal(r.game.state.players[0].balance,before.state.players[0].balance);assert.equal(r.game.state.players[1].balance,0);assert.deepEqual(g,before);
});

for(const totalOnly of [false,true])test('Permanent EV capacity preserves cap semantics, original provenance, protection and inverse '+totalOnly,()=>{
 const g=fixture(),buff={id:'gain',type:'evCapBonus',amount:50,totalOnly,label:'Legendary Hunt: +50 EV cap',status:'active',duration:'permanent',sourceType:'location',sourceName:'Game Corner',sourceEffectId:'hunt-visit',series:'Kanto',gym:2,createdAt:'original-time'};
 g.state.pokemonRecords[0].effectBuffs=[buff];g.state.pokemonRecords[0].buffs=[buff.label];
 g.state.lingeringStatuses=[{id:'sub',type:'substitute-attached',status:'active',targetPokemonId:'target',payload:{blocksNextAffectingEffect:true}}];
 const before=structuredClone(g),r=api.execute(g,'alice',command(g),'now');assert.equal(r.ok,true,r.error);assert.deepEqual(g,before);assert.deepEqual(r.game.state.lingeringStatuses,before.state.lingeringStatuses);
 const saved=JSON.parse(JSON.stringify(r.game));assert.deepEqual(saved.state.pokemonRecords[1].effectBuffs,[buff]);
 const context=require('../server-team-rules').createValidationContext(saved.state),sets=require('../team-set-rules').create(context),caps=sets.teambuilderEvCapsForSlot({},saved.state.pokemonRecords[1]);assert.equal(caps.total,560);assert.equal(caps.perStat,totalOnly?252:302);assert.equal(sets.teambuilderEvCapsForSlot({},saved.state.pokemonRecords[0]).total,510);
 assert.equal(api.execute(saved,'alice',command(g)).duplicate,true);const d=saved.undoFoundation.decisions.at(-1);assert.equal(api.reason(saved,d),'');api.reverse(saved,d);assert.deepEqual(saved.state.pokemonRecords,before.state.pokemonRecords);
});
test('EV capacity rejects Class-bound, temporary, malformed and post-lock sources atomically',()=>{
 for(const extra of [{classInstanceId:'ace'},{requiresClass:'Blackbelt'},{sourceStatusId:'rage'},{identityBound:true},{duration:'gym'},{amount:-50},{amount:0},{amount:1.5},{expiresAtGym:4},{permanent:false},{pokemonRecordId:'donor'}]){
  const g=fixture();g.state.pokemonRecords[0].effectBuffs=[{id:'gain',type:'evCapBonus',amount:50,duration:'permanent',status:'active',...extra}];const before=structuredClone(g);assert.equal(api.execute(g,'alice',command(g),'now').ok,false,JSON.stringify(extra));assert.deepEqual(g,before);
 }
 const g=require('./current-transfer-locked-fixture')();g.state.pokemonRecords[0].effectBuffs=[{id:'gain',type:'evCapBonus',amount:50,duration:'permanent',status:'active'}];assert.equal(api.execute(g,'alice',command(g),'now').ok,false);
});

test('EV transfer normalizes existing drafts atomically and undo restores the original EV allocation',()=>{
 const g=fixture();g.state.pokemonRecords[0].buffs=[];g.state.pokemonRecords[0].effectBuffs=[{id:'gain',type:'evCapBonus',amount:50,duration:'permanent',status:'active'}];
 g.state.teambuilder.buildsByPlayerId.a=[{id:'draft',slots:[{pokemonRecordId:'donor',evs:{hp:300,spa:252}},{pokemonRecordId:'wrong',evs:{atk:252}}]}];
 const before=structuredClone(g),r=api.execute(g,'alice',command(g),'now');assert.equal(r.ok,true,r.error);assert.deepEqual(g,before);const slots=r.game.state.teambuilder.buildsByPlayerId.a[0].slots;assert.equal(slots[0].evs.hp,252);assert.equal(slots[0].evs.spa,252);assert.deepEqual(slots[1],before.state.teambuilder.buildsByPlayerId.a[0].slots[1]);
 const d=r.game.undoFoundation.decisions.at(-1);assert.equal(api.reason(r.game,d),'');api.reverse(r.game,d);assert.deepEqual(r.game.state.teambuilder,before.state.teambuilder);
});

test('Fusion and Elite Conditioning stay with their holder while independent development can move',()=>{
 const g=fixture(),p=g.state.pokemonRecords[0];
 p.effectBuffs.push({id:'fusion',type:'fusion',status:'active',duration:'permanent',moveNames:['Spore'],transferable:false,identityBound:true},
   {id:'conditioning',sourceType:'elite-conditioning',type:'evCapBonus',amount:50,status:'active',duration:'permanent'});
 for(const buffId of ['fusion','conditioning'])assert.equal(api.execute(g,'alice',{...command(g),buffId}).ok,false);
 const r=api.execute(g,'alice',command(g));assert.ok(r.ok,r.error);assert.deepEqual(r.game.state.pokemonRecords[0].effectBuffs.map(b=>b.id),['fusion','conditioning']);
});

'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const api=require('../class-current-transfer'),effects=require('../token-control-effects');
const fixture=require('./current-transfer-fixture');
function candy(state,pokemonId='donor'){
  return effects.resolveRageCandyBar(state,{actorPlayerId:'a',targetPokemonId:pokemonId,sourceTokenId:'bar',sourceDefinitionId:'rage-candy-bar'},{series:state.series,gym:state.gym});
}
const cmd=(game,buffId)=>({command:'current-transfer',playerId:'a',pokemonId:'donor',targetPokemonId:'target',requestId:'transfer',expectedVersion:game.version,buffId});

test('Rage enhancement transfers together, retains extended expiry, and reverses after reload',()=>{
  const g=fixture(),s=g.state;const {status}=candy(s);candy(s);
  s.teambuilder=require('./current-transfer-locked-fixture')().state.teambuilder;
  const slots=s.teambuilder.buildsByPlayerId.a[0].slots;slots[0].level=105;slots[0].evs.hp=252;
  s.lingeringStatuses.push({id:'sub',status:'active',type:'substitute-attached',targetPokemonId:'target',payload:{blocksNextAffectingEffect:true}});
  const before=structuredClone(g),c=cmd(g,status.id),result=api.execute(g,'alice',c);
  assert.ok(result.ok,result.error);assert.deepEqual(g,before);
  const saved=JSON.parse(JSON.stringify(result.game));assert.ok(api.execute(saved,'alice',c).duplicate);
  const moved=saved.state.lingeringStatuses.find(x=>x.id===status.id);
  assert.equal(moved.expiresAtGym,status.expiresAtGym);assert.equal(moved.extensionCount,1);assert.equal(moved.targetPokemonId,'target');
  assert.deepEqual(saved.state.lingeringStatuses.find(x=>x.id==='sub'),s.lingeringStatuses.at(-1));
  const drafts=saved.state.teambuilder.buildsByPlayerId.a[0].slots;assert.equal(drafts[0].level,102);assert.equal(drafts[1].level,103);
  const expired=structuredClone(saved.state);effects.expireAtStartOfGym(expired,{series:status.expiresAtSeries,gym:status.expiresAtGym});
  assert.equal(expired.lingeringStatuses.find(x=>x.id===status.id).status,'expired');assert.ok(expired.pokemonRecords[1].effectBuffs.every(b=>b.status!=='active'));
  const d=saved.undoFoundation.decisions.at(-1);assert.equal(api.reason(saved,d),'');api.reverse(saved,d);
  assert.deepEqual(saved.state.teambuilder,s.teambuilder);assert.deepEqual(saved.state.lingeringStatuses,s.lingeringStatuses);assert.deepEqual(saved.state.pokemonRecords,s.pokemonRecords);
});

test('Rage refuses an enhanced recipient, missing component, or locked team',()=>{
  for(const mode of ['enhanced','incomplete','locked']){
    const g=mode==='locked'?require('./current-transfer-locked-fixture')():fixture(),{status}=candy(g.state);
    if(mode==='enhanced')candy(g.state,'target');
    if(mode==='incomplete')g.state.pokemonRecords[0].effectBuffs.pop();
    assert.equal(api.execute(g,'alice',cmd(g,status.id)).ok,false);
  }
});

test('Current Transfer excludes temporary ownership from both roles before and after lock',()=>{
  for(const locked of [false,true])for(const id of ['donor','target'])for(const marker of ['rental','classLease','temporaryGrantId','loan']){
    const g=locked?require('./current-transfer-locked-fixture')():fixture();
    if(marker==='loan')g.state.rosterLoans=[{pokemonId:id,status:'active'}];else g.state.pokemonRecords.find(p=>p.id===id)[marker]=true;
    assert.equal(api.context(g,'a').roster.some(p=>p.id===id),false);assert.equal(api.execute(g,'alice',cmd(g,locked?'curse':'gain')).ok,false);
  }
});

for(const [source,kind,name] of [['Beast Ball','move','Fishious Rend'],['Dream Ball','ability','Huge Power']])test(source+' enforces recipient Apex eligibility and keeps Reassignment separate',()=>{
  const g=fixture(),s=g.state,p=s.pokemonRecords[0],target=s.pokemonRecords[1];
  p.effectBuffs=[{id:'ball',sourceEffectId:'declare',sourceType:'token',sourceName:source,sourceLabel:source,status:'active',duration:'permanent',...(kind==='move'?{type:'moveGrant',mode:'specific-moves',pokemonRecordId:p.id,moveNames:[name]}:{type:'abilityGrant',abilityName:name})}];
  target.naturalTier='Master';assert.equal(api.execute(g,'alice',cmd(g,'ball')).ok,false);
  target.naturalTier='Safari';assert.ok(api.execute(g,'alice',cmd(g,'ball')).ok);
  assert.equal(require('../temporary-action-options').reassignmentOptions(s,'a').length,0);
});

test('Extending a transferred enhancement on a former holder reuses only its active components',()=>{
  const g=fixture(),s=g.state,prior=candy(s,'target');
  prior.status.status='expired';s.pokemonRecords[1].effectBuffs.forEach(b=>b.status='expired');
  const active=candy(s),result=api.execute(g,'alice',cmd(g,active.status.id));assert.ok(result.ok,result.error);
  const saved=result.game.state,extension=candy(saved,'target');
  assert.equal(extension.extended,true);assert.equal(extension.status.id,active.status.id);
  const buffs=saved.pokemonRecords[1].effectBuffs;
  assert.deepEqual(buffs.filter(b=>b.status==='active').map(b=>b.id).sort(),active.buffIds.slice().sort());
  assert.deepEqual(buffs.filter(b=>b.status==='expired').map(b=>b.id).sort(),prior.buffIds.slice().sort());
});

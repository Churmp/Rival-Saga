'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const perks=require('../perk-commands');
const goated=require('../perk-goated'),runtime=require('../perk-runtime');
const now='2026-12-27T17:00:00Z',reload=g=>JSON.parse(JSON.stringify(g));
function fixture(){
  const choices=require('../team-access-context').perkDefinitions.filter(d=>[goated.id,'quest-log','flex-slot'].includes(d.id))
    .map(d=>({perkId:d.id,perkName:d.name,tier:d.tier,description:d.description,isConsumable:d.isConsumable,uses:d.uses}));
  return {version:1,id:'scholar',members:[{userId:'host',role:'owner'}],state:{
    series:'Kanto',gym:1,players:[{id:'a',siteUserId:'alice',name:'A',balance:10000,inventory:[]}],
    perkSystem:{assignments:[],pendingRolls:[{rollId:'offer',playerId:'a',choices,claimed:false}]},
    interactionEvents:[],log:[],pokemonRecords:[],phaseState:{'Kanto:G1':{currentPhase:'battle-results',flowState:'victoryRoad'}},
    gymResults:[{id:'r',key:'Kanto:G1',finalizedAt:now,placements:[{playerId:'a',rank:1}]}]}};
}
const claim={command:'claim',playerId:'a',perkId:goated.id,rollId:'offer',goatedSpecies:'Dialga-Origin',expectedVersion:1,requestId:'claim'};
function ok(result){assert.ok(result.ok,result.reason||result.error);return result.game;}

const grant=g=>reload(ok(perks.execute(g,'alice',claim,now)));
function reverse(g){
  return reload(ok(require('../undo-commands').execute(g,'host',{command:'undo',decisionId:g.undoFoundation.decisions.at(-1).id,
    expectedVersion:g.version,requestId:'undo-'+g.version},now)));
}
test('Owner selects one obtainable form across tiers. Reload, command replay, snapshot integrity and acquisition undo',()=>{
  const g=fixture();
  for(const goatedSpecies of ['Mew','Dialga','Dialga-Origin','Pikachu'])
    assert.ok(perks.execute(g,'alice',{...claim,goatedSpecies},now).ok,goatedSpecies);
  for(const goatedSpecies of [undefined,'','MissingNo','Charizard-Mega-X','Groudon-Primal'])
    assert.equal(perks.execute(g,'alice',{...claim,goatedSpecies},now).ok,false);
  assert.equal(perks.execute(g,'other',claim,now).ok,false);
  const owned=grant(g),s=owned.state,p=s.pokemonRecords[0];
  assert.equal(s.pokemonRecords.length,1);
  assert.equal(p.name,'Dialga-Origin');
  assert.equal(p.rosterType,'Active');
  assert.equal(p.trainerId,'a');
  assert.deepEqual(s.players[0].pokemonIds,[p.id]);
  assert.equal(runtime.linkedAssignment(s,p.id).goatedSpecies,p.name);
  assert.match(s.log[0].item,/Dialga-Origin/);
  assert.ok(perks.execute(owned,'alice',claim,now).duplicate);
  assert.equal(perks.execute(owned,'alice',{...claim,goatedSpecies:'Mew'},now).ok,false);
  assert.equal(perks.execute(owned,'alice',{command:'choose-goated-pokemon',playerId:'a',assignmentId:s.perkSystem.assignments[0].id,
    requestId:'other',expectedVersion:owned.version,goatedSpecies:'Abra'},now).ok,false);
  const forgedGrant=reload(s);forgedGrant.pokemonRecords.push({...p,id:'forged'});
  assert.ok(require('../perk-save-guard').snapshotConflict(owned,forgedGrant));
  for(const update of [{status:'Released'},{trainerId:'b'},{rosterType:'Legacy'}]){
    const forged=reload(s);Object.assign(forged.pokemonRecords[0],update);
    assert.ok(require('../perk-save-guard').snapshotConflict(owned,forged));
  }
  const back=reverse(owned);
  assert.deepEqual(back.state.pokemonRecords,[]);
  assert.deepEqual(back.state.players,g.state.players);
  assert.equal(back.state.perkSystem.pendingRolls[0].claimed,false);
  assert.equal(back.state.rosterAcquisitions?.length||0,0);
});
test('Evolution preserves the exact link, donor restrictions do not block recipient development or another copy',()=>{
  const g=reload(ok(perks.execute(fixture(),'alice',{...claim,goatedSpecies:'Pikachu'},now))),s=g.state,p=s.pokemonRecords[0];
  Object.assign(p,{currentSpecies:'Raichu',name:'Raichu'});
  const copy={id:'other',trainerId:'a',status:'Active',rosterType:'Active',name:'Raichu'};
  s.pokemonRecords.push(copy);
  assert.ok(runtime.linkedAssignment(s,p.id));
  assert.equal(runtime.linkedAssignment(s,copy.id),undefined);
  assert.throws(()=>require('../roster-commands').releaseTarget(g,'a',p.id),/Goated/);
  assert.equal(require('../roster-commands').releaseTarget(g,'a','other'),copy);
  const rows=require('../victory-road-inheritance').candidates(s,'a');
  assert.equal(rows.find(r=>r.pokemonId===p.id).donorEligible,false);
  assert.equal(rows.find(r=>r.pokemonId==='other').donorEligible,true);
  const pair={pokemonId:p.id,targetPokemonId:'other'};
  for(const fn of [require('../temporary-action-fusion').participants,require('../temporary-action-estate').prepare]){
    assert.throws(()=>fn(g,s.players[0],pair),/Goated/);
    assert.doesNotThrow(()=>fn(g,s.players[0],{pokemonId:'other',targetPokemonId:p.id},now));
  }
});
test('Perk loss removes the old exact Pokémon, never the next acquisition',()=>{
  const s=grant(fixture()).state,original=reload(s),a=s.perkSystem.assignments[0];
  const engine=require('../perk-acquisition').createEngine();
  const next=engine.replaceLoadout(s,'a','rebrand',now,undefined,a.id).state;
  assert.deepEqual(s,original);
  assert.equal(next.pokemonRecords[0].status,'Removed');
  assert.ok(next.pokemonRecords[0].unrecoverable);
  assert.equal(next.perkSystem.assignments.at(-1).linkedPokemonId,undefined);
  const fresh={...a,id:'new'};delete fresh.linkedPokemonId;
  next.perkSystem.assignments.push(fresh);
  const p=goated.grant(next,fresh,'Mew',now);
  assert.notEqual(p.id,a.linkedPokemonId);
  assert.equal(p.status,'Active');
  assert.equal(next.pokemonRecords[0].status,'Removed');
});

const root=require('../referee-resolution-command');
const {passAll,undeclaredFixture}=require('./referee-response-fixture');
function room(token='iron-ball-curse'){
  const g=undeclaredFixture(),s=g.state,e=s.interactionEvents[0],r=s.tokenConsumptions[0];
  g.members=[{userId:'host',role:'owner'},{userId:'blair',role:'player'},{userId:'casey',role:'player'}];
  for(const [i,p] of s.players.entries())Object.assign(p,{siteUserId:g.members[i].userId,perks:[],balance:500,inventory:[]});
  const name=require('../token-effect-contract').definitionFor(token).name;
  Object.assign(e.payload,{tokenId:token,tokenName:name,targetPokemonId:'abra',targetPlayerId:'b',selectedRosterInstanceIds:['abra']});
  Object.assign(r,{tokenDefinitionId:token,tokenName:name});
  Object.assign(r.inventoryItem,{tokenDefinitionId:token,name});
  s.players[1].perks=['Emergency Exit','Insurance Fraud'];
  s.pokemonRecords.push({...s.pokemonRecords[0],id:'eevee',name:'Eevee'},{...s.pokemonRecords[0],id:'other',trainerId:'c'});
  g.activity=structuredClone(s.interactionEvents);
  return g;
}
function resolve(g){
  g=passAll(g);
  const input={activityId:'root',promptId:'event:root',playerId:'a',requestId:'root',expectedVersion:g.version};
  const next=reload(ok(root.apply(g,input,now)));
  if(next.state.interactionEvents[0].status==='resolved')assert.ok(root.apply(next,input,now).duplicate);
  return next;
}

const effects=require('../token-control-effects');
const pending=g=>g.state.interactionEvents.find(e=>e.sourceType==='emergency-exit'&&e.status==='open');
function sub(g,id='eevee'){
  effects.resolveSubstitutePlacement(g.state,{targetPokemonId:id},{series:'Kanto',gym:1,makeId:()=> 'shield'});
}
function undo(g){
  return ok(require('../undo-commands').execute(g,'host',{command:'undo',requestId:'undo-'+g.version,
    decisionId:g.undoFoundation.decisions.findLast(d=>d.status==='available').id,expectedVersion:g.version},now));
}

function link(s,id='abra'){
  const playerId=s.pokemonRecords.find(p=>p.id===id).trainerId;
  s.players.find(p=>p.id===playerId).perks.push(goated.title);
  s.perkSystem={assignments:[{id:'link',perkId:goated.id,playerId,status:'active',linkedPokemonId:id}]};
}
for(const protectedTarget of [false,true])test('Species Curse uses actual per-copy application, protection '+protectedTarget,()=>{
  const g=room(),s=g.state;
  link(s,'other');
  if(protectedTarget)sub(g,'other');
  const done=resolve(g),after=done.state,p=after.pokemonRecords.find(m=>m.id==='other');
  assert.equal(p.status,protectedTarget?'Active':'Removed');
  assert.equal(!!runtime.linkedAssignment(after,p.id),protectedTarget);
  assert.equal(after.pokemonRecords.find(m=>m.id==='abra').status,'Active');
  if(!protectedTarget)assert.ok(p.unrecoverable);
  const back=undo(done);
  assert.deepEqual(back.state.perkSystem,s.perkSystem);
  assert.deepEqual(back.state.pokemonRecords,s.pokemonRecords);
});
for(const token of ['clear-smog','steal-token','common-candy'])test(token+' resolves before removal and undo, with no second prevention or recovery',()=>{
  const g=room(token),s=g.state;
  link(s);
  s.players[1].perks.push('Downgrade','Backup Save');
  s.pokemonRecords[0].effectBuffs=[{id:'buff',type:'levelBoost',amount:2,status:'active',clearable:true}];
  const done=resolve(g),after=done.state,p=after.pokemonRecords.find(m=>m.id==='abra');
  assert.equal(p.status,'Removed',after.log[0].item);
  assert.equal(p.unrecoverable,true);
  assert.equal(after.players.some(t=>t.pokemonIds?.includes('abra')),false);
  assert.equal(pending(done),undefined);
  assert.equal(after.players[1].perks.includes(goated.title),false);
  const back=undo(done);
  assert.deepEqual(back.state.perkSystem,s.perkSystem);
  assert.deepEqual(back.state.pokemonRecords,s.pokemonRecords);
});
test('Self-effects, standard bans and restrictions, equipment loss and negation preserve the link',()=>{
  const g=room();link(g.state);
  for(const [actorPlayerId,tokenId,result] of [['b','clear-smog'],['a','extra-ban-token'],['a','restrict-token'],['a','knock-off-curse'],['a','iron-ball-curse','negated']]){
    const s=reload(g.state);
    goated.settle(g.state,s,{actorPlayerId,payload:{tokenId}},{result:result||'resolved',resultData:{affectedRosterInstanceIds:['abra']}},now);
    assert.ok(runtime.linkedAssignment(s,'abra'));
  }
});

test('Voluntary trade proposals and Swap Meet reject the linked outgoing Pokémon',()=>{
  const g=room();link(g.state);
  const s=g.state;
  const res=require('../transaction-commands').execute(g,'blair',{command:'offer',playerId:'b',expectedVersion:g.version,
    requestId:'offer',draft:{fromPlayerId:'b',toPlayerId:'a',pokemon:[{pokemonRecordId:'abra'}]}},now);
  assert.match(res.error,/Goated/);
  const options=require('../temporary-action-options');
  assert.equal(options.swapOptions(s,'b',true).some(p=>p.id==='abra'),false);
  assert.equal(options.swapOptions(s,'a',false).some(p=>p.id==='abra'),true);
});
test('Ordinary equipment returns to the owner and historical teams and other numbered positions survive',()=>{
  const g=room(),s=g.state;link(s);
  s.players[1].inventory.push({id:'held',type:'ITEM',name:'Leftovers'});
  const slot={pokemonRecordId:'abra',heldItem:'Leftovers'};
  s.teambuilder={buildsByPlayerId:{b:[{series:'Kanto',gym:1,slots:[slot,{pokemonRecordId:'eevee'}]}]}};
  s.battleTeams={'Kanto:G1':{b:{selected:['abra','eevee'],badgeBoosts:[1,2]}},previous:{b:{lockedSlots:[slot]}}};
  const done=resolve(g),after=done.state;
  assert.deepEqual(after.players[1].inventory,s.players[1].inventory);
  assert.deepEqual(after.teambuilder.buildsByPlayerId.b[0].slots,[{pokemonRecordId:''},{pokemonRecordId:'eevee'}]);
  assert.deepEqual(after.battleTeams['Kanto:G1'].b.selected,['','eevee']);
  assert.deepEqual(after.battleTeams.previous,s.battleTeams.previous);
  assert.deepEqual(undo(done).state.teambuilder,s.teambuilder);
});
test('A copied Perk expires once at its own boundary and replays its exact roster change',()=>{
  const s=grant(fixture()).state;
  Object.assign(s.perkSystem.assignments[0],{vendingTemporary:true,series:'Kanto',gym:1});
  s.currentPhase='action';s.gym=3;
  const before=reload(s),lifecycle=require('../referee-lifecycle'),patch=lifecycle.settle(s,now);
  assert.equal(s.pokemonRecords[0].status,'Removed');
  assert.deepEqual(s.players[0].pokemonIds,[]);
  assert.equal(lifecycle.settle(s,now).arena.length,0);
  assert.ok(lifecycle.merge(before,patch));
  assert.deepEqual(before.pokemonRecords,s.pokemonRecords);
});
test('The owner can configure a legacy grant exactly once, and undo returns the pending choice',()=>{
  const g=fixture();g.state.players[0].perks=[goated.title];
  g.state.perkSystem.pendingRolls=[];
  const c={playerId:'a',command:'choose-goated-pokemon',assignmentId:'',goatedSpecies:'Mew',requestId:'configure',expectedVersion:1};
  const owned=reload(ok(perks.execute(g,'alice',c,now)));
  assert.ok(perks.execute(owned,'alice',c,now).duplicate);
  assert.equal(owned.state.pokemonRecords[0].name,'Mew');
  assert.equal(reverse(owned).state.perkSystem.assignments.length,0);
});

test('Cold Wave suppression leaves ownership intact. A real replacement removes the link until undo',()=>{
  const g=grant(fixture()),s=g.state,a=s.perkSystem.assignments[0];
  s.lingeringStatuses=[{id:'cold',type:'cold-wave-suppression',targetPlayerId:'a',status:'active',series:s.series,gym:1,payload:{suppressedSystem:'perks'}}];
  assert.equal(runtime.has(s,'a',goated.id),false);
  assert.ok(runtime.linkedAssignment(s,a.linkedPokemonId));
  s.lingeringStatuses=[];
  const available=require('../team-access-context').perkDefinitions.filter(d=>d.id!==goated.id&&d.tier==='C'&&!d.isConsumable&&!d.offerBanned);
  const [first,second,...rest]=available;
  for(const d of [first,second]){
    s.perkSystem.assignments.push({id:d.id,perkId:d.id,perkName:d.name,playerId:'a',tier:'C',status:'active'});
    s.players[0].perks.push(d.name);
  }
  const choices=rest.slice(0,3).map(d=>({perkId:d.id,perkName:d.name,tier:'C',description:d.description,isConsumable:d.isConsumable,uses:d.uses}));
  s.perkSystem.pendingRolls.push({rollId:'replace',playerId:'a',choices,claimed:false});
  const done=reload(ok(perks.execute(g,'alice',{...claim,rollId:'replace',requestId:'replace',perkId:choices[0].perkId,
    replacementId:a.id,expectedVersion:g.version},now)));
  assert.equal(done.state.pokemonRecords[0].status,'Removed');
  const restored=reverse(done);
  assert.deepEqual(restored.state.pokemonRecords,s.pokemonRecords);
  assert.deepEqual(restored.state.players,s.players);
});
test('A shifted Curse checks the original rival and the new recipient’s Substitute before removing the link',()=>{
  for(const shield of [false,true]){
    const g=room();link(g.state,'eevee');
    if(shield)sub(g);
    const first=resolve(g),e=pending(first),choice=require('../perk-emergency-exit').view(first,['b']).choices[0];
    const result=reload(ok(perks.execute(first,'blair',{command:'emergency-exit',activityId:e.id,playerId:'b',requestId:'shift',
      expectedVersion:first.version,choice:'shift',pokemonId:choice.pokemonId,buffId:choice.buffId,targetPokemonId:'eevee'},now)));
    assert.equal(result.state.pokemonRecords.find(p=>p.id==='eevee').status,shield?'Active':'Removed');
    assert.deepEqual(undo(result).state.pokemonRecords,first.state.pokemonRecords);
  }
});

test('Current Transfer retains the original rival when applying a Curse to a linked recipient',()=>{
  const api=require('../class-current-transfer'),g=require('./current-transfer-curse-fixture')(),s=g.state;
  s.players[0].perks=[];
  link(s,'target');
  s.players.push({id:'other',name:'Blair',perks:[]});
  const next=reload(ok(api.execute(g,'alice',{command:'current-transfer',playerId:'a',pokemonId:'donor',targetPokemonId:'target',
    buffId:'curse',requestId:'transfer',expectedVersion:g.version},now)));
  assert.equal(next.state.pokemonRecords.find(p=>p.id==='target').status,'Removed');
  const d=next.undoFoundation.decisions.at(-1);
  assert.equal(api.reason(next,d),'');
  api.reverse(next,d);
  assert.deepEqual(next.state.perkSystem,s.perkSystem);
  assert.deepEqual(next.state.pokemonRecords,s.pokemonRecords);
});
test('A new acquisition under an existing opposing species Curse pays Insurance Fraud once and undoes both changes',()=>{
  const g=fixture(),s=g.state;
  s.players[0].perks=['Insurance Fraud'];
  s.players.push({id:'b',name:'B',balance:0,perks:[]});
  s.lingeringStatuses=[{id:'toxic',sourceEffectId:'original',actorPlayerId:'b',type:'curse-toxic-orb',isCurse:true,status:'active',
    targetPokemonName:'Abra',series:'Kanto',gym:1,durationGyms:2,applicationScope:'globalSpecies',affectedRosterInstanceIds:['earlier']}];
  const choose={...claim,goatedSpecies:'Abra'};
  const next=reload(ok(perks.execute(g,'alice',choose,now)));
  assert.ok(perks.execute(next,'alice',choose,now).duplicate);
  assert.equal(next.state.pokemonRecords[0].status,'Removed');
  assert.match(next.state.log[0].item,/opposing Curse/);
  assert.equal(next.state.players[0].balance,13000);
  assert.equal(next.state.moneyLedger.length,1);
  const restored=reverse(next);
  assert.deepEqual(restored.state.players,s.players);
  assert.deepEqual(restored.state.pokemonRecords,[]);
  assert.equal(restored.state.moneyLedger?.length||0,0);
});

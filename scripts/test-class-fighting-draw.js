'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const draw=require('../class-fighting-draw'),api=require('../route-action-commands'),undo=require('../undo-commands');
function fixture(secondary=false){
 const g=require('./premium-route-fixture')(),s=g.state;
 s.players[0].trainerClass=secondary?'Sage':'Blackbelt';s.classStateByPlayerId={a:{className:s.players[0].trainerClass,instanceId:'fisher'}};
 if(secondary)require('./double-major-test-fixture')(s,'a','Blackbelt');
 Object.assign(s.v2.routeEncounterBySeriesId.Kanto.routes[0].residents[0],{residentId:'machop',speciesId:'machop',displayName:'Machop',types:['Fighting']});
 return g;
}
let seq=0;
function run(g,command,extra={}){const r=api.execute(g,'alice',{command,playerId:'a',requestId:'fighting-'+(++seq),expectedVersion:g.version,...extra},'now');assert.equal(r.ok,true,r.error);return r.game;}
const route=g=>g.state.v2.routeEncounterBySeriesId.Kanto.routes[0];
function encounter(g){g=run(g,'explore',{routeNumber:1});return route(g).encounterResults.some(r=>r.status==='unresolved')?g:run(g,'draw',{opportunityId:route(g).pendingEncounterOpportunities.at(-1).opportunityId});}
const action=g=>g.state.v2.actionPhaseBySeriesId.Kanto.actions.at(-1).actionId;
const bonus=g=>g.state.pokemonRecords.find(p=>p.acquisitionMetadata?.ability==='fighting-draw');
for(const secondary of [false,true])test('Route Fighting Draw '+secondary+': canonical bonus, reload, dependent undo and retained whole-Action replay',()=>{
 let g=encounter(fixture(secondary));const before=structuredClone(g),body={command:'acquire',playerId:'a',actionId:action(g),requestId:'acquire',expectedVersion:g.version};
 const r=api.execute(g,'alice',body,'now');assert.equal(r.ok,true,r.error);assert.deepEqual(g,before);g=JSON.parse(JSON.stringify(r.game));
 assert.equal(g.state.pokemonRecords.length,2);const awarded=bonus(g);assert.ok(awarded);assert.notEqual(awarded.acquiredSpeciesName,'Machop');
 assert.equal(require('pokemon-showdown').Dex.species.get(awarded.acquiredSpeciesName).types.includes('Fighting'),true);
 assert.equal(awarded.acquisitionMetadata.classSourceKind,secondary?'secondary':'primary');
 assert.equal(api.execute(g,'alice',body,'later').duplicate,true);assert.equal(g.state.players[0].pokemonIds.length,2);
 const d=g.undoFoundation.decisions.at(-1);assert.equal(d.type,'undoRouteAcquisition');assert.ok(d.fightingDraw);
 const changed=structuredClone(g);bonus(changed).effectBuffs.push({id:'later',type:'levelBonus',amount:1});assert.match(require('../route-undo').reason(changed,d),/Fighting Draw/);
 const selected=structuredClone(g);selected.state.teambuilder={slots:[{pokemonRecordId:awarded.id}]};assert.match(require('../route-undo').reason(selected,d),/team selections/);
 selected.state.teambuilder={slots:[awarded.id]};assert.match(require('../route-undo').reason(selected,d),/team selections/);
 let u=undo.execute(g,'host',{command:'undo',decisionId:d.id,requestId:'undo-acquire',expectedVersion:g.version},'later');assert.equal(u.ok,true,u.error);g=u.game;assert.equal(g.state.pokemonRecords.length,0);
 g=run(g,'acquire',{actionId:action(g)});assert.equal(bonus(g).name,awarded.name);
 const group=require('../action-undo-groups').groups(g)[0];u=undo.execute(g,'host',{command:'undo-action',decisionId:group.id,requestId:'undo-visit',expectedVersion:g.version},'later');assert.equal(u.ok,true,u.error);
 g=encounter(u.game);g=run(g,'acquire',{actionId:action(g)});assert.equal(bonus(g).name,awarded.name);assert.equal(g.state.pokemonRecords.length,2);
});

test('Fighting Draw pool respects natural tier, obtainable forms and current active ownership',()=>{
 const g=fixture(),forms=require('../team-form-rules');
 for(let gym=1;gym<=9;gym++){g.state.gym=gym;const pool=draw.pool(g.state,'a');assert.ok(pool.length);for(const p of pool){assert.ok(forms.tierIndex(p.tier)<=forms.tierIndex(forms.gymNaturalTier(g.state)));assert.equal(require('../pokemon-acquisition-rules').isBattleOnly(p.name),false);}}
 const choice=draw.pool(g.state,'a')[0];g.state.pokemonRecords.push({id:'owned',name:choice.name,trainerId:'a',status:'Active',rosterType:'Active'});assert.equal(draw.pool(g.state,'a').some(p=>p.id===choice.id),false);
});

test('Fighting Draw never triggers itself, on rentals, suppressed Classes or non-Fighting acquisitions',()=>{
 for(const mode of ['self','rental','suppressed','non-fighting']){
  const g=fixture(),p={id:'acquired',name:mode==='non-fighting'?'Pikachu':'Machop',trainerId:'a',status:'Active',rosterType:'Active'};g.state.pokemonRecords.push(p);
  if(mode==='self')p.acquisitionMetadata={ability:'fighting-draw'};
  if(mode==='rental')p.rental=true;
  if(mode==='suppressed')g.state.modifierInstances=[{id:'classless',modifierId:'classless-gym',gymKey:'Kanto:G3',status:'active'}];
  assert.equal(draw.award(g,p,{sourceKey:'test',sourceId:'test',now:'now'}),null);assert.equal(g.state.pokemonRecords.length,1);
 }
});

test('Both acquired Pokémon receive Type Bounty once and acquisition undo restores both payments',()=>{
 let g=fixture();g.state.modifierInstances=[{id:'bounty',modifierId:'type-bounty',gymKey:'Kanto:G3',status:'active',parameters:{types:['Fighting','Water','Grass']}}];
 g=encounter(g);g=run(g,'acquire',{actionId:action(g)});assert.equal(g.state.players[0].balance,7000);assert.equal(g.state.moneyLedger.filter(r=>r.sourceType==='type-bounty'&&!r.undone).length,2);
 const d=g.undoFoundation.decisions.at(-1),r=undo.execute(g,'host',{command:'undo',decisionId:d.id,requestId:'bounty-undo',expectedVersion:g.version},'later');assert.equal(r.ok,true,r.error);
 assert.equal(r.game.state.players[0].balance,5000);assert.equal(r.game.state.pokemonRecords.length,0);assert.equal(r.game.state.moneyLedger.filter(r=>r.sourceType==='type-bounty'&&!r.undone).length,0);
});

const picks=require('../class-bonus-choice'),roster=require('../roster-commands'),lucky=require('../perk-lucky-break');
const peek=g=>picks.view(g,['a']);
const latest=g=>g.undoFoundation.decisions.findLast(d=>d.status==='available');
function hawlucha(birdFirst){
 const g=fixture(birdFirst),s=g.state;
 if(birdFirst)s.players[0].trainerClass=s.classStateByPlayerId.a.className='Birdkeeper';
 else require('./double-major-test-fixture')(s,'a','Birdkeeper');
 s.players[0].perks=['Lucky Break'];
 Object.assign(route(g).residents[0],{residentId:'hawlucha',speciesId:'hawlucha',displayName:'Hawlucha',types:['Fighting','Flying']});
 const started=encounter(g);
 return run(started,'acquire',{actionId:action(started),useFlockBonus:true});
}
const body=(g,choice)=>({command:picks.type,choice,stepId:peek(g).stepId,playerId:'a',expectedVersion:g.version,requestId:'pick-'+ ++seq});
function decide(g,choice){
 const c=body(g,choice),r=roster.execute(g,'alice',c,'now');
 assert.ok(r.ok,r.error);
 const saved=JSON.parse(JSON.stringify(r.game));
 assert.ok(roster.execute(saved,'alice',c,'later').duplicate);
 assert.equal(roster.execute(saved,'alice',{...c,choice:choice==='compare'?'pass':'compare'},'later').status,409);
 return saved;
}
function back(g,decisionId=latest(g).id,command='undo'){
 const r=undo.execute(g,'host',{command,decisionId,requestId:'back-'+ ++seq,expectedVersion:g.version},'now');
 assert.ok(r.ok,r.error);return JSON.parse(JSON.stringify(r.game));
}
for(const birdFirst of [true,false])for(const stage of ['Fighting Draw','Flock Bonus','neither'])
test('Lucky Break · Hawlucha with '+(birdFirst?'Birdkeeper':'Blackbelt')+' primary · '+stage,()=>{
 const acquired=hawlucha(birdFirst),original=peek(acquired),initial=latest(acquired);
 assert.equal(picks.pending(acquired.state).title,'Fighting Draw');
 assert.equal(acquired.state.pokemonRecords.length,1);
 assert.equal(acquired.flockBonusReplay,undefined);
 assert.equal(picks.view(acquired,['b']),undefined);
 assert.equal(roster.execute(acquired,'host',body(acquired,'compare'),'now').status,403);
 assert.equal(roster.execute(acquired,'alice',{...body(acquired,'compare'),name:'Hawlucha'},'now').status,400);
 assert.equal(roster.execute(acquired,'alice',body(acquired,'reroll'),'now').status,409);
 const forged=structuredClone(acquired.state);forged.interactionEvents=[];
 assert.ok(require('../transaction-commands').snapshotConflict(acquired,forged));
 const stale=body(acquired,'compare');
 let g=acquired;
 if(stage!=='Fighting Draw'){
   g=decide(g,'pass');
   assert.equal(picks.pending(g.state).title,'Flock Bonus');
   assert.equal(bonus(g).acquiredSpeciesName,original.name);
   assert.ok(lucky.availableForPlayer(g.state,'a'));
   assert.equal(roster.execute(g,'alice',{...stale,expectedVersion:g.version},'now').status,409);
 }
 if(stage==='neither')g=decide(g,'pass');
 else{
   const before=g,compared=decide(g,'compare'),extra=peek(compared).reroll;
   assert.notEqual(extra,peek(before).name);
   assert.ok(!lucky.availableForPlayer(compared.state,'a'));
   assert.equal(roster.execute(compared,'alice',body(compared,'pass'),'now').status,409);
   assert.equal(undo.execute(compared,'host',{command:'undo',decisionId:initial.id,requestId:'early',expectedVersion:compared.version},'now').ok,false);
   const keep=decide(compared,'original');
   assert.ok(!lucky.availableForPlayer(keep.state,'a'));
   assert.equal(keep.state.pokemonRecords[stage==='Fighting Draw'?1:2].acquiredSpeciesName,peek(before).name);
   const restored=back(keep);
   assert.deepEqual(peek(restored),peek(compared));
   const retry=decide(back(restored),'compare');
   assert.equal(peek(retry).reroll,extra);
   g=decide(retry,'reroll');
   assert.equal(g.state.pokemonRecords[stage==='Fighting Draw'?1:2].acquiredSpeciesName,extra);
 }
 assert.equal(peek(g),undefined);
 assert.equal(lucky.availableForPlayer(g.state,'a'),stage==='neither');
 const mons=g.state.pokemonRecords;
 assert.equal(mons.length,3);
 assert.deepEqual(mons.slice(1).map(p=>p.acquisitionMetadata.ability),['fighting-draw','flock-bonus']);
 assert.equal(new Set(mons.map(p=>p.id)).size,3);
 assert.equal(g.state.rosterAcquisitions.length,3);
 assert.ok(!require('../class-flock-bonus').available(g,'a'));
 assert.equal(mons[1].acquisitionMetadata.classSourceKind,birdFirst?'secondary':'primary');
 assert.equal(mons[2].acquisitionMetadata.classSourceKind,birdFirst?'primary':'secondary');
 const group=require('../action-undo-groups').groups(g)[0];
 const reset=back(g,group.id,'undo-action');
 assert.equal(reset.state.pokemonRecords.length,0);
 assert.ok(lucky.availableForPlayer(reset.state,'a'));
 assert.ok(require('../class-flock-bonus').available(reset,'a'));
 const rerun=encounter(reset);
 const replay=run(rerun,'acquire',{actionId:action(rerun),useFlockBonus:true});
 assert.equal(peek(replay).name,original.name);
});

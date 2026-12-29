'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const adapters=require('../opening-modifier-adapters'),selection=require('../modifier-selection');
function fixture(id){
 const state={series:'Kanto',gym:3,currentPhase:'start',players:['a','b'].map(id=>({id,siteUserId:id,balance:0,badgePoints:20,inventory:[]})),
  pokemonRecords:['a','b'].flatMap(trainerId=>['Pikachu','Eevee'].map((name,i)=>({id:trainerId+i,trainerId,name,status:'Active',rosterType:'Active',firstCaughtSeries:'Kanto',firstCaughtGym:2}))),modifierInstances:[],log:[],lingeringStatuses:[]};
 const generation=selection.create({id:'opening',gameId:'game',series:'Kanto',gym:3,context:adapters.context(state),now:'now'});
 assert.equal(selection.assess(selection.catalog.entries.find(r=>r.id===id),generation,adapters.providers).status,'eligible');
 generation.instances.push({instanceId:'selected',modifierId:id,gymKey:'Kanto:G3',source:'natural',status:'pending',parameters:{},activationOrder:1,contributesToLoad:true});
 return {version:1,members:[{userId:'host',role:'owner'},{userId:'a',role:'player'},{userId:'b',role:'player'}],state,openingFlowLedger:{gymKey:'Kanto:G3',stage:'modifiers',generation}};
}
const input=(g,command='apply',requestId=command)=>({command,requestId,expectedVersion:g.version,instanceId:'selected'});
function activate(g){assert.equal(adapters.resolve(g,'a',input(g)).ok,false);const r=adapters.resolve(g,'host',input(g),{now:'now'});assert.ok(r.ok,r.reason);const saved=JSON.parse(JSON.stringify(r.game));assert.equal(adapters.resolve(saved,'host',input(g)).duplicate,true);return saved;}
test('selected Battle Ready Week grants once per owner and requires choice undo before source correction',()=>{
 let g=activate(fixture('battle-ready-week'));g.state.pokemonRecords[0].name='Raikou';
 const tax=require('../perk-tax-collector');g.state.players[1].perks=['Tax Collector'];tax.open(g.state);
 tax.current(g.state).marks.push({id:'mark',playerId:'b',targetId:'a',status:'active'});
 const rules=require('../server-team-rules'),facility=require('../modifier-facility-commands');
 const cost=g=>rules.createValidationContext(g.state).teambuilderRequiredBadgePointsForSlot({pokemonRecordId:'a0'}),before=cost(g);
 const choice={command:'choose',modifierId:'battle-ready-week',gymKey:'Kanto:G3',playerId:'a',pokemonId:'a0',requestId:'choose',expectedVersion:g.version};
 assert.equal(facility.execute(g,'b',choice,'now').ok,false);
 const result=facility.execute(g,'a',choice,{now:'2026-12-04T12:00:00Z'});assert.ok(result.ok,result.reason);g=JSON.parse(JSON.stringify(result.game));
 assert.equal(cost(g),before-1);assert.equal(facility.execute(g,'a',choice).duplicate,true);
 assert.deepEqual(tax.current(g.state).charges,[]);assert.deepEqual(g.state.players.map(p=>p.balance),[0,0]);
 assert.equal(facility.execute(g,'a',{...choice,pokemonId:'a1',requestId:'again',expectedVersion:g.version}).ok,false);
 assert.equal(adapters.resolve(g,'host',input(g,'undo')).ok,false);
 const locked=structuredClone(g);locked.state.battleTeams={'Kanto:G3':{a:{locked:true}}};
 const reverse={...choice,command:'undo-choice',requestId:'undo-choice',expectedVersion:g.version};
 assert.equal(facility.execute(locked,'host',reverse).ok,false);
 const undone=facility.execute(g,'host',reverse,{now:'2026-12-04T12:01:00Z'});assert.ok(undone.ok,undone.reason);assert.equal(cost(undone.game),before);
 assert.ok(adapters.resolve(undone.game,'host',input(undone.game,'undo'),{now:'later'}).ok);
});
test('selected STABMons applies only to first two Party slots and respects Move Embargo',()=>{
 const original=fixture('stabmons-exhibition');original.state.pokemonRecords[0].name='Raikou';
 const rules=require('../server-team-rules');
 const allowed=(g,index)=>rules.createAccess(g.state).legalMoveOptionsForPokemon(g.state.pokemonRecords[0],g.state.players[0],{partySlotIndex:index}).some(r=>r.name==='Thunder Cage');
 assert.equal(allowed(original,0),false);
 const g=activate(original);assert.equal(allowed(g,0),true);assert.equal(allowed(g,1),true);assert.equal(allowed(g,2),false);
 const embargo=structuredClone(g);embargo.state.modifierInstances.push({id:'embargo',modifierId:'move-embargo',gymKey:'Kanto:G3',status:'active'});
 assert.equal(allowed(embargo,0),false);
 const undone=adapters.resolve(g,'host',input(g,'undo'),{now:'later'});assert.ok(undone.ok,undone.reason);assert.equal(allowed(undone.game,0),false);
 assert.deepEqual(undone.game.state.pokemonRecords,original.state.pokemonRecords);
});
for(const id of ['power-creep','power-recession'])test(id+' selected source changes Natural Tier, excludes its opposite and reverses',()=>{
 const original=fixture(id),forms=require('../team-form-rules'),base=forms.tierIndex(forms.gymNaturalTier(original.state));
 const g=activate(original);
 assert.equal(forms.tierIndex(forms.gymNaturalTier(g.state)),base+(id==='power-creep'?1:-1));
 const opposite=id==='power-creep'?'power-recession':'power-creep';
 assert.equal(selection.assess(selection.catalog.entries.find(r=>r.id===opposite),g.openingFlowLedger.generation,adapters.providers).status,'ineligible');
 const undone=adapters.resolve(g,'host',input(g,'undo'),{now:'later'});assert.ok(undone.ok,undone.reason);
 assert.equal(forms.tierIndex(forms.gymNaturalTier(undone.game.state)),base);
});
test('Prospect Showcase checks every owner and actual battle lineups after selected activation',()=>{
 const original=fixture('prospect-showcase'),definition=selection.catalog.entries.find(r=>r.id==='prospect-showcase');
 const missing=structuredClone(original.state);missing.pokemonRecords=missing.pokemonRecords.filter(p=>p.trainerId==='a');
 assert.equal(adapters.providers['prospect-showcase'].inspect(adapters.context(missing)).status,'ineligible');
 const stale=structuredClone(original);stale.state=missing;
 assert.equal(adapters.resolve(stale,'host',input(stale)).ok,false);
 const g=activate(original),history=require('../modifier-party-history');
 g.state.battleTeams={'Kanto:G3':{a:{locked:true,lockedSlots:[{pokemonRecordId:'a0'}]},b:{locked:true,lockedSlots:[{pokemonRecordId:'b0'}]}}};
 const battles=[{player1Id:'a',player2Id:'b',player1Pokemon:[{pokemonId:'a0'}],player2Pokemon:[{pokemonId:'b0'}]}];
 assert.equal(history.prospectBonus(g.state,battles,'a'),750);
 assert.throws(()=>history.prospectBonus(g.state,[{...battles[0],player1Pokemon:[{pokemonId:'b0'}]}],'a'),/Battle Lineup/);
 const undone=adapters.resolve(g,'host',input(g,'undo'),{now:'later'});assert.ok(undone.ok,undone.reason);
 assert.equal(selection.assess(definition,undone.game.openingFlowLedger.generation,adapters.providers).status,'ineligible');
});
test('Restricted List selected opening keeps ballots private, reveals together and reverses exact restrictions',()=>{
 let g=activate(fixture('restricted-list'));const list=require('../modifier-restricted-list'),facility=require('../modifier-facility-commands');
 assert.equal(list.pending(g),true);
 const request=(playerId,pokemonIds)=>({command:'choose',modifierId:'restricted-list',gymKey:'Kanto:G3',playerId,pokemonIds,requestId:'choice-'+playerId,expectedVersion:g.version});
 const first=request('a',['b0','b1']);
 assert.equal(facility.execute(g,'b',first,{now:'now'}).ok,false);
 const chosen=facility.execute(g,'a',first,{now:'now'});assert.ok(chosen.ok,chosen.reason);g=JSON.parse(JSON.stringify(chosen.game));
 assert.equal(facility.execute(g,'a',first,{now:'now'}).duplicate,true);
 assert.deepEqual(list.view(g,['b']).owners[0].pokemonIds,[]);assert.equal(list.view(g,['b']).reveal,undefined);
 assert.equal(g.state.lingeringStatuses.length,0);
 assert.match(list.snapshotConflict(g,{...g.state,currentPhase:'action'}),/Complete Restricted List/);
 const second=facility.execute(g,'b',request('b',['a0','a1']),{now:'now'});assert.ok(second.ok,second.reason);g=JSON.parse(JSON.stringify(second.game));
 assert.equal(list.pending(g),false);assert.equal(list.view(g,['a']).reveal.length,4);
 assert.equal(g.state.lingeringStatuses.filter(r=>r.payload?.restrictedList).length,4);
 const undone=adapters.resolve(g,'host',input(g,'undo'),{now:'later'});assert.ok(undone.ok,undone.reason);
 assert.equal(undone.game.state.lingeringStatuses.length,0);
 assert.equal(undone.game.openingFlowLedger.generation.instances[0].status,'pending');
 const replay=adapters.resolve(undone.game,'host',input(undone.game,'apply','replay'),{now:'later'});assert.ok(replay.ok,replay.reason);
 assert.equal(list.pending(replay.game),true);
});

test('Restricted List excludes Best Friend but restricts other targets through saved opening, reload and correction',()=>{
 let g=fixture('restricted-list');Object.assign(g.state.players[1],{trainerClass:'Veteran',trainerClassInstanceId:'v'});g.state.classStateByPlayerId={b:{className:'Veteran',instanceId:'v',bestFriendPokemonId:'b0'}};g=activate(g);const facility=require('../modifier-facility-commands');
 const c=(playerId,pokemonIds,id)=>({command:'choose',modifierId:'restricted-list',gymKey:'Kanto:G3',playerId,pokemonIds,requestId:id,expectedVersion:g.version});
 assert.equal(facility.execute(g,'a',c('a',['b0','b1'],'illegal'),{now:'now'}).ok,false);
 for(const [owner,ids] of [['a',['b1']],['b',['a0','a1']]]){const cmd=c(owner,ids,'pick-'+owner),r=facility.execute(g,owner,cmd,{now:'now'});assert.ok(r.ok,r.reason);g=JSON.parse(JSON.stringify(r.game));assert.equal(facility.execute(g,owner,cmd,{now:'now'}).duplicate,true);}
 assert.equal(g.state.lingeringStatuses.some(s=>s.targetPokemonId==='b0'),false);assert.equal(g.state.lingeringStatuses.filter(s=>s.payload?.restrictedList).length,3);
 const r=adapters.resolve(g,'host',input(g,'undo'),{now:'later'});assert.ok(r.ok,r.reason);assert.equal(r.game.state.lingeringStatuses.length,0);
});

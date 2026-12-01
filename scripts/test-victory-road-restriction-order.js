'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const L=require('../victory-road-ledger'),R=require('../victory-road-rewards'),C=require('../victory-road-roll-commands');
function fixture(){
 const g={version:1,members:[{userId:'host',role:'owner'}],state:{series:'Kanto',gym:2,players:[{id:'a',siteUserId:'alice',name:'A',inventory:[],balance:5000,badgePoints:3}],pokemonRecords:[],lingeringStatuses:[],phaseState:{'Kanto:G2':{currentPhase:'battle-results',flowState:'victoryRoad'}},gymResults:[{id:'result',key:'Kanto:G2',finalizedAt:'now',placements:[{playerId:'a',rank:2}]}]}};
 const pool=require('../victory-road-runtime').gatePool(2);let weight=0;for(const row of pool){if(row.id==='control')break;weight+=row.weight;}
 const draws=[(weight+.01)/100,.99],start=L.start(g,{playerId:'a',expectedVersion:1,requestId:'start'},{now:'now',random:()=>draws.shift()});assert.equal(start.ok,true,start.reason);g.victoryRoad=start.ledger;assert.equal(start.roll.gateId,'control');
 const selected=L.select(g,{playerId:'a',rollId:start.roll.id,expectedVersion:1,requestId:'select'},{now:'now',eligibility:()=>true,random:()=>.11});assert.equal(selected.ok,true,selected.reason);g.victoryRoad=selected.ledger;assert.equal(selected.roll.sliceId,'restriction-order');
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
test('Scheduled Restriction Order survives actual Series transition and ends after next two Gyms',()=>{
 const g=require('./series-transition-fixture')(),order=require('../victory-road-restriction-order'),E=require('../token-control-effects');g.state.players.find(p=>p.id==='a').balance=0;g.state.pokemonRecords.push({id:'test',name:'Abra',trainerId:'a',status:'Active',rosterType:'Active'});
 const legal=order.candidates(g.state),r=order.apply(g,{id:'carry',playerId:'a',placement:2,sliceAcceptedAt:'yes'},legal.slice(0,2).map(p=>({speciesName:p.name})),'now');g.state=r.state;
 const result=require('../series-transition-commands').execute(g,'host',{command:'finalize-series',nextSeries:'Hoenn',requestId:'order-carry',expectedVersion:g.version},'2026-11-26T12:00:00Z');assert.equal(result.ok,true,result.error);const s=result.game.state,st=s.lingeringStatuses.find(t=>t.payload?.restrictionOrder);assert.equal(st.status,'active');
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

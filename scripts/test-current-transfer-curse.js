'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),api=require('../class-current-transfer'),effects=require('../token-control-effects');
const at=s=>({state:s,series:s.series,gym:s.gym,phase:'battle',seriesOrder:['Kanto','Johto']});
const fixture=require('./current-transfer-curse-fixture');
const command=g=>({command:'current-transfer',playerId:'a',pokemonId:'donor',targetPokemonId:'target',buffId:'curse',requestId:'transfer',expectedVersion:g.version});
function affected(s,id){return effects.activeStatuses(s,at(s),r=>r.isCurse&&effects.statusAffectsPokemon(r,s.pokemonRecords.find(p=>p.id===id),at(s)));}
function presence(g){Object.assign(require('./double-major-test-fixture')(g.state,'a','Ace Trainer'),{presence:1,presenceGymKey:'Kanto:G3'});}
for(const type of Object.values(effects.STANDARD_CURSE_TYPES).map(r=>r.statusType))test(type+' transfers exact instance, retains source/expiry, reloads and undoes',()=>{
 const g=fixture(type),before=structuredClone(g),r=api.execute(g,'alice',command(g),'now');assert.equal(r.ok,true,r.error);assert.deepEqual(g,before);
 const saved=JSON.parse(JSON.stringify(r.game));assert.equal(affected(saved.state,'donor').length,0);assert.equal(affected(saved.state,'target').length,1);assert.equal(affected(saved.state,'copy').length,1);
 const moved=affected(saved.state,'target')[0];for(const key of ['sourceEffectId','sourcePlayerId','sourceTokenId','createdAt','expiresAtSeries','expiresAtGym','expiresAtPhase'])assert.equal(moved[key],before.state.lingeringStatuses[0][key]);
 assert.equal(api.execute(saved,'alice',command(g)).duplicate,true);const d=saved.undoFoundation.decisions.at(-1);assert.equal(api.reason(saved,d),'');api.reverse(saved,d);assert.deepEqual(saved.state.lingeringStatuses,before.state.lingeringStatuses);
});
test('Substitute blocks transfer without removing donor Curse; undo restores Substitute',()=>{
 const g=fixture();g.state.lingeringStatuses.push({id:'sub',type:'substitute-attached',status:'active',targetPokemonId:'target',series:'Kanto',gym:3,payload:{blocksNextAffectingEffect:true}});presence(g);
 const before=structuredClone(g),pending=api.execute(g,'alice',command(g),'now');
 assert.equal(pending.resolution.result,'presenceChoice');assert.deepEqual(g,before);
 assert.deepEqual(pending.game.state.lingeringStatuses,before.state.lingeringStatuses);
 const r=require('../class-presence-choice').execute(pending.game,'alice',{
   playerId:'a',activityId:pending.game.state.interactionEvents[0].id,requestId:'pass',expectedVersion:pending.game.version,protect:false,pokemonIds:[]
 },'later');
 assert.equal(r.ok,true,r.error);assert.equal(r.game.state.currentTransferUses[0].blocked,true);
 assert.equal(affected(r.game.state,'donor').length,1);assert.equal(affected(r.game.state,'target').length,0);assert.equal(r.game.state.lingeringStatuses.find(r=>r.id==='sub').status,'consumed');assert.equal(r.game.state.doubleMajor.byPlayerId.a.presence,1);
 const d=r.game.undoFoundation.decisions.at(-1);assert.equal(api.reason(r.game,d),'');api.reverse(r.game,d);assert.deepEqual(r.game.state.lingeringStatuses,before.state.lingeringStatuses);
});
for(const protect of [true,false])test('Presence '+protect+' resumes original transfer and host inverse retains donor/protection',()=>{
 const g=fixture();presence(g);const before=structuredClone(g),r=api.execute(g,'alice',command(g),'now');assert.equal(r.ok,true,r.error);assert.equal(r.resolution.result,'presenceChoice');assert.deepEqual(g,before);assert.deepEqual(r.game.state.lingeringStatuses,before.state.lingeringStatuses);
 const saved=JSON.parse(JSON.stringify(r.game)),event=saved.state.interactionEvents[0],input={playerId:'a',activityId:event.id,requestId:'protect',expectedVersion:saved.version,protect,pokemonIds:protect?['target']:[]};
 assert.equal(require('../class-presence-choice').execute(saved,'host',input).status,403);
 const result=require('../class-presence-choice').execute(saved,'alice',input,'later');assert.equal(result.ok,true,result.error);assert.equal(affected(result.game.state,'donor').length,protect?1:0);assert.equal(affected(result.game.state,'target').length,protect?0:1);assert.equal(result.game.state.doubleMajor.byPlayerId.a.presence,protect?0:1);
 const d=result.game.undoFoundation.decisions.at(-1);assert.equal(api.reason(result.game,d),'');api.reverse(result.game,d);assert.deepEqual(result.game.state.lingeringStatuses,before.state.lingeringStatuses);assert.equal(result.game.state.doubleMajor.byPlayerId.a.presence,1);assert.equal(result.game.state.interactionEvents.length,0);
});
test('Pending transfer can be undone; changed source and team dependencies reject stale transfer',()=>{
 const g=fixture();presence(g);const r=api.execute(g,'alice',command(g),'now'),d=r.game.undoFoundation.decisions.at(-1);assert.equal(api.reason(r.game,d),'');api.reverse(r.game,d);assert.equal(r.game.state.interactionEvents.length,0);assert.equal(affected(r.game.state,'donor').length,1);
 const x=api.execute(fixture(),'alice',command(fixture()),'now'),dx=x.game.undoFoundation.decisions.at(-1);x.game.state.lingeringStatuses[0].expiresAtGym=5;assert.match(api.reason(x.game,dx),/later Curse/);
});
test('Transferred Curse reaches real team rules, expires on original boundary and can transfer back',()=>{
 const g=fixture(),r=api.execute(g,'alice',command(g),'now'),s=r.game.state;
 const rules=require('../server-team-rules').createValidationContext(s).teambuilderRuleContextForPokemon;
 assert.equal(rules(s.pokemonRecords[0]).forcedItem,'');assert.equal(rules(s.pokemonRecords[1]).forcedItem,'Flame Orb');
 const moved=s.lingeringStatuses.find(r=>r.currentTransferId),back={...command(r.game),pokemonId:'target',targetPokemonId:'donor',buffId:moved.id,requestId:'back'};
 const returned=api.execute(r.game,'alice',back,'later');assert.equal(returned.ok,true,returned.error);assert.equal(affected(returned.game.state,'donor').length,1);assert.equal(affected(returned.game.state,'target').length,0);
 assert.ok(api.reason(returned.game,r.game.undoFoundation.decisions.at(-1)));const d=returned.game.undoFoundation.decisions.at(-1);api.reverse(returned.game,d);assert.equal(affected(returned.game.state,'target').length,1);
 s.gym=4;assert.equal(affected(s,'target').length,0);assert.equal(affected(s,'copy').length,0);
});
test('Unsupported or expired Curses, same-effect recipients and post-lock requests cannot mutate',()=>{
 for(const mode of ['expired','unsupported','locked','same-effect','item-conflict']){
  const g=fixture();if(mode==='expired')g.state.gym=4;if(mode==='unsupported')g.state.lingeringStatuses[0].type='curse-purge';if(mode==='locked')g.serverLockedTeams={'Kanto:G3':['a']};
  if(mode==='same-effect')g.state.pokemonRecords[1].name='Pikachu';if(mode==='item-conflict')g.state.lingeringStatuses.push({...g.state.lingeringStatuses[0],id:'other',sourceEffectId:'other',targetPokemonName:'Magnemite'});
  const before=structuredClone(g);assert.equal(api.execute(g,'alice',command(g),'now').ok,false,mode);assert.deepEqual(g,before);
 }
});
test('Protected transfer leaves an unrelated Payday holder untouched; pending protection spends nothing',()=>{
 const g=fixture();g.state.players.push({id:'b',balance:0,inventory:[]});g.state.lingeringStatuses.push({id:'payday',type:'payday',status:'active',targetPlayerId:'b',series:'Kanto',gym:3}, {id:'sub',type:'substitute-attached',status:'active',targetPokemonId:'target',payload:{blocksNextAffectingEffect:true}});
 const r=api.execute(g,'alice',command(g),'now');assert.equal(r.ok,true,r.error);assert.equal(r.game.state.players[0].balance,10000);assert.equal(r.game.state.players[1].balance,0);const d=r.game.undoFoundation.decisions.at(-1);assert.equal(api.reason(r.game,d),'');api.reverse(r.game,d);assert.equal(r.game.state.players[0].balance,g.state.players[0].balance);assert.equal(r.game.state.players[1].balance,0);
 g.state.lingeringStatuses=g.state.lingeringStatuses.filter(s=>s.id!=='sub');presence(g);const pending=api.execute(g,'alice',command(g),'now');assert.equal(pending.resolution.result,'presenceChoice');assert.equal(pending.game.state.players[0].balance,10000);assert.equal(pending.game.state.players[1].balance,0);
});


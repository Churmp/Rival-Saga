'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),api=require('../class-current-transfer');
for(const locked of [false,true])for(const protection of ['none','substitute','presence'])test('Common Candy transfer, locked='+locked+', protection='+protection,()=>{
 const game=locked?require('./current-transfer-locked-fixture')():require('./current-transfer-fixture')();
 const s=game.state;s.lingeringStatuses=[];s.pokemonRecords[0].buffs=[];s.pokemonRecords[0].effectBuffs=[];
 require('../token-control-effects').resolveLevelCandy(s,{targetPokemonId:'donor',sourceDefinitionId:'common-candy',sourceEventId:'event',sourcePlayerId:'other',sourceTokenId:'token'});
 if(protection==='substitute')s.lingeringStatuses.push({id:'sub',type:'substitute-attached',status:'active',targetPokemonId:'target',payload:{blocksNextAffectingEffect:true}});
 if(protection==='presence')Object.assign(require('./double-major-test-fixture')(s,'a','Ace Trainer'),{presence:1,presenceGymKey:'Kanto:G3'});
 const before=structuredClone(game),cmd={command:'current-transfer',playerId:'a',requestId:'move',expectedVersion:game.version,pokemonId:'donor',targetPokemonId:'target',buffId:'level-candy:event'};
 let r=api.execute(game,'alice',cmd,'now');assert.equal(r.ok,true,r.error);assert.deepEqual(game,before);
 if(protection==='presence'){const e=r.game.state.interactionEvents[0];r=require('../class-presence-choice').execute(r.game,'alice',{playerId:'a',activityId:e.id,requestId:'protect',expectedVersion:r.game.version,protect:true,pokemonIds:['target']},'later');assert.equal(r.ok,true,r.error);}
 const saved=JSON.parse(JSON.stringify(r.game)),moved=protection==='none';assert.deepEqual(saved.state.pokemonRecords[moved?1:0].effectBuffs[0],before.state.pokemonRecords[0].effectBuffs[0]);
 if(locked&&moved)assert.equal(saved.state.battleTeams['Kanto:G3'].a.lockedSlots[1].setSnapshot.level,99);
 const d=saved.undoFoundation.decisions.at(-1);assert.equal(api.reason(saved,d),'');api.reverse(saved,d);assert.deepEqual(saved.state.pokemonRecords,before.state.pokemonRecords);assert.deepEqual(saved.state.battleTeams,before.state.battleTeams);assert.deepEqual(saved.state.lingeringStatuses,before.state.lingeringStatuses);
});

test('Rare Candy transfer recomputes every own draft, persists and reverses exactly',()=>{
 const game=require('./current-transfer-fixture')(),s=game.state;
 s.pokemonRecords[0].effectBuffs=[];s.pokemonRecords[0].buffs=[];
 const result=require('../token-control-effects').resolveLevelCandy(s,{targetPokemonId:'donor',sourceDefinitionId:'rare-candy',sourceEventId:'event',sourcePlayerId:'a',sourceTokenId:'token'});
 assert.equal(result.result,'resolved');
 const slots=[{pokemonRecordId:'donor',level:101},{pokemonRecordId:'target',level:100},{pokemonRecordId:'wrong',level:95}];
 s.teambuilder.buildsByPlayerId.a=['first','second'].map(id=>({id,slots:structuredClone(slots)}));
 const original=structuredClone(game),cmd={command:'current-transfer',playerId:'a',requestId:'transfer',expectedVersion:game.version,pokemonId:'donor',targetPokemonId:'target',buffId:result.buffIds[0]};
 const r=api.execute(game,'alice',cmd);assert.equal(r.ok,true,r.error);assert.deepEqual(game,original);
 const saved=JSON.parse(JSON.stringify(r.game));
 for(const build of saved.state.teambuilder.buildsByPlayerId.a)assert.deepEqual(build.slots.map(slot=>slot.level),[100,101,95]);
 assert.ok(api.execute(saved,'alice',cmd).duplicate);
 const d=saved.undoFoundation.decisions.at(-1);assert.equal(api.reason(saved,d),'');api.reverse(saved,d);
 assert.deepEqual(saved.state.pokemonRecords,s.pokemonRecords);assert.deepEqual(saved.state.teambuilder,s.teambuilder);
});

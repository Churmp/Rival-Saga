'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const api=require('../class-current-transfer'),fixture=()=>require('./current-transfer-curse-fixture')('curse-haze');
const command=g=>({command:'current-transfer',playerId:'a',pokemonId:'donor',targetPokemonId:'target',buffId:'curse',requestId:'haze-transfer',expectedVersion:g.version});
const rules=(s,id)=>require('../server-team-rules').createValidationContext(s).teambuilderRuleContextForPokemon(s.pokemonRecords.find(p=>p.id===id));
function presence(g){Object.assign(require('./double-major-test-fixture')(g.state,'a','Ace Trainer'),{presence:1,presenceGymKey:'Kanto:G3'});}
test('Haze transfers suppression without moving development, refresh, or changing other species copies',()=>{
 const g=fixture();g.state.pokemonRecords[1].effectBuffs=[{id:'level',type:'levelBonus',amount:3,status:'active',duration:'permanent'},{id:'badge',type:'badgeReduction',amount:1,status:'active',duration:'permanent'}];
 const before=structuredClone(g),r=api.execute(g,'alice',command(g),'now');assert.equal(r.ok,true,r.error);assert.deepEqual(g,before);
 const saved=JSON.parse(JSON.stringify(r.game));assert.equal(rules(saved.state,'donor').buffsNegated,false);assert.equal(rules(saved.state,'target').buffsNegated,true);assert.equal(rules(saved.state,'copy').buffsNegated,true);
 assert.deepEqual(saved.state.pokemonRecords,before.state.pokemonRecords);const moved=saved.state.lingeringStatuses.find(s=>s.currentTransferId);
 for(const key of ['sourceEffectId','sourcePlayerId','sourceTokenId','createdAt','expiresAtSeries','expiresAtGym','expiresAtPhase'])assert.equal(moved[key],before.state.lingeringStatuses[0][key]);
 assert.equal(moved.payload.preservesBadgeReductions,true);assert.ok(rules(saved.state,'target').effectBuffs.some(b=>b.id==='badge')); assert.deepEqual(rules(saved.state,'target').levelBonuses,[]);
 assert.equal(api.execute(saved,'alice',command(g)).duplicate,true);const d=saved.undoFoundation.decisions.at(-1);assert.equal(api.reason(saved,d),'');api.reverse(saved,d);assert.deepEqual(saved.state.lingeringStatuses,before.state.lingeringStatuses);
 const expired=structuredClone(r.game.state);expired.gym=4;assert.equal(rules(expired,'target').buffsNegated,false);
});
test('Haze Substitute prevention leaves donor suppressed and host inverse restores protection',()=>{
 const g=fixture();g.state.lingeringStatuses.push({id:'sub',type:'substitute-attached',status:'active',targetPokemonId:'target',payload:{blocksNextAffectingEffect:true}});presence(g);
 const before=structuredClone(g),pending=api.execute(g,'alice',command(g),'now');
 assert.equal(pending.resolution.result,'presenceChoice');assert.deepEqual(g,before);
 assert.deepEqual(pending.game.state.lingeringStatuses,before.state.lingeringStatuses);
 const r=require('../class-presence-choice').execute(pending.game,'alice',{
   playerId:'a',activityId:pending.game.state.interactionEvents[0].id,requestId:'pass',expectedVersion:pending.game.version,protect:false,pokemonIds:[]
 },'later');
 assert.equal(r.ok,true,r.error);assert.equal(r.game.state.currentTransferUses[0].blocked,true);assert.equal(rules(r.game.state,'donor').buffsNegated,true);assert.equal(rules(r.game.state,'target').buffsNegated,false);assert.equal(r.game.state.doubleMajor.byPlayerId.a.presence,1);
 const d=r.game.undoFoundation.decisions.at(-1);assert.equal(api.reason(r.game,d),'');api.reverse(r.game,d);assert.deepEqual(r.game.state.lingeringStatuses,before.state.lingeringStatuses);
});
for(const protect of [true,false])test('Haze Presence '+protect+' retains source and supports inverse',()=>{
 const g=fixture();presence(g);const before=structuredClone(g),r=api.execute(g,'alice',command(g),'now');assert.equal(r.ok,true,r.error);assert.equal(r.resolution.result,'presenceChoice');assert.deepEqual(r.game.state.lingeringStatuses,before.state.lingeringStatuses);
 const saved=JSON.parse(JSON.stringify(r.game)),e=saved.state.interactionEvents[0],choice={playerId:'a',activityId:e.id,requestId:'choice',expectedVersion:saved.version,protect,pokemonIds:protect?['target']:[]};
 const resolved=require('../class-presence-choice').execute(saved,'alice',choice,'later');assert.equal(resolved.ok,true,resolved.error);assert.equal(rules(resolved.game.state,'donor').buffsNegated,protect);assert.equal(rules(resolved.game.state,'target').buffsNegated,!protect);
 const d=resolved.game.undoFoundation.decisions.at(-1);assert.equal(api.reason(resolved.game,d),'');api.reverse(resolved.game,d);assert.deepEqual(resolved.game.state.lingeringStatuses,before.state.lingeringStatuses);assert.equal(resolved.game.state.doubleMajor.byPlayerId.a.presence,1);
});

test('Foresight and completed destruction are not movable persistent nerfs',()=>{for(const type of ['foresight-marker','curse-knock-off','curse-purge','curse-move-deleter']){const g=fixture();g.state.lingeringStatuses[0].type=type;assert.equal(api.view(g,'a').effects.some(r=>r.kind==='curse'),false);}});

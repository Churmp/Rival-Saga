'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),api=require('../migration-populations'),engine=require('../versions/next-action-phase/implementation/route-encounter-engine');
const catalog=require('../versions/next-action-phase/implementation/route-pokemon-catalog').buildV2RoutePokemonCatalog().catalog;
function fixture(){const routes=engine.createV2RouteSeriesState({seriesId:'Kanto',seed:'before',pokemonCatalog:catalog});const r=routes.routes[0];r.publicDiscoveryResidentIds=[r.residents[0].residentId];r.privateKnowledgeByPlayerId={a:[r.residents[1].residentId]};r.encounterResults=[{resultId:'historical',status:'acquired',revisions:[{residentId:r.residents[0].residentId,displayName:r.residents[0].displayName}]}];r.finalizedAcquisitions=[{acquisitionId:'old',rosterPokemonId:'owned'}];return {series:'Kanto',gym:4,players:[{id:'a'}],pokemonRecords:[{id:'owned',name:'Pikachu',trainerId:'a'}],v2:{routeEncounterBySeriesId:{Kanto:routes}}};}
test('Migration regenerates all Routes with normal Regional Variance, fresh identities and reset discoveries',()=>{
 const s=fixture(),before=structuredClone(s),plan=api.prepare(s,'reward',{seed:'migration',pokemonCatalog:catalog}),r=api.apply(s,plan);assert.deepEqual(s,before);
 const original=s.v2.routeEncounterBySeriesId.Kanto.routes,after=r.state.v2.routeEncounterBySeriesId.Kanto.routes;assert.equal(after.length,9);
 for(const route of after){assert.deepEqual(route.publicDiscoveryResidentIds,[]);assert.deepEqual(route.privateKnowledgeByPlayerId,{});assert.equal(route.generation.seriesRegion,'Kanto');assert.ok(route.residents.every(p=>p.residentId.startsWith('reward:')));assert.ok(route.premiumResidentIds.every(id=>route.residents.some(p=>p.residentId===id)));}
 assert.deepEqual(after[0].encounterResults,original[0].encounterResults);assert.deepEqual(after[0].finalizedAcquisitions,original[0].finalizedAcquisitions);assert.deepEqual(r.state.pokemonRecords,s.pokemonRecords);
 assert.deepEqual(api.reverse(r.state,r.patch).v2.routeEncounterBySeriesId.Kanto.routes,original);
 assert.deepEqual(api.prepare(s,'reward',{seed:'migration',pokemonCatalog:catalog}),plan);
});
test('Migration rejects unresolved encounters, stale plans and dependent undo; serialized plans retain outcomes',()=>{
 const s=fixture(),plan=api.prepare(s,'reward',{seed:'migration',pokemonCatalog:catalog});const r=api.apply(s,JSON.parse(JSON.stringify(plan)));const changed=structuredClone(r.state);changed.v2.routeEncounterBySeriesId.Kanto.routes[0].publicDiscoveryResidentIds.push('new');assert.throws(()=>api.reverse(changed,r.patch),/later Route/);assert.throws(()=>api.apply(r.state,plan),/changed/);
 s.v2.routeEncounterBySeriesId.Kanto.routes[0].pendingEncounterOpportunities=[{status:'pending'}];assert.throws(()=>api.prepare(s,'reward',{pokemonCatalog:catalog}),/pending/);
});

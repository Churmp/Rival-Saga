"use strict";
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {test}=require('node:test');
const loadouts=require('../team-loadouts');
const routing=require('../player-draft-routing');
const source=fs.readFileSync(path.join(__dirname,'../loadout-workspace.js'),'utf8');
function fixture(){
  const player={id:'a',name:'Trainer',perks:[]};
  const primary={id:'primary',playerId:'a',series:'Kanto',gym:1,name:'Main team',slots:[{pokemonRecordId:'one',selectedBattleSpecies:'Gible',ability:'Sand Veil',moves:['Tackle'],assignedBadgePoints:0}]};
  const state={series:'Kanto',gym:1,players:[player],pokemonRecords:[{id:'one',name:'Gible',trainerId:'a'}],actionServiceSessions:[{id:'visit',actionVisitId:'visit',playerId:'a',locationId:'ranger-base',series:'Kanto',gym:1,status:'completed',adaptiveLoadout:{}}],actionPhaseState:{selections:{'Kanto-G1':{playerVisits:{a:[{id:'visit',locationId:'ranger-base'}]}}}},teambuilder:{buildsByPlayerId:{a:[primary]},activeBuildByPlayerId:{a:'primary'}}};
  const alerts=[],saves=[];let previous=structuredClone(state),revealed=false;
  const context={state,structuredClone,document:{addEventListener(){}},SagaTeamLoadouts:loadouts,SagaPerkRuntime:{has:()=>false},SagaShowboat:{current:()=>null},currentAdaptiveRegistration:()=>state.actionServiceSessions[0],currentPhaseTeams:()=>({a:{locked:false}}),findPokemonRecord:id=>state.pokemonRecords.find(p=>p.id===id),existingTeamBuildDraftForPlayer:()=>state.teambuilder.buildsByPlayerId.a.find(b=>b.id===state.teambuilder.activeBuildByPlayerId.a),normalizeTeamBuildDraft:build=>structuredClone(build),setSelectedTeamBuildSlotIndex(){},touchTeamBuildDraft:build=>{build.updatedAt=String(saves.length+1);},saveState:async()=>{const next=structuredClone(state);saves.push(routing.select(previous,next,['a']));previous=next;return true;},render(){},alert:message=>alerts.push(message),currentBackendGameId:()=> 'game',siteShellState:{authenticatedUserId:'owner'},backendSync:{saveIdentityEpoch:1},currentPhaseKey:()=> 'Kanto:G1',battleTeamsRevealed:()=>revealed,rangerReserveBattle:()=>null,escapeHtml:value=>String(value)};
  vm.runInNewContext(source,context);
  return {context,state,primary,player,saves,alerts,reveal:()=>{revealed=true;}};
}
test('Set 2 opens a distinct ordinary draft, edits it, and returns and links without replacing Set 1',async()=>{
  const {context,state,primary,player,saves}=fixture();
  assert.equal(await context.editLoadoutAlternate(player,primary,'adaptiveLoadout','one'),true);
  const alternate=state.teambuilder.buildsByPlayerId.a[1];
  assert.equal(state.teambuilder.activeBuildByPlayerId.a,alternate.id);
  assert.equal(saves[0].draft.id,alternate.id);
  alternate.slots[0].moves=['Sand Attack'];
  // A normal set edit is persisted separately before returning to the original.
  await context.saveLoadoutDraftSelection(player,alternate);
  assert.equal(await context.returnFromLoadoutAlternate(player,alternate,true),true);
  assert.equal(state.teambuilder.activeBuildByPlayerId.a,'primary');
  assert.equal(saves.at(-1).draft.id,'primary');
  assert.equal(primary.adaptiveLoadout.alternateBuildId,alternate.id);
  assert.deepEqual(primary.slots[0].moves,['Tackle']);
  assert.deepEqual(loadouts.alternate(state,'a',primary,'adaptiveLoadout').slot.moves,['Sand Attack']);
});
test('alternate identity survives reload; mismatched form cannot be linked; returning without linking still works',async()=>{
  const {context,state,primary,player,alerts}=fixture();
  await context.editLoadoutAlternate(player,primary,'adaptiveLoadout','one');
  const alternate=state.teambuilder.buildsByPlayerId.a[1];
  assert.equal(context.loadoutAlternateContext(JSON.parse(JSON.stringify(alternate))).primaryId,'primary');
  alternate.slots[0].selectedBattleSpecies='Gabite';
  await context.returnFromLoadoutAlternate(player,alternate,true);
  assert.match(alerts.at(-1),/same Pokémon form and Badge assignment/);
  assert.equal(primary.adaptiveLoadout,undefined);
  assert.equal(await context.returnFromLoadoutAlternate(player,alternate,false),true);
  assert.equal(state.teambuilder.activeBuildByPlayerId.a,'primary');
});
test('hidden opposing loadouts remain private and owner gets only a Battle shortcut',()=>{
  const {context,player,reveal}=fixture();
  const team={locked:true,lockedSlots:[{pokemonRecordId:'one',selectedBattleSpecies:'Gible',adaptiveLoadout:true,adaptiveSets:[{moves:['SECRET_A']},{moves:['SECRET_B']}]}]};
  assert.equal(context.renderAdaptiveLoadout(player,team,false),'');
  reveal();assert.match(context.renderAdaptiveLoadout(player,team,false),/Gible.*Adaptive Loadout/);
  assert.doesNotMatch(context.renderAdaptiveLoadout(player,team,false),/SECRET|button/);
  assert.match(context.renderAdaptiveLoadout(player,team,true),/data-open-loadout/);
  assert.doesNotMatch(context.renderAdaptiveLoadout(player,team,true),/SECRET|data-adaptive-select/);
});
test('server refuses to lock an actively edited alternate draft',()=>{
  const {context,primary}=fixture();
  const build={...primary,id:context.loadoutAlternateId('adaptiveLoadout','primary','one')};
  assert.match(require('../server-team-rules').buildLockedTeam({},'a',build,'').error,/primary draft.*Set 2/);
});

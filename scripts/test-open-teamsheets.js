'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const rules=require('../server-team-rules'),snapshots=require('../private-draft-snapshots');
const key='Kanto:G3',now='2026-12-04T18:00:00Z';
function fixture(){
 return {state:{series:'Kanto',gym:3,players:[{id:'a',siteUserId:'alice',inventory:[]}],pokemonRecords:[],
  modifierInstances:[{id:'sheet',modifierId:'open-teamsheets',status:'active',gymKey:key}],
  phaseState:{[key]:{currentPhase:'battle',battlePhase:{substep:'teamPreview'}}},
  battleTeams:{[key]:{a:{locked:true,lockedSlots:[0,1].map(i=>({pokemonRecordId:'p'+i,selectedBattleSpecies:'Pikachu',
    setSnapshot:{moves:['Thunderbolt'],ability:'Static',item:'Leftovers',nature:'SECRET_NATURE',evs:{hp:252},privateField:'SECRET'}}))}}}}};
}
test('Open Teamsheets freezes only the three authorized fields and sanitizes historical copies',()=>{
 const game=fixture();rules.commitPreview(game.state,key,now,game,undefined,{previewItems:true});
 const publicView=()=>snapshots.project(game.state,game,'spectator').battleTeams[key].a.lockedSlots;
 assert.deepEqual(publicView()[0].previewSheet,{moves:['Thunderbolt'],ability:'Static',item:'Leftovers'});
 assert.doesNotMatch(JSON.stringify(publicView()),/SECRET|nature|evs|setSnapshot/);
 game.state.battleTeams[key].a.lockedSlots[0].setSnapshot.moves=['Surf'];
 assert.deepEqual(publicView()[0].previewSheet.moves,['Thunderbolt']);
 const old=structuredClone(game.state.battleTeams[key].a);old.lockedSlots[0].previewSheet.ability='FORGED';
 game.state.log=[{undoData:{previousBattleTeams:{[key]:{a:old}}}}];
 assert.doesNotMatch(JSON.stringify(snapshots.project(game.state,game,'spectator')),/FORGED|SECRET/);
});
test('Hidden Information suppresses sheets; Partial Preview never exposes a hidden set at battle start',()=>{
 for(const id of ['hidden-information','partial-preview']){
  const game=fixture();game.state.modifierInstances.push({id:'hide',modifierId:id,status:'active',gymKey:key});
  game.partialPreviewLedger={[key]:{sourceId:'hide',choices:{a:['p0']}}};
  rules.commitPreview(game.state,key,now,game,undefined,{previewItems:true});
  const slots=game.state.battleTeams[key].a.lockedSlots;
  assert.equal(slots[0].previewSheet,undefined);
  assert.equal(Boolean(slots[1].previewSheet),id==='partial-preview');
  rules.commitPreview(game.state,key,now,game,{a:['p0','p1']});
  assert.equal(slots[0].previewSheet,undefined);
 }
});

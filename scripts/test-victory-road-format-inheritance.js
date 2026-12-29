'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const reward=require('../victory-road-rewards'),teams=require('../server-team-rules'),{fixture}=require('./pandaemonium-test-fixture');
for(const [slice,move] of [['inheritance','Levitate']]){
 test(`${slice}: authoritative claim, retry, reload, future slots and correction`,()=>{
  const g=fixture('format',3,slice),id=g.victoryRoad.rolls[0].id,c={command:'claim',playerId:'a',rollId:id,requestId:'claim-format',expectedVersion:g.version,choices:[]};
  assert.equal(reward.execute(g,'b',c,'now').ok,false);
  const result=reward.execute(g,'a',c,'now');assert.equal(result.ok,true,result.reason);const saved=JSON.parse(JSON.stringify(result.game));
  assert.equal(saved.victoryRoad.rolls[0].rewardStatus,'completed');assert.equal(saved.state.lingeringStatuses.length,1);assert.equal(reward.execute(saved,'a',c,'later').duplicate,true);
  const p={id:'one',name:'Pikachu',trainerId:'a',status:'Active',rosterType:'Active'},has=(s,i,owner='a')=>teams.createAccess(s).teambuilderAbilityOptionsForPokemon({...p,trainerId:owner},{pokemonRecord:{...p,trainerId:owner},partySlotIndex:i,inheritanceDonorId:'donor'}).includes(move);
  assert.equal(has(saved.state,0),false);
  saved.state.pokemonRecords.push({id:'donor',name:'Gastly',trainerId:'a',status:'Active',rosterType:'Active'});const next={...saved.state,gym:2};for(const index of [0,1])assert.equal(has(next,index),true);for(const index of [2,5,undefined,-1])assert.equal(has(next,index),false);assert.equal(has(next,0,'b'),false);assert.equal(has({...next,gym:3},0),false);
  next.pokemonRecords.push(p);const build={slots:[{pokemonRecordId:'one',ability:move,inheritanceDonorId:'donor'}]};assert.equal(teams.accessIssues(next,'a',build).some(i=>/Ability/.test(i.message)),false);build.slots=[{}, {}, {pokemonRecordId:'one',slotIndex:0,ability:move,inheritanceDonorId:'donor'}];assert.equal(teams.accessIssues(next,'a',build).some(i=>i.slot===2&&/Ability/.test(i.message)),true,'forged slotIndex cannot confer slot access');
  const forged=structuredClone(saved.state);forged.lingeringStatuses=[];assert.ok(require('../victory-road-training').snapshotConflict(saved,forged));
  const undo=reward.execute(saved,'host',{command:'undo-reward',playerId:'a',rollId:id,requestId:'undo',expectedVersion:saved.version},'later');assert.equal(undo.ok,true,undo.reason);assert.equal(undo.game.state.lingeringStatuses.length,0);
 });
}
for(const [format,move] of [['inheritance','Levitate']])test(`${format}: actual private Team Lock retains selected Ability and rejects slot three`,()=>{
 const commands=require('../player-team-commands');
 function game(slot){const records=['Gible','Gastly','Pikachu'].map((name,i)=>({id:'p'+i,name,trainerId:'a',status:'Active',rosterType:'Active'})),slots=records.map(p=>({pokemonRecordId:p.id,moves:[],assignedBadgePoints:9}));if(slot===0)[slots[0],slots[2]]=[slots[2],slots[0]];slots[slot].ability=move;slots[slot].inheritanceDonorId='p1';return {id:'format-team',version:1,members:[{userId:'host',role:'owner'}],state:{series:'Kanto',gym:2,players:[{id:'a',siteUserId:'a',badgePoints:100,inventory:[]}],pokemonRecords:records,lingeringStatuses:[{id:'format',type:'victory-road-format',format,status:'active',targetPlayerId:'a',series:'Kanto',gym:1}],phaseState:{'Kanto:G2':{currentPhase:'battle',battlePhase:{substep:'teamPreparation'}}},interactionEvents:[],transactions:[],log:[],teambuilder:{activeBuildByPlayerId:{a:'draft'},buildsByPlayerId:{a:[{id:'draft',playerId:'a',series:'Kanto',gym:2,slots}]}}}};}
 const c={command:'submit-team',playerId:'a',buildId:'draft',gymId:'Kanto:G2',requestId:'lock',expectedVersion:1};
 const result=commands.execute(game(0),'a',c,'2026-11-29T12:00:00Z');assert.equal(result.ok,true,result.error);const snapshot=result.game.state.battleTeams['Kanto:G2'].a.lockedSlots[0].setSnapshot;assert.equal(snapshot.ability,move);assert.equal(commands.execute(game(2),'a',c,'2026-11-29T12:00:00Z').ok,false);
});


function state(){return {series:'Kanto',gym:2,players:[{id:'a',inventory:[]},{id:'b',inventory:[]}],pokemonRecords:['Pikachu','Gastly','Charmander'].map((name,i)=>({id:'p'+i,name,trainerId:'a',status:'Active',rosterType:'Active'})),lingeringStatuses:[{id:'f',type:'victory-road-format',format:'inheritance',status:'active',series:'Kanto',gym:1,targetPlayerId:'a'}]};}
test('M9.12 donor additions retain their lifetime and hard-forbidden Abilities cannot transfer',()=>{
 const s=state(),[recipient,donor,third]=s.pokemonRecords;
 s.gym=3;s.lingeringStatuses=[];
 s.modifierInstances=[{modifierId:'inheritance-exhibition',gymKey:'Kanto:G3',status:'active'}];
 donor.effectBuffs=[
  {type:'abilityGrant',abilityName:'Intimidate',status:'active',duration:'gym',series:'Kanto',gym:3},
  {type:'moveGrant',mode:'specific-moves',moveNames:['Nuzzle'],status:'active',duration:'gym',series:'Kanto',gym:3}
 ];
 const options={partySlotIndex:4,inheritanceDonorId:donor.id};
 assert.ok(teams.createAccess(s).legalMoveOptionsForPokemon(recipient,s.players[0],options).some(move=>move.name==='Nuzzle'));
 assert.ok(teams.createAccess(s).teambuilderAbilityOptionsForPokemon(recipient,options).includes('Intimidate'));
 donor.effectBuffs.forEach(grant=>{grant.status='expired';});
 assert.ok(!teams.createAccess(s).legalMoveOptionsForPokemon(recipient,s.players[0],options).some(move=>move.name==='Nuzzle'));
 assert.ok(!teams.createAccess(s).teambuilderAbilityOptionsForPokemon(recipient,options).includes('Intimidate'));
 third.name='Shedinja';
 assert.ok(teams.createAccess(s).teambuilderAbilityOptionsForPokemon(third).includes('Wonder Guard'));
 assert.ok(!teams.createAccess(s).teambuilderAbilityOptionsForPokemon(recipient,{...options,inheritanceDonorId:third.id}).includes('Wonder Guard'));
});
test('donor movepool replaces natural identity without changing either Pokémon',()=>{const s=state(),before=structuredClone(s),r=teams.createAccess(s),p=s.pokemonRecords[0],o={pokemonRecord:p,partySlotIndex:0,inheritanceDonorId:'p1'};const moves=r.legalMoveOptionsForPokemon(p,s.players[0],o).map(m=>m.name);assert.ok(moves.includes('Shadow Ball'));assert.ok(!moves.includes('Nuzzle'));assert.deepEqual(r.teambuilderAbilityOptionsForPokemon(p,o),['Levitate']);assert.deepEqual(s,before);assert.ok(r.teambuilderAbilityOptionsForPokemon(p,{partySlotIndex:0}).includes('Static'));});
test('reject self, duplicate, unowned, stale, and out-of-slot donors',()=>{const s=state(),r=teams.createAccess(s);for(const slots of [[{pokemonRecordId:'p0',inheritanceDonorId:'p0'}],[{pokemonRecordId:'p0',inheritanceDonorId:'missing'}],[{pokemonRecordId:'p0',inheritanceDonorId:'p2'},{pokemonRecordId:'p1',inheritanceDonorId:'p2'}],[{},{},{pokemonRecordId:'p0',inheritanceDonorId:'p1',slotIndex:0}]])assert.ok(r.formatInheritanceErrors({slots},'a').length);s.pokemonRecords[1].trainerId='b';assert.ok(r.formatInheritanceErrors({slots:[{pokemonRecordId:'p0',inheritanceDonorId:'p1'}]},'a').length);s.pokemonRecords[1].trainerId='a';s.pokemonRecords[1].status='Released';assert.ok(r.formatInheritanceErrors({slots:[{pokemonRecordId:'p0',inheritanceDonorId:'p1'}]},'a').length);});

test('temporary donor traits expire normally, and the Format survives only its covered Gym',()=>{const s=state(),p=s.pokemonRecords[0],donor=s.pokemonRecords[1];donor.effectBuffs=[{type:'abilityGrant',abilityName:'Intimidate',status:'active',duration:'gym',series:'Kanto',gym:2},{type:'moveGrant',mode:'specific-moves',moveNames:['Nuzzle'],status:'active',duration:'permanent'}];const read=()=>teams.createAccess(s),o={partySlotIndex:0,inheritanceDonorId:'p1'};assert.ok(read().teambuilderAbilityOptionsForPokemon(p,o).includes('Intimidate'));assert.ok(read().legalMoveOptionsForPokemon(p,s.players[0],o).some(m=>m.name==='Nuzzle'));donor.effectBuffs[0].status='expired';assert.ok(!read().teambuilderAbilityOptionsForPokemon(p,o).includes('Intimidate'));s.lingeringStatuses[0].gym=9;s.gym=9;require('../series-transition-cleanup').apply(s,'Johto','later');s.series='Johto';s.gym=1;assert.ok(read().teambuilderAbilityOptionsForPokemon(p,o).includes('Levitate'));s.gym=2;assert.ok(!read().teambuilderAbilityOptionsForPokemon(p,o).includes('Levitate'));});

test('legacy Format display defaults do not block safe saves or undo; gameplay edits still reject',()=>{const F=require('../victory-road-format'),s=state(),g={state:s},normalized=structuredClone(s);normalized.lingeringStatuses[0].isCurse=false;normalized.lingeringStatuses[0].phase='action';assert.equal(F.snapshotConflict(g,normalized),'');normalized.gym=1;assert.equal(F.reason(normalized,{format:s.lingeringStatuses[0]}),'');const patch={restrictionOrder:{ids:['f'],before:[],after:s.lingeringStatuses}};assert.equal(require('../victory-road-restriction-order').reason(normalized,patch),'');normalized.lingeringStatuses[0].targetPlayerId='b';assert.ok(F.snapshotConflict(g,normalized));});

'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const reward=require('../victory-road-rewards'),teams=require('../server-team-rules'),{fixture}=require('./pandaemonium-test-fixture');
for(const [slice,move] of [['almost-any-ability','Intimidate']]){
 test(`${slice}: authoritative claim, retry, reload, future slots and correction`,()=>{
  const g=fixture('format',3,slice),id=g.victoryRoad.rolls[0].id,c={command:'claim',playerId:'a',rollId:id,requestId:'claim-format',expectedVersion:g.version,choices:[]};
  assert.equal(reward.execute(g,'b',c,'now').ok,false);
  const result=reward.execute(g,'a',c,'now');assert.equal(result.ok,true,result.reason);const saved=JSON.parse(JSON.stringify(result.game));
  assert.equal(saved.victoryRoad.rolls[0].rewardStatus,'completed');assert.equal(saved.state.lingeringStatuses.length,1);assert.equal(reward.execute(saved,'a',c,'later').duplicate,true);
  const p={id:'one',name:'Pikachu',trainerId:'a',status:'Active',rosterType:'Active'},has=(s,i,owner='a')=>teams.createAccess(s).teambuilderAbilityOptionsForPokemon({...p,trainerId:owner},{pokemonRecord:{...p,trainerId:owner},partySlotIndex:i}).includes(move);
  assert.equal(has(saved.state,0),false);
  const next={...saved.state,gym:2};for(const index of [0,1])assert.equal(has(next,index),true);for(const index of [2,5,undefined,-1])assert.equal(has(next,index),false);assert.equal(has(next,0,'b'),false);assert.equal(has({...next,gym:3},0),false);
  next.pokemonRecords=[p];const build={slots:[{pokemonRecordId:'one',ability:move}]};assert.equal(teams.accessIssues(next,'a',build).some(i=>/Ability/.test(i.message)),false);build.slots=[{}, {}, {pokemonRecordId:'one',slotIndex:0,ability:move}];assert.equal(teams.accessIssues(next,'a',build).some(i=>i.slot===2&&/Ability/.test(i.message)),true,'forged slotIndex cannot confer slot access');
  const forged=structuredClone(saved.state);forged.lingeringStatuses=[];assert.ok(require('../victory-road-training').snapshotConflict(saved,forged));
  const undo=reward.execute(saved,'host',{command:'undo-reward',playerId:'a',rollId:id,requestId:'undo',expectedVersion:saved.version},'later');assert.equal(undo.ok,true,undo.reason);assert.equal(undo.game.state.lingeringStatuses.length,0);
 });
}
for(const [format,move] of [['almost-any-ability','Intimidate']])test(`${format}: actual private Team Lock retains selected Ability and rejects slot three`,()=>{
 const commands=require('../player-team-commands');
 function game(slot){const records=['Gible','Ralts','Pikachu'].map((name,i)=>({id:'p'+i,name,trainerId:'a',status:'Active',rosterType:'Active'})),slots=records.map(p=>({pokemonRecordId:p.id,moves:[],assignedBadgePoints:9}));if(slot===0)[slots[0],slots[2]]=[slots[2],slots[0]];slots[slot].ability=move;return {id:'format-team',version:1,members:[{userId:'host',role:'owner'}],state:{series:'Kanto',gym:2,players:[{id:'a',siteUserId:'a',badgePoints:100,inventory:[]}],pokemonRecords:records,lingeringStatuses:[{id:'format',type:'victory-road-format',format,status:'active',targetPlayerId:'a',series:'Kanto',gym:1}],phaseState:{'Kanto:G2':{currentPhase:'battle',battlePhase:{substep:'teamPreparation'}}},interactionEvents:[],transactions:[],log:[],teambuilder:{activeBuildByPlayerId:{a:'draft'},buildsByPlayerId:{a:[{id:'draft',playerId:'a',series:'Kanto',gym:2,slots}]}}}};}
 const c={command:'submit-team',playerId:'a',buildId:'draft',gymId:'Kanto:G2',requestId:'lock',expectedVersion:1};
 const result=commands.execute(game(0),'a',c,'2026-11-29T12:00:00Z');assert.equal(result.ok,true,result.error);const snapshot=result.game.state.battleTeams['Kanto:G2'].a.lockedSlots[0].setSnapshot;assert.equal(snapshot.ability,move);assert.equal(commands.execute(game(2),'a',c,'2026-11-29T12:00:00Z').ok,false);
});

test('AAA preserves normal Abilities, excludes banned injections, and yields to Ability Seal',()=>{
 const state={series:'Kanto',gym:2,players:[{id:'a'}],pokemonRecords:[],lingeringStatuses:[{id:'aaa',type:'victory-road-format',format:'almost-any-ability',status:'active',targetPlayerId:'a',series:'Kanto',gym:1}]};const p={id:'p',name:'Pikachu',trainerId:'a',status:'Active',rosterType:'Active'};state.pokemonRecords=[p];const options=()=>teams.createAccess(state).teambuilderAbilityOptionsForPokemon(p,{partySlotIndex:0,pokemonRecord:p});assert.ok(options().includes('Static'));assert.ok(options().includes('Intimidate'));for(const name of ['Wonder Guard','Huge Power','Arena Trap'])assert.ok(!options().includes(name));state.lingeringStatuses.push({type:'curse-ability-seal',status:'active',targetPokemonName:'Pikachu',payload:{naturalAbilitiesOnly:true}});assert.ok(!options().includes('Intimidate'));assert.ok(options().includes('Static'));
});
test('AAA crosses Series for exactly the next Gym without permanent development',()=>{
 const g=fixture('format',3,'almost-any-ability');g.state.gym=9;const r=require('../victory-road-format').apply(g,g.victoryRoad.rolls[0],[],'now');require('../series-transition-cleanup').apply(r.state,'Johto','later');r.state.series='Johto';r.state.gym=1;const p={id:'p',name:'Pikachu',trainerId:'a'};const has=()=>teams.createAccess(r.state).teambuilderAbilityOptionsForPokemon(p,{partySlotIndex:0}).includes('Intimidate');assert.equal(has(),true);r.state.gym=2;assert.equal(has(),false);assert.deepEqual(r.state.pokemonRecords,[]);
});

"use strict";
const assert = require("node:assert/strict");
const {test} = require("node:test");
const rules = require("../server-team-rules.js");
const identity = require("../pokemon-identity.js");
const {reveal} = require("../battle-preparation-commands.js");
const now=Date.parse("2026-09-29T12:00:00Z");
function fixture() {
  return {series:"Kanto",gym:1,players:[{id:"a",inventory:[]}],pokemonRecords:[{id:"one",trainerId:"a",name:"Pikachu"}],
    phaseState:{"Kanto:G1":{currentPhase:"battle",battlePhase:{substep:"sabotage"}}},actionServiceSessions:[],lingeringStatuses:[]};
}

test('Ironman uses actual Party positions rather than a forged slot index',()=>{
 const s=fixture();s.pokemonRecords[0].name='Gible';s.pokemonRecords[0].status='Active';s.pokemonRecords[0].rosterType='Active';
 s.series='Johto';s.gym=1;s.lingeringStatuses=[{id:'iron',type:'ironman-contract',sourceType:'victory-road',targetPlayerId:'a',status:'active',series:'Kanto',gym:9}];
 const c=rules.createValidationContext(s,now),slot={slotIndex:0,pokemonRecordId:'one',selectedBattleSpecies:'Garchomp',assignedBadgePoints:0};
 const first=c.teambuilderRequiredBadgePointsForSlot(slot),fourth=c.teambuilderRequiredBadgePointsForSlot({...slot,slotIndex:3});assert.equal(fourth,first+1);
 s.players[0].badgePoints=100;slot.assignedBadgePoints=first;
 assert.deepEqual(rules.formIssues(s,'a',{slots:[slot]},now),[]);
 assert.ok(rules.formIssues(s,'a',{slots:[{},{},{},slot]},now).some(i=>i.slot===3&&/Badge/.test(i.message)));
});

test('Ace Pass authoritative form validation waives Badges only through its second Battle',()=>{
 const state=fixture();state.seriesOrder=['Kanto','Johto'];state.pokemonRecords[0].name='Gible';
 state.pokemonRecords[0].effectBuffs=[{type:'badgeWaiver',sourceName:'Ace Pass',status:'active',series:'Kanto',gym:9,durationGyms:2}];
 state.series='Johto';state.gym=2;state.phaseState={'Johto:G2':{currentPhase:'battle'}};
 const build={slots:[{pokemonRecordId:'one',selectedBattleSpecies:'Garchomp',assignedBadgePoints:0}]};
 assert.deepEqual(rules.formIssues(state,'a',build,now),[]);
 state.phaseState['Johto:G2'].currentPhase='battle-results';
 assert.ok(rules.formIssues(state,'a',build,now).length);
});

test('B4 legacy conflicting item Curses block submission without deleting saved effects',()=>{
 for (const items of [['Toxic Orb','Iron Ball'],['Toxic Orb','Toxic Orb']]) {
  const state=fixture();state.pokemonRecords[0].name='Gible';
  state.lingeringStatuses=items.map((item,i)=>({id:'legacy-'+i,type:item==='Iron Ball'?'curse-iron-ball':'curse-toxic-orb',status:'active',applicationScope:'globalSpecies',targetPokemonName:'Gible',payload:{forcedItem:item}}));
  const before=structuredClone(state.lingeringStatuses),build={slots:[{pokemonRecordId:'one',moves:['Tackle'],ability:'Sand Veil'}]};
  const result=rules.validateTeam(state,'a',build,now);
  assert.equal(result.valid,false);assert.ok(result.issues.some(i=>/Conflicting held-item Curses/.test(i.message)));assert.deepEqual(state.lingeringStatuses,before);
  state.lingeringStatuses[1].excludedRosterInstanceIds=['one'];
  assert.equal(rules.createValidationContext(state,now).teambuilderRuleContextForPokemon(state.pokemonRecords[0]).forcedItemConflict,false,'Protected copy is not in conflict');
 }
});
test('M9.8 Embargoes independently suppress injected access while preserving legal TM teaching and natural Abilities',()=>{
 const state=fixture();state.gym=3;
 const gymKey='Kanto:G3',pokemon=state.pokemonRecords[0],player=state.players[0];
 Object.assign(pokemon,{status:'Active',rosterType:'Active',effectBuffs:[
  {type:'moveGrant',status:'active',sourceName:'Move Tutor Day',mode:'specific-moves',moveNames:['Grass Knot'],pokemonRecordId:pokemon.id},
  {type:'moveGrant',status:'active',sourceName:'Beast Ball',mode:'specific-moves',moveNames:['Fishious Rend'],pokemonRecordId:pokemon.id},
  {type:'abilityGrant',status:'active',abilityName:'Huge Power'}
 ]});
 player.inventory=[{id:'surf',type:'TM',name:'Surf'}];
 const options=()=>{
  const access=rules.createAccess(state,now);
  return {moves:access.legalMoveOptionsForPokemon(pokemon,player).map(row=>row.name),abilities:access.teambuilderAbilityOptionsForPokemon(pokemon)};
 };
 const activate=id=>state.modifierInstances=[{modifierId:id,gymKey,status:'active'}];
 activate('move-embargo');
 assert.ok(['Quick Attack','Grass Knot','Surf'].every(name=>options().moves.includes(name)));
 assert.ok(!options().moves.includes('Fishious Rend'));
 assert.ok(options().abilities.includes('Huge Power'));
 activate('ability-embargo');
 assert.ok(options().moves.includes('Fishious Rend'));
 assert.deepEqual(options().abilities,['Lightning Rod','Static']);
 state.modifierInstances[0].status='expired';state.gym=4;
 assert.ok(options().abilities.includes('Huge Power'));
});

test('M9.6 a Type Rivalry pair must be available on one legal Party per Trainer',()=>{
 const state=fixture();state.gym=3;
 state.players=[{id:'a',badgePoints:20,inventory:[]},{id:'b',badgePoints:20,inventory:[]}];
 const record=(id,trainerId,name)=>({id,trainerId,name,status:'Active',rosterType:'Active'});
 state.pokemonRecords=[record('one','a','Eevee'),record('two','b','Charmander'),record('three','b','Squirtle')];
 const roll=()=>require('../modifier-party-types').parameters(state,'type-rivalry',null,()=>0,{now});
 assert.throws(roll,/No Type Rivalry pair/);
 state.pokemonRecords.push(record('four','a','Eevee'));
 assert.deepEqual(new Set(roll().types),new Set(['Fire','Water']));
 state.pokemonRecords[3].ruleStatus='Banned';
 assert.throws(roll,/No Type Rivalry pair/);
});

test('M9.4 Weather License preserves natural weather access and respects Ability Seal',()=>{
 const state=fixture();state.gym=2;state.players[0].badgePoints=20;
 state.modifierInstances=[{gymKey:'Kanto:G2',modifierId:'weather-license',status:'active',parameters:{weather:'Rain'}}];
 state.pokemonRecords=['Pelipper','Pikachu'].map((name,index)=>({id:'weather-'+index,name,trainerId:'a',status:'Active',rosterType:'Active'}));
 const context=rules.createValidationContext(state,now);
 const build={slots:state.pokemonRecords.map(pokemon=>{
  const slot={pokemonRecordId:pokemon.id,ability:'Drizzle'};
  return {...slot,assignedBadgePoints:context.teambuilderRequiredBadgePointsForSlot(slot)};
 })};
 const locked=rules.buildLockedTeam(state,'a',build,new Date(now).toISOString());
 assert.equal(locked.ok,true,locked.error);
 assert.equal(locked.team.weatherLicensePokemonId,'weather-1');
 state.lingeringStatuses=[{status:'active',type:'curse-ability-seal',targetPokemonName:'Pikachu',payload:{naturalAbilitiesOnly:true}}];
 const sealed=rules.validateTeam(state,'a',build,now);
 assert.ok(sealed.issues.some(issue=>issue.slot===1&&/Weather License/.test(issue.message)));
 assert.equal(sealed.issues.some(issue=>issue.slot===0),false);
});

test('M9.3 uses Fast Track’s personal Natural tier and caps a waived or Badge-boosted slot',()=>{
 const state=fixture();state.gym=3;state.players[0].badgePoints=20;
 state.pokemonRecords=[
  {id:'one',name:'Raichu',trainerId:'a',status:'Active',rosterType:'Active'},
  {id:'two',name:'Raichu',trainerId:'a',status:'Active',rosterType:'Active'},
  {id:'three',name:'Gengar',trainerId:'a',status:'Active',rosterType:'Active',effectBuffs:[{type:'badgeWaiver',status:'active'}]}
 ];
 state.modifierInstances=['restricted-division','tier-showcase','natural-league'].map(modifierId=>({gymKey:'Kanto:G3',modifierId,status:'active'}));
 state.lingeringStatuses=[{type:'victory-road-fast-track',status:'active',targetPlayerId:'a',series:'Kanto',gym:2}];
 const build={slots:state.pokemonRecords.map(row=>({pokemonRecordId:row.id,assignedBadgePoints:5,moves:[]}))};
 const {issues}=rules.validateTeam(state,'a',build,now);
 assert.doesNotMatch(issues.map(row=>row.message).join(' '),/Tier Showcase|Restricted Division/);
 assert.match(issues.find(row=>row.slot===2&&row.message.includes('Natural League')).message,/Safari Elite/);
 const ctx=rules.createValidationContext(state,now);
 assert.equal(ctx.teambuilderSlotTierCap(build.slots[0]),'Safari Elite');
 assert.equal(ctx.teambuilderSlotTierCap(build.slots[2]),'Safari Elite');
 state.modifierInstances.find(row=>row.modifierId==='natural-league').status='expired';
 assert.equal(rules.createValidationContext(state,now).teambuilderSlotTierCap(build.slots[2]),'Master Elite');
});

test('M9.2 No Setup distinguishes direct boosts from damaging moves and checks the selected form’s types',()=>{
 const state=fixture(), context=rules.createValidationContext(state,now);
 const {partyModifierIssues}=require('../team-build-validation');
 const issues=(name,moves,teraType)=>partyModifierIssues(new Set(['no-setup']),[{slot:{moves,teraType},index:0,name}],context.teambuilderMoveData,context);
 for(const move of ['Swords Dance','Belly Drum','Acupressure','Tidy Up','Take Heart','Victory Dance','Howl']){
  assert.match(issues('Pikachu',[move])[0]?.message||'',/No Setup/,move);
 }
 assert.deepEqual(issues('Pikachu',['Power-Up Punch','Ancient Power','Coaching','Tailwind']),[]);
 assert.deepEqual(issues('Gastly',['Curse']),[]);
 assert.equal(issues('Gastly',['Curse'],'Electric').length,1);
 assert.equal(issues('Pikachu',['Curse']).length,1);
 assert.deepEqual(issues('Pikachu',['Flower Shield','Rototiller']),[]);
 assert.equal(issues('Bulbasaur',['Flower Shield','Rototiller']).length,2);
});

test('M9.2 ability names are compared canonically and Tier Diversity counts selected species over slot caps',()=>{
 const state=fixture();state.gym=3;state.players[0].badgePoints=20;
 const row=(id,name)=>({id,trainerId:'a',name,status:'Active',rosterType:'Active'});
 state.pokemonRecords=[row('one','Pikachu'),row('two','Pikachu'),row('three','Eevee')];
 state.modifierInstances=['ability-clause','tier-diversity'].map(modifierId=>({gymKey:'Kanto:G3',modifierId,status:'active'}));
 const build={slots:[
  {pokemonRecordId:'one',selectedBattleSpecies:'Pikachu',ability:'Static',assignedBadgePoints:5},
  {pokemonRecordId:'two',selectedBattleSpecies:'Pikachu',ability:'static',assignedBadgePoints:4},
  {pokemonRecordId:'three',selectedBattleSpecies:'Eevee',ability:'',assignedBadgePoints:3}
 ]};
 const messages=()=>rules.validateTeam(state,'a',build,now).issues.map(issue=>issue.message).join(' ');
 assert.match(messages(),/Ability Clause allows only one/);
 assert.match(messages(),/Choose an Ability for Eevee/);
 assert.match(messages(),/This Party has 2/);
 Object.assign(build.slots[1],{selectedBattleSpecies:'Raichu',ability:'Lightning Rod'});
 build.slots[2].ability='Run Away';
 assert.doesNotMatch(messages(),/Ability Clause|Tier Diversity/);
});

test("M9.1 effective Item Clause counts forced equipment and Technical Battle permits exactly 90 and fixed damage", () => {
 const state=fixture();
 state.gym=2;state.players[0].badgePoints=20;
 state.pokemonRecords=[
   {id:'pikachu',trainerId:'a',name:'Pikachu',status:'Active',rosterType:'Active'},
   {id:'eevee',trainerId:'a',name:'Eevee',status:'Active',rosterType:'Active'}
 ];
 state.modifierInstances=['all-out-offense','technical-battle','item-clause'].map(modifierId=>({gymKey:'Kanto:G2',modifierId,status:'active'}));
 state.lingeringStatuses=state.pokemonRecords.map(row=>({id:'orb-'+row.id,type:'curse-toxic-orb',status:'active',
   applicationScope:'globalSpecies',targetPokemonName:row.name,payload:{forcedItem:'Toxic Orb'}}));
 const build={slots:[
   {pokemonRecordId:'pikachu',moves:['Thunderbolt','Quick Attack'],item:'Leftovers',assignedBadgePoints:1},
   {pokemonRecordId:'eevee',moves:['Tackle','Quick Attack'],item:'Choice Scarf',assignedBadgePoints:1}
 ]};
 const before=structuredClone(build);
 const result=rules.validateTeam(state,'a',build,now);
 assert.ok(result.issues.some(issue=>issue.slot===1 && /Item Clause.*Toxic Orb/.test(issue.message)));
 assert.equal(result.issues.some(issue=>/Technical Battle|All-Out Offense/.test(issue.message)),false);
 assert.deepEqual(build,before);
 const context=rules.createValidationContext(state,now);
 const sets=[{slot:{moves:['Thunderbolt','Seismic Toss']},index:0,name:'Pikachu'}];
 assert.deepEqual(require('../team-build-validation').partyModifierIssues(new Set(['technical-battle','all-out-offense']),sets,context.teambuilderMoveData),[]);
});

test("M9.1 a Late Registration pool needs a legal final six and may include an extra ineligible set",()=>{
 const state=fixture(),format=require('../format-team-commands');
 state.gym=2;state.phaseState={'Kanto:G2':{currentPhase:'battle',battlePhase:{substep:'teamPreparation'}}};
 state.players[0].badgePoints=20;
 state.lingeringStatuses=[{id:'late',type:'victory-road-format',format:'late-registration',status:'active',series:'Kanto',gym:1,targetPlayerId:'a'}];
 state.modifierInstances=[{gymKey:'Kanto:G2',modifierId:'all-out-offense',status:'active'}];
 state.pokemonRecords=Array.from({length:7},(_,index)=>({id:'eevee-'+index,name:'Eevee',trainerId:'a',status:'Active',rosterType:'Active'}));
 const build={id:'preview',slots:state.pokemonRecords.map((row,index)=>({pokemonRecordId:row.id,moves:index<6?['Tackle','Quick Attack']:['Tackle']}))};
 const locked=rules.buildLockedTeam(state,'a',build,new Date(now).toISOString());
 assert.equal(locked.ok,true,locked.error);
 assert.equal(format.latePoolLegal(state,'a',locked.team,new Date(now).toISOString()),true);
 locked.team.lockedSlots[5].setSnapshot.moves=['Quick Attack'];
 assert.equal(format.latePoolLegal(state,'a',locked.team,new Date(now).toISOString()),false);
});

test("server permission adapter uses saved inventory and recognizes real catalog Tera types", () => {
  const state=fixture(), build={slots:[{pokemonRecordId:"one",slotIndex:0,teraType:"Fire"}]};
  assert.equal(rules.permissionIssues(state,"a",build,now).length,1);
  state.players[0].inventory.push({type:"ITEM",name:"Fire Tera Type"});
  assert.deepEqual(rules.permissionIssues(state,"a",build,now),[]);
  build.slots[0].teraType="Invented";
  assert.equal(rules.permissionIssues(state,"a",build,now).length,1);
});
test("natural Tera types are free for both types, follow the battle form and reject off-type choices", () => {
  const state=fixture(),player=state.players[0],pokemon=state.pokemonRecords[0],slot={pokemonRecordId:"one",slotIndex:0};
  const build={slots:[slot]},runtime=rules.createPermissions(state,now);
  for(const [species,types] of [["Weavile",["Dark","Ice"]],["Landorus",["Flying","Ground"]],["Landorus-Therian",["Flying","Ground"]]]){
    pokemon.name=species;
    assert.deepEqual([...runtime.teambuilderAvailableTeraTypes(player,slot,build)].sort(),types.sort(),species);
    for(const type of types){
      slot.teraType=type;
      assert.equal(runtime.teambuilderSlotTeraAccess(player,slot,build).status,"natural");
      assert.deepEqual(rules.permissionIssues(state,"a",build,now),[]);
    }
    slot.teraType="Fire";
    assert.equal(rules.permissionIssues(state,"a",build,now).length,1);
  }
  pokemon.name="Eevee";
  slot.selectedBattleSpecies="Vaporeon";
  slot.teraType="Water";
  assert.deepEqual(runtime.teambuilderAvailableTeraTypes(player,slot,build),["Water"]);
  assert.deepEqual(rules.permissionIssues(state,"a",build,now),[]);
  delete slot.selectedBattleSpecies;
  assert.deepEqual(runtime.teambuilderAvailableTeraTypes(player,slot,build),["Normal"]);
  assert.equal(rules.permissionIssues(state,"a",build,now).length,1);
  assert.deepEqual(player.inventory,[]);
});
test("a natural Tera type survives Team Lock, reload and retry without an inventory grant",()=>{
  const game=require("./class-elemental-fixture")("Sage",1);
  const slot=game.state.teambuilder.buildsByPlayerId.a[0].slots[0];
  Object.assign(slot,{teraType:"Fire",ability:"Blaze",moves:["Scratch"]});
  const command={command:"submit-team",playerId:"a",buildId:"draft",gymId:"Kanto:G3",requestId:"natural-tera",expectedVersion:game.version};
  const teams=require("../player-team-commands"),result=teams.execute(game,"alice",command,new Date(now).toISOString());
  assert.ok(result.ok,result.error);
  const saved=JSON.parse(JSON.stringify(result.game));
  assert.equal(saved.state.battleTeams["Kanto:G3"].a.lockedSlots[0].setSnapshot.teraType,"Fire");
  assert.deepEqual(saved.state.players[0].inventory,[]);
  assert.ok(teams.execute(saved,"alice",command,new Date(now).toISOString()).duplicate);
});
test("server uses real Ranger catalog choices and rejects permits after Battle payout", () => {
  const state=fixture();
  state.actionServiceSessions=[{locationId:"ranger-base",playerId:"a",series:"Kanto",gym:1,permits:[{mechanic:"mega",status:"active"}]}];
  const offered=rules.createPermissions(state,now).rangerPermitItemOptions(state.players[0]);
  assert.ok(offered.length>1);
  const build={slots:[{pokemonRecordId:"one",slotIndex:0,item:offered[0].name,itemInventoryItemId:offered[0].id}]};
  assert.deepEqual(rules.permissionIssues(state,"a",build,now),[]);
  state.gymResults=[{series:"Kanto",gym:1}];
  assert.equal(rules.permissionIssues(state,"a",build,now).length,1);
});
test("server Tera Crown access obeys Haze and absolute expiry through real effect context", () => {
  const state=fixture(), build={slots:[{pokemonRecordId:"one",slotIndex:0,teraType:"Fire"}]};
  state.pokemonRecords[0].effectBuffs=[{type:"teraCrown",expiresAt:"2026-09-29T12:00:01Z"}];
  assert.deepEqual(rules.permissionIssues(state,"a",build,now),[]);
  assert.equal(rules.permissionIssues(state,"a",build,now+2000).length,1);
  state.lingeringStatuses=[{status:"active",type:"curse-haze",isOngoingEffect:true,targetPokemonName:"Pikachu",targetPokemonNameKey:identity.pokemonRuleKey("Pikachu"),payload:{negateBuffs:true}}];
  assert.equal(rules.permissionIssues(state,"a",build,now).length,1);
  state.lingeringStatuses.push({status:"active",type:"cold-wave-suppression",series:"Kanto",gym:1});
  assert.equal(rules.permissionIssues(state,"a",build,now).length,1);
});
test("failed server reveal does not disclose the private permission choice to the host", () => {
  const state=fixture();
  state.battleTeams={"Kanto:G1":{a:{locked:true,lockedSlots:[{pokemonRecordId:"one",setSnapshot:{teraType:"PRIVATE_TYPE_SENTINEL",item:"PRIVATE_ITEM_SENTINEL"}}]}}};
  const game={state,version:1,members:[{userId:"host",role:"owner"}]};
  const original=structuredClone(game);
  const result=reveal(game,{userId:"host"},{command:"reveal-preview",gymId:"Kanto:G1",expectedVersion:1,requestId:"invalid-permissions"},new Date(now).toISOString());
  assert.equal(result.status,409);
  assert.doesNotMatch(JSON.stringify(result),/PRIVATE|SENTINEL/);
  assert.deepEqual(game,original);
});
test("shared species identity retains aliases used by server effect targeting", () => {
  assert.equal(identity.getPokemonIndexKey("Nidoran♀"),"nidoran-f");
  assert.equal(identity.getPokemonIndexKey("Mr. Mime"),"mr-mime");
  assert.equal(identity.teambuilderDataKey("Galarian Ponyta"),"galar-ponyta");
  assert.equal(identity.getPokemonIndexKey("Darmanitan-Galar-Zen"),"darmanitan-galar-standard");
});

test("server derives form reachability and Badge costs instead of trusting stored caps", () => {
  const state=fixture();
  state.pokemonRecords[0].name="Gible";
  state.players[0].badgePoints=1;
  const slot={pokemonRecordId:"one",selectedBattleSpecies:"Gabite",assignedBadgePoints:1,effectiveTierCap:"LC"};
  assert.deepEqual(rules.formIssues(state,"a",{slots:[slot]},now),[]);
  slot.selectedBattleSpecies="Garchomp";
  slot.effectiveTierCap="Master Elite";
  assert.ok(rules.formIssues(state,"a",{slots:[slot]},now).length);
  slot.assignedBadgePoints=8;
  assert.ok(rules.formIssues(state,"a",{slots:[slot]},now).length,"cannot spend unowned Badges");
  state.players[0].badgePoints=8;
  assert.deepEqual(rules.formIssues(state,"a",{slots:[slot]},now),[]);
  slot.selectedBattleSpecies="Vaporeon";
  assert.ok(rules.formIssues(state,"a",{slots:[slot]},now).length,"unrelated species cannot be selected");
});

test("server honors Series branch locks, saved tier overrides and active Badge reductions", () => {
  const state=fixture(), pokemon=state.pokemonRecords[0];
  pokemon.name="Eevee";
  Object.assign(pokemon,{seriesStartSpecies:"Eevee",seriesEvolutionLockSpeciesId:"134",seriesEvolutionLockSpeciesName:"Vaporeon",seriesEvolutionLockSeriesId:"Kanto"});
  state.players[0].badgePoints=4;
  const slot={pokemonRecordId:"one",selectedBattleSpecies:"Jolteon",assignedBadgePoints:4};
  assert.ok(rules.formIssues(state,"a",{slots:[slot]},now).length);
  slot.selectedBattleSpecies="Vaporeon";
  assert.deepEqual(rules.formIssues(state,"a",{slots:[slot]},now),[]);
  state.pokemonTierOverrides={vaporeon:{balanceTier:"master-elite"}};
  assert.ok(rules.formIssues(state,"a",{slots:[slot]},now).length);
  delete state.pokemonTierOverrides;
  slot.assignedBadgePoints=3;
  pokemon.effectBuffs=[{type:"badgeReduction",amount:1,expiresAt:"2026-09-29T12:00:01Z"}];
  assert.deepEqual(rules.formIssues(state,"a",{slots:[slot]},now),[]);
  assert.ok(rules.formIssues(state,"a",{slots:[slot]},now+2000).length);
  state.lingeringStatuses=[{status:"active",type:"curse-haze",isOngoingEffect:true,targetPokemonName:"Eevee",payload:{negateBuffs:true}}];
  assert.deepEqual(rules.formIssues(state,"a",{slots:[slot]},now),[]);
});

test("invalid private form blocks Preview without disclosing it or changing the game", () => {
  const state=fixture();
  state.pokemonRecords[0].name="Gible";
  state.battleTeams={"Kanto:G1":{a:{locked:true,lockedSlots:[{pokemonRecordId:"one",selectedBattleSpecies:"PRIVATE_FORM_SENTINEL",effectiveTierCap:"Master Elite"}]}}};
  const game={state,version:1,members:[{userId:"host",role:"owner"}]}, before=structuredClone(game);
  const result=reveal(game,{userId:"host"},{command:"reveal-preview",gymId:"Kanto:G1",expectedVersion:1,requestId:"bad-form"},new Date(now).toISOString());
  assert.equal(result.status,409);
  assert.doesNotMatch(JSON.stringify(result),/PRIVATE_FORM_SENTINEL/);
  assert.deepEqual(game,before);
});

test("Splash is a natural Magikarp move, without a TM or a grant",()=>{
  const s=fixture(),fish=s.pokemonRecords[0];
  fish.name='Magikarp';
  const access=rules.createAccess(s,now);
  const options=p=>access.legalMoveOptionsForPokemon(p,s.players[0],{pokemonRecord:p}).filter(m=>m.name==='Splash');
  assert.deepEqual(options(fish).map(m=>m.source),['level-up']);
  assert.deepEqual(options({...fish,name:'Bulbasaur'}),[]);
  assert.equal(require('../pokemon-build-data').pokemon.magikarp.levelUpMoveDetails.find(m=>m.moveId===150).level,1);
});

test("production access uses real learnsets, compatible owned TMs and exact-instance Research grants", () => {
  const state=fixture(), pokemon=state.pokemonRecords[0], player=state.players[0];
  const runtime=rules.createAccess(state,now);
  const natural=runtime.legalMoveOptionsForPokemon(pokemon,player).map(move=>move.name);
  assert.ok(natural.includes("Thunder Shock"));
  const tm=runtime.tmMoveOptionsForPokemon(pokemon,player).find(move=>!move.assignable && !natural.includes(move.name));
  assert.ok(tm);
  const slot={pokemonRecordId:"one",moves:[tm.name]};
  assert.ok(rules.accessIssues(state,"a",{slots:[slot]},now).length);
  player.inventory.push({id:"owned-tm",type:"TM",name:tm.name});
  assert.deepEqual(rules.accessIssues(state,"a",{slots:[slot]},now),[]);
  slot.moves=["Flamethrower"];
  pokemon.effectBuffs=[{id:"research",type:"moveGrant",moveNames:["Flamethrower"],pokemonRecordId:"one",sourceType:"location"}];
  assert.deepEqual(rules.accessIssues(state,"a",{slots:[slot]},now),[]);
  state.pokemonRecords.push({id:"two",trainerId:"a",name:"Pikachu"});
  assert.ok(rules.accessIssues(state,"a",{slots:[{...slot,pokemonRecordId:"two"}]},now).length);
  state.lingeringStatuses=[{status:"active",type:"curse-haze",isOngoingEffect:true,targetPokemonName:"Pikachu",payload:{negateBuffs:true}}];
  assert.ok(rules.accessIssues(state,"a",{slots:[slot]},now).length);
});

test("production access honors grant expiry, exclusions, Ability Seal and authoritative Ability rejection", () => {
  const state=fixture(), pokemon=state.pokemonRecords[0], player=state.players[0];
  player.moveAccessGrants=[{id:"temporary",mode:"all-moves",expiresAt:"2026-09-29T12:00:01Z"}];
  let slot={pokemonRecordId:"one",moves:["Flamethrower"],ability:"Levitate"};
  assert.deepEqual(rules.accessIssues(state,"a",{slots:[slot]},now).map(issue=>issue.severity),["error"]);
  assert.ok(rules.accessIssues(state,"a",{slots:[slot]},now+2000).some(issue=>issue.severity==="error"));
  slot.moves=["Helping Hand"];
  assert.ok(rules.accessIssues(state,"a",{slots:[slot]},now).some(issue=>issue.severity==="error"));
  slot.moves=["Thunder Shock"];
  pokemon.effectBuffs=[{type:"abilityGrant",abilityName:"Levitate"}];
  assert.deepEqual(rules.accessIssues(state,"a",{slots:[slot]},now),[]);
  state.lingeringStatuses=[{status:"active",type:"curse-ability-seal",targetPokemonName:"Pikachu",payload:{naturalAbilitiesOnly:true}}];
  assert.ok(rules.accessIssues(state,"a",{slots:[slot]},now).some(issue=>issue.severity==="error"));
  slot.ability="Static";
  assert.deepEqual(rules.accessIssues(state,"a",{slots:[slot]},now),[]);
  state.lingeringStatuses[0].payload={moveName:"Thunder Shock"};
  assert.ok(rules.accessIssues(state,"a",{slots:[slot]},now).some(issue=>issue.severity==="error"));
  state.lingeringStatuses[0].payload={targetItemOrMoveName:"Thunder Shock"};
  assert.ok(rules.accessIssues(state,"a",{slots:[slot]},now).some(issue=>issue.severity==="error"));
  state.lingeringStatuses[0].payload={maxMoves:1};
  slot.moves=["Thunder Shock","Growl"];
  assert.ok(rules.accessIssues(state,"a",{slots:[slot]},now).some(issue=>issue.severity==="error"));
});

test("production access uses the chosen evolution learnset and current rental records", () => {
  const state=fixture();
  state.pokemonRecords[0].name="Gible";
  const player=state.players[0],runtime=rules.createAccess(state,now);
  const current=new Set(runtime.legalMoveOptionsForPokemon("Gible",player).map(move=>move.name));
  const evolved=runtime.legalMoveOptionsForPokemon("Garchomp",player).find(move=>!current.has(move.name));
  assert.ok(evolved);
  const slot={pokemonRecordId:"one",selectedBattleSpecies:"Garchomp",moves:[evolved.name]};
  assert.deepEqual(rules.accessIssues(state,"a",{slots:[slot]},now),[]);
  delete slot.selectedBattleSpecies;
  assert.ok(rules.accessIssues(state,"a",{slots:[slot]},now).length);
  state.actionServiceSessions=[{locationId:"ranger-base",series:"Kanto",gym:1,rental:{pokemon:{id:"rental",trainerId:"a",name:"Pikachu"}}}];
  slot.pokemonRecordId="rental";slot.moves=["Thunder Shock"];
  assert.deepEqual(rules.accessIssues(state,"a",{slots:[slot]},now),[]);
  state.actionServiceSessions[0].gym=2;
  assert.ok(rules.accessIssues(state,"a",{slots:[slot]},now).length);
});

test("invalid move blocks server reveal without exposing it or mutating the game", () => {
  const state=fixture();state.pokemonRecords[0].name="Gible";
  state.battleTeams={"Kanto:G1":{a:{locked:true,lockedSlots:[{pokemonRecordId:"one",setSnapshot:{moves:["PRIVATE_MOVE_SENTINEL"]}}]}}};
  const game={state,version:1,members:[{userId:"host",role:"owner"}]},before=structuredClone(game);
  const result=reveal(game,{userId:"host"},{command:"reveal-preview",gymId:"Kanto:G1",expectedVersion:1,requestId:"bad-move"},new Date(now).toISOString());
  assert.equal(result.status,409);
  assert.doesNotMatch(JSON.stringify(result),/PRIVATE_MOVE_SENTINEL/);
  assert.deepEqual(game,before);
});

test("M8.2 Total Amnesty lifts the Ban List for actual Party lock while preserving Restricts and Ban records", () => {
  const state=fixture();
  state.gym=3;
  state.phaseState['Kanto:G3']={currentPhase:'battle',battlePhase:{substep:'teamPreparation'}};
  state.pokemonRecords[0].name='Gible';
  const build={id:'build',slots:[{pokemonRecordId:'one',selectedBattleSpecies:'Gible',moves:['Tackle']}]};
  const lock=()=>rules.buildLockedTeam(state,'a',build,new Date(now).toISOString());
  state.globalPokemonRules={gible:{status:'Banned'}};
  state.lingeringStatuses=[{id:'banned',status:'active',type:'ban',targetPokemonName:'Gible',series:'Kanto',gym:2}];
  const bans=structuredClone({legacy:state.globalPokemonRules,structured:state.lingeringStatuses});
  assert.equal(lock().ok,false);
  state.modifierInstances=[{id:'amnesty',gymKey:'Kanto:G3',modifierId:'total-amnesty',status:'active'}];
  const allowed=lock();assert.equal(allowed.ok,true,allowed.error);
  state.lingeringStatuses.push({id:'restrict',status:'active',type:'restrict',targetPokemonName:'Gible',series:'Kanto',gym:3,durationGyms:2});
  assert.match(lock().error,/restricted/i);state.lingeringStatuses.pop();
  assert.deepEqual({legacy:state.globalPokemonRules,structured:state.lingeringStatuses},bans);
  state.modifierInstances[0].status='expired';
  assert.match(lock().error,/banned/i);
});
test("M8.2 Roster Audit requires an exact marked record in the locked Party", () => {
  const state=fixture();state.gym=3;
  state.phaseState['Kanto:G3']={currentPhase:'battle',battlePhase:{substep:'teamPreparation'}};
  state.pokemonRecords=[
    {id:'marked',trainerId:'a',name:'Gible',status:'Active'},
    {id:'copy',trainerId:'a',name:'Gible',status:'Active'}
  ];
  state.modifierInstances=[{id:'audit',gymKey:'Kanto:G3',modifierId:'roster-audit',status:'active',
    parameters:{markedByPlayerId:{a:['marked']}}}];
  const lock=id=>rules.buildLockedTeam(state,'a',{id:'party',slots:[{pokemonRecordId:id,moves:['Tackle']}]},new Date(now).toISOString());
  assert.match(lock('copy').error,/Roster Audit.*Gible/);
  const result=lock('marked');assert.equal(result.ok,true,result.error);
  state.modifierInstances[0].status='expired';assert.equal(lock('copy').ok,true);
});
test("complete adapter enforces legacy and structured restrictions with expiry and immunity", () => {
  const state=fixture();state.pokemonRecords[0].name="Gible";
  const build={gym:9,slots:[{pokemonRecordId:"one",moves:["Tackle"]}]};
  const context=rules.createValidationContext(state,now);
  assert.equal(require("../team-build-validation.js").requiredProviders.every(name=>typeof context[name]==="function"),true);
  assert.equal(rules.validateTeam(state,"a",build,now).valid,true);
  state.globalPokemonRules={gible:{status:"Restricted",lastSeries:"Kanto",lastGym:1,durationGyms:1}};
  assert.equal(rules.validateTeam(state,"a",build,now).valid,false);
  state.gym=2;
  assert.equal(rules.validateTeam(state,"a",build,now).valid,true);
  state.lingeringStatuses=[{id:"restriction",status:"active",type:"restrict",targetPokemonName:"Gible",payload:{}}];
  assert.equal(rules.validateTeam(state,"a",build,now).valid,false);
  state.pokemonRecords[0].buffs=["Restrict Immune"];
  assert.equal(rules.validateTeam(state,"a",build,now).valid,true);
  state.lingeringStatuses[0].type="ban";
  assert.equal(rules.validateTeam(state,"a",build,now).valid,false);
  state.lingeringStatuses=[];state.globalPokemonRules={};state.gym=1;
  build.slots[0].selectedBattleSpecies="Gabite";
  assert.equal(rules.validateTeam(state,"a",build,now).valid,false,"draft Gym cannot bypass current Badge requirement");
});

test("complete adapter requires trapped members and respects Reserve capacity without mutating state", () => {
  const state=fixture();
  state.pokemonRecords=Array.from({length:8},(_,i)=>({id:`p${i}`,trainerId:"a",name:"Gible"}));
  const trap={id:"trap",status:"active",type:"arena-trap",applicationScope:require('../token-control-effects').APPLICATION_SCOPES.ROSTER_INSTANCE,targetPlayerId:"a",targetPokemonId:"p1",payload:{mustBeBrought:true,forcedTeamMember:true}};
  state.lingeringStatuses=[trap];
  const build={slots:[{pokemonRecordId:"p0",moves:["Tackle"]}]};
  assert.ok(rules.validateTeam(state,"a",build,now).issues.some(issue=>issue.severity==='error'&&/Gible.*must be brought/.test(issue.message)));
  build.slots.push({pokemonRecordId:"p1",moves:["Tackle"]});
  assert.equal(rules.validateTeam(state,"a",build,now).valid,true);
  trap.payload.customization={required:true,status:"pending",choiceOwnerPlayerId:"a"};
  assert.equal(rules.validateTeam(state,"a",build,now).valid,false);
  delete trap.payload.customization;
  build.slots=state.pokemonRecords.slice(0,7).map(pokemon=>({pokemonRecordId:pokemon.id}));
  assert.equal(rules.validateTeam(state,"a",build,now).valid,false);
  state.actionServiceSessions=[{locationId:"ranger-base",playerId:"a",series:"Kanto",gym:1,reserveRegistration:{purchasedAt:"now"}}];
  const before=structuredClone(state);
  assert.equal(rules.validateTeam(state,"a",build,now).valid,true);
  assert.deepEqual(state,before);
  state.actionServiceSessions[0].gym=2;
  assert.equal(rules.validateTeam(state,"a",build,now).valid,false);
});

test("complete adapter applies forced Item overrides and rejects blocked Items", () => {
  const state=fixture();state.pokemonRecords[0].name="Gible";
  const build={slots:[{pokemonRecordId:"one",item:"Leftovers"}]};
  state.lingeringStatuses=[{id:"knock",status:"active",type:"curse-knock-off",targetPokemonName:"Gible",payload:{targetItemOrMoveName:"Leftovers"}}];
  assert.equal(rules.validateTeam(state,"a",build,now).valid,false);
  state.lingeringStatuses[0].payload={forcedItem:"Iron Ball"};
  const before=structuredClone(build);
  assert.equal(rules.createValidationContext(state,now).teambuilderEffectiveSlot(build.slots[0],state.pokemonRecords[0]).item,"Iron Ball");
  assert.equal(rules.validateTeam(state,"a",build,now).valid,true);
  assert.deepEqual(build,before);
});

test('M9.13 leaves drain moves, zero inherent priority and partial defenses available',()=>{
 const {moveRestriction}=require('../team-build-validation'),data=Object.values(require('../pokemon-build-data').moves);
 const check=(id,name)=>{const move=data.find(row=>row.name===name);assert.ok(move,name);return moveRestriction(new Set([id]),move,name);};
 for(const name of ['Drain Punch','Giga Drain','Pain Split','Heal Bell','Leech Seed','Purify'])assert.equal(check('no-recovery',name),'');
 for(const name of ['Recover','Life Dew','Rest','Aqua Ring','Ingrain'])assert.equal(check('no-recovery',name),'No Recovery');
 for(const name of ['Calm Mind','Tackle'])assert.equal(check('priority-ban',name),'');
 for(const name of ['Endure','Reflect','Wide Guard','Quick Guard','Crafty Shield','Substitute'])assert.equal(check('protect-embargo',name),'');
 for(const name of ['Detect','Spiky Shield','Burning Bulwark','Mat Block'])assert.equal(check('protect-embargo',name),'Protect Embargo');
});

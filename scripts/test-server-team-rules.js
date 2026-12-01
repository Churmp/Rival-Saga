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
test("server permission adapter uses saved inventory and recognizes real catalog Tera types", () => {
  const state=fixture(), build={slots:[{pokemonRecordId:"one",slotIndex:0,teraType:"Fire"}]};
  assert.equal(rules.permissionIssues(state,"a",build,now).length,1);
  state.players[0].inventory.push({type:"ITEM",name:"Fire Tera Type"});
  assert.deepEqual(rules.permissionIssues(state,"a",build,now),[]);
  build.slots[0].teraType="Invented";
  assert.equal(rules.permissionIssues(state,"a",build,now).length,1);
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

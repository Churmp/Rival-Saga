'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fixture=require('./paralysis-bounty-fixture'),ability=require('../class-fully-paralyzed');
const team=require('../server-team-rules'),runtime=require('../token-inventory-runtime');
function setup(){
  const g=fixture(),s=g.state,player=s.players[1],pokemon=s.pokemonRecords.find(p=>p.id==='rival');
  pokemon.name='Pikachu';
  const machine=team.createAccess(s).tmMoveOptionsForPokemon(pokemon,player).find(m=>!m.assignable).name;
  player.inventory=['tm','item','token'].flatMap(kind=>['first','second'].map(copy=>({
    id:kind+copy,type:kind.toUpperCase(),name:{tm:machine,item:'Leftovers',token:'Immunity'}[kind]
  })));
  const choice={pokemon:pokemon.id,item:'itemfirst',tm:'tmfirst',token:'tokenfirst'};
  const plan=ability.selection(g,'a','b',choice);
  const statuses=ability.resourceStatuses(plan,'application',['item','token','tm']);
  return {g,s,player,pokemon,choice,machine,statuses};
}
test('Fully Paralyzed validates one exact owned record per available category, including shortfalls',()=>{
  const {g,player,choice}=setup();
  for(const input of [{...choice,pokemon:'bug'},{...choice,token:'Immunity'},{...choice,item:'tmfirst'},{...choice,tm:null}]){
    assert.throws(()=>ability.selection(g,'a','b',input));
  }
  player.inventory=player.inventory.filter(i=>i.type!=='TM');delete choice.tm;
  const plan=ability.selection(g,'a','b',choice);assert.deepEqual(plan.selected,choice);
  assert.deepEqual(ability.resourceStatuses(plan,'app',['item']).map(e=>e.payload.resourceId),['itemfirst']);
  assert.throws(()=>ability.selection(g,'b','a',choice));
});

test('Inventory settlement skips missing copies and keeps unrelated later statuses on undo',()=>{
  const {g,s,player,choice}=setup(),plan=ability.selection(g,'a','b',choice);
  player.inventory=player.inventory.filter(row=>row.id!==choice.tm);
  const before=structuredClone(s),r=ability.resolveInventory(s,plan,'source');
  assert.deepEqual(s,before);
  assert.deepEqual(r.patch.statuses.map(c=>c.after.payload.kind),['item','token']);
  const saved=JSON.parse(JSON.stringify(r));saved.state.lingeringStatuses.push({id:'later'});
  assert.throws(()=>ability.resolveInventory(saved.state,plan,'source'),/already resolved/);
  assert.deepEqual(ability.undoInventory(saved.state,saved.patch),{...before,lingeringStatuses:[{id:'later'}]});
  saved.state.lingeringStatuses[0].status='expired';
  assert.throws(()=>ability.undoInventory(saved.state,saved.patch),/Undo later/);
});

test('Guardian Angel or one player Presence protects the inventory portion and correction restores exactly the spent defense',()=>{
  for(const protect of ['guardian','presence','pass']){
    const {g,s,choice}=setup(),plan=ability.selection(g,'a','b',choice);
    Object.assign(require('./double-major-test-fixture')(s,'b','Ace Trainer'),{presence:1,presenceGymKey:'Kanto:G3'});
    const guardian=require('../guardian-angel');
    s.lingeringStatuses.push(guardian.apply({...s,gym:2},{id:'angel',playerId:'b'},'award').effect);
    const before=structuredClone(s),pending=ability.resolveInventory(s,plan,'source');
    assert.equal(pending.kind,'guardian');assert.deepEqual(s,before);
    const choices={guardian:{b:protect==='guardian'?['b']:[]}};
    if(protect!=='guardian'){
      const offer=ability.resolveInventory(s,plan,'source',choices);
      assert.equal(offer.kind,'presence');assert.deepEqual(s,before);
      choices.presence={b:{target:offer.pending,protect:protect==='presence'}};
    }
    const result=ability.resolveInventory(s,plan,'source',choices);
    assert.deepEqual(s,before);assert.equal(result.state.lingeringStatuses.filter(r=>r.type==='fully-paralyzed-resource').length,protect==='pass'?3:0);
    assert.equal(guardian.available(result.state,'b').length,protect==='guardian'?0:1);
    assert.equal(result.state.doubleMajor.byPlayerId.b.presence,protect==='presence'?0:1);
    const saved=JSON.parse(JSON.stringify(result));
    assert.deepEqual(ability.undoInventory(saved.state,saved.patch),JSON.parse(JSON.stringify(before)));
  }
});
test('Shared server team and Token readers disable selected copies next Gym and restore access afterward',()=>{
  const {s,player,pokemon,machine,statuses}=setup(),inventory=structuredClone(player.inventory);
  const tm=()=>team.createAccess(s).tmMoveOptionsForPokemon(pokemon,player).find(m=>m.name===machine);
  const items=()=>team.createPermissions(s).legalHeldItemOptionsForPlayer(player).filter(i=>i.name==='Leftovers');
  const usable=id=>runtime.itemAvailability(player.inventory.find(i=>i.id===id),{state:s,playerId:'b'}).ok;
  s.lingeringStatuses.push(...statuses);
  assert.equal(tm().inventoryRecordId,'tmfirst');assert.equal(usable('tokenfirst'),true);
  s.gym=4;
  assert.equal(tm().inventoryRecordId,'tmsecond');assert.deepEqual(items().map(i=>i.id),['itemsecond']);
  const held=id=>require('../team-build-validation').heldItemAccess([{slot:{item:'Leftovers',itemInventoryItemId:id},index:0}],items(),s,null,player).issues;
  assert.equal(held('itemfirst')[0].severity,'error');assert.deepEqual(held('itemsecond'),[]);
  assert.equal(usable('tokenfirst'),false);assert.equal(usable('tokensecond'),true);
  assert.deepEqual(player.inventory,inventory);
  assert.ok(ability.snapshotConflict(s,{...s,lingeringStatuses:[]}));
  player.inventory=player.inventory.filter(i=>i.id!=='tmsecond');
  assert.equal(tm().assignable,false);
  pokemon.effectBuffs=[{id:'injection',type:'moveGrant',mode:'specific-moves',moveNames:[machine],pokemonRecordId:pokemon.id,duration:'permanent',status:'active'}];
  assert.ok(team.createAccess(s).legalMoveOptionsForPokemon(pokemon,player).some(m=>m.name===machine&&m.assignable!==false));
  const natural=team.createAccess(s).levelUpMoveOptionsForPokemon(pokemon)[0].name;
  player.inventory.find(i=>i.id==='tmfirst').name=natural;
  assert.ok(team.createAccess(s).legalMoveOptionsForPokemon(pokemon,player).some(m=>m.name===natural&&m.assignable!==false));
  s.gym=5;assert.equal(items().length,2);assert.equal(usable('tokenfirst'),true);
});

test('The Route command rejects a disabled Quick Ball before its release cost, and accepts a second copy',()=>{
  const g=require('./route-encounter-test-fixture').fixture(),actor=g.state.players.find(p=>p.id==='a');
  actor.inventory.push({...actor.inventory.find(row=>row.id==='quick'),id:'other-quick'});
  const plan={ownerId:'b',targetId:'a',due:{series:g.state.series,gym:Number(g.state.gym)},selected:{token:'quick'}};
  g.state.lingeringStatuses=ability.resourceStatuses(plan,'previous-battle',['token']);
  const command={command:'quick-ball',playerId:'a',tokenId:'quick',targetId:'b',releaseId:'a',requestId:'check',expectedVersion:g.version};
  const run=(game,c)=>require('../route-encounter-commands').execute(game,'actor',c,'now');
  const before=structuredClone(g);assert.match(run(g,command).error,/Fully Paralyzed/);assert.deepEqual(g,before);
  const r=run(g,{...command,tokenId:'other-quick'});assert.ok(r.ok,r.error);
  const retained=r.game.state.players.find(p=>p.id==='a').inventory;
  assert.ok(retained.some(i=>i.id==='quick'));assert.ok(!retained.some(i=>i.id==='other-quick'));
});

test('Fully Paralyzed and Restrict independently prevent fielding the same exact Pokémon',()=>{
  const {g,s,pokemon,choice}=setup(),plan=ability.selection(g,'a','b',choice);
  const r=ability.resolveSelected(s,plan,'source'),state=r.state;
  const issues=()=>team.validateTeam(state,'b',{slots:[{pokemonRecordId:pokemon.id}]}).issues.map(i=>i.message);
  const paralyzed=()=>issues().some(m=>m.includes('Fully Paralyzed'));
  const restricted=()=>issues().some(m=>m.includes('currently restricted'));
  pokemon.ruleStatus='Restricted';
  assert.ok(!paralyzed());
  state.gym=4;
  const effects=require('../token-control-effects');
  const restriction=effects.createInstanceRestriction(state,{id:'other',sourceEffectId:'independent',targetPokemonId:pokemon.id,selectedRosterInstanceIds:[pokemon.id],duration:'permanent'},
    {series:state.series,gym:4,phase:'battle'}).status;
  assert.ok(paralyzed());assert.ok(restricted());
  state.gym=5;assert.ok(!paralyzed());assert.ok(restricted());
  state.gym=4;restriction.status='expired';delete pokemon.ruleStatus;
  assert.ok(paralyzed());assert.ok(!restricted());
  state.lingeringStatuses.push({id:'immune',type:effects.CONTROL_STATUS_TYPES.RESTRICT_IMMUNITY,targetPokemonId:pokemon.id,status:'active',payload:{restrictImmune:true}});
  assert.ok(effects.pokemonHasRestrictImmunity(state,pokemon,{}));assert.ok(paralyzed());
  assert.equal(team.pokemonAvailableForLock(state,pokemon,{}),false);
  assert.equal(team.pokemonAvailableForLock(state,{...pokemon,id:'another-copy'},{}),true);
  state.gym=5;assert.equal(team.pokemonAvailableForLock(state,pokemon,{}),true);
});

test('A Substitute prevents only the Pokémon portion and undo restores its original status',()=>{
  const {g,s,choice}=setup(),plan=ability.selection(g,'a','b',choice);
  s.lingeringStatuses.push({id:'sub',type:'substitute-attached',status:'active',targetPokemonId:choice.pokemon,payload:{blocksNextAffectingEffect:true}});
  const before=structuredClone(s),result=ability.resolveSelected(s,plan,'source');
  assert.deepEqual(s,before);
  assert.equal(result.state.lingeringStatuses[0].status,'consumed');
  assert.deepEqual(result.state.lingeringStatuses.slice(1).map(e=>e.payload.kind),['item','tm','token']);
  assert.deepEqual(ability.undoInventory(result.state,result.patch),before);
});

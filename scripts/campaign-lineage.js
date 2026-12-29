'use strict';
const assert=require('node:assert/strict');
const donors=require('./campaign-donors');
const {player,record,token}=require('./campaign-hostile-interactions').helpers;
const inherited='gold-bench',spliced='green-bench';
const reserves=[
  ['Chikorita','Overgrow','Tackle'],['Cyndaquil','Blaze','Tackle'],['Totodile','Torrent','Scratch'],
  ['Starly','Keen Eye','Tackle'],['Caterpie','Shield Dust','Tackle'],['Wurmple','Shield Dust','Tackle']
];
const limits=(s,id)=>s.lingeringStatuses.filter(r=>r.type==='evolutionary-ceiling'&&r.status==='active'&&r.targetPokemonId===id);
function prepare(game){
  donors.prepare(game);
  const s=game.state;
  Object.assign(record(s,inherited),{name:'Eevee',currentSpecies:'Eevee',ability:'Adaptability',moves:['Tackle']});
  for(const [index,maximumEvolutionTier] of ['Great','Safari Elite'].entries()){
    const id='earlier-hit-'+index;
    (s.lingeringStatuses||=[]).push({id,type:'evolutionary-ceiling',status:'active',series:s.series,gym:index+1,
      targetPokemonId:inherited,targetRosterInstanceId:inherited,applicationScope:'rosterInstance',sourceEffectId:id,
      sourceTokenId:index?'surging-strikes':'wicked-blow',maximumEvolutionTier,
      expiresAtBoundary:'series-transition',removable:false,suppressible:false});
  }
  for(const p of s.players){
    for(const [n,[name,ability,move]] of reserves.entries()){
      s.pokemonRecords.push({id:p.id+'-reserve-'+n,name,currentSpecies:name,ability,moves:[move],trainerId:p.id,
        ownerId:p.id,rosterType:'Active',status:'Active',level:5,effectBuffs:[]});
    }
    p.inventory.push({id:p.id+'-acquire',type:'TOKEN',name:'Steal',tokenDefinitionId:'steal-token'});
  }
  for(const [owner,id,name,tokenDefinitionId] of [
    ['silver','fog','Haze Curse','haze-curse'],['green','reverse','Devolve','devolve-token'],
    ['gold','hit','Wicked Blow','wicked-blow'],['silver','pair','Surging Strikes','surging-strikes'],
    ['green','erase','Clear Smog','clear-smog']
  ])player(s,owner).inventory.push({id,name,type:'TOKEN',tokenDefinitionId});
  require('../team-rule-context').syncOwnershipLists(s);
}

function check(state,id,suppressed=false){
  const p=record(state,id),owner=player(state,p.trainerId);
  const access=require('../server-team-rules').createAccess(state),opts={pokemonRecord:p};
  const moves=access.legalMoveOptionsForPokemon(p,owner,opts).map(m=>m.name);
  const abilities=access.teambuilderAbilityOptionsForPokemon(p,opts);
  assert.equal(abilities.includes(id===inherited?'Drizzle':'Levitate'),!suppressed,p.name+' ability '+abilities.join());
  if(id===inherited){
    assert.equal(moves.includes('Dragon Darts'),!suppressed);
    assert.equal(moves.includes('Ice Beam'),false);
    assert.deepEqual(limits(state,id).map(r=>r.maximumEvolutionTier).sort(),['Great','Safari Elite']);
  }else if(!suppressed)assert.ok(moves.includes('Surf'));
}

async function undoEffect(room){
  const decision=room.read().undoFoundation.decisions.findLast(d=>d.kind==='referee-resolution'||d.id.startsWith('referee-resolution-log:'));
  assert.equal(require('../referee-resolution-undo').reason(room.read(),decision),'');
  await room.switchBrowserSeat(room.seats[0]);
  await room.evaluate('sendUndoCommand("undo-referee-use",'+JSON.stringify(decision.id)+')');
  await room.pauseBrowser();
  assert.equal(room.read().undoFoundation.decisions.find(d=>d.id===decision.id)?.status,'undone');
}

async function evolve(room,pokemonId,targetSpecies){
  const {read,seat,post,switchBrowserSeat,click,waitUntil,evaluate,pauseBrowser}=room;
  const playerId=record(read().state,pokemonId).trainerId,who=seat(playerId);
  await switchBrowserSeat(who,{page:'playerHub',panel:'sheet'});
  await evaluate('state.liveRefereeCollapsed=true;window.confirm=()=>true;render();renderPokemonPanel(activePlayer())');
  await click('.pokemon-row[data-pokemon-id="'+pokemonId+'"]');
  await click('#pokemonActionMenu [data-action=evolve]');
  await waitUntil('!!document.querySelector(".evolution-option")');
  if(pokemonId===inherited){
    const options=await evaluate("Array.from(els.evolutionOptions.querySelectorAll('button'),b=>b.dataset.name).sort()");
    assert.deepEqual(options,['Flareon','Glaceon','Jolteon','Leafeon']);
    assert.match(await evaluate("els.evolutionOptions.querySelector('.evolution-limit-note')?.textContent"),/Safari Elite.*Vaporeon/);
    await room.captureReturn('c40-branches');
    const before=read().version;
    for(const name of ['Vaporeon','Sylveon']){
      const rejected=await post('roster',who,{command:'evolve',playerId,pokemonId,targetSpecies:name,requestId:'forbidden-'+name},{status:409});
      assert.match(rejected.error,/Evolutionary Ceiling.*Safari Elite/);
    }
    assert.equal(read().version,before);
  }
  await click('.evolution-option[data-name="'+targetSpecies+'"]');
  await waitUntil(`findPokemonRecord('${pokemonId}').currentSpecies==='${targetSpecies}'`);
  await pauseBrowser();
  const game=read(),receipt=game.rosterReceipts.find(r=>r.fingerprint===JSON.stringify(['evolve',playerId,pokemonId,targetSpecies]));
  assert.ok((await post('roster',who,{command:'evolve',playerId,pokemonId,targetSpecies,requestId:receipt.id},{expectedVersion:0})).duplicate);
  check(read().state,pokemonId);
}

async function effects(room){
  const {read,t,seat,post}=room,state=()=>read().state,mon=id=>record(state(),id);
  const cast=async(actor,item,id,second)=>{
    const result=await token(room,actor,item,{targetPlayerId:mon(id).trainerId,targetPokemonId:id,...(second?{targetPokemonIds:[id,second]}:{})});
    assert.equal(result.resolution,'resolved',item+' '+result.resolutionReason);
    return result;
  };
  const former=mon(inherited).trainerId;
  const thief=former==='blue'?'red':'blue';
  await cast(thief,thief+'-acquire',inherited);
  assert.equal(mon(inherited).trainerId,thief);
  const stale={command:'evolve',playerId:former,pokemonId:inherited,targetSpecies:'Flareon',requestId:'stale'};
  await post('roster',seat(former),stale,{status:409});
  await post('roster',seat(former),{...stale,playerId:thief},{status:403});
  check(state(),inherited);
  await cast('silver','fog',inherited,spliced);
  for(const id of [inherited,spliced])check(state(),id,true);
  await undoEffect(room);
  for(const id of [inherited,spliced])check(state(),id);
  await evolve(room,inherited,'Flareon');
  await evolve(room,spliced,'Gyarados');
  t.diagnostic('Steal, Haze, undo, two evolution limits and two evolutions preserved donor access and rejected stale owners.');
  await cast('green','reverse',inherited);
  assert.equal(mon(inherited).temporarySpeciesOverlay.speciesName,'Eevee');
  check(state(),inherited);
  await post('roster',seat(thief),{...stale,playerId:thief,targetSpecies:'Jolteon',requestId:'switch-branch'},{status:409});
  await undoEffect(room);
  const before=mon(inherited);
  await cast('silver','pair',inherited,spliced);
  assert.equal(limits(state(),inherited).length,3);
  assert.equal(limits(state(),spliced).length,1);
  assert.deepEqual(mon(inherited).effectBuffs,before.effectBuffs);
  check(state(),spliced);
  await undoEffect(room);
  check(state(),inherited);
  await cast('gold','hit',spliced);
  assert.equal(limits(state(),spliced).length,1);
  check(state(),spliced);
  const after=mon(spliced);
  await cast('green','erase',spliced);
  assert.equal(limits(state(),spliced).length,1);
  assert.ok(mon(spliced).effectBuffs.every(b=>b.duration!=='permanent'||b.status!=='active'));
  await undoEffect(room);
  assert.deepEqual(mon(spliced).effectBuffs,after.effectBuffs);
  check(state(),spliced);
  t.diagnostic('Devolve, Surging Strikes, Wicked Blow and Clear Smog corrected independently. DNA Splice survived on '+after.name+'.');
}

async function fourth(room){
  const {read,post,timing,seat,seats,advance,switchBrowserSeat}=room;
  let n=0;
  for(;;){
    const {currentPlayerId:playerId,actionNumber,allComplete}=timing.actionDecisionContext(read().state);
    if(allComplete)break;
    assert.ok(++n<=25);
    const who=seat(playerId),key='lineage-'+n;
    if(actionNumber===2){
      await post('action-destination-commits',who,room.reserveVisit(who,actionNumber,key),{status:201});
      await post('pokemon-center',who,{command:'start',playerId,requestId:key+'-start'});
      if(playerId==='gold'){
        const cmd={command:'restore',playerId,pokemonId:'gold-party-5',requestId:key+'-donor'};
        await post('pokemon-center',who,cmd);
        assert.ok((await post('pokemon-center',who,cmd,{expectedVersion:0})).duplicate);
        check(read().state,inherited);
      }
    }else{
      await post('action-destination-commits',who,{playerId,actionNumber,locationId:'department-store',serviceId:'department-store-primary',requestId:key},{status:201});
      await post('department-store',who,{command:'start',playerId,requestId:key+'-start'});
      const session=read().state.departmentStoreVisits.find(v=>v.playerId===playerId&&v.status==='active');
      await post('department-store',who,{command:'buy',playerId,visitId:session.id,selection:'items:item-air-balloon',requestId:key+'-buy'});
    }
    const commit=timing.actionGymState(read().state).destinationCommit;
    await post('action-destination-commits/'+commit.id+'/complete',who,{operationId:commit.operationId});
  }
  await switchBrowserSeat(seats[0]);
  const key='Kanto:G4',owner=record(read().state,inherited).trainerId;
  await advance('Start Battle Phase','battle','teamBuild');
  await room.lockAndRevealTeams(key,3,(_,who)=>{
    const slots=reserves.map(([,ability,move],i)=>({pokemonRecordId:who.id+'-reserve-'+i,ability,moves:[move],evs:{atk:252,spe:252}}));
    if(who.id===owner)slots[0]={...slots[0],pokemonRecordId:inherited,ability:'Drizzle',moves:['Dragon Darts']};
    return slots;
  });
  const locked=read().state.battleTeams[key][owner].lockedSlots[0];
  assert.equal(locked.setSnapshot.ability,'Drizzle');
  assert.ok(locked.setSnapshot.moves.includes('Dragon Darts'));
  await advance('Begin Rival Battles','battle','rivalBattles');
  await room.reportRoundRobin((a,b)=>a>b);
  await advance('Begin Gym Payout','battle-results','gymPayout');
  await room.resolveSage();
  const game=read();
  await room.settleGym(key,game.state.battleRecords.filter(b=>b.gym===4),seats.map(p=>p.id).reverse(),game);
  for(const id of [inherited,spliced])check(read().state,id);
  room.t.diagnostic('Gym 4 completed '+n+' Actions. The restored donor and its recipient coexisted through Team Lock, ten more battles and payout.');
}

async function play(room){
  await donors.play(room);
  room.seat=id=>room.seats.find(p=>p.id===id);
  const ids=s=>s.pokemonRecords.map(p=>p.id).sort(),initial=ids(room.read().state);
  await effects(room);
  await fourth(room);
  assert.deepEqual(ids(room.read().state),initial);
}

module.exports={...donors,prepare,play,configureDraft:({draft,seat})=>{
  if(draft.gym===3&&seat.id==='gold')Object.assign(draft.slots[1],{ability:'Adaptability',moves:['Tackle']});
}};

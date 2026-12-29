'use strict';

const assert=require('node:assert/strict');
const {helpers:{prepareHistory,record,player,token,theft},sanctuary}=require('./campaign-hostile-interactions');
const builds={
  gold:['Ace Trainer','elite-sponsor','blockade'],
  red:['Sage','backup-save','shop-regular'],
  blue:['Mystic','clearance-hunter','battle-pass'],
  green:['Rocket Grunt','blockade','franchise-owner'],
  silver:['Ranger','insurance-fraud','income-perk']
};
function prepare(game){
  prepareHistory(game);
  const s=game.state;
  const previous=require('../completed-battle-targets').completionCandidate(game,'Kanto',2);
  assert.ok(previous.ok,previous.reason);
  game.latestCompletedBattleTargets=previous.source;
  for(const gym of s.gymResults)gym.placements.forEach((p,i)=>p.wins=4-i);
  s.perkSystem={...s.perkSystem,assignments:[]};
  for(const p of s.players){
    p.seriesPerformance=[{label:s.series,sagaPoints:2*(5-s.players.indexOf(p))}];
    const [name,...perks]=builds[p.id];
    p.trainerClass=s.classStateByPlayerId[p.id].className=name;
    p.balance=30000;
    for(const perkId of perks)s.perkSystem.assignments.push({
      id:p.id+'-'+perkId,playerId:p.id,perkId,status:'active',series:s.series,gym:1,
      ...(perkId==='franchise-owner'?{franchiseLocationId:'department-store'}:{})
    });
    for(const [suffix,species,ability,move] of [['bench','Magikarp','Swift Swim','Tackle'],['spare','Abra','Synchronize','Teleport']])
      s.pokemonRecords.push({...record(s,p.id+'-party-0'),id:p.id+'-'+suffix,name:species,currentSpecies:species,ability,moves:[move]});
    const bird=record(s,p.id+'-party-3');
    bird.effectBuffs=[{id:bird.id+'-permanent',type:'levelBonus',amount:2,duration:'permanent',status:'active',label:'+2 Levels'},
      {id:bird.id+'-temporary',type:'levelBonus',amount:1,duration:'2 Gyms',durationGyms:2,status:'active',label:'+1 Level'}];
  }
  const grant=(owner,name,tokenDefinitionId,id)=>player(s,owner).inventory.push({id,type:'TOKEN',name,tokenDefinitionId});
  grant('green','Steal','steal-token','take-red');
  grant('gold','Steal','steal-token','take-silver');
  grant('red','Immunity','immunity','red-shield');
  grant('silver','Immunity','immunity','silver-shield');
  grant('green','Counterspell','counterspell','green-counter');
  grant('gold','Immunity','immunity','gold-shield');
}

async function opening(context){
  const {read,login,host,click,evaluate,waitUntil,pickOpeningPokemon}=context;
  const flow=()=>read().state.openingFlow;
  const players=read().state.players;
  const submit=async selector=>{await click(selector);await waitUntil('!gymOpeningBusy');};
  const advance=()=>submit('[data-opening-flow=advance]');
  for(let i=0;i<4&&flow().stage==='modifiers';i++)await advance();
  assert.deepEqual(read().gymEventEngine.procedures.map(p=>p.eventId),['clear-smog','final-cut']);
  if(!flow().clearSmog)await advance();
  for(const [i,p] of players.entries()){
    if(i)await login(p.siteUserId);
    const id=players[(i+1)%players.length].id+'-party-3';
    await pickOpeningPokemon(id);
    if(!i){
      assert.ok(await evaluate(`(()=>{
        const screen=document.querySelector('.opening-roster-screen');
        const submit=screen.querySelector('[data-opening-flow=smog-lock]:not([data-smog-skip])');
        const visible=el=>{
          const r=el.getBoundingClientRect();
          return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
        };
        if(!visible(submit)||!visible(screen.querySelector('.token-choice-card[aria-pressed=true]')))return false;
        screen.querySelector('[data-choice-trainer=blue]').click();
        if(!submit.disabled||screen.querySelector('[data-smog-target]').value)return false;
        const search=screen.querySelector('.token-choice-search');
        search.value='Pidgey';search.dispatchEvent(new Event('input'));
        return screen.querySelectorAll('[data-choice-value]').length===1&&!!screen.querySelector('[data-choice-value=blue-party-3]');
      })()`));
      await pickOpeningPokemon(id);
    }
    await submit('[data-opening-flow=smog-lock]:not([data-smog-skip])');
    if(i<4)assert.equal(flow().clearSmog.waiting.length,4-i);
  }
  await login(host);
  await click('[data-smog-protection][value="gold-party-3"]');
  await submit('[data-opening-flow=smog-presence]:not([data-smog-decline])');
  for(const p of players){
    const buffs=record(read().state,p.id+'-party-3').effectBuffs;
    assert.equal(buffs[0].status,p.id==='gold'||p.id===context.unshaken?'active':'removed',p.id);
    assert.equal(buffs[1].status,'active');
  }
  await finalCut(context);
}

async function finalCut({read,login,host,click,waitUntil,pickOpeningPokemon,afterCut}){
  const flow=()=>read().state.openingFlow;
  const players=read().state.players;
  const submit=async selector=>{await click(selector);await waitUntil('!gymOpeningBusy');};
  const advance=()=>submit('[data-opening-flow=advance]');
  await advance();
  assert.equal(flow().rosterEvent.pending.kind,'presence');
  await click('[data-roster-protection][value="gold-party-1"]');
  await submit('[data-opening-flow=roster-protect]:not([data-roster-decline])');
  for(let i=0;i<5;i++){
    const turn=flow().rosterEvent.turn;
    const index=players.findIndex(p=>p.id===turn);
    assert.ok(index>=0,JSON.stringify(flow().rosterEvent));
    await login(players[index].siteUserId);
    const id=players[(index+1)%5].id+'-party-0';
    await pickOpeningPokemon(id);
    await submit('[data-opening-flow=cut-pick]');
  }
  const s=read().state;
  for(const [i,p] of players.entries())assert.equal(record(s,players[(i+1)%5].id+'-party-0').trainerId,p.id);
  assert.equal(record(s,'gold-party-1').status,'Active');
  assert.equal(record(s,'red-party-1').rosterType,'Legacy');
  assert.equal(flow().rosterEvent.result.released.length,3);
  assert.equal(s.moneyLedger.filter(r=>r.sourceType==='insurance-fraud'&&r.playerId==='silver').length,1);
  if(afterCut)await afterCut();
  await login(host);
  await advance();
}

async function actions(room,{copyTheft=false,frontier,afterTraining,theftFees={},adaptiveOwner,reserveOwner,stickUp=true}={}){
  const {read,post,timing,seat}=room;
  let count=0,freeUsed=false;
  for(;;){
    const {currentPlayerId:playerId,actionNumber,allComplete}=timing.actionDecisionContext(read().state);
    if(allComplete)break;
    assert.ok(++count<=(room.actionPlan?.visits??21));
    if(room.actionPlan&&await room.actionPlan.visit(room,playerId,actionNumber))continue;
    if(afterTraining&&actionNumber===3){
      await afterTraining(room);
      afterTraining=null;
    }
    const free=!room.actionPlan&&playerId==='silver'&&actionNumber===3&&!freeUsed;
    if(room.encounterVisit&&actionNumber===2&&playerId==='gold'){
      await room.encounterVisit(room);
      continue;
    }
    const locationId=actionNumber===2?(frontier?'battle-tent':'pokemon-center'):actionNumber===3?'ranger-base':'department-store';
    const serviceId=locationId==='department-store'?'department-store-primary':locationId+'-visit';
    const route=locationId==='ranger-base'?'ranger':locationId;
    const who=seat(playerId),key='c9-'+count;
    await post('action-destination-commits',who,{playerId,locationId,serviceId,actionNumber,requestId:key},{status:201});
    if(locationId==='battle-tent'){
      await frontier(room,playerId);
      const commit=timing.actionGymState(read().state).destinationCommit;
      await post('action-destination-commits/'+commit.id+'/complete',who,{operationId:commit.operationId});
      continue;
    }
    await post(route,who,{command:'start',playerId,requestId:key+'-start'});
    const s=read().state;
    if(route==='department-store'){
      const store=s.departmentStoreVisits.find(v=>v.playerId===playerId&&v.status==='active');
      assert.equal(store.clearanceProducts.length,playerId==='blue'?4:3);
      const regular=playerId==='red'&&actionNumber===1;
      await post(route,who,{command:'buy',playerId,visitId:store.id,selection:regular?'items:item-loaded-dice':'items:item-air-balloon',
        ...(regular?{useShopRegular:true}:{}),requestId:key+'-buy'});
      const row=read().state.moneyLedger.find(r=>r.departmentStoreVisitId===store.id);
      assert.equal(row.gymModifierAdjustment,-500);
      if(regular)assert.ok(row.breakdown.shopRegular);
    }else if(route==='pokemon-center'){
      await post(route,who,{command:'immunity',playerId,requestId:key+'-immunity'});
      assert.equal(player(s,playerId).balance-player(read().state,playerId).balance,3500);
    }else{
      if(playerId===adaptiveOwner&&free)await post(route,who,{command:'adaptive',playerId,requestId:key+'-adaptive'});
      else if(playerId===reserveOwner&&!free)await post(route,who,{command:'reserve',playerId,requestId:key+'-reserve'});
      else await post(route,who,{command:'permit',playerId,mechanic:free?'mega':'tera',requestId:key+'-permit'});
    }
    const commit=timing.actionGymState(read().state).destinationCommit;
    await post('action-destination-commits/'+commit.id+'/complete',who,{operationId:commit.operationId});
    const after=read().state;
    assert.equal(timing.actionUsed(timing.actionGymState(after),playerId,after),actionNumber-Number(free),key);
    if(free)freeUsed=true;
    if(room.afterFirstCircuit&&actionNumber===1&&playerId==='green')await room.afterFirstCircuit(room);
    if(stickUp&&actionNumber===1&&playerId==='green'){
      if(copyTheft){
        assert.match(require('../class-rookie-interference').reason(after,playerId,'gold'),/Series leader/);
        assert.ok(!require('../class-stick-up').view(read(),playerId).options.some(o=>o.ownerId==='gold'));
        await theft(room,playerId,'blue',false,theftFees.blue);
        await theft(room,'red','gold',true,theftFees.gold);
      }else await theft(room,playerId,'gold');
    }
  }
  assert.equal(count,room.actionPlan?.visits??21);
  const s=read().state;
  assert.equal(s.moneyLedger.filter(r=>r.sourceType==='franchise-owner'&&r.playerId==='green').length,room.actionPlan?.franchiseFees??8);
  assert.equal(s.moneyLedger.filter(r=>r.sourceType==='elite-sponsor'&&r.playerId==='gold').length,1);
  room.t.diagnostic('Five Trainers completed '+(count-1)+' Actions and one free Ranger visit.'+(stickUp?' Stick-Up transferred one exact purchase.':''));
}

async function battle(room,options={}){
  const {advance,read,seats}=room;
  await room.switchBrowserSeat(seats[0]);
  await advance('Start Battle Phase','battle','teamBuild');
  await room.lockAndRevealTeams('Kanto:G3',3,(_,seat,state)=>{
    const ids=['bench','party-2','party-3','party-4','party-5'].map(s=>seat.id+'-'+s);
    ids.unshift(state.pokemonRecords.find(p=>p.trainerId===seat.id&&p.id.endsWith('-party-0')).id);
    const abilities=['Overgrow','Swift Swim','Torrent','Keen Eye','Run Away','Sand Veil'];
    const slots=ids.map((id,i)=>({pokemonRecordId:id,ability:abilities[i],moves:[i===1&&options.splash?'Splash':'Tackle'],evs:{atk:252,spe:252}}));
    return options.arrange?options.arrange(slots,seat,state):slots;
  });
  if(options.preview)await options.preview(room);
  await advance('Begin Rival Battles','battle','rivalBattles');
  await room.reportRoundRobin((a,b)=>a<b);
  await advance('Begin Gym Payout','battle-results','gymPayout');
  await room.resolveSage();
  const game=read();
  const paid=await room.settleGym('Kanto:G3',game.state.battleRecords.filter(b=>b.gym===3),seats.map(p=>p.id),game);
  assert.equal(paid.placements.find(p=>p.playerId==='blue').perkPayout.find(p=>p.perkId==='battle-pass').amount,2000);
  await advance('Begin Victory Road','battle-results','victoryRoad');
  await room.collectRewards(paid,3);
  await advance('Begin Shopping','shop','shopping');
  await advance('End Shopping','shop','endGym');
  if(options.endRewards)await options.endRewards(room);
  await advance('Start Gym 4','start','preGym');
  await roulette(room,paid,options);
}

async function roulette(room,paid,{defendClasses,protectRoster,insuranceOwner='red',releasedParticipants=[],partyCount=30}){
  const {post,seats,read,seat,t}=room;
  await room.pauseBrowser();
  const gymKey='Kanto:G4',flow=()=>read().state.openingFlow;
  let seq=0;
  const run=(command,fields={})=>post('opening-flow',fields.playerId?seat(fields.playerId):seats[0],
    {command,gymKey,auto:true,requestId:'roulette-'+(++seq),...fields});
  await run('start',{profile:'weighted'});
  while(!flow().rosterEvent&&seq<9){
    if(defendClasses)await defendClasses(room);
    await run('advance');
  }
  assert.equal(flow().rosterEvent?.eventId,'roster-roulette');
  const before=read().state;
  const protectedBy={};
  for(let i=0;i<3;i++){
    const p=flow().rosterEvent.pending;
    assert.ok(p,JSON.stringify(protectedBy));
    assert.equal(p.kind,({[insuranceOwner]:'insurance',blue:'guardian',gold:'presence'})[p.playerId]);
    const protectedIds=p.pokemonIds.slice(0,p.count);
    protectedBy[p.playerId]=protectedIds;
    if(protectRoster)await protectRoster(room,p,protectedIds);
    else await run('roster-protect',{playerId:p.playerId,protectedIds});
  }
  const after=read().state;
  const {allocation}=flow().rosterEvent.result;
  const chosen=Object.values(protectedBy).flat();
  assert.equal(chosen.length,defendClasses?3:4);
  assert.equal(allocation.length,partyCount-releasedParticipants.length-chosen.length);
  for(const id of releasedParticipants){
    assert.equal(record(before,id).status,'Released');
    assert.ok(!allocation.some(row=>row.pokemonId===id) && !chosen.includes(id));
    assert.equal(record(after,id).status,'Released');
  }
  assert.equal(new Set(allocation.map(a=>a.pokemonId)).size,allocation.length);
  const moved=allocation.filter(a=>record(before,a.pokemonId).trainerId!==a.playerId);
  assert.ok(moved.length>5);
  for(const {pokemonId,playerId} of allocation)assert.equal(record(after,pokemonId).trainerId,playerId);
  for(const id of chosen){
    assert.ok(!allocation.some(a=>a.pokemonId===id));
    assert.equal(record(after,id).trainerId,record(before,id).trainerId);
  }
  const counts=s=>seats.map(p=>s.pokemonRecords.filter(r=>r.trainerId===p.id&&r.rosterType==='Active'&&r.status==='Active').length);
  assert.deepEqual(counts(after),counts(before));
  assert.equal(new Set(after.pokemonRecords.map(r=>r.id)).size,after.pokemonRecords.length);
  assert.equal(require('../insurance-policy').available(after,insuranceOwner).length,0);
  assert.equal(require('../guardian-angel').available(after,'blue').length,0);
  assert.ok(!require('../class-presence-counter').offer(after,'gold'));
  await run('advance');
  await room.prepareWeightedGym(gymKey,paid);
  await room.switchBrowserSeat(seats[0]);
  const expected=after.pokemonRecords.map(p=>[p.id,p.trainerId]).sort();
  assert.deepEqual(await room.evaluate('state.pokemonRecords.map(p=>[p.id,p.trainerId]).sort()'),expected);
  t.diagnostic('Roster Roulette moved '+moved.length+' Pokémon. '+chosen.length+' protected, all ownership and roster counts persisted into Gym 4 Actions.');
}

async function play(room){
  room.seat=id=>room.seats.find(p=>p.id===id);
  await room.evaluate("saveState({immediate:true,immediateBackend:true});ensureBackendStateSavedBeforeAuthoritativeMutation()");
  const balance=player(room.read().state,'blue').balance;
  const defended=await token(room,'green','blockade',{targetPlayerId:'blue'},{defender:'blue'});
  assert.equal(defended.resolution,'negated');
  assert.equal(player(room.read().state,'blue').balance,balance-4500);
  const steal=(owner,victim,responses,restore=false)=>token(room,owner,'take-'+victim,{targetPlayerId:victim,targetPokemonId:victim+'-spare'},{responses,restore});
  const stopped=await steal('green','red',[{playerId:'red',inventoryRecordId:'red-shield'},{playerId:'green',inventoryRecordId:'green-counter'}],true);
  assert.equal(stopped.resolution,'negated');
  assert.equal(record(room.read().state,'red-spare').trainerId,'red');
  await steal('gold','silver',[{playerId:'silver',inventoryRecordId:'silver-shield'},{playerId:'gold',inventoryRecordId:'gold-shield'}]);
  assert.equal(record(room.read().state,'silver-spare').trainerId,'gold');
  await actions(room);
  await battle(room);
}

module.exports={marker:'five-trainer-chaos',startGym:3,openingModifier:'sale-week',prepare,opening,play,sanctuary,expectedNextEvents:['roster-roulette']};
module.exports.helpers={finalCut,actions,battle};

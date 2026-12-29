'use strict';

const assert=require('node:assert/strict');
const chaos=require('./campaign-chaos');
const {player,record}=require('./campaign-hostile-interactions').helpers;
const live="state.liveRefereeCollapsed=false;liveRefereeSetScreen('play');renderLiveRefereePanel()";
const pending=(s,type='vulture-choice')=>s.interactionEvents.find(e=>e.status==='open'&&e.sourceType===type);
const shelter='rescue-shelter-choice';
const copies={buried:'gold',scavenged:'gold',saved:'gold',adopted:'red',rescued:'red'};

function prepare(game){
  chaos.prepare(game);
  const s=game.state;
  for(const [id,name] of [['blue','Professor'],['green','Breeder']])
    player(s,id).trainerClass=s.classStateByPlayerId[id].className=name;
  for(const [playerId,perkId] of [['gold','backup-save'],['silver','vulture']])
    s.perkSystem.assignments.push({id:playerId+'-'+perkId,playerId,perkId,status:'active',series:s.series,gym:1});
  s.pokemonTierOverrides={...s.pokemonTierOverrides,kadabra:{balanceTier:'Poke'}};
  for(const [id,owner] of Object.entries(copies)){
    const amount=Object.keys(copies).indexOf(id)+1;
    s.pokemonRecords.push({...structuredClone(record(s,owner+'-spare')),id,name:'Kadabra',currentSpecies:'Kadabra',
      effectBuffs:[{id:id+'-training',type:'levelBonus',amount,label:'+'+amount+' Levels',duration:'permanent',status:'active'}]});
  }
}

async function opening(context){
  await chaos.opening({...context,afterCut:async()=>{
    const {read,login,evaluate,waitUntil,click}=context;
    const s=read().state;
    assert.equal(pending(s).payload.playerId,'silver');
    await login(player(s,'silver').siteUserId);
    await evaluate(live);
    await click('[data-recovery-command=pass]');
    await waitUntil('!vultureChoiceFlights.size');
    assert.ok(!pending(read().state));
  }});
}

async function graveyard({read,post,seat,timing}){
  const playerId='gold',who=seat(playerId);
  await post('action-destination-commits',who,{playerId,actionNumber:2,locationId:'graveyard',serviceId:'graveyard-visit',requestId:'burial'},{status:201});
  await post('graveyard',who,{command:'start',playerId,requestId:'bury-start'});
  const cmd={command:'sacrifice',playerId,pokemonIds:['buried'],requestId:'bury'};
  await post('graveyard',who,cmd);
  assert.ok((await post('graveyard',who,cmd,{expectedVersion:0})).duplicate);
  const s=read().state;
  assert.ok(record(s,'buried').unrecoverable);
  assert.ok(!pending(s)&&!pending(s,shelter));
  const commit=timing.actionGymState(s).destinationCommit;
  await post('action-destination-commits/'+commit.id+'/complete',who,{operationId:commit.operationId});
}

async function visit(room,id){
  await room.switchBrowserSeat(room.seat(id),{page:'actionPhase',panel:null});
  await room.evaluate(live);
}

async function market(room){
  const {read,post,seats,seat,click,waitUntil,pauseBrowser,t}=room;
  const balance=id=>player(read().state,id).balance;
  for(const pokemonId of ['scavenged','saved','adopted','rescued']){
    const playerId=copies[pokemonId],start=balance(playerId),buyer=balance('silver'),fee=balance('blue');
    await post('roster',seat(playerId),{command:'buyback',playerId,pokemonId,requestId:'sell-'+pokemonId});
    assert.equal(pending(read().state,shelter).payload.playerId,'green');
    assert.equal(balance(playerId),start);
    assert.ok(!pending(read().state));
    const rescue=pokemonId==='rescued';
    await visit(room,'green');
    const summary=await room.evaluate("document.querySelector('.recovery-subject').innerText");
    assert.match(summary,/Kadabra/);
    assert.match(summary,new RegExp('From '+player(read().state,playerId).name));
    assert.ok(summary.includes('+'+(Object.keys(copies).indexOf(pokemonId)+1)+' Levels'));
    if(rescue)await room.captureReturn('c38-shelter');
    await click('[data-shelter-response='+(rescue?'claim':'pass')+']');
    await waitUntil("!state.interactionEvents.some(e=>e.sourceType==='rescue-shelter-choice'&&e.status==='open')");
    await pauseBrowser();
    if(rescue){
      assert.equal(balance(playerId),start);
      assert.equal(record(read().state,pokemonId).rosterType,'Daycare');
      assert.ok(!pending(read().state));
      continue;
    }
    assert.equal(balance(playerId),start+2000);
    const first=pending(read().state);
    assert.deepEqual(first.payload.releasedIds,[pokemonId]);
    assert.deepEqual(first.payload.owners,({scavenged:['blue','silver','gold'],saved:['blue','gold'],adopted:['blue']})[pokemonId]);
    const claim=(requestId,id=pokemonId)=>({command:'claim',playerId:'silver',activityId:first.id,requestId,pokemonId:id});
    let corrected=false,paid=false;
    for(let n=0;n<7&&pending(read().state);n++){
      const event=pending(read().state),actor=event.payload.playerId;
      const command=event.payload.professorClaim?(pokemonId==='adopted'?'allow-professor':'pay-professor'):
        actor==='blue'?'professor':actor==='silver'&&pokemonId==='scavenged'?'claim':
        actor==='gold'&&pokemonId==='saved'?'archive':'pass';
      if(command==='claim')await post('vulture-choice',seat(actor),claim('invalid-'+n,'buried'),{status:409});
      await visit(room,actor);
      if(event.payload.professorClaim){
        const text=await room.evaluate("document.querySelector('.recovery-screen').innerText");
        assert.match(text,/Paying blocks only this claim/);
        assert.ok(text.includes('Balance $'+balance(playerId).toLocaleString('en-US')));
        if(pokemonId==='scavenged'){
          assert.match(text,/Kadabra · Copy 1/);
          await room.captureReturn('c38-professor');
        }
      }
      await click('[data-recovery-command='+command+']');
      await waitUntil('!vultureChoiceFlights.size');
      await pauseBrowser();
      if(command==='pay-professor')paid=true;
      if(command==='claim'&&!corrected){
        const won=read();
        assert.equal(balance(actor),buyer-2000);
        assert.equal(record(won.state,pokemonId).trainerId,actor);
        assert.ok((await post('vulture-choice',seat(actor),claim(won.vultureReceipts.at(-1).id),{expectedVersion:0})).duplicate);
        const undo=won.undoFoundation.decisions.findLast(d=>d.type==='undoVulture'&&d.status==='available');
        await post('undo',seats[0],{command:'undo',decisionId:undo.id,requestId:'undo-vulture'});
        assert.equal(balance(actor),buyer);
        assert.equal(record(read().state,pokemonId).status,'Released');
        assert.equal(pending(read().state).payload.playerId,actor);
        corrected=true;
      }
    }
    assert.ok(!pending(read().state));
    assert.equal(paid,pokemonId!=='adopted');
    assert.equal(corrected,pokemonId==='scavenged');
    assert.equal(balance(playerId),start+2000-(paid?1000:0));
    assert.equal(balance('blue'),fee+(paid?1000:0));
    assert.equal(balance('silver'),buyer-(corrected?2000:0));
    await post('vulture-choice',seat('silver'),claim('closed-'+pokemonId),{status:409});
    assert.equal(record(read().state,pokemonId).trainerId,({scavenged:'silver',saved:'gold',adopted:'blue'})[pokemonId]);
  }
  t.diagnostic('Two Professor payments led to different outcomes. Silver claimed one, Gold saved the other to Legacy.');
}

async function centerRound(room){
  const {read,timing,seat,post,pauseBrowser}=room;
  await pauseBrowser();
  const visited=new Set();
  for(let i=0;i<5;i++){
    const {currentPlayerId:playerId,actionNumber}=timing.actionDecisionContext(read().state);
    assert.equal(actionNumber,1);
    visited.add(playerId);
    const who=seat(playerId),key='center-'+playerId;
    await post('action-destination-commits',who,{playerId,actionNumber,serviceId:'pokemon-center-visit',locationId:'pokemon-center',requestId:key},{status:201});
    await post('pokemon-center',who,{command:'start',playerId,requestId:key+'-start'});
    const before=read().version;
    for(const [pokemonId,id] of Object.entries(copies)){
      if(id===playerId)await post('pokemon-center',who,{command:'restore',playerId,pokemonId,requestId:key+'-'+pokemonId},{status:409});
    }
    assert.equal(read().version,before);
    if(['blue','silver','green'].includes(playerId)){
      const pokemonId=playerId+'-party-1',cmd={command:'restore',playerId,pokemonId,requestId:key+'-restore'};
      assert.equal(record(read().state,pokemonId).status,'Released');
      await post('pokemon-center',who,cmd);
      assert.ok((await post('pokemon-center',who,cmd,{expectedVersion:0})).duplicate);
      assert.equal(record(read().state,pokemonId).status,'Active');
    }else await post('pokemon-center',who,{command:'immunity',playerId,requestId:key+'-immunity'});
    const commit=timing.actionGymState(read().state).destinationCommit;
    await post('action-destination-commits/'+commit.id+'/complete',who,{operationId:commit.operationId});
  }
  assert.equal(visited.size,5);
  await visit(room,'gold');
  assert.deepEqual(await room.evaluate("state.pokemonRecords.filter(p=>p.name==='Kadabra').map(p=>[p.id,p.trainerId,p.rosterType]).sort()"),
    read().state.pokemonRecords.filter(p=>p.name==='Kadabra').map(p=>[p.id,p.trainerId,p.rosterType]).sort());
  room.t.diagnostic('Five Center visits rejected all five invalid recoveries and restored three ordinary Final Cut losses once each.');
}

async function play(room){
  room.seat=id=>room.seats.find(p=>p.id===id);
  await room.evaluate("saveState({immediate:true,immediateBackend:true});ensureBackendStateSavedBeforeAuthoritativeMutation()");
  await room.pauseBrowser();
  room.encounterVisit=graveyard;
  await chaos.helpers.actions(room,{stickUp:false,afterTraining:market});
  await chaos.helpers.battle(room,{splash:true});
  await visit(room,'green');
  const name=await room.evaluate("document.querySelector('[data-shelter-tm]').dataset.shelterTm");
  await room.click('[data-shelter-tm]');
  await room.waitUntil("!document.querySelector('[data-shelter-tm]')");
  await centerRound(room);
  const s=room.read().state,rescued=record(s,'rescued');
  assert.equal(rescued.trainerId,'green');
  assert.ok(rescued.effectBuffs.some(b=>b.type==='levelBonus'&&b.amount===3));
  assert.ok(rescued.effectBuffs.some(b=>b.type==='moveGrant'&&b.moveNames.includes(name)));
  for(const [id,type] of Object.entries({buried:'Released',saved:'Legacy',scavenged:'Active',adopted:'Active',rescued:'Active'})){
    assert.equal(s.pokemonRecords.filter(p=>p.id===id).length,1);
    assert.equal(record(s,id).rosterType,type,id);
  }
  assert.ok(record(s,'buried').unrecoverable);
  room.t.diagnostic('Graveyard, Vulture, Backup Save, Professor and Rescue Shelter resolved five distinct Kadabra through Gym 4.');
}

module.exports={...chaos,marker:'five-trainer-destinations',prepare,opening,play};

'use strict';

const assert=require('node:assert/strict');
const base=require('./campaign-crossing')(false);
const johto=require('./five-trainer-johto');
const {player,record}=require('./campaign-hostile-interactions').helpers;
const box=(s,id)=>require('../legacy-roster').records(s,id,'battle-box');
const history=(s,id)=>require('../legacy-roster').records(s,id,'inactive');
const tickets=(s,id)=>player(s,id).inventory.filter(i=>i.type==='TICKET').map(i=>i.id);
const ids=rows=>rows.map(r=>r.id).sort();

function prepare(s){
  const choices=s.seriesCarryoverChoices.Kanto;
  s.seriesCarryoverChoices.Kanto={};
  for(const {id} of s.players){
    const clone=(index,suffix)=>({...structuredClone(record(s,id+'-party-'+index)),id:id+'-'+suffix});
    for(let i=0;i<11;i++){
      const p=clone(id==='red'&&i%2?4:3,'legacy-'+i);
      if(i<9)Object.assign(p,{rosterType:'Legacy',legacyPool:i<4?'battle-box':'inactive'});
      p.effectBuffs=[{id:p.id+'-level',type:'levelBonus',amount:1+i%3,label:i%3?'+'+(1+i%3)+' Levels':'+1 Level',status:'active',duration:'permanent'}];
      s.pokemonRecords.push(p);
    }
    for(const suffix of ['recent','old','lost']){
      const p=clone(4,suffix);
      s.pokemonRecords.push({...p,status:'Released',rosterType:'Released',rosterStatus:'released',releasedSeries:'Kanto',
        releasedGym:suffix==='old'?8:9,releaseReason:suffix==='lost'?'Graveyard':'Final Cut',unrecoverable:suffix==='lost'});
    }
  }
  require('../team-rule-context').syncOwnershipLists(s);
  return choices;
}

async function confirm({choices,seats,post,evaluate,click,waitUntil},room,capture){
  const red=seats.find(p=>p.id==='red');
  const command=(id,pokemonIds)=>({command:'confirm-carryover',playerId:id,pokemonIds,requestId:'preserve-'+id+pokemonIds.join('.')});
  for(const id of ['blue-loan','green-loan','red-recent','red-lost','red-legacy-0','gold-party-0'])
    await post('series-transition',command('red',[id]),409,undefined,red);
  await post('series-transition',command('red',choices.red.pokemonIds),403);
  await room.login(red.siteUserId);
  await click('[data-live-referee-toggle][aria-expanded=true]');
  await click('[data-game-ribbon=shop]');
  await waitUntil("!!document.querySelector('[name=series-carryover]')");
  const choose=async selector=>{
    const query=JSON.stringify(selector);
    await evaluate(`document.querySelector(${query}).scrollIntoView({block:'center',behavior:'instant'})`);
    await waitUntil(`(()=>{const el=document.querySelector(${query}),r=el.getBoundingClientRect();
      return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));})()`);
    await click(selector);
  };
  const shown=await evaluate("Array.from(document.querySelectorAll('[name=series-carryover]'),p=>p.value).sort()");
  assert.deepEqual(shown,Array.from({length:6},(_,i)=>'red-party-'+i).concat(['red-legacy-9','red-legacy-10']).sort());
  const loans=await evaluate("document.querySelector('.carryover-loans').innerText");
  for(const lender of ['Green','Blue'])assert.ok(loans.includes('Returns to '+lender),loans);
  for(const id of choices.red.pokemonIds)await choose('input[name=series-carryover][value="'+id+'"]');
  const count=()=>evaluate("document.querySelector('[data-carryover-limit]').textContent");
  assert.equal(await count(),'3 / 3 selected');
  assert.equal(await evaluate("document.querySelectorAll('[name=series-carryover]:disabled').length"),shown.length-3);
  await choose('[name=series-carryover][value=red-party-1]');
  assert.equal(await count(),'2 / 3 selected');
  await choose('[name=series-carryover][value=red-party-1]');
  await evaluate("document.querySelector('#seriesCarryoverPanel').scrollIntoView({block:'center',behavior:'instant'})");
  await capture();
  await choose('[data-confirm-carryover]');
  await waitUntil('!carryoverBusy && !!state.seriesCarryoverChoices.Kanto.red');
  for(const p of seats.filter(p=>p!==red)){
    const c=command(p.id,choices[p.id].pokemonIds);
    await post('series-transition',c,200,undefined,p);
    assert.ok(await post('series-transition',c,200,0,p));
  }
  await room.login(room.host);
}

function verify({incoming,saved,choices}){
  const transition=incoming.seriesRosterTransitions.Kanto;
  assert.deepEqual(saved.seriesRosterTransitions.Kanto,transition);
  assert.equal(transition.capacity,11);
  assert.equal(transition.preservedIds.length,15);
  for(const {id} of saved.players){
    assert.deepEqual(transition.choices[id],choices[id].pokemonIds);
    assert.equal(tickets(saved,id).length,4);
    const kept=box(saved,id),outside=history(saved,id);
    assert.equal(kept.length,11);
    assert.equal(outside.length,3);
    assert.deepEqual(ids(kept),[...transition.boxes[id]].sort());
    assert.deepEqual(ids([...kept,...outside]),[3,4,5].map(n=>id+'-party-'+n).concat(Array.from({length:11},(_,i)=>id+'-legacy-'+i)).sort());
  }
}

async function transfer(room,who){
  const {read,post,click,evaluate,waitUntil,switchBrowserSeat,pauseBrowser,seats}=room;
  const playerId=who.id,s=read().state;
  const pokemonId=history(s,playerId).find(p=>p.name==='Pidgey').id;
  const outgoingId=box(s,playerId).find(p=>p.name==='Pidgey').id;
  const cmd={playerId,command:'transfer',pokemonId,outgoingId,requestId:'rotate-'+playerId};
  if(playerId==='gold'){
    await switchBrowserSeat(who,{page:'actionPhase',panel:null});
    await evaluate("state.liveRefereeCollapsed=true;v2SetSelectedActionDestination('routes');render()");
    await click('.action-nav [data-legacy-open]');
    await waitUntil("!!document.querySelector('[data-legacy-command=start]')");
    await click('[data-legacy-command=start]');
    await waitUntil("!legacyAccessBusy && !!document.getElementById('legacyIncomingPokemon')");
    const labels=await evaluate("Array.from(document.getElementById('legacyDirectPokemon').options,o=>o.textContent)");
    assert.equal(new Set(labels).size,11);
    assert.ok(labels.some(l=>/Pidgey · Copy \d+ · \+\d+ Levels?/.test(l)));
    assert.ok(await evaluate("document.querySelector('.legacy-access-panel').innerText.includes('11 / 11 in Battle Box')"));
    await room.captureReturn('c39-box');
    for(const [field,id] of [['legacyIncomingPokemon',pokemonId],['legacyOutgoingPokemon',outgoingId]]){
      await evaluate(`(()=>{
        const select=document.getElementById('${field}'),index=Array.from(select.options).findIndex(o=>o.value==='${id}');
        const button=select.nextElementSibling.querySelector('.action-choice-grid').children[index];
        button.scrollIntoView({block:'center',behavior:'instant'});
        const r=button.getBoundingClientRect();
        if(!button.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)))throw Error('Covered Legacy choice: ${field}');
        button.click();
      })()`);
    }
    await room.captureReturn('c39-choice');
    await click('[data-legacy-command=transfer]:not([data-use-bill])');
    await waitUntil(`!legacyAccessBusy&&findPokemonRecord('${pokemonId}').legacyPool==='battle-box'`);
    await pauseBrowser();
    assert.equal(tickets(read().state,playerId).length,3);
    for(const type of ['undoLegacyService','undoLegacyVisit']){
      const decision=read().undoFoundation.decisions.findLast(d=>d.status==='available');
      assert.equal(decision.type,type);
      await post('undo',seats[0],{command:'undo',decisionId:decision.id,requestId:'undo-'+type});
    }
    assert.deepEqual(tickets(read().state,playerId),tickets(s,playerId));
    assert.deepEqual(ids(box(read().state,playerId)),ids(box(s,playerId)));
  }
  return cmd;
}

async function visit(room,{currentPlayerId:playerId,actionNumber}){
  const {seat,post,read,timing}=room,who=seat(playerId),key='preserve-'+playerId+actionNumber;
  const red=playerId==='red';
  if(actionNumber>=3){
    if(red||actionNumber>3)return false;
    await post('action-destination-commits',who,room.reserveVisit(who,actionNumber,key),{status:201});
    await post('pokemon-center',who,{command:'start',playerId,requestId:key+'-start'});
    const before=read();
    for(const pokemonId of [playerId+'-old',playerId+'-lost','red-recent','blue-loan',room.swaps[playerId]]){
      await post('pokemon-center',who,{command:'restore',playerId,pokemonId,requestId:key+pokemonId},{status:409});
    }
    assert.equal(read().version,before.version);
    const pokemonId=playerId+'-recent',cmd={command:'restore',playerId,pokemonId,requestId:key+'-restore'};
    await post('pokemon-center',who,cmd);
    assert.ok((await post('pokemon-center',who,cmd,{expectedVersion:before.version})).duplicate);
    assert.equal(record(read().state,pokemonId).status,'Active');
    const commit=timing.actionGymState(read().state).destinationCommit;
    await post('action-destination-commits/'+commit.id+'/complete',who,{operationId:commit.operationId});
    return true;
  }
  const swap=actionNumber===1&&!red;
  const cmd=swap?await transfer(room,who):{command:'direct',playerId,requestId:key+'-direct',
    pokemonId:red?box(read().state,playerId).find(p=>p.name===(actionNumber===1?'Pidgey':'Rattata')).id:room.swaps[playerId]};
  await post('action-destination-commits',who,{playerId,actionNumber,locationId:'legacy-access',serviceId:'legacy-access-visit',requestId:key},{status:201});
  await post('legacy',who,{command:'start',playerId,requestId:key+'-visit'});
  const before=read();
  for(const pokemonId of [playerId+'-recent','blue-loan',history(before.state,playerId)[0].id]){
    await post('legacy',who,{command:'direct',playerId,pokemonId,requestId:key+pokemonId},{status:409});
  }
  assert.equal(read().version,before.version);
  await post('legacy',who,cmd);
  assert.ok((await post('legacy',who,cmd,{expectedVersion:0})).duplicate);
  const after=read().state;
  assert.equal(tickets(after,playerId).length,red?4-actionNumber*2:swap?3:1);
  assert.equal(box(after,playerId).length,red?11-actionNumber:swap?11:10);
  if(swap){
    room.swaps[playerId]=cmd.pokemonId;
    assert.equal(record(after,cmd.outgoingId).legacyPool,'inactive');
    assert.equal(record(after,cmd.pokemonId).legacyPool,'battle-box');
  }else assert.equal(record(after,cmd.pokemonId).rosterType,'Active');
  return true;
}

async function play(room){
  const boundary=room.read().state.seriesRosterTransitions.Kanto;
  await base.play({...room,swaps:{},crossingVisit:visit});
  const s=room.read().state;
  assert.deepEqual(s.seriesRosterTransitions.Kanto,boundary);
  assert.equal(new Set(ids(s.pokemonRecords)).size,s.pokemonRecords.length);
  for(const {id} of s.players){
    assert.equal(record(s,id+'-old').status,'Released');
    assert.equal(record(s,id+'-lost').status,'Released');
    assert.equal(record(s,id+'-recent').status,id==='red'?'Released':'Active');
    assert.equal(box(s,id).length,id==='red'?9:10);
  }
  room.t.diagnostic('Five full boxes, four same-species swaps, six retrievals, four cross-Series restores and two loan returns survived payout correction.');
}

const withCarryover=capture=>({...johto,setup:options=>johto.setup({...options,
  overflow:{prepare,verify,confirm:c=>confirm(c,options.room,capture)}})});
module.exports={...base,withCarryover,play};

'use strict';
const assert=require('node:assert/strict');
const base=require('./campaign-disruption');
const adaptive=require('./campaign-preview')('hidden-information');
const {actions,battle}=require('./campaign-chaos').helpers;
const gymId='Kanto:G3',battlePage={page:'battlePhase',panel:null};
const ids=match=>[match.player1Id,match.player2Id];
const seat=(room,id)=>room.seats.find(s=>s.id===id);
const team=(game,id)=>game.state.battleTeams[gymId][id];

function prepare(game){
  base.prepare(game);
  for(const id of ['green','blue']){
    const perk=game.state.perkSystem.assignments.find(p=>p.playerId===id&&p.perkId===(id==='blue'?'clearance-hunter':'blockade'));
    const gambit={...perk,id:id+'-final-gambit',perkId:'final-gambit'};
    if(id==='blue')game.state.perkSystem.assignments.push(gambit);
    else Object.assign(perk,gambit);
  }
}
async function play(room){
    room.seat=id=>seat(room,id);
    await room.evaluate("saveState({immediate:true,immediateBackend:true});ensureBackendStateSavedBeforeAuthoritativeMutation()");
    await base.disruption.pressure(room);
    await actions(room,{copyTheft:true,adaptiveOwner:'silver',reserveOwner:'silver'});
    await battle(room,{...base.helpers,splash:true,arrange:base.disruption.arrange,preview,partyCount:31});
}
async function configureDraft(context){
  if(context.seat.id!=='silver')return;
  context.draft.slots.push({pokemonRecordId:'silver-spare',ability:'Synchronize',moves:['Teleport'],evs:{atk:252,spe:252}});
  await adaptive.configureDraft(context);
}
const lead=id=>id==='blue'?'blue-bench':id+'-party-5';
const ledger=game=>game.shortMatchLedger[gymId];
function checkPreview(view){
  for(const trainer of view.public.trainers){
    assert.equal(trainer.team.length,trainer.id==='silver'?7:6);
    assert.ok(trainer.team.every(slot=>!slot.pokemonRecordId&&!slot.setSnapshot));
  }
}
async function preview(room){
  const {seats,post,switchBrowserSeat,click,waitUntil,pauseBrowser,read}=room;
  await switchBrowserSeat(seats[0],battlePage);
  await click('[data-open-lead-selection]');
  await waitUntil('currentPrivateGameplayView()?.openLeads?.trainers?.length===5');
  await pauseBrowser();
  for(const {id} of seats)await post('player-teams',seat(room,id),{command:'choose-open-lead',gymId,
    playerId:id,pokemonId:lead(id),requestId:'lead-'+id});
  assert.ok(read().openLeadLedger[gymId].revealedAt);
  await switchBrowserSeat(seats[0],battlePage);
  await click('[data-open-short-match]');
  await waitUntil('currentPrivateGameplayView()?.shortMatch?.battles?.length===10');
}
async function prepareMatch(room,match){
  const {post,read,pauseBrowser,switchBrowserSeat,seats}=room;
  const pair=ids(match),battleId=match.id;
  const send=(req,options)=>post('player-teams',seat(room,req.playerId),req,options);
  await pauseBrowser();
  if(pair.includes('silver')){
    const teamNow=team(read(),'silver'),n=Object.keys(teamNow.adaptiveSelections||{}).length;
    const reserve={command:'prepare-reserve',playerId:'silver',battleId,gymId,requestId:'reserve-'+n,
      reserveId:n?'silver-party-4':'silver-spare'};
    if(!n){
      await send({...reserve,reserveId:lead('silver')},{status:409});
      await switchBrowserSeat(seat(room,'silver'),battlePage);
      assert.equal(await room.evaluate("!!document.querySelector('[data-ranger-reserve-select][value=silver-party-5]')"),false);
      assert.equal(await room.evaluate("document.querySelector('[data-ranger-prepare=silver]').disabled"),true);
      await room.click('[data-battle-focus-tab=reserve]');
      await room.click('[data-ranger-reserve-select][value=silver-spare]');
      assert.equal(await room.evaluate("document.querySelector('[data-ranger-reserve-select][aria-pressed=true]').value"),'silver-spare');
      await room.click('[data-ranger-prepare=silver]');
      await room.waitUntil("!pendingTeamCommand && currentPhaseTeams().silver.rangerReserve?.reserveId==='silver-spare'");
      await pauseBrowser();
    }else{
      await send(reserve);
      assert.ok((await send(reserve,{expectedVersion:0})).duplicate);
    }
    await send({command:'choose-adaptive-set',playerId:'silver',battleId,gymId,requestId:'set-'+n,setIndex:n%2});
  }
  const picks=pair.map(id=>{
    const lineup=require('../short-match').project(read(),seat(room,id).siteUserId)
      .battles.find(b=>b.battleId===battleId).trainers.find(t=>t.playerId===id);
    const other=lineup.pool.map(r=>r.id).filter(pid=>pid!==lead(id));
    const pokemonIds=[lead(id),...other.slice(0,2),other.at(-1)];
    return {command:'choose-short-lineup',gymId,battleId,playerId:id,pokemonIds,requestId:battleId+'-'+id};
  });
  const version=read().version;
  await send(picks[0]);
  await send(picks[1],{expectedVersion:version,status:409});
  assert.equal(ledger(read()).choices[battleId][pair[1]],undefined);
  await send(picks[1]);
  assert.ok((await send(picks[0],{expectedVersion:version})).duplicate);
  const spectator=require('../short-match').project(read(),room.spectator.siteUserId);
  assert.ok(spectator.battles.find(b=>b.battleId===battleId).trainers.every(t=>t.ready&&!t.selected&&!t.pool&&!t.sidelined));
  if(pair.includes('blue')&&pair.includes('green'))await duel(room,match,picks);
  await switchBrowserSeat(seats[0],battlePage);
}
async function duel(room,match,picks){
  const {read,post}=room;
  for(const playerId of ['blue','green']){
    const task=require('../perk-final-gambit').task(read(),playerId);
    assert.equal(task?.battleId,match.id,playerId);
    const req={command:'final-gambit',gymId,playerId,battleId:match.id,targetPlayerId:task.targetPlayerId,
      ownSlot:task.own.find(o=>o.index!==1).index,rivalSlot:playerId==='green'?1:0,requestId:'gambit-'+playerId};
    if(playerId==='blue'){
      await room.switchBrowserSeat(seat(room,playerId),battlePage);
      await room.evaluate(`(()=>{
        const panel=document.querySelector('[data-final-gambit]');
        const [own,rival]=panel.querySelectorAll('select');
        own.value='${req.ownSlot}';rival.value='${req.rivalSlot}';rival.onchange();
        panel.querySelector('button').click();
      })()`);
      await room.waitUntil("!perkCommandBusy && currentPrivateGameplayView().finalGambit?.battles.length===1");
      await room.pauseBrowser();
    }else{
      await post('perk',seat(room,playerId),req);
      assert.ok((await post('perk',seat(room,playerId),req,{expectedVersion:0})).duplicate);
    }
  }
  const change=picks.find(p=>p.playerId==='green');
  const edited={...change,pokemonIds:[lead('green'),'green-party-2','green-party-3','green-party-4'],requestId:'replace-excluded'};
  const before=read().version;
  const rejected=await post('player-teams',seat(room,'green'),edited,{status:409});
  assert.match(rejected.error||rejected.reason,/Final Gambit/);
  assert.equal(read().version,before);
  await room.switchBrowserSeat(seat(room,'blue'),battlePage);
  await room.evaluate(`(()=>{
    state.liveRefereeCollapsed=true;render();
    const select=document.querySelector('[data-short-match-select]');
    select.value=${JSON.stringify(match.id)};select.dispatchEvent(new Event('change',{bubbles:true}));
    document.querySelector('[data-short-match-panel]').scrollIntoView({block:'center'});
  })()`);
  assert.equal(await room.evaluate("document.querySelectorAll('[data-short-pick]:disabled[aria-pressed=true]').length"),2);
  assert.equal(await room.evaluate("document.querySelector('[data-short-pick=blue-bench]').dataset.shortRole"),'out');
  await room.captureLineup();
  await room.click('[data-short-pick=blue-party-5]');
  await room.click('[data-short-pick=blue-party-3]');
  await room.click('[data-short-confirm]');
  await room.waitUntil("!pendingTeamCommand && document.querySelector('[data-short-confirm]').textContent.includes('saved')");
  assert.ok(ledger(read()).choices[match.id].blue.includes('blue-party-3'));
}
async function checkMatch({read},match,result){
  const game=read(),receipt=game.battlePreparationReceipts.find(r=>r.battleId===match.id);
  const duel=ids(match).includes('green')&&ids(match).includes('blue');
  assert.equal(receipt.gambitCount||0,duel?2:0);
  ids(match).forEach((id,i)=>{
    const lineup=receipt.lineups[id];
    assert.equal(lineup.length,duel?2:4);
    if(duel&&id==='blue'){
      assert.ok(receipt.gambitBenched.includes(lead(id)));
      assert.deepEqual(lineup,['blue-party-2','blue-party-3']);
    }else assert.equal(lineup[0],lead(id));
    assert.deepEqual(result['player'+(i+1)+'Pokemon'].map(p=>p.pokemonId),lineup);
  });
}
module.exports={...base,marker:'five-trainer-short-match',prepare,play,sabotage:null,
  opening:context=>base.opening(context,['short-match','open-leads']),
  configureDraft,checkPreview,prepareMatch,checkMatch};

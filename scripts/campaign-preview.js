'use strict';
const assert=require('node:assert/strict');
const base=require('./campaign-disruption');
const {actions,battle}=require('./campaign-chaos').helpers;
const {settle}=require('./campaign-hostile-interactions').helpers;
const gymId='Kanto:G3',battlePage={page:'battlePhase',panel:null};
const locked=(room,id)=>room.read().state.battleTeams[gymId][id];
const actor=(room,id)=>room.seats.find(p=>p.id===id);

module.exports=mode=>{
  const blind=mode==='hidden-information';
  async function play(room){
    room.seat=id=>actor(room,id);
    await room.evaluate("saveState({immediate:true,immediateBackend:true});ensureBackendStateSavedBeforeAuthoritativeMutation()");
    await base.disruption.pressure(room);
    await actions(room,{copyTheft:true,adaptiveOwner:'silver'});
    await battle(room,{...base.helpers,splash:true,arrange:base.disruption.arrange,preview});
  }
  async function configureDraft({post,seat,draft}){
    if(seat.id!=='silver')return;
    const alternate=structuredClone(draft);
    alternate.id='sand-attack';
    alternate.name='Gible alternate';
    alternate.slots[5].moves=['Sand Attack'];
    await post('player-drafts',seat,{command:'save-draft',playerId:seat.id,draft:alternate,requestId:'second-build'});
    draft.adaptiveLoadout={pokemonRecordId:'silver-party-5',alternateBuildId:alternate.id};
  }
  async function sabotage(room){
    assert.equal(locked(room,'silver').lockedSlots[5].adaptiveSets.length,2);
    if(blind)return;
    const {seats,switchBrowserSeat,evaluate,click,waitUntil,post}=room;
    for(const seat of seats){
      const ids=['party-2','party-5'].map(s=>seat.id+'-'+s);
      const choice={command:'choose-partial-preview',playerId:seat.id,gymId,pokemonIds:ids,requestId:'hide-'+seat.id};
      if(seat.id==='blue'){
        await post('player-teams',seats[0],choice,{status:403});
        await switchBrowserSeat(seat,battlePage);
        await evaluate('state.liveRefereeCollapsed=true;render()');
        for(const id of ids)await click('[data-partial-pokemon="'+id+'"]');
        await click('[data-confirm-partial]');
        await waitUntil("currentPrivateGameplayView().partialPreview.trainers.find(row=>row.playerId==='blue').ready");
        await room.pauseBrowser();
      }else{
        await post('player-teams',seat,choice);
        assert.ok((await post('player-teams',seat,choice,{expectedVersion:0})).duplicate);
      }
    }
    await switchBrowserSeat(seats[0],battlePage);
  }
  function checkPreview(view){
    for(const row of view.public.trainers){
      if(blind)assert.equal(row.team,null);
      else{
        assert.equal(row.team.length,4);
        assert.ok(row.team.every(slot=>slot.species&&!slot.pokemonRecordId&&!slot.setSnapshot&&!['Gible','Squirtle'].includes(slot.species)));
      }
    }
  }
  async function preview(room){
    const {read,seats,post,evaluate,click,waitUntil,switchBrowserSeat,seat}=room;
    const leadApi=require('../open-leads');
    const blue=seat('blue');
    await switchBrowserSeat(blue,battlePage);
    if(blind){
      assert.equal(await evaluate("getUsableEffectsForContext({playerId:'blue',definitionId:'parting-shot'}).groups.length"),0);
      const version=read().version;
      await post('provisional-declarations',blue,{declaringPlayerId:'blue',inventoryRecordId:'swap',effectContractId:'parting-shot',
        claimKey:'blind',declarationId:'blind-swap',draftSelections:{}},{status:409});
      assert.equal(read().version,version);
    }else{
      await evaluate("claimProvisionalEffect({playerId:'blue',inventoryRecordId:'swap',effectContractId:'parting-shot'})");
      for(const id of ['blue-bench','blue-party-2','blue-party-5'])
        assert.equal(await evaluate("document.querySelector('[data-parting-choice="+id+"]')?.disabled"),true,id);
      await room.capturePreview('swap');
      assert.equal(await evaluate("document.querySelector('.live-referee-context-progress strong').textContent.trim()"),'Pending');
      assert.doesNotMatch(await evaluate("els.liveRefereeColumn.innerText"),/response priority complete|ready to finalize/i);
      const illegal=require('../parting-shot-authority').selection(read(),{playerId:'blue',outgoingPokemonId:'blue-party-2',incomingPokemonId:'blue-spare'});
      assert.match(illegal.reason,/revealed/);
      await click('[data-parting-choice=blue-party-3]');
      await click('[data-parting-choice=blue-spare]');
      await evaluate(`for(const [key,value] of Object.entries({ability:'Synchronize',move0:'Teleport'})){
        const input=document.querySelector('[data-parting-set="'+key+'"]');input.value=value;input.dispatchEvent(new Event('input',{bubbles:true}));}`);
      const root=await evaluate('confirmProvisionalDeclaration()');
      assert.ok(root?.payload?.serverRefereeOwned);
      await room.pauseBrowser();
      await settle(room,root.id);
      await switchBrowserSeat(blue,battlePage);
      await evaluate("state.liveRefereeCollapsed=false;liveRefereeSetScreen('play');render()");
      await click('[data-parting-reconfirm]');
      await waitUntil("!pendingTeamCommand && !document.querySelector('[data-parting-reconfirm]')");
      assert.equal(locked(room,'blue').lockedSlots[3].pokemonRecordId,'blue-spare');
      const publicView=(await room.viewAs(seat('green'))).public.trainers.find(t=>t.id==='blue');
      assert.deepEqual(publicView.team.map(s=>s.species),['Bulbasaur','Magikarp','Abra','Rattata']);
    }
    await switchBrowserSeat(seats[0],battlePage);
    await click('[data-open-lead-selection]');
    await waitUntil("currentPrivateGameplayView()?.openLeads?.trainers?.length===5");
    for(const p of seats){
      if(p!==seats[0])await switchBrowserSeat(p,battlePage);
      await evaluate("state.liveRefereeCollapsed=false;liveRefereeSetScreen('play');renderLiveRefereePanel()");
      assert.equal(await evaluate('document.querySelectorAll("[data-open-lead-pick]").length'),6);
      assert.equal(await evaluate('document.querySelector(".live-referee-context-progress strong").textContent.trim()'),seats.indexOf(p)+' / 5');
      const id=p.id==='blue'&&!blind?'blue-spare':p.id+'-party-5';
      await click('[data-open-lead-pick="'+id+'"]');
      if(p===seats[0])await room.capturePreview('lead');
      await click('[data-open-lead-confirm]');
      await waitUntil("currentPrivateGameplayView()?.openLeads?.trainers?.find(t=>t.playerId===activePlayer().id)?.ready");
      assert.equal(leadApi.record(read()).choices[p.id],id);
      if(p!==seats.at(-1)){
        const rival=leadApi.project(read(),seats.at(-1).siteUserId);
        assert.deepEqual(rival.leads,[]);
        assert.ok(rival.trainers.filter(t=>t.ready).every(t=>!t.pool&&!t.selected));
      }
    }
    await switchBrowserSeat(seats[0],battlePage);
    assert.equal(await evaluate('currentPrivateGameplayView().openLeads.leads.length'),5);
    room.t.diagnostic('Five private lead decisions reached joint reveal.');
  }
  async function prepareMatch(room,match){
    if(![match.player1Id,match.player2Id].includes('silver'))return;
    const {post,read,seats,switchBrowserSeat,click,waitUntil}=room;
    const n=Object.keys(locked(room,'silver').adaptiveSelections||{}).length;
    const choice={command:'choose-adaptive-set',gymId,playerId:'silver',battleId:match.id,setIndex:1-n%2,requestId:'loadout-'+n};
    const owner=actor(room,'silver');
    if(!n){
      const before=read();
      assert.notEqual(before.state.pendingBattle.scheduledBattleId,match.id);
      await post('battle-preparation',seats[0],{command:'start-battle',gymId,battleId:match.id,requestId:'early'},{status:409});
      assert.equal(read().version,before.version);
      await post('player-teams',seats[0],choice,{status:403});
      await switchBrowserSeat(owner,battlePage);
      await click('[data-adaptive-select="1"]');
      await waitUntil("!pendingTeamCommand && Object.keys(currentPhaseTeams().silver.adaptiveSelections||{}).length===1");
    }else{
      await post('player-teams',owner,choice);
      assert.ok((await post('player-teams',owner,choice,{expectedVersion:0})).duplicate);
    }
    assert.equal(locked(room,'silver').adaptiveSelections[match.id].setIndex,choice.setIndex);
    await switchBrowserSeat(seats[0],battlePage);
    assert.equal(await room.evaluate("Boolean(currentPhaseTeams().silver.adaptiveSelections)"),false);
  }
  async function checkMatch({read,viewAs,spectator},match,result){
    const game=read(),started=game.battlePreparationReceipts.filter(r=>r.gymId===gymId&&r.lineups);
    assert.equal(started.filter(r=>r.battleId===match.id).length,1);
    const visible=new Set(started.flatMap(r=>Object.keys(r.lineups)));
    for(const side of ['player1','player2']){
      const id=match[side+'Id'],lead=game.openLeadLedger[gymId].choices[id];
      assert.equal(result[side+'Pokemon'][0].pokemonId,lead);
      assert.equal(started.find(r=>r.battleId===match.id).lineups[id][0],lead);
    }
    for(const row of (await viewAs(spectator)).public.trainers){
      assert.equal(row.team?.length||0,visible.has(row.id)?6:blind?0:4);
      assert.ok((row.team||[]).every(s=>!s.setSnapshot&&!s.adaptiveSets&&!s.pokemonRecordId));
    }
  }
  return {...base,marker:'five-trainer-'+mode,opening:context=>base.opening(context,[mode,'open-leads']),
    play,configureDraft,sabotage,checkPreview,prepareMatch,checkMatch};
};

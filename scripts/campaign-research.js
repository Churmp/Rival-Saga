'use strict';
const assert=require('node:assert/strict');
const johto=require('./five-trainer-johto');
const classes=require('../class-ability-source');
const research=require('../class-ruin-research');
const shards=require('../perk-lucky-shards');
const player=(s,id)=>s.players.find(p=>p.id===id);
const inventory=(s,id)=>player(s,id).inventory;
const key='Johto:G1';
const live="state.liveRefereeCollapsed=false;liveRefereeSetScreen('play');renderLiveRefereePanel()";

function prepareHandoff(s,now){
  player(s,'gold').trainerClass=s.classStateByPlayerId.gold.className='Ruin Maniac';
  s.perkSystem={assignments:[
    {playerId:'gold',id:'native-lucky',perkId:'lucky-break',status:'active'},
    {playerId:'silver',id:'research',perkId:'master-class',masterClassAbilityId:'ruin-maniac.field-research',status:'active'},
    {playerId:'silver',id:'retained-lucky',perkId:'lucky-break',status:'active'}
  ]};
  const reward={gateId:'identity',sliceId:'dual-citizenship',id:'copy-ruins',playerId:'blue',sliceAcceptedAt:now};
  const selection={playerId:'gold',className:'Ruin Maniac',perkId:'lucky-break'};
  const copy=require('../victory-road-class-access').apply({state:{...s,gym:8}},reward,[selection],now);
  Object.assign(s,{doubleMajor:copy.state.doubleMajor,perkSystem:copy.state.perkSystem,players:copy.state.players});
  for(const id of ['gold','blue','silver']){
    for(const color of ['Red','Blue','Green'])for(let i=1;i<=2;i++){
      inventory(s,id).push({id:[id,color,i].join('-'),type:'SHARD',name:color+' Shard',color});
    }
  }
}

prepareHandoff.opening=async({read,play,host,seats,click,waitUntil})=>{
  await waitUntil('!!currentLuckyFind()&&!gymOpeningBusy');
  const owners=[];
  for(let i=0;i<2;i++){
    const {playerId,id}=require('../perk-lucky-find').pending(read());
    owners.push(playerId);
    await play(seats.find(p=>p.id===playerId).siteUserId);
    await click('[data-lucky-find=first]');
    await waitUntil('!perkCommandBusy&&!currentLuckyFind()?.first');
    assert.ok(inventory(read().state,playerId).some(item=>item.id===id+':item'));
  }
  assert.deepEqual(owners.sort(),['blue','gold']);
  await play(host);
};

async function allocate(room,id){
  const {read,seat,post,switchBrowserSeat,evaluate,click,waitUntil}=room;
  const before=read(),offer=research.view(before,id);
  assert.equal(offer?.shards,2,JSON.stringify(offer));
  const levelId=id+'-party-2';
  const body={command:'ruin-research',playerId:id,levelId,moveId:'',move:'',requestId:'wrong-'+id};
  await post('player-teams',seat('silver'),body,{status:403});
  assert.equal(read().version,before.version);
  await switchBrowserSeat(seat(id),{page:'battlePhase',panel:null});
  await evaluate(live);
  await waitUntil("!!document.querySelector('[data-ruin-level]')");
  await evaluate(`(()=>{const el=document.querySelector('[data-ruin-level]');el.value="${levelId}";el.dispatchEvent(new Event('change',{bubbles:true}))})()`);
  await click('[data-ruin-confirm]');
  await waitUntil('!pendingTeamCommand&&!document.querySelector("[data-ruin-level]")');
  const g=read();
  assert.equal(g.ruinResearchChoices.find(r=>r.playerId===id).levelId,levelId);
  assert.ok((await post('player-teams',seat(id),{...body,requestId:g.playerTeamReceipts.at(-1).requestId},{expectedVersion:before.version})).duplicate);
}

async function collect(room){
  const {read,seat,post,switchBrowserSeat,evaluate,click,waitUntil,viewAs,spectator}=room;
  const before=read().state;
  const recipients=[];
  for(let i=0;i<3;i++){
    const event=shards.pending(read().state),id=event.actorPlayerId,stepId=event.payload.stepId;
    recipients.push(id);
    const enter=async()=>{
      await switchBrowserSeat(seat(id),{page:'battlePhase',panel:null});
      await evaluate(live);
      return evaluate('currentPrivateGameplayView().luckyShards');
    };
    const grant=await enter();
    assert.equal(grant.colors.length,2);
    const request={command:'lucky-shards',action:'pass',stepId,playerId:id,requestId:'wrong-seat-'+id};
    await post('perk',seat('red'),request,{status:403});
    if(!i){
      const early=await post('perk',seat('blue'),{...request,playerId:'blue',requestId:'early'},{status:409});
      assert.match(early.error,/Shard/);
    }
    const final=id==='silver'?'pass':id==='blue'?'original':'reroll';
    const colors=[...grant.colors];
    if(final!=='pass'){
      await click('[data-shard-index="0"]');
      await waitUntil("!perkCommandBusy&&!!document.querySelector('[data-lucky-shard=original]')");
      const draft=await evaluate('currentPrivateGameplayView().luckyShards');
      for(const other of [spectator,seat('red')])assert.ok(!(await viewAs(other)).private.luckyShards);
      assert.deepEqual(await enter(),draft);
      const held=s=>inventory(s,id).filter(r=>r.type==='SHARD');
      assert.deepEqual(held(read().state),held(before));
      await post('perk',seat(id),{...request,requestId:'stale-'+id},{status:409});
      if(final==='reroll')colors[0]=draft.comparison.color;
    }
    await click('[data-lucky-shard='+final+']');
    await waitUntil("!perkCommandBusy&&!document.querySelector('[data-lucky-shard]')");
    const paid=read(),receipt=paid.perkCommandReceipts.at(-1);
    assert.deepEqual(inventory(paid.state,id).filter(r=>r.sourceType==='class-ruin-research').map(r=>r.color),colors);
    assert.ok((await post('perk',seat(id),{...receipt.selection,requestId:receipt.requestId},{expectedVersion:0})).duplicate);
    assert.equal(read().version,paid.version);
  }
  assert.deepEqual(recipients.sort(),['blue','gold','silver']);
  assert.ok(!shards.pending(read().state));
  room.t.diagnostic('Three private Field Research awards survived competing claims, Lucky Break comparisons, reload and retries.');
}

async function craft(room,id){
  const {read,seat,post,switchBrowserSeat,evaluate,waitUntil,click}=room;
  const before=read(),source=inventory(before.state,id).find(row=>row.sourceType==='class-ruin-research');
  const color=source.color,selector='[data-ruin-workshop='+color+']';
  await switchBrowserSeat(seat(id),{page:'shop',panel:null});
  await waitUntil('!!document.querySelector("'+selector+'")');
  const target={Red:'Earthquake',Blue:'Ice Beam',Green:'Aqua Ring'}[color];
  const [tmId,cleared,visible,preview]=await evaluate(`(()=>{
    const f=document.querySelector('${selector}');f.closest('details').open=true;
    const search=f.querySelector('[data-workshop-search]'),select=f.elements.tm;
    const tm=[...select.options].find(o=>o.text.startsWith('${target} · '));
    const filter=value=>{search.value=value;search.dispatchEvent(new Event('input',{bubbles:true}))};
    select.value=tm.value;
    filter('no matches here');
    const cleared=!select.value&&!f.checkValidity();
    filter(tm.text.split(' · ')[0]);
    select.value=tm.value;
    select.dispatchEvent(new Event('change',{bubbles:true}));
    return [select.value,cleared,!tm.disabled&&!tm.hidden,f.querySelector('output').textContent];
  })()`);
  assert.ok(tmId&&cleared&&visible&&preview);
  const command={command:'ruin-workshop',playerId:id,color,tmId,requestId:'wrong-workshop-'+id};
  await post('player-teams',seat('silver'),command,{status:403});
  await post('player-teams',seat('silver'),{...command,playerId:'silver'},{status:409});
  assert.equal(read().version,before.version);
  if(id==='blue'){
    await evaluate(`state.liveRefereeCollapsed=true;renderLiveRefereePanel();document.querySelector('${selector}').scrollIntoView({block:'center'})`);
    await room.captureReturn('c34-workshop');
  }
  await click(selector+' button[type=submit]');
  await waitUntil("!pendingTeamCommand&&!document.querySelector('"+selector+"')");
  const done=read(),bag=inventory(done.state,id);
  const spent=inventory(before.state,id).filter(row=>row.color===color&&row.type==='SHARD').slice(0,3);
  assert.ok(spent.some(row=>row.id===source.id));
  assert.ok(spent.every(row=>!bag.some(i=>i.id===row.id)));
  assert.equal(bag.filter(i=>i.type==='SHARD').length,5);
  const tms=bag.filter(i=>i.sourceType==='ruin-workshop');
  assert.equal(tms.length,1);
  assert.equal(tms[0].catalogId,tmId);
  assert.equal(tms[0].name,target);
  assert.ok((await post('player-teams',seat(id),{...command,requestId:done.playerTeamReceipts.at(-1).requestId},{expectedVersion:0})).duplicate);
  await post('player-teams',seat(id),{...command,requestId:'spent-'+id},{status:409});
  assert.equal(read().version,done.version);
  return tms[0].id;
}

async function throughShopping(room,beforeCollection){
  const {read,post,seats,advance,switchBrowserSeat,timing}=room;
  const seat=room.seat=id=>seats.find(p=>p.id===id);
  assert.equal(classes.forAbility(read().state,'blue','ruin-maniac.workshop')?.kind,'secondary');
  assert.ok(!classes.forAbility(read().state,'silver','ruin-maniac.workshop'));
  await room.pauseBrowser();
  for(let i=0;i<16;i++){
    const turn=timing.actionDecisionContext(read().state),who=seat(turn.currentPlayerId);
    if(turn.actionNumber<=2)await johto.retrieve({read,post,seat:who,turn});
    else await room.performCenterVisit(who,room.reserveVisit(who,turn.actionNumber,'research-'+i));
  }
  assert.ok(timing.actionDecisionContext(read().state).allComplete);
  await room.resumeBrowser();
  await advance('Start Battle Phase','battle','teamBuild');
  await room.lockAndRevealTeams(key,0,johto.build);
  await advance('Begin Rival Battles','battle','rivalBattles');
  await room.reportRoundRobin((a,b)=>a<b);
  await advance('Begin Gym Payout','battle-results','gymPayout');
  await room.resolveSage();
  await allocate(room,'blue');
  const premature=await post('gym-payment',seats[0],{command:'pay',gymKey:key,requestId:'early-pay'},{status:409});
  assert.match(premature.error,/Ancient Power/);
  await allocate(room,'gold');
  await switchBrowserSeat(seats[0]);
  const g=read(),battles=g.state.battleRecords.filter(b=>b.series==='Johto');
  const paid=await room.settleGym(key,battles,seats.map(p=>p.id),g);
  const receipt=read().gymPayments.receipts.find(r=>r.paymentId===paid.paymentId);
  assert.ok((await post('gym-payment',seats[0],{command:'pay',gymKey:key,requestId:receipt.requestId},{expectedVersion:g.version})).duplicate);
  if(beforeCollection)await beforeCollection(room);
  await collect(room);
  await switchBrowserSeat(seats[0]);
  await advance('Begin Victory Road','battle-results','victoryRoad');
  await room.collectRewards(paid,1);
  await advance('Begin Shopping','shop','shopping');
  return paid;
}

async function play(room){
  const paid=await throughShopping(room);
  const {read,advance,switchBrowserSeat,seat}=room;
  const products={blue:await craft(room,'blue'),gold:await craft(room,'gold')};
  await advance('End Shopping','shop','endGym');
  await advance('Start Gym 2','start','preGym');
  await room.open();
  await room.evaluate('(async()=>{openPhaseAdvanceConfirm();await confirmPhaseAdvance()})()');
  await room.waitUntil("!gymOpeningBusy&&!!document.querySelector('[data-lucky-find=compare]')");
  await room.click('[data-lucky-find=compare]');
  await room.waitUntil("!perkCommandBusy&&!!document.querySelector('[data-lucky-find=reroll]')");
  await room.click('[data-lucky-find=reroll]');
  await room.waitUntil('!perkCommandBusy&&!currentLuckyFind()');
  await room.waitUntil("state.openingFlow?.stage==='pre-gym'&&!gymOpeningBusy");
  await room.prepareWeightedGym('Johto:G2',paid,null);
  await switchBrowserSeat(seat('blue'),{page:'actionPhase',panel:null});
  const s=read().state;
  assert.equal(s.gym,2);
  assert.ok(!classes.forAbility(s,'blue','ruin-maniac.workshop'));
  assert.ok(!require('../perk-runtime').sources(s,'blue','lucky-break').length);
  assert.ok(classes.forAbility(s,'gold','ruin-maniac.workshop'));
  assert.ok(classes.forAbility(s,'silver','ruin-maniac.field-research'));
  for(const [id,tm] of Object.entries(products)){
    assert.equal(inventory(s,id).filter(i=>i.id===tm).length,1);
    assert.equal(s.pokemonRecords.find(p=>p.id===id+'-party-2').effectBuffs.filter(b=>b.sourceType==='class-ruin-research'&&b.status==='active').length,1);
  }
  room.t.diagnostic('Two Workshop conversions spent exact Shards. The copied Class and Perk expired while both permanent Levels and TMs survived.');
}
module.exports={marker:'five-trainer-research',prepareHandoff,play,throughShopping,sabotage:require('./campaign-crossing')(false).sabotage};

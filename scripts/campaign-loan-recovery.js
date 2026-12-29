'use strict';

const assert=require('node:assert/strict');
const chaos=require('./campaign-chaos');
const loans=require('./campaign-loans');
const waiver=require('./campaign-waiver');
const {player,record,token}=require('./campaign-hostile-interactions').helpers;
const id='green-spare';
const pending=s=>s.interactionEvents.find(e=>e.sourceType==='vulture-choice'&&e.status==='open');
const live="state.liveRefereeCollapsed=false;liveRefereeSetScreen('play');renderLiveRefereePanel()";

function prepare(game){
  waiver.prepare(game);
  const s=game.state;
  for(const playerId of ['blue','silver']){
    s.perkSystem.assignments.push({id:'scavenge-'+playerId,playerId,perkId:'vulture',status:'active',series:s.series,gym:1});
  }
  const p=record(s,id);
  p.effectBuffs=[{id:'cert',type:'badgeReduction',amount:1,label:'Battle Certification'},
    {id:'move',type:'moveGrant',mode:'specific-moves',moveNames:['Psystrike'],pokemonRecordId:id,label:'Move: Psystrike'},
    {id:'ability',type:'abilityGrant',abilityName:'Levitate',label:'Ability: Levitate'}]
    .map(buff=>({...buff,id:'loan-'+buff.id,status:'active',duration:'permanent',clearable:true}));
  p.buffs=p.effectBuffs.map(b=>b.label);
  player(s,'gold').inventory.push({id:'second-candy',name:'Rare Candy',type:'TOKEN',tokenDefinitionId:'rare-candy'});
  player(s,'silver').inventory.push({id:'erase',name:'Clear Smog',type:'TOKEN',tokenDefinitionId:'clear-smog'});
}

async function opening(context){
  await chaos.opening({...context,afterCut:async()=>{
    const {read,login,evaluate,click,waitUntil}=context;
    for(let i=0;i<2;i++){
      const s=read().state,event=pending(s);
      assert.ok(event);
      await login(player(s,event.payload.playerId).siteUserId);
      await evaluate(live);
      await click('[data-recovery-command=pass]');
      await waitUntil('!vultureChoiceFlights.size');
    }
    assert.ok(!pending(read().state));
  }});
}

function checkTraits(s,expected){
  const target=record(s,id),options={pokemonRecord:target};
  const rules=require('../server-team-rules').createAccess(s);
  assert.equal(rules.legalMoveOptionsForPokemon(target,player(s,target.trainerId),options).some(m=>m.name==='Psystrike'),expected);
  assert.equal(rules.teambuilderAbilityOptionsForPokemon(target,options).includes('Levitate'),expected);
}

function checkLoss(s){
  const target=record(s,id);
  assert.equal(s.pokemonRecords.filter(p=>p.id===id).length,1);
  const buffs=target.effectBuffs.filter(b=>b.id.startsWith('loan-')||b.type==='levelBonus');
  assert.equal(buffs.length,4);
  assert.ok(buffs.every(b=>b.status==='removed'&&b.removedByEffectId));
  assert.equal(new Set(buffs.map(b=>b.removedByEffectId)).size,1);
  assert.ok(!target.buffs.some(label=>buffs.some(b=>b.label===label)));
  assert.ok(record(s,'blue-spare').effectBuffs.some(b=>b.type==='levelBonus'&&b.status==='active'));
  assert.equal(s.rosterLoans.find(l=>l.pokemonId===id).originalLenderId,'green');
  if(target.status==='Active')checkTraits(s,false);
}

async function beforeFourth(room){
  await waiver.helpers.beforeFourth(room);
  const target={targetPlayerId:'gold',targetPokemonId:id};
  await token(room,'gold','second-candy',target);
  const trained=record(room.read().state,id);
  checkTraits(room.read().state,true);
  assert.ok(trained.effectBuffs.some(b=>b.type==='levelBonus'&&b.status==='active'));
  const event=await token(room,'silver','erase',target);
  assert.equal(event.resolution,'resolved');
  checkLoss(room.read().state);
  room.t.diagnostic('Clear Smog removed Certification, injected traits and the new Level from one borrowed Abra. Its twin kept its Candy.');
}

async function claimRoster(room){
  const capture=room.captureWaiver;
  room.captureWaiver=async()=>{
    const labels=await room.evaluate(`[...document.querySelectorAll('[data-waiver-pokemon]')].map(el=>[
      el.dataset.waiverPokemon,el.querySelector('strong').textContent,el.querySelector('.recovery-training')?.textContent])`);
    assert.deepEqual(labels.find(r=>r[0]===id)?.slice(1),['Abra · Copy 2','No training buffs']);
    assert.equal(labels.find(r=>r[0]==='blue-spare')?.[2],'+1 Level');
    await capture();
  };
  await waiver.claimRoster(room);
  if(room.read().state.gym!==4)return;
  const {read,seat,post,switchBrowserSeat,evaluate,click,waitUntil,pauseBrowser,seats}=room;
  const before=read(),event=pending(before.state);
  checkLoss(before.state);
  assert.deepEqual(event.payload.releasedIds,[id]);
  const first=event.payload.playerId,other=first==='blue'?'silver':'blue';
  const attempt=(playerId,requestId,pokemonId=id)=>({command:'claim',playerId,activityId:event.id,requestId,pokemonId});
  const show=async actor=>{
    await switchBrowserSeat(seat(actor),{page:'victoryRoad',panel:null});
    await evaluate(live);
    await waitUntil("!!document.querySelector('[data-vulture-pokemon=green-spare]')");
    const text=await evaluate("document.querySelector('[data-vulture-pokemon=green-spare]').innerText");
    assert.match(text,/Abra · Copy 2/);
    assert.match(text,/No training buffs/);
    assert.match(text,/Returns to Green · 1 Gym left/);
    assert.equal(await evaluate("!!document.querySelector('[data-vulture-pokemon=blue-spare]')"),false);
  };
  await pauseBrowser();
  await post('vulture-choice',seat(other),attempt(other,'jump-queue'),{status:409});
  await post('vulture-choice',seat(first),attempt(first,'already-claimed','blue-spare'),{status:409});
  assert.equal(read().version,before.version);
  await show(first);
  await room.captureRecovery();
  await click('[data-vulture-pokemon=green-spare]');
  await waitUntil('!vultureChoiceFlights.size');
  const won=read(),fee=player(before.state,first).balance;
  assert.equal(record(won.state,id).trainerId,first);
  assert.equal(player(won.state,first).balance,fee-2000);
  assert.ok(!pending(won.state));
  checkLoss(won.state);
  await pauseBrowser();
  const receipt=won.vultureReceipts.at(-1);
  assert.ok((await post('vulture-choice',seat(first),attempt(first,receipt.id),{expectedVersion:0})).duplicate);
  await post('vulture-choice',seat(other),attempt(other,'already-taken'),{status:409});
  assert.equal(read().version,won.version);
  const undo=won.undoFoundation.decisions.findLast(d=>d.type==='undoVulture'&&d.status==='available');
  await post('undo',seats[0],{command:'undo',decisionId:undo.id,requestId:'undo-vulture'});
  const reversed=read().state;
  assert.equal(player(reversed,first).balance,fee);
  assert.deepEqual(record(reversed,id),record(before.state,id));
  assert.equal(pending(reversed).payload.playerId,first);
  for(const actor of [first,other]){
    await show(actor);
    await click('[data-recovery-command=pass]');
    await waitUntil('!vultureChoiceFlights.size');
  }
  assert.ok(!pending(read().state));
  assert.equal(record(read().state,id).status,'Released');
  await switchBrowserSeat(seats[0]);
}

async function recover(room,who,key){
  await waiver.helpers.recover(room,who,key);
  const {read,post}=room;
  const before=read();
  if(who.id==='gold'){
    const target=record(before.state,id);
    assert.deepEqual([target.status,target.trainerId,target.ownerId],['Active','gold','gold']);
    checkLoss(before.state);
  }
  await post('pokemon-center',who,{command:'restore',playerId:who.id,pokemonId:id,requestId:key+'-stale'},{status:409});
  assert.equal(read().version,before.version);
}

async function play(room){
  await loans.play({...room,beforeFourth,bringLoans:waiver.helpers.bringLoans,recover});
  const s=room.read().state;
  checkLoss(s);
  assert.equal(record(s,id).trainerId,'green');
  room.t.diagnostic('Vulture retry, correction, two passes and Center recovery preserved Clear Smog through both returns and payout undo.');
}

module.exports={...waiver,prepare,opening,claimRoster,play};

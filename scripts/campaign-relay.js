'use strict';

const assert=require('node:assert/strict');
const campaign=require('./campaign-hostile-interactions');
const {player,record,token,settle}=campaign.helpers;
const classes=require('../class-ability-source');
const effects=require('../token-control-effects');
const insurance=require('../insurance-policy');
const id='red-evolving';
const target={targetPlayerId:'red',targetPokemonId:id};
const current=s=>s.interactionEvents.find(e=>e.status==='open'&&e.payload?.teleportReturn);
const delays=s=>s.delayedEffects.filter(r=>r.type==='teleport');
const live="state.liveRefereeCollapsed=false;liveRefereeSetScreen('play');renderLiveRefereePanel()";

function prepare(game){
  campaign.prepare(game);
  const s=game.state;
  s.pokemonRecords.push({...structuredClone(record(s,'red-bench')),id,moves:['Teleport']});
  for(const [playerId,perkId] of [['silver','derek-magician'],['red','quick-guard']]){
    s.perkSystem.assignments.push({id:playerId+'-'+perkId,playerId,perkId,status:'active',series:s.series,gym:1});
  }
  for(const [p,key,name,tokenDefinitionId] of [['gold','relay-theft','Steal','steal-token'],
    ['blue','devolve-relay','Devolve','devolve-token'],['blue','safety','Safeguard','safeguard']]){
    player(s,p).inventory.push({id:key,type:'TOKEN',name,tokenDefinitionId});
  }
}
async function evolve(room,species){
  const {read,seat,switchBrowserSeat,evaluate,click,waitUntil,pauseBrowser,post}=room;
  await switchBrowserSeat(seat('red'),{page:'playerHub',panel:'sheet'});
  await evaluate("window.confirm=()=>true;renderPokemonPanel(activePlayer())");
  await click('.pokemon-row[data-pokemon-id="'+id+'"]');
  await click('#pokemonActionMenu [data-action=evolve]');
  await click('.evolution-option[data-name="'+species+'"]');
  await waitUntil('findPokemonRecord("'+id+'").name==="'+species+'"');
  await pauseBrowser();
  const g=read(),mon=record(g.state,id);
  assert.equal(mon.currentSpecies,species);
  assert.equal(mon.trainerId,'red');
  const requestId=g.rosterReceipts.find(r=>r.fingerprint===JSON.stringify(['evolve','red',id,species])).id;
  assert.ok((await post('roster',seat('red'),{command:'evolve',playerId:'red',pokemonId:id,targetSpecies:species,requestId},{expectedVersion:0})).duplicate);
}

async function onThirdOpening(room){
  const {read,t}=room;
  const result=await token(room,'gold','relay-theft',target,{responses:[{playerId:'silver',paymentSource:'derek-magician'}]});
  assert.equal(result.resolution,'delayed');
  assert.equal(delays(read().state)[0].dueAt.gym,4);
  await evolve(room,'Kadabra');
  await token(room,'blue','devolve-relay',target);
  const mon=record(read().state,id);
  assert.equal(mon.currentSpecies,'Kadabra');
  assert.equal(mon.temporarySpeciesOverlay?.speciesName,'Abra');
  await token(room,'blue','safety',{targetPlayerId:'blue'});
  assert.ok(effects.playerHasActiveSafeguard(read().state,'blue','itemSteal'));
  t.diagnostic('Silver delayed Steal with Derek Magician. Red evolved Abra. Devolve temporarily restored Abra over Kadabra, and Blue activated Safeguard.');
}

async function inspectReturn(room,species){
  const {read,seat,switchBrowserSeat,evaluate,t}=room;
  const s=read().state,e=current(s),rows=delays(s);
  assert.ok(e,JSON.stringify(rows.map(r=>[r.status,r.resolutionReason])));
  assert.equal(e.payload.teleportOriginalEventId,rows[0].parentEffect.id);
  assert.equal(e.payload.targetPokemonId,id);
  assert.equal(e.id,rows.at(-1).returnInteractionEventId);
  assert.equal(s.interactionEvents.filter(row=>row.status==='open').length,1);
  await switchBrowserSeat(seat('red'),{page:'actionPhase',panel:null});
  await evaluate(live);
  const text=await evaluate("els.liveRefereePanel.innerText");
  await room.captureReturn('c31-'+s.gym);
  t.diagnostic(text.split('\n').find(line=>line.includes('returns'))||text.slice(0,160));
  assert.match(text,s.gym===4?/returns from Gym 3 after Teleport/i:/returns from Gym 3 after 2 Teleports/i);
  assert.ok(text.includes(species),text.slice(0,450));
  assert.ok(!text.includes(id));
  return e;
}

async function onFourthOpening(room){
  const {read,click,evaluate,waitUntil,pauseBrowser,t}=room;
  const s=read().state;
  assert.equal(s.gym,4);
  assert.ok(!effects.playerHasActiveSafeguard(s,'blue','itemSteal'));
  const mon=record(s,id);
  assert.equal(mon.currentSpecies,'Kadabra');
  assert.ok(!mon.temporarySpeciesOverlay,'Devolve must expire before the first Action Phase return.');
  const e=await inspectReturn(room,'Kadabra');
  assert.ok(await evaluate("!!document.querySelector('[data-quick-guard]')"));
  const selector='[data-emergency-escape=emergency-escape-teleport]';
  assert.match(await evaluate("document.querySelector('"+selector+"')?.innerText||''"),/1,750/);
  await click(selector);
  await waitUntil("state.interactionEvents.some(e=>e.status==='open'&&e.responses.some(r=>r.paymentSource==='emergency-escape-teleport'))");
  await pauseBrowser();
  assert.equal((await settle(room,e.id)).resolution,'delayed');
  const after=read().state;
  assert.equal(player(s,'red').balance-player(after,'red').balance,1750);
  assert.deepEqual(delays(after).map(r=>[r.status,r.result||'',r.dueAt.gym]),[['resolved','delayedAgain',4],['pending','',5]]);
  assert.equal(insurance.available(after,'red').length,1);
  assert.equal(delays(after)[1].consumptionEventId,delays(s)[0].parentEffect.id);
  t.diagnostic('Temporary Mystic delayed the return for $1,750 with Quick Guard available. Insurance stayed unused.');
  await evolve(room,'Alakazam');
}

async function play(room){
  Object.assign(room,{onThirdOpening,onFourthOpening});
  const paid=await campaign.play(room);
  const {read,post,seat,seats,prepareWeightedGym,evaluate,pauseBrowser,switchBrowserSeat,t}=room;
  const gymKey='Kanto:G5';
  await pauseBrowser();
  await post('player-teams',seat('blue'),{command:'casting-call',playerId:'blue',abilityId:'ranger.field-experience',
    retain:false,gymId:gymKey,requestId:'cast-fifth'});
  const advance=(command,key)=>post('opening-flow',seats[0],{command,gymKey,profile:'weighted',auto:true,requestId:'fifth-'+key});
  await advance('start','start');
  for(let i=0;i<8&&read().openingFlowLedger.stage!=='pre-gym';i++){
    if(read().openingFlowLedger.stage==='gym-start'&&!require('../class-bully').blocks(read().state,'green','silver'))
      await post('player-teams',seat('silver'),{command:'bully',playerId:'silver',targetId:'green',gymId:gymKey,requestId:'bully-fifth'});
    await advance('advance',i);
  }
  await prepareWeightedGym(gymKey,paid);
  const s=read().state;
  assert.ok(classes.forClass(s,'red','Sage')&&!classes.forClass(s,'red','Mystic'));
  assert.equal(insurance.available(s,'red').length,1);
  const e=await inspectReturn(room,'Alakazam');
  assert.equal(await evaluate("!!document.querySelector('[data-emergency-escape]')"),false);
  await pauseBrowser();
  await settle(room,e.id,{protect:[['insurance',[id]]]});
  const end=read().state;
  assert.equal(insurance.available(end,'red').length,0);
  assert.equal(record(end,id).trainerId,'red');
  assert.equal(record(end,id).currentSpecies,'Alakazam');
  assert.equal(end.pokemonRecords.filter(p=>p.id===id).length,1);
  assert.equal(end.tokenConsumptions.filter(r=>r.tokenId==='relay-theft').length,1);
  assert.deepEqual(delays(end).map(r=>r.status),['resolved','resolved']);
  assert.equal(end.log.filter(r=>r.type==='teleport-return').length,2);
  assert.equal(end.interactionEvents.filter(e=>e.status==='open').length,0);
  await switchBrowserSeat(seat('red'),{page:'playerHub',panel:'sheet'});
  assert.equal(await evaluate('findPokemonRecord("'+id+'").currentSpecies'),'Alakazam');
  t.diagnostic('Sage returned, Mystic disappeared and renewed Insurance protected Alakazam from the original Steal.');
}
module.exports={...campaign,marker:'five-trainer-relay',prepare,play};

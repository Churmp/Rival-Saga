'use strict';
const assert=require('node:assert/strict');
const base=require('./campaign-loans');
const {record,player,token,settle}=require('./campaign-hostile-interactions').helpers;
const targets={silver:'blue-spare',gold:'green-spare'};
function prepare(game){
  base.prepare(game);
  for(const [owner,name,tokenDefinitionId] of [['green','Substitute','substitute'],['blue','Immunity','immunity']])
    player(game.state,owner).inventory.push({name,tokenDefinitionId,type:'TOKEN',id:'waiver-'+owner});
}
const active=(s,owner)=>s.pokemonRecords.filter(p=>p.trainerId===owner&&p.status==='Active'&&p.rosterType==='Active');
const fish=(s,owner)=>active(s,owner).find(p=>p.name==='Magikarp').id;
async function beforeFourth(room){
  await token(room,'green','waiver-green',{targetPlayerId:'green',targetPokemonId:fish(room.read().state,'green')});
}
function bringLoans(state,seat,slots){
  const loan=active(state,seat.id).find(p=>Object.values(targets).includes(p.id));
  if(loan)slots[slots.length-1]={pokemonRecordId:loan.id,ability:'Synchronize',moves:['Teleport'],evs:{atk:252,spe:252}};
  return slots;
}
async function claimRoster(room){
  const {read,seats,switchBrowserSeat,click,evaluate,waitUntil,pauseBrowser}=room;
  if(read().state.gym===3)return base.claimRoster(room);
  room.seat=id=>seats.find(s=>s.id===id);
  const red=room.seat('red'),s=read().state;
  const choices={...targets,green:fish(s,'green'),blue:fish(s,'blue')};
  await switchBrowserSeat(red,{page:'victoryRoad',panel:null});
  await click('[data-vr-saved]');
  await waitUntil('!!document.querySelector("[data-release-confirm]")');
  for(const [owner,id] of Object.entries(choices)){
    await click('[data-release-trainer="'+owner+'"]');
    const selector='[data-release-pokemon="'+id+'"]';
    if(targets[owner])assert.match(await evaluate('document.querySelector('+JSON.stringify(selector)+').textContent'),/1 Gym left/);
    await click(selector);
  }
  await click('[data-release-confirm]');
  await waitUntil('state.interactionEvents.some(e=>e.sourceType==="victory-road-hostile"&&e.status==="open")');
  await pauseBrowser();
  const event=read().state.interactionEvents.find(e=>e.status==='open'&&e.sourceType==='victory-road-hostile');
  const pending=await settle(room,event.id,{responses:[{playerId:'blue',inventoryRecordId:'waiver-blue'}]});
  assert.deepEqual(pending.payload.waiverPlan.released.map(p=>p.pokemonId).sort(),Object.values(targets).sort());
  await switchBrowserSeat(red,{page:'victoryRoad',panel:null});
  await evaluate('state.liveRefereeCollapsed=false;liveRefereeSetScreen("play");renderLiveRefereePanel()');
  await waitUntil('!!document.querySelector("[data-waiver-confirm]")');
  assert.equal(await evaluate("document.querySelector('.live-referee-context-progress strong').textContent"),'Pending');
  for(const [holder,lender] of [['gold','Green'],['silver','Blue']]){
    const selector='[data-waiver-pokemon="'+targets[holder]+'"]';
    const text=await evaluate('document.querySelector('+JSON.stringify(selector)+').textContent');
    assert.ok(text.includes('Returns to '+lender+' · 1 Gym left'),text);
  }
  await click('[data-waiver-pokemon="blue-spare"]');
  await room.captureWaiver();
  await click('[data-waiver-confirm]');
  await waitUntil('!document.querySelector("[data-waiver-confirm]")');
  await switchBrowserSeat(seats[0]);
  const after=read().state;
  assert.equal(record(after,'blue-spare').trainerId,'red');
  assert.equal(record(after,'green-spare').status,'Released');
  assert.equal(record(after,'green-spare').rosterStatus,'released');
  assert.equal(record(after,'green-spare').ownerId,'gold');
  assert.deepEqual(after.moneyLedger.filter(r=>r.sourceType==='insurance-fraud'&&r.gym===4).map(r=>[r.playerId,r.amount]),[['silver',3000]]);
  for(const id of ['green','blue'])assert.equal(fish(after,id),choices[id]);
}
async function recover(room,who,key){
  const {read,switchBrowserSeat,post,evaluate,click,waitUntil,pauseBrowser}=room;
  if(who.id==='silver'){
    await post('pokemon-center',who,{command:'restore',playerId:who.id,pokemonId:'blue-spare',requestId:key+'-taken'},{status:409});
    return;
  }
  if(who.id!=='gold')return;
  await switchBrowserSeat(who,{page:'actionPhase',panel:null});
  await evaluate("state.liveRefereeCollapsed=true;v2SetSelectedActionDestination('pokemon-center');render();document.querySelector('[data-action-preview=pokemon-center]')?.click()");
  await waitUntil("!!document.querySelector('#pokemonCenterRestoreSelect option[value=green-spare]')");
  const label=await evaluate("document.querySelector('#pokemonCenterRestoreSelect option[value=green-spare]').textContent");
  assert.match(label,/Returns to Green · 1 Gym left/);
  await evaluate("document.querySelector('#pokemonCenterRestoreSelect').value='green-spare'");
  await click('[data-pokemon-center-restore]');
  await waitUntil("activePokemonCenterSession('gold').restorationUsed&&!actionServiceInProgress");
  await pauseBrowser();
  assert.ok(active(read().state,'gold').some(p=>p.id==='green-spare'));
  assert.equal(record(read().state,'green-spare').rosterStatus,'active');
  room.t.diagnostic('Substitute and Immunity saved both Magikarp. Red claimed one loan, Gold restored the other.');
}
module.exports={...base,marker:'five-trainer-waiver',prepare,claimRoster,
  helpers:{bringLoans,beforeFourth,recover},
  rosterReward:(key,id)=>base.rosterReward(key,id)||key==='Kanto:G4'&&id==='red'&&'waiver-claim',
  play:room=>base.play({...room,bringLoans,beforeFourth,recover})};

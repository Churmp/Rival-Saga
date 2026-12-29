'use strict';

const assert=require('node:assert/strict');
const timing=require('../provisional-declaration-runtime');

// Resume from a disposable, settled Gym 9. After setup all mutations go
// through the signed-in browser or the production commands it calls.
module.exports=async function nextSeries({gameId,store,file,first,host,click,login,open,evaluate,waitUntil,reloadProduction,baseUrl,overflow,rehearsal=false,seedLoans,prepareHandoff}){
 const read=()=>store.read(file),game=read(),s=game.state,seats=s.players;
 const from='Kanto:G9',gymKey='Johto:G1',now='2026-12-26T12:00:00Z';
 Object.assign(s,{seriesOrder:['Kanto'],gym:9,currentPhase:'shop',phase:'shop',seriesChoiceRequired:false,
  phaseState:{[from]:{currentPhase:'shop',flowState:'endGym'}},classWindow:{gymKey:from,status:'complete'},
  openingFlow:{gymKey:from,stage:'complete',modifierLoad:0},
  seriesSettlements:{Kanto:{resultIds:['r9'],battleIds:[],placements:[]}},
  gymResults:[{id:'r9',key:from,series:'Kanto',gym:9,finalizedAt:now}],
  seriesCarryoverChoices:{Kanto:{}},actionPhaseState:{selections:{}}});
 game.classWindowLedger={gymKey:from,status:'complete',entries:[],receipts:[]};
 game.openingFlowLedger={gymKey:from,stage:'complete',receipts:[],history:[],generation:{instances:[]}};
 game.victoryRoad={rolls:seats.map(p=>({series:'Kanto',gym:9,playerId:p.id,resultId:'r9',stage:'completed'}))};
 if(rehearsal)Object.assign(game.victoryRoad,{schemaVersion:1,events:[],entitlements:[],forfeitures:[]});
 for(const [index,p] of seats.entries()){
  Object.assign(p,{badgePoints:8,badgePurchasesThisSeries:2,legacyTicketPurchasesThisSeries:1,sagaPoints:index+5,
   inventory:[{id:'ticket-'+p.id,type:'TICKET',name:'Legacy Ticket'}]});
  Object.assign(s.classStateByPlayerId[p.id],{obtainedGym:5,classAge:5});
  if(rehearsal){
   p.momentum=0;
   for(let i=1;i<=3;i++)p.inventory.push({id:'ticket-'+p.id+'-'+i,type:'TICKET',name:'Legacy Ticket'});
  }
  s.seriesCarryoverChoices.Kanto[p.id]={pokemonIds:s.pokemonRecords.filter(m=>m.trainerId===p.id).slice(0,3).map(m=>m.id)};
 }
 prepareHandoff?.(s,now);
 const paralysis=require('../class-fully-paralyzed'),kept=s.seriesCarryoverChoices.Kanto[first.id].pokemonIds;
 const choices=overflow?.prepare(s);
 seats.find(p=>p.id===first.id).inventory.push(...['selected','spare'].map(id=>({id,type:'ITEM',name:'Leftovers'})));
 const plan={ownerId:seats[1].id,targetId:first.id,due:paralysis.dueGym({...s,gym:8}),
  selected:{pokemon:kept[0],item:'selected'}};
 game.state=paralysis.resolveSelected(s,plan,'final-gym',{},now).state;
 const access=require('../fully-paralyzed-access');
 assert.ok(access.preventsFielding(game.state,s.pokemonRecords.find(p=>p.id===kept[0])));
 // Resume an older save that also scheduled these same copies across the boundary.
 const legacy=game.state.lingeringStatuses.filter(e=>e.sourceEffectId==='final-gym').map(e=>({
  ...e,id:e.id+'-old',sourceEffectId:'old',status:'pending-series',afterSeries:'Kanto',series:'',gym:1,
  persistsAcrossSeries:true,...(e.payload?{payload:{...e.payload,useSeries:'',useGym:1}}:{})
 }));
 game.state.lingeringStatuses.push(...legacy);
 const report={playerId:seats[2].id,gymKey:from,status:'confirmed',activityId:'sound-final',
  targetIds:[kept[0]],hits:[{targetId:kept[0],targetPlayerId:first.id}]};
 game.soundKoReports=[report];
 const silence=require('../class-sound-ko-report').resolve(game,game.state,{
  id:report.activityId,sourceType:'class-trigger',actorPlayerId:report.playerId,
  payload:{classAbility:'sound-ko-silence',tokenId:'sound-ko-silence'}
 },{series:'Kanto',gym:9,phase:'battle-results',seriesOrder:s.seriesOrder,now});
 assert.deepEqual(silence.resultData.affectedRosterInstanceIds,[kept[0]]);
 const reward={id:'late',playerId:first.id,gateId:'format',sliceId:'open-roster',sliceAcceptedAt:now};
 if(!rehearsal)game.state=require('../victory-road-format').apply(game,reward,[],now).state;
 game.state=require('../victory-road-headstart').apply(game.state,{...reward,id:'actions',gateId:'city',sliceId:'headstart'},now).state;
 game.state=require('../victory-road-city').apply(game.state,{...reward,id:'access',gateId:'city',sliceId:'black-market-access'},undefined,now).state;
 if(!seedLoans){
  store.write(file,game);
  await open();
 }
 const cookies=new Map();
 for(const p of seats){
  const login=await fetch(baseUrl+'/api/users/login',{method:'POST',headers:{'content-type':'application/json'},
   body:JSON.stringify({loginId:p.siteUserId,password:'password'})});
  assert.equal(login.status,200);
  cookies.set(p.id,login.headers.get('set-cookie').split(';')[0]);
 }
 const post=async(route,body,status=200,expectedVersion=read().version,seat=first)=>{
  const res=await fetch(baseUrl+'/api/games/'+gameId+'/'+route,{method:'POST',
   headers:{cookie:cookies.get(seat.id),'content-type':'application/json'},body:JSON.stringify({...body,expectedVersion})});
  const result=await res.json();
  assert.equal(res.status,status,route+' '+body.command+' '+(result.error||result.reason));
  return result.duplicate;
 };
 if(seedLoans){
  await seedLoans(game,now,{read,post,write:g=>store.write(file,g)});
  await open();
 }
 const play=async user=>{
  await login(user);
  await evaluate("liveRefereeSetScreen('play');renderLiveRefereePanel()");
 };
 const advance={command:'finalize-series',nextSeries:'Johto',requestId:'enter-johto'};
 if(overflow)await overflow.confirm({choices,post,click,evaluate,waitUntil,seats});
 await post('series-transition',advance);
 assert.ok(await post('series-transition',advance,200,0));
 await reloadProduction(s.marker);
 await play(host);
 const incoming=read().state;
 assert.deepEqual(incoming.seriesOrder,['Kanto','Johto']);
 assert.deepEqual(incoming.seriesStarter.choices.slice().sort(),['Chikorita','Cyndaquil','Totodile']);
 assert.deepEqual(incoming.classStateByPlayerId,s.classStateByPlayerId);
 assert.deepEqual(incoming.seriesSettlements.Kanto,s.seriesSettlements.Kanto);
 assert.equal(incoming.testingTools.freeMode,false);
 const outgoing=seedLoans?game.state:s;
 for(const player of outgoing.players){
  const p=incoming.players.find(p=>p.id===player.id);
  assert.deepEqual([p.badgePoints,p.badgePurchasesThisSeries,p.legacyTicketPurchasesThisSeries],[0,0,0]);
  assert.deepEqual([p.balance,p.sagaPoints,p.inventory],[player.balance,player.sagaPoints,player.inventory]);
 }
 const roll={command:'roll',playerId:first.id,series:'Johto',requestId:'early'};
 await post('series-starter',roll,409);
 await click('[data-class-window=start]');
 for(const [i,p] of seats.entries()){
  await waitUntil('state.classWindow.currentPlayerId==='+JSON.stringify(p.id));
  if(i)await play(p.siteUserId);
  await click('[data-class-window=keep]');
 }
 await waitUntil("state.classWindow.status==='complete'");
 await play(host);
 await post('opening-flow',{command:'start',profile:'weighted',gymKey,requestId:'too-early'},409);
 await post('series-starter',{...roll,playerId:seats[1].id},403);
 await post('series-starter',{...roll,playerId:seats[1].id},409,read().version,seats[1]);
 await post('series-starter',{...roll,name:'Cyndaquil'},400);
 for(const [i,p] of seats.entries()){
  if(i)await play(p.siteUserId);
  await click('[data-series-starter='+p.id+']:not([data-starter-host])');
  await waitUntil('state.seriesStarter.rolls.length==='+String(i+1)+'&&!seriesStarterBusy');
  const receipt=read().seriesStarterReceipts.at(-1);
  assert.equal(receipt.playerId,p.id);
  assert.ok(await post('series-starter',{...roll,playerId:p.id,requestId:receipt.requestId},200,0,p));
  if(i===2)await reloadProduction(s.marker);
 }
 await play(host);
 await evaluate('openPhaseAdvanceConfirm();confirmPhaseAdvance()');
 await prepareHandoff?.opening?.({read,play,host,seats,click,evaluate,waitUntil});
 await waitUntil("state.openingFlow?.gymKey==='Johto:G1'&&state.openingFlow.selectionActions[0]?.applied&&!gymOpeningBusy");
 await click('[data-opening-flow=advance]');
 for(const [i,p] of seats.entries()){
  await waitUntil('state.openingFlow?.currentPlayerId==='+JSON.stringify(p.id));
  if(i)await play(p.siteUserId);
  await click('[data-opening-flow=pass]');
 }
 await waitUntil("state.openingFlow?.stage==='complete'&&currentPhase()==='action'");
 await reloadProduction(s.marker);
 const saved=read().state;
 const restrictions=saved.lingeringStatuses.filter(e=>['final-gym','old'].includes(e.sourceEffectId));
 assert.equal(saved.lingeringStatuses.find(e=>e.sourceEffectId===report.activityId).status,'expired');
 assert.equal(restrictions.length,4);
 assert.ok(restrictions.every(e=>e.status==='expired'));
 assert.deepEqual(await evaluate(`(()=>{
  const owner=state.players.find(p=>p.id===${JSON.stringify(first.id)});
  const mon=state.pokemonRecords.find(m=>m.id===${JSON.stringify(kept[0])});
  return [SagaFullyParalyzedAccess.preventsFielding(state,mon),
   ...['selected','spare'].map(id=>SagaFullyParalyzedAccess.availableQuantity(state,owner.id,owner.inventory.find(i=>i.id===id)))];
 })()`),[false,1,1]);
 assert.equal(saved.currentPhase,'action');
 assert.equal(saved.seriesStarter.rolls.length,5);
 assert.equal(new Set(saved.pokemonRecords.map(m=>m.id)).size,outgoing.pokemonRecords.length+seats.length);
 for(const p of seats){
  const owned=saved.pokemonRecords.filter(m=>m.trainerId===p.id);
  const starter=saved.seriesStarter.rolls.find(r=>r.playerId===p.id);
  assert.ok(incoming.seriesStarter.choices.includes(starter.name));
  assert.equal(owned.find(m=>m.id===starter.pokemonId)?.name,starter.name);
  const loans=seedLoans?game.state.pokemonRecords.filter(m=>m.trainerId===p.id&&require('../roster-loans').active(game.state,m.id)):[];
  assert.deepEqual(owned.filter(m=>m.rosterType==='Active').map(m=>m.id).sort(),
   [...(choices||s.seriesCarryoverChoices.Kanto)[p.id].pokemonIds,starter.pokemonId,...loans.map(m=>m.id)].sort());
  if(!overflow)assert.equal(owned.filter(m=>m.legacyPool==='battle-box').length,3);
  assert.equal(saved.classStateByPlayerId[p.id].instanceId,s.classStateByPlayerId[p.id].instanceId);
  assert.equal(saved.classStateByPlayerId[p.id].classAge,6);
  assert.equal(timing.actionAllowance(saved,p.id),p.id===first.id?4:3);
 }
 assert.deepEqual(require('../team-rule-context').partyFormats(saved,first.id),rehearsal?[]:['open-roster']);
 assert.ok(require('../temporary-action-runtime').available(saved,first.id).some(g=>g.type==='black-market'));
 if(overflow)await overflow.verify({s,choices,incoming,saved,read,post,click,play,evaluate,waitUntil,reloadProduction});
};

'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),commands=require('../series-transition-commands.js'),fixture=require('./series-transition-fixture.js');
const c={command:'finalize-series',nextSeries:'Johto',requestId:'finalize',expectedVersion:1};
for(const kept of [true,false])test('Youngster Partner at Series transition, selected: '+kept,()=>{
 const game=fixture(),s=game.state;
 Object.assign(s.players[0],{trainerClass:'Youngster',trainerClassInstanceId:'young'});
 s.classStateByPlayerId={a:{className:'Youngster',instanceId:'young',partnerPokemonId:'keep'}};
 // A second copy of the same species cannot inherit the Partner mark.
 Object.assign(s.pokemonRecords[1],{name:'Rotom-Wash',currentSpecies:'Rotom-Wash'});
 s.seriesCarryoverChoices.Kanto.a.pokemonIds=[kept?'keep':'out'];
 const result=commands.execute(game,'host',c,'now');assert.ok(result.ok,result.error);
 const next=JSON.parse(JSON.stringify(result.game.state)),owned=next.classStateByPlayerId.a;
 assert.equal(next.pokemonRecords.length,2);
 assert.equal(owned.partnerPokemonId,kept?'keep':undefined);
 assert.equal(owned.departedPartnerPokemonId,kept?undefined:'keep');
 const partner=next.pokemonRecords.find(p=>p.id==='keep');
 assert.equal(partner.rosterType,kept?'Active':'Legacy');
 assert.equal(partner.effectBuffs[0].move,'Steam Eruption');
 if(!kept)assert.throws(()=>require('../class-partner-acquisition').grant(next,'a',{classInstanceId:'young'},'eevee','now'),/already received/);
});
test('old six-pick selection reopens; all unselected Pokémon survive the growing Battle Box shuffle',()=>{
 const g=fixture(),s=g.state;
 Object.assign(s.players[0],{trainerClass:'Fisherman',trainerClassInstanceId:'fish'});
 s.classStateByPlayerId={a:{className:'Fisherman',instanceId:'fish'}};
 for(let i=0;i<14;i++)s.pokemonRecords.push({id:'water'+i,name:'Lapras',trainerId:'a',rosterType:'Active',status:'Active'});
 s.pokemonRecords.push({id:'prior',trainerId:'a',rosterType:'Legacy',legacyPool:'inactive',status:'Active'});
 const ids=['keep','water0','water1'];
 s.seriesCarryoverChoices.Kanto.a={pokemonIds:[...ids,'water2','water3','water4'],decisionId:'previous'};
 assert.equal(commands.execute(g,'host',c,'now').ok,false);
 const confirm=commands.execute(g,'actor',{command:'confirm-carryover',playerId:'a',pokemonIds:ids,requestId:'three',expectedVersion:g.version},'now');
 assert.ok(confirm.ok,confirm.error);
 const decision=confirm.game.undoFoundation.decisions.at(-1),copy=structuredClone(confirm.game);
 commands.reverse(copy,decision);assert.deepEqual(copy.state.seriesCarryoverChoices.Kanto.a,s.seriesCarryoverChoices.Kanto.a);
 const input={...c,expectedVersion:confirm.game.version},done=commands.execute(confirm.game,'host',input,'next');
 assert.ok(done.ok,done.error);
 const saved=JSON.parse(JSON.stringify(done.game)),rows=saved.state.pokemonRecords;
 assert.deepEqual(rows.filter(p=>p.rosterType==='Active').map(p=>p.id),ids);
 assert.equal(rows.filter(p=>p.rosterType==='Legacy').length,14);
 assert.equal(rows.filter(p=>p.legacyPool==='inactive').length,3);
 const box=rows.filter(p=>p.legacyPool==='battle-box');
 assert.equal(box.length,11);assert.equal(new Set(box.map(p=>p.id)).size,11);
 assert.ok(rows.every(p=>p.status!=='Released'));assert.ok(!saved.coldStorageAwards?.length);
 assert.equal(commands.execute(saved,'host',input,'retry').duplicate,true);
});
test('Successive shuffles grow by Series played, preserve overflow and leave previous draws intact',()=>{
 const game=fixture(),s=game.state;
 const roster=require('../legacy-roster');
 for(let i=0;i<17;i++)s.pokemonRecords.push({id:'copy-'+i,name:'Eevee',trainerId:'a',rosterType:'Active',
   status:'Active',effectBuffs:[{id:'bonus-'+i,duration:'permanent',amount:i+1}]});
 const first=commands.execute(game,'host',{...c,nextSeries:'Kalos'},'first');
 assert.ok(first.ok,first.error);
 const saved=JSON.parse(JSON.stringify(first.game)),next=saved.state;
 const original=structuredClone(next.seriesRosterTransitions.Kanto);
 assert.equal(original.boxes.a.length,11);
 assert.equal(roster.records(next,'a','inactive').length,6);
 // Resume at the next settled end of Shopping with the exact previous pools.
 Object.assign(next,{gym:9,currentPhase:'shop',phase:'shop'});
 next.phaseState['Kalos:G9']={currentPhase:'shop',flowState:'endGym'};
 next.seriesCarryoverChoices.Kalos={a:{pokemonIds:['keep']}};
 next.seriesSettlements.Kalos={placements:[],resultIds:[],battleIds:[]};
 next.gymResults.push({id:'second',series:'Kalos',gym:9});
 saved.victoryRoad.rolls.push({series:'Kalos',gym:9,playerId:'a',resultId:'second',stage:'completed'});
 const request={...c,requestId:'second-shuffle',expectedVersion:saved.version};
 const second=commands.execute(saved,'host',request,'second');
 assert.ok(second.ok,second.error);
 const restored=JSON.parse(JSON.stringify(second.game)),state=restored.state;
 assert.ok(commands.execute(restored,'host',request,'retry').duplicate);
 assert.deepEqual(state.seriesOrder,['Kanto','Kalos','Johto']);
 assert.deepEqual(state.seriesRosterTransitions.Kanto,original);
 assert.deepEqual(state.legacyBoxInitializations['["Kalos","a"]'].pokemonIds,original.boxes.a);
 const box=roster.records(state,'a','battle-box'),inactive=roster.records(state,'a','inactive');
 assert.equal(box.length,14);
 assert.equal(inactive.length,4);
 assert.deepEqual(box.map(p=>p.id).sort(),[...state.seriesRosterTransitions.Kalos.boxes.a].sort());
 assert.deepEqual([...box,...inactive].map(p=>p.id).sort(),s.pokemonRecords.slice(1).map(p=>p.id).sort());
 for(const p of state.pokemonRecords)assert.deepEqual(p.effectBuffs,next.pokemonRecords.find(old=>old.id===p.id).effectBuffs);
});
test('Game Master overlapping Action entitlements survive authoritative Series finalization and retry',()=>{
 const g=fixture(),master=require('../victory-road-game-master'),timing=require('../provisional-declaration-runtime');
 g.state.lingeringStatuses=[8,9].map(gym=>({id:'master-'+gym,type:master.type,status:'active',sourceType:'victory-road',sourceEffectId:'roll-'+gym,
  targetPlayerId:'a',series:'Kanto',gym,durationGyms:4,persistsAcrossSeries:true,payload:{setup:{status:gym===9?'pending':'completed'}}}));
 g.state.temporaryActionGrants=[8,9].flatMap(gym=>Object.keys(require('../temporary-action-runtime').catalogue).map(type=>({id:'city-'+gym+type,sourceId:'roll-'+gym,gameMasterSourceId:'master-'+gym,playerId:'a',type,seriesId:'Kanto',startsAtGym:gym+1,expiresAfterGym:gym+3,status:type==='black-market'&&gym===8?'closed':'active',completedVisits:[]})));
 const result=commands.execute(g,'host',c,'now');assert.equal(result.ok,true,result.error);
 const s=JSON.parse(JSON.stringify(result.game.state));
 assert.equal(timing.actionAllowance(s,'a'),5);assert.equal(master.pending(s).length,1);
 assert.equal(s.lingeringStatuses.filter(r=>r.type===master.type&&r.status==='active').length,2);
 assert.equal(require('../temporary-action-runtime').available(s,'a').length,17);
 assert.equal(s.temporaryActionGrants.find(g=>g.id==='city-8black-market').status,'closed');
 assert.equal(commands.execute(result.game,'host',c,'later').duplicate,true);
 s.gym=3;assert.equal(timing.actionAllowance(s,'a'),4);assert.equal(require('../temporary-action-runtime').available(s,'a').length,9);
 s.gym=4;assert.equal(timing.actionAllowance(s,'a'),3);assert.equal(require('../temporary-action-runtime').available(s,'a').length,0);
});
test('Format rewards cross Gym 9 exactly once while prior and replacement Formats expire',()=>{
 const game=fixture(),format=require('../victory-road-format'),hostile=require('../victory-road-bluntmons');
 const draw=(id,sliceId)=>({id,gateId:'format',sliceId,playerId:'a',sliceAcceptedAt:'then'});
 game.state.gym=8;
 game.state=format.apply(game,draw('past','free-agent'),[],'then').state;
 game.state.gym=9;
 game.state=format.apply(game,draw('next','open-roster'),[],'now').state;
 const replacement=format.apply(game,draw('replacement','late-registration'),[],'now').patch.format;
 game.state.lingeringStatuses.push({...replacement,sourceType:'format-replacement',durationGyms:1,
  payload:{startsAfterGyms:0,coveredSeries:'Kanto',coveredGym:9}});
 game.state=hostile.apply(game,{...draw('hostile','type-clause'),playerId:'rival'},[{playerId:'a'}],'now',{confirmed:true}).state;
 const before=structuredClone(game),result=commands.execute(game,'host',c,'now');
 assert.ok(result.ok,result.error);assert.deepEqual(game,before);
 const saved=JSON.parse(JSON.stringify(result.game)),s=saved.state;
 const formats=require('../team-rule-context').partyFormats;
 assert.deepEqual(formats(s,'a').sort(),['open-roster','type-clause']);
 assert.deepEqual(formats({...s,gym:2},'a'),[]);
 assert.deepEqual(s.seriesRosterTransitions.Kanto.cleanup.expiredStatusIds,['vr-format:past','vr-format:replacement']);
 assert.ok(commands.execute(saved,'host',c,'again').duplicate);
 for(const invalid of [{format:'unknown'},{sourceType:'unknown'},{durationGyms:3},{persistsAcrossSeries:false}]){
  const blocked=structuredClone(game);
  Object.assign(blocked.state.lingeringStatuses.find(e=>e.id==='vr-format:next'),invalid);
  assert.equal(commands.execute(blocked,'host',c,'now').ok,false);
 }
});

test('a nine-Gym Class must be replaced before the incoming starter and the old Series receipts cannot duplicate it',t=>{
 const g=fixture(),s=g.state,classes=require('../class-window-commands'),wheel=require('../rebrand-acquisition');
 Object.assign(s.players[0],{trainerClassInstanceId:'old-class',balance:1000});
 s.classStateByPlayerId={a:{className:'Ranger',instanceId:'old-class',obtainedSeries:'Kanto',obtainedGym:1,
  obtainedPhase:'start',obtainedAt:'old',classAge:9,lifetimeGyms:9}};
 s.seriesStarter={series:'Kanto',playerIds:['a'],choices:require('../series-starter').pool('Kanto'),
  rolls:[{playerId:'a',name:'Squirtle',pokemonId:'out',rolledAt:'old'}]};
 Object.assign(s.pokemonRecords[1],{name:'Squirtle',acquisitionMetadata:{sourceType:'series-starter',series:'Kanto',playerId:'a'}});
 g.seriesStarterReceipts=[{userId:'actor',playerId:'a',series:'Kanto',requestId:'old-roll'}];
 const transition=commands.execute(g,'host',c,'now');assert.ok(transition.ok,transition.error);
 let game=transition.game;
 const run=(api,user,body)=>{
  const r=api.execute(game,user,{requestId:body.command,expectedVersion:game.version,...body},'now');
  assert.ok(r.ok,r.reason||r.error);
  game=JSON.parse(JSON.stringify(r.game));game.version++;
 };
 const gymKey='Johto:G1',starter=require('../series-starter');
 run(classes,'host',{command:'start',gymKey});
 const session=game.state.classAcquisitions.at(-1);
 assert.equal(session.sourceKind,'class-expiration');
 const input={command:'roll',playerId:'a',series:'Johto',requestId:'new-roll'};
 assert.equal(starter.execute(game,'actor',{...input,expectedVersion:game.version},'now').status,409);
 const pool=wheel.eligible(game.state,'a');
 const draw=t.mock.method(require('node:crypto'),'randomInt',()=>pool.indexOf('Sage'));
 run(wheel,'actor',{command:'roll',sessionId:session.id,playerId:'a'});
 draw.mock.restore();
 run(wheel,'actor',{command:'lock',sessionId:session.id,playerId:'a'});
 assert.equal(game.state.players[0].trainerClass,'Sage');
 assert.equal(game.state.classWindow.status,'complete');
 // Locking the required replacement already finished this seat's preparation.
 assert.equal(classes.execute(game,'actor',{command:'keep',gymKey,playerId:'a',requestId:'stale-keep',
  expectedVersion:game.version},'now').status,409);
 run(starter,'actor',input);
 assert.equal(starter.execute(game,'actor',{...input,requestId:'old-roll',series:'Kanto'},'later').duplicate,true);
 assert.equal(starter.execute(game,'actor',{...input,requestId:'old-roll'},'later').status,409);
 assert.equal(game.state.seriesStarter.rolls.length,1);
 assert.deepEqual(game.state.pokemonRecords.filter(p=>p.acquisitionMetadata?.sourceType==='series-starter')
  .map(p=>p.acquisitionMetadata.series).sort(),['Johto','Kanto']);
});

test('Advance Payment survives authoritative Series finalization',()=>{
 const g=fixture();g.state.players[0].balance=1000;g.state=require('../advance-payment').award(g.state,{id:'advance',gateId:'risk',sliceId:'advance-payment',playerId:'a',riskMode:'reward',sliceAcceptedAt:'now',rewardStatus:'pending'},'now').state;
 const r=commands.execute(g,'host',c,'now');assert.equal(r.ok,true,r.error);
 const s=JSON.parse(JSON.stringify(r.game.state));assert.equal(require('../cash-income').quote(s,'a',115).amount,55);assert.equal(s.lingeringStatuses.find(x=>x.id==='vr-advance:advance').series,'Kanto');assert.equal(commands.execute(r.game,'host',c,'later').duplicate,true);
});
test("finalizing the prior Series opens the incoming regional starter pool", () => {
  const result = commands.execute(fixture(), "host", c, "now");
  assert.equal(result.ok, true, result.error);
  assert.deepEqual(result.game.state.seriesStarter, {
    series: "Johto", playerIds: ["a"], choices: ["Chikorita", "Cyndaquil", "Totodile"], rolls: []
  });
});
test('host finalizer atomically preserves identity, archives private drafts, resets and advances once',()=>{const g=fixture(),before=structuredClone(g),r=commands.execute(g,'host',c,'now');assert.equal(r.ok,true,r.error);assert.deepEqual(g,before);const n=JSON.parse(JSON.stringify(r.game));assert.equal(n.state.series,'Johto');assert.equal(n.state.gym,1);assert.equal(n.state.currentPhase,'start');assert.equal(n.state.pokemonRecords[0].rosterType,'Active');assert.equal(n.state.pokemonRecords[0].effectBuffs[0].move,'Steam Eruption');assert.equal(n.state.pokemonRecords[0].effectBuffs[1].status,'expired');assert.equal(n.state.pokemonRecords[1].rosterType,'Active');assert.equal(n.state.players[0].badgePoints,0);assert.equal(n.state.players[0].trainerClass,'Ranger');assert.equal(n.state.players[0].inventory.length,1);assert.equal(n.state.players[0].inventory[0].tokenRuntimeState.status,'expired');assert.deepEqual(n.state.teambuilder,{});assert.deepEqual(n.seriesDraftArchives.Kanto.teambuilder,g.state.teambuilder);assert.deepEqual(n.serverLockedTeams,g.serverLockedTeams);assert.equal(n.state.log[0].undoable,false);assert.equal(commands.execute(n,'host',c,'later').duplicate,true);assert.equal(commands.execute(n,'host',{...c,requestId:'again',expectedVersion:n.version},'later').ok,false);assert.equal(commands.execute(n,'host',{...c,nextSeries:'Hoenn'},'later').status,409);const rollback=structuredClone(n.state);rollback.series='Kanto';assert.ok(commands.snapshotConflict(n,rollback));});
test('missing prerequisites and unsupported effects reject without any partial changes',()=>{for(const mutate of [g=>g.state.phaseState['Kanto:G9'].flowState='shopping',g=>g.state.seriesCarryoverChoices={},g=>g.state.seriesSettlements={},g=>g.victoryRoad.rolls[0].stage='pending',g=>g.state.lingeringStatuses=[{id:'curse',status:'active'}],g=>g.state.pokemonRecords[0].reserved=true,g=>g.state.pokemonRecords[0].effectBuffs.push({duration:'unknown',status:'active'})]){const g=fixture();mutate(g);const before=structuredClone(g);assert.equal(commands.execute(g,'host',c,'now').ok,false);assert.deepEqual(g,before);}});
test('finalizer rejects non-host, stale version, played Series and client-selected random results',()=>{assert.equal(commands.execute(fixture(),'actor',c,'now').status,403);assert.equal(commands.execute(fixture(),'host',{...c,expectedVersion:0},'now').status,409);assert.equal(commands.execute(fixture(),'host',{...c,nextSeries:'Kanto'},'now').ok,false);assert.equal(commands.execute(fixture(),'host',{...c,seed:'cheat'},'now').status,400);});

test('F43 new-payment Series finalization requires all extra rewards and Momentum choices',()=>{
 const g=fixture(),r=g.state.gymResults[0];Object.assign(r,{paymentId:'payment',key:'Kanto:G9',finalizedAt:'now'});
 g.victoryRoad.rolls[0].id='victory-road:r9:a:base';g.victoryRoad.entitlements=[{id:'extra',resultId:'r9',playerId:'a'}];
 let result=commands.execute(g,'host',c,'now');assert.equal(result.ok,false);assert.match(result.error,/entitlement/);
 g.victoryRoad.rolls.push({id:'extra',resultId:'r9',playerId:'a',series:'Kanto',gym:9,stage:'completed'});
 r.momentumRewards=[{kind:'momentum-wheel',status:'pending'}];result=commands.execute(g,'host',c,'now');assert.equal(result.ok,false);assert.match(result.error,/Momentum Wheel/);
 r.momentumRewards[0].status='completed';assert.equal(commands.execute(g,'host',c,'now').ok,true);
});

test('cleared facility markers cannot hide an unresolved reward during Series transition',()=>{
 for(const type of ['daycare-tm-move','breeder-egg-move','dragons-den-reward']){
  const g=fixture();g.state.playerNotifications=[{id:'pending-reward',type,playerId:'a',status:'pending'}];const before=structuredClone(g);
  const r=commands.execute(g,'host',c,'now');assert.equal(r.ok,false);assert.match(r.error,/legacy facility reward/);assert.deepEqual(g,before);
  g.state.playerNotifications[0].status='completed';assert.equal(commands.execute(g,'host',c,'now').ok,true);
 }
});
test('completed session flag cannot bypass pending modern Frontier choices',()=>{
 const g=fixture();g.state.actionServiceSessions=[{id:'frontier',locationId:'battle-tent',playerId:'a',series:'Kanto',gym:9,status:'completed',battleReadyPokemonId:'keep',pending:{offerId:'day-care'}}];
 const before=structuredClone(g),r=commands.execute(g,'host',c,'now');assert.equal(r.ok,false);assert.match(r.error,/pending rewards/);assert.deepEqual(g,before);
 g.state.actionServiceSessions[0].pending=null;assert.equal(commands.execute(g,'host',c,'now').ok,true);
});
test('informational and terminal notifications do not prevent transition',()=>{
 for(const status of ['completed','dismissed','expired']){const g=fixture();g.state.playerNotifications=[{id:'old',type:'daycare-tm-move',status}];assert.equal(commands.execute(g,'host',c,'now').ok,true);}
 const g=fixture();g.state.playerNotifications=[{id:'info',type:'daycare-tm-move',status:'pending',requiresAction:false}];assert.equal(commands.execute(g,'host',c,'now').ok,true);
});

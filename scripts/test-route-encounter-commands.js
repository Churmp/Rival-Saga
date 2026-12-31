"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const commands = require("../route-encounter-commands.js");
const undo = require("../undo-commands.js");
const { fixture } = require('./route-encounter-test-fixture.js');
const input = kind => ({ command: kind, playerId: "a", tokenId: kind === "honey" ? "honey" : "quick", targetId: "b", releaseId: "a", requestId: "request", expectedVersion: 1 });

for(const answer of ['claim','pass'])for(const protect of [null,true,false])test('Vulture on the Quick Ball cost: '+answer+', Presence '+protect+', replay and ordered undo',()=>{
  const g=protect===null?fixture():presenceFixture(),actor=g.state.players[0],holder=g.state.players[1];
  Object.assign(holder,{siteUserId:'target',perks:['Vulture'],balance:1000});actor.balance=3000;
  // The committed Payday receipt funds the final $1,000 of this claim.
  g.state.lingeringStatuses=[{id:'payday',type:'payday',status:'active',series:'Kanto',gym:3,targetPlayerId:'b'}];
  const load=value=>JSON.parse(JSON.stringify(value)),mon=(game,id)=>game.state.pokemonRecords.find(p=>p.id===id);
  const before=structuredClone(g),result=commands.execute(g,'actor',input('quick-ball'),'now');assert.equal(result.ok,true,result.error);
  let game=load(result.game);const event=game.state.interactionEvents.find(e=>e.status==='open'),source=game.undoFoundation.decisions.at(-1);
  assert.equal(event.sourceType,'vulture-choice');assert.deepEqual(event.payload.releasedIds,['a']);
  assert.equal(mon(game,'a').status,'Released');assert.equal(mon(game,'b').trainerId,'b');assert.equal(game.state.players[1].balance,2000);
  assert.equal(game.state.players[0].inventory.some(t=>t.id==='quick'),false);
  assert.equal(commands.execute(game,'actor',input('quick-ball'),'again').duplicate,true);
  const take={playerId:'b',activityId:event.id,requestId:'answer',command:answer,...(answer==='claim'?{pokemonId:'a'}:{}),expectedVersion:game.version};
  const vulture=require('../perk-vulture'),picked=vulture.execute(game,'target',take,'then');assert.equal(picked.ok,true,picked.error);
  game=load(picked.game);const child=game.undoFoundation.decisions.at(-1);
  assert.equal(vulture.execute(game,'target',take,'retry').duplicate,true);
  assert.equal(mon(game,'a').trainerId,answer==='claim'?'b':'a');assert.equal(mon(game,'a').status,answer==='claim'?'Active':'Released');
  assert.equal(game.state.players[1].balance,answer==='claim'?0:2000);
  if(protect!==null){
    const pending=game.state.interactionEvents.find(e=>e.status==='open');assert.equal(pending.sourceType,'quick-ball-choice');
    assert.equal(mon(game,'b').trainerId,'b');
    const c={playerId:'b',activityId:pending.id,protect,requestId:'protect',expectedVersion:game.version};
    const response=require('../class-presence-choice').execute(game,'target',c,'response');assert.equal(response.ok,true,response.error);
    game=load(response.game);assert.equal(require('../class-presence-choice').execute(game,'target',c,'retry').duplicate,true);
  }
  assert.equal(mon(game,'b').trainerId,protect?'b':'a');
  assert.equal(mon(game,'a').trainerId,answer==='claim'?'b':'a');
  const correct=(game,id,key)=>undo.execute(game,'host',{command:'undo',decisionId:id,requestId:key,expectedVersion:game.version},'later');
  assert.equal(correct(game,source.id,'out-of-order').ok,false);
  const reopen=correct(game,child.id,'undo-choice');assert.equal(reopen.ok,true,reopen.error);
  game=load(reopen.game);assert.equal(mon(game,'a').status,'Released');assert.equal(mon(game,'b').trainerId,'b');
  assert.equal(game.state.players[1].balance,2000);assert.equal(game.state.interactionEvents.filter(e=>e.status==='open').length,1);
  const reversed=correct(game,source.id,'undo-cost');assert.equal(reversed.ok,true,reversed.error);
  assert.deepEqual(reversed.game.state.pokemonRecords,before.state.pokemonRecords);
  assert.deepEqual(reversed.game.state.players,before.state.players);
  assert.equal((reversed.game.state.effectOperations||[]).some(op=>op.operationType==='vulture'),false);
});

for(const action of ['archive','pass'])test('Quick Ball commits its cost before optional Backup Save and a protected theft: '+action,()=>{
 const g=presenceFixture();g.state.players[0].perks=['Backup Save'];
 const activated=commands.execute(g,'actor',input('quick-ball'),'start');assert.ok(activated.ok,activated.error);
 const game=JSON.parse(JSON.stringify(activated.game)),event=game.state.interactionEvents.find(e=>e.status==='open');
 assert.deepEqual(event.payload.releasedIds,['a']);assert.equal(game.state.pokemonRecords.find(p=>p.id==='a').status,'Released');
 assert.ok(!game.state.players[0].inventory.some(t=>t.id==='quick'));
 const reply={command:action,playerId:'a',activityId:event.id,expectedVersion:game.version,requestId:'save',...(action==='archive'?{pokemonId:'a'}:{})};
 const recovery=require('../perk-vulture'),r=recovery.execute(game,'actor',reply,'reply');assert.ok(r.ok,r.error);
 assert.ok(recovery.execute(r.game,'actor',reply,'again').duplicate);
 const protection=r.game.state.interactionEvents.find(e=>e.status==='open');assert.equal(protection.sourceType,'quick-ball-choice');
 const res=require('../class-presence-choice').execute(r.game,'target',{activityId:protection.id,playerId:'b',protect:true,requestId:'protect',expectedVersion:r.game.version},'later');
 assert.ok(res.ok,res.error);const s=res.game.state;
 assert.equal(s.pokemonRecords.find(p=>p.id==='a').rosterType,action==='archive'?'Legacy':'Released');
 assert.equal(s.pokemonRecords.find(p=>p.id==='b').trainerId,'b');
 assert.equal((s.effectOperations||[]).filter(op=>op.operationType==='backupSave').length,action==='archive'?1:0);
 assert.ok(!s.players[0].inventory.some(t=>t.id==='quick'));
});

test('Quick Ball offers Professor, Vulture and Backup Save in player order and settles one destination',()=>{
  const g=fixture(),[actor,professor]=g.state.players;
  Object.assign(actor,{balance:1000,perks:['Backup Save']});
  Object.assign(professor,{siteUserId:'blair',trainerClass:'Professor',trainerClassInstanceId:'prof',balance:0});
  g.state.players.push({id:'c',siteUserId:'casey',name:'Casey',perks:['Vulture'],balance:2000,inventory:[]});
  const start=commands.execute(g,'actor',input('quick-ball'),'now');assert.ok(start.ok,start.error);
  const recovery=require('../perk-vulture'),event=start.game.state.interactionEvents[0];
  assert.deepEqual(event.payload.owners,['b','c','a']);
  let game=start.game;
  const choose=(user,playerId,command,pokemonId)=>recovery.execute(game,user,{activityId:event.id,playerId,command,pokemonId,
    requestId:command,expectedVersion:game.version},'later');
  assert.equal(choose('casey','c','claim','a').status,409);
  for(const [user,id,command,pokemonId] of [['blair','b','professor','a'],['actor','a','pay-professor'],['casey','c','claim','a']]){
    const result=choose(user,id,command,pokemonId);assert.ok(result.ok,result.error);game=JSON.parse(JSON.stringify(result.game));
  }
  assert.equal(game.state.interactionEvents[0].status,'resolved');
  assert.deepEqual(game.state.pokemonRecords.map(p=>p.trainerId),['c','a']);
  assert.deepEqual(game.state.players.map(p=>p.balance),[0,1000,0]);
  assert.deepEqual(game.state.effectOperations.filter(op=>['backupSave','vulture','sentToProfessor'].includes(op.operationType)).map(op=>op.operationType),['vulture']);
  assert.equal(choose('actor','a','archive','a').status,409);
});

test('a third trainer can claim the Quick Ball cost, and an unanswered claim can be withdrawn by undoing the source',()=>{
  const g=fixture();g.state.players.push({id:'c',siteUserId:'casey',name:'Casey',perks:['Vulture'],balance:2000,inventory:[]});
  const r=commands.execute(g,'actor',input('quick-ball'),'now');assert.equal(r.ok,true,r.error);
  const game=r.game,event=game.state.interactionEvents.find(e=>e.status==='open'),d=game.undoFoundation.decisions.at(-1);
  const guard=require('../perk-save-guard').snapshotConflict;
  for(const id of ['a','b']){
    const forged=structuredClone(game.state);forged.pokemonRecords.find(p=>p.id===id).trainerId='c';assert.ok(guard(game,forged));
  }
  const body={playerId:'c',activityId:event.id,command:'claim',pokemonId:'a',requestId:'casey-claim',expectedVersion:game.version};
  const claim=require('../perk-vulture').execute(game,'casey',body,'later');assert.equal(claim.ok,true,claim.error);
  assert.deepEqual(claim.game.state.pokemonRecords.map(p=>p.trainerId),['c','a']);
  const cancel=undo.execute(game,'host',{command:'undo',decisionId:d.id,requestId:'withdraw',expectedVersion:game.version},'later');
  assert.equal(cancel.ok,true,cancel.error);assert.deepEqual(cancel.game.state.pokemonRecords,g.state.pokemonRecords);
  assert.equal(require('../perk-vulture').execute(cancel.game,'casey',{...body,expectedVersion:cancel.game.version},'late').status,409);
});

test('Quick Ball pays the actual release once Backup Save was used and undo preserves the earlier save',()=>{
  const game=fixture(),s=game.state,backup=require('../perk-backup-save');
  s.players[0].perks=['Backup Save'];
  const earlier={id:'previous',trainerId:'a',status:'Active',rosterType:'Active',name:'Abra'};
  s.pokemonRecords.push(earlier);
  backup.archive(s,earlier,'earlier-release','earlier');
  const before=structuredClone(game),command=input('quick-ball');
  const use=commands.execute(game,'actor',command,'now');assert.equal(use.ok,true,use.error);
  const saved=JSON.parse(JSON.stringify(use.game));
  assert.equal(saved.state.pokemonRecords.find(p=>p.id==='a').status,'Released');
  assert.equal(saved.state.pokemonRecords.find(p=>p.id==='b').trainerId,'a');
  assert.deepEqual(saved.state.effectOperations,before.state.effectOperations);
  assert.equal(commands.execute(saved,'actor',command,'again').duplicate,true);
  const reversed=undo.execute(saved,'host',{command:'undo',decisionId:saved.state.log[0].id,requestId:'undo',expectedVersion:saved.version},'later');
  assert.equal(reversed.ok,true,reversed.error);
  assert.deepEqual(reversed.game.state.pokemonRecords,before.state.pokemonRecords);
  assert.deepEqual(reversed.game.state.players[0].inventory,before.state.players[0].inventory);
  assert.deepEqual(reversed.game.state.effectOperations,before.state.effectOperations);
});

test('A rival’s Backup Save and a suppressed Backup Save both allow Quick Ball’s own release',()=>{
  for(const suppressed of [false,true]){
    const game=fixture(),s=game.state;
    s.players[1].perks=['Backup Save'];
    if(suppressed){
      s.players[0].perks=['Backup Save'];
      s.lingeringStatuses=[{id:'wave',type:'cold-wave-suppression',status:'active',series:'Kanto',gym:3,targetPlayerId:'a',payload:{suppressedSystem:'perks'}}];
    }
    const result=commands.execute(game,'actor',input('quick-ball'),'now');assert.equal(result.ok,true,result.error);
    assert.equal(result.game.state.pokemonRecords.find(p=>p.id==='a').status,'Released');
    assert.equal(result.game.state.pokemonRecords.find(p=>p.id==='b').trainerId,'a');
    assert.equal((result.game.state.effectOperations||[]).some(op=>op.operationType==='backupSave'),false);
  }
});

function fightingFixture(secondary=false,presence=false){
 const g=presence?presenceFixture():fixture(),s=g.state;
 Object.assign(s.players[0],{trainerClass:secondary?'Sage':'Blackbelt',trainerClassInstanceId:'belt',balance:5000});
 (s.classStateByPlayerId||={}).a={className:s.players[0].trainerClass,instanceId:'belt'};
 Object.assign(s.pokemonRecords[1],{name:'Machop',currentSpecies:'Machop',rosterType:'Active'});s.players[1].pokemon=['Machop'];
 s.v2.routeEncounterBySeriesId.Kanto.routes[0].encounterResults[1].revisions[0].displayName='Machop';
 s.modifierInstances=[{id:'bounty',modifierId:'type-bounty',gymKey:'Kanto:G3',status:'active',parameters:{types:['Fighting']}}];
 if(secondary)require('./double-major-test-fixture')(s,'a','Blackbelt');
 return g;
}
for(const kind of ['honey','quick-ball'])for(const secondary of [false,true])test('Fighting Draw '+kind+' '+secondary+': award, payments, reload, retry, dependency guard and retained undo replay',()=>{
 const original=fightingFixture(secondary),before=structuredClone(original),body=input(kind);let result=commands.execute(original,'actor',body,'now');assert.equal(result.ok,true,result.error);assert.deepEqual(original,before);
 let g=JSON.parse(JSON.stringify(result.game)),bonus=g.state.pokemonRecords.find(p=>p.acquisitionMetadata?.ability==='fighting-draw');assert.ok(bonus);assert.equal(bonus.acquisitionMetadata.classSourceKind,secondary?'secondary':'primary');assert.equal(g.state.players[0].balance,7000);assert.equal(commands.execute(g,'actor',body,'retry').duplicate,true);
 const decision=g.undoFoundation.decisions.at(-1),changed=structuredClone(g);changed.state.teambuilder={slots:[bonus.id]};assert.match(commands.reason(changed,decision),/team selections/);
 result=undo.execute(g,'host',{command:'undo',decisionId:decision.id,requestId:'undo-draw',expectedVersion:g.version},'later');assert.equal(result.ok,true,result.error);g=result.game;
 assert.deepEqual(g.state.pokemonRecords,before.state.pokemonRecords);assert.equal(g.state.players[0].balance,5000);assert.deepEqual(g.state.players[0].inventory,before.state.players[0].inventory);
 const restored=structuredClone(g);result=commands.execute(g,'actor',{...body,requestId:'replay',expectedVersion:g.version},'again');assert.equal(result.ok,true,result.error);assert.deepEqual(g,restored);assert.equal(result.game.state.pokemonRecords.find(p=>p.acquisitionMetadata?.ability==='fighting-draw').name,bonus.name);
});
for(const protect of [true,false])test('Fighting Draw Quick Ball Presence '+protect+': wait for transfer, keep release cost and reverse exact grants',()=>{
 const original=fightingFixture(false,true),started=commands.execute(original,'actor',input('quick-ball'),'now');assert.equal(started.ok,true,started.error);
 let g=JSON.parse(JSON.stringify(started.game));assert.equal(g.state.pokemonRecords.some(p=>p.acquisitionMetadata?.ability==='fighting-draw'),false);
 const body={playerId:'b',activityId:g.state.interactionEvents[0].id,protect,requestId:'draw-presence',expectedVersion:g.version},choice=require('../class-presence-choice'),before=structuredClone(g);
 const result=choice.execute(g,'target',body,'later');assert.equal(result.ok,true,result.error);assert.deepEqual(g,before);g=JSON.parse(JSON.stringify(result.game));assert.equal(choice.execute(g,'target',body,'retry').duplicate,true);
 assert.equal(g.state.pokemonRecords.some(p=>p.acquisitionMetadata?.ability==='fighting-draw'),!protect);assert.equal(g.state.players[0].balance,protect?5000:7000);assert.equal(g.state.pokemonRecords.find(p=>p.id==='a').status,'Released');
 const reversed=undo.execute(g,'host',{command:'undo',decisionId:g.undoFoundation.decisions.at(-1).id,requestId:'undo-draw',expectedVersion:g.version},'end');assert.equal(reversed.ok,true,reversed.error);assert.deepEqual(reversed.game.state.pokemonRecords,original.state.pokemonRecords);assert.deepEqual(reversed.game.state.players,original.state.players);
});
for(const pending of [false,true])for(const kind of pending?['quick-ball']:['honey','quick-ball'])test('Fighting Draw '+kind+' Payday and acquisition rewards reverse in chronological order, pending '+pending,()=>{
 const original=fightingFixture(false,pending);original.state.players[1].balance=100;original.state.players[1].perks=['Insurance Fraud'];original.state.lingeringStatuses=[{id:'payday',type:'payday',status:'active',targetPlayerId:'b',series:'Kanto',gym:3}];
 let r=commands.execute(original,'actor',input(kind),'now');assert.equal(r.ok,true,r.error);let g=JSON.parse(JSON.stringify(r.game));
 if(pending){r=require('../class-presence-choice').execute(g,'target',{playerId:'b',activityId:g.state.interactionEvents[0].id,protect:false,requestId:'decide',expectedVersion:g.version},'later');assert.equal(r.ok,true,r.error);g=r.game;}
 assert.equal(g.state.players[0].balance,kind==="honey"?7000:6000);assert.equal(g.state.players[1].balance,kind==='honey'?100:4100);
 const changed=structuredClone(g);changed.state.players[0].balance++;assert.equal(undo.execute(changed,'host',{command:'undo',decisionId:g.undoFoundation.decisions.at(-1).id,expectedVersion:g.version,requestId:'bad-undo'},'end').ok,false);
 r=undo.execute(g,'host',{command:'undo',decisionId:g.undoFoundation.decisions.at(-1).id,expectedVersion:g.version,requestId:'undo-all'},'end');assert.equal(r.ok,true,r.error);assert.equal(r.game.state.players[0].balance,5000);assert.equal(r.game.state.players[1].balance,100);assert.equal(r.game.paydayPaymentReceipts?.[0]?.status,kind==='honey'?undefined:'reversed');assert.deepEqual(r.game.state.pokemonRecords,original.state.pokemonRecords);
});
test('Fighting Draw retained Honey has separate legitimate uses and undo cannot reroll either bonus',()=>{
 const original=fightingFixture();original.state.modifierInstances.push({id:'holiday',modifierId:'token-holiday',gymKey:'Kanto:G3',status:'active'});
 let r=commands.execute(original,'actor',input('honey'),'now');assert.equal(r.ok,true,r.error);let g=r.game;const first=g.state.pokemonRecords.find(p=>p.acquisitionMetadata?.ability==='fighting-draw');assert.ok(g.state.players[0].inventory.some(t=>t.id==='honey'));
 const before=structuredClone(g);r=commands.execute(g,'actor',{...input('honey'),expectedVersion:g.version,requestId:'second'},'later');assert.equal(r.ok,true,r.error);assert.deepEqual(g,before);g=r.game;const second=g.state.pokemonRecords.find(p=>p.acquisitionMetadata?.ability==='fighting-draw'&&p.id!==first.id);assert.ok(second);assert.notEqual(second.acquiredSpeciesName,first.acquiredSpeciesName);
 r=undo.execute(g,'host',{command:'undo',decisionId:g.undoFoundation.decisions.at(-1).id,expectedVersion:g.version,requestId:'undo-second'},'end');assert.equal(r.ok,true,r.error);g=r.game;
 r=commands.execute(g,'actor',{...input('honey'),expectedVersion:g.version,requestId:'second-again'},'again');assert.equal(r.ok,true,r.error);assert.equal(r.game.state.pokemonRecords.find(p=>p.acquisitionMetadata?.ability==='fighting-draw'&&p.id!==first.id).name,second.name);
});
test('Quick Ball and Fighting Draw undo ignore roster display caches but preserve actual selection guards',()=>{
 const g=fightingFixture();g.state.battleTeams={'Kanto:G3':{a:{roster:g.state.pokemonRecords.map(p=>({pokemonId:p.id})),selected:[],lockedSlots:[]}}};
 const r=commands.execute(g,'actor',input('quick-ball'),'now');assert.equal(r.ok,true,r.error);const next=r.game,d=next.undoFoundation.decisions.at(-1),bonus=d.fightingDraw.pokemon;
 next.state.battleTeams['Kanto:G3'].a.roster.push({pokemonId:bonus.id});assert.equal(commands.reason(next,d),'');
 for(const key of ['selected','lockedSlots']){const changed=structuredClone(next);changed.state.battleTeams['Kanto:G3'].a[key]=key==='selected'?[bonus.id]:[{pokemonRecordId:bonus.id}];assert.match(commands.reason(changed,d),/team selections/);}
 g.state.battleTeams['Kanto:G3'].a.selected=['b'];assert.match(commands.execute(g,'actor',input('quick-ball'),'now').error,/team builds/);
});

for(const kind of ['honey','quick-ball'])test('M7.6 '+kind+' pays Type Bounty and reverses the exact payment',()=>{
 const game=fixture();game.state.players[0].balance=50;
 game.state.modifierInstances=[{id:'bounty',modifierId:'type-bounty',gymKey:'Kanto:G3',status:'active',parameters:{types:['Electric','Dark','Grass']}}];
 const result=commands.execute(game,'actor',input(kind),'now');
 assert.equal(result.ok,true,result.error);assert.equal(result.game.state.players[0].balance,1050);
 const reversed=undo.execute(result.game,'host',{command:'undo',decisionId:result.game.state.log[0].id,requestId:'reverse',expectedVersion:2},'later');
 assert.equal(reversed.ok,true,reversed.error);assert.equal(reversed.game.state.players[0].balance,50);
 assert.equal(reversed.game.state.moneyLedger[0].undone,true);
});

test("M7.12 Honey records a Catch & Release offer on the durable copy and undo removes it", () => {
  const game = fixture();
  game.state.modifierInstances=[{id:'catch-release',gymKey:'Kanto:G3',modifierId:'catch-release',status:'active'}];
  const result=commands.execute(game,"actor",input("honey"),"2026-12-02T15:00:00.000Z");
  assert.ok(result.ok,result.error);
  const saved=JSON.parse(JSON.stringify(result.game));
  assert.ok(saved.state.pokemonRecords.find(row=>row.source==='Honey').catchReleaseOffer);
  const reversed=undo.execute(saved,"host",{command:"undo",decisionId:saved.state.log[0].id,requestId:"reverse-honey",expectedVersion:saved.version},"later");
  assert.ok(reversed.ok,reversed.error);
  assert.deepEqual(reversed.game.state.pokemonRecords,game.state.pokemonRecords);
});

for(const kind of ['honey','quick-ball'])test('M8.4 '+kind+' retains the exact Token and its undo frees the allowance',()=>{
 const game=fixture(),command=input(kind);
 game.state.modifierInstances=[{id:'holiday',modifierId:'token-holiday',gymKey:'Kanto:G3',status:'active'}];
 const result=commands.execute(game,'actor',command,'now');assert.equal(result.ok,true,result.error);
 const saved=JSON.parse(JSON.stringify(result.game));
 assert.deepEqual(saved.state.players[0].inventory,game.state.players[0].inventory);
 assert.equal(saved.state.tokenHolidayUses[0].tokenId,command.tokenId);
 assert.equal(commands.execute(saved,'actor',command,'retry').duplicate,true);
 const changed=structuredClone(saved);
 changed.state.players[0].inventory=changed.state.players[0].inventory.filter(item=>item.id!==command.tokenId);
 assert.match(commands.reason(changed,changed.undoFoundation.decisions[0]),/inventory/);
 const reversed=undo.execute(saved,'host',{command:'undo',decisionId:saved.state.tokenHolidayUses[0].decisionId,requestId:'reverse',expectedVersion:2},'later');
 assert.equal(reversed.ok,true,reversed.error);
 assert.deepEqual(reversed.game.state.pokemonRecords,game.state.pokemonRecords);
 assert.deepEqual(reversed.game.state.tokenHolidayUses,[]);
});

test('M8.5 Ceasefire prevents Quick Ball theft while Honey can still copy the encounter',()=>{
 const game=fixture();
 game.state.modifierInstances=[{id:'ceasefire',modifierId:'ceasefire',gymKey:'Kanto:G3',status:'active'}];
 const before=structuredClone(game);
 const blocked=commands.execute(game,'actor',input('quick-ball'),'now');
 assert.equal(blocked.status,409);assert.match(blocked.error,/Ceasefire/);assert.deepEqual(game,before);
 const copied=commands.execute(game,'actor',input('honey'),'now');
 assert.equal(copied.ok,true,copied.error);
 assert.equal(copied.game.state.pokemonRecords.find(row=>row.id==='b').trainerId,'b');
});

test("Honey rejects a saved battle-form acquisition without consuming the Token", () => {
  const game = fixture();
  game.state.pokemonRecords[1].name = "Groudon-Primal";
  game.state.v2.routeEncounterBySeriesId.Kanto.routes[0].encounterResults[1].revisions[0].displayName = "Groudon-Primal";
  const before = structuredClone(game);
  const result = commands.execute(game, "actor", input("honey"), "now");
  assert.equal(result.ok, false);
  assert.match(result.error, /Battle-only/);
  assert.deepEqual(game, before);
});
test("Quick Ball atomically releases and steals the same developed instance; host undo restores it", () => {
  const game = fixture(), result = commands.execute(game, "actor", input("quick-ball"), "now");
  assert.equal(result.ok, true, result.error);
  assert.equal(result.game.state.pokemonRecords.find(p => p.id === "a").status, "Released");
  const stolen = result.game.state.pokemonRecords.find(p => p.id === "b");
  assert.equal(stolen.trainerId, "a"); assert.deepEqual(stolen.effectBuffs, game.state.pokemonRecords[1].effectBuffs);
  assert.equal(commands.execute(result.game, "actor", input("quick-ball"), "later").duplicate, true);
  const reversed = undo.execute(result.game, "host", { command: "undo", decisionId: result.game.state.log[0].id, requestId: "reverse", expectedVersion: 2 }, "later");
  assert.equal(reversed.ok, true, reversed.error); assert.deepEqual(reversed.game.state.pokemonRecords, game.state.pokemonRecords);
  assert.deepEqual(reversed.game.state.players, game.state.players);
});
test("Honey copies only the base result with a new identity and cannot be copied recursively", () => {
  const game = fixture(), result = commands.execute(game, "actor", input("honey"), "now");
  assert.equal(result.ok, true, result.error);
  const copy = result.game.state.pokemonRecords[0];
  assert.notEqual(copy.id, "b"); assert.equal(copy.name, "Pichu"); assert.deepEqual(copy.effectBuffs, []); assert.equal(copy.heldItem, undefined);
  assert.deepEqual(result.game.state.pokemonRecords.find(p => p.id === "b"), game.state.pokemonRecords[1]);
  assert.equal(require("../route-encounter-eligibility.js").source(result.game.state, copy), null);
});
test("Wrong actors, old encounters, phase closure, stale versions and dependent undo fail without mutation", () => {
  for (const mutate of [g => { g.state.currentPhase = "battle"; }, g => { g.state.pokemonRecords[1].routeEncounterMetadata.acquiredGym = 2; }, g => { g.version = 2; }]) {
    const game = fixture(); mutate(game); const before = structuredClone(game);
    assert.equal(commands.execute(game, "actor", input("honey"), "now").ok, false); assert.deepEqual(game, before);
  }
  assert.equal(commands.execute(fixture(), "host", input("quick-ball"), "now").status, 403);
  const result = commands.execute(fixture(), "actor", input("honey"), "now");
  result.game.state.pokemonRecords[0].name = "Changed";
  assert.equal(undo.execute(result.game, "host", { command: "undo", decisionId: result.game.state.log[0].id, requestId: "reverse", expectedVersion: 2 }, "later").status, 409);
});

test('B2.1 Embargo blocks Quick Ball and Honey atomically',()=>{
 for(const kind of ['quick-ball','honey']) {const game=fixture();require('../token-control-effects.js').resolveEmbargo(game.state,{sourceEffectId:'embargo',targetPlayerId:'a'});const before=structuredClone(game);
 const result=commands.execute(game,'actor',input(kind),'now');assert.match(result.error,/Embargo/);assert.deepEqual(game,before);}
});

for(const kind of ['quick-ball','honey'])test('Payday '+kind+' leaves the bystander untouched through undo',()=>require('./payday-test-helper.js').verify(fixture(),commands,input(kind)));

for(const kind of ['quick-ball','honey'])test('B6.5 '+kind+' refuses unavailable Tokens, duplicate identities and pending interactions without mutation',()=>{
 for(const modify of [g=>g.state.players[0].inventory.find(t=>t.id===input(kind).tokenId).reserved=true,
  g=>g.state.players[0].inventory.find(t=>t.id===input(kind).tokenId).consumed=true,
  g=>g.state.players[0].inventory.find(t=>t.id===input(kind).tokenId).quantity=0,
  g=>g.state.players[0].inventory.find(t=>t.id===input(kind).tokenId).status='unavailable',
  g=>g.state.players[1].inventory.push({...g.state.players[0].inventory.find(t=>t.id===input(kind).tokenId)}),
  g=>g.state.interactionEvents=[{id:'pending',status:'open',sourceType:'token-use',payload:{tokenId:'rare-candy',declarationStage:'confirmed'}}]]){
  const game=fixture();modify(game);const before=structuredClone(game),result=commands.execute(game,'actor',input(kind),'now');
  assert.equal(result.ok,false);assert.deepEqual(game,before);
 }
});

for(const name of ['Gardevoir','Ralts','Raichu-Alola'])test('B6.5 Honey starts at the base of '+name+' without development or earlier evolution identity',()=>{
 const game=fixture(),target=game.state.pokemonRecords[1];
 Object.assign(target,{name,currentSpecies:name,baseSpecies:'Ralts',acquiredSpeciesId:'ralts',rosterSpeciesId:'ralts',currentEvolutionStage:name==='Ralts'?0:2,evolutionLineId:'ralts',evolutionHistory:[{name:'Ralts'}]});
 target.routeEncounterMetadata.baseSnapshot={name:'Ralts',currentSpecies:'Ralts'};
 const before=structuredClone(target),result=commands.execute(game,'actor',input('honey'),'now');assert.equal(result.ok,true,result.error);
 const copy=result.game.state.pokemonRecords[0];for(const key of ['name','baseSpecies','currentSpecies','seriesStartSpecies','resetsToSpecies'])assert.equal(copy[key],name==='Raichu-Alola'?'Pichu':'Ralts');
 assert.equal(copy.acquiredSpeciesId,require('../pokemon-identity').normalizePokemonApiName(name));assert.deepEqual(copy.effectBuffs,[]);assert.deepEqual(copy.evolutionHistory,[]);assert.equal(copy.seriesEvolutionLockSpeciesName,name==='Ralts'?'':name);
 assert.deepEqual(result.game.state.pokemonRecords.find(p=>p.id==='b'),before);
});

for(const kind of ['quick-ball','honey'])test('B6.5 '+kind+' rejects non-Active or ambiguous encounters',()=>{
 for(const mutate of [g=>g.state.pokemonRecords[1].rosterType='Legacy',g=>g.state.pokemonRecords[1].rosterType='Released',g=>g.state.pokemonRecords.push({...g.state.pokemonRecords[1]})]){
  const game=fixture();mutate(game);const before=structuredClone(game);assert.equal(commands.execute(game,'actor',input(kind),'now').ok,false);assert.deepEqual(game,before);
 }
});
test('B6.5 Quick Ball respects current owner protection and team commitments',()=>{
 const game=fixture();game.state.perkSystem={assignments:[{id:'sticky',playerId:'b',perkId:'sticky-hold',perkName:'Sticky Hold',status:'active'}]};
 const before=structuredClone(game),blocked=commands.execute(game,'actor',input('quick-ball'),'now');assert.equal(blocked.ok,false);assert.match(blocked.error,/Sticky Hold/);assert.deepEqual(game,before);
 const team=fixture();team.state.teambuilder={selection:{pokemonRecordId:'b'}};assert.equal(commands.execute(team,'actor',input('quick-ball'),'now').ok,false);
});

for(const kind of ['quick-ball','honey'])test('Insurance Fraud follows actual ownership loss on '+kind,()=>{
 const game=fixture();for(const p of game.state.players){p.balance=100;p.perks=['Insurance Fraud'];}
 const result=commands.execute(game,'actor',input(kind),'now');assert.ok(result.ok,result.error);
 const saved=JSON.parse(JSON.stringify(result.game)),recipient=saved.state.players.find(p=>p.id==='b');
 assert.equal(recipient.balance,kind==='quick-ball'?3100:100);assert.equal(saved.state.players.find(p=>p.id==='a').balance,100);
 assert.ok(commands.execute(saved,'actor',input(kind),'retry').duplicate);
 const d=saved.undoFoundation.decisions.at(-1);
 if(kind==='quick-ball'){
   recipient.balance++;assert.ok(commands.reason(saved,d));recipient.balance--;
 }
 const reversed=undo.execute(saved,'host',{command:'undo',decisionId:d.id,requestId:'reverse',expectedVersion:saved.version},'later');
 assert.ok(reversed.ok,reversed.error);assert.equal(reversed.game.state.players.find(p=>p.id==='b').balance,100);
 assert.ok(!(reversed.game.state.moneyLedger||[]).some(row=>!row.undone&&row.sourceType==='insurance-fraud'));
});

function penalizedQuickBall(){
  const game=fightingFixture(false,true),s=game.state;
  Object.assign(s.players[0],{balance:2000,perks:['Backup Save']});
  Object.assign(s.players[1],{balance:0,perks:['Insurance Fraud']});
  s.lingeringStatuses=[
    {id:'payday',type:'payday',status:'active',series:'Kanto',gym:3,targetPlayerId:'b'},
    ...[1,2].map(gym=>({id:'advance-'+gym,type:'advance-payment',sourceType:'victory-road',status:'active',series:'Kanto',gym,targetPlayerId:'b'}))
  ];
  return game;
}

for(const balance of [1499,1500])test('Quick Ball checks net Payday funds for Vulture at '+balance,()=>{
  const game=penalizedQuickBall();
  Object.assign(game.state.players[1],{balance,perks:['Vulture']});
  const start=commands.execute(game,'actor',input('quick-ball'),'start');
  assert.ok(start.ok,start.error);
  assert.equal(start.game.state.players[1].balance,balance+500);
  const event=start.game.state.interactionEvents[0];
  assert.deepEqual(event.payload.owners,balance===1500?['b','a']:['a']);
  const pick=require('../perk-vulture').execute(start.game,'target',{playerId:'b',activityId:event.id,
    command:'claim',pokemonId:'a',expectedVersion:start.game.version,requestId:'claim'},'claim');
  if(balance===1499)assert.equal(pick.status,409);
  else{
    assert.ok(pick.ok,pick.error);
    assert.equal(pick.game.state.players[1].balance,0);
    assert.equal(pick.game.state.pokemonRecords[0].trainerId,'b');
  }
});

for(const claim of [true,false])for(const protect of [true,false])test('Quick Ball with Professor, overlapping advances, recovery and Presence '+protect+', Vulture '+claim,()=>{
  const initial=penalizedQuickBall(),s=initial.state;
  require('./double-major-test-fixture')(s,'b','Professor');
  s.players.push({id:'c',siteUserId:'casey',name:'Casey',perks:['Vulture'],balance:2000,inventory:[]});
  initial.members.push({userId:'casey',role:'player'});
  const load=r=>{assert.ok(r.ok,r.error);return JSON.parse(JSON.stringify(r.game));};
  let g=load(commands.execute(initial,'actor',input('quick-ball'),'start'));
  const recovery=require('../perk-vulture'),event=g.state.interactionEvents[0];
  assert.deepEqual(event.payload.owners,['b','c','a']);
  const choose=(user,playerId,command,pokemonId)=>{
    const body={playerId,command,pokemonId,activityId:event.id,expectedVersion:g.version,requestId:command};
    g=load(recovery.execute(g,user,body,'answer'));
    assert.ok(recovery.execute(g,user,body,'retry').duplicate);
  };
  choose('target','b','professor','a');
  choose('actor','a','pay-professor');
  assert.deepEqual(g.state.players.map(p=>p.balance),[0,1000,2000]);
  const income=g.state.moneyLedger.find(r=>r.sourceType==='professor-release-payment'&&r.playerId==='b');
  assert.deepEqual([income.amount,income.grossAmount,income.incomeReduction,income.advancePaymentIds],[500,1000,500,['advance-1','advance-2']]);
  if(claim)choose('casey','c','claim','a');
  else{
    choose('casey','c','pass');
    choose('actor','a','archive','a');
  }
  const pending=g.state.interactionEvents.find(e=>e.status==='open');
  assert.equal(pending.sourceType,'quick-ball-choice');
  g=load(require('../class-presence-choice').execute(g,'target',{activityId:pending.id,playerId:'b',protect,requestId:'protect',expectedVersion:g.version},'protect'));
  assert.deepEqual(g.state.players.map(p=>p.balance),[protect?0:2000,protect?1000:2500,claim?0:2000]);
  assert.deepEqual(g.state.pokemonRecords.slice(0,2).map(p=>p.trainerId),[claim?'c':'a',protect?'b':'a']);
  assert.equal(g.state.pokemonRecords.filter(p=>p.acquisitionMetadata?.ability==='fighting-draw').length,protect?0:1);
  if(!claim)assert.equal(g.state.pokemonRecords[0].rosterType,'Legacy');
  for(const d of [...g.undoFoundation.decisions].reverse()){
    if(d.status==='available')g=load(undo.execute(g,'host',{command:'undo',decisionId:d.id,requestId:'undo-'+d.id,expectedVersion:g.version},'undo'));
  }
  assert.deepEqual(g.state.players.map(p=>p.balance),[2000,0,2000]);
  assert.deepEqual(g.state.pokemonRecords,s.pokemonRecords);
  assert.equal(g.state.moneyLedger?.length||0,0);
});

function presenceFixture(secondary=false){
 const game=fixture(),p=game.state.players[1];p.siteUserId='target';game.members.push({userId:'target'});
 Object.assign(p,{trainerClass:'Ace Trainer',trainerClassInstanceId:'ace'});game.state.classStateByPlayerId={b:{className:'Ace Trainer',instanceId:'ace',presence:2,presenceGymKey:'Kanto:G3'}};
 if(secondary){p.trainerClass='Sage';p.trainerClassInstanceId='sage';game.state.classStateByPlayerId.b={className:'Sage',instanceId:'sage'};Object.assign(require('./double-major-test-fixture')(game.state,'b','Ace Trainer'),{presence:2,presenceGymKey:'Kanto:G3'});}
 return game;
}
for(const protect of [true,false])for(const secondary of [true,false])test('Quick Ball Presence cost, owner choice, reload, retry and undo '+protect+' '+secondary,()=>{
 const game=presenceFixture(secondary);game.state.players[1].moveAccessGrants=[{id:'grant',pokemonRecordId:'b',moveName:'Surf'}];
 const before=structuredClone(game),r=commands.execute(game,'actor',input('quick-ball'),'now');assert.equal(r.ok,true,r.error);assert.deepEqual(game,before);
 const saved=JSON.parse(JSON.stringify(r.game)),event=saved.state.interactionEvents[0],choice=require('../class-presence-choice');
 assert.equal(saved.state.pokemonRecords[0].status,'Released');assert.equal(saved.state.pokemonRecords[1].trainerId,'b');assert.equal(saved.state.players[0].inventory.some(t=>t.id==='quick'),false);
 assert.equal(require('../interaction-situation-lifecycle').isBlocking(event),true);assert.equal(commands.execute(saved,'actor',input('quick-ball'),'retry').duplicate,true);
 assert.equal(commands.execute(saved,'actor',{...input('honey'),expectedVersion:saved.version,requestId:'other'},'now').status,409);
 const body={playerId:'b',activityId:event.id,protect,requestId:'choice',expectedVersion:saved.version};
 assert.equal(choice.execute(saved,'host',body,'now').status,403);assert.equal(choice.execute(saved,'target',{...body,pokemonIds:['a']},'now').status,400);
 const done=choice.execute(saved,'target',body,'later');assert.equal(done.ok,true,done.error);assert.equal(choice.execute(done.game,'target',body,'retry').duplicate,true);
 assert.equal(done.game.state.pokemonRecords[0].status,'Released');assert.equal(done.game.state.pokemonRecords[1].trainerId,protect?'b':'a');
 assert.equal((secondary?done.game.state.doubleMajor.byPlayerId.b:done.game.state.classStateByPlayerId.b).presence,protect?1:2);
 assert.equal(done.game.state.players[protect?1:0].moveAccessGrants[0].id,'grant');assert.equal(require('../interaction-situation-lifecycle').isBlocking(done.game.state.interactionEvents[0]),false);
 const undone=undo.execute(done.game,'host',{command:'undo',decisionId:done.game.undoFoundation.decisions[0].id,requestId:'undo-presence',expectedVersion:done.game.version},'end');assert.equal(undone.ok,true,undone.error);
 assert.deepEqual(undone.game.state.pokemonRecords,before.state.pokemonRecords);assert.deepEqual(undone.game.state.players,before.state.players);assert.equal((secondary?undone.game.state.doubleMajor.byPlayerId.b:undone.game.state.classStateByPlayerId.b).presence,2);
});
for(const protect of [true,false])test('Quick Ball pending Payday charges once and host undo refunds '+protect,()=>{
 const game=presenceFixture();for(const p of game.state.players)p.balance=5000;
 game.state.lingeringStatuses=[{id:'payday',type:'payday',status:'active',targetPlayerId:'b',series:'Kanto',gym:3}];
 const started=commands.execute(game,'actor',input('quick-ball'),'now');assert.equal(started.ok,true,started.error);assert.equal(started.game.state.players[0].balance,4000);
 const choice=require('../class-presence-choice'),done=choice.execute(started.game,'target',{playerId:'b',activityId:started.game.state.interactionEvents[0].id,protect,requestId:'decide',expectedVersion:started.game.version},'later');assert.equal(done.ok,true,done.error);assert.equal(done.game.state.players[0].balance,4000);assert.equal(done.game.paydayPaymentReceipts.length,1);
 const restored=undo.execute(done.game,'host',{command:'undo',decisionId:done.game.undoFoundation.decisions[0].id,requestId:'reverse',expectedVersion:done.game.version},'end');assert.equal(restored.ok,true,restored.error);assert.equal(restored.game.state.players[0].balance,5000);
});
test('Quick Ball pending cancellation restores costs and invalidates the old choice',()=>{
 const game=presenceFixture();game.state.modifierInstances=[{id:'holiday',modifierId:'token-holiday',gymKey:'Kanto:G3',status:'active'}];
 const started=commands.execute(game,'actor',input('quick-ball'),'now');assert.equal(started.ok,true,started.error);assert.equal(started.game.state.players[0].inventory.some(t=>t.id==='quick'),true);
 const restored=undo.execute(started.game,'host',{command:'undo',decisionId:started.game.undoFoundation.decisions[0].id,requestId:'reverse',expectedVersion:started.game.version},'end');assert.equal(restored.ok,true,restored.error);assert.deepEqual(restored.game.state.pokemonRecords,game.state.pokemonRecords);assert.deepEqual(restored.game.state.tokenHolidayUses,[]);
 assert.equal(require('../class-presence-choice').execute(restored.game,'target',{playerId:'b',activityId:started.game.state.interactionEvents[0].id,protect:true,requestId:'stale',expectedVersion:restored.game.version},'later').status,409);
});
test('Quick Ball unaffordable Payday and stale target do not partially mutate',()=>{
 const game=presenceFixture();game.state.players.forEach(p=>p.balance=0);game.state.lingeringStatuses=[{id:'payday',type:'payday',status:'active',targetPlayerId:'b',series:'Kanto',gym:3}];
 const before=structuredClone(game);assert.equal(commands.execute(game,'actor',input('quick-ball'),'now').status,409);assert.deepEqual(game,before);
 game.state.lingeringStatuses=[];const r=commands.execute(game,'actor',input('quick-ball'),'now');r.game.state.pokemonRecords[1].name='Raichu';const changed=structuredClone(r.game);
 assert.equal(require('../class-presence-choice').execute(r.game,'target',{playerId:'b',activityId:r.game.state.interactionEvents[0].id,protect:false,requestId:'changed',expectedVersion:r.game.version},'later').status,409);assert.deepEqual(r.game,changed);
});

for(const protect of [true,false])test('Quick Ball Presence pays theft rewards only for a completed transfer '+protect,()=>{
 const game=presenceFixture();game.state.players[0].balance=50;game.state.players[1].balance=100;game.state.players[1].perks=['Insurance Fraud'];
 game.state.modifierInstances=[{id:'bounty',modifierId:'type-bounty',gymKey:'Kanto:G3',status:'active',parameters:{types:['Electric']}}];
 const started=commands.execute(game,'actor',input('quick-ball'),'now');assert.equal(started.ok,true,started.error);assert.equal(started.game.state.players[0].balance,50);assert.equal(started.game.state.players[1].balance,100);
 const done=require('../class-presence-choice').execute(started.game,'target',{playerId:'b',activityId:started.game.state.interactionEvents[0].id,protect,requestId:'choose',expectedVersion:started.game.version},'later');assert.equal(done.ok,true,done.error);
 assert.equal(done.game.state.players[0].balance,protect?50:1050);assert.equal(done.game.state.players[1].balance,protect?100:3100);
 const restored=undo.execute(done.game,'host',{command:'undo',decisionId:done.game.undoFoundation.decisions[0].id,requestId:'undo-rewards',expectedVersion:done.game.version},'end');assert.equal(restored.ok,true,restored.error);assert.equal(restored.game.state.players[0].balance,50);assert.equal(restored.game.state.players[1].balance,100);
});

for(const answer of ['claim','pass'])test('Quick Ball Shelter '+answer+' retains activation cost until source undo',()=>{
 const g=fixture(),b=g.state.players[1];Object.assign(b,{siteUserId:'breeder',trainerClass:'Breeder'});
 g.members.push({userId:'breeder',role:'player'});
 const c=input('quick-ball'),r=commands.execute(g,'actor',c,'now');assert.ok(r.ok,r.error);
 const load=x=>JSON.parse(JSON.stringify(x));
 let game=load(r.game);
 const source=game.undoFoundation.decisions.at(-1),event=game.state.interactionEvents[0];
 assert.equal(event.sourceType,'rescue-shelter-choice');assert.ok(!game.state.players[0].inventory.some(t=>t.id==='quick'));
 assert.equal(game.state.pokemonRecords[0].status,'Active');assert.ok(commands.execute(game,'actor',c,'retry').duplicate);
 const api=require('../roster-commands'),reply={command:'shelter-response',playerId:'b',activityId:event.id,choice:answer,requestId:'answer',expectedVersion:game.version};
 assert.equal(api.execute(game,'actor',reply,'no').status,403);
 const res=api.execute(game,'breeder',reply,'response');assert.ok(res.ok,res.error);game=load(res.game);
 assert.ok(api.execute(game,'breeder',reply,'retry').duplicate);
 const mon=id=>game.state.pokemonRecords.find(p=>p.id===id);
 assert.equal(mon('a').rosterType,answer==='claim'?'Daycare':'Released');
 assert.equal(mon('b').trainerId,answer==='claim'?'b':'a');
 const correct=id=>undo.execute(game,'host',{command:'undo',decisionId:id,requestId:'undo-'+id,expectedVersion:game.version},'later');
 assert.equal(correct(source.id).ok,false);
 for(const d of game.undoFoundation.decisions.slice(1).reverse()){
   const u=correct(d.id);assert.ok(u.ok,u.error);game=load(u.game);
 }
 assert.deepEqual(game.state.interactionEvents[0],event);assert.ok(!game.state.players[0].inventory.some(t=>t.id==='quick'));
 const reset=correct(source.id);assert.ok(reset.ok,reset.error);
 assert.deepEqual(reset.game.state.players,g.state.players);assert.deepEqual(reset.game.state.pokemonRecords,g.state.pokemonRecords);
});

test('Quick Ball Shelter keeps the Token Holiday use and Payday charge until the declaration is undone',()=>{
 const g=fixture();Object.assign(g.state.players[1],{trainerClass:'Breeder',siteUserId:'breeder',balance:1000});g.state.players[0].balance=3000;
 g.state.modifierInstances=[{id:'holiday',modifierId:'token-holiday',gymKey:'Kanto:G3',status:'active'}];
 g.state.lingeringStatuses=[{id:'pay',type:'payday',status:'active',series:'Kanto',gym:3,targetPlayerId:'b'}];
 const started=commands.execute(g,'actor',input('quick-ball'),'now');assert.ok(started.ok,started.error);
 let next=started.game;assert.equal(next.state.tokenHolidayUses.length,1);
 assert.equal(next.state.players[0].balance,2000);assert.deepEqual(next.state.players[0].inventory,g.state.players[0].inventory);
 const reply={command:'shelter-response',choice:'claim',playerId:'b',activityId:next.state.interactionEvents[0].id,requestId:'shelter',expectedVersion:next.version};
 const r=require('../roster-commands').execute(next,'breeder',reply,'later');assert.ok(r.ok,r.error);next=r.game;
 assert.ok(!require('../route-encounter-eligibility').eligible(next.state).some(p=>p.id==='a'));
 for(const d of next.undoFoundation.decisions.slice().reverse()){
   const u=undo.execute(next,'host',{command:'undo',decisionId:d.id,requestId:d.id,expectedVersion:next.version},'undo');assert.ok(u.ok,u.error);next=u.game;
 }
 assert.equal(next.state.tokenHolidayUses.length,0);assert.deepEqual(next.state.players,g.state.players);
});
test('passing Shelter resumes Quick Ball release recovery and the original theft target can still spend Presence',()=>{
 const g=presenceFixture(),breeder={id:'shelter',trainerClass:'Breeder',siteUserId:'breeder',inventory:[],name:'Breeder'};g.state.players.push(breeder);
 Object.assign(g.state.players[0],{perks:['Backup Save']});
 let r=commands.execute(g,'actor',input('quick-ball'),'activate');assert.ok(r.ok,r.error);
 let game=r.game;
 const open=()=>game.state.interactionEvents.find(e=>e.status==='open');
 const answer=(api,user,playerId,command,extra={})=>{
   const response=api.execute(game,user,{playerId,command,activityId:open().id,requestId:command,expectedVersion:game.version,...extra},'answer');
   assert.ok(response.ok,response.error);game=JSON.parse(JSON.stringify(response.game));
 };
 answer(require('../roster-commands'),'breeder','shelter','shelter-response',{choice:'pass'});
 assert.equal(open().sourceType,'vulture-choice');
 answer(require('../perk-vulture'),'actor','a','pass');
 assert.equal(open().sourceType,'quick-ball-choice');
 const protect=require('../class-presence-choice').execute(game,'target',{playerId:'b',activityId:open().id,protect:true,requestId:'protect',expectedVersion:game.version},'protect');
 assert.ok(protect.ok,protect.error);game=protect.game;
 assert.equal(game.state.pokemonRecords[0].status,'Released');assert.equal(game.state.pokemonRecords[1].trainerId,'b');
 for(const d of game.undoFoundation.decisions.slice().reverse()){
   const u=undo.execute(game,'host',{command:'undo',decisionId:d.id,requestId:d.id,expectedVersion:game.version},'undo');assert.ok(u.ok,u.error);game=u.game;
 }
 assert.deepEqual(game.state.pokemonRecords,g.state.pokemonRecords);assert.deepEqual(game.state.players,g.state.players);
});

const picks=require('../class-bonus-choice'),roster=require('../roster-commands');
let bonusSeq=0;
function checkedBonus(api,g,user,command){
 const body={...command,requestId:'encounter-lucky-'+ ++bonusSeq,expectedVersion:g.version};
 const r=api.execute(g,user,body,'now');assert.ok(r.ok,r.error);
 const saved=JSON.parse(JSON.stringify(r.game));
 assert.ok(api.execute(saved,user,body,'later').duplicate);
 return saved;
}
const answerBonus=(g,choice,id='a')=>checkedBonus(roster,g,id==='a'?'actor':'target',{command:picks.type,playerId:id,choice,stepId:picks.view(g,[id]).stepId});
const undoBonus=g=>checkedBonus(undo,g,'host',{command:'undo',decisionId:g.undoFoundation.decisions.findLast(d=>d.status==='available').id});
for(const mode of ['honey','quick-ball','allow','protect','recovery','both','both-allow','both-protect'])
test('Encounter Token Lucky Break · '+mode+' · only completed acquisitions, reload, retry and reversal',()=>{
 const both=mode.startsWith('both'),presence=mode.includes('allow')||mode.includes('protect'),protect=mode.includes('protect');
 const g=fightingFixture(false,presence),s=g.state,kind=mode==='honey'?'honey':'quick-ball';
 s.players[0].perks=['Lucky Break'];
 s.players[1].siteUserId='target';
 if(!g.members.some(m=>m.userId==='target'))g.members.push({userId:'target',role:'player'});
 if(mode==='recovery'||both){
   Object.assign(s.players[1],{perks:['Vulture','Lucky Break'],balance:4000});
   if(both){
     require('./double-major-test-fixture')(s,'b','Blackbelt');
     Object.assign(s.pokemonRecords[0],{name:'Mankey',currentSpecies:'Mankey'});
     s.players[0].pokemon=['Mankey'];
     s.v2.routeEncounterBySeriesId.Kanto.routes[0].encounterResults[0].revisions[0].displayName='Mankey';
   }
 }
 let game=checkedBonus(commands,g,'actor',input(kind));
 const open=()=>game.state.interactionEvents.find(e=>e.status==='open');
 if(mode==='recovery'||both){
   assert.equal(picks.pending(game.state),undefined);
   game=checkedBonus(require('../perk-vulture'),game,'target',{activityId:open().id,playerId:'b',command:both?'claim':'pass',...(both?{pokemonId:'a'}:{})});
 }
 if(presence){
   assert.equal(picks.view(game,['a']),undefined);
   game=checkedBonus(require('../class-presence-choice'),game,'target',{activityId:open().id,playerId:'b',protect});
 }
 assert.equal(game.state.players[0].inventory.some(i=>i.id===(kind==='honey'?'honey':'quick')),false);
 if(kind==='quick-ball'){
   assert.equal(game.state.pokemonRecords.find(p=>p.id==='a').status,both?'Active':'Released');
   assert.equal(game.state.pokemonRecords.find(p=>p.id==='b').trainerId,protect?'b':'a');
 }
 const beforeDraw=game;
 if(both){
   assert.equal(picks.view(game,['a']),undefined);
   assert.ok(picks.view(game,['b']));
   game=answerBonus(game,'pass','b');
   assert.equal(require('../perk-lucky-break').availableForPlayer(game.state,'b'),true);
 }
 if(!protect){
   const first=picks.view(game,['a']).name;
   assert.equal(picks.view(game,['b']),undefined);
   game=answerBonus(game,'compare');
   const extra=picks.view(game,['a']).reroll;
   assert.notEqual(extra,first);
   game=answerBonus(game,'reroll');
   assert.ok(game.state.pokemonRecords.some(p=>p.acquiredSpeciesName===extra&&p.trainerId==='a'&&p.acquisitionMetadata?.ability==='fighting-draw'));
   assert.equal(game.state.players[0].balance,7000);
   game=undoBonus(undoBonus(game));
 }else{
   assert.equal(picks.view(game,['a']),undefined);
   assert.ok(require('../perk-lucky-break').availableForPlayer(game.state,'a'));
 }
 if(both)game=undoBonus(game);
 assert.deepEqual(picks.view(game,['a','b']),picks.view(beforeDraw,['a','b']));
 if(both||mode==='recovery')game=undoBonus(game);
 game=undoBonus(game);
 assert.deepEqual(game.state.players,g.state.players);
 assert.deepEqual(game.state.pokemonRecords,g.state.pokemonRecords);
});

test('Honey cannot turn a rolled Umbreon still at Eevee into a free choice',()=>{
  const game=fixture();
  Object.assign(game.state.pokemonRecords[1],{name:'Eevee',currentSpecies:'Eevee',seriesEvolutionLockSpeciesName:'Umbreon',seriesEvolutionLockSpeciesId:'197',seriesEvolutionLockSeriesId:'Kanto'});
  const result=commands.execute(game,'actor',input('honey'),'now');
  assert.equal(result.ok,true,result.error);
  const copy=result.game.state.pokemonRecords[0];
  assert.equal(copy.name,'Eevee');
  assert.equal(copy.seriesEvolutionLockSpeciesName,'Umbreon');
});

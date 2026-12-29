'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const commands=require('../perk-commands'),root=require('../referee-resolution-command');
const {passAll,undeclaredFixture}=require('./referee-response-fixture');
const now='2026-12-29T10:00:00Z',reload=g=>JSON.parse(JSON.stringify(g));
function ok(result){assert.ok(result.ok,result.error);return reload(result.game);}
function room(token='iron-ball-curse'){
  const g=undeclaredFixture(),s=g.state,e=s.interactionEvents[0],r=s.tokenConsumptions[0];
  g.members=[{userId:'host',role:'owner'},{userId:'blair',role:'player'},{userId:'casey',role:'player'}];
  for(const [i,p] of s.players.entries())Object.assign(p,{siteUserId:g.members[i].userId,perks:[],balance:500,inventory:[]});
  const name=require('../token-effect-contract').definitionFor(token).name;
  Object.assign(e.payload,{tokenId:token,tokenName:name,targetPokemonId:'abra',targetPlayerId:'b',selectedRosterInstanceIds:['abra']});
  Object.assign(r,{tokenDefinitionId:token,tokenName:name});
  Object.assign(r.inventoryItem,{tokenDefinitionId:token,name});
  s.players[1].perks=['Emergency Exit','Insurance Fraud'];
  s.pokemonRecords.push({...s.pokemonRecords[0],id:'eevee',name:'Eevee'},{...s.pokemonRecords[0],id:'other',trainerId:'c'});
  g.activity=structuredClone(s.interactionEvents);
  return g;
}
function resolve(g){
  g=passAll(g);
  const input={activityId:'root',promptId:'event:root',playerId:'a',requestId:'root',expectedVersion:g.version};
  const next=ok(root.apply(g,input,now));
  if(next.state.interactionEvents[0].status==='resolved')assert.ok(root.apply(next,input,now).duplicate);
  return next;
}

const exit=require('../perk-emergency-exit'),effects=require('../token-control-effects');
const pending=g=>g.state.interactionEvents.find(e=>e.sourceType==='emergency-exit'&&e.status==='open');
function shift(g){
  const e=pending(g);
  assert.ok(e,JSON.stringify(g.state.log[0]));
  const row=exit.view(g,['b']).choices[0];
  return {command:'emergency-exit',activityId:e.id,playerId:'b',requestId:'shift-'+g.version,expectedVersion:g.version,
    choice:'shift',pokemonId:row.pokemonId,buffId:row.buffId,targetPokemonId:'eevee'};
}
function use(g,c=shift(g)){return ok(commands.execute(g,'blair',c,now));}
function applied(g,id){
  const s=g.state,m=s.pokemonRecords.find(p=>p.id===id);
  return s.lingeringStatuses.filter(r=>r.isCurse&&effects.statusAffectsPokemon(r,m,{state:s,series:s.series,gym:s.gym,phase:'action'}));
}
function sub(g,id='eevee'){
  effects.resolveSubstitutePlacement(g.state,{targetPokemonId:id},{series:'Kanto',gym:1,makeId:()=> 'shield'});
}
function undo(g){
  return ok(require('../undo-commands').execute(g,'host',{command:'undo',requestId:'undo-'+g.version,
    decisionId:g.undoFoundation.decisions.findLast(d=>d.status==='available').id,expectedVersion:g.version},now));
}

test('Emergency Exit shifts the original application first. Substitute consumes the Curse on Eevee',()=>{
  const initial=room();sub(initial);
  const g=resolve(initial),c=shift(g);
  assert.equal(applied(g,'abra').length,1);
  assert.equal(applied(g,'other').length,1);
  assert.deepEqual(exit.view(g,['b']).choices[0].targetIds,['eevee']);
  assert.equal(exit.view(g,['a']),null);
  assert.equal(commands.execute(g,'casey',c,now).ok,false);
  for(const patch of [{targetPokemonId:'other'},{targetPokemonId:'abra'},{expectedVersion:0},{sourcePlayerId:'c'},{buffId:'fake'}])
    assert.equal(commands.execute(g,'blair',{...c,...patch},now).ok,false);
  const done=use(g,c),s=done.state;
  assert.equal(pending(done),undefined);
  for(const id of ['abra','eevee'])assert.equal(applied(done,id).length,0);
  assert.equal(applied(done,'other').length,1);
  const shield=s.lingeringStatuses.find(r=>r.id==='shield');
  assert.equal(shield.status,'consumed');
  assert.equal(shield.consumedByEventId,'root');
  assert.equal(shield.consumedByEffectType,'curse-iron-ball');
  assert.equal(s.interactionEvents.length,2);
  assert.equal(exit.available(s,'b'),false);
  assert.deepEqual(s.moneyLedger,g.state.moneyLedger);
  assert.deepEqual(s.tokenConsumptions,g.state.tokenConsumptions);
  assert.ok(commands.execute(done,'blair',c,now).duplicate);
  const bad=reload(s);bad.lingeringStatuses.find(r=>r.id==='shield').status='active';
  assert.ok(require('../referee-save-guard').snapshotConflict(done,bad));
  const back=undo(done);
  assert.equal(pending(back).id,c.activityId);
  assert.deepEqual(back.state.lingeringStatuses,g.state.lingeringStatuses);
  const passed=use(back,{...shift(back),choice:'pass'});
  assert.equal(exit.available(passed.state,'b'),true);
  assert.equal(applied(passed,'abra').length,1);
  assert.equal(passed.state.lingeringStatuses.find(r=>r.id==='shield').status,'active');
  s.gym=2;assert.ok(exit.available(s,'b'));
});
for(const token of [...Object.keys(effects.STANDARD_CURSE_TYPES),'haze-curse'])test(token+' keeps its source, expiry and untouched applications',()=>{
  const g=resolve(room(token)),source=applied(g,'abra')[0],after=use(g);
  const moved=applied(after,'eevee')[0];
  assert.ok(moved);
  assert.equal(applied(after,'abra').length,0);
  assert.equal(applied(after,'other')[0].id,source.id);
  for(const key of ['sourceEffectId','actorPlayerId','sourceTokenId','createdAt','expiresAtSeries','expiresAtGym','expiresAtPhase'])
    assert.equal(moved[key],source[key],key);
  assert.equal(moved.sourceEffectId,'root');
  assert.deepEqual(undo(after).state.lingeringStatuses,g.state.lingeringStatuses);
});
test('a protected initial hit creates no opportunity, and no legal alternate spends nothing',()=>{
  const g=room();sub(g,'abra');
  assert.equal(pending(resolve(g)),undefined);
  const only=room();only.state.pokemonRecords.splice(1,1);
  assert.equal(pending(resolve(only)),undefined);
});
test('a Common Candy penalty can shift and be absorbed',()=>{
  const initial=room('common-candy');sub(initial);
  const g=resolve(initial),done=use(g);
  assert.equal(done.state.lingeringStatuses[0].status,'consumed');
  assert.ok(!done.state.pokemonRecords.some(m=>m.effectBuffs?.some(b=>b.sourceDefinitionId==='common-candy')));
  assert.deepEqual(undo(done).state.pokemonRecords,g.state.pokemonRecords);
});

for(const protect of [true,false])test('Presence answers the redirected Curse before Substitute, protect='+protect,()=>{
  const original=room();sub(original);
  Object.assign(require('./double-major-test-fixture')(original.state,'b','Ace Trainer'),{presenceGymKey:'Kanto:G1',presence:1});
  const api=require('../class-presence-choice');
  let g=resolve(original);
  const answer=(game,id,protect,extra={})=>ok(api.execute(game,'blair',{activityId:id,playerId:'b',protect,
    expectedVersion:game.version,requestId:'defense-'+game.version,...extra},now));
  if(!pending(g)){
    const p=g.state.interactionEvents[0].payload.presencePending;
    assert.ok(p);
    g=answer(g,'root',false,p.pokemonIds?{pokemonIds:[]}:{});
  }
  const wait=use(g);
  assert.equal(pending(wait).payload.presencePending.pokemonId,'eevee');
  assert.equal(applied(wait,'abra').length,0);
  assert.equal(exit.available(wait.state,'b'),false);
  const done=answer(wait,pending(wait).id,protect);
  assert.equal(applied(done,'abra').length,0);
  assert.equal(applied(done,'eevee').length,0);
  assert.equal(done.state.lingeringStatuses.find(r=>r.id==='shield').status,protect?'active':'consumed');
  const again=undo(done);
  assert.ok(pending(again).payload.presencePending);
  assert.equal(applied(undo(again),'abra').length,1);
});
test('Guardian Angel stops the original application after the donor is released from it',()=>{
  const initial=room();sub(initial);
  initial.state.seriesOrder=['Previous','Kanto'];
  initial.state.lingeringStatuses.push({id:'guardian',type:'victory-road-guardian-angel',series:'Previous',gym:9,status:'active',targetPlayerId:'b',payload:{uses:{}}});
  const guard=(g,id,ids)=>ok(require('../guardian-choice').execute(g,'blair',{playerId:'b',activityId:id,pokemonIds:ids,expectedVersion:g.version,requestId:'guardian-'+g.version},now));
  let g=resolve(initial);
  if(!pending(g))g=guard(g,'root',[]);
  const wait=use(g),id=pending(wait).id;
  assert.ok(pending(wait).payload.guardianPending);
  const done=guard(wait,id,['eevee']);
  assert.equal(done.state.lingeringStatuses.find(r=>r.id==='shield').status,'active');
  assert.equal(done.state.lingeringStatuses.find(r=>r.id==='guardian').payload.uses['["Kanto",1]'].sourceId,'root');
  for(const record of ['abra','eevee'])assert.equal(applied(done,record).length,0);
  assert.ok(pending(undo(done)).payload.guardianPending);
});
test('a later Iron Barbs decision is independent of redirecting the hit',()=>{
  const initial=room();initial.state.players[1].perks.push('Iron Barbs');sub(initial);
  const g=resolve(initial),done=use(g);
  const barbs=done.state.interactionEvents.find(e=>e.sourceType==='iron-barbs');
  assert.equal(done.state.liveTable.currentPendingEventId,barbs.id);
  assert.equal(done.state.interactionEvents.filter(e=>e.sourceType==='iron-barbs').length,1);
});
for(const shield of [true,false])test('Devolve restores the donor and checks the recipient’s own evolutionary line, shield='+shield,()=>{
  const initial=room('devolve-token'),mons=initial.state.pokemonRecords;
  mons[0].name=mons[2].name='Raichu';mons[1].name='Magneton';
  initial.state.interactionEvents[0].payload.speciesName='Raichu';
  if(shield)sub(initial);
  const g=resolve(initial);
  const species=game=>game.state.pokemonRecords.map(p=>require('../team-form-rules').committedSpecies(p));
  assert.deepEqual(species(g),['Pikachu','Magneton','Pikachu']);
  const done=use(g);
  assert.deepEqual(species(done),['Raichu',shield?'Magneton':'Magnemite','Pikachu']);
  assert.deepEqual(species(undo(done)),species(g));
});

for(const protectedTarget of [true,false])test('a locked Party keeps its slots and only the shifted Iron Ball changes, shield='+protectedTarget,()=>{
  const g=require('./current-transfer-locked-fixture')('curse-iron-ball');
  const s=g.state,team=state=>state.battleTeams['Kanto:G3'].a;
  s.players[0].perks=['Emergency Exit'];
  s.players.push({id:'other',name:'Blair',inventory:[]});
  if(protectedTarget)effects.resolveSubstitutePlacement(s,{targetPokemonId:'target'},{series:'Kanto',gym:3,makeId:()=> 'shield'});
  const e={id:'original-event',actorPlayerId:'other',series:s.series,gym:s.gym,phase:'battle',status:'resolved',payload:{tokenId:'iron-ball-curse',tokenName:'Iron Ball'}};
  s.interactionEvents.push(e);
  s.phaseState['Kanto:G3'].battlePhase.revisionWindows.push({sourceActivityId:e.id,status:'open',affectedPlayerId:'a',affectedPokemonRecordId:'donor'});
  exit.open({state:{lingeringStatuses:[]}},g,e,{result:'resolved',statusIds:['curse']},now);
  const cmd={command:'emergency-exit',choice:'shift',playerId:'a',activityId:pending(g).id,pokemonId:'donor',buffId:'curse',
    targetPokemonId:'target',expectedVersion:g.version,requestId:'shift'};
  const done=ok(commands.execute(g,'alice',cmd,now));
  assert.deepEqual(team(done.state).selected,team(s).selected);
  assert.equal(team(s).lockedSlots[0].setSnapshot.item,'Iron Ball');
  assert.equal(team(done.state).lockedSlots[0].setSnapshot.item,'');
  assert.equal(team(done.state).lockedSlots[1].setSnapshot.item,protectedTarget?'':'Iron Ball');
  assert.deepEqual(team(done.state).lockedSlots[2],team(s).lockedSlots[2]);
  const windows=done.state.phaseState['Kanto:G3'].battlePhase.revisionWindows;
  assert.deepEqual(windows.map(w=>w.affectedPokemonRecordId),protectedTarget?[]:['target']);
  const restored=undo(done);
  assert.deepEqual(team(restored.state),team(s));
  assert.deepEqual(restored.state.phaseState,s.phaseState);
});

test('Downgrade replaces only the locked member and opens mandatory set repair',()=>{
  const g=require('./current-transfer-locked-fixture')('curse-iron-ball'),s=g.state,k='Kanto:G3';
  s.players[0].perks=['Downgrade'];
  s.phaseState[k].battlePhase.substep='teamPreview';
  for(const slot of s.teambuilder.buildsByPlayerId.a[0].slots){
    slot.moves=slot.moves.filter(m=>m!=='Protect');
    s.battleTeams[k].a.lockedSlots[slot.slotIndex].setSnapshot=structuredClone(slot);
  }
  s.players.push({id:'other',name:'Blair',inventory:[]});
  const event={id:'original-event',actorPlayerId:'other',series:s.series,gym:s.gym,phase:'battle',status:'resolved',payload:{tokenId:'iron-ball-curse',tokenName:'Iron Ball'}};
  s.interactionEvents.push(event);
  exit.open({state:{pokemonRecords:s.pokemonRecords,lingeringStatuses:[]}},g,event,{result:'resolved',statusIds:['curse']},now,['donor']);
  const pool=require('../perk-downgrade').candidates(s,'a','donor',now);
  assert.ok(pool.some(r=>r.id==='banette'));
  s.pokemonTierOverrides=Object.fromEntries(pool.map(r=>[r.id,{balanceTier:'poke',balanceTierLabel:'Poke'}]));
  assert.equal(exit.view(g,['a']).exchanges.length,0);
  assert.equal(commands.execute(g,'alice',{...exchange(g),playerId:'a',pokemonId:'donor'},now).ok,false);
  delete s.pokemonTierOverrides.banette;
  const done=ok(commands.execute(g,'alice',{...exchange(g),playerId:'a',pokemonId:'donor'},now));
  const state=done.state,id=state.pokemonRecords.at(-1).id,team=state.battleTeams[k].a;
  assert.deepEqual(team.selected,s.battleTeams[k].a.selected.map(p=>p==='donor'?id:p));
  assert.equal(state.phaseState[k].battlePhase.revisionWindows.at(-1).affectedPokemonRecordId,id);
  const draft=state.teambuilder.buildsByPlayerId.a[0],scope=require('../player-revision-scope');
  assert.deepEqual(scope.draftErrors(state,'a',draft),[]);
  const changed=structuredClone(draft);
  changed.slots.find(slot=>slot.pokemonRecordId!==id).moves=['Surf'];
  assert.ok(scope.draftErrors(state,'a',changed).length);
  const repair=reload(done),slot=repair.state.teambuilder.buildsByPlayerId.a[0].slots.find(slot=>slot.pokemonRecordId===id);
  Object.assign(slot,{moves:['Shadow Ball'],ability:'Insomnia',nature:'Timid',level:100});
  const saved=ok(require('../player-draft-commands').save(done,'alice',{command:'save-draft',requestId:'draft-repair',
    expectedVersion:done.version,playerId:'a',draft:repair.state.teambuilder.buildsByPlayerId.a[0]},now));
  const confirmed=ok(require('../player-team-commands').execute(saved,'alice',{command:'confirm-revision',playerId:'a',
    windowId:state.phaseState[k].battlePhase.revisionWindows.at(-1).id,buildId:'draft',gymId:k,requestId:'repair',expectedVersion:saved.version},now));
  assert.equal(confirmed.state.phaseState[k].battlePhase.revisionWindows.at(-1).status,'confirmed');
  const restored=undo(undo(confirmed));
  assert.deepEqual(restored.state.battleTeams,s.battleTeams);
  assert.deepEqual(restored.state.phaseState,s.phaseState);
});
for(const first of ['shift','exchange'])test('Downgrade and Emergency Exit can resolve on distinct hits, first '+first,()=>{
  const initial=downgradeRoom(),mons=initial.state.pokemonRecords;
  mons.push({...mons[0],id:'second'});
  const g=resolve(initial);
  assert.equal(exit.view(g,['b']).exchanges.length,2);
  const next=use(g,first==='shift'?shift(g):exchange(g)),v=exit.view(next,['b']);
  assert.deepEqual([...v.choices,...v.exchanges].map(r=>r.pokemonId),['second']);
  const done=use(next,first==='shift'?{...exchange(next),pokemonId:'second'}:shift(next));
  assert.equal(pending(done),undefined);
});
function downgradeRoom(both=true,token='iron-ball-curse'){
  const g=room(token),s=g.state;
  s.players[1].perks=both?['Downgrade','Emergency Exit']:['Downgrade'];
  s.pokemonRecords[0].name=s.interactionEvents[0].payload.speciesName='Garchomp';
  s.pokemonRecords[0].effectBuffs=[{id:'old',status:'active',type:'badgeReduction',amount:1}];
  return g;
}
const exchange=(g,choice='downgrade')=>({command:'emergency-exit',playerId:'b',requestId:'exchange-'+g.version,
  choice,expectedVersion:g.version,activityId:pending(g).id,...(choice==='downgrade'?{pokemonId:'abra'}:{})});
test('Downgrade and Emergency Exit use the same hit once, with private choices, retry and correction',()=>{
  const g=resolve(downgradeRoom()),v=exit.view(g,['b']);
  assert.ok(v?.choices.length);assert.equal(exit.view(g,['a']),null);
  assert.deepEqual(v.exchanges,[{pokemonId:'abra',tier:'Great Elite'}]);
  const c=exchange(g);
  for(const patch of [{pokemonId:'eevee'},{expectedVersion:0},{selected:'Gengar'}])
    assert.equal(commands.execute(g,'blair',{...c,...patch},now).ok,false);
  assert.equal(commands.execute(g,'casey',c,now).ok,false);
  const done=use(g,c),s=done.state,mon=s.pokemonRecords.at(-1);
  assert.ok(commands.execute(done,'blair',c,now).duplicate);
  assert.equal(s.pokemonRecords[0].status,'Removed');
  assert.equal(mon.source,'Downgrade');
  assert.equal(mon.trainerId,'b');
  assert.ok(!mon.effectBuffs?.length);
  assert.equal(pending(done),undefined);
  assert.ok(exit.available(s,'b'));assert.ok(!require('../perk-downgrade').available(s,'b'));
  assert.equal(commands.execute(done,'blair',shift(g),now).ok,false);
  const restored=undo(done);
  assert.deepEqual(restored.state.pokemonRecords,g.state.pokemonRecords);
  assert.equal(use(restored,exchange(restored)).state.pokemonRecords.at(-1).name,mon.name);
  const shifted=use(g);
  assert.equal(pending(shifted),undefined);
  assert.ok(require('../perk-downgrade').available(shifted.state,'b'));
});
test('Downgrade works alone after Clear Smog, skips prevented effects and lets the owner pass',()=>{
  const g=resolve(downgradeRoom(false,'clear-smog'));
  assert.equal(exit.view(g,['b'])?.exchanges.length,1);
  assert.equal(pending(use(g,exchange(g,'pass'))),undefined);
  const protectedRoom=downgradeRoom(false);sub(protectedRoom,'abra');
  assert.equal(pending(resolve(protectedRoom)),undefined);
});
test('Downgrade privately commits before Lucky Break, keeps both draws across undo and spends only on compare',()=>{
  const start=downgradeRoom(false);
  start.state.players[1].perks.push('Lucky Break');
  const g=resolve(start),wait=use(g,exchange(g)),first=exit.view(wait,['b']).comparison.name;
  assert.ok(first);assert.ok(!wait.state.luckyBreakWheelUses?.length);
  assert.equal(exit.view(wait,['a']),null);
  assert.equal(commands.execute(wait,'blair',exchange(wait,'pass'),now).ok,false);
  const pair=use(wait,exchange(wait,'compare')),other=exit.view(pair,['b']).comparison.other;
  assert.ok(other);assert.equal(pair.state.luckyBreakWheelUses.length,1);
  const done=use(pair,exchange(pair,'second'));
  assert.equal(done.state.pokemonRecords.at(-1).name,other);
  const restored=undo(undo(done));
  assert.equal(exit.view(use(restored,exchange(restored,'compare')),['b']).comparison.other,other);
  assert.equal(use(restored,exchange(restored,'first')).state.pokemonRecords.at(-1).name,first);
});

function trapRoom(from='Pikachu',to='Eevee'){
  const g=room('arena-trap'),s=g.state;
  s.gym=s.interactionEvents[0].gym=3;
  s.phaseState={'Kanto:G3':{currentPhase:'action'}};
  s.pokemonRecords[0].name=s.interactionEvents[0].payload.speciesName=from;
  s.pokemonRecords[1].name=to;
  s.players[1].badgePoints=20;
  g.activity=structuredClone(s.interactionEvents);
  return g;
}
const trap=g=>g.state.lingeringStatuses.find(r=>r.type==='arena-trap');
test('Downgrade ends Arena Trap without transferring the lock, immunity or compensation and undo restores it',()=>{
  const start=trapRoom();
  start.state.players[1].perks=['Downgrade','Emergency Exit'];
  const g=resolve(start);
  assert.equal(exit.view(g,['b']).exchanges[0].pokemonId,'abra');
  const done=use(g,exchange(g)),s=done.state;
  assert.equal(trap(done).status,'expired');
  assert.deepEqual(effects.forcedTeamRequirements(s,'b',s).rosterInstanceIds,[]);
  assert.equal(effects.pokemonHasCurseImmunity(s,s.pokemonRecords.at(-1),s),false);
  assert.deepEqual(effects.pendingArenaTrapCustomizations(s,'b',s),[]);
  assert.deepEqual(s.battleTeams['Kanto:G3'].b.selected,[]);
  assert.equal(compensate(done).ok,false);
  const restored=undo(done);
  assert.deepEqual(trap(restored),trap(g));
  assert.deepEqual(restored.state.battleTeams,g.state.battleTeams);
  assert.deepEqual(restored.state.teambuilder,g.state.teambuilder);
});
const compensate=g=>require('../arena-trap-owner-commands').execute(g,'blair',{command:'arena-trap-choice',
  playerId:'b',sourceStatusId:trap(g).id,kind:'ability',name:'Adaptability',requestId:'pay',expectedVersion:g.version},now);
for(const required of [true,false])test('Arena Trap shifts the original lock and immunity, new compensation required='+required,()=>{
  const g=resolve(required?trapRoom():trapRoom('Abra','Pikachu'));
  assert.equal(trap(g).payload.customization.required,!required);
  assert.match(compensate(g).error,/Emergency Exit/);
  const c=shift(g),done=use(g,c),s=done.state,r=trap(done);
  assert.equal(r.sourceEffectId,'root');assert.equal(r.id,trap(g).id);
  assert.deepEqual(s.battleTeams['Kanto:G3'].b.selected,['eevee']);
  assert.deepEqual(s.battleTeams['Kanto:G3'].b.forcedMemberStatusIds,[r.id]);
  assert.deepEqual(effects.forcedTeamRequirements(s,'b',s).rosterInstanceIds,['eevee']);
  assert.equal(effects.pokemonHasCurseImmunity(s,s.pokemonRecords[0],s),false);
  assert.equal(effects.pokemonHasCurseImmunity(s,s.pokemonRecords[1],s),true);
  assert.equal(r.payload.customization.required,required);
  assert.equal(r.payload.customization.tierStepsBelow,required?2:0);
  assert.equal(r.payload.forcedTeamMutation.rosterInstanceId,'eevee');
  assert.equal(require('../arena-trap-save-guard').snapshotConflict(done,reload(s)),'');
  assert.equal(commands.execute(done,'blair',c,now).duplicate,true);
  assert.deepEqual(s.moneyLedger,g.state.moneyLedger);
  assert.deepEqual(s.tokenConsumptions,g.state.tokenConsumptions);
  const paid=compensate(done);
  assert.equal(paid.ok,required,paid.error);
  if(required){
    const granted=ok(paid);
    assert.equal(granted.state.pokemonRecords[1].effectBuffs[0].sourceStatusId,r.id);
    assert.deepEqual(undo(granted).state.lingeringStatuses,s.lingeringStatuses);
  }
  const back=undo(done);
  assert.deepEqual(back.state.teambuilder,g.state.teambuilder);
  assert.deepEqual(back.state.battleTeams,g.state.battleTeams);
  assert.deepEqual(trap(back),trap(g));
  const pass=use(back,{...shift(back),choice:'pass'});
  assert.equal(compensate(pass).ok,!required);
});
test('Arena Trap absorbed by Substitute leaves no lock, compensation or new Token cost',()=>{
  const initial=trapRoom('Abra','Eevee');sub(initial);
  const g=resolve(initial),done=use(g),s=done.state;
  assert.deepEqual(effects.forcedTeamRequirements(s,'b',s).rosterInstanceIds,[]);
  assert.deepEqual(s.battleTeams['Kanto:G3'].b.selected,[]);
  assert.equal(s.lingeringStatuses.find(r=>r.id==='shield').status,'consumed');
  assert.equal(effects.pendingArenaTrapCustomizations(s,'b',s).length,0);
  assert.equal(compensate(done).ok,false);
  assert.deepEqual(s.tokenConsumptions,g.state.tokenConsumptions);
  assert.deepEqual(undo(done).state.lingeringStatuses,g.state.lingeringStatuses);
});
test('Arena Trap preserves voluntary picks, rejects an unaffordable replacement, and never duplicates a drafted recipient',()=>{
  const initial=trapRoom(),s=initial.state;
  s.players[1].badgePoints=0;
  s.pokemonRecords.push({...s.pokemonRecords[1],id:'expensive',name:'Garchomp'});
  const build=require('../arena-trap-authority').prepareCurrentDraft(s,'b');
  build.slots=['abra','eevee'].map((pokemonRecordId,slotIndex)=>({pokemonRecordId,slotIndex,assignedBadgePoints:0,nature:'Quiet'}));
  s.battleTeams={'Kanto:G3':{b:{selected:['abra','eevee'],badgeBoosts:[0,0],selectedBattleSpecies:['Pikachu','Eevee']}}};
  const g=resolve(initial),c=shift(g);
  assert.deepEqual(exit.view(g,['b']).choices[0].targetIds,['eevee']);
  assert.equal(commands.execute(g,'blair',{...c,targetPokemonId:'expensive'},now).ok,false);
  const done=use(g,c);
  assert.deepEqual(done.state.battleTeams['Kanto:G3'].b.selected,['abra','eevee']);
  assert.deepEqual(done.state.teambuilder.buildsByPlayerId.b[0].slots[0],build.slots[0]);
  assert.deepEqual(effects.forcedTeamRequirements(done.state,'b',done.state).rosterInstanceIds,['eevee']);
});

for(const shield of [false,true])test('Ability Hex restores the original set and keeps Sabotage attribution for Martyrdom, shield='+shield,()=>{
  const g=require('./martyrdom-fixture')(),s=g.state,key='Kanto:G3',e=s.interactionEvents[0];
  const hex=require('../class-ability-hex'),sage=require('../class-martyrdom');
  s.players[1].perks=['Emergency Exit'];
  s.lingeringStatuses=[];
  const slots=s.battleTeams[key].aroma.lockedSlots,draft=s.teambuilder.buildsByPlayerId.aroma[0].slots;
  for(const [i,r] of slots.entries()){
    r.setSnapshot.item=draft[i].item;
    r.setSnapshot.ability=draft[i].ability='Overgrow';
    r.adaptiveSets=[{ability:'Overgrow'},{ability:'Leaf Guard'}];
  }
  if(shield)effects.resolveSubstitutePlacement(s,{targetPokemonId:'a-2'},{series:'Kanto',gym:3,makeId:()=> 'shield'});
  Object.assign(e,{phase:'battle',sourceType:'class-activation',title:'Ability Hex',
    payload:{classAbility:'ability-hex',tokenId:'ability-hex-curse',forcedAbility:'Truant',speciesName:'Meganium',excludedRosterInstanceIds:['a-2']}});
  const result=hex.resolve(s,e,{series:s.series,gym:s.gym,phase:'battle',now});
  e.payload.persistentStateIds=result.statusIds;
  hex.revise(s,e,now);
  exit.open({state:{lingeringStatuses:[]}},g,e,result,now);
  assert.ok(pending(g));
  const cmd={command:'emergency-exit',choice:'shift',playerId:'aroma',activityId:pending(g).id,pokemonId:'a-1',buffId:result.statusIds[0],
    targetPokemonId:'a-2',expectedVersion:g.version,requestId:'shift'};
  const done=ok(commands.execute(g,'aroma-user',cmd,now)),out=done.state.battleTeams[key].aroma.lockedSlots;
  assert.deepEqual(out[0].adaptiveSets.map(r=>r.ability),['Overgrow','Leaf Guard']);
  assert.deepEqual(out[1].adaptiveSets.map(r=>r.ability),shield?['Overgrow','Leaf Guard']:['Truant','Truant']);
  assert.equal(out[0].setSnapshot.ability,'Overgrow');
  assert.equal(out[1].setSnapshot.ability,shield?'Overgrow':'Truant');
  assert.deepEqual(done.state.phaseState[key].battlePhase.revisionWindows.map(r=>r.affectedPokemonRecordId),shield?[]:['a-2']);
  assert.deepEqual(sage.candidates(done,'ninja').filter(r=>r.trainerId==='aroma').map(r=>r.pokemonId),shield?[]:['a-2']);
  assert.deepEqual(undo(done).state.battleTeams,s.battleTeams);
});

for(const shield of [false,true])test('Devolve clears the donor’s locked species and limits Sabotage repair to the recipient, shield='+shield,()=>{
  const g=require('./current-transfer-repair-fixture')('curse-devolve','sabotage'),s=g.state;
  s.players[0].perks=['Emergency Exit'];
  s.players.push({id:'other',name:'Blair',inventory:[]});
  if(shield)effects.resolveSubstitutePlacement(s,{targetPokemonId:'target'},{series:'Kanto',gym:3,makeId:()=> 'shield'});
  const e={id:'original-event',actorPlayerId:'other',series:s.series,gym:3,phase:'battle',status:'resolved',payload:{tokenId:'devolve-token',tokenName:'Devolve'}};
  s.interactionEvents.push(e);
  exit.open({state:{lingeringStatuses:[]}},g,e,{result:'resolved',statusIds:['curse']},now);
  const done=ok(commands.execute(g,'alice',{command:'emergency-exit',choice:'shift',playerId:'a',activityId:pending(g).id,
    pokemonId:'donor',buffId:'curse',targetPokemonId:'target',expectedVersion:g.version,requestId:'shift'},now));
  const team=done.state.battleTeams['Kanto:G3'].a;
  assert.equal(team.selectedBattleSpecies[0],'Raichu');
  assert.equal(team.lockedSlots[0].selectedBattleSpecies,'Raichu');
  assert.equal(team.lockedSlots[0].setSnapshot.selectedBattleSpecies,'Raichu');
  assert.deepEqual(team.selected,s.battleTeams['Kanto:G3'].a.selected);
  const windows=done.state.phaseState['Kanto:G3'].battlePhase.revisionWindows;
  assert.deepEqual(windows.map(w=>w.affectedPokemonRecordId),shield?[]:['target']);
  assert.deepEqual(undo(done).state.battleTeams,s.battleTeams);
});
test('Common Candy leaves completed Battle teams and past drafts unchanged',()=>{
  const initial=room('common-candy'),s=initial.state;
  s.teambuilder={buildsByPlayerId:{b:[{series:'Previous',gym:9,slots:[{pokemonRecordId:'eevee',level:33}]}]}};
  s.battleTeams={'Previous:G9':{b:{locked:true,lockedSlots:[{pokemonRecordId:'eevee',setSnapshot:{level:33}}]}}};
  const g=resolve(initial),done=use(g);
  assert.deepEqual(done.state.teambuilder,g.state.teambuilder);
  assert.deepEqual(done.state.battleTeams,g.state.battleTeams);
  assert.equal(done.state.pokemonRecords[1].effectBuffs[0].amount,-1);
});

test('shifted Arena Trap expires after the Battle, including only the recipient’s linked compensation',()=>{
  const paid=ok(compensate(use(resolve(trapRoom())))),s=paid.state;
  const lifecycle=require('../referee-lifecycle'),team=s.battleTeams['Kanto:G3'].b;
  const grants=s.pokemonRecords[1].effectBuffs;
  grants.push({id:'independent',status:'active',type:'abilityGrant',abilityName:'Sturdy'});
  s.phaseState['Kanto:G3']={currentPhase:'battle',battlePhase:{substep:'rivalBattles'}};
  assert.equal(lifecycle.settle(s,now).statuses.length,0);
  assert.deepEqual(team.forcedMemberStatusIds,[trap(paid).id]);
  s.phaseState['Kanto:G3'].currentPhase='battle-results';
  const browser=reload(s),patch=lifecycle.settle(s,now);
  assert.ok(lifecycle.merge(browser,patch));
  for(const state of [s,browser]){
    assert.deepEqual(state.battleTeams['Kanto:G3'].b.forcedMemberStatusIds,[]);
    assert.deepEqual(state.battleTeams['Kanto:G3'].b.selected,['eevee']);
    assert.equal(state.pokemonRecords[1].effectBuffs.find(r=>r.sourceStatusId===trap(paid).id).status,'expired');
    assert.equal(state.pokemonRecords[1].effectBuffs.find(r=>r.id==='independent').status,'active');
    assert.equal(effects.pokemonHasCurseImmunity(state,state.pokemonRecords[1],{...state,phase:'battle-results'}),false);
    assert.equal(lifecycle.hasChanges(lifecycle.settle(state,now)),false);
  }
});
test('shifting to a voluntary full-party member clears only the forced overflow and undo restores the repair',()=>{
  const initial=trapRoom(),s=initial.state,build=require('../arena-trap-authority').prepareCurrentDraft(s,'b');
  const chosen=['eevee'];
  for(let i=0;i<5;i++){
    const id='extra-'+i;
    s.pokemonRecords.push({...s.pokemonRecords[1],id,name:'Gible'});
    chosen.push(id);
  }
  build.slots=chosen.map((pokemonRecordId,slotIndex)=>({pokemonRecordId,slotIndex,assignedBadgePoints:0,moves:['Tackle']}));
  s.battleTeams={'Kanto:G3':{b:{selected:[...chosen],selectedBattleSpecies:['Eevee',...Array(5).fill('Gible')],badgeBoosts:Array(6).fill(0)}}};
  const g=resolve(initial);
  assert.equal(g.state.teambuilder.teamRepairByPlayerId.b.requiredRemovalCount,1);
  const done=use(g);
  assert.equal(done.state.teambuilder.teamRepairByPlayerId.b,undefined);
  assert.deepEqual(done.state.battleTeams['Kanto:G3'].b.selected,chosen);
  assert.deepEqual(done.state.teambuilder.buildsByPlayerId.b[0].slots.map(r=>r.pokemonRecordId),chosen);
  assert.deepEqual(undo(done).state.teambuilder,g.state.teambuilder);
});

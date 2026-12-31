"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const commands = require("../route-action-commands.js");
const timing = require("../provisional-declaration-runtime.js");
function fixture() {
  const state = { series: "Kanto", gym: 3, currentPhase: "action", phaseState: {}, log: [], pokemonRecords: [],
    players: [{ id: "a", name: "A", siteUserId: "actor", inventory: [] }, { id: "b", name: "B", siteUserId: "rival", inventory: [] }],
    v2: { routeEncounterBySeriesId: { Kanto: { seriesId: "Kanto", revision: 0, counters: {}, routes: [{ routeId: "route-1", routeNumber: 1,
      residents: ["Pikachu", "Eevee", "Abra"].map(name => ({ residentId: name, speciesId: name.toLowerCase(), displayName: name, permanent: true, encounterWeight: 1, battleTier: { id: "lc" }, routeId: "route-1" })),
      pendingEncounterOpportunities: [], encounterResults: [], publicDiscoveryResidentIds: [], privateKnowledgeByPlayerId: {}, suppressions: [] }] } } } };
  timing.actionGymState(state, { create: true }).turnOrderPlayerIds = ["a", "b"];
  return { version: 1, members: [{ userId: "host", role: "owner" }, { userId: "actor" }, { userId: "rival" }], state };
}
const input = () => ({ command: "explore", playerId: "a", routeNumber: 1, requestId: "explore", expectedVersion: 1 });
const routeOf = game => game.state.v2.routeEncounterBySeriesId.Kanto.routes[0];
for(const fromPerk of [false,true])for(const kind of ['move','ability'])for(const secondBall of [false,true])test('Family Reunion · '+(fromPerk?'Beast In A Dream · ':'')+kind+' grants once per Ball · second Ball '+secondBall,()=>{
  let game=fixture(),seq=0;
  const owner=game.state.players[0],label=kind==='move'?'Beast Ball':'Dream Ball',name=kind==='move'?'Surf':'Levitate';
  owner.perks=fromPerk?['Family Reunion','Beast In A Dream']:['Family Reunion'];owner.inventory=[{id:'first',name:label},{id:'second',name:label}];
  routeOf(game).residents=routeOf(game).residents.slice(0,2);
  const old={id:'legacy-instance',name:'Pikachu',currentSpecies:'Pikachu',trainerId:'a',status:'Active',rosterType:'Legacy',effectBuffs:[{id:'original'}]};
  game.state.pokemonRecords=[structuredClone(old)];
  const base=structuredClone(game),key=JSON.stringify(['Kanto',3,'a','route-1','route-exploration',1]);
  // The saved draw uses an ordinary two-resident pool.
  const engine=require('../versions/next-action-phase/implementation/route-encounter-engine');
  const sample=engine.createRouteEncounterOpportunity(game.state.v2.routeEncounterBySeriesId.Kanto,{playerId:'a',routeNumber:1});
  let seed;
  for(let i=0;i<100;i++)if(engine.drawRouteEncounter(sample.state,{opportunityId:sample.opportunity.opportunityId,seed:String(i)}).result.revisions[0].residentId==='Pikachu'){seed=String(i);break;}
  assert.ok(seed);game.routeDrawReplay={[key]:{seed,signature:JSON.stringify(routeOf(game).residents)}};
  function run(body){
    const req={playerId:'a',requestId:'family-'+(++seq),expectedVersion:game.version,...body};
    const res=commands.execute(game,'actor',req,'now');assert.ok(res.ok,res.error);game=JSON.parse(JSON.stringify(res.game));
    assert.ok(commands.execute(game,'actor',req,'retry').duplicate);return res.outcome;
  }
  const start=run({command:'explore',routeNumber:1});
  run({command:'encounter-ball',opportunityId:start.opportunityId,...(fromPerk?{perkId:'beast-in-a-dream'}:{tokenId:'first'}),kind,name});
  run({command:'draw',opportunityId:start.opportunityId});
  const returned=run({command:'acquire',actionId:start.actionId,legacyPokemonId:old.id});
  const pikachu=game.state.pokemonRecords.find(p=>p.id===old.id);
  assert.equal(pikachu.rosterType,'Active');assert.equal(pikachu.effectBuffs.length,2);assert.equal(pikachu.routeEncounterMetadata.ballOutcomes[0].tokenInventoryId,fromPerk?undefined:'first');
  if(fromPerk)assert.equal(require('../perk-runtime').beastInADream(game.state,'a'),null);
  const op=routeOf(game).pendingEncounterOpportunities.find(o=>o.opportunityId===returned.nextOpportunityId);
  assert.equal(op.kind,'family-reunion');assert.equal(op.encounterBalls,undefined);
  if(secondBall)run({command:'encounter-ball',opportunityId:op.opportunityId,tokenId:'second',kind,name});
  run({command:'draw',opportunityId:op.opportunityId});
  const catchId=run({command:'acquire',actionId:returned.nextActionId}).pokemonRecordId;
  const eevee=game.state.pokemonRecords.find(p=>p.id===catchId);
  assert.equal(eevee.name,'Eevee');assert.equal(eevee.effectBuffs.length,Number(secondBall));
  if(secondBall)assert.equal(eevee.effectBuffs[0].sourceName,label);
  assert.deepEqual(eevee.routeEncounterMetadata.ballOutcomes.map(b=>b.tokenInventoryId),secondBall?['second']:[]);
  assert.equal(game.state.v2.actionPhaseBySeriesId.Kanto.spends.length,1);
  assert.equal(game.state.players[0].inventory.length,Number(fromPerk)+Number(!secondBall));
  const group=require('../action-undo-groups').groups(game)[0];
  const back=require('../undo-commands').execute(game,'host',{command:'undo-action',decisionId:group.id,requestId:'undo',expectedVersion:game.version},'later');
  assert.ok(back.ok,back.error);assert.deepEqual(back.game.state.pokemonRecords,base.state.pokemonRecords);
  assert.deepEqual(back.game.state.players[0].inventory.map(t=>t.id).sort(),['first','second']);
  assert.equal(routeOf(back.game).pendingEncounterOpportunities.length,0);
});
test('Family Reunion keeps the returned Legacy copy when Déjà Vu rolls Infestation second',t=>{
  let g=fixture(),n=0;
  g.state.players[0].perks=['Family Reunion','Déjà Vu','Insurance Fraud'];g.state.players[0].balance=100;
  const run=c=>{const response=commands.execute(g,'actor',{...c,playerId:'a',requestId:'reunion'+(++n),expectedVersion:g.version},'now');
    assert.ok(response.ok,response.error);g=JSON.parse(JSON.stringify(response.game));return response.outcome;};
  const root=run({command:'explore',routeNumber:1}),rev=routeOf(g).encounterResults[0].revisions[0];
  g.state.pokemonRecords.push({id:'old',trainerId:'a',name:rev.displayName,status:'Active',rosterType:'Legacy',effectBuffs:[]});
  const child=run({command:'acquire',actionId:root.actionId,legacyPokemonId:'old'});
  const hazard=require('../infestation-runtime'),status=hazard.establish(g.state,{actorPlayerId:'b',targetPlayerId:'a',sourceEffectId:'source'},'now');
  let count=0;
  t.mock.method(hazard,'draw',(_s,_id,rows)=>++count===1?{kind:'resident',id:rows[0].residentId}:{kind:'infestation',id:status.id,category:'item'});
  run({command:'draw',opportunityId:child.nextOpportunityId});
  assert.equal(routeOf(g).encounterResults.at(-1).status,'lost');assert.equal(count,2);
  assert.equal(g.state.players[0].balance,3100);assert.equal(g.state.pokemonRecords.length,1);assert.equal(g.state.pokemonRecords[0].rosterType,'Active');
});
test('Family Reunion Déjà Vu choices stay private, reject late Balls and resume a queued Encounter Pro visit',()=>{
  let g=fixture(),n=0;
  g.state.players[0].perks=['Family Reunion','Déjà Vu','Encounter Pro'];
  const run=c=>{const response=commands.execute(g,'actor',{...c,playerId:'a',requestId:'reunion'+(++n),expectedVersion:g.version},'now');
    assert.ok(response.ok,response.error);g=JSON.parse(JSON.stringify(response.game));return response.outcome;};
  const root=run({command:'explore',routeNumber:1,useEncounterPro:true}),rev=routeOf(g).encounterResults[0].revisions[0];
  g.state.pokemonRecords.push({id:'old',trainerId:'a',name:rev.displayName,status:'Active',rosterType:'Legacy',effectBuffs:[]});
  const child=run({command:'acquire',actionId:root.actionId,legacyPokemonId:'old'});
  run({command:'draw',opportunityId:child.nextOpportunityId});
  const op=routeOf(g).pendingEncounterOpportunities.find(o=>o.opportunityId===child.nextOpportunityId);
  const forged=structuredClone(g.state);
  forged.v2.routeEncounterBySeriesId.Kanto.routes[0].pendingEncounterOpportunities.find(o=>o.opportunityId===op.opportunityId).familyReunionChoices=[];
  assert.match(commands.snapshotConflict(g,forged),/Family Reunion/);
  assert.equal(op.familyReunionChoices.length,2);assert.ok(op.familyReunionChoices.every(o=>o.residentId!==rev.residentId));
  const view=require('../route-private-runtime').project(g.state,g,'rival');
  assert.equal(view.v2.routeEncounterBySeriesId.Kanto.routes[0].pendingEncounterOpportunities.find(o=>o.opportunityId===op.opportunityId).familyReunionChoices,undefined);
  g.state.players[0].inventory.push({id:'late',name:'Beast Ball'});
  assert.match(commands.execute(g,'actor',{command:'encounter-ball',playerId:'a',opportunityId:op.opportunityId,tokenId:'late',kind:'move',name:'Surf',requestId:'late',expectedVersion:g.version},'now').error,/before/);
  run({command:'choose-explorer',opportunityId:op.opportunityId,residentId:op.familyReunionChoices[0].residentId});
  const caught=run({command:'acquire',actionId:child.nextActionId});
  assert.equal(routeOf(g).pendingEncounterOpportunities.find(o=>o.opportunityId===caught.nextOpportunityId).kind,'encounter-pro');
});
function rangerGame(explorer){
  const g=fixture(),s=g.state;
  s.players[0].trainerClass='Ranger';s.players[0].trainerClassInstanceId='ranger';
  s.classStateByPlayerId={a:{className:'Ranger',instanceId:'ranger'}};
  if(explorer)s.modifierInstances=[{id:'luck',gymKey:'Kanto:G3',status:'active',modifierId:'explorers-luck'}];
  const route=routeOf(g);
  for(const name of ['Pidgey','Spearow','Rattata'])route.residents.push({...route.residents[0],displayName:name,residentId:name,speciesId:name.toLowerCase()});
  return g;
}
const ranger=require('../class-encounter-expert'),roll=require('../route-roll-commands');
function saved(r){assert.ok(r.ok,r.error);return JSON.parse(JSON.stringify(r.game));}
function correct(g){
  const decisionId=g.undoFoundation.decisions.findLast(d=>d.status==='available').id;
  return saved(require('../undo-commands').execute(g,'host',{command:'undo',decisionId,expectedVersion:g.version,requestId:'undo:'+decisionId},'later'));
}
test('Type Collector matches natural types, protects its Gym use, and replays the exact reroll through grouped undo',()=>{
  const g=fixture(),s=g.state,collector=require('../class-collector');
  Object.assign(s.players[0],{trainerClass:'Collector',trainerClassInstanceId:'c'});
  s.classStateByPlayerId={a:{className:'Collector',instanceId:'c'}};
  routeOf(g).residents=['Gyarados','Mantine','Wingull'].map(name=>({...routeOf(g).residents[0],residentId:name,displayName:name,speciesId:name.toLowerCase()}));
  const p={id:'owned',name:'Vulpix',currentSpecies:'Vulpix-Alola',trainerId:'a',status:'Active',types:['Flying'],teraType:'Water'};
  s.pokemonRecords=[p,{...p,id:'legacy',name:'Squirtle',currentSpecies:'Squirtle',rosterType:'Legacy'},
    {...p,id:'rival',currentSpecies:'Squirtle',trainerId:'b'},{...p,id:'rent',currentSpecies:'Squirtle',rental:true}];
  const game=saved(commands.execute(g,'actor',input(),'now'));
  assert.deepEqual(collector.offers(game,'a'),[]);
  game.state.pokemonRecords[0].currentSpecies='Rotom-Wash';
  game.state.pokemonRecords[0].ruleStatus='Restricted';
  const [offer]=collector.offers(game,'a');
  assert.deepEqual(offer.matches,['Water']);
  const cmd={command:'type-collector',actionId:offer.actionId,playerId:'a',requestId:'reroll',expectedVersion:game.version,expertKey:offer.key};
  assert.equal(roll.execute(game,'host',cmd,'now').status,403);
  assert.equal(roll.execute(game,'actor',{...cmd,expectedVersion:0},'now').status,409);
  assert.equal(roll.execute(game,'actor',{...cmd,expertKey:'a'.repeat(64)},'now').status,409);
  const frozen=structuredClone(game);
  frozen.state.classStateByPlayerId.a.frozenAbilities=[{abilityId:'collector.type-collector',instanceId:'c'}];
  assert.equal(roll.execute(frozen,'actor',cmd,'now').ok,false);
  const result=g=>routeOf(g).encounterResults[0];
  for(const field of [{encounterExpert:{}},{premiumSelection:{}},{bugNet:{forced:true}},{dejaVu:{}}]){
    const locked=structuredClone(game);
    Object.assign(result(locked),field);
    assert.equal(roll.execute(locked,'actor',cmd,'now').ok,false);
  }
  const changed=saved(roll.execute(game,'actor',cmd,'now'));
  assert.ok(roll.execute(changed,'actor',cmd,'now').duplicate);
  assert.deepEqual(changed.state.players[0].inventory,game.state.players[0].inventory);
  assert.equal(result(changed).currentRevision,2);
  assert.equal(result(changed).lastRerollSource.kind,'type-collector');
  assert.deepEqual(collector.offers(changed,'a'),[]);
  const acquired=saved(commands.execute(changed,'actor',{command:'acquire',playerId:'a',actionId:offer.actionId,
    requestId:'claim',expectedVersion:changed.version},'later'));
  acquired.state.players[0].inventory.push({id:'extra',canonicalId:'extra-encounter-token'});
  const second=saved(commands.execute(acquired,'actor',{command:'extra-encounter',playerId:'a',routeNumber:1,
    tokenId:'extra',requestId:'extra',expectedVersion:acquired.version},'later'));
  assert.deepEqual(collector.offers(second,'a'),[]);
  const extra=second.state.v2.routeEffectOperationsBySeriesId.Kanto.find(r=>r.type==='extra-encounter-token');
  extra.gym=++second.state.gym;
  assert.equal(collector.offers(second,'a')[0]?.opportunityId,extra.opportunityId);
  assert.equal(require('../post-roll-route').canReroll(changed,{ownerPlayerId:'a',result:result(changed)},'a'),true);
  const forged=structuredClone(changed);
  delete result(forged).typeCollector;
  assert.ok(roll.snapshotConflict(changed,forged.state));
  const restored=correct(changed);
  assert.equal(collector.offers(restored,'a').length,1);
  const repeated=saved(roll.execute(restored,'actor',{...cmd,requestId:'repeat',expectedVersion:restored.version},'later'));
  assert.equal(result(repeated).revisions.at(-1).residentId,result(changed).revisions.at(-1).residentId);
  const grouped=require('../action-undo-groups');
  const cleared=grouped.simulate(repeated,grouped.groups(repeated)[0],require('../undo-commands').execute,'later');
  assert.ok(cleared.ok,cleared.error);
  assert.equal(routeOf(cleared.game).encounterResults.length,0);
});

for(const mode of ['initial','expert'])test('Explorer pair ends immediately on its second Infestation roll · '+mode,t=>{
  let g=rangerGame(true);
  if(mode==='expert')g=saved(commands.execute(g,'actor',input(),'now'));
  const runtime=require('../infestation-runtime');
  const hazard=runtime.establish(g.state,{actorPlayerId:'b',targetPlayerId:'a',sourceEffectId:'source'},'now');
  let draws=0;
  t.mock.method(runtime,'draw',(_s,_id,pool)=>{
    assert.ok(++draws<=2);
    return draws===1?{kind:'resident',id:pool[0].residentId}:{kind:'infestation',id:hazard.id,category:'item'};
  });
  const [offer]=ranger.offers(g,'a');
  const request=mode==='expert'?{command:'encounter-expert',actionId:offer.actionId,expertKey:offer.key,playerId:'a',requestId:'expert',expectedVersion:g.version}:input();
  const api=mode==='expert'?roll:commands;
  const lost=saved(api.execute(g,'actor',request,'now'));
  assert.equal(draws,2);assert.equal(routeOf(lost).encounterResults.at(-1).status,'lost');
  assert.equal(routeOf(lost).pendingEncounterOpportunities[0].explorerCandidates,undefined);
  assert.ok(api.execute(lost,'actor',request,'retry').duplicate);
  const d=lost.undoFoundation.decisions.findLast(row=>row.status==='available');
  const reversed=require('../undo-commands').execute(lost,'host',{command:'undo',decisionId:d.id,requestId:'undo',expectedVersion:lost.version},'later');
  assert.ok(reversed.ok,reversed.error);
  assert.equal(runtime.active(reversed.game.state,'a').length,1);
  if(mode==='expert')assert.equal(routeOf(reversed.game).pendingEncounterOpportunities[0].explorerCandidates.length,2);
});
for(const explorer of [false,true])test('Ranger Encounter Expert · '+(explorer?'Explorer pair':'one result')+' locked, reload, undo and saved replacement',()=>{
  const game=saved(commands.execute(rangerGame(explorer),'actor',input(),'now'));
  const [option]=ranger.offers(game,'a');
  assert.equal(option?.kind,explorer?'explorer':'single');
  const request={command:'encounter-expert',playerId:'a',actionId:option.actionId,expertKey:option.key,requestId:'reroll',expectedVersion:game.version};
  assert.equal(roll.execute(game,'rival',request,'now').status,403);
  assert.equal(roll.execute(game,'actor',{...request,expertKey:'a'.repeat(64)},'now').ok,false);
  assert.equal(roll.execute(game,'actor',{...request,expectedVersion:0},'now').status,409);
  const frozen=structuredClone(game);
  frozen.state.classStateByPlayerId.a.frozenAbilities=[{abilityId:'ranger.encounter-expert',instanceId:'ranger'}];
  assert.equal(ranger.offers(frozen,'a').length,0);
  assert.equal(roll.execute(frozen,'actor',request,'now').ok,false);
  const ids=g=>explorer?routeOf(g).pendingEncounterOpportunities[0].explorerCandidates.map(o=>o.residentId):[routeOf(g).encounterResults[0].revisions.at(-1).residentId];
  const replaced=saved(roll.execute(game,'actor',request,'now'));
  assert.ok(roll.execute(replaced,'actor',request,'now').duplicate);
  assert.equal(ranger.offers(replaced,'a').length,0);
  const other=structuredClone(replaced),secondRoute=routeOf(other);
  const extra={...structuredClone(routeOf(game).pendingEncounterOpportunities[0]),opportunityId:'another'};
  secondRoute.pendingEncounterOpportunities.push(extra);
  if(!explorer)secondRoute.encounterResults.push({...structuredClone(routeOf(game).encounterResults[0]),opportunityId:'another',resultId:'another-result'});
  const extraAction={...other.state.v2.actionPhaseBySeriesId.Kanto.actions[0],actionId:'another-action',opportunityId:'another',resultId:explorer?'':'another-result'};
  other.state.v2.actionPhaseBySeriesId.Kanto.actions.push(extraAction);
  assert.deepEqual(ranger.offers(other,'a'),[]);
  extraAction.gym=++other.state.gym;
  assert.equal(ranger.offers(other,'a')[0].actionId,'another-action');
  assert.equal(ids(replaced).length,explorer?2:1);
  assert.ok(ids(replaced).every(id=>!ids(game).includes(id)));
  const forged=structuredClone(replaced.state),forgedRoute=forged.v2.routeEncounterBySeriesId.Kanto.routes[0];
  delete (explorer?forgedRoute.pendingEncounterOpportunities[0]:forgedRoute.encounterResults[0]).encounterExpert;
  assert.ok((explorer?commands:roll).snapshotConflict(replaced,forged));
  function acquire(g,expected){
    const claimed=saved(commands.execute(g,'actor',{command:'acquire',playerId:'a',actionId:option.actionId,requestId:'claim',expectedVersion:g.version},'later'));
    assert.equal(claimed.state.pokemonRecords[0].currentSpecies,expected);
    const restored=correct(claimed);
    assert.ok(routeOf(restored).encounterResults[0].encounterExpert);
    return restored;
  }
  let pending=replaced;
  if(explorer){
    const picked=saved(commands.execute(replaced,'actor',{command:'choose-explorer',opportunityId:option.opportunityId,residentId:ids(replaced)[1],playerId:'a',requestId:'pick',expectedVersion:replaced.version},'pick'));
    assert.equal(routeOf(picked).encounterResults[0].revisions[0].residentId,ids(replaced)[1]);
    assert.ok(routeOf(picked).encounterResults[0].encounterExpert);
    const groups=require('../action-undo-groups'),rows=groups.groups(picked);
    assert.equal(rows.length,1);
    assert.equal(rows[0].decisionIds.length,3);
    const grouped=groups.simulate(picked,rows[0],require('../undo-commands').execute,'later');
    assert.ok(grouped.ok,grouped.error);
    assert.equal(routeOf(grouped.game).pendingEncounterOpportunities.length,0);
    pending=correct(acquire(picked,ids(replaced)[1]));
  }else{
    const value=require('../post-roll-route').read(replaced,{kind:'route',actionId:option.actionId});
    assert.equal(require('../post-roll-route').canReroll(replaced,value,'a'),false);
    pending=acquire(replaced,ids(replaced)[0]);
  }
  const restored=correct(pending);
  assert.deepEqual(ids(restored),ids(game));
  const replay=saved(roll.execute(restored,'actor',{...request,expectedVersion:restored.version,requestId:'again'},'later'));
  assert.deepEqual(ids(replay),ids(replaced));
  const start=correct(correct(replay));
  assert.equal(routeOf(start).pendingEncounterOpportunities.length,0);
  const second=saved(commands.execute(start,'actor',{...input(),requestId:'second',expectedVersion:start.version},'later'));
  const [again]=ranger.offers(second,'a');
  const repeated=saved(roll.execute(second,'actor',{...request,actionId:again.actionId,expertKey:again.key,expectedVersion:second.version,requestId:'second-expert'},'later'));
  assert.deepEqual(ids(repeated),ids(replaced));
});
test("Take Control allows the current Route Action and returns the encounter to the player on reclaim", () => {
  const game = fixture(), control = require("../trainer-control");
  control.change(game, {id:"host"}, {command:"take", playerId:"a", requestId:"take", expectedVersion:1}, "now");
  const command = {...input(),expectedVersion:game.version};
  assert.equal(commands.execute(game,"actor",command,"now").status,403);
  const explored = commands.execute(game,"host",command,"now");
  assert.ok(explored.ok,explored.error);
  const saved = JSON.parse(JSON.stringify(explored.game));
  assert.equal(commands.execute(saved,"host",command,"later").duplicate,true);
  assert.equal(routeOf(saved).encounterResults.length,1);
  control.change(saved,{id:"actor"},{command:"reclaim", playerId:"a", requestId:"reclaim",controlId:saved.trainerControl.id},"later");
  assert.equal(commands.execute(saved,"host",command,"later").status,403);
  assert.equal(routeOf(saved).encounterResults.length,1);
});
test('A revealed Route roll from before the duplicate switches replays its original unowned pool',()=>{
  const game=fixture(),route=routeOf(game);
  game.state.pokemonRecords=[{trainerId:'a',name:'Pikachu',status:'Active'}];
  const key=JSON.stringify(['Kanto',3,'a',route.routeId,'route-exploration',1]);
  const seed='retained-mixed-roll1', oldPool=route.residents.slice(1);
  game.routeDrawReplay={[key]:{seed,signature:JSON.stringify(oldPool)}};
  const res=commands.execute(game,'actor',input(),'now');
  assert.ok(res.ok,res.error);
  assert.equal(res.game.routeDrawReplay[key].signature,game.routeDrawReplay[key].signature);
  // The retained seed rolled Eevee from the original two; a fresh three-resident draw would yield Pikachu.
  assert.equal(routeOf(res.game).encounterResults[0].revisions[0].residentId,'Eevee');
  assert.equal(routeOf(res.game).residents.length,3);
});
test('A duplicate-only Route replays consecutive free replacement rolls after the entire visit is corrected',()=>{
  let g=fixture(),n=0;
  g.state.pokemonRecords=routeOf(g).residents.map(r=>({id:'owned-'+r.residentId,trainerId:'a',name:r.displayName,status:'Active'}));
  function play(){
    const use=(handler,body)=>{
      const request={...body,playerId:'a',requestId:'repeat-'+(++n),expectedVersion:g.version};
      const response=handler.execute(g,'actor',request,'now');assert.ok(response.ok,response.error);
      g=JSON.parse(JSON.stringify(response.game));
      assert.ok(handler.execute(g,'actor',request,'retry').duplicate);return response.outcome;
    };
    const start=use(commands,{command:'explore',routeNumber:1});
    for(let i=0;i<2;i++)use(require('../route-roll-commands'),{command:'duplicate-reroll',actionId:start.actionId});
    const revisions=routeOf(g).encounterResults.at(-1).revisions.map(r=>r.residentId);
    assert.equal(revisions.length,3);assert.notEqual(revisions[0],revisions[1]);assert.notEqual(revisions[1],revisions[2]);
    use(commands,{command:'acquire',actionId:start.actionId});return revisions;
  }
  const original=play(),undo=require('../undo-commands').execute(g,'host',{command:'undo-action',decisionId:require('../action-undo-groups').groups(g)[0].id,requestId:'undo',expectedVersion:g.version},'later');
  assert.ok(undo.ok,undo.error);g=undo.game;
  assert.deepEqual(play(),original);
});
test('Route Cartographer privately reveals one resident on paid settlement and replays the same discovery after grouped undo',()=>{
  let game=fixture(),seq=0;
  game.state.players[0].perks=['Route Cartographer','Encounter Pro','Lucky Break'];
  const other=structuredClone(routeOf(game));other.routeId='route-2';other.routeNumber=2;
  game.state.v2.routeEncounterBySeriesId.Kanto.routes.push(other);
  const ids=routeOf(game).residents.map(r=>r.residentId);
  function run(body){
    const request={...body,playerId:'a',requestId:'cart-'+(++seq),expectedVersion:game.version};
    const r=commands.execute(game,'actor',request,'now');assert.ok(r.ok,r.error);game=JSON.parse(JSON.stringify(r.game));
    assert.ok(commands.execute(game,'actor',request,'retry').duplicate);return r.outcome;
  }
  const first=run({command:'explore',routeNumber:1,useEncounterPro:true});
  assert.deepEqual(routeOf(game).privateKnowledgeByPlayerId,{});
  const acquired=run({command:'acquire',actionId:first.actionId}),route=routeOf(game);
  const pick=route.privateKnowledgeByPlayerId.a;
  const lucky=require('../perk-lucky-break');
  const tryLucky=(actionId,residentId)=>require('../route-roll-commands').execute(game,'actor',{
    command:'lucky-break',actionId,residentId,playerId:'a',requestId:'lucky-'+actionId,expectedVersion:game.version
  },'now');
  const saved=structuredClone(game);
  assert.equal(tryLucky(first.actionId,pick[0]).status,409);
  assert.deepEqual(game,saved);
  assert.ok(lucky.availableForPlayer(game.state,'a'));
  assert.equal(pick.length,1);assert.ok(ids.includes(pick[0]));assert.ok(!route.publicDiscoveryResidentIds.includes(pick[0]));
  assert.deepEqual(route.residents.map(r=>r.residentId),ids);assert.deepEqual(game.state.v2.routeEncounterBySeriesId.Kanto.routes[1].privateKnowledgeByPlayerId,{});
  const privacy=require('../route-private-runtime');
  for(const [user,known] of [['actor',true],['rival',false],['host',false]]){
    const view=privacy.project({state:game.state},game,user).state.v2.routeEncounterBySeriesId.Kanto.routes[0];
    assert.equal(Boolean(view.residents.find(r=>r.residentId===pick[0]).displayName),known);
  }
  run({command:'draw',opportunityId:acquired.nextOpportunityId});
  // The bonus encounter is a separate, eligible result. Exercise it on a branch.
  const bonus=routeOf(game).encounterResults.at(-1).revisions.at(-1);
  const compare=tryLucky(acquired.nextActionId,bonus.residentId);
  assert.ok(compare.ok,compare.error);
  assert.equal(lucky.availableForPlayer(compare.game.state,'a'),false);
  run({command:'acquire',actionId:acquired.nextActionId});
  assert.deepEqual(routeOf(game).privateKnowledgeByPlayerId.a,pick);
  const corrected=require('../undo-commands').execute(game,'host',{command:'undo-action',decisionId:require('../action-undo-groups').groups(game)[0].id,requestId:'undo',expectedVersion:game.version},'later');
  assert.ok(corrected.ok,corrected.error);game=corrected.game;
  assert.deepEqual(routeOf(game).privateKnowledgeByPlayerId,{});
  const replay=run({command:'explore',routeNumber:1});run({command:'acquire',actionId:replay.actionId});
  assert.ok(lucky.availableForPlayer(game.state,'a'));
  assert.deepEqual(Object.values(game.cartographerReplay),pick);
  assert.deepEqual(routeOf(game).privateKnowledgeByPlayerId.a||[],routeOf(game).publicDiscoveryResidentIds.includes(pick[0])?[]:pick);
});
test('Route Cartographer skips free visits, suppression and a Route with no hidden residents',()=>{
  for(const mode of ['free','suppressed','known']){
    const g=fixture();g.state.players[0].perks=['Route Cartographer'];
    if(mode==='free')g.state.modifierInstances=[{id:'rush',modifierId:'route-rush',gymKey:'Kanto:G3',status:'active'}];
    if(mode==='known')routeOf(g).publicDiscoveryResidentIds=routeOf(g).residents.map(r=>r.residentId);
    if(mode==='suppressed')require('../token-control-effects').resolveColdWave(g.state,{sourceEffectId:'cold',targetPlayerId:'a',choiceKind:'perks'},{series:'Kanto',gym:3});
    const start=commands.execute(g,'actor',input(),'now');assert.ok(start.ok,start.error);
    const caught=commands.execute(start.game,'actor',{command:'acquire',actionId:start.outcome.actionId,playerId:'a',requestId:'take',expectedVersion:start.game.version},'later');
    assert.ok(caught.ok,caught.error);assert.deepEqual(routeOf(caught.game).privateKnowledgeByPlayerId,{});
  }
});
test('Encounter Pro may pass a visit, then add one independent encounter to a later Route Action',()=>{
  let game=fixture(),sequence=0;
  game.state.testingTools={ignoreTurnOrder:true};
  const player=game.state.players[0];
  player.perks=['Encounter Pro'];
  player.inventory=[{id:'extra',name:'Extra Encounter Token'}];
  routeOf(game).residents.push({...routeOf(game).residents[0],residentId:'Ditto',speciesId:'ditto',displayName:'Ditto'});
  const available=()=>require('../perk-runtime').encounterProAvailable(game.state,'a');
  function send(body){
    const command={playerId:'a',requestId:'encounter-pro-'+(++sequence),expectedVersion:game.version,...body};
    const r=commands.execute(game,'actor',command,'now');assert.ok(r.ok,r.error);
    game=JSON.parse(JSON.stringify(r.game));
    assert.ok(commands.execute(game,'actor',command,'retry').duplicate);
    return r.outcome;
  }
  const first=send({command:'explore',routeNumber:1});
  send({command:'acquire',actionId:first.actionId});
  assert.ok(available());
  const selected={...input(),expectedVersion:game.version,useEncounterPro:true};
  assert.equal(commands.execute(game,'rival',selected,'now').status,403);
  const suppressed=structuredClone(game);
  require('../token-control-effects').resolveColdWave(suppressed.state,{sourceEffectId:'cold',targetPlayerId:'a',choiceKind:'perks'},{series:'Kanto',gym:3});
  assert.equal(commands.execute(suppressed,'actor',selected,'now').status,409);
  game.state.modifierInstances=[{id:'festival',gymKey:'Kanto:G3',modifierId:'route-festival',status:'active',parameters:{routeNumber:1}}];
  const start=send(selected);
  assert.equal(commands.execute(game,'actor',{...selected,useEncounterPro:false},'retry').status,409);
  const actions=game.state.v2.actionPhaseBySeriesId.Kanto.actions;
  const siblings=actions.filter(a=>a.routePassParentId===start.actionId);
  assert.equal(siblings.length,2);
  assert.equal(available(),false);
  const forged=structuredClone(game.state);
  delete forged.v2.actionPhaseBySeriesId.Kanto.actions.find(a=>a.actionId===start.actionId).encounterProUsed;
  assert.ok(commands.snapshotConflict(game,forged));
  const picked=send({command:'acquire',actionId:start.actionId});
  assert.equal(picked.nextActionId,siblings[0].actionId);
  assert.equal(commands.execute(game,'actor',{command:'draw',playerId:'a',opportunityId:siblings[1].opportunityId,requestId:'early',expectedVersion:game.version},'now').status,409);
  for(const child of siblings){
    send({command:'draw',opportunityId:child.opportunityId});
    send({command:'acquire',actionId:child.actionId});
  }
  assert.equal(game.state.pokemonRecords.length,4);
  assert.deepEqual(game.state.players[0].inventory,player.inventory);
  assert.equal(timing.actionUsed(timing.actionGymState(game.state),'a',game.state),2);
  assert.equal(commands.execute(game,'actor',{...selected,requestId:'again',expectedVersion:game.version},'now').status,409);
  const afterGym=structuredClone(game.state);afterGym.gym++;
  assert.ok(require('../perk-runtime').encounterProAvailable(afterGym,'a'));
  const group=require('../action-undo-groups').groups(game).at(-1);
  const undo=require('../undo-commands').execute(game,'host',{command:'undo-action',decisionId:group.id,expectedVersion:game.version,requestId:'undo-visit'},'later');
  assert.ok(undo.ok,undo.error);
  const rolls=routeOf(game).encounterResults.map(r=>r.revisions[0].residentId);
  game=JSON.parse(JSON.stringify(undo.game));
  assert.ok(available());assert.equal(game.state.pokemonRecords.length,1);
  let replay=send({command:'explore',routeNumber:1,useEncounterPro:true});
  for(let index=0;index<3;index++){
    const acquired=send({command:'acquire',actionId:replay.actionId});
    if(acquired.nextOpportunityId)replay=send({command:'draw',opportunityId:acquired.nextOpportunityId});
  }
  assert.deepEqual(routeOf(game).encounterResults.map(r=>r.revisions[0].residentId),rolls);
});
test('Encounter Pro and an optional Route Pass avoid unrelated Payday and reverse together, when the bonus rolls an owned species',()=>{
  let game=fixture();
  game.state.players[0].perks=['Route Pass','Encounter Pro'];
  game.state.players[0].balance=1999;
  game.state.players[1].balance=0;
  game.state.perkSystem={assignments:[{id:'pass',playerId:'a',perkId:'grotto-pass',status:'active',usesRemaining:2}]};
  routeOf(game).residents=[routeOf(game).residents.find(p=>p.displayName==='Eevee')];
  require('../token-control-effects').resolvePayday(game.state,{actorPlayerId:'b',targetPlayerId:'b',sourceEffectId:'payday'});
  const body={...input(),useEncounterPro:true,passId:'pass'};
  assert.equal(commands.execute(game,'actor',body,'now').ok,true);
  assert.equal(game.state.players[0].balance,1999);
  game.state.players[0].balance=2000;
  const r=commands.execute(game,'actor',body,'now');assert.ok(r.ok,r.error);
  const caught=commands.execute(r.game,'actor',{playerId:'a',command:'acquire',actionId:r.outcome.actionId,requestId:'catch',expectedVersion:r.game.version},'now');
  assert.ok(caught.ok,caught.error);
  const empty=commands.execute(caught.game,'actor',{playerId:'a',command:'draw',opportunityId:caught.outcome.nextOpportunityId,requestId:'empty',expectedVersion:caught.game.version},'now');
  assert.ok(empty.ok,empty.error);game=JSON.parse(JSON.stringify(empty.game));
  const bonus=routeOf(game).encounterResults.at(-1);
  assert.equal(bonus.revisions[0].displayName,'Eevee');
  const reroll=require('../route-roll-commands').execute(game,'actor',{playerId:'a',actionId:empty.outcome.actionId,command:'duplicate-reroll',requestId:'free',expectedVersion:game.version},'now');
  assert.ok(reroll.ok,reroll.error);
  const again=require('../route-roll-commands').execute(reroll.game,'actor',{playerId:'a',actionId:empty.outcome.actionId,command:'duplicate-reroll',requestId:'free-again',expectedVersion:reroll.game.version},'now');
  assert.ok(again.ok,again.error);
  const duplicate=commands.execute(again.game,'actor',{playerId:'a',command:'acquire',actionId:empty.outcome.actionId,requestId:'take-dupe',expectedVersion:again.game.version},'now');
  assert.ok(duplicate.ok,duplicate.error);game=duplicate.game;
  assert.equal(new Set(game.state.pokemonRecords.map(p=>p.id)).size,2);
  assert.deepEqual(game.state.players.map(p=>p.balance),[2000,0]);
  assert.equal(timing.actionUsed(timing.actionGymState(game.state),'a',game.state),0);
  const undo=require('../undo-commands').execute(game,'host',{command:'undo-action',decisionId:require('../action-undo-groups').groups(game)[0].id,requestId:'undo',expectedVersion:game.version},'now');
  assert.ok(undo.ok,undo.error);
  assert.deepEqual(undo.game.state.players.map(p=>p.balance),[2000,0]);
  assert.equal(undo.game.state.perkSystem.assignments[0].usesRemaining,2);
});
test('Master Ball acquisition resumes the Encounter Pro bonus attached to the same visit',()=>{
  let game=fixture(),seq=0;
  game.state.players[0].perks=['Encounter Pro'];
  game.state.players[0].inventory=[{id:'master',name:'Master Ball'}];
  routeOf(game).publicDiscoveryResidentIds=['Pikachu'];
  function run(body){
    const result=commands.execute(game,'actor',{...body,playerId:'a',expectedVersion:game.version,requestId:'master-pro-'+(++seq)},'now');
    assert.ok(result.ok,result.error);game=result.game;return result.outcome;
  }
  const first=run({command:'explore',routeNumber:1,useEncounterPro:true});
  const ball=run({command:'master-ball',opportunityId:first.opportunityId,tokenId:'master',residentId:'Pikachu'});
  const acquired=run({command:'acquire',actionId:ball.actionId});
  assert.equal(acquired.nextOpportunityId,routeOf(game).pendingEncounterOpportunities.find(op=>op.kind==='encounter-pro').opportunityId);
  run({command:'draw',opportunityId:acquired.nextOpportunityId});
  run({command:'acquire',actionId:acquired.nextActionId});
  assert.equal(game.state.pokemonRecords.length,2);
});
test('Route Pass cannot be charged for a free Route Rush or while suppressed; acquisition undo keeps the visit use spent',()=>{
  const g=fixture(),p=g.state.players[0],c={...input(),passId:'pass'};
  p.perks=['Route Pass'];
  g.state.perkSystem={assignments:[{id:'pass',playerId:p.id,perkId:'grotto-pass',status:'active',usesRemaining:2}]};
  g.state.modifierInstances=[{id:'rush',modifierId:'route-rush',gymKey:'Kanto:G3',status:'active'}];
  assert.equal(commands.execute(g,'actor',c,'now').status,409);
  g.state.modifierInstances=[];
  const suppressed=structuredClone(g);
  require('../token-control-effects').resolveColdWave(suppressed.state,{sourceEffectId:'cold',targetPlayerId:'a',choiceKind:'perks'},{series:'Kanto',gym:3});
  assert.equal(commands.execute(suppressed,'actor',c,'now').status,409);
  const r=commands.execute(g,'actor',c,'now');assert.equal(r.ok,true,r.error);
  const acquired=commands.execute(r.game,'actor',{command:'acquire',playerId:'a',requestId:'collect',actionId:r.outcome.actionId,expectedVersion:r.game.version},'later');
  assert.equal(acquired.ok,true,acquired.error);
  const game=JSON.parse(JSON.stringify(acquired.game)),d=game.undoFoundation.decisions.find(d=>d.type==='undoRouteAcquisition');
  const reversed=require('../undo-commands').execute(game,'host',{command:'undo',decisionId:d.id,requestId:'undo-collection',expectedVersion:game.version},'later');
  assert.equal(reversed.ok,true,reversed.error);
  assert.equal(reversed.game.state.perkSystem.assignments[0].usesRemaining,1);
});
test('Route Pass avoids Payday on exploration, preserves knowledge and restores the final use on host undo',()=>{
  const g=fixture(),p=g.state.players[0], c={...input(),passId:'pass'};
  p.perks=['Grotto Pass'];p.balance=1500;g.state.players[1].balance=0;
  g.state.perkSystem={assignments:[{id:'pass',playerId:p.id,perkId:'grotto-pass',perkName:'Grotto Pass',status:'active',usesRemaining:1}]};
  require('../token-control-effects').resolvePayday(g.state,{actorPlayerId:'b',targetPlayerId:'b',sourceEffectId:'payday'});
  assert.equal(commands.execute(g,'rival',c,'now').status,403);
  assert.equal(commands.execute(g,'actor',{...c,passId:'wrong'},'now').status,409);
  p.balance=999;assert.equal(commands.execute(g,'actor',c,'now').ok,true);p.balance=1500;
  const r=commands.execute(g,'actor',c,'now');assert.equal(r.ok,true,r.error);
  const saved=JSON.parse(JSON.stringify(r.game));
  assert.equal(timing.actionUsed(timing.actionGymState(saved.state),'a',saved.state),0);
  assert.deepEqual(saved.state.players.map(p=>p.balance),[1500,0]);
  assert.deepEqual(saved.state.players[0].perks,[]);
  assert.equal(saved.state.perkSystem.assignments[0].status,'consumed');
  assert.equal(routeOf(saved).encounterResults.length,1);
  assert.equal(commands.execute(saved,'actor',c,'retry').duplicate,true);
  const undo={command:'undo',decisionId:saved.undoFoundation.decisions.find(d=>d.type==='undoRouteStart').id,requestId:'reverse',expectedVersion:saved.version};
  const reversed=require('../undo-commands').execute(saved,'host',undo,'later');assert.equal(reversed.ok,true,reversed.error);
  assert.deepEqual(reversed.game.state.players.map(p=>p.balance),[1500,0]);
  assert.deepEqual(reversed.game.state.perkSystem,g.state.perkSystem);
  const replay=commands.execute(reversed.game,'actor',{...c,expectedVersion:reversed.game.version,requestId:'replay'},'later');
  assert.equal(replay.ok,true,replay.error);
  assert.deepEqual(routeOf(replay.game).publicDiscoveryResidentIds,routeOf(saved).publicDiscoveryResidentIds);
});
for(const carried of [false,true])test((carried?'Rule Echo':'M7.3')+' Type Injection saves one private pool across later Routes and resists dependent undo',()=>{
 let game=fixture();
 const initial=game.state.v2.routeEncounterBySeriesId.Kanto;
 initial.routes.push({...structuredClone(initial.routes[0]),routeId:'route-2',routeNumber:2});
 if(carried){
  game.id='route-injection';
  const state=game.state;
  state.gym=5;state.testingTools={freeMode:true};state.currentPhase='start';state.phaseState={'Kanto:G5':{currentPhase:'start'}};
  state.gymResults=[{key:'Kanto:G4',finalizedAt:'prior',placements:state.players.map((p,i)=>({playerId:p.id,rank:i+1}))}];
  game.openingFlowLedger={stage:'complete',gymKey:'Kanto:G4',receipts:[],generation:{gymKey:'Kanto:G4',instances:[
    {instanceId:'original',modifierId:'type-injection',status:'resolved',contributesToLoad:true,parameters:{},injectionReplay:{old:['private']}},
    {instanceId:'echo',modifierId:'rule-echo',status:'active',parameters:{targetInstanceId:'original'}}]}};
  const opening=require('../opening-flow-commands').execute(game,'host',{command:'start',profile:'weighted',gymKey:'Kanto:G5',requestId:'carry',expectedVersion:game.version},{now:'2026-12-01T00:00:00Z'});
  assert.ok(opening.ok,opening.reason);game=JSON.parse(JSON.stringify(opening.game));
  assert.equal(game.state.modifierInstances[0].source,'rule-echo');assert.equal(game.state.modifierInstances[0].injectionReplay,undefined);
  game.openingFlowLedger.stage='complete';game.state.openingFlow.stage='complete';game.state.currentPhase='action';game.state.phaseState['Kanto:G5'].currentPhase='action';timing.actionGymState(game.state,{create:true}).turnOrderPlayerIds=['a','b'];
 }else{
 game.state.modifierInstances=[{id:'injection',modifierId:'type-injection',gymKey:'Kanto:G3',status:'active'}];
 game.modifierEffectLedger={instances:structuredClone(game.state.modifierInstances),receipts:[],events:[]};
 }
 const modifier=require('../modifier-facility-commands');
 const body={command:'choose',modifierId:'type-injection',gymKey:carried?'Kanto:G5':'Kanto:G3',playerId:'a',routeNumber:1,optionId:'Water',requestId:'inject',expectedVersion:game.version};
 const applied=modifier.execute(game,'actor',body,{now:'now'});
 assert.equal(applied.ok,true,applied.reason);game=JSON.parse(JSON.stringify(applied.game));game.version++;
 assert.equal(modifier.execute(game,'actor',body).duplicate,true);
 const pool=Object.values(game.state.personalRouteInjections)[0].residents;
 assert.equal(pool.length,4);
 assert.deepEqual(require('../private-draft-snapshots').project({state:game.state},game,'rival').state.personalRouteInjections,{});
 let sequence=0;
 function run(user,playerId,command,extra){
  const r=commands.execute(game,user,{command,playerId,...extra,expectedVersion:game.version,requestId:'injection-'+(++sequence)},'now');
  assert.equal(r.ok,true,r.error);game=JSON.parse(JSON.stringify(r.game));return r.outcome;
 }
 const first=run('actor','a','explore',{routeNumber:1});
 const current=()=>game.state.v2.routeEncounterBySeriesId.Kanto;
 assert.deepEqual(current().routes[0].pendingEncounterOpportunities[0].temporaryResidents.map(row=>row.speciesId),pool.map(row=>row.speciesId));
 assert.match(modifier.execute(game,'host',{...body,command:'undo-choice',requestId:'undo-injection',expectedVersion:game.version}).reason,/dependent encounters/);
 run('actor','a','acquire',{actionId:first.actionId});
 const rival=run('rival','b','explore',{routeNumber:1});
 assert.equal(current().routes[0].pendingEncounterOpportunities.at(-1).temporaryResidents.length,0);
 run('rival','b','acquire',{actionId:rival.actionId});
 run('actor','a','explore',{routeNumber:2});
 assert.deepEqual(current().routes[1].pendingEncounterOpportunities[0].temporaryResidents.map(row=>row.speciesId),pool.map(row=>row.speciesId));
 game.state.currentPhase='battle';
 if(carried)game.state.phaseState['Kanto:G5'].currentPhase='battle';
 assert.deepEqual(require('../modifier-route-injection').residents(game.state,'a'),[]);
 if(carried){
  const dev=require('../modifier-development-commands'),before=structuredClone(game.state.personalRouteInjections);
  const {patch}=dev.settleAtPayout(game,'payout');assert.deepEqual(game.state.personalRouteInjections,{});
  dev.reversePayout(game,patch);assert.deepEqual(game.state.personalRouteInjections,before);
 }
});
test('Fisherman catch pays for a Legacy duplicate exactly once and acquisition undo restores money',()=>{
 let g=fixture();require('./fisherman-class-fixture')(g.state);g.state.players[0].balance=100;
 const resident=routeOf(g).residents[0];Object.assign(resident,{residentId:'squirtle',speciesId:'squirtle',displayName:'Squirtle',types:['Water']});routeOf(g).residents=[resident];
 g.state.pokemonRecords=[{id:'old',name:'Squirtle',trainerId:'a',status:'Legacy',rosterType:'Legacy'}];
 let r=commands.execute(g,'actor',input(),'now');assert.equal(r.ok,true,r.error);g=r.game;
 r=commands.execute(g,'actor',{command:'draw',playerId:'a',opportunityId:routeOf(g).pendingEncounterOpportunities[0].opportunityId,requestId:'draw-fish',expectedVersion:g.version},'now');assert.equal(r.ok,true,r.error);g=r.game;
 const cmd={command:'acquire',playerId:'a',actionId:r.outcome.actionId,requestId:'acquire',expectedVersion:g.version};
 r=commands.execute(g,'actor',cmd,'now');assert.equal(r.ok,true,r.error);assert.equal(r.game.state.players[0].balance,600);
 assert.equal(commands.execute(r.game,'actor',cmd,'later').game.state.players[0].balance,600);
 const decision=r.game.undoFoundation.decisions.at(-1);assert.equal(decision.type,'undoRouteAcquisition');
 const reverted=require('../undo-commands').execute(JSON.parse(JSON.stringify(r.game)),'host',{command:'undo',decisionId:decision.id,requestId:'undo',expectedVersion:r.game.version},'later');assert.equal(reverted.ok,true,reverted.error);assert.equal(reverted.game.state.players[0].balance,100);assert.equal(reverted.game.state.pokemonRecords.length,1);
});

test('M6.2 Route Rush keeps the first normal encounter and refunds the opportunity on host undo',()=>{
 let game=fixture();
 game.state.modifierInstances=[{id:'rush',modifierId:'route-rush',gymKey:'Kanto:G3',status:'active'}];
 const first=commands.execute(game,'actor',input(),'now');
 assert.equal(first.ok,true,first.error);game=JSON.parse(JSON.stringify(first.game));
 assert.equal(commands.execute(game,'actor',input(),'now').duplicate,true);
 assert.equal(game.state.v2.actionPhaseBySeriesId.Kanto.spends[0].amount,0);
 assert.equal(routeOf(game).pendingEncounterOpportunities[0].kind,'normal-route-action');
 const resident=routeOf(game).encounterResults[0].revisions[0].residentId;
 assert.equal(timing.actionUsed(timing.actionGymState(game.state),'a',game.state),0);
 const reverted=require('../undo-commands').execute(game,'host',{command:'undo',decisionId:game.state.log[0].id,requestId:'undo-rush',expectedVersion:game.version},'later');
 assert.equal(reverted.ok,true,reverted.error);game=reverted.game;
 const run=(command,extra)=>{const r=commands.execute(game,'actor',{...input(),command,requestId:command+game.version,expectedVersion:game.version,...extra},'now');assert.equal(r.ok,true,r.error);game=r.game;return r.outcome;};
 const replay=run('explore',{});
 assert.equal(game.state.v2.actionPhaseBySeriesId.Kanto.spends[0].amount,0);
 assert.equal(routeOf(game).encounterResults[0].revisions[0].residentId,resident);
 run('acquire',{actionId:replay.actionId});
 assert.equal(timing.actionDecisionContext(game.state).currentPlayerId,'a');
 run('explore',{});
 assert.deepEqual(game.state.v2.actionPhaseBySeriesId.Kanto.spends.map(row=>row.amount),[0,1]);
 const forged=structuredClone(game.state);forged.v2.actionPhaseBySeriesId.Kanto.actions[0].actionCost=1;
 assert.ok(commands.snapshotConflict(game,forged));
});

test('M6.3 Free Exploration waives one paid Extra Encounter through the normal purchase and undo',()=>{
 let game=fixture();game.state.players[0].balance=0;
 game.state.modifierInstances=[{id:'free',modifierId:'free-exploration',gymKey:'Kanto:G3',status:'active'}];
 const buy=game=>({command:'purchase-extra',playerId:'a',requestId:'purchase-'+game.version,expectedVersion:game.version});
 const first=buy(game),bought=commands.execute(game,'actor',first,'now');
 assert.equal(bought.ok,true,bought.error);game=JSON.parse(JSON.stringify(bought.game));
 assert.equal(game.state.players[0].balance,0);
 assert.equal(game.state.players[0].inventory[0].canonicalId,'extra-encounter-token');
 assert.equal(game.state.moneyLedger[0].freeExplorationId,'free');
 assert.equal(commands.execute(game,'actor',first,'now').duplicate,true);
 assert.match(commands.execute(game,'actor',buy(game),'now').error,/Insufficient funds/);
 const reversed=require('../undo-commands').execute(game,'host',{command:'undo',decisionId:game.state.log[0].id,requestId:'undo-free',expectedVersion:game.version},'later');
 assert.equal(reversed.ok,true,reversed.error);game=reversed.game;
 assert.equal(game.state.players[0].inventory.length,0);
 assert.equal(commands.execute(game,'actor',buy(game),'now').ok,true);
});

test('Embargo rejects Route Token activation without consumption but allows ordinary exploration',()=>{
 const game=fixture();
 require('../token-control-effects.js').resolveEmbargo(game.state,{sourceEffectId:'embargo',targetPlayerId:'a'});
 for(const command of ['extra-encounter','master-ball','repel','encounter-ball']){
  const fields=command==='master-ball'?{residentId:'Pikachu',opportunityId:'pending'}:command==='repel'?{battleTierId:'lc'}:command==='encounter-ball'?{kind:'move',name:'Tackle',opportunityId:'pending'}:{};
  const before=structuredClone(game);
  const result=commands.execute(game,'actor',{...input(),command,tokenId:'token',...fields},'now');
  assert.equal(result.ok,false);assert.match(result.error,/Embargo/);assert.deepEqual(game,before);
 }
 assert.equal(commands.execute(game,'actor',input(),'now').ok,true);
});

test('M7.11 Route Festival skips free exploration and can settle a bonus with a duplicate catch',()=>{
 let game=fixture(),seq=0;
 const festival={id:'festival',gymKey:'Kanto:G3',modifierId:'route-festival',status:'active',parameters:{routeNumber:1}};
 const run=body=>{
  const result=commands.execute(game,'actor',{playerId:'a',requestId:'festival-'+(++seq),expectedVersion:game.version,...body},'now');
  assert.ok(result.ok,result.error);game=result.game;return result.outcome;
 };
 game.state.modifierInstances=[festival,{id:'rush',gymKey:'Kanto:G3',modifierId:'route-rush',status:'active'}];
 const free=run({command:'explore',routeNumber:1});
 assert.equal(game.state.v2.actionPhaseBySeriesId.Kanto.actions.length,1);
 const first=run({command:'acquire',actionId:free.actionId});assert.equal(first.nextOpportunityId,undefined);
 game.state.testingTools={freeMode:true};
 const roster=game.state.pokemonRecords;
 const available=routeOf(game).residents.filter(row=>!roster.some(p=>p.name===row.displayName));
 for(const row of available.slice(1))roster.push({id:'owned-'+row.residentId,name:row.displayName,trainerId:'a',status:'Active'});
 const paid=run({command:'explore',routeNumber:1});
 const acquired=run({command:'acquire',actionId:paid.actionId});assert.ok(acquired.nextOpportunityId);
 const empty=run({command:'draw',opportunityId:acquired.nextOpportunityId});
 assert.equal(routeOf(game).encounterResults.find(row=>row.resultId===empty.resultId).status,'unresolved');
 run({command:'acquire',actionId:empty.actionId});
 assert.equal(game.state.v2.actionPhaseBySeriesId.Kanto.actions.at(-1).settlementStatus,'settled');
 assert.equal(timing.actionUsed(timing.actionGymState(game.state),'a',game.state),1);
 const groups=require('../action-undo-groups').groups(game);
 const reversed=require('../undo-commands').execute(game,'host',{command:'undo-action',decisionId:groups.at(-1).id,requestId:'undo-festival-empty',expectedVersion:game.version},'later');
 assert.ok(reversed.ok,reversed.error);
});
test('Route Pass grants two sequential encounters for one Action, persists and undoes the whole visit',()=>{
 let game=fixture(),seq=0;
 game.state.temporaryVendingEffects=[{type:'upgrade',playerId:'a',locationId:'routes',series:'Kanto',gym:3,status:'active'}];
 const run=body=>{const r=commands.execute(game,'actor',{playerId:'a',requestId:'pass-'+(++seq),expectedVersion:game.version,...body},'now');assert.equal(r.ok,true,r.error);game=JSON.parse(JSON.stringify(r.game));return r.outcome;};
 const start=run({command:'explore',routeNumber:1}),actions=game.state.v2.actionPhaseBySeriesId.Kanto.actions;
 assert.equal(actions.length,2);assert.equal(timing.actionUsed(timing.actionGymState(game.state),'a',game.state),1);
 assert.equal(game.state.players[0].inventory.length,0);
 const child=actions.find(a=>a.routePassParentId);
 assert.equal(commands.execute(game,'actor',{command:'draw',playerId:'a',opportunityId:child.opportunityId,requestId:'early',expectedVersion:game.version},'now').ok,false);
 const first=run({command:'acquire',actionId:start.actionId});assert.equal(first.nextActionId,child.actionId);
 assert.equal(timing.actionDecisionContext(game.state).currentPlayerId,'a');
 const second=run({command:'draw',opportunityId:child.opportunityId});run({command:'acquire',actionId:second.actionId});
 assert.equal(game.state.pokemonRecords.length,2);assert.equal(timing.actionDecisionContext(game.state).currentPlayerId,'b');
 assert.equal(timing.actionUsed(timing.actionGymState(game.state),'a',game.state),1);
 const forged=structuredClone(game.state);delete forged.v2.actionPhaseBySeriesId.Kanto.actions[1].routePassParentId;assert.ok(commands.snapshotConflict(game,forged));
 const groups=require('../action-undo-groups.js').groups(game);assert.equal(groups.length,1);
 const r=require('../undo-commands.js').execute(game,'host',{command:'undo-action',decisionId:groups[0].id,requestId:'undo-pass',expectedVersion:game.version},'later');
 assert.equal(r.ok,true,r.error);game=JSON.parse(JSON.stringify(r.game));assert.equal(game.state.pokemonRecords.length,0);
 assert.equal(timing.actionUsed(timing.actionGymState(game.state),'a',game.state),0);
 const replay=run({command:'explore',routeNumber:1});run({command:'acquire',actionId:replay.actionId});
 const next=game.state.v2.actionPhaseBySeriesId.Kanto.actions.find(a=>a.routePassParentId);run({command:'draw',opportunityId:next.opportunityId});
 game.state.gym=4;assert.match(commands.execute(game,'actor',{...input(),expectedVersion:game.version,requestId:'blocked'},'later').error,/unavailable this Gym/);
});
for(const ball of ['beast','dream','master'])test(`Route Pass QA: ${ball} on the second encounter and whole-Action undo`,()=>{
 let game=fixture(),seq=0;
 game.state.temporaryVendingEffects=[{type:'upgrade',playerId:'a',locationId:'routes',series:'Kanto',gym:3,status:'active'}];
 routeOf(game).publicDiscoveryResidentIds=['Pikachu','Eevee','Abra'];
 game.state.players[0].inventory=[{id:ball,name:ball==='beast'?'Beast Ball':ball==='dream'?'Dream Ball':'Master Ball'}];
 const run=body=>{const r=commands.execute(game,'actor',{playerId:'a',requestId:'ball-qa-'+(++seq),expectedVersion:game.version,...body},'now');assert.equal(r.ok,true,r.error);game=JSON.parse(JSON.stringify(r.game));return r.outcome;};
 const first=run({command:'explore',routeNumber:1});run({command:'draw',opportunityId:first.opportunityId});
 const acquired=run({command:'acquire',actionId:first.actionId}),childId=acquired.nextActionId,opportunityId=acquired.nextOpportunityId;
 assert.ok(childId);assert.equal(game.state.players[0].inventory.length,1);
 if(ball==='master')run({command:'master-ball',opportunityId,tokenId:ball,residentId:'Pikachu'});
 else {run({command:'encounter-ball',opportunityId,tokenId:ball,kind:ball==='beast'?'move':'ability',name:ball==='beast'?'Ice Beam':'Levitate'});run({command:'draw',opportunityId});}
 const result=run({command:'acquire',actionId:childId});
 const pokemon=game.state.pokemonRecords.find(p=>p.id===result.pokemonRecordId);
 if(ball==='master')assert.equal(pokemon.routeEncounterMetadata.displayName,'Pikachu');
 else assert.equal(pokemon.routeEncounterMetadata.ballOutcomes[0].status,'granted');
 assert.equal(game.state.players[0].inventory.length,0);assert.equal(timing.actionUsed(timing.actionGymState(game.state),'a',game.state),1);
 const groups=require('../action-undo-groups.js').groups(game);assert.equal(groups.length,1);
 const undo=require('../undo-commands.js').execute(game,'host',{command:'undo-action',decisionId:groups[0].id,requestId:'undo-pair-ball',expectedVersion:game.version},'later');
 assert.equal(undo.ok,true,undo.error);assert.equal(undo.game.state.pokemonRecords.length,0);assert.equal(undo.game.state.players[0].inventory[0].id,ball);
});

test("combined Ball undo refunds declarations; only explicit host approval permits changed choices", () => {
  for (const approve of [false, true]) {
    let game = fixture(); game.state.players[0].inventory = [{ id: "dream", name: "Dream Ball" }];
    let seq = 0;
    const run = body => { const r = commands.execute(game, "actor", { playerId: "a", requestId: `ball-${++seq}`, expectedVersion: game.version, ...body }, "now"); assert.equal(r.ok, true, r.error); game = r.game; return r.outcome; };
    const start = run({ command: "explore", routeNumber: 1 });
    run({ command: "encounter-ball", opportunityId: start.opportunityId, tokenId: "dream", kind: "ability", name: "Levitate" });
    const draw = run({ command: "draw", opportunityId: start.opportunityId });
    const original = routeOf(game).encounterResults.find(r => r.resultId === draw.resultId).revisions[0].residentId;
    const decision = game.undoFoundation.decisions.find(d => d.type === "undoRouteStart");
    const command = { command: approve ? "undo-change-balls" : "undo", decisionId: decision.id, requestId: "undo-ball", expectedVersion: game.version };
    const undo = require("../undo-commands.js");
    assert.equal(undo.execute(game, "actor", command, "later").ok, false);
    const reversed = undo.execute(game, "host", command, "later"); assert.equal(reversed.ok, true, reversed.error);
    game = JSON.parse(JSON.stringify(reversed.game)); assert.equal(game.state.players[0].inventory[0].id, "dream");
    const replay = run({ command: "explore", routeNumber: 1 });
    run({ command: "encounter-ball", opportunityId: replay.opportunityId, tokenId: "dream", kind: "ability", name: "Intimidate" });
    const result = commands.execute(game, "actor", { command: "draw", playerId: "a", opportunityId: replay.opportunityId, requestId: "replay-draw", expectedVersion: game.version }, "later");
    assert.equal(result.ok, approve, result.error);
    if (approve) assert.equal(routeOf(result.game).encounterResults[0].revisions[0].residentId, original);
    else assert.match(result.error, /original Ball choices/);
  }
});
test("revealed Action undo permits another Route and retains each Route outcome after reload", () => {
  const game = fixture(), second = structuredClone(routeOf(game));
  second.routeId = "route-2"; second.routeNumber = 2; second.residents.forEach(r => { r.routeId = "route-2"; r.residentId += "-2"; });
  game.state.v2.routeEncounterBySeriesId.Kanto.routes.push(second);
  let current = game; const seen = new Map();
  for (const [index, routeNumber] of [1, 2, 1, 2].entries()) {
    const started = commands.execute(current, "actor", { ...input(), routeNumber, requestId: `start-${index}`, expectedVersion: current.version }, "now");
    assert.equal(started.ok, true, started.error);
    const route = started.game.state.v2.routeEncounterBySeriesId.Kanto.routes.find(r => r.routeNumber === routeNumber);
    const resident = route.encounterResults.at(-1).revisions[0].residentId;
    if (seen.has(routeNumber)) assert.equal(resident, seen.get(routeNumber)); else seen.set(routeNumber, resident);
    const reversed = require("../undo-commands.js").execute(started.game, "host", { command: "undo", decisionId: started.game.state.log[0].id, requestId: `undo-${index}`, expectedVersion: started.game.version }, "later");
    assert.equal(reversed.ok, true, reversed.error);
    current = JSON.parse(JSON.stringify(reversed.game));
    assert.ok(current.state.v2.routeEncounterBySeriesId.Kanto.routes.find(r => r.routeNumber === routeNumber).publicDiscoveryResidentIds.includes(resident));
  }
});
test("Master Ball selection undo refunds the exact Token and reopens its source without refunding the Action", () => {
  const game = fixture(); routeOf(game).publicDiscoveryResidentIds = ["Pikachu"];
  game.state.players[0].inventory = [{ id: "master", canonicalId: "master-ball-token" }];
  const started = commands.execute(game, "actor", input(), "now");
  const selected = commands.execute(started.game, "actor", { command: "master-ball", playerId: "a", opportunityId: started.outcome.opportunityId,
    tokenId: "master", residentId: "Pikachu", requestId: "select", expectedVersion: started.game.version }, "later");
  assert.equal(selected.ok, true, selected.error);
  const undo = require("../undo-commands.js"), saved = JSON.parse(JSON.stringify(selected.game));
  const restored = undo.execute(saved, "host", { command: "undo", decisionId: saved.state.log[0].id, requestId: "undo-selection", expectedVersion: saved.version }, "later");
  assert.equal(restored.ok, true, restored.error);
  assert.deepEqual(restored.game.state.players[0].inventory, game.state.players[0].inventory);
  assert.equal(routeOf(restored.game).pendingEncounterOpportunities[0].status, "pending");
  assert.equal(routeOf(restored.game).encounterResults.length, 0);
  assert.deepEqual(routeOf(restored.game).publicDiscoveryResidentIds, ["Pikachu"]);
  assert.equal(restored.game.state.v2.actionPhaseBySeriesId.Kanto.spends.length, 1);
  const acquired = commands.execute(saved, "actor", { command: "acquire", playerId: "a", actionId: selected.outcome.actionId, requestId: "acquire", expectedVersion: saved.version }, "later");
  assert.equal(acquired.ok, true, acquired.error);
  assert.equal(undo.execute(acquired.game, "host", { command: "undo", decisionId: saved.state.log[0].id, requestId: "blocked", expectedVersion: acquired.game.version }, "later").ok, false);
});
test("host can undo pending and subsequently drawn Route starts while preserving replay state", () => {
  const undo = require("../undo-commands.js");
  for (const kind of ["explore", "extra-encounter"]) {
    const game = fixture();
    game.state.players[0].inventory = [{ id: "dream", name: "Dream Ball" }, { id: "extra", canonicalId: "extra-encounter-token" }];
    const command = { ...input(), command: kind, ...(kind === "extra-encounter" ? { tokenId: "extra" } : {}) };
    const started = commands.execute(game, "actor", command, "now");
    assert.equal(started.ok, true, started.error); assert.equal(started.outcome.resultId, "");
    const saved = JSON.parse(JSON.stringify(started.game));
    const decision = saved.state.log[0].id;
    const undoCommand = { command: "undo", decisionId: decision, requestId: "undo-start", expectedVersion: saved.version };
    assert.equal(undo.execute(saved, "actor", undoCommand, "later").ok, false);
    const restored = undo.execute(saved, "host", undoCommand, "later");
    assert.equal(restored.ok, true, restored.error);
    assert.equal(routeOf(restored.game).pendingEncounterOpportunities.length, 0);
    assert.deepEqual(restored.game.state.players[0].inventory, game.state.players[0].inventory);
    assert.equal((restored.game.state.v2.actionPhaseBySeriesId?.Kanto?.spends || []).length, 0);
    assert.equal(undo.execute(restored.game, "host", undoCommand, "again").duplicate, true);
    const drawn = commands.execute(saved, "actor", { command: "draw", playerId: "a", opportunityId: started.outcome.opportunityId, requestId: "draw-start", expectedVersion: saved.version }, "later");
    assert.equal(drawn.ok, true, drawn.error);
    assert.equal(undo.execute(drawn.game, "host", { ...undoCommand, expectedVersion: drawn.game.version }, "later").ok, true);
  }
});

test("Extra Encounter purchase charges once, persists and uses shared host undo", () => {
  const game = fixture(); game.state.players[0].balance = 5000;
  const command = { command: "purchase-extra", playerId: "a", requestId: "purchase", expectedVersion: 1 };
  const purchased = commands.execute(game, "actor", command, "now");
  assert.equal(purchased.ok, true, purchased.error);
  assert.equal(purchased.game.state.players[0].balance, 2500);
  assert.equal(purchased.game.state.players[0].inventory.length, 1);
  assert.equal(purchased.game.state.moneyLedger[0].amount, -2500);
  assert.equal(purchased.game.state.v2.actionPhaseBySeriesId, undefined);
  const saved = JSON.parse(JSON.stringify(purchased.game));
  assert.equal(commands.execute(saved, "actor", command, "later").duplicate, true);
  assert.match(commands.snapshotConflict(game, saved.state), /purchases/);
  const undo = require("../undo-commands.js");
  const undoCommand = { command: "undo", decisionId: saved.state.log[0].id, requestId: "undo-purchase", expectedVersion: saved.version };
  assert.equal(undo.execute(saved, "actor", undoCommand, "later").ok, false);
  const restored = undo.execute(saved, "host", undoCommand, "later");
  assert.equal(restored.ok, true, restored.error);
  assert.equal(restored.game.state.players[0].balance, 5000);
  assert.equal(restored.game.state.players[0].inventory.length, 0);
  const poor = fixture(); poor.state.players[0].balance = 2499;
  assert.equal(commands.execute(poor, "actor", command, "now").ok, false);
  assert.equal(poor.state.players[0].balance, 2499);
});
test('Route Regular charges the same discounted price through either saved name, retry and host undo', () => {
  for (const name of ['Grotto Regular','Route Regular']) {
    const game = fixture(), player = game.state.players[0];
    player.perks = [name];
    player.balance = 1750;
    const cmd = {command:'purchase-extra',playerId:'a',requestId:'regular',expectedVersion:1};
    const result = commands.execute(game,'actor',cmd,'now');
    assert.equal(result.ok,true,result.error);
    const saved = JSON.parse(JSON.stringify(result.game));
    assert.equal(saved.state.players[0].balance,0);
    assert.equal(saved.state.players[0].inventory[0].price,1750);
    assert.equal(saved.state.moneyLedger[0].breakdown.routeRegularDiscount,750);
    assert.equal(saved.state.moneyLedger[0].gymModifierAdjustment,0);
    assert.equal(commands.execute(saved,'actor',cmd,'again').duplicate,true);
    const restored = require('../undo-commands').execute(saved,'host',{command:'undo',decisionId:saved.state.log[0].id,
      expectedVersion:saved.version,requestId:'undo'},'later');
    assert.equal(restored.ok,true,restored.error);
    assert.equal(restored.game.state.players[0].balance,1750);
  }
});

test("browser saves cannot grant knowledge or inject temporary encounter residents", () => {
  const game = fixture();
  routeOf(game).pendingEncounterOpportunities.push({ opportunityId: "pending", temporaryResidents: [] });
  for (const mutate of [s => { s.v2.routeEncounterBySeriesId.Kanto.routes[0].publicDiscoveryResidentIds.push("Pikachu"); },
    s => { s.v2.routeEncounterBySeriesId.Kanto.routes[0].privateKnowledgeByPlayerId.a = ["Pikachu"]; },
    s => { s.v2.routeEncounterBySeriesId.Kanto.routes[0].pendingEncounterOpportunities[0].temporaryResidents.push({ residentId: "forged", speciesId: "mew" }); },
    s => { s.v2.routeEffectOperationsBySeriesId = { Kanto: [{ type: "reveal-to-player", targetPlayerId: "a", residentIds: ["Pikachu"] }] }; }]) {
    const incoming = structuredClone(game.state); mutate(incoming);
    assert.match(commands.snapshotConflict(game, incoming), /knowledge|Temporary/);
  }
  assert.equal(commands.snapshotConflict(game, structuredClone(game.state)), "");
});

test("loading a linked legacy room initializes once without changing saved populations", () => {
  const game = fixture(); delete game.state.v2.routeEncounterBySeriesId.Kanto;
  assert.equal(commands.initializeMissing(game, "now"), true);
  assert.equal(game.version, 2);
  assert.equal(game.state.v2.routeEncounterBySeriesId.Kanto.routes.length, 9);
  const saved = JSON.parse(JSON.stringify(game));
  assert.equal(commands.initializeMissing(game, "later"), false);
  assert.deepEqual(game, saved);
  const demo = { version: 1, state: { series: "Kanto", players: [] } };
  assert.equal(commands.initializeMissing(demo, "now"), false);
  assert.equal(demo.state.v2, undefined);
});

test("initial saves replace client population seeds, preserve saved Series and reject prebuilt activity", () => {
  const game = fixture(), incoming = structuredClone(game.state);
  game.state.v2.routeEncounterBySeriesId = {};
  assert.equal(commands.initializeSnapshot(game, incoming), true);
  assert.equal(incoming.v2.routeEncounterBySeriesId.Kanto.routes.length, 9);
  assert.notDeepEqual(incoming.v2.routeEncounterBySeriesId.Kanto, fixture().state.v2.routeEncounterBySeriesId.Kanto);
  const saved = { ...game, state: structuredClone(incoming) }, unchanged = structuredClone(incoming);
  assert.equal(commands.initializeSnapshot(saved, incoming), false);
  assert.deepEqual(incoming, unchanged);
  const forged = fixture().state;
  forged.v2.routeEncounterBySeriesId.Kanto.routes[0].encounterResults.push({ resultId: "chosen" });
  assert.throws(() => commands.initializeSnapshot(game, forged), /Initialize Routes/);
});

test("duplicate preferences use owned known species, persist, retry and filter server draws", () => {
  const game = fixture();
  routeOf(game).publicDiscoveryResidentIds = ["Pikachu"];
  game.state.pokemonRecords.push({ id: "owned", trainerId: "a", status: "Active", rosterType: "Active", name: "Pikachu", currentSpecies: "pikachu" });
  const command = { command: "duplicate-preference", playerId: "a", routeNumber: 1, residentId: "Pikachu", enabled: false, requestId: "preference", expectedVersion: 1 };
  const before = structuredClone(game);
  assert.equal(commands.execute(game, "host", command, "now").status, 403);
  for (const mutate of [g => { g.state.pokemonRecords = []; }, g => { routeOf(g).publicDiscoveryResidentIds = []; }, g => { g.state.pokemonRecords[0].status = "Released"; }]) {
    const invalid = structuredClone(game); mutate(invalid);
    assert.equal(commands.execute(invalid, "actor", command, "now").ok, false);
  }
  const changed = commands.execute(game, "actor", command, "now");
  assert.equal(changed.ok, true, changed.error); assert.deepEqual(game, before);
  const saved = JSON.parse(JSON.stringify(changed.game));
  assert.equal(commands.execute(saved, "actor", command, "later").duplicate, true);
  assert.equal(commands.execute(saved, "actor", { ...command, enabled: true }, "later").status, 409);
  assert.match(commands.snapshotConflict(game, saved.state), /duplicate preferences/);
  const engine = require("../versions/next-action-phase/implementation/route-encounter-engine.js");
  const eligible = engine.getEligibleRouteResidents(saved.state.v2.routeEncounterBySeriesId.Kanto, { routeNumber: 1, playerId: "a", ownedPokemon: saved.state.pokemonRecords });
  assert.equal(eligible.some(row => row.residentId === "Pikachu"), false);
  const restored = commands.execute(saved, "actor", { ...command, enabled: true, expectedVersion: 2, requestId: "restore" }, "later");
  assert.equal(restored.ok, true, restored.error);
  assert.deepEqual(restored.game.state.v2.routeEncounterBySeriesId.Kanto.duplicatePreferencesByPlayerId, {});
  assert.equal(engine.getEligibleRouteResidents(restored.game.state.v2.routeEncounterBySeriesId.Kanto,{routeNumber:1,playerId:'a',ownedPokemon:restored.game.state.pokemonRecords}).some(r=>r.residentId==='Pikachu'),true,'turning the preference ON restores the owned resident to the mixed pool');
  assert.equal(restored.game.state.v2.actionPhaseBySeriesId, undefined);
});

test('Route duplicate switches use exact active species and keep Legacy, Battle Box and other evolutionary stages',()=>{
 const game=fixture();game.state.pokemonRecords=[{id:'active',trainerId:'a',name:'Raichu',currentSpecies:'Raichu',baseSpecies:'Pikachu',status:'Active',rosterType:'Active'},{id:'legacy',trainerId:'a',name:'Eevee',status:'Active',rosterType:'Legacy'},{id:'box',trainerId:'a',name:'Abra',status:'Active',rosterType:'Battle Box'}];
 const pool=require('../random-acquisition-pool').owned(game.state,'a');assert.deepEqual(pool,['Raichu']);
 const engine=require('../versions/next-action-phase/implementation/route-encounter-engine');assert.equal(engine.getEligibleRouteResidents(game.state.v2.routeEncounterBySeriesId.Kanto,{routeNumber:1,playerId:'a',ownedPokemon:pool}).length,3);
 game.state.pokemonRecords[0].currentSpecies='Pikachu';game.state.pokemonRecords[0].name='Pikachu';
 const routes=game.state.v2.routeEncounterBySeriesId.Kanto;
 routes.duplicatePreferencesByPlayerId={a:{'route-1':{Pikachu:{enabled:false},Eevee:{enabled:false},Abra:{enabled:false}}}};
 const eligible=engine.getEligibleRouteResidents(routes,{routeNumber:1,playerId:'a',ownedPokemon:require('../random-acquisition-pool').owned(game.state,'a')});
 assert.deepEqual(eligible.map(r=>r.displayName),['Eevee','Abra']);
});
test("explore atomically spends one Action, rolls, persists and retries without another spend", () => {
  const game = fixture(), before = structuredClone(game), result = commands.execute(game, "actor", input(), "now");
  assert.equal(result.ok, true, result.error); assert.deepEqual(game, before);
  assert.equal(timing.actionUsed(timing.actionGymState(result.game.state), "a", result.game.state), 1);
  assert.ok(result.outcome.resultId); assert.equal(routeOf(result.game).encounterResults.length, 1);
  assert.deepEqual(routeOf(result.game).residents, routeOf(game).residents);
  const persisted = JSON.parse(JSON.stringify(result.game)), retried = commands.execute(persisted, "actor", input(), "later");
  assert.equal(retried.duplicate, true); assert.deepEqual(retried.outcome, result.outcome);
  assert.equal(commands.execute(persisted, "actor", { ...input(), requestId: "second", expectedVersion: 2 }, "later").ok, false);
});
test("Ball inventory pauses before a random draw; owner can draw once without a second Action", () => {
  const game = fixture(); game.state.players[0].inventory.push({ id: "ball", canonicalId: "dream-ball-token" });
  const result = commands.execute(game, "actor", input(), "now"); assert.equal(result.ok, true, result.error);
  assert.equal(result.outcome.resultId, "");
  const command = { command: "draw", playerId: "a", opportunityId: result.outcome.opportunityId, requestId: "draw", expectedVersion: 2 };
  assert.equal(commands.execute(result.game, "host", command, "later").status, 403);
  const drawn = commands.execute(result.game, "actor", command, "later"); assert.equal(drawn.ok, true, drawn.error);
  assert.equal(drawn.game.state.v2.actionPhaseBySeriesId.Kanto.spends.length, 1);
  assert.equal(commands.execute(drawn.game, "actor", command, "later").duplicate, true);
  assert.equal(commands.execute(drawn.game, "actor", { ...command, requestId: "again", expectedVersion: 3 }, "later").ok, false);
});
test("wrong seats, turns, phase, stale versions, invalid RNG and exhausted shared budgets fail atomically", () => {
  assert.equal(commands.execute(fixture(), "host", input(), "now").status, 403);
  for (const mutate of [g => { g.version++; }, g => { g.state.currentPhase = "battle"; }, g => { timing.actionGymState(g.state).turnOrderPlayerIds = ["b", "a"]; },
    g => { timing.actionGymState(g.state).playerVisits.a = [{ actionCost: 3 }]; },
    g => { timing.actionGymState(g.state).destinationCommit = { status: "accepted", playerId: "a" }; }]) {
    const game = fixture(); mutate(game); const before = structuredClone(game);
    assert.equal(commands.execute(game, "actor", input(), "now").ok, false); assert.deepEqual(game, before);
  }
  for (const field of ["seed", "residentId", "result", "available"]) assert.equal(commands.execute(fixture(), "actor", { ...input(), [field]: "forged" }, "now").status, 400);
});
test("snapshot saves cannot add or erase Route spends, rewrite ownership or draw pending normal opportunities", () => {
  const game = fixture(); game.state.players[0].inventory.push({ id: "ball", name: "Beast Ball" });
  const next = commands.execute(game, "actor", input(), "now").game;
  assert.equal(commands.snapshotConflict(next, structuredClone(next.state)), "");
  assert.match(commands.snapshotConflict(game, next.state), /server command/);
  for (const mutate of [s => { s.v2.actionPhaseBySeriesId.Kanto.actions = []; }, s => { s.v2.actionPhaseBySeriesId.Kanto.spends = []; },
    s => { s.v2.actionPhaseBySeriesId.Kanto.actions[0].playerId = "b"; },
    s => { s.v2.routeEncounterBySeriesId.Kanto.routes[0].pendingEncounterOpportunities[0].status = "consumed"; }]) {
    const incoming = structuredClone(next.state); mutate(incoming);
    assert.match(commands.snapshotConflict(next, incoming), /server command/);
  }
});
test("missing populations initialize on the server without accepting a client seed", () => {
  const game = fixture(); delete game.state.v2.routeEncounterBySeriesId.Kanto;
  const result = commands.execute(game, "actor", input(), "now"); assert.equal(result.ok, true, result.error);
  const routes = result.game.state.v2.routeEncounterBySeriesId.Kanto;
  assert.equal(routes.routes.length, 9); assert.ok(routes.routes.every(route => route.residents.length === 24));
});

test("saved populations cannot be reweighted, substituted or erased", () => {
  const game = fixture();
  for (const mutate of [route => { route.residents[0].encounterWeight = 999; }, route => { route.residents[0].displayName = "Mew"; }, route => { route.residents = []; }]) {
    const incoming = structuredClone(game.state); mutate(incoming.v2.routeEncounterBySeriesId.Kanto.routes[0]);
    assert.match(commands.snapshotConflict(game, incoming), /populations/);
  }
});

test("an empty eligible pool rolls back the whole Action instead of charging for a failed draw", () => {
  const game = fixture();
  routeOf(game).suppressions = [{ status: "active", residentIds: routeOf(game).residents.map(row => row.residentId) }];
  const before = structuredClone(game), result = commands.execute(game, "actor", input(), "now");
  assert.equal(result.ok, false); assert.deepEqual(game, before);
});

test("previous-Gym Route Actions do not consume the current Gym allowance", () => {
  const game = fixture();
  game.state.v2.actionPhaseBySeriesId = { Kanto: { actions: [1, 2, 3].map(id => ({ actionId: `old-${id}`, playerId: "a", gym: 2, settlementStatus: "settled" })), spends: [],
    playerActionLedger: { a: { available: 3, spentActionIds: ["old-1", "old-2", "old-3"] } } } };
  const result = commands.execute(game, "actor", input(), "now");
  assert.equal(result.ok, true, result.error);
  assert.equal(timing.actionUsed(timing.actionGymState(result.game.state), "a", result.game.state), 1);
});

test("[ROUTE-EXTRA-001] Extra Encounter consumes the exact Token once without spending an Action and protects its operation", () => {
  const game = fixture(); game.state.players[0].inventory.push({ id: "extra", canonicalId: "extra-encounter-token" });
  const command = { ...input(), command: "extra-encounter", tokenId: "extra" };
  const result = commands.execute(game, "actor", command, "now");
  assert.equal(result.ok, true, result.error); assert.ok(result.outcome.resultId);
  assert.equal(result.game.state.players[0].inventory.length, 0);
  assert.equal(timing.actionUsed(timing.actionGymState(result.game.state), "a", result.game.state), 0);
  const persisted = JSON.parse(JSON.stringify(result.game));
  assert.equal(commands.execute(persisted, "actor", command, "later").duplicate, true);
  assert.equal(commands.execute(persisted, "actor", { ...command, requestId: "another", expectedVersion: 2 }, "later").ok, false);
  assert.equal(commands.snapshotConflict(result.game, structuredClone(result.game.state)), "");
  assert.match(commands.snapshotConflict(game, result.game.state), /Extra Encounter/);
  const forged = structuredClone(result.game.state); forged.v2.routeEffectOperationsBySeriesId.Kanto[0].consumedToken.name = "Forged";
  assert.match(commands.snapshotConflict(result.game, forged), /Extra Encounter/);
});

test("Extra Encounter rejects wrong Tokens, future Routes and empty pools without consumption", () => {
  const command = { ...input(), command: "extra-encounter", tokenId: "extra" };
  for (const mutate of [g => { g.state.players[0].inventory[0].canonicalId = "master-ball-token"; },
    g => { g.state.gym = 0; }, g => { routeOf(g).suppressions = [{ status: "active", residentIds: routeOf(g).residents.map(row => row.residentId) }]; }]) {
    const game = fixture(); game.state.players[0].inventory.push({ id: "extra", canonicalId: "extra-encounter-token" }); mutate(game);
    const before = structuredClone(game);
    assert.equal(commands.execute(game, "actor", command, "now").ok, false); assert.deepEqual(game, before);
  }
});

test('Extra Encounter rejects unavailable exact inventory and expired copies without mutation',()=>{
 for(const change of [t=>t.reserved=true,t=>t.consumed=true,t=>t.quantity=0,t=>t.status='unavailable',
   t=>t.tokenRuntimeState={kind:'temporaryCopy',status:'active',createdSeries:'Kanto',createdGym:2},
   t=>t.tokenRuntimeState={kind:'cooldown',status:'active',createdSeries:'Kanto',createdGym:3,cooldownGyms:2,anchorPhase:'action'}]){
  const game=fixture(),token={id:'extra',canonicalId:'extra-encounter-token'};change(token);game.state.players[0].inventory.push(token);
  const before=structuredClone(game),result=commands.execute(game,'actor',{...input(),command:'extra-encounter',tokenId:'extra'},'now');
  assert.equal(result.ok,false,JSON.stringify(token));assert.deepEqual(game,before);
 }
 const game=fixture();game.state.players.forEach(p=>p.inventory.push({id:'extra',canonicalId:'extra-encounter-token'}));
 const before=structuredClone(game);assert.equal(commands.execute(game,'actor',{...input(),command:'extra-encounter',tokenId:'extra'},'now').ok,false);assert.deepEqual(game,before);
});

test('Extra Encounter current temporary copy creates its own opportunity and undo retains exact runtime state',()=>{
 const game=fixture(),token=require('../token-inventory-runtime').temporaryCopy({id:'original',canonicalId:'extra-encounter-token'},{id:'extra',ownerPlayerId:'a',series:'Kanto',gym:3});
 game.state.players[0].inventory.push(token);
 const first=commands.execute(game,'actor',{...input(),command:'extra-encounter',tokenId:'extra'},'now');assert.equal(first.ok,true,first.error);
 const decision=first.game.undoFoundation.decisions.find(d=>d.type==='undoRouteStart');assert.ok(decision);
 const undo=require('../undo-commands'),restored=undo.execute(first.game,'host',{command:'undo',decisionId:decision.id,requestId:'restore-extra',expectedVersion:first.game.version},'later');
 assert.equal(restored.ok,true,restored.error);assert.deepEqual(restored.game.state.players[0].inventory,[token]);
 const replay=commands.execute(restored.game,'actor',{...input(),command:'extra-encounter',tokenId:'extra',requestId:'replay',expectedVersion:restored.game.version},'later');assert.equal(replay.ok,true,replay.error);
 assert.equal(routeOf(replay.game).encounterResults[0].revisions[0].residentId,routeOf(first.game).encounterResults[0].revisions[0].residentId);
 assert.equal(timing.actionUsed(timing.actionGymState(replay.game.state),'a',replay.game.state),0);
});

test("Extra Encounter preserves the pre-draw Ball window and draws without a second Token", () => {
  const game = fixture(); game.state.players[0].inventory.push({ id: "extra", canonicalId: "extra-encounter-token" }, { id: "dream", name: "Dream Ball" });
  const result = commands.execute(game, "actor", { ...input(), command: "extra-encounter", tokenId: "extra" }, "now");
  assert.equal(result.ok, true, result.error); assert.equal(result.outcome.resultId, "");
  const drawn = commands.execute(result.game, "actor", { command: "draw", playerId: "a", opportunityId: result.outcome.opportunityId, requestId: "draw", expectedVersion: 2 }, "later");
  assert.equal(drawn.ok, true, drawn.error); assert.ok(drawn.outcome.resultId);
  assert.deepEqual(drawn.game.state.players[0].inventory, [{ id: "dream", name: "Dream Ball" }]);
});

test("Master Ball selects only a resident known to its owner, consumes once and binds both references", () => {
  const game = fixture(); game.state.players[0].inventory.push({ id: "master", name: "Master Ball" });
  routeOf(game).privateKnowledgeByPlayerId.a = ["Pikachu"];
  const opened = commands.execute(game, "actor", input(), "now"); assert.equal(opened.ok, true, opened.error);
  const command = { command: "master-ball", playerId: "a", opportunityId: opened.outcome.opportunityId, residentId: "Pikachu", tokenId: "master", requestId: "master", expectedVersion: 2 };
  const selected = commands.execute(opened.game, "actor", command, "later"); assert.equal(selected.ok, true, selected.error);
  assert.equal(routeOf(selected.game).encounterResults[0].revisions[0].displayName, "Pikachu");
  assert.equal(selected.game.state.players[0].inventory.length, 0);
  assert.equal(selected.game.state.v2.actionPhaseBySeriesId.Kanto.actions[0].resultId, selected.outcome.resultId);
  assert.equal(commands.execute(JSON.parse(JSON.stringify(selected.game)), "actor", command, "later").duplicate, true);
  assert.match(commands.snapshotConflict(opened.game, selected.game.state), /Master Ball/);
  assert.equal(commands.snapshotConflict(selected.game, structuredClone(selected.game.state)), "");
  const rewound = structuredClone(selected.game.state); rewound.v2.routeEncounterBySeriesId.Kanto.counters.result = 0;
  assert.match(commands.snapshotConflict(selected.game, rewound), /rewound/);
  const before = structuredClone(opened.game);
  assert.equal(commands.execute(opened.game, "actor", { ...command, residentId: "Eevee" }, "later").ok, false);
  assert.deepEqual(opened.game, before);
  routeOf(opened.game).pendingEncounterOpportunities[0].encounterBalls = [{ kind: "move", name: "Ice Beam" }];
  assert.equal(commands.execute(opened.game, "actor", command, "later").ok, false);
});

test("server Repel refunds through host undo and replays the same five residents", () => {
  const game = fixture();
  game.state.players[0].inventory.push({ id: "repel", name: "Repel Token" });
  routeOf(game).residents = Array.from({ length: 9 }, (_, i) => ({ residentId: `resident-${i}`, battleTier: { id: "lc" } }));
  const command = { command: "repel", playerId: "a", routeNumber: 1, battleTierId: "lc", tokenId: "repel", requestId: "repel", expectedVersion: 1 };
  const result = commands.execute(game, "actor", command, "now"); assert.equal(result.ok, true, result.error);
  const selected = routeOf(result.game).suppressions[0].residentIds;
  assert.equal(selected.length, 5); assert.equal(new Set(selected).size, 5);
  assert.equal(commands.execute(result.game, "actor", command, "later").duplicate, true);
  const undo = require("../undo-commands.js").execute(result.game, "host", { command: "undo", decisionId: result.game.state.log[0].id, requestId: "undo", expectedVersion: 2 }, "later");
  assert.equal(undo.ok, true, undo.error); assert.equal(undo.game.state.players[0].inventory.length, 1);
  const replay = commands.execute(JSON.parse(JSON.stringify(undo.game)), "actor", { ...command, requestId: "replay", expectedVersion: 3 }, "later");
  assert.equal(replay.ok, true, replay.error); assert.deepEqual(routeOf(replay.game).suppressions[0].residentIds, selected);
  assert.match(commands.snapshotConflict(game, result.game.state), /Repel/);
  const exhausted = fixture(); exhausted.state.players[0].inventory.push({ id: "repel", name: "Repel Token" });
  const before = structuredClone(exhausted);
  assert.equal(commands.execute(exhausted, "actor", command, "now").ok, false); assert.deepEqual(exhausted, before);
});

test("Beast/Dream declarations validate catalogs, consume once and support pre-draw host undo", () => {
  const game = fixture(); game.state.players[0].inventory.push({ id: "beast", name: "Beast Ball" }, { id: "dream", name: "Dream Ball" });
  const opened = commands.execute(game, "actor", input(), "now"); assert.equal(opened.ok, true, opened.error);
  const command = { command: "encounter-ball", playerId: "a", opportunityId: opened.outcome.opportunityId, tokenId: "beast", kind: "move", name: "Ice Beam", requestId: "beast", expectedVersion: 2 };
  const splash = commands.execute(structuredClone(opened.game), "actor", { ...command, name: "Splash" }, "later");
  assert.equal(splash.ok, true, splash.error);
  for (const name of ["Imaginary Move", "Helping Hand"]) {
    const before = structuredClone(opened.game);
    assert.equal(commands.execute(opened.game, "actor", { ...command, name }, "later").ok, false); assert.deepEqual(opened.game, before);
  }
  const chosen = commands.execute(opened.game, "actor", command, "later"); assert.equal(chosen.ok, true, chosen.error);
  assert.equal(commands.execute(chosen.game, "actor", command, "later").duplicate, true);
  assert.match(commands.snapshotConflict(opened.game, chosen.game.state), /Ball choices/);
  const undone = require("../undo-commands.js").execute(chosen.game, "host", { command: "undo", decisionId: chosen.game.state.log[0].id, requestId: "undo", expectedVersion: 3 }, "later");
  assert.equal(undone.ok, true, undone.error); assert.equal(undone.game.state.players[0].inventory.length, 2);
  const dream = { ...command, tokenId: "dream", kind: "ability", name: "Huge Power", requestId: "dream", expectedVersion: 4 };
  assert.equal(commands.execute(undone.game, "actor", { ...dream, name: "Wonder Guard" }, "later").ok, false);
  const apex = commands.execute(undone.game, "actor", dream, "later"); assert.equal(apex.ok, true, apex.error);
  const drawn = commands.execute(apex.game, "actor", { command: "draw", playerId: "a", opportunityId: command.opportunityId, requestId: "draw", expectedVersion: 5 }, "later");
  assert.equal(drawn.ok, true, drawn.error);
  assert.equal(commands.execute(drawn.game, "actor", { ...command, requestId: "late", expectedVersion: 6 }, "later").ok, false);
  assert.equal(require("../undo-commands.js").execute(drawn.game, "host", { command: "undo", decisionId: apex.game.state.log[0].id, requestId: "late-undo", expectedVersion: 6 }, "later").ok, false);
});

test("server acquisition grants or recovers Apex Balls for payment once, persists, and host undo restores payment and result", () => {
  for (const [name, tier, expected] of [["Pikachu", "safari", "granted"], ["Abra", "lc", "refunded"]]) {
    const game = fixture(); routeOf(game).residents = [{ residentId: name, speciesId: name.toLowerCase(), displayName: name, permanent: true, encounterWeight: 1, battleTier: { id: tier }, routeId: "route-1" }];
    game.state.players[0].inventory.push({ id: "dream", name: "Dream Ball" });
    game.state.players[0].balance=2000;
    const tax=require('../perk-tax-collector');Object.assign(game.state.players[1],{balance:0,perks:['Tax Collector']});
    tax.open(game.state);tax.current(game.state).marks.push({id:'mark',playerId:'b',targetId:'a',status:'active'});
    const opened = commands.execute(game, "actor", input(), "now");
    const declared = commands.execute(opened.game, "actor", { command: "encounter-ball", playerId: "a", opportunityId: opened.outcome.opportunityId, tokenId: "dream", kind: "ability", name: "Huge Power", requestId: "declare", expectedVersion: 2 }, "later");
    const drawn = commands.execute(declared.game, "actor", { command: "draw", playerId: "a", opportunityId: opened.outcome.opportunityId, requestId: "draw", expectedVersion: 3 }, "later");
    const command = { command: "acquire", playerId: "a", actionId: opened.outcome.actionId, requestId: "acquire", expectedVersion: 4 };
    if(expected==='refunded'){
      const before=structuredClone(drawn.game),pending=commands.execute(drawn.game,'actor',command,'later');assert.equal(pending.ok,false);assert.equal(pending.ballRecovery.options[0].id,'dream');assert.deepEqual(drawn.game,before);
      const declined=commands.execute(drawn.game,'actor',{...command,recoverBallIds:[]},'later');assert.equal(declined.ok,true,declined.error);assert.equal(declined.game.state.players[0].balance,2000);assert.equal(declined.game.state.players[0].inventory.length,0);
      const poor=structuredClone(drawn.game);poor.state.players[0].balance=999;assert.equal(commands.execute(poor,'actor',{...command,recoverBallIds:['dream']},'later').ok,false);
      command.recoverBallIds=['dream'];
    }
    const result = commands.execute(drawn.game, "actor", command, "later"); assert.equal(result.ok, true, result.error);
    assert.equal(result.game.state.players[0].balance,expected==='refunded'?1000:1250);
    assert.deepEqual(tax.current(result.game.state).charges.map(c=>c.effectName),expected==='granted'?['Dream Ball']:[]);
    const pokemon = result.game.state.pokemonRecords[0];
    assert.equal(pokemon.routeEncounterMetadata.ballOutcomes[0].status, expected);
    assert.equal(pokemon.effectBuffs.length, expected === "granted" ? 1 : 0);
    assert.equal(result.game.state.players[0].inventory.length, expected === "refunded" ? 1 : 0);
    assert.equal(commands.execute(result.game, "actor", command, "later").duplicate, true);
    const repeated = commands.execute(result.game, "actor", { ...command, requestId: "again", expectedVersion: 5 }, "later");
    assert.equal(repeated.ok, true, repeated.error); assert.equal(repeated.game.state.pokemonRecords.length, 1);
    assert.match(commands.snapshotConflict(drawn.game, result.game.state), /acquisition/);
    const undo = require("../undo-commands.js").execute(JSON.parse(JSON.stringify(result.game)), "host", { command: "undo", decisionId: result.game.state.log[0].id, requestId: "undo", expectedVersion: 5 }, "later");
    assert.equal(undo.ok, true, undo.error); assert.equal(undo.game.state.pokemonRecords.length, 0);
    assert.equal(undo.game.state.players[0].inventory.length, 0);
    assert.equal(undo.game.state.players[0].balance,2000);
    assert.deepEqual(tax.current(undo.game.state).charges,[]);assert.equal(undo.game.state.players[1].balance,0);
    const replay = commands.execute(undo.game, "actor", { ...command, requestId: "reacquire", expectedVersion: 6 }, "later");
    assert.equal(replay.ok, true, replay.error); assert.equal(replay.game.state.pokemonRecords[0].acquiredSpeciesName, name); assert.equal(replay.game.state.pokemonRecords[0].name, name==='Pikachu'?'Pichu':name);
    assert.equal(replay.game.state.pokemonRecords[0].routeEncounterMetadata.ballOutcomes[0].status, expected);
  }
});


test('M9.8 Open Format grants an Apex Dream Ball to an otherwise ineligible Route Pokémon during Ability Embargo',()=>{
 let game=fixture();
 game.state.modifierInstances=['open-format','ability-embargo'].map(modifierId=>({modifierId,gymKey:'Kanto:G3',status:'active'}));
 game.state.players[0].inventory=[{id:'dream',name:'Dream Ball',type:'TOKEN'}];
 routeOf(game).residents=[{residentId:'abra',speciesId:'abra',displayName:'Abra',permanent:true,encounterWeight:1,battleTier:{id:'lc'},routeId:'route-1'}];
 let sequence=0;
 const run=body=>{
  const result=commands.execute(game,'actor',{...body,playerId:'a',requestId:'open-format-route-'+(++sequence),expectedVersion:game.version},'now');
  assert.equal(result.ok,true,result.error);game=result.game;return result.outcome;
 };
 const opened=run({command:'explore',routeNumber:1});
 run({command:'encounter-ball',opportunityId:opened.opportunityId,tokenId:'dream',kind:'ability',name:'Huge Power'});
 run({command:'draw',opportunityId:opened.opportunityId});
 run({command:'acquire',actionId:opened.actionId});
 const pokemon=game.state.pokemonRecords[0],options=()=>require('../server-team-rules').createAccess(game.state).teambuilderAbilityOptionsForPokemon(pokemon);
 assert.equal(pokemon.routeEncounterMetadata.ballOutcomes[0].status,'granted');
 assert.equal(pokemon.effectBuffs[0].abilityName,'Huge Power');
 assert.ok(!options().includes('Huge Power'));
 game.state.gym=4;
 assert.ok(options().includes('Huge Power'));
});

test('M8.4 Token Holiday preserves a successful Dream Ball until its acquisition is undone',()=>{
  let game=fixture();
  game.state.modifierInstances=[{id:'holiday',modifierId:'token-holiday',gymKey:'Kanto:G3',status:'active'}];
  game.state.players[0].inventory=[{id:'dream',name:'Dream Ball',type:'TOKEN'}];
  routeOf(game).residents=[{residentId:'pikachu',speciesId:'pikachu',displayName:'Pikachu',permanent:true,encounterWeight:1,battleTier:{id:'safari'},routeId:'route-1'}];
  let sequence=0;
  const run=body=>{
    const result=commands.execute(game,'actor',{...body,playerId:'a',requestId:'holiday-route-'+(++sequence),expectedVersion:game.version},'now');
    assert.equal(result.ok,true,result.error);game=result.game;return result.outcome;
  };
  const opened=run({command:'explore',routeNumber:1});
  run({command:'encounter-ball',opportunityId:opened.opportunityId,tokenId:'dream',kind:'ability',name:'Huge Power'});
  assert.equal(game.state.tokenHolidayUses,undefined);
  run({command:'draw',opportunityId:opened.opportunityId});
  run({command:'acquire',actionId:opened.actionId});
  assert.equal(game.state.pokemonRecords[0].effectBuffs[0].abilityName,'Huge Power');
  assert.deepEqual(game.state.players[0].inventory.map(row=>row.id),['dream']);
  const undo=require('../undo-commands').execute(JSON.parse(JSON.stringify(game)),'host',{command:'undo',decisionId:game.state.tokenHolidayUses[0].decisionId,
    requestId:'undo-holiday-ball',expectedVersion:game.version},'later');
  assert.equal(undo.ok,true,undo.error);
  game=undo.game;
  assert.equal(game.state.tokenHolidayUses.length,0);
  assert.equal(game.state.players[0].inventory.length,0);
  run({command:'acquire',actionId:opened.actionId});
  assert.deepEqual(game.state.players[0].inventory.map(row=>row.id),['dream']);
});

test('Matching Legacy retrieval preserves identity and development, applies Dream grant and restores on host undo',()=>{
 for(const pool of ['inactive','battle-box']){
 let game=fixture();game.state.players[0].inventory=[{id:'dream',name:'Dream Ball'}];let n=0;
 const run=c=>{const r=commands.execute(game,'actor',{playerId:'a',requestId:'legacy'+(++n),expectedVersion:game.version,...c},'now');assert.equal(r.ok,true,r.error);game=r.game;return r.outcome;};
 const start=run({command:'explore',routeNumber:1});run({command:'encounter-ball',opportunityId:start.opportunityId,tokenId:'dream',kind:'ability',name:'Levitate'});const drawn=run({command:'draw',opportunityId:start.opportunityId});
 const rev=routeOf(game).encounterResults.find(r=>r.resultId===drawn.resultId).revisions[0];
 const old={id:'legacy-instance',name:rev.displayName,currentSpecies:rev.displayName,trainerId:'a',status:'Active',rosterType:'Legacy',legacyPool:pool,effectBuffs:[{id:'old-development',type:'moveGrant',moveNames:['Surf']}],log:[{id:'old-log'}]};
 game.state.pokemonRecords.push(structuredClone(old));game.state.pokemonLog=[{id:'historic',pokemonId:old.id}];game.state.battleTeams={'Kanto:G1':{slots:[{pokemonRecordId:old.id}]}};
 const acquired=run({command:'acquire',actionId:start.actionId,legacyPokemonId:old.id});assert.equal(acquired.pokemonRecordId,old.id);assert.equal(game.state.pokemonRecords.length,1);const p=game.state.pokemonRecords[0];assert.equal(p.rosterType,'Active');assert.equal(p.effectBuffs[0].id,'old-development');assert.ok(p.effectBuffs.some(b=>b.abilityName==='Levitate'));assert.equal(game.state.players[0].inventory.length,0);
 const d=game.undoFoundation.decisions.find(d=>d.type==='undoRouteAcquisition');assert.ok(d);const restored=require('../undo-commands.js').execute(JSON.parse(JSON.stringify(game)),'host',{command:'undo',decisionId:d.id,requestId:'restore-legacy',expectedVersion:game.version},'later');assert.equal(restored.ok,true,restored.error);assert.deepEqual(restored.game.state.pokemonRecords[0],old);assert.equal(restored.game.state.pokemonLog.find(e=>e.id==='historic').undone,undefined);
 }
});

test("Demo host explores an unassigned Trainer out of order without controlling linked rivals", () => {
 const g=fixture();g.state.players[1].siteUserId='';
 const command={...input(),playerId:'b'};
 assert.equal(commands.execute(g,'host',command,'now').status,403);
 g.state.testingTools={freeMode:true,ignoreTurnOrder:true};
 const r=commands.execute(g,'host',command,'now');assert.equal(r.ok,true,r.error);
 assert.equal(timing.actionUsed(timing.actionGymState(r.game.state),'b',r.game.state),1);
 assert.equal(commands.execute(g,'host',input(),'now').status,403);
 assert.equal(commands.execute(g,'actor',command,'now').status,403);
 assert.equal(commands.execute(g,'',command,'now').status,401);
 g.state.testingTools={freeMode:false,ignoreTurnOrder:false};g.state.players[1].siteUserId='host';
 assert.equal(commands.execute(g,'host',command,'now').status,409);
});

test("Whole Route undo uses saved server steps and retains revealed replay",()=>{
 const undo=require('../undo-commands.js');let g=commands.execute(fixture(),'actor',input(),'now').game;
 const group=undo.view(g,'host').actionGroups.find(g=>g.label==='Routes');assert.ok(group);assert.equal(group.blockedReason,'');
 const r=undo.execute(g,'host',{command:'undo-action',decisionId:group.id,requestId:'whole-route',expectedVersion:g.version},'later');assert.equal(r.ok,true,r.error);
 assert.equal(timing.actionUsed(timing.actionGymState(r.game.state),'a',r.game.state),0);
 const replay=commands.execute(r.game,'actor',{...input(),expectedVersion:r.game.version,requestId:'route-replay'},'later');assert.equal(replay.ok,true,replay.error);
 assert.deepEqual(routeOf(replay.game).encounterResults[0].revisions[0].residentId,routeOf(g).encounterResults[0].revisions[0].residentId);
});

test('Payday Extra Encounter exemption persists across undo',()=>{const g=fixture();g.state.players[0].inventory.push({id:'extra',canonicalId:'extra-encounter-token'});require('./payday-test-helper.js').verify(g,commands,{...input(),command:'extra-encounter',tokenId:'extra'});});
test('Payday Repel exemption persists across undo',()=>{const g=fixture();g.state.players[0].inventory.push({id:'repel',name:'Repel Token'});for(let i=0;i<2;i++)routeOf(g).residents.push({...routeOf(g).residents[0],residentId:'extra-'+i});routeOf(g).residents.push({residentId:'charizard',speciesId:'charizard',displayName:'Charizard',battleTier:{id:'ou'},encounterWeight:1});require('./payday-test-helper.js').verify(g,commands,{command:'repel',playerId:'a',routeNumber:1,battleTierId:'lc',tokenId:'repel',requestId:'payday-repel',expectedVersion:1});});

for(const kind of ['dream','beast','master'])for(const grouped of [false,true])test('Payday '+kind+' Ball '+(grouped?'grouped':'individual')+' undo leaves unrelated holder untouched',()=>{
 let game=require('./payday-test-helper.js').attach(fixture());routeOf(game).publicDiscoveryResidentIds=['Pikachu'];
 game.state.players[0].inventory=[{id:kind,name:kind==='dream'?'Dream Ball':kind==='beast'?'Beast Ball':'Master Ball',...(kind==='master'?{canonicalId:'master-ball-token'}:{})}];
 let seq=0;const run=body=>{const result=commands.execute(game,'actor',{playerId:'a',requestId:'paid-ball-'+(++seq),expectedVersion:game.version,...body},'now');assert.equal(result.ok,true,result.error);game=result.game;return result.outcome;};
 const start=run({command:'explore',routeNumber:1});
 assert.equal(game.state.players[0].balance,5000);
 if(kind==='master')run({command:'master-ball',opportunityId:start.opportunityId,tokenId:kind,residentId:'Pikachu'});
 else run({command:'encounter-ball',opportunityId:start.opportunityId,tokenId:kind,kind:kind==='dream'?'ability':'move',name:kind==='dream'?'Levitate':'Flamethrower'});
 assert.equal(game.state.players[0].balance,5000);assert.equal(game.paydayPaymentReceipts?.length||0,0);
 if(grouped&&kind!=='master')run({command:'draw',opportunityId:start.opportunityId});
 const decisions=game.undoFoundation.decisions;
 const decision=grouped?decisions.find(d=>d.type==='undoRouteStart'&&d.selectionKind!=='master-ball'):decisions.at(-1);
 const undo=require('../undo-commands.js');
 const whole=grouped&&kind==='master'?require('../action-undo-groups.js').groups(game)[0]:null;
 const body={command:whole?'undo-action':'undo',decisionId:whole?.id||decision.id,requestId:'paid-ball-undo',expectedVersion:game.version};
 const result=undo.execute(JSON.parse(JSON.stringify(game)),'host',body,'later');assert.equal(result.ok,true,result.error);game=result.game;
 assert.equal(game.state.players[0].balance,5000);assert.equal(game.state.players.find(p=>p.id==='payee').balance,5000);
 assert.equal(undo.execute(game,'host',body,'later').duplicate,true);
 if(!grouped&&kind!=='master'){
  const group=game.undoFoundation.decisions.find(d=>d.type==='undoRouteStart');
  const again=undo.execute(game,'host',{command:'undo',decisionId:group.id,requestId:'paid-start-undo',expectedVersion:game.version},'later');
  assert.equal(again.ok,true,again.error);assert.equal(again.game.state.players[0].balance,5000);
 }
});

for(const kind of ['repel','master-ball'])test('B6.3 '+kind+' rejects unavailable and ambiguous exact Tokens atomically',()=>{
 for(const flags of [{reserved:true},{consumed:true},{status:'unavailable'},{quantity:0}]){
  const game=fixture();game.state.players[0].inventory=[{id:'exact',name:kind==='repel'?'Repel':'Master Ball',...flags}];
  const before=structuredClone(game),request={command:kind,playerId:'a',tokenId:'exact',requestId:'invalid',expectedVersion:game.version,...(kind==='repel'?{routeNumber:1,battleTierId:'lc'}:{opportunityId:'pending',residentId:'Pikachu'})};
  const result=commands.execute(game,'actor',request,'now');assert.equal(result.ok,false);assert.match(result.error,/unavailable/);assert.deepEqual(game,before);
 }
 const game=fixture();game.state.players[0].inventory=[{id:'duplicate',name:kind==='repel'?'Repel':'Master Ball'},{id:'duplicate',name:kind==='repel'?'Repel':'Master Ball'}];
 const before=structuredClone(game),result=commands.execute(game,'actor',{command:kind,playerId:'a',tokenId:'duplicate',requestId:'duplicate',expectedVersion:game.version,...(kind==='repel'?{routeNumber:1,battleTierId:'lc'}:{opportunityId:'pending',residentId:'Pikachu'})},'now');
 assert.equal(result.ok,false);assert.match(result.error,/unavailable/);assert.deepEqual(game,before);
});

test('B6.3 Repel changes only its owner pool for this Action Phase and retains residents',()=>{
 const game=fixture();game.state.players[0].inventory.push({id:'repel-scope',name:'Repel'});
 routeOf(game).residents=Array.from({length:9},(_,i)=>({residentId:'scope-'+i,speciesId:'pikachu',displayName:'Pikachu',battleTier:{id:'lc'},encounterWeight:1}));
 const result=commands.execute(game,'actor',{command:'repel',playerId:'a',routeNumber:1,battleTierId:'lc',tokenId:'repel-scope',requestId:'scope',expectedVersion:1},'now');assert.equal(result.ok,true,result.error);
 const routes=result.game.state.v2.routeEncounterBySeriesId.Kanto,engine=require('../versions/next-action-phase/implementation/route-encounter-engine');
 assert.equal(engine.getEligibleRouteResidents(routes,{routeNumber:1,playerId:'a'}).length,4);
 assert.equal(engine.getEligibleRouteResidents(routes,{routeNumber:1,playerId:'other'}).length,9);
 assert.equal(routeOf(result.game).residents.length,9);
 for(const context of [{gym:game.state.gym,phase:'shop'},{gym:Number(game.state.gym)+1,phase:'action'}])assert.equal(engine.getEligibleRouteResidents({...routes,encounterContext:context},{routeNumber:1,playerId:'a'}).length,9);
});

test('B6.3 legacy Repel scope recovers exact provenance and refuses missing history',()=>{
 const game=fixture();const route=routeOf(game);
 route.suppressions=[{suppressionId:'legacy-repel',status:'active',source:{kind:'repel-token'},residentIds:['Pikachu']}];
 game.state.v2.routeEffectOperationsBySeriesId={Kanto:[{operationId:'legacy-op',suppressionId:'legacy-repel',playerId:'a'}]};
 game.state.log=[{type:'route-repel',gym:2,undoData:{operationId:'legacy-op'}}];
 const normalize=require('../route-repel-context'),routes=game.state.v2.routeEncounterBySeriesId.Kanto,before=structuredClone(routes);
 assert.deepEqual(normalize(game.state,routes).routes[0].suppressions[0].context,{playerId:'a',gym:2,phase:'action'});assert.deepEqual(routes,before);
 game.state.log=[];assert.throws(()=>normalize(game.state,routes),/verified/);
});

for(const kind of ['move','ability'])test('B6.4 '+kind+' Ball validates exact available inventory before declaration',()=>{
 for(const flags of [{reserved:true},{consumed:true},{status:'unavailable'},{quantity:0}]){
  const game=fixture();game.state.players[0].inventory=[{id:'ball',name:kind==='move'?'Beast Ball':'Dream Ball',...flags}];
  const opened=commands.execute(game,'actor',input(),'now');assert.equal(opened.ok,true,opened.error);
  const before=structuredClone(opened.game),result=commands.execute(opened.game,'actor',{command:'encounter-ball',playerId:'a',opportunityId:opened.outcome.opportunityId,tokenId:'ball',kind,name:kind==='move'?'Ice Beam':'Levitate',requestId:'declare-invalid',expectedVersion:opened.game.version},'now');
  assert.equal(result.ok,false);assert.match(result.error,/unavailable/);assert.deepEqual(opened.game,before);
 }
 const game=fixture();game.state.players[0].inventory=[{id:'ball',name:kind==='move'?'Beast Ball':'Dream Ball'}];
 const opened=commands.execute(game,'actor',input(),'now');opened.game.state.players[1].inventory.push({...opened.game.state.players[0].inventory[0]});
 const before=structuredClone(opened.game),result=commands.execute(opened.game,'actor',{command:'encounter-ball',playerId:'a',opportunityId:opened.outcome.opportunityId,tokenId:'ball',kind,name:kind==='move'?'Ice Beam':'Levitate',requestId:'duplicate-ball',expectedVersion:opened.game.version},'now');
 assert.equal(result.ok,false);assert.deepEqual(opened.game,before);
});

test('Beast Ball and Dream Ball each apply their own permanent buff on acquisition and use separate Tax Collector charges',()=>{
 const g=fixture(),tax=require('../perk-tax-collector'),p=g.state.players[0];
 p.balance=1000;p.inventory=[{id:'beast',name:'Beast Ball'},{id:'dream',name:'Dream Ball'}];
 Object.assign(g.state.players[1],{balance:0,perks:['Tax Collector']});tax.open(g.state);
 tax.current(g.state).marks.push({id:'mark',playerId:'b',targetId:'a',status:'active'});
 routeOf(g).residents=[{residentId:'pikachu',speciesId:'pikachu',displayName:'Pikachu',permanent:true,encounterWeight:1,battleTier:{id:'safari'},routeId:'route-1'}];
 const opened=commands.execute(g,'actor',input(),'now');assert.ok(opened.ok,opened.error);
 let game=opened.game;
 const run=body=>{const r=commands.execute(game,'actor',{...body,playerId:'a',expectedVersion:game.version},'now');assert.ok(r.ok,r.error);game=r.game;};
 for(const [tokenId,kind,name] of [['beast','move','Ice Beam'],['dream','ability','Huge Power']]){
  run({command:'encounter-ball',opportunityId:opened.outcome.opportunityId,tokenId,kind,name,requestId:tokenId});
 }
 run({command:'draw',opportunityId:opened.outcome.opportunityId,requestId:'draw'});assert.deepEqual(tax.current(game.state).charges,[]);
 const accept={command:'acquire',actionId:opened.outcome.actionId,requestId:'acquire'};
 run(accept);game=JSON.parse(JSON.stringify(game));run({...accept,requestId:'already-acquired'});
 assert.deepEqual(tax.current(game.state).charges.map(c=>c.effectName),['Beast Ball','Dream Ball']);
 assert.equal(game.state.players[0].balance,-500);assert.equal(game.state.pokemonRecords[0].effectBuffs.length,2);
 const r=require('../undo-commands').execute(game,'host',{command:'undo',decisionId:game.state.log[0].id,requestId:'undo',expectedVersion:game.version},'later');
 assert.ok(r.ok,r.error);assert.deepEqual(tax.current(r.game.state).charges,[]);assert.equal(r.game.state.players[0].balance,1000);
});
test('B6.4 two failed Balls recover independently and reject duplicate or forged recovery choices',()=>{
 const game=fixture();routeOf(game).residents=[{residentId:'abra',speciesId:'abra',displayName:'Abra',permanent:true,encounterWeight:1,battleTier:{id:'lc'},routeId:'route-1'}];
 game.state.players[0].balance=2500;game.state.players[0].inventory=[{id:'beast',name:'Beast Ball'},{id:'dream',name:'Dream Ball'}];
 const opened=commands.execute(game,'actor',input(),'now');let next=opened.game;
 for(const [tokenId,kind,name] of [['beast','move','Shell Smash'],['dream','ability','Huge Power']]){
  const result=commands.execute(next,'actor',{command:'encounter-ball',playerId:'a',opportunityId:opened.outcome.opportunityId,tokenId,kind,name,requestId:tokenId,expectedVersion:next.version},'now');assert.equal(result.ok,true,result.error);next=result.game;
 }
 next=commands.execute(next,'actor',{command:'draw',playerId:'a',opportunityId:opened.outcome.opportunityId,requestId:'draw',expectedVersion:next.version},'now').game;
 const command={command:'acquire',actionId:opened.outcome.actionId,playerId:'a',requestId:'acquire',expectedVersion:next.version};
 for(const ids of [['beast','beast'],['forged']]){const before=structuredClone(next);assert.equal(commands.execute(next,'actor',{...command,recoverBallIds:ids},'now').ok,false);assert.deepEqual(next,before);}
 for(const ids of [[],['beast'],['dream'],['beast','dream']]){
  const result=commands.execute(next,'actor',{...command,recoverBallIds:ids},'now');assert.equal(result.ok,true,result.error);
  assert.equal(result.game.state.players[0].balance,2500-ids.length*1000);assert.equal(result.game.state.players[0].inventory.length,ids.length);
  assert.equal(result.game.state.pokemonRecords[0].effectBuffs.length,0);
 }
});

test('B7.3 host confirms saved Route result, cannot draw, respects responses and retains undo',()=>{
 let g=fixture();assert.equal(commands.execute(g,'host',input(),'now').status,403);
 const started=commands.execute(g,'actor',input(),'now');assert.equal(started.ok,true,started.error);g=JSON.parse(JSON.stringify(started.game));
 const c={command:'acquire',playerId:'a',actionId:started.outcome.actionId,requestId:'host-confirm',expectedVersion:g.version};
 assert.equal(commands.execute(g,'rival',c,'now').status,403);
 const pending=structuredClone(g);pending.state.interactionEvents=[{id:'response',status:'open',sourceType:'token',payload:{tokenId:'reroll-token'}}];assert.equal(commands.execute(pending,'host',c,'now').ok,false);
 const r=commands.execute(g,'host',c,'now');assert.equal(r.ok,true,r.error);assert.equal(r.game.state.pokemonRecords.length,1);assert.equal(commands.execute(r.game,'host',c,'now').duplicate,true);
 const d=r.game.undoFoundation.decisions.at(-1),reversed=require('../undo-commands').execute(JSON.parse(JSON.stringify(r.game)),'host',{command:'undo',decisionId:d.id,requestId:'host-undo',expectedVersion:r.game.version},'later');assert.equal(reversed.ok,true,reversed.error);assert.equal(reversed.game.state.pokemonRecords.length,0);
});
test('legacy Route Pass recovers once at exploration and preserves a saved counter through undo',()=>{
  const runtime=require('../perk-runtime');
  for (const [mirror,remaining,imported] of [['Grotto Pass',2,false],[{name:'Route Pass',usesRemaining:1},1,false],['Route Pass',2,true]]) {
    const g=fixture(), id='legacy-perk:a:grotto-pass';
    g.state.players[0].perks=[mirror];
    if(imported) g.state.perkSystem={assignments:[{id,perkId:'grotto-pass',playerId:'a',source:'legacy',status:'active'}]};
    assert.equal(runtime.routePasses(g.state,'a')[0].usesRemaining,remaining);
    const c={...input(),passId:id};
    assert.equal(commands.execute(g,'rival',c,'now').status,403);
    const result=commands.execute(g,'actor',c,'now');
    assert.equal(result.ok,true,result.error);
    const saved=JSON.parse(JSON.stringify(result.game));
    assert.equal(saved.state.perkSystem.assignments.length,1);
    assert.equal(saved.state.perkSystem.assignments[0].usesRemaining,remaining-1);
    assert.equal(runtime.routePasses(saved.state,'a').length,remaining-1);
    assert.equal(commands.execute(saved,'actor',c,'again').duplicate,true);
    const decision=saved.undoFoundation.decisions.find(d=>d.type==='undoRouteStart');
    const undo=require('../undo-commands').execute(saved,'host',{command:'undo',decisionId:decision.id,requestId:'reverse',expectedVersion:saved.version},'later');
    assert.equal(undo.ok,true,undo.error);
    assert.deepEqual(undo.game.state.players[0].perks,[mirror]);
    assert.equal(runtime.routePasses(undo.game.state,'a')[0].usesRemaining,remaining);
  }
});
test('A newly acquired matching Pokémon receives the ongoing rival Curse once and Route undo reverses the payout',()=>{
  const g=fixture();g.state.players[0].perks=['Insurance Fraud'];g.state.players[0].balance=500;
  const roll=commands.execute(g,'actor',input(),'roll');assert.ok(roll.ok,roll.error);
  const state=roll.game.state,result=routeOf(roll.game).encounterResults[0];
  state.lingeringStatuses=[{id:'curse',sourceEffectId:'activation',actorPlayerId:'b',isCurse:true,type:'curse-toxic-orb',status:'active',
    series:'Kanto',gym:2,durationGyms:2,targetPokemonName:result.revisions[0].displayName,applicationScope:'globalSpecies',affectedRosterInstanceIds:['earlier']}];
  const body={command:'acquire',playerId:'a',requestId:'collect',actionId:roll.outcome.actionId,expectedVersion:roll.game.version};
  const acquired=commands.execute(roll.game,'actor',body,'later');assert.ok(acquired.ok,acquired.error);
  const saved=JSON.parse(JSON.stringify(acquired.game));assert.equal(saved.state.players[0].balance,3500);
  assert.equal(saved.state.moneyLedger[0].sourceEffectId,'activation');
  assert.equal(commands.execute(saved,'actor',body,'retry').duplicate,true);
  const d=saved.undoFoundation.decisions.find(d=>d.type==='undoRouteAcquisition');
  const reversed=require('../undo-commands').execute(saved,'host',{command:'undo',decisionId:d.id,requestId:'undo-collection',expectedVersion:saved.version},'later');
  assert.ok(reversed.ok,reversed.error);assert.equal(reversed.game.state.players[0].balance,500);
  assert.ok(!reversed.game.state.moneyLedger.some(r=>r.sourceType==='insurance-fraud'));
});

for(const keep of ['original','reroll'])test('Family Visit · Lucky Break keeps the '+keep+' in one of three slots and rolls back with its Route',()=>{
  const g=fixture(),s=g.state,family=require('../class-family-visit'),lucky=require('../perk-lucky-break');
  Object.assign(s.players[0],{trainerClass:'Winstrate Family',trainerClassInstanceId:'family',perks:['Lucky Break','Old Friends']});
  s.classStateByPlayerId={a:{className:'Winstrate Family',instanceId:'family'}};
  s.pokemonRecords=['Abra','Ditto','Pikachu','Zubat','Eevee'].map(name=>({id:name,name,trainerId:'a',rosterType:'Legacy',legacyPool:'battle-box',status:'Active'}));
  const first=commands.execute(g,'actor',{...input(),familyVisit:true},'now');assert.ok(first.ok,first.error);
  const view=game=>family.view(game,'a'),offer=view(first.game),opportunityId=offer.opportunityId;
  assert.equal(offer.options.length,3);assert.ok(offer.canCompare);
  const pick=offer.options[1].id;
  const submit=(game,action,pokemonId=pick,extra={},user='actor')=>commands.execute(game,user,{
    command:'family-visit-'+action,playerId:'a',opportunityId,pokemonId,requestId:action+game.version,expectedVersion:game.version,...extra
  },'now');
  const step=(game,action,pokemonId)=>{
    const result=submit(game,action,pokemonId);assert.ok(result.ok,result.error);
    const saved=JSON.parse(JSON.stringify(result.game));
    assert.ok(submit(saved,action,pokemonId,{expectedVersion:game.version,requestId:action+game.version}).duplicate);
    return saved;
  };
  assert.equal(submit(first.game,'lucky-break',pick,{},'rival').status,403);
  assert.equal(submit(first.game,'lucky-break',pick,{rerollId:'Abra'}).status,400);
  assert.equal(submit(first.game,'lucky-break',pick,{expectedVersion:1}).status,409);
  const compared=step(first.game,'lucky-break'),spare=view(compared).comparison.reroll;
  assert.ok(!offer.options.some(o=>o.id===spare.id));
  assert.equal(require('../private-gameplay-delivery').project(compared,'rival').familyVisitOptions.length,0);
  assert.equal(lucky.availableForPlayer(compared.state,'a'),false);
  assert.equal(submit(compared,'choose').status,409);
  assert.equal(submit(compared,'lucky-keep-reroll',offer.options[2].id).status,409);
  assert.equal(submit(compared,'lucky-break').status,409);
  const kept=step(compared,'lucky-keep-'+keep),winner=keep==='original'?offer.options[1]:spare;
  assert.deepEqual(view(kept).options,[offer.options[0],winner,offer.options[2]]);
  assert.equal(submit(kept,'choose',keep==='original'?spare.id:pick).status,409);
  const acquired=step(kept,'choose',winner.id);
  assert.equal(acquired.state.pokemonRecords.find(p=>p.id===winner.id).rosterType,'Active');
  assert.deepEqual(acquired.state.players[0].inventory,[]);
  assert.equal(timing.actionUsed(timing.actionGymState(acquired.state),'a',acquired.state),1);
  const root=first.game.undoFoundation.decisions.find(d=>d.type==='undoRouteStart');
  const undo=(game,command)=>require('../undo-commands').execute(game,'host',{command,decisionId:root.id,requestId:'reverse',expectedVersion:game.version},'later');
  assert.equal(undo(compared,'undo').status,409);
  const restored=undo(acquired,'undo-action');assert.ok(restored.ok,restored.error);
  assert.ok(lucky.availableForPlayer(restored.game.state,'a'));
  const again=commands.execute(restored.game,'actor',{...input(),requestId:'again',expectedVersion:restored.game.version,familyVisit:true},'later');
  assert.ok(again.ok,again.error);
  assert.deepEqual(view(again.game).options,offer.options);
  const replay=submit(again.game,'lucky-break',offer.options[2].id,{opportunityId:view(again.game).opportunityId});
  assert.ok(replay.ok,replay.error);
  assert.deepEqual(view(replay.game).comparison.reroll,spare);
});

for(const protectedByHaven of [false,true])test('Family Visit roster entry respects ongoing Curse protection and reverses Insurance Fraud: '+protectedByHaven,()=>{
  const g=fixture(),s=g.state,p=s.players[0];
  Object.assign(p,{trainerClass:'Winstrate Family',trainerClassInstanceId:'family',balance:500,perks:['Insurance Fraud']});
  s.classStateByPlayerId={a:{className:'Winstrate Family',instanceId:'family'}};
  s.pokemonRecords=[{id:'box',name:'Abra',trainerId:'a',rosterType:'Legacy',legacyPool:'battle-box',status:'Active'}];
  s.lingeringStatuses=[{id:'curse',sourceEffectId:'activation',actorPlayerId:'b',isCurse:true,type:'curse-toxic-orb',status:'active',
    series:'Kanto',gym:2,durationGyms:2,targetPokemonName:'Abra',applicationScope:'globalSpecies',affectedRosterInstanceIds:['earlier']}];
  if(protectedByHaven)s.lingeringStatuses.push({id:'haven',type:'victory-road-safe-haven',status:'active',targetPokemonId:'box',series:'Kanto',gym:2});
  const opened=commands.execute(g,'actor',{...input(),familyVisit:true},'now');assert.ok(opened.ok,opened.error);
  const gained=commands.execute(opened.game,'actor',{command:'family-visit-choose',playerId:'a',pokemonId:'box',opportunityId:opened.outcome.opportunityId,requestId:'retrieve',expectedVersion:opened.game.version},'later');
  assert.ok(gained.ok,gained.error);assert.equal(gained.game.state.players[0].balance,protectedByHaven?500:3500);
  assert.equal(!!gained.game.state.pokemonRecords[0].appliedRosterCurseIds?.includes('curse'),!protectedByHaven);
  const d=gained.game.undoFoundation.decisions.at(-1),undo=require('../undo-commands').execute(gained.game,'host',{command:'undo',requestId:'undo',expectedVersion:gained.game.version,decisionId:d.id},'later');
  assert.ok(undo.ok,undo.error);assert.equal(undo.game.state.players[0].balance,500);assert.deepEqual(undo.game.state.pokemonRecords[0],s.pokemonRecords[0]);
});

test('Collector Wheel and Encounter Pro wait for each Web Harvest decision, including the final wheel miss',t=>{
  const wheel=require('../class-collector-wheel'),rolls=[54,54,55,55];
  t.mock.method(wheel,'roll',()=>rolls.shift());
  let g=fixture(),seq=0;
  Object.assign(g.state.players[0],{trainerClass:'Collector',trainerClassInstanceId:'c',balance:10000});
  g.state.classStateByPlayerId={a:{className:'Collector',instanceId:'c'}};
  g.state.perkSystem={assignments:[
    {id:'a-web',playerId:'a',perkId:'master-class',masterClassAbilityId:'bug-catcher.web-harvest',status:'active'},
    {id:'a-pro',playerId:'a',perkId:'encounter-pro',status:'active'}
  ]};
  routeOf(g).residents=['Caterpie','Wurmple','Grubbin','Blipbug','Scatterbug'].map(name=>({
    ...routeOf(g).residents[0],residentId:name,speciesId:name.toLowerCase(),displayName:name,types:['Bug']
  }));
  const attempt=(command,extra)=>commands.execute(g,'actor',{playerId:'a',command,...extra,requestId:'step'+(++seq),expectedVersion:g.version},'now');
  function run(command,extra){
    const r=attempt(command,extra);
    g=saved(r);
    return r.outcome;
  }
  const root=run('explore',{routeNumber:1,useEncounterPro:true});
  const child=g.state.v2.actionPhaseBySeriesId.Kanto.actions.find(a=>a.routePassParentId===root.actionId);
  assert.ok(child);
  let actionId=root.actionId;
  for(let i=0;i<4;i++){
    const resultId=routeOf(g).encounterResults.at(-1).resultId;
    const catchResult=run('acquire',{actionId});
    assert.equal(catchResult.nextOpportunityId,undefined);
    const next=i<2?wheel.pending(g.state,root.actionId):i===2?child:null;
    if(next)assert.match(attempt('draw',{opportunityId:next.opportunityId}).error,/Web Harvest/);
    const resumed=run('skip-web-harvest',{resultId});
    assert.equal(resumed.nextActionId,next?.actionId);
    assert.equal(resumed.nextOpportunityId,next?.opportunityId);
    if(next)actionId=run('draw',{opportunityId:next.opportunityId}).actionId;
  }
  assert.equal(g.state.pokemonRecords.length,4);
  assert.equal(rolls.length,0);
});

test('Collector Wheel chains full draws, retains hit and miss on correction and whole visit replay',t=>{
  const wheel=require('../class-collector-wheel'),rolls=[54,0,55];
  t.mock.method(wheel,'roll',()=>{assert.ok(rolls.length);return rolls.shift();});
  let g=fixture(),i=0;
  Object.assign(g.state.players[0],{trainerClass:'Collector',trainerClassInstanceId:'c',perks:['Lucky Break']});
  g.state.classStateByPlayerId={a:{className:'Collector',instanceId:'c'}};
  function run(command,extra){
    const cmd={playerId:'a',command,...extra,requestId:'wheel'+(++i),expectedVersion:g.version};
    assert.equal(commands.execute(g,'rival',cmd,'now').ok,false);
    assert.equal(commands.execute(g,'actor',{...cmd,expectedVersion:0},'now').status,409);
    const r=commands.execute(g,'actor',cmd,'now');
    g=saved(r);
    assert.ok(commands.execute(g,'actor',cmd,'now').duplicate);
    return r.outcome;
  }
  function chain(){
    let {actionId}=run('explore',{routeNumber:1});
    for(const expected of ['hit','hit','miss']){
      const result=routeOf(g).encounterResults.at(-1);
      const compare=()=>require('../route-roll-commands').execute(g,'actor',{
        command:'lucky-break',actionId,residentId:result.revisions.at(-1).residentId,
        playerId:'a',requestId:'compare-'+actionId,expectedVersion:g.version
      },'now');
      // A hit grants an ordinary encounter. The mandatory hit/miss roll itself is final.
      if(g.state.pokemonRecords.length===1){
        const bonus=compare();assert.ok(bonus.ok,bonus.error);
        assert.equal(require('../perk-lucky-break').availableForPlayer(bonus.game.state,'a'),false);
      }
      const acquired=run('acquire',{actionId});
      assert.equal(compare().status,409);
      assert.ok(require('../perk-lucky-break').availableForPlayer(g.state,'a'));
      assert.equal(acquired.collectorWheel,expected);
      const turn=timing.actionDecisionContext(g.state);
      if(expected==='miss'){
        assert.equal(turn.operation,null);
        assert.equal(turn.currentPlayerId,'b');
        break;
      }
      assert.equal(turn.currentPlayerId,'a');
      assert.equal(turn.operation.id,acquired.nextActionId);
      assert.equal(timing.actionUsed(turn.gymState,'a',g.state),1);
      assert.equal(timing.reserveDestination(g.state,{playerId:'b',locationId:'ranger-base',actionNumber:1,requestId:'early'}).ok,false);
      assert.match(require('../action-operation-readiness').phaseTransitionBlockReason(g.state,{...g.state,currentPhase:'battle',phaseState:{}},{enforceRemaining:false}),/current Action/);
      assert.equal(g.state.v2.actionPhaseBySeriesId.Kanto.actions.length,1);
      const forged=structuredClone(g.state);
      forged.v2.routeEffectOperationsBySeriesId.Kanto.at(-1).wheel.depth++;
      assert.ok(commands.snapshotConflict(g,forged));
      actionId=run('draw',{opportunityId:acquired.nextOpportunityId}).actionId;
    }
    assert.equal(g.state.pokemonRecords.length,3);
    assert.equal(g.state.rosterAcquisitions.length,3);
    return g.state.pokemonRecords.map(p=>p.name);
  }
  const names=chain();
  g=correct(g);
  assert.equal(timing.actionDecisionContext(g.state).currentPlayerId,'a');
  assert.equal(run('acquire',{actionId:g.state.v2.routeEffectOperationsBySeriesId.Kanto.at(-1).actionId}).collectorWheel,'miss');
  const grouped=require('../action-undo-groups');
  assert.equal(grouped.groups(g).length,1);
  g=saved(grouped.simulate(g,grouped.groups(g)[0],require('../undo-commands').execute,'later'));
  assert.equal(g.state.pokemonRecords.length,0);
  assert.equal(routeOf(g).pendingEncounterOpportunities.length,0);
  assert.equal(timing.actionDecisionContext(g.state).operation,null);
  assert.deepEqual(chain(),names);
});

test('Collector Wheel restarts after a miss for Festival and a purchased Extra Encounter',t=>{
  const rolls=[55,54,99,0,55];
  t.mock.method(require('../class-collector-wheel'),'roll',()=>rolls.shift());
  let g=rangerGame(false);
  Object.assign(g.state.players[0],{trainerClass:'Collector',trainerClassInstanceId:'c',balance:10000});
  g.state.classStateByPlayerId={a:{className:'Collector',instanceId:'c'}};
  g.state.modifierInstances=[{id:'festival',gymKey:'Kanto:G3',modifierId:'route-festival',status:'active',parameters:{routeNumber:1}}];
  function run(command,extra){
    const r=commands.execute(g,'actor',{command,playerId:'a',...extra,expectedVersion:g.version,requestId:'step'+g.version},'now');
    g=saved(r);return r.outcome;
  }
  const acquire=o=>run('acquire',{actionId:o.actionId});
  const draw=o=>run('draw',{opportunityId:o.nextOpportunityId});
  const first=acquire(run('explore',{routeNumber:1}));
  assert.equal(first.collectorWheel,'miss');
  const festival=acquire(draw(first));
  assert.equal(festival.collectorWheel,'hit');
  assert.equal(acquire(draw(festival)).collectorWheel,'miss');
  const {tokenId}=run('purchase-extra',{});
  const extra=acquire(run('extra-encounter',{routeNumber:1,tokenId}));
  assert.equal(extra.collectorWheel,'hit');
  assert.equal(acquire(draw(extra)).collectorWheel,'miss');
  assert.equal(rolls.length,0);
  assert.equal(g.state.v2.actionPhaseBySeriesId.Kanto.actions.length,2);
  const groups=require('../action-undo-groups');
  const extraGroup=groups.groups(g).at(-1);
  g=saved(groups.simulate(g,extraGroup,require('../undo-commands').execute,'later'));
  assert.equal(g.state.pokemonRecords.length,3);
  assert.ok(g.state.players[0].inventory.some(t=>t.id===tokenId));
});
test('Collector Wheel respects suppression and closes an exhausted bonus without another spin',t=>{
  const roll=t.mock.method(require('../class-collector-wheel'),'roll',()=>1);
  for(const frozen of [true,false]){
    let g=fixture();
    routeOf(g).residents.length=1;
    Object.assign(g.state.players[0],{trainerClass:'Collector',trainerClassInstanceId:'c'});
    g.state.classStateByPlayerId={a:{className:'Collector',instanceId:'c',frozenAbilities:frozen?[{abilityId:'collector.collector-wheel',instanceId:'c'}]:[]}};
    const start=commands.execute(g,'actor',input(),'now');
    g=saved(start);
    const r=commands.execute(g,'actor',{command:'acquire',playerId:'a',actionId:start.outcome.actionId,requestId:'get',expectedVersion:g.version},'now');
    g=saved(r);
    if(frozen){assert.equal(r.outcome.collectorWheel,undefined);continue;}
    routeOf(g).residents[0].encounterWeight=0;
    g=saved(commands.execute(g,'actor',{command:'draw',playerId:'a',opportunityId:r.outcome.nextOpportunityId,requestId:'empty',expectedVersion:g.version},'now'));
    assert.equal(routeOf(g).encounterResults.at(-1).status,'lost');
  }
  assert.equal(roll.mock.callCount(),1);
});

test('Collector Wheel lets Type Collector reroll a bonus encounter without rerolling its spin',t=>{
  const spins=t.mock.method(require('../class-collector-wheel'),'roll',()=>54);
  const g=fixture();
  Object.assign(g.state.players[0],{trainerClass:'Collector',trainerClassInstanceId:'c'});
  g.state.classStateByPlayerId={a:{className:'Collector',instanceId:'c'}};
  routeOf(g).residents=['Gyarados','Mantine','Wingull','Tentacool'].map(name=>({...routeOf(g).residents[0],residentId:name,displayName:name,speciesId:name.toLowerCase()}));
  function run(game,command,extra){
    const r=commands.execute(game,'actor',{command,playerId:'a',requestId:'step'+game.version,expectedVersion:game.version,...extra},'now');
    return [saved(r),r.outcome];
  }
  const [started,visit]=run(g,'explore',{routeNumber:1});
  const [won,bonus]=run(started,'acquire',{actionId:visit.actionId});
  assert.equal(require('../class-collector').offers(won,'a').length,0);
  assert.match(commands.snapshotConflict(won,{...won.state,gym:4}),/Collector Wheel/);
  const [drawn]=run(won,'draw',{opportunityId:bonus.nextOpportunityId});
  const [o]=require('../class-collector').offers(drawn,'a');
  assert.equal(o.actionId,bonus.nextActionId);
  const changed=saved(roll.execute(drawn,'actor',{command:'type-collector',playerId:'a',actionId:o.actionId,expertKey:o.key,requestId:'reroll',expectedVersion:drawn.version},'now'));
  assert.equal(routeOf(changed).encounterResults.at(-1).currentRevision,2);
  const restored=correct(changed);
  assert.equal(require('../class-collector').offers(restored,'a')[0].actionId,o.actionId);
  assert.deepEqual(restored.collectorWheelReplay,won.collectorWheelReplay);
  assert.equal(spins.mock.callCount(),1);
});

test('Collector Wheel resolves before queued Encounter Pro and preserves Master Ball through whole Action undo',t=>{
  const rolls=[54,55,99];
  t.mock.method(require('../class-collector-wheel'),'roll',()=>rolls.shift());
  let g=fixture(),i=0;
  Object.assign(g.state.players[0],{trainerClass:'Collector',trainerClassInstanceId:'c',perks:['Encounter Pro'],inventory:[{id:'master',name:'Master Ball'}]});
  g.state.classStateByPlayerId={a:{className:'Collector',instanceId:'c'}};
  routeOf(g).publicDiscoveryResidentIds=['Pikachu'];
  function run(command,extra){
    const r=commands.execute(g,'actor',{command,playerId:'a',requestId:'step'+(++i),expectedVersion:g.version,...extra},'now');
    g=saved(r);return r.outcome;
  }
  const start=run('explore',{routeNumber:1,useEncounterPro:true});
  const ball=run('master-ball',{opportunityId:start.opportunityId,tokenId:'master',residentId:'Pikachu'});
  const won=run('acquire',{actionId:ball.actionId});
  const pro=routeOf(g).pendingEncounterOpportunities.find(o=>o.kind==='encounter-pro');
  assert.notEqual(won.nextOpportunityId,pro.opportunityId);
  assert.match(commands.execute(g,'actor',{command:'draw',opportunityId:pro.opportunityId,playerId:'a',requestId:'early',expectedVersion:g.version},'now').error,/Collector Wheel/);
  const drawn=run('draw',{opportunityId:won.nextOpportunityId});
  const missed=run('acquire',{actionId:drawn.actionId});
  assert.equal(missed.nextOpportunityId,pro.opportunityId);
  run('acquire',{actionId:run('draw',{opportunityId:pro.opportunityId}).actionId});
  const groups=require('../action-undo-groups');
  g=saved(groups.simulate(g,groups.groups(g)[0],require('../undo-commands').execute,'later'));
  assert.equal(g.state.players[0].inventory[0].id,'master');
  assert.equal(g.state.pokemonRecords.length,0);
});

test('Wild Hunch pays a watching Trainer on the actual Route draw and follows undo',()=>{
  const board=require('../bulletin-automation'),settle=require('../bulletin-settlement').settle;
  const game=fixture(),[title,description]=board.pool.master.find(([name])=>name==='Wild Hunch');
  for(const resident of routeOf(game).residents)resident.types=['Normal','Ghost'];
  for(const player of game.state.players)player.balance=1000;
  game.state.moneyLedger=[];
  game.state.bulletinBoardSessions=[{id:'hunch',playerId:'b',series:'Kanto',gym:3,status:'active',confirmed:true,
    quests:[{id:'q',title,description,difficulty:'master',reward:5000,status:'active',paid:false}]}];
  const pick=require('../bulletin-commands').execute(game,'rival',{command:'predict',playerId:'b',questId:'q',values:['Ghost'],requestId:'pick',expectedVersion:game.version},'now');
  assert.ok(pick.ok,pick.error);
  const draw=commands.execute(pick.game,'actor',{...input(),expectedVersion:pick.game.version},'now');
  assert.ok(draw.ok,draw.error);
  settle(draw.game,'now',pick.game);
  assert.equal(draw.game.state.players[1].balance,6000);
  const d=draw.game.undoFoundation.decisions.at(-1);
  const reversed=require('../undo-commands').execute(JSON.parse(JSON.stringify(draw.game)),'host',{command:'undo',decisionId:d.id,requestId:'back',expectedVersion:draw.game.version},'later');
  assert.ok(reversed.ok,reversed.error);
  settle(reversed.game,'later',draw.game);
  assert.equal(reversed.game.state.players[1].balance,1000);
  assert.equal(reversed.game.state.bulletinBoardSessions[0].quests[0].watch.choice,'Ghost');
  assert.equal(reversed.game.state.moneyLedger.length,0);
});

test('Franchise Owner keeps one payment when a paid Route encounter retrieves a matching Legacy copy',()=>{
  let g=fixture();
  g.state.players[1].balance=1000;
  g.state.perkSystem={assignments:[{id:'franchise',playerId:'b',perkId:'franchise-owner',franchiseLocationId:'routes',status:'active'}]};
  g.state.pokemonRecords=routeOf(g).residents.map(r=>({id:'old-'+r.residentId,trainerId:'a',
    name:r.displayName,currentSpecies:r.displayName,status:'Active',rosterType:'Legacy',effectBuffs:[]}));
  const start=commands.execute(g,'actor',input(),'now');
  assert.ok(start.ok,start.error);
  g=start.game;
  assert.equal(g.state.players[1].balance,1500);
  const legacyPokemonId='old-'+routeOf(g).encounterResults[0].revisions[0].residentId;
  const result=commands.execute(g,'actor',{command:'acquire',playerId:'a',actionId:start.outcome.actionId,
    legacyPokemonId,requestId:'retrieve',expectedVersion:g.version},'later');
  assert.ok(result.ok,result.error);
  g=JSON.parse(JSON.stringify(result.game));
  assert.equal(g.state.pokemonRecords.find(p=>p.id===legacyPokemonId).rosterType,'Active');
  assert.equal(g.state.players[1].balance,1500);
  const group=require('../action-undo-groups').groups(g)[0];
  const back=require('../undo-commands').execute(g,'host',{command:'undo-action',decisionId:group.id,
    requestId:'undo-route',expectedVersion:g.version},'later');
  assert.ok(back.ok,back.error);
  assert.equal(back.game.state.players[1].balance,1000);
  assert.equal(back.game.state.pokemonRecords.find(p=>p.id===legacyPokemonId).rosterType,'Legacy');
});
test('Franchise Owner pays once on Route exploration, never per bonus encounter, and reverses with the visit',()=>{
  const g=fixture();
  g.state.players[1].balance=1000;
  g.state.perkSystem={assignments:[{id:'shop',playerId:'b',perkId:'franchise-owner',franchiseLocationId:'routes',status:'active'}]};
  g.state.temporaryActionGrants=[{id:'pass',playerId:'a',type:'route-pass',seriesId:'Kanto',startsAtGym:3,expiresAfterGym:5,status:'active'}];
  const run=commands.execute(g,'actor',input(),'now');
  assert.ok(run.ok,run.error);
  const saved=JSON.parse(JSON.stringify(run.game));
  assert.equal(saved.state.v2.actionPhaseBySeriesId.Kanto.actions.length,2);
  assert.equal(saved.state.players[1].balance,1500);
  assert.ok(commands.execute(saved,'actor',input(),'later').duplicate);
  const d=saved.undoFoundation.decisions.find(d=>d.type==='undoRouteStart');
  const result=require('../undo-commands').execute(saved,'host',{command:'undo',decisionId:d.id,requestId:'reverse',expectedVersion:saved.version},'later');
  assert.ok(result.ok,result.error);
  assert.equal(result.game.state.players[1].balance,1000);
  assert.equal(result.game.state.moneyLedger?.length||0,0);
});

function dreamVisit({owner=true,inventory=[],balance=3000,tax=false}={}){
  let game=fixture();
  const perkId='beast-in-a-dream';
  const player=game.state.players[0];
  Object.assign(player,{balance,inventory,perks:owner?['Beast In A Dream']:[]});
  if(tax){
    const collector=require('../perk-tax-collector');
    Object.assign(game.state.players[1],{balance:0,perks:['Tax Collector']});collector.open(game.state);
    collector.current(game.state).marks.push({id:'mark',playerId:'b',targetId:'a',status:'active'});
  }
  routeOf(game).residents=routeOf(game).residents.filter(r=>r.name==='Abra'||r.residentId==='Abra');
  const request=body=>({playerId:'a',expectedVersion:game.version,requestId:'dream-'+game.version,...body});
  const run=body=>{
    const cmd=request(body),r=commands.execute(game,'actor',cmd,'2026-12-27T12:00:00Z');
    assert.ok(r.ok,r.error);game=JSON.parse(JSON.stringify(r.game));
    assert.ok(commands.execute(game,'actor',cmd,'retry').duplicate);
    return r.outcome;
  };
  const {opportunityId,actionId}=run({command:'explore',routeNumber:1});
  return {get game(){return game;},run,request,actionId,opportunityId,
    declare:{command:'encounter-ball',perkId,opportunityId,kind:'ability',name:'Huge Power'},
    acquire:{command:'acquire',actionId},draw:{command:'draw',opportunityId},
    available:()=>Boolean(require('../perk-runtime').beastInADream(game.state,'a')),
    attempt:(body,user='actor')=>commands.execute(game,user,request(body),'now'),
    undo(id){
      const r=require('../undo-commands').execute(game,'host',{command:'undo',decisionId:id,expectedVersion:game.version,requestId:'back-'+game.version},'undo');
      assert.ok(r.ok,r.error);game=JSON.parse(JSON.stringify(r.game));
    }};
}
for(const [kind,name] of [['move','Surf'],['ability','Levitate']])test('Beast In A Dream · '+kind+' declaration, tax, separate inventory and correction',()=>{
  const other=kind==='move'?{kind:'ability',name:'Intimidate'}:{kind:'move',name:'Ice Beam'};
  const ball={id:'other',name:kind==='move'?'Dream Ball':'Beast Ball'};
  const visit=dreamVisit({inventory:[ball],tax:true}),cmd={...visit.declare,kind,name};
  assert.ok(visit.available());
  assert.equal(visit.attempt(cmd,'rival').ok,false);
  for(const changes of [{tokenId:'other'},{perkId:'dreamer'},{kind:'ability',name:'Wonder Guard'},{expectedVersion:1}]){
    assert.equal(visit.attempt({...cmd,...changes}).ok,false);
  }
  const before=visit.game;
  visit.run(cmd);
  assert.match(commands.snapshotConflict(visit.game,before.state),/Ball|rewound/);
  assert.equal(visit.available(),false);
  assert.equal(visit.attempt({...cmd,...other}).ok,false);
  assert.deepEqual(visit.game.state.players[0].inventory,[ball]);
  const decision=visit.game.undoFoundation.decisions.at(-1);
  assert.equal(decision.type,'undoEncounterBall');
  visit.undo(decision.id);
  assert.ok(visit.available());
  visit.run(cmd);
  visit.run({command:'encounter-ball',opportunityId:visit.opportunityId,...other,tokenId:'other'});
  visit.run(visit.draw);
  assert.equal(visit.attempt(cmd).ok,false);
  visit.run(visit.acquire);
  const s=visit.game.state;
  assert.equal(s.pokemonRecords.length,1);
  const grants=s.pokemonRecords[0].effectBuffs;
  assert.deepEqual(grants.map(e=>e.sourceType),['perk','token']);
  assert.equal(grants[0].duration,'permanent');
  assert.equal(grants[0].abilityName||grants[0].moveNames[0],name);
  assert.equal(s.players[0].inventory.length,0);
  assert.equal(s.players[0].balance,1500);
  assert.equal(require('../perk-tax-collector').current(s).charges.length,2);
  assert.equal(visit.available(),false);
  const group=require('../action-undo-groups').groups(visit.game)[0];
  const back=require('../undo-commands').execute(visit.game,'host',{command:'undo-action',decisionId:group.id,expectedVersion:visit.game.version,requestId:'all'},'later');
  assert.ok(back.ok,back.error);
  assert.deepEqual(back.game.state.players[0].inventory,[ball]);
  assert.equal(back.game.state.players[0].balance,3000);
  assert.ok(require('../perk-runtime').beastInADream(back.game.state,'a'));
});
test('Beast In A Dream · failed Apex and paid recovery return only the use. Undo restores spend.',()=>{
  const visit=dreamVisit({inventory:[{id:'beast',name:'Beast Ball'}]});
  visit.run(visit.declare);
  visit.run({command:'encounter-ball',opportunityId:visit.opportunityId,tokenId:'beast',kind:'move',name:'Shell Smash'});
  visit.run(visit.draw);
  const preview=visit.attempt(visit.acquire).ballRecovery;
  assert.deepEqual(preview.options.map(o=>[o.name,o.cost]),[['Beast In A Dream',1000],['Beast Ball',1000]]);
  const recovery=preview.options[0].id;
  for(const recoverBallIds of [[recovery,recovery],['forged']])assert.equal(visit.attempt({...visit.acquire,recoverBallIds}).ok,false);
  visit.run({...visit.acquire,recoverBallIds:[recovery]});
  assert.equal(visit.game.state.players[0].balance,2000);
  assert.ok(visit.available());
  assert.deepEqual(visit.game.state.players[0].inventory,[]);
  assert.equal(visit.game.state.pokemonRecords[0].effectBuffs.length,0);
  visit.undo(visit.game.state.log.find(e=>e.undoData?.actionType==='undoRouteAcquisition').id);
  assert.equal(visit.game.state.players[0].balance,3000);
  assert.equal(visit.available(),false);
  visit.run({...visit.acquire,recoverBallIds:['beast']});
  assert.equal(visit.available(),false);
  assert.deepEqual(visit.game.state.players[0].inventory,[{id:'beast',name:'Beast Ball'}]);
});
test('Beast In A Dream · owner, suppression, failed payment, decline and Gym reset',()=>{
  const missing=dreamVisit({owner:false});
  assert.equal(missing.attempt(missing.declare).ok,false);
  const visit=dreamVisit({balance:999});
  visit.game.state.lingeringStatuses=[{id:'wave',type:'cold-wave-suppression',status:'active',series:'Kanto',gym:3,
    targetPlayerId:'a',payload:{suppressedSystem:'perks'}}];
  assert.equal(visit.attempt(visit.declare).ok,false);
  visit.game.state.lingeringStatuses=[];
  visit.run(visit.declare);visit.run(visit.draw);
  const id=visit.attempt(visit.acquire).ballRecovery.options[0].id;
  assert.equal(visit.attempt({...visit.acquire,recoverBallIds:[id]}).ok,false);
  assert.equal(visit.game.state.players[0].balance,999);
  visit.run({...visit.acquire,recoverBallIds:[]});
  assert.equal(visit.available(),false);
  visit.game.state.gym++;
  assert.equal(visit.available(),true);
});
test('Beast In A Dream · paid use can fund Extra Encounter and protects the earlier recovery from undo',()=>{
  const visit=dreamVisit({inventory:[{id:'extra',canonicalId:'extra-encounter-token'}]});
  const first=visit.run(visit.declare);
  visit.run(visit.draw);
  visit.run({...visit.acquire,recoverBallIds:[first.declarationId]});
  const decisionId=visit.game.state.log.find(e=>e.undoData?.actionType==='undoRouteAcquisition').id;
  const extra=visit.run({command:'extra-encounter',routeNumber:1,tokenId:'extra'});
  const second={...visit.declare,opportunityId:extra.opportunityId,name:'Levitate'};
  visit.run(second);
  assert.equal(visit.available(),false);
  const blocked=require('../undo-commands').execute(visit.game,'host',{command:'undo',decisionId,requestId:'blocked',expectedVersion:visit.game.version},'later');
  assert.equal(blocked.ok,false);
  assert.match(blocked.error,/later Beast In A Dream/);
  visit.undo(visit.game.state.log.find(e=>e.undoData?.actionType==='undoEncounterBall').id);
  assert.ok(visit.available());
  visit.run(second);
  visit.run({command:'draw',opportunityId:extra.opportunityId});
  const caught=visit.run({command:'acquire',actionId:extra.actionId});
  assert.equal(visit.game.state.players[0].balance,2000);
  assert.equal(visit.game.state.pokemonRecords.find(p=>p.id===caught.pokemonRecordId).effectBuffs[0].abilityName,'Levitate');
  assert.equal(visit.available(),false);
});
test('Beast In A Dream · Infestation ends the encounter without a grant or Apex recovery',t=>{
  const visit=dreamVisit();
  visit.run(visit.declare);
  const hazard=require('../infestation-runtime'),status=hazard.establish(visit.game.state,{actorPlayerId:'b',targetPlayerId:'a',sourceEffectId:'source'},'now');
  t.mock.method(hazard,'draw',()=>({kind:'infestation',id:status.id,category:'item'}));
  visit.run(visit.draw);
  assert.equal(routeOf(visit.game).encounterResults.at(-1).status,'lost');
  assert.equal(visit.available(),false);
  assert.equal(visit.attempt(visit.acquire).ok,false);
  assert.equal(visit.game.state.players[0].balance,3000);
  assert.deepEqual(visit.game.state.pokemonRecords,[]);
});
test('Beast In A Dream · declining recovery in debt still allows the catch',()=>{
  const visit=dreamVisit({balance:-200});
  visit.run(visit.declare);
  visit.run(visit.draw);
  visit.run({...visit.acquire,recoverBallIds:[]});
  assert.equal(visit.game.state.players[0].balance,-200);
  assert.equal(visit.game.state.pokemonRecords.length,1);
  assert.equal(visit.available(),false);
});
test('Beast In A Dream · a duplicate reroll preserves the exact choice without spending Token Holiday',()=>{
  const visit=dreamVisit();
  const state=visit.game.state;
  state.pokemonRecords.push({id:'owned',trainerId:'a',name:'Abra',status:'Active'});
  state.modifierInstances=[{modifierId:'token-holiday',gymKey:'Kanto:G3',status:'active'}];
  const choice=visit.run({...visit.declare,kind:'move',name:'Ice Beam'});
  visit.run(visit.draw);
  const cmd=visit.request({command:'duplicate-reroll',actionId:visit.actionId,tokenId:''});
  const reroll=require('../route-roll-commands').execute(visit.game,'actor',cmd,'now');
  assert.ok(reroll.ok,reroll.error);
  const game=JSON.parse(JSON.stringify(reroll.game));
  assert.equal(routeOf(game).encounterResults[0].currentRevision,2);
  const catchResult=commands.execute(game,'actor',{...visit.acquire,playerId:'a',expectedVersion:game.version,requestId:'accept'},'later');
  assert.ok(catchResult.ok,catchResult.error);
  const s=catchResult.game.state,p=s.pokemonRecords.find(p=>p.id===catchResult.outcome.pokemonRecordId);
  assert.deepEqual(p.effectBuffs.map(b=>b.sourceEffectId),[choice.declarationId]);
  assert.deepEqual(s.players[0].inventory,[]);
  assert.deepEqual(s.tokenHolidayUses||[],[]);
  assert.equal(require('../perk-runtime').beastInADream(s,'a'),null);
});

for(const family of [true,false])for(const hazard of [false,true])test('Lucky Break · '+(family?'Family Reunion Déjà Vu':'Explorer’s Luck')+' · '+(hazard?'Infestation':'choose a replacement'),t=>{
  let game=fixture(),serial=0;
  const rolls=require('../route-roll-commands'),rules=require('../perk-lucky-break');
  game.state.players[0].perks=['Lucky Break',...(family?['Family Reunion','Déjà Vu']:[])];
  if(family)routeOf(game).residents.push({...routeOf(game).residents[0],residentId:'Zubat',speciesId:'zubat',displayName:'Zubat'});
  else game.state.modifierInstances=[{id:'luck',gymKey:'Kanto:G3',status:'active',modifierId:'explorers-luck'}];
  function run(c,engine=commands){
    const body={...c,playerId:'a',expectedVersion:game.version,requestId:'test'+(++serial)};
    const r=engine.execute(game,'actor',body,'now');
    assert.ok(r.ok,r.error);game=JSON.parse(JSON.stringify(r.game));
    assert.ok(engine.execute(game,'actor',body,'retry').duplicate);
    return r.outcome;
  }
  let {actionId,opportunityId}=run({command:'explore',routeNumber:1});
  if(family){
    const rev=routeOf(game).encounterResults.at(-1).revisions[0];
    game.state.pokemonRecords.push({id:'old',trainerId:'a',name:rev.displayName,status:'Active',rosterType:'Legacy',effectBuffs:[]});
    const child=run({command:'acquire',actionId,legacyPokemonId:'old'});
    actionId=child.nextActionId;opportunityId=child.nextOpportunityId;
    run({command:'draw',opportunityId});
  }
  const op=()=>routeOf(game).pendingEncounterOpportunities.find(o=>o.opportunityId===opportunityId);
  const [first,second]=rules.pair(op());
  if(hazard){
    const runtime=require('../infestation-runtime'),status=runtime.establish(game.state,{actorPlayerId:'b',targetPlayerId:'a',sourceEffectId:'source'},'now');
    t.mock.method(runtime,'draw',()=>({kind:'infestation',id:status.id,category:'item'}));
  }
  run({command:'lucky-break',actionId,residentId:first.residentId},rolls);
  if(hazard){
    assert.equal(routeOf(game).encounterResults.at(-1).status,'lost');
    assert.equal(rules.pair(op()),undefined);
    if(family)assert.equal(game.state.pokemonRecords.find(p=>p.id==='old').rosterType,'Active');
    const reverse=require('../undo-commands').execute(game,'host',{command:'undo',decisionId:game.undoFoundation.decisions.at(-1).id,
      expectedVersion:game.version,requestId:'back'},'later');
    assert.ok(reverse.ok,reverse.error);game=reverse.game;
    assert.deepEqual(rules.pair(op()),[first,second]);assert.ok(rules.available(game.state,op()));
    return;
  }
  const replacement=op().luckyBreak.pending.reroll.residentId;
  const privacy=require('../route-private-runtime'),projected=privacy.project(game.state,game,'rival');
  const projectedOffer=projected.v2.routeEncounterBySeriesId.Kanto.routes[0].pendingEncounterOpportunities.find(o=>o.opportunityId===opportunityId);
  assert.equal(projectedOffer.luckyBreak.pending,true);
  assert.ok(privacy.restore(game,projected,'rival').ok);
  assert.equal(commands.execute(game,'actor',{command:'choose-explorer',opportunityId,residentId:second.residentId,playerId:'a',
    requestId:'bypass',expectedVersion:game.version},'now').ok,false);
  run({command:'lucky-break-choose',actionId,residentId:replacement},rolls);
  assert.deepEqual(rules.pair(op()).map(r=>r.residentId),[replacement,second.residentId]);
  run({command:'choose-explorer',opportunityId,residentId:replacement});
  const result=routeOf(game).encounterResults.at(-1);
  assert.equal(rules.available(game.state,result),false);
  const caught=run({command:'acquire',actionId});
  assert.equal(game.state.pokemonRecords.find(p=>p.id===caught.pokemonRecordId).acquiredSpeciesName,replacement);
  assert.equal(game.state.pokemonRecords.length,family?2:1);
  const group=require('../action-undo-groups').groups(game)[0];
  const back=require('../undo-commands').execute(game,'host',{command:'undo-action',decisionId:group.id,expectedVersion:game.version,requestId:'undo'},'later');
  assert.ok(back.ok,back.error);
  assert.equal(routeOf(back.game).pendingEncounterOpportunities.length,0);
});

test('Route Flareon survives reload as Eevee with the same path on undo and replay',()=>{
  const game=fixture();
  routeOf(game).residents=[{...routeOf(game).residents[0],residentId:'Flareon',speciesId:'flareon',displayName:'Flareon'}];
  const opened=commands.execute(game,'actor',input(),'now');
  assert.ok(opened.ok,opened.error);
  const request={command:'acquire',actionId:opened.outcome.actionId,playerId:'a',requestId:'take',expectedVersion:2};
  const caught=saved(commands.execute(opened.game,'actor',request,'later'));
  const check=g=>{
    const mon=g.state.pokemonRecords[0];
    assert.equal(mon.name,'Eevee');
    assert.equal(mon.seriesEvolutionLockSpeciesName,'Flareon');
    assert.equal(mon.routeEncounterMetadata.displayName,'Flareon');
    assert.deepEqual(g.state.players[0].pokemon,['Eevee']);
  };
  check(caught);
  assert.equal(commands.execute(caught,'actor',request,'retry').duplicate,true);
  const back=saved(require('../undo-commands').execute(caught,'host',{command:'undo',decisionId:caught.state.log[0].id,requestId:'undo',expectedVersion:3},'later'));
  assert.equal(back.state.pokemonRecords.length,0);
  check(saved(commands.execute(back,'actor',{...request,requestId:'again',expectedVersion:4},'later')));
});

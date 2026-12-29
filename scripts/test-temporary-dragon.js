'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const commands=require('../temporary-action-commands.js'),runtime=require('../temporary-action-runtime.js'),timing=require('../provisional-declaration-runtime.js');
const undo=require('../undo-commands.js'),effects=require('../token-control-effects.js'),deals=require('../temporary-offer-data.js').dragons;
const delayed=require('../temporary-delayed-rewards.js');
const now='2026-10-24T12:00:00Z';
function fixture(gymNumber=3) {
  const game={id:'dragon',version:1,members:[{userId:'host',role:'owner'},{userId:'actor',role:'player'}],state:{series:'Kanto',gym:3,currentPhase:'action',phaseState:{phase:'action'},players:[{id:'a',name:'A',siteUserId:'actor',balance:10000,inventory:[],badgePoints:0}],log:[],pokemonRecords:[{id:'p',name:'Lucario',trainerId:'a',status:'Active',rosterType:'Active',effectBuffs:[]},{id:'d',name:'Garchomp',trainerId:'a',status:'Active',rosterType:'Active',effectBuffs:[]}]}};
  game.state.gym=gymNumber;
  const gym=timing.actionGymState(game.state,{create:true});gym.turnOrderPlayerIds=['a'];
  gym.destinationCommit={id:'reserve',playerId:'a',status:timing.DESTINATION_STATES.ACCEPTED,locationId:'dragons-den',serviceId:'dragons-den-visit',actionNumber:1};
  runtime.grant(game.state,{id:'grant',playerId:'a',type:'dragons-den',sourceId:'source',startsAtGym:gymNumber,now});return game;
}
function start(game,index=0){const rolls=[0,(index+.1)/12,0,0];return commands.execute(game,'actor',{command:'start',playerId:'a',grantId:'grant',requestId:'start',expectedVersion:game.version},now,{random:()=>rolls.shift()});}
function choice(game,offer) {
  const session=game.state.actionServiceSessions[0],a=session.choices,donor=a.donors[0],moveNames=a.tms.slice(0,offer.tms || 0);
  if(offer.move || offer.stab || offer.donorMove)moveNames.push((offer.donorMove?donor.moves:offer.stab?a.stab:a.moves).find(m=>!moveNames.includes(m)));
  return {command:'resolve',playerId:'a',grantId:'grant',sessionId:session.id,offerId:offer.id,donorId:offer.donor?donor.id:'',moveNames,abilityName:offer.donorAbility?donor.abilities[0]:offer.ability?a.abilities[0]:'',requestId:'resolve',expectedVersion:game.version};
}
test('Dragon’s Den completes a donor Deal before Vulture can acquire its donor',()=>{
  const g=fixture(),checks=require('./release-reward-test-helpers');checks.addClaimant(g);
  const index=deals.findIndex(offer=>offer.donor),started=start(g,index);assert.ok(started.ok,started.error);
  const input=choice(started.game,deals[index]),result=commands.execute(started.game,'actor',input,now,{random:()=>.9});
  assert.ok(result.ok,result.error);assert.ok(commands.execute(result.game,'actor',input,now).duplicate);
  assert.equal(result.game.state.actionServiceSessions[0].status,'completed');
  checks.checkClaim(result.game,input.donorId,'claim',game=>checks.correctDecision(game,result.game.undoFoundation.decisions.at(-1).id));
});
for(const [index,offer] of deals.entries())test('Dragon Deal command: '+offer.name,()=>{
  const g=fixture(),tax=require('../perk-tax-collector');g.state.players.push({id:'b',balance:0,perks:['Tax Collector']});
  tax.open(g.state);tax.current(g.state).marks.push({id:'mark',playerId:'b',targetId:'a',status:'active'});
  const began=start(g,index);assert.equal(began.ok,true,began.error);
  const game=began.game,session=game.state.actionServiceSessions[0];
  assert.ok(session.offers.includes(offer.id));assert.equal(session.pokemonId,'p');
  assert.match(require('../action-operation-readiness.js').completionBlockReason(game.state,timing.actionDecisionContext(game.state).operation),/pending/);
  const c=choice(game,offer),result=commands.execute(game,'actor',c,now,{random:()=>.9});assert.equal(result.ok,true,result.error);
  const s=result.game.state,p=s.pokemonRecords[0];
  assert.equal(s.players[0].balance,10000-offer.cost-(offer.delayed?0:750));assert.equal(timing.actionUsed(timing.actionGymState(s),'a',s),1);
  assert.deepEqual(tax.current(s).charges.map(c=>c.effectName),offer.delayed?[]:[offer.name]);
  assert.equal(s.actionServiceSessions[0].status,'completed');assert.equal(s.temporaryActionGrants[0].completedVisits.length,1);
  if(offer.delayed){assert.equal(p.effectBuffs.length,0);assert.equal(s.temporaryDelayedRewards[0].dueGym,5);}
  else {if(offer.levels)assert.equal(p.effectBuffs.find(b=>b.type==='levelBonus').amount,offer.levels);if(offer.badge)assert.equal(s.players[0].badgePoints,offer.badge);}
  if(offer.certification && !offer.delayed)assert.equal(p.effectBuffs.find(b=>b.type==='badgeReduction').amount,offer.certification);
  if(offer.move || offer.tms || offer.stab || offer.donorMove){if(!offer.delayed)assert.deepEqual(p.effectBuffs.find(b=>b.type==='moveGrant').moveNames,c.moveNames);}
  if(offer.ability || offer.donorAbility)assert.equal(p.effectBuffs.find(b=>b.type==='abilityGrant').abilityName,c.abilityName);
  if(offer.donor)assert.equal(s.pokemonRecords[1].status,'Released');
  if(offer.penalty){const rules=require('../team-rule-context.js').pokemonRules(s,p,effects,{series:s.series,gym:s.gym,seriesOrder:delayed.order,keyForSpecies:require('../pokemon-identity.js').pokemonRuleKey});assert.equal(rules.badgeRequirementIncrease,1);}
  if(offer.rage)assert.equal(effects.pokemonHasRestrictImmunity(s,p,{series:s.series,gym:s.gym}),true);
  const restored=JSON.parse(JSON.stringify(result.game)),d=restored.undoFoundation.decisions.at(-1);
  const u=undo.execute(restored,'host',{command:'undo',decisionId:d.id,requestId:'undo',expectedVersion:restored.version},now);assert.equal(u.ok,true,u.error);
  assert.equal(u.game.state.actionServiceSessions[0].status,'active');assert.equal(u.game.state.players[0].balance,10000);
  assert.deepEqual(tax.current(u.game.state).charges,[]);assert.equal(u.game.state.players[1].balance,0);
  assert.equal(u.game.state.pokemonRecords[1].status,'Active');
  assert.equal(commands.execute(result.game,'actor',c,now).duplicate,true);
});
test('Dragon visit undo/replay keeps recipient and offers; forged sessions and stale/unauthorized choices reject',()=>{
  const initial=fixture(),started=start(initial);assert.equal(started.ok,true,started.error);
  const game=started.game,session=game.state.actionServiceSessions[0],d=game.undoFoundation.decisions[0];
  const forged=structuredClone(game.state);forged.actionServiceSessions[0].offers=['favor'];assert.match(commands.snapshotConflict(game,forged),/authoritative/);
  const c=choice(game,deals[0]);assert.equal(commands.execute(game,'outsider',c,now).status,403);
  assert.equal(commands.execute(game,'actor',{...c,expectedVersion:0},now).status,409);
  assert.equal(commands.execute(game,'actor',{...c,offerId:'favor'},now).ok,false);
  const u=undo.execute(game,'host',{command:'undo',decisionId:d.id,requestId:'undo',expectedVersion:game.version},now);assert.equal(u.ok,true,u.error);
  timing.actionGymState(u.game.state).destinationCommit=structuredClone(timing.actionGymState(initial.state).destinationCommit);
  const replay=commands.execute(u.game,'actor',{command:'start',playerId:'a',grantId:'grant',requestId:'again',expectedVersion:u.game.version},now,{random:()=>assert.fail('must reuse saved reveal')});
  assert.equal(replay.ok,true,replay.error);assert.deepEqual(replay.game.state.actionServiceSessions[0].offers,session.offers);
  assert.equal(replay.game.state.actionServiceSessions[0].pokemonId,session.pokemonId);
});
test('Trial rewards arrive after early removal, survive reload, and reject forged schedules',()=>{
  const began=start(fixture(),9),c=choice(began.game,deals[9]),resolved=commands.execute(began.game,'actor',c,now,{random:()=>.9});assert.equal(resolved.ok,true,resolved.error);
  const game=resolved.game,s=game.state;s.lingeringStatuses.forEach(v=>v.status='removed');s.gym=4;delayed.applyDue(s);assert.equal(s.players[0].badgePoints,0);
  const incoming=structuredClone(s);incoming.gym=5;delayed.applyDue(incoming);assert.equal(commands.snapshotConflict(game,incoming),'');
  assert.equal(incoming.players[0].badgePoints,1);assert.equal(incoming.pokemonRecords[0].effectBuffs.find(b=>b.type==='levelBonus').amount,10);
  const reload=JSON.parse(JSON.stringify(incoming));delayed.applyDue(reload);assert.equal(reload.players[0].badgePoints,1);
  const coin=require('../trainer-coin-progress');
  assert.equal(coin.readCustomizationProgress(game,'a').career.customizedPokemon,0);
  const arrived={...game,state:reload};
  const pending=new Set(s.temporaryDelayedRewards.map(reward=>reward.id));
  coin.captureDelayedCustomizations(arrived,pending,now);
  assert.equal(coin.readCustomizationProgress(arrived,reload.players[0].id).career.customizedPokemon,1);
  incoming.temporaryDelayedRewards[0].badges=99;assert.match(commands.snapshotConflict(game,incoming),/schedule/);
});
test('Trial follows shuffled Series history without blocking transition or losing its delayed reward',()=>{
  const initial=fixture(9);initial.state.seriesOrder=['Kanto'];
  const began=start(initial,9),c=choice(began.game,deals[9]),resolved=commands.execute(began.game,'actor',c,now,{random:()=>.9});assert.equal(resolved.ok,true,resolved.error);
  const game=resolved.game,s=game.state,status=s.lingeringStatuses[0];assert.equal(delayed.managedStatus(s,status),true,JSON.stringify([status,s.actionServiceSessions[0].offerId,s.temporaryDelayedRewards[0].sourceEffectId]));
  const preview=require('../series-transition-preview.js').preview(game,'Paldea');assert.ok(!preview.unresolvedEffectIds.includes(status.id));
  require('../series-transition-cleanup.js').apply(s,'Paldea',now);assert.equal(status.status,'active');
  s.seriesOrder.push('Paldea');s.series='Paldea';s.gym=1;delayed.applyDue(s);assert.equal(s.players[0].badgePoints,0);
  assert.equal(effects.statusIsActive(status,{series:s.series,gym:s.gym,seriesOrder:s.seriesOrder}),true);
  s.gym=2;delayed.applyDue(s);assert.equal(s.players[0].badgePoints,1);
  assert.equal(effects.statusIsActive(status,{series:s.series,gym:s.gym,seriesOrder:s.seriesOrder}),false);
});
test('Insufficient legal offer pool and team locks reject entry without spending or revealing',()=>{
  const game=fixture();game.state.players[0].balance=0;
  const before=structuredClone(game),result=start(game);assert.equal(result.ok,false);assert.deepEqual(game,before);assert.equal(game.temporaryOfferReplays,undefined);
  game.state.players[0].balance=10000;game.serverLockedTeams={'Kanto:G3':['a']};assert.equal(start(game).ok,false);
});

'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const commands=require('../temporary-action-commands.js'),runtime=require('../temporary-action-runtime.js');
const timing=require('../provisional-declaration-runtime.js'),undo=require('../undo-commands.js');
const effects=require('../temporary-vending-effects.js'),offers=require('../temporary-offer-data.js').vending;
const now='2026-10-26T12:00:00Z';
function fixture(){
  const game={id:'vending',version:1,members:[{userId:'host',role:'owner'},{userId:'actor',role:'player'}],state:{series:'Kanto',gym:3,currentPhase:'action',phaseState:{},log:[],
    players:[{id:'a',name:'A',siteUserId:'actor',balance:10000,inventory:[],badgePoints:2,perks:[]},{id:'b',name:'B',siteUserId:'rival',balance:1000,inventory:[]}],
    pokemonRecords:[{id:'p',name:'Lucario',trainerId:'a',status:'Active',rosterType:'Active',effectBuffs:[]},{id:'q',name:'Garchomp',trainerId:'a',status:'Active',rosterType:'Active',effectBuffs:[]},{id:'r',name:'Pikachu',trainerId:'b',status:'Active',effectBuffs:[]}]}};
  const gym=timing.actionGymState(game.state,{create:true});gym.turnOrderPlayerIds=['a','b'];
  gym.destinationCommit={id:'reserve',playerId:'a',status:timing.DESTINATION_STATES.ACCEPTED,locationId:'vending-machine',serviceId:'vending-machine-visit',actionNumber:1};
  runtime.grant(game.state,{id:'grant',playerId:'a',type:'vending-machine',sourceId:'award',startsAtGym:3,now});return game;
}
function run(game,command,extra={},random=()=>.1){return commands.execute(game,'actor',{command,playerId:'a',grantId:'grant',requestId:command+game.version,expectedVersion:game.version,...extra},now,{random});}
for(const [index,offer] of offers.entries())test('Vending full command: '+offer.name,()=>{
  const initial=fixture(),rolls=[(index+.1)/12,0,0];
  const tax=require('../perk-tax-collector');
  initial.state.players[1].perks=['Tax Collector'];tax.open(initial.state);
  tax.current(initial.state).marks.push({id:'mark',playerId:'b',targetId:'a',status:'active'});
  let result=run(initial,'start',{},()=>rolls.shift());assert.equal(result.ok,true,result.error);
  let game=JSON.parse(JSON.stringify(result.game)),session=game.state.actionServiceSessions[0];
  assert.ok(session.offers.includes(offer.id));assert.equal(new Set(session.offers).size,3);
  assert.equal(timing.actionUsed(timing.actionGymState(game.state),'a',game.state),1);
  assert.match(require('../action-operation-readiness.js').completionBlockReason(game.state,timing.actionDecisionContext(game.state).operation),/pending/);
  const selection={sessionId:session.id,offerId:offer.id,pokemonId:'p',pokemonIds:['p','q'],locationId:'ranger-base',gamble:false};
  result=run(game,'resolve',selection);assert.equal(result.ok,true,result.error);game=result.game;
  if(offer.id==='talent'){
    assert.equal(game.state.temporaryActionGrants[0].completedVisits.length,0);
    assert.equal(game.state.actionServiceSessions[0].status,'active');
    assert.equal(run(game,'resolve',{...selection,moveNames:[]}).ok,false);
    const bonus=game.state.actionServiceSessions[0].pending;
    result=run(game,'resolve',{...selection,moveNames:bonus.choices.slice(0,bonus.count)});assert.equal(result.ok,true,result.error);game=result.game;
  }
  assert.equal(game.state.actionServiceSessions[0].status,'completed');
  const taxable=['talent','redline','cosigned','accelerant'].includes(offer.id);
  assert.deepEqual(tax.current(game.state).charges.map(c=>c.effectName),taxable?[offer.name]:[]);
  assert.equal(game.state.actionServiceSessions[0].offerId,offer.id);
  assert.equal(game.state.temporaryActionGrants[0].completedVisits.length,1);
  assert.equal(game.state.temporaryActionGrants[0].status,'active','no Machine closure roll');
  assert.equal(timing.actionUsed(timing.actionGymState(game.state),'a',game.state),1);
  assert.equal(run(game,'resolve',selection).ok,false,'cannot resolve twice');
  if(offer.id==='upgrade')assert.equal(require('../temporary-vending-rules.js').upgradeActive(game.state,'a','ranger-base'),true);
  if(offer.id==='breach')assert.ok(require('../private-gameplay-delivery.js').reportGrants(game.state,'a').length);
  if(['parasite','cosigned'].includes(offer.id)){
    const f=game.state.temporaryVendingFollowups[0];
    const claim={command:'vending-followup',playerId:'b',followupId:f.id,decline:true,requestId:'decline',expectedVersion:game.version};
    const denied=commands.execute(game,'actor',claim,now);assert.equal(denied.status,403);
    const shared=commands.execute(game,'rival',claim,now);assert.equal(shared.ok,true,shared.error);
    assert.equal(require('../temporary-offer-commands.js').reason(shared.game,game.undoFoundation.decisions.at(-1)).length>0,true,'shared reward is an undo dependency');
  }
  for(const decision of [...game.undoFoundation.decisions].reverse()){
    const u=undo.execute(JSON.parse(JSON.stringify(game)),'host',{command:'undo',decisionId:decision.id,requestId:'undo-'+decision.id,expectedVersion:game.version},now);
    assert.equal(u.ok,true,u.error);game=u.game;
  }
  assert.equal(timing.actionUsed(timing.actionGymState(game.state),'a',game.state),0);
  assert.deepEqual(game.state.players,initial.state.players);
  assert.deepEqual(tax.current(game.state).charges,[]);
  assert.deepEqual(game.state.pokemonRecords,initial.state.pokemonRecords);
  timing.actionGymState(game.state).destinationCommit=structuredClone(timing.actionGymState(initial.state).destinationCommit);
  result=run(game,'start',{},()=>{throw Error('Offers must not reroll');});assert.equal(result.ok,true,result.error);
  assert.deepEqual(result.game.state.actionServiceSessions[0].offers,session.offers);
});
test('Vending authority, exact retry, protected state and invalid upgrades',()=>{
  const game=fixture(),c={command:'start',playerId:'a',grantId:'grant',requestId:'once',expectedVersion:1};
  assert.equal(commands.execute(game,'outsider',c,now).status,403);
  const started=commands.execute(game,'actor',c,now,{random:()=>.2});assert.equal(started.ok,true,started.error);
  assert.equal(commands.execute(started.game,'actor',c,now).duplicate,true);
  assert.equal(commands.execute(started.game,'actor',{...c,command:'resolve'},now).status,409);
  const forged=structuredClone(started.game.state);forged.actionServiceSessions[0].offers=['sponsor'];
  assert.match(commands.snapshotConflict(started.game,forged),/authoritative/);
  assert.equal(run(started.game,'resolve',{sessionId:started.game.state.actionServiceSessions[0].id,offerId:'upgrade',locationId:'vending-machine'}).ok,false);
});
test('Machine closes only after its third use and respects Gym and Series expiry',()=>{
  let game=fixture();
  for(let visit=1;visit<=3;visit++){
    const gym=timing.actionGymState(game.state);gym.destinationCommit={id:'reserve-'+visit,playerId:'a',status:timing.DESTINATION_STATES.ACCEPTED,locationId:'vending-machine',serviceId:'vending-machine-visit',actionNumber:visit};
    game.state.testingTools={freeMode:true,ignoreTurnOrder:true};
    const rolls=[8.1/12,0,0];let result=run(game,'start',{},()=>rolls.shift());assert.equal(result.ok,true,result.error);game=result.game;
    result=run(game,'resolve',{sessionId:game.state.actionServiceSessions[0].id,offerId:'sponsor'});assert.equal(result.ok,true,result.error);game=result.game;
    assert.equal(game.state.temporaryActionGrants[0].completedVisits.length,visit);
    assert.equal(game.state.temporaryActionGrants[0].status,visit===3?'closed':'active');
  }
  assert.equal(run(game,'start').ok,false);
  for(const change of [s=>s.gym=6,s=>s.series='Johto']){const expired=fixture();change(expired.state);assert.equal(run(expired,'start').ok,false);}
});

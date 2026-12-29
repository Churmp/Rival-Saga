'use strict';

// Loaded only by the temporary browser test server. Keep the live placement
// pools, entitlement checks, draws and reward commands in charge of the run.
const ledger = require('../victory-road-ledger');
const runtime = require('../victory-road-runtime');
const eligibility = require('../victory-road-eligibility');
const momentum = require('../momentum-wheel');
const {currentResult} = require('../post-payout-boundary');
const start = ledger.startTurn;
const select = ledger.select;
const momentumDraws = new Map([['five-trainer-momentum',6.5/9],['five-trainer-master-ball',5.5/9],['five-trainer-restriction',2.5/9],['five-trainer-smog',1.5/9],['five-trainer-thresholds',6.5/9]]);
const isGymScenario = game => game.state?.marker==='five-trainer-gym'||momentumDraws.has(game.state?.marker);
// Keep the Fisherman's second Water Pokémon in C32 so School of Fish is exercised.
momentumDraws.set('five-trainer-crossing',6.5/9);
momentumDraws.set('five-trainer-research',6.5/9);
const starters=require('../series-starter'),rollStarter=starters.execute;
starters.execute=(game,user,body,now,draw)=>rollStarter(game,user,body,now,
  body.series==='Johto'&&(game.state?.marker==='five-trainer-research'||
    game.state?.marker==='five-trainer-crossing'&&body.playerId==='green')
    ?()=>starters.pool('Johto').indexOf('Totodile'):draw);
const hostile = ['five-trainer-hostile','five-trainer-expiry','five-trainer-relay','five-trainer-qa2-stack'];
const chaos = 'five-trainer-chaos';
const destinations='five-trainer-destinations',destinationDraw=()=>.99;
const cascade=['five-trainer-cascade','five-trainer-class-handoff','five-trainer-copied-rewards','five-trainer-encounters','five-trainer-economy','five-trainer-negotiation'];
cascade.push('five-trainer-claims');
for(const marker of cascade)momentumDraws.set(marker,6.5/9);
const loans=['five-trainer-loans','five-trainer-waiver'];
for(const marker of loans)momentumDraws.set(marker,6.5/9);
const rosterReward=(game,id)=>cascade.includes(game.state.marker)&&id==='green'&&game.state.gym===3?'waiver-claim':loans.includes(game.state.marker)&&id==='red'&&
  (game.state.gym===3?'loan-shark':game.state.marker==='five-trainer-waiver'&&game.state.gym===4&&'waiver-claim');
const interference='five-trainer-interference';
const donors='five-trainer-donors';
const finance='five-trainer-finance';
const recovery='five-trainer-recovery';
const interruptions='five-trainer-interruptions';
const disruption='five-trainer-disruption';
const previewDraws=new Map(['partial-preview','hidden-information','short-match'].map(id=>['five-trainer-'+id,()=>.99]));
const pressure='five-trainer-pressure';
const spotlight='five-trainer-spotlight';
const returns='five-trainer-returns';
const handover='five-trainer-handover';
const interventionRooms=[interference,donors,finance,recovery,interruptions,disruption,pressure,spotlight,returns,handover,...previewDraws.keys()];
momentumDraws.set(returns,6.5/9);
momentumDraws.set(spotlight,6.5/9);
momentumDraws.set(handover,6.5/9);
momentumDraws.set(pressure,6.5/9);
for(const marker of previewDraws.keys())momentumDraws.set(marker,6.5/9);
momentumDraws.set(disruption,6.5/9);
momentumDraws.set(interruptions,6.5/9);
momentumDraws.set(recovery,6.5/9);
momentumDraws.set(finance,6.5/9);
const advance=(game,id)=>game.state.marker===finance&&game.state.gym===3&&id==='green';
const infestation=require('../infestation-runtime'),hazardDraw=infestation.draw;
infestation.draw=(state,id,residents,seed,random)=>{
  if(![finance,recovery].includes(state.marker))return hazardDraw(state,id,residents,seed,random);
  // Last pool space is the live hazard. The second draw selects the theft category.
  const category=state.marker===recovery?{red:.9,blue:.05,silver:.5}[id]:.05;
  const draws=[.999999,category??.05];
  return hazardDraw(state,id,residents,seed,()=>draws.shift());
};
const masteryReward=(game,id)=>game.state.marker===donors&&game.state.gym===3&&({gold:'inheritance',green:'dna-splice'})[id];
momentumDraws.set(donors,6.5/9);
const interferenceDraw=()=>0.99;
momentumDraws.set(interference,6.5/9);
momentumDraws.set(chaos,6.5/9);
momentumDraws.set(destinations,6.5/9);
const chaosDraw=()=>0.99;
const roster=require('../event-roster'),act=roster.act;
roster.act=(game,row,body,now,random)=>act(game,row,body,now,
  [chaos,destinations,...cascade,...interventionRooms,...loans].includes(game.state.marker)&&row.eventId==='roster-roulette'?()=>.32:random);
for(const marker of hostile)momentumDraws.set(marker,6.5/9);
const hostileDraw=()=>0.99;
const sanctuaryReward=(game,id)=>loans.includes(game.state.marker)?game.state.gym===3&&({silver:'insurance-policy',blue:'guardian-angel'})[id]:[...hostile,chaos,destinations,...cascade,...interventionRooms].includes(game.state.marker)&&game.state.gym===3&&
  ({red:'insurance-policy',blue:'guardian-angel',gold:game.state.marker===finance?'witness-protection':undefined})[id];

// Automatic opening may draw and apply a modifier before the browser receives
// its first response. Supply deterministic draws only for these test rooms.
const opening = require('../opening-flow-commands');
const modifiers = require('../modifier-selection');
const progress = opening.progress, step = modifiers.step;
const quietDraw = () => 0.99;
opening.progress = (game,userId,body,options) => progress(game,userId,body,
  isGymScenario(game) || game.state?.marker === 'm16-handoff' ? {...options, random:(game.state.marker===destinations?destinationDraw:previewDraws.get(game.state.marker))??(hostile.includes(game.state.marker)?hostileDraw:[chaos,...cascade,...loans].includes(game.state.marker)&&game.state.gym<5?chaosDraw:interventionRooms.includes(game.state.marker)?interferenceDraw:quietDraw)} : options);
const events=require('../event-pressure-engine'),evaluate=events.evaluate;
events.evaluate=(ledger,options)=>{
  if(options.random===destinationDraw)options={...options,random:chaosDraw};
  if([...previewDraws.values()].includes(options.random))options={...options,random:interferenceDraw};
  if(![chaosDraw,interferenceDraw].includes(options.random))return evaluate(ledger,options);
  // Keep catalog order and force only the trigger draws. The actual pressure
  // engine still decides eligibility, chances, resets and the procedure queue.
  const gym=ledger.evaluations.at(-1).gym;
  const wanted=gym===3?[options.random===interferenceDraw?'great-reset':'clear-smog','final-cut']:['roster-roulette'];
  const pool=events.catalog.entries.filter(e=>e.earliestGym<=gym&&e.latestGym>=gym&&!options.eligibility[e.id]);
  const draws=Array(pool.length-1).fill(.9999);
  for(const entry of pool)draws.push(...(wanted.includes(entry.id)?[0,.5,.5]:[.9999]));
  if(wanted.includes('great-reset'))draws.push(0);
  return evaluate(ledger,{...options,random:()=>draws.shift()??.99});
};
modifiers.step = (session,options) => {
  const market=options.random===destinationDraw;
  if(market)options={...options,random:chaosDraw};
  const preview=[...previewDraws].find(([,draw])=>draw===options.random)?.[0];
  if(preview)options={...options,random:interferenceDraw};
  if([chaosDraw,interferenceDraw].includes(options.random)){
    const ids=session.gym===3?['sale-week','extended-hours','center-subsidy']:['extended-hours','no-held-items'];
    if(market&&session.gym===3)ids.push('buyback-program');
    if(options.random===interferenceDraw)ids.push(session.gym===3?'double-major':'identity-crisis');
    if(preview&&session.gym===3)ids.push(preview.slice('five-trainer-'.length),'open-leads');
    const id=ids[session.attempts.length];
    if(!id)return step(session,options);
    const pool=modifiers.eligiblePool(session,options.providers).eligible.map(row=>({...row,id:row.modifierId}));
    const draws=[0,midpoint(pool,id)];
    return step(session,{...options,random:()=>draws.shift()??.99});
  }
  if(options.random===hostileDraw&&!session.attempts.length&&[3,4].includes(session.gym)){
    const pool=modifiers.eligiblePool(session,options.providers).eligible.map(row=>({...row,id:row.modifierId}));
    const draws=[0,midpoint(pool,session.gym===3?'double-major':'identity-crisis')];
    return step(session,{...options,random:()=>draws.shift()??quietDraw()});
  }
  if (options.random !== quietDraw || session.attempts.length || session.gym === 2) return step(session,options);
  const id = session.gym === 1 ? 'sale-week' : 'maintenance-day';
  const pool = modifiers.eligiblePool(session,options.providers).eligible.map(row=>({...row,id:row.modifierId}));
  const draws = [0,midpoint(pool,id)];
  if (id === 'maintenance-day') {
    const params = pool.find(row=>row.id===id).legalParameters;
    const index = params.findIndex(row=>row.closedLocationIds[0]==='gamecorner');
    if (index < 0) throw Error('Game Corner missing from Maintenance Day pool');
    draws.push((index+0.5)/params.length);
  }
  return step(session,{...options,random:()=>draws.shift() ?? quietDraw()});
};

// Freeze just the saved seed. The normal Class pools, unique assignment,
// activation, private delivery and expiration all run in production code.
const facilities=require('../modifier-facility-commands'),applyModifier=facilities.execute;
facilities.execute=(game,userId,body,options)=>{
  const result=applyModifier(game,userId,body,options);
  if([...hostile,...interventionRooms].includes(game.state?.marker)&&result.ok&&!result.duplicate&&body.command==='apply'){
    const row=result.game.modifierEffectLedger.instances.find(i=>i.gymKey===body.gymKey&&i.modifierId===body.modifierId);
    if(row?.doubleMajorSeed)row.doubleMajorSeed=hostile.includes(game.state.marker)?'c8-113':'x3';
    if(row?.identityCrisisSeed)row.identityCrisisSeed=hostile.includes(game.state.marker)?'c8-476':'x26';
  }
  return result;
};

function midpoint(pool, id) {
  const index = pool.findIndex(row => row.id === id);
  if (index < 0) throw Error(`${id} is missing from the live reward pool.`);
  return (pool.slice(0, index).reduce((sum, row) => sum + row.weight, 0) + pool[index].weight / 2)
    / pool.reduce((sum, row) => sum + row.weight, 0);
}

ledger.startTurn = (game, command, options) => {
  if (!isGymScenario(game)) return start(game, command, options);
  const resultId = currentResult(game)?.id;
  const entitlement = game.victoryRoad.entitlements.find(row => row.resultId === resultId && row.playerId === command.playerId && row.source === 'base');
  if (!entitlement) return start(game, command, options);
  const draws = [midpoint(runtime.gatePool(entitlement.placement, game.state), advance(game,command.playerId)?'risk':masteryReward(game,command.playerId)?'mastery':rosterReward(game,command.playerId)?'roster':sanctuaryReward(game,command.playerId)?'sanctuary':'city'), 0.99];
  return start(game, command, {...options, random: () => draws.shift()});
};

ledger.select = (game, command, options) => {
  if (!isGymScenario(game)) return select(game, command, options);
  const roll = game.victoryRoad.rolls.find(row => row.id === command.rollId);
  const draw = midpoint(eligibility.pool(game, roll), advance(game,command.playerId)?'advance-payment':masteryReward(game,command.playerId)||rosterReward(game,command.playerId)||sanctuaryReward(game,command.playerId)||'headstart');
  return select(game, command, {...options, random: () => draw});
};

const execute = momentum.execute;
momentum.execute = (game,userId,command,now) => execute(game,userId,command,now,
  momentumDraws.has(game.state?.marker)?{random:()=>momentumDraws.get(game.state.marker)}:undefined);

// Hold only the expiration draw steady in the second-Series rehearsal.
// Production eligibility, review, lock and Class acquisition still run.
const counselor=require('../perk-career-counselor');
const wheelDraw=counselor.wheelDraw;
counselor.wheelDraw=(game,session,pool,now,kind)=>{
  if(game.state.marker==='five-trainer-thresholds'&&game.state.series==='Johto'&&game.state.gym===5){
    const target={gold:'Hiker',red:'Aroma Lady',blue:'Bug Catcher',green:'Mechanic',silver:'Dragon Tamer'}[session.targetPlayerId];
    if(!pool.includes(target))throw Error('Missing eligible Johto replacement '+target);
    return wheelDraw(game,session,[target],now,kind);
  }
  return wheelDraw(game,session,pool,now,kind);
};

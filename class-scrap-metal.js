'use strict';
const history = require('./completed-battle-targets');
const timing = require('./provisional-declaration-runtime');
const effects = require('./token-control-effects');
const rival = require('./class-rival-infamy');
const payday = require('./payday-costs');
const ability = 'scrap-metal';
const targeting = require('./declaration-targets');
const targetContract = 'mechanic.scrap-metal';

function equipment(state, pokemon, species) {
  const context = {state,series:state.series,gym:Number(state.gym),phase:'battle',seriesOrder:state.seriesOrder};
  const dex = require('pokemon-showdown').Dex.species.get(require('./pokemon-identity').normalizePokemonApiName(species));
  return {pokemonId:pokemon.id,playerId:pokemon.trainerId,types:dex.types || [],
    ironBallCurse:effects.activeStatuses(state,context).some(r=>r.type==='curse-iron-ball' && effects.statusAffectsPokemon(r,pokemon,context))};
}

function candidates(state, source) {
  const eligible = require('./class-mass-liberation').eligibleTargets(state,source.playerId,true);
  return eligible.filter(row=>source.steel.some(p=>p.pokemonId===row.pokemonId && p.playerId===row.trainerId));
}

function uses(game,playerId) {
  const s=game.state;
  return Object.values(game.massLiberationDeclarations || {}).filter(row=>row.ability===ability &&
    [row.playerId,row.originalPlayerId].includes(playerId) && row.series===s.series && Number(row.gym)===Number(s.gym)).length;
}

function offer(game, playerId, copySource) {
  const s = game.state;
  if (timing.phaseFor(s)!=='battle-results' || timing.blockingActivity(s)) return;
  const cls = copySource || require('./class-ability-source').forAbility(s,playerId,'mechanic.scrap-metal');
  if (!cls?.record) return;
  const completed = history.completionCandidate(game,s.series,s.gym);
  if (!completed.ok || !require('node:util').isDeepStrictEqual(completed.source,game.latestCompletedBattleTargets)) return;
  const gymId = s.series+':G'+Number(s.gym);
  const evidence = (game.privateGameplayRecords || []).filter(r=>r.kind==='feed-flame-equipment' && r.gymId===gymId);
  for (const swap of require('./pre-battle-party-swap').confirmedSwaps(game,gymId))
    if (swap.scrapMetalEvidence && !evidence.some(r=>r.pokemonId===swap.incomingId)) evidence.push(swap.scrapMetalEvidence);
  const brought = evidence.filter(r=>completed.source.pokemonIds.includes(r.pokemonId) &&
    completed.partyByPlayer.some(p=>p.playerId===r.playerId && p.pokemonIds.includes(r.pokemonId)));
  const count=uses(game,playerId);
  if (count>=2 || (count && (!require('./class-ability-source').forAbility(s,playerId,'mechanic.overload-loop')?.record||!brought.some(r=>r.ironBallCurse)))) return;
  const steel = brought.filter(r=>r.types.includes('Steel')).map(({playerId,pokemonId})=>({playerId,pokemonId}));
  const rows = candidates(s,{playerId,steel});
  if (rows.length) return {playerId,steel,candidates:rows,overload:count===1,cls};
}

function view(game,controlled) {
  return controlled.map(id=>offer(game,id)).filter(Boolean).map(({playerId,candidates,overload})=>{
    const fees = {};
    for (const affectedPlayerId of new Set(candidates.map(row=>row.trainerId)))
      fees[affectedPlayerId] = payday.quote(game.state,{payerId:playerId,affectedPlayerId}).reduce((n,row)=>n+row.amount,0);
    const dirtyTricks = targeting.canExtend(game.state,playerId,targetContract,candidates);
    return {playerId,candidates,overload,ability,dirtyTricks,fees};
  });
}

function selectedTargets(rows) {
  return rows.map(({pokemonId,trainerId})=>({pokemonId,trainerId}));
}
function select(candidates,ids,pair=false) {
  if (!targeting.exactIds(ids,pair?2:1))
    throw Error('Choose '+(pair?'two distinct Steel types':'one Steel type')+' brought to this Battle Phase.');
  const selected=targeting.select(targetContract,candidates,ids.map(pokemonId=>({pokemonId})),pair);
  if(!selected) throw Error('Scrap Metal requires an eligible Steel-type brought to this Battle Phase.');
  return selectedTargets(selected.rows);
}

function declare(game,userId,input,now=new Date().toISOString(),copySource) {
  const {playerId,pokemonIds,requestId} = input;
  const fail = (error,status=409)=>({ok:false,error,status});
  if (!userId || !require('./room-authority').controlledTrainerIds(game,userId).includes(playerId))
    return fail('Only the Mechanic may choose this Pokémon.',userId?403:401);
  const pair = input.dirtyTricks===true;
  if (typeof requestId!=='string' || !requestId.trim() || requestId.length>160 ||
      !Array.isArray(pokemonIds) || pokemonIds.length!==(pair?2:1) || pokemonIds.some(id=>typeof id!=='string') || (pair&&copySource))
    return fail('Choose '+(pair?'two distinct Steel types':'one Steel type')+' for Scrap Metal.',400);
  const fingerprint = JSON.stringify([ability,playerId,...pokemonIds]);
  const prior = game.massLiberationReceipts?.find(r=>r.userId===userId && r.requestId===requestId);
  if (prior) return prior.fingerprint===fingerprint ? {ok:true,duplicate:true,game} : fail('Request already used.');
  if (!Number.isInteger(input.expectedVersion) || input.expectedVersion!==game.version) return fail('Refresh Battle Results.');
  const choice = offer(game,playerId,copySource);
  if (!choice) return fail('Scrap Metal is unavailable.');
  const plan=targeting.prepare(game.state,playerId,targetContract,choice.candidates,pokemonIds.map(pokemonId=>({pokemonId})),pair);
  if(!plan)return fail('Choose eligible Steel types brought to this Battle Phase. Dirty Tricks requires two distinct targets and 2 Infamy.');
  const next = structuredClone(game), activityId = ability+':'+require('node:crypto').randomUUID();
  const {infamy}=plan,targets=selectedTargets(plan.rows);
  let payment;
  try {
    payment = payday.commit(next,{affectedPlayerIds:plan.owners,payerId:playerId,sourceEffectId:activityId,paymentId:activityId},now);
    if (infamy) rival.commit(next.state,infamy);
  }
  catch (error) { return fail(error.message); }
  const {cls,steel,overload} = choice;
  const source = {activityId,ability,playerId,series:game.state.series,gym:game.state.gym,steel,overload,
    targets,...(infamy?{infamy}:{}),classInstanceId:cls.instanceId,sourceKind:cls.kind,paydayId:payment?.id || ''};
  (next.massLiberationDeclarations ||= {})[activityId] = source;
  const selected = pokemonIds.map(id=>next.state.pokemonRecords.find(p=>p.id===id));
  const names = selected.map(p=>p.name).join(' and ');
  require('./perk-referee-declaration').publishInSourceWindow(next,source,pair?null:selected[0],{
    title:'Scrap Metal',tokenId:ability,tokenName:'Scrap Metal',sourceType:'class-activation',
    logType:'scrap-metal-declaration',undoType:'undoMassLiberationDeclaration',
    payload:{classAbility:ability,targetPokemonIds:[...pokemonIds],...(pair?{dirtyTricks:true}:{})},
    message:'Respond before Scrap Metal resolves on '+names+'.',
    summary:(overload?'Overload Loop · ':'')+(pair?'Dirty Tricks · 2 Infamy · ':'')+'Declared Scrap Metal on '+names+'.'
  },now);
  (next.massLiberationReceipts ||= []).push({userId,requestId,fingerprint});
  next.version++;
  next.updatedAt=now;
  return {ok:true,game:next};
}

function reward(state,playerId,id,now) {
  const player = state.players.find(p=>p.id===playerId);
  const income = require('./cash-income').quote(state,playerId,3000);
  if (!Number.isSafeInteger(player.balance) || !Number.isSafeInteger(player.balance+income.amount)) throw Error('Invalid Scrap Metal balance.');
  const token = require('./token-inventory-grant').grant(state,{playerId,catalogId:'iron-ball-curse',
    sourceId:id,sourceType:'class-scrap-metal',inventoryId:'reward:'+id},now);
  (state.moneyLedger ||= []).unshift({...income,id:'income:'+id,playerId,series:state.series,gym:state.gym,
    sourceEffectId:id,sourceType:'class-activation',sourceLabel:'Scrap Metal',timestamp:now,direction:'earn',
    balanceBefore:player.balance,balanceAfter:player.balance+income.amount});
  player.balance+=income.amount;
  return {amount:income.amount,tokenId:token.id};
}
module.exports={uses,equipment,candidates,view,declare,reward,offer,select};

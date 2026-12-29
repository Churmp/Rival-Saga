'use strict';

const tokens = require('./token-inventory-grant');
const pokemonRewards = require('./victory-road-pokemon');
const mastery = require('./victory-road-mastery');
const forms = require('./team-form-rules');
const injectionTypes = [
  {id:'almost-any-ability', name:'Almost Any Ability'},
  {id:'move-injection', name:'Move Injection'}
];
const packageSizes = new Map([['protection-package',2],['curse-package',3]]);

function packageOptions(outcome) {
  const type = outcome === 'protection-package' ? 'protection' : 'curse';
  return require('./token-shop-data').filter(row => row.tokenType === type && !row.retired && !row.disabled
    && row.id !== 'purge-curse' && row.id !== 'purge' && require('./token-effect-contract').definitionFor(row.id))
    .map(({id,name}) => ({id,name}));
}

function nextTierPool(state, playerId) {
  const tierIndex = forms.tierIndex(forms.personalNaturalTier(state,playerId,state.gym));
  if (tierIndex >= forms.tiers.length - 1) return {tier:null,options:[]};
  return pokemonRewards.pool(state,{playerId,gym:state.gym,sliceId:'momentum-next-tier'});
}

function view(state, spin) {
  const {outcome,playerId} = spin;
  if (outcome === 'clear-smog') return {smogOptions:require('./momentum-wheel-smog').options(state,playerId)};
  if (outcome === 'restriction-order') return {groups:require('./momentum-wheel-restriction').groups(state)};
  if (packageSizes.has(outcome)) return {count:packageSizes.get(outcome),options:packageOptions(outcome)};
  if (outcome === 'next-tier') {
    const {tier,options}=nextTierPool(state,playerId);
    return {count:1,tier,options:options.map(({speciesId,name})=>({id:speciesId,name}))};
  }
  if (outcome === 'injection') return {injections:injectionTypes.map(({id,name})=>({id,name,options:mastery.candidates(state,playerId,id)}))};
  return {count:0,options:[]};
}

function grantToken(state,spin,catalogId,index,now) {
  return tokens.grant(state,{playerId:spin.playerId,catalogId,sourceId:spin.id,sourceType:'momentum-wheel',inventoryId:`${spin.id}:token:${index}`},now).name;
}

function cash(game,spin,now) {
  const state=game.state;
  const player=state.players.find(row=>row.id===spin.playerId);
  const quote=require('./cash-income').quote(state,player.id,10000);
  const balanceAfter=player.balance+quote.amount;
  if (!Number.isSafeInteger(player.balance)||!Number.isSafeInteger(balanceAfter)) throw Error('Invalid cash balance.');
  const money={...quote,id:`${spin.id}:cash`,playerId:player.id,direction:'gain',sourceType:'momentum-wheel',sourceLabel:'Momentum Wheel',
    series:state.series,gym:state.gym,phase:'battle-results',timestamp:now,balanceBefore:player.balance,balanceAfter};
  player.balance=balanceAfter;
  (state.moneyLedger||=[]).unshift(money);
  return {summary:`$${quote.amount.toLocaleString('en-US')}`,moneyId:money.id};
}

function claim(game, spin, choices, now, useFlockBonus=false) {
  const {outcome,playerId,id}=spin;
  if (outcome==='clear-smog') return require('./momentum-wheel-smog').apply(game,spin,choices,now,
    {presenceChoices:spin.presenceChoices||{},guardianChoices:spin.guardianChoices||{}});
  if (outcome==='restriction-order') return require('./momentum-wheel-restriction').apply(game,spin,choices,now,spin.presenceChoices||{});
  if (['cash','ditto','master-ball'].includes(outcome)) {
    if (choices.length) throw Error('This result requires no choices.');
    if (outcome==='cash') return cash(game,spin,now);
    if (outcome==='ditto') return {summary:grantToken(game.state,spin,'ditto-token',0,now)};
    const trainer=game.state.players.find(row=>row.id===playerId);
    const item={id:`${id}:master-ball`,catalogId:'master-ball',name:'Master Ball',type:'ITEM',
      sourceType:'momentum-wheel',sourceId:id,acquiredAt:now};
    if (game.state.players.some(row=>row.inventory?.some(entry=>entry.id===item.id)))throw Error('This Master Ball is already in inventory.');
    (trainer.inventory||=[]).push(item);
    return {summary:item.name};
  }
  if (packageSizes.has(outcome)) {
    const {count,options}=view(game.state,spin),ids=new Set(options.map(row=>row.id));
    if (choices.length!==count||new Set(choices).size!==count||choices.some(id=>!ids.has(id)))
      throw Error(`Choose ${count} different eligible Tokens.`);
    return {summary:choices.map((catalogId,index)=>grantToken(game.state,spin,catalogId,index,now)).join(', ')};
  }
  if (outcome==='next-tier') {
    const pool=nextTierPool(game.state,playerId),selected=pool.options.find(row=>row.speciesId===choices[0]);
    if (choices.length!==1||!selected) throw Error('Choose one eligible next-tier Pokémon.');
    const roll={...spin,series:game.state.series,gym:game.state.gym,sliceId:'momentum-next-tier',pokemonAcceptedAt:now,
      pokemonBatch:{tier:pool.tier,options:[selected]}};
    const grant=pokemonRewards.grant(game.state,roll,[{speciesId:selected.speciesId}],now);
    game.state=grant.state;
    const trainer=game.state.players.find(row=>row.id===playerId);
    const pokemon=game.state.pokemonRecords.find(row=>row.id===grant.patch.pokemon.id);
    require('./pokemon-acquisition-record').complete(pokemon);
    const sourceId=`vr-pokemon:${id}`;
    require('./modifier-acquisition-rewards').awardRosterEntry(game.state,trainer,pokemon,sourceId,now);
    const origin={sourceKey:`momentum-wheel:${id}:${selected.speciesId}`,sourceId,now};
    const {fightingDraw:draw,flockBonus:flock,offer}=require('./class-bonus-choice').start(game,pokemon,{...origin,useFlockBonus});
    for(const record of [pokemon,draw?.pokemon,flock?.pokemon].filter(Boolean))
      (game.state.pokemonLog||=[]).push(...(record.log||[]).map(entry=>({...entry,id:entry.id||require('node:crypto').randomUUID(),pokemonId:record.id,pokemonName:record.name,trainerId:record.trainerId})));
    return {summary:selected.name+(draw?`; Fighting Draw: ${draw.pokemon.name}`:'')+(flock?`; Flock Bonus: ${flock.pokemon.name}`:''),acquisition:{pokemonId:pokemon.id,draw,...(offer?{bonusOffer:offer}:{}),...(flock?{flock}:{})}};
  }
  if (outcome==='injection') {
    const [sliceId,pokemonId,move]=choices;
    if (choices.length!==3||!injectionTypes.some(row=>row.id===sliceId))throw Error('Choose an eligible Injection and customization.');
    const roll={id,playerId,gateId:'mastery',sliceId,sourceType:'momentum-wheel'};
    game.state=mastery.apply(game,roll,[{pokemonId,move}],now).state;
    return {summary:move};
  }
  throw Error('This Momentum Wheel result is awaiting its implementation checkpoint.');
}

module.exports={view,claim};

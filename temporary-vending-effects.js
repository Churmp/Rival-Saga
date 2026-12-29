'use strict';
// Offer resolvers used by the authoritative, staged Machine visit.
const {randomUUID,randomInt}=require('node:crypto');
const catalogue=require('./token-shop-data.js');
const training=require('./frontier-training-commands.js');
const roster=require('./temporary-action-options.js');
const identity=require('./pokemon-identity.js');
const draws=require('./temporary-offer-draws.js');
const definitions=require('./temporary-offer-data.js').vending;
const supported=Object.freeze(definitions.map(o=>o.id));
const locations=Object.freeze(['routes','ranger-base','battle-tent','pokemon-center','graveyard','bulletin-board','game-corner','department-store']);
const key=identity.teambuilderDataKey;
function eligiblePokemon(state,playerId){return roster.reassignmentPokemon(state,playerId);}
function smelterPool(){return catalogue.filter(t=>!t.disabled && !t.retired && !t.cannotPurchase && Number(t.price)>0 && Number(t.price)<=10000);}
function stakes(player) {
  return (player.inventory || []).filter(item=>{
    const definition=item.catalogId?catalogue.find(t=>t.id===item.catalogId):catalogue.find(t=>key(t.name)===key(item.name));
    return item.type==='TOKEN' && definition && !definition.disabled && !definition.retired && !definition.cannotPurchase
      && definition.price>0 && definition.price<=6000 && !item.reserved && !item.consumed && !item.temporary && item.tokenRuntimeState?.kind!=='temporaryCopy'
      && !['consumed','removed','destroyed'].includes(item.status);
  });
}
function talentOptions(s,p){return {tms:training.options(s,p,{reward:'tm'}).map(o=>o.name),moves:training.options(s,p,{reward:'move'}).map(o=>o.name)};}
function eligible(state,playerId,offerId) {
  if(!supported.includes(offerId))return false;
  if(offerId==='breach')return (state.players || []).some(p=>p.id!==playerId);
  if(offerId==='mutation')return require('./temporary-vending-mutation.js').eligible(state,playerId).length>0;
  if(offerId==='cosigned')return eligiblePokemon(state,playerId).length>=2 && (state.players || []).some(p=>p.id!==playerId);
  if(offerId==='parasite')return require('./temporary-vending-perks.js').goldPool(state).length>0 && (state.players || []).some(p=>p.id!==playerId);
  if(['redline','accelerant'].includes(offerId))return eligiblePokemon(state,playerId).length>0;
  if(offerId==='talent')return eligiblePokemon(state,playerId).some(p=>{const a=talentOptions(state,p);return a.tms.length>=2 && a.moves.length;});
  return true;
}
function prepare(state,playerId,random) {
  const offers=draws.vending(supported,id=>eligible(state,playerId,id),random);
  const owned=eligiblePokemon(state,playerId);
  return {offers,choices:{eligibleOffers:offers.filter(id=>eligible(state,playerId,id)),pokemonIds:owned.map(p=>p.id),
    mutationIds:offers.includes('mutation')?require('./temporary-vending-mutation.js').eligible(state,playerId).map(p=>p.id):[],
    talentIds:offers.includes('talent')?owned.filter(p=>{const o=talentOptions(state,p);return o.tms.length>=2 && o.moves.length;}).map(p=>p.id):[],
    stakes:stakes(state.players.find(p=>p.id===playerId)).map(t=>({id:t.id,name:t.name})),tokens:smelterPool().map(t=>({id:t.id,name:t.name,price:t.price})),locations}};
}
function outcome(game,session,offerId,random) {
  const replayKey=JSON.stringify(['vending-outcome',session.replayKey,offerId]);
  return draws.reveal(game,replayKey,()=>{
    const roll=(random || (()=>randomInt(1000000)/1000000))();
    if(!Number.isFinite(roll) || roll<0 || roll>=1)throw Error('Invalid random result.');
    return {roll};
  }).roll;
}
function grant(p,session,type,fields,now) {
  const buff={id:randomUUID(),type,duration:'permanent',status:'active',sourceName:'Vending Machine',sourceType:'location',sourceEffectId:session.id,createdAt:now,series:session.series,gym:Number(session.gym),clearable:true,...fields};
  (p.effectBuffs ||= []).push(buff);return buff;
}
function token(player,id,session,now) {
  const definition=catalogue.find(t=>t.id===id);if(!definition)throw Error('The reward Token is unavailable.');
  const item={...structuredClone(definition),id:randomUUID(),catalogId:definition.id,type:'TOKEN',source:'Vending Machine',sourceActionVisitId:session.actionVisitId,acquiredAt:now};
  (player.inventory ||= []).push(item);return item;
}
function money(state,player,amount,session,now) {
  const income=require('./cash-income').quote(state,player.id,amount);amount=income.amount;
  const balanceBefore=player.balance;player.balance+=amount;
  (state.moneyLedger ||= []).unshift({...income,id:randomUUID(),playerId:player.id,amount,direction:amount<0?'spend':'gain',sourceType:'temporary-action',sourceLabel:'Vending Machine · Mystery Sponsor',balanceBefore,balanceAfter:player.balance,actionVisitId:session.actionVisitId,series:state.series,gym:state.gym,phase:'action',timestamp:now});
}
function apply(game,player,session,c,now,random) {
  const s=game.state,offer=definitions.find(o=>o.id===c.offerId);
  if(!offer || !supported.includes(offer.id) || !session.offers.includes(offer.id) || session.selectedOfferId)throw Error('Choose an available revealed offer.');
  if(!eligible(s,player.id,offer.id))throw Error('This offer cannot currently be resolved.');
  if(c.gamble!==undefined && typeof c.gamble!=='boolean')throw Error('Choose whether to take the optional wager.');
  if(c.gamble && !['smelter','accelerant','gambit'].includes(offer.id))throw Error('This offer has no optional wager.');
  const p=['redline','talent','accelerant'].includes(offer.id)?eligiblePokemon(s,player.id).find(p=>p.id===c.pokemonId):null;
  if(['redline','talent','accelerant'].includes(offer.id) && !p)throw Error('Choose an available owned Pokémon.');
  const available=offer.id==='talent'?talentOptions(s,p):null;
  if(available && (available.tms.length<2 || !available.moves.length))throw Error('Choose a Pokémon eligible for every Talent Lottery outcome.');
  const stake=offer.id==='smelter' && c.gamble?stakes(player).find(t=>t.id===c.inventoryId):null;
  const replacement=offer.id==='smelter' && c.gamble?smelterPool().find(t=>t.id===c.tokenId):null;
  if(offer.id==='smelter' && c.gamble && (!stake || !replacement))throw Error('Choose an eligible owned stake and replacement Token.');
  if(offer.id==='gambit' && c.gamble && require('./perk-runtime').effectiveBadgePoints(game.state,player)<1)throw Error('The wager requires a Badge owned before accepting this offer.');
  if(!Number.isFinite(player.balance))throw Error('Invalid Trainer balance.');
  if(offer.id==='parasite') {
    const result=require('./temporary-vending-perks.js').apply(game,player,session,now,random);
    session.selectedOfferId=offer.id;return result;
  }
  if(offer.id==='cosigned') {
    const ids=c.pokemonIds,owned=eligiblePokemon(s,player.id);
    if(!Array.isArray(ids) || ids.length!==2 || new Set(ids).size!==2 || ids.some(id=>typeof id!=='string' || !owned.some(p=>p.id===id)))throw Error('Choose two different available owned Pokémon.');
    const rivals=s.players.filter(p=>p.id!==player.id);
    const saved=draws.reveal(game,JSON.stringify(['vending-rival',session.replayKey,offer.id]),()=>({playerId:rivals[Math.floor(outcome(game,session,offer.id,random)*rivals.length)].id}));
    if(!rivals.some(p=>p.id===saved.playerId))throw Error('The selected rival is no longer in this game.');
    ids.forEach(id=>grant(owned.find(p=>p.id===id),session,'badgeReduction',{amount:1,label:'Co-Signed Certification'},now));
    (s.temporaryVendingFollowups ||= []).push({id:randomUUID(),type:'cosigned',status:'pending',playerId:saved.playerId,sourcePlayerId:player.id,sourceSessionId:session.id,sourceActionVisitId:session.actionVisitId,series:s.series,gym:Number(s.gym),createdAt:now});
    session.selectedOfferId=offer.id;
    return {cost:0,pending:false,buffedPokemonId:ids[0],effectName:offer.name,summary:'Co-Signed Certification: two Pokémon now need 1 fewer Badge. '+rivals.find(p=>p.id===saved.playerId).name+' may certify one Pokémon.'};
  }
  if(offer.id==='mutation') {
    const result=require('./temporary-vending-mutation.js').apply(game,player,session,c,now,random);
    session.selectedOfferId=offer.id;return result;
  }
  let summary=offer.name+': ',pending=false;
  if(offer.id==='upgrade') {
    if(!locations.includes(c.locationId))throw Error('Choose a standard Action location.');
    (s.temporaryVendingEffects ||= []).push({id:randomUUID(),type:'upgrade',status:'active',playerId:player.id,locationId:c.locationId,series:s.series,gym:Number(s.gym),sourceSessionId:session.id});
    summary+='VIP visits this Gym; the selected location is unavailable next Gym.';
  } else if(offer.id==='overclock') {
    (s.temporaryVendingEffects ||= []).push({id:randomUUID(),type:'overclock',status:'active',playerId:player.id,series:s.series,gym:Number(s.gym),sourceSessionId:session.id});
    summary+='+2 Actions this Gym; −1 next Gym.';
  } else if(offer.id==='redline') {
    grant(p,session,'levelBonus',{amount:5,label:'Redline Training: +5 Levels'},now);
    (s.temporaryVendingEffects ||= []).push({id:randomUUID(),type:'redline',status:'active',playerId:player.id,pokemonId:p.id,series:s.series,gym:Number(s.gym),sourceSessionId:session.id});
    summary+=p.name+' gained 5 Levels and cannot battle this Gym.';
  } else if(offer.id==='breach') {
    session.breachOpponentIds=s.players.filter(p=>p.id!==player.id).map(p=>p.id);
    summary+='At Team Preview, inspect 2 revealed Pokémon per opponent. Each opponent may inspect 1 of yours.';
  } else if(offer.id==='sponsor') {
    const roll=outcome(game,session,offer.id,random);money(s,player,roll<.5?8000:5000,session,now);
    if(roll>=.5 && roll<.85)token(player,'extra-encounter-token',session,now);
    if(roll>=.85)player.badgePoints=Number(player.badgePoints || 0)+1;
    summary+=roll<.5?'Received $8,000.':roll<.85?'Received $5,000 and an Extra Encounter Token.':'Received $5,000 and 1 Badge.';
  } else if(offer.id==='smelter') {
    const success=c.gamble?outcome(game,session,offer.id,random)<.6:null;
    if(stake){player.inventory=player.inventory.filter(t=>t.id!==stake.id);if(success)token(player,replacement.id,session,now);}
    token(player,'reroll-token',session,now);token(player,'reroll-token',session,now);
    summary+='Received 2 Reroll Tokens.'+(stake?' '+stake.name+(success?' became '+replacement.name+'.':' was destroyed.'):' No wager.');
  } else if(offer.id==='accelerant') {
    const levels=c.gamble?(outcome(game,session,offer.id,random)<.6?7:2):4;
    grant(p,session,'levelBonus',{amount:levels,label:'Accelerant: +'+levels+' Levels'},now);
    summary+=p.name+' gained '+levels+' Levels.';
  } else if(offer.id==='gambit') {
    const gain=c.gamble?(outcome(game,session,offer.id,random)<.5?3:0):1;
    player.badgePoints=Number(player.badgePoints || 0)+gain;
    summary+=c.gamble?(gain===3?'Won: +3 Badges total.':'Lost the staked Badge; kept the guaranteed Badge. Net change: 0.'):'Received 1 Badge. No wager.';
  } else if(offer.id==='talent') {
    const roll=outcome(game,session,offer.id,random);
    grant(p,session,'levelBonus',{amount:5,label:'Talent Lottery: +5 Levels'},now);
    summary+=p.name+' gained 5 Levels. ';
    if(roll>=.5 && roll<.85){grant(p,session,'badgeReduction',{amount:1,label:'Battle Certification'},now);summary+='Battle Certification awarded.';}
    else {pending=true;session.pending={type:'vending-talent',pokemonId:p.id,reward:roll<.5?'tm':'move',count:roll<.5?2:1,choices:roll<.5?available.tms:available.moves};summary+='Choose '+(roll<.5?'2 legal TMs.':'1 legal Move Injection.');}
  }
  session.selectedOfferId=offer.id;return {cost:0,summary,pending,...(p?{buffedPokemonId:p.id,effectName:offer.name}:{})};
}
function resolveBonus(game,player,session,c,now) {
  const pending=session.pending,s=game.state;
  if(pending?.type!=='vending-talent' || session.selectedOfferId!=='talent')throw Error('No Talent Lottery choice is pending.');
  const p=eligiblePokemon(s,player.id).find(p=>p.id===pending.pokemonId),names=c.moveNames;
  if(!p || !Array.isArray(names) || names.length!==pending.count || names.some(n=>typeof n!=='string') || new Set(names.map(key)).size!==names.length)throw Error('Choose all required distinct Moves.');
  const legal=training.options(s,p,{reward:pending.reward}).map(o=>key(o.name));
  if(names.some(n=>!pending.choices.some(v=>key(v)===key(n)) || !legal.includes(key(n))))throw Error('A selected Move is no longer legal.');
  grant(p,session,'moveGrant',{mode:'specific-moves',pokemonRecordId:p.id,moveNames:[...names],label:'Talent Lottery: '+names.join(', ')},now);
  session.pending=null;return {cost:0,pending:false,buffedPokemonId:p.id,effectName:'Talent Lottery',summary:p.name+' learned '+names.join(' and ')+'.'};
}
module.exports={supported,locations,prepare,eligible,eligiblePokemon,smelterPool,stakes,talentOptions,apply,resolveBonus};

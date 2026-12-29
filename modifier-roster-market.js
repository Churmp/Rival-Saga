'use strict';
const {randomUUID}=require('node:crypto');
const active=require('./modifier-economy').active;
const definitions=require('./team-form-rules');
const identity=require('./pokemon-identity');
const ledgerRows=(state,sourceType,playerId)=> (state.moneyLedger||[]).filter(row=>row.sourceType===sourceType
  && (!playerId||row.playerId===playerId)&&row.series===state.series&&Number(row.gym)===Number(state.gym)&&!row.undone);
let evolutionCatalog;
function cash(state,player,source,sourceType,sourceLabel,gross,now,fields){
  const income=require('./cash-income').quote(state,player.id,gross);
  const balanceBefore=Number(player.balance||0),balanceAfter=balanceBefore+income.amount;
  if(!Number.isSafeInteger(balanceAfter)) throw Error('Invalid Trainer balance.');
  const row={...income,id:randomUUID(),playerId:player.id,direction:'gain',sourceType,sourceLabel,modifierInstanceId:source.id,
    series:state.series,gym:state.gym,timestamp:now,balanceBefore,balanceAfter,...fields};
  player.balance=balanceAfter;
  (state.moneyLedger||=[]).unshift(row);
  return row;
}
function buybackTerms(state,pokemon){
  const source=active(state,'buyback-program');
  if(!source) throw Error('Buyback Program is unavailable this Gym.');
  // Loan Shark bars Graveyard sacrifice only. Buyback is a recoverable release.
  if((pokemon.rosterType||'Active')!=='Active'||pokemon.temporarySpeciesOverlay?.status==='active') throw Error('Choose an eligible evolved Active roster Pokémon.');
  const uses=ledgerRows(state,'modifier-buyback',pokemon.trainerId);
  if(uses.length>=2||uses.some(row=>row.pokemonId===pokemon.id)) throw Error('Buyback allows two different Pokémon per Trainer this Gym.');
  const name=pokemon.currentSpecies||pokemon.name;
  evolutionCatalog ||= definitions.createCatalog(require('./pokemon-build-data'),{key:identity.teambuilderDataKey,apiName:identity.normalizePokemonApiName,displayName:String});
  if(!evolutionCatalog.teambuilderSpeciesByName(name)?.evolvesFrom) throw Error('Buyback requires an evolved Pokémon.');
  const map=definitions.buildTierMap({...require('./pokemon-balance-tiers'),overrides:state.pokemonTierOverrides||{},
    key:identity.getPokemonIndexKey,normalizeName:identity.normalizePokemonName,displayName:String});
  const tier=definitions.tierIndex(map[identity.getPokemonIndexKey(name)]?.balanceTier);
  const baseline=definitions.tierIndex('Safari');
  if(tier<definitions.tierIndex('LC Elite')) throw Error('This Pokémon has no eligible Buyback tier.');
  return {source,type:'modifier-buyback',label:'Buyback Program',gross:1000+500*Math.max(0,tier-baseline),fields:{pokemonId:pokemon.id}};
}
function releaseTerms(state,pokemon,kind){
  if(kind==='buyback')return buybackTerms(state,pokemon);
  if(kind!=='catch-release')throw Error('Unknown release source.');
  const offer = require('./modifier-action-rules').catchReleaseOffer(state, pokemon);
  if (!offer) throw Error('This Pokémon has no current Catch & Release offer.');
  return {source:{id:offer.modifierId},type:'modifier-catch-release',label:'Catch & Release',gross:1000,fields:{pokemonId:pokemon.id,acquisitionId:offer.acquisitionId,phase:offer.phase}};
}
function payRelease(state,pokemon,terms,now){return cash(state,state.players.find(p=>p.id===pokemon.trainerId),terms.source,terms.type,terms.label,terms.gross,now,terms.fields);}
const buyback=(s,p,now)=>payRelease(s,p,releaseTerms(s,p,'buyback'),now);
const catchRelease=(s,p,now)=>payRelease(s,p,releaseTerms(s,p,'catch-release'),now);
function tradeAwards(state,trade,offered,requested,now){
  const source=active(state,'trading-season');
  if(!source||![...offered.selected,...requested.selected].some(row=>row.kind==='pokemon')) return [];
  return [offered.from,offered.to].filter(player=>!ledgerRows(state,'modifier-trading-season',player.id).length)
    .map(player=>cash(state,player,source,'modifier-trading-season','Trading Season',1000,now,{transactionId:trade.id,phase:trade.phase}));
}
module.exports={releaseTerms,payRelease,buyback,catchRelease,tradeAwards};

"use strict";
const {randomUUID,randomInt}=require('node:crypto');
const {isDeepStrictEqual:equal}=require('node:util');
const data=require('./pokemon-build-data.js'), pools=require('./silph-data.js'), policy=require('./encounter-customization-rules.js');
const effects=require('./token-control-effects.js'), identity=require('./pokemon-identity.js'), tiers=require('./pokemon-balance-tiers.js'),forms=require('./team-form-rules.js');
const offers=require('./frontier-training-data.js'), timing=require('./provisional-declaration-runtime.js');
const key=policy.key;
function options(state,pokemon,offer,category) {
  const name=pokemon.currentSpecies||pokemon.name;
  const species=data.pokemon[identity.normalizePokemonApiName(name)]||data.pokemon[key(name)]||{};
  const map=forms.buildTierMap({...tiers,overrides:state.pokemonTierOverrides||{},key:identity.getPokemonIndexKey,normalizeName:identity.normalizePokemonName,displayName:v=>String(v)});
  const tier=key(pokemon.naturalTier||map[identity.getPokemonIndexKey(name)]?.balanceTier);
  const apex=['safari','safarielite','poke','pokeelite'].includes(tier);
  if(offer.reward==='tm') return [...new Set(species.tmMoves||[])].map(name=>({kind:'move',name}));
  const abilities=pools.abilities.filter(n=>policy.allowed('ability',n,apex,effects.customizationLegality)).map(name=>({kind:'ability',name}));
  let moves=pools.moves.filter(n=>policy.allowed('move',n,apex,effects.customizationLegality)).map(name=>({kind:'move',name}));
  if(offer.id==='move-research') {
    if(!['Physical','Special','Status'].includes(category))throw Error('Choose Physical, Special or Status for Move Research.');
    moves=moves.filter(m=>data.moves[identity.teambuilderDataKey(m.name)]?.category===category);
  }
  if(offer.reward==='stab')moves=moves.filter(m=>(species.types||[]).includes(data.moves[identity.teambuilderDataKey(m.name)]?.type));
  return offer.reward==='silph'?{abilities,moves}:offer.reward==='ability'?abilities:moves;
}
function sample(pool,count){const copy=[...pool],out=[];while(copy.length&&out.length<count)out.push(copy.splice(randomInt(copy.length),1)[0]);return out;}
function rewardOptions(game,session,pokemon,offer,category,reroll=false) {
  const pool=options(game.state,pokemon,offer,category);
  if(!offer.researchChoices&&offer.reward!=='silph')return pool;
  const replayKey=JSON.stringify([game.frontierVisitReplayKeys?.[session.id]||session.id,pokemon.id,offer.id,category||'',reroll]);
  const cache=game.frontierResearchReplay||={};
  const fingerprint=JSON.stringify(pool);
  if(cache[replayKey]) {if(cache[replayKey].fingerprint!==fingerprint)throw Error('The saved Research pool changed; restore its original eligibility before replaying.');return structuredClone(cache[replayKey].options);}
  const result=offer.reward==='silph'?[...sample(pool.abilities,2),...sample(pool.moves,4)]:sample(pool,offer.researchChoices);
  if(result.length!==(offer.reward==='silph'?6:offer.researchChoices))throw Error('Not enough legal Research choices are available.');
  cache[replayKey]={fingerprint,options:structuredClone(result)};return result;
}
function apply(game,c,now) {
  const s=game.state,player=s.players.find(p=>p.id===c.playerId),session=(s.actionServiceSessions||[]).find(v=>v.locationId==='battle-tent'&&v.playerId===c.playerId&&v.series===s.series&&Number(v.gym)===Number(s.gym)&&v.status==='active');
  const operation=timing.actionDecisionContext(s).operation;
  const pokemon=s.pokemonRecords?.find(p=>p.id===session?.battleReadyPokemonId&&p.trainerId===c.playerId&&(p.rosterType||'Active')==='Active'&&!['Released','Removed'].includes(p.status)&&!p.breederStatus?.status&&!p.dragonDenStatus?.status);
  if(!session||!pokemon||operation?.linkedFeatureSessionId!==session.id||operation.playerId!==player.id)throw Error('Choose your available Frontier Pokémon in the active visit.');
  const beforeSession=structuredClone(session),beforePokemon=structuredClone(pokemon),beforePlayer={balance:player.balance,badgePoints:player.badgePoints};
  const ledger=[];
  const effect=(type,fields)=>{(pokemon.effectBuffs||=[]).push({id:randomUUID(),type,status:'active',sourceType:'location',sourceEffectId:session.id,sourceName:'Battle Frontier',clearable:true,
    duration:'permanent',series:s.series,gym:s.gym,createdAt:now,...fields});};
  let item;
  if(c.command==='purchase') {
    const offer=offers.find(o=>o.id===c.offerId);
    if(!offer||!session.offers.includes(offer.id)||session.pending||session.purchases.some(p=>p.offerId===offer.id))throw Error('This training offer is unavailable.');
    const choices=offer.reward?rewardOptions(game,session,pokemon,offer,c.category):[];
    if(offer.reward&&!choices.length)throw Error('No legal reward is available.');
    const credit=c.useCredit?Math.min(offer.price,session.trainingCredit):0,price=require('./modifier-economy').actionPrice(s,offer.price-credit),paid=price.finalPrice;
    if(!Number.isFinite(credit)||credit<0||!Number.isFinite(player.balance)||player.balance<paid)throw Error('Insufficient funds or invalid training credit.');
    const before=player.balance;player.balance-=paid;
    if(credit)session.trainingCredit=session.trainingAccount?session.trainingCredit-credit:0;
    const row={id:randomUUID(),playerId:player.id,amount:-paid,direction:'spend',sourceType:'battle-frontier',sourceLabel:offer.name,actionVisitId:session.actionVisitId,
      series:s.series,gym:s.gym,phase:'action',timestamp:now,balanceBefore:before,balanceAfter:player.balance,gymModifierIds:price.modifierIds,gymModifierAdjustment:price.modifierAdjustment};
    (s.moneyLedger||=[]).unshift(row);ledger.push(row);
    session.purchases.push({offerId:offer.id,name:offer.name,pokemonIds:offer.targets?[pokemon.id]:[],paid,credit,ledgerEntryId:row.id,...price});
    if(offer.badge)player.badgePoints=Number(player.badgePoints||0)+1;
    if(offer.levels)effect('levelBonus',{amount:offer.levels,label:'+3 Levels'});
    if(offer.effect)effect(offer.effect,{amount:1,label:offer.name});
    if(choices.length)session.pending={offerId:offer.id,choices:[{pokemonId:pokemon.id,pokemonName:pokemon.name,options:choices}],...(offer.researchChoices?{category:c.category||'',rerollUsed:false}:{})};
    item=`${offer.name}: ${offer.targets?pokemon.name:'+1 Badge'}`;session.results.push(item);
  } else if(c.command==='reroll') {
    if(session.pending?.offerId!=='ability-research'||session.pending.rerollUsed)throw Error('The free Ability Research reroll is unavailable.');
    const offer=offers.find(o=>o.id==='ability-research');
    session.pending.choices=[{pokemonId:pokemon.id,pokemonName:pokemon.name,options:rewardOptions(game,session,pokemon,offer,'',true)}];
    session.pending.rerollUsed=true;item='Ability Research: used the free full-selection reroll';session.results.push(item);
  } else {
    const pending=session.pending,offer=offers.find(o=>o.id===pending?.offerId);
    if(!offer||pending.choices.length!==1||pending.choices[0].pokemonId!==pokemon.id||!Number.isInteger(c.choiceIndex))throw Error('Choose the pending reward for this Pokémon.');
    const selected=pending.choices[0].options[c.choiceIndex];if(!selected)throw Error('Unknown reward choice.');
    const legal=options(s,pokemon,offer,pending.category);const list=Array.isArray(legal)?legal:[...legal.abilities,...legal.moves];
    if(!list.some(o=>o.kind===selected.kind&&key(o.name)===key(selected.name)))throw Error('This reward is no longer legal.');
    effect(selected.kind==='ability'?'abilityGrant':'moveGrant',{duration:offer.temporary?'gym':'permanent',label:`${offer.name}: ${selected.name}`,
      ...(selected.kind==='ability'?{abilityName:selected.name}:{mode:'specific-moves',moveNames:[selected.name],pokemonRecordId:pokemon.id,sourceLabel:offer.name})});
    item=`${pokemon.name}: ${selected.name}${offer.temporary?' (this Gym)':' (permanent)'}`;session.results.push(item);session.pending=null;
  }
  const id=randomUUID();
  (s.log||=[]).unshift({id,playerId:player.id,player:player.name,action:'pokemon',category:'action',type:'frontier-command',item,series:s.series,gym:s.gym,phase:'action',timestamp:now,
    actionServiceSessionId:session.id,actionVisitId:session.actionVisitId,undoable:true,undoData:{actionType:'undoFrontierTraining',playerId:player.id}});
  (game.undoFoundation||={decisions:[],requests:[],receipts:[]}).decisions.push({id,type:'undoFrontierTraining',playerId:player.id,sessionId:session.id,pokemonId:pokemon.id,
    series:s.series,gym:s.gym,phaseState:structuredClone(s.phaseState),status:'available',beforeSession,afterSession:structuredClone(session),beforePokemon,afterPokemon:structuredClone(pokemon),
    beforePlayer,afterPlayer:{balance:player.balance,badgePoints:player.badgePoints},ledger});
}
const resources=p=>JSON.stringify({balance:p?.balance,badgePoints:p?.badgePoints});
function reason(game,d){return !equal(game.state.actionServiceSessions?.find(s=>s.id===d.sessionId),d.afterSession)
  ||!equal(game.state.pokemonRecords?.find(p=>p.id===d.pokemonId),d.afterPokemon)
  ||resources(game.state.players.find(p=>p.id===d.playerId))!==resources(d.afterPlayer)
  ||d.ledger.some(l=>!equal(game.state.moneyLedger?.find(row=>row.id===l.id),l))?'Undo later training, Pokémon or balance changes first.':'';}
function reverse(game,d){
  game.state.actionServiceSessions[game.state.actionServiceSessions.findIndex(s=>s.id===d.sessionId)]=structuredClone(d.beforeSession);
  game.state.pokemonRecords[game.state.pokemonRecords.findIndex(p=>p.id===d.pokemonId)]=structuredClone(d.beforePokemon);
  const p=game.state.players.find(p=>p.id===d.playerId);for(const k of ['balance','badgePoints']){if(Object.hasOwn(d.beforePlayer,k))p[k]=d.beforePlayer[k];else delete p[k];}
  const ids=new Set(d.ledger.map(l=>l.id));game.state.moneyLedger=(game.state.moneyLedger||[]).filter(l=>!ids.has(l.id));
}
module.exports={apply,reason,reverse,options};

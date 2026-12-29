'use strict';
const {randomUUID}=require('node:crypto');
const offers=require('./temporary-offer-data.js').dragons;
const training=require('./frontier-training-commands.js');
const options=require('./temporary-action-options.js');
const effects=require('./token-control-effects.js');
const identity=require('./pokemon-identity.js');
const data=require('./pokemon-build-data.js');
const releases=require('./roster-commands.js');
const draws=require('./temporary-offer-draws.js');
const delayed=require('./temporary-delayed-rewards.js');
const key=identity.teambuilderDataKey;
function recipients(s,id){return options.reassignmentPokemon(s,id).filter(p=>(p.rosterType || 'Active')==='Active');}
function choices(s,p,now) {
  const list=reward=>training.options(s,p,{reward}).map(o=>o.name);
  const moves=list('move'),abilities=list('ability'),tms=list('tm'),stab=list('stab');
  const donors=options.estatePokemon(s,p.trainerId).filter(d=>!require('./perk-runtime').linkedAssignment(s,d.id)&&d.id!==p.id && !releases.referenced(s.teambuilder,d.id,s) && !releases.referenced(s.battleTeams?.[`${s.series}:G${s.gym}`],d.id,s)).map(d=>{
    const species=data.pokemon[identity.normalizePokemonApiName(d.currentSpecies || d.name)] || data.pokemon[key(d.currentSpecies || d.name)];
    if(!species)return null;
    const capture=require('./inheritance-capture.js').capture(s,d,species,now);
    const candidate={...d,effectBuffs:[{type:'inheritance',duration:'permanent',status:'active',...capture}]};
    const context=require('./team-rule-context.js').pokemonRules({...s,pokemonRecords:[...(s.pokemonRecords || []).filter(p=>p.id!==d.id),candidate]},candidate,effects,{series:s.series,gym:Number(s.gym),seriesOrder:delayed.order,keyForSpecies:identity.pokemonRuleKey});
    const inherited=context.effectBuffs.find(b=>b.type==='inheritance');
    return {id:d.id,name:options.pokemonLabel(d,s.pokemonRecords.filter(p=>p.trainerId===d.trainerId)),moves:(inherited?.moveNames || []).filter(n=>moves.some(m=>key(m)===key(n))),abilities:(inherited?.abilityNames || []).filter(n=>abilities.some(a=>key(a)===key(n)))};
  }).filter(Boolean);
  return {moves,abilities,tms,stab,donors};
}
function legal(s,p,offer,choices) {
  // Voluntary Trial by Fire applies a personal Restrict, not an opposing effect.
  const player=s.players.find(v=>v.id===p.trainerId);
  return Number(player.balance)>=offer.cost && (!offer.tms || choices.tms.length>=offer.tms)
    && (!offer.move || choices.moves.length) && (!offer.stab || choices.stab.length) && (!offer.ability || choices.abilities.length)
    && (!offer.donor || choices.donors.some(d=>d.moves.length && (!offer.donorAbility || d.abilities.length)))
    && (!offer.delayed || !effects.pokemonHasRestrictImmunity(s,p,{series:s.series,gym:Number(s.gym)}));
}
function prepare(s,playerId,random,now) {
  const roster=recipients(s,playerId);
  if(!roster.length)throw Error('Dragon’s Den needs an available active-roster Pokémon.');
  const pools=roster.map(p=>{const c=choices(s,p,now);return {p,choices:c,offers:offers.filter(o=>legal(s,p,o,c)).map(o=>o.id)};});
  if(pools.some(p=>p.offers.length<3))throw Error('Every possible recipient needs at least three affordable, legal Dragon Deals before entering.');
  const selected=draws.sample(pools,1,random)[0];
  return {pokemonId:selected.p.id,pokemonName:selected.p.name,offers:draws.sample(selected.offers,3,random),choices:selected.choices};
}
function resolve(game,player,session,c,now) {
  const s=game.state,p=recipients(s,player.id).find(p=>p.id===session.pokemonId),offer=offers.find(o=>o.id===c.offerId);
  if(!p || !offer || !session.offers.includes(offer.id))throw Error('Choose one revealed Deal for the fixed recipient.');
  const available=choices(s,p,now);
  if(!legal(s,p,offer,available))throw Error('This Deal is no longer legal or affordable.');
  const names=Array.isArray(c.moveNames)?c.moveNames:[];
  const count=(offer.tms || 0)+(offer.move || offer.stab || offer.donorMove?1:0);
  if(names.length!==count || names.some(n=>typeof n!=='string') || new Set(names.map(key)).size!==names.length)throw Error('Choose the required distinct Moves.');
  const donor=offer.donor?available.donors.find(d=>d.id===c.donorId):null;
  if(offer.donor && !donor)throw Error('Choose another available owned donor.');
  for(let i=0;i<names.length;i++) {
    const pool=i<(offer.tms || 0)?available.tms:offer.stab?available.stab:offer.donorMove?donor.moves:available.moves;
    if(!pool.some(n=>key(n)===key(names[i])))throw Error('A selected Move is not legal for this Deal.');
  }
  if((offer.ability || offer.donorAbility) && !(offer.donorAbility?donor.abilities:available.abilities).some(n=>key(n)===key(c.abilityName)))throw Error('Choose a legal Ability.');
  const buffs=[];
  const buff=(type,fields)=>buffs.push({id:randomUUID(),type,duration:'permanent',status:'active',sourceName:"Dragon's Den",sourceType:'location',sourceEffectId:session.id,createdAt:now,series:s.series,gym:Number(s.gym),clearable:true,...fields});
  if(offer.levels)buff('levelBonus',{amount:offer.levels,label:`+${offer.levels} Levels`});
  if(offer.certification)buff('badgeReduction',{amount:offer.certification,label:'Battle Certification'});
  if(names.length)buff('moveGrant',{mode:'specific-moves',pokemonRecordId:p.id,moveNames:names,
    ...(offer.tms?{standardMoveNames:names.slice(0,offer.tms)}:{}),label:offer.name+': '+names.join(', ')});
  if(offer.ability || offer.donorAbility)buff('abilityGrant',{abilityName:c.abilityName,label:offer.name+': '+c.abilityName});
  const seriesOrder=s.seriesOrder?.includes(s.series)?s.seriesOrder:delayed.order;
  const opts={series:s.series,gym:Number(s.gym),phase:'action',seriesOrder,keyForSpecies:identity.pokemonRuleKey,now,makeId:()=>randomUUID()};
  if(offer.delayed) {
    const position=seriesOrder.indexOf(s.series)*9+Number(s.gym)-1+2;
    const dueSeries=seriesOrder[Math.floor(position/9)] || '',dueGym=position%9+1;
    effects.createInstanceRestriction(s,{targetPokemonId:p.id,sourceType:'location',sourceName:"Dragon's Den",sourceEffectId:session.id,duration:'2 Gyms',durationGyms:2},opts);
    (s.temporaryDelayedRewards ||= []).push({id:randomUUID(),sourceEffectId:session.id,status:'pending',playerId:player.id,pokemonId:p.id,startsAtSeries:s.series,startsAtGym:Number(s.gym),dueSeries,dueGym,badges:offer.badge,buffs});
  } else {
    (p.effectBuffs ||= []).push(...buffs);player.badgePoints=Number(player.badgePoints || 0)+Number(offer.badge || 0);
  }
  if(offer.penalty)effects.createStatus(s,{type:'dragon-badge-penalty',name:'Devil’s Bargain',sourceType:'location',sourceName:"Dragon's Den",targetPokemonId:p.id,applicationScope:'rosterInstance',duration:'permanent',sourceEffectId:session.id,payload:{badgeRequirementIncrease:1}},opts);
  if(offer.rage)effects.resolveRageCandyBar(s,{targetPokemonId:p.id,requiredOwnerPlayerId:player.id,sourceEffectId:session.id,actorPlayerId:player.id},opts);
  if(donor) {
    const d=s.pokemonRecords.find(p=>p.id===donor.id);
    Object.assign(d,{status:'Released',rosterType:'Released',rosterStatus:'released',releasedSeries:s.series,releasedGym:Number(s.gym),releasedAt:now,releasedByEffectId:session.id,releaseReason:'Roster release'});
    (d.log ||= []).unshift({id:randomUUID(),action:'Released',notes:offer.name+' donor for '+p.name,series:s.series,gym:s.gym,timestamp:now});
    require('./team-rule-context.js').syncOwnershipLists(s,player.id);
  }
  const entry={id:randomUUID(),pokemonId:p.id,trainerId:player.id,action:offer.name,notes:offer.description,series:s.series,gym:s.gym,timestamp:now};
  (p.log ||= []).unshift(entry);(s.pokemonLog ||= []).unshift(entry);
  return {cost:offer.cost,releasedPokemonId:donor?.id,...(!offer.delayed&&buffs.length?{buffedPokemonId:p.id,effectName:offer.name}:{}),summary:p.name+': '+offer.name+'. '+offer.description};
}
module.exports={prepare,resolve,choices,legal};

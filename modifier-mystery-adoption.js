'use strict';
const forms = require('./team-form-rules');
const identity = require('./pokemon-identity');
const duplicates = require('./random-acquisition-pool');
const acquisition = require('./versions/next-action-phase/implementation/route-pokemon-acquisition');
const {Dex} = require('pokemon-showdown');

function catalogFor(state){
  const tiers = forms.buildTierMap({...require('./pokemon-balance-tiers'), overrides:state.pokemonTierOverrides||{},
    key:identity.getPokemonIndexKey, normalizeName:identity.normalizePokemonName, displayName:String});
  return Object.values(tiers);
}
function eligibleFor(state,player){
  const cap=forms.personalNaturalTier(state,player.id),owned=new Set(duplicates.owned(state,player.id).map(duplicates.key));
  return row=>forms.atOrBelow(row.balanceTier,cap)&&!owned.has(duplicates.key(row.displayName))
    &&Dex.species.get(identity.normalizePokemonApiName(row.displayName)).exists
    &&!require('./pokemon-acquisition-rules').isBattleOnly(row.displayName);
}
function available(state){
  const catalog=catalogFor(state);
  return state.players.every(player=>catalog.some(eligibleFor(state,player)));
}
function selections(state,draw,previous,selectedNames){
  if (!state.players?.length || state.players.some(p=>!p.id) || new Set(state.players.map(p=>p.id)).size!==state.players.length) throw Error('Mystery Adoption requires unique Trainer seats.');
  const catalog=catalogFor(state);
  return state.players.map(player=>{
    const pool=catalog.filter(eligibleFor(state,player));
    if (!pool.length) throw Error('No eligible unowned Pokémon remains for '+player.name+'.');
    const saved=previous?.adoptions?.find(row=>row.pokemon.trainerId===player.id);
    const selectedName=selectedNames?.get(player.id)??saved?.pokemon.name??previous?.pendingNames?.[player.id];
    const selected=selectedNames||saved||selectedName ? pool.find(row=>row.displayName===selectedName) : pool[draw(pool.length)];
    if (!selected) throw Error('Restore the eligibility of the saved adoption before replaying it.');
    return selected;
  });
}
function drawSelections(state,draw){
  return selections(state,draw).map((row,i)=>({playerId:state.players[i].id,name:row.displayName}));
}
function pool(state,playerId){
  const player=state.players.find(p=>p.id===playerId);
  return catalogFor(state).filter(eligibleFor(state,player)).map(row=>({id:duplicates.key(row.displayName),name:row.displayName}));
}
function grantChoice(game,trigger,chosen,now){
  const state=game.state,player=state.players.find(p=>p.id===trigger.playerId);
  const selected=catalogFor(state).find(r=>r.displayName===chosen.name&&eligibleFor(state,player)(r));
  if(!selected)throw Error('Restore the original Mystery Adoption pool.');
  const {pokemon,bounty}=awardPokemon(state,player,{id:trigger.instanceId,modifierId:'mystery-adoption'},selected,trigger.sourceId,now);
  return {pokemon:structuredClone(pokemon),payments:bounty};
}
function awardPokemon(state,player,instance,selected,acquisitionId,now){
  const revision={displayName:selected.displayName,speciesId:duplicates.key(selected.displayName),
    battleTier:{id:selected.balanceTier,label:selected.balanceTierLabel}};
  const {pokemon}=acquisition.createCanonicalRoutePokemonRecord({players:[player]},{
    playerId:player.id,seriesId:state.series,routeNumber:Number(state.gym),acquisitionId,revision,now});
  if ((state.pokemonRecords||[]).some(p=>p.id===pokemon.id)) throw Error('This adoption already exists on the roster.');
  require('./pokemon-acquisition-record').complete(pokemon);
  pokemon.source='Mystery Adoption';
  pokemon.log=[{action:'Mystery Adoption',series:state.series,gym:Number(state.gym),notes:'Adopted '+pokemon.name+'.',timestamp:now}];
  pokemon.acquisitionMetadata={acquisitionId,sourceType:'gym-modifier',modifierId:instance.modifierId,instanceId:instance.id};
  (state.pokemonRecords ||= []).push(pokemon);
  (player.pokemonIds ||= []).push(pokemon.id);
  (player.pokemon ||= []).push(pokemon.name);
  const bounty=require('./modifier-acquisition-rewards').awardRosterEntry(state,player,pokemon,acquisitionId,now);
  return {pokemon,bounty};
}
function apply(state, instance, previous, draw, now, selectedNames, game={state}) {
  const before={state:{...state,pokemonRecords:[...(state.pokemonRecords||[])]}};
  const selectedSpecies=selections(state,draw,previous,selectedNames);
  const queue=[];
  instance.adoptions=[];
  for (const [index,player] of state.players.entries()) {
    const selected=selectedSpecies[index];
    const acquisitionId=instance.id+':'+player.id;
    // Roulette fixes the Modifier. The adoption is still the recipient's roll.
    if(require('./perk-lucky-break').availableForPlayer(state,player.id)&&pool(state,player.id).length>1){
      (instance.pendingNames||={})[player.id]=selected.displayName;
      queue.push({adoption:true,instanceId:instance.id,playerId:player.id,sourceId:acquisitionId,
        sourceKey:['mystery-adoption',instance.id],name:selected.displayName});
      continue;
    }
    const {pokemon,bounty}=awardPokemon(state,player,instance,selected,acquisitionId,now);
    const fightingDraw=require('./class-fighting-draw').award(game,pokemon,{sourceKey:'mystery-adoption:'+acquisitionId,sourceId:acquisitionId,now});
    if(fightingDraw)bounty.push(...fightingDraw.payments);
    instance.adoptions.push({pokemon:structuredClone(pokemon),...(bounty.length?{bounty}:{}),...(fightingDraw?{fightingDraw}:{})});
  }
  require('./acquisition-history').record(before,{...game,state},'mystery-adoption',instance);
  if(queue.length){
    if(require('./class-bonus-choice').pending(state))throw Error('Finish the pending Pokémon bonus first.');
    const offer=require('./class-bonus-roll').advance(game,queue,now,[]);
    instance.bonusRoot={id:require('node:crypto').randomUUID()};
    require('./class-bonus-choice').attach(game,instance.bonusRoot,offer,now);
  }
}

function reverse(state,instance,game={state}) {
  if(instance.bonusRoot)require('./class-bonus-choice').reverse(game,instance.bonusRoot);
  if(instance.acquisitionBatch)require('./acquisition-history').restore({...game,state},instance);
  for (const award of instance.adoptions) {
    const reason=require('./class-fighting-draw').reason(game,award.fightingDraw,{payments:false})||require('./modifier-acquisition-rewards').undoReason(state,award.bounty);
    if (reason) throw Error(reason);
    if(!require('node:util').isDeepStrictEqual(state.pokemonRecords.find(p=>p.id===award.pokemon.id),award.pokemon))throw Error('Reverse later changes to the adopted Pokémon first.');
    if([state.teambuilder,state.battleTeams,state.previousBattleTeams,game.serverLockedTeams].some(view=>require('./team-rule-context').selectionReferencesPokemon(view,award.pokemon.id)))throw Error('Remove the adopted Pokémon from team selections first.');
    const player=state.players.find(row=>row.id===award.pokemon.trainerId);
    const idIndex=player?.pokemonIds?.indexOf(award.pokemon.id), nameIndex=player?.pokemon?.lastIndexOf(award.pokemon.name);
    if (!(idIndex>=0 && nameIndex>=0)) throw Error('Restore the adopted Pokémon to its original roster first.');
    require('./modifier-acquisition-rewards').reverse(state,award.bounty);
    require('./class-fighting-draw').reverse(game,award.fightingDraw,{payments:false});
    state.pokemonRecords=state.pokemonRecords.filter(p=>p.id!==award.pokemon.id);
    require('./team-rule-context').syncOwnershipLists(state,player.id);
  }
}
// Isolate the collections changed by a multi-seat adoption until every grant or inverse succeeds.
function stage(state){
  return {...state,players:state.players.map(player=>({...player,
    ...(player.pokemonIds?{pokemonIds:[...player.pokemonIds]}:{}),...(player.pokemon?{pokemon:[...player.pokemon]}:{})})),
    pokemonRecords:[...(state.pokemonRecords||[])],moneyLedger:[...(state.moneyLedger||[])]};
}
function commit(state,staged){
  if(staged.rosterAcquisitions)state.rosterAcquisitions=staged.rosterAcquisitions;else delete state.rosterAcquisitions;
  state.players=staged.players;
  state.pokemonRecords=staged.pokemonRecords;
  if(staged.moneyLedger?.length||Object.hasOwn(state,'moneyLedger'))state.moneyLedger=staged.moneyLedger||[];
}
module.exports={apply,reverse,available,stage,commit,drawSelections,pool,grantChoice};

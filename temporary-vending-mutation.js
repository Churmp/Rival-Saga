'use strict';
const {randomInt,randomUUID}=require('node:crypto');
const forms=require('./team-form-rules.js'),identity=require('./pokemon-identity.js'),data=require('./pokemon-build-data.js');
const context=require('./team-rule-context.js'),effects=require('./token-control-effects.js'),draws=require('./temporary-offer-draws.js');
const catalog=forms.createCatalog(data,{key:identity.teambuilderDataKey,apiName:identity.normalizePokemonApiName,displayName:String});
function tierMap(state) {
  return forms.buildTierMap({...require('./pokemon-balance-tiers.js'),overrides:state.pokemonTierOverrides || {},
    key:identity.getPokemonIndexKey,normalizeName:identity.normalizePokemonName,displayName:String});
}
function targetTier(tier,roll) {
  if(forms.tierIndex(tier)<0 || !Number.isFinite(roll) || roll<0 || roll>=1)throw Error('Mutation needs a known Battle Tier and valid roll.');
  return forms.tierName(forms.tierIndex(tier)+(roll<.45?0:roll<.85?1:2));
}
function pool(state,tier,map=tierMap(state)) {
  const sequence=state.seriesOrder || ['Kanto','Johto','Hoenn','Sinnoh','Unova','Kalos','Alola','Galar','Paldea'];
  const options={state,series:state.series,gym:Number(state.gym),phase:'action',seriesOrder:sequence,keyForSpecies:identity.pokemonRuleKey};
  const groups=new Map();
  for(const entry of Object.values(map).sort((a,b)=>a.displayName.localeCompare(b.displayName))) {
    if(forms.tierIndex(entry.balanceTier)!==forms.tierIndex(tier)
      || context.globalRule(state,entry.displayName,identity,sequence)?.status==='Banned'
      || context.activeStatuses(state,{pokemonNameKey:identity.pokemonRuleKey(entry.displayName),type:'ban'},effects,options).length)continue;
    const nameKey=identity.normalizePokemonName(entry.displayName);
    const group=/^basculin-(redblue|bluered|red|blue|white-stripe|white-striped)$/.test(nameKey)?'basculin':nameKey;
    if(!groups.has(group))groups.set(group,[]);
    groups.get(group).push(entry);
  }
  return [...groups.values()];
}
function eligible(state,playerId,game={state}) {
  const map=tierMap(state),gymKey=`${state.series}:G${Number(state.gym)}`,referenced=require('./roster-commands.js').referenced;
  return require('./temporary-action-options.js').reassignmentPokemon(state,playerId).filter(p=>{
    if(p.temporarySpeciesOverlay?.status==='active' || [state.teambuilder,state.battleTeams?.[gymKey],game.serverLockedTeams?.[gymKey]].some(v=>referenced(v,p.id,state)))return false;
    const tier=map[identity.getPokemonIndexKey(p.currentSpecies || p.name)]?.balanceTier;
    return forms.tierIndex(tier)>=0 && [0,.45,.85].every(roll=>pool(state,targetTier(tier,roll),map).length);
  });
}
function apply(game,player,session,command,now,random=()=>randomInt(1000000)/1000000) {
  const s=game.state,p=eligible(s,player.id,game).find(p=>p.id===command.pokemonId);
  if(!p)throw Error('Choose an available owned Pokémon outside current team selections.');
  const map=tierMap(s),previous=p.currentSpecies || p.name,fromTier=map[identity.getPokemonIndexKey(previous)].balanceTier;
  const rolls=draws.reveal(game,JSON.stringify(['vending-mutation',session.replayKey]),()=>{
    const values=Array.from({length:3},()=>random());
    if(values.some(v=>!Number.isFinite(v) || v<0 || v>=1))throw Error('Invalid Mutation roll.');
    return values;
  });
  const tier=targetTier(fromTier,rolls[0]),groups=pool(s,tier,map),group=groups[Math.floor(rolls[1]*groups.length)],rolled=group[Math.floor(rolls[2]*group.length)];
  // Match the existing species-reroll acquisition policy: receive the evolution
  // root, retaining a branch lock when the rolled evolved species requires one.
  const obtained=catalog.teambuilderSpeciesByName(rolled.displayName),root=obtained?catalog.teambuilderEvolutionRoot(obtained):null;
  const received=root?.name || rolled.displayName,obtainedName=obtained?.name || rolled.displayName;
  const path=obtained?catalog.teambuilderEvolutionPathEntries(received,obtainedName):[];
  const locked=Boolean(obtained && identity.teambuilderDataKey(received)!==identity.teambuilderDataKey(obtainedName) && catalog.teambuilderEvolutionLineHasBranchOnPath(path));
  const speciesId=entry=>entry?catalog.teambuilderEvolutionEntryKey(entry):identity.normalizePokemonApiName(rolled.displayName);
  Object.assign(p,{name:received,baseSpecies:received,currentSpecies:received,currentEvolutionStage:catalog.teambuilderEvolutionStageIndex(received),evolutionLineId:catalog.teambuilderEvolutionLineId(received),
    acquiredSpeciesId:speciesId(obtained),acquiredSpeciesName:obtainedName,rosterSpeciesId:speciesId(root),rosterSpeciesName:received,
    seriesEvolutionLockSpeciesId:locked?speciesId(obtained):'',seriesEvolutionLockSpeciesName:locked?obtainedName:'',seriesEvolutionLockSeriesId:locked?s.series:'',seriesEvolutionLockCreatedAt:locked?now:'',
    seriesStartSpecies:received,resetsToSpecies:received,ruleStatus:'Normal',spriteUrl:'',chosenSpriteKey:identity.normalizePokemonApiName(received),
    source:'Mutation Capsule',sourceTier:tier.toLowerCase().replace(/ elite$/,'').replace(/ /g,'-'),acquisitionTier:tier.toLowerCase().replace(/ elite$/,'').replace(/ /g,'-'),
    gameCornerMetadata:{battleTier:rolled.balanceTier,battleTierLabel:tier,displayName:rolled.displayName}});
  const entry={id:randomUUID(),pokemonId:p.id,pokemonName:p.name,trainerId:p.trainerId,action:'Mutation Capsule',series:s.series,gym:Number(s.gym),timestamp:now,
    notes:previous+' rerolled into '+obtainedName+' ('+tier+'); received '+received+'.'};
  (p.log ||= []).unshift(entry);(s.pokemonLog ||= []).unshift(entry);context.syncOwnershipLists(s,player.id);
  return {cost:0,pending:false,summary:entry.notes};
}
module.exports={targetTier,pool,eligible,apply};

'use strict';
function options(state,playerId,kind){
 if(kind==='unban')return require('./victory-road-jailbreak').bannedSpecies(state).map(p=>({id:p.speciesKey,name:p.name,tier:'Unban'}));
 const forms=require('./team-form-rules'),identity=require('./pokemon-identity');
 const tier=forms.tierIndex(forms.personalNaturalTier(state,playerId))+1;
 if(tier>=forms.tiers.length)return [];
 const map=forms.buildTierMap({...require('./pokemon-balance-tiers'),overrides:state.pokemonTierOverrides||{},key:identity.getPokemonIndexKey,normalizeName:identity.normalizePokemonName,displayName:String});
 return require('./class-partner-acquisition').options().filter(p=>forms.tierIndex(map[p.id]?.balanceTierLabel||p.tier)===tier).map(p=>({...p,tier:forms.tierName(tier)}));
}
function choose(state,player,session,command,now){
 const task=session.requiredEffects.find(t=>t.status==='pending');
 const kind=command.command==='ace-unban'?'unban':'higher-tier-pokemon';
 if(!now||player.trainerClass!=='Ace Trainer'||player.trainerClassInstanceId!==session.classInstanceId||task?.kind!==kind)throw Error('Complete the current Elite Recruit step first.');
 const pool=options(state,player.id,kind),selected=pool.find(p=>p.id===command.speciesId);
 if(pool.length?!selected:Boolean(command.speciesId))throw Error('Choose one eligible species for this Elite Recruit step.');
 if(selected&&kind==='unban')require('./victory-road-jailbreak').unban(state,[selected.name],session.id,now,'Elite Recruit');
 if(selected&&kind==='higher-tier-pokemon'){
  const pokemon=require('./class-acquisition-pokemon').award(state,player,{name:selected.name,acquisitionId:`class-elite-recruit:${session.classInstanceId}`,sourceEventId:session.id,classInstanceId:session.classInstanceId,ability:'elite-recruit',label:'Elite Recruit',now});
  state.pokemonRecords=[...(state.pokemonRecords||[]),pokemon];require('./team-rule-context').syncOwnershipLists(state,player.id);task.pokemonId=pokemon.id;
  require('./insurance-fraud').applyRosterEntry(state,pokemon,now);
 }
 task.status='completed';task.speciesId=selected?.id||null;task.shortfall=!selected;
 session.status=session.requiredEffects.some(t=>t.status==='pending')?'awaiting-on-obtain':'completed';
}
module.exports={options,choose};

'use strict';
const {randomUUID}=require('node:crypto'),identity=require('./pokemon-identity.js'),forms=require('./team-form-rules.js');
const catalog=forms.createCatalog(require('./pokemon-build-data.js'),{key:identity.teambuilderDataKey,apiName:identity.normalizePokemonApiName,displayName:String});
function execute(game,userId,c,now){
 const fail=(status,error)=>({ok:false,status,error});
 if(!userId)return fail(401,'Sign in to evolve Pokémon.');
 if(!require('./room-authority.js').controlledTrainerIds(game,userId).includes(c.playerId))return fail(403,'Only the Trainer account can evolve its Pokémon.');
 if(Object.keys(c).some(k=>!['command','playerId','pokemonId','targetSpecies','requestId','expectedVersion','clientId'].includes(k))||![c.playerId,c.pokemonId,c.targetSpecies,c.requestId].every(v=>typeof v==='string'&&v.trim()&&v.length<=160))return fail(400,'Invalid evolution command.');
 const fingerprint=JSON.stringify([c.command,c.playerId,c.pokemonId,c.targetSpecies]),prior=game.rosterReceipts?.find(r=>r.id===c.requestId&&r.userId===userId);
 if(prior)return prior.fingerprint===fingerprint?{ok:true,duplicate:true,game}:fail(409,'Request ID already used.');
 if(!Number.isInteger(c.expectedVersion)||c.expectedVersion!==game.version)return fail(409,'Reload before evolving.');
 const next=structuredClone(game),s=next.state,records=(s.pokemonRecords||[]).filter(p=>p.id===c.pokemonId),p=records[0];
 if(records.length!==1||p.trainerId!==c.playerId||['Released','Removed'].includes(p.status)||p.rental||p.reserved||p.teamLocked||p.breederStatus?.status||p.dragonDenStatus?.status||p.silphCoStatus?.status||p.temporarySpeciesOverlay?.status==='active')return fail(409,'This Pokémon is unavailable for evolution.');
 const key=require('./private-gameplay-delivery.js').gymKey(s),referenced=require('./roster-commands.js').referenced;
 if([s.teambuilder,s.battleTeams?.[key],next.serverLockedTeams?.[key]].some(v=>referenced(v,p.id,s)))return fail(409,'Remove this Pokémon from current team selections before evolving.');
 if(require('./provisional-declaration-runtime.js').blockingActivity(s))return fail(409,'Finish the pending gameplay operation before evolving.');
 const current=catalog.teambuilderSpeciesByName(p.currentSpecies||p.name),target=catalog.teambuilderSpeciesByName(c.targetSpecies);
 if(!current||!target||String(target.evolvesFrom)!==String(current.speciesId))return fail(409,'Choose a direct evolution from the supported species catalog.');
 const tiers=forms.buildTierMap({...require('./pokemon-balance-tiers'),overrides:s.pokemonTierOverrides||{},key:identity.getPokemonIndexKey,normalizeName:identity.normalizePokemonName,displayName:String});
 const ceilingReason=forms.evolutionCeilingReason(s,p,tiers[identity.getPokemonIndexKey(target.name)]?.balanceTierLabel);
 if(ceilingReason)return fail(409,ceilingReason);
 const runtime=forms.createBattleForms({getState:()=>s,catalog,key:identity.teambuilderDataKey,tier:()=>''});
 if(runtime.activeSeriesEvolutionLock(p)){
  const path=runtime.seriesEvolutionLockPathEntries(p);
  if(!path.some(e=>identity.teambuilderDataKey(e.species)===identity.teambuilderDataKey(target.name)))return fail(409,'That evolution is outside the current Series branch lock.');
 }
 const before=structuredClone(p),id=randomUUID(),phase=require('./provisional-declaration-runtime.js').phaseFor(s);
 p.name=target.name;p.currentSpecies=target.name;p.currentEvolutionStage=catalog.teambuilderEvolutionStageIndex(target.name);p.evolutionLineId=catalog.teambuilderEvolutionLineId(target.name);
 p.spriteUrl='';p.chosenSpriteKey='';
 p.evolutionHistory=[{fromSpecies:current.name,toSpecies:target.name,series:s.series,gym:Number(s.gym),source:'manualEvolution',timestamp:now},...(p.evolutionHistory||[])];
 const entry={id:randomUUID(),pokemonId:p.id,pokemonName:p.name,trainerId:p.trainerId,action:'Evolved',series:s.series,gym:Number(s.gym),notes:current.name+' evolved into '+target.name,timestamp:now};
 (p.log||=[]).unshift(entry);(s.pokemonLog||=[]).unshift(entry);require('./team-rule-context.js').syncOwnershipLists(s,c.playerId);
 (s.log||=[]).unshift({id,playerId:c.playerId,player:s.players.find(row=>row.id===c.playerId).name,action:'pokemon',category:'pokemon',type:'roster-evolution',item:entry.notes,series:s.series,gym:s.gym,phase,timestamp:now,undoable:true,undoData:{actionType:'undoRosterEvolution',playerId:c.playerId}});
 (next.undoFoundation||={decisions:[],requests:[],receipts:[]}).decisions.push({id,type:'undoRosterEvolution',playerId:c.playerId,pokemonId:p.id,series:s.series,gym:s.gym,phaseState:structuredClone(s.phaseState),status:'available',before,after:structuredClone(p),entry});
 (next.rosterReceipts||=[]).push({id:c.requestId,userId,fingerprint});next.version++;next.updatedAt=now;return {ok:true,game:next};
}
function reason(game,d){
 const reason=require('./roster-commands.js').reason(game,d);if(reason)return reason;
 const s=game.state,key=require('./private-gameplay-delivery.js').gymKey(s);
 return [s.teambuilder,s.battleTeams?.[key],game.serverLockedTeams?.[key]].some(v=>require('./roster-commands.js').referenced(v,d.pokemonId,s))?'Remove this Pokémon from current team selections before undoing evolution.':'';
}
module.exports={execute,reason};

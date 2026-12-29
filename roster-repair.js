'use strict';
const {randomUUID}=require('node:crypto'),{isDeepStrictEqual:equal}=require('node:util');
const identity=require('./pokemon-identity.js'),forms=require('./team-form-rules.js');
const catalog=forms.createCatalog(require('./pokemon-build-data.js'),{key:identity.teambuilderDataKey,apiName:identity.normalizePokemonApiName,displayName:String});
function createRecord(state,playerId,name,now){
 const species=catalog.teambuilderSpeciesByName(name);
 if(!species)return null;
 return {id:'repair-'+randomUUID(),name:species.name,currentSpecies:species.name,baseSpecies:species.name,seriesStartSpecies:species.name,resetsToSpecies:species.name,
 trainerId:playerId,ownerId:playerId,status:'Active',rosterType:'Active',rosterStatus:'active',ruleStatus:'Normal',
 acquiredSpeciesId:species.pokeapiKey,acquiredSpeciesName:species.name,rosterSpeciesId:species.pokeapiKey,rosterSpeciesName:species.name,
 currentEvolutionStage:catalog.teambuilderEvolutionStageIndex(species.name),evolutionLineId:catalog.teambuilderEvolutionLineId(species.name),evolutionHistory:[],
 firstCaughtSeries:state.series,firstCaughtGym:Number(state.gym),addedAt:now,buffs:[],effectBuffs:[],nerfs:[],log:[]};
}
function execute(game,userId,c,now){
 const fail=(status,error)=>({ok:false,status,error});
 if(!userId)return fail(401,'Sign in to repair a roster.');
 if(require('./room-authority.js').ownerId(game)!==userId)return fail(403,'Only the room owner can add a manual roster correction.');
 if(Object.keys(c).some(k=>!['command','playerId','species','reason','requestId','expectedVersion','clientId'].includes(k))||![c.playerId,c.species,c.requestId].every(v=>typeof v==='string'&&v.trim()&&v.length<=160)||typeof c.reason!=='string'||!c.reason.trim()||c.reason.length>500)return fail(400,'Choose a Trainer, supported species and correction reason.');
 const fingerprint=JSON.stringify([c.command,c.playerId,c.species,c.reason]),prior=game.rosterReceipts?.find(r=>r.id===c.requestId&&r.userId===userId);
 if(prior)return prior.fingerprint===fingerprint?{ok:true,duplicate:true,game}:fail(409,'Request ID already used.');
 if(!Number.isInteger(c.expectedVersion)||c.expectedVersion!==game.version)return fail(409,'Reload before correcting the roster.');
 const species=catalog.teambuilderSpeciesByName(c.species),player=game.state?.players?.find(p=>p.id===c.playerId);
 if(!species||!player)return fail(409,'Choose a current Trainer and supported species.');
 const next=structuredClone(game),s=next.state,id=randomUUID(),phase=require('./provisional-declaration-runtime.js').phaseFor(s);
 const p=createRecord(s,player.id,species.name,now),pokemonId=p.id;
 p.source='Host roster correction';
 p.rosterCorrection={decisionId:id,actorUserId:userId,reason:c.reason.trim(),createdAt:now};
 (s.pokemonRecords||=[]).unshift(p);require('./team-rule-context.js').syncOwnershipLists(s,player.id);
 (s.log||=[]).unshift({id,playerId:player.id,player:player.name,action:'admin',category:'pokemon',type:'roster-repair-add',item:'Host added '+species.name+': '+c.reason.trim(),series:s.series,gym:s.gym,phase,timestamp:now,undoable:true,undoData:{actionType:'undoRosterRepair',playerId:player.id}});
 (next.undoFoundation||={decisions:[],requests:[],receipts:[]}).decisions.push({id,type:'undoRosterRepair',playerId:player.id,pokemonId,series:s.series,gym:s.gym,phaseState:structuredClone(s.phaseState),status:'available',after:structuredClone(p)});
 (next.rosterReceipts||=[]).push({id:c.requestId,userId,fingerprint});next.version++;next.updatedAt=now;return {ok:true,game:next};
}
// Browser normalization adds derived display defaults; compare gameplay identity,
// development and provenance, and retain unknown fields as dependencies.
function comparable(p){if(!p)return p;const copy=structuredClone(p);for(const k of ['spriteUrl','chosenSpriteKey','gameCornerMetadata','acquisitionTier'])delete copy[k];for(const k of ['spriteUrl','chosenSpriteKey','gameCornerMetadata','acquisitionTier','sourceTier','routeEncounterMetadata','acquisitionMetadata','facilityStatus','unavailableUntil','breederStatus','dragonDenStatus','silphCoStatus','temporarySpeciesOverlay','seriesEvolutionLockSpeciesId','seriesEvolutionLockSpeciesName','seriesEvolutionLockSeriesId','seriesEvolutionLockCreatedAt','kills','deaths','gymsBrought','gymsBenched','gymsOnRoster','battlesWon','battlesLost'])if(copy[k]===undefined||copy[k]===null||copy[k]===''||copy[k]===0)delete copy[k];return copy;}
function reason(game,d){
 const s=game.state,rows=(s.pokemonRecords||[]).filter(p=>p.id===d.pokemonId),key=require('./private-gameplay-delivery.js').gymKey(s);
 if(rows.length!==1||!equal(comparable(rows[0]),comparable(d.after)))return 'Undo later changes to this Pokémon first.';
 if([s.teambuilder,s.battleTeams?.[key],game.serverLockedTeams?.[key]].some(v=>require('./roster-commands.js').referenced(v,d.pokemonId,s)))return 'Remove this Pokémon from team selections before undoing the correction.';
 return '';
}
function reverse(game,d){game.state.pokemonRecords=game.state.pokemonRecords.filter(p=>p.id!==d.pokemonId);require('./team-rule-context.js').syncOwnershipLists(game.state,d.playerId);}
module.exports={execute,reason,reverse,createRecord,speciesFor:name=>typeof name==='string'&&catalog.teambuilderSpeciesByName(name)};

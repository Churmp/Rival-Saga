'use strict';
const {randomUUID}=require('node:crypto'),equal=require('node:util').isDeepStrictEqual;
const types=['devil-s-contract','no-insurance'];
// Devil's Contract's built-in restriction cannot use Presence (December 10 ruling).
// Do not suppress the recipient's Presence against independently applied effects.
function candidates(state,sliceId){
 return state.players.flatMap(player=>{
  const M=require('./victory-road-mastery'),moves=M.candidates(state,player.id,'move-injection'),abilities=M.candidates(state,player.id,'almost-any-ability');
  return [...new Set([...moves,...abilities].map(p=>p.pokemonId))].map(id=>({pokemonId:id,name:[...moves,...abilities].find(p=>p.pokemonId===id).name,trainerId:player.id,trainerName:player.name,moves:moves.find(p=>p.pokemonId===id)?.moves||[],abilities:abilities.find(p=>p.pokemonId===id)?.moves||[]})).filter(p=>sliceId!=='devil-s-contract'||p.moves.length&&p.abilities.length);
 });
}
function apply(game,roll,choices,now){
 const devil=roll.sliceId==='devil-s-contract',c=choices?.[0],row=candidates(game.state,roll.sliceId).find(p=>p.pokemonId===c?.pokemonId);
 if(!types.includes(roll.sliceId)||!Array.isArray(choices)||choices.length!==1||!row||Object.keys(c).some(k=>!(devil?['pokemonId','move','ability']:['pokemonId','kind','trait']).includes(k)))throw Error('Choose an eligible Pokémon and approved injection.');
 const traits=devil?[['move',c.move],['ability',c.ability]]:[[c.kind,c.trait]];
 for(const [kind,value] of traits)if(!['move','ability'].includes(kind)||!row[kind==='move'?'moves':'abilities'].includes(value))throw Error('Choose an approved injection.');
 const s=game.state,original=s.pokemonRecords.find(p=>p.id===c.pokemonId),pokemon=structuredClone(original),beforeStatuses=structuredClone((s.lingeringStatuses||[]).filter(x=>x.targetPokemonId===pokemon.id));
 for(const [kind,value] of traits)(pokemon.effectBuffs||=[]).push({id:randomUUID(),duration:'permanent',status:'active',clearable:true,sourceType:'victory-road',sourceName:devil?"Devil's Contract":'No Insurance',sourceEffectId:roll.id,createdAt:now,series:s.series,gym:s.gym,...(kind==='move'?{type:'moveGrant',mode:'specific-moves',moveNames:[value],pokemonRecordId:pokemon.id,sourceLabel:devil?"Devil's Contract":'No Insurance'}:{type:'abilityGrant',abilityName:value})});
 const status={id:'risk-contract:'+roll.id,type:roll.sliceId,status:'active',sourceEffectId:roll.id,sourceType:'victory-road',series:s.series,gym:s.gym,durationGyms:devil?4:2,persistsAcrossSeries:true,createdAt:now,...(devil?{targetPokemonId:pokemon.id}:{targetPlayerId:roll.playerId}),payload:{startsAfterGyms:1}};
 if((s.lingeringStatuses||[]).some(x=>x.id===status.id))throw Error('This Contract is already active.');
 const player=s.players.find(p=>p.id===roll.playerId),badgeBefore=player.badgePoints;
 if(!devil&&(!Number.isSafeInteger(Number(badgeBefore||0))||Number(badgeBefore||0)<0))throw Error('A valid Badge balance is required.');
 const state={...s,pokemonRecords:s.pokemonRecords.map(p=>p.id===pokemon.id?pokemon:p),lingeringStatuses:[...(s.lingeringStatuses||[]),status]};
 return {state,patch:{before:[structuredClone(original)],after:[structuredClone(pokemon)],beforeStatuses,afterStatuses:structuredClone(state.lingeringStatuses.filter(x=>x.targetPokemonId===pokemon.id)),riskContract:{status,...(!devil?{badge:{playerId:player.id,before:badgeBefore,after:Number(badgeBefore||0)+1}}:{})}}};
}
function reason(state,patch){const c=patch.riskContract;return !equal(state.lingeringStatuses?.find(s=>s.id===c.status.id),c.status)||c.badge&&!equal(state.players.find(p=>p.id===c.badge.playerId)?.badgePoints,c.badge.after)?'Undo later Contract or Badge changes first.':'';}
function snapshotConflict(game,next){
 const view=s=>({contracts:(s.lingeringStatuses||[]).filter(x=>types.includes(x.type)),retained:(s.lingeringStatuses||[]).filter(x=>x.contractRetainedRosterInstanceIds).map(x=>({id:x.id,ids:x.contractRetainedRosterInstanceIds}))});
 if(!equal(view(game.state),view(next)))return 'Risk Contracts require authoritative commands.';
 for(const grant of game.victoryRoad?.grants||[]){const b=grant.trainingPatch?.riskContract?.badge;if(!grant.reversedAt&&b&&!equal(game.state.players.find(p=>p.id===b.playerId)?.badgePoints,next.players?.find(p=>p.id===b.playerId)?.badgePoints))return 'Risk Badge awards require authoritative commands.';}
 return '';
}
module.exports={types,candidates,apply,reason,snapshotConflict};

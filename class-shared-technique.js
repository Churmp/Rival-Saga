'use strict';

const equal = require('node:util').isDeepStrictEqual;
const roster = require('./team-rule-context');
const gymKey = s => s.series+':G'+Number(s.gym);
const ability='snowboarder-skier.shared-technique';
// Saving donors is editable, not a charge. Clearing them leaves a Gym
// record until the original save is undone.
function used(game,id) {
  const choice=game.state.sharedTechniqueSelections?.[id];
  return choice?.playerId===id && choice.gymId===gymKey(game.state) && !choice.actorSource;
}
function source(s,id) {
  const prior=s.sharedTechniqueSelections?.[id];
  if(prior?.actorSource&&prior.gymId===gymKey(s)){
    const owner=roster.moveCopySource(s,id,ability,prior);
    if(owner?.instanceId===prior.instanceId)return owner;
  }
  return require('./class-ability-source').forAbility(s,id,ability);
}

function editable(game,id,copySource) {
  const s=game.state,key=gymKey(s),phase=s.phaseState?.[key],format=game.formatTeamLedger?.[key];
  if (phase?.currentPhase!=='battle' || s.battleTeams?.[key]?.[id]?.locked ||
      game.serverLockedTeams?.[key]?.includes(id) || !(copySource||source(s,id))?.record) return false;
  const step=phase.battlePhase?.substep || 'teamPreparation';
  return ['teamPreparation','teamSubmissionLock','teamLock'].includes(step) ||
    (step==='teamPreview' && ['selection','counter-team'].includes(format?.stage) && !format.choices?.[id] &&
      format.participants?.some(row=>row.playerId===id && row.kind==='open-roster'&&!!row.counter===(format.stage==='counter-team')));
}

function view(game,id,copySource) {
  if (!editable(game,id,copySource)) return null;
  const s=game.state,access=require('./server-team-rules').createAccess(s);
  const party=roster.openPreparationModifier(s) && game.openPreparationLedger?.[gymKey(s)]?.choices?.[id];
  const donorIds=roster.activeRoster(s,id).filter(p=>!party?.pokemonIds?.includes(p.id) &&
    access.teambuilderPokemonData(p)?.types.includes('Ice')).map(p=>p.id);
  const selected=roster.sharedTechniqueIds(s,id);
  return donorIds.length || selected.length ? {playerId:id,donorIds,selected,count:Math.min(2,donorIds.length)} : null;
}

function execute(game,userId,c,now=new Date().toISOString(),copySource) {
  const fail=(error,status=409)=>({ok:false,status,error});
  const {playerId,requestId,pokemonIds,gymId}=c;
  if (!userId || !require('./room-authority').controlledTrainerIds(game,userId).includes(playerId))
    return fail('Only the controlling Trainer can choose Shared Technique donors.',userId?403:401);
  if (typeof requestId!=='string'||!requestId.trim()||requestId.length>160||!Array.isArray(pokemonIds)||
      pokemonIds.length>2||pokemonIds.some(id=>typeof id!=='string'||!id)||new Set(pokemonIds).size!==pokemonIds.length)
    return fail('Choose distinct Ice-type donors.',400);
  const fingerprint=JSON.stringify([c.command,playerId,gymId,[...pokemonIds].sort()]);
  const receipt=game.playerTeamReceipts?.find(r=>r.requestId===requestId&&r.userId===userId);
  if (receipt) return receipt.fingerprint===fingerprint?{ok:true,duplicate:true,game}:fail('Request already used.');
  const s=game.state;
  if (!Number.isInteger(c.expectedVersion)||c.expectedVersion!==game.version||gymKey(s)!==gymId||
      require('./provisional-declaration-runtime').blockingActivity(s)) return fail('Refresh Team Building and finish pending interactions.');
  const option=view(game,playerId,copySource);
  if (!option || (pokemonIds.length && pokemonIds.length!==option.count) ||
      pokemonIds.some(id=>!option.donorIds.includes(id)) || equal([...option.selected].sort(),[...pokemonIds].sort()))
    return fail('Choose eligible Ice-type donors before Team Lock.');
  const cls=copySource||source(s,playerId),next=structuredClone(game),id='shared-technique:'+require('node:crypto').randomUUID();
  const before=s.sharedTechniqueSelections?.[playerId] || null;
  const after={id,playerId,gymId,instanceId:cls.instanceId,pokemonIds:[...pokemonIds]};
  if(copySource||cls.roleId)Object.assign(after,{actorSource:copySource?'quick':'role',activationId:id});
  else if(before?.actorSource&&before.gymId===gymId&&before.instanceId===cls.instanceId)
    Object.assign(after,{actorSource:before.actorSource,activationId:before.activationId});
  const selections=next.state.sharedTechniqueSelections ||= {};
  selections[playerId]=after;
  (next.undoFoundation||={decisions:[],requests:[],receipts:[]}).decisions.push({
    id,playerId,type:'undoSharedTechnique',status:'available',series:s.series,gym:s.gym,instanceId:cls.instanceId,before,after});
  (next.state.log||=[]).unshift({id,playerId,playerIds:[playerId],type:'shared-technique',category:'classes',
    action:'class',series:s.series,gym:s.gym,phase:'battle',timestamp:now,undoable:true,
    item:pokemonIds.length?'Saved private Shared Technique donors.':'Cleared Shared Technique donors.'});
  if(cls.roleId)require('./class-actor-roles').commit(game,next,playerId,ability,next.undoFoundation.decisions.at(-1));
  (next.playerTeamReceipts||=[]).push({userId,requestId,fingerprint});
  next.version++;next.updatedAt=now;
  return {ok:true,game:next};
}

function reason(game,d) {
  const s=game.state;
  if (gymKey(s)!==gymKey(d)||!editable(game,d.playerId)||source(s,d.playerId).instanceId!==d.instanceId||
      !equal(s.sharedTechniqueSelections?.[d.playerId]||null,d.after))
    return 'Correct later donor choices or Team Lock before Shared Technique.';
  if (d.before?.gymId===gymKey(s) && d.before.instanceId===d.instanceId &&
      d.before.pokemonIds.some(id=>!view(game,d.playerId)?.donorIds.includes(id)))
    return 'Restore the previous donors before undoing Shared Technique.';
  return '';
}
function reverse(game,d) {
  const error=reason(game,d);
  if (error) throw Error(error);
  if (d.before) game.state.sharedTechniqueSelections[d.playerId]=structuredClone(d.before);
  else delete game.state.sharedTechniqueSelections[d.playerId];
}
function snapshotConflict(game,next) {
  return equal(game.state?.sharedTechniqueSelections||{},next.sharedTechniqueSelections||{})?'':'Shared Technique requires its private team command.';
}
module.exports={view,used,editable,execute,reason,reverse,snapshotConflict};

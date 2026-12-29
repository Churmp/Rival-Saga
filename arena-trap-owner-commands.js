"use strict";
const effects = require('./token-control-effects.js');
const authority = require('./room-authority.js');
const timing = require('./provisional-declaration-runtime.js');
const catalog = require('./pokemon-build-data.js');

// Kept separate from declaration/resolution: compensation belongs to the
// trapped Trainer, and must never spend or refund the declaring Trainer's Token.
function execute(game, userId, input, now = new Date().toISOString()) {
  const fail = (status, error) => ({ok:false,status,error});
  if (!userId) return fail(401,'Sign in to choose Arena Trap compensation.');
  if (!authority.controlledTrainerIds(game,userId).includes(input.playerId)) return fail(403,'Only the assigned Trainer can choose this compensation.');
  if (input.command !== 'arena-trap-choice' || typeof input.requestId !== 'string' || !input.requestId.trim()
      || input.requestId.length > 160 || typeof input.sourceStatusId !== 'string'
      || !['ability','move','skip'].includes(input.kind) || typeof input.name !== 'string'
      || (input.kind === 'move' && (!Number.isInteger(input.moveSlotIndex) || input.moveSlotIndex < 0 || input.moveSlotIndex > 3))) {
    return fail(400,'Choose an Ability or move and its destination slot.');
  }
  const fingerprint = JSON.stringify([input.playerId,input.sourceStatusId,input.kind,input.name,input.moveSlotIndex]);
  const receipt = (game.arenaTrapChoiceReceipts || []).find(r=>r.userId === userId && r.requestId === input.requestId);
  if (receipt) return receipt.fingerprint === fingerprint ? {ok:true,duplicate:true,game} : fail(409,'This request already belongs to a different choice.');
  if (!Number.isInteger(input.expectedVersion) || input.expectedVersion !== game.version) return fail(409,'The game changed. Reload before choosing.');
  const state = game.state;
  const statuses = (state.lingeringStatuses || []).filter(s=>s.id === input.sourceStatusId && s.type === 'arena-trap');
  if (statuses.length !== 1) return fail(409,'Choose one exact Arena Trap source.');
  const status = statuses[0];
  if (state.interactionEvents?.some(e=>e.sourceType==='emergency-exit' && e.status==='open' &&
      e.actorPlayerId===input.playerId && e.payload?.statusIds?.includes(status.id)))
    return fail(409,'Finish Emergency Exit before choosing compensation.');
  const options = {series:state.series,gym:Number(state.gym),phase:timing.phaseFor(state),now};
  if (!effects.statusIsActive(status,options) || status.targetPlayerId !== input.playerId) return fail(409,'This Arena Trap is no longer active for your Trainer.');
  const pokemon = (state.pokemonRecords || []).filter(p=>p.id === status.targetPokemonId);
  if (pokemon.length !== 1 || pokemon[0].trainerId !== input.playerId) return fail(409,'The trapped Pokemon identity or owner changed.');
  const builder = state.teambuilder;
  const builds = (builder?.buildsByPlayerId?.[input.playerId] || []).filter(b=>b.id === builder.activeBuildByPlayerId?.[input.playerId]
    && b.playerId === input.playerId && b.series === state.series && Number(b.gym) === Number(state.gym));
  if (builds.length !== 1 || (builds[0].slots || []).filter(s=>s.pokemonRecordId === pokemon[0].id).length !== 1) return fail(409,'Restore the exact trapped Pokemon in the current team draft first.');
  if (state.battleTeams?.[`${state.series}:G${state.gym}`]?.[input.playerId]?.locked) return fail(409,'Compensation must be chosen before Team Lock.');
  if(input.kind==='skip'&&(!status.payload?.customization?.optional||status.payload.customization.status!=='pending'))return fail(409,'Only a pending optional customization may be skipped.');
  const entries = input.kind === 'ability' ? catalog.abilities : catalog.moves;
  const selected = Object.values(entries).find(entry=>entry.name.toLowerCase() === input.name.trim().toLowerCase());
  if (!selected && input.kind!=='skip') return fail(400,'Choose a name from the current catalog.');
  const next = structuredClone(game);
  const result = input.kind==='skip' ? (()=>{
    const pending=next.state.lingeringStatuses.find(s=>s.id===status.id);
    pending.payload.customization.status='declined';pending.payload.compensationStatus='declined';
    return {result:'resolved'};
  })() : effects.applyArenaTrapCustomization(next.state,{
    statusId:status.id,actorPlayerId:input.playerId,kind:input.kind,name:selected.name,moveSlotIndex:input.moveSlotIndex
  },{...options,abilityExists:name=>Object.values(catalog.abilities).some(a=>a.name === name),
    moveExists:name=>Object.values(catalog.moves).some(m=>m.name === name),
    makeId:prefix=>`${prefix}:${status.id}:${input.requestId}`});
  if (result.result !== 'resolved') return fail(409,result.reason);
  const entry = {id:`arena-choice:${input.requestId}`,type:'arena-trap-choice',action:'token',category:'tokens',
    item:'A Trainer chose Arena Trap compensation.',playerIds:[input.playerId],linkedEventId:status.sourceEffectId,
    responseId:'arena-trap-choice',timestamp:now,undoable:true};
  (next.state.log ||= []).unshift(entry);
  if (next.state.interactionEvents?.some(e=>e.id === status.sourceEffectId)) {
    (next.undoFoundation ||= {decisions:[],requests:[],receipts:[]}).decisions.push(require('./referee-resolution-undo.js').capture(game,next,entry));
  }
  (next.arenaTrapChoiceReceipts ||= []).push({userId,requestId:input.requestId,fingerprint});
  next.version = game.version + 1; next.updatedAt = now;
  return {ok:true,duplicate:false,game:next};
}
module.exports = {execute};

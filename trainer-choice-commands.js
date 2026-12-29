"use strict";
const {randomUUID} = require('node:crypto');
const {isDeepStrictEqual: equal} = require('node:util');
const authority = require('./room-authority');
const roster = require('./team-rule-context');
const types = new Set(['daycare-tm-move','breeder-egg-move','dragons-den-reward','pc-rival-legacy-choice']);
const fail = (error, status=409) => ({ok:false, status, error});

// These retired facilities cannot issue a new entitlement through a shared save.
function snapshotConflict(game, incoming) {
  if (!game.state?.players?.length) return false;
  const protectedRows = s => (s.playerNotifications || []).filter(n => types.has(n.type))
    .map(n => ({...n, status:n.status || 'pending', payload:n.payload || {}}));
  return !equal(protectedRows(game.state), protectedRows(incoming));
}

function legal(state, row, pokemon, kind, value) {
  const dragon = row.type === 'dragons-den-reward';
  const expected = dragon ? row.payload?.rewardType || 'move' : 'move';
  if (kind !== expected && expected !== 'move-or-ability') return false;
  if (kind === 'ability') {
    return require('./silph-data').abilities.includes(value)
      && require('./pokemon-build-data').abilities[require('./pokemon-identity').teambuilderDataKey(value)]
      && require('./token-control-effects').customizationLegality({kind,name:value,sourceType:'token',sourceId:'arena-trap',state}).ok;
  }
  if (kind !== 'move') return false;
  const access = require('./server-team-rules').createAccess(state);
  const data = access.teambuilderPokemonData(pokemon) || {};
  const list = dragon ? [...(data.levelUpMoves || []), ...(data.tmMoves || [])]
    : row.payload?.legalTmMoves || data.tmMoves || [];
  return (!dragon || !access.rivalSagaMoveIsExcluded(value)) && list.some(move => access.teambuilderMoveData(move)?.name === value);
}

function execute(game, userId, body, now) {
  const {playerId,notificationId,kind,value,requestId} = body;
  if (!userId || !authority.gameplayTrainerIds(game,userId).includes(playerId)) return fail('Only the affected Trainer can confirm.',403);
  if (typeof requestId !== 'string' || !requestId || typeof value !== 'string' || !value) return fail('Select a reward.',400);
  const receipt = game.trainerChoiceReceipts?.find(r => r.userId === userId && r.requestId === requestId);
  const fingerprint = JSON.stringify([playerId,notificationId,kind,value]);
  if (receipt) return receipt.fingerprint === fingerprint ? {ok:true,duplicate:true,game} : fail('That request already made a different choice.');
  if (game.version !== body.expectedVersion) return fail('The table changed. Refresh before confirming.');
  const next = structuredClone(game);
  const s = next.state;
  const row = s.playerNotifications?.find(n => n.id === notificationId && n.playerId === playerId);
  if (!row || !types.has(row.type) || row.requiresAction === false || (row.status || 'pending') !== 'pending') return fail('This decision is no longer pending.');
  const player = s.players.find(p => p.id === playerId);
  const pc = row.type === 'pc-rival-legacy-choice';
  const pokemon = pc ? roster.activeRoster(s,playerId).find(p => p.id === value && row.payload?.pokemonIds?.includes(p.id))
    : s.pokemonRecords.find(p => p.id === row.pokemonId && p.trainerId === playerId);
  if (!player || !pokemon || (pc ? kind !== 'legacy' : !legal(s,row,pokemon,kind,value))) return fail('That choice is no longer eligible.');
  const id = randomUUID();
  const decision = {id,type:'undoTrainerChoice',playerId,series:s.series,gym:s.gym,status:'available',phaseState:structuredClone(s.phaseState),
    notificationId, pokemonId:pokemon.id, before:structuredClone(pokemon), previous:structuredClone(row)};
  let item;
  if (pc) {
    pokemon.rosterType = 'Legacy';
    row.resultData = {pokemonId:pokemon.id,pokemonName:pokemon.name};
    item = pokemon.name + ' moved to Legacy';
  } else {
    const dragon = row.type === 'dragons-den-reward';
    const sourceName = dragon ? "Dragon's Den" : "Day Care";
    const sourceLabel = sourceName + (dragon ? kind === 'ability' ? ' Ability' : ' Move' : ' TM');
    const buffs = (pokemon.buffs || []).filter(b => dragon ? !/^Dragon's Den .* Pending$/.test(b) : b !== 'TM Move Pending');
    const label = sourceLabel + ': ' + value;
    pokemon.buffs = [...new Set([...buffs,label])];
    item = pokemon.name + ' received ' + label;
    if (kind === 'move') {
      const grant = {id:'move-grant-'+id,playerId,sourceName,sourceLabel,sourceType:'location',sourceRefType:'player-notification',
        sourceRefId:row.id,mode:'specific-moves',moveNames:[value],pokemonRecordId:pokemon.id,speciesName:pokemon.name,
        duration:'permanent',series:s.series,gym:s.gym,status:'active',active:true,createdAt:now};
      (player.moveAccessGrants ||= []).push(grant);
      decision.grant = structuredClone(grant);
    }
    row.resultData = {value,moveAccessGrantId:decision.grant?.id || ''};
  }
  row.status='completed';
  row.completedAt=now;
  const entry = {id,pokemonId:pokemon.id,pokemonName:pokemon.name,trainerId:playerId,action:'Trainer choice',notes:item,series:s.series,gym:s.gym,timestamp:now};
  (pokemon.log ||= []).unshift(entry);
  s.pokemonLog=[entry,...(s.pokemonLog || [])].slice(0,300);
  (s.log ||= []).unshift({id,item,title:item,playerId,player:player.name,action:'pokemon',category:'pokemon',type:'notification-resolution',
    series:s.series,gym:s.gym,timestamp:now,pokemonIds:[pokemon.id],notificationId,undoable:true,undoData:{actionType:decision.type,playerId}});
  decision.after=structuredClone(pokemon);
  decision.completed=structuredClone(row);
  (next.undoFoundation ||= {decisions:[],requests:[],receipts:[]}).decisions.push(decision);
  (next.trainerChoiceReceipts ||= []).push({userId,requestId,fingerprint});
  next.version++;
  next.updatedAt=now;
  return {ok:true,game:next};
}

function reason(game,d) {
  const s = game.state;
  const player = s.players.find(p=>p.id===d.playerId);
  if (s.series!==d.series || s.gym!==d.gym || !player ||
      !equal(s.pokemonRecords.find(p=>p.id===d.pokemonId),d.after) ||
      !equal(s.playerNotifications.find(n=>n.id===d.notificationId),d.completed) ||
      (d.grant && !equal(player.moveAccessGrants?.find(g=>g.id===d.grant.id),d.grant))) return 'Undo later changes to this reward first.';
  return '';
}
function reverse(game,d) {
  const s=game.state;
  s.pokemonRecords[s.pokemonRecords.findIndex(p=>p.id===d.pokemonId)]=structuredClone(d.before);
  s.playerNotifications[s.playerNotifications.findIndex(n=>n.id===d.notificationId)]=structuredClone(d.previous);
  s.pokemonLog=(s.pokemonLog || []).filter(e=>e.id!==d.id);
  if (d.grant) {
    const player=s.players.find(p=>p.id===d.playerId);
    player.moveAccessGrants=player.moveAccessGrants.filter(g=>g.id!==d.grant.id);
  }
}
module.exports={execute,snapshotConflict,reason,reverse};

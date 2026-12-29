'use strict';
const {randomUUID} = require('node:crypto');
const options = require('./temporary-action-options.js');
const roster = require('./team-rule-context.js');

function applyRepo(game, player, command, now, answers={}) {
  const s = game.state;
  const selected = options.repoOptions(s,player.id).find(o => o.ownerId === command.ownerId && o.inventoryId === command.inventoryId);
  if (!selected) throw Error('Choose an eligible rival Token, TM, or Item. Protected assets and Tokens above $10,000 are unavailable.');
  if (!Number.isFinite(player.balance) || player.balance < selected.cost) throw Error('Insufficient money for this repossession.');
  const owner = s.players.find(p => p.id === selected.ownerId);
  if (owner.inventory.filter(i => i.id === selected.inventoryId).length !== 1 || (player.inventory || []).some(i => i.id === selected.inventoryId)) throw Error('The exact asset identity is ambiguous.');
  if(require('./universal-defense').protectTrainer(s,owner.id,command.requestId,now,answers.guardianChoices))return {cost:selected.cost,summary:'Guardian Angel prevented the repossession.',targetPlayerId:owner.id};
  if(require('./class-presence-choice').protectPlayers(s,[owner.id],answers.presenceChoices).length)return {cost:selected.cost,summary:'Presence prevented the repossession.',targetPlayerId:owner.id};
  const index = owner.inventory.findIndex(i => i.id === selected.inventoryId);
  const [item] = owner.inventory.splice(index,1);
  // Transfer the original record, including cooldowns, usage and attached status.
  (player.inventory ||= []).push(item);
  return {cost:selected.cost,summary:`Repossessed ${selected.name} from ${owner.name}.`,targetPlayerId:owner.id,previousOwnerId:owner.id};
}

function clearDraftReferences(s, pokemon) {
  const ownerId = pokemon.trainerId, id = pokemon.id, gymKey = `${s.series}:G${Number(s.gym)}`;
  const team = s.battleTeams?.[gymKey]?.[ownerId];
  if (team?.selected) {
    for (let i=team.selected.length-1;i>=0;i--) if (team.selected[i] === id) {
      team.selected.splice(i,1); team.badgeBoosts?.splice(i,1);
    }
  }
  for (const build of s.teambuilder?.buildsByPlayerId?.[ownerId] || []) {
    if ((build.series && build.series !== s.series) || (build.gym && Number(build.gym) !== Number(s.gym))) continue;
    for (const slot of build.slots || []) if (slot.pokemonRecordId === id || slot.rosterInstanceId === id) {
      // A private set belongs to its owner's draft, never to the incoming owner.
      for (const field of Object.keys(slot)) delete slot[field];
      slot.pokemonRecordId = '';
    }
  }
}

function applySwap(game, player, command, now, answers={}) {
  const ceasefire=require('./token-control-effects').ceasefireReason(game.state,'forced-trade');if(ceasefire)throw Error(ceasefire);
  const s = game.state;
  const own = options.swapOptions(s,player.id,true).find(p => p.id === command.pokemonId);
  const rival = options.swapOptions(s,player.id,false).find(p => p.id === command.targetPokemonId);
  require('./perk-goated').assertMovable(s,command.pokemonId);
  if (!own || !rival) throw Error('Choose one of your active-roster Pokémon and one owned by another trainer.');
  if (!Number.isFinite(player.balance) || player.balance < 4000) throw Error('Swap Meet costs $4,000.');
  const first = s.pokemonRecords.find(p => p.id === own.id), second = s.pokemonRecords.find(p => p.id === rival.id);
  const gymKey = `${s.series}:G${Number(s.gym)}`;
  if ([first,second].some(p => p.teamLocked || p.reserved || p.breederStatus?.status || p.dragonDenStatus?.status || p.silphCoStatus?.status)
    || [player.id,rival.ownerId].some(id => s.battleTeams?.[gymKey]?.[id]?.locked || game.serverLockedTeams?.[gymKey]?.includes(id))) throw Error('Finish the active commitment before swapping these Pokémon.');
  const defense=require('./universal-defense').resolve(s,{
    effect:{effectType:'forced-trade',sourcePlayerId:player.id,sourceEffectId:command.requestId},
    threats:[{trainerId:rival.ownerId,pokemonId:second.id}],insuranceEligible:true,offerRosterPresence:true,
    choices:{insurance:answers.insuranceChoices,guardian:answers.guardianChoices,presence:answers.presenceChoices},
    options:{series:s.series,gym:s.gym,phase:'action',now}
  });
  if(defense.pending){const error=Error('Waiting for the affected Trainer.');error[defense.kind+'Pending']=defense.pending;throw error;}
  if(!defense.remaining.length)return {cost:4000,summary:'The exchange was prevented. Both Pokémon stayed with their Trainers.',targetPlayerId:rival.ownerId};
  clearDraftReferences(s,first); clearDraftReferences(s,second);
  const {setRosterHolder} = require('./token-control-effects');
  setRosterHolder(first, rival.ownerId);
  setRosterHolder(second, player.id);
  for (const pokemon of [first,second]) {
    const entry = {id:randomUUID(),pokemonId:pokemon.id,pokemonName:pokemon.name,trainerId:pokemon.trainerId,action:'Swap Meet',series:s.series,gym:Number(s.gym),timestamp:now,notes:'Exact roster instance exchanged through Swap Meet.'};
    (pokemon.log ||= []).push(entry); (s.pokemonLog ||= []).push(entry);
  }
  roster.syncOwnershipLists(s,player.id); roster.syncOwnershipLists(s,rival.ownerId);
  return {cost:4000,summary:`Swapped ${first.name} with ${rival.ownerName}'s ${second.name}.`,targetPlayerId:rival.ownerId,previousOwnerId:rival.ownerId};
}
module.exports = {applyRepo,applySwap,clearDraftReferences};

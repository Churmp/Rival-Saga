'use strict';
const {randomUUID} = require('node:crypto');
const options = require('./temporary-action-options.js');

function apply(game, player, command, visitId, now) {
  const s = game.state, moves = command.moves;
  if (!Array.isArray(moves) || !moves.length || moves.length > 100) throw Error('Move at least one eligible permanent buff (up to 100 per visit).');
  const roster = options.reassignmentPokemon(s,player.id);
  const eligible = options.reassignmentOptions(s,player.id);
  const seen = new Set(), involved = new Set(), transfers = [];
  const locked = game.serverLockedTeams?.[`${s.series}:G${Number(s.gym)}`]?.includes(player.id)
    || s.battleTeams?.[`${s.series}:G${Number(s.gym)}`]?.[player.id]?.locked;
  if (locked) throw Error('Unlock your current team before reassigning buffs.');
  for (const move of moves) {
    if (!move || Object.keys(move).some(k=>!['pokemonId','buffId','targetPokemonId'].includes(k))
      || ![move.pokemonId,move.buffId,move.targetPokemonId].every(v=>typeof v === 'string' && v.length > 0 && v.length <= 200)) throw Error('Invalid buff transfer.');
    const entry = eligible.find(e=>e.pokemonId === move.pokemonId && e.buffId === move.buffId);
    const donor = roster.find(p=>p.id === move.pokemonId), recipient = roster.find(p=>p.id === move.targetPokemonId);
    if (!entry || !recipient || !entry.targetIds.includes(recipient.id) || donor === recipient || seen.has(move.buffId)) throw Error('Every buff must move exactly once to a different owned Pokémon that is legal for its original effect.');
    const matches = (s.pokemonRecords || []).flatMap(p=>(p.effectBuffs || []).filter(b=>b.id === move.buffId));
    if (matches.length !== 1) throw Error('Ambiguous buff identity; repair the duplicate record first.');
    seen.add(move.buffId); involved.add(donor.id); involved.add(recipient.id);
    transfers.push({donor,recipient,buff:matches[0]});
  }
  const badgePokemon = roster.find(p=>p.id === command.pokemonId && involved.has(p.id));
  if (!badgePokemon) throw Error('Choose an involved Pokémon for the permanent Badge reduction.');
  for (const {donor,recipient,buff} of transfers) {
    donor.effectBuffs.splice(donor.effectBuffs.indexOf(buff),1);
    if(buff.type === 'moveGrant') buff.pokemonRecordId = recipient.id;
    (recipient.effectBuffs ||= []).push(buff);
  }
  // Legacy display labels mirror structured records. Move the label only when
  // its final source has moved, avoiding an untracked duplicate level bonus.
  for (const {donor,recipient,buff} of transfers) if (buff.label && donor.buffs?.includes(buff.label)) {
    if (!donor.effectBuffs.some(b=>b.label === buff.label && (!b.status || b.status === 'active'))) donor.buffs = donor.buffs.filter(label=>label !== buff.label);
    if (!(recipient.buffs || []).includes(buff.label)) (recipient.buffs ||= []).push(buff.label);
  }
  (badgePokemon.effectBuffs ||= []).push({id:randomUUID(),type:'badgeReduction',amount:1,label:'Reassignment: −1 Badge',duration:'permanent',status:'active',
    identityBound:true,transferable:false,sourceType:'location',sourceName:'Reassignment Office',sourceEffectId:visitId,clearable:true,series:s.series,gym:Number(s.gym),createdAt:now});
  for (const id of involved) {
    const pokemon = roster.find(p=>p.id === id);
    const entry = {id:randomUUID(),pokemonId:id,pokemonName:pokemon.name,trainerId:player.id,action:'Reassignment',series:s.series,gym:Number(s.gym),timestamp:now,
      notes:transfers.filter(t=>t.donor.id === id || t.recipient.id === id).map(t=>`${t.buff.label || t.buff.type}: ${t.donor.name} → ${t.recipient.name}`).join('; ')+(id === badgePokemon.id ? '; permanent −1 Badge requirement.' : '')};
    (pokemon.log ||= []).unshift(entry); (s.pokemonLog ||= []).unshift(entry);
  }
  return {cost:0,buffedPokemonId:badgePokemon.id,summary:`Reassigned ${transfers.length} permanent buff(s). ${badgePokemon.name} permanently needs 1 fewer Badge.`};
}
module.exports = {apply};

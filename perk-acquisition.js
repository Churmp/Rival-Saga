'use strict';
// Pure acquisition transaction. Transport, save guards and undo are separate.
const crypto = require('node:crypto');
const runtime = require('./perk-runtime.js');
const catalogue = require('./team-access-context.js').perkDefinitions;
const tier = value => /^(a|crystal|platinum)$/i.test(value) ? 'A' : /^(b|gold)$/i.test(value) ? 'B' : 'C';
const limits = { A: 1, B: 2, C: 3 };
function createEngine(definitions = catalogue, random = () => crypto.randomInt(0, 1000000) / 1000000, id = () => crypto.randomUUID()) {
  const defs = definitions.map(d => ({ ...d, tier: tier(d.tier), offerBanned: Boolean(d.offerBanned || d.bannedFromOffers) }));
  const choice = d => ({ perkId: d.id, perkName: d.name, tier: d.tier, description: d.description || '',
    isConsumable: Boolean(d.isConsumable || d.consumable), uses: d.uses ?? null });
  function initialize(state) {
    const system = state.perkSystem ||= {};
    system.assignments ||= []; system.pendingRolls ||= [];
    system.highestThresholdAwardedByPlayerId ||= {};
    system.aTierSafetyEligiblePlayerIds ||= []; system.aTierSafetyCompletedPlayerIds ||= [];
    return system;
  }
  const sources = (state, playerId, d) => [...runtime.sources(state, playerId, d.id), ...runtime.sources(state, playerId, d.name)];
  const owned = (state, d) => state.players.some(p => sources(state, p.id, d).length);
  function pick(state, excluded, preferred, guaranteed = false) {
    const eligible = defs.filter(d => !d.offerBanned && !excluded.has(d.id) && !owned(state, d));
    const matching = eligible.filter(d => d.tier === preferred);
    const pool = matching.length || guaranteed ? matching : eligible;
    return pool.length ? choice(pool[Math.floor(random() * pool.length)]) : null;
  }
  function drawTier() { const n = random(); return n < .67 ? 'C' : n < .95 ? 'B' : 'A'; }
  function refresh(state, roll) {
    const excluded = new Set();
    roll.choices = roll.choices.map((old, index) => {
      const d = defs.find(d => d.id === old.perkId);
      const next = d && !d.offerBanned && !owned(state, d) && !excluded.has(d.id)
        ? choice(d) : pick(state, excluded, roll.forcedTier||tier(old.tier), Boolean(roll.forcedTier)||roll.safetyGuaranteed && index === 0);
      if (next) excluded.add(next.perkId);
      return next;
    }).filter(Boolean);
  }
  function offer(state, playerId, threshold, now, forcedTier) {
    const system = initialize(state);
    const guaranteed = system.aTierSafetyEligiblePlayerIds.includes(playerId)&&(!forcedTier||forcedTier==='A');
    const choices = [], excluded = new Set();
    for (let i = 0; i < 3; i++) {
      const next = pick(state, excluded, forcedTier || (guaranteed && i === 0 ? 'A' : drawTier()), Boolean(forcedTier) || guaranteed && i === 0);
      // Do not silently consume an undeliverable guarantee or threshold.
      if (!next) throw new Error('Not enough eligible Perks to create this offer.');
      choices.push(next); excluded.add(next.perkId);
    }
    if (!system.aTierSafetyTriggered && choices.some(c => c.tier === 'A')) {
      system.aTierSafetyTriggered = true; system.aTierSafetyTriggeringPlayerId = playerId;
      system.aTierSafetyEligiblePlayerIds = state.players.filter(p => p.id !== playerId).map(p => p.id);
    }
    if (guaranteed) {
      system.aTierSafetyEligiblePlayerIds = system.aTierSafetyEligiblePlayerIds.filter(p => p !== playerId);
      system.aTierSafetyCompletedPlayerIds.push(playerId);
    }
    const roll = { rollId: id(), playerId, sagaPointThreshold: threshold, choices, createdAt: now,
      claimed: false, skipped: false, chosenPerkId: null, safetyGuaranteed: guaranteed, ...(forcedTier?{forcedTier}:{}) };
    system.pendingRolls.push(roll); return roll;
  }

  function loadout(state,playerId){
    const player=state.players.find(p=>p.id===playerId);if(!player)throw Error('Trainer not found.');
    const ownedAssignments=(state.perkSystem?.assignments||[]).filter(a=>a.playerId===playerId&&runtime.activeAssignment(state,a));
    if(ownedAssignments.some(a=>!a.id||(state.perkSystem.assignments||[]).filter(b=>b.id===a.id).length!==1))throw Error('Perk assignment identity is ambiguous.');
    const rows=[];
    for(const d of defs){
      const refs=new Map(sources(state,playerId,d).map(r=>[r.assignmentId||'legacy',r]));
      for(const ref of refs.values()){
        const a=ref.assignmentId?(state.perkSystem?.assignments||[]).find(a=>a.id===ref.assignmentId):null;
        rows.push({perkId:d.id,tier:d.tier,assignmentId:a?.id||'',assignment:a?structuredClone(a):null});
      }
    }
    const known=value=>defs.some(d=>[d.id,d.name].some(n=>String(n).toLowerCase().replace(/[^a-z0-9]/g,'')===String(value).toLowerCase().replace(/[^a-z0-9]/g,'')));
    if((player.perks||[]).some(p=>(typeof p==='string'||!p.status||p.status==='active')&&!known(typeof p==='string'?p:p.perkId||p.name))
      ||(state.perkSystem?.assignments||[]).some(a=>a.playerId===playerId&&runtime.activeAssignment(state,a)&&!known(a.perkId||a.perkName)))throw Error('An owned Perk has no verified catalogue definition.');
    if(new Set(rows.map(r=>r.assignmentId||'legacy:'+r.perkId)).size!==rows.length)throw Error('Perk ownership is ambiguous.');
    return rows;
  }
  function replaceLoadout(input,playerId,sourceId,now,saved,selection){
    const rows=loadout(input,playerId),original=selection?rows.filter(r=>(r.assignmentId||"legacy:"+r.perkId)===selection):rows;
    if(selection&&original.length!==1)throw Error("The selected Perk is no longer active.");
    if(saved&&!require('node:util').isDeepStrictEqual(saved.original,original))throw Error('The saved Loadout Reroll ownership changed.');
    const state={...input,players:input.players.map(p=>p.id===playerId?{...p,perks:structuredClone(p.perks||[])}:p),perkSystem:structuredClone(input.perkSystem||{})};
    const system=initialize(state),player=state.players.find(p=>p.id===playerId),removed=new Set(original.map(r=>r.perkId));
    const normalize=v=>String(v||'').toLowerCase().replace(/[^a-z0-9]/g,'');
    const names=new Set(defs.filter(d=>removed.has(d.id)).flatMap(d=>[d.id,d.name]).map(normalize));
    player.perks=player.perks.filter(p=>!names.has(normalize(typeof p==='string'?p:p.perkId||p.perkName||p.name)));
    for(const row of original){
      let old=system.assignments.find(a=>a.id===row.assignmentId);
      if(!old){const d=defs.find(d=>d.id===row.perkId);old={id:id(),playerId,...choice(d),status:'active',legacyMigration:true};system.assignments.push(old);}
      Object.assign(old,{status:'replaced',replacedAt:now,replacementSourceId:sourceId});
    }
    for(const row of rows.filter(r=>!original.includes(r))){const d=defs.find(d=>d.id===row.perkId);if(!player.perks.some(p=>normalize(typeof p==='string'?p:p.perkId||p.name)===normalize(d.name)))player.perks.push(d.name);}
    const results=[];
    for(const [index,row] of original.entries()){
      const pool=defs.filter(d=>d.tier===row.tier&&!d.offerBanned&&!owned(state,d));
      if(!pool.length)throw Error('No eligible same-tier Perk remains.');
      const d=saved?pool.find(d=>d.id===saved.results[index]?.perkId):pool[Math.floor(random()*pool.length)];
      if(!d)throw Error('The saved Perk replacement is no longer eligible.');
      const a={...(row.assignment||{}),...choice(d),id:saved?.results[index]?.assignmentId||id(),playerId,status:'active',acquiredAt:now,sourceRollId:sourceId,
        usesRemaining:d.isConsumable?Number(d.uses||0):null};
      delete a.replacedAt;delete a.replacedByPerkId;delete a.replacementSourceId;
      // Temporary lifetime, beyond-slot and source-expiry metadata stay attached.
      if(a.vendingTemporary)a.mirroredPerkAdded=true;
      system.assignments.push(a);player.perks.push(d.name);results.push({perkId:d.id,assignmentId:a.id,tier:d.tier});
    }
    if(saved){for(const r of system.pendingRolls){const prior=saved.pendingChoices.find(p=>p.rollId===r.rollId);if(prior)r.choices=structuredClone(prior.choices);}}
    else for(const pending of system.pendingRolls.filter(r=>!r.claimed))refresh(state,pending);
    return {state,replay:{original,results,pendingChoices:system.pendingRolls.map(r=>({rollId:r.rollId,choices:structuredClone(r.choices)}))}};
  }
  function transact(input, command, now) {
    const state = structuredClone(input), system = initialize(state);
    const player = state.players.find(p => p.id === command.playerId);
    if (!player) throw new Error('Trainer not found.');
    if (command.command === 'manual') {
      if (!system.pendingRolls.some(r => r.playerId === player.id && !r.claimed)) {
        const roll = offer(state, player.id, 'Manual', now); roll.manual = true;
      }
      return { state, outcome: 'awarded' };
    }
    if (command.command === 'award-earned') {
      const previous = Number(system.highestThresholdAwardedByPlayerId[player.id] || 0);
      const current = Math.floor(Number(player.sagaPoints || 0) / 8) * 8;
      for (let threshold = previous + 8; threshold <= current; threshold += 8) {
        offer(state, player.id, threshold, now);
        system.highestThresholdAwardedByPlayerId[player.id] = threshold;
      }
      return { state, outcome: 'awarded' };
    }
    if (!['claim', 'decline'].includes(command.command)) throw new Error('Unknown Perk decision.');
    const roll = system.pendingRolls.find(r => r.rollId === command.rollId && r.playerId === player.id);
    if (!roll || roll.claimed) throw new Error('This offer is no longer available.');
    if (command.command === 'decline') {
      Object.assign(roll, { claimed: true, skipped: true, chosenPerkId: null });
      return { state, outcome: 'declined' };
    }
    const before = JSON.stringify(roll.choices);
    refresh(state, roll);
    if (before !== JSON.stringify(roll.choices)) return { state, outcome: 'refreshed' };
    const selected = roll.choices.find(c => c.perkId === command.perkId);
    const definition = defs.find(d => d.id === selected?.perkId);
    if (!definition) throw new Error('Choose a Perk from this offer.');
    // Import known legacy ownership so display-only saves still consume slots.
    for (const d of defs) {
      if (sources(state, player.id, d).some(s => s.legacy)) {
        system.assignments.push({ id: `legacy-perk:${player.id}:${d.id}`, playerId: player.id, ...choice(d), status: 'active', source: 'legacy' });
      }
    }
    const occupied = system.assignments.filter(a => a.playerId === player.id && runtime.activeAssignment(state, a)
      && !a.beyondSlots && tier(a.tier) === definition.tier);
    if (occupied.length >= limits[definition.tier]) {
      const replacement = occupied.find(a => a.id === command.replacementId);
      if (!replacement) throw new Error('Choose one of your Perks in the same tier to replace.');
      Object.assign(replacement, { status: 'replaced', replacedAt: now, replacedByPerkId: definition.id });
      player.perks = (player.perks || []).filter(p => (typeof p === 'string' ? p : p.name) !== replacement.perkName);
    } else if (command.replacementId) throw new Error('No replacement is needed in this tier.');
    const assignment = { id: id(), playerId: player.id, ...choice(definition), status: 'active',
      sourceRollId: roll.rollId, acquiredAt: now,
      usesRemaining: selected.isConsumable ? Number(definition.uses || 0) : null };
    system.assignments.push(assignment); (player.perks ||= []).push(definition.name);
    Object.assign(roll, { claimed: true, skipped: false, chosenPerkId: definition.id });
    for (const pending of system.pendingRolls.filter(r => !r.claimed)) refresh(state, pending);
    return { state, outcome: 'claimed', assignmentId: assignment.id };
  }
  function ascensionCandidates(state,playerId){
    return loadout(state,playerId).filter(r=>['B','C'].includes(r.tier)&&!(r.assignment&&(r.assignment.vendingTemporary||r.assignment.beyondSlots||r.assignment.expiresAt||r.assignment.expiresGym||r.assignment.duration&&r.assignment.duration!=='permanent'))).map(r=>({...r,key:r.assignmentId||'legacy:'+r.perkId,name:defs.find(d=>d.id===r.perkId).name}));
  }
  function rewardOffer(input,playerId,sourceId,now,ascensionKey){
    if(!input.players.some(p=>p.id===playerId))throw Error('Trainer not found.');
    const state={...input,players:input.players.map(p=>p.id===playerId?{...p,perks:structuredClone(p.perks||[])}:p),perkSystem:structuredClone(input.perkSystem||{})};
    const system=initialize(state);if(system.pendingRolls.some(r=>r.victoryRoadSourceId===sourceId))throw Error('This reward already has a Perk offer.');
    let forcedTier;
    if(ascensionKey){
      const row=ascensionCandidates(state,playerId).find(r=>r.key===ascensionKey);if(!row)throw Error('Choose a permanent active Silver or Gold Perk.');
      forcedTier=row.tier==='C'?'B':'A';let old=system.assignments.find(a=>a.id===row.assignmentId);
      if(!old){old={id:id(),playerId,...choice(defs.find(d=>d.id===row.perkId)),status:'active',legacyMigration:true};system.assignments.push(old);}
      Object.assign(old,{status:'replaced',replacedAt:now,replacementSourceId:sourceId});
      const normalize=v=>String(v||'').toLowerCase().replace(/[^a-z0-9]/g,'');const d=defs.find(d=>d.id===row.perkId),names=[normalize(d.id),normalize(d.name)];
      if(!system.assignments.some(a=>a.id!==old.id&&a.playerId===playerId&&a.perkId===row.perkId&&runtime.activeAssignment(state,a)))state.players.find(p=>p.id===playerId).perks=state.players.find(p=>p.id===playerId).perks.filter(p=>!names.includes(normalize(typeof p==='string'?p:p.perkId||p.name)));
    }
    const roll=offer(state,playerId,'Victory Road',now,forcedTier);roll.victoryRoadSourceId=sourceId;
    return {state,roll};
  }
  return { transact, loadout, replaceLoadout, rewardOffer, ascensionCandidates };
}
module.exports = { createEngine };

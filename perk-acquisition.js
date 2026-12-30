'use strict';
// Pure acquisition transaction. Transport, save guards and undo are separate.
const crypto = require('node:crypto');
const runtime = require('./perk-runtime.js');
const lucky = require('./perk-lucky-break');
const catalogue = require('./team-access-context.js').perkDefinitions;
const tier = value => /^(a|crystal|platinum)$/i.test(value) ? 'A' : /^(b|gold)$/i.test(value) ? 'B' : 'C';
const limits = { A: 1, B: 2, C: 3 };
const mirrorIdentity = entry => typeof entry === 'string' ? entry : entry.perkId || entry.perkName || entry.name;
const identityKey = runtime.identityKey;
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
  const sources = (state, playerId, d) => [...runtime.sources(state, playerId, d.id), ...runtime.sources(state, playerId, runtime.mirrorLabel(d))];
  const owned = runtime.ownedForOffer;
  function pick(state, excluded, preferred, guaranteed = false) {
    const eligible = defs.filter(d => !d.offerBanned && !excluded.has(d.id) && !owned(state, d));
    const matching = eligible.filter(d => d.tier === preferred);
    const pool = matching.length || guaranteed ? matching : eligible;
    return pool.length ? choice(pool[Math.floor(random() * pool.length)]) : null;
  }
  function drawTier() { return runtime.offerTier(random()); }
  function refresh(state, roll) {
    const excluded = new Set();
    // Reserve still-legal choices before drawing replacements for stale slots.
    const retained = roll.choices.map((old, index) => {
      const d = defs.find(d => d.id === old.perkId);
      if (!d || d.offerBanned || owned(state, d) || excluded.has(d.id)) return null;
      const required = runtime.requiredOfferTier(roll, index);
      if (required && d.tier !== required) return null;
      excluded.add(d.id);
      return choice(d);
    });
    const complete = runtime.completeOfferRefresh(roll, retained, index => {
      const old = roll.choices[index];
      const required = runtime.requiredOfferTier(roll, index);
      const next = pick(state, excluded, required || (old ? tier(old.tier) : drawTier()), Boolean(required));
      if (next) excluded.add(next.perkId);
      return next;
    });
    if (complete) runtime.recordCrystalAppearance(state, roll);
    return complete;
  }
  function offer(state, playerId, threshold, now, forcedTier) {
    const system = initialize(state);
    const normalOffer = !forcedTier;
    const guaranteed = normalOffer && system.aTierSafetyEligiblePlayerIds.includes(playerId);
    const choices = [], excluded = new Set();
    for (let i = 0; i < 3; i++) {
      const next = pick(state, excluded, forcedTier || (guaranteed && i === 0 ? 'A' : drawTier()), Boolean(forcedTier) || guaranteed && i === 0);
      // Do not silently consume an undeliverable guarantee or threshold.
      if (!next) {
        if (typeof threshold === 'number') return null;
        throw new Error('Not enough eligible Perks to create this offer.');
      }
      choices.push(next); excluded.add(next.perkId);
    }
    runtime.recordCrystalAppearance(state, {playerId, choices, forcedTier});
    if (guaranteed) {
      system.aTierSafetyEligiblePlayerIds = system.aTierSafetyEligiblePlayerIds.filter(p => p !== playerId);
      system.aTierSafetyCompletedPlayerIds.push(playerId);
    }
    const roll = { rollId: id(), playerId, sagaPointThreshold: threshold, choices, createdAt: now,
      ...lucky.offerEligibility(state,playerId),
      ...(normalOffer && runtime.has(state,playerId,'perk-broker') ? {brokerEligible:true} : {}),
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
    const known=value=>defs.some(d=>[d.id,runtime.mirrorLabel(d)].some(n=>identityKey(n)===identityKey(value)));
    if((player.perks||[]).some(p=>(typeof p==='string'||!p.status||p.status==='active')&&!known(mirrorIdentity(p)))
      ||(state.perkSystem?.assignments||[]).some(a=>a.playerId===playerId&&runtime.activeAssignment(state,a)&&!known(a.perkId||a.perkName)))throw Error('An owned Perk has no verified catalogue definition.');
    if(new Set(rows.map(r=>r.assignmentId||'legacy:'+r.perkId)).size!==rows.length)throw Error('Perk ownership is ambiguous.');
    return rows;
  }
  function replaceLoadout(input,playerId,sourceId,now,saved,selection,internal={}){
    const rows=loadout(input,playerId),original=internal.released|| (Array.isArray(selection)?rows.filter(r=>selection.includes(r.assignmentId||'legacy:'+r.perkId)):selection?rows.filter(r=>(r.assignmentId||"legacy:"+r.perkId)===selection):rows);
    if(selection&&original.length!==(Array.isArray(selection)?selection.length:1))throw Error("The selected Perk is no longer active.");
    if(saved&&!require('node:util').isDeepStrictEqual(saved.original,original))throw Error('The saved Loadout Reroll ownership changed.');
    const state={...input,players:input.players.map(p=>p.id===playerId?{...p,perks:structuredClone(p.perks||[])}:p),perkSystem:structuredClone(input.perkSystem||{})};
    const system=initialize(state),removed=new Set(original.map(r=>r.perkId));
    let player=state.players.find(p=>p.id===playerId);
    const names=new Set(defs.filter(d=>removed.has(d.id)).flatMap(d=>[d.id,runtime.mirrorLabel(d)]).map(identityKey));
    if(!internal.released)player.perks=player.perks.filter(p=>!names.has(identityKey(mirrorIdentity(p))));
    for(const row of internal.released?[]:original){
      let old=system.assignments.find(a=>a.id===row.assignmentId);
      if(!old){const d=defs.find(d=>d.id===row.perkId);old={id:id(),playerId,...choice(d),status:'active',legacyMigration:true};system.assignments.push(old);}
      Object.assign(old,{status:'replaced',replacedAt:now,replacementSourceId:sourceId});
    }
    for(const row of rows.filter(r=>!original.includes(r))){const d=defs.find(d=>d.id===row.perkId);if(!player.perks.some(p=>identityKey(mirrorIdentity(p))===identityKey(runtime.mirrorLabel(d))))player.perks.push(runtime.mirrorLabel(d));}
    if(!internal.released&&removed.has(runtime.goatedId)){
      require('./perk-goated').lost(input,state,sourceId,now);
      // Continue adding the replacement labels to the updated owner.
      player=state.players.find(p=>p.id===playerId);
    }
    if(internal.releaseOnly)return {state,original};
    const results=[];
    for(const [index,row] of original.entries()){
      const pool=defs.filter(d=>d.tier===row.tier&&!d.offerBanned&&!owned(state,d));
      if(!pool.length)throw Error('No eligible same-tier Perk remains.');
      const d=saved?pool.find(d=>d.id===saved.results[index]?.perkId):pool[Math.floor(random()*pool.length)];
      if(!d)throw Error('The saved Perk replacement is no longer eligible.');
      const a={...(row.assignment||{}),...choice(d),id:saved?.results[index]?.assignmentId||id(),playerId,status:'active',acquiredAt:now,sourceRollId:sourceId,
        usesRemaining:d.isConsumable?Number(d.uses||0):null};
      delete a.replacedAt;delete a.replacedByPerkId;delete a.replacementSourceId;delete a.roadScholarGateId;delete a.vipFacilityId;delete a.franchiseLocationId;delete a.masterClassAbilityId;delete a.masterClassState;delete a.linkedPokemonId;delete a.goatedSpecies;
      // Temporary lifetime, beyond-slot and source-expiry metadata stay attached.
      if(a.vendingTemporary){a.mirroredPerkAdded=true;a.legacyPerkPreserved=false;}
      system.assignments.push(a);player.perks.push(runtime.mirrorLabel(d));results.push({perkId:d.id,assignmentId:a.id,tier:d.tier});
    }
    if(saved){for(const r of system.pendingRolls){const prior=saved.pendingChoices.find(p=>p.rollId===r.rollId);if(prior)r.choices=structuredClone(prior.choices);}}
    else for(const pending of system.pendingRolls.filter(r=>!r.claimed))refresh(state,pending);
    return {state,replay:{original,results,pendingChoices:system.pendingRolls.map(r=>({rollId:r.rollId,choices:structuredClone(r.choices)}))}};
  }
  // One source-scoped simultaneous replacement: release all participating slots
  // before drawing, while existing consumable ownership stays occupied.
  function shuffleLoadouts(input,playerIds,rollerId,sourceId,now,saved,alternative=0){
    let state=input;const originals={};
    for(const playerId of playerIds){const keys=loadout(input,playerId).filter(r=>{const d=defs.find(d=>d.id===r.perkId);return !d.isConsumable&&!d.consumable;}).map(r=>r.assignmentId||'legacy:'+r.perkId);
      const removed=replaceLoadout(state,playerId,sourceId,now,undefined,keys,{releaseOnly:true});state=removed.state;originals[playerId]=removed.original;}
    if(saved&&!require('node:util').isDeepStrictEqual(saved.originals,originals))throw Error('Perk Shuffle ownership changed.');
    const replays={};
    for(const playerId of playerIds.filter(id=>id!==rollerId)){const r=replaceLoadout(state,playerId,sourceId,now,saved?.replays[playerId],undefined,{released:originals[playerId]});state=r.state;replays[playerId]=r.replay;}
    const alternatives=[];let chosen=state;
    if(playerIds.includes(rollerId)&&originals[rollerId].length){
      if(![0,1].includes(alternative))throw Error('Choose one of the two saved loadouts.');
      for(let i=0;i<2;i++){const r=replaceLoadout(state,rollerId,sourceId,now,saved?.alternatives[i],undefined,{released:originals[rollerId]});alternatives.push(r.replay);if(i===alternative)chosen=r.state;}
    }
    return {state:chosen,replay:{originals,replays,alternatives}};
  }
  function masterAbility(id){
    const ability=typeof id==='string'&&require('./class-copy-registry')[id];
    if(!ability?.copyEligible)throw Error('Choose one copy-eligible Class ability.');
    return ability.id;
  }
  function transact(input, command, now, priorBrokerChoice, priorLuckyDraw, savedIdentity = false) {
    const state = structuredClone(input), system = initialize(state);
    const player = state.players.find(p => p.id === command.playerId);
    if (!player) throw new Error('Trainer not found.');
    if(['choose-goated-pokemon','choose-master-ability','choose-scholar-gate','choose-vip-facility','choose-franchise-location'].includes(command.command)){
      const vip=command.command==='choose-vip-facility',franchise=command.command==='choose-franchise-location';
      const master=command.command==='choose-master-ability';
      const goated=command.command==='choose-goated-pokemon';
      const perkId=goated?runtime.goatedId:master?'master-class':franchise?'franchise-owner':vip?'vip-card':'road-scholar';
      const source=(master||goated)?runtime.effectiveSources(state,player.id,perkId)[0]:franchise?require('./perk-franchise-owner').source(state,player.id):vip?require('./temporary-vending-rules').vipCard(state,player.id):require('./perk-road-scholar').source(state,player.id);
      if(!source || source.gateId || source.locationId || (source.assignmentId||'')!==command.assignmentId)
        throw Error('This Perk has no pending choice.');
      let assignment=system.assignments.find(a=>a.id===source.assignmentId && a.playerId===player.id);
      if(!assignment && !source.assignmentId){
        assignment={id:id(),playerId:player.id,...choice(defs.find(d=>d.id===perkId)),status:'active',source:'legacy'};
        system.assignments.push(assignment);
      }
      if(goated){
        require('./perk-goated').grant(state,assignment,command.goatedSpecies,now);
      }else if(master){
        if(!assignment||assignment.masterClassAbilityId)throw Error('Master Class already has an ability.');
        assignment.masterClassAbilityId=masterAbility(command.abilityId);
      }else if(franchise)assignment.franchiseLocationId=require('./perk-franchise-owner').location(command.locationId);
      else if(vip)assignment.vipFacilityId=require('./temporary-vending-rules').vipFacility(command.locationId);
      else assignment.roadScholarGateId=require('./perk-road-scholar').gate(command.gateId).id;
      return {state,outcome:'configured',assignmentId:assignment.id};
    }
    if (command.command === 'manual') {
      if (!system.pendingRolls.some(r => r.playerId === player.id && !r.claimed)) {
        const roll = offer(state, player.id, 'Manual', now); roll.manual = true;
      }
      return { state, outcome: 'awarded' };
    }
    if (command.command === 'award-earned') {
      const schedule=require('./class-research-mentor').schedule(state,player.id);
      for (let threshold = schedule.next; threshold <= schedule.points; threshold += schedule.interval) {
        if (!offer(state, player.id, threshold, now)) break;
        system.highestThresholdAwardedByPlayerId[player.id] = threshold;
      }
      return { state, outcome: 'awarded' };
    }
    const comparing=lucky.offerCommands.includes(command.command);
    if (!comparing && !['claim', 'decline','broker-reroll'].includes(command.command)) throw new Error('Unknown Perk decision.');
    const roll = system.pendingRolls.find(r => r.rollId === command.rollId && r.playerId === player.id);
    if (!roll || roll.claimed) throw new Error('This offer is no longer available.');
    const pending=roll.luckyBreak?.stage==='comparing';
    if (pending && !comparing) throw Error('Finish Lucky Break before resolving this offer.');
    if (command.command === 'broker-reroll' && (!roll.brokerEligible || roll.brokerReplacement || roll.forcedTier || !runtime.has(state,player.id,'perk-broker')))
      throw new Error('Perk Broker is unavailable for this offer.');
    if (command.command === 'decline') {
      Object.assign(roll, { claimed: true, skipped: true, chosenPerkId: null });
      return { state, outcome: 'declined' };
    }
    const before = JSON.stringify(roll.choices);
    if (!savedIdentity && !refresh(state, roll) && !pending) throw new Error('This offer is waiting for enough eligible Perks. Try again later or decline it.');
    if (!pending && before !== JSON.stringify(roll.choices)) return { state, outcome: 'refreshed' };
    if (comparing) {
      const excluded=new Set(roll.choices.map(c=>c.perkId));
      const eligible=defs.filter(d=>!d.offerBanned&&!excluded.has(d.id)&&!owned(state,d)).map(choice);
      return lucky.decideOffer(state,roll,command.command,command.perkId,eligible,priorLuckyDraw,random);
    }
    const selected = roll.choices.find(c => c.perkId === command.perkId);
    const definition = defs.find(d => d.id === selected?.perkId);
    if (!definition || savedIdentity && (definition.offerBanned || owned(state,definition))) throw new Error('Choose an eligible Perk from this offer.');
    if (command.command === 'broker-reroll') {
      const excluded = new Set(roll.choices.map(c=>c.perkId));
      const prior = priorBrokerChoice && defs.find(d=>d.id===priorBrokerChoice && d.tier===selected.tier && !d.offerBanned &&
        !excluded.has(d.id) && !owned(state,d));
      const replacement = prior ? choice(prior) : pick(state,excluded,selected.tier,true);
      if (!replacement) throw new Error('No new eligible Perk remains in this tier.');
      roll.choices[roll.choices.indexOf(selected)] = replacement;
      roll.brokerReplacement = {from:selected.perkId,to:replacement.perkId};
      return {state,outcome:'rerolled'};
    }
    // Import known legacy ownership so display-only saves still consume slots.
    for (const d of defs) {
      if (sources(state, player.id, d).some(s => s.legacy)) {
        const keys = [d.id,runtime.mirrorLabel(d)].map(identityKey);
        const saved = (player.perks || []).find(p => p && typeof p === 'object' && (!p.status || p.status === 'active')
          && keys.includes(identityKey(mirrorIdentity(p))) && Number.isInteger(p.usesRemaining));
        system.assignments.push({ id: `legacy-perk:${player.id}:${d.id}`, playerId: player.id, ...choice(d), status: 'active', source: 'legacy',
          ...(d.isConsumable && saved ? {usesRemaining:saved.usesRemaining} : {}) });
      }
    }
    const occupied = runtime.slotAssignments(state, player.id, definition.tier, defs, tier);
    if (occupied.length >= limits[definition.tier]) {
      const replacement = occupied.find(a => a.id === command.replacementId);
      if (!replacement) throw new Error('Choose one of your Perks in the same tier to replace.');
      Object.assign(replacement, { status: 'replaced', replacedAt: now, replacedByPerkId: definition.id });
      const outgoing = new Set([replacement.perkId, runtime.mirrorLabel({id:replacement.perkId,name:replacement.perkName})].map(identityKey));
      player.perks = (player.perks || []).filter(p => !outgoing.has(identityKey(mirrorIdentity(p))));
    } else if (command.replacementId) throw new Error('No replacement is needed in this tier.');
    const assignment = { id: id(), playerId: player.id, ...choice(definition), status: 'active',
      sourceRollId: roll.rollId, acquiredAt: now,
      usesRemaining: selected.isConsumable ? Number(definition.uses || 0) : null };
    if(definition.id==='master-class')assignment.masterClassAbilityId=masterAbility(command.abilityId);
    if(definition.id==='franchise-owner')assignment.franchiseLocationId=require('./perk-franchise-owner').location(command.locationId);
    if(definition.id==='vip-card')assignment.vipFacilityId=require('./temporary-vending-rules').vipFacility(command.locationId);
    if(definition.id==='road-scholar')assignment.roadScholarGateId=require('./perk-road-scholar').gate(command.gateId).id;
    system.assignments.push(assignment); (player.perks ||= []).push(runtime.mirrorLabel(definition));
    if(definition.id===runtime.goatedId)require('./perk-goated').grant(state,assignment,command.goatedSpecies,now);
    if(command.replacementId)require('./perk-goated').lost(input,state,assignment.id,now);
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
      const d=defs.find(d=>d.id===row.perkId),names=[identityKey(d.id),identityKey(runtime.mirrorLabel(d))];
      if(!system.assignments.some(a=>a.id!==old.id&&a.playerId===playerId&&a.perkId===row.perkId&&runtime.activeAssignment(state,a)))state.players.find(p=>p.id===playerId).perks=state.players.find(p=>p.id===playerId).perks.filter(p=>!names.includes(identityKey(mirrorIdentity(p))));
    }
    const roll=offer(state,playerId,'Victory Road',now,forcedTier);roll.victoryRoadSourceId=sourceId;
    return {state,roll};
  }
  // Alter Ego presents a server-saved option, not a normal Saga Point offer.
  // Reuse the same slot, legacy migration, configuration and acquisition path.
  function claimIdentity(input,playerId,perkId,sourceId,selection,now) {
    const state=structuredClone(input),system=initialize(state);
    const d=defs.find(d=>d.id===perkId&&!d.offerBanned&&!owned(state,d));
    if(!d||system.pendingRolls.some(r=>r.identityDraftSourceId===sourceId))throw Error('Choose an eligible unclaimed Identity Draft Perk.');
    const roll={rollId:id(),playerId,identityDraftSourceId:sourceId,choices:[choice(d)],claimed:false,createdAt:now};
    system.pendingRolls.push(roll);
    const result=transact(state,{...selection,command:'claim',playerId,rollId:roll.rollId,perkId},now,undefined,undefined,true);
    if(result.outcome!=='claimed')throw Error('Identity Draft Perk was not acquired.');
    return {...result,rollId:roll.rollId};
  }
  return { transact, loadout, replaceLoadout, shuffleLoadouts, rewardOffer, ascensionCandidates, claimIdentity };
}
module.exports = { createEngine };

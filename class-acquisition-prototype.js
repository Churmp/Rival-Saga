"use strict";
// Class adapters. Production enables only reviewed acquisition bundles, including Family Archive.
const { randomUUID } = require("node:crypto");
const key = value => String(value || "").toLowerCase().replace(/[^a-z0-9]/g, "");

function obtain(next, target, session, result, now) {
  const owned = next.state.classStateByPlayerId?.[target.id];
  if (!session.id || !now || target.trainerClass !== result || !target.trainerClassInstanceId
      || owned?.instanceId !== target.trainerClassInstanceId || owned.className !== result
      || next.state.players.find(p => p.id === target.id) !== target) throw Error("Acquisition requires the finalized owned Class.");
  if (owned.temporaryModifierId) throw Error("Temporary Classes do not grant on-obtain rewards.");
  if (owned.acquisitionInitialized) {
    if (owned.acquisitionInitialized.sessionId !== session.id) throw Error("This Class has a different acquisition session.");
    return;
  }
  const deferred = session.deferredAcquisition;
  if (deferred && (deferred.classInstanceId !== owned.instanceId || deferred.className !== result
      || deferred.playerId !== target.id)) throw Error("Deferred acquisition belongs to a different Class instance.");
  const classless = require('./modifier-classless').active(next.state);
  if (classless && !next.state.openingClassPresenceExemptions?.[classless.id]?.includes(target.id) && !require('./class-acquisition-obligations').noRewardClasses.includes(result)) {
    session.deferredAcquisition ||= { playerId: target.id, classInstanceId: owned.instanceId, className: result,
      modifierInstanceId: classless.id, deferredAt: now, status: 'pending' };
    // The Class change is complete; only its on-obtain bundle waits. Do not block the Gym on a suppressed choice.
    session.requiredEffects = [];
    session.status = 'completed';
    return;
  }
  // Stage only acquisition-owned fields; failed grants leave the caller's state and session intact.
  const preparedTarget = structuredClone(target), preparedSession = structuredClone(session);
  const state = { ...next.state, players: next.state.players.map(p => p === target ? preparedTarget : p),
    classStateByPlayerId: { ...next.state.classStateByPlayerId, [target.id]: structuredClone(owned) },
    moneyLedger: [...(next.state.moneyLedger || [])], pokemonRecords: [...(next.state.pokemonRecords || [])] };
  initialize({ state }, preparedTarget, preparedSession, result, now,
    next.rebrandOrigins?.[session.id]?.starterResearchSelection || session.retainedStarterSelection);
  state.classStateByPlayerId[target.id].acquisitionInitialized = { sessionId: session.id, initializedAt: now };
  if (preparedSession.deferredAcquisition) {
    preparedSession.deferredAcquisition.status = 'resumed';
    preparedSession.deferredAcquisition.resumedAt = now;
  }
  Object.assign(target, state.players.find(player=>player.id===target.id));
  Object.assign(session, preparedSession);
  next.state.classStateByPlayerId = state.classStateByPlayerId;
  if (state.moneyLedger.length || next.state.moneyLedger) next.state.moneyLedger = state.moneyLedger;
  if (state.pokemonRecords.length || next.state.pokemonRecords) next.state.pokemonRecords = state.pokemonRecords;
  // Origins are server-owned and retained by source undo, so replay cannot fish for new starters.
  if (result === "Professor" && next.rebrandOrigins?.[session.id]) {
    next.rebrandOrigins[session.id].starterResearchSelection = [...state.classStateByPlayerId[target.id].starterResearchReceipt.selection];
  }
}
function initialize(next, target, session, result, now, savedStarterSelection) {
 const state = next.state;
      session.requiredEffects = require("./class-acquisition-obligations.js").tasks(result, target.id);
      if (result === 'Painter') require('./class-painter-acquisition').obtain(state,target,session,now);
      if (result === "Mystic") {
        state.classStateByPlayerId[target.id].shrineUses = 2;
        session.requiredEffects.find(e => e.kind === "shrine-uses").status = "completed";
      }
      if (result === "Rich Kid") {
        state.classStateByPlayerId[target.id].premiumSelectionCharges = 2;
        session.requiredEffects.find(e => e.kind === "premium-charges").status = "completed";
      }
      if (result === "Ace Trainer") {
        const badges = Number(target.badgePoints || 0);
        if (!Number.isSafeInteger(badges) || badges < 0 || !Number.isSafeInteger(badges + 2)) throw Error("The Trainer's Badge balance is invalid.");
        target.badgePoints = badges + 2;
        session.requiredEffects.find(e => e.kind === "badges").status = "completed";
      }
      require("./class-acquisition-fixed-grants.js").apply(state, target.id, {
        className: result, classInstanceId: target.trainerClassInstanceId, sourceEventId: session.id, now
      });
      if (result === "Parasol Lady") {
        const receipt = require("./class-acquisition-pokemon.js").forecastPartner(state, target.id, {
          classInstanceId: target.trainerClassInstanceId, sourceEventId: session.id, now
        });
        Object.assign(session.requiredEffects.find(e => e.kind === "forecast-partner"), { status: "completed", pokemonId: receipt.pokemonId });
      }
      if (result === "Gambler") {
        const task = session.requiredEffects.find(e => e.kind === "house-odds");
        task.inventoryIds = Array.from({ length: 5 }, (_,index) => {
          const item = require("./token-inventory-grant.js").classGrant(state,target.id,session,"reroll-token",index,now);
          item.sourceClassInstanceId = target.trainerClassInstanceId;
          return item.id;
        });
        task.status = "completed";
      }
      if(result==='Rocket Grunt'){
        const task=session.requiredEffects.find(e=>e.kind==='temporary-steal-tokens');
        task.inventoryIds=Array.from({length:2},(_,index)=>{
          const item=require('./token-inventory-grant').classGrant(state,target.id,session,'steal-token',index,now);
          item.classLease={playerId:target.id,instanceId:session.classInstanceId,className:'Rocket Grunt'};
          return item.id;
        });task.status='completed';
      }
      if (result === "Professor") {
        const releaseDraw=session.deferredAcquisition&&session.phase==='action'?
          require('./modifier-class-draw')(JSON.stringify([session.id,session.classInstanceId,'starter-research'])):null;
        const receipt = require("./class-acquisition-pokemon.js").starterResearch(state, target.id, {
          classInstanceId: target.trainerClassInstanceId, sourceEventId: session.id, now, savedSelection: savedStarterSelection,
          ...(releaseDraw?{random:()=>releaseDraw(0x100000000)/0x100000000}:{})
        });
        Object.assign(session.requiredEffects.find(e => e.kind === "starter-research"), { status: "completed", pokemonIds: receipt.pokemonIds });
      }
      for (const task of session.requiredEffects) if (task.status === "pending" && require("./class-acquisition-tm.js").kinds.includes(task.kind)) {
        task.options = require("./class-acquisition-tm.js").options(task.kind);
        if (!task.options.length) throw Error("No legal TM is available for this Class acquisition.");
      }
      session.status = session.requiredEffects.some(e => e.status === "pending") ? "awaiting-on-obtain" : "completed";

}
function choose(next, target, session, command, now) {
 const state = next.state;
    if(command.command==='choose-stance'){
      const task=session.requiredEffects.find(e=>e.kind==='initial-stance'&&e.status==='pending');
      const owned=state.classStateByPlayerId?.[target.id];
      if(!task || !owned || owned.instanceId!==session.classInstanceId || owned.className!=='Snowboarder Skier' ||
          owned.stance || !['Snowboarder','Skier'].includes(command.stance))throw Error('Choose one starting stance for the new Class.');
      owned.stance=command.stance;
      task.status='completed';
      session.status=session.requiredEffects.some(e=>e.status==='pending')?'awaiting-on-obtain':'completed';
    } else if(command.command==='choose-best-friend'){
      require('./class-veteran-acquisition').choose(state,target,session,command.speciesId,now);
    } else if(command.command==='choose-rental'){
      require('./class-rental-acquisition').choose(state,target,session,command,now);
    } else if(['ace-unban','ace-recruit'].includes(command.command)){
      require('./class-ace-acquisition').choose(state,target,session,command,now);
    } else if(command.command==='choose-partner') {
      const task=session.requiredEffects.find(e=>e.kind==='partner-pokemon'&&e.status==='pending');
      if(!task)throw Error('No Partner choice is pending.');
      task.pokemonId=require('./class-partner-acquisition').grant(next.state,target.id,session,command.speciesId,now);
      task.status='completed';session.status='completed';
    } else if (["archive-box", "archive-roster"].includes(command.command)) {
      const task = session.requiredEffects.find(e => e.kind === "family-archive" && e.status === "pending");
      if (!task) throw Error("No Family Archive transfer is pending.");
      if (command.command === "archive-box") {
        if (task.stage && task.stage !== "legacy-to-box") throw Error("The Legacy-to-Box step is already complete.");
        task.boxTransfer = require("./class-acquisition-legacy.js").archiveIntoBox(next, target.id, command.pokemonIds, command.outgoingIds || []);
        task.stage = "box-to-roster";
      } else {
        if (task.stage !== "box-to-roster") throw Error("Complete Legacy-to-Box transfers first.");
        task.rosterTransfer = require("./class-acquisition-legacy.js").archiveIntoRoster(next, target.id, command.pokemonIds, now);
        task.status = "completed"; task.stage = "completed";
      }
      session.status = session.requiredEffects.some(e => e.status === "pending") ? "awaiting-on-obtain" : "completed";
    } else if (command.command === "battle-box") {
      const task = session.requiredEffects.find(e => e.kind === "battle-box-rebuild" && e.status === "pending");
      if (!task || (command.skip !== undefined && typeof command.skip !== "boolean")) throw Error("No optional Battle Box rebuild is pending.");
      if (command.skip) { if (command.pokemonIds?.length) throw Error("A declined rebuild cannot select Pokémon."); task.declined = true; }
      else task.result = require("./class-acquisition-legacy.js").rebuild(next, target.id, command.pokemonIds);
      task.status = "completed";
      session.status = session.requiredEffects.some(e => e.status === "pending") ? "awaiting-on-obtain" : "completed";
    } else {
      const task = session.requiredEffects.find(e => e.status === "pending" && ["psychic-tm", "fighting-tm", "rock-tm", "sound-normal-electric-tm"].includes(e.kind));
      const product = require("./shop-data.js").tmShopData.find(row => row.id === command.productId);
      const move = product && Object.values(require("./pokemon-build-data.js").moves).find(row => key(row.name) === key(product.name));
      const type = { "psychic-tm": "psychic", "fighting-tm": "fighting", "rock-tm": "rock" }[task?.kind];
      const moveType = key(move?.type || product?.type);
      const legal = task?.kind === "sound-normal-electric-tm"
        ? ["normal", "electric"].includes(moveType) || (move?.showdownFlags || []).includes("sound")
        : moveType === type;
      if (!task || !product || !legal || !require("./class-acquisition-tm.js").options(task.kind).some(option => option.id === product.id)) throw Error("Choose a legal TM of the required type.");
      (target.inventory ||= []).push({ ...structuredClone(product), id: randomUUID(), catalogId: product.id, type: "TM", sourceType: "class-acquisition", sourceClassInstanceId: session.classInstanceId });
      task.status = "completed"; task.productId = product.id;
      if (task.kind === "sound-normal-electric-tm" && ["normal", "electric"].includes(moveType)) {
        state.classStateByPlayerId[target.id].guitaristSoundMove = { name: product.name,
          classInstanceId: session.classInstanceId, classOnlySoundClassification: true };
      }
      session.status = session.requiredEffects.some(e => e.status === "pending") ? "awaiting-on-obtain" : "completed";

    }
}
module.exports = { obtain, choose };

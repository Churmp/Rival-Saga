(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.SagaRoomAuthority = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";
  const memberId = member => typeof member === "string" ? member : String(member?.userId || member?.id || "");
  function members(game) {
    return (game.members || []).map(member => typeof member === "string"
      ? { userId: member, role: "player" } : { ...member, userId: memberId(member) });
  }
  function linked(game) {
    return Boolean(game.members?.length || game.state?.players?.some(player => player.siteUserId));
  }
  function ownerId(game) {
    const owners = members(game).filter(member => member.role === "owner");
    if (owners.length) return owners.length === 1 ? owners[0].userId : "";
    const legacyHosts = members(game).filter(member => member.role === "host");
    return legacyHosts.length === 1 ? legacyHosts[0].userId : "";
  }
  function trainerOwnerId(game, playerId) {
    const player = (game.state?.players || []).find(entry => entry.id === playerId);
    if (!player) return "";
    const roomMembers = members(game);
    const explicit = roomMembers.filter(member => member.playerId === playerId || member.trainerId === playerId);
    const ids = new Set([player.siteUserId || "", ...explicit.map(member => member.userId)].filter(Boolean));
    if (ids.size !== 1) return "";
    const [userId] = ids;
    return roomMembers.some(member => member.userId === userId && member.roomMode === "spectator") ? "" : userId;
  }
  function controlledTrainerIds(game, userId) {
    const roomMembers = members(game);
    if (!userId || roomMembers.some(member => member.userId === userId && member.roomMode === "spectator")) return [];
    // Generated opponents have no login. Delegate private gameplay only for
    // the active test seat. Human team sets remain with their owner.
    const control = game.trainerControl && activeControl(game);
    const testSeat = control?.hostId === userId &&
      roomMembers.some(member => member.userId === control.assignedId && member.testAccount === true)
      ? control.playerId : "";
    const demoHost = ownerId(game) === userId && Boolean(game.state?.testingTools?.freeMode || game.state?.testingTools?.ignoreTurnOrder);
    return (game.state?.players || []).filter(player => {
      const assignedOwner = trainerOwnerId(game, player.id);
      if (assignedOwner === userId || player.id === testSeat) return true;
      if (demoHost && assignedOwner && roomMembers.some(member => member.userId === assignedOwner && member.testAccount === true)) return true;
      // A conflicting assignment is not an empty seat. Demo never exposes another account's data.
      return demoHost && !player.siteUserId && !roomMembers.some(member => member.playerId === player.id || member.trainerId === player.id);
    }).map(player => player.id);
  }
  // Control is a room record, never a field in an editable gameplay snapshot.
  function activeControl(game) {
    const control = game.trainerControl;
    if (!control || !control.hostId || control.hostId !== ownerId(game)
      || !game.state?.players?.some(player => player.id === control.playerId)
      || trainerOwnerId(game, control.playerId) !== control.assignedId) return null;
    return control;
  }
  function gameplayTrainerIds(game, userId) {
    const ids = controlledTrainerIds(game, userId);
    const control = activeControl(game);
    if (!control || !userId) return ids;
    if (control.hostId === userId) return [...new Set([...ids, control.playerId])];
    return ids.filter(id => id !== control.playerId);
  }
  function seatLimit(game) {
    return Math.min(Number(game.maxPlayers) || 5, game.state?.players?.length ?? 5);
  }
  function availablePlayerSlots(game) {
    const roster = game.state?.players;
    const roomMembers = members(game);
    if (!roster) return Math.max(0, seatLimit(game) - roomMembers.filter(member => member.roomMode === "player").length);
    const occupied = roster.filter(player => player.siteUserId || roomMembers.some(member => member.playerId === player.id || member.trainerId === player.id));
    return Math.max(0, seatLimit(game) - occupied.length);
  }
  function participation(game, member) {
    if (member.roomMode === "spectator") return "spectator";
    if (!game.state && member.roomMode === "player") return "player";
    return (game.state?.players || []).some(player => trainerOwnerId(game, player.id) === member.userId) ? "player" : "spectator";
  }
  function setParticipation(game, userId, mode) {
    const roomMembers = members(game);
    const member = roomMembers.find(entry => entry.userId === userId);
    if (!member) throw new Error("Join the room before choosing a role.");
    const roster = game.state?.players;
    if (mode === "player") {
      if (participation(game, member) === "player") return;
      if (!availablePlayerSlots(game)) throw new Error("All player slots are filled.");
      if (roster) {
        const seat = roster.find(player => !player.siteUserId && !roomMembers.some(entry => entry.playerId === player.id || entry.trainerId === player.id));
        seat.siteUserId = userId;
        delete member.roomMode;
      } else {
        member.roomMode = "player";
      }
    } else {
      for (const player of roster || []) {
        if (player.siteUserId === userId) player.siteUserId = "";
      }
      delete member.playerId;
      delete member.trainerId;
      member.roomMode = "spectator";
    }
    game.members = roomMembers;
  }
  function initializePlayerSeats(game) {
    const queuedIds = members(game).filter(member => member.roomMode === "player").map(member => member.userId);
    for (const userId of queuedIds) {
      const queued = game.members.find(entry => memberId(entry) === userId);
      if (participation(game, queued) !== "player") {
        setParticipation(game, userId, availablePlayerSlots(game) ? "player" : "spectator");
      }
      const member = game.members.find(entry => memberId(entry) === userId);
      if (member.roomMode === "player") delete member.roomMode;
    }
    return queuedIds.length > 0;
  }
  function view(game, userId = "", isSiteAdmin = false) {
    return {
      gameId: game.id, version: Number(game.version || 0), ownerId: ownerId(game),
      admission: game.roomAdmission === "password" ? "password" : "open",
      canManageSeats: Boolean(userId && (isSiteAdmin || ownerId(game) === userId)),
      availablePlayerSlots: availablePlayerSlots(game),
      playerLimit: seatLimit(game),
      controlledTrainerIds: controlledTrainerIds(game, userId),
      seats: (game.state?.players || []).map(player => ({ playerId: player.id, name: player.name, userId: trainerOwnerId(game, player.id) })),
      members: members(game).map(member => ({ userId: member.userId, role: member.role || "player", participation: participation(game, member) }))
    };
  }
  // Pure mutations: callers authenticate, version-check and atomically persist.
  function assign(game, playerId, userId) {
    const player = (game.state?.players || []).find(entry => entry.id === playerId);
    if (!player) throw new Error("Trainer seat not found. Open the game once to initialize its Trainers.");
    if (userId && !members(game).some(member => member.userId === userId)) throw new Error("The account must join this room before receiving a Trainer seat.");
    if (userId && (game.state.players || []).some(entry => entry.id !== playerId && trainerOwnerId(game, entry.id) === userId)) {
      throw new Error("This account already controls another Trainer in this room.");
    }
    const next = structuredClone(game);
    next.state.players.find(entry => entry.id === playerId).siteUserId = userId;
    next.members = members(next).map(member => {
      const clean = { ...member };
      if (clean.playerId === playerId) delete clean.playerId;
      if (clean.trainerId === playerId) delete clean.trainerId;
      if (clean.userId === userId) delete clean.roomMode;
      return clean;
    });
    return next;
  }
  function transfer(game, userId) {
    if (!userId || !members(game).some(member => member.userId === userId)) throw new Error("Choose an existing room member as the new owner.");
    const next = structuredClone(game);
    next.members = members(next).map(member => ({ ...member,
      role: member.userId === userId ? "owner" : ["owner", "host", "admin"].includes(member.role) ? "player" : member.role
    }));
    return next;
  }
  return Object.freeze({ memberId, members, linked, ownerId, trainerOwnerId, controlledTrainerIds, gameplayTrainerIds, activeControl, availablePlayerSlots, setParticipation, initializePlayerSeats, view, assign, transfer });
});

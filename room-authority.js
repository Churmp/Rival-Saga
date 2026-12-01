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
    const explicit = members(game).filter(member => member.playerId === playerId || member.trainerId === playerId);
    const ids = new Set([player.siteUserId || "", ...explicit.map(member => member.userId)].filter(Boolean));
    return ids.size === 1 ? [...ids][0] : "";
  }
  function controlledTrainerIds(game, userId) {
    if (!userId) return [];
    const demoHost = ownerId(game) === userId && Boolean(game.state?.testingTools?.freeMode || game.state?.testingTools?.ignoreTurnOrder);
    return (game.state?.players || []).filter(player => {
      const assignedOwner = trainerOwnerId(game, player.id);
      if (assignedOwner === userId) return true;
      if (demoHost && assignedOwner && members(game).some(member => member.userId === assignedOwner && member.testAccount === true)) return true;
      // A conflicting assignment is not an empty seat. Demo never exposes another account's data.
      return demoHost && !player.siteUserId && !members(game).some(member => member.playerId === player.id || member.trainerId === player.id);
    }).map(player => player.id);
  }
  function view(game, userId = "", isSiteAdmin = false) {
    return {
      gameId: game.id, version: Number(game.version || 0), ownerId: ownerId(game),
      admission: game.roomAdmission === "password" ? "password" : "open",
      canManageSeats: Boolean(userId && (isSiteAdmin || ownerId(game) === userId)),
      controlledTrainerIds: controlledTrainerIds(game, userId),
      seats: (game.state?.players || []).map(player => ({ playerId: player.id, name: player.name, userId: trainerOwnerId(game, player.id) })),
      members: members(game).map(member => ({ userId: member.userId, role: member.role || "player" }))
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
  return Object.freeze({ memberId, members, linked, ownerId, trainerOwnerId, controlledTrainerIds, view, assign, transfer });
});

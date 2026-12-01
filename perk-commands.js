'use strict';
const { isDeepStrictEqual: equal } = require('node:util');
const authority = require('./room-authority.js');
const acquisition = require('./perk-acquisition.js');
const fail = (status, error) => ({ ok: false, status, error });
function createHandler(engine = acquisition.createEngine()) {
  function execute(game, userId, command, now) {
    if (!userId) return fail(401, 'Sign in to choose a Perk.');
    if (!authority.controlledTrainerIds(game, userId).includes(command.playerId)) return fail(403, 'You do not control this Trainer.');
    if (!['award-earned', 'manual', 'claim', 'decline'].includes(command.command)) return fail(400, 'Unknown Perk decision.');
    if (command.command === 'manual' && (authority.ownerId(game) !== userId || !(game.state.testingTools?.freeMode || game.state.testingTools?.ignoreTurnOrder))) return fail(403, 'Manual Perk offers require the room owner and Demo Mode.');
    if (typeof command.requestId !== 'string' || !command.requestId || command.requestId.length > 160) return fail(400, 'A Perk request ID is required.');
    const selection = { command: command.command, playerId: command.playerId, rollId: command.rollId || '',
      perkId: command.perkId || '', replacementId: command.replacementId || '' };
    const receipt = (game.perkCommandReceipts || []).find(r => r.userId === userId && r.requestId === command.requestId);
    if (receipt) return equal(receipt.selection, selection)
      ? { ok: true, duplicate: true, game, outcome: receipt.outcome }
      : fail(409, 'This request ID was already used for a different Perk decision.');
    if (command.expectedVersion !== game.version) return fail(409, 'The Saga changed. Reload before choosing a Perk.');
    try {
      const result = engine.transact(game.state, selection, now);
      const next = structuredClone(game);
      next.state = result.state;
      const player = next.state.players.find(p => p.id === command.playerId);
      const roll = next.state.perkSystem.pendingRolls.find(r => r.rollId === command.rollId);
      const chosen = next.state.perkSystem.assignments.find(a => a.id === result.assignmentId);
      const descriptions = {
        claimed: `${player.name} chose ${chosen?.perkName || 'a Perk'}.`,
        declined: `${player.name} declined a Perk offer.`,
        refreshed: `${player.name}'s unavailable Perk choices were refreshed.`,
        awarded: `${player.name}'s earned Perk offers were checked.`
      };
      const undoable = ['claimed', 'declined'].includes(result.outcome);
      const entry = { id: require('node:crypto').randomUUID(), playerId: player.id,
        player: player.name, type: `perk-${result.outcome}`, action: 'perk', category: 'perks',
        item: descriptions[result.outcome], timestamp: now, quantity: result.outcome === 'claimed' ? 1 : 0,
        price: 0, undoable, sourceRollId: roll?.rollId || '', tags: ['perk', result.outcome],
        ...(undoable ? { undoData: { actionType: 'undoPerkDecision', playerId: player.id } } : {}) };
      (next.state.log ||= []).unshift(entry);
      if (undoable) (next.undoFoundation ||= { decisions: [], requests: [], receipts: [] }).decisions.push(require('./perk-undo.js').capture(game, next, entry));
      (next.perkCommandReceipts ||= []).push({ userId, requestId: command.requestId, selection, outcome: result.outcome, createdAt: now });
      next.version = game.version + 1; next.updatedAt = now;
      return { ok: true, game: next, outcome: result.outcome };
    } catch (error) { return fail(409, error.message); }
  }
  return { execute };
}
module.exports = { createHandler, ...createHandler() };

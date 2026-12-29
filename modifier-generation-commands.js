'use strict';
const engine = require('./modifier-selection');
const authority = require('./room-authority');
const fail = (reason, status = 409) => ({ ok: false, reason, status });
// Internal server adapter for the future F3 opening orchestrator. No HTTP route
// or natural rollout is installed by F2. Bodies never supply RNG/pools/providers.
function execute(game, userId, body, { now, random, providers, context, instances, campaign } = {}) {
  if (!userId || authority.ownerId(game) !== userId) return fail('Only the host can run controlled generation.', userId ? 403 : 401);
  if (!game.state?.testingTools?.freeMode) return fail('Controlled generation requires Demo Mode. Natural generation remains disabled.');
  if (!['start', 'step'].includes(body.command) || typeof body.requestId !== 'string' || !body.requestId.trim() || body.requestId.length > 160) return fail('Invalid generation command.', 400);
  const ledger = game.modifierGenerationLedger || { schemaVersion: 1, sessions: [], receipts: [] };
  if (ledger.schemaVersion !== 1) return fail('Unsupported generation ledger.');
  const prior = ledger.receipts.find(row => row.requestId === body.requestId);
  if (prior) return prior.command === body.command && prior.gymKey === body.gymKey
    ? { ok: true, duplicate: true, game } : fail('Request ID belongs to another command.');
  if (!Number.isInteger(body.expectedVersion)) return fail('expectedVersion is required.', 400);
  if (body.expectedVersion !== game.version) return fail('The game changed. Reload before continuing.');
  const gymKey = `${game.state.series}:G${game.state.gym}`;
  if (body.gymKey !== gymKey || (game.state.phaseState?.[gymKey]?.currentPhase || game.state.currentPhase) !== 'start') return fail('Generation requires the current Gym opening.');
  const current = ledger.sessions.find(row => row.gymKey === gymKey);
  try {
    let session;
    if (body.command === 'start') {
      if (current) return fail('This Gym already has a saved generation. Resume it.');
      const saved=require('./opening-modifier-adapters').openingInputs(game.state);
      session = engine.create({ id: `generation:${game.id}:${gymKey}`, gameId: game.id, series: game.state.series,
        gym: game.state.gym, instances:instances??saved.instances, context:context??saved.context,
        campaign:campaign===undefined?saved.campaign:campaign, now });
    } else {
      if (!current) return fail('Start the generation first.');
      if (current.status === 'complete') return fail('Generation already completed.');
      session = engine.step(current, { providers:providers??require('./opening-modifier-adapters').providersFor(game.state,now,game), random, now });
    }
    return { ok: true, game: { ...game, version: game.version + 1, updatedAt: now,
      modifierGenerationLedger: { ...ledger, sessions: [...ledger.sessions.filter(row => row.gymKey !== gymKey), session],
        receipts: [...ledger.receipts, { requestId: body.requestId, command: body.command, gymKey }] } },
      summary: { id: session.id, status: session.status, revision: session.revision, load: session.finalLoad ?? session.startingLoad } };
  } catch (error) { return fail(error.message); }
}
module.exports = { execute };

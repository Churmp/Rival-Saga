'use strict';
// Selection only. This module neither grants rewards nor enables natural play.
const catalog = require('./modifier-catalog.json');
const freeze = value => {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) { Object.values(value).forEach(freeze); Object.freeze(value); }
  return value;
};
freeze(catalog);
const byId = new Map(catalog.entries.map(row => [row.id, row]));
// A failed Cup qualification creates a Campaign instance with its own load and no Party restrictions.
byId.set('monotype-campaign',{id:'monotype-campaign',stackable:false,hardConflictIds:[]});
const clone = value => structuredClone(value);
const suppressedBy = {
  'move-embargo': ['move-draft','type-specialization','stabmons-exhibition','alphabet-cup-exhibition'],
  'ability-embargo': ['ability-draft','aaa-exhibition'],
  'no-held-items': ['item-clause', 'item-rental', 'choice-embargo', 'open-equipment', 'berry-season', 'open-books'],
  'hidden-information': ['open-books', 'open-teamsheets', 'partial-preview'],
  'open-preparation': ['partial-preview'],
  'token-embargo': ['token-holiday'],
  'conservation-order': ['open-season','free-exploration'],
  'false-alarm': ['event-forecast', 'family-forecast', 'event-surge'],
  'classless-gym': ['identity-crisis', 'open-enrollment', 'double-major'],
  'ceasefire': ['restricted-list', 'trade-deadline']
};
const {assigned, modifierLoad} = require('./modifier-action-rules');
function saturationProbability(load) {
  if (!Number.isSafeInteger(load) || load < 0) throw Error('Invalid Modifier Load.');
  return catalog.saturation[Math.min(load, 6)];
}
function validateInstances(instances, gymKey) {
  const ids = new Set();
  for (const row of instances) {
    if (!row.instanceId || ids.has(row.instanceId)) throw Error('Duplicate or missing instance identity.');
    ids.add(row.instanceId);
    if (!byId.has(row.modifierId)) throw Error('Unknown Modifier instance.');
    if (!['pending', 'active', 'resolved', 'expired', 'canceled', 'cancelled', 'canceled-by-legality'].includes(row.status)) throw Error('Invalid resolution state.');
    if (typeof row.contributesToLoad !== 'boolean' || (row.parentInstanceId && row.contributesToLoad)) throw Error('Invalid nested Modifier Load.');
    if (!row.parentInstanceId && assigned(row, gymKey) && !row.contributesToLoad) throw Error('Top-level Modifier must count toward load.');
    if (!assigned(row, gymKey)) continue;
    const definition = byId.get(row.modifierId);
    const others = instances.filter(other => other.instanceId !== row.instanceId && assigned(other, gymKey));
    if (!definition.stackable && others.some(other => other.modifierId === row.modifierId)) throw Error('Duplicate nonstackable Modifier.');
    if (others.some(other => definition.hardConflictIds.includes(other.modifierId))) throw Error('Active hard-conflict pair.');
  }
  for (const row of instances) if (row.parentInstanceId && !ids.has(row.parentInstanceId)) throw Error('Missing nested parent.');
}
function assess(definition, session, providers, savedParameters) {
  const reject = reason => ({ status: 'ineligible', reason });
  if (session.gym < definition.earliestGym) return reject('gym_eligibility');
  const active = session.instances.filter(row => assigned(row, session.gymKey));
  if(definition.id==='monotype-cup'&&session.campaign?.active)return reject('campaign_in_progress');
  if (!definition.stackable && active.some(row => row.modifierId === definition.id)) return reject('already_active_nonstackable');
  if (active.some(row => definition.hardConflictIds.includes(row.modifierId))) return reject('hard_conflict');
  if (active.some(row => !row.suppressed && suppressedBy[row.modifierId]?.includes(definition.id))) return reject('fully_suppressed');
  if (definition.id==='inheritance-exhibition' && ['move-embargo','ability-embargo']
    .every(id=>active.some(row=>row.modifierId===id&&!row.suppressed))) return reject('fully_suppressed');
  const provider = providers[definition.eligibilityHandler];
  if (!provider?.inspect || !provider?.activateRules) return { status: 'unsupported', reason: 'missing_integration', owner: definition.implementationBatch };
  const result = provider.inspect(freeze(clone(session.context)), freeze(clone(active)), definition,
    savedParameters===undefined?undefined:freeze(clone(savedParameters)));
  if (!result || !['eligible', 'ineligible', 'unsupported'].includes(result.status)) throw Error(`Invalid eligibility result: ${definition.id}`);
  if (result.status !== 'eligible') {
    if (!result.reason) throw Error('Eligibility rejection needs a machine-readable reason.');
    return clone(result);
  }
  // Each option is an entire legal parameter tuple, not independent fields that
  // can accidentally form an illegal combination. [{}] means no random setup.
  if (!Array.isArray(result.legalParameters)) throw Error('Eligible provider must supply legal parameter tuples.');
  if (!result.legalParameters.length) return reject('no_legal_parameters');
  const keys = result.legalParameters.map(value => JSON.stringify(value));
  if (new Set(keys).size !== keys.length || result.legalParameters.some(v => !v || typeof v !== 'object' || Array.isArray(v))) throw Error('Invalid or duplicate parameter tuples.');
  return clone(result);
}
function eligiblePool(session, providers) {
  const eligible = [], excluded = [], unsupported = [];
  for (const definition of catalog.entries) {
    const result = assess(definition, session, providers);
    const row = { modifierId: definition.id, ...result };
    if (result.status === 'eligible') eligible.push({ ...row, weight: definition.weight, monotypeSupport: definition.monotypeSupport });
    else if (result.status === 'unsupported') unsupported.push(row);
    else excluded.push(row);
  }
  return { eligible, excluded, unsupported };
}
function create({ id, gameId, series, gym, instances = [], context = {}, campaign = null, now }) {
  if (!id || !gameId || !series || !Number.isInteger(gym) || gym < 1 || gym > 9 || !now) throw Error('Valid generation identity and time required.');
  const gymKey = `${series}:G${gym}`;
  validateInstances(instances, gymKey);
  return { schemaVersion: 1, id, gameId, series, gym, gymKey, modifierRulesVersion: catalog.modifierRulesVersion,
    createdAt: now, revision: 0, status: 'ready', startingLoad: modifierLoad(instances, gymKey),
    carryoverIds: instances.filter(i => assigned(i, gymKey) && i.contributesToLoad && !i.parentInstanceId).map(i => i.instanceId),
    instances: clone(instances), context: clone(context), campaign: clone(campaign), attempts: [], revisions: [] };
}
function weightedChoice(pool, roll) {
  if (!Number.isFinite(roll) || roll < 0 || roll >= 1 || !pool.length) throw Error('Invalid weighted draw.');
  if (pool.some(row => !Number.isFinite(row.weight) || row.weight <= 0)) throw Error('Invalid candidate weight.');
  const total = pool.reduce((n, r) => n + r.weight, 0);
  let point = roll * total;
  for (const row of pool) { if (point < row.weight) return row; point -= row.weight; }
  return pool.at(-1);
}
// One saturation attempt per transaction: no artificial maximum Modifier count,
// and no unbounded request if an injected RNG repeatedly succeeds.
function step(original, { providers = {}, random, now }) {
  if (original.schemaVersion !== 1 || original.modifierRulesVersion !== catalog.modifierRulesVersion) throw Error('Saved generation needs its original rules version.');
  if (original.status === 'complete') return clone(original);
  if (typeof random !== 'function' || !now) throw Error('Trusted RNG and timestamp required.');
  const session = clone(original);
  validateInstances(session.instances, session.gymKey);
  let attempt = session.attempts.at(-1);
  if (!attempt || attempt.status === 'selected') {
    attempt = { number: session.attempts.length + 1, status: 'pending', load: modifierLoad(session.instances, session.gymKey), draws: [] };
    session.attempts.push(attempt);
  }
  const draw = label => {
    const prior = attempt.draws.find(row => row.label === label);
    if (prior) return prior.value;
    const value = random();
    if (!Number.isFinite(value) || value < 0 || value >= 1) throw Error('RNG must return a number in [0,1).');
    attempt.draws.push({ label, value }); return value;
  };
  const finish = (status, detail) => {
    session.status = status; session.revision++;
    session.revisions.push({ revision: session.revision, attempt: attempt.number, status, detail, timestamp: now });
    session.finalLoad = modifierLoad(session.instances, session.gymKey);
    session.finalInstanceIds = session.instances.filter(i => assigned(i, session.gymKey) && !i.parentInstanceId).map(i => i.instanceId);
    return session;
  };
  try {
    attempt.probability = saturationProbability(attempt.load);
    attempt.success = draw('saturation') < attempt.probability;
    if (!attempt.success) { attempt.status = 'failed-check'; return finish('complete', 'saturation_failed'); }
    if (!attempt.pool) {
      const pool = eligiblePool(session, providers);
      attempt.evaluations ||= [];
      attempt.evaluations.push({ excluded: pool.excluded, unsupported: pool.unsupported,
        eligible: pool.eligible.map(r => ({ modifierId: r.modifierId, weight: r.weight })) });
      if (pool.unsupported.length) return finish('blocked', 'unsupported_integration');
      if (!pool.eligible.length) {
        attempt.status = 'empty-pool'; return finish('complete', 'empty_eligible_pool');
      }
      let chosenPool = pool.eligible;
      attempt.lane = 'normal';
      if (session.campaign?.active) {
        const support = pool.eligible.filter(row => row.monotypeSupport);
        const supportLane = draw('campaign-lane') < 0.25;
        if (supportLane && support.length) { chosenPool = support; attempt.lane = 'monotype-support'; }
        else {
          chosenPool = pool.eligible.filter(row => !row.monotypeSupport);
          attempt.lane = supportLane ? 'normal-support-unavailable' : 'normal';
        }
      }
      if (!chosenPool.length) return finish('blocked', 'empty_selected_lane');
      attempt.pool = chosenPool.map(require('./modifier-parameter-storage').pack);
    }
    const chosen = weightedChoice(attempt.pool, draw('selection'));
    attempt.selectedModifierId = chosen.modifierId; attempt.selectedWeight = chosen.weight;
    const options = require('./modifier-parameter-storage').options(chosen);
    attempt.parameters = clone(options.at(options.count === 1 ? 0 : Math.floor(draw('parameters') * options.count)));
    const definition = byId.get(chosen.modifierId), provider = providers[definition.eligibilityHandler];
    if (!provider?.activateRules) return finish('blocked', 'missing_activation_adapter');
    // Provider sees a frozen, compact selection context, never the live game.
    const activation = provider.activateRules(freeze(clone(session.context)), freeze(clone(attempt.parameters)), definition);
    if (activation?.status !== 'supported' || !activation.context || !Array.isArray(activation.changes)) return finish('blocked', 'unsupported_activation');
    const instance = { instanceId: `${session.id}:modifier:${attempt.number}`, modifierId: definition.id==='monotype-cup'&&activation.campaign?.active?'monotype-campaign':definition.id,
      gymKey: session.gymKey, series: session.series, gym: session.gym, source: 'natural', activationOrder: session.instances.length + 1,
      parameters: clone(attempt.parameters), duration: clone(definition.duration), contributesToLoad: true, parentInstanceId: null,
      carryoverOrigin: null, suppressed: false, expiresAt: definition.duration.kind === 'current-gym'
        ? { series: session.series, gym: session.gym, boundary: 'gym-end' } : { boundary: 'source-managed' },
      status: activation.setupPending ? 'pending' : 'active' };
    const instances = [...session.instances, instance];
    if(definition.id==='city-festival'){
      for(const bonusId of instance.parameters.bonusIds){
        instances.push({...instance,modifierId:bonusId,instanceId:instance.instanceId+':'+bonusId,source:'city-festival',
          activationOrder:instances.length+1,parentInstanceId:instance.instanceId,contributesToLoad:false,status:'active',parameters:{}});
      }
    }
    validateInstances(instances, session.gymKey);
    const nextContext = clone(activation.context), changes = clone(activation.changes);
    const nextCampaign = Object.hasOwn(activation, 'campaign') ? clone(activation.campaign) : session.campaign;
    if (nextCampaign !== null && (typeof nextCampaign !== 'object' || typeof nextCampaign.active !== 'boolean')) throw Error('Invalid Campaign state.');
    session.instances = instances; session.context = nextContext;
    session.campaign = nextCampaign;
    attempt.immediateChanges = changes; attempt.status = 'selected';
    return finish('ready', 'modifier_selected');
  } catch (error) {
    // Retain the failed attempt's draws for recovery. No partially applied rule
    // context or instance is committed, and retry cannot buy a fresh result.
    attempt.failure = error.message;
    return finish('blocked', 'integration_failure');
  }
}
// Explicit, previously offered selections use the same eligibility and activation
// contracts as natural generation, without a saturation check or another draw.
function selectSaved(original,{modifierId,parameters,instanceId,providers,now}){
 const session=clone(original),definition=byId.get(modifierId);
 if(!definition||session.instances.some(i=>i.instanceId===instanceId))throw Error('Invalid saved Modifier selection.');
 const eligible=assess(definition,session,providers,parameters);
 if(eligible.status!=='eligible'||!eligible.legalParameters.some(p=>JSON.stringify(p)===JSON.stringify(parameters)))throw Error('Saved Modifier is no longer eligible.');
 const activation=providers[definition.eligibilityHandler].activateRules(freeze(clone(session.context)),freeze(clone(parameters)),definition);
 if(activation?.status!=='supported'||!activation.context||!Array.isArray(activation.changes))throw Error('Unsupported Modifier activation.');
 const instance={instanceId,modifierId:modifierId==='monotype-cup'&&activation.campaign?.active?'monotype-campaign':modifierId,
  gymKey:session.gymKey,series:session.series,gym:session.gym,source:'game-master',activationOrder:session.instances.length+1,
  parameters:clone(parameters),duration:clone(definition.duration),contributesToLoad:true,parentInstanceId:null,carryoverOrigin:null,suppressed:false,
  expiresAt:definition.duration.kind==='current-gym'?{series:session.series,gym:session.gym,boundary:'gym-end'}:{boundary:'source-managed'},status:activation.setupPending?'pending':'active'};
 session.instances.push(instance);
 if(modifierId==='city-festival')for(const id of parameters.bonusIds)session.instances.push({...instance,modifierId:id,instanceId:instanceId+':'+id,source:'city-festival',activationOrder:session.instances.length+1,parentInstanceId:instanceId,contributesToLoad:false,status:'active',parameters:{}});
 validateInstances(session.instances,session.gymKey);session.context=clone(activation.context);
 if(Object.hasOwn(activation,'campaign'))session.campaign=clone(activation.campaign);
 session.revisions.push({type:'game-master-selected',modifierId,instanceId,timestamp:now});
 return session;
}
module.exports = { catalog, create, step, selectSaved, assess, eligiblePool, weightedChoice, modifierLoad, saturationProbability, validateInstances };

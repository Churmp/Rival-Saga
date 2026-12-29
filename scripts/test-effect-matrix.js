'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const {build,sources,validateBinding}=require('../effect-matrix');
const {check,render,select}=require('./audit-effect-matrix');
const data=sources();
const matrix=build(data);
const rows=matrix.rows;
const get=key=>rows.find(row=>row.key===key);
const sample=get('class:collector.appraise-collection');

test('all registered records have unique stable keys and inspected references resolve',()=>{
  check(matrix);
  assert.deepEqual(rows.map(r=>r.key),[...new Set(rows.map(r=>r.key))].sort());
  for (const [source,count] of Object.entries({
    class:data.classes.length,perk:data.perks.length,token:data.tokens.length,
    event:data.events.length,modifier:data.modifiers.length,
    action:Object.keys(data.locations).length+1,'temporary-action':data.temporary.length,
    'victory-road':data.gates.flatMap(g=>g.slices).length
  })) assert.equal(select(rows,{source}).length,count,source);
  assert.equal(render(matrix),render(build()));
  const changed=build({...data,classes:data.classes.map((r,i)=>i?r:{...r,name:'Changed'})});
  assert.notEqual(render(matrix),render(changed));
});

test('renamed Tokens have one identity, exclusions stay excluded and missing contracts fail closed',()=>{
  for (const [alias,id] of Object.entries({'follow-me':'snatch','seven-tools':'brick-break','purge-curse':'purge'})) {
    assert.equal(matrix.tokenAliases[alias],'token:'+id);
    assert.equal(matrix.tokenAliases[id],'token:'+id);
    assert.equal(get('token:'+alias),undefined);
  }
  for (const id of ['after-you','lingering-aroma','cleanse-tag']) assert.equal(matrix.tokenAliases[id],undefined);
  const extra=legacyId=>build({...data,tokens:[...data.tokens,{id:'another',name:'Another',legacyId}]});
  assert.throws(()=>extra('follow-me'),/Ambiguous/);
  assert.throws(()=>extra('absent'),/Missing or excluded/);
  assert.throws(()=>check(build({...data,declarations:[...data.declarations,{id:'new'}]})),/Unmapped/);
});

const token = id => get('token:'+id).binding;

test('every current Token maps once to a reviewed command, correction and test evidence',()=>{
  const bindings=require('../token-matrix-bindings');
  assert.deepEqual(Object.keys(bindings).sort(),data.tokens.map(t=>'token:'+t.id).sort());
  for (const {id,legacyId} of data.tokens) {
    const key='token:'+id;
    assert.equal(matrix.tokenAliases[legacyId||id],key);
    assert.deepEqual(token(id),bindings[key],key);
    for (const facet of ['eligibility','resolution','undo']) assert.ok(token(id).links[facet],key+' '+facet);
    assert.ok(token(id).tests.some(file=>file!=='scripts/test-token-browser.js'),key);
  }
});

test('Token response timing and Referee roots follow live declarations including legacy IDs',()=>{
  const roots=require('../referee-resolution-command').supportedRoots;
  const declarations=new Map(data.declarations.map(d=>[d.id,d]));
  for (const {id,legacyId} of data.tokens) {
    const source=legacyId||id, contract=declarations.get(source);
    const {modes,phases,links}=token(id);
    assert.equal(modes.includes('response'),contract.isResponse,id);
    if (contract.isResponse) {
      assert.deepEqual(phases,[],id);
      assert.equal(links.response,'referee-response-resolution.js#apply',id);
      assert.equal(links.undo,'referee-resolution-undo.js#reverse',id);
    } else if (Object.hasOwn(roots,source)) {
      assert.equal(!!links.response,id!=='purge',id);
      assert.equal(phases.includes('sabotage'),!!contract.timingPermissions?.sabotageCurseWindow,id);
      if (contract.controlWindowRequired) assert.ok(!phases.includes('teamLock'),id);
    } else {
      assert.match(links.resolution,/^(route-|inventory-commands)/,id);
      assert.equal(links.response,undefined,id);
    }
  }
  assert.equal(token('snatch').links.resolution,'referee-snatch.js#resolvedInput');
  assert.equal(token('counterspell').links.lifecycle,'token-inventory-runtime.js#cooldownRestoration');
  assert.equal(token('brick-break').links.lifecycle,'token-inventory-runtime.js#temporaryCopy');
  assert.equal(token('teleport').links.lifecycle,'referee-teleport.js#settle');
  assert.equal(token('smokescreen').links.targets,'referee-smokescreen.js#plan');
});

test('Token choices, private sets and source-specific protection stay distinct',()=>{
  for (const id of ['toxic-orb','iron-ball','flame-orb'])
    assert.equal(token(id).links.targets,'token-control-effects.js#forcedItemCurseTarget');
  assert.equal(token('knock-off').links.targets,'referee-knock-off.js#preview');
  assert.equal(token('foresight').links.delivery,'foresight-private.js#project');
  assert.deepEqual(token('arena-trap').phases,['action','teamBuild']);
  assert.deepEqual(token('parting-shot').phases,['teamPreview']);
  assert.equal(token('parting-shot').links.protection,undefined);
  assert.equal(token('revenge').links.targets,'revenge-authority.js#validateTargets');
  assert.equal(token('purge').links.protection,undefined);
  assert.equal(token('purge').links.undo,'referee-purge.js#reverse');
  for (const id of ['wicked-blow','surging-strikes'])
    assert.equal(token(id).links.lifecycle,'team-form-rules.js#evolutionCeilingReason');
  assert.equal(token('payday').links.usage,'payday-costs.js#quote');
  assert.equal(token('taunt').links.resolution,'taunt-runtime.js#handoff');
});

test('direct Token consumers preserve Route, inventory and post-roll undo boundaries',()=>{
  for (const [handler,ids] of [
    ['route-start-undo',['extra-encounter-token','master-ball-token']],
    ['route-repel-undo',['repel-token']],
    ['route-ball-undo',['beast-ball-token','dream-ball-token']],
    ['route-encounter-commands',['honey-token','quick-ball-token']],
    ['inventory-commands',['ditto-token']],
    ['referee-route-reroll',['reroll-token']]
  ]) for (const id of ids) assert.equal(token(id).links.undo,handler+'.js#reverse',id);
  assert.equal(token('reroll-token').links.response,'referee-response-command.js#apply');
  assert.deepEqual(token('reroll-token').phases,[]);
  assert.ok(token('quick-ball-token').operations.includes('release-pokemon'));
  assert.ok(!token('honey-token').operations.includes('release-pokemon'));
});

const modifier = id => get('modifier:'+id).binding;

test('every Gym Modifier has a catalog key, live opening provider, correction and evidence',()=>{
  const bindings=require('../modifier-matrix-bindings');
  const providers=require('../opening-modifier-adapters').providers;
  const facilities=require('../modifier-facility-commands').supported;
  assert.deepEqual(Object.keys(bindings).sort(),data.modifiers.map(row=>'modifier:'+row.id).sort());
  for (const {id,implementationBatch} of data.modifiers) {
    const key='modifier:'+id, binding=modifier(id);
    assert.deepEqual(binding,bindings[key],key);
    assert.equal(typeof providers[id]?.inspect,'function',key);
    assert.equal(typeof providers[id]?.activateRules,'function',key);
    if (/^M(?:[5-9]|1[0-3])\./.test(implementationBatch)||id==='city-festival') assert.ok(facilities.has(id),key);
    for (const field of ['eligibility','resolution','undo']) assert.ok(binding.links[field],key+' '+field);
    assert.ok(binding.tests.length,key);
    assert.ok(get(key).presenceBoundary,key);
  }
});

test('Modifier grants and payout consumers point to their own decision and settlement boundaries',()=>{
  for (const id of Object.keys(require('../modifier-resource-grant-commands').supported))
    assert.equal(modifier(id).links.resolution,'modifier-resource-grant-commands.js#grantTokens');
  for (const id of require('../modifier-development-commands').supported)
    assert.equal(modifier(id).links.undo,'modifier-development-commands.js#execute');
  assert.equal(modifier('token-drop').links.targets,'modifier-resource-grant-commands.js#tokenDropPool');
  assert.equal(modifier('item-rental').links.lifecycle,'modifier-development-commands.js#settleAtPayout');
  assert.equal(modifier('tm-giveaway').links.lifecycle,undefined);
  assert.equal(modifier('high-stakes').links.resolution,'perk-runtime.js#rivalBattleCash');
  for (const id of ['prize-money','hazard-pay','knockout-bonus']) {
    assert.equal(modifier(id).links.resolution,'modifier-economy.js#payout');
    assert.equal(modifier(id).links.undo,'gym-payment-undo.js#reverse');
  }
  assert.notEqual(modifier('curse-insurance').links.undo,modifier('curse-bounty').links.undo);
});

test('facility price changes, Action allowances and saved closure targets remain distinct',()=>{
  for (const id of ['extended-hours','public-transit'])
    assert.equal(modifier(id).links.usage,'provisional-declaration-runtime.js#actionAllowance');
  const rules=require('../modifier-action-rules');
  for (const id of Object.keys(rules.closureNames))
    assert.equal(modifier(id).links.targets,'modifier-facility-commands.js#closurePool');
  for (const id of Object.keys(rules.pricingNames))
    assert.equal(modifier(id).links.targets,'modifier-facility-commands.js#pricingPool');
  assert.equal(modifier('route-rush').links.cost,'modifier-action-rules.js#routeCost');
  assert.equal(modifier('free-exploration').links.cost,'route-purchase-command.js#apply');
  assert.equal(modifier('sellers-market').links.usage,'modifier-facilities.js#captureGymStart');
  assert.notEqual(modifier('intensive-training').links.resolution,
    get('victory-road:training/intensive-training').binding.links.resolution);
});

test('Route population, knowledge and ownership changes have separate correction paths',()=>{
  assert.equal(modifier('migration-shift').links.undo,'modifier-route-acquisition.js#reverseMigration');
  assert.equal(modifier('native-season').links.undo,'modifier-route-acquisition.js#swapSeason');
  assert.equal(modifier('route-survey').links.delivery,'route-private-runtime.js#project');
  assert.equal(modifier('type-draft').links.undo,'modifier-type-draft.js#choice');
  assert.equal(modifier('catch-release').links.undo,'roster-commands.js#reverse');
  assert.equal(modifier('trading-season').links.undo,'transaction-commands.js#reverse');
  assert.equal(modifier('discovery-bonus').links.undo,'modifier-acquisition-rewards.js#reverse');
});

test('Gym End loss checks use the Presence and boundary undo paths, separate from Token use',()=>{
  const end=require('../modifier-gym-end');
  for (const id of ['inventory-purge','trade-deadline']) {
    assert.ok(end.settlesAtGymEnd(id));
    assert.equal(get('modifier:'+id).presenceBoundary.status,'connected');
    assert.equal(modifier(id).links.protection,'gym-end-presence.js#preflight');
    assert.equal(modifier(id).links.undo,'referee-boundary-undo.js#reverse');
  }
  assert.equal(modifier('token-holiday').links.usage,'modifier-token-holiday.js#retainDirect');
  assert.equal(modifier('token-holiday').links.resolution,'modifier-token-holiday.js#retainConfirmed');
  assert.notEqual(modifier('token-embargo').links.resolution,token('embargo').links.resolution);
});

const m9 = data.modifiers.filter(row=>row.implementationBatch.startsWith('M9.')).map(row=>row.id);

test('M9 Party clauses match the validator and separate item permissions from prohibitions',()=>{
  const validation=require('../team-build-validation');
  const clauses=m9.filter(id=>modifier(id).links.usage==='team-build-validation.js#activePartyClauses');
  assert.deepEqual(clauses,m9.filter(id=>validation.isPartyClause(id)));
  for (const id of clauses) {
    const {phases,surfaces,links}=modifier(id);
    assert.ok(phases.includes('teamLock')&&phases.includes('teamPreview'),id);
    assert.ok(surfaces.includes('team-builder'),id);
    const check=['no-recovery','priority-ban','protect-embargo'].includes(id)?'moveRestriction'
      :['no-held-items','choice-embargo'].includes(id)?'heldItemRestriction'
      :['berry-season','open-equipment'].includes(id)?'heldItemAccess':'partyModifierIssues';
    assert.equal(links.resolution,'team-build-validation.js#'+check,id);
  }
  for (const id of ['fresh-faces','old-reliables'])
    assert.equal(modifier(id).links.targets,'team-build-validation.js#returningPartyRule');
  for (const id of ['type-lock','type-diversity','type-rivalry'])
    assert.equal(modifier(id).links.eligibility,'modifier-party-types.js#legalTargets');
});

test('M9 separates source access, effective sets and temporary license assignments',()=>{
  const licenses=Object.keys(require('../team-permission-rules').abilityLicenseRules);
  for (const id of [...licenses,'aaa-exhibition']) {
    const {links}=modifier(id);
    assert.equal(links.resolution,'team-build-validation.js#checkAbilityLicenses');
    assert.equal(links.targets,'team-permission-rules.js#'+(id==='aaa-exhibition'?'aaaExhibition':'abilityLicenses'));
  }
  for (const id of ['move-embargo','ability-embargo'])
    assert.equal(modifier(id).links.resolution,'team-access-rules.js#create');
  for (const id of ['stabmons-exhibition','alphabet-cup-exhibition','bluntmons-exhibition',
    'inheritance-exhibition','half-monotype','type-clause','type-specialization'])
    assert.equal(modifier(id).links.resolution,'team-access-context.js#create',id);
  assert.equal(modifier('level-equalizer').links.resolution,'team-set-rules.js#create');
  assert.equal(modifier('natural-league').links.cost,'team-form-rules.js#naturalLeagueTier');
});

test('M9 private Restricts and optional Battle Ready use their own commands and corrections',()=>{
  const list=modifier('restricted-list'), ready=modifier('battle-ready-week');
  assert.deepEqual(list.modes,['required-choice']);
  assert.equal(list.links.delivery,'modifier-restricted-list.js#viewForUser');
  assert.equal(list.links.protection,'token-control-effects.js#interceptEffectWithSubstitute');
  assert.equal(list.links.undo,'modifier-restricted-list.js#reverseOpening');
  assert.equal(list.links.lifecycle,'modifier-restricted-list.js#expire');
  assert.deepEqual(ready.modes,['optional-trigger']);
  assert.equal(ready.links.usage,'battle-ready.js#grant');
  assert.equal(ready.links.undo,'modifier-battle-ready.js#execute');
});

test('M9 links Party payouts to payment correction and keeps Gym End modifiers active past payout',()=>{
  const end=require('../modifier-gym-end');
  const payoutIds=['type-tax','sponsored-types','prospect-showcase','clean-sweep'];
  for (const id of m9) {
    const {links,phases,tests}=modifier(id);
    assert.ok(tests.includes('scripts/test-gym-payment.js')&&tests.includes('scripts/test-token-browser.js'),id);
    assert.equal(links.lifecycle==='modifier-gym-end.js#settle',end.settlesAtGymEnd(id),id);
    assert.equal(phases.includes('gymPayout'),payoutIds.includes(id),id);
    if (payoutIds.includes(id)) {
      assert.equal(links.resolution,'modifier-economy.js#payout',id);
      assert.equal(links.undo,'gym-payment-undo.js#reverse',id);
    }
  }
  assert.equal(get('modifier:type-tax').presenceBoundary.status,'not-applicable');
  assert.equal(modifier('prospect-showcase').links.usage,'modifier-party-history.js#prospectBonus');
});

test('M10 keeps public Preview fields separate from private reports and hidden choices',()=>{
  for (const id of ['open-books','open-teamsheets']) {
    const {links}=modifier(id);
    assert.equal(links.resolution,'server-team-rules.js#commitPreview');
    assert.equal(links.usage,'gameplay-visibility.js#publicSlots');
    assert.equal(links.delivery,'private-team-snapshots.js#publicTeam');
  }
  assert.equal(modifier('hidden-information').links.usage,'gameplay-visibility.js#identitiesRevealed');
  const scout=modifier('scouting-report'), partial=modifier('partial-preview');
  assert.equal(scout.links.resolution,'team-preview-modifiers.js#captureScouting');
  assert.equal(partial.links.resolution,'team-preview-modifiers.js#choosePartial');
  assert.ok(partial.phases.includes('sabotage'));
  for (const entry of [scout,partial]) assert.equal(entry.links.delivery,'team-preview-modifiers.js#project');
  assert.equal(modifier('public-inventory').links.resolution,'modifier-public-inventory.js#project');
  assert.ok(modifier('public-inventory').surfaces.includes('referee'));
});

test('M10 separates early Party locks, final selection, lead choice and matchup lineups',()=>{
  assert.equal(modifier('open-preparation').links.usage,'open-preparation-authority.js#teamLockError');
  assert.equal(modifier('late-registration').links.eligibility,'format-team-commands.js#latePoolLegal');
  assert.equal(modifier('free-agency').links.eligibility,'format-team-commands.js#mayEditFreeAgent');
  for (const id of ['late-registration','free-agency']) {
    assert.equal(modifier(id).links.usage,'format-team-commands.js#settle');
    assert.equal(modifier(id).links.delivery,'format-team-commands.js#view');
  }
  assert.equal(modifier('open-leads').links.usage,'open-leads.js#lineupError');
  assert.equal(modifier('short-match').links.usage,'team-rule-context.js#lineupSize');
  assert.equal(modifier('short-match').links.delivery,'short-match.js#project');
  assert.equal(modifier('long-match').links.targets,'team-rule-context.js#teamSize');
  assert.equal(modifier('long-match').links.usage,'battle-preparation-commands.js#longMatchResultConflict');
});

test('M10 battle drafts link to the supported sources, private offers, paid Reroll and assignment undo',()=>{
  const drafts=require('../modifier-battle-drafts');
  for (const {id} of data.modifiers.filter(row=>/^M10\./.test(row.implementationBatch))) {
    const {links}=modifier(id);
    assert.equal(links.resolution==='modifier-battle-drafts.js#execute',drafts.supported(id),id);
    if (!drafts.supported(id)) continue;
    assert.equal(links.response,token('reroll-token').links.eligibility);
    assert.equal(links.delivery,'modifier-battle-drafts.js#project');
    assert.equal(links.usage,'modifier-battle-drafts.js#lockError');
    assert.equal(links.undo,links.resolution);
  }
});

test('M11 Torment indexes manual enforcement, activation and expiry only',()=>{
  const {modes,phases,operations,links}=modifier('torment');
  assert.deepEqual(modes,['manual']);
  assert.deepEqual(phases,['rivalBattles']);
  assert.deepEqual(operations,['manual-battle-rule']);
  assert.equal(links.resolution,'modifier-facility-commands.js#execute');
  assert.equal(links.lifecycle,'modifier-development-commands.js#settleAtPayout');
});

test('M12 separates temporary primary restoration, secondary access and deferred acquisition',()=>{
  const crisis=modifier('identity-crisis').links,enrollment=modifier('open-enrollment').links;
  const secondary=modifier('double-major').links,suppression=modifier('classless-gym').links;
  for (const links of [crisis,enrollment,secondary]) assert.equal(links.usage,'class-window-commands.js#gymEntry');
  assert.equal(enrollment.undo,'modifier-open-enrollment.js#execute');
  assert.equal(enrollment.lifecycle,crisis.lifecycle);
  assert.equal(crisis.lifecycle,'modifier-identity-crisis.js#settle');
  assert.equal(secondary.targets,'rebrand-acquisition.js#unoccupiedClasses');
  assert.equal(secondary.lifecycle,'modifier-double-major.js#settle');
  assert.equal(suppression.protection,crisis.protection);
  assert.equal(suppression.lifecycle,'modifier-classless.js#resume');
  assert.equal(suppression.undo,'referee-boundary-undo.js#reverse');
});

test('M13 Gate offers, wheel weights, Shiny chance and paid replacement retain distinct paths',()=>{
  const spin='victory-road-roll-commands.js#execute';
  for (const {id} of data.modifiers.filter(row=>/^M13\./.test(row.implementationBatch))) {
    const binding=modifier(id);
    assert.ok(require('../modifier-gym-end').settlesAtGymEnd(id),id);
    assert.equal(binding.links.lifecycle,'modifier-gym-end.js#settle',id);
    assert.deepEqual(binding.phases,['victoryRoad'],id);
  }
  for (const id of ['victory-road-festival','gate-breach']) {
    assert.equal(modifier(id).links.targets,'victory-road-runtime.js#gateChoices');
    assert.equal(modifier(id).links.undo,spin);
  }
  for (const id of ['gate-closure','gate-spotlight','detour'])
    assert.equal(modifier(id).links.resolution,'victory-road-runtime.js#gatePool');
  assert.equal(modifier('equal-road').links.resolution,'victory-road-runtime.js#wheelPlacement');
  assert.equal(modifier('golden-road').links.resolution,'victory-road-runtime.js#shinyChance');
  assert.equal(modifier('road-toll').links.cost,'victory-road-toll.js#apply');
  assert.equal(modifier('road-toll').links.undo,spin);
});

test('M14 Event providers feed evaluation while Jackpot settles against final Modifier load',()=>{
  for (const id of require('../opening-event-modifiers').supported) {
    const {links}=modifier(id);
    assert.equal(links.usage,'opening-event-modifiers.js#providersFor',id);
    assert.equal(links.resolution,'event-pressure-engine.js#evaluate',id);
    assert.equal(links.undo,'event-pressure-engine.js#undo',id);
  }
  const {links}=modifier('modifier-jackpot');
  assert.equal(links.eligibility,'modifier-selection.js#modifierLoad');
  assert.equal(links.resolution,'modifier-jackpot.js#settle');
  assert.equal(links.undo,'modifier-jackpot.js#reopen');
});

test('M14 carryover, paired facilities and Cup conversion point to their separate consumers',()=>{
  const echo=modifier('rule-echo').links,festival=modifier('city-festival').links,cup=modifier('monotype-cup').links;
  assert.equal(echo.resolution,'modifier-rule-echo.js#carry');
  assert.equal(echo.undo,'modifier-roulette-effects.js#reverse');
  assert.equal(festival.targets,'event-city-development.js#festivalOptions');
  assert.equal(festival.resolution,'modifier-facility-commands.js#execute');
  assert.equal(cup.eligibility,'modifier-party-types.js#firstTrainerWithoutLegalParty');
  assert.equal(cup.targets,'monotype-campaign.js#choose');
  assert.equal(cup.resolution,modifier('half-monotype').links.resolution);
  assert.equal(cup.lifecycle,'modifier-gym-end.js#settle');
});

test('award boundaries stay Gate-specific, separate from later recipient protection',()=>{
  for (const gate of data.gates) for (const slice of gate.slices)
    assert.equal(get('victory-road:'+gate.id+'/'+slice.id).gateId,gate.id);
  const insurance=get('victory-road:sanctuary/insurance-policy');
  assert.equal(insurance.presenceBoundary.status,'not-applicable');
  assert.ok(insurance.binding.links.protection);
  assert.throws(()=>check(build({...data,rewards:data.rewards.slice(1)})),/Missing reviewed/);
  assert.throws(()=>build({...data,rewards:[...data.rewards,data.rewards[0]]}),/duplicate/);
});

test('every catalogued Victory Road outcome has Gate-specific resolution, undo and evidence',()=>{
  const bindings=require('../victory-road-matrix-bindings');
  const expected=data.gates.flatMap(g=>g.slices.map(s=>'victory-road:'+g.id+'/'+s.id)).sort();
  assert.deepEqual(Object.keys(bindings).sort(),expected);
  for(const missing of ['resolution','undo'])
    assert.deepEqual(select(rows,{source:'victory-road',missing}),[]);
  for(const key of expected){
    assert.deepEqual(get(key).binding,bindings[key]);
    assert.ok(get(key).binding.tests.length,key);
  }
  // Identical display names and slice IDs cannot certify a different source.
  assert.ok(get('victory-road:control/new-tricks').binding);
  assert.notStrictEqual(get('victory-road:roster/new-tricks').binding,get('victory-road:control/new-tricks').binding);
  assert.notStrictEqual(get('victory-road:chaos/class-shuffle').binding,get('victory-road:identity/class-shuffle').binding);
  const releases=select(rows,{source:'victory-road',operations:'release-pokemon'});
  assert.ok(releases.includes(get('victory-road:mastery/inheritance')));
  assert.ok(!releases.includes(get('victory-road:format/inheritance')));
});

test('Format response routing agrees with the source resolvers and covered-Gym team choices',()=>{
  const personal=require('../victory-road-format'),hostile=require('../victory-road-bluntmons');
  for(const {id:sliceId} of data.gates.find(g=>g.id==='format').slices){
    const roll={gateId:'format',sliceId}, {binding}=get('victory-road:format/'+sliceId);
    assert.notEqual(personal.supported(roll),hostile.supported(roll),sliceId);
    assert.equal(binding.modes.includes('response'),hostile.supported(roll),sliceId);
    assert.equal(binding.links.resolution,personal.supported(roll)
      ?'victory-road-format.js#apply':'victory-road-hostile-response.js#apply',sliceId);
    assert.ok(binding.surfaces.includes('team-builder'),sliceId);
  }
  const replacements=select(rows,{source:'victory-road',modes:'replacement'}).filter(r=>r.gateId==='format');
  assert.deepEqual(replacements.map(r=>r.key),['victory-road:format/monotype','victory-road:format/type-clause']);
  for(const id of ['late-registration','open-roster','free-agent']){
    const {links}=get('victory-road:format/'+id).binding;
    assert.equal(links.usage,'format-team-commands.js#execute');
    assert.equal(links.delivery,'format-team-commands.js#view');
  }
});

test('Risk challenges settle at Battle Results while contract restrictions and income use their own consumers',()=>{
  const risk=id=>get('victory-road:risk/'+id).binding.links;
  for(const id of require('../victory-road-risk-challenges').types){
    assert.equal(risk(id).lifecycle,'victory-road-risk-settlement.js#settle');
    assert.equal(risk(id).undo,'victory-road-rewards.js#execute');
  }
  assert.equal(risk('devil-s-contract').usage,'token-control-effects.js#curseRemovalRetainedIds');
  assert.equal(risk('no-insurance').usage,'token-control-effects.js#protectionTokenUseReason');
  assert.equal(risk('advance-payment').usage,'cash-income.js#quote');
});

test('Risk continuations preserve dedicated corrections and independent retaliation responses',()=>{
  for(const [id,module] of [['all-in','victory-road-all-in-command'],['mortgage-the-future','victory-road-mortgage']]){
    const {links}=get('victory-road:risk/'+id).binding;
    assert.equal(links.resolution,module+'.js#execute');
    assert.equal(links.undo,links.resolution);
  }
  assert.equal(get('victory-road:risk/all-in').binding.links.response,undefined);
  const {links}=get('victory-road:risk/tax-season').binding;
  assert.equal(links.response,'victory-road-hostile-response.js#open');
  assert.equal(links.usage,'victory-road-tax-choice.js#execute');
  assert.equal(links.lifecycle,'victory-road-tax-season.js#advance');
  assert.equal(links.undo,'referee-resolution-undo.js#reverse');
});

test('Roster binds historical identity, loan return and saved redistribution choices separately',()=>{
  const rowsForGate=rows.filter(r=>r.gateId==='roster');
  assert.equal(rowsForGate.length,9);
  for(const id of ['forced-trade','new-tricks','roster-roulette'])
    assert.equal(get('victory-road:roster/'+id).binding.links.targets,'victory-road-'+id+'.js#source');
  const loan=get('victory-road:roster/loan-shark').binding;
  assert.equal(loan.links.lifecycle,'roster-loans.js#settle');
  assert.equal(loan.links.usage,'roster-loans.js#active');
  assert.equal(loan.links.undo,'referee-resolution-undo.js#reverse');
  for(const gate of ['roster','chaos']){
    const {binding}=get('victory-road:'+gate+'/roster-roulette');
    assert.equal(binding.links.usage,'victory-road-roulette-choice.js#execute');
    assert.ok(binding.tests.includes('scripts/test-victory-road-'+gate+'-combined.js'));
  }
  const waiver=get('victory-road:roster/waiver-claim').binding;
  assert.equal(waiver.links.usage,'victory-road-waiver-choice.js#execute');
  assert.equal(waiver.links.lifecycle,undefined); // No delayed-return path for this reward.
  assert.equal(waiver.links.response,'victory-road-hostile-response.js#open');
});

test('ballots and voluntary exchanges use dedicated procedures rather than hostile reward dispatch',()=>{
  for(const [key,module] of [['roster/pandaemonium','pandaemonium-source'],
      ['chaos/pandaemonium','pandaemonium-source'],['chaos/black-market-crash','black-market-crash']]){
    const {binding}=get('victory-road:'+key);
    assert.equal(binding.links.resolution,module+'.js#execute');
    assert.equal(binding.links.undo,module+'.js#execute');
    assert.equal(binding.links.delivery,module+'.js#view');
    assert.equal(binding.links.response,undefined);
    assert.ok(!binding.modes.includes('response'));
  }
});

test('Chaos distinguishes future setup, free encounters and post-response result choices',()=>{
  const master=get('victory-road:chaos/game-master').binding;
  assert.deepEqual(master.phases,[]);
  assert.equal(master.links.usage,'game-master-commands.js#execute');
  assert.ok(master.operations.includes('grant-action-entitlement'));
  const migration=get('victory-road:chaos/migration').binding;
  assert.equal(migration.links.resolution,'victory-road-migration.js#execute');
  assert.equal(migration.links.usage,'route-action-commands.js#execute');
  assert.equal(migration.links.response,'route-roll-commands.js#execute');
  assert.equal(migration.links.undo,'victory-road-migration.js#execute');
  for(const [id,module] of [['class-shuffle','victory-road-chairs-choice'],['perk-shuffle','victory-road-perk-shuffle-choice']]){
    const {binding}=get('victory-road:chaos/'+id);
    assert.equal(binding.links.usage,module+'.js#execute');
    assert.equal(binding.links.response,'victory-road-hostile-response.js#open');
    assert.ok(binding.tests.includes('scripts/test-victory-road-chaos-combined.js'));
  }
});

test('City access collection stays separate from destination use and Action entitlements',()=>{
  const city=rows.filter(r=>r.gateId==='city');
  assert.equal(city.length,18);
  for(const {key,binding} of city.filter(r=>r.key!=='victory-road:city/headstart')){
    assert.equal(binding.links.resolution,'victory-road-city.js#apply',key);
    assert.equal(binding.links.undo,'victory-road-rewards.js#execute',key);
    assert.equal(binding.links.lifecycle,'victory-road-city.js#bindNextSeries');
    assert.equal(binding.links.response,undefined);
    assert.deepEqual(binding.phases,[]);
    assert.deepEqual(binding.operations,['grant-destination-access']);
  }
  for(const [id,command] of [['route-pass','route-action-commands'],['department-store-vip','department-store-commands'],
      ['ranger-contract','ranger-commands'],['swap-meet','temporary-action-commands']])
    assert.equal(get('victory-road:city/'+id).binding.links.usage,command+'.js#execute');
  const cityHeadstart=get('victory-road:city/headstart').binding;
  assert.deepEqual(cityHeadstart.links,get('victory-road:training/headstart').binding.links);
  assert.deepEqual(cityHeadstart.operations,['grant-action-entitlement']);
});

test('Identity separates permanent acquisition, temporary copying and delayed primary restoration',()=>{
  assert.equal(get('victory-road:identity/promotion').binding.links.lifecycle,'class-change.js#finalize');
  for(const id of ['classy','dual-citizenship']){
    const {binding}=get('victory-road:identity/'+id);
    assert.equal(binding.links.resolution,'victory-road-class-access.js#apply');
    assert.equal(binding.links.usage,'copied-class-access.js#current');
    assert.equal(binding.links.lifecycle,'copied-class-access.js#settle');
    assert.equal(binding.links.undo,'victory-road-rewards.js#execute');
    assert.deepEqual(binding.phases,[]);
  }
  for(const id of ['class-shuffle','identity-crisis']){
    const {binding}=get('victory-road:identity/'+id);
    assert.equal(binding.links.response,'victory-road-hostile-response.js#open');
    assert.equal(binding.links.resolution,'victory-road-hostile-response.js#apply');
    assert.equal(binding.links.undo,'referee-resolution-undo.js#reverse');
    assert.ok(binding.tests.includes('scripts/test-victory-road-identity-combined.js'));
    assert.ok(!binding.tests.includes('scripts/test-victory-road-control-combined.js'));
  }
  assert.equal(get('victory-road:identity/identity-crisis').binding.links.lifecycle,'victory-road-identity-crisis.js#settle');
});

test('Identity Perk offers and redirected replacements retain separate decision commands',()=>{
  for(const id of ['roll-a-perk','perk-ascension']){
    const {binding}=get('victory-road:identity/'+id);
    assert.equal(binding.links.resolution,'victory-road-rewards.js#execute');
    assert.equal(binding.links.usage,'perk-commands.js#execute');
    assert.ok(binding.operations.includes('grant-perk-offer'));
    assert.equal(binding.links.response,undefined);
  }
  const single=get('victory-road:identity/perk-rebrand').binding;
  assert.equal(single.links.usage,'victory-road-perk-choice.js#execute');
  assert.equal(single.links.response,'victory-road-hostile-response.js#open');
  assert.equal(get('victory-road:identity/loadout-reroll').binding.links.usage,undefined);
  assert.equal(get('victory-road:identity/rebrand-token').binding.links.response,undefined);
});

test('Discovery bindings distinguish random exclusions, deliberate choices and private Route reveals',()=>{
  const random=select(rows,{source:'victory-road',operations:'draw-pokemon-options'})
    .filter(r=>r.gateId==='discovery');
  assert.deepEqual(random.map(r=>r.key),['draft-pick','lottery-pick','rare-sighting','swarm']
    .map(id=>'victory-road:discovery/'+id));
  for(const row of random)assert.equal(row.binding.links.response,'victory-road-roll-commands.js#execute');
  const missing=get('victory-road:discovery/missing-piece').binding;
  assert.equal(missing.links.eligibility,'victory-road-missing-piece.js#pool');
  assert.equal(missing.links.response,undefined);
  assert.equal(get('victory-road:discovery/type-radar').binding.links.targets,'victory-road-route-choices.js#radar');
  const survey=get('victory-road:discovery/survey-team').binding;
  assert.ok(!survey.operations.includes('acquire-pokemon'));
  assert.equal(survey.links.resolution,'victory-road-discovery.js#reveal');
  assert.equal(get('victory-road:discovery/swarm').binding.links.lifecycle,'victory-road-route-choices.js#accept');
  for(const id of ['uncharted-territory','deep-expedition'])
    assert.equal(get('victory-road:discovery/'+id).binding.links.resolution,'victory-road-discovery.js#acquire');
});

test('Token Gate bindings preserve draft, credit and queued-spin boundaries with complete reward undo',()=>{
  const tokenRows=rows.filter(r=>r.gateId==='token');
  assert.equal(tokenRows.length,7);
  for(const {binding} of tokenRows)assert.equal(binding.links.undo,'victory-road-rewards.js#execute');
  for(const id of ['token-draft','token-vault']){
    const {binding}=get('victory-road:token/'+id);
    assert.equal(binding.links.eligibility,'victory-road-token-draft.js#pool');
    assert.equal(binding.links.targets,'victory-road-token-draft.js#choices');
    assert.equal(binding.links.response,'victory-road-roll-commands.js#execute');
  }
  const credit=get('victory-road:token/token-contract').binding;
  assert.equal(credit.links.eligibility,'victory-road-token-contract.js#pool');
  assert.equal(credit.links.cost,'victory-road-token-contract.js#quote');
  assert.ok(credit.operations.includes('spend-token-credit'));
  assert.equal(get('victory-road:token/normal-token-combined').binding.links.lifecycle,'victory-road-token-wheel.js#accept');
  const queued=select(tokenRows,{operations:'queue-token-spins'});
  assert.deepEqual(queued.map(r=>r.key),['victory-road:token/double-draw','victory-road:token/triple-draw']);
  for(const {binding} of queued){
    assert.equal(binding.links.usage,'victory-road-token-cascade.js#current');
    assert.equal(binding.links.lifecycle,'victory-road-token-cascade.js#settle');
    assert.ok(!binding.operations.includes('grant-tokens'));
  }
});

test('development bindings retain complete reward undo around source applications and paid or interrupted grants',()=>{
  const development=rows.filter(r=>['training','mastery'].includes(r.gateId));
  assert.equal(development.length,21);
  for(const row of development)
    assert.equal(row.binding.links.undo,'victory-road-rewards.js#execute',row.key);
  const paid=select(development,{operations:'pay-money'});
  assert.deepEqual(paid.map(r=>r.key),['victory-road:mastery/masterpiece']);
  assert.equal(paid[0].binding.links.cost,'victory-road-masterpiece.js#apply');
  const donors=select(development,{operations:'release-pokemon'});
  assert.deepEqual(donors.map(r=>r.key),['victory-road:mastery/dna-splice','victory-road:mastery/inheritance']);
  for(const row of donors){
    assert.equal(row.binding.links.response,'class-shelter-release.js#open');
    assert.ok(row.binding.tests.includes('scripts/test-class-c-shelter-sources.js'));
  }
});

test('timed Training grants defer to existing consumers while random customizations retain their own source',()=>{
  for(const [id,consumer] of [['headstart','provisional-declaration-runtime.js#actionAllowance'],
      ['fast-track','team-form-rules.js#personalNaturalTier']]){
    const {binding}=get('victory-road:training/'+id);
    assert.deepEqual(binding.phases,[]);
    assert.ok(binding.modes.includes('passive'));
    assert.equal(binding.links.usage,consumer);
  }
  assert.equal(get('victory-road:training/ace-pass').binding.links.lifecycle,'team-rule-context.js#grantIsActive');
  for(const id of ['experimentation','move-draft','ability-draft']){
    const {binding}=get('victory-road:mastery/'+id);
    assert.equal(binding.links.targets,'victory-road-experimentation.js#prepare');
    assert.equal(binding.links.resolution,'victory-road-experimentation.js#apply');
    assert.equal(binding.links.response,'victory-road-roll-commands.js#execute');
    assert.ok(binding.tests.includes('scripts/test-victory-road-experimentation.js'));
  }
  const candy=get('victory-road:training/candy-jar').binding;
  assert.equal(candy.links.resolution,'victory-road-rewards.js#execute');
  assert.equal(candy.links.eligibility,'victory-road-candy.js#valid');
  assert.ok(candy.operations.includes('draw-candy-batch'));
});

test('Victory Road grants remain separate from later response and passive protection paths',()=>{
  const controlPackage=get('victory-road:control/control-package').binding;
  assert.equal(controlPackage.links.response,undefined);
  assert.deepEqual(controlPackage.phases,['victoryRoad']);
  for(const [id,choice] of [['insurance-policy','insurance'],['guardian-angel','guardian']]){
    const binding=get('victory-road:sanctuary/'+id).binding;
    assert.equal(binding.links.resolution,id+'.js#apply');
    assert.equal(binding.links.response,choice+'-choice.js#execute');
    assert.deepEqual(binding.phases,[]);
    assert.ok(binding.modes.includes('optional-trigger'));
  }
  const passive=select(rows,{source:'victory-road',modes:'passive'}).map(r=>r.key);
  for(const id of ['safe-haven','protective-custody','witness-protection','jailbreak','full-recovery','ceasefire'])
    assert.ok(passive.includes('victory-road:sanctuary/'+id),id);
});

test('hostile Control rewards link response resolution and undo without inheriting ordinary Token targeting',()=>{
  const hostile=select(rows,{source:'victory-road',modes:'response'}).filter(r=>r.gateId==='control');
  assert.equal(hostile.length,11);
  for(const {binding} of hostile){
    assert.equal(binding.links.response,'victory-road-hostile-response.js#open');
    assert.equal(binding.links.resolution,'victory-road-hostile-response.js#apply');
    assert.equal(binding.links.undo,'referee-resolution-undo.js#reverse');
    assert.ok(binding.tests.includes('scripts/test-victory-road-hostile-response.js'));
  }
  assert.equal(get('victory-road:control/new-tricks').binding.links.targets,'victory-road-new-tricks.js#source');
  for(const id of ['wicked-blow','surging-strikes'])
    assert.equal(get('victory-road:control/'+id).binding.links.eligibility,'victory-road-downgrade.js#candidates');
});

test('Event coverage follows catalog timing and keeps owner protections separate from responses',()=>{
  const expected=data.events.map(e=>'event:'+e.id).sort();
  assert.deepEqual(Object.keys(require('../event-matrix-bindings')).sort(),expected);
  const phases={'gym-opening':'gymStart','post-payout':'gymPayout','victory-road':'victoryRoad'};
  for(const key of expected){
    const {binding,timing,responsePolicy,presenceBoundary}=get(key);
    assert.deepEqual(binding.phases,[phases[timing]],key);
    assert.ok(binding.links.undo && binding.tests.length,key);
    if(timing==='gym-opening')assert.equal(binding.links.lifecycle,'event-pressure-engine.js#evaluate',key);
    if(responsePolicy==='none'){
      assert.equal(binding.links.response,undefined,key);
      assert.ok(!binding.modes.includes('response'),key);
    }
    assert.equal(Boolean(binding.links.protection),presenceBoundary.status==='connected',key);
  }
});

test('Events use their own correction paths even when they share rewards or source families',()=>{
  const links=id=>get('event:'+id).binding.links;
  assert.equal(links('clear-smog').undo,'event-clear-smog.js#correct');
  assert.equal(links('great-reset').undo,'event-great-reset.js#restart');
  assert.equal(links('the-purge').undo,'purge-event-restart.js#apply');
  assert.equal(links('draft-night').resolution,'event-acquisition-market.js#act');
  assert.equal(links('pokemon-auction').resolution,'event-auction-commands.js#execute');
  assert.equal(links('victory-road-choice').resolution,'event-victory-road-choice.js#execute');
  assert.deepEqual(select(rows,{source:'event',operations:'unban-species'}).map(r=>r.id),['pandaemonium']);
  assert.deepEqual(select(rows,{source:'event',operations:'release-pokemon'}).map(r=>r.id),['final-cut','the-purge']);
});

test('recovery and protection bindings identify existing commands without creating response windows',()=>{
  const batch=require('../perk-recovery-matrix-bindings');
  for(const id of ['sticky-hold','backup-save','vulture','perk-broker']){
    const key='perk:'+id,{binding,presenceBoundary}=get(key);
    assert.deepEqual(binding,batch[key],key);
    assert.ok(binding.tests.length,key);
    assert.notEqual(presenceBoundary.status,'source-pending',key);
    assert.deepEqual(binding.phases,[],key);
    assert.equal(binding.links.response,undefined,key);
  }
  const sticky=get('perk:sticky-hold').binding;
  assert.deepEqual(sticky.modes,['passive']);
  assert.equal(sticky.links.protection,'token-control-effects.js#playerHasStickyHold');
  assert.equal(sticky.links.usage,get('token:steal-token').binding.links.resolution);
  assert.equal(sticky.links.undo,undefined);
});

test('Backup Save archives an owned release while Vulture claims a rival release through a separate decision',()=>{
  const backup=get('perk:backup-save').binding,vulture=get('perk:vulture').binding;
  assert.equal(backup.links.targets,'perk-backup-save.js#plan');
  assert.equal(backup.links.resolution,'perk-backup-save.js#archive');
  assert.equal(backup.links.lifecycle,'perk-vulture.js#openForOwner');
  assert.ok(!backup.operations.includes('spend-money'));
  assert.ok(vulture.operations.includes('spend-money'));
  assert.equal(vulture.links.resolution,'perk-vulture.js#execute');
  assert.equal(vulture.links.undo,'perk-vulture.js#reverse');
  assert.equal(vulture.links.lifecycle,'perk-vulture.js#withoutOffer');
});

test('Perk Broker points to offer generation, command replay and acquisition correction',()=>{
  const broker=get('perk:perk-broker').binding;
  assert.deepEqual(broker.operations,['reroll-perk-offer']);
  assert.equal(broker.links.eligibility,'perk-acquisition.js#createEngine');
  assert.equal(broker.links.resolution,'perk-commands.js#execute');
  assert.equal(broker.links.undo,'perk-undo.js#reverse');
});

test('battle Perks cover the existing slot and Specialist registries with private draft choices',()=>{
  const batch=require('../perk-battle-matrix-bindings');
  const choices=require('../perk-battle-choices');
  for(const [key,binding] of Object.entries(batch)){
    const row=get(key);
    assert.deepEqual(row.binding,binding,key);
    assert.ok(binding.tests.length,key);
    assert.notEqual(row.presenceBoundary.status,'source-pending',key);
    if(row.presenceBoundary.status==='connected')assert.ok(binding.links.protection,key);
  }
  assert.equal(batch['perk:spotlight-battle'].links.resolution,'token-control-effects.js#resolveStealPokemon');
  assert.equal(batch['perk:anti-carry'].links.targets,'perk-battle-finish.js#leaders');
  assert.deepEqual(batch['perk:heist'].phases,['gymPayout']);
  assert.equal(batch['perk:heist'].links.protection,'perk-heist.js#resume');
  assert.equal(batch['perk:grudge-match'].links.resolution,'perk-runtime.js#grudgeResult');
  assert.equal(batch['perk:final-gambit'].links.delivery,'perk-final-gambit.js#project');
  assert.equal(batch['perk:fresh-blood'].links.eligibility,'perk-battle-choices.js#broughtBefore');
  assert.equal(batch['perk:stabmons'].links.resolution,'perk-move-formats.js#open');
  assert.equal(batch['perk:bluntmons'].links.resolution,'victory-road-bluntmons.js#apply');
  assert.equal(batch['perk:competitive-battler'].links.lifecycle,'team-build-validation.js#heldItemAccess');
  assert.ok(batch['perk:gimmick-guy'].operations.includes('spend-perk-use'));
  for(const id of [...choices.slotPerks,...Object.keys(choices.specialists),'gimmick-guy']){
    const {phases,links}=batch['perk:'+id];
    assert.deepEqual(phases,['teamBuild','teamLock'],id);
    assert.equal(links.delivery,'private-draft-snapshots.js#project',id);
    assert.equal(links.undo,'perk-battle-choices.js#remove',id);
  }
  assert.equal(batch['perk:field-specialist'].links.lifecycle,'team-rule-context.js#pokemonRules');
  assert.equal(batch['perk:move-maniac'].links.resolution,'team-access-rules.js#create');
  assert.equal(batch['perk:limit-testing'].links.lifecycle,'limit-testing.js#commit');
  assert.equal(batch['perk:limit-removal'].links.lifecycle,'team-form-rules.js#partySlotRules');
});

test('private Preview reports stay distinct from slot benefits and reversible owner choices',()=>{
  const perk=id=>get('perk:'+id).binding;
  assert.equal(perk('ace-slot').links.resolution,'team-form-rules.js#partySlotRules');
  assert.deepEqual(perk('sixth-man').phases,['rivalBattles']);
  assert.equal(perk('low-tier-menace').links.usage,'perk-runtime.js#lockedBattleSpecies');
  assert.equal(perk('scout-network').links.undo,undefined);
  assert.equal(perk('pit-stop').links.eligibility,'perk-party-edits.js#pitBattle');
  assert.equal(perk('instant-fusion').links.lifecycle,'referee-lifecycle.js#settle');
  for(const id of ['bench-boss','counter-team']){
    assert.equal(perk(id).links.lifecycle,'format-team-commands.js#settle');
    assert.equal(perk(id).links.delivery,'format-team-commands.js#view');
  }
  for(const id of ['minor-inconvenience','threat-assessment']){
    assert.equal(perk(id).links.delivery,'perk-team-reveals.js#project');
    assert.equal(perk(id).links.undo,undefined);
  }
  for(const [id,delivery] of [['scout-network','private-gameplay-delivery'],['weak-spot','team-preview-modifiers']]){
    assert.deepEqual(perk(id).phases,['teamPreview']);
    assert.equal(perk(id).links.delivery,delivery+'.js#project');
  }
});

test('species Perks preserve timing, target source and the redesigned Market identity',()=>{
  const perk=id=>get('perk:'+id).binding;
  assert.deepEqual(perk('meta-maker').phases,['gymStart']);
  assert.equal(perk('meta-maker').links.targets,'perk-species-restrict.js#metaMakerOptions');
  assert.deepEqual(perk('power-limiter').phases,['gymPayout']);
  assert.equal(perk('power-limiter').links.targets,'perk-species-restrict.js#fielded');
  assert.deepEqual(perk('a-bigger-blacker-market-unban').phases,['teamBuild','endGym']);
  assert.notEqual(perk('a-bigger-blacker-market')?.links.resolution,'perk-market-unban.js#apply');
});

test('development Perks distinguish recurring Coaching from consumables and retain source-owned declarations',()=>{
  const rules=require('../perk-development-rules');
  for(const id of Object.keys(rules.names)){
    const {binding,consumable}=get('perk:'+id);
    assert.deepEqual(binding.phases,['action','teamBuild','shopping']);
    assert.ok(binding.operations.includes('grant-'+rules.kind(id)),id);
    assert.equal(binding.operations.includes('spend-perk-use'),consumable,id);
    assert.equal(binding.links.resolution,'perk-development.js#resolve');
    assert.equal(binding.links.lifecycle,'perk-development.js#undoDeclaration');
  }
  for(const [id,token] of [['the-great-reset','clear-smog'],['team-rocket','steal-token']]){
    const source=get('perk:'+id).binding.links,root=get('token:'+token).binding.links;
    for(const facet of ['resolution','response','undo'])assert.equal(source[facet],root[facet],id);
    assert.notEqual(source.usage,root.usage,id);
  }
});

test('reviewed reward Perks point to existing evidence and keep inventory grants separate from activation',()=>{
  const bindings=require('../perk-reward-matrix-bindings');
  assert.equal(bindings['perk:old-reliable'].links.resolution,'perk-party-history.js#award');
  assert.equal(bindings['perk:cursed-blessing'].links.resolution,'perk-runtime.js#gymResultPerks');
  const grants=require('../perk-runtime').gymStartPerks;
  for(const [key,binding] of Object.entries(bindings)){
    const row=get(key);
    assert.equal(row.kind,'perk',key);
    assert.deepEqual(row.binding,binding,key);
    assert.ok(binding.links.undo && binding.tests.length,key);
    assert.notEqual(row.presenceBoundary.status,'source-pending',key);
  }
  for(const id of ['mr-beast','dreamer','blockade','foresight','arena-trap','invisibility-cloak','family-business']){
    const binding=bindings['perk:'+id];
    assert.deepEqual(binding.phases,['gymStart'],id);
    assert.deepEqual(binding.operations,[grants[id].catalogId==='legacy-ticket'?'grant-legacy-ticket':'grant-tokens'],id);
    assert.equal(binding.links.resolution,'perk-runtime.js#gymStartInventoryGrants',id);
    assert.equal(binding.links.undo,'referee-boundary-undo.js#reverse',id);
  }
  assert.equal(bindings['perk:elite-sponsor'].links.resolution,'perk-runtime.js#applyEliteSponsorPayments');
});

test('Gym Perks separate cash, Badge and Momentum calculations from pre-payment decisions',()=>{
  const rewards={
    gymResultPerks:['interest','fair-play-bonus','fan-favorite','battle-pass','hype-sponsor','fresh-rotation',
      'stubborn','type-sponsor','matching-outfits','budget-build','small-sponsor'],
    rivalBattleCash:['income-perk'],gymMomentumAwards:['close-game','last-place-luck'],
    gymBadgeAwards:['badge-master','comeback-kid'],rivalUpsetAwards:['punching-up','underdog-story','beatdown']
  };
  for(const [calculator,ids] of Object.entries(rewards))for(const id of ids){
    const {links,phases}=get('perk:'+id).binding;
    assert.ok(phases.includes('gymPayout'),id);
    assert.equal(links.resolution,'perk-runtime.js#'+calculator,id);
    assert.equal(links.undo,'gym-payment-undo.js#reverse',id);
  }
  const perk=id=>get('perk:'+id).binding;
  assert.equal(perk('beatdown').links.usage,'perk-beatdown.js#choose');
  assert.equal(perk('small-sponsor').links.targets,'perk-battle-choices.js#choice');
  assert.equal(perk('badge-bandit').links.protection,'perk-badge-bandit.js#resume');
  assert.equal(perk('badge-bandit').links.undo,'perk-badge-bandit.js#reverse');
  assert.ok(!perk('secret-badge').operations.includes('grant-badge'));
});

test('party Level grants retain omission rules and the payment inverse',()=>{
  for(const id of ['pokerus','homegrown','iron-wall','specialist-bonus','bench-warmer']){
    const {links}=get('perk:'+id).binding;
    assert.equal(links.resolution,'perk-party-levels.js#apply',id);
    assert.equal(links.undo,'gym-payment-undo.js#reverse',id);
    const lost=require('../perk-party-levels').lostWhenBenched({sourceType:'party-level-perk',perkId:id});
    assert.equal(links.lifecycle==='perk-party-levels.js#lostWhenBenched',lost,id);
  }
});

test('trade, Shop and Legacy Perks preserve source-specific correction paths',()=>{
  for(const [id,source] of Object.entries({
    middleman:'transaction-commands','trade-school':'transaction-commands','insurance-fraud':'referee-resolution-undo',
    'broke-boy-bonus':'perk-broke-boy-bonus','the-sell-mechanic':'shop-orders',bill:'legacy-services',
    'old-friends':'legacy-services'
  }))assert.equal(get('perk:'+id).binding.links.undo,source+'.js#reverse',id);
});

test('passive allowances retain their location, locked team and ballot boundaries',()=>{
  const links=id=>get('perk:'+id).binding.links;
  assert.equal(links('extra-action').resolution,'provisional-declaration-runtime.js#actionAllowance');
  assert.equal(links('tunnel-vision').eligibility,'provisional-declaration-runtime.js#actionAllowanceForLocation');
  assert.equal(links('reinforcements').lifecycle,'server-team-rules.js#buildLockedTeam');
  assert.equal(links('reserve-captain').usage,'ranger-reserve-commands.js#execute');
  assert.equal(links('lobbyist').undo,get('event:ban-list').binding.links.undo);
});

test('reviewed Action Perks match catalog identities and spend uses only for visit passes',()=>{
  const batch=require('../perk-action-matrix-bindings');
  const passes=['grotto-pass','ranger-pass','graveyard-pass','team-medic','dragon-pass','breeder-pass','r-d-trial'];
  const benefits=['encounter-pro','route-cartographer','family-reunion','deja-vu','grotto-regular',
    'clearance-hunter','quest-log','house-player','training-account','grave-picker','undertaker',
    'full-service','rental-scout','shop-regular','black-market'];
  assert.deepEqual(Object.keys(batch).sort(),[...passes,...benefits].map(id=>'perk:'+id).sort());
  for(const [key,binding] of Object.entries(batch)){
    const row=get(key);
    assert.deepEqual(row.binding,binding,key);
    assert.ok(binding.phases.includes('action') && binding.links.undo && binding.tests.length,key);
    assert.equal(row.consumable,passes.includes(row.id),key);
    assert.equal(binding.operations.includes('spend-perk-use'),row.consumable,key);
  }
  for(const id of ['dragon-pass','breeder-pass','r-d-trial']){
    assert.equal(get('perk:'+id).binding.links.eligibility,'perk-runtime.js#frontierPasses');
    assert.equal(get('perk:'+id).binding.links.undo,'frontier-commands.js#reverse');
  }
});

test('Route and facility Perks retain private delivery, visit timing and distinct correction paths',()=>{
  const perk=id=>get('perk:'+id).binding;
  for(const id of ['route-cartographer','deja-vu'])
    assert.equal(perk(id).links.delivery,'route-private-runtime.js#project');
  assert.equal(perk('family-reunion').links.undo,'route-undo.js#reverse');
  assert.equal(perk('encounter-pro').links.undo,'route-start-undo.js#reverse');
  assert.equal(perk('deja-vu').links.undo,'route-undo.js#reverseReroll');
  assert.deepEqual(perk('rental-scout').phases,['gymStart','action']);
  assert.equal(perk('rental-scout').links.delivery,'ranger-visit.js#scoutOption');
  assert.deepEqual(perk('black-market').phases,['action','shopping','marketWatcher']);
  assert.equal(perk('black-market').links.usage,'shop-checkout.js#blackMarketAvailable');
  assert.deepEqual(perk('shop-regular').phases,['action','shopping','marketWatcher']);
  assert.equal(perk('shop-regular').links.eligibility,'shop-checkout.js#regularAvailable');
});

test('every Action destination has a reviewed visit path and retains separate service boundaries',()=>{
  const expected=['routes',...Object.keys(data.locations)].map(id=>'action:'+id)
    .concat(data.temporary.map(r=>'temporary-action:'+r.id)).sort();
  assert.deepEqual(Object.keys(require('../action-matrix-bindings')).sort(),expected);
  for(const key of expected){
    const row=get(key);
    assert.ok(select(rows,{surfaces:'actions',phases:'action',modes:'manual'}).includes(row),key);
    assert.ok(row.binding.links.undo && row.binding.tests.length,key);
    assert.equal(row.presenceBoundary,null,key);
  }
  assert.equal(get('action:battle-tent').binding.links.resolution,'frontier-commands.js#execute');
  assert.deepEqual(select(rows,{source:'action',surfaces:'routes'}).map(r=>r.id),['routes']);
  assert.deepEqual(get('action:legacy-access').binding.surfaces,['actions']);
  assert.equal(get('action:routes').binding.links.undo,'route-start-undo.js#reverse');
  assert.equal(get('action:legacy-access').binding.links.undo,'legacy-visit.js#reverse');
});

test('temporary visits distinguish saved offers, direct protection and species sanctions',()=>{
  const links=id=>get('temporary-action:'+id).binding.links;
  for(const {id} of data.temporary){
    const offer=['dragons-den','vending-machine'].includes(id);
    assert.equal(links(id).eligibility,'temporary-action-runtime.js#available');
    assert.equal(links(id).usage,'temporary-action-runtime.js#finish');
    assert.equal(links(id).undo,offer?'temporary-offer-commands.js#reverse':'temporary-action-commands.js#reverse');
    assert.equal(get('temporary-action:'+id).binding.modes.includes('required-choice'),offer);
  }
  for(const id of ['repo-office','swap-meet']){
    assert.equal(links(id).protection,'temporary-action-presence.js#open');
    assert.equal(links(id).response,undefined);
  }
  assert.equal(links('sanctions-office').protection,'token-control-effects.js#interceptEffectWithSubstitute');
  assert.equal(links('estate-office').protection,'temporary-action-shelter.js#offer');
  assert.notEqual(links('dragons-den').lifecycle,links('vending-machine').lifecycle);
});

test('distinct Purge policies and composite family boundaries cannot leak by name',()=>{
  assert.equal(get('modifier:inventory-purge').presenceBoundary.status,'connected');
  assert.equal(get('event:the-purge').presenceBoundary.status,'not-applicable');
  assert.equal(get('token:purge').presenceBoundary,null);
  assert.equal(matrix.groups.length,data.presence.filter(r=>['class','action','lifecycle'].includes(r.source)).length);
  assert.equal(sample.presenceBoundary,null);
});

test('binding schema rejects invented status, ambiguous timing, missing exports and broken evidence',()=>{
  const {key,binding}=sample;
  for (const bad of [{verifiedComplete:true},{modes:['ready']},{phases:['any']},{tests:['../secret.js']},
    {links:{resolution:'../app.js#resolve'}}])
    assert.throws(()=>validateBinding(key,{...binding,...bad}),/Invalid/);
  assert.throws(()=>build(data,{'class:unknown':binding}),/Orphan/);
  assert.throws(()=>check(build(data,{[key]:{...binding,links:{resolution:'class-appraisal.js#missing'}}})),/Missing export/);
  assert.throws(()=>check(build(data,{[key]:{...binding,tests:['scripts/test-absent-file.js']}})),/Missing test/);
});

test('queries use explicit binding metadata only and expose incomplete review',()=>{
  assert.ok(select(rows,{source:'class',phases:'action',modes:'manual',surfaces:'referee'}).includes(sample));
  assert.ok(select(rows,{operations:'release-pokemon'}).includes(get('token:quick-ball-token')));
  const unbound=build(data,{}).rows;
  assert.equal(select(unbound,{modes:'manual'}).length,0);
  assert.equal(select(unbound,{missing:'resolution'}).length,rows.length);
  assert.ok(select(rows,{presence:'connected'}).includes(get('modifier:inventory-purge')));
});

test('public usage fields remain distinct from private opportunities and runtime decisions',()=>{
  const {publicAfterReveal,ownerOnly}=matrix.visibility;
  for (const field of ['remainingCharges','maximumCharges','used']) assert.ok(publicAfterReveal.includes(field));
  for (const field of ['available','reason','targets','hiddenRewards','responseOptions','selections','opportunities'])
    assert.ok(ownerOnly.includes(field) && !publicAfterReveal.includes(field));
  for (const row of rows) assert.ok(!Object.hasOwn(row,'available') && !Object.hasOwn(row,'verifiedComplete'));
});

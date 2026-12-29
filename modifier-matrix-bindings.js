'use strict';

// Navigation only. The opening adapter checks the saved selection. Resolution
// points to the consumer, which may run much later than activation. For a
// passive rule with many consumers, undo points to removing the source.
const opening = 'opening-modifier-adapters.js#resolve';
const facility = 'modifier-facility-commands.js#execute';
const development = 'modifier-development-commands.js#execute';
const prices = 'modifier-facilities.js#visitPrice';
const payout = 'modifier-economy.js#payout';
const settle = 'modifier-development-commands.js#settleAtPayout';
const start = ['gymStart'];
const beforeLock = ['gymStart','action','teamBuild'];
const routes = ['actions','routes'];
const actionRules = name => 'modifier-action-rules.js#'+name;

function modifier(trigger,operations,resolution,tests,options={}) {
  const {modes=['passive'],phases=['action'],surfaces=['actions'],...links}=options;
  return {
    modes,phases,surfaces,trigger,operations,
    links:{eligibility:'modifier-selection.js#assess',usage:opening,resolution,...links},
    tests:tests.map(name=>'scripts/test-'+name+'.js')
  };
}

function grant(trigger,links={}) {
  return modifier(trigger,['grant-tokens'],'modifier-resource-grant-commands.js#grantTokens',
    ['modifier-resource-grants','opening-modifier-adapters'],{
      modes:['automatic'],phases:start,surfaces:['referee','sheet'],
      undo:'modifier-resource-grant-commands.js#execute',...links
    });
}

function payment(trigger,links={}) {
  return modifier(trigger,['credit-money'],payout,['modifier-economy','gym-payment'],{
    modes:['automatic'],phases:['gymPayout'],surfaces:['battle'],
    lifecycle:'gym-payment-commands.js#execute',undo:'gym-payment-undo.js#reverse',...links
  });
}

function actionPrice(trigger) {
  return modifier(trigger,['change-price'],'modifier-economy.js#actionPrice',
    ['modifier-economy','game-corner-commands'],{
      surfaces:routes,cost:actionRules('actionPrice'),undo:'modifier-economy-commands.js#execute'
    });
}

function visit(trigger,operations,resolution,test,links={}) {
  return modifier(trigger,operations,resolution,['modifier-facilities',test],{undo:facility,...links});
}

function frontier(trigger,operation,resolution,links={}) {
  return visit(trigger,[operation],resolution,'frontier-commands',{
    usage:'modifier-facilities.js#frontierRules',undo:'frontier-commands.js#reverse',...links
  });
}

function allowance(trigger,tests,links={}) {
  return modifier(trigger,['grant-action'],actionRules('additionalActions'),tests,{
    usage:'provisional-declaration-runtime.js#actionAllowance',undo:facility,...links
  });
}

function location(trigger,closure) {
  const cost=actionRules('visitCost');
  return visit(trigger,[closure?'close-location':'change-action-cost'],
    closure?actionRules('closureReason'):cost,'token-browser',{
      targets:'modifier-facility-commands.js#'+(closure?'closurePool':'pricingPool'),
      ...(closure?{}:{cost})
    });
}

// Team clauses operate on effective sets. The final Party can be selected
// during Preview when Late Registration supplies a larger initial pool.
const validation = name => 'team-build-validation.js#'+name;
const feasibleParty = 'modifier-party-types.js#firstTrainerWithoutLegalParty';
const gymEnd = 'modifier-gym-end.js#settle';
const finalParty = ['teamBuild','teamLock','teamPreview'];

function team(trigger,operation,resolution,links={},tests=[]) {
  return modifier(trigger,[operation],resolution,[...tests,'gym-payment','token-browser'],{
    phases:finalParty,surfaces:['team-builder','battle'],usage:'server-team-rules.js#validateTeam',
    lifecycle:settle,undo:facility,...links
  });
}

function clause(trigger,operation,links={},tests=['server-team-rules']) {
  return team(trigger,operation,validation('partyModifierIssues'),
    {usage:validation('activePartyClauses'),...links},tests);
}

function typeClause(trigger) {
  return clause(trigger,'require-types',{eligibility:'modifier-party-types.js#legalTargets',
    targets:'modifier-party-types.js#parameters'},['opening-roster-feasibility']);
}

function returning(trigger) {
  return clause(trigger,'check-returning-party',{eligibility:'modifier-party-history.js#parameters',
    targets:validation('returningPartyRule')},['opening-roster-feasibility']);
}

function license(trigger,targets='team-permission-rules.js#abilityLicenses') {
  return team(trigger,'grant-ability-access',validation('checkAbilityLicenses'),
    {targets,usage:'server-team-rules.js#buildLockedTeam'});
}

function partyPayment(trigger,operation,links={}) {
  return modifier(trigger,[operation],payout,['gym-payment','token-browser'],{
    modes:['automatic'],phases:['gymPayout'],surfaces:['battle'],
    lifecycle:'gym-payment-commands.js#execute',undo:'gym-payment-undo.js#reverse',...links
  });
}

function embargo(trigger,operation) {
  return team(trigger,operation,'team-access-rules.js#create',
    {targets:'team-permission-rules.js#appliesToPokemon',usage:'server-team-rules.js#accessIssues'},
    ['action-locations-browser']);
}

function tierShift(trigger) {
  return team(trigger,'change-natural-tier','team-form-rules.js#gymNaturalTier',{
    phases:[],surfaces:['actions','team-builder','battle','victory-road'],
    usage:'team-form-rules.js#personalNaturalTier',lifecycle:gymEnd
  },['modifier-resource-grants','ranger-commands']);
}

function exhibition(trigger,operation,links={},tests=[]) {
  return team(trigger,operation,'team-access-context.js#create',
    {usage:'server-team-rules.js#accessIssues',...links},tests);
}

function moveBan(trigger) {
  return clause(trigger,'restrict-moves',{resolution:validation('moveRestriction')});
}

function itemBan(trigger) {
  return clause(trigger,'restrict-items',{resolution:validation('heldItemRestriction')},[]);
}

function equipment(trigger) {
  return clause(trigger,'grant-item-access',{resolution:validation('heldItemAccess'),
    targets:'team-permission-rules.js#create'},[]);
}

// At Preview the server commits only the fields permitted for visible slots.
// Historical snapshots still go through the public team projection.
function disclosure(trigger,operation) {
  return team(trigger,operation,'server-team-rules.js#commitPreview',{
    phases:['teamPreview'],surfaces:['battle'],usage:'gameplay-visibility.js#publicSlots',
    delivery:'private-team-snapshots.js#publicTeam'
  },['open-teamsheets','battle-report-commands']);
}

function battleDraft(trigger,operation) {
  const command='modifier-battle-drafts.js#execute';
  return team(trigger,operation,command,{
    modes:['required-choice'],eligibility:'modifier-battle-drafts.js#supported',
    targets:'post-roll-battle-draft.js#drawBatch',usage:'modifier-battle-drafts.js#lockError',
    response:'referee-route-reroll.js#declare',delivery:'modifier-battle-drafts.js#project',undo:command
  },['battle-draft-apex-contract']);
}

const entry = 'class-window-commands.js#gymEntry';
const boundaryUndo = 'referee-boundary-undo.js#reverse';
const road = name => 'victory-road-runtime.js#'+name;
const spin = 'victory-road-roll-commands.js#execute';
const flow = 'opening-flow-commands.js#execute';

function classAssignment(trigger,operation,resolution,links={},tests=[]) {
  return modifier(trigger,[operation],resolution,['gym-payment','token-browser',...tests],{
    modes:['automatic'],phases:['gymStart','action','endGym'],surfaces:['referee','sheet'],
    usage:entry,lifecycle:'modifier-identity-crisis.js#settle',undo:boundaryUndo,...links
  });
}

function roadRule(trigger,operation,resolution,links={}) {
  return modifier(trigger,[operation],resolution,['opening-modifier-adapters','gym-payment','token-browser'],{
    phases:['victoryRoad'],surfaces:['victory-road'],usage:road('startRoll'),lifecycle:gymEnd,undo:facility,...links
  });
}

function gateChoice(trigger,operation,links={}) {
  return roadRule(trigger,operation,spin,{
    modes:['required-choice'],targets:road('gateChoices'),undo:spin,...links
  });
}

function eventRule(trigger,operation) {
  return modifier(trigger,[operation],'event-pressure-engine.js#evaluate',
    ['gym-opening','event-modifier-eligibility','event-pressure'],{
      modes:['automatic'],phases:start,surfaces:['referee'],usage:'opening-event-modifiers.js#providersFor',
      targets:'event-roster.js#eligibility',lifecycle:flow,undo:'event-pressure-engine.js#undo'
    });
}

module.exports = {
  // F1 and M3 — opening grants, optional choices and temporary resources.
  'modifier:league-stimulus':modifier('Credit every Trainer when the saved opening resolves',
    ['credit-money'],'gym-opening-commands.js#stimulusGrants',['gym-opening','opening-modifier-adapters'],
    {modes:['automatic'],phases:start,surfaces:['referee'],undo:'gym-opening-commands.js#execute'}),
  'modifier:encounter-grant':grant('Give every Trainer an Extra Encounter Token'),
  'modifier:reroll-grant':grant('Give every Trainer a Reroll Token'),
  'modifier:token-drop':grant('Save one random eligible low-price Token for each Trainer',
    {targets:'modifier-resource-grant-commands.js#tokenDropPool'}),
  'modifier:badge-grant':modifier('Add a temporary Badge Point to each Trainer’s budget',
    ['grant-badge'],'modifier-development-commands.js#grantBadges',['modifier-development','gym-payment'],
    {modes:['automatic'],phases:start,surfaces:['team-builder'],lifecycle:settle,undo:development}),
  'modifier:tm-giveaway':modifier('Give each Trainer a random eligible TM',
    ['grant-tm'],'modifier-development-commands.js#grantTms',['modifier-development','modifier-resource-grants'],
    {modes:['automatic'],phases:start,surfaces:['sheet'],targets:'modifier-development-commands.js#tmPool',undo:development}),
  'modifier:item-rental':modifier('Each Trainer may borrow an item from the shared five-item pool before lock',
    ['rent-item'],development,['modifier-development','modifier-resource-grants','gym-payment'],
    {modes:['optional-trigger'],phases:beforeLock,surfaces:['referee','team-builder'],
      targets:'modifier-development-commands.js#itemPool',lifecycle:settle,undo:development}),
  'modifier:move-tutor-day':modifier('Teach one eligible Pokémon a legal move before lock',
    ['grant-move-access'],development,['modifier-development','token-browser'],
    {modes:['optional-trigger'],phases:beforeLock,surfaces:['referee','team-builder'],
      targets:'modifier-development-commands.js#tutorCandidates',lifecycle:settle,undo:development}),

  // M4 and the High Stakes multiplier from M5.3.
  'modifier:prize-money':payment('Add a flat award after normal Rival Battle multipliers'),
  'modifier:hazard-pay':payment('Calculate each award from the current Gym’s Modifier Load',
    {usage:actionRules('modifierLoad')}),
  'modifier:knockout-bonus':payment('Credit the Trainer for opposing knockouts across Rival Battles',
    {targets:'modifier-economy.js#playerKnockouts'}),
  'modifier:high-stakes':modifier('Multiply only normal Rival Battle earnings before flat bonuses',
    ['multiply-payout'],'perk-runtime.js#rivalBattleCash',['gym-payment','token-browser'],
    {modes:['automatic'],phases:['gymPayout'],surfaces:['battle'],
      lifecycle:'gym-payment-commands.js#execute',undo:'gym-payment-undo.js#reverse'}),
  'modifier:cost-of-living':actionPrice('Raise paid Action location prices while preserving free services'),
  'modifier:sale-week':actionPrice('Reduce paid Action location prices to a minimum of zero'),
  'modifier:curse-bounty':modifier('Credit the first qualifying player-controlled removal of an own Curse',
    ['credit-money'],'modifier-economy.js#awardCurseBounty',['modifier-economy','pokemon-center-commands'],
    {modes:['automatic'],phases:[],surfaces:['actions','referee'],undo:'modifier-economy.js#reverseBounty'}),
  'modifier:curse-insurance':modifier('Pay each affected Trainer on their first successful new Curse this Gym',
    ['credit-money'],'modifier-economy.js#awardCurseInsurance',['modifier-economy','referee-toxic-orb'],
    {modes:['automatic'],phases:[],surfaces:['referee'],targets:'modifier-economy.js#successfulCurseRecipients',
      undo:'modifier-economy.js#reverseInsurance'}),

  // M5 — facility-specific offers, prices, credits and visit history.
  'modifier:move-research-grant':frontier('Guarantee a move-focused normal Frontier offer',
    'guarantee-offer','modifier-facilities.js#ensureFrontierOffers',{targets:'modifier-facilities.js#moveFocused'}),
  'modifier:ability-research-grant':frontier('Guarantee an Ability-focused normal Frontier offer',
    'guarantee-offer','modifier-facilities.js#ensureFrontierOffers',{targets:'modifier-facilities.js#abilityFocused'}),
  'modifier:frontier-vip':frontier('Increase Frontier offer count and Training Credit',
    'upgrade-visit','frontier-commands.js#execute'),
  'modifier:research-breakthrough':frontier('Double the normal chance to upgrade a Frontier offer',
    'change-offer-odds','frontier-commands.js#rollOffers'),
  'modifier:intensive-training':frontier('Grant an additional Level for Daycare training',
    'grant-level','frontier-training-commands.js#apply',{undo:'frontier-training-commands.js#reverse'}),
  'modifier:department-store-vip':visit('Improve normal Store savings and the discount cap',
    ['change-price'],'department-store-visit.js#start','department-store-commands',
    {cost:'modifier-facilities.js#departmentRules',undo:'department-store-visit.js#reverse'}),
  'modifier:center-subsidy':visit('Increase the free treatment limit and reduce paid treatment prices',
    ['change-price','increase-treatment-limit'],'pokemon-center-visit.js#start','pokemon-center-commands',
    {cost:'modifier-facilities.js#centerRules',undo:'pokemon-center-visit.js#reverse'}),
  'modifier:ranger-mobilization':visit('Include a free Field Service with the Battle Report',
    ['grant-service'],'ranger-visit.js#start','ranger-commands',
    {usage:'modifier-facilities.js#rangerRules',undo:'ranger-visit.js#reverse'}),
  'modifier:casino-night':visit('Add House Credit when opening a Game Corner visit',
    ['grant-credit'],'game-corner-visit.js#start','game-corner-commands',
    {cost:'modifier-facilities.js#cornerPrice',undo:'game-corner-visit.js#reverse'}),
  'modifier:loyalty-program':visit('Use location credit during the second visit to an eligible facility',
    ['grant-credit'],prices,'pokemon-center-commands',{cost:prices,usage:'modifier-facilities.js#paymentEvidence'}),
  'modifier:city-pass':visit('Discount the first paid service at up to three different eligible facilities',
    ['change-price'],prices,'pokemon-center-commands',{cost:prices,usage:'modifier-facilities.js#paymentEvidence'}),
  'modifier:rescue-week':visit('Halve the eligible restoration cost at the Pokémon Center',
    ['change-price'],'pokemon-center-commands.js#execute','pokemon-center-commands',
    {cost:prices,undo:'pokemon-center-commands.js#reverse'}),
  'modifier:sellers-market':visit('Increase resale value only for eligible stock held at Gym Start',
    ['change-resale-value'],'department-store-commands.js#execute','department-store-commands',
    {targets:'modifier-facilities.js#sellersMarketOwns',usage:'modifier-facilities.js#captureGymStart',
      undo:'department-store-commands.js#reverse'}),
  'modifier:dark-moon':visit('Raise Graveyard Rite quality without changing sacrifice value',
    ['upgrade-offer'],'graveyard-sacrifice.js#rollRiteOffer','graveyard-commands',
    {usage:'graveyard-sacrifice.js#apply',undo:'graveyard-sacrifice.js#reverse'}),

  // M6 — allowance, visit restrictions and distinct Action/cash discounts.
  'modifier:extended-hours':allowance('Include the extra Action in the capped Gym allowance',
    ['action-cap','modifier-facilities']),
  'modifier:public-transit':allowance('Regain one Action after visiting three different non-Route locations',
    ['opening-modifier-adapters','token-browser'],{targets:actionRules('visits')}),
  'modifier:maintenance-day':location('Close one eligible non-Route location',true),
  'modifier:power-outage':location('Close two distinct eligible non-Route locations',true),
  'modifier:transit-strike':location('Charge two Actions for visits to the selected open location',false),
  'modifier:express-service':location('Waive each Trainer’s first Action cost at the selected location',false),
  'modifier:route-rush':modifier('Waive the Action cost of the first Route exploration',
    ['change-action-cost'],actionRules('routeCost'),['route-action-commands','token-browser'],
    {surfaces:routes,cost:actionRules('routeCost'),undo:'route-start-undo.js#reverse'}),
  'modifier:free-exploration':modifier('Waive the cash cost of the first paid Extra Encounter purchase',
    ['change-price'],actionRules('extraEncounterQuote'),['route-action-commands','token-browser'],
    {surfaces:routes,usage:actionRules('freeExploration'),cost:'route-purchase-command.js#apply',undo:facility}),

  // M7 — population changes, temporary access and acquisition decisions.
  'modifier:migration-shift':population('Permanently replace eligible unrevealed residents',
    'replace-residents','migrate','reverseMigration',{targets:populationPath('migrationAvailability')}),
  'modifier:native-season':population('Temporarily replace hidden permanent slots with seasonal residents',
    'replace-residents','migrate','swapSeason',{targets:populationPath('knownSeasonSlots'),lifecycle:settle}),
  'modifier:new-arrivals':population('Add a permanent resident to each Route',
    'add-residents','routeAdditions','reverseRouteAdditions'),
  'modifier:cross-regional-migration':population('Add temporary non-native residents for this Gym',
    'add-residents','routeAdditions','reverseRouteAdditions',
    {usage:populationPath('regionalVisitors'),lifecycle:settle}),
  'modifier:loaner-program':modifier('Choose a temporary Pokémon from the shared pool before personal lock',
    ['rent-pokemon'],populationPath('choice'),['opening-acquisition-adapters','token-browser'],{
      modes:['optional-trigger'],phases:[...beforeLock,'teamLock'],surfaces:['referee','team-builder'],
      targets:populationPath('loanerPool'),lifecycle:settle,undo:populationPath('choice')
    }),
  'modifier:buyback-program':release('Release an eligible evolved Pokémon for its tier-based payment',
    'modifier-roster-market.js#releaseTerms'),
  'modifier:catch-release':release('Decide whether to release a newly acquired Pokémon immediately for money',
    actionRules('catchReleaseOffer')),
  'modifier:trading-season':modifier('Credit each Trainer once for a qualifying completed Pokémon trade',
    ['credit-money'],'modifier-roster-market.js#tradeAwards',['transaction-commands','token-browser'],
    {modes:['automatic'],phases:[],surfaces:['referee'],usage:'transaction-commands.js#execute',
      undo:'transaction-commands.js#reverse'}),
  'modifier:type-injection':routeChoice('Choose a free temporary Type Injection','inject-residents',
    'modifier-route-injection.js#execute',{targets:'modifier-route-injection.js#residents',lifecycle:settle}),
  'modifier:open-season':modifier('Lower the base cash price of paid Extra Encounters',
    ['change-price'],actionRules('extraEncounterBase'),['opening-modifier-adapters','token-browser'],
    {surfaces:routes,cost:actionRules('extraEncounterQuote'),undo:facility}),
  'modifier:conservation-order':modifier('Block buying or spending paid Extra Encounters while retaining unused resources',
    ['block-extra-encounter'],actionRules('conservationOrder'),['opening-modifier-adapters','token-browser'],
    {surfaces:routes,cost:actionRules('extraEncounterQuote'),usage:'route-action-commands.js#execute',undo:facility}),
  'modifier:route-survey':routeChoice('Privately reveal hidden permanent residents on the chosen Route',
    'reveal-residents','modifier-route-choices.js#execute',{delivery:'route-private-runtime.js#project'}),
  'modifier:repel-grant':routeChoice('Use a Gym-only Repel on a chosen Route and tier',
    'suppress-residents','modifier-route-choices.js#execute',{usage:'route-roll-commands.js#execute'}),
  'modifier:mystery-adoption':modifier('Grant each Trainer a permanent random eligible Pokémon',
    ['grant-pokemon'],'modifier-mystery-adoption.js#apply',['flock-automatic-sources','token-browser'],
    {modes:['automatic'],phases:start,surfaces:['referee','sheet'],targets:'modifier-mystery-adoption.js#drawSelections',
      undo:'modifier-mystery-adoption.js#reverse'}),
  'modifier:type-bounty':modifier('Pay once per qualifying acquisition matching any of the rolled types',
    ['credit-money'],'modifier-type-bounty.js#award',['acquisition-history','token-browser'],
    {modes:['automatic'],phases:[],surfaces:['routes','sheet'],targets:'modifier-type-bounty.js#parameters',
      usage:'modifier-acquisition-rewards.js#award',undo:'modifier-acquisition-rewards.js#reverse'}),
  'modifier:discovery-bonus':modifier('Credit the first qualifying acquisition of a new species this Gym',
    ['credit-money'],'modifier-acquisition-rewards.js#award',['transaction-commands','token-browser'],
    {modes:['automatic'],phases:[],surfaces:['routes','sheet'],targets:'modifier-acquisition-rewards.js#openingOwnership',
      undo:'modifier-acquisition-rewards.js#reverse'}),
  'modifier:type-draft':modifier('Draft in reverse placement order and inject the chosen type on the first Route Action',
    ['draft-type','inject-residents'],'modifier-type-draft.js#choice',['modifier-roulette-effects','token-browser'],
    {modes:['required-choice','automatic'],phases:['gymStart','action'],surfaces:['referee','routes'],
      targets:'modifier-type-draft.js#draftStandings',usage:'modifier-type-draft.js#firstRouteUsed',
      lifecycle:'modifier-type-draft.js#residents',undo:'modifier-type-draft.js#choice'}),
  'modifier:trail-closure':modifier('Close the selected Route for visits and encounters',
    ['close-route'],actionRules('closedRoute'),['opening-modifier-adapters','token-browser'],
    {surfaces:routes,targets:'modifier-facility-commands.js#routePool',undo:facility}),
  'modifier:explorers-luck':modifier('Choose between the first normal Route encounter candidates',
    ['select-encounter'],'route-action-commands.js#execute',['route-action-commands','action-locations-browser'],
    {modes:['required-choice'],surfaces:routes,delivery:'route-private-runtime.js#project',undo:'route-start-undo.js#reverse'}),
  'modifier:route-festival':modifier('Award a second encounter on a normal exploration of the selected open Route',
    ['grant-encounter'],'route-action-commands.js#execute',['modifier-roulette-effects','token-browser'],
    {modes:['automatic'],surfaces:routes,targets:'modifier-facility-commands.js#routePool',
      usage:actionRules('routeFestival'),undo:'route-start-undo.js#reverse'}),

  // M8 — active status changes and eligibility, then Gym End consequences.
  'modifier:curse-purge':status('Expire existing Curses on activation','expire-curse',{},['current-transfer-curse']),
  'modifier:lingering-curses':status('Extend existing and newly created finite Curses','extend-curse',
    {modes:['automatic','passive'],phases:[],usage:'token-control-effects.js#extendFiniteCurse'},['standard-curse-tokens']),
  'modifier:roster-amnesty':status('Remove active Restricts and prevent new ones for the Gym','remove-restrict',
    {modes:['automatic','passive'],phases:[],protection:'token-control-effects.js#rosterAmnestyReason'},['standard-curse-tokens']),
  'modifier:total-amnesty':modifier('Suspend the Ban List for Battle eligibility without removing Bans',
    ['suspend-bans'],'token-control-effects.js#banListSuspended',['server-team-rules','token-browser'],
    {phases:['teamBuild','teamLock'],surfaces:['team-builder'],
      usage:'modifier-status-commands.js#auditDependsOnBanSuspension',undo:facility}),
  'modifier:roster-audit':modifier('Require a team member from the Trainer’s saved legal marks',
    ['require-party-member'],'team-build-validation.js#validate',['opening-roster-feasibility','server-team-rules','token-browser'],
    {phases:['gymStart','teamBuild','teamLock'],surfaces:['team-builder'],
      targets:'server-team-rules.js#rosterAuditCandidates',usage:facility,undo:facility}),
  'modifier:inventory-purge':endEffect('Mark at opening and check protection before destroying unused Tokens',
    ['mark-token','destroy-token'],'modifier-inventory-purge.js#settle',
    {targets:'modifier-inventory-purge.js#eligibleTokenIds',lifecycle:'modifier-inventory-purge.js#stage'}),
  'modifier:trade-deadline':endEffect('Check for a qualifying trade before applying the Gym End penalty',
    ['spend-money'],'modifier-trade-deadline.js#settle',
    {targets:'modifier-trade-deadline.js#qualifiedTrainers',lifecycle:'modifier-gym-end.js#settle'}),
  'modifier:token-holiday':modifier('Retain the first eligible consumable Token used by each Trainer this Gym',
    ['retain-token'],'modifier-token-holiday.js#retainConfirmed',['inventory-commands','token-browser'],
    {modes:['automatic'],phases:[],surfaces:['referee','routes'],usage:'modifier-token-holiday.js#retainDirect',
      lifecycle:'modifier-gym-end.js#settle',undo:'modifier-token-holiday.js#reverse'}),
  'modifier:token-embargo':modifier('Block consumable Token activation while leaving existing effects in place',
    ['block-tokens'],'token-control-effects.js#tokenActivationBlocked',['post-roll-window','token-browser'],
    {phases:[],surfaces:['referee','routes'],usage:'token-control-effects.js#tokenEmbargoActive',
      lifecycle:'modifier-gym-end.js#settle',undo:facility}),
  'modifier:ceasefire':modifier('Block hostile effects on opposing Pokémon while allowing inventory and cash theft',
    ['protect-pokemon'],'token-control-effects.js#ceasefireReason',['inventory-purge-presence','token-browser'],
    {phases:[],surfaces:['actions','referee'],targets:'token-control-effects.js#ceasefirePokemonReason',
      protection:'token-control-effects.js#ceasefireTokenReason',lifecycle:'modifier-gym-end.js#settle',undo:facility}),

  // M9.1–M9.3 — effective moves, Party duplicates and Natural tier tests.
  'modifier:all-out-offense':clause('Require two distinct damaging moves on each Party member',
    'require-damaging-moves'),
  'modifier:technical-battle':clause('Reject damaging moves above 90 listed Base Power',
    'restrict-moves'),
  'modifier:item-clause':clause('Check effective held items for duplicates across the Party',
    'restrict-items'),
  'modifier:ability-clause':clause('Check effective Abilities for duplicates across the Party',
    'restrict-abilities'),
  'modifier:no-setup':clause('Exclude direct self-boosting setup moves while allowing incidental boosts',
    'restrict-moves'),
  'modifier:tier-diversity':clause('Require at least three Battle Tiers among selected Battle forms',
    'require-tier-diversity'),
  'modifier:restricted-division':clause('Limit above-tier Party members to two',
    'restrict-tier',{targets:'team-form-rules.js#personalNaturalTier'}),
  'modifier:tier-showcase':clause('Require at least two members at the Trainer’s Natural tier',
    'require-tier',{targets:'team-form-rules.js#personalNaturalTier'}),
  'modifier:natural-league':clause('Suppress above-tier Badge access for the Party',
    'restrict-tier',{cost:'team-form-rules.js#naturalLeagueTier'}),

  // M9.4–M9.7 — temporary permissions, final Party evidence and previous Party identities.
  'modifier:tera-festival':team('Offer temporary Terastallization access for the Gym',
    'grant-tera-access','team-permission-rules.js#create',{usage:'server-team-rules.js#permissionIssues'}),
  'modifier:tera-embargo':team('Disable Terastallization on the effective set',
    'block-tera-access','team-permission-rules.js#effectiveTeraType',{usage:'team-permission-rules.js#create'}),
  'modifier:weather-license':license('Assign the Ability matching the saved weather to one Party member'),
  'modifier:terrain-license':license('Assign the Ability matching the saved terrain independently of Weather License'),
  'modifier:type-tax':partyPayment('Deduct $500 per matching final Party member before credit, capped at $2,000',
    'reduce-payout',{targets:facility}),
  'modifier:sponsored-types':partyPayment('Add $500 once per matching final Party member without a cap',
    'credit-money',{targets:facility}),
  'modifier:type-diversity':typeClause('Require eight distinct types across the final Party'),
  'modifier:type-rivalry':typeClause('Require both saved types to appear in the final Party'),
  'modifier:clean-sweep':partyPayment('Pay for each recorded win with at most two Pokémon lost','credit-money'),
  'modifier:prospect-showcase':partyPayment('Pay for fielding an eligible acquisition from the preceding two Gyms',
    'credit-money',{eligibility:'modifier-party-history.js#prospectShowcaseEligible',
      targets:'modifier-party-history.js#recentAcquisition',usage:'modifier-party-history.js#prospectBonus'}),
  'modifier:fresh-faces':returning('Allow at most two returning members of the previous Battle Party'),
  'modifier:old-reliables':returning('Require at least three permanently owned returning Party members'),

  // M9.8–M9.10 — customization grants, Battle use, tier shifts and private choices.
  'modifier:open-format':modifier('Expand eligible customization grants while retaining global forbidden choices',
    ['grant-move-access','grant-ability-access'],'token-control-effects.js#customizationLegality',
    ['route-action-commands','gym-payment','token-browser'],{phases:[],surfaces:['actions','routes','referee'],
      targets:'encounter-customization-rules.js#allowed',lifecycle:gymEnd,undo:facility}),
  'modifier:move-embargo':embargo('Suppress customized move access while preserving natural moves','restrict-moves'),
  'modifier:ability-embargo':embargo('Suppress customized Ability access while preserving natural Abilities','restrict-abilities'),
  'modifier:power-creep':tierShift('Raise the Gym’s Natural Battle Tier by one within the tier list'),
  'modifier:power-recession':tierShift('Lower the Gym’s Natural Battle Tier by one with an LC floor'),
  'modifier:restricted-list':modifier('Collect private exact rival Pokémon selections and reveal them together',
    ['restrict-pokemon'],'modifier-restricted-list.js#execute',
    ['modifier-resource-grants','opening-roster-rules','gym-payment','token-browser'],{
      modes:['required-choice'],phases:['gymStart','action'],surfaces:['referee','team-builder'],
      eligibility:'modifier-restricted-list.js#available',usage:'modifier-restricted-list.js#start',
      targets:'modifier-restricted-list.js#view',delivery:'modifier-restricted-list.js#viewForUser',
      protection:'token-control-effects.js#interceptEffectWithSubstitute',
      lifecycle:'modifier-restricted-list.js#expire',undo:'modifier-restricted-list.js#reverseOpening'
    }),
  'modifier:type-lock':typeClause('Require every member to have at least one of the nine saved types'),
  'modifier:battle-ready-week':modifier('Reduce one owned Pokémon’s Badge requirement for free before personal lock',
    ['reduce-badge-cost'],'modifier-battle-ready.js#execute',['opening-roster-rules','gym-payment','token-browser'],{
      modes:['optional-trigger'],phases:[...beforeLock,'teamLock'],surfaces:['referee','team-builder'],
      usage:'battle-ready.js#grant',targets:'modifier-battle-ready.js#execute',lifecycle:settle,
      undo:'modifier-battle-ready.js#execute'
    }),

  // M9.10–M9.12 — temporary Exhibition access and final slot constraints.
  'modifier:stabmons-exhibition':exhibition('Add legal same-type moves for final Party slots one and two',
    'grant-move-access'),
  'modifier:bluntmons-exhibition':exhibition('Exclude same-type moves in final Party slots one and two',
    'restrict-moves',{eligibility:feasibleParty}),
  'modifier:alphabet-cup-exhibition':exhibition('Allow matching-initial moves in final Party slots one and two',
    'grant-move-access'),
  'modifier:aaa-exhibition':license('Allow one eligible temporary Ability assignment alongside existing licenses',
    'team-permission-rules.js#aaaExhibition'),
  'modifier:inheritance-exhibition':exhibition('Choose one recipient and a different eligible roster donor',
    'inherit-traits',{targets:'team-rule-context.js#activeRoster'}),
  'modifier:half-monotype':exhibition('Require a common type in final Party slots one through three',
    'require-shared-type',{eligibility:feasibleParty,usage:validation('validate')}),
  'modifier:type-clause':exhibition('Reject any repeated type across the full Party, counting both types',
    'restrict-types',{eligibility:feasibleParty,usage:validation('validate')}),

  // M9.13–M9.15 — move and equipment filters, temporary permissions and effective level.
  'modifier:no-recovery':moveBan('Exclude moves whose primary effect restores HP'),
  'modifier:priority-ban':moveBan('Exclude moves with positive inherent priority'),
  'modifier:protect-embargo':moveBan('Exclude full-turn Protect-style shielding moves'),
  'modifier:no-held-items':itemBan('Disallow held items on the effective Battle set'),
  'modifier:choice-embargo':itemBan('Disallow Choice Band, Choice Specs and Choice Scarf'),
  'modifier:open-equipment':equipment('Allow one otherwise legal unowned item for a Party member'),
  'modifier:berry-season':equipment('Waive Berry ownership for each eligible Party member'),
  'modifier:level-equalizer':team('Use Level 100 on effective Battle sets without changing stored Levels',
    'override-level','team-set-rules.js#create',{usage:'server-team-rules.js#createValidationContext'}),
  'modifier:type-specialization':exhibition('Allow moves of the rolled type for members with that pre-battle type',
    'grant-move-access',{targets:facility}),

  // M10.1–M10.4 — identity locks, blind Preview and joint Party decisions.
  'modifier:open-preparation':team('Lock Party identities privately and reveal them together before final Team Lock',
    'lock-party-identities','open-preparation-authority.js#execute',{
      modes:['required-choice'],phases:['teamBuild','teamLock'],
      eligibility:'open-preparation-authority.js#competingFormat',usage:'open-preparation-authority.js#teamLockError',
      delivery:'open-preparation-authority.js#project'
    },['open-preparation-authority']),
  'modifier:hidden-information':team('Keep opposing Parties hidden at Preview and reveal participating teams at matchup start',
    'conceal-party','battle-preparation-commands.js#reveal',{
      phases:['teamPreview','rivalBattles'],surfaces:['battle'],eligibility:'gameplay-visibility.js#hiddenInformation',
      usage:'gameplay-visibility.js#identitiesRevealed',delivery:'gameplay-visibility.js#publicSlots'
    },['battle-preparation-commands','open-teamsheets']),
  'modifier:late-registration':team('Lock the full Badge-legal pool and choose the final Party privately after Preview',
    'select-final-party','format-team-commands.js#execute',{
      modes:['required-choice'],eligibility:'format-team-commands.js#latePoolLegal',
      targets:'format-team-commands.js#latePoolSizeError',usage:'format-team-commands.js#settle',
      delivery:'format-team-commands.js#view'
    },['format-teams','server-team-rules']),
  'modifier:free-agency':team('After final Party selection, privately pass or replace one member before the joint reveal',
    'swap-party-slot','format-team-commands.js#execute',{
      modes:['required-choice'],phases:['teamPreview'],eligibility:'format-team-commands.js#mayEditFreeAgent',
      usage:'format-team-commands.js#settle',delivery:'format-team-commands.js#view'
    }),

  // M10.5–M10.6 and M10.10 — recipient-only reports and public projections.
  'modifier:open-books':disclosure('Show held items only on revealed Preview slots','reveal-held-item'),
  'modifier:open-teamsheets':disclosure('Show moves, Ability and held item only on revealed Preview slots','reveal-set'),
  'modifier:scouting-report':team('Privately report the moves and Ability of one random locked member per rival',
    'reveal-set','team-preview-modifiers.js#captureScouting',{
      modes:['automatic'],phases:['teamLock','teamPreview'],surfaces:['battle'],
      usage:'player-team-commands.js#execute',delivery:'team-preview-modifiers.js#project'
    },['battle-report-commands']),
  'modifier:partial-preview':team('Confirm up to two concealed members before Preview and reveal them at battle start',
    'conceal-party','team-preview-modifiers.js#choosePartial',{
      modes:['required-choice'],phases:['sabotage','teamPreview','rivalBattles'],surfaces:['battle'],
      eligibility:'team-preview-modifiers.js#partialSource',usage:'team-preview-modifiers.js#partialPending',
      targets:'team-preview-modifiers.js#partialChoices',delivery:'team-preview-modifiers.js#project'
    },['open-teamsheets','battle-report-commands']),
  'modifier:public-inventory':modifier('Publish current consumable Token names and quantities while active',
    ['reveal-token-counts'],'modifier-public-inventory.js#project',['public-inventory','gym-payment','token-browser'],{
      phases:[],surfaces:['referee'],usage:'token-inventory-runtime.js#itemAvailability',
      delivery:'private-gameplay-delivery.js#project',lifecycle:settle,undo:facility
    }),

  // M10.7–M10.9 — Gym-wide leads and per-matchup lineups are separate decisions.
  'modifier:open-leads':team('Choose a lead privately after Party changes and enforce it in every matchup',
    'lock-lead','open-leads.js#execute',{
      modes:['required-choice'],phases:['teamPreview','rivalBattles'],surfaces:['battle','referee'],
      eligibility:'open-leads.js#open',usage:'open-leads.js#lineupError',delivery:'open-leads.js#project'
    },['open-leads','ranger-reserve-commands']),
  'modifier:short-match':team('Choose a private four-member lineup from the final Party for each Rival Battle',
    'select-lineup','short-match.js#choose',{
      modes:['required-choice'],phases:['teamPreview','rivalBattles'],surfaces:['battle'],
      eligibility:'short-match.js#open',targets:'short-match.js#validate',usage:'team-rule-context.js#lineupSize',
      delivery:'short-match.js#project'
    },['ranger-reserve-commands','completed-battle-targets']),
  'modifier:long-match':team('Require eight members at lock, matchup start and result reporting',
    'change-party-size','battle-preparation-commands.js#reveal',{
      phases:[...finalParty,'rivalBattles'],eligibility:feasibleParty,targets:'team-rule-context.js#teamSize',
      usage:'battle-preparation-commands.js#longMatchResultConflict'
    },['completed-battle-targets']),

  // M10.11–M10.12 — assignment is optional after the offer choice.
  'modifier:ability-draft':battleDraft('Choose a private draft Ability and optionally assign it for the Gym',
    'grant-ability-access'),
  'modifier:move-draft':battleDraft('Choose a private draft move and optionally assign it for the Gym',
    'grant-move-access'),

  // M11.1 — only activation and expiry run on the server. The Battle page
  // reads the active Modifier to display the manual rule.
  'modifier:torment':modifier('Trainers manually prevent consecutive uses of the same move in Rival Battles',
    ['manual-battle-rule'],facility,['gym-payment','token-browser'],{
      modes:['manual'],phases:['rivalBattles'],surfaces:['battle'],
      usage:'team-permission-rules.js#activeModifier',lifecycle:settle,undo:facility
    }),

  // M12 — assign primaries before secondaries. Classless suppresses existing
  // Classes without making their return a new acquisition.
  'modifier:identity-crisis':classAssignment('Assign temporary random primary Classes as Action begins',
    'replace-primary-class','modifier-identity-crisis.js#enter',{
      eligibility:'class-lock.js#reason',targets:'class-shuffle-assignment.js#allocate',
      protection:'opening-class-presence.js#prepare'
    },['temporary-class-lifecycle']),
  'modifier:open-enrollment':classAssignment('Choose whether to switch primary Class for this Gym',
    'choose-temporary-class','modifier-open-enrollment.js#enter',{
      modes:['optional-trigger'],targets:'modifier-open-enrollment.js#view',
      delivery:'modifier-open-enrollment.js#viewForUser',undo:'modifier-open-enrollment.js#execute'
    }),
  'modifier:double-major':classAssignment('Assign distinct unoccupied secondary Classes after primary assignments',
    'assign-secondary-class','modifier-double-major.js#enter',{
      targets:'rebrand-acquisition.js#unoccupiedClasses',delivery:'modifier-double-major.js#view',
      lifecycle:'modifier-double-major.js#settle'
    },['double-major-reservations','double-major-delivery']),
  'modifier:classless-gym':modifier('Suppress Class effects and resume only deferred acquisition of a retained Class',
    ['suppress-class','defer-class-acquisition'],'modifier-classless.js#active',
    ['classless-suppression','classless-acquisition','gym-payment','token-browser'],{
      phases:[],surfaces:['referee','sheet'],usage:'modifier-classless.js#deferred',
      protection:'opening-class-presence.js#prepare',lifecycle:'modifier-classless.js#resume',undo:boundaryUndo
    }),

  // M13 — personal results, shared offers and Gate weights are distinct.
  'modifier:victory-road-festival':gateChoice('Choose between two distinct personal Gates','offer-personal-gates'),
  'modifier:gate-breach':gateChoice('Add the shared Breached Gate to each personal choice','offer-shared-gate',
    {eligibility:road('gateTargets')}),
  'modifier:gate-closure':roadRule('Remove the saved closed Gate from the wheel','exclude-gate',road('gatePool'),
    {targets:road('gateTargets')}),
  'modifier:equal-road':roadRule('Use fourth-place Gate and reward weights regardless of actual placement',
    'change-wheel-placement',road('wheelPlacement')),
  'modifier:gate-spotlight':roadRule('Double the saved open Gate weight','increase-gate-weight',road('gatePool'),
    {targets:road('gateTargets')}),
  'modifier:detour':roadRule('Halve the saved open Gate weight','decrease-gate-weight',road('gatePool'),
    {targets:road('gateTargets')}),
  'modifier:golden-road':roadRule('Double the Shiny chance on a full roll','change-shiny-chance',road('shinyChance')),
  'modifier:road-toll':roadRule('Pay once to replace one personal Gate before acceptance',
    'replace-personal-gate','victory-road-toll.js#apply',{
      modes:['optional-trigger'],eligibility:'victory-road-toll.js#available',usage:spin,
      cost:'victory-road-toll.js#apply',undo:spin
    }),

  // M14 — opening evaluation, carryover and compound selections.
  'modifier:event-forecast':eventRule('Boost pressure for the selected eligible Event','boost-event-pressure'),
  'modifier:family-forecast':eventRule('Boost pressure for eligible Events in the selected family','boost-family-pressure'),
  'modifier:false-alarm':eventRule('Prevent triggers while retaining pressure growth and recovery','prevent-event-triggers'),
  'modifier:event-surge':eventRule('Multiply pressure across eligible Events','boost-all-event-pressure'),
  'modifier:modifier-jackpot':modifier('Pay each Trainer once if final opening load reaches four',
    ['credit-money'],'modifier-jackpot.js#settle',['gym-opening','open-forecast','token-browser'],{
      modes:['automatic'],phases:start,surfaces:['referee'],usage:flow,
      eligibility:'modifier-selection.js#modifierLoad',undo:'modifier-jackpot.js#reopen'
    }),
  // The inverse here covers Roulette changes to the Echo source. The carried
  // Modifier keeps its own consumer and correction rules.
  'modifier:rule-echo':modifier('Revalidate and carry the selected one-Gym Modifier into the next opening',
    ['carry-modifier'],'modifier-rule-echo.js#carry',
    ['gym-opening','gym-payment','modifier-roulette-effects','token-browser'],{
      modes:['automatic'],phases:start,surfaces:['referee'],usage:flow,
      targets:'opening-modifier-adapters.js#providersFor',lifecycle:'modifier-rule-echo.js#children',
      undo:'modifier-roulette-effects.js#reverse'
    }),
  'modifier:city-festival':modifier('Activate two distinct facility bonuses from one opening selection',
    ['activate-facility-bonuses'],facility,['gym-opening','gym-payment','opening-modifier-adapters','token-browser'],{
      modes:['automatic'],phases:start,surfaces:['referee','actions'],targets:'event-city-development.js#festivalOptions',
      lifecycle:settle,undo:facility
    }),
  'modifier:monotype-cup':exhibition('Require a common Party type or convert an infeasible Cup to Campaign at opening',
    'require-common-type',{
      phases:['gymStart',...finalParty],eligibility:feasibleParty,targets:'monotype-campaign.js#choose',
      lifecycle:gymEnd,undo:boundaryUndo
    },['gym-opening'])
};

function populationPath(name) {
  return 'modifier-route-acquisition.js#'+name;
}

function population(trigger,operation,apply,reverse,links={}) {
  return modifier(trigger,[operation],populationPath(apply),['opening-acquisition-adapters','token-browser'],{
    modes:['automatic'],phases:start,surfaces:routes,undo:populationPath(reverse),...links
  });
}

function release(trigger,targets) {
  return modifier(trigger,['release-pokemon','credit-money'],'roster-commands.js#execute',
    ['roster-commands','token-browser'],{modes:['manual'],phases:[],surfaces:['sheet','referee'],
      targets,cost:'modifier-roster-market.js#payRelease',lifecycle:'perk-vulture.js#openForOwner',
      undo:'roster-commands.js#reverse'});
}

function routeChoice(trigger,operation,command,links={}) {
  return modifier(trigger,[operation],command,['gym-payment','token-browser'],{
    modes:['optional-trigger'],surfaces:routes,undo:command,...links
  });
}

function status(trigger,operation,links,tests) {
  return modifier(trigger,[operation],'modifier-status-commands.js#apply',[...tests,'token-browser'],{
    modes:['automatic'],phases:start,surfaces:['referee'],targets:'modifier-status-commands.js#openingStatuses',
    undo:'modifier-status-commands.js#reverse',...links
  });
}

function endEffect(trigger,operations,resolution,links) {
  return modifier(trigger,operations,resolution,['inventory-purge-presence','gym-payment','token-browser'],{
    modes:['automatic'],phases:['gymStart','endGym'],surfaces:['referee'],
    protection:'gym-end-presence.js#preflight',undo:'referee-boundary-undo.js#reverse',...links
  });
}

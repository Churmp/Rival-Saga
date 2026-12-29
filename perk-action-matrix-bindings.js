'use strict';

// Existing visit benefits only. The visit owns payment, spending and correction.
const routes='scripts/test-route-action-commands.js';
const browser='scripts/test-action-locations-browser.js';
const tokenBrowser='scripts/test-token-browser.js';
const visits='scripts/test-facility-visit-passes.js';
const firstPass='scripts/test-perk-first-pass.js';

function action(trigger,operations,links,tests,options={}) {
  return {
    modes:['passive'],phases:['action'],surfaces:['actions'],trigger,operations,
    links:{eligibility:'perk-runtime.js#effectiveSources',...links},tests,...options
  };
}

function route(trigger,operations,links,tests,modes) {
  return action(trigger,operations,links,tests,{surfaces:['actions','routes'],modes});
}

function visit(source,trigger,operation,test) {
  return action(trigger,[operation],{
    resolution:source+'-visit.js#start',undo:source+'-visit.js#reverse'
  },[test,browser]);
}

function pass(source,trigger) {
  const frontier=source==='frontier';
  return action(trigger,['waive-action-cost','spend-perk-use'],{
    eligibility:frontier?'perk-runtime.js#frontierPasses':'perk-runtime.js#selectFacilityPass',
    usage:'perk-runtime.js#spendVisitPass',
    ...(!frontier && {cost:'facility-visit-pass.js#spend'}),
    resolution:frontier?'frontier-commands.js#execute':source+'-visit.js#start',
    undo:frontier?'frontier-commands.js#reverse':source+'-visit.js#reverse'
  },frontier?['scripts/test-frontier-commands.js','scripts/test-perk-acquisition.js']:[visits],{modes:['manual']});
}

function rite(trigger,operation) {
  return action(trigger,[operation],{
    eligibility:'perk-runtime.js#graveyardRiteTerms',resolution:'graveyard-sacrifice.js#apply',
    undo:'graveyard-sacrifice.js#reverse'
  },['scripts/test-graveyard-commands.js',browser]);
}

module.exports=require('./perk-browser-evidence').withBrowserTests({
  'perk:encounter-pro':route('Choose one Route visit per Gym for an additional encounter, including a Route Pass visit',
    ['grant-encounter'],{eligibility:'perk-runtime.js#encounterProAvailable',
      resolution:'route-action-commands.js#execute',undo:'route-start-undo.js#reverse'},
    [routes,tokenBrowser],['optional-trigger']),
  'perk:route-cartographer':route('Privately reveal a hidden resident when the free encounter of a paid visit settles',
    ['reveal-resident'],{resolution:'perk-route-cartographer.js#reveal',delivery:'route-private-runtime.js#project',
      undo:'route-undo.js#restoreKnowledge'},[routes,tokenBrowser],['automatic']),
  'perk:family-reunion':route('Retrieve a matching Legacy copy and queue a separate free encounter with fresh Ball choices',
    ['grant-encounter'],{targets:'perk-family-reunion.js#replacements',resolution:'perk-family-reunion.js#queue',
      lifecycle:'route-acquisition-command.js#apply',undo:'route-undo.js#reverse'},
    [routes,tokenBrowser,browser],['automatic']),
  'perk:deja-vu':route('Offer two unowned replacements on a free duplicate reroll when both are available',
    ['reroll-encounter','choose-encounter'],{targets:'perk-deja-vu.js#candidates',resolution:'perk-deja-vu.js#rollPair',
      lifecycle:'route-roll-commands.js#execute',delivery:'route-private-runtime.js#project',undo:'route-undo.js#reverseReroll'},
    ['scripts/test-route-roll-commands.js','scripts/test-infestation-reroll.js',routes,tokenBrowser],['replacement','required-choice']),
  'perk:grotto-regular':route('Apply Route Regular savings to an Extra Encounter purchase',
    ['discount-purchase'],{cost:'modifier-action-rules.js#extraEncounterQuote',resolution:'route-purchase-command.js#apply',
      undo:'undo-commands.js#execute'},[routes,browser],['passive']),
  'perk:grotto-pass':route('Spend a Route Pass on a visit that would cost an Action',
    ['waive-action-cost','spend-perk-use'],{eligibility:'perk-runtime.js#selectRoutePass',usage:'perk-runtime.js#spendVisitPass',
      resolution:'route-action-commands.js#execute',undo:'route-start-undo.js#reverse'},
    [routes,'scripts/test-perk-acquisition.js',browser],['manual']),

  'perk:team-medic':pass('pokemon-center','Spend Team Medic on a Pokémon Center visit'),
  'perk:ranger-pass':pass('ranger','Spend Ranger Pass on a Ranger Base visit'),
  'perk:graveyard-pass':pass('graveyard','Spend Graveyard Pass on a Graveyard visit'),
  'perk:dragon-pass':pass('frontier','Spend the selected Frontier Pass at Battle Frontier entry'),
  'perk:breeder-pass':pass('frontier','Spend a retained Breeder Pass use at Battle Frontier entry'),
  'perk:r-d-trial':pass('frontier','Spend a retained R&D Trial use at Battle Frontier entry'),

  'perk:clearance-hunter':visit('department-store','Reveal four Clearance products while retaining the single purchase limit',
    'expand-clearance',firstPass),
  'perk:quest-log':visit('bulletin','Reveal four Bulletin quests before the keep decision','expand-quest-offer',firstPass),
  'perk:house-player':visit('game-corner','Start Game Corner with increased House Credit','grant-house-credit',firstPass),
  'perk:training-account':action('Increase starting Training Credit on a non-VIP Battle Frontier visit',
    ['grant-training-credit'],{resolution:'frontier-commands.js#execute',undo:'frontier-commands.js#reverse'},
    ['scripts/test-frontier-commands.js']),
  'perk:grave-picker':rite('Reveal four Rite options on a qualifying sacrifice','expand-rite-offer'),
  'perk:undertaker':rite('Lower the sacrifice value required for a Graveyard Rite','reduce-rite-threshold'),
  'perk:full-service':action('Include one free Curse and one free Restrict treatment per Center visit',
    ['waive-treatment-cost'],{eligibility:'pokemon-center-visit.js#start',targets:'pokemon-center-treatment.js#targets',
      resolution:'pokemon-center-treatment.js#treat',undo:'pokemon-center-treatment.js#reverse'},
    ['scripts/test-pokemon-center-commands.js',browser]),
  'perk:rental-scout':action('Capture a private current-tier rental option at Gym Start for use at Ranger Base',
    ['expand-rental-offer'],{resolution:'ranger-visit.js#captureRentalScout',delivery:'ranger-visit.js#scoutOption',
      usage:'ranger-commands.js#execute',undo:'ranger-commands.js#reverse'},
    ['scripts/test-ranger-commands.js',browser],{phases:['gymStart','action'],modes:['automatic']}),
  'perk:black-market':action('Save half on one eligible unit shared across Department Store, Shopping and Market Watcher each Gym',
    ['discount-purchase'],{eligibility:'shop-checkout.js#blackMarketEligible',cost:'shop-checkout.js#blackMarketSavings',
      resolution:'shop-checkout.js#withBlackMarket',usage:'shop-checkout.js#blackMarketAvailable',undo:'undo-commands.js#execute'},
    ['scripts/test-perk-black-market.js',browser],
    {modes:['manual'],phases:['action','shopping','marketWatcher'],surfaces:['actions','shop']}),
  'perk:shop-regular':action('Select one unit for savings shared across Department Store, Shopping and Market Watcher each Gym',
    ['discount-purchase'],{eligibility:'shop-checkout.js#regularAvailable',cost:'shop-checkout.js#regularSavings',
      resolution:'shop-checkout.js#withRegularDiscount',usage:'shop-checkout.js#departmentPrice',undo:'undo-commands.js#execute'},
    ['scripts/test-department-store-commands.js','scripts/test-momentum-entitlements.js','scripts/test-class-c-breeder-shop.js'],
    {modes:['manual'],phases:['action','shopping','marketWatcher'],surfaces:['actions','shop']})
});

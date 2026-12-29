'use strict';

// Index the visit command and its opening inverse. Individual services can
// have additional decisions, protections and undo dependencies.
function visit(source,trigger,operations,links={},surfaces=['actions']) {
  return {
    modes:['manual'], phases:['action'], trigger, operations, surfaces,
    links:{
      eligibility:source+'-visit.js#start', cost:'modifier-action-rules.js#visitCost',
      resolution:source+'-commands.js#execute', undo:source+'-visit.js#reverse', ...links
    },
    tests:['scripts/test-'+source+'-commands.js']
  };
}

function temporary(trigger,operations,links,tests=[],offer=false) {
  const command=offer?'temporary-offer-commands.js':'temporary-action-commands.js';
  return {
    modes:offer?['manual','required-choice']:['manual'], phases:['action'], trigger, operations,
    surfaces:['actions'],
    links:{
      eligibility:'temporary-action-runtime.js#available', usage:'temporary-action-runtime.js#finish',
      cost:'modifier-economy.js#actionPrice', resolution:command+'#execute', undo:command+'#reverse', ...links
    },
    tests:offer?tests:['scripts/test-temporary-actions.js',...tests]
  };
}

const transfer={
  protection:'temporary-action-presence.js#open', lifecycle:'temporary-action-presence.js#resume'
};
const transferTests=['scripts/test-temporary-action-presence.js'];

module.exports={
  'action:routes':{
    modes:['manual'], phases:['action'], surfaces:['actions','routes'],
    trigger:'Start a Route encounter and declare Ball choices',
    operations:['start-encounter','declare-balls','acquire-pokemon'],
    links:{
      cost:'modifier-action-rules.js#routeCost', resolution:'route-action-commands.js#execute',
      protection:'route-encounter-commands.js#execute', undo:'route-start-undo.js#reverse'
    },
    tests:['scripts/test-route-action-commands.js','scripts/test-route-encounter-commands.js']
  },
  'action:legacy-access':visit('legacy','Open Legacy Access from Action Destinations and retrieve a Pokémon with Tickets',
    ['spend-tickets','acquire-pokemon']),
  'action:battle-tent':visit('frontier','Enter Battle Frontier and select training from saved offers',
    ['train-pokemon'],{eligibility:'frontier-commands.js#execute',usage:'frontier-commands.js#rollOffers',
      undo:'frontier-commands.js#reverse'}),
  'action:bulletin-board':visit('bulletin','Draft quests and reroll or discard offers',
    ['draft-quests','reroll-quest'],{targets:'bulletin-visit.js#rollQuest'}),
  'action:department-store':visit('department-store','Buy from saved offers or sell eligible inventory',
    ['buy-items','sell-items','buy-tokens']),
  'action:gamecorner':visit('game-corner','Spend Game Corner credit or money on games and claim rewards',
    ['play-roulette','play-hunt','claim-reward']),
  'action:graveyard':visit('graveyard','Open a Graveyard visit for sacrifice, rites or recovery',
    ['sacrifice-pokemon','resolve-rite','remove-token','recover-pokemon'],
    {protection:'guardian-direct-choice.js#open'}),
  'action:pokemon-center':visit('pokemon-center','Choose treatment, restoration or immunity',
    ['treat-pokemon','restore-pokemon','grant-immunity']),
  'action:ranger-base':visit('ranger','Choose permits, field services or a rental from the saved pool',
    ['grant-permit','rent-pokemon','register-reserve'],{targets:'ranger-visit.js#savedRentalPool'}),

  'temporary-action:black-market':temporary('Receive an Unban Token and optionally pay to unban a species',
    ['grant-tokens','unban-species'],{targets:'temporary-action-commands.js#bannedSpecies'}),
  'temporary-action:reassignment-office':temporary('Move permanent buffs and reduce a Pokémon’s Badge requirement',
    ['transfer-buffs','reduce-badge-requirement'],{targets:'temporary-action-options.js#reassignmentOptions',
      resolution:'temporary-action-reassignment.js#apply'}),
  'temporary-action:repo-office':temporary('Select rival inventory for paid repossession',
    ['steal-item'],{...transfer,targets:'temporary-action-options.js#repoOptions',
      resolution:'temporary-action-transfers.js#applyRepo'},transferTests),
  'temporary-action:swap-meet':temporary('Select an owned Pokémon and a rival Pokémon for a forced exchange',
    ['exchange-pokemon'],{...transfer,targets:'temporary-action-options.js#swapOptions',
      resolution:'temporary-action-transfers.js#applySwap'},transferTests),
  'temporary-action:sanctions-office':temporary('Select roster targets for species-wide Ban or Restrict',
    ['ban-species','restrict-species'],{protection:'token-control-effects.js#interceptEffectWithSubstitute',
      resolution:'temporary-action-sanctions.js#apply'}),
  'temporary-action:fusion-lab':temporary('Choose Fusion participants and consume the donor',
    ['fuse-pokemon'],{targets:'temporary-action-fusion.js#participants',resolution:'temporary-action-fusion.js#apply'}),
  'temporary-action:estate-office':temporary('Release a donor for permanent Inheritance',
    ['release-pokemon','grant-inheritance'],{targets:'temporary-action-options.js#estatePokemon',
      protection:'temporary-action-shelter.js#offer',resolution:'temporary-action-estate.js#apply'}),
  'temporary-action:dragons-den':temporary('Reveal Dragon Deals and resolve the chosen offer',
    ['reveal-offers','resolve-deal'],{targets:'temporary-dragon-deals.js#prepare',
      protection:'temporary-action-shelter.js#offer',lifecycle:'temporary-delayed-rewards.js#applyDue'},
    ['scripts/test-temporary-dragon.js'],true),
  'temporary-action:vending-machine':temporary('Reveal Vending offers and resolve the selection and any follow-up',
    ['reveal-offers','resolve-vending-offer'],{targets:'temporary-vending-effects.js#prepare',
      lifecycle:'temporary-vending-rules.js#applyDue'},
    ['scripts/test-vending-visits.js','scripts/test-temporary-vending-effects.js'],true)
};

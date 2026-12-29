'use strict';

// The initiating command determines timing. Recovery prompts use owner
// priority without opening a second Token response window.
const releaseTests=[
  'scripts/test-route-encounter-commands.js','scripts/test-roster-commands.js',
  'scripts/test-token-browser.js'
];

module.exports=require('./perk-browser-evidence').withBrowserTests({
  'perk:sticky-hold':{
    trigger:'Check the affected owner before a supported theft or inventory removal',
    modes:['passive'],phases:[],surfaces:['referee','routes','actions','victory-road'],
    operations:['prevent-theft','prevent-token-removal'],
    links:{
      eligibility:'token-control-effects.js#playerHasActivePerk',
      protection:'token-control-effects.js#playerHasStickyHold',
      resolution:'token-control-effects.js#playerHasStickyHold',
      targets:'route-encounter-commands.js#quickBallOptions',
      usage:'token-control-effects.js#resolveStealPokemon'
    },
    tests:['scripts/test-control-token-foundation.js','scripts/test-token-controller-integration.js',
      'scripts/test-perk-team-rocket.js','scripts/test-victory-road-loan-shark.js',
      'scripts/test-victory-road-takeover.js','scripts/test-victory-road-asset-seizure.js']
  },
  'perk:backup-save':{
    trigger:'Archive one eligible own release per Gym, choosing the record for simultaneous releases or answering a recovery offer',
    modes:['replacement','required-choice','optional-trigger'],phases:[],surfaces:['referee','routes','victory-road'],
    operations:['archive-pokemon'],
    links:{
      eligibility:'perk-runtime.js#backupSaveAvailable',targets:'perk-backup-save.js#plan',
      usage:'perk-backup-save.js#execute',resolution:'perk-backup-save.js#archive',
      lifecycle:'perk-vulture.js#openForOwner',undo:'undo-commands.js#execute'
    },
    tests:['scripts/test-perk-backup-save.js',...releaseTests]
  },
  'perk:vulture':{
    trigger:'Pay $2,000 to claim another Trainer’s recoverable release once per Gym or pass without spending the use',
    modes:['optional-trigger'],phases:[],surfaces:['referee','routes','victory-road'],
    operations:['spend-money','acquire-pokemon'],
    links:{
      eligibility:'perk-vulture.js#open',cost:'perk-vulture.js#execute',
      resolution:'perk-vulture.js#execute',lifecycle:'perk-vulture.js#withoutOffer',
      undo:'perk-vulture.js#reverse'
    },
    tests:['scripts/test-perk-vulture.js','scripts/test-victory-road-waiver.js',...releaseTests]
  },
  'perk:perk-broker':{
    trigger:'Replace one card in an eligible normal Perk offer with a new same-tier choice before claiming',
    modes:['optional-trigger'],phases:[],surfaces:['sheet'],operations:['reroll-perk-offer'],
    links:{
      eligibility:'perk-acquisition.js#createEngine',cost:'payday-costs.js#commit',
      resolution:'perk-commands.js#execute',undo:'perk-undo.js#reverse'
    },
    tests:['scripts/test-perk-acquisition.js','scripts/test-perk-commands.js','scripts/test-action-locations-browser.js']
  }
});

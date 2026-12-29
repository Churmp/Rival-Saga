'use strict';
// Reviewed source boundaries, not a gameplay dispatcher or effect-completion certificate.
// Explicit IDs keep new catalog entries unassessed until their actual operation is reviewed.
const definitions={
 modifier:[
  ['connected','Recipient harm; shared opening choice before Events','opening-class-presence.js','identity-crisis classless-gym'],
  ['connected','Recipient resource destruction/debit at Gym end','gym-end-presence.js','inventory-purge trade-deadline'],
  ['not-applicable','Global team, battle or availability rule; no individual exemption','team-rule-context.js',
   'all-out-offense torment technical-battle item-clause ability-clause no-setup tier-diversity restricted-division tier-showcase natural-league tera-embargo monotype-cup type-diversity type-rivalry fresh-faces old-reliables move-embargo ability-embargo power-creep power-recession restricted-list type-lock ceasefire conservation-order maintenance-day power-outage half-monotype type-clause no-recovery priority-ban protect-embargo token-embargo gate-closure false-alarm no-held-items choice-embargo trail-closure short-match long-match level-equalizer bluntmons-exhibition'],
  ['not-applicable','Global information/reveal procedure; no owned resource or identity mutation','team-preview-modifiers.js',
   'open-preparation hidden-information open-books scouting-report partial-preview public-inventory open-leads open-teamsheets'],
  ['not-applicable','Global pricing, payout inputs or reward odds; no involuntary owned-resource debit','modifier-economy.js',
   'type-tax sponsored-types clean-sweep prospect-showcase high-stakes prize-money hazard-pay cost-of-living sale-week transit-strike knockout-bonus equal-road gate-spotlight detour golden-road'],
  ['not-applicable','Unowned Route population/knowledge rules','modifier-route-acquisition.js','migration-shift new-arrivals cross-regional-migration native-season'],
  ['not-applicable','Global duration rule; the underlying Curse retains its protection','modifier-status-commands.js','lingering-curses'],
  ['delegated','Chooses/extends another source; child retains its own protection and timing','opening-modifier-adapters.js','city-festival event-forecast family-forecast event-surge rule-echo'],
  ['not-applicable','Optional benefit, acquisition, recovery or voluntary priced choice; no hostile award operation','opening-modifier-adapters.js',
   'tera-festival weather-license terrain-license ability-draft move-draft open-format loaner-program buyback-program trading-season type-injection open-season route-survey repel-grant mystery-adoption type-bounty type-draft extended-hours move-research-grant ability-research-grant frontier-vip department-store-vip center-subsidy ranger-mobilization casino-night curse-purge roster-amnesty total-amnesty victory-road-festival gate-breach league-stimulus encounter-grant reroll-grant token-drop badge-grant battle-ready-week stabmons-exhibition alphabet-cup-exhibition aaa-exhibition inheritance-exhibition late-registration free-agency route-rush express-service free-exploration token-holiday curse-bounty curse-insurance item-rental tm-giveaway move-tutor-day modifier-jackpot open-equipment berry-season double-major open-enrollment road-toll loyalty-program city-pass public-transit rescue-week sellers-market research-breakthrough intensive-training dark-moon explorers-luck discovery-bonus route-festival catch-release type-specialization'],
  ['not-applicable','Global Party inclusion requirement; marked owned Pokémon are not modified','modifier-action-rules.js','roster-audit']
 ],
 event:[
  ['connected','Exact-Pokémon development removal; persisted owner choices before mutation','event-clear-smog.js','clear-smog'],
  ['connected','Protect beneficial development; still cleanse harm','event-great-reset.js','great-reset'],
  ['connected','Forced identity replacement; protect owners before saved allocation','event-identity.js','class-shuffle perk-shuffle'],
  ['connected','Forced roster removal/allocation; exact-owner protection before allocation','event-roster.js','final-cut roster-roulette'],
  ['not-applicable','Global species legality, including acquisition without owned-copy loss','event-ban-ballot.js','ban-list pandaemonium'],
  ['not-applicable','Explicit unavoidable Purge; separate Best Friend rule unchanged','referee-purge.js','the-purge'],
  ['not-applicable','Rewards, new acquisition or voluntary purchase/identity choice','event-identity.js','rival-contest draft-night pokemon-auction promotion'],
  ['delegated','Access/reward selection; resulting source retains its protection','event-city-development.js','city-development victory-road-choice']
 ],
 perk:[
  ['not-applicable','Voluntary purchase of a copy of a settled Shop item','shop-orders.js','market-watcher'],
  ['not-applicable','Recipient chooses permanent Levels for their own traded Pokémon','transaction-commands.js','trade-school'],
  ['connected','Designated rival chooses Presence on designation or each qualifying payment','perk-tax-collector.js','tax-collector'],
  ['connected','Production declaration delegates to the Clear Smog Referee root','perk-smog-stockpile.js','the-great-reset'],
  ['connected','Presence can prevent the Spotlight Steal or Anti-Carry buff loss','perk-battle-finish.js','spotlight-battle anti-carry'],
  ['connected','Presence on the exact donor prevents release and teaching','perk-tribute.js','champion-s-tribute'],
  ['connected','The threatened trainer can spend Presence before the Steal transfer','perk-team-rocket.js','team-rocket'],
  ['connected','Each threatened Trainer may spend Presence on the selected Item or TM after Safeguard and Guardian Angel','perk-dark-sage.js','dark-sage'],
  ['connected','The defeated Trainer can spend Presence before losing an ordinary Badge','perk-badge-bandit.js','badge-bandit'],
  ['connected','After Guardian Angel each threatened rival can protect their own slots','victory-road-bluntmons.js','bluntmons'],
  ['connected','The designated opponent may protect the bank loss at payout','class-street-performance.js','grudge-match'],
  ['connected','The opposing Trainer may cancel both exclusions by protecting their Pokémon','perk-final-gambit.js','final-gambit'],
  ['connected','Protect the shifted application after Guardian Angel without restoring the donor','perk-emergency-exit.js','emergency-exit'],
  ['connected','Each rival may protect their available cash after passive theft defenses and Guardian Angel','perk-heist.js','heist'],
  ['connected','Each opposing Trainer may protect threatened Active Roster Pokémon','perk-greater-reset.js','the-greater-reset'],
  ['connected','The rival may protect the selected nominee after choosing','perk-forced-retirement.js','forced-retirement'],
  ['connected','The opposing inventory owner may protect the selected copy','perk-inventory-control.js','terminator token-freeze'],
  ['connected','The responsible Trainer may protect the bank loss after Guardian Angel','perk-iron-barbs.js','iron-barbs'],
  ['source-pending','Hostile operation is catalog-only; implement source-owned Presence continuation and undo before enabling','team-access-context.js',
   'toxic-haze'],
  ['delegated','The incoming hostile effect retains protection. Linked removal has no separate response.','perk-goated.js','call-of-the-goated'],
  ['not-applicable','Ordinary species-wide Restrict with per-copy Restrict protections','perk-species-restrict.js','power-limiter meta-maker'],
  ['delegated','Changes the source/target/opportunity; final harmful operation keeps normal protection','team-access-context.js','grave-picker undertaker sneak-peek voodoo magician dark-magician derek-magician'],
  ['not-applicable','Benefit or own reward qualification; later harmful sources retain protection','perk-runtime.js','small-sponsor last-place-luck stabmons iron-wall wheel-shark safari-guide'],
  ['not-applicable','Information access only; no owned resource/identity mutation','team-preview-modifiers.js','scout-network threat-assessment minor-inconvenience weak-spot'],
  ['not-applicable','Global legality contribution or exemption; child Token follows its own rules','team-access-context.js','lobbyist shadow-realm the-move-deleter a-bigger-blacker-market a-bigger-blacker-market-unban'],
  ['not-applicable','Existing benefit expires or voluntary cost; hostile source removal is protected at that source','perk-party-levels.js','pokerus homegrown secret-badge limit-testing instant-fusion'],
  ['not-applicable','Retired/offer-banned catalog row; no new Presence consumer enabled','team-access-context.js','legal-team super-soldier class-training token-minimalist storage-upgrade magical-cups pc-pass breeder-pass r-d-trial'],
  ['not-applicable','Benefit, voluntary owner choice, recovery or defense at this boundary; later hostile child effects remain separate','perk-runtime.js',
   'career-counselor franchise-owner vip-card road-scholar equipment-manager flex-slot rules-lawyer adaptable field-specialist showboat family-reunion perk-broker reserve-captain ace-slot sixth-man rental-scout full-service training-account clearance-hunter quest-log house-player wildcard tera-specialist grotto-regular extra-action tunnel-vision mega-specialist master-class z-move-specialist imposter bench-warmer champion-s-path sticky-hold close-game deja-vu route-cartographer encounter-pro hype-sponsor type-sponsor coaching herbalist specialist-bonus beast-in-a-dream badge-master underdog-story roid-rage bench-boss punching-up substitute-doll battle-pass beatdown black-market reinforcements reroll elite-sponsor foresight arena-trap downgrade old-reliable move-maniac income-perk fresh-blood competitive-battler pit-stop overextension limit-removal comeback-kid rnjesus bill shop-plug gimmick-guy mr-beast tm-plug dreamer interest counter-team blockade low-tier-menace invisibility-cloak max-guard quick-guard budget-build shop-regular matching-outfits fan-favorite lucky-break backup-save family-business vulture promotion fresh-rotation stubborn cool-move fair-play-bonus cool-ability insurance-fraud middleman birthright broke-boy-bonus cursed-blessing old-friends graveyard-pass the-sell-mechanic dragon-pass ranger-pass grotto-pass team-medic']
 ]
};
const catalogs={modifier:require('./modifier-catalog.json').entries,event:require('./event-catalog.json').entries,perk:require('./team-access-context').perkDefinitions};
const catalogRows=Object.entries(catalogs).flatMap(([source,catalog])=>{
 const reviewed=new Map();
 for(const [presence,boundary,adapter,ids] of definitions[source])for(const id of ids.split(' ')){
  if(reviewed.has(id))throw Error('Duplicate Presence audit entry: '+source+':'+id);
  if(!catalog.some(row=>row.id===id))throw Error('Unknown Presence audit entry: '+source+':'+id);
  reviewed.set(id,{presence,boundary,adapter});
 }
 return catalog.map(row=>Object.freeze({source,effectId:row.id,name:row.name,...(reviewed.get(row.id)||{presence:'unassessed',boundary:'Review actual source before enabling',adapter:null})}));
});
const families=[
 ['class','spider-web','connected','Exact roster trap; Referee root checks recipient protection','spider-web-authority.js'],
 ['class','route-vision','not-applicable','Knowledge of unowned residents; no recipient harm','class-route-vision.js'],
 ['class','catch-and-release-chosen-catch','not-applicable','Voluntary encounter/acquisition choices; existing rival roster unaffected','fisherman-route.js'],
 ['class','bug-net-web-harvest','not-applicable','Voluntary own encounter replacement and Token grants; later Arena Trap retains protection','bug-route-commands.js'],
 ['class','metamorphosis','not-applicable','Owner chooses and pays for their own transformation','metamorphosis-commands.js'],
 ['class','premium-selection-secret-rental','not-applicable','Own acquisition/rental benefits and voluntary costs','secret-rental-commands.js'],
 ['class','loan','not-applicable','Voluntary borrowing and agreed repayment cost','class-loan-commands.js'],
 ['class','old-friends-war-stories','not-applicable','Own customization/retirement choices; donor costs are voluntary','class-war-stories.js'],
 ['class','income-growth-compensation','not-applicable','Benefit or reactive payment; triggering harm retains its own protection','class-compensation.js'],
 ['class','elite-conditioning','not-applicable','Source-derived species EV capacity. Participation and Class loss create no payment or protection window.','class-elite-conditioning.js'],
 ['class','blackbelt-training','not-applicable','Owner-chosen move/EV benefits and voluntary Restrict cost; no Presence spending on cost. Opposing buff changes use shared Unshaken, ordinary protections and Presence where eligible','class-blackbelt-training.js'],
 ['class','fighting-draw','not-applicable','Owned acquisition benefit; qualifying source harm retains its own protection. Accepted adapters cover Routes, Honey, successful Quick Ball, connected Victory Road/Discovery rewards, Legendary Hunt, accepted player trades, Draft Night, Pokémon Auction, Mystery Adoption (opening/roulette), Rival Contest, successful Steal and Forced Trade, Momentum Next-Tier, Vulture claims, Hostile Takeover, the chosen Waiver Claim, actual changed owners in Roster/Chaos Gate Roster Roulette, Musical Chairs after the final swap, Swap Meet, Gym Event Roster Roulette/Final Cut, plus Partner/Best Friend/Elite Recruit choices with active copied Blackbelt; Unban, empty recruit pools, prevented/pending transfers, retained ownership and unclaimed releases award nothing. Other producers require separate acceptance','class-fighting-draw.js'],
 ['class','acquisition-bundles','not-applicable','Current acquisition adapters grant owned resources/choices; copied access grants no acquisition bundle','class-acquisition-prototype.js'],
 ['action','graveyard-rites','connected','Exact recipient harm; direct private owner continuation, not a response window','graveyard-commands.js'],
 ['action','graveyard-resources','connected','Inventory destruction/theft; protect recipient before mutation','graveyard-commands.js'],
 ['action','quick-ball','connected','Theft can be prevented; offered Pokémon release is a committed activation cost','route-encounter-commands.js'],
 ['action','other-encounter-tokens','not-applicable','Own encounters, copies, grants and voluntary rerolls; no source-owner loss','route-encounter-commands.js'],
 ['action','shops-services-and-trades','not-applicable','Voluntary purchases, sales, treatments, sacrifices and accepted trades; separate hostile declarations retain protection','transaction-commands.js'],
 ['action','repo-office','connected','Protect the affected inventory owner before theft; original visit cost and whole-Action undo retained','temporary-action-presence.js'],
 ['action','swap-meet','connected','Protect the exact rival Pokémon before forced exchange; original visit cost and whole-Action undo retained','temporary-action-presence.js'],
 ['action','sanctions-office','not-applicable','Global species Ban/Restrict, not an exact roster mutation; existing ordinary protections remain','temporary-action-sanctions.js'],
 ['action','ranger-report','not-applicable','Authorized information access; no resource/identity interference','ranger-commands.js'],
 ['lifecycle','temporary-access-expiry','not-applicable','Written duration ending is not a new involuntary hostile application; forced early removal belongs to its source','referee-lifecycle.js'],
 ['lifecycle','class-loss-cleanup','delegated','Forced replacement is protected before it happens; ordinary source-bound cleanup does not ask or spend again','class-change.js'],
 ['lifecycle','party-conditioned-levels','not-applicable','Written benefit condition ends when the owner benches its recipient','perk-party-levels.js'],
 ['lifecycle','series-carryover','not-applicable','Normal Series reset and owner-selected carryover; not an opposing effect','series-transition-cleanup.js'],
 ['lifecycle','gym-end-harm','connected','Inventory Purge/Trade Deadline choices precede temporary expiry; one shared budget','gym-end-presence.js'],
 ['lifecycle','opening-harm','connected','Existing Ace award precedes eligible opening harm; Classless/Identity choices then Event-specific continuations','opening-class-presence.js']
];
const rows=Object.freeze([...catalogRows,...families.map(([source,effectId,presence,boundary,adapter])=>Object.freeze({source,effectId,name:effectId,presence,boundary,adapter}))]);
module.exports={rows};

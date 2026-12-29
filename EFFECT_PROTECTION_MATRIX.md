> **Authority: IMPLEMENTATION ARCHITECTURE**
> Coverage and runtime contracts, not gameplay rules. RULEBOOK.md controls semantics.

# Effect protection matrix

This supplements the existing Token effect contract and effect-resolution architecture; it does not replace them. Runtime declarations live in effect-protection-matrix.js. Connected means the protection boundary is wired, not complete gameplay certification. Classified-pending identifies an inspected source family and its required boundary; it is not connected yet. Unassessed is an explicit integration backlog, never a ruling that Presence does not apply.

Not-applicable records an inspected boundary outside Presence: a beneficial grant, voluntary cost/exchange, global legality/population rule, or explicitly ruled built-in consequence. The Boundary column gives the source-specific reason. It is not an exemption for later Token activation, City service use, chosen replacement rewards or unrelated effects. These classifications do not certify the reward's whole gameplay implementation. Classy and Dual Citizenship now have accepted voluntary copying sources; later abilities keep their own protection. Victory Road Identity Crisis remains classified-pending for temporary Class replacement with recipient protection, independently of the implemented Gym Modifier. The [source inventory](PRESENCE_SOURCE_AUDIT.md) covers inspected Event, Modifier, Perk, Class, Action and lifecycle boundaries outside this reward catalog.

## Resolution contract

1. Source adapter derives exact legal threatened targets and applies existing passive/attached protections in its transaction draft.
2. Shared protection runtime reads the matrix policy and validates owner choices through existing Presence authority.
3. A pending choice discards the source draft. No development, transfer, random draw or counter spending commits early.
4. Exclude-targets effects continue for unprotected identities; cancel-effect stops after the first protection and charges no second owner.
5. Existing source continuation, private delivery, receipt and undo boundaries commit the result.

Token target scopes are read from the same matrix by class-presence-choice.js. Graveyard, Event and Perk adapters remain distinct integration boundaries; they are not automatically certified by this reward consolidation. Source-specific target preparation is still required; the runtime cannot infer harmful changes from arbitrary JavaScript.

## Victory Road coverage

| Gate | Effect | Presence connection | Target scope | Prevention | Boundary | Adapter |
| --- | --- | --- | --- | --- | --- | --- |
| training | action-replay | not-applicable | award boundary | none at award | owned development grants | victory-road-training.js |
| training | starter-pack | not-applicable | award boundary | none at award | inventory/Badge grants; later Token use is separate | victory-road-rewards.js |
| training | lake-of-rage | not-applicable | award boundary | none at award | owned development grants | victory-road-training.js |
| training | headstart | not-applicable | award boundary | none at award | future Action or tier-access benefit | victory-road-headstart.js |
| training | battle-certification | not-applicable | award boundary | none at award | owned development grants | victory-road-training.js |
| training | ace-pass | not-applicable | award boundary | none at award | owned development grants | victory-road-training.js |
| training | fast-track | not-applicable | award boundary | none at award | future Action or tier-access benefit | victory-road-headstart.js |
| training | candy-jar | not-applicable | award boundary | none at award | inventory/Badge grants; later Token use is separate | victory-road-rewards.js |
| training | intensive-training | not-applicable | award boundary | none at award | owned development grants | victory-road-training.js |
| training | power-level | not-applicable | award boundary | none at award | owned development grants | victory-road-training.js |
| training | rare-candy-xl | not-applicable | award boundary | none at award | owned development grants | victory-road-training.js |
| discovery | route-explorer | not-applicable | award boundary | none at award | Token grant only; later activation is separate | victory-road-rewards.js |
| discovery | survey-team | not-applicable | award boundary | none at award | private resident knowledge and new roster acquisition; no opposing roster removal | victory-road-discovery.js |
| discovery | uncharted-territory | not-applicable | award boundary | none at award | private resident knowledge and new roster acquisition; no opposing roster removal | victory-road-discovery.js |
| discovery | draft-pick | not-applicable | award boundary | none at award | new roster acquisition; no opposing roster removal | victory-road-pokemon.js |
| discovery | rare-sighting | not-applicable | award boundary | none at award | new roster acquisition; no opposing roster removal | victory-road-pokemon.js |
| discovery | lottery-pick | not-applicable | award boundary | none at award | new roster acquisition; no opposing roster removal | victory-road-pokemon.js |
| discovery | missing-piece | not-applicable | award boundary | none at award | chosen new roster acquisition; no opposing roster removal | victory-road-missing-piece.js |
| discovery | type-radar | not-applicable | award boundary | none at award | private resident knowledge and new roster acquisitions | victory-road-route-choices.js |
| discovery | swarm | not-applicable | award boundary | none at award | private resident knowledge and new roster acquisitions | victory-road-route-choices.js |
| discovery | deep-expedition | not-applicable | award boundary | none at award | private resident knowledge and new roster acquisition; no opposing roster removal | victory-road-discovery.js |
| mastery | move-injection | not-applicable | award boundary | none at award | owned customization grants | victory-road-mastery.js |
| mastery | almost-any-ability | not-applicable | award boundary | none at award | owned customization grants | victory-road-mastery.js |
| mastery | inheritance | not-applicable | award boundary | none at award | voluntary owned donor release and replacement customization | victory-road-inheritance.js |
| mastery | experimentation | not-applicable | award boundary | none at award | owner customization choices and grants | victory-road-experimentation.js |
| mastery | move-draft | not-applicable | award boundary | none at award | owner customization choices and grants | victory-road-experimentation.js |
| mastery | ability-draft | not-applicable | award boundary | none at award | owner customization choices and grants | victory-road-experimentation.js |
| mastery | stab-technique | not-applicable | award boundary | none at award | owned customization grants | victory-road-mastery.js |
| mastery | dna-splice | not-applicable | award boundary | none at award | voluntary owned donor release for development | victory-road-dna-splice.js |
| mastery | tera-crown | not-applicable | award boundary | none at award | owned customization grants | victory-road-mastery.js |
| mastery | masterpiece | not-applicable | award boundary | none at award | customization grant with optional purchase cost | victory-road-masterpiece.js |
| token | normal-token-combined | not-applicable | award boundary | none at award | Token grant only; later activation is separate | victory-road-rewards.js |
| token | token-draft | not-applicable | award boundary | none at award | owned Token choice and grant | victory-road-token-draft.js |
| token | ditto-duo | not-applicable | award boundary | none at award | Token grant only; later activation is separate | victory-road-rewards.js |
| token | token-contract | not-applicable | award boundary | none at award | spends awarded credit; no owned-resource loss | victory-road-token-contract.js |
| token | double-draw | not-applicable | award boundary | none at award | additional reward spins | victory-road-token-cascade.js |
| token | triple-draw | not-applicable | award boundary | none at award | additional reward spins | victory-road-token-cascade.js |
| token | token-vault | not-applicable | award boundary | none at award | owned Token choice and grant | victory-road-token-draft.js |
| city | black-market-access | not-applicable | award boundary | none at award | access grant only; later service effects require their own protection | victory-road-city.js |
| city | reassignment-office | not-applicable | award boundary | none at award | access grant only; later service effects require their own protection | victory-road-city.js |
| city | vending-machine | not-applicable | award boundary | none at award | access grant only; later service effects require their own protection | victory-road-city.js |
| city | department-store-vip | not-applicable | award boundary | none at award | access grant only; later service effects require their own protection | victory-road-city.js |
| city | battle-frontier-vip | not-applicable | award boundary | none at award | access grant only; later service effects require their own protection | victory-road-city.js |
| city | route-pass | not-applicable | award boundary | none at award | access grant only; later service effects require their own protection | victory-road-city.js |
| city | bulletin-board-insider | not-applicable | award boundary | none at award | access grant only; later service effects require their own protection | victory-road-city.js |
| city | pok-mon-center-platinum | not-applicable | award boundary | none at award | access grant only; later service effects require their own protection | victory-road-city.js |
| city | ranger-contract | not-applicable | award boundary | none at award | access grant only; later service effects require their own protection | victory-road-city.js |
| city | graveyard-license | not-applicable | award boundary | none at award | access grant only; later service effects require their own protection | victory-road-city.js |
| city | high-roller | not-applicable | award boundary | none at award | access grant only; later service effects require their own protection | victory-road-city.js |
| city | sanctions-office | not-applicable | award boundary | none at award | access grant only; later service effects require their own protection | victory-road-city.js |
| city | repo-office | not-applicable | award boundary | none at award | access grant only; later service effects require their own protection | victory-road-city.js |
| city | swap-meet | not-applicable | award boundary | none at award | access grant only; later service effects require their own protection | victory-road-city.js |
| city | fusion-lab | not-applicable | award boundary | none at award | access grant only; later service effects require their own protection | victory-road-city.js |
| city | estate-office | not-applicable | award boundary | none at award | access grant only; later service effects require their own protection | victory-road-city.js |
| city | dragon-s-den | not-applicable | award boundary | none at award | access grant only; later service effects require their own protection | victory-road-city.js |
| city | headstart | not-applicable | award boundary | none at award | future Action benefit | victory-road-headstart.js |
| identity | promotion | not-applicable | award boundary | none at award | owner voluntarily replaces their own Class; acquisition effects remain source-specific | victory-road-promotion.js |
| identity | classy | not-applicable | award boundary | none at award | accepted optional copied-Class grant; primary ownership is unchanged, later abilities retain their own protection | victory-road-class-access.js |
| identity | roll-a-perk | not-applicable | award boundary | none at award | owner offer grant or voluntary owned-Perk sacrifice for upgrade; later Perk effects are separate | victory-road-rewards.js |
| identity | rebrand-token | not-applicable | award boundary | none at award | Token grant only; hostile Rebrand activation retains Presence | victory-road-rewards.js |
| identity | perk-ascension | not-applicable | award boundary | none at award | owner offer grant or voluntary owned-Perk sacrifice for upgrade; later Perk effects are separate | victory-road-rewards.js |
| identity | perk-rebrand | connected | player | exclude-players | after-existing-protection-before-mutation | victory-road-loadout.js |
| identity | loadout-reroll | connected | player | exclude-players | after-existing-protection-before-mutation | victory-road-loadout.js |
| identity | dual-citizenship | not-applicable | award boundary | none at award | accepted voluntary ability/Perk copying; donor retains ownership, later abilities retain their own protection | victory-road-class-access.js |
| identity | class-shuffle | connected | player | exclude-players | before-saved-allocation | victory-road-class-shuffle.js |
| identity | identity-crisis | connected | player | exclude-players | before-saved-allocation | victory-road-class-shuffle.js |
| sanctuary | safe-haven | not-applicable | award boundary | none at award | owned protection grants; no hostile application | victory-road-safe-haven.js |
| sanctuary | insurance-policy | not-applicable | award boundary | none at award | grant only; owner may allocate coverage or pass before Substitute when loss is threatened | insurance-policy.js |
| sanctuary | guardian-angel | not-applicable | award boundary | none at award | grant only; owner may protect an eligible recipient or pass before Substitute | guardian-angel.js |
| sanctuary | protection-package | not-applicable | award boundary | none at award | Protection Token grant; later activation is separate | victory-road-token-draft.js |
| sanctuary | jailbreak | not-applicable | award boundary | none at award | personal Restrict exemption and global Unbans; no negative recipient effect | victory-road-jailbreak.js |
| sanctuary | full-recovery | not-applicable | award boundary | none at award | removes eligible harm and restores owned released Pokemon; contract exclusions remain | victory-road-full-recovery.js |
| sanctuary | protective-custody | not-applicable | award boundary | none at award | owned protection grants; no hostile application | victory-road-safe-haven.js |
| sanctuary | ceasefire | not-applicable | award boundary | none at award | cash and scheduled global prohibition on hostile declarations; not a recipient harm exemption | victory-road-ceasefire.js |
| sanctuary | witness-protection | not-applicable | award boundary | none at award | owned player protection grant | witness-protection.js |
| control | control-package | not-applicable | award boundary | none at award | Token grant only; later activation is separate | victory-road-rewards.js |
| control | restriction-order | connected | exact-pokemon | exclude-targets | persistent-species-exclusions; private-delayed-return | victory-road-restriction-order.js |
| control | the-smog-thickens | connected | exact-pokemon | exclude-targets | after-existing-protection-before-mutation | victory-road-smog.js |
| control | wicked-blow | connected | exact-pokemon | exclude-targets | after-existing-protection-before-mutation | victory-road-downgrade.js |
| control | surging-strikes | connected | exact-pokemon | exclude-targets | after-existing-protection-before-mutation | victory-road-downgrade.js |
| control | incinerate | connected | player | exclude-players | after-existing-protection-before-mutation | victory-road-incinerate.js |
| control | loadout-reroll | connected | player | exclude-players | after-existing-protection-before-mutation | victory-road-loadout.js |
| control | new-tricks | connected | exact-pokemon | exclude-targets | after-existing-protection-before-mutation | victory-road-new-tricks.js |
| control | rebrand | connected | player | exclude-players | after-existing-protection-before-mutation | victory-road-rebrand.js |
| control | asset-seizure | connected | player | exclude-players | after-existing-protection-before-mutation | victory-road-asset-seizure.js |
| control | no-escape | connected | exact-pokemon | exclude-targets | after-existing-protection-before-mutation | victory-road-no-escape.js |
| control | total-embargo | connected | player | exclude-players | after-existing-protection-before-mutation | victory-road-total-embargo.js |
| roster | forced-trade | connected | exact-pokemon | cancel-effect | after-existing-protection-before-mutation | victory-road-forced-trade.js |
| roster | end-of-the-road | connected | exact-pokemon | exclude-targets | after-existing-protection-before-mutation | victory-road-end-road.js |
| roster | new-tricks | connected | exact-pokemon | exclude-targets | after-existing-protection-before-mutation | victory-road-new-tricks.js |
| roster | hostile-takeover | connected | exact-pokemon | exclude-targets | after-existing-protection-before-mutation | victory-road-takeover.js |
| roster | loan-shark | connected | exact-pokemon | exclude-targets | after-existing-protection-before-mutation | victory-road-loan-shark.js |
| roster | musical-chairs | connected | exact-pokemon | exclude-targets | before-saved-allocation | victory-road-chairs.js |
| roster | roster-roulette | connected | exact-pokemon | exclude-targets | before-saved-allocation | victory-road-roster-roulette.js |
| roster | waiver-claim | connected | exact-pokemon | exclude-targets | after-existing-protection-before-mutation | victory-road-waiver.js |
| roster | pandaemonium | not-applicable | award boundary | none at award | global Ban/Unban legality and new acquisition; no owned-copy seizure | pandaemonium-consequences.js |
| format | stabmons | not-applicable | award boundary | none at award | owner receives optional team-building access; donors are not consumed | victory-road-format.js |
| format | bluntmons | connected | player | exclude-players | after-existing-protection-before-mutation | victory-road-bluntmons.js |
| format | alphabet-cup | not-applicable | award boundary | none at award | owner receives optional team-building access; donors are not consumed | victory-road-format.js |
| format | almost-any-ability | not-applicable | award boundary | none at award | owner receives optional team-building access; donors are not consumed | victory-road-format.js |
| format | inheritance | not-applicable | award boundary | none at award | owner receives optional team-building access; donors are not consumed | victory-road-format.js |
| format | monotype | connected | player | exclude-players | after-existing-protection-before-mutation | victory-road-bluntmons.js |
| format | type-clause | connected | player | exclude-players | after-existing-protection-before-mutation | victory-road-bluntmons.js |
| format | late-registration | not-applicable | award boundary | none at award | owner receives optional team-building access; donors are not consumed | victory-road-format.js |
| format | open-roster | not-applicable | award boundary | none at award | owner receives optional team-building access; donors are not consumed | victory-road-format.js |
| format | free-agent | not-applicable | award boundary | none at award | owner receives optional team-building access; donors are not consumed | victory-road-format.js |
| risk | blood-price | not-applicable | award boundary | none at award | voluntary owned sacrifice cost | victory-road-risk.js |
| risk | devil-s-contract | not-applicable | built-in consequences | excluded by ruling | built-in consequences excluded by December 10 ruling, including rival recipients; separately applied eligible Negative Effects retain Presence | victory-road-risk-contracts.js |
| risk | bounty-hunter | not-applicable | award boundary | none at award | reward qualification; no existing resource loss | victory-road-risk-challenges.js |
| risk | ironman-contract | not-applicable | award boundary | none at award | reward qualification; no existing resource loss | victory-road-risk-challenges.js |
| risk | mortgage-the-future | not-applicable | award boundary | none at award | voluntary future reward cost; chosen child reward retains its own protection boundary | victory-road-mortgage.js |
| risk | all-in | not-applicable | built-in consequences | excluded by ruling | built-in consequences excluded by December 10 ruling; separately applied eligible Negative Effects retain Presence | victory-road-all-in-consequences.js |
| risk | tax-season | connected | exact-pokemon | exclude-targets | after-existing-protection-before-mutation | victory-road-tax-season.js |
| risk | advance-payment | not-applicable | award boundary | none at award | voluntary advance and future pre-credit income reduction; no removal of owned cash | advance-payment.js |
| risk | no-insurance | not-applicable | award boundary | none at award | roller accepts personal restriction for reward; recipient injection is beneficial | victory-road-risk-contracts.js |
| chaos | pandaemonium | not-applicable | award boundary | none at award | global Ban/Unban legality and new acquisition; no owned-copy seizure | pandaemonium-consequences.js |
| chaos | new-world-order | connected | player | exclude-players | after-existing-protection-before-mutation | victory-road-new-world-order.js |
| chaos | game-master | not-applicable | award boundary | none at award | setup authority and access grants only; chosen Events/Modifiers retain their own protection rules | victory-road-game-master.js |
| chaos | roster-roulette | connected | exact-pokemon | exclude-targets | before-saved-allocation | victory-road-roster-roulette.js |
| chaos | class-shuffle | connected | player | exclude-players | before-saved-allocation | victory-road-class-shuffle.js |
| chaos | black-market-crash | not-applicable | award boundary | none at award | voluntary 0-3 Token contribution and consensual exchange; no hostile resource loss | black-market-crash.js |
| chaos | perk-shuffle | connected | player | exclude-players | before-saved-allocation | victory-road-perk-shuffle.js |
| chaos | migration | not-applicable | award boundary | none at award | global unowned Route population replacement and encounter grant; later encounter effects remain source-specific | victory-road-migration.js |
| chaos | the-great-reset | connected | exact-pokemon | exclude-targets | after-existing-protection-before-mutation | victory-road-great-reset.js |

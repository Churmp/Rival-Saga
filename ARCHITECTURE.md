> **Authority: IMPLEMENTATION ARCHITECTURE**

### Rescue Shelter replacement

[Shelter](class-shelter-release.js) records the transfer before handing the same event to the release owner. [Replacement options](shelter-replacement.js) are projected to that owner and rebuilt on submit. Patch a copy of the original continuation, retain the next material index and use the existing source resolver. A fixed donor or empty pool goes directly to the source's failure path. Undo the reward or downstream decisions, then the owner's choice, then the rescue. Never persist the candidate menu in shared state.

### Activity Log rewind

For out-of-order battle corrections, [battle result undo](battle-record-undo.js) checks newer independent reports against a temporary view of the affected battle and stat arrays. It restores only the selected slot and recalculates the displaced feed entries for surviving reversals. Newer edits to the same result, missing evidence and other outstanding decisions block this path. Host simulations use a separate, single batch checkpoint derived from the accepted schedule, records and stat rows. The Battle screen and Activity Log use the same server inverse for new supported batches.

[Battle result undo](battle-record-undo.js) compares the saved before and after records for one scheduled match. It keeps the previous result for edits, the schedule slot, and displaced stat history in private undo data. The payment checkpoint references the existing [payout reversal](gym-payment-undo.js). Phase checks account for a retained draw or a reversed payment only when the server can match the exact saved evidence. Neither history is erased on phase return.

[Phase returns](phase-step-undo.js) recognize adjacent transitions from server phase records and history. Ordinary steps store changed controls and a gameplay fingerprint. The server keeps the original matchup draw on return. Lifecycle, Market Watcher and Shop settlement retain their own inverses. Only recognized steps carry a return destination. The host receives that destination and availability through the existing undo view. Empty battle revision lists created while browsing are equivalent to absent defaults. Nonempty revision history still participates in dependency checks.

The host can preview and reverse a consecutive range through [undo-range.js](undo-range.js). The server runs the same checked undo command for each step, checks the ordered selection again at confirmation and persists one revision. The client labels preview IDs from history already delivered to the host. See the [undo foundation](UNDO_FOUNDATION.md) for scope and limits.

### Class menus and progress previews

[ClassScenes and ClassSetEditor](assets/class-scenes.js) render local disclosures, galleries, search and battle set controls. [Player sheet](ui/player-sheet.js) checks the current seat before passing inspection access to a gallery and rechecks it on context changes. Review links open the existing live control without exercising the ability. Menus consume existing offers, use [battle choice ranking](assets/battle-choice-order.js) for presentation, and keep original identifiers, command indices, prices and submit handlers. The server still owns legality, payment, persistence and undo. A new presentation does not add a public projection.

### Fairy Tale Girl undo

[Transformation](class-fairy-tale.js) keeps the affected draft selections on the private server decision. On undo, recheck access and restore displaced selections where legal. The [Vow inverse](fairy-vow-undo.js) covers an unopposed, resolved Vow during unlocked Team Building after removing any Transformation. It checks the Referee resolution and linked history, reverses the source, restores the original moves on repaired sets and closes the associated pass and repair steps together. Inventories and unrelated draft edits stay in place. Actual responses retain ordered undo.

### Rental Stable visibility

[Shared snapshots](private-draft-snapshots.js) expose tiers and used flags, plus names for used entries. Acquisition selections retain tier progress only. This applies recursively to history and partial updates. Restore unchanged projections from the authoritative save before Class validation. [Private gameplay delivery](private-gameplay-delivery.js) supplies picks by controlled Trainer and Class instance to the [Abilities gallery](ui/player-sheet.js). [Preview settlement](secret-rental-commands.js) owns the used flag, so the gallery needs no separate reveal ledger.

### Evolution on acquisition

[Starting fields](pokemon-acquisition-record.js) separate the rolled species from the playable stage before the [canonical award](versions/next-action-phase/implementation/route-pokemon-acquisition.js) enters a save or undo record. Preserve acquiredSpeciesName and Route revision data for provenance. Transfers and recoveries reuse existing records. [Team form rules](team-form-rules.js) share the same path with manual evolution, battle previews and restoration pricing. Keep the supplemental form edges aligned with the exact-form reroll catalog via the [evolution tests](scripts/test-evolution-acquisition.js). The roster snapshot guard protects lock fields and Series cleanup expires them.

[Host evolution reset](host-evolution-reset.js) uses the Host Controls versioned preview and undo contract. Recompute the plan on apply, check every target before writing and update stage, sprite and path fields plus missing provenance. Align the species and form of matching current Gym draft slots, keeping private set data out of previews. Locked teams block the operation. Keep the previous field values for one atomic reversal and check slot identity and form before undo. Rebuild affected ownership lists in both directions. No acquisition triggers run.

### Live room recovery and queued Actions

Each room stream advertises its last committed version every 10 seconds. A missing update enters the existing coalesced read path, including private draft protection and conflict handling. A silent stream is replaced after 25 seconds. The save control and Live Referee title flag recovery, and automatic responses wait for the connection.

The Action preview holds one private choice in tab memory. Its key includes room, account, Trainer, save epoch, Series, Gym, order and personal Action usage. Switching destinations or leaving the preview cancels it. The browser captures selected IDs, pass, quoted Action cost and applicable target details. A visible, synced owning turn with no blocking decision triggers a single submission. The normal Route, location, Legacy and temporary commands retain their server checks, reservations, receipts and undo. A failed or changed choice requires review. The queue never pre-rolls offers or answers follow-up prompts.

### First Series starter kits

[Series starter](series-starter.js) marks new first Series setups. The server persists [kit deals](starter-kits.js) outside the shared state and excludes them from delivery. A read-only offers request checks the current turn and seat. The existing roll command binds the selected kit to its receipt and applies cash, inventory and both roster entries together. Successful rolls replace the private hand with a server-only record of the original three previews and pick. Only the current owner’s [Host Controls](host-controls.js) options include completed hands. Shared state and the public Host Log omit the history. Older rooms show the saved pick from the roll or receipt without inferring declined offers. Old staged starters and later Series keep their original flow.

### Cash rounding and receipts

[Cash income](cash-income.js) owns the $50 cash increment, directional rounding, purchase quotes and monetary obligation checks. Resolve discounts before rounding the final unit price; track effective savings against allowance and use receipts. Round new capped cash theft down to available complete increments, not beyond the victim's balance. Persist exact settled amounts and reverse them without recalculation. Historical balances, ledger entries and committed transfers remain intact.

### Host game backups

[Campaign archives](campaign-archive.js) read a single committed game through the record store, including segmented history and private fields. The server bundles room-specific Token art, compresses the lossless payload and authenticates it with AES-256-GCM. Only the encrypted file leaves the server. Accounts, session files and separately stored chat are outside the archive.

The exporting owner must be signed in to import. If the original exists, the server rechecks ownership. Each export carries a random ID so retries reopen its copy. A restore uses a fresh room ID, rebinds artwork, retains seats and undo data, clears temporary Trainer control and skips settlement during publication. Copies are excluded from Trainer Coin totals to avoid duplicating career credit. The original game stays intact.

### Hosted private beta

The hosted deployment uses the same Node server and save codec as local development. [Hosted beta configuration](hosted-beta.js) validates the HTTPS origin, shared entry credential and persistent directory before startup. The production request boundary applies in addition to ordinary Saga session and room authorization, with an anonymous health endpoint and production-only protections. The [deployment runbook](HOSTED_BETA_RUNBOOK.md) owns the release, backup, promotion and hosted acceptance gates; `main` remains the development branch and `production` is a fast-forward-only tested release pointer. Local and private Tailscale workflows retain their existing behavior.

### Browser startup

The server prepares [startup assets](startup-assets.js) from the public files referenced by the document head. It groups adjacent deferred scripts and stylesheets in source order, separating JavaScript strict modes and CSS directories. The preloaded app, main stylesheet and lazy build data keep their existing [compression cache](static-asset-cache.js). The browser revalidates the HTML and can reuse privately cached groups by content hash. Hosted access checks run before static delivery.

Hosted deployments use a fixed tree. Local navigation checks source revisions and retains one prior set of groups for in-flight requests. If preparation fails, the original shell remains available. No generated files or game data enter the asset pipeline.

### Saved Trainer choices

[Trainer choice commands](trainer-choice-commands.js) settle outstanding facility and PC choices using the persisted entitlement, controlled seat, legal target and game version. The shared save guard protects these records. The server records the selected reward and undo dependencies together. Battle revision windows remain independent. Informational notices do not own decisions.

### Perk funding and private Gate choices

[Free Reroll funding](perk-runtime.js) counts confirmed virtual consumptions by Trainer, series and Gym. The [Referee](referee-route-reroll.js) validates the source, creates the receipt and settles the same pending decision as an inventory declaration. [Bulletin](post-roll-bulletin.js) keeps its initial visit benefit separate.

[Champion’s Path](perk-champions-path.js) keeps the private Gates and provisional Token wheels on the authoritative roll. The owner view supplies labels and legal controls. The ordinary Gate and reward handlers resume after one landing commits. A post-roll window identifies the current comparison step, with one Gate or reward position bound at declaration. A correction checks later responses, the exact roll and any payment before restoring the previous step. Bonus spins start without the comparison or its history.

### Battle preparation controls

The [Battle page](app.js) uses the header's phase confirmation and the current Trainer's Token eligibility. The [Player Sheet](ui/player-sheet.js) supplies private Class reminders, rules and their existing review handlers. Battle starts a Token declaration through the same picker as Live Referee. Targeting, pending responses, revisions, moderator access and saves retain their existing owners.

### Events destination

In [app.js](app.js), currentGymEventTask routes the existing Gym opening procedures and post-payout Auction to Events. Agenda and Live Referee link to the same destination. gymEventInPlay controls the temporary first tab independently of results and host corrections. The first introduction is local to a browser tab, account, room, Gym and Event. Render the choice once and reuse the opening command handlers. Retain unsubmitted fields only in the current viewer and choice context. Response chains and Class acquisitions take priority in Live Referee. Victory Road Choice stays with its Gate. The public recap reads the current opening projection and existing log without changing save data.

### Referee Perks

[Magician and Dark Magician](perk-magician.js) reuse legal replacement checks and reopen priority for the new recipient. [Derek Magician and Quick Guard](perk-protection-response.js) identify the Perk funding Teleport or Immunity in the confirmed response. They never mint inventory copies. [Standing defenses](token-control-effects.js) check effective ownership at application. For an eligible hit, prior immunities and Old Reliable precede the Doll, which precedes Substitute.

[Owned Pokémon declarations](perk-owned-control.js) retain independent server receipts for cooldowns. Declaration undo removes the receipt. Resolution undo restores the pending declaration. [Overextension](perk-overextension.js) captures the original directly selected owners in the confirmed Referee event. Progress reads same-Gym declarations, excluding cancellations and Teleport returns. The finishing decision grants the inventory Token and owns its undo, including when Immunity closes the root.

[Iron Barbs](perk-iron-barbs.js) takes landed results from the Referee, including successful beneficial grants, and queues one decision per affected owner in player order after the source. It uses the [bank-loss checks and ledger](class-street-performance.js), with separate Guardian Angel and Presence decisions. The initiating effect, retaliation and defenses have ordered corrections. Other settlement paths need their own evidence before calling this hook.

[Forced Retirement](perk-forced-retirement.js) uses the existing party feasibility search to find nominees whose absence still allows a legal lineup. The declaration owns the bank and Payday charges. Once responses close, only the targeted Trainer may select a nominee. Resolve individual defenses on that choice. [Team rules](team-rule-context.js) check the resulting Gym status by exact record across ownership and species changes. Keep Active Roster membership and nonbattle permissions independent.

[The Greater Reset](perk-greater-reset.js) shares C6 confirmation and undo. The private chooser receives eligibility and total cost. The server enumerates opposing Active Roster records, uses the existing Clear Smog rules for both eligibility and removal, and passes exact threatened IDs through Guardian Angel and Presence before automatic shields. Only actual removals feed follow-up effects and [locked team repair](referee-haze-repair.js).

[Inventory Perks](perk-inventory-control.js) record the exact Trainer and inventory copy alongside the server-owned declaration. Charge Payday and reserve the use at confirmation. Recheck the original copy at resolution. [Token availability](token-inventory-runtime.js) checks the active freeze by copy ID across owners, independently of cooldown and temporary expiry. Terminator shares Knock Off’s locked TM access check and opens the existing scoped revision only for lost access. Reverse the Referee result before refunding the declaration.

[Preview Curses](perk-preview-curse.js) extend the existing declaration path. Sneak Peek only changes timing. Toxic Haze spends a consumable at confirmation, keeps its correction data in the server declaration receipt and uses one Haze resolution. Check selected anchors against public locked slots on the server, including Magician replacements. Resolve protection across matching Active Roster copies. Preview revisions use the existing frozen team and Badge baseline. [Counter Team](format-team-commands.js) waits for eligible owners to finish before opening private submissions.

[The Move Deleter and Voodoo](perk-token-access.js) use the normal provisional declaration, targeting, payment, response and resolution paths. Recheck Perk ownership, timing and allowance at claim and confirmation. The confirmed virtual consumption records the Trainer, Perk, Gym, Series and effect. It is never an inventory grant. Count negated uses and preserve the record through Perk loss. Whole-use correction refunds the allowance without creating a Token. Inventory uses stay independent.

[Emergency Exit](perk-emergency-exit.js) shares a Referee decision with [Downgrade](perk-downgrade.js). Close the chosen hit and preserve distinct hits for the unused reaction. Keep committed draws in private receipts so correction cannot reroll them. Replace only the affected locked slot and require a legal set before continuing. The private view and command recompute exact donor and recipient pairs. A confirmed shift detaches one application and spends the allowance before Guardian Angel, Presence and automatic protection settle the original effect. Preserve the root ID, remaining duration and other copies. Use [Curse helpers](class-current-transfer-curse.js) independently of the Engineer activation. [Arena Trap](emergency-exit-arena.js) preserves the status identity, releases its old forced selection and recomputes the new lock, immunity and compensation before any compensation choice. Downgrade instead expires the exchanged member’s Arena Trap and linked grants. Corrections reverse decisions in order.

### Public Battle Perk disclosures

[Perk commands](perk-commands.js) authorize the Trainer and check retries and versions before [team reveals](perk-team-reveals.js) collect Payday and write a Gym-specific server ledger. [Viewer delivery](private-gameplay-delivery.js) exposes only current choices to their controller. Players and spectators see the disclosed identities or a fixed submitted-set report through Gym End. Raw commitments, draft IDs and matchup selections stay out of that report.

Minor Inconvenience binds the exact record and form at initial Team Lock, including delayed Open Roster submission. Partial Preview cannot conceal it. Late Registration still selects six independently. Threat Assessment reads revealed opposing slots and requires a selection or pass when targets exist before leaving Preview. Both use the existing Battle Phase panel and have no ordinary undo.

### Delayed locks and replacements

[Counter Team](perk-team-reveals.js) spends one use and records a protected Gym declaration. The [Format ledger](format-team-commands.js) orders ordinary selections, simultaneous Counter Team locks, Free Agent and optional Bench Boss decisions. Each stage skips absent participants. Only the final stage completes the Preview receipt. Bench Boss reuses the replacement and Ancient Roar checks with a separate confirmation per owner. Partial Preview follows a concealed Bench Boss slot through replacement.

### Submitted Moves and Instant Fusion

[Party edits](perk-party-edits.js) use the Gym disclosure ledger and Perk command receipts. Pit Stop rebuilds compatible parties for validation and writes only the selected Moves and their provenance into the locked set. Prior Preview reports and completed battles retain their snapshots. Instant Fusion calls [canonical Fusion](temporary-action-fusion.js) without a location fee. [Private delivery](private-draft-snapshots.js) masks roster changes until the server records Preview, including blind Preview. The Host carries its Gym key so [Gym End](referee-lifecycle.js) can release the original record even if its party slot changed.

### Held Item and gimmick permissions

[Spotlight Battle and Anti-Carry](perk-battle-finish.js) keep public invitations on the Gym and private declaration receipts on the server. Anti-Carry ranks exact credited KO totals before applying Clear Smog eligibility. Its decision precedes payment. Spotlight reads the accepted pair and paid results before offering Steal. Both publish through [Live Referee](perk-referee-declaration.js) with source-specific correction after response and resolution undo.

[Heist](perk-heist.js) joins the [payout queue](class-street-performance.js) after earlier adjustments. Freeze owners in established player order, check each rival’s live cash and defenses and apply the income adjustment once to the owner’s total. Each loss can trigger Insurance Fraud and Iron Barbs. Finish Iron Barbs before the next owner. The original payout owns automatic entries and the first pending decision. Later defenses and reactions use ordered Referee corrections.

[Grudge Match](perk-battle-choices.js) stores its public rival alongside Battle Perk choices. A loss pays through Gym results. A win queues a bank loss alongside [Street Performance](class-street-performance.js) so payout protection and reversal stay ordered. [Final Gambit](perk-final-gambit.js) maps visible or blind slot choices to private records. [Battle preparation](battle-preparation-commands.js) applies both exclusions to a single started lineup receipt. [Completed Battle history](completed-battle-targets.js) includes the benched records while result checks accept only the reduced lineups.

[Gym payment](gym-payment-commands.js) records Old Reliable awards from [registered parties](perk-party-history.js). The exact Pokémon receives a next-Gym status. The shared interception step consumes it after existing exclusions and before Substitute. [Referee lifecycle](referee-lifecycle.js) expires unused protection. Cursed Blessing uses the owner and exact recipients captured when a Curse lands, then compares the application time with Rival wins at payout. Knock Off uses the resolved event because it can destroy a resource without leaving a status.

[Fresh Blood](perk-battle-choices.js) checks locked registrations across owners and Series plus archived parties. The [public projection](private-draft-snapshots.js) shares the announcement while keeping the rest of the draft private. [Team validation](team-build-validation.js) requires the exact record and announced Move at lock. The temporary permission uses Gym-scoped Battle Perk choices.

[STABMons and Bluntmons](perk-move-formats.js) store server-side declarations and apply slot rules through [Team access](team-access-context.js) during the next Battle Phase. Actions cover this Gym and Shopping covers the following Gym. Bluntmons adapts the declaration to the [hostile response window](victory-road-hostile-response.js) for per-rival protection and delayed returns without creating a wheel result. Undo the resolution before restoring the declaration and its payment.

[Team permissions](team-permission-rules.js) supply Competitive Battler options from ordinary held Item catalog entries. The [locked snapshot](server-team-rules.js) records temporary access without adding Bag entries. Gimmick Guy uses [private Battle Perk choices](perk-battle-choices.js) to group grants by Trainer and Gym. Each grant binds one Specialist permission to a Pokémon record. Access survives the final spend and ends at Gym End. Undo restores the latest use during Team Building.

### Referee decision display

[Response order and outcome summaries](app.js) read the existing prompt chain and recorded resolutions. The Live Referee lists open steps newest first. History retains declaration order. Defense counts use local picker selections and the delivered limit. Passing sends an empty selection through the existing optional choice command.

The recent result normally comes from the current Gym’s root resolution. A response that closes the root through negation or delay can instead supply its public result when the event, closing prompt, response, log and resolution audit agree. Earlier response lines require matching event and response IDs. The display omits missing evidence and does not reconstruct results from private choices or inventory changes.

### Returning to a room

The Agenda guide uses the current personal task, phase and prompt. A blocked phase confirmation clears the pending advance and keeps a local navigation target scoped to the room, account, Gym and flow. Refresh and click both recheck the blocker and the viewer’s task. If it clears, the dialog closes. Continuing requires a new phase confirmation. Recovery links use existing visit, Referee and notification controls.

[Turn alerts](assets/turn-alerts.js) compare a tab-local progress marker across visibility changes, navigation and reload. The marker is scoped to the room, account and seat. It holds phase, turn, public progress, result time and decision flags. No prompt text, team contents or history snapshots are stored. Agenda reads current progress from the same task as Live Referee. Returning to a visit rechecks who controls it, switches through the existing cart safeguard and focuses the existing choice control. The shortcut submits no gameplay command.

[Lifecycle undo](referee-boundary-undo.js) reconstructs a same-Gym Start to Action transition using the server’s [Action order initializer](class-window-commands.js) before exact comparison. This permits the automatic order initialization while retaining checks on visits, prior Gyms and unrelated changes.

### Automatic Bulletin Board

[Bulletin automation](bulletin-automation.js) filters the catalog for drafts and rerolls. Confirmation captures existing Action IDs for Research Assistant and includes immediate income in confirmation undo. Each server write reconciles current Gym objectives using recorded visits, acquisitions, rentals, sacrifices and Rival Battle results. Ordinary saves return changed sessions and ledger deltas to the sender. Standalone games run the same evaluator locally. Corrections remove dependent automatic payments, leaving historical manual outcomes alone. Evaluation relies on the existing authority of the source records.

[Batch 2](bulletin-gameplay.js) checks the current Gym's transactions, settled Route results, facility sessions, recorded activations and battle lineups. It joins each winning result to locked Pokémon IDs and the Adaptive Loadout for that matchup. Purist checks the battle species against the shared build catalog. Server-side Sabotage receipts retain hit and owner evidence without sending private sets to the board. Raw Talent records existing uses at confirmation and settles in the End Shopping lifecycle patch.

[Bulletin settlement](bulletin-settlement.js) attaches command payouts to the source decision. Undo verifies the payment and resulting balance, removes the linked income and then runs the existing source checks. Ordinary battle-result edits still reconcile directly. No extra full-state fetch is needed.

[Battle replay import](battle-replay-ui.js) uses the shared [Showdown parser](battle-replay.js) to match singles teams, fill the result form and derive quest evidence. The [server validator](battle-replay-server.js) fetches only official replay links and reparses new evidence on state saves. The browser submits the filtered source transiently. Persisted reports contain matchup identifiers, a duplicate key, result stats, bounded event summaries and warnings. The review uses public quest conditions for both sides without fetching private quest selections. Death counts survive revival independently of final survival. Revealed Illusion identities apply back to the switch, while Transform preserves the original slot. A recorded opposing source earns indirect credit. Self-losses and unresolved sources receive no opposing KO. This is an implementation convention pending any specific league ruling. Duplicate checks catch repeat submissions across active records within a game. Pasted logs cannot prove authenticity. Battle clear undo may reuse a previously validated report. The board ignores mismatched summaries and settles through the same correction path as other results.

[Bulletin predictions](bulletin-predictions.js) share phase checks and evaluation across the browser and server. The [Quests dialog](bulletin-prediction-ui.js) submits Trainer choices through the existing versioned Bulletin command in linked rooms. Predictions lock before the result. Most Wanted stores marked record IDs on the server alongside Ranger reports. Public team and lead declarations enter the Activity Log. Replay reports retain the attacker, victim and turn for each credited KO. The first eligible new roll consumes a pending prediction, and source undo restores the original choice. The timed quiz uses the local Dex art and the server clock in linked rooms.

[Host reviews](bulletin-review.js) bind a Trainer's submission to one confirmed quest in the current Gym. The [review queue](bulletin-review-ui.js) uses the room owner's authority for decisions without taking over the Trainer's seat. A new submission gets a fresh ID so stale approvals cannot pay it. Standalone games trust the shared device. Approval and reversal use ordinary Bulletin settlement, including the free visit for a full board. Review details are shared game data.

### Linked Team Building

[Team readiness](team-readiness.js) handles revocable confirmations and host test commands on the player team endpoint. The server keeps draft fingerprints private, reconciles them before writes, and publishes ready Trainer IDs. Fingerprints include the trainer’s current Battle Perk and Badge Offering decisions. Both readiness and final submission apply the same slot cost adjustment without rewriting the editable draft. The last confirmation runs [ordinary team submission](player-team-commands.js) for each outstanding required Trainer on a working copy. One versioned save publishes the locks and Sabotage together. Legacy unfinished Team Lock rooms use the same checkpoint. Later authorized revision windows retain their original scope.

For Late Registration, [the format validator](format-team-commands.js) checks the required pool size and searches for a legal final party at individual confirmation and again at collective lock. A short or unplayable pool stays with its owner for correction. Gym Modifiers require the full pool and Victory Road retains its permitted range. Both respect Limit Testing capacity.

### Gym opening and Action entry

In a linked room the host's open Live Referee starts the weighted opening after setup and resumes incoming and Gym Start effects after decisions. [Opening commands](opening-flow-commands.js) chain authenticated steps within one versioned write. A reveal, decision, blocked check or pre-Gym turn stops progression. Each step keeps its normal history and checks. Manual commands remain available for corrections and fixtures. The header combines the current Gym's public opening projection with Modifier instances and public catalog descriptions. Private choices stay in their owner views.

[Gym entry](class-window-commands.js) initializes missing Action order from shared standings on the Start to Action transition. An existing saved order survives reload. Pre-Gym decisions use the separate opening ledger order.

### Linked resource writes

Server-issued Token consumption receipts retain their original fields during hydration, including Class payment provenance. Normalize their labels for history display only. In connected rooms [Referee lifecycle](referee-lifecycle.js) removes temporary Tokens with an explicit Series and Gym expiry through the reversible inventory patch when the Gym changes. [Inventory availability](token-inventory-runtime.js) also rejects stale copies. Local play keeps the Action location cleanup path.

The [final pre-Gym pass](opening-flow-commands.js) initializes Action order, settles inventory clocks, restores due Devolve overlays and opens the first due [Teleport return](referee-teleport.js) in one write. Closing a returned declaration resumes the queue before capturing resolution undo. Reversal restores the earlier prompt and waiting records, removes the newly opened activity from both copies and marks its return log undone. Commands use the same eligibility checks as a phase save and skip building the browser merge patch for ordinary returns.

The free-mode host can also advance Pre-Gym to Gym Start in the Referee. The [resource guard](resource-save-guard.js) reconstructs capped inventory grants, Sponsor income and ledger entries from the persisted room. A fresh advance must identify those exact rewards. The server requires a matching [undo boundary](referee-boundary-undo.js) before writing. It can include a newly materialized empty Action record with no spending. Reversing the boundary restores eligibility. The ordinary linked room continues to use [weighted opening](opening-flow-commands.js).

For an established account-linked room, [the general save guard](resource-save-guard.js) checks the restored projection against saved player resources, roster fields, money history, Series trackers and Action visits before any transition preflight. It accepts empty browser defaults, derived roster lists, the shared placement order and the exact natural level increase at validated Shopping entry. The [writer audit](docs/ACTION_SHARED_STATE_WRITERS.md) records the tested boundary. Add resource mutations to their server commands and regression probes.

League Manager and the Player Sheet share the host-only preview/apply path in [Host Controls](host-controls.js). [Resource repairs](host-resource-repairs.js) retain server-side reversal data. Count repairs record the existing visit and Route IDs and set a new used count. The [Action runtime](provisional-declaration-runtime.js) counts subsequent spending normally and keeps prior visits, rewards and wheel history. Undo checks for dependent actions and later corrections. Max Resources and full reset retain their dedicated commands.

### Shared Effect Matrix

[Player guidance](PLAYER_USABILITY_PLAN.md) derives response availability and Pass emphasis from the same list of enabled response controls. Register a new response in that list and preserve the normal declaration path. Consequence summaries are explanatory only. Agenda reads remaining Actions and round position from the existing visit ledger and shared turn calculation. The [turn alerts](assets/turn-alerts.js) consume owner attention locally. Keep approval, target details, sounds and notification preferences out of the shared save and browser tab title.

[Concurrent owner choices](EFFECT_MATRIX.md#em3031--concurrent-choices-and-required-rewards) use the same private options as the Live Referee. The browser can remember an ability key only within the same game, account, save identity, revision, Gym, step and controlled seat. The resolver stops grouping at a different owner, a host report or a dedicated interaction. Only ready or decision rows in the current private projection can launch a review. The existing forms still own all commands. A required reward marker changes presentation only. Keep it aligned with the source's advancement check.

[Track A training and rewards](EFFECT_MATRIX.md#em2729--blackbelt-youngster-and-rocket-grunt) reuse owner-only offers in the sheet, Agenda and Referee. Compact reads share training and MVP lookups within one owner's projection. Earned Gym End rewards can outlive a promotion. The original reward provider determines which follow-ups still exist. A review targets the original picker, while its confirmation owns payment, response priority and reversal. Public usage follows the ability's reset period. A skipped training closes that choice without recording a use.

[Ranger and Collector](EFFECT_MATRIX.md#em2526--ranger-and-collector) reuse private encounter and promotion offers in the full player view. Compact reads use the same offer providers. The owner's guidance references an existing Route action or operation and checks the opportunity and result against its owner. Only the original command can replace a roll. Natural Adaptation follows Seasonal’s Referee priority. [Ranger Base](ranger-visit.js) shares its visit checks with the preview and defers reservation and rental generation to the normal visit flow.

[Fisherman and Bug Catcher](EFFECT_MATRIX.md#em2324--fisherman-and-bug-catcher) reuse the Route workspace for a pending opportunity, an unresolved roll or an acquired result awaiting Web Harvest. The same review helper opens a rival Bug Net target from the acting Trainer’s own Route controls. [Server guidance](class-track-a-guidance.js) shares the Bug Net checks and Web Harvest purchase conditions with the commands. Other acquisition offers stay in Live Referee. Existing private offers supply Drag Under, School of Fish and Cold Storage decisions without copying candidates into the matrix.

[Track A guidance](class-track-a-guidance.js) checks acquisition tasks with the same `currentTask` as the Referee. Route reviews use [Premium Selection](premium-route-commands.js) eligibility to identify an exact unresolved result for the owner. The Sheet, Agenda and Referee may reopen that result during its resolving turn. They cannot create a roll, spend a charge or generate replacements. The purchase command revalidates the roll and checks the eligible pool and replay history. Public counters carry no result references or options.

[Team and Legacy choices](EFFECT_MATRIX.md#em1617--legacy-and-team-choices) use the same source checks for the current personal offer and command. Shared Technique reports prior use independently of editability. The default Gym End Agenda task allows optional abilities alongside the existing Referee link. Required decisions keep priority.

`renderManualClassPanel` retains open controls during unchanged Actions, Team Building and Shop refreshes. It compares account, game, save identity, version, Trainer, Gym, access and form markup. Actions remounts the existing panel when rebuilding the destination board and restores focus only if the original control survived.

[Seasonal and Stance Swap](EFFECT_MATRIX.md#em1415--seasonal-and-stance-swap) reuse destination review. Seasonal checks the first eligible counterpart for status without generating Egg Moves. Count native declarations and accepted services from decision history, excluding copies by the original offer ID. A returned Seasonal awaiting a move uses the private Referee picker even when automatic advancement selects the result screen. Stance usage and command eligibility share `swapUsed`. Triggered choices stay on their own Referee path.

[Destination forms](EFFECT_MATRIX.md#em1213--workshop-and-personal-fusion-lab) share the same owner review checks as Referee pickers. The sheet, Agenda and Referee route to the current phase's existing form, check its Trainer and focus the heading. Only native form submission declares the ability. An unchanged Shop render keeps an open form and its selections local to the current account, game, Trainer and revision. Changed offers or access rebuild the panel.

[Manual picker navigation](EFFECT_MATRIX.md#em1011--battle-results-and-wicked-blow) in the sheet supports three cases. Click a launcher that only opens a picker, call a destination's existing open function with the exact Trainer, or focus the existing inline control. Never click a confirmation on behalf of the Trainer. Count paid declarations independently of eligibility, protection or remaining resources. A source with several recipes needs a separate usage read for the specific recipe.

[Manual Class abilities](EFFECT_MATRIX.md#em89--manual-class-abilities) use [declaration usage](class-manual-usage.js) for public counters and the source's existing private offer for owner availability. The sheet and Agenda open a specific Live Referee picker. Only the original confirmation submits. Keep the picker revision in the [private cache](battle-report-ui.js) separate from the live status revision. When they differ, review refreshes the authorized picker fields on demand. A change of account, room, seat, save or game version invalidates that read.

[Live Referee and personal Agenda](EFFECT_MATRIX.md#em67--live-referee-and-personal-agenda) share the main task and read optional shortcuts through [the Abilities module](ui/player-sheet.js). Private guidance follows the controlled Referee seat and currently delivered game version. The source prompt still owns priority. A reminder opens an existing picker and never submits, changes readiness, or creates another interaction. Keep guidance out of saves and undo history.

[Dirty Tricks declaration targeting](DECLARATION_TARGETS.md) provides the shared Token shapes, Class candidate matching and Infamy quote. Track C can use it independently of the Abilities UI. Source rules keep control of costs, timing and resolution.

[Player → Abilities](EFFECT_MATRIX.md#em5--player-sheet-pilot) reads the private gameplay cache and existing inventory groups. Filters are browser-local. Confirmation stays with Appraise Collection, the Live Referee or the Route encounter command. Both Quick Ball entry points use the same [exact copy checks](route-encounter-eligibility.js) as the server.

[EM4 viewer delivery](EFFECT_MATRIX.md#em4--viewer-delivery-for-the-pilots) derives public usage separately from owner guidance. [The projection](effect-delivery.js) reaches the ephemeral private gameplay cache through existing loads and state updates. Quick Ball previews defer rival eligibility to command validation. Shared Presence offers and answers use the existing filtered snapshot and restoration boundary.

[Server availability](effect-availability.js) reads the controlled Trainer's native Class and encounter state at the current game version. [EM3](EFFECT_MATRIX.md#em3--server-availability-pilot) describes the four private pilot rows. Never serialize the internal result to the room or use it as permission to execute.

[EM1 inventory and EM2 definitions](EFFECT_MATRIX.md) index existing catalogs, source-specific handlers, protection boundaries and evidence for developer review. The [coverage report](EFFECT_MATRIX_AUDIT.md) tracks missing links. Runtime ownership, private projections, authorization and resolution stay with their existing providers.

### Action rounds and player guidance

Agenda and Live Referee share the assigned decision owner and ordered Class prompt providers. Reading a prompt leaves form drafts alone. [Private gameplay delivery](private-gameplay-delivery.js) derives only the controlled Trainer's Victory Road task from current qualification, entitlement and completion records. The reward UI keeps its own authorized detail request. During connected Pregym and Actions, Battle renders a copy of a saved schedule or an uncommitted standings preview. Random first-Gym seeding waits for actual schedule creation. Browsing must never queue a schedule save that obstructs incoming room events.

Pass ahead stores one private intent in the focused tab while another Trainer has priority. The Live Referee header and collapsed interaction alert share this intent. Each intervening server revision must match an earlier pass in order on the same prompt. Any other change clears the intent. At priority, the existing Pass command rechecks the intent after pending writes settle. No queue is stored on the server.

[Auto-pass](assets/referee-auto-pass.js) is local to the active tab. Referee renders and command completion refresh one timer keyed by game, account, owned seat, save epoch, event, prompt and version. Only known optional server response windows qualify. No inventory scan selects a delay. The existing Pass transport checks cancellation again after pending writes settle and before receipt creation. A pending receipt requires manual retry. The server receives an ordinary Pass. An observed pass returning to priority during the same opt-in session restores Ask for correction.

[Turn selection](provisional-declaration-runtime.js) uses the fewest consumed turns among eligible trainers, breaking ties in existing placement order. Both the client and server use the same selector. A committed operation holds the seat. Undo and reload derive the next round from surviving visit records. [Agenda](app.js) derives guidance from the shared Referee prompt, account control, phase, Action ledger and projected team locks. It never grants access, resolves a decision or advances timing. See the [usability checklist](PLAYER_USABILITY_PLAN.md).

### Momentum Wheel rerolls

[Drag Under](class-drag-under-command.js) opens the [shared roll window](post-roll-window.js) on an unclaimed spin. The [adapter](post-roll-momentum.js) binds the earning Trainer, payment, result, spin and revision. The private picker exposes the Trainer label, spin reference and revision. The [wheel](momentum-wheel.js) owns eligibility, draw mapping and settlement. An existing response chain blocks claims and new commands while its own resolution can still validate the original entitlement. A pending defensive choice already commits a claim.

[Referee correction](referee-route-reroll.js) checks and restores the exact spin and window. The retained draw stays keyed to the original roll and revision. Correct a dependent claim before reversing the reroll. A negation keeps the release cost and leaves the original spin with its owner.

### Rocket Grunt

[Stick-Up](class-stick-up.js) records the active Class instance and exact earlier visits at the existing server Action grant hook. Preview and bonus encounters create no independent offers. The private view and the authenticated command recompute eligible inventory through the Repo Office protection filters. The trigger and expiry assumptions are recorded in [Track A](CLASS_TRACK_A.md). No offer is inferred from older history.

The declaration owns the activation cost and Payday receipt. Referee priority runs before the shared Trainer-level Guardian Angel and Presence checks. Successful resolution moves the original inventory record. Teleport rechecks its identity and protection before reopening. Correct resolution and responses before reversing the declaration and then the qualifying visits.

[Gym payment](gym-payment-commands.js) gives the primary Rocket Grunt winner a normal Steal Token with the same exact Class lease as the acquisition pair. Its gym-winner source links it to payment correction. The existing inventory check blocks correction after reward use. The Referee owns activation, protection and transfer undo.

[Gym Opening](opening-flow-commands.js) records Modifier Load when setup closes, before pre-Gym passes. Existing rooms can recover it from saved generation evidence. Offline phase snapshots use the [same calculation](modifier-action-rules.js). Server commands accept only the protected opening view. Adaptable uses the private Battle Perk decision for a single roster ID. Team rules derive its Gym Levels without writing permanent development.

Rules Lawyer binds one private [Battle Perk choice](perk-battle-choices.js) to both a roster ID and the selected Modifier instance. [Party validation](team-build-validation.js) filters the affected Pokémon’s clauses without changing the Gym’s Modifier list. The [form](team-form-rules.js), [equipment](team-permission-rules.js) and [format](team-access-context.js) checks preserve independent restrictions. The shared eligibility list excludes collective requirements. Move and Ability checks use the original roster record even when previewing a different battle form. The Restricted List exemption filters only the matching instance restriction for team validation and export. Its stored status remains available to other mechanics and undo.

Field Specialist uses the private [Battle Perk choice](perk-battle-choices.js) for the trainer and Gym. [Team permissions](team-permission-rules.js) maps the selected field through the Weather and Terrain License tables. The [team rules](team-rule-context.js) provide temporary Ability access on the exact Pokémon. This keeps independent license holders available and leaves permanent development untouched.

[Showboat](perk-showboat.js) stores configured and effective snapshots for each disclosed set on the selected roster ID’s Battle Perk receipt. The private configured fields constrain voluntary draft saves. The effective fields at activation supply the public reveal. Forced effects and authorized revisions use the existing Team Building resolvers. The shared battle Level calculation reads the Gym’s receipt, so moving a teammate into the same slot cannot transfer the bonus.

The editor and [server lock](server-team-rules.js) both call [slotChosen](perk-battle-choices.js) before they pack a draft. With Ace Slot or Sixth Man active, they preserve the original array positions, including empty slots. The server derives each slot index from its position and computes the Badge cost and battle Levels there.

[Team loadouts](team-loadouts.js) checks source eligibility, roster identity, form, Badge assignment and Gym for Flex Slot and Ranger Adaptive Loadout. Showboat records the alternate draft link privately. Team Ready includes the linked member in its confirmation and [Team Lock](ranger-adaptive-commands.js) validates every selectable combination. Flex Slot preserves numbered slots. Two different recipients use one atomic battle choice with separate indices. A single recipient retains the existing one-index save format. A legal revision uses the frozen alternate instead of rereading a mutable draft.

[Lucky Break](perk-lucky-break.js) compares one result at a time. The [Route commands](route-lucky-break.js) keep the use on the generating result or on the original opportunity for a pair revealed before a result exists. [Private delivery](route-private-runtime.js) gives only the owner the comparison. Authoritative replay stores the additional draw separately from the original pair, keyed independently of the selected slot. Comparing options cannot grant a catch. A rolled hazard settles immediately through [Infestation](infestation-route.js). Rerolls that advance a revision use the ordinary Route inverse. In-place comparisons restore the prior choice and usage together.

[Find a Passage](class-sailor-passage.js) records the type and Gym ceiling. [Bug Net](bug-route-commands.js) saves the preceding tier as `ceilingId`. Both Lucky Break and [Second Chance](class-second-chance.js) reuse the Class draw and nonresident revision builder. The accepted Transaction retains the additional draw and optional challenger for replay. The Migration inverse includes permanent resident discoveries from all three rolls. [Premium Selection](premium-route-commands.js) saves the comparison and Gym use inside the paid offer, covered by its existing privacy and undo checks. Its private replay key identifies the whole original offer so switching slots after correction retains the same challenger.

[Fly](class-birdkeeper-fly.js) keeps its challenger on the private reveal replay. [Double Grave](class-double-grave-wheel.js) holds collection while comparing one retained result and keys its replay to the spin revision. Both record the shared Gym spend and restore it with the source decision. [Dragon Calling](route-roll-commands.js) rejects outside manipulation before ordinary Route reroll handling.

[Parlay](class-gambler-rewards.js) retains the original offer on the private payment and projects the retained option for the owner. Reverse the claim and comparison before reversing payout. [Family Business](class-family-business-command.js) compares a temporary slot before set submission. The rematch record owns the temporary identity and restored set order. Both reuse the saved challenger across slot changes and whole-source correction.

[Trade Fighting Draw](trade-fighting-draw.js) queues exact acquisition identities after both sides transfer. The current transaction decision stores the private offer. The shared Live Referee event contains only the acting trainer and step references. Generate each next bonus against the retained roster, replay its saved random position after correction and award through the normal typed acquisition helper. The decision that grants a bonus owns its acquisition history, trigger credit and payments. Finish mandatory draws before the existing Trade School prompt. Reverse the decisions in order before undoing acceptance.

[Class bonus rolls](class-bonus-roll.js) share the typed species pools, saved random positions and Lucky Break spend across trades and [acquisition choices](class-bonus-choice.js). Store later trigger identities without sampling later offers. For dual triggers, enqueue Fighting Draw before an accepted Flock Bonus. Store the current offer on the owning undo decision. Only the recipient gets its names in the private view or a timing update. The shared event binds the active step. Each correction restores the previous prompt and reverses only the corresponding grant or spend. Group Route and visit decisions through the original acquisition. Rebrand restores its own checkpoint, including the event. An unchanged prompt can be saved in Victory Road while reward advancement remains blocked.

[Shard choices](perk-lucky-shards.js) store one batch per eligible trainer on the Route decision or Gym payment. A Live Referee event identifies the current owner and step. Only the owner receives the colors and comparison. Inventory receives each exact copy on confirmation. Reverse later choices before the parent. Replaying a comparison keeps the same additional color even if the selected position changes.

[Pokémon bonus choices](class-bonus-choice.js) can also belong to a private Victory Road grant, Event award or Mystery Adoption record. Resolve each bonus against the roster after the previous pick. A Fusion uses the combined Safari pool and Keep One in the Air uses the stronger exchanged tier. Only an acquired Pokémon can cause a follow-up Fighting Draw. Discovery and Event correction validate the original prompt before removing it. Event and Modifier projections omit private bonus data. Resolve each tied Contest winner’s prize and any Fighting Draw in order. The shared Final Cut endangered pool remains outside the comparison.

The same allowance check reads current-Gym Route uses, Class comparisons and Victory Road use records. [Class wheels](perk-career-counselor.js) store the private results in server replay data. The recipient resolves a comparison before the controller can lock or reroll. [Road Scholar](perk-road-scholar.js) saves the comparison on the private Gate offer. Its public use record contains only trainer, roll, series and Gym. [Spin commands](victory-road-roll-commands.js) reopen an untouched selection before undoing the comparison and then the spend. A correction preserves the random draw even when the trainer changes slots.

[Victory Road comparisons](victory-road-lucky-batch.js) use the existing Token draft, Candy and single-Pokémon draw and validation functions. The saved roll identifies the comparison and the response revision. Private replay holds both candidates and reuses random samples if a correction changes Pokémon slots. The [post-roll adapter](post-roll-victory-road.js) blocks competing actions during comparison. Keeping a replacement advances the existing revision. Acceptance, grants and grant reversal remain with the ordinary reward commands. Host correction can reverse an untouched choice and then restore the use.

[Gate and reward spin comparisons](victory-road-lucky-spin.js) preview the existing replacement resolver on a private ledger. Only a winning reroll changes the landing and advances its revision. Corrections restore the exact prior stage and reuse the saved sample. [Momentum](momentum-lucky-break.js) uses the same allowance with the earned spin identity and records two separate Activity Log decisions for comparison and selection. Reversing the spend restores the prior presence or absence of the usage list for Referee correction.

[Perk acquisition](perk-acquisition.js) pins Lucky Break eligibility when it generates an offer. The [shared decision](perk-lucky-break.js) rechecks the Gym, usable ownership and shared allowance at reveal. The offer holds the slot and spend marker even after claim or decline. [Perk commands](perk-commands.js) retain the two random samples and challenger in the private receipt across correction. Only the controlling seat receives the pending challenger. Keeping a result rechecks eligibility and can replace only the selected slot. The ordinary offer resolver handles Crystal Safety and the later claim separately. Offline rolls retain their samples locally.

[Battle Box comparison](legacy-lucky-break.js) accepts the source’s own eligible pool and one saved offer. The spare stays in server-only Legacy replay under the source draw key. [Random Retrieval](legacy-services.js) retains the spend on the visit, including after retrieval, and restores it using the existing service checkpoints. [Family Visit](class-family-visit.js) keeps the options private and records the shared use against its Route opportunity. The comparison reverses with the Route before its start can be undone. Neither source changes ownership during comparison. The final retrieval retains its ordinary protection and acquisition handling.

[Dark Sage](perk-dark-sage.js) snapshots eligible owners in opening order. The private opening ledger holds the active decision. Call and reroll receipts retain the locked calls and faces across correction. Dirty Trick uses the pending trigger before reveal. Only the controlling seat receives the comparison or inventory choices. The threatened seat receives its own prevention prompt. Each inverse restores the previous stage and only its associated payments, protection changes and inventory operations.

[Bulletin drafts](bulletin-draft.js) and [Graveyard Rites](graveyard-rite-choice.js) save Lucky Break use on the session. The private replay stores retain the replacement independently of the shared choice, keyed by source and offer. Session undo restores eligibility and the original positions. Only the current result can be compared. Bulletin’s ordinary reroll creates a new opportunity for the replacement alone. Graveyard uses the locked sacrifice value and Dark Moon status for the current Rite, then a separate weighted draw excluding every offered Curse for Curse Ritual.

[Open Forecast](class-open-forecast.js) fixes the selected slot and keeps pending alternatives in the private opening ledger. The public view exposes the retained pair after confirmation. Steal the Spotlight and host correction use that pair. [Gym Start Item choices](perk-lucky-find.js) keep the original and reroll on the existing private Class trigger. An eligible Dirty Trick must resolve first. [Dirty Trick](class-dirty-trick.js) pauses its response after priority closes, before testing the caller’s locked guess. The saved draw key retains both faces across correction. Each source uses the common once-per-Gym spend in [Lucky Break](perk-lucky-break.js).

[Team Building comparisons](perk-lucky-team.js) hold the existing post-roll window in `lucky` until the owner keeps one result. The draft or Format record retains the original until then. Each additional batch or Format retains its own eligibility at generation. [Personal Modifier rewards](perk-lucky-modifier.js) keep Token Drop and TM Giveaway offers private outside inventory, including after Roulette. Only the winning copy enters inventory. Undo collection, then comparison, before reversing the original grant. Both paths use the shared Gym allowance and retain the challenger for replay.

After Screech, the result owner’s comparison begins with the finalized result. [Class selection](perk-career-counselor.js) takes the selected Class directly. It does not regenerate a Career Counselor pair. Private Screech draws remain separate from Lucky Break replay. Correcting a Screech batch changes the original side of the comparison while retaining the saved reroll.

[Beast In A Dream](perk-runtime.js) derives its shared allowance from the trainer’s current Gym Route declarations. [Ball commands](route-ball-command.js) store either an exact inventory spend or a Perk declaration ID. [Acquisition](route-acquisition-command.js) records a paid recovery against that ID. The next Perk declaration references the recovery so [undo](route-undo.js) can reject reversing a payment that already funded a later use. The same declaration stays on the original opportunity across result revisions.

[Call Of The Goated](perk-goated.js) binds one canonical Active Roster record to one Perk assignment. The selected display name distinguishes forms that share a lookup key. Later checks use the roster record ID, including after evolution. The ordinary claim and the configuration command for an unconfigured assignment share one grant. Ownership, independent of suppression, gates voluntary movement and donor selection. The Referee and hostile reward resolvers provide the original actor and successful applications after protection. Removal updates the current roster and Perk in the source transaction before optional responses. The source owns correction, including exact pre-transfer ownership. Historical Battle records stay intact.

[Gym winner rewards](perk-winner.js) record first-place owners and exact brought roster IDs on the private payment receipt. The [payout boundary](post-payout-boundary.js) checks mandatory procedures before offering winner choices, then requires decisions and completed interactions before Victory Road. Each pass or declaration binds one result, Trainer and step. Shadow Realm uses the normal species resolvers. [Champion’s Tribute](perk-tribute.js) checks permanent access and recipient legality again before committing release and teaching. An active Call Of The Goated assignment identifies its exact donor with `linkedPokemonId`. Reverse the response, declaration and payout in dependency order.

[Master Class](class-ability-source.js) stores a single registry ID on the Perk assignment. Ability lookup prefers native access, then that grant, then an Actor Role. Class enumeration and native performance checks stay separate. Use the assignment identity for dependent grants such as Limit Break Training and the ordinary ability ledger for costs and limits.

[Birthright](perk-birthright.js) spends one assignment at declaration and rechecks both roster records at resolution. [Estate Office](temporary-action-estate.js) shares Inheritance preparation and commit. Rescue Shelter can pause the release before commit. After a successful commit, tax and recoverable release choices use the original event identity. Undo later recovery decisions before reversing the root and then the declaration.

[Imposter and Promotion](perk-class-change.js) store a private declaration per decision. [Gym opening](opening-flow-commands.js) freezes Imposter owners in player order. A pass or declaration closes that Gym’s offer. Promotion rechecks the selected Class and spends the exact assignment on confirmation. After responses, Imposter opens the [owner wheel](rebrand-acquisition.js) and Promotion uses [direct Class acquisition](class-promotion-reward.js). Referee undo reverses the result before the declaration can be reversed. Keep the Starter Research selection with the declaration for replay.

[Career Counselor](perk-career-counselor.js) keeps Class wheel pairs in the server’s post-roll replay records. A pending roll identifies the recipient’s decision. Only the selected result goes into the shared wheel. The [private Class view](class-owner-choice-view.js) checks the controlling seat for wheel and shuffle offers. [Simultaneous assignments](class-shuffle-assignment.js) reserve occupied Classes, the initial match and other offers. Gym Events retain the original plan and choices on the procedure. Victory Road holds its draft in the reward ledger until the last recipient chooses, then recomputes legal Chaos swaps and resumes the original confirmation.

[Temporary Class choices](temporary-career-counselor.js) use the same saved Modifier seeds for private preview and Action entry. The Modifier ledger binds the owner’s selection to the source and exact offered pair. Identity Crisis resolves after protections. Double Major reserves the resulting primaries and every secondary assignment before dealing alternatives. The trainer can reopen the most recent decision before entry. [Modifier Roulette](modifier-roulette-commands.js) keeps pending options on its existing spin decision and resumes the paid spin after selection. [Victory Road Identity Crisis](victory-road-identity-crisis.js) uses the private shuffle choice before scheduling its two-Gym replacement. All three paths keep their existing restoration and correction boundaries.

[Franchise Owner](perk-franchise-owner.js) links each payment to the original visit ID and the owner’s assignment. A facility start or Route exploration settles income once using the actual Action cost and the [cash income rules](cash-income.js). The opening decision retains the ledger rows. Undo checks them and the recipient’s balance before reversing the visit. Bonus encounters and purchases do not call the settlement helper. [Legacy Access](legacy-access-ui.js) opens as a separate workspace by cycling the Routes tile. It preserves the underlying destination, uses its own visit and Ticket commands and never settles Routes income.

[VIP Card](temporary-vending-rules.js) stores a single facility ID on the Perk assignment. Visit commands determine the upgrade from the final Action cost after free visits and Passes. The ordinary visit saves its existing City benefit flags and replay key. Independent City grants keep their own IDs and duration.

[Road Scholar](perk-road-scholar.js) binds the trainer’s Gate selection to the assignment and records that source before the Gate draw. The Victory Road ledger saves the private pair against the original pool. Only the controlling trainer receives option names. Selecting a result opens the existing slice response window. A host can reopen an untouched selection without drawing again. The Token cascade drops the choice and source from child spins.

Equipment Manager uses the primary Item in Slot 4 and a second validated Item on the same roster record. The [loadout generator](team-loadouts.js) combines each Item with the submitted sets and checks the resulting parties, including a separate Flex Slot choice. The Item index is private and independent of both set indices. Export, Matching Outfits and Bulletin Board use the same selected set. [Complete-set delivery](private-gameplay-delivery.js) exposes both names to authorized inspectors while withholding inventory IDs and battle choices.

[Grunt Muscle](team-rule-context.js) derives temporary Levels during Rival Battles and battle data reporting from exact locked Party membership, the selected battle form and the Trainer’s current tier cap. Server and browser supply the tier lookup to the shared rules. Restoring a revision or leaving battle changes the derived result without editing the saved set or permanent development.

### Collector appraisal

[Appraise Collection](class-appraisal.js) projects a private offer through the existing player view. The authenticated player-team command rechecks the Class instance, Gym, current owner, unique roster record and matching Action Phase acquisition before committing income and the optional follow-up together. A live undo decision tracks the Gym allowance and blocks correction of its qualifying acquisition. A retry returns the existing receipt.

Only the server may link a fresh appraisal decision to a [zero-cost Game Corner visit](game-corner-visit.js). Rival choices publish a Class declaration through the [Referee](perk-referee-declaration.js) with the chosen effect’s targeting and response rules. Appraisal Curses use exact roster scope throughout interception and status creation. They consume no inventory Token. Reverse child visit decisions or Referee resolution and responses before reversing the appraisal, its income and any Payday charge.

### Optional Class promotions

[Complete the Collection](class-collector-promotion.js) derives its private offer from historical natural types and validates the active assignment again on submission. Its undo decision retains the first acquisition sources establishing all 18 types. Later acquisitions cannot replace that evidence during correction. [Class promotion rewards](class-promotion-reward.js) share the existing Victory Road promotion transaction, deferred acquisition sessions and owner prompts between Collector and Youngster. Undo any completed acquisition choices before the promotion, then reverse the qualifying acquisition.

### Collector Wheel and Route continuations

[Collector Wheel](class-collector-wheel.js) records its exact recipient reward key after the Route acquisition enters history. The private replay key identifies the independent opportunity and chain depth. A hit creates a pending Route effect operation with its own opportunity and no Action spend. The original visit supplies the Activity Log group, while the independent source determines the next queued encounter. Undo reverses draws before removing the unchanged pending operation with its parent acquisition. Retained spins stay on the server. [Migration](victory-road-migration.js) and [Steel Spark](class-steel-spark.js) keep their original authorization and present the outstanding child through their existing owner views.

### Rival recipient accounting

[Fully Paralyzed](class-fully-paralyzed-command.js) stores the ordinary choices for all defeated Trainers and one optional extra copy in the private declaration. The shared response window exposes the modifier without publishing those choices. Settlement checks current ownership and applies confirmed Pokémon redirection before independent roster and inventory protection. Teleport retains the surviving copies. Infamy credit follows successful recipients. Undo of resolution restores the paid declaration, and undo of declaration restores the payment.

[Victory Road Dirty Tricks](victory-road-dirty-tricks.js) authorizes the controlling Trainer and checks the ordinary selection quota plus one. Each supported reward still validates its own targets. The hostile response commitment records the expanded selection, while the payment stays on the server decision. Resolution, redirection and protection run through [hostile rewards](victory-road-hostile-response.js). The host may withdraw the verified open declaration after dependent decisions have been reversed. That correction retains the spin, request receipt and history entry. Ordinary snapshots cannot authorize this correction.

[Scrap Metal](class-scrap-metal.js) and [Mass Liberation](class-mass-liberation.js) share the authoritative release path. The server keeps the exact recipients and any Dirty Tricks payment on the declaration. Spotlight changes control and selections while preserving paid costs. Quick Change starts a new single-target Scrap Metal declaration. Infamy uses the pre-release owners of actually released Pokémon, deduplicated per Trainer. Reverse settlement and responses before restoring declaration costs.

[Permafrost](class-stance.js) keeps both exact Class assignments on one private declaration. The Live Referee waits for an explicit stance choice. Only the confirmed activation opens responses. [Frost spending](class-frost.js) records both rivals and any live Cold Front credits in one reversible change. Undo checks Frost, Infamy and Payday together. Delayed resolution rechecks each assignment independently and reports only successful freezes for Rival credit.

[Stick-Up](class-stick-up.js) records the qualifying visits, exact inventory identities, prices and Infamy payment in one declaration decision. The Referee protects pending resources against legacy saves. Resolution checks each original owner and resource again, including after Teleport, and reports only successful transfers for Rival credit. Host undo restores transfers and defenses before reversing the declaration’s cash, Payday and Infamy payments.

The [Referee](referee-resolution-command.js) validates both exact Pokémon and their owners for Common Candy, Clear Smog, Steal and Wicked Blow. Steal records each successful transfer under one acquisition history decision. Wicked Blow binds both choices to the same completed Battle and retains separate rolls by source, Pokémon and owner. Only unprotected targets roll. The protection matrix stages defenses per recipient. Only applied Pokémon count for Infamy, Insurance Fraud and Blessing. A shared Candy declaration gives each affected Pokémon a distinct buff ID. Arena Trap checks one forced slot per rival through the existing team rules. Devolve keeps separate species statuses under one source and uses the existing private set repair flow.

[Rookie Interference](class-rookie-response.js) and [Hot Potato](class-hot-potato.js) replace one eligible selection and update its owner and species before protection. Payday checks the resulting recipients, including a change to the second Trainer alone.

[Actor responses](class-actor-response.js) derive the inherited target allowance from the original server declaration for Steal the Spotlight. Quick Change starts a separate declaration and validates the ordinary single-target input for Bitter Fragrance. Undo restores each activation’s own costs.

[Dragon’s Presence](class-dragons-presence.js) binds each selected Pokémon to its owner and exact public buff in the declaration decision. The shared Referee handles defenses for each surviving target. A confirmed redirect replaces only that slot and pauses for its new buff choice. The response ID links that choice to its own undo record. Both suppressions share the source event and have distinct status IDs.

[Bitter Fragrance](class-bitter-fragrance.js) uses the recorded Battle Berry holders for both the original picks and replacements. A paired declaration records one payment and two exact Pokémon. The Referee checks protections separately and Teleport rechecks each surviving target. [Resolution undo](referee-resolution-undo.js) restores the signed final pass for the matching paired activity so the host can reverse the response chain after Presence decisions.

Dirty Tricks eligibility follows the choices made at declaration. The server validates distinct roster anchors and species before charging Infamy. Restrict and Extra Ban accept a second catalog species without requiring a roster copy. The Referee evaluates both species under one source and records each rule change separately. Haze extends its own target list. Standard species Curses resolve each selected species under one declaration, with separate statuses and per-copy protection. One resolution undo reverses the combined result. Automatic global effects receive no extra target.

Embargo, Cold Wave and Infestation use the Referee’s multi-Trainer protection path for Dirty Tricks. Both selections share the response window and declaration receipt. The server previews each recipient separately and offers defenses only to threatened Trainers. Status identity includes the source and recipient, so one Trainer’s status cannot suppress creation of the other’s.

[Rebrand](rebrand-acquisition.js) shares the ordered Class acquisition queue with Victory Road. Dirty Tricks supplies only recipients remaining after protection. Each wheel owns its roll and owner decisions. Locking a changed Class settles Rival credit. Reversing the source after the wheel decisions removes child activities and their authorization records.

[Infestation](infestation-runtime.js) keeps its existing single-target identity. Dirty Tricks creates separate source-and-recipient IDs. Encounter loss drives Insurance Fraud and Rival Infamy. Route start and reroll decisions record the changed Infamy counter with its Class instance. Undo restores hazards in place to preserve draw order and the original Referee decision’s dependency checks.

[Rival payments](class-rival-infamy.js) bind to the active Class assignment. The Referee keeps the cost on the server declaration receipt. Resolution undo preserves that payment and whole-use undo restores it after reversing settlement gains. Target counts belong to the individual effect contracts. A Graveyard protection pause retains its payment on the visit receipt and combines the original counter and final gains in one decision. Trash Talk stores Until Removed on the Silencing status independently of the Class.

[Later, Loser](class-later-loser.js) projects eligible release IDs only to the controlling Trainer while an opportunity is pending. It reuses the known-resident Master Ball operation and Rescue Shelter continuation. The selection and original Route visit share an opportunity ID, so attach payment and release reversal to the exact selection decision. The server tracks Gym use independently of Class reassignment.

[Bully](class-bully.js) stores the opponent on the current Rival assignment keyed by Gym. Gym Start requires an owner choice before Tax Collector and advancement. Activity Log undo can reopen the choice during Gym Start once later decisions are undone. Shared protection checks compare the acting Trainer with the chosen opponent for each recipient. The mark stops applying at End of Gym and the next Gym's selection replaces it. Gym payment checks confirmed results after applying losses and includes the reward in the same reversal patch.

Purge Curse awards on release before loss deductions. Gym payment folds both into one correction per assignment. Delayed Victory Road restrictions use the original roll owner as source and recipients at return. Bad Reputation stores the Infamy count at Team Lock on the protected team record. Shared Pokémon rules derive the battle-only Level bonus for current locked members. Set repair and final Party selection preserve the snapshot.

[Infamy](class-rival-infamy.js) belongs to the exact primary or secondary Class assignment. Referee settlement reuses committed recipient evidence from Compensation Payout and Insurance Fraud independently of whether either pays. Direct sources pass final affected owners to the same gain function after protections. Retain its patch for narrow undo or include the Class record in the source inverse. Gym payment uses the confirmed placement loss count and stores a separate reversal patch. The Class panel reads the current assignment so payout and correction update the counter immediately.

### Prop Juggle and locked equipment

[class-prop-juggle.js](class-prop-juggle.js) exposes occupied slot numbers by rival during Sabotage. Private server decisions bind the exact Pokémon and retain both equipment configurations. The exchange changes locked sets only. Team Preview validates current equipment and skips inventory lookup only for the matching borrowed configuration. Gym payment restores exchanges in reverse order and records the pre-return equipment for payment correction. Street Performance reads actual recipients from the resolution.

### Roster acquisitions

Successful roster commands record the exact incoming Pokémon and recipient through [acquisition history](acquisition-history.js). The source decision owns its history rows and Field Work payments. Undo removes those changes along with the original acquisition. A later dependent acquisition or Web Harvest purchase must be undone first. Acquisition history can refresh even when a reward has already been claimed. Automatic loan returns and Series continuity do not publish new acquisitions. Team Building reads donor history through the shared team-access provider. The private Class view derives Trail Counter totals, obtained types and Action Phase appraisal candidates from the same history.

A source with an inline Flock Bonus choice resolves it with the acquisition. For other sources, the owner’s Live Referee reads eligible exact Pokémon from the same history. Taking or passing creates a reversible decision tied to its source and recipient. A deferred transfer records the acquisition when ownership changes. Undoing the choice reopens it, and undoing the source withdraws it. [Acquisition reward choices](acquisition-reward-choices.js)

The [Type Package catalog](class-type-package.js) supplies all 18 primary and secondary type pairs to Route Type Vision and team permissions. Both consumers resolve active Class sources on demand. Team Lock records the effective Tera type and the source of a borrowed type crystal. The package grants access without writing a permanent inventory item. [Action Phase training](type-package-training.js) resolves both material releases, the payment and one permanent grant together. Each completed decision identifies the Class acquisition and chosen source. Rescue Shelter can intercept either material before payment. The trainer’s private Action Phase form and server validation derive choices from the same roster and Class record.

Ordinary Token timing and the default Class/Perk declaration path use `ordinaryRootContext` in [the declaration runtime](provisional-declaration-runtime.js). The authoritative Shop transition finishes Victory Road before exposing the shopping step. That step reopens the window with the outgoing Gym identity and retained Battle locks. Source-specific triggers and timed declarations use their own validated windows.

Permanent development Perks use the existing Perk command, Referee priority, Injection legality and Tax Collector resolvers. A private declaration binds the trainer, assignment, recipient and trait. Confirmation spends the use. Resolution writes an independent permanent grant on the final recipient and captures any resulting tax in the same Referee undo decision. Coaching counts original declarations in the Gym, including negated uses. A Teleport return reuses its original receipt. [Development command](perk-development.js) · [Shared timing and availability](perk-development-rules.js)

Earned Perk offers use `class-research-mentor.schedule` to read current Class access, Saga Points and the last awarded threshold. Gym payout, the ordinary save preflight, offline awards and countdowns share that calculation. The acquisition transaction advances the threshold only when it delivers a complete offer. The connected payout receipt retains its existing correction boundary for revealed random choices.

Cold Storage uses `class-cold-storage.attach` only inside successful authoritative release transactions. Graveyard sacrifices, roster cash releases, Quick Ball costs and Spider Web end releases retain private per-release awards and source-owned dependency/inverse handling. `/player-teams` resolves the controlled owner's exact Token choice after earlier Shelter/recovery/Presence choices; Activity Log correction restores its previous protection, required choice and prior Referee focus. Grouped Graveyard undo includes these decisions. The post-payout boundary permits saving an unchanged Cold Storage choice within the same window, while entry/reward commands and phase advancement still require completion. `class-cold-storage-protection.js` shares inventory identity and independent next-Gym expiry between server removals and browser pickers; normal use remains legal. Inventory Purge evaluates protection before cleanup expiry. Snapshot guards preserve both Token protection and pending owner choices. Other producers must explicitly integrate this boundary and their original undo; generic saves are not release triggers. [Current acceptance and limits](CLASS_TRACK_A.md#ca11b--quick-ball-and-spider-web-release-rewards-december-12).

School Of Fish captures earning at normal Team Lock or a delayed Format's final-party boundary using `class-school-of-fish`. Its private per-Gym receipt owns automatic canonical Tokens and a required owner Level choice. The choice reuses permanent Level development, updates current private locked/adaptive sets and drafts, and has a separate Activity Log inverse; correcting the choice never refunds/reissues the automatic Tokens or unlocks the team. Existing required-choice events block further effects/Preview while allowing the other Trainers to submit their own locks. Source-specific rewards must not be recaptured on unrelated revisions or later Class gains.

`class-school-of-fish-privacy` filters current-Gym Level buffs from nonowners until `gameplay-visibility.publicSlots` reveals the affected exact identity. `private-draft-snapshots` rehydrates those omitted buffs on ordinary saves before authority checks. No selected recipient IDs or private teams enter public School Of Fish log entries. Remote loading recalculates current draft Levels against the accepted state before capturing the save baseline, avoiding false locked-draft edits from normalization against the previously open roster.

Tax Collector stores designations and up to two qualifying effects per designation under the current Gym key. Each producer supplies the actual recipient Pokémon ID and a shared effect identity for all permanent buffs from one use. The resolver matches the recipient’s owner to an active designation at application. Rare Candy uses the final recipient of the resolved response chain and keeps the original Token user on the Level record. Public payment records identify the effect, keeping private recipient choices out of the ledger. Individual development records retain their own IDs, duration and undo behavior. [Resolver](perk-tax-collector.js)

Musical Chairs shares the hostile reward Fighting Draw follow-up. Read the committed `patch.chairs.allocation`, after protections and the optional swap, and compare actual old/new owners. The saved source inverse owns its bonuses and payments; the existing Class dependency guard and private replay remain in use. Do not award from the pre-swap plan.

Swap Meet attaches Fighting Draw in `temporary-action-commands` after a successful exchange and visit costs/Insurance Fraud. Stable grant ID + visit ordinal + transferred Pokémon ID identifies each replay; new request/visit UUIDs must not reroll it. The existing whole-visit snapshot restores resources, grant usage, roster history and protections; exact bonus/private-team guards run before correction. Both closure outcomes and bonus replay remain outside rollback. Prevented transfers grant no bonus. The low-level swap/factory stays reusable without introducing implicit acquisition callbacks.

`class-acquisition-fighting-draw.js` composes reviewed Partner/Best Friend/Elite Recruit follow-ups inside `rebrand-acquisition.execute`, after the existing authoritative choice. Stable session/task/acquisition identity keys private replay; the saved Class decision owns exact parent/child IDs and payments. The original full inverse restores resources after checking actual private team dependencies; it does not roll back the private random cache. Parent display defaults and global roster history are completed before checkpointing. Empty Elite Recruit pools retain the existing shortfall result; Unban is not an acquisition. This adapter does not run inside the common Pokémon factory or imply that every Class grant is wired.

Gym Event Roster Roulette and Final Cut attach Fighting Draw after protections, allocation and unclaimed releases settle. Only actual changed owners qualify. Stage all recipients before publishing private replay; the Event's original reversible diff owns bonuses, history and acquisition payments. Restart/last-pick correction checks real private team dependencies before restoring the allocation; random replay survives correction. Vulture remains a subsequent source with its existing dependency order. The pending-opening snapshot guard reuses the existing empty-revision-list comparator: rendering Live Referee is not phase advancement; actual phase changes and nonempty revision edits remain blocked.

Class decision comparison excludes navigation only and reuses `referee-resolution-undo.comparablePhaseState` for optional empty revision arrays. Real phase, roster, resource and revision changes still block correction; undo preserves current navigation. While a Class wheel is pending, Activity Log undo refreshes the compact undo view instead of attempting a forbidden snapshot write. Acknowledged Class choices install the server state with the existing game/account identity checks; presentation changes must not strand a committed choice behind a background-save conflict.

Roster Roulette's Roster and Chaos Gate adapters pass the committed allocation into the existing hostile reward Fighting Draw boundary. Compare each exact Pokémon's original and final owner; remaining with the same owner is not acquisition. All allocation/protection choices complete before bonuses, including contribution-sized extras. Bonus failure aborts the whole staged allocation. The existing Referee inverse owns bonuses/payments and restores the source while keeping the saved groups, chosen group and private bonus replay; explicit source resumption may therefore complete without another group prompt. The separate Gym Event wrapper uses the source correction boundary described above.

Hostile Takeover and Waiver Claim reuse the existing hostile reward Fighting Draw boundary. It consumes actual transferred IDs from Takeover's result or the single claimed ID from Waiver's completed owner allocation; it never infers acquisitions from intended targets or released IDs. All parent changes/protections settle first. Bonuses use the saved reward kind/roll/Pokémon identity for private replay and attach to the original Referee inverse. Waiver opens Vulture only afterward for unclaimed releases; Vulture's own claim and bonus must be corrected before reversing Waiver. An exhausted later bonus aborts the staged transaction without committing earlier transfers or random results.

Momentum Next-Tier composes its parent acquisition and Fighting Draw inside the existing wheel transaction. `momentum-acquisition-undo.js` stores the established compact resource difference and saved spin, checks parent/child development and actual team references, and reopens only the owner choice before leaving Victory Road. The entitlement, random wheel result, command receipts and private bonus replay survive correction. The existing payment guard receives the trusted decision and permits only the exact claim's undo metadata change. Ordinary snapshots cannot rewrite reward history. Vulture retains its existing state-difference inverse; both sources append uniquely identified bonus roster history before checkpointing and include the bonus in their public summary. Do not infer new correction support for other Momentum outcomes.

Steal and Forced Trade attach Fighting Draw only after their existing authoritative ownership/protection resolution. Steal's stable replay key uses source Token/Perk, recipient, target and surviving transfer occurrence; Forced Trade uses the saved roll and exact target after both transfers settle. Their private Referee decision owns `fightingDraws`; shared `referee-resolution-undo.reason` checks child development and real selected/locked references before the existing state inverse restores all resources. The private replay map is deliberately outside that inverse. Append canonical child roster history before checkpointing so browser hydration does not introduce new history after resolution. Protection preview, negation and delayed scheduling must never call the award.

Victory Road choice presentation decorates existing exact-value inputs rather than translating source commands. `victory-road-ui.js` retains the last rendered authoritative version within each page generation: older reads are ignored and equal-version reads update presentation without replacing local choices. New versions rebuild from the server. The receipt/next-step adapter remains separate from authority, responses and undo; no gameplay state or history is copied for UI filtering.

Mystery Adoption and Rival Contest compose Fighting Draw inside their existing grant transaction. Each recipient's private source patch owns the bonus plus its payments; correction checks both original and bonus records, actual selected/locked references and the combined payment chain. Contest reopens its own injection before checking an awarded recipient. Multi-seat grants/restarts stay staged; Modifier Roulette publishes the staged private replay cache only with its adoption commit. `pokemon-acquisition-record.complete` supplies normal display defaults for these new canonical parents before exact checkpointing, without changing their eligibility. Do not copy delivered state over private Class assignments or replay caches.

Track B's `class-flame-act.js` attaches an exactly-once Token grant to ordinary `player-team-commands.js` Team Lock and Open Roster's delayed `format-team-commands.js` lock using private lock receipts. Existing lock is irreversible; there is no separate award undo. Any future lock correction must include exact Token identities and spent/transferred dependencies. The Token's later activation retains ordinary protection and whole-use undo; delayed grants do not reopen Sabotage. Live Wire is a derived grant in shared `team-access-context.js`, not permanent roster development. See Track B CB03 for delayed-lock acceptance.

Vulture opens a Live Referee choice from the release resolver’s committed Pokémon IDs. Waiver Claim transfers its owner's pick first and passes the remaining released IDs to Vulture. The server validates the source, former trainer, current released state, Perk availability and funds before transferring the record. A claim or pass has its own undo decision. Referee releases include the open choice in their existing inverse. Final Cut and All In retain the choice ID so correcting the source can withdraw an unanswered offer.

The server routes full rolls through victory-road-ledger.startTurn after authentication. It checks the saved request and version, prepares entitlements, then checks the turn before drawing. The lower-level draw remains available to isolated simulations. The order in [Victory Road entitlements](victory-road-entitlements.js) derives from current standings and incomplete rolls, with no separate mutable cursor. The public stage and private agenda reuse this order.

Victory Road presentation is separated from resolution. `victory-road-stage.js` builds an allowlisted public wheel/progress projection; membership is required at its read-only endpoint. `victory-road-presentation.js` owns animation, spectator selection and the dedicated page composition around unchanged `victory-road-ui.js` reward handlers. Animation never generates or accepts an outcome. Source-owned Gate/reward pool metadata and revision identities drive landing/replay; private reward candidates never enter the public projection. The active page polls only this compact projection, stops off-page, and reuses the existing private reward read when a pending response changes. See [UI acceptance](VICTORY_ROAD_UI_STATUS.md).

Recoverable release sources call `perk-backup-save.plan` after their protections have resolved and before committing roster changes. Revenge and Final Cut persist the pending choice on their existing Referee activity or Gym Event. On confirmation each source commits its own release consequences and the exact Legacy History record in one transaction. A `backupSave` operation records the owner, Gym and source for retry and undo.

Blackbelt training uses `class-blackbelt-training.js` behind the existing player-team command route and private gameplay delivery. Exact captured Battle participants and Class instances drive choices. Each decision retains only its selected Pokémon, source restriction and usage checkpoint; authoritative Activity Log undo checks later development, payment and Battle-history dependencies. `team-rule-context.grantIsActive` keeps Limit Break source-bound while Priority Training remains permanent. Owned, temporary and current rental participants use the existing `battleRoster` and `perk-party-levels.apply` store adapters; rental training restrictions are visible to team validation without inserting rentals into the owned roster. Reuse `unshakenProtects` in `token-control-effects.js` for opposing buff changes; shared interception applies before Substitute/Presence, and Snatch validates the pending beneficiary before consumption. Mixed resets explicitly preserve buffs while retaining penalty cleansing. A new producer still needs effect-specific verification; the shared helper is not full Unshaken certification.

Fighting Draw uses `class-fighting-draw.js` inside the introducing acquisition transaction, after the original Pokémon enters the roster. It reuses Class-source eligibility, natural-tier rules, canonical award records, active-duplicate filtering and acquisition payments. Its returned child patch belongs to that source's existing inverse; do not attach it to a money-only notification or a client roster save. Each child's payment identity is distinct, while the parent's undo reverses the combined payment chain once. Server-only `fightingDrawReplay` retains the chosen species across source undo, keyed by stable source/encounter revision; it is excluded from delivery and updated without mutating the prior game's replay map. Current adapters cover new Route acquisitions, Honey, successful Quick Ball, single-Pokémon Victory Road/Discovery claims, Swarm, Type Radar, Legendary Hunt and ordinary accepted trades. Hunt owns its child in the existing changed-record/payment checkpoint. Trades finish both sides before drawing; their inverse removes child records while the original checkpoint restores balances and ledger once. Trade replay identity uses source/recipient/record and completed-transfer occurrence, preserving a recreated offer without conflating later legitimate transfers. The Discovery choice adapter accepts an acquisition callback so each child and payment precedes the next selected acquisition and reverses in the existing source order. Further producers require explicit source-owned integration. The child never recursively dispatches another Fighting Draw.

Encounter Token undo composes existing acquisition-payment and Payday inverses in chronological reverse order. Immediate acquisition pays its rewards before the surcharge; a Presence-delayed Quick Ball pays rewards after it. The source checks a compact payment view, preserves all resource dependencies, then commits only payment fields without replacing undo-store references. Existing payment tombstones prevent the outer undo wrapper from refunding again. `team-rule-context.selectionReferencesPokemon` distinguishes actual selected/draft/locked references from the Battle roster display cache; use it on these acquisition boundaries instead of scanning cached roster entries as commitments.

Tax Collector uses `classifyBeneficialEffect` in `token-control-effects.js` on the applied modifier. A command can supply the grant directly when its transaction ID groups several buffs, or identify saved development by its exact grant or source ID. The classifier reads the existing bench-retention rule for party Levels and the Class-retention field for attached training. Older grants can carry a permanent duration alongside either condition. Payment deduplication uses the effect application ID and recipient owner. Transfer eligibility, removal and expiry continue to use their own resolvers.

Elite Conditioning stores consecutive participation by canonical species on the exact primary or secondary Ace Trainer Class record. Gym payment records a reversible change to that field. Team rules derive total EV capacity from current ownership and active Class access. Keep source-derived benefits separate from Pokémon development in triggers, transfer, and removal. Historical Elite Conditioning grants supply a compatibility read until payment consolidates them by species. Older payment receipts retain their original inverse.

Presence coverage has two maintained inventories: `effect-protection-matrix.js` owns runtime reward/Token contracts; `presence-source-audit.js` classifies the remaining Event/Modifier/Perk catalog and implemented Class/Action/lifecycle boundaries. Its generated report is evidence metadata, not a second runtime dispatcher. New catalog entries fail coverage until assessed; catalog-only source dependencies cannot claim `connected` or `verifiedComplete` through declaration alone.

Repo Office and Swap Meet reuse `guardian-direct-choice` with `temporary-action-presence` for direct owner decisions without opening an ordinary response window. The original actor/request remains in private temporary-Action receipts; final continuation revalidates authority, target, reservation and funds. Declining or preventing completes the original visit with its ordinary cost. Pending cancellation and completed whole-Action correction use existing snapshot/receipt/closure-roll contracts, including primary and secondary counters. Complete the destination reservation on the server so the affected client's read/render does not mutate the actor's reservation. Client read helpers preserve server-owned Class/direct/opening choice records; their generic activity routes are guarded.

Undo ignores only existing harmless normalization: the established empty battle revision arrays share `referee-resolution-undo.comparablePhaseState`, while opening Presence's legacy fingerprint strips only four known empty interaction metadata defaults. Nonempty revisions, phase changes, response metadata, later counter spending and target changes still invalidate correction. Guardian's save guard accepts only the exact before/after of a server-validated direct-Action inverse; ordinary client saves receive no bypass.

`opening-flow-commands.js` calls `opening-class-presence.beforeEvents` before Event evaluation/resolution, including older setup saves. Reuse `class-ace-presence.beginGym` for the source/Gym-bound award; the later Class-entry call must not refill it. Opening Classless/Identity Crisis choices use the existing private owner continuation and commit counters/exemptions before Events even without deferred acquisition. Their inverse includes the early commitment marker and award log IDs; a compact digest of opening progress prevents correction from crossing later Event advancement. Event-specific correction still owns its own spending and effects. Do not add a separate award to individual Event handlers.

Game Master setup uses `game-master-commands.js` for owner authorization, saved offers, confirmation and dependency-aware reopening. `game-master-modifier-offers.js` reuses live eligibility and checks mutual compatibility; `modifier-selection.selectSaved` applies approved choices through existing opening adapters. The Event engine receives a server-only selected Event, retaining normal reset/procedure handling. City grants reference the exact award and use its cross-Series age through `temporary-action-runtime.js`; recovery requires original award provenance and never refills an existing grant set. Reuse these source/consumer boundaries rather than copying rewards or maintaining a second opening pipeline.

Lingering Curses extends finite Curse duration through `token-control-effects.extendFiniteCurse` for both existing and new statuses. The December 9 ruling makes this global rule unbypassable; Presence belongs to the underlying harmful application where otherwise legal, never the duration helper. The protection matrix's `not-applicable` status describes only explicitly inspected award boundaries. It must not suppress protections in later services, activations or delegated effects.

Token Embargo's global activation gate (`token-control-effects.js`) and Type Tax's pre-credit payout adjustment (`modifier-economy.js`) never offer or spend Presence (December 9 ruling). Do not reuse the targeted Embargo Token's protection contract for the global Modifier, or convert the payout calculation into an owned-cash debit. Inventory Purge keeps its existing recipient choice at resource destruction.

Presence distinguishes recipient harm from global availability. `modifier-action-rules.js` owns Maintenance Day/Power Outage facility closures and Trail Closure; `victory-road-runtime.js` owns Gate Closure eligibility. These predicates are league-wide and must not inspect or spend an individual Trainer's Presence. Keep direct resource harm (such as Inventory Purge destruction) on its existing recipient protection/continuation path; do not generalize a closure bypass from the Classless Gym recipient exemption.

Universal Action capacity is owned by `provisional-declaration-runtime.js`: total allowance is capped at five independently of spent Actions, with each Game Master/Headstart source retaining its duration. Destination reservations and paid consumers use `actionAllowanceForLocation`. Tunnel Vision records its once-per-Gym grant or cap denial on the triggering authoritative Action; later matching spends reference that record. Existing visit/Route undo therefore owns grant reversal, without another reward ledger or deferred surplus queue. Free activities retain their own timing and zero-cost accounting. Reuse these boundaries for future Action sources; do not cap the remaining balance.

Connected Action screens read the saved Route Action records and derive the displayed allowance from the shared runtime. The completion endpoint can use the exact saved completion decision to answer an authorized retry after the current destination is cleared. An undone visit still returns to the live operation path.

Victory Road owns the exact Headstart and Fast Track status records. Browser hydration preserves them as saved, and `referee-lifecycle.js` expires them at their Gym boundary through the existing authoritative status patch.

`momentum-wheel.js` binds a private spin and claim to the immutable Gym payment, result and Trainer entitlement. `post-payout-boundary.js` checks Victory Road completion before the spin and recognizes the saved claim as proof for Shopping. Momentum Restriction Order validates selections per Trainer and uses the shared species-wide Restrict and Presence rules. Clear Smog uses the shared development resolver and resumes committed targets through the existing owner protection commands. The Victory Road page offers all nine equally likely outcomes in normal play.

`momentum-entitlements.js` derives Extra Action from the immediately preceding paid Gym and contributes it to the existing Action allowance. Shop checkout meters Firesale against the Trainer’s saved gross discount before applying Shop Credit. Exact checkout ledger entries tie the savings and consumed entitlements to the purchase. Reversing a purchase restores its savings under the existing Shop undo. Gym payment records stay immutable.

Rule Echo's City Festival carryover expands the validated saved parent into nested facility sources before generation begins. The parent alone contributes load; public generation/state retain source linkage while private Seller's Market history captures the receiving Gym's inventory baseline. The existing facility consumers and payout inverse own effect enforcement and correction; no second Festival reward resolver is introduced.

### Referee target replacement

Revenge and Surging Strikes keep the original declaration intact. Their resolvers use `class-rookie-response.confirmedReplacement(game, event, response)` to read the exact original and replacement IDs from a resolved server receipt. Revenge checks historical equipment against Battle evidence. Surging Strikes retains each random result against the recipient used at resolution.

For each new player effect, check passive immunity with `class-rookie-interference.reason` before charging for a targeted use. For a Referee root with selectable recipients, reuse the source's candidate function in `class-rookie-response.targets`. Validate replacement choices again at response resolution. Keep costs, selected rewards and non-target evidence fixed. [Juggle](class-juggle.js) demonstrates how to preserve an immutable pair, project a verified replacement with its owner and use that same pair for defense, transfer and rewards. [Encore Training](class-encore-training.js) tracks the actual recipient separately so undo restores both the grant and the move allowance.

### Public information Modifiers

`modifier-public-inventory.js` derives only consumable Token names/counts from current inventories while its source is active. Both delivery surfaces share that projection; Live Referee groups it by Trainer. Do not archive inventories to implement disclosure.

Open Teamsheets uses `commitPreview` to capture `previewSheet` (Moves, Ability, item only) on actually revealed locked slots. It is not `setSnapshot` or a full-set grant. `private-team-snapshots.js` projects canonical published fields even for historical copies. Hidden Information and Partial Preview continue to own visibility; later battle-start reveals do not retroactively grant Preview-only information. Format replacements preserve already-published sheets for retained members. Reuse these boundaries for later information effects without assuming the same disclosure timing or fields.

### Host Controls and room audit

Quick Ball, Buyback Program and Catch & Release use the committed release’s decision ID and exact Pokémon ID to open a recovery window. The server persists ordinary priority, each pass or claim, and Professor’s pending $1,000 payment choice. A successful move closes competing claims on the same record. Quick Ball’s source decision retains its original theft target. Each recovery decision has an inverse, and undoing a source withdraws its unanswered window. Manual host releases bypass this path.

Spider Web’s end choice and the recoverable donors for Estate Office, Dragon’s Den, Victory Road Inheritance and DNA Splice pass the committed release ID and Pokémon ID to the same window after granting the Token or development. The source’s undo record owns its unanswered window. A resolved response must be reversed before the source can be corrected. Spider Web keys each release to the individual trapped Pokémon’s choice so two releases from one Web have distinct histories.

Manual Pokémon release uses the room owner's Host Controls roster preview. The commit reuses the roster release transaction and its existing undo record. It creates no Referee activity. The public roster command accepts release requests only for the named Buyback and Catch & Release modifiers.

`host-controls.js` uses the room owner, server revision, and a stored preview receipt to authorize each direct correction. The correction, undo record, and Host Log entry persist together. Balance corrections own a protected ledger row. The browser adds the server-projected Host Log entries to the existing Activity Log.

Live Referee supports direct No Response and Class preparation decisions alongside Take Control. Demo Modifier activation and opening tests live under Gym Setup in the menu.

`trainer-control.js` persists one room-level control session outside the editable snapshot. Taking a seat checks the current revision and authenticated host. Release and reclaim check the exact session and current identity, so the player can reclaim even after intervening gameplay. `room-authority.gameplayTrainerIds` gives participating command handlers the current gameplay controller. Account ownership and private team, chat and report delivery use their existing checks. Only the host and assigned player receive the control indicator. Linked decisions use the source resolver, retry and inverse, with room-safe summaries in the Host Log. Control changes have their own receipts and do not consume a turn.

The host switcher replaces one control session atomically using its ID and the current room version. For a generated test account, the active seat also joins controlledTrainerIds for team sets, private choices and draft saves. The server derives test status from the account directory. Linked human seats keep the private data boundary above. The switcher uses live prompts, phase state and the existing versioned Victory Road stage. Follow mode is local to the room session and never submits gameplay decisions.

During Gym Start, Live Referee also exposes the Trainer picker when a prompt has no single decision owner. `trainer-control.openingTrainerIds` uses the current gameplay controller during that phase for Bully, Game Master, Type Draft, Restricted List, Open Enrollment and Rescue Shelter. It falls back to assigned account permissions in later phases. Restricted List and Open Enrollment use the same viewer-specific projection on reload and incremental responses. Temporary control only adds pending choices. It does not disclose a linked Trainer's locked ballot or enrollment selection. Release and reclaim use the existing room session.

An inspection persists an audit receipt before returning its details. That path skips gameplay lifecycle handlers and keeps the gameplay revision. The room-visible projection carries the host identity, time, and a permitted summary. Repair reasons and preview details stay on the server. A separate live invalidation refreshes the audit when the Activity Log is open. [Host Control Room plan](HOST_CONTROL_ROOM_PLAN.md)

### Selected opening Modifier adapters

`modifier-parameter-storage.js` packs Type Lock's saved option pool into ordered three-byte type masks plus a stored dictionary and encoding version. Modifier weights and parameter indices are unchanged; only the persisted representation differs. Selection decodes the chosen tuple without expanding the entire saved pool, retains original RNG on retry, and still reads legacy `legalParameters` arrays. This codec applies only to Type Lock. Eligibility remains live/server-owned and activation rechecks the exact chosen nine Types.

Roster-dependent selection uses `opening-modifier-adapters.providersFor(state, timestamp, game)`: its request-local providers read authoritative current state without serializing rosters into generation context. Pending selections are considered where their rules can be evaluated; unresolved owner setup, missing verified Party history and bounded-search exhaustion remain unsupported rather than false ineligibility. Type Rivalry persists a complete legal pair and revalidates that pair at activation without redrawing. Saved-selection activation and source-owned correction remain separate from eligibility evaluation.

Development providers also use the bridge. Their effect-ledger `selectionId` binds later owner choices to the original resolved opening selection after activation. Applying or undoing a selection remains host-only; choosing Rental/Tutor rewards remains Trainer-owned with normal Team Lock legality. TM results and rental offers are retained on selected-source correction. Payout reversal continues to restore Trainer fields in the payment layer before the development cleanup inverse.

`opening-modifier-adapters.js` bridges compact selection eligibility to existing effect commands. Selection providers declare legal parameter tuples and pending activation; they do not mutate inventories. The host opening command resolves a persisted current-Gym selection by exact instance identity. Resource grants reuse `modifier-resource-grant-commands.js`, with the Demo gate bypass allowed only by a server-side validated selection option (never a request-body flag). Receipts bind the instance, and undo returns it to pending while retaining Token Drop RNG. Unknown catalogue entries remain unsupported and block complete generation. Extend this registry in bounded families without replacing accepted source resolvers.

### Team Building entry totals

The Action-to-Battle transition records each Trainer’s effective Badges and Series rank in the current Gym phase record. The server derives these values from the saved pre-transition state and protects them on subsequent saves. The existing Referee boundary inverse covers phase correction. Rival payout Perks read this record at Gym settlement.

### Compensation Payout source settlement

`class-compensation.js` is an internal post-resolution adapter, not an activation endpoint. It derives eligible recipients from committed effect evidence and pre-effect ownership, deduplicates by source/Trainer, and records cash-income-adjusted payment before the existing source inverse is captured. No declared target alone establishes success. Original-effect undo restores the automatic consequence together with the source. Compensation receipts live in state so that existing inverses and compact Referee array delivery handle them; shared saves cannot forge receipts, payment rows or recipient balances. Additional producers must invoke this adapter at their own successful commit boundary and include the payment in their source-specific inverse. Token collector support is not proof that non-Token producers are connected. Graveyard Restrict Rite uses the explicit-recipient adapter after committed statuses and captures a narrow balance/receipt/ledger patch in its existing Rite inverse. Hostile Takeover and Loan Shark use actual ownership changes before their existing Referee inverse; delayed theft retains its original source identity. Tax Season uses the same ownership evidence with its independent retaliation root actor and identity. New Tricks and Restriction Order derive recipients from newly committed restriction scopes (including exclusions), since these statuses begin next Gym. Their automatic compensation still belongs to the source inverse. Restriction Order’s direct Teleport-return resolver uses the original reward actor (the delay record’s sourcePlayerId identifies the Teleport user), retains the original effect identity, and sends cash/receipt patches through lifecycle delivery before capturing its return inverse. Owned-Pokémon rerolls use newly committed rerollPokemon operations, shared by Token and Victory Road adapters. Declared targets or changed display names alone do not establish a successful reroll. Other transfers are not implicitly classified as theft.

### Secret Rental preparation and Preview settlement

`secret-rental-commands.js` owns current-Gym rental preparation, stable provenance, narrow correction scopes and preparation inverses. `state.secretRentals` is an owner-scoped record map projected/restored through the existing private snapshot boundary; shared saves cannot change it. `team-rule-context.js` adds its temporary Pokémon to the battle roster without permanent collection insertion. The shared `server-team-rules.commitPreview` hook consumes the stable entry and pays the fee/Payday in the caller's authoritative transaction, covering normal Preview and existing replacement paths. Format's narrow transaction fork includes these mutable fields. Public locked summaries expose the rental tag only with revealed identities.

Insufficient funds leave Preview uncommitted. A server-created Sabotage revision permits replacing only that rental's draft slot, freezes unrelated slots and caps its assigned Badges at the original amount. Existing owner draft routing, legality checks and team confirmation enforce the scope. Preparation/repair-opening inverses depend on exact rental, draft, team and revision state; no standalone payment refund or backward phase transition is introduced.

### Victory Road category resets

`victory-road-great-reset.js` binds a category and rival Trainer recipients through existing hostile-reward authority. Resolution expands current ownership (also for Teleport returns), previews removable development, then uses exact Substitute/Guardian protection. Existing Smog path patches restore affected Pokémon, shared move grants and consumed protection without full-state snapshots. Category filtering is source-specific: the Gym Event's Curse-clearing behavior is not reused.

### Premium Selection on the Route command path

The source adapter validates owned Rich Kid instance/charge and the existing Route result, then stores private offers on that result. Server-only retained draws bind the offer to the original opportunity, revision and Class instance; undo retains this replay evidence. Choosing creates a nonresident revision consumed by the ordinary acquisition adapter, preserving Legacy/Ball handling. Narrow result/balance/charge inverses join existing Action undo groups and Payday refunds. Private projection strips unchosen offers from other accounts; snapshot guards protect offers, charge metadata and payment history. No routine full-state request or alternate acquisition engine is introduced.


### Automatic Rich Kid lifecycle rewards

The existing Class-window Gym-entry boundary runs Daddy's Money after Class preparation/aging. The prior counted-Gym marker prevents duplicate income; ledger/history records use a stable Gym/player/Class-instance source. Automatic income has no independent player-choice inverse. Gym payment owns the winner's narrow charge patch and its correction dependency; it never rewrites unrelated Class metadata. Entry acknowledgements reuse the compact Referee state-update format for changed balances, Class age, log and ledger fields. The browser applies the update to its saved baseline only if those local fields have not changed during the request; otherwise it asks for reconciliation. Ordinary saves do not request full state. Acquisition grants, current Class suppression and shared cash-income reductions remain separate authoritative providers.

### Metamorphosis owner decision

Metamorphosis uses the existing player-team endpoint and private gameplay projection. Its source adapter validates exact server-captured Battle participation, then uses the shared permanent species patch without changing completed team mirrors. Once-per-Gym decisions are server-owned; the phase boundary waits for Transform or Skip. Historical-source protection includes the usage record. The shared Referee inverse handles roster/development, usage and Payday atomically; direct owner decisions need no synthetic interaction event, and absent activities are not inserted into the activity mirror during undo.

### Spider Web on the Arena Trap command path

Spider Web is a server-validated Arena Trap declaration mode, not a second inventory definition or independently counterable Class activation. `spider-web-authority.js` plans distinct Trainer targets and resolves exact forced members atomically through `arena-trap-authority.js`. Shared statuses retain `arena-trap` identity for protection, save guards, lifecycle and undo; `payload.sourceType` identifies Spider Web. The optional Bug/Ground customization is owner-authorized through the existing team command, with an undoable Skip. Mandatory Team Lock validation still checks required choices only. The Referee adapter preserves the original target count for response eligibility while resolving unprotected legal recipients. Existing whole-use undo restores one consumed Token and both teams; owner-choice inverses remain causal dependencies.

### Class-dependent move access

Web Spinner is derived in the shared `team-access-context.js` move-grant provider from trusted current Class ownership, exact Pokémon ownership, catalog typing and Class suppression. Both the browser builder and server validation consume it. It does not serialize a permanent move grant or require a new undo adapter: Class/ownership changes alter future access, while ordinary Team Lock stores and protects the chosen set. Natural learnsets and independent valid grants remain separate sources.

### Bug Catcher Route abilities

`bug-route-commands.js` is a source-specific adapter behind the existing Route Action endpoint. Bug Net appends a generated revision to the exact pending result without mutating resident pools or discovery. Forced rival results are protected at declaration, post-roll permission and engine replacement boundaries. Usage remains on the source result; server-only replay records survive undo. Web Harvest attaches an optional payment choice after canonical acquisition and creates a standard temporary Arena Trap through the shared inventory runtime. Its source-specific inverse snapshots the result, affected inventory/balance and linked roll windows, then joins existing Route Action undo grouping. Snapshot guards protect source usage and payments; public delivery omits replay and receipt records. New non-Route catch producers need explicit source adapters rather than assuming a roster insertion is a catch.

### Chosen Catch Route substitution

The existing Route draw command accepts an owner-only Chosen Catch declaration before random resolution. Its opportunity stores the Class instance and resident; private projection hides this declaration from other accounts. Acquisition substitutes a canonical resident only in the acquisition input, preserving the actual result and discovery. Existing Legacy retrieval, Ball grants and Route acquisition inverses remain authoritative. Whole-Action replay binds the original declaration alongside the saved random result; shared snapshots cannot forge declarations. Payday attaches to declaration/draw, not the later acquisition confirmation.

### Series opening starter roll

The server stages the region's starter pool when the host starts a fresh Saga or the Series finalizer commits the incoming region. After Class preparation, each assigned Trainer rolls in saved seat order in Live Referee. The command persists the result, exact Active Roster identity, and retry receipt together. The shared snapshot guard preserves roll history and award provenance and blocks Action entry until every starter is collected. Gym 2 and later openings within the same Series reuse the existing roster.

The Series picker in the game header follows the existing server permissions. A host or authorized administrator can confirm the first region, and the room owner confirms subsequent regions through the Series transition command. Other accounts see a waiting state. Live Referee handles Trainer choices after region selection.

### Sequential hostile reward decisions

Tax Season stores original-roster provenance and a rotated rival queue in its authoritative reward ledger. Each retaliation is a separate hostile root, not a reopened resolution window. The resolved predecessor holds a required choice until the current rival commits through victory-road-tax-choice.js; the command closes that predecessor and opens the next root. Existing hostile commitment verification, personal response handling, canonical Steal, grouped Insurance/Guardian choices, and dependency-aware Referee undo remain the authority boundaries. Receipt identity and saved source state prevent repeated transfers; undo reverses later choices before earlier acquisitions. Tax Season and Waiver Claim fail Teleport timing validation before Token consumption. Do not create delayed continuations to bypass source timing.

### Risk reward decisions

All In uses an exact-instance Arena Trap status tagged `payload.allIn`, scheduled for the next Gym and expired only through finalized-result counting. Payment owns a narrow `allInPatch`; forced-team consumers derive the current holder. `victory-road-all-in-command.js` keeps server-owned choices/consequences and idempotent receipts; undo preserves known outcomes for exact replay. `victory-road-all-in-consequences.js` reuses existing Curse adapters on an exact-Pokémon working state, recoverable release, transferred Move grants and the roster-loan lifecycle. Hostage's loan timer is independent; only the loan grants cross-Series roster preservation. New history entries are patched without cloning historical ledgers. UI exposes saved-result confirmation, never a consequence Reroll.

Gym Ability Draft and Move Draft keep offers and retry receipts in the private battle draft ledger. The server projects offers to the controlling Trainer and applies each temporary grant to the selected Pokémon during team validation. Reopening a choice preserves the draw.

Roulette activates both drafts in the Action Phase and defers their draws to Team Building. Source correction preserves the private ledger by source ID, so replay restores the same offers. An outstanding assignment or open draft Reroll must be cleared before removing or reversing its source.

Rule Echo stores its target instance ID in the weighted generation record. The following weighted opening checks the same parameter tuple against current eligibility before calculating starting load. Supported carried effects use the normal public Modifier state, effect ledger and correction at the original payout or End Shopping boundary. Effects that need their own setup or target restoration require a carryover implementation before a pool containing them can draw Rule Echo.

The live Game Corner command uses M15.2 preflight before committing the $1,000 payment. A saved visit result exposes labels and legal choices, while the wheel, seed and exact effect draws replay from server-owned records keyed to the Action. Change reassesses its target and replacement pool together. Class modifiers can suspend the paid spin in the existing owner-authorized Presence flow. The whole spin has one undo decision that applies the exact Modifier inverse and returns the saved cash and House Credit. Snapshot guards accept the exact restored Modifier rows only through that decision.

Roulette Rule Echo requires the completed current opening record. It saves the exact eligible target there, including a current source that originated outside opening generation. Cancelling the Echo cancels its schedule, and cancelling its target leaves nothing to carry. Roulette Type Draft keeps the saved type order and private Route seed, uses the existing standing-ordered picks, and requires every Trainer's first standard Route Action to be available. Removal waits for committed picks and dependent Route Actions to be undone.

Modifier Roulette's first Action Phase lifecycle covers Cost of Living and Sale Week. The mutation updates the public instances, the authoritative effect ledger and the current opening record together. Removal cancels the source while retaining earlier payments. Replacement verifies the incoming Modifier after taking the target out of the candidate context. The resulting patch supports correction once later purchases have been undone. The Game Corner command and full Action Phase pool are pending.

Roulette preflight merges the current opening record with public Modifier state, using the latest public status for shared sources. It assesses the full catalog with the usual eligibility providers and separately records effects that still need Action Phase lifecycle support. Replacement assessment removes the chosen source from the candidate context. A supported Add pool and supported outcomes for every selectable removal target are required for readiness. Prize Money, Hazard Pay, Knockout Bonus and High Stakes use the same mutation and the existing Gym payout ledger. Transit Strike and Express Service retain the selected destination and check its eligibility again on application. Their correction compares visits to the affected destination, including visits recorded at base cost, and shared saves protect earlier charges from canceled Roulette sources.

Curse Bounty and Curse Insurance check the active source and earlier sources canceled by Roulette in the same Gym for existing awards. Removing either Modifier ends future awards while it is absent. Re-adding it creates a fresh source for later awards and preserves the per-Trainer limit. The treatment or Curse correction uses the exact source and money entry that produced the award.

Roulette Route changes use the existing purchase and encounter commands. Free Exploration checks authoritative Extra Encounter purchase history in the current Gym, so a replacement source preserves whether each Trainer has already purchased one. Route Rush and Conservation Order corrections check saved Route Action and Extra Encounter spend records respectively.

Roulette's Victory Road mutations apply before the first saved roll for that Gym. Gate targets use the shared eligibility provider and the existing Gate selection and Road Toll code. The effects survive payout and expire at the normal End Shopping boundary. Current-Gym roll history prevents later correction of the Roulette mutation.

Roulette applies Casino Night, Center Subsidy, Department Store VIP and Ranger Mobilization through the normal visit-start commands. Correction checks visits to the affected facility. Rescue Week, City Pass and Loyalty Program use the current service price, while the existing money ledger preserves the per-Gym and per-visit limits across replacement sources.

Roulette's Battle Frontier modifiers also use the normal visit-start command. The session retains the offers, credit and training rules from its saved sources. The Frontier replay key includes those source IDs, so correcting and replaying a source restores the original visit offers.

Dark Moon is evaluated at sacrifice. Its Roulette correction tracks same-Gym Graveyard sacrifices, including those made while Dark Moon was absent. Seller’s Market activation reads the existing Gym Start inventory and saves a private copy in the effect ledger. Current ownership alone cannot establish eligibility for the full resale rate.

Extended Hours and Public Transit use the normal Action allowance calculation. Removal affects available future Actions, and previous visit costs stay saved. Roulette correction checks whether restoring the old allowance would invalidate an accepted reservation or a later spent Action.

Maintenance Day and Power Outage use the existing facility closure rules on the saved locations. The normal completion endpoint can close an existing Game Corner visit after its location closes. Roulette correction checks dependent reservations and visits before reinstating a closure.

Route Festival and Trail Closure retain the selected Route number. Trail Closure preflight pauses if an eligible target has an undrawn encounter. Route correction checks saved actions only at affected destinations. Already-created Festival encounter opportunities use their saved source and can finish after removal.

Explorer’s Luck uses its saved opportunity source when a Trainer chooses among already-revealed candidates, even after Roulette removal. Roulette correction checks later Route starts and revealed candidate records. Catch & Release eligibility still requires the original active source, and correction checks for later permanent roster entries or ownership changes.

Roulette Type Bounty uses the same legal types and Campaign choices as opening activation. Discovery Bonus uses saved opening ownership from the weighted opening or the server’s Gym Start snapshot. Its payout cap reads non-undone awards for the Trainer and Gym, including awards from canceled sources. Both reuse the existing acquisition payment and undo paths.

Roulette Buyback Program and Trading Season use the existing Gym-scoped transaction allowances. Removal stops new benefits while preserving saved receipts. Correction checks subsequent roster status and ownership changes as well as payments, including releases and trades made while the Modifier was absent.

Roulette Battle Party clauses reuse Team Lock validation and Gym payout expiry through the synchronized Modifier records. Roulette preflight and correction check current Gym locks using the private server lock index and the legacy public lock flag. Draft Parties remain editable under the current clauses.

Open Preparation's committed identities also count as a current Gym lock. Token Holiday and Token Embargo correction checks retained, declared and directly spent Tokens through existing command evidence. Trade Deadline uses existing completed Pokémon trades when End Shopping settles the active source.

Roulette preflight uses the shared Party search for Type Rivalry and Type Lock. Activation checks only the saved roll and preserves its order. The Type Rivalry search prunes a partial Party when its selected forms and remaining roster choices cannot jointly supply any remaining type pair.

Roulette's immediate Token grants use the opening grant primitive and retain their exact inventory identities. The private Token Drop selections carry the per-Trainer catalog entry and roll. Badge Grant reuses the temporary Badge ledger, and replacement eligibility uses the reduced totals after subtracting a removed grant.

TM Giveaway reuses the opening TM inventory grant with saved per-Trainer selections. Move Tutor Day choices require matching private and public active source records. Returns of the Modifier within the same Gym preserve the Trainer IDs that already completed tutoring, while Rule Echo clears those IDs on the new Gym's source.

Item Rental and Battle Ready Week removals exclude the source's temporary rewards from replacement eligibility. Correction restores the recorded inventory items or Pokémon effects after checking their exact identities and owners. A current Gym Party lock blocks changing either source.

Route Survey and Repel Grant require matching active public and ledger sources for owner choices. Roulette stores each private draw in the Modifier ledger keyed by Gym, source, Trainer and choice, so the draw survives undo of the source itself. Completed Trainer IDs carry across replacement sources in the same Gym.

Roster Amnesty uses the shared status patch at Action Phase timing. Removing the source stops its ongoing Restrict prevention and retains the cleared records. Correction checks exact status paths on activation undo and intervening Restricts on removal undo. Total Amnesty shares the Roster Audit dependency check used by opening correction.

Curse Purge and Lingering Curses share the same exact status patch at the current Action Phase. Purge restores affected Devolve overlays and becomes resolved. Lingering Curses retains existing extensions on removal. A new source uses the canceled sources from the current Gym to avoid extending the same Curse again.

Open Format uses existing customization policy and preserves granted development when removed. Roster Audit validates its saved marks against the replacement state's legal roster and rechecks those marks when correcting a removal.

Roulette Inventory Purge validates saved marks against the server's opening consumable Token IDs. Weighted openings use their saved generation context. Other openings use the private Gym Start snapshot, which also records the timestamp for use exemptions. End Shopping follows each marked identity to its current owner and runs the normal Presence and correction flow. Roulette Ceasefire uses the existing declaration guards and suppresses Trade Deadline until the source is canceled or the Gym ends.

Roulette Loaner Program validates five saved offers against the natural Battle Tier after the replaced Modifier is removed. The owner choice command and payout still manage temporary roster access, and a saved choice must be reversed before removing its source. Roulette City Festival stores the eligible venue bonuses as nested sources in the public instances, effect ledger and opening record. Removing the parent cancels its bonuses together and retains earlier transactions. Correction checks payments, affected visits and Graveyard sacrifices before restoring the exact sources. A nested Seller's Market uses the private Gym Start inventory.

Carried Event Forecast and Family Forecast pass the receiving opening's live Event eligibility check. The opening applies their saved multipliers to its own Event rules before generation resumes. The Event engine consumes those rules for that Gym's evaluation, and a later opening starts with fresh Event rules.

Roulette excludes Event Forecast, Family Forecast, Event Surge, False Alarm and Modifier Jackpot in the Action Phase. The first four have already reached their Event evaluation window, and Jackpot uses the finalized opening load. Their source rows remain available to opening history and other existing consumers. Staged Roulette mutations leave recorded Event evaluation and Jackpot settlement intact.

Long Match uses the shared Party feasibility search before activation. Its eight-member Party supplies the Team Lock Pool and each Rival Battle lineup. Short Match retains the underlying Party size and stores each Trainer's four choices in a private ledger keyed by matchup. A prepared Reserve six and a locked Gym lead constrain the legal choices. The server freezes both formats' lineups at matchup start. Result validation and completed-battle history use that receipt and the final Party captured at Team Preview.

City Festival and City Development use the catalog’s City Festival eligibility flag and the same facility availability checks. Weighted Festival generation reserves its bonuses as nested instances before the next draw. Activation publishes the saved bonuses to the facility ledger. Only the parent contributes Modifier Load or exposes an opening correction.

Monotype Cup qualification uses the shared Party feasibility search. The weighted generation stores either the Cup or one Campaign instance. Each Campaign Gym settles at End Shopping. The following opening reads the preceding Gym’s saved duration and Focus Types, then evaluates Party qualification again. Draft Night, Pokémon Auction and Type Bounty read the same Campaign choices.

Modifier Jackpot uses the final generation load before Event evaluation. Its settlement records each Trainer’s credited amount and balance alongside the generation result. Reopening this settlement preserves generation draws.

Victory Road Festival stores both personal Gate IDs with the original roll. The pending Gate window owns the Trainer’s final choice and slot-specific rerolls. The host can reopen that choice until reward generation begins. Gate Breach stores the shared Gate on each roll alongside personal results. Duplicate choices appear once, and only personal results can be replaced. Road Toll uses the existing pending Gate window and replacement draw. Its payment, accepted replacement and request receipt commit together. A host correction reopens the Gate decision and retains the replacement for replay.

Victory Road Gate draws, Gate rerolls, Event Gate choices and displayed probabilities use the state-aware Gate pool in victory-road-runtime.js. Gate Closure removes its target before spotlight and detour weights are normalized. The Shiny draw remains independent. These Gym Modifiers expire at End Shopping so their effects remain active after payout.

Mortgage uses a linked child roll and entitlement rather than rewriting the source roll. Server-owned parent/child patches establish the placement bypass; arbitrary flags do not. The existing forfeiture scheduler removes only next Gym's base entitlement. Generated child outcomes block parent reversal. Named rewards close Gate/slice rerolls, while supported inner random draws keep existing response contracts. Mortgage Normal Token is the explicit generated-Token stage: its post-roll adapter replaces only the weighted Token, retaining the named reward. Token specials reuse persistent-wheel/cascade consumers. Unfinished source adapters are reported separately from legal ineligibility.

`victory-road-risk-challenges.js` owns Bounty/Ironman claims; `victory-road-risk-settlement.js` consumes authoritative finalized Gym results. Settlement follows existing roster-loan settlement and precedes payment's correction capture. The payment record owns combined player balances/Badges; its Risk patch owns status, ledger and Pokémon development, reversed before loan patches without a second player refund. `SagaTeamFormRules.ironmanRules` overlays next-Gym slot Certifications in browser/server Badge calculations. Server validation derives actual slot indices, and settlement uses final locked slots rather than award-time Pokémon. No history reconstruction or routine full-state delivery was introduced.

`victory-road-risk-contracts.js` reuses approved injection candidates and the existing development reward patch. `token-control-effects.js` exposes shared contract timing, Protection Token use denial and exact-copy Curse retention. Canonical Protection classification is checked at server declaration/response boundaries and mirrored in inventory/forced-use choices; passive protections are unaffected. Center cleansing writes a contracted-copy whitelist on the original Curse, preserving its expiry and Devolve restoration provenance. Full Recovery uses existing personal exclusions, including private marks. Both rewards retain source-owned cross-Series statuses, compact command delivery, receipt retries and guarded status/Badge/development undo. Reuse these boundaries for future sources without assuming their timing or targeting rules match.

The private Victory Road roll retains `riskMode` without changing its original Gate or slice identity. Cash Out's draft uses the existing Token draft/window/grant contracts with three equal-weight offers and one selection; its branch stays committed through reward or paid-Reroll undo. Blood Price uses current donor access and the existing two-record development patch, with one permanent trait and an unrecoverable exact donor release. Cash uses a narrow balance/ledger inverse. General restoration consumers must enforce `unrecoverable`, rather than relying on a release-reason name. These adapters do not enable unfinished Risk slices or alter their weights.

### Format preview and final Party authority

`format-team-commands.js` owns a private per-Gym `formatTeamLedger`: Late Registration selects six from its locked preview pool; Open Roster submits a server-saved private draft after ordinary previews. Publish together only after all selections validate, then allow each Free Agent one replacement or Keep. All preview Badge costs are checked before lock; final-party constraints are checked on the selected six. Required-choice events block progression without opening response windows. Only controlled seats receive private selection details.

Initial preview may contain eight Pokémon. Extend existing Foresight reports for newly revealed incoming members while retaining earlier reveals; commit the final Battle participant receipt and Revenge evidence after optional swaps. Generic snapshots cannot finalize choices or forge final-party metadata. Choice commands use compact authoritative updates and fork only mutable current-Gym records, retaining history and undo archive references. Replacement feasibility tracks the original reward family, including descendant/returned restrictions, so an impossible replacement can be replaced again without leaving old restrictions behind.

### Whole-loadout Perk replacement

perk-acquisition.createEngine owns read-only loadout enumeration and atomic replaceLoadout, alongside normal Perk acquisition. Victory Road's adapter binds one Trainer, applies source protections, then calls that shared operation. Outgoing ownership is removed before same-tier generation, allowing outgoing Perks to return while excluding other owned Perks. Replacement assignments inherit temporary lifetime/slot metadata and reset consumable uses. Pending offers refresh through the existing engine. Private victoryRoadLoadoutResults retains source-specific draws and refreshed choices for undo/replay; server delivery omits it. This boundary does not implement all Perk abilities or a new Perk lifecycle engine.

### Victory Road Class-wheel continuation

Victory Road Rebrand commits up to two exact legal rival IDs, then reuses the hostile-reward personal-response adapter. Resolution creates source-linked canonical Rebrand sessions through the shared appendSession boundary; only the first is actionable. Confirmation activates its queued sibling. Each wheel recomputes the existing eligible Class pool, uses private origins/receipts and ordinary Reroll responses, and calls class-change.js. On-obtain/loss implementations remain separate Class work.

A waiting sibling may not block its own current wheel's Reroll, but remains a gameplay continuation obligation. The exception checks matching verified origin, source ID and queued state. Source undo depends on reversing wheel decisions. The HTTP undo boundary permits only authorized Rebrand decisions/source corrections within unchanged phase state, retaining payout and phase-advance checks.

### Future opposing team obligations

No Escape uses the shared forced-team payload contract and opposingTeamLockReason cap, but a source-specific scheduled status rather than Arena Trap's immediate insertion/compensation. The original owner and exact Pokémon identity are committed before responses. startsAfterGyms gates team enforcement; server-team-rules supplies current legality and Badge affordability to shared forced-team validation. referee-lifecycle records durable lapse/expiry patches and logs. Series cleanup retains scheduled statuses; inactive or transferred copies cannot force another owner's team. Source undo and snapshot protection reuse the existing Victory Road status-diff boundary. Future Class/Perk forced-team sources must use the shared opposing-slot cap without inheriting Arena's source-specific benefits.

### Evolutionary Ceiling boundary

Canonical Wicked Blow mutations (also used by Surging Strikes) append immutable source/activation/operation-linked evolutionary-ceiling records in lingeringStatuses only when the original committed species has no further evolution. evolutionary-ceiling-authority.originalEvolution uses the cached exact-form evolution catalog; the shared planner captures original species/completion metadata before drawing. Retained older outcomes refresh this metadata from the unchanged source without drawing again. Exempt rerolls never remove existing records. They bind exact Pokémon identity, creation Series and the pre-reroll intrinsic current tier. They are separate from Curses and effectBuffs, so existing cleansing and development removal cannot erase them. Shared-save authority rejects changes to this record collection; trusted source undo and outgoing-Series cleanup remain the correction/expiry paths.

team-form-rules.evolutionCeilingReason enforces the lowest active ceiling for both browser and authoritative team-form validation. roster-evolution independently checks direct evolution; the browser roster chooser uses the same reason helper. Ceiling records do not restrict the random replacement pool based on future evolutions, and changing ownership or species does not rebind them. Existing dynamic Referee undo captures creation without adding full-state requests. Victory Road Wicked Blow and Surging Strikes use the same ceiling boundary.

### Victory Road downgrade adapter

victory-road-downgrade.js supplies separate two-step Wicked Blow and one-step Surging Strikes planners, with one-per-rival versus six-total/three-per-Trainer server choice contracts. It supplies Active-roster source eligibility to the existing planner factory instead of constructing a fake completed-Battle record. Ordinary Token factory defaults remain historical. Each accepted exact target uses canonical development-preserving mutation and the shared evolutionary-stage ceiling metadata. Private victoryRoadDowngradeRolls stores source-target originals, source tier calculation and revealed results; replay validates eligibility and rehydrates the same species without RNG. Server delivery omits the store, while existing Referee source undo reverses gameplay and retains outcomes. Hostile reward target commitments, personal responses, exact delayed returns and protections are reused. Candidate pool acquisition-root keys are cached to avoid repeated evolution-tree work.

### Hostile Victory Road roots and exact development removal

Hostile rewards authenticate against the accepted Victory Road ledger commitment, not a fabricated root Token. Their normal Referee response receipts, personal exclusions and delayed exact portions feed source-specific resolution. Single-target Smokescreen changes the saved exact target with a verified response receipt; multi-target rewards cannot use it. Resolution and delayed returns do not open new response windows.

The Smog Thickens reuses canonical Clear Smog across exact Pokémon buffs and all four move-grant stores. A narrow discarded draft evaluates passive immunities, then selectable protections, then Substitute; pending owner choices persist no partial protection consumption. Final resolution stores source-linked inverse paths and a Referee undo decision including the reward ledger transition. Delayed Smog opens a managed no-response return event, rechecks current eligibility/protections and uses that same resolver. Future rewards should reuse these boundaries without inheriting source-specific targeting rules.

### Restriction Order: scheduled species restrictions

The reward uses canonical Restrict status creation and the existing Substitute/personal immunity/Safe Haven interception boundary. It stores source-marked Restricts with a one-Gym start offset and a three-position timer (award Gym plus the two following Gyms), carried through the actual Series order. statusIsActive applies this offset only to Restriction Order; other Restrict timing is unchanged. Series preview admits this managed source while retaining unknown-effect blockers. The reward patch captures only created/changed status rows, including consumed protections, and rejects undo after dependent changes. The accepted declaration now opens the shared hostile-reward response window before applying these statuses. No separate restriction engine or unconditional history copy is introduced.

### Ceasefire reward scheduling

Ceasefire uses canonical modifierInstances with one fixed target Gym and per-award source references. Each reward has its own $4,000 ledger/payment patch and dependent undo; duplicate rewards share duration without copying history. Series finalization binds Gym 9 awards to the actual next Series Gym 1. Opening imports the instance for load and nonstackability. Shared initiation helpers block prohibited Pokemon-control categories, while exact-target negative effects check current ownership at declaration and filter browser targets. Inventory/money theft and voluntary self-actions remain legal. Existing effects are not erased. Future negative Pokemon-effect producers must reuse this authority boundary. Restricted List/Trade Deadline suppression is retained. Natural Modifier rollout remains separate.


### Reuse behavior across differently named effects

Before introducing a Class, Perk, Event or reward, identify its timing, recipient scope, owner decisions, consumption, duration and undo requirements, then compare those behaviors with existing implementations. Guardian Angel is a reference for recipient-only prevention, ordered protection, independent per-instance Gym usage, and owner choices that resume resolution without reopening responses. Insurance Policy supplies the narrower forced-ownership-loss contract. Their source-specific rules are not interchangeable: reuse compatible mechanisms, explicitly preserve differences, and verify the new source's production path. Extract a small shared helper only when a concrete second consumer warrants it; no speculative framework or broad refactor is required.

### Victory Road entitlement foundation (V1)

`victory-road-entitlements.js` owns internal base preparation, source/ordinal extra grants, next-Gym base forfeiture, safe unstarted revocation and payment-correction cancellation. Payment persists bases atomically; forfeiture records survive correction and rebind to the corrected result. `victory-road-ledger.js` starts a selected saved entitlement and offers a source-only slice transition. Neither grants rewards. Immutable outcomes preserve catalog/placement and each full roll's independent Shiny check; pending reward/cosmetic status remains blocking. F4 exit guards recognize only provenance-backed forfeiture. The private ledger is omitted from shared serialization; the authorized endpoint exposes per-seat readback and existing Demo controls. A click-to-read summary adds no polling. V2/V3 own reward transactions, final choices and responses; normal random rollout stays disabled. [V1 acceptance](VICTORY_ROAD_V1_STATUS.md).

### Jailbreak personal Restrict exemption

`victory-road-jailbreak.js` supplies authoritative Ban candidates, non-Token Unban mutation and bounded inverse patches. The existing reward-selection adapter delivers choices and invokes it; no second Ban engine or permanent per-Restrict exemption list exists. A source-linked Trainer status is recognized by the shared Restrict-immunity helper and team-rule context, covering both structured and legacy restrictions without changing their ownership or duration. The status starts immediately and covers the next played Gym across the actual Series sequence. Global Unban changes and the exemption commit together; undo checks selected rules/statuses before restoring them and keeps unrelated history. Full Recovery uses the separate source-specific exemption semantics below.

### Full Recovery source-specific cleanup

`victory-road-full-recovery.js` adapts the shared reward transaction to existing status exclusions and restoration records. Curse cleanup uses exact roster exclusions; Restricts record the exempt Trainer on the existing status. Legacy global rules use source-content signatures so later rule replacement does not inherit immunity. Shared status/team consumers honor these distinctions; no permanent universal immunity is introduced. Private Foresight rows and Devolve overlays are handled without deleting other recipients or prior private reveal history. Changed rows provide dependency-checked inverse patches inside the private reward ledger. Dead-result replacement uses canonical Sanctuary weights, persists a new saved result and resets only its spin decision; it does not grant a free Token or silently exclude unfinished rewards. Future Class/Perk recovery sources should reuse these mechanisms with their own eligibility and scope.

### Witness Protection targeting boundary

`witness-protection.js` owns the reward's source-linked status and snapshot integrity. Shared helpers in `token-control-effects.js` determine next-two-Gym availability and opposing Trainer/resource targeting; current Token IDs are classified explicitly so an incidental owner ID never converts a Pokemon-specific effect into a protected Trainer effect. Declarations and UI filter illegal targets, resolution rechecks stale/redirected targets, and direct resource commands reject before mutation/cost. Incinerate omits protected recipients from its plan. Existing Infestation resource theft checks current protection without replaying the encounter. No protection charge, extra history copy or full-state request is introduced. Future source integrations reuse the helper with their actual target semantics.

### Guardian Angel recipient resolution boundary

`guardian-angel.js` owns independent source-linked two-Gym protections. Source resolvers pass only remaining legal threatened recipients after earlier protection. Single- and multi-target choices stage without applying preview mutations; `guardian-choice.js` authenticates the owner, validates distinct eligible IDs up to the available count and resumes the root without new responses. `guardian-direct-choice.js` provides the same handoff for current Graveyard rites. Direct resource/transfer commands capture protection use in their existing undo transaction. Source callbacks, not browser fields, supply exclusions to the controller. Snapshot guards reject forged protection and direct-choice state; authorized undo may restore usage only. Future producer integrations must call this boundary, rather than migrating Classes/Events into this reward.

### Insurance Policy resolution boundary

`insurance-policy.js` owns source-linked three-Gym policies and per-instance Gym-use accounting. Steal, Revenge and Swap Meet offer it after legality and continuous protection checks, before roster mutation. A Revenge preview can publish a compact `insurancePending` owner choice on the existing open event without applying any preview changes. `/insurance-choice` validates the controller and exact threatened targets, then resumes the existing authoritative root resolver; it does not reopen responses. Resolution undo captures usage and roster changes together. Ordinary snapshots cannot alter policy state; the already-authorized undo route permits usage restoration only, preserving duration/source metadata guards. Victory Road grants use existing claim receipts and dependency-aware reversal. No new full-state request or history copy is added to routine choice confirmation; existing small state-update delivery is reused.

### Result/payment and reward boundaries (F4 foundation accepted)

F4.1 supplies `gym-payment-calculation.js`, shared `gym-placement.js` and `/gym-payment` via `gym-payment-commands.js`. A private `gymPayments` ledger binds frozen source/result/payment evidence and exact-once receipts. Current standard awards and Purge commit together; ordinary saves cannot replace paid results. Momentum rewards are source-bound pending entitlements, not delivered consumers. [F4.1 acceptance](FOUNDATION_F41_STATUS.md) supersedes the earlier payment gap below.

F4.2 adds `gym-payment-undo.js` and the host `undo` command on the same endpoint. Compact inverses/fingerprints capture payment-owned fields and compound Purge changes, not whole history snapshots. Reversal appends compensating financial/audit evidence and marks the source result undone. Old request receipts remain immutable; a fresh pay command can use corrected battles only after safe reversal. Revealed Perk offers, VR results and later dependencies prevent automatic rewind. Pre-F4.2 payments without inverse evidence fail closed. [Acceptance and correction limits](FOUNDATION_F42_STATUS.md). Reward consumers must retain this source dependency; F4.3 remains pending.

F4.3 extends `post-payout-boundary.js` with payment entry and Shopping exit checks. Existing advance controls fetch a compact host-only `/gym-payment` summary before local mutation; snapshot writes, generic undo and new-payment Series finalization independently enforce the gates. Base rolls are bound to result/Trainer identity; additional rolls/private entitlements and required procedures/Momentum Wheels remain pending until their source resolves them. `victory-road-ledger.js` protects the complete source result once a roll depends on it. [F4.3 acceptance](FOUNDATION_F43_STATUS.md) closes the boundary, not V1 or reward consumers; natural VR remains disabled. Existing historical results are not recomputed.

### Controlled opening sequence (F3)

`opening-flow-commands.js` owns stage progression and pre-Gym passes through `/opening-flow`. Private `game.openingFlowLedger` retains source generation, RNG, receipts and prior-Gym archives; guarded `state.openingFlow` exposes only the compact stage and announcements. `opening-event-modifiers.js` supplies typed Forecast/Family Forecast/Surge/False Alarm providers. Named Demo profiles combine F2 validation, F1 monetary commands and E1 evaluation; they do not enable a reduced natural selection pool. Pending opening procedures block progression; later-window procedures stay queued. Final placement-ordered pass commits Action entry. Existing source undo cannot cross this dependency boundary. Future sources must register their required opening work rather than bypass the stage gates. [Scope and evidence](FOUNDATION_F3_STATUS.md).

### Event Pressure and scheduled procedures (E1)

In an ordinary linked room, Begin Gym Start opens the weighted profile through the host's opening command. The server initializes missing Series Routes before evaluating Modifier eligibility. It resumes a legacy Gym Start after previously settled grants. At the Events stage it reuses the Gym's Pressure evaluation, retains pending growth on retry and advances after the result is saved. The ordered final pass commits Action entry. [Event rollout checklist](EVENT_IMPLEMENTATION_PLAN.md).

`event-catalog.json` pins numeric Event/family rules. `event-pressure-engine.js` separates Gym growth from evaluation, retains exact draws/checks, cools families immediately and queues source-owned scheduled procedures. Private `game.gymEventEngine` survives Series transitions; `eventEngineReceipts` makes commands retry-safe. Host/Demo QA additionally requires `RIVAL_SAGA_ENABLE_EVENT_ENGINE_QA=1`; ordinary delivery omits both private fields. Evaluation undo retains the original outcome for replay and refuses started-procedure dependencies. F3 owns normal opening integration; E2–E16 own real procedure resolution. [Status and pending rules](FOUNDATION_E1_STATUS.md).

### Gym Event ballots (E5/E6)

Gym-opening Class and Perk Events store the assignments and correction receipts on their scheduled procedures. Promotion reserves owner-selected Classes. Promotion and Class Shuffle commit the new identities before invoking Class acquisition and its existing owner-choice commands. Those child decisions carry the parent Event ID for reverse-order correction. Perk Shuffle uses the existing simultaneous loadout replacement with no roller.

Victory Road Choice stores Gate decisions on the scheduled Event. Payment projects the eligible base entitlements, and the existing roll ledger consumes the saved Gate when starting a base reward. The reward wheel and extra entitlements keep their own draw and correction boundaries.

Final Cut and the Gym Event version of Roster Roulette bind eligibility to the latest server-captured completed Battle Party. Their scheduled procedure stores the exposure or shuffle, owner choices, final allocations and reversal receipt. The opening resolver reuses individual protection checks, the roster transfer transaction and exact release records. Restart retains the original draw.

Draft Night and Pokémon Auction keep the draw, turn order, claim receipts and per-turn undo data on the scheduled Event. Opening authorizes draft picks. Auction requires an unreversed Gym payment and checks funds before accepting a bid and before transferring the lot. Sale and acquisition bonuses share one transaction. `event-acquisition-market.js` attaches Fighting Draw after the original award, retaining its child record and combined payment chain in the market award. Host choice correction checks both Pokémon's later development/team dependencies, removes the child and reverses all payments once; restarting multiple choices remains atomic through the caller's staged state. Private bonus replay uses the Event, recipient, pick/lot and species. Correcting a choice preserves the Event's original pool; reversing payment after clearing Auction decisions preserves the revealed lots for replay. Public market views omit inverse records and private draw caches.

Rival Contest keeps prize draws and reversal receipts on the scheduled Event. Cash uses the income rules, acquisitions use the current tier catalog and acquisition bonuses, and injections use the Frontier legality pool. Reopening an injection reverses that grant alone. Restart checks the retained receipts and keeps prize draws for replay.

City Development stores the public votes, original options and tiebreak results on its scheduled procedure. The winning facility uses the current-Gym Modifier ledger and existing facility consumers. The Event owns correction during opening setup.

New E5/E6 and Victory Road Ban procedures share direct-bans.js. Source adapters authenticate seats and store direct turns in reverse Series order. Simultaneous Unbans lock first. Each turn checks current legality and excludes all newly Unbanned species. Opening correction replays independent earlier choices. Victory Road correction restores pre-event legality and acquisition, then restarts. Only saved sessions without the direct marker use the point engine.

### The Purge Gym Event (E4)

The authoritative Gym payment candidate settles the current Gym's scheduled Purge after recording payout and before loan returns or Modifier expiry. It shares exact participant matching and release mutations with Purge Curse in `referee-purge.js`. The private procedure retains the payment and completed-Battle source, while History carries a non-undoable resolution entry. The existing post-payout guard unlocks Victory Road only after commit. Payment correction rejects a dependent automatic Purge. [Event checkpoints](EVENT_IMPLEMENTATION_PLAN.md).

### Modifier selection foundation (F2)

`modifier-catalog.json` stores the 148 definitions independently of display-text parsing. `modifier-selection.js` advances one saturation attempt transactionally, retaining draws and revision evidence. Typed providers supply live legality, complete legal parameter tuples and immediate rule-context activation; unsupported providers block the pool rather than alter its distribution. `modifier-generation-commands.js` supplies an internal receipt/version/host boundary and a private ledger, with no HTTP route or natural rollout. F3 must connect authoritative carryovers/context, persistence/delivery and opening progression; individual M batches own actual effects. [Current scope and evidence](FOUNDATION_F2_STATUS.md).

### Modifier resource grants (M3.1)

`modifier-resource-grant-commands.js` owns controlled opening application and reversal for Encounter Grant, Reroll Grant and Token Drop through `/api/games/:id/gym-modifiers`. Grants use canonical individual inventory Tokens; Token Drop derives its legal pool from the normal purchasable catalog and saves each Trainer's RNG result. Private `game.modifierEffectLedger` retains exact source identities and receipts while guarded `state.modifierInstances` and log rows expose compact history. Undo removes only exact unspent awards. `token-inventory-grant.js` accepts an explicit source type while preserving Victory Road as its default. Natural selection remains disabled. [Acceptance](GYM_MODIFIER_M31_STATUS.md).

### Modifier development grants (M3.2–M3.3)

`modifier-development-commands.js` extends the same `/gym-modifiers` boundary with saved normal-catalog TM draws, temporary Badge grants, a five-item shared rental pool and compatible-move tutoring. Setup and whole-effect undo are host-owned; rental/tutor choices require the controlling Trainer account. Rental choices create exact temporary inventory records, while tutoring creates permanent exact-Pokémon `moveGrant` effects consumed by the existing server Team access runtime. `gym-payment-commands.js` expires temporary Badges and rentals atomically with payout; its saved patch lets payment correction restore the pre-payout Gym state without rerolling. Natural selection remains disabled. [Acceptance](GYM_MODIFIER_M32_M33_STATUS.md).

### Modifier economy effects (M4.1–M4.3)

`modifier-economy-commands.js` owns Demo-only setup for the seven bounded economy effects, while `modifier-economy.js` supplies shared positive Action-price, payout-evidence, Curse Bounty and Curse Insurance contracts. Existing location-specific quotes resolve discounts and credits first; the shared flat adjustment then clamps at zero and annotates authoritative money-ledger rows. Ordinary Shop transactions and money rewards remain outside that boundary. `gym-payment-calculation.js` derives Prize Money, canonical-load Hazard Pay and saved-record Knockout Bonus without rewriting history. Payment expiry/correction reuses the M3 lifecycle patch. Pokémon Center treatment owns Bounty's causal removal undo. The authoritative Referee awards Insurance only after successful final Curse resolution; its diff undo owns public balances/history while an explicit private patch restores exact-once instance identity. Natural selection remains disabled. [M4.1–M4.2 acceptance](GYM_MODIFIER_M41_M42_STATUS.md) · [M4.3 acceptance](GYM_MODIFIER_M43_STATUS.md).

### Modifier facility effects (M5.1–M5.2)

`modifier-facility-commands.js` owns Demo-only setup for the first six facility effects. `modifier-facilities.js` supplies typed reads and composed Frontier offer guarantees; exact rolls remain in the Frontier replay ledger. Each authoritative visit snapshots its source flags: Frontier reveal/credit/guarantees, Store normal discount/cap, Center treatment allowance/base price, and Ranger free-service consumption. Location discounts and credits resolve before M4 flat Action-price modifiers, and normally free services remain free. Existing facility undo owns session/resource reversal; payout expiry/correction reuses the shared current-Gym lifecycle patch. Natural selection remains disabled. [Acceptance](GYM_MODIFIER_M51_M52_STATUS.md).

### Visit and payout modifiers (M5.3–M5.4)

Facility commands apply City Pass and Loyalty Program after the facility price and global flat adjustments. Their money-ledger evidence records the location and exact amounts used, so server retries, reloads and facility undo retain the applicable allowances. Loyalty uses the second committed visit in the existing Gym Action history. High Stakes changes normal win/loss cash inside Gym Payment. Seller's Market takes its per-Trainer eligibility from a private Gym Start inventory baseline keyed by save and Gym. Named Demo activation and payout expiry use the existing facility Modifier lifecycle. [Acceptance](GYM_MODIFIER_M53_M54_STATUS.md).

### Frontier training and Graveyard Rite modifiers (M5.5)

Frontier saves the active Research Breakthrough and Intensive Training IDs on its server-owned visit. The rare upgrade roll uses the normal denominators and is saved through the existing private replay. Offer guarantees preserve the rare slot. Day Care applies the additional Level through the existing permanent development effect and uses the usual TM choice and purchase undo. Graveyard calculates Destroy Value and Rite count from the original sacrifices, then applies Dark Moon to each rolled tier before choosing an offer family. The existing sacrifice replay and undo preserve both the resulting offers and exact roster identities. [Acceptance](GYM_MODIFIER_M55_STATUS.md).

### Gym Action availability (M6.1)

`modifier-action-rules.js` supplies the current-Gym Action allowance adjustment and closure reason to the server and browser. The destination reservation gate checks closures before accepting an Action. Facility command dispatch also checks closures before persisting a new service transaction and retains existing receipt retries. Named setup uses the private Modifier ledger to draw and save eligible facilities, then projects the closed locations to Live Referee and the destination previews. Gym Payment expiry and correction manage the same instances. [Acceptance](GYM_MODIFIER_M61_STATUS.md).

### Action costs and refunds (M6.2–M6.3)

`modifier-action-rules.js` quotes visit costs for reservation, facility commands and the browser. Recorded visit and Route Action costs are authoritative. A two-Action visit spends two units of the budget but advances one seat in turn order. A free visit uses the ordinary free-visit timing. Visit replay keys distinguish an Express Service visit from a later paid visit even when both use the same Action number. Public Transit derives its allowance from distinct committed destination records and follows their existing undo boundaries. Free Exploration records the waiver on the Extra Encounter purchase's money row, which the existing purchase undo restores. [Acceptance](GYM_MODIFIER_M62_M63_STATUS.md).

### Route populations and temporary battle roster (M7.1–M7.2)

Migration Shift delegates replacement sampling to the Route engine. It preserves revealed residents, slot identities and existing discovery records. The private Modifier ledger retains the seed and the replaced rows for controlled setup undo, which rejects later discovery or population changes. Loaner Program publishes a shared natural-tier pool and keeps Trainer assignments inside the owner-projected draft boundary. The shared battle roster includes active Loaners alongside Rangers' rentals. Battle Payout removes Loaner assignments through the existing Modifier expiry patch and payment correction restores them. [Acceptance](GYM_MODIFIER_M71_M72_STATUS.md).

### Roster market and personal Route overlays (M7.3)

Buyback extends the roster release transaction and records the award on its existing undo decision. Trading Season attaches per-Trainer cash awards to the accepted trade ledger, so the existing trade undo restores eligibility. Type Injection saves one owner-private pool generated using the selected Route's standard tier sampler. Each later encounter opportunity attaches those saved candidates without changing permanent populations. The overlay applies throughout the current Gym's Action Phase and Battle Payout removes the assignment. [Evidence](GYM_MODIFIER_M73_STATUS.md).

### Route arrivals, visitors and paid encounter pricing (M7.4)

New Arrivals delegates tier and Regional Variance sampling to the Route engine and appends one permanent slot per Route. Cross-Regional Migration saves two non-native residents per Route in the private Modifier ledger and attaches the same pair to each eligible encounter opportunity. Route projection hides their pre-draw identities, and the existing acquisition path can obtain a drawn visitor. Gym payout ends visitor availability while permanent arrivals remain. Open Season changes the base price of the paid Route checkout. The browser and server share the existing global Action price calculation, then apply the Trainer's Free Exploration waiver when available. [Acceptance](GYM_MODIFIER_M74_STATUS.md).

### Battle eligibility modifiers (M8.2)

Total Amnesty applies through Battle eligibility checks while Ban records remain available for display and effect resolution. Roster Audit samples and saves exact Pokémon IDs using the server’s current form, Badge and status checks. Shared Party validation requires a marked record and names the saved choices in the issue. Both modifiers expire through the Gym payout lifecycle.

### Party legality modifiers (M9.1–M9.15)

The weighted Demo opening uses the same saved selection and activation contracts as the standalone selector. Each advance commits one saturation attempt to the opening generation ledger. Incomplete pool integrations keep the flow at Modifiers with the draw retained. A completed loop passes its Event rules to the existing Events stage. Party clause selections use the existing facility command service to install the exact selected instance consumed by Team Lock.

The shared Team Build validator checks current-Gym clauses against effective sets. The browser Showdown tools reuse the same checks before changing a draft or exporting a Party. Browser and server look up damaging move category and listed power through the canonical move provider. Item uniqueness uses the effective item after overrides. The Late Registration preview pool uses the existing legal-final-six search, and the chosen Party goes through normal validation. Battle payout owns expiry and correction while locked set snapshots preserve the accepted selections.

Ability Clause compares explicitly selected Ability names and treats omitted Abilities as incomplete sets. No Setup combines the local move targets and stat changes with explicit handling for moves that use scripted boosts or type-dependent effects. Tier Diversity uses the same species tier catalog and saved overrides as Battle form validation. It counts the selected battle forms. [Pokémon Showdown move definitions](https://github.com/smogon/pokemon-showdown/blob/master/data/moves.ts).

Restricted Division and Tier Showcase count selected forms against each Trainer's effective Natural Battle Tier, including Fast Track. Natural League caps both the slot and the shared form picker at this tier after Badge adjustments, so a paid or waived Badge requirement cannot enable an above-tier form. The cap preserves saved Badge allocations and uses the same payout expiry as the other Party clauses.

The browser and server use the same Tera permission overlay. Natural Tera access derives from the trusted type data for the selected battle species and is a per-slot free permission; it is excluded from limited off-type permit allocation and Full Palette receipts. Tera Festival opens the type picker Gym-wide, and Tera Embargo removes Tera Types from effective sets while retaining saved draft choices. The external Showdown format governs in-battle use. Weather License saves the Gym's rolled Ability on its modifier instance and binds a temporary assignment to an exact roster record in the private locked team. Natural and independently granted access use their existing Ability rules. Payout expiry drops the temporary permission and payout undo restores it from the retained instance and lock.

Terrain License uses that same Ability assignment path with a separate holder field and roll. Type Tax and Sponsored Types each save two distinct rolled types. Gym Payment evaluates their matches against the selected forms in finalized locked Parties, then saves each adjustment in the existing payout result and money ledger. The payment correction restores balances and modifier state while retaining the saved rolls.

Type Diversity and Type Rivalry reuse the selected-form typing checks in the final Party validator. Setup searches live roster forms and Badge costs for legal Party witnesses. The Type Rivalry draw uses the intersection of the pairs witnessed for every Trainer. Search exhaustion leaves setup unresolved and preserves existing selections. Clean Sweep counts fainted Pokémon in each winning battle's recorded lineup and writes the qualifying win count to the payout result and money ledger.

Fresh Faces and Old Reliables save the previous Gym key after verifying its completed Preview receipt against the locked Parties. The shared validator reads exact roster identities through the existing per-Trainer team projection, and the modifier's public parameters carry only the Gym key. Setup reuses the Party legality search. Prospect Showcase joins recorded lineups to eligible roster instances and settles once per Trainer. The roster snapshot guard preserves original acquisition timing while retaining the established Route number used by older record displays.

Open Format extends the existing customization policy at grant time while keeping each source's offer, cost, eligibility and lifetime. Its expiry uses End Shopping so the post-battle reward window still has access. The Embargoes filter the shared battle-access options independently. Team Lock and Showdown apply those lists to the selected set, while permanent grants and editable draft values are retained. Payout expires the Embargoes and correction reinstates them.

Power Creep and Power Recession shift the Gym baseline before personal tier bonuses. The shared form and Badge rules, current-tier rentals, and post-Battle Metamorphosis read that baseline through End Shopping. The Restricted List ledger keeps Trainer picks private until the final submission. The public reveal retains all nominators while applying one exact-instance Restrict per target, with standard protection checks. Opening undo reverses the exact status changes and payout correction restores only the statuses expired by that payment.

Type Lock uses the shared Party legality search to retain only nine-Type combinations with a full legal Party for each Trainer. It saves the chosen Types and revalidates them on setup replay. Battle Ready Week and Battle Frontier create the same Gym-scoped Badge grant, with separate source receipts for correction. STABMons Exhibition reuses the format move provider and the Move Embargo filter. Late Registration allows provisional moves in pool positions that can reach the first two slots, then checks the frozen sets against the actual final six.

Bluntmons checks whether every Trainer can field a legal Party and filters both natural and injected Moves by the selected battle form's typing. Alphabet Cup uses the selected form's species initial and shares the provisional slot rules with STABMons. AAA Exhibition shares the existing Almost Any Ability pool and matches otherwise unavailable selections to independent AAA, Weather and Terrain grants. Team Lock binds AAA to an exact roster instance, including when the grant appears only in an Adaptive alternate or is first used by a Parting Shot replacement. Payout correction restores the Exhibition instances and their existing locked sets.

Half-Monotype and Type Clause use selected battle form typing in the shared Format validator. The live roster search discards branches that already fail the shared-Type intersection or duplicate a Type. Late Registration checks both clauses on the final six. Inheritance Exhibition extends the existing donor picker to one additional recipient per Trainer when the Victory Road Inheritance Format is active, or one recipient per Trainer otherwise. The private set snapshot retains the donor's roster identity. The donor's grants keep their original lifetimes, and each Embargo filters its own access independently.

No Recovery, Priority Ban and Protect Embargo share move classification across the picker, effective-set validation and the live Party search. Priority Ban reads inherent priority from the move catalog. No Held Items and Choice Embargo evaluate effective held items, including curse overrides. Open Equipment checks temporary permission separately from inventory, shares the one-loan limit with the existing Ranger allowance, and records the catalog permission in the locked set. Showdown import and export use the same held-item permission checks as Team Lock.

Berry Season grants otherwise legal catalog Berries through the held-item permission provider, which records temporary access in locked sets. Level Equalizer resolves Level 100 in the shared effective set and refreshes Showdown exports from that set. The level bonus and cap sources remain on the roster. Type Specialization saves one rolled Type and expands access through the shared move provider only when it resolves a Party slot whose selected battle form has that Type. Roster-only donor lookups use ordinary access. Move Embargo suppresses Type Specialization and Knock Off uses the actual locked Party slot when checking remaining move access.

### Open Preparation (M10.1)

Open Preparation stores the six roster identities in a server-owned ledger keyed to the Gym and Modifier instance. Its player command advances the game revision and retains a retry receipt. The checkpoint delivers progress and each Trainer's own choices through the private gameplay view. The server freezes and reveals the selected species together after rechecking every Party, then validates the exact six again at normal Team Lock and Team Preview. Draft order and set details remain editable. A Trainer can repair an unavailable selection before the joint reveal. Payout expires access to the checkpoint and correction retains the saved choices. Ordinary Team Lock Pool, later Format Party, and Ranger Battle Lineup rules keep their existing entry points.

### Hidden Information (M10.2)

The authorized Preview command keeps the existing timing substep and captures final Party provenance privately. It defers published identities, roster evolutions and public reveal logs to the authorized start of each scheduled matchup. The server records which lineup actually began and uses that record to validate reported participants. Late Format choices and preselected Foresight targets can resolve during the blind window. Battle Reports and Parting Shot require normal Preview disclosure and miss that window. Earlier Open Preparation disclosure uses its own ledger. Reserve lineup IDs stay private until their matchup begins.

### Late Registration and Free Agency (M10.3–M10.4)

Gym Late Registration uses the shared Format selection ledger. Opening feasibility checks for a legal final six that can be extended to an affordable eight-member Team Lock Pool. Team Lock requires exactly eight and preserves the accepted sets. After Preview, the server revalidates and publishes all final six-member Parties together. Reserve Registration is unavailable when the Gym already uses that final-six selection. The personal Victory Road Late Registration retains its six-to-eight lock range.

Gym Free Agency holds each optional single replacement in the private Format ledger until every required Trainer has chosen or declined. The replacement editor starts from the finalized Party and uses its retained Badge assignments. Commit revalidates the queued Parties, retains unchanged locked slot snapshots and records the resulting Party identities for battle results. The personal Victory Road Free Agent keeps its immediate reveal when the Gym Modifier is absent.

### Open Books, Scouting Report and Partial Preview (M10.5)

Normal Team Preview stamps the locked held item on each publicly revealed slot when Open Books applies. The public read model uses the canonical stamp for live and historical views. Partial Preview stores up to two locked Pokémon IDs per Trainer in a server-owned ledger. Trainers can confirm zero. The save guard protects the choices and recorded matchup starts. Normal Preview skips the concealed slots, and the server reveals eligible lineup members at their scheduled matchup start.

Scouting Report draws one locked Pokémon per opponent when the final server Team Lock settles. It saves species, moves and Ability in a private record for each recipient, keyed to the Gym Modifier instance. Reload and payout correction reuse the same draws, and private delivery requires authority over the recipient and the current active source.

### Public Inventory (M10.6)

Both room read models derive the public consumable Token names and quantities from the current server inventory. The projection omits resource IDs and activation metadata. Changes appear on the next room refresh. Payout expiry removes access, and payout correction restores access to the same live inventory.

### Open Leads (M10.7)

The room owner opens lead selection after Team Preview, final Party changes and pending revisions. The server issues a Live Referee choice and stores each Trainer's exact selection in a private Gym ledger. The final valid choice publishes all lead species together. The scheduled matchup command puts the lead first in each Battle Lineup and stores that lineup in the matchup receipt. Reserve preparation keeps the lead in the battle six, and result validation checks both participation and the lead position against the receipt.

An unstarted schedule suggestion must leave private lineup decisions open. [Battle preparation](battle-preparation-commands.js) checks the match status, start records and receipts before accepting Adaptive Loadout or Reserve commands. In formats with an explicit server start, older saves may already point the report form at the next match. That pointer alone does not prove the matchup started. Connected players submit these choices directly without resaving their locked drafts.

Short Match keeps the exact Final Gambit exclusions in each submitted four. The matchup start removes them once, and the report form uses the started lineup size. [Completed Battle history](completed-battle-targets.js) checks each report against that lineup while crediting the full finalized Party and confirmed substitutions for Battle Phase targeting. A previously published lineup-only source stays stable on reload when it still matches the earlier calculation.

### Ability Draft and Move Draft (M10.11–M10.12)

Torment (M11.1) uses the ordinary authoritative Modifier instance and payout expiry/correction lifecycle. The Battle page reads the active instance and displays a manual-enforcement reminder. It does not validate turn-by-turn move use or claim simulator enforcement; that integration remains deferred by the user.

Their `battle-draft` post-roll adapter keeps the saved eligible pool and revision private, replaces all five offers, and uses the existing Referee response/negation machinery. Acceptance seals the Reroll stage; editing the assignment does not reopen paid randomness. Resolution correction restores offers and the exact Token through the existing undo receipt, retaining the generated replacement for replay. Candidate and assignment checks share Apex injection eligibility and canonical build-data keys.

The Gym draft ledger stores one current private offer per Trainer and Modifier instance. Team Building projects the offer and eligible Pokémon to the Trainer. Before the Trainer saves a choice, the Live Referee can replace the full offer using the saved legal pool and the existing Reroll response and undo flow. Revising a choice reuses the accepted offer, and the Trainer may leave the choice unassigned. The Team Lock validator uses the canonical Gym assignment to grant access to the exact Pokémon. The same permission flow applies Embargo restrictions. Payout expiry removes access and correction restores it from the saved assignment. Permanent Pokémon development continues to use its existing records.

### Identity Crisis (M12.1)

After Class preparation, the Action-entry boundary uses the Modifier's saved server seed to assign distinct eligible temporary Classes. The allocator respects Class replacement locks. Runtime Class consumers use the temporary Class instance while the server keeps the original instance and its counters in a private snapshot. On-obtain rewards and choices are skipped. Original Class names stay reserved during the temporary assignment.

End Shopping runs Class settlement against the temporary Class, then restores the original instance and records one paused Gym in its lifetime. The lifecycle patch returns only the affected Trainer Class fields and the restored Class state to the browser. The private snapshot stays server-side for boundary correction, which reinstates the same temporary identities.

### Classless Gym (M12.2)

The Class acquisition boundary ties a deferred reward bundle to its original session, Class instance and Classless Gym instance. That session can complete the wheel while suppression is active. End Shopping expires the Modifier after the other Class settlement hooks have evaluated suppression, applies automatic rewards and opens any remaining choices through the existing owner-authorized Class acquisition flow. End Shopping correction restores the deferred session and removes its rewards. Saved Professor draws remain available for replay.

Roulette Classless Gym and Identity Crisis validate saved Presence responses against the current Class instance and counter. Identity Crisis feeds a private seed to the existing temporary primary Class assignment and excludes Classes already owned. Classless Gym removal resumes deferred acquisitions in Action before applying a replacement. Correction restores the deferred sessions, their exact rewards and the activity rows reopened by removal. Roulette Restricted List keeps its ballot private until the simultaneous reveal. Its pending ballot gates Action exit, and removal ends only the source's active Restricts.

Roulette previews a Classless Gym removal using the same deferred acquisition resolver as the committed change. Automatic Action-time grants replay from their saved acquisition identities. Replacement eligibility sees the released roster and excludes Identity Crisis while a participating Trainer needs their current Class to finish an on-obtain choice. An unfinished opening Restricted List ballot also resumes in Action if its suppression ends there.

Controlled QA holds a second acquisition for that Trainer while rewards are deferred. The handling of an earlier reward bundle after a second replacement requires a gameplay ruling.

### Open Enrollment (M12.4)

Open Enrollment collects owner decisions after Class preparation. The Modifier ledger binds each choice to its original Class instance and reserves the selected Class across Trainers. The Action-entry boundary checks that each eligible Trainer has chosen or kept their current Class, then uses the same temporary replacement and End Shopping correction contracts as Identity Crisis. Classless Gym prevents a subsequent enrollment or removes the need to decide when suppression follows it.

### Double Major assignment and lifecycle (M12.3a)

M12.3c production delivery uses a small `secondaryClassView` projection attached to authoritative state responses. Class names and suppression are public; controlled Trainers receive the source identity and permitted charge fields. Raw `doubleMajor` records and seeds remain server-only. Browser Class access reads this projection, and shared saves never write it back. A null projection clears expired access; boundary correction restores the saved identity without rerolling. The existing Trainer card adds a compact secondary-Class label. Named and saved activation are accepted for controlled QA; natural rollout remains separately gated.

Gym entry resolves the effective primary Class before drawing secondary Classes without replacement from unoccupied Class names. The Modifier ledger retains the seed. A private Gym record stores the secondary instances and their counters separately from primary acquisition and age. End Shopping clears the secondary assignment through the shared lifecycle patch. Boundary correction restores that exact assignment.

Action Phase Roulette uses that same draw with its saved seed. Replacing Open Enrollment first restores the switched Trainers’ primary Classes through the temporary Class settlement. Correction retains the changed Class records, including private counters and earlier copied access. Removing Double Major preserves any newer copies that already occupy its secondary slots.

### Class ability sources (M12.3b)

The shared ability lookup resolves the primary and current Gym secondary records independently and applies suppression to each source. Classless Gym suppresses both. Cold Wave matches the affected instance, with older unbound records applied to the primary Class. Team access, Route vision, passive payouts and Fisherman actions reuse the existing authority and undo paths. Premium Selection keys its offers and charge inverse to the Class instance that paid for them.

Presence earns on the Ace Trainer source at Gym entry and binds each owner prompt to that instance, Gym and available count. Spending replaces only the affected Class record on the resolver's draft. Token and hostile reward resolution use the shared undo capture. Direct Rites and the Smog and Great Reset effects retain an exact counter inverse. End Shopping removes secondary Presence with its Double Major assignment, and boundary correction restores that saved assignment.

Spider Web records the granting Bug Catcher instance at server confirmation. Responses and Teleport revalidation use that binding, so a delayed effect cannot borrow a different Class instance. Legacy declarations without a binding still use the existing active-Class check. Bug Net and Metamorphosis record their sources on use, and Web Harvest checks the original granting instance before charging for the Token.

### Multi-Gym copied Class access (Classy)

`copied-class-access.js` extends the existing `doubleMajor.byPlayerId` secondary slot with reward provenance and cross-Series origin/duration. It does not create a second Class store. Classy replaces only the recipient's previous secondary instance, preserves the primary Class and never invokes acquisition. The shared ability-source lookup gates active access; the existing private projection delivers the controlled instance/counters. Eligibility remains source-specific.

New Double Major assignments replace older reward copies. Newer reward copies survive expiry of the earlier Double Major wrapper; no replaced copy resumes. Existing consumers bind to the exact secondary instance. End Shopping clears copied Ace Presence each Gym and retires copied access after its last covered Gym, using the private lifecycle inverse. Boundary capture/dispatch supports this without a Modifier expiry; unrecordable mixed saves are rejected. Series finalization preserves the same source record and counters.

Dual Citizenship reuses this slot and the existing temporary-Perk assignments. Its `startsNextGym` flag selects the next two covered Gyms rather than Vending's current/next period. Perk lifetime is independent of replacement of the copied Class. `copied-perk-expiry.js` settles the last End Shopping through the existing lifecycle path inverses for assignments and affected display names. The runtime checks duration/suppression independently; expired names cannot restore an ability.

New temporary grants record whether a genuine legacy Perk already existed. This distinguishes original ownership from an earlier temporary display mirror. Acquisition/replacement sees original and copied ownership separately; a rerolled replacement retains its temporary duration but not the old Perk's legacy ownership provenance. Ordinary Vending timing and Perk slots remain unchanged. These boundaries do not certify unimplemented Class/Perk abilities.

### Victory Road temporary primary Classes

victory-road-identity-crisis.js stores each reward's saved allocation and original Class records in private state.victoryRoadIdentityCrisis provenance. It reuses modifier-identity-crisis.replaceClasses/settle for exact temporary identities and restoration; it does not run normal acquisition. Activation occurs at the next authoritative Gym opening or Series finalization, before Class preparation. The second covered End Shopping restores originals with both Gym keys recorded as lifetime pauses. Existing Class consumers and suppression read the temporary primary record normally.

Class locks reserve affected primary identities from confirmation until restoration. Acquisition and simultaneous assignment exclude reserved original/replacement Classes and secondary Classes. Multiple disjoint rewards have independent schedules; no wrapper overwrites the one-Gym Modifier's overlay. Private save restoration, projection omissions and lifecycle inverses cover the new provenance. Next-Gym undo accepts only the browser's exact empty Action navigation initialization alongside the lifecycle patch; visits/operations and unrelated state changes remain rejected. Source response handling, Presence choices, whole-assignment Teleport and saved final confirmation reuse Class Shuffle.

### End Shopping modifiers (M8.2–M8.5)

The server settles Inventory Purge and Trade Deadline at End Shopping. A shared lifecycle patch carries exact inventory removals, cash receipts and modifier expiries. One boundary undo restores both modifiers and their resource changes when they run together. Inventory Purge saves exact opening Token IDs. A used Token's consumption receipt preserves it if the effect later restores the copy.

Trade Deadline uses current-Gym transaction decisions that still record a completed trade with an ownership transfer. The transaction command refreshes the participants' roster indexes after a trade and after its undo. The save path retains authoritative transaction records across browser normalization. Ceasefire suppresses settlement charges while the deadline still expires normally.

Token Holiday shares one receipt per Gym and Trainer across Referee roots, responses and direct Token commands. Confirmation removes the exact Token from inventory while the effect is pending. A successful effect returns the original inventory record with its existing lifetime. Direct command decisions keep their existing source-specific inverses and release the allowance on undo. An encounter Ball qualifies when its customization is granted at acquisition. Trade, destruction, stake and other resource payments use their ordinary contracts. The modifier stays active through Victory Road and expires at End Shopping.

Token Embargo uses the shared Token activation gate for roots, responses and direct commands. The personal Embargo status still owns its voluntary-trade restriction. Named Ceasefire and the Victory Road source share the protection checks and close at the same phase boundary. Named instances record expiry in the Gym Modifier ledger. Trade Deadline reads Ceasefire before End Shopping expires the instances so simultaneous settlement respects suppression in either activation order.

### Curse and Restrict modifiers (M8.1)

The opening command saves exact inverses for changed status records, legacy Restricts and Devolve overlays. A finite Curse records each applied duration modifier, and shared Token status creation applies the same extension to new Curses. Restrict declarations and resolvers consult Roster Amnesty before creating a Restrict. Payout ends new extensions and prevention while previously extended durations remain in the Curse record.

### Catch & Release (M7.12)

Permanent acquisition commands attach an offer to the resulting roster record with the acquisition identity and originating phase. The roster release command validates the offer and records the cash receipt in the existing release undo decision. Route release decisions also retain the originating encounter result for grouped undo. Snapshot saves protect both offer and payment evidence.

### Route Festival (M7.11)

Route Festival records a saved open Route at Gym opening and adds a tagged child opportunity to each paid exploration on that Route. The existing second-encounter relationship supplies sequencing, Action accounting, replay and grouped undo. Festival and the City Routes upgrade share the same second opportunity when both apply. An exhausted bonus pool settles as a recorded encounter without a catch.

### Discovery Bonus (M7.10)

Discovery Bonus captures each Trainer’s species at controlled activation and checks current ownership and same-Gym roster evidence. The acquisition payment helper attaches rewards to the same source decision. Multiple rewards each retain a cash entry with a single supported undo boundary. Old saved single-payment decisions retain their original undo behavior.

### Explorer’s Luck (M7.9)

The Route opportunity stores the revealed candidates while it is pending. The Route engine samples the second candidate without replacement and records permanent discoveries before selection. A versioned Trainer choice finalizes the normal result, keeping acquisition and reroll on their existing paths. The Route replay seed regenerates the same pair after host undo, and the shared-save guard rejects changes to the candidate list.

### Seasonal residents and Route closure (M7.8)

Native Season uses the Route migration sampler with its own hidden slot identities and regional weights. The private Modifier ledger retains each original resident. Payout swaps only the affected slots and Premium references, leaving encounter history and acquired roster records intact. Trail Closure supplies the closed Route number to the encounter engine and browser from the active Gym Modifier.

Roulette removal and correction check open encounters only on Routes with saved Native Season slots. A completed acquisition remains a roster record when the slot swap restores the original resident. A Route Festival bonus has its own opportunity and must settle before an affected Route can swap populations. Roulette Monotype Cup uses the live Party feasibility provider before Team Lock and the existing End Shopping expiry handler. The Campaign fallback runs only during Gym opening.

Roulette uses the same slot swap when removing Native Season. Replacement eligibility and the incoming draw see the restored residents. The correction record keeps changed seasonal slots and the affected resident IDs already known to Trainers. This lets correction restore the exact slots after a catch and detect discoveries made after the change.

### Type Draft (M7.7)

The Gym Modifier ledger freezes the standings groups, draft pool and private injection seed at opening. Public picks drive the Live Referee controls. Only the normal Route Action requests drafted residents. Its existing Action record determines whether the first-use benefit remains available. The standard injection sampler uses the saved seed, Route, Trainer and type for deterministic replay and leaves unfillable tier slots empty.

### Type Bounty (M7.6)

Type Bounty uses source-owned acquisition and undo commands. A matching permanent acquisition calls the shared bounty helper with its acquisition ID, recipient and acquired Pokémon. The cash ledger records the Modifier instance and acquisition together. Class, trade and Route undo reuse their existing resource inverses for the payment. Raw snapshot saves protect bounty ledger entries. [Scope and acceptance](docs/FOUNDATION_MODIFIER_CHECKPOINTS.md).

### Route Survey and Repel Grant (M7.5)

The Route rail submits Trainer choices through the controlled Gym Modifier command. The private Modifier ledger owns saved selections and undo evidence. Route Survey writes to the existing per-Trainer knowledge map. Repel Grant delegates selection and encounter filtering to the Route engine with a Trainer and Gym scope. Both choices use existing Route privacy projections. Only completion by Trainer is added to the public Modifier instance.

### Controlled Gym opening (F1)

`gym-opening-commands.js` owns named League Stimulus staging, resolution and host undo through `/api/games/:id/gym-opening`. Durable `game.gymOpeningLedger` holds source instances, receipts, audit and dependency fingerprints; `state.gymOpening` is a guarded public projection. Individual grant/reversal entries remain in the money ledger. Snapshot and generic undo guards preserve the projection/history and pending phase boundary. Responses reuse the compact Referee update contract; no routine full-state rollback copies are introduced. Named staging requires Demo Mode. The weighted opening adapter passes the saved selection ID to the same grant and undo handler. [Acceptance](FOUNDATION_F1_STATUS.md).

### Arena Trap server integration (B5.2)

`arena-trap-authority.js` supplies trusted eligibility and atomic team insertion to receipt-backed `referee-arena-trap.js`. Declaration, Smokescreen and Teleport reuse its exact-owner/Control/tier/Badge checks. `arena-trap-owner-commands.js` owns catalog-validated compensation; `player-draft-commands.js` handles authenticated overflow repair with causal undo. `arena-trap-save-guard.js` prevents snapshot forgery of grants, required membership and Badges. Private draft projection hides insertion metadata from other Trainers. `referee-lifecycle.js` expires linked compensation and locks at Battle Results through exact-field patches; existing boundary undo captures those changes. The browser uses these commands and no longer locally expires server-owned Arena Trap. See [B5.2 evidence](TOKEN_B5_STATUS.md).

Common Candy uses the authoritative Referee root resolver for its exact-instance permanent level penalty. Its target identity and declared owner are revalidated, and Substitute interception runs after response resolution but before the penalty. An intercepted single-target root resolves negated; receipt protection includes the consumed attachment, and authoritative undo restores it. Immunity/Counterspell share the existing receipt-backed negation/restoration path. The resulting level buff uses the same protected exact-holder records as Rare Candy; this does not enable Common Candy as a Snatch benefit.
> This document plans implementation and records system structure. It does not create gameplay rules.

# Rival Saga Architecture

During Shopping, the Shop commands store Gym-scoped orders outside shared gameplay state. Private delivery returns each account's controlled trainers' orders. The offline game persists the same line format locally. The order panel and End Shopping share catalog pricing, scaling prices, discounts and credit calculation. The host settlement validates all orders before delivering any purchases and recording their receipts in one game revision. Its inverse restores balances, inventory, counters, receipts and the editable orders.

Shop close derives Market Watcher's product menu from ordinary rival purchase receipts in the outgoing Gym. The `marketWatcher` step precedes Gym-End cleanup. A copy purchase links to its source receipt, records the winning discount, and closes one owner decision. A pass records the decision without a money entry. Host undo can reopen the menu and then the Shop.

Broke Boy Bonus records the eligible owner on the Gym phase at Shop opening. The Shop command saves the owner's selection. A cash choice writes an income receipt. A credit choice contributes up to $3,000 to the trainer’s single ordinary order at settlement. Closing Shopping ends access to credit from every source. Reversing settlement reopens the draft and restores its credit.

The Sell Mechanic adds exact inventory copy IDs and the chosen consumable’s assignment ID to the private order. End Shopping rechecks each copy and all trainers’ balances before charging activation costs, completing sales and delivering purchases. The settlement undo record restores the original draft, inventory, Perk use and affected balances together.

A private order line can carry independent one-based unit numbers for Shop Regular and Black Market. [Checkout](shop-checkout.js) compares actual savings against the same listed unit price before applying credit. Automatic discounts retain ties. Department Store, ordinary Shopping and cash-only Market Watcher share the winning source’s once-per-Gym receipt. Order edits spend nothing. Undo removes the receipt and restores the use.

Trade School attaches exact incoming Pokémon IDs to the completed voluntary transaction. Its Live Referee choice persists each pass separately and records the recipient of the permanent Level grant. The transaction command verifies the deciding trainer, current ownership, Gym use and request identity. Host correction reverses the choice before reversing the trade and preserves later eligible opportunities in decision order. The same Perk logic supplies connected and local play.

### Post-roll decisions (B6.2, internal foundation)

[Momentum Wheel](momentum-wheel.js) and [Double Grave](class-double-grave-wheel.js) authenticate their own owner commands and record retries. The [shared Reroll declaration](referee-route-reroll.js) checks the current spin revision and owned Token before opening responses. A retained Curse has a position within its spin. Replacement and replay address just that position. Inventory delivery stays with collection. Compare the [roll coverage table](PERK_IMPLEMENTATION_PLAN.md#roll-coverage) before adding sources.

`post-roll-window.js` separates an unresolved source result from each declaration's normal response chain. `post-roll-route.js` reads exact current-Gym Route result identity/revision and delegates replacement to the existing pool engine, retaining undo replay. Window transitions use copy-on-write and do not clone unrelated history. The authenticated Route command now delegates paid Reroll to `referee-route-reroll.js`, binding canonical Referee receipts, exact consumption/Payday costs, source settlement gates and private window undo. Replacement identities remain private and survive undo for deterministic replay. Never expose the internal `finish` outcome/seed parameters to clients. See [B6 status](TOKEN_B6_STATUS.md); Route paid rerolls now resolve only after their response chain; other source adapters and final B6.2 certification remain open.

### Purge authoritative boundary (B5.6)

`referee-purge.js` creates the global marker through immediate authoritative Sabotage confirmation. No response priority opens. After verified Battle completion and payout, the server settles all exact participants atomically, including brought rentals, before persisting the boundary. Existing lifecycle field patches deliver the release updates; routine confirmation retains compact authoritative updates. Source receipts and completed-history binding prevent fabricated or rewritten provenance. Snapshot guards protect unrecoverable releases and reject legacy client settlement operations. A host-only `undoPurgeBoundary` decision restores the entire accepted payout/cleanup boundary and historical source, without refunding the earlier declaration. Missing legacy authority fails safely for explicit recovery review. No runtime saves are rewritten by the migration.

### Revenge evidence and authoritative release

revenge-evidence.js captures verified current-Gym Curse coverage at authoritative Preview and Parting Shot revisions. revenge-equipment.js retains compact private equipment identities, never full set copies; forced held Items have no inventory link. revenge-authority.js intersects completed exact Battle participants with current offender ownership and binds two targets plus equipment at confirmation. referee-revenge.js resolves within the existing transaction, applying Substitute/resource protections, exact releases and Item destruction. Referee's existing private undo diff owns reversal; the snapshot guard protects released records and destroyed inventory identities. Private delivery provides only controlled-seat target options; revengeSources and evidence remain server-only. Teleport reuses the original bound Battle. Completed history accepts receipt-verified Parting Shot revisions. Legacy online post-payout mutation is disabled; missing historical authority fails safely. See [B5.5 acceptance](TOKEN_B5_STATUS.md).


### Knock Off blind matching

referee-knock-off.js resolves name-only Item/TM guesses from persisted private drafts or current frozen sets. Provisional legality validates public selections without probing the hidden set; supplied resource IDs and buildSlot hints do not select resources. The resolver derives a unique resource, applies existing protection operations, and atomically updates inventory and set links. The shared move-repair helper accepts an optional owner/filter/source label for lost TM access, retaining Move Deleter's default behavior. Alternative legal access avoids unnecessary revisions. Referee's private state diff owns rollback and parent dependency checks; public results contain no private set snapshots. The player UI uses trainer-first roster selection and a blind name field. For paired Knock Off, the first guess uses the ordinary Item or TM fields and the second uses `secondGuess`. Both must be valid before payment. Redirection replaces a target in place and keeps its slot’s guess. Older confirmed pairs without a second guess replay the original shared guess. The server previews each match before removing any resources. The resolved roster drives protection offers. The existing resolver then processes surviving targets against the current inventory, so a shared TM can be destroyed only once. Only successful hits count for recipient rewards. See [B4.6 acceptance](TOKEN_B4_STATUS.md).

### Haze species suppression and private revisions

Haze uses the authoritative Referee root with one or two distinct species anchors and per-copy protection. Its statuses suppress effective buff access rather than editing development. Rule context preserves Badge reductions and negative level penalties. referee-haze-repair.js updates affected current locked levels and opens existing private Sabotage revisions when suppression invalidates a set or lowers its EV cap below current investment. Membership, Badge allocations and unrelated sets remain frozen. Missing/ambiguous active drafts fail safely. The private Referee diff owns undo; shared operation results omit inverse snapshots. Existing player-team commands validate and commit owner revisions. Single-anchor Smokescreen redirects both the anchor list and species; multi-anchor Haze remains unavailable to that single-target response. See [B4.5 acceptance](TOKEN_B4_STATUS.md).

### Silencing private owner repair

Silencing shares Referee root/response/lifecycle handling but never uses automatic locked-set truncation. silencing-repair-commands.js opens per-owner records keyed by source status and Trainer. Authenticated player-teams commands select exactly two saved moves or recover missing choices/drafts from current private locked sets. Private draft projection hides rival records; API serialization excludes retry receipts. Generic saves reject edits to server-owned repairs. Command capture uses private Referee undo with causal parent checks. The UI flushes pending edits without persisting unrelated editor initialization during confirmation. Recovery appears above the editor when its locked set lacks a matching editable draft. See [B4.4 acceptance](TOKEN_B4_STATUS.md).

### Imprison and Sabotage set enforcement

Imprison shares authoritative standard-Curse resolution, response identities and lifecycle with the migrated item Curses. Explicit Curse timing permission is passed to the existing timing gate; it permits Sabotage after pending-choice checks without opening ordinary Control. `referee-curse-sets.js` updates only applicable fields of the current Gym’s private locked set after successful resolution. Draft configuration remains unchanged; the private Referee state diff owns undo and prevents stale reversal. No private set is copied into public resolution records. Expiry changes future effective configuration, not historical locked teams. See [B4.3 acceptance](TOKEN_B4_STATUS.md).

### Item-holding Curses

Toxic Orb, Iron Ball and Flame Orb share the standard Curse resolver and authoritative Referee transaction/response/undo paths. `forcedItemCurseTarget` in token-control-effects.js checks species-level exclusivity without treating protected copies as new legal targets. Browser activation/selection, server claim and confirmation, Taunt and Smokescreen use it; resolution independently rechecks conflicts. Catalog IDs retain explicit aliases to legacy contract IDs. Normal saved sets remain unchanged; effective private submitted sets enforce the active item. Lifecycle owns expiry and legacy status guards prevent client mutation. See [B4 acceptance](TOKEN_B4_STATUS.md).

### Historical rerolls

Wicked Blow and Surging Strikes share pokemon-reroll-plan.js for current-species tier calculations and unlocked unevolved replacements. Confirmations bind private completed-Battle provenance; Surging Strikes additionally binds an immutable ordered pair of exact IDs. surging-strikes-runtime.js retains separate serializable outcomes, and surging-strikes-resolution.js prepares both mutations on a cloned game before the existing Referee command persists the result. The command retains authorization/consumption/response priority, receipt retry, private diff undo and legacy snapshot protection. The authenticated historical read model also supplies Surging Strikes eligibility to the Trainer-first picker; browser filtering is never authority.

Payday costs are a server-only declaration concern in `payday-costs.js`: beneficiaries and stacked amounts come from authoritative current-Gym statuses, not client targets. Confirmation commits costs together with consumption, with paired public ledger entries and private idempotency receipts. Resolution does not charge again. Referee undo distinguishes resolution-only reversal from declaration/whole-use refunds; private receipt tombstones prevent replayed payments. Direct consumers wrap their existing commands before persistence and attach private payment identities to individual and extended Route-start undo decisions. Shared receipt tombstones prevent double refunds across those paths. Generic unsupported Class/Perk activations fail closed during Payday; automatic awards remain exempt. Production activation and fee confirmation are enabled; current-consumer acceptance is tracked in [B2 status](TOKEN_B2_STATUS.md).

### B2 Trainer restrictions (partial)

Embargo and Cold Wave join the authoritative root allowlist and legacy save guard. Their current-Gym statuses use server lifecycle cleanup, with exact unique Trainer identity checked before root resolution. Confirmation persists the Trainer identity in both activity and payload; Smokescreen updates both for Trainer-target redirects. Existing Perk evaluation honors Cold Wave without deleting ownership or prior gains. B2.1 adds `transaction-commands.js` for authenticated offer/accept/decline, private idempotency receipts, paired ledger entries and host undo. Connected clients use commands; local mutation remains only for offline/scenario play. Generic writes cannot change trades, Embargoed money/inventory/roster ownership, or completed trade resources/ledger. This prevents transfer bypasses without blocking authoritative system payments or forced transfers. Class acquisition/on-obtain belongs to the separate Class milestone, not a B2 prerequisite.

### B1.3 root repair and legacy compatibility

B1.5 generalizes the narrow Move Deleter timing path to `serverB1OrdinaryTiming` for the existing ten authoritative roots only. It uses the shared ordinary Control contexts, checks pending gameplay choices and completed payout, captures non-Action continuation identity, and revalidates that context before confirmation. Action destination races retain their exact decision checks. The connected picker sends B1 roots through this declaration path in all legal ordinary contexts; later roots are not enabled implicitly. Final acceptance tests include real non-Action HTTP resolution and Shopping browser interaction.

B1.4 adds `referee-legacy-authority.js` beside receipt-based save protection. It protects identifiable B1 records before a receipt exists, blocks generic activity endpoints, and requires private declaration provenance at the Referee HTTP boundary. Online local mutation helpers fail closed; authoritative handlers retain their current transport. Server lifecycle also owns recognized old timed records. Pending receipt-free chains are preserved for reviewed recovery, not automatically adopted. This is deliberately narrower than replacing the ownership-based generic snapshot model: unclassified development fields and initial imports still require a shared command-only cutover across future owning batches/B7. See the B1.4 entry-point and recovery inventory in [B1 checkpoint](TOKEN_B1_STATUS.md).

`referee-move-repair.js` creates private scoped revision windows when an authoritative Move Deleter root invalidates already-locked sets. The existing draft/team commands own editing and confirmation; `player-revision-scope.js` restricts these windows to moves, with server validation of replacement legality. Related windows share an operation identity, existing preview gates block unresolved revisions, Referee save protection covers the windows, and root undo captures their creation. The connected Move Deleter picker uses a narrowly enabled Team Building declaration path; this is not blanket server migration of other non-Action declarations.

Extra Ban's new declarations select species; optional existing roster anchors remain validated and carry their original Substitute semantics. Legacy Ban choices are derived from existing global rules and checked at declaration/resolution, without bulk rewriting saves. Valid Rage extensions adopt the old enhancement identity for server expiry; ambiguous identities reject. Direct legacy mutation entry points remain B1.4 audit work. See [B1 checkpoint](TOKEN_B1_STATUS.md).

### Trainer system suppression

Cold Wave uses `playerSystemSuppressed` to gate one Trainer's selected Class/Perk system for the current Gym; it does not mask resolved statuses or mutate ownership. `perk-runtime.sources` remains ownership evidence for acquisition/replacement, while `effectiveSources` and `has` gate new benefits. Visit commands capture effective sources when a visit starts; existing results are not recalculated away. Future Class ability execution must use the same suppression gate. Cold Wave's authoritative resolver remains outside the migration allowlist until the rules-first pass is complete.

### Live Referee incremental server migration

Smokescreen currently integrates with the Common Candy exact-instance root. The declaration command samples the player once and stores the result and original payload in its protected receipt. Resolution validates a legal replacement against that immutable declaration, preserves the original target for original-player/no-candidate outcomes, and changes the root target only after response priority completes. The production required-choice form sends the selection to `resolve-response`; it never rolls or commits the result locally for server-owned events. Brick Break/Counterspell use the existing receipt-backed response chain. Broader compatibility remains tracked in B1.2. Backend EventSource connections close on pagehide and reconnect on persisted pageshow so departed documents do not retain live-update connections.

Snatch supports pending new Pokemon buffs from Substitute, Rare Candy and Rage Candy Bar, plus conditional counters only to Snatch. It records the original source and the contested recipient separately in a protected resolution receipt. A successful inner Snatch supersedes its ancestors without negating them; the root verifies the winning receipt and applies one buff with original source attribution. A legally declared later Snatch losing its recipient completes without effect, allowing earlier ones to continue. No intermediate buff or post-resolution transfer occurs. Safeguard is no longer an eligible Trainer-wide benefit, but active Safeguard still protects its owner against Snatch. Exact identities, canonical legacy Follow Me inventory, target-bound retries, reload and dependency-aware undo remain enforced. Other buff-producing systems integrate separately.

Managed Rage Candy Bar lifecycle cleanup expires its status and linked Level/EV-cap buffs together. Client lifecycle patches merge exact affected buff fields with atomic conflict checks, preserving unrelated development. Repeat use extends duration rather than stacking bonuses. Authoritative resolution adopts preexisting Rage statuses with an explicit `serverManaged` marker without renaming their IDs or breaking buff links; receipts protect the marker and undo restores the pre-adoption state. Lifecycle accepts the marker only for Rage enhancement statuses in addition to existing server-prefixed IDs. Browser scenarios cover ordinary Gym 3 expiration and adopted legacy extension through Gym 5 with reload and clean saves. Untouched legacy statuses are not bulk-migrated by this path.

Current confirmation ownership derives from the server root allowlist. Immunity supports all ten B1 roots and the six implemented response types under Steven's general pending-effect ruling; Purge is explicitly rejected. Counterspell validates the exact original consumption and restores that Token on cooldown without reviving its negated effect. Later-source migration must supply the new source's authority and exception handling. Move Deleter validates canonical move identity at confirmation and resolution, stores current-Gym activation metadata and expires through managed Gym-end cleanup. Existing legacy move-restriction records retain their saved schedule.

Root resolution receipts track `protectedInventoryIds` in addition to changed status IDs. The generic save guard compares the current authoritative ownership/record values for those IDs, including absence after destruction, and protects linked effect operations. Incinerate uses this path for exact inventory removals; real server snapshots support dependency-checked undo without trusting client-provided rollback records.

Substitute and Safeguard confirmations acquire `refereeDeclarationReceipts` immediately, so generic saves cannot mutate their windows before the first response. Their shared foundation resolvers run inside the staged root command. Safeguard's canonical resource-category check applies current rules even to older saved statuses; managed cleanup handles its Gym-end checkpoint. Repo Office and Incinerate consult that shared protection check at the resource mutation boundary.

`referee-teleport.js` owns receipt-backed delayed declarations. Response resolution schedules an immutable declaration snapshot without rollback snapshots, and accepted state saves revalidate due returns once. Selective lifecycle field patches deliver the new interaction, delayed record and audit state to the browser without overwriting unrelated local state. Returned roots verify their original consumption through server receipt lineage, not caller-provided flags. The Series finalizer binds Gym 9 returns to the actual incoming region. Multiple due returns are serialized; no-effect returns drain without occupying the live window. Returned whole-use refund is intentionally blocked across the original declaration boundary.

`referee-boundary-undo.js` adopts only adjacent same-Series phase advances whose gameplay changes exactly match the server lifecycle patch plus timing fields. It stores actual before-values and an after-dependency snapshot through the existing host-reviewed undo service. Reversal restores timing, inventory and statuses atomically and marks lifecycle logs undone; repeating expiry creates fresh history. Mixed gameplay batches and later dependencies fail closed. Client rollback payloads are not trusted.

Managed lifecycle cleanup runs inside the accepted state-save transaction after authorization/version/guard checks. The browser skips these exact managed records and merges the response's selective lifecycle patch, retaining unrelated local edits and rejecting conflicting affected edits. The shared UMD lifecycle helper is served explicitly. Existing control handlers recognize server-owned chains from server response/history identities and use retry-safe commands; legacy chains remain separate. Phase advancement itself is still the existing host flow, not a new server phase command.

The staged root allowlist contains Restrict, anchored Extra Ban and Unban. Root identity is matched to the exact consumption; Extra Ban validates that the confirmed anchor still represents the declared species. Shared effect preflight precedes Substitute interception, and a Ban-anchor interception closes the whole effect while creating phase-scoped protection. Unban never routes through Substitute or removes Restrict. Receipt-protected status IDs include removed/replaced prior statuses. The same allowlist governs Immunity/Counterspell root support and tracked whole-chain refund eligibility. Species-only Extra Ban targeting and live control cutover are still pending.

Root Restrict resolution preflights on a discarded clone before consuming attached Substitute protection through the shared effects engine. Resolution receipts include protected status IDs for consumed pre-existing attachments as well as newly created effects, so generic snapshots cannot revive those attachments. The normal resolution undo boundary restores both sides of this mutation.

`referee-response-command.js` confirms exact inventory responses at `/referee/respond`. It previews supported effect legality on a discarded clone before committing consumption, child prompt, priority, History/audit and retry receipt. `referee-response-resolution.js` resolves supported Immunity/Brick Break/Counterspell at `/referee/resolve-response`, newest-first through shared priority. Current Immunity scope is species-wide Restrict negation under Steven's explicit ruling; unsupported target/effect combinations reject without mutation. Counterspell uses the shared exact-inventory restoration helper; Brick Break constructs a canonical temporary copy. Resolution-only retries cannot replay an undone operation. The browser transport supports these commands but live buttons are not cut over.

Passes and response declarations now use the same dependency-checked Referee undo adapter as resolutions. Each reversal restores that decision boundary; later gameplay decisions must be undone first. Whole-use cancellation can reverse a fully tracked chain in a discarded clone, validate the root refund, then atomically restore original inventories and cancel the interaction. Untracked responses, additional costs and unrelated later decisions fail closed. Managed inventory protection includes every linked consumed/restored Token and temporary copy. Expiry and remaining response types still need migration before general UI cutover.

Host command `undo-referee-use` cancels a supported Restrict interaction and refunds its exact Token, including all fully tracked response declarations/copies when present. Ordinary `undo` reverses only the selected Referee decision. The same conservative dependency check applies; additional declaration costs and untracked legacy responses remain unsupported. The undo view reports whole-use availability for a later explicit UI choice.

The staged browser `sendRefereeCommand` transport persists identity-scoped retry IDs in session storage, coalesces matching in-flight requests, and refreshes confirmed server state without optimistic gameplay edits. Ambiguous failures retain the request ID across reloads; definitive rejection clears it. The existing live buttons are intentionally not wired to it until the supported interaction boundary is complete. Background-safe refresh avoids discarding newer local edits.

`referee-resolution-undo.js` integrates staged Referee decisions with the existing host-reviewed undo service. Ordinary undo restores the selected decision boundary; whole-use undo explicitly restores the supported full chain. `referee-save-guard.js` uses game-envelope Pass/Respond/Resolve receipts to identify managed interactions and reject snapshot/legacy-endpoint mutations of their progress and effect records. These protections activate only for command-owned interactions. Client cutover must still account for lifecycle expiry, unsupported effects and additional cost hooks.

The staged `/referee/resolve` operation delegates to `referee-resolution-command.js`. It supports confirmed, fully passed Restrict, either uncontested or after every response has a verifiable server-resolved/server-negated outcome, using the shared Control controller. Its transaction includes effect/status mirrors, terminal prompt/situation, History/audit and an envelope-level idempotency receipt. Unsupported or unresolved response chains are rejected rather than partially interpreted.

`referee-priority.js` now shares current-prompt selection and priority computation between browser and server. `referee-pass-command.js` supplies a staged versioned, idempotent Pass command with atomic Activity/log persistence at `/referee/pass`. Its final pass does not resolve an effect. Keep the live button on its existing path until resolution and generic-save protection can be switched alongside it; otherwise old local saves could overwrite command-owned progress. Receipts currently persist on the game envelope, outside the generic state snapshot.

Preserve the existing interaction UI and shared rule helpers. The legacy response POST now uses the shared room-authority seat policy, rejects persisted unopened response windows, and handles duplicate response IDs before merging client snapshots. These are compatibility-path safeguards only: it still accepts new response snapshots and is not the authoritative effect resolver. The remaining migration must combine priority/legality checks, exact resource consumption, resolution, logs, retry receipts and protection against generic-save/status bypasses. Browser optimistic mutations must move to acknowledged commands at that boundary; changing only one of those paths is not multiplayer certification.

### Staged Perk acquisition transactions

Connected acquisition is now active: browser claims/declines/manual offers use the command endpoint with identity-scoped retry IDs; generic PUT enforces `perk-save-guard.js`. Successful state saves reconcile earned offers and return the authoritative Perk system so the client baseline remains aligned. Manual offers require owner-controlled seats and Demo Mode. The local/offline/scenario implementation remains separate. Earlier staging notes below describe the migration history, not the current activation state.

`perk-undo.js` now captures claims/declines for the shared host-undo mechanism. It restores prior ownership and the selected offer while retaining other offers' refreshed reveals. Its conservative whole-gameplay dependency snapshot excludes only explicit navigation/audit keys. `perk-save-guard.js` compares normalized ownership/offer state and permits canonical Vending expiry, but is deliberately not attached to generic saves until all live client Perk writers migrate.

`perk-acquisition.js` isolates offer/ownership mutations from transport. It returns a cloned state and an explicit outcome (including refreshed offers requiring another selection), uses server-side randomness by default, and accepts deterministic dependencies for tests. `perk-commands.js` exposes these transactions at POST `/api/games/:id/perk`, authenticates the acting Trainer, enforces version and retry receipts, and writes logs. The browser has not switched to this endpoint. Generic snapshot protection and dedicated undo remain prerequisites for replacing browser acquisition. Existing catalogue coverage remains a separate concern.

### First-pass passive Perk integration

`perk-battle-choices.js` validates Bench Warmer and Small Sponsor for the connected Trainer command and offline Perks panel. A choice is keyed by Gym, trainer and Perk. Linked rooms project these records to their controlling seats through the private snapshot boundary. Bench Warmer uses the same registered party lookup as the payment resolver, including archived Preview recovery. Its Levels and the sponsored matchup’s KO award settle through the existing Gym payment and correction paths.

Pokerus, Homegrown, Specialist Bonus and Iron Wall share the registered party lookup with Fresh Rotation and Stubborn. Gym Results commits their changes through `perk-party-levels.js` in connected and offline games. Specialist Bonus uses the locked form lookup used by Type Sponsor. Iron Wall reads the trainer’s side of each completed matchup in the current Gym. Only Pokerus and Homegrown expire on benching. Each grant uses the standard Pokémon development record and identifies the Perk, trainer, Gym and Pokémon. The connected payment receipt retains the added and removed Levels for correction after reload.

Clearance Hunter, Quest Log and House Player use `perk-runtime.js` in both browser and server destination starts. Assignment records are preferred over display-name mirrors; inactive assignments cannot be revived by a stale name. Legacy name-only saves remain supported, with a specific exception preserving permanent ownership predating a temporary copy. The helper returns source references for visit attribution and evaluates Vending expiry without mutating state. Benefits are applied once at visit creation, not on render, and are retained by existing visit snapshots and replay infrastructure. VIP replacement benefits take precedence rather than adding to the Perk benefit.

This helper is deliberately scoped to three passive consumers. Other ability consumers and the legacy normal-offer acquisition flow are not migrated or certified by this change.

### Vending Machine staged visits

`temporary-offer-commands.js` hosts both Dragon and Vending authoritative start/resolve sessions. Vending preparation records equally weighted offers and legal choice identifiers; effect-specific resolvers revalidate selections before mutation. Talent Lottery retains the active Action operation until its move choice completes. Visit snapshots include Vending effects, shared follow-ups and Perk assignments so reverse-order host undo restores rewards and access without rerolling revealed results. Random replays and request receipts remain outside those state snapshots.

The client renders the saved session in the ninth destination and resumes it after reload. Local form selection is scoped to game/account/identity/session/stage; request retries retain their identity. Shared reward panels are independent of owning Machine access and use the existing recipient-authorized `vending-followup` command. VIP descriptions reuse the reviewed eight-location mapping; effects still resolve through the canonical destination commands. Private Data Breach delivery remains in Team Preview, not this Action UI.

### Route Pass paired encounters

The existing Route Action record represents an individual encounter; Route Pass links a zero-additional-cost child to its parent with `routePassParentId`/`routePassChildId`, sharing the original spend. Both records participate in pending-operation checks, but only the parent counts toward Action usage. The second opportunity is created at commitment and revealed after parent acquisition. Acquisition returns the next encounter identity for browser navigation. Distinct replay keys retain both draws, while history groups child reveal/acquisition decisions under the parent for whole-Action undo. No free encounter inventory Token is created.

### Pokémon Center Platinum benefits

The protected Center visit captures `centerPlatinum`, visit-local `restorationCredit` and `platinumImmunityUsed`. Shared quotes spend restoration-only credit first, then general Center credit; only the latter mirrors to persistent player credit. Free immunity uses the standard service command and temporary Token but leaves the paid escalation counter unchanged. Service snapshots include both mutable benefit fields, while treatment undo retains its existing whole-session snapshot. UI quotes use the same helper and show the restoration balance separately.

### Department Store VIP integration

The server captures `departmentVip` on the protected visit and gives upgraded clearance draws a separate replay key. Shared pricing supports free VIP clearance and full-value sales without changing normal purchase or Token Counter calculations. `soldProducts` holds each sale; `soldProduct` remains the last-sale compatibility field. Transaction snapshots include the full sales array, allowing exact per-sale undo and preserving older visits that only have the singular field. Final-sale inventory flags enforce the free pick's resale exclusion.

### Graveyard License valuation

The protected Graveyard session captures the Vending upgrade at entry. Sacrifice values use the shared Vending multiplier before existing total-based capacity, Rite-count and severity calculations. The server persists adjusted per-Pokémon values and total; ordinary release valuation is not modified. Existing sacrifice snapshots restore the roster/session on undo and replay preserves the revealed offers. Client preview and selection totals use the same multiplier and the active visit entitlement.

### Bulletin Insider draft integration

Bulletin visits freeze the Vending upgrade as a protected session field. Insider uses a separate six-quest replay entry while ordinary and Quest Log drafts keep their existing replay keys. The existing discard command removes one quest at a time until three remain, with per-command snapshots for undo and an explicit history of Insider discards. Confirmation, rerolls, completion and private authority reuse the normal Bulletin flow; the client renders a remaining-selection count instead of a separate upgrade interface.

### Ranger Contract pricing and reports

Vending location upgrades are evaluated when the authoritative Ranger visit starts and frozen as `rangerContract` on that session. `temporary-vending-rules.js` supplies the shared Field Service price calculation; server purchases and browser quotes consume the same helper. Private report grants derive the two-per-opponent limit from the protected session, retaining normal Team Preview disclosure. Next-Gym entry is checked both by the server visit and the client destination confirmation gate. This dependency does not enable the unfinished Vending visit itself.

## Queued encounters within a Route Action

[Family Reunion](perk-family-reunion.js) queues a fresh opportunity when a trainer settles a Route acquisition by retrieving an eligible Legacy copy. The replacement has its own declarations and result. Its link to the original visit groups both catches for undo and retains their roll order for replay. Existing queued encounters follow the replacement.

Route effects that roll several encounters stop as soon as a draw returns a hazard. The encounter resolver then consumes the exact Infestation and settles the loss before resolving theft. Déjà Vu retains either the private offer or the terminal hazard and theft category for correction. [Route rerolls](route-roll-commands.js) · [Infestation settlement](infestation-runtime.js)

Déjà Vu stores its offered resident IDs on the unresolved Route result. The owner receives the options through the private Route projection. The original encounter revision stays current until the server accepts a choice. The server retains the offer for replay after correction. [Route rerolls](route-roll-commands.js) · [Private Route projection](route-private-runtime.js)

Cartographer writes to the owner’s existing private knowledge on settlement of a paid root encounter. Its server-only replay record uses the Route and the owner’s visit ordinal in that Gym. Acquisition and reroll correction reverse the knowledge change with the originating encounter. Owner projection and snapshot validation reuse the standard Route privacy boundary. Free duplicate rerolls retain their replacement on the server across both individual and whole-visit correction. [Cartographer](perk-route-cartographer.js) · [Route rerolls](route-roll-commands.js)

Encounter Pro and existing Route visit bonuses use the same sequence. Each additional opportunity points to the original Route Action for spend counting and grouped undo. Each preceding Action record points to the next opportunity’s Action record for draw order. Only the original visit records Encounter Pro use. The bonus kind distinguishes its saved random roll from the Route Festival or City Gate bonus on the same visit. [Route command](route-action-commands.js) · [Visit correction](route-start-undo.js)

## C25 — Ban and Move Deleter legality ruling

December 7 supersedes the earlier C18/C19 Presence Ban exemptions below. Extra Ban and Event Ban ballots no longer offer or spend Presence; Move Deleter remains a global move-legality rule without Presence exemptions. Existing ordinary protections are preserved. Historical Ban exclusions attributable to saved Presence choices are ignored by shared species-status reads without rewriting saves or undo records; legacy Event Presence exclusions no longer bypass server lock checks. Old pending Event Presence screens require host ballot reopening; their obsolete protection command now rejects with recovery guidance. Historical Presence expenditure is not automatically refunded.

Verification: 95 opening/Presence command tests passed, including primary/secondary Ban legality, persistence and host correction. Focused integration adds historical-exemption and Move Deleter Presence cases. Browser QA remains outstanding. Quick Ball release-cost ruling is now settled; its Presence continuation remains the next implementation batch. Restrict and unrelated direct effects are unchanged by this bounded ruling.

## Vending shared-reward lifecycle — 2026-10-24

`temporary-vending-mutation.js` applies the tier-capped species reroll without replacing the Pokémon instance or its development, using existing tier/evolution providers and saved entropy outside undo snapshots. `temporary-vending-perks.js` owns Gold eligibility, temporary assignments and copy choices. `temporary-vending-followups.js` is dispatched by the existing temporary-action endpoint and has its own host-undo type; the originating Vending session must be completed before a rival can claim or decline.

`temporaryVendingFollowups` is protected state. Parasite assignments use `vendingTemporary`, `beyondSlots`, source Series/Gym and the original source session. The shared Vending scheduler expires both owner and copy at that same two-Gym deadline, including across played Series, and releases display mirrors exactly once without deleting independent ownership. Server reads, persistence and client saves apply it. Snapshot validation derives expected scheduled changes at the incoming Gym before comparing managed assignments/follow-ups. The Machine itself is still gated pending VIP and visit UI completion.

## Vending consequence and report boundaries — 2026-10-24

`temporary-vending-rules.js` is shared by Action allowance and team validation: Overclock changes the real allowance, while Redline is an exact-instance battle exclusion, not a removable Restrict. It also supplies current-Gym upgrade and next-Gym location lockout predicates. Frontier and Game Corner consume those predicates at authoritative entry and save their visit credit rules. Shared saves reject changes to Vending effects and server-owned sessions.

`private-gameplay-delivery.reportGrants` combines Ranger visits with completed Data Breach entitlements. The latter freeze opponent identities at award and reuse the existing private Battle Report records and command, with per-grant target limits. The report is earned in Actions but received only at Team Preview. The return inspection can target only the Vending visitor, not other rivals. No private sets enter the public Vending session or gameplay log. Vending remains disabled until all offer resolvers and its command/UI flow are complete.

## Saved Dragon Deal visits — 2026-10-24

`temporary-offer-commands.js` implements authoritative start/resolve commands behind the temporary-action endpoint. An Action-service session owns the fixed recipient, revealed offers and pending choice; the normal operation readiness gate prevents skipping it. `temporary-dragon-deals.js` validates and applies the selected effect on a transaction clone. Separate start/resolve undo decisions restore protected gameplay fields and Action-operation state, while game-level replay and closure caches stay outside undo and public delivery. Completed reservation normalization is explicit so reload does not invalidate undo.

`temporary-delayed-rewards.js` applies exact, scheduled Trial rewards once at their original two-Gym expiry, independently of Restrict removal. Both client saves and server persistence run the shared helper. Snapshot validation compares the expected schedule at the incoming Gym; unknown or rewritten schedules are rejected. Series-transition handling recognizes only statuses linked to completed authoritative Trial/Bargain sessions, preserving existing unknown-effect blockers. The helper uses the actual played Series order for cross-Series rewards. Vending remains unconnected to this command flow pending its effect-specific implementation.

## Temporary sanctions and offer foundations — 2026-10-23

`temporary-action-sanctions.js` uses the existing atomic temporary-visit transaction and species status/interception engine. The shared picker retains multi-selection across Trainer tabs without switching the active tab back to the first selection. Sanctions costs, closure and undo use the same authoritative boundary as the six prior destinations.

`temporary-offer-data.js`, `temporary-offer-draws.js`, `temporary-delayed-rewards.js` and `temporary-dragon-deals.js` are unconnected groundwork for multi-stage destinations. They are not loaded in the browser or dispatched by the server. Saved revealed outcomes must remain outside undo snapshots; private draws must be removed from public projections when integrated. Delayed rewards must be committed authoritatively at their scheduled expiry independently of early Restrict removal, with shared-save guards and lifecycle/undo tests before activation. Neither remaining destination is enabled by these files.

## Development reset boundary — 2026-10-23

`development-reset.js` creates a fresh gameplay record while explicitly retaining room metadata and canonical Trainer ownership. `POST /api/games/:id/development-reset` authenticates the owner, checks the version, saves a full pre-reset backup outside game listings, atomically writes the new record and broadcasts the revision. Runtime receipt/lock/replay fields are not carried across reset. The browser cancels scheduled saves, waits for outstanding writes, confirms destruction, sends an idempotent reset command and reloads the authoritative state. Shared visual conventions live in [UI decisions](UI_DECISIONS.md).

## Temporary Action grants — 2026-10-21

Fusion Lab uses `temporary-action-fusion.js` in the atomic temporary visit transaction. A clearable `fusion` effect unions donor access with native access; shared context resolves nested access lifetimes. Separate persistent `fusionHistory` on both participants prevents chaining even after buff removal. The donor uses status Removed, rosterType Released and unrecoverable=true, matching existing roster exclusions and normalization. Snapshot protection covers effect/history plus consumed donor availability. Browser normalization preserves history; host undo restores the complete pre-visit records. Estate capture also understands active Fusion-derived access on a donor.

Inheritance captures customized donor access through `inheritance-capture.js`. Added access is stored under the outer Inheritance effect with original lifetime metadata. `team-rule-context.js` filters and combines eligible nested access at read time, allowing expiry without mutating the saved snapshot. Chained Inheritance preserves the prior access identity and deadlines. Recognized legacy labels are included, except mirrors already owned by structured grants. The customized-donor restriction is removed following Steven's 2026-10-22 ruling.

Estate Office uses `temporary-action-estate.js` in the common atomic visit transaction. A permanent structured `inheritance` effect carries donor identity and species Move/Ability catalogues. Shared access rules replace native access with those lists; existing buff suppression/removal restores native access without rewriting recipient identity. The donor uses normal release fields and ownership indexes. Snapshot guards protect Inheritance records; host undo covers both Pokémon, history, payment and access. Customized donors currently fail closed pending clarification.

Estate Office uses `temporary-action-estate.js` in the common atomic visit transaction. A permanent structured `inheritance` effect carries the exact donor ID, donor species and species Move/Ability catalogues. Shared access rules select those lists instead of native access; existing buff suppression/removal controls restoration without rewriting recipient identity. The donor uses normal release fields and ownership indexes. The common snapshot guard protects Inheritance records; host undo covers both records, history, money and access. Customized donors currently fail closed pending a rules clarification.

`reassignment-legality.js` now supplies shared recipient checks for permanent Frontier Move/Ability grants using the original offer family, canonical species data, tier map and customization policy. Move records change only their exact Pokémon target when moved. Build data loads on opening Reassignment; unavailable data fails closed until loaded. Temporary-action undo snapshots canonicalize blank derived evolution-line IDs to tolerate this lazy hydration without ignoring gameplay mutations.

Reassignment Office now uses `temporary-action-reassignment.js` inside the same atomic visit transaction. Shared options enumerate only supported permanent scalar buffs (`levelBonus` and `badgeReduction`); unknown transfer rules fail closed. Commands validate the complete transfer batch before moving original records, maintain display-label mirrors, attach an identity-bound permanent Badge reduction and record Pokémon history. Full Pokémon/history snapshots join the existing host-undo guard. Other buff families need dedicated target-legality adapters before becoming selectable.

`temporary-action-runtime.js` is shared browser/server code for source-identified grants, owner/Series/Gym availability and per-grant visit/closure history. Persisted grants live in `state.temporaryActionGrants`; the ninth-slot adapter derives labels and choices from them. Demo Mode exposes all nine destinations automatically, materializing a deterministic player/Series/Gym grant only on a successful visit. Closed Demo grants stay closed; switching Demo off hides them. Four unimplemented destinations are explicitly preview-only; Reassignment and Estate expose their supported subsets. Client-local cycling never executes gameplay.

`temporary-action-commands.js` owns Black Market, Repo Office and Swap Meet atomic visits, duplicate receipts and host undo through the authenticated `/temporary-action` endpoint. `temporary-action-options.js` shares catalogue-backed asset pricing and roster choices with the client; `temporary-action-transfers.js` preserves exact asset/Pokémon identity and clears current draft references on swaps. Revealed closure draws live in server metadata keyed by grant and visit number, outside undo snapshots, so replay cannot reroll. The general snapshot path rejects grant changes. Future reward resolvers must invoke the grant function in their authoritative transaction with an explicit first eligible Gym; Demo availability is not reward delivery.

## Series competitive tiebreak records

series-tiebreak.js resolves dedicated round-robin records in state.seriesTiebreaks, separate from normal battleRecords and reward calculations. series-settlement.js invokes that resolver only after objective standings criteria fail. The existing Series command endpoint owns result entry and latest-result correction; source fingerprints prevent ranking inputs from drifting during a tiebreak. Remaining tied subsets receive subsequent rounds. The host-facing interface and generic undo presentation remain follow-up integration work.

## Player collection workspace — 2026-10-16

The Player Sheet uses a 70/30 Pokémon/Inventory layout beneath the unchanged Trainer Card. `ui/player-sheet.js` owns ephemeral tabs and keyboard navigation; switching tabs never writes gameplay state. `ui/player-sheet.css` scopes compact sprite tiles, responsive columns and bounded panel scrolling to the sheet. Current roster, Battle Box (`legacyPool: battle-box`), inactive Legacy History and release-history records remain separate. Capacity display follows the server capacity of eight plus three per completed Series; this view does not initialize, retrieve, transfer or swap Pokémon. Those operations remain in Legacy Access and its server commands.

The sheet sorting preference is UI-only: MVP (default), Natural Tier or Name. Current Series uses `derivePokemonStats({series: state.series})`; Legacy pools use overall derived stats. MVP sorting uses the unchanged score formula, then natural tier, scoped KOs, name and record ID. Released records retain newest-release-first ordering (undated records retain source order). No leaderboard rules or stored statistics change. TM tiles reuse the shop’s type-colored disc renderer with a neutral fallback; single-copy quantities are omitted.

Existing Pokémon action-menu delegation and inventory activation permissions are retained. Inventory duplicates aggregate for display; actions retain an existing inventory instance ID. Each collection renderer has independent error/retry handling and empty/loading states. The former full-width heading and three inventory panels are replaced by local tab counts. Browser coverage checks roster separation, UI-only tab changes, token aggregation, existing detail menus, error recovery and mobile overflow. New UI files must be in the server static allowlist; restart the local backend after updating it.


## Full-width Trainer scenery — 2026-10-12

The visible Trainer sheet now removes the workbench border/padding and rounded hero boundary. Scenery begins directly below navigation, spans the available page width, and fades continuously to a navy surface before the roster. The card keeps its existing dimensions/layout; localized translucent gradients and text shadows replace the heavy upper scrim, while perks/effects retain a dark surface. This styling is scoped to the visible Player sheet, preserving other pages and Live Referee docking space. Registry entries optionally set scene scale and transform origin; Lumiose uses 1.16 scaling from center-top and an 8% vertical crop position to expose the tower beside the right stats. Mobile retains a separate landmark crop. Browser checks assert edge-to-edge hero bounds, no outer border/rounded corners or horizontal overflow at 1440/700/390/320px, along with existing save/preview/permission checks.


## Trainer background registry and Lumiose hero — 2026-10-12

The approved Lumiose image is stored unchanged at `assets/trainer-backgrounds/lumiose-prism-sunset.png`. `ui/trainer-backgrounds.js` registers its label, region, desktop/mobile crop, cover sizing, overlay preset and landmark placement note. Adding artwork requires one local image and one registry entry; the selector and preview derive from the registry. `player.trainerCardAppearance.scene` remains the single saved background ID, with existing scene IDs supported and Lumiose the default for missing/unrecognized IDs. Failed images fall back to local Moonlit scenery without changing the saved selection.

The hero shell owns the scenic layer; the existing trainer identity card overlays it with a readable central scrim and a dark lower fade. Mobile uses a shorter scenic strip with a separate focal point. Roster/inventory/body backgrounds remain unchanged. Preferences includes a live thumbnail preview; a failed thumbnail also has a fallback. Browser verification covers responsive layouts, actual Lumiose image loading, selection/preview, saved ID reload, legacy/unknown IDs, hero-only placement, and a simulated image failure. No game rules or runtime saves were edited.


## Series timer cleanup integration

series-transition-cleanup.js is shared between preview simulation and finalization. The preview clones state before invoking trusted expiry helpers; finalization runs them on the command clone only after readiness succeeds. Cleanup records persist with the transition. The helper does not advance phase or fulfill facility reward choices.

The [Series cleanup](series-transition-cleanup.js) and [preview](series-transition-preview.js) share the source and duration checks for scheduled Format rewards and Limit Break Training. Format replacements apply in the collection Gym. Ordinary Gate results cover the following Gym. Limit Break's voluntary cost follows its original Gym and the actual Series order. The [shared duration checks](token-control-effects.js) retire Meta Maker and Bitter Fragrance at the boundary even in older saves marked for carryover.

[Fully Paralyzed](class-fully-paralyzed.js) requires a following Gym in the same Series. The shared transition cleanup retires active restrictions and pending records from older saves. The [access checks](fully-paralyzed-access.js) also ignore previously bound carryover records in saves already advanced to Gym 1. Sound KO Silence uses exact roster identity and ordinary outgoing Curse cleanup.

## Host Series finalizer connected — 2026-10-11

series-transition-finalize.js consumes the read-only preview as its readiness check and operates only on the command layer’s cloned game. The standard command persistence path commits once. seriesDraftArchives lives outside state and is excluded by server delivery; clearing current teambuilder does not modify serverLockedTeams or keyed historical battleTeams. Incoming phase starts at preGym; subsequent Start-of-Gym flow remains the existing implementation. Unknown active cleanup dependencies block instead of being silently erased. The client Next Series path uses this command in linked rooms; unlinked legacy behavior remains separate.

## Series settlement — 2026-10-11

series-settlement.js calculates the standard-Series ranking from saved Series scores and Rival Battle records. series-transition-commands.js executes settlement only for the room owner, atomically on a clone with expectedVersion and receipt handling. state.seriesSettlements retains the exact placements, award amounts and source IDs. It is an automatic award with no player-decision undo. The final coordinator must require settlement and preserve these historical dependencies. The existing Gym payouts and scores still originate in legacy client pathways; this module does not establish server authority for their original calculation.

## Trainer controls in the game menu — 2026-10-11

Removed the floating control row above the trainer card. The existing header trainer dropdown handles switching. Customize trainer card and Header theme now live under Menu → Preferences. Pending trainer notifications also appear there, only when the viewer has access and pending entries exist; their existing resolution actions remain available. Profile and notification popovers anchor to Menu after its drawer closes. Focused browser checks cover menu placement, empty/pending notifications, profile save/reload and desktop/mobile card layouts.


## Carryover UI and final-Shop timing — 2026-10-11

series-transition-ui.js mounts a carryover panel in Gym 9 Shops and uses authenticated command transport with identity guards and retry IDs. Linked Series changes are rejected by series-transition-commands.snapshotConflict, and the old client advance path explains the unavailable finalizer. Final-Shop pricing counters and Badges survive Gym 9 payout; transition reset timing is separated from reward payout.

## Series transition coordinator boundary — 2026-10-11

series-transition-commands.js owns authenticated carryover confirmations and integrates undoSeriesCarryover with existing host undo. series-transition-roster.js is a pure roster/shuffle operation; it is not called from the live phase cycle yet. The future coordinator must validate final Results/payout and Shopping completion, revalidate all choices against current records, perform cleanup, call the roster operation and persist the entire new-Series boundary atomically. It must not expose the random provider to clients or offer an undo for automatic transition/shuffle. Keep historical battles and private locked sets keyed to their original Gym; do not erase them to clear new-Series drafts.

The old app.js nextGym path still advances Series client-side and offers phase undo; replacing that writer and closing snapshot bypasses is required before claiming authoritative Series transitions. Rental/facility cleanup and unknown timed effects must not be silently discarded by the roster helper.

## Existing-save Legacy initialization — 2026-10-11

legacy-initialize.js handles an explicit initialize command through the seat-authorized Legacy endpoint. state.legacyBoxInitializations is keyed by Series and player, records capacity/time/selected identities and is protected by the shared snapshot guard. The command refuses existing Legacy assignments or current-Series Legacy visits, so an emptied box cannot be replenished by resetting setup. Capacity uses the configured Series order with the canonical regional order as fallback. Existing assignments and runtime saves are never silently shuffled. This is a recovery path for unassigned saves, not the full Series-transition implementation.

## Legacy command integration — 2026-10-10

legacy-commands.js exposes seat-authorized, versioned commands through /api/games/:id/legacy. legacy-visit.js reuses shared destination reservation, visit and operation accounting. legacy-services.js applies roster transitions, consumes exact Ticket records, saves private random replay, completes the operation and captures host undo checkpoints. Replay is retained outside reversible state and keyed by Series/Gym/player/Action number. Shared-save guards protect sessions and Legacy membership; response serialization hides receipts and replay.

The interface and existing-save initialization are not connected. The service layer currently supports one selected service per visit, with random reveal followed by a separate choice. Ticket records must have canonical catalog identity; compatibility with older granted records remains to audit before enabling the interface.

## Legacy roster transition boundary — 2026-10-10

The server-only legacy-roster.js module uses existing pokemonRecords identities. rosterType Legacy plus legacyPool battle-box identifies Battle Box membership; other Legacy records are inactive. Retrieval changes rosterType to Active and removes legacyPool; Transfer swaps membership without creating records or granting current roster eligibility. Released/Removed records and rentals are excluded. Each operation returns cloned state and synchronizes ownership lists.

This module is not an authorization boundary or an HTTP endpoint. The future Legacy command must enforce seat, Action timing, accepted visit, Ticket accounting, current team references, private replay retention and undo dependencies before committing its output. Existing client writers remain unmigrated; do not treat membership as protected until the command and snapshot guard are integrated.

## Roster release save boundary — 2026-10-10

The shared-state endpoint invokes roster-commands.snapshotConflict before accepting saves. Existing roster-release lifecycle fields require exact identity and metadata preservation, including one record per ID. Explicit recovery commands and host undo update authoritative state directly; subsequent ordinary saves compare against that updated state. Initial state creation remains a distinct setup boundary. This is a targeted guard, not a complete roster write allowlist.

## Roster release server migration — 2026-10-10

The original player-sheet release was retired December 11, 2026. Host Controls uses the same exact Pokémon identity, release Series/Gym/reason/timestamp, Pokémon history, ownership lists and host undo. Development stays on the same record for Center restoration. Rentals, facility-held/reserved Pokémon and current team selections cannot be released. Historical Gym teams do not block release.

Validated ownership/stale-state/dependency cases, persisted release/refund and historical-team behavior, plus linked browser release/save/reload/undo. This migrates a roster producer; direct shared snapshot authority for roster species/status/development remains open until other existing roster writers are migrated. Roster moves/evolution/manual adjustments and trade paths remain to audit. Token effects and automatic quest adjudication remain deferred.

## Bulletin Gym rollover persistence — 2026-10-10

After an accepted shared-state save, the server expires unfinished quests from earlier known Gyms and marks their active sessions expired. Completed/paid and failed quest history is preserved. Expiry is idempotent and does not create an undo decision. Free-visit eligibility now uses an exact known Series/Gym distance of one, including Gym 9 to the next Series Gym 1; unknown Series cannot qualify through the old fallback.

Validated command lifecycle cases and linked-browser Shop-to-next-Gym save/reload, second ordinary save, zero-Action earned visit and host entitlement refund. Current-Gym quests remain available through Shop; old outcomes are already rejected by the command current-Gym check. Generic economy/inventory/roster snapshot authority remains open; automatic quest evidence and Token effects remain deferred.

## Scenic trainer identity card — 2026-10-09

The supplied HTML/SVG trainer card is mounted by `ui/trainer-card.js` before the main app caches its controls. Existing identity, avatar, class and metric DOM nodes move into the supplied composition, preserving their event listeners. The redundant details disclosure, obsolete progress/origin fields and manual effect controls were removed on 2026-10-10; roster and inventory rendering are unchanged. `ui/trainer-card.css` is scoped to this component and uses the five local SVGs in `assets/trainer-card/`. The server static allowlist includes the new UI files.

`player.trainerCardAppearance` stores validated trim, frame, scene and font choices through the existing profile save path and ownership gates. The adapter consumes the existing delivered player/assignment state, plus labels from `playerLingeringStatuses`; it does not fetch private collections or grant new visibility. Lingering statuses without an existing buff/nerf classification use a neutral marker. Fixed rarity rows replay assignment history and honor a tier-local slotIndex when supplied; name-only legacy perks are not assigned an invented rarity. No save migration or rule change is introduced.


## Bulletin confirmation and save protection — 2026-10-09

Connected confirmation now runs on the server, requires the finished three-quest selection, closes the shared Action operation/reservation, and keeps the quest session active for later claims. Host confirmation undo restores its draft and Action checkpoint. Normal browser cleanup of the completed destination reservation is tolerated; a new destination or later Action change blocks undo.

Linked snapshot saves reject Bulletin session additions/deletions/duplicates, quest/reward/status edits and server-owned visit/operation changes. Normal session defaults are compared consistently. Confirmation, reroll/replay, normal save/reload and host undo pass linked-browser regression; command tests cover forged records and lifecycle checkpoints. Automatic quest evidence integration, generic economy/inventory/roster input authority, and broader phase-expiry integration remain separate work. Token effects remain deferred.

## Bulletin draft choices migration — 2026-10-09

Linked quest rerolls and existing Quest Log discard now use server commands. They require the acting seat and current unconfirmed Bulletin operation. First reroll is free; later rerolls consume an available canonical Reroll inventory record. Private bulletinRerollReplay saves replacements by Gym/player/source quest ID across undo. Host draft undo restores the session and exact inventory checkpoint while retaining saved results. Command tests cover discard, free/paid rerolls, replacement replay and exact refund; linked browser reroll/reload/undo/replay passes.

Next migrate confirmation and close direct browser writes to Bulletin sessions and Action records. Automatic quest evidence and generic Token effects remain deferred. This step preserves the existing contextual Reroll use rather than expanding Token mechanics.

## Bulletin visit and initial draft migration — 2026-10-09

Bulletin start now validates the seated actor, Action turn and reserved destination on the server, creates the shared Action operation/session, and draws the initial three quests (four for the existing Quest Log perk). Private bulletinReplay retains the initial draft by Series/Gym/player across host visit undo. Earned next-Gym free visits cost zero Actions and undo restores their entitlement. Command tests and linked-browser visit/reload/undo pass.

Rerolls, Quest Log discard and confirmation remain client-driven and are next. Session snapshot protection is not complete until those writers migrate; initial draft replay alone does not secure all draft edits. Outcome commands already own payout/failure. Automatic quest evidence integration and Token effects remain deferred.

## Bulletin Board outcome migration — 2026-10-09

Existing player-confirmed quest completion/failure now uses authenticated server commands with version/retry checks. The shared official quest catalog moved unchanged from app.js to bulletin-quest-data.js; the server derives rewards from difficulty and checks title/description membership, writes payment/ledger/log, awards completed-all next-Gym free-visit eligibility, and supports host outcome undo. Linked browser payment/reload/refund/failure and focused command tests pass. Quest achievement is still player-confirmed; automatic evidence integration remains deferred.

Next migrate Bulletin Board visit creation, draft/rerolls and confirmation, preserving revealed results across undo, then protect those session inputs from legacy snapshot writes. Those inputs remain client-driven today, so this payout migration is not full Bulletin Board authority. Generic balance/inventory/roster snapshot closure remains outstanding. Token-effect work stays deferred.

## Action roster data foundation and scope — 2026-10-09

Steven has deferred Token-effect implementation and stated Follow Me is being removed; do not expand Token mechanics while completing Action Phase migration. Removal/catalog reconciliation is deferred to the Token rules pass.

The existing per-game server save contains permanent pokemonRecords, player inventories (items/TMs/Tokens), money ledger, Action sessions and private server records. Stable Pokémon instance IDs connect roster records to team drafts and locked snapshots. Base stats come from shared species data; development belongs to the instance and effective stats are derived during team validation. Rentals remain temporary Action-session records. No separate competing player-sheet Pokémon store is needed.

Shared team-rule-context.syncOwnershipLists now derives player display name/ID lists from canonical pokemonRecords for the browser and server Graveyard sacrifice, Center restoration and Legendary Hunt acquisition. It preserves exact records/development and team references, includes Legacy ownership, excludes released/removed records, and does not insert rentals into permanent ownership. Existing command checkpoints continue to handle undo. This consolidates derivation; it does not yet prohibit all legacy roster or inventory snapshot writes. Next keep migrating Action producers and their persistence boundaries; Token effects remain deferred.

## Ditto inventory conversion migration — 2026-10-09

Connected Ditto conversions now use an authenticated inventory command, reusing the canonical Token-copy helper and ordinary Control timing. The server validates the exact owned usable record, destination definition, version and retry receipt; consumes Ditto, preserves Follow Me consumption copies and Safeguard protection, records the conversion, and stores host undo privately. Generated copy operations omit broad client rollback snapshots. Undo conservatively requires all inventory and copy/consumption checkpoints to remain unchanged.

Verified: command tests cover conversion/retry/persisted undo, invalid inputs/ownership/timing, cooldown and post-payout timing, and Follow Me inventory dependency; linked browser conversion/reload/host refund passes. This migrates Ditto only. Other Token resolution/response producers and generic inventory/roster/economy snapshot authority remain open.

## Shop checkout migration — 2026-10-09

Connected cart checkout and Buy Now now use the Shop server command. Existing utility/resource definitions moved from app.js into shared shop-data.js. The server resolves standard products and named variants, enforces timing/TM access, prices quantities, spends current-Gym Hunt credit, grants inventory, writes ledger/log and supplies host undo with balance/inventory dependency checks. Private retry receipts prevent duplicate payment. A quote mismatch rejects checkout instead of silently charging a changed price. Legacy Ticket quantities use progressive per-ticket prices; older same-price multi-ticket cart rows must be rebuilt as individual additions. Custom catalog overrides are not supported by this command.

Verified: 66 Action/Shop command tests and linked browser Buy Now/cart purchase/reload/refund; syntax checks pass. Generic balance/inventory/roster browser-save authority and broader item-consumption migration remain open. This migrates purchase producers without claiming that all economy state is server-protected.

## Shop transaction migration — 2026-10-09

Badge Point purchases now use the Shop server endpoint in linked rooms, retaining the existing $4,000 plus $1,000 per prior Series purchase rule and Shop-only timing. The command owns payment, Badge count, purchase count, ledger/log, retry receipts and host undo. Local/demo behavior remains unchanged. Command tests cover pricing, retries, authorization, timing, funds and persisted undo; linked browser purchase/reload/refund passes. General cart/direct item checkout and shared economy snapshot authority remain unmigrated; migrate those existing producers next rather than redesigning their gameplay.

## Ranger saved-visit identity checks — 2026-10-09

Linked saves now reject duplicate Ranger visit IDs (including duplicates disguised as another destination), conversion of another destination into Ranger, and browser lifecycle/accounting edits to older Ranger visits. This prevents injected entitlements and reactivation of cancelled visits through these paths. Unchanged legacy records remain accepted. Command regression coverage and the linked Ranger purchase/reload/undo/completion browser scenario pass; generic balance, inventory and roster save authority remains open.

## Ranger Adaptive Loadout purchase migration — 2026-10-08

Connected Adaptive Loadout purchases route through the shared Ranger command and undo adapter. Existing private team preparation remains responsible for validating/freezing both sets and per-battle selection. Ranger snapshot guards now cover adaptiveLoadout, purchases and results alongside permits, Reserve and rentals; demo/local purchasing retains its existing path.

## Ranger rental migration — 2026-10-08

Rental purchase now uses the Ranger server command: saved option validation, server Gym-tier pricing, once-per-Gym enforcement, ledger/log/payment and exact temporary rental record. It integrates with the existing battle roster rather than the permanent collection. Host purchase undo refunds and removes the rental only while session, balance and team checkpoints remain unchanged.

Saved rental pools cannot be rewritten or supplied by linked browser saves. New visits initialize on the server; older active visits with missing pools initialize once on state load, persist with a version update, and preserve existing three-option pools. Linked browsers no longer generate missing pools.

Validation: three Ranger command tests cover permissions, rentals, replay/undo dependencies, next-Gym disappearance and one-time legacy pool initialization. Browser rental purchase/reload/battle-roster visibility/refund and visit completion regression passes. Full private team-lock/battle lifecycle QA and generic shared economy/roster authority remain separate work. Next audit remaining Ranger adapters and purchase/log snapshot fields before moving to Bulletin Board integration.

## Ranger visit and permission purchases — 2026-10-08

The ranger endpoint now owns visit creation, Tera/Z-Move/Mega Permit purchases, and once-per-Gym Reserve registration. It validates seat ownership, active Action operation, prices and funds; writes ledger/session/log records; and exposes host visit/purchase undo with dependency checks. Existing report, reserve-lineup and adaptive commands are reused unchanged. Browser snapshots cannot forge these permissions or visit accounting. Purchase undo conservatively blocks any later team/builder changes.

Browser QA found rental-pool initialization invalidated the visit undo checkpoint. The server now initializes the same shared Gym pool before recording the visit, preserving existing saved pools. This fixes visit refund after viewing Ranger; rental purchase and broader pool authority still need migration.

Validation: command coverage for all permits, Reserve/team-size integration and full refund; linked browser permit/registration/reload/undo/visit refund/replay/completion passes. Next: rental pool protection, rental purchase and exact temporary-record undo, then audit remaining Ranger paths. General roster/economy snapshot trust remains open.

## Legendary Hunt server migration — 2026-10-08

The Game Corner endpoint now owns Hunt start/payment, once-per-Gym eligibility, round rolls, continue choices, cash-out and Legendary packages. Shared reward definitions remain in legendary-hunt.js; server eligibility reuses the same tier/status data. Private huntReplay retains each round's roll and offers by player/Gym, including after visit undo. Rewards include cash/ledger, Tokens/Candies/Shop Credit, Badges, bonus Actions, exact-instance development and Legendary roster acquisition. Host undo checks session/player/reward records and ledger dependencies; newly acquired Pokémon referenced by team data cannot be removed by undo.

Browser snapshots now reject changes to Hunt, House Credit, played games, purchases, loss-credit markers, results and pending choices. Generic player inventory/currency/roster inputs remain a separate trust gap. Custom Token catalog overrides remain unsupported by server Game Corner rewards. Alter Ego and Modifier Roulette remain disabled for their existing dependency reasons.

Validation: command coverage for the full reward catalog and Legendary package, payment/replay, ownership and team-reference undo; browser Hunt start/roll/replay and Legendary acquisition/reload/undo. This is not complete lifecycle QA for every reward, including later Shop Credit spending or bonus-Action use. Next audit Game Corner edge cases and reward consumers, then remaining Ranger/Bulletin migration as scoped.

## Token Roulette server migration — 2026-10-08

Game Corner commands now own Roulette entry payment, initial wheel, every spin, cascading extra spins, Draft/Vault choices, Token awards and eligible complete-loss credit. Private rouletteReplay retains wheels and sequential outcomes/options by Gym/player/Action ordinal across undo; sendJson omits it. undoTokenRoulette restores the unchanged session, actor balance/inventory and its own ledger rows. Browser saves cannot rewrite Roulette state, choices or Roulette payment records. The server uses the standard shared Token catalog; custom room catalog overrides are not implemented in this command.

Validation: focused tests exercise every wheel-space type, saved replay, payment/rewards, undo and loss-credit eligibility; browser flow covers entry, spin, reload, replay and full reversal before visit undo/completion. Pending choice coverage in that browser flow depends on its draw; deterministic choice coverage is at command level. Legendary Hunt remains client-driven, so general House Credit/shared economy authority is still open. Next migrate Legendary Hunt and then close shared Game Corner payment/session fields.

## Game Corner visit migration — 2026-10-08

Game Corner visit creation now uses the game-corner server endpoint with authenticated actor, accepted destination, turn/allowance and blocking-state validation. game-corner-visit.js grants $2,000 House Credit ($3,000 with existing House Player), links the shared operation, and records undoGameCornerVisit. Host undo requires an unchanged visit and Gym state; snapshot saves cannot fabricate starts, change visit identity/accounting or finish/reopen visits. Private gameCornerReceipts support retry safety.

Validation: command test covers base/bonus credit, ownership, duplicate retry, accounting guard and JSON-persisted undo; browser test covers start, reload, Action refund, replay, completion and subsequent save. Credit spending and rewards are still client-driven: next migrate Token Roulette, then Legendary Hunt. Alter Ego and Modifier Roulette remain unavailable pending their dependencies. This does not yet close House Credit or global inventory/economy input trust.

## Graveyard pending recovery and save audit — 2026-10-08

recover-pending validates the acting account, current operation and saved unresolved interaction. It closes the obsolete interaction and reopens the saved Rite target selection (or Token selection) without applying effects or charging value. Live Referee redirects linked-room legacy resolution to recovery; the Graveyard panel offers Reopen Saved Selection. Already-applied, terminal or mismatched records are rejected rather than guessed.

Snapshot saves now reject changes to Graveyard Rite/result records, pending links, interaction payload/status and fabricated interaction events. Main Graveyard decisions have server commands; broader inventory/roster/status input writes still remain outside this boundary. Validation: eleven Graveyard command tests and two browser regressions; legacy recovery itself has focused command coverage, not a dedicated browser migration scenario. Remaining QA includes legacy recovery variants, completion and effect lifecycle interactions before declaring full gameplay verification.

## Graveyard Token removal — 2026-10-08

Token destruction/theft now uses the server Graveyard command, validating the active visit, completed Rites, exact inventory instance, remaining Destroy Value and existing Sticky Hold/Safeguard protections. Host undo restores affected inventories and session accounting if unchanged. Snapshot writes cannot edit removal accounting. Existing tokenValue/default valuation is preserved; general legacy inventory writes remain an open authority boundary.

Validation: focused destruction/theft/retry/refund and Safeguard checks, plus browser destruction/reload/undo integrated with Rite resolution. Older pending Graveyard interaction recovery and final cross-path audit remain unfinished; do not claim complete Graveyard migration yet.

## Graveyard effect resolution — 2026-10-08

resolve-rite takes only riteId and targetIds. graveyard-rite-resolution.js derives eligibility, no-target fallback, durations and payloads from server state and reuses token-control-effects for protection and status creation. It does not create response windows. undoGraveyardResolution restores the unchanged session/status checkpoint; any later status mutation blocks reversal. Server-selected/resolved Rite records cannot be rewritten by snapshot saves. Legacy pending interactions and generic status writers remain separate boundaries.

## Graveyard selection commands — 2026-10-08

The graveyard endpoint accepts choose-rite with riteId and optionIndex. graveyard-rite-choice.js validates the current pending Rite and uses server RNG for Curse offers. graveyardCurseReplay is private response-filtered storage keyed by Gym, actor, Action ordinal, sacrifice instances and selected Rite/option; undo restores the decision without deleting the offers. Non-Curse resolution and Token theft/destruction remain separate migration boundaries.

## Graveyard command boundary — 2026-10-07

The graveyard endpoint dispatches start and sacrifice. graveyard-visit.js owns Action accounting; graveyard-sacrifice.js owns exact-instance release, tier pricing and private saved Rite offers. undoGraveyardVisit and undoGraveyardSacrifice use unchanged-state dependency checks. graveyardVisitReceipts and graveyardSacrificeReplay never enter JSON responses. Snapshot saves cannot rewrite server-owned starts, sacrifice metadata or generated options; linked pending-effect IDs remain writable until Rite resolution migrates. Existing graveyard-ritual-commands.js remains the Curse Token award adapter.

## Trading during responses

The Referee and [transaction commands](transaction-commands.js) use `pendingTradeTargets` in [declaration timing](provisional-declaration-runtime.js) to derive exact holds from open server effects. No copied reservation flags need expiry or restoration. An offer alone reserves nothing. The browser may normalize the trade list for presentation but must preserve the linked records inside authoritative Referee history. Incinerate validates the full rival list at declaration and rechecks the selected identities at resolution.

## Restoration and facility prices

The Center reads `restorationTier` from [team form rules](team-form-rules.js) and converts it to a base cost with [Action pricing](action-phase-balance.js). The server recomputes the price from the released identity and current tier overrides. The browser loads evolution data for LC choices and preserves saved lineage fields when that catalogue arrives. [Facility pricing](modifier-action-rules.js) applies Gym and visit discounts after Center credits. Only a positive cash remainder needs spendable funds.

## Center treatment boundary — 2026-10-07

pokemon-center-treatment.js resolves treatment targets from server state using shared status activity/scope rules. The Center command dispatch owns charging and status mutations; undoCenterTreatment stores only affected fields, the session and its own ledger/history entries. Record identity and unchanged-value checks prevent undo overwriting later edits or reordered entries. The client submits treatment type and target identifier, never a replacement status snapshot. Existing legacy status/economy producers remain separate migration work.

## Center visit command boundary — 2026-10-07

The Pokémon Center endpoint also accepts start. pokemon-center-visit.js creates the linked Action operation and session, grants eligible Care Packages, and records a private undoCenterVisit checkpoint. Host undo requires unchanged player, visit, tracker and Gym state and refunds the Action after dependent service decisions are reversed. Browser snapshots cannot create visits in established linked rooms or rewrite their identity, package metadata or completion. Treatment continues through legacy paths pending status-scope migration.

Pokémon Center now has a scoped command endpoint in pokemon-center-commands.js for restoration and immunity, integrated with shared host undo. Session counters are protected while legacy visit/treatment paths remain during migration; do not treat current Center credit or release provenance as fully server-owned yet.

`frontier-training-commands.js` resolves purchases, Research/rerolls and rewards behind `/frontier`. It uses shared build data, Silph pools and injection policy, with per-decision server undo and private saved Research results. Browser handlers submit only selected offer/category/credit choice or an option index. Session transaction fields are snapshot-protected; wider roster/economy authority remains a dependency.

Frontier migration begins with `frontier-commands.js` and shared `frontier-training-data.js`. Start and Battle Ready use scoped commands; private replay stores retain offers by Action ordinal and are omitted from responses. The shared host undo dispatcher handles start and selection reversals. Purchase/research/reward authority remains client-side pending the next migration slice.

Department Store visit starts now use `department-store-visit.js` behind the transaction endpoint. It validates the accepted destination, spends through the shared Action visit ledger, links the resolving operation, and stores replay offers privately per player/Series/Gym/Action ordinal. The host undo adapter restores the pre-visit Action state while retaining offers. Completion continues through the existing shared operation workflow.

`token-shop-data.js` is the shared baseline Token shop catalog (browser classic script and Node export). Department Store Token Counter purchases now share the transaction endpoint and undo adapter; random visit offers still require authoritative generation. Room-specific catalog override support remains a separate compatibility gap.

Department Store transaction migration (October 6, 2026): `department-store-commands.js` owns linked-room item/TM purchase, Clearance and sale mutation, with an adapter in shared host undo. The browser submits selection IDs only. The server uses the shared catalog/pricing module and stores private retry receipts. Visit creation/offers/Token Counter and general inventory/currency authority remain migration dependencies; this is not a complete destination boundary yet.

## Ball amendments on retained encounters — 2026-10-06

Draw replay records bind normalized Move/Ability declarations alongside pool/entropy. Pending start checkpoints extend only through matching declaration transitions, including declaration undo. The existing host undo endpoint accepts `undo-change-balls` for a captured Route decision with a replay key and records its approval in the private replay cache. Replay enforces original declarations unless that explicit approval is present; successful drawing consumes approval and retains the new choices.

## Retained random Route outcomes — 2026-10-06

Private `routeDrawReplay` records retain server draw entropy and eligible-pool signatures by Series/Gym/Trainer/Route and decision ordinal (or exact Extra Token). Start reversal restores spending while preserving public discoveries and this private cache. Repeating the decision validates the pool before reusing entropy; the final serializer excludes the cache. Pending-start checkpoints extend through an unchanged, undeclared draw; compound Ball choices require separate reversal handling.

## Master Ball selection reversal — 2026-10-06

The Route start undo adapter also accepts a validated Master Ball selection: pending before, consumed after, and one unresolved `master-ball-selection` revision. It restores the pre-selection checkpoint while preserving counters and source spending. Strict dependency checks prevent reversal after subsequent gameplay; the server captures the checkpoint from actual command state.

## Pre-reveal Route start reversal — 2026-10-06

`route-start-undo.js` captures server-owned before/after Route, Action ledger, effect and inventory state for starts that remain pending. Strict dependencies prevent reversal after a draw or subsequent affected activity. Reversal restores the pre-start data while retaining counters and incrementing revision. The existing host/request/versioned undo workflow dispatches this adapter.

## Private Repel selections — 2026-10-06

Suppression and Repel operation projections now use validated placeholders, restored by stable IDs before snapshot guards. `extraEncounterEligibleByPlayerId` is computed from the canonical engine pool for controlled Trainers and removed from writes after validation. The browser no longer needs selected suppression IDs to enable Extra Encounter. Repel aggregate tier capabilities remain intentionally available to seated players.

## Internal undo and receipt serialization — 2026-10-06

The final JSON response serializer excludes the entire undo store and Route/Encounter retry collections, independently of endpoint-specific projections. This protects full-game responses and nested copies without affecting persisted checkpoints or the intentionally scoped undo view.

## Repel capability summary — 2026-10-06

Route projection supplies `repelTierCapabilities` to seated viewers while stripping unknown residents' `battleTier`. The summary preserves existing tier-count eligibility controls. Snapshot restoration validates and removes this read model; authoritative commands recheck the actual population. The client sorts a copy to avoid changing its received snapshot.

## Scoped temporary pools and private effect records — 2026-10-06

Route projection removes quality/generation metadata, filters temporary residents by opportunity ownership, and projects private reveal/injection operations to placeholders recursively. Restoration matches nested array records by operation/id, validates private placeholders against the viewer's projection, and restores canonical state before snapshot guards. Per-resident tier delivery remains for existing Repel capability computation and needs a server capability view.

## Route resident identity view — 2026-10-06

Route runtime projection now receives authenticated user identity and filters canonical resident identities by public discovery plus controlled-Trainer knowledge. Unknown entries retain structural fields and tier data for existing controls. Knowledge/preference maps are ownership-scoped. Snapshot restoration compares the submitted view before restoring canonical residents and private maps. Historical effect aliases, temporary pools and tier/quality metadata remain separate privacy work.

## Route private runtime response boundary — 2026-10-05

`route-private-runtime.js` projects seeds and replay collections out of linked-game JSON delivery after private draft projection. The state-save endpoint restores canonical seeds/replays before snapshot guards and rejects submitted replay records. Recursive projection covers nested copies, while restoration uses Series/Route/result identifiers at the canonical state path. It does not yet project hidden resident identities or knowledge maps; those need a player-specific view and compatible client rendering.

## Extra Encounter purchase command — 2026-10-05

`route-purchase-command.js` applies fixed-price payment, Token creation and purchase logging within the Route Action transaction. It uses the existing `undoPurchase` server checkpoint adapter and does not change Route populations or Action spends. The browser reloads the authoritative result without changing its workspace. Snapshot guards protect purchase ledger/provenance; unrelated legacy inventory/currency producers still require migration.

## Route effect write boundary — 2026-10-05

Snapshot validation now protects public/private discovery maps, temporary opportunity residents and reveal/injection operation records. Server encounter commands retain authority to publish discoveries. Existing generic browser reveal/injection helpers are development adapters and reject linked-room use; production commands must derive grant scope, count and consumption from the originating effect rather than trusting arbitrary client requests. Authoritative grant producers and private delivery are still pending.

## Linked Route initialization handoff — 2026-10-05

`initializeMissing` performs an idempotent lazy migration during linked-room state delivery: a missing current-Series population is generated, persisted with a version increment and broadcast before delivery. Existing populations are untouched. `v2EnsureRouteSeriesState` returns an unpersisted empty view for missing linked-room populations instead of invoking browser RNG. Initial/new-Series saves use `initializeSnapshot`; their response installs the server population and rerenders the client. Standalone demos retain local generation.

## Route initialization save boundary — 2026-10-05

`route-action-commands.initializeSnapshot` generates a missing current-Series population after save validation and before persistence for linked rooms. It rejects prebuilt encounter activity and extra new Series, ignores provisional client generation, and preserves persisted Series. The save response returns `initializedRoutes` and its Series identifier; the browser replaces its provisional population and updates its save baseline. Fully removing provisional generation and migrating private delivery remain separate work.

## Server-owned Route duplicate preferences — 2026-10-05

The Route Action command now includes `duplicate-preference`, reusing the engine's knowledge/ownership validation and duplicate filtering. Owned species aliases come from persisted non-released roster records. The browser sends only Route, resident and enabled selections, reloads the result and preserves its current workspace. Snapshot validation protects existing Series preference maps. Initial Series population creation remains a separate migration boundary: `v2EnsureRouteSeriesState` can still generate before a command reaches the server.

## Authoritative Route acquisition — 2026-10-04

`route-acquisition-command.js` applies acquisition on the isolated Route command snapshot, using the shared Pokemon record builder, species/form catalog and customization policy. It assigns a unique acquisition identity, creates normalization-compatible roster metadata, resolves declared Ball grants/refunds against recipient eligibility and settles all linked encounter producers. The existing Route undo adapter captures that atomic mutation. Linked clients submit an action identifier and reload authoritative state; local demos retain their standalone path. Snapshot guards now protect finalized acquisitions, settlement and Route provenance. Historical migration entries below describe their respective stages rather than the current remaining boundary.

## Shared customization policy and Ball declaration command — 2026-10-04

`encounter-customization-rules.js` supplies the shared pure injection policy used by Frontier and Route Ball commands. `route-ball-command.js` binds that policy to the bundled move/Ability catalogs and excluded-move classification, validates a pending owned encounter, commits exact inventory consumption and records a declaration for the existing host-undo adapter. The Route snapshot boundary protects declarations independently of remaining legacy acquisition settlement. Grant/refund and roster creation still need their authoritative acquisition command.

## Master Ball and Repel server commands — 2026-10-04

Master Ball now uses `route-action-commands.js` with strict resident selection and exact-Token inputs. Its command updates every linked encounter producer and returns identifiers only. The old snapshot exception is removed. `route-repel-command.js` applies Repel on the isolated command snapshot and reuses the Node engine plus the existing undo adapter; saved replay selections override fresh random selection after eligibility validation. Browser saves cannot rewrite suppressions/replays. Acquisition and its undo synchronize linked Action/Extra Encounter/Master Ball records; unrelated reroll operation records remain untouched. Knowledge grants and inventory inputs still require the remaining migration.

## Extra Encounter command extension — 2026-10-04

`route-action-commands.js` now accepts `extra-encounter` with Route and exact inventory Token identifiers. It creates the Token operation before invoking the shared draw helper, so the spend and result commit together. The client transport reuses identity-bound receipts and restores the Extra Encounter workspace after reload. Snapshot validation preserves operation identity/consumed-Token provenance and routes subsequent random draws through the server. Purchasing, activation undo and the existing legacy Master Ball compatibility path remain separate work.

## Authoritative Route Action start and draw — 2026-10-03

`route-action-commands.js` owns linked-room normal Route spends, opportunity creation and initial random draws. It reuses `provisional-declaration-runtime.js` for shared turn/allowance checks and the Node Route engine for generation/drawing. Request receipts retain outcome identifiers outside delivered state. Browser command transport restores the local Route workspace after reloading authoritative state. The snapshot guard protects existing permanent populations and normal Action/spend/opportunity identity while retaining a deliberate compatibility allowance for legacy Master Ball selection and acquisition settlement. This is not yet a complete boundary around inventory, temporary pools or hidden population delivery.

## Authoritative Route rerolls — 2026-10-03

`route-roll-commands.js` adapts the existing Node encounter engine to authenticated, versioned free/paid reroll commands. It accepts only decision identifiers, generates random seeds on the server, captures undo from the actual mutation and keeps retry receipts outside delivered state. `route-encounter-token-ui.js` provides identity-bound transport; linked-room reroll controls use it while local demos retain the legacy implementation. The generic snapshot boundary protects existing roll revisions and replay data while permitting acquisition settlement during migration. Remaining Route inputs and hidden-population delivery require subsequent migration before Routes can be considered fully authoritative.

Encounter Tokens: `route-encounter-balls.js` owns pre-roll declarations and exact-instance structured grants, sharing Frontier legality and Teambuilder consumers. `route-ball-undo.js` permits server reversal only before revelation. `route-encounter-eligibility.js` checks acquisition/result provenance and phase age for Quick Ball/Honey; `route-encounter-commands.js` performs their atomic server mutations and private undo capture. `route-encounter-token-ui.js` supplies Route Effects controls and identity-bound command retries. Honey uses a base snapshot rather than copying mutable development, and its non-Route provenance survives normalization. Ball grants still use the existing client Route commit path; Quick Ball/Honey have dedicated authoritative commands.

## Shared Route generation rules — 2026-10-03

`route-generation-rules.js` supplies the browser and standalone Route engine with the same spread sampler, clamping bounds, regional weighting shares and generation target. Tier tables and Premium generation retain their existing integrations. New records persist a generation rules version and per-resident source curve for auditing. Existing Series initialization continues returning saved Route state; no generation migration is applied to existing games.

## Shared undo commands — 2026-10-02

Repel has a dedicated `route-repel-undo.js` adapter with conservative affected-Route dependency checks. Undo retains its random selection as `route.undoRepelReplay`, keyed by Token ID and tier; applying that same choice validates and reuses those residents before spending the Token. Generic server snapshots are still a legacy trust boundary, not proof of server-authoritative random generation.

Route acquisition capture resolves either normal Action IDs or Token operation IDs, so Extra Encounter and Master Ball reuse the same adapter. Result-level acquisition idempotency prevents creating two roster records when a Master Ball operation and its normal source Action share one result. Acquisition undo retains the consumed Token; activation/selection reversal is a separate decision boundary.

October 3 extension: `route-undo.js` captures normal Route acquisition and reroll reversals from persisted before/after state. Encounter revisions and learned residents survive undo; a saved replacement binds repeat rerolls to the same resident. The client flushes pre-decision state before these mutations. Host commands restore only the relevant Route records/roster or Token inventory/operation, with conservative dependency guards. Route selection and other Route effects remain separate integrations; this does not make the legacy Route generator server-authoritative.

The [undo foundation contract](UNDO_FOUNDATION.md) defines server-only capture, actor-scoped availability, request/review commands, version/retry behavior and adapter requirements. `undo-commands.js` captures known single-decision changes from accepted state saves and reverses only affected fields after dependency checks. `undoFoundation` stays outside shared game state. The Activity Log uses the server path in linked rooms; unsupported legacy decisions have no client fallback. Existing unlinked demo handlers are retained.

## Host-only undo policy — 2026-10-02

`undo-authority.js` centralizes current room-owner authorization without granting private-data access. Legacy Activity Log UI uses the same owner identity convention; connected generic saves reject non-host undo markers/history removal. Ritual undo executes on the server against its latest-version checkpoint and is available to the host regardless of Trainer assignment. Existing reversal handlers remain in place pending individual migration. This guard is not a substitute for server-owned causal reversal commands. Request Undo should become a separate persisted request, never permission for the requester to execute reversal.

## Game Corner shared rules — 2026-10-02

`game-corner-rules.js` is a browser/CommonJS module shared by current visits and future authoritative commands. It provides pure payment quotes, game-in-progress checks, idempotent per-game loss credit, and canonical identity/modifier random distributions. Runtime catalog eligibility remains the caller's responsibility. Existing Token Roulette/Hunt still use the saved client Action-session path; this change does not claim server-owned randomness or tamper-resistant rewards. Future Alter Ego must keep unrevealed cards server-only, distinguish overlays from permanent ownership, and resolve on-obtain effects before completing. Modifier Roulette must select an operation first, then validate targets and apply global rules atomically; selection probabilities alone do not enable the game.

## Graveyard Ritual rewards — 2026-10-02

`graveyard-ritual-commands.js` awards selected Curse Tokens through the existing assigned-player command transport. It validates the saved visit and offered choices, then atomically adds uniquely identified TOKEN inventory records. No Curse resolver is invoked. The latest reward has a server-only undo checkpoint and retry receipts. Old pending manual Rituals close when their rewards are claimed. Actual Curse activation, targets and timing belong to the separate Token system. This supersedes the removed immediate-effect Ritual architecture.

## Pokémon levels and Candy integration — 2026-10-01

`team-set-rules.js` derives effective level from base 100 and active signed grants supplied by `team-rule-context.js`; owned draft level fields are not authoritative. The client recalculates effective level before stats/export, and server submission uses the same normalizer. Candy uses the existing Token contract/controller/resolver flow and creates an idempotent exact-instance `levelBonus` record. Rare Candy and Common Candy are explicitly reward-only contract entries, so catalog auditing permits their absence from shop stock. Legacy ITEM Candy inventory is recognized without rewriting runtime saves. Token timing and frozen-team boundaries remain in force.

## Phase-cycle planning — September 30, 2026

The [phase-cycle map](PHASE_CYCLE_MAP.md) documents the normal loop, Class/Perk/Modifier/Event insertion points, conditional team/reveal structure and inspected implementation gaps. It follows [the current roadmap](TODO.md). Steven resolved payout timing on October 1: payout-input effects precede payment; remaining End-of-Battle effects default to after payment unless explicitly overridden. Pre-Gym decisions use previous-Gym placement, first through fifth, unless explicitly overridden; Gym 1 retains established initial order. Modifier rulesets activate immediately by default; choices/setup resolve after Event evaluation unless written rules require earlier resolution. All three initial timing clarifications are agreed. These documentation updates do not implement new effects.

## Private gameplay grants and Ranger reports

`battle-report-commands.js` redeems saved Ranger visits during Team Preview. The command accepts only source and target identifiers, uses current session-to-Trainer authority, verifies all public teams and selection limits, and snapshots allowlisted frozen set fields. `privateGameplayRecords` and `privateGameplayReceipts` live at the game root, outside client state. Public history records receipt only. Retries reauthorize and cannot change selections; the same source visit cannot be redeemed twice or undone after disclosure in the current Gym.

`private-gameplay-delivery.js` is an explicit recipient read model. Known Ranger-report grants are delivered only to the currently assigned recipient account, in the current Gym while identities are revealed; unknown kinds and revoked records are not delivered. Ownership transfer does not expose reports; Trainer reassignment transfers Trainer-scoped access. `/player-view` includes this model in `private`; `/state` carries it as the separate `privateGameplay` sibling. Generic serialization strips the raw root records/receipts. Reports remain immutable snapshots of what was learned, rather than live references to another player's sets.

`battle-report-ui.js` keeps delivery data outside shared state, undo and local storage. Identity/game/Gym checks prevent reuse in a different context; identity reset also removes report DOM. Session loading precedes initial game loading to avoid the private-data reset race. The Battle tab presents target selection and received sets within the controlled Trainer's card. SSE remains an invalidation notice without secrets.

This implements the ordinary Ranger report connection. Adaptive Loadout now adds two allowlisted frozen sets to recipient reports. `ranger-adaptive-commands.js` validates the alternate draft at submission and persists account-authorized, immutable per-battle selections through the player-team endpoint. Public delivery exposes only the Adaptive marker and battle readiness; `ranger-adaptive-ui.js` renders owner configuration, selection, export and an alternate-set repair editor. `repair-adaptive-alternate` reuses the existing affected-player revision scope, validates a set-only payload, and leaves the window open until ordinary confirmation validates both sets. Reconfirmation reads the frozen alternate rather than the original draft. Downstream held-item consumers remain integration work. Foresight still needs effect-specific source validation; unknown variants are not implicitly granted. Ranger visit creation and other older gameplay writes remain migration work, not an anti-tamper guarantee from this report command.

`action-operation-readiness.js` protects destination completion and phase advancement against the prior server snapshot. It reuses the read-only `completionBlockReason` and `linkedSession` in [the declaration runtime](provisional-declaration-runtime.js). The Action workspace and Agenda can explain the same blockers using the viewer’s projected state. Only the server approves connected completion. Linked games cannot advance with remaining Actions. Unlinked local fixtures retain their phase-import behavior. There is no voluntary Pass Action command.

[Visit feedback](action-location-services.js) reads the controlled Trainer’s linked session. A Store receipt uses ledger IDs still attached to that session. The last result is derived from the latest surviving visit in the current Gym, so no new saved receipt or private broadcast is needed. The public turn cue uses the existing seat order and remaining allowance. An open visit has already been charged, so a free visit may leave the same Trainer next. Agenda gives pending Referee interactions priority.

## Ranger Reserve command and public lineup

`ranger-reserve-commands.js`, dispatched by the player-team endpoint, commits the registered player's six-of-seven lineup before their next unstarted Rival Battle. It uses session-derived Trainer authority, the current phase and schedule, immutable submitted instance IDs, version checks and shared team-command receipts. Only lineup metadata changes; all seven frozen sets remain intact. Ordinary linked snapshot writes cannot change Reserve metadata.

Both team delivery paths expose only allowlisted Reserve IDs, swap IDs and prepared-battle IDs after public Preview. Owners still receive their private sets; hosts and rivals can determine readiness from public lineups. Registration purchases and result scheduling retain their existing paths and remain outside this command's authority guarantee.

## Atomic Preview transaction

The reveal command invokes `server-team-rules.commitPreview` on the cloned game after all checks and before its single persistence write. Evolution changes, roster lists, Pokémon/activity histories, public-summary grants, slot markers, phase state and receipt/version persist together. Gameplay no longer depends on the requester's browser continuing after the response. The server uses its bundled evolution catalog and authoritative rule context, preserves frozen sets, and clears old species sprite pins for normal client presentation.

The linked-client evolution loop now returns without mutating gameplay. The managed-team save guard protects reveal/evolution markers as well as sets. Existing already-revealed legacy saves are not migrated automatically. Membership revision effect routing, private recipient grants and legacy mutation/read-model replacement remain separate work.

## Player team command boundary

`player-team-commands.js` handles `submit-team` and scoped `confirm-revision` on the `player-teams` endpoint. Commands reference the saved active draft and current Gym; they never accept a ready-made locked snapshot. The server derives normalized set fields through shared `team-set-rules.js`, then uses the actual effect runtime and full trusted validator. Root-level receipts support authorized idempotent replay; root-level managed-team records protect server-created locks from generic state writes. Neither root field is delivered to clients.

The command commits team snapshots, operation progress, public logs, room history, version and phase advancement together. Sabotage confirmation replaces only the affected slot and updates remaining related scope baselines for the confirmed slot. The client saves pending draft changes first, sends the command, guards account/game epochs, and reloads the filtered result. Demo/local locking remains local.

Connected Team Preview membership revisions are explicitly unavailable until their separate membership/reveal transaction is implemented. Existing legacy locks are not retroactively certified, and legacy effect/state writes still exist. Post-preview evolution remains a separate client-driven step. Generic undo is not offered for team commands.

## Shared validator production binding

`server-team-rules.createValidationContext` supplies all required providers of `team-build-validation.js`, using the actual effect and Token controller modules. The server Team Preview command reconstructs validation slots from the frozen sets, retaining locked-slot identity/Badge fields over conflicting set fields, pins evaluation to the current Gym, and runs the shared validator. The existing roster/duplicate guard and phase, revision, authorization, version and idempotency checks remain in place. Only generic failures cross the host boundary.

`team-rule-context.js` also owns pure legacy global-rule lookup/expiry and Ranger team-size selection shared by browser and server. Server reads do not initialize client trackers. This binding removes the need for separate partial checks in the production reveal path, but does not implement submission/revision transactions or create certified effective snapshots. Existing draft-validator coverage is not a substitute for those remaining boundaries.

## Production move and Ability adapter

`team-access-context.js` binds shared move/Ability decisions to explicit state, catalog, identity, classification, effect and clock providers. It holds the existing perk catalog and grant normalization/selection helpers used by both environments. Browser access reads current state and the lazily loaded catalog through callbacks; server access uses saved state and bundled catalogs directly, with no browser execution or DOM stubs.

`server-team-rules.js` supplies this context to the production Team Preview command. Checks use the locked slot's selected species rather than a conflicting set-snapshot species, and apply the existing curse overrides before move validation. Move restrictions and Ability Seal block reveal; ordinary imported-Ability mismatches retain their existing warning severity. Public errors omit set details. Full submission/revision transactions and complete effective-set certification remain outstanding.

## Production form and Badge adapter

`team-form-rules.js` owns the shared tier-map builder, committed species, reachable form/Series-lock selection and Badge arithmetic. The browser supplies its loaded catalog; `server-team-rules.js` supplies the bundled catalog, saved tier overrides and real effect context. At Team Preview the server validates the locked slot's selected species and assigned Badges, ignoring stored effective caps and any conflicting identity values in the set snapshot. It also checks the total allocation against the Trainer's Badge Points. Failures use a generic public message before any reveal mutation.

This guard does not construct certified snapshots or replace submit/revision commands. Move/Ability bindings, complete effect validation, legacy write removal and atomic post-reveal evolution remain outstanding.

## Production Item/Tera adapter

`team-permission-rules.js` shares held-item lists, Ranger permit scope/usage and Tera access decisions. `server-team-rules.js` binds this group to saved state, the bundled Item/choice catalogs and the real effect runtime. The server reveal command now rechecks frozen set permissions before disclosure; failures return no rival Item or Tera details. This is a production adapter for permission checks, not full set legality or authoritative submission.

`pokemon-identity.js` shares the existing species aliases and key normalization used by browser lookups and server effect targeting. Tera permission allocation uses actual slot position where possible and rejects ambiguous copied slot indices; unknown types fail validation. Inventory and existing voucher semantics are otherwise unchanged.

## Shared move and Ability access

`team-access-rules.js` exposes a factory with explicit required provider bindings. It owns natural/owned-TM/buff/grant move selection, exclusion merging, exact target matching and natural/granted Ability selection. Browser wrappers bind the existing catalog, classification, effect and perk helpers; Node tests bind imported learnsets and controlled context. The production server must supply its own trusted bindings before using it to certify submissions. Haze now suppresses text Ability buffs consistently with structured buffs, and omitted grant IDs are filtered before string conversion.

## Shared roster and effect context

`team-form-rules.js` supplies the shared evolution catalog traversal (lineage, reachable descendants, branch paths) and tier/Badge arithmetic. Browser wrappers retain lazy-data-loading behavior and rebuild the catalog binding when the imported data replaces the empty placeholder. Node tests use the real bundled `pokemon-build-data.js` catalog. Form choice still needs its Series-lock and species-tier providers assembled into the production validation adapter; extracting the catalog alone does not complete that adapter. Client confirmation now rejects evaluation while the build catalog is unavailable.

`team-rule-context.js` is usable in Node and the browser. It selects active roster records/current-Gym rentals, resolves exact record IDs, evaluates temporary grant lifetime with an explicit clock, and builds personal/global effect context through the existing Token effect runtime and shared validator. Browser entry points delegate to it rather than keeping a second implementation. Species-key normalization and status timing context are explicit trusted dependencies; missing effect providers throw instead of dropping restrictions.

The server Team Preview command now uses its roster selection to reject unavailable, wrong-owner or duplicate locked instances, including expired rentals. This is a real production server check, but it is not full submission legality. The remaining form/tier, move/Ability, Item/Tera and effective-snapshot providers still require migration before authoritative submission and revision confirmation can replace their client paths. Personal rental-status behavior is preserved from the existing rules implementation; this extraction does not invent new rental targeting rules.

## Team Preview command and disclosure policy

`battle-preparation-commands.js` owns the linked-room Team Preview transition through `/api/games/:id/battle-preparation`. The HTTP handler derives account/admin authority, reads the current game after the request body, writes once and broadcasts only invalidation metadata. Receipts stay server-side. The browser flushes its save queue first, retries uncertain requests using the same ID, checks its account/game epoch and reloads filtered state before public evolution processing.

`gameplay-visibility.js` centralizes team disclosure decisions for explicit player views and legacy team projections, and rejects generic snapshot transitions from hidden to public battle steps. [Visibility and Reveal Matrix](VISIBILITY_AND_REVEAL_MATRIX.md) distinguishes implemented transport coverage from remaining work. Team submission/revision legality, other broad writes, and post-reveal evolution processing remain transitional.

## Persistent room chat — 2026-09-28

One-to-one private messages extend this storage with `conversations`, keyed by a deterministic hash of the two sorted account IDs. `/chat/conversations` lists only the caller's conversations and offers minimal contact labels for other accounts in the room; POST opens/reuses a pair. `/chat/dm-<hash>` authorizes the current session against that pair on every read/send. Hosts/admins and replacement Trainer accounts gain no access unless they are one of the participants. These conversations are scoped to the Saga room and attached to accounts, not seats. No groups or participant-management commands are implemented. Public/channel sends preserve the private-conversation registry; identity reset clears all per-conversation drafts, retry state and cached contact lists.

`room-chat.js` implements audience authorization, paged history, bounded text, per-account rate limiting and idempotent sends. `/api/games/:id/chat/game` rechecks current session-to-seat assignment for every read/send/retry; neither host nor site-admin status grants access. Current replacement accounts inherit game history, as explicitly agreed. `/chat/spectators` is publicly readable and requires a session to post. Author identity is server-derived. Message text is plain text in the browser.

The site-wide Public Lobby is served by `community.js` and rendered by `community-ui.js`. It reuses room chat's text, paging and send validation against a separate public history capped at 500 messages. Any visitor can read the lobby. Posting, presence and friend changes derive identity from the existing account session. Lobby presence expires 30 seconds after the last heartbeat. The client polls while the Lobby or signed-in Profile is active and visible.

Friend relationships persist outside individual Saga saves. The relationship is returned only to its two accounts. Requests become friendships when the recipient accepts, and either friend can remove the relationship. Game chat, spectator chat and Saga-scoped private messages retain their current audiences and storage.

Chat is stored separately in `data/room-chat/<gameId>.json` using atomic file replacement, bound to the room's `createdAt` lifetime. It is absent from game snapshots/undo and does not increment gameplay versions. New rooms reusing an old ID cannot read the old room's chat. Channel sequence numbers are separate and message content is never broadcast through the shared gameplay stream. The server currently reads/writes a JSON history file per request; this is suitable for the local prototype, not an assertion of large-scale chat capacity.

`room-chat-ui.js` provides a Game/Spectators drawer with three-second polling while open/visible, older-history loading, separate in-memory drafts, retry IDs preserved across uncertain sends, bounded requests and identity-generation guards. Logout/context changes abort requests and clear messages/drafts; permission revocation clears displayed private history on the next authorized refresh. Closing the drawer stops polling. Communications bypass gameplay-save/sandbox tracking. Browser QA covers lost acknowledgements, remote messages, safe text rendering, narrow-screen layout and stale responses after logout. Moderation, unread notifications, search and global chat are not implemented.

## Player delivery read model — 2026-09-27

Shared legality foundation: `team-build-validation.js` now owns the browser's full draft validation decision loop and effect-rule context calculation. Node tests invoke the same module with explicit trusted providers. The production server still lacks the complete provider adapter; this is not yet server-side legality certification or revision confirmation. `player-revision-scope.js` is shared by browser validation and server draft saves. Identity reset also clears revision/task and causal undo-field aliases. See [the foundation report](FOUNDATION_REPORT.md) for the current boundary and required server bindings.

`player-revision-scope.js` permits scoped draft persistence during an open Sabotage set revision. It uses server-stored windows/baselines, the current phase and active build; rejects membership/order/Badge changes and unrelated set edits; and never changes locked snapshots or confirms progress. Multiple targets in the same open operation can be edited. Missing baselines and unsupported membership revisions fail closed. Full server legality validation and confirmation commands remain prerequisites for completing the revision migration; mixed legacy saves remain outside this command boundary.

Revision windows and operation tasks now deliver allowlisted public progress to other viewers, with private targets, instructions and future unknown fields retained only for the affected Trainer. The client preserves the public marker through normalization and shows a waiting card without edit controls. Filtered saves restore private content using stable window/task/operation identifiers, including reordered tasks. Public status transitions remain part of the legacy cancellation/progress workflow; this is not server-authoritative revision confirmation. Other effect/history aliases remain outside this boundary.

Repair migration: `teamRepairByPlayerId` and `setRepairByStatusId` now deliver records only to the explicitly assigned affected player. Rival/host snapshots omit selected roster IDs and move choices; snapshot restoration preserves those records while permitting the owner to complete/remove repairs. Revision windows retain public progress metadata but omit another player's `scopeBaseline` set copies. Existing non-null baselines are preserved and cannot be rewritten or reassigned through snapshot saves, even by their owner. Identity changes clear these collections and baselines from the local cache. HTTP and browser tests exercise redaction and server preservation through Team Preview. Other revision/effect fields, such as target identities and required-change payloads, still need their own disclosure review; this is not full effect-history privacy.

Locked-team migration: `private-team-snapshots.js` projects `battleTeams` and `previousBattleTeams`. Owners retain full teams; other viewers receive lock metadata before preview and an explicit public slot summary afterward (identity, Badge assignment and tier cap needed for existing public evolution legality checks). Moves, Ability, held Item, EVs/IVs, nature and source draft names are omitted. Historical copies reveal only identities in the authoritative revealed team, never discarded selections. Snapshot restoration preserves rival teams; attempts to alter their lock/selection fields fail. The same handling covers `battleTeamFields` and `teambuilderFields` causal undo copies. Read-only team markers prevent client normalization from reconstructing sets. Linked host/demo controls cannot open private team preparation or lock another Trainer's team.

For linked games, Team Preview saves its phase boundary and reloads public summaries before running the existing evolution checks; a failed save/load stops that sequence visibly. Browser QA verifies a pending Gible → Gabite evolution and retention of server-only sets. This remains a transitional client-driven phase/evolution workflow, not a claim of authoritative server legality. Full command migration and other effect/history structures remain unfinished.

Legacy HTTP migration has begun with draft collections. `private-draft-snapshots.js` filters `buildsByPlayerId`, `activeBuildByPlayerId`, `selectedSlotByPlayerId` and `inspectorByPlayerId` throughout game-scoped JSON responses, including nested undo copies and mutation responses. It resolves explicit Trainer ownership from the current session; host/admin roles confer no draft access. Unlinked local fixtures retain their existing behavior. Linked snapshot saves require an integer expected revision and restore omitted rival collections before authorization; nonempty forged rival draft changes are rejected, including from hosts. This preserves hidden drafts when the client normalizes omitted maps to empty arrays. Teambuilder access no longer honors the linked host/demo override; identity changes clear these cached collections and invalidate pending loads/saves.

This is deliberately a collection-specific migration, not a complete general-purpose privacy filter: set copies outside these maps, repair/effect payloads and other private history still require separate projections and commands. Do not treat an arbitrary legacy HTTP snapshot as safe for hidden-set gameplay yet.

Live delivery now uses `player-event-delivery.js`: all gameplay/activity/timing/ruleset broadcasts become allowlisted revision notices. No activity snapshots, response bodies, undo records or sets travel through SSE. The only content event is the explicitly allowlisted public Route announcement; species is included only after acquisition. This policy applies equally to anonymous viewers, players and hosts, so the stream itself has no private-session payload to revoke. Clients refetch on invalidation, coalesce concurrent updates and reconcile the latest revision on reconnect. Background fetches reject stale account/game contexts and preserve edits made while the request was in flight. Slow stream consumers are disconnected to bound buffering and reconnect at the latest revision.

A non-host save can finish locally when its version still matches the room version loaded by the browser and every persisted gameplay field matches the normalized baseline. This avoids submitting display defaults on other Trainers’ starter records after a Series change. Any gameplay difference or version mismatch goes through normal save routing.

The SPA autosave queue now uses `player-draft-routing.js` to select scoped saves when exactly one owned draft changes and no gameplay fields change. Local editor selection/inspector state remains local for these saves. Mixed changes, deletion and multi-draft updates retain legacy persistence pending their command migrations. A scoped failure never falls back to snapshot PUT. Save replies are ignored after game/account context changes; successful login resets the routing baseline and reloads authoritative state, and logout clears queued local storage and the cached snapshot. This does not remove hidden data from legacy hydration or guarantee that later legacy writes cannot repopulate browser storage.

While a draft acknowledgement is missing or incomplete, the tab retains the original command and its existing snapshot in memory. A retry or a newer live revision replays that request under the same room, account and identity epoch. The server returns the receipt’s original `draftVersion` separately from the latest player view. Only that local edit is acknowledged. Later edits stay queued, and the live stream requests any newer room revision. An intervening write from the same seat still blocks a stale edit. A clean foreground Ready refresh can reset the save counters while a background read is in flight. The stream rechecks a newer revision in this case and preserves conflict handling for actual unsaved changes.

`POST /api/games/:id/player-drafts` is the first scoped write companion. `save-draft` accepts `playerId`, `draft`, `expectedVersion` and `requestId`; server session ownership is mandatory even for room owners/admins. It changes only that Trainer's draft collection and active draft, preserving other authoritative state. Requests are versioned and idempotent; authorization is rechecked before retries. Current locked teams reject writes pending the revision workflow. Draft persistence is not legality certification, team submission or a gameplay effect. Responses use the player read model and broadcasts contain only invalidation metadata. Internal draft receipts are excluded from delivery. The legacy snapshot PUT explicitly rejects player-view payloads.

Connected Battle Phase and Live Referee views read the server's team projection as delivered. The unlocked draft preview is derived separately from the Trainer's draft. Submit and reconfirm flush pending draft edits before calling the team command, and an already-saved draft needs no shared save.

`GET /api/games/:id/player-view` uses `player-delivery.js` to construct an explicit allowlist of public room/phase/Trainer fields plus the authenticated account's builds and current submitted teams. Session identity is resolved on each request; requested player IDs, room-owner status and site-admin status do not grant private access. Anonymous viewers receive only public fields. Preview, rival battles and battle reporting reveal species, never sets. Unknown substeps hide teams. Responses are private/no-store and vary by Cookie.

This schema is a read model, **not a save snapshot**. It deliberately excludes arbitrary history, undo snapshots, effect payloads and unrecognized fields. Do not send it to the snapshot PUT endpoint. The SPA still refetches legacy snapshots after live invalidation; those HTTP routes are not covered by this privacy contract. Next migrate writes to scoped commands or an authoritative merge contract, then replace snapshot hydration, mutation responses and history. Account-switch cache clearing is part of that migration. Battle Report grants remain unavailable through this read model until their server authorization is connected. Do not describe the whole application as private based on the read endpoint or metadata-only SSE.

## Explicit room authority — 2026-09-27

`room-authority.js` separates room membership, room ownership and Trainer control. Both server and browser use explicit `siteUserId` or an explicit membership `playerId`/`trainerId` mapping; conflicting mappings fail closed. Member order and display names confer no ownership. Existing explicit assignments are retained without an automatic migration based on names or positions.

`/api/games/:id/room-authority` provides public room roles and seat metadata. Members use `set-participation` to switch between Player and Spectator. The room owner or site administrator can move another member to Spectators and manage admission or ownership. The server retains the explicit `assign-seat` command for existing callers. Room commands check the game revision, retain retry receipts, record room history and increment the game version. Linked-game snapshot saves cannot reassign existing Trainer ownership. Ownership transfer preserves Trainer assignments and gameplay state.

New members take the first vacant Trainer seat within the room limit, or join as Spectators when the room is full. Before initialization, player slots are reserved and converted to explicit Trainer assignments on the first save. Existing assignments are preserved and existing unassigned members can choose Play in Room Details. Moving to Spectators releases the seat and its account-scoped access. Trainer assets stay with the seat. Host administration is independent of participation. Password rooms validate the password on first join, and public viewing remains available. Room password material and command receipts stay out of JSON and SSE payloads.

The Trainer picker shows the lobby account and its linked Trainer name. The player sheet uses the account display name for placeholder Trainer names. Viewing defaults to the signed-in account's explicitly assigned Trainer. A deliberate view is remembered in the browser tab for that account and Saga, survives a refresh, and resets when the account's assignment changes. Viewing a Trainer does not change control or write a shared game preference.

This completes the initial room/identity slice, not the transport-privacy milestone. Legacy snapshots, live activity and undo payloads still need player-specific projection; legacy host gameplay overrides remain until their operations are replaced with server commands. Private-set effects must stay blocked. The next slice must migrate team submission and all team-bearing delivery paths together so redacted client saves cannot erase authoritative hidden records.

## Platform and Victory Road foundations — 2026-09-27

The [platform blueprint](PLATFORM_BLUEPRINT.md) separates agreed room/ownership/chat/privacy decisions from open proposals. Hosting must not grant hidden-set access; the existing broad snapshot transport remains a separate implementation gap.

The [Victory Road implementation plan](VICTORY_ROAD_IMPLEMENTATION.md) records the new immutable catalog, shared qualification/selection library, server-owned draft ledger and read-only Battle-page panel. Draft commands require explicit trainer ownership and preserve server-generated outcomes across retries; whole-state saves cannot overwrite the ledger or roll back its source results. Mutations require a server QA flag and remain disabled in normal play until complete eligibility checks and reward adapters exist. Existing gameplay state and phase advancement remain unchanged by browsing.

## Current Action Location Sessions

`legendary-hunt.js` stores the expedition, fixed reveals, round history and claimed rewards within the parent Game Corner session. The backend refuses completion while a Hunt is playing. Once-per-Gym eligibility scans sessions across visits. `provisional-declaration-runtime.actionAllowance` derives claimed Hunt bonus Actions for both browser and server turn selection; the Route ledger and location counters read that same allowance. Hunt Shop Credit is a scoped inventory record consumed by checkout, so purchase undo restores it with the existing inventory snapshot. No cash conversion occurs. Parent visit undo restores rewards with the shared Action snapshot.

The existing account and membership code in `server.js` now issues persistent, hashed, seven-day session credentials in an HttpOnly SameSite cookie. New passwords use scrypt; successful legacy-password login upgrades the stored hash. Logout revokes the session, and password changes revoke older sessions. Browser mutations reject foreign origins. Account names and submitted roles/user IDs cannot grant administration; new lobby membership always uses the authenticated account and player role.

Action destination reserve/release/complete and provisional declarations check the session against the existing trainer `siteUserId`/membership mapping. Site admins and that game's hosts retain authorized control. Whole-state saves reject unauthenticated access in linked games, ownership/host-control changes by players, and mutations of other trainers' live records. History snapshots are not live mutations; applying undo must still satisfy the resulting-state checks. Fully unlinked local/demo games retain their existing workflow.

The client derives its active account from the server session. Selecting an account in the profile list prepares login rather than authenticating it. Private Action panels check ownership before rendering offers or roster controls, display the acting trainer, and let viewers return to their own trainer. This is a mutation-authorization foundation, **not complete transport privacy**: broader legacy game snapshots and event payloads still require player-scoped projection before private Battle Report can be enabled. Client-resolved cross-player mutations also need authorized server command paths; non-host full-state saves intentionally cannot apply them.

The destination shell in `app.js` mounts the current Department Store, Pokémon Center, Bulletin Board, Battle Frontier, and Game Corner visit panels. `startCurrentRuleLocation` reserves the authoritative destination before creating its session. Required choices prevent completion; the backend also rejects unfinished Frontier and Roulette sessions. A completed compact response must be merged into the current normalized operation and linked session rather than a stale object reference.

`action-location-services.js` owns the current Frontier and Token Roulette workflows in `state.actionServiceSessions`. Offers, the Roulette wheel, cascade counts, and pending reward choices are persisted. The backend explicitly serves this browser module. Money mutations use the existing ledger; the parent visit History entry owns the existing snapshot undo. This snapshot model remains unsuitable for arbitrary rollback across subsequent unrelated gameplay.

`action-draft-services.js` adds the current Graveyard and Ranger Reserve workflows. Graveyard persists irrecoverable sacrifices, a fixed set of severity offers, separate Destroy Value spending, selected targets, and a linked Live Referee activity. Cross-player application requires the existing host authority in linked games. The resolver updates state once inside the shared interaction lifecycle; it does not save halfway through resolution. The backend rejects completion while a Rite or response is unfinished. Exact-instance statuses feed Badge requirements, move limits, Ability access, item legality, and Restrict checks. Curse Ritual is explicitly a manual host-adjudicated path in this draft.

Reserve purchases remain in the visit session after leaving the location. The locked team owns `rangerReserve`, including its current six, Reserve identity, swap history and immutable per-battle lineup snapshots. Each trainer prepares their own next unplayed Rival Battle; selection and result entry require that preparation. All seven locked slots remain the brought/preview roster. These controls use existing player authorization. Broad end-to-end Battle integration QA remains outstanding.

Frontier development is attached to the exact Pokémon's `effectBuffs`. Structured move grants are projected through the current owner, keeping permanent development attached across ownership and Legacy changes. Team-building Badge cost/cap and Tera access consult these effects. Gym effects are filtered during legality reads and expired at Gym advancement; phase undo preserves the affected Pokémon, temporary inventory, and Bulletin sessions. The source snapshot is [Action Phase Notion rules](docs/ACTION_PHASE_NOTION_SNAPSHOT.md).

Route visits and other destinations share spent-Action accounting through `provisional-declaration-runtime.js`. New Route actions carry their Gym. Old Route actions without Gym metadata retain the existing Gym 1 migration fallback. An unsettled encounter prevents another destination from starting or the phase from advancing.

## Battle Phase Presentation Authority

Ranger Field Permits are separate records inside the visit's `actionServiceSessions` entry. They remain available after leaving the location and are checked against the current Gym and finalized Battle payout. Teambuilder projects Mega/Z-Move permits as virtual equipment choices, retains their permit source identity, and rejects using more permissions than purchased. Tera permissions combine with existing class access and exclude owned Tera access and Tera Crown recipients from the temporary allowance. No permit becomes a sellable or transferable inventory resource.

Current Action-related Perks are applied at visit creation and persisted as visit entitlements: Training Account, House Player, Clearance Hunter, Full Service, and Quest Log. This preserves rolls and spent credit through reload. Quest Log's four-to-three selection is a separate required step before rerolls or quest confirmation. These new integrations await the planned end QA pass.

The Teambuilder is the sole editor for Battle Phase membership, Badge assignments, forms, and sets. Team submission stores one revisioned exact-instance snapshot per player and Gym in `state.battleTeams`; Battle Phase consumes that snapshot as a read-only overview. `getBattleTeamView` projects it through durable viewer-scoped reveal grants with `HIDDEN`, `SPECIES`, `PUBLIC_SUMMARY`, and `FULL_SET` levels. See `BATTLE_PHASE_ARCHITECTURE.md` for the state inventory, visibility boundary, UI composition, and current transport-security limitation.

## Confirmed Events Drive The App

Rival Saga should move toward being a rules-aware event system, not only a visual tracker.

Major connected changes should happen through confirmed events:

1. The user enters or selects data.
2. The app previews consequences where useful.
3. The user confirms/saves.
4. The app applies the change.
5. The Activity Log records what happened.
6. Undo can reverse the event when enough prior state was stored.

Typing into a form, choosing a team slot, or changing a draft value should not immediately update every connected system. The commit point is the confirmed event.

Examples of confirmed events:

- Battle Result Saved
- Purchase Finalized
- Effect Activated
- Trade Confirmed
- Pokemon Added
- Pokemon Released
- Trainer Class Gained
- Perk Added
- Victory Road Reward Claimed
- Bulletin Board Reward Claimed
- Saga Point Awarded
- Money Awarded

Trainer class imports should follow the effect-resolution model instead of becoming one-off UI buttons. `TRAINER_CLASS_IMPORT_PREP.md` documents the current class-effect prep layer, including Snowboarder / Skier stance state, control-style activations, Frost Counters, Frozen passives, and Team Builder move-sharing donors.

## No Gameplay Refresh Button

The normal app flow should not depend on a global "refresh/recalculate everything" button.

Confirmed events should apply their own consequences when saved. A rebuild/recalculate command can exist later as an admin/debug tool, but it should not be the regular gameplay flow.

## Theme System

Themes are coordinated palettes, not single-hue replacements. Every theme provides a neutral foundation plus primary, secondary, highlight, semantic, and readable foreground roles.

The shared contract includes:

- `bg`, `surface`, `surface2`, `ink`, `muted`, and `line` for the interface foundation.
- `brand`, `brandDark`, `accent2`, `gold`, `onBrand`, and `onAccent2` for identity and emphasis.
- `success`, `warning`, `info`, and `danger` for gameplay/system meaning independent of theme identity.
- `resultBg`, `resultInk`, and `resultBorder` for resolution announcements whose contrast must not depend on a generated gradient.
- Explicit header roles for navigation, profile identity, chips, and controls.

Components may blend palette roles for depth, but text-bearing surfaces must use their matching foreground role. Light and dark themes also set the browser color scheme and theme-aware elevation shadow.

Global themes and player profile themes remain separately selectable, but matching IDs share one palette contract. A profile theme such as Silver is derived from the same Silver definition used by the global interface; it must not be maintained as a second unrelated palette. Players may intentionally mix different global and profile themes, while selecting the same name produces a coordinated result.

Gold, Silver, Crystal, Emerald, Pearl, and Midnight Red are the first flagship palettes under this contract. Remaining legacy palettes can be migrated after these establish the visual baseline.

## Ruleset vs Game State

Rival Saga data should be separated into three layers:

- Site/app code: how the website executes systems, such as wheels, battle recording, activation overlays, and undo.
- Ruleset/content: editable Rival Saga content, such as token art, token definitions, Pokemon tiers, sprite aliases, trainer classes, perks, shop data, Route data, and current reward wheels.
- Game state: one active game's save data, such as players, rosters, money, phase, sessions, ledgers, logs, and pending activities.

Admin tools should answer one question before changing data: is this editing Rival Saga rules/content, or repairing one game's current state?

Rules/content belongs in the League Manager ruleset/content library. Game repair belongs in repair/debug tools. Eventually each game should pin to a ruleset version and opt into future ruleset updates instead of receiving every balance/content change automatically.

Token art image bytes are asset data, not gameplay state. Uploaded token art should be persisted through the backend token-art asset route and referenced from game/ruleset snapshots by URL plus display settings. Save snapshots should not duplicate token art in both `ruleset.contentLibraries.tokenArt` and top-level `tokenArtLibrary`; the runtime can mirror that data in memory after load when older UI helpers need it.

Action Phase behavior is a single current ruleset contract. `action-phase-v2-real-series` remains the stored identifier for the Route-era implementation, but there is no supported alternate V1 runtime and no requirement to load or continue V1 saves. Historical Action Phase behavior belongs in Git history and the pre-removal archive branches, not in production compatibility paths. New work extends the one current ruleset rather than adding version forks.

Route Exploration is the current Pokemon-acquisition Action path. The retired pre-Route encounter and grotto systems are not production models and must not be restored as compatibility branches. Shared Pokemon-result, reroll, and Token infrastructure remains shared where the current Route-era rules still use it; existing `state.v2` and `v2*` names may remain until a separate naming cleanup. See `versions/README.md` for the current versioning authority.

Future V2 Route modifiers should call the Route Effect API instead of directly mutating resident arrays, public discovery lists, player-private knowledge, suppressions, or opportunity temporary residents. Route Effect records persist source metadata, affected route/player/opportunity IDs, hidden affected resident IDs, status, count, and creation revision; player-facing selectors project only safe summaries plus public and viewer-private knowledge. The Route layer remains source-agnostic: Trainer Classes, Perks, Tokens, Gym modifiers, and Action rewards may request private/table reveals or temporary Primary-Type injection later, but the Route engine must not import or infer Class-specific rules.

## Perk Offer Rules

Each perk offer contains three independently tiered choices: Silver 67%, Gold 28%, and Crystal 5%. The stable internal tier IDs remain `C`, `B`, and `A`; player-facing rules and UI use Silver, Gold, and Crystal.

Perks are globally unique while owned. Offer generation excludes perks owned by any player, perks already present in that same offer, and perks marked as unavailable for offers by another rule. When a claimed perk also appears in an older pending offer, that stale choice is refreshed so it cannot create duplicate ownership.

Players may own at most one Crystal, two Gold, and three Silver perks. Choosing a new perk at a full tier requires replacing an owned perk from that same tier; declining the replacement leaves the offer unclaimed. The removed perk immediately becomes available for future offers.

After the first Crystal perk appears in an offer, every other player receives one guaranteed Crystal choice in their next perk offer. The other two choices continue to roll normally.

Smog Stockpile uses the Perk command endpoint to bind one assignment and one roster target to a private declaration record. The Referee verifies that record for the Clear Smog root and any Teleport return. Response Tokens retain their own consumption records. Referee undo reopens resolution, and declaration undo restores the charge and Payday payment after dependent steps are reversed.

Team Rocket shares that Perk declaration path. Its receipt binds the finalized Gym result and winning trainer to one Steal declaration. The canonical Steal resolver owns transfer, protection and resolution undo. Reversing the declaration restores the winner’s use.

Consumable perks retain their tier slot while owned. Their definitions store their written number of uses. Future timing-engine activation must decrement those uses and, when a perk is fully consumed and removed, release it back into the available offer pool unless that perk says otherwise.

## Site Shell / Multiple Games

The website has an outer Site Shell that exists above the Rival Saga game UI.

The correct hierarchy is:

- Site Shell: login/profile placeholder, main menu, game list, ruleset patches, future account/game membership tools.
- Game Module: Rival Saga itself, opened from the Site Shell as a playable game instance.
- Game Tabs: Player Hub, Action Phase, Battle Phase, Shop, Pokedex, Info, and the rest of the in-game UI.

The Site Shell should be a real website surface, not a drawer inside Rival Saga. Current shell pages are Home, My Games, Rulebook, Patch Notes, Profiles, Forums, and Admin.

A compact `global-app-shell` owns platform identity, current-game return/control, rules access, signed-in account access, logout, and permission-gated site administration outside game instances. Entering `?view=game` hides that website chrome and renders one dedicated `game-client-header` instead. The game header shows the active game and Series/Gym context, a persistent gameplay ribbon for Live Referee, Action Phase, Team Builder, Player Sheet, Shops, and Battle Phase, an anchored League menu, and the independent viewed trainer plus utility Menu. It does not create new account, game, or permission state: account identity still comes from `SITE_PROFILE_ID_KEY`, current game from the backend game ID/query contract, and viewed-trainer context from `state.activePlayerId`.

Ribbon and League navigation reuse the existing page/view, Live Referee, and Activity Log state. `page` and `panel` query parameters mirror that canonical UI state so direct links, refresh, and browser history can restore the selected destination without introducing a second route model. The League menu exposes only implemented informational surfaces: Standings/series breakdown, MVP Race/Pokemon performance, Pokedex/status/ban history, and Activity Log. Current Gym results, matchups, battle records, and battle history remain part of the canonical Battle Phase page and are not duplicated in League.

The focus-trapped game drawer is now a utility surface for Rival Saga website destinations, theme Preferences, account controls, and permission-gated administration. Game administration follows `hasSiteAdminAccess()` while Site Admin remains gated by `siteUserIsSiteAdmin()`. Theme selection retains the existing viewed-trainer mutation and persistence path. The Action Phase owns the existing agenda and phase-advance controls; there is no global phase strip, Action-row theme control, or full-width demo banner.

The repeated trainer profile card remains in place during this foundation pass. It continues to own legacy player switching and detailed trainer information until a later regression-tested player-context redesign replaces those responsibilities.

The local backend now supports the beginning of that site shell:

The game directory is the authoritative game index. The shell reads lightweight summaries through `game-shell-contract.js`; it does not hydrate or normalize complete gameplay state merely to list a game. Summary reads are bounded-memory and cached by file size/mtime so large progressed saves do not destabilize the server. Supported summaries carry stable game/trainer membership IDs plus series, Gym, phase, status, player count, and schema version. Unknown optional gameplay fields are ignored, while unsupported required schemas and malformed records remain visible in diagnostics.

Shell and game requests resolve through one runtime API origin. A stale remembered game or profile is cleared narrowly and returns the user to the authoritative list; it never creates a replacement record. Read-only shell listing does not rewrite authoritative files. Entering a legacy game may return a compacted snapshot and then persist that migration through the normal versioned save queue. Isolated `codex-*` and `browser-smoke` records remain on disk but are excluded from the normal game library.

- Profiles live outside a game and are stored as local backend user records.
- Accounts use a stable private login ID internally, while the visible display name can be changed freely.
- `SagaAdmin` is the local development site-admin account. Site admins can use global Site Shell tools such as deleting lobbies; game owners/hosts are intentionally a separate, narrower permission level.
- Games live as separate backend records under their own game IDs.
- Creating or joining a game should lead to a lobby/waiting screen before entering the Rival Saga module. The lobby connects site accounts to game membership and gives clear feedback about seats, host/player role, and readiness.
- Lobby host tools may create fake local test accounts to fill empty seats. These accounts are development/testing helpers only; they should not replace the real account membership model.
- Existing unowned test games can be claimed by the current account so old local game records can be brought under the lobby/host model without manually editing JSON.
- When a new backend game has no saved Rival Saga state yet, opening the game seeds the fixed trainer slots from the lobby members. Existing saved games may receive missing profile-to-trainer links and generic trainer names from lobby membership, but custom trainer names should not be overwritten.
- The client can switch games through the `?game=` query parameter, which keeps each game state isolated.
- The client enters the Rival Saga game module through `?view=game`. Without that view, the site opens to the outer shell/main menu.
- Ruleset patches are separate metadata records. Applying a patch to a game currently marks patch history and updates the game ruleset version; future passes should add real migrations/content diffs.
- Patch Notes are public/read-only. Patch creation and patch application belong in host/admin tools only.

This is a placeholder for future hosted auth and game membership. The current profile layer is not security; it is a local development stand-in for accounts.

## Client Performance And Persistence

Static text assets are negotiated as Brotli or gzip by the local server, carry ETag and Last-Modified validators, and use immutable one-year caching when the HTML supplies a version query. HTML remains revalidated so new asset versions are discovered. The ordered browser scripts are declared with `defer` in the document head, allowing downloads to begin while the large app shell is still being parsed without changing their execution order.

The in-game render path should only rebuild the active top-level surface and the active Player Hub tab. Hidden heavy pages such as Pokedex, Battle Phase, MVP Race, Shop, and Teambuilder should not be regenerated by unrelated clicks.

Client-side `localStorage` persistence is intentionally queued for normal `saveState()` calls so quick UI interactions collapse into one snapshot write. Backend persistence uses a separate single-flight revision queue: rapid mutations coalesce behind one upload, every full-state write includes the last acknowledged server version, mutation tracking waits through response-body version acknowledgement, remote revisions cannot silently replace a dirty local state, and network failures remain visibly retryable. Already-acknowledged timing events are ignored even if SSE delivery is delayed. Critical Gym/gameflow transitions render immediately but await an authoritative acknowledgement. A dirty tab flushes when hidden and triggers the browser's leave guard while a save is queued or in flight.

Game entry does not render the clean/default state while backend hydration is pending. A dedicated League-themed hydration surface covers the game shell until the authoritative snapshot has normalized; failure retains that surface with Retry instead of presenting an empty game as usable. The server accepts bounded state bodies up to 96 MiB and stores authoritative JSON compactly through the existing temporary-file rename.

Undo persistence is bounded independently from visible Activity history. The latest 50 reversible events retain rollback data; older rows remain readable and are marked History only. Phase advancement stores the prior phase fields plus only collection/player-map values that changed, rather than complete before-and-after game snapshots. Terminal interaction records do not duplicate undo payloads already owned by the Activity Log. The same compaction runtime runs in the browser and backend, applies when logs are created, and migrates legacy snapshots through an optimistic versioned save after load. Full-state uploads still scale with the remaining live game state, so a future database-backed multi-table deployment should move high-churn chronology and large inventories out of the primary snapshot before claiming hundreds of simultaneous active tables.

Before real ruleset patches are implemented, design and review:

- Patch package shape: notes, content diffs, migration steps, validation metadata, and rollback metadata.
- Permission model: who can author, publish, apply, and rollback patches.
- Game opt-in model: games should not automatically receive balance/rules changes during a live league.
- Snapshot behavior: applying a patch should create a restorable game-state backup before migration.
- Validation: patch application must detect invalid token IDs, Pokemon tier names, shop entries, wheel definitions, and migration failures.

## Live Referee Direction

The existing Rival Saga game tabs remain the Game Manager for long-term state, prep, review, shopping, battle records, logs, ledgers, and host/admin repair. The Live Referee is the player-facing gameplay controller above those systems. Its Play screen presents the current situation and only the choices available to the controlled player.

Live Referee window mode, floating geometry, dock side, pane split, layout focus, density, UI scale, motion, and collapse state are device-local presentation preferences stored through the client UI snapshot. They are not backend game authority. Floating, docked, expanded, and full-table presentations all render the same prompt and screen state; switching or collapsing the presentation does not navigate, rebuild a prompt, or alter an Action operation. Docked layouts reserve Game Manager space, while full-table mode visually suppresses unrelated shell content without browser fullscreen APIs.

The Situation and five-seat table are an adaptive workspace. Surface classification (decision, collection, reading, resolution, or waiting/table status) chooses an automatic proportional split; explicit Situation/Table focus or a persisted divider position overrides it. Collection and reading surfaces own their bounded content scrolling while their command bars remain in reserved grid tracks. At narrow widths the same two panes stack, and compact pentagon styling preserves the five stable seat positions and authoritative status signals.

`state.liveTable` remains a derived prompt layer rather than a separate rules source. Precise `flowState` values distinguish Pregym, Gym Start, Action, Team Build, Team Lock, Sabotage, Team Preview, Rival Battles, Gym Payout, Victory Road, Shopping, and End Gym while preserving the broader rulebook phases.

The persistent gameplay HUD is also derived. `deriveLiveRefereeHudViewModel` and adjacent presentation helpers read the current prompt, prompt priority, flow state, Action counts, team locks, revision windows, battle records, and lingering public effects. They render orientation, a stable five-player pentagon, phase progress, compact chain context, and the collapsed summary without storing a second gameplay cursor. Situation + Choices remains the replaceable center screen.

Decorative effect presentation is reconstructed from the current prompt or persistent result announcement. A new prompt may animate once during the current browser session; reload shows the correct final pending/result position without replaying travel motion. Token art is optional and falls back to a readable effect badge. The animation layer never advances priority, resolves effects, or mutates targets.

For pending events, the newest chain layer determines the current prompt. The directly affected player receives first priority; remaining eligible players follow previous-Gym standings starting after the newest layer's user. Every eligible player explicitly responds or chooses Pass. Owned Tokens that are legal for the current timing category are shown directly. Once everyone passes on the newest layer, fully automated Token chains resolve last-in-first-out without reopening response windows between existing layers. Unsupported effect resolutions are marked `Needs Automation Later` and remain host-repair work.

Each authoritative interaction Activity also owns a `situation` lifecycle record. Its status is one of `pending`, `awaitingResponse`, `awaitingRequiredChoice`, `resolving`, `resolved`, `withdrawn`, `canceledRefunded`, or `failedRecoveryRequired`; it records the current decision owner, required action, progression block, resume point, consumption state, and mutation state. Legacy `status: open` remains a compatibility projection for active records, while terminal lifecycle state wins during normalization. A completion key and mutation-state check make resolution idempotent: a completed mutation with a stale open shell is closed without replay, and an interrupted or unsafe resolver enters explicit host recovery.

Responses are nested records, never standalone Activities. The backend generic Activity route accepts only `/activity`; `/activity/:id/responses` is handled by the response route. Persistence and client normalization reject the historical response-shaped top-level form so a Pass cannot become a phantom pending event. Collapsing the Referee is presentation-only and the active situation remains available through its compact indicator. `Cancel Event And Refund` is a host-only repair action shown only for `failedRecoveryRequired`; it is not legal gameplay negation.

Material Trades can be offered from normal Play or while a response window is paused. Tracked money, Pokemon, Items/Tickets, TMs, and Tokens transfer atomically only after the receiving player accepts. Promises remain audit notes. A pending material Trade becomes the current Live Referee situation; accepting or declining it returns the table to the unchanged gameplay prompt. Trades never become chain layers.

Attached Token effects are persistent state records. Substitute attaches to a specific owned roster instance and intercepts after resolved responses but before the parent mutation. Standard Pokemon-name Curses retain one exact Active Roster anchor but enumerate every matching Active Roster instance across players; each matching Substitute or Arena Curse immunity creates an exact exclusion while unprotected matches continue resolving. Extra Ban is the exception: only its selected anchor is checked for Substitute, and that attachment negates the entire species-wide Ban while every other matching Substitute remains untouched. A future anchorless species Ban needs its own explicit interception policy. The Timing drawer remains Advanced / Repair Controls rather than the normal gameplay path.

Live Table must be designed to support both Individual Turn Order and a future Batch Order mode. Individual Turn Order remains the current enforced Action Phase model. Batch Order should not be implemented until tested, but prompt state should not assume there is always exactly one active player or exactly one pending action.

See `LIVE_REFEREE_GAMEPLAY_CONTROLLER.md` for the canonical gameplay-controller, ordered response-priority, declaration-consumption, and prompt-resolution model. `GAMEFLOW_ARCHEOLOGY.md`, `LIVE_TABLE_ARCHITECTURE.md`, `TOKEN_TIMING_ARCHITECTURE.md`, and `LIVE_REFEREE_EFFECT_DRAWER_ARCHITECTURE.md` remain useful implementation history and subsystem planning, but the gameplay-controller document takes precedence where their older timing assumptions conflict.

## Current Event Commit Points

Chronology and timing windows:
- New confirmed log rows, pending timing windows, responses, and transactions receive monotonic `eventOrder` values for table-auditable order in addition to timestamps.
- `state.interactionEvents` is the alpha pending-event/response-window queue. Open events are pending; resolving or passing the event closes that timing window.
- Manual timing windows can be opened from the Timing drawer when a table event needs a response/transaction pause before it resolves.
- Manual responses can be recorded against a pending event even when the app does not yet understand the exact rules text for that effect.
- `state.transactions` stores pending-acceptance, completed, promised, declined, or canceled Trade records. Trades may stand alone or link to the exact interaction prompt that was paused.
- Accepted material Trades validate the complete offer before applying it, then atomically transfer money, Pokemon, Items/Tickets, TMs, and Tokens. Promise and service text remains audit-only.
- Transactions do not resolve, negate, or rewind a pending event by themselves; the acquired resource still needs a legal response/effect window.
- Some effects need a future Pre-Gym Phase: they are checked at End of Gym, queued for the start of the next Gym, and resolved before Action Phase begins. See `EFFECT_RESOLUTION_ARCHITECTURE.md` for the Professor No Release Fallback example and target metadata.

Canonical phase flow is defined in `TIMING_AND_PHASES.md`. The implementation currently exposes Start of Gym and Action Phase before the Battle Phase sequence, followed by Shopping and End of Gym where supported.
- Pre-Gym resolves or expires queued effects before declarations open at Gym Start.
- The Battle Phase sequence is Team Building, Team Lock, Sabotage, Team Preview, Rival Battle Phase, then Battle Payout.
- Battle Payout owns salary, placement rewards, Victory Road resolution, Momentum calculation/rewards, player record updates, Pokemon record updates, and corrections.
- Shop Phase owns ordinary shop purchases. Department Store is the Action Phase exception for its persisted full-catalog Item/TM visit.

Action Phase:
- Each player has 3 actions per Action Phase.
- Each location visit costs 1 action.
- Action Phase order is locked per Series/Gym when the gym's action state is created. The order follows placement/leaderboard order from first place downward, then cycles until each player has spent their actions.
- Confirming an Action Phase location outside the active turn is blocked by the action confirmation helper.
- Once the backend accepts an exact player/location/service destination reservation, that same reservation may pass through the local starter's duplicate-confirmation guard. Other destinations remain blocked, and a starter failure releases the accepted reservation without spending an Action.
- Action selections should be draft/preview state until the player confirms the visit/effect.
- Confirmed Action Phase visits should later create Activity Log entries and undo data where practical.
- Ranger Credits remain series-scoped. Item Points and TM Points are removed and legacy save fields are inert compatibility data.
- Location definitions live in `actionPhaseRules` so future UI can consume one rules source instead of copying text.

Battle Phase:
- Team lock-in is still preview state until teams are locked.
- Teambuilder drafts are preview state until a player locks a team for battle.
- Battle Recording commits on `Save Battle Record`.
- Battle records are the source of truth for Pokemon performance stats.
- Locked submitted teams mark Pokemon as brought. Battle record participation marks Pokemon as used for battle performance. Benched means a roster Pokemon was not brought, not merely unused in a specific battle.
- MVP Race and Player Sheet Pokemon stats should display derived Battle Phase results.

Shop:
- Shop rows add to cart only.
- `Finalize Purchase` is the purchase event commit point.
- Finalized purchases update balance, inventory, and Activity Log entries.
- Each Shop Phase naturally increases Item and TM shop access by 1 level. This natural increase does not change Item/TM discount points.

Effect Activation:
- Items, tokens, perks, buffs, nerfs, trainer class abilities, rewards, and similar effects should go through the Activation Overlay.
- The overlay should collect actor, effect, target, choices, duration, preview, and confirmation before applying anything.

Pokemon management:
- Adding, releasing, moving, trading, evolving, and modifying Pokemon should be treated as confirmed Pokemon events.
- Pokemon records must keep stable IDs so stats/history follow the Pokemon through trades or evolution.

## Token Automation Status

Token activation is intentionally incremental. The Activation Overlay is the commit point and should store enough prior state for undo before changing rosters, inventory, lingering statuses, or trainer class wheel sessions.

Current first-pass token behavior:

- Token/Ticket boundary: normal Tokens are effect objects and are usually consumed on use. Tickets are key-item-like reward/access resources tied to Pokemon reward systems. Legacy Ticket, Game Corner Ticket, and Badge Point are not normal Tokens.
- Token Timing Engine v1 adds richer token metadata for object type, family, timing windows, activation pattern, persistence bucket, resolution payloads, target type/scope, duration, consumption behavior, response behavior, and resolver id. The first wired representatives are Extra Encounter, Restrict, Safeguard, Immunity, and Reroll Token. The engine deliberately separates consumed Token records from created lingering/effect records.
- `token-control-effects.js` is the pure resolver foundation for Restrict, standard species-wide Curses, instance-scoped restrictions, Extra Ban, Unban, Substitute interception, Arena Trap, Clear Smog, Rage Candy Bar, Incinerate, Steal, Wicked Blow, Move Deleter, explicit ongoing-effect replacement/suppression, Smokescreen replacement, copied-activation provenance, post-payout Purge/Revenge, and delayed Teleport records. Effect records separate the declared target from `applicationScope` and preserve singular anchors plus selected, affected, protected, and excluded exact collections. Atomic operations retain pre-mutation snapshots, stable operation IDs, lifecycle state, and undo/refund data where required.
- Control tokens: Rage Candy Bar, Arena Trap, Clear Smog, Wicked Blow, Incinerate, Steal, Class Change, Rebrand, Restrict, Extra Ban, Unban, Cold Wave, and Move Deleter are the target Control timing group. Link Cable has been removed from Rival Saga and is filtered from legacy catalogs, inventories, and Pokemon buffs during migration. Cold Wave and Wicked Blow are `verifiedComplete`: ongoing-effect consumers use suppression-aware lookup, while Wicked Blow preserves exact Active-roster identity and only updates pre-existing team references. Mixed-tier terminal branches remain an explicit fail-closed boundary rather than an invented tier choice.
- Live Referee effect choices are derived from exact owned inventory records that resolve to canonical Token contracts, then pass runtime-usability and current-timing checks. Token categories, Shop containers, unknown placeholders, Tickets, and blocked/development-only effects never become activatable choices. Canonical Curse contracts expose an explicit Sabotage-only Curse window without opening Sabotage to ordinary Control effects. Wicked Blow target eligibility waits for the production `pokemon-build-data.js` dataset and uses the resolver's existing evolution/final-tier path; asynchronous loading is represented as a non-terminal UI state rather than permanent target ineligibility.
- Arena Trap is a team mutation, not only a Team Lock validator. Its exact-instance lingering status owns the forced draft insertion, forced slot reference, minimum Badge assignment, Curse protection, repair state, tier-at-resolution metadata, optional compensation grant, and cleanup boundary. Eligibility asks the same authoritative question as Teambuilder: whether the target owner can currently bring that exact Active-roster Pokemon after tier, Badge-capacity, Ban, Restrict, exact restriction, and exemption checks. Compensation is a separate calculation: two or more ordered Battle Tier steps below the Natural tier, with Elite tiers counted as distinct steps, requires the target owner to choose one approved injected Ability or move before Team Lock. Full teams temporarily carry the inserted seventh member and require the player to remove an unlocked member; forced members are never silently displaced.
- Final effect presentation reads `finalResultSummary` rather than reconstructing causality from log prose. The structure preserves the original declaration, selected target/application scope, response effects, canonical final outcome, created/removed/prevented mutations, exact affected/excluded instances, consumption/refund records, continuation, and visual chain nodes. Detailed passes and priority events remain in History.
- Protection and encounter tokens: Substitute has a structured owned-instance attachment and pre-mutation interception path. 7 Tools Of The Bandit and Counterspell share an exact-inventory runtime. Follow Me creates a parent-gated Gym-long relationship, while Ditto transforms one exact inventory record into a chosen canonical Token. After You creates a provenance-linked non-inventory activation; unsupported interactions fail closed individually. Teleport is verified for exact root Control-controller Token declarations and merges its delayed and returned phases into one causal History operation. Reroll is verified on exact unresolved Encounter and supported wheel results with superseded revision linkage. Honey is verified as a non-respondable End-of-Action exact-result copy that enters normal acquisition under a fresh identity. Revenge retains its verified post-payout required-choice lifecycle.
- Curses: Toxic, Iron Ball, Flame, Silencing, Imprison, Devolve, Haze, and Foresight are Pokemon-name species effects unless an individual contract says otherwise. Their declaration anchor is one exact Active Roster instance and their application enumerates matching Active Roster instances globally. Haze takes two different species anchors and preserves per-instance Substitute/Curse immunity. Devolve overlays one safe direct pre-evolution without changing roster identity. Knock Off is exact-instance and destroys one exact held Item or TM grant; final TM access loss opens exactly one mandatory Sabotage revision from current locked-build provenance without silently deleting the move. Purge targets one player and is an absolute post-payout operation with no ordinary response or Trade window; it ignores gameplay negation, redirection, Substitute, and Curse immunity. Foresight remains blocked until authenticated player-scoped move-only delivery exists, and the backend recursively strips private records from shared payloads.
- Gym Modifiers are a future system, separate from Tokens. A modifier may be selected randomly and change one or more settings for a Gym. No catalog, timing, stacking, persistence, UI, or automation contract is approved yet.

Teambuilder consumes active lingering statuses and Pokemon buffs where the rules are already local: Rage Candy Bar raises EV caps, Imprison locks EVs/IVs/nature, Silencing locks extra move slots, forced-orb curses lock the item, Haze negates buff-derived bonuses, Move Deleter/Knock Off block selected moves, Foresight warns that a set will be revealed, and Devolve/Arena Trap show warnings.

## Simulation Harness

`npm.cmd run simulate:series` runs a deterministic bot league simulation through encounters, shop purchases, battles, Game Corner-style rewards, Token activations, lingering status expiry, steals, and incinerates. The harness reads real Token/shop/Pokemon pool data from source files and fails on state-shape invariants such as negative balances, duplicate inventory IDs, missing Token definitions, orphaned Pokemon/status records, and expired statuses that remain active.

By default, each run writes a readable Markdown report and a full JSON report under `data/simulations/`. The Markdown report is for quick review of standings, rosters, inventories, statuses, issues, and event timeline samples. The JSON report keeps the full event log for deeper debugging.

Use seeds to replay failures:

```powershell
npm.cmd run simulate:series -- --series 4 --players 8 --seed beta-long
```

Use `--no-report` for terminal-only checks.

Trainer Class token activations are intentionally skipped in this harness until trainer class data is restructured and implemented.

## Encounter Data Imports

PokeAPI can be used as an offline source for region/location/location-area encounter candidates. The browser should not call PokeAPI during normal play. Import scripts should write local draft data and cross-check reports first, then Rival Saga can decide which official encounters, cross-generation additions, special entries, and custom weights belong in live wheels.

`npm.cmd run import:encounters:hoenn` builds a Hoenn draft from Ruby, Sapphire, Emerald, Omega Ruby, and Alpha Sapphire encounter data. It groups Hoenn locations into draft before-gym buckets and cross-checks those candidates against the current hand-authored Hoenn encounter wheels in `app.js`.

## Teambuilder Direction

Rival Saga should be the source of truth for legal team construction. External tools such as Pokemon Showdown should only be needed for the actual battle, not for deciding what a player is allowed to bring.

Runtime teambuilding must use local data only:

- imported Rival Saga Natural movepools,
- local Pokemon type/stat/ability metadata,
- local move metadata and effect text,
- local ability metadata,
- local item metadata,
- owned Rival Saga Pokemon records,
- owned Rival Saga inventory.

Pokemon build data is generated offline into `pokemon-build-data.js`. The refresh pipeline is:

1. Import Rival Saga legal level-up learnsets with `scripts/import-levelup-build-data.js`.
2. Enrich that file from PokeAPI with `scripts/import-pokeapi-build-data.js`.
3. Import Bulbapedia `Rem.` rows with `scripts/import-bulbapedia-rem-moves.js`; these remain legal level-up moves. Every other legacy learn-method classification is normalized into the TM category because only level-up moves and TMs exist in gameplay.
4. Run `npm.cmd run generate:move-classification` to rebuild rare-TM naturalization from the final imported compatibility data.
5. Ship only the compact generated Rival Saga datasets to the browser.

Pokémon Showdown is a development-only historical compatibility source for the build-data importer. Its source codes restore cross-generation Egg, Tutor, machine, event, restricted, and pre-evolution move access that PokeAPI may omit from current records. Run `npm.cmd run audit:build-data` after refreshing the generated bundle; the audit requires every supported Showdown move to land in exactly one Rival Saga bucket and explicitly checks Medicham/Fake Out and Sceptile/Shed Tail regressions.

The generated `bulbapedia-rem-moves.json` file is the auditable reminder-move list. Rebuild and apply it with:

```powershell
node scripts/import-bulbapedia-rem-moves.js pokemon-build-data.js pokemon-build-data.js --all --refresh
```

The reminder import reads supported-game leveling-up tables, excludes Let's Go Pikachu/Eevee, Legends: Z-A, and Legends: Arceus sections for non-native Pokemon, and maps separate form tables before updating the shared browser dataset.

The browser should not call PokeAPI during normal play. External data fetching is a developer refresh step, not a runtime dependency. PokeAPI enrichment should preserve Rival Saga legality fields and only add local metadata such as base stats, types, normal/hidden abilities, move PP/power/accuracy/category/effects, and species basics for Pokedex/intel surfaces.

Held-item descriptions use the smaller generated `item-reference-data.js` bundle so Shop and Teambuilder item help does not force the full Pokemon build dataset to load. Refresh it with `scripts/import-pokeapi-item-data.js`. `shop-choice-data.js` is the canonical source for bundled shop shelves such as Berries, Weather Rocks, Z-Crystals, and unlisted Mega Stones. `shop-data.js` derives each shelf option into a concrete Item Shop product, hides unresolved shelf-parent entries from the storefront, and preserves the derived catalog ID through cart and inventory records. Item Shop folders in `app.js` are presentation-only navigation over that concrete catalog; they do not create purchasable inventory entries. Normal Item browsing uses the explicit `shop-browse-data.js` placement table, where each concrete product is either `featured` on the root storefront or assigned to one folder path. Roles, tags, category, price, and other functional metadata remain available for search/filtering but must not infer normal browse placement. Item Shop visuals are localized under `assets/shop/` and described by `shop-sprite-data.js`: PokeAPI item sprites are preferred, Pokemon Showdown item atlas crops are used only for canonical items without PokeAPI sprite files, Pokemon Showdown Tera type icons cover Tera mechanic products, and the audit script must keep known products at zero unresolved initials fallbacks.

The Pokedex is a runtime reference consumer of this same local build-data bundle. Pokedex entries should use local species stats, abilities, typing, and Natural move metadata for search and detail display, while player-specific legality such as owned TMs, inventory items, buffs, perks, and extra EV caps should stay in Teambuilder/Intel surfaces where the active player context is known.

Move legality starts with this rule:

- Every owned Pokemon immediately has access to its full Rival Saga Natural movepool: imported level-up moves, Move Reminder (`Rem.`) moves, and rare TM-style compatibility promoted by the rule below.
- Every permitted non-level-up source, including Egg, Tutor, machine, and special teaching methods, is represented as a Rival Saga `TM` move. It remains visible but unavailable until that exact TM is in the player's inventory.
- A TM-style move compatible with no more than five distinct evolution-line compatibility groups is promoted into those Pokemon's Natural movepools and removed from the TM shop. Existing `familyChainId` data defines the preferred group key; alternate forms and Mega Evolutions share their underlying line identity, and source entries without a line fall back to species/form identity for auditability. The generated record preserves former learn methods and exact compatible forms for auditing.
- `move-classification-rules.js` holds manual singles exclusions, globally removed moves, and the rare-compatibility threshold. `move-classification-data.js` is the deterministic generated result. Excluded and removed moves are filtered consistently from level-up, TM, buff, and effect-granted Teambuilder options, the TM coverage audit, the shop, and future build-data imports rather than being hidden only in one UI.
- Embargo is removed because its held-item suppression does not belong in Rival Saga competitive play. Hail is removed in favor of Snow so both weather versions do not coexist.
- Learnsets merge the main-series generational groups from Red/Blue through Scarlet/Violet and its DLC, excluding Let's Go Pikachu/Eevee and Legends: Z-A. Legends: Arceus sources are excluded for existing Pokemon; Pokemon and forms introduced by Legends: Arceus retain their Legends: Arceus movesets. Showdown historical compatibility is filtered against PokeAPI version groups when PokeAPI has explicit move history, so Legends-only sources cannot be reintroduced through generation-coded Showdown learnsets. Separate Stadium, Colosseum, XD, and Pokemon Champions teaching sources are not part of this generational pool.
- The builder should merge immediately available Natural moves with compatible owned TMs, then validate drafts against that merged list.
- Move options should carry a Rival Saga source label such as `level-up`, `natural`, `tm`, or future `buff` so the UI can filter by how that move is legal.
- Teambuilder move access is resolved once for both the picker and final validation. Sources are imported level-up/Reminder moves, exact compatible TMs in the player's inventory, active Pokemon move buffs, owned perk rules such as Move Maniac, and targeted grants recorded by future perk/class effect handlers. Haze-negated Pokemon buffs do not grant moves. Stored effect grants may target a roster record or species and must identify their source as `perk`, `class`, `buff`, or `manual`.
- Structured move-access grants live on the owning player in `moveAccessGrants`. Each grant records a stable ID, source/source record, target roster Pokemon or species, grant mode, canonical move names, duration and Series/Gym scope, uses/status, and timestamps. The shared resolver ignores canceled, consumed, expired, removed, replaced, and zero-use grants. Effect implementations should call `grantTeambuilderMoveAccess` instead of adding custom Teambuilder exceptions; `revokeTeambuilderMoveAccess` is the matching removal path.
- Dragon's Den move rewards are a production writer for this contract: they validate that the selected move exists, retain a readable Pokémon buff label, store a permanent targeted location grant, and include the previous grant collection in notification-resolution undo data. Dragon's Den Ability rewards remain Ability buffs. Day Care uses the same canonical TM taxonomy.
- Inventory records identify TMs with `type: "TM"`; their elemental move type is stored separately as `moveType`. State normalization repairs older shop and Max Testing records whose `type` was incorrectly saved as the elemental type, using their `tm-*` catalog identity. New TM purchases and testing grants use the corrected schema.
- `npm.cmd run audit:tm-shop` compares every non-excluded, non-naturalized TM-gated compatibility move in `pokemon-build-data.js` with the purchasable TM catalog. It reports naturalized rare moves, zero-compatibility removals, and event/restricted-only gaps separately from moves with ordinary teaching sources. Missing entries require an explicit Rival Saga tier and price decision; the audit does not invent shop balance.
- TM Shop browse metadata lives in `tm-browse-data.js` and is presentation-only. The shop has Damage, Setup, Disruption, Field, and Support folders, with per-folder Staples, Main, Niche, and Junk Drawer shelf prominence. A move may occupy multiple folders, All deduplicates and uses the highest prominence, and the default browse state is All -> Staples. The browse taxonomy does not affect move legality, inventory identity, prices, Natural filtering, or purchase behavior; Junk Drawer moves remain purchasable. Future Pokemon-aware TM browsing, such as a `My Pokemon` mode backed by roster learnability, is planned direction only and is not part of the base browse filter.

Move usefulness is guidance, not legality. `showdown-move-usefulness.js` mirrors Pokemon Showdown's current Gen 9 singles `BattleMoveSearch` grouping and classifies moves as `Useful` or `Usually Useless` for the selected species, ability, item, and complete learnset. Teambuilder keeps availability separate: useful unowned TMs remain unavailable and stay below every currently usable move. The default view groups useful moves first, followed by usually-useless moves, then repeats that ordering inside `Learnable Later`; players can filter to either usefulness group without changing what is legal.

Teambuilder Item and Ability pickers use a discoverable-catalog model: the full imported catalog remains searchable, but only player-owned items and species/buff-granted abilities are assignable. Unavailable entries stay visible and muted. Future Trainer Class, perk, and buff systems should extend the availability helpers instead of creating separate pickers or hiding catalog entries.

### Slot Badge Points And Battle Forms

Badge Points are a shared Teambuilder budget, not a Pokemon-record stat. Each occupied Battle Team slot automatically reserves the minimum Badge Points required to raise the current Gym's natural Battle Tier cap to that slot's selected battle species. Adding, removing, replacing, or changing the selected battle species recalculates the reservation and the player's remaining pool. The slot stores the calculated reservation so locked-team snapshots remain deterministic; players do not manually over-assign Badge Points to a slot.

Owned Pokemon records now distinguish public committed form from private draft intent:

- `currentSpecies` is the public committed form.
- `selectedBattleSpecies` belongs to a Teambuilder/Battle Team slot and is private until Team Preview.
- The locked Battle Team snapshot stores Pokemon record id, committed species at lock, selected battle species, assigned Badge Points, effective slot cap, legality, and pending evolution.

When all Battle Phase teams are locked, the Battle Phase enters Sabotage. Locked snapshots stay private, public Pokemon records continue to show `currentSpecies`, and pending evolutions are not committed yet. Only the explicit Team Preview reveal step makes locked teams public, marks the shown Pokemon as brought through battle reporting, commits any legal pending slot evolutions to the Pokemon record, logs the reveal, and keeps the evolved form for the rest of the Series. Series-reset evolution rollback remains a future Series Transition hook.

Battle Phase revision windows are deliberately split into two buckets. A Sabotage Revision Window (`revisionType: "sabotageSetRevision"`) happens during Sabotage after a disruptive effect changes one locked Pokemon's legal set; it does not change team membership and validates only that Pokemon's set against active curses, restrictions, buffs, slot rules, moves, ability, item, EVs, IVs, and nature rules. A Team Preview Revision Window (`revisionType: "teamPreviewMembershipRevision"`) happens during Team Preview when an effect changes which Pokemon are on the team; it changes membership, keeps existing restrictions active, validates the full revised team, and requires reconfirmation before Team Preview continues. Mixed cases should resolve membership first, then any set revision for the new Pokemon.

Team build drafts should reference stable Rival Saga Pokemon record IDs, not only species names. This matters when a player owns multiple copies of the same Pokemon, trades a Pokemon, evolves it, or receives copy-specific buffs/nerfs.

Draft slots default to six but must support extra Rival Saga roster/bench slots. The UI can cap this for sanity, but the data model should preserve more than six slots and Battle Phase can later decide how many are selected, benched, or exported for a given format.

Slot-level build data should store battle prep values without mutating the Pokemon record itself. This includes level, ability, held item, nature, moves, notes, and EVs. Rival Saga can grant extra EV capacity, so EV validation should not assume standard cartridge caps unless a future ruleset explicitly defines those caps.

New Teambuilder slots use Level 100 as the Rival Saga baseline. Explicitly saved or imported levels remain valid overrides; a Showdown import with no `Level:` line falls back to Level 100.

Recommended draft shape:

```js
state.teambuilder = {
  activeBuildByPlayerId: {},
  buildsByPlayerId: {
    [playerId]: [{
      id,
      playerId,
      name,
      series,
      gym,
      format,
      slots: [{
        pokemonRecordId,
        ability,
        item,
        moves: [],
        nature,
        evs,
        notes
      }],
      createdAt,
      updatedAt
    }]
  },
  selectedPlayerId: "",
  selectedBuildId: ""
};
```

The first implementation should support owned active roster Pokemon, level-up moves, owned TMs, owned held items, basic duplicate Pokemon validation, and copy/export text. Battle lock-in should then consume a valid draft instead of being edited independently.

Placement lives in Player Hub as a dedicated Teambuilder subtab. Player Hub is the prep workspace for trainer-owned resources: sheet, inventory/shop, roster browsing, build drafts, and optional note tools. Battle Phase should stay focused on matchup scheduling, locking a selected valid build, recording battle results, and consuming the exported/locked team rather than owning the build editor itself.

The Teambuilder uses a persistent two-pane workspace. The left pane switches between the player's Active Roster and the full local Pokemon Database while the active draft remains visible on the right. Database species may be added as editable draft candidates for set research, but an ungranted candidate stores `databaseSpeciesKey` / `databaseSpeciesName` rather than a Pokemon record id and always fails team legality. If the active player owns that exact species on their Active Roster, the database add action uses the real owned record instead.

Database ownership context is public game information. Species rows may summarize which trainers currently hold that species in Active Roster or Legacy; Released Pokemon are intentionally omitted. Future temporary/rental ownership should only appear when its source says that information is public.

Intel remains observation/planning data and should not mutate legal build options. A dedicated Prep Notes column is no longer part of the Teambuilder layout; future notes can return as an optional tab or notepad that does not displace the roster/database and draft panes.

## Profile-Locked Prep and Intel

Player prep is private. The Shop, Teambuilder, Battle Phase team lock-in, effect resolution, private notifications, purchases, and any other trainer-owned prep action should only be viewable or mutable when the active Site Shell profile controls the matching Rival Saga trainer slot. Host/admin tools can exist, but they should be explicit moderation/development surfaces instead of silently letting a host inspect another player's private prep.

The first client-side permission layer uses a shared profile-control check for linked trainer slots. Once a game has Site Shell membership links or trainer `siteUserId` values, private prep surfaces should render a locked state unless the active Site Shell profile owns that trainer. Old unlinked local development games may remain open until their trainer slots are linked, so existing saves are not stranded during migration.

Intel is different: it is planning data owned by the viewer. A player can inspect public or observed opponent information, such as roster Pokemon, revealed inventory, revealed buffs/nerfs, battle history, tags, and notes, but cannot see an opponent's private build drafts, cart choices, unresolved private effects, or hidden teambuilder work.

Intel notes should be scoped by viewer profile, game, and target:

```js
state.playerIntelByProfileId = {
  [viewerProfileId]: {
    [gameId]: {
      globalNotes,
      players: {
        [targetPlayerId]: {
          notes,
          pokemon: {
            [targetPokemonRecordId]: { tag, notes }
          }
        }
      }
    }
  }
};
```

The current client uses this scoped Intel container for the opponent drawer. Legacy unscoped `state.playerIntel` is preserved as a migration source for the game owner/local-dev viewer so old notes do not vanish, while newly edited Intel saves under the active viewer profile. In linked games, no logged-in Site Shell profile means Intel facts can still be browsed, but note and tag editing is disabled until a viewer profile is active.

The same Intel data should remain available from a global drawer so players can check notes from Player Hub, Battle Phase, Pokedex, or other pages without losing context. A future compact notepad tab may surface it in Teambuilder without becoming a permanent third column.

Do not expose another player's real Teambuilder as a tab switch. If Rival Saga needs opponent-side building tools, create a read-only Scout Mode that lets the viewer model possible opponent sets from public/observed legality and their own assumptions. Scout Mode can share the Teambuilder UI language, but it must save as the viewer's Intel/analysis, not as the opponent's private build.

For the current local backend, this is primarily a UX/data boundary, not real security. A hosted version must enforce the same permission rules in API routes and storage so private prep data is not sent to clients that should not see it.

## Battle Result Event Direction

Future `Battle Result Saved` events should be responsible for:

- saving the battle record
- updating or deriving player win/loss records
- updating or deriving Pokemon KOs/deaths
- updating or deriving Pokemon battles won/lost
- updating MVP Race calculations
- updating Player Sheet Pokemon stats
- applying money payouts
- applying momentum changes when rules are known
- updating battle log/history
- creating Activity Log entries
- storing undo data where practical

Future battle payout automation should fit into the battle save confirmation flow:

1. Calculate payout preview.
2. Show salary, win/loss payout, class/perk/token modifiers, and total.
3. Save Battle Record.
4. Apply payout and log the event.

Do not apply payout changes while the battle form is merely being edited.

## Money Payouts From Battle Phase

The standard Gym payment and browser preview share the Battle Pass, Hype Sponsor, Fresh Rotation and Stubborn calculations in `perk-runtime.js`. Battle cash bonuses are itemized separately from salary multipliers. Party comparisons use exact locked Pokémon IDs. When a locked party is unavailable, the server can use verified Team Preview and completed battle evidence. Payment stores the awards with the result and ledger entry for reload and correction.

Most player money is earned through gyms and battles. Future Battle Result Saved events should be able to calculate and preview battle payouts before the result is confirmed.

Battle payout inputs may include:

- base salary
- win payout
- loss payout
- trainer class bonuses
- perk bonuses
- momentum effects
- active token/effect modifiers
- other future game effects

The Battle Recording flow should eventually show a payout preview before saving.

Example:

```text
Gold payout:
Base Salary: 1000
Win Bonus: 1500
Trainer Class Bonus: +500
Total: 3000

Steevee payout:
Base Salary: 1000
Loss Bonus: 500
Total: 1500
```

The full salary formula should not be implemented until the real values are known. The important architecture point is that payout automation belongs inside the confirmed Battle Result Saved event.

## Effect Activation Events

Items, tokens, perks, buffs, nerfs, trainer class effects, Bulletin Board rewards, Victory Road rewards, and similar systems should activate through an event flow.

Do not make effects apply instantly from random buttons.

Preferred flow:

1. Click effect/item/token/perk.
2. Contextual menu opens.
3. Choose Activate.
4. Activation Overlay opens.
5. Select valid target/options.
6. Preview consequences.
7. Confirm.
8. App applies effect.
9. Activity Log records it.
10. Undo is available if supported.

The Activation Overlay should eventually understand:

- who is activating the effect
- what effect is being activated
- valid target type
- selected target
- optional choices
- duration
- result
- confirmation summary

This lets the app become rules-aware instead of only a visual tracker.

See `EFFECT_RESOLUTION_ARCHITECTURE.md` for the target timing/source/target/resolution/consumption model that should guide effect metadata before more automatic token, class, perk, item, TM, Pokemon, and manual host-event resolvers are wired.

## Action Phase Location Rules

The Action Phase uses location-based confirmed events. Players should choose where to spend actions, preview consequences, then confirm the visit/effect.

Current surviving location rule foundations (Route Exploration is documented separately by the current Route runtime):

- Department Store: one persisted visit per Gym over the unrestricted Item and TM catalogs, with one 75% sale, capped normal savings, and three stable Clearance rolls. Move Dojo and Item/TM Points are removed.
- Day Care: deposit up to two Pokémon for $1,500 each. They remain visible but unavailable and return automatically next Gym with +3 Levels and a TM choice.
- Ranger Base: repeatable escalating actions. First action scouts one moveset from each player during Team Preview; second lowers one Pokemon to the next lowest gym level cap; third shields one Pokemon from bans until the next Ban Phase ends. Each action gives 1 Ranger Credit. Ranger Credit milestones reset each series.
- Graveyard: confirm a batch release, total consolidated-tier Destroy Value, and grant one Curse Wheel reward per complete $6,000.
- Game Corner: buy/use consolidated Battle Tier Tickets or play the $2,000 Slot Machine with the finalized 20/30/25/15/7/3 table.
- PC: Legacy Tickets can only be used here. Supports Legacy releases and 1/2/3-ticket Legacy effects.
- Pokemon Center: restore recent released Pokemon for tier-scaled costs or buy an Emergency Immunity Token for 5000 that expires at gym end; current behavior has no dependency on the retired pre-Route encounter runtime.
- Dragon's Den: leave exactly one Pokémon for one Gym at consolidated-tier cost, then choose a legal move or AAA-approved Ability.
- Silph Co. R&D: develop up to three Pokémon at consolidated-tier costs; each persists two Ability and four Move options until one is selected.
- Bulletin Board: once per Exploration/Action Phase, receive 3 random quests, reroll one for free, and complete quests for cash rewards. Completing all 3 grants a free Bulletin Board visit next gym.

These rules should not become instant-apply buttons. They should become confirmed Action Phase events.

## Temporary Pokemon Facilities

Daycare and Dragon's Den are temporary Pokemon facility systems. Pokemon should remain visible on the Player Sheet while unavailable, with a facility badge/status instead of being removed from the roster. Breeder remains a Trainer Class name, not the Daycare location name.

Daycare behavior:

- Placing a Pokemon in Daycare marks it unavailable with the legacy `breederStatus` save field until a future data migration renames the field.
- Deposited Pokémon have pending facility rewards: `+3 Levels` and `TM Move`.
- Gym Start returns eligible Pokémon automatically, clears the unavailable status, applies +3 Levels once, and creates a choice from the species' complete canonical TM learnset.
- `rewardApplied` makes repeated Gym Start processing idempotent.

Dragon's Den direction:

- Dragon's Den should use the same facility-status idea, but return automatically rather than through manual pickup.
- Placement marks the Pokémon unavailable and stores one generic reward choice.
- Cost scales by consolidated Battle Tier; every stay lasts one Gym.
- Gym Start returns the Pokémon idempotently and persists the unresolved legal move / AAA-approved Ability choice.

## Temporary Pokemon Grants

Temporary Pokemon granted by perks, Trainer Classes, rentals, or events are a separate system from facility-unavailable owned Pokemon. They should use one reusable grant contract instead of source-specific roster exceptions.

Conceptual grant shape:

```js
{
  sourceType: "Perk",
  sourceId: "<grant instance ID>",
  playerId,
  quantity: 1,
  selectionMode: "chooseAny",
  maximumTierOffset: 2,
  minimumTierOffset: null,
  startWindow: "teamSubmission",
  expirationWindow: "endOfBattlePhase",
  countsAsRoster: true,
  countsAsPermanentOwnership: false,
  canTrade: false,
  canRelease: false,
  canEnterLegacy: false
}
```

Temporary selection and record lifecycle:

1. The Team Builder detects valid grants from active perks, Trainer Classes, events, or rentals.
2. A source-authorized action opens the shared Species Browser with that grant's pool and tier filters.
3. Before Team Lock, the choice remains a `PendingTemporary` entry in the private team draft. Searching or changing the choice must not create Pokemon records.
4. Team Lock revalidates the source, tier limit, quantity, timing window, and team legality.
5. A valid lock creates one normal Pokemon record with a real ID, `rosterType: "Temporary"`, source metadata, start/expiration windows, and `temporaryActive: true`.
6. The locked team replaces the pending choice with that record ID.
7. End of Battle Phase sets `temporaryActive: false`, removes future roster eligibility, returns any surviving held item, and preserves the record and battle history. Expiration is not a release.

While active, a Temporary Pokemon appears on the Player Sheet and in the Team Builder, can be configured normally, and records battle statistics. It does not count as permanently obtained, trigger catch/obtain effects by default, enter Legacy, become tradeable/releasable, or retain upgrades after expiration.

The Species Browser can place an unavailable database candidate in a draft. Team Lock requires a valid roster record or an implemented access grant.

Wildcard and Limit Removal store the owner's chosen position in the private Gym record in `perk-battle-choices.js`. The editor and Team Lock derive the Badge cost and tier ceiling from `team-form-rules.js`. A draft with a chosen slot keeps its positions through submission, including empty slots. Team Lock releases excess Badges allocated to the slot before the choice and records the actual cost and ceiling in the frozen team.

Limit Testing binds the private choice to the owned roster instance, selected battle form and standard slot. A successful matching lock records that the Pokémon was fielded. `limit-testing.js` computes each later restriction from that record’s original Gym, Series and tier excess. Reload and retry therefore use the same expiration. Validators inspect the numbered slot array before deriving participant lists. Reserve swaps and final-party selection keep holes in that array while formats retain their own extra positions.

Tera, Mega and Z-Move Specialist use the same private Battle Perk choice receipt. Their permission binds to a Pokémon ID and a named access. The editor and Team Lock resolve equipped access against that holder, the selected battle form, the Shop eligibility record and the current Gym.

Badge Bandit records the qualifying battle before payout. The loss uses the trainer’s stored Badge points after reserving active Badge Grant points. Secret Badge is derived separately. The connected command checks Witness Protection, resolves Guardian Angel or the threatened trainer’s Presence decision, and settles Insurance Fraud only on an actual debit. Its undo restores those effects before refunding the original Payday charge.

Power Limiter joins the recorded participants to their trainer’s locked slots to recover the form actually fielded. Older results without saved slots use the species recorded in the battle. The server sends eligible species names to the owner and recomputes eligibility at confirmation. Connected and offline games use the same species-wide Restrict and Substitute resolvers. The Perk receipt records the qualifying battle and the affected status and history records for correction.

Meta Maker uses the Gym Start stage of the opening flow. Its ledger retains the eligible owners and their confirmed selections. The server rechecks both rival rosters, applies copy-specific protections, and records the two future Gyms on each species Restrict. The host can reopen the latest decision while that stage is active. Offline Gym Start and Activity Log correction use the same eligibility and resolution functions.

The authoritative Meta Maker and Power Limiter commands use `class-restriction-compensation.js` to feed committed restriction recipients into the existing compensation service. Scheduled Meta Maker restrictions pay on commitment, independently of their later enforcement date. Protection exclusions remain exact, and multiple restricted species/copies deduplicate under the original choice ID. The choice owns compensation receipts, ledger and balance snapshots. Power Limiter's correction preflight stages its compensation inverse before checking Payday; execution uses the same order. No separate payout undo or new response window is introduced. See Track A CA06 for source-specific HTTP/browser evidence; legacy offline choices are not newly certified for compensation.

## Activity Log And Undo

Every confirmed event should create an Activity Log entry.

Undoable entries should store enough data to reverse the event:

```js
{
  id,
  type,
  message,
  timestamp,
  undoable,
  undone,
  undoData: {
    actionType,
    affectedIds,
    previousState,
    newState
  }
}
```

Undo flow:

1. Read `undoData`.
2. Reverse the original event.
3. Mark the original log entry as undone.
4. Add a new log entry saying the event was undone.
5. Re-render affected UI.

Priority undo coverage:

1. Save Battle Record
2. Clear Current Gym Battles
3. Add Pokemon
4. Release Pokemon
5. Move Pokemon Active/Legacy/Released
6. Add Buff/Nerf
7. Finalize Purchase
8. Activate Effect

Current undo support already covers saved battle records, cleared current-gym battle records, and added Pokemon.

## Source Of Truth Rules

Avoid disconnected manual systems.

Battle Phase is the source of truth for battle performance:
- KOs
- deaths
- battles won/lost
- brought/benched/on-roster
- differential
- winner

Shop/cart finalization is the source of truth for purchases:
- money changes
- inventory additions
- purchase log entries

Effect Activation should become the source of truth for activated effects:
- targets
- durations
- applied modifiers
- logs
- undo data

## Implementation Guidance For Now

Do not try to automate every game system at once.

For near-term work:

- Add comments/data structure foundations where useful.
- Keep battle save, purchase finalization, and effect activation as confirmed commit points.
- Avoid adding instant-apply buttons that bypass logs.
- Add undo data to new confirmed events when practical.
- Leave salary, perk, trainer class, token, bulletin board, and Victory Road automation as future rule modules until their values and edge cases are known.

The long-term goal is:

Enter data -> confirm event -> app updates connected systems -> log records action -> undo can reverse important actions.

## Acquisition Family Architecture

The base Pokemon data/sprite layer remains the source for Pokemon names, forms, and images. Rival Saga adds a separate custom metadata layer on top of that base data for game-specific rules such as Battle Tier, acquisition family, encounter eligibility, form policy, and future unlock behavior. Do not overwrite the base Pokemon/sprite database with Rival Saga tier data.

There is no separate Game Corner-specific Pokemon tier taxonomy. Tiered acquisition systems now use Battle Tier families as the canonical acquisition structure.

Battle Tier families:

- LC + LC Elite = LC acquisition family
- Safari + Safari Elite = Safari acquisition family
- Poke + Poke Elite = Poke acquisition family
- Great + Great Elite = Great acquisition family
- Ultra + Ultra Elite = Ultra acquisition family
- Master + Master Elite = Master acquisition family

Battle legality does not change. For example, a Safari Elite Pokemon remains Safari Elite for Battle Phase legality even though it belongs to the Safari acquisition family.

Acquisition family is used for systems such as Game Corner wheels, Game Corner Tickets, Rich Kid Rental Stable tier selection, tier-based random Pokemon acquisition, Dragon's Den/Pokemon Center-style family-scaled costs, and other reward pools that ask for a rarity band.

Use distinct names:

- `balanceTier` / Battle Tier: competitive tier and battle legality.
- `acquisitionTier` / acquisition family: which rarity family can obtain the Pokemon.
- `battleEligibilityTier`: future form-specific battle legality, when a current/evolved form differs from the family acquisition source.
- `unlockedBattleTiers`: which Battle Tiers are currently legal for the gym after modifiers.

The current code architecture for this layer is:

- `ACQUISITION_TIER_FAMILIES`: canonical acquisition family definitions and their Battle Tier members.
- `GAME_CORNER_TIERS`: compatibility definitions for older Game Corner Ticket/tier save data.
- `rivalSagaPokemonTierMap`: legacy imported source text for roll-pool entries. Its old Safari Zone/Pokeball/Greatball/Ultraball/Masterball ids normalize into acquisition families.
- `normalizeAcquisitionFamilyId(value)`: maps old and new text/ids into `lc`, `safari`, `poke`, `great`, `ultra`, or `master`.
- `acquisitionFamilyIdFromBattleTier(tier)`: converts a Battle Tier or Elite Battle Tier into its acquisition family.
- `getPokemonRollPoolTier(name)`: returns the Pokemon's acquisition family, preferring explicit overrides and then deriving from Battle Tier.
- `getPokemonFamilyAcquisitionTier(name)`: resolves evolved/alternate family members through aliases/cache before returning an acquisition family.
- `getPokemonAcquisitionTier(name)`: family acquisition helper used by cost/scaling systems.
- `pokemonFamilyTierCache`: stores resolved evolution-family acquisition families for evolved Pokemon looked up through the species/evolution-chain data.
- `getPokemonByGameCornerTier(tier)`: compatibility helper that returns Pokemon assigned to an acquisition family for Game Corner Ticket rolls.
- `getPokemonTierLabel(tier)`: converts acquisition family ids or legacy ticket text into player-facing family labels.

Game Corner Ticket placeholders:

- Safari GC Ticket
- Poke GC Ticket
- Great GC Ticket
- Ultra GC Ticket
- Master GC Ticket

Tickets are key-item-like reward/access resources, not normal single-use effect Tokens. Legacy Tickets and Game Corner Tickets should be typed/displayed as tickets even when old save data still calls them tokens.

Game Corner Tickets and Legacy Tickets belong in the Utility Shop, not the Token Shop. Insurance has been removed and should not appear as a shop entry, token effect, utility item, or Graveyard-destroyable token target.

### Series Evolution Locks

The normal acquisition rule remains: when a player obtains an evolved Pokemon, the lowest valid evolutionary stage is added to their roster.

If the obtained Pokemon comes from a branched evolution line, the owned Pokemon receives a Series Evolution Lock toward the originally obtained branch. The lock lasts only for the current Series and does not bypass Battle Tier restrictions.

Examples:

- Glaceon rolled -> Eevee received -> locked to the Glaceon branch for the current Series.
- Gallade rolled -> Ralts received -> Ralts/Kirlia remain usable, but the Pokemon cannot become Gardevoir during that Series.
- Politoed rolled -> Poliwag received -> the Pokemon cannot become Poliwrath during that Series.

Owned Pokemon records can store:

- `acquiredSpeciesId` / `acquiredSpeciesName`: the Pokemon originally rolled or obtained.
- `rosterSpeciesId` / `rosterSpeciesName`: the lowest valid stage actually added to the roster.
- `seriesEvolutionLockSpeciesId` / `seriesEvolutionLockSpeciesName`: the branch target for the current Series.
- `seriesEvolutionLockSeriesId`: the Series that created the lock.

When checking legal evolution options, active Series Evolution Locks restrict choices to species on the ancestry/path toward the locked species. At Series end, the app clears all locks for the ending Series and creates one summary notification per affected player.

Future Battle Phase team validation should eventually check:

- banned status
- restricted status
- Battle Tier legality for the current gym
- active Series Evolution Lock branch legality
- special modifiers from perks, trainer classes, tokens, and effects
- current Pokemon status: Active / Legacy / Released
- Daycare, Dragon's Den, or other unavailable statuses when implemented

Current Game Corner Ticket flow:

1. Player goes to Game Corner.
2. Player chooses Use Game Corner Tickets.
3. Player spends 1 Action to open or reuse a Game Corner session.
4. Player may use any number of owned Game Corner Tickets during that same visit/session.
5. Player selects an acquisition family ticket.
6. App rolls Pokemon from that acquisition family.
7. If the result is currently banned, the player gets a free reroll because that Pokemon cannot currently be used.
8. If an evolved branched Pokemon is confirmed, the lowest stage is added and a Series Evolution Lock notification is created.
9. Ticket is consumed only after the player confirms a Pokemon choice.

The current implementation rolls choices from acquisition-family pools, excludes banned Pokemon from final choices, consumes the ticket only after confirmation, adds the selected/lowest-stage Pokemon to the Active roster, and records the result in the grouped Game Corner Activity Log. Extra costs and requirements are displayed as notes and are not enforced yet.

## Pokemon Index And Form Policy

Rival Saga needs a Pokemon Index layer between raw Pokemon data and player-owned Pokemon records.

There are two different concepts:

- Global Pokemon/species/form entry: the Rival Saga Pokemon itself. This owns global statuses such as Ban, Restrict, Unban Protection, acquisition family, Battle Tier, type data, form policy, sprite policy, and future encounter source links.
- Player-owned Pokemon copy: one player's specific Pokemon record. This owns roster status, KOs, deaths, brought/benched stats, Daycare or Dragon's Den state, selected moves/abilities, copy-specific buffs/nerfs, and source history.

Do not blur those layers. A Ban or Restrict applies to the global Pokemon entry and should make every matching owned copy unusable without deleting those copies. Daycare, Dragon's Den, Silph Co, and battle stats apply to the player-owned copy.

### Form Policy

Rival Saga display names are the player-facing names for Pokemon Index entries.

Form families should generally exist only when the forms are random sprite variants for the same Rival Saga Pokemon. If a form has meaningfully different battle use, type, stats, or rules, it should be a separate Pokemon Index entry.

Current policy:

- Keldeo and Keldeo-Resolute are the same Pokemon.
- Basculin red, blue, and white-striped are one Basculin entry with random sprite variants.
- Minior colors are one Minior entry with random sprite variants.
- Squawkabilly colors are one Squawkabilly entry with random sprite variants and access to its form/ability flexibility.
- Giratina, Palkia, Dialga, Zacian, and Zamazenta item-form variants are treated as the same Pokemon entry with random sprite variants unless later rules say otherwise.
- Ogerpon masks are separate Pokemon Index entries.
- Deoxys forms are separate Pokemon Index entries.
- Rotom forms are separate Pokemon Index entries.
- Paldean Tauros breeds are separate Pokemon Index entries.
- Oricorio forms are separate Pokemon Index entries.
- Indeedee requires a gender choice when rolled; that choice is locked until the series resets.
- Regional forms are separate Pokemon Index entries.
- Cosmetic, stance, weather, season, color, and temporary battle-state forms are collapsed unless we explicitly decide they create a distinct Rival Saga Pokemon.

Currently collapsed examples include:

- Aegislash blade/shield forms
- Alcremie cream variants
- Arceus duplicate plate/form rows
- Burmy cloak variants
- Castform weather forms
- Cherrim overcast/sunshine forms
- Deerling and Sawsbuck seasonal forms
- Flabebe/Floette/Florges flower colors
- Furfrou trim rows
- Gastrodon/Shellos east-west rows
- Genesect drive rows
- Gimmighoul chest/roaming rows
- Maushold family-size rows
- Mimikyu disguised/busted rows
- Morpeko full-belly/hangry rows
- Tatsugiri color forms
- Unown form rows
- Vivillon pattern rows
- Wishiwashi solo/school rows
- Xerneas active/neutral rows

The code architecture for this layer is:

- `rivalSagaPokemonDisplayNameMap`: canonical Rival Saga display labels for special entries.
- `pokemonIndexCollapsedAliasMap`: maps cosmetic or same-use forms into one Pokemon Index key.
- `pokemonIndexSeparateFormKeys`: documents true separate battle-relevant form entries.
- `getPokemonIndexKey(name)`: resolves raw names, aliases, and sprite keys into the Rival Saga global Pokemon key.
- `getRivalSagaPokemonDisplayName(name)`: resolves the player-facing Rival Saga name for an index key.
- `getPokemonIndexFormPolicy(name)`: returns whether a name is collapsed, separate, random-sprite, and which sprite keys may be used.
- `getPokemonSpriteVariantPolicy(name)`: returns random sprite variant behavior for collapsed families.
- `buildPokemonIndexEntries()`: aggregates tier data, type data, owned copies, global rule status, and ban history into future Pokemon Index entries.

Future Pokemon Index surfaces should use these helpers instead of directly reading raw sprite aliases or tier-list names.

## Battle Tier Layer

Battle Tier and acquisition family are intentionally related but separate.

- `balanceTier` controls competitive balancing, Battle Phase legality, comparison filters, and other rules that care about power level.
- Acquisition family is derived from Battle Tier families for obtainability, Game Corner Tickets, reward bands, and family-scaled costs.

The first balance tier import comes from `rival_saga_tierlist_view (1).xlsx`, using the workbook's `Raw Data` sheet. Color coding and "Up Leaning" / "Down Leaning" review notes are intentionally ignored for app behavior.

The 12 balance tiers are:

- LC
- LC Elite
- Safari
- Safari Elite
- Poke
- Poke Elite
- Great
- Great Elite
- Ultra
- Ultra Elite
- Master
- Master Elite

Implementation notes:

- `pokemon-balance-tiers.js` is generated spreadsheet data and should not overwrite base Pokemon/sprite data.
- `RIVAL_SAGA_BALANCE_TIER_ROWS` stores imported Pokemon/form balance assignments.
- `RIVAL_SAGA_BALANCE_TIERS` stores tier labels, ordering, and counts.
- `getPokemonBalanceTierEntry(name)` resolves a Pokemon or form into its balance tier through the Pokemon Index key layer.
- `buildPokemonIndexEntries()` includes both Game Corner obtainability tier and balance tier so the Pokemon Index can filter by either one.

## Token Effect Contract

[`SAGA_TOKEN_RULES.md`](SAGA_TOKEN_RULES.md) is the current human-authored Saga design authority for Token timing and interaction semantics. Runtime behavior that contradicts that document is a defect, not an implicit rule change.

The implementation sources have narrower roles:

- `token-effect-contract.js` is the executable Token declaration contract.
- `TOKEN_EFFECT_MATRIX.md` is generated documentation derived from that contract.
- `app.js` contains the actual runtime resolvers and state mutations.
- The catalog and contract currently have 45/45 stable-ID parity, but parity does not prove that a resolver performs its complete Saga effect.

The declaration contract classifies Token resolution into three modes:

- `Automatic`: intended for effects whose full state mutation can be owned by the app.
- `Guided`: intended for effects that require a specific external result before a supported mutation can finish.
- `Host Confirmed`: intended for effects that require a host-completed external operation.

These labels describe the intended declaration contract. Thirty of the 45 catalog Tokens have effect-specific `verifiedComplete` evidence; the remaining Automatic and Guided resolvers include partial and text-only behavior. Protection enforcement is category-specific and several effect-specific timing/lifecycle paths remain incomplete. The Token system is under active implementation and is not functionally complete.

Runtime usability is a separate contract axis: `usable`, `guidedOnly`, `developmentOnly`, or `blocked`. Client timing checks, modern and legacy declaration paths, response recording, and prompt resolution consult the same fail-closed gate before consumption or mutation. `developmentOnly` and `blocked` effects cannot resolve through gameplay controls. Atomic completion checks enforce 7 Tools copy delivery and continue to protect incomplete Smokescreen and private Foresight outcomes from closing as successful resolutions.

Structured Foresight set fields remain stripped from shared storage and legacy API delivery payloads. The player-view foundation above does not yet deliver private Foresight grants. A completed implementation still needs a source-player-only authorized result; hosting must not confer access to hidden sets. SSE now carries revision metadata rather than effect payloads.

Consumption behavior for withdrawal, illegality, negation, protection blocks, no-effect resolution, host rejection, administrative cancellation, and Guided UI closure is not yet one approved universal Saga rule. See `SAGA_TOKEN_RULES.md` before changing lifecycle behavior.

The Token Scenario Launcher runs against an in-memory working clone and retains a read-only entry baseline, sandbox session ID, and captured real-state revision. Low-level gameplay persistence and inbound multiplayer merging are blocked while a sandbox is active. Discard reloads authoritative real state when possible. Commit requires a matching backend revision and keeps the sandbox recoverable until the server confirms persistence.

### Current Control-Slice Controller Boundary

`token-control-controller.js` is the shared controller boundary for the current Restrict, Unban, Arena Trap, Clear Smog, Rage Candy Bar, Extra Ban, Substitute, Incinerate, and Steal slice. It owns common declaration legality, response-window state, resolution revalidation, provisional consumption/refund, structured resolver dispatch, global-rule mirroring, exact Arena Trap validator requirements, Curse targeting, Sticky Hold, and the isolated scenario controller used by Integration/Browser QA. `app.js` delegates current-slice legality and automatic foundation mutation to this module while retaining the broader Live Referee prompt-chain, UI, logging, persistence, and announcement lifecycle.

`token-qa-harness.html` is isolated test infrastructure. It provides visible browser controls for the three required current-slice scenarios and saves every interaction to a temporary backend before real refresh assertions. It is not a second gameplay UI and does not replace Live Referee.

The evidence boundary is explicit:

- Unit tests exercise pure scope and resolver rules.
- Integration tests execute the shared controller, both Arena Trap team validators, exact Incinerate inventory destruction, exact Steal ownership/team cleanup, authoritative backend reload, controller undo, stale-declaration refunds, and structured history outcomes.
- Browser tests click visible controls, inspect rendered state, refresh from the authoritative backend, and fail on browser errors.
- Static Wiring only proves source registration or ordering.

Completion evidence is effect-specific. The first ordered completion slice adds production browser evidence for Follow Me, Ditto, Lingering Aroma, Move Deleter, Knock Off Curse, and Revenge; other Tokens remain `partial` or `textOnly` until their own end-to-end surfaces are proven. Full five-client multiplayer validation and unresolved effect-specific lifecycle rulings remain outside this QA hardening pass.

## Action Operation Lifecycle

Action visits still own the committed Action cost, but turn ownership no longer derives from the visit count alone. Each newly committed visit creates one persisted operation in the current Series/Gym Action state. The operation records its player, Action number, location/service, commit timestamp, linked feature session or pending situation, status, and completion reason/timestamp.

`actionTurnInfo()` gives an unfinished operation priority over visit-count rotation. Location flows explicitly complete that operation after their required session, choices, pending effects, response chains, manual work, and mandatory follow-ups finish. Immediate locations use the same completion function synchronously. Multi-service locations such as Daycare, Game Corner, Pokemon Center, Graveyard, PC, and Department Store expose an explicit Finish Action boundary; their Finish control sends a compact authoritative operation command instead of uploading the whole game merely to advance status. Encounter automatically completes its linked operation once every allowed roll has been obtained, including migration repair for already-obtained review sessions. Because the operation is stored with the gym Action state, reload restores the committed cost and the same resolving player without spending or advancing twice.

## Provisional Action Control Declarations

Ordinary Action Control Timing remains open while the current Action player is choosing a destination. An Action starts for Control-locking purposes only when the destination is authoritatively confirmed. That server reservation closes Control Timing for the entire location operation; completion or release of an unstarted reservation reopens it without advancing the interrupted Action.

`ordinaryControlTimingStatus()` is the shared non-response gate outside that race. It opens ordinary Control for the current pre-Gym priority holder after Class preparation, during idle Action decisions, Team Building, Shopping, and after Battle Payout has a terminal result. It fails closed for active interactions, required repairs/choices, Team Lock, Sabotage, Team Preview, Rival Battles, and unfinished payout. Phase-specific Sabotage or Team Preview effects use their own contract permissions and cannot leak through this gate.

The declaration lifecycle is deliberately split into five stages:

1. Control Timing is available.
2. A player claims it with one named, exact owned effect record.
3. The player completes persisted targets and choices while the Action destination is paused.
4. Final confirmation revalidates and consumes the exact effect once.
5. The normal response chain and resolver lifecycle begin.

`provisional-declaration-runtime.js` derives the current Action decision, Control-open state, provisional blocker, and destination reservation. The backend routes in `server.js` own claims, draft revisions, confirmation, withdrawal, host release, and destination reservations under the saved game version. The first accepted claim or destination reservation wins; stale clients receive current authoritative state and neither losing request consumes or mutates anything. A provisional Activity records `declarationStage: provisional`, exact inventory identity, interrupted continuation, draft selections, `notConsumed`, and `notStarted`. Withdrawal becomes terminal `withdrawn` with no refund because nothing was spent. Duplicate confirmation and stale revisions fail before a second consumption.

The Live Referee effect inventory uses a three-row bounded screen: persistent situation header, the only scrollable card collection, and persistent navigation footer. The HUD stage remains overflow-clipped so large inventories cannot expand the phase rail or place effect cards beneath the header/footer.

## Live Referee Player Context

Site Shell viewer identity, the trainer controlled by gameplay controls, and the current gameplay decision owner are distinct concepts. `getLiveRefereeControlledPlayerContext()` is the single Live Referee authority for those IDs. Normal multiplayer resolves the controlled trainer from the authenticated viewer's linked trainer slot and shows a waiting screen when another trainer owns the current decision. Free Testing is the explicit exception: it derives control from the current response-priority owner, pending Trade recipient, Action-operation owner, required task assignee, or Team Build/Lock owner.

Effect-source rendering, Token inventory, target forms, confirmation drafts, response submissions, Trade forms, Token consumption, pending-event actors, logs, announcements, and the player pentagon consume that same controlled-player ID. Submission paths revalidate it so a stale submenu cannot mutate the previous trainer after priority or Action ownership changes. Free Testing renders `CONTROLLED` on the gameplay-controlled pentagon node; normal multiplayer retains `YOU` on the viewer-linked trainer. Explicit Advanced Timing, repair, and scenario tools may still expose deliberate player selectors and do not inherit Live Referee impersonation.

## Effect Availability And Sabotage Revisions

The server retains ordinary and Mystic Foresight rollback snapshots. A shared save reconnects the omitted snapshot by declaration ID. New phase-advance undo frames match each Trainer’s public revision entries to the authoritative windows for that Gym. The editor compares captured slots using the same defaults and calculated levels as the displayed draft. The server validates the saved sets against the original revision scope.

Parting Shot uses [shared Party options](team-rule-context.js) for reserve availability and forced membership. Its [server authority](parting-shot-authority.js) still validates the exact pair, incoming set, and Badge allocation before the swap.

`getUsableEffectsForContext` is the Live Referee availability boundary. It accepts player, Gym, phase/subwindow, active operation, pending revision, and viewer context. An owned effect is visible only when its canonical contract, runtime usability, timing permission, declaration/reaction role, required targets, and blockers all pass. Sabotage exceptions are declared by contract through `timingPermissions.sabotageCurseWindow`; the UI does not infer permission from a category label.

Set-changing effects resolved during Sabotage may create a persisted parent revision operation. Child tasks retain the affected player and exact roster instances, source effect, reason, required changes, allowed edit scope, and locked snapshot revision. The operation blocks proactive declarations and gameflow until every child is explicitly confirmed. Teambuilder remains the editor and validation authority; scope baselines prevent team membership, Badge assignments, or unrelated sets from changing unless the effect grants those permissions.


## Remaining Action integrations — 2026-09-26

Ranger rental access is implemented in `ranger-rentals.js`. Records remain inside `actionServiceSessions[].rental`, outside `pokemonRecords`; `battleRosterForPlayer` combines owned Active Pokémon with current-Gym rentals only for Battle preparation. General collection, trading and sacrifice lists remain based on owned records. The rental pool is a stable table/Series/Gym-seeded draw from the current tier catalog, persisted on first access. The normal visit snapshot handles payment and rental undo. Rental Scout captures effective ownership on the first persisted Gym Start state. The server stores the extra options outside shared state and delivers each through the controlling account’s private gameplay view. Ranger purchase and undo use the ordinary rental contract.

Preferred order for the remaining Action work:

1. **Authoritative Battle data and player-scoped transport.** Reuse existing account sessions and trainer ownership. Scope HTTP snapshots, events/SSE, history and undo payloads; move edits that touch another player into validated server commands. Verify with two real player sessions. This is the prerequisite for genuinely private Ranger Battle Report, not another login system.
2. **Ranger Battle Report and Adaptive Loadout.** Add durable private full-set grants after public preview, two immutable legal submitted sets, public Adaptive markers, and persisted per-battle set selection. Test Reserve combinations and normal ownership/resource rules.
3. **Curse Ritual and Candy resolution.** Connect each Ritual result to the existing Curse resolver with exact target/choice contracts and server-authorized cross-player mutations, without Token consumption or response windows. Rare Candy is a Token in current Notion Chapter 7.6, not a generic held Item; its consumption needs the shared level-change path, including Inverse Candy. Hunt presently awards the inventory reward but cannot consume it.
4. **Trainer Classes and Perks, then their Game Corner games.** Import the current 38-Class catalog and audited Perk catalog, implement actual effects, uniqueness, on-obtain versus temporary-copy rules, slot replacement and expiry. Only then enable Trainer Cards and Perk Slots; rolling a label is insufficient. Rental Scout should join the Gym-opening hooks here.
5. **Global Gym Modifiers, then Modifier Roulette.** Current Notion Chapter 11 defines 148 live Modifiers and shared eligibility, compatibility, saturation, timing and expiration. The roulette must use that engine and enforce effects globally. Do not resurrect Field Tokens.
6. **Route causal undo and final integrated QA.** Reverse exact encounter, reroll, Token, acquisition and Action-spend records while preserving later unrelated activity. Then cover remaining Center services, all Frontier offers, Graveyard protection/family combinations, Ranger permits/Reserve, and individual Action perks. Route undo is an outstanding implementation task, not a missing-rules dependency.

Reviewed live Notion Ranger Base, Trainer Cards, Perk Slots, Modifier Roulette, Trainer Classes, Gym Modifiers and Candy Tokens on 2026-09-26. The remaining major gaps are shared-system integration; no additional gameplay ruling is required to start the transport work.

### Natural-aspect Trainer scenery

Trainer backgrounds now render as a page-level decorative image at full available width and intrinsic aspect ratio. This supersedes the earlier fixed-height hero crop/zoom behavior. A mask fades only the final 25% of the image into navy, independently of card or roster height. All registry selections and previews use uncropped proportions; existing saved selections and load fallback remain supported.

### Selectable ornamental trainer frames

Four supplied PNG styles are registered in ui/trainer-card.js independently of theme color. Original assets remain intact under assets/trainer-frames; inline SVG panel masks remove painted interiors while CSS provides tinted, blurred glass. Frame decoration does not intercept input or replace live HTML data. Desktop uses a compact 960px composition; narrower layouts use individual ornamental panel viewports. Existing frame preferences remain supported. Natural-aspect page scenery is unchanged.

### SVG trainer theme kit integration

Four transparent SVG styles are available through the existing frame preference: Tidal Elegance, Solar Dawn, Celestial Moonlit, and Art Nouveau. The renderer reuses the authoritative live stat nodes and existing profile controls. SVG styles use equal stat footprints and the kit's alternate stat ordering; previous styles retain their existing order. The SVG stays proportional on desktop and is hidden for responsive HTML on narrow screens. Full-width natural-ratio scenery and existing saved selections are preserved.

### Approved Tidal raster preview

Tidal Elegance now loads an alpha-cleaned PNG derived from the supplied final artwork rather than the earlier SVG interpretation. Its fixed 3:1 proportion is preserved with contain fitting; CSS glass and live HTML remain separate. The existing preference ID is retained. The other three final raster designs await the requested Tidal-first visual review. Perks and effects expose visible hover/focus details with Escape dismissal.


## Atomic grouped Action undo

`action-undo-groups.js` derives Action groups from private server decision/visit/opportunity identities. The client sends only the root decision ID. Existing step undo adapters execute against an isolated candidate; only a completely valid sequence is persisted, with one external version increment and receipt. Group requests retain player/host authorization, and random replay caches survive reversals. The Activity Log renders grouped summaries and nested step controls; undo is not placed in Action workspaces. Missing historical checkpoints fail closed.

Action completion responses include the projected authoritative state and version together. Completion creates an undo checkpoint and public log entry; clients must receive that history before saving again. Frontier landing/roster navigation is local UI state and never reserves an Action.

All V2 Action destinations share local artwork/preparation navigation. Preparation does not reserve a destination or mutate gameplay. Existing server start commands remain the commitment boundary; public catalog previews must not call random-offer generators or expose saved replay offers.

### Taunt forced declaration ownership

Dirty Tricks binds two ordered Trainer and inventory record pairs at confirmation. After protection, the resolution receipt authorizes exact forced declaration IDs and Token types for the remaining recipients. Only the first declaration opens immediately. [Taunt](taunt-runtime.js) follows the parent chain after completion, negation or valid release, waiting for nested forced uses and Class decisions. The next owner must use the original Token or release it if unavailable. Undo removes the dependent prompt from both activity mirrors when reopening its predecessor.

Taunt resolves into a deterministic server-owned provisional declaration for the selected Token owner. `taunt-runtime.js` probes legal uses through `token-declaration-legality.js` without selecting the owner's choices. Confirm revalidates availability; release requires an unavailable use. Normal Referee resolution and direct Ditto commands retain their own atomic consumption and payment boundaries. Forced child undo restores the mandatory declaration; refunded activations use a fresh payment attempt identity. Unsupported forced-use adapters remain explicit migration dependencies in TOKEN_B2_STATUS.md.

Taunt legacy recovery verifies the parent declaration and resolution receipt against the child owner and exact Token before confirmation. A host can release an unverified unconfirmed handoff without synthesizing effects or refunds. Parent undo removes both activity mirrors before child confirmation; after confirmation, its dependency history blocks independent parent refund while child undo restores the mandatory choice. The staged source-integration obligations are owned by TOKEN_B2_STATUS.md and close with each source batch before B7 certification.

### Fixed Class acquisition adapter (2026-11-30)

Current cutover: `class-change.obtain` selects the reviewed automatic adapter for Firebreather, Engineer, Ninja, Birdkeeper, Parasol Lady, Gambler and Professor only. Other Classes retain the existing explicit implementation-gap handoff. Both Rebrand and Promotion use the same finalizer. `class-acquisition-resources` captures only new grant records and changed scalar resource values; Promotion persists this inverse in its normal training patch. Resource dependency checks reject spent, transferred, modified or team-selected awards and preserve unrelated additions. Earlier blanket-disabled descriptions below are historical for this enabled subset. No Class ability catalog is certified by acquisition support.

`class-acquisition-fixed-grants.js` extracts the five existing fixed reward families from the disabled prototype. It requires an exact finalized Class instance and source, prepares catalog grants and compensation before mutation, and stores a compact instance receipt for retry/reload protection. It is an internal transaction component, not a new endpoint or authorization layer. Production Rebrand/Promotion remain unchanged until complete acquisition and loss handling are ready. `class-acquisition-pokemon.js` supplies Forecast Partner through the existing canonical roster constructor with Class provenance rather than Route provenance. Prototype initialization stages only acquisition-owned fields and records an instance/session receipt, so failure cannot partly grant resources and re-entry cannot reset owner choices. Existing source commands retain authorization, persistence and undo. See [Class implementation plan](CLASS_IMPLEMENTATION_PLAN.md).

### Rebrand and Class ownership boundary (2026-11-13)

November 30 shared handoff update: `class-change.finalize` is the internal entry used by Rebrand/Class Change and Promotion. Source commands continue to own authenticated selection, transaction isolation, receipts and undo. The finalizer binds the source/recipient, creates the owned instance before invoking the server-selected acquisition adapter, and rejects invalid or falsely completed continuations. Production still selects the nonblocking placeholder; Promotion must gain resource-aware undo and persisted owner choices before enabling acquisition rewards. Transport cannot select an adapter.

Rebrand owns targeting, wheel decisions and forced replacement. class-change.js owns the shared replacement mutation, fresh Class identity/lifetime metadata and Cold Wave replacement cleanup. It records old Class state and explicit unimplemented acquisition/loss-cleanup markers; markers are not reward queues. The default Rebrand path completes without on-obtain blocking. class-acquisition-prototype.js preserves experimental adapters for the Class milestone, invoked only by focused tests through an internal dependency argument. Transport cannot select this adapter. Production root/API/save-freeze/private-delivery integration is still pending. Future Class acquisition and loss behavior belongs at the shared boundary for all sources, not inside Rebrand.

### Production Rebrand handoff (2026-11-15)

The Referee root resolver now creates a private-origin Rebrand session only after a successful root resolution. /rebrand commands own its RNG, rerolls and lock; class-change.js owns the replacement. Dedicated writes freeze while the wheel is pending, with authenticated recovery and chat retained. Undo uses the existing host/request workflow and retains exact-once refunds and dependencies. App Referee controls render the persisted session; Class prototype adapters remain disconnected. Rebrand acquisition rewards, Class lifetime advancement and general loss behavior remain the separate Class milestone.

### B4.7 Devolve authority boundary

Devolve resolves through referee-resolution-command.js using devolve-authority.js for bundled direct-parent lookup. referee-devolve-repair.js opens existing private Sabotage set-revision windows; player-team-commands.js owns confirmation. team-form-rules.js restricts active temporary overlays to their imposed form. referee-lifecycle.js expires/restores overlays with a separate conflict-checked overlay patch, preserving unrelated development. Existing Referee receipts, private diff undo and legacy snapshot guards own persistence and authority.

### B4.8 Inverse Candy level projection

Inverse Candy is a standard species-wide timed Curse with payload invertLevels. team-build-validation.js reverses effective level modifiers, preserving producer records and existing Haze suppression. Browser and server use the same team rule context. referee-curse-sets.js applies the computed level to current frozen sets; referee-lifecycle.js reconciles affected frozen levels after expiry and timed-grant cleanup through guarded lockedLevels patches. New reward producers must use the shared levelBonus/string representation rather than directly editing effective levels. Series cleanup treats Inverse as a normal temporary Curse.

B4 final legacy guard: shared team validation rejects multiple active held-item Curses applying to one Pokémon, including duplicate same-item records. It preserves original statuses and does not invent precedence or silently repair corrupt saves. Valid new activations already enforce the one-item-Curse species rule.

### B5.1 Arena Trap staged foundation

arena-trap-authority.js supplies trusted saved-state eligibility and atomic forced-team mutation for the forthcoming authoritative command integration. It reuses server-team-rules.js and the existing effect resolver, selects only current-Gym drafts, retains exact identity/Badge allocations and leaves owner repair/compensation pending. It is not an HTTP command, does not authenticate users or consume Tokens, and is not in production root routing yet. B5.2 owns those boundaries and public/private result sanitization.


### Automatic Referee completion

The browser coordinates completion through POST /api/games/:id/referee/advance when a server-owned prompt has completed priority. The server validates room-seat access, declaration receipts and current version, then referee-auto-resolution.js runs the existing authoritative step resolvers in a bounded loop. It never supplies target choices or passes responses. Existing per-step receipts, RNG persistence and causal undo remain intact. Required choices pause completion; undone decisions require explicit review. The coordinator also resumes ready saved chains on reload and returns the Referee to its existing next-task flow. This is not automatic phase advancement.


### Lossless game storage (2026-11-17)
Large saves (>8 MiB logical JSON) use game-storage-codec.js: a versioned dictionary of immutable strings and repeated JSON subtrees. readGame and lobby summaries decode it; wire payloads retain the existing schema. Decoding creates independent objects for every occurrence, preserving undo isolation. Small/legacy JSON stays readable. Maintenance tools must use codec.parse instead of raw JSON.parse for game files, and codec.stringify to preserve compaction. Do not edit encoded nodes directly. First large-save writes preserve a pre-compaction backup; writes remain temporary-file plus rename. Compression preserves every history/receipt/undo value; it is not history truncation.


### State delivery protocol
GET state clients may request application/vnd.rival-saga.lossless+json. After all privacy projection/filtering, the server serializes through the lossless codec and marks X-Saga-Encoding: lossless-v1; gzip is negotiated separately. The browser backendFetch adapter reconstructs the full payload before consumers see it. This preserves history and existing snapshot-save contracts; it is not a partial-state payload. Other/older clients retain plain JSON. Both privacy projectors reuse the same request-local game snapshot on state reads.


### Synchronous browser recovery cache
writeStoredState uses SagaGameCodec to serialize a read-only shallow view of client state directly. It excludes route workspace/transient fields, retains history/undo, and avoids shared-save compaction or deep-cloning the entire state. localStorage replacement remains synchronous and atomic; quota errors retain the previous cache. loadState decodes both legacy JSON and codec envelopes. Shared server snapshots still use createPersistableStateSnapshot and its existing guard contracts.

### Bounded save encoding and independent reconstruction

Storage selection scans string lengths until a lower bound exceeds 8 MiB, then encodes directly; otherwise the exact JSON-size fallback remains. Small-save format, backups and atomic replacement are unchanged. Decoder constructs containers directly but still allocates fresh objects for every reference, including safe own __proto__ data keys. No mutable decoded-game cache is shared across requests.

### Incremental command delivery pilot

See [Performance plan](PERFORMANCE_PLAN.md). Referee Pass can return an interaction/log update bound to its exact pre-command version after durable commit. A server shape guard rejects updates if persistence changed any other gameplay state. Existing privacy projections apply to the response. Client applies only to a matching clean state and separately copies changes into its save comparison baseline. Duplicate/stale/dirty cases retain full reconciliation. Request-level version acknowledgement is deferred only for this opted-in update until application; other transports are unchanged. This is a pilot, not yet a general delta protocol or incremental persistence implementation.

### Personal guidance and recent results

`playerAgendaTask(prompt)` derives one Trainer's current task from the existing prompt, permissions and phase state. Agenda and Live Referee share the destination table and `openAgendaDestination`. A blocking choice takes priority over ordinary navigation. Only the owner of an available team revision receives its control. Navigation does not submit a choice.

`latestRefereeResult` joins a visible resolution log to its exact resolved event and current Gym audit record. `refereeResultLines` formats the saved summary and any matching protection uses or Compensation Payout receipts for Agenda, the Referee and Activity Log. For new automatic effects, require exact source evidence in the viewer's delivered state. Never infer a protected identity from an undeclared target, an inventory difference or an undo snapshot. The recap is derived on render and has no independent save, acknowledgment or undo operation.

### Local opponent browsing

The opponent drawer belongs to the viewing browser. Its `playerId` names the Trainer being inspected. The client omits the drawer from persistent snapshots. For linked rooms, the server discards incoming drawer changes before checking Trainer ownership, preserving any prior saved value for compatibility. Every gameplay field still goes through the existing ownership and resource checks. See [Action authorization](scripts/test-action-authorization.js).

### P2 segmented durable game storage

Plain JSON and [compact storage](game-storage-codec.js) must agree about missing fields. An absent `before` value on a newly appended history row means undo deletes the row. Explicit null remains a value. Older compact saves can contain null for missing fields, so [loan correction](roster-loans.js) treats it as absence only for the keyed return records it appended. Test corrections after a compact round trip as well as in memory.

When a new phase entry pushes a Class check past the rollback limit, [Final Party validation](class-final-party-rewards.js) recomputes expiry with [the shared retention policy](save-compaction.js) and the original reward rows. The history, payments and rewards remain server-owned.

The [Referee save guard](referee-save-guard.js) applies the same retention policy to linked history, including trades during responses. If linked rows differ, it replays expiry against the original server records using the proposed log order. The resulting rows must match exactly. The other Referee records still require exact equality.

On Windows, [the game store](game-record-store.js) retries a blocked atomic rename of a flushed chunk or room file after 5, 10, 20, 40 and 80 ms for EPERM, EACCES or EBUSY. These synchronous waits can delay other requests during contention. No gameplay command runs again during a rename retry. A persistent failure propagates with the previous room file intact. [Storage tests](scripts/test-game-record-store.js) cover both publication steps, failure before a Pokémon Center visit commits, and a subsequent command retry.

Server game reads/writes go through game-record-store.js. Existing plain JSON/lossless saves remain readable. Saves over 8 MiB reconstructed size migrate on write to rival-saga-segmented-v1: the .json manifest references immutable SHA-256-named chunks in the adjacent .json.parts directory. Collections and undo decisions are independently reusable; long strings are shared; large chunks are gzip-compressed. New files are flushed before the manifest is atomically replaced. POSIX flushes directory entries; Windows uses Node file fsync plus rename and does not claim directory-fsync power-loss guarantees. Interrupted pre-publication writes may leave harmless orphan chunks, but never publish a partial generation. No online pruning/GC is implemented.

A pre-segmented-backup retains the previous complete legacy file. Subsequent backups must copy manifest and parts together; use createStore().read(absoluteFile) to reconstruct a standalone logical record. The browser wire/cache codec remains independent of this server-only manifest. Direct JSON.parse or game-storage-codec.parse of the manifest does not reconstruct the game. Small saves retain the existing JSON shape for tools and fixtures. Missing/corrupt chunks fail closed; the server no longer automatically replaces an unreadable save.

Caches are scoped to the most recently accessed game and never expose cached mutable objects to command handlers. Every read returns independent objects. Writes compare previous chunk values to avoid re-encoding unchanged records, but still scan historical values. Existing resolvers still reconstruct/clone full state: these costs remain open P2 work, not solved by incremental disk writes. The benchmark script uses an isolated copy and never changes the supplied source save.

### Pass copy boundaries and compact undo dependencies

Pass copies live mutable state and its selected interaction, but reuses old event/log rows and immutable nested undo payloads. Existing decision/request/receipt metadata receives shallow copies so later status changes do not alias an earlier input. No handler may mutate reused historical payloads in place. Live persistence-hook fields remain deep-copied. Other resolvers retain their existing isolation strategy.

New Pass decisions use dependencyFormat pass-state-sha256-v1: exact prior interaction for reversal, canonical full dependency-state SHA-256 plus a cheap interaction fingerprint for early stale-decision rejection. Object property order is canonicalized; lossy/non-JSON values and Taunt-child exceptions retain legacy snapshot capture. The ignored navigation fields match the old dependency policy. Undo restores only the affected interaction, retaining unrelated state; whole-chain operations can combine legacy snapshot and compact decisions. Existing stored expected/changes snapshots are never rewritten. Dependency hashes are server-generated internal validation records, not client authorization or substitutes for history.

### Deferred sections and safe reference retention

The server opts into createStore().read(file, {lazy:true}); default reads remain eager for exports/tools. Manifest object fields and collection entries use enumerable accessors. Access replaces the accessor on that specific receiver with its independently decoded value; copying property descriptors does not share mutable decoded objects. Pass copies descriptors for unchanged root/history fields while owning its mutable live state.

The store recognizes only its own untouched accessor functions via a WeakMap. Save reuse requires exact source-file and base-manifest equality, checked once per source context. Edited properties, materialized values, foreign files and stale bases cannot bypass normal comparison/encoding. The entire chunk reference graph is integrity-checked on the first deferred read of a manifest, so inaccessible/missing cold history cannot be silently carried into a new acknowledged save. Immutable chunks and parsed codec dictionaries remain cached for the most recently used game; the dictionary decoder never mutates those inputs. This does not skip authoritative command validation or defer durable writes.

Most older command handlers still materialize all sections when they spread/clone an entire game. The optimization therefore applies immediately to state loading and descriptor-preserving commands, not universally to every command. Full-state projection and wire serialization remain separate open costs.

### Live Referee declaration delivery

Claims use the current expected version after pending writes settle; the server rechecks ownership/timing/legality and rejects stale claims. Full-state prefetch is reserved for reconciliation. Delayed claim responses are bound to the originating game/account epoch, including conflict responses. Provisional endpoints negotiate the same lossless format as state reads. One decoded promise serves client acknowledgement and UI consumption; other transport behavior is retained.

Server compact responses encode directly after both existing viewer projections, omitting the existing private-key set before string/subtree interning. Delivery-mode codec behavior matches filtered plain JSON (including omitted undefined object fields, null array/nonfinite values and JSON conversions). Default storage encoding is unchanged. Claims still return full state, so this is transport work, not a claim-delta protocol or final responsiveness acceptance.


### Version-bound declaration updates

referee-state-update.js creates sparse ID-backed collection updates and full replacements for other changed fields. A pre-settlement independent deferred baseline includes both command and settlement mutations. The protocol requires matching game/version, unchanged controlled seats and roster projection dependencies; otherwise full reconciliation remains. sendJson applies existing viewer projections once. Clients validate before/after ID ordering, reject unsafe keys, keep save baselines independent, and fetch full state on any mismatch. No client mutation is trusted as authoritative. History rows already equal to their server activity mirror are not repeatedly cloned. Storage-field equality trusts only untouched accessors from the same manifest and file.

For new supported server-root confirmations, declaration-rollback.js moves only previousInteractionEvents into game.declarationRollbackArchives and records a declaration-history-v1 reference. Other rollback fields stay inline, preserving authoritative inventory-order refund logic and existing recovery fields. Legacy snapshots remain inline. The archive and declaration commit together through the existing atomic store; archives are never pruned by this change. References are protected by the existing authoritative interaction save guard. Normal delivery omits archive contents, and host-only GET provisional-declarations/:id/rollback reconstructs the snapshot with normal privacy projections; invalid references fail closed. Private resolution undo still owns gameplay reversal. Later command whole-game cloning and initial capture remain performance work; this is not responsiveness acceptance.


### Bounded browser recovery journal

referee-recovery-cache.js reuses the authoritative state-update contract for a localStorage recovery journal. Only deltas already applied to a clean matching game/account state enter it. The full lossless base is written under a unique key before the small head is atomically replaced; each entry advances exactly one version for one game. The in-memory writer also checks account epoch and exact current storage head to detect other-tab writes. After 32 updates or 256 KiB, or on mismatch/failure, writeStoredState falls back to its synchronous full checkpoint. Full checkpoint publication precedes old-base removal. Private-view cache clearing removes both keys and resets writer identity.

loadState supports legacy caches and journal replay through the same collection-order validator; missing/corrupt dependencies trigger the existing authoritative backend recovery. No server write is deferred, history is retained in the base, and rollback/undo authority is unchanged. Normalization remains the same after replay. Journaling currently covers claim/draft/confirmation only; Pass and other writers retain full cache checkpoints. Initial load/checkpoint latency and multi-seat synchronization remain separate performance work.

### Scoped Team Preview replacement

Parting Shot uses a private preparation record tied to a provisional declaration and exact locked-team baseline. The Referee resolution rebuilds only the incoming slot, preserves every other locked snapshot, commits public identity and brought-history changes, and opens an acknowledgment-only revision window. Player-team authority enforces own-seat reconfirmation and blocks phase bypass. Private preparation is delivered only through the authenticated ephemeral read model; ordinary shared saves cannot edit the set or locked Party. Source-scoped undo restores changed private reports/history alongside team state.

### Two-sided transaction contract

`transaction-commands.js` owns both offered resources and the optional `requested` side. It plans both directions before committing either and captures both sides for undo. Counteroffers use the same authenticated offer command with a validated `counterOf` parent; parent and child status changes are one transaction. Parent terms remain immutable history, retries reuse receipts, and undo tracks/restores the parent as well as the child. Legacy offers without `requested` retain their one-way meaning. Client normalization and save guards preserve requested resources and counter links.

### Ball recovery acquisition contract — 2026-11-19

Route acquisition may return a read-only `ballRecovery` decision before mutation. The existing endpoint returns that choice without writing/versioning; the client submits explicit `recoverBallIds` in the final acquire command. The command fingerprint includes choices. The authoritative acquisition transaction validates failed customization and charges per returned exact Ball; the existing acquisition undo owns balance/inventory/ledger reversal. No separate reward transaction or new snapshot transport was introduced.

## Pending-result confirmation and obsolete recovery

`pending-result-authority.js` narrowly permits host confirmation for Rebrand/Class Change lock, Route acquisition, and Roulette/Hunt reward claims. Source command modules remain authoritative for result identity, legal choices, response gates, receipts and undo. The permission does not grant other-seat rolling, Reroll, Token consumption or general private-preparation access. Host UI routes into existing result screens; Game Corner host views enable only claim buttons.

`legacy-wheel-cleanup.js` is the retained endpoint/undo adapter for supported obsolete Class wheels, Game Corner Ticket random results and unspent legacy declarations. It archives in place, preserves provenance and resources, and stores reversible changes in private undo records. It refuses ambiguous identities, active linked server decisions and chains with spending/effect evidence. Known retired Roulette/Hunt rewards are recorded as retired rather than granted or redrawn. These exceptional recovery operations do not alter routine compact state-update/cache contracts. Supported shapes and evidence are in TOKEN_B7_STATUS.md.

## B7.4 browser synchronization and ordered undo

Background state loads discard responses older than the installed version before checking local edits. A same-version response arriving after a successful command reset the save counters is also discarded when the browser is clean. Dirty edits still trigger conflict protection; identity changes still reject delivery. This avoids false conflicts without extra full-state requests.

Whole-use Referee undo may compare past an independently canceled, refunded later activation only when private undo decisions prove it was undone and every associated consumption is refunded. Its event, consumption and audit history are preserved when an earlier snapshot is restored. Empty optional revision arrays are normalized for comparison; real phase changes, live effects, unrefunded costs and resource changes still block undo. Existing saved undo snapshots are not rewritten. Focused evidence: scripts/test-background-load-race.js and scripts/test-referee-ordered-undo.js; production Rage verifies two activations and reverse-order undo through reloads.
# Victory Road generated Pokemon rewards

`victory-road-route-choices.js` owns Type Radar's multi-Route private reveals and Swarm's resident batch. Swarm reuses the existing `pokemon` post-roll stage while acceptance, rather than random generation, commits its private discoveries. Per-Route patches and exact acquisition records form a reversible reward transaction. Route access follows current ordinary exploration availability, separately from Extra Encounter Token progression limits; future ordinary access-rule changes must update this boundary too.

`victory-road-pokemon.js` owns Draft Pick/Rare Sighting/Lottery Pick tier pools, saved batches and roster grants. The existing Victory Road post-roll adapter carries their `pokemon` stage through Referee responses and authoritative acceptance. `random-acquisition-pool.js` centralizes exact current active-roster species exclusion for server producers; Route draw and Reroll callers pass only that scope. Legacy retrieval remains a separate Route choice, and explicitly targeted acquisitions do not inherit random-pool exclusions. Remaining random acquisition producers must adopt this policy in their owning implementation checkpoint; the three Discovery rewards do not certify unrelated sources.



### Victory Road Token wheel authority

Token Gate uses victory-road-token-wheel.js under the existing VR ledger and command endpoint, not Game Corner Action sessions or the generic slice pool. A roll's tokenWheel stores twelve stable slots, pre-spin Load receipts and the selected landing. Post-roll replacements persist exact slot identity while leaving the wheel unchanged; final acceptance refills that slot. Normal inventory delivery uses existing reward transactions and undo. Special landings remain pending until their owning checkpoints; see [Token Gate status](VICTORY_ROAD_TOKEN_STATUS.md).

Token Gate bonus spins use victory-road-token-cascade.js: a root tokenQueue serializes child ledger rolls, each with the existing source adapter, response window and reward transaction. Final child acceptance updates the root wheel; collection consumes its queued spin and may add more. Root completion includes the queue. Host spin reversal archives exact child results/windows for replay and restores the preceding wheel/queue; reward reversal and Reroll dependencies remain enforced.

City Victory Road rewards use victory-road-city.js to issue existing temporaryActionGrants, not parallel destination resolvers. Gym 9 grants stay pending-series until series-transition-finalize binds them to the actual selected next Series; older grants remain scoped to their original Series. Reward undo compares the exact unconsumed grant.

City location upgrades also live in authoritative temporaryActionGrants but are excluded from destination browsing. The shared upgrade predicate enables the canonical location consumer; Department Store visits record cityGrantId for snapshot protection and dependent reward undo. City upgrades do not inherit Vending-specific next-Gym penalties.


### Victory Road Safe Haven

Hostile Victory Road response integration uses `victory-road-hostile-response.js` to authenticate a reward root against its accepted ledger outcome and exact saved choice commitment. Referee response Tokens retain their real consumption records; reward roots must never impersonate consumed Tokens. Restriction Order now opens this source from its production claim command. Personal Immunity exclusions live on the managed activity; root undo includes only the affected roll/grant alongside existing state undo. Partial Teleport uses authenticated delayed records and exact recipient exclusions, returning without a declaration window. Returned recipients receive separate exact-target, two-Gym phase-anchored statuses, delivered as individual status additions; original species statuses are not extended. Broader reward-source certification remains pending; see `VICTORY_ROAD_CONTROL_STATUS.md` before reusing it.

Safe Haven uses source-linked lingering statuses and existing reward transactions/undo. Shared control interception computes exact protected roster exclusions before Substitute; global species effects retain their ordinary scope for other copies. Haze/Devolve and Graveyard Restrict forward actor identity so protection applies only against opponents. Steal validation and Swap Meet options consult the same predicate. The next-two-Gym lifetime uses the recorded Series sequence; Purge retains its explicit prevention bypass.

Protective Custody shares the Safe Haven reward and protection predicate with its own status type and three-Gym duration. Both types are registered with Series preview/cleanup, preserving remaining duration through the actual selected next Series and retiring expired statuses.

Control Gate Incinerate extends the hostile reward adapter with resource portions: saved owner/resource pairs, per-Trainer Immunity exclusions, and delayed exact-resource revalidation. It reuses `token-control-effects.resolveIncineratePlans` after source-specific validation; ordinary Token validation still selects one per rival, Victory Road selects up to two. Missing delayed resources are skipped, never substituted. Destruction receipts include protected inventory IDs for the existing snapshot guard, and Referee source undo captures inventory/operation/protection changes. See `VICTORY_ROAD_CONTROL_STATUS.md` for accepted evidence; this does not establish eligibility or counts for other resource rewards.

Asset Seizure uses `victory-road-asset-seizure.js` for its explicit Token-destruction eligibility and source mutation while reusing hostile resource portions and the Trainer-first picker. Resource modules are selected by accepted reward identity, not client-supplied operation type. Each resource source owns its eligibility/protection policy; sharing transport does not turn Item destruction into Token destruction or vice versa. Atomic source drafts plus existing Referee capture retain exact resource history and dependent undo.

New Tricks binds exact participants to its reward's verified completed Battle via `victory-road-new-tricks.js`. Historical owner identifies rival participation; current owner determines personal response eligibility. Its scheduled instance restriction follows Pokémon identity, uses the existing restriction status patch/undo guard, and carries explicitly through the Series transition allowlist. New Tricks source history is recorded on the managed Referee event so historical correction cannot silently change dependent targets. This reuse does not grant species-wide scope or general permission for unknown instance effects to cross Series boundaries.

Paint uses the same forced-slot eligibility calculation before its Action is charged. The copied obligation belongs to the Painter. Server undo records the affected private draft and Battle Party fields alongside the copies. Team Lock and Paint use the same lifetime checks for nested Fusion and Inheritance grants.

Opposing forced-team effects must consult `token-control-effects.opposingTeamLockReason` before commitment and resolution. This shared cap inspects active/unexpired scheduled forced-team obligations across source names, excludes known self-imposed locks and blocks a second opposing activation even on the same Pokémon. Arena Trap and No Escape selection use it; future Class/Perk producers must do likewise. Do not confuse this one-opposing-slot rule with Arena Trap's normal full-roster repair, which removes an unforced team member while retaining the single forced one.

### Exact Perk replacement and redirected selection

Identity Perk Rebrand reuses perk-acquisition.js replacement authority with an optional exact assignment/legacy selector; full Loadout calls remain unchanged. Shared source routing preserves private replay and source undo. A successful Smokescreen can stage perkRedirectPending on the existing authoritative reward event. victory-road-perk-choice.js authenticates the attacker and resumes the same response-complete root through the existing Victory Road command endpoint and small authoritative updates. No separate Class subsystem, response cycle or history snapshot is created. Snapshot guards protect the pending choice; Teleport keeps the original exact Perk reference. See [Identity acceptance](VICTORY_ROAD_IDENTITY_STATUS.md).

Identity offer rewards use perk-acquisition.rewardOffer: source-bound normal offers or a fixed next-tier offer after removing one permanent exact assignment/legacy Perk. They reuse normal claim, refresh, slots and safety behavior. VR grants retain a Perk-system-only before/after patch (no full history) and stable offer identity; later Perk decisions block source undo. Reclaim restores the saved offer, not fresh RNG. Temporary Perks are ineligible for Ascension. The existing Perk command owns final selection; VR does not implement Perk abilities.

Promotion uses victory-road-promotion.js to validate an unoccupied selected Class and call class-change.replace. Its compact inverse captures only the recipient's owned Class identity, Class state/history and Cold Wave statuses. On-obtain and loss cleanup retain their separate Class-milestone placeholders. Temporary secondary Class ability access (Classy/Dual Citizenship) uses copied-class-access.js rather than owned-Class replacement; its source acceptance is recorded in VICTORY_ROAD_IDENTITY_STATUS.md.

### Victory Road atomic Forced Trade

The Forced Trade source validates exact completed-Battle identities and binds current owners before opening the shared hostile response flow. Its two ownership changes are atomic: prevention of either side prevents both. Teleport persists both commitments as one delayed exchange; no new response window opens on return. The source reuses transferred move-grant attachment, private draft cleanup and ownership synchronization rather than treating an exchange as two independent thefts. Existing Referee undo captures the source transaction. See [Roster checkpoint evidence](VICTORY_ROAD_ROSTER_STATUS.md).

### Victory Road recoverable releases

End of the Road reuses releaseExactRosterInstance for restoration-compatible identity and release metadata. Its source adapter validates one exact current roster target per legal rival, resolves independent personal protections, clears private draft references and synchronizes ownership lists. The shared hostile reward controller owns declaration, delayed portions, receipts and undo; release semantics are not coupled to Revenge eligibility or its held-Item destruction. [Verification](VICTORY_ROAD_ROSTER_STATUS.md).

Hostile Takeover reuses resolveStealPokemon after source-specific distinct-rival selection and personal protection. Unlike Forced Trade, each theft resolves independently. The source adapter preserves the same authoritative hostile reward receipts, exact delayed targets and dependency-aware undo; no separate theft implementation or Class lifecycle is introduced. The shared roster picker varies only its source copy and required selection count.

### Loan provenance and finalized-result returns

On transfer, use [setRosterHolder](token-control-effects.js) to keep the saved `ownerId` alias, when present, aligned with `trainerId`. Only the loan record names the original lender for return. The release path updates the optional `rosterStatus` alongside `status` and `rosterType`. Waiver Claim and Center choices read the live loan notice before committing a claim or spending money on restoration.

Loan Shark stores lightweight state.rosterLoans obligations separately from Pokémon status/buffs. Current holder and development stay on the original Pokémon record. Source responses reuse the hostile reward pipeline; lifecycle returns are obligatory transfers, not fresh Steal declarations. Gym payment calls roster-loans.settle only against authoritative finalized results and includes its compact inverse in payment correction. A finalized Gym key is counted once; reverse/re-finalize restores counters and return state without cloning or restoring historical collections. Series roster processing excludes active loan identities from Legacy selection/archive, while Graveyard alone rejects their voluntary sacrifice. Browser snapshots cannot alter loan provenance. See [accepted scope and Saga-end clarification](VICTORY_ROAD_ROSTER_STATUS.md).

Musical Chairs uses a persisted allocation plan within the existing hostile Victory Road event. It separates response/protection evaluation and random allocation from actor review, then commits the saved one-out/one-in exchange atomically. Protection changes carry before-images and are consumed only at commit; participant changes fail safely instead of regenerating outcomes. The pending-choice and automatic-resolution guard reuse existing source-choice boundaries. Whole-exchange Teleport carries original selections and prior personal exclusions. This contract is available to later allocation effects, but does not imply identical timing, protection or shuffle rules.

Roster Roulette reuses the exact allocation commit from Musical Chairs, but owns its completed-Battle source, per-owner protection choices and group construction. Its persisted plan separates equal base groups from contribution-sized extras, preserving roster counts after partial protection. Saved recipient ordering and extras are never rerolled by reload or final group selection. Insurance/Guardian choices finish before random generation; protection consumption and ownership changes commit together. The shared Insurance command permits sequential choices by different threatened Trainers without broadening protection.

Waiver Claim composes the existing exact-release preview with a persisted actor acquisition choice. The pending event holds eligible exact identities and protection before-images, not a full state snapshot. Final confirmation revalidates the preview and commits all releases plus one acquisition atomically through the existing hostile reward undo boundary. Unclaimed records retain ordinary restoration provenance; claimed records retain identity/development/loan provenance, detach private drafts, attach permanent move grants and clear active release metadata. Whole-reward Teleport preserves the single-acquisition boundary.

Pandaemonium's internal ballot core separates eligible-pool/source establishment from immutable per-Trainer locked submissions and cutoff calculation. Its server-only session freezes allowances, records request identities and keeps individual votes out of projected views; only the roller receives aggregate totals after the others lock. Corrections retain cutoff outcomes for identical totals and refuse to reverse already-applied consequences. The source adapter verifies accepted rewards and computes standings and eligibility on the server. Authenticated ballot commands persist private sessions outside ordinary game delivery; projected views enforce controlled-seat visibility and roller-last totals. Shared Referee events contain progress only, block advancement and reject client snapshot edits. Votes reuse compact authoritative updates. Consequence application remains P3 work; a resolved tally is not a completed reward.

Pandaemonium consequence commands reuse non-Token Unban legality and canonical acquisition. They persist a shared Unban pool and private per-Trainer selections, then apply the union once. The approved Ban Phase exception opens no response windows. Narrow before/after legality patches and the exact acquisition record support dependency-aware compound correction before vote correction. Server-managed progress blocks advancement until reward completion, and snapshot guards cover the consequences. Neither ordinary Token timing nor unrelated reward responses change.

Format move legality reuses the shared team-access context: server validation and locked-set provenance pass the actual Party array index, and the browser inspector supplies its rendered slot index. Next-Gym Format statuses grant additional eligible moves only to slots 1–2, without changing Pokémon development or team capacity. Standard exclusions and move-denial validation remain separate. The reward adapter owns status grant/undo and snapshot protection; later Lock Pool/Party structural work remains separate.

Format Ability access follows the same actual Party-index contract as Format moves. The shared access context receives the existing Ability pool and customization legality policy from each trusted host. Browser picker, shared validation and server submission pass the real index; unavailable selected Abilities are errors. Reward read models include gateId because Format and Mastery may share a slice ID while granting temporary slot access versus permanent individual development.

Format Inheritance stores inheritanceDonorId in a private team draft slot. Shared access resolves that exact currently owned donor without mutating or consuming it; Team Lock validates distinct donors against actual Party positions and freezes the resulting set and donor reference. Do not reuse the permanent Mastery donor-sacrifice adapter. Format status comparisons canonicalize only absent display defaults (isCurse=false, phase=action), allowing old normalized saves without allowing gameplay-field changes.


Format feasibility replacements use a separate server-owned formatReplacementLedger bound to the completed source reward and covered Team Building Gym. The /format-replacements endpoint exposes only a small read model, never rollback snapshots or receipts. Whole-source cancellation closes delayed portions through the existing interaction lifecycle and creates a required replacement choice, retaining the original Victory Road ledger. Host undo checks exact affected rows by identity (activity sorting is harmless) and preserves unrelated state. This boundary is implemented. The format-replacement post-roll adapter now supplies Team Building identity/revision to the existing Reroll window engine; Referee capture/undo preserves its private record and replay. HTTP spin enablement, claim/player UI and later Format adapters remain pending. Do not route a replacement by spoofing the original post-Battle qualification or trimming unfinished outcomes from its weighted pool.

Same-Gym replacement collection is source-specific: format-replacement statuses carry coveredSeries/coveredGym and use that exact Gym in the shared access provider. Ordinary Victory Road Format statuses retain their next-Gym interpretation. The collection adapter reuses positive Format grants, verifies the accepted private post-roll window, resolves the required event and records a bounded undo patch. Do not advance the original award Gym or fabricate a new ordinary Victory Road entitlement to grant replacement access. Hostile and structural handoffs remain separate unfinished consumers.

Hostile Format replacements reuse victory-road-hostile-response through format-replacement-hostile, with provenance held in formatReplacementLedger rather than fabricated ordinary entitlements. Resolution decisions capture formatReplacementHostile for dependency-aware undo. Same-Gym status coverage is explicit; returned Teleport portions get their returned Gym. Original Victory Road records remain unchanged. Full constraint fallback and structural Format consumers remain pending; see VICTORY_ROAD_FORMAT_STATUS.md.


### Typed-TM owner acquisition checkpoint — 2026-11-30

Mystic, Blackbelt, Ruin Maniac and Guitarist now use the production owner-choice continuation through Rebrand/Class Change and Promotion. Canonical TM choices are delivered on the persisted task; the server recomputes eligibility on submission. The receiving Trainer alone chooses, while pending acquisition freezes unrelated progression. Promotion supplies a source-bound continuation and exact inverse; host undo reverses the TM choice before the source, or cancels the still-pending source. The Live Referee provides searchable TM cards and direct selection. See [current Class checkpoint](CLASS_IMPLEMENTATION_PLAN.md) for acceptance evidence and remaining scope. Earlier disabled-adapter statements are superseded for these four bundles only; this is not full Class completion. Interactive browser visual QA remains outstanding.


### Family Archive production continuation — 2026-11-30

Winstrate Family now uses the shared production acquisition continuation through Rebrand/Class Change and Promotion. Its two real-Legacy transfer steps have owner-only display readback, open roster-grid UI, source validation, serialized retry and layered host undo. The new GET /rebrand read model is private/no-store and excludes hidden sets; generic saves cannot supply its authority. See [Class checkpoint](CLASS_IMPLEMENTATION_PLAN.md) for current evidence and limitations. Prior adapter-only status is superseded for Family Archive; other Winstrate abilities remain unfinished.


## Rocket Grunt acquisition and Class-bound inventory — 2026-12-01

Team Rocket Supply's two acquisition Steal Tokens are enabled through Rebrand/Class Change and Promotion. They retain canonical Steal identity and counterplay, with an exact source-player/Class-instance lease. Shared availability rejects use outside the existing post-payout gymPayout Control window, after replacement, or by another holder. Client availability and the authoritative declaration checks receive the same state/owner context. Ordinary Steal Tokens are unchanged.

Class replacement removes only unused inventory carrying that exact lease, including transferred grants. Promotion's compact inverse now captures those removals, restores exact holders/positions, preserves unrelated items, and refuses conflicting identities. Replacement copies every player record before cross-owner cleanup to preserve atomicity. Rebrand retains its existing checkpoint undo.

Evidence: 88 focused acquisition, inventory-runtime, initialization, Promotion and HTTP checks. HTTP covers acquisition/retry/undo and a real temporary Steal declaration, payment-window rejection, confirmation, normal priority passes, resolution and ownership transfer. Unit cases cover source-instance mismatch, transferred holder rejection, ordinary Token compatibility, cross-owner cleanup and conflict-safe inverse. No global Token completion status changed.

Acquisition coverage is sixteen Classes. Gym-win supply grants, Stick-Up, Grunt Muscle and automatic Class lifetime expiration remain unfinished; this checkpoint verifies replacement cleanup, not an unimplemented lifetime scheduler. Runtime saves were not changed.


## Veteran owner acquisition — 2026-12-01

The production Class adapter now routes Veteran through the existing source-bound acquisition transaction. class-veteran-acquisition.js derives legal candidates from the canonical obtainable species catalog and current tiers, awards a distinct owned record and binds its ID to the current Class instance. War Stories reuses class-acquisition-legacy.js; both Legacy pickers share display-only metadata for Player Sheet ordering without exposing sets. The owner read model supports a blocked rebuild with an explicit optional decline. No new transport, snapshot-save path or lifetime scheduler is introduced. Source receipts, private delivery and reverse-order undo remain shared contracts.


## Class lock and acquisition classification — 2026-12-01

class-lock.js is the shared server replacement guard used by Rebrand target validation and class-change.replace. Toolkit locks bind to a Class instance and acquisition Gym, use the configured Series order, and block two Gyms without mutating the historical receipt. Undated legacy active locks fail closed. This prerequisite has no production Painter grant producer yet.

class-acquisition-obligations.noRewardClasses excludes both choice obligations and class-acquisition-fixed-grants.classNames. Only that audited no-reward group bypasses the production reward allowlist, using the existing initialized receipt and source undo. Completion denotes acquisition only; lossCleanup remains independent.


## Class-bound Pokémon acquisition and inverse — 2026-12-01

class-painter-acquisition.js runs inside the existing staged acquisition initializer, using canonical Token and Pokémon grant helpers. class-bound-pokemon.js binds cleanup to both lease and acquisition provenance, retires only exact source-owned Class Smeargle records and refreshes holder indexes. Replacement builds new records instead of mutating shared roster references. Promotion's class-acquisition-resources inverse supports exact before/after retirement records in addition to grants and leased inventory removal. It guards later conflicts and restores holder indexes while preserving unrelated additions. The Rebrand save guard protects lease/provenance and roster availability from generic snapshot writes. Historical team/battle snapshots remain historical; active team eligibility reads the usable roster.


## Staged Class lifetime source — 2026-12-01

[Chapter 9](https://app.notion.com/p/3d6ee8471dea8114b965d13d8e668f89) counts only Gyms begun while holding a Class. class-lifecycle.inspect derives the pre-Gym count from exact instance acquisition timing; it never trusts a reset classAge to extend lifetime. beginGym returns updated instance counters with a per-Gym receipt and refuses pending acquisition, due expiration or unverified history. Neither function is called by ordinary saves.

The internal openExpiredClass adapter reuses the Rebrand wheel with the recipient as controller and a non-Token class-lifecycle source. Its parent supplies normal self-Class-change targeting for Reroll validation; it does not consume a Class Change Token or open responses for expiration itself. Ordinary Reroll Tokens retain their existing response flow. It is staged until the production pre-Gym window coordinates required replacements and subsequent Gym entry.


## Pre-Gym Class window transport — 2026-12-01

class-window-commands.js owns the serial window ledger, source receipts and public progress projection. /class-window supports host start and current-owner Keep/free decisions. The private ledger is omitted from client delivery. Initial/free/expiration source adapters reuse authoritative Rebrand wheel operations with self control and normal acquisition sequencing. Global write guards block unrelated gameplay during preparation; shared snapshots cannot fabricate the window.

Class-window gymEntry runs at validated start-to-play transitions (generic timing saves and combined-opening completion). It applies class-lifecycle.beginGym only after preparation, retaining source acquisition timing and marking the counted Gym. Adopting the window requires its use at subsequent Gym entries; existing undated games are not retroactively migrated. Normal world opening and Class history recovery retain separate scopes.


## Class-window decision inverse and timeline recovery — 2026-12-01

class-window-undo.js integrates Keep/free entry decisions with undo-commands and the existing Activity Log. Its compact inverse contains prior window metadata, created source/session IDs and a dependency digest. Rebrand receipt history prevents cancelling a revealed source; phase/Gym checks prevent undoing a Gym boundary. Request receipts survive reversal.

class-history-recovery.js restores missing timing only for the current identified instance using matching server-owned acquisition origins or unreversed Promotion snapshots. Conflicting dates fail closed. It preserves current privileges and resources instead of restoring historical Class-state snapshots. The host's start command stages recovery atomically with window creation; failure of any prerequisite persists nothing. Truly undated legacy history still requires an explicit recovery workflow.
# Host-attested Class history recovery

Fisherman's Route reroll uses `route-roll-commands.js` and the existing retained-result/undo contracts. `fisherman-route.js` owns the automatic duplicate reward, keyed to original result revision. Acquisition evaluates before inserting the new Pokémon; `infestation-route.reroll` evaluates only after successful reroll generation, including ordinary Token resolutions. Route undo captures the reward's exact ledger and balance changes. For Class rerolls with Payday, the inverse refunds the linked Payday payment before reversing the bonus, leaving receipt tombstones to prevent a second refund in common undo handling. No copied Class source is implicitly enabled.

Ranger Encounter Expert uses `class-encounter-expert.js` and the existing authenticated Route roll endpoint. Offers belong to the controller and identify one current Route result or pending pair. The Gym use lives on the exact encounter, so undoing an acquisition does not refund the reroll. The replacement is final for normal reroll, Bug Net, Chosen Catch and Premium Selection paths. Single rolls retain the normal Infestation and replay contracts. Paired offers retain private replay evidence separately from the original draw. Explorer’s Luck keeps public discovery and groups both additional decisions under the original visit. Déjà Vu keeps both candidate lists owner-only.

CA08 updates this boundary: Fisherman's Class reroll, Chosen Catch and duplicate bonus require an exact active acquisition record through `class-ability-source`, including explicit supported copied access. New beneficial self-use choices incur no Payday charge under the current native hostile-effect rule. Historical linked payments still use the ordered inverse described above. Net-income overflow validation uses the actual credit. UI eligibility and confirmation match server authorization; ordinary Token reroll responses remain their own existing path.

Route Type Vision is a read-time capability in `class-route-vision.js`, using authoritative owned Class names, native type pairs and existing Cold Wave suppression. `route-private-runtime.js` merges derived IDs into only the controlling Trainer's delivered knowledge, then restores original stored knowledge before snapshot validation. Master Ball and duplicate-preference command callers supply server-derived known IDs to the existing engine; client command fields cannot assert this capability. Reveals are not persistent grants or public discoveries. Class ownership snapshot guards include these packages even for legacy instances. Copy sources remain unsupported rather than masquerading as actual ownership.

`class-history-manual.js` handles the host-only `recover` command through `/class-window` before Class preparation. It fills missing timing for existing ownership without invoking acquisition grants, records provenance and preserves spent privileges. Receipt-backed recovery takes priority; conflicting receipts and identities fail closed. An unknown wall-clock acquisition timestamp is explicitly flagged; the recorded timestamp is the attestation time, while lifetime calculations use the selected Series/Gym/phase. Durable receipts remain server-only. Compact Activity Log inverses restore metadata before dependent preparation/gameplay; generic snapshots cannot rewrite recovered Class state. The Live Referee uses explicit grid choices with no assumed historical defaults.


### Advance Payment cash boundary (December 1, 2026)

`cash-income.js` supplies a browser/server positive-income quote. Apply it once at the producer's committed credit, keep full outgoing costs, and restore exact prior balances for corrections rather than treating refunds as income. It handles independent Advance Payment durations, non-compounding overlaps and $5 downward rounding. `advance-payment.js` owns the unreduced award and source undo guard; lifecycle and Series-transition authorities retain its status. Producer inventory and verification are recorded in [Risk Gate status](VICTORY_ROAD_RISK_STATUS.md). New income producers must reuse this boundary, not add another layer of reduction.

### New World Order cash portions (December 1, 2026)

`victory-road-new-world-order.js` owns percentage calculation and gross/net transfers. The hostile Trainer adapter commits server-calculated choices, applies personal exclusions and stores `cashSelections` for Teleport. Return uses those original amounts and existing no-response resolution/exact undo. No synthetic Token consumption. Cash snapshot protection belongs to the Referee save guard. Future percentage rewards must define their own rounding and delayed-value rules.

### Simultaneous Class Shuffle ownership

class-shuffle-assignment.js owns unique allocation and legal Chaos swaps; victory-road-class-shuffle.js owns participant protections and integration. Saved plans reuse allocation-choice transport with source-specific validation. All class-change.replace operations precede class-change.obtain so acquisitions see final occupancy. Existing owner acquisition sessions, save guards and dependency-aware Referee undo remain authoritative. Whole-shuffle Teleport preserves simultaneous assignment. [Acceptance evidence](VICTORY_ROAD_CHAOS_STATUS.md).

### Voluntary Token pooling

black-market-crash.js owns a private source-bound exchange ledger and seat-projected read model. Public Referee events contain progress only; automatic resolution waits for player choices. The authenticated /black-market endpoint uses existing compact authoritative updates. Contribution snapshots preserve exact Token records without transferring them early; final confirmation revalidates and transfers all records atomically, then uses token-inventory-grant for the bonus Ditto. Random assignment is retained for equivalent correction replay. Host correction checks inventory dependencies. Ordinary snapshot guards protect the exchange event and contributed/bonus records. No Token activations, Payday charges or hostile responses are fabricated for this voluntary exchange.

### Simultaneous Perk replacement

perk-acquisition.shuffleLoadouts reuses replaceLoadout in two phases: release participating non-consumable slots, then generate same-tier replacements against retained ownership. It keeps existing consumables occupied, preserves temporary assignment metadata and produces two roller alternatives from the same rival assignment. victory-road-perk-shuffle owns source protections and policies; private victoryRoadLoadoutResults stores replay plans while the Referee exposes display summaries. The original response chain pauses for an authenticated choose-perk-shuffle command, resumes without a new response window, and uses existing Referee capture/correction. Per-Trainer Teleport returns reuse the same adapter. General Perk ability implementation remains separate.

### Victory Road Migration encounter adapter

victory-road-migration.js binds an accepted reward to one exact post-Battle Route opportunity. It delegates seeded population replacement to migration-populations.js and encounter work to existing Route commands; it never creates an Action spend or changes the global phase. Its server-private record owns the generation patch and source provenance; the player read model exposes only progress and accessible Route numbers. Source-bound timing exceptions validate the private reward plus operation before allowing normal encounter commands. Normal Route result, Reroll, Ball, acquisition and undo providers remain reusable. Shopping checks the real outstanding encounter as well as reward completion. Correction requires child undo before reversing population changes; monotonic counters and already-undone history are not live dependencies, while later gameplay remains guarded.

Weighted opening generation uses live server-side roster providers for Party eligibility and Roster Audit. The generation ledger stores the selected Type Rivalry pair. Activation validates that pair again, and roster and Battle history stay in their authoritative game records.


### Veteran economy and Gym-end integration (December 4)

`class-veteran-runtime.js` shares verified-instance pricing and derived Best Friend EV growth between browser and server. `class-veteran-gym-end.js` hooks the existing accepted End Shopping boundary and emits the standard compact lifecycle field/log patch. Class replacement naturally removes the current-instance projection without deleting other development. `class-war-stories.js` reuses completed-battle provenance, canonical Legacy identity, player-team transport, private choice delivery and host Activity Log undo; its inverse captures only the affected Trainer, Pokémon and retirement entry. See [Class checkpoint](CLASS_IMPLEMENTATION_PLAN.md) for evidence and remaining protection/access work.

### Veteran private move access and protection (December 4)

`class-old-friends.js` reuses player-team commands, private delivery, the normal specific-move grant resolver, Payday and Activity Log undo. `oldFriendsSelections` is a private draft record map: normal saves restore inaccessible owners' records and reject forged changes. Receipts remain server-only. Undo compares only meaningful owned draft fields and restores only the owner's selection/Class/payment fields, preserving unrelated state. Best Friend uses exact current-instance identity in shared interception and team legality; it is not a host override. Source-specific remaining coverage and unresolved Level/Purge rulings are recorded in [Class checkpoint](CLASS_IMPLEMENTATION_PLAN.md).

CA07 retains that delivery/inverse boundary but removes Payday from new Old Friends activations: granting temporary access to one's own team is not a hostile effect against its owner. Existing saved payment receipts remain refundable through the original source inverse; no historical payment rewrite occurs. C5b resolved the Level/Purge rulings referenced in the older paragraph. Track A's current reconciliation records remaining limits.

### Referee undo UI dependencies (December 4)

Referee snapshot comparisons exclude Activity Log expansion and opponent-drawer state. New compact Pass records use dependency-view version 2 for the same exclusions; version 1 keeps its original fingerprint contract. This does not exempt money, roster, phase or effect changes. Browser Activity Log undo is covered by the Best Friend checkpoint in CLASS_IMPLEMENTATION_PLAN.md.

### Ace Trainer payout integration (December 4)

Current acceptance is reconciled in CLASS_TRACK_A.md CA04/CA05; the older remaining-work statements in this historical section are superseded by the subsequent source checkpoints. Sanctions Office compensation uses `class-compensation.settle` on newly committed visit-owned Ban/Restrict statuses. The existing temporary Action snapshot inverse includes compensation receipts as well as balances, ledger and protections. Do not infer payment from declarations or add a second undo decision; source-specific exclusions and once-per-effect/owner receipts remain authoritative.

`class-ace-runtime.js` shares current-instance and suppression checks between payout preview and authoritative Gym calculation. It returns the Momentum cash rate and explicit Class Badge breakdown; it does not alter Momentum progression. Gym payment stores that breakdown in the money ledger and uses its existing balance/Badge snapshots, dependency guards and correction command. No new lifecycle or undo subsystem is introduced. Remaining Ace abilities are tracked in CLASS_IMPLEMENTATION_PLAN.md.

`class-ace-presence.js` uses the existing Class Gym-entry boundary and End Gym lifecycle patch for Presence. Current-instance Class state stores the counter and Gym provenance, ordinary snapshots cannot change it, and finalized prior-Gym results supply wins across Series boundaries. This does not yet implement optional spending or negative-effect interception; those require source-bound owner choice and correction using the existing protection infrastructure.

`class-presence-choice.js` now implements optional owner choice for the explicitly supported single-target roots listed in C6b. The root previews legality and existing protection before staging a pending choice without committing preview mutations. Choice receipts bind the authenticated owner and decision; the root revalidates the exact target/Class/Gym/counter before spending. The existing resolution capture includes the Class counter, so source undo restores it and retains normal dependency guards. `/presence-choice` uses the existing compact Referee update transport; receipts are omitted from delivery. Multi-target and source-specific adapters remain separate work.

C6c extends that same command to explicit species-Curse and Spider Web targets. Per-owner selections bind the offered identities and counter, and the root defers every Presence debit until all owners have chosen. The existing interception exclusion lists carry protection into each resolver. No new response chain or inventory object is introduced. Direct Rites and other specialized adapters remain separate work; coverage is enumerated in CLASS_IMPLEMENTATION_PLAN.md.

C6d reuses `guardian-direct-choice.js` for both automatic Guardian target choice and optional Presence continuation of direct Rites. `responsesAllowed` stays false. `class-presence-choice.protectRoster` stages all owner selections before debiting counters in the discarded-or-committed transaction. Rite undo captures only changed Presence counters and exact Class instance identities; existing status/session dependency guards still apply. `graveyard-commands.settleCompensation` is shared by direct and resumed resolution to preserve payouts after a protection pause. Lingering Hex uses its existing expiry split rather than introducing another status lifecycle.

C6e adds `kind: 'presence'` to the existing hostile-reward pending-choice contract. No Escape and End of the Road pass eligible post-protection targets to `protectRoster` using cloned Class state and retain their own obligation/release logic. `victory-road-hostile-response` passes saved Presence selections and clears the pending marker at completion. Existing Referee capture/correction includes the counter; delayed returns use the same adapter rather than a new response window.

C6f applies that contract to Hostile Takeover and Loan Shark. Their pre-transfer pass collects targets after passive/attached protection, then `protectRoster` either returns exclusions or pauses the discarded transaction for an owner choice. Only the final pass invokes existing theft resolution and creates successful-loan obligations. Existing source snapshots and loan/payment correction remain responsible for undo; no new ownership or loan-return system is introduced.

C6g reuses the same hostile-reward Presence continuation for Forced Trade, but checks opposing owners sequentially because either protection cancels the whole exchange. No second owner is charged after prevention. Adapter Class state is cloned; pending previews are discarded, and existing source undo restores counter spending with ownership.

C6h connects New Tricks to the hostile-reward Presence continuation. Its first pass collects eligible exact targets after existing protections; cloned Class state and deferred restriction creation keep pending previews mutation-free. The final pass applies the existing timed instance restrictions only to unprotected identities. Current ownership determines the choice recipient; historical brought identity still determines the target pool.

C6i places the shared Presence continuation before RNG in the Victory Road downgrade adapter, after existing attached protections. Class state is cloned with the existing transaction draft; pending choices cannot consume counters or save replacement draws. Only unprotected identities enter the existing planner and retained-roll ledger, preserving source undo/replay without a new random-result system.

C6j adds explicit optional Presence continuation to Smog resolveTargets. The Victory Road caller opts in; Event/Perk callers do not acquire an unsupported pending stage. Class state is cloned before spending, and compact Smog inverse paths include affected Presence counters alongside exact development and grant paths.

## Shared protection boundary — C7

Opening continuation correction (C38/C39): when `opening-class-presence.js` commits projected awards while resuming a deferred acquisition, its source inverse includes primary and Double Major state. New decisions retain a separate protection-context fingerprint without invalidating older decision stamps. Source-owned added log IDs are marked undone on correction; replay preserves history with distinct IDs. The acquisition write guard permits only existing Presence receipts to reach the handler's authenticated fingerprint check, so a successful choice can be retried after opening its dependent acquisition without admitting a new gameplay command.

See [Effect protection matrix](EFFECT_PROTECTION_MATRIX.md). Runtime source declarations extend existing catalogs and distinguish connected contracts from unassessed coverage. effect-protection-runtime owns target exclusion versus atomic cancellation; source adapters retain exact eligibility and existing passive-protection order. Existing private owner-choice continuation and undo remain authoritative. This consolidation covers nine hostile rewards and centralizes existing Token/Class target scopes; other boundaries remain explicit backlog.

C7a adds adapter identity to connected protection contracts. The audit discovers connected adapters from matrix rows, and scripts/generate-effect-protection-matrix.js generates/checks the published table. Great Reset uses the existing exclusion policy and compact Smog inverse, including changed Presence counters.

C7b adds exclude-players to the shared protection runtime. protectPlayers validates all owner choices before spending and uses the existing fixed-target Presence prompt/receipt format. Total Embargo consumes it after passive protection and before status creation. The matrix now distinguishes inspected-but-unconnected source families and publishes their required boundary; those classifications do not activate gameplay.

C7c connects both Loadout Reroll gates and Perk Rebrand to exclude-players before saved Perk replacement plans are generated. Existing replay results and source undo remain unchanged; pending protection uses a cloned Class state and generates no replacement. New World Order is classified as a cash-transfer boundary rather than Class replacement.

C7d applies exclude-players to cash and Token-destruction plans. Source adapters collect actually vulnerable owners after existing protection, then invoke the shared boundary before any ledger/inventory mutation. No-op owners are excluded before prompting; existing source snapshots restore Presence with resources.

C7e filters Incinerate inventory plans through exclude-players before the existing resource resolver. Safeguard exclusions use the same resource category checks as resolveIncineratePlans; protected owners are removed before prompting. Presence is charged once per owner, not per Item/TM, and source undo restores exact inventories with the counter.

C7f connects each Tax Season root to shared exact-target protection after existing protections and before ownership changes. The existing tax advance step runs only after protection completes; preventing a transfer does not suppress the subsequent retaliation. Source undo restores the per-root counter and progression state with ownership.

C7g adds prepared protection to effect-protection-runtime. prepareReward resolves owner decisions on cloned Class state and returns counter patches; commitPrepared validates instance, Gym and counters before spending. Musical Chairs saves patches with its allocation and applies them only at confirmation. Pending choices never draw allocations. Existing source undo retains the allocation and restores counters. Class Shuffle continues its existing branch without acquiring unimplemented Presence behavior.

C7h applies prepared protection to Roster Roulette before quotas, group RNG and recipient order are generated. Excluded identities stay outside the pool; existing contribution conservation and extras govern the rest. Presence patches travel with the saved plan into commitAllocation, preserving reload and source undo without another allocator.

## Consolidated protection flow audit — C8

[Protection flow audit](PROTECTION_FLOW_AUDIT.md) distinguishes actual connections from missing and unassessed source boundaries. Class/Perk Shuffle use prepared player protection; Waiver propagates the delegated release resolver pending state and preserves its Class counter result. Prepared spending now uses class-presence-counter snapshots/patches and source-aware spend validation, including secondary Class sources and suppression. The existing save/receipt/source undo paths remain authoritative.


### Inventory Purge recipient protection at End Shopping

Inventory Purge preflights the existing End Shopping save before gameplay mutation. If an active Ace source needs a decision, it persists a no-response owner-choice event and returns a conflict so the client reloads the authoritative shopping state. The existing Presence endpoint stores choices outside the browser-editable state; no counter or inventory changes commit until End Shopping is submitted again. All affected owners must finish first. The final lifecycle handler resolves player-level protection before Class/Presence expiry, reusing the previous phase context for secondary Class availability. Primary counter changes join lifecycle fields; secondary changes share the existing Double Major inverse so cleanup retains its pre-spend baseline. Existing boundary undo restores the full transaction. No full incoming-state continuation is stored, and no new save API is introduced.

UX limitation: after owners answer, the host finishes End Shopping again; there is no automatic phase advance from a private choice. True Purge remains unavoidable.

### Event Ban protection

The Event ballot adapter collects Presence choices against a saved cutoff result before applying consequences. The shared consequence helper accepts optional exact protected identities without introducing owner choices into other producers. Protected species receive an indefinite structured Ban status with exclusions, tied to the same source as their global rule. Existing Unban and legality inverses own that status lifecycle. Server lock/roster gates require a matching source for legacy-rule exemptions. Event correction restores primary/secondary counters and rejects later spending; Unban reopening replays the original choices rather than charging twice.

## Quick Ball cost and Presence boundary

The encounter command creates one undoEncounterToken decision at activation. When Presence is available, release and Token costs commit while an authoritative quick-ball-choice interaction waits for its owner. Resume updates that same decision with ownership, rewards and counter inverses; it does not re-enter the Payday activation wrapper. Shared-save guards identify the interaction from its decision. Pending cancellation and completed undo use the existing host undo path. The shared Live Referee Presence screen handles the owner choice.

## Gym-end recipient protection

Inventory Purge and Trade Deadline share gym-end-presence.js. Before End Shopping, it simulates saved Presence decisions in Modifier settlement order and requests missing owner choices against each remaining counter budget. Live counters and resources change only during boundary settlement. Choice validation uses that same projected budget, preserving primary and Double Major source identity. Counter patches coalesce their first before and final after values; normal lifecycle merge, Class expiry and host boundary undo handle the complete operation. The preflight does not copy game history or rewrite runtime saves outside the normal server command.

## Opening Class Presence boundary

opening-class-presence.js projects the earned counter before Identity Crisis/Classless Gym and saves owner choices outside client-owned state. Class entry commits the planned award/spend together with temporary replacement. Exact Modifier-instance recipient exemptions are enforced by the shared Class suppression predicate. The existing Presence endpoint validates against the projected source, while ordinary effects continue using live counters. Activity Log correction can reopen a choice before Gym entry; it cannot reverse the phase cycle. Already-deferred acquisition bundles remain a separate continuation integration.

## Resuming protected opening acquisitions

Opening protection may commit its planned counters/exemptions early only when an already-deferred acquisition needs to resume before Gym entry. A server-only commitment key prevents replay spending. The existing Classless resumption helper accepts an opening recipient subset and opens the original acquisition sessions. The protection decision owns the state inverse until later acquisition/gameplay changes block correction. This uses existing source identities rather than reacquiring the Class.

### Universal Defensive Resolution for exact threats (Track D handoff)

Native Actions exclude Guardian Angel from response choices. Swap Meet sets `responsesAllowed: false` on the defense options. A saved Guardian choice for a native Action accepts only an authorized empty selection to resume. Keep Insurance Policy and Untouchable in resolution even when responses are disabled.

[Working Revenge caller](referee-revenge.js) · [Resolver](universal-defense.js) · [Mass Liberation payment-to-release contract test](scripts/test-universal-defense.js)

On an isolated source transaction, call `resolve(state, {effect, threats, insuranceEligible, offerRosterPresence, choices, options})`. For CD14 use the state and remaining rows returned by `applyPayments`. A row is `{trainerId, pokemonId}`. Trainer-only Guardian threats use `{trainerId}`. The effect identifies `effectType`, `sourcePlayerId` and `sourceEffectId`. Pass the source timestamp in `options.now`. Set both eligibility flags for Mass Liberation. Pass only legal, unpaid targets after responses. Keep payment and consequences under the source inverse.

A pending result is `{kind, pending}`. For Insurance and Guardian, pending contains `playerId, pokemonIds, count, optional`. Persist the source and the authorized owner's answer, then recompute from the same pre-defense transaction. An absent answer requests a decision. An empty array passes. Choices are indexed by resource then owner, e.g. `{insurance:{b:[]}, guardian:{c:['c1']}}`. Presence uses the existing exact offer and selection shape from class-presence-choice. Pending returns spend no protection. On completion the resolver mutates the working state's protection records and returns `remaining` in original target order, plus excluded roster IDs and consumed status/policy IDs. Pass only `remaining` to `releaseRemaining`. The source owns authenticated dispatch, private delivery, retries and undo. Purge bypasses all defense stages.


### Host-confirmed pre-battle party swaps

Legacy Substitute and Engineer’s Volt Switch share the next-match check, private declaration, host confirmation, reserve updates and Activity Log correction in `pre-battle-party-swap.js` and `pre-battle-swap-command.js`. Each ability owns its incoming pool, validation and private receipt collection. The server rebuilds one locked slot through Parting Shot’s set validator. Completed matchup history applies confirmed substitutions in order while preserving previously played lineups.

### Improved Screech on Victory Road

The server stores three private rerolls in its replay store and binds the original landing to the declaration receipt. The placement's ordinary Gate pool supplies distinct alternatives. Reward previews use the source's post-roll adapter, including exact Token wheel spaces. When the Guitarist selects two, the first updates the source roll and the second creates a started entitlement at the same stage. Both belong to the roll owner. The second entitlement carries no Shiny bonus. Each uses ordinary acceptance, claim and downstream reward rules. The Referee inverse checks the second roll and its decision window before removing it and restoring the first roll. [Track D](CLASS_TRACK_D.md)

### Contingency Protocol in a Referee response window

The authoritative root resolver scopes Scientist declarations to the current respondable effect. Shared roster defenses report their actual threatened instances during staged resolution. A pending choice discards staged writes. The controlling Scientist sees the Fusion and the server-validated release candidates through the normal private projection. The roster command records the release as its own reversible decision, or opens Rescue Shelter first. The resumed effect checks protection against its own identity. Direct Action resolution does not create a response window through this hook.
# Trainer coin progress

The [coin plan](TRAINER_COIN_PLAN.md) defines the collection. The [catalog](trainer-coin-catalog.js) owns famous-trainer coin IDs, asset paths and thresholds. Gym payments and Series settlements capture the class held at the time of the result. [Progress readers](trainer-coin-progress.js) derive totals from these finalized records. A Gym reversal removes that payment's contribution without writing a parallel coin ledger. Legacy settlements still support career totals when they lack evidence for class attribution.

Battle coin progress reads the frozen source battles on active Gym payments. Server-only evidence preserves class and species attribution across result edits and roster changes, with class captured at server-controlled matchup start or at first report for standard matchups. N's catch count reconciles committed acquisition decisions with active acquisition history, counting one ordinary Route catch or Legendary Hunt claim per decision.

Spending progress reads settled cash debits from audited money ledger sources and nets linked refunds. Road Toll and Token wheel loads use their saved Victory Road payment state so a reversal removes credit. Customization progress uses exact Pokémon IDs and class attribution captured on server decisions, Gym payouts, event and Modifier rewards, and Victory Road records. Delayed development is credited when its protected schedule resolves. The source's reversal, correction, or reopened choice determines whether the receipt counts. Later roster changes do not erase the accomplishment.

The authenticated coin progress endpoint combines verified results across saved rooms on demand. [Account attribution](trainer-coin-account.js) records server-side seat ownership periods and only counts events attributable to the requesting account. Test rooms are excluded. The response contains aggregate counters and does not include game records, seat ownership history, or Pokémon IDs.

[Saga settlement](saga-settlement.js) runs through the authenticated Series transition coordinator after the host closes final Shopping. It verifies the nine settled Series, ranks cumulative Saga Points with the shared competitive placement rules, and records any required Saga tiebreaks before sealing the result. Account progress counts placements for Leaf and first place for Red. Saga settlement uses points already recorded by gameplay.

Portrait selection is an account setting containing one catalog ID. The authenticated collection route returns the catalog and private counters only on demand. The equip route validates current progress before persisting an ID. State reads project only effective image paths for seated accounts. Derived progress for earned equipped coins is cached between saves and invalidated on changes to game records. The client resolves rendered portraits against the current seat owner. Legacy avatar strings are removed from shared responses and active game snapshots on ordinary saves.


## Alter Ego authoritative Game Corner commands (Dec 30)

`alter-ego-commands.js` owns entry, private shuffled deck/replay, reveal and claim. `game-corner-commands.js` serializes the visit and guards snapshots; server delivery omits unrevealed replay. The existing copied-Class and temporary Perk lifecycle settle overlays at the current Gym's End Shopping boundary; Identity Draft delegates to permanent Class promotion and Perk acquisition. Undo stores the visit and relevant reward inverse. Temporary Call Of The Goated is excluded pending linked-Pokémon lifecycle coverage.


### Alter Ego linked Pokémon lifecycle

Call Of The Goated overlays retain the unrevealed deck and pause the visit for a species selection. The normal Goated grant links the exact roster record to the beyond-slot assignment; expiration uses the normal loss resolver and includes all changed roster, ownership and draft fields in the Gym-end boundary inverse. Permanent Identity Draft remains independent.

The Alter Ego replay now retains the privately pre-dealt named outcomes. Resolved visits store an unordered summary of missed faces only, so reloading or undoing cannot reconstruct positions. The result summary belongs to the same visit and Perk undo snapshots. Legendary Hunt retains its existing separate persisted advance/roll commands; a browser-local animation holds a stable expedition scene across both responses and reveals server-owned rewards only after completion.

> **Authority: IMPLEMENTATION PLAN / REVIEW STATUS**
> [RULEBOOK.md](RULEBOOK.md) governs gameplay. This review records evidence and open decisions. It does not approve new behavior.

# Perk Track B

**December 28, 2026.** All 18 original Track B candidates are connected. The [live backlog](PERK_BACKLOG_AUDIT.md) lists remaining review candidates.

The [Perk acceptance audit](PERK_ACCEPTANCE_AUDIT.md) includes a connected Move Maniac case that equips Earthquake on two compatible Pokémon without TMs, then locks and reloads the party.

## Audit findings

- Checked the [catalog](team-access-context.js), [offer filter](perk-acquisition.js), [reviewed bindings](EFFECT_MATRIX_AUDIT.md), [Presence inventory](PRESENCE_SOURCE_AUDIT.md), source names and IDs, and focused test references. An offer flag describes pool eligibility only. In particular, unbound candidates can still appear in normal draws if other eligibility checks pass. The audit leaves the pools unchanged.
- [Chapter 8](https://app.notion.com/p/3e1ee8471dea8103893ee8eaeeef1f45) lists the retired entries. Of 15 catalog identities blocked from offers, two have tested legacy uses at Battle Frontier. The other 13 do not need fresh activations. Career Counselor has [active source work](perk-career-counselor.js). [Tax Collector](PERK_IMPLEMENTATION_PLAN.md) remains in progress.
- Move Maniac’s shared access grant is connected under B9. Beast In A Dream now has a [matrix binding](effect-matrix-bindings.js). [Lucky Break](PERK_IMPLEMENTATION_PLAN.md) remains in progress. [Magician](token-effect-contract.js) has a target policy but no confirmed Perk activation.
- Use the [Max Guard and Quick Guard split](RULEBOOK.md#max-guard-and-quick-guard) and current rulings for Forced Retirement, Counter Team and Gimmick Guy where older catalog descriptions differ.

## B1 and B2 — reveal choices

The [original Perks sheet](https://docs.google.com/spreadsheets/d/1QmDmkw2gLB9k-Q3BAsJsn0HjJCc_ML66HSZBAfeR0c8/edit#gid=1236909720&range=I14:I18) was last modified September 15. Chapter 8 carries forward unnamed spreadsheet concepts for review. Both IDs are listed in [catalog reconciliation](PERK_CATALOG_RECONCILIATION.md#additional-executable-definitions). Their Presence entries classify information access. Both now use the [connected disclosure commands](perk-team-reveals.js).

### B1 — Threat Assessment

Cell I14 describes choosing a Pokémon during Team Preview and revealing its set publicly. [Preview commitment](server-team-rules.js) determines which slots are visible. [Preview rules](team-preview-modifiers.js) distinguish public sheets from private reports. [Public team projection](private-team-snapshots.js) filters the saved team for each viewer. Scout Network and Weak Spot give private information and cannot supply this public reveal directly.

**Rulings approved December 27.** The [Threat Assessment ruling](RULEBOOK.md#threat-assessment) settles all six decisions and interactions. Implemented in connected Battle Phase.

**Acceptance checklist**

- [x] Verify owner-only selection or pass, one selection total per Gym, next-Gym renewal, retry, stale targets, a revealed Reserve and no eligible opponents.
- [x] Check Hidden Information, Partial Preview, Open Teamsheets and a complete Showboat disclosure.
- [x] Verify every approved field, both submitted sets and both held Item options for all players and spectators. Keep per-battle selections and unrelated drafts private.
- [x] Verify standard Payday handling, no defensive interception, durable disclosure through Rival Battles and reload, expiry at Gym End and no ordinary undo after disclosure.

### B2 — Minor Inconvenience

Cell I18 describes a once-per-Gym choice of a player who must reveal a Pokémon they will submit during Team Building. [Showboat](perk-showboat.js) already captures a voluntary set. [Draft projection](private-draft-snapshots.js) limits what other seats receive. Neither establishes the forced player's choice or a commitment to submit the revealed member.

**Rulings approved December 27.** The [Minor Inconvenience ruling](RULEBOOK.md#minor-inconvenience) settles timing, commitment, disclosure and interactions. Implemented in connected Battle Phase.

**Acceptance checklist**

- [x] Verify the owner's optional activation before their lock, one use per Gym, Payday and retry. Only the chosen opponent may answer. Block progression until they do. Preserve already locked teams.
- [x] Enforce the exact record and battle form at [Team Lock](server-team-rules.js). Permit slot and set edits, check repeated targeting and short rosters, and replace an illegal commitment without charging again.
- [x] Check species and form visibility across seats, spectators, reload and Gym End. Keep set details private. Verify Hidden Information, [Partial Preview](team-preview-modifiers.js), Open Preparation, Reserve and Late Registration.
- [x] Verify no defensive interception and no ordinary undo after disclosure.

**Acceptance evidence.** [Command tests](scripts/test-perk-team-reveals.js) cover the two Perks, including submitted alternate sets and Items, Reserve registration, private matchup choices, replaced and suppressed ownership, partial concealment, changed commitments, delayed locks and Late Registration. [Connected browser scenario](scripts/team-reveal-browser.js) uses two Trainer accounts and one spectator. The spectator receives identity only before Preview and can inspect the public set after reload. The answering Trainer’s control also fits a 390px viewport.

**Correction boundary.** The server records each selection, pass and disclosure against the current Gym with a non-undoable log entry. The public projection expires at Gym End. No ordinary inverse can retract a disclosure.

## Team submission and revisions

Reviewed December 27 against [Chapter 8](https://app.notion.com/p/3e1ee8471dea8103893ee8eaeeef1f45), its [local snapshot](docs/ACTION_PHASE_DEPENDENCIES_NOTION_SNAPSHOT.md) and the [original sheet](https://docs.google.com/spreadsheets/d/1QmDmkw2gLB9k-Q3BAsJsn0HjJCc_ML66HSZBAfeR0c8/edit#gid=1236909720). The owner approved B3–B6 on December 27. [Connected commands](scripts/test-perk-party-order.js) and a [Live Referee scenario](scripts/team-reveal-browser.js) cover B3–B4. [Party edit cases](scripts/test-perk-party-edits.js) and the same browser harness cover B5–B6.

### B3 Counter Team

> During Team Submission, all other players lock and reveal their normal Team Preview information first. You then submit and lock your Battle Party. Any effect explicitly resolving before Counter Team still does so.

Chapter 8 supersedes A37–A38 and the catalog. One consumable has two uses. Others lock and show their ordinary Preview information first. Explicitly earlier effects retain priority.

**[Approved ruling](RULEBOOK.md#counter-team).** Counter Team is a consumable with two uses. Declare before ordinary Team Lock. Resolve Sabotage once, then ordinary Team Preview and delayed Format selections. Counter Team owners see the normal results and submit privately, locking simultaneously before Free Agent swaps. Their parties miss Sabotage and do not reopen it. Effects explicitly preceding Counter Team retain priority. Partial Preview keeps concealed information hidden. Hidden Information prevents activation.

- [x] [Format selection ledger](format-team-commands.js) delays joint lock until after ordinary choices and before Free Agent. Tests cover both spends, replay, simultaneous owners, Partial Preview, Late Registration, one Preview receipt and snapshot protection. Sneak Peek remains a separate pending Perk. Its live interaction has no test yet.

### B4 Bench Boss

> Once Per Gym, After Team Preview, You May Swap One Pokémon On Your Team With One Pokémon On Your Bench.

E24 permits one optional team-to-bench swap per Gym after Preview. [Free Agent](format-team-commands.js) checks exactly one replacement and freezes unrelated slots. A designated Reserve already occupies a party slot.

**[Approved ruling](RULEBOOK.md#bench-boss).** Once per Gym after Team Preview and Format swaps, before the first Rival Battle, the owner may replace one submitted Pokémon with an eligible Pokémon on their Active Roster outside the submitted party. Preserve mandatory inclusions, Badge limits and all unaffected sets. Hidden Information allows the swap at the equivalent checkpoint.

- [x] Tests cover the Active Roster swap, unchanged remaining slots, Badge validation, Free Agent ordering, prior reveal grants, Hidden Information, Ancient Roar reconfirmation and scoped undo. The browser scenario confirms a replacement through the team builder after Counter Team.

### B5 Pit Stop

> Once Per Gym, You May Change One Pokémon’s Moveset.

E32 permits one Pokémon's moveset change per Gym. [Move repair](referee-move-repair.js) responds to an invalidated move. It grants no voluntary edit.

**[Approved ruling](RULEBOOK.md#pit-stop).** Once per Gym after Team Preview or between Rival Battles, before the next battle starts, the owner may change any number of Moves on one submitted Pokémon’s set. The revised moveset must be legal and lasts for the rest of the Gym. Ability, Item, Nature, EVs, IVs and every other field stay unchanged.

- [x] Pit Stop checks the next battle and validates the revised set with compatible loadouts. Tests cover a pre-draw change, an alternate set between matches, started-match rejection, unchanged prior results and retained Threat Assessment and Open Teamsheets disclosures.

### B6 Instant Fusion

> During Team Submission, choose an eligible owned Host and Donor and perform a canonical Fusion. The Donor is permanently consumed under normal Fusion rules. Reveal the Fusion during Team Preview. At the end of the Gym, the Host is released and is unrecoverable.

Chapter 8 clarifies I73. One use during Team Submission fuses two eligible owned Pokémon. The Donor is permanently consumed. Reveal the Fusion at Preview and irrecoverably release the Host at Gym End. [Fusion validation](temporary-action-fusion.js) checks distinct eligible participants and excludes a committed Donor. Keep location fees and visit rules separate.

**[Approved ruling](RULEBOOK.md#instant-fusion).** Instant Fusion is a single-use Silver consumable. During Team Submission, fuse an eligible owned Host and Donor under normal Fusion rules. Permanently consume the Donor and require the fused Host at Team Lock. Reveal both identities at the Team Preview checkpoint even under Hidden Information. The set stays private unless another effect reveals it. At Gym End release the exact Host even if it was swapped out. It cannot be recovered.

- [x] Instant Fusion checks eligibility and consumes the Donor and use together. Tests cover private roster delivery, inherited moves, rejected locks, Hidden Information, one-use enforcement, removal of the original Host after a swap and recovery denial for both records.

**Shared checks.** Both are optional self-directed choices. Cancel clears the local selection. Neither targets a Payday holder. Confirmation creates a non-undoable Perk log and retry receipt. The [browser test](scripts/team-reveal-browser.js) checks private preparation, Preview, Pit Stop and spectator reload, then seeds a completed matchup and saves Gym End through the backend. [REF-MOVE-REPAIR](scripts/test-provisional-declaration-server.js#L646) now distinguishes Ready from a server lock and passed independently.

## Team permissions and held Items

### B7 Competitive Battler

> All Your Pokemon May Hold Any Item.

**[Approved December 27](RULEBOOK.md#competitive-battler).** [Team Lock cases](scripts/test-perk-team-permissions.js) verify inventory-free equipment and duplicates, special permissions, forced Items, bans and Knock Off. [Connected team builder](scripts/test-action-locations-browser.js) confirms an ordinary Item and reloads the Party without adding inventory.

### B8 Gimmick Guy

> Consume 1 use to gain 1 temporary eligible Tera, Z-Move, or Mega permission for the current Gym.

**[Approved December 27](RULEBOOK.md#gimmick-guy).** [Chapter 8](docs/ACTION_PHASE_DEPENDENCIES_NOTION_SNAPSHOT.md) supersedes the catalog's Bag award. [Permission cases](scripts/test-perk-team-permissions.js) cover three uses, multiple assignments in one Gym, Specialist eligibility, suppression, private delivery, retry, pre-lock undo and expiry. [Browser cases](scripts/test-action-locations-browser.js) cover connected Team Lock and reload plus offline save and refund.

### B9 Move Maniac

> All Your Pokemon Have Complete Access To Their Entire Moveset.

**Connected existing passive.** [Perk assignment lookup](team-access-context.js) supplies full compatible movepool access to [move validation](team-access-rules.js). [Team Lock tests](scripts/test-perk-move-maniac.js) cover two occupied slots without owned TMs, serialized results and rejection of inactive, rival or incompatible access. No new permission or completion certification.

### B10 STABMons

> During The Next Battle Phase, The Pokemon In Your First Two Team Slots May Run Any Amount Of Illegal STAB Moves.

### B11 Bluntmons

> During The Next Battle Phase, All Other Players Cannot Bring STAB Moves On The Pokemon In Their First Two Team Slots.

**Approved December 27.** [STABMons](RULEBOOK.md#stabmons) and [Bluntmons](RULEBOOK.md#bluntmons) each have one use before the affected Battle Phase. [Format tests](scripts/test-bluntmons-move-legality.js) cover slot scope, dual types and prohibition over added access. [Perk cases](scripts/test-perk-move-formats.js) cover changed occupants, selected forms before Tera, four Moves, bans, protection, precedence, expiry, Payday and undo. The [connected browser test](scripts/test-action-locations-browser.js) activates both from the Trainer panel and reloads the open Bluntmons response.

## Party history and Battle results

B12–B13 use [Chapter 8](docs/ACTION_PHASE_DEPENDENCIES_NOTION_SNAPSHOT.md). B14–B18 use the [catalog](team-access-context.js) with the Battle typo corrected. The owner approved all seven rulings on December 27. B12–B18 are connected.

### B12 Fresh Blood

> Once per Gym, a Pokémon you are bringing to Battle Phase for the first time game-wide may use 1 temporary Move Injection-legal Move for that Gym. Announce the Pokémon and Move during Team Building.

**[Approved ruling](RULEBOOK.md#fresh-blood).** [Command tests](scripts/test-perk-party-history.js) cover prior registration across owners and Series, Reserve history, public disclosure under concealment, the lock commitment, retry, undo and expiry. The [slot editor test](scripts/test-action-locations-browser.js) verifies announcement and reload.

### B13 Old Reliable

> If you bring the same Pokémon to Battle Phase for 3 consecutive Gyms, it receives one Immunity-style protection for the next Gym. The protection is consumed the first time it successfully negates an eligible effect.

**[Approved ruling](RULEBOOK.md#old-reliable).** [Streak checks](scripts/test-perk-party-history.js) cover simultaneous qualifying records, rolling streaks, resets and evolution. [Referee tests](scripts/test-referee-species-resolution.js) check exact protection against Restrict and Toxic Orb, continued application to another copy, retry and undo. Unused protection expires at Gym End.

### B14 Cursed Blessing

> Once Per Gym, If A Pokemon You Own Is Hit By A Curse And You Still Win A Battle Gain 2000.

**[Approved ruling](RULEBOOK.md#cursed-blessing).** [Party history cases](scripts/test-perk-party-history.js) check source, ownership, application time and subsequent wins. [Payout tests](scripts/test-gym-payment.js) cover stacking limits and reversal. The [browser scenario](scripts/test-token-browser.js) verifies both Perks after reload.

### B15 Grudge Match

> Choose One Player At The Start Of The Battle Phase. If They Beat You, Gain 1000. If You Beat Them, They Lose 1500.

**[Approved ruling](RULEBOOK.md#grudge-match).** [Matchup tests](scripts/test-perk-rival-matchups.js) verify public designation, direct results, draws and unplayed battles. [Gym payout](scripts/test-gym-payment.js) verifies the bank award, protected or declined loss, retries and correction.

### B16 Final Gambit

> Once Per Gym, Before One Of Your Battles Begins, Choose One Pokemon You Brought And One Pokemon Your Opponent Brought. Neither Pokemon Can Be Used In That Battle.

**[Approved ruling](RULEBOOK.md#final-gambit).** [Matchup tests](scripts/test-perk-rival-matchups.js) verify visible and blind picks, minimum lineups, paired cancellation, Payday, correction and brought credit. [Connected controls](scripts/team-reveal-browser.js) cover both Perks and reloading the reduced battle lineups.

### B17 Spotlight Battle

> You May Challenge Players To Spotlight Battles At The Start Of The Battle Phase (TEAMBUILDING). Other Players Can Accept Or Deny Challenges. Only 1 Spotlight Battle May Happen Per Gym. The Player That Wins This Battle Steals A Pokemon From The Other Player.

**[Approved ruling](RULEBOOK.md#spotlight-battle).** [Battle tests](scripts/test-perk-battle-finish.js) cover competing acceptances, declines, both winners, draws, full roster eligibility, Presence, Payday and reversal. [Connected controls](scripts/team-reveal-browser.js) cover the invitation and reply.

### B18 Anti-Carry

> When The Battle Phase Ends, If The Pokemon With The Most Kills This Gym Besides Your Own Has Buffs, You May Clear Smog That Pokemon.

**[Approved ruling](RULEBOOK.md#anti-carry).** [Battle tests](scripts/test-perk-battle-finish.js) cover exact KO totals, owner exclusion, zero KOs, ties, pass, no promotion, Substitute, Presence and reversal. [Payout tests](scripts/test-gym-payment.js) cover the before and after payment choices.

**Existing evidence.** [Party history](completed-battle-targets.js) captures exact identities. [Curse evidence](revenge-evidence.js), [replay attribution](battle-replay.js), [Team Rocket](scripts/test-perk-team-rocket.js) and [Clear Smog](scripts/test-referee-clear-smog.js) supply related checks. Both declarations use Live Referee without consuming Tokens.

**Review result.** The [HTTP completion fixture](scripts/test-completed-battle-targets.js#L179) passed in the B15–B16 regression run, including persistence through the transition to results.

## Protection and redirection

This follow-up group is separate from the 18 Track B candidates. [Chapter 8](https://app.notion.com/p/3e1ee8471dea8103893ee8eaeeef1f45) governs the Overextension reward. The [Derek Magician ruling](RULEBOOK.md#derek-magician) supersedes Chapter 8 for that Perk. [Token rules](SAGA_TOKEN_RULES.md) supply the approved Magician text. Other wording comes from the [catalog](team-access-context.js). None of these nine has a confirmed Perk execution path and effect-specific test.

### Herbalist

> You Are Immune To Curses.

**[Approved December 27](RULEBOOK.md#herbalist).** Automatically exclude the owner and their owned Active Roster Pokémon from all preventable Curses, including self-applied Curses and matching-species applications. Other copies remain affected. Do not spend Substitute. Purge remains absolute. Global Move Deleter legality is unchanged.

### Max Guard

> Safeguard is always active while you own this Perk.

[Owner ruling](RULEBOOK.md#max-guard-and-quick-guard). Max Guard is Crystal. The once-per-Gym Immunity response now belongs to Quick Guard, a separate Crystal Perk in [Track C](PERK_TRACK_C.md#quick-guard).

### Emergency Exit

> Once Per Gym, When A Pokemon On Your Team Is Hit With A Negative Effect, You May Move That Effect To Another Pokemon On Your Team.

**[Approved December 27](RULEBOOK.md#emergency-exit).** Use the owned Active Roster. After an effect lands, transfer one ongoing negative effect to another eligible member. Preserve its source and remaining duration. Shift the application first. Recipient protection can then stop the original effect without returning it to the donor. Exclude instant losses, global rules and Purge.

### Dark Magician

> Once Per Gym Make Yourself The Target Of An Effect.

**[Approved December 27](RULEBOOK.md#dark-magician).** Use Follow Me targeting only. Before resolution replace one chosen target with yourself or an eligible owned Pokémon. Keep the source, other targets and costs. Reopen priority for the new target. Exclude global effects and grant no ongoing Token copies.

### Derek Magician

> Once per Gym, you may use Teleport without owning a Teleport Token to delay an eligible Token effect that targets only other Trainers or their Pokémon.

**[Approved December 27](RULEBOOK.md#derek-magician).** Verify the same target decision regardless of declarer. Reject self, owned Pokémon, mixed targets that include either and targetless effects. Check separately delayable portions under ordinary Teleport timing and revalidation.

### Magician

> Once Per Gym, Respond To A Targeted Effect And Change One Chosen Target To Another Legal Corresponding Target. Global All-Player Effects Are Excluded.

**Source settled.** Follow the original target type, restrictions, count, costs and source. Change one selection only and reopen priority. Follow current Haze species and Foresight exact-record eligibility despite older contract notes.

### Downgrade

> Once Per Gym When A Pokemon On Your Team Is Hit With A Negative Effect, You May Exchange It For A Fully Evolved Pokemon From One Tier Lower Than Its Current Tier.

**[Approved December 27](RULEBOOK.md#downgrade).** After a negative effect lands on an owned Active Roster member still present, permanently exchange it for a new random legal fully evolved Pokémon exactly one Battle Tier lower. Carry over no development or attached effects. Recheck independent restrictions. Require a legal replacement and a legal party after any required revision. No use at the lowest tier or with an empty pool.

### Iron Barbs

> When A Player Uses An Effect That Effects You, You May Make Them Lose 1000.

**[Approved December 27](RULEBOOK.md#iron-barbs).** After another Trainer’s effect actually affects the owner or an owned Pokémon, allow one optional $1,000 loss to the bank per activation, including beneficial and global effects. No Gym cap. Apply ordinary loss protections. Prevent retaliation loops by excluding Iron Barbs itself.

### Overextension

> Once Per Gym If Players Target You Or A Pokemon You Own Three Times, Gain An Immunity Token.

**[Approved December 27](RULEBOOK.md#overextension).** Count distinct confirmed opposing declarations directly targeting the owner or an owned Pokémon, including beneficial or subsequently blocked effects. Count each declaration once, even for multiple selections. Exclude global spillover, retries and redirects as additional hits. Award one ordinary Immunity Token after the third declaration finishes. Reset the count every Gym.

**Evidence and limits.** The [redirect policy](token-effect-contract.js) records Magician eligibility. The [Haze ruling](RULEBOOK.md#haze-scope--2026-11-16) and [Foresight catalog](token-notion-catalog.js) describe the original choices. Preserve their distinct visibility and targeting rules. [Current Transfer](scripts/test-current-transfer-curse.js) and [Hot Potato](scripts/test-class-hot-potato.js) exercise related mechanics. Victory Road's [Downgrade](victory-road-downgrade.js) is a different source.

All 90 related Node cases passed across Teleport, Smokescreen, Current Transfer, protection policy, Presence, Insurance Fraud, Hot Potato, Haze and Foresight. Each Perk still needs its own authority, response, cost, privacy, retry, reload, expiry and correction checks before certification.

## Token declarations and restrictions

The [Chapter 8 wording](docs/ACTION_PHASE_DEPENDENCIES_NOTION_SNAPSHOT.md) governs Roid Rage, Substitute Doll, The Move Deleter, Voodoo and Toxic Haze. [Token rules](SAGA_TOKEN_RULES.md#sneak-peek) confirm Sneak Peek. Other text comes from the [catalog](team-access-context.js). The Greater Reset is distinct from The Great Reset, the predecessor of [Smog Stockpile](PERK_IMPLEMENTATION_PLAN.md), and from the Victory Road reward. No Perk-specific implementation was confirmed for these ten.

**Approved cooldown for Roid Rage and Substitute Doll.** Track independent rolling cooldowns. A use in Gym 2 skips Gym 3 and refreshes in Gym 4. Count across Series boundaries. Unused opportunities do not accumulate.

### Reroll

> Every Gym You May Use Three Reroll Tokens Without Owning A Reroll Token.

**Source settled.** Use the canonical Reroll rules and source-specific exclusions. Three free uses per Gym confer no inventory copies. Verify ordinary rerolls separately from Perk Broker and other source-specific rerolls.

### Roid Rage

> Once every 2 Gyms, choose 1 Pokémon you own and give it the canonical Rage Candy Bar effect without owning or spending a Rage Candy Bar.

**[Approved December 27](RULEBOOK.md#roid-rage).** Use ordinary Control timing. Canonical Rage Candy Bar extends duration on reuse without stacking benefits.

### Substitute Doll

> Once every 2 Gyms, choose 1 Pokémon you own. The first eligible negative effect that would successfully target that Pokémon during the current Gym is negated.

**[Approved December 27](RULEBOOK.md#substitute-doll).** Allow a regular Substitute to coexist. Use the expiring Doll before a persistent Substitute, after other immunities. If already prevented, spend neither. Expire unused protection at Gym End.

### The Move Deleter

> Once per Gym, use a Move Deleter Curse during Team Building without owning it.

**Source settled.** Apply the canonical global restriction on one Move through Gym End and allow affected legal set repairs. The Perk itself specifies Team Building.

### Voodoo

> You may use 1 Curse without owning or purchasing it. Each specific Curse may be chosen only once per Series. Purge cannot be chosen.

**[Approved December 27](RULEBOOK.md#voodoo).** Grant one free declaration per Gym. Mark the specific Curse used for the Series on valid confirmation, even if countered. Require ordinary Curse timing unless Sneak Peek grants permission.

### Sneak Peek

> You May Use Curses During Team Preview.

**[Approved December 27](RULEBOOK.md#sneak-peek).** Allow repeated legal Curse declarations during actual Preview before Counter Team locks. Require inventory or another valid grant. Preserve responses, targeting and explicit phase-only exclusions, including Purge. No window when Preview is skipped.

### Toxic Haze

> During Team Preview, choose up to 6 eligible Pokémon and resolve the canonical Haze effect on them.

**[Approved December 27](RULEBOOK.md#toxic-haze).** Choose one to six visible eligible Pokémon of distinct species. Apply ordinary Haze for two Gyms to every matching copy, including the owner’s, with protections per copy. No activation when Preview is skipped.

### Token Freeze

> Once Per Gym, Choose One Token In Another Player's Inventory. That Token Cannot Be Used This Gym.

**[Approved December 27](RULEBOOK.md#token-freeze).** Freeze one exact inventory copy for the rest of this Gym, including response uses. Follow the copy through transfers. Other copies and free uses remain available. Do not cancel an already confirmed declaration.

### Terminator

> Destroy Any Item

**[Approved December 27](RULEBOOK.md#terminator).** Spend one of three uses to destroy one exact owned or rival inventory Item, including a TM or equipped Item. Exclude Tokens, money and virtual permissions. Respect destruction protections, including Safeguard and Master Ball Item protection. Repair affected sets only when necessary.

### The Greater Reset

> Use A Global Clear Smog Effect On Every Player Except Yourself.

**[Approved December 27](RULEBOOK.md#the-greater-reset).** One global declaration applies canonical Clear Smog to every eligible opposing Active Roster Pokémon. Preserve the owner’s roster and all effects outside Clear Smog scope. Resolve applicable responses and protections without granting separate activations per target.

**Evidence.** 101 related Node tests passed across Substitute, Move Deleter, Victory Road Smog, Fully Paralyzed resources, Knock Off, Reroll exclusions, Infestation rerolls, Smog Stockpile and Rage Candy Bar. The earlier HTTP repair test gap under B5 remains open. Verify each source’s timing, confirmation, inventory, protection, retry, expiry, reload and correction independently before binding.

## Roster, Class and acquisition

[Chapter 8](https://app.notion.com/p/3e1ee8471dea8103893ee8eaeeef1f45) supplies Forced Retirement and Promotion. The [catalog](team-access-context.js) supplies the other six descriptions. No Perk-specific execution and test pair was confirmed for these eight.

### Birthright

> Use The Inheritance Effect. Must Be Declared Before Battle Phase Begins.

**Source reviewed.** One use before Battle Phase. Release an eligible owned donor normally. A different owned recipient replaces its Move and Ability access with the donor’s under [Inheritance](https://app.notion.com/p/3cfee8471dea814abd25e725e82f7f75). Preserve unrelated identity. Haze suppresses the buff and Clear Smog removes it. No Estate Office visit or fee.

### Call Of The Goated

> Add Any Pokemon To Your Active Roster. If Another Player Uses A Negative Effect On That Pokemon, Remove That Pokemon From Your Roster And Remove This Perk. If This Perk Is Removed The Pokemon Is Also Removed.

**[Approved December 27](RULEBOOK.md#call-of-the-goated).** Choose one obtainable Pokémon on acquisition. Normal fielding rules apply. Link it to the Perk and prohibit voluntary transfer, release, Legacy storage and use as a donor. A successful opposing negative effect on that exact record, including species-wide application, removes both. Prevented effects do not trigger removal. Resolve protections on the incoming effect only. Loss of the Perk removes the linked Pokémon without recovery.

### Champion’s Tribute

> After You Win A Gym, Release Another Player's Pokemon Brought To That Gym, Then Teach A Pokemon On Your Team Any Move Learned By That Pokemon.

**[Approved December 27](RULEBOOK.md#champions-tribute).** After a confirmed Gym win, choose a rival’s eligible brought Pokémon still on that rival’s Active Roster. Apply ordinary release protections. Only a successful release grants one permanent Move to an owned Active Roster Pokémon. Use the donor’s full permanent learnset, including permanent additions, excluding temporary access. Apply normal Move Injection restrictions. Require a legal teaching choice before release.

### Forced Retirement

> Once per Gym during the Action Phase, pay $2,000 and choose 3 exact Pokémon on one rival's Active Roster. That rival chooses 1 of them. The chosen Pokémon cannot be brought to Battle Phase this Gym.

**Source reviewed.** Use the standard legal-target shortfall rule. The rival owns the choice. Preserve ownership and Legacy resources. Check payment, responses, exact-record exclusion at lock and Gym End expiry. The old PC wording is superseded.

### Imposter

> At The Start Of Each Gym, You May Reroll Your Trainer Class.

**Source reviewed.** Offer once during the [optional Gym Start step](TIMING_AND_PHASES.md). Apply ordinary self-Class reroll eligibility, Class locks, confirmation and permanent acquisition rules. No Class Change Token required.

### Master Class

> Choose One Trainer Class Ability That Can Be Copied. This Perk Becomes That Ability.

**[Approved December 27](RULEBOOK.md#master-class).** Choose once on acquisition from the full [copy-eligible registry](class-copy-registry.js), including unoccupied Classes. Retain the ability while the Perk is held. Keep the primary Class and grant no Class acquisition awards. Use native timing, costs, restrictions and shared limits.

### Promotion

> Choose any eligible Trainer Class and permanently change to that Class.

**Source reviewed.** One use. Apply canonical [Promotion eligibility](victory-road-promotion.js), Class locks, occupied-Class exclusions and permanent Class acquisition procedures. The Victory Road reward and Gym Event have separate activation paths.

### Shadow Realm

> After You Win A Gym, You May Ban One Pokemon And Unban One Pokemon.

**[Approved December 27](RULEBOOK.md#shadow-realm).** After a confirmed Gym win, allow one optional Ban and one optional Unban on different species, in that order. Allow either alone. Use canonical responses, league-wide Ban scope and six-Gym re-Ban protection after Unban. Spend no Tokens and leave Restrict unchanged.

**Evidence.** 54 related cases passed for Promotion, Format and Estate Inheritance, Class Change, copied customization, Youngster, Market Unban and temporary Class access. Only the Estate cases among these two Inheritance paths exercise donor release and permanent access replacement. Check each Perk’s own activation, choice authority, protection, payment, persistence, retry and correction separately.

## Opening, economy and random results

The [catalog](team-access-context.js) supplies the first three descriptions. [Chapter 8](docs/ACTION_PHASE_DEPENDENCIES_NOTION_SNAPSHOT.md) clarifies Champion’s Path. These four have no confirmed Perk-specific activation and test pair. The owner approved all four rulings on December 27. This completes the current rules review. The [live backlog](PERK_BACKLOG_AUDIT.md) still tracks implementation and Presence checks separately.

### Dark Sage

> At The Start Of A Gym, Flip A Coin For Each Other Player And Call The Result. If You Call A Flip Correctly, Destroy An Item From That Player. The Item Tier Level You May Destroy Is Equal To The Number Of Correct Coin Flips Called. For Each Missed Call, Lose 1000. This May Cause Debt.

**[Approved December 27](RULEBOOK.md#dark-sage).** Require one call per opponent at Gym Start. Commit all calls before revealing independent flips. Lose $1,000 per miss even into debt. Count all correct calls before checking protections. For each correct call choose one Item or TM of exactly that level from that opponent. Respect destruction protections. Skip that opponent if no eligible copy exists. No lower-tier fallback.

**Connected Gym Start, December 28.** [Dark Sage](perk-dark-sage.js) locks every call before a possible Dirty Trick response. [Lucky Break](RULEBOOK.md#dark-sage) compares one face before scoring. [Command tests](scripts/test-perk-dark-sage.js) cover opposing protections, payouts and ordered correction. [Live Referee](scripts/test-action-locations-browser.js) covers reload while comparing. Offline Gym Start remains separate.

### Black Market

> Once Per Gym Make A Purchase With A 50% Discount

**[Approved December 27](RULEBOOK.md#black-market).** Follow Shop Regular’s single-unit selection in ordinary Shopping, Department Store and Market Watcher purchases. Save 50% of that unit’s listed price. Apply the [largest discount](RULEBOOK.md#purchase-discounts) without stacking. Spend the use only when Black Market is applied at successful settlement. Exclude service fees and private trades.

### Heist

> Steal 500 From Each Player After Each Battle Phase.

**[Approved December 27](RULEBOOK.md#heist).** Automatically resolve one money Steal after Battle Payout. Transfer up to $500 from each rival’s available positive cash without creating debt. Apply protections independently. Credit only actual transfers to the owner and reverse them with payout correction.

### Champion’s Path

> When you roll Victory Road, generate 2 complete legal Victory Road results using your normal placement odds and choose 1 to resolve.

**[Approved December 27](RULEBOOK.md#champions-path).** Generate both Gate and reward landings independently from unchanged eligible pools for each normal Victory Road roll. Allow duplicates. Show both complete alternatives privately. Road Scholar supplies its pair on any matching branch. Choose one complete branch before collection, without mixing results. Only the accepted branch spends wheel resources, grants rewards or opens follow-up decisions. Bonus reward spins do not recursively create more pairs.

**Evidence.** 76 related Node cases passed for [Shopping](scripts/test-shop-commands.js), Safeguard, Steal, Incinerate, [New World Order](scripts/test-victory-road-new-world-order.js), Double Spin and [Road Scholar](scripts/test-perk-road-scholar.js). Verify exact targeting, protected shortfalls, settlement and correction, saved random results, private choices, retry and reload per Perk before binding.

## Review procedure

1. Recheck the [Perk plan](PERK_IMPLEMENTATION_PLAN.md) and current source ownership before taking a pair. Keep active work separate. Review current rulings and record unresolved choices before implementation.
2. For existing behavior, trace the actual owner command, eligibility, spend, saved result, visibility, response or protection boundary, expiry and correction. Add a binding only when that path and effect-specific evidence exist.
3. For missing behavior, retain a review entry until implementation is authorized. Apply the [per-Perk acceptance checklist](PERK_IMPLEMENTATION_PLAN.md#acceptance-checklist-per-perk) before certification.
4. Run `node scripts/audit-perk-backlog.js --check` after catalog or binding changes. Review new IDs in the [audit script](scripts/audit-perk-backlog.js) and use `--write` to refresh the report. Completed bindings automatically leave the queue.

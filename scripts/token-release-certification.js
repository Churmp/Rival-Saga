'use strict';
// Certification metadata only. Never import this file into gameplay dispatch.
const browser = 'scripts/test-token-browser.js';
const routes = 'scripts/test-v2-route-runtime-sequences.js';
const aggregate = 'artifacts/b74-token-coverage-closure-final.log';
// canonical ID, owning checkpoint, production evidence marker, optional source/log.
const rows = [
 ['class-change','B7.2','Class Change production declaration wheel reload and undo',routes,'artifacts/b72-class-browser.log'],
 ['snatch','B1','[REF-SNATCH-BROWSER]'],
 ['surging-strikes','B3.4','[REF-B3-SURGING]'],
 ['wicked-blow','B3.3','[REF-B3-WICKED]'],
 ['embargo','B2.1','[REF-B2-TRAINER] embargo',browser,'artifacts/b75-restored-trainer-browser-final.log'],
 ['cold-wave','B2.4','[REF-B2-TRAINER] cold-wave',browser,'artifacts/b75-restored-trainer-browser-final.log'],
 ['restrict-token','B1','[BROWSER-019]'],
 ['arena-trap','B5.2','[REF-B5-ARENA]'],
 ['clear-smog','B3.1','[REF-B3-CLEAR-SMOG]'],
 ['incinerate','B1','[REF-BROWSER-006]'],
 ['steal-token','B3.2','[REF-B3-STEAL]'],
 ['rebrand','B2.4','[REF-B2-TRAINER] rebrand',browser,'artifacts/b75-restored-trainer-browser-final.log'],
 ['extra-ban-token','B1','[REF-BROWSER-008] extra-ban-token'],
 ['unban-token','B1','[BROWSER-021]'],
 ['taunt','B2.3','[REF-B2-TAUNT]'],
 ['infestation','B6.6','Infestation full declaration response Route money theft and ordered undo production flow',routes,'artifacts/b68-debt-browser.log'],
 ['immunity','B1','[BROWSER-008-COUNTER]'],
 ['counterspell','B1','[BROWSER-008-COUNTER]'],
 ['safeguard','B1','[BROWSER-024]'],
 ['substitute','B1','[REF-BROWSER-004]'],
 ['parting-shot','B5.4','[REF-B5-PARTING]'],
 ['teleport','B1','[BROWSER-011]'],
 ['smokescreen','B1.1','[REF-SMOKESCREEN]'],
 ['revenge','B5.5','[REF-B5-REVENGE]'],
 ['brick-break','B1','[BROWSER-008]'],
 ['payday','B2.2','[REF-B2-TRAINER] payday',browser,'artifacts/b75-restored-trainer-browser-final.log'],
 ['toxic-orb','B4.1','[REF-B4-TOXIC]'],
 ['haze','B4.5','[REF-B4-HAZE]'],
 ['foresight','B5.3','[REF-B5-FORESIGHT]'],
 ['silencing','B4.4','[REF-B4-SILENCING]'],
 ['iron-ball','B4.2','[REF-B4-IRON]'],
 ['knock-off','B4.6','[REF-B4-KNOCK]'],
 ['flame-orb','B4.2','[REF-B4-FLAME]'],
 ['imprison','B4.3','[REF-B4-IMPRISON]'],
 ['devolve-token','B4.7','[REF-B4-DEVOLVE]'],
 ['purge','B5.6','[REF-B5-PURGE]'],
 ['move-deleter','B1','[REF-BROWSER-009]'],
 ['extra-encounter-token','B6.1','[BROWSER-010]'],
 ['reroll-token','B6.2','Route Reroll multi-seat Immunity with Counterspell',routes,'artifacts/b62-counter-browser.log'],
 ['repel-token','B6.3','Route acquisition server undo preserves revealed result through reacquisition',routes,'artifacts/b63-browser-final.log'],
 ['quick-ball-token','B6.5','Quick Ball and Honey resolve through the server',routes,'artifacts/b65-browser-final.log'],
 ['honey-token','B6.5','[BROWSER-029]'],
 ['beast-ball-token','B6.4','Beast and Dream Balls commit before random encounters',routes,'artifacts/b64-browser-final.log'],
 ['dream-ball-token','B6.4','Beast and Dream Balls commit before random encounters',routes,'artifacts/b64-browser-final.log'],
 ['master-ball-token','B6.3','Route acquisition server undo preserves revealed result through reacquisition',routes,'artifacts/b63-browser-final.log'],
 ['rare-candy','B1','[REF-SNATCH-BROWSER] Snatch rare-candy'],
 ['common-candy','B1','[REF-COMMON-BROWSER]'],
 ['inverse-candy','B4.8','[REF-B4-INVERSE]'],
 ['rage-candy-bar','B1','[BROWSER-023]'],
 ['ditto-token','B6.7','[BROWSER-015]']
];
const sourceOwned = new Set(['extra-encounter-token','reroll-token','repel-token','quick-ball-token','honey-token','beast-ball-token','dream-ball-token','master-ball-token']);
const responses = new Set(['snatch','immunity','counterspell','teleport','smokescreen','brick-break']);
const boundaries = {
 'class-change':'Self-Class replacement and saved wheel confirmation; general Class on-obtain rewards use the explicit shared placeholders.',
 rebrand:'Forced other-Trainer Class replacement; general Class acquisition remains a separate milestone, not Rebrand logic.',
 snatch:'Current new-buff producers: Substitute, Rare Candy and Rage Candy Bar; newest successful Snatch wins before one application. Future producers must integrate this adapter.',
 'cold-wave':'Suppression attaches to the selected Class instance and ends when that Class is replaced; future Class/Perk executors must honor suppression.',
 payday:'One charge per activation per opposing active Payday; automatic awards exempt. Existing consumer gates retained; future activations must integrate costs.',
 taunt:'Only legal Control roots, after Taunt resolves. Future Control sources must join legal-use/owner-choice handling; unsupported is not a gameplay eligibility ruling.',
 'reroll-token':'Current Route and Class Change/Rebrand sources; repeated uses and normal responses. Future random sources need explicit provenance/timing adapters.',
 'repel-token':'Only the user’s encounters this Action Phase; source-owned suppression and replay.',
 'beast-ball-token':'Optional $1,000 failed-customization recovery at final encounter acceptance; never re-roll to evade recorded costs.',
 'dream-ball-token':'Optional $1,000 failed-customization recovery at final encounter acceptance; no development copied by Honey.',
 teleport:'Matching next-Gym phase, including Series carryover. Cross-Gym whole-use refunds remain dependency-guarded; current returned resolution has its own undo.',
 'foresight':'Five exact targets; brought sets delivered privately, Substitute blocks that target. Parting Shot reveals incoming marked members and retains earlier reveals.',
 'parting-shot':'Team Preview swap reuses only outgoing Badge allocation; bypasses Substitute; private preparation and reconfirmation remain required.',
 revenge:'Current-Gym qualifying Curse; exact offender-owned completed-team targets. Instant Curses qualify; removed ongoing Curses do not.',
 purge:'Global Sabotage declaration without responses; immutable brought releases after payout include rentals and bypass protection.',
 infestation:'Stacking personal hazards; immediate loss without Reroll; full $3,000 theft permits debt, empty resource categories fail.',
 'knock-off':'Blind Item/TM guess; exact Pokémon/resource, misses spend Token; private set data never offered as choices.',
 'wicked-blow':'Latest completed Battle targets, current ownership; current evolved species tier. Unlocked unevolved branch choice belongs to owner; replacement has no forced evolution lock.',
 'surging-strikes':'Two distinct historical exact targets resolve independently; each owner chooses an unresolved original branch. No obtainable battle forms.'
};
const entries = rows.map(([id,batch,marker,testFile=browser,log=aggregate])=>({id,batch,marker,testFile,log,
 sourceMarker:id==='infestation'?"test('Infestation full declaration response Route '":id==='reroll-token'?"test('Route Reroll multi-seat Immunity '":'',
 status:'acceptedCurrentSources',
 route:sourceOwned.has(id)?'Source-owned Route / post-roll commands':id==='ditto-token'?'Inventory transformation command':responses.has(id)?'Authoritative Referee response command':'Authoritative Referee root / owner choices',
 boundary:boundaries[id]||'Accepted current-source behavior and effect-specific lifecycle/response/undo evidence in the owning checkpoint; future producers integrate shared contracts.'}));
module.exports={revision:'2026-11-20-b75',entries};


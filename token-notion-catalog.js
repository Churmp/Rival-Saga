'use strict';
// Reconciliation data, not executable effect dispatch. Null price means not
// locked by the detailed source; never substitute an obsolete shop price.
const sources = {
  control: '3ceee8471dea8139a715e3f06236d345', protection: '3ceee8471dea817d87fde556c4be4729',
  curses: '3ceee8471dea811ba983dc051d5a4279', encounter: '3ceee8471dea81fd8097fb3219123a95',
  candy: '3ceee8471dea819ea81aed563a19c9c8', rules: '3ceee8471dea81d08c8ed39fcef4318a',
  userRuling: 'RULEBOOK.md#class-change-retained--2026-11-19'
};
const rows = [
  ['class-change','Class Change','userRuling',null,'class-change','Steven 2026-11-19: retain Class Change as a legal Token and part of the canonical catalog. Keep its existing self-Class-wheel behavior and availability; omission from the reviewed Notion list was not retirement.'],
  ['snatch','Snatch','control',5000,'follow-me','Response to a pending new beneficial Pokemon buff for another player; conditional Counter-Response only to Snatch. Newest successful Snatch determines the final recipient; apply once after the chain. Never steal resolved buffs or create ongoing copies.'],
  ['surging-strikes','Surging Strikes','control',12000,'surging-strikes','Two Battle Phase Pokémon, possibly different owners; reroll each one tier below its current species with its rolled path locked this Series; preserve eligible permanent development.'],
  ['wicked-blow','Wicked Blow','control',11000,'wicked-blow','One exact Active Pokémon from the latest completed Battle Phase, any current owner; reroll two tiers below its current species tier with its rolled path locked this Series; preserve eligible permanent development.'],
  ['embargo','Embargo','control',null,'embargo','Root; current Gym. Steven 2026-11-01: block ALL Token use and voluntary player transactions, not system payments or forced transfers. Supersedes older negative-Token wording.'],
  ['cold-wave','Cold Wave','control',8000,'cold-wave','One player: suppress either Class abilities or Perks until Gym End; preserve ownership and resolved gains.'],
  ['restrict-token','Restrict','control',5000,'restrict-token','One species globally Restricted for two Gyms; Unban does not remove it.'],
  ['arena-trap','Arena Trap','control',6500,'arena-trap','Before Team Lock: force one legal rival Active instance into battle, lock it and grant Curse immunity; conditional temporary Move/Ability compensation; one normal Trap per player/Gym.'],
  ['clear-smog','Clear Smog','control',8500,'clear-smog','One Pokémon: permanently remove eligible development, including Levels, Badge reductions, injected access and removable Fusion/Inheritance buffs.'],
  ['incinerate','Incinerate','control',17000,'incinerate','Destroy one eligible TM or Item independently selected from each rival; exclude Master Ball Items.'],
  ['steal-token','Steal','control',18000,'steal-token','Permanently transfer one exact rival Active Pokémon, preserving identity and development.'],
  ['rebrand','Rebrand','control',11000,'rebrand','Freeze play; user controls another player’s Class reroll and legal rerolls; exclude current/globally owned Classes; resolve on-obtain effects before resuming.'],
  ['extra-ban-token','Extra Ban','control',13500,'extra-ban-token','Ban one eligible species league-wide until legally removed.'],
  ['unban-token','Unban','control',13500,'unban-token','Remove one species Ban and grant six Gyms of re-Ban protection; never remove/prevent Restrict.'],
  ['taunt','Taunt','control',null,'taunt','Steven 2026-11-10: choose another player and one owned Token with a legal Control-timing activation. Taunt resolves first, then its owner uses that Token with normal choices and timing. Response Tokens are ineligible.'],
  ['infestation','Infestation','control',7000,'infestation','One shared player hazard adds one result to every personal Route pool until triggered; lose encounter then steal the full $3,000 (debt allowed; Steven 2026-11-20), one Item or one Token; user selects resource. Safeguard blocks theft, not encounter loss.'],
  ['immunity','Immunity','protection',9000,'immunity','Open Response at a legal unresolved point; protect against the relevant effect; legal counters including Brick Break remain possible. Steven clarified 2026-10-28: negate the entire species-wide effect, not just one owned copy (RULEBOOK.md).'],
  ['counterspell','Counterspell','protection',null,'counterspell','Counter-Response: return exact negated Token to its owner on one-Gym cooldown; original effect stays negated.'],
  ['safeguard','Safeguard','protection',null,'safeguard','Root through Gym End: protect Money, Tokens AND Items from theft/destruction/copy; immune to Snatch, Taunt, Payday and Embargo.'],
  ['substitute','Substitute','protection',null,'substitute','Respondable Root attaches to one owned exact Pokémon until triggered; consume to exempt that instance. Selected Ban anchor negates entire Ban and protects species for that phase. Steven clarified 2026-10-29: unused attachments survive Legacy/Series carryover (RULEBOOK.md).'],
  ['parting-shot','Parting Shot','protection',null,'parting-shot','Team Preview Root: swap one locked Party Pokémon for eligible Active Pokémon, reveal incoming Pokémon and reconfirm legality.'],
  ['teleport','Teleport','protection',null,'teleport','Response: delay exact pending Root declaration to next Gym matching phase; retain targets, revalidate and resume once. Gym 9 carries to the actual next Series Gym 1 (Steven, 2026-10-29).'],
  ['smokescreen','Smokescreen','protection',null,'smokescreen','Response to single target aimed at you/your Pokémon; spin player once, replace with legal corresponding target; original/no-legal result keeps target.'],
  ['revenge','Revenge','protection',null,'revenge','Post-Battle Root after qualifying Curse: release two Pokémon from curser’s Battle Phase team and destroy their held Items.'],
  ['brick-break','Brick Break','protection',null,'seven-tools','Counter-Response: negate legal pending Protection response and gain temporary canonical copy expiring next Gym boundary; supports Immunity; atomic negation/copy.'],
  ['payday','Payday','protection',null,'payday','Root through Gym End. Each other Trainer pays you $1,000 per active Payday to use an effect that negatively affects you. Safeguard exempts the payer. If a new redirect fee is declined or unaffordable, keep the previous target.'],
  ['toxic-orb','Toxic Orb','curses',3000,'toxic-curse','Force Toxic Orb held item for two Gyms.'],
  ['haze','Haze','curses',3000,'haze-curse','Suppress buffs on every copy of up to two selected species for two Gyms; never suppress Badge-requirement reductions. Species scope explicitly confirmed by Steven on 2026-11-16.'],
  ['foresight','Foresight','curses',4000,'foresight-curse','Select five Pokémon across any trainers; privately reveal complete submitted sets of selected Pokémon brought to battle.'],
  ['silencing','Silencing','curses',5000,'silencing-curse','Limit target to two move slots for two Gyms.'],
  ['iron-ball','Iron Ball','curses',6000,'iron-ball-curse','Force Iron Ball held item for two Gyms.'],
  ['knock-off','Knock Off','curses',6000,'knock-off-curse','Choose one exact Pokémon and blindly guess an Item or TM move; hits remove the matching resource, misses spend the Token. Master Ball Items protected. Steven confirmed this on 2026-11-16.'],
  ['flame-orb','Flame Orb','curses',7000,'flame-curse','Force Flame Orb held item for two Gyms.'],
  ['imprison','Imprison','curses',8000,'imprison-curse','No EV/IV investment and neutral Nature for two Gyms.'],
  ['devolve-token','Devolve','curses',8000,'devolve-token','One direct evolutionary stage down for one Gym; allow necessary legal set revisions.'],
  ['purge','Purge','curses',20000,'purge-curse','Sabotage-only global Curse; after Rival Battles unrecoverably release every brought Pokémon including user’s. Steven 2026-11-01: no response window, negation or reactions; Substitute does not protect. Supersedes the older Notion snapshot.'],
  ['move-deleter','Move Deleter','curses',2000,'move-deleter','One move globally illegal through current Gym; permit affected set repairs.'],
  ['extra-encounter-token','Extra Encounter','encounter',2500,'extra-encounter-token','One additional opportunity in current Route context without another Action.'],
  ['reroll-token','Reroll','encounter',null,'reroll-token','General random result reroll including Class/Victory Road; preserve source restrictions; Game Corner excluded unless explicitly permitted.'],
  ['repel-token','Repel','encounter',null,'repel-token','Choose tier; randomly suppress five matching Route residents temporarily without revealing/deleting them.'],
  ['quick-ball-token','Quick Ball','encounter',null,'quick-ball-token','Release own current-Action Route encounter, permanently steal another player’s qualifying encounter preserving development.'],
  ['honey-token','Honey','encounter',null,'honey-token','Copy another player’s current Action Phase Route encounter at its base stage without added development. Follow its evolution path this Series.'],
  ['beast-ball-token','Beast Ball','encounter',null,'beast-ball-token','Before roll declare exact legal Move; inject on acquisition if eligible. Optional $1,000 recovery for failed Apex customization is decided when accepting the final encounter (B6.4 accepted).'],
  ['dream-ball-token','Dream Ball','encounter',null,'dream-ball-token','Before roll declare exact legal Ability; inject on acquisition if eligible. Optional $1,000 recovery for failed Apex customization is decided when accepting the final encounter (B6.4 accepted).'],
  ['master-ball-token','Master Ball','encounter',8500,'master-ball-token','Consume pending Route opportunity to select a resident already legitimately revealed to acting player on that Route.'],
  ['rare-candy','Rare Candy','candy',null,'rare-candy','+1 Level; earned/reward Token, not normally purchasable.'],
  ['common-candy','Common Candy','candy',null,'common-candy','−1 Level; earned/reward Token, not normally purchasable.'],
  ['inverse-candy','Inverse Candy','candy',5000,'inverse-candy','Steven: temporarily invert all existing and new level modifiers for two Gyms; preserve underlying changes.'],
  ['rage-candy-bar','Rage Candy Bar','candy',9000,'rage-candy-bar','Owned Pokémon: shared two-Gym +3 Levels, +252 EV cap and Restrict immunity; repeated use extends two Gyms without stacking benefits.'],
  ['ditto-token','Ditto','rules',null,'ditto-token','Not ordinary shop stock; transform exact inventory Token into eligible canonical Token without activating it; excludes Game Corner-only results and non-Tokens.']
];
// Release status is distinct from legacy generic activation guards.
const entries = rows.map(([id,name,source,price,legacyId,rules]) => ({id,name,source,price,legacyId,rules,
  implementation: 'B7.5 accepted for current implemented sources; see TOKEN_IMPLEMENTATION_FINAL_HANDOFF.md for the source-owned route, named production evidence and future-system boundaries.'}));
const exclusions = [
  {id:'after-you',status:'Retired; activation, ordinary checkout and Ditto conversion blocked; old records retained',source:'protection'},
  {id:'cleanse-tag',status:'Retired; do not restore from quick reference',source:'protection'},
  {id:'lingering-aroma',status:'Retired; activation, ordinary checkout and Ditto conversion blocked; replacement role is Cold Wave',source:'https://app.notion.com/p/3ceee8471dea812cbf56f96a92e3d099'},
];
function validate(contract) {
  const errors=[], ids=new Set(), mapped=new Set();
  for(const e of entries){if(ids.has(e.id))errors.push('Duplicate canonical ID: '+e.id);ids.add(e.id);
    if(!sources[e.source] || !e.rules || !e.implementation)errors.push('Incomplete canonical row: '+e.id);
    if(e.legacyId){if(!contract.definitions[e.legacyId])errors.push('Unknown legacy mapping: '+e.legacyId);mapped.add(e.legacyId);}}
  for(const d of contract.list)if(!mapped.has(d.id) && !exclusions.some(e=>e.id===d.id))errors.push('Unreviewed legacy entry: '+d.id);
  return errors;
}
module.exports={entries,exclusions,sources,validate,reviewedAt:'2026-10-27'};

'use strict';

// A planning view of unbound catalog IDs. Never used by acquisition or gameplay.
const fs=require('node:fs');
const path=require('node:path');
const {build,sources}=require('../effect-matrix');
const output=path.join(__dirname,'..','PERK_BACKLOG_AUDIT.md');

// Group by the next review, not by similarly named effects in other systems.
const batches=[
  ['Track B1–B2 · reveal choices','threat-assessment minor-inconvenience'],
  ['Track B · team submission and revisions','counter-team bench-boss pit-stop instant-fusion'],
  ['Track B · team permissions and held Items','competitive-battler gimmick-guy move-maniac stabmons bluntmons'],
  ['Track B · party history and Battle results','fresh-blood old-reliable cursed-blessing grudge-match final-gambit spotlight-battle anti-carry'],
  ['Protection and redirection','herbalist max-guard quick-guard emergency-exit dark-magician derek-magician magician downgrade iron-barbs overextension'],
  ['Token declarations and restrictions','reroll roid-rage substitute-doll the-move-deleter voodoo sneak-peek toxic-haze token-freeze terminator the-greater-reset'],
  ['Roster, Class and acquisition','birthright call-of-the-goated champion-s-tribute forced-retirement imposter master-class promotion shadow-realm'],
  ['Opening, economy and random results','dark-sage black-market heist champion-s-path beast-in-a-dream lucky-break']
];
const held=new Set(['tax-collector','career-counselor']);
// Audited partial implementations. A binding removes the entry from this queue.
const partial=new Set(['lucky-break']);
const evidence=new Map([
  ['black-market','[Unit discount and shared use](scripts/test-perk-black-market.js)'],
  ['heist','[Payout and protection checks](scripts/test-perk-heist.js)'],
  ['champion-s-path','[Ruling approved](RULEBOOK.md#champions-path), implementation pending'],
  ['reroll','[Three free uses](RULEBOOK.md#reroll-perk) pending. Existing Token and source-specific rerolls are independent.'],
  ['roid-rage','[Ruling approved](RULEBOOK.md#roid-rage), implementation pending'],
  ['substitute-doll','[Ruling approved](RULEBOOK.md#substitute-doll), implementation pending'],
  ['the-move-deleter','[Team Building activation](perk-token-access.js)'],
  ['voodoo','[Free Curse declarations](perk-token-access.js)'],
  ['sneak-peek','[Preview timing](perk-preview-curse.js)'],
  ['toxic-haze','[Revealed Haze targets](perk-preview-curse.js)'],
  ['token-freeze','[Inventory control](perk-inventory-control.js)'],
  ['terminator','[Inventory control](perk-inventory-control.js)'],
  ['the-greater-reset','[Global Clear Smog](perk-greater-reset.js)'],
  ['lucky-break','[Routes, Class wheels, Victory Road, Momentum, Perk Offers, Battle Box retrievals, Dark Sage, Bulletin and Graveyard](PERK_IMPLEMENTATION_PLAN.md) implemented, other random sources pending'],
  ['herbalist','[Ruling approved](RULEBOOK.md#herbalist), implementation pending'],
  ['max-guard','[Crystal Safeguard](RULEBOOK.md#max-guard-and-quick-guard), implementation pending'],
  ['quick-guard','[Crystal Immunity response](RULEBOOK.md#max-guard-and-quick-guard), implementation pending'],
  ['emergency-exit','[Gameplay](perk-emergency-exit.js) and [tests](scripts/test-perk-emergency-exit.js) cover supported Referee applications.'],
  ['dark-magician','[Ruling approved](RULEBOOK.md#dark-magician), implementation pending'],
  ['derek-magician','[Target ruling approved](RULEBOOK.md#derek-magician), implementation pending'],
  ['magician','[Source reviewed](PERK_TRACK_B.md#magician)'],
  ['downgrade','[Exchange](perk-downgrade.js), [pool](scripts/test-perk-downgrade-pool.js) and [shared reaction tests](scripts/test-perk-emergency-exit.js).'],
  ['iron-barbs','[Ruling approved](RULEBOOK.md#iron-barbs), implementation pending'],
  ['overextension','[Ruling approved](RULEBOOK.md#overextension), implementation pending'],
  ['threat-assessment','[B1 rulings approved](RULEBOOK.md#threat-assessment), implementation pending'],
  ['minor-inconvenience','[B2 rulings approved](RULEBOOK.md#minor-inconvenience), implementation pending'],
  ['birthright','[Ruling approved](RULEBOOK.md#birthright), implementation pending'],
  ['call-of-the-goated','[Linked roster grant and removal](perk-goated.js)'],
  ['champion-s-tribute','[Ruling approved](RULEBOOK.md#champions-tribute), implementation pending'],
  ['forced-retirement','[Forced Retirement](perk-forced-retirement.js)'],
  ['imposter','[Ruling approved](RULEBOOK.md#imposter), implementation pending'],
  ['master-class','[Ruling approved](RULEBOOK.md#master-class), implementation pending'],
  ['promotion','[Ruling approved](RULEBOOK.md#promotion), implementation pending'],
  ['shadow-realm','[Ruling approved](RULEBOOK.md#shadow-realm), implementation pending'],
  ['counter-team','[B3 rulings approved](RULEBOOK.md#counter-team), implementation pending'],
  ['bench-boss','[B4 rulings approved](RULEBOOK.md#bench-boss), implementation pending'],
  ['pit-stop','[B5 rulings approved](RULEBOOK.md#pit-stop), implementation pending'],
  ['competitive-battler','[B7 rulings approved](RULEBOOK.md#competitive-battler), implementation pending'],
  ['gimmick-guy','[B8 rulings approved](RULEBOOK.md#gimmick-guy), implementation pending'],
  ['stabmons','[B10 rulings approved](RULEBOOK.md#stabmons), implementation pending'],
  ['bluntmons','[B11 rulings approved](RULEBOOK.md#bluntmons), implementation pending'],
  ['fresh-blood','[B12 rulings approved](RULEBOOK.md#fresh-blood), implementation pending'],
  ['grudge-match','[B15 rulings approved](RULEBOOK.md#grudge-match), implementation pending'],
  ['final-gambit','[B16 rulings approved](RULEBOOK.md#final-gambit), implementation pending'],
  ['spotlight-battle','[B17 rulings approved](RULEBOOK.md#spotlight-battle), implementation pending'],
  ['anti-carry','[B18 rulings approved](RULEBOOK.md#anti-carry), implementation pending'],
  ['instant-fusion','[B6 rulings approved](RULEBOOK.md#instant-fusion), implementation pending']
]);

function render(matrix,definitions){
  const perks=matrix.rows.filter(r=>r.kind==='perk');
  const unbound=perks.filter(r=>!r.binding);
  const blocked=new Set(definitions.filter(d=>d.offerBanned||d.bannedFromOffers).map(d=>d.id));
  const pool=definitions.filter(d=>!blocked.has(d.id));
  const totals=['C','B','A'].map(tier=>pool.filter(p=>p.tier===tier).length);
  const retired=unbound.filter(r=>blocked.has(r.id));
  const active=unbound.filter(r=>!blocked.has(r.id)&&held.has(r.id));
  const candidates=unbound.filter(r=>!blocked.has(r.id)&&!held.has(r.id));
  const connected=perks.filter(r=>!blocked.has(r.id)&&r.binding);
  const started=candidates.filter(r=>partial.has(r.id));
  const pending=r=>r.presenceBoundary?.status==='source-pending';
  const ids=new Set();
  for(const [,group] of batches)for(const id of group.split(' ')){
    if(ids.has(id)||!perks.some(r=>r.id===id))throw Error('Duplicate or unknown Perk review ID '+id);
    ids.add(id);
  }
  for(const r of candidates)if(!ids.has(r.id))throw Error('Assign a review group for '+r.id);
  const names=rows=>rows.map(r=>r.name+' (`'+r.id+'`)').join(', ')||'None';
  const lines=[
    '> **Authority: IMPLEMENTATION STATUS**',
    '> Generated from the current catalog and shared matrix. Refresh with `node scripts/audit-perk-backlog.js --write`.',
    '',
    '# Perk implementation audit',
    '',
    'Active Perks — **'+pool.length+'** ('+totals[0]+' Silver, '+totals[1]+' Gold, '+totals[2]+' Crystal). '+blocked.size+' additional identities are excluded from fresh offers.',
    '',
    'The [shared matrix](EFFECT_MATRIX_AUDIT.md) covers '+(perks.length-unbound.length)+' of '+perks.length+
      ' Perk identities. The '+unbound.length+' unbound entries split into '+retired.length+' excluded from fresh offers, '+
      active.length+' held for ongoing work and **'+candidates.length+' review candidates**.',
    '',
    '**Active catalog** — '+connected.length+' with matrix entries, '+(candidates.length-started.length)+
      ' without an identified Perk activation, '+started.length+' with partial work and '+active.length+' held separately. Matrix coverage alone does not certify complete gameplay.',
    '',
    ...(started.length?['**Implementation or verification underway** — '+names(started)+'.','']:[]),
    'Pending Presence reviews among candidates — '+
      candidates.filter(pending).length+'. Presence is a separate check, so these counts are not additional Perks.',
    '',
    '## Outside the queue',
    '',
    '**Active work** — '+names(active)+'. Recheck with the owner before taking over.',
    '',
    '**Excluded from fresh offers** — '+names(retired)+'. The retired Market ID is separate from the bound redesign. Breeder Pass and R&D Trial already have legacy-use bindings.',
    '',
    '## Review queue',
    '',
    'The [Track C review](PERK_TRACK_C.md) records approved rulings. Implementation notes reflect a manual source and test review. Refresh those notes when work starts or coverage changes. Similar Tokens, rewards, Events and Classes do not establish a Perk activation.',
    ''
  ];
  for(const [label,group] of batches){
    const rows=group.split(' ').map(id=>candidates.find(r=>r.id===id)).filter(Boolean);
    if(!rows.length)continue;
    lines.push('### '+label+' ('+rows.length+')','','| Perk | Catalog ID | Review | Presence |','| --- | --- | --- | --- |');
    for(const r of rows)lines.push('| '+[r.name,'`'+r.id+'`',evidence.get(r.id)||'Unconfirmed',
      r.presenceBoundary.status].join(' | ')+' |');
    lines.push('');
  }
  return lines.join('\n');
}

if(require.main===module){
  const data=sources(),report=render(build(data),data.perks);
  const mode=process.argv[2]||'--check';
  if(mode==='--write')fs.writeFileSync(output,report);
  else if(mode!=='--check')throw Error('Use --check or --write');
  else if(!fs.existsSync(output)||fs.readFileSync(output,'utf8').replace(/\r\n/g,'\n')!==report)
    throw Error('Perk backlog changed. Review and run node scripts/audit-perk-backlog.js --write');
  console.log(report.split('\n')[5]);
}
module.exports={render};

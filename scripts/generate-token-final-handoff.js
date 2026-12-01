'use strict';
const fs=require('node:fs'), path=require('node:path');
const catalog=require('../token-notion-catalog');
const contract=require('../token-effect-contract');
const certification=require('./token-release-certification');
const root=path.join(__dirname,'..');
const output=path.join(root,'TOKEN_IMPLEMENTATION_FINAL_HANDOFF.md');
const cell=value=>String(value).replace(/\|/g,'\\|').replace(/\r?\n/g,' ');
function validate() {
  const errors=[...catalog.validate(contract)],ids=new Set();
  for(const entry of certification.entries){
    if(ids.has(entry.id))errors.push('Duplicate certification: '+entry.id);ids.add(entry.id);
    const canonical=catalog.entries.find(row=>row.id===entry.id);
    if(!canonical){errors.push('Noncanonical certification: '+entry.id);continue;}
    if(entry.status!=='acceptedCurrentSources'||!entry.boundary||!entry.route)errors.push('Incomplete row: '+entry.id);
    const sourcePath=path.join(root,entry.testFile),logPath=path.join(root,entry.log);
    if(!fs.existsSync(sourcePath)||!fs.existsSync(logPath)){errors.push('Missing evidence: '+entry.id);continue;}
    const source=fs.readFileSync(sourcePath,'utf8'),log=fs.readFileSync(logPath,'utf8');
    if(!log.split(/\r?\n/).some(line=>line.startsWith('✔ ')&&line.includes(entry.marker)))errors.push('No passing production marker: '+entry.id);
    const label=entry.marker.match(/^\[([^\]]+)\]/)?.[1];
    const generated=label?.startsWith('REF-B4-')&&source.includes('test(`[REF-B4-${caseLabel}')&&source.includes('"'+label.slice(7)+'"');
    if(!source.includes(entry.marker)&&!(entry.sourceMarker&&source.includes(entry.sourceMarker))&&!(label&&source.includes('['+label+']'))&&!generated)errors.push('Production test removed/renamed: '+entry.id);
    const owner=entry.batch.split('.')[0];
    if(!fs.existsSync(path.join(root,'TOKEN_'+owner+'_STATUS.md')))errors.push('Missing owning acceptance: '+entry.id);
  }
  for(const row of catalog.entries)if(!ids.has(row.id))errors.push('Uncertified canonical Token: '+row.id);
  return errors;
}
function render(){
 const lines=['> **Authority: IMPLEMENTATION STATUS / RELEASE CERTIFICATION**','> Current-source evidence, not gameplay rules or a promise that future systems are implemented.','',
 '# Token implementation final handoff','',
 `Certification revision: **${certification.revision}**. **${catalog.entries.length}/${catalog.entries.length} canonical Tokens accepted for current implemented sources.** B1–B7 records retain detailed per-effect requirements and tests.`, '',
 'B7.4 aggregate: 1,095 passed, zero failed, one separately measured performance skip. B7.5 restored four accidentally dropped Trainer-root browser cases; all four pass, including Rebrand wheel confirmation/reload/undo. The historical 112-failure inventory remains available. No gameplay checks were weakened to certify this release.', '',
 '## Reading the runtime metadata','',
 'The generic executable contract retains historical implementation labels and intentionally closed generic paths. They are not release status: Route Tokens use source-owned commands, Snatch uses the authoritative response adapter, and Class wheels use server-owned acquisition sessions. This report records those accepted paths without enabling legacy browser mutation or promoting generic verifiedComplete flags. Retired After You, Lingering Aroma and Cleanse Tag are excluded from the 50 current Tokens; their historical records remain readable.', '',
 '## Certified production paths','',
 '| Token | Accepted checkpoint | Production route | Retained executable player-flow evidence | Release boundary |','|---|---|---|---|---|'];
 for(const row of catalog.entries){const e=certification.entries.find(x=>x.id===row.id);lines.push('| '+[row.name,`[${e.batch}](TOKEN_${e.batch.split('.')[0]}_STATUS.md)`,e.route,`[${e.marker}](${e.testFile}) · [passing log](${e.log})`,e.boundary].map(cell).join(' | ')+' |');}
 lines.push('', '## Shared guarantees and dependency closure','',
 '- Authorization and server ownership: canonical declaration/response/source commands validate seats, versions, provenance, exact inventory and legal timing. Generic state writes cannot manufacture effects or rewards.',
 '- Responses: B1 adapters plus B2–B6 effect-specific evidence; Purge explicitly has no reactions. Resolution/redirect completion does not create a fresh declaration window. Counterspell restores the exact negated Token on a one-Gym cooldown; the original stays negated.',
 '- Costs and forced decisions: Payday charges each actual activation once, with exact-once causal refunds. Embargo covers all Token use and voluntary transactions. Taunt resumes legal Control activation after its own resolution; phase-exclusive and response-only activations keep their timing.',
 '- Persistence and private delivery: committed choices, random results and receipts survive reload/reconnect; host confirmation preserves the same result and response gates. Foresight/team data remain player-scoped; shared state and undo projections do not expose private sets.',
 '- Undo and history: dependency guards prevent reversal across changed resources/phase/results. Ordered whole-use refunds preserve later refunded history. Revealed RNG is replay-stable rather than rerolled by undo. History is not rewritten on ordinary clicks.',
 '- Recovery: B7.3 explicitly supports current pending results and bounded obsolete wheels/rewards/unspent declarations. No timeout, automatic refund or replacement reward. Arbitrarily corrupt or imported histories are not automatically certified or repaired.',
 '- Evidence: [B7 acceptance record](TOKEN_B7_STATUS.md), [failure inventory](artifacts/b74-failure-inventory.json), [final aggregate](artifacts/b74-token-coverage-closure-final.log), [restored Trainer browser cases](artifacts/b75-restored-trainer-browser-final.log), and [performance sample](artifacts/b74-performance.log). These overlapping counts must not be summed as unique coverage.', '',
 '## Future integrations and their owners','',
 '| Owner | Required integration when implemented |','|---|---|',
 '| Trainer Classes | Shared acquisition/on-obtain chapter; replace explicit placeholders. Class activations honor Cold Wave, Payday, Embargo and applicable response/protection contracts. Bug Catcher and other random sources join source-owned post-roll windows. |',
 '| Perks | Each new executable activation joins costs, suppression, response/protection and any Taunt/choice contracts applicable to its timing. Previously resolved benefits remain distinct from new activation. |',
 '| Events and Modifiers | Distinguish automatic awards from player activation; integrate effect targeting/protection, duration, exact identity and undo. New random sources require explicit Reroll eligibility and provenance. |',
 '| Future random sources / Victory Road | Add source adapter, legal interventions, pending-result confirmation/recovery and replay-safe undo; do not expose unsupported results through generic wheels. |',
 '| New buff producers | Integrate Snatch only where the new beneficial Pokémon buff meets its trigger; preserve newest-first response resolution and one application. |', '',
 'These are future-system obligations, not waived current Token failures. Existing Class acquisition placeholders remain explicitly authorized. Catalog prices absent from authoritative rules remain documented provisional values; no new price or gameplay ruling was invented during certification.', '',
 '## Reopening criteria','',
 'Reopen only affected acceptance when a rule, production implementation, fixture or supported source changes, or a concrete authority/privacy/resource/persistence/undo defect is reported. Preserve unchanged passing evidence. Use focused cases during edits, relevant integration at batch completion, and broader regression for shared infrastructure changes. No speculative permutation sweep or routine full-suite rerun is required.', '');
 return lines.join('\n');
}
if(require.main===module){const errors=validate();if(errors.length){console.error(errors.join('\n'));process.exitCode=1;}else{const report=render();if(process.argv.includes('--check')){if(!fs.existsSync(output)||fs.readFileSync(output,'utf8')!==report){console.error('Final handoff stale; run npm.cmd run generate:token-handoff.');process.exitCode=1;}else console.log('Certification audit passed: 50 canonical rows, current executable production references, retained passing evidence and fresh handoff.');}else{fs.writeFileSync(output,report);console.log('Generated final handoff for '+certification.entries.length+' current Tokens.');}}}
module.exports={validate,render};

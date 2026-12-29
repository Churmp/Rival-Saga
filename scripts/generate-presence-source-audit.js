'use strict';
const fs=require('node:fs'),path=require('node:path'),rows=require('../presence-source-audit').rows;
const file=path.join(__dirname,'../PRESENCE_SOURCE_AUDIT.md');
function render(){
 const lines=['> **Authority: IMPLEMENTATION STATUS**','> Reviewed Presence boundaries, not gameplay rules or full effect certification. RULEBOOK.md controls behavior.','','# Presence source inventory','',
  'Reviewed December 10, 2026 against canonical Negative Effect classification and approved Presence rulings. This closes the remaining non-Victory-Road classification audit. The [protection matrix](EFFECT_PROTECTION_MATRIX.md) owns Victory Road and Token runtime scopes; [verification report](PROTECTION_FLOW_AUDIT.md) records actual execution evidence.','',
  '`connected` identifies an existing owner-choice adapter; source-specific evidence remains required. `delegated` means the downstream operation owns protection, not that every catalog feature is implemented. `not-applicable` describes only the named operation and never disables Presence against separately applied harm. `source-pending` explicitly identifies catalog-only operations requiring their own implementation checkpoint; it is not an exemption. Class families cover implemented consumers only, not every future ability on all Class rule pages.','',
  'The adapter column identifies the inspected consumer or catalog for that boundary. Grouped global rules also use the existing team, pricing, Action and information consumers; the listed module is not a new central resolver.',''];
 for(const source of [...new Set(rows.map(r=>r.source))]){
  lines.push('## '+source,'','| Source | Presence boundary | Reason | Inspected adapter / catalog |','| --- | --- | --- | --- |');
  for(const r of rows.filter(r=>r.source===source))lines.push(`| ${r.name} | ${r.presence} | ${r.boundary} | ${r.adapter?`[${r.adapter}](${r.adapter})`:'Not yet assessed'} |`);
  lines.push('');
 }
 return lines.join('\n');
}
if(require.main===module){const result=render();if(process.argv.includes('--check')){if(!fs.existsSync(file)||fs.readFileSync(file,'utf8').replace(/\r\n/g,'\n')!==result)throw Error('Regenerate Presence source audit');console.log('Presence source audit is current.');}else fs.writeFileSync(file,result);}
module.exports={render};

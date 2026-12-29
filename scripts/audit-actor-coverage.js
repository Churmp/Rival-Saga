'use strict';

// Read-only discovery. A reference is a review lead, never proof of a legal copy.
const fs=require('node:fs'),path=require('node:path');
const registry=Object.values(require('../class-copy-registry'));
const matrix=require('../effect-matrix-bindings');
const read=name=>fs.readFileSync(path.join(__dirname,'..',name+'.js'),'utf8');
const adapters=['class-actor-response','class-actor-performances','class-actor-encounters'];
const sources=adapters.map(read);
// Opening resolves before ordinary Actor prompts. Count only an explicit
// immediate copy hook, not a reference from the native Class check.
const forecast=read('class-open-forecast');
const roleCommands=read('class-actor-roles');
// The registry remains authoritative. These are reviewed timing outcomes,
// not new restrictions or evidence that a positive copy adapter works.
const closedTriggers={
  'professor.sent-to-the-professor':'Release settled (CC119)',
  'breeder.rescue-shelter':'Release intercepted (CC120)',
  'ninja.smoke-bomb':'Response resolved (CC125)',
  'mystic.emergency-escape':'Response resolved (CC126)',
  'plasma-grunt.dirty-trick':'Response resolved (CC127)',
  'dragon-tamer.ancient-roar':'Replacement chosen (CC132)',
  'painter.copy-the-customization':'Paid copies do not trigger copies (CC132)'
};
const rows=registry.filter(r=>r.copyEligible).map(r=>{
  const refs=adapters.filter((name,i)=>sources[i].includes("'"+r.id+"'"));
  if(forecast.includes(".immediateCopies(game,id,'"+r.id+"'"))refs.push('class-open-forecast');
  // Blackbelt uses the native training kind to construct the registry ID.
  if(r.performable&&r.className==='Blackbelt'&&sources[0].includes("'blackbelt.'+row.kind"))refs.push('dynamic training');
  const binding=matrix['class:'+r.id];
  return {id:r.id,mode:r.copyMode,performable:r.performable,pending:r.integrationPending,
    matrix:Boolean(binding),resolution:binding?.links?.resolution,tests:binding?.tests,
    roleCommand:roleCommands.includes("'"+r.id+"'"),refs};
});
const immediate=rows.filter(r=>r.performable);
const count=(list,field)=>list.filter(r=>r[field]).length;
console.log(registry.length+' catalogue entries, '+rows.length+' copy-eligible abilities, '+count(registry,'actorRoleEligible')+' Actor Roles, '+immediate.length+' Performables.');
console.log(count(rows,'pending')+' flagged for copy review. Native matrix bindings cover '+count(rows,'matrix')+' copy-eligible and '+count(immediate,'matrix')+' Performable entries.');
console.log('Static references are leads only. Native test links do not establish copy coverage. '+immediate.filter(r=>!r.refs.length).length+' Performables have no detected immediate adapter.');
const missing=immediate.filter(r=>!r.refs.length);
console.log(missing.filter(r=>closedTriggers[r.id]).length+' of those have reviewed timing outcomes in CLASS_TRACK_C.md. '+missing.filter(r=>!closedTriggers[r.id]).length+' still need timing review.');
console.log('ID\tMode\tPerformable\tPending\tMatrix\tNative resolver\tNative test links\tRole command literal\tImmediate adapter references');
for(const r of rows)console.log([r.id,r.mode,r.performable,r.pending,r.matrix,r.resolution,r.tests?.join(', '),r.roleCommand,r.performable?r.refs.join(', ')||closedTriggers[r.id]||'review':'—'].join('\t'));

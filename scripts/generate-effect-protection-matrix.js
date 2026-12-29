'use strict';
const fs=require('node:fs'),path=require('node:path'),matrix=require('../effect-protection-matrix');
const file=path.join(__dirname,'..','EFFECT_PROTECTION_MATRIX.md');
function render(){const current=fs.readFileSync(file,'utf8');return current.slice(0,current.indexOf('| Gate |'))+'| Gate | Effect | Presence connection | Target scope | Prevention | Boundary | Adapter |\n| --- | --- | --- | --- | --- | --- | --- |\n'+matrix.rows.map(r=>`| ${r.gateId} | ${r.effectId} | ${r.presence} | ${r.targetScope} | ${r.prevention} | ${r.boundary} | ${r.adapter||'pending'} |`).join('\n')+'\n';}
if(require.main===module){const next=render();if(process.argv.includes('--check')){if(fs.readFileSync(file,'utf8').replace(/\r\n/g,'\n')!==next.replace(/\r\n/g,'\n'))throw Error('Protection matrix is stale. Run node scripts/generate-effect-protection-matrix.js');}else fs.writeFileSync(file,next);}
module.exports={render};

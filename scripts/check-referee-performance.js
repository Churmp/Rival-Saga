'use strict';
const {spawnSync}=require('node:child_process'),fs=require('node:fs'),path=require('node:path');
if(process.argv.includes('--help')){
 console.log('Usage: npm run test:referee-performance -- <save.json>\nRuns isolated Use/draft/confirmation browser measurements and Pass/storage measurements. Source save is read-only. Timings are diagnostic, not p95 certification.');
 process.exit(0);
}
if(!process.argv[2]){console.error('Provide a representative save path; use --help for details.');process.exit(2);}
const source=path.resolve(process.argv[2]);if(!fs.statSync(source).isFile())throw Error('Expected a save file');
for(const args of [ ['--test','--test-name-pattern=REF-PERF-USE','scripts/test-token-browser.js'],['scripts/benchmark-game-record-store.js',source] ]){
 const result=spawnSync(process.execPath,args,{cwd:path.resolve(__dirname,'..'),env:{...process.env,RIVAL_PERF_SOURCE:source},stdio:'inherit'});
 if(result.error)throw result.error;if(result.status!==0)process.exit(result.status||1);
}

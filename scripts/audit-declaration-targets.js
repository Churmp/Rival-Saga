'use strict';

const fs=require('node:fs');
const path=require('node:path');
const targeting=require('../declaration-targets');
const protection=require('../effect-protection-matrix');
const matrix=require('../effect-matrix');
const root=path.resolve(__dirname,'..');
const report=path.join(root,'DECLARATION_TARGET_AUDIT.md');
const sources=[
  ['class:mechanic.scrap-metal','shared','Two Steel participants, same owner allowed','class-scrap-metal','scrap-metal'],
  ['class:rocket-grunt.stick-up','shared','Different visitors and exact inventory records','class-stick-up','class-stick-up'],
  ['class:aroma-lady.bitter-fragrance','local','Different Berry holders with Battle evidence','class-bitter-fragrance','class-bitter-fragrance'],
  ['class:dragon-tamer.dragons-presence','local','Pokémon with a specific buff per pick','class-dragons-presence','dragons-presence'],
  ['class:snowboarder-skier.permafrost','local','Different rivals, ability and Frost for each','class-stance','class-stance'],
  ['class:engineer.fully-paralyzed','local','An extra resource within a defeated Trainer plan','class-fully-paralyzed-command','fully-paralyzed-rival','class-paralysis-bounty'],
  ['action:graveyard','local','Rite family and tier determine base limit','graveyard-commands','graveyard-commands'],
  ['victory-road:control/restriction-order','local','Placement determines base limit','victory-road-dirty-tricks','victory-road-restriction-order'],
  ['victory-road:control/the-smog-thickens','local','Base limit of three','victory-road-dirty-tricks','victory-road-restriction-order'],
  ['class:bug-catcher.spider-web','variant','Arena Trap variant, three different Trainers for a paid expansion','spider-web-authority','provisional-declaration-server'],
  ['class:actor.steal-the-spotlight','takeover','Inherits committed count and payment','class-actor-response','class-actor'],
  ['class:actor.quick-change','takeover','Starts a new use without the paid expansion','class-actor-response','class-actor'],
  ['class:plasma-grunt.mass-liberation','excluded','Explicit cap of two per rival','class-mass-liberation','class-mass-liberation'],
  ['class:mystic.foresight-preview','excluded','Class preview does not extend the Foresight Token','token-declaration-legality','provisional-declaration-server']
].map(([key,pathType,selection,file,test,preview])=>({key,pathType,selection,file:file+'.js',test:'scripts/test-'+test+'.js',preview:preview&&preview+'.js'}));

function audit(index=matrix.build()) {
  const rows=new Map(index.rows.map(row=>[row.key,row]));
  const covered=new Set();
  const claim=key=>{
    if(!rows.has(key)||covered.has(key))throw Error('Missing or repeated matrix key '+key);
    covered.add(key);
  };
  const tokens=targeting.tokenIds.map(id=>{
    const key=index.tokenAliases[id],contract=targeting.token(id);
    claim(key);
    if(rows.get(key).declaration.id!==id)throw Error('Use the internal declaration ID for '+key);
    const scope=protection.tokenScope({payload:{tokenId:id,dirtyTricks:true}});
    if(contract.pairedScope && contract.pairedScope!==scope)throw Error('Defense scope mismatch '+id);
    return {key,id,...contract,scope};
  });
  for(const row of sources) {
    claim(row.key);
    for(const file of [row.file,row.test,row.preview].filter(Boolean))if(!fs.existsSync(path.join(root,file)))throw Error('Missing path '+file);
    if((row.pathType==='shared')!==targeting.classIds.includes(row.key.slice(6)))throw Error('Class path mismatch '+row.key);
  }
  for(const id of targeting.classIds)if(!covered.has('class:'+id))throw Error('Unreported Class contract '+id);
  // Catch new direct payment paths even before an ability gets an EM2 binding.
  const callers=fs.readdirSync(root).filter(file=>file.endsWith('.js')&&file!=='declaration-targets.js'&&
    /\.payment\([^;\n]*['"]dirty-tricks['"]/.test(fs.readFileSync(path.join(root,file),'utf8'))).sort();
  const unknown=callers.filter(file=>!sources.some(row=>(row.file===file||row.preview===file)&&row.pathType==='local'));
  if(unknown.length)throw Error('Review direct Dirty Tricks payment in '+unknown.join(', '));
  const remaining=index.rows.filter(row=>!covered.has(row.key));
  return {tokens,sources,callers,remaining:remaining.map(row=>row.key)};
}

function render({tokens,sources,callers,remaining}) {
  const lines=['> **Authority: IMPLEMENTATION STATUS**',
    '> Generated with npm.cmd run report:targets. See [targeting handoff](DECLARATION_TARGETS.md).',
    '', '# Dirty Tricks declaration inventory','',
    'This is a code map. A listed test is a path to inspect. A missing match does not decide eligibility. Local paths retain source-specific handling, including work in progress on other tracks.',
    '', '## Shared Token declaration paths','',
    tokens.length+' registered Token IDs. Base is the ordinary selection count or upper bound. Dirty Tricks extends it by one. Scope describes the existing protection lookup. A dash delegates to the source.',
    '', '| Matrix key | Declaration ID | Selection | Base | Owner constraint | Scope |',
    '| --- | --- | --- | ---: | --- | --- |'];
  for(const r of tokens)lines.push('| '+[r.key,r.id,r.shape,r.base,r.owners||'source',r.scope||'—'].join(' | ')+' |');
  lines.push('', '## Class, Action and Gate paths','',
    '| Matrix key | Path | Selection | Source | Tests |','| --- | --- | --- | --- | --- |');
  for(const r of sources)lines.push('| '+[r.key,r.pathType,r.selection,'[source]('+r.file+')'+(r.preview?' [preview]('+r.preview+')':''),'[tests]('+r.test+')'].join(' | ')+' |');
  lines.push('', '## Review queue','',
    'Direct payment references in top-level JavaScript files — '+callers.join(', ')+'. This scan catches literal payment calls. Dynamic helpers and indirect dispatch need review.',
    '', 'Other Token definitions outside this shared modifier allowlist — '+remaining.filter(k=>k.startsWith('token:')).join(', ')+'.',
    '', 'Use node scripts/audit-declaration-targets.js --json for all other unmapped catalog entries. They include passive abilities and containers. They are not an implementation backlog.');
  return lines.join('\n')+'\n';
}
if(require.main===module){
  const data=audit(),text=render(data);
  const flag=process.argv[2]||'--check';
  if(flag==='--json')console.log(JSON.stringify(data,null,2));
  else{
    if(flag==='--write')fs.writeFileSync(report,text);
    else if(flag!=='--check')throw Error('Choose --write, --json or --check');
    else if(!fs.existsSync(report)||fs.readFileSync(report,'utf8').replace(/\r\n/g,'\n')!==text)
      throw Error('Stale targeting report. Review the changes, then run npm.cmd run report:targets.');
    console.log(data.tokens.length+' Token contracts, '+data.sources.length+' other paths, '+data.callers.length+' local payment callers.');
  }
}
module.exports={audit,render};

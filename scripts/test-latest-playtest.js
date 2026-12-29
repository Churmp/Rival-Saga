'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {execFileSync,spawnSync}=require('node:child_process');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');

test('automated VR and campaign runs fetch each time, isolate edits and stop offline',t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'saga-sync-test-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true,maxRetries:4}));
  const origin=path.join(root,'source'),local=path.join(root,'local');
  const git=(cwd,...args)=>execFileSync('git',args,{cwd,encoding:'utf8',stdio:'pipe'}).trim();
  git(root,'init','-q','-b','main',origin);
  const save=(name,source)=>fs.writeFileSync(path.join(origin,name),source);
  const commit=value=>{
    save('revision.txt',value);
    git(origin,'add','.');
    git(origin,'-c','user.name=Fixture','-c','user.email=qa@example.invalid','commit','-qm',value);
    return git(origin,'rev-parse','HEAD');
  };
  fs.mkdirSync(path.join(origin,'scripts'));
  fs.copyFileSync(require.resolve('./run-latest-playtest'),path.join(origin,'scripts/run-latest-playtest.js'));
  fs.copyFileSync(require.resolve('./playtest-count'),path.join(origin,'scripts/playtest-count.js'));
  save('package.json',JSON.stringify({scripts:{'test:fixture':'node --test scripts/test-token-browser.js'}}));
  const scenario=name=>"require('node:test').test('"+name+"',()=>console.log('tested '+require('fs').readFileSync('revision.txt','utf8')));\n";
  save('scripts/test-token-browser.js',scenario('[C1] test'));
  save('scripts/test-action-locations-browser.js',scenario('Victory Road')+scenario('[Sync] live'));
  save('scripts/test-focused.js',scenario('focused'));
  const original=commit('initial');
  git(root,'clone','-q',origin,local);
  fs.writeFileSync(path.join(local,'revision.txt'),'local edits');
  const launch=(...args)=>spawnSync(process.execPath,['scripts/run-latest-playtest.js',...args],{cwd:local,encoding:'utf8',env:{...process.env,NODE_TEST_CONTEXT:undefined}});
  for(const target of ['vr','sync','campaign']){
    const sha=commit(target);
    const r=launch(target);
    assert.equal(r.status,0,r.stderr);
    assert.ok(r.stdout.includes(sha));
    assert.ok(r.stdout.includes('tested '+target));
    assert.equal(git(local,'rev-parse','HEAD'),original);
    assert.equal(fs.readFileSync(path.join(local,'revision.txt'),'utf8'),'local edits');
  }
  fs.appendFileSync(path.join(local,'scripts/test-token-browser.js'),scenario('[C2] local scenario'));
  const overlay=launch('campaign','C2','--include=scripts/test-token-browser.js');
  assert.equal(overlay.status,0,overlay.stderr);
  assert.match(overlay.stdout,/tested campaign/);
  const latest=commit('focused');
  const focused=launch('files','scripts/test-focused.js','focused');
  assert.equal(focused.status,0,focused.stderr);
  assert.ok(focused.stdout.includes(latest));
  assert.match(focused.stdout,/tested focused/);
  const empty=launch('files','scripts/test-focused.js','no such case');
  assert.notEqual(empty.status,0);
  assert.match(empty.stderr,/No matching tests/);
  if(process.env.npm_execpath){
    const script=launch('test:fixture');
    assert.equal(script.status,0,script.stderr);
    assert.match(script.stdout,/tested focused/);
  }
  git(local,'remote','set-url','origin',path.join(root,'missing'));
  const missing=launch('vr');
  assert.notEqual(missing.status,0);
  assert.doesNotMatch(missing.stdout,/tested /);
});

'use strict';
const {execFileSync,spawnSync}=require('node:child_process');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');

const targets={
  campaign:['\\[C[0-9]', 'scripts/test-token-browser.js'],
  vr:['Victory Road|\\[V[0-9]', 'scripts/test-action-locations-browser.js','scripts/test-token-browser.js'],
  'vr-browser':['Victory','scripts/test-action-locations-browser.js']
};

function run(root,argv){
  const [suite='campaign',...args]=argv;
  if(!Object.hasOwn(targets,suite))throw Error('Choose campaign, vr or vr-browser.');
  const [filter,...files]=targets[suite];
  const pattern=args.length&&!args[0].startsWith('--include=')?args.shift():filter;
  new RegExp(pattern);
  const edits=args.map(arg=>{
    if(!/^--include=scripts\/[a-zA-Z0-9_-]+\.js$/.test(arg))throw Error('Expected --include=scripts/filename.js');
    return arg.slice(10);
  });
  const env={...process.env,GIT_TERMINAL_PROMPT:'0'};
  for(const key of ['GIT_DIR','GIT_WORK_TREE','GIT_INDEX_FILE','GIT_OBJECT_DIRECTORY','GIT_ALTERNATE_OBJECT_DIRECTORIES'])delete env[key];
  const git=(cwd,...params)=>execFileSync('git',params,{cwd,env,encoding:'utf8',maxBuffer:32*1024*1024,stdio:['pipe','pipe','inherit']}).trim();
  const url=git(root,'remote','get-url','origin');
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'rival-saga-main-'));
  try{
    // Borrow existing Git objects without modifying the developer's refs or files.
    git(root,'clone','--quiet','--shared','--no-checkout','--',root,dir);
    git(dir,'remote','set-url','origin',url);
    git(dir,'fetch','--quiet','--no-tags','origin','refs/heads/main');
    const sha=git(dir,'rev-parse','--verify','FETCH_HEAD^{commit}');
    git(dir,'checkout','--quiet','--detach',sha);
    if(git(dir,'rev-parse','HEAD')!==sha)throw Error('Checkout does not match fetched main.');
    console.log('Playtest origin/main '+sha);
    for(const file of new Set(edits)){
      const src=path.join(root,file);
      if(!fs.lstatSync(src).isFile())throw Error('Expected a regular test file '+file);
      if(git(root,'ls-files','--',file)){
        const diff=execFileSync('git',['diff','--no-ext-diff','--binary','HEAD','--',file],{cwd:root,env});
        if(diff.length)execFileSync('git',['apply','--3way','-'],{cwd:dir,env,input:diff,stdio:['pipe','inherit','inherit']});
      }else fs.copyFileSync(src,path.join(dir,file),fs.constants.COPYFILE_EXCL);
      console.log('Local test overlay '+file);
    }
    if(fs.existsSync(path.join(dir,'package-lock.json'))){
      const modules=path.join(root,'node_modules');
      if(fs.existsSync(modules)&&['package.json','package-lock.json'].every(f=>fs.existsSync(path.join(root,f))&&
        fs.readFileSync(path.join(root,f),'utf8').replaceAll('\r\n','\n')===fs.readFileSync(path.join(dir,f),'utf8').replaceAll('\r\n','\n'))){
        env.NODE_PATH=modules;
      }else{
        if(!env.npm_execpath)throw Error('Launch with npm run playtest:latest to install the fetched dependencies.');
        execFileSync(process.execPath,[env.npm_execpath,'ci','--no-audit','--no-fund'],{cwd:dir,env,stdio:'inherit'});
      }
    }
    const result=spawnSync(process.execPath,['--test','--test-name-pattern='+pattern,...files],{cwd:dir,env,stdio:'inherit'});
    if(result.error)throw result.error;
    return result.status??1;
  }finally{
    fs.rmSync(dir,{recursive:true,force:true,maxRetries:4});
  }
}
if(require.main===module){
  try{process.exitCode=run(path.resolve(__dirname,'..'),process.argv.slice(2));}
  catch(error){console.error('Playtest stopped. '+error.message);process.exitCode=1;}
}
module.exports={run};

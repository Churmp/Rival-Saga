'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const source=fs.readFileSync(require.resolve('../app.js'),'utf8');
// These isolated render tests have no connected Birdkeeper or Pokémon catalog.
const render='const canOfferFlockBonus=()=>false, getPokemonTypes=()=>[];\n'+source.slice(source.indexOf('function renderRebrandWheel('),source.indexOf('const rebrandFlights'));
for(const kind of require('../class-acquisition-tm').kinds)test(`Owner TM picker renders ${kind} canonical cards and withholds controls from others`,()=>{
 const options=require('../class-acquisition-tm').options(kind);
 const session={id:'source',status:'awaiting-on-obtain',targetPlayerId:'owner',requiredEffects:[{kind,status:'pending',options}]};
 const context={state:{players:[{id:'owner',name:'Alice',trainerClass:'Mystic'}]},escapeHtml:s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;'),currentProfileCanControlPlayer:()=>true};
 vm.createContext(context);vm.runInContext(render,context);
 const html=context.renderRebrandWheel(session);
 assert.equal((html.match(/Take this TM/g)||[]).length,options.length);
 assert.ok(html.includes('data-class-tm-filter'));assert.ok(!html.includes('<select'));
 context.currentProfileCanControlPlayer=()=>false;
 const waiting=context.renderRebrandWheel(session);assert.ok(waiting.includes('Waiting for Alice'));assert.ok(!waiting.includes('data-rebrand-product'));
});

const archiveRender=source.slice(source.indexOf('function renderClassArchive('),source.indexOf("document.addEventListener('input',event=>{",source.indexOf('function renderClassArchive(')));
test('Veteran renders owner Best Friend cards and a separate optional rebuild confirmation',()=>{
 const choice={sessionId:'veteran',stage:'rebuild',count:1,outgoingCount:0,incoming:[{id:'legacy',name:'Abra'}],outgoing:[]};
 const context={state:{players:[{id:'owner',name:'Alice',trainerClass:'Veteran'}]},currentProfileCanControlPlayer:()=>true,classArchiveReadModel:()=>({choices:[{...choice,options:[{id:'abra',name:'Abra',tier:'LC'}]}]}),wickedBlowViewKey:()=> 'identity',classArchiveDraft:null,classArchiveViewCache:{},escapeHtml:String,sortPokemonLikePlayerSheet:rows=>rows,renderPokemonSpriteContent:()=>''};
 vm.createContext(context);vm.runInContext(archiveRender+render,context);
 const session={id:'veteran',targetPlayerId:'owner',status:'awaiting-on-obtain',requiredEffects:[{kind:'best-friend',status:'pending'}]};
 assert.ok(context.renderRebrandWheel(session).includes('data-rebrand-command="choose-best-friend"'));
 session.requiredEffects[0].kind='battle-box-rebuild';
 const html=context.renderRebrandWheel(session);assert.ok(html.includes('Keep current Battle Box'));assert.ok(html.includes('data-rebrand-skip="true"'));assert.ok(html.includes('disabled'));
 context.classArchiveDraft.incoming=['legacy'];assert.ok(!context.renderRebrandWheel(session).includes('disabled'));
 context.currentProfileCanControlPlayer=()=>false;assert.ok(!context.renderRebrandWheel(session).includes('data-rebrand-command'));
});
for(const stage of ['legacy-to-box','box-to-roster'])for(const count of [0,2])test(`Family Archive UI ${stage}: ${count} choices, permanent confirmation and owner-only roster`,()=>{
 const rows=Array.from({length:count},(_,i)=>({id:'hidden-id-'+i,name:'Abra',rosterType:'Legacy'}));
 const choice={sessionId:'family',stage,count,outgoingCount:stage==='legacy-to-box'?count:0,incoming:rows,outgoing:rows};
 const context={classArchiveReadModel:()=>({choices:[choice]}),wickedBlowViewKey:()=> 'identity',classArchiveDraft:null,classArchiveViewCache:{},escapeHtml:s=>String(s),sortPokemonLikePlayerSheet:rows=>[...rows].reverse(),renderPokemonSpriteContent:()=>'<img alt="Abra">'};
 vm.createContext(context);vm.runInContext(archiveRender,context);
 const session={id:'family'},owner={name:'Alice'};
 const waiting=context.renderClassArchive(session,owner,false);assert.ok(!waiting.includes('hidden-id'));assert.ok(waiting.includes('Waiting for Alice'));
 const html=context.renderClassArchive(session,owner,true);
 assert.ok(html.includes('live-referee-command-bar'));assert.ok(!html.includes('<select'));
 assert.ok(html.includes(stage==='legacy-to-box'?'archive-box':'archive-roster'));
 assert.equal(html.includes('disabled'),count>0);
 if(count){assert.ok(html.includes('Copy 1'));assert.ok(html.includes('Copy 2'));assert.ok(html.indexOf('hidden-id-1')<html.indexOf('hidden-id-0'));}
 context.classArchiveDraft.incoming=rows.map(p=>p.id);context.classArchiveDraft.outgoing=choice.outgoingCount?rows.map(p=>p.id):[];
 assert.ok(!context.renderClassArchive(session,owner,true).includes('disabled'));
});

test('Youngster picker displays unrestricted owner species and withholds controls from others',()=>{
 const context={state:{players:[{id:'owner',name:'Alice',trainerClass:'Youngster'}]},escapeHtml:s=>String(s),currentProfileCanControlPlayer:()=>true,classArchiveReadModel:()=>({choices:[{sessionId:'partner',options:[{id:'mewtwo',name:'Mewtwo',tier:'Master Elite'}]}]}),classArchiveViewCache:{}};
 vm.createContext(context);vm.runInContext(render,context);
 const session={id:'partner',targetPlayerId:'owner',status:'awaiting-on-obtain',requiredEffects:[{kind:'partner-pokemon',status:'pending'}]};
 const html=context.renderRebrandWheel(session);assert.ok(html.includes('Choose Partner'));assert.ok(html.includes('Master Elite'));assert.ok(html.includes('data-rebrand-command="choose-partner"'));
 context.currentProfileCanControlPlayer=()=>false;assert.ok(!context.renderRebrandWheel(session).includes('data-rebrand-product'));
});

test('Ace acquisition picker shows ordered steps and explicit empty-pool continuation',()=>{
 const context={state:{players:[{id:'owner',name:'Alice',trainerClass:'Ace Trainer'}]},escapeHtml:s=>String(s),currentProfileCanControlPlayer:()=>true,classArchiveReadModel:()=>({choices:[{sessionId:'ace',options:[]}]}),classArchiveViewCache:{}};
 vm.createContext(context);vm.runInContext(render,context);
 const session={id:'ace',targetPlayerId:'owner',status:'awaiting-on-obtain',requiredEffects:[{kind:'unban',status:'pending'}]};
 let html=context.renderRebrandWheel(session);assert.ok(html.includes('data-rebrand-command="ace-unban"'));assert.ok(html.includes('No eligible species'));
 session.requiredEffects[0].kind='higher-tier-pokemon';context.classArchiveReadModel=()=>({choices:[{sessionId:'ace',options:[{id:'abra',name:'Abra',tier:'Safari'}]}]});
 html=context.renderRebrandWheel(session);assert.ok(html.includes('data-rebrand-command="ace-recruit"'));assert.ok(html.includes('Recruit this Pokémon'));
});
test('Elite Recruit never clamps an impossible higher tier back to the current maximum',t=>{
 t.mock.method(require('../team-form-rules'),'personalNaturalTier',()=> 'Master Elite');
 assert.deepEqual(require('../class-ace-acquisition').options({},'owner','higher-tier-pokemon'),[]);
});

test('Rental Stable picker shows current tier, progress and owner-only confirmation',()=>{
 const context={state:{players:[{id:'owner',name:'Alice',trainerClass:'Rich Kid'}]},escapeHtml:s=>String(s),currentProfileCanControlPlayer:()=>true,classArchiveReadModel:()=>({choices:[{sessionId:'rental',tier:'LC',step:1,total:12,options:[{id:'abra',name:'Abra',tier:'LC'}]}]}),classArchiveViewCache:{}};
 vm.createContext(context);vm.runInContext(render,context);
 const session={id:'rental',targetPlayerId:'owner',status:'awaiting-on-obtain',requiredEffects:[{kind:'rental-stable',status:'pending'}]};
 const html=context.renderRebrandWheel(session);assert.ok(html.includes('LC rental'));assert.ok(html.includes('Selection 1 of 12'));assert.ok(html.includes('data-rebrand-command="choose-rental"'));assert.ok(html.includes('Add to Rental Stable'));
 context.currentProfileCanControlPlayer=()=>false;assert.ok(!context.renderRebrandWheel(session).includes('data-rebrand-product'));
});

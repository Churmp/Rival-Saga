'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),F=require('./fighting-draw-class-fixture'),R=require('../rebrand-acquisition');
const bonuses=g=>g.state.pokemonRecords.filter(p=>p.acquisitionMetadata?.ability==='fighting-draw'),reload=g=>JSON.parse(JSON.stringify(g));
function choose(g,speciesId,requestId='choice'){const before=structuredClone(g),body=F.command(g,speciesId,requestId),r=R.execute(g,'target',body,'now');assert.equal(r.ok,true,r.error);assert.deepEqual(g,before);const saved=reload(r.game);assert.equal(R.execute(saved,'target',body).duplicate,true);return saved;}
function ready(opts){return choose(F.fixture('Ace Trainer',opts),'','unban');}
test('CA02f Elite Recruit uses the existing owner choice, tier pool, saved bonus and source inverse',()=>{
 const g=ready(),done=choose(g,'falinks'),bonus=bonuses(done)[0],parent=done.state.pokemonRecords.find(p=>p.name==='Falinks');assert.equal(bonuses(done).length,1);assert.equal(bonus.acquisitionMetadata.classSourceKind,'secondary');
 const forms=require('../team-form-rules');assert.equal(forms.tierIndex(parent.gameCornerMetadata.battleTierLabel),forms.tierIndex(forms.personalNaturalTier(g.state,'b'))+1);assert.ok(forms.tierIndex(bonus.gameCornerMetadata.battleTierLabel)<=forms.tierIndex(forms.gymNaturalTier(g.state)));
 assert.ok(done.state.log[0].item.includes('Fighting Draw'));const d=done.rebrandUndo.at(-1);assert.equal(R.reason(done,d),'');const undo=R.reverse(done,d.id);assert.deepEqual(undo.state,g.state);assert.equal(bonuses(choose(undo,'falinks','replay'))[0].name,bonus.name);
});
test('CA02f Unban, including an actual Fighting species, is not acquisition',()=>{
 const g=F.fixture('Ace Trainer');g.state.globalPokemonRules={machop:{name:'Machop',status:'Banned'}};const options=require('../class-ace-acquisition').options(g.state,'b','unban');assert.ok(options.some(p=>p.name==='Machop'));
 const done=choose(g,options[0].id);assert.equal(done.state.pokemonRecords.length,0);assert.equal(done.fightingDrawReplay,undefined);
});
for(const mode of ['no-copy','expired','suppressed','nonfighter'])test('CA02f Elite Recruit '+mode+' awards no bonus',()=>{
 const g=ready({secondary:mode!=='no-copy'});if(mode==='expired')g.state.doubleMajor.gymKey='Kanto:G2';if(mode==='suppressed')g.state.modifierInstances.push({id:'off',modifierId:'classless-gym',gymKey:'Kanto:G3',status:'active'});
 const species=mode==='nonfighter'?require('../class-ace-acquisition').options(g.state,'b','higher-tier-pokemon').find(p=>!require('pokemon-showdown').Dex.species.get(p.name).types.includes('Fighting')).id:'falinks';assert.equal(bonuses(choose(g,species)).length,0);
});
test('CA02f Elite Recruit denies host choice, invalid tier, stale and forged requests atomically',()=>{
 const g=ready(),body=F.command(g,'falinks'),before=structuredClone(g);assert.equal(R.execute(g,'actor',body).status,403);
 for(const patch of [{expectedVersion:0},{speciesId:'machop'},{sessionId:'fake'}])assert.equal(R.execute(g,'target',{...body,...patch}).ok,false);assert.deepEqual(g,before);
});
test('CA02f Elite Recruit empty legal pool completes shortfall without a phantom award',()=>{
 const g=ready();g.state.pokemonTierOverrides=Object.fromEntries(require('../class-partner-acquisition').options().map(p=>[p.id,{balanceTier:'lc'}]));assert.equal(require('../class-ace-acquisition').options(g.state,'b','higher-tier-pokemon').length,0);
 const done=choose(g,'');assert.equal(done.state.pokemonRecords.length,0);assert.equal(done.fightingDrawReplay,undefined);assert.equal(done.state.classAcquisitions[0].status,'completed');
});
test('CA02f Elite Recruit exhausted bonus pool cannot commit its parent or random cache',()=>{
 const g=ready();g.state.pokemonRecords=require('../class-fighting-draw').pool(g.state,'b').map((p,i)=>({id:'owned-'+i,name:p.name,trainerId:'b',status:'Active',rosterType:'Active'}));const before=structuredClone(g),r=R.execute(g,'target',F.command(g,'falinks'),'now');assert.equal(r.ok,false);assert.match(r.error,/No eligible Fighting Draw/);assert.deepEqual(g,before);
});
test('CA02f Elite Recruit inverse includes payments and actual private parent/bonus dependencies',()=>{
 const g=ready();g.state.modifierInstances.push({id:'bounty',modifierId:'type-bounty',gymKey:'Kanto:G3',status:'active',parameters:{types:['Fighting']}});const done=choose(g,'falinks'),d=done.rebrandUndo.at(-1);assert.ok(done.state.moneyLedger.some(r=>r.sourceType==='type-bounty'));
 for(const p of done.state.pokemonRecords){const used=structuredClone(done);used.serverLockedTeams={slots:[p.id]};assert.match(R.reason(used,d),/team selections/);}
 const changed=structuredClone(done);bonuses(changed)[0].effectBuffs.push({id:'later'});assert.match(R.reason(changed,d),/later changes/);
 const undone=R.reverse(done,d.id);assert.deepEqual(undone.state.players,g.state.players);assert.deepEqual(undone.state.moneyLedger,g.state.moneyLedger);
});

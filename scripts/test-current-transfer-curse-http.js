'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
test('Curse Transfer HTTP: exact saved statuses, Substitute/Presence, authority, retries, snapshot guard and host undo',async()=>{
 const F=require('./token-controller-test-fixture'),server=await F.startTemporaryServer('current-transfer-curse');
 try{
  const req=async(url,body,cookie='')=>{const r=await fetch(server.baseUrl+url,{method:'POST',headers:{'content-type':'application/json',cookie},body:JSON.stringify(body)});return {status:r.status,body:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]||''};};
  const host=await req('/api/users',{loginId:'host',displayName:'Host',password:'test-password',createOnly:true}),owner=await req('/api/users',{loginId:'owner',displayName:'Engineer',password:'test-password',createOnly:true});
  for(const mode of ['success','curse-haze','curse-toxic-orb','curse-iron-ball','curse-silencing','curse-imprison','curse-inverse-candy','substitute','presence','decline','pending-undo','haze-substitute','haze-presence','haze-decline','haze-pending-undo','devolve-success','devolve-substitute','devolve-presence','devolve-decline','devolve-pending-undo']){
   const behavior=mode.replace(/^(haze|devolve)-/,''),id='curse-'+mode;assert.equal((await req('/api/games',{id},host.cookie)).status,201);
   const store=require('../game-record-store').createStore(),file=require('node:path').join(server.dataDir,'games',id+'.json'),g=store.read(file);
   g.state=mode.startsWith('devolve-')?require('./current-transfer-devolve-fixture')().state:require('./current-transfer-curse-fixture')(mode.startsWith('haze-')?'curse-haze':mode.startsWith('curse-')?mode:undefined).state;g.state.players[0].siteUserId=owner.body.user.id;
   if(behavior==='substitute')g.state.lingeringStatuses.push({id:'sub',type:'substitute-attached',status:'active',targetPokemonId:'target',payload:{blocksNextAffectingEffect:true}});
   if(['presence','decline','pending-undo'].includes(behavior))Object.assign(require('./double-major-test-fixture')(g.state,'a','Ace Trainer'),{presence:1,presenceGymKey:'Kanto:G3'});
   g.members=[{userId:host.body.user.id,role:'owner'},{userId:owner.body.user.id,role:'player'}];store.write(file,g);
   const beforePokemon=structuredClone(g.state.pokemonRecords),before=structuredClone(g.state.lingeringStatuses),base='/api/games/'+id,c={command:'current-transfer',playerId:'a',requestId:'move',expectedVersion:g.version,pokemonId:'donor',targetPokemonId:'target',buffId:'curse'};
   assert.equal((await req(base+'/player-teams',c,host.cookie)).status,403);
   const result=await req(base+'/player-teams',c,owner.cookie);assert.equal(result.status,200,JSON.stringify(result.body));assert.equal((await req(base+'/player-teams',c,owner.cookie)).body.duplicate,true);
   let saved=store.read(file);
   if(['presence','decline'].includes(behavior)){
    assert.deepEqual(saved.state.lingeringStatuses,before);const event=saved.state.interactionEvents.find(e=>e.status==='open');
    const choice={playerId:'a',activityId:event.id,requestId:'presence',expectedVersion:saved.version,protect:behavior==='presence',pokemonIds:behavior==='presence'?['target']:[]};
    assert.equal((await req(base+'/presence-choice',choice,host.cookie)).status,403);
    const r=await req(base+'/presence-choice',choice,owner.cookie);assert.equal(r.status,200,JSON.stringify(r.body));assert.equal((await req(base+'/presence-choice',choice,owner.cookie)).body.duplicate,true);saved=store.read(file);
   }
   if(behavior!=='pending-undo'){
    assert.equal(saved.state.currentTransferUses[0].blocked,['presence','substitute'].includes(behavior));
    const forged=structuredClone(saved.state);forged.lingeringStatuses[0].excludedRosterInstanceIds=['target'];
    const bad=await fetch(server.baseUrl+base+'/state',{method:'PUT',headers:{'content-type':'application/json',cookie:host.cookie},body:JSON.stringify({state:forged,expectedVersion:saved.version})});assert.equal(bad.status,409);
   }
   if(mode.startsWith('devolve-')&&behavior!=='pending-undo'){
    const successful=['success','decline'].includes(behavior),forms=require('../team-form-rules');
    assert.equal(forms.committedSpecies(saved.state.pokemonRecords.find(p=>p.id==='donor')),successful?'Raichu':'Pikachu');
    assert.equal(forms.committedSpecies(saved.state.pokemonRecords.find(p=>p.id==='target')),successful?'Magnemite':'Magneton');
    const forged=structuredClone(saved.state);forged.pokemonRecords.find(p=>p.id==='target').temporarySpeciesOverlay={status:'active',speciesName:'Magnezone'};
    const bad=await fetch(server.baseUrl+base+'/state',{method:'PUT',headers:{'content-type':'application/json',cookie:host.cookie},body:JSON.stringify({state:forged,expectedVersion:saved.version})});assert.equal(bad.status,409);
   }
   const view=await (await fetch(server.baseUrl+base+'/state',{headers:{cookie:owner.cookie}})).json();assert.ok(view.privateGameplay);
   saved=store.read(file);const u={command:'undo',decisionId:saved.undoFoundation.decisions.at(-1).id,requestId:'undo',expectedVersion:saved.version};
   assert.equal((await req(base+'/undo',u,owner.cookie)).status,403);const reversed=await req(base+'/undo',u,host.cookie);assert.equal(reversed.status,200,JSON.stringify(reversed.body));
   saved=store.read(file);assert.deepEqual(saved.state.lingeringStatuses,before);if(mode.startsWith('devolve-'))assert.deepEqual(saved.state.pokemonRecords,beforePokemon);assert.equal(saved.state.interactionEvents.filter(e=>e.status==='open').length,0);if(saved.state.doubleMajor)assert.equal(saved.state.doubleMajor.byPlayerId.a.presence,1);
  }
 }finally{await F.stopTemporaryServer(server);}
});

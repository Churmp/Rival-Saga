'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
test('Post-lock Curse Transfer HTTP: exact saved statuses, Substitute/Presence, authority, retries, snapshot guard and host undo',async()=>{
 const F=require('./token-controller-test-fixture'),server=await F.startTemporaryServer('current-transfer-locked');
 try{
  const req=async(url,body,cookie='')=>{const r=await fetch(server.baseUrl+url,{method:'POST',headers:{'content-type':'application/json',cookie},body:JSON.stringify(body)});return {status:r.status,body:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]||''};};
  const host=await req('/api/users',{loginId:'host',displayName:'Host',password:'test-password',createOnly:true}),owner=await req('/api/users',{loginId:'owner',displayName:'Engineer',password:'test-password',createOnly:true});
  for(const mode of ['success','curse-toxic-orb','curse-iron-ball','curse-silencing','curse-imprison','curse-inverse-candy','substitute','presence','decline','pending-undo','haze','devolve','haze-substitute','devolve-substitute','haze-presence','devolve-presence']){
   const repairType=mode.startsWith('haze')?'curse-haze':mode.startsWith('devolve')?'curse-devolve':'',behavior=mode.includes('-')&&repairType?mode.split('-')[1]:mode,id='curse-'+mode;assert.equal((await req('/api/games',{id},host.cookie)).status,201);
   const store=require('../game-record-store').createStore(),file=require('node:path').join(server.dataDir,'games',id+'.json'),g=store.read(file);
   const fixture=repairType?require('./current-transfer-repair-fixture')(repairType,'teamPreview'):require('./current-transfer-locked-fixture')(mode.startsWith('curse-')?mode:undefined,'teamPreview');g.state=fixture.state;g.serverLockedTeams=fixture.serverLockedTeams;g.state.battleTeams['Kanto:G3'].a.lockedSlots[2].setSnapshot.privateMarker='locked-set-secret';g.state.players[0].siteUserId=owner.body.user.id;
   if(behavior==='substitute')g.state.lingeringStatuses.push({id:'sub',type:'substitute-attached',status:'active',targetPokemonId:'target',payload:{blocksNextAffectingEffect:true}});
   if(['presence','decline','pending-undo'].includes(behavior))Object.assign(require('./double-major-test-fixture')(g.state,'a','Ace Trainer'),{presence:1,presenceGymKey:'Kanto:G3'});
   g.members=[{userId:host.body.user.id,role:'owner'},{userId:owner.body.user.id,role:'player'}];store.write(file,g);
   const beforeTeam=structuredClone(g.state.battleTeams),before=structuredClone(g.state.lingeringStatuses),base='/api/games/'+id,c={command:'current-transfer',playerId:'a',requestId:'move',expectedVersion:g.version,pokemonId:'donor',targetPokemonId:'target',buffId:'curse'};
   assert.equal((await req(base+'/player-teams',c,host.cookie)).status,403);
   const result=await req(base+'/player-teams',c,owner.cookie);assert.equal(result.status,200,JSON.stringify(result.body));assert.equal((await req(base+'/player-teams',c,owner.cookie)).body.duplicate,true);
   let saved=store.read(file);
   if(['presence','decline'].includes(behavior)){
    assert.deepEqual(saved.state.lingeringStatuses,before);const event=saved.state.interactionEvents.find(e=>e.status==='open');
    const choice={playerId:'a',activityId:event.id,requestId:'presence',expectedVersion:saved.version,protect:behavior==='presence',pokemonIds:behavior==='presence'?['target']:[]};
    assert.equal((await req(base+'/presence-choice',choice,host.cookie)).status,403);
    const r=await req(base+'/presence-choice',choice,owner.cookie);assert.equal(r.status,200,JSON.stringify(r.body));assert.equal((await req(base+'/presence-choice',choice,owner.cookie)).body.duplicate,true);saved=store.read(file);
   }
   if(mode!=='pending-undo'){
    assert.equal(saved.state.currentTransferUses[0].blocked,['presence','substitute'].includes(behavior));
    const forged=structuredClone(saved.state);forged.lingeringStatuses[0].excludedRosterInstanceIds=['target'];
    const bad=await fetch(server.baseUrl+base+'/state',{method:'PUT',headers:{'content-type':'application/json',cookie:host.cookie},body:JSON.stringify({state:forged,expectedVersion:saved.version})});assert.ok([403,409].includes(bad.status));
   }
   if(mode==='curse-silencing'){
    const moved=saved.state.lingeringStatuses.find(s=>s.currentTransferId),repair=saved.state.teambuilder.setRepairByStatusId[moved.id+':a'],row=repair.affectedBuilds[0];
    const choice={command:'silencing-choice',playerId:'a',sourceStatusId:moved.id,buildId:row.buildId,slotIndex:row.slotIndex,rosterInstanceId:row.rosterInstanceId,moveNames:row.moveNames.slice(0,2),requestId:'choose',expectedVersion:saved.version};
    const chosen=await req(base+'/player-teams',choice,owner.cookie);assert.equal(chosen.status,200,JSON.stringify(chosen.body));saved=store.read(file);
    const inverse=await req(base+'/undo',{command:'undo',decisionId:saved.undoFoundation.decisions.at(-1).id,requestId:'undo-choice',expectedVersion:saved.version},host.cookie);assert.equal(inverse.status,200,JSON.stringify(inverse.body));saved=store.read(file);
   }
   if(repairType&&!['substitute','presence'].includes(behavior)){
    const ids=saved.state.phaseState['Kanto:G3'].battlePhase.revisionWindows.filter(w=>w.status==='open').map(w=>w.id),children=[];
    if(repairType==='curse-haze'){
     const draft=structuredClone(saved.state.teambuilder.buildsByPlayerId.a[0]);draft.slots[1].evs.hp=4;
     const result=await req(base+'/player-drafts',{command:'save-draft',playerId:'a',draft,requestId:'draft-repair',expectedVersion:saved.version},owner.cookie);assert.equal(result.status,200,JSON.stringify(result.body));saved=store.read(file);
    }
    for(const windowId of ids){
     const result=await req(base+'/player-teams',{command:'confirm-revision',playerId:'a',windowId,buildId:'draft',gymId:'Kanto:G3',requestId:windowId,expectedVersion:saved.version},owner.cookie);assert.equal(result.status,200,JSON.stringify(result.body));saved=store.read(file);children.push(saved.undoFoundation.decisions.at(-1).id);
    }
    for(const decisionId of children.reverse()){
     const result=await req(base+'/undo',{command:'undo',decisionId,requestId:'undo-'+decisionId,expectedVersion:saved.version},host.cookie);assert.equal(result.status,200,JSON.stringify(result.body));saved=store.read(file);
    }
   }
   const hostView=await (await fetch(server.baseUrl+base+'/state',{headers:{cookie:host.cookie}})).json();assert.equal(JSON.stringify(hostView).includes('locked-set-secret'),false);
   const view=await (await fetch(server.baseUrl+base+'/state',{headers:{cookie:owner.cookie}})).json();assert.ok(view.privateGameplay);
   saved=store.read(file);const u={command:'undo',decisionId:saved.undoFoundation.decisions.find(d=>d.type==='undoCurrentTransfer'&&!d.parentTransferId).id,requestId:'undo',expectedVersion:saved.version};
   assert.equal((await req(base+'/undo',u,owner.cookie)).status,403);const reversed=await req(base+'/undo',u,host.cookie);assert.equal(reversed.status,200,JSON.stringify(reversed.body));
   saved=store.read(file);assert.deepEqual(saved.state.battleTeams,beforeTeam);assert.deepEqual(saved.state.lingeringStatuses,before);assert.equal(saved.state.interactionEvents.filter(e=>e.status==='open').length,0);if(saved.state.doubleMajor)assert.equal(saved.state.doubleMajor.byPlayerId.a.presence,1);
  }
 }finally{await F.stopTemporaryServer(server);}
});

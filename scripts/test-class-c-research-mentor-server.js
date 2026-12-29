'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {startTemporaryServer,stopTemporaryServer}=require('./token-controller-test-fixture');
test('Professor earned offer persists at 14; owner claim and host undo retain its exact choices',async()=>{
  const server=await startTemporaryServer('class-c-research');
  try{
    async function request(route,body,cookie=''){
      const r=await fetch(server.baseUrl+route,{method:'POST',headers:{'content-type':'application/json',cookie},body:JSON.stringify(body)});
      return {status:r.status,body:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]||''};
    }
    const user=await request('/api/users',{loginId:'c-professor',password:'test-password',createOnly:true});
    assert.equal(user.status,201);
    const stranger=await request('/api/users',{loginId:'c-other',password:'test-password',createOnly:true});
    assert.equal(stranger.status,201);
    const file=path.join(server.dataDir,'games','research-http.json');
    fs.writeFileSync(file,JSON.stringify({id:'research-http',version:1,members:[{userId:'c-professor',role:'owner'},{userId:'c-other',role:'player'}],
      state:{series:'Kanto',gym:3,players:[{id:'p',name:'Professor',siteUserId:'c-professor',trainerClass:'Professor',sagaPoints:14,perks:[]}],
        perkSystem:{highestThresholdAwardedByPlayerId:{p:8}},log:[]}}));
    const route='/api/games/research-http/perk';
    const command={command:'award-earned',playerId:'p',requestId:'earned',expectedVersion:1};
    assert.equal((await request(route,command)).status,401);
    assert.equal((await request(route,command,stranger.cookie)).status,403);
    const earned=await request(route,command,user.cookie);
    assert.equal(earned.status,200,JSON.stringify(earned.body));
    let saved=JSON.parse(fs.readFileSync(file));
    const roll=saved.state.perkSystem.pendingRolls[0];
    assert.equal(roll.sagaPointThreshold,14);
    assert.equal(saved.state.perkSystem.highestThresholdAwardedByPlayerId.p,14);
    assert.equal((await request(route,command,user.cookie)).body.duplicate,true);
    assert.deepEqual(JSON.parse(fs.readFileSync(file)),saved);
    assert.equal((await request(route,{...command,requestId:'stale'},user.cookie)).status,409);
    const claim=await request(route,{command:'claim',playerId:'p',rollId:roll.rollId,perkId:roll.choices[0].perkId,expectedVersion:saved.version,requestId:'claim'},user.cookie);
    assert.equal(claim.status,200,JSON.stringify(claim.body));
    saved=JSON.parse(fs.readFileSync(file));
    assert.equal(saved.state.perkSystem.assignments.length,1);
    const reversed=await request('/api/games/research-http/undo',{command:'undo',decisionId:saved.undoFoundation.decisions[0].id,expectedVersion:saved.version,requestId:'undo'},user.cookie);
    assert.equal(reversed.status,200,JSON.stringify(reversed.body));
    const restored=JSON.parse(fs.readFileSync(file));
    assert.equal(restored.state.perkSystem.assignments.length,0);
    assert.equal(restored.state.perkSystem.highestThresholdAwardedByPlayerId.p,14);
    assert.deepEqual(restored.state.perkSystem.pendingRolls[0],roll);
  }finally{await stopTemporaryServer(server);}
});

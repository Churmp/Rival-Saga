'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fixture=require('./burn-payout-fixture');
const command=(g,choice='report',extra={})=>({command:'burn-payout',choice,playerId:'a',speciesKeys:['meganium','bayleef'],requestId:choice,expectedVersion:g.version,...extra});
test('Battle report targets stay private across full and compact reads and ordinary saves',async()=>{
  const F=require('./token-controller-test-fixture'),server=await F.startTemporaryServer('reports-http');
  try{
    const request=async(path,cookie,body,compact=false)=>{
      const response=await fetch(server.baseUrl+'/api/'+path,{method:!body?'GET':path.endsWith('/state')?'PUT':'POST',
        headers:{cookie,'content-type':'application/json',accept:compact?'application/vnd.rival-saga.lossless+json':'application/json'},
        body:body&&JSON.stringify(body)});
      const raw=await response.text();
      assert.ok(response.ok,path+' '+raw.slice(0,250));
      if(compact)assert.equal(response.headers.get('x-saga-encoding'),'lossless-v1');
      return {data:compact?require('../game-storage-codec').parse(raw):JSON.parse(raw),cookie:response.headers.get('set-cookie')?.split(';')[0]};
    };
    const members=[],users={};
    for(const [loginId,role] of [['host','owner'],['trainer','player'],['rival','player'],['viewer','spectator']]){
      const account=await request('users','',{loginId,displayName:loginId,password:'test-password',createOnly:true});
      users[loginId]=account.cookie;
      members.push({userId:account.data.user.id,role});
    }
    for(const field of ['burnPayout','paralysisBounty','castformForecast']){
      const id=field.toLowerCase(),url='games/'+id;
      await request('games',users.host,{id});
      const store=require('../game-record-store').createStore(),file=require('node:path').join(server.dataDir,'games',id+'.json');
      const f=field==='paralysisBounty'?require('./paralysis-bounty-fixture')():fixture();
      const {state,battlePreparationReceipts,latestCompletedBattleTargets}=f;
      state.transactions||=[];
      const g={...store.read(file),members,state,battlePreparationReceipts,latestCompletedBattleTargets};
      state.players[0].siteUserId=members[1].userId;
      state.players[1].siteUserId=members[2].userId;
      let cmd={choice:'report',playerId:'a',requestId:'report',expectedVersion:g.version};
      if(field==='paralysisBounty')cmd={...cmd,command:'paralysis-bounty',pokemonIds:['rival']};
      if(field==='castformForecast'){
        state.players[0].trainerClass=state.classStateByPlayerId.a.className='Parasol Lady';
        state.pokemonRecords.push({id:'cast',name:'Castform',trainerId:'a',status:'Active',rosterType:'Active'});
        const {instanceId,sourceId,battles}=require('../class-castform-forecast').context(g,'a');
        cmd={...cmd,command:'castform-forecast',instanceId,sourceId,pokemonId:'cast',observations:[{battleId:battles[0].id,weather:'raindance'}]};
      }
      if(field==='burnPayout')cmd=command(g,'report',{speciesKeys:['meganium']});
      store.write(file,g);
      const result=await request(url+'/player-teams',users.trainer,cmd);
      const key=field+'Reports',saved=store.read(file),reports=saved.state[key]||saved[key];
      assert.equal(reports[0].status,'pending');
      assert.ok(!JSON.stringify(result.data).includes('"'+key+'"'));
      for(const compact of [false,true]){
        for(const role of ['rival','viewer','trainer','host']){
          const {data}=await request(url+'/state',users[role],undefined,compact);
          assert.ok(!Object.hasOwn(data.state,key));
          assert.match(data.state.log[0].item,/submitted for review/);
          const view=data.privateGameplay[field];
          assert.equal(view?.choices?.length||0,0);
          const status=data.privateGameplay.effectStatus.byPlayer.find(p=>p.playerId==='a')?.rows.find(r=>r.key.endsWith('.'+cmd.command));
          if(role==='trainer'){
            assert.equal(status.status,'waiting');
            assert.match(status.reason,/Waiting for host review/);
          }else assert.equal(status,undefined);
          if(role==='host')assert.equal(view.reports[0].id,reports[0].id);
          if(role==='rival'||role==='viewer')assert.equal(view?.reports?.length||0,0);
        }
      }
      const {data}=await request(url+'/state',users.host);
      await request(url+'/state',users.host,{state:data.state,expectedVersion:data.version});
      const after=store.read(file);
      assert.deepEqual(after.state[key]||after[key],reports);
    }
  }finally{await F.stopTemporaryServer(server);}
});
test('HTTP owner/host separation, private choices, save guards, phase gate and durable correction',async()=>{
 const F=require('./token-controller-test-fixture'),server=await F.startTemporaryServer('burn-http');try{
  const req=async(url,body,cookie='',method=body?'POST':'GET')=>{const r=await fetch(server.baseUrl+url,{method,headers:{'content-type':'application/json',cookie},body:body?JSON.stringify(body):undefined});return {status:r.status,body:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]||''};};
  const host=await req('/api/users',{loginId:'host',displayName:'Host',password:'test-password',createOnly:true}),owner=await req('/api/users',{loginId:'owner',displayName:'Owner',password:'test-password',createOnly:true});
  const created=await req('/api/games',{id:'burn-http'},host.cookie);assert.equal(created.status,201);
  const store=require('../game-record-store').createStore(),file=require('node:path').join(server.dataDir,'games','burn-http.json'),g=store.read(file),f=fixture();
  Object.assign(g,{state:f.state,battlePreparationReceipts:f.battlePreparationReceipts,latestCompletedBattleTargets:f.latestCompletedBattleTargets,members:[{userId:host.body.user.id,role:'owner'},{userId:owner.body.user.id,role:'player'}]});g.state.players[0].siteUserId=owner.body.user.id;store.write(file,g);
  const endpoint='/api/games/burn-http/player-teams',c=command(g);
  assert.equal((await req(endpoint,c,host.cookie)).status,403);assert.equal((await req(endpoint,c)).status,401);
  const r=await req(endpoint,c,owner.cookie);assert.equal(r.status,200,JSON.stringify(r.body));assert.equal((await req(endpoint,c,owner.cookie)).body.duplicate,true);
  let saved=store.read(file);const report=saved.state.burnPayoutReports[0];
  const forged=structuredClone(saved.state);forged.burnPayoutReports=[];
  assert.match((await req('/api/games/burn-http/state',{state:forged,expectedVersion:saved.version},host.cookie,'PUT')).body.error,/Burn Payout/);
  const advance=structuredClone(saved.state);advance.phaseState['Kanto:G3'].currentPhase='shop';
  assert.match((await req('/api/games/burn-http/state',{state:advance,expectedVersion:saved.version},host.cookie,'PUT')).body.error,/Burn Payout/);
  const confirm=command(saved,'confirm',{reportId:report.id});assert.equal((await req(endpoint,confirm,owner.cookie)).status,403);
  assert.equal((await req(endpoint,confirm,host.cookie)).status,200);saved=store.read(file);assert.equal(saved.state.players[0].balance,5400);
  const d=saved.undoFoundation.decisions.at(-1),undo={command:'undo',decisionId:d.id,requestId:'undo',expectedVersion:saved.version};
  assert.equal((await req('/api/games/burn-http/undo',undo,owner.cookie)).status,403);
  const undone=await req('/api/games/burn-http/undo',undo,host.cookie);assert.equal(undone.status,200,JSON.stringify(undone.body));
  saved=store.read(file);assert.equal(saved.state.players[0].balance,5000);assert.equal(saved.state.burnPayoutReports[0].status,'pending');
 }finally{await F.stopTemporaryServer(server);}
});

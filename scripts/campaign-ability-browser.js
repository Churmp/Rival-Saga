'use strict';

const assert=require('node:assert/strict');
const path=require('node:path');
const {fixture,role,gymId,add}=require('./ability-hex-fixture');
const priority=require('../referee-priority');

module.exports=async function play({server,CdpClient,agendaDebugEndpoint,waitForJson,evaluate,delay,presence=false,correction=false}){
  const id=correction?'sync-hex':presence?'campaign-presence':'campaign-abilities',url=server.baseUrl+'/api/games/'+id;
  const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',id+'.json');
  const read=()=>store.read(file);
  const browser=new CdpClient((await waitForJson(agendaDebugEndpoint+'/json/version')).webSocketDebuggerUrl);
  await browser.open();
  const claims=[],passes=[],contexts=[],clients=new Map(),errors=[],cookies={},users={},responses=[];
  const trainers=['host','third','ninja','aroma','fifth'];
  const seats=[...trainers,'spectator'];
  const view=(seat,code)=>evaluate(code,15000,clients.get(seat));
  const root=()=>read().state.interactionEvents.find(e=>e.payload?.classAbility==='ability-hex');
  const show="state.liveRefereeCollapsed=false;liveRefereeSetScreen('play');renderLiveRefereePanel()";
  const button=selector=>'document.querySelector('+JSON.stringify(selector)+')';
  async function until(check,label){
    const end=Date.now()+12000;
    while(Date.now()<end){
      assert.deepEqual(errors,[]);
      if(await check())return;
      await delay(80);
    }
    const e=root();
    const status=await Promise.all([...clients.keys()].map(seat=>view(seat,
      "[siteShellState.authenticatedUserId,backendSync.version,backendSync.saveStatus,document.querySelector('#liveRefereePanel')?.innerText?.slice(0,170)]")));
    assert.fail(label+' '+JSON.stringify([e?.status,e?.responses?.map(r=>r.tokenName||r.type),status]));
  }
  async function click(seat,selector){
    const el=button(selector);
    await until(()=>view(seat,'!!'+el+'&&!'+el+'.disabled'),seat+' '+selector);
    await view(seat,el+'.click()');
  }
  async function reconnect(seat){
    const tab=clients.get(seat),loaded=tab.once('Page.loadEventFired',60000);
    await tab.send('Page.navigate',{url:server.baseUrl+'/?view=game&game='+id+'&page=battlePhase'});
    await loaded;
    await until(()=>view(seat,"typeof state==='object'&&state.testMarker==='"+id+"'&&backendSync.hydrated"),'rejoin '+seat);
    assert.equal(await view(seat,'siteShellState.authenticatedUserId'),users[seat]);
    await view(seat,show);
  }
  async function delivered(){
    const revision=read().version;
    await until(async()=> (await Promise.all(seats.map(seat=>view(seat,'backendSync.version>='+revision)))).every(Boolean),'delivery '+revision);
  }
  function contestPass({activityId,promptId,expectedVersion},playerId){
    const body={activityId,promptId,expectedVersion,playerId,requestId:'contest-'+expectedVersion+'-'+playerId};
    return view(playerId,`fetch(${JSON.stringify(url+'/referee/pass')},{
      method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(${JSON.stringify(body)})
    }).then(r=>r.status)`);
  }
  async function checkPublicState(){
    const snapshot=s=>[s.players.map(p=>[p.id,p.balance]),s.pokemonRecords.filter(p=>p.id.startsWith('donor')).map(p=>[p.id,p.status,p.trainerId]).sort()];
    const expected=snapshot(read().state);
    for(const seat of seats)assert.deepEqual(await view(seat,'('+snapshot+')(state)'),expected,seat+' public state');
  }
  async function post(seat,route,body,status){
    const response=await fetch(url+'/'+route,{method:'POST',headers:{cookie:cookies[seat],'content-type':'application/json'},body:JSON.stringify(body)});
    const result=await response.json();
    assert.equal(response.status,status,result.error||route);
    return result;
  }
  async function paidResponseChain(){
    const escape='[data-emergency-escape="emergency-escape-immunity"]';
    for(const seat of seats){
      assert.equal(await view(seat,'!!'+button(escape)),seat==='ninja',seat+' sees Emergency Escape');
    }
    await reconnect('ninja');
    // Delay the paid response's state read until Brick Break has reached
    // the defending player through their live connection.
    const defender=clients.get('ninja');
    const waiting=defender.once('Fetch.requestPaused',15000);
    await defender.send('Fetch.enable',{patterns:[{urlPattern:url+'/state',requestStage:'Response'}]});
    await click('ninja',escape);
    await until(()=>responses.length===1&&root().responses.length===1,'paid defense');
    const held=await waiting;
    defender.on('Fetch.requestPaused',e=>void defender.send('Fetch.continueRequest',{requestId:e.requestId}));
    const paid=read(),defense=responses[0];
    await until(()=>view('third','backendSync.version==='+paid.version),'payment delivered to attacker');
    assert.equal(paid.state.players[0].balance,5500);
    assert.ok((await post('ninja','referee/respond',defense,200)).duplicate);
    await post('ninja','referee/respond',{...defense,requestId:'late',paymentSource:'emergency-escape-teleport'},409);
    await post('spectator','referee/respond',{...defense,requestId:'forged',expectedVersion:paid.version},403);
    assert.equal(read().version,paid.version);
    for(const [seat,name] of [['third','Brick Break'],['ninja','Counterspell']]){
      const count=responses.length;
      await click(seat,'[data-live-referee-effect-pick="'+name+'"]');
      await click(seat,'[data-live-referee-effect-submit]');
      await until(()=>responses.length===count+1&&root().responses.length===count+1,name);
      await delivered();
      if(name==='Brick Break'){
        await defender.send('Fetch.continueRequest',{requestId:held.requestId});
        await until(()=>view('ninja','!refereeCommandFlights.size'),'paid defense completed');
        await defender.send('Fetch.disable');
        assert.deepEqual(errors,[]);
        assert.equal(await view('ninja',"state.players.find(p=>p.id==='ninja').balance"),5500);
        assert.equal(await view('ninja',"Object.keys(sessionStorage).some(k=>k.startsWith('rival-saga:referee-request:')&&sessionStorage[k].includes("+JSON.stringify(defense.requestId)+"))"),false);
      }
    }
  }
  try{
    for(const seat of seats){
      const signup=await fetch(server.baseUrl+'/api/users',{method:'POST',headers:{'content-type':'application/json'},
        body:JSON.stringify({loginId:id+'-'+seat,password:'slot-password',createOnly:true})});
      assert.ok(signup.ok);
      users[seat]=(await signup.json()).user.id;
      cookies[seat]=signup.headers.get('set-cookie').split(';')[0];
      const {browserContextId}=await browser.send('Target.createBrowserContext');
      contexts.push(browserContextId);
      const {targetId}=await browser.send('Target.createTarget',{url:'about:blank',browserContextId});
      const target=(await waitForJson(agendaDebugEndpoint+'/json/list')).find(row=>row.id===targetId);
      const client=new CdpClient(target.webSocketDebuggerUrl);
      clients.set(seat,client);
      await client.open();
      client.on('Runtime.exceptionThrown',e=>errors.push(e.exceptionDetails.exception?.description||e.exceptionDetails.text));
      client.on('Runtime.consoleAPICalled',e=>{if(e.type==='error')errors.push(e.args.map(a=>a.value||a.description).join(' '));});
      client.on('Page.javascriptDialogOpening',e=>{
        errors.push(seat+' '+e.message);
        client.send('Page.handleJavaScriptDialog',{accept:false}).catch(()=>{});
      });
      client.on('Network.requestWillBeSent',e=>{
        if(e.request.url===url+'/roster'){
          const command=JSON.parse(e.request.postData);
          if(command.choice==='claim')claims.push(command);
        }
        if(e.request.url===url+'/referee/pass')passes.push(JSON.parse(e.request.postData));
        if(e.request.url===url+'/referee/respond')responses.push(JSON.parse(e.request.postData));
      });
      for(const domain of ['Page','Runtime','Network'])await client.send(domain+'.enable');
      const [name,value]=cookies[seat].split('=');
      await client.send('Network.setCookie',{name,value,url:server.baseUrl});
    }
    const created=await fetch(server.baseUrl+'/api/games',{method:'POST',headers:{cookie:cookies.host,'content-type':'application/json'},
      body:JSON.stringify({id,name:'Ability interaction rehearsal',members:seats.slice(1).map(seat=>({userId:users[seat],role:seat==='spectator'?'spectator':'player'}))})});
    assert.equal(created.status,201);
    const game=read(),s=fixture().state;
    s.testMarker=id;
    for(const [playerId,name,trainerClass] of [['host','Jordan','Ranger'],['fifth','Casey',correction?'Blackbelt':'Breeder']]){
      const pokemonRecordId=playerId+'-mon';
      const instanceId=playerId+'-class';
      s.players.push({id:playerId,name,balance:10000,inventory:[],trainerClass,trainerClassInstanceId:instanceId});
      s.classStateByPlayerId[playerId]={className:trainerClass,instanceId};
      add(s,pokemonRecordId,playerId,'Pikachu');
      const slot={...structuredClone(s.battleTeams[gymId].third.lockedSlots[0]),pokemonRecordId,setSnapshot:{item:''}};
      s.battleTeams[gymId][playerId]={playerId,gymId,locked:true,selected:[pokemonRecordId],lockedSlots:[slot]};
      s.teambuilder.activeBuildByPlayerId[playerId]=playerId;
      s.teambuilder.buildsByPlayerId[playerId]=[{id:playerId,playerId,series:s.series,gym:s.gym,slots:[{pokemonRecordId,moves:[]}]}];
    }
    s.gymResults=[{series:s.series,gym:2,placements:['third','ninja','aroma','host','fifth'].map((playerId,i)=>({playerId,rank:i+1}))}];
    for(const p of s.players)p.siteUserId=users[p.id];
    s.players[0].balance=10000;
    s.players[0].inventory.push({id:'counter',type:'TOKEN',name:'Counterspell',tokenDefinitionId:'counterspell'});
    s.players[2].inventory.push({id:'brick',type:'TOKEN',name:'Brick Break',tokenDefinitionId:'brick-break'});
    if(presence){
      role(s,'aroma','Ace Trainer');
      Object.assign(s.classStateByPlayerId.aroma,{presenceGymKey:gymId,presence:2});
      s.players[0].inventory.push({id:'block',type:'TOKEN',name:'Immunity',tokenDefinitionId:'immunity'});
      s.lingeringStatuses.push({id:'mark',type:'class-cursed-mark',status:'active',series:s.series,gym:2,durationGyms:3,
        sourceEffectId:'earlier',sourcePlayerId:'third',sourceClassInstanceId:s.classStateByPlayerId.third.instanceId,targetPlayerId:'ninja',targetPokemonId:'n-1'});
    }else{
      role(s,'ninja','Mystic');
      require('../token-control-effects').resolveSubstitutePlacement(s,{targetPokemonId:'a-1'},{series:s.series,gym:3,makeId:()=>'shield'});
    }
    Object.assign(game,{state:s,serverLockedTeams:{[gymId]:s.players.map(p=>p.id)},battlePreparationReceipts:[]});
    store.write(file,game);
    // Expand the minimal command fixture with the host's persisted defaults
    // before opening other sessions. Preserve the private, locked sets.
    await reconnect('host');
    const defaults=await view('host','createPersistableStateSnapshot(state)');
    await clients.get('host').send('Page.navigate',{url:'about:blank'});
    await until(()=>view('host',"location.href==='about:blank'"),'end fixture setup');
    store.write(file,{...game,state:{...defaults,players:s.players,battleTeams:s.battleTeams,teambuilder:s.teambuilder,testMarker:id}});
    await Promise.all(seats.map(reconnect));
    const initial=read();
    const resources=g=>g.state.players.map(p=>[p.id,p.balance,p.inventory.map(row=>row.id).sort()]);
    await click('third','[data-hex-open]');
    await until(()=>view('third',"document.querySelectorAll('[data-hex-material]').length===3"),'three release choices');
    await view('third',`(()=>{
      const field=document.querySelector('[data-hex-species]');field.value='Meganium';field.dispatchEvent(new Event('input',{bubbles:true}));
      const ability=document.querySelector('[data-hex-ability]');ability.value='Stall';ability.dispatchEvent(new Event('change',{bubbles:true}));
      document.querySelectorAll('[data-hex-material]').forEach(box=>box.click());
    })()`);
    await click('third','[data-hex-confirm]');
    if(!correction){
      for(let i=0;i<3;i++){
        const choice=()=>read().state.interactionEvents.find(e=>e.sourceType==='rescue-shelter-choice'&&e.status==='open');
        await until(()=>choice()?.payload.pokemonId==='donor'+i,'shelter '+i);
        await delivered();
        if(i===1)await reconnect('fifth');
        // A command acknowledgement can advance the version before the
        // previous donor's buttons have been replaced on the owner's tab.
        const eventId=choice().id;
        await until(async()=> (await Promise.all(seats.map(seat=>view(seat,
          'getCurrentLivePrompt().currentPendingEventId')))).every(id=>id===eventId),'shelter prompt '+i);
        for(const seat of seats)assert.equal(await view(seat,'!!'+button('[data-shelter-response="claim"]')),seat==='fifth',seat+' shelter access');
        if(presence&&i===1){
          const before=read();
          const claim={command:'shelter-response',choice:'claim',activityId:choice().id,expectedVersion:before.version};
          await Promise.all(trainers.map(playerId=>playerId==='fifth'
            ?click(playerId,'[data-shelter-response="claim"]')
            :post(playerId,'roster',{...claim,playerId,requestId:'compete-'+playerId},409)));
          await until(()=>claims.length===1&&read().state.pokemonRecords.some(p=>p.id==='donor1'&&p.trainerId==='fifth'),'second donor rescued');
          await delivered();
          const rescued=read();
          assert.equal(root(),undefined);
          assert.deepEqual(rescued.state.pokemonRecords.filter(p=>p.status==='Released').map(p=>p.id).sort(),['donor0','donor2']);
          assert.ok((await post('fifth','roster',claims[0],200)).duplicate);
          await post('fifth','roster',{...claims[0],choice:'pass',requestId:'late-pass'},409);
          assert.equal(read().version,rescued.version);
          await checkPublicState();
          const available=g=>g.undoFoundation.decisions.filter(d=>d.status==='available');
          const added=available(rescued).filter(d=>!available(before).some(old=>old.id===d.id));
          for(const decision of added.reverse()){
            await post('host','undo',{command:'undo',decisionId:decision.id,expectedVersion:read().version,requestId:'undo-'+decision.id},200);
          }
          await delivered();
          assert.equal(choice()?.id,claim.activityId);
          assert.deepEqual(read().state.pokemonRecords,before.state.pokemonRecords);
          await checkPublicState();
          await reconnect('fifth');
        }
        await click('fifth','[data-shelter-response="pass"][data-shelter-event="'+eventId+'"]');
        await until(()=>choice()?.id!==eventId,'shelter pass '+i);
      }
    }
    await until(()=>root()?.status==='open','Ability Hex declared');
    await delivered();
    const activityId=root().id;
    assert.equal(await view('ninja','!!'+button('[data-live-referee-effect-pick="Counterspell"]')),false);
    if(correction){
      const promptId=priority.currentInteractionPromptStep(root()).id;
      const defense={activityId,promptId,playerId:'ninja',expectedVersion:read().version};
      // Two devices spend the same opportunity while the owner's feed is down.
      await view('ninja','backendSync.eventSource.close()');
      const options=['immunity','teleport'].map(key=>({...defense,requestId:'race-'+key,paymentSource:'emergency-escape-'+key}));
      const endpoint=url+'/referee/respond';
      const [results,...otherSeats]=await Promise.all([Promise.all(options.map(body=>fetch(endpoint,{method:'POST',
        headers:{cookie:cookies.ninja,'content-type':'application/json'},body:JSON.stringify(body)}))),
        ...trainers.filter(id=>id!==defense.playerId).map(id=>contestPass(defense,id))]);
      assert.deepEqual(otherSeats,[409,409,409,409]);
      assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
      const winner=results.findIndex(r=>r.ok);
      const paid=read();
      assert.equal(root().responses.length,1);
      assert.equal(paid.state.players[0].balance,winner===0?5500:8250);
      assert.ok((await post('ninja','referee/respond',options[winner],200)).duplicate);
      await reconnect('ninja');
      await delivered();
      assert.equal(await view('ninja',"state.players.find(p=>p.id==='ninja').balance"),paid.state.players[0].balance);
      await checkPublicState();
      const decision=paid.undoFoundation.decisions.findLast(d=>d.status==='available');
      const undo={command:'undo',decisionId:decision.id,expectedVersion:paid.version,requestId:'restore-paid'};
      await view('third','backendSync.eventSource.close()');
      await post('host','undo',undo,200);
      const corrected=read();
      assert.equal(corrected.state.players[0].balance,10000);
      assert.equal(root().responses.length,0);
      await post('ninja','referee/respond',options[1-winner],409);
      await reconnect('third');
      await delivered();
      assert.equal(read().version,corrected.version);
      assert.equal(await view('ninja',"state.players.find(p=>p.id==='ninja').balance"),10000);
      assert.ok(await view('ninja',"!!document.querySelector('[data-emergency-escape=emergency-escape-immunity]')"));
      const defender=clients.get('ninja');
      const stalled=defender.once('Fetch.requestPaused',15000);
      await defender.send('Fetch.enable',{patterns:[{urlPattern:endpoint,requestStage:'Request'}]});
      const late=view('ninja',"sendRefereeCommand('respond',"+JSON.stringify({...defense,paymentSource:'emergency-escape-immunity'})+").then(()=>null,e=>[e.status,e.message])");
      const held=await stalled;
      const original=corrected.undoFoundation.decisions.findLast(d=>d.status==='available');
      assert.equal(original.type,'undoAbilityHex');
      await post('host','undo',{command:'undo',decisionId:original.id,expectedVersion:corrected.version,requestId:'remove-hex'},200);
      await delivered();
      const rolledBack=read();
      await defender.send('Fetch.continueRequest',{requestId:held.requestId});
      await defender.send('Fetch.disable');
      const rejected=await late;
      assert.equal(rejected[0],409);
      assert.match(rejected[1],/interaction is no longer available/i);
      assert.equal(await view('ninja',"state.players.find(p=>p.id==='ninja').balance"),10000);
      assert.equal(read().version,rolledBack.version);
      assert.equal(root(),undefined);
      await checkPublicState();
      assert.deepEqual(resources(rolledBack),resources(initial));
      assert.deepEqual(errors,[]);
      return;
    }
    if(presence)assert.ok(await view('ninja','!!'+button('[data-live-referee-effect-pick="Immunity"]')));
    else await paidResponseChain();
    await reconnect('aroma');
    let rounds=0;
    for(let i=0;i<trainers.length&&root().status==='open';i++){
      const g=read(),e=root(),step=priority.currentInteractionPromptStep(e);
      const order=priority.ensureInteractionPromptPriority(e,step,g.state);
      const seat=order.currentPriorityPlayerId;
      if(!seat)break;
      rounds++;
      const replies=await Promise.all(trainers.map(id=>id===seat
        ?click(seat,'[data-live-referee-no-response]')
        :contestPass({activityId,promptId:step.id,expectedVersion:g.version},id)));
      assert.deepEqual(replies,trainers.map(id=>id===seat?undefined:409),'only the priority seat may pass');

      await until(()=>read().version>g.version,'pass from '+seat);
      const accepted=passes.find(c=>c.playerId===seat&&c.expectedVersion===g.version);
      assert.ok(accepted,seat+' submitted a pass');
      assert.ok((await post(seat,'referee/pass',accepted,200)).duplicate);
      await delivered();
    }
    assert.ok(rounds>0,"contested at least one pass");
    if(presence){
      await until(()=>root().payload.presencePending,'Presence offered');
      await delivered();
      await reconnect('aroma');
      for(const seat of seats){
        assert.equal(await view(seat,"document.querySelectorAll('[data-presence-pokemon]').length"),seat==='aroma'?2:0,seat);
      }
      await click('aroma','[data-presence-pokemon="a-1"]');
      await click('aroma','[data-presence-choice][data-protect="true"]');
    }
    await until(()=>root().status!=='open','automatic resolution');
    await delivered();
    assert.equal(root().resolution,'resolved');
    const resolved=read();
    await checkPublicState();
    if(!presence){
      const [immunity,brick,counter]=root().responses;
      assert.deepEqual([immunity,brick,counter].map(r=>[r.tokenName,r.resolutionStatus]),
        [['Immunity','negated'],['Brick Break','resolved'],['Counterspell','resolved']]);
      const [mystic,,caster]=resolved.state.players;
      assert.equal(mystic.balance,5500);
      const tokens=p=>p.inventory.filter(i=>i.type==='TOKEN');
      assert.deepEqual(tokens(mystic).map(i=>[i.id,i.tokenRuntimeState.cooldownGyms]),[[immunity.tokenId,1]]);
      assert.deepEqual(tokens(caster).map(i=>[i.name,i.tokenRuntimeState.kind,i.tokenRuntimeState.sourceTokenId]),
        [['Immunity','temporaryCopy',immunity.tokenId]]);
    }else{
      assert.equal(resolved.state.classStateByPlayerId.aroma.presence,1);
      assert.deepEqual(resources(resolved),resources(initial));
      const windows=resolved.state.phaseState[gymId].battlePhase.revisionWindows;
      assert.deepEqual(windows.map(w=>w.affectedPokemonRecordId).sort(),['a-2','n-1']);
      assert.equal(resolved.state.battleTeams[gymId].ninja.lockedSlots[0].setSnapshot.ability,'Stall');
    }
    const statuses=resolved.state.lingeringStatuses;
    const hex=statuses.find(row=>row.type==='curse-ability-hex').payload;
    assert.equal(hex.sourceEffectId,activityId);
    assert.equal(hex.forcedAbility,'Stall');
    assert.deepEqual(hex.affectedRosterInstanceIds.slice().sort(),['a-2','bench']);
    assert.deepEqual(hex.excludedRosterInstanceIds,['a-1']);
    if(!presence){
      assert.equal(statuses.find(row=>row.type==='substitute-attached').status,'consumed');
      assert.equal(statuses.find(row=>row.type==='class-cursed-mark').targetPokemonId,'a-1');
    }
    const released=g=>g.state.pokemonRecords.filter(p=>p.status==='Released').map(p=>p.id).sort();
    assert.deepEqual(released(resolved),['donor0','donor1','donor2']);
    await reconnect('ninja');
    assert.equal(await view('ninja',"state.players.find(p=>p.id==='ninja').balance"),presence?10000:5500);
    assert.equal(await view('ninja',"state.lingeringStatuses.find(r=>r.type==='curse-ability-hex').payload.forcedAbility"),'Stall');
    const decisions=resolved.undoFoundation.decisions.filter(d=>d.status==='available').reverse();
    const hexDecision=decisions.find(d=>d.type==='undoAbilityHex');
    assert.ok(hexDecision);
    assert.equal(resolved.undoFoundation.decisions.filter(d=>d.id===hexDecision.id).length,1);
    await post('third','undo',{command:'undo',decisionId:decisions[0].id,requestId:'unauthorized',expectedVersion:resolved.version},403);
    for(const decision of decisions){
      await view('host',"sendUndoCommand('undo',"+JSON.stringify(decision.id)+")");
      await until(()=>read().undoFoundation.decisions.find(d=>d.id===decision.id)?.status==='undone','undo '+decision.type);
      await delivered();
    }
    await reconnect('third');
    const restored=read();
    await checkPublicState();
    assert.equal(root(),undefined);
    assert.deepEqual(resources(restored),resources(initial));
    assert.deepEqual(restored.state.lingeringStatuses,initial.state.lingeringStatuses);
    assert.deepEqual(released(restored),released(initial));
    if(presence)assert.equal(restored.state.classStateByPlayerId.aroma.presence,2);
    assert.deepEqual(restored.state.battleTeams[gymId],initial.state.battleTeams[gymId]);
    assert.deepEqual(restored.state.phaseState[gymId].battlePhase.revisionWindows||[],[]);
    assert.equal(await view('third',"state.players.find(p=>p.id==='third').inventory.filter(i=>i.id==='brick').length"),1);
    assert.deepEqual(errors,[]);
  }finally{
    for(const client of clients.values())await client.close();
    for(const browserContextId of contexts)await browser.send('Target.disposeBrowserContext',{browserContextId});
    await browser.close();
  }
};

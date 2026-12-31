'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { setTimeout: delay } = require('node:timers/promises');
const test = require('node:test');
const { controlStateFixture, startTemporaryServer, stopTemporaryServer } = require('./token-controller-test-fixture');
const { seed } = require('./class-d-payout-fixture');

async function until(check, description) {
  const deadline = Date.now() + 20000;
  while (Date.now() < deadline) {
    const value = await check();
    if (value) return value;
    await delay(100);
  }
  throw Error('Timed out waiting for ' + description);
}

test('Class D browser verifies reports, awards, protection and Activity Log corrections', async t => {
  const server = await startTemporaryServer('class-d-browser');
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'rival-saga-class-d-'));
  let chromium, socket, stopChromium;
  const errors = [];
  try {
    const browsers = [
      'C:/Program Files/Google/Chrome/Application/chrome.exe',
      'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
      'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
      'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe'
    ];
    const executable = process.env.RIVAL_SAGA_TEST_BROWSER || browsers.find(file => fs.existsSync(file));
    assert.ok(executable, 'Chromium is available');
    const listener = net.createServer();
    await new Promise((resolve, reject) => listener.listen(0, '127.0.0.1', resolve).once('error', reject));
    const port = listener.address().port;
    await new Promise(resolve => listener.close(resolve));
    chromium = spawn(executable, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`,
      '--no-first-run', '--no-default-browser-check', '--disable-gpu', '--window-size=1440,1000', 'about:blank'],
    { stdio: 'ignore', windowsHide: true });
    const tab = await until(async () => {
      try {
        const response = await fetch(`http://127.0.0.1:${port}/json/new?about:blank`,{method:'PUT'});
        return response.ok && await response.json();
      } catch {
        return null;
      }
    }, 'Chromium debugging tab');
    socket = new WebSocket(tab.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      socket.addEventListener('open', resolve, { once: true });
      socket.addEventListener('error', reject, { once: true });
    });
    const pending = new Map(),rewardTraffic=[];
    let sequence = 0,declineSanctuary=false;
    socket.addEventListener('message', event => {
      const message = JSON.parse(event.data);
      if(message.method==='Network.requestWillBeSent'&&message.params.request.url.endsWith('/victory-road')&&message.params.request.method==='POST')rewardTraffic.push(message.params.request.postData);
      if(message.method==='Network.responseReceived'&&message.params.response.url.endsWith('/victory-road'))rewardTraffic.push({status:message.params.response.status,id:message.params.requestId});
      if (message.id) {
        pending.get(message.id)?.(message);
        return;
      }
      if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails);
      if (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error')
        errors.push(message.params.args.map(arg => arg.value || arg.description).join(' '));
      if (message.method === 'Page.javascriptDialogOpening') {
        if (message.params.type !== 'confirm') errors.push(message.params.message);
        void call('Page.handleJavaScriptDialog', { accept: !(declineSanctuary&&/Sanctuary/.test(message.params.message)) });
      }
    });
    function call(method, params = {}) {
      return new Promise((resolve, reject) => {
        const id = ++sequence;
        const timeout = setTimeout(() => { pending.delete(id); reject(Error('No response to ' + method)); }, 15000);
        pending.set(id, message => {
          pending.delete(id);
          clearTimeout(timeout);
          if (message.error) reject(Error(JSON.stringify(message.error)));
          else resolve(message.result);
        });
        socket.send(JSON.stringify({ id, method, params }));
      });
    }
    stopChromium = () => call('Browser.close').catch(() => {});
    async function evaluate(expression) {
      const result = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      assert.ok(!result.exceptionDetails, JSON.stringify(result.exceptionDetails));
      return result.result.value;
    }
    const waitFor = expression => until(() => evaluate(expression), expression);
    const click = selector => evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`);
    const showReferee = () => evaluate("state.liveRefereeCollapsed=false;liveRefereeSetScreen('play');renderLiveRefereePanel()");
    await call('Browser.getVersion');
    await call('Page.enable');
    await call('Runtime.enable');

    const id = 'class-d-browser';
    const { host, owner, other, request, read, write } = await seed(server, id);
    if(process.env.RIVAL_SAGA_ACTOR_TRAINING){
      const mode=process.env.RIVAL_SAGA_ACTOR_TRAINING,support=mode==='support';
      const {send,done}=require('./protagonist-performance-fixture');
      let game=read();
      const s=game.state,gymId='Kanto:G3',phase=s.phaseState[gymId];
      s.players[1].trainerClass=s.classStateByPlayerId.aroma.className='Blackbelt';
      if(support){
        require('./save-the-day-fixture').protagonist(s,'ninja');
        s.phase=s.currentPhase='start';
        s.phaseState[gymId]={currentPhase:'start',flowState:'preGym'};
        game=done(send(game,'supporting-cast',{gymId,targetPlayerId:'aroma'},'ninja'));
        game.state.phase=game.state.currentPhase='battle-results';
        game.state.phaseState[gymId]=phase;
      }else s.players[0].trainerClass=s.classStateByPlayerId.ninja.className='Actor';
      if(mode==='role'){
        s.players[1].trainerClass=s.classStateByPlayerId.aroma.className='Actor';
        game=require('./actor-weather-fixture').cast(game,'blackbelt.limit-break-training','aroma');
      }
      const trained=done(send(game,'blackbelt-training',{choice:'train',pokemonId:'a-1',kind:'limit-break-training'},'aroma'));
      if(mode==='role')assert.ok(trained.state.classStateByPlayerId.aroma.actorRoles.current.spent);
      write(trained);
      await call('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
      const open=async account=>{
        const [name,value]=account.cookie.split('=');
        await call('Network.setCookie',{name,value,url:server.baseUrl});
        const before=await evaluate('performance.timeOrigin');
        await call('Page.navigate',{url:server.baseUrl+'/?view=game&game='+id+'&page=battlePhase'});
        await waitFor('performance.timeOrigin!=='+before+'&&typeof state!=="undefined"&&state.testMarker==="class-d-browser"&&backendSync.version>0');
        await showReferee();
      };
      const selector='[data-actor-panel][data-owner="ninja"] [data-actor-confirm]';
      const visible='!!document.querySelector('+JSON.stringify(selector)+')';
      const attempt=account=>request('/api/games/'+id+'/player-teams',{command:'actor-copy',playerId:'ninja',
        requestId:'training-copy',eventId:trained.state.log[0].id,mode:support?'support':'quick',trainingIndex:0,expectedVersion:read().version},account.cookie);
      await open(other);
      assert.equal(await evaluate(visible),false);
      assert.equal((await attempt(other)).status,403);
      await open(owner);
      if(support||mode==='role'){
        assert.equal(await evaluate(visible),false);
        const version=read().version;
        assert.equal((await attempt(owner)).status,409);
        assert.equal(read().version,version);
      }else{
        await waitFor(visible);
        await click(selector);
        await until(()=>read().state.blackbeltTrainingUses.length===2,'copied Limit Break');
        await open(owner);
        assert.equal(await evaluate(visible),false);
        const copied=read(),d=copied.undoFoundation.decisions.at(-1);
        assert.equal(d.quickChange.abilityId,'blackbelt.limit-break-training');
        assert.equal(copied.state.pokemonRecords.find(p=>p.id===d.pokemonId).effectBuffs.at(-1).requiresClass,'Actor');
        await open(host);
        await evaluate('els.activityLogTab.click()');
        const correction='[data-server-undo="undo"][data-decision-id="'+d.id+'"]:not(:disabled)';
        await waitFor('!!document.querySelector('+JSON.stringify(correction)+')');
        await click(correction);
        await until(()=>read().state.blackbeltTrainingUses.length===1,'Limit Break correction');
        assert.deepEqual(read().state.lingeringStatuses,trained.state.lingeringStatuses);
        await open(owner);
        await waitFor(visible);
      }
      assert.deepEqual(errors,[]);
      return;
    }
    const weather=process.env.RIVAL_SAGA_ACTOR_WEATHER;
    const sailor=process.env.RIVAL_SAGA_ACTOR_SAILOR;
    const voyage=process.env.RIVAL_SAGA_ACTOR_VOYAGE;
    const release=process.env.RIVAL_SAGA_ACTOR_RELEASE;
    const collector=process.env.RIVAL_SAGA_ACTOR_COLLECTOR;
    const appraisal=process.env.RIVAL_SAGA_ACTOR_APPRAISAL;
    const ranger=process.env.RIVAL_SAGA_ACTOR_RANGER;
    const expert=process.env.RIVAL_SAGA_ACTOR_EXPERT;
    if(weather||sailor||voyage||release||collector||appraisal||ranger||expert){
      const showcase=appraisal==='showcase',collection=require('./actor-collector-fixture');
      const flight=release?.startsWith('fly'),repeat=release?.endsWith('quick'),transfer=release?.endsWith('steal');
      const performance=require('./protagonist-performance-fixture');
      const f=require('./actor-voyage-fixture'),steal=voyage==='steal',copyIsland=steal||voyage==='quick',route=voyage==='voyage'||voyage==='passage';
      const fixtures=require('./actor-weather-fixture'),sea=require('./actor-sailor-fixture');
      const knock=sailor==='knock'||sailor==='protected';
      const gift=sailor?.startsWith('gift'),quick=sailor?sailor.endsWith('quick'):weather==='quick';
      const takeover=weather==='steal',opening=!sailor&&(takeover||quick||weather==='open'),team=weather==='coverage',actorId=showcase?'a':collector||appraisal||ranger||expert?'b':release?(flight&&!repeat&&!transfer?'a':'b'):sailor||opening||copyIsland?'b':'a';
      const source=expert?require('./actor-expert-fixture').staged(expert):ranger?require('./actor-ranger-fixture').room(ranger):showcase?collection.showcaseRoom():appraisal?collection.appraisalRoom(appraisal):collector?collection.browser(collector==='wheel'?'wheel-start':collector):release?(repeat||transfer?(flight?performance.routeCopy(true,true,transfer):performance.maroonCopy(true,transfer)):performance.actorReleaseRoom(flight,true)):voyage?(copyIsland?require('./protagonist-performance-fixture').islandCopy(true,steal):
        voyage==='passage'?f.passage():f.room(route?f.sea:f.island)):knock?sea.knockOff(sailor==='protected',true):sailor?(gift?(quick?sea.accepted():sea.actions()):quick?sea.draft(true):sea.draft(false,'Silk Scarf','')):takeover?require('./protagonist-wheel-fixture').rolled(true,g=>{
        require('../class-actor-roles').replace(g.state,'b','sage.sanctuary',false,'casting:previous');
      }):quick?require('./protagonist-wheel-fixture').ready(true):opening?fixtures.opening():team?fixtures.team():fixtures.battles();
      if(sailor&&!gift&&!knock){
        const builds=source.state.teambuilder.buildsByPlayerId;
        Object.assign(builds.a[0].slots[0],{ability:'Blaze',moves:[quick?'Surf':'Scratch']});
        Object.assign(builds.b[0].slots[0],{ability:'Blaze',moves:[]});
        // A saved room with a previously locked Sailor still has a legal copy window.
        if(quick)Object.assign(source,performance.done(sea.submit(source,'a')));
      }
      if(team){
        const slots=source.state.teambuilder.buildsByPlayerId.a[0].slots;
        slots[0].ability='Blaze';
        slots[1].ability='Guts';
      }
      const page=showcase?'teambuilder':collector||appraisal||ranger||expert?'actionPhase':release?(flight?'actionPhase':'battlePhase'):voyage||sailor&&!knock?'actionPhase':team?'teambuilder':'playerHub',baseline=read(),game={...baseline,...source,id,members:baseline.members};
      if(!source.battlePreparationReceipts)delete game.battlePreparationReceipts;
      if(!source.latestCompletedBattleTargets)delete game.latestCompletedBattleTargets;
      game.state={...controlStateFixture(id),...source.state,activePlayerId:actorId,activePage:page,scoringResetVersion:1,
        testMarker:id,testingTools:{demoMode:false}};
      if(team||showcase)game.state.players.push({id:'b',name:'Other',inventory:[],balance:5000});
      if(team||showcase){
        game.state.players[1].badgePoints=20;
        game.state.pokemonRecords.push({id:'other-mon',trainerId:'b',name:'Pikachu',status:'Active',rosterType:'Active'});
        game.state.teambuilder.activeBuildByPlayerId.b='other-draft';
        game.state.teambuilder.buildsByPlayerId.b=[{id:'other-draft',playerId:'b',series:'Kanto',gym:3,
          slots:[{pokemonRecordId:'other-mon',moves:['Thunder Shock'],ability:'Static',assignedBadgePoints:0}]}];
      }
      for(const p of game.state.players){
        if(p.id===actorId)p.siteUserId=owner.body.user.id;
        else if(p.id!=='c')p.siteUserId=other.body.user.id;
        else delete p.siteUserId;
      }
      write(game);
      await call('Network.enable');
      await call('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:false});
      const endpoint='/api/games/'+id+(collector==='type'||expert&&expert!=='quick'?'/route-roll':collector==='wheel'||route||flight&&!repeat&&!transfer?'/route-action':opening?'/opening-flow':gift&&!quick||ranger==='service'?'/transaction':'/player-teams'),sends=[];
      socket.addEventListener('message',event=>{
        const {method,params}=JSON.parse(event.data);
        if(method==='Network.requestWillBeSent'&&params.request.url.endsWith(endpoint)&&params.request.method==='POST')
          sends.push(JSON.parse(params.request.postData));
      });
      const open=async account=>{
        await call('Page.navigate',{url:'about:blank'});
        await waitFor("location.href==='about:blank'");
        const [name,value]=account.cookie.split('=');
        await call('Network.setCookie',{name,value,url:server.baseUrl});
        await call('Page.navigate',{url:server.baseUrl+'/?view=game&game='+id+'&page='+page});
        await waitFor("typeof state!=='undefined'&&state.testMarker==='class-d-browser'&&backendSync.hydrated&&currentPrivateGameplayView()?.effectStatus?.version===backendSync.version");
        await showReferee();
      };
      const confirmRival=async(playerId,buildId)=>{
        const confirmed=read();
        assert.deepEqual(confirmed.state.teamReadiness?.playerIds,[actorId]);
        assert.ok(!confirmed.state.battleTeams?.['Kanto:G3']?.[actorId]?.locked);
        const rival=await request(endpoint,{command:'ready-team',gymId:'Kanto:G3',playerId,buildId,
          expectedVersion:confirmed.version,requestId:'confirm-rival'},other.cookie);
        assert.equal(rival.status,200,rival.body.error);
        assert.equal(read().state.phaseState['Kanto:G3'].battlePhase.substep,'sabotage');
      };
      const press=async(selector,save=false)=>{
        await waitFor('!!document.querySelector('+JSON.stringify(selector)+')');
        const v=await evaluate('backendSync.version');
        await click(selector);
        if(save)await waitFor('backendSync.version>'+v);
      };
      if(knock){
        // Let the client complete its initial room setup before declaring the Token.
        await open(other);
        await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation()');
        await call('Page.navigate',{url:'about:blank'});
        await waitFor("location.href==='about:blank'");
        const api='/api/games/'+id,declare=api+'/provisional-declarations';
        const claimed=await request(declare,{clientId:'sailor-qa',expectedVersion:read().version,declarationId:'knock-declaration',
          claimKey:'sailor:knock',declaringPlayerId:'a',inventoryRecordId:'knock-token',effectContractId:'knock-off-curse',draftSelections:{}},other.cookie);
        assert.equal(claimed.status,201,claimed.body.error);
        const activityId=claimed.body.activity.id;
        const confirmed=await request(declare+'/'+activityId+'/confirm',{expectedVersion:read().version,expectedDeclarationRevision:1,
          declaringPlayerId:'a',draftSelections:{targetPokemonId:'bmon',targetText:'Charmander',choiceKind:'item',moveName:'Splash Plate'}},other.cookie);
        assert.equal(confirmed.status,200,confirmed.body.error);
        const priority=require('../referee-priority'),promptId='event:'+activityId;
        for(let i=0;i<4;i++){
          const current=read(),event=current.state.interactionEvents.find(e=>e.id===activityId);
          const order=priority.ensureInteractionPromptPriority(event,priority.currentInteractionPromptStep(event),current.state);
          if(order.complete)break;
          const passed=await request(api+'/referee/pass',{activityId,promptId,requestId:'pass-'+i,expectedVersion:current.version,
            playerId:order.currentPriorityPlayerId,hostDecision:true},host.cookie);
          assert.equal(passed.status,200,passed.body.error);
        }
        const input={requestId:'knock',activityId,promptId,playerId:'a',expectedVersion:read().version};
        const url='/api/games/'+id+'/referee/resolve';
        const result=await request(url,input,other.cookie);
        assert.equal(result.status,200,result.body.error);
        const saved=read(),d=saved.undoFoundation.decisions.at(-1),protectedPlate=sailor==='protected';
        assert.equal((await request(url,input,other.cookie)).status,200);
        assert.equal(read().version,saved.version);
        await open(owner);
        assert.equal(await evaluate("state.players.find(p=>p.id==='b').inventory.some(i=>i.id==='bplate')"),protectedPlate);
        assert.equal(saved.state.phaseState[sea.gymId].battlePhase.revisionWindows.length,protectedPlate?0:1);
        await open(host);
        await evaluate('els.activityLogTab.click()');
        await press('[data-server-undo="undo"][data-decision-id="'+d.id+'"]:not(:disabled)',true);
        const back=read();
        assert.deepEqual(back.state.battleTeams,source.state.battleTeams);
        assert.deepEqual(back.state.players[1].inventory,source.state.players[1].inventory);
        assert.ok(back.state.classStateByPlayerId.b.actorRoles.current.spent);
        assert.deepEqual(errors,[]);
        return;
      }
      await open(other);
      assert.equal(await evaluate('currentPrivateGameplayView().effectStatus.byPlayer.some(p=>p.playerId==='+JSON.stringify(actorId)+')'),false);
      assert.equal(await evaluate("document.querySelectorAll('[data-forecast-target],[data-opening-flow=forecast-roll],[data-opening-flow=forecast-quick-roll]').length"),0);
      if(takeover){
        assert.equal(await evaluate('currentPrivateGameplayView().forecastTakeovers.length'),0);
        assert.equal(await evaluate("document.querySelectorAll('[data-forecast-slot]').length"),0);
        assert.ok(await evaluate("!!document.querySelector('[data-opening-flow=forecast-keep]')"));
      }
      const stealingAppraisal=appraisal==='steal';
      if(ranger)assert.ok(!await evaluate("currentPrivateGameplayView().seasonalOptions.some(r=>r.playerId==='b')||currentPrivateGameplayView().actorCopies.some(r=>r.playerId==='b')"));
      if(stealingAppraisal||ranger==='steal'){
        assert.ok(!await evaluate("document.querySelector('[data-actor-panel][data-mode=steal]')!==null"));
        const g=read(),activityId=g.state.liveTable.currentPendingEventId;
        const pass=await request('/api/games/'+id+'/referee/pass',{activityId,promptId:'event:'+activityId,expectedVersion:g.version,
          requestId:'pass-original-owner',playerId:ranger?'a':'c',hostDecision:true},host.cookie);
        assert.equal(pass.status,200,pass.body.error);
      }
      await open(owner);
      if(ranger){
        const service=ranger==='service',steal=ranger==='steal',quick=ranger==='quick',shield=ranger==='shield';
        const last=()=>read().undoFoundation.decisions.findLast(d=>d.status==='available');
        const undo=()=>press('[data-server-undo="undo"][data-decision-id="'+last().id+'"]:not(:disabled)',true);
        let confirm;
        if(quick||steal){
          const panel='[data-actor-panel][data-mode='+ranger+'] ';
          for(const pick of steal?[0,1]:[0,0,1,0])await press(panel+'[data-performance-pick="'+pick+'"]');
          if(steal){
            assert.ok(await evaluate("document.querySelector('[data-actor-panel][data-mode=steal] [data-actor-confirm]').disabled"));
            await evaluate("(()=>{const el=document.querySelector('[data-actor-panel][data-mode=steal] [data-actor-role]');el.value='ranger.natural-adaptation';el.dispatchEvent(new Event('change',{bubbles:true}))})()");
          }
          confirm=panel+(steal?'[data-actor-confirm]:not(:disabled)':'[data-performance-confirm]');
        }else{
          await press('[data-game-ribbon=sheet]');
          await press('#sheet-tab-abilities');
          const panel='#actionAbilityDialog [data-seasonal="b"] ',who=service?'a':'b';
          await press('#sheetAbilities [data-class-picker="class:ranger.seasonal"]');
          for(const pick of [who,who+'mon','Wiglett'])await press(panel+'[data-pick][value="'+pick+'"]');
          if(service)await evaluate("document.querySelector('#actionAbilityDialog [data-seasonal-price]').value='900'");
          confirm=panel+'[data-seasonal-confirm]';
        }
        assert.equal(sends.length,0);
        assert.ok(await evaluate("(()=>{const el=document.querySelector("+JSON.stringify(confirm)+");el.scrollIntoView({block:'center',behavior:'instant'});const r=el.getBoundingClientRect();return r.width>0&&r.left>=-1&&r.right<=innerWidth+1})()"));
        await press(confirm,true);
        const committed=read(),actor=committed.state.classStateByPlayerId.b;
        if(steal)assert.equal(actor.spotlight,1);
        else if(quick)assert.ok(require('../class-actor-response').used(committed,'b'));
        else assert.ok(actor.actorRoles.current.spent);
        if(service){
          const accept=await request(endpoint,{command:'accept',playerId:'a',transactionId:last().tradeId,
            expectedVersion:committed.version,requestId:'accept-service'},other.cookie);
          assert.equal(accept.status,200,accept.body.error);
          assert.equal(read().state.players[1].balance,10900);
        }else{
          const activityId=committed.state.liveTable.currentPendingEventId,priority=require('../referee-priority');
          for(let i=0;i<9;i++){
            const g=read(),ev=g.state.interactionEvents.find(e=>e.id===activityId);
            if(ev.status!=='open')break;
            const step=priority.currentInteractionPromptStep(ev),order=priority.ensureInteractionPromptPriority(ev,step,g.state);
            if(order.complete&&steal)break;
            const api='/api/games/'+id+'/referee/',c={activityId,promptId:step.id,expectedVersion:g.version,requestId:'seasonal-'+i};
            const response=shield&&step.kind==='event'&&order.currentPriorityPlayerId==='a'
              ?await request(api+'respond',{...c,playerId:'a',inventoryRecordId:'shield'},other.cookie)
              :order.complete&&step.kind==='response'?await request(api+'resolve-response',{...c,playerId:'a'},other.cookie)
              :order.complete?await request(api+'resolve',{...c,playerId:'b'},owner.cookie)
              :await request(api+'pass',{...c,playerId:order.currentPriorityPlayerId,hostDecision:true},host.cookie);
            assert.equal(response.status,200,response.body.error);
          }
          if(steal){
            await open(other);
            assert.equal(await evaluate('currentPrivateGameplayView().seasonalMoves.length'),0);
            await open(owner);
            await press('[data-seasonal-move="Final Gambit"]',true);
          }
        }
        await open(owner);
        const target=service?'amon':'bmon',mon=()=>read().state.pokemonRecords.find(p=>p.id===target);
        if(shield){
          assert.equal(read().state.interactionEvents.at(-1).resolution,'negated');
          assert.ok(read().state.classStateByPlayerId.b.actorRoles.current.spent);
          assert.equal(read().state.players[0].inventory.length,0);
          assert.equal(mon().currentSpecies||mon().name,'Diglett');
        }else assert.equal(mon().currentSpecies,'Wiglett');
        if(quick||steal)assert.deepEqual(mon().effectBuffs.find(b=>b.type==='moveGrant').moveNames,['Final Gambit']);
        else assert.ok(!mon().effectBuffs?.length);
        await open(host);
        await evaluate('els.activityLogTab.click()');
        await undo();
        assert.equal(mon().currentSpecies||mon().name,'Diglett');
        while(last().type==='undoRefereeResolution')await undo();
        await undo();
        const restored=read();
        assert.equal(restored.state.players[1].balance,10000);
        assert.deepEqual(restored.state.classStateByPlayerId.b.actorRoles,source.state.classStateByPlayerId.b.actorRoles);
        assert.equal(restored.state.classStateByPlayerId.b.spotlight,2);
        if(steal)assert.equal(restored.state.interactionEvents.at(-1).actorPlayerId,'a');
        if(shield)assert.equal(restored.state.players[0].inventory[0].id,'shield');
      }else if(appraisal){
        const showCard=async key=>{
          await press('[data-game-ribbon=sheet]');
          await press('#sheet-tab-abilities');
          const selector='[data-ability-key="class:'+key+'"]';
          await waitFor('!!document.querySelector('+JSON.stringify(selector)+')');
          return evaluate("document.querySelector("+JSON.stringify(selector)+").innerText");
        };
        if(showcase){
          assert.match(await showCard(collection.showcase),/20 eligible.*\+2 Levels/);
          await open(owner);
          await evaluate('ensurePokemonBuildDataLoaded()');
          await waitFor('pokemonBuildDataReady()');
          const text=await evaluate("teambuilderExportShowdownText(activeTeamBuildDraftForPlayer('a'),activePlayer())");
          assert.match(text,/Level: 102/);
          await evaluate("submitAndLockTeambuilderTeam('a')");
          await confirmRival('b','other-draft');
          await open(owner);
          assert.equal(read().state.battleTeams['Kanto:G3'].a.lockedSlots[0].setSnapshot.level,102);
          await open(other);
          assert.doesNotMatch(await evaluate("JSON.stringify(state.battleTeams['Kanto:G3'].a||{})"),/Scratch/);
        }else{
          const last=()=>read().undoFoundation.decisions.findLast(d=>d.status==='available');
          const undo=()=>press('[data-server-undo="undo"][data-decision-id="'+last().id+'"]:not(:disabled)',true);
          const spent=()=>stealingAppraisal?read().state.classStateByPlayerId.b.spotlight===1:
            appraisal==='quick'?require('../class-actor-response').used(read(),'b'):
            read().state.classStateByPlayerId.b.actorRoles.current.spent;
          if(stealingAppraisal){
            const panel='[data-actor-panel][data-mode=steal] ';
            await waitFor("!!document.querySelector('[data-actor-panel][data-mode=steal] [data-actor-role]')");
            assert.match(await evaluate("document.querySelector('[data-actor-panel][data-mode=steal]').innerText"),/Silencing Curse.*Pikachu.*keeps the payout/);
            assert.ok(await evaluate("document.querySelector('[data-actor-panel][data-mode=steal] [data-actor-confirm]').disabled"));
            assert.equal(await evaluate("document.querySelectorAll('[data-actor-panel][data-mode=steal] [data-actor-target]').length"),0);
            await evaluate("(()=>{const el=document.querySelector('[data-actor-panel][data-mode=steal] [data-actor-role]');el.value='collector.team-showcase';el.dispatchEvent(new Event('change',{bubbles:true}))})()");
            await press(panel+'[data-additional]');
            assert.equal(sends.length,0);
            await press(panel+'[data-actor-confirm]:not(:disabled)',true);
          }else if(appraisal==='quick'){
            const panel='[data-actor-panel][data-mode=quick] ';
            for(const pick of [0,0,0])await press(panel+'[data-performance-pick="'+pick+'"]');
            assert.equal(sends.length,0);
            await press(panel+'[data-performance-confirm]',true);
          }else{
            const who=appraisal==='gamecorner'?'b':'a';
            await showCard(collection.appraise);
            const panel='#sheetAbilities [data-appraise="b"] ';
            await evaluate("document.querySelector('#sheetAbilities [data-appraise]').closest('details').open=true");
            for(const pick of [who,who+'mon',appraisal==='shield'?'silencing-curse':appraisal])
              await press(panel+'[data-appraisal-pick][value="'+pick+'"]');
            assert.equal(sends.length,0);
            assert.ok(await evaluate("(()=>{const el=document.querySelector('#sheetAbilities [data-confirm-appraisal]');el.scrollIntoView({block:'center',behavior:'instant'});const r=el.getBoundingClientRect();return r.width>0&&r.left>=-1&&r.right<=innerWidth+1})()"));
            await press(panel+'[data-confirm-appraisal]',true);
          }
          assert.ok(spent());
          await open(owner);
          if(stealingAppraisal){
            const s=read().state;
            assert.deepEqual(s.players.map(p=>p.balance),[11800,10000,10000]);
            assert.deepEqual(s.moneyLedger,source.state.moneyLedger);
            assert.equal(s.classStateByPlayerId.b.actorRoles.stored[0].id,collection.showcase);
            assert.equal(s.classStateByPlayerId.b.actorRoles.current.id,collection.type);
          }else assert.equal(read().state.players[1].balance,11800);
          assert.ok(!await evaluate("currentPrivateGameplayView().appraisals.some(o=>o.playerId==='b')"));
          if(appraisal==='gamecorner')assert.equal(read().state.actionServiceSessions[0].actionCost,0);
          if(appraisal==='shield'||stealingAppraisal){
            const activityId=stealingAppraisal?last().eventId:last().activityId,priority=require('../referee-priority');
            for(let i=0;i<5;i++){
              const g=read(),ev=g.state.interactionEvents.find(e=>e.id===activityId),step=priority.currentInteractionPromptStep(ev);
              const order=priority.ensureInteractionPromptPriority(ev,step,g.state);
              const response=await request('/api/games/'+id+'/referee/'+(order.complete?'resolve':'pass'),{
                activityId,promptId:step.id,expectedVersion:g.version,requestId:'appraise-'+i,
                ...(order.complete?{playerId:'b'}:{playerId:order.currentPriorityPlayerId,hostDecision:true})
              },order.complete?owner.cookie:host.cookie);
              assert.equal(response.status,200,response.body.error);
              if(order.complete)break;
            }
            if(stealingAppraisal){
              const curse=read().state.lingeringStatuses.find(t=>t.type==='curse-silencing');
              assert.equal(curse.actorPlayerId,'b');
              assert.equal(curse.targetPokemonId,'cmon');
            }else assert.equal(read().state.lingeringStatuses.find(r=>r.id==='shield').status,'consumed');
          }
          await open(host);
          await evaluate('els.activityLogTab.click()');
          while(last().type==='undoRefereeResolution'||last().type==='undoGameCornerVisit')await undo();
          assert.ok(spent());
          await undo();
          assert.ok(!spent());
          if(stealingAppraisal){
            const s=read().state;
            assert.equal(s.interactionEvents.at(-1).actorPlayerId,'a');
            assert.deepEqual(s.moneyLedger,source.state.moneyLedger);
            assert.equal(s.classStateByPlayerId.b.spotlight,2);
            assert.equal(s.classStateByPlayerId.b.actorRoles.stored.length,0);
            await undo();
            await undo();
            assert.equal(read().state.players[0].balance,10000);
          }
          assert.equal(read().state.players[1].balance,10000);
          assert.deepEqual(read().state.lingeringStatuses,source.state.lingeringStatuses);
        }
      }else if(collector||expert){
        const wheel=collector==='wheel',quick=collector==='quick'||expert==='quick';
        const native=expert?require('../class-encounter-expert'):require('../class-collector');
        const ability=expert?'ranger.encounter-expert':wheel?'collector.collector-wheel':'collector.type-collector';
        const choices=expert&&require('./actor-expert-fixture').choices;
        const original=expert&&choices(source).map(p=>p.residentId);
        const result=g=>g.state.v2.routeEncounterBySeriesId.Kanto.routes[0].encounterResults.find(r=>r.playerId==='b');
        const review=async selector=>{
          await press('[data-game-ribbon=sheet]');
          await press('#sheet-tab-abilities');
          await press('[data-class-picker="class:'+ability+'"]');
          await waitFor('!!document.querySelector('+JSON.stringify(selector)+')');
          assert.ok(await evaluate("(()=>{const el=document.querySelector("+JSON.stringify(selector)+");el.scrollIntoView({block:'center',behavior:'instant'});const r=el.getBoundingClientRect();return r.width>0&&r.left>=-1&&r.right<=innerWidth+1})()"));
        };
        if(wheel){
          await evaluate("v2SetSelectedActionDestination('routes');render()");
          await evaluate("sendRouteActionCommand('explore',1)");
          await press('[data-v2-route-acquire]',true);
          assert.match(read().state.log[0].item,/Collector Wheel hit/);
          await open(owner);
          await review('[data-v2-opportunity-draw]');
          assert.equal(sends.length,2);
          await press('[data-v2-opportunity-draw]',true);
          await press('[data-v2-route-acquire]',true);
          assert.match(read().state.log[0].item,/Collector Wheel miss/);
          assert.equal(read().state.pokemonRecords.length,3);
          assert.equal(read().state.v2.actionPhaseBySeriesId.Kanto.actions.length,1);
        }else{
          if(quick){
            const panel='[data-actor-panel][data-mode=quick] ';
            await press(panel+'[data-performance-pick="0"]');
            assert.equal(sends.length,0);
            await press(panel+'[data-performance-confirm]',true);
            assert.ok(require('../class-actor-response').used(read(),'b'));
          }else{
            const selector=expert?'[data-encounter-expert]':'[data-type-collector]';
            await review(selector);
            assert.equal(sends.length,0);
            await press(selector,true);
          }
          await open(owner);
          if(expert){
            assert.equal(choices(read()).length,original.length);
            assert.ok(choices(read()).every(p=>!original.includes(p.residentId)));
            assert.equal(await evaluate('currentPrivateGameplayView().encounterExpert.length'),0);
          }else{
            assert.equal(result(read()).currentRevision,2);
            assert.equal(await evaluate('currentPrivateGameplayView().typeCollector.length'),0);
          }
          assert.ok(native.used(read().state,'b'));
        }
        await open(other);
        assert.ok(!await evaluate("currentPrivateGameplayView()."+(expert?'encounterExpert':'typeCollector')+".some(o=>o.playerId==='b')"));
        await open(host);
        await evaluate('els.activityLogTab.click()');
        const last=()=>read().undoFoundation.decisions.findLast(d=>d.status==='available');
        const undo=()=>press('[data-server-undo="undo"][data-decision-id="'+last().id+'"]:not(:disabled)',true);
        await undo();
        if(wheel){
          await undo();
          await undo();
          assert.deepEqual(read().collectorWheelReplay,source.collectorWheelReplay);
        }else assert.ok(!native.used(read().state,'b'));
        if(expert)assert.deepEqual(choices(read()).map(p=>p.residentId),original);
        else assert.equal(result(read()).currentRevision,1);
        assert.deepEqual(read().state.pokemonRecords,source.state.pokemonRecords);
      }else if(release){
        const key=flight?'birdkeeper.fly':'sailor.maroon';
        const review=async()=>{
          await press('[data-game-ribbon=sheet]');
          await press('#sheet-tab-abilities');
          await press('[data-class-picker="class:'+key+'"]');
        };
        const copy='[data-actor-panel][data-mode=quick] ';
        const last=()=>read().undoFoundation.decisions.findLast(d=>d.status==='available');
        const undo=async d=>press('[data-server-undo="undo"][data-decision-id="'+d.id+'"]:not(:disabled)',true);
        const spent=()=>transfer?read().state.classStateByPlayerId.b.spotlight===1:repeat?require('../class-actor-response').used(read(),actorId):
          read().state.classStateByPlayerId[actorId].actorRoles.current.spent;
        const take=async()=>{
          const panel='[data-actor-panel][data-mode=steal] ';
          await waitFor("!!document.querySelector('[data-actor-panel][data-mode=steal] [data-actor-role]')");
          assert.ok(await evaluate("document.querySelector('[data-actor-panel][data-mode=steal] [data-actor-confirm]').disabled"));
          const follow=flight?'birdkeeper.flock-bonus':'sailor.life-on-the-seas';
          await evaluate("(()=>{const el=document.querySelector('[data-actor-panel][data-mode=steal] [data-actor-role]');el.value='"+follow+"';el.dispatchEvent(new Event('change',{bubbles:true}))})()");
          assert.equal(sends.length,0);
          await press(panel+'[data-actor-confirm]:not(:disabled)',true);
          assert.equal(read().state.classStateByPlayerId.b.actorRoles.current.id,follow);
        };
        if(flight){
          if(transfer){
            assert.ok(!await evaluate("currentPrivateGameplayView().flyOptions.some(v=>v.pending)"));
            await take();
          }else if(repeat){
            for(let i=0;i<3;i++)await press(copy+'[data-performance-pick="0"]');
            assert.equal(sends.length,0);
            await press(copy+'[data-performance-confirm]',true);
          }else{
            await review();
            for(const id of ['a0','a1'])await press('[data-fly-route="1"] [data-fly-pick=material][value="'+id+'"]');
            assert.equal(sends.length,0);
            await press('[data-fly-route="1"] [data-fly-command=start]:not(:disabled)',true);
          }
          assert.ok(spent());
          const start=last(),pending=()=>Object.values(read().flyVisits).find(v=>v.playerId===actorId);
          const panel=repeat||transfer?'[data-copy-route] ':'[data-fly-route="1"] ';
          const first=pending().options;
          if(transfer)assert.deepEqual(first,Object.values(source.flyVisits)[0].options);
          await open(other);
          assert.ok(!await evaluate("currentPrivateGameplayView().flyOptions.some(v=>v.playerId==='"+actorId+"')"));
          await open(owner);
          if(!repeat&&!transfer)await review();
          await waitFor('!!document.querySelector('+JSON.stringify(panel+'[data-fly-pick=resident]')+')');
          assert.deepEqual(await evaluate('Array.from(document.querySelectorAll('+JSON.stringify(panel+'[data-fly-pick=resident]')+'),e=>e.value)'),first.map(o=>o.id));
          if(!repeat){
            await press(panel+'details summary');
            await press(panel+'[data-fly-pick=material][value='+actorId+'2]');
            await press(panel+'[data-fly-command=reroll]:not(:disabled)',true);
          }
          const reroll=last(),options=pending().options;
          for(const option of options.slice(0,2))await press(panel+'[data-fly-pick=resident][value="'+option.id+'"]');
          await press(panel+'[data-fly-command=claim]',true);
          assert.equal(pending().acquired.length,2);
          assert.ok(pending().acquired.every(id=>read().state.pokemonRecords.find(p=>p.id===id).trainerId===actorId));
          await open(host);
          await evaluate('els.activityLogTab.click()');
          await undo(last());
          assert.deepEqual(pending().options,options);
          if(!repeat)await undo(reroll);
          assert.deepEqual(pending().options,first);
          await undo(start);
          if(transfer)assert.deepEqual(read().flyVisits,source.flyVisits);
        }else{
          if(transfer)await take();
          else{
            if(repeat)await press(copy+'[data-maroon-open]');
            else await review();
            await waitFor("!!document.querySelector('[data-maroon-confirm]:disabled')");
            assert.ok(await evaluate("(()=>{const r=document.querySelector('[data-maroon-confirm]').getBoundingClientRect();return r.width>0&&r.left>=-1&&r.right<=innerWidth+1})()"));
            for(const [i,type] of ['Fire','Water','Fighting','Fairy','Psychic'].entries())
              await press('[data-maroon-id=b'+i+'][data-maroon-type='+type+']:not(:disabled)');
            assert.equal(sends.length,0);
            await press('[data-maroon-confirm]:not(:disabled)',true);
          }
          const start=last(),activityId=transfer?start.eventId:start.activityId;
          assert.ok(spent());
          assert.equal(read().state.pokemonRecords.filter(p=>p.trainerId===(transfer?'a':'b')&&p.status==='Released').length,5);
          await open(other);
          assert.ok(!await evaluate("currentPrivateGameplayView().maroon.some(o=>o.playerId==='b')"));
          const priority=require('../referee-priority');
          for(let i=0;i<4;i++){
            const g=read(),event=g.state.interactionEvents.find(e=>e.id===activityId),step=priority.currentInteractionPromptStep(event);
            const order=priority.ensureInteractionPromptPriority(event,step,g.state);
            const r=await request('/api/games/'+id+'/referee/'+(order.complete?'resolve':'pass'),{
              activityId,promptId:step.id,expectedVersion:g.version,requestId:'maroon-'+i,
              ...(order.complete?{playerId:'b'}:{playerId:order.currentPriorityPlayerId,hostDecision:true})
            },order.complete?owner.cookie:host.cookie);
            assert.equal(r.status,200,r.body.error);
            if(order.complete)break;
          }
          const effect=read().state.lingeringStatuses.find(t=>t.sourceEffectId===activityId);
          assert.equal(effect.actorPlayerId,'b');
          assert.deepEqual(effect.affectedRosterInstanceIds.sort(),transfer?[]:repeat?['amon','bmon']:['bmon']);
          await open(owner);
          if(!transfer)assert.deepEqual(await evaluate("(()=>{const slot={evs:{atk:252},nature:'Adamant'};return [teambuilderEffectiveSlot(slot,findPokemonRecord('bmon')).evs.atk,slot.evs.atk]})()"),[0,252]);
          await open(host);
          await evaluate('els.activityLogTab.click()');
          while(last().type==='undoRefereeResolution')await undo(last());
          assert.ok(spent());
          await undo(start);
        }
        assert.ok(!spent());
        assert.deepEqual(read().state.pokemonRecords,source.state.pokemonRecords);
      }else if(voyage){
        const island=require('../class-sailor-island'),initial=game.state.players[0].inventory;
        const review=async()=>{
          await press('[data-game-ribbon=sheet]');
          await press('#sheet-tab-abilities');
          await press('[data-class-picker="class:'+(voyage==='voyage'?f.sea:f.island)+'"]');
        };
        const last=()=>read().undoFoundation.decisions.findLast(d=>d.status==='available');
        const undo=row=>press('[data-server-undo="undo"][data-decision-id="'+row.id+'"]:not(:disabled)',true);
        if(route){
          await evaluate("v2SetSelectedActionDestination('routes');render()");
          if(voyage==='voyage'){
            await evaluate("sendRouteActionCommand('explore',1)");
            await waitFor("!!document.querySelector('[data-heading]')");
            await open(other);
            assert.equal(await evaluate('currentPrivateGameplayView().sailorHeadings.length'),0);
            await open(owner);
            await review();
            await press('[data-heading="Normal"]');
            await press('[data-v2-opportunity-draw]',true);
            assert.equal(await evaluate("document.querySelectorAll('[data-passage-type]').length"),0);
          }else{
            await review();
            await press('[data-passage-type="Normal"]',true);
          }
          const first=last();
          await press('[data-v2-route-acquire]',true);
          assert.ok(read().state.players[0].inventory.some(i=>i.sourceType==='sailor-voyage'),
            JSON.stringify([f.op(read()).voyage,f.result(read()).revisions.at(-1),sends.map(c=>[c.command,c.heading]),errors]));
          assert.equal(read().state.players[0].inventory.at(-1).name,'Silk Scarf');
          assert.equal(read().state.classStateByPlayerId.a.actorRoles.current.spent,voyage==='passage');
          await open(host);
          await evaluate('els.activityLogTab.click()');
          await undo(last());
          await undo(first);
        }else{
          if(voyage==='quick'){
            const copy='[data-actor-panel][data-mode=quick] ';
            for(let i=0;i<3;i++)await press(copy+'[data-performance-pick="0"]');
            assert.equal(sends.length,0);
            await press(copy+'[data-performance-confirm]',true);
            assert.ok(require('../class-actor-response').used(read(),'b'));
          }else if(steal){
            await waitFor("!!document.querySelector('[data-island-takeover]')");
            assert.equal(await evaluate("currentPrivateGameplayView().treasureIslandOptions.length"),0);
            assert.ok(await evaluate("document.querySelector('[data-island-takeover] [data-actor-confirm]').disabled"));
            await evaluate("(()=>{const el=document.querySelector('[data-island-takeover] [data-actor-role]');el.value='sailor.life-on-the-seas';el.dispatchEvent(new Event('change',{bubbles:true}))})()");
            await press('[data-island-takeover] [data-actor-confirm]:not(:disabled)',true);
            assert.equal(read().state.classStateByPlayerId.b.spotlight,1);
          }else{
            await review();
            for(const i of [0,1,5])await press('[data-island-plate=p'+i+']');
            await press('[data-island-discover]:not(:disabled)',true);
          }
          const first=last(),choices="currentPrivateGameplayView().treasureIslandOptions.find(o=>o.islandId)?.options";
          await waitFor(choices+'?.length===6');
          const saved=await evaluate(choices);
          if(steal)assert.deepEqual(saved,island.view(source,'a').options);
          await open(other);
          assert.equal(await evaluate(choices),undefined);
          await open(owner);
          if(!copyIsland)await review();
          assert.deepEqual(await evaluate(choices),saved);
          await waitFor("!!document.querySelector('[data-island-claim]')");
          assert.ok(await evaluate("(()=>{const el=document.querySelector('[data-island-claim]');el.scrollIntoView({block:'center',behavior:'instant'});const r=el.getBoundingClientRect();return r.width>0&&r.left>=-1&&r.right<=innerWidth+1})()"));
          await press('[data-island-claim]',true);
          await waitFor("state.players.some(p=>p.inventory.some(i=>i.sourceType==='sailor-treasure-cache'))");
          assert.equal(last().playerId,actorId);
          assert.equal(last().cash.amount,5000);
          await open(host);
          await evaluate('els.activityLogTab.click()');
          await undo(last());
          assert.deepEqual(island.view(read(),actorId).options,saved);
          await undo(first);
          if(voyage==='quick'){
            assert.deepEqual(read().state.players[1].inventory,source.state.players[1].inventory);
            assert.ok(!require('../class-actor-response').used(read(),'b'));
          }else if(steal){
            assert.deepEqual(island.view(read(),'a').options,saved);
            assert.equal(read().state.classStateByPlayerId.b.spotlight,2);
          }
        }
        assert.deepEqual(read().state.players[0].inventory,initial);
        if(!copyIsland)assert.equal(read().state.classStateByPlayerId.a.actorRoles.current.spent,false);
      }else if(sailor){
        const key='class:'+ (gift?sea.hand:sea.tech);
        const actor=room=>room.state.classStateByPlayerId.b;
        const copy='[data-actor-panel][data-mode=quick] ';
        if(!gift){
          await evaluate('ensurePokemonBuildDataLoaded()');
          await waitFor('pokemonBuildDataReady()');
        }
        if(quick){
          if(gift)await press(copy+'[data-performance-pick="0"]');
          await press(copy+'[data-performance-confirm]',true);
        }else{
          await press('[data-game-ribbon=sheet]');
          await press('#sheet-tab-abilities');
          await press('[data-class-picker="'+key+'"]');
          assert.equal(sends.length,0);
          if(gift)await press('[data-helping-owner=b] [data-give-action=a]:not(:disabled)',true);
        }
        if(gift){
          await waitFor("state.transactions.some(t=>t.fromPlayerId==='b'&&t.status==='pendingAcceptance')");
          const sent=read(),d=sent.undoFoundation.decisions.at(-1);
          assert.equal(d.transaction.toPlayerId,'a');
          assert.equal(require('../provisional-declaration-runtime').actionAllowance(sent.state,'a'),3);
          if(!quick)assert.ok(actor(sent).actorRoles.current.spent);
          await open(other);
          await press('[data-live-transaction-accept]',true);
          await waitFor("provisionalDeclarationRuntime.actionAllowance(state,'a')===4");
          await open(host);
          assert.equal(await evaluate("provisionalDeclarationRuntime.actionAllowance(state,'a')"),4);
          const answered=read().undoFoundation.decisions.at(-1);
          await evaluate('els.activityLogTab.click()');
          for(const row of [answered,d]){
            await press('[data-server-undo="undo"][data-decision-id="'+row.id+'"]:not(:disabled)',true);
            assert.equal(require('../provisional-declaration-runtime').actionAllowance(read().state,'a'),3);
          }
          assert.ok(!read().state.transactions.some(t=>t.fromPlayerId==='b'));
          if(quick)assert.ok(!require('../class-actor-response').used(read(),'b'));
          else assert.equal(actor(read()).actorRoles.current.spent,false);
        }else{
          const move=quick?'Surf':'Boomburst';
          await waitFor("!!document.querySelector('[data-smuggled-guide]')");
          await evaluate("(()=>{const el=document.querySelector('[data-teambuilder-move-search]');el.value='"+move+"';el.dispatchEvent(new Event('input',{bubbles:true}))})()");
          await press('[data-teambuilder-choose-move="'+move+'"]');
          await waitFor("state.teambuilder.buildsByPlayerId.b[0].slots[0].moves.includes('"+move+"')");
          const exported=await evaluate("teambuilderExportShowdownText(activeTeamBuildDraftForPlayer('b'),activePlayer())");
          assert.ok(exported.includes(quick?'@ Splash Plate':'@ Silk Scarf'));
          assert.ok(exported.includes('- '+move));
          await evaluate("submitAndLockTeambuilderTeam('b')");
          if(!quick){
            assert.equal(actor(read()).actorRoles.current.spent,false);
            await confirmRival('a','a');
          }
          await open(owner);
          const saved=read(),team=saved.state.battleTeams['Kanto:G3'].b;
          assert.equal(team.smuggledTechnique.itemId,'bplate');
          assert.equal(team.smuggledTechnique.move,move);
          assert.equal(!!require('../class-actor-response').used(saved,'b'),quick);
          if(!quick)assert.ok(actor(saved).actorRoles.current.spent);
          await open(other);
          assert.doesNotMatch(await evaluate("JSON.stringify(state.battleTeams['Kanto:G3'].b)"),/bplate|smuggled|Boomburst|Surf/i);
        }
      }else if(takeover){
        await waitFor("!!document.querySelector('[data-forecast-slot] [data-actor-role]')");
        assert.ok(await evaluate("document.querySelector('[data-forecast-slot] [data-actor-confirm]').disabled"));
        assert.ok(await evaluate(`(()=>{
          const el=document.querySelector('[data-forecast-slot] [data-actor-role]');
          el.scrollIntoView({block:'center',behavior:'instant'});
          const bounds=el.getBoundingClientRect();
          el.value='parasol-lady.weather-ball-coverage';
          el.dispatchEvent(new Event('change',{bubbles:true}));
          return bounds.width>0&&bounds.left>=-1&&bounds.right<=innerWidth+1;
        })()`));
        await press('[data-forecast-slot] [data-additional]');
        assert.equal(sends.length,0);
        await press('[data-forecast-slot] [data-actor-confirm]',true);
        const taken=read();
        assert.equal(sends[0].command,'forecast-steal');
        assert.equal(taken.state.classStateByPlayerId.b.spotlight,1);
        assert.equal(taken.state.classStateByPlayerId.b.actorRoles.stored[0].id,fixtures.coverage);
        assert.deepEqual(taken.openingFlowLedger.forecast.offer,source.openingFlowLedger.forecast.offer);
        assert.equal(await evaluate("document.querySelectorAll('[data-forecast-slot]').length"),0);
        await open(other);
        assert.equal(await evaluate("document.querySelectorAll('[data-opening-flow=forecast-keep],[data-opening-flow=forecast-replace]').length"),0);
        await open(owner);
      }else if(!quick){
        const beforeReview=read().version;
        const key='class:'+(team?fixtures.coverage:opening?fixtures.open:fixtures.forecast);
        await press('[data-game-ribbon=sheet]');
        await press('#sheet-tab-abilities');
        const panel='[data-ability-key="'+key+'"]';
        assert.ok(await evaluate('(()=>{const el=document.querySelector('+JSON.stringify(panel)+');if(!el)return false;el.scrollIntoView({block:"center",behavior:"instant"});const r=el.getBoundingClientRect();return r.width>0&&r.left>=-1&&r.right<=innerWidth+1})()'));
        if(team)await open(owner);
        else await press('[data-class-picker="'+key+'"]');
        assert.equal(sends.length,0);
        assert.equal(read().version,beforeReview);
      }
      if(!sailor&&!voyage&&!release&&!collector&&!appraisal&&!ranger&&!expert){
        if(opening){
          if(!takeover)await press(quick?'[data-opening-flow=forecast-quick-roll]':'[data-opening-flow=forecast-roll]',true);
          const offer=read().openingFlowLedger.forecast.offer;
          if(quick)assert.equal(offer.copy.mode,'quick');
          else if(!takeover)assert.equal(offer.role.roleId,fixtures.open);
          await open(owner);
          assert.equal(await evaluate("document.querySelectorAll('[data-opening-flow=forecast-roll]').length"),0);
          await press('[data-opening-flow=forecast-replace]',true);
          await open(host);
          await press('[data-opening-flow=forecast-reopen]',true);
          assert.deepEqual(read().openingFlowLedger.forecast.offer,offer);
          await open(owner);
          await press('[data-opening-flow=forecast-keep]',true);
          assert.ok(read().state.openingFlow.openForecast.settled);
          assert.equal(!!require('../class-actor-response').used(read(),'b'),quick);
          if(takeover){
            const actor=read().state.classStateByPlayerId.b;
            assert.equal(actor.spotlight,1);
            assert.equal(actor.actorRoles.current.id,'sage.sanctuary');
            assert.equal(actor.actorRoles.stored.length,1);
            assert.equal(read().openingFlowLedger.generation.instances[0].modifierId,'event-surge');
          }
        }else if(team){
          await evaluate('ensurePokemonBuildDataLoaded()');
          await waitFor('pokemonBuildDataReady()');
          assert.deepEqual(await evaluate("state.pokemonRecords.filter(p=>p.trainerId==='a').map(p=>legalMoveOptionsForPokemon(p,state.players[0],{pokemonRecord:p}).find(m=>m.name==='Weather Ball')?.sourceLabel)"),['Weather Ball Coverage','Weather Ball Coverage']);
          await evaluate("submitAndLockTeambuilderTeam('a')");
          await confirmRival('b','other-draft');
          await open(owner);
          assert.ok(await evaluate("state.battleTeams?.['Kanto:G3']?.a?.locked"));
          assert.deepEqual(read().state.battleTeams['Kanto:G3'].a.lockedSlots.filter(s=>s.pokemonRecordId).map(s=>s.setSnapshot.moves),[['Weather Ball'],['Weather Ball']]);
        }else{
          await press('[data-forecast-weather=raindance]');
          assert.ok(await evaluate("document.querySelector('[data-forecast-submit]').disabled"));
          await press('[data-forecast-target="1"]');
          await press('[data-forecast-game="1"][data-forecast-weather=raindance]');
          await press('[data-forecast-game="1"][data-forecast-weather=sunnyday]');
          await press('[data-forecast-submit=report]',true);
          await open(other);
          assert.equal(await evaluate("document.querySelectorAll('[data-forecast-submit]').length"),0);
          await open(host);
          await press('[data-forecast-submit=confirm]',true);
          await open(host);
          const saved=read(),d=saved.undoFoundation.decisions.at(-1);
          assert.deepEqual(saved.state.pokemonRecords.flatMap(p=>(p.effectBuffs||[]).map(b=>[p.id,b.amount])),[['second',4]]);
          await evaluate('els.activityLogTab.click()');
          await press('[data-server-undo="undo"][data-decision-id="'+d.id+'"]:not(:disabled)',true);
          assert.equal(read().castformForecastReports[0].status,'pending');
          assert.equal(read().state.pokemonRecords.find(p=>p.id==='second').effectBuffs?.length||0,0);
        }
      }
      assert.ok(sends.length);
      const v=read().version;
      for(const sent of voyage||release||collector?sends:[sends[0]]){
        assert.equal((await request(endpoint,sent,other.cookie)).status,403,sent.command);
        assert.equal((await request(endpoint,sent,owner.cookie)).status,200,sent.command);
        assert.equal(read().version,v);
      }
      assert.deepEqual(errors,[]);
      return;
    }
    const rocket=process.env.RIVAL_SAGA_ACTOR_ROCKET;
    if(rocket||process.env.RIVAL_SAGA_ACTOR_SILENCE){
      const {room,vow,silence,transformation}=require('./actor-silence-fixture');
      const [kind,mode='role']=(rocket||process.env.RIVAL_SAGA_ACTOR_SILENCE).split('-');
      const aura=kind==='aura',curtain=kind==='curtain',guard=kind==='shield'||mode==='stored',role=mode==='role',steal=mode==='steal';
      const rocketRoom=rocket&&require('./actor-rocket-fixture');
      const defend=kind==='defend',pair=kind==='pair'||defend,tm=kind==='tm'||kind==='upgrade';
      const source=rocket?(kind==='muscle'?rocketRoom.battle():role?rocketRoom.actions({fee:true}):steal?rocketRoom.pending({fee:true,paired:pair,asset:tm?'tm':'item'}):
        rocketRoom.settle(rocketRoom.pending({fee:true,role:rocketRoom.muscle}))):curtain?require('./actor-curtain-fixture').preview(mode,guard):
        room(aura?silence:vow,mode,{payday:aura,target:steal?'a':'c',shield:guard});
      if(defend)source.state.lingeringStatuses.push(require('../guardian-angel').apply({...source.state,gym:2},
        {id:'angel',playerId:'c'},new Date().toISOString()).effect);
      const page=rocket?'playerHub':'teambuilder',baseline=read(),game={...baseline,...source,id,members:baseline.members};
      delete game.battlePreparationReceipts;
      delete game.latestCompletedBattleTargets;
      game.state={...controlStateFixture(id),...source.state,activePlayerId:'b',activePage:page,scoringResetVersion:1,
        testMarker:id,testingTools:{demoMode:false}};
      for(const p of game.state.players){
        if(p.id==='b')p.siteUserId=owner.body.user.id;
        else if(p.id===(defend?'c':'a'))p.siteUserId=other.body.user.id;
        else delete p.siteUserId;
      }
      write(game);
      const sends=[];
      await call('Network.enable');
      socket.addEventListener('message',event=>{
        const {method,params}=JSON.parse(event.data);
        if(method==='Network.requestWillBeSent'&&params.request.url.endsWith('/player-teams')&&params.request.method==='POST')
          sends.push(JSON.parse(params.request.postData));
      });
      const open=async account=>{
        await call('Page.navigate',{url:'about:blank'});
        await waitFor("location.href==='about:blank'");
        const [name,value]=account.cookie.split('=');
        await call('Network.setCookie',{name,value,url:server.baseUrl});
        await call('Page.navigate',{url:server.baseUrl+'/?view=game&game='+id+'&page='+page});
        await waitFor("typeof state!=='undefined'&&state.testMarker==='class-d-browser'&&backendSync.hydrated&&currentPrivateGameplayView()?.effectStatus?.version===backendSync.version");
        await showReferee();
      };
      const press=async selector=>{await waitFor('!!document.querySelector('+JSON.stringify(selector)+')');await click(selector);};
      const api='/api/games/'+id;
      const actor=g=>g.state.classStateByPlayerId.b;
      const balance=g=>g.state.players.find(p=>p.id==='b').balance;
      async function finish(eventId){
        const priority=require('../referee-priority');
        for(let i=0;i<6;i++){
          const current=read(),e=current.state.interactionEvents.find(r=>r.id===eventId);
          if(e.status!=='open')break;
          const step=priority.currentInteractionPromptStep(e),order=priority.ensureInteractionPromptPriority(e,step,current.state);
          const input={activityId:e.id,promptId:step.id,requestId:eventId+'-pass-'+i,expectedVersion:current.version};
          const out=order.complete?await request(api+'/referee/resolve',{...input,playerId:'b'},owner.cookie):
            await request(api+'/referee/pass',{...input,playerId:order.currentPriorityPlayerId,hostDecision:true},host.cookie);
          assert.equal(out.status,200,out.body.error);
          if(order.complete)return;
        }
      }
      async function correct(choices){
        await call('Emulation.clearDeviceMetricsOverride');
        await open(host);
        await evaluate('els.activityLogTab.click()');
        for(const row of choices){
          // Wait for the server acknowledgement before opening the save on Windows.
          const version=await evaluate('backendSync.version');
          await press('[data-server-undo="undo"][data-decision-id="'+row.id+'"]:not(:disabled)');
          await waitFor('backendSync.version>'+version);
          assert.deepEqual(errors,[]);
          const restored=read();
          assert.equal(restored.undoFoundation.decisions.find(r=>r.id===row.id)?.status,'undone',row.type);
          assert.equal(await evaluate('backendSync.version'),restored.version);
        }
      }
      if(rocket){
        await call('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:false});
        await open(other);
        assert.equal(await evaluate('currentPrivateGameplayView().effectStatus.byPlayer.some(p=>p.playerId==="b")'),false);
        await open(owner);
        const before=read();
        if(kind==='muscle'){
          await press('[data-game-ribbon=sheet]');
          await press('#sheet-tab-abilities');
          assert.deepEqual(await evaluate(`[...document.querySelectorAll('[data-ability-key="class:rocket-grunt.grunt-muscle"] .ability-bonuses strong')].map(e=>e.textContent).sort()`),['+3 Levels','+6 Levels']);
          await evaluate('ensurePokemonBuildDataLoaded({renderOnLoad:false})');
          const result=await evaluate(`(()=>{
            const team=state.battleTeams[currentPhaseKey()].b,slot=team.lockedSlots[0],mon=findPokemonRecord(slot.pokemonRecordId);
            const full=sanitizeBattleTeamSlot(slot,'b',{playerId:'b',gymId:currentPhaseKey()});
            const effective=teambuilderEffectiveSlot(slot,mon);
            const text=teambuilderExportShowdownText({playerId:'b',slots:[slot]},activePlayer());
            const hp=teambuilderCalculatedStatsForSlot(effective,mon).hp;
            state.phaseState[currentPhaseKey()].currentPhase=state.currentPhase='battle-results';
            const after=teambuilderEffectiveSlot(slot,mon);
            return {level:full.set?.level,exported:text.includes('Level: '+effective.level),after:after.level,
              increase:hp>teambuilderCalculatedStatsForSlot(after,mon).hp};
          })()`);
          assert.deepEqual(result,{level:106,exported:true,after:100,increase:true});
          await open(owner);
          assert.equal(read().version,before.version);
          assert.deepEqual(read().state.battleTeams,before.state.battleTeams);
          assert.deepEqual(errors,[]);
          return;
        }
        let confirm;
        if(role){
          await press('[data-game-ribbon=sheet]');
          await press('#sheet-tab-abilities');
          await press('[data-class-picker="class:rocket-grunt.stick-up"]');
          await press('[data-stick-pick=owner][value=c]');
          await press('[data-stick-pick=asset][value=copy]');
          confirm='[data-stick-confirm]';
          assert.match(await evaluate('document.querySelector("[data-stick-confirm]").textContent'),/4,000/);
        }else if(steal){
          confirm='[data-mode=steal] [data-actor-confirm]';
          await waitFor('!!document.querySelector("[data-actor-stick]")');
          assert.ok(await evaluate('document.querySelector("[data-mode=steal] [data-actor-confirm]").disabled'));
          const first=await evaluate('document.querySelector("[data-actor-stick]").textContent');
          assert.doesNotMatch(first,tm?/Leftovers/:/Master Ball/);
          await evaluate('(()=>{const el=document.querySelector("[data-actor-stick]");el.selectedIndex=el.options.length-1;el.dispatchEvent(new Event("change",{bubbles:true}));})()');
          if(pair){
            assert.ok(await evaluate('document.querySelector("[data-mode=steal] [data-actor-confirm]").disabled'));
            await evaluate('(()=>{const el=document.querySelectorAll("[data-actor-stick]")[1];el.selectedIndex=el.options.length-1;el.dispatchEvent(new Event("change",{bubbles:true}));})()');
          }
          assert.match(await evaluate('document.querySelector("[data-stick-review]").textContent'),
            pair?/Copy 2.*Ultra Ball.*5,000 already paid/:tm?/Master Ball.*2,000 already paid.*No further cash/:/Copy 2.*3,000 already paid/);
        }else{
          const panel='[data-actor-panel][data-mode=quick] ';
          await press(panel+'[data-performance-pick="0"]');
          await press(panel+'[data-performance-pick="0"]');
          confirm=panel+'[data-performance-confirm]';
        }
        await waitFor('!!document.querySelector('+JSON.stringify(confirm)+')');
        assert.equal(read().version,before.version);
        assert.ok(await evaluate('(()=>{const el=document.querySelector('+JSON.stringify(confirm)+');el.scrollIntoView({block:"center",behavior:"instant"});const r=el.getBoundingClientRect();return r.width>0&&r.left>=-1&&r.right<=innerWidth+1})()'));
        await click(confirm);
        await waitFor('backendSync.version>'+before.version);
        const saved=read(),root=saved.state.interactionEvents.find(e=>e.status==='open');
        assert.equal(root.actorPlayerId,'b');
        assert.equal(root.payload.inventoryRecordId,tm?'tm':'copy');
        assert.equal(balance(saved),steal?10000:6000);
        if(steal){
          assert.equal(actor(saved).spotlight,1);
          assert.equal(actor(saved).actorRoles.current.id,rocketRoom.muscle);
          assert.equal(root.id,before.state.liveTable.currentPendingEventId);
        }
        assert.equal(sends.length,1);
        assert.equal((await request(api+'/player-teams',sends[0],other.cookie)).status,403);
        assert.equal((await request(api+'/player-teams',sends[0],owner.cookie)).body.duplicate,true);
        assert.equal(read().version,saved.version);
        await open(owner);
        assert.equal(await evaluate('state.liveTable.currentPendingEventId'),root.id);
        await finish(root.id);
        if(defend){
          await open(owner);
          assert.equal(await evaluate('!!document.querySelector("[data-insurance-confirm]")'),false);
          await open(other);
          const version=read().version;
          await press('[data-insurance-pokemon="c"]');
          await press('[data-insurance-confirm]');
          await waitFor('backendSync.version>'+version);
        }
        const settled=read();
        assert.equal(settled.state.players[1].inventory.some(i=>i.id===(tm?'tm':'copy')),!defend);
        if(defend)assert.ok(settled.state.players[2].inventory.some(i=>i.id==='copy'));
        if(pair){
          assert.ok(settled.state.players[1].inventory.some(i=>i.id==='second'));
          assert.equal(settled.state.doubleMajor.byPlayerId.a.infamy.current,1);
        }
        await correct(settled.undoFoundation.decisions.slice(before.undoFoundation.decisions.length).reverse());
        await open(owner);
        assert.deepEqual(actor(read()),actor(before));
        assert.deepEqual(read().state.players.map(p=>[p.balance,p.inventory]),before.state.players.map(p=>[p.balance,p.inventory]));
        assert.deepEqual(read().state.lingeringStatuses,before.state.lingeringStatuses);
        assert.deepEqual(errors,[]);
        return;
      }
      if(curtain){
        await open(other);
        assert.deepEqual(await evaluate('currentPrivateGameplayView().curtainCall'),[]);
        await call('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:false});
        await open(owner);
        const before=read();
        await press('[data-game-ribbon=sheet]');
        await press('#sheet-tab-abilities');
        const panel='[data-ability-key="class:fairy-tale-girl.curtain-call"][data-status=passive]';
        assert.match(await evaluate('document.querySelector('+JSON.stringify(panel)+')?.textContent'),/Parting Shot.*incoming/);
        await open(owner);
        assert.equal(read().version,before.version);
        await evaluate("claimProvisionalEffect({playerId:'b',inventoryRecordId:'shot',effectContractId:'parting-shot'})");
        await press('[data-parting-choice=p1]');
        await press('[data-parting-choice=p3]');
        assert.equal(await evaluate('document.querySelectorAll("[data-curtain-curse]").length'),2);
        assert.ok(await evaluate('(()=>{const el=document.querySelector("[data-curtain-curse=second]");el.scrollIntoView({block:"center",behavior:"instant"});const r=el.getBoundingClientRect();return r.width>0&&r.left>=-1&&r.right<=innerWidth+1})()'));
        await press('[data-curtain-curse=second]');
        await evaluate(`for(const [key,value] of Object.entries({selectedBattleSpecies:'Gible',ability:'Sand Veil',move0:'Tackle'})){
          const input=document.querySelector('[data-parting-set="'+key+'"]');input.value=value;
          input.dispatchEvent(new Event('input',{bubbles:true}));
        }`);
        const parent=await evaluate('confirmProvisionalDeclaration()');
        assert.ok(parent?.payload?.serverRefereeOwned,JSON.stringify(errors));
        const prep=sends.find(c=>c.command==='prepare-parting-shot');
        assert.equal(prep.curseId,'second');
        const saved=read(),endpoint=api+'/player-teams';
        assert.equal((await request(endpoint,prep,other.cookie)).status,403);
        assert.equal((await request(endpoint,prep,owner.cookie)).body.duplicate,true);
        assert.equal(read().version,saved.version);
        await finish(parent.id);
        const swapped=read(),child=swapped.state.interactionEvents.find(e=>e.payload?.classAbility==='curtain-call');
        assert.equal(child?.payload.targetPokemonId,'p3');
        assert.equal(swapped.state.battleTeams['Kanto:G3'].b.lockedSlots[0].pokemonRecordId,'p3');
        assert.deepEqual(swapped.state.lingeringStatuses.slice(0,2).map(r=>r.status),['active','cleansed']);
        await open(owner);
        assert.equal(await evaluate('state.liveTable.currentPendingEventId'),child.id);
        await finish(child.id);
        const settled=read();
        assert.equal(settled.state.lingeringStatuses.some(r=>r.sourceEffectId===child.id),!guard);
        if(guard)assert.equal(settled.state.lingeringStatuses.find(r=>r.id==='shield').status,'consumed');
        assert.deepEqual(actor(settled),actor(before));
        await correct(settled.undoFoundation.decisions.slice(saved.undoFoundation.decisions.length).reverse());
        await open(owner);
        assert.deepEqual(read().state.lingeringStatuses,before.state.lingeringStatuses);
        assert.equal(read().state.battleTeams['Kanto:G3'].b.lockedSlots[0].pokemonRecordId,'p1');
        assert.equal(read().state.liveTable.currentPendingEventId,parent.id);
        assert.deepEqual(errors,[]);
        return;
      }
      const offer='currentPrivateGameplayView().'+(role?'fairyTale':'actorCopies')+'.find(o=>o.playerId==="b")';
      await open(other);
      assert.equal(await evaluate(offer),undefined);
      await call('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:false});
      await open(owner);
      const before=read(),initial=await evaluate(offer);
      assert.ok(initial);
      let confirm;
      if(role){
        if(aura){
          confirm='dialog[open] [data-aura=use]';
          await waitFor('!!document.querySelector("dialog[open] [data-aura=use]")');
          assert.match(await evaluate('document.querySelector("dialog[open]").textContent'),/Payday.*1,000/);
        }else{
          await press('[data-game-ribbon=sheet]');
          await press('#sheet-tab-abilities');
          await press('[data-class-picker="class:fairy-tale-girl.vow-of-silence"]');
          await waitFor('document.activeElement.id==="fairyTalePanel"');
          await press('#fairyTalePanel button');
          await press('dialog[open] [data-choice=pokemonId]');
          confirm='dialog[open] [data-submit]';
        }
      }else{
        const box='[data-mode='+mode+'] ';
        if(steal){
          await waitFor('!!document.querySelector("[data-mode=steal] [data-actor-role]")');
          await evaluate('document.querySelector("[data-mode=steal] [data-actor-role]").value='+JSON.stringify(transformation));
        }
        if(aura){
          await waitFor('!!document.querySelector("[data-actor-aura]")');
          assert.match(await evaluate('document.querySelector("[data-actor-aura]").parentElement.textContent'),/1,000.*Payday/);
        }else if(steal){
          assert.ok(await evaluate('document.querySelector("[data-mode=steal] [data-actor-confirm]").disabled'));
          await evaluate('(()=>{const select=document.querySelector("[data-actor-vow]");select.value="p1";select.dispatchEvent(new Event("change",{bubbles:true}))})()');
        }else await press(box+'[data-performance-pick="0"]');
        confirm=box+(steal||aura?'[data-actor-confirm]':'[data-performance-confirm]');
      }
      await waitFor('!!document.querySelector('+JSON.stringify(confirm+':not(:disabled)')+')');
      assert.equal(read().version,before.version);
      assert.ok(await evaluate('(()=>{const el=document.querySelector('+JSON.stringify(confirm)+');el.scrollIntoView({block:"center",behavior:"instant"});const r=el.getBoundingClientRect();return r.width>0&&r.left>=-1&&r.right<=innerWidth+1&&r.top>=-1&&r.bottom<=innerHeight+1})()'));
      await click(confirm);
      await waitFor('backendSync.version>'+before.version);
      const saved=read(),d=saved.undoFoundation.decisions.at(-1);
      assert.equal(sends.length,1);
      const endpoint='/api/games/'+id+'/player-teams';
      assert.equal((await request(endpoint,sends[0],other.cookie)).status,403);
      const retry=await request(endpoint,sends[0],owner.cookie);
      assert.equal(retry.body.duplicate,true,retry.body.error);
      assert.equal(read().version,saved.version);
      const root=saved.state.interactionEvents.find(e=>e.status==='open');
      assert.equal(root.actorPlayerId,'b');
      assert.equal(root.payload.targetPokemonId,aura?steal?'p0':'p2':'p1');
      assert.equal(balance(saved),balance(before)-(aura?1000:0));
      if(steal){
        assert.equal(actor(saved).spotlight,1);
        assert.equal(actor(saved).actorRoles.current.id,transformation);
        assert.equal(root.id,initial.eventId);
      }else if(role)assert.equal(actor(saved).actorRoles.current.spent,!aura);
      else assert.equal(d.quickChange.mode,'quick');
      await open(owner);
      assert.equal(await evaluate(offer),undefined);
      await finish(root.id);
      const settled=read();
      const statuses=settled.state.lingeringStatuses.filter(r=>r.type==='curse-silencing'&&r.sourceEffectId===root.id);
      if(guard){
        assert.deepEqual(statuses,[]);
        assert.equal(settled.state.lingeringStatuses.find(r=>r.type==='substitute-attached').status,'consumed');
      }else{
        assert.equal(statuses[0].actorPlayerId,'b');
        assert.deepEqual(statuses[0].affectedRosterInstanceIds,[root.payload.targetPokemonId]);
      }
      await correct(settled.undoFoundation.decisions.slice(saved.undoFoundation.decisions.length-1).reverse());
      await open(owner);
      assert.deepEqual(actor(read()),actor(before));
      assert.equal(balance(read()),balance(before));
      assert.deepEqual(await evaluate(offer),initial);
      assert.deepEqual(errors,[]);
      return;
    }
    if(process.env.RIVAL_SAGA_ACTOR_TAMER||process.env.RIVAL_SAGA_ACTOR_TRIGGER){
      const {dragons,silence,trial,fairy}=require('./actor-trigger-fixture');
      const {room:setup,swap,roar}=require('./actor-tamer-fixture');
      const sends=[];
      await call('Network.enable');
      socket.addEventListener('message',event=>{
        const {method,params}=JSON.parse(event.data);
        if(method==='Network.requestWillBeSent'&&params.request.url.endsWith('/player-teams')&&params.request.method==='POST')
          sends.push(JSON.parse(params.request.postData));
      });
      const mode=process.env.RIVAL_SAGA_ACTOR_TRIGGER||process.env.RIVAL_SAGA_ACTOR_TAMER;
      const trigger=mode==='roar',steal=mode==='steal',dragon=mode==='trial',shield=mode==='shield';
      const transformation=mode==='transformation'||shield;
      const page=dragon?'playerHub':trigger?'battlePhase':'teambuilder',trainer=dragon?'ninja':'b';
      const source=dragon?dragons():transformation?silence({shield}):trigger?swap():setup(mode,{pay:['a'],paired:steal});
      if(trigger||transformation)source.state.scoringResetVersion=1;
      const room=read(),game={...room,...source,id,members:room.members};
      if(!dragon){
        delete game.battlePreparationReceipts;
        delete game.latestCompletedBattleTargets;
      }
      game.state={...controlStateFixture(id),...source.state,activePlayerId:trainer,activePage:page,testMarker:id,testingTools:{demoMode:false}};
      for(const p of game.state.players){
        if(p.id===trainer)p.siteUserId=owner.body.user.id;
        else if(p.id==='c'||p.id==='third')delete p.siteUserId;
        else p.siteUserId=other.body.user.id;
      }
      write(game);
      if(dragon){
        const url='/api/games/'+id+'/state';
        const incoming=(await request(url,null,host.cookie)).body.state;
        incoming.phaseState['Kanto:G3'].flowState='endGym';
        incoming.log.unshift({id:'trial-end',type:'gameflow-advance',undoable:true,undoData:{actionType:'undoPhaseAdvance'}});
        const result=await request(url,{expectedVersion:read().version,state:incoming},host.cookie,'PUT');
        assert.equal(result.status,200,result.body.error);
      }else if(transformation){
        // In a connected game the first read initializes the Series routes before play.
        const initial=await request('/api/games/'+id+'/state',null,host.cookie);
        assert.equal(initial.status,200,initial.body.error);
        const priority=require('../referee-priority');
        for(let i=0;i<5;i++){
          const current=read(),root=current.state.interactionEvents[0];
          if(root.status!=='open')break;
          const step=priority.currentInteractionPromptStep(root);
          const order=priority.ensureInteractionPromptPriority(root,step,current.state);
          const input={requestId:'resolve-'+i,activityId:root.id,promptId:step.id,expectedVersion:current.version};
          const url='/api/games/'+id+'/referee/';
          const response=order.complete?await request(url+'resolve',{...input,playerId:'a'},other.cookie):
            await request(url+'pass',{...input,playerId:order.currentPriorityPlayerId,hostDecision:true},host.cookie);
          assert.equal(response.status,200,response.body.error);
        }
        assert.equal(read().state.interactionEvents[0].status,'resolved');
      }
      const open=async account=>{
        await call('Page.navigate',{url:'about:blank'});
        await waitFor("location.href==='about:blank'");
        const [name,value]=account.cookie.split('=');
        await call('Network.setCookie',{name,value,url:server.baseUrl});
        await call('Page.navigate',{url:server.baseUrl+'/?view=game&game='+id+'&page='+page});
        await waitFor("typeof state!=='undefined'&&state.testMarker==='class-d-browser'&&backendSync.hydrated&&currentPrivateGameplayView()?.effectStatus?.version===backendSync.version");
        await showReferee();
      };
      const press=async selector=>{await waitFor('!!document.querySelector('+JSON.stringify(selector)+')');await click(selector);};
      const field=dragon?'starterTrialOptions':transformation?'fairyTale':trigger?'ancientRoar':mode==='role'?'dragonsPresenceOptions':'actorCopies';
      const offers='currentPrivateGameplayView().'+field;
      const actor=g=>g.state.classStateByPlayerId[trainer];
      const balance=g=>g.state.players.find(p=>p.id===trainer).balance;
      await open(other);
      assert.equal(await evaluate(offers+'.length'),0);
      await call('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:false});
      await open(owner);
      if(shield){
        assert.equal(await evaluate(offers+'.length'),0);
        assert.equal(await evaluate('!!document.querySelector("dialog[open] [data-choice=ability]")'),false);
        const protection=()=>read().state.lingeringStatuses.find(r=>r.type==='substitute-attached');
        assert.equal(protection().status,'consumed');
        const resolution=read().undoFoundation.decisions.at(-1);
        await open(host);
        await evaluate('els.activityLogTab.click()');
        await press('[data-server-undo="undo"][data-decision-id="'+resolution.id+'"]:not(:disabled)');
        await until(()=>protection().status==='active','Restored Substitute');
        assert.equal(read().state.interactionEvents[0].status,'open');
        assert.deepEqual(errors,[]);
        return;
      }
      assert.equal(await evaluate(offers+'.length'),dragon?3:1);
      const before=read();
      if(transformation||dragon){
        const key='class:'+(dragon?trial:fairy);
        const form=dragon?'[data-trial-command=dragon-trial]':'#fairyTalePanel';
        if(transformation)await press('dialog[open] [data-close]');
        await press('[data-game-ribbon=sheet]');
        await press('#sheet-tab-abilities');
        for(const [launcher,button] of [
          ['','[data-class-picker="'+key+'"]'],
          ['#phaseAgendaToggle','#agendaAbilities [data-review-ability="'+key+'"]'],
          ['#liveRefereeLauncher','#liveRefereePanel [data-review-ability="'+key+'"]']
        ]){
          if(launcher&&(launcher!=='#liveRefereeLauncher'||await evaluate('state.liveRefereeCollapsed')))await press(launcher);
          await waitFor('!!document.querySelector('+JSON.stringify(button)+')?.offsetWidth');
          await click(button);
          await waitFor('document.activeElement.matches('+JSON.stringify(form)+')&&document.activeElement.offsetWidth>0');
          assert.equal(read().version,before.version);
        }
        if(transformation)await press('#fairyTalePanel button');
      }
      let confirm;
      if(transformation){
        await waitFor('!!document.querySelector("dialog[open] [data-choice=ability]")');
        await evaluate("for(const label of ['Moonblast','Levitate'])[...document.querySelectorAll('dialog[open] [data-choice]')].find(b=>b.textContent===label).click()");
        confirm='dialog[open] [data-submit]';
      }else if(dragon){
        confirm='[data-trial-command=dragon-trial][data-starter-trial="n-1"]';
      }else if(trigger)confirm='[data-roar-pick=new]';
      else if(mode==='role'){
        await evaluate('ensurePokemonBuildDataLoaded()');
        await waitFor('pokemonBuildDataReady()');
        await press('[data-game-ribbon=teambuilder]');
        for(const key of ['targetPlayerId','pokemonId','buffId'])await press('[data-dragon-choose='+key+']');
        confirm='[data-dragon-confirm]';
      }else if(steal){
        const box='[data-mode=steal] ';
        confirm=box+'[data-actor-confirm]';
        await waitFor('!!document.querySelector("[data-actor-presence]")');
        const select=async (key,i,v)=>evaluate('(()=>{const el=document.querySelectorAll('+JSON.stringify(box+key)+')['+i+'];el.value='+JSON.stringify(v)+';el.dispatchEvent(new Event("change",{bubbles:true}))})()');
        await select('[data-actor-presence]',0,'0');
        await select('[data-actor-presence]',1,'0');
        assert.equal(await evaluate('document.querySelector("[data-mode=steal] [data-actor-confirm]").disabled'),true);
        await select('[data-actor-presence]',1,'2');
        await select('[data-actor-role]',0,roar);
      }else{
        const box='[data-mode=quick] [data-performance] ';
        for(let i=0;i<3;i++)await press(box+'[data-performance-pick="0"]');
        confirm=box+'[data-performance-confirm]';
        assert.match(await evaluate('document.querySelector('+JSON.stringify(box.trim())+').textContent'),/1,000.*Payday/);
      }
      await waitFor('!!document.querySelector('+JSON.stringify(confirm+':not(:disabled)')+')');
      assert.equal(read().version,before.version);
      assert.ok(await evaluate('(()=>{const el=document.querySelector('+JSON.stringify(confirm)+');el.scrollIntoView({block:"center",behavior:"instant"});const r=el.getBoundingClientRect();return r.width>0&&r.left>=-1&&r.right<=innerWidth+1&&r.top>=-1&&r.bottom<=innerHeight+1})()'));
      await click(confirm);
      await until(()=>{assert.deepEqual(errors,[]);return read().version>before.version;},'Saved '+mode);
      const saved=read(),d=saved.undoFoundation.decisions.at(-1);
      assert.equal(sends.length,1);
      const endpoint='/api/games/'+id+'/player-teams';
      assert.equal((await request(endpoint,sends[0],other.cookie)).status,403);
      const retry=await request(endpoint,sends[0],owner.cookie);
      assert.equal(retry.body.duplicate,true,retry.body.error);
      assert.equal(read().version,saved.version);
      if(dragon||transformation){
        const mon=saved.state.pokemonRecords.find(p=>p.id===(dragon?'n-1':'gible0'));
        assert.equal(mon.effectBuffs.length,2);
        assert.ok(mon.effectBuffs.every(b=>b.roleId===(dragon?trial:fairy)&&b.duration==='permanent'));
        assert.deepEqual(actor(saved),actor(before));
        if(dragon)assert.equal(mon.effectBuffs[0].amount,3);
        else assert.equal(mon.effectBuffs[1].abilityName,'Levitate');
      }else if(trigger){
        assert.equal(d.incomingId,'new');
        await open(other);
        await waitFor('!!document.querySelector("form[data-roar-id]")');
      }else{
        assert.equal(balance(saved),balance(before)-1000);
        if(steal){
          assert.equal(actor(saved).spotlight,1);
          assert.equal(actor(saved).actorRoles.current.id,roar);
          assert.deepEqual(saved.state.interactionEvents[0].payload.targetPokemonIds,['mon-a','mon-c']);
        }else if(mode==='quick')assert.equal(d.quickChange.mode,'quick');
        else assert.equal(actor(saved).actorRoles.current.spent,true);
      }
      await open(owner);
      assert.equal(await evaluate(offers+'.length'),dragon?2:0);
      await call('Emulation.clearDeviceMetricsOverride');
      await open(host);
      await evaluate('els.activityLogTab.click()');
      const prior=before.undoFoundation.decisions.at(-1);
      if(dragon||transformation){
        await waitFor("serverUndoLoadedKey===serverUndoContextKey()&&!!serverUndoView");
        assert.ok(await evaluate('serverUndoView.decisions.find(d=>d.id==='+JSON.stringify(prior.id)+')?.blockedReason'));
      }
      await press('[data-server-undo="undo"][data-decision-id="'+d.id+'"]:not(:disabled)');
      await until(()=>{assert.deepEqual(errors,[]);return read().undoFoundation.decisions.find(r=>r.id===d.id)?.status==='undone';},'Corrected '+mode);
      await open(owner);
      assert.deepEqual(actor(read()),actor(before));
      assert.equal(balance(read()),balance(before));
      assert.equal(await evaluate(offers+'.length'),dragon?3:1);
      if(dragon||transformation){
        await open(host);
        await evaluate('els.activityLogTab.click()');
        await press('[data-server-undo="undo"][data-decision-id="'+prior.id+'"]:not(:disabled)');
        await until(()=>{assert.deepEqual(errors,[]);return read().undoFoundation.decisions.find(r=>r.id===prior.id)?.status==='undone';},'Restored trigger');
        await open(owner);
        assert.equal(await evaluate(offers+'.length'),0);
        if(dragon)assert.equal(read().state.phaseState['Kanto:G3'].flowState,'shopping');
        else assert.equal(read().state.interactionEvents[0].status,'open');
      }
      assert.deepEqual(errors,[]);
      return;
    }
    if(process.env.RIVAL_SAGA_ACTOR_DRAGON){
      const {actor,immediate,badge,calling}=require('./actor-dragon-fixture');
      const [kind,mode]=process.env.RIVAL_SAGA_ACTOR_DRAGON.split('-');
      const route=kind==='calling',ability=route?calling:badge,page=route?'actionPhase':'teambuilder';
      const source=mode?immediate(ability,mode==='quick'):actor(ability);
      const room=read(),game={...room,...source,id,members:room.members};
      const trainer=mode?'b':'a';
      delete game.battlePreparationReceipts;
      delete game.latestCompletedBattleTargets;
      game.state={...controlStateFixture(id),...source.state,activePlayerId:trainer,activePage:page,testMarker:id,testingTools:{demoMode:false}};
      for(const p of game.state.players){
        if(p.id===trainer)p.siteUserId=owner.body.user.id;
        else if(p.id==='c')delete p.siteUserId;
        else p.siteUserId=other.body.user.id;
      }
      write(game);
      const open=async account=>{
        await call('Page.navigate',{url:'about:blank'});
        await waitFor("location.href==='about:blank'");
        const [name,value]=account.cookie.split('=');
        await call('Network.setCookie',{name,value,url:server.baseUrl});
        await call('Page.navigate',{url:server.baseUrl+'/?view=game&game='+id+'&page='+page});
        await waitFor("typeof state!=='undefined'&&state.testMarker==='class-d-browser'&&backendSync.hydrated&&currentPrivateGameplayView()?.effectStatus?.version===backendSync.version");
        await showReferee();
      };
      const press=async selector=>{await waitFor('!!document.querySelector('+JSON.stringify(selector)+')');await click(selector);};
      const enterRoute=async()=>{
        await evaluate("v2SetSelectedActionDestination('routes');render()");
        await waitFor('!!document.querySelector("[data-v2-route-enter],[data-dragon-call],[data-dragon-pick]")');
        if(await evaluate('!!document.querySelector("[data-v2-route-enter]")'))await click('[data-v2-route-enter]');
      };
      const ownerRole=g=>g.state.classStateByPlayerId[trainer].actorRoles?.current;
      const balance=g=>g.state.players.find(p=>p.id===trainer)[route?'balance':'badgePoints'];
      const pending='currentPrivateGameplayView().dragonCallingOptions.find(r=>r.pending)?.pending?.options';
      const field=mode?'actorCopies':route?'dragonCallingOptions':'badgeOfferingOptions';
      await open(other);
      assert.equal(await evaluate('currentPrivateGameplayView().'+field+'.length'),0);
      await call('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:false});
      await open(owner);
      const before=read();
      let confirm;
      if(mode){
        const box='[data-mode='+mode+'] [data-performance] ';
        await press(box+'[data-performance-pick="0"]');
        if(route)await press(box+'[data-performance-pick="1"]');
        const review=await evaluate('document.querySelector('+JSON.stringify(box.trim())+').textContent');
        assert.match(review,route?/Route 1.*Flying.*1 Action.*2,000/:/1 Badge.*slot 1.*3 tiers.*no Gym result Badges/i);
        confirm=box+'[data-performance-confirm]';
      }else if(route){
        await enterRoute();
        confirm='[data-dragon-call=Flying]';
      }else{
        await evaluate('ensurePokemonBuildDataLoaded()');
        await waitFor('pokemonBuildDataReady()');
        await press('[data-game-ribbon=teambuilder]');
        confirm='[data-badge-slot="0"]';
      }
      await waitFor('!!document.querySelector('+JSON.stringify(confirm)+')');
      assert.equal(balance(read()),balance(before));
      assert.ok(await evaluate('(()=>{const el=document.querySelector('+JSON.stringify(confirm)+');el.scrollIntoView({block:"center",behavior:"instant"});const r=el.getBoundingClientRect();return r.width>0&&r.left>=-1&&r.right<=innerWidth+1&&r.top>=-1&&r.bottom<=innerHeight+1})()'));
      await click(confirm);
      await until(()=>{assert.deepEqual(errors,[]);return balance(read())===balance(before)-(route?2000:1);},'Committed '+ability);
      const charged=read(),d=charged.undoFoundation.decisions.at(-1);
      if(mode){
        assert.equal(d.quickChange.mode,mode);
        assert.deepEqual(ownerRole(charged),ownerRole(before));
      }else assert.equal(ownerRole(charged).spent,true);
      await call('Emulation.clearDeviceMetricsOverride');
      if(route){
        await waitFor(pending+'?.length===4');
        const options=await evaluate(pending);
        await open(other);
        assert.equal(await evaluate(pending),undefined);
        await open(host);
        assert.equal(await evaluate(pending),undefined);
        await open(owner);
        assert.deepEqual(await evaluate(pending),options);
        if(!mode)await enterRoute();
        await press((mode?'[data-copy-route] ':'')+'[data-dragon-pick="'+options[0].id+'"]');
        await until(()=>{assert.deepEqual(errors,[]);return read().state.rosterAcquisitions?.at(-1)?.playerId===trainer;},'Saved Dragon Calling claim');
        assert.equal(balance(read()),balance(charged));
      }else{
        await open(other);
        assert.equal(await evaluate('SagaTeamFormRules.badgeOffering(state,"'+trainer+'")'),undefined);
        await open(owner);
        assert.equal(await evaluate('SagaTeamFormRules.badgeOffering(state,"'+trainer+'")?.slotIndex'),0);
      }
      await open(host);
      await evaluate('els.activityLogTab.click()');
      await press('[data-server-undo="'+(route?'undo-action':'undo')+'"][data-decision-id="'+d.id+'"]:not(:disabled)');
      await until(()=>{assert.deepEqual(errors,[]);return balance(read())===balance(before);},'Restored copied cost');
      await open(owner);
      assert.deepEqual(ownerRole(read()),ownerRole(before));
      assert.equal(await evaluate('currentPrivateGameplayView().'+field+'.length'),1);
      assert.deepEqual(read().state.badgeOfferings,before.state.badgeOfferings);
      assert.deepEqual(read().state.rosterAcquisitions||[],before.state.rosterAcquisitions||[]);
      assert.deepEqual(errors,[]);
      return;
    }
    if(process.env.RIVAL_SAGA_ACTOR_HIKER){
      const trail=process.env.RIVAL_SAGA_ACTOR_HIKER==='trail';
      const ability=trail?'hiker.old-trail':'hiker.random-find',api='/api/games/'+id;
      const g={...read(),...require('./plasma-grunt-fixture').openingFixture(id)},s=g.state;
      s.players[0].trainerClass=s.classStateByPlayerId.ninja.className='Actor';
      s.players[0].siteUserId=owner.body.user.id;
      s.players[1].siteUserId=other.body.user.id;
      write(g);
      const open=async(account,page='battlePhase')=>{
        await call('Page.navigate',{url:'about:blank'});
        await waitFor("location.href==='about:blank'");
        const [name,value]=account.cookie.split('=');
        await call('Network.setCookie',{name,value,url:server.baseUrl});
        await call('Page.navigate',{url:server.baseUrl+'/?view=game&game='+id+'&page='+page});
        await waitFor("typeof state!=='undefined'&&state.testMarker==='class-d-browser'&&backendSync.hydrated&&currentPrivateGameplayView()?.effectStatus?.version===backendSync.version");
        await showReferee();
      };
      const press=async selector=>{await waitFor('!!document.querySelector('+JSON.stringify(selector)+')');await click(selector);};
      const start=await request(api+'/opening-flow',{command:'start',profile:'weighted',gymKey:'Kanto:G1',requestId:'begin',expectedVersion:g.version},host.cookie);
      assert.equal(start.status,200,start.body.error);
      await open(other);
      assert.equal(await evaluate('!!document.querySelector("[data-actor-role]")'),false);
      await call('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:false});
      await open(owner);
      await waitFor('!!document.querySelector("[data-actor-role]")');
      const label=await evaluate('Array.from(document.querySelector("[data-actor-role]").options).find(o=>o.value==='+JSON.stringify(ability)+').text');
      assert.doesNotMatch(label,/Integration pending/);
      await evaluate('document.querySelector("[data-actor-role]").value='+JSON.stringify(ability));
      await press('[data-actor-confirm]');
      const current=game=>game.state.classStateByPlayerId.ninja.actorRoles?.current;
      const before=await until(()=>current(read()),'Committed Hiker Role');
      assert.equal(before.id,ability);
      await call('Emulation.clearDeviceMetricsOverride');
      await open(host);
      await press('[data-opening-flow="advance"]:not(:disabled)');
      await until(()=>read().state.openingFlow?.stage==='gym-start','Gym Start');
      const reward=game=>game.state.players[0].inventory.filter(row=>row.sourceType===(trail?'class-old-trail':'class-random-find'));
      let page='battlePhase';
      const explore=async()=>{
        await open(owner,page);
        await evaluate("v2SetSelectedActionDestination('routes');render()");
        await waitFor('!!document.querySelector("[data-v2-route-enter],[data-v2-route-confirm]")');
        if(await evaluate('!!document.querySelector("[data-v2-route-enter]")'))await click('[data-v2-route-enter]');
        await press('[data-v2-route-confirm="1"]');
        await until(()=>{assert.deepEqual(errors,[]);return reward(read()).length===1;},'Saved Old Trail');
      };
      if(trail){
        // Keep the authenticated Casting Call and jump over unrelated Modifier and Event setup.
        await call('Page.navigate',{url:'about:blank'});
        await waitFor("location.href==='about:blank'");
        const action=read(),state=action.state;
        assert.equal(state.players[0].inventory.length,0);
        state.phase=state.currentPhase='action';
        state.phaseState['Kanto:G1']={currentPhase:'action',flowState:'action'};
        delete action.openingFlowLedger;
        delete state.openingFlow;
        state.activePage=page='actionPhase';
        state.v2={};
        state.actionPhaseState={selections:{},seriesTrackers:{}};
        require('../provisional-declaration-runtime').actionGymState(state,{create:true}).turnOrderPlayerIds=state.players.map(p=>p.id);
        const catalog=require('../versions/next-action-phase/implementation/route-pokemon-catalog').buildV2RoutePokemonCatalog().catalog;
        state.v2.routeEncounterBySeriesId={Kanto:require('../versions/next-action-phase/implementation/route-encounter-engine').createV2RouteSeriesState({pokemonCatalog:catalog,seriesId:'Kanto'})};
        action.version++;
        write(action);
        await explore();
      }
      const saved=read(),[item]=reward(saved);
      assert.equal(reward(saved).length,1);
      assert.deepEqual(current(saved),before);
      const picks=trail&&Object.values(saved.oldTrailReplay)[0];
      if(trail){
        assert.equal(item.catalogId,'extra-encounter-token');
        assert.equal(picks.length,3);
        assert.equal(saved.state.v2.routeEncounterBySeriesId.Kanto.routes[0].encounterResults.length,1);
        await open(other,page);
        const known=await evaluate('state.v2.routeEncounterBySeriesId.Kanto.routes[0].publicDiscoveryResidentIds');
        assert.ok(picks.every(id=>known.includes(id)));
      }else assert.ok(require('../modifier-development-commands').itemPool().some(p=>p.id===item.catalogId));
      await open(owner,page);
      assert.equal(await evaluate('state.players[0].inventory.some(row=>row.id==='+JSON.stringify(item.id)+')'),true);
      const d=trail?require('../action-undo-groups').groups(saved)[0]:saved.undoFoundation.decisions.find(row=>row.item?.id===item.id);
      const command=trail?'undo-action':'undo';
      assert.equal((await request(api+'/undo',{command,decisionId:d.id,expectedVersion:saved.version,requestId:'wrong'},other.cookie)).status,403);
      await open(host,page);
      await evaluate('els.activityLogTab.click()');
      await press('[data-server-undo="'+command+'"][data-decision-id="'+d.id+'"]:not(:disabled)');
      await until(()=>{assert.deepEqual(errors,[]);return !reward(read()).length;},'Host correction');
      await open(owner,page);
      assert.equal(await evaluate('state.players[0].inventory.some(row=>row.id==='+JSON.stringify(item.id)+')'),false);
      assert.deepEqual(current(read()),before);
      if(trail){
        const visible=await evaluate('state.v2.routeEncounterBySeriesId.Kanto.routes[0].publicDiscoveryResidentIds');
        assert.ok(picks.every(id=>visible.includes(id)));
        await explore();
        assert.deepEqual(read().oldTrailReplay,saved.oldTrailReplay);
      }
      assert.deepEqual(errors,[]);
      return;
    }
    if(process.env.RIVAL_SAGA_ACTOR_FORECAST){
      const f=require('./actor-forecast-fixture'),mode=process.env.RIVAL_SAGA_ACTOR_FORECAST;
      const pair=mode==='pair'||mode==='quick-pair',copyMode=mode==='quick-pair'?'quick':mode;
      const copy=['quick','support'].includes(copyMode),trainer=copy?'b':'a';
      const source=mode==='quick-pair'?require('./protagonist-performance-fixture').teamCopy('forecast-pairing',{quick:true}):
        pair?f.actor():copy?f.immediate(mode):f.ready();
      const room=read(),page=pair?'teambuilder':'shop';
      if(mode==='shelter')f.withBreeder(source);
      const g={...room,...source,id,members:room.members};
      delete g.battlePreparationReceipts;
      delete g.latestCompletedBattleTargets;
      g.state={...controlStateFixture(id),...source.state,activePlayerId:trainer,activePage:page,testMarker:id,testingTools:{demoMode:false}};
      for(const p of g.state.players){
        if(p.id===trainer)p.siteUserId=owner.body.user.id;
        else if(p.id==='a'||p.id==='rescue')p.siteUserId=other.body.user.id;
        else delete p.siteUserId;
      }
      write(g);
      async function load(account){
        await call('Page.navigate',{url:'about:blank'});
        const [name,value]=account.cookie.split('=');
        await call('Network.setCookie',{name,value,url:server.baseUrl});
        await call('Page.navigate',{url:server.baseUrl+'/?view=game&game='+id+'&page='+page});
        await delay(250);
        await waitFor("typeof state!=='undefined'&&state.testMarker==='class-d-browser'&&backendSync.hydrated&&currentPrivateGameplayView()?.effectStatus?.version===backendSync.version");
        await showReferee();
      }
      const press=async selector=>{
        await waitFor('!!document.querySelector('+JSON.stringify(selector)+')');
        await click(selector);
      };
      const field=copy?'actorCopies':pair?'forecastPairingOptions':'forecastTransferOptions';
      const count='currentPrivateGameplayView().'+field+'.length';
      const player=game=>game.state.players.find(p=>p.id===trainer);
      const role=game=>game.state.classStateByPlayerId[trainer].actorRoles?.current;
      await load(other);
      assert.equal(await evaluate(count),0);
      await call('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:false});
      await load(owner);
      assert.equal(await evaluate(count),1);
      const before=read();
      let confirm;
      if(copy){
        const box='[data-mode='+copyMode+'] [data-performance] ';
        if(pair)await press(box+'[data-performance-pick="1"]');
        await press(box+'[data-performance-pick="'+(pair?0:1)+'"]');
        await press(box+'[data-performance-pick="0"]');
        const detail=await evaluate('document.querySelector('+JSON.stringify(box.trim())+').innerText');
        if(pair)assert.match(detail,/\$3,000 for this move until Gym end/);
        else{
          assert.match(detail,/Drizzle/);
          assert.match(detail,/\$5,000/);
          assert.match(detail,/Release/);
        }
        confirm=box+'[data-performance-confirm]';
      }else{
        await press('[data-game-ribbon='+page+']');
        if(pair){
          await evaluate('ensurePokemonBuildDataLoaded()');
          await waitFor('pokemonBuildDataReady()');
          assert.match(await evaluate("document.querySelector('[data-ft-panel=pair] h3').textContent"),/1 remaining/);
        }
        await press('[data-ft-recipient='+(pair?'mon0':'mon2')+']');
        if(pair)assert.equal(await evaluate("document.querySelectorAll('[data-ft-entry]').length"),49);
        await press('[data-ft-entry="1"]');
        confirm='[data-ft-confirm]:not(:disabled)';
      }
      assert.equal(read().version,before.version);
      await waitFor('!!document.querySelector('+JSON.stringify(confirm)+')');
      assert.ok(await evaluate('(()=>{const el=document.querySelector('+JSON.stringify(confirm)+');el.scrollIntoView({block:"center",behavior:"instant"});const r=el.getBoundingClientRect();return r.width>0&&r.left>=-1&&r.right<=innerWidth+1&&r.top>=-1&&r.bottom<=innerHeight+1})()'));
      await click(confirm);
      if(mode==='shelter'){
        await until(()=>role(read()).spent,'Transfer declaration committed');
        await load(owner);
        assert.equal(await evaluate('!!document.querySelector("[data-shelter-response]")'),false);
        for(const choice of ['pass','claim']){
          await load(other);
          const version=read().version;
          await press('[data-shelter-response='+choice+']');
          await until(()=>read().version>version,'Breeder '+choice);
        }
        const stopped=read();
        assert.equal(player(stopped).balance,player(before).balance);
        assert.equal(stopped.state.pokemonRecords.find(p=>p.id==='mon1').rosterType,'Daycare');
        assert.equal(role(stopped).spent,true);
        const steps=stopped.undoFoundation.decisions.slice(before.undoFoundation.decisions.length);
        assert.equal(steps.length,4);
        for(const step of steps.reverse()){
          await load(host);
          await evaluate('els.activityLogTab.click()');
          await press('[data-server-undo="undo"][data-decision-id="'+step.id+'"]:not(:disabled)');
          await until(()=>read().undoFoundation.decisions.find(d=>d.id===step.id)?.status==='undone','Undo '+step.id);
        }
        assert.deepEqual(role(read()),role(before));
        assert.deepEqual(read().state.pokemonRecords,before.state.pokemonRecords);
        await load(owner);
        assert.equal(await evaluate(count),1);
        assert.deepEqual(errors,[]);
        return;
      }
      await until(()=>{assert.deepEqual(errors,[]);return player(read()).balance===player(before).balance-(pair?3000:5000);},'Committed '+mode);
      const paid=read(),d=paid.undoFoundation.decisions.at(-1);
      if(copy){
        assert.equal(d.quickChange.mode,copyMode);
        assert.deepEqual(role(paid),role(before));
      }else assert.equal(role(paid).spent,true);
      if(!pair){
        const mine=paid.state.pokemonRecords.filter(p=>p.trainerId===trainer);
        assert.equal(mine.filter(p=>p.rosterType==='Released').length,2);
        assert.ok(mine.some(p=>p.effectBuffs?.some(b=>b.abilityName==='Drizzle'&&b.duration==='permanent')));
      }
      await call('Emulation.clearDeviceMetricsOverride');
      await load(owner);
      assert.equal(await evaluate(count),0);
      await load(host);
      assert.equal(await evaluate(count),0);
      await evaluate('els.activityLogTab.click()');
      await press('[data-server-undo="undo"][data-decision-id="'+d.id+'"]:not(:disabled)');
      await until(()=>player(read()).balance===player(before).balance,'Reversed '+mode);
      assert.deepEqual(read().state.pokemonRecords,before.state.pokemonRecords);
      assert.deepEqual(role(read()),role(before));
      await load(owner);
      assert.equal(await evaluate(count),1);
      assert.deepEqual(errors,[]);
      return;
    }
    if(process.env.RIVAL_SAGA_D_GUIDANCE){
      const mode=process.env.RIVAL_SAGA_D_GUIDANCE,game=read(),s=game.state;
      const base='/api/games/'+id;
      const team=(account,command)=>request(base+'/player-teams',command,account.cookie);
      const load=async account=>{
        await call('Page.navigate',{url:'about:blank'});
        const [name,value]=account.cookie.split('=');
        await call('Network.setCookie',{name,value,url:server.baseUrl});
        await call('Page.navigate',{url:server.baseUrl+'/?view=game&game='+id+'&page=battlePhase'});
        await delay(300);
        await waitFor("typeof state!=='undefined'&&state.testMarker==='class-d-browser'&&backendSync.hydrated&&currentPrivateGameplayView()?.effectStatus?.version===backendSync.version");
      };
      const visible=async selector=>assert.ok(await evaluate('(()=>{const r=document.querySelector('+JSON.stringify(selector)+')?.getBoundingClientRect();return r?.width>0&&r.left>=-1&&r.right<=innerWidth+1&&r.top>=-1&&r.bottom<=innerHeight+1})()'),selector);
      const shardChoice=async (open,read,keep)=>{
        await waitFor('!!currentPrivateGameplayView()?.luckyShards');
        await showReferee();
        await waitFor('document.querySelectorAll("[data-lucky-shard=compare]").length===3');
        const expected=await evaluate('currentPrivateGameplayView().luckyShards.colors');
        assert.equal(expected.length,3);
        assert.equal(read().state.players[0].inventory.filter(i=>i.type==='SHARD').length,0);
        await click('[data-shard-index="1"]');
        await waitFor('!!currentPrivateGameplayView()?.luckyShards?.comparison');
        const compare=await evaluate('currentPrivateGameplayView().luckyShards.comparison');
        assert.equal(compare.index,1);
        await open(other);await showReferee();
        assert.equal(await evaluate('!!state.gymResults?.some(r=>r.fieldResearch?.some(a=>a.color))'),false);
        assert.equal(await evaluate('!!currentPrivateGameplayView()?.luckyShards||!!document.querySelector("[data-lucky-shard]")'),false);
        await open(owner);await showReferee();
        assert.deepEqual(await evaluate('currentPrivateGameplayView().luckyShards.comparison'),compare);
        await click('[data-lucky-shard='+keep+']');
        await until(()=>read().state.players[0].inventory.filter(i=>i.type==='SHARD').length===3,'Owner received Shards');
        if(keep==='reroll')expected[1]=compare.color;
        assert.deepEqual(read().state.players[0].inventory.filter(i=>i.type==='SHARD').map(i=>i.color),expected);
        await waitFor('!currentPrivateGameplayView()?.luckyShards');
      };
      if(mode==='lucky-dig'){
        const fixture=require('./premium-route-fixture')(),state={...controlStateFixture(id),...fixture.state,activePlayerId:'a',activePage:'actionPhase',
          testMarker:id,routeUiState:{selectedActionDestinationBySeriesId:{Kanto:'routes'}},testingTools:{demoMode:false}};
        state.players[0].siteUserId=owner.body.user.id;
        state.players[0].trainerClass=state.classStateByPlayerId.a.className='Ruin Maniac';
        state.players[0].perks=['Lucky Break'];
        state.phaseState['Kanto:G3']={currentPhase:'action',flowState:'action'};
        const root={...game,state};require('./payday-test-helper').attach(root);write(root);
        await load(owner);
        await evaluate('state.activePage="actionPhase";render()');
        await waitFor('!!document.querySelector("[data-v2-route-enter],[data-excavate-for]")');
        if(await evaluate('!!document.querySelector("[data-v2-route-enter]")'))await click('[data-v2-route-enter]');
        await waitFor('!!document.querySelector("[data-excavate-for]")');
        await click('[data-excavate-for="1"]');await click('[data-v2-route-confirm="1"]');
        await shardChoice(load,read,'original');
        await load(host);await evaluate('els.activityLogTab.click()');
        const selector='[data-server-undo="undo-action"]:not(:disabled)';
        await waitFor('!!document.querySelector('+JSON.stringify(selector)+')');
        await click(selector);
        await until(()=>read().undoFoundation.decisions.every(d=>d.status==='undone'),'Undo Excavation');
        assert.ok(!read().state.players[0].inventory.some(i=>i.type==='SHARD'));
        assert.equal(read().state.luckyBreakWheelUses?.length||0,0);
        assert.deepEqual(errors,[]);return;
      }
      if(['research-one','research-two','research-three','research-frozen','research-lucky'].includes(mode)){
        const frozen=mode==='research-frozen',count=mode==='research-one'?1:mode==='research-two'?2:3;
        const fixture=require('./ruin-research-fixture').researchGame(count,id);
        const state=fixture.state,record=state.classStateByPlayerId.ninja;
        state.players[0].siteUserId=owner.body.user.id;
        state.players[1].siteUserId=other.body.user.id;
        if(mode==='research-lucky')state.players[0].perks=['Lucky Break'];
        if(frozen)record.frozenAbilities=[{instanceId:record.instanceId,abilityId:'ruin-maniac.field-research'}];
        require('../token-control-effects').resolveSubstitutePlacement(state,{targetPokemonId:'n-1'},
          {series:state.series,gym:state.gym,makeId:()=>'research-shield'});
        write({...game,...fixture,members:game.members});
        const keys=['class:ruin-maniac.field-research','class:ruin-maniac.ancient-power'];
        const rows="currentPrivateGameplayView().effectStatus.byPlayer.find(r=>r.playerId==='ninja')?.rows";
        const status=key=>rows+".find(r=>r.key==='"+key+"')?.status";
        const used=async()=>evaluate(JSON.stringify(keys)+".map(key=>currentPrivateGameplayView().effectStatus.usage.find(r=>r.playerId==='ninja'&&r.key===key)?.used)");
        const shards=g=>g.state.players[0].inventory.filter(i=>i.sourceType==='class-ruin-research');
        const buffs=g=>g.state.pokemonRecords.flatMap(p=>(p.effectBuffs||[]).filter(b=>b.sourceType==='class-ruin-research'));
        const select=(selector,value)=>evaluate('(()=>{const el=document.querySelector('+JSON.stringify(selector)+');el.value='+JSON.stringify(value)+';el.dispatchEvent(new Event("change",{bubbles:true}));})()');
        const openSheet=async()=>{
          await click('[data-game-ribbon="sheet"]');
          await click('#sheet-tab-abilities');
          assert.ok(await evaluate("Array.from(document.querySelectorAll('#sheetAbilities,.sheet-ability')).every(el=>el.scrollWidth<=el.clientWidth+1)"));
          for(const key of keys)assert.ok(await evaluate('!!document.querySelector(\'[data-ability-key="'+key+'"]\')'));
          assert.equal(await evaluate('!!document.querySelector(\'[data-class-picker="'+keys[0]+'"]\')'),false);
        };
        await call('Emulation.setFocusEmulationEnabled',{enabled:true});
        await load(other);
        assert.equal(await evaluate(rows),undefined);
        assert.equal(await evaluate('currentPrivateGameplayView().ruinResearch.length'),0);
        assert.deepEqual(await used(),[false,false]);
        await load(owner);
        const version=read().version;
        await call('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:false});
        assert.equal(await evaluate(status(keys[0])),frozen?'blocked':'waiting');
        assert.equal(await evaluate(status(keys[1])),count>1?'ready':'waiting');
        await evaluate('els.phaseAgendaToggle.click()');
        assert.equal(await evaluate('document.querySelector("#agendaTask").textContent==="Ruin Research"'),count>1);
        if(count>1){
          await visible('#agendaOpen');
          await click('#agendaOpen');
          await visible('[data-ruin-level]');
          assert.ok(await evaluate('document.querySelector("[data-ruin-confirm]").disabled'));
        }
        await load(owner);
        await openSheet();
        const picker='[data-class-picker="'+keys[1]+'"]';
        assert.equal(await evaluate('!!document.querySelector('+JSON.stringify(picker)+')'),count>1);
        let command;
        if(count>1){
          await evaluate("Object.assign(currentPrivateGameplayView(),{classPickerVersion:backendSync.version-1,ruinResearch:[]});renderLiveRefereePanel();window.researchFocus=false;document.addEventListener('focusin',e=>{if(e.target.matches('[data-ruin-level]'))window.researchFocus=true;})");
          await click(picker);
          await waitFor('window.researchFocus');
          await visible('[data-ruin-level]');
          assert.equal(await evaluate('!!document.querySelector("[data-ruin-learner]")'),count===3);
          if(frozen)assert.equal(await evaluate("document.querySelector('#liveRefereePanel').innerText.includes('Field Research awards')"),false);
          await select('[data-ruin-level]','n-1');
          const moveId=count<3?'':frozen?'n-1':'n-2';
          let move='';
          if(moveId){
            assert.ok(await evaluate('document.querySelector("[data-ruin-confirm]").disabled'));
            await select('[data-ruin-learner]',moveId);
            move=await evaluate('document.querySelector("[data-ruin-move]").options[1].value');
            await select('[data-ruin-move]',move);
          }
          command={command:'ruin-research',playerId:'ninja',requestId:'wrong',expectedVersion:version,levelId:'n-1',moveId,move};
          assert.equal((await team(other,command)).status,403);
          assert.equal((await team(owner,{...command,expectedVersion:0})).status,409);
          assert.equal(read().version,version);
          await visible('[data-ruin-confirm]');
          await click('[data-ruin-confirm]');
          await until(()=>{assert.deepEqual(errors,[]);return read().ruinResearchChoices?.length;},'Saved research selection');
          const saved=read();
          assert.equal((await team(owner,{...command,requestId:saved.playerTeamReceipts.at(-1).requestId})).body.duplicate,true);
          assert.equal(read().version,saved.version);
          await load(owner);
          assert.equal(await evaluate(status(keys[1])),'waiting');
          assert.equal(await evaluate('currentPrivateGameplayView().ruinResearch.length'),0);
        }else assert.equal(read().version,version);
        await call('Emulation.clearDeviceMetricsOverride');
        await load(other);
        assert.deepEqual(await used(),[false,false]);
        assert.deepEqual(shards(read()),[]);
        assert.deepEqual(buffs(read()),[]);
        await load(host);
        await click('#finalizeGymResults');
        await waitFor('!!finalizedGymResult()?.paymentId');
        if(mode==='research-lucky'){
          await load(owner);await shardChoice(load,read,'reroll');
          await load(host);
        }
        const paid=read();
        assert.equal(shards(paid).length,frozen?0:count);
        assert.equal(buffs(paid).length,count-1);
        assert.equal(paid.state.lingeringStatuses.find(r=>r.id==='research-shield').status,'active');
        if(count>1)assert.equal(buffs(paid).find(b=>b.type==='levelBonus').pokemonRecordId,'n-1');
        if(count===3){
          const grant=buffs(paid).find(b=>b.type==='moveGrant');
          assert.equal(grant.pokemonRecordId,command.moveId);
          assert.deepEqual(grant.moveNames,[command.move]);
        }
        await load(other);
        assert.deepEqual(await used(),[!frozen,count>1]);
        await load(host);
        if(mode==='research-lucky'){
          for(const decision of paid.undoFoundation.decisions.filter(d=>d.type==='undoLuckyShard').reverse()){
            await evaluate('els.activityLogTab.click()');
            const selector='[data-server-undo="undo"][data-decision-id="'+decision.id+'"]:not(:disabled)';
            await waitFor('!!document.querySelector('+JSON.stringify(selector)+')');
            await click(selector);
            await until(()=>read().undoFoundation.decisions.find(d=>d.id===decision.id)?.status==='undone','Restore Shard choice');
            await load(host);
          }
        }
        const button=count>1?'[data-server-undo="undo"][data-decision-id="'+paid.ruinResearchChoices[0].id+'"]:not(:disabled)':'';
        if(button){
          await evaluate('els.activityLogTab.click()');
          assert.equal(await evaluate('!!document.querySelector('+JSON.stringify(button)+')'),false);
          await load(host);
        }
        await click('[data-undo-gym-payment]');
        await waitFor('!finalizedGymResult()?.paymentId');
        assert.deepEqual(shards(read()),[]);
        assert.deepEqual(buffs(read()),[]);
        if(button){
          await evaluate('els.activityLogTab.click()');
          await waitFor('!!document.querySelector('+JSON.stringify(button)+')');
          await click(button);
          await until(()=>!read().ruinResearchChoices.length,'Activity Log reopens Ancient Power');
        }
        await load(owner);
        assert.deepEqual(await used(),[false,false]);
        assert.equal(await evaluate(status(keys[1])),count>1?'ready':'waiting');
        assert.deepEqual(errors,[]);
        return;
      }
      if(['hazard','sound','sound-guard'].includes(mode)){
        const sound=mode!=='hazard',guard=mode==='sound-guard';
        const key=sound?'class:guitarist.sound-ko-silence':'class:ninja.hazard-pay';
        const title=sound?'Sound KO report':'Hazard Pay';
        const field=sound?'soundKoReport':'ninjaHazardPay';
        const control=sound?'[data-sound-attacker]':'[data-hazard-pay-status]';
        const submit=sound?'[data-sound-submit]':'[data-hazard-pay-submit="report"]';
        const approve=sound?'[data-sound-ko-confirm]':'[data-hazard-pay-submit="confirm"]';
        const report=g=>(sound?g.soundKoReports:g.ninjaHazardPayReports)?.[0];
        const privateRow="currentPrivateGameplayView().effectStatus.byPlayer.flatMap(r=>r.rows).find(r=>r.key==='"+key+"')";
        const usage="currentPrivateGameplayView().effectStatus.usage.find(r=>r.key==='"+key+"')";
        for(const p of s.players.slice(1))p.trainerClass=s.classStateByPlayerId[p.id].className='Mystic';
        s.players[2].siteUserId=host.body.user.id;
        if(sound){
          s.players[0].trainerClass=s.classStateByPlayerId.ninja.className='Guitarist';
          s.battleRecords[0].player2Pokemon[0].deaths=1;
          if(guard){
            require('../token-control-effects').resolveSubstitutePlacement(s,{targetPokemonId:'a-1'},
              {series:s.series,gym:s.gym,makeId:()=>'shield'});
            s.lingeringStatuses.push({id:'guardian',type:'victory-road-guardian-angel',status:'active',
              series:'Kanto',gym:2,targetPlayerId:'aroma',payload:{}});
          }
        }else s.battleTeams['Kanto:G3'].ninja.lockedSlots[2].selectedBattleSpecies='Voltorb';
        write(game);
        const press=async selector=>{
          await waitFor('!!document.querySelector('+JSON.stringify(selector+':not(:disabled)')+')');
          await click(selector);
        };
        const agenda=async()=>{
          await evaluate('els.phaseAgendaToggle.click()');
          assert.equal(await evaluate('document.querySelector("#agendaTask").textContent'),title);
          await visible('#agendaOpen');
          await press('#agendaOpen');
        };
        const correct=async decision=>{
          await load(host);
          await evaluate('els.activityLogTab.click()');
          const button='[data-server-undo="undo"][data-decision-id="'+decision+'"]';
          await press(button);
          await until(()=>read().undoFoundation.decisions.find(d=>d.id===decision)?.status!=='available','Host undo');
        };
        await call('Emulation.setFocusEmulationEnabled',{enabled:true});
        await load(owner);
        if(sound){
          assert.equal(await evaluate(privateRow+'.status'),'waiting');
          await showReferee();
          await press('[data-encore-pass]');
          await waitFor(privateRow+'.status==="ready"');
        }
        assert.equal(await evaluate(privateRow+'.status'),'ready');
        const version=read().version;
        await call('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:false});
        await agenda();
        await visible(control);
        await load(owner);
        await press('[data-game-ribbon="sheet"]');
        await press('#sheet-tab-abilities');
        assert.ok(await evaluate("Array.from(document.querySelectorAll('#sheetAbilities,.sheet-ability')).every(el=>el.scrollWidth<=el.clientWidth+1)"));
        await evaluate(`Object.assign(currentPrivateGameplayView(),{classPickerVersion:backendSync.version-1,${field}:null});
          renderLiveRefereePanel();
          window.reportFocused=false;
          document.addEventListener("focusin",e=>{if(e.target.matches("${control}"))window.reportFocused=true;});`);
        await press('[data-class-picker="'+key+'"]');
        await waitFor('!!currentPrivateGameplayView().'+field+'?.choices?.length&&!!document.querySelector('+JSON.stringify(control)+')');
        await visible(control);
        assert.ok(await evaluate('window.reportFocused'),await evaluate('JSON.stringify([document.activeElement.outerHTML.slice(0,125),state.activePlayerId,liveRefereeControlledPlayerId()])'));
        if(sound){
          await evaluate("document.querySelector('[data-sound-move]').value='Growl';document.querySelector('[data-sound-add]').click()");
          await waitFor('!!document.querySelector("[data-sound-remove]")');
        }else{
          await evaluate("(()=>{const el=document.querySelector('[data-hazard-pay-status=\"a-1\"]');el.value='poisoned';el.dispatchEvent(new Event('change',{bubbles:true}))})()");
        }
        assert.equal(read().version,version);
        await visible(submit);
        await press(submit);
        await until(()=>{assert.deepEqual(errors,[]);return report(read())?.status==='pending';},'Private report');
        const submitted=read(),entry=report(submitted);
        const cmd={command:sound?'sound-ko-report':'ninja-hazard-pay',choice:'report',playerId:'ninja',expectedVersion:version,
          requestId:(sound?submitted.playerTeamReceipts:submitted.ninjaHazardPayReceipts).at(-1).requestId,
          ...(sound?{hits:[{battleId:s.battleRecords[0].id,attackerId:'n-1',targetId:'a-1',move:'Growl'}]}:
            {statuses:[{pokemonId:'a-1',status:'poisoned'}]})};
        assert.equal((await team(other,cmd)).status,403);
        const retry=await team(owner,cmd);
        assert.equal(retry.body.duplicate,true,retry.body.error);
        assert.equal(read().version,submitted.version);
        await load(owner);
        assert.equal(await evaluate(privateRow+'.status'),'waiting');
        assert.equal(await evaluate(usage+'.used'),false);
        await load(other);
        await showReferee();
        assert.equal(await evaluate(privateRow),undefined);
        assert.equal(await evaluate(usage+'.used'),false);
        assert.equal(await evaluate('!!document.querySelector('+JSON.stringify(approve)+')'),false);
        assert.ok(!JSON.stringify(await evaluate('currentPrivateGameplayView().'+field+'||{}')).includes(entry.id));
        await load(host);
        await agenda();
        await visible(approve);
        await press(approve);
        await until(()=>{assert.deepEqual(errors,[]);return report(read())?.status==='confirmed';},'Host approval');
        const approved=read(),decision=approved.undoFoundation.decisions.at(-1).id;
        assert.equal(approved.state.players[0].balance,10000);
        await call('Emulation.clearDeviceMetricsOverride');
        await load(other);
        assert.equal(await evaluate(usage+'.used'),true);
        assert.equal(await evaluate(privateRow),undefined);
        if(!sound){
          await load(host);
          await press('#finalizeGymResults');
          await waitFor('!!finalizedGymResult()?.paymentId');
          const placement=read().state.gymResults[0].placements.find(p=>p.playerId==='ninja');
          assert.equal(placement.classPayout.find(r=>r.name==='Hazard Pay').amount,300);
          await press('[data-undo-gym-payment]');
          await waitFor('!finalizedGymResult()?.paymentId');
          assert.equal(read().state.players[0].balance,10000);
        }else{
          const activityId=report(approved).activityId,accounts={ninja:owner,aroma:other,third:host};
          const priority=require('../referee-priority');
          for(let i=0;i<4;i++){
            const saved=read(),event=saved.state.interactionEvents.find(e=>e.id===activityId);
            const step=priority.currentInteractionPromptStep(event),turn=priority.ensureInteractionPromptPriority(event,step,saved.state);
            if(turn.complete)break;
            const pass=await request(base+'/referee/pass',{activityId,promptId:step.id,playerId:turn.currentPriorityPlayerId,
              requestId:'report-pass-'+i,expectedVersion:saved.version},accounts[turn.currentPriorityPlayerId].cookie);
            assert.equal(pass.status,200,pass.body.error);
          }
          const done=await request(base+'/referee/resolve',{activityId,promptId:'event:'+activityId,playerId:'ninja',
            requestId:'silence',expectedVersion:read().version},owner.cookie);
          assert.equal(done.status,200,done.body.error);
          if(guard){
            await load(other);
            await showReferee();
            await press('[data-insurance-pokemon="a-1"]');
            await press('[data-insurance-confirm]');
            await until(()=>read().state.lingeringStatuses.find(r=>r.id==='guardian').payload.uses,'Guardian Angel');
            assert.equal(read().state.lingeringStatuses.find(r=>r.id==='shield').status,'active');
          }
          const settled=read();
          assert.deepEqual(settled.state.battleTeams,approved.state.battleTeams);
          assert.deepEqual(settled.state.lingeringStatuses.filter(r=>r.sourceEffectId===activityId).map(r=>r.targetPokemonId),guard?[]:['a-1']);
          await correct(settled.undoFoundation.decisions.at(-1).id);
          assert.deepEqual(read().state.lingeringStatuses,approved.state.lingeringStatuses);
          if(guard){
            // Resolution correction reopens the owner's defensive choice.
            await load(other);
            await showReferee();
            await press('[data-insurance-confirm]');
            await until(()=>read().state.lingeringStatuses.find(r=>r.id==='shield').status==='consumed','Substitute fallback');
            assert.ok(!read().state.lingeringStatuses.find(r=>r.id==='guardian').payload.uses);
            assert.deepEqual(errors,[]);
            return;
          }
          for(const pass of settled.undoFoundation.decisions.filter(d=>d.id.startsWith('referee-pass-log:report-pass-')).reverse())
            await correct(pass.id);
        }
        await correct(decision);
        assert.equal(report(read()).status,'pending');
        await load(host);
        await agenda();
        await press(sound?'[data-sound-ko-return]':'[data-hazard-pay-submit="return"]');
        await until(()=>!report(read()),'Returned for correction');
        await load(owner);
        assert.equal(await evaluate(privateRow+'.status'),'ready');
        assert.equal(await evaluate(usage+'.used'),false);
        assert.deepEqual(errors,[]);
        return;
      }
      if(['harvest','garden','both'].includes(mode)){
        await call('Emulation.setFocusEmulationEnabled',{enabled:true});
        const harvest=mode!=='garden',garden=mode!=='harvest';
        const parties=s.battleTeams['Kanto:G3'];
        s.players[0].trainerClass=s.classStateByPlayerId.ninja.className='Blackbelt';
        s.activePlayerId='aroma';
        if(!harvest)parties.aroma.lockedSlots[0].setSnapshot.item='';
        if(garden)for(const rival of [parties.ninja,parties.third])
          for(const slot of rival.lockedSlots)slot.setSnapshot.item='Berry Juice';
        write(game);
        const berry='class:aroma-lady.berry-harvest',levels='class:aroma-lady.shared-garden';
        const rows=[[berry,harvest,'[data-aroma-berry]'],[levels,garden,'[data-aroma-garden]']];
        const usage=async()=>evaluate("currentPrivateGameplayView().effectStatus.usage.filter(r=>r.playerId==='aroma').map(r=>[r.key,r.used])");
        const checkUse=async spent=>{
          const values=new Map(await usage());
          for(const [key,eligible] of rows)assert.equal(values.get(key),spent&&eligible,key);
        };
        const confirm='[data-aroma-confirm]';
        const reward=g=>g.aromaRewardUses?.[0];
        const buff=g=>g.state.pokemonRecords.find(p=>p.id==='a-2').effectBuffs?.find(b=>b.sourceName==='Shared Garden');
        await load(owner);
        await showReferee();
        await checkUse(false);
        assert.equal(await evaluate("currentPrivateGameplayView().effectStatus.byPlayer.some(r=>r.playerId==='aroma')"),false);
        assert.equal(await evaluate('currentPrivateGameplayView().aromaRewardOptions.length'),0);
        assert.equal(await evaluate('!!document.querySelector("[data-aroma-confirm]")'),false);
        const cmd={command:'aroma-rewards',playerId:'aroma',expectedVersion:read().version,requestId:'wrong-owner',
          berryPokemonId:harvest?'a-1':'',gardenPokemonIds:garden?['a-2','a-2']:[]};
        assert.equal((await team(owner,cmd)).status,403);
        await load(other);
        await call('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:false});
        await evaluate('els.phaseAgendaToggle.click()');
        assert.equal(await evaluate('document.querySelector("#agendaTask").textContent'),'Aroma rewards');
        assert.equal(await evaluate('!!document.querySelector("#agendaAbilities [data-review-ability]")'),false);
        await visible('#agendaOpen');
        await click('#agendaOpen');
        await visible(confirm);
        for(const [,eligible,control] of rows)
          assert.equal(await evaluate('!!document.querySelector('+JSON.stringify(control)+')'),eligible);
        // Check unavailable Sheet cards first so the final review leaves the actual picker open.
        for(const [key,eligible,control] of rows.slice().sort((a,b)=>Number(a[1])-Number(b[1]))){
          await load(other);
          await click('[data-game-ribbon="sheet"]');
          await click('#sheet-tab-abilities');
          const sheet='[data-class-picker="'+key+'"]';
          assert.equal(await evaluate('!!document.querySelector('+JSON.stringify(sheet)+')'),eligible);
          assert.ok(await evaluate("Array.from(document.querySelectorAll('#sheetAbilities,.sheet-ability')).every(el=>el.scrollWidth<=el.clientWidth+1)"));
          if(!eligible)continue;
          await evaluate(`Object.assign(currentPrivateGameplayView(),{classPickerVersion:backendSync.version-1,aromaRewardOptions:[]});
            renderLiveRefereePanel();
            window.aromaFocused=false;
            document.addEventListener("focusin",e=>{if(e.target.matches("${control}"))window.aromaFocused=true;});`);
          await click(sheet);
          await waitFor('currentPrivateGameplayView().aromaRewardOptions?.length===1&&!!document.querySelector("[data-aroma-confirm]")');
          await visible(control);
          assert.ok(await evaluate("window.aromaFocused"),key+' focused its own control');
        }
        assert.ok(await evaluate('document.querySelector("[data-aroma-confirm]").disabled'));
        if(harvest)await click('[data-aroma-berry="a-1"]');
        if(garden)for(const index of [0,1]){
          assert.ok(await evaluate('document.querySelector("[data-aroma-confirm]").disabled'));
          await evaluate("(()=>{const el=document.querySelector('[data-aroma-garden=\""+index+"\"]');el.value='a-2';el.dispatchEvent(new Event('change',{bubbles:true}))})()");
        }
        assert.equal(read().version,cmd.expectedVersion);
        await visible(confirm);
        await click(confirm);
        await until(()=>{assert.deepEqual(errors,[]);return reward(read());},'Aroma rewards');
        const saved=read(),decision=reward(saved).id;
        const retry=await team(other,{...cmd,requestId:saved.aromaRewardReceipts.at(-1).requestId});
        assert.equal(retry.body.duplicate,true);
        assert.equal(read().version,saved.version);
        assert.equal(saved.state.players[1].inventory[0]?.name,harvest?'Sitrus Berry':undefined);
        assert.equal(buff(saved)?.amount,garden?4:undefined);
        await call('Emulation.clearDeviceMetricsOverride');
        await load(other);
        await checkUse(true);
        assert.equal(await evaluate('currentPrivateGameplayView().aromaRewardOptions.length'),0);
        await load(owner);
        await checkUse(true);
        await load(host);
        const button='[data-server-undo="undo"][data-decision-id="'+decision+'"]:not(:disabled)';
        if(mode==='both'){
          await click('#finalizeGymResults');
          await waitFor('!!finalizedGymResult()?.paymentId');
          await evaluate('els.activityLogTab.click()');
          assert.equal(await evaluate('!!document.querySelector('+JSON.stringify(button)+')'),false);
          await load(host);
          await click('[data-undo-gym-payment]');
          await waitFor('!finalizedGymResult()?.paymentId');
          assert.equal(buff(read()).amount,4);
        }
        await evaluate('els.activityLogTab.click()');
        await waitFor('!!document.querySelector('+JSON.stringify(button)+')');
        await click(button);
        await until(()=>!reward(read()),'Aroma rewards correction');
        await load(other);
        await checkUse(false);
        assert.equal(read().state.players[1].inventory.length,0);
        assert.equal(buff(read()),undefined);
        assert.equal(await evaluate('document.querySelector("#agendaTask").textContent'),'Aroma rewards');
        assert.deepEqual(errors,[]);
        return;
      }
      assert.ok(['encore','toxic'].includes(mode),'Unknown Battle Results guidance scenario');
      const encore=mode==='encore';
      const key=encore?'class:guitarist.encore-training':'class:ninja.toxic-cultivation';
      const title=encore?'Encore Training':'Toxic Cultivation',field=encore?'encoreTraining':'toxicCultivationOptions';
      const first=encore?'[data-encore-recipient]':'[data-cultivation-pokemon]';
      const confirm=encore?'[data-encore-confirm]':'[data-cultivation-confirm]';
      s.players[1].trainerClass=s.classStateByPlayerId.aroma.className='Blackbelt';
      if(encore)s.players[0].trainerClass=s.classStateByPlayerId.ninja.className='Guitarist';
      write(game);
      if(!encore){
        await load(owner);
        await showReferee();
        assert.equal(await evaluate('document.querySelector("#agendaTask").textContent'),'Hazard Pay');
        assert.equal(await evaluate('!!document.querySelector("[data-cultivation-pokemon]")'),false);
        await call('Page.navigate',{url:'about:blank'});
        const command={command:'ninja-hazard-pay',playerId:'ninja',choice:'report',statuses:[],requestId:'report',expectedVersion:read().version};
        assert.equal((await team(owner,command)).status,200);
        assert.equal((await team(host,{...command,choice:'confirm',reportId:read().ninjaHazardPayReports[0].id,
          expectedVersion:read().version,requestId:'verify'})).status,200);
      }
      const privateRow="currentPrivateGameplayView().effectStatus.byPlayer.flatMap(r=>r.rows).find(r=>r.key==='"+key+"')";
      const usage="currentPrivateGameplayView().effectStatus.usage.find(r=>r.key==='"+key+"')";
      await load(other);
      await showReferee();
      assert.equal(await evaluate(privateRow),undefined);
      assert.equal(await evaluate('currentPrivateGameplayView().'+field+'.length'),0);
      assert.equal(await evaluate('!!document.querySelector('+JSON.stringify(first)+')'),false);
      assert.equal(await evaluate(usage+'.used'),false);
      assert.notEqual(await evaluate('els.phaseAgendaPanel.querySelector("#agendaTask").textContent'),title);
      const version=read().version;
      const cmd={command:encore?'encore-training':'toxic-cultivation',playerId:'ninja',requestId:'unauth',expectedVersion:version,pokemonId:'n-1',
        ...(encore?{usedMove:'Growl',rewardKind:'ability',reward:'Punk Rock'}:{move:'Giga Drain'})};
      assert.equal((await team(other,cmd)).status,403);
      await load(owner);
      assert.equal(await evaluate(privateRow+'.status'),'ready');
      await call('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:false});
      await evaluate('els.phaseAgendaToggle.click()');
      assert.equal(await evaluate('document.querySelector("#agendaTask").textContent'),title);
      await visible('#agendaOpen');
      await click('#agendaOpen');
      await waitFor('!!document.querySelector('+JSON.stringify(first)+')');
      await visible(first);
      assert.equal(read().version,version);
      await load(owner);
      await click('[data-game-ribbon="sheet"]');
      await click('#sheet-tab-abilities');
      const sheet='[data-class-picker="'+key+'"]';
      await waitFor('!!document.querySelector('+JSON.stringify(sheet)+')');
      assert.ok(await evaluate("Array.from(document.querySelectorAll('#sheetAbilities,.sheet-ability')).every(el=>el.scrollWidth<=el.clientWidth+1)"));
      await evaluate('Object.assign(currentPrivateGameplayView(),{classPickerVersion:backendSync.version-1,'+field+':[]});renderLiveRefereePanel()');
      await click(sheet);
      await waitFor('currentPrivateGameplayView().'+field+'?.length===1&&!!document.querySelector('+JSON.stringify(first)+')');
      await visible(first);
      assert.ok(await evaluate('document.querySelector('+JSON.stringify(confirm)+').disabled'));
      await click(first);
      const fields=encore?[['encore-used','Growl'],['encore-reward','Punk Rock']]:[['cultivation-move','Giga Drain']];
      for(const [attr,value] of fields)await evaluate("(()=>{const el=document.querySelector('[data-"+attr+"]');el.value='"+value+"';el.dispatchEvent(new Event('change',{bubbles:true}))})()");
      await visible(confirm);
      assert.equal(read().version,version);
      await click(confirm);
      const record=g=>encore?g.encoreTrainingUses?.[0]:g.toxicCultivationChoices?.[0];
      await until(()=>{assert.deepEqual(errors,[]);return record(read());},title+' confirmation');
      const saved=read(),decision=record(saved).id;
      const receipt=(encore?saved.playerTeamReceipts:saved.toxicCultivationReceipts).at(-1);
      const retry=await team(owner,{...cmd,requestId:receipt.requestId});
      assert.equal(retry.body.duplicate,true,JSON.stringify(retry.body.error));
      assert.equal(read().version,saved.version);
      await call('Emulation.clearDeviceMetricsOverride');
      await load(owner);
      assert.equal(await evaluate(privateRow+'.status'),encore?'spent':'waiting');
      assert.equal(await evaluate(usage+'.used'),encore);
      assert.equal(await evaluate('currentPrivateGameplayView().'+field+'.length'),0);
      const buff=g=>g.state.pokemonRecords[0].effectBuffs?.[0];
      if(encore)assert.equal(buff(saved).abilityName,'Punk Rock');
      else assert.equal(buff(saved),undefined);
      await load(other);
      assert.equal(await evaluate(privateRow),undefined);
      assert.equal(await evaluate(usage+'.used'),encore);
      await load(host);
      const button='[data-server-undo="undo"][data-decision-id="'+decision+'"]:not(:disabled)';
      if(!encore){
        await click('#finalizeGymResults');
        await waitFor('!!finalizedGymResult()?.paymentId');
        await waitFor(usage+'.used');
        assert.equal(read().state.gymResults[0].toxicCultivation[0].move,'Giga Drain');
        await evaluate('els.activityLogTab.click()');
        assert.equal(await evaluate('!!document.querySelector('+JSON.stringify(button)+')'),false);
        await load(host);
        await click('[data-undo-gym-payment]');
        await waitFor('!finalizedGymResult()?.paymentId');
        assert.equal(buff(read()),undefined);
        assert.equal(record(read()).id,decision);
      }
      await evaluate('els.activityLogTab.click()');
      await waitFor('!!document.querySelector('+JSON.stringify(button)+')');
      await click(button);
      await until(()=>!record(read()),'Activity Log correction');
      await load(owner);
      assert.equal(await evaluate(privateRow+'.status'),'ready');
      assert.equal(await evaluate(usage+'.used'),false);
      assert.equal(await evaluate('document.querySelector("#agendaTask").textContent'),title);
      assert.equal(buff(read()),undefined);
      assert.deepEqual(errors,[]);
      return;
    }
    if(process.env.RIVAL_SAGA_MASS_DEFENSE){
      const mode=process.env.RIVAL_SAGA_MASS_DEFENSE,backup=mode==='backup',partial=mode==='partial';
      const game={...read(),...require('./mystic-shrine-fixture').action(id)};
      delete game.latestCompletedBattleTargets;
      const s=game.state,accounts={ninja:host,aroma:other,third:owner};
      for(const p of s.players)p.siteUserId=accounts[p.id].body.user.id;
      s.players[0].trainerClass=s.classStateByPlayerId.ninja.className='Plasma Grunt';
      require('./save-the-day-fixture').protagonist(s,'third');
      if(backup)s.players[1].perks=['Backup Save'];
      else require('../token-control-effects').resolveSubstitutePlacement(s,{targetPokemonId:'a-1'},
        {series:s.series,gym:s.gym,makeId:()=>'shield'});
      write(game);
      const root=()=>read().state.interactionEvents.find(require('../class-mass-liberation').isRoot);
      const fame=()=>read().state.classStateByPlayerId.third.fame.current;
      const shield=()=>read().state.lingeringStatuses.find(t=>t.id==='shield')?.status;
      const releases=()=>read().state.pokemonRecords.filter(p=>p.status==='Released').map(p=>p.id);
      async function enter(account){
        await call('Page.navigate',{url:'about:blank'});
        const [name,value]=account.cookie.split('=');
        await call('Network.setCookie',{name,value,url:server.baseUrl});
        await call('Page.navigate',{url:server.baseUrl+'/?view=game&game='+id+'&page=actionPhase'});
        await waitFor('typeof state!=="undefined"&&state.testMarker==="class-d-browser"&&backendSync.hydrated');
        await showReferee();
      }
      async function press(selector){
        await waitFor('!!document.querySelector('+JSON.stringify(selector+':not(:disabled)')+')');
        await click(selector);
      }
      async function correct(){
        await enter(host);
        const d=read().undoFoundation.decisions.at(-1);
        await evaluate('els.activityLogTab.click()');
        await press('[data-server-undo="undo"][data-decision-id="'+d.id+'"]');
        await until(()=>root()?.payload.presencePending?.kind==='save-the-day'||errors.length,'Save the Day correction');
        assert.deepEqual(errors,[]);
        assert.equal(fame(),3);
        assert.deepEqual(releases(),[]);
        assert.equal(root().payload.backupSavePending,undefined);
        assert.equal(read().state.players[1].balance,10000);
      }
      await enter(host);
      await press('[data-mass-open]');
      await press('[data-mass-pick="a-1"]');
      await press('[data-mass-pick="a-2"]');
      await press('[data-mass-confirm]');
      await until(()=>root()||errors.length,'Mass Liberation');
      assert.deepEqual(errors,[]);
      const priority=require('../referee-priority');
      for(let turn=0;turn<5&&!root().payload.massPaymentOwner;turn++){
        const event=root(),step=priority.currentInteractionPromptStep(event);
        const order=priority.ensureInteractionPromptPriority(event,step,read().state);
        const trainer=order.complete?'ninja':order.currentPriorityPlayerId;
        const out=await request('/api/games/'+id+'/referee/'+(order.complete?'resolve':'pass'),
          {activityId:event.id,promptId:step.id,requestId:'turn-'+turn,expectedVersion:read().version,playerId:trainer},accounts[trainer].cookie);
        assert.equal(out.status,200,out.body.error);
      }
      await enter(other);
      if(partial)await press('[data-mass-pick="a-2"]');
      await press('[data-mass-confirm]');
      await until(()=>root().payload.presencePending||errors.length,'Private Save the Day offer');
      assert.deepEqual(errors,[]);
      assert.deepEqual(root().payload.presencePending.trainerIds,['aroma']);
      assert.equal(root().payload.backupSavePending,undefined);
      await enter(host);
      assert.equal(await evaluate('document.querySelectorAll("[data-save-day]").length'),0);
      assert.equal(await evaluate('state.interactionEvents.find(e=>e.payload?.classAbility==="mass-liberation").payload.presencePending.trainerIds'),undefined);
      await enter(owner);
      assert.deepEqual(await evaluate('Array.from(document.querySelectorAll("[data-save-day]"),b=>b.dataset.saveDay)'),['aroma','']);
      await enter(owner);
      await press('[data-save-day="aroma"]');
      await until(()=>root().status==='resolved'||errors.length,'Save both targets');
      assert.deepEqual(errors,[]);
      assert.equal(fame(),2);
      assert.deepEqual(releases(),[]);
      assert.equal(read().state.players[1].balance,partial?7000:10000);
      if(!backup)assert.equal(shield(),'active');
      await correct();
      await enter(owner);
      await press('[data-save-day=""]');
      if(backup){
        await until(()=>root().payload.backupSavePending||errors.length,'Backup Save choice');
        await enter(other);
        await press('[data-insurance-pokemon="a-1"]');
        await press('[data-insurance-confirm]');
      }
      await until(()=>root().status==='resolved'||errors.length,'Passed protection');
      assert.deepEqual(errors,[]);
      assert.equal(fame(),3);
      assert.equal(read().state.players[1].balance,partial?7000:10000);
      if(backup)assert.ok(read().state.effectOperations.some(op=>op.operationType==='backupSave'));
      else assert.equal(shield(),'consumed');
      assert.deepEqual(releases(),partial?[]:['a-2']);
      await correct();
      if(!backup)assert.equal(shield(),'active');
      assert.ok(!read().state.effectOperations?.some(op=>op.operationType==='backupSave'));
      return;
    }
    if(process.env.RIVAL_SAGA_TEAM_SCREECH){
      const shield=process.env.RIVAL_SAGA_TEAM_SCREECH==='immunity';
      const kind=shield?'format':process.env.RIVAL_SAGA_TEAM_SCREECH,format=kind==='format',improved=kind!=='move-draft';
      const game=read(),api='/api/games/'+id;
      const {members,id:fixtureId,...staged}=require('./screech-team-fixture').fixture(kind,true,()=>0);
      const debt=!!process.env.RIVAL_SAGA_SCREECH_DEBT;
      if(debt)staged.state.players[1].balance=-500;
      staged.state.players.forEach((p,i)=>Object.assign(p,{siteUserId:[other,owner,host][i].body.user.id,badgePoints:30}));
      if(shield)staged.state.players[0].inventory.push({id:'shield',type:'TOKEN',tokenDefinitionId:'immunity',name:'Immunity'});
      Object.assign(staged.state,{testMarker:id,scoringResetVersion:1,activePlayerId:'a',phase:'battle',activePage:'battlePhase'});
      write({...game,...staged});
      async function enter(account,page='battlePhase'){
        const [name,value]=account.cookie.split('=');
        await call('Network.setCookie',{name,value,url:server.baseUrl});
        const origin=await evaluate('performance.timeOrigin');
        await call('Page.navigate',{url:server.baseUrl+'/?view=game&game='+id+'&page='+page});
        await waitFor('performance.timeOrigin!=='+origin+'&&typeof state!=="undefined"&&state.testMarker==="class-d-browser"&&backendSync.version>0');
        await showReferee();
      }
      async function press(selector){
        await waitFor('!!document.querySelector('+JSON.stringify(selector)+')');
        await click(selector);
      }
      const root=()=>read().state.interactionEvents.find(e=>e.payload?.teamRoll);
      const revision=()=>format?read().formatReplacementLedger.records[0].draws.length:read().battleDraftLedger.source.revisions?.a||1;
      await enter(host);
      await evaluate('saveState({immediate:true,immediateBackend:true})');
      await enter(owner);
      assert.equal(await evaluate('currentPrivateGameplayView().routeScreech[0].teamRoll.kind'),format?'format-replacement':'battle-draft');
      await press('[data-route-screech="'+(improved?'route-improved-screech':'route-screech')+'"]');
      await until(()=>root()||errors.length,'Screech declaration');
      assert.deepEqual(errors,[]);
      const priority=require('../referee-priority');
      for(let i=0;i<9;i++){
        const g=read(),e=root();
        if(e.status!=='open')break;
        const step=priority.currentInteractionPromptStep(e),order=priority.ensureInteractionPromptPriority(e,step,g.state);
        const c={activityId:e.id,promptId:step.id,requestId:'pass-'+i,expectedVersion:g.version};
        const out=shield&&step.kind==='event'&&order.currentPriorityPlayerId==='a'
          ?await request(api+'/referee/respond',{...c,playerId:'a',inventoryRecordId:'shield'},other.cookie)
          :order.complete&&step.kind==='response'?await request(api+'/referee/resolve-response',{...c,playerId:'a'},other.cookie)
          :order.complete?await request(api+'/referee/resolve',{...c,playerId:'b'},owner.cookie):
          await request(api+'/referee/pass',{...c,playerId:order.currentPriorityPlayerId,hostDecision:true},host.cookie);
        assert.equal(out.status,200,JSON.stringify([i,step.kind,e.resolution,out.body.error]));
      }
      await enter(other);
      assert.deepEqual(await evaluate('currentPrivateGameplayView().routeScreech'),[]);
      if(shield){
        assert.equal(root().resolution,'negated');
        assert.equal(revision(),1);
        assert.equal(read().state.players[0].inventory.length,0);
        await press('[data-format-replacement-command="accept-format-spin"]');
        await until(()=>read().formatReplacementLedger.records[0].status==='accepted','Original retained');
        assert.equal(read().formatReplacementLedger.records[0].acceptedSliceId,'stabmons');
        assert.deepEqual(errors,[]);
        return;
      }
      await enter(owner);
      const options=await evaluate('currentPrivateGameplayView().routeScreech[0].options');
      assert.equal(options.length,improved?4:3);
      const choose='[data-route-screech="route-screech-select"]';
      await press(choose);
      await until(()=>revision()===2||errors.length,'Selected Team Building reward');
      assert.deepEqual(errors,[]);
      await enter(host);
      const d=read().undoFoundation.decisions.findLast(row=>row.status==='available');
      if(format){
        const snapshot=await evaluate('createPersistableStateSnapshot(state)');
        const canonical=require('../victory-road-format').canonicalStatus;
        assert.deepEqual(snapshot.lingeringStatuses.map(canonical),read().state.lingeringStatuses.map(canonical));
        for(const e of read().state.interactionEvents.filter(e=>e.id.startsWith('screech:')))assert.deepEqual(snapshot.interactionEvents.find(row=>row.id===e.id),e);
      }
      await evaluate('els.activityLogTab.click()');
      await press('[data-server-undo="undo"][data-decision-id="'+d.id+'"]:not(:disabled)');
      await until(()=>revision()===1||errors.length,'Host restored the saved roll');
      assert.equal(revision(),1,errors.join(' '));
      assert.deepEqual(errors,[]);
      await enter(owner);
      assert.deepEqual(await evaluate('currentPrivateGameplayView().routeScreech[0].options'),options);
      await press(choose);
      await until(()=>revision()===2,'Restored choice committed');
      if(debt)assert.equal(read().state.players[1].balance,-500);
      if(format){
        await enter(other);
        await press('[data-format-replacement-command="accept-format-spin"]');
        await until(()=>read().formatReplacementLedger.records.length===2,'Accepted two rewards');
        await enter(other);
        await press('[data-format-replacement-command="collect-format"]');
        await until(()=>read().formatReplacementLedger.records.some(r=>r.status!=='accepted'),'Collected first reward');
        if(read().formatReplacementLedger.records[0].status==='completed'){
          await enter(other);
          await press('[data-format-replacement-command="collect-format"]');
          await until(()=>read().formatReplacementLedger.records.every(r=>r.status!=='accepted'),'Collected extra reward');
        }
      }else{
        const count=improved?2:1;
        for(let i=0;i<count;i++){
          await enter(other,'teambuilder');
          await evaluate('state.activePage="playerHub";state.activeView="teambuilder";render()');
          assert.equal(await evaluate('document.querySelectorAll("[data-battle-draft]").length'),count);
          const form='[data-battle-draft="'+kind+'"][data-draft-batch="'+i+'"]';
          assert.equal(await evaluate('document.querySelector('+JSON.stringify(form)+').elements.optionId.options.length'),5);
          await evaluate('document.querySelector('+JSON.stringify(form)+').elements.pokemonId.selectedIndex=1');
          await press(form+' [data-draft-assign]');
          await until(()=>read().state.gymBattleDraftAssignments?.length===i+1||errors.length,'Draft pick '+i);
          assert.deepEqual(errors,[]);
        }
        await enter(other,'teambuilder');
        assert.equal(await evaluate('currentPrivateGameplayView().battleDrafts.assignments.length'),count);
        await enter(owner);
        assert.deepEqual(await evaluate('currentPrivateGameplayView().battleDrafts.assignments'),[]);
      }
      assert.deepEqual(errors,[]);
      return;
    }
    if(process.env.RIVAL_SAGA_GRAVE_SCREECH){
      const {graveFixture,gymKey}=require('./class-final-party-rewards-fixture');
      const lucky=process.env.RIVAL_SAGA_GRAVE_SCREECH==='lucky';
      const improved=lucky||process.env.RIVAL_SAGA_GRAVE_SCREECH==='improved';
      const game=read(),api='/api/games/'+id;
      const {members,...staged}=graveFixture(id,[owner.body.user.id,other.body.user.id,host.body.user.id]);
      const hidden=process.env.RIVAL_SAGA_GRAVE_SCREECH==='hidden';
      const reroll=process.env.RIVAL_SAGA_GRAVE_SCREECH==='reroll';
      if(reroll)staged.state.players[1].inventory=[{id:'wheel-copy',name:'Reroll',type:'TOKEN',tokenDefinitionId:'reroll-token'}];
      if(lucky)staged.state.players[1].perks=['Lucky Break'];
      for(const p of staged.state.players)p.shopLevels={items:2,tms:2,tokens:0};
      if(hidden){
        const meta=staged.state.phaseState[gymKey].battlePhase;
        meta.blindPreviewOpenedAt=meta.teamPreviewRevealedAt;delete meta.teamPreviewRevealedAt;
        (staged.state.modifierInstances||=[]).push({id:'hidden-format',modifierId:'hidden-information',gymKey,status:'active'});
      }
      write({...game,...staged});
      async function enter(account){
        const [name,value]=account.cookie.split('=');
        await call('Network.setCookie',{name,value,url:server.baseUrl});
        const origin=await evaluate('performance.timeOrigin');
        await call('Page.navigate',{url:server.baseUrl+'/?view=game&game='+id+'&page=battlePhase'});
        await waitFor('performance.timeOrigin!=='+origin+'&&typeof state!=="undefined"&&state.testMarker==="class-d-browser"&&backendSync.version>0');
        await showReferee();
      }
      const spins=()=>read().doubleGraveSpins||[];
      const tokens=()=>read().state.players[1].inventory.filter(t=>t.sourceType==='class-double-grave');
      const btn=cmd=>'[data-route-screech="'+cmd+'"]';
      async function press(cmd){
        await waitFor('!!document.querySelector('+JSON.stringify(btn(cmd))+')');
        await click(btn(cmd));
      }
      await enter(host);
      await evaluate('saveState({immediate:true,immediateBackend:true})');
      if(hidden){
        const battle=()=>read().state.battleSchedules[gymKey].generatedBattles[0];
        const begin='requestServerTeamPreview('+JSON.stringify(battle().id)+')';
        assert.equal(await evaluate(begin),false);
        assert.equal(battle().status,'Not Started');
        assert.equal(spins().length,1);
        assert.equal(read().battlePreparationReceipts.at(-1).lineups,undefined);
        await enter(other);await press('collect-double-grave');
        await until(()=>tokens().length===1,'Collected original Curse');
        await enter(host);
        assert.equal(await evaluate(begin),true);
        assert.equal(battle().status,'In Progress');
        assert.ok(read().battlePreparationReceipts.at(-1).lineups);
        assert.equal(tokens().length,1);
        assert.deepEqual(errors,[]);
        return;
      }
      await click('#advancePhase');
      await waitFor("pendingPhaseAdvance?.flowState==='rivalBattles'");
      await click('#confirmPhaseAdvance');
      await until(async()=>spins().length===1||errors.length||await evaluate("backendSync.saveStatus==='conflict'"),'Staged Double Grave');
      assert.deepEqual(errors,[]);
      assert.equal(spins().length,1,await evaluate('backendSync.saveError'));
      assert.equal(tokens().length,0);
      const original=spins()[0].result;
      await enter(owner);
      assert.deepEqual(await evaluate('currentPrivateGameplayView().doubleGrave.claims'),[]);
      if(reroll){
        await enter(other);
        await press('grave-reroll');
      }else await press(improved?'route-improved-screech':'route-screech');
      const root=()=>read().state.interactionEvents.find(e=>e.payload?.graveSpinId);
      await until(()=>root()||errors.length,'Declared Curse reroll');
      assert.deepEqual(errors,[]);
      const priority=require('../referee-priority');
      for(let i=0;i<5;i++){
        const g=read(),e=g.state.interactionEvents.find(t=>t.id===root().id);
        if(e.status!=='open')break;
        const step=priority.currentInteractionPromptStep(e),order=priority.ensureInteractionPromptPriority(e,step,g.state);
        const c={activityId:e.id,promptId:step.id,requestId:'pass-'+i,expectedVersion:g.version};
        const out=order.complete?await request(api+'/referee/resolve',{...c,playerId:e.actorPlayerId},reroll?other.cookie:owner.cookie):
          await request(api+'/referee/pass',{...c,playerId:order.currentPriorityPlayerId,hostDecision:true},host.cookie);
        assert.equal(out.status,200,out.body.error);
      }
      await enter(other);
      if(reroll){
        assert.equal(spins()[0].revision,2);
        assert.equal(await evaluate("!!document.querySelector('[data-route-screech=grave-reroll]')"),false);
        await press('collect-double-grave');
        await until(()=>tokens().length===1,'Collected the replacement Curse');
        assert.equal(tokens()[0].catalogId,spins()[0].result);
        assert.deepEqual(errors,[]);
        return;
      }
      assert.deepEqual(await evaluate('currentPrivateGameplayView().routeScreech'),[]);
      await enter(owner);
      const options=await evaluate('currentPrivateGameplayView().routeScreech[0].options');
      assert.equal(options.length,improved?4:3);
      await press('route-screech-select');
      await until(()=>spins()[0]?.revision===2,'Selected Curses');
      assert.equal(tokens().length,0);
      await enter(other);
      const expected=options.slice(0,improved?2:1).map(t=>t.name);
      if(lucky){
        await waitFor("document.querySelectorAll('[data-route-screech=grave-lucky]').length===2");
        await evaluate("document.querySelectorAll('[data-route-screech=grave-lucky]')[1].click()");
        await until(()=>spins()[0].luckyBreak?.stage==='comparing','Compared extra Curse');
        expected[1]=require('../class-double-grave-wheel').describe(spins()[0].luckyBreak.result).name;
        await enter(owner);
        assert.deepEqual(await evaluate('currentPrivateGameplayView().doubleGrave.claims'),[]);
        assert.equal(await evaluate("document.querySelectorAll('[data-route-screech]').length"),0);
        await enter(other);
        assert.equal(await evaluate('currentPrivateGameplayView().doubleGrave.claims[0].comparison.name'),expected[1]);
        assert.equal(tokens().length,0);
        await press('grave-keep-reroll');
        await until(()=>spins()[0].luckyBreak?.stage==='spent','Retained the reroll');
      }
      await press('collect-double-grave');
      await until(()=>tokens().length===(improved?2:1),'Collected Double Grave');
      assert.deepEqual(tokens().map(t=>t.name),expected);
      await enter(host);
      async function correct(){
        const d=read().undoFoundation.decisions.findLast(t=>t.status==='available');
        await evaluate('els.activityLogTab.click()');
        const undo='[data-server-undo="undo"][data-decision-id="'+d.id+'"]:not(:disabled)';
        await waitFor('!!document.querySelector('+JSON.stringify(undo)+')');await click(undo);
        await until(()=>read().undoFoundation.decisions.find(t=>t.id===d.id)?.status!=='available','Reversed '+d.type);
        return d;
      }
      assert.equal((await correct()).type,'undoDoubleGraveClaim');
      assert.equal(tokens().length,0);
      if(lucky){
        await enter(host);assert.equal((await correct()).type,'undoDoubleGraveLucky');
        assert.equal(spins()[0].luckyBreak.stage,'comparing');
        await enter(host);assert.equal((await correct()).type,'undoDoubleGraveLucky');
        assert.ok(require('../perk-lucky-break').availableForPlayer(read().state,'aroma'));
      }
      await enter(host);await correct();
      assert.equal(spins()[0].result,original);
      assert.equal(spins()[0].revision,1);
      await enter(owner);
      assert.deepEqual(await evaluate('currentPrivateGameplayView().routeScreech[0].options'),options);
      assert.equal(read().state.phaseState[gymKey].battlePhase.substep,'rivalBattles');
      for(let i=0;i<8&&spins().length;i++){
        await enter(host);
        const d=read().undoFoundation.decisions.findLast(t=>t.status==='available');
        await evaluate('sendUndoCommand("undo",'+JSON.stringify(d.id)+')');
        await until(()=>read().undoFoundation.decisions.find(t=>t.id===d.id)?.status!=='available'||errors.length,'Corrected '+d.type);
        assert.deepEqual(errors,[]);
      }
      assert.equal(spins().length,0);
      assert.equal(read().state.phaseState[gymKey].battlePhase.substep,'teamPreview');
      await enter(host);
      assert.equal(await evaluate('currentLiveRefereeFlowState()'),'teamPreview');
      assert.deepEqual(errors,[]);
      return;
    }
    if(process.env.RIVAL_SAGA_HEX_ONLY){
      const mode=process.env.RIVAL_SAGA_HEX_ONLY;
      const {fixture,gymId,role,add}=require('./ability-hex-fixture');
      const game=read(),s=fixture().state,api='/api/games/'+id;
      s.testMarker=id;
      s.players[2].siteUserId=owner.body.user.id;
      const defense={escape:'Mystic',negate:'Ruin Maniac',trick:'Plasma Grunt'}[mode];
      if(mode==='trick')game.dirtyTrickDraws={[JSON.stringify(['Kanto',3,'ninja',1])]:{call:'heads',face:'heads'}};
      if(mode==='sanctuary'||mode==='mark'){
        role(s,'ninja','Sage');
        s.players[0].siteUserId=host.body.user.id;
        if(mode==='mark'){
          s.players[2].balance=0;
          s.pokemonRecords.find(p=>p.id==='bench').name=s.pokemonRecords.find(p=>p.id==='bench').currentSpecies='Abra';
          s.lingeringStatuses.push({id:'mark',type:'class-cursed-mark',label:'Cursed Mark',status:'active',
            sourceEffectId:'old',sourcePlayerId:'third',sourceClassInstanceId:s.classStateByPlayerId.third.instanceId,
            targetPlayerId:'ninja',targetPokemonId:'bench',series:s.series,gym:3,durationGyms:3,payload:{}});
        }
      }
      if(defense){
        s.players[0].siteUserId=other.body.user.id;
        role(s,'ninja',defense);
        if(mode==='negate')s.players[0].inventory=require('./shard-fusion-fixture')('negate').state.players[1].inventory;
        else s.players[0].balance=10000;
      }else if(['1','shelter','sanctuary','mark'].includes(mode)){
        s.players[1].siteUserId=other.body.user.id;
        if(mode==='shelter')role(s,'aroma','Breeder');
      }
      else{
        s.players[0].siteUserId=other.body.user.id;
        role(s,'ninja','Actor');
        if(mode==='quick')for(const [i,name] of ['Shedinja','Gastly','Weedle'].entries())add(s,'copy'+i,'ninja',name);
      }
      require('../token-control-effects').resolveSubstitutePlacement(s,{targetPokemonId:'a-1'},{series:s.series,gym:3,makeId:()=>'shield'});
      game.state=s;game.serverLockedTeams={[gymId]:s.players.map(p=>p.id)};game.battlePreparationReceipts=[];
      write(game);
      async function enter(account){
        const [name,value]=account.cookie.split('=');
        await call('Network.setCookie',{name,value,url:server.baseUrl});
        const origin=await evaluate('performance.timeOrigin');
        await call('Page.navigate',{url:server.baseUrl+'/?view=game&game='+id+'&page=battlePhase'});
        await waitFor('performance.timeOrigin!=='+origin+'&&typeof state!=="undefined"&&state.testMarker==="class-d-browser"&&backendSync.version>0');
        await showReferee();
      }
      await enter(host);
      // Normalize the isolated fixture before switching accounts. No outstanding host write may race an owner command.
      const defaults=await evaluate('createPersistableStateSnapshot(state)');
      await call('Page.navigate',{url:'about:blank'});await waitFor("location.href==='about:blank'");
      write({...game,state:{...defaults,battleTeams:s.battleTeams,teambuilder:s.teambuilder,testMarker:id}});
      await enter(owner);
      await waitFor('!!document.querySelector("[data-hex-open]")');
      await click('[data-hex-open]');
      await waitFor('document.querySelectorAll("[data-hex-material]").length===3');
      assert.equal(await evaluate('document.querySelector("[data-hex-confirm]").disabled'),true);
      assert.ok(await evaluate('!!document.querySelector("[data-hex-species]").list.querySelector("option[value=Abra]")'));
      await evaluate(`(()=>{
        const field=document.querySelector('[data-hex-species]');field.value='Meganium';field.dispatchEvent(new Event('input',{bubbles:true}));
        const a=document.querySelector('[data-hex-ability]');a.value='Stall';a.dispatchEvent(new Event('change',{bubbles:true}));
        document.querySelectorAll('[data-hex-material]').forEach(box=>box.click());
      })()`);
      await click('[data-hex-confirm]');
      const root=()=>read().state.interactionEvents.find(e=>e.payload?.classAbility==='ability-hex');
      if(mode==='shelter'){
        const pending=()=>read().state.interactionEvents.find(e=>e.title==='Rescue Shelter'&&e.status==='open');
        await until(()=>pending()?.payload.pokemonId==='donor0','Shelter first Release');
        await enter(other);
        await waitFor('!!document.querySelector("[data-shelter-response=pass]")');
        await click('[data-shelter-response=pass]');
        await until(()=>pending()?.payload.pokemonId==='donor1','Shelter second Release');
        await enter(other);
        await waitFor('!!document.querySelector("[data-shelter-response=claim]")');
        await click('[data-shelter-response=claim]');
        await until(()=>!pending()||errors.length,'Shelter claim');
        await enter(owner);
        const records=read().state.pokemonRecords;
        assert.equal(records.find(t=>t.id==='donor1').trainerId,'aroma');
        assert.deepEqual(records.filter(p=>p.status==='Released').map(t=>t.id),['donor0','donor2']);
        assert.equal(root(),undefined);
        assert.equal(await evaluate('!!document.querySelector("[data-hex-open]")'),false);
        assert.deepEqual(errors,[]);
        return;
      }
      await until(()=>root()||errors.length,'Ability Hex declaration');assert.deepEqual(errors,[]);
      const activityId=root().id;
      async function copyHex(){
        await enter(other);
        const panel='[data-actor-panel][data-mode='+mode+']';
        await waitFor('!!document.querySelector("'+panel+' [data-hex-species]")?.list?.querySelector("option[value=Abra]")');
        await evaluate(`(()=>{
          const p=document.querySelector('${panel}');
          const field=p.querySelector('[data-hex-species]');field.value='Venonat';field.dispatchEvent(new Event('input',{bubbles:true}));
          const a=p.querySelector('[data-hex-ability]');a.value='Truant';a.dispatchEvent(new Event('change',{bubbles:true}));
          p.querySelectorAll('[data-hex-material][value^=copy]').forEach(box=>box.click());
        })()`);
        await click(panel+' [data-actor-confirm]');
        const copied=()=>read().state.interactionEvents.find(e=>e.payload?.actorCopy?.eventId===activityId);
        await until(()=>copied()||errors.length,'Actor '+mode);
        assert.deepEqual(errors,[]);
        assert.equal(copied().actorPlayerId,'ninja');
        assert.equal(copied().payload.forcedAbility,'Truant');
        assert.equal(copied().payload.speciesName,'Venonat');
        await enter(host);
        const released=()=>read().state.pokemonRecords.filter(p=>p.status==='Released').length;
        assert.equal(released(),mode==='quick'?6:3);
        assert.equal(read().state.classStateByPlayerId.ninja.spotlight??2,mode==='quick'?2:1);
        await evaluate('sendUndoCommand("undo",'+JSON.stringify(read().undoFoundation.decisions.at(-1).id)+')');
        await until(()=>!copied()||errors.length,'Undo Actor '+mode);
        assert.deepEqual(errors,[]);
        assert.equal(released(),3);
        assert.equal(root().actorPlayerId,'third');
        assert.equal(read().state.classStateByPlayerId.ninja.spotlight??2,2);
      }
      if(mode==='sanctuary'||mode==='mark'){
        const c=require('../class-sage-sabotage').view(read(),'ninja');
        assert.equal(read().state.players[2].balance,mode==='mark'?0:9000);
        const res=await request(api+'/player-teams',{command:'sage-intercession',playerId:'ninja',sourceId:activityId,
          pokemonId:c.pokemon[0].id,reward:'',requestId:'bless',expectedVersion:read().version},host.cookie);
        assert.equal(res.status,200,res.body.error);
      }
      if(mode==='steal')return await copyHex();
      const priority=require('../referee-priority');
      if(defense){
        await enter(other);
        const button=mode==='trick'?'[data-dirty-trick=heads]':mode==='negate'?'[data-fusion-negate]':'[data-emergency-escape="emergency-escape-immunity"]';
        await waitFor('!!document.querySelector('+JSON.stringify(button+':not(:disabled)')+')');
        await click(button);
        await until(()=>root().responses.length||errors.length,'Class response');
        assert.deepEqual(errors,[]);
        for(let i=0;i<6&&root().status==='open';i++){
          const g=read(),e=root(),step=priority.currentInteractionPromptStep(e);
          const order=priority.ensureInteractionPromptPriority(e,step,g.state);
          const c={activityId,promptId:step.id,requestId:'protect-'+i,expectedVersion:g.version};
          const out=order.complete?await request(api+'/referee/resolve-response',{...c,playerId:'ninja'},other.cookie):
            await request(api+'/referee/pass',{...c,playerId:order.currentPriorityPlayerId,hostDecision:true},host.cookie);
          assert.equal(out.status,200,out.body.error);
        }
        assert.equal(root().resolution,'negated');
        await enter(owner);
        const paid=read().state;
        assert.equal(paid.players[0].balance,mode==='trick'?10000:mode==='negate'?-500:5500);
        assert.deepEqual(paid.players[0].inventory,mode==='negate'?[]:s.players[0].inventory);
        assert.deepEqual(paid.lingeringStatuses.filter(r=>r.type==='class-cursed-mark').map(r=>r.targetPokemonId),mode==='trick'?[]:['bench']);
        assert.equal(paid.pokemonRecords.filter(p=>p.status==='Released').length,3);
        assert.equal(paid.lingeringStatuses.find(t=>t.id==='shield').status,'active');
        for(let i=0;i<10&&root();i++){
          await enter(host);
          const last=read().undoFoundation.decisions.findLast(row=>row.status==='available');
          await evaluate('els.activityLogTab.click()');
          const selector='[data-server-undo="undo"][data-decision-id="'+last.id+'"]:not(:disabled)';
          await waitFor('!!document.querySelector('+JSON.stringify(selector)+')');
          await click(selector);
          await until(()=>read().undoFoundation.decisions.find(row=>row.id===last.id)?.status!=='available'||errors.length,'Undo '+last.type);
          assert.deepEqual(errors,[]);
        }
        assert.equal(root(),undefined);
        const back=read().state;
        assert.equal(back.players[0].balance,s.players[0].balance);
        assert.deepEqual(back.players[0].inventory,s.players[0].inventory);
        assert.equal(back.pokemonRecords.filter(p=>p.status==='Released').length,0);
        assert.ok(!back.lingeringStatuses.some(r=>r.type==='class-cursed-mark'));
        return;
      }
      for(let i=0;i<5;i++){
        const g=read(),e=g.state.interactionEvents.find(t=>t.id===activityId);
        if(e.status!=='open')break;
        const step=priority.currentInteractionPromptStep(e),order=priority.ensureInteractionPromptPriority(e,step,g.state);
        const c={activityId,promptId:step.id,requestId:'pass-'+i,expectedVersion:g.version};
        const out=order.complete?await request(api+'/referee/resolve',{...c,playerId:'third'},owner.cookie):
          await request(api+'/referee/pass',{...c,playerId:order.currentPriorityPlayerId,hostDecision:true},host.cookie);
        assert.equal(out.status,200,out.body.error);
      }
      assert.equal(root().resolution,'resolved');
      if(mode==='sanctuary'||mode==='mark'){
        const settled=read().state;
        assert.equal(settled.players[0].balance,500);
        assert.equal(settled.players[2].balance,mode==='mark'?-1000:9000);
        assert.equal(settled.moneyLedger.filter(r=>r.cursedMarkPayment).length,Number(mode==='mark'));
        assert.ok(!settled.moneyLedger.some(r=>r.sourceType==='sage-indulgence'));
      }
      if(mode==='quick')return await copyHex();
      const abilities=()=>read().state.battleTeams[gymId].aroma.lockedSlots.map(t=>t.setSnapshot.ability);
      assert.deepEqual(abilities(),['Overgrow','Stall']);
      await enter(owner);
      assert.equal(await evaluate('!!document.querySelector("[data-hex-open]")'),false);
      assert.equal(await evaluate('state.phaseState["Kanto:G3"].battlePhase.revisionWindows?.length||0'),0);
      await enter(other);
      assert.equal(await evaluate('state.phaseState["Kanto:G3"].battlePhase.revisionWindows.filter(w=>w.status==="open").length'),1);
      await enter(host);
      const d=read().undoFoundation.decisions.at(-1);
      await evaluate('sendUndoCommand("undo",'+JSON.stringify(d.id)+')');
      await until(()=>root()?.status==='open'||errors.length,'Hex resolution undo');
      assert.deepEqual(errors,[]);
      if(mode==='sanctuary'||mode==='mark'){
        assert.equal(read().state.players[0].balance,-500);
        assert.equal(read().state.players[2].balance,mode==='mark'?0:9000);
      }
      assert.deepEqual(abilities(),['Overgrow','Overgrow']);
      assert.equal(read().state.lingeringStatuses.find(t=>t.id==='shield').status,'active');
      assert.equal(read().state.pokemonRecords.filter(p=>p.status==='Released').length,3);
      for(let i=0;i<6&&root();i++){
        const last=read().undoFoundation.decisions.findLast(row=>row.status==='available');
        await evaluate('sendUndoCommand("undo",'+JSON.stringify(last.id)+')');
        await until(()=>read().undoFoundation.decisions.find(row=>row.id===last.id)?.status!=='available'||errors.length,'Undo '+last.type);
        assert.deepEqual(errors,[]);
      }
      assert.equal(root(),undefined);
      assert.equal(read().state.pokemonRecords.filter(p=>p.status==='Released').length,0);
      assert.equal(read().state.players[2].balance,s.players[2].balance);
      await enter(owner);
      assert.ok(await evaluate('!!document.querySelector("[data-hex-open]")'));
      return;
    }
    const transfer=process.env.RIVAL_SAGA_MARTYR_TRANSFER_ONLY==='1';
    const repair=process.env.RIVAL_SAGA_MARTYR_REPAIR;
    if(process.env.RIVAL_SAGA_MARTYRDOM_ONLY==='1'||transfer||repair){
      const fixture=require('./martyrdom-fixture');
      const props=repair==='props',older=repair==='old-curse',hex=repair==='hex';
      const seeded=props?fixture.props():hex?fixture.hex():transfer||older?fixture.engineer():repair==='silence'?fixture.silence():repair?fixture.repair(repair):fixture();
      if(older){
        Object.assign(seeded.state.lingeringStatuses.find(r=>r.id==='toxic'),{gym:2,durationGyms:2,expiresAtGym:4,expiresAtSeries:'Kanto',expiresAtPhase:'battle'});
        Object.assign(seeded.state.interactionEvents[0],{series:'Kanto',gym:2,phase:'battle'});
        seeded.refereeDeclarationReceipts.root.sabotageGym='Kanto:G2';
      }
      const game=read(),s=seeded.state;
      let juggler;
      if(props){
        s.activePlayerId='ninja';
        juggler=await request('/api/users',{loginId:'jay',displayName:'Jay',password:'test-password',createOnly:true});
        game.members.push({userId:juggler.body.user.id,role:'player'});
        s.players.at(-1).siteUserId=juggler.body.user.id;
      }
      s.testMarker=id;s.activePage='battlePhase';
      if(repair==='silence'){
        s.activePlayerId='ninja';
        require('./double-major-test-fixture')(s,'ninja','Fairy Tale Girl');
      }
      s.players[0].siteUserId=owner.body.user.id;
      s.players[1].siteUserId=other.body.user.id;
      game.state=s;
      game.refereeDeclarationReceipts=seeded.refereeDeclarationReceipts;
      const api='/api/games/'+id;
      const reveal={command:'reveal-preview',requestId:'open',expectedVersion:game.version,gymId:'Kanto:G3'};
      write(game);
      assert.equal((await request(api+'/battle-preparation',reveal,other.cookie)).status,403);
      const enter=async (account,page='battlePhase')=>{
        const [name,value]=account.cookie.split('=');
        await call('Network.setCookie',{name,value,url:server.baseUrl});
        const origin=await evaluate('performance.timeOrigin');
        await call('Page.navigate',{url:server.baseUrl+'/?view=game&game='+id+'&page='+page});
        await waitFor('performance.timeOrigin!=='+origin+'&&typeof state!=="undefined"&&state.testMarker==="class-d-browser"&&backendSync.version>0');
        await showReferee();
      };
      await enter(host);
      // Match the client shape before the first host save freezes Referee records.
      const normalized=await evaluate('createPersistableStateSnapshot(state)');
      for(const field of ['interactionEvents','lingeringStatuses','pokemonRecords','players'])game.state[field]=normalized[field];
      if(hex)normalized.phaseState['Kanto:G3'].battlePhase.revisionWindows=s.phaseState['Kanto:G3'].battlePhase.revisionWindows;
      game.state.phaseState=normalized.phaseState;
      await call('Page.navigate',{url:'about:blank'});
      await waitFor("location.href==='about:blank'");
      if(props){
        game.version=read().version+1;
        game.state.battleSchedules=normalized.battleSchedules;
        game.serverLockedTeams={'Kanto:G3':game.state.players.map(p=>p.id)};
        game.battlePreparationReceipts=[];
      }
      write(game);
      if(props){
        const declaration=await request(api+'/player-teams',fixture.propCommand(game),juggler.cookie);
        assert.equal(declaration.status,200,declaration.body.error);
        const priority=require('../referee-priority');
        for(let i=0;i<=game.state.players.length;i++){
          const latest=read(),event=latest.state.interactionEvents.at(-1);
          const step=priority.currentInteractionPromptStep(event),order=priority.ensureInteractionPromptPriority(event,step,latest.state);
          const command={activityId:event.id,promptId:step.id,requestId:'props-'+i,expectedVersion:latest.version};
          const response=order.complete?
            await request(api+'/referee/resolve',{...command,playerId:'juggler'},juggler.cookie):
            await request(api+'/referee/pass',{...command,playerId:order.currentPriorityPlayerId,hostDecision:true},host.cookie);
          assert.equal(response.status,200,response.body.error);
          if(order.complete)break;
        }
        assert.equal(read().state.interactionEvents.at(-1).resolution,'resolved');
      }
      if(transfer||older){
        const move=fixture.transfer(game);
        assert.equal((await request(api+'/player-teams',move,owner.cookie)).status,403);
        const applied=await request(api+'/player-teams',move,other.cookie);
        assert.equal(applied.status,200,applied.body.error);
      }
      await enter(host);
      if(older){
        assert.equal(await evaluate('requestServerTeamPreview()'),true,JSON.stringify(errors));
        assert.equal(read().martyrdomWindow,undefined);
        assert.equal(read().state.lingeringStatuses.find(t=>t.currentTransferId).gym,2);
        assert.equal(read().state.players[0].trainerClass,'Sage');
        assert.equal(read().state.players[1].balance,0);
        assert.deepEqual(errors,[]);
        return;
      }
      assert.equal(await evaluate('requestServerTeamPreview()'),false);
      assert.ok(read().martyrdomWindow,JSON.stringify(errors));
      assert.equal(read().state.phaseState['Kanto:G3'].battlePhase.substep,'sabotage');
      const rival=await request(api+'/state',undefined,other.cookie);
      assert.equal(rival.body.martyrdomWindow,undefined);
      assert.deepEqual(rival.body.privateGameplay.martyrdom,{waiting:true});
      const cmd={command:'martyrdom',playerId:'ninja',requestId:'attempt',expectedVersion:read().version,
        windowId:read().martyrdomWindow.id,activate:true,choices:['n-1','n-2','']};
      assert.equal((await request(api+'/player-teams',cmd,other.cookie)).status,403);
      await enter(owner);
      const use='[data-martyr-choice="use"]';
      await waitFor('!!document.querySelector('+JSON.stringify(use)+')');
      assert.equal(await evaluate('document.querySelector('+JSON.stringify(use)+').disabled'),!props);
      if(props){
        const text=await evaluate('document.querySelector("[data-martyr-choice=use]").closest(".live-referee-game-screen").textContent');
        assert.match(text,/Prop Juggle/);assert.match(text,/4,000/);
        assert.match(text,/Florence pays \$2,000/);assert.match(text,/Blue pays \$2,000/);
        assert.equal(text.match(/without absorbing the exchange/g)?.length,1);
        assert.doesNotMatch(text,/Meganium|Pikachu|Sitrus|Lum Berry|private-|Transfers to Sage/);
        assert.equal(await evaluate('document.querySelectorAll("[data-martyr-target]").length'),0);
      }
      if(transfer){
        assert.equal(await evaluate('document.querySelectorAll("[data-martyr-target]").length'),1);
        assert.match(await evaluate('document.querySelector("[data-martyr-target]").closest("label").textContent'),/Magnemite/);
      }
      for(const index of props?[]:transfer||repair?[0]:[0,1]){
        const selector='[data-martyr-target="'+index+'"]';
        await evaluate('(()=>{const f=document.querySelector('+JSON.stringify(selector)+');f.value="n-'+(index+1)+'";f.dispatchEvent(new Event("change",{bubbles:true}));})()');
      }
      await click(use);
      await until(()=>!read().martyrdomWindow,'Martyrdom committed');
      await enter(owner);
      if(props){
        const original=state=>['aroma','third'].map(id=>state.battleTeams['Kanto:G3'][id].lockedSlots[0].setSnapshot.item);
        const saved=read();
        assert.deepEqual(saved.state.players.map(p=>p.balance),[3500,-2000,8000,7500]);
        assert.deepEqual(original(saved.state),original(game.state));
        assert.deepEqual(saved.state.moneyLedger.filter(r=>r.sourceType==='juggle').map(r=>r.amount),[-3000]);
        assert.equal(require('../class-prop-juggle').options(saved,'juggler').length,0);
        await enter(host);
        const d=saved.undoFoundation.decisions.at(-1);
        await evaluate('sendUndoCommand("undo",'+JSON.stringify(d.id)+')');
        await until(()=>read().state.players[0].trainerClass==='Sage','Prop Juggle exchange restored');
        assert.deepEqual(original(read().state),original(game.state).reverse());
        assert.deepEqual(read().state.players.map(p=>p.balance),[-500,0,10000,7500]);
        await enter(owner);
        await waitFor('!!document.querySelector('+JSON.stringify(use)+')');
        await click(use);
        await until(()=>!read().martyrdomWindow,'Reconfirmed exchange restoration');
        await enter(host);
        assert.equal(await evaluate('requestServerTeamPreview()'),true,JSON.stringify(errors));
        assert.deepEqual(original(read().state),original(game.state));
        assert.deepEqual(errors,[]);
        return;
      }
      if(repair==='silence'){
        await enter(owner,'teambuilder');
        assert.equal(await evaluate("state.players[0].trainerClass"),'');
        assert.equal(await evaluate("SagaClassAbilitySource.forClass(state,'ninja','Fairy Tale Girl')?.kind"),'secondary');
        await waitFor("!!document.querySelector('#fairyTalePanel button')");
        await click('#fairyTalePanel button');
        await waitFor("!!document.querySelector('dialog[open] [data-choice=ability]')");
        await click('dialog[open] [data-choice=move]');
        await click('dialog[open] [data-choice=ability]');
        await click('dialog[open] [data-submit]');
        await until(()=>read().undoFoundation.decisions.some(d=>d.type==='undoTransformation'),'secondary Transformation');
        await enter(owner);
        assert.equal(await evaluate("state.pokemonRecords.find(p=>p.id==='n-1').effectBuffs.filter(b=>b.sourceType==='fairy-tale-transformation').length"),2);
        const saved=read(),sourceStatusId=saved.state.lingeringStatuses.find(r=>r.martyrdomOriginId).id;
        const pick={command:'silencing-choice',requestId:'pick',sourceStatusId,playerId:'ninja',buildId:'ninja',
          slotIndex:0,rosterInstanceId:'n-1',moveNames:['Confusion','Disable'],expectedVersion:saved.version};
        assert.equal((await request(api+'/player-teams',pick,other.cookie)).status,403);
        const response=await request(api+'/player-teams',pick,owner.cookie);
        assert.equal(response.status,200,response.body.error);
        const moves=()=>read().state.battleTeams['Kanto:G3'].ninja.lockedSlots[0].setSnapshot.moves.filter(Boolean);
        assert.deepEqual(moves(),pick.moveNames);
        await enter(host);
        for(const type of ['undoMartyrdomRepair','undoTransformation','undoMartyrdom']){
          const d=read().undoFoundation.decisions.find(row=>row.type===type);
          await evaluate('sendUndoCommand("undo",'+JSON.stringify(d.id)+')');
          await until(()=>read().undoFoundation.decisions.find(row=>row.id===d.id)?.status==='undone',type);
          await enter(host);
        }
        assert.equal(moves().length,4);
        assert.equal(read().state.doubleMajor.byPlayerId.ninja.className,'Fairy Tale Girl');
        assert.equal(read().state.players[1].balance,0);
        assert.equal(read().state.players[0].trainerClass,'Sage');
        assert.deepEqual(errors,[]);
        return;
      }
      if(hex){
        const abilities=()=>['aroma','ninja'].map(id=>read().state.battleTeams['Kanto:G3'][id].lockedSlots[0].setSnapshot.ability);
        assert.deepEqual(abilities(),['Overgrow','Truant']);
        const saved=read(),d=saved.undoFoundation.decisions.at(-1);
        assert.equal(saved.state.lingeringStatuses.find(t=>t.id==='shield').status,'active');
        await enter(host);
        await evaluate('sendUndoCommand("undo",'+JSON.stringify(d.id)+')');
        await until(()=>read().state.players[0].trainerClass==='Sage','Ability Hex restored');
        assert.deepEqual(abilities(),['Truant','Compound Eyes']);
        assert.equal(read().state.players[1].balance,0);
        await enter(owner);
        await waitFor('!!document.querySelector("[data-martyr-target]")');
        await evaluate('(()=>{const f=document.querySelector("[data-martyr-target]");f.value="n-1";f.dispatchEvent(new Event("change",{bubbles:true}));})()');
        await click(use);
        await until(()=>!read().martyrdomWindow,'Reconfirmed Ability Hex absorption');
      }
      if(repair){
        const saved=read(),meta=saved.state.phaseState['Kanto:G3'].battlePhase;
        const open=meta.revisionWindows.filter(w=>w.status==='open');
        assert.equal(open.length,2);
        assert.equal(saved.state.players[1].balance,-2000);
        for(const w of open){
          const playerId=w.affectedPlayerId;
          const confirmed=await request(api+'/player-teams',{command:'confirm-revision',playerId,buildId:playerId,
            requestId:w.id,windowId:w.id,gymId:'Kanto:G3',expectedVersion:read().version},playerId==='ninja'?owner.cookie:other.cookie);
          assert.equal(confirmed.status,200,confirmed.body.error);
        }
        await enter(host);
        assert.equal(await evaluate('requestServerTeamPreview()'),true,JSON.stringify(errors));
        const teams=read().state.battleTeams['Kanto:G3'];
        const slots=['aroma','ninja'].map(id=>teams[id].lockedSlots[0]);
        if(hex)assert.deepEqual(slots.map(t=>t.setSnapshot.ability),['Overgrow','Truant']);
        else if(repair==='curse-devolve')assert.deepEqual(slots.map(t=>t.selectedBattleSpecies),['Meganium','Pidgey']);
        else assert.deepEqual(slots.map(t=>t.setSnapshot.level),[105,100]);
        assert.deepEqual(errors,[]);
        return;
      }
      if(transfer){
        assert.equal(await evaluate('state.players[1].balance'),-2000);
        const saved=read(),team=saved.state.battleTeams['Kanto:G3'];
        assert.equal(team.ninja.lockedSlots[0].setSnapshot.item,'Toxic Orb');
        assert.notEqual(team.aroma.lockedSlots[1].setSnapshot.item,'Toxic Orb');
        assert.equal(saved.state.lingeringStatuses.find(r=>r.id==='shield').status,'active');
        await enter(host);
        for(const type of ['undoMartyrdom','undoCurrentTransfer']){
          const decision=saved.undoFoundation.decisions.find(d=>d.type===type);
          if(type==='undoCurrentTransfer')assert.deepEqual(require('../class-current-transfer-locked').capture(read().state,'aroma'),decision.afterLocked);
          if(type==='undoCurrentTransfer')assert.equal(require('../class-current-transfer').reason(read(),decision),'');
          await evaluate('sendUndoCommand("undo",'+JSON.stringify(decision.id)+')');
          await until(()=>read().undoFoundation.decisions.find(d=>d.id===decision.id)?.status==='undone',type);
          await enter(host);
        }
        assert.equal(read().state.players[1].balance,0);
        assert.equal(read().martyrdomWindow,undefined);
        assert.equal(await evaluate('requestServerTeamPreview()'),false);
        await enter(owner);
        await waitFor('!!document.querySelector("[data-martyr-target]")');
        assert.match(await evaluate('document.querySelector("[data-martyr-target]").closest("label").textContent'),/Pikachu/);
        assert.deepEqual(errors,[]);
        return;
      }
      assert.equal(await evaluate('state.players[1].balance'),-6000);
      assert.equal(await evaluate('state.players[0].trainerClass||""'),'');
      assert.equal(read().state.lingeringStatuses.find(r=>r.id==='shield').status,'active');
      assert.equal(read().state.phaseState['Kanto:G3'].battlePhase.revisionWindows.length,4);
      assert.deepEqual(await evaluate("state.lingeringStatuses.filter(r=>r.martyrdomRemovedBy).map(r=>r.status)"),['removed','removed']);
      await enter(host);
      const sacrificed=read();
      const decision=sacrificed.undoFoundation.decisions.find(d=>d.type==='undoMartyrdom');
      await evaluate('sendUndoCommand("undo",'+JSON.stringify(decision.id)+')');
      await until(()=>read().state.players[0].trainerClass==='Sage','Class and payments restored');
      assert.equal(read().state.players[1].balance,0);
      await enter(owner);
      await click('[data-martyr-choice="pass"]');
      await until(()=>!read().martyrdomWindow,'Passed Martyrdom');
      const preview=await request(api+'/battle-preparation',{...reveal,requestId:'after-pass',expectedVersion:read().version},host.cookie);
      assert.equal(preview.status,200,preview.body.error);
      assert.equal(read().state.phaseState['Kanto:G3'].battlePhase.substep,'teamPreview');
      assert.equal(read().state.players[0].trainerClass,'Sage');

      await call('Page.navigate',{url:'about:blank'});
      const preGym=require('./martyrdom-fixture').preGym;
      const prepare=async (gym,playerId='')=>{
        const command=playerId?'keep':'start';
        const result=await request(api+'/class-window',{command,requestId:'prepare-'+gym+'-'+playerId,
          ...(playerId?{playerId,hostDecision:true}:{}),gymKey:'Kanto:G'+gym,expectedVersion:read().version},host.cookie);
        assert.equal(result.status,200,result.body.error);
      };
      sacrificed.version=read().version+1;
      write(sacrificed);
      for(const w of sacrificed.state.phaseState['Kanto:G3'].battlePhase.revisionWindows){
        const playerId=w.affectedPlayerId;
        const confirmed=await request(api+'/player-teams',{command:'confirm-revision',playerId,buildId:playerId,
          requestId:w.id,windowId:w.id,gymId:'Kanto:G3',expectedVersion:read().version},playerId==='ninja'?owner.cookie:other.cookie);
        assert.equal(confirmed.status,200,confirmed.body.error);
      }
      await enter(host);
      assert.equal(await evaluate('requestServerTeamPreview()'),true,JSON.stringify(errors));
      await call('Page.navigate',{url:'about:blank'});
      await waitFor("location.href==='about:blank'");
      assert.equal(read().state.phaseState['Kanto:G3'].battlePhase.substep,'teamPreview');
      const award=read();
      // Stage the intervening reward and Gym boundaries. Use the production
      // grant so the browser reloads the same secondary instance throughout.
      const reward={gateId:'identity',sliceId:'classy',id:'earned',playerId:'ninja',sliceAcceptedAt:'accepted'};
      award.state=require('../victory-road-class-access').apply(award,reward,[{className:'Hiker'}],new Date().toISOString()).state;
      const assignment=award.state.doubleMajor.byPlayerId.ninja;
      write(preGym(award,4));
      await prepare(4);
      assert.deepEqual(read().classWindowLedger.entries.map(e=>e.playerId),['aroma','third']);
      for(const id of ['aroma','third'])await prepare(4,id);
      assert.equal(read().state.classWindow.status,'complete');
      await enter(owner);
      assert.equal(await evaluate("state.players[0].trainerClass"),'');
      assert.equal(await evaluate("SagaClassAbilitySource.forClass(state,'ninja','Hiker')?.kind"),'secondary');
      await call('Page.navigate',{url:'about:blank'});
      await waitFor("location.href==='about:blank'");
      const following=preGym(read(),5);
      following.version++;
      write(following);
      await prepare(5);
      assert.equal(read().state.classAcquisitions.at(-1).sourceKind,'class-return');
      await enter(owner);
      const roll='[data-rebrand-command="roll"]';
      await waitFor('!!document.querySelector('+JSON.stringify(roll)+')');
      assert.match(await evaluate('document.querySelector(".rebrand-wheel").textContent'),/after Martyrdom/);
      await click(roll);
      await until(()=>read().state.classAcquisitions.at(-1).rolls.length===1,'return Class roll');
      const result=read().state.classAcquisitions.at(-1).rolls[0].result;
      await enter(owner);
      const keep='[data-rebrand-command="lock"]';
      await waitFor('!!document.querySelector('+JSON.stringify(keep)+')');
      await click(keep);
      await until(()=>read().state.players[0].trainerClass===result,'Class re-entry');
      assert.equal(read().state.classStateByPlayerId.ninja.classLock,undefined);
      assert.notEqual(result,'Hiker');
      assert.deepEqual(read().state.doubleMajor.byPlayerId.ninja,assignment);
      assert.equal(read().state.players[1].balance,-6000);
      assert.deepEqual(errors,[]);
      return;
    }
    if(process.env.RIVAL_SAGA_BLESSING_ONLY==='1'){
      for(const count of [1,2]){
        const gameId='sage-blessing-browser-'+count,base='/api/games/'+gameId;
        assert.equal((await request('/api/games',{id:gameId},host.cookie)).status,201);
        const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json');
        const g={...store.read(file),...require('./ruin-research-fixture').researchGame(3,gameId),members:read().members};
        const s=g.state;
        s.players[0].trainerClass=s.classStateByPlayerId.ninja.className='Sage';
        s.players[0].siteUserId=owner.body.user.id;
        s.players[1].siteUserId=other.body.user.id;
        s.pokemonRecords[1].sageBlessings=count;
        store.write(file,g);
        const saved=()=>store.read(file);
        async function open(account){
          const [name,value]=account.cookie.split('=');
          await call('Network.setCookie',{name,value,url:server.baseUrl});
          await call('Page.navigate',{url:server.baseUrl+'/?view=game&game='+gameId+'&page=battlePhase'});
          await delay(250);
          await waitFor("typeof state!=='undefined'&&state.testMarker==='"+gameId+"'&&currentPrivateGameplayView()?.sageBlessing");
          await showReferee();
        }
        const select=async(selector,value)=>evaluate('(()=>{const el=document.querySelector('+JSON.stringify(selector)+');el.value='+JSON.stringify(value)+';el.dispatchEvent(new Event("change",{bubbles:true}));})()');
        await open(owner);
        await waitFor('!!document.querySelector("[data-blessing-recipient]")');
        await select('[data-blessing-recipient]','n-2');
        assert.equal(await evaluate('document.querySelector("[data-blessing-confirm]").disabled'),true);
        const reward=await evaluate('document.querySelector("[data-blessing-reward]").options[1].value');
        const cmd={command:'sage-blessing',requestId:'wrong-owner',playerId:'ninja',pokemonId:'n-2',reward,expectedVersion:saved().version};
        assert.equal((await request(base+'/player-teams',cmd,other.cookie)).status,403);
        assert.deepEqual((await request(base+'/state',undefined,other.cookie)).body.privateGameplay.sageBlessing,[]);
        await select('[data-blessing-reward]',reward);
        await click('[data-blessing-confirm]');
        await until(()=>saved().sageBlessingChoices?.length===1,'Saved Blessing');
        assert.equal((await request(base+'/state',undefined,other.cookie)).body.sageBlessingChoices,undefined);
        await open(host);
        await click('#finalizeGymResults');
        await until(()=>saved().gymPayments?.payments?.length===1,'Blessing payment');
        await open(host);
        await waitFor('!!document.querySelector("[data-undo-gym-payment]")');
        const p=await evaluate("state.pokemonRecords.find(p=>p.id==='n-2')");
        assert.equal(p.sageBlessings,count+1);
        assert.ok((await evaluate('renderPokemonPanel(state.players[0]);els.pokemonRows.textContent')).includes('Blessings '+(count+1)+'/3'));
        assert.ok(p.effectBuffs.some(b=>b.abilityName===reward||b.moveNames?.includes(reward)));
        await click('[data-undo-gym-payment]');
        await until(()=>saved().gymPayments.payments[0].reversal,'Reversed Blessing payment');
        assert.equal(saved().state.pokemonRecords[1].sageBlessings,count);
        await evaluate('els.activityLogTab.click()');
        const button='[data-server-undo="undo"][data-decision-id="'+saved().sageBlessingChoices[0].id+'"]:not(:disabled)';
        await waitFor('!!document.querySelector('+JSON.stringify(button)+')');
        await click(button);
        await until(()=>!saved().sageBlessingChoices.length,'Reopened Blessing');
        await open(owner);
        await waitFor('!!document.querySelector("[data-blessing-recipient]")');
        assert.deepEqual(errors,[]);
      }
      return;
    }
    const actorSage=process.env.RIVAL_SAGA_ACTOR_SAGE_ONLY==='1';
    if(actorSage||process.env.RIVAL_SAGA_SAGE_ONLY==='1'||process.env.RIVAL_SAGA_INTERCESSION_ONLY==='1'){
      const intercession=process.env.RIVAL_SAGA_INTERCESSION_ONLY==='1';
      const seedGame=read();
      const open=async account=>{
        const [name,value]=account.cookie.split('=');
        await call('Network.setCookie',{name,value,url:server.baseUrl});
        const start=await evaluate('performance.timeOrigin');
        await call('Page.navigate',{url:server.baseUrl+'/?view=game&game='+id+'&page=battlePhase'});
        await waitFor('performance.timeOrigin!=='+start+'&&typeof state!=="undefined"&&state.testMarker==="class-d-browser"&&backendSync.version>0');
      };
      const cases=['pay','retarget','redirect','payday','decline-payday','combined','species'];
      if(actorSage)cases.push('award','excluded','poor');
      for(const scenario of intercession?['intercession']:cases){
        const species=scenario==='species',combined=scenario==='combined',toll=scenario==='pay'||combined||species,payday=scenario.endsWith('payday'),redirect=scenario==='redirect'||payday;
        const g=structuredClone(seedGame),s=g.state={...controlStateFixture(id),testMarker:id};
        g.version=read().version+1;
        s.players[0].siteUserId=owner.body.user.id;s.players[1].siteUserId=other.body.user.id;
        s.players[2].siteUserId=host.body.user.id;
        const sage=s.players[toll&&!species||scenario==='excluded'||scenario==='poor'?1:2];
        if(scenario==='poor')s.players[0].balance=999;
        if(species)s.pokemonRecords.push({...s.pokemonRecords.find(p=>p.id==='red-garchomp'),id:'unfielded-garchomp',trainerId:sage.id});
        const className=actorSage?'Actor':'Sage',instanceId=actorSage?'actor':'sage';
        Object.assign(sage,{trainerClass:className,trainerClassInstanceId:instanceId});
        s.classStateByPlayerId={[sage.id]:{instanceId,className}};
        if(combined)for(const holder of ['red','steevee'])require('../token-control-effects').resolvePayday(s,{actorPlayerId:holder,targetPlayerId:holder,sourceEffectId:'fee-'+holder});
        if(redirect){
          s.players[0].balance=payday?1000:100;
          if(payday)require('../token-control-effects').resolvePayday(s,{actorPlayerId:'steevee',targetPlayerId:'steevee',sourceEffectId:'redirect-fee'});
          Object.assign(s.players[1],{trainerClass:'Juggler',trainerClassInstanceId:'j'});
          s.classStateByPlayerId.red={className:'Juggler',instanceId:'j'};
        }
        s.players[0].inventory.push({id:'sage-candy',type:'TOKEN',name:'Inverse Candy',tokenDefinitionId:'inverse-candy'});
        s.activePlayerId='gold';s.currentPhase=s.phase='battle';
        s.phaseState={'Kanto:G1':{currentPhase:'battle',flowState:'sabotage',battlePhase:{substep:'sabotage',revisionWindows:[],revisionOperations:[]}}};
        s.battleTeams={'Kanto:G1':{red:{locked:true,lockedSlots:[{pokemonRecordId:'red-garchomp',setSnapshot:{moves:['Earthquake']}}]}}};
        require('../token-control-effects').resolveSubstitutePlacement(s,{targetPokemonId:'red-garchomp',targetPokemonIds:['red-garchomp']},{series:'Kanto',gym:1,makeId:()=>'sage-shield'});
        if(intercession){
          s.battleTeams['Kanto:G1'].steevee={locked:true,lockedSlots:[{pokemonRecordId:'steevee-alakazam',setSnapshot:{moves:['Psychic']}}]};
          s.pokemonRecords.find(p=>p.id==='steevee-alakazam').sageBlessings=2;
        }
        const leaveRoom=async()=>{await call('Page.navigate',{url:'about:blank'});await waitFor("location.href==='about:blank'");};
        async function replaceFixture(){
          await leaveRoom();
          // A final poll can still have the test file open briefly on Windows.
          for(let i=0;;i++){
            try{return write(g);}catch(err){
              if(err.code!=='EPERM'||i===4)throw err;
              await delay(100);
            }
          }
        }
        if(actorSage){
          if(['pay','award'].includes(scenario)){
            const start=structuredClone(s);
            Object.assign(start,{currentPhase:'start',phase:'start',battleTeams:{},phaseState:{'Kanto:G1':{currentPhase:'start',flowState:'preGym'}}});
            g.state=start;
            await call('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:false});
            await replaceFixture();await open(scenario==='pay'?other:host);await showReferee();
            const ability=scenario==='pay'?'sage.sanctuary':'sage.indulgence';
            await waitFor('!!document.querySelector("[data-actor-role]")');
            const option=await evaluate('Array.from(document.querySelector("[data-actor-role]").options).find(o=>o.value==='+JSON.stringify(ability)+').text');
            assert.doesNotMatch(option,/Integration pending/);
            await evaluate('document.querySelector("[data-actor-role]").value='+JSON.stringify(ability));
            assert.ok(await evaluate('(()=>{const el=document.querySelector("[data-actor-confirm]");el.scrollIntoView({block:"center",behavior:"instant"});const r=el.getBoundingClientRect();return r.width>0&&r.left>=-1&&r.right<=innerWidth+1&&r.top>=-1&&r.bottom<=innerHeight+1})()'));
            await click('[data-actor-confirm]');
            await until(()=>{assert.deepEqual(errors,[]);return read().state.classStateByPlayerId[sage.id].actorRoles?.current.id===ability;},'Sage Role selected');
            await call('Emulation.clearDeviceMetricsOverride');
            const cast=read();
            Object.assign(g,cast,{state:{...cast.state,phase:s.phase,currentPhase:s.currentPhase,phaseState:s.phaseState,battleTeams:s.battleTeams},version:cast.version+1});
          }else{
            const roles=require('../class-actor-roles');
            const retain=scenario!=='excluded';
            if(retain)roles.replace(s,sage.id,'sage.sanctuary',false,'casting:passive');
            roles.replace(s,sage.id,'sage.indulgence',retain,'casting:current');
          }
        }
        const beforeRole=structuredClone(g.state.classStateByPlayerId[sage.id].actorRoles);
        await replaceFixture();await open(host);
        // Host delivery intentionally omits other Trainers' locked sets.
        // Keep the original private teams when preparing this Sabotage room.
        g.state={...await evaluate('createPersistableStateSnapshot(state)'),battleTeams:s.battleTeams,testMarker:id};
        await replaceFixture();
        await open(owner);
        await evaluate("claimProvisionalEffect({playerId:'gold',inventoryRecordId:'sage-candy',effectContractId:'inverse-candy'})");
        await evaluate("state.liveRefereeEffectDraft={...state.liveRefereeEffectDraft,targetPokemonId:'red-garchomp',targetPlayerId:'red'}");
        if(combined)await evaluate("window.paydayPrompts=[];window.confirm=message=>{if(message.includes('Payday'))window.paydayPrompts.push(message);return !message.includes('Sanctuary')||window.acceptSage;}");
        if(scenario==='poor'){
          const refused=await evaluate("confirmProvisionalDeclaration().then(()=>'',e=>e.message)");
          assert.match(refused,/Insufficient funds for Sanctuary/);
          await open(owner);
          const untouched=read().state;
          assert.equal(untouched.players[0].balance,999);
          assert.ok(untouched.players[0].inventory.some(t=>t.id==='sage-candy'));
          assert.ok(!untouched.moneyLedger?.some(r=>r.sourceType?.startsWith('sage-')));
          assert.ok(untouched.lingeringStatuses.some(t=>t.id==='sage-shield'&&t.status==='active'));
          continue;
        }
        if(!redirect&&!['award','excluded'].includes(scenario)){
          if(!toll)await evaluate("Object.assign(state.liveRefereeEffectDraft,{targetPokemonId:'steevee-alakazam',targetPlayerId:'steevee'})");
          declineSanctuary=true;
          const refusal=await evaluate("confirmProvisionalDeclaration().then(()=>'',e=>e.message)");
          assert.match(refusal,/Sanctuary/);assert.equal(read().state.players[0].balance,10000);
          declineSanctuary=false;
          if(combined)await evaluate('window.acceptSage=true');
          assert.ok(read().state.players[0].inventory.some(t=>t.id==='sage-candy'));
          if(!toll)await evaluate("Object.assign(state.liveRefereeEffectDraft,{targetPokemonId:'red-garchomp',targetPlayerId:'red'})");
        }
        const event=await evaluate('confirmProvisionalDeclaration()');
        assert.ok(event.payload.serverRefereeOwned);
        if(combined){
          const prompts=await evaluate('window.paydayPrompts');
          assert.equal(prompts.length,1);assert.match(prompts[0],/1,000 to Red/);assert.doesNotMatch(prompts[0],/Steevee/i);
        }
        await open(owner);
        const balances=()=>read().state.players.map(p=>p.balance);
        if(actorSage){
          assert.deepEqual(read().state.classStateByPlayerId[sage.id].actorRoles,beforeRole);
          assert.ok(!read().sageIntercessions?.length);
        }
        if(toll&&!species&&!actorSage){
          // The caster also has a Garchomp. Sage's Intercession precedes responses.
          const choice=require('../class-sage-sabotage').view(read(),'red');
          const grant=await request('/api/games/'+id+'/player-teams',{command:'sage-intercession',playerId:'red',sourceId:event.id,
            pokemonId:choice.pokemon[0].id,reward:'',requestId:'bless-'+scenario,expectedVersion:read().version},other.cookie);
          assert.equal(grant.status,200,grant.body.error);
        }
        if(intercession){
          const api='/api/games/'+id;
          assert.equal(read().sageIntercessions?.[0]?.sourceId,event.id);
          const rival=await request(api+'/state',undefined,other.cookie);
          assert.deepEqual(rival.body.privateGameplay.sageBlessing,[]);
          assert.equal(rival.body.sageIntercessions,undefined);
          assert.equal(rival.body.privateGameplay.intercessionPending,true);
          const early=await request(api+'/referee/pass',{activityId:event.id,promptId:'event:'+event.id,requestId:'early',playerId:'red',expectedVersion:read().version},other.cookie);
          assert.equal(early.status,409);
          assert.match(early.body.error,/Intercession/);
          const mon=()=>read().state.pokemonRecords.find(p=>p.id==='steevee-alakazam');
          for(let attempt=0;attempt<2;attempt++){
            await open(host);await showReferee();
            await waitFor('!!document.querySelector("[data-blessing-recipient]")');
            await evaluate('(()=>{const el=document.querySelector("[data-blessing-recipient]");el.selectedIndex=1;el.dispatchEvent(new Event("change",{bubbles:true}));})()');
            const reward=await evaluate('(()=>{const el=document.querySelector("[data-blessing-reward]");el.selectedIndex=1;const value=el.value;el.dispatchEvent(new Event("change",{bubbles:true}));return value;})()');
            assert.equal((await request(api+'/player-teams',{command:'sage-intercession',playerId:'steevee',sourceId:event.id,pokemonId:mon().id,reward,requestId:'wrong',expectedVersion:read().version},other.cookie)).status,403);
            await click('[data-blessing-confirm]');
            await until(()=>mon().sageBlessings===3,'Intercession grant');
            await open(host);
            assert.ok(mon().effectBuffs.some(b=>b.abilityName===reward));
            if(!attempt){
              await evaluate('sendUndoCommand("undo",'+JSON.stringify(read().sageIntercessions[0].choiceId)+')');
              await until(()=>mon().sageBlessings===2,'Intercession undo');
            }
          }
        }
        if(redirect){
          const path='/api/games/'+id+'/referee/',priority=require('../referee-priority');
          const input={activityId:event.id,promptId:'event:'+event.id,playerId:'red',classAbility:'hot-potato',
            replacementId:'steevee-alakazam',requestId:'move',expectedVersion:read().version};
          assert.equal((await request(path+'respond',input,owner.cookie)).status,403);
          const moved=await request(path+'respond',input,other.cookie);
          assert.equal(moved.status,200,moved.body.error);
          assert.deepEqual(balances(),[payday?1000:100,10000,10000]);
          for(let i=0;i<5;i++){
            const game=read(),e=game.state.interactionEvents.find(r=>r.id===event.id);
            const step=priority.currentInteractionPromptStep(e),order=priority.ensureInteractionPromptPriority(e,step,game.state);
            if(order.complete)break;
            const playerId=order.currentPriorityPlayerId;
            const passed=await request(path+'pass',{activityId:e.id,promptId:step.id,playerId,requestId:'pass'+i,expectedVersion:game.version},
              {gold:owner,red:other,steevee:host}[playerId].cookie);
            assert.equal(passed.status,200,passed.body.error);
          }
          const resolve={activityId:event.id,promptId:moved.body.response.promptStepId,playerId:'red',requestId:'finish',expectedVersion:read().version};
          const result=await request(path+'resolve-response',resolve,other.cookie);
          assert.equal(result.status,200,result.body.error);
          assert.ok((await request(path+'resolve-response',resolve,other.cookie)).body.duplicate);
          if(payday){
            assert.deepEqual(balances(),[1000,10000,10000]);
            const answer=scenario==='payday'?'pay':'keep';
            const selector='[data-payday-redirect="'+answer+'"]';
            await open(owner);await showReferee();

            await waitFor('!!document.querySelector('+JSON.stringify(selector)+')');
            await click(selector);
            const final=answer==='pay'?-1000:1500;
            await waitFor('state.players[0].balance==='+final);
            assert.deepEqual(balances(),[final,10000,answer==='pay'?12000:10000]);
            await open(host);
            for(let i=0;i<2&&balances()[0]===final;i++){
              const d=read().undoFoundation.decisions.findLast(d=>d.status==='available');
              await evaluate('sendUndoCommand("undo",'+JSON.stringify(d.id)+')');
            }
            assert.deepEqual(balances(),[1000,10000,10000]);
            continue;
          }
          assert.deepEqual(balances(),[-900,10000,11000]);
          await open(owner);assert.equal(await evaluate('state.players[0].balance'),-900);
          await open(host);
          for(let i=0;i<2&&balances()[0]===-900;i++){
            const latest=read(),d=latest.undoFoundation.decisions.findLast(d=>d.status==='available');
            assert.equal(d.type,'undoRefereeResolution');
            await evaluate('sendUndoCommand("undo",'+JSON.stringify(d.id)+')');
          }
          assert.deepEqual(balances(),[100,10000,10000]);
          continue;
        }
        assert.deepEqual(balances(),combined?[8000,11000,10000]:toll?[9000,10000,10000]:[10000,10000,10000]);
        const priority=require('../referee-priority');
        for(let i=0;i<5;i++){
          const latest=read(),e=latest.state.interactionEvents.find(row=>row.id===event.id);
          if(e.status!=='open')break;
          const step=priority.currentInteractionPromptStep(e),order=priority.ensureInteractionPromptPriority(e,step,latest.state);
          const playerId=order.complete?'gold':order.currentPriorityPlayerId,account={gold:owner,red:other,steevee:host}[playerId];
          const reply=await request('/api/games/'+id+'/referee/'+(order.complete?'resolve':'pass'),
            {activityId:event.id,promptId:step.id,playerId,requestId:'sage-'+i,expectedVersion:latest.version},account.cookie);
          assert.equal(reply.status,200,reply.body.error);
        }
        const done=read().state;
        if(intercession)assert.equal(done.pokemonRecords.find(p=>p.id==='steevee-alakazam').sageBlessings,3);
        assert.equal(done.interactionEvents.find(e=>e.id===event.id).resolution,'resolved');
        assert.deepEqual(balances(),combined?[8000,12000,10000]:species?[9000,10000,11000]:toll?[9000,11000,10000]:scenario==='excluded'?[10000,10000,10000]:[10500,10000,10000]);
        if(scenario==='excluded')assert.doesNotMatch(done.log[0].item,/Sanctuary|Indulgence/);
        else assert.match(done.log[0].item,toll?/Sanctuary/:/Indulgence/);
        if(actorSage){
          assert.deepEqual(done.classStateByPlayerId[sage.id].actorRoles,beforeRole);
          assert.equal(done.players.find(p=>p.id===sage.id).trainerClass,'Actor');
          assert.equal((done.moneyLedger||[]).filter(r=>r.sageId===sage.id&&r.stage==='settled').length,Number(scenario!=='excluded'));
        }
        assert.ok(done.lingeringStatuses.some(t=>t.id==='sage-shield'&&t.status==='consumed'));
        assert.ok(!done.lingeringStatuses.some(t=>t.type==='curse-inverse-candy'&&t.targetPokemonId==='red-garchomp'));
        await open(host);
        if(intercession){
          const latest=read().undoFoundation.decisions.at(-1);
          await evaluate('sendUndoCommand("undo-referee-use",'+JSON.stringify(latest.id)+')');
          await until(()=>read().state.lingeringStatuses.some(t=>t.id==='sage-shield'&&t.status==='active'),'Restored Substitute');
          assert.equal(read().state.pokemonRecords.find(p=>p.id==='steevee-alakazam').sageBlessings,2);
          assert.equal(read().sageIntercessions[0].choiceId,undefined);
          assert.ok(read().state.players[0].inventory.some(t=>t.id==='sage-candy'));
          assert.deepEqual(errors,[]);
          return;
        }
        await evaluate('sendUndoCommand("undo-referee-use",'+JSON.stringify(read().undoFoundation.decisions.at(-1).id)+')');
        assert.deepEqual(balances(),[10000,10000,10000]);
        assert.ok(!read().state.moneyLedger?.some(r=>r.sourceType?.startsWith('sage-')));
        if(actorSage){
          await open(sage.id==='red'?other:host);
          assert.equal(await evaluate('state.players[0].balance'),10000);
          assert.deepEqual(read().state.classStateByPlayerId[sage.id].actorRoles,beforeRole);
        }
        assert.ok(read().state.players[0].inventory.some(t=>t.id==='sage-candy'));
        assert.ok(read().state.lingeringStatuses.some(t=>t.id==='sage-shield'&&t.status==='active'));
      }
      const game=require('./prop-juggle-fixture')(),s=game.state;
      s.players[2].trainerClass=s.classStateByPlayerId.third.className=actorSage?'Actor':'Sage';
      if(actorSage)require('../class-actor-roles').replace(s,'third','sage.sanctuary',false,'casting:prop');
      for(const holder of ['aroma','third'])require('../token-control-effects').resolvePayday(s,{actorPlayerId:holder,targetPlayerId:holder,sourceEffectId:'fee-'+holder});
      Object.assign(game,{id,version:read().version+1,members:seedGame.members,serverLockedTeams:{'Kanto:G3':['ninja','aroma','third']}});
      game.state={...controlStateFixture(id),...s,testMarker:id,activePlayerId:'ninja',activePage:'battlePhase'};
      game.state.players.forEach(p=>p.siteUserId=p.id==='ninja'?owner.body.user.id:p.id==='aroma'?other.body.user.id:'');
      write(game);await open(owner);await showReferee();
      const press=async selector=>{await waitFor('!!document.querySelector('+JSON.stringify(selector)+')');await click(selector);};
      for(const selector of ['[data-juggle-open=prop-juggle]','[data-juggle-owner=aroma]','[data-juggle-pick="slot:aroma:0"]','[data-juggle-owner=third]','[data-juggle-pick="slot:third:0"]'])await press(selector);
      assert.match(await evaluate('document.querySelector("[data-juggle-confirm]").textContent'),/5,000 including Payday/);
      await press('[data-juggle-confirm]');
      await waitFor('state.players[0].balance===4000');
      await open(owner);assert.deepEqual(await evaluate('state.players.map(p=>p.balance)'),[4000,11000,11000]);
      await open(host);await evaluate('els.activityLogTab.click()');
      await press('[data-server-undo="undo"][data-decision-id="'+read().undoFoundation.decisions.at(-1).id+'"]:not(:disabled)');
      await waitFor('state.players[0].balance===10000');
      assert.deepEqual(read().state.players.map(p=>p.balance),[10000,10000,10000]);
      assert.deepEqual(errors,[]);return;
    }
    if(process.env.RIVAL_SAGA_ACTOR_GYM_ONLY==='1'||process.env.RIVAL_SAGA_ACTOR_CASINO_ONLY==='1'){
      const {fixture,end}=require('./actor-gym-fixture'),seedGame=read();
      const open=async account=>{
        const [name,value]=account.cookie.split('=');
        await call('Network.setCookie',{name,value,url:server.baseUrl});
        const start=await evaluate('performance.timeOrigin');
        await call('Page.navigate',{url:server.baseUrl+'/?view=game&game='+id+'&page=actionPhase'});
        await waitFor('performance.timeOrigin!=='+start+'&&typeof state!=="undefined"&&state.testMarker==="class-d-browser"&&backendSync.version>0');
      };
      if(process.env.RIVAL_SAGA_ACTOR_CASINO_ONLY==='1'){
        const g=fixture(true),roles=require('../class-actor-roles');
        Object.assign(g.state,{pokemonRecords:[],battleRecords:[],battleTeams:{}});
        roles.replace(g.state,'a','ranger.field-experience',false,'casting');
        roles.replace(g.state,'a','gambler.casino-regular',true,'change');
        Object.assign(g,{id,version:read().version+1,members:seedGame.members});
        g.state={...controlStateFixture(id),...g.state,testMarker:id,activePlayerId:'a',activePage:'actionPhase'};
        g.state.players.forEach(p=>p.siteUserId=p.id==='a'?owner.body.user.id:other.body.user.id);
        write(g);await open(host);
        g.state={...await evaluate('createPersistableStateSnapshot(state)'),teambuilder:g.state.teambuilder};
        write(g);await open(owner);
        await evaluate('ensurePokemonBuildDataLoaded({renderOnLoad:false})');
        const stats=await evaluate(`(()=>{
          const phase=ensureGymPhaseState(state.series,state.gym),before=phase.currentPhase;
          const p={id:'actor-test',name:'Gible',currentSpecies:'Gible',trainerId:'a',rosterType:'Active',status:'Active'};
          state.pokemonRecords.push(p);
          try{
            phase.currentPhase='battle';
            const slot={pokemonRecordId:p.id,slotIndex:0,selectedBattleSpecies:'Gible',moves:['Tackle'],level:999};
            const set=teambuilderEffectiveSlot(slot,p);
            const text=teambuilderExportShowdownText({playerId:'a',slots:[slot]},activePlayer());
            const viewer=sanitizeBattleTeamSlot({...slot,setSnapshot:set},'a',{playerId:'a'});
            phase.currentPhase='battle-results';
            const after=teambuilderEffectiveSlot(slot,p);
            return [viewer.set.level,text.includes('Level: 103'),after.level,teambuilderCalculatedStatsForSlot(set,p).hp>teambuilderCalculatedStatsForSlot(after,p).hp];
          }finally{phase.currentPhase=before;state.pokemonRecords.pop();}
        })()`);
        assert.deepEqual(stats,[103,true,100,true]);
        await evaluate("v2SetSelectedActionDestination('gamecorner');render();document.querySelector('[data-action-preview=gamecorner]')?.click()");
        const press=async selector=>{await waitFor('!!document.querySelector('+JSON.stringify(selector)+')');await click(selector);};
        assert.equal(await evaluate("actionVisitCostLabel('gamecorner','a')"),'Free with Casino Regular');
        await press('[data-modern-start=gamecorner]');
        await press('[data-corner-roulette-play]');
        await press('[data-corner-roulette-spin]');
        const review="modernActionSession('gamecorner','a')?.casinoReview";
        await waitFor(review);const original=read().state.actionServiceSessions[0].casinoReview;
        await open(owner);
        assert.ok(await evaluate('state.classStateByPlayerId.a.actorRoles.current.spent'));
        assert.equal(await evaluate('actionUsedByPlayer("a")'),0);
        await press('[data-corner-casino=casino-reroll]');
        await waitFor("modernActionSession('gamecorner','a')?.casinoRerollUsed");
        await open(host);await evaluate('els.activityLogTab.click()');
        await press('[data-server-undo="undo"][data-decision-id="'+read().undoFoundation.decisions.at(-1).id+'"]:not(:disabled)');
        await waitFor('state.actionServiceSessions[0].casinoReview');
        assert.deepEqual(read().state.actionServiceSessions[0].casinoReview,original);
        assert.deepEqual(errors,[]);return;
      }
      for(const ranger of [true,false]){
        const g=fixture(ranger);
        if(!ranger)end(g);
        Object.assign(g,{id,version:read().version+1,members:seedGame.members});
        g.state={...controlStateFixture(id),...g.state,testMarker:id,activePlayerId:'a',activePage:'actionPhase'};
        g.state.players.forEach(p=>p.siteUserId=p.id==='a'?owner.body.user.id:other.body.user.id);
        write(g);await open(host);
        const defaults=await evaluate('createPersistableStateSnapshot(state)');
        g.state={...defaults,teambuilder:g.state.teambuilder,youngsterGymRewards:g.state.youngsterGymRewards};
        write(g);await open(owner);
        const spent='state.classStateByPlayerId.a.actorRoles.current.spent',claimed='state.youngsterGymRewards.a["role-model"]';
        if(ranger){
          await evaluate("v2SetSelectedActionDestination('ranger-base');render();document.querySelector('[data-action-preview=ranger-base]')?.click()");
          const start='document.querySelector("[data-modern-start=ranger-base]")';
          await waitFor(start);
          assert.match(await evaluate(start+'.textContent'),/Free with Ranger Authority/);
          await evaluate(start+'.click()');await waitFor(spent+'&&!actionServiceInProgress');
          await open(owner);assert.ok(await evaluate(spent));
          assert.equal(await evaluate('actionUsedByPlayer("a")'),0);
          assert.equal(await evaluate("actionVisitCostLabel('ranger-base','a')"),'Spend 1 Action');
        }else{
          await click('[data-game-ribbon=shop]');
          for(const selector of ['[data-youngster-field=rival]','[data-youngster-field=recipient]','[data-youngster-field=move]','[data-youngster-field=move][aria-pressed=false]','[data-youngster-claim=role-model]']){
            await waitFor('!!document.querySelector('+JSON.stringify(selector)+')');await click(selector);
          }
          await waitFor(claimed);await open(owner);assert.ok(await evaluate(claimed));
          assert.equal(await evaluate(spent),false);
        }
        await open(host);await evaluate('els.activityLogTab.click()');
        const inverse='[data-server-undo="undo"][data-decision-id="'+read().undoFoundation.decisions.at(-1).id+'"]:not(:disabled)';
        await waitFor('!!document.querySelector('+JSON.stringify(inverse)+')');await click(inverse);
        await waitFor('!'+(ranger?spent:claimed));
        if(ranger)assert.equal(await evaluate("actionVisitCostLabel('ranger-base','a')"),'Free with Ranger Authority');
        else assert.ok(require('../class-youngster-reward').view(read(),'a').rivals.length);
      }
      assert.deepEqual(errors,[]);return;
    }
    if(process.env.RIVAL_SAGA_ACTOR_HOT_ONLY==='1'||process.env.RIVAL_SAGA_ACTOR_PROP_ONLY==='1'){
      const seedGame=read(),hot=require('./actor-hot-fixture');
      const open=async(account,page='actionPhase')=>{
        const [name,value]=account.cookie.split('=');
        await call('Network.setCookie',{name,value,url:server.baseUrl});
        const start=await evaluate('performance.timeOrigin');
        await call('Page.navigate',{url:server.baseUrl+'/?view=game&game='+id+'&page='+page});
        await waitFor('performance.timeOrigin!=='+start+'&&typeof state!=="undefined"&&state.testMarker==="class-d-browser"&&backendSync.version>0');
        await showReferee();
      };
      if(process.env.RIVAL_SAGA_ACTOR_PROP_ONLY==='1'){
        const prop=require('./actor-prop-fixture');
        const press=async selector=>{await waitFor('!!document.querySelector('+JSON.stringify(selector)+')');await click(selector);};
        for(const mode of ['role','steal','quick']){
          let g=prop.fixture(mode==='role');
          if(mode!=='role')g=prop.declare(g).game;
          if(mode==='quick')g=prop.settle(g).game;
          Object.assign(g,{id,version:read().version+1,members:seedGame.members,serverLockedTeams:{'Kanto:G3':['ninja','aroma','third']}});
          g.state={...controlStateFixture(id),...g.state,testMarker:id,activePlayerId:'aroma',activePage:'battlePhase'};
          g.state.players.forEach(p=>p.siteUserId=p.id==='aroma'?owner.body.user.id:p.id==='ninja'?other.body.user.id:'');
          write(g);await open(owner,'battlePhase');
          if(mode==='role'){
            for(const selector of ['[data-juggle-open=prop-juggle]','[data-juggle-owner=ninja]','[data-juggle-pick="slot:ninja:1"]','[data-juggle-owner=third]','[data-juggle-pick="slot:third:0"]','[data-juggle-confirm]'])await press(selector);
          }else{
            await waitFor('!!document.querySelector("[data-actor-panel][data-mode='+mode+'] [data-blind-slot]")');
            assert.doesNotMatch(await evaluate('document.querySelector("[data-blind-slot]").outerHTML'),/Berry|private-|n-2|t-1/);
            await evaluate(`Array.from(document.querySelectorAll('[data-actor-juggle]')).forEach((el,i)=>{
              el.value=i?'slot:third:0':'slot:ninja:1';el.dispatchEvent(new Event('change',{bubbles:true}));
            })`);
            if(mode==='steal')await evaluate('document.querySelector("[data-actor-role]").value="juggler.street-performance"');
            await press('[data-actor-confirm]');
          }
          await until(()=>{assert.deepEqual(errors,[]);return read().state.interactionEvents.at(-1)?.actorPlayerId==='aroma';},mode+' Prop Juggle');
          await open(owner,'battlePhase');
          const after=read(),e=after.state.interactionEvents.at(-1);
          assert.deepEqual(e.payload.targetSlotIds,['slot:ninja:1','slot:third:0']);
          assert.equal(after.state.players[1].balance,mode==='steal'?10000:7000);
          if(mode==='role')assert.ok(await evaluate('state.classStateByPlayerId.aroma.actorRoles.current.spent'));
          else assert.equal(e.payload.actorCopy.mode,mode);
          await open(host,'battlePhase');await evaluate('els.activityLogTab.click()');
          await press('[data-server-undo="undo"][data-decision-id="'+after.undoFoundation.decisions.at(-1).id+'"]:not(:disabled)');
          await until(()=>read().state.interactionEvents.at(-1)?.actorPlayerId!=='aroma','reverse '+mode);
          assert.equal(read().state.players[1].balance,10000);
        }
        assert.deepEqual(errors,[]);return;
      }
      for(const multi of [false,true]){
        const g=hot.fixture(multi),who=multi?'c':'b';
        g.id=id;g.version=read().version+1;g.members=seedGame.members;
        g.state={...controlStateFixture(id),...g.state,testMarker:id,activePlayerId:who,activePage:'actionPhase'};
        g.state.players.forEach(p=>p.siteUserId=p.id==='b'?owner.body.user.id:p.id==='c'?other.body.user.id:'');
        write(g);await open(host);
        const defaults=await evaluate('createPersistableStateSnapshot(state)');
        g.state={...defaults,interactionEvents:g.state.interactionEvents,tokenConsumptions:g.state.tokenConsumptions};
        const prior=multi?hot.declare(g):g;
        write(prior);
        const account=multi?other:owner;
        await open(account);
        await evaluate('state.activePlayerId="'+who+'";renderLiveRefereePanel()');
        if(multi){
          await waitFor('!!document.querySelector("[data-actor-hot]")');
          await evaluate(`(()=>{const el=document.querySelector('[data-actor-hot]');
            el.value=Array.from(el.options).find(o=>o.text.includes('Eevee')&&o.text.includes('Sneasel')).value;
            el.dispatchEvent(new Event('change',{bubbles:true}));
            document.querySelector('[data-actor-role]').value='juggler.street-performance';})()`);
          await click('[data-actor-confirm]');
        }else{
          await waitFor('!!document.querySelector("[data-hot-open]")');
          await click('[data-hot-open]');await click('[data-hot-owner=c]');await click('[data-hot-pick=other-c]');await click('[data-hot-confirm]');
        }
        const response=()=>read().state.interactionEvents[0].responses.find(r=>r.classAbility==='hot-potato');
        await until(()=>{assert.deepEqual(errors,[]);return response()?.playerId===who;},'Hot Potato source '+who);
        await open(account);
        assert.equal(response().replacementId,multi?'Sneasel':'other-c');
        assert.equal(read().state.interactionEvents[0].actorPlayerId,'a');
        const correction='[data-server-undo="undo"][data-decision-id="'+read().undoFoundation.decisions.at(-1).id+'"]:not(:disabled)';
        await open(host);await evaluate('els.activityLogTab.click()');
        await waitFor('!!document.querySelector('+JSON.stringify(correction)+')');await click(correction);
        await until(()=>response()?.playerId!==who,'Hot Potato reversal');
        if(multi)assert.equal(response().playerId,'b');
      }
      const j=require('./actor-juggle-fixture'),game=structuredClone(seedGame);
      const declaration=j.declare(j.fixture(structuredClone(game)),'roster-juggle');
      assert.ok(declaration.ok,declaration.error);
      const root=declaration.game;
      const stolen=require('../class-actor-response').execute(root,other.body.user.id,
        {command:'actor-copy',eventId:root.state.interactionEvents[0].id,playerId:'aroma',mode:'steal',followUp:'juggler.street-performance',
          pokemonIds:['n-1','t-1'],requestId:'steal',expectedVersion:root.version},new Date().toISOString());
      assert.ok(stolen.ok,stolen.error);
      const result=j.resolve(stolen.game);
      assert.ok(result.ok,result.error);
      game.state.players[0].trainerClass=game.state.classStateByPlayerId.ninja.className='Juggler';
      game.state.players[1].trainerClass='Actor';
      game.state.classStateByPlayerId.aroma=result.game.state.classStateByPlayerId.aroma;
      game.state.interactionEvents=result.game.state.interactionEvents;
      game.refereeResolutionReceipts=result.game.refereeResolutionReceipts;
      game.version=read().version+1;write(game);
      await open(host,'battlePhase');
      const ready=read();ready.state=await evaluate('createPersistableStateSnapshot(state)');write(ready);
      await click('#finalizeGymResults');
      const ledger=()=>read().state.moneyLedger?.filter(r=>r.sourceType==='street-performance')||[];
      await until(()=>{assert.deepEqual(errors,[]);return ledger().length===4;},'Street Performance payout');
      await open(host,'battlePhase');
      assert.equal(ledger().filter(r=>r.playerId==='aroma').reduce((n,r)=>n+r.amount,0),1000);
      await waitFor('!!document.querySelector("[data-undo-gym-payment]")');
      await click('[data-undo-gym-payment]');await until(()=>!ledger().length,'Street Performance reversed');
      assert.deepEqual(read().state.players.map(p=>p.balance),ready.state.players.map(p=>p.balance));
      assert.deepEqual(errors,[]);return;
    }
    if(process.env.RIVAL_SAGA_ACTOR_ONLY==='1'){
      await call('Network.enable');
      const writes=[];
      socket.addEventListener('message',event=>{
        const m=JSON.parse(event.data);
        if(m.method!=='Network.requestWillBeSent')return;
        const r=m.params.request;
        if(r.method==='PUT'&&r.url.endsWith('/state'))writes.push(r.url);
      });
      const scrapFixture=read(),netFixture=read(),encoreFixture=read();
      const game=read(),s=game.state;
      s.players[0].trainerClass=s.classStateByPlayerId.ninja.className='Actor';
      s.currentPhase=s.phase='start';
      s.phaseState['Kanto:G3']={currentPhase:'start',flowState:'preGym'};
      s.battleRecords=[];s.battleTeams={};s.battleSchedules={};
      write(game);
      const open=async account=>{
        const [name,value]=account.cookie.split('=');
        await call('Network.setCookie',{name,value,url:server.baseUrl});
        const before=await evaluate('performance.timeOrigin');
        await call('Page.navigate',{url:server.baseUrl+'/?view=game&game='+id+'&page=battlePhase'});
        await waitFor('performance.timeOrigin!=='+before+'&&typeof state!=="undefined"&&state.testMarker==="class-d-browser"&&backendSync.version>0');
        await showReferee();
      };
      await open(host);
      const ready=read();ready.state=await evaluate('createPersistableStateSnapshot(state)');write(ready);
      await open(owner);
      await waitFor('!!document.querySelector("[data-actor-role]")');
      const roleCount='document.querySelector("[data-actor-role]").options.length';
      assert.equal(await evaluate(roleCount),138);
      assert.equal(await evaluate("document.querySelector('[data-actor-role] option[value=\"actor.costume-change\"]')===null"),true);
      assert.doesNotMatch(await evaluate('document.querySelector("[data-actor-role]").innerText'),/Integration pending/);
      const search=q=>evaluate("(()=>{const el=document.querySelector('[data-actor-search]');el.value="+JSON.stringify(q)+";el.dispatchEvent(new Event('input',{bubbles:true}))})()");
      await search('Costume Change');
      assert.equal(await evaluate(roleCount),0);
      assert.ok(await evaluate("document.querySelector('[data-actor-confirm]').disabled"));
      await search('');
      assert.equal(await evaluate(roleCount),138);
      const beforeCast=read().version;
      const rejected=await request('/api/games/'+id+'/player-teams',{command:'casting-call',playerId:'ninja',gymId:'Kanto:G3',
        requestId:'excluded-costume',expectedVersion:beforeCast,abilityId:'actor.costume-change'},owner.cookie);
      assert.equal(rejected.status,409);
      assert.match(rejected.body.error,/already has Costume Change/);
      assert.equal(read().version,beforeCast);
      const verifiedRoles=['parasol-lady.forecast-pairing','parasol-lady.forecast-transfer',
        'dragon-tamer.dragon-calling','dragon-tamer.badge-offering'];
      const labels=await evaluate('Array.from(document.querySelector("[data-actor-role]").options).filter(o=>'+JSON.stringify(verifiedRoles)+'.includes(o.value)).map(o=>o.text)');
      assert.equal(labels.length,verifiedRoles.length);
      for(const label of labels)assert.doesNotMatch(label,/Integration pending/);
      await evaluate('document.querySelector("[data-actor-role]").value="professor.research-mentor"');
      await click('[data-actor-confirm]');
      await until(()=>{assert.deepEqual(errors,[]);return read().state.classStateByPlayerId.ninja.actorRoles;},'Actor choice saved');
      const role='state.classStateByPlayerId.ninja.actorRoles?.current.id';
      await waitFor(role+'==="professor.research-mentor"');
      await open(owner);
      assert.equal(await evaluate('SagaClassResearchMentor.schedule(state,"ninja").interval'),6);
      const d=read().undoFoundation.decisions.at(-1);
      await open(host);await evaluate('els.activityLogTab.click()');
      const undo='[data-server-undo="undo"][data-decision-id="'+d.id+'"]:not(:disabled)';
      await waitFor('!!document.querySelector('+JSON.stringify(undo)+')');await click(undo);
      await until(()=>!read().state.classStateByPlayerId.ninja.actorRoles,'Casting Call reversed');
      await open(owner);assert.equal(await evaluate('SagaClassResearchMentor.schedule(state,"ninja").interval'),8);
      const staged=require('./venom-seal-fixture')(read());
      for(const [i,name] of ['Ninja','Actor'].entries()){
        const p=staged.state.players[i];
        p.trainerClass=staged.state.classStateByPlayerId[p.id].className=name;
      }
      const declared=require('../class-venom-seal').execute(staged,owner.body.user.id,
        {requestId:'venom',playerId:'ninja',type:'Poison',expectedVersion:staged.version});
      assert.ok(declared.ok,declared.error);write(declared.game);
      await open(other);
      await waitFor('!!document.querySelector("[data-actor-target]")');
      await evaluate('document.querySelector("[data-actor-target]").value="Water";document.querySelector("[data-actor-role]").value="ninja.hazard-pay"');
      await click('[data-actor-confirm]');
      await until(()=>{assert.deepEqual(errors,[]);return read().state.classStateByPlayerId.aroma.spotlight===1;},'Actor took over');
      await open(other);
      assert.equal(await evaluate('state.classStateByPlayerId.aroma.actorRoles.current.id'),'ninja.hazard-pay');
      const taken=read();
      assert.equal(taken.state.interactionEvents[0].payload.sealedType,'Water');
      writes.length=0;
      const correction='[data-server-undo="undo"][data-decision-id="'+taken.undoFoundation.decisions.at(-1).id+'"]:not(:disabled)';
      await open(host);await evaluate('els.activityLogTab.click()');
      await waitFor('!!document.querySelector('+JSON.stringify(correction)+')');await click(correction);
      await until(()=>{assert.deepEqual(errors,[]);return read().state.interactionEvents[0].actorPlayerId==='ninja';},'Takeover reversed');
      assert.equal(read().state.interactionEvents[0].payload.sealedType,'Poison');
      assert.deepEqual(writes,[],'Takeover correction keeps the pending root server-owned');
      const restored=read(),original=restored.state.interactionEvents[0];
      const passed=require('./referee-response-fixture').passAll(restored);
      const resolved=require('../referee-resolution-command').apply(passed,{activityId:original.id,promptId:'event:'+original.id,
        playerId:'ninja',requestId:'actor-source',expectedVersion:passed.version},new Date().toISOString());
      assert.ok(resolved.ok,resolved.error);write(resolved.game);
      await open(other);
      await waitFor('!!document.querySelector("[data-actor-panel][data-mode=quick]")');
      await evaluate('document.querySelector("[data-actor-target]").value="Fire"');
      await click('[data-actor-confirm]');
      await until(()=>{assert.deepEqual(errors,[]);return read().state.interactionEvents.length===2;},'Quick Change declared');
      const quick=read().state.interactionEvents.find(e=>e.actorPlayerId==='aroma');
      assert.equal(quick.payload.actorCopy.eventId,original.id);
      assert.equal(quick.payload.sealedType,'Fire');
      const scrap=require('./scrap-metal-fixture')(scrapFixture);
      scrap.version=read().version+1;
      scrap.state.players[1].trainerClass=scrap.state.classStateByPlayerId.aroma.className='Actor';
      const root=require('../class-scrap-metal').declare(scrap,owner.body.user.id,
        {requestId:'metal',playerId:'ninja',pokemonIds:['a-1'],expectedVersion:scrap.version});
      assert.ok(root.ok,root.error);write(root.game);
      await open(other);
      await waitFor('!!document.querySelector("[data-actor-panel][data-mode=steal]")');
      await evaluate('document.querySelector("[data-actor-target]").value="n-1";document.querySelector("[data-actor-role]").value="mechanic.steel-spark"');
      await click('[data-actor-confirm]');
      await until(()=>{assert.deepEqual(errors,[]);return read().state.interactionEvents[0].actorPlayerId==='aroma';},'Scrap Metal takeover');
      await open(other);
      assert.equal(await evaluate('state.classStateByPlayerId.aroma.actorRoles.current.id'),'mechanic.steel-spark');
      assert.equal(read().state.interactionEvents[0].payload.targetPokemonId,'n-1');
      const inverse='[data-server-undo="undo"][data-decision-id="'+read().undoFoundation.decisions.at(-1).id+'"]:not(:disabled)';
      await open(host);await evaluate('els.activityLogTab.click()');
      await waitFor('!!document.querySelector('+JSON.stringify(inverse)+')');await click(inverse);
      await until(()=>read().state.interactionEvents[0].actorPlayerId==='ninja','Scrap Metal takeover reversed');
      const before=read(),metal=before.state.interactionEvents[0],readyMetal=require('./referee-response-fixture').passAll(before);
      const settled=require('../referee-resolution-command').apply(readyMetal,{activityId:metal.id,promptId:'event:'+metal.id,
        playerId:'ninja',requestId:'scrap-source',expectedVersion:readyMetal.version},new Date().toISOString());
      assert.ok(settled.ok,settled.error);write(settled.game);
      await open(other);
      await waitFor('!!document.querySelector("[data-actor-panel][data-mode=quick]")');
      assert.equal(await evaluate('Array.from(document.querySelector("[data-actor-target]").options).some(o=>o.value==="a-1")'),false);
      await evaluate('document.querySelector("[data-actor-target]").value="n-1"');
      await click('[data-actor-confirm]');
      await until(()=>{assert.deepEqual(errors,[]);return read().state.interactionEvents.length===2;},'Scrap Metal copy declared');
      const replay=read().state.interactionEvents.find(e=>e.actorPlayerId==='aroma');
      assert.equal(replay.payload.actorCopy.eventId,metal.id);
      assert.equal(replay.payload.targetPokemonId,'n-1');
      const netGame=netFixture,ns=netGame.state;
      netGame.version=read().version+1;
      ns.phase=ns.currentPhase='action';
      ns.phaseState={'Kanto:G3':{currentPhase:'action',flowState:'action'}};
      ns.players[0].trainerClass=ns.classStateByPlayerId.ninja.className='Bug Catcher';
      ns.players[1].trainerClass=ns.classStateByPlayerId.aroma.className='Actor';
      ns.v2=require('./post-roll-route-fixture')().state.v2;
      Object.assign(ns.v2.actionPhaseBySeriesId.Kanto.actions[0],{gym:3,playerId:'ninja'});
      const encounter=ns.v2.routeEncounterBySeriesId.Kanto.routes[0].encounterResults[0];
      encounter.playerId='ninja';encounter.revisions[0].battleTier.id='poke';
      const random=t.mock.method(require('node:crypto'),'randomInt',n=>Math.min(1,n-1));
      const netResult=require('../bug-route-commands').execute(netGame,owner.body.user.id,
        {command:'bug-net',resultId:'result',requestId:'original-net',playerId:'ninja',expectedVersion:netGame.version},new Date().toISOString());
      random.mock.restore();
      assert.ok(netResult.ok,netResult.error);write(netResult.game);
      await open(other);
      await waitFor('document.querySelector("[data-actor-panel][data-mode=quick]")?.innerText.includes("Koga")');
      await click('[data-actor-confirm]');
      const routeResult=()=>read().state.v2.routeEncounterBySeriesId.Kanto.routes[0].encounterResults[0];
      await until(()=>{assert.deepEqual(errors,[]);return routeResult().bugNet.forced;},'Actor copied Bug Net');
      await open(other);
      assert.equal(routeResult().bugNet.playerId,'aroma');
      assert.equal(await evaluate('!!document.querySelector("[data-actor-panel][data-mode=quick]")'),false);
      const netUndo='[data-server-undo="undo"][data-decision-id="'+read().undoFoundation.decisions.at(-1).id+'"]:not(:disabled)';
      await open(host);await evaluate('els.activityLogTab.click()');
      await waitFor('!!document.querySelector('+JSON.stringify(netUndo)+')');await click(netUndo);
      await until(()=>routeResult().bugNet.playerId==='ninja','Bug Net copy undone');
      assert.equal(routeResult().currentRevision,2);
      for(const pending of [false,true]){
        const eg=structuredClone(encoreFixture),es=eg.state;
        eg.version=read().version+1;
        es.players[0].trainerClass=es.classStateByPlayerId.ninja.className='Guitarist';
        es.players[1].trainerClass=es.classStateByPlayerId.aroma.className='Actor';
        if(pending)es.players[2].trainerClass=es.classStateByPlayerId.third.className='Plasma Grunt';
        const trained=require('../class-encore-training').execute(eg,owner.body.user.id,{playerId:'ninja',requestId:'song',expectedVersion:eg.version,
          pokemonId:'n-1',usedMove:'Growl',rewardKind:'ability',reward:'Punk Rock'});
        assert.ok(trained.ok,trained.error);
        if(pending){
          const activityId=trained.game.state.interactionEvents[0].id;
          const response=require('../referee-pass-command').apply(trained.game,{playerId:'ninja',activityId,promptId:'event:'+activityId,
            requestId:'pass-encore',expectedVersion:trained.game.version});
          assert.ok(response.ok,response.error);write(response.game);
        }else write(trained.game);
        await open(other);
        await waitFor('!!document.querySelector("[data-actor-encore-recipient]")');
        if(pending)await evaluate('document.querySelector("[data-actor-role]").value="guitarist.screech"');
        for(const [field,value] of [['recipient','a-2'],['used','Growl'],['reward','Boomburst']])
          await evaluate('(()=>{const el=document.querySelector("[data-actor-encore-'+field+']");el.value="'+value+'";el.dispatchEvent(new Event("change",{bubbles:true}));})()');
        await click('[data-actor-confirm]');
        await until(()=>{assert.deepEqual(errors,[]);return read().encoreTrainingUses.some(r=>r.playerId==='aroma');},'Actor training');
        await open(other);
        const after=read();
        if(pending)assert.equal(after.state.interactionEvents[0].payload.targetPokemonId,'a-2');
        else assert.deepEqual(after.state.pokemonRecords.find(r=>r.id==='a-2').effectBuffs[0].moveNames,['Boomburst']);
        const correction='[data-server-undo="undo"][data-decision-id="'+after.undoFoundation.decisions.at(-1).id+'"]:not(:disabled)';
        await open(host);await evaluate('els.activityLogTab.click()');
        await waitFor('!!document.querySelector('+JSON.stringify(correction)+')');await click(correction);
        await until(()=>!read().encoreTrainingUses.some(r=>r.playerId==='aroma'),'Training correction');
        assert.deepEqual(read().encoreTrainingUses,trained.game.encoreTrainingUses);
      }
      for(const kind of ['old-friends','shared-technique']){
        const team=require('./actor-team-fixture'),g=team.fixture(kind,structuredClone(encoreFixture));
        g.version=read().version+1;
        write(g);await open(host);
        const defaults=await evaluate('createPersistableStateSnapshot(state)');
        g.state={...defaults,teambuilder:g.state.teambuilder};
        const original=require('../player-team-commands').execute(g,other.body.user.id,
          {...team.input(kind,'aroma'),requestId:'original-'+kind,expectedVersion:g.version},new Date().toISOString());
        assert.ok(original.ok,original.error);write(original.game);
        await open(host);
        assert.equal(await evaluate('!!document.querySelector("[data-actor-panel]")'),false);
        await open(owner);
        const old=kind==='old-friends',field=old?'oldFriendsSelections':'sharedTechniqueSelections';
        await waitFor('!!document.querySelector("[data-actor-panel][data-mode=quick]")');
        if(old){
          for(const [key,value] of [['legacy','ninja4'],['move','Thunder Shock'],['recipient','ninja0']])
            await evaluate('(()=>{const el=document.querySelector("[data-copy-'+key+']");el.value="'+value+'";el.dispatchEvent(new Event("change",{bubbles:true}));})()');
        }else{
          await click('[data-copy-ice][value="ninja1"]');
          await click('[data-copy-ice][value="ninja2"]');
        }
        await click('[data-actor-confirm]');
        const selection=()=>Object.values(read().state[field]).find(row=>row.playerId==='ninja');
        await until(()=>{assert.deepEqual(errors,[]);return selection();},'copied '+kind);
        assert.equal(selection().actorSource,'quick');
        await open(owner);
        await waitFor('Object.values(state.'+field+'||{}).some(r=>r.playerId==="ninja")');
        if(old)assert.deepEqual(selection().moveNames,['Thunder Shock']);
        else assert.deepEqual(await evaluate('SagaTeamRuleContext.sharedTechniqueIds(state,"ninja")'),['ninja1','ninja2']);
        await open(other);
        assert.equal(await evaluate('Object.values(state.'+field+'||{}).some(r=>r.playerId==="ninja")'),false);
        const inverse='[data-server-undo="undo"][data-decision-id="'+read().undoFoundation.decisions.at(-1).id+'"]:not(:disabled)';
        await open(host);await evaluate('els.activityLogTab.click()');
        await waitFor('!!document.querySelector('+JSON.stringify(inverse)+')');await click(inverse);
        await until(()=>!selection(),'corrected '+kind);
        assert.deepEqual(read().state[field],original.game.state[field]);
        const roleGame=structuredClone(g);
        roleGame.version=read().version+1;
        require('../class-actor-roles').replace(roleGame.state,'ninja',old?'veteran.old-friends':'snowboarder-skier.shared-technique',false,'casting:test');
        write(roleGame);
        await open(owner);
        const teamTab=async()=>{
          const start=await evaluate('performance.timeOrigin');
          await call('Page.navigate',{url:server.baseUrl+'/?view=game&game='+id+'&page=teambuilder'});
          await waitFor('performance.timeOrigin!=='+start+'&&typeof state!=="undefined"&&state.testMarker==="class-d-browser"&&backendSync.version>0');
          await evaluate('ensurePokemonBuildDataLoaded()');
          await waitFor('pokemonBuildDataReady()');
          await evaluate('renderTeambuilder(activePlayer())');
        };
        await teamTab();
        if(old){
          await click('[data-old-friend-donor="ninja4"]');
          await click('[data-old-friend-move="Thunder Shock"]');
          await click('[data-old-friend-target="ninja0"]');
        }else{
          await click('[data-technique-donor="ninja1"]');
          await click('[data-technique-donor="ninja2"]');
          await click('[data-technique-save]');
        }
        await until(()=>{assert.deepEqual(errors,[]);return read().state.classStateByPlayerId.ninja.actorRoles.current.spent;},'Role spent for '+kind);
        await teamTab();
        const source=await evaluate('legalMoveOptionsForPokemon(findPokemonRecord("ninja0"),activePlayer(),{pokemonRecord:findPokemonRecord("ninja0")}).find(m=>m.name==="'+(old?'Thunder Shock':'Amnesia')+'")?.sourceLabel');
        assert.match(source,old?/Old Friends/:/Shared Technique/);
        const revertRole='[data-server-undo="undo"][data-decision-id="'+read().undoFoundation.decisions.at(-1).id+'"]:not(:disabled)';
        await open(host);await evaluate('els.activityLogTab.click()');
        await waitFor('!!document.querySelector('+JSON.stringify(revertRole)+')');await click(revertRole);
        await until(()=>!read().state.classStateByPlayerId.ninja.actorRoles.current.spent,'restore '+kind+' Role');
      }
      for(const ability of ['catch-juggle','roster-juggle']){
        const juggle=require('./actor-juggle-fixture'),g=juggle.fixture(structuredClone(encoreFixture));
        g.version=read().version+1;
        write(g);await open(host);
        const defaults=await evaluate('createPersistableStateSnapshot(state)');
        g.state={...defaults,rosterAcquisitions:g.state.rosterAcquisitions};
        const original=juggle.declare(g,ability);
        assert.ok(original.ok,original.error);write(original.game);
        const rootId=original.game.state.interactionEvents.at(-1).id;
        for(const mode of ['steal','quick']){
          const stealing=mode==='steal';
          if(!stealing){
            const result=juggle.resolve(read());
            assert.ok(result.ok,result.error);write(result.game);
          }
          const prior=read(),cost=stealing||ability==='catch-juggle'?0:2000;
          await open(other);
          await waitFor('!!document.querySelector("[data-actor-panel][data-mode='+mode+'] [data-actor-juggle]")');
          const select=async(i,value)=>evaluate('(()=>{const el=document.querySelectorAll("[data-actor-juggle]")['+i+'];el.value="'+value+'";el.dispatchEvent(new Event("change",{bubbles:true}));})()');
          await select(0,'n-1');
          assert.equal(await evaluate('Array.from(document.querySelectorAll("[data-actor-juggle]")[1].options).find(o=>o.value==="n-2").disabled'),true);
          await select(1,stealing?'t-1':'a-1');
          if(stealing)await evaluate('document.querySelector("[data-actor-role]").value="juggler.keep-one-in-the-air"');
          await click('[data-actor-confirm]');
          await until(()=>{assert.deepEqual(errors,[]);return read().state.interactionEvents.at(-1)?.payload.actorCopy?.mode===mode;},mode+' '+ability);
          await open(other);
          const after=read(),e=after.state.interactionEvents.at(-1);
          assert.equal(e.actorPlayerId,'aroma');
          assert.equal(e.payload.actorCopy.eventId,rootId);
          assert.deepEqual(e.payload.targetPokemonIds,['n-1',stealing?'t-1':'a-1']);
          assert.equal(after.state.players[1].balance,prior.state.players[1].balance-cost);
          if(stealing)assert.equal(await evaluate('state.classStateByPlayerId.aroma.actorRoles.current.id'),'juggler.keep-one-in-the-air');
          const inverse='[data-server-undo="undo"][data-decision-id="'+after.undoFoundation.decisions.at(-1).id+'"]:not(:disabled)';
          await open(host);await evaluate('els.activityLogTab.click()');
          await waitFor('!!document.querySelector('+JSON.stringify(inverse)+')');await click(inverse);
          await until(()=>read().state.interactionEvents.at(-1).actorPlayerId==='ninja','reverse '+mode+' '+ability);
          assert.equal(read().state.players[1].balance,prior.state.players[1].balance);
          assert.deepEqual(read().state.interactionEvents.at(-1).payload.targetPokemonIds,['a-1','t-1']);
        }
        const actorGame=structuredClone(g);
        actorGame.version=read().version+1;
        require('../class-actor-roles').replace(actorGame.state,'aroma','juggler.'+ability,false,'casting:test');
        write(actorGame);await open(other);
        await evaluate("state.activePlayerId='aroma';renderLiveRefereePanel()");
        await click('[data-juggle-open="'+ability+'"]');
        await click('[data-juggle-owner="ninja"]');await click('[data-juggle-pick="n-1"]');
        await click('[data-juggle-owner="third"]');await click('[data-juggle-pick="t-1"]');
        await click('[data-juggle-confirm]');
        await until(()=>{assert.deepEqual(errors,[]);return read().state.classStateByPlayerId.aroma.actorRoles.current.spent;},'Actor Role '+ability);
        await open(other);
        assert.equal(await evaluate('state.classStateByPlayerId.aroma.actorRoles.current.spent'),true);
        const undoRole='[data-server-undo="undo"][data-decision-id="'+read().undoFoundation.decisions.at(-1).id+'"]:not(:disabled)';
        await open(host);await evaluate('els.activityLogTab.click()');
        await waitFor('!!document.querySelector('+JSON.stringify(undoRole)+')');await click(undoRole);
        await until(()=>!read().state.classStateByPlayerId.aroma.actorRoles.current.spent,'undo '+ability+' Role');
        assert.equal(read().state.players[1].balance,actorGame.state.players[1].balance);
      }
      assert.deepEqual(errors,[]);return;
    }
    if(process.env.RIVAL_SAGA_COSTUME_ONLY==='1'){
      await call('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:false});
      write(require('./class-d-payout-fixture').actorBattle(read()));
      const [name,value]=owner.cookie.split('=');
      await call('Network.setCookie',{name,value,url:server.baseUrl});
      await call('Page.navigate',{url:server.baseUrl+'/?view=game&game='+id+'&page=battlePhase'});
      const button='[data-costume-change="n-2"]';
      await waitFor('!!document.querySelector('+JSON.stringify(button)+')');
      const key='class:actor.costume-change';
      const navigate=async selector=>{
        await waitFor('!!document.querySelector('+JSON.stringify(selector)+')');
        await click(selector);
      };
      await navigate('[data-game-ribbon=sheet]');
      await navigate('#sheet-tab-abilities');
      for(const [launcher,selector] of [
        ['','#sheetAbilities [data-class-picker="'+key+'"]'],
        ['#phaseAgendaToggle','#agendaAbilities [data-review-ability="'+key+'"]'],
        ['#liveRefereeLauncher','#liveRefereePanel [data-review-ability="'+key+'"]']
      ]){
        if(launcher&&(launcher!=='#liveRefereeLauncher'||await evaluate('state.liveRefereeCollapsed')))await navigate(launcher);
        await navigate(selector);
        await waitFor("document.activeElement.matches('[data-costume-panel]')&&document.activeElement.offsetWidth>0");
        assert.ok(!read().playerTeamReceipts?.some(r=>r.costume));
      }
      assert.match(await evaluate("document.querySelector('[data-costume-change]').textContent"),/Give Illusion/);
      await click(button);
      const exported='document.querySelector("[data-costume-export]")?.value';
      await waitFor(exported+'?.includes("Ability: Illusion")');
      const origin=await evaluate('performance.timeOrigin');
      await call('Page.reload');
      await waitFor('performance.timeOrigin!=='+origin+'&&document.readyState==="complete"&&'+exported+'?.includes("Ability: Illusion")');
      assert.equal((await evaluate(exported)).match(/Ability: Illusion/g).length,1);
      const rival=await request('/api/games/'+id+'/state',undefined,other.cookie);
      assert.equal(rival.status,200);
      assert.equal(rival.body.state.battleTeams['Kanto:G3'].ninja?.costumeChanges,undefined);
      assert.equal(rival.body.playerTeamReceipts,undefined);
      await waitFor('!!document.querySelector("[data-costume-change][data-withdraw]")');
      await click('[data-costume-change][data-withdraw]');
      await until(()=>read().playerTeamReceipts?.some(r=>r.costume?.undo),'Withdrew Costume Change');
      assert.equal(require('../class-costume-change').fee(read(),'Kanto:G3','ninja'),0);
      if(process.env.RIVAL_SAGA_COSTUME_UNDO==='1'){
        const [name,value]=host.cookie.split('=');
        await call('Network.setCookie',{name,value,url:server.baseUrl});
        await call('Page.navigate',{url:'about:blank'});
        await waitFor("location.href==='about:blank'");
        await call('Page.navigate',{url:server.baseUrl+'/?view=game&game='+id+'&page=battlePhase'});
        await waitFor("typeof state!=='undefined'&&backendSync.hydrated&&state.testMarker==='class-d-browser'&&backendSync.version>="+read().version);
        await evaluate('els.activityLogTab.click()');
        for(const expected of [1000,0]){
          const g=read(),d=g.undoFoundation.decisions.findLast(d=>d.status==='available');
          const selector='[data-server-undo="undo"][data-decision-id="'+d.id+'"]:not(:disabled)';
          await waitFor('!!document.querySelector('+JSON.stringify(selector)+')');
          await click(selector);
          await until(()=>read().version>g.version,'Host corrected Costume Change');
          await waitFor('backendSync.version>'+g.version);
          assert.equal(require('../class-costume-change').fee(read(),'Kanto:G3','ninja'),expected);
        }
        assert.deepEqual(errors,[]);
        return;
      }
      await waitFor('!pendingTeamCommand&&!!document.querySelector('+JSON.stringify(button+':not([data-withdraw])')+')');
      await click(button);await waitFor(exported+'?.includes("Ability: Illusion")');
      const ready=read(),completed=require('./class-d-payout-fixture').fixture(id).state;
      for(const key of ['battleRecords','battleSchedules','phase','currentPhase','phaseState'])ready.state[key]=completed[key];
      write(ready);
      const [hostName,hostValue]=host.cookie.split('=');
      await call('Network.setCookie',{name:hostName,value:hostValue,url:server.baseUrl});
      await call('Page.reload');await delay(300);
      await waitFor('typeof state!=="undefined"&&state.currentPhase==="battle-results"');
      const prepared=read();prepared.state=await evaluate('createPersistableStateSnapshot(state)');write(prepared);
      await click('#finalizeGymResults');
      await until(()=>read().state.moneyLedger.some(e=>e.sourceType==='costume-change'&&e.amount===1000),'Costume Change payment');
      await waitFor('!!document.querySelector("[data-undo-gym-payment]")');
      await click('[data-undo-gym-payment]');
      await until(()=>read().gymPayments.payments[0].reversal,'Host reversed Costume Change payment');
      assert.equal(read().state.players[0].balance,10000);
      assert.deepEqual(errors,[]);return;
    }
    const spotlight=process.env.RIVAL_SAGA_SPOTLIGHT_ONLY==='1';
    if(spotlight||process.env.RIVAL_SAGA_WIN_RECHARGE_ONLY==='1'){
      const fixtures=require('./class-d-payout-fixture');
      write(spotlight?fixtures.spotlight(read()):fixtures.winRecharge(read()));
      const [name,value]=host.cookie.split('=');
      await call('Network.setCookie',{name,value,url:server.baseUrl});
      const open=async()=>{
        await call('Page.navigate',{url:server.baseUrl+'/?view=game&game='+id+'&page=battlePhase'});
        await waitFor('typeof state!=="undefined" && state.testMarker==="class-d-browser" && state.players[0].trainerClass==='+JSON.stringify(spotlight?'Actor':'Guitarist'));
      };
      const uses=spotlight?'state.classStateByPlayerId.ninja.spotlight':'SagaScreech.allowance(state,"ninja")';
      const initial=spotlight?1:{ordinary:0,improved:1};
      await open();assert.deepEqual(await evaluate(uses),initial);
      const prepared=read();prepared.state=await evaluate('createPersistableStateSnapshot(state)');write(prepared);
      await click('#finalizeGymResults');await until(()=>read().state.gymResults?.some(r=>spotlight?r.spotlightRecharge:r.winRecharge),'Applied Gym recharge');
      await open();await waitFor('!!finalizedGymResult()?.paymentId');
      assert.deepEqual(await evaluate(uses),spotlight?2:{ordinary:1,improved:1});
      assert.match(await evaluate('state.log.find(l=>l.paymentId===finalizedGymResult().paymentId&&l.type==="gym-results").item'),spotlight?/Spotlight/:/Win Recharge/);
      await waitFor('!!document.querySelector("[data-undo-gym-payment]")');
      await click('[data-undo-gym-payment]');await until(()=>read().gymPayments.payments[0].reversal,'Reversed winning payout');
      await open();await waitFor('!finalizedGymResult()');
      assert.deepEqual(await evaluate(uses),initial);
      assert.deepEqual(errors,[]);return;
    }
    if(process.env.RIVAL_SAGA_ENCORE_ONLY!=='1'&&process.env.RIVAL_SAGA_DIRTY_TRICK_ONLY!=='1'){
    if(process.env.RIVAL_SAGA_FUSION_ONLY!=='1'){
    const extraDrafts=['token-vault','protection-package','cash-out'];
    const masteryDraws=['experimentation','move-draft','ability-draft'];
    const discoveryDraws=['draft-pick','rare-sighting','swarm'];
    if(process.env.RIVAL_SAGA_CLASS_TM_ONLY!=='1')
    for(const route of (process.env.RIVAL_SAGA_LUCKY_SCREECH_ONLY==='1'?['gate','reward','token','token-draft','momentum']:process.env.RIVAL_SAGA_MOMENTUM_SCREECH_ONLY==='1'?['momentum']:process.env.RIVAL_SAGA_EXTRA_DRAFT_SCREECH_ONLY==='1'?extraDrafts:process.env.RIVAL_SAGA_MASTERY_SCREECH_ONLY==='1'?masteryDraws:process.env.RIVAL_SAGA_POKEMON_SCREECH_ONLY==='1'?['pokemon',...discoveryDraws]:process.env.RIVAL_SAGA_BATCH_SCREECH_ONLY==='1'?['candy','token-draft']:process.env.RIVAL_SAGA_FESTIVAL_SCREECH_ONLY==='1'?['festival']:process.env.RIVAL_SAGA_REWARD_SCREECH_ONLY==='1'?['gate','reward','token']:process.env.RIVAL_SAGA_GATE_SCREECH_ONLY==='1'?['gate']:process.env.RIVAL_SAGA_ROUTE_SCREECH_ONLY==='1'?[true]:[false,true,'momentum','gate','reward','token','festival','candy','token-draft','pokemon',...discoveryDraws,...masteryDraws,...extraDrafts]))for(const improved of [false,true]){
      const mastery=masteryDraws.includes(route),slotDraw=mastery||discoveryDraws.includes(route),batch=slotDraw||extraDrafts.includes(route)||['candy','token-draft','pokemon'].includes(route),reward=batch||['reward','token'].includes(route),festival=route==='festival',vr=reward||route==='gate'||festival;
      const gameId=(route==='momentum'?'screech-momentum-':festival?'screech-festival-':reward?'screech-'+route+'-':route==='gate'?'screech-gate-':route?'screech-route-':'screech-wheel-')+(improved?'two':'one'),base='/api/games/'+gameId;
      assert.equal((await request('/api/games',{id:gameId},host.cookie)).status,201);
      const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json');
      const saved=()=>store.read(file),accounts=[owner,other,host];
      const g={...saved(),...require('./plasma-grunt-fixture').openingFixture(gameId),members:read().members};
      if(festival){
        g.state.gym=2;
        g.state.phaseState={'Kanto:G2':g.state.phaseState['Kanto:G1']};
      }
      g.state.players.forEach((p,i)=>p.siteUserId=accounts[i].body.user.id);
      store.write(file,g);
      async function openWheel(account){
        const [name,value]=account.cookie.split('=');await call('Network.setCookie',{name,value,url:server.baseUrl});
        await call('Page.navigate',{url:server.baseUrl+'/?view=game&game='+gameId+'&page=battlePhase'});
        await delay(250);
        try{await waitFor("typeof state!=='undefined'&&state.testMarker==="+JSON.stringify(gameId));}
        catch(error){throw Error(error.message+'; '+await evaluate("JSON.stringify([document.readyState,location.pathname,typeof state,document.body.innerText.slice(0,550)])"));}
        await showReferee();
      }
      async function press(cmd,indices){
        if(route){
          const selector='[data-route-screech="route-'+cmd+'"]';
          const find='[...document.querySelectorAll('+JSON.stringify(selector)+')].find(b=>!'+JSON.stringify(indices||'')+'||JSON.parse(b.dataset.screechDetails).indices.join() === '+JSON.stringify(indices||'')+')';
          await waitFor('!!('+find+')');await evaluate('('+find+').click()');return;
        }
        const button='[data-rebrand-command="'+cmd+'"]'+(indices?'[data-screech-indices="'+indices+'"]':'');
        await waitFor('!!document.querySelector('+JSON.stringify(button)+')');await click(button);
      }
      // Initialize game controls as host before handing the saved wheel to a player.
      await openWheel(host);g.state=await evaluate('createPersistableStateSnapshot(state)');
      if(process.env.RIVAL_SAGA_SCREECH_DEBT)g.state.players[1].balance=-500;
      if(route==='momentum'){
        const seeded=require('./screech-fixture').momentumFixture(gameId,g,accounts.map(a=>a.body.user.id));
        const {identity}=require('../post-roll-momentum').read(seeded,{momentumSpinId:'momentum-wheel:wheel'});
        // Use the normal saved-draw path so both claims can be exercised without random input forms.
        seeded.postRollReplay={[JSON.stringify(['screech',identity,1,'aroma',0])]:[.2,.6,.8].map(require('../class-screech-momentum').describe)};
        if(process.env.RIVAL_SAGA_WHEEL_REROLL){
          seeded.state.players[0].inventory=[{id:'wheel-copy',name:'Reroll',type:'TOKEN',tokenDefinitionId:'reroll-token'}];
          seeded.postRollReplay[JSON.stringify([identity,1])]={draw:0.8};
        }
        store.write(file,seeded);
      }else store.write(file,require('./screech-fixture')[batch?'batchFixture':festival?'festivalFixture':reward?'rewardFixture':route==='gate'?'gateFixture':route?'routeFixture':'fixture'](gameId,g,accounts.map(a=>a.body.user.id),...(slotDraw?['pokemon',route]:extraDrafts.includes(route)?['token-draft',route,route!=='cash-out']:batch?[route]:reward?[route==='token']:[])));
      await openWheel(host);
      await evaluate('saveState({immediate:true,immediateBackend:true})');
      if(route==='momentum'&&process.env.RIVAL_SAGA_WHEEL_REROLL){
        await openWheel(owner);
        const visit=()=>call('Page.navigate',{url:server.baseUrl+'/?view=game&game='+gameId+'&page=victoryRoad'});
        await visit();
        await waitFor("!!document.querySelector('[data-momentum-reroll]')&&backendSync.version==="+saved().version);
        await click('[data-momentum-reroll]');
        const event=await until(()=>saved().state.interactionEvents.find(e=>e.payload?.tokenId==='reroll-token'),'Declared Momentum reroll');
        await passResponses(event);
        const spin=()=>saved().momentumWheel.spins[0];
        await until(()=>spin().rerollRevision===2,'Resolved Momentum reroll');
        await openWheel(owner);
        await visit();
        const claim='#momentumWheelPanel form .buy-button:not(:disabled)';
        await waitFor('!!document.querySelector('+JSON.stringify(claim)+')&&backendSync.version==='+saved().version);
        assert.equal(await evaluate("!!document.querySelector('[data-momentum-reroll]')"),false);
        await click(claim);
        await until(()=>spin().completedAt,'Collected rerolled Momentum reward');
        assert.equal(spin().outcome,'ditto');
        assert.deepEqual(errors,[]);
        return;
      }
      if(route==='cash-out'){
        // The host initialized the room, but only the earning Trainer can choose Cash Out.
        const [name,value]=owner.cookie.split('=');
        await call('Network.setCookie',{name,value,url:server.baseUrl});
        await call('Page.navigate',{url:server.baseUrl+'/?view=game&game='+gameId+'&page=victoryRoad'});
        const draft='[data-risk-mode="draft"]';
        await waitFor("typeof state!=='undefined'&&activePlayer()?.id==='ninja'&&document.querySelector('[data-vr-saved]:not(:disabled)')&&backendSync.version==="+saved().version);
        await click('[data-vr-saved]');
        await waitFor('!!document.querySelector('+JSON.stringify(draft)+') && backendSync.version === '+saved().version);
        await click(draft);await until(()=>saved().victoryRoad.rolls[0].riskMode==='draft','Owner committed to Cash Out Token draft');
      }
      if(process.env.RIVAL_SAGA_LUCKY_SCREECH_ONLY){
        const room=saved();
        for(const playerId of ['ninja','aroma'])room.state.perkSystem.assignments.push({id:'luck-'+playerId,playerId,perkId:'lucky-break',status:'active'});
        room.version++;store.write(file,room);
      }
      const beforeRoll=vr?saved().victoryRoad.rolls[0]:null;
      await openWheel(other);
      if(festival){
        const selector='[data-route-screech="route-screech"]';
        await waitFor('!!document.querySelector('+JSON.stringify(selector)+')');
        assert.deepEqual(await evaluate('[...document.querySelectorAll('+JSON.stringify(selector)+')].map(b=>JSON.parse(b.dataset.screechDetails).optionIndex)'),[1]);
      }
      await press(improved?'improved-screech':'screech');
      const root=await until(()=>saved().state.interactionEvents.find(e=>e.payload?.classAbility==='screech'),'Declared Screech');
      async function passResponses(root){
        const priority=require('../referee-priority');
        for(let i=0;i<5;i++){
          const snapshot=saved(),e=snapshot.state.interactionEvents.find(e=>e.id===root.id);
          if(e.status!=='open')break;
          const step=priority.currentInteractionPromptStep(e),turn=priority.ensureInteractionPromptPriority(e,step,snapshot.state);
          if(turn.complete){
            await until(()=>saved().state.interactionEvents.find(e=>e.id===root.id).status!=='open','Automatic Screech settlement');
            break;
          }
          await openWheel(accounts[snapshot.state.players.findIndex(p=>p.id===turn.currentPriorityPlayerId)]);
          await waitFor('!!document.querySelector("[data-live-referee-no-response]")');await click('[data-live-referee-no-response]');
          await until(()=>saved().version>snapshot.version,'Saved Screech pass');
        }
      }
      await passResponses(root);
      if(process.env.RIVAL_SAGA_SCREECH_DEBT)assert.equal(saved().state.players[1].balance,-500);
      await openWheel(other);await press('screech-select',improved?(festival?'2,0':'0,2'):'2');
      if(route==='momentum'){
        const spins=()=>saved().momentumWheel.spins;
        await until(()=>spins()[0].rerollRevision===2,'Replaced Momentum result');
        assert.deepEqual(spins().map(s=>s.outcome),improved?['cash','master-ball']:['ditto']);
        const d=saved().undoFoundation.decisions.at(-1);
        await openWheel(host);await evaluate('els.activityLogTab.click()');
        const undo='[data-server-undo="undo"][data-decision-id="'+d.id+'"]:not(:disabled)';
        await waitFor('!!document.querySelector('+JSON.stringify(undo)+')');await click(undo);
        await until(()=>!spins()[0].rerollRevision,'Restored Momentum result');
        assert.deepEqual(spins().map(s=>s.outcome),['cash']);
        await openWheel(owner);
        assert.equal(await evaluate('!!document.querySelector("[data-route-screech]")'),false);
        await openWheel(other);await press('screech-select',improved?'0,2':'2');
        await until(()=>spins()[0].rerollRevision===2,'Replayed Momentum result');
        await openWheel(owner);
        for(let i=0;i<(improved?2:1);i++){
          await call('Page.navigate',{url:server.baseUrl+'/?view=game&game='+gameId+'&page=victoryRoad'});
          const button='#momentumWheelPanel form .buy-button:not(:disabled)';
          await waitFor('!!document.querySelector('+JSON.stringify(button)+')&&backendSync.version==='+saved().version);
          if(improved)assert.match(await evaluate('document.querySelector("#momentumWheelPanel").innerText'),new RegExp('Reward '+(i+1)+' of 2'));
          if(process.env.RIVAL_SAGA_LUCKY_SCREECH_ONLY){
            const use='[data-momentum-lucky="use-lucky-break"]',keep='[data-momentum-lucky="keep-original"]';
            if(i===0){
              const before=spins()[0].outcome;
              await click(use);await until(()=>spins()[0].luckyBreak?.stage==='comparing','Saved Momentum comparison');
              await call('Page.navigate',{url:server.baseUrl+'/?view=game&game='+gameId+'&page=victoryRoad'});
              await waitFor('!!document.querySelector('+JSON.stringify(keep)+')&&backendSync.version==='+saved().version);
              assert.equal(await evaluate('!!document.querySelector('+JSON.stringify(button)+')'),false);
              await click(keep);await until(()=>spins()[0].luckyBreak?.stage==='spent','Saved the chosen Momentum result');
              assert.equal(spins()[0].outcome,before);
              await waitFor('!!document.querySelector('+JSON.stringify(button)+')&&backendSync.version==='+saved().version);
            }
            assert.equal(await evaluate('!!document.querySelector('+JSON.stringify(use)+')'),false);
          }
          await click(button);
          await until(()=>spins()[i].completedAt,'Collected Momentum reward '+(i+1));
        }
        assert.equal(require('../post-payout-boundary').shopReason(saved()),'');
        assert.deepEqual(errors,[]);
        continue;
      }
      if(improved&&!vr){
        await until(()=>route?saved().state.interactionEvents.some(e=>e.payload?.shortlist):saved().state.classAcquisitions[0].screechUses[0].shortlist,'Saved the two results');
        await openWheel(owner);await press('screech-owner','2');
      }
      if(route){
        const result=()=>vr?saved().victoryRoad.rolls[0]:saved().state.v2.routeEncounterBySeriesId.Kanto.routes[0].encounterResults[0];
        await until(()=>(result().pokemonRevision||result().tokenDraftRevision||result().candyRevision||result().sliceRevision||result().gateRevision||result().currentRevision)===(festival?beforeRoll.gateRevision+1:2),'Saved the replacement roll');
        const g=saved(),choice=g.postRollReplay[g.rosterReceipts.find(r=>r.screech).screech.key][2];
        if(reward){
          const rolls=g.victoryRoad.rolls,selected=roll=>batch?roll[slotDraw||route==='pokemon'?'pokemonBatch':route==='candy'?'candyBatch':'tokenDraft']:route==='token'?roll.tokenWheel.landing.id:roll.sliceId;
          if(improved){
            const source=g.rosterReceipts.find(r=>r.screech).screech;
            assert.deepEqual(selected(rolls[0]),source.original.result);
            const extra=g.postRollReplay[source.key][1].result;
            assert.deepEqual(selected(rolls[1]),slotDraw?{...extra,options:[extra.options[source.optionIndex]]}:extra);
          }else assert.deepEqual(selected(rolls[0]),choice.result);
        }
        else if(festival){
          const roll=result();
          assert.deepEqual(roll.roadToll,beforeRoll.roadToll);
          assert.equal(roll.personalGateIds[0],beforeRoll.personalGateIds[0]);
          if(improved){
            const source=g.rosterReceipts.find(r=>r.screech).screech;
            assert.equal(roll.personalGateIds[1],g.postRollReplay[source.key][1].result);
            assert.equal(g.victoryRoad.rolls[1].gateId,source.original.result);
            assert.ok(g.victoryRoad.rolls[1].gateAcceptedAt);
          }else assert.equal(roll.personalGateIds[1],choice.result);
        }
        else if(route==='gate'){
          const record=g.rosterReceipts.find(r=>r.screech).screech;
          if(improved)assert.deepEqual(g.victoryRoad.rolls.map(r=>r.gateId),[record.original.result,g.postRollReplay[record.key][1].result]);
          else assert.equal(result().gateId,choice.result);
        }
        else assert.equal(result().revisions[1].displayName,choice.name);
        if(process.env.RIVAL_SAGA_LUCKY_SCREECH_ONLY==='1'){
          const roll=g.victoryRoad.rolls.at(-1),card='[data-vr-roll="'+roll.id+'"] ';
          const unit=batch?'batch':'spin',spinStage=batch?'token-draft':reward?'slice':'gate';
          const spin=card+'[data-vr-command="use-'+unit+'-lucky"]';
          const keep=card+'[data-vr-command="choose-'+unit+'-lucky"][data-batch-index="0"]';
          async function showDraft(selector){
            await call('Page.navigate',{url:server.baseUrl+'/?view=game&game='+gameId+'&page=victoryRoad'});
            await waitFor("typeof state!=='undefined'&&activePlayer()?.id==='ninja'&&document.querySelector('[data-vr-saved]:not(:disabled)')&&backendSync.version==="+saved().version);
            await click('[data-vr-saved]');
            await waitFor('!!document.querySelector('+JSON.stringify(selector)+')');
          }
          await openWheel(owner);await showDraft(spin);await click(spin);
          await until(()=>saved().state.luckyBreakWheelUses?.length===1,'Recipient spent Lucky Break');
          await showDraft(keep);
          const runtime=require('../victory-road-runtime'),gate=runtime.gateById(roll.gateId);
          const names=batch?roll.tokenDraft.map(id=>require('../token-effect-contract').definitionFor(id).name):
            [!reward?gate.name:roll.tokenWheel?.landing?.name||gate.slices.find(s=>s.id===roll.sliceId).name];
          assert.deepEqual(await evaluate('[...document.querySelectorAll('+JSON.stringify(card+'.vr-batch-options > div:first-child li')+')].map(e=>e.textContent)'),names);
          assert.equal(saved().state.luckyBreakWheelUses[0].playerId,'ninja');
          const denied=await request(base+'/victory-road',{command:'choose-'+unit+'-lucky',playerId:'ninja',rollId:roll.id,spinStage,optionIndex:1,requestId:'foreign-choice',expectedVersion:saved().version},other.cookie);
          assert.equal(denied.status,403);
          await click(keep);
          await until(()=>saved().victoryRoad.rolls.at(-1)[batch?'luckyBatch':'luckySpin']?.kept===0,'Recipient kept Screech result');
          const {luckyBatch,luckySpin,...kept}=saved().victoryRoad.rolls.at(-1);
          assert.deepEqual(kept,roll);
          await waitFor('!!document.querySelector('+JSON.stringify(card+'[data-vr-command="accept-spin"]')+')');
          assert.equal(await evaluate('!!document.querySelector("[data-vr-command=use-spin-lucky],[data-vr-command=use-batch-lucky]")'),false);
          assert.deepEqual(errors,[]);
          continue;
        }
        const d=g.undoFoundation.decisions.at(-1);
        await openWheel(host);await evaluate('els.activityLogTab.click()');
        const undo='[data-server-undo="undo"][data-decision-id="'+d.id+'"]:not(:disabled)';
        await waitFor('!!document.querySelector('+JSON.stringify(undo)+')');await click(undo);
        await until(()=>(result().pokemonRevision||result().tokenDraftRevision||result().candyRevision||result().sliceRevision||result().gateRevision||result().currentRevision||1)===(festival?beforeRoll.gateRevision:1),'Restored the original roll');
        await openWheel(improved&&!vr?owner:other);
        await waitFor('!!document.querySelector("[data-route-screech]")');
        if(vr){
          const before=saved(),record=before.rosterReceipts.find(r=>r.screech).screech;
          const draws=before.postRollReplay[record.key],original=result().gateId;
          const corrections=before.undoFoundation.decisions.filter(row=>row.status==='available'&&[root.id,root.id+':choice'].includes(row.activityId)).reverse();
          for(const row of corrections){
            const res=await request(base+'/undo',{command:'undo',decisionId:row.id,requestId:'correct-'+row.id,expectedVersion:saved().version},host.cookie);
            assert.equal(res.status,200,JSON.stringify(res.body).slice(0,350));
          }
          assert.ok(!saved().state.interactionEvents.some(e=>e.id===root.id));
          assert.equal(result().gateId,original);
          await openWheel(other);await press(improved?'improved-screech':'screech');
          await until(()=>saved().state.interactionEvents.some(e=>e.payload?.classAbility==='screech'),'Replayed the Gate declaration');
          assert.deepEqual(Object.values(saved().postRollReplay),[draws]);
          if(extraDrafts.includes(route)){
            const replay=saved().state.interactionEvents.find(e=>e.payload?.classAbility==='screech');
            await passResponses(replay);await openWheel(other);await press('screech-select',improved?'0,2':'2');
            await until(()=>saved().victoryRoad.rolls[0].tokenDraftRevision===2,'Saved the selected Token offers');
            await openWheel(owner);
            await call('Page.navigate',{url:server.baseUrl+'/?view=game&game='+gameId+'&page=victoryRoad'});
            const rolls=saved().victoryRoad.rolls, count=route==='cash-out'?1:route==='token-vault'?4:3;
            if(route==='cash-out'){
              assert.ok(rolls.every(r=>r.riskMode==='draft'&&r.riskChosenAt===beforeRoll.riskChosenAt));
            }
            for(const r of rolls){
              const selector='[data-vr-roll="'+r.id+'"] [data-vr-command="accept-spin"][data-spin-stage="token-draft"]';
              await waitFor('!!document.querySelector('+JSON.stringify(selector)+') && backendSync.version === '+saved().version);await click(selector);
              await until(()=>saved().victoryRoad.rolls.find(v=>v.id===r.id).tokenDraftAcceptedAt,'Owner accepted Token offers');
            }
            for(const r of rolls){
              const card='[data-vr-roll="'+r.id+'"] ';
              for(const tokenId of r.tokenDraft.slice(0,count)){
                const input=card+'[data-vr-draft-choice][value="'+tokenId+'"]:not(:disabled)';
                await waitFor('!!document.querySelector('+JSON.stringify(input)+') && backendSync.version === '+saved().version);await click(input);
              }
              const claim=card+'[data-vr-draft-claim]:not(:disabled)';
              await waitFor('!!document.querySelector('+JSON.stringify(claim)+')');await click(claim);
              await until(()=>saved().victoryRoad.rolls.find(v=>v.id===r.id).rewardStatus==='completed','Collected the selected Tokens');
            }
          }
          if(slotDraw&&improved){
            const replay=saved().state.interactionEvents.find(e=>e.payload?.classAbility==='screech');
            await passResponses(replay);await openWheel(other);await press('screech-select','2,0');
            const bonus=await until(()=>saved().victoryRoad.rolls.find(r=>r.screechGuaranteed||r.screechCustomization),'Guaranteed Pokémon saved');
            await call('Network.enable');rewardTraffic.length=0;
            await openWheel(owner);
            await call('Page.navigate',{url:server.baseUrl+'/?view=game&game='+gameId+'&page=victoryRoad'});
            const masteryCard='[data-training-roll="'+bonus.id+'"] ';
            const claim=mastery?masteryCard+'[data-experiment-confirm]':'[data-vr-roll="'+bonus.id+'"] '+(route==='swarm'?'[data-route-command="claim"]':'[data-vr-command="claim"]');

            const normal=saved().victoryRoad.rolls[0],accept='[data-vr-roll="'+normal.id+'"] [data-vr-command="accept-spin"][data-spin-stage="pokemon"]';
            await waitFor('!!document.querySelector('+JSON.stringify(accept)+') && backendSync.version === '+saved().version);
            await click(accept);await until(()=>saved().victoryRoad.rolls[0].pokemonAcceptedAt,'Owner accepted the revised offer');
            await waitFor('!!document.querySelector('+JSON.stringify(claim)+') && backendSync.version === '+saved().version);
            await evaluate('document.querySelector('+JSON.stringify(claim)+').scrollIntoView({block:"center"})');
            if(mastery)await click(masteryCard+'[data-experiment-choice="0:0"]');
            await click(claim);
            try{await until(()=>saved().victoryRoad.rolls.find(r=>r.id===bonus.id).rewardStatus==='completed','Collected guaranteed Pokémon');}
            catch(error){
              const failure=rewardTraffic.find(r=>r.status>=400);
              throw Error(route+' '+error.message+' · '+JSON.stringify(failure?await call('Network.getResponseBody',{requestId:failure.id}):rewardTraffic)+' · '+JSON.stringify(errors));
            }
            if(mastery){
              const row=bonus.pokemonBatch.options[0],p=saved().state.pokemonRecords.find(p=>p.id===row.pokemonId);
              assert.ok(p.effectBuffs.some(b=>b.sourceEffectId===bonus.id&&(b.abilityName||b.moveNames[0])===row.choices[0].name));
            }else assert.equal(saved().state.pokemonRecords.at(-1).name,bonus.pokemonBatch.options[0].name);
          }
        }
        assert.deepEqual(errors,[]);continue;
      }
      await until(()=>saved().state.classAcquisitions[0].rolls.length===2,'Replaced Class wheel result');
      const session=saved().state.classAcquisitions[0];
      assert.equal(session.rolls[1].result,session.screechUses[0].options[2]);
      const decision=saved().rebrandUndo.at(-1);
      await openWheel(host);await evaluate('els.activityLogTab.click()');
      const undo='[data-server-undo="undo"][data-decision-id="'+decision.id+'"]:not(:disabled)';
      await waitFor('!!document.querySelector('+JSON.stringify(undo)+')');await click(undo);
      await until(()=>saved().state.classAcquisitions[0].rolls.length===1,'Restored the original Class wheel');
      assert.deepEqual(saved().state.classAcquisitions[0].screechUses[0].options,session.screechUses[0].options);
      assert.deepEqual(errors,[]);
    }
    if(process.env.RIVAL_SAGA_LUCKY_SCREECH_ONLY==='1'||process.env.RIVAL_SAGA_MOMENTUM_SCREECH_ONLY==='1'||process.env.RIVAL_SAGA_EXTRA_DRAFT_SCREECH_ONLY==='1'||process.env.RIVAL_SAGA_MASTERY_SCREECH_ONLY==='1'||process.env.RIVAL_SAGA_POKEMON_SCREECH_ONLY==='1'||process.env.RIVAL_SAGA_BATCH_SCREECH_ONLY==='1'||process.env.RIVAL_SAGA_FESTIVAL_SCREECH_ONLY==='1'||process.env.RIVAL_SAGA_REWARD_SCREECH_ONLY==='1'||process.env.RIVAL_SAGA_GATE_SCREECH_ONLY==='1'||process.env.RIVAL_SAGA_SCREECH_ONLY==='1'||process.env.RIVAL_SAGA_ROUTE_SCREECH_ONLY==='1')return;
    for(const [className,move,key] of [
      ['Mystic','Psyshock','class:mystic.psychic-tm'],
      ['Ninja','Toxic','class:ninja.toxic'],
      ['Ruin Maniac','Rock Slide','class:ruin-maniac.rock-collection'],
      ['Guitarist','Thunderbolt','class:guitarist.sound-tm'],
      ['Guitarist','Bug Buzz','class:guitarist.sound-tm']
    ]){
      const gameId='class-tm-'+move.toLowerCase().replace(/ /g,'-');
      assert.equal((await request('/api/games',{id:gameId},host.cookie)).status,201);
      const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json');
      const saved=()=>store.read(file);
      const g={...saved(),...require('./plasma-grunt-fixture').openingFixture(gameId),members:read().members};
      g.state.players[0].siteUserId=owner.body.user.id;
      g.state.players[1].siteUserId=other.body.user.id;
      g.state.players[0].inventory=[{id:'prior-tm',type:'TM',name:'Stealth Rock',catalogId:'tm-stealth-rock'}];
      g.state.players[1].inventory=[{id:'unused-shield',type:'TOKEN',name:'Immunity',tokenDefinitionId:'immunity'}];
      store.write(file,g);
      const automatic=className==='Ninja';
      const status="currentPrivateGameplayView().effectStatus.byPlayer.find(r=>r.playerId==='ninja')?.rows.find(r=>r.key==='"+key+"')?.status";
      const used="currentPrivateGameplayView().effectStatus.usage.find(r=>r.playerId==='ninja'&&r.key==='"+key+"')?.used";
      const submit=(account,body)=>request('/api/games/'+gameId+'/rebrand',body,account.cookie);
      async function openTm(account,show=true){
        const [name,value]=account.cookie.split('=');
        await call('Network.setCookie',{name,value,url:server.baseUrl});
        await call('Page.navigate',{url:server.baseUrl+'/?view=game&game='+gameId+'&page=battlePhase'});
        await delay(300);
        await waitFor("typeof state!=='undefined'&&state.testMarker==="+JSON.stringify(gameId)+"&&backendSync.hydrated&&currentPrivateGameplayView()?.effectStatus?.version===backendSync.version");
        if(show)await showReferee();
        else await evaluate("if(!state.liveRefereeCollapsed)document.querySelector('#liveRefereeLauncher').click()");
      }
      await openTm(owner);
      const normalized=await evaluate('createPersistableStateSnapshot(state)');
      Object.assign(normalized.classStateByPlayerId.ninja,{lifetimeGyms:9,obtainedAt:'2026-12-14T00:00:00Z',
        obtainedPhase:'start',obtainedSeries:normalized.series,obtainedGym:1});
      const fixture=require('../rebrand-acquisition').openPreGymClass({...saved(),state:normalized},'ninja','free',new Date().toISOString());
      Object.assign(fixture.session,{status:'review',rolls:[{id:'tm-wheel-result',result:className}]});
      store.write(file,fixture.game);
      await openTm(owner);
      const lock='[data-rebrand-command="lock"]',filter='[data-class-tm-filter]';
      await waitFor('!!document.querySelector('+JSON.stringify(lock)+')');
      const lockInput={command:'lock',sessionId:fixture.session.id,playerId:'ninja',requestId:'bad-lock',expectedVersion:saved().version};
      if(automatic){
        assert.equal((await submit(other,lockInput)).status,403);
        assert.equal((await submit(owner,{...lockInput,expectedVersion:0})).status,409);
      }
      await click(lock);
      async function chooseTm(){
        await waitFor('!!document.querySelector('+JSON.stringify(filter)+')');
        const pending=saved(),session=pending.state.classAcquisitions.at(-1);
        if(className==='Mystic')assert.equal(pending.state.classStateByPlayerId.ninja.shrineUses,2);
        const input={command:'choose-tm',sessionId:session.id,playerId:'ninja',requestId:'unauthorized',expectedVersion:pending.version,
          productId:session.requiredEffects.find(t=>t.status==='pending').options.find(o=>o.name===move).id};
        assert.equal((await submit(other,input)).status,403);
        assert.equal((await submit(owner,{...input,expectedVersion:0})).status,409);
        await openTm(other);
        assert.equal(await evaluate(status),undefined);
        assert.equal(await evaluate(used),false);
        assert.equal(await evaluate("els.phaseAgendaToggle.classList.contains('needs-attention')"),false);
        assert.equal(await evaluate('!!document.querySelector("[data-rebrand-command=choose-tm]")'),false);
        await call('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:false});
        await openTm(owner,false);
        assert.equal(await evaluate(status),'decision');
        await evaluate('els.phaseAgendaToggle.click()');
        assert.equal(await evaluate("document.querySelector('#agendaTask').textContent"),'Finish your Class setup');
        assert.equal(await evaluate("els.phaseAgendaToggle.classList.contains('needs-attention')"),true);
        assert.notEqual(await evaluate("playerAgendaTask({...getCurrentLivePrompt(),currentPriorityPlayerId:'aroma'}).title"),'Finish your Class setup');
        await click('#agendaOpen');
        await waitFor('!!document.querySelector("#liveRefereePanel [data-class-tm-filter]")?.offsetWidth');
        await openTm(owner,false);
        await click('[data-game-ribbon="sheet"]');
        await click('#sheet-tab-abilities');
        const control='[data-ability-key="'+key+'"] [data-ability-referee]';
        await waitFor('!!document.querySelector('+JSON.stringify(control)+')?.offsetWidth');
        assert.ok(await evaluate("Array.from(document.querySelectorAll('#sheetAbilities,.sheet-ability')).every(el=>el.scrollWidth<=el.clientWidth+1)"));
        await click(control);
        await waitFor('!!document.querySelector("#liveRefereePanel [data-class-tm-filter]")?.offsetWidth');
        assert.ok(await evaluate("(()=>{const r=document.querySelector('[data-class-tm-filter]').getBoundingClientRect();return r.width>0&&r.left>=-1&&r.right<=innerWidth+1&&r.top>=-1&&r.bottom<=innerHeight+1})()"));
        assert.equal(saved().version,pending.version);
        await evaluate("(()=>{const e=document.querySelector('[data-class-tm-filter]');e.value="+JSON.stringify(move)+";e.dispatchEvent(new Event('input',{bubbles:true}));})()");
        const button='[data-class-tm-card]:not([hidden]) [data-rebrand-command="choose-tm"]';
        assert.equal(await evaluate('document.querySelectorAll('+JSON.stringify(button)+').length'),1);
        await click(button);
        return input;
      }
      const input=automatic?lockInput:await chooseTm();
      const awarded=await until(()=>saved().state.players[0].inventory.find(i=>i.name===move),'Granted '+move);
      const done=saved();
      const retry=await submit(owner,{...input,requestId:done.rebrandReceipts.at(-1).requestId});
      assert.equal(retry.body.duplicate,true);
      assert.equal(saved().version,done.version);
      if(automatic){
        assert.deepEqual(saved().state.players[0].inventory.map(i=>i.name),['Stealth Rock','Toxic']);
        await openTm(other);
        assert.equal(await evaluate(status),undefined);
        assert.equal(await evaluate(used),true);
        await call('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:false});
        await openTm(owner,false);
        assert.notEqual(await evaluate("document.querySelector('#agendaTask').textContent"),'Finish your Class setup');
        await click('[data-game-ribbon="sheet"]');
        await click('#sheet-tab-abilities');
        assert.ok(await evaluate(`(()=>{const row=document.querySelector('[data-ability-key="class:ninja.toxic"]');
          return !!row?.offsetWidth&&row.scrollWidth<=row.clientWidth+1&&!row.querySelector('button')&&row.innerText.includes('Used this Gym')})()`));
      }
      await call('Emulation.clearDeviceMetricsOverride');
      await openTm(owner);
      assert.equal(await evaluate(status),'spent');
      assert.equal(await evaluate(used),true);
      assert.equal(await evaluate('!!document.querySelector("[data-rebrand-command=choose-tm]")'),false);
      assert.equal(awarded.sourceClassInstanceId,saved().state.players[0].trainerClassInstanceId);
      assert.equal(saved().state.classStateByPlayerId.ninja.guitaristSoundMove?.name,move==='Thunderbolt'?move:undefined);
      assert.ok(saved().state.players[1].inventory.some(i=>i.id==='unused-shield'));
      assert.ok(!saved().state.interactionEvents.some(e=>e.status==='open'));
      await openTm(host);
      await evaluate('els.activityLogTab.click()');
      assert.equal(await evaluate(status),undefined);
      assert.equal(await evaluate(used),true);
      const d=saved().rebrandUndo.at(-1),undo='[data-server-undo="undo"][data-decision-id="'+d.id+'"]:not(:disabled)';
      await waitFor('!!document.querySelector('+JSON.stringify(undo)+')');await click(undo);
      await until(()=>saved().state.classAcquisitions.at(-1).status===(automatic?'review':'awaiting-on-obtain'),'Reopened '+className+' choice');
      if(className==='Mystic')assert.equal(saved().state.classStateByPlayerId.ninja.shrineUses,2);
      assert.deepEqual(saved().state.players[0].inventory.map(i=>i.id),['prior-tm']);
      assert.ok(!saved().state.classStateByPlayerId.ninja.guitaristSoundMove);
      await openTm(owner);
      const reopened=automatic?lock:filter;
      await waitFor('!!document.querySelector('+JSON.stringify(reopened)+')');
      assert.equal(await evaluate(status),automatic?undefined:'decision');
      assert.equal(await evaluate(used),automatic?undefined:false);
      assert.deepEqual(errors,[]);
    }
    if(process.env.RIVAL_SAGA_CLASS_TM_ONLY==='1')return;
    for(const checkpoint of ['artifact-find','smashed']){
      const gameId=checkpoint+'-browser',base='/api/games/'+gameId;
      assert.equal((await request('/api/games',{id:gameId},host.cookie)).status,201);
      const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json');
      const game={...store.read(file),...require('./plasma-grunt-fixture').openingFixture(gameId),members:read().members};
      const s=game.state,p=s.players[0];
      p.siteUserId=host.body.user.id;p.trainerClass=s.classStateByPlayerId[p.id].className='Ruin Maniac';
      if(checkpoint==='smashed'){
        s.gym=2;s.phase=s.currentPhase='battle';
        s.phaseState={'Kanto:G2':{currentPhase:'battle',flowState:'teamBuild',battlePhase:{substep:'teamPreparation'}}};
        const m=s.pokemonRecords[0];m.name=m.currentSpecies=m.acquiredSpecies='Geodude';
        require('../team-rule-context').syncOwnershipLists(s);
        s.teambuilder={activeBuildByPlayerId:{ninja:'rock-party'},buildsByPlayerId:{ninja:[{id:'rock-party',playerId:p.id,series:s.series,gym:2,
          slots:[{pokemonRecordId:m.id,selectedBattleSpecies:m.name,ability:'Reckless',moves:['Head Smash']}]}]}};
      }
      store.write(file,game);
      const saved=()=>store.read(file);
      const [name,value]=host.cookie.split('=');await call('Network.setCookie',{name,value,url:server.baseUrl});
      if(checkpoint==='artifact-find'){
        await call('Page.navigate',{url:server.baseUrl+'/?view=game&game='+gameId+'&page=battlePhase'});
        await delay(250);await waitFor("typeof state!=='undefined'&&state.testMarker==="+JSON.stringify(gameId));
        await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation()');
        const result=await request(base+'/opening-flow',{command:'start',profile:'weighted',gymKey:'Kanto:G1',
          requestId:'artifact-opening',expectedVersion:saved().version},host.cookie);
        assert.equal(result.status,200,JSON.stringify(result.body));
      }
      await call('Page.navigate',{url:server.baseUrl+'/?view=game&game='+gameId+'&page=battlePhase'});
      await delay(250);await waitFor("typeof state!=='undefined'&&state.testMarker==="+JSON.stringify(gameId));
      if(checkpoint==='artifact-find'){
        await waitFor("state.openingFlow?.stage==='incoming'");await showReferee();
        const advance='[data-opening-flow="advance"]:not(:disabled)';
        await waitFor('!!document.querySelector('+JSON.stringify(advance)+')');await click(advance);
        const item=await until(()=>saved().state.players[0].inventory.find(i=>i.sourceType==='class-artifact-find'),'Gym Start Item');
        assert.ok(require('../modifier-development-commands').itemPool().some(i=>i.id===item.catalogId));
        await call('Page.reload');await delay(300);await waitFor("typeof state!=='undefined'&&state.players[0].inventory.some(i=>i.id==="+JSON.stringify(item.id)+")");
        await evaluate('els.activityLogTab.click()');
        const d=saved().undoFoundation.decisions.find(d=>d.item?.id===item.id);
        const undo='[data-server-undo="undo"][data-decision-id="'+d.id+'"]:not(:disabled)';
        await waitFor('!!document.querySelector('+JSON.stringify(undo)+')');await click(undo);
        await until(()=>!saved().state.players[0].inventory.some(i=>i.id===item.id),'Host reversal of Artifact Find');
      }else{
        await evaluate('ensurePokemonBuildDataLoaded({renderOnLoad:false})');
        assert.equal(await evaluate("submitAndLockTeambuilderTeam('ninja')"),true);
        await until(()=>saved().state.battleTeams['Kanto:G2']?.ninja?.locked,'Smashed Team Lock');
        await call('Page.reload');await delay(300);await waitFor("typeof state!=='undefined'&&state.battleTeams['Kanto:G2']?.ninja?.locked");
        assert.ok(saved().serverLockedTeams?.['Kanto:G2']?.includes('ninja'),'Server-authorized Smashed lock');
        const slot=saved().state.battleTeams['Kanto:G2'].ninja.lockedSlots[0];
        assert.equal(slot.setSnapshot.ability,'Reckless');assert.ok(slot.setSnapshot.moves.includes('Head Smash'));
      }
      assert.deepEqual(errors,[]);
    }
    if(process.env.RIVAL_SAGA_ARTIFACT_ONLY==='1')return;
    }
    for(const mode of ['wicked','negate']){
      const gameId='shard-fusion-'+mode;
      assert.equal((await request('/api/games',{id:gameId},host.cookie)).status,201);
      const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json');
      const fixture=require('./shard-fusion-fixture')(mode);
      if(mode==='wicked'){
        const inventory=fixture.state.players[1].inventory;
        Object.assign(fixture,require('./class-d-payout-fixture').fixture(gameId));
        const s=fixture.state,p=s.players[1];
        p.trainerClass=s.classStateByPlayerId[p.id].className='Ruin Maniac';p.inventory=inventory;
        s.currentPhase=s.phase='shop';s.phaseState['Kanto:G3']={currentPhase:'shop',flowState:'shopping'};
      }
      const g=Object.assign(store.read(file),fixture,{id:gameId});
      g.state={...controlStateFixture(gameId),...g.state,testMarker:gameId,scoringResetVersion:1,activePlayerId:g.state.players[1].id,activePage:'playerHub',testingTools:{demoMode:false}};
      const accounts=[host,owner,other];g.members=read().members;
      if(process.env.RIVAL_SAGA_FUSION_DEBT)g.state.players[1].balance=-500;
      g.state.players.forEach((p,i)=>{p.siteUserId=accounts[i].body.user.id;});store.write(file,g);
      const saved=()=>store.read(file);
      async function open(account){
        const [name,value]=account.cookie.split('=');await call('Network.setCookie',{name,value,url:server.baseUrl});
        await call('Page.navigate',{url:server.baseUrl+'/?view=game&game='+gameId+'&page=playerHub'});
        await delay(250);await waitFor('typeof state!=="undefined"&&state.testMarker==='+JSON.stringify(gameId)+'&&currentPrivateGameplayView()?.fusionNegate');
        await showReferee();
      }
      await open(owner);
      // Seed persisted roster and Token records in the same shape as a played room.
      const normalized=await evaluate('createPersistableStateSnapshot(state)');
      g.state.pokemonRecords=normalized.pokemonRecords;g.state.tokenConsumptions=normalized.tokenConsumptions;
      store.write(file,g);await open(owner);
      if(mode==='wicked'){
        await waitFor('!!document.querySelector("[data-fusion-target]")');
        await evaluate('(()=>{const el=document.querySelector("[data-fusion-target]");el.value="n-1";el.dispatchEvent(new Event("change",{bubbles:true}));})()');
      }
      const button='[data-fusion-'+mode+']:not(:disabled)';
      await waitFor('!!document.querySelector('+JSON.stringify(button)+')');await click(button);
      await until(()=>saved().state.players[1].inventory.length===0,'Four Shards spent for '+mode);
      const d=saved().undoFoundation.decisions.at(-1);
      await open(host);await evaluate('els.activityLogTab.click()');
      const undo='[data-server-undo="undo"][data-decision-id="'+d.id+'"]:not(:disabled)';
      await waitFor('!!document.querySelector('+JSON.stringify(undo)+')');await click(undo);
      await until(()=>saved().state.players[1].inventory.length===4,'Host correction of '+mode);
      assert.deepEqual(saved().state.players[1].inventory,g.state.players[1].inventory);
      await open(owner);
      if(mode==='wicked'){
        await waitFor('!!document.querySelector("[data-fusion-target]")');
        await evaluate('(()=>{const el=document.querySelector("[data-fusion-target]");el.value="n-1";el.dispatchEvent(new Event("change",{bubbles:true}));})()');
      }
      await waitFor('!!document.querySelector('+JSON.stringify(button)+')');await click(button);
      await until(()=>saved().state.players[1].inventory.length===0,'Replayed '+mode);
      if(process.env.RIVAL_SAGA_FUSION_DEBT)assert.equal(saved().state.players[1].balance,-500);
      const priority=require('../referee-priority');
      const eventId=saved().state.interactionEvents.find(r=>r.status==='open').id;
      for(let i=0;i<6;i++){
        const snapshot=saved(),event=snapshot.state.interactionEvents.find(e=>e.id===eventId);
        if(event.status!=='open')break;
        const step=priority.currentInteractionPromptStep(event),turn=priority.ensureInteractionPromptPriority(event,step,snapshot.state);
        if(turn.complete){
          await until(()=>saved().state.interactionEvents.find(e=>e.id===eventId).status!=='open','Automatic Referee settlement '+mode);
          break;
        }else{
          const account=accounts[snapshot.state.players.findIndex(p=>p.id===turn.currentPriorityPlayerId)];
          await open(account);
          await waitFor('!!document.querySelector("[data-live-referee-no-response]")');
          await click('[data-live-referee-no-response]');
        }
        await until(()=>saved().version>snapshot.version,'Saved response priority '+mode);
      }
      const settled=saved(),event=settled.state.interactionEvents.find(e=>e.id===eventId);
      assert.equal(event.status,'resolved');
      if(mode==='wicked')assert.equal(Object.keys(settled.wickedBlowRolls).length,1);
      else assert.equal(event.resolution,'negated');
      await open(host);await evaluate('els.activityLogTab.click()');
      const clientState=await evaluate('createPersistableStateSnapshot(state)');
      assert.equal(require('../referee-save-guard').snapshotConflict(settled,clientState),'','Reloaded Referee state can be saved');
      const inverse=settled.undoFoundation.decisions.at(-1),selector='[data-server-undo="undo"][data-decision-id="'+inverse.id+'"]:not(:disabled)';
      await waitFor('!!document.querySelector('+JSON.stringify(selector)+')');await click(selector);
      await until(()=>saved().undoFoundation.decisions.find(row=>row.id===inverse.id)?.status==='undone','Host settlement correction '+mode);
      assert.equal(saved().state.players[1].inventory.length,0);
      assert.deepEqual(errors,[]);
    }
    if(process.env.RIVAL_SAGA_FUSION_ONLY==='1')return;
    for(const scenario of ['action','shop','fusion']){
      const phase=scenario==='fusion'?'action':scenario;
      const gameId='ruin-shards-'+scenario,base='/api/games/'+gameId;
      assert.equal((await request('/api/games',{id:gameId},host.cookie)).status,201);
      const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json');
      const g=store.read(file),s=g.state={...controlStateFixture(gameId),...require('./premium-route-fixture')().state,activePlayerId:'a',activePage:phase==='action'?'actionPhase':'shop',testMarker:gameId,
        routeUiState:{selectedActionDestinationBySeriesId:{Kanto:'routes'}},testingTools:{demoMode:false}};
      g.members=read().members;s.players[0].siteUserId=owner.body.user.id;
      s.players[0].trainerClass=s.classStateByPlayerId.a.className='Ruin Maniac';
      s.currentPhase=phase;s.phaseState['Kanto:G3']={currentPhase:phase,flowState:phase==='shop'?'shopping':'action'};
      if(phase==='shop')s.players[0].inventory=Array.from({length:3},(_,i)=>({id:'blue'+i,type:'SHARD',name:'Blue Shard',color:'Blue',sourceType:'class-ruin-research'}));
      if(scenario==='fusion'){
        s.players[0].inventory=['Red','Green','Red','Green'].map((color,i)=>({id:'fusion'+i,type:'SHARD',color,name:color+' Shard'}));
        s.v2.routeEncounterBySeriesId.Kanto.routes[0].publicDiscoveryResidentIds=['caterpie'];
      }
      require('./payday-test-helper').attach(g);s.players[0].balance=0;
      store.write(file,g);
      const saved=()=>store.read(file);
      const open=async account=>{
        const [name,value]=account.cookie.split('=');
        await call('Network.setCookie',{name,value,url:server.baseUrl});
        await call('Page.navigate',{url:server.baseUrl+'/?view=game&game='+gameId+'&page='+s.activePage});
        await delay(250);await waitFor('typeof state!=="undefined"&&state.testMarker==='+JSON.stringify(gameId));
      };
      await open(owner);
      if(phase==='action'){
        await waitFor('!!document.querySelector("[data-v2-route-enter],[data-excavate-for]")');
        if(await evaluate('!!document.querySelector("[data-v2-route-enter]")'))await click('[data-v2-route-enter]');
        await waitFor('!!document.querySelector("[data-excavate-for]")');if(scenario!=='fusion')await click('[data-excavate-for="1"]');await click('[data-v2-route-confirm="1"]');
        if(scenario==='fusion'){
          await waitFor('!!v2RouteWorkspaceState(state.series).activeOpportunityId');
          if(!await evaluate('!!document.querySelector("[data-v2-route-effects-window]")'))await click('[data-v2-route-effects-toggle]');
          const toggle='[data-v2-route-effect-toggle="master-ball"]';
          await waitFor('!!document.querySelector('+JSON.stringify(toggle)+')');await click(toggle);
          await waitFor('!!document.querySelector("[data-v2-route-effect-apply=fusion-master-ball]")');
          await click('[data-v2-route-effect-apply=fusion-master-ball]');
          await until(()=>saved().state.v2.routeEffectOperationsBySeriesId?.Kanto.some(o=>o.shardFusionIds),'Saved Master Ball payment');
          await waitFor('!!document.querySelector("[data-v2-route-acquire]")');await click('[data-v2-route-acquire]');
          await until(()=>saved().state.pokemonRecords.length===1,'Saved Master Ball acquisition');
        }
      }else{
        await waitFor('currentPrivateGameplayView()?.ruinWorkshop?.length>0');
        await click('[data-game-ribbon="shop"]');
        await waitFor('!!document.querySelector("[data-ruin-workshop]")');
        await evaluate('(()=>{const f=document.querySelector("[data-ruin-workshop]");f.closest("details").open=true;f.elements.tm.selectedIndex=1;f.querySelector("button").click()})()');
      }
      const type=phase==='action'?'undoRouteStart':'undoRuinWorkshop';
      await until(()=>saved().undoFoundation?.decisions.some(d=>d.type===type),'Saved '+type);
      const after=saved(),d=after.undoFoundation.decisions.find(row=>row.type===type);
      assert.equal(after.state.players[0].balance,0);
      if(scenario==='fusion')assert.equal(after.state.players[0].inventory.length,0);
      else if(phase==='action')assert.deepEqual(after.state.players[0].inventory.map(i=>i.color),d.excavationColors);
      else assert.equal(after.state.players[0].inventory[0].id,d.item.id);
      await open(host);await evaluate('els.activityLogTab.click()');
      const selector='[data-server-undo="'+(phase==='action'?'undo-action':'undo')+'"][data-decision-id="'+d.id+'"]:not(:disabled)';
      await waitFor('!!document.querySelector('+JSON.stringify(selector)+')');
      await evaluate('window.confirm=()=>true');await click(selector);
      await until(()=>saved().undoFoundation.decisions.find(row=>row.id===d.id)?.status==='undone','Host undo '+phase);
      assert.deepEqual(saved().state.players[0].inventory,s.players[0].inventory);
      if(scenario==='fusion')assert.deepEqual(saved().state.pokemonRecords,[]);
      assert.deepEqual(errors,[]);
    }
    if(process.env.RIVAL_SAGA_SHARDS_ONLY==='1')return;
    {
      const gameId='ruin-research-browser',base='/api/games/'+gameId;
      assert.equal((await request('/api/games',{id:gameId},host.cookie)).status,201);
      const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json');
      const g={...store.read(file),...require('./ruin-research-fixture').researchGame(3,gameId),members:read().members};
      g.state.players[0].siteUserId=owner.body.user.id;
      g.state.players[1].siteUserId=other.body.user.id;
      store.write(file,g);
      const saved=()=>store.read(file);
      async function openResearch(account){
        const [name,value]=account.cookie.split('=');
        await call('Network.setCookie',{name,value,url:server.baseUrl});
        await call('Page.navigate',{url:server.baseUrl+'/?view=game&game='+gameId+'&page=battlePhase'});
        await delay(250);
        await waitFor("typeof state!=='undefined'&&state.testMarker==='ruin-research-browser'&&currentPrivateGameplayView()?.ruinResearch");
        await showReferee();
      }
      const select=async(selector,value)=>evaluate('(()=>{const el=document.querySelector('+JSON.stringify(selector)+');el.value='+JSON.stringify(value)+';el.dispatchEvent(new Event("change",{bubbles:true}));})()');
      await openResearch(owner);
      await waitFor('!!document.querySelector("[data-ruin-level]")');
      assert.equal(await evaluate('document.querySelector("[data-ruin-confirm]").disabled'),true);
      await select('[data-ruin-level]','n-1');
      await select('[data-ruin-learner]','n-2');
      const move=await evaluate('document.querySelector("[data-ruin-move]").options[1].value');
      const command={command:'ruin-research',requestId:'wrong-owner',playerId:'ninja',levelId:'n-1',moveId:'n-2',move,expectedVersion:saved().version};
      assert.equal((await request(base+'/player-teams',command,other.cookie)).status,403);
      assert.equal((await request(base+'/player-teams',{...command,expectedVersion:-1},owner.cookie)).status,409);
      await select('[data-ruin-move]',move);
      await click('[data-ruin-confirm]');
      await until(()=>saved().ruinResearchChoices?.length===1,'Saved Ancient Power recipients');
      const rival=await request(base+'/state',undefined,other.cookie);
      assert.deepEqual(rival.body.privateGameplay.ruinResearch,[]);
      assert.equal(rival.body.ruinResearchChoices,undefined);
      await openResearch(host);
      await click('#finalizeGymResults');
      await until(()=>saved().gymPayments?.payments?.length===1,'Research payout');
      await openResearch(host);
      await waitFor('!!document.querySelector("[data-undo-gym-payment]")');
      assert.equal(await evaluate("state.players[0].inventory.filter(i=>i.sourceType==='class-ruin-research').length"),3);
      assert.match(await evaluate('renderSheet(state.players[0]);els.sheetItems.textContent'),/Shard/);
      assert.equal(await evaluate("state.pokemonRecords.find(p=>p.id==='n-2').effectBuffs.find(b=>b.sourceName==='Ancient Power').moveNames[0]"),move);
      await click('[data-undo-gym-payment]');
      await until(()=>saved().gymPayments.payments[0].reversal,'Reversed research payment');
      assert.equal(saved().state.players[0].inventory.some(i=>i.sourceType==='class-ruin-research'),false);
      await evaluate('els.activityLogTab.click()');
      const button='[data-server-undo="undo"][data-decision-id="'+saved().ruinResearchChoices[0].id+'"]:not(:disabled)';
      await waitFor('!!document.querySelector('+JSON.stringify(button)+')');
      await click(button);
      await until(()=>!saved().ruinResearchChoices.length,'Reopened Ancient Power selection');
      await openResearch(owner);
      await waitFor('!!document.querySelector("[data-ruin-level]")');
      assert.deepEqual(errors,[]);
    }
    if(process.env.RIVAL_SAGA_RUIN_ONLY==='1')return;
    }
    if(process.env.RIVAL_SAGA_DIRTY_TRICK_ONLY!=='1'){
      const gameId='encore-training-browser';
      assert.equal((await request('/api/games',{id:gameId},host.cookie)).status,201);
      const store=require('../game-record-store').createStore(),file=path.join(server.dataDir,'games',gameId+'.json');
      const g={...store.read(file),...require('./class-d-payout-fixture').fixture(gameId),members:read().members};
      g.state.players[0].siteUserId=owner.body.user.id;
      g.state.players[1].siteUserId=other.body.user.id;
      g.state.players[2].siteUserId=host.body.user.id;
      g.state.players[0].trainerClass=g.state.classStateByPlayerId.ninja.className='Guitarist';
      g.state.classStateByPlayerId.ninja.guitaristSoundMove={name:'Thunderbolt',classInstanceId:g.state.players[0].trainerClassInstanceId,classOnlySoundClassification:true};
      g.state.battleRecords[0].player2Pokemon[0].deaths=1;
      store.write(file,g);
      const base='/api/games/'+gameId;
      const unauthorized=await request(base+'/player-teams',{command:'encore-training',requestId:'unowned',playerId:'ninja',expectedVersion:g.version,
        pokemonId:'n-1',usedMove:'Thunderbolt',rewardKind:'ability',reward:'Punk Rock'},other.cookie);
      assert.equal(unauthorized.status,403);
      const rival=await request(base+'/state',undefined,other.cookie);
      assert.deepEqual(rival.body.privateGameplay.encoreTraining,[]);
      async function openEncore(account){
        const [name,value]=account.cookie.split('=');
        await call('Network.setCookie',{name,value,url:server.baseUrl});
        await call('Page.navigate',{url:server.baseUrl+'/?view=game&game='+gameId+'&page=battlePhase'});
        await delay(250);
        await waitFor("typeof state!=='undefined'&&state.testMarker==='encore-training-browser'&&currentPrivateGameplayView()?.encoreTraining");
        await showReferee();
      }
      await openEncore(owner);
      await waitFor('!!document.querySelector("[data-encore-recipient]")');
      await click('[data-encore-recipient="n-1"]');
      await evaluate("for(const [sel,val] of [['[data-encore-used]','Thunderbolt'],['[data-encore-reward]','Boomburst']]){const el=document.querySelector(sel);el.value=val;el.dispatchEvent(new Event('change',{bubbles:true}));}");
      await click('[data-encore-confirm]');
      await until(()=>store.read(file).encoreTrainingUses?.length===1,'Encore Training saved');
      await waitFor('!!document.querySelector("[data-sound-add]")');
      await evaluate("document.querySelector('[data-sound-move]').value='Thunderbolt'");
      await click('[data-sound-add]');
      await click('[data-sound-submit]');
      await until(()=>store.read(file).soundKoReports?.[0]?.hits.length===1,'Sound KO report saved');
      const submitted=store.read(file).soundKoReports[0];
      assert.equal(submitted.hits[0].targetId,'a-1');
      const privateRival=await request(base+'/state',undefined,other.cookie);
      assert.ok(!JSON.stringify(privateRival.body).includes(submitted.hits[0].battleId+'","attackerId"'));
      assert.equal(privateRival.body.privateGameplay.soundKoReport,undefined);
      await openEncore(host);
      await waitFor("state.pokemonRecords.find(p=>p.id==='n-1').effectBuffs.some(b=>b.moveNames?.includes('Boomburst'))");
      await waitFor('!!document.querySelector("[data-sound-ko-return]")');
      await click('[data-sound-ko-return]');
      await until(()=>!store.read(file).soundKoReports.length,'Host returned Sound KO report');
      const decision=store.read(file).encoreTrainingUses[0].id;
      await evaluate('els.activityLogTab.click()');
      const button='[data-server-undo="undo"][data-decision-id="'+decision+'"]:not(:disabled)';
      await waitFor('!!document.querySelector('+JSON.stringify(button)+')');
      await click(button);
      await until(()=>!store.read(file).encoreTrainingUses.length,'Encore Training host undo');
      await openEncore(owner);
      await waitFor('!!document.querySelector("[data-encore-recipient]")');
      assert.deepEqual(errors,[]);
      const retryReport=await request(base+'/player-teams',{command:'sound-ko-report',choice:'report',playerId:'ninja',
        hits:submitted.hits,requestId:'corrected-report',expectedVersion:store.read(file).version},owner.cookie);
      assert.equal(retryReport.status,200,JSON.stringify(retryReport.body));
      await openEncore(host);
      await waitFor('!!document.querySelector("[data-sound-ko-confirm]")');
      await click('[data-sound-ko-confirm]');
      await until(()=>store.read(file).soundKoReports[0].activityId,'Host confirmed Sound KO');
      const confirmed=store.read(file),id=confirmed.soundKoReports[0].activityId;
      const priority=require('../referee-priority'),accounts={ninja:owner,aroma:other,third:host};
      for(let i=0;i<3;i++){
        const saved=store.read(file),event=saved.state.interactionEvents.find(e=>e.id===id);
        const step=priority.currentInteractionPromptStep(event),turn=priority.ensureInteractionPromptPriority(event,step,saved.state);
        if(turn.complete)break;
        const pass=await request(base+'/referee/pass',{activityId:id,promptId:step.id,playerId:turn.currentPriorityPlayerId,
          requestId:'sound-pass-'+i,expectedVersion:saved.version},accounts[turn.currentPriorityPlayerId].cookie);
        assert.equal(pass.status,200,JSON.stringify(pass.body));
      }
      const resolved=await request(base+'/referee/resolve',{activityId:id,promptId:'event:'+id,playerId:'ninja',
        requestId:'sound-resolve',expectedVersion:store.read(file).version},owner.cookie);
      assert.equal(resolved.status,200,JSON.stringify(resolved.body));
      const settled=store.read(file);
      assert.deepEqual(settled.state.battleTeams,confirmed.state.battleTeams);
      assert.deepEqual(settled.state.lingeringStatuses.filter(s=>s.sourceEffectId===id).map(s=>s.targetPokemonId),['a-1']);
      await openEncore(host);
      await evaluate('els.activityLogTab.click()');
      const inverse='[data-server-undo="undo"][data-decision-id="'+settled.undoFoundation.decisions.at(-1).id+'"]:not(:disabled)';
      await waitFor('!!document.querySelector('+JSON.stringify(inverse)+')');
      await click(inverse);
      await until(()=>!(store.read(file).state.lingeringStatuses||[]).some(s=>s.sourceEffectId===id),'Host reversed Sound KO Silence');
      assert.deepEqual(errors,[]);
    }
    if(process.env.RIVAL_SAGA_ENCORE_ONLY==='1')return;
    for(const scenario of process.env.RIVAL_SAGA_TRICK_SCENARIO?[process.env.RIVAL_SAGA_TRICK_SCENARIO]:['heads','tails','teleport','lab','lucky']){
      const lab=scenario==='lab',caller=lab?'b':'ninja',sourceIndex=lab?0:1,paidBalance=lab?27000:9000;
      const lucky=scenario==='lucky',face=scenario==='tails'||lucky?'tails':'heads';
      const accounts={ninja:owner,aroma:other,third:host,a:other,b:owner};
      const authority=require('../referee-priority'),store=require('../game-record-store').createStore();
      const dirtyId='dirty-trick-browser-'+scenario;
      assert.equal((await request('/api/games',{id:dirtyId},host.cookie)).status,201);
      const dirtyFile=path.join(server.dataDir,'games',dirtyId+'.json');
      const dirtyGame={...store.read(dirtyFile),...require('./class-d-payout-fixture').fixture(dirtyId)};
      dirtyGame.members=['third','ninja','aroma'].map(id=>({userId:accounts[id].body.user.id,role:id==='third'?'owner':'player'}));
      if(lab){
        const s=dirtyGame.state=require('./type-package-training-fixture')(true).state;
        s.players[0].trainerClass=s.classStateByPlayerId.a.className='Scientist';
        s.players[1].trainerClass=s.classStateByPlayerId.b.className='Plasma Grunt';
        s.players[1].balance=10000;
        s.testMarker=dirtyId;s.activePlayerId='a';
      }
      for(const p of dirtyGame.state.players)p.siteUserId=accounts[p.id].body.user.id;
      if(!lab)require('./double-major-test-fixture')(dirtyGame.state,'ninja','Plasma Grunt');
      const declared=lab?require('../class-scientist-lab').execute(dirtyGame,other.body.user.id,{
        playerId:'a',hostId:'p0',donorId:'p1',requestId:'lab',expectedVersion:dirtyGame.version}):require('../class-bitter-fragrance').execute(dirtyGame,other.body.user.id,{
        playerId:'aroma',targetPokemonId:'n-1',requestId:'source',expectedVersion:dirtyGame.version});
      assert.ok(declared.ok,declared.error);
      const ready=scenario==='teleport'?require('./dirty-trick-teleport-fixture')(declared.game,'ninja'):declared.game;
      if(scenario==='teleport'){
        Object.assign(ready.state.players[0],{trainerClass:'Plasma Grunt',trainerClassInstanceId:'return-plasma'});
        ready.state.classStateByPlayerId.ninja={className:'Plasma Grunt',instanceId:'return-plasma'};
      }
      if(lab)ready.state.interactionEvents.push({id:'prior',series:'Kanto',gym:3,sourceType:'token-use',actorPlayerId:'a',status:'resolved',
        resolution:'negated',payload:{tokenId:'restrict-token'},responses:[{id:'prior-flip',source:'class',classAbility:'dirty-trick',playerId:'b',
          targetActivationId:'event:prior',respondingToPromptId:'event:prior',resolutionStatus:'resolved',call:'heads'}]});
      ready.dirtyTrickDraws={[JSON.stringify(['Kanto',ready.state.gym,caller,lab?2:1])]:{call:'heads',face}};
      if(lucky){
        ready.state.players.find(p=>p.id===caller).perks=['Lucky Break'];
        Object.values(ready.dirtyTrickDraws)[0].reroll='heads';
      }
      store.write(dirtyFile,ready);
      const readDirty=()=>store.read(dirtyFile);
      async function openDirty(account){
        const [name,value]=account.cookie.split('=');
        await call('Network.setCookie',{name,value,url:server.baseUrl});
        await call('Page.navigate',{url:server.baseUrl+'/?view=game&game='+dirtyId+'&page=battlePhase'});
        await delay(250);
        await waitFor("typeof state!=='undefined'&&state.testMarker==='"+dirtyId+"'&&currentPrivateGameplayView()?.dirtyTrickOptions");
        await showReferee();
      }
      const sourceEvent=readDirty().state.interactionEvents[0];
      const body={activityId:sourceEvent.id,promptId:'event:'+sourceEvent.id,playerId:caller,requestId:'bad',classAbility:'dirty-trick',call:'heads',expectedVersion:readDirty().version};
      const endpoint='/api/games/'+dirtyId+'/referee/respond';
      assert.equal((await request(endpoint,body,other.cookie)).status,403);
      assert.equal((await request(endpoint,{...body,expectedVersion:body.expectedVersion-1},owner.cookie)).status,409);
      const rival=await request('/api/games/'+dirtyId+'/state',undefined,other.cookie);
      assert.deepEqual(rival.body.privateGameplay.dirtyTrickOptions,[]);
      assert.ok(!JSON.stringify(rival.body).includes('dirtyTrickDraws'));
      if(scenario==='teleport'){
        // The isolated fixture advances the calendar without the host's usual Gym setup save.
        // Populate the browser defaults for that Gym before the player joins.
        await openDirty(host);
        const defaults=await evaluate('createPersistableStateSnapshot(state)');
        const seeded=readDirty();
        seeded.state={...defaults,interactionEvents:seeded.state.interactionEvents,
          delayedEffects:seeded.state.delayedEffects,tokenConsumptions:seeded.state.tokenConsumptions};
        store.write(dirtyFile,seeded);
      }
      await openDirty(owner);
      await waitFor('!!document.querySelector("[data-dirty-trick]")');
      assert.ok((await evaluate('document.querySelector("[data-dirty-trick]").textContent')).includes(lab?'1 left':'2 left'));
      await click('[data-dirty-trick="heads"]');
      await until(()=>readDirty().state.interactionEvents[0].responses.some(r=>r.call==='heads'),'Dirty Trick declaration');
      const dirtyEvent=readDirty().state.interactionEvents[0],dirtyResponse=dirtyEvent.responses.find(r=>r.call==='heads');
      for(let n=0;n<4;n++){
        const g=readDirty(),e=g.state.interactionEvents[0],step=authority.currentInteractionPromptStep(e);
        if(step.id!==dirtyResponse.promptStepId)break;
        const order=authority.ensureInteractionPromptPriority(e,step,g.state);
        if(order.complete)break;
        const reply=await request('/api/games/'+dirtyId+'/referee/pass',{activityId:e.id,promptId:step.id,
          playerId:order.currentPriorityPlayerId,requestId:'pass-'+n,expectedVersion:g.version},accounts[order.currentPriorityPlayerId].cookie);
        assert.equal(reply.status,200,JSON.stringify(reply.body));
      }
      await openDirty(owner);
      if(lucky){
        await waitFor('!!document.querySelector("[data-trick-lucky=compare]")');
        await click('[data-trick-lucky=compare]');
        await waitFor('!!document.querySelector("[data-trick-lucky=reroll]")');
        assert.equal(readDirty().state.luckyBreakWheelUses.length,1);
        assert.equal(readDirty().state.interactionEvents[0].status,'open');
        await openDirty(other);
        assert.equal(await evaluate('document.querySelectorAll("[data-trick-lucky]").length'),0);
        await openDirty(owner);
        assert.match(await evaluate('document.querySelector("[data-trick-lucky=reroll]").textContent'),/Heads/);
        await click('[data-trick-lucky=reroll]');
      }
      // The final pass schedules resolution. A manual resolve can race the same prompt.
      await until(()=>readDirty().undoFoundation.decisions.some(d=>d.id.startsWith('dirty-trick-result:')),'Dirty Trick coin resolution');
      const dirtyResult=readDirty(),dirtyUndo=dirtyResult.undoFoundation.decisions.find(d=>d.id.startsWith('dirty-trick-result:'));
      const correct=lucky||Object.values(dirtyResult.dirtyTrickDraws)[0].face==='heads';
      assert.equal(dirtyResult.state.players[sourceIndex].balance,paidBalance);
      if(lab){
        assert.equal(dirtyResult.state.pokemonRecords.find(p=>p.id==='p1').rosterType,'Active');
        assert.ok(!dirtyResult.state.pokemonRecords.find(p=>p.id==='p0').fusionHistory);
        assert.equal(require('../class-scientist').labOptions(dirtyResult,'a').used,true);
      }
      assert.equal(dirtyResult.state.interactionEvents[0].resolution==='negated',correct);
      if(scenario==='teleport'){
        assert.equal(dirtyResult.state.delayedEffects[0].result,'negated');
        assert.equal(dirtyResult.state.tokenConsumptions.find(row=>row.tokenDefinitionId==='teleport').status,'consumed');
      }
      await openDirty(host);
      await evaluate('els.activityLogTab.click()');
      const dirtyButton='[data-server-undo="undo"][data-decision-id="'+dirtyUndo.id+'"]:not(:disabled)';
      const dependent=readDirty().undoFoundation.decisions.find(d=>d.activityId===dirtyEvent.id&&d.id.startsWith('referee-resolution-log:')&&d.status==='available');
      if(dependent){
        const button='[data-server-undo="undo"][data-decision-id="'+dependent.id+'"]:not(:disabled)';
        await waitFor('!!document.querySelector('+JSON.stringify(button)+')');
        await click(button);
        await until(()=>readDirty().undoFoundation.decisions.find(d=>d.id===dependent.id)?.status==='undone','dependent source undo');
      }
      await waitFor('!!document.querySelector('+JSON.stringify(dirtyButton)+')');
      await click(dirtyButton);
      await until(()=>readDirty().state.interactionEvents[0].promptResolutions[dirtyResponse.promptStepId].status==='open','Dirty Trick host undo');
      assert.equal(readDirty().state.players[sourceIndex].balance,paidBalance);
      if(scenario==='teleport')assert.equal(readDirty().state.delayedEffects[0].status,'awaitingReturnResolution');
      assert.deepEqual(errors,[]);
    }
    if(process.env.RIVAL_SAGA_DIRTY_TRICK_ONLY==='1')return;
    const seeded = read();
    const tax=require('../perk-tax-collector');
    seeded.state.players.find(p=>p.id==='third').perks=['Tax Collector'];tax.open(seeded.state);
    tax.current(seeded.state).marks.push({id:'mark',playerId:'third',targetId:'ninja',status:'active'});
    seeded.state.battleTeams['Kanto:G3'].third.lockedSlots[0].setSnapshot.item = '';
    seeded.state.players.find(row => row.id === 'third').siteUserId = host.body.user.id;
    write(seeded);
    async function open(account) {
      const [name, value] = account.cookie.split('=');
      await call('Network.setCookie', { name, value, url: server.baseUrl });
      await call('Page.navigate', { url: `${server.baseUrl}/?view=game&game=${id}&page=battlePhase` });
      await delay(300);
      await waitFor("typeof state!=='undefined'&&state.testMarker==='class-d-browser'&&currentPrivateGameplayView()?.ninjaHazardPay");
      await showReferee();
    }

    await open(owner);
    await waitFor('!!document.querySelector("[data-hazard-pay-status]")');
    const status = (id, value) => evaluate(`(() => {
      const select=document.querySelector('[data-hazard-pay-status="${id}"]');
      select.value='${value}';
      select.dispatchEvent(new Event('change',{bubbles:true}));
    })()`);
    await status('a-1', 'badly-poisoned');
    await status('a-2', 'paralyzed');
    await click('[data-hazard-pay-trainer="third"]');
    await status('t-1', 'asleep');
    await click('[data-hazard-pay-submit="report"]');
    await until(() => read().ninjaHazardPayReports?.[0]?.status === 'pending', 'saved report');
    assert.equal(read().ninjaHazardPayReports[0].targets.length, 3);
    assert.equal(read().state.players[0].balance, 10000);

    await open(host);
    await waitFor('!!document.querySelector("[data-hazard-pay-submit=confirm]")');
    assert.equal(await evaluate('document.querySelectorAll("[data-hazard-pay-status]").length'), 0);
    await call('Emulation.setDeviceMetricsOverride', { width: 430, height: 900, deviceScaleFactor: 1, mobile: false });
    await showReferee();
    assert.equal(await evaluate(`(() => {
      const r=document.querySelector('[data-hazard-pay-submit=confirm]').getBoundingClientRect();
      return r.width>0 && r.left>=0 && r.right<=innerWidth && r.bottom<=innerHeight;
    })()`), true);
    await call('Emulation.clearDeviceMetricsOverride');
    await click('[data-hazard-pay-submit="confirm"]');
    await until(() => read().ninjaHazardPayReports?.[0]?.status === 'confirmed', 'host confirmation');
    await waitFor('!currentPrivateGameplayView()?.ninjaHazardPay?.reports.length');

    await open(other);
    await waitFor('!!document.querySelector("[data-aroma-berry]")');
    await click('[data-aroma-berry="a-1"]');
    await evaluate(`(() => {
      const select=document.querySelector('[data-aroma-garden="0"]');
      select.value='a-2';
      select.dispatchEvent(new Event('change',{bubbles:true}));
    })()`);
    await click('[data-aroma-confirm]');
    await until(() => read().aromaRewardUses?.length === 1, 'saved Aroma Lady rewards');
    await waitFor('currentPrivateGameplayView()?.aromaRewardOptions?.length === 0');
    const reward = read().undoFoundation.decisions.find(row => row.type === 'undoAromaRewards');
    assert.equal(reward.item.name, 'Sitrus Berry');
    assert.equal(read().state.pokemonRecords.find(row => row.id === 'a-2').effectBuffs[0].amount, 2);

    await open(owner);
    await waitFor('!!document.querySelector("[data-cultivation-pokemon]")');
    await click('[data-cultivation-pokemon="n-1"]');
    await evaluate(`(() => {
      const select=document.querySelector('[data-cultivation-move]');
      select.value='Giga Drain';
      select.dispatchEvent(new Event('change',{bubbles:true}));
    })()`);
    await click('[data-cultivation-confirm]');
    await until(() => read().toxicCultivationChoices?.length === 1, 'saved Toxic Cultivation choice');
    await waitFor('currentPrivateGameplayView()?.toxicCultivationOptions.length === 0');

    await open(host);
    await click('#finalizeGymResults');
    await waitFor('!!finalizedGymResult()?.paymentId');
    const paid = read();
    assert.equal(paid.state.gymResults[0].undone, false);
    await call('Page.reload');
    await delay(300);
    try {
      await waitFor("typeof state!=='undefined'&&state.testMarker==='class-d-browser'&&!!finalizedGymResult()?.paymentId");
    } catch (error) {
      const page = await evaluate("({url: location.search, marker: state?.testMarker, gym: state?.gym, results: state?.gymResults?.length, game: currentBackendGameId(), version: backendSync.version})");
      throw Error(error.message + ' ' + JSON.stringify({ page, errors, saved: read().state.gymResults.length }));
    }
    await waitFor("!!els.gymResultsPreview.querySelector('[data-undo-gym-payment]')");
    const payoutText = await evaluate("els.gymResultsPreview.textContent.replace(/\\s+/g, ' ')");
    assert.match(payoutText, /Berry Market \+600/);
    assert.match(payoutText, /Hazard Pay \+600/);
    assert.equal(await evaluate("state.players.find(row=>row.id==='aroma').inventory.some(row=>row.name==='Sitrus Berry')"), true);
    assert.equal(await evaluate("state.pokemonRecords.find(row=>row.id==='a-2').effectBuffs.some(row=>row.sourceName==='Shared Garden'&&row.amount===2)"), true);
    assert.equal(await evaluate("state.pokemonRecords.find(row=>row.id==='n-1').effectBuffs.some(row=>row.moveNames?.includes('Giga Drain'))"), true);
    assert.deepEqual(await evaluate("state.pokemonRecords.find(p=>p.id==='n-1').effectBuffs.filter(b=>b.sourceName==='Toxic Cultivation').map(b=>b.type)"),['levelBonus','moveGrant']);
    assert.deepEqual(await evaluate("state.moneyLedger.filter(r=>r.sourceType==='tax-collector'&&r.playerId==='ninja').map(r=>r.amount)"),[-750]);
    assert.equal(await evaluate("state.players.find(row=>row.id==='ninja').inventory.some(row=>row.sourceType==='class-toxic-cultivation')"), true);
    await click('[data-undo-gym-payment]');
    await waitFor('!finalizedGymResult()?.paymentId');
    assert.ok(read().state.players.every(p => p.balance === 10000));
    assert.deepEqual(tax.current(read().state).charges,[]);
    assert.equal(read().state.players[0].inventory.some(row=>row.sourceType==='class-toxic-cultivation'),false);
    assert.equal((read().state.pokemonRecords.find(row=>row.id==='n-1').effectBuffs||[]).length,0);

    const decision = read().undoFoundation.decisions.find(row => row.type === 'undoNinjaHazardPay' && row.after?.status === 'confirmed');
    await evaluate('els.activityLogTab.click()');
    const rewardUndo = `[data-server-undo="undo"][data-decision-id="${reward.id}"]:not(:disabled)`;
    await waitFor(`!!document.querySelector(${JSON.stringify(rewardUndo)})`);
    await click(rewardUndo);
    await until(() => read().aromaRewardUses?.length === 0, 'Aroma Lady correction');
    assert.equal(read().state.players.find(row => row.id === 'aroma').inventory.some(row => row.id === reward.item.id), false);
    assert.equal((read().state.pokemonRecords.find(row => row.id === 'a-2').effectBuffs || []).length, 0);
    const undoButton = `[data-server-undo="undo"][data-decision-id="${decision.id}"]:not(:disabled)`;
    await waitFor(`!!document.querySelector(${JSON.stringify(undoButton)})`);
    await click(undoButton);
    await until(() => read().ninjaHazardPayReports?.[0]?.status === 'pending', 'report correction');

    await open(other);
    await waitFor('!!document.querySelector("[data-fragrance-open]")');
    await click('[data-fragrance-open]');
    await waitFor('!!document.querySelector("[data-fragrance-pokemon]")');
    await click('[data-fragrance-trainer="ninja"]');
    await click('[data-fragrance-pokemon="n-1"]');
    await click('[data-fragrance-confirm]');
    await until(() => read().state.interactionEvents.some(row => row.payload?.classAbility === 'bitter-fragrance'), 'Bitter Fragrance declaration');
    const fragrance = read().state.interactionEvents.find(row => row.payload?.classAbility === 'bitter-fragrance');
    assert.equal(read().state.players[1].balance, 9000);
    const authority = require('../referee-priority');
    const accounts = { ninja: owner, aroma: other, third: host };
    let selection = read();
    for (let turns = 0; turns < 4; turns++) {
      const current = selection.state.interactionEvents.find(row => row.id === fragrance.id);
      const prompt = authority.currentInteractionPromptStep(current);
      const order = authority.ensureInteractionPromptPriority(current, prompt, selection.state);
      if (order.complete) break;
      await open(accounts[order.currentPriorityPlayerId]);
      await waitFor('!!document.querySelector("[data-live-referee-no-response]")');
      await click('[data-live-referee-no-response]');
      await until(() => read().version > selection.version &&
        read().state.interactionEvents.find(row => row.id === fragrance.id).responses.some(row => row.playerId === order.currentPriorityPlayerId),
      'saved Referee pass');
      selection = read();
    }
    if (!selection.state.lingeringStatuses.some(row => row.payload?.bitterFragrance)) {
      await open(other);
      await evaluate(`runServerRefereeControl('resolve',state.interactionEvents.find(row=>row.id===${JSON.stringify(fragrance.id)}),'aroma')`);
    }
    await until(() => read().state.lingeringStatuses.some(row => row.payload?.bitterFragrance), 'Bitter Fragrance exact restriction');
    await call('Page.reload');
    await delay(300);
    await waitFor("typeof state!=='undefined'&&state.lingeringStatuses.some(row=>row.payload?.bitterFragrance)");
    await open(host);
    const fragranceDecision = read().undoFoundation.decisions.find(row => row.id.startsWith('referee-resolution-log:') && row.activityId === fragrance.id);
    await evaluate('els.activityLogTab.click()');
    const fragranceUndo = `[data-server-undo="undo"][data-decision-id="${fragranceDecision.id}"]:not(:disabled)`;
    await waitFor(`!!document.querySelector(${JSON.stringify(fragranceUndo)})`);
    await click(fragranceUndo);
    await until(() => !read().state.lingeringStatuses.some(row => row.payload?.bitterFragrance), 'Bitter Fragrance resolution undo');
    assert.equal(read().state.players[1].balance, 9000);

    const venomId = 'venom-seal-browser';
    assert.equal((await request('/api/games', { id: venomId }, host.cookie)).status, 201);
    const venomStore = require('../game-record-store').createStore();
    const venomFile = path.join(server.dataDir, 'games', venomId + '.json');
    const venomGame = venomStore.read(venomFile);
    Object.assign(venomGame, require('./venom-seal-fixture')(require('./class-d-payout-fixture').fixture(venomId)));
    venomGame.members = ['third','ninja','aroma'].map((id,index)=>({userId:accounts[id].body.user.id,role:index?'player':'owner'}));
    for(const row of venomGame.state.players)row.siteUserId=accounts[row.id].body.user.id;
    venomGame.state.players.find(row=>row.id==='aroma').inventory.push(
      {id:'venom-immunity',type:'TOKEN',name:'Immunity',tokenDefinitionId:'immunity'},
      {id:'venom-smokescreen',type:'TOKEN',name:'Smokescreen',tokenDefinitionId:'smokescreen'});
    venomStore.write(venomFile, venomGame);
    const readVenom=()=>venomStore.read(venomFile);
    async function openVenom(account) {
      const [name,value]=account.cookie.split('=');
      await call('Network.setCookie',{name,value,url:server.baseUrl});
      await call('Page.navigate',{url:`${server.baseUrl}/?view=game&game=${venomId}&page=battlePhase`});
      await delay(250);
      await waitFor("typeof state!=='undefined'&&state.testMarker==='venom-seal-browser'&&currentPrivateGameplayView()?.venomSealOptions");
      await showReferee();
    }
    await openVenom(owner);
    await waitFor('!!document.querySelector("[data-venom-seal-open]")');
    await click('[data-venom-seal-open]');
    await click('[data-venom-seal-type="Poison"]');
    await click('[data-venom-seal-confirm]');
    const venomEvent = await until(()=>readVenom().state.interactionEvents.find(row=>row.payload?.classAbility==='venom-seal'),'Venom Seal declaration');
    assert.equal(readVenom().state.venomSeals,undefined);
    for(let turns=0;turns<4;turns++){
      const fresh=readVenom(),event=fresh.state.interactionEvents.find(row=>row.id===venomEvent.id);
      const step=authority.currentInteractionPromptStep(event),order=authority.ensureInteractionPromptPriority(event,step,fresh.state);
      if(order.complete)break;
      await openVenom(accounts[order.currentPriorityPlayerId]);
      await waitFor('!!document.querySelector("[data-live-referee-no-response]")');
      if(order.currentPriorityPlayerId==='aroma'){
        assert.equal(await evaluate('!!document.querySelector(\'[data-live-referee-effect-pick="Immunity"]\')'),true);
        assert.equal(await evaluate('!!document.querySelector(\'[data-live-referee-effect-pick="Smokescreen"]\')'),false);
      }
      await click('[data-live-referee-no-response]');
      await until(()=>readVenom().state.interactionEvents.find(row=>row.id===venomEvent.id)
        .responses.some(row=>row.playerId===order.currentPriorityPlayerId),'Venom Seal pass');
    }
    if(!readVenom().state.venomSeals?.length){
      await openVenom(owner);
      await evaluate(`runServerRefereeControl('resolve',state.interactionEvents.find(row=>row.id===${JSON.stringify(venomEvent.id)}),'ninja')`);
    }
    await until(()=>readVenom().state.venomSeals?.length,'Venom Seal resolution');
    await call('Page.reload');
    await delay(250);
    await waitFor("typeof state!=='undefined'&&state.testMarker==='venom-seal-browser'&&state.venomSeals?.[0]?.type==='Poison'");
    await evaluate('ensurePokemonBuildDataLoaded()');
    await waitFor('pokemonBuildDataReady()');
    assert.equal(await evaluate("teambuilderPartyModifierIssues(state.teambuilder.buildsByPlayerId.ninja[0],state.players[0]).some(row=>row.message.includes('Venom Seal'))"),true);
    await openVenom(host);
    const sealDecision=readVenom().undoFoundation.decisions.find(row=>row.id.startsWith('referee-resolution-log:')&&row.activityId===venomEvent.id);
    await evaluate('els.activityLogTab.click()');
    const sealUndo=`[data-server-undo="undo"][data-decision-id="${sealDecision.id}"]:not(:disabled)`;
    await waitFor(`!!document.querySelector(${JSON.stringify(sealUndo)})`);
    await click(sealUndo);
    await until(()=>!readVenom().state.venomSeals?.length,'Venom Seal resolution undo');

    const smokeId = 'smoke-bomb-browser';
    assert.equal((await request('/api/games', { id: smokeId }, host.cookie)).status, 201);
    const smokeFile=path.join(server.dataDir,'games',smokeId+'.json');
    const smokeGame=venomStore.read(smokeFile),smokeFixture=require('./smoke-bomb-fixture')();
    Object.assign(smokeGame,{activity:smokeFixture.activity,refereeDeclarationReceipts:smokeFixture.refereeDeclarationReceipts});
    smokeGame.state={ ...controlStateFixture(smokeId),...smokeFixture.state, testMarker:smokeId, scoringResetVersion:1,
      activePlayerId:'b',activePage:'playerHub',testingTools:{demoMode:false} };
    const smokeAccounts={a:host,b:owner,c:other};
    for(const p of smokeGame.state.players)p.siteUserId=smokeAccounts[p.id].body.user.id;
    smokeGame.members=smokeGame.state.players.map(p=>({userId:p.siteUserId,role:p.id==='a'?'owner':'player'}));
    venomStore.write(smokeFile,smokeGame);
    const readSmoke=()=>venomStore.read(smokeFile);
    async function openSmoke(account){
      const [name,value]=account.cookie.split('=');
      await call('Network.setCookie',{name,value,url:server.baseUrl});
      await call('Page.navigate',{url:`${server.baseUrl}/?view=game&game=${smokeId}&page=playerHub`});
      await delay(250);
      await waitFor("typeof state!=='undefined'&&state.testMarker==='smoke-bomb-browser'&&currentPrivateGameplayView()?.smokeBombOptions");
      await showReferee();
    }
    await openSmoke(owner);
    await waitFor('!!document.querySelector("[data-smoke-bomb]")');
    assert.match(await evaluate('document.querySelector("[data-smoke-bomb]").textContent'),/\$3,000/);
    await click('[data-smoke-bomb]');
    const purchased=await until(()=>readSmoke().state.interactionEvents[0].responses.find(row=>row.paymentSource==='smoke-bomb'),'Smoke Bomb purchase');
    await waitFor("state.interactionEvents[0].responses.some(row=>row.paymentSource==='smoke-bomb')");
    await call('Page.reload');
    await delay(250);
    await waitFor("typeof state!=='undefined'&&state.testMarker==='smoke-bomb-browser'&&state.interactionEvents[0].responses.some(row=>row.paymentSource==='smoke-bomb')");
    assert.equal(await evaluate("state.players.find(p=>p.id==='b').balance"),7000);
    assert.equal(readSmoke().state.players.find(row=>row.id==='b').inventory.some(row=>row.id===purchased.tokenId),false);
    await openSmoke(host);
    const charged=readSmoke().undoFoundation.decisions.at(-1);
    await evaluate('els.activityLogTab.click()');
    const smokeUndo=`[data-server-undo="undo"][data-decision-id="${charged.id}"]:not(:disabled)`;
    await waitFor(`!!document.querySelector(${JSON.stringify(smokeUndo)})`);
    await click(smokeUndo);
    await until(()=>readSmoke().state.players.find(p=>p.id==='b').balance===10000,'Smoke Bomb refund');
    assert.equal(readSmoke().state.players.find(row=>row.id==='b').inventory.some(row=>row.id===purchased.tokenId),false);

    const escapeId = 'emergency-escape-browser';
    assert.equal((await request('/api/games',{id:escapeId},host.cookie)).status,201);
    const escapeFile = path.join(server.dataDir,'games',escapeId+'.json');
    const escapeFixture = require('./emergency-escape-fixture')(), escapeGame = venomStore.read(escapeFile);
    Object.assign(escapeGame,{activity:escapeFixture.activity,refereeDeclarationReceipts:escapeFixture.refereeDeclarationReceipts});
    escapeGame.state = {...controlStateFixture(escapeId),...escapeFixture.state,testMarker:escapeId,scoringResetVersion:1,
      activePlayerId:'b',activePage:'playerHub',testingTools:{demoMode:false}};
    for (const p of escapeGame.state.players) p.siteUserId = smokeAccounts[p.id].body.user.id;
    escapeGame.members = escapeGame.state.players.map(p => ({userId:p.siteUserId,role:p.id==='a'?'owner':'player'}));
    venomStore.write(escapeFile,escapeGame);
    const readEscape = () => venomStore.read(escapeFile);
    async function openEscape(account) {
      const [name,value] = account.cookie.split('=');
      await call('Network.setCookie',{name,value,url:server.baseUrl});
      await call('Page.navigate',{url:`${server.baseUrl}/?view=game&game=${escapeId}&page=playerHub`});
      await delay(250);
      await waitFor(`typeof state!=='undefined'&&state.testMarker==='${escapeId}'&&currentPrivateGameplayView()?.emergencyEscapeOptions`);
      await showReferee();
    }
    await openEscape(owner);
    const immunity = '[data-emergency-escape="emergency-escape-immunity"]';
    const teleport = '[data-emergency-escape="emergency-escape-teleport"]';
    await waitFor(`!!document.querySelector(${JSON.stringify(immunity)})`);
    assert.match(await evaluate(`document.querySelector(${JSON.stringify(immunity)}).textContent`),/4,500/);
    assert.match(await evaluate(`document.querySelector(${JSON.stringify(teleport)}).textContent`),/1,750/);
    await click(immunity);
    await until(() => readEscape().state.players[1].balance===5500,'Mystic payment');
    for (let index=0;index<8;index++){
      const current=readEscape(), event=current.state.interactionEvents[0];
      if(event.status!=='open')break;
      const step=authority.currentInteractionPromptStep(event),turn=authority.ensureInteractionPromptPriority(event,step,current.state);
      if(turn.complete)break;
      await openEscape(smokeAccounts[turn.currentPriorityPlayerId]);
      await waitFor('!!document.querySelector("[data-live-referee-no-response]")');
      await click('[data-live-referee-no-response]');
      await until(() => readEscape().version>current.version,'Emergency Escape pass');
    }
    if(readEscape().state.interactionEvents[0].status==='open'){
      await openEscape(owner);
      await evaluate("runServerRefereeControl('resolve-response',state.interactionEvents[0],'b')");
    }
    await until(() => readEscape().state.players[0].inventory.some(row=>row.id==='item-root'),'Hexproof exact return');
    await call('Page.reload');
    await delay(250);
    await waitFor("typeof state!=='undefined'&&state.testMarker==='emergency-escape-browser'&&state.lingeringStatuses.some(row=>row.type==='class-cursed-mark')");
    assert.equal(await evaluate("state.players[1].balance"),5500);
    await openEscape(host);
    const hexUndoId = readEscape().undoFoundation.decisions.at(-1).id;
    await evaluate('els.activityLogTab.click()');
    const hexUndo = `[data-server-undo="undo"][data-decision-id="${hexUndoId}"]:not(:disabled)`;
    await waitFor(`!!document.querySelector(${JSON.stringify(hexUndo)})`);
    await click(hexUndo);
    await until(() => !readEscape().state.players[0].inventory.some(row=>row.id==='item-root'),'Hexproof resolution undo');
    assert.equal(readEscape().state.players[1].balance,5500);

    const berryId = 'berry-access-browser';
    assert.equal((await request('/api/games', { id: berryId }, other.cookie)).status, 201);
    const store = require('../game-record-store').createStore();
    const berryFile = path.join(server.dataDir, 'games', berryId + '.json');
    const berryGame = store.read(berryFile);
    berryGame.state = require('./berry-access-fixture')().state;
    berryGame.state.players[0].siteUserId = other.body.user.id;
    store.write(berryFile, berryGame);
    const [cookieName, cookieValue] = other.cookie.split('=');
    await call('Network.setCookie', { name: cookieName, value: cookieValue, url: server.baseUrl });
    await call('Page.navigate', { url: `${server.baseUrl}/?view=game&game=${berryId}&page=teambuilder` });
    await delay(300);
    await waitFor("typeof state!=='undefined'&&state.testMarker==='berry-access'&&typeof submitAndLockTeambuilderTeam==='function'");
    await evaluate('ensurePokemonBuildDataLoaded()');
    await waitFor('pokemonBuildDataReady()');
    const berryOption = await evaluate("teambuilderItemCatalogOptions(state.players[0]).find(row=>row.name==='Oran Berry')");
    assert.equal(berryOption.available, true);
    assert.equal(berryOption.source, 'berry-access');
    const normalized = await evaluate('createPersistableStateSnapshot(state)');
    const beforeLock = store.read(berryFile);
    beforeLock.state = normalized;
    store.write(berryFile, beforeLock);
    await evaluate('loadBackendState({renderAfter:true})');
    await evaluate("submitAndLockTeambuilderTeam('a')");
    await waitFor("state.battleTeams?.['Kanto:G3']?.a?.locked");
    await call('Page.reload');
    await delay(300);
    await waitFor("typeof state!=='undefined'&&state.testMarker==='berry-access'&&state.battleTeams?.['Kanto:G3']?.a?.locked");
    const locked = store.read(berryFile).state;
    assert.equal(locked.battleTeams['Kanto:G3'].a.lockedSlots[0].setSnapshot.itemInventoryItemId, 'berry-access:oran-berry');
    assert.deepEqual(locked.players[0].inventory, []);

    const awardsId = 'final-party-awards-browser';
    assert.equal((await request('/api/games', {id:awardsId}, host.cookie)).status, 201);
    const awardsFile = path.join(server.dataDir, 'games', awardsId + '.json');
    const {finalPartyFixture, gymKey} = require('./class-final-party-rewards-fixture');
    const awardsGame = {...store.read(awardsFile), ...finalPartyFixture(awardsId,{plasma:true})};
    awardsGame.state.players[0].siteUserId = owner.body.user.id;
    awardsGame.state.players[1].siteUserId = other.body.user.id;
    store.write(awardsFile, awardsGame);
    const [hostCookieName, hostCookieValue] = host.cookie.split('=');
    await call('Network.setCookie', {name:hostCookieName, value:hostCookieValue, url:server.baseUrl});
    await call('Page.navigate', {url:`${server.baseUrl}/?view=game&game=${awardsId}&page=battlePhase`});
    await delay(300);
    await waitFor(`typeof state!=='undefined'&&state.testMarker==='${awardsId}'&&currentLiveRefereeFlowState()==='teamPreview'`);
    await click('#advancePhase');
    await waitFor("pendingPhaseAdvance?.flowState==='rivalBattles'");
    await click('#confirmPhaseAdvance');
    await waitFor("state.players[0].balance===11000&&state.players[1].inventory.some(row=>row.sourceType==='class-double-grave')");
    assert.equal(await evaluate("state.players[2].balance"),11000);
    const paidAwards = store.read(awardsFile);
    const finalPartyDecision = paidAwards.undoFoundation.decisions.find(row => row.type === 'undoFinalPartyClassRewards');
    assert.equal(paidAwards.state.phaseState[gymKey].flowState, 'rivalBattles');
    assert.equal(paidAwards.state.players[1].inventory.length, 1);
    await call('Page.reload');
    await delay(300);
    await waitFor(`typeof state!=='undefined'&&state.testMarker==='${awardsId}'&&currentLiveRefereeFlowState()==='rivalBattles'`);
    await evaluate('els.activityLogTab.click()');
    const finalPartyUndo = `[data-server-undo="undo"][data-decision-id="${finalPartyDecision.id}"]:not(:disabled)`;
    await waitFor(`!!document.querySelector(${JSON.stringify(finalPartyUndo)})`);
    await click(finalPartyUndo);
    await waitFor("currentLiveRefereeFlowState()==='teamPreview'&&state.players[0].balance===10000");
    assert.equal(await evaluate("state.players[2].balance"),10000);
    assert.deepEqual(store.read(awardsFile).state.players[1].inventory, []);

    const liberationId = 'liberation-browser';
    assert.equal((await request('/api/games',{id:liberationId},host.cookie)).status,201);
    const liberationFile = path.join(server.dataDir,'games',liberationId+'.json');
    const liberationGame = {...store.read(liberationFile),...require('./plasma-grunt-fixture').openingFixture(liberationId)};
    liberationGame.state.players[0].siteUserId = owner.body.user.id;
    store.write(liberationFile,liberationGame);
    await call('Page.navigate',{url:`${server.baseUrl}/?view=game&game=${liberationId}&page=battlePhase`});
    await delay(300);
    await waitFor("typeof state!=='undefined'&&state.testMarker==='liberation-browser'&&state.currentPhase==='start'");
    await evaluate('ensureBackendStateSavedBeforeAuthoritativeMutation()');
    const liberationStart = await request('/api/games/'+liberationId+'/opening-flow',{command:'start',profile:'weighted',
      gymKey:'Kanto:G1',requestId:'browser-open',expectedVersion:store.read(liberationFile).version},host.cookie);
    assert.equal(liberationStart.status,200,JSON.stringify(liberationStart.body));
    await call('Page.reload');
    await delay(300);
    await waitFor("typeof state!=='undefined'&&state.testMarker==='liberation-browser'&&state.openingFlow?.stage==='incoming'");
    await showReferee();
    const continueOpening = '[data-opening-flow="advance"]:not(:disabled)';
    await waitFor(`!!document.querySelector(${JSON.stringify(continueOpening)})`);
    await click(continueOpening);
    await waitFor("state.players[0].inventory.some(row=>row.sourceType==='class-liberation-tactics')");
    const liberationSaved = store.read(liberationFile);
    const liberationDecision = liberationSaved.undoFoundation.decisions.find(row=>row.type==='undoLiberationTactics');
    await call('Page.reload');
    await delay(300);
    await waitFor("typeof state!=='undefined'&&state.openingFlow?.stage==='gym-start'&&state.players[0].inventory.some(row=>row.sourceType==='class-liberation-tactics')");
    await evaluate('els.activityLogTab.click()');
    const liberationUndo = `[data-server-undo="undo"][data-decision-id="${liberationDecision.id}"]:not(:disabled)`;
    await waitFor(`!!document.querySelector(${JSON.stringify(liberationUndo)})`);
    await click(liberationUndo);
    await until(()=>!store.read(liberationFile).state.players[0].inventory.some(row=>row.sourceType==='class-liberation-tactics'),'Liberation Tactics undo');

    const shrineId = 'mystic-shrine-browser';
    assert.equal((await request('/api/games',{id:shrineId},host.cookie)).status,201);
    const shrineFile = path.join(server.dataDir,'games',shrineId+'.json');
    const shrineGame = {...store.read(shrineFile),...require('./mystic-shrine-fixture').action(shrineId)};
    shrineGame.members = [{userId:host.body.user.id,role:'owner'},{userId:owner.body.user.id,role:'player'},
      {userId:other.body.user.id,role:'player'}];
    shrineGame.state.players[0].siteUserId = owner.body.user.id;
    shrineGame.state.players[1].siteUserId = other.body.user.id;
    store.write(shrineFile,shrineGame);
    async function openShrine(account){
      const [name,value] = account.cookie.split('=');
      await call('Network.setCookie',{name,value,url:server.baseUrl});
      await call('Page.navigate',{url:`${server.baseUrl}/?view=game&game=${shrineId}&page=actionPhase`});
      await delay(250);
      await waitFor(`typeof state!=='undefined'&&state.testMarker==='${shrineId}'&&currentPhase()==='action'`);
    }
    await openShrine(owner);
    await waitFor('!!document.querySelector("[data-mystic-shrine]")');
    await click('[data-mystic-shrine]');
    await waitFor("state.classStateByPlayerId.ninja.shrineUses===1&&v2SelectedTemporaryAction()?.actionType==='dragons-den'");
    const shrineDecision = store.read(shrineFile).undoFoundation.decisions.find(row=>row.type==='undoMysticShrine');
    assert.equal(await evaluate("provisionalDeclarationRuntime.actionUsed(provisionalDeclarationRuntime.actionGymState(state),'ninja',state)"),0);
    await call('Page.reload');
    await delay(250);
    await waitFor("typeof state!=='undefined'&&state.testMarker==='mystic-shrine-browser'&&v2SelectedTemporaryAction()?.actionType==='dragons-den'");
    assert.equal(await evaluate('!!document.querySelector("[data-mystic-shrine]")'),false);
    await openShrine(host);
    await evaluate('els.activityLogTab.click()');
    const shrineUndo = `[data-server-undo="undo"][data-decision-id="${shrineDecision.id}"]:not(:disabled)`;
    await waitFor(`!!document.querySelector(${JSON.stringify(shrineUndo)})`);
    await click(shrineUndo);
    await waitFor("state.classStateByPlayerId.ninja.shrineUses===2&&!state.temporaryActionGrants?.length");

    const centerId='center-shutdown-browser';
    assert.equal((await request('/api/games',{id:centerId},host.cookie)).status,201);
    const centerFile=path.join(server.dataDir,'games',centerId+'.json');
    const centerGame={...store.read(centerFile),...require('./mystic-shrine-fixture').action(centerId)};
    centerGame.members=shrineGame.members;
    centerGame.state.players[0].siteUserId=owner.body.user.id;
    centerGame.state.players[1].siteUserId=other.body.user.id;
    centerGame.state.players[2].siteUserId=host.body.user.id;
    require('./double-major-test-fixture')(centerGame.state,'aroma','Plasma Grunt');
    store.write(centerFile,centerGame);
    const [centerCookie,centerValue]=owner.cookie.split('=');
    await call('Network.setCookie',{name:centerCookie,value:centerValue,url:server.baseUrl});
    await call('Page.navigate',{url:`${server.baseUrl}/?view=game&game=${centerId}&page=actionPhase`});
    for(let visit=0;visit<2;visit++){
      if(visit)await call('Page.reload');
      await delay(250);
      await waitFor("typeof state!=='undefined'&&state.testMarker==='center-shutdown-browser'&&currentPrivateGameplayView()?.secondaryClassView");
      await click('[data-v2-action-destination-select="pokemon-center"]');
      await waitFor(`document.querySelector('[data-v2-action-destination-workspace="pokemon-center"]')?.textContent.includes('closed while Plasma Grunt is active')`);
      assert.ok(await evaluate(`!!document.querySelector('[data-v2-action-destination-workspace="pokemon-center"] button.cta:disabled')`));
    }
    assert.equal(store.read(centerFile).state.pokemonCenterSessions?.length||0,0);

    const massRead=()=>store.read(centerFile);
    async function openMass(account){
      const [name,value]=account.cookie.split('=');
      await call('Network.setCookie',{name,value,url:server.baseUrl});
      await call('Page.navigate',{url:server.baseUrl+'/?view=game&game='+centerId+'&page=actionPhase'});
      await delay(250);
      await waitFor("typeof state!=='undefined'&&state.testMarker==='center-shutdown-browser'&&currentPrivateGameplayView()?.massLiberation");
      await showReferee();
    }
    await openMass(other);
    await click('[data-mass-open]');
    await click('[data-mass-pick="n-1"]');
    await click('[data-mass-pick="n-2"]');
    await click('[data-mass-confirm]');
    const massRoot=await until(()=>massRead().state.interactionEvents.find(e=>e.payload?.classAbility==='mass-liberation'),'Mass Liberation declaration');
    const massAccounts={ninja:owner,aroma:other,third:host};
    const massPriority=require('../referee-priority');
    async function massCommand(route,trainer,requestId){
      const r=await request('/api/games/'+centerId+'/referee/'+route,{activityId:massRoot.id,promptId:'event:'+massRoot.id,
        requestId,playerId:trainer,expectedVersion:massRead().version},massAccounts[trainer].cookie);
      assert.equal(r.status,200,JSON.stringify(r.body).slice(0,500));
    }
    for(let turn=0;turn<4;turn++){
      const g=massRead(),e=g.state.interactionEvents.find(e=>e.id===massRoot.id);
      const order=massPriority.ensureInteractionPromptPriority(e,massPriority.currentInteractionPromptStep(e),g.state);
      if(order.complete)break;
      await massCommand('pass',order.currentPriorityPlayerId,'pass-mass-'+turn);
    }
    if(!massRead().state.interactionEvents.find(e=>e.id===massRoot.id).payload.massPaymentOwner)
      await massCommand('resolve','aroma','resolve-mass');
    await openMass(owner);
    await click('[data-mass-pick="n-1"]');
    await click('[data-mass-confirm]');
    await until(()=>massRead().state.pokemonRecords.find(p=>p.id==='n-2').status==='Released','unpaid release');
    await openMass(host);
    const massDecision=massRead().undoFoundation.decisions.at(-1);
    await evaluate('els.activityLogTab.click()');
    const undoMass='[data-server-undo="undo"][data-decision-id="'+massDecision.id+'"]:not(:disabled)';
    await waitFor('!!document.querySelector('+JSON.stringify(undoMass)+')');
    await click(undoMass);
    await until(()=>massRead().state.pokemonRecords.find(p=>p.id==='n-2').status==='Active','Mass Liberation correction');
    assert.equal(massRead().state.players.find(p=>p.id==='ninja').balance,10000);

    const foresightId='mystic-foresight-browser';
    assert.equal((await request('/api/games',{id:foresightId},host.cookie)).status,201);
    const foresightFile=path.join(server.dataDir,'games',foresightId+'.json');
    const foresightGame={...store.read(foresightFile),...require('./mystic-foresight-fixture').fixture(foresightId)};
    const foresightAccounts={ninja:owner,aroma:other,third:host};
    foresightGame.members=Object.entries(foresightAccounts).map(([id,account])=>({userId:account.body.user.id,role:id==='third'?'owner':'player'}));
    foresightGame.state.players.forEach(p=>{p.siteUserId=foresightAccounts[p.id].body.user.id;});
    store.write(foresightFile,foresightGame);
    const readForesight=()=>store.read(foresightFile);
    async function openForesight(account) {
      const [name,value]=account.cookie.split('=');
      await call('Network.setCookie',{name,value,url:server.baseUrl});
      await call('Page.navigate',{url:`${server.baseUrl}/?view=game&game=${foresightId}&page=playerHub`});
      await delay(250);
      await waitFor(`typeof state!=='undefined'&&state.testMarker==='${foresightId}'&&currentPrivateGameplayView()?.mysticForesightOptions`);
      await showReferee();
    }
    await openForesight(owner);
    await waitFor('!!document.querySelector("[data-mystic-foresight-declare]")');
    await click('[data-mystic-foresight-declare]');
    await waitFor("currentProvisionalDeclaration()?.payload?.mysticForesightInstanceId");
    const confirmForesight=await evaluate("[...document.querySelectorAll('#liveRefereePanel button')].find(button=>button.textContent.trim()==='Confirm Foresight Preview')?.outerHTML");
    assert.match(confirmForesight || '',/Confirm Foresight Preview/);
    await evaluate("[...document.querySelectorAll('#liveRefereePanel button')].find(button=>button.textContent.trim()==='Confirm Foresight Preview').click()");
    const rootForesight=await until(()=>readForesight().state.interactionEvents.find(row=>row.payload?.tokenId==='foresight-curse'&&row.payload?.declarationStage==='confirmed'),'confirmed Foresight Preview');
    for(let index=0;index<8;index++){
      const current=readForesight(), a=current.state.interactionEvents.find(row=>row.id===rootForesight.id);
      if(a.status!=='open')break;
      const step=authority.currentInteractionPromptStep(a),turn=authority.ensureInteractionPromptPriority(a,step,current.state);
      if(turn.complete)break;
      const passed=await request('/api/games/'+foresightId+'/referee/pass',{activityId:a.id,promptId:step.id,
        playerId:turn.currentPriorityPlayerId,requestId:'foresight-pass-'+index,expectedVersion:current.version},
        foresightAccounts[turn.currentPriorityPlayerId].cookie);
      assert.equal(passed.status,200,JSON.stringify(passed.body));
    }
    if(!readForesight().privateGameplayRecords?.some(row=>row.kind==='mystic-foresight-preview')){
      const current=readForesight();
      const resolved=await request('/api/games/'+foresightId+'/referee/resolve',{activityId:rootForesight.id,
        promptId:'event:'+rootForesight.id,playerId:'ninja',requestId:'browser-foresight-resolve',expectedVersion:current.version},owner.cookie);
      assert.equal(resolved.status,200,JSON.stringify(resolved.body));
    }
    for(const [player,account] of Object.entries(foresightAccounts)){
      await openForesight(account);
      await waitFor('!!document.querySelector("[data-mystic-foresight-pick]")');
      const option=await evaluate('currentPrivateGameplayView().mysticForesightOptions[0]');
      for (const row of option.options.slice(0,option.count)) await click(`[data-mystic-foresight-pick="${row.id}"]`);
      await click('[data-mystic-foresight-submit]');
      await until(()=>readForesight().privateGameplayRecords?.some(row=>row.choices?.[player]),'private Foresight choice');
    }
    assert.deepEqual(await evaluate('currentPrivateGameplayView().foresightReports'),[]);
    await openForesight(owner);
    await waitFor('currentPrivateGameplayView().foresightReports.length===1');
    assert.equal(await evaluate("currentPrivateGameplayView().foresightReports[0].targets.length"),7);
    await openForesight(host);
    const deliveryUndo=readForesight().undoFoundation.decisions.at(-1).id;
    await evaluate('els.activityLogTab.click()');
    const deliveryButton=`[data-server-undo="undo"][data-decision-id="${deliveryUndo}"]:not(:disabled)`;
    await waitFor(`!!document.querySelector(${JSON.stringify(deliveryButton)})`);
    await click(deliveryButton);
    await until(()=>readForesight().privateGameplayRecords.some(row=>row.kind==='mystic-foresight-preview'&&!row.completedAt),'Foresight delivery undo');
    await openForesight(owner);
    assert.deepEqual(await evaluate('currentPrivateGameplayView().foresightReports'),[]);

    const cursedId='cursed-mark-browser';
    assert.equal((await request('/api/games',{id:cursedId},host.cookie)).status,201);
    const cursedFile=path.join(server.dataDir,'games',cursedId+'.json');
    const cursedSetup=require('./cursed-mark-fixture')();
    const cursedGame={...store.read(cursedFile),...cursedSetup,id:cursedId};
    cursedGame.members=Object.entries(smokeAccounts).map(([id,account])=>({userId:account.body.user.id,role:id==='a'?'owner':'player'}));
    cursedGame.state={...controlStateFixture(cursedId),...cursedSetup.state,testMarker:cursedId,scoringResetVersion:1,
      activePlayerId:'a',activePage:'playerHub',testingTools:{demoMode:false}};
    cursedGame.state.players.forEach(p=>{p.siteUserId=smokeAccounts[p.id].body.user.id;});
    const readyCurse=require('./referee-response-fixture').passAll(cursedGame);
    store.write(cursedFile,readyCurse);
    const curseUrl='/api/games/'+cursedId;
    const resolvedCurse=await request(curseUrl+'/referee/resolve',{activityId:'root',promptId:'event:root',
      playerId:'a',requestId:'apply-marked',expectedVersion:readyCurse.version},host.cookie);
    assert.equal(resolvedCurse.status,200,JSON.stringify(resolvedCurse.body));
    const [curseName,curseValue]=other.cookie.split('=');
    await call('Network.setCookie',{name:curseName,value:curseValue,url:server.baseUrl});
    await call('Page.navigate',{url:`${server.baseUrl}/?view=game&game=${cursedId}&page=playerHub`});
    await delay(250);
    await waitFor("typeof state!=='undefined'&&state.testMarker==='cursed-mark-browser'&&state.lingeringStatuses.some(row=>row.isCurse&&row.targetPokemonId==='marked')");
    assert.equal(await evaluate("state.lingeringStatuses.some(row=>row.isCurse&&row.targetPokemonId==='same-species')"),false);
    assert.deepEqual(errors, []);
  } catch (error) {
    if (errors.length) error.message += ' Browser errors: ' + JSON.stringify(errors);
    throw error;
  } finally {
    if (stopChromium && socket.readyState === WebSocket.OPEN) await Promise.race([stopChromium(), delay(1000)]);
    socket?.close();
    if (chromium?.exitCode === null) {
      await Promise.race([new Promise(resolve => chromium.once('exit', resolve)), delay(3000)]);
      if (chromium.exitCode === null) chromium.kill();
    }
    try {
      fs.rmSync(profile, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
    } catch (error) {
      t.diagnostic('Chromium profile cleanup: ' + error.message);
    } finally {
      await stopTemporaryServer(server);
    }
  }
});

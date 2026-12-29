const assert = require('node:assert/strict');

module.exports = async function observe({t,server,gameId,read,seats,cookies,CdpClient,endpoint,waitForJson,delay}) {
  const browser = new CdpClient((await waitForJson(endpoint+'/json/version')).webSocketDebuggerUrl);
  await browser.open();
  const contexts=[], clients=[], errors=[];
  t.after(async()=>{
    for (const tab of clients) await tab.close();
    for (const browserContextId of contexts) await browser.send('Target.disposeBrowserContext',{browserContextId});
    await browser.close();
  });
  const view=async(tab,expression)=>{
    const reply=await tab.send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});
    if(reply.exceptionDetails) throw Error(reply.exceptionDetails.exception?.description || reply.exceptionDetails.text);
    return reply.result.value;
  };
  for(const seat of seats.slice(-3)){
    const {browserContextId}=await browser.send('Target.createBrowserContext');
    contexts.push(browserContextId);
    const {targetId}=await browser.send('Target.createTarget',{url:'about:blank',browserContextId});
    const target=(await waitForJson(endpoint+'/json/list')).find(row=>row.id===targetId);
    const tab=new CdpClient(target.webSocketDebuggerUrl);
    clients.push(tab);
    await tab.open();
    tab.on('Runtime.exceptionThrown',e=>errors.push(e.exceptionDetails.exception?.description||e.exceptionDetails.text));
    for(const domain of ['Page','Runtime','Network']) await tab.send(domain+'.enable');
    const cookie=cookies.get(seat.id), split=cookie.indexOf('=');
    await tab.send('Network.setCookie',{name:cookie.slice(0,split),value:cookie.slice(split+1),url:server.baseUrl});
    const loaded=tab.once('Page.loadEventFired',60000);
    await tab.send('Page.navigate',{url:server.baseUrl+'/?view=game&game='+gameId+'&page=playerHub'});
    await loaded;
  }
  let offline, index=0;
  const summary=s=>[s.gym,s.currentPhase,s.players.map(p=>[p.id,p.balance])];
  return async label=>{
    const current=read();
    if(offline) await view(offline,'connectBackendEvents()');
    await Promise.all(clients.map(async(tab,i)=>{
      const expected=[seats.slice(-3)[i].siteUserId,gameId,1,current.version,'saved',summary(current.state)];
      const end=Date.now()+18000;
      let actual;
      do{
        actual=await view(tab,'[siteShellState.authenticatedUserId,backendSync.gameId,backendSync.eventSource?.readyState,backendSync.version,backendSync.saveStatus,('+summary+')(state)]');
        if(JSON.stringify(actual)===JSON.stringify(expected)) break;
        await delay(120);
      }while(Date.now()<end);
      assert.deepEqual(actual,expected,label+' observer '+i);
    }));
    assert.deepEqual(errors,[]);
    t.diagnostic(label+' revision '+current.version+' matched 3 observers');
    offline=clients[index++ % clients.length];
    if(label!=='Gym 2') await view(offline,'backendSync.eventSource.close()');
  };
};

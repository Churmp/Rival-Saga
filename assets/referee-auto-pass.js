'use strict';

// A tab-local preference. Never attach it to a Trainer, game save or command.
(() => {
  const delay = 1500;
  function optionalResponse(prompt, playerId) {
    const event = prompt?.pendingEvent;
    const payload = event?.payload;
    if (!event || event.status !== 'open' || !payload || !prompt.responsesAllowed ||
        prompt.priorityComplete || prompt.currentPriorityPlayerId !== playerId ||
        !prompt.waitingOnPlayerIds?.includes(playerId) || !prompt.availableActions?.includes('pass') ||
        !prompt.currentPromptId || prompt.currentPromptStep?.id !== prompt.currentPromptId ||
        prompt.currentPendingEventId !== event.id) return false;
    if (prompt.resultSession || event.paydayRedirect || payload.responsesAllowed === false || payload.declarationStage === 'provisional' ||
        payload.requiredChoiceText || payload.paydayRedirect || payload.massPaymentOwner ||
        Object.keys(payload).some(key=>key.endsWith('Pending') && payload[key])) return false;
    return ['pending-event','control-token-pending','curse-token-pending','sabotage-pending'].includes(prompt.type);
  }

  function controller({read, send, paint, schedule=setTimeout, cancel=clearTimeout}) {
    let identity='', ticket=null, flight=false, warning='';
    const held = new Set();
    const sent = new Set();
    function clear() {
      if (ticket) cancel(ticket.timer);
      ticket=null;
    }
    function disable(message='') {
      clear();
      held.clear();
      sent.clear();
      identity='';
      warning=message;
    }
    function matches(snapshot, job) {
      return ticket===job && identity===job.identity && snapshot.identity===identity &&
        snapshot.key===job.key && snapshot.version===job.version && !held.size;
    }
    async function submit(job) {
      const snapshot=read();
      if (!matches(snapshot,job)) return update();
      try {
        await send(snapshot.command,version=>{
          if (!matches(read(true),job) || version!==job.version) return false;
          ticket=null;
          flight=true;
          sent.add(job.key);
          update();
          return true;
        });
      } catch {
        if (identity===job.identity && (ticket===job || flight)) disable('Check Live Referee');
      } finally {
        if (ticket===job) clear();
        flight=false;
        update();
      }
    }
    function update() {
      const snapshot=read();
      if (identity && identity!==snapshot.identity) disable();
      // Also remember an answer observed after reload or from another device.
      if (identity && snapshot.answered) sent.add(snapshot.answered);
      if (ticket && !matches(snapshot,ticket)) clear();
      if (identity && snapshot.key && !flight && !ticket && !held.size) {
        // An undone response must not be reapplied while the host corrects it.
        if (sent.has(snapshot.key)) disable('Review restored turn');
        else {
          const job={identity,key:snapshot.key,version:snapshot.version};
          ticket=job;
          job.timer=schedule(()=>submit(job),delay);
        }
      }
      paint({available:Boolean(snapshot.identity),enabled:Boolean(identity),paused:held.size>0,
        countdown:ticket,flight,warning});
    }
    function stop() { disable(); update(); }
    function toggle() {
      if (identity || warning) return stop();
      if (!flight) identity=read().identity || '';
      update();
    }
    function hold(source,down) {
      if (!identity) return;
      if (down) held.add(source);
      else held.delete(source);
      update();
    }
    return {update,stop,toggle,hold,active:()=>Boolean(identity)};
  }

  if (typeof module==='object' && module.exports) {
    module.exports={optionalResponse,controller,delay};
    return;
  }
  const byId=id=>document.getElementById(id);
  const launcher=byId('liveRefereeLauncher'), dock=byId('autoPassDock');
  const toggle=byId('autoPassToggle'), hold=byId('autoPassHold'), stop=byId('autoPassStop');
  if (!launcher || !toggle || !dock) return;
  dock.style.setProperty('--pass-time',delay+'ms');
  function read(dispatching=false) {
    const userId=siteShellState.authenticatedUserId;
    if (!userId || !backendSync.enabled || !backendSync.hydrated || !backendSync.gameId || backendSync.gameId!==currentBackendGameId() ||
        !document.body.classList.contains('site-game-active') || document.hidden || !navigator.onLine ||
        tokenScenarioSandboxActive() || window.RivalSagaHostControls.currentControl()) return {};
    const owners=state.players.filter(p=>playerOwnerProfileId(p)===userId && currentProfileCanControlPlayer(p));
    if (owners.length!==1) return {};
    const playerId=owners[0].id;
    const identity=JSON.stringify([currentBackendGameId(),userId,playerId,backendSync.saveIdentityEpoch]);
    const idle={identity};
    if (backendSync.eventSource?.liveStatus || !timing.active() || refereeCommandFlights.size>(dispatching?1:0) || refereeAutoFlight ||
        (!state.liveRefereeCollapsed && state.liveRefereeScreen && state.liveRefereeScreen!=='play')) return idle;
    const prompt=getCurrentLivePrompt();
    const event=prompt.pendingEvent;
    if (!event || !serverOwnsRefereeActivity(event)) return idle;
    const command={activityId:event.id,promptId:prompt.currentPromptId,playerId};
    const key=JSON.stringify(command);
    if (event.responses?.some(r=>r.playerId===playerId && r.type==='pass' &&
        interactionResponseAnswerPromptId(event,r)===command.promptId)) return {identity,answered:key};
    if (!optionalResponse(prompt,playerId) ||
        liveRefereeResponderId(prompt)!==playerId || !playerCanRespondToActivity(event,playerId) ||
        provisionalDeclarationRuntime.isProvisionalActivity(event)) return idle;
    return {identity,command,key,version:backendSync.version};
  }
  function text(node,value) { if (node.textContent!==value) node.textContent=value; }
  let previousCountdown=null;
  function paint({available,enabled,paused,countdown,flight,warning}) {
    byId('responseTiming').hidden=!available;
    toggle.setAttribute('aria-pressed',String(enabled));
    text(toggle,enabled?'Auto-pass on · Switch to Ask':warning?'Dismiss · '+warning:'Ask · Enable Auto-pass');
    launcher.classList.toggle('auto-passing',enabled);
    launcher.title=enabled?'Live Referee · Auto-pass on':'Live Referee';
    dock.hidden=!available || !(enabled || warning || flight);
    if (countdown && previousCountdown && countdown!==previousCountdown) {
      for (const animation of byId('autoPassStatus').getAnimations({subtree:true})) {
        if (animation.animationName==='auto-pass-time') animation.currentTime=0;
      }
    }
    previousCountdown=countdown;
    dock.classList.toggle('counting',Boolean(countdown));
    hold.hidden=!enabled;
    text(stop,enabled?'Ask':'Close');
    text(byId('autoPassStatus'),warning || (flight?'Sending pass…':paused?'Auto-pass paused':
      countdown?'Passing in 1.5s':'Auto-pass on'));
  }
  const timing=controller({read,paint,send:(command,guard)=>sendRefereeCommand('pass',command,guard)});
  window.refereeAutoPass={update:timing.update};
  toggle.addEventListener('click',timing.toggle);
  stop.addEventListener('click',timing.stop);
  hold.addEventListener('pointerdown',event=>{
    hold.setPointerCapture(event.pointerId);
    timing.hold(event.pointerId,true);
  });
  for(const type of ['pointerup','lostpointercapture']) hold.addEventListener(type,e=>timing.hold(e.pointerId,false));
  hold.addEventListener('pointercancel',timing.stop);
  hold.addEventListener('contextmenu',e=>e.preventDefault());
  document.addEventListener('keydown',e=>{
    if (e.repeat || e.isComposing || e.defaultPrevented || e.ctrlKey || e.altKey || e.metaKey ||
        e.target.closest?.('input,textarea,select,[contenteditable=true],[role=textbox]')) return;
    if (e.code==='KeyP' && e.shiftKey) timing.toggle();
    else if (e.code==='KeyP' || (e.target===hold && e.code==='Space')) timing.hold(e.code,true);
  });
  document.addEventListener('keyup',e=>timing.hold(e.code,false));
  // Manual interaction wins, including opening a response target picker.
  document.addEventListener('click',e=>{
    if (timing.active() && e.target.closest?.('#liveRefereePanel button') && getCurrentLivePrompt().pendingEvent)
      timing.stop();
  },true);
  for(const type of ['offline','pagehide','blur']) window.addEventListener(type,timing.stop);
  window.addEventListener('online',timing.update);
  document.addEventListener('visibilitychange',timing.update);
  const observer=new MutationObserver(timing.update);
  observer.observe(document.body,{attributes:true,attributeFilter:['class']});
  timing.update();
})();

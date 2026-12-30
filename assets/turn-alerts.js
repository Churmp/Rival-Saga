// Personal browser cues only. No gameplay state, network writes or notification permissions.
(() => {
  "use strict";
  const button=document.getElementById("agendaChime");
  const title=document.title;
  const alertTitle="● Your move · "+title;
  let session="", last="", audio=null;

  // Retain a single public progress marker per signed-in seat, never a copy
  // of a prompt, result text, team or log. This is local to this browser tab.
  const recap=document.getElementById("agendaReturn");
  const toggle=document.getElementById("phaseAgendaToggle");
  let progress=null, away=null, shownFor="";
  const key=()=>"saga:away:v1:"+session;
  function remember() {
    if (!session || !progress || away) return;
    away=progress;
    try { sessionStorage.setItem(key(),JSON.stringify(away)); } catch {}
  }
  function showReturn(message="") {
    if (!recap) return;
    recap.hidden=!message;
    recap.querySelector("p").textContent=message;
    toggle.classList.toggle("has-return",Boolean(message));
    shownFor=message ? JSON.stringify(progress) : "";
  }
  function resume() {
    if (!away || !progress || document.hidden) return;
    const before=away, now=progress;
    away=null;
    try { sessionStorage.removeItem(key()); } catch {}
    const news=[];
    if (before.gym!==now.gym) news.push(now.gym+" began.");
    if (before.flow!==now.flow || before.gym!==now.gym) news.push("Now in "+now.flow+".");
    else {
      if (before.used!=null && now.used!=null) {
        const spent=now.used-before.used;
        if (spent>0) news.push("The table used "+spent+(spent===1?" Action.":" Actions."));
        else if (spent<0) news.push("The Action count changed.");
        else if (before.visiting && !now.visiting) news.push("The previous visit ended.");
        else if (before.actor!==now.actor) news.push("The turn changed hands.");
      }
      if (now.ready!=null && before.ready!=null && now.ready!==before.ready) news.push("Team readiness changed.");
      if (now.result && now.result!==before.result) news.push("The Referee result changed.");
      else if (before.pending && !now.pending) news.push("The previous decision closed.");
      else if (now.responding && !before.responding) news.push("Response priority passed to you.");
      else if (now.pending && !before.pending) news.push("The Referee has a new decision.");
    }
    if (!news.length && now.attention && !before.attention) news.push("A decision is waiting for you.");
    if (news.length) showReturn(news.join(" "));
  }
  recap?.querySelector("[data-return-dismiss]").addEventListener("click",()=>{
    showReturn();
    document.getElementById("agendaOpen").focus({preventScroll:true});
  });
  window.addEventListener("pagehide",remember);
  window.addEventListener("pageshow",resume);
  document.addEventListener("visibilitychange",()=>document.hidden ? remember() : resume());

  function updateTitle() {
    if (document.hidden && last) {
      if (document.title!==alertTitle) document.title=alertTitle;
    } else if (document.title===alertTitle) document.title=title;
  }
  function chime() {
    if (audio?.state!=="running") return;
    const oscillator=audio.createOscillator(), gain=audio.createGain(), now=audio.currentTime;
    oscillator.frequency.setValueAtTime(660,now);
    oscillator.frequency.setValueAtTime(880,now+.08);
    gain.gain.setValueAtTime(0,now);
    gain.gain.linearRampToValueAtTime(.055,now+.02);
    gain.gain.exponentialRampToValueAtTime(.0001,now+.32);
    oscillator.connect(gain).connect(audio.destination);
    oscillator.start(now);
    oscillator.stop(now+.33);
  }
  function silence() {
    audio?.close().catch(()=>{});
    audio=null;
    button.setAttribute("aria-pressed","false");
    button.textContent="Turn chime · Off";
  }
  button.addEventListener("click",async()=>{
    if (audio) return silence();
    if (!session) return;
    try {
      const context=audio=new AudioContext();
      await context.resume();
      if (audio!==context) return;
      button.setAttribute("aria-pressed","true");
      button.textContent="Turn chime · On";
      chime();
    } catch {
      silence();
      button.textContent="Sound unavailable";
    }
  });
  function update(identity="",decision="",marker=null) {
    if (session!==identity) {
      remember();
      showReturn();
      silence();
      session=identity;
      last="";
      away=null;
      if (session) {
        try { away=JSON.parse(sessionStorage.getItem(key())); } catch {}
      }
    }
    progress=marker;
    if (shownFor && shownFor!==JSON.stringify(progress)) showReturn();
    resume();
    button.hidden=!session || !window.AudioContext;
    if (decision && decision!==last) chime();
    last=decision;
    updateTitle();
    // The response preview is entirely local and follows the actual prompt,
    // not the old expiring activity-toast records. It never submits a pass.
    const interaction=window.SagaRefereeInteractionAlert;
    if(interaction) {
      const seat=identity ? JSON.parse(identity)[2] : "";
      const prompt=seat && marker?.pending && state.liveRefereeCollapsed ? getCurrentLivePrompt() : null;
      const model=interaction.responseModel(prompt,seat,id=>livePlayerName(id),liveRefereeWhatHappenedText);
      interaction.update(model,()=>openCurrentRefereeDecision());
    }
  }
  document.addEventListener("visibilitychange",updateTitle);
  window.SagaTurnAlerts={update};
})();

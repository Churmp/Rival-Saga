"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const {responseModel}=require("../assets/referee-interaction-alert.js");
const names={red:"Red",blue:"Blue",gold:"Gold",me:"Steven"};
const describe=prompt=>prompt.currentPromptId==="child"?"Red used Immunity in response to Restrict.":"Gold used Restrict.";
function model(prompt,seat="me"){
  return responseModel(prompt,seat,id=>names[id]||id,describe);
}
function prompt(overrides={}){
  return {pendingEvent:{id:"event"},currentPendingEventId:"event",currentPromptId:"root",
    responsesAllowed:true,priorityComplete:false,currentPriorityPlayerId:"red",
    priorityOrderPlayerIds:["red","blue","me","gold"],waitingOnPlayerIds:["red","blue","me","gold"],...overrides};
}
test("upcoming responder sees live ordered queue and exact number ahead",()=>{
  const result=model(prompt());
  assert.equal(result.status,"2 Trainers ahead of you");
  assert.deepEqual(result.queue.map(row=>row.name),["Red","Blue","You","Gold"]);
  assert.equal(result.queue[0].current,true);
  assert.equal(result.queue[2].self,true);
  assert.equal(result.now,false);
});
test("passes and current priority update the preview without replaying completed turns",()=>{
  const next=model(prompt({currentPriorityPlayerId:"blue",waitingOnPlayerIds:["blue","me","gold"]}));
  assert.equal(next.status,"You're next");
  assert.deepEqual(next.queue.map(row=>row.name),["Blue","You","Gold"]);
  const now=model(prompt({currentPriorityPlayerId:"me",waitingOnPlayerIds:["me","gold"]}));
  assert.equal(now.status,"Your response");
  assert.equal(now.now,true);
});
test("nested response uses the child queue, not the root queue",()=>{
  const result=model(prompt({currentPromptId:"child",currentPriorityPlayerId:"gold",
    priorityOrderPlayerIds:["gold","me","red"],waitingOnPlayerIds:["gold","me","red"]}));
  assert.equal(result.promptId,"child");
  assert.equal(result.headline,"Red used Immunity in response to Restrict.");
  assert.deepEqual(result.queue.map(row=>row.name),["Gold","You","Red"]);
});
test("completed, non-response, ineligible and disconnected seats have no alert",()=>{
  for(const overrides of [{pendingEvent:null},{responsesAllowed:false},{priorityComplete:true},
    {currentPriorityPlayerId:"gold",waitingOnPlayerIds:["gold"]},
    {waitingOnPlayerIds:["red","blue","gold"]},{currentPriorityPlayerId:""}]){
    assert.equal(model(prompt(overrides)),null);
  }
  assert.equal(model(prompt(),""),null);
});

test("browser alert remains non-modal, updates in place and opens only on click",()=>{
  const fs=require("node:fs"),os=require("node:os"),path=require("node:path");
  const {spawnSync}=require("node:child_process");
  const {pathToFileURL}=require("node:url");
  const chrome=[
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe"
  ].find(file=>fs.existsSync(file));
  assert.ok(chrome,"Expected Chromium");
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),"referee-alert-"));
  try{
    const fixture=path.join(dir,"fixture.html");
    const asset=file=>pathToFileURL(path.resolve(__dirname,"../assets",file)).href;
    fs.writeFileSync(fixture,`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
      <style>:root{--brand:#dba951;--muted:#a2b0be;--surface:#172333;--ink:#f6f7fb}body{background:#0a1522;color:var(--ink);font:16px system-ui}</style>
      <link rel="stylesheet" href="${asset("referee-alert.css")}"><button id="other">Other action</button>
      <script src="${asset("referee-interaction-alert.js")}"></script><script>
      try{
        const check=(ok,message)=>{if(!ok)throw Error(message)};
        const api=SagaRefereeInteractionAlert;
        const root=${JSON.stringify(prompt())};
        let opens=0;
        function update(state,seat="me"){api.update(api.responseModel(state,seat,id=>id,()=>"Gold used Restrict."),()=>opens++);}
        update(root);
        const region=document.getElementById("refereeInteractionAlert"), button=()=>region.querySelector("button");
        check(!region.hidden&&region.dataset.priority==="upcoming","Missing upcoming alert");
        check(region.textContent.includes("2 Trainers ahead of you"),"Missing queue count");
        check(region.getBoundingClientRect().right<=innerWidth,"Alert overflows");
        check(document.querySelectorAll("dialog").length===0,"Alert blocked other controls");
        document.getElementById("other").focus();
        update(root);
        check(document.activeElement.id==="other","Alert stole focus");
        button().focus();
        update({...root,currentPriorityPlayerId:"me",waitingOnPlayerIds:["me","gold"]});
        check(region.dataset.priority==="now"&&region.textContent.includes("Your response"),"Turn did not update");
        check(document.activeElement===button(),"Lost existing keyboard focus");
        check(opens===0,"Opened without consent");
        button().click();check(opens===1,"Click did not open");
        update({...root,priorityComplete:true});
        check(region.hidden,"Resolved alert stayed visible");
        update(root,"spectator");check(region.hidden,"Ineligible seat sees alert");
        document.body.dataset.result="pass";
      }catch(error){document.body.dataset.result="fail";document.body.dataset.error=error.message}
      </script>`);
    const result=spawnSync(chrome,["--headless=new","--disable-gpu","--no-sandbox","--disable-background-networking",
      "--no-first-run","--no-default-browser-check","--window-size=390,844","--virtual-time-budget=2500",
      "--dump-dom","--user-data-dir="+path.join(dir,"profile"),pathToFileURL(fixture).href],
      {encoding:"utf8",timeout:25000,windowsHide:true,maxBuffer:2*1024*1024});
    assert.equal(result.status,0,result.error?.message||result.stderr);
    assert.match(result.stdout,/data-result="pass"/,result.stdout);
  }finally{fs.rmSync(dir,{recursive:true,force:true,maxRetries:4});}
});

// Presentation only: project the current, already-authorized response priority.
(function(root, factory) {
  const api=factory();
  if(typeof module==="object" && module.exports) module.exports=api;
  else root.SagaRefereeInteractionAlert=api;
})(typeof globalThis!=="undefined"?globalThis:this, function() {
  "use strict";
  function responseModel(prompt, seatId, nameFor, describe) {
    if(!seatId || !prompt?.pendingEvent || !prompt.responsesAllowed ||
      prompt.priorityComplete || !prompt.currentPriorityPlayerId) return null;
    const waiting=prompt.waitingOnPlayerIds || [];
    const current=prompt.currentPriorityPlayerId;
    const order=(prompt.priorityOrderPlayerIds || []);
    const cursor=order.indexOf(current);
    // Only the saved remaining priority cycle is relevant. Earlier passes,
    // responders and anyone outside the current child prompt stay excluded.
    const remaining=cursor<0 ? [current] : order.slice(cursor)
      .filter(id=>id===current || waiting.includes(id));
    const ahead=remaining.indexOf(seatId);
    if(ahead<0) return null;
    return {
      promptId:prompt.currentPromptId || prompt.currentPendingEventId,
      headline:describe(prompt),
      status:ahead===0?"Your response":ahead===1?"You're next":ahead+" Trainers ahead of you",
      now:ahead===0,
      queue:remaining.map((id,index)=>({
        name:id===seatId?"You":nameFor(id),
        self:id===seatId,
        current:index===0
      }))
    };
  }

  let element=null, signature="";
  function createElement() {
    const region=document.createElement("aside");
    region.id="refereeInteractionAlert";
    region.className="referee-interaction-alert";
    region.hidden=true;
    region.setAttribute("aria-live","polite");
    region.setAttribute("aria-atomic","true");
    document.body.append(region);
    return region;
  }
  function child(tag,className,text) {
    const node=document.createElement(tag);
    if(className)node.className=className;
    if(text!=null)node.textContent=text;
    return node;
  }
  function update(model, open) {
    if(!model) {
      if(element) {
        element.hidden=true;
        element.replaceChildren();
      }
      signature="";
      return;
    }
    if(!element)element=createElement();
    const key=JSON.stringify(model);
    if(key===signature && !element.hidden)return;
    signature=key;
    element.hidden=false;
    element.dataset.priority=model.now?"now":"upcoming";
    const hadFocus=element.contains(document.activeElement);
    const action=child("button","referee-alert-action");
    action.type="button";
    action.addEventListener("click", open);
    const top=child("div","referee-alert-top");
    top.append(child("span","referee-alert-kicker","Live interaction"),
      child("span","referee-alert-status",model.status));
    const title=child("strong","referee-alert-headline",model.headline);
    const queue=child("div","referee-alert-queue");
    queue.setAttribute("aria-label","Remaining response order");
    for(const row of model.queue) {
      const item=child("div","referee-alert-trainer");
      if(row.current)item.dataset.current="true";
      if(row.self)item.dataset.self="true";
      item.append(child("strong","referee-alert-name",row.name),
        child("span","referee-alert-turn",row.current?"Responding":"Waiting"));
      queue.append(item);
    }
    const footer=child("span","referee-alert-link",model.now?"Open response  →":"Prepare in Live Referee  →");
    action.append(top,title,queue,footer);
    element.replaceChildren(action);
    if (!model.now) {
      const ahead=child("button","buy-button","Pass ahead");
      ahead.type="button";
      ahead.hidden=true;
      ahead.dataset.passAhead="";
      element.append(ahead);
      window.refereeAutoPass?.paintAhead();
    }
    if(hadFocus)action.focus({preventScroll:true});
  }
  return {responseModel,update};
});

(function(root) {
  "use strict";
  let context=null, epoch=0, timer=null, controller=null, loading=false, sending=false;
  let channel="spectators", messages=[], hasOlder=false, before=null, canSend=false, error="";
  const retries={game:null,spectators:null};
  const drafts={game:"",spectators:""};
  const element=id=>document.getElementById(id);
  let conversations=[],contacts=[],creating=false;
  function renderConversations() {
    element("roomChatPrivate").hidden=!context?.userId;
    const chooser=element("roomChatConversation"),recipient=element("roomChatRecipient");
    const recipientValue=recipient.value;
    const options=[{id:"",label:"Choose a private conversation"},...conversations.map(conversation=>{
      const other=conversation.participantIds.find(id=>id!==context?.userId);
      const name=contacts.find(contact=>contact.id===other)?.displayName;
      return {id:conversation.id,label:name ? `${name} (@${other})` : `@${other}`};
    })];
    function populate(select,entries,value) {
      const signature=JSON.stringify(entries);
      if(select.dataset.options!==signature) {
        select.replaceChildren(...entries.map(entry=>{const option=document.createElement("option");option.value=entry.id;option.textContent=entry.label;return option;}));
        select.dataset.options=signature;
      }
      select.value=value;
    }
    populate(chooser,options,channel.startsWith("dm-") ? channel : "");
    populate(recipient,[{id:"",label:"Choose a room member"},...contacts.map(contact=>({id:contact.id,label:`${contact.displayName} (@${contact.id})`}))],recipientValue);
    element("roomChatStartPrivate").disabled=creating || !contacts.length;
  }
  function reset() {
    epoch+=1; controller?.abort(); controller=null;
    clearTimeout(timer); timer=null; loading=false; sending=false;
    context=null; messages=[]; error=""; hasOlder=false; before=null; canSend=false;
    for(const key of Object.keys(retries)) delete retries[key];
    for(const key of Object.keys(drafts)) delete drafts[key];
    channel="spectators";conversations=[];contacts=[];creating=false;
    const panel=element("roomChatPanel");
    if (panel) panel.hidden=true;
    if (element("roomChatMessages")) element("roomChatMessages").replaceChildren();
    if (element("roomChatText")) element("roomChatText").value="";
    if (element("roomChatStatus")) element("roomChatStatus").textContent="";
    if (element("roomChatToggle")) element("roomChatToggle").hidden=true;
    if (element("roomChatPrivate")) {renderConversations();element("roomChatNewPrivate").open=false;}
    element("roomChatToggle")?.setAttribute("aria-expanded","false");
  }
  function setContext(next) {
    if (context?.gameId===next.gameId && context?.userId===next.userId) {context.fetch=next.fetch;return;}
    reset(); context=next.gameId ? next : null;
    element("roomChatToggle").hidden=!context;
  }
  function status() {
    element("roomChatStatus").textContent=error || (loading ? "Updating messages…" : sending ? "Sending…" : "");
    element("roomChatSend").disabled=!canSend || sending || loading;
    element("roomChatText").disabled=!canSend || sending;
    element("roomChatOlder").hidden=!hasOlder;
    element("roomChatOlder").disabled=loading;
    document.querySelectorAll("[data-chat-channel]").forEach(button=>button.setAttribute("aria-pressed",String(button.dataset.chatChannel===channel)));
    element("roomChatAudience").textContent=channel==="game"
      ? "Private · Current Trainer accounts, including replacement players, can read this history."
      : channel==="spectators" ? "Public · Spectators and players can read this conversation."
      : "Private · Only you and this account can read these messages. Trainer replacements do not inherit them.";
    renderConversations();
  }
  function renderMessages(older=false) {
    const list=element("roomChatMessages");
    const previousHeight=list.scrollHeight, previousTop=list.scrollTop;
    const nearBottom=previousHeight-previousTop-list.clientHeight<70;
    list.replaceChildren();
    if (!messages.length) {
      const empty=document.createElement("p"); empty.className="room-chat-empty";
      empty.textContent=error ? "Messages unavailable." : "The room is quiet. Start the conversation."; list.append(empty);
    }
    for (const message of messages) {
      const row=document.createElement("article"); row.className="room-chat-message";
      row.classList.toggle("is-own",message.authorId===context?.userId);
      const heading=document.createElement("header"), name=document.createElement("strong"), time=document.createElement("time"), body=document.createElement("p");
      name.textContent=message.authorName; time.dateTime=message.createdAt;
      time.textContent=new Date(message.createdAt).toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"});
      time.title=new Date(message.createdAt).toLocaleString(); body.textContent=message.text;
      heading.append(name,time); row.append(heading,body); list.append(row);
    }
    if (older) list.scrollTop=previousTop+list.scrollHeight-previousHeight;
    else if (nearBottom) list.scrollTop=list.scrollHeight;
  }
  function schedule() {
    clearTimeout(timer);
    if (context && !element("roomChatPanel").hidden) timer=setTimeout(()=>refresh(),3000);
  }
  async function refresh(older=false) {
    if (!context || element("roomChatPanel").hidden || loading || sending) return;
    if (document.hidden) { schedule(); return; }
    const captured=epoch, selected=channel;
    loading=true; controller=new AbortController(); status();
    const requestController=controller;
    const timeout=setTimeout(()=>requestController.abort(),15000);
    try {
      if (context.userId) {
        const catalogResponse=await context.fetch(`/api/games/${encodeURIComponent(context.gameId)}/chat/conversations`,{signal:requestController.signal});
        const catalog=await catalogResponse.json();
        if(captured!==epoch) return;
        if(!catalogResponse.ok) {
          if([401,403,404].includes(catalogResponse.status)) {messages=[];canSend=false;conversations=[];contacts=[];}
          throw new Error(catalog.error || "Could not load private conversations.");
        }
        conversations=catalog.conversations;contacts=catalog.contacts;
      }
      const query=older && before ? `?before=${before}` : "";
      const response=await context.fetch(`/api/games/${encodeURIComponent(context.gameId)}/chat/${selected}${query}`,{signal:controller.signal});
      const data=await response.json();
      if (captured!==epoch) return;
      if (!response.ok) {
        if ([401,403,404].includes(response.status)) { messages=[];canSend=false;hasOlder=false;before=null; }
        throw new Error(data.error || "Could not load messages.");
      }
      canSend=data.canSend;
      const combined=new Map([...messages,...data.messages].map(message=>[message.id,message]));
      const nextMessages=[...combined.values()].sort((a,b)=>a.sequence-b.sequence);
      const changed=JSON.stringify(nextMessages)!==JSON.stringify(messages);
      messages=nextMessages;
      // A latest-page poll must not replace the cursor for already-loaded history.
      if (older || before===null) {before=data.before;hasOlder=data.hasOlder;}
      const hadError=Boolean(error);
      error=""; if (changed || hadError || !messages.length) renderMessages(older);
    } catch (cause) {
      if (captured===epoch) {error=cause.name==="AbortError" ? "Chat is taking too long to respond. Retrying…" : cause.message;renderMessages();}
    } finally {
      clearTimeout(timeout);
      if (captured===epoch) {loading=false;controller=null;status();schedule();}
    }
  }
  function close(restoreFocus=true) {
    creating=false;
    drafts[channel]=element("roomChatText").value;
    epoch+=1;controller?.abort();controller=null;loading=false;sending=false;
    clearTimeout(timer);element("roomChatPanel").hidden=true;
    element("roomChatToggle").setAttribute("aria-expanded","false");
    if (restoreFocus) element("roomChatToggle").focus();
  }
  function select(next) {
    creating=false;
    drafts[channel]=element("roomChatText").value;
    epoch+=1;controller?.abort();controller=null;loading=false;sending=false;
    channel=next;messages=[];before=null;hasOlder=false;canSend=false;error="";
    element("roomChatText").value=drafts[channel] || "";renderMessages();status();refresh();
  }
  function toggle() {
    if (!context) return;
    if (!element("roomChatPanel").hidden) {close();return;}
    element("roomChatPanel").hidden=false;element("roomChatToggle").setAttribute("aria-expanded","true");
    element("roomChatText").value=drafts[channel] || "";status();refresh();element("roomChatClose").focus();
  }
  async function startPrivate(event) {
    event.preventDefault();
    if(!context?.userId || creating || !element("roomChatRecipient").value) return;
    const captured=epoch;
    creating=true;error="";status();
    const requestController=new AbortController();
    const timeout=setTimeout(()=>requestController.abort(),15000);
    try {
      const response=await context.fetch(`/api/games/${encodeURIComponent(context.gameId)}/chat/conversations`,{method:"POST",signal:requestController.signal,body:JSON.stringify({recipientId:element("roomChatRecipient").value})});
      const data=await response.json();
      if(captured!==epoch) return;
      if(!response.ok) throw new Error(data.error || "Could not start private messages.");
      if(!conversations.some(conversation=>conversation.id===data.conversation.id)) conversations.push(data.conversation);
      creating=false;element("roomChatNewPrivate").open=false;select(data.conversation.id);
    } catch(cause) {if(captured===epoch) error=cause.name==="AbortError" ? "No reply received. Try opening this conversation again." : cause.message;}
    finally {clearTimeout(timeout);if(captured===epoch) {creating=false;status();}}
  }
  async function send(event) {
    event.preventDefault();
    const text=element("roomChatText").value.trim();
    if (!text || !context || !canSend || sending) return;
    const captured=epoch, selected=channel;
    retries[channel]=retries[channel]?.text===text ? retries[channel] : {text,requestId:crypto.randomUUID()};
    const command=retries[channel];
    sending=true;error="";status();
    const requestController=new AbortController();controller=requestController;
    const timeout=setTimeout(()=>requestController.abort(),15000);
    try {
      const response=await context.fetch(`/api/games/${encodeURIComponent(context.gameId)}/chat/${selected}`,{method:"POST",body:JSON.stringify(command),signal:requestController.signal});
      const data=await response.json();
      if (captured!==epoch) return;
      if (!response.ok) {
        if ([401,403,404].includes(response.status)) {messages=[];canSend=false;renderMessages();}
        throw new Error(data.error || "Message was not sent. Your draft is still here.");
      }
      messages=[...new Map([...messages,data.message].map(message=>[message.id,message])).values()].sort((a,b)=>a.sequence-b.sequence);
      drafts[channel]="";element("roomChatText").value="";retries[channel]=null;renderMessages();
    } catch (cause) {if (captured===epoch) error=cause.name==="AbortError" ? "No reply received. Your draft is still here; retrying will not duplicate a saved message." : cause.message;}
    finally {clearTimeout(timeout);if (captured===epoch) {controller=null;sending=false;status();schedule();}}
  }
  document.addEventListener("DOMContentLoaded",()=>{
    element("roomChatToggle").onclick=toggle;
    element("roomChatClose").onclick=()=>close();
    element("roomChatForm").onsubmit=send;
    element("roomChatOlder").onclick=()=>refresh(true);
    element("roomChatRefresh").onclick=()=>refresh();
    element("roomChatConversation").onchange=event=>{if(event.target.value) select(event.target.value);};
    element("roomChatCreatePrivate").onsubmit=startPrivate;
    document.querySelectorAll("[data-chat-channel]").forEach(button=>button.onclick=()=>select(button.dataset.chatChannel));
    element("roomChatPanel").addEventListener("keydown",event=>{if(event.key==="Escape"){event.stopPropagation();close();}});
  });
  root.SagaRoomChatUI=Object.freeze({setContext,reset,refresh});
})(globalThis);

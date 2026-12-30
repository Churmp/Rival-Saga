'use strict';
const bulletinReviews=(()=>{
  const review=SagaBulletinReview;
  let dialog,scope='',sending=false;
  function isHost(){
    const room={members:activeSiteGame()?.members||[],state};
    if(!SagaRoomAuthority.linked(room))return !backendSync.enabled||backendSync.hydrated;
    return connectedUndoRoom()&&!!siteShellState.authenticatedUserId&&
      SagaRoomAuthority.ownerId(room)===siteShellState.authenticatedUserId;
  }
  const context=()=>JSON.stringify([currentBackendGameId(),siteShellState.authenticatedUserId,state.series,state.gym]);
  function add(parent,tag,text,cls=''){
    const el=document.createElement(tag);
    el.textContent=text;el.className=cls;parent.append(el);return el;
  }
  async function decide(playerId,q,decision,note){
    if(sending||!isHost()||context()!==scope)return;
    if(decision==='revoke'&&!await SagaDialog.confirm('Reverse this approval and remove the quest payment?'))return;
    const selection={questId:q.id,values:[decision,q.review.id,note.trim()]};
    sending=true;
    try{
      if(connectedUndoRoom())await sendBulletinCommand('review',playerId,selection);
      else{
        review.apply(state,{command:'review',playerId,...selection},new Date().toISOString(),'local-host');
        saveState();render();
      }
    }catch(error){alert(error.message);}
    finally{sending=false;refresh();}
  }
  function refresh(){
    const button=document.getElementById('questReviews');
    if(!button)return;
    const rows=isHost()?review.queue(state):[];
    button.hidden=!rows.length;
    const pending=rows.filter(row=>row.q.review.status==='pending').length;
    button.textContent=pending?'Quest reviews ('+pending+')':'Quest reviews';
    if(!dialog?.open)return;
    if(!rows.length||scope!==context())return dialog.close();
    const list=dialog.querySelector('.quest-list');
    const scroll=list.scrollTop,focus=document.activeElement;
    const drafts=new Map([...list.querySelectorAll('input')].map(el=>[el.id,el.type==='checkbox'?el.checked:el.value]));
    list.replaceChildren();
    if(!connectedUndoRoom())add(list,'p','Shared device · Pass control to the host to review.','quest-local');
    for(const {q,playerId} of rows){
      const r=q.review,approved=r.status==='approved';
      const player=state.players.find(p=>p.id===playerId);
      const card=add(list,'article','','quest-pick');
      const heading=add(card,'h3',(player?.name||'Trainer')+' · '+q.title);
      add(heading,'small',approved?'Paid':formatMoney(q.reward));
      add(card,'p',q.description);
      add(card,'strong',r.subject);
      if(r.imitation){
        add(card,'p',r.imitation);
        const prior=review.prior(state,playerId).filter(p=>p.id!==r.id);
        if(prior.length){
          const history=add(card,'details','');
          add(history,'summary','Previous imitations ('+prior.length+')');
          for(const p of prior)add(history,'p',p.subject+' · '+p.imitation);
        }
      }
      const note=add(card,'input','');
      note.id='note-'+r.id;note.placeholder='Optional note · visible if sent back';
      note.setAttribute('aria-label','Host feedback');note.maxLength=160;note.value=drafts.get(note.id)||'';
      if(approved){
        if(r.note)add(card,'p',r.note);
        add(card,'button','Reverse approval').onclick=()=>decide(playerId,q,'revoke',note.value);
        continue;
      }
      const label=add(card,'label',review.checks[q.title]);
      const check=add(label,'input','');
      check.type='checkbox';check.id='verify-'+r.id;check.checked=!!drafts.get(check.id);
      const actions=add(card,'div','','inline-actions');
      add(actions,'button','Send back').onclick=()=>decide(playerId,q,'return',note.value);
      const accept=add(actions,'button','Approve & pay','buy-button');
      accept.disabled=!check.checked;
      check.onchange=()=>{accept.disabled=!check.checked;};
      accept.onclick=()=>{if(check.checked)decide(playerId,q,'approve',note.value);};
    }
    if(focus?.id)document.getElementById(focus.id)?.focus({preventScroll:true});
    list.scrollTop=scroll;
  }
  function open(){
    if(!isHost())return;
    if(!dialog){
      dialog=document.createElement('dialog');
      dialog.className='quest-dialog';
      dialog.setAttribute('aria-label','Host quest reviews');
      const head=add(dialog,'header','');
      add(head,'h2','Quest reviews');
      add(head,'button','Close').onclick=()=>dialog.close();
      const list=add(dialog,'div','','quest-list');
      dialog.onclose=()=>list.replaceChildren();
      document.body.append(dialog);
    }
    scope=context();dialog.showModal();refresh();
  }
  return {open,refresh,isHost};
})();

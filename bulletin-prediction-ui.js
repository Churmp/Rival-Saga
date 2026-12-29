'use strict';
const bulletinChoices=(()=>{
  let panel,owner='',timer;
  const model=SagaPredictions;
  const session=()=>currentBulletinSession(activePlayer().id);
  const scope=()=>JSON.stringify([currentBackendGameId(),activePlayer().id,session()?.id]);
  function refresh(){
    if(!panel?.open)return;
    if(owner!==scope()||!currentProfileCanControlPlayer(activePlayer()))return panel.close();
    const old=new Map([...panel.querySelectorAll('input,select')].map(el=>[el.id,el.type==='checkbox'?el.checked:el.value]));
    const focus=document.activeElement?.id;
    const player=activePlayer(),id=player.id,ctx=model.context(state,id);
    const name=pid=>state.players.find(p=>p.id===pid)?.name||'Trainer';
    const slots=pid=>ctx.teams[pid]?.lockedSlots||[];
    const label=pid=>Object.values(ctx.teams).flatMap(t=>t.lockedSlots||[]).find(p=>p.pokemonRecordId===pid);
    const mon=pid=>model.slotName(label(pid)||{})||'Pokémon';
    const container=panel.querySelector('.quest-list');
    const scroll=container.scrollTop;
    container.replaceChildren();
    function add(parent,tag,text,cls=''){
      const el=document.createElement(tag);
      el.className=cls;el.textContent=text;parent.append(el);return el;
    }
    for(const q of session()?.quests||[]){
      const needsReview=SagaBulletinReview.supported(q);
      if(!needsReview&&!Object.hasOwn(model.rules,q.title))continue;
      const form=add(container,'form','','quest-pick');
      form.dataset.prediction=q.id;
      const head=add(form,'h3',q.title);
      add(head,'small',q.paid?'Paid':formatMoney(q.reward));
      add(form,'p',q.description);
      if(q.paid||q.status!=='active')continue;
      if(q.review){
        add(form,'strong',q.review.subject+' · '+(q.review.status==='pending'?'Awaiting host review':'Sent back'));
        if(q.review.note)add(form,'p','Host feedback · '+q.review.note);
        if(q.review.status==='pending')continue;
      }
      if(q.pick){
        const p=q.pick;
        add(form,'strong','Locked · '+(p.names?.join(', ')||p.name&&name(p.opponent)+' / '+p.name||
          p.winner&&name(p.winner)||p.marked&&'Battle Report marks saved'||p.by&&mon(p.by)+' → '+mon(p.target)||name(p.opponent)));
        continue;
      }
      if(q.watch){add(form,'strong','Next roll · '+q.watch.choice);continue;}
      if(q.lastRoll)add(form,'p','Previous pick · '+q.lastRoll.choice+' · Try the next roll');
      for(const c of q.calls||[])add(form,'strong',name(c.opponent)+' · '+mon(c.lead)+' locked');
      let seq=0,submit='Lock prediction',blocked='';
      function field(title,options,kind='text'){
        const node=add(form,'label',title);
        const el=add(node,options?'select':'input','');
        el.id='quest-'+q.id+'-'+(q.challenge?.until||0)+'-'+seq++;
        el.name='pick';el.required=true;
        if(options){
          el.add(new Option('Choose…',''));
          for(const [value,text]of options)el.add(new Option(text,value));
          if(!options.length)blocked='No eligible choices yet.';
        }else{
          el.type=kind;el.maxLength=150;el.autocomplete='off';el.spellcheck=false;
        }
        if(old.has(el.id))el.value=old.get(el.id);
        return el;
      }
      const pokemon=rows=>rows.map(r=>[r.pokemonRecordId,model.slotName(r)]);
      const opponent=()=>field('Opponent',ctx.opponents.map(p=>[p.id,p.name]));
      function dependent(first,title,get){
        const next=field(title,[]);
        blocked='';
        function update(){
          const value=old.get(next.id);
          next.replaceChildren(new Option('Choose…',''));
          for(const [v,t] of get(first.value))next.add(new Option(t,v));
          next.value=value||'';
        }
        first.onchange=update;update();
      }
      switch(q.title){
        case 'Voice Acting':
        case 'Artist':
          field('Your Pokémon',SagaBulletinReview.own(state,id).map(p=>[p.id,p.name]));
          if(q.title==='Voice Acting')field('Describe your imitation');
          submit='Submit for host review';break;
        case 'Ragebait':
        case 'Master Baiter':{
          const first=opponent();
          if(q.title==='Master Baiter')dependent(first,'Second opponent',pid=>ctx.opponents.filter(p=>p.id!==pid).map(p=>[p.id,p.name]));
          submit='Submit for host review';break;
        }
        case model.quiz:{
          const round=q.challenge;
          if(round && round.until>Date.now() && !round.finished){
            const clock=add(form,'strong','','quest-clock');
            clock.dataset.until=round.until;
            for(const [i,num] of round.dex.entries()){
              const input=field('Name '+(i+1));
              const img=add(input.parentElement,'img','','quest-shadow');
              img.src=new URL('assets/dex-artwork/'+num+'.webp',document.baseURI).href;img.alt='Silhouette '+(i+1);
            }
            submit='Check answers';
          }else{
            if(round)add(form,'strong',round.finished?round.correct+' of 5 correct':'Time expired');
            submit='Start 30 seconds';
          }
          break;
        }
        case 'Hard Read':field('Next wheel · exact result label');break;
        case 'Wild Hunch':field('Next encounter · type',model.types.map(t=>[t,t]));break;
        case 'Scout Report':
          if(!ctx.before){blocked='Team Preview has begun.';break;}
          opponent();field('Predicted species');break;
        case 'Locked-In':
          if(!ctx.before||ctx.teams[id]?.locked||ctx.step!=='teamPreparation'&&currentPhase()!=='action'){
            blocked='Reveal during Actions or Team Building, before submission.';break;
          }
          add(form,'p','Your choices will be public. They must match the entire locked team.');
          for(const p of ctx.roster){
            const box=field(p.name,null,'checkbox');
            box.value=p.id;box.required=false;box.checked=old.get(box.id)??ctx.teams[id]?.selected?.includes(p.id)??false;
          }
          submit='Reveal my team';break;
        case 'Bookie':
        case 'Guts & Glory':
        case 'Opening Read':{
          const book=q.title==='Bookie',own=q.title==='Guts & Glory';
          const matches=ctx.upcoming.filter(b=>[b.player1Id,b.player2Id].includes(id)!==book&&!q.calls?.some(c=>c.battle===b.id));
          if(!matches.length){blocked='Available for unstarted scheduled battles at Preview or Rival Battles.';break;}
          const battle=field('Matchup',matches.map(b=>[b.id,name(b.player1Id)+' vs '+name(b.player2Id)]));
          dependent(battle,book?'Winner':own?'Your lead':'Opposing lead',bid=>{
            const b=matches.find(r=>r.id===bid);
            if(!b)return [];
            if(book)return [b.player1Id,b.player2Id].map(p=>[p,name(p)]);
            return pokemon(slots(own?id:b.player1Id===id?b.player2Id:b.player1Id));
          });
          if(own)submit='Declare lead';
          break;
        }
        default:
          if(!ctx.preview){blocked='Available at Team Preview.';break;}
          if(q.title==='Bounty Hunter'){opponent();submit='Declare target';}
          if(q.title==='Called Shot'){
            const who=opponent();
            field('Your attacker',pokemon(slots(id)));
            dependent(who,'Revealed target',pid=>pokemon(slots(pid)));
          }
          if(q.title==='Most Wanted'){
            const targets=(currentPrivateGameplayView()?.battleReports||[]).filter(r=>r.playerId===id).flatMap(r=>r.targets);
            for(const p of ctx.opponents)field(p.name,[...new Map(targets.filter(t=>t.ownerPlayerId===p.id).map(t=>[t.pokemonRecordId,t.species]))]);
            if(blocked)blocked='Receive a Ranger Battle Report for every opponent first.';
            submit='Lock marks';
          }
      }
      if(blocked){add(form,'p',blocked);continue;}
      const button=add(form,'button',submit,'buy-button');
      form.onsubmit=async event=>{
        event.preventDefault();
        if(button.disabled||owner!==scope()||!requirePrivatePrepAccess(player,'Bulletin Board'))return;
        const selection={questId:q.id,values:new FormData(form).getAll('pick').map(x=>x.trim())};
        button.disabled=true;
        try{
          if(connectedUndoRoom())await sendBulletinCommand(needsReview?'submit-review':'predict',id,selection);
          else{
            if(q.title===model.quiz)await ensurePokemonBuildDataLoaded({renderOnLoad:false});
            if(owner!==scope()||!currentProfileCanControlPlayer(player))return;
            if(needsReview)SagaBulletinReview.apply(state,{command:'submit-review',playerId:id,...selection},new Date().toISOString(),'local-trainer');
            else model.apply({state},{playerId:id,...selection},new Date().toISOString());
            saveState();render();
          }
        }catch(error){alert(error.message);}
        finally{button.disabled=false;refresh();}
      };
    }
    if(focus)document.getElementById(focus)?.focus({preventScroll:true});
    container.scrollTop=scroll;
    tick();
  }
  function tick(){
    const clock=panel?.querySelector('[data-until]');
    if(!clock)return;
    const seconds=Math.ceil((Number(clock.dataset.until)-Date.now())/1000);
    if(seconds<=0)return refresh();
    clock.textContent=seconds+' seconds left';
  }
  function open(){
    if(!requirePrivatePrepAccess(activePlayer(),'Bulletin Board')||!session()?.confirmed)return;
    if(!panel){
      panel=document.createElement('dialog');
      panel.className='quest-dialog';
      panel.setAttribute('aria-label','Bulletin Board quests');
      panel.innerHTML='<header><h2>Quest choices</h2><button type="button">Close</button></header><div class="quest-list"></div>';
      document.body.append(panel);
      panel.querySelector('button').onclick=()=>panel.close();
      panel.onclose=()=>{clearInterval(timer);panel.querySelector('.quest-list').replaceChildren();};
    }
    owner=scope();
    panel.showModal();refresh();
    timer=setInterval(tick,250);
  }
  return {open,refresh};
})();

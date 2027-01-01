(function (root) {
  'use strict';
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  // Original line emblems share one view box across the wheel, landing and odds.
  const marks={
    training:'M3 9v6m3-9v12M3 12h18M18 6v12m3-9v6M9 5l3-3 3 3',
    discovery:'M12 2v2m0 16v2M2 12h2m16 0h2M12 3a9 9 0 1 0 .01 0M16.5 7.5l-3 6-6 3 3-6z',
    mastery:'M3 18h18M5 15L2 6l6 4 4-7 4 7 6-4-3 9zM12 11v1',
    token:'M12 2a10 10 0 1 0 .01 0M12 5l2 5 4 2-4 2-2 5-2-5-4-2 4-2z',
    city:'M2 21h20M4 21V10h5v11m0 0V5l6-3v19m0-12h5v12M12 8v2m0 3v2',
    identity:'M3 5q9 4 18 0v7q-2 7-9 9-7-2-9-9zM6 10l3 2m9-2-3 2M10 16h4',
    sanctuary:'M12 2l8 3v6q0 7-8 11-8-4-8-11V5zM12 7v9m-4-5h8',
    control:'M12 2v4m0 12v4M2 12h4m12 0h4M12 4a8 8 0 1 0 .01 0M12 10a2 2 0 1 0 .01 0',
    roster:'M12 3a3 3 0 1 0 .01 0M6 20v-2a6 6 0 0 1 12 0v2zM5 6a3 3 0 0 0 0 6m14 0a3 3 0 0 0 0-6M2 19v-2l2-2m18 4v-2l-2-2',
    format:'M12 2l10 5-10 5L2 7zM2 12l10 5 10-5M2 17l10 5 10-5',
    risk:'M5 3h14l2 2v14l-2 2H5l-2-2V5zM8 7v2m8 6v2m-4-6v2m4-6v2m-8 6v2',
    chaos:'M13 2L4 14h7l-1 8 10-13h-8zM3 5l2 2m14 10 2 2',
    momentum:'M14 2 4 14h7l-1 8 10-13h-7z',
    league:'M3 20h18M6 20V9l6-6 6 6v11M10 20v-8l2-2 2 2v8'
  };
  function emblem(id){
    return '<svg class="vr-emblem" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="'+(marks[id]||marks.league)+'"/></svg>';
  }
  const duration = 5100;
  const seen = new Set();
  function paintWheel(theater,spin,icon) {
    const pool=spin.pool.filter(p=>Number(p.weight)>0),total=pool.reduce((n,p)=>n+p.weight,0);
    let offset=0,angle=0;const stops=[],labels=[];
    for(const [i,row] of pool.entries()){
      const start=offset/total*360;offset+=row.weight;const end=offset/total*360,mid=(start+end)/2;
      if(row.id===spin.selectedId)angle=mid;
      const fill=spin.stage==='gate'&&marks[row.id]?'color-mix(in srgb,var(--vr-'+row.id+') 32%,var(--surface))':'var(--vr-wedge-'+i%3+')';
      stops.push(fill+' '+start+'deg '+end+'deg');
      labels.push(`<span class="vr-wheel-label" style="--angle:${mid}deg"><span>${spin.stage==='gate'?emblem(row.id):''}${esc(row.name)}</span></span>`);
    }
    theater.innerHTML=pool.length?`<div class="vr-wheel-scene"><div class="vr-wheel-pointer" aria-hidden="true"></div><div class="vr-wheel-rim"><div class="vr-wheel-disc" aria-hidden="true" style="background:conic-gradient(${stops.join(',')});transform:rotate(${-angle}deg)">${labels.join('')}</div><div class="vr-wheel-hub" aria-hidden="true">${emblem(icon)}</div></div></div>`:'';
    // Orient labels relative to the final wheel angle without changing the landing.
    theater.querySelectorAll('.vr-wheel-label').forEach(label=>{
      const finalAngle=(parseFloat(label.style.getPropertyValue('--angle'))-angle+360)%360;
      if(finalAngle>180.01)label.classList.add('vr-flip');
    });
    return {angle,canSpin:pool.length>1&&!spin.chosen&&!spin.preview};
  }
  function rotateWheel(theater,angle){
    return theater.querySelector('.vr-wheel-disc').animate([{transform:'rotate(0deg)'},{transform:`rotate(${2160-angle}deg)`}],{duration,easing:'cubic-bezier(.12,.68,.12,1)',fill:'forwards'});
  }
  function clearMomentum(panel){
    panel.momentumAnimation?.cancel();
    panel.momentumAnimation=null;
    panel.momentumStage?.querySelector('.vr-momentum')?.remove();
    delete panel.momentumStage;
  }
  function showMomentum(panel,wheel){
    const main=panel.closest('.vr-main'),stage=main?.querySelector('.vr-stage');
    if(!stage)return;
    clearMomentum(panel);
    panel.momentumStage=main;
    const theater=document.createElement('section');
    theater.className='vr-theater vr-momentum';
    theater.setAttribute('aria-label','Momentum Wheel');
    stage.append(theater);
    const pool=wheel.slices.map(name=>({name,id:name,weight:1}));
    const result=wheel.luckyComparison?.[1]||wheel.outcome?.name.split(' · ')[0];
    const {angle}=paintWheel(theater,{pool,selectedId:result},'momentum');
    const claim=panel.querySelector('.vr-claim');
    const controls=document.createElement('div');
    controls.className='vr-spin-tools';
    panel.append(controls);
    const screen=main.querySelector('.vr-screen');
    screen.scrollTop=0;
    const reduce=root.matchMedia('(prefers-reduced-motion: reduce)');
    function finish(){
      panel.momentumAnimation?.cancel();
      panel.momentumAnimation=null;
      theater.classList.remove('is-spinning');
      claim.hidden=false;
      controls.innerHTML=result&&!reduce.matches?'<button type="button" class="secondary-button" data-momentum-replay>Replay spin</button>':'';
      controls.querySelector('button')?.addEventListener('click',play);
    }
    function play(){
      if(reduce.matches||claim.querySelector('form[aria-busy]'))return;
      claim.hidden=true;
      theater.classList.add('is-spinning');
      controls.innerHTML='<p role="status">Spinning for your reward…</p><button type="button" class="secondary-button" data-momentum-skip>Skip animation</button>';
      controls.querySelector('button').onclick=finish;
      screen.scrollTop=0;
      panel.momentumAnimation=rotateWheel(theater,angle);
      panel.momentumAnimation.onfinish=finish;
    }
    const requested=panel.momentumSpin===wheel.entitlementId;
    if(!wheel.blocked)delete panel.momentumSpin;
    finish();
    if(requested&&result&&!wheel.blocked&&!wheel.completed)play();
  }
  function mount(container, state, playerId, options, refresh) {
    const workspace = document.createElement('div'); workspace.className = 'vr-workspace';
    const main = document.createElement('main'); main.className = 'vr-main';
    const stage = document.createElement('div'); stage.className = 'vr-stage';
    const screen = document.createElement('section'); screen.className = 'vr-screen';
    screen.setAttribute('aria-label','Victory Road decisions');
    const reveal = document.createElement('div'); reveal.className = 'vr-reveal';
    const theater = document.createElement('section'); theater.className = 'vr-theater'; theater.setAttribute('aria-label','Victory Road wheel');
    const guidance = document.createElement('section');guidance.className='vr-next-step';guidance.setAttribute('aria-label','Your next step');
    const own = document.createElement('div'); own.className = 'vr-own-decisions';
    const side = document.createElement('aside'); side.className = 'vr-sidebar';
    container.querySelector('.victory-road-path').replaceChildren(...['Gate','Reward','Collect'].map((label,i)=>{
      const li=document.createElement('li');li.textContent=`0${i+1} ${label}`;return li;
    }));
    stage.append(theater);
    screen.append(container.querySelector('.victory-road-path'),reveal,guidance,own);
    main.append(stage,screen);
    for (const node of [...container.children]) if(node.matches('.victory-road-toolbar,[data-vr-spins],[data-vr-training],[data-vr-discovery],[data-vr-route-choices],[data-vr-missing-piece],[data-vr-pokemon],[data-vr-claims]'))own.append(node);
    workspace.append(main,side);container.querySelector('.victory-road-explorer').before(workspace);
    const toolbar=own.querySelector('.victory-road-toolbar');if(toolbar)own.append(toolbar);
    if(options.qaSeats?.length){
      const demo=document.createElement('div');demo.className='vr-demo';
      demo.innerHTML='<span>DEMO</span><label>Testing as <select aria-label="Victory Road test Trainer">'+options.qaSeats.map(p=>`<option value="${esc(p.id)}" ${p.id===playerId?'selected':''}>${esc(p.name)}</option>`).join('')+'</select></label>';
      container.querySelector('.victory-road-hero').append(demo);
      demo.querySelector('select').onchange=e=>options.onQaSeat?.(e.target.value);
    }
    const explorer=container.querySelector('.victory-road-explorer');
    explorer.open=false;
    screen.prepend(explorer);
    const intro=container.querySelector('.victory-road-intro');intro.textContent='Watch the league spin. Plan your reward.';
    let info=null, publicStage=null, watchId='', animation=null, timer=null, disposed=false, displayed='', requestPending=false;
    let animateNext=false, refreshVersion=-1, sideMarkup='';
    const parade=document.createElement('section');
    parade.className='vr-order';
    parade.hidden=true;
    parade.setAttribute('aria-label','Victory Road turn order');
    workspace.before(parade);
    const landscapes={
      training:'motostoke',discovery:'area-zero',mastery:'sky-pillar',token:'nimbasa-city',
      city:'castelia-city',identity:'lumiose-prism-sunset',sanctuary:'sootopolis',control:'whirl-islands',
      roster:'akala-island-resort',format:'ecruteak-city',risk:'ballonlea',chaos:'ultra-space'
    };
    const vista=document.createElement('div');
    vista.className='vr-vista';
    vista.setAttribute('aria-hidden','true');
    vista.innerHTML='<div class="vr-horizon"></div><div class="vr-motes"></div>';
    container.prepend(vista);
    const horizon=vista.firstElementChild;
    let backdrop='';
    function lightGate(gate){
      const scene=landscapes[gate]||'coronet-peak';
      if(!active()||!container.classList.contains('vr-live')||scene===backdrop)return;
      backdrop=scene;
      const asset=root.SagaTrainerBackgrounds?.resolve(scene);
      if(!asset)return;
      const img=new Image();
      img.alt='';
      img.onload=()=>{
        if(disposed||backdrop!==scene)return;
        horizon.append(img);
        while(horizon.childElementCount>2)horizon.firstElementChild.remove();
        if(horizon.childElementCount===2){
          const previous=img.previousElementSibling;
          img.onanimationend=()=>previous.remove();
        }
      };
      img.src=asset.image;
    }
    const league=document.createElement('div');
    league.className='vr-league';
    league.id='vrLeague';
    league.setAttribute('popover','auto');
    league.innerHTML='<header><strong>League &amp; rewards</strong><button type="button" popovertarget="vrLeague" popovertargetaction="hide" aria-label="Close league">Close</button></header>';
    container.append(league);
    const refreshButton=toolbar?.querySelector('[data-vr-saved]');
    const badge=document.createElement('div');
    badge.className='vr-collect-sigil';
    stage.append(badge);
    league.addEventListener('click',e=>{
      if(e.target.closest('[data-vr-watch],[data-vr-open-referee],[data-vr-find-shiny]'))league.hidePopover();
    });
    const hero=container.querySelector('.victory-road-hero');
    const menus=document.createElement('nav');
    menus.className='vr-menus';
    menus.innerHTML='<button type="button" data-vr-prepare>Gate odds</button><button type="button" popovertarget="vrLeague">League &amp; rewards</button>';
    hero.append(menus);
    menus.querySelector('[data-vr-prepare]').onclick=()=>{
      const odds=container.querySelector('.victory-road-explorer');
      odds.open=!odds.open;
      screen.scrollTop=0;
      if(odds.open)odds.querySelector('summary').focus({preventScroll:true});
    };
    let following='',manualView=false,orderMarkup='';
    function showOrder(queue,leader){
      parade.hidden=!queue;
      container.classList.add('vr-live');
      if(side.parentElement!==league)league.append(side);
      if(refreshButton && !league.contains(refreshButton))league.append(refreshButton);
      if(!backdrop)lightGate('league');
      if(!queue)return;
      const next=publicStage.players.find(p=>p.playerId===queue[1]);
      const caption=leader?(leader.playerId===playerId && options.canStart?leader.name+' (you)':leader.name):'All rolls complete';
      const detail=next?'Up next · '+next.name:leader?'Final Trainer':'Check remaining rewards before Shopping.';
      const host=options.hostTools?.(leader);
      const markup=`<div class="vr-spotlight"><div aria-live="polite"><span class="eyebrow">${leader?"Now playing":"Victory Road"}</span><h3>${esc(caption)}</h3></div>
        <strong>${esc(detail)}</strong></div>
        ${host?'<div class="vr-host-turn"><b>Host controls</b>'+host+'</div>':''}`;
      if(orderMarkup===markup)return;
      orderMarkup=markup;
      parade.innerHTML=markup;
      const seat=parade.querySelector('[data-vr-seat]');
      if(seat)seat.onclick=()=>options.onTurnSeat(seat.dataset.vrSeat);
    }
    const completedOpen=new Map();
    const active=()=>!disposed&&container.isConnected&&(!options.isVisible||options.isVisible());
    function cancel(){if(animation){animation.cancel();animation=null;}own.inert=false;theater.classList.remove('is-spinning');}
    function remember(key){seen.add(key);try{sessionStorage.setItem('vr-spin:'+options.gameId+':'+key,'seen');}catch{}}
    function wasSeen(key){try{return seen.has(key)||sessionStorage.getItem('vr-spin:'+options.gameId+':'+key)==='seen';}catch{return seen.has(key);}}
    function stageAction(spin){
      const note=reveal.querySelector('.vr-spin-result small');
      if(note && spin && !watchId && !animation){
        note.textContent=spin.accepted?'Result confirmed.':'Your result is saved.';
        const detail=reveal.querySelector('.vr-spin-result p');
        if(detail && spin.stage==='gate' && spin.accepted)detail.textContent='Next, reveal the reward inside this Gate.';
      }
      if(watchId||!spin||animation||theater.hidden||!options.canStart)return;
      const card=[...own.querySelectorAll('[data-vr-spins] > .vr-claim')].find(row=>row.dataset.vrRoll===spin.rollId&&!row.hidden);
      if(!card)return;
      const primary=card.querySelector('[data-vr-command="accept-spin"],[data-vr-command="draw-reward"],[data-vr-command="prepare-token-wheel"]');
      if(primary)primary.dataset.vrContinue='';
    }
    function wheel(spin, play, delay=0) {
      cancel();
      const watcher=publicStage?.players.find(p=>p.playerId===watchId);
      const name=watcher?.name||(state.players||[]).find(p=>p.id===playerId)?.name||'Trainer';
      const gate=root.VictoryRoadCatalog.gates.find(g=>g.name===spin.gateName || (spin.stage==='gate'&&g.id===spin.selectedId));
      const icon=gate?.id||'league';
      const {angle,canSpin}=paintWheel(theater,spin,icon);
      const concealed=spin.stage==='gate'&&play&&canSpin&&!root.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if(!concealed)lightGate(icon);
      theater.dataset.gate=icon;
      theater.classList.remove('is-spinning');
      reveal.classList.toggle('is-preview',Boolean(spin.preview));
      reveal.hidden=false;
      theater.hidden=false;
      theater.dataset.spinKey=spin.key;
      reveal.innerHTML=`<div class="vr-spin-caption"><span class="eyebrow">${watchId?'WATCHING':'YOUR '+(spin.stage==='gate'?'GATE':'REWARD')+' WHEEL'}</span><strong>${esc(name)}</strong>${watchId?'<button type="button" class="secondary-button" data-vr-back>My overview</button>':''}</div>
        <div class="vr-spin-result" role="status"><span class="eyebrow">${spin.chosen?'CHOSEN GATE':'LANDED ON'}</span><h3>${esc(spin.name)}</h3><small>${watchId?'This Trainer makes their own choices.':'Your result is saved.'}</small></div>
        <div class="vr-spin-tools">${canSpin?'<button type="button" class="secondary-button" data-vr-replay>Replay spin</button>':''}</div>`;
      const caption=reveal.querySelector('.vr-spin-caption');
      const sigil=document.createElement('div');
      sigil.className='vr-sigil';
      sigil.innerHTML=emblem(concealed?'league':icon);
      caption.prepend(sigil);
      if(spin.preview){
        reveal.querySelector('[data-vr-back]')?.remove();
        reveal.querySelector('.vr-spin-result').innerHTML='<span class="eyebrow">Gate selection</span><h3>'+esc(spin.name)+'</h3><small>'+esc(spin.detail)+'</small>';
        if(spin.button)reveal.querySelector('.vr-spin-tools').append(spin.button);
        return;
      }
      reveal.querySelector('[data-vr-back]')?.addEventListener('click',()=>{manualView=true;watchId='';displayed='';cancel();draw();});
      reveal.querySelector('[data-vr-replay]')?.addEventListener('click',()=>wheel(spin,true));
      const result=reveal.querySelector('.vr-spin-result'),tools=reveal.querySelector('.vr-spin-tools');
      const describe=()=>{
        const slice=gate?.slices.find(s=>s.name===spin.name || s.id===spin.selectedId);
        const copy=spin.stage==='slice'?slice?.description:watchId?'The Trainer chooses how to proceed.':'Confirm this Gate to reveal its reward.';
        if(!copy)return;
        const description=document.createElement('p');
        description.textContent=copy.charAt(0).toUpperCase()+copy.slice(1);
        result.append(description);
      };
      describe();
      const finish=()=>{cancel();lightGate(icon);theater.dataset.gate=icon;
        sigil.innerHTML=emblem(icon);
        theater.querySelector('.vr-wheel-hub').innerHTML=emblem(icon);theater.classList.remove('is-spinning');result.innerHTML=`<span class="eyebrow">LANDED ON</span><h3>${esc(spin.name)}</h3><small>${watchId?'Waiting for their next decision.':'Your result is saved.'}</small>`;describe();tools.innerHTML=canSpin?'<button type="button" class="secondary-button" data-vr-replay>Replay spin</button>':'';tools.querySelector('button')?.addEventListener('click',()=>wheel(spin,true));stageAction(spin);theater.querySelector('.vr-wheel-disc')?.style.setProperty('transform',`rotate(${-angle}deg)`);};
      if(play&&canSpin&&!root.matchMedia('(prefers-reduced-motion: reduce)').matches){
        if(spin.stage==='gate'){
          theater.dataset.gate='league';
          theater.querySelector('.vr-wheel-hub').innerHTML=emblem('league');
        }
        remember(spin.key);theater.classList.add('is-spinning');own.inert=true;
        result.innerHTML='<span class="eyebrow">THE WHEEL IS SPINNING</span><h3>Here we go…</h3><small>The league can watch this spin.</small>';
        tools.innerHTML='<button type="button" class="secondary-button" data-vr-skip>Skip animation</button>';
        tools.querySelector('button').onclick=finish;
        animation=rotateWheel(theater,angle);
        if(delay>0)animation.currentTime=Math.min(delay,duration);
        animation.onfinish=finish;
      }
    }
    function draw(){
      if(disposed)return;
      const start=container.querySelector('[data-vr-start]');
      if(start && reveal.contains(start))toolbar.prepend(start);
      const queue=publicStage?.queue;
      const leader=publicStage?.players.find(p=>p.playerId===queue?.[0]);
      const waiting=Boolean(leader && (leader.playerId!==playerId || options.spectating));
      const turn=leader?.playerId||'';
      if(turn!==following){lightGate('league');following=turn;manualView=false;watchId='';cancel();displayed='';}
      if(!manualView)watchId=waiting && leader.spin?turn:'';
      showOrder(queue,leader);
      const rolls=(info?.rolls||[]).filter(r=>r.resultId===info.qualification.resultId);
      const extras=(info?.entitlements||[]).filter(e=>e.source==='extra'&&e.status==='earned'&&!rolls.some(r=>r.id===e.id)).length;
      const base=rolls.find(r=>r.source==='base');
      const path=info?.championPaths?.find(p=>p.pending);
      const response=path?.busy||info?.spinChoices?.some(s=>s.status==='responding');
      const pending=rolls.some(r=>r.rewardStatus!=='completed'||r.shinyStatus==='pending'||r.tokenQueue?.remaining>0||r.tokenQueue?.activeRollId)||Boolean(info?.perkRewardOffers?.length);
      const shinyPending=rolls.some(r=>r.rewardStatus==='completed'&&r.shinyStatus==='pending');
      const choice=info?.spinChoices?.find(s=>s.status==='decision'||s.needsTarget);
      const drawReady=info?.spinChoices?.some(s=>s.stage==='gate'&&s.status==='accepted'&&s.canDraw);
      const done=Boolean(info&&(rolls.length||info.qualification.forfeitedBase)&&!pending&&!extras);
      let title='Loading your saved rewards…',detail='',referee=false,step=0;
      if(info){
        if(response){title='Responses are in progress';detail='Use the Live Referee to respond or follow the next player’s decision.';referee=true;step=1;}
        else if(path){title='Champion’s Path';detail=!path.gates?'Waiting for the Trainer’s private choice.':path.comparison?'Keep one Lucky Break result.':path.ready?'Choose one landing to resolve.':'Review both paths before revealing the rewards.';step=path.ready?1:0;}
        else if(choice){title=choice.needsTarget?'Choose the result to replace':choice.stage==='gate'?'Choose your Gate result':'Choose your reward result';detail='Your roll is saved. Review it before continuing.';step=choice.stage==='gate'?0:1;}
        else if(drawReady){title='Discover your reward';detail='Your Gate is saved. Spin its reward wheel.';step=1;}
        else if(shinyPending){title='Choose your Shiny bonus';detail='Your reward is collected. Select an eligible Pokémon for its cosmetic bonus.';step=2;}
        else if(pending){title='Finish your reward';detail='Confirm your choices to collect.';step=base?.gateAcceptedAt?2:0;}
        else if(extras){title='Your next roll is ready';detail='Start your remaining extra roll.';}
        else if(done){title='Your Victory Road is complete';detail='Your rewards are saved. Follow the Live Referee for the league’s next step.';referee=true;step=2;}
        else if(info.qualification.ready){title='Your next advantage awaits';detail='Start your roll to discover your Gate.';}
        else{title='Waiting for Battle Results';detail=info.qualification.reason||'Your rewards appear when the Gym’s results are finalized.';}
      }
      if(waiting && !response){
        referee=false;
        title=leader.name+' is up';
        detail=options.spectating?'Follow the live spin. Only the acting Trainer can make choices.':queue.includes(playerId)?'Review your team or explore the Gates while you wait. Your turn opens automatically.':'Your rolls are complete. Watch the remaining Trainers.';
        step=leader.spin?.stage==='slice'?1:0;
      }
      const guidanceMarkup=`<div><strong>${esc(title)}</strong><p>${esc(detail)}</p></div>${referee?'<button type="button" class="secondary-button" data-vr-next-referee>Open Live Referee</button>':''}`;
      if(guidance.innerHTML!==guidanceMarkup)guidance.innerHTML=guidanceMarkup;
      guidance.classList.toggle('is-complete',done);guidance.hidden=Boolean(watchId)&&!waiting;
      const nextReferee=guidance.querySelector('button');if(nextReferee)nextReferee.onclick=()=>options.onReferee?.();
      container.querySelectorAll('.victory-road-path li').forEach((li,index)=>{li.classList.toggle('is-complete',done||index<step);if(index===step&&!done)li.setAttribute('aria-current','step');else li.removeAttribute('aria-current');});
      const baseStatus=!info?'Loading saved progress…':info.qualification.forfeitedBase?'Forfeited':base?.rewardStatus==='completed'?(base.shinyStatus==='pending'?'Reward collected · Shiny pending':'Collected'):base?'In progress':waiting?'Waiting for your turn':info.qualification.ready?'Ready to roll':'Waiting for results';
      const standing=p=>{
        const index=queue?.indexOf(p.playerId);
        const turn=index===0?'On stage':index===1?'Next':index>1?'Waiting':p.status;
        const prize=p.status==='Done'&&p.spin?' &middot; '+esc(p.spin.name):'';
        const watch=p.spin&&p.playerId!==playerId?`<button type="button" data-vr-watch="${esc(p.playerId)}" aria-label="Watch ${esc(p.name)}">Watch</button>`:'';
        return `<li ${index===0?'aria-current="step"':''}><span class="vr-avatar">${p.placement?'#'+esc(p.placement):esc(p.name.slice(0,1))}</span><div><strong>${esc(p.name)}${p.playerId===playerId?' (you)':''}</strong><small>${esc(turn)}${prize}</small></div>${watch}</li>`;
      };
      const markup=`<section><h3>Your rewards</h3><div class="vr-queue-row"><strong>Gym reward</strong><small>${baseStatus}</small></div><div class="vr-queue-row"><strong>Extra rolls</strong><small>${extras} waiting</small></div>${container.querySelector('[data-vr-command="choose-shiny"]')?'<button type="button" class="secondary-button" data-vr-find-shiny>Choose your Shiny</button>':''}</section>
        <section><h3>League order</h3><ul>${(publicStage?.players||[]).map(standing).join('')}</ul></section>
        <details data-vr-receipts><summary>Collected this Gym</summary>${rolls.filter(r=>r.rewardStatus==='completed').map(r=>`<p>${esc(root.VictoryRoadCatalog.gates.find(g=>g.id===r.gateId)?.slices.find(s=>s.id===r.sliceId)?.name||'Reward collected')}</p>`).join('')||'<p>No rewards collected yet.</p>'}</details>
        <button type="button" class="secondary-button" data-vr-open-referee>Open Live Referee</button><p class="vr-stage-error" role="status"></p>`;
      if(markup!==sideMarkup){
        const open=side.querySelector('[data-vr-receipts]')?.open;
        const focused=side.contains(document.activeElement)?document.activeElement:null;
        const watchFocus=focused?.dataset?.vrWatch,refFocus=focused?.hasAttribute('data-vr-open-referee'),receiptFocus=focused?.tagName==='SUMMARY';
        side.innerHTML=markup;sideMarkup=markup;
        if(open)side.querySelector('[data-vr-receipts]').open=true;
        const restore=watchFocus?[...side.querySelectorAll('[data-vr-watch]')].find(b=>b.dataset.vrWatch===watchFocus):refFocus?side.querySelector('[data-vr-open-referee]'):receiptFocus?side.querySelector('summary'):null;
        restore?.focus({preventScroll:true});
      }
      side.querySelector('[data-vr-open-referee]').onclick=()=>options.onReferee?.();
      const shiny=side.querySelector('[data-vr-find-shiny]');if(shiny)shiny.onclick=()=>container.querySelector('[data-vr-command="choose-shiny"]')?.closest('.vr-claim')?.scrollIntoView({block:'center',behavior:root.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});
      side.querySelectorAll('[data-vr-watch]').forEach(b=>b.onclick=()=>{manualView=b.dataset.vrWatch!==following;watchId=b.dataset.vrWatch;displayed='';cancel();draw();});
      own.hidden=Boolean(watchId)&&!own.querySelector('[data-event-gate]');
      const extra=own.querySelector('[data-vr-extra]');
      if(extra)extra.hidden=waiting;
      const row=publicStage?.players.find(p=>p.playerId===(watchId||playerId)),spin=row?.spin;
      const current=info?.spinChoices?.find(s=>s.rollId===spin?.rollId);
      const show=watchId||current&&['gate','slice'].includes(current.stage)&&(current.stage==='gate'||current.status!=='accepted');
      const gateChoice=info?.eventGateChoice || state.victoryRoadChoice;
      const preview=!info?.championPaths?.some(p=>p.pending) && leader && !leader.spin && !watchId && !(gateChoice && gateChoice.resultId===info?.qualification.resultId) && leader.placement;
      if(!queue && !info?.qualification.ready && !rolls.length && !spin && !path && !choice && !response){
        const placement=Number(container.dataset.placement)||1;
        const key='standby-'+placement;
        if(displayed!==key){
          cancel();
          displayed=key;
          const pool=root.VictoryRoadRuntime.gatePool(placement,state).map(row=>({...row,name:row.name.replace(/ Gate$/,'')}));
          wheel({stage:'gate',key,preview:true,pool,name:'Gate preview',
            detail:'Showing placement #'+placement+'. Spins unlock after battle results and payouts.'},false);
        }
      }else if(preview){
        displayed='';
        const pool=root.VictoryRoadRuntime.gatePool(leader.placement,state).map(row=>({...row,name:row.name.replace(/ Gate$/,'')}));
        const mine=leader.playerId===playerId && options.canStart;
        if(!mine)watchId=leader.playerId;
        wheel({stage:'gate',key:'preview',preview:true,pool,button:mine?start:null,
          name:mine?'Spin for your Gate':leader.name+' is up',
          detail:mine?'Placement #'+leader.placement+' opens '+pool.length+' Gates.':'Waiting for the Gate spin.'},false);
      }else if(spin&&show){
        const key=(watchId||playerId)+':'+spin.key;
        if(displayed!==key){
          displayed=key;const age=Date.now()-Date.parse(spin.at),fresh=Number.isFinite(age)&&age>=0&&age<duration;
          const play=active()&&!wasSeen(spin.key)&&(animateNext||fresh)&&!spin.accepted;
          wheel(spin,play,animateNext?0:Math.max(0,age));remember(spin.key);animateNext=false;
        }
      }else{
        cancel();displayed='';
        theater.hidden=reveal.hidden=true;
        theater.replaceChildren();
        reveal.replaceChildren();
      }
      if(theater.hidden || !theater.firstElementChild){
        const gate=root.VictoryRoadCatalog.gates.find(g=>g.name===spin?.gateName);
        const icon=gate?.id||'league';
        lightGate(icon);
        if(badge.dataset.icon!==icon){
          badge.dataset.icon=icon;
          badge.innerHTML=emblem(icon)+'<small>'+esc(gate?.name||'Victory Road')+'</small>';
        }
      }
      const scene=JSON.stringify([turn,displayed,step,title,choice?.rollId,choice?.stage,shinyPending,extras]);
      if(screen.dataset.scene!==scene && !screen.querySelector('.victory-road-explorer[open]')){
        screen.dataset.scene=scene;
        screen.scrollTop=0;
      }
      if(info){
        if(start)start.hidden=waiting||!info.qualification.ready||info.qualification.forfeitedBase||rolls.some(r=>r.source==='base');
        // Keep the original nodes and delegated handlers inside their source panel.
        for(const card of own.querySelectorAll('.vr-claim')){
          const id=card.dataset.vrRoll||card.dataset.trainingRoll||card.dataset.discoveryRoll;
          const roll=rolls.find(r=>r.id===id),complete=Boolean(roll&&roll.rewardStatus==='completed'&&(card.dataset.trainingRoll||roll.shinyStatus!=='pending'));
          card.classList.toggle('vr-completed',complete);
          if(complete&&!card.querySelector(':scope > .vr-completed-details')){
            const details=document.createElement('details');details.className='vr-completed-details';
            const summary=document.createElement('summary');summary.textContent=(card.querySelector('h3')?.textContent||'Reward')+' · Collected';
            const body=document.createElement('div');body.className='vr-completed-body';
            body.append(...card.childNodes);details.append(summary,body);card.append(details);
            details.open=completedOpen.get(id)===true;details.ontoggle=()=>completedOpen.set(id,details.open);
          }
        }
        for(const card of own.querySelectorAll('[data-vr-spins] > .vr-claim')){
          const saved=info.spinChoices?.find(s=>s.rollId===card.dataset.vrRoll);
          card.classList.toggle('vr-wheel-controls',Boolean(saved&&['gate','slice'].includes(saved.stage)&&saved.status!=='responding'&&!saved.personalGateIds&&!theater.hidden));
          card.hidden=Boolean(saved&&saved.stage!=='gate'&&saved.status==='accepted'&&[...own.querySelectorAll('section.vr-claim')].some(other=>other!==card&&(other.dataset.vrRoll||other.dataset.trainingRoll||other.dataset.discoveryRoll)===saved.rollId));
        }
        if(spin&&show)stageAction(spin);
      }
    }
    async function poll(){
      if(!active()){timer=null;return;}
      if(document.visibilityState==='visible'&&!requestPending&&options.onStageRead){
        requestPending=true;
        try{
          const next=await options.onStageRead();if(disposed||!next)return;
          if(!publicStage || next.version>publicStage.version){
            const becameActive=next.queue?.[0]===playerId && publicStage?.queue?.[0]!==playerId;
            publicStage=next;draw();
            if((becameActive||info?.spinChoices?.some(s=>s.status==='responding'))&&refreshVersion!==next.version){refreshVersion=next.version;await refresh();}
          }
        }catch(error){if(!disposed)side.querySelector('.vr-stage-error').textContent=error.message;}
        finally{requestPending=false;}
      }
      if(!disposed)timer=setTimeout(poll,2000);
    }
    draw();if(options.onStageRead&&active())timer=setTimeout(poll,500);
    return {rebind(nextState,nextOptions){state=nextState;options=nextOptions;if(!timer&&!requestPending&&options.onStageRead&&active())timer=setTimeout(poll,500);},
      update(next){info=next;if(!publicStage||next.publicStage?.version>=publicStage.version)publicStage=next.publicStage||publicStage;draw();},
      previewPlacement(){if(displayed.startsWith('standby-'))draw();},
      expectSpin(){animateNext=true;},dispose(){disposed=true;clearTimeout(timer);cancel();}};
  }
  root.VictoryRoadPresentation=Object.freeze({mount,emblem,showMomentum,clearMomentum});
})(globalThis);

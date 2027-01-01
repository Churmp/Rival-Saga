// Presentation only. Offers, prices, recipients and command indices come from the existing private views.
globalThis.ClassScenes = (() => {
  'use strict';
  const esc = value => escapeHtml(String(value ?? ''));
  const sprite = p => p ? '<span class="cs-sprite" aria-hidden="true">'+
    renderPokemonSpriteContent(typeof p==='string'?{name:p}:p,{loading:'lazy'})+'</span>' : '';
  function scene(id,title,hint,body,attrs='',open=false) {
    return `<details class="cs-scene manual-class-form" data-scene="${id}" ${attrs} ${open?'open':''}>
      <summary><strong>${esc(title)}</strong><small>${esc(hint)}</small></summary>
      <div class="cs-body">${body}</div></details>`;
  }
  function openScene(panel, key) {
    if(!panel)return;
    for(const d of panel.querySelectorAll('details[data-scene]'))d.open=d.dataset.scene===key;
  }
  // Keep each notice inside its owning page. Its original form, event handlers
  // and access checks stay in place even while the notice is tucked away.
  for(const tray of document.querySelectorAll('.ability-notices')){
    const stack=tray.querySelector('.ability-stack');
    const toggle=document.createElement('button');
    toggle.type='button';
    toggle.className='ability-notice-toggle';
    toggle.setAttribute('aria-controls',stack.id);
    toggle.innerHTML='<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 9a6 6 0 0 0-12 0c0 6-3 6-3 8h18c0-2-3-2-3-8M10 20q2 2 4 0M12 2v1"/></svg>';
    tray.prepend(toggle);
    const opened=()=>stack.querySelectorAll('details.manual-class-form[open]');
    const identity=()=>{
      const labels=Array.from(stack.querySelectorAll('.manual-class-form > summary,#fairyTalePanel > button,#battleEffectChoices > strong,[data-battle-token],[data-review-ability]'),el=>el.textContent);
      const gym=currentPhaseKey(),phase=state.phaseState?.[gym];
      return JSON.stringify([currentBackendGameId(),gym,phase?.flowState,phase?.battlePhase?.substep,activePlayer()?.id,labels]);
    };
    // Watch only while minimized. A fresh seat, phase or offer should surface
    // again without re-opening the same choices after every ordinary redraw.
    let minimizedFor;
    const changes=new MutationObserver(()=>{
      if(minimizedFor!==identity())show(true);
    });
    function show(visible){
      changes.disconnect();
      if(!visible){
        minimizedFor=identity();
        changes.observe(stack,{childList:true,subtree:true});
      }
      toggle.setAttribute('aria-expanded',String(visible));
      toggle.title=(visible?'Minimize ':'Show ')+tray.getAttribute('aria-label');
      toggle.setAttribute('aria-label',toggle.title);
    }
    show(true);
    toggle.onclick=()=>{
      const hide=toggle.getAttribute('aria-expanded')==='true';
      if(hide)for(const form of opened())form.open=false;
      show(!hide);
    };
    // Agenda and Player sheet links can open a form programmatically.
    stack.addEventListener('toggle',event=>{
      const form=event.target;
      if(!form.matches('details.manual-class-form[open]'))return;
      show(true);
      for(const other of opened())if(other!==form)other.open=false;
    },true);
    tray.addEventListener('keydown',event=>{
      if(event.key!=='Escape'||event.defaultPrevented||toggle.getAttribute('aria-expanded')!=='true')return;
      event.stopPropagation();
      const [form]=opened();
      if(form){
        form.open=false;
        form.querySelector('summary').focus({preventScroll:true});
      }else{
        show(false);
        toggle.focus({preventScroll:true});
      }
    });
  }
  function search(kind,extra='') {
    const moves=kind!=='ability',abilities=kind!=='move';
    return `<div class="cs-tools"><input type="search" ${extra} aria-label="Search choices" placeholder="Search name or type…">
      <select aria-label="Filter choices" data-cs-filter><option value="">All choices</option>
      ${moves?Object.entries(SagaBattleChoices.moveLabels).map(([tier,label])=>'<option value="'+tier+'">'+label+' moves</option>').join(''):''}
      ${abilities?Object.entries(SagaBattleChoices.labels).map(([tier,label])=>'<option value="'+tier+'">'+label+' Abilities</option>').join(''):''}
      </select>${moves?BattleChoiceCards.moveTools():''}<small role="status"></small></div>`;
  }
  function filter(box) {
    const query=box.querySelector('input').value.trim().toLowerCase(),tier=box.querySelector('select').value;
    const sky=box.closest('.cs-scene')?.dataset.sky;
    const category=box.querySelector('[data-bc-category]')?.value;
    const type=box.querySelector('[data-bc-type]')?.value;
    const grid=box.nextElementSibling;
    if(grid?.matches('.cs-cards')){
      BattleChoiceCards.arrange(grid,box.querySelector('[data-bc-order]')?.value||'best');
      grid.scrollTop=0;
    }
    let count=0;
    for(const el of box.parentElement.querySelectorAll('[data-cs-tier]')){
      el.hidden=!!(!BattleChoiceCards.matchesMove(el,category,type)||(sky&&sky!=='All'&&el.dataset.weather&&!el.dataset.weather.includes(sky))||(tier&&el.dataset.csTier!==tier)||!el.textContent.toLowerCase().includes(query));
      if(!el.hidden)count++;
    }
    box.querySelector('small').textContent=count?count+' shown':'No matches';
  }
  for(const event of ['input','change'])document.addEventListener(event,e=>{
    const box=e.target.closest?.('.cs-tools');
    if(box)filter(box);
  });
  function moveInfo(m,tier){
    const name=typeof m==='string'?m:m.name;
    return BattleChoiceCards.content({name,tier,row:m});
  }
  // Trial offers can arrive with just a name, type and effect. Fill in the
  // stats on first open without resetting the selected tab, search or scroll.
  document.addEventListener('toggle',async event=>{
    const scene=event.target;
    if(!scene.matches?.('details.cs-scene[open]')||!scene.querySelector('.bc-move[data-pending-move]'))return;
    await ensurePokemonBuildDataLoaded({renderOnLoad:false});
    if(!scene.isConnected||!pokemonBuildDataReady())return;
    for(const card of scene.querySelectorAll('.bc-move[data-pending-move]')){
      const row={name:card.dataset.pendingMove,description:card.querySelector('.bc-effect').textContent};
      card.outerHTML=moveInfo(row,card.querySelector('.bc-tier').dataset.rank);
    }
    for(const box of scene.querySelectorAll('.cs-tools:has([data-bc-order])')){
      const grid=box.nextElementSibling;
      if(!grid?.matches('.cs-cards'))continue;
      const top=grid.scrollTop;
      grid.dataset.appliedOrder='pending';
      filter(box);
      grid.scrollTop=top;
    }
  },true);
  function trials(player) {
    const rows=(currentPrivateGameplayView()?.starterTrialOptions||[]).filter(r=>r.playerId===player?.id);
    if(!rows.length)return '';
    const title=r=>r.dragonTrial?'Dragon Trial':r.partnerBond?'Partner Bond':'Starter Trial';
    const tabs=rows.map((r,i)=>`<button type="button" data-cs-tab="${i}" aria-pressed="${!i}">${sprite(r.name)}
      <span>${esc(r.name)}<small>+${r.levels||2} Lv</small></span></button>`).join('');
    const pages=rows.map((r,i)=>{
      const levels=r.levels||2,command=r.dragonTrial?'dragon-trial':r.partnerBond?'partner-bond':'starter-trial';
      const claim=name=>`<button type="button" class="buy-button" data-starter-trial="${esc(r.pokemonId)}" data-trial-command="${command}" data-trial-owner="${esc(player.id)}" data-trial-move="${esc(name)}" ${name?`aria-label="Learn ${esc(name)} · +${levels} Lv"`:''}>${name?'Learn move · ':''}+${levels} Lv</button>`;
      const cards=SagaBattleChoices.ranked(r.moves,'move',r).map(({row,tier})=>
        `<article data-cs-tier="${tier}">${moveInfo(row,tier)}${claim(row.name)}</article>`).join('');
      return `<section data-cs-page="${i}" ${i?'hidden':''}><h3>${title(r)} · ${esc(r.name)}</h3>
        ${cards?'<p>Choose one Egg Move to collect the level reward.</p>'+search('move')+'<div class="cs-cards">'+cards+'</div>':claim('')}</section>`;
    }).join('');
    return scene('trials',title(rows[0]),rows.length+' pending', '<div class="cs-tabs">'+tabs+'</div>'+pages);
  }
  document.addEventListener('click',e=>{
    const tab=e.target.closest?.('[data-cs-tab]');
    if(!tab)return;
    const root=tab.closest('[data-family-sets],details');
    for(const b of root.querySelectorAll('[data-cs-tab]'))b.setAttribute('aria-pressed',String(tab===b));
    for(const page of root.querySelectorAll('[data-cs-page]'))page.hidden=page.dataset.csPage!==tab.dataset.csTab;
  });
  function replacePanel(panel,html) {
    const template=document.createElement('template');
    template.innerHTML=html;
    const next=template.content.firstElementChild;
    if(!next){panel.remove();return;}
    const active=panel.querySelector('details[data-scene][open]')?.dataset.scene;
    if(active)openScene(next,active);
    const old=panel.querySelector('.cs-tools'),box=next.querySelector('.cs-tools');
    if(old&&box){
      for(const type of ['input','select','[data-bc-type]','[data-bc-category]','[data-bc-order]']){
        const from=old.querySelector(type),to=box.querySelector(type);
        if(from&&to)to.value=from.value;
      }
      filter(box);
    }
    const top=panel.querySelector('.cs-cards')?.scrollTop;
    panel.replaceWith(next);
    if(top&&next.querySelector('.cs-cards'))next.querySelector('.cs-cards').scrollTop=top;
    return next;
  }
  const galleries={
    'class:snowboarder-skier.frost-counters':['frost','Frost Counters'],
    'class:veteran.old-friends':['legacy','Hall of Fame'],
    'class:hiker.trail-experience':['trail','Mountain Trail'],
    'class:collector.complete-the-collection':['collection','Type Collection'],
    'class:rival.infamy':['infamy','Infamy'],
    'class:protagonist.fame':['fame','Fame']
  };
  const rivals=player=>state.players.filter(p=>p.id!==player.id);
  function wall(players,card) {
    return '<div class="cs-wall">'+players.map((p,i)=>'<article style="--i:'+i+'">'+battleTrainerPortrait(p)+'<strong>'+esc(p.name)+'</strong>'+card(p)+'</article>').join('')+'</div>';
  }
  function frost(player,progress) {
    const count=p=>progress?.counts?.[p.id]||0;
    const total=rivals(player).reduce((n,p)=>n+count(p),0);
    return '<div class="cs-hero"><strong>'+(progress?esc(progress.stance)+' stance':'Stance bonuses')+'</strong>'+
      '<span>Cold Tax · '+(progress?'$'+(total*250).toLocaleString():'$250 per counter')+'</span></div>'+
      '<p>Switch to Snowboarder to collect Cold Tax or Skier to choose one Downhill rival. Spending three Frost on Permafrost reduces the remaining bonus.</p>'+
      wall(rivals(player),p=>'<div class="cs-pips" aria-hidden="true">'+(progress?'❄'.repeat(count(p))+'○'.repeat(3-count(p)):'? ? ?')+'</div>'+
        (progress?'<small>'+count(p)+'/3 Frost · $'+count(p)*250+'</small><span>Downhill +'+count(p)+' Lv</span>'+(count(p)===3?'<strong>Permafrost threshold</strong>':''):'<small>Private counters</small>'));
  }
  function preview(row) {
    const data=galleries[row.key];
    return data?'<button class="cs-preview" type="button" data-scene="'+data[0]+'" data-cs-gallery="'+data[0]+'" aria-haspopup="dialog">View '+data[1]+'</button>':'';
  }
  function gallery(player,inspect,key) {
    let dialog=document.getElementById('classGallery');
    if(!key&&!dialog?.open)return;
    const context=JSON.stringify([currentBackendGameId(),backendSync.saveIdentityEpoch,siteShellState.authenticatedUserId,player.id,inspect]);
    const opening=!!key;
    if(!opening){
      if(context!==dialog.sagaContext){dialog.close();return;}
      key=dialog.dataset.scene;
    }
    const entry=Object.entries(galleries).find(([,v])=>v[0]===key);
    if(!entry)return;
    const view=inspect?currentPrivateGameplayView():null;
    const owner=rows=>rows?.find(o=>o.playerId===player.id);
    const record=name=>inspect&&SagaClassAbilitySource.sourcesForPlayer(state,player.id).find(r=>r.className===name)?.record;
    let body='';
    if(key==='frost')body=frost(player,owner(view?.frostProgress));
    const progress=owner(view?.acquisitionProgress);
    if(key==='trail'){
      const trail=progress?.trail,earned=trail?.stoneEvsEarned||0;
      const build=trail&&existingTeamBuildDraftForPlayer(player.id);
      let spent=0;
      const team=(build?.slots||[]).flatMap(slot=>{
        const p=slot.pokemonRecordId&&teambuilderPokemonForSlot(slot,player.id);
        if(!p)return [];
        const ev=SagaTeamBuildValidation.stoneAllocation(slot.evs,teambuilderRuleContextForPokemon(p));
        spent+=ev;
        return ev?['<article>'+sprite(p)+'<b>'+esc(p.name)+'</b><small>'+ev+' Stone EVs</small></article>']:[];
      });
      body='<p>Each Rock or Ground acquisition earns one counter. Two novel acquisitions also earn one counter. Each unspent counter adds 50 shared EVs.</p>'+
        (trail?'<div class="cs-hero"><strong>'+trail.counters+' Trail Counters</strong><span>'+trail.noveltyProgress+' / 2 novel acquisitions</span></div>'+
          '<div class="cs-trail">'+['Trailhead','First discovery','Next counter'].map((n,i)=>'<span class="'+(i<=trail.noveltyProgress?'lit':'')+'">'+n+'</span>').join('')+'</div>'+
          '<h3>Stone EV Pool · '+spent+' / '+earned+'</h3><meter min="0" max="'+Math.max(1,earned)+'" value="'+spent+'"></meter>'+
          '<p>'+(spent>earned?'Reallocate '+(spent-earned)+' EVs':(earned-spent)+' EVs remaining')+'</p><div class="cs-wall">'+team.join('')+'</div>':'<small>Trail progress and team allocations are private.</small>');
    }
    if(key==='collection'){
      const types=progress?.obtainedTypes;
      const history=types?(state.rosterAcquisitions||[]).filter(r=>r.playerId===player.id):[];
      body='<div class="cs-hero"><strong>'+(types?types.length:'?')+' / 18</strong><span>Collect all types to unlock a promotion</span></div>'+
        '<div class="cs-wall cs-types">'+TM_DAMAGE_QUICK_TYPES.map((t,i)=>{
          const owned=types?.includes(t),first=owned&&history.find(r=>r.types?.includes(t));
          return '<article style="--i:'+i+'" class="'+(owned?'lit':'dim')+'">'+(first?sprite(first.species):'<b>'+(owned?'✦':'?')+'</b>')+
            pokemonTypeBadgeMarkup([t])+'<small>'+esc(first?.species||(owned?'Obtained':types?'Missing':'Private'))+'</small></article>';
        }).join('')+'</div>';
    }
    if(key==='infamy'||key==='fame'){
      const hero=key==='fame',name=hero?'Fame':'Infamy',resource=record(hero?'Protagonist':'Rival')?.[key];
      const points=Number(resource?.current||0),cap=Number(resource?.max||5);
      const current=resource?.gymKey===state.series+':G'+state.gym;
      const used=current&&(hero?resource.risingStar:resource.notorious);
      body='<div class="cs-hero"><strong>'+name+' '+(inspect?points+' / '+cap:'')+'</strong><span>'+(hero?'Star Power':'Bad Reputation')+
        (inspect?' · +'+Math.floor(points/2)+' Lv at Team Lock':' · +1 Lv per two points')+'</span></div>'+
        (inspect?'<meter min="0" max="'+cap+'" value="'+points+'"></meter><p>'+(hero?'Rising Star':'Notorious')+' · '+(used?'Used this Gym':'First gain at the cap raises it by one')+' · Next level bonus at '+(Math.floor(points/2)*2+2)+' '+name+'</p>':'')+
        '<p>'+(hero?'Help a rival or complete a Transaction with them':'Land a negative effect on a rival or their Pokémon')+' to earn credit once per rival each Gym.</p>'+
        wall(rivals(player),p=>'<small>'+(inspect?(current&&resource.credited?.includes(p.id)?'✓ Credited this Gym':'Uncredited'):'Private')+'</small>');
    }
    if(key==='legacy'){
      const veteran=record('Veteran');
      const legacy=inspect?sortPokemonLikePlayerSheet(state.pokemonRecords.filter(p=>p.trainerId===player.id&&p.rosterType==='Legacy'&&!['Released','Removed'].includes(p.status))):[];
      const used=owner(view?.oldFriendsOptions)?.usedMoves||(veteran?.instanceId?Object.values(state.oldFriendsSelections||{}).filter(r=>r.playerId===player.id&&r.sourceRefId===veteran.instanceId).flatMap(r=>r.moveNames):[]);
      body='<p>A Legacy Pokémon can share a move with a teammate once per Gym. Each move can only be inherited once during this Veteran tenure.</p>'+
        (inspect?'<div class="cs-wall">'+legacy.map((p,i)=>'<article style="--i:'+i+'">'+sprite(p)+'<strong>'+esc(p.nickname||p.name)+'</strong><small>Legacy · '+esc(p.name)+'</small></article>').join('')+'</div>'+
          (legacy.length?'':'<p>No Legacy Pokémon yet.</p>')+'<h3>Inherited moves</h3><p>'+(used.map(esc).join(' · ')||'None yet')+'</p>':'<small>Inheritance history is private.</small>');
    }
    if(opening){
      if(!dialog){
        dialog=document.createElement('dialog');
        dialog.id='classGallery';
        dialog.setAttribute('aria-labelledby','classGalleryTitle');
        document.body.append(dialog);
        dialog.addEventListener('close',()=>{if(!dialog.open)dialog.replaceChildren();});
      }
      dialog.sagaContext=context;
      dialog.dataset.scene=key;
    }
    const action={legacy:['veteran.old-friends','Choose a move'],frost:['snowboarder-skier.stance-swap','Review Stance Swap']}[key];
    const shortcut=action&&inspect&&view?.effectStatus?.version===backendSync.version&&view.effectStatus.byPlayer.find(p=>p.playerId===player.id)?.rows.some(r=>r.key==='class:'+action[0]&&r.status==='ready');
    if(shortcut)body+='<button type="button" data-cs-review="class:'+action[0]+'">'+action[1]+' →</button>';
    const html='<header><div><small>'+esc(player.name)+' · '+(inspect?'Your progress':'Class preview')+'</small><h2 id="classGalleryTitle">'+entry[1][1]+'</h2></div>'+
      '<form method="dialog"><button type="submit" aria-label="Close preview" autofocus>×</button></form></header>'+body;
    if(opening||dialog.sagaHtml!==html){dialog.innerHTML=html;dialog.sagaHtml=html;}
    if(opening){dialog.showModal();dialog.scrollTop=0;}
  }
  function jump(key,title,record='') {
    return '<button type="button" class="ghost-button mini-button cs-jump" data-cs-jump="'+key+'" data-cs-record="'+esc(record)+'">'+esc(title)+'</button>';
  }
  document.addEventListener('click',event=>{
    const b=event.target.closest?.('[data-cs-jump]');
    if(!b)return;
    const panel=document.getElementById('teambuilderView');
    const scene=panel.querySelector('details[data-scene="'+CSS.escape(b.dataset.csJump)+'"]');
    if(!scene)return;
    scene.open=true;
    const id=b.dataset.csRecord;
    if(id&&b.dataset.csJump==='forecast')scene.querySelector('[data-ft-recipient="'+CSS.escape(id)+'"]')?.click();
    if(id&&b.dataset.csJump==='presence'){
      const [rival,mon]=JSON.parse(id),picker=scene.querySelector('[data-dragon-tamer]');
      const offer=currentPrivateGameplayView()?.dragonsPresenceOptions?.find(r=>r.playerId===activePlayer().id);
      if(offer?.rivals.some(r=>r.id===rival)){
        picker.selection={targetPlayerId:rival,pokemonId:mon||undefined};
        picker.innerHTML=dragonsPresencePicker(offer,picker.selection);
      }
    }
    if(id&&b.dataset.csJump==='current'){
      scene.querySelector('[data-transfer-reset]')?.click();
      panel.querySelector('[data-transfer-donor="'+CSS.escape(id)+'"]')?.click();
    }
    if(b.dataset.csJump==='offering'){
      const slot=scene.querySelector('[data-badge-slot="'+CSS.escape(id)+'"]');
      if(slot){slot.focus();return;}
    }
    const focus=panel.querySelector('details[data-scene="'+CSS.escape(b.dataset.csJump)+'"] summary');
    focus.focus({preventScroll:true});
    focus.scrollIntoView({block:'start'});
  });
  function teamLinks(player,pokemon,index) {
    const view=currentPrivateGameplayView(),id=pokemon?.id;
    const offer=field=>view?.[field]?.find(o=>o.playerId===player.id);
    let html='';
    if(offer('oldFriendsOptions'))html+=jump('legacy','Old Friends');
    if(offer('forecastPairingOptions')?.recipientIds.includes(id))html+=jump('forecast','Forecast Pairing',id);
    if(offer('currentTransferOptions')?.rosterIds?.includes(id))html+=jump('current','Current Transfer',id);
    return html;
  }
  return {scene,openScene,sprite,search,filter,moveInfo,trials,replacePanel,frost,preview,gallery,jump,teamLinks};
})();

// The form owns draft fields. Use the same names and authoritative submit handlers as Battle.
globalThis.ClassSetEditor=(()=>{
  const esc=value=>escapeHtml(String(value??''));
  const stats=['hp','atk','def','spa','spd','spe'];
  const fields=['ability','item','nature','teraType','move1','move2','move3','move4'];
  const labels=['Ability','Held item','Nature','Tera type','Move 1','Move 2','Move 3','Move 4'];
  function editor(pokemon,index){
    const family=index!==undefined, prefix=family?index+'-':'';
    const control=(label,key,name,required)=>`<label>${label}<span><input autocomplete="off" data-set-field="${key}" name="${name}" ${required?'required':''} placeholder="Choose…"><button type="button" data-set-browse="${key}" aria-label="Browse ${label}">⌕</button></span></label>`;
    return `<fieldset class="cs-set" data-set-index="${prefix}" ${family?'data-cs-page="'+index+'"'+(index?' hidden':''):''}>
      <legend>${esc(pokemon?.name||'Incoming set')}</legend>
      <div class="cs-hero" data-set-portrait>${pokemon?ClassScenes.sprite(pokemon):'Select an incoming Pokémon to browse its set.'}</div>
      ${family?'':control('Battle form','species','species',false)}
      <div class="cs-fields">${fields.map((key,i)=>control(labels[i],key,family?prefix+i:key,family&&(i===0||i===4))).join('')}</div>
      <section data-cs-options hidden></section>
      <details><summary>EVs and IVs · <output>0 EVs</output></summary>
        <div class="cs-stats">${stats.map(k=>'<div><b>'+k.toUpperCase()+'</b>'+
          ['ev','iv'].map(stat=>'<label>'+stat.toUpperCase()+'<input type="number" min="0" max="'+(stat==='ev'?252:31)+'" value="'+(stat==='ev'?0:31)+'" name="'+prefix+stat+'-'+k+'" data-set-stat="'+stat+'"></label>').join('')+'</div>').join('')}</div>
      </details><small role="status" data-set-note></small>
    </fieldset>`;
  }
  function family(row){
    return '<div class="cs-tabs">'+row.pokemon.map((p,i)=>'<button type="button" data-cs-tab="'+i+'" aria-pressed="'+(!i)+'">'+ClassScenes.sprite(p)+esc(p.name)+'</button>').join('')+
      '</div>'+row.pokemon.map((p,i)=>editor(p,i)).join('');
  }
  function context(box){
    const form=box.closest('form'),data=new FormData(form),f=form.dataset;
    const player=state.players.find(p=>p.id===(f.familyPlayer||f.legacyPlayer));
    if(!player)return null;
    const idx=parseInt(box.dataset.setIndex,10);
    const record=f.familyRecord?currentPrivateGameplayView()?.familyBusinessOptions?.find(r=>r.recordId===f.familyRecord&&r.playerId===player.id)?.pokemon?.[idx]:findPokemonRecord(data.get('incoming'));
    if(!record)return null;
    const team=state.battleTeams?.[state.series+':G'+state.gym]?.[player.id];
    const leaving=team?.lockedSlots?.find(slot=>slot.pokemonRecordId===data.get('outgoing'));
    const slot={pokemonRecordId:record.id,selectedBattleSpecies:data.get('species')||record.currentSpecies||record.name,assignedBadgePoints:leaving?.assignedBadgePoints||0};
    const pokemon=teambuilderBattlePokemonForSlot(slot,record);
    return {player,pokemon,record,slot,leaving};
  }
  function review(box){
    const ctx=context(box);
    const evs=Array.from(box.querySelectorAll('[data-set-stat=ev]'));
    const total=evs.reduce((n,input)=>n+Number(input.value),0);
    const cap=ctx&&teambuilderEvCapsForSlot(ctx.slot,ctx.pokemon);
    if(cap)for(const ev of evs)ev.max=cap.perStat;
    box.querySelector('output').textContent=total+(cap?' / '+cap.total:'')+' EVs';
    const moves=Array.from(box.querySelectorAll('[data-set-field^=move]'),el=>teambuilderDataKey(el.value)).filter(Boolean);
    const note=box.querySelector('[data-set-note]');
    note.textContent=cap&&total>cap.total?'Over the EV limit by '+(total-cap.total):new Set(moves).size!==moves.length?'Repeated move. Choose a different move.':
      moves.length+' / 4 moves · Full legality checked on submission';
    if(ctx){
      const leavingId=box.closest('form').elements.outgoing?.value;
      const outgoing=leavingId&&findPokemonRecord(leavingId);
      box.querySelector('[data-set-portrait]').innerHTML=(outgoing?ClassScenes.sprite(outgoing)+esc(outgoing.name)+' → ':'')+ClassScenes.sprite(ctx.pokemon)+'<strong>'+esc(ctx.pokemon.name)+'</strong>'+
        (ctx.leaving?'<span>'+ctx.slot.assignedBadgePoints+' Badges fixed</span>':'');
    }
  }
  function choices(ctx,key){
    const {player,pokemon,slot,record,leaving}=ctx;
    const type=key.startsWith('move')?'move':key;
    if(type==='move'||type==='ability'){
      const opts={pokemonRecord:record};
      const rows=type==='move'?legalMoveOptionsForPokemon(pokemon,player,opts):teambuilderAbilityOptionsForPokemon(pokemon,opts);
      return SagaBattleChoices.ranked(rows,type,pokemon,slot).map(({row,name,tier})=>{
        const data=teambuilderAbilityData(name),detail=data.shortDesc||data.description||data.effect;
        const body=type==='move'?ClassScenes.moveInfo(row,tier):'<b>'+esc(name)+'</b><small>'+SagaBattleChoices.labels[tier]+'</small><span>'+esc(detail)+'</span>';
        return {name,tier,body};
      });
    }
    if(type==='nature')return teambuilderNatureOptions().map(r=>({name:r.value,body:esc(r.label)}));
    if(type==='teraType')return teambuilderAvailableTeraTypes(player,slot,{slots:[slot]}).map(name=>({name,body:pokemonTypeBadgeMarkup([name])}));
    if(type==='species'){
      const cap=leaving?teambuilderSlotTierCap(slot,state.gym):'Master Elite';
      return getBattleFormOptionsForSlot(record,cap).map(r=>({name:r.species,body:ClassScenes.sprite(r.species)+esc(r.species)}));
    }
    return legalHeldItemOptionsForPlayer(player,slot).filter(r=>r.quantity!==0).map(r=>({name:r.name,body:esc(r.name)}));
  }
  async function browse(box,key){
    const panel=box.querySelector('[data-cs-options]');
    panel.hidden=false;
    panel.dataset.key=key;
    if(!context(box)){panel.textContent='Choose the incoming Pokémon first.';return;}
    if(!pokemonBuildDataReady()){
      panel.textContent='Loading the battle catalog…';
      await ensurePokemonBuildDataLoaded({renderOnLoad:false});
      if(!box.isConnected||panel.hidden||panel.dataset.key!==key)return;
    }
    const ctx=context(box);
    if(!ctx)return;
    const rows=choices(ctx,key),kind=key.startsWith('move')?'move':key;
    const selected=box.querySelector('[data-set-field="'+key+'"]').value;
    panel.innerHTML='<div class="cs-ribbon"><b>'+esc(ctx.pokemon.name)+' · '+esc(labels[fields.indexOf(key)]||'Battle form')+'</b><button type="button" data-set-close>Close</button></div>'+
      (rows.length?(kind==='move'||kind==='ability'?ClassScenes.search(kind):'<div class="cs-tools"><input type="search" aria-label="Search choices" placeholder="Search…"><select hidden><option value=""></option></select><small role="status"></small></div>')+
      '<div class="cs-cards">'+rows.map(({name,tier,body})=>'<button type="button" data-cs-tier="'+esc(tier)+'" data-set-pick="'+esc(name)+'" aria-pressed="'+(selected===name)+'">'+body+'</button>').join('')+'</div>':'<p>No matching options available.</p>');
    panel.querySelector('input')?.addEventListener('keydown',e=>{
      if(e.key==='Enter'){e.preventDefault();panel.querySelector('[data-set-pick]:not([hidden])')?.focus();}
      if(e.key==='Escape'){e.preventDefault();panel.querySelector('[data-set-close]').click();}
    });
    (panel.querySelector('input')||panel.querySelector('button')).focus();
    panel.scrollIntoView({block:'nearest'});
  }
  document.addEventListener('click',e=>{
    const btn=e.target.closest?.('[data-set-browse],[data-set-pick],[data-set-close]');
    if(!btn)return;
    const box=btn.closest('.cs-set'),panel=box.querySelector('[data-cs-options]');
    if(btn.dataset.setBrowse){browse(box,btn.dataset.setBrowse);return;}
    const input=box.querySelector('[data-set-field="'+panel.dataset.key+'"]');
    if(btn.hasAttribute('data-set-pick')){
      input.value=btn.dataset.setPick;
      review(box);
    }
    panel.hidden=true;
    panel.replaceChildren();
    input.focus();
  });
  document.addEventListener('change',e=>{
    const input=e.target,form=input.closest?.('form[data-legacy-substitute-form],form[data-family-sets]');
    if(!form)return;
    const box=input.closest('.cs-set')||form.querySelector('.cs-set');
    if(!box||input.closest('.cs-tools'))return;
    if(input.name==='incoming'||input.name==='outgoing'){
      if(input.name==='incoming'){
        box.querySelectorAll('[data-set-field]').forEach(el=>el.value='');
        box.querySelectorAll('[data-set-stat]').forEach(el=>el.value=el.defaultValue);
        const ctx=context(box);
        if(ctx)box.querySelector('[name=species]').value=ctx.slot.selectedBattleSpecies;
      }
      box.querySelector('[data-cs-options]').hidden=true;
    }
    review(box);
  });
  document.addEventListener('invalid',e=>{
    const box=e.target.closest?.('.cs-set[hidden]');
    if(box&&!box.closest('form').querySelector('.cs-set:not([hidden]) :invalid'))box.closest('form').querySelector('[data-cs-tab="'+box.dataset.csPage+'"]')?.click();
  },true);
  return {editor,family};
})();

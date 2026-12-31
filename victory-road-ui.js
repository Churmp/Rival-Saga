(function (root) {
  "use strict";
  const escape = value => String(value ?? "").replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
  const icon=id=>root.VictoryRoadPresentation?.emblem(id)||"";

  // Use the table's own artwork. Tints are previews only, never a change to the saved sprite.
  // Recolor only the dominant body hue, keeping contrasting accents intact.
  const previewTints = {
    258:['0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  -5 0 5 0 0','1 0 0.68 0 0  0.6 0.4 0 0 0  0 0.2 0.8 0 0  0 0 0 1 0'],
    309:['0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  -6 6 0 0 0','0.9 0 0 0 0  0.2 0 0.8 0 0  0 1 0 0 0  0 0 0 1 0'],
    265:['0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  5 -5 0 0 0','0.55 0.45 0 0 0  0 1 0 0 0  1 0 0 0 0  0 0 0 1 0']
  };
  let tintId=0;
  function shinyArt(p) {
    const entry=root.pokemonSpeciesNameOptions?.().find(row=>row.displayName===p.name);
    const dex=Number(entry?.dex);
    const image=Number.isInteger(dex)&&dex>0 ? '<img alt="" src="assets/dex-artwork/'+dex+'.webp">' :
      root.renderPokemonSpriteContent?.({name:p.name}) || '';
    const tint=previewTints[dex],id='vr-tint-'+(++tintId);
    const filter=tint?`<svg width="0" height="0" style="position:absolute" aria-hidden="true">
      <filter id="${id}" color-interpolation-filters="sRGB">
        <feColorMatrix values="${tint[0]}" result="mask"/>
        <feColorMatrix in="SourceGraphic" values="${tint[1]}"/>
        <feComposite in2="mask" operator="in"/>
        <feComposite in2="SourceGraphic" operator="atop"/>
      </filter></svg>`:'';
    return filter+'<span class="vr-prism" data-dex="'+dex+'" aria-hidden="true"'+(tint?' style="--tint:url(#'+id+')"':'')+'>'+image+'</span>';
  }

  function stardust(){
    return '<div class="vr-stardust" aria-hidden="true">'+Array.from({length:24},(_,i)=>
      '<i style="left:'+((i*37)%100)+'%;top:'+((i*61)%96)+'%;animation-delay:-'+(i%7)*.41+'s">&#10022;</i>').join('')+'</div>';
  }

  function shinyReveal(roll,info,canUndo) {
    const reward=root.VictoryRoadCatalog.gates.find(g=>g.id===roll.gateId)?.slices.find(s=>s.id===roll.sliceId)?.name || 'Gate reward';
    const rows=info.shinyCandidates || [];
    return `<section class="vr-claim vr-bonus" data-vr-roll="${escape(roll.id)}">
      ${stardust()}<div class="vr-bonus-receipt">&#10003; ${escape(reward)} collected</div>
      <h3><span aria-hidden="true">&#10022;</span> Shiny bonus!</h3>
      <p>Your roll also unlocked a cosmetic bonus.</p>
      ${rows.length?`<p>Choose one Pok&eacute;mon to become permanently Shiny. Stats stay the same. Preview colors are approximate.</p>
      <div class="vr-shiny-grid" aria-label="Choose a Shiny recipient">${rows.map(p=>`<label>
        <input type="radio" name="${escape(roll.id)}" value="${escape(p.id)}">
        ${shinyArt(p)}<strong class="vr-option-name">${escape(p.name)}</strong>
        <small>${['Sandile','Electrike','Wurmple','Mudkip'].includes(p.name)?'Color preview':'Shiny unlock'}</small>
      </label>`).join('')}</div>`:'<p>No eligible Pok&eacute;mon remain on your Active Roster. Continuing will let the bonus expire.</p>'}
      <div class="vr-claim-actions">
        ${canUndo?'<button class="secondary-button" data-vr-command="undo-reward">Undo reward</button>':''}
        <button data-vr-command="choose-shiny" ${rows.length?'disabled':''}>${rows.length?'Confirm Shiny':'Continue without Shiny'}</button>
      </div><p role="status" data-vr-message></p></section>`;
  }

  function celebrateShiny(container,recipient){
    const dialog=document.createElement('dialog');
    dialog.className='vr-transformation';
    dialog.setAttribute('aria-label','Shiny unlocked');
    dialog.innerHTML=stardust()+'<strong>SHINY UNLOCKED</strong>'+shinyArt(recipient)+
      '<h2>'+escape(recipient.name)+' is Shiny!</h2><p>Saved permanently to this Pok&eacute;mon.</p>'+
      '<button type="button" autofocus>Continue</button>';
    container.append(dialog);
    dialog.addEventListener('close',()=>{
      dialog.remove();
      root.RivalSagaHostControls?.renderControl?.();
    },{once:true});
    dialog.querySelector('button').onclick=()=>dialog.close();
    dialog.showModal();
  }

  function pokemonLabel(name) {
    const sprite = typeof root.renderPokemonSpriteContent === 'function' ? root.renderPokemonSpriteContent({name}) : '';
    return `<span class="vr-choice-sprite" aria-hidden="true">${sprite}</span><span class="vr-option-name">${escape(name)}</span>`;
  }
  // Presentation over the source's original inputs: exact values and command handlers stay intact.
  function prepareChoiceGrids(container) {
    for (const grid of container.querySelectorAll('.vr-shiny-grid')) {
      grid.tabIndex = 0;
      const card = grid.closest('section.vr-claim');
      grid.setAttribute('aria-label', grid.getAttribute('aria-label') || `${card?.querySelector('h3')?.textContent || 'Reward'} choices`);
      const inputs = [...grid.querySelectorAll('label > input[type="radio"],label > input[type="checkbox"]')];
      if (!inputs.length || grid.vrUpdateSelection) continue;
      const rows = inputs.map(input => input.closest('label'));
      if (rows.length > 8 && !card.querySelector('[data-missing-search],[data-vr-contract-search]')) {
        const search = document.createElement('label');search.className = 'vr-choice-search';
        search.innerHTML = '<span>Find an option</span><input type="search" placeholder="Search choices" autocomplete="off">';
        grid.before(search);
        search.querySelector('input').oninput = event => {
          const term = event.target.value.trim().toLowerCase();
          rows.forEach(row => { row.hidden = !row.textContent.toLowerCase().includes(term); });
          event.stopPropagation();
        };
        search.querySelector('input').onchange = event => event.stopPropagation();
      }
      const actions = card?.querySelector('.vr-claim-actions');
      const confirm = actions?.querySelector('[data-vr-command="choose-shiny"]') || actions?.querySelector('[data-discovery-confirm],[data-route-command]:not([data-route-command="undo-reward"]),[data-vr-command="claim"]');
      if (!actions || !confirm) continue;
      const required = Number(confirm.dataset.choiceCount || 1);
      const max = Number(grid.dataset.maxChoices || required);
      const unavailable = new Set(inputs.filter(input => input.disabled));
      const summary = document.createElement('output');summary.className = 'vr-selection-summary';
      summary.setAttribute('aria-live', 'polite');
      // Token Draft already supplies its own count; retain its original handler.
      const count = actions.querySelector('[data-vr-draft-count]');
      if (count) count.hidden = true;
      actions.prepend(summary);
      const update = () => {
        const selected = inputs.filter(input => input.checked);
        const names = selected.map(input => (input.closest('label').querySelector('.vr-option-name') || input.closest('label')).textContent.trim());
        summary.replaceChildren();
        const total = document.createElement('strong');total.textContent = card.classList.contains('vr-bonus') && !selected.length ? 'Choose a Pokémon' : max > 1 ? `${selected.length} of ${max} selected` : selected.length ? 'Selected' : 'Choose an option';
        const list = document.createElement('span');list.textContent = names.join(' · ');
        summary.append(total, list);
        for (const input of inputs) if (input.type === 'checkbox') input.disabled = unavailable.has(input) || selected.length >= max && !input.checked;
        confirm.disabled = card.hasAttribute('aria-busy') || selected.length < required || selected.length > max || selected.some(input => unavailable.has(input));
      };
      grid.vrUpdateSelection = update;grid.addEventListener('change', update);update();
    }
  }
  function pokemonBatchChoices(spin) {
    return '<div class="vr-shiny-grid">'+spin.pokemonBatch.options.map((p,i)=>'<label>'+
      (spin.status==='decision'||spin.needsTarget?'<input type="radio" data-vr-reroll-index name="reroll-'+escape(spin.rollId)+'" value="'+i+'" '+(i===0?'checked':'')+'>':'')+
      pokemonLabel(p.name)+(p.choices?'<small>'+p.choices.map(c=>escape(c.name)).join(' · ')+'</small>':'')+'</label>').join('')+'</div>';
  }

  function luckyActions(s){
    const button=(command,label)=>`<button class="secondary-button" data-vr-command="${command}" data-spin-stage="${s.stage}">${label}</button>`;
    if(s.canUseSpinLucky)return button('use-spin-lucky',s.personalGateIds?'Lucky Break · Reroll selected Gate':'Use Lucky Break');
    if(s.canUndoSpinLucky)return button('undo-spin-lucky','Undo Lucky Break step');
    if(s.canUseBatchLucky)return button('use-batch-lucky',s.stage==='pokemon'?'Lucky Break · Reroll selected Pokémon':'Lucky Break · Compare two batches');
    if(s.canUndoBatchLucky)return button('undo-batch-lucky','Undo Lucky Break step');
    return '';
  }
  function luckyComparison(s){
    const pokemon=s.stage==='pokemon',spin=s.waitingSpinLucky;
    const options=spin?s.luckySpins?.map(name=>[name]):s.luckyBatches;
    const title=spin?(s.stage==='gate'?'Victory Road Gate':'Reward spin'):pokemon?'Pokémon reward':s.stage==='candy'?'Candy Jar':s.gateId==='risk'?'Cash Out':s.sliceId==='token-vault'?'Token Vault':
      s.sliceId==='protection-package'?'Protection Package':'Token Draft';
    const labels=['Original','Reroll'];
    const instructions=!options?'Waiting for the trainer to choose.':spin?
      'Keep one result. You can review it before accepting the spin.':pokemon?
      (s.luckyCustomization?'Choose one complete set of options for '+escape(s.luckyRecipient)+'.':'Choose which Pokémon to keep in this slot.')+
      (s.pokemonBatch.options.length>1?' All other options stay the same.':''):s.luckyPicks?
      `Keep one batch. After accepting it, choose ${s.luckyPicks===1?'1 Token':s.luckyPicks+' Tokens'} from that batch only.`:
      'Keep one complete batch of ten Candies.';
    const lists=(options||[]).map((names,i)=>{
      const items=[...new Set(names)].map(name=>{
        const count=names.filter(n=>n===name).length;
        return `<li>${count>1?count+' × ':''}${escape(name)}</li>`;
      }).join('');
      return `<div><strong>${labels[i]}</strong><ul>${items}</ul></div>`;
    }).join('');
    const buttons=options?labels.map((label,i)=>`<button data-vr-command="${spin?'choose-spin-lucky':'choose-batch-lucky'}"
      data-spin-stage="${s.stage}" data-batch-index="${i}">Keep ${label.toLowerCase()}</button>`).join(''):'';
    return `<section class="vr-claim" data-vr-roll="${escape(s.rollId)}">
      <p class="eyebrow">${title} · Lucky Break</p><h3>${pokemon||spin?'Keep one result':'Choose one batch'}</h3><p>${instructions}</p>
      <div class="vr-batch-options">${lists}</div>
      <div class="vr-claim-actions vr-batch-actions">${buttons}${luckyActions(s)}</div>
      <p role="status" data-vr-message></p></section>`;
  }
  function championCards(path){
    const button=(command,label,index,tokenId)=>`<button type="button" class="buy-button" data-vr-command="${command}" data-spin-stage="gate"
      ${index===undefined?'':'data-scholar-index="'+index+'"'} ${tokenId?'data-token-id="'+escape(tokenId)+'"':''}>${escape(label)}</button>`;
    const undo=path.canUndo?button('undo-path','Undo last Path decision'):'';
    const frame=body=>`<section class="vr-claim vr-path" data-vr-roll="${escape(path.rollId)}"><h3>Champion’s Path</h3>${body}${undo}<span role="status" data-vr-message></span></section>`;
    if(!path.pending)return frame('');
    if(!path.gates)return frame('<p>Waiting for the Trainer to choose one landing.</p>');
    if(path.busy)return frame('<p>Waiting for Reroll responses.</p>');
    if(path.comparison)return frame('<h4>Lucky Break</h4><div class="button-row">'+
      button('keep-path-original','Keep '+path.comparison.original)+button('keep-path-reroll','Take '+path.comparison.replacement)+'</div>');
    const free=path.sources.find(t=>t.id===root.SagaPerkRuntime?.rerollKey);
    const changes=index=>{
      if(!path.sources.length&&!path.canLucky)return '';
      const target=index%3?'reward':'Gate';
      const buttons=path.sources.map(t=>button('reroll-path',t===free?'Free Reroll':t.label,index,t.id)).join('')+
        (path.canLucky?button('use-path-lucky','Lucky Break',index):'');
      return `<details class="vr-path-actions"><summary>Reroll ${target}</summary><div class="button-row">${buttons}</div></details>`;
    };
    const groups=[...new Set(path.gates.map(g=>g.branch))];
    const cards=groups.map(branch=>`<div><h4>${['Path A','Path B','Breached Gate'][branch]}</h4>${path.gates.filter(g=>g.branch===branch).map(g=>{
      const load=g.wheel?`<details><summary>Token wheel · $${g.cost.toLocaleString('en-US')} if chosen</summary><p>${g.wheel.map(escape).join(' · ')}</p></details>`:'';
      const options=(g.options||[]).map((o,i)=>`<div class="vr-path-reward"><strong>${escape(o.name)}</strong><p>${escape(o.description)}</p>
        <div class="button-row">${path.ready?button('choose-path','Choose '+o.name+(g.cost?' · $'+g.cost.toLocaleString('en-US'):''),g.index+i+1):''}
        ${changes(g.index+i+1)}</div></div>`).join('');
      return `<article><strong>${escape(g.name)}</strong>${load}<div class="button-row">
        ${g.canLoad?button('load-path','Load · $2,500',g.index):''}${g.locked?'':changes(g.index)+(path.canToll?button('toll-path','Road Toll · $2,000',g.index):'')}</div>${options}</article>`;
    }).join('')}</div>`).join('');
    return frame(`<p>${path.ready?'Choose one reward. The other landings will be discarded.':'Review the Gates before revealing rewards. Only the chosen wheel charges for Loads.'}</p>
      ${free?'<small>'+escape(free.label)+' this Gym</small>':''}
      <div class="vr-path-pair">${cards}</div>${path.ready?'':button('reveal-path','Reveal rewards')}`);
  }
  function scholarChoice(s){
    const comparison=s.luckyComparison;
    const button=(command,index,label)=>`<button type="button" class="buy-button" data-vr-command="${command}"
      data-scholar-index="${index}" data-spin-stage="gate">${escape(label)}</button>`;
    const choices=comparison?comparison.options.map((name,i)=>button('choose-scholar-lucky',i,(i?'Reroll · ':'Original · ')+name)).join(''):
      s.scholarOptions.map((name,i)=>{
        const choice=button('choose-road-scholar',i,name);
        return s.canUseScholarLucky?`<div class="wheel-choice-option">${choice}${button('use-scholar-lucky',i,'Lucky Break · Reroll '+name)}</div>`:choice;
      }).join('');
    const undo=s.canUndoScholarLucky?'<button type="button" class="buy-button" data-vr-command="undo-scholar-lucky" data-spin-stage="gate">Undo Lucky Break step</button>':'';
    return `<section class="vr-claim" data-vr-roll="${escape(s.rollId)}">
      <p class="eyebrow">Road Scholar · ${escape(root.VictoryRoadRuntime.gateById(s.gateId).name)}</p>
      <h3>${comparison?'Lucky Break · Keep one result':choices?'Choose one reward':'Waiting for the trainer’s choice'}</h3>
      ${comparison?`<p>${escape(s.scholarOptions[1-comparison.index])} stays available for your final choice.</p>`:''}
      ${choices && s.tokenWheel?'<p>Only the chosen space will refill. Bonus spins use the remaining wheel normally.</p>':''}
      <div class="vr-claim-actions">${choices}${undo}</div><p role="status" data-vr-message></p></section>`;
  }
  function tokenWheel(s){
    if(!s.tokenWheel||s.stage==='token-draft')return '';
    const w=s.tokenWheel;
    if(s.mortgageToken&&w.landing)return '<p><strong>'+escape(w.landing.name)+'</strong> · $'+Number(w.landing.price).toLocaleString()+'</p><p>Keep this Token or spend a Reroll to replace it. Your chosen reward stays Normal Token.</p>';
    return '<div class="vr-shiny-grid">'+w.slots.map(p=>'<div class="vr-claim"><strong>'+escape(p.name)+'</strong>'+(p.price?'<small> $'+Number(p.price).toLocaleString()+'</small>':'')+'</div>').join('')+'</div>'+(w.landing?'<p><strong>Landed: '+escape(w.landing.name)+'</strong></p>':'')+(w.status==='ready'?'<p>'+w.loads.length+' of 2 Loads used</p>':'')+(w.status==='accepted'&&w.landing.kind==='wildcard'&&!['token-vault','token-draft','ditto-duo','token-contract','double-draw','triple-draw'].includes(w.landing.rewardId)?'<p>This special reward is saved and awaiting its implementation checkpoint.</p>':'');
  }
  function render(container, state, playerId,options={}) {
    if (!container || !root.VictoryRoadRuntime || !root.VictoryRoadCatalog) return;
    const runtime = root.VictoryRoadRuntime;
    const catalog = root.VictoryRoadCatalog;
    const player = (state.players || []).find(entry => entry.id === playerId);
    const status = runtime.qualification(state, playerId);
    const context = `${state.series}:${state.gym}:${playerId}:${status.resultId || "preview"}`;
    if (container.dataset.context !== context) {
      container.dataset.context = context;
      container.dataset.placement = String(status.placement || 1);
      container.dataset.gate = "training";
      delete container.dataset.baseStarted;
    }
    // The page can redraw while the preflight read or the spin is in flight.
    // Keep one request per turn, and deliver the result to the latest render.
    const scope=JSON.stringify([context,options.spinScope]);
    const savedChoice=state.victoryRoadChoice||options.eventGateChoice;
    const choice=savedChoice?.resultId===status.resultId?savedChoice:null;
    // Same authoritative shell and access: keep the mounted wheel and its local
    // decisions. Refresh the server-owned rewards separately from the shell.
    const reuseKey=options.spinScope && options.isVisible?.() ? JSON.stringify([scope,player?.name,status,choice,
      options.canStart,options.canCorrect,options.spectating,options.qaSeats,options.scholarGate,
      Boolean(options.onRead),Boolean(options.onCommand),Boolean(options.onStageRead),
      runtime.shinyChance(state),runtime.wheelPlacement(1,state),[1,2,3,4,5].map(rank=>runtime.gatePool(rank,state))]) : null;
    if(reuseKey && container.vrMount?.key===reuseKey && container.vrMount.workspace && container.vrMount.workspace===container.querySelector('.vr-workspace')) {
      container.vrMount.update(state,options);
      return;
    }
    container.vrPresentation?.dispose();
    const generation = Symbol('Victory Road render');container.vrGeneration=generation;
    let renderedVersion = -1, claimsVersion = -1, claimsSignature = null, refreshInFlight = null, queuedVersion = -1;
    if(container.vrTurn?.scope!==scope)container.vrTurn={scope,busy:false,message:""};
    const turn=container.vrTurn;
    turn.show=showClaims;
    turn.canStart=options.canStart;
    function spinFeedback(message){
      if(container.vrTurn!==turn)return;
      turn.message=message;
      const line=container.querySelector('[data-vr-spin-feedback]');
      if(line){line.textContent=message;line.hidden=!message;}
      const button=container.querySelector('[data-vr-start]');
      if(button)button.disabled=turn.busy;
    }
    const expanded=container.dataset.context===context && container.querySelector('.victory-road-explorer')?.open;
    const canChoose=choice?.participants.includes(playerId),chosen=choice?.choices[playerId];
    function explorerMarkup(){
      const placement = Number(container.dataset.placement) || 1;
      const gate = runtime.gateById(container.dataset.gate || "training");
      const wheelPlacement=runtime.wheelPlacement(placement,state);
      const percentages=new Map(runtime.gatePool(placement,state).map(row=>[row.id,Number((100*row.probability).toFixed(2))]));
      const gateWeight=percentages.get(gate.id)||0;
      return `      <details class="victory-road-explorer">
        <summary>Explore Gates &amp; reward chances</summary>
        <div class="victory-road-toolbar">
          <p>Baseline odds. Ineligible rewards are removed under their rules before a live draw.</p>
          <label>Preview placement <select data-vr-placement>${[1,2,3,4,5].map(rank => `<option value="${rank}" ${rank === placement ? "selected" : ""}>${rank}${["st","nd","rd","th","th"][rank - 1]}</option>`).join("")}</select></label>
        </div>
        <div class="victory-road-gates" role="group" aria-label="Victory Road Gates">
          ${catalog.gates.map(entry => `<button type="button" class="victory-road-gate ${entry.id === gate.id ? "is-selected" : ""}" data-gate="${entry.id}" data-vr-gate="${entry.id}" aria-pressed="${entry.id === gate.id}"><span aria-hidden="true">${icon(entry.id)}</span><strong>${escape(entry.name.replace(" Gate", ""))}</strong><small>${percentages.get(entry.id)||0}%</small></button>`).join("")}
        </div>
        <div class="victory-road-rewards">
          <div class="victory-road-reward-heading"><div><p class="eyebrow">${gateWeight ? `${gateWeight}% first-spin chance` : "Unavailable at this placement"}</p><h3>${escape(gate.name)}</h3></div><a href="${escape(gate.source)}" target="_blank" rel="noopener noreferrer">Gate rules ↗</a></div>
          ${gate.id === "token" ? `<p>12 spaces: 6 Tokens and 6 independently generated Wildcards. Tokens are worth at least $${gate.roulette.minimumTokenValue[wheelPlacement-1].toLocaleString()}. Before spinning, Load up to twice for $2,500 each. Each Load replaces a random Token space with a Wildcard. Landed spaces refill with a new Token before any bonus spin.</p>` : ""}
          <div class="victory-road-table-wrap"><table><caption class="sr-only">${escape(gate.name)} baseline rewards for placement ${wheelPlacement}</caption><thead><tr><th scope="col">Reward</th><th scope="col">Effect</th><th scope="col">${gate.id==='token'?'Wildcard generation':'Within Gate'}</th></tr></thead><tbody>${gate.slices.map(slice => {const wildcard=gate.roulette?.wildcards.find(r=>r.id===slice.id),weight=slice.weights?.[wheelPlacement-1];return `<tr class="${gate.id==='token'||weight ? "" : "is-ineligible"}"><th scope="row">${root.SagaStatusEmblems?.decorate(slice.name) ?? escape(slice.name)}</th><td>${escape(slice.description)}</td><td>${gate.id==='token'?(wildcard?`${wildcard.weight}% per Wildcard`:'6 initial spaces'):weight?`${weight}%`:"Unavailable"}</td></tr>`;}).join("")}</tbody></table></div>
        </div>
      </details>`;
    }
    function updateExplorer(){
      container.querySelector('.victory-road-explorer').outerHTML=explorerMarkup();
      container.querySelector('.victory-road-explorer').open=true;
    }
    container.innerHTML = `
      <div class="victory-road-hero">
        <div>
          <p class="eyebrow">After payout · Before Shopping</p>
          <h2 id="victoryRoadTitle">Victory Road</h2>
          <p class="victory-road-intro">One finish. A new possibility.</p>
          <p>${escape(player?.name || "Trainer")} · ${escape(state.series)} · Gym ${escape(state.gym)}</p>
        </div>
        <div class="victory-road-qualification">
          <strong>${status.qualified ? "1" : "—"}</strong>
          <span>${status.qualified ? "base roll earned" : "awaiting results"}</span>
          <small>${status.placement ? `Gym placement: ${status.placement}` : "Every trainer qualifies, including Gym 9."}</small>
        </div>
      </div>
      <ol class="victory-road-path" aria-label="Victory Road procedure">
        <li><span>01</span><div><strong>Find your Gate</strong><small>Placement sets your chances.</small></div></li>
        <li><span>02</span><div><strong>Discover your reward</strong><small>Spin within that Gate's legal pool.</small></div></li>
        <li><span>✦</span><div><strong>${Math.round(runtime.shinyChance(state)*100)}% Shiny bonus</strong><small>Independent, cosmetic, every full roll.</small></div></li>
      </ol>
      <p data-vr-spin-feedback role="status" hidden></p>
      <p class="victory-road-timing">${escape(status.reason)}</p>
      ${options.onRead ? `<div class="victory-road-toolbar">
        ${status.ready&&canChoose&&!chosen&&options.canStart?'<label>Victory Road Choice <select data-event-gate>'+runtime.gatePool(status.placement,state).map(g=>'<option value="'+escape(g.id)+'">'+escape(g.name)+'</option>').join('')+'</select></label><button type="button" data-gate-decision="choose-event-gate">Lock Gate</button>':''}
        ${status.ready&&chosen?'<strong>'+escape(runtime.gateById(chosen).name)+'</strong>':''}
        ${status.ready&&chosen&&options.canCorrect?'<button type="button" data-gate-decision="reopen-event-gate">Reopen Gate choice</button>':''}
        ${status.ready&&choice&&options.canCorrect&&Object.keys(choice.choices).length?'<button type="button" data-gate-decision="restart-event-gates">Restart Gate choices</button>':''}
        ${status.ready && (!choice||canChoose&&chosen) && options.canStart && options.onCommand ? `<button type="button" class="buy-button" data-vr-start hidden>Spin Gate wheel</button>` : ""}
        <button type="button" class="secondary-button" data-vr-saved>Refresh rewards</button>
        ${options.scholarGate||''}
        <span data-vr-extra-start></span>
        <span data-vr-saved-status role="status"></span>
      </div>` : ""}
      <div data-vr-spins></div><div data-vr-training></div><div data-vr-discovery></div><div data-vr-route-choices></div><div data-vr-missing-piece></div><div data-vr-pokemon></div><div data-vr-claims></div>
      ${explorerMarkup()}
    `;
    function refresh(){
      if(refreshInFlight){queuedVersion=Math.max(queuedVersion,Number(options.roomVersion)||0);return refreshInFlight;}
      refreshInFlight=(async()=>{
        const info=await options.onRead?.();
        if(info&&container.isConnected&&container.vrGeneration===generation)showClaims(info,true);
      })().finally(()=>{
        refreshInFlight=null;
        const queued=queuedVersion;queuedVersion=-1;
        if(container.vrGeneration===generation && options.isVisible?.() && queued>renderedVersion)refresh().catch(reportReadError);
      });
      return refreshInFlight;
    }
    function reportReadError(error){
      if(container.vrGeneration===generation){const line=container.querySelector('[data-vr-saved-status]');if(line)line.textContent=error.message;}
    }
    const presentation=container.vrPresentation=root.VictoryRoadPresentation?.mount(container,state,playerId,options,refresh);
    container.vrMount={key:reuseKey,workspace:container.querySelector('.vr-workspace'),get version(){return renderedVersion;},update(nextState,nextOptions){
      state=nextState;options=nextOptions;
      presentation?.rebind(state,options);
      if(options.onRead && (!Number.isSafeInteger(options.roomVersion)||options.roomVersion>renderedVersion))refresh().catch(reportReadError);
    }};
    spinFeedback(turn.message);
    if(expanded)container.querySelector('.victory-road-explorer').open=true;
    const changePlacement = event => {
      if (!event.target.matches("[data-vr-placement]")) return;
      container.dataset.placement = event.target.value;
      updateExplorer();
      presentation?.previewPlacement();
      container.querySelector("[data-vr-placement]").focus();
    };
    function showClaims(info,background=false) {
      if(container.vrGeneration!==generation)return;
      if(Number.isSafeInteger(info.version)) {
        if(info.version<renderedVersion)return;
        if(info.version===renderedVersion && (background || claimsVersion===info.version)){presentation?.update(info);return;}
        renderedVersion=info.version;
      }
      // Public league progress and version acknowledgements can change without
      // changing any private reward choices. Keep their controls and drafts.
      const {version,publicStage,...privateChoices}=info;
      const signature=JSON.stringify(privateChoices);
      if(background && claimsSignature===signature){presentation?.update(info);return;}
      claimsSignature=signature;claimsVersion=info.version;
      const rolls = (info.rolls || []).filter(r => r.resultId === info.qualification.resultId);
      const pendingSpin=(info.spinChoices||[]).some(spin=>['decision','responding'].includes(spin.status));
      const extras = (info.entitlements || []).filter(e => e.source === 'extra' && e.status === 'earned' && !rolls.some(r => r.id === e.id));
      const pending = rolls.some(r => r.stage !== 'completed' || r.rewardStatus && r.rewardStatus !== 'completed'
        || r.shinyStatus && !['completed', 'not-earned'].includes(r.shinyStatus) || r.tokenQueue?.remaining > 0 || r.tokenQueue?.activeRollId);
      container.querySelector('[data-vr-extra-start]').innerHTML = extras.length && options.canStart && options.onCommand
        ? `<button type="button" class="buy-button" data-vr-extra="${escape(extras[0].id)}" ${pending || !info.qualification.ready ? 'disabled' : ''}>Start extra roll${extras.length > 1 ? ` · ${extras.length} remaining` : ''}</button>` : '';
      if (info.qualification.forfeitedBase) {
        container.querySelector('.victory-road-qualification strong').textContent = '0';
        container.querySelector('.victory-road-qualification span').textContent = 'base roll forfeited';
      }
      const discoveryPanel=container.querySelector('[data-vr-discovery]');
      discoveryPanel.innerHTML=(info.discoveryChoices||[]).map(r=>{
        const choosingResident=r.active&&!r.completed,rows=choosingResident?r.candidates:r.routes;
        const revealed=r.completed?`<div class="vr-shiny-grid" aria-label="Your private discoveries">${r.candidates.map(row=>`<label>${pokemonLabel(row.name)}</label>`).join('')}</div>`:'';
        return `<section class="vr-claim" data-discovery-roll="${escape(r.rollId)}"><h3>${r.sliceId==='survey-team'?'Survey Team':r.sliceId==='deep-expedition'?'Deep Expedition':'Uncharted Territory'}</h3><p>${r.completed?'Reward completed.':choosingResident?'Choose one Pokémon to add to your roster.':'Choose a Route to reveal privately.'}</p>${r.completed?revealed:`<div class="vr-shiny-grid">${rows.map(row=>`<label><input type="radio" name="discovery-${escape(r.rollId)}" ${row.canUseFlock?'data-flock-eligible':''} value="${escape(choosingResident?row.residentId:row.routeId)}">${choosingResident?pokemonLabel(row.name):escape('Route '+row.routeNumber+' · '+row.hidden+' hidden')}</label>`).join('')}</div>`}<div class="vr-claim-actions">${!r.completed?`<button data-discovery-confirm data-resident="${choosingResident}" disabled>${choosingResident?'Confirm encounter':'Reveal Route'}</button>`:''}${choosingResident&&rows.some(row=>row.canUseFlock)?'<button data-discovery-confirm data-resident="true" data-flock-bonus hidden>Confirm with Flock Bonus</button>':''}${r.canUndo&&r.active?'<button data-discovery-undo>Undo reward</button>':''}</div><p data-discovery-message role="status"></p></section>`;
      }).join('');
      discoveryPanel.onchange=e=>{const card=e.target.closest('[data-discovery-roll]');if(!card||card.hasAttribute('aria-busy'))return;
        card.querySelector('[data-discovery-confirm]').disabled=false;
        const flock=card.querySelector('[data-flock-bonus]');if(flock)flock.hidden=!card.querySelector('input:checked')?.hasAttribute('data-flock-eligible');};
      discoveryPanel.onclick=async e=>{
        const button=e.target.closest('[data-discovery-confirm],[data-discovery-undo]');if(!button)return;
        const card=button.closest('[data-discovery-roll]'),undo=button.hasAttribute('data-discovery-undo'),resident=button.dataset.resident==='true';
        const command={command:undo?'undo-reward':resident?'claim':'reveal-route',rollId:card.dataset.discoveryRoll,...(button.hasAttribute('data-flock-bonus')?{useFlockBonus:true}:{}),...(!undo?{choices:[{[resident?'residentId':'routeId']:card.querySelector('input:checked').value}]}:{})};
        if(card.hasAttribute('aria-busy'))return;const signature=JSON.stringify(command);if(button.dataset.signature!==signature){button.dataset.signature=signature;button.dataset.request=crypto.randomUUID();}
        card.querySelectorAll('button').forEach(b=>b.disabled=true);card.setAttribute('aria-busy','true');card.querySelector('[role="status"]').textContent='Saving…';
        try{await options.onCommand({...command,requestId:button.dataset.request});const updated=await options.onRead();if(updated&&container.isConnected)showClaims(updated);}catch(error){card.querySelector('[data-discovery-message]').textContent=error.message;card.removeAttribute('aria-busy');card.querySelectorAll('button').forEach(b=>b.disabled=false);card.querySelectorAll('.vr-shiny-grid').forEach(grid=>grid.vrUpdateSelection?.());}
      };
      root.VictoryRoadTrainingUI?.render(container.querySelector('[data-vr-training]'),info.trainingChoices||[],async command=>{if(command)await options.onCommand(command);const updated=await options.onRead();if(updated)showClaims(updated);});
      container.querySelector('[data-vr-spins]').innerHTML=(info.championPaths||[]).map(championCards).join('')+(info.spinChoices||[]).filter(s=>!(s.gateId==='chaos'&&s.sliceId==='game-master'&&s.stage==='slice'&&s.status==='accepted')).filter(s=>!(['full-recovery','ceasefire','restriction-order','the-smog-thickens','wicked-blow','surging-strikes','incinerate','asset-seizure','new-tricks','no-escape','total-embargo','rebrand','loadout-reroll','perk-rebrand'].includes(s.sliceId)&&s.stage==='slice'&&s.status==='accepted'&&(info.trainingChoices||[]).some(t=>t.rollId===s.rollId))).map(s=>s.waitingBatchLucky||s.waitingSpinLucky?luckyComparison(s):s.scholarOptions?scholarChoice(s):`<section class="vr-claim" data-vr-roll="${escape(s.rollId)}"><h3>${escape(s.stage==='token-draft'?(s.sliceId==='protection-package'?'Protection Package':s.sliceId==='token-vault'?'Token Vault':'Token Draft'):s.stage==='pokemon'?'Pokémon reward':s.stage==='candy'?'Candy Jar':s.stage==='slice'?catalog.gates.find(g=>g.id===s.gateId)?.slices.find(r=>r.id===s.sliceId)?.name||'Saved reward':catalog.gates.find(g=>g.id===s.gateId)?.name||'Saved Gate')}</h3>${tokenWheel(s)}${s.personalGateIds&&s.status==='decision'?`<fieldset><legend>Choose your Gate</legend>${runtime.gateChoices(s).map((id,i)=>`<label><input type="radio" data-festival-slot name="festival-${escape(s.rollId)}" value="${i}" ${i===0?'checked':''}>${escape(runtime.gateById(id).name)}${id===s.breachedGateId?' · Breached Gate':''}</label>`).join('')}</fieldset>`:''}${s.stage==='pokemon'?pokemonBatchChoices(s):''}${s.stage==='candy'?`<p>${s.candyBatch.map(id=>escape(id.replaceAll('-',' '))).join(' · ')}</p>`:''}<p>${s.needsTarget?'Choose the one result this pending Reroll will replace.':s.status==='responding'?'Resolve responses in the Live Referee.':s.status==='accepted'?(s.stage==='token-draft'?'Offers accepted. Choose your Tokens below.':s.stage==='pokemon'?'Result accepted. Confirm your Pokémon below.':s.stage==='candy'?'Batch accepted. Collect your Candies below.':s.stage==='slice'?'Reward accepted. Complete it below.':'Gate accepted. Your reward spin is next.'):(s.stage==='token-draft'?'Keep these offers or reroll the whole batch.':s.stage==='pokemon'?'Keep these results or choose one Pokémon to reroll.':s.stage==='candy'?'Keep these ten Candies or reroll the whole batch.':s.stage==='slice'?'Keep this reward or use a Reroll.':'Keep this Gate or use a Reroll.')}</p><div class="vr-claim-actions">${luckyActions(s)}${s.canReopenScholar?'<button class="secondary-button" data-vr-command="reopen-road-scholar" data-spin-stage="slice">Reopen Road Scholar</button>':''}${s.status==='decision'&&s.canPayRoadToll?'<button data-vr-command="pay-road-toll" data-spin-stage="gate">Reroll Gate · $2,000</button>':''}${s.canReopenFestival?'<button class="secondary-button" data-vr-command="reopen-festival-gates" data-spin-stage="gate">Reopen Gate choice</button>':''}${s.canUndoRoadToll?'<button class="secondary-button" data-vr-command="undo-road-toll" data-spin-stage="gate">Undo Road Toll</button>':''}${s.needsTarget?'<button data-vr-command="select-reroll-option" data-spin-stage="pokemon">Confirm Reroll target</button>':''}${s.status==='decision'&&(!s.personalGateIds||s.festivalOwner)?`<button data-vr-command="accept-spin" data-spin-stage="${s.stage}">${s.stage==='token-draft'?'Accept offers':s.stage==='pokemon'?'Accept result':s.stage==='candy'?'Accept batch':s.stage==='slice'?'Accept reward':'Accept Gate'}</button>${s.tokenId?(s.rerollSources||[{id:s.tokenId}]).map(t=>`<button class="secondary-button" data-vr-command="reroll-spin" data-spin-stage="${s.stage}" data-token-id="${escape(t.id)}">${escape(t.label||'Use Reroll')}</button>`).join(''):''}`:''}</div><p role="status" data-vr-message></p>${s.stage==='gate'&&s.status==='accepted'&&s.canDraw?(s.gateId==='token'&&!s.tokenWheel?'<button data-vr-command="prepare-token-wheel" data-spin-stage="gate">Reveal Token wheel</button>':(s.gateId==='token'&&s.tokenWheel?.status==='ready'?'<div class="vr-claim-actions">'+(s.tokenWheel.loads.length<2?'<button class="secondary-button" data-vr-command="load-token-wheel" data-spin-stage="gate">Load wheel · $2,500</button>':'')+(s.canUndoLoad&&s.tokenWheel.loads.length?'<button class="secondary-button" data-vr-command="undo-token-load" data-spin-stage="gate">Undo last Load</button>':'')+'<button data-vr-command="draw-reward" data-spin-stage="gate">Spin Token wheel</button></div>':'<button data-vr-command="draw-reward" data-spin-stage="gate">Draw reward</button>')):''}</section>`).join('');
      container.querySelector('[data-vr-pokemon]').innerHTML=(info.rolls||[]).filter(r=>r.gateId==='discovery'&&['draft-pick','rare-sighting','lottery-pick'].includes(r.sliceId)&&(!r.gateAcceptedAt||r.sliceAcceptedAt)).map(r=>`<section class="vr-claim" data-vr-roll="${escape(r.id)}"><h3>${escape(catalog.gates.find(g=>g.id==='discovery').slices.find(s=>s.id===r.sliceId).name)}</h3><p>${r.screechGuaranteed?'Guaranteed Pokémon · '+escape(r.pokemonBatch.tier):r.pokemonBatch?escape(r.pokemonBatch.tier):'Generate your Pokémon reward.'}</p>${r.pokemonAcceptedAt&&r.rewardStatus!=='completed'?`<div class="vr-shiny-grid">${r.pokemonBatch.options.map(p=>`<label>${r.sliceId==='lottery-pick'||r.screechGuaranteed?'':`<input type="radio" data-vr-species name="pokemon-${escape(r.id)}" value="${escape(p.speciesId)}">`}${pokemonLabel(p.name)}</label>`).join('')}</div>`:''}<div class="vr-claim-actions">${!r.pokemonBatch?'<button data-vr-command="draw-pokemon">Generate Pokémon</button>':r.rewardStatus==='completed'?(info.canUndoReward?'<button data-vr-command="undo-reward">Undo reward</button>':'Reward received.'):r.screechGuaranteed&&pendingSpin?'Accept the pending spin to collect this Pokémon.':r.pokemonAcceptedAt?'<button data-vr-command="claim">Confirm Pokémon</button>':''}</div><p data-vr-message role="status"></p></section>`).join('');
      const routePanel=container.querySelector('[data-vr-route-choices]');
      routePanel.innerHTML=(info.routeChoiceRewards||[]).map(r=>`<section class="vr-claim" data-vr-roll="${escape(r.rollId)}" data-route-reward="${r.sliceId}"><h3>${r.sliceId==='swarm'?'Swarm':'Type Radar'}</h3><p>${r.completed?'Reward received.':r.guaranteed?'Guaranteed additional Pokémon.':r.ready?(r.sliceId==='swarm'?'Choose up to two Pokémon.':'Choose one matching Pokémon.'):r.started?'Resolve the saved batch above.':r.sliceId==='swarm'?'Choose an available Route.':'Choose a Type to reveal privately.'}</p>${r.completed||r.started&&!r.ready?'':r.guaranteed?`<div class="vr-shiny-grid"><label>${pokemonLabel(r.options[0].name)}</label></div>`:`<div class="vr-shiny-grid" data-max-choices="${r.ready&&r.sliceId==='swarm'?2:1}">${(r.ready?r.options:r.sliceId==='swarm'?r.routes:r.types.map(type=>({type}))).map((p,i)=>`<label><input type="${r.ready&&r.sliceId==='swarm'?'checkbox':'radio'}" name="route-${escape(r.rollId)}" value="${i}" data-route-choice>${r.ready?pokemonLabel(p.name):escape(r.sliceId==='swarm'?'Route '+p.routeNumber:p.type)}</label>`).join('')}</div>`}<div class="vr-claim-actions">${r.completed?(r.canUndo?'<button data-route-command="undo-reward">Undo reward</button>':''):r.guaranteed&&pendingSpin?'Accept the pending spin to collect this Pokémon.':r.ready?`<button data-route-command="claim" data-choice-count="${r.sliceId==='swarm'?0:1}">Confirm Pokémon</button>`:!r.started?`<button data-route-command="${r.sliceId==='swarm'?'prepare-swarm':'reveal-radar'}">${r.sliceId==='swarm'?'Generate Swarm':'Reveal matching Pokémon'}</button>`:''}</div><p data-route-message role="status"></p></section>`).join('');
      routePanel.onclick=async e=>{const button=e.target.closest('[data-route-command]');if(!button)return;const card=button.closest('[data-vr-roll]'),r=info.routeChoiceRewards.find(r=>r.rollId===card.dataset.vrRoll),command=button.dataset.routeCommand;
        const rows=r.ready?r.options:r.sliceId==='swarm'?r.routes:r.types.map(type=>({type}));
        const choices=[...card.querySelectorAll('input:checked')].map(input=>{const p=rows[Number(input.value)];return r.ready?{routeId:p.routeId,residentId:p.residentId}:r.sliceId==='swarm'?{routeId:p.routeId}:{type:p.type};});
        if(card.hasAttribute('aria-busy'))return;const body={command,rollId:r.rollId,...(button.hasAttribute('data-flock-bonus')?{useFlockBonus:true}:{}),...(command!=='undo-reward'?{choices}:{})},signature=JSON.stringify(body);if(button.dataset.signature!==signature){button.dataset.signature=signature;button.dataset.request=crypto.randomUUID();}card.querySelectorAll('button').forEach(b=>b.disabled=true);card.setAttribute('aria-busy','true');card.querySelector('[role="status"]').textContent='Saving…';
        try{await options.onCommand({...body,requestId:button.dataset.request});const updated=await options.onRead();if(updated&&container.isConnected)showClaims(updated);}catch(error){card.querySelector('[data-route-message]').textContent=error.message;card.removeAttribute('aria-busy');card.querySelectorAll('button').forEach(b=>b.disabled=false);card.querySelectorAll('.vr-shiny-grid').forEach(grid=>grid.vrUpdateSelection?.());}
      };
      const missingPanel=container.querySelector('[data-vr-missing-piece]');
      missingPanel.innerHTML=(info.missingPieceChoices||[]).map(r=>`<section class="vr-claim" data-vr-roll="${escape(r.rollId)}"><h3>Missing Piece</h3><p>${escape(r.tier)} · Choose your Pokémon</p>${r.completed?'Reward received.':`<input type="search" data-missing-search placeholder="Search Pokémon" aria-label="Search Missing Piece Pokémon"><div class="vr-shiny-grid">${r.options.map(p=>`<label data-missing-name="${escape(p.name.toLowerCase())}"><input type="radio" data-vr-species name="missing-${escape(r.rollId)}" value="${escape(p.speciesId)}">${pokemonLabel(p.name)}</label>`).join('')}</div>`}<div class="vr-claim-actions">${r.completed?(r.canUndo?'<button data-vr-command="undo-reward">Undo reward</button>':''):'<button data-vr-command="claim" disabled>Confirm Pokémon</button>'}</div><p role="status" data-vr-message></p></section>`).join('');
      missingPanel.oninput=e=>{if(e.target.matches('[data-missing-search]'))for(const row of e.target.closest('[data-vr-roll]').querySelectorAll('[data-missing-name]'))row.hidden=!row.dataset.missingName.includes(e.target.value.toLowerCase().trim());};
      missingPanel.onchange=e=>{if(e.target.matches('[data-vr-species]')){const card=e.target.closest('[data-vr-roll]');if(!card.hasAttribute('aria-busy'))card.querySelector('[data-vr-command=claim]').disabled=false;}};
      const panel=container.querySelector('[data-vr-claims]');
      panel.innerHTML=(info.rolls||[]).filter(r=>r.resultId===info.qualification.resultId&&(!r.gateAcceptedAt||r.sliceAcceptedAt)&&((r.rewardStatus==='completed'&&r.shinyStatus==='pending')||(r.gateId==='chaos'&&r.sliceId==='game-master'&&r.sliceAcceptedAt)||(r.gateId==='chaos'&&r.sliceId==='migration'&&r.rewardStatus==='completed'&&(r.shinyStatus==='pending'||r.shinyOutcome))||(r.gateId==='risk'&&r.rewardStatus==='completed'&&(r.shinyStatus==='pending'||r.shinyOutcome))||(r.gateId==='sanctuary'&&['insurance-policy','guardian-angel','witness-protection'].includes(r.sliceId)&&r.sliceAcceptedAt)||(r.gateId==='sanctuary'&&['protection-package','safe-haven','protective-custody','jailbreak','full-recovery','ceasefire'].includes(r.sliceId)&&r.rewardStatus==='completed'&&(r.shinyStatus==='pending'||r.shinyOutcome))||(r.gateId==='city'&&['black-market-access','reassignment-office','estate-office','fusion-lab','vending-machine','dragon-s-den','sanctions-office','repo-office','swap-meet','department-store-vip','battle-frontier-vip','route-pass','bulletin-board-insider','pok-mon-center-platinum','ranger-contract','graveyard-license','high-roller','headstart'].includes(r.sliceId)&&r.sliceAcceptedAt)||(r.gateId==='token'&&['token-vault','token-draft','token-contract'].includes(r.sliceId)&&r.rewardStatus==='completed'&&(r.shinyStatus==='pending'||r.shinyOutcome))||(r.gateId==='token'&&['normal-token-combined','ditto-duo','double-draw','triple-draw'].includes(r.sliceId)&&r.sliceAcceptedAt)||(r.gateId==='discovery'&&(r.sliceId==='route-explorer'||['survey-team','uncharted-territory','deep-expedition','draft-pick','rare-sighting','lottery-pick','missing-piece','swarm','type-radar'].includes(r.sliceId)&&r.rewardStatus==='completed'&&(r.shinyStatus==='pending'||r.shinyOutcome)))||(r.gateId==='mastery'&&['move-injection','almost-any-ability','inheritance','experimentation','move-draft','ability-draft','stab-technique','dna-splice','tera-crown','masterpiece'].includes(r.sliceId)&&r.rewardStatus==='completed'&&(r.shinyStatus==='pending'||r.shinyOutcome))||((r.gateId==='control'&&r.sliceId==='restriction-order'||r.gateId==='roster'&&['new-tricks','forced-trade','end-of-the-road','hostile-takeover','loan-shark','musical-chairs','roster-roulette','waiver-claim'].includes(r.sliceId))&&r.rewardStatus==='completed'&&(r.shinyStatus==='pending'||r.shinyOutcome))||(r.gateId==='control'&&r.sliceId==='control-package'&&r.sliceAcceptedAt)||(r.gateId==='identity'&&(['rebrand-token','roll-a-perk'].includes(r.sliceId)||['perk-ascension','promotion'].includes(r.sliceId)&&r.rewardStatus==='completed'&&(r.shinyStatus==='pending'||r.shinyOutcome)))||(r.gateId==='training'&&(['starter-pack','headstart','fast-track','candy-jar'].includes(r.sliceId)||(['action-replay','lake-of-rage','battle-certification','ace-pass','intensive-training','power-level','rare-candy-xl'].includes(r.sliceId)&&r.rewardStatus==='completed'&&(r.shinyStatus==='pending'||r.shinyOutcome)))))).map(r=>r.rewardStatus==='completed'&&r.shinyStatus==='pending'?shinyReveal(r,info,info.canUndoReward):`<section class="vr-claim" data-vr-roll="${escape(r.id)}"><h3>${escape(catalog.gates.find(g=>g.id===r.gateId)?.slices.find(s=>s.id===r.sliceId)?.name||'Saved reward')}</h3>${r.sliceId==='game-master'?'<p>Shape next Gym’s Event and Modifiers. Gain City access and +1 Action for the next three Gyms, up to five Actions per Gym.</p>':''}${r.sliceId==='roll-a-perk'?'<p>Receive one normal three-choice Perk offer. Choose below after collecting it.</p>':''}${r.gateId==='control'&&r.sliceId==='control-package'?'<p>1 Ban Token + 1 Unban Token. Bank them now; use them when needed.</p>':''}${r.gateId==='city'&&['black-market-access','reassignment-office','estate-office','fusion-lab','vending-machine','dragon-s-den','sanctions-office','repo-office','swap-meet','department-store-vip','battle-frontier-vip','route-pass','bulletin-board-insider','pok-mon-center-platinum','ranger-contract','graveyard-license','high-roller'].includes(r.sliceId)?(r.sliceId==='high-roller'?'<p>High Roller for three Gyms, starting next Gym. Start each visit with $5,000 House Credit; a complete loss grants $1,500 toward another eligible game.</p>':r.sliceId==='ranger-contract'?'<p>Ranger Contract for three Gyms, starting next Gym. Inspect two revealed Pokémon per opponent and pay half price for Ranger Field Services.</p>':r.sliceId==='graveyard-license'?'<p>Graveyard License for three Gyms, starting next Gym. Gain 25% more Destroy Value and choose from four effects per Rite.</p>':r.sliceId==='pok-mon-center-platinum'?'<p>Platinum for three Gyms, starting next Gym. Free Curse/Restrict treatment, $4,000 Restoration Credit and one free Emergency Immunity per visit.</p>':r.sliceId==='bulletin-board-insider'?'<p>Bulletin Board Insider for three Gyms, starting next Gym. Reveal six Quests, keep three, and retain your free reroll.</p>':r.sliceId==='route-pass'?'<p>Route Pass for three Gyms, starting next Gym. Two free encounters per Route Action.</p>':r.sliceId==='battle-frontier-vip'?'<p>Battle Frontier VIP for three Gyms, starting next Gym. Five offers, a guaranteed Rare and $5,000 Training Credit per visit.</p>':r.sliceId==='department-store-vip'?'<p>Department Store VIP for three Gyms, starting next Gym. Five Clearance offers, one free product and three full-value sales per visit.</p>':r.sliceId==='vending-machine'?'<p>Access starts next Gym: up to three visits over three Gyms. Choose one of three revealed offers per visit.</p>':r.sliceId==='black-market-access'?'<p>One Black Market visit next Gym. Visit costs are paid when used.</p>':'<p>Access starts next Gym, for up to three Gyms and three visits. The location may close after a visit. Costs are paid when used.</p>'):r.sliceId==='witness-protection'?'<p>Protect your Trainer and inventory from opposing negative effects for the next two Gyms. Your Pokémon remain targetable.</p>':r.sliceId==='guardian-angel'?'<p>Negate one negative effect against you or one Pokémon each Gym for the next two Gyms. Each Guardian Angel protects separately.</p>':r.sliceId==='insurance-policy'?'<p>Prevent one forced Pokémon loss each Gym for the next three Gyms. Each policy protects separately.</p>':r.sliceId==='triple-draw'?'<p>3 additional Token Gate spins</p>':r.sliceId==='double-draw'?'<p>2 additional Token Gate spins</p>':r.sliceId==='ditto-duo'?'<p>2 Ditto Tokens</p>':r.sliceId==='route-explorer'?'<p>3 Extra Encounter Tokens</p>':r.sliceId==='starter-pack'?'<p>1 Badge · 1 Extra Encounter · 2 Rerolls</p>':r.sliceId==='headstart'?'<p>+1 Action for the next two Gyms</p>':r.sliceId==='fast-track'?'<p>Your Natural Battle Tier is one tier higher next Gym.</p>':''}<p>${r.rewardStatus==='completed'?'Reward received.':'Ready to collect.'}</p>${r.shinyOutcome?`<p>${r.shinyOutcome==='awarded'?'✦ Shiny bonus awarded.':'No eligible Pokémon — Shiny bonus expired.'}</p>`:''}<div class="vr-claim-actions">${r.rewardStatus!=='completed'?(r.sliceId==='candy-jar'&&!r.candyBatch?'<button data-vr-command="draw-candies">Draw ten Candies</button>':r.sliceId==='candy-jar'&&!r.candyAcceptedAt?'':'<button data-vr-command="claim">Collect reward</button>'):info.canUndoReward?'<button class="secondary-button" data-vr-command="undo-reward">Undo reward</button>':''}${r.shinyOutcome&&info.canUndoReward?'<button class="secondary-button" data-vr-command="undo-shiny">Undo Shiny</button>':''}</div><p role="status" data-vr-message></p></section>`).join('');
      panel.innerHTML+=(info.perkRewardOffers||[]).map(o=>root.luckyPerkControls?.(o.rollId,true) || '<section class="vr-claim"><h3>Choose your Perk</h3><div class="perk-choice-grid">'+o.choices.map(p=>'<button class="perk-choice-card perk-choice-'+escape(p.tier.toLowerCase())+'" data-vr-perk-offer="'+escape(o.rollId)+'" data-vr-perk-id="'+escape(p.perkId)+'"><span>'+escape({A:'Crystal',B:'Gold',C:'Silver'}[p.tier])+'</span><strong>'+escape(p.perkName)+'</strong><small>'+escape(p.description)+'</small></button>').join('')+'</div>'+(root.luckyPerkControls?.(o.rollId)||'')+'</section>').join('');
      panel.onchange=e=>{const card=e.target.closest('[data-vr-roll]');const button=card?.querySelector('[data-vr-command="choose-shiny"]');if(button&&!card.hasAttribute('aria-busy'))button.disabled=false;};
      const comparingBatches=new Set((info.spinChoices||[]).filter(s=>s.waitingBatchLucky).map(s=>s.rollId));
      panel.innerHTML+=(info.rolls||[]).filter(r=>!comparingBatches.has(r.id)&&(r.gateId==='risk'&&r.riskMode==='draft'||r.gateId==='token'&&['token-draft','token-vault'].includes(r.sliceId)||r.gateId==='sanctuary'&&r.sliceId==='protection-package')&&r.sliceAcceptedAt).map(r=>'<section class="vr-claim" data-vr-roll="'+escape(r.id)+'"><h3>'+ (r.sliceId==='protection-package'?'Protection Package':r.sliceId==='token-vault'?'Token Vault':'Token Draft') +'</h3>'+(!r.tokenDraft?'<p>Reveal '+(r.gateId==='risk'?3:r.sliceId==='protection-package'?5:r.sliceId==='token-vault'?8:6)+' Tokens, then choose '+(r.gateId==='risk'?1:r.sliceId==='token-vault'?4:3)+'.</p><button data-vr-command="draw-token-draft">Reveal offers</button>':r.rewardStatus==='completed'?'<p>Tokens collected.</p>'+(info.canUndoReward?'<button data-vr-command="undo-reward">Undo reward</button>':''):'<p>'+(r.tokenDraftAcceptedAt?'Choose '+(r.gateId==='risk'?1:r.sliceId==='token-vault'?4:3)+' Tokens.':'Accept the draft above, or use a Reroll to replace all offers.')+'</p><div class="vr-shiny-grid">'+r.tokenDraftOffers.map(t=>'<label><input type="checkbox" data-vr-draft-choice value="'+escape(t.id)+'" '+(!r.tokenDraftAcceptedAt?'disabled':'')+'>'+escape(t.name)+'</label>').join('')+'</div><div class="vr-claim-actions"><span data-vr-draft-count>0 of '+(r.gateId==='risk'?1:r.sliceId==='token-vault'?4:3)+' selected</span><button data-vr-command="claim" data-vr-draft-claim data-choice-count="'+(r.gateId==='risk'?1:r.sliceId==='token-vault'?4:3)+'" disabled>Collect Tokens</button></div>')+'<p data-vr-message role="status"></p></section>').join('');
      panel.innerHTML+=(info.rolls||[]).filter(r=>r.gateId==='token'&&r.sliceId==='token-contract'&&r.sliceAcceptedAt).map(r=>'<section class="vr-claim" data-vr-roll="'+escape(r.id)+'"><h3>Token Contract</h3>'+(r.rewardStatus==='completed'?'<p>Tokens collected. Unused credit has expired.</p>'+(info.canUndoReward?'<button data-vr-command="undo-reward">Undo reward</button>':''):'<p>$15,000 Token Credit · unused credit expires on confirmation.</p><label>Find a Token<input data-vr-contract-search placeholder="Search Tokens"></label><div class="vr-shiny-grid" style="max-height:42vh;overflow:auto;scrollbar-width:none">'+r.tokenContractOffers.map(t=>'<label data-vr-contract-row data-name="'+escape(t.name.toLowerCase())+'"><strong>'+escape(t.name)+'</strong><small> $'+t.price.toLocaleString()+'</small><input type="number" min="0" max="'+Math.floor(15000/t.price)+'" step="1" value="0" aria-label="'+escape(t.name)+' quantity" data-vr-contract-quantity data-price="'+t.price+'" data-token-id="'+escape(t.id)+'"></label>').join('')+'</div><div class="vr-claim-actions"><span data-vr-contract-credit>$15,000 remaining · $15,000 will expire</span><button data-vr-command="claim" data-vr-contract-claim>Finish without Tokens</button></div>')+'<p data-vr-message role="status"></p></section>').join('');
      panel.innerHTML+=(info.rolls||[]).filter(r=>r.tokenQueue&&(r.tokenQueue.remaining||r.tokenQueue.activeRollId)).map(r=>'<section class="vr-claim" data-vr-roll="'+escape(r.id)+'"><h3>Token Gate bonus spins</h3><p>'+r.tokenQueue.remaining+' remaining'+(r.tokenQueue.activeRollId?' · Finish the current reward below.':'')+'</p><div class="vr-claim-actions">'+(!r.tokenQueue.activeRollId?'<button data-vr-command="next-token-spin" data-spin-stage="slice">Spin again</button>':info.canUndoReward?'<button class="secondary-button" data-vr-command="undo-token-spin" data-spin-stage="slice">Undo current bonus spin</button>':'')+'</div><p data-vr-message role="status"></p></section>').join('');
      if(info.canUseFlockBonus){
        for(const card of container.querySelectorAll('[data-vr-pokemon] [data-vr-roll], [data-vr-missing-piece] [data-vr-roll], [data-vr-route-choices] [data-vr-roll]')){
          const confirm=card.querySelector('[data-vr-command="claim"],[data-route-command="claim"]');
          if(!confirm)continue;
          const labels=[...card.querySelectorAll('.vr-shiny-grid label')];
          const flying=labels.filter(label=>root.getPokemonTypes(label.querySelector('.vr-option-name').textContent).some(t=>t.toLowerCase()==='flying'));
          if(!flying.length)continue;
          const button=document.createElement('button');
          button.type='button';
          if(confirm.hasAttribute('data-route-command'))button.dataset.routeCommand='claim';else button.dataset.vrCommand='claim';
          button.dataset.flockBonus='';
          button.className='secondary-button';button.textContent='Confirm with Flock Bonus';
          const update=()=>{button.hidden=!flying.some(label=>!label.querySelector('input')||label.querySelector('input').checked);};
          confirm.after(button);card.addEventListener('change',update);update();
        }
      }
      prepareChoiceGrids(container);
      presentation?.update(info);
    }
    container.oninput=event=>{const card=event.target.closest('[data-vr-roll]');if(!card)return;if(event.target.matches('[data-vr-contract-search]')){for(const row of card.querySelectorAll('[data-vr-contract-row]'))row.style.display=row.dataset.name.includes(event.target.value.toLowerCase())?'':'none';return;}if(!event.target.matches('[data-vr-contract-quantity]'))return;let spent=0,valid=true;for(const input of card.querySelectorAll('[data-vr-contract-quantity]')){const q=Number(input.value);valid&&=Number.isSafeInteger(q)&&q>=0;spent+=q*Number(input.dataset.price);}const remaining=15000-spent;card.querySelector('[data-vr-contract-credit]').textContent=remaining>=0?'$'+remaining.toLocaleString()+' remaining · $'+remaining.toLocaleString()+' will expire':'Over budget';const button=card.querySelector('[data-vr-contract-claim]');button.disabled=!valid||remaining<0;button.textContent=spent?'Collect selected Tokens':'Finish without Tokens';};
    container.onchange=event=>{if(event.target.matches('[data-vr-placement]')){changePlacement(event);return;}if(!event.target.matches('[data-vr-draft-choice]'))return;const card=event.target.closest('[data-vr-roll]'),checked=card.querySelectorAll('[data-vr-draft-choice]:checked');if(card.hasAttribute('aria-busy'))return;card.querySelector('[data-vr-draft-count]').textContent=checked.length+' of '+card.querySelector('[data-vr-draft-claim]').dataset.choiceCount+' selected';card.querySelector('[data-vr-draft-claim]').disabled=checked.length!==Number(card.querySelector('[data-vr-draft-claim]').dataset.choiceCount);};
    container.onclick = async event => {
      const luckyOffer=event.target.closest('[data-lucky-offer]');
      if(luckyOffer)return root.decideLuckyPerkOffer(luckyOffer);
      const perk=event.target.closest('[data-vr-perk-offer]');if(perk){root.choosePerkRoll(perk.dataset.vrPerkOffer,perk.dataset.vrPerkId);return;}
      const action=event.target.closest('[data-vr-command]');
      if(action&&options.onCommand) {
        if(['draw-reward','choose-road-scholar','next-token-spin','pay-road-toll'].includes(action.dataset.vrCommand))presentation?.expectSpin();
        const card=action.closest('[data-vr-roll]'),message=card.querySelector('[data-vr-message]');
        if(card.hasAttribute('aria-busy'))return;const selected=card.querySelector('input:checked');
        const command={...(action.dataset.scholarIndex!==undefined?{optionIndex:Number(action.dataset.scholarIndex)}:{}),...(action.dataset.spinStage==='gate'&&action.dataset.vrCommand!=='undo-spin-lucky'&&card.querySelector('[data-festival-slot]:checked')?{optionIndex:Number(card.querySelector('[data-festival-slot]:checked').value)}:{}),...(action.hasAttribute('data-vr-contract-claim')?{choices:[...card.querySelectorAll('[data-vr-contract-quantity]')].filter(input=>Number(input.value)>0).map(input=>({tokenId:input.dataset.tokenId,quantity:Number(input.value)}))}:{}),...(action.hasAttribute('data-vr-draft-claim')?{choices:[...card.querySelectorAll('[data-vr-draft-choice]:checked')].map(input=>({tokenId:input.value}))}:{}),...(['reroll-spin','select-reroll-option','use-batch-lucky'].includes(action.dataset.vrCommand)&&action.dataset.spinStage==='pokemon'?{optionIndex:Number(card.querySelector('[data-vr-reroll-index]:checked')?.value)}:{}),command:action.dataset.vrCommand,...(action.hasAttribute('data-flock-bonus')?{useFlockBonus:true}:{}),rollId:card.dataset.vrRoll,...(action.dataset.spinStage?{spinStage:action.dataset.spinStage}:{}),...(action.dataset.tokenId?{tokenId:action.dataset.tokenId}:{}),...(selected?.hasAttribute('data-vr-species')&&action.dataset.vrCommand==='claim'?{choices:[{speciesId:selected.value}]}:{}),...(selected&&action.dataset.vrCommand==='choose-shiny'?{pokemonId:selected.value}:{})};
        // A correction can replace an option without changing its index.
        if(action.dataset.batchIndex!==undefined)command.optionIndex=Number(action.dataset.batchIndex);
        const batchCommand=command.command.endsWith('-spin-lucky')||command.command.endsWith('-batch-lucky')||['candy','token-draft','pokemon'].includes(command.spinStage)||action.hasAttribute('data-vr-draft-claim');
        if((batchCommand||action.dataset.scholarIndex!==undefined||command.command==='undo-scholar-lucky')&&renderedVersion>=0)
          command.expectedVersion=renderedVersion;
        const signature=JSON.stringify(command);
        if(action.dataset.signature!==signature){action.dataset.signature=signature;action.dataset.request=crypto.randomUUID();}
        card.querySelectorAll('button').forEach(b=>b.disabled=true);card.setAttribute('aria-busy','true');card.querySelector('[role="status"]').textContent='Saving…';
        const recipient=command.command==='choose-shiny' && selected &&
          {id:selected.value,name:selected.closest('label').querySelector('.vr-option-name').textContent};
        try{
          await options.onCommand({...command,requestId:action.dataset.request});
          const info=await options.onRead();
          if(info && container.isConnected && container.vrTurn===turn){
            turn.show(info);
            const roll=info.rolls?.find(r=>r.id===command.rollId);
            if(recipient && roll?.shinyOutcome==='awarded' && roll.shinyPokemonId===recipient.id && options.isVisible?.())
              celebrateShiny(container,recipient);
          }
        }
        catch(error){message.textContent=error.message;card.removeAttribute('aria-busy');card.querySelectorAll('button').forEach(b=>b.disabled=false);card.querySelectorAll('.vr-shiny-grid').forEach(grid=>grid.vrUpdateSelection?.());}
        return;
      }
      const decision=event.target.closest('[data-gate-decision]');
      if(decision){
        decision.disabled=true;
        try{await options.onCommand({command:decision.dataset.gateDecision,...(decision.dataset.gateDecision==='choose-event-gate'?{gateId:container.querySelector('[data-event-gate]').value}:{})});options.onGateChanged();}
        catch(error){container.querySelector('[data-vr-saved-status]').textContent=error.message;decision.disabled=false;}
        return;
      }
      const toolbarButton = event.target.closest("[data-vr-start], [data-vr-saved], [data-vr-extra]");
      if (toolbarButton && options.onRead) {
        if (toolbarButton.disabled) return;
        const extraId = toolbarButton.dataset.vrExtra;
        const start = toolbarButton.hasAttribute("data-vr-start") || Boolean(extraId);
        if(turn.busy)return;
        if(start)presentation?.expectSpin();
        if (start && (!options.canStart || !options.onCommand)) return;
        for (const button of container.querySelectorAll("[data-vr-start], [data-vr-saved], [data-vr-extra]")) button.disabled = true;
        const current = () => container.isConnected && container.vrTurn===turn &&
          (container.vrGeneration===generation || (start && turn.canStart && options.isVisible?.()));
        if(start){
          turn.busy=true;
          spinFeedback("Starting your spin...");
        }
        const writeStatus = message => {
          const line = current() && container.querySelector("[data-vr-saved-status]");
          if (line) line.textContent = message;
        };
        try {
          let info = await options.onRead();
          if (!info || !current()) return;
          const currentRolls = value => value.rolls.filter(roll => roll.resultId === value.qualification.resultId);
          const baseStarted = value => value.qualification.forfeitedBase || currentRolls(value).some(roll =>
            roll.source === "base" || roll.id === `victory-road:${value.qualification.resultId}:${playerId}:base`);
          if(!extraId&&!choice&&info.eventGateChoice&&!baseStarted(info)){
            render(container,state,playerId,{...options,eventGateChoice:info.eventGateChoice});return;
          }
          if (extraId) {
            if (!info.qualification.ready) throw new Error(info.qualification.reason);
            if (container.dataset.extraEntitlement !== extraId) {
              container.dataset.extraEntitlement = extraId;
              container.dataset.extraRequest = crypto.randomUUID();
            }
            await options.onCommand({command: 'start', entitlementId: extraId, requestId: container.dataset.extraRequest});
            info = await options.onRead();
            if (!info || !current()) return;
          } else if (start && !baseStarted(info)) {
            if (!info.qualification.ready) throw new Error(info.qualification.reason);
            turn.requestId ||= crypto.randomUUID();
            await options.onCommand({ command: "start", requestId: turn.requestId });
            info = await options.onRead();
            if (!info || !current()) return;
          }
          turn.show(info);
          if(start)spinFeedback('');
          if (baseStarted(info)) {
            container.dataset.baseStarted = "true";
            const button = container.querySelector("[data-vr-start]");
            if (button) button.hidden = true;
          }
          writeStatus('Saved rewards are up to date.');
        } catch (error) {
          writeStatus(error.message);
          if(start)spinFeedback(error.message || "Spin unavailable. Please retry.");
        } finally {
          if(start){
            turn.busy=false;
            spinFeedback(turn.message==="Starting your spin..." ? "" : turn.message);
          }
          if (current()) for (const button of container.querySelectorAll("[data-vr-start], [data-vr-saved]")) button.disabled = false;
          if (current() && extraId && toolbarButton.isConnected) toolbarButton.disabled = false;
        }
        return;
      }
      const button = event.target.closest("[data-vr-gate]");
      if (!button || !container.contains(button)) return;
      container.dataset.gate = button.dataset.vrGate;
      updateExplorer();
      container.querySelector(`[data-vr-gate="${button.dataset.vrGate}"]`).focus();
    };
    if(options.isVisible?.()&&options.onRead)refresh().catch(reportReadError);
  }

  root.VictoryRoadUI = Object.freeze({ render });
})(globalThis);

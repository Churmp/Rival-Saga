// Presentation only. Every picker starts with the caller's legal choices.
window.BattleChoiceCards = (() => {
  "use strict";
  const labels = {...SagaBattleChoices.labels, ...SagaBattleChoices.moveLabels};
  const esc = value => escapeHtml(String(value ?? ""));
  const detail = ability => ability.shortDesc || ability.description || ability.effect || "Effect unavailable.";
  const fullDetail = ability => ability.description || ability.effect || detail(ability);
  const stat = (label, value) => '<span class="bc-stat"><small>'+label+'</small> '+esc(value)+'</span>';

  function moveTools(category = "", order = "best", type = "") {
    const select = (key,label,options,current) => '<select data-bc-'+key+' aria-label="'+label+'">'+
      options.map(([value,text])=>'<option value="'+value+'"'+(current===value?' selected':'')+'>'+text+'</option>').join("")+'</select>';
    return '<div class="bc-sort">'+
      select("type","Move type",[["","All types"],...tmTypeOrder.filter(t=>t!=="All"&&t!=="Unknown").map(t=>[t,t])],type)+
      select("category","Move category",[["","Category"],["Physical","Physical"],["Special","Special"],["Status","Status"]],category)+
      select("order","Order moves",[["best","Best first"],["power","Power ↓"],["power-asc","Power ↑"],
        ["accuracy","Accuracy ↓"],["accuracy-asc","Accuracy ↑"]],order)+'</div>';
  }

  // Move the existing nodes so focus order follows the visible order, keeping
  // donor IDs, offer indices, click handlers and draft selections intact.
  function arrange(grid, order) {
    if (!grid || (grid.dataset.appliedOrder || "best") === order) return;
    const rows = Array.from(grid.children, node => {
      const move = node.querySelector(".bc-move");
      return {node, name:move?.dataset.moveName || node.querySelector(".bc-name,strong")?.textContent || "",
        tier:node.dataset.tier || node.dataset.csTier, power:move?.dataset.power, accuracy:move?.dataset.accuracy};
    });
    rows.sort((a,b) => SagaBattleChoices.compareMoves(a,b,order));
    grid.append(...rows.map(row => row.node));
    grid.dataset.appliedOrder = order;
    grid.scrollTop = 0;
  }

  function matchesMove(card, category, type) {
    if (!type && !category) return true;
    const data = card.querySelector(".bc-move")?.dataset;
    return !!data && (!category || data.category === category) && (!type || data.moveType === type);
  }

  // Inline training screens share the controls but own their text searches.
  function filterTraining(grid, matches = () => true) {
    const tools = grid.previousElementSibling;
    const category = tools.querySelector("[data-bc-category]").value;
    const type = tools.querySelector("[data-bc-type]").value;
    arrange(grid, tools.querySelector("[data-bc-order]").value);
    let count = 0;
    for (const card of grid.children) {
      card.hidden = !matchesMove(card,category,type) || !matches(card);
      if (!card.hidden) count++;
    }
    grid.classList.toggle("bc-empty", !count);
    grid.scrollTop = 0;
    return count;
  }

  document.addEventListener("change", event => {
    const tools = event.target.closest?.(".bc-sort");
    const grid = tools?.nextElementSibling;
    if (!grid?.matches(".bc-training,.plot-grid")) return;
    const input = grid.closest(".frontier-picker,.class-tm-choice,.plot-picker,.live-referee-game-screen")?.querySelector("[data-frontier-filter],[data-class-tm-filter],[data-plot-filter],[data-blackbelt-search],[data-feed-search]");
    if (input) input.dispatchEvent(new Event("input",{bubbles:true}));
    else filterTraining(grid);
  });

  function content(entry, preview = false) {
    const {name, ability, tier} = entry;
    const pending = !ability && !pokemonBuildDataReady() && entry.row?.type;
    const data = ability ? teambuilderAbilityData(name) : pending ? entry.row : teambuilderMoveData(name);
    const title = '<span class="bc-name">'+esc(name)+'</span>';
    const tag = '<span class="bc-tier" data-rank="'+tier+'">'+labels[tier]+'</span>';
    if (ability) {
      return '<span class="bc-top">'+title+tag+'</span>'+
        (preview ? '' : '<span class="bc-effect">'+esc(detail(data))+'</span>');
    }
    const type = String(data.type || "").toLowerCase();
    const tone = /^[a-z]+$/.test(type) ? ' style="--bc-tone:var(--dex-'+type+',var(--brand))"' : '';
    const placeholder = pending ? ' data-pending-move="'+esc(name)+'"' : '';
    return '<span class="bc-move" data-move-name="'+esc(name)+'" data-move-type="'+esc(data.type)+'" data-category="'+esc(data.category)+
      '" data-power="'+esc(data.power)+'" data-accuracy="'+esc(data.accuracy)+'"'+tone+placeholder+'>'+title+
      '<span class="bc-facts">'+renderTeambuilderMoveType(data)+
      '<span class="bc-category">'+renderTeambuilderMoveCategory(data,"icon")+esc(data.category || "-")+'</span>'+tag+
      stat("Pow",teambuilderMoveValue(data.power))+stat("Acc",teambuilderMoveAccuracyValue(data))+
      stat("PP",teambuilderMovePpValue(data))+'</span>'+
      '<span class="bc-effect">'+esc(entry.row?.description || teambuilderMoveDescription(data))+'</span></span>';
  }

  function picker(section, title, entries, selected, pick) {
    const ranks = [...new Set(entries.map(e => e.tier))];
    const abilities = entries.every(e => e.ability);
    const moves = entries.every(e => !e.ability);
    const filters = '<select aria-label="Filter by tier"><option value="">All tiers</option>'+
      ranks.map(t => '<option value="'+t+'">'+labels[t]+'</option>').join('')+'</select>';
    section.classList.add("bc-picker");
    section.innerHTML = '<h3>'+esc(title)+'<small role="status"></small></h3>'+
      '<div class="bc-tools"><input type="search" autocomplete="off" placeholder="'+
      (abilities?'Name or effect':'Name, type or effect')+'" aria-label="Search '+esc(title)+'">'+filters+'</div>'+
      (abilities ? "" : moveTools())+
      '<div class="bc-results" tabindex="0" aria-label="'+esc(title)+'"></div>';
    const results = section.querySelector(".bc-results");
    const query = section.querySelector("input");
    const filter = section.querySelector("select");
    const category = section.querySelector("[data-bc-category]");
    const type = section.querySelector("[data-bc-type]");
    const order = section.querySelector("[data-bc-order]");
    const count = section.querySelector('[role="status"]');
    const preview = document.createElement("div");
    preview.className = "bc-preview";
    if (!moves) section.append(preview);
    let chosen;
    const items = entries.map(entry => {
      const button = document.createElement("button");
      const kind = entry.ability ? "ability" : "move";
      button.type = "button";
      button.className = "bc-card";
      button.dataset.choice = kind;
      button.dataset.name = entry.name;
      button.dataset.tier = entry.tier;
      button.innerHTML = content(entry, abilities) + (entry.source ? '<span class="bc-source">'+esc(entry.source)+'</span>' : '');
      const info = entry.ability ? fullDetail(teambuilderAbilityData(entry.name)) : "";
      if (info) button.setAttribute("aria-description", info);
      const match = [entry.name, button.textContent, info, button.querySelector('[role="img"]')?.ariaLabel].join(" ").toLowerCase();
      const item = {button, entry, info, match};
      if (entry === selected) chosen = item;
      button.setAttribute("aria-pressed", String(entry === selected));
      button.onfocus = () => show(item);
      button.onpointerenter = () => show(item);
      button.onclick = () => {
        chosen?.button.setAttribute("aria-pressed","false");
        chosen = item;
        button.setAttribute("aria-pressed","true");
        show(item);
        pick(entry);
      };
      results.append(button);
      return item;
    });
    function show(item) {
      if (moves) return;
      const active = item?.info && !item.button.hidden ? item : chosen?.info && !chosen.button.hidden ? chosen : items.find(i=>!i.button.hidden && i.info);
      preview.hidden = !active;
      if (active) preview.innerHTML = '<b>'+esc(active.entry.name)+'</b> '+esc(active.info);
    }
    function update() {
      const words = query.value.trim().toLowerCase().split(/\s+/);
      if (order) arrange(results,order.value);
      let visible = 0;
      for (const {button,entry,match} of items) {
        button.hidden = !matchesMove(button,category?.value,type?.value)
          || !!(filter.value && entry.tier !== filter.value) || !words.every(word => match.includes(word));
        if (!button.hidden) visible++;
      }
      count.textContent = visible+' / '+entries.length;
      results.classList.toggle("bc-empty", !visible);
      results.scrollTop = 0;
      show(items.find(i => !i.button.hidden));
    }
    results.onpointerleave = () => show(items.find(i=>i.button === document.activeElement));
    results.onfocusout = event => { if (!results.contains(event.relatedTarget)) show(); };
    query.oninput = filter.onchange = update;
    if (order) order.onchange = category.onchange = type.onchange = update;
    update();
    if (chosen) show(chosen);
  }

  // Add after the field's label. Retain the select and dispatch its usual change,
  // including exact source values when two donors offer the same Ability.
  function browse(kind) {
    const label = kind === "ability" ? "Browse Abilities" : kind === "move" ? "Browse moves" : "Browse rewards";
    return '<button type="button" class="ghost-button bc-open" aria-haspopup="dialog" data-bc-open="'+kind+'">'+label+'</button>';
  }

  function open(select, kind, title, suggestions = null) {
    if (!select || select.disabled || !select.isConnected) return;
    const dialog = document.createElement("dialog");
    dialog.className = "host-controls-dialog bc-dialog";
    dialog.setAttribute("aria-label",title);
    dialog.innerHTML = '<header><h2>'+esc(title)+'</h2><button class="ghost-button" type="button" data-cancel>Close</button></header>'+
      '<section>Loading details…</section><footer class="host-controls-footer"><span aria-live="polite"></span>'+
      '<button class="buy-button" type="button" disabled data-use>Use selection</button></footer>';
    const confirm = dialog.querySelector("[data-use]");
    const summary = dialog.querySelector("footer span");
    const origin = currentBackendGameId();
    const epoch = backendSync.saveIdentityEpoch;
    const panel = select.closest("#liveRefereePanel");
    const owner = activePlayer()?.id;
    const version = backendSync.version;
    function valid() {
      if (origin !== currentBackendGameId() || epoch !== backendSync.saveIdentityEpoch || owner !== activePlayer()?.id) return false;
      // The first data load can redraw the Referee. Reconnect only to the same
      // unambiguous field and recipient, with all legal choices still intact.
      if (!suggestions && !select.isConnected && panel?.isConnected && version === backendSync.version) {
        const same = [...panel.querySelectorAll("select")].filter(next =>
          next.name === select.name && JSON.stringify(next.dataset) === JSON.stringify(select.dataset)
          && next.closest("[data-training-context]")?.dataset.trainingContext === select.closest("[data-training-context]")?.dataset.trainingContext
          && next.options.length === select.options.length
          && [...next.options].every((option,i) => option.value === select.options[i].value));
        if (same.length === 1) select = same[0];
      }
      return select.isConnected && !select.disabled;
    }
    const observer = new MutationObserver(() => { if (!valid()) dialog.close(); });
    observer.observe(document.body,{subtree:true,childList:true});
    dialog.onclose = () => { observer.disconnect(); dialog.remove(); };
    dialog.querySelector("[data-cancel]").onclick = () => dialog.close();
    document.body.append(dialog);
    dialog.showModal();
    ensurePokemonBuildDataLoaded({renderOnLoad:false}).then(() => {
      if (!dialog.open || !valid()) return dialog.close();
      const rows = suggestions ? suggestions().map(name=>({name,kind})) : Array.from(select.options).filter(o=>o.value && !o.disabled && !o.parentElement.disabled).map(option => ({
        name:option.dataset.battleName || option.textContent.trim(),
        kind:option.dataset.battleKind || option.dataset.kind || kind,
        option
      }));
      const recipient = select.dataset.recipientId && findPokemonRecord(select.dataset.recipientId);
      const entries = SagaBattleChoices.ranked(rows,null,recipient).map(entry => {
        const parent = entry.row.option?.parentElement;
        return {...entry, source:entry.row.option?.dataset.battleSource || (kind === 'mixed' && parent?.tagName === "OPTGROUP" ? parent.label : "")};
      });
      let selected = entries.find(e => suggestions ? e.name===select.value : e.row.option.selected);
      function choose(entry) {
        selected = entry;
        summary.textContent = entry.name + (entry.source ? ' · '+entry.source : '');
        confirm.disabled = false;
      }
      if (selected) choose(selected);
      picker(dialog.querySelector("section"),"Choose one",entries,selected,choose);
      dialog.querySelector("input").focus({preventScroll:true});
      confirm.onclick = () => {
        if (suggestions) {
          if (valid() && selected) {
            select.value = selected.name;
            select.dispatchEvent(new Event("input",{bubbles:true}));
            select.dispatchEvent(new Event("change",{bubbles:true}));
          }
          dialog.close();
          return;
        }
        const original = selected?.row.option;
        const option = valid() && original && select.options[original.index];
        if (option && option.value === original.value && !option.disabled && !option.parentElement.disabled) {
          select.selectedIndex = option.index;
          select.dispatchEvent(new Event("change",{bubbles:true}));
        }
        dialog.close();
      };
    });
  }
  document.addEventListener("click",event => {
    const button = event.target.closest?.("[data-bc-open]");
    if (button) {
      const field=button.previousElementSibling;
      open(field?.matches("select") ? field : field?.querySelector("select"), button.dataset.bcOpen, button.textContent);
    }
  });

  // Keep the original buttons, indices and handlers when an existing reward
  // list is rebuilt by its search field. The filters belong to this panel only.
  const filters = new WeakMap();
  function decorate(grid, owner, pokemon, names = button => button.textContent.trim(), search = null) {
    if (!grid || grid.classList.contains("bc-catalog")) return;
    const current = filters.get(owner) || {};
    grid.classList.add("bc-catalog");
    grid.insertAdjacentHTML("beforebegin",moveTools(current.category,current.order,current.type));
    const tools = grid.previousElementSibling;
    const buttons = [...grid.children];
    const rows = buttons.map(button => ({button,name:names(button)})).filter(row=>row.name);
    const refresh = () => {
      if (!grid.isConnected && owner.isConnected) return;
      const ranked = SagaBattleChoices.ranked(rows,"move",pokemon);
      for (const entry of ranked) {
        const button = entry.row.button;
        button.dataset.tier = entry.tier;
        button.innerHTML = content(entry);
      }
      grid.append(...ranked.map(entry=>entry.row.button));
      grid.dataset.appliedOrder = "best";
      apply();
    };
    function apply() {
      const type = tools.querySelector("[data-bc-type]").value;
      const category = tools.querySelector("[data-bc-category]").value;
      const order = tools.querySelector("[data-bc-order]").value;
      filters.set(owner,{type,category,order});
      arrange(grid,order);
      const query = search?.value.trim().toLowerCase();
      for (const {button} of rows) button.hidden = !matchesMove(button,category,type) || !!(query && !button.textContent.toLowerCase().includes(query));
      grid.classList.toggle("bc-empty",!rows.some(({button})=>!button.hidden));
      grid.scrollTop = 0;
    }
    tools.addEventListener("change",apply);
    search?.addEventListener("input",apply);
    if (pokemonBuildDataReady()) refresh();
    else ensurePokemonBuildDataLoaded({renderOnLoad:false}).then(refresh);
  }

  // Keep reference tables compact. Their original row order is the species-aware ranking.
  document.addEventListener("change",event=>{
    const tools=event.target.closest?.(".bc-sort");
    const table=tools?.nextElementSibling;
    if(!table?.matches(".teambuilder-species-moves,.pokedex-move-preview"))return;
    const type=tools.querySelector("[data-bc-type]").value;
    const category=tools.querySelector("[data-bc-category]").value;
    const order=tools.querySelector("[data-bc-order]").value;
    const rows=Array.from(table.querySelectorAll("[data-move-rank]"),node=>{
      const name=node.querySelector("strong").textContent;
      const move=teambuilderMoveData(name);
      node.hidden=!!(type && type!==move.type || category && category!==move.category);
      return {node,name,power:move.power,accuracy:move.accuracy};
    });
    rows.sort((a,b)=>order==="best" ? a.node.dataset.moveRank-b.node.dataset.moveRank : SagaBattleChoices.compareMoves(a,b,order));
    table.append(...rows.map(r=>r.node));
    table.classList.toggle("bc-empty",rows.length>0 && rows.every(r=>r.node.hidden));
    table.scrollTop=0;
  });

  return {content, picker, browse, open, moveTools, arrange, matchesMove, filterTraining, decorate};
})();

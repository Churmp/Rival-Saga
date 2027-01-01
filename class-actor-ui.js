'use strict';
globalThis.SagaActorUI=(()=>{
  const registry=globalThis.SagaClassCopyRegistry;
  const catalogue=Object.values(registry).filter(a=>a.actorRoleEligible).sort((a,b)=>a.className.localeCompare(b.className)||a.name.localeCompare(b.name));
  const label=a=>a.className+' · '+a.name+' ('+a.copyMode.toLowerCase()+')'+(a.integrationPending?' · Integration pending':'');
  const option=(id,name)=>'<option value="'+escapeHtml(id)+'">'+escapeHtml(name)+'</option>';
  function teamFields(offer){
    if(!offer?.legacy&&!offer?.technique)return '';
    const names=ids=>{
      const list=ids.map(id=>state.pokemonRecords.find(p=>p.id===id)?.nickname||state.pokemonRecords.find(p=>p.id===id)?.name||'Pokémon');
      return ids.map((id,i)=>option(id,list[i]+(list.filter(n=>n===list[i]).length>1?' (Copy '+list.slice(0,i+1).filter(n=>n===list[i]).length+')':''))).join('');
    };
    if(offer.legacy)return '<label>Legacy donor<select data-copy-legacy><option value="">Choose Pokémon</option>'+names(offer.legacy.donors.map(d=>d.id))+'</select></label>'+
      '<label>Move for this Gym<select data-copy-move><option value="">Choose a donor first</option></select></label>'+BattleChoiceCards.browse('move')+
      '<label>Team recipient<select data-copy-recipient><option value="">Choose Pokémon</option>'+names(offer.legacy.recipientIds)+'</select></label>';
    const {donorIds,count}=offer.technique;
    return '<p>Choose '+count+' Ice '+(count===1?'donor':'donors')+'. Donors sit out this Battle Phase. TM moves still require the TM.</p>'+
      '<div class="premium-choice-grid">'+donorIds.map(id=>{
        const p=state.pokemonRecords.find(r=>r.id===id);
        return '<label><input type="checkbox" data-copy-ice value="'+escapeHtml(id)+'"> '+escapeHtml(p?.nickname||tmShopPokemonDisplayLabel(p,state.pokemonRecords.filter(r=>donorIds.includes(r.id))))+'</label>';
      }).join('')+'</div>';
  }
  function juggleFields({roster,ability,blind}){
    const groups=new Map();
    for(const p of roster){
      if(!groups.has(p.ownerId))groups.set(p.ownerId,[]);
      groups.get(p.ownerId).push(p);
    }
    const entries=Array.from(groups.values(),rows=>'<optgroup label="'+escapeHtml(rows[0].ownerName)+'">'+
      rows.map((p,i)=>option(p.id,p.ownerName+' · '+p.name+(rows.filter(r=>r.name===p.name).length>1?
        ' (Copy '+rows.slice(0,i+1).filter(r=>r.name===p.name).length+')':''))).join('')+'</optgroup>').join('');
    return '<p>'+(blind?'Exchange held Items for this Battle Phase. Choose one occupied slot from each of two rivals.':ability==='catch-juggle'?'Exchange two Pokémon acquired this Action Phase.':'Exchange two active Pokémon.')+'</p>'+
      ['First rival','Second rival'].map(title=>'<label>'+title+'<select data-actor-juggle'+(blind?' data-blind-slot':'')+'>'+option('',blind?'Choose slot':'Choose Pokémon')+entries+'</select></label>').join('');
  }
  function presenceRows(offer){
    return offer.rivals.flatMap(r=>r.records.flatMap(p=>{
      const name=SagaTemporaryActionOptions.pokemonLabel({...findPokemonRecord(p.id),...p},
        state.pokemonRecords.filter(m=>m.trainerId===r.id));
      return p.buffs.map(b=>({target:{targetPlayerId:r.id,pokemonId:p.id,buffId:b.id},fee:r.fee,
        label:r.name+' · '+name+' · '+b.label+(r.fee?' · $'+r.fee.toLocaleString('en-US'):'')}));
    }));
  }
  function stickFields(visit){
    const field=type=>{
      const label=type==='TM'?'TM':'Item';
      const options=visit.options.map((r,i)=>{
        if(r.type!==type)return '';
        const source=r.ownerName+(r.fee?' · $'+r.fee.toLocaleString('en-US')+' Payday':' · No fee');
        return '<option value="'+i+'" data-battle-name="'+escapeHtml(r.name)+'" data-battle-source="'+escapeHtml(source)+'">'+
          escapeHtml(r.name+' · '+source)+'</option>';
      }).join('');
      return '<label>'+label+' theft<select data-actor-stick>'+option('','Choose '+(type==='TM'?'a TM':'an Item'))+options+'</select></label>'+
        (type==='TM'&&options?BattleChoiceCards.browse('move'):'');
    };
    return '<div class="spotlight-targets">'+(visit.count===2?'<span>Dirty Tricks · Choose two different visitors.</span>':'')+
      visit.categories.map(field).join('')+'</div><p data-stick-review aria-live="polite"></p>';
  }
  function stickChoice(panel,visit){
    if(!visit)return;
    const rows=Array.from(panel.querySelectorAll('[data-actor-stick]'),el=>visit.options[el.value]);
    const review=panel.querySelector('[data-stick-review]');
    const confirm=panel.querySelector('[data-actor-confirm]');
    confirm.textContent='Take control · 1 Spotlight';
    review.textContent='';
    if(rows.length!==visit.count||rows.some(r=>!r))return;
    if(new Set(rows.map(r=>r.ownerId)).size!==visit.count){
      review.textContent='Choose different visitors.';
      return;
    }
    if(rows.some((r,i)=>r.type!==visit.categories[i]))return;
    const fee=rows.reduce((n,r)=>n+r.fee,0);
    const money=n=>'$'+n.toLocaleString('en-US');
    review.textContent=rows.map(r=>r.ownerName+' · '+r.name).join(' and ')+' · '+money(visit.committed)+' already paid. '+
      (fee?'You pay '+money(fee)+' for Payday.':'No further cash required.');
    if(fee>visit.cash){
      review.textContent+=' Need '+money(fee-visit.cash)+' more.';
      return;
    }
    if(fee){
      review.textContent+=' '+money(visit.cash-fee)+' left.';
      confirm.textContent+=' + '+money(fee);
    }
    return {visitId:visit.visitId,picks:rows.map(({ownerId,inventoryId})=>({ownerId,inventoryId})),fee,amount:0};
  }
  function silenceFields(offer){
    if(offer.roster){
      const names=offer.roster.map(p=>option(p.id,SagaTemporaryActionOptions.pokemonLabel({...findPokemonRecord(p.id),...p},offer.roster)));
      return '<label>Your Active Roster<select data-actor-vow>'+option('','Choose a Pokémon')+names.join('')+
        '</select></label><p>Limit that Pokémon to two moves for two Gyms.</p>';
    }
    return '<p data-actor-aura>'+escapeHtml(offer.trainer)+' · '+escapeHtml(offer.name)+
      ' · Limit this buff recipient to two moves for two Gyms.</p>'+
      (offer.cost?'<p>Pay $'+offer.cost.toLocaleString('en-US')+' · '+[offer.fee&&'Payday',offer.toll&&'Sanctuary'].filter(Boolean).join(' + ')+'</p>':'');
  }
  function presenceFields(offer){
    const rows=presenceRows(offer).map((r,i)=>option(String(i),r.label)).join('');
    return '<p>Suppress one public buff per Pokémon for this Battle Phase.</p>'+
      (offer.count===2?['First Pokémon','Second Pokémon']:['Rival Pokémon']).map(label=>
        '<label>'+label+'<select data-actor-presence>'+option('','Choose a Pokémon and buff')+rows+'</select></label>').join('')+
      '<p data-presence-review aria-live="polite"></p>';
  }
  function presenceSelection(panel,offer){
    if(!offer)return;
    const rows=presenceRows(offer);
    const picks=Array.from(panel.querySelectorAll('[data-actor-presence]'),el=>rows[el.value]);
    const review=panel.querySelector('[data-presence-review]');
    review.textContent='';
    if(!picks.every(Boolean))return;
    if(new Set(picks.map(p=>p.target.pokemonId)).size!==offer.count){
      review.textContent='Choose two different Pokémon.';
      return;
    }
    const fees=new Map(picks.map(p=>[p.target.targetPlayerId,p.fee]));
    const total=Array.from(fees.values()).reduce((n,v)=>n+v,0);
    review.textContent=(total?'Payday · $'+total.toLocaleString('en-US'):'No additional Payday fee')+
      (total>Math.max(0,offer.balance)?' · Insufficient funds':'');
    if(total<=Math.max(0,offer.balance))return picks.map(p=>p.target);
  }
  function hotFields(hot){
    const rows=hot.options.map((target,i)=>{
      const original=hot.originals.find(p=>p.id===target.originalId);
      const owner=state.players.find(p=>p.id===target.owner);
      return option(String(i),original.name+' → '+owner.name+' · '+target.name);
    });
    return '<label>Redirect your target<select data-actor-hot>'+option('','Choose a replacement')+rows.join('')+'</select></label>';
  }
  function pairedTargets(offer){
    const rows=offer.candidates,owners=[...new Set(rows.map(row=>row.trainerId||row.playerId))];
    const tabs=owners.map((id,i)=>'<button type="button" data-actor-trainer="'+escapeHtml(id)+'" aria-pressed="'+(i===0)+'">'+escapeHtml(livePlayerName(id))+'</button>').join('');
    const grids=owners.map((id,i)=>'<div data-actor-roster="'+escapeHtml(id)+'"'+(i?' hidden':'')+'><div class="live-referee-choice-grid">'+
      rows.filter(row=>(row.trainerId||row.playerId)===id).map(row=>{
        const name=offer.scrapPair?SagaMassLiberationUI.copyName(row,rows):row.name+' · '+row.berry;
        return '<label class="ghost-button token-choice-card"><input type="checkbox" data-actor-pair="'+escapeHtml(livePlayerName(id)+' · '+name)+'" '+
          (offer.berryPair?'data-actor-berry':'data-actor-steel')+' value="'+escapeHtml(row.pokemonId)+'"> '+escapeHtml(name)+'</label>';
      }).join('')+'</div></div>').join('');
    return '<p>'+(offer.scrapPair?'Choose two Steel types for Scrap Metal.':'Choose two Berry holders for Bitter Fragrance.')+'</p>'+
      '<div class="token-choice-tabs">'+tabs+'</div>'+grids+'<p class="token-choice-summary" data-actor-picked aria-live="polite">0/2 selected</p>';
  }
  // Build each step from the private offer. A swap also needs the owner's set.
  function performanceStep(offer,path){
    const p=offer.performance||offer.sharedReward||offer.seasonal,first=path[0],second=path[1];
    const money=n=>'$'+n.toLocaleString('en-US');
    const rows=(title,options)=>({title,options});
    if(p.smuggled)return {title:'Choose your own Pokémon and move',
      detail:'Use your copy now. In Team Builder, equip a Plate or Silk Scarf for one matching move. Team Lock commits the Item for destruction after battle.',
      input:{choice:'enable'}};
    if(p.screech){
      const choices=p.screech.flatMap((r,index)=>{
        const wheel=r.gateName||r.rewardName||(r.sessionId?'Class wheel':r.actionId?'Route encounter':r.graveSpinId?'Curse Wheel':
          r.momentumSpinId?'Momentum Wheel':r.spinStage==='pokemon'?'Pokémon reward':r.spinStage==='candy'?'Candy Jar':
          r.spinStage==='token-draft'?'Token offers':r.spinStage?'Victory Road reward':'Victory Road Gate');
        const slot=r.optionIndex===undefined||r.gateName?'':' · Slot '+(r.optionIndex+1);
        return (r.improved?['ordinary','improved']:['ordinary']).map(kind=>({
          title:wheel+slot+' · '+r.trainer,
          detail:(kind==='improved'?'Improved Screech':'Roll three and choose one')+(p.fee?' · Payday '+money(p.fee):''),
          input:{index,kind}
        }));
      });
      return choices.length===1?choices[0]:choices[first]||rows('Choose a roll',choices.map(c=>[c.title,c.detail]));
    }
    if(p.costume){
      const roster=state.pokemonRecords.filter(m=>m.trainerId===offer.playerId);
      const team=sortPokemonLikePlayerSheet(roster.filter(m=>p.costume.pokemonIds.includes(m.id)));
      const label=m=>SagaTemporaryActionOptions.pokemonLabel(m,roster);
      const selected=team[first];
      if(!selected)return rows(p.costume.label+' · Choose who gains Illusion',team.map(m=>[label(m),'$1,000 at payout']));
      return {title:label(selected)+' · '+p.costume.label,
        detail:'Illusion replaces this Pokémon’s Ability for this battle only. Pay $1,000 at Gym payout.',
        input:{pokemonId:selected.id,battleId:p.costume.battleId}};
    }
    if(p.memory||p.starters){
      const roster=state.pokemonRecords.filter(m=>m.trainerId===offer.playerId);
      const label=m=>SagaTemporaryActionOptions.pokemonLabel(m,roster);
      const ids=p.memory?.recipientIds||p.starters;
      const choices=sortPokemonLikePlayerSheet(roster.filter(m=>ids.includes(m.id)));
      const selected=choices[first];
      if(p.memory){
        const donor=label(findPokemonRecord(p.memory.donorId));
        if(!selected)return rows('Who inherits '+donor+'’s moves and Abilities?',
          choices.map(m=>[label(m),'Replaces existing access']));
        return {title:'Release '+donor+' for '+label(selected)+'?',
          detail:label(selected)+' permanently replaces its move and Ability access with '+donor+'’s. Its species, typing and stats stay the same.',
          input:{pokemonId:p.memory.donorId,recipientId:selected.id}};
      }
      if(!selected)return rows('Choose a starter to release',choices.map(m=>[label(m),'Starter Trial completed']));
      return {title:'Release '+label(selected)+' for Graduate Research?',
        detail:'Next Gym only, your first team slot can learn one extra legal move of its own primary type.',
        input:{pokemonId:selected.id}};
    }
    if(p.swap){
      const roster=state.pokemonRecords.filter(m=>m.trainerId===offer.playerId);
      const label=m=>SagaTemporaryActionOptions.pokemonLabel(m,roster);
      const party=sortPokemonLikePlayerSheet(roster.filter(m=>p.swap.outgoing.includes(m.id)));
      const out=party[first];
      if(!out)return rows('Who leaves your party?',party.map(m=>[label(m),'Locked party']));
      const incoming=sortPokemonLikePlayerSheet(p.swap.incoming.map(row=>({...findPokemonRecord(row.id),...row})));
      const pool=m=>({'battle-box':'Battle Box',inactive:'Inactive Legacy',active:'Active Roster'})[m.pool];
      const next=incoming[second];
      if(!next)return rows('Who replaces '+label(out)+'?',incoming.map(m=>[label(m),pool(m)]));
      return {title:label(out)+' → '+label(next)+' · '+pool(next),
        detail:'Prepare your private set. The slot keeps its Badges. The host confirms the swap before battle.',
        input:{outgoingId:out.id,incomingId:next.id,battleId:p.swap.battleId}};
    }
    if(p.plates){
      const chosen=[];
      for(let i=0;i<3;i++){
        const plates=p.plates.filter((row,index)=>p.plates.findIndex(other=>other.type===row.type)===index&&
          !chosen.some(c=>c.type===row.type));
        const choice=plates[path[i]];
        if(!choice)return rows('Choose Plate '+(i+1)+' of 3'+chosen.map(c=>' · '+c.type).join(''),
          plates.map(row=>[row.name,row.type]));
        chosen.push(choice);
      }
      return {title:'Destroy '+chosen.map(c=>c.name).join(' · '),
        detail:'Discover Treasure Island and choose one of six Pokémon to keep.',
        input:{first:chosen[0].id,second:chosen[1].id,third:chosen[2].id}};
    }
    if(p.drag){
      const roll=p.drag.rolls[first];
      const caption=r=>r.trainer+' · '+(r.routeNumber?'Route '+r.routeNumber:SagaDragUnderUI.rollLabel(r));
      const price=r=>r.fee?' · '+money(r.fee)+' Payday':'';
      if(!roll)return rows('Choose a pending roll',p.drag.rolls.map(r=>[caption(r),'Force a reroll'+price(r)]));
      const roster=state.pokemonRecords.filter(m=>m.trainerId===offer.playerId);
      const donors=sortPokemonLikePlayerSheet(roster.filter(m=>p.drag.donors.includes(m.id)));
      const label=m=>SagaTemporaryActionOptions.pokemonLabel(m,roster);
      if(!donors[second])return rows(caption(roll)+' · Choose a Pokémon to release',donors.map(m=>[label(m)]));
      return {title:'Release '+label(donors[second]),detail:caption(roll)+' · Force a reroll'+price(roll),
        input:{...(roll.actionId?{actionId:roll.actionId}:{rollIndex:first}),pokemonId:donors[second].id}};
    }
    if(p.wicked){
      const owners=state.players.filter(player=>p.wicked.some(row=>row.owner===player.id));
      const owner=owners[first];
      const price=m=>m.fee?' · Payday '+money(m.fee):'';
      if(!owner)return rows('Wicked Blow · Choose a Trainer',owners.map(player=>{
        const targets=p.wicked.filter(row=>row.owner===player.id);
        return [player.name,targets.length+' eligible'+price(targets[0])];
      }));
      const roster=state.pokemonRecords.filter(m=>m.trainerId===owner.id);
      const targets=sortPokemonLikePlayerSheet(p.wicked.filter(row=>row.owner===owner.id)
        .map(row=>({...findPokemonRecord(row.id),...row})));
      const label=m=>SagaTemporaryActionOptions.pokemonLabel(m,roster);
      const chosen=targets[second];
      if(!chosen)return rows(owner.name+' · Choose a Battle participant',targets.map(m=>[label(m),'Wicked Blow'+price(m)]));
      return {title:'Wicked Blow · '+owner.name+' · '+label(chosen),
        detail:'Spend 2 Blue and 2 Green Shards'+price(chosen)+'.',input:{pokemonId:chosen.id}};
    }
    if(p.fusion){
      const row=p.fusion[first];
      if(!row)return rows('Choose a pending encounter',p.fusion.map(r=>['Route '+r.routeNumber,'Master Ball']));
      const title='Route '+row.routeNumber,heading=row.headings?.[second];
      if(row.headings&&heading===undefined)return rows(title+' · Choose a Heading',row.headings.map(h=>[h||'Skip Heading']));
      const pick=row.residents[path[row.headings?2:1]];
      if(!pick)return rows(title+' · Choose a known resident',row.residents.map(r=>[r.name]));
      return {title:title+' · '+pick.name,detail:(heading?heading+' Heading · ':'')+'Spend 2 Red and 2 Green Shards for Master Ball.',
        input:{opportunityId:row.opportunityId,residentId:pick.id,...(row.headings?{heading}:{})}};
    }
    if(p.pendingEncounters){
      const label=o=>o.routeNumber?'Route '+o.routeNumber+' · '+o.name:o.name;
      const action=o=>o.keep?(o.legacyPokemonId?'Retrieve '+SagaTemporaryActionOptions.pokemonLabel(
        state.pokemonRecords.find(m=>m.id===o.legacyPokemonId),state.pokemonRecords)+' from Legacy':'Keep this encounter')+' · Duplicate bonus':
        o.price!=null?'Buy a Temporary Arena Trap · '+money(o.price):o.heading?'Find a Passage · '+o.heading:
        o.kind==='explorer'||o.kind==='deja'?'Replace both options':o.matches?'Reroll · '+o.matches.join(' / '):'Reroll this encounter';
      const pick=p.pendingEncounters[first];
      if(!pick)return rows('Choose your '+(p.pendingEncounters[0].price!=null?'recent acquisition':'encounter'),
        p.pendingEncounters.map(o=>[label(o),action(o)]));
      if(pick.heading){
        const passageType=pick.types[second];
        if(!passageType)return rows(label(pick)+' · Choose a type',pick.types.map(t=>[t]));
        return {title:label(pick),detail:'Replace this encounter with a random '+passageType+' type.',
          input:{choice:first,passageType}};
      }
      return {title:label(pick),detail:action(pick)+(pick.kind?' · Keep the new result'+(pick.kind==='single'?'':'s'):''),
        input:{choice:first}};
    }
    if(p.route){
      const routeNumber=p.route.numbers[first];
      const cost=p.route.actionCost===1?'1 Action':p.route.actionCost+' Actions';
      if(!routeNumber)return rows('Choose a Route',p.route.numbers.map(n=>['Route '+n,cost]));
      const title='Route '+routeNumber;
      if(p.calling){
        const types=['Dragon','Flying'],dragonType=types[second];
        const price=money(p.calling.price)+(p.calling.fee?' + '+money(p.calling.fee)+' Payday':'');
        if(!dragonType)return rows(title+' · Choose a type',types.map(t=>[t,price]));
        return {title:title+' · '+dragonType,detail:cost+' · '+price+' · Choose one Pokémon from the draw.',
          input:{routeNumber,dragonType}};
      }
      const roster=state.pokemonRecords.filter(m=>m.trainerId===offer.playerId);
      const label=m=>SagaTemporaryActionOptions.pokemonLabel(m,roster);
      const materials=sortPokemonLikePlayerSheet(roster.filter(m=>p.fly.includes(m.id)));
      const a=materials[second],remaining=materials.filter(m=>m!==a),b=remaining[path[2]];
      if(!a)return rows(title+' · Choose the first Pokémon to release',materials.map(m=>[label(m)]));
      if(!b)return rows('Release '+label(a)+' and…',remaining.map(m=>[label(m)]));
      return {title:title+' · Release '+label(a)+' and '+label(b),detail:cost+' · Choose up to two revealed residents.',
        input:{routeNumber,pokemonId:a.id,secondId:b.id}};
    }
    if(p.morph){
      const {pokemonIds,choices,ceiling}=p.morph;
      const roster=state.pokemonRecords.filter(m=>m.trainerId===offer.playerId);
      const records=sortPokemonLikePlayerSheet(roster.filter(m=>pokemonIds.includes(m.id)));
      const mon=records[first],choice=choices[second];
      const label=m=>SagaTemporaryActionOptions.pokemonLabel(m,roster);
      if(!mon)return rows('Choose a Bug Pokémon you brought to battle',records.map(m=>[label(m)]));
      if(!choice)return rows(label(mon)+' · '+ceiling+' or below',choices.map(c=>[c.species,c.tier]));
      return {title:label(mon)+' → '+choice.species,detail:choice.tier+' · Permanent transformation',
        input:{pokemonId:mon.id,targetSpecies:choice.species}};
    }
    if(p.paint){
      const rival=p.paint[first];
      if(!rival)return rows('Choose a rival · 1 Action',p.paint.map(r=>[livePlayerName(r.id),
        r.pokemonIds.length+' Pokémon · '+r.inventoryIds.length+(r.inventoryIds.length===1?' Token':' Tokens')]));
      const name=livePlayerName(rival.id),roster=state.pokemonRecords.filter(m=>m.trainerId===rival.id);
      const records=sortPokemonLikePlayerSheet(roster.filter(m=>rival.pokemonIds.includes(m.id)));
      const label=m=>SagaTemporaryActionOptions.pokemonLabel(m,roster);
      const mon=records[second];
      if(!mon)return rows(name+' · Choose a Pokémon',records.map(m=>[label(m)]));
      const inventory=state.players.find(t=>t.id===rival.id)?.inventory||[];
      const tokens=sortInventoryByValue(inventory.filter(t=>rival.inventoryIds.includes(t.id)));
      const token=tokens[path[2]];
      if(!token)return rows(name+' · '+label(mon)+' · Choose a Token',tokens.map(t=>[t.name,
        inventoryListedValue(t)?'Value '+money(inventoryListedValue(t)):'']));
      return {title:name+' · '+label(mon)+' + '+token.name,
        detail:'Spend 1 Action to keep both copies until Gym end. '+name+' keeps both originals.',
        input:{targetPlayerId:rival.id,pokemonId:mon.id,inventoryId:token.id}};
    }
    if(p.forecast||p.forecastTransfer||p.transfers){
      const roster=state.pokemonRecords.filter(m=>m.trainerId===offer.playerId);
      const ordered=ids=>sortPokemonLikePlayerSheet(roster.filter(m=>ids.includes(m.id)));
      const label=m=>SagaTemporaryActionOptions.pokemonLabel(m,roster);
      if(p.forecastTransfer){
        const {selections,legalIds,recipientIds,price}=p.forecastTransfer;
        const donors=selections.map(e=>label(roster.find(m=>m.id===e.pokemonId))).join(' and ');
        const choices=SagaBattleChoices.ordered(selections.filter(e=>legalIds.includes(e.id))),entry=choices[first];
        if(!entry)return rows('Choose a permanent Forecast grant',choices.map(e=>[e.name,label(roster.find(m=>m.id===e.pokemonId))]));
        const recipients=ordered(recipientIds),target=recipients[second];
        if(!target)return rows('Teach '+entry.name+' to',recipients.map(m=>[label(m)]));
        return {title:label(target)+' · '+entry.name,detail:'Release '+donors+' and pay '+money(price)+' to keep this '+entry.kind+' permanently.',
          input:{pokemonId:target.id,selectionId:entry.id}};
      }
      if(p.forecast){
        const {recipientIds,entries,price}=p.forecast;
        const recipients=ordered(recipientIds),mon=recipients[first];
        if(!mon)return rows('Choose a recipient · '+money(price),recipients.map(m=>[label(m)]));
        const kinds=['move','ability'].filter(kind=>entries.some(e=>e.kind===kind)),kind=kinds[second];
        if(!kind)return rows(label(mon)+' · Choose a reward',kinds.map(k=>
          [k==='move'?'Moves':'Abilities',entries.filter(e=>e.kind===k).length+' choices']));
        const pool=SagaBattleChoices.ordered(entries.filter(e=>e.kind===kind),kind);
        const entry=pool[path[2]];
        if(!entry)return rows(label(mon)+' · Choose one '+kind,pool.map(e=>[e.name]));
        return {title:label(mon)+' · '+entry.name,detail:'Pay '+money(price)+' for this '+kind+' until Gym end.',
          input:{pokemonId:mon.id,kind,name:entry.name}};
      }
      const donors=ordered(p.transfers.map(t=>t.pokemonId)),donor=donors[first];
      if(!donor)return rows('Move an effect from',donors.map(m=>[label(m)]));
      const effects=p.transfers.filter(t=>t.pokemonId===donor.id),effect=effects[second];
      const describe=e=>{
        const same=effects.filter(t=>t.label===e.label);
        return e.label+(same.length>1?' #'+(same.indexOf(e)+1):'');
      };
      if(!effect)return rows(label(donor)+' · Choose an effect',effects.map(e=>[describe(e),
        [e.sourceTrainer,e.expiryGym?'Expires Gym '+e.expiryGym:'',e.duration==='gym'?'This Gym':''].filter(Boolean).join(' · ')]));
      const recipients=ordered(effect.targetIds),target=recipients[path[2]];
      if(!target)return rows(describe(effect)+' · Choose a recipient',recipients.map(m=>[label(m),
        effect.replacementIds?.includes(m.id)?'Replaces Inheritance':'']));
      return {title:label(donor)+' → '+label(target),detail:'Move '+describe(effect)+
        (effect.replacementIds?.includes(target.id)?' and replace the recipient’s Inheritance.':'.'),
        input:{pokemonId:donor.id,buffId:effect.buffId,targetPokemonId:target.id}};
    }
    if(p.vow||p.forms){
      const owners=p.forms&&[...new Set(p.forms.map(r=>r.owner))].sort((a,b)=>Number(b===offer.playerId)-Number(a===offer.playerId));
      const owner=p.vow||offer.seasonal?offer.playerId:owners[first];
      if(!owner)return rows('Whose Pokémon will change form?',owners.map(id=>
        [livePlayerName(id),id===offer.playerId?'Your roster':'Offer a Transaction']));
      const roster=state.pokemonRecords.filter(m=>m.trainerId===owner);
      const records=sortPokemonLikePlayerSheet((p.vow||p.forms.filter(r=>r.owner===owner)).map(r=>({...findPokemonRecord(r.id),...r})));
      const label=m=>SagaTemporaryActionOptions.pokemonLabel(m,roster);
      const mon=records[p.vow||offer.seasonal?first:second];
      if(!mon)return rows(p.vow?'Choose a Pokémon to Silence':livePlayerName(owner)+' · Choose a Pokémon',
        records.map(m=>[label(m),p.vow?'2 Gyms':m.choices.map(t=>t.name).join(' / ')]));
      if(p.vow)return {title:'Silence '+label(mon)+' for 2 Gyms',input:{pokemonId:mon.id}};
      const target=mon.choices[offer.seasonal?second:path[2]];
      if(!target)return rows(label(mon)+' · Choose a counterpart',mon.choices.map(t=>[t.name]));
      const title=livePlayerName(owner)+' · '+label(mon)+' → '+target.name;
      const input={pokemonId:mon.id,targetSpecies:target.name};
      if(offer.seasonal)return {title,detail:'Choose any earned Egg Move in Live Referee after responses.',input};
      if(owner!==offer.playerId)return {title,detail:'The form changes permanently if the trainer accepts.',price:true,input};
      const moves=SagaBattleChoices.ordered(target.moves||[],'move'),move=moves[path[3]];
      if(target.moves?.length&&!move)return {...rows(title+' · Choose an Egg Move',moves.map(m=>[m])),moves:true};
      return {title,detail:'Permanent form change'+(target.moves?' · Natural Adaptation +2 Levels':'')+(move?' · '+move:''),
        input:{...input,move:move||''}};
    }
    if(p.assets){
      const owners=[...new Set(p.assets.map(r=>r.ownerId))],owner=owners[first];
      const total=r=>r.cost+(r.fee||0);
      if(!owner)return rows('Choose an earlier visitor · '+p.location,owners.map(id=>{
        const items=p.assets.filter(r=>r.ownerId===id);
        return [items[0].ownerName,(items.length===1?'1 choice':items.length+' choices')+' · From '+money(Math.min(...items.map(total)))];
      }));
      const items=p.assets.filter(r=>r.ownerId===owner).sort((a,b)=>b.cost-a.cost||a.name.localeCompare(b.name));
      const item=items[second];
      const cost=r=>money(r.cost)+(r.fee?' + '+money(r.fee)+' Payday':'');
      if(!item)return rows(items[0].ownerName+' · Choose an Item or TM',items.map(r=>[r.name,r.type+' · '+money(total(r))+(r.fee?' incl. '+money(r.fee)+' Payday':'')]));
      const balance=state.players.find(r=>r.id===offer.playerId)?.balance;
      return {title:'Steal '+item.name+' from '+item.ownerName,
        detail:item.type+' · Pay '+cost(item)+' even if blocked.'+(balance>=total(item)?' You’ll have '+money(balance-total(item))+' left.':''),
        confirm:'Pay '+money(total(item))+' and copy Stick-Up',
        input:{ownerId:owner,inventoryId:item.inventoryId}};
    }
    if(p.rivals){
      const rival=p.rivals[first];
      if(!rival)return rows('Choose a rival',p.rivals.map(r=>[r.name,r.fee?money(r.fee)+' Payday':'No fee']));
      const roster=state.pokemonRecords.filter(m=>m.trainerId===rival.id);
      const records=sortPokemonLikePlayerSheet(rival.records.map(r=>({...findPokemonRecord(r.id),...r})));
      const mon=records[second],buff=mon?.buffs[path[2]];
      const label=m=>SagaTemporaryActionOptions.pokemonLabel(m,roster);
      if(!mon)return rows(rival.name+' · Choose a Pokémon',records.map(m=>
        [label(m),m.buffs.length===1?'1 public buff':m.buffs.length+' public buffs']));
      if(!buff)return rows(label(mon)+' · Choose a buff to suppress',mon.buffs.map(b=>[b.label,b.source]));
      return {title:rival.name+' · '+label(mon),detail:'Suppress '+buff.label+' for this Battle Phase.'+
        (rival.fee?' Pay '+money(rival.fee)+' for Payday.':''),
        input:{targetPlayerId:rival.id,pokemonId:mon.id,buffId:buff.id}};
    }
    if(p.trainers){
      const trainer=p.trainers[first],token=p.tokens[second];
      if(!trainer)return rows('Who should share your reward?',p.trainers.map(t=>[t.name,t.remaining+' left this Series']));
      if(!token)return rows('Choose a Token to share with '+trainer.name,p.tokens.map(t=>[t.name,money(t.price)+' value']));
      return {title:'Share '+token.name+' with '+trainer.name,detail:token.description,
        input:{recipientId:trainer.id,catalogId:token.id}};
    }
    if(p.targets){
      const t=p.targets[first];
      if(!t)return rows('Offer one extra Action',p.targets.map(t=>[livePlayerName(t.id),t.allowance+' → '+(t.allowance+1)+' Actions']));
      return {title:'Offer one extra Action to '+livePlayerName(t.id),detail:'They must accept the offer.',input:{toPlayerId:t.id}};
    }
    if(p.encounters){
      const r=p.encounters[first];
      if(!r)return rows('Offer a second draw',p.encounters.map(r=>[livePlayerName(r.toPlayerId),'Route '+r.routeNumber]));
      return {title:'Offer a second draw to '+livePlayerName(r.toPlayerId)+' on Route '+r.routeNumber,
        detail:'They choose which result to keep. Infestation can cost them the entire encounter.',
        input:{actionId:r.actionId,resultId:r.resultId,revision:r.revision}};
    }
    if(p.slots){
      const r=p.slots[first];
      if(!r)return rows('Choose a Dragon slot · 1 Badge',p.slots.map(r=>[r.name,'Slot '+(r.slotIndex+1)]));
      return {title:'Spend 1 Badge on slot '+(r.slotIndex+1)+' · '+r.name,
        detail:'Gain 3 tiers for this slot. You earn no Gym result Badges this Gym.',
        input:{slotIndex:r.slotIndex,buildId:r.buildId,pokemonId:r.pokemonId}};
    }
    if(p.recipes){
      const recipe=p.recipes[first],tm=recipe?.products[second];
      if(!recipe)return rows('Choose three matching Shards',p.recipes.map(r=>[r.color+' Shards',r.products.length+' TMs']));
      if(!tm)return {...rows('Choose a TM · 3 '+recipe.color+' Shards',recipe.products.map(t=>[t.name])),moves:true};
      return {title:'Spend 3 '+recipe.color+' Shards for '+tm.name,input:{color:recipe.color,tmId:tm.id}};
    }
    const owners=[...new Set(p.records.map(r=>r.owner))],owner=owners[first];
    if(!owner)return rows('Whose Pokémon will you appraise?',owners.map(id=>[livePlayerName(id)]));
    const records=p.records.filter(r=>r.owner===owner),r=records[second];
    if(!r)return rows(livePlayerName(owner)+' · Choose a Pokémon',records.map(r=>[r.name,r.tier+' · +'+money(r.amount)]));
    const choices=[{id:'cash',name:'Cash only'},...r.choices];
    if(owner===offer.playerId&&!p.closure)choices.push({id:'gamecorner',name:'Free Game Corner visit'});
    const label=choice=>choice.name+(r.fee&&r.choices.includes(choice)?' · Pay '+money(r.fee):'');
    const choice=choices[path[2]],summary=livePlayerName(owner)+' · '+r.name+' · +'+money(r.amount);
    if(!choice)return rows(summary,choices.map(c=>[label(c)]));
    return {title:summary,detail:label(choice),input:{pokemonId:r.id,owner,choice:choice.id}};
  }
  function performanceFields(offer,path){
    const {title,detail,options,price,confirm,input,moves}=performanceStep(offer,path);
    const heading='<div data-performance data-path="'+path.join(',')+'"><p><strong>'+escapeHtml(title)+'</strong></p>'+
      (detail?'<p>'+escapeHtml(detail)+'</p>':'');
    if(!options&&offer.seasonal)return heading+'<button type="button" class="ghost-button" data-performance-back>Change form</button></div>';
    if(!options&&offer.sharedReward)return heading+'<button type="button" class="ghost-button" data-performance-back>Change Token</button></div>';
    if(!options&&(offer.performance.memory||offer.performance.starters))return heading+
      '<div class="live-referee-screen-actions"><button type="button" class="ghost-button" data-performance-back>Back</button>'+
      '<button type="button" class="buy-button" data-performance-confirm>Confirm release</button></div></div>';
    if(!options&&offer.performance.swap)return heading+
      '<div class="live-referee-inline-stack"><form class="live-referee-inline-stack" data-performance-set data-legacy-player="'+escapeHtml(offer.playerId)+'">'+
      '<input type="hidden" name="incoming" value="'+escapeHtml(input.incomingId)+'">'+
      '<input type="hidden" name="outgoing" value="'+escapeHtml(input.outgoingId)+'">'+
      ClassSetEditor.editor(findPokemonRecord(input.incomingId))+'</form><div class="live-referee-screen-actions">'+
      '<button type="button" class="ghost-button" data-performance-back>Back</button>'+
      '<button type="button" class="buy-button" data-performance-confirm>Request host confirmation</button></div></div></div>';
    return heading+
      (options?((moves||options.length>10?'<input type="search" data-performance-filter placeholder="Search choices" aria-label="Search choices">':'')+
        '<div class="token-choice-grid"'+(moves?' data-performance-moves':'')+'>'+options.map(([name,note],i)=>
          '<button type="button" class="token-choice-card" data-performance-pick="'+i+'"><span class="token-choice-card-copy"><strong>'+
          escapeHtml(name)+'</strong>'+(note?'<small>'+escapeHtml(note)+'</small>':'')+'</span></button>').join('')+'</div>'):'')+
      (price?'<label>Request payment ($) <input data-performance-price type="number" required min="0" step="1" value="0"></label> ':'')+
      (path.length?'<button type="button" class="ghost-button" data-performance-back>Back</button> ':'')+
      (!options?'<button type="button" class="'+(confirm?'buy-button':'secondary-button')+'" data-performance-confirm>'+(confirm?escapeHtml(confirm):price?'Send offer':offer.performance.smuggled?'Use copy in Team Builder':'Perform copy')+'</button>':'')+'</div>';
  }
  document.addEventListener('input',e=>{
    if(!e.target.matches('[data-performance-filter]')||e.target.parentElement.querySelector('[data-performance-moves]'))return;
    const q=e.target.value.trim().toLowerCase();
    for(const row of e.target.closest('[data-performance]').querySelectorAll('[data-performance-pick]'))
      row.style.display=row.textContent.toLowerCase().includes(q)?'':'none';
  });
  document.addEventListener('click',e=>{
    const button=e.target.closest('[data-performance-pick],[data-performance-back],[data-performance-confirm]');
    if(!button)return;
    const box=button.closest('[data-performance]'),path=box.dataset.path?box.dataset.path.split(',').map(Number):[];
    const {event,owner,mode}=button.closest('[data-actor-panel]').dataset;
    const offer=currentPrivateGameplayView()?.actorCopies?.find(o=>o.eventId===event&&o.playerId===owner&&o.mode===mode);
    if(!offer?.performance&&!offer?.sharedReward&&!offer?.seasonal)return;
    if(button.hasAttribute('data-performance-confirm')){
      const performance=performanceStep(offer,path).input;
      const price=box.querySelector('[data-performance-price]');
      if(price&&performance){
        if(!price.reportValidity())return;
        performance.price=price.valueAsNumber;
      }
      const form=box.querySelector('[data-performance-set]');
      if(form&&!form.reportValidity())return;
      if(offer.performance.smuggled)return requestServerTeamChange('actor-copy',owner,'','',{eventId:event,mode,performance}).then(async ok=>{
        if(!ok||!currentPrivateGameplayView()?.smuggledCopyOwners?.includes(owner))return;
        const guide=globalThis.SagaTrackBAbilities;
        const entry=guide.entries.find(e=>e.key==='class:sailor.smuggled-technique');
        if(state.activePlayerId!==owner)await switchActivePlayer(owner);
        guide.review(entry,owner);
      });
      if(performance)return requestServerTeamChange('actor-copy',owner,'','',{eventId:event,mode,performance,
        ...(form?{incomingSet:readPartySwapSet(new FormData(form),performance.incomingId)}:{})});
      return;
    }
    if(button.hasAttribute('data-performance-back'))path.pop();
    else path.push(Number(button.dataset.performancePick));
    const panel=box.closest('[data-actor-panel]');
    box.outerHTML=performanceFields(offer,path);
    const grid=panel.querySelector('[data-performance-moves]');
    if(grid)BattleChoiceCards.decorate(grid,grid,null,b=>b.querySelector('strong').textContent,panel.querySelector('[data-performance-filter]'));
    if(offer.sharedReward||offer.seasonal)updateFollowUp(panel);
  });
  function panel(player,offer){
    const supporting=offer?.mode==='support';
    const source=SagaClassAbilitySource.forClass(state,player.id,supporting?'Protagonist':'Actor',controlTokenEffects);
    if(!source?.record)return '';
    const roles=source.record.actorRoles,current=registry[roles?.current?.id];
    const stored=SagaClassAbilitySource.retained(state,source.record);
    const cast=!offer;
    if(cast&&(roles?.castingGym===currentPhaseKey()||SagaClassAbilitySource.frozen(source,'actor.casting-call')))return '';
    const list=cast?catalogue:offer.followUps.map(id=>registry[id]);
    const cost=stored.some(r=>r.kind==='free')&&!stored.some(r=>r.id===current?.id)?1:0;
    const title=cast?'Casting Call':(supporting?'Supporting Cast':offer.mode==='quick'?'Quick Change':'Steal the Spotlight')+' · '+registry[offer.abilityId].name;
    if(offer?.performance)return '<section class="action-visit-feature" data-actor-panel data-owner="'+escapeHtml(player.id)+
      '" data-mode="'+offer.mode+'" data-event="'+escapeHtml(offer.eventId)+'"><p class="eyebrow">'+escapeHtml(player.name)+
      ' · Copy '+escapeHtml(livePlayerName(offer.originalPlayerId))+'</p><h3>'+escapeHtml(title)+'</h3>'+
      (offer.performance.maroon?liveRefereeChoiceButtonMarkup({label:'Choose 5 releases',attrs:'data-maroon-open'}):
        offer.performance.plot?PlotTwistUI.render(player,offer):performanceFields(offer,[]))+'</section>';
    const locked=offer?.flyVisit||offer?.maroon||offer?.appraisal;
    const pendingChoice=offer?.forecastSlot||offer?.island||offer?.sharedReward||offer?.seasonal||locked;
    const select=list.length?'<label>'+(cast?'Choose a Role':'Follow-up Role')+'<select data-actor-role>'+(pendingChoice?'<option value="">Choose a follow-up</option>':'')+list.map(a=>option(a.id,label(a))).join('')+'</select></label>':'';
    const multi=offer?.abilityId==='plasma-grunt.mass-liberation';
    const choices=offer?.training?.map((p,i)=>option(String(i),p.name+(p.move?' · '+p.move:'')))||offer?.types?.map(t=>option(t,t))||offer?.candidates?.map(p=>option(p.pokemonId,p.name+' · '+(state.players.find(r=>r.id===(p.playerId||p.trainerId))?.name||'')));
    return '<section class="action-visit-feature" data-actor-panel '+(locked?'data-locked-takeover="true" ':offer?.island?'data-island-takeover="true" ':offer?.forecastSlot?'data-forecast-slot="'+escapeHtml(offer.forecastSlot)+'" ':'')+'data-owner="'+escapeHtml(player.id)+'" data-mode="'+(offer?.mode||'cast')+'" data-event="'+escapeHtml(offer?.eventId||'')+'">'+
      '<p class="eyebrow">'+escapeHtml(offer?.stickUp?offer.stickUp.location:player.name)+' · '+(supporting?'Copy '+escapeHtml(livePlayerName(offer.originalPlayerId)):(source.record.spotlight??2)+'/2 Spotlight')+'</p><h3>'+escapeHtml(title)+'</h3>'+
      (current?'<p>Current Role · '+escapeHtml(current.name)+(roles.current.spent?' · Spent':'')+'</p>':'')+
      stored.map(r=>'<p>'+escapeHtml(registry[r.id].name)+' · through '+(SagaVendingRules.elapsed(state,r)?'this':'next')+' Gym</p>').join('')+
      (offer?.appraisal?'<p>Take control of '+escapeHtml(offer.appraisal.effect)+' on '+escapeHtml(livePlayerName(offer.appraisal.owner))+'’s '+
        escapeHtml(offer.appraisal.pokemon)+'. '+escapeHtml(livePlayerName(offer.originalPlayerId))+' keeps the payout. All fees stay paid.</p>':'')+
      (offer?.maroon?'<p>Keep the five announced types · '+escapeHtml(offer.maroon.chosenTypes.join(', '))+'. The releases stay paid.</p>':'')+
      (offer?.flyVisit?'<p>Take the saved Route '+Number(offer.flyVisit.routeNumber)+' choices. The original Action and releases stay paid. '+
        (offer.flyVisit.rerolled?'The reroll is spent.':'You can release one of your own Flying types to reroll.')+'</p>':'')+
      (offer?.island?'<p>Choose from '+escapeHtml(livePlayerName(offer.originalPlayerId))+'’s saved discovery. You receive the Pokémon, $5,000 and the Treasure Cache. The three Plates stay spent.</p>':'')+
      (offer?.forecastSlot?'<p>Take over the choice between the two revealed Modifiers. The slot and both results stay locked.</p>':'')+
      (offer?.hex?SagaAbilityHex.fields(offer.hex):'')+
      (offer?.stickUp?stickFields(offer.stickUp):'')+
      (offer?.sharedReward||offer?.seasonal?'<div data-shared-reward>'+performanceFields(offer,[])+'</div>':'')+
      (offer?.silence?silenceFields(offer.silence):'')+
      (offer?.presence?presenceFields(offer.presence):'')+
      (offer?.hot?hotFields(offer.hot):'')+teamFields(offer)+(offer?.juggle?juggleFields(offer.juggle):'')+
      (offer?.encore?'<label>Party member<select data-actor-encore-recipient><option value="">Choose Pokémon</option>'+
        offer.encore.recipients.map((p,i,rows)=>option(p.id,p.name+(rows.filter(r=>r.name===p.name).length>1?' (Copy '+rows.slice(0,i+1).filter(r=>r.name===p.name).length+')':''))).join('')+
        '</select></label><div data-actor-encore-fields></div>':'')+
      (offer?.abilityId==='bug-catcher.bug-net'?'<p>Replace the pending encounter with a random lower-tier Bug Pokémon. '+escapeHtml(state.players.find(p=>p.id===offer.originalPlayerId)?.name||'The owner')+' must acquire it.</p>':'')+
      (offer?.berryPair||offer?.scrapPair?pairedTargets(offer):
        choices?'<label>'+(offer.types?'Type':offer.donors?'Host':'Target')+'<select data-actor-target '+(multi?'multiple':'')+'>'+choices.join('')+'</select></label>':'')+
      (offer?.donors?'<label>Donor<select data-actor-donor>'+offer.donors.map(p=>option(p.pokemonId,p.name)).join('')+'</select></label>':'')+
      (cast?'<input type="search" data-actor-search placeholder="Search Class or ability" aria-label="Search Class or ability">':'')+select+
      (list.length&&current?.copyMode==='PASSIVE'?'<label><input type="checkbox" data-retain> Retain '+escapeHtml(current.name)+' · '+(cost?'1 Spotlight':'Free')+'</label>':'')+
      (offer?.mode==='steal'&&list.some(a=>a.copyMode==='PASSIVE')?'<label'+(pendingChoice?' hidden':'')+'><input type="checkbox" data-additional> Keep a Passive alongside the current Role</label>':'')+
      '<button class="'+(offer?.stickUp?'buy-button':'secondary-button')+'" type="button" data-actor-confirm'+(pendingChoice&&list.length||offer?.stickUp||offer?.silence?.roster||offer?.presence||offer?.hex||offer?.encore||offer?.legacy||offer?.technique||offer?.hot||offer?.juggle||offer?.berryPair||offer?.scrapPair?' disabled':'')+'>'+(cast?'Confirm Role':offer.mode==='steal'?'Take control · 1 Spotlight':'Perform copy'+(offer.cost?' · $'+offer.cost:''))+'</button></section>';
  }
  function supportingCastTarget(owner,player){
    const classes=new Set(SagaClassAbilitySource.sourcesForPlayer(state,player.id).map(source=>source.className));
    const names=Object.values(registry).filter(a=>classes.has(a.className)&&a.copyEligible&&a.performable&&a.copyMode!=='PASSIVE').map(a=>a.name);
    const preview=names.length?names.join(', '):'No abilities to copy from this Class';
    return '<button class="ghost-button token-choice-card" type="button" data-support-owner="'+escapeHtml(owner)+
      '" data-support-target="'+escapeHtml(player.id)+'"><span><strong>'+escapeHtml(player.name)+'</strong><br><small>'+
      escapeHtml(preview)+'</small></span></button>';
  }
  function screen(prompt){
    if(currentPhase()!=='start'||prompt.pendingEvent)return '';
    if(state.openingFlow?.gymKey===currentPhaseKey()&&state.openingFlow.stage!=='incoming')return '';
    const choices=currentPrivateGameplayView()?.supportingCastChoices||[];
    const cast=choices.map(id=>'<section class="action-visit-feature"><p class="eyebrow">'+escapeHtml(livePlayerName(id))+' · Gym Start</p>'+
      '<h3>Supporting Cast</h3><p>Pick one Trainer. Once this Gym, right after they use an ability listed under their name, you can use it too. You choose your own targets and pay your own costs. Pass to wait for another chance.</p>'+
      '<div class="token-choice-grid">'+state.players.filter(p=>p.id!==id).map(p=>supportingCastTarget(id,p)).join('')+'</div></section>').join('');
    return cast+state.players.filter(p=>privatePrepAccessForPlayer(p)?.allowed).map(p=>panel(p)).join('');
  }
  function responses(){
    if(liveRefereeCurrentScreen()!=='play')return '';
    const privateView=currentPrivateGameplayView(),forecast=state.openingFlow?.openForecast;
    const offers=[...(privateView?.actorCopies||[]),...(privateView?.forecastTakeovers||[]).filter(o=>
      forecast?.playerId===o.originalPlayerId&&forecast.offer?.instanceId===o.forecastSlot)];
    const summaries=state.players.map(p=>{
      if(!privatePrepAccessForPlayer(p)?.allowed||offers.some(o=>o.playerId===p.id))return '';
      const record=SagaClassAbilitySource.forClass(state,p.id,'Actor',controlTokenEffects)?.record;
      const role=record?.actorRoles?.current,ability=registry[role?.id];
      if(!ability)return '';
      const retained=SagaClassAbilitySource.retained(state,record).map(r=>registry[r.id].name);
      return '<p data-actor-summary><strong>'+escapeHtml(p.name)+' · '+escapeHtml(ability.name)+'</strong>'+
        (role.spent?' · Spent':'')+(ability.integrationPending?' · Integration pending':'')+
        ' · '+(record.spotlight??2)+'/2 Spotlight'+(retained.length?' · Retained '+escapeHtml(retained.join(', ')):'')+'</p>';
    }).join('');
    const view=currentPrivateGameplayView(),id=activePlayer()?.id;
    const pending=rows=>rows?.find(row=>row.playerId===id&&row.pending?.copied);
    const fly=pending(view?.flyOptions),calling=pending(view?.dragonCallingOptions);
    const island=view?.treasureIslandOptions?.find(row=>row.playerId===id&&row.copied);
    const choices=state.liveTable?.currentPendingEventId?'':island?renderSailorIsland(activePlayer()):fly?renderBirdkeeperFly(fly.pending,fly,true):
      calling?renderDragonCalling(calling.pending,calling):'';
    return summaries+(choices?'<div data-copy-route>'+choices+'</div>':'')+offers.map(o=>panel(state.players.find(p=>p.id===o.playerId),o)).join('');
  }
  function updateFollowUp(panel,changed){
    const select=panel.querySelector('[data-actor-role]'),role=registry[select?.value];
    const extra=panel.querySelector('[data-additional]'),retain=panel.querySelector('[data-retain]');
    if(extra){
      extra.parentElement.hidden=role?.copyMode!=='PASSIVE';
      if(extra.parentElement.hidden||changed===retain)extra.checked=false;
      if(extra.checked&&retain)retain.checked=false;
    }
    const reward=panel.querySelector('[data-shared-reward] [data-performance]');
    panel.querySelector('[data-actor-confirm]').disabled=!!(select&&!role||reward&&reward.dataset.path.split(',').length!==2);
  }
  document.addEventListener('change',e=>{
    const panel=e.target.closest?.('[data-actor-panel]');
    if(!panel)return;
    if(panel.dataset.forecastSlot||panel.dataset.islandTakeover||panel.dataset.lockedTakeover||panel.querySelector('[data-shared-reward]'))
      return updateFollowUp(panel,e.target);
    const offer=currentPrivateGameplayView()?.actorCopies?.find(r=>r.eventId===panel.dataset.event&&r.playerId===panel.dataset.owner&&r.mode===panel.dataset.mode);
    if(offer?.berryPair||offer?.scrapPair){
      const selected=Array.from(panel.querySelectorAll('[data-actor-pair]:checked'),box=>box.dataset.actorPair);
      const picked=selected.length;
      panel.querySelector('[data-actor-picked]').textContent=[picked+'/2 selected',...selected].join(' • ');
      panel.querySelectorAll('[data-actor-pair]').forEach(box=>box.disabled=!box.checked&&picked>=2);
      panel.querySelector('[data-actor-confirm]').disabled=picked!==2;
      return;
    }
    if(offer?.stickUp){
      panel.querySelector('[data-actor-confirm]').disabled=!stickChoice(panel,offer.stickUp);
      return;
    }
    if(offer?.silence?.roster){
      panel.querySelector('[data-actor-confirm]').disabled=!panel.querySelector('[data-actor-vow]').value;
      return;
    }
    if(offer?.presence){
      panel.querySelector('[data-actor-confirm]').disabled=!presenceSelection(panel,offer.presence);
      return;
    }
    if(offer?.hot){
      panel.querySelector('[data-actor-confirm]').disabled=!panel.querySelector('[data-actor-hot]').value;
      return;
    }
    if(offer?.juggle){
      const selects=Array.from(panel.querySelectorAll('[data-actor-juggle]'));
      const owner=id=>offer.juggle.roster.find(p=>p.id===id)?.ownerId;
      const owners=selects.map(el=>owner(el.value));
      selects.forEach((el,i)=>{
        for(const row of el.options)row.disabled=!!row.value&&owner(row.value)===owners[1-i];
      });
      panel.querySelector('[data-actor-confirm]').disabled=!owners.every(Boolean)||owners[0]===owners[1];
      return;
    }
    if(offer?.legacy){
      const moves=panel.querySelector('[data-copy-move]');
      if(e.target.matches('[data-copy-legacy]')){
        const donor=offer.legacy.donors.find(d=>d.id===e.target.value);
        moves.innerHTML='<option value="">Choose move</option>'+SagaBattleChoices.ordered(donor?.moves||[],'move').map(m=>option(m,m)).join('');
      }
      panel.querySelector('[data-actor-confirm]').disabled=!(moves.value&&panel.querySelector('[data-copy-recipient]').value);
      return;
    }
    if(offer?.technique){
      const full=panel.querySelectorAll('[data-copy-ice]:checked').length===offer.technique.count;
      for(const el of panel.querySelectorAll('[data-copy-ice]'))el.disabled=full&&!el.checked;
      panel.querySelector('[data-actor-confirm]').disabled=!full;
      return;
    }
    if(!panel.querySelector('[data-actor-encore-recipient]'))return;
    if(e.target.matches('[data-actor-encore-recipient]')){
      const o=currentPrivateGameplayView()?.actorCopies?.find(r=>r.eventId===panel.dataset.event&&r.playerId===panel.dataset.owner&&r.mode===panel.dataset.mode)?.encore;
      const p=o?.recipients.find(r=>r.id===e.target.value);
      panel.querySelector('[data-actor-encore-fields]').innerHTML=p?SagaEncoreTraining.rewardFields(o,p,'actor-'):'';
    }
    panel.querySelector('[data-actor-confirm]').disabled=!(panel.querySelector('[data-actor-encore-used]')?.value&&panel.querySelector('[data-actor-encore-reward]')?.value);
  });
  document.addEventListener('input',e=>{
    if(!e.target.matches('[data-actor-search]'))return;
    const select=e.target.closest('[data-actor-panel]').querySelector('select');
    const q=e.target.value.toLowerCase();
    select.innerHTML=catalogue.filter(a=>label(a).toLowerCase().includes(q)).map(a=>option(a.id,label(a))).join('');
    e.target.closest('[data-actor-panel]').querySelector('[data-actor-confirm]').disabled=!select.options.length;
  });
  document.addEventListener('click',e=>{
    const targetButton=e.target.closest('[data-support-target]');
    if(targetButton)return requestServerTeamChange('supporting-cast',targetButton.dataset.supportOwner,'','',{targetPlayerId:targetButton.dataset.supportTarget});
    const tab=e.target.closest('[data-actor-trainer]');
    if(tab){
      const root=tab.closest('[data-actor-panel]');
      root.querySelectorAll('[data-actor-trainer]').forEach(button=>button.setAttribute('aria-pressed',String(tab===button)));
      root.querySelectorAll('[data-actor-roster]').forEach(group=>group.hidden=group.dataset.actorRoster!==tab.dataset.actorTrainer);
      return;
    }
    const panel=e.target.closest('[data-actor-confirm]')?.closest('[data-actor-panel]');
    if(!panel)return;
    const {owner,mode,event}=panel.dataset;
    const abilityId=panel.querySelector('[data-actor-role]')?.value,retain=!!panel.querySelector('[data-retain]')?.checked;
    if(panel.dataset.islandTakeover||panel.dataset.lockedTakeover)return requestServerTeamChange('actor-copy',owner,'','',{
      eventId:event,mode,followUp:abilityId,retain,additional:!!panel.querySelector('[data-additional]')?.checked});
    if(panel.dataset.forecastSlot)return sendGymOpeningCommand('forecast-steal',{playerId:owner,eventId:event,
      instanceId:panel.dataset.forecastSlot,followUp:abilityId,retain,additional:!!panel.querySelector('[data-additional]')?.checked});
    if(mode==='cast')return requestServerTeamChange('casting-call',owner,'','',{abilityId,retain});
    const rewardPicker=panel.querySelector('[data-shared-reward] [data-performance]');
    if(rewardPicker){
      const offer=currentPrivateGameplayView()?.actorCopies?.find(o=>o.eventId===event&&o.playerId===owner&&o.mode===mode);
      if(!offer?.sharedReward&&!offer?.seasonal)return;
      const performance=performanceStep(offer,rewardPicker.dataset.path.split(',').map(Number)).input;
      if(!performance)return;
      return requestServerTeamChange('actor-copy',owner,'','',{eventId:event,mode,followUp:abilityId,retain,performance,
        additional:!!panel.querySelector('[data-additional]')?.checked});
    }
    if(panel.querySelector('[data-copy-ice]'))return requestServerTeamChange('actor-copy',owner,'','',{eventId:event,mode,
      pokemonIds:Array.from(panel.querySelectorAll('[data-copy-ice]:checked'),el=>el.value)});
    if(panel.querySelector('[data-copy-legacy]'))return requestServerTeamChange('actor-copy',owner,'','',{eventId:event,mode,
      donorId:panel.querySelector('[data-copy-legacy]').value,move:panel.querySelector('[data-copy-move]').value,pokemonId:panel.querySelector('[data-copy-recipient]').value});
    if(panel.querySelector('[data-actor-stick]')){
      const offer=currentPrivateGameplayView()?.actorCopies?.find(o=>o.eventId===event&&o.playerId===owner&&o.mode===mode);
      const stickTarget=stickChoice(panel,offer?.stickUp);
      if(!stickTarget)return;
      return requestServerTeamChange('actor-copy',owner,'','',{eventId:event,mode,followUp:abilityId,retain,stickTarget});
    }
    if(panel.querySelector('[data-actor-vow],[data-actor-aura]')){
      const offer=currentPrivateGameplayView()?.actorCopies?.find(o=>o.eventId===event&&o.playerId===owner&&o.mode===mode)?.silence;
      if(!offer)return;
      const targetPokemonId=offer.roster?panel.querySelector('[data-actor-vow]').value:offer.pokemonId;
      if(!targetPokemonId)return;
      return requestServerTeamChange('actor-copy',owner,'','',{eventId:event,mode,followUp:abilityId,retain,
        additional:!!panel.querySelector('[data-additional]')?.checked,targetPokemonId,...(offer.cost?{auraCost:offer.cost}:{})});
    }
    if(panel.querySelector('[data-actor-presence]')){
      const offer=currentPrivateGameplayView()?.actorCopies?.find(o=>o.eventId===event&&o.playerId===owner&&o.mode===mode);
      const presenceTargets=presenceSelection(panel,offer?.presence);
      if(!presenceTargets)return;
      return requestServerTeamChange('actor-copy',owner,'','',{eventId:event,mode,followUp:abilityId,retain,presenceTargets});
    }
    const hot=panel.querySelector('[data-actor-hot]');
    if(hot){
      const pick=currentPrivateGameplayView()?.actorCopies?.find(o=>o.eventId===event&&o.playerId===owner)?.hot?.options[hot.value];
      if(!pick)return;
      return requestServerTeamChange('actor-copy',owner,'','',{eventId:event,mode,followUp:abilityId,retain,
        originalId:pick.originalId,replacementId:pick.id});
    }
    if(panel.querySelector('[data-hex-species]'))return requestServerTeamChange('actor-copy',owner,'','',{
      eventId:event,mode,followUp:abilityId,retain,additional:!!panel.querySelector('[data-additional]')?.checked,...SagaAbilityHex.values(panel)});
    if(panel.querySelector('[data-actor-juggle]'))return requestServerTeamChange('actor-copy',owner,'','',{
      eventId:event,mode,followUp:abilityId,retain,[panel.querySelector('[data-blind-slot]')?'slotIds':'pokemonIds']:Array.from(panel.querySelectorAll('[data-actor-juggle]'),el=>el.value)});
    const reward=panel.querySelector('[data-actor-encore-reward]');
    if(reward)return requestServerTeamChange('actor-copy',owner,'','',{eventId:event,mode,followUp:abilityId,retain,
      pokemonId:panel.querySelector('[data-actor-encore-recipient]').value,usedMove:panel.querySelector('[data-actor-encore-used]').value,
      reward:reward.value,rewardKind:reward.selectedOptions[0]?.parentElement.label==='Ability'?'ability':'move'});
    if(panel.querySelector('[data-actor-pair]'))return requestServerTeamChange('actor-copy',owner,'','',{
      eventId:event,mode,followUp:abilityId,retain,additional:!!panel.querySelector('[data-additional]')?.checked,
      pokemonIds:Array.from(panel.querySelectorAll('[data-actor-pair]:checked'),box=>box.value)});
    const target=panel.querySelector('[data-actor-target]');
    if(!target)return requestServerTeamChange('actor-copy',owner,'','',{eventId:event,mode});
    requestServerTeamChange('actor-copy',owner,'','',{eventId:event,mode,followUp:abilityId,retain,
      additional:!!panel.querySelector('[data-additional]')?.checked,type:target.value,targetPokemonId:target.value,
      trainingIndex:target.selectedIndex,hostId:target.value,donorId:panel.querySelector('[data-actor-donor]')?.value,pokemonIds:Array.from(target.selectedOptions,o=>o.value)});
  });
  return {screen,responses};
})();

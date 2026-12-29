'use strict';
(function(root,factory){
  if(typeof module==='object' && module.exports)module.exports=factory(require('./provisional-declaration-runtime'),
    require('./gameplay-visibility'),require('node:crypto'),()=>require('./pokemon-build-data').pokemon,()=>require('./victory-road-catalog'));
  else root.SagaPredictions=factory(root.rivalSagaProvisionalDeclarationRuntime,null,root.crypto,()=>root.rivalSagaBuildData?.pokemon,()=>root.VictoryRoadCatalog);
})(globalThis,function(timing,visibility,crypto,catalog,road){
  const quiz="Who's That Pokémon?";
  const types='Normal Fire Water Electric Grass Ice Fighting Poison Ground Flying Psychic Bug Rock Ghost Dragon Dark Steel Fairy'.split(' ');
  const key=s=>s.series+':G'+Number(s.gym);
  const clean=x=>String(x||'').replaceAll('♀','f').replaceAll('♂','m').normalize('NFD').toLowerCase().replace(/[^a-z0-9]/g,'');
  const active=r=>r && !r.undone && !r.cancelled && !['cancelled','undone','expired'].includes(r.status);
  const here=(s,r)=>active(r)&&r.series===s.series&&Number(r.gym)===Number(s.gym);
  const slotName=p=>p.selectedBattleSpecies||p.committedSpeciesAtLock||p.pokemonName;
  const pair=(b,p)=>[b.player1Id,b.player2Id].includes(p);
  const rival=(b,p)=>b.player1Id===p?b.player2Id:b.player1Id;
  const idsMatch=(a,b)=>a.length>0 && a.length===b.length && a.every(id=>b.includes(id));
  const rules={
    'Scout Report':e=>e.predictions['Scout Report'],
    'Bookie':e=>e.predictions.Bookie,
    'Opening Read':e=>e.predictions['Opening Read'],
    'Bounty Hunter':e=>e.predictions['Bounty Hunter'],
    'Guts & Glory':e=>e.predictions['Guts & Glory'],
    'Called Shot':e=>e.predictions['Called Shot'],
    'Hard Read':e=>e.predictions['Hard Read'],
    'Locked-In':e=>e.predictions['Locked-In'],
    'Most Wanted':e=>e.predictions['Most Wanted'],
    'Wild Hunch':e=>e.predictions['Wild Hunch'],
    [quiz]:e=>e.predictions[quiz]
  };
  function context(s,id){
    const phase=timing.phaseStateRecord(s)?.battlePhase||{},step=phase.substep;
    const teams=s.battleTeams?.[key(s)]||{}, schedule=s.battleSchedules?.[key(s)]?.generatedBattles||[];
    const before=!phase.teamPreviewRevealedAt && ['action','battle'].includes(timing.phaseFor(s)) &&
      !['teamPreview','rivalBattles','battleDataReporting'].includes(step);
    const preview=timing.phaseFor(s)==='battle' && step==='teamPreview';
    const upcoming=timing.phaseFor(s)==='battle' && ['teamPreview','rivalBattles'].includes(step)?schedule.filter(b=>
      b.status==='Not Started' && !b.battleRecordId && !b.startedAt &&
      !phase.blindBattleStarts?.some(r=>r.battleId===b.id) &&
      !(s.battleRecords||[]).some(r=>here(s,r)&&(r.scheduledBattleId===b.id||pair(r,b.player1Id)&&pair(r,b.player2Id)))):[];
    const roster=(s.pokemonRecords||[]).filter(p=>p.trainerId===id && !['Released','Removed'].includes(p.status) && (p.rosterType||'Active')==='Active');
    return {teams,step,before,preview,upcoming,roster,opponents:s.players.filter(p=>p.id!==id)};
  }
  function sources(s,game,title){
    const rows=[];
    const add=(id,...names)=>{
      const labels=names.filter(n=>typeof n==='string' && clean(n)).map(clean);
      if(id && labels.length)rows.push({id,names:labels});
    };
    // Some wheel ledgers replace their current landing instead of appending.
    // A later revision must not revoke a correct prediction of the first spin.
    const revision=(id,n,...labels)=>{
      const rev=Number(n||1);
      const start=rows.length;
      add(id+'#'+rev,...labels);
      if(rows.length>start)Object.assign(rows.at(-1),{origin:id,rev});
    };
    if(title==='Wild Hunch'){
      const v=s.v2,series=s.series;
      const ops=[...(v?.actionPhaseBySeriesId?.[series]?.actions||[]),...(v?.routeEffectOperationsBySeriesId?.[series]||[])];
      const valid=new Set(ops.filter(o=>o.resultId && !['master-ball-token','temporary-injection'].includes(o.type)&&active(o)&&Number(o.gym)===Number(s.gym)).map(o=>o.resultId));
      for(const route of v?.routeEncounterBySeriesId?.[series]?.routes||[])for(const r of route.encounterResults||[]){
        if(!active(r)||!valid.has(r.resultId))continue;
        for(const rev of r.revisions||[])if(rev.residentId && !['premium-selection','bug-net','master-ball','master-ball-selection'].includes(rev.reason) && rev.revisionNumber<=r.currentRevision)
          add(r.resultId+':'+rev.revisionNumber,rev.primaryType,...(rev.types||[]));
      }
      return rows;
    }
    for(const session of [...(s.wheelSessions||[]),...(s.classAcquisitions||[])])if(here(s,session))
      for(const r of session.rolls||[])if(active(r))add(r.id,r.outcomeLabel,r.outcomeId,r.result);
    for(const v of [...(s.gameCornerSessions||[]),...(s.actionServiceSessions||[]).filter(r=>r.locationId==='gamecorner')])if(here(s,v)){
      const modifier=v.modifierRoulette;
      if(modifier?.rolled)add(modifier.id,modifier.rolled,modifier.rolled==='rigged'?'Rigged Wheel':'');
      for(const [i,r] of (v.roulette?.spins||[]).entries())add(v.id+':roulette:'+i,r.label);
    }
    for(const l of s.log||[])if(here(s,l)&&l.type==='route-acquisition'){
      const hit=/Collector Wheel (hit|miss)\b/i.exec(l.item);
      if(hit)add('collector:'+l.id,hit[1]);
    }
    for(const d of game?.undoFoundation?.decisions||[]){
      if(d.type!=='undoFinalPartyClassRewards'||d.gymId!==key(s)||!active(d))continue;
      for(const change of d.changes||[]){
        if(change.ability!=='class-double-grave'||change.spins)continue;
        const ids=game.finalPartyCurseRolls?.[JSON.stringify([key(s),change.playerId])]||[];
        ids.slice(0,change.count).forEach((cid,i)=>add(change.logId+':'+i,cid,require('./class-double-grave-wheel').describe(cid).name));
      }
    }
    for(const spin of game?.doubleGraveSpins||[])if(active(spin)&&spin.gymId===key(s)){
      const names=visibility?[spin.result,...(spin.additional||[])].map(id=>require('./class-double-grave-wheel').describe(id).name):[];
      revision(spin.id,spin.revision,spin.result,...names);
    }
    for(const spin of game?.momentumWheel?.spins||[])if(active(spin))
      revision(spin.id,spin.rerollRevision,spin.outcome,spin.outcome==='next-tier'?'Next-Tier Pokémon':spin.outcome==='ditto'?'Ditto Token':'');
    const gates=road()?.gates||[];
    for(const f of game?.formatReplacementLedger?.records||[])if(active(f)&&f.coveredSeries===s.series&&Number(f.coveredGym)===Number(s.gym)){
      for(const [i,d] of (f.draws||[]).entries())add(f.id+':draw:'+i,d.result,f.slicePool?.find(x=>x.id===d.result)?.name);
    }
    for(const entry of Object.values(game?.victoryRoad?.allInRecords||{})){
      const roll=game.victoryRoad.rolls?.find(r=>r.id===entry.rollId);
      if(here(s,roll)&&active(entry))add('all-in:'+entry.rollId,entry.outcome);
    }
    for(const e of game?.victoryRoad?.events||[]){
      if(!['victory-road-started','victory-road-slice-selected','victory-road-rerolled'].includes(e.type))continue;
      const r=game.victoryRoad.rolls?.find(r=>r.id===e.rollId);
      if(!here(s,r)||!active(e)||e.type==='victory-road-started'&&r.choiceEventId||
        e.type==='victory-road-rerolled'&&!['gate','slice'].includes(e.stage))continue;
      const gate=gates.find(g=>g.id===r.gateId);
      const result=e.result||e.sliceId||e.gateId;
      const label=gates.find(g=>g.id===result)?.name||gate?.slices?.find(t=>t.id===result)?.name;
      add(e.id,result,label, r.tokenWheel?.landing && e.type!=='victory-road-started' &&
        e===game.victoryRoad.events.filter(x=>x.rollId===r.id && ['victory-road-slice-selected','victory-road-rerolled'].includes(x.type)).at(-1)?r.tokenWheel.landing.name:'');
    }
    return rows;
  }
  function capture(s,v,game){
    let changed=false;
    for(const q of v.quests){
      if(!q.watch || q.paid || !['Hard Read','Wild Hunch'].includes(q.title))continue;
      const before=new Set(q.watch.before);
      const next=sources(s,game,q.title).find(x=>!before.has(x.id));
      if(!next)continue;
      q.lastRoll={id:next.id,...(next.origin?{origin:next.origin,rev:next.rev}:{}),choice:q.watch.choice,hit:next.names.includes(clean(q.watch.choice))};
      delete q.watch;
      changed=true;
    }
    return changed;
  }
  function inspect(s,v,e,game){
    const id=v.playerId,ctx=context(s,id),results={};
    for(const q of v.quests){
      const p=q.pick;
      if(q.title===quiz)results[quiz]=!!q.challenge?.passed;
      if(q.lastRoll?.hit)results[q.title]=sources(s,game,q.title).some(r=>
        r.id===q.lastRoll.id && r.names.includes(clean(q.lastRoll.choice)) ||
        r.origin && r.origin===q.lastRoll.origin && r.rev>q.lastRoll.rev);
      if(!p && !q.calls)continue;
      switch(q.title){
        case 'Scout Report':
          results[q.title]=!!ctx.teams[p.opponent]?.locked && ['teamPreview','rivalBattles','battleDataReporting'].includes(ctx.step) &&
            (visibility && game?visibility.publicSlots(game,key(s),p.opponent):ctx.teams[p.opponent].lockedSlots||[])
              .some(slot=>clean(slotName(slot))===clean(p.name));
          break;
        case 'Bookie':
          results[q.title]=(s.battleRecords||[]).some(r=>here(s,r)&&r.scheduledBattleId===p.battle && r.winnerId===p.winner && pair(r,p.winner)&&pair(r,p.other));
          break;
        case 'Bounty Hunter':results[q.title]=e.wins.some(g=>g.opponent===p.opponent);break;
        case 'Called Shot':results[q.title]=e.games.some(g=>g.opponent===p.opponent&&g.replay?.knockouts?.some(k=>k.by===p.by&&k.target===p.target));break;
        case 'Opening Read':
        case 'Guts & Glory':
          results[q.title]=q.calls.some(c=>e.games.some(g=>g.battleId===c.battle && g.opponent===c.opponent &&
            (q.title==='Opening Read'?g.opposingReport?.lead===c.lead:g.won&&g.replay?.lead===c.lead)));
          break;
        case 'Locked-In':
          results[q.title]=ctx.teams[id]?.locked && idsMatch(p.ids,(ctx.teams[id].lockedSlots||[]).map(t=>t.pokemonRecordId)) &&
            ctx.teams[id].lockedSlots.every(t=>clean(p.names[p.ids.indexOf(t.pokemonRecordId)])===clean(t.committedSpeciesAtLock||t.pokemonName||slotName(t))) &&
            e.wins.length>=2;
          break;
        case 'Most Wanted': {
          const marks=game?.privateGameplayRecords?.find(r=>r.kind==='bulletin-marks'&&r.questId===q.id&&r.recipientPlayerId===id&&r.gymId===key(s))?.marks;
          const hits=marks?.filter(m=>e.games.some(g=>g.opponent===m.owner && g.replay?.knockouts?.some(k=>k.target===m.target))).length||0;
          results[q.title]=hits>=3;
          break;
        }
      }
    }
    return results;
  }
  function speciesList(){
    const list=new Map();
    for(const [name,data] of Object.entries(catalog()||{})){
      const dex=data.dex;
      if(dex>0 && dex<=1025 && (!list.has(dex)||list.get(dex).length>name.length))list.set(dex,name);
    }
    return list;
  }
  function challenge(q,values,now){
    const at=Date.parse(now),list=speciesList();
    if(!Number.isFinite(at)||list.size<5)throw Error('Load the Pokémon catalog first.');
    if(!values.length){
      if(!q.challenge?.finished && q.challenge?.until>at)throw Error('The timer is already running.');
      const pool=[...list.keys()],dex=[];
      while(dex.length<5){
        const i=crypto.randomInt?crypto.randomInt(pool.length):crypto.getRandomValues(new Uint32Array(1))[0]%pool.length;
        dex.push(pool.splice(i,1)[0]);
      }
      q.challenge={dex,until:at+30000};return;
    }
    const c=q.challenge;
    if(!c || c.until<=at || c.finished || values.length!==5)throw Error('Start a fresh 30-second round.');
    c.finished=true;
    c.correct=values.filter((answer,i)=>{
      const name=list.get(c.dex[i]);
      if(!name)return false;
      // The artwork uses the National Dex species, even where the set builder
      // has only form-qualified entries (e.g. Aegislash-Shield).
      const base=name.replace(/-(shield|male|red-striped|standard|speed|two-segment|ice|therian|origin|large|ordinary|dusk|family-of-four|aria|disguised|red-meteor|full-belly|pau|zero|sky|green-plumage|curly|amped|rapid-strike|solo|plant|10)$/,'');
      return [clean(name),clean(base)].includes(clean(answer));
    }).length;
    c.passed=c.correct===5;
  }
  function evidenceExists(s,id,opponent){
    return s.battleRecords?.some(r=>here(s,r)&&pair(r,id)&&pair(r,opponent)) ||
      s.battleSchedules?.[key(s)]?.generatedBattles?.some(r=>pair(r,id)&&pair(r,opponent)&&(r.startedAt||r.battleRecordId||['In Progress','Completed'].includes(r.status)));
  }
  function apply(game,c,now){
    const s=game.state,id=c.playerId,values=c.values;
    const v=s.bulletinBoardSessions?.find(v=>here(s,v)&&v.playerId===id&&v.confirmed&&v.status==='active');
    const q=v?.quests.find(q=>q.id===c.questId && q.status==='active'&&!q.paid);
    const check=(condition,msg='That prediction is unavailable or already locked.')=>{if(!condition)throw Error(msg);};
    check(q && Object.hasOwn(rules,q.title) && !q.pick && Array.isArray(values) && values.length<=24 &&
      values.every(v=>typeof v==='string'&&v.trim()&&v.length<=160));
    const [a,b,d]=values,ctx=context(s,id),opponent=pid=>ctx.opponents.some(p=>p.id===pid);
    const slots=pid=>ctx.teams[pid]?.lockedSlots||[];
    const visible=pid=>visibility?visibility.publicSlots(game,key(s),pid):slots(pid);
    const has=(rows,pid)=>rows.some(t=>t.pokemonRecordId===pid);
    const battle=ctx.upcoming.find(r=>r.id===a);
    let publicNote='';
    switch(q.title){
      case quiz:challenge(q,values,now);break;
      case 'Hard Read':
      case 'Wild Hunch':
        check(!q.watch && values.length===1 && clean(a) && (q.title==='Wild Hunch'?types.includes(a):
          !(s.wheelSessions||[]).some(w=>here(s,w)&&(w.isSpinning||w.pendingOutcomeId))));
        q.watch={choice:a,before:sources(s,game,q.title).map(x=>x.id)};
        break;
      case 'Scout Report':
        check(ctx.before && values.length===2 && opponent(a) && clean(b));
        q.pick={opponent:a,name:b};break;
      case 'Bookie':
        check(values.length===2 && battle && !pair(battle,id) && pair(battle,b));
        q.pick={battle:a,winner:b,other:rival(battle,b)};break;
      case 'Opening Read':
      case 'Guts & Glory': {
        check(values.length===2 && battle && pair(battle,id) && !q.calls?.some(x=>x.battle===a));
        const other=rival(battle,id),own=q.title==='Guts & Glory';
        const choices=own?slots(id):visible(other);
        check(has(choices,b));
        (q.calls||=[]).push({battle:a,opponent:other,lead:b});
        if(own)publicNote=slotName(choices.find(t=>t.pokemonRecordId===b));
        break;
      }
      case 'Bounty Hunter':
        check(ctx.preview && values.length===1 && opponent(a) && !evidenceExists(s,id,a));
        q.pick={opponent:a};publicNote=s.players.find(p=>p.id===a).name;break;
      case 'Called Shot':
        check(ctx.preview && values.length===3 && opponent(a) && !evidenceExists(s,id,a) && has(slots(id),b) && has(visible(a),d));
        q.pick={opponent:a,by:b,target:d};break;
      case 'Locked-In': {
        check(ctx.before && (ctx.step==='teamPreparation'||timing.phaseFor(s)==='action') && !ctx.teams[id]?.locked &&
          values.length && new Set(values).size===values.length && values.every(pid=>ctx.roster.some(p=>p.id===pid)));
        const names=values.map(pid=>ctx.roster.find(p=>p.id===pid).name);
        q.pick={ids:values,names};publicNote=names.join(', ');break;
      }
      case 'Most Wanted': {
        check(ctx.preview && values.length===ctx.opponents.length && values.length>=3 && !ctx.opponents.some(p=>evidenceExists(s,id,p.id)));
        const reports=(game.privateGameplayRecords||[]).filter(r=>r.kind==='ranger-battle-report' && r.gymId===key(s) && !r.revokedAt && r.recipientPlayerId===id);
        const marks=ctx.opponents.map((p,i)=>{
          check(reports.some(r=>r.targets.some(t=>t.ownerPlayerId===p.id && t.pokemonRecordId===values[i])),'Use your received Battle Report for each opponent.');
          return {owner:p.id,target:values[i]};
        });
        game.privateGameplayRecords.push({kind:'bulletin-marks',id:crypto.randomUUID(),questId:q.id,recipientPlayerId:id,gymId:key(s),marks});
        q.pick={marked:true};break;
      }
    }
    (s.log||=[]).unshift({id:crypto.randomUUID(),timestamp:now,series:s.series,gym:s.gym,phase:timing.phaseFor(s),
      playerId:id,player:s.players.find(p=>p.id===id).name,action:'phase',category:'action',type:'bulletin-prediction',undoable:false,
      item:q.title+(publicNote?' · '+publicNote:q.title===quiz?(values.length?' · Answers submitted':' · Timer started'):' · Prediction locked')});
  }
  return {rules,apply,context,inspect,capture,quiz,types,slotName};
});

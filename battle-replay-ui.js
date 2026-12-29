'use strict';
const battleReplayEditor=(()=>{
  const get=id=>document.getElementById(id);
  const pending=new Map();
  let savedId='',key='',draft=null,removed=false,busy=false,original=null;
  const identity=()=>JSON.stringify([currentBackendGameId(),state.series,state.gym,state.pendingBattle?.scheduledBattleId,
    els.battlePlayer1.value,els.battlePlayer2.value]);
  const context=()=>({series:state.series,gym:state.gym,scheduledBattleId:state.pendingBattle?.scheduledBattleId||'',
    player1Id:els.battlePlayer1.value,player2Id:els.battlePlayer2.value,winnerId:els.battleWinner.value,
    player1Pokemon:readBattleStatEntries(els.battleP1Stats),player2Pokemon:readBattleStatEntries(els.battleP2Stats)});
  function message(text) {get('replayStatus').textContent=text;}
  function review(replay) {
    const panel=get('replayReview');
    panel.replaceChildren();
    panel.hidden=!replay;
    if(!replay)return;
    const row=context();
    row.id=savedId||'pending-replay';
    row.replay=replay;
    row.winnerId=replay.winnerId;
    syncDeaths(row,replay);
    const before=(state.battleRecords||[]).filter(r=>r.id!==row.id);
    // Evaluate public conditions only. Never expose another Trainer's quest choices.
    const quests=Object.keys(SagaBattleReplay.rules).map(title=>({title}));
    for(const [i,p] of replay.reports.entries()){
      const playerId=replay['player'+(i+1)+'Id'];
      const sample=records=>SagaBulletin.evidence({...state,battleRecords:records},{playerId,quests});
      const prior=sample(before),after=sample([...before,row]);
      const earned=quests.filter(({title})=>SagaBattleReplay.rules[title](after)&&!SagaBattleReplay.rules[title](prior));
      const section=document.createElement('section');
      function add(parent,tag,text,cls=''){
        const el=document.createElement(tag);
        el.className=cls;el.textContent=text;parent.append(el);
        return el;
      }
      add(section,'strong',get('battlePlayer'+(i+1)+'Name').textContent+
        (playerId===replay.winnerId?(replay.forfeit?' · Won by forfeit':' · Winner'):''));
      for(const warning of p.warnings||[])add(section,'p',warning,'replay-caution');
      add(section,'p',earned.length?'New quest conditions met':'No new quest conditions');
      for(const {title} of earned)add(section,'span',title,'replay-quest');
      if(p.events?.length){
        const details=add(section,'details','');
        add(details,'summary','Turn details');
        for(const [turn,text] of p.events)add(details,'p',(turn?'T'+turn:'Start')+' · '+text);
      }
      panel.append(section);
    }
  }
  // The checkbox tracks final survival. Revival can yield more than one death.
  function syncDeaths(row,replay){
    replay.reports.forEach((report,i)=>{
      for(const p of row['player'+(i+1)+'Pokemon']){
        const stats=report.stats.find(s=>s.id===p.pokemonId);
        if(stats?.alive===p.alive && stats.deaths!=null)p.deaths=stats.deaths;
      }
    });
  }
  function show(replay) {
    review(replay);
    const count=replay?.reports?.[0]?.turns;
    get('replaySummary').textContent=count?count+' turns · '+(draft?'Ready to save':'Saved'):'Optional';
    get('removeReplay').hidden=!replay;
    if (replay) message((draft?'Review the winner and stats, then save. ':'Replay saved. ')+
      replay.reports.map((p,i)=>get('battlePlayer'+(i+1)+'Name').textContent+' · '+p.stats.reduce((sum,r)=>sum+r.kos,0)+' KOs').join(' / '));
    else message('Import before saving to track battle quests. Chat and raw logs are not stored.');
  }
  function fill(replay) {
    els.battleWinner.value=replay.winnerId;
    [els.battleP1Stats,els.battleP2Stats].forEach((column,i)=>{
      for(const row of column.querySelectorAll('.battle-stat-entry')) {
        const stats=replay.reports[i].stats.find(r=>r.id===row.dataset.pokemonId);
        if(!stats)continue;
        row.querySelector('.battle-active').checked=true;
        row.querySelector('.battle-kos').textContent=stats.kos;
        row.querySelector('.battle-fainted').checked=!stats.alive;
      }
      for(const row of column.querySelectorAll('.battle-stat-entry')) {
        if (!replay.reports[i].stats.some(r=>r.id===row.dataset.pokemonId))row.querySelector('.battle-active').checked=false;
      }
      syncBattleActiveRows(column);
    });
    els.battleDifferentialPreview.textContent=calculatedBattleDifferential().text;
  }
  function render(saved) {
    savedId=saved?.id||'';
    const next=identity();
    if(next!==key || saved?.replay!==original && JSON.stringify(saved?.replay)!==JSON.stringify(original)) {
      key=next; draft=null; removed=false;original=saved?.replay;
      get('replaySource').value='';get('replayOrder').value='auto';
      get('replayPanel').open=false;
    }
    get('replayOrder').options[1].textContent=get('battlePlayer1Name').textContent+' first';
    get('replayOrder').options[2].textContent=get('battlePlayer2Name').textContent+' first';
    if(draft)fill(draft.replay);
    if(!busy)show(draft?.replay||(!removed&&original));
  }
  async function load() {
    if(busy)return;
    const source=get('replaySource').value.trim(),order=get('replayOrder').value;
    const match=identity(),record=context();
    if(!source)return message('Paste a replay link or log first.');
    busy=true;get('importReplay').disabled=true;
    message('Checking teams and battle events…');
    try {
      let log;
      if(/^https?:/i.test(source)) {
        const response=await backendFetch('/api/games/'+encodeURIComponent(currentBackendGameId())+'/battle-replay',{
          method:'POST',body:JSON.stringify({url:source})});
        const payload=await response.json();
        if(!response.ok)throw Error(payload.error||'Replay unavailable. Paste its log instead.');
        log=payload.log;
      } else log=SagaBattleReplay.clean(source);
      await ensurePokemonBuildDataLoaded({renderOnLoad:false});
      if(match!==identity())return;
      const replay=SagaBattleReplay.parse(log,state,record,order);
      if(SagaBattleReplay.duplicate(state.battleRecords,replay,savedId))throw Error('This replay is already assigned to another battle.');
      draft={log,order,replay};removed=false;
      fill(replay);show(replay);
      get('replaySource').value='';
    } catch(error) {
      if(match===identity())message(error.message||'Could not read this replay.');
    } finally {busy=false;get('importReplay').disabled=false;}
  }
  function attach(record,saved) {
    if (busy) {alert('Wait for the replay check to finish.');return false;}
    if (key!==identity())return !saved?.replay;
    const replay=draft?.replay||(!removed&&saved?.replay);
    if (replay && SagaBattleReplay.duplicate(state.battleRecords,replay,record.id)){
      message('This replay is already assigned to another battle.');
      return false;
    }
    if(replay)syncDeaths(record,replay);
    if (replay && !SagaBattleReplay.matches(record,replay)) {
      get('replayPanel').open=true;
      message('The winner or lineup stats changed. Remove or reimport the replay before saving.');
      return false;
    }
    if (replay)record.replay=replay;
    if (draft && backendSync.enabled) pending.set(record.id,{game:currentBackendGameId(),...draft});
    key='';draft=null;original=null;removed=false;
    get('replaySource').value='';
    return true;
  }
  function sources(snapshot) {
    if(!pending.size)return undefined;
    const rows=[];
    for(const r of snapshot.battleRecords||[]) {
      const source=pending.get(r.id);
      if(source && source.game===currentBackendGameId() && r.replay && JSON.stringify(r.replay)===JSON.stringify(source.replay))
        rows.push({id:r.id,log:source.log,order:source.order});
    }
    return rows.length?rows:undefined;
  }
  function saved(snapshot) {
    for (const row of sources(snapshot)||[]) pending.delete(row.id);
  }
  function bind() {
    get('importReplay').addEventListener('click',load);
    get('removeReplay').addEventListener('click',()=>{
      draft=null;removed=true;show(null);
      message('Replay removed. Review the stats and save to update rewards.');
    });
  }
  return {render,bind,attach,sources,saved};
})();

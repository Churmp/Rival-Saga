'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const replay=require('../battle-replay'),server=require('../battle-replay-server'),board=require('../bulletin-automation');
const {bulletinQuestRewards}=require('../bulletin-quest-data');
const mine=['Pikachu','Charmander','Squirtle','Bulbasaur','Gengar','Garchomp'];
const rivals=['Eevee','Pidgey','Snorlax','Abra','Caterpie','Dratini'];
const intro=['|player|p1|Ace|1','|player|p2|Rival|2','|gametype|singles','|teamsize|p1|6','|teamsize|p2|6','|start',
  '|c|Ace|PRIVATE CHAT'];
const send=(i,name)=>'|switch|p'+i+'a: '+name+'|'+name+', L50|100/100';
const move=(n,name,i=1)=>['|turn|'+n,'|move|p'+i+'a: Attacker|'+name+'|p'+(3-i)+'a: Defender'];
const ko=i=>['|-damage|p'+i+'a: Defender|0 fnt','|faint|p'+i+'a: Defender'];
const sweep=(lead=0)=>[...intro,send(1,mine[lead]),...['Surf','Earthquake','Ice Beam','Shadow Ball','Quick Attack','Seed Bomb']
  .flatMap((m,i)=>[send(2,rivals[i]),...move(i+1,m),...ko(2)]),'|win|Ace'].join('\n');
const ctx={series:'Kanto',gym:1};
function record(id='b') {
  const team=(names,prefix)=>names.map((pokemonName,i)=>({pokemonId:prefix+i,pokemonName}));
  return {...ctx,id,scheduledBattleId:id,player1Id:'a',player2Id:id,player1Pokemon:team(mine,'a'),player2Pokemon:team(rivals,id)};
}
function result(log,id='b'){
  const r=record(id);
  const parsed=replay.parse(log,{},r);
  r.replay=parsed;r.winnerId=parsed.winnerId;
  parsed.reports.forEach((report,i)=>report.stats.forEach(({alive,kos},j)=>Object.assign(r['player'+(i+1)+'Pokemon'][j],{alive,kos,deaths:alive?0:1})));
  return r;
}
function verify(titles,logs) {
  const quests=titles.map(title=>{
    const [difficulty,rows]=Object.entries(board.pool).find(([,rows])=>rows.some(([t])=>t===title));
    return {id:title,title,difficulty,description:rows.find(([t])=>t===title)[1],reward:bulletinQuestRewards[difficulty],paid:false,completed:false,status:'active'};
  });
  const s={...ctx,players:['a','b','c','d','e'].map(id=>({id,balance:500})),bulletinBoardSessions:[{...ctx,playerId:'a',id:'visit',status:'active',confirmed:true,quests}],
    battleRecords:logs.map((log,i)=>result(log,'bcde'[i]))};
  const records=structuredClone(s.battleRecords);
  for(const r of s.battleRecords)delete r.replay;
  assert.deepEqual(board.reconcile(s,'none','battle'),[]);
  s.battleRecords=records;
  board.reconcile(s,'pay','battle');
  assert.deepEqual(s.bulletinBoardSessions[0].quests.filter(q=>!q.paid).map(q=>q.title),[]);
  assert.equal(s.players[0].balance,500+quests.reduce((sum,q)=>sum+q.reward,0));
  assert.deepEqual(board.reconcile(JSON.parse(JSON.stringify(s)),'retry','battle'),[]);
  for(const r of s.battleRecords)r.undone=true;
  board.reconcile(s,'undo','battle');
  assert.equal(s.players[0].balance,500);assert.equal(s.moneyLedger.length,0);
}
test('single-battle and cross-battle wins require matching replay facts',()=>{
  verify(['First Blood','Mixed Attacker','Lead With It','Ferocity','No Mercy','Neutral Ground','Spectrum Sweep','Bluntmons'],[sweep()]);
  verify(['Four Leads','Blitzkrieg','All Gas'],[0,1,2,3].map(sweep));
});
test('switches, immediate replacement, final two and consecutive KOs',()=>{
  const lines=[...intro,send(2,rivals[0]),send(1,mine[0])];
  for(let i=1;i<=5;i++)lines.push(...move(i,'Tackle',2),...ko(1),send(1,mine[i]));
  lines.push(...move(6,'Swords Dance'),'|-boost|p1a: Garchomp|atk|2');
  for(let i=0;i<3;i++)lines.push(...(i?[send(2,rivals[i])]:[]),...move(7+i,['Outrage','Earthquake','Crunch'][i]),...ko(2));
  lines.push('|win|Ace');
  verify(['Payback','Full Rotation','Reverse Sweep','Power Up','Full Arsenal'],[lines.join('\n')]);
});
test('unique hazard recipients, set-up assist, Toxic and Poison count as one',()=>{
  const lines=[...intro,send(1,mine[0]),send(2,rivals[0]),...move(1,'Stealth Rock'),'|-sidestart|p2: Rival|move: Stealth Rock'];
  ['tox','psn','slp','par','brn'].forEach((status,i)=>{
    lines.push(send(2,rivals[i+1]),'|-damage|p2a: Defender|88/100|[from] Stealth Rock',...move(i+2,'Toxic'),'|-status|p2a: Defender|'+status);
  });
  lines.push(send(1,mine[2]),...move(7,'Surf'),...ko(2),'|win|Ace');
  const log=lines.join('\n');
  assert.equal(result(log).replay.reports[0].conditions.length,4);
  verify(['Field Control','Status Student','Status Master','Set Them Up'],[log]);
  assert.equal(result(log).replay.reports[0].hazardHits,5);
});
test('bad lineups, missing turns, ambiguous sides and duplicate battles fail closed',()=>{
  for(const log of [sweep().replace(/^\|move.*$/gm,''),sweep().replace('|move|p1a: Attacker|Surf','|movejunk|p1a: Attacker|Surf'),sweep().replace('|turn|2','|turn|4'),sweep().replaceAll('Pikachu','Ditto'),sweep().replace('|win|Ace',''),sweep()+'\n'+sweep()])assert.throws(()=>replay.parse(log,{},record()));
  const r=record();
  [r.player1Pokemon,r.player2Pokemon]=[r.player2Pokemon,r.player1Pokemon];
  assert.equal(replay.parse(sweep(),{},r).winnerId,'b');
  assert.throws(()=>replay.parse(sweep(),{},r,'normal'));
  r.player1Pokemon=r.player2Pokemon;
  const mirror=[...intro,send(1,'Pikachu'),send(2,'Pikachu'),...move(1,'Surf'),...ko(2),'|win|Ace'].join('\n');
  assert.throws(()=>replay.parse(mirror,{},r),/Either team/);
  assert.equal(replay.parse(mirror,{},r,'reverse').winnerId,'b');
});
test('server checks the source and stats without retaining chat or move names',()=>{
  const s={...ctx,players:[{id:'a'},{id:'b'}],battleRecords:[result(sweep())]},source=[{id:'b',log:sweep()}];
  assert.doesNotMatch(JSON.stringify(s),/PRIVATE CHAT|Earthquake|Ace/);
  assert.ok(server.conflict({},s));assert.equal(server.conflict({},s,source),'');
  const old=structuredClone(s);
  assert.equal(server.conflict(old,s),'');
  const cleared={battleRecords:[],log:[{type:'battle-clear',undoData:{actionType:'restoreBattleRecords',records:old.battleRecords}}]};
  assert.equal(server.conflict(old,cleared),'');
  assert.ok(server.conflict({},cleared));
  assert.equal(server.conflict(cleared,s),'');
  s.battleRecords[0].replay.reports[0].turns=1;
  assert.ok(server.conflict(old,s,source));
  s.battleRecords[0]=structuredClone(old.battleRecords[0]);
  s.battleRecords[0].player1Pokemon[0].kos--;
  assert.ok(server.conflict(old,s,source));
  assert.equal(replay.matches(s.battleRecords[0],old.battleRecords[0].replay),false);
});
test('Showdown links use just the official log endpoint with redirects disabled',async()=>{
  const url='https://replay.pokemonshowdown.com/gen9customgame-123456';
  const log=await server.download(url,async (requested,options)=>{
    assert.equal(requested,url+'.log');assert.equal(options.redirect,'error');
    return new Response(sweep());
  });
  assert.doesNotMatch(log,/PRIVATE CHAT/);assert.equal(result(log).winnerId,'a');
  for(const bad of ['http://localhost/','https://wrong.example/gen9-123',url+'/../test'])await assert.rejects(server.download(bad,()=>assert.fail()));
});

function play(lines,one=mine,two=rivals,winner='Ace') {
  const r=record();
  for(const [i,names] of [one,two].entries())names.forEach((name,j)=>r['player'+(i+1)+'Pokemon'][j].pokemonName=name);
  return replay.parse([...intro,send(1,one[0]),send(2,two[0]),...lines,'|win|'+winner].join('\n'),{},r);
}
test('identity stays on the real slot through Illusion, copied moves, Mega switches and Tera',()=>{
  const masked=play([...move(1,'Surf'),...ko(2),send(2,'Abra'),...move(2,'Tackle',2),
    '|-damage|p1a: Pikachu|0 fnt','|replace|p1a: Fox|Zoroark-Hisui, M','|faint|p1a: Fox'],
    ['Pikachu','Zoroark-Hisui',...mine.slice(2)]).reports[0];
  assert.equal(masked.lead,'a1');assert.equal(masked.stats[0].kos,0);assert.equal(masked.stats[1].kos,1);
  assert.equal(masked.stats[1].alive,false);
  const copied=play(['|-transform|p1a: Ditto|p2a: Eevee|[from] ability: Imposter',...move(1,'Tackle'),...ko(2)],
    ['Ditto',...mine.slice(1)]).reports[0];
  assert.equal(copied.stats[0].kos,1);assert.equal(copied.stab,true);
  const mega=play(['|detailschange|p1a: Charizard|Charizard-Mega-Y, M',...move(1,'Protect'),send(1,'Gengar'),send(1,'Charizard-Mega-Y'),...move(2,'Flamethrower'),...ko(2)],
    ['Charizard',...mine.slice(1)]).reports[0];
  assert.equal(mega.stats[0].kos,1);assert.equal(mega.stab,true);assert.ok(!mega.leadKO);
  const tera=play(['|turn|1','|-terastallize|p1a: Pikachu|Water','|move|p1a: Pikachu|Tera Blast|p2a: Eevee',...ko(2)]).reports[0];
  assert.equal(tera.stab,true);assert.match(JSON.stringify(tera.events),/Water/);
});
test('Revival Blessing keeps every death and the final survivor state',()=>{
  const lines=[...move(1,'Surf'),...ko(2),send(2,'Abra'),...move(2,'Revival Blessing',2),
    '|-heal|p2: Eevee|50/100|[from] move: Revival Blessing'];
  const p=play(lines).reports[1].stats[0];
  assert.equal(p.deaths,1);assert.equal(p.alive,true);
  const again=play([...lines,send(2,'Eevee'),...move(3,'Surf'),...ko(2)]);
  assert.equal(again.reports[1].stats[0].deaths,2);assert.equal(again.reports[0].stats[0].kos,2);
  assert.throws(()=>play([...lines,lines.at(-1)]),/ambiguous/);
});
test('forfeit with an empty last turn requires an explicit result and previous action',()=>{
  const lines=[...move(1,'Surf'),'|turn|2'];
  assert.throws(()=>play(lines));
  assert.throws(()=>play([...lines,'|-message|Ace forfeited.']),/conflicts/);
  assert.throws(()=>play([...move(1,'Surf'),'|-damage|p2a: Eevee|0 fnt',send(2,'Abra')]),/Missing faint/);
  const p=play([...lines,'|-message|Rival forfeited.']);
  assert.equal(p.forfeit,true);assert.equal(p.reports[0].turns,2);
  assert.throws(()=>play(['|turn|1','|-message|Rival forfeited.']));
  assert.throws(()=>play([...move(1,'Surf'),'|-damage|p2a: Eevee|0 fnt']),/Missing faint/);
});
test('contact damage, weather, status, hazards, delayed attacks and Destiny Bond use their own sources',()=>{
  for(const source of ['item: Rocky Helmet','ability: Iron Barbs','ability: Rough Skin']){
    const r=play([...move(1,'Tackle',2),'|-damage|p2a: Eevee|0 fnt|[from] '+source+'|[of] p1a: Pikachu','|faint|p2a: Eevee']).reports[0];
    assert.equal(r.stats[0].kos,1);assert.equal(r.directKOs,0);assert.ok(r.first&&r.leadKO);
  }
  for(const [setup,cause] of [
    [['|-weather|Sandstorm|[from] ability: Sand Stream|[of] p1a: Pikachu'],'Sandstorm'],
    [['|-start|p2a: Eevee|move: Leech Seed'],'Leech Seed'],
    [['|-start|p2a: Eevee|Salt Cure'],'Salt Cure'],
    [['|-status|p2a: Eevee|tox'],'psn'],
    [['|-activate|p1a: Pikachu|ability: Toxic Debris','|-sidestart|p2: Rival|move: Toxic Spikes',send(2,'Abra'),'|-status|p2a: Abra|tox'],'psn']
  ]){
    const p=play([...move(1,'Toxic'),...setup,send(1,'Gengar'),'|-damage|p2a: Target|0 fnt|[from] '+cause,'|faint|p2a: Target']).reports[0];
    assert.equal(p.stats[0].kos,1,cause);assert.ok(!p.leadKO);assert.equal(p.directKOs,0);
  }
  const delayed=play([...move(1,'Future Sight'),'|-start|p1a: Pikachu|move: Future Sight',send(1,'Gengar'),
    ...move(2,'Protect'),'|upkeep','|-end|p2a: Eevee|move: Future Sight',...ko(2)]).reports[0];
  assert.equal(delayed.stats[0].direct,1);assert.equal(delayed.stats[4].kos,0);
  const bond=play([...move(1,'Destiny Bond',2),...move(2,'Surf'),...ko(2),'|-activate|p2a: Eevee|move: Destiny Bond','|faint|p1a: Pikachu']);
  assert.deepEqual(bond.reports.map(p=>p.stats[0].kos),[1,1]);
  for(const cause of ['item: Life Orb','Recoil','confusion']){
    const p=play([...move(1,'Surf',2),'|-damage|p2a: Eevee|0 fnt|[from] '+cause,'|faint|p2a: Eevee']);
    assert.equal(p.reports[0].stats[0].kos,0);assert.match(p.reports[1].warnings[0],/No opposing KO/);
  }
});
test('duplicate log including JSON and chat changes, wrong schedule and tampered lock are rejected',()=>{
  const r=result(sweep()),s={...ctx,players:[{id:'a'},{id:'b'}],battleRecords:[r]};
  const copy=result(JSON.stringify({log:sweep().replace('PRIVATE CHAT','noise')}),'c');
  assert.equal(replay.duplicate([r],copy.replay,'c'),true);
  assert.equal(replay.duplicate([r],r.replay,r.id),false);
  assert.match(server.conflict(s,{...s,battleRecords:[r,copy]}),/already assigned/);
  const source=[{id:'b',log:sweep()}];
  assert.match(server.conflict({battleSchedules:{'Kanto:G1':{generatedBattles:[{id:'b',player1Id:'c',player2Id:'b'}]}}},s,source),/scheduled/);
  assert.ok(server.conflict({battleTeams:{'Kanto:G1':{a:{lockedSlots:[{pokemonRecordId:'a0',selectedBattleSpecies:'Ditto'}]}}}},s,source));
});
test('all twenty objectives reject near misses',()=>{
  const checked=new Set();
  function misses(names,...reports) {
    const games=reports.map(p=>({replay:p,alive:6,lost:0,opposingAlive:0}));
    const e={games,wins:games};
    Object.assign(e,replay.inspect(e));
    for(const name of names){assert.ok(!replay.rules[name](e),name);checked.add(name);}
  }
  const slow=play(Array.from({length:11},(_,i)=>move(i+1,'Thunderbolt')).flat()).reports[0];
  misses(['Ferocity','No Mercy','Blitzkrieg','Four Leads','Mixed Attacker','Full Arsenal','Bluntmons','Full Rotation'],slow,slow,slow,slow);
  const close=play([...move(1,'Stealth Rock'),'|-sidestart|p2: Rival|move: Stealth Rock',
    ...['Abra','Snorlax','Abra'].flatMap(n=>[send(2,n),'|-damage|p2a: Target|75/100|[from] Stealth Rock']),
    ...move(2,'Toxic'),'|-status|p2a: Abra|tox',...move(3,'Surf'),'|-supereffective|p2a: Abra',...ko(2)]).reports[0];
  misses(['Field Control','Set Them Up','Power Up','All Gas','Status Student','Status Master','Neutral Ground','Reverse Sweep','Spectrum Sweep'],close,close);
  const switched=play([...move(1,'Tackle',2),...ko(1),send(1,'Gengar'),send(1,'Bulbasaur'),...move(2,'Surf'),...ko(2)]).reports[0];
  misses(['First Blood','Lead With It','Payback'],switched);
  assert.equal(checked.size,20);
});

test('Showdown move-tagged Spore, delayed Yawn and self-inflicted sleep stay distinct',()=>{
  const spore=play([...move(1,'Spore'),'|-status|p2a: Eevee|slp|[from] move: Spore']).reports;
  assert.deepEqual(spore[0].conditions,['slp']);
  const rest=play([...move(1,'Rest',2),'|-status|p2a: Eevee|slp|[from] move: Rest']).reports;
  assert.deepEqual(rest[0].conditions,[]);
  const yawn=play([...move(1,'Yawn'),'|-start|p2a: Eevee|move: Yawn',send(1,'Gengar'),
    ...move(2,'Protect',2),'|upkeep','|-end|p2a: Eevee|move: Yawn','|-status|p2a: Eevee|slp|[from] move: Yawn']).reports;
  assert.deepEqual(yawn[0].conditions,['slp']);
});

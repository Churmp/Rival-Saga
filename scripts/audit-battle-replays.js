'use strict';
// Offline, read-only comparison against public singles logs with team preview.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const replay=require('../battle-replay');
const folder=process.argv[2], counts={},coverage={},failures=[];
const samples=[];
const count=k=>counts[k]=(counts[k]||0)+1;
// Independent raw-protocol check. Walk backwards from lethal hits to the move
// and the attacker's switch. Trace delayed hits to their original cast.
function checkDirect(lines,parsed,record) {
  const id=s=>s.split(',')[0].toLowerCase().replace(/[^a-z0-9]/g,'');
  const direct=new Map();
  for(let j=0;j<lines.length;j++) {
    const hit=/^\|-damage\|p([12])a: [^|]+\|0 fnt$/.exec(lines[j]);
    if(!hit)continue;
    const n=3-Number(hit[1]);
    let history=lines.slice(0,j).reverse();
    let action=history.find(l=>/^\|(move|turn|upkeep)\||^\|-end\|.*(Future Sight|Doom Desire)/.test(l));
    if(action?.startsWith('|-end|')){
      const cast=history.findIndex(l=>l.startsWith('|move|p'+n+'a:') && l.includes('|'+action.split('move: ')[1]+'|'));
      if(cast>=0){
        history=history.slice(cast);
        action=history[0];
      }
    }
    if(!action?.startsWith('|move|p'+n+'a:')){count('direct skipped');continue;}
    const entry=history.find(l=>new RegExp('^\\|(switch|drag|replace)\\|p'+n+'a:').test(l));
    if(!entry){count('direct skipped');continue;}
    const revealed=lines.slice(j).find(l=>new RegExp('^\\|(switch|drag|replace|faint)\\|p'+n+'a:').test(l));
    const name=id((revealed?.startsWith('|replace|')?revealed:entry).split('|')[3]);
    const team=record['player'+n+'Pokemon'];
    const member=team.filter(p=>name===id(p.pokemonName) || name==='terapagosterastal' && id(p.pokemonName)==='terapagos' || name.startsWith(id(p.pokemonName)+'mega') ||
      p.pokemonName.includes('*') && name.startsWith(id(p.pokemonName)));
    if(member.length!==1){count('direct skipped');continue;}
    const key=member[0].pokemonId;
    direct.set(key,(direct.get(key)||0)+1);
    count('direct checked');
  }
  for(const p of parsed.reports.flatMap(r=>r.stats))assert.equal(p.direct,direct.get(p.id)||0,'Direct KO discrepancy for '+p.id);
}
for (const file of fs.readdirSync(folder).filter(f=>f.endsWith('.log'))) {
  const log=fs.readFileSync(path.join(folder,file),'utf8');
  const lines=log.split(/\r?\n/);
  const team=n=>lines.filter(l=>l.startsWith('|poke|p'+n+'|')).map((l,i)=>({pokemonId:n+'-'+i,pokemonName:l.split('|')[3].split(',')[0]}));
  const record={id:file,series:'test',gym:1,player1Id:'p1',player2Id:'p2',player1Pokemon:team(1),player2Pokemon:team(2)};
  count('total');
  if(!lines.includes('|gametype|singles')){count('other format');continue;}
  if(!lines.some(l=>l.startsWith('|win|'))){count('no winner');continue;}
  if(!record.player1Pokemon.length||!record.player2Pokemon.length){count('no preview');continue;}
  let parsed;
  try {parsed=replay.parse(log,{},record,'normal');}
  catch(e){count(e.message);failures.push([file,e.message]); if(process.env.VERBOSE)console.log(file,e.message);continue;}
  count('parsed');
  try {
    checkDirect(lines,parsed,record);
    // A real save goes through JSON and a second parse on the server.
    record.winnerId=parsed.winnerId;
    record.replay=JSON.parse(JSON.stringify(parsed));
    parsed.reports.forEach((p,i)=>p.stats.forEach(({kos,deaths,alive},j)=>
      Object.assign(record['player'+(i+1)+'Pokemon'][j],{kos,deaths,alive})));
    const snapshot={series:'test',gym:1,players:[{id:'p1'},{id:'p2'}],battleRecords:[record]};
    assert.equal(require('../battle-replay-server').conflict({},snapshot,[{id:file,order:'normal',log}]),'');
    // Check total opposing credit separately from the individual direct KO test.
    // These are the documented exclusions in this public sample.
    const selfLoss=[0,0];
    const selfStatus=new Set();
    for(const [j,line] of lines.entries()){
      const [,type,target,amount,source]=line.split('|');
      const index=Number(target?.[1])-1;
      if(type==='-status' && /item: (Toxic|Flame) Orb/.test(source))selfStatus.add(target);
      if(type==='-curestatus')selfStatus.delete(target);
      if(type==='-damage' && amount==='0 fnt' && (/^\[from\] (recoil|item: Life Orb|confusion)$/i.test(source) ||
        /^\[from\] (psn|brn)$/.test(source) && selfStatus.has(target)))selfLoss[index]++;
      if(type==='faint' && /^\|move\|[^|]+\|(Lunar Dance|Healing Wish)\|/.test(lines[j-1]))selfLoss[index]++;
    }
    const winner=lines.find(l=>l.startsWith('|win|')).slice(5);
    assert.equal(parsed.winnerId,lines.find(l=>l.startsWith('|player|')&&l.split('|')[3]===winner).split('|')[2]);
    for(const [i,p] of parsed.reports.entries()){
      const deaths=lines.filter(l=>l.startsWith('|faint|p'+(i+1))).length;
      const revives=lines.filter(l=>l.startsWith('|-heal|p'+(i+1))&&l.includes('Revival Blessing')).length;
      assert.equal(p.turns,lines.filter(l=>l.startsWith('|turn|')).length);
      assert.equal(p.stats.reduce((n,m)=>n+m.deaths,0),deaths);
      assert.equal(p.stats.filter(m=>!m.alive).length,deaths-revives);
      const enemy=parsed.reports[1-i];
      const credited=enemy.stats.reduce((n,m)=>n+m.kos,0);
      assert.equal(credited,deaths-selfLoss[i],'Opposing KO total for side '+i);
      counts.faints=(counts.faints||0)+deaths;
      counts.uncredited=(counts.uncredited||0)+deaths-credited;
      if(credited<deaths)count('sides with uncredited deaths');
      if(p.warnings?.length) count('sides with warnings');
      const games=[{replay:p,alive:p.stats.filter(m=>m.alive).length,lost:deaths-revives,opposingAlive:enemy.stats.filter(m=>m.alive).length}];
      const e={games,wins:parsed.winnerId==='p'+(i+1)?games:[]};
      samples.push({...games[0],file,won:!!e.wins.length});
      Object.assign(e,replay.inspect(e));
      const won=e.wins.length===1;
      const lastTurn=Number(lines.filter(l=>l.startsWith('|turn|')).at(-1).slice(6));
      assert.equal(replay.rules.Ferocity(e),won && lastTurn<=10);
      const foeDeaths=lines.filter(l=>l.startsWith('|faint|p'+(2-i))).length;
      const foeRevives=lines.filter(l=>l.startsWith('|-heal|p'+(2-i))&&l.includes('Revival Blessing')).length;
      assert.equal(replay.rules['No Mercy'](e),won && lastTurn<=10 && record['player'+(i+1)+'Pokemon'].length===6 &&
        deaths===revives && foeDeaths-foeRevives===record['player'+(2-i)+'Pokemon'].length);
      for(const [name,test] of Object.entries(replay.rules)) if(test(e))coverage[name]=(coverage[name]||0)+1;
    }
    if(process.env.DETAIL)console.log(file,parsed.reports.map(r=>r.warnings));
  }catch(e){failures.push([file,e.message]);}
}
// Combine distinct battle reports as synthetic Gym histories. These public
// matches did not involve the same Trainer. Count aggregate coverage separately.
const combined=[];
for(const name of ['Four Leads','Blitzkrieg','Status Master','All Gas']){
  const games=[];
  const winsOnly=name!=='Status Master';
  for(const sample of samples){
    if(winsOnly && !sample.won || games.some(g=>g.file===sample.file))continue;
    const p=sample.replay;
    if(name==='Four Leads' && games.some(g=>g.replay.lead===p.lead))continue;
    if(name==='Blitzkrieg' && p.turns>10)continue;
    if(name==='All Gas' && (p.statusMove||p.unknownMove))continue;
    if(name==='Status Master' && !p.conditions.some(c=>['slp','brn','psn','par'].includes(c) && !games.some(g=>g.replay.conditions.includes(c))))continue;
    games.push(sample);
    const e={games,wins:games.filter(g=>g.won)};
    if(replay.rules[name]({...e,...replay.inspect(e)})){combined.push(name);break;}
    if(games.length===4)break;
  }
}
console.log({counts,coverage,combined,failures});
if(failures.length||!counts.parsed)process.exitCode=1;

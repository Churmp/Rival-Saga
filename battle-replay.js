'use strict';
(function(root,factory) {
  if (typeof module==='object' && module.exports) module.exports=factory(require('./pokemon-identity'),()=>require('./pokemon-build-data'));
  else root.SagaBattleReplay=factory(root.SagaPokemonIdentity,()=>root.rivalSagaBuildData);
})(globalThis,function(identity,data) {
  const rules={
    'Payback': e=>e.plays.some(p=>p.payback),
    'Full Arsenal': e=>e.plays.some(p=>p.arsenal),
    'Set Them Up': e=>e.plays.some(p=>p.setup),
    'Power Up': e=>e.plays.some(p=>p.power),
    'First Blood': e=>e.plays.some(p=>p.first),
    'Mixed Attacker': e=>e.victories.some(p=>p.mixed),
    'Status Student': e=>e.conditions.size>=2,
    'Lead With It': e=>e.victories.some(p=>p.leadKO),
    'Full Rotation': e=>e.victories.some(p=>p.rotated),
    'Field Control': e=>e.victories.some(p=>p.hazardHits>=3),
    'Ferocity': e=>e.fast.length>=1,
    'Four Leads': e=>e.games.length===4 && e.wins.length>=2 && new Set(e.plays.map(p=>p.lead)).size===4,
    'Neutral Ground': e=>e.victories.some(p=>!p.superEffective),
    'Reverse Sweep': e=>e.victories.some(p=>p.reverse),
    'Status Master': e=>['slp','par','psn','brn'].every(c=>e.conditions.has(c)),
    'Bluntmons': e=>e.victories.some(p=>!p.stab && !p.unknownType),
    'Blitzkrieg': e=>e.fast.length>=2,
    'No Mercy': e=>e.wins.some(g=>g.replay?.turns<=10 && g.alive===6 && g.lost===0 && g.opposingAlive===0),
    'All Gas': e=>e.victories.filter(p=>!p.statusMove && !p.unknownMove).length>=2,
    'Spectrum Sweep': e=>e.victories.some(p=>p.koTypes===6 && p.directKOs===6)
  };
  function inspect(e) {
    const plays=e.games.map(g=>g.replay).filter(Boolean);
    const victories=e.wins.map(g=>g.replay).filter(Boolean);
    return {plays,victories,fast:victories.filter(p=>p.turns<=10),conditions:new Set(plays.flatMap(p=>p.conditions))};
  }
  const canonical=s=>String(s||'').toLowerCase().replace(/[^a-z0-9]/g,'');
  const species=s=>identity.normalizePokemonApiName(String(s||'').split(',')[0].trim());
  const defaults={urshifu:'single-strike',landorus:'incarnate',thundurus:'incarnate',tornadus:'incarnate',
    enamorus:'incarnate',mimikyu:'disguised',aegislash:'shield',morpeko:'full-belly',lycanroc:'midday',
    eiscue:'ice',toxtricity:'amped',basculegion:'male',dudunsparce:'two-segment',shaymin:'land'};
  function slotKey(name) {
    if(Object.hasOwn(defaults,name))return name+'-'+defaults[name];
    if(/^ogerpon-(hearthflame|wellspring|cornerstone)$/.test(name))return name+'-mask';
    if(/^tauros-paldea-(aqua|combat|blaze)$/.test(name))return name+'-breed';
    return name==='basculegion-f'?'basculegion-female':name;
  }
  function typesFor(catalog,name) {
    const key=slotKey(name);
    return catalog.pokemon[key]?.types || catalog.pokemon[slotKey(base(name))]?.types || [];
  }
  const side=s=>/^p1(?:a?:|$)/.test(s)?0:/^p2(?:a?:|$)/.test(s)?1:-1;
  const hazardNames=['Stealth Rock','Spikes','G-Max Steelsurge'];
  const variableType=new Set(['hiddenpower','weatherball','judgment','technoblast','multiattack','naturalgift','revelationdance','terrainpulse','ivycudgel','aurawheel','ragingbull','terastarstorm']);
  const accepted=/^\|(?:player|gametype|teamsize|poke|start|turn|switch|drag|replace|detailschange|formechange|move|faint|win|tie|upkeep|cant|-(?:swapsideconditions|weather|heal|message|formechange|damage|status|curestatus|cureteam|boost|unboost|clearboost|clearallboost|supereffective|sidestart|sideend|terastallize|start|end|transform|activate))(?:\||$)/;
  function clean(input) {
    if (typeof input!=='string'||input.length>2000000) throw Error('Use a Showdown log under 2 MB.');
    let log=input.trim();
    if (log.startsWith('{')) {
      try { log=JSON.parse(log).log; } catch { throw Error('Invalid replay JSON. Paste the Showdown battle log.'); }
    }
    if (typeof log!=='string') throw Error('This replay has no battle log.');
    return log.split(/\r?\n/).filter(line=>accepted.test(line) && (!line.startsWith('|-message|') || / (forfeited|lost due to inactivity)\.$/.test(line))).join('\n');
  }
  function roster(state,record,n) {
    const prefix='player'+n, id=record[prefix+'Id'];
    const slots=state.battleTeams?.[record.series+':G'+Number(record.gym)]?.[id]?.lockedSlots||[];
    const rows=record[prefix+'Pokemon'];
    if (!Array.isArray(rows)||!rows.length||rows.length>24) throw Error('Select both battle lineups first.');
    return rows.map(row=>{
      const slot=slots.find(r=>r.pokemonRecordId===row.pokemonId);
      if (slots.length && !slot) throw Error('The selected lineup no longer matches the locked team.');
      const name=species(slot?.selectedBattleSpecies||slot?.committedSpeciesAtLock||slot?.pokemonName||row.pokemonName);
      if (!row.pokemonId || !name) throw Error('Missing battle species.');
      return {id:row.pokemonId,name,masked:/-\*/.test(row.pokemonName) && !slot};
    });
  }
  // Match battle-only forms to their original slot. Regional variants stay distinct.
  const base=name=>name.replace(/-(mega(-[xy])?|gmax|primal)$/,'')
    .replace(/^(terapagos)-(terastal|stellar)$|^(mimikyu)-busted$|^(greninja)-ash$|^(palafin)-hero$|^(aegislash)-(blade|shield)$/,s=>s.split('-')[0]);
  function resolve(team,name,masked=false) {
    const exact=team.filter(p=>slotKey(p.name)===slotKey(name));
    const found=exact.length?exact:team.filter(p=>{
      if(masked && p.name.startsWith(name+'-') || p.masked && name.startsWith(p.name+'-'))return true;
      return slotKey(base(p.name))===slotKey(base(name)) && (p.name===base(p.name)||name===base(name));
    });
    return found.length===1?found[0]:null;
  }
  // Compact duplicate key for accidental resubmissions, not authentication.
  function keyFor(lines) {
    let x=2166136261,y=5381;
    for (const row of lines) {
      if (row[0]==='player'||row[0]==='-message') continue;
      for (const c of row.join('|')+'\n') {
        x=Math.imul(x^c.charCodeAt(0),16777619);
        y=Math.imul(y,33)^c.charCodeAt(0);
      }
      if(row[0]==='win')break;
    }
    return (x>>>0).toString(16).padStart(8,'0')+(y>>>0).toString(16).padStart(8,'0');
  }
  function duplicate(records,report,id) {
    return report?.key && records?.some(r=>r.id!==id && !r.undone && r.status!=='undone' && r.replay?.key===report.key);
  }
  function reveal(lines) {
    const entered=[];
    for(const row of lines) {
      const i=side(row[1]);
      if(row[0]==='switch'||row[0]==='drag') entered[i]=row;
      if(row[0]==='replace') {
        if(!entered[i]||!row[2])throw Error('Cannot identify the disguised Pokémon.');
        // The reveal corrects the entire stay, including earlier moves and KOs.
        entered[i][1]=row[1];
        entered[i][2]=row[2];
        entered[i]=null;
      }
      if(row[0]==='faint')entered[i]=null;
    }
  }
  let moves;
  function parse(input,state,record,order='auto') {
    const log=clean(input), lines=log.split('\n').map(line=>line.split('|').slice(1));
    const names=['',''], seen=[new Set(),new Set()], sizes=[0,0], preview=[[],[]];
    if (lines.length>35000 || lines.some(l=>l.length>50)) throw Error('This replay is too large.');
    const key=keyFor(lines);
    reveal(lines);
    for (const [type,a,b] of lines) {
      const i=side(a);
      if (type==='gametype' && a!=='singles' || /^p[12][bc]:/.test(a))
        throw Error('Only singles replays with unambiguous Pokémon identities are supported.');
      if (type==='player' && i>=0 && b) names[i]=b;
      if (type==='poke' && i>=0) preview[i].push(b);
      if (type==='teamsize' && i>=0) sizes[i]=Number(b);
      if (['switch','drag'].includes(type) && i>=0) seen[i].add(species(b));
    }
    const teams=[roster(state,record,1),roster(state,record,2)];
    if (!names[0] || !names[1] || names[0]===names[1] || seen.some(s=>!s.size)) throw Error('Paste a complete Showdown protocol log with both players and their leads.');
    const valid=flip=>seen.every((set,i)=>{
      const team=teams[i^flip];
      if(sizes[i] && sizes[i]!==team.length)return false;
      const previewIds=new Set(preview[i].map(b=>resolve(team,species(b),b.includes('-*'))?.id).filter(Boolean));
      if(preview[i].length && previewIds.size!==team.length)return false;
      return [...set].every(name=>resolve(team,name));
    });
    if(teams.some(team=>new Set(team.map(p=>p.id)).size!==team.length))throw Error('Duplicate lineup entry.');
    if(!['auto','normal','reverse'].includes(order))throw Error('Unknown player order.');
    const options=[0,1].filter(valid);
    if (!options.length) throw Error('Replay species or team sizes do not match the selected lineups. Check the matchup and forms.');
    if (order==='auto' && options.length>1) throw Error('Either team could match. Choose which Trainer was first in the replay.');
    const flip=order==='auto'?options[0]:order==='reverse'?1:0;
    if (!options.includes(flip)) throw Error('The chosen replay order does not match these teams.');
    const catalog=data();
    if (!catalog?.moves || !catalog.pokemon) throw Error('Pokémon data is unavailable. Retry after loading the team builder.');
    moves ||= new Map(Object.values(catalog.moves).map(m=>[canonical(m.name),m]));
    const sides=[0,1].map(i=>({
      team:teams[i^flip].map(p=>({...p,alive:true,kos:0,direct:0,deaths:0,moves:new Set(),categories:new Set()})),
      active:null,entered:new Set(),conditions:new Set(),hazards:new Map(),hits:new Set(),types:new Set(),
      report:{knockouts:[],events:[],warnings:[],lead:'',statusMove:false,stab:false,superEffective:false,unknownMove:false,unknownType:false,directKOs:0}
    }));
    let weather=null,forfeiter=-1;
    const event=(r,text)=>{if(r.events.length<48)r.events.push([turn,text]);};
    const warn=(r,text)=>{if(!r.warnings.includes(text)&&r.warnings.length<12)r.warnings.push(text);};
    let acted=0,usedMove=false,turn=0,started=false,winner=-1,attack=null,first=true,streak=0,scorer=null;
    for (const [type,a,b,c,...tags] of lines) {
      if (winner>=0) {
        if (['turn','move','win','start','faint'].includes(type)) throw Error('Use one complete battle at a time.');
        continue;
      }
      if (type==='start') { if(started) throw Error('Multiple battles found.'); started=true; continue; }
      if (!started) continue;
      if (type==='turn') {
        if (acted!==turn || Number(a)!==turn+1) throw Error('The replay is missing turns.');
        turn++;attack=null;sides.forEach(s=>{s.justEntered=false;s.debris=null;});continue;
      }
      if(type==='-message'){
        const loser=names.findIndex(name=>a===name+' forfeited.' || a===name+' lost due to inactivity.');
        if(loser>=0)forfeiter=loser;
      }
      if(type==='-swapsideconditions'){
        const [left,right]=sides;
        [left.hazards,right.hazards]=[right.hazards,left.hazards];
        for(const s of sides)warn(s.report,'Court Change moved hazards. Uncertain hazard credit excluded.');
      }
      if(type==='-weather' && b!=='[upkeep]') {
        const setter=side([b,c,...tags].find(t=>t?.startsWith('[of] '))?.slice(5));
        weather=a==='none'?null:{name:a,source:setter>=0?sides[setter].active:attack?.mon};
      }
      if (type==='win') {winner=names.indexOf(a);if(winner<0)throw Error('Unknown winner.');continue;}
      if (type==='tie') throw Error('A tied replay cannot determine a winner.');
      if (['upkeep','cant'].includes(type)) attack=null;
      const i=side(a);
      if (i<0) continue;
      if (turn && ['switch','cant'].includes(type)) acted=turn;
      const own=sides[i],other=sides[1-i],r=own.report;
      if(type==='-heal' && c==='[from] move: Revival Blessing'){
        const target=own.team.filter(p=>!p.alive && p.nickname===a.split(': ').slice(1).join(': '));
        if(target.length!==1)throw Error('Revival Blessing target is ambiguous.');
        target[0].alive=true;
        target[0].damage=null;
        target[0].statusSource=null;
        event(r,target[0].name+' revived');
        continue;
      }
      if(type==='-activate' && b==='move: Destiny Bond' && own.lastFaint && other.active && attack?.mon===other.active) {
        other.active.damage={source:own.lastFaint,reason:'Destiny Bond'};
      }
      if (type==='switch'||type==='drag') {
        if(own.active?.damage)throw Error('Missing faint event before switch.');
        const mon=resolve(own.team,species(b));
        if (!mon?.alive) throw Error('A Pokémon returned after fainting or could not be matched.');
        own.active=mon;
        own.justEntered=true;
        mon.nickname=a.split(': ').slice(1).join(': ');
        if(mon.transformed)mon.moves.clear();
        mon.transformed=false;
        mon.residual=new Map();
        if(!r.lead)event(r,'Lead · '+mon.name);
        own.entered.add(mon.id);
        mon.lead=!r.lead;
        r.lead ||= mon.id;
        mon.payback=!!own.replace;
        own.replace=false;
        mon.boosted=false;
        mon.types=[...typesFor(catalog,species(b)),...(mon.tera?[mon.tera]:[])];
        mon.damage=null;
        if(own.entered.size===6 && r.rotationTurn==null){r.rotationTurn=turn;event(r,'All six entered');}
        attack=null;
        continue;
      }
      if (type==='-activate' && b==='ability: Toxic Debris')other.debris=own.active;
      if (type==='-sidestart') {
        const hazard=b.replace(/^move: /,'');
        const setter=hazard==='Toxic Spikes' && own.debris || (attack && attack.i!==i && attack.mon);
        if (setter) own.hazards.set(hazard,setter);
        own.debris=null;
      }
      if (type==='-sideend') own.hazards.delete(b.replace(/^move: /,''));
      const mon=own.active;
      if (!mon) {
        if(['move','faint','-damage'].includes(type))throw Error('Missing switch before a battle event.');
        continue;
      }
      if(type==='-transform') {
        if(!other.active || side(b)!==1-i)throw Error('Unknown Transform target.');
        mon.types=[...other.active.types];
        mon.transformed=true;
        mon.moves.clear();
        event(r,mon.name+' copied '+other.active.name);
      }
      if(type==='-start' && b==='move: Yawn' && attack && attack.i!==i)mon.residual.set('Yawn',attack.mon);
      if(type==='-start' && b==='perish3' && attack?.mid==='perishsong' && attack.i!==i && !mon.residual.has('Perish Song'))
        mon.residual.set('Perish Song',attack.mon);
      if(type==='-start' && b==='perish0' && mon.residual.has('Perish Song'))
        mon.damage={source:mon.residual.get('Perish Song'),reason:'Perish Song'};
      if(type==='-start' && /^(move: )?(Leech Seed|Salt Cure)$/.test(b) && attack && attack.i!==i)
        mon.residual.set(b.replace(/^move: /,''),attack.mon);
      if(type==='-end' && b!=='move: Yawn')mon.residual.delete(String(b).replace(/^move: /,''));
      if(type==='-start' && /^(move: )?(Future Sight|Doom Desire)$/.test(b) && attack) sides[1-attack.i].future=attack;
      if(type==='-end' && /^(move: )?(Future Sight|Doom Desire)$/.test(b)) {
        attack=own.future;
        own.future=null;
      }
      if (type==='detailschange'||type==='-formechange') mon.types=[...typesFor(catalog,species(b)),...(mon.tera?[mon.tera]:[])];
      if (type==='-terastallize') {mon.tera=b;mon.types=[...new Set([...mon.types,b])];}
      if(type==='-start' && b==='typechange') mon.types=String(c).split('/');
      if (type==='-start' && b==='typeadd') mon.types.push(c);
      if (type==='move') {
        if (!turn || !other.active && !tags.includes('[notarget]') && !tags.includes('[still]') && side(c)!==i) throw Error('Battle actions must follow a turn marker.');
        const mid=canonical(b),move=moves.get(mid)||(/^Z-/.test(b)?moves.get(mid.slice(1)):null),category=move?.category;
        const cudgel=mon.name.includes('wellspring')?'Water':mon.name.includes('hearthflame')?'Fire':mon.name.includes('cornerstone')?'Rock':'Grass';
        const moveType=mid==='terablast' && mon.tera?mon.tera:
          mid==='ivycudgel' && mon.name.startsWith('ogerpon')?cudgel:variableType.has(mid)?null:move?.type;
        attack={i,mon,moveType,category,mid};
        own.justEntered=false;
        other.justEntered=false;
        acted=turn;
        if (category) usedMove=true;
        if (category && mid!=='struggle' && !tags.some(t=>t.startsWith('[from]'))) mon.moves.add(mid);
        if (mon.moves.size>=4 && !r.arsenal) {r.arsenal=true;event(r,mon.name+' used four moves');}
        if (!category) {r.unknownMove=true;warn(r,'Unknown move category. All Gas cannot be confirmed.');}
        if (category==='Status') r.statusMove=true;
        else {
          if (!moveType || !mon.types.length) {r.unknownType=true;warn(r,'Uncertain move type. STAB or KO type may be unknown.');}
          if (mon.types.includes(moveType)) r.stab=true;
          if (category) mon.categories.add(category);
          if (mon.categories.size===2 && !r.mixed) {r.mixed=true;event(r,mon.name+' used physical and special attacks');}
        }
        continue;
      }
      const from=[b,c,...tags].find(t=>t?.startsWith('[from] '))?.slice(7);
      if (type==='-boost' && Number(c)>0 && !from && attack?.i===i && !mon.boosted) {
        mon.boosted=true;event(r,mon.name+' raised a stat');
      }
      if (type==='-supereffective' && attack && attack.i!==i) attack.superEffective=true;
      if (type==='-curestatus'){
        const target=a.startsWith('p'+(i+1)+':')?own.team.find(p=>p.nickname===a.slice(4)):mon;
        if(target)target.statusSource=null;
      }
      if (type==='-cureteam') own.team.forEach(p=>p.statusSource=null);
      if (type==='-status') {
        const spikes=from==='Toxic Spikes'||(!from && !attack && ['tox','psn'].includes(b) && own.justEntered);
        const direct=attack && attack.i!==i && (!from || from.startsWith('move: ') && canonical(from.slice(6))===attack.mid);
        const source=spikes?other.team.find(p=>p===own.hazards.get('Toxic Spikes')):
          from==='move: Yawn'?mon.residual.get('Yawn'):direct?attack.mon:
          [c,...tags].some(t=>t?.startsWith('[of] p'+(2-i)))?other.active:null;
        mon.statusSource=source;
        mon.residual.delete('Yawn');
        if (source && ['psn','tox','slp','frz','brn','par'].includes(b)) {
          other.conditions.add(b==='tox'?'psn':b);
          event(other.report,source.name+' inflicted '+b.toUpperCase()+' on '+mon.name);
        }
      }
      if (type==='-damage') {
        if (!attack && !from) throw Error('Missing move for damage event.');
        const direct=!from && attack && attack.i!==i && attack.category!=='Status';
        const hazard=hazardNames.includes(from) && other.team.find(p=>p===own.hazards.get(from));
        if (hazard && !other.hits.has(mon.id)) {other.hits.add(mon.id);event(other.report,from+' hit '+mon.name);}
        if (direct && attack.superEffective) other.report.superEffective=true;
        if (/^0(?:\s|$)/.test(b)) {
          const owner=[c,...tags].find(t=>t?.startsWith('[of] '))?.slice(5);
          const contact=side(owner)===1-i && /^(item: Rocky Helmet|ability: (Iron Barbs|Rough Skin|Aftermath|Innards Out))$/.test(from);
          const source=direct?attack.mon:hazard || (contact?other.active:
            ['brn','psn','tox'].includes(from)?mon.statusSource:mon.residual.has(from)?mon.residual.get(from):
            weather && from===weather.name?weather.source:null);
          mon.damage={source:other.team.includes(source)?source:null,direct,moveType:direct?attack.moveType:null,
            reason:direct?(attack.moveType||'direct damage'):String(from||'unresolved damage').slice(0,48)};
        }
      }
      if (type!=='faint') continue;
      mon.alive=false;
      mon.deaths++;
      own.lastFaint=mon;
      own.replace=true;
      own.active=null;
      const killer=mon.damage?.source;
      if (killer) {
        const out=other.report;
        killer.kos++;
        out.knockouts.push({by:killer.id,target:mon.id,turn});
        if(mon.damage.direct)killer.direct++;
        event(out,killer.name+' KO · '+mon.name+' ('+mon.damage.reason+')');
        if (first) {out.first=true;event(out,'First Blood');}
        if (other.active===killer) {
          if (killer.lead && !out.leadKO) {out.leadKO=true;event(out,'Lead scored before switching');}
          if (killer.payback && !out.payback) {out.payback=true;event(out,'Replacement scored before switching');}
          if (killer.boosted && !out.power) {out.power=true;event(out,'KO after raising a stat');}
        }
        if (mon.statusSource && mon.statusSource!==killer && !out.setup) {out.setup=true;event(out,'Status assist · '+mon.statusSource.name);}
        if (mon.damage.moveType) {other.types.add(mon.damage.moveType);out.directKOs++;}
        if (other.team.some(p=>!p.alive) && other.team.filter(p=>p.alive).length<=2) {
          streak=scorer===killer?streak+1:1;
          if (streak===3) {out.reverse=true;event(out,'Three consecutive KOs with two or fewer left');}
        } else streak=0;
      } else {
        streak=0;
        warn(r,'Turn '+turn+' · '+mon.name+' fainted ('+(mon.damage?.reason||(['healingwish','lunardance','explosion','selfdestruct','memento','finalgambit'].includes(attack?.mid) && attack.mon===mon?'self-sacrifice':'no source'))+'). No opposing KO assigned.');
      }
      scorer=killer;
      first=false;
    }
    const forfeit=forfeiter>=0;
    if(forfeit && winner===forfeiter)throw Error('Winner conflicts with the forfeit.');
    if (!turn || !usedMove || (acted!==turn && !forfeit) || winner<0 || !sides.every(s=>s.report.lead)) throw Error('Replay must include the start, every turn, and the winner.');
    if(sides.some(s=>s.team.some(p=>p.alive && p.damage)))throw Error('Missing faint event after lethal damage.');
    const reports=sides.map(s=>({...s.report,turns:turn,conditions:[...s.conditions],hazardHits:s.hits.size,
      rotated:s.team.length===6 && s.entered.size===6,koTypes:s.types.size,
      stats:s.team.map(({id,alive,kos,deaths,direct})=>({id,alive,kos,deaths,direct}))}));
    if (flip) reports.reverse();
    return {key,forfeit,winnerId:record['player'+((winner^flip)+1)+'Id'],player1Id:record.player1Id,player2Id:record.player2Id,
      series:record.series,gym:Number(record.gym),battleId:record.scheduledBattleId||'',reports};
  }
  function matches(record,replay) {
    return !!replay && replay.winnerId===record.winnerId && replay.series===record.series && replay.gym===Number(record.gym) &&
      replay.battleId===(record.scheduledBattleId||'') && [1,2].every(n=>{
        const rows=record['player'+n+'Pokemon'],stats=replay.reports?.[n-1]?.stats;
        return replay['player'+n+'Id']===record['player'+n+'Id'] && Array.isArray(stats) && Array.isArray(rows) && rows.length===stats.length && new Set(rows.map(p=>p?.pokemonId)).size===rows.length &&
          rows.every(p=>{
            const expected=stats.find(r=>r.id===p?.pokemonId);
            if(!expected || expected.kos!==p.kos || expected.alive!==p.alive)return false;
            // Pre-revival records may only contain the final alive flag.
            return (p.deaths??Number(!p.alive))===(expected.deaths??Number(!expected.alive));
          });
      });
  }
  return {rules,inspect,parse,clean,matches,duplicate};
});

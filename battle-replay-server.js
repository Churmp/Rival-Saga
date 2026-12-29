'use strict';
const replay=require('./battle-replay');
const {isDeepStrictEqual:equal}=require('node:util');

function archived(state) {
  const rows=[];
  for (const entry of Array.isArray(state?.log)?state.log:[]) {
    if (entry?.type!=='battle-clear' || entry.undoData?.actionType!=='restoreBattleRecords') continue;
    if (Array.isArray(entry.undoData.records)) for (const row of entry.undoData.records) if(row?.replay) rows.push(row);
  }
  return rows;
}

function conflict(previous,next,sources=[]) {
  const records=next.battleRecords||[];
  if (!Array.isArray(records)||!Array.isArray(sources)) return 'Invalid battle results.';
  const old=new Map((previous?.battleRecords||[]).filter(r=>r?.replay).map(r=>[r.id,r]));
  const history=archived(previous);
  const known=r=>equal(old.get(r.id)?.replay,r.replay) || history.some(p=>p.id===r.id && equal(p.replay,r.replay));
  for (const row of archived(next)) if (!known(row)) return 'Invalid archived replay.';
  const seen=new Set(),keys=new Set();
  for (const r of records) {
    if (!r?.replay) continue;
    if (!r.id || seen.has(r.id)) return 'Duplicate replay record.';
    seen.add(r.id);
    if(r.replay.key && !r.undone && r.status!=='undone') {
      if(keys.has(r.replay.key))return 'This replay is already assigned to another battle.';
      keys.add(r.replay.key);
    }
    if (known(r) && replay.matches(r,r.replay)) continue;
    const source=sources.find(entry=>entry?.id===r.id);
    if (!source || next.series!==r.series || Number(next.gym)!==Number(r.gym) ||
        !next.players.some(p=>p.id===r.player1Id) || !next.players.some(p=>p.id===r.player2Id) || r.player1Id===r.player2Id)
      return 'Import the replay again for the current matchup.';
    try {
      const phase=r.series+':G'+Number(r.gym);
      const schedule=(previous?.battleSchedules?.[phase]||next.battleSchedules?.[phase])?.generatedBattles;
      if(schedule?.length && !schedule.some(b=>b.id===r.scheduledBattleId && b.player1Id===r.player1Id && b.player2Id===r.player2Id))
        return 'Replay does not match the scheduled battle.';
      const locked=previous?.battleTeams?.[phase];
      if(locked && [r.player1Id,r.player2Id].some(id=>locked[id]?.lockedSlots?.length))
        replay.parse(source.log,previous,r,source.order);
      const parsed=replay.parse(source.log,next,r,source.order);
      if (!equal(parsed,r.replay)||!replay.matches(r,parsed)) return 'The saved battle does not match its replay.';
    } catch(error) { return error.message; }
  }
  return '';
}

// Only public replay logs from the official service, never arbitrary URLs or redirects.
async function download(url,request=fetch) {
  const match=typeof url==='string' && url.length<260 && /^https:\/\/replay\.pokemonshowdown\.com\/([a-z0-9-]+-\d+(?:-[a-z0-9]+)?)(?:\.(?:json|log))?\/?(?:[?#].*)?$/i.exec(url);
  if (!match) throw Error('Use a replay.pokemonshowdown.com link or paste the protocol log.');
  const response=await request('https://replay.pokemonshowdown.com/'+match[1]+'.log',{redirect:'error',signal:AbortSignal.timeout(14000)});
  if(!response.ok)throw Error('Showdown could not provide this replay. Paste its battle log instead.');
  const chunks=[];
  let size=0;
  for await (const chunk of response.body) {
    size+=chunk.length;
    if(size>2000000)throw Error('Use a replay under 2 MB.');
    chunks.push(chunk);
  }
  return replay.clean(Buffer.concat(chunks).toString('utf8'));
}
module.exports={conflict,download};

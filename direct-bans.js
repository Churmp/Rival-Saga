'use strict';

// Both opening Events and Victory Road use the same direct choices. The caller
// authenticates the seat and owns versions, receipts and copy-window history.
const effects=require('./pandaemonium-consequences');
const unbans=require('./pandaemonium-unbans');
const equal=require('node:util').isDeepStrictEqual;

function create(state,id,ranks,panda,rollerId) {
  const participants=ranks.map(({playerId,placement})=>({
    playerId,placement,allowance:panda?1:[0,1,2,2,3,3][placement]+Number(require('./perk-runtime').has(state,playerId,'lobbyist'))
  })).sort((a,b)=>b.placement-a.placement);
  const choices=unbans.create(state,participants.map(p=>p.playerId));
  choices.requiredCount=panda&&choices.pool.length?1:0;
  if (!panda) choices.pool=[];
  const keys=choices.pool.map(row=>row.speciesKey);
  const before=structuredClone(effects.legalityView(state,keys));
  const session={id,direct:true,panda,participants,rollerId,ballots:{},stage:'direct',result:{selected:[]},
    consequences:{phase:choices.requiredCount?'unbans':'bans',choices,keys,before,after:before,unbannedSpecies:[]}};
  return refresh(state,session);
}

function refresh(state,session) {
  const c=session.consequences;
  const excluded=new Set(c.unbannedSpecies.map(p=>p.speciesKey));
  const eligibleSpecies=c.phase==='bans'?require('./pandaemonium-source').pool(state).filter(p=>!excluded.has(p.speciesKey)):[];
  if (c.phase==='bans'&&(!eligibleSpecies.length||!turn(session))) {
    return {...session,eligibleSpecies:[],consequences:{...c,phase:session.rollerId&&excluded.size?'acquisition':'completed'}};
  }
  return {...session,eligibleSpecies};
}

function turn(s) {
  return s.participants.find(p=>!Object.hasOwn(s.ballots,p.playerId));
}

function act(game,s,playerId,keys,unban,now) {
  const c=s.consequences;
  if (!equal(effects.legalityView(game.state,c.keys),c.after)) throw Error('Reverse later Ban changes before continuing.');
  if (unban) {
    const applied=effects.choose(game,s,playerId,keys,now);
    if (applied.session.consequences.phase==='acquisition') {
      applied.session.consequences.phase='bans';
      applied.session=refresh(applied.state,applied.session);
    }
    return applied;
  }
  const seat=turn(s);
  if (c.phase!=='bans'||seat?.playerId!==playerId) throw Error('Wait for your Ban turn.');
  const count=Math.min(seat.allowance,s.eligibleSpecies.length);
  if (!Array.isArray(keys)||keys.length!==count||new Set(keys).size!==count||
      keys.some(k=>!s.eligibleSpecies.some(row=>row.speciesKey===k))) throw Error('Choose '+count+' different eligible species.');
  const selected=keys.map(speciesKey=>({speciesKey}));
  const patch=effects.begin(game,{...s,stage:'resolved',consequences:undefined,result:{selected}},
    now,require('./pandaemonium-source').pool(game.state),'Ban List');
  const combined=[...c.keys,...keys];
  const before={};
  // Earlier turns have already changed the table. Retain the original snapshot
  // for those species, extending it only with this turn's previously unseen keys.
  const initial=effects.legalityView(game.state,keys);
  for (const field of ['rules','statuses']) before[field]=[...c.before[field],...structuredClone(initial[field])];
  const next={...s,ballots:{...s.ballots,[playerId]:selected},result:{selected:[...s.result.selected,...selected]},
    consequences:{...c,keys:combined,before,after:structuredClone(effects.legalityView(patch.state,combined))}};
  return {state:patch.state,session:refresh(patch.state,next)};
}

function restart(game,s) {
  const restored=effects.undo(game,s);
  return {state:restored.state,session:{...restored.session,...create(restored.state,s.id,s.participants,s.panda,s.rollerId)}};
}

module.exports={create,act,turn,restart};

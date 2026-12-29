'use strict';
// Pure simultaneous assignment contract. Callers own responses, saved plans and finalization.
const equal=require('node:util').isDeepStrictEqual;
const canonical=require('./rebrand-acquisition').classes;
const key=value=>String(value||'').toLowerCase().replace(/[^a-z0-9]/g,'');
const supported=roll=>['identity','chaos'].includes(roll?.gateId)&&(roll.sliceId==='class-shuffle'||roll.gateId==='identity'&&roll.sliceId==='identity-crisis');
function shuffle(values,draw){const rows=[...values];for(let i=rows.length-1;i>0;i--){const j=draw(i+1);if(!Number.isInteger(j)||j<0||j>i)throw Error('Invalid Class Shuffle random draw.');[rows[i],rows[j]]=[rows[j],rows[i]];}return rows;}
function view(state){return (state.players||[]).map(p=>({playerId:p.id,className:p.trainerClass||'',instanceId:p.trainerClassInstanceId||''}));}
function occupiedClasses(state,before,ids){
 const occupied=new Set(before.filter(p=>!ids.has(p.playerId)).map(p=>key(p.className)));
 for(const name of require('./victory-road-identity-crisis').reserved(state))occupied.add(key(name));
 for(const original of Object.values(state.identityCrisis?.originals||{}))occupied.add(key(original.trainerClass));
 for(const secondary of Object.values(state.doubleMajor?.byPlayerId||{}))if(require('./copied-class-access').reserved(state,secondary))occupied.add(key(secondary.className));
 return occupied;
}
function allocate(state,roll,participantIds,{draw=require('node:crypto').randomInt}={}){
 const event=roll.eventId==='class-shuffle'&&!roll.gateId&&!roll.playerId;
 if(!event&&(!supported(roll)||!state.players.some(p=>p.id===roll.playerId)))throw Error('Class Shuffle requires an eligible source and recipient.');
 const before=view(state),ids=new Set(participantIds);
 if(!Array.isArray(participantIds)||ids.size!==participantIds.length||new Set(before.map(p=>p.playerId)).size!==before.length||participantIds.some(id=>!before.some(p=>p.playerId===id)))throw Error('Class Shuffle requires distinct existing participants.');
 for(const id of ids){const reason=require('./class-lock').reason(state,state.players.find(p=>p.id===id));if(reason)throw Error(reason);}
 const occupied=occupiedClasses(state,before,ids);
 const pool=canonical.filter(name=>!occupied.has(key(name))),participants=shuffle(before.filter(p=>ids.has(p.playerId)),draw);
 // Search a randomized matching rather than greedily trapping the final participant.
 const assignment=new Map(),used=new Set();
 function match(index){if(index===participants.length)return true;const p=participants[index];for(const name of shuffle(pool.filter(n=>key(n)!==key(p.className)&&!used.has(key(n))),draw)){assignment.set(p.playerId,name);used.add(key(name));if(match(index+1))return true;assignment.delete(p.playerId);used.delete(key(name));}return false;}
 if(pool.length<participants.length||!match(0))throw Error('No legal unique Class Shuffle assignment exists.');
 const plan={...(event?{eventId:roll.eventId}:{gateId:roll.gateId,rollerId:roll.playerId}),rollId:roll.id,before,allocation:before.filter(p=>ids.has(p.playerId)).map(p=>({playerId:p.playerId,className:assignment.get(p.playerId)}))};
 validate(state,plan);return plan;
}
function validate(state,plan){
 if(!plan||(!['identity','chaos'].includes(plan.gateId)&&plan.eventId!=='class-shuffle')||!equal(view(state),plan.before)||!Array.isArray(plan.allocation))throw Error('The Class Shuffle participants changed; correct that change before continuing.');
 const ids=new Set(plan.allocation.map(p=>p.playerId));if(ids.size!==plan.allocation.length||(!plan.eventId&&!plan.before.some(p=>p.playerId===plan.rollerId)))throw Error('Invalid Class Shuffle allocation.');
 const occupied=occupiedClasses(state,plan.before,ids),used=new Set();
 for(const p of plan.allocation){const prior=plan.before.find(r=>r.playerId===p.playerId);if(!prior||!canonical.includes(p.className)||key(p.className)===key(prior.className)||used.has(key(p.className))||occupied.has(key(p.className)))throw Error('Class Shuffle must assign unique eligible Classes different from each participant’s previous Class.');const reason=require('./class-lock').reason(state,state.players.find(r=>r.id===p.playerId));if(reason)throw Error(reason);used.add(key(p.className));}
 return true;
}
function swapOptions(state,plan){validate(state,plan);if(plan.gateId!=='chaos')return [];const own=plan.allocation.find(p=>p.playerId===plan.rollerId);if(!own)return [];return plan.allocation.filter(p=>p.playerId!==own.playerId&&key(p.className)!==key(plan.before.find(r=>r.playerId===own.playerId).className)&&key(own.className)!==key(plan.before.find(r=>r.playerId===p.playerId).className)).map(p=>p.playerId);}
function choose(state,plan,swapPlayerId=''){validate(state,plan);const allocation=structuredClone(plan.allocation);if(swapPlayerId){if(!swapOptions(state,plan).includes(swapPlayerId))throw Error('Choose a legal Chaos swap or keep the saved results.');const a=allocation.find(p=>p.playerId===plan.rollerId),b=allocation.find(p=>p.playerId===swapPlayerId);[a.className,b.className]=[b.className,a.className];}validate(state,{...plan,allocation});return allocation;}
// Preserve the simultaneous match. Each alternative must also leave every other seat legal.
function counselorOffers(state,plan,draw){
  validate(state,plan);
  const offers={},reserved=occupiedClasses(state,plan.before,new Set(plan.allocation.map(p=>p.playerId)));
  for(const seat of plan.allocation)reserved.add(key(seat.className));
  for(const seat of plan.allocation){
    if(!require('./perk-career-counselor').eligible(state,{targetPlayerId:seat.playerId}))continue;
    const previous=plan.before.find(p=>p.playerId===seat.playerId).className;
    const candidates=canonical.filter(name=>!reserved.has(key(name))&&key(name)!==key(previous));
    const options=[seat.className];
    if(candidates.length){
      const alternative=candidates[draw(candidates.length)];
      if(!alternative)throw Error('Invalid Career Counselor draw.');
      options.push(alternative);
      reserved.add(key(alternative));
    }
    offers[seat.playerId]=options;
  }
  return offers;
}
module.exports={supported,allocate,validate,swapOptions,choose,counselorOffers};

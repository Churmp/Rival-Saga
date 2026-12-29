'use strict';
const catalog = require('./modifier-catalog.json').entries;
const action = require('./modifier-action-rules');
const location = id => ({'battle-frontier':'battle-tent','game-corner':'gamecorner'}[id] || id);
function eligible(state) {
  const active = action.active(state);
  return catalog.filter(d => d.cityFestivalEligible && state.gym >= (d.earliestGym || 1) && state.gym <= (d.latestGym || 9)
    && !action.closureReason(state,location(d.facilityId))
    && !active.some(i => catalog.find(c => c.id === i.modifierId)?.facilityId === d.facilityId || d.hardConflictIds.includes(i.modifierId)));
}
function festivalOptions(state){
  const pool=eligible(state);
  const pairs=pool.flatMap((first,i)=>pool.slice(i+1).filter(second=>first.facilityId!==second.facilityId)
    .map(second=>({bonusIds:[first.id,second.id]})));
  return pairs.length?pairs:pool.map(bonus=>({bonusIds:[bonus.id]}));
}
function correctable(game) {
  const rows = (game.gymEventEngine?.procedures || []).filter(r => r.series === game.state.series && r.gym === game.state.gym && r.timing === 'gym-opening');
  return rows.findLast((r,i) => r.city && rows.slice(i+1).every(later => ['scheduled','cancelled-by-undo'].includes(later.status)));
}
function act(game,row,body,now,random) {
  let city = structuredClone(row.city), message;
  const state = game.state, instanceId = row.id + ':facility';
  if (body.command === 'advance') {
    if (city) throw Error('Finish the City Development vote first.');
    const pool = eligible(state), options = [];
    while (options.length < 3 && pool.length) options.push(pool.splice(Math.floor(random()*pool.length),1)[0].id);
    city = {options, votes:{}, outcomes:{}, participants:state.players.map(p=>p.id)};
    message = options.length ? 'City Development voting opened.' : 'City Development found no eligible facilities.';
  } else if (body.command === 'city-vote') {
    if (!city?.participants.includes(body.playerId) || Object.hasOwn(city.votes,body.playerId) || !city.options.includes(body.targetId)) throw Error('Choose an available City Development option for an open vote.');
    city.votes[body.playerId] = body.targetId;
    message = state.players.find(p=>p.id===body.playerId).name + ' voted for ' + catalog.find(d=>d.id===body.targetId).name + '.';
    if (city.participants.every(id=>city.votes[id])) {
      const counts = city.options.map(id=>Object.values(city.votes).filter(v=>v===id).length);
      const tied = city.options.filter((_,i)=>counts[i]===Math.max(...counts));
      const key = counts.join(',');
      city.winner = city.outcomes[key] ||= tied[tied.length===1 ? 0 : Math.floor(random()*tied.length)];
      const d = eligible(state).find(d=>d.id===city.winner);
      if (!d) throw Error('Restore the winning facility eligibility before settling.');
      const gymKey = state.series + ':G' + state.gym;
      const instance = {id:instanceId,instanceId,modifierId:d.id,source:'city-development',gymKey,series:state.series,gym:state.gym,status:'active',contributesToLoad:true,activationOrder:(state.modifierInstances||[]).length+1,createdAt:now};
      if(d.id==='sellers-market'){
        city.startingInventory??=structuredClone(game.facilityGymStart?.gymKey===gymKey?game.facilityGymStart.inventory:require('./modifier-facilities').startingInventory(state));
        instance.startingInventory=city.startingInventory;
      }
      const ledger = game.modifierEffectLedger || {schemaVersion:1,instances:[],receipts:[],events:[]};
      game.modifierEffectLedger = {...ledger,instances:[...ledger.instances,instance]};
      state.modifierInstances = [...(state.modifierInstances||[]),require('./modifier-facility-commands').publicInstance(instance)];
      message += ' City Development activated ' + d.name + ' for this Gym.';
    }
  } else {
    if (!city?.options.length || (body.command==='city-reopen' && !Object.hasOwn(city.votes,body.playerId))) throw Error('No City Development vote to reopen.');
    if(city.winner) {
      if(require('./modifier-facilities').bonusUsed(state,new Set([instanceId])))throw Error('Undo purchases or visits that used the City Development bonus first.');
      const ledger = game.modifierEffectLedger;
      if (!ledger?.instances.some(i=>i.id===instanceId && i.status==='active')) throw Error('Restore the City Development bonus before correction.');
      game.modifierEffectLedger = {...ledger,instances:ledger.instances.filter(i=>i.id!==instanceId)};
      state.modifierInstances = state.modifierInstances.filter(i=>i.id!==instanceId);
      delete city.winner;
    }
    if(body.command==='city-restart') city.votes={};
    else delete city.votes[body.playerId];
    message = body.command==='city-restart' ? 'City Development voting restarted.' : 'City Development vote reopened.';
  }
  const status = city.winner || !city.options.length ? 'completed' : 'voting';
  game.gymEventEngine = {...game.gymEventEngine,procedures:game.gymEventEngine.procedures.map(r=>r.id===row.id ? {...r,city,status} : r)};
  return message;
}
function view(row) {
  if(!row?.city) return null;
  const {options,votes,participants,winner}=row.city;
  return {votes,participants,winner,options:options.map(id=>({id,name:catalog.find(d=>d.id===id).name}))};
}
module.exports={act,correctable,eligible,festivalOptions,view};


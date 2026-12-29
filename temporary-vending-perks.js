'use strict';
const {randomUUID,randomInt}=require('node:crypto');
const definitions=require('./team-access-context.js').perkDefinitions;
const runtime=require('./perk-runtime.js');
const draws=require('./temporary-offer-draws.js'),rules=require('./temporary-vending-rules.js');
const key=runtime.identityKey;
function active(state,playerId) {
  return definitions.filter(d => runtime.sources(state,playerId,d.id).length || runtime.sources(state,playerId,runtime.mirrorLabel(d)).length);
}
function goldPool(state) {
  const owned=new Set((state.players || []).flatMap(p=>active(state,p.id).map(d=>d.id)));
  return definitions.filter(d=>d.tier==='B' && !d.offerBanned && !owned.has(d.id));
}
function grant(state,playerId,definition,source,now) {
  const player=state.players.find(p=>p.id===playerId);
  const names = new Set([key(runtime.mirrorLabel(definition)), key(definition.id)]);
  const legacyPerkPreserved = runtime.sources(state,playerId,definition.id).some(s => s.legacy);
  const mirroredPerkAdded = !(player.perks || []).some(p => typeof p === 'string'
    ? names.has(key(p))
    : (!p.status || p.status === 'active') && [p.perkId,p.perkName,p.name].some(v => names.has(key(v))));
  if(mirroredPerkAdded)(player.perks ||= []).push(runtime.mirrorLabel(definition));
  state.perkSystem ||= {};state.perkSystem.assignments ||= [];
  const assignment={id:randomUUID(),playerId,perkId:definition.id,perkName:definition.name,tier:definition.tier,isConsumable:Boolean(definition.isConsumable),
    usesRemaining:definition.isConsumable?Number(definition.uses || 0):null,status:'active',acquiredAt:now,sourceSessionId:source.sourceSessionId || source.id,
    series:source.series,gym:Number(source.gym),vendingTemporary:true,beyondSlots:true,mirroredPerkAdded,legacyPerkPreserved};
  state.perkSystem.assignments.push(assignment);return assignment;
}
function apply(game,player,session,now,random=()=>randomInt(1000000)/1000000) {
  const s=game.state,pool=goldPool(s),rivals=s.players.filter(p=>p.id!==player.id);
  if(!pool.length || !rivals.length)throw Error('Perk Parasite requires an available Gold Perk and a rival.');
  const saved=draws.reveal(game,JSON.stringify(['vending-parasite',session.replayKey]),()=>{
    const rolls=[random(),random()];if(rolls.some(v=>!Number.isFinite(v)||v<0||v>=1))throw Error('Invalid Perk Parasite roll.');
    return {perkId:pool[Math.floor(rolls[0]*pool.length)].id,playerId:rivals[Math.floor(rolls[1]*rivals.length)].id};
  });
  const perk=pool.find(d=>d.id===saved.perkId),rival=rivals.find(p=>p.id===saved.playerId);
  if(!perk || !rival)throw Error('The saved Perk Parasite result is no longer available.');
  grant(s,player.id,perk,session,now);
  (s.temporaryVendingFollowups ||= []).push({id:randomUUID(),type:'parasite',status:'pending',playerId:rival.id,sourcePlayerId:player.id,sourceSessionId:session.id,
    sourceActionVisitId:session.actionVisitId,series:s.series,gym:Number(s.gym),createdAt:now});
  return {cost:0,pending:false,summary:'Perk Parasite: '+perk.name+' for 2 Gyms, beyond your slots. '+rival.name+' may copy one active non-consumable Perk for the same period.'};
}
function choices(state,followup) {
  const age=rules.elapsed(state,followup);
  return age>=0 && age<2?active(state,followup.sourcePlayerId).filter(d=>!d.isConsumable&&!d.offerBanned):[];
}
module.exports={active,goldPool,grant,apply,choices};

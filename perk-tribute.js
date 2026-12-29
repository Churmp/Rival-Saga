'use strict';
const effects=require('./token-control-effects');
const identity=require('./pokemon-identity');
const data=require('./pokemon-build-data');
const key=identity.teambuilderDataKey;
const naturalExtras=new Map();
function eggAndTutor(name){
  const dex=require('pokemon-showdown').Dex;
  let mon=dex.species.get(identity.normalizePokemonApiName(name));
  if(naturalExtras.has(mon.id))return naturalExtras.get(mon.id);
  const id=mon.id,seen=new Set(),names=new Set();
  while(mon.exists&&!seen.has(mon.id)){
    seen.add(mon.id);
    for(const [move,sources] of Object.entries(dex.species.getLearnsetData(mon.id).learnset||{})){
      if(sources.some(src=>/^\d+[ET]/.test(src)))names.add(dex.moves.get(move).name);
    }
    mon=dex.species.get(mon.prevo);
  }
  naturalExtras.set(id,[...names]);
  return naturalExtras.get(id);
}
function permanentMoves(s,p){
  const name=p.currentSpecies||p.name;
  const species=data.pokemon[identity.normalizePokemonApiName(name)]||data.pokemon[key(name)];
  if(!species)return new Set();
  const pool=require('./inheritance-capture').capture(s,p,species);
  const inherited=p.effectBuffs?.some(b=>b.type==='inheritance'&&require('./team-rule-context').grantIsActive(s,b,Date.now()));
  const names=new Set(pool.moveNames.map(key));
  if(!inherited)for(const move of eggAndTutor(name))names.add(key(move));
  for(const grant of pool.addedAccess){
    if(effects.classifyBeneficialEffect({...grant,type:'moveGrant'})!=='Permanent Buff'||grant.sourceStatusId||grant.usesRemaining!=null)continue;
    for(const move of grant.moveNames||[])names.add(key(move));
  }
  return names;
}
function choices(s,id,brought,selection){
  const donors=require('./class-mass-liberation').eligibleTargets(s,id).filter(t=>
    (!selection||selection.targetPokemonId===t.pokemonId&&selection.targetPlayerId===t.trainerId)&&
    brought.some(b=>b.trainerId===t.trainerId&&b.pokemonId===t.pokemonId));
  if(!donors.length)return [];
  const recipients=s.pokemonRecords.filter(p=>p.trainerId===id&&(!selection||selection.recipientId===p.id)&&
    require('./perk-development-rules').eligible(p)&&!p.paintedCopy&&s.pokemonRecords.filter(m=>m.id===p.id).length===1).map(p=>{
    const existing=permanentMoves(s,p);
    const moves=require('./frontier-training-commands').options(s,p,{id:'move-injection',reward:'move'})
      .map(r=>r.name).filter(n=>!existing.has(key(n))&&(!selection||selection.trait===n));
    return {id:p.id,name:p.currentSpecies||p.name,moves};
  });
  return donors.flatMap(t=>{
    const donor=s.pokemonRecords.find(p=>p.id===t.pokemonId),pool=permanentMoves(s,donor);
    const eligible=recipients.map(r=>({...r,moves:r.moves.filter(m=>pool.has(key(m))).sort()})).filter(r=>r.moves.length);
    return eligible.length?[{...t,name:donor.name,recipients:eligible}]:[];
  });
}
function valid(game,state,d){
  const paid=game.gymPayments?.payments.find(p=>p.result.id===d.resultId&&!p.reversal);
  return !!paid?.winnerPerks&&choices(state,d.playerId,paid.winnerPerks.brought,d).length>0;
}
function resolve(game,s,event,now){
  const d=require('./perk-winner').verify(game,event);
  if(!valid(game,s,d))return {result:'noEffect',reason:'The original donor, recipient or Move is no longer eligible.'};
  const recipient=s.pokemonRecords.find(p=>p.id===d.recipientId);
  const donor=effects.releaseExactRosterInstance(s,d.targetPokemonId,{sourceEffectId:event.id,releasedAt:now,reason:'Champion’s Tribute'});
  donor.rosterStatus='released';
  require('./team-rule-context').syncOwnershipLists(s,d.targetPlayerId);
  const grant=require('./perk-development').grant(s,recipient,'move',d.trait,'Champion’s Tribute',event.id,d.playerId,now);
  for(const [p,action,notes] of [[donor,'Released','Champion’s Tribute · Released to teach '+d.trait+' to '+recipient.name+'.'],
    [recipient,'Move Injection','Champion’s Tribute · Learned '+d.trait+' from '+donor.name+'.']]){
    const log={id:event.id+':'+p.id,pokemonId:p.id,pokemonName:p.name,trainerId:p.trainerId,action,notes,series:s.series,gym:s.gym,timestamp:now};
    (p.log||=[]).unshift(log);(s.pokemonLog||=[]).unshift(log);
  }
  return {result:'resolved',reason:'Released '+donor.name+'. '+recipient.name+' learned '+d.trait+'.',statusIds:[],
    resultData:{targetPokemonId:donor.id,affectedRosterInstanceIds:[donor.id],releasedPokemonIds:[donor.id],recipientId:recipient.id,buffId:grant.id}};
}
module.exports={choices,permanentMoves,resolve,valid};

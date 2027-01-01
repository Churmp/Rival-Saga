'use strict';
const {randomInt}=require('node:crypto');
const {isDeepStrictEqual:equal}=require('node:util');
const fighting=require('./class-fighting-draw');
const flock=require('./class-flock-bonus');
const lucky=require('./perk-lucky-break');
const typed=require('./class-typed-acquisition-pool');
const sources={
  adoption:['Mystery Adoption','adoptionReplay'],
  contest:['Rival Contest','contestPrizeReplay'],
  juggle:['Keep One in the Air','juggleReplay','keep-one-in-the-air'],
  specimen:['Specimen Procurement','scientistSpecimenReplay','specimen-procurement'],
  flock:['Flock Bonus','flockBonusReplay','flock-bonus'],
  fighting:['Fighting Draw','fightingDrawReplay','fighting-draw']
};
const sourceFor=t=>sources[Object.keys(sources).find(key=>t[key])||'fighting'];
const label=t=>sourceFor(t)[0];
function enqueue(s,queue,pokemon,sourceKey,sourceId){
  if(!lucky.availableForPlayer(s,pokemon.trainerId))return false;
  const source=fighting.eligible(s,pokemon);
  if(!source)return false;
  queue.push({playerId:pokemon.trainerId,pokemonId:pokemon.id,source,sourceKey,sourceId});
  return true;
}
function enqueueFlock(game,queue,pokemon,sourceKey,sourceId){
  const source=flock.eligible(game,pokemon);
  queue.push({flock:true,playerId:pokemon.trainerId,pokemonId:pokemon.id,source,sourceKey:['flock-bonus',sourceKey],sourceId});
}
function replayKey(s,trigger){
  return JSON.stringify([s.series,s.gym,trigger.playerId,trigger.sourceKey]);
}
function options(game,trigger){
  const s=game.state,p=trigger.pokemonId&&s.pokemonRecords?.find(row=>row.id===trigger.pokemonId);
  if(trigger.adoption)return require('./modifier-mystery-adoption').pool(s,trigger.playerId);
  if(trigger.contest){
    return require('./event-contest-rewards').speciesPool(s).map(name=>({id:name,name}));
  }
  if(trigger.juggle){
    const source=require('./class-ability-source').forAbility(s,trigger.playerId,'juggler.keep-one-in-the-air');
    if(!source||source.kind!==trigger.source.kind||source.instanceId!==trigger.source.instanceId)
      throw Error('Restore the original Juggler first.');
    return require('./class-juggle').keepPool(s,trigger.playerId,trigger.tier);
  }
  if(trigger.specimen){
    const source=require('./class-ability-source').forAbility(s,trigger.playerId,'scientist.specimen-procurement');
    if(!source||source.kind!==trigger.source.kind||source.instanceId!==trigger.source.instanceId||
       p?.trainerId!==trigger.playerId||p.paintedCopy||p.fusionHistory?.visitId!==trigger.sourceId)
      throw Error('Restore the original Fusion and Scientist first.');
    return require('./class-scientist').specimenPool(s,trigger.playerId);
  }
  // Next-Tier awards can start at an earlier evolution. Lucky Break must
  // recheck the species awarded by this spin, just as the initial claim does.
  const origin=p?.acquisitionMetadata;
  const momentum=origin?.sourceType==='momentum-wheel' && trigger.sourceId==='vr-pokemon:'+origin.rollId;
  const subject=momentum && p.acquiredSpeciesName ? {...p,currentSpecies:p.acquiredSpeciesName} : p;
  if(p?.trainerId!==trigger.playerId||!equal(trigger.flock?flock.eligible(game,subject):fighting.eligible(s,subject),trigger.source))
    throw Error('Restore the Pokémon and its '+label(trigger)+' source first.');
  return typed.pool(s,trigger.playerId,trigger.flock?'Flying':'Fighting');
}
function sample(game,trigger,pool,reroll=false){
  if(!pool.length)throw Error('No eligible '+label(trigger)+' species remain.');
  if((trigger.adoption||trigger.contest)&&!reroll){
    const original=pool.find(p=>p.name===trigger.name);
    if(!original)throw Error('Restore eligibility for the saved '+label(trigger)+' prize first.');
    return original;
  }
  const key=replayKey(game.state,trigger),store=sourceFor(trigger)[1];
  const saved={...game[store]?.[key]};
  game[store]={...game[store],[key]:saved};
  const field=reroll?'rerollSample':'sample';
  // A corrected earlier choice can change this pool. Retain the random
  // position across correction without forcing an already owned species.
  if(saved[field]===undefined){
    if(!reroll&&saved.speciesId){
      const index=pool.findIndex(p=>p.id===saved.speciesId);
      if(index<0||saved.signature!==JSON.stringify(pool))throw Error('Restore the original '+label(trigger)+' pool.');
      saved[field]=(index+0.5)/pool.length;
    }else saved[field]=randomInt(0x100000000)/0x100000000;
  }
  const chosen=pool[Math.floor(saved[field]*pool.length)];
  if(!reroll)Object.assign(saved,{signature:JSON.stringify(pool),speciesId:chosen.id});
  return chosen;
}
function grant(game,trigger,chosen,now,awards){
  const {source,sourceId,pokemonId,playerId}=trigger;
  const patch=require('./class-typed-acquisition-award').grant(game,{id:pokemonId,trainerId:playerId},
    {source,sourceId,now,ability:sourceFor(trigger)[2],label:label(trigger),chosen,key:replayKey(game.state,trigger)});
  awards.push(trigger.flock?flock.mark(game,playerId,sourceId,patch):patch);
}
// Store only trigger identities for later bonuses. Their pools depend on the
// Pokémon actually kept from each earlier trigger.
function start(game,queue,now,awards){
  // If there are too few species for the required bonuses, keep the original
  // transaction atomic. Count eligible species without drawing later results.
  for(const id of new Set(queue.map(t=>t.playerId))){
    const count=queue.filter(t=>t.playerId===id&&!t.juggle&&!t.specimen&&!t.flock).length;
    if(count>1&&fighting.pool(game.state,id).length<count)throw Error('No eligible Fighting Draw species remain.');
  }
  return advance(game,queue,now,awards);
}
function grantAndQueue(game,trigger,chosen,now,awards,queue){
  if(trigger.adoption)awards.push(require('./modifier-mystery-adoption').grantChoice(game,trigger,chosen,now));
  else if(trigger.contest)awards.push(require('./event-contest-rewards').grantChoice(game,trigger,chosen.name,now));
  else grant(game,trigger,chosen,now,awards);
  if(!trigger.specimen&&!trigger.juggle&&!trigger.contest&&!trigger.adoption)return;
  const pokemon=awards.at(-1).pokemon,source=fighting.eligible(game.state,{...pokemon,currentSpecies:chosen.name});
  if(!source)return;
  let sourceKey=trigger.sourceKey;
  if(trigger.adoption)sourceKey='mystery-adoption:'+trigger.sourceId;
  if(trigger.contest)sourceKey=JSON.stringify(['rival-contest',trigger.eventId,trigger.playerId,chosen.name]);
  if(trigger.juggle)sourceKey='keep-one-in-the-air';
  const sourceId=trigger.juggle?trigger.sourceId+':'+pokemon.id:trigger.sourceId;
  queue.unshift({playerId:trigger.playerId,pokemonId:pokemon.id,source,sourceId,sourceKey});
}
function advance(game,queue,now,awards){
  while(queue.length){
    const trigger=queue.shift(),pool=options(game,trigger);
    const original=sample(game,trigger,pool);
    if(pool.length>1&&lucky.availableForPlayer(game.state,trigger.playerId))return {trigger,original,queue};
    grantAndQueue(game,trigger,original,now,awards,queue);
  }
}
function resolve(game,offer,choice,playerId,stepId,now,awards){
  const {trigger,original,reroll,queue}=offer;
  const pool=options(game,trigger);
  if(trigger.playerId!==playerId||!pool.some(p=>equal(p,original)))throw Error('Restore the original '+label(trigger)+' pool.');
  if(choice==='compare'&&!reroll){
    const roll={playerId,id:stepId};
    const challenger=sample(game,trigger,pool.filter(p=>p.id!==original.id),true);
    game.state.luckyBreakWheelUses=lucky.spendWheel(game.state,roll).luckyBreakWheelUses;
    return {roll,offer:{trigger,original,reroll:challenger,queue}};
  }
  if(reroll?!['original','reroll'].includes(choice):choice!=='pass')throw Error('Choose a current '+label(trigger)+' result.');
  const chosen=choice==='reroll'?reroll:original;
  if(!pool.some(p=>equal(p,chosen)))throw Error('Restore the '+label(trigger)+' pool first.');
  const rest=queue.slice();
  grantAndQueue(game,trigger,chosen,now,awards,rest);
  return {offer:advance(game,rest,now,awards)};
}
module.exports={label,enqueue,enqueueFlock,start,advance,resolve};

'use strict';
const selection=require('./modifier-selection');
// Server-only preparation. Offers are not active Modifiers and must never run
// activateRules or produce rewards before the owner confirms their selection.
function generate(session,providers,random){
 const offers=[],definitions=new Map(selection.catalog.entries.map(d=>[d.id,d]));
 const probe=structuredClone(session);
 while(offers.length<5){
  const pool=selection.eligiblePool(probe,providers);
  // Missing integrations are a deployment gap, not a gameplay exclusion.
  if(pool.unsupported.length)throw Error('Game Master Modifier offers require complete eligibility integration.');
  const candidates=pool.eligible.filter(candidate=>{
   if(offers.some(o=>o.modifierId===candidate.modifierId))return false;
   const instance={instanceId:'offer:'+candidate.modifierId,modifierId:candidate.modifierId,gymKey:session.gymKey,status:'pending',contributesToLoad:true};
   return offers.every(offer=>selection.assess(definitions.get(offer.modifierId),{
    ...probe,instances:[...probe.instances.filter(i=>i.instanceId!=='offer:'+offer.modifierId),instance]
   },providers,offer.parameters).status==='eligible');
  });
  if(!candidates.length)break;
  const chosen=selection.weightedChoice(candidates,random());
  const roll=random();if(!Number.isFinite(roll)||roll<0||roll>=1)throw Error('Invalid parameter draw.');
  const parameters=structuredClone(chosen.legalParameters[Math.floor(roll*chosen.legalParameters.length)]);
  offers.push({modifierId:chosen.modifierId,parameters});
  probe.instances.push({instanceId:'offer:'+chosen.modifierId,modifierId:chosen.modifierId,gymKey:session.gymKey,status:'pending',contributesToLoad:true,parameters});
 }
 return offers;
}
function prepare(effect,session,providers,random,now){
 if(effect?.type!=='victory-road-game-master'||effect.status!=='active'||effect.payload?.setup?.status!=='pending')throw Error('No pending Game Master setup.');
 const setup=effect.payload.setup;
 if(setup.modifierOffers){
  if(setup.gymKey!==session.gymKey)throw Error('Game Master offers belong to another Gym.');
  return effect;
 }
 const modifierOffers=generate(session,providers,random);
 return {...effect,payload:{...effect.payload,setup:{...setup,gymKey:session.gymKey,modifierOffers,offeredAt:now,modifierRulesVersion:session.modifierRulesVersion}}};
}
module.exports={generate,prepare};

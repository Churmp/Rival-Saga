'use strict';

// These producer-owned fields survive the end of a drawback and are present
// in existing saves. A similarly named location or ordinary grant is distinct.
const riskRewards=new Set(['Blood Price',"Devil's Contract",'Ironman Contract','All In']);

function contract(effect){
  if(effect.sourceType==='blackbelt-training' && effect.sourceName==='Limit Break Training')return 'Limit Break Training';
  if(effect.sourceType==='class' && effect.type==='instance-restrict' && effect.name==='Limit Break Training' && effect.payload?.voluntaryTrainingCost)return 'Limit Break Training';
  if(effect.sourceType!=='victory-road'||!effect.sourceEffectId)return '';
  if(riskRewards.has(effect.sourceName))return effect.sourceName;
  if(effect.type==='devil-s-contract')return "Devil's Contract";
  if(effect.type==='ironman-contract')return 'Ironman Contract';
  if(effect.payload?.allInBadContract || effect.type==='arena-trap' && effect.payload?.allIn)return 'All In';
  return '';
}

function reason(effect){
  const source=contract(effect);
  if(source)return 'Contract · '+source;
  if(effect.type==='fusion')return 'Fusion Attachment';
  if(require('./token-control-effects').isSourceDerivedBenefit(effect))return 'Source-derived benefit';
  return '';
}

function label(effect){
  switch(effect.type){
    case 'instance-restrict': return 'Restrict';
    case 'arena-trap': return 'Arena Trap';
    case 'devil-s-contract': return 'No cleansing';
    case 'ironman-contract': return 'Temporary Battle Certifications (slots 1–3)';
    case 'abilityGrant': return effect.abilityName;
    case 'moveGrant': return effect.moveNames?.join(', ') || 'Move Injection';
    default: return effect.label || effect.name || effect.type;
  }
}

function inspect(state,roster,playerId){
  const rows=[];
  function add(effect,pokemonId){
    const exclusion=reason(effect);
    if(exclusion)rows.push({pokemonId,label:label(effect),reason:exclusion});
  }
  const ownership=require('./team-rule-context');
  for(const p of roster)for(const buff of p.effectBuffs||[]){
    if(reason(buff)&&ownership.grantIsActive(state,buff))add(buff,p.id);
  }
  for(const status of state.lingeringStatuses||[]){
    if(status.status!=='active'||!contract(status))continue;
    if(status.type==='ironman-contract'&&status.targetPlayerId===playerId)add(status,'');
    else if(roster.some(p=>p.id===status.targetPokemonId))add(status,status.targetPokemonId);
  }
  return rows;
}
// Compare identities independently of roster display order. Class, ownership,
// expiry and restoration commands continue to use their own lifecycle rules.
function contractGrants(state){
  return (state?.pokemonRecords||[]).flatMap(p=>(p.effectBuffs||[])
    .filter(b=>contract(b)).map(b=>[p.id,b.id,contract(b),b.type,b.sourceEffectId]))
    .sort((a,b)=>String(a[0]).localeCompare(String(b[0]))||String(a[1]).localeCompare(String(b[1])));
}
function contractStatuses(state){
  return (state?.lingeringStatuses||[]).filter(e=>contract(e))
    .map(e=>[e.id,contract(e),e.type,e.sourceEffectId,e.targetPlayerId,e.targetPokemonId])
    .sort((a,b)=>String(a[0]).localeCompare(String(b[0])));
}
module.exports={contract,reason,inspect,contractGrants,contractStatuses};

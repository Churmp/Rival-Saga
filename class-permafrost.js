'use strict';
const registry=require('./class-copy-registry');
const classes=require('./class-ability-source');
const {write}=require('./class-presence-counter');

// Acquisition grants, identity assignments and counters are not usable abilities.
// Actor copy permissions do not determine freeze eligibility.
const structural=new Set([
  'firebreather.will-o-wisp','engineer.thunder-wave','ninja.toxic','youngster.partner-pokemon',
  'mystic.psychic-tm','birdkeeper.heavy-duty-boots','blackbelt.fighting-tm','snowboarder-skier.frost-counters',
  'parasol-lady.weather-institute','parasol-lady.forecast-partner','rocket-grunt.team-rocket-supply',
  'professor.starter-research','ace-trainer.elite-recruit','rich-kid.rental-stable',
  'veteran.best-friend','guitarist.sound-tm','painter.artists-toolkit','painter.class-smeargle',
  'winstrate-family.family-archive','actor.role','ruin-maniac.rock-collection'
]);
function targets(state,playerId,counts){
  return state.players.flatMap(({id:targetId,name})=>{
    if(targetId===playerId||counts[targetId]!==3)return [];
    const abilities=classes.sourcesForPlayer(state,targetId).flatMap(source=>
      Object.values(registry).filter(a=>a.className===source.className&&
        recipient(state,{targetId,targetInstanceId:source.instanceId,abilityId:a.id}))
        .map(a=>({abilityId:a.id,name:a.name,className:a.className,targetInstanceId:source.instanceId})));
    return abilities.length?[{targetId,name,abilities}]:[];
  });
}

// Match the exact assignment again at resolution. A replacement Class, even
// one with the same name, cannot inherit a pending or resolved freeze.
function recipient(state,{targetId,targetInstanceId,abilityId}){
  const ability=registry[abilityId];
  if(typeof abilityId!=='string'||!ability?.className||structural.has(abilityId)||abilityId.includes('.type-package-'))return;
  return classes.sourcesForPlayer(state,targetId).find(source=>
    source.record&&source.instanceId===targetInstanceId&&source.className===ability.className&&
    !classes.frozen(source,abilityId));
}

function freeze(state,selection,sourceId){
  const {playerId,instanceId,targetId,abilityId}=selection;
  const target=recipient(state,selection);
  if(!target||playerId===targetId||!sourceId)throw Error('The selected Class ability is no longer available.');
  const row={abilityId,instanceId:target.instanceId,sourcePlayerId:playerId,sourceInstanceId:instanceId,sourceId};
  write(state,targetId,target.kind,{...target.record,frozenAbilities:[...(target.record.frozenAbilities||[]),row]});
  return row;
}
// A separate Token response can itself be answered under ordinary rules.
const ignoresClasses=(event,step)=>step?.kind==='event'&&event.sourceType==='class-activation'&&event.payload?.classAbility==='permafrost';
module.exports={ignoresClasses,targets,recipient,freeze};

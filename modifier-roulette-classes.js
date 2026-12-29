'use strict';

const {isDeepStrictEqual:equal}=require('node:util');
const doubleMajor=require('./modifier-double-major');
const enrollment='open-enrollment';
const secondary='double-major';
const identity='identity-crisis';
const classless='classless-gym';
const supported=id=>[secondary,enrollment,identity,classless].includes(id);

function identityParticipants(state){
  return state.players.filter(player=>!require('./class-lock').reason(state,player));
}

function remove(state,source){
  if(!supported(source?.modifierId))return state;
  const staged={...state};
  if(source.modifierId===secondary)doubleMajor.settle({state:staged},source,{});
  else if(source.modifierId!==classless)require('./modifier-identity-crisis').settle({state:staged},source,{});
  if((source.modifierId===classless||source.modifierId===identity)&&Object.hasOwn(state.openingClassPresenceExemptions||{},source.id)){
    staged.openingClassPresenceExemptions={...state.openingClassPresenceExemptions};
    delete staged.openingClassPresenceExemptions[source.id];
  }
  return staged;
}

function draw(state,source,seed,now,careerSelections){
  if(typeof seed!=='string'||!seed.trim())throw Error('Restore the saved Double Major draw.');
  const previous={...state,modifierInstances:[...state.modifierInstances,source]};
  const game={state:previous,modifierEffectLedger:{instances:[{...source,doubleMajorSeed:seed,careerSelections}]}};
  return doubleMajor.enter(game,{previous,state:previous},now).state;
}

function activate(state,source,seed,choices,now,careerSelections){
  const ids=(source.modifierId===identity?identityParticipants(state):state.players).map(player=>player.id);
  const prepared={...state};
  const exemptions=require('./class-presence-choice').protectPlayers(prepared,ids,choices);
  if(exemptions.length)prepared.openingClassPresenceExemptions={...state.openingClassPresenceExemptions,[source.id]:exemptions};
  if(source.modifierId===classless)return prepared;
  if(typeof seed!=='string'||!seed.trim())throw Error('Restore the saved Identity Crisis draw.');
  prepared.modifierInstances=[...state.modifierInstances,source];
  const game={state:prepared,modifierEffectLedger:{instances:[{...source,identityCrisisSeed:seed,careerSelections}]}};
  return require('./modifier-identity-crisis').enter(game,prepared,now,{excludeOwned:true}).state;
}

function primary(state,id){
  const player=state.players.find(row=>row.id===id);
  return player&&{name:player.trainerClass,id:player.trainerClassInstanceId,owned:state.classStateByPlayerId?.[id]};
}

function field(state,key){
  return Object.hasOwn(state,key)?{value:state[key]}:{};
}

function patch(before,after){
  const fields=[],players=[];
  for(const key of ['doubleMajor','identityCrisis','openingClassPresenceExemptions']){
    const from=field(before,key),to=field(after,key);
    if(!equal(from,to))fields.push({key,before:from,after:to});
  }
  for(const {id} of before.players){
    const from=primary(before,id),to=primary(after,id);
    if(!equal(from,to))players.push({id,before:from,after:to});
  }
  return structuredClone({fields,players});
}

function write(state,changes,side){
  for(const row of changes.fields){
    if(Object.hasOwn(row[side],'value'))state[row.key]=structuredClone(row[side].value);
    else delete state[row.key];
  }
  for(const row of changes.players){
    const player=state.players.find(player=>player.id===row.id),saved=row[side];
    player.trainerClass=saved.name;
    player.trainerClassInstanceId=saved.id;
    state.classStateByPlayerId[row.id]=structuredClone(saved.owned);
  }
}

function context(game){
  const {state}=game;
  const decisions=(game.undoFoundation?.decisions||[]).filter(row=>row.series===state.series
    &&Number(row.gym)===Number(state.gym)&&row.status==='available');
  return {decisions:[decisions.length,decisions.at(-1)?.id??null],
    primaries:state.players.map(player=>[player.id,player.trainerClassInstanceId??null,player.trainerClass??null]),
    secondaries:Object.entries(state.doubleMajor?.byPlayerId||{}).map(([id,row])=>[id,row.instanceId])};
}

function verify(game,changes){
  if(!equal(context(game),changes.context)
    ||changes.fields.some(row=>!equal(field(game.state,row.key),row.after))
    ||changes.players.some(row=>!equal(primary(game.state,row.id),row.after)))
    throw Error('Undo later Class decisions before correcting this Roulette change.');
}

module.exports={supported,remove,draw,activate,identityParticipants,patch,write,context,verify};

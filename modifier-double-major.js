'use strict';
const {randomUUID}=require('node:crypto');
const modifierId='double-major';
const key=state=>`${state.series}:G${Number(state.gym)}`;
const active=state=>require('./team-rule-context').gymPartyModifier(state,modifierId);

function stage(instance,prior){
  if(instance.modifierId!==modifierId)throw Error('Double Major requires its own Modifier instance.');
  const sameOpening=prior?.id===instance.id&&prior.gymKey===instance.gymKey&&prior.modifierId===modifierId;
  instance.doubleMajorSeed=(sameOpening&&prior.doubleMajorSeed)||randomUUID();
}

function enter(game,prepared,now,{history}={}){
  const source=active(prepared.previous);
  if(!source)return prepared;
  const gymKey=key(prepared.previous);
  const saved=game.modifierEffectLedger?.instances.find(row=>row.id===source.id&&row.modifierId===modifierId
    &&row.gymKey===gymKey&&row.status==='active');
  if(!saved?.doubleMajorSeed)throw Error('Double Major requires its saved assignment source.');

  let assignment=game.state.doubleMajor;
  if(assignment?.sourceId===source.id&&assignment.gymKey===gymKey){
    // Preserve this opening's saved draw and any later exact-slot replacements.
  }else{
    if(assignment&&Object.values(assignment.byPlayerId||{}).some(r=>!r.copiedAccess))throw Error('Restore the earlier Double Major assignment first.');
    const {players}=prepared.previous;
    const pool=require('./rebrand-acquisition').unoccupiedClasses(prepared.previous);
    if(pool.length<players.length)throw Error('Double Major needs one distinct eligible Class for each Trainer.');
    const draw=require('./modifier-class-draw')(saved.doubleMajorSeed);
    const byPlayerId=Object.fromEntries(players.map(player=>{
      const [className]=pool.splice(draw(pool.length),1);
      return [player.id,{instanceId:`${source.id}:secondary:${player.id}`,className,assignedAt:now,counters:{}}];
    }));
    // Reserve every normal secondary assignment before offering unused alternatives.
    const offers={};
    for(const {id} of players){
      if(!require('./perk-runtime').has(prepared.previous,id,'career-counselor'))continue;
      offers[id]=[byPlayerId[id].className];
      if(pool.length)offers[id].push(...pool.splice(draw(pool.length),1));
    }
    const picks=require('./temporary-career-counselor').select(source,offers,saved.careerSelections,history);
    for(const [id,name] of Object.entries(picks))byPlayerId[id].className=name;
    assignment={sourceId:source.id,gymKey,byPlayerId};
  }
  return {...prepared,previous:{...prepared.previous,doubleMajor:assignment},state:{...prepared.state,doubleMajor:assignment}};
}

function settle(game,source,patch){
  const state=game.state,assignment=state.doubleMajor;
  if(!assignment&&state.modifierInstances.some(row=>row.id===source.id&&row.suppressed))return;
  if(assignment?.sourceId!==source.id||assignment.gymKey!==key(state))throw Error('Double Major requires its saved secondary Classes.');
  const byPlayerId=Object.fromEntries(Object.entries(assignment.byPlayerId).filter(([,r])=>r.copiedAccess));
  const after=Object.keys(byPlayerId).length?{...assignment,byPlayerId}:null;
  patch.doubleMajor={before:patch.doubleMajor?.before??structuredClone(assignment),after:structuredClone(after)};
  state.doubleMajor=after;
}

function restore(game,incoming){
  if(Object.hasOwn(incoming,'doubleMajor')||Object.hasOwn(incoming,'secondaryClassView'))return 'Secondary Class history requires server commands.';
  if(Object.hasOwn(game.state||{},'doubleMajor'))incoming.doubleMajor=game.state.doubleMajor;
  return '';
}

function view(game,controlledIds){
  const {state}=game;
  const assignment=state.doubleMajor;
  if(!assignment)return null;
  const {playerSystemSuppressed}=require('./token-control-effects');
  const byPlayerId=Object.fromEntries(Object.entries(assignment.byPlayerId).filter(([playerId])=>require('./copied-class-access').current(state,playerId)).map(([playerId,record])=>{
    const classSource={kind:'secondary',instanceId:record.instanceId};
    const suppressed=playerSystemSuppressed(state,playerId,'class',{classSource});
    const visible={className:record.className,suppressed,...(record.copiedAccess?{copied:true}:{})};
    // Other viewers need to know when the opening wait has ended, without
    // receiving the private Class record or the decision identifier.
    if(record.className==='Rival'&&!controlledIds.includes(playerId)&&require('./class-bully').opening(state)){
      visible.bullyPending=require('./class-bully').pending(state)===playerId;
    }
    if(controlledIds.includes(playerId)){
      if(record.sketchTraining)visible.sketchTraining=structuredClone(record.sketchTraining);
      if(record.className==='Rival'&&record.infamy)visible.infamy=structuredClone(record.infamy);
      if(record.className==='Protagonist'&&record.fame)visible.fame=structuredClone(record.fame);
      if(record.className==='Rival'&&record.bully)visible.bully=structuredClone(record.bully);
      visible.instanceId=record.instanceId;
      if(record.frozenAbilities)visible.frozenAbilities=record.frozenAbilities.map(({instanceId,abilityId})=>({instanceId,abilityId}));
      if(record.className==='Actor'){
        visible.spotlight=record.spotlight??2;
        if(record.actorRoles)visible.actorRoles=structuredClone(record.actorRoles);
      }
      if(record.eliteConditioning)visible.eliteConditioning=structuredClone(record.eliteConditioning);
      if(Number.isInteger(record.premiumSelectionCharges))visible.premiumSelectionCharges=record.premiumSelectionCharges;
      if(Number.isInteger(record.shrineUses))visible.shrineUses=record.shrineUses;
    }
    return [playerId,visible];
  }));
  return Object.keys(byPlayerId).length?{gymKey:key(state),sourceId:assignment.sourceId,byPlayerId}:null;
}

module.exports={active,stage,enter,settle,restore,view};

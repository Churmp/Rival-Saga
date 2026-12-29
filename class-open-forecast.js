'use strict';
const selection=require('./modifier-selection');
const lucky=require('./perk-lucky-break');
const definitions=new Map(selection.catalog.entries.map(d=>[d.id,d]));
const definition=row=>definitions.get(row.modifierId==='monotype-campaign'?'monotype-cup':row.modifierId);
const natural=row=>row.source==='natural'&&!row.parentInstanceId&&row.contributesToLoad&&!row.suppressed&&['active','pending'].includes(row.status);
const source=(s,id)=>require('./class-ability-source').forAbility(s,id,'parasol-lady.open-forecast');

function roleSource(access){
  if(access?.roleId)return {roleId:access.roleId,origin:access.record.actorRoles.current.origin,instanceId:access.instanceId};
}
function liveSource(f,state,id){
  const access=source(state,id),saved=f.roles?.[id];
  if(!saved)return access?.roleId?undefined:access;
  if(access?.roleId===saved.roleId&&access.instanceId===saved.instanceId&&
    access.record.actorRoles.current.origin===saved.origin)return access;
}

// Keep just the context components that natural rules can change. Never copy
// the saturation attempts or their (sometimes very large) candidate pools.
function prepare(flow,state){
  if(flow.forecast||flow.generation.attempts.length)return;
  const owners=[],roles={};
  for(const id of flow.order){
    const access=source(state,id);
    if(!access?.record)continue;
    owners.push(id);
    if(access.roleId)roles[id]=roleSource(access);
  }
  if(!owners.length)return;
  flow.forecast={owners,roles,decisions:[],baseRules:structuredClone(flow.generation.context.eventRules||{})};
}
function pending(flow){
  return !!flow?.forecast&&!flow.forecast.closed&&flow.stage==='modifiers';
}
function without(flow,row){
  const g=flow.generation;
  const instances=g.instances.filter(i=>i.instanceId!==row.instanceId&&i.parentInstanceId!==row.instanceId);
  let context={...g.context,eventRules:structuredClone(flow.forecast.baseRules)};
  const events=require('./opening-event-modifiers').providers;
  for(const i of instances){
    if(natural(i)&&events[i.modifierId])context=events[i.modifierId].activateRules(context,i.parameters).context;
  }
  return {...g,context,instances,campaign:row.modifierId==='monotype-campaign'?null:g.campaign,
    attempts:[],revisions:[]};
}
function pool(flow,row,providers){
  if(!flow.generation.instances.includes(row)||!natural(row)||!definition(row))return [];
  const session=without(flow,row),eligible=[];
  for(const def of definitions.values()){
    if(def.id===definition(row).id||def.frequency!==definition(row).frequency)continue;
    const result=selection.assess(def,session,providers);
    if(result.status==='eligible')eligible.push({modifierId:def.id,weight:def.weight,legalParameters:result.legalParameters});
  }
  return eligible;
}
function draw(candidates,random){
  const row=selection.weightedChoice(candidates,random());
  const index=row.legalParameters.length===1?0:Math.floor(random()*row.legalParameters.length);
  if(!row.legalParameters[index])throw Error('Invalid Open Forecast parameter roll.');
  return {modifierId:row.modifierId,parameters:structuredClone(row.legalParameters[index])};
}
function replacement(flow,row,offer,providers,now){
  if(definition(row)?.id===offer.modifierId)throw Error('Open Forecast must roll a different Modifier.');
  if(!flow.generation.instances.includes(row)||!natural(row)||definition(row)?.frequency!==definitions.get(offer.modifierId)?.frequency)throw Error('Choose a rolled slot of the same rarity.');
  const g=flow.generation,session=without(flow,row);
  const result=selection.selectSaved(session,{modifierId:offer.modifierId,parameters:offer.parameters,providers,instanceId:row.instanceId,now});
  const added=result.instances.slice(session.instances.length);
  added[0].source='natural';
  const index=g.instances.indexOf(row);
  const instances=[...session.instances.slice(0,index),...added,...session.instances.slice(index)]
    .map((item,i)=>({...item,activationOrder:i+1}));
  selection.validateInstances(instances,g.gymKey);
  if(selection.modifierLoad(instances,g.gymKey)!==selection.modifierLoad(g.instances,g.gymKey))throw Error('Open Forecast must preserve Modifier Load.');
  return {...g,instances,context:result.context,campaign:result.campaign};
}
const copyRolls={'forecast-quick-roll':'quick','forecast-support-roll':'support'};
const luckyCommands=['forecast-lucky','forecast-pass-lucky','forecast-first','forecast-reroll'];
const commands=[...luckyCommands,'forecast-steal','forecast-roll','forecast-keep','forecast-replace','forecast-reopen','forecast-copy-pass',...Object.keys(copyRolls)];
function copies(game,id,original,eventId){
  return require('./class-actor-performances').immediateCopies(game,id,'parasol-lady.open-forecast',original,eventId);
}
// The roll is already committed. Only control of the remaining choice can move.
function takeoverOffer(flow,state,id){
  const f=flow?.forecast,abilityId='parasol-lady.open-forecast';
  if(!pending(flow)||flow.gymKey!==state.series+':G'+state.gym||!f.rollId||!f.offer||f.lucky||f.offer.copy||f.offer.role||
    f.takeover||f.owners.includes(id)||f.decisions.some(d=>d.playerId===id)||!liveSource(f,state,f.playerId)?.record||
    !require('./class-copy-registry')[abilityId].performable)return;
  const actor=require('./class-ability-source').forNative(state,id,'actor.steal-the-spotlight');
  if(!actor?.record||(actor.record.spotlight??2)<1)return;
  return {mode:'steal',playerId:id,originalPlayerId:f.playerId,eventId:f.rollId,forecastSlot:f.offer.instanceId,
    abilityId,followUps:require('./class-actor-response').followUps(abilityId)};
}
function takeovers(game,controlled){
  if(!game.openingFlowLedger?.forecast?.offer)return [];
  return controlled.map(id=>takeoverOffer(game.openingFlowLedger,game.state,id)).filter(Boolean);
}
function takeControl(flow,state,body){
  const f=flow.forecast,{playerId,followUp,retain=false,additional=false}=body;
  const offer=takeoverOffer(flow,state,playerId);
  if(!offer||offer.eventId!==body.eventId||offer.forecastSlot!==body.instanceId)
    throw Error('This Open Forecast choice is no longer available to take over.');
  if(typeof retain!=='boolean'||typeof additional!=='boolean'||(offer.followUps.length?!offer.followUps.includes(followUp):!!followUp))
    throw Error('Choose a different eligible Role from Parasol Lady.');
  const id='spotlight:'+require('node:crypto').randomUUID();
  const payment=require('./class-actor-spotlight').change(state,playerId,-1);
  const actorPatch=followUp?require('./class-actor-roles').replace(state,playerId,followUp,retain,id,additional):null;
  f.takeover={id,playerId,originalPlayerId:f.playerId,eventId:f.rollId,payment,actorPatch};
  f.playerId=playerId;
  return 'Steal the Spotlight · Open Forecast · '+state.players.find(p=>p.id===playerId).name+
    ' took control of the saved choice for 1 Spotlight.';
}
function describe(row){
  const def=definition(row);
  return {name:row.modifierId==='monotype-campaign'?'Monotype Campaign':def.name,rarity:def.frequency,detail:def.displayEffect};
}
function advance(flow,state,providers){
  if(!pending(flow)||flow.generation.status!=='complete')return false;
  const f=flow.forecast=structuredClone(flow.forecast);
  if(f.offer||f.playerId)throw Error('Finish Open Forecast before advancing.');
  if(f.settled){
    f.closed=true;
    delete f.restore;
    return false;
  }
  const owner=f.copyQueue?.[0]?.playerId||f.owners.find(id=>!f.decisions.some(d=>(d.takeover?.originalPlayerId??d.playerId)===id)&&liveSource(f,state,id)?.record);
  const slots=owner?flow.generation.instances.filter(row=>pool(flow,row,providers).length).map(row=>row.instanceId):[];
  if(!slots.length){
    if(!f.decisions.length)f.closed=true;
    else f.settled=true;
  }else{
    f.playerId=owner;
    f.slots=slots;
  }
  return !f.closed;
}
// The extra roll belongs to the rolling seat. Only the locked pair is public.
function luckyView(game,controlled){
  const flow=game.openingFlowLedger,f=flow?.forecast;
  if(!pending(flow)||!f.lucky||!controlled.includes(f.playerId))return null;
  return {playerId:f.playerId,gymKey:flow.gymKey,instanceId:f.offer.instanceId,first:describe(f.offer),
    reroll:f.lucky.reroll?describe(f.lucky.reroll):null};
}
function decideLucky(flow,state,row,body,providers,random){
  const f=flow.forecast;
  if(!f.lucky||f.offer?.instanceId!==row.instanceId)throw Error('This Open Forecast comparison is closed.');
  if(body.command==='forecast-lucky'){
    if(f.lucky.reroll)throw Error('Keep one of the two rolled Modifiers.');
    const options=pool(flow,row,providers).filter(o=>o.modifierId!==f.offer.modifierId);
    if(!options.length)throw Error('No other legal Modifier at this rarity.');
    const roll={playerId:f.playerId,id:JSON.stringify(['open-forecast',flow.gymKey,f.playerId,body.requestId])};
    const spent=lucky.spendWheel(state,roll);
    f.lucky.reroll=draw(options,random);
    state.luckyBreakWheelUses=spent.luckyBreakWheelUses;
    return 'Lucky Break compared two possible Open Forecast replacements.';
  }
  if(body.command==='forecast-pass-lucky'){
    if(f.lucky.reroll)throw Error('Keep one of the two rolled Modifiers.');
  }else{
    if(!f.lucky.reroll)throw Error('Use Lucky Break before choosing a reroll.');
    if(body.command==='forecast-reroll')Object.assign(f.offer,f.lucky.reroll);
  }
  delete f.lucky;
  return 'Open Forecast locked '+describe(f.offer).name+' as the alternative to '+describe(row).name+'.';
}
function view(flow){
  if(!pending(flow)||!flow.forecast.playerId&&!flow.forecast.settled)return null;
  const f=flow.forecast;
  const slots=flow.generation.instances.filter(row=>f.slots?.includes(row.instanceId))
    .map(row=>({instanceId:row.instanceId,...describe(row)}));
  return {playerId:f.playerId,slots,canReopen:!!f.restore,settled:!!f.settled,
    ...(f.playerId&&f.copyQueue?.length?{copyModes:f.copyQueue[0].choices.map(c=>c.mode)}:{}),
    ...(f.lucky?{awaitingLock:true}:{}),
    last:f.decisions.at(-1)?.name,offer:f.offer&&!f.lucky?{...describe(f.offer),instanceId:f.offer.instanceId}:null};
}
function act(flow,state,body,providers,random,now,game){
  if(!pending(flow)||flow.generation.status!=='complete')throw Error('Open Forecast is unavailable.');
  const f=flow.forecast=structuredClone(flow.forecast);
  if(body.command==='forecast-reopen'){
    if(!f.restore||f.offer)throw Error('No settled Open Forecast choice to reopen.');
    const {offer,instances,context,campaign,copyQueue}=f.restore;
    const last=f.decisions.pop();
    if(last.takeover)f.takeover=last.takeover;
    flow.generation={...flow.generation,instances,context,campaign};
    Object.assign(f,{playerId:last.playerId,offer,slots:[offer.instanceId],settled:false,copyQueue});
    delete f.restore;
    return 'Reopened Open Forecast with its saved replacement.';
  }
  if(body.command==='forecast-steal')return takeControl(flow,state,body);
  const prompt=f.copyQueue?.[0],held=liveSource(f,state,f.playerId);
  if(!body.playerId||body.playerId!==f.playerId||!(f.takeover||prompt||held?.record))throw Error('Wait for the current Open Forecast owner.');
  if(body.command==='forecast-copy-pass'&&prompt&&!f.offer){
    f.copyQueue=f.copyQueue.slice(1);
    delete f.playerId;delete f.slots;
    advance(flow,state,providers);
    return 'Passed on copying Open Forecast.';
  }
  const row=flow.generation.instances.find(i=>i.instanceId===body.instanceId);
  if(!row||!f.slots.includes(row.instanceId))throw Error('Choose an eligible rolled Modifier slot.');
  if(luckyCommands.includes(body.command))return decideLucky(flow,state,row,body,providers,random);
  if(f.lucky)throw Error('Finish the Lucky Break decision before locking Open Forecast.');
  const mode=copyRolls[body.command];
  if(body.command==='forecast-roll'||mode){
    if(f.offer)throw Error('The replacement is already locked.');
    const copy=prompt?.choices.find(c=>c.mode===mode);
    if((prompt||mode)&&(!copy||!copies(game,f.playerId,copy.originalPlayerId,copy.eventId)
      .some(c=>c.mode===mode&&c.instanceId===copy.instanceId)))throw Error('This Open Forecast copy is unavailable.');
    const candidates=pool(flow,row,providers);
    if(!candidates.length)throw Error('No legal replacement at this rarity.');
    f.offer={...draw(candidates,random),instanceId:row.instanceId,...(copy?{copy}:held.roleId?{role:f.roles[f.playerId]}:{})};
    if(!copy&&!held.roleId&&!held.masterAbilityId)f.rollId=body.requestId;
    f.slots=[row.instanceId];
    delete f.restore;
    const prefix=copy?(mode==='support'?'Supporting Cast · ':'Quick Change · '):'';
    if(candidates.length>1&&lucky.availableForPlayer(state,f.playerId)){
      f.lucky={};
      return prefix+'Open Forecast rolled a possible replacement for '+describe(row).name+'.';
    }
    return prefix+'Open Forecast rolled '+describe(f.offer).name+' for '+describe(row).name+'.';
  }
  if(!f.offer||f.offer.instanceId!==row.instanceId||!['forecast-keep','forecast-replace'].includes(body.command))throw Error('Choose between the two saved Modifiers.');
  const {instances,context,campaign}=flow.generation;
  f.restore={instances,context,campaign,offer:f.offer,copyQueue:f.copyQueue};
  const swap=body.command==='forecast-replace';
  if(swap)flow.generation=replacement(flow,row,f.offer,providers,now);
  const name=describe(swap?f.offer:row).name;
  f.decisions.push({playerId:f.playerId,original:row.modifierId,offer:f.offer,swap,name,...(f.takeover?{takeover:f.takeover}:{})});
  // Correction restores the same chooser and pair without another interception.
  delete f.rollId;
  if(prompt)f.copyQueue=f.copyQueue.slice(1);
  else if(game&&!f.takeover&&!held.roleId&&!held.masterAbilityId){
    // Only a settled native choice can be copied. No roll or Class IDs
    // leave the opening ledger until the next owner actually rolls.
    f.copyQueue=flow.order.flatMap(playerId=>{
      if(f.owners.includes(playerId)||f.decisions.some(d=>d.playerId===playerId))return [];
      const choices=copies(game,playerId,f.playerId,body.requestId);
      return choices.length?[{playerId,choices}]:[];
    });
  }
  delete f.playerId;delete f.offer;delete f.slots;delete f.takeover;
  advance(flow,state,providers);
  return 'Open Forecast '+(swap?'selected ':'kept ')+name+'.';
}
function roleTurn(game,id){
  const flow=game.openingFlowLedger;
  return pending(flow)&&flow.forecast.playerId===id&&!!liveSource(flow.forecast,game.state,id)?.roleId;
}
module.exports={prepare,pending,luckyCommands,luckyView,takeovers,roleTurn,pool,draw,replacement,advance,view,act,commands};

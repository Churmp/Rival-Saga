'use strict';
const {randomUUID}=require('node:crypto');
const windows=require('./post-roll-window');
const route=require('./post-roll-route');
const gate=require('./class-screech-gate');
const momentum=require('./class-screech-momentum');
const team=require('./class-screech-team');
const grave=require('./class-double-grave-wheel');
const lifecycle=require('./interaction-situation-lifecycle');
const wheel=require('./screech-wheel-view');
const commands=['route-screech','route-improved-screech','route-screech-select','route-screech-owner'];
const choiceType='route-screech-choice';
function verify(game,event){
  const saved=game.rosterReceipts?.find(r=>r.screech?.id===event.id)?.screech;
  if(!saved||!team.equal(saved.teamRoll,event.payload.teamRoll)||saved.teamRoll?.replacementId!==event.payload.formatReplacementId||event.payload.tokenId!=='screech'||saved.playerId!==event.actorPlayerId||saved.actionId!==event.payload.routeActionId||saved.graveSpinId!==event.payload.graveSpinId||saved.momentumSpinId!==event.payload.momentumSpinId||saved.rollId!==event.payload.victoryRoadRollId||
    saved.optionIndex!==event.payload.optionIndex||saved.spinStage!==event.payload.spinStage||saved.improved!==event.payload.improved||!game.postRollReplay?.[saved.key])throw Error('Restore the original Screech declaration.');
  return saved;
}
function residents(game,value){
  const current=value.result.revisions.find(r=>r.revisionNumber===value.revision);
  return require('./versions/next-action-phase/implementation/route-encounter-engine').getEligibleRouteResidents(value.routes,{
    ...value.identity,playerId:value.ownerPlayerId,ownedPokemon:require('./random-acquisition-pool').owned(game.state,value.ownerPlayerId),
    excludeResidentIds:[current.residentId]}).filter(r=>(r.encounterWeight??1)>0);
}
function offers(game,playerId,copy=false){
  const s=game.state;
  const blocked=(s.interactionEvents||[]).some(lifecycle.isBlocking);
  if(!copy&&!require('./class-ability-source').forAbility(s,playerId,'guitarist.screech')?.record)return [];
  const left=wheel.allowance(s,playerId);
  if(!require('./class-ability-source').forAbility(s,playerId,'guitarist.improved-screech')?.record)left.improved=0;
  if(left.ordinary<=0)return [];
  if(blocked)return team.offers(game,playerId,left.improved>0,true);
  if(grave.pending(game).length)return grave.offers(game,playerId,left.improved>0,copy);
  const pending=new Set((s.v2?.routeEncounterBySeriesId?.[s.series]?.routes||[]).flatMap(r=>(r.encounterResults||[]).filter(v=>v.status==='unresolved').map(v=>v.resultId)));
  const rows=gate.offers(game,playerId,left.improved>0);
  rows.push(...team.offers(game,playerId,left.improved>0,false));
  rows.push(...momentum.offers(game,playerId,left.improved>0));
  for(const record of s.v2?.actionPhaseBySeriesId?.[s.series]?.actions||[]){
    if(!pending.has(record.resultId)||Number(record.gym)!==Number(s.gym))continue;
    try{
      const actionId=record.actionId,value=route.read(game,{kind:'route',actionId});
      if(value.routes.encounterContext.phase!=='action'||!route.canReroll(game,value,value.ownerPlayerId))continue;
      const win=game.postRollWindows?.find(w=>w.source.kind==='route'&&w.source.actionId===actionId);
      if(win&&(win.status!=='decision'||win.revision!==value.revision))continue;
      if(value.ownerPlayerId!==playerId){
        const charges=require('./payday-costs').quote(s,{affectedPlayerId:value.ownerPlayerId,payerId:playerId});
        if(charges.reduce((total,c)=>total+c.amount,0)>require('./cash-income').available(Number(s.players.find(p=>p.id===playerId).balance||0)))continue;
      }
      if(residents(game,value).length||require('./infestation-runtime').active(s,value.ownerPlayerId).length)
        rows.push({playerId,actionId,revision:value.revision,trainer:s.players.find(p=>p.id===value.ownerPlayerId)?.name,improved:left.improved>0});
    }catch{/* Stale or ineligible encounters have no declaration. */}
  }
  return rows;
}
// A shortlist is not a replacement. Only the final native decision records
// the revised window, even when the roll owner made the last selection.
function copyOffer(game,playerId,log){
  const s=game.state;
  const d=game.undoFoundation?.decisions?.findLast(d=>d.id===log.id&&d.status==='available');
  const win=d?.postRollPrivate?.after;
  if(win?.status!=='decision'||win.series!==s.series||Number(win.gym)!==Number(s.gym)||
    !team.equal(win,game.postRollWindows?.find(w=>w.id===win.id)))return;
  const child=s.interactionEvents.find(e=>e.id===log.linkedEventId&&e.sourceType===choiceType&&e.status==='resolved');
  const root=child&&s.interactionEvents.find(e=>e.id===child.payload.parentId);
  if(root?.resolution!=='resolved'||root.phase!==require('./provisional-declaration-runtime').phaseFor(s)||
    root.actorPlayerId===playerId||win.resolvedEffects.at(-1)?.effectId!==root.id)return;
  let use;
  try{use=verify(game,root);}catch{return;}
  if(use.copy||use.role||use.revision+1!==win.revision)return;
  const open=s.liveTable?.currentPendingEventId;
  if(open&&open!==use.teamRoll?.replacementId)return;
  const fee=win.ownerPlayerId===playerId?0:require('./payday-costs').quote(s,{
    affectedPlayerId:win.ownerPlayerId,payerId:playerId}).reduce((sum,c)=>sum+c.amount,0);
  const rolls=offers(game,playerId,true).filter(r=>r.revision===win.revision&&team.equal(r.teamRoll,use.teamRoll)&&
    r.graveSpinId===use.graveSpinId&&r.actionId===use.actionId&&r.rollId===use.rollId&&
    r.momentumSpinId===use.momentumSpinId&&r.spinStage===use.spinStage);
  if(rolls.length)return {originalPlayerId:root.actorPlayerId,rolls,fee};
}
function results(game,use){
  const draws=game.postRollReplay[use.key];
  return use.original?[use.original,...draws]:draws;
}
function view(game,playerId){
  const child=game.state.interactionEvents?.find(e=>e.sourceType===choiceType&&e.status==='open'&&e.actorPlayerId===playerId);
  if(!child)return offers(game,playerId);
  const root=game.state.interactionEvents.find(e=>e.id===child.payload.parentId),saved=verify(game,root);
  const options=results(game,saved),indices=child.payload.shortlist||options.map((_,i)=>i);
  return [{playerId,teamRoll:saved.teamRoll,actionId:saved.actionId,graveSpinId:saved.graveSpinId,momentumSpinId:saved.momentumSpinId,rollId:saved.rollId,spinStage:saved.spinStage,optionIndex:saved.optionIndex,revision:saved.revision,eventId:root.id,owner:!!child.payload.shortlist,includesOriginal:!!saved.original,improved:saved.improved,
    options:indices.map(index=>({index,name:options[index].name}))}];
}
function resolve(game,state,event){
  const saved=verify(game,event),spin=saved.momentumSpinId;
  const value=saved.teamRoll?team.read(game,saved.teamRoll):saved.graveSpinId?grave.read(game,grave.ref(saved.graveSpinId)):spin?momentum.read(game,spin,true):saved.rollId?gate.read(game,{kind:'victory-road',stage:saved.spinStage||'gate',rollId:saved.rollId},saved.optionIndex):route.read(game,{kind:'route',actionId:saved.actionId});
  if(saved.revision!==value.revision)throw Error('The source roll has changed.');
  const hazard=saved.actionId && game.postRollReplay[saved.key].find(option=>option.hazardReplay);
  if(hazard){
    const opened=windows.open({...game,state},{kind:'route',actionId:saved.actionId});
    const windowId=opened.window.id;
    const pending=windows.begin(opened.game,windowId,value.ownerPlayerId,event.id).game;
    const settled=windows.finish(pending,windowId,event.id,'resolved',{...hazard,sourceKind:'screech'}).game;
    if(state===game.state){
      event.payload.postRollWindowId=windowId;
      game.postRollWindows=settled.postRollWindows;
      if(settled.cartographerReplay)game.cartographerReplay=settled.cartographerReplay;
    }
    Object.assign(state,settled.state);
    return {result:'resolved',reason:'Screech rolled Infestation. The Route encounter was lost.',statusIds:[hazard.hazardReplay.hazardId]};
  }
  const child={id:event.id+':choice',sourceType:choiceType,title:saved.teamRoll?team.label(saved.teamRoll)+(saved.improved?' · Choose two results':' · Choose one result'):saved.graveSpinId?(saved.improved?'Choose two Curses':'Choose a Curse'):spin?(saved.improved?'Choose two Momentum rewards':'Choose a Momentum reward'):saved.spinStage?(saved.improved?'Choose two Victory Road rewards':'Choose a Victory Road reward'):saved.rollId?(saved.original?'Choose two Victory Road Gates':'Choose a Victory Road Gate'):'Choose a Route encounter',message:'Choose the replacement result.',
    actorPlayerId:saved.playerId,status:'open',series:event.series,gym:event.gym,phase:event.phase,createdAt:event.createdAt,
    eligiblePlayerIds:[],responses:[],transactions:[],promptResolutions:{},promptPriority:{},
    payload:{parentId:event.id,...(saved.teamRoll?{teamChoice:true,...(saved.teamRoll.replacementId?{formatReplacementId:saved.teamRoll.replacementId}:{})}:saved.graveSpinId?{graveChoice:true}:spin?{momentumChoice:true}:saved.rollId?{gateChoice:true}:{}),requiredChoice:true,responsesAllowed:false}};
  if(saved.teamRoll){
    const priority=require('./referee-priority');
    Object.assign(child,{eventOrder:0,responseTypes:[]});
    priority.ensureInteractionPromptPriority(child,priority.currentInteractionPromptStep(child),state);
  }
  lifecycle.syncActivity(child,{status:'awaitingRequiredChoice',actingPlayerId:saved.playerId,requiredAction:child.message});
  state.interactionEvents.push(child);state.liveTable.currentPendingEventId=child.id;
  return {result:'resolved',reason:saved.original?'The Guitarist chooses from the original result and the rerolls.':'The Guitarist may choose from three replacement results.',statusIds:[]};
}
function execute(game,userId,input,now,copy){
  const {playerId,teamRoll,actionId,rollId,graveSpinId,momentumSpinId:spin,spinStage,optionIndex,eventId,revision,command,indices,requestId}=input;
  const fail=(error,status=409)=>({ok:false,status,error});
  if(!userId||!require('./room-authority').controlledTrainerIds(game,userId).includes(playerId))return fail('Only the acting Trainer can choose.',403);
  if(typeof requestId!=='string'||!requestId.trim()||requestId.length>160)return fail('A request identity is required.',400);
  if(teamRoll!==undefined&&(!teamRoll||!['format-replacement','battle-draft'].includes(teamRoll.kind)))return fail('Choose a supported Team Building roll.',400);
  const refs=[...(teamRoll?[teamRoll.kind]:[]),rollId,actionId,spin,graveSpinId].filter(id=>id!==undefined);
  if(refs.length!==1||typeof refs[0]!=='string'||!refs[0])return fail('Choose one pending roll.',400);
  if(optionIndex!==undefined&&(!rollId||spinStage!==undefined&&spinStage!=='pokemon'||!Number.isSafeInteger(optionIndex)||optionIndex<0))return fail('Select a valid wheel slot.',400);
  if(spinStage!==undefined&&(!rollId||!['slice','candy','token-draft','pokemon'].includes(spinStage)))return fail('Choose a supported reward wheel.',400);
  const fingerprint=JSON.stringify([command,playerId,actionId,eventId,revision,indices,...(teamRoll?[teamRoll]:[]),...(graveSpinId?['grave',graveSpinId]:[]),...(spin?['momentum',spin]:[]),...(rollId?[rollId]:[]),...(spinStage?[spinStage]:[]),...(optionIndex!==undefined?[optionIndex]:[])]),prior=game.rosterReceipts?.find(r=>r.id===requestId&&r.userId===userId);
  if(prior)return prior.fingerprint===fingerprint?{ok:true,duplicate:true,game}:fail('Request already used.');
  if(!Number.isInteger(input.expectedVersion)||game.version!==input.expectedVersion)return fail('Refresh before choosing.');
  try{
    let next=structuredClone(game),s=next.state,rootId=eventId,label,windowId,saved,award,rerollEventId;
    const ref=teamRoll|| (graveSpinId?grave.ref(graveSpinId):spin?momentum.ref(spin):rollId?{kind:'victory-road',stage:spinStage||'gate',rollId}:{kind:'route',actionId});
    const value=teamRoll?team.read(next,teamRoll):graveSpinId?grave.read(next,ref):spin?momentum.read(next,spin,!commands.slice(0,2).includes(command)):rollId?gate.read(next,ref,optionIndex):route.read(next,ref);
    if(value.revision!==revision)throw Error('The source roll has changed.');
    if(commands.slice(0,2).includes(command)){
      const offer=offers(next,playerId,!!copy).find(r=>team.equal(r.teamRoll,teamRoll)&&r.actionId===actionId&&r.graveSpinId===graveSpinId&&r.momentumSpinId===spin&&r.rollId===rollId&&r.spinStage===spinStage&&r.optionIndex===optionIndex),improved=command===commands[1];
      if(!offer||improved&&!offer.improved)throw Error('No eligible Screech use on this roll.');
      rootId='screech:'+randomUUID();
      const uses=s.interactionEvents.filter(e=>team.equal(e.payload?.teamRoll,teamRoll)&&e.payload?.graveSpinId===graveSpinId&&e.payload?.momentumSpinId===spin&&e.payload?.routeActionId===actionId&&e.payload?.victoryRoadRollId===rollId&&e.payload?.classAbility==='screech').length;
      const distinct=rollId&&!spinStage&&improved;
      const key=JSON.stringify(['screech',value.identity,revision,playerId,uses,...(optionIndex!==undefined?[optionIndex,spinStage==='pokemon'?value.roll.pokemonBatch:value.roll.personalGateIds]:[]),...(distinct?['distinct-gates']:[])]),pool=teamRoll||rollId||spin||graveSpinId?null:residents(next,value);
      const cache=next.postRollReplay||={};
      if(!cache[key] && pool){
        const draws=[];
        for(let i=0;i<3;i++){
          const draw=require('./infestation-runtime').draw(s,value.ownerPlayerId,pool,randomUUID());
          if(draw.kind==='infestation'){
            draws.push({hazardReplay:{hazardId:draw.id,theftCategory:draw.category},name:'Infestation'});
            break;
          }
          draws.push({residentId:draw.id,name:pool.find(r=>r.residentId===draw.id).displayName});
        }
        cache[key]=draws;
      }
      cache[key]??=distinct?gate.distinctGates(next,value):Array.from({length:3},()=>{
        if(teamRoll)return team.draw(next,ref,value);
        if(graveSpinId)return grave.describe(grave.drawId());
        if(spin)return momentum.draw();
        return gate.draw(next,value);
      });
      const payment=playerId!==value.ownerPlayerId&&require('./payday-costs').commit(next,{affectedPlayerId:value.ownerPlayerId,payerId:playerId,sourceEffectId:rootId,paymentId:rootId},now);
      saved={id:rootId,key,teamRoll,graveSpinId,...(teamRoll&&improved?{original:team.original(ref,value,playerId)}:graveSpinId&&improved?{original:grave.describe(value.spin.result)}:spin&&improved?{original:momentum.describe(value.spin.draw)}:rollId&&improved?{original:gate.original(next,value.roll,ref.stage,optionIndex)}:{}),improved,actionId,rollId,momentumSpinId:spin,spinStage,optionIndex,playerId,revision,paymentId:payment?.id||''};
      label=improved?'Improved Screech':'Screech';
      if(copy){
        saved.copy=copy;
        label+=' · '+(copy.mode==='support'?'Supporting Cast':'Quick Change');
      }else if(require('./class-ability-source').forAbility(s,playerId,'guitarist.screech')?.roleId)saved.role=true;
      require('./perk-referee-declaration').publishInSourceWindow(next,{playerId,activityId:rootId},null,{
        title:label,sourceType:'class-activation',tokenId:'screech',tokenName:'Screech',payload:{classAbility:'screech',...(teamRoll?{teamRoll,...(teamRoll.replacementId?{formatReplacementId:teamRoll.replacementId}:{})}:graveSpinId?{graveSpinId}:spin?{momentumSpinId:spin}:rollId?{victoryRoadRollId:rollId,...(optionIndex!==undefined?{optionIndex}:{}),...(spinStage?{spinStage}:{})}:{routeActionId:actionId}),improved},
        message:teamRoll?'Respond before the '+team.label(ref)+' is rerolled.':graveSpinId?'Respond before the Double Grave roll is replaced.':spin?'Respond before the Momentum Wheel is rerolled.':spinStage?'Respond before the reward wheel is rerolled.':rollId?'Respond before the Victory Road Gate is rerolled.':'Respond before the Route encounter is rerolled.',sourceOwnsUndo:true},now);
    }else{
      const child=s.interactionEvents.find(e=>e.id===eventId+':choice'&&e.status==='open'&&e.sourceType===choiceType);
      const root=s.interactionEvents.find(e=>e.id===eventId);
      if(!child||child.actorPlayerId!==playerId||root?.resolution!=='resolved')throw Error('This choice is unavailable.');
      const use=verify(next,root),owner=!!child.payload.shortlist;
      if(!team.equal(use.teamRoll,teamRoll)||use.actionId!==actionId||use.graveSpinId!==graveSpinId||use.momentumSpinId!==spin||use.rollId!==rollId||use.spinStage!==spinStage||use.optionIndex!==optionIndex||use.revision!==revision||owner!==(command===commands[3]))throw Error('Refresh the current choice.');
      const pair=!!use.original;
      const shortlist=use.improved&&!owner&&!pair,options=results(next,use);
      if(!Array.isArray(indices)||indices.length!==(pair?Math.min(2,options.length):shortlist?2:1)||new Set(indices).size!==indices.length||
        !indices.every(i=>Number.isInteger(i)&&(child.payload.shortlist?child.payload.shortlist.includes(i):i>=0&&i<options.length)))throw Error('Choose the required results.');
      if(shortlist){
        child.payload.shortlist=indices.slice();child.actorPlayerId=value.ownerPlayerId;child.situation.actingPlayerId=value.ownerPlayerId;
        label=spinStage?'Selected two rewards for the placement owner':rollId?'Selected two Gates for the placement owner':'Selected two encounters for the roll owner';
      }else{
        const chosen=options[indices[0]];
        if(chosen.residentId&&!residents(next,value).some(r=>r.residentId===chosen.residentId))throw Error('Restore the selected encounter first.');
        child.status='resolved';lifecycle.syncActivity(child,{status:'resolved',mutationState:'completed'},{now});
        if(s.liveTable.currentPendingEventId===child.id)s.liveTable.currentPendingEventId=teamRoll?.replacementId||'';
        const opened=windows.open(next,ref);windowId=opened.window.id;
        next=windows.begin(opened.game,windowId,value.ownerPlayerId,eventId).game;
        next=windows.finish(next,windowId,eventId,'resolved',{...chosen,optionIndex,sourceKind:'screech',
          ...((teamRoll||graveSpinId)&&pair?{additional:options[indices[1]].result}:{})}).game;
        if(rollId)rerollEventId=next.victoryRoad.events.at(-1).id;
        if(teamRoll){
          label=(pair?'Improved Screech retained two results':'Screech replaced the result')+' · '+team.label(ref);
        }else if(graveSpinId){
          award={before:value.spin,after:structuredClone(next.doubleGraveSpins.find(row=>row.id===graveSpinId))};
          label=(pair?'Improved Screech':'Screech')+' · Double Grave · Roll '+(value.spin.position+1);
        }else if(spin){
          const second=pair?options[indices[1]]:null;
          award=momentum.capture(next,value,second,eventId,now);
          label=(pair?'Improved Screech':'Screech')+' · Momentum Wheel · '+chosen.name+(second?' + '+second.name:'');
        }else if(pair&&indices.length===2){
          const second=options[indices[1]];
          award=gate.addAward(next,value,second,eventId,now);
          label=optionIndex===undefined?'Improved Screech selected '+chosen.name+' and '+second.name:
            'Replaced personal Gate '+(optionIndex+1)+' with '+chosen.name+' and granted entry to '+second.name;
        }else label='Screech replaced the '+(spinStage?'reward':rollId?'Gate':'Route encounter')+' with '+chosen.name;
      }
      if(spinStage==='candy'||spinStage==='token-draft')label=(pair?'Improved Screech retained two batches for ':'Screech replaced the batch for ')+(spinStage==='candy'?'Candy Jar':'the Token offers');
      if(spinStage==='pokemon')label=pair?'Improved Screech retained two Pokémon results.':'Screech replaced the Pokémon result.';
      const mirror=next.activity?.findIndex(e=>e.id===child.id);
      if(mirror>=0)next.activity[mirror]=structuredClone(child);
      rootId=child.id;
    }
    (next.rosterReceipts||=[]).push({id:requestId,userId,fingerprint,...(saved?{screech:saved}:{})});
    const entry={id:randomUUID(),linkedEventId:rootId,playerIds:[playerId],type:'route-screech',item:label,action:'class',category:'classes',timestamp:now,undoable:true};
    (next.state.log||=[]).unshift(entry);
    const d=require('./referee-resolution-undo').capture(game,next,entry);
    if(copy)d.quickChange=copy;
    if(windowId)d.postRollPrivate={id:windowId,before:game.postRollWindows?.find(w=>w.id===windowId),after:structuredClone(next.postRollWindows.find(w=>w.id===windowId))};
    if(windowId&&teamRoll)Object.assign(d.postRollPrivate,team.capture(ref,game,next));
    if(windowId&&graveSpinId)d.postRollPrivate.grave=award;
    if(windowId&&spin)d.postRollPrivate.momentum=award;
    if(windowId&&rollId){
      d.postRollPrivate.victoryRoad={rollId,before:structuredClone(value.roll),after:structuredClone(next.victoryRoad.rolls.find(r=>r.id===rollId))};
      d.postRollPrivate.gateEventId=rerollEventId;
      if(award)d.postRollPrivate.screechAward=award;
    }
    (next.undoFoundation||={decisions:[],requests:[],receipts:[]}).decisions.push(d);
    next.version++;next.updatedAt=now;return {ok:true,game:next};
  }catch(error){return fail(error.message);}
}
module.exports={commands,view,resolve,verify,execute,copyOffer};

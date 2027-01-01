'use strict';

const classes=require('./class-ability-source');
const teams=require('./team-rule-context');
const effects=require('./token-control-effects');
const {ruleOptions}=require('./server-team-rules');
const development=require('./perk-party-levels');
const {teambuilderDataKey}=require('./pokemon-identity');
const catalog=require('./pokemon-build-data');
const type='fairy-tale-transformation';
const name='Fairy Tale Transformation';

function silences(state,id){
  return teams.pokemonStatuses(state,id,effects,ruleOptions(state))
    .filter(status=>status.type==='curse-silencing');
}

// Only inspect applications from the resolving command. A new owner or a
// matching species entering an existing global Curse is not a new application.
function applications(before,after,resolvedStatusIds){
  const resolved=new Set(resolvedStatusIds);
  const targets=new Set();
  for(const status of after.lingeringStatuses||[]){
    if(!resolved.has(status.id)||status.type!=='curse-silencing')continue;
    for(const id of status.affectedRosterInstanceIds||status.payload?.affectedRosterInstanceIds||[])targets.add(id);
  }
  const rows=[];
  for(const pokemonId of targets){
    const pokemon=after.pokemonRecords.find(p=>p.id===pokemonId);
    if(!pokemon||!teams.activeRoster(after,pokemon.trainerId).includes(pokemon)||pokemon.rental)continue;
    const playerId=pokemon.trainerId;
    const source=classes.forAbility(after,playerId,'fairy-tale-girl.'+type);
    if(!source?.record)continue;
    const previous=silences(before,pokemonId);
    for(const status of silences(after,pokemonId)){
      if(!resolved.has(status.id)||previous.some(old=>old.id===status.id))continue;
      rows.push({playerId,pokemonId,classInstanceId:source.instanceId,statusId:status.id,alreadySilenced:previous.length>0,
        ...(source.roleId?{roleId:source.roleId,roleOrigin:source.record.actorRoles.current.origin}:{})});
      // Several simultaneous Silences still produce only one transition for this Pokémon.
      break;
    }
  }
  return rows;
}

// Keep the printed type/suffix conditions independent of the source pool.
function matchingChoices(pool){
  return {
    moves:pool.moves.filter(m=>['Normal','Fairy'].includes(catalog.moves[teambuilderDataKey(m.name)]?.type)).map(m=>m.name).sort(),
    abilities:pool.abilities.filter(a=>/(ate|ize)$/i.test(a.name)).map(a=>a.name).sort()
  };
}

// The caller supplies the server-owned pending application and allowed pool.
// Return a single reversible change for both grants, never a partial reward.
function grant(state,application,choice,pool,now){
  const {playerId,pokemonId,classInstanceId,statusId}=application;
  const pokemon=teams.activeRoster(state,playerId).find(p=>p.id===pokemonId&&!p.rental);
  const source=classes.forAbility(state,playerId,'fairy-tale-girl.'+type);
  if(!pokemon||!source?.record||source.instanceId!==classInstanceId||
    !silences(state,pokemonId).some(status=>status.id===statusId))throw Error('The Silencing application changed.');
  const allowed=matchingChoices(pool);
  if(!allowed.moves.includes(choice.move)||!allowed.abilities.includes(choice.ability))throw Error('Choose a legal move and Ability for Fairy Tale Transformation.');
  const id=JSON.stringify([type,statusId,pokemonId]);
  if(pokemon.effectBuffs?.some(buff=>buff.sourceEffectId===id))throw Error('This Transformation was already granted.');
  const base={sourceType:type,sourceName:name,sourceLabel:name,sourceEffectId:id,sourcePlayerId:playerId,
    ...(application.roleId?{roleId:application.roleId,roleOrigin:application.roleOrigin}:{}),
    classInstanceId,pokemonRecordId:pokemonId,series:state.series,gym:Number(state.gym),createdAt:now,
    duration:'permanent',status:'active',clearable:true};
  const changes=[{pokemonId,hadBuffs:Array.isArray(pokemon.effectBuffs),remove:[],add:[
    {...base,id:id+':move',label:name+' · '+choice.move,type:'moveGrant',mode:'specific-moves',moveNames:[choice.move]},
    {...base,id:id+':ability',label:name+' · '+choice.ability,type:'abilityGrant',abilityName:choice.ability}
  ]}];
  return {state:development.apply(state,changes),changes};
}

const vow='vow-of-silence';
const vowId='fairy-tale-girl.'+vow;
const decisions=g=>g.undoFoundation?.decisions||[];
const live=d=>d.status!=='undone';
const roots=g=>decisions(g).filter(d=>live(d)&&d.type==='undoFairySilence');
const isRoot=e=>e?.sourceType==='class-activation'&&[vow,'silencing-aura','curtain-call'].includes(e.payload?.classAbility);
function declaration(game,id){
  return roots(game).find(d=>d.activityId===id);
}
function copyOffer(game,playerId,actor,event,steal){
  const d=verify(game,event);
  if(d.quickChange||d.takeover||d.status!=='available')return;
  const s=game.state;
  const state=steal?{...s,interactionEvents:s.interactionEvents.filter(e=>e.id!==event.id)}:s;
  if(require('./provisional-declaration-runtime').blockingActivity(state))return;
  if(d.auraId)return require('./class-silencing-aura').copyOffer(game,playerId,d,steal);
  // The existing performance adapter handles completed Vows.
  const roster=steal&&view({...game,state},playerId,actor)?.roster;
  if(roster?.length)return {roster};
}
function checkTarget(offer,c){
  if(!offer||c.dirtyTricks||c.pokemonIds!==undefined||c.targetPokemonIds!==undefined||c.pokemonId!==undefined||
    c.auraId!==undefined||c.performance!==undefined||c.targetPlayerId!==undefined||
    (offer.roster?!offer.roster.some(p=>p.id===c.targetPokemonId):offer.pokemonId!==c.targetPokemonId)||
    (offer.cost||0)!==(c.auraCost??0))throw Error('Confirm the legal Silence target and any costs.');
}
function takeover(game,root,source,offer,c,now,d){
  checkTarget(offer,c);
  const mon=teams.findPokemon(game.state,c.targetPokemonId);
  source.pokemonId=mon.id;
  source.targetPlayerId=root.targetPlayerId=mon.trainerId;
  Object.assign(root.payload,{targetPlayerId:mon.trainerId,targetPokemonId:mon.id,targetPokemonName:mon.name,speciesName:mon.name});
  root.message='Respond before Silencing resolves on '+mon.name+'.';
  if(!offer.roster)require('./class-silencing-aura').pay(game,d,c.playerId,offer,root.id,now);
}
function copyAura(game,c,offer,now){
  checkTarget(offer,c);
  const original=declaration(game,c.eventId);
  const next=structuredClone(game),id='silencing-aura:'+require('node:crypto').randomUUID();
  // A fresh declaration has its own undo and never reuses the original owner's choice.
  const auraId='copy:'+id;
  require('./class-silencing-aura').choose(next,{...c,auraId,activate:true},{...offer,auraId},id,now,original);
  next.updatedAt=now;next.version++;
  return next;
}
function verify(game,event){
  const origin=require('./referee-teleport').consumptionEventId(game,event);
  const p=event.payload;
  const original=p.classAbility==='curtain-call'?decisions(game).find(row=>live(row)&&row.curtain?.activityId===origin)?.curtain:
    roots(game).find(d=>d.activityId===origin&&(d.auraId?'silencing-aura':vow)===p.classAbility);
  const d=original?.takeover?{...original,...original.takeover}:original;
  const redirected=event.responses?.some(r=>{
    const receipt=game.refereeResponseResolutionReceipts?.[r.serverResolution?.requestId];
    return receipt?.identity===JSON.stringify([event.id,r.promptStepId,r.playerId])&&
      receipt.resolution?.smokescreenReplacementTargetId===p.targetPokemonId||
      require('./class-rookie-response').confirmedReplacement(game,event,r)?.replacementId===p.targetPokemonId;
  });
  if(!d||!isRoot(event)||d.playerId!==event.actorPlayerId||p.tokenId!=='silencing-curse'||
    !redirected&&(d.pokemonId!==p.targetPokemonId||p.targetPlayerId!==(d.targetPlayerId||d.playerId))||
    !teams.activeRoster(game.state,p.targetPlayerId).some(mon=>mon.id===p.targetPokemonId))throw Error('The original Vow target changed.');
  return d;
}

function capture(before,next,decision,ids){
  const rows=applications(before,next.state,ids).filter(row=>!row.alreadySilenced);
  if(rows.length)decision.fairyApplications=rows;
}
function pending(game,playerId){
  const s=game.state,source=classes.forAbility(s,playerId,'fairy-tale-girl.'+type);
  if(!source?.record)return [];
  const completed=new Set(decisions(game).filter(d=>live(d)&&d.type==='undoTransformation').map(d=>d.applicationKey));
  const result=[];
  for(const d of [...decisions(game),...Object.values(game.victoryRoad?.allInRecords||{})]){
    if(!live(d)||d.rollId&&d.status!=='completed')continue;
    for(const a of d.fairyApplications||[]){
      if(a.playerId!==playerId||a.classInstanceId!==source.instanceId)continue;
      const key=JSON.stringify([d.id||d.rollId,a.statusId,a.pokemonId]);
      if(completed.has(key))continue;
      const pokemon=teams.activeRoster(s,playerId).find(p=>p.id===a.pokemonId);
      if(pokemon&&silences(s,a.pokemonId).some(r=>r.id===a.statusId))result.push({key,pokemon,application:a,origin:d.id||d.rollId});
    }
  }
  return result;
}
function pool(s,pokemon){
  return require('./frontier-training-commands').options(s,pokemon,{reward:'silph'});
}
function vowRoster(s,playerId){
  return teams.activeRoster(s,playerId).filter(p=>!p.rental).map(p=>({id:p.id,name:p.nickname||p.name}));
}
function view(game,playerId,copySource){
  const s=game.state;
  const first=pending(game,playerId)[0];
  if(first)return {playerId,key:first.key,name:first.pokemon.name,...(first.application.roleId?{actorRole:true}:{}),...matchingChoices(pool(s,first.pokemon))};
  const aura=require('./class-silencing-aura').view(game,playerId);
  if(aura)return aura;
  if(!(copySource||classes.forAbility(s,playerId,vowId))?.record||!require('./class-venom-seal').windowOpen(s)||
    require('./provisional-declaration-runtime').blockingActivity(s)||
    roots(game).some(d=>!d.auraId&&[d.playerId,d.takeover?.playerId].includes(playerId)&&d.series===s.series&&Number(d.gym)===Number(s.gym)))return;
  const roster=vowRoster(s,playerId);
  if(roster.length)return {playerId,roster,...(!copySource&&classes.forAbility(s,playerId,vowId)?.roleId?{actorRole:true}:{})};
}
function execute(game,userId,c,now=new Date().toISOString(),copySource){
  const fail=(error,status=409)=>({ok:false,error,status});
  const {playerId,requestId,pokemonId,move,ability,key}=c;
  if(!userId||!require('./room-authority').controlledTrainerIds(game,userId).includes(playerId))return fail('Only the owner can choose.',403);
  const args=c.command===vow?[pokemonId]:c.command==='silencing-aura'?[c.auraId]:[key,move,ability];
  if(![requestId,...args].every(v=>typeof v==='string'&&v.length&&v.length<=1000))return fail('Incomplete choice.',400);
  const fingerprint=JSON.stringify([c.command,playerId,pokemonId,key,move,ability,...(c.command==='silencing-aura'?[c.auraId,c.activate,...(c.auraCost===undefined?[]:[c.auraCost])]:[])]);
  const prior=game.playerTeamReceipts?.find(r=>r.userId===userId&&r.requestId===requestId);
  if(prior)return prior.fingerprint===fingerprint?{ok:true,game,duplicate:true}:fail('Request already used.');
  if(c.expectedVersion!==game.version)return fail('Refresh before choosing.');
  try{
    const offer=view(game,playerId,copySource);
    const id=c.command+':'+require('node:crypto').randomUUID();
    const next=structuredClone(game),s=next.state;
    if(c.command==='silencing-aura'){
      require('./class-silencing-aura').choose(next,c,offer,id,now);
    }else if(c.command===vow){
      if(!offer?.roster?.some(p=>p.id===pokemonId))return fail('Choose your own Active Roster Pokémon during Team Building.');
      const target=teams.activeRoster(s,playerId).find(p=>p.id===pokemonId);
      require('./perk-referee-declaration').publishInSourceWindow(next,{playerId,activityId:id},target,{
        title:'Vow of Silence',tokenId:'silencing-curse',tokenName:'Silencing',logType:vow,undoType:'undoFairySilence',
        sourceType:'class-activation',payload:{classAbility:vow}},now);
      const d=decisions(next).at(-1);
      d.pokemonId=pokemonId;
      if(!copySource)require('./class-actor-roles').commit(game,next,playerId,vowId,d);
    }else{
      if(c.command!==type||!offer?.key||key!==offer.key)return fail('This Transformation is no longer pending.');
      const first=pending(game,playerId)[0];
      const result=grant(s,first.application,c,pool(s,first.pokemon),now);
      next.state=result.state;
      const d={id,type:'undoTransformation',status:'available',playerId,applicationKey:key,origin:first.origin,
        changes:result.changes,series:s.series,gym:s.gym,phaseState:structuredClone(s.phaseState)};
      d.previousSets=require('./fairy-vow-undo').draftSelections(s,playerId,first.pokemon.id);
      (next.undoFoundation||={decisions:[],requests:[],receipts:[]}).decisions.push(d);
      require('./trainer-coin-progress').captureCustomizationChanges(next.state,d,result.changes,now);
      (next.state.log||=[]).unshift({id,action:'class',type,category:'classes',playerId,playerIds:[playerId],timestamp:now,undoable:true,
        item:(first.application.roleId?'Actor · ':'')+name+' · '+first.pokemon.name+' · '+move+' and '+ability});
      require('./perk-tax-collector').recordDevelopment(next,result.changes,d,now);
      require('./class-copy-customization').captureChanges(next,result.changes,now);
    }
    (next.playerTeamReceipts||=[]).push({requestId,userId,fingerprint});
    next.updatedAt=now;next.version++;
    return {ok:true,game:next};
  }catch(error){return fail(error.message);}
}
function reason(g,d){
  if(d.type==='undoFairySilence'){
    if(d.auraId&&!d.activityId)return '';
    const e=g.state.interactionEvents.find(r=>r.id===d.activityId);
    if(d.takeover)return 'Undo Steal the Spotlight first.';
    if(e?.status==='resolved'&&e.payload?.classAbility===vow)return require('./fairy-vow-undo').plan(g,d,e).reason;
    if(e?.status!=='open'||e.responses?.length)return 'Undo the responses and resolution first.';
    return require('./class-silencing-aura').paymentReason(g,d);
  }
  const team=g.state.battleTeams?.[g.state.series+':G'+g.state.gym]?.[d.playerId];
  if(team?.locked&&team.lockedSlots?.some(slot=>slot.pokemonRecordId===d.changes[0].pokemonId&&
    d.changes[0].add.some(b=>b.moveNames?.some(m=>slot.setSnapshot?.moves?.includes(m))||
      b.abilityName&&slot.setSnapshot?.ability===b.abilityName)))return 'Reopen the team before undoing equipped Transformation rewards.';
  try{development.apply(g.state,d.changes,true);return '';}catch(error){return error.message;}
}
function reverse(g,d,userId,now){
  if(d.type==='undoFairySilence'){
    const e=g.state.interactionEvents?.find(r=>r.id===d.activityId);
    if(e?.status==='resolved')require('./fairy-vow-undo').reverse(g,d,e,userId,now);
    require('./class-silencing-aura').reversePayment(g,d);
    if(d.activityId)require('./perk-referee-declaration').remove(g,d.activityId);
  }
  else{
    g.state=development.apply(g.state,d.changes,true);
    require('./fairy-vow-undo').clearLostAccess(g.state,d,now);
  }
}
// Source adapters only. Neither reading a draft nor scanning old development
// should manufacture a new response, and no private set goes into a prompt.
function auraBuff(buff){
  return !!buff?.id&&buff.sourceType!==type&&(!buff.status||buff.status==='active')&&
    ['Temporary Buff','Conditional Buff','Permanent Buff'].includes(effects.classifyBeneficialEffect(buff));
}
function auraTriggers(before,after,changes){
  const triggers=[];
  for(const change of changes){
    const record=teams.findPokemon(after,change.pokemonId);
    if(!record)continue;
    const old=teams.findPokemon(before,change.pokemonId);
    for(const addition of change.add||[]){
      const buff=record.effectBuffs?.find(b=>b.id===addition.id);
      if(!auraBuff(buff)||
        old?.effectBuffs?.some(b=>b.id===buff.id)||triggers.some(t=>t.buffId===buff.id&&t.pokemonId===record.id))continue;
      triggers.push({pokemonId:record.id,buffId:buff.id});
    }
  }
  return triggers;
}

function curtainContext(game,event,now){
  const playerId=event.actorPlayerId,s=game.state;
  if(event.payload?.tokenId!=='parting-shot'||event.status!=='open'||
    !classes.forAbility(s,playerId,'fairy-tale-girl.curtain-call')?.record)return;
  const prepared=require('./parting-shot-commands').preparedForResolution(game,event,now);
  if(!prepared.ok)return;
  const gate=require('./class-ancient-roar').gate(game,event.id,now);
  if(gate.error)return;
  const outgoingPokemonId=event.payload.targetPokemonIds[0];
  const ready=gate.selected?require('./parting-shot-authority').prepare(game,{
    playerId,outgoingPokemonId,incomingPokemonId:gate.selected},gate.set,now):prepared;
  if(!ready.ok)return;
  const incomingPokemonId=ready.team.lockedSlots[ready.slotIndex].pokemonRecordId;
  const curses=teams.pokemonStatuses(s,outgoingPokemonId,effects,ruleOptions(s)).filter(r=>r.isCurse)
    .map(r=>({id:r.id,retained:effects.curseRemovalRetainedIds(s,r).includes(outgoingPokemonId)}));
  return {playerId,outgoingPokemonId,incomingPokemonId,curses};
}
module.exports={declaration,copyOffer,takeover,copyAura,applications,matchingChoices,grant,vowRoster,view,execute,isRoot,verify,capture,reason,reverse,auraBuff,auraTriggers,curtainContext};

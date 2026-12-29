'use strict';
const roster=require('./team-rule-context');
const forms=require('./team-form-rules');
const {isTypePackageMoveGrant}=require('./team-access-rules');
const copiedStatusId=(copy,id)=>copy.id+':status:'+id;

// Copy development into independent records. Source receipts, owner entitlements
// and references used to undo the original grant stay with the original.
const developmentFields=['type','amount','label','mode','totalOnly','moveName','moveNames','standardMoveNames',
  'abilityName','abilityNames','clearable','transferable','stat','stats','statChanges'];
const lifetimeFields=['duration','durationGyms','series','gym','expiresAt','expiresAtPhase','expiresAtSeries','expiresAtGym','usesRemaining'];
function pickFields(record,keys){
  return Object.fromEntries(keys.filter(key=>Object.hasOwn(record,key)).map(key=>[key,structuredClone(record[key])]));
}
function snapshotCompositeAccess(state,buff,now){
  const options=require('./server-team-rules').ruleOptions(state);
  return roster.activeCompositeAccess(state,buff,effects,options,now).map(addition=>{
    const access=pickFields(addition,['moveNames','abilityNames',...lifetimeFields]);
    if(addition.sourceStatus){
      const status=addition.sourceStatus;
      access.sourceStatus={status:'active',...pickFields(status,['type',...lifetimeFields]),
        payload:pickFields(status.payload||{},['phaseScope','startsAfterGyms'])};
    }
    return access;
  });
}
function candidates(state,id){
  return roster.activeRoster(state,id).filter(p=>p.id&&!p.breederStatus?.status&&!p.dragonDenStatus?.status&&!p.silphCoStatus?.status);
}
function snapshot(state,{playerId,targetPlayerId,pokemonId,sourceId,classInstanceId},now,devolveStatuses=[]){
  const painter=state.players.find(p=>p.id===playerId);
  const source=candidates(state,targetPlayerId).find(p=>p.id===pokemonId);
  if(!painter||targetPlayerId===playerId||!sourceId||!source||state.pokemonRecords.filter(p=>p.id===pokemonId).length!==1)
    throw Error('Choose a Pokémon on the selected rival’s Active Roster.');
  const devolved=source.temporarySpeciesOverlay?.status==='active';
  const copy=require('./class-acquisition-pokemon').award(state,painter,{name:devolved ? source.currentSpecies||source.name : forms.committedSpecies(source),
    acquisitionId:'paint:'+sourceId,sourceEventId:sourceId,classInstanceId,ability:'paint',label:'Paint',now});
  // Initialize the same roster fields the browser hydrates on save so the
  // server can compare the complete copy when deciding whether undo is safe.
  const identity=require('./pokemon-identity');
  const catalog=forms.createCatalog(require('./pokemon-build-data'),{key:identity.teambuilderDataKey,
    apiName:identity.normalizePokemonApiName,displayName:String});
  const battleTier=copy.acquisitionTier, family=battleTier.replace(/-elite$/,'');
  Object.assign(copy,{sourceTier:family,acquisitionTier:family,temporarySpeciesOverlay:null,
    currentEvolutionStage:catalog.teambuilderEvolutionStageIndex(copy.name),evolutionLineId:catalog.teambuilderEvolutionLineId(copy.name),
    seriesEvolutionLockSpeciesId:'',seriesEvolutionLockSpeciesName:'',seriesEvolutionLockSeriesId:'',seriesEvolutionLockCreatedAt:'',
    facilityStatus:'',unavailableUntil:null,spriteUrl:'',chosenSpriteKey:'',routeEncounterMetadata:null,
    gameCornerMetadata:{tier:family,acquisitionFamily:family,battleTier,
      battleTierLabel:battleTier.split('-').map(part=>part[0].toUpperCase()+part.slice(1)).join(' '),displayName:copy.name}});
  copy.temporary=true;
  copy.paintedCopy={sourceId,series:state.series,gym:Number(state.gym),sourcePokemonId:source.id};
  if(require('./token-control-effects').isFusion(source))copy.paintedCopy.fusion=true;
  if(devolved)copy.temporarySpeciesOverlay=copyDevolveLayers(state,source,copy,devolveStatuses,now);
  if(require('./temporary-vending-rules').battleBlocked(state,source.id))copy.paintedCopy.redline=true;
  copy.buffs=structuredClone(source.buffs||[]);
  copy.nerfs=structuredClone(source.nerfs||[]);
  const grants=(source.effectBuffs||[]).filter(buff=>roster.grantIsActive(state,buff,Date.parse(now)));
  copy.effectBuffs=grants.map((buff,index)=>{
    const grant=pickFields(buff,developmentFields);
    if(isTypePackageMoveGrant(buff)){
      grant.sourceDefinitionId='type-package-training';
      grant.sourceName='Paint';
    }
    if(['fusion','inheritance'].includes(buff.type)){
      grant.addedAccess=snapshotCompositeAccess(state,buff,Date.parse(now));
      if(buff.donorSpecies)grant.donorSpecies=buff.donorSpecies;
    }
    if(['rage-candy-bar','arena-trap'].includes(buff.sourceDefinitionId) && buff.sourceStatusId){
      grant.sourceDefinitionId=buff.sourceDefinitionId;
      grant.sourceStatusId=copiedStatusId(copy,buff.sourceStatusId);
    }
    return {...grant,id:copy.id+':development:'+index,pokemonRecordId:copy.id,sourceType:'paint',sourceEffectId:sourceId,
      status:'active',duration:'gym',series:state.series,gym:Number(state.gym)};
  });
  // Arena Trap stores the already chosen move on its owner, bound to one
  // Pokémon and one trap. The Painter never inherits a pending choice.
  const traps=attachedStatuses(state,copy).filter(status=>status.type==='arena-trap');
  for(const move of state.players.find(p=>p.id===targetPlayerId)?.moveAccessGrants||[]){
    if(move.pokemonRecordId!==source.id || move.sourceDefinitionId!=='arena-trap' ||
        !roster.grantIsActive(state,move,Date.parse(now)) || !traps.some(s=>s.id===copiedStatusId(copy,move.sourceStatusId)))continue;
    copy.effectBuffs.push({...pickFields(move,developmentFields),id:copy.id+':move:'+move.id,type:'moveGrant',
      pokemonRecordId:copy.id,sourceType:'paint',sourceDefinitionId:'arena-trap',sourceStatusId:copiedStatusId(copy,move.sourceStatusId),
      sourceEffectId:sourceId,status:'active',duration:'gym',series:state.series,gym:Number(state.gym)});
  }
  return copy;
}
// Follow the original's recorded layers. A species-wide activation still has
// an exact restoration snapshot for each Pokémon it actually devolved.
function copyDevolveLayers(state,source,copy,statuses,now){
  const layers=[],seen=new Set();
  for(let overlay=source.temporarySpeciesOverlay;overlay;){
    const status=(state.lingeringStatuses||[]).find(s=>s.id===overlay.sourceStatusId && s.type==='curse-devolve');
    const saved=status?.payload?.restorationSnapshots?.find(row=>row.rosterInstanceId===source.id);
    if(!saved || status.status!=='active' || seen.has(status.id) || status.excludedRosterInstanceIds?.includes(source.id))
      throw Error('The selected Pokémon’s Devolve history must be resolved before Paint.');
    seen.add(status.id);
    layers.push({status,speciesName:overlay.speciesName});
    overlay=saved.originalTemporarySpeciesOverlay;
  }
  let previous=null;
  for(const {status,speciesName} of layers.reverse()){
    const id=copy.id+':devolve:'+statuses.length;
    statuses.push({...pickFields(status,lifetimeFields),id,type:'curse-devolve',name:'Devolve',isCurse:true,status:'active',
      targetPlayerId:copy.trainerId,targetPokemonId:copy.id,targetPokemonName:copy.name,phase:'action',
      sourceType:'paint',sourceEffectId:copy.paintedCopy.sourceId,applicationScope:'rosterInstance',affectedRosterInstanceIds:[copy.id],
      payload:{devolved:true,devolvedSpeciesName:speciesName,restorationSnapshots:[{rosterInstanceId:copy.id,
        originalSpeciesName:copy.name,originalName:copy.name,originalTemporarySpeciesOverlay:previous}]}});
    previous={status:'active',sourceStatusId:id,speciesName,originalSpeciesName:copy.name,createdAt:now};
  }
  return previous;
}
// Copy the rules used by Team Building and reactive protection.
// Undo and response receipts belong to the original effect.
const effects=require('./token-control-effects');
const copyableStatuses=new Set(['substitute-attached','graveyard-badge-hex','graveyard-move-seal','graveyard-ability-seal','graveyard-item-burial',
  'rage-candy-enhancement','buff-restrict-immune','instance-restrict','victory-road-safe-haven','victory-road-protective-custody',
  'arena-trap','victory-road-no-escape','devil-s-contract',
  ...Object.values(effects.STANDARD_CURSE_TYPES).map(row=>row.statusType)]);
const payloadFields=['blocksNextAffectingEffect','attachedToken','invertLevels','forcedItem','maxMoves','noEvs','noIvs','neutralNature','badgeRequirementIncrease','naturalAbilitiesOnly','cannotHoldItem',
  'restrictImmune','levelBonus','evCapBonus','compositeEnhancement','preventsBattleTeamSubmission','instanceSpecific','phaseScope','startsAfterGyms',
  'forcedTeamMember','mustBeBrought','teamSlotLock','curseImmune','clearableByClearSmog','noEscape','durationBoundary'];
function attachedStatuses(state,copy){
  const context=require('./server-team-rules').ruleOptions(state);
  const statuses=roster.pokemonStatuses(state,copy.paintedCopy.sourcePokemonId,effects,context);
  const forced=statuses.some(s=>s.payload?.mustBeBrought) ? effects.forcedTeamStatuses(state,'',context) : [];
  return statuses.filter(status=>copyableStatuses.has(status.type)&&
    (!status.payload?.mustBeBrought || forced.some(s=>s.id===status.id)) &&
    ['rosterInstance','selectedRosterInstances','submittedTeamInstances'].includes(effects.canonicalScopeRecord(status).applicationScope))
    .map(status=>({
      id:copiedStatusId(copy,status.id),type:status.type,name:status.name||status.type,status:'active',isCurse:Boolean(status.isCurse),
      sourceType:'paint',sourceEffectId:copy.paintedCopy.sourceId,targetPlayerId:copy.trainerId,targetPokemonId:copy.id,
      ...(status.payload?.mustBeBrought?{actorPlayerId:copy.trainerId}:{}),
      applicationScope:'rosterInstance',affectedRosterInstanceIds:[copy.id],series:status.series,gym:status.gym,phase:'action',
      duration:status.duration,durationGyms:status.durationGyms,expiresAtPhase:status.expiresAtPhase,
      expiresAtSeries:status.expiresAtSeries,expiresAtGym:status.expiresAtGym,
      payload:pickFields(status.payload||{},payloadFields),
      ...(status.type==='arena-trap'?{series:state.series,gym:Number(state.gym),duration:'Current Battle Phase',durationGyms:null,expiresAtPhase:'battle-results'}:{})
    }));
}
// Caller owns the Action transaction. Prepare both copies before changing any
// roster or inventory, so a protected Token cannot leave a partial grant.
function preparePair(state,choice,now){
  const token=require('./class-paint-token').snapshot(state,choice,now);
  const statuses=[];
  const pokemon=snapshot(state,choice,now,statuses);
  return {pokemon,token,statuses:statuses.concat(attachedStatuses(state,pokemon))};
}
function snapshotConflict(before,after){
  const equal=require('node:util').isDeepStrictEqual;
  const visits=state=>Object.entries(state.actionPhaseState?.selections||{}).flatMap(([gym,selection])=>
    Object.entries(selection.playerVisits||{}).flatMap(([id,rows])=>rows.filter(v=>v.locationId==='painter-paint').map(v=>[gym,id,v])));
  if(!equal(visits(before),visits(after)))return 'Paint visits require the server Action or Activity Log undo.';
  const identity=state=>(state.pokemonRecords||[]).filter(p=>p.paintedCopy).map(p=>
    [p.id,p.trainerId,p.ownerId,p.paintedCopy,p.temporary,p.status,p.rosterType]).sort(([a],[b])=>a.localeCompare(b));
  return equal(identity(before),identity(after))?'':'Painted Pokémon require the original Action or Gym cleanup.';
}
module.exports={snapshot,candidates,preparePair,snapshotConflict};

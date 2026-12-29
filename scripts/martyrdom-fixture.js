'use strict';
const effects=require('../token-control-effects');
module.exports=function fixture(){
  const g=require('./prop-juggle-fixture')(),s=g.state;
  s.players[0].trainerClass=s.classStateByPlayerId.ninja.className='Sage';
  s.players[0].balance=-500;s.players[1].balance=0;
  const e={id:'root',status:'resolved',resolution:'resolved',actorPlayerId:'third',payload:{persistentStateIds:['toxic','embargo']}};
  s.interactionEvents=[e];
  g.refereeDeclarationReceipts={root:{identity:JSON.stringify(['root','spent-root','third']),sabotageGym:'Kanto:G3'}};
  const base={sourceEffectId:'root',series:'Kanto',gym:3,phase:'battle',status:'active',actorPlayerId:'third',targetPlayerId:'aroma'};
  s.lingeringStatuses=[
    {...base,id:'toxic',name:'Toxic Orb',type:'curse-toxic-orb',isCurse:true,applicationScope:'selectedRosterInstances',
      affectedRosterInstanceIds:['a-1','a-2'],excludedRosterInstanceIds:[],payload:{forcedItem:'Toxic Orb'}},
    {...base,id:'embargo',name:'Embargo',type:'embargo',applicationScope:'singlePlayer',payload:{blocksTokens:true}}
  ];
  const b=s.teambuilder={buildsByPlayerId:{},activeBuildByPlayerId:{},setRepairByStatusId:{}};
  for(const [id,team] of Object.entries(s.battleTeams['Kanto:G3'])){
    b.activeBuildByPlayerId[id]=id;
    b.buildsByPlayerId[id]=[{id,playerId:id,series:s.series,gym:Number(s.gym),slots:team.lockedSlots.map(t=>({...t.setSnapshot,pokemonRecordId:t.pokemonRecordId,moves:[]}))}];
    if(id==='aroma')for(const slot of team.lockedSlots)slot.setSnapshot.item='Toxic Orb';
  }
  effects.resolveSubstitutePlacement(s,{targetPokemonId:'n-1'},{series:s.series,gym:3,makeId:()=>'shield'});
  return g;
};

// Stage the next pre-Gym boundary without replaying unrelated matches.
module.exports.preGym=function preGym(game,gym){
  const s=game.state;
  s.gym=gym;s.phase=s.currentPhase='start';
  s.phaseState['Kanto:G'+gym]={currentPhase:'start',flowState:'preGym'};
  s.gymResults=[{series:'Kanto',gym:gym-1,finalizedAt:'prior',placements:s.players.map((p,i)=>({playerId:p.id,rank:i+1}))}];
  for(const p of s.players.slice(1))Object.assign(s.classStateByPlayerId[p.id],
    {obtainedSeries:'Kanto',obtainedGym:1,obtainedAt:'prior',obtainedPhase:'start',lifetimeGyms:9});
  return game;
};

module.exports.engineer=function engineer(){
  const g=module.exports(),s=g.state;
  s.players[1].trainerClass=s.classStateByPlayerId.aroma.className='Engineer';
  const slots=s.battleTeams['Kanto:G3'].aroma.lockedSlots;
  for(const [i,name] of ['Pikachu','Magnemite'].entries()){
    const p=s.pokemonRecords.find(r=>r.id===slots[i].pokemonRecordId);
    slots[i].selectedBattleSpecies=p.name=p.currentSpecies=name;
  }
  s.interactionEvents[0].payload.persistentStateIds=['toxic'];
  s.lingeringStatuses=s.lingeringStatuses.filter(r=>r.id!=='embargo');
  s.lingeringStatuses[0].affectedRosterInstanceIds=['a-1'];
  slots[1].setSnapshot.item='';
  return g;
};
module.exports.transfer=game=>({command:'current-transfer',playerId:'aroma',pokemonId:'a-1',targetPokemonId:'a-2',
  buffId:'toxic',requestId:'move',expectedVersion:game.version});

module.exports.repair=function repair(type){
  const g=module.exports(),s=g.state,key='Kanto:G3',party=s.battleTeams[key],draft=s.teambuilder.buildsByPlayerId;
  s.interactionEvents[0].payload.persistentStateIds=['toxic'];
  s.lingeringStatuses=s.lingeringStatuses.filter(r=>r.id!=='embargo');
  const origin=s.lingeringStatuses[0];
  Object.assign(origin,{type,affectedRosterInstanceIds:['a-1']});
  for(const [i,slot] of party.aroma.lockedSlots.entries())slot.setSnapshot.item=draft.aroma[0].slots[i].item;
  if(type==='curse-devolve'){
    const donor=s.pokemonRecords.find(p=>p.id==='a-1'),recipient=s.pokemonRecords[0];
    recipient.name=recipient.currentSpecies='Pidgeotto';
    draft.ninja[0].slots[0].selectedBattleSpecies=party.ninja.lockedSlots[0].selectedBattleSpecies='Pidgeotto';
    draft.aroma[0].slots[0].selectedBattleSpecies=party.aroma.lockedSlots[0].selectedBattleSpecies='Bayleef';
    origin.name='Devolve';
    origin.payload={devolved:true,devolvedSpeciesName:'Bayleef',restorationSnapshots:[{rosterInstanceId:'a-1',
      originalSpeciesName:'Meganium',originalName:'Meganium',originalTemporarySpeciesOverlay:null}]};
    donor.temporarySpeciesOverlay={status:'active',sourceStatusId:'toxic',speciesName:'Bayleef',originalSpeciesName:'Meganium',createdAt:'then'};
  }else{
    origin.name='Haze';origin.payload={negateBuffs:true,preservesBadgeReductions:true};
    for(const id of ['aroma','ninja']){
      const p=s.pokemonRecords.find(p=>p.trainerId===id);
      p.effectBuffs=[{id:id+'-bonus',type:'levelBonus',status:'active',amount:5,duration:'permanent'}];
      party[id].lockedSlots[0].setSnapshot.level=draft[id][0].slots[0].level=id==='aroma'?100:105;
    }
  }
  return g;
};

module.exports.silence=function silence(){
  const g=module.exports(),s=g.state,k='Kanto:G3',builds=s.teambuilder.buildsByPlayerId;
  s.lingeringStatuses=s.lingeringStatuses.filter(r=>r.id!=='embargo');
  s.interactionEvents[0].payload.persistentStateIds=['toxic'];
  Object.assign(s.lingeringStatuses[0],{name:'Silencing',type:'curse-silencing',affectedRosterInstanceIds:['a-1'],payload:{maxMoves:2}});
  for(const [i,slot] of s.battleTeams[k].aroma.lockedSlots.entries())slot.setSnapshot.item=builds.aroma[0].slots[i].item;
  const moves=['Confusion','Disable','Supersonic','Tackle'];
  s.battleTeams[k].ninja.lockedSlots[0].setSnapshot.moves=moves;
  builds.ninja[0].slots[0].moves=[...moves];
  return g;
};

module.exports.props=function props({count=2,sageTarget=false}={}){
  const g=module.exports(),s=g.state,teams=s.battleTeams['Kanto:G3'];
  s.interactionEvents=[];g.refereeDeclarationReceipts={};
  s.lingeringStatuses=s.lingeringStatuses.filter(r=>r.id==='shield');
  for(const [i,slot] of teams.aroma.lockedSlots.entries())slot.setSnapshot.item=s.teambuilder.buildsByPlayerId.aroma[0].slots[i].item;
  if(!sageTarget){
    const trainer={id:'juggler',name:'Jay',inventory:[],balance:10000,siteUserId:'host'};
    s.players.push(trainer);
    const slot=teams.ninja.lockedSlots.pop();
    teams.ninja.selected.pop();
    const build=s.teambuilder.buildsByPlayerId.ninja[0].slots.pop();
    s.pokemonRecords.find(p=>p.id===slot.pokemonRecordId).trainerId=trainer.id;
    trainer.inventory=s.players[0].inventory.filter(t=>t.id===slot.setSnapshot.itemInventoryItemId);
    s.players[0].inventory=s.players[0].inventory.filter(t=>!trainer.inventory.includes(t));
    teams.juggler={...teams.ninja,playerId:trainer.id,selected:[slot.pokemonRecordId],lockedSlots:[{...slot,slotIndex:0}]};
    s.teambuilder.activeBuildByPlayerId.juggler=trainer.id;
    s.teambuilder.buildsByPlayerId.juggler=[{id:trainer.id,playerId:trainer.id,series:s.series,gym:3,slots:[build]}];
  }
  // The base payout fixture has completed matches for only three players.
  // Let the connected host build a fresh schedule for this Sabotage.
  s.battleRecords=[];s.battleSchedules={};
  const actor=s.players.at(-1);
  actor.trainerClass='Juggler';actor.trainerClassInstanceId='juggler-instance';
  s.classStateByPlayerId[actor.id]={className:'Juggler',instanceId:actor.trainerClassInstanceId};
  const targets=[teams.aroma.lockedSlots[0],sageTarget?teams.ninja.lockedSlots[1]:teams.third.lockedSlots[0]];
  for(const t of targets.slice(count))Object.assign(t.setSnapshot,{item:'',itemInventoryItemId:''});
  return g;
};
module.exports.propCommand=g=>{
  const actor=g.state.players.at(-1),sageTarget=actor.id==='third';
  return {command:'juggle',ability:'prop-juggle',requestId:'props',playerId:actor.id,
    slotIds:['slot:aroma:0',sageTarget?'slot:ninja:1':'slot:third:0'],expectedVersion:g.version,
    ...(sageTarget?{sanctuaryIds:['ninja']}:{})};
};
module.exports.resolveProps=game=>{
  const event=game.state.interactionEvents.at(-1);
  const ready=require('./referee-response-fixture').passAll(game,event.id);
  const promptId=require('../referee-priority').currentInteractionPromptStep(ready.state.interactionEvents.at(-1)).id;
  const input={requestId:'resolve-props',activityId:event.id,promptId,playerId:event.actorPlayerId,expectedVersion:ready.version};
  const result=require('../referee-resolution-command').apply(ready,input,'2026-12-21T05:00:00.000Z');
  if(!result.ok)throw Error(result.error);
  return result.game;
};

module.exports.hex=function hex(ability='Truant'){
  const g=module.exports(),s=g.state,k='Kanto:G3',teams=s.battleTeams[k],builds=s.teambuilder.buildsByPlayerId;
  s.lingeringStatuses=s.lingeringStatuses.filter(r=>r.id==='shield');
  for(const [i,slot] of teams.aroma.lockedSlots.entries())slot.setSnapshot.item=builds.aroma[0].slots[i].item;
  teams.aroma.lockedSlots[0].setSnapshot.ability=builds.aroma[0].slots[0].ability='Overgrow';
  teams.ninja.lockedSlots[0].setSnapshot.ability=builds.ninja[0].slots[0].ability='Compound Eyes';
  const event=s.interactionEvents[0];
  event.title='Ability Hex';
  event.sourceType='class-activation';
  const hex=require('../class-ability-hex'),now='2026-12-21T05:00:00.000Z';
  event.payload={classAbility:'ability-hex',tokenId:'ability-hex-curse',forcedAbility:ability,speciesName:'Meganium',excludedRosterInstanceIds:['a-2']};
  event.payload.persistentStateIds=hex.resolve(s,event,{series:s.series,gym:s.gym,phase:'battle',now}).statusIds;
  hex.revise(s,event,now);
  const window=s.phaseState[k].battlePhase.revisionWindows.at(-1);
  const confirmation=require('../player-team-commands').execute(g,'aroma-user',{command:'confirm-revision',windowId:window.id,
    playerId:'aroma',buildId:'aroma',gymId:k,expectedVersion:g.version,requestId:'original-hex'},'2026-12-21T05:01:00.000Z');
  if(!confirmation.ok)throw Error(confirmation.error);
  return confirmation.game;
};

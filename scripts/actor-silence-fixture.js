'use strict';
const {fixture,send,done,settle,reload}=require('./protagonist-performance-fixture');
const aura=require('../class-silencing-aura'),fairy=require('../class-fairy-tale');
const gymId='Kanto:G3',prefix='fairy-tale-girl.',vow='vow-of-silence',silence='silencing-aura';
const transformation=prefix+'fairy-tale-transformation';
function room(kind,mode='role',{target='c',payday=false,sage=false,shield=false,role}={}){
  let g=fixture(mode==='role'?'Engineer':'Fairy Tale Girl','battle',mode!=='support');
  if(mode!=='support'){
    const s=g.state,battle=s.phaseState[gymId];
    s.currentPhase=s.phase='start';
    s.phaseState[gymId]={currentPhase:'start',flowState:'preGym'};
    g=done(send(g,'casting-call',{gymId,abilityId:role||(mode==='role'?prefix+kind:'dragon-tamer.ancient-roar')},'b'));
    g.state.phase=g.state.currentPhase='battle';g.state.phaseState[gymId]=battle;
  }
  const s=g.state;delete s.teambuilder;
  s.pokemonRecords=['a','b','c','b'].map((id,i)=>({id:'p'+i,trainerId:id,name:['Pichu','Gible','Ralts','Gible'][i],status:'Active',rosterType:'Active'}));
  require('../team-rule-context').syncOwnershipLists(s);
  const mon=s.pokemonRecords.find(p=>p.trainerId===target);
  if(sage){
    s.phaseState[gymId].battlePhase.substep='sabotage';
    Object.assign(s.players[2],{trainerClass:'Sage',trainerClassInstanceId:'sage'});
    s.classStateByPlayerId.c={className:'Sage',instanceId:'sage'};
  }
  const effects=require('../token-control-effects'),at={series:'Kanto',gym:3,now:new Date().toISOString()};
  if(payday)effects.resolvePayday(s,{actorPlayerId:target,targetPlayerId:target,sourceEffectId:'fee'},at);
  if(shield)effects.resolveSubstitutePlacement(s,{targetPokemonId:kind===vow?'p1':mon.id,sourceEffectId:'shield'},at);
  if(kind===silence){
    aura.seed(g);
    mon.effectBuffs=[{id:'levels',type:'levelBonus',amount:3,sourceEffectId:'training'},
      {id:'skill',type:'abilityGrant',abilityName:'Levitate',sourceEffectId:'training'}];
    aura.collect(g);
  }
  if(mode==='role')return g;
  const offer=fairy.view(g,'a');
  let opened=done(send(g,kind,kind===vow?{pokemonId:'p0'}:{auraId:offer.auraId,activate:true,auraCost:offer.cost}));
  if(mode==='support')return require('./protagonist-performance-fixture').save(settle(opened));
  if(mode!=='steal')return settle(opened);
  const event=opened.state.interactionEvents[0],promptId='event:'+event.id;
  const playerId=event.promptPriority[promptId].currentPriorityPlayerId;
  if(playerId!=='b')opened=done(require('../referee-pass-command').apply(opened,{requestId:'initial-pass',playerId,
    activityId:event.id,promptId,expectedVersion:opened.version}));
  return opened;
}
module.exports={room,send,done,settle,reload,gymId,vow,silence,prefix,transformation};

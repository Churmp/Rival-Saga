'use strict';
const {fixture,send,done,settle}=require('./protagonist-performance-fixture');
const effects=require('../token-control-effects');
const gymId='Kanto:G3',presence='dragon-tamer.dragons-presence',roar='dragon-tamer.ancient-roar';
const target=id=>({targetPlayerId:id,pokemonId:'mon-'+id,buffId:'growth-'+id});
const mon=(id,name,trainerId='a')=>({id,name,trainerId,status:'Active',rosterType:'Active'});
function cast(name,ability){
  const game=fixture(name,'battle',true),s=game.state;
  const battle=s.phaseState[gymId];
  s.phase=s.currentPhase='start';
  s.phaseState[gymId]={currentPhase:'start',flowState:'preGym'};
  const g=done(send(game,'casting-call',{abilityId:ability,gymId},'b'));
  g.state.phase=g.state.currentPhase='battle';
  g.state.phaseState[gymId]=battle;
  return g;
}
function room(mode='role',{paired=false,pay=[],shield=false}={}){
  const g=cast(mode==='role'?'Engineer':'Dragon Tamer',presence),s=g.state;
  s.pokemonRecords=s.players.map(({id},i)=>({...mon('mon-'+id,['Gible','Pichu','Pidgey'][i],id),
    effectBuffs:[{id:'growth-'+id,type:'levelBonus',amount:3,label:'+3 Levels'},
      {id:'skill-'+id,type:'abilityGrant',abilityName:'Levitate'},{id:'badge-'+id,type:'badgeReduction',amount:1}]}));
  delete s.teambuilder;
  require('../team-rule-context').syncOwnershipLists(s);
  if(paired)require('./double-major-test-fixture')(s,'a','Rival').infamy={current:3,max:5};
  for(const id of pay)effects.resolvePayday(s,{actorPlayerId:id,targetPlayerId:id,sourceEffectId:'fee-'+id},{series:s.series,gym:s.gym});
  if(shield)effects.resolveSubstitutePlacement(s,{targetPokemonId:'mon-a',sourceEffectId:'shield'},{series:s.series,gym:s.gym,now:new Date().toISOString()});
  if(mode==='role')return g;
  const pending=done(send(g,'dragons-presence',{...target(mode==='quick'?'c':'b'),...(paired?{dirtyTricks:true,secondTarget:target('c')}:{})}));
  return mode==='quick'?settle(pending):pending;
}
const incomingSet={selectedBattleSpecies:'Magnemite',ability:'Magnet Pull',moves:['Tackle']};
function swap(){
  const g=cast('Engineer',roar),s=g.state;
  s.players.pop();
  delete s.teambuilder;
  s.players[0].badgePoints=2;
  s.pokemonRecords=[mon('out','Gible'),mon('in','Magnemite'),mon('new','Pichu'),mon('other','Pidgey'),mon('rival','Gible','b')];
  require('../team-rule-context').syncOwnershipLists(s);
  s.phaseState[gymId].battlePhase={substep:'rivalBattles',teamPreviewRevealedAt:new Date().toISOString()};
  g.serverLockedTeams={[gymId]:['a','b']};
  s.battleSchedules={[gymId]:{scheduleVersion:2,series:s.series,gym:s.gym,seedOrder:['a','b'],
    generatedBattles:[{id:'m',player1Id:'a',player2Id:'b',status:'Not Started'}]}};
  const team=(playerId,id)=>({playerId,gymId,locked:true,selected:[id],lockedSlots:[{slotIndex:0,pokemonRecordId:id,
    pokemonName:'Gible',revealed:true,selectedBattleSpecies:'Gible',assignedBadgePoints:1,setSnapshot:{ability:'Sand Veil',moves:['Tackle']}}]});
  s.battleTeams={[gymId]:{a:team('a','out'),b:team('b','rival')}};
  return done(send(g,'volt-switch',{gymId,battleId:'m',outgoingPokemonId:'out',incomingPokemonId:'in',incomingSet}));
}
module.exports={room,swap,gymId,target,presence,roar,send,done,settle};

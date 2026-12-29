'use strict';
const forms=require('./team-form-rules');
const roster=require('./team-rule-context');
const classes=require('./class-ability-source');
const ability='dragon-tamer.badge-offering';
const key=s=>s.series+':G'+s.gym;

// Validate the owner's actual saved position and legal form. The slot may
// need the offering itself to pass its final tier check at Team Lock.
function declaration(s,c,copySource){
  const id=c.playerId;
  if(c.gymId!==key(s)||!require('./perk-battle-choices').teamBuilding(s,id)||
     require('./provisional-declaration-runtime').blockingActivity(s))
    throw Error('Use Badge Offering during Team Building before locking your team.');
  const source=copySource||classes.forAbility(s,id,ability);
  if(!source?.record||forms.badgeOffering(s,id))throw Error('Badge Offering is unavailable this Gym.');
  const build=s.teambuilder?.buildsByPlayerId?.[id]?.find(b=>b.id===c.buildId);
  if(!build||build.playerId!==id||build.series!==s.series||Number(build.gym)!==Number(s.gym)||
     s.teambuilder.activeBuildByPlayerId?.[id]!==build.id||!Number.isInteger(c.slotIndex)||
     c.slotIndex<0||c.slotIndex>=roster.teamSize(s,id))throw Error('Choose a slot on your active team.');
  const slot=build.slots?.[c.slotIndex];
  const pokemon=roster.battleRoster(s,id).find(p=>p.id===slot?.pokemonRecordId);
  if(!pokemon||pokemon.id!==c.pokemonId)throw Error('Refresh the selected party slot.');
  const context=require('./server-team-rules').createValidationContext(s);
  const form=context.battleFormOptionForSlot(slot,pokemon,{slotTierCap:'Master Elite'});
  if(!form?.isLegal||!require('./class-typed-acquisition-pool').matchesType(form.species,'Dragon'))
    throw Error('Choose a slot containing a Dragon-type Pokémon.');
  return source;
}
const recordKey=(s,id)=>JSON.stringify([s.series,Number(s.gym),id]);
function execute(game,userId,c,now,copySource){
  const fail=(error,status=409)=>({ok:false,status,error});
  if(!userId||!require('./room-authority').controlledTrainerIds(game,userId).includes(c.playerId))
    return fail('Only this Trainer can spend their Badge.',403);
  if(Object.keys(c).some(k=>!['command','clientId','playerId','requestId','expectedVersion','gymId','windowId','buildId','slotIndex','pokemonId'].includes(k))||
    ![c.requestId,c.gymId,c.buildId,c.pokemonId].every(v=>typeof v==='string'&&v.trim()&&v.length<=200))
    return fail('Select a Dragon on the current team.',400);
  const fingerprint=JSON.stringify([c.command,c.playerId,c.gymId,c.buildId,c.slotIndex,c.pokemonId]);
  const prior=game.playerTeamReceipts?.find(r=>r.userId===userId&&r.requestId===c.requestId);
  if(prior)return prior.fingerprint===fingerprint?{ok:true,duplicate:true,game}:fail('This request was already used.');
  if(!Number.isInteger(c.expectedVersion)||c.expectedVersion!==game.version)return fail('Refresh your team before offering a Badge.');
  try{
    const source=declaration(game.state,c,copySource),playerId=c.playerId;
    const index=game.state.players.findIndex(p=>p.id===playerId),player=game.state.players[index];
    if(!require('./perk-badge-bandit').removableBadges(game,player))return fail('You need one ordinary Gym Badge.');
    const id=require('node:crypto').randomUUID(),{series,gym}=game.state;
    const row={id,playerId,series,gym,slotIndex:c.slotIndex,bonusTiers:3,sourceRefId:source.instanceId};
    const s={...game.state,players:[...game.state.players],badgeOfferings:{...game.state.badgeOfferings,[recordKey(game.state,playerId)]:row}};
    s.players[index]={...player,badgePoints:player.badgePoints-1};
    s.log=[{id,playerId,playerIds:[playerId],series,gym,phase:'battle',timestamp:now,type:'badge-offering',
      category:'classes',action:'class',item:'Spent one Gym Badge on Badge Offering. No Gym result Badges this Gym.',undoable:true},...(s.log||[])];
    const decision={id,type:'undoBadgeOffering',status:'available',series,gym,playerId,before:player.badgePoints};
    const foundation=game.undoFoundation||{requests:[],receipts:[]};
    const next={...game,state:s,version:game.version+1,updatedAt:now,
      undoFoundation:{...foundation,decisions:[...(foundation.decisions||[]),decision]},
      playerTeamReceipts:[...(game.playerTeamReceipts||[]),{userId,requestId:c.requestId,fingerprint}]};
    if(source.roleId){
      next.state=structuredClone(s);
      require('./class-actor-roles').commit(game,next,playerId,ability,decision);
    }
    return {ok:true,game:next};
  }catch(e){return fail(e.message);}
}
function reason(game,d){
  const s=game.state,choices=require('./perk-battle-choices');
  if(forms.badgeOffering(s,d.playerId)?.id!==d.id||!choices.teamBuilding(s,d.playerId)||choices.paid(s)||
    s.players.find(p=>p.id===d.playerId)?.badgePoints!==d.before-1)
    return 'Undo later Badge changes or Team Lock before correcting Badge Offering.';
  return '';
}
function reverse(game,d){
  const s=game.state;
  delete s.badgeOfferings[recordKey(s,d.playerId)];
  if(!Object.keys(s.badgeOfferings).length)delete s.badgeOfferings;
  s.players.find(p=>p.id===d.playerId).badgePoints=d.before;
}
function view(game,playerId){
  const s=game.state;
  if(!require('./perk-battle-choices').teamBuilding(s,playerId)||forms.badgeOffering(s,playerId)||
    !classes.forAbility(s,playerId,ability)?.record)return;
  const player=s.players.find(p=>p.id===playerId);
  return {playerId,ordinary:require('./perk-badge-bandit').removableBadges(game,player)};
}
function copySlots(game,id,copySource){
  const s=game.state,buildId=s.teambuilder?.activeBuildByPlayerId?.[id];
  const build=s.teambuilder?.buildsByPlayerId?.[id]?.find(b=>b.id===buildId);
  if(!build||!require('./perk-badge-bandit').removableBadges(game,s.players.find(p=>p.id===id)))return [];
  return (build.slots||[]).flatMap((slot,slotIndex)=>{
    const pokemonId=slot?.pokemonRecordId;
    if(!pokemonId)return [];
    try{
      declaration(s,{playerId:id,gymId:key(s),buildId,slotIndex,pokemonId},copySource);
      return [{buildId,slotIndex,pokemonId,name:s.pokemonRecords.find(p=>p.id===pokemonId).name}];
    }catch{return [];}
  });
}
module.exports={copySlots,declaration,execute,reason,reverse,view};

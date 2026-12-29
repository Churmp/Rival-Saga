'use strict';
const forms=require('./team-form-rules');
const identity=require('./pokemon-identity');
const rival=require('./class-rival-infamy');
const inverse=require('./victory-road-all-in-consequences');
const key=(s,id)=>JSON.stringify([s.series,s.gym,id]);

function options(game,id){
  const s=game.state;
  if(game.laterLoserUses?.[key(s,id)]||!rival.payment(s,id,'later-loser',1))return [];
  const minimum=forms.tierIndex(forms.personalNaturalTier(s,id));
  if(minimum<0)return [];
  const map=forms.buildTierMap({...require('./pokemon-balance-tiers'),overrides:s.pokemonTierOverrides||{},
    key:identity.getPokemonIndexKey,normalizeName:identity.normalizePokemonName,displayName:String});
  return (s.pokemonRecords||[]).filter(p=>{
    if(p.trainerId!==id||(p.rosterType||'Active')!=='Active'||p.classLease||require('./roster-loans').active(s,p.id))return false;
    const tier=map[identity.getPokemonIndexKey(forms.committedSpecies(p))]?.balanceTierLabel;
    if(forms.tierIndex(tier)<minimum)return false;
    try{return require('./roster-commands').releaseTarget(game,id,p.id)===p;}catch{return false;}
  }).map(p=>p.id);
}
function view(game,controlled){
  const s=game.state,routes=s.v2?.routeEncounterBySeriesId?.[s.series]?.routes||[];
  const pending=controlled.filter(id=>routes.some(r=>r.pendingEncounterOpportunities?.some(op=>
    op.playerId===id&&op.status==='pending'&&!op.encounterBalls?.length&&!op.explorerCandidates?.length)));
  return Object.fromEntries(pending.map(id=>[id,options(game,id)]).filter(([,ids])=>ids.length>=2));
}
function validate(game,c){
  const ids=c.releaseIds,available=options(game,c.playerId);
  if(!Array.isArray(ids)||ids.length!==2||new Set(ids).size!==2||!ids.every(id=>available.includes(id)))
    throw Error('Later, Loser needs 1 Infamy and two releasable Pokémon at or above your Natural Battle Tier. Once per Gym.');
  return ids.map(id=>game.state.pokemonRecords.find(p=>p.id===id));
}
function offer(game,userId,c,fingerprint,now,index){
  const donors=validate(game,c),shelter=require('./class-shelter-release');
  for(let i=index;i<donors.length;i++){
    if(!shelter.canOffer(game.state,donors[i],'later-loser'))continue;
    const next=structuredClone(game);
    shelter.open(next,c,donors[i],userId,fingerprint,now,{laterCommand:c,nextMaterial:i+1,userId});
    return {ok:true,game:next,outcome:{pendingShelter:true}};
  }
}
function charge(game,c,d,now,ids=c.releaseIds){
  if(!d)throw Error('Later, Loser requires reversible Route history.');
  const s=game.state,id=c.playerId,usage=key(s,id);
  const cost=rival.payment(s,id,'later-loser',1);
  if(!cost||game.laterLoserUses?.[usage])throw Error('Later, Loser is unavailable.');
  const prior={players:structuredClone(s.players),pokemonRecords:structuredClone(s.pokemonRecords)};
  for(const donor of ids){
    const p=require('./token-control-effects').releaseExactRosterInstance(s,donor,{sourceEffectId:d.id,reason:'Later, Loser',releasedAt:now});
    if(Object.hasOwn(p,'rosterStatus'))p.rosterStatus='released';
  }
  require('./team-rule-context').syncOwnershipLists(s,id);
  rival.commit(s,cost);
  (game.laterLoserUses||={})[usage]=d.id;
  const patch=inverse.diff(prior,{players:s.players,pokemonRecords:s.pokemonRecords});
  patch.absent=[];
  d.laterLoser={cost,usage,patch};
  if(ids.length){
    d.protocolRecovery=require('./perk-vulture').open(game,{id:d.id,playerId:id,backupSaveOwnerId:id},ids,now);
    require('./class-cold-storage').attach(game,d,prior.pokemonRecords.filter(p=>ids.includes(p.id)),now);
  }
}
function reason(game,d){
  const {cost,usage,patch}=d.laterLoser;
  if(game.laterLoserUses?.[usage]!==d.id)return 'Later, Loser use changed.';
  if(d.coldStorageAwards?.length){
    const why=require('./class-cold-storage').sourceReason(game,d);
    if(why)return why;
    game={...game,state:{...game.state}};
    require('./class-cold-storage').reverseSource(game,d);
  }
  try{require('./perk-vulture').withoutOffer(game,d.protocolRecovery);}catch(e){return e.message;}
  return rival.reason(game.state,[cost])||(inverse.reason(game.state,patch)?'Undo later roster changes first.':'');
}
function reverse(game,d){
  const {cost,usage,patch}=d.laterLoser;
  if(d.coldStorageAwards?.length)require('./class-cold-storage').reverseSource(game,d);
  if(d.protocolRecovery)Object.assign(game,require('./perk-vulture').withoutOffer(game,d.protocolRecovery));
  game.state=inverse.reverse(game.state,patch);
  rival.restore(game.state,[cost]);
  delete game.laterLoserUses[usage];
}
module.exports={view,options,validate,offer,charge,reason,reverse};

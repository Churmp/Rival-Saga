'use strict';
const {randomUUID}=require('node:crypto');
const effects=require('./token-control-effects.js');
const identity=require('./pokemon-identity.js');
const seriesOrder=['Kanto','Johto','Hoenn','Sinnoh','Unova','Kalos','Alola','Galar','Paldea'];
function apply(game,player,c,visitId,now) {
  const ceasefire=effects.ceasefireReason(game.state,'restrict');if(ceasefire)throw Error(ceasefire);
  const s=game.state,mode=c.sanction,cost={restrain:0,league:2000,ban:4000}[mode];
  if(cost===undefined || !Array.isArray(c.targetIds) || c.targetIds.some(id=>typeof id!=='string') || new Set(c.targetIds).size!==c.targetIds.length)throw Error('Choose a sanction and distinct targets.');
  const rivals=s.players.filter(p=>p.id!==player.id);
  const count=mode==='restrain'?2:mode==='ban'?1:rivals.length;
  if(!count || c.targetIds.length!==count)throw Error('Choose all required sanction targets.');
  const targets=c.targetIds.map(id=>(s.pokemonRecords || []).find(p=>p.id===id && (p.rosterType || 'Active')==='Active' && !['Released','Removed'].includes(p.status)));
  if(targets.some(p=>!p) || mode==='league' && rivals.some(r=>targets.filter(p=>p.trainerId===r.id).length!==1))throw Error('Choose one active-roster Pokémon from each rival.');
  if(mode==='restrain' && new Set(targets.map(p=>identity.pokemonRuleKey(p.currentSpecies || p.name))).size!==2)throw Error('Choose two different species.');
  if(!Number.isFinite(player.balance) || player.balance<cost)throw Error('Insufficient funds for this sanction.');
  const opts={series:s.series,gym:Number(s.gym),phase:'action',seriesOrder,keyForSpecies:identity.pokemonRuleKey,now,makeId:()=>randomUUID()};
  const unique=[...new Map(targets.map(p=>[identity.pokemonRuleKey(p.currentSpecies || p.name),p])).values()],results=[];
  for(const p of unique) {
    const name=p.currentSpecies || p.name,type=mode==='ban'?'ban':'restrict';
    if(type==='ban' && (effects.speciesHasUnbanProtection(s,name,opts) || effects.speciesHasBanPhaseProtection(s,name,opts)))throw Error(name+' is protected from Ban.');
    const existing=effects.activeSpeciesStatuses(s,name,type,opts);
    const legacy=Object.values(s.globalPokemonRules || {}).find(r=>identity.pokemonRuleKey(r.name)===identity.pokemonRuleKey(name));
    if(existing.length || (type==='ban'?legacy?.status==='Banned':legacy?.status==='Restricted'))throw Error(name+' already has this sanction.');
  }
  for(const p of unique) {
    const name=p.currentSpecies || p.name,type=mode==='ban'?'ban':'restrict';
    const scope={effectType:type,sourceEffectId:visitId,actorPlayerId:player.id,selectedTargetType:'pokemon',applicationScope:'globalSpecies',selectedRosterInstanceId:p.id,targetPokemonName:name,speciesName:name,speciesId:identity.pokemonRuleKey(name),substituteChecksSelectedTargetOnly:true};
    const interception=effects.interceptEffectWithSubstitute(s,scope,opts);
    if(interception.negateEntireEffect){results.push(name+': Ban blocked by Substitute.');continue;}
    const position=seriesOrder.indexOf(s.series)*9+Number(s.gym)-1+2;
    if(type==='restrict' && (position<0 || position>=81))throw Error('The Restrict expiry is outside the supported Series calendar.');
    const status=effects.createStatus(s,{...scope,type,name:type==='ban'?'Banned':'Restricted',sourceType:'location',sourceName:'Sanctions Office',
      affectedRosterInstanceIds:interception.affectedRosterInstanceIds,excludedRosterInstanceIds:interception.excludedRosterInstanceIds,
      duration:type==='ban'?'permanent':'2 Gyms',...(type==='restrict'?{durationGyms:2,expiresAtSeries:seriesOrder[Math.floor(position/9)],expiresAtGym:position%9+1,expiresAtPhase:'start'}:{}),
      payload:{preventsBattleTeamSubmission:true},note:'Sanctions Office: species-wide '+type},opts);
    (s.banlistHistory ||= []).unshift({id:randomUUID(),name,action:type==='ban'?'Banned':'Restricted',notes:status.note,series:s.series,gym:s.gym,timestamp:now});
    results.push(name+': '+(type==='ban'?'Banned until legally removed.':'Restricted for 2 Gyms.'));
  }
  return {cost,summary:results.join(' ')};
}
module.exports={apply};

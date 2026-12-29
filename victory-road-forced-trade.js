'use strict';
const effects=require('./token-control-effects'),history=require('./completed-battle-targets');
const supported=r=>r?.gateId==='roster'&&r.sliceId==='forced-trade';
function eligible(state,p){return p&&p.status==='Active'&&p.rosterType==='Active'&&!p.rental&&!p.reserved&&!p.breederStatus?.status&&!p.dragonDenStatus?.status&&!p.silphCoStatus?.status&&state.players.filter(t=>t.id===p.trainerId).length===1&&state.pokemonRecords.filter(t=>t.id===p.id).length===1;}
function source(game,roll){const result=history.completionCandidate(game,roll.series,roll.gym);if(!result.ok)throw Error(result.reason);return result.source;}
function candidates(game,roll){
  const saved=source(game,roll);if(effects.ceasefireReason(game.state,'forced-trade'))return [];
  return saved.pokemonIds.map(id=>game.state.pokemonRecords.find(p=>p.id===id)).filter(p=>eligible(game.state,p)&&(p.trainerId!==roll.playerId||!require('./perk-runtime').linkedAssignment(game.state,p.id))).map(p=>({pokemonId:p.id,name:p.currentSpecies||p.name,trainerId:p.trainerId,trainerName:game.state.players.find(t=>t.id===p.trainerId).name}));
}
function choices(game,roll,selected){
  const legal=candidates(game,roll),enough=new Set(legal.map(p=>p.trainerId)).size>=2;
  if(!enough&&Array.isArray(selected)&&!selected.length)return [];
  if(!Array.isArray(selected)||selected.length!==2||selected.some(c=>Object.keys(c||{}).join()!=='pokemonId'||!legal.some(p=>p.pokemonId===c.pokemonId))||new Set(selected.map(c=>legal.find(p=>p.pokemonId===c.pokemonId).trainerId)).size!==2)throw Error('Choose two brought Pokémon belonging to different Trainers.');
  return selected.map(c=>({pokemonId:c.pokemonId,ownerId:legal.find(p=>p.pokemonId===c.pokemonId).trainerId}));
}
function apply(game,roll,selected,now,{excludedPokemonIds=[],sourceId=roll.id,saveExchange,presenceChoices={},guardianChoices={},insuranceChoices={}}={}){
  if(!supported(roll)||!roll.sliceAcceptedAt)throw Error('Accept Forced Trade first.');
  const original=game.state,state={...original};
  for(const field of ['players','pokemonRecords','lingeringStatuses','teambuilder','battleTeams','perkSystem','classStateByPlayerId'])if(original[field]!==undefined)state[field]=structuredClone(original[field]);
  state.pokemonLog=[...(original.pokemonLog||[])];state.effectOperations=[...(original.effectOperations||[])];
  const finish=(summary='Forced Trade was prevented; both Pokémon stayed with their Trainers.')=>({state,summary,patch:{before:[],after:[],beforeStatuses:[],afterStatuses:[]}});
  if(selected.length!==2||selected.some(t=>excludedPokemonIds.includes(t.pokemonId))||effects.ceasefireReason(state,'forced-trade'))return finish();
  const rows=selected.map(t=>state.pokemonRecords.find(p=>p.id===t.pokemonId));
  if(rows.some((p,i)=>!eligible(state,p)||p.trainerId!==selected[i].ownerId)||rows[0].trainerId===rows[1].trainerId)return finish();
  const options={series:state.series,gym:state.gym,phase:require('./provisional-declaration-runtime').phaseFor(state),seriesOrder:state.seriesOrder,now};
  const threatened=rows.filter(p=>p.trainerId!==roll.playerId);
  const intercept=(p,deferSubstitute)=>effects.interceptEffectWithSubstitute(state,{
    effectType:'forced-trade',sourceEffectId:sourceId,sourcePlayerId:roll.playerId,applicationScope:'rosterInstance',selectedRosterInstanceIds:[p.id]
  },{...options,deferSubstitute}).excludedRosterInstanceIds.includes(p.id);
  if(threatened.some(p=>intercept(p,true)))return finish();
  for(const [kind,provider,answers] of [['insurance','insurance-policy',insuranceChoices],['guardian','guardian-angel',guardianChoices]]){
    for(const p of threatened){
      const block=require('./'+provider).prevent(state,{actorPlayerId:roll.playerId,pokemonIds:[p.id],sourceId,now,optional:true,choices:answers});
      if(block.pending)return {kind,pending:block.pending};
      if(block.protectedIds.length)return finish();
    }
  }
  try{
    if(require('./effect-protection-runtime').protectReward(state,'forced-trade',rows.map(p=>p.id),presenceChoices,roll.playerId).length)
      return finish('Untouchable prevented Forced Trade; both Pokémon stayed with their Trainers.');
    if(saveExchange?.(threatened.map(p=>p.trainerId)))return finish();
  }
  catch(error){if(error.presencePending)return {pending:error.presencePending,kind:'presence'};throw error;}
  const effect={effectType:'forced-trade',sourcePlayerId:roll.playerId,sourceEffectId:sourceId};
  if(threatened.some(p=>require('./class-partner-promise').prevent(state,effect,p,now)))return finish('Partner Promise prevented Forced Trade.');
  if(threatened.some(p=>intercept(p,false)))return finish();
  const owners=rows.map(p=>p.trainerId);
  for(const [i,p] of rows.entries()){
    const owner=state.players.find(t=>t.id===owners[i]);
    effects.attachTransferredMoveGrants(state,p,owner,{makeId:()=>require('node:crypto').randomUUID()});
    require('./temporary-action-transfers').clearDraftReferences(state,p);
    effects.setRosterHolder(p,owners[1-i]);
    const entry={id:require('node:crypto').randomUUID(),pokemonId:p.id,pokemonName:p.name,trainerId:p.trainerId,action:'Forced Trade',series:state.series,gym:Number(state.gym),timestamp:now,sourceEffectId:sourceId};
    (p.log||=[]).push(entry);(state.pokemonLog||=[]).push(entry);
    (state.effectOperations||=[]).push({id:require('node:crypto').randomUUID(),sourceEffectId:sourceId,operationType:'transferPokemonOwnership',targetObjectId:p.id,fromPlayerId:owners[i],toPlayerId:p.trainerId});
  }
  for(const id of owners)require('./team-rule-context').syncOwnershipLists(state,id);
  return finish(rows[0].name+' and '+rows[1].name+' were permanently exchanged.');
}
module.exports={supported,source,candidates,choices,apply};

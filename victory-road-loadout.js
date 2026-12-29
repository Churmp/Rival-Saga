'use strict';
const effects=require('./token-control-effects'),engine=require('./perk-acquisition').createEngine();
const sliceId='loadout-reroll';
const single=roll=>roll?.gateId==='identity'&&roll.sliceId==='perk-rebrand';
const supported=roll=>single(roll)||['control','identity'].includes(roll?.gateId)&&roll.sliceId===sliceId;
function candidates(state,one=false){return (state.players||[]).flatMap(p=>{
  try {const rows=engine.loadout(state,p.id);return one&&!rows.length?[]:[{playerId:p.id,name:p.name||'Trainer',perkCount:rows.length,perks:rows.map(r=>({key:r.assignmentId||'legacy:'+r.perkId,perkId:r.perkId,name:r.assignment?.perkName||require('./team-access-context').perkDefinitions.find(d=>d.id===r.perkId)?.name||r.perkId,tier:r.tier}))}];}catch{return [];}
});}
function choices(state,actorId,selected,one=false){
  if(one){if(!Array.isArray(selected)||selected.length!==1||Object.keys(selected[0]||{}).sort().join()!=="perkKey,playerId"||!candidates(state,true).some(p=>p.playerId===selected[0].playerId&&p.perks.some(r=>r.key===selected[0].perkKey)))throw Error("Choose one active Perk from the selected Trainer.");return [{playerId:selected[0].playerId,perkKey:selected[0].perkKey}];}
  if(!Array.isArray(selected)||selected.length!==1||Object.keys(selected[0]||{}).length!==1
    ||!candidates(state).some(p=>p.playerId===selected[0].playerId))throw Error('Choose one Trainer with verified Perk ownership.');
  return [{playerId:selected[0].playerId}];
}
function apply(game,roll,selected,now,{confirmed=false,excludedPlayerIds=[],presenceChoices={},guardianChoices={},sourceId=roll.id}={}){
  if(!supported(roll)||!roll.sliceAcceptedAt)throw Error('Accept the Perk replacement reward first.');
  if(!confirmed)selected=choices(game.state,roll.playerId,selected,single(roll));
  let state={...game.state,lingeringStatuses:structuredClone(game.state.lingeringStatuses||[])};
  if(state.classStateByPlayerId)state.classStateByPlayerId=structuredClone(state.classStateByPlayerId);
  const threatened=[];
  const privateLoadouts={...(game.victoryRoadLoadoutResults||{})},before=game.state.lingeringStatuses||[];
  for(const t of selected){
    if(excludedPlayerIds.includes(t.playerId))continue;
    if(!state.players.some(p=>p.id===t.playerId))continue;
    if(single(roll)&&!engine.loadout(state,t.playerId).some(r=>(r.assignmentId||'legacy:'+r.perkId)===t.perkKey))continue;
    if(t.playerId!==roll.playerId){
      if(effects.opposingPlayerEffectReason(state,roll.playerId,t.playerId))continue;
      if(require('./universal-defense').protectTrainer(state,t.playerId,sourceId,now,guardianChoices))continue;
    }

    threatened.push(t);
  }
  let protectedIds;
  try{protectedIds=require('./effect-protection-runtime').protectReward(state,roll.sliceId,threatened.filter(t=>t.playerId!==roll.playerId).map(t=>t.playerId),presenceChoices);}
  catch(error){if(error.presencePending)return {pending:error.presencePending,kind:'presence'};throw error;}
  for(const t of threatened.filter(t=>!protectedIds.includes(t.playerId))){
    const key=roll.id+':'+t.playerId+(single(roll)?':'+t.perkKey:''),result=engine.replaceLoadout(state,t.playerId,sourceId,now,privateLoadouts[key],single(roll)?t.perkKey:undefined);
    state=result.state;privateLoadouts[key]=result.replay;
  }
  const equal=require('node:util').isDeepStrictEqual,ids=state.lingeringStatuses.filter(s=>!equal(before.find(b=>b.id===s.id),s)).map(s=>s.id);
  return {state,privateLoadouts,patch:{restrictionOrder:{ids,before:structuredClone(before.filter(s=>ids.includes(s.id))),after:structuredClone(state.lingeringStatuses.filter(s=>ids.includes(s.id)))},before:[],after:[],beforeStatuses:[],afterStatuses:[]}};
}
module.exports={single,sliceId,supported,candidates,choices,apply};

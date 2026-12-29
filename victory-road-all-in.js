'use strict';
const crypto=require('node:crypto'),equal=require('node:util').isDeepStrictEqual;
const outcomes=['clean-getaway','repo','bad-contract','hostage-situation','signing-bonus','sweetheart-deal'];
const order=['Kanto','Johto','Hoenn','Sinnoh','Unova','Kalos','Alola','Galar','Paldea'];
function candidates(s,playerId){return require('./victory-road-risk-contracts').candidates(s,'devil-s-contract').filter(p=>!require("./perk-runtime").linkedAssignment(s,p.pokemonId)&&p.trainerId===playerId&&s.pokemonRecords.filter(r=>r.id===p.pokemonId).length===1&&!s.pokemonRecords.some(r=>r.id===p.pokemonId&&r.paintedCopy)&&!s.lingeringStatuses?.some(e=>e.status==='active'&&e.targetPokemonId===p.pokemonId&&e.type==='arena-trap'));}
function prepare(game,roll,choices,now,{random=()=>crypto.randomInt(0x100000000)/0x100000000,replay}={}){
 const c=choices?.[0],row=candidates(game.state,roll.playerId).find(p=>p.pokemonId===c?.pokemonId);
 if(roll.gateId!=='risk'||roll.sliceId!=='all-in'||!roll.sliceAcceptedAt||roll.riskMode!=='reward'||!Array.isArray(choices)||choices.length!==1||!row||Object.keys(c).sort().join()!=='ability,move,pokemonId'||!row.moves.includes(c.move)||!row.abilities.includes(c.ability))throw Error('Choose an owned eligible Pokémon and approved Move and Ability.');
 if(replay&&!equal(replay.choice,c))throw Error('Restore the original All In choices; its saved consequence cannot be redrawn.');
 const s=game.state,p=s.pokemonRecords.find(p=>p.id===c.pokemonId),pokemon=structuredClone(p);
 if(s.lingeringStatuses?.some(status=>status.id==='all-in:'+roll.id))throw Error('This All In result is already committed.');
 for(const buff of [{type:'levelBonus',amount:5,label:'+5 Levels'},{type:'moveGrant',mode:'specific-moves',moveNames:[c.move],pokemonRecordId:p.id,sourceLabel:'All In'},{type:'abilityGrant',abilityName:c.ability}])(pokemon.effectBuffs||=[]).push({...buff,id:crypto.randomUUID(),sourceType:'victory-road',sourceName:'All In',sourceEffectId:roll.id,status:'active',duration:'permanent',clearable:true,series:s.series,gym:s.gym,createdAt:now});
 const status={id:'all-in:'+roll.id,type:'arena-trap',name:'All In',status:'active',sourceType:'victory-road',sourceEffectId:roll.id,actorPlayerId:roll.playerId,targetPlayerId:roll.playerId,targetPokemonId:p.id,applicationScope:'rosterInstance',affectedRosterInstanceIds:[p.id],series:s.series,gym:Number(s.gym),persistsAcrossSeries:true,payload:{allIn:true,startsAfterGyms:1,coveredGyms:4,completedGymKeys:[],mustBeBrought:true,forcedTeamMember:true,curseImmune:true}};
 let outcome=replay?.outcome;if(!outcome){const n=random();if(!Number.isFinite(n)||n<0||n>=1)throw Error('Invalid All In consequence draw.');outcome=outcomes[Math.floor(n*outcomes.length)];}
 if(!outcomes.includes(outcome))throw Error('Invalid saved All In consequence.');
 const state={...s,pokemonRecords:s.pokemonRecords.map(r=>r.id===p.id?pokemon:r),lingeringStatuses:[...(s.lingeringStatuses||[]),status]};
 return {state,record:{rollId:roll.id,playerId:roll.playerId,choice:structuredClone(c),outcome,status:'pending',createdAt:now,changes:[{field:'pokemonRecords',id:p.id,before:structuredClone(p),after:structuredClone(pokemon)},{field:'lingeringStatuses',id:status.id,before:undefined,after:structuredClone(status)}]}};
}
function completedKeys(s,status){
 const regions=s.seriesOrder?.length?s.seriesOrder:order,start=regions.indexOf(status.series);
 if(start<0)throw Error('All In requires its original Series in the Saga order.');
 return [...new Set((s.gymResults||[]).filter(r=>r.finalizedAt&&!r.undone&&regions.includes(r.series)&&Number.isInteger(Number(r.gym))&&Number(r.gym)>=1&&Number(r.gym)<=9&&(regions.indexOf(r.series)>start||r.series===status.series&&Number(r.gym)>Number(status.gym)))
 .sort((a,b)=>regions.indexOf(a.series)-regions.indexOf(b.series)||Number(a.gym)-Number(b.gym)).map(r=>r.series+':G'+Number(r.gym)))];
}
function settle(s,now){
 const changes=[],statuses=(s.lingeringStatuses||[]).map(status=>{
  if(!status.payload?.allIn||status.status!=='active')return status;
  if(![2,4].includes(status.payload.coveredGyms))throw Error('Invalid All In covered-Gym duration.');
  const keys=completedKeys(s,status),after={...status,payload:{...status.payload,completedGymKeys:keys.slice(0,status.payload.coveredGyms)}};
  if(keys.length>=status.payload.coveredGyms)Object.assign(after,{status:'expired',expiredAt:now,expirationReason:'All In covered Gyms completed'});
  if(equal(after,status))return status;changes.push({field:'lingeringStatuses',id:status.id,before:structuredClone(status),after:structuredClone(after)});return after;
 });return {state:changes.length?{...s,lingeringStatuses:statuses}:s,patch:{changes}};
}
function reason(s,patch){return (patch?.changes||[]).some(c=>!equal((s[c.field]||[]).find(r=>r.id===c.id),c.after))?'Reverse later All In development or lifecycle changes first.':'';}
function reverse(s,patch){const why=reason(s,patch);if(why)throw Error(why);let state={...s};for(const c of [...(patch?.changes||[])].reverse())state[c.field]=c.before===undefined?(state[c.field]||[]).filter(r=>r.id!==c.id):(state[c.field]||[]).map(r=>r.id===c.id?structuredClone(c.before):r);return state;}
module.exports={outcomes,candidates,prepare,settle,reason,reverse,completedKeys};

'use strict';
const D=require('./victory-road-discovery'),dup=require('./random-acquisition-pool'),equal=require('node:util').isDeepStrictEqual;
const supported=r=>r?.gateId==='discovery'&&['swarm','type-radar'].includes(r.sliceId);
const routeSeries=s=>s.v2?.routeEncounterBySeriesId?.[s.series];
const known=(r,id)=>new Set([...(r.publicDiscoveryResidentIds||[]),...(r.privateKnowledgeByPlayerId?.[id]||[])]);
function routes(s,id){if(require('./temporary-vending-rules').locationBlocked(s,id,'routes'))return [];return (routeSeries(s)?.routes||[]).filter(r=>r.routeNumber>=1&&r.routeNumber<=9&&r.residents?.length);}
function residents(r){return r.residents.filter(p=>p.permanent!==false&&!require('./pokemon-acquisition-rules').isBattleOnly(p.displayName||p.speciesId));}
function types(p){return p.types||require('pokemon-showdown').Dex.species.get(require('./pokemon-identity').normalizePokemonApiName(p.displayName||p.speciesId)).types||[];}
function option(r,p){return {routeId:r.routeId,residentId:p.residentId,name:p.displayName||p.speciesId};}
function swarmPool(s,roll,routeId=roll.pokemonBatch?.routeId){const r=routes(s,roll.playerId).find(r=>r.routeId===routeId);if(!r)return [];return dup.filter(residents(r),s,roll.playerId).map(p=>({...option(r,p),hidden:!known(r,roll.playerId).has(p.residentId)}));}
function draw(s,roll,routeId,random=()=>require('node:crypto').randomInt(0x100000000)/0x100000000){
 const pool=swarmPool(s,roll,routeId);if(!pool.length)throw Error('No eligible residents remain on this Route. Choose another eligible Route.');
 const shuffle=rows=>{for(let i=rows.length-1;i>0;i--){const n=random();if(!Number.isFinite(n)||n<0||n>=1)throw Error('Invalid Swarm draw.');const j=Math.floor(n*(i+1));[rows[i],rows[j]]=[rows[j],rows[i]];}return rows;};
 return {routeId,tier:'Swarm',options:[...shuffle(pool.filter(p=>p.hidden)),...shuffle(pool.filter(p=>!p.hidden))].slice(0,6).map(({hidden,...p})=>p)};
}
function valid(s,roll,batch){const pool=swarmPool(s,roll,batch?.routeId);return batch?.routeId===roll.pokemonBatch?.routeId&&batch.options?.length===Math.min(6,pool.length)&&batch.options.length>0&&new Set(batch.options.map(p=>p.residentId)).size===batch.options.length&&batch.options.every(p=>pool.some(({hidden,...q})=>equal(p,q)));}
function reveal(s,playerId,options){
 const source=routeSeries(s),patches=[];
 const updated=source.routes.map(r=>{const ids=options.filter(o=>o.routeId===r.routeId).map(o=>o.residentId);if(!ids.length)return r;
  if(ids.some(id=>!residents(r).some(p=>p.residentId===id)))throw Error('A saved resident no longer exists.');
  const after={...r,privateKnowledgeByPlayerId:{...r.privateKnowledgeByPlayerId,[playerId]:[...new Set([...(r.privateKnowledgeByPlayerId?.[playerId]||[]),...ids])].sort()}};
  patches.push({series:s.series,routeId:r.routeId,before:structuredClone(r),after:structuredClone(after)});return after;});
 return {state:{...s,v2:{...s.v2,routeEncounterBySeriesId:{...s.v2.routeEncounterBySeriesId,[s.series]:{...source,revision:Number(source.revision||0)+1,routes:updated}}}},patches};
}
function radar(s,roll,type){
 if(typeof type!=='string'||!require('pokemon-showdown').Dex.types.get(type).exists)throw Error('Choose a Pokemon Type.');
 const options=routes(s,roll.playerId).flatMap(r=>residents(r).filter(p=>types(p).some(t=>t.toLowerCase()===type.toLowerCase())).map(p=>option(r,p)));
 if(!options.length)throw Error('No matching residents exist on accessible Routes. Choose another Type.');
 const result=reveal(s,roll.playerId,options);return {...result,radar:{type,options}};
}
function accept(game,rollId){const roll=game.victoryRoad.rolls.find(r=>r.id===rollId);if(roll.sliceId!=='swarm')return game;
 const accessible=new Set(routes(game.state,roll.playerId).map(r=>r.routeId));if(!accessible.has(roll.pokemonBatch.routeId))throw Error('The saved Route is no longer accessible.');
 const result=reveal(game.state,roll.playerId,roll.pokemonBatch.options);
 return {...game,state:result.state,victoryRoad:{...game.victoryRoad,rolls:game.victoryRoad.rolls.map(r=>r.id===rollId?{...r,routeChoicePatches:result.patches}:r)}};
}
function claim(s,roll,choices,now,{onAcquire}={}){
 const swarm=roll.sliceId==='swarm',options=swarm?roll.pokemonBatch?.options:roll.radar?.options;let patches=roll.routeChoicePatches;
 if((roll.routeChoicesUndone||roll.screechGuaranteed)&&options){const restored=reveal(s,roll.playerId,options);s=restored.state;patches=restored.patches;}
 if(!patches||!options||swarm&&!roll.pokemonAcceptedAt)throw Error('Resolve the saved discovery choices first.');
 if(!Array.isArray(choices)||choices.length>(swarm?2:1)||(!swarm&&choices.length!==1)||new Set(choices.map(c=>JSON.stringify([c.routeId,c.residentId]))).size!==choices.length||choices.some(c=>Object.keys(c).some(k=>!['routeId','residentId'].includes(k))||!options.some(p=>p.routeId===c.routeId&&p.residentId===c.residentId)))throw Error('Choose different offered residents only.');
 if(roll.routeChoiceSelection&&!equal(roll.routeChoiceSelection,choices))throw Error('Restore the previously confirmed choices.');
 if(choices.some(c=>!routes(s,roll.playerId).some(r=>r.routeId===c.routeId)))throw Error('A selected Route is no longer accessible.');
 let state=s;const acquisitions=[],remaining=new Map(patches.map(p=>[p.routeId,p]));
 for(let i=0;i<choices.length;i++){
  const c=choices[i],route=routeSeries(state).routes.find(r=>r.routeId===c.routeId),patch=remaining.get(c.routeId)||{series:s.series,routeId:c.routeId,before:structuredClone(route),after:structuredClone(route)};
  const acquired=D.acquire(state,{...roll,id:roll.id+':'+i,discovery:{routeId:c.routeId,residentIds:options.filter(o=>o.routeId===c.routeId).map(o=>o.residentId)}},[{residentId:c.residentId}],patch,now);
  if(onAcquire)onAcquire(acquired.state,acquired.patch,i);
  state=acquired.state;acquisitions.push(acquired.patch);remaining.delete(c.routeId);
 }
 return {state,patches:[...remaining.values(),...acquisitions]};
}
function reason(s,patches){let state=s;for(const p of [...patches].reverse()){const blocked=D.reason(state,p);if(blocked)return blocked;state=D.undo(state,p);}return '';}
function undo(s,patches){let state=s;for(const p of [...patches].reverse())state=D.undo(state,p);return state;}
function view(s,roll){return {rollId:roll.id,sliceId:roll.sliceId,completed:roll.rewardStatus==='completed',guaranteed:roll.screechGuaranteed===true,ready:roll.sliceId==='swarm'?Boolean(roll.pokemonAcceptedAt):Boolean(roll.radar),started:Boolean(roll.pokemonBatch||roll.radar),options:roll.sliceId==='swarm'?(roll.pokemonAcceptedAt?roll.pokemonBatch.options:[]):roll.radar?.options||[],routes:routes(s,roll.playerId).filter(r=>swarmPool(s,roll,r.routeId).length).map(r=>({routeId:r.routeId,routeNumber:r.routeNumber})),types:require('pokemon-showdown').Dex.types.all().filter(t=>t.exists).map(t=>t.name)};}
module.exports={supported,routes,swarmPool,draw,valid,radar,accept,claim,reason,undo,view};

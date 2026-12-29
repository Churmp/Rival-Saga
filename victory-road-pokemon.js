'use strict';
const forms=require('./team-form-rules'),duplicates=require('./random-acquisition-pool'),equal=require('node:util').isDeepStrictEqual;
const definitions={'draft-pick':{increase:1,count:5},'rare-sighting':{increase:2,count:3},'lottery-pick':{increase:3,count:1},'momentum-next-tier':{increase:1,count:1}};
const supported=r=>r?.gateId==='mastery'&&['experimentation','move-draft','ability-draft'].includes(r.sliceId)||r?.gateId==='discovery'&&(r.sliceId==='swarm'||r.sliceId!=='momentum-next-tier'&&Boolean(definitions[r.sliceId]));
let catalog;
function pool(state,roll,{excludeOwned=true}={}){
 if(roll.sliceId==='swarm')return {count:1,options:require('./victory-road-route-choices').swarmPool(state,roll)};
 const rule=definitions[roll.sliceId];if(!rule)throw Error('Unsupported Pokemon reward.');
 const tier=roll.pokemonBatch?.tier||forms.tierName(forms.tierIndex(forms.personalNaturalTier(state,roll.playerId,roll.gym))+rule.increase);
 catalog ||= require('./pokemon-balance-tiers').rows.filter(p=>require('pokemon-showdown').Dex.species.get(require('./pokemon-identity').normalizePokemonApiName(p.displayName)).exists).map(p=>({...p,speciesId:duplicates.key(p.displayName),battleTierLabel:p.balanceTierLabel}));
 const map=forms.buildTierMap({...require('./pokemon-balance-tiers'),overrides:state.pokemonTierOverrides||{},key:duplicates.key,normalizeName:require('./pokemon-identity').normalizePokemonName,displayName:String});
 const eligible=(excludeOwned?duplicates.filter(catalog,state,roll.playerId):catalog).filter(p=>!require('./pokemon-acquisition-rules').isBattleOnly(p.displayName)&&forms.tierIndex(map[duplicates.key(p.displayName)]?.balanceTierLabel||p.battleTierLabel)===forms.tierIndex(tier));
 return {tier,count:rule.count,options:[...new Map(eligible.map(p=>[duplicates.key(p.displayName),{speciesId:p.speciesId,name:p.displayName}])).values()]};
}
function draw(state,roll,random=()=>require('node:crypto').randomInt(0x100000000)/0x100000000){
 if(roll.sliceId==='swarm')return require('./victory-road-route-choices').draw(state,roll,roll.pokemonBatch?.routeId,random);
 const p=pool(state,roll);if(p.options.length<p.count)throw Error(`Only ${p.options.length} eligible species remain; ${p.count} distinct choices are required. No duplicate fallback is authorized.`);
 const options=[...p.options],chosen=[];while(chosen.length<p.count){const n=random();if(!Number.isFinite(n)||n<0||n>=1)throw Error('Invalid random draw.');chosen.push(options.splice(Math.floor(n*options.length),1)[0]);}
 return {tier:p.tier,options:chosen};
}
function valid(state,roll,batch){if(['experimentation','move-draft','ability-draft'].includes(roll.sliceId))return require('./victory-road-experimentation').valid(state,roll,batch);if(roll.sliceId==='swarm')return require('./victory-road-route-choices').valid(state,roll,batch);const p=pool(state,roll);return batch?.tier===p.tier&&batch.options?.length===p.count&&new Set(batch.options.map(x=>x.speciesId)).size===p.count&&batch.options.every(x=>p.options.some(y=>equal(x,y)));}
function grant(state,roll,choices,now){
 const batch=roll.pokemonBatch;if(!batch||!roll.pokemonAcceptedAt)throw Error('Accept the saved Pokemon result first.');
 let selected;
 if(roll.sliceId==='lottery-pick'){if(choices?.length)throw Error('Lottery Pick does not permit selection.');selected=batch.options[0];}
 else {if(!Array.isArray(choices)||choices.length!==1||Object.keys(choices[0]).some(k=>k!=='speciesId'))throw Error('Choose one saved Pokemon.');selected=batch.options.find(p=>p.speciesId===choices[0].speciesId);}
 if(roll.pokemonSelectionId&&selected?.name!==roll.pokemonSelectionId)throw Error('Restore the same previously confirmed Pokemon.');
 if(!selected)throw Error('Choose one saved Pokemon.');
 const player=state.players.find(p=>p.id===roll.playerId),acquisitionId=`vr-pokemon:${roll.id}`;
 const result={resultId:acquisitionId,opportunityId:acquisitionId,currentRevision:1,revisions:[{revisionNumber:1,speciesId:selected.speciesId,displayName:selected.name,battleTier:{id:batch.tier.toLowerCase().replaceAll(' ','-'),label:batch.tier}}]};
 const pokemon=require('./versions/next-action-phase/implementation/route-pokemon-acquisition').createCanonicalRoutePokemonRecord({players:[player],pokemonRecords:[]},{playerId:roll.playerId,seriesId:roll.series,routeNumber:roll.gym,result,acquisitionId,now}).pokemon;
 const sourceType=roll.sliceId==='momentum-next-tier'?'momentum-wheel':'victory-road';
 delete pokemon.routeEncounterMetadata;pokemon.acquisitionMetadata={sourceType,rollId:roll.id,sliceId:roll.sliceId};pokemon.source=sourceType==='momentum-wheel'?'Momentum Wheel':'Victory Road';
 if(state.pokemonRecords?.some(p=>p.id===pokemon.id))throw Error('This Pokemon has already been granted.');
 return {state:{...state,pokemonRecords:[...(state.pokemonRecords||[]),pokemon],players:state.players.map(p=>p.id===player.id?{...p,pokemonIds:[...(p.pokemonIds||[]),pokemon.id],pokemon:[...(p.pokemon||[]),pokemon.name]}:p)},patch:{pokemon:structuredClone(pokemon)}};
}
function reason(state,patch){const drawReason=require('./class-fighting-draw').reason({state},patch.fightingDraw,{payments:false});if(drawReason)return drawReason;const bountyReason=require('./modifier-acquisition-rewards').undoReason(state,patch.bounty);if(bountyReason)return bountyReason;if(!equal(state.pokemonRecords?.find(p=>p.id===patch.pokemon.id),patch.pokemon))return 'Reverse later changes to the awarded Pokemon first.';if([state.teambuilder,state.battleTeams].some(v=>JSON.stringify(v||{}).includes(JSON.stringify(patch.pokemon.id))))return 'Remove this Pokemon from team selections first.';return '';}
function undo(state,patch){
 const next={...state,players:state.players.map(p=>p.id===patch.pokemon.trainerId?{...p}:p)};
 require('./class-fighting-draw').reverse({state:next},patch.fightingDraw,{payments:false});
 require('./class-fighting-draw').reverse({state:next},patch.flockBonus,{payments:false});
 const records=next.pokemonRecords.filter(p=>p.id!==patch.pokemon.id);
 return {...next,pokemonRecords:records,players:next.players.map(p=>p.id===patch.pokemon.trainerId?{...p,pokemonIds:(p.pokemonIds||[]).filter(id=>id!==patch.pokemon.id),pokemon:records.filter(r=>r.trainerId===p.id&&r.status==='Active').map(r=>r.name)}:p)};
}
module.exports={supported,pool,draw,valid,grant,reason,undo};

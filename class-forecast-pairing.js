'use strict';
const {isDeepStrictEqual:equal}=require('node:util');
const {randomUUID}=require('node:crypto');
const classes=require('./class-ability-source');
const roster=require('./team-rule-context');
const data=require('./pokemon-build-data');
const price=3000,ability='parasol-lady.forecast-pairing',type='forecast-pairing';
const blocked=new Set(['Orichalcum Pulse','Mega Sol']);
const gym=s=>s.series+':G'+Number(s.gym);
const choices=(s,id)=>(s.forecastPairings||[]).filter(r=>r.playerId===id&&r.gymId===gym(s));
const key=(kind,name)=>kind+':'+name;
const policy=require('./encounter-customization-rules');
// The December pool contains no Apex entries. Never grant a Type Package exception.
function legal({kind,name},s){
  return policy.allowed(kind,name,false,require('./token-control-effects').customizationLegality,s);
}

function owned(s,id){
  const seen=new Set(),ambiguous=new Set();
  for(const p of s.pokemonRecords||[]){
    if(seen.has(p.id))ambiguous.add(p.id);
    seen.add(p.id);
  }
  return roster.activeRoster(s,id).filter(p=>p.id&&!ambiguous.has(p.id)&&!p.rental&&!p.classLease&&!p.reserved&&
    !p.breederStatus?.status&&!p.dragonDenStatus?.status&&!p.silphCoStatus?.status);
}
function editable(game,id){
  const s=game.state;
  return require('./perk-battle-choices').teamBuilding(s,id)&&!game.serverLockedTeams?.[gym(s)]?.includes(id);
}

// Configuration is supplied by the server at initialization, never by a command or a save.
function create({moves,abilities,distinctRecipients,distinctEntries}){
  if(typeof distinctRecipients!=='boolean'||typeof distinctEntries!=='boolean')throw Error('Missing Forecast selection rules.');
  const entries=new Map();
  for(const [kind,names,catalog] of [['move',moves,data.moves],['ability',abilities,data.abilities]]){
    const known=new Set(Object.values(catalog).map(row=>row.name));
    for(const name of names){
      if(blocked.has(name)||!known.has(name)||entries.has(key(kind,name)))throw Error('Invalid Forecast Pool entry: '+name);
      entries.set(key(kind,name),{kind,name});
    }
  }
  function view(game,id,copySource){
    const s=game.state;
    if(!entries.size||!editable(game,id))return null;
    const src=copySource||classes.forAbility(s,id,ability);
    if(!src?.record)return null;
    const used=choices(s,id);
    if(used.length>=2)return null;
    const available=[...entries.values()].filter(entry=>legal(entry,s)&&(!distinctEntries||!used.some(r=>r.name===entry.name&&r.kind===entry.kind)));
    const recipients=owned(s,id).filter(p=>!distinctRecipients||!used.some(r=>r.pokemonId===p.id));
    if(!available.length||!recipients.length)return null;
    return {playerId:id,instanceId:src.instanceId,price,remaining:src.roleId?1:2-used.length,entries:available,recipientIds:recipients.map(p=>p.id)};
  }
  function execute(game,userId,c,now=new Date().toISOString(),copySource){
    const fail=(error,status=409)=>({ok:false,status,error});
    const {playerId,requestId,gymId,pokemonId,instanceId,kind,name}=c;
    if(!userId||!require('./room-authority').controlledTrainerIds(game,userId).includes(playerId))return fail('Only the owner can use Forecast Pairing.',403);
    if(c.command!==type||[requestId,gymId,pokemonId,instanceId,kind,name].some(x=>typeof x!=='string'||!x.trim())||requestId.length>160)return fail('Invalid Forecast Pairing request.',400);
    const fingerprint=JSON.stringify([type,playerId,gymId,instanceId,pokemonId,kind,name]);
    const prior=game.playerTeamReceipts?.find(r=>r.userId===userId&&r.requestId===requestId);
    if(prior)return prior.fingerprint===fingerprint?{ok:true,game,duplicate:true}:fail('Request already used.');
    const s=game.state;
    if(c.expectedVersion!==game.version||gymId!==gym(s)||require('./provisional-declaration-runtime').blockingActivity(s))return fail('Refresh Team Building and finish pending interactions.');
    const option=view(game,playerId,copySource);
    if(!option||option.instanceId!==instanceId||!option.recipientIds.includes(pokemonId)||
      !option.entries.some(row=>row.kind===kind&&row.name===name))return fail('Choose an eligible recipient and an available Forecast Pool entry before Team Lock.');
    const player=s.players.find(p=>p.id===playerId);
    if(!Number.isSafeInteger(player.balance)||player.balance<price)return fail('Forecast Pairing costs $3,000 per selection.');
    const id=type+':'+randomUUID(),sourceName='Forecast Pairing';
    const selection={id,playerId,gymId,instanceId,pokemonId,kind,name};
    const buff={id,type:kind==='move'?'moveGrant':'abilityGrant',sourceType:type,sourceName,sourceLabel:sourceName,
      sourceEffectId:id,sourcePlayerId:playerId,pokemonRecordId:pokemonId,classInstanceId:instanceId,series:s.series,gym:s.gym,
      duration:'gym',status:'active',clearable:true,createdAt:now,label:sourceName+' · '+name,
      ...(kind==='move'?{mode:'specific-moves',moveNames:[name]}:{abilityName:name})};
    const ledger={id,playerId,amount:-price,balanceBefore:player.balance,balanceAfter:player.balance-price,
      direction:'spend',sourceType:type,sourceLabel:sourceName,series:s.series,gym:s.gym,phase:'battle',timestamp:now};
    const next=structuredClone(game),state=next.state,p=state.pokemonRecords.find(p=>p.id===pokemonId);
    const d={id,type:'undoForecastPairing',playerId,series:s.series,gym:s.gym,status:'available',selection,ledger,buff,hadBuffs:Array.isArray(p.effectBuffs)};
    (p.effectBuffs||=[]).push(structuredClone(buff));
    state.players.find(p=>p.id===playerId).balance=ledger.balanceAfter;
    (state.moneyLedger||=[]).unshift(ledger);
    (state.forecastPairings||=[]).push(selection);
    (state.log||=[]).unshift({id,playerId,type,category:'classes',action:'class',series:s.series,gym:s.gym,phase:'battle',
      timestamp:now,undoable:true,item:'Forecast Pairing purchased for $3,000.'});
    (next.undoFoundation||={decisions:[],requests:[],receipts:[]}).decisions.push(d);
    (next.playerTeamReceipts||=[]).push({userId,requestId,fingerprint,forecastSelection:structuredClone(selection)});
    next.version++;next.updatedAt=now;
    return {ok:true,game:next};
  }
  // Pairing grants can expire at cleanup. Eligibility comes from the two
  // paid decisions, never a currently visible buff or matching species.
  function transferOptions(game,id,resuming=false,copySource,continuationId){
    const s=game.state,timing=require('./provisional-declaration-runtime');
    if(timing.phaseStateRecord(s)?.flowState!=='endGym'||(!resuming&&timing.blockingActivity(s)))return null;
    const src=copySource||classes.forAbility(s,id,'parasol-lady.forecast-transfer',undefined,continuationId);
    const player=s.players.find(p=>p.id===id);
    if(!src?.record||!Number.isSafeInteger(player?.balance)||player.balance<5000)return null;
    const pair=choices(s,id);
    if(pair.length!==2||new Set(pair.map(r=>r.id)).size!==2||new Set(pair.map(r=>r.pokemonId)).size!==2)return null;
    const mons=owned(s,id);
    const materials=pair.map(r=>mons.find(p=>p.id===r.pokemonId));
    if(materials.some(p=>!p||require('./perk-runtime').linkedAssignment(s,p.id)||p.paintedCopy||p.teamLocked)||pair.some(r=>!entries.has(key(r.kind,r.name))||
      !game.playerTeamReceipts?.some(receipt=>equal(receipt.forecastSelection,r))))return null;
    if(game.undoFoundation?.decisions?.some(d=>d.type==='undoForecastTransfer'&&d.status!=='undone'&&d.playerId===id&&d.series===s.series&&d.gym===s.gym))return null;
    const recipientIds=mons.filter(p=>!materials.includes(p)).map(p=>p.id);
    if(!recipientIds.length)return null;
    return {playerId:id,instanceId:src.instanceId,price:5000,recipientIds,
      selections:pair.map(({id,pokemonId,kind,name})=>({id,pokemonId,kind,name})),legalIds:pair.filter(r=>legal(r,s)).map(r=>r.id)};
  }
  return {view,execute,transferOptions};
}
function reason(game,d){
  const s=game.state,id=d.playerId;
  if(!editable(game,id)||!equal(choices(s,id).at(-1),d.selection))return 'Undo later selections or Team Lock first.';
  const p=owned(s,id).find(p=>p.id===d.selection.pokemonId);
  if(!equal(p?.effectBuffs?.find(b=>b.id===d.id),d.buff))return 'Restore the paired Pokémon and its grant first.';
  if(!equal(s.moneyLedger?.find(r=>r.id===d.id),d.ledger)||s.players.find(r=>r.id===id)?.balance!==d.ledger.balanceAfter)return 'Undo later payments first.';
  return '';
}
function reverse(game,d){
  const error=reason(game,d);
  if(error)throw Error(error);
  const s=game.state,p=s.pokemonRecords.find(r=>r.id===d.selection.pokemonId);
  p.effectBuffs=p.effectBuffs.filter(b=>b.id!==d.id);
  if(!d.hadBuffs&&!p.effectBuffs.length)delete p.effectBuffs;
  s.players.find(r=>r.id===d.playerId).balance=d.ledger.balanceBefore;
  s.moneyLedger=s.moneyLedger.filter(r=>r.id!==d.id);
  s.forecastPairings=s.forecastPairings.filter(r=>r.id!==d.id);
}
function snapshotConflict(game,next){
  const forecast=r=>r.sourceType===type||r.sourceType==='forecast-transfer';
  const rows=s=>[s.forecastPairings||[],(s.moneyLedger||[]).filter(forecast),
    (s.pokemonRecords||[]).flatMap(p=>(p.effectBuffs||[]).filter(forecast).map(b=>[p.id,b])).sort((a,b)=>String(a[1].id).localeCompare(String(b[1].id)))];
  return equal(rows(game.state||{}),rows(next))?'':'Forecast grants and payments require a server command.';
}
const production=create({
  moves:["Sunny Day","Rain Dance","Sandstorm","Snowscape","Chilly Reception","Solar Beam","Solar Blade","Growth","Hydro Steam","Morning Sun","Moonlight","Synthesis","Thunder","Hurricane","Electro Shot","Bleakwind Storm","Wildbolt Storm","Sandsear Storm","Blizzard","Aurora Veil","Shore Up","Weather Ball"],
  abilities:["Drought","Drizzle","Sand Stream","Snow Warning","Sand Spit","Desolate Land","Primordial Sea","Delta Stream","Chlorophyll","Solar Power","Leaf Guard","Harvest","Flower Gift","Protosynthesis","Swift Swim","Rain Dish","Hydration","Dry Skin","Sand Rush","Sand Force","Sand Veil","Slush Rush","Ice Body","Snow Cloak","Cloud Nine","Air Lock","Overcoat"],
  distinctRecipients:true,distinctEntries:false
});
module.exports={...production,create,reason,reverse,snapshotConflict,choices};

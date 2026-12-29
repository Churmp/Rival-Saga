'use strict';
const {Dex}=require('pokemon-showdown');
const {normalizePokemonApiName}=require('./pokemon-identity');

function focusOptions(state,playerId){
  const counts=new Map();
  const loans=new Set((state.rosterLoans||[]).filter(row=>row.status==='active').map(row=>row.pokemonId));
  for(const pokemon of state.pokemonRecords||[]){
    if(pokemon.trainerId!==playerId||['Removed','Released'].includes(pokemon.status)||pokemon.rental||pokemon.classLease||loans.has(pokemon.id))continue;
    const species=Dex.species.get(normalizePokemonApiName(pokemon.currentSpecies||pokemon.name));
    const typing=species.exists?species.types:null;
    if(!typing?.length)throw Error('Restore the roster species before choosing a Campaign Focus Type.');
    for(const type of typing)counts.set(type,(counts.get(type)||0)+1);
  }
  const threshold=[...counts.values()].some(count=>count>=2)?2:1;
  return [...counts.keys()].filter(type=>counts.get(type)>=threshold).sort();
}

function choiceWindow(flow){
  const campaign=flow?.generation?.campaign;
  if(flow?.stage!=='modifiers'||!campaign?.active)return null;
  if(campaign.focusChoices && campaign.choiceAttempt===flow.generation.attempts.length)return campaign;
  return campaign.focusTypes?.length?null:campaign;
}

function choose(flow,state,body){
  const current=choiceWindow(flow);
  if(!current)throw Error('The Campaign Focus choices have closed.');
  const player=state.players.find(p=>p.id===body.playerId);
  if(!player)throw Error('Choose a current Trainer.');
  const choices={...current.focusChoices};
  if(body.command==='focus-reopen'){
    if(!Object.hasOwn(choices,player.id))throw Error('This Trainer has no saved Focus Type.');
    delete choices[player.id];
  }else{
    if(Object.hasOwn(choices,player.id)||!focusOptions(state,player.id).includes(body.targetId))throw Error('Choose an eligible roster Type for this Trainer.');
    choices[player.id]=body.targetId;
  }
  const focus=state.players.map(p=>choices[p.id]);
  flow.generation={...flow.generation,campaign:{...current,focusChoices:choices,choiceAttempt:flow.generation.attempts.length,focusTypes:focus.every(Boolean)?focus:[]}};
  return body.command==='focus-reopen'?'Reopened '+player.name+'’s Campaign Focus choice.':player.name+' chose '+body.targetId+' as their Campaign Focus Type.';
}

function carry(state,instances,now){
  const order=state.seriesOrder?.length?state.seriesOrder:['Kanto','Johto','Hoenn','Sinnoh','Unova','Kalos','Alola','Galar','Paldea'];
  const seriesIndex=order.indexOf(state.series);
  const previousKey=Number(state.gym)>1?state.series+':G'+(state.gym-1):seriesIndex>0?order[seriesIndex-1]+':G9':null;
  const prior=(state.modifierInstances||[]).find(row=>row.modifierId==='monotype-campaign'&&row.status==='expired'&&
    row.parameters?.remainingGyms>1&&row.gymKey===previousKey);
  if(!prior)return null;
  const def=require('./modifier-selection').catalog.entries.find(row=>row.id==='monotype-cup');
  const cup=state.gym>=def.earliestGym&&!instances.some(row=>def.hardConflictIds.includes(row.modifierId)&&['active','resolved','pending'].includes(row.status))&&
    !require('./modifier-party-types').firstTrainerWithoutLegalParty(state,'monotype-cup',now);
  const gymKey=state.series+':G'+state.gym,modifierId=cup?'monotype-cup':'monotype-campaign';
  const campaign=cup?null:{active:true,remainingGyms:prior.parameters.remainingGyms-1,focusTypes:[...prior.parameters.focusTypes]};
  const instance={instanceId:prior.id+':'+gymKey,modifierId,gymKey,series:state.series,gym:state.gym,
    source:'campaign',carryoverOrigin:prior.gymKey,activationOrder:instances.length+1,parameters:campaign||{},
    contributesToLoad:true,parentInstanceId:null,status:'active',suppressed:false,expiresAt:{boundary:'gym-end',series:state.series,gym:state.gym}};
  return {instance,campaign};
}

// Project the generation-owned result into the existing Party and Gym-end ledgers.
function publish(game,generation){
  const selected=generation.instances.find(row=>['monotype-cup','monotype-campaign'].includes(row.modifierId)&&row.status==='active'&&!row.suppressed);
  if(!selected)return;
  const parameters=selected.modifierId==='monotype-campaign'?generation.campaign:selected.parameters;
  const prior=(game.state.modifierInstances||[]).find(row=>row.id===selected.instanceId);
  if(prior&&require('node:util').isDeepStrictEqual(prior.parameters,parameters))return;
  const instance={...selected,id:selected.instanceId,parameters:structuredClone(parameters)};
  game.state.modifierInstances=[...(game.state.modifierInstances||[]).filter(row=>row.id!==instance.id),instance];
  const ledger=game.modifierEffectLedger||{schemaVersion:1,receipts:[],events:[],instances:[]};
  game.modifierEffectLedger={...ledger,instances:[...ledger.instances.filter(row=>row.id!==instance.id),structuredClone(instance)]};
}

function focusTypes(game){
  const state=game.state,gymKey=state.series+':G'+state.gym;
  const session=[game.openingFlowLedger?.generation,...(game.modifierGenerationLedger?.sessions||[])]
    .find(row=>row?.gymKey===gymKey&&row.campaign?.active);
  const instance=(state.modifierInstances||[]).find(row=>row.gymKey===gymKey&&row.modifierId==='monotype-campaign'&&
    ['active','expired'].includes(row.status)&&!row.suppressed);
  if(!session&&!instance)return null;
  const focus=session?.campaign.focusTypes??instance?.parameters?.focusTypes;
  if(!Array.isArray(focus)||focus.length!==state.players.length||!state.players.length||
    !Array.from(focus).every(type=>typeof type==='string'&&Dex.types.get(type).exists&&Dex.types.get(type).name===type&&!['Stellar','???'].includes(type)))
    throw Error('Finish assigning a Campaign Focus Type for each Trainer.');
  return [...focus];
}
module.exports={focusOptions,carry,publish,choiceWindow,choose,focusTypes};

'use strict';
function prepare(game,actorId='a',offenderId='b'){
 const s=game.state,key=s.series+':G'+Number(s.gym),players=s.players;
 s.phaseState={[key]:{currentPhase:'battle',battlePhase:{substep:'teamPreview'}}};
 s.pokemonRecords=players.flatMap(p=>Array.from({length:6},(_,i)=>({id:p.id+'-revenge-'+i,name:p.id===actorId?'Gible':'Abra',trainerId:p.id,status:'Active',rosterType:'Active'})));
 game.serverLockedTeams={[key]:players.map(p=>p.id)};
 s.battleTeams={[key]:Object.fromEntries(players.map(p=>[p.id,{locked:true,lockedSlots:s.pokemonRecords.filter(r=>r.trainerId===p.id).map((r,i)=>({pokemonRecordId:r.id,selectedBattleSpecies:r.name,setSnapshot:{item:i<2?'Leftovers':'',itemInventoryItemId:i<2?p.id+'-item-'+i:''}}))}]))};
 for(const p of players){p.inventory||=[];p.pokemonIds=s.pokemonRecords.filter(r=>r.trainerId===p.id).map(r=>r.id);for(let i=0;i<2;i++)p.inventory.push({id:p.id+'-item-'+i,name:'Leftovers',type:'ITEM',category:'Item'});}
 const source={id:'revenge-qualifying-curse',actorPlayerId:offenderId,series:s.series,gym:s.gym,resolution:'resolved',status:'resolved',payload:{tokenId:'toxic-curse',consumptionRecordId:'curse-spent'}};
 (s.interactionEvents||=[]).push(source);
 (game.refereeDeclarationReceipts||={})[source.id]={identity:JSON.stringify([source.id,'curse-spent',offenderId])};
 (game.refereeResolutionReceipts||={})['curse-resolution']={identity:JSON.stringify([source.id,'event:'+source.id,offenderId]),resolution:{result:'resolved'}};
 (s.lingeringStatuses||=[]).push({id:'revenge-curse',type:'curse-toxic-orb',status:'active',series:s.series,gym:s.gym,durationGyms:2,sourceEffectId:source.id,applicationScope:'globalSpecies',speciesName:'Gible',targetPokemonName:'Gible'});
 require('../revenge-evidence').capture(game,'preview');require('../revenge-equipment').capture(game,'preview');
 game.battlePreparationReceipts=[{gymId:key,requestId:'revenge-preview',broughtPokemonByPlayer:require('../completed-battle-targets').capturePreview(s,key)}];
 s.phaseState[key]={currentPhase:'shop',flowState:'shopping'};s.gymResults=[{series:s.series,gym:s.gym}];s.battleRecords=[];
 for(let i=0;i<players.length;i++)for(let j=i+1;j<players.length;j++)s.battleRecords.push({id:'battle-'+i+'-'+j,series:s.series,gym:s.gym,player1Id:players[i].id,player2Id:players[j].id,winnerId:players[i].id,player1Pokemon:s.pokemonRecords.filter(p=>p.trainerId===players[i].id).map(p=>({pokemonId:p.id})),player2Pokemon:s.pokemonRecords.filter(p=>p.trainerId===players[j].id).map(p=>({pokemonId:p.id}))});
 return game;
}
function fixture(){
 const game=prepare(require('./referee-response-fixture').undeclaredFixture()),event=game.state.interactionEvents[0],spent=game.state.tokenConsumptions[0];
 Object.assign(event.payload,{tokenId:'revenge',effectContractId:'revenge',tokenName:'Revenge',targetPokemonIds:['b-revenge-0','b-revenge-1'],targetPokemonId:'b-revenge-0',targetPlayerId:'b',speciesName:'Abra',applicationScope:'selectedRosterInstances'});
 Object.assign(spent,{tokenDefinitionId:'revenge',tokenName:'Revenge'});Object.assign(spent.inventoryItem,{tokenDefinitionId:'revenge',name:'Revenge'});
 require('../revenge-authority').bind(game,event);return game;
}
module.exports={prepare,fixture};

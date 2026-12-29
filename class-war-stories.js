'use strict';
const equal=require('node:util').isDeepStrictEqual;
const history=require('./completed-battle-targets'),runtime=require('./class-veteran-runtime'),classes=require('./class-ability-source');
const key=(s,id)=>`${s.series}:G${s.gym}:${id}`;
const used=(game,id)=>Boolean(game.state.veteranRetirements?.[key(game.state,id)]);
function view(game,id){
  const s=game.state,c=runtime.owned(s,id),timing=require('./provisional-declaration-runtime');
  if(!c||classes.forNative(s,id,'veteran.war-stories')?.record!==c||
    timing.phaseFor(s)!=='shop'||timing.phaseStateRecord(s)?.flowState!=='endGym'||used(game,id))return null;
  const completed=history.completionCandidate(game,s.series,s.gym);
  if(!completed.ok||!equal(completed.source,game.latestCompletedBattleTargets))return null;
  const brought=new Set((s.battleRecords||[]).filter(r=>completed.source.battleRecordIds.includes(r.id)).flatMap(r=>[1,2].flatMap(side=>r[`player${side}Id`]===id?(r[`player${side}Pokemon`]||[]).map(p=>p.pokemonId):[])));
  if(!brought.has(c.bestFriendPokemonId))return null;
  const options=(s.pokemonRecords||[]).filter(p=>p.trainerId===id&&brought.has(p.id)&&!require('./perk-runtime').linkedAssignment(s,p.id)&&p.id!==c.bestFriendPokemonId&&p.status==='Active'&&p.rosterType==='Active'&&!p.rental&&!p.legacyLoan&&!p.classLease&&!p.breederStatus?.status&&!p.dragonDenStatus?.status&&!p.silphCoStatus?.status);
  return options.length?{playerId:id,pokemonIds:options.map(p=>p.id)}:null;
}
function checkpoint(s,id,pokemonId){return structuredClone({player:s.players.find(p=>p.id===id),pokemon:s.pokemonRecords.find(p=>p.id===pokemonId),retirement:s.veteranRetirements?.[key(s,id)]||null});}
function execute(game,userId,c,now){
  const fail=(error,status=409)=>({ok:false,status,error});
  if(!require('./room-authority').controlledTrainerIds(game,userId).includes(c.playerId))return fail('Only this Trainer may retire a Pokémon.',403);
  if(c.command!=='war-stories'||typeof c.requestId!=='string'||!c.requestId.trim()||c.requestId.length>160||typeof c.pokemonId!=='string')return fail('Choose a War Stories Pokémon.',400);
  const fingerprint=JSON.stringify([c.playerId,c.pokemonId]),prior=game.warStoriesReceipts?.find(r=>r.id===c.requestId);
  if(prior)return prior.userId===userId&&prior.fingerprint===fingerprint?{ok:true,duplicate:true,game}:fail('This request belongs to another retirement.');
  if(!Number.isInteger(c.expectedVersion)||c.expectedVersion!==game.version)return fail('Refresh before retiring a Pokémon.');
  if(!view(game,c.playerId)?.pokemonIds.includes(c.pokemonId))return fail('Choose another Active Pokémon brought alongside Best Friend this Gym.');
  if(require('./provisional-declaration-runtime').blockingActivity(game.state))return fail('Finish the pending interaction first.');
  const next=structuredClone(game),s=next.state,id='war-stories:'+require('node:crypto').randomUUID(),before=checkpoint(s,c.playerId,c.pokemonId);
  const pokemon=s.pokemonRecords.find(p=>p.id===c.pokemonId),player=s.players.find(p=>p.id===c.playerId);
  pokemon.rosterType='Legacy';pokemon.legacyPool='inactive';pokemon.rosterStatus='legacy';
  require('./team-rule-context').syncOwnershipLists(s,player.id);
  (player.inventory||=[]).push({id:'ticket:'+id,catalogId:'legacy-ticket',name:'Legacy Ticket',type:'TICKET',sourceType:'war-stories',sourceId:id});
  (s.veteranRetirements||={})[key(s,player.id)]={id,pokemonId:pokemon.id,classInstanceId:player.trainerClassInstanceId};
  (s.log||=[]).unshift({id,type:'war-stories',action:'class',category:'classes',playerId:player.id,playerIds:[player.id],series:s.series,gym:s.gym,phase:'shop',timestamp:now,item:`${pokemon.name} retired to Legacy; gained 1 Legacy Ticket.`,undoable:true});
  (next.undoFoundation||={decisions:[],requests:[],receipts:[]}).decisions.push({id,type:'undoWarStories',playerId:player.id,pokemonId:pokemon.id,series:s.series,gym:s.gym,status:'available',before,after:checkpoint(s,player.id,pokemon.id)});
  (next.warStoriesReceipts||=[]).push({id:c.requestId,userId,fingerprint});next.version++;next.updatedAt=now;return {ok:true,game:next};
}
function reason(game,d){return game.state.series!==d.series||Number(game.state.gym)!==Number(d.gym)||!equal(checkpoint(game.state,d.playerId,d.pokemonId),d.after)?'Undo later changes to this Trainer or retired Pokémon first.':'';}
function reverse(game,d){const s=game.state;s.players=s.players.map(p=>p.id===d.playerId?structuredClone(d.before.player):p);s.pokemonRecords=s.pokemonRecords.map(p=>p.id===d.pokemonId?structuredClone(d.before.pokemon):p);if(d.before.retirement)s.veteranRetirements[key(s,d.playerId)]=structuredClone(d.before.retirement);else delete s.veteranRetirements[key(s,d.playerId)];}
function snapshotConflict(game,incoming){return !equal(game.state?.veteranRetirements||{},incoming.veteranRetirements||{})?'War Stories retirement requires a server command.':'';}
module.exports={view,used,execute,reason,reverse,snapshotConflict};

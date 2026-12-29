'use strict';
const {isDeepStrictEqual:equal}=require('node:util');
const timing=require('./provisional-declaration-runtime');
const teams=require('./team-rule-context');
const levels=require('./perk-party-levels');
const kind='beginners-grit',name="Beginner's Grit",undoType='undoBeginnersGrit';
const key=s=>s.series+':G'+Number(s.gym);

function loss(state,r){
  if(!r?.id || r.undone || r.series!==state.series || Number(r.gym)!==Number(state.gym) || r.player1Id===r.player2Id)return;
  const side=r.winnerId===r.player1Id?2:r.winnerId===r.player2Id?1:0;
  const match=state.battleSchedules?.[key(state)]?.generatedBattles?.find(m=>m.id===r.scheduledBattleId);
  if(!side || !match || match.status!=='Completed' || match.battleRecordId!==r.id || match.player1Id!==r.player1Id || match.player2Id!==r.player2Id)return;
  const ids=r['player'+side+'Pokemon']?.map(p=>p.pokemonId);
  if(!ids?.length||ids.some(id=>!id)||new Set(ids).size!==ids.length)return;
  return {gymId:key(state),recordId:r.id,matchId:r.scheduledBattleId,playerId:r['player'+side+'Id'],opponentId:r.winnerId,pokemonIds:ids};
}
function sameSource(row,source){
  return source && row.playerId===source.playerId && row.gymId===source.gymId && row.matchId===source.matchId &&
    row.opponentId===source.opponentId && equal(row.pokemonIds,source.pokemonIds);
}
function verifiedParty(game,source){
  const receipts=(game.battlePreparationReceipts||[]).filter(r=>r.gymId===source.gymId);
  const preview=receipts.findLast(r=>r.broughtPokemonByPlayer);
  const original=preview?.broughtPokemonByPlayer.find(row=>row.playerId===source.playerId)?.pokemonIds;
  if(!original)return false;
  const swaps=require('./pre-battle-party-swap'),included=new Set(swaps.capturedSwapIds(game,preview));
  const party=swaps.confirmedSwaps(game,source.gymId).filter(r=>r.playerId===source.playerId&&!included.has(r.id)&&!r.priorBattleRecordIds.includes(source.recordId))
    .reduce((ids,r)=>ids.map(id=>id===r.outgoingId?r.incomingId:id),original);
  const lineup=receipts.findLast(r=>r.battleId===source.matchId&&r.lineups)?.lineups?.[source.playerId];
  return source.pokemonIds.every(id=>party.includes(id)&&(!lineup||lineup.includes(id)));
}
function capture(game,previous){
  const s=game.state;
  if(!previous || key(previous)!==key(s) || !['battle','battle-results'].includes(timing.phaseFor(s)))return;
  if(!previous.players?.some(p=>require('./class-ability-source').forAbility(previous,p.id,'youngster.beginners-grit')?.record))return;
  const prior=new Map((previous.battleRecords||[]).filter(r=>r.series===s.series&&Number(r.gym)===Number(s.gym)).map(r=>[r.id,r]));
  for(const r of s.battleRecords||[]){
    const source=loss(s,r);
    if(!source || sameSource(source,loss(previous,prior.get(r.id))))continue;
    const owned=require('./class-ability-source').forAbility(previous,source.playerId,'youngster.beginners-grit');
    if(!owned?.record || !verifiedParty(game,source))continue;
    if(!(game.gritLosses||[]).some(row=>row.recordId===r.id&&sameSource(row,source)))
      (game.gritLosses||=[]).push({...source,classInstanceId:owned.instanceId});
  }
}
function spent(game,row){
  return game.undoFoundation?.decisions?.some(d=>d.type===undoType&&d.status!=='undone'&&d.recordId===row.recordId&&d.playerId===row.playerId&&d.gymId===row.gymId);
}
function view(game,id){
  const s=game.state;
  if(!['battle','battle-results'].includes(timing.phaseFor(s)))return [];
  return (game.gritLosses||[]).filter(row=>row.playerId===id&&row.gymId===key(s)&&!spent(game,row)&&
    sameSource(row,loss(s,s.battleRecords?.find(r=>r.id===row.recordId)))).map(row=>({
      playerId:id,recordId:row.recordId,opponent:s.players.find(p=>p.id===row.opponentId)?.name||'rival',
      pokemon:teams.battleRoster(s,id).filter(p=>row.pokemonIds.includes(p.id)).map(p=>({id:p.id,name:p.nickname||p.name}))
    })).filter(row=>row.pokemon.length);
}
function execute(game,user,c,now){
  const fail=(error,status=409)=>({ok:false,status,error});
  if(!user||!require('./room-authority').controlledTrainerIds(game,user).includes(c.playerId))return fail('Only the losing trainer can choose.',403);
  if(![c.recordId,c.pokemonId,c.requestId].every(v=>typeof v==='string'&&v.trim()&&v.length<=240))return fail('Choose a battle and a Pokémon.',400);
  const fingerprint=JSON.stringify([kind,c.playerId,c.recordId,c.pokemonId]);
  const receipt=game.playerTeamReceipts?.find(row=>row.userId===user&&row.requestId===c.requestId);
  if(receipt)return receipt.fingerprint===fingerprint?{ok:true,duplicate:true,game}:fail('Request ID already used.');
  if(c.expectedVersion!==game.version||timing.blockingActivity(game.state))return fail('Refresh and finish the current Referee prompt first.');
  if(!view(game,c.playerId).some(o=>o.recordId===c.recordId&&o.pokemon.some(p=>p.id===c.pokemonId)))return fail('Choose a Pokémon brought to that loss.');
  const s=game.state,mon=teams.findPokemon(s,c.pokemonId),id=require('node:crypto').randomUUID();
  const source=game.gritLosses.find(row=>row.recordId===c.recordId&&sameSource(row,loss(s,s.battleRecords.find(r=>r.id===c.recordId))));
  const buff={id:id+':level',type:'levelBonus',amount:1,sourceType:'class-'+kind,sourceName:name,sourceEffectId:id,
    sourcePlayerId:c.playerId,classInstanceId:source.classInstanceId,pokemonRecordId:mon.id,duration:'permanent',status:'active',
    clearable:true,label:name+' +1 Level',series:s.series,gym:s.gym,createdAt:now};
  const change={pokemonId:mon.id,rental:!(s.pokemonRecords||[]).some(p=>p.id===mon.id),hadBuffs:Object.hasOwn(mon,'effectBuffs'),remove:[],add:[buff]};
  const next={...game,state:levels.apply(s,[change])};
  const d={id,type:undoType,status:'available',playerId:c.playerId,gymId:key(s),series:s.series,gym:s.gym,recordId:c.recordId,change};
  try{
    require('./perk-tax-collector').recordDevelopment(next,[change],d,now);
    require('./class-copy-customization').captureChanges(next,[change],now);
  }catch(error){return fail(error.message);}
  next.state.log=[{id,type:kind,action:'class',category:'classes',playerId:c.playerId,playerIds:[c.playerId],series:s.series,gym:s.gym,
    phase:timing.phaseFor(s),timestamp:now,item:mon.name+' gained 1 Level from '+name+'.',undoable:true},...(s.log||[])];
  next.undoFoundation={requests:[],receipts:[],...game.undoFoundation,decisions:[...(game.undoFoundation?.decisions||[]),d]};
  next.playerTeamReceipts=[...(game.playerTeamReceipts||[]),{userId:user,requestId:c.requestId,fingerprint}];
  next.version++;next.updatedAt=now;return {ok:true,game:next};
}
function reason(game,d){
  if(key(game.state)!==d.gymId)return 'Restore the Gym before correcting this Level.';
  try{levels.apply(game.state,[d.change],true);return '';}catch(e){return e.message;}
}
function reverse(game,d){game.state=levels.apply(game.state,[d.change],true);}
function snapshotConflict(game,incoming){
  if(Object.hasOwn(incoming,'gritLosses'))return 'Battle loss rewards are server-owned.';
  const grants=s=>[...(s?.pokemonRecords||[]),...(s?teams.rentals(s):[])].flatMap(p=>(p.effectBuffs||[]).filter(b=>b.sourceType==='class-'+kind).map(b=>[p.id,b])).sort((a,b)=>a[1].id.localeCompare(b[1].id));
  if(!equal(grants(game.state),grants(incoming)))return 'Beginner’s Grit Levels require their server command.';
  for(const row of game.gritLosses||[]){
    if(row.gymId!==key(game.state)||!sameSource(row,loss(game.state,game.state.battleRecords?.find(b=>b.id===row.recordId))))continue;
    if(row.gymId===key(incoming)&&spent(game,row)&&!sameSource(row,loss(incoming,incoming.battleRecords?.find(b=>b.id===row.recordId))))return 'Undo the Beginner’s Grit Level before correcting its battle.';
    if((row.gymId!==key(incoming)||!['battle','battle-results'].includes(timing.phaseFor(incoming)))&&view(game,row.playerId).length)return 'Choose the pending Beginner’s Grit Level on the Battle tab first.';
  }
  return '';
}
module.exports={capture,view,execute,reason,reverse,snapshotConflict,spent};

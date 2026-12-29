'use strict';
const authority = require('./room-authority');
const equal = require('node:util').isDeepStrictEqual;
const {randomUUID} = require('node:crypto');
const gymKey = state => state.series + ':G' + Number(state.gym);
function played(state,id) {
  return (state.battleRecords||[]).filter(r=>!r.undone&&r.series===state.series&&Number(r.gym)===Number(state.gym)&&[r.player1Id,r.player2Id].includes(id)).map(r=>r.id).sort();
}
function sidelined(game,id,battleId,pokemonId) {
  return require('./perk-final-gambit').rows(game,battleId).some(d=>d.exclusions[id]===pokemonId);
}
function outgoingOptions(game,id,battleId){
  const state=game.state,team=state.battleTeams[gymKey(state)][id];
  const ids=team.lockedSlots.map(slot=>slot.pokemonRecordId).filter(Boolean);
  const forced=require('./token-control-effects').forcedTeamRequirements(state,id,{
    series:state.series,gym:state.gym,phase:'battle',seriesOrder:state.seriesOrder||[]
  }).rosterInstanceIds;
  return ids.filter(pid=>!forced.includes(pid)&&!sidelined(game,id,battleId,pid)&&
    !require('./open-leads').lineupError(game,id,ids.filter(other=>other!==pid)));
}
function replaceReserveMember(reserve, battles, outgoing, incoming) {
  if(!reserve)return;
  const replace=id=>id===outgoing?incoming:id;
  function update(lineup) {
    if(lineup.reserveId)lineup.reserveId=replace(lineup.reserveId);
    for(const field of ['currentIds','pokemonIds','slotPokemonIds'])
      if(Array.isArray(lineup[field]))lineup[field]=lineup[field].map(replace);
  }
  update(reserve);
  for(const battle of battles) {
    const lineup=reserve.preparedBattles?.[battle.id];
    if(lineup&&battle.status==='Not Started'&&!battle.battleRecordId)update(lineup);
  }
}
function create({name, command, trainerClass, records, undoType, candidates, prepareSlot}) {
  function pendingCopy(game,id){
    const row=pending(game,id);
    return row&&game.undoFoundation?.decisions?.find(d=>d.id===row.id&&d.type===undoType&&d.status==='available')?.quickChange;
  }
  function source(game,id,copy){
    const classes=require('./class-ability-source');
    const ability={'legacy-substitute':'winstrate-family.legacy-substitute','volt-switch':'engineer.volt-switch'}[command];
    if(copy)return require('./class-actor-performances').pendingSource(game,copy,id,ability);
    return ability
      ?classes.forAbility(game.state,id,ability,undefined,pending(game,id)?.id)
      :classes.forClass(game.state,id,trainerClass);
  }
  function windowFor(game,id,copy=pendingCopy(game,id)) {
    const gymId=gymKey(game.state);
    if(!source(game,id,copy)?.record
      || (game[records]||[]).some(r=>r.gymId===gymId&&r.playerId===id&&r.status==='confirmed')) return null;
    const battle=require('./pre-battle-party-swap').nextBattle(game,id);
    // A pending copy cannot authorize a fresh request for a later battle.
    const request=copy&&pending(game,id);
    return request&&request.battleId!==battle?.id?null:battle;
  }
  function pending(game,id) {
    return (game[records]||[]).find(r=>r.playerId===id&&r.gymId===gymKey(game.state)&&r.status==='pending');
  }
  function view(game,userId) {
    if(!game.state||!userId)return [];
    const mine=authority.controlledTrainerIds(game,userId), host=authority.ownerId(game)===userId;
    return (game.state.players||[]).flatMap(p=>{
      if(!mine.includes(p.id)&&!host)return [];
      const battle=windowFor(game,p.id);if(!battle)return [];
      const row=pending(game,p.id);
      if(row?.battleId===battle.id){
        const gate=require('./class-ancient-roar').gate(game,row.id,new Date().toISOString());
        return [{playerId:p.id,battleId:battle.id,request:row.id,canConfirm:host&&!gate.error,...(gate.error?{waiting:gate.error}:{})}];
      }
      if(!mine.includes(p.id))return [];
      try {
        const incoming=candidates(game,p.id);
        const outgoing=outgoingOptions(game,p.id,battle.id);
        return incoming.length&&outgoing.length?[{playerId:p.id,battleId:battle.id,incoming,outgoing}]:[];
      } catch {return [];}
    });
  }
  function copyOptions(game,id,copy) {
    if(pending(game,id))return;
    const battle=windowFor(game,id,copy);
    if(!battle)return;
    const s=game.state,ctx={series:s.series,gym:s.gym,phase:'battle',seriesOrder:s.seriesOrder||[]};
    const effects=require('./token-control-effects');
    if(effects.activeStatuses(s,ctx,r=>r.type==='curse-purge'||r.payload?.globalPurge).length)return;
    const outgoing=outgoingOptions(game,id,battle.id);
    if(!outgoing.length)return;
    try {
      const incoming=candidates(game,id);
      if(incoming.length)return {command,battleId:battle.id,incoming,outgoing};
    } catch {return;}
  }
  function execute(game,user,c,now,copy) {
    const fail=(error,status=409)=>({ok:false,status,error});
    const confirm=c.command==='confirm-'+command;
    if(!confirm&&c.command!==command)return fail('Unknown party swap.',400);
    if(!user)return fail('Sign in to use '+name+'.',401);
    if(confirm?authority.ownerId(game)!==user:!authority.controlledTrainerIds(game,user).includes(c.playerId))return fail('This account cannot make that decision.',403);
    if(typeof c.requestId!=='string'||!c.requestId.trim()||c.requestId.length>160)return fail('A request ID is required.',400);
    const fingerprint=JSON.stringify([c.command,c.playerId,c.gymId,c.battleId,c.declarationId,c.outgoingPokemonId,c.incomingPokemonId,c.incomingSet]);
    const prior=game.playerTeamReceipts?.find(r=>r.userId===user&&r.requestId===c.requestId);
    if(prior)return prior.fingerprint===fingerprint?{ok:true,duplicate:true,game}:fail('This request was already used.');
    const s=game.state,gymId=gymKey(s),id=c.playerId,battle=windowFor(game,id,copy);
    if(c.expectedVersion!==game.version||!battle||battle.id!==c.battleId||c.gymId!==gymId)return fail('Refresh and choose an unstarted Rival Battle.');
    const existing=pending(game,id);
    if(confirm?(!existing||existing.id!==c.declarationId||existing.battleId!==battle.id):existing?.battleId===battle.id)return fail('The declaration has changed.');
    const classInstanceId=source(game,id,confirm?pendingCopy(game,id):copy).instanceId;
    if(confirm&&existing.classInstanceId&&existing.classInstanceId!==classInstanceId)return fail('The declaring Class has changed.');
    const gate=confirm?require('./class-ancient-roar').gate(game,existing.id,now):{};
    if(gate.error)return fail(gate.error);
    const input=confirm?{playerId:id,incomingPokemonId:gate.selected||existing.incomingId,outgoingPokemonId:existing.outgoingId}:c;
    const set=confirm?gate.set||existing.incomingSet:c.incomingSet;
    if(sidelined(game,id,battle.id,input.outgoingPokemonId))return fail('Final Gambit prevents replacing this Pokémon until the matchup ends.');
    const prepared=prepareSlot(game,input,set,now);
    if(!prepared.ok)return fail(prepared.issues?.filter(r=>r.severity==='error').map(r=>r.message).join(' ')||prepared.reason);
    const next=structuredClone(game),team=next.state.battleTeams[gymId][id],decisionId=randomUUID();
    next[records]||=[];
    if(confirm) {
      const row=pending(next,id);
      if(gate.selected)Object.assign(row,{originalIncomingId:row.incomingId,originalIncomingSet:row.incomingSet,
        incomingId:gate.selected,incomingSet:structuredClone(set)});
      if(!equal(team,row.baseline))return fail('The locked team changed. Withdraw this declaration and prepare it again.');
      Object.assign(row,{status:'confirmed',confirmedVersion:game.version+1,priorBattleRecordIds:played(s,id)});
      const slot=prepared.team.lockedSlots[prepared.slotIndex];
      const incoming=s.pokemonRecords.find(p=>p.id===row.incomingId);
      row.scrapMetalEvidence=require('./class-scrap-metal').equipment(s,incoming,slot.selectedBattleSpecies||slot.committedSpeciesAtLock||incoming.currentSpecies||incoming.name);
      row.fullPalette=require('./class-full-palette').capture(s,s.players.find(p=>p.id===id),prepared.team);
      replaceReserveMember(prepared.team.rangerReserve,s.battleSchedules[gymId].generatedBattles,row.outgoingId,row.incomingId);
      slot.revealed=Boolean(team.lockedSlots[prepared.slotIndex].revealed)&&!require('./gameplay-visibility').hiddenInformation(s,gymId);
      next.state.battleTeams[gymId][id]=prepared.team;
    } else {
      if(existing)pending(next,id).status='expired';
      next[records].push({id:decisionId,gymId,playerId:id,classInstanceId,battleId:battle.id,status:'pending',incomingSet:structuredClone(set),
        incomingId:input.incomingPokemonId,outgoingId:input.outgoingPokemonId,baseline:structuredClone(team)});
    }
    const receiptId=confirm?existing.id:decisionId;
    (next.state.log||=[]).unshift({id:decisionId,type:command,category:'classes',action:'class',phase:'battle',series:s.series,gym:s.gym,
      playerId:id,playerIds:[id],timestamp:now,undoable:true,item:(confirm?'Host confirmed ':'Requested ')+name+'.'});
    next.undoFoundation||={decisions:[],requests:[],receipts:[]};
    next.undoFoundation.decisions.push({id:decisionId,type:undoType,playerId:id,series:s.series,gym:Number(s.gym),status:'available',
      receiptId,confirm,...(confirm?{after:structuredClone(prepared.team)}:{})});
    (next.playerTeamReceipts||=[]).push({userId:user,requestId:c.requestId,fingerprint});
    next.version++;next.updatedAt=now;
    return {ok:true,game:next};
  }
  function reason(game,d) {
    const r=game[records]?.find(row=>row.id===d.receiptId);
    if(!d.confirm&&require('./class-ancient-roar').actions(game,d.receiptId).length)return 'Undo Ancient Roar decisions first.';
    if(!r||r.gymId!==gymKey(game.state)||r.status!==(d.confirm?'confirmed':'pending'))return 'Correct the later substitution decision first.';
    if(d.confirm&&(!equal(game.state.battleTeams?.[r.gymId]?.[r.playerId],d.after)||!equal(played(game.state,r.playerId),r.priorBattleRecordIds)
      || game.battlePreparationReceipts?.some(row=>row.gymId===r.gymId&&require('./pre-battle-party-swap').capturedSwapIds(game,row).includes(r.id))
      || game.state.battleSchedules?.[r.gymId]?.generatedBattles?.find(b=>b.id===r.battleId)?.status!=='Not Started'
      || game.battlePreparationReceipts?.some(row=>row.gymId===r.gymId&&row.battleId===r.battleId&&row.lineups)
      || game.state.phaseState?.[r.gymId]?.battlePhase?.blindBattleStarts?.some(b=>b.battleId===r.battleId)))return 'Correct the dependent battle or team decision first.';
    return '';
  }
  function reverse(game,d) {
    const row=game[records].find(r=>r.id===d.receiptId);
    if(d.confirm)game.state.battleTeams[row.gymId][row.playerId]=structuredClone(row.baseline);
    if(d.confirm&&row.originalIncomingId){
      row.incomingId=row.originalIncomingId;
      row.incomingSet=row.originalIncomingSet;
      delete row.originalIncomingId;
      delete row.originalIncomingSet;
    }
    row.status=d.confirm?'pending':'undone';
  }
  return {execute,view,reason,reverse,windowFor,candidates,prepareSlot,copyOptions};
}
module.exports={create};

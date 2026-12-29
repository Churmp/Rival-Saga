'use strict';
const {randomInt,randomUUID}=require('node:crypto');
const equal=require('node:util').isDeepStrictEqual;
const family=require('./class-family-business');
const authority=require('./room-authority'),forms=require('./team-form-rules'),identity=require('./pokemon-identity');
const active=(game,id)=>(game.familyBusinessRematches||[]).find(r=>r.gymId===family.gymKey(game.state)&&r.playerId===id&&r.status!=='undone');
const lucky=require('./perk-lucky-break');
const mayCompare=(s,row)=>row.luckyEligible&&!row.luckyBreak&&lucky.availableForPlayer(s,row.playerId);
const comparing=row=>row.luckyBreak?.stage==='comparing';
const luckySteps=['lucky','keep-original','keep-reroll','pass-lucky'];
function draw(s,id,n,{original,index,replay}={}){
  const tier=forms.gymNaturalTier(s),byId=forms.buildTierMap({...require('./pokemon-balance-tiers'),overrides:s.pokemonTierOverrides||{},
    key:identity.getPokemonIndexKey,normalizeName:identity.normalizePokemonName,displayName:String});
  const pool=require('./class-partner-acquisition').options().filter(p=>(byId[p.id]?.balanceTierLabel||p.tier)===tier&&
    (!original||!original.some(mon=>mon.name===p.name))&&(!replay||replay.name===p.name));
  const rules=require('./server-team-rules'),player=s.players.find(p=>p.id===id),options=rules.ruleOptions(s),team=[];
  const others=original?original.filter((_,i)=>i!==index):team;
  while(pool.length&&team.length<n){
    const species=pool.splice(randomInt(pool.length),1)[0];
    const mon={id:replay?.id||'rematch:'+randomUUID(),name:species.name,currentSpecies:species.name,trainerId:id,
      rosterType:'Active',status:'Active',temporary:true,level:100,sourceTier:tier};
    if(!rules.pokemonAvailableForLock(s,mon,options))continue;
    const access=rules.createAccess({...s,pokemonRecords:[...s.pokemonRecords,...others,mon]});
    const slot={pokemonRecord:mon,partySlotIndex:index??team.length,partyPoolSize:original?.length||n};
    if(access.teambuilderAbilityOptionsForPokemon(mon,slot).length&&access.legalMoveOptionsForPokemon(mon,player,slot).length)team.push(mon);
  }
  if(team.length!==n)throw Error(replay?'Restore the saved rematch draw conditions.':'The current Battle Tier has too few eligible rematch Pokémon.');
  return team;
}
function decideLucky(next,row,c,decisionId){
  const index=c.index,playerId=row.playerId;
  if(c.step==='pass-lucky'||c.step==='lucky'){
    if(!mayCompare(next.state,row))throw Error('Lucky Break is unavailable.');
    if(c.step==='pass-lucky'){
      row.luckyBreak={stage:'passed'};
      return {};
    }
    if(!Number.isInteger(index)||!row.pokemon[index])throw Error('Choose a rematch Pokémon.');
    const replay=next.familyBusinessRematches.find(r=>r.playerId===playerId&&r.gymId===row.gymId&&r.luckyReplay)?.luckyReplay;
    const [candidate]=draw(next.state,playerId,1,{original:row.pokemon,index,replay});
    if(replay&&!equal(replay,candidate))throw Error('Restore the original rematch conditions.');
    const roll={id:decisionId,playerId};
    next.state=lucky.spendWheel(next.state,roll);
    row.luckyReplay=candidate;
    row.luckyBreak={stage:'comparing',index};
    return {roll};
  }
  if(!comparing(row)||index!==row.luckyBreak.index)throw Error('Finish the current Lucky Break comparison.');
  const before=row.luckyBreak,original=row.pokemon[index];
  if(c.step==='keep-reroll')row.pokemon[index]=structuredClone(row.luckyReplay);
  row.luckyBreak={stage:'spent',index};
  return {before,original};
}
function prepare(s,row,sets,now){
  if(!Array.isArray(sets)||sets.length!==row.pokemon.length)throw Error('Prepare a set for each drawn Pokémon.');
  const slots=sets.map((set,i)=>{
    if(!set||typeof set.ability!=='string'||!set.ability.trim()||!Array.isArray(set.moves)||!set.moves.length||set.moves.length>4||set.moves.some(m=>typeof m!=='string'||!m.trim()))throw Error('Choose an Ability and one to four moves for every Pokémon.');
    const inputs=Object.fromEntries(['ability','item','itemInventoryItemId','nature','teraType','moves','evs','ivs'].filter(k=>set[k]!==undefined).map(k=>[k,set[k]]));
    return {...inputs,pokemonRecordId:row.pokemon[i].id,selectedBattleSpecies:row.pokemon[i].name,slotIndex:i};
  });
  const projected={...s,pokemonRecords:[...s.pokemonRecords,...row.pokemon]};
  const locked=require('./server-team-rules').buildLockedTeam(projected,row.playerId,{slots},now);
  if(!locked.ok)throw Error(locked.error);
  return locked.team.lockedSlots.filter(slot=>slot.pokemonRecordId).map(slot=>slot.setSnapshot);
}
function execute(game,user,c,now){
  const fail=(error,status=409)=>({ok:false,error,status});
  const finish=c.step==='finish',host=c.step==='confirm'||finish;
  if(!user)return fail('Sign in to use Family Business.',401);
  if(host?authority.ownerId(game)!==user:!authority.controlledTrainerIds(game,user).includes(c.playerId))return fail('This account cannot make this rematch decision.',403);
  if(!['declare','prepare','confirm','finish',...luckySteps].includes(c.step)||typeof c.requestId!=='string'||!c.requestId.trim()||c.requestId.length>160)return fail('Invalid rematch decision.',400);
  const fingerprint=JSON.stringify([c.command,c.step,c.gymId,c.playerId,c.recordId,c.sets,c.winnerId,c.challengerAlive,c.opponentAlive,...(luckySteps.includes(c.step)?[c.index]:[])]);
  const receipt=game.playerTeamReceipts?.find(r=>r.userId===user&&r.requestId===c.requestId);
  if(receipt)return receipt.fingerprint===fingerprint?{ok:true,duplicate:true,game}:fail('Request already used.');
  const s=game.state,id=c.playerId,option=family.view(game,id),row=active(game,id);
  if(c.gymId!==family.gymKey(s)||!Number.isInteger(c.expectedVersion)||c.expectedVersion!==game.version||!option?.recordId||option.recordId!==c.recordId)return fail('Refresh the current Rival Battle result.');
  if(require('./provisional-declaration-runtime').blockingActivity(s))return fail('Finish the pending interaction first.');
  if(c.step==='declare'?!!row:!row||row.recordId!==c.recordId||row.status!==(finish?'confirmed':host?'prepared':'drawn'))return fail('This rematch decision is unavailable.');
  const original=family.loss(s,id).record;
  if(row&&!equal(row.original,original))return fail('Restore the original battle before continuing.');
  const next=structuredClone(game),decisionId=randomUUID(),rows=next.familyBusinessRematches||=[];
  let saved=active(next,id),patch={};
  try{
    if(c.step==='declare'){
      const replay=rows.find(r=>r.gymId===c.gymId&&r.playerId===id&&r.status==='undone');
      const pokemon=replay?structuredClone(replay.pokemon):draw(s,id,option.count);
      if(pokemon.length!==option.count||pokemon.some(p=>p.sourceTier!==forms.gymNaturalTier(s)))throw Error('Restore the original draw conditions before replaying.');
      saved={id:decisionId,gymId:c.gymId,playerId:id,recordId:c.recordId,opponentId:option.opponentId,survivors:option.survivors,
        fainted:option.fainted,original:structuredClone(original),pokemon,status:'drawn'};
      if(lucky.availableForPlayer(s,id))saved.luckyEligible=true;
      rows.push(saved);
    }else if(luckySteps.includes(c.step)){
      patch=decideLucky(next,saved,c,decisionId);
    }else if(c.step==='prepare'&&(comparing(saved)||mayCompare(s,saved))){
      throw Error('Resolve or pass Lucky Break before preparing sets.');
    }else if(finish){
      if(![id,row.opponentId].includes(c.winnerId)||!Number.isInteger(c.challengerAlive)||!Number.isInteger(c.opponentAlive)||
        c.challengerAlive<0||c.opponentAlive<0||c.challengerAlive>row.pokemon.length||c.opponentAlive>row.survivors.length)
        throw Error('Choose the winner and enter the surviving counts from the rematch.');
      const margin=(original.player1Id===id?1:-1)*(c.challengerAlive-c.opponentAlive);
      const result=next.state.battleRecords.find(r=>r.id===original.id);
      result.familyBusinessOriginal={winnerId:original.winnerId,player1Differential:Number(original.player1Differential||0),player2Differential:Number(original.player2Differential||0)};
      Object.assign(result,{winnerId:c.winnerId,player1Differential:margin||0,player2Differential:-margin||0});
      const grit=require('./class-beginners-grit');
      const conflict=grit.snapshotConflict(game,next.state);
      if(conflict)throw Error(conflict);
      grit.capture(next,s);
      saved.result=structuredClone(result);saved.status='completed';
    }else{
      if(!host)saved.sets=prepare(s,saved,c.sets,now);
      if(host)prepare(s,saved,saved.sets,now);
      saved.status=host?'confirmed':'prepared';
    }
  }catch(e){return fail(e.message);}
  (next.undoFoundation||={requests:[],decisions:[],receipts:[]}).decisions.push({id:decisionId,type:'undoFamilyBusiness',status:'available',series:s.series,gym:s.gym,playerId:id,
    rematchId:saved.id,step:c.step,afterStatus:saved.status,...patch,...(saved.luckyBreak?{afterLucky:structuredClone(saved.luckyBreak)}:{})});
  (next.state.log||=[]).unshift({id:decisionId,type:'family-business-rematch',category:'classes',action:'class',phase:'battle',playerId:id,playerIds:[id],
    series:s.series,gym:s.gym,timestamp:now,undoable:true,item:{lucky:'Lucky Break · Compared one Family Business Pokémon.',
      'pass-lucky':'Family Business · Kept the drawn team.','keep-original':'Lucky Break · Kept the original rematch Pokémon.',
      'keep-reroll':'Lucky Break · Kept the new rematch Pokémon.',declare:'Family Business: challenged a Rival Battle loss.',prepare:'Family Business: submitted private rematch sets.',confirm:'Host confirmed the Family Business rematch.',finish:'Family Business: replaced the trainer result and differential.'}[c.step]});
  (next.playerTeamReceipts||=[]).push({userId:user,requestId:c.requestId,fingerprint});next.version++;next.updatedAt=now;
  return {ok:true,game:next};
}
function reason(game,d){
  const row=game.familyBusinessRematches?.find(r=>r.id===d.rematchId);
  if(d.step==='finish' && (game.gritLosses||[]).some(loss=>loss.recordId===row?.recordId&&require('./class-beginners-grit').spent(game,loss)))return 'Undo the dependent Beginner’s Grit Level first.';
  if(d.step==='finish'&&(!equal(game.state.battleRecords?.find(r=>r.id===row?.recordId),row?.result)||
    game.state.battleSchedules?.[row?.gymId]?.generatedBattles?.some(b=>b.status==='In Progress')||
    require('./provisional-declaration-runtime').phaseFor(game.state)!=='battle'||
    game.state.battleRecords.find(r=>!r.undone&&r.series===d.series&&Number(r.gym)===Number(d.gym))?.id!==row?.recordId))
    return 'Correct later battles and phase changes before restoring the original result.';
  if(d.roll){
    try{lucky.restoreWheel(game.state,d.roll);}catch(e){return e.message;}
  }
  return row?.status===d.afterStatus&&equal(row.luckyBreak,d.afterLucky)&&family.gymKey(game.state)===row.gymId?'':'Correct later rematch decisions first.';
}
function reverse(game,d){
  const r=game.familyBusinessRematches.find(r=>r.id===d.rematchId);
  if(luckySteps.includes(d.step)){
    if(d.roll)game.state=lucky.restoreWheel(game.state,d.roll);
    if(d.before){
      r.luckyBreak=structuredClone(d.before);
      r.pokemon[d.before.index]=structuredClone(d.original);
    }else delete r.luckyBreak;
    return;
  }
  if(d.step==='finish'){
    game.state.battleRecords=game.state.battleRecords.map(record=>record.id===r.recordId?structuredClone(r.original):record);
    delete r.result;
  }
  r.status={declare:'undone',prepare:'drawn',confirm:'prepared',finish:'confirmed'}[d.step];
  if(d.step==='prepare')delete r.sets;
}
function project(game,user){
  if(!user||!game.state)return [];
  const mine=authority.controlledTrainerIds(game,user),host=authority.ownerId(game)===user;
  return (game.state.players||[]).flatMap(p=>{
    const owner=mine.includes(p.id),row=active(game,p.id);
    const defender=row?.status==='confirmed'&&mine.includes(row.opponentId);
    if(!owner&&!defender&&!(host&&['prepared','confirmed'].includes(row?.status)))return [];
    const option=family.view(game,p.id);
    if(!option?.recordId||row&&row.recordId!==option.recordId)return [];
    const display=owner||defender?option:{playerId:p.id,recordId:row.recordId,count:row.pokemon.length,opponentId:row.opponentId};
    return [{...display,defender,survivorCount:option.survivors.length,status:row?.status||'available',canConfirm:host&&row?.status==='prepared',canFinish:host&&row?.status==='confirmed',
      ...(owner&&row?.status==='drawn'?(comparing(row)?{comparison:{index:row.luckyBreak.index,name:row.luckyReplay.name}}:
        mayCompare(game.state,row)?{canUseLuckyBreak:true}:{}):{}),
      ...(owner&&row?{pokemon:row.pokemon.map(mon=>({id:mon.id,name:mon.name})),sets:row.sets}: {})}];
  });
}
function snapshotConflict(game,incoming){
  if(!equal(game.state?.familyBusinessProgress||{},incoming.familyBusinessProgress||{}))return 'Family Business progress requires its server decision.';
  const marked=s=>(s?.battleRecords||[]).filter(r=>r.familyBusinessOriginal).map(r=>[r.id,r.familyBusinessOriginal]);
  if(!equal(marked(game.state),marked(incoming)))return 'Rematch history requires the host result command or undo.';
  for(const row of game.familyBusinessRematches||[]){
    if(row.status==='completed'&&!equal(incoming.battleRecords?.find(r=>r.id===row.recordId),row.result))return 'Undo the rematch before editing its original battle.';
    if(!['drawn','prepared','confirmed'].includes(row.status))continue;
    const source=family.loss(incoming,row.playerId);
    if(row.gymId!==family.gymKey(incoming)||!source||!equal(source.record,row.original))
      return 'Finish or undo the pending Family Business rematch before moving past its result.';
  }
  return '';
}
module.exports={execute,project,reason,reverse,active,snapshotConflict};

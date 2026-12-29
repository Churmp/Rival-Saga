'use strict';
const {randomUUID}=require('node:crypto');
const {isDeepStrictEqual:equal}=require('node:util');
const priority=require('./referee-priority');
const authority=require('./room-authority');
const ability='dragon-tamer.ancient-roar';
const gym=s=>s.series+':G'+Number(s.gym);
const history=g=>(g.undoFoundation?.decisions||[]).filter(d=>d.type==='undoAncientRoar'&&d.status!=='undone'&&d.gymId===gym(g.state));
const actions=(g,id)=>history(g).filter(d=>d.swapId===id);
const shot=require('./parting-shot-authority');

// Only a server-owned, pending party replacement can supply this boundary.
// Never publish its outgoing slot, proposed set, or validation errors to a rival.
function sources(game){
  const s=game.state,key=gym(s),result=[];
  const format=game.formatTeamLedger?.[key];
  if(['free-agent','bench-boss'].includes(format?.stage)&&s.phaseState?.[key]?.battlePhase?.substep==='teamPreview'){
    for(const row of Object.values(format.roarPending||{}))
      result.push(formatSource(game,row));
  }
  for(const swap of require('./pre-battle-party-swap').pendingReplacements(game)){
    const team=s.battleTeams?.[key]?.[swap.owner];
    if(team?.locked&&game.serverLockedTeams?.[key]?.includes(swap.owner)&&
      team.lockedSlots.filter(slot=>slot.pokemonRecordId===swap.out).length===1)result.push(swap);
  }
  for(const e of s.interactionEvents||[]){
    if(e.status!=='open'||e.payload?.tokenId!=='parting-shot'||e.payload.declarationStage!=='confirmed'||
       gym(e)!==key||!require('./referee-legacy-authority').hasAuthoritativeDeclaration(game,e.id))continue;
    const copy=structuredClone(e),step=priority.currentInteractionPromptStep(copy);
    if(step.kind!=='event'||!priority.ensureInteractionPromptPriority(copy,step,s).complete)continue;
    const [out,original]=e.payload.targetPokemonIds||[];
    const prep=game.privateGameplayRecords?.find(r=>r.kind==='parting-shot-preparation'&&r.sourceEffectId===e.id);
    if(!prep||prep.input.outgoingPokemonId!==out||prep.input.incomingPokemonId!==original||
      !equal(prep.baseTeam,s.battleTeams?.[key]?.[e.actorPlayerId]))continue;
    result.push({id:e.id,owner:e.actorPlayerId,out,original,name:'Parting Shot',prepare:shot.prepare,
      candidates:(g,id)=>require('./team-rule-context').activeRoster(g.state,id)});
  }
  return result;
}
function formatSource(game,row){
  const {owner,out,original,id,index,badges}=row;
  return {id,owner,out,original,format:true,name:row.bench?'Bench Boss':'Free Agent',
    candidates:(g,p)=>require('./team-rule-context').activeRoster(g.state,p),
    prepare(g,choice,set,now){
      const gymId=gym(g.state),team=g.state.battleTeams[gymId][owner];
      return shot.prepareSelected(g,choice,{ok:true,team,gymId,slotIndex:index,assignedBadgePoints:badges},set,now);
    }};
}
function stageFormat(game,ledger,owner,out,slot,index,now){
  const record={id:randomUUID(),bench:ledger.stage==='bench-boss',owner,out,original:slot.pokemonRecordId,index,badges:Number(slot.assignedBadgePoints)||0};
  const swap=formatSource(game,record);
  if(!pending(game,swap,now).playerId)return false;
  (ledger.roarPending||={})[owner]=record;
  return true;
}
const input=(swap,id)=>({playerId:swap.owner,outgoingPokemonId:swap.out,incomingPokemonId:id});
function alternatives(game,swap,now){
  const s=game.state,team=s.battleTeams[gym(s)][swap.owner];
  const ids=new Set(team.lockedSlots.map(slot=>slot.pokemonRecordId));
  ids.add(swap.original);
  const options=[];
  for(const {id} of swap.candidates(game,swap.owner)){
    if(!id||ids.has(id))continue;
    ids.add(id);
    const matches=s.pokemonRecords.filter(p=>p.id===id);
    if(matches.length!==1)continue;
    const mon=matches[0],name=require('./team-form-rules').committedSpecies(mon);
    // Validate a disposable set through the original swap. The owner supplies
    // their real private set afterwards and it must pass the same validator.
    if(canPrepare(game,swap,id,mon,name,now))options.push({id,name});
  }
  return options;
}
function canPrepare(game,swap,id,mon,name,now){
  const check=set=>swap.prepare(game,input(swap,id),set,now).ok;
  if(check({selectedBattleSpecies:name,moves:[]}))return true;
  // A blank set can fail a compulsory clause, or another legal form may fit.
  // Use the same selectors as the builder, never the owner's private draft.
  const s=game.state,ctx=require('./server-team-rules').createValidationContext(s,Date.parse(now));
  const validation=require('./team-build-validation'),clauses=validation.activePartyClauses(s,swap.owner,mon.id);
  const player=s.players.find(p=>p.id===swap.owner);
  const team=s.battleTeams[gym(s)][swap.owner];
  const index=team.lockedSlots.findIndex(slot=>slot.pokemonRecordId===swap.out);
  const opts={pokemonRecord:mon,partySlotIndex:index};
  const rules=ctx.teambuilderRuleContextForPokemon(mon);
  const used=new Set(team.lockedSlots.filter((slot,i)=>i!==index &&
    validation.activePartyClauses(s,swap.owner,slot.pokemonRecordId).has('ability-clause')).map(slot=>slot.setSnapshot?.ability));
  for(const species of new Set([name,...ctx.battleFormOptionsForPokemon(mon).map(f=>f.species)])){
    const set={selectedBattleSpecies:species,moves:[]};
    const battle=ctx.teambuilderBattlePokemonForSlot(set,mon);
    if(rules.forcedItem)set.item=rules.forcedItem;
    if(clauses.has('all-out-offense')){
      const banned=new Set([...rules.bannedMoveNames,...rules.blockedItemOrMoveNames].map(n=>n.toLowerCase()));
      const moves=ctx.legalMoveOptionsForPokemon(battle,player,opts).filter(m=>{
        const data=ctx.teambuilderMoveData(m.name);
        return !banned.has(m.name.toLowerCase())&&['physical','special'].includes(data?.category?.toLowerCase())&&
          !(clauses.has('technical-battle')&&Number(data.power)>90)&&!validation.moveRestriction(clauses,data,m.name);
      });
      set.moves=moves.slice(0,2).map(m=>m.name);
    }
    if(!rules.forcedAbility&&!clauses.has('ability-clause')){
      if((species!==name||set.item||set.moves.length)&&check(set))return true;
      continue;
    }
    const abilities=ctx.teambuilderAbilityOptionsForPokemon(battle,opts);
    for(const entry of abilities){
      const ability=entry.name||entry;
      if(clauses.has('ability-clause')&&used.has(ability))continue;
      if(check({...set,ability}))return true;
    }
  }
  return false;
}
function pending(game,swap,now){
  const s=game.state,prior=actions(game,swap.id);
  const chosen=prior.find(d=>d.incomingId);
  if(chosen){
    if(swap.format)return {selected:chosen.incomingId};
    const prepared=prior.find(d=>d.incomingSet);
    return prepared?{selected:chosen.incomingId,set:prepared.incomingSet}:
      {playerId:swap.owner,prepareId:chosen.incomingId};
  }
  const seats=s.players.map(p=>p.id);
  // 7.7. Explicit seat order takes precedence over the Referee's standings
  // fallback. Rotate before excluding the affected Trainer and spent users.
  const window={id:swap.id,actorPlayerId:swap.actorPlayerId||swap.owner,eligiblePlayerIds:seats,
    payload:{priorityPlayerIds:seats}};
  const order=priority.ensureInteractionPromptPriority(window,priority.currentInteractionPromptStep(window),s).priorityOrderPlayerIds;
  const playerId=order.find(id=>id!==swap.owner&&
    !prior.some(d=>d.playerId===id)&&!history(game).some(d=>d.playerId===id&&d.incomingId)&&
    require('./class-ability-source').forAbility(s,id,ability)?.record);
  if(!playerId)return {};
  const options=alternatives(game,swap,now);
  return options.length?{playerId,options}:{};
}
function view(game,userId,now=new Date().toISOString()){
  if(!userId||!game.state)return [];
  const mine=authority.controlledTrainerIds(game,userId);
  if(!mine.length)return [];
  return sources(game).flatMap(swap=>{
    const row=pending(game,swap,now);
    if(!row.playerId||!mine.includes(row.playerId))return [];
    return [{swapId:swap.id,owner:swap.owner,name:swap.name,...row}];
  });
}
function gate(game,id,now){
  const swap=sources(game).find(r=>r.id===id);
  if(!swap)return actions(game,id).length?{error:'The original swap changed.'}:{};
  const row=pending(game,swap,now);
  if(row.playerId)return {error:row.prepareId?'The owner must prepare the new set.':'Waiting for Ancient Roar.'};
  return row;
}
function execute(game,user,c,now=new Date().toISOString()){
  const fail=(error,status=409)=>({ok:false,status,error});
  const {playerId,swapId,incomingPokemonId,incomingSet,requestId}=c;
  if(!user||!authority.controlledTrainerIds(game,user).includes(playerId))return fail('Only the assigned Trainer may choose.',403);
  if(typeof requestId!=='string'||!requestId.trim()||requestId.length>160)return fail('Missing request ID.',400);
  const fingerprint=JSON.stringify([c.command,playerId,swapId,incomingPokemonId,incomingSet,c.pass]);
  const old=game.playerTeamReceipts?.find(r=>r.requestId===requestId&&r.userId===user);
  if(old)return old.fingerprint===fingerprint?{ok:true,duplicate:true,game}:fail('Request already used.');
  if(c.expectedVersion!==game.version)return fail('Refresh before choosing.');
  const swap=sources(game).find(r=>r.id===swapId);
  if(!swap)return fail('This swap is no longer pending.');
  const row=pending(game,swap,now);
  if(row.playerId!==playerId)return fail('No Ancient Roar choice for this Trainer.',403);
  const d={id:randomUUID(),type:'undoAncientRoar',playerId,swapId,series:game.state.series,gym:Number(game.state.gym),
    gymId:gym(game.state),status:'available'};
  if(row.prepareId){
    if(c.pass||incomingPokemonId!==row.prepareId)return fail('Prepare only the selected replacement.');
    const result=swap.prepare(game,input(swap,row.prepareId),incomingSet,now);
    if(!result.ok)return fail(result.reason);
    d.incomingSet=structuredClone(incomingSet);
  }else if(c.pass===true&&!incomingPokemonId&&!incomingSet)d.pass=true;
  else{
    if(c.pass||incomingSet||!row.options.some(p=>p.id===incomingPokemonId))return fail('Choose an eligible alternative.');
    d.incomingId=incomingPokemonId;
  }
  const next=structuredClone(game);
  (next.undoFoundation||={decisions:[],requests:[],receipts:[]}).decisions.push(d);
  (next.playerTeamReceipts||=[]).push({userId:user,requestId,fingerprint});
  (next.state.log||=[]).unshift({id:d.id,playerId,playerIds:[playerId],series:d.series,gym:d.gym,category:'classes',
    action:'class',phase:'battle',type:'ancient-roar',timestamp:now,undoable:true,
    item:(d.pass?'Passed on Ancient Roar':d.incomingId?'Used Ancient Roar':'Prepared replacement')+' · '+swap.name});
  next.version++;next.updatedAt=now;
  return {ok:true,game:next};
}
function reason(game,d){
  if(actions(game,d.swapId).at(-1)?.id!==d.id||!sources(game).some(r=>r.id===d.swapId))
    return 'Undo the later swap decision first.';
  return '';
}
function blocksBattle(game,battleId){
  if(!game.state||!battleId)return false;
  return [game.voltSwitchReceipts,game.legacySubstituteReceipts].some(rows=>rows?.some(r=>
    r.status==='pending'&&r.gymId===gym(game.state)&&r.battleId===battleId&&
    (actions(game,r.id).some(d=>d.incomingId)||gate(game,r.id,new Date().toISOString()).error)));
}
function snapshotConflict(game,incoming){
  const s=game.state;
  if(!s||(!game.voltSwitchReceipts?.length&&!game.legacySubstituteReceipts?.length))return '';
  const key=gym(s);
  for(const battle of s.battleSchedules?.[key]?.generatedBattles||[]){
    if(battle.status!=='Not Started'||battle.battleRecordId)continue;
    const after=incoming.battleSchedules?.[key]?.generatedBattles?.find(b=>b.id===battle.id);
    if((after?.status!=='Not Started'||after.battleRecordId||gym(incoming)!==key||
      incoming.phaseState?.[key]?.currentPhase!=='battle')&&blocksBattle(game,battle.id))
      return 'Finish or undo Ancient Roar before starting this battle.';
  }
  return '';
}
module.exports={execute,view,gate,reason,actions,stageFormat,blocksBattle,snapshotConflict};

'use strict';
const {randomUUID}=require('node:crypto'),equal=require('node:util').isDeepStrictEqual;
const key=s=>s.series+':G'+Number(s.gym);
const entryKey=(s,id)=>key(s)+':'+id;
function price(tier){const index=require('./team-form-rules').tierIndex(tier);if(index<0)throw Error('Unknown rental tier.');return 1000*(index+1);}
function owned(s,id){return require('./class-ability-source').forNative(s,id,'rich-kid.secret-rental')?.record||null;}
function view(game,id){
  const s=game.state,c=owned(s,id),phase=s.phaseState?.[key(s)],row=s.secretRentals?.[entryKey(s,id)];
  if((!c&&!row)||phase?.currentPhase!=='battle')return null;
  const team=s.battleTeams?.[key(s)]?.[id],meta=phase.battlePhase||{};
  const locked=Boolean(team?.locked||game.serverLockedTeams?.[key(s)]?.includes(id));
  const canSelect=Boolean(c)&&!row?.paid&&!locked&&['teamPreparation','teamLock'].includes(meta.substep||'teamPreparation');
  const options=(c?.rentalStable||[]).filter(r=>!r.used&&r.classInstanceId===c.instanceId)
    .map(r=>({speciesId:r.speciesId,name:r.name,tier:r.tier,price:price(r.tier)}));
  const builds=s.teambuilder?.buildsByPlayerId?.[id]||[];
  const inDraft=Boolean(canSelect&&row&&builds.some(build=>build.slots?.some(slot=>slot?.pokemonRecordId===row.pokemon.id)));
  const needsRepair=Boolean(meta.substep==='sabotage'&&row&&!row.paid&&locked&&
    team?.lockedSlots?.some(slot=>slot.pokemonRecordId===row.pokemon.id)&&
    (!options.some(r=>r.speciesId===row.speciesId&&r.tier===row.tier&&row.classInstanceId===c?.instanceId)||
      Number(s.players.find(p=>p.id===id)?.balance||0)<price(row.tier)+require('./payday-costs').quote(s,{payerId:id}).reduce((n,r)=>n+r.amount,0)));
  const repairBlock=needsRepair&&meta.revisionWindows?.some(w=>w.affectedPlayerId===id&&w.status==='open')?
    'Finish the existing team revision first.':needsRepair&&!builds.some(b=>b.id===s.teambuilder?.activeBuildByPlayerId?.[id])?
    'The original active draft is unavailable.':'';
  return {playerId:id,selected:row?.pokemon?.id||'',selectedSpecies:row?.speciesId||'',paid:Boolean(row?.paid),
    locked,canSelect,options,inDraft,needsRepair,repairBlock};
}
function checkpoint(s,id){return {row:structuredClone(s.secretRentals?.[entryKey(s,id)]||null),team:structuredClone(s.battleTeams?.[key(s)]?.[id]||null),builds:structuredClone(s.teambuilder?.buildsByPlayerId?.[id]||[]),windows:structuredClone((s.phaseState?.[key(s)]?.battlePhase?.revisionWindows||[]).filter(w=>w.affectedPlayerId===id).map(w=>w.requiredChange?.secretRentalReplacement?{id:w.id,revisionType:w.revisionType,status:w.status,affectedPlayerId:w.affectedPlayerId,affectedPokemonRecordId:w.affectedPokemonRecordId,series:w.series,gym:w.gym,createdAt:w.createdAt,allowedScope:w.allowedScope,scopeBaseline:w.scopeBaseline,requiredChange:w.requiredChange}:w))};}
function execute(game,userId,c,now){const fail=(error,status=409)=>({ok:false,status,error});if(!userId)return fail('Sign in to choose a rental.',401);if(!require('./room-authority').controlledTrainerIds(game,userId).includes(c.playerId))return fail('Only the Trainer may choose this rental.',403);
 if(c.command!=='secret-rental'||!['choose','repair'].includes(c.choice)||typeof c.requestId!=='string'||!c.requestId||c.requestId.length>160)return fail('Invalid rental command.',400);
 const fingerprint=JSON.stringify([c.playerId,c.choice,c.speciesId||'']),prior=game.secretRentalReceipts?.find(r=>r.userId===userId&&r.requestId===c.requestId);if(prior)return prior.fingerprint===fingerprint?{ok:true,duplicate:true,game}:fail('Request identity changed.');if(c.expectedVersion!==game.version)return fail('Refresh before choosing a rental.');
 try{const s=game.state,v=view(game,c.playerId);if(!v)throw Error('An active owned Rich Kid Class is required during Battle preparation.');if(require('./provisional-declaration-runtime').blockingActivity(s))throw Error('Finish the pending interaction first.');const next=structuredClone(game),n=next.state,k=entryKey(s,c.playerId),id=randomUUID(),before=checkpoint(s,c.playerId);
 if(c.choice==='choose'){if(!v.canSelect)throw Error('Choose a rental before Team Lock.');const selected=v.options.find(r=>r.speciesId===c.speciesId);if(!selected)throw Error('Choose an unused member of your Rental Stable.');if(v.inDraft)throw Error('Remove the previous rental from your draft before changing it.');
 (n.secretRentals||={})[k]={playerId:c.playerId,series:s.series,gym:Number(s.gym),classInstanceId:owned(s,c.playerId).instanceId,tier:selected.tier,speciesId:selected.speciesId,paid:false,pokemon:{id:'secret-rental:'+id,...require('./pokemon-acquisition-record').startingFields(selected.name,s.series,now),acquiredSpeciesName:selected.name,acquiredSpeciesId:selected.speciesId,trainerId:c.playerId,ownerId:c.playerId,status:'Active',rosterType:'Active',rental:true,source:'Secret Rental',sourceTier:selected.tier,acquisitionTier:selected.tier,rentalSeries:s.series,rentalGym:Number(s.gym),buffs:[],effectBuffs:[]}};
 }else{
 if(!v.needsRepair)throw Error('Only a locked rental that cannot be paid for or used needs replacement.');
 if(v.repairBlock)throw Error(v.repairBlock);
 const meta=n.phaseState[key(s)].battlePhase;
 const build=n.teambuilder.buildsByPlayerId[c.playerId].find(b=>b.id===n.teambuilder.activeBuildByPlayerId[c.playerId]);
 // Window ID and source name are public. The owner alone receives the scope and note.
 (meta.revisionWindows||=[]).push({id:'team-revision:'+id,sourceEffectName:'Team revision',note:'Replace only the unpaid rental. All other slots stay locked.',revisionType:'sabotageSetRevision',requiredChange:{secretRentalReplacement:true},status:'open',affectedPlayerId:c.playerId,affectedPokemonRecordId:before.row.pokemon.id,series:s.series,gym:s.gym,createdAt:now,allowedScope:{teamMembership:true,badgeAssignments:true,affectedPokemonSet:true,unrelatedPokemonSets:false},scopeBaseline:{slots:structuredClone(build.slots)}});
 }
 // The shared Activity Log must not announce a rental before Preview.
 (n.log||=[]).unshift({id,type:'team-preparation',action:'class',category:'classes',playerId:c.playerId,playerIds:[c.playerId],series:s.series,gym:s.gym,phase:'battle',timestamp:now,item:c.choice==='repair'?'Opened a private team revision.':'Updated private team preparation.',undoable:true});
 (next.undoFoundation||={decisions:[],requests:[],receipts:[]}).decisions.push({id,type:'undoSecretRental',playerId:c.playerId,series:s.series,gym:s.gym,before,after:checkpoint(n,c.playerId),status:'available'});
 (next.secretRentalReceipts||=[]).push({userId,requestId:c.requestId,fingerprint});next.version++;next.updatedAt=now;return {ok:true,game:next};}catch(e){return fail(e.message);}}
function settle(state,gymId,now,game){const pending=[];for(const [id,team] of Object.entries(state.battleTeams?.[gymId]||{})){const row=state.secretRentals?.[entryKey(state,id)];if(!row||row.paid||!team.locked||!team.lockedSlots?.some(s=>s.pokemonRecordId===row.pokemon.id))continue;const c=owned(state,id),stable=c?.rentalStable?.find(r=>r.speciesId===row.speciesId&&r.tier===row.tier&&r.classInstanceId===row.classInstanceId&&!r.used),p=state.players.find(p=>p.id===id),fee=price(row.tier);if(!stable||c.instanceId!==row.classInstanceId)throw Error('A Secret Rental is no longer available. Its Trainer must correct the team.');if(!Number.isSafeInteger(p.balance)||p.balance<fee+require('./payday-costs').quote(state,{payerId:id}).reduce((n,r)=>n+r.amount,0))throw Error('A Trainer cannot afford their Secret Rental. They must replace it in Teambuilder before Preview.');pending.push({row,stable,p,fee});}
 for(const {row,stable,p,fee} of pending){const id='secret-rental-payment:'+row.pokemon.id;if(game)require('./payday-costs').commit(game,{payerId:p.id,sourceEffectId:id,paymentId:'payday:'+id},now);else if(require('./payday-costs').quote(state,{payerId:p.id}).length)throw Error('Rental activation requires the authoritative game transaction.');const before=p.balance;p.balance-=fee;stable.used=true;row.paid=true;row.paidAt=now;row.price=fee;(state.moneyLedger||=[]).unshift({id,playerId:p.id,amount:-fee,direction:'spend',sourceType:'secret-rental',series:state.series,gym:state.gym,phase:'battle',timestamp:now,balanceBefore:before,balanceAfter:p.balance});(state.log||=[]).unshift({id,type:'secret-rental-payment',action:'class',category:'classes',playerIds:[p.id],series:state.series,gym:state.gym,phase:'battle',timestamp:now,item:row.pokemon.name+' · Secret Rental · $'+fee});}}
function reason(game,d){return key(game.state)!==d.series+':G'+d.gym||
  (!d.after.team?.locked&&game.serverLockedTeams?.[key(game.state)]?.includes(d.playerId))||
  !equal(checkpoint(game.state,d.playerId),d.after)?'Undo later draft or team changes first.':'';}
function reverse(game,d){const s=game.state,k=entryKey(s,d.playerId);s.secretRentals||={};if(d.before.row)s.secretRentals[k]=structuredClone(d.before.row);else delete s.secretRentals[k];const meta=s.phaseState[key(s)].battlePhase;meta.revisionWindows=[...(meta.revisionWindows||[]).filter(w=>w.affectedPlayerId!==d.playerId),...structuredClone(d.before.windows)];}
function snapshotConflict(game,s){
 const repairs=v=>Object.entries(v?.phaseState||{}).map(([k,p])=>[k,(p.battlePhase?.revisionWindows||[]).filter(w=>w.requiredChange?.secretRentalReplacement).map(w=>({id:w.id,status:w.status,affectedPlayerId:w.affectedPlayerId,affectedPokemonRecordId:w.affectedPokemonRecordId,scopeBaseline:w.scopeBaseline,requiredChange:w.requiredChange}))]).filter(([,w])=>w.length);
 if(!equal(repairs(game.state),repairs(s)))return 'Rental replacement windows require server commands.';
if(!equal(game.state?.secretRentals||{},s.secretRentals||{}))return 'Secret Rentals require server commands.';const ledger=v=>(v?.moneyLedger||[]).filter(r=>r.sourceType==='secret-rental');return equal(ledger(game.state),ledger(s))?'':'Secret Rental payments require server commands.';}
module.exports={execute,view,settle,price,reason,reverse,snapshotConflict};

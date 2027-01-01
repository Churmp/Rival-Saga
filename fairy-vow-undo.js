'use strict';
const {isDeepStrictEqual:equal}=require('node:util');
const referee=require('./referee-resolution-undo');
const {hasAbilityOption}=require('./team-build-validation');

// A free, unopposed Vow can be withdrawn as one decision. Real responses,
// transfers and paid or protected outcomes still need their own inverses.
function plan(game,d,event){
  const state=game.state,blocked={reason:'Undo the responses and resolution first.'};
  if(d.auraId||d.quickChange||d.takeover||d.actorPatch||event.payload.targetPokemonId!==d.pokemonId||
    event.responses?.some(r=>r.type!=='pass')||!require('./class-venom-seal').windowOpen(state))return blocked;
  const steps=game.undoFoundation.decisions.filter(row=>row.activityId===event.id&&row.id!==d.id&&row.status==='available');
  const logs=new Map(state.log.filter(l=>l.linkedEventId===event.id&&!l.undone).map(l=>[l.id,l.type]));
  const root=steps.find(row=>logs.get(row.id)==='interaction-resolved');
  if(!root?.expected||steps.some(row=>row.type!=='undoRefereeResolution'||row.paydayPaymentIds?.length||
    !(row===root||logs.get(row.id)==='interaction-pass'&&row.passActivityBefore||
      logs.get(row.id)==='silencing-choice'&&row.playerId===d.playerId&&row.changes.every(c=>['teambuilder','lingeringStatuses'].includes(c.key))))||
    root.changes.some(c=>!['teambuilder','lingeringStatuses','interactionEvents','effectAuditRecords','liveTable'].includes(c.key)
      &&(c.existed||!equal(root.expected[c.key],[])&&!equal(root.expected[c.key],{}))))return blocked;
  const status=root.expected.lingeringStatuses?.find(r=>r.sourceEffectId===event.id&&r.type==='curse-silencing');
  if(!status||!equal(status.affectedRosterInstanceIds,[d.pokemonId]))return blocked;
  const latest=steps.at(-1).expected;
  if(!latest||!equal(state.lingeringStatuses,latest.lingeringStatuses)||
    !equal(state.teambuilder?.setRepairByStatusId,latest.teambuilder?.setRepairByStatusId))return blocked;

  // The repair can change only this status's completion flag. Never absorb
  // another Curse or a change to the duration between resolution and repair.
  const statuses=state.lingeringStatuses.map(r=>r.id===status.id?
    {...r,payload:{...r.payload,repairStatus:status.payload.repairStatus}}:r);
  const repairs=state.teambuilder?.setRepairByStatusId;
  const key=status.id+':'+d.playerId;
  if(!repairs?.[key]?.serverOwned)return blocked;
  const rows=repairs[key].affectedBuilds;
  const original=root.changes.find(c=>c.key==='teambuilder')?.before;
  for(const row of rows){
    const target=builder=>builder?.buildsByPlayerId?.[d.playerId]?.find(b=>b.id===row.buildId)?.slots?.[row.slotIndex];
    if(row.rosterInstanceId!==d.pokemonId||target(state.teambuilder)?.pokemonRecordId!==d.pokemonId||
      target(original)?.pokemonRecordId!==d.pokemonId)return blocked;
  }
  // The inverse below never writes inventories or replaces drafts. Compare
  // all other Referee dependencies, including owner, phase, money and buffs.
  const players=state.players.map(({inventory,...player},i)=>Object.hasOwn(root.expected.players[i]||{},'inventory')
    ?{...player,inventory:root.expected.players[i].inventory}:player);
  const check={...game,state:{...state,players,teambuilder:root.expected.teambuilder,lingeringStatuses:statuses}};
  return {reason:require('./undo-commands').reason(check,root),root,steps,rows,status};
}

function reverse(game,d,event,userId,now){
  const {root,steps,rows,status,reason}=plan(game,d,event);
  if(reason)throw Error(reason);
  const builder=game.state.teambuilder;
  const original=root.changes.find(c=>c.key==='teambuilder')?.before;
  referee.reverse(game,root,{userId,now});
  for(const row of rows){
    if(row.status!=='completed')continue;
    const find=source=>source.buildsByPlayerId[d.playerId].find(b=>b.id===row.buildId);
    const build=find(builder),slot=build.slots[row.slotIndex],before=find(original).slots[row.slotIndex];
    slot.moves=structuredClone(before.moves);
    if(before.moveProvenance)slot.moveProvenance=structuredClone(before.moveProvenance);
    else delete slot.moveProvenance;
    build.updatedAt=now;
  }
  for(const [key,repair] of Object.entries(builder.setRepairByStatusId)){
    if(repair.sourceStatusId===status.id)delete builder.setRepairByStatusId[key];
  }
  game.state.teambuilder=builder;
  const ids=new Set(steps.map(row=>row.id));
  for(const row of steps)row.status='undone';
  for(const entry of game.state.log)if(ids.has(entry.id))Object.assign(entry,{undone:true,undoneBy:userId,undoneAt:now});
  for(const request of game.undoFoundation.requests)if(ids.has(request.decisionId)&&request.status==='pending')
    Object.assign(request,{status:'approved',reviewedBy:userId,reviewedAt:now});
}

// Keep only the target's selections on the private decision. An equipped
// reward may have displaced an ordinary move or Ability after the grant.
function draftSelections(state,playerId,pokemonId){
  return (state.teambuilder?.buildsByPlayerId?.[playerId]||[]).flatMap(build=>{
    const slot=build.slots?.find(s=>s.pokemonRecordId===pokemonId);
    return slot?[structuredClone({buildId:build.id,moves:slot.moves,moveProvenance:slot.moveProvenance,ability:slot.ability})]:[];
  });
}

function clearLostAccess(state,d,now){
  const {pokemonId,add}=d.changes[0];
  const move=add.find(b=>b.type==='moveGrant').moveNames[0],ability=add.find(b=>b.type==='abilityGrant').abilityName;
  const pokemon=state.pokemonRecords.find(p=>p.id===pokemonId);
  const owner=state.players.find(p=>p.id===pokemon.trainerId);
  let access;
  for(const build of state.teambuilder?.buildsByPlayerId?.[pokemon.trainerId]||[]){
    for(const [index,slot] of (build.slots||[]).entries()){
      if(slot.pokemonRecordId!==pokemonId||!(slot.moves?.includes(move)||slot.ability===ability))continue;
      access||=require('./server-team-rules').createValidationContext(state);
      const prior=d.previousSets?.find(s=>s.buildId===build.id);
      const form=access.teambuilderBattlePokemonForSlot(slot,pokemon);
      const options={pokemonRecord:pokemon,partySlotIndex:index,inheritanceDonorId:slot.inheritanceDonorId,
        heldSlot:access.teambuilderEffectiveSlot(slot,pokemon),partyPoolSize:build.slots.filter(s=>s.pokemonRecordId).length};
      if(slot.ability===ability){
        const legal=access.teambuilderAbilityOptionsForPokemon(form,options);
        if(!hasAbilityOption(legal,ability)){
          slot.ability=prior?.ability&&hasAbilityOption(legal,prior.ability)?prior.ability:'';
          build.updatedAt=now;
        }
      }
      if(slot.moves?.includes(move)){
        const legal=access.legalMoveOptionsForPokemon(form,owner,options);
        if(legal.some(m=>m.name===move))continue;
        const i=slot.moves.indexOf(move);
        const old=prior?.moves?.[i];
        const restore=old&&!slot.moves.includes(old)&&legal.some(m=>m.name===old&&m.assignable!==false);
        slot.moves[i]=restore?old:'';
        if(slot.moveProvenance)slot.moveProvenance[i]=restore?structuredClone(prior.moveProvenance?.[i]||{}):{};
        build.updatedAt=now;
      }
    }
  }
}
module.exports={plan,reverse,draftSelections,clearLostAccess};

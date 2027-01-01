'use strict';

// Build the owner's menu from the live roster. Nothing in this menu authorizes
// a release by itself. Rebuild it on submit and resume the original resolver.
const fixed = new Set(['family-memory','forecast-transfer','spider-web']);
const label = p => ({id:p.id,name:p.name});
const allowed = check => {
  try { check(); return true; } catch { return false; }
};

function options(game,start,now) {
  const s=game.state, saved=start.continuation||{};
  const {kind,playerId,pokemonId,id}=start.boundary.source;
  const base={activityId:id,kind,donors:[]};
  // These require the specific Legacy substitute, pair, or trapped Pokémon.
  if(fixed.has(kind))return base;
  const owned=s.pokemonRecords.filter(p=>p.trainerId===playerId&&p.id!==pokemonId&&
    (p.rosterType||'Active')==='Active'&&!p.unrecoverable);
  if(saved.masteryRollId){
    const provider=kind==='dna-splice'?require('./victory-road-dna-splice'):require('./victory-road-inheritance');
    const rows=provider.candidates(s,playerId,Date.parse(now));
    const recipients=rows.map(r=>({id:r.pokemonId,name:r.name}));
    const donors=rows.filter(r=>r.donorEligible&&owned.some(p=>p.id===r.pokemonId)&&
      recipients.some(t=>t.id!==r.pokemonId)).map(r=>({id:r.pokemonId,name:r.name,moves:r.moves,abilities:r.abilities}));
    return {...base,donors,recipients};
  }
  if(kind==='dragons-den'){
    const session=s.actionServiceSessions.find(v=>v.id===saved.temporaryVisitKey);
    const target=s.pokemonRecords.find(p=>p.id===session?.pokemonId&&p.trainerId===playerId);
    if(!target)return base;
    const heir=saved.command.offerId==='heir';
    const {donors}=require('./temporary-dragon-deals').choices(s,target,now);
    return {...base,donors:donors.filter(d=>owned.some(p=>p.id===d.id)&&d.moves.length&&(!heir||d.abilities.length))
      .map(d=>({...d,abilities:heir?d.abilities:undefined}))};
  }
  if(kind==='estate-office'||saved.birthright){
    const player=s.players.find(p=>p.id===playerId);
    const recipients=require('./temporary-action-options').estatePokemon(s,playerId).map(label);
    for(const donor of owned){
      const targets=recipients.filter(t=>t.id!==donor.id&&allowed(()=>{
        const c={playerId,pokemonId:donor.id,targetPokemonId:t.id};
        if(saved.birthright)require('./perk-birthright').prepare(game,c,now);
        else require('./temporary-action-estate').prepare(game,player,c,now);
      }));
      if(targets.length)base.donors.push({...label(donor),recipients:targets});
    }
    return base;
  }
  const context=require('./class-shelter-release').releaseContext(game,id);
  for(const pokemon of owned){
    const row=label(pokemon);
    try{
      const draft=retarget(game,start,{donorId:pokemon.id});
      const c=draft.continuation||{};
      const mon=require('./roster-commands').releaseTarget(game,playerId,pokemon.id);
      if(c.laterCommand)require('./class-later-loser').validate(game,c.laterCommand);
      else if(c.flyCommand)require('./class-birdkeeper-fly').checkMaterials(game,c.flyCommand,c.flyCopy);
      else if(c.training){
        if(saved.training.donorId===pokemonId&&saved.training.source==='donor'){
          const training=require('./type-package-training');
          const offer=training.options(game,playerId,Date.parse(now)).find(o=>o.acquisitionId===c.training.acquisitionId);
          row.abilities=offer?.materials.find(m=>m.id===pokemon.id)?.abilities.filter(trait=>
            allowed(()=>training.validate(game,{...c.training,trait},now)));
          if(!row.abilities?.length)continue;
        }else require('./type-package-training').validate(game,c.training,now);
      }else if(c.hex||c.maroon){
        const cost=c.hex||c.maroon;
        if(new Set(cost.materialIds).size!==cost.materialIds.length)continue;
        if(c.hex)require('./ability-hex-command').material(game,playerId,pokemon.id);
        else{
          require('./class-maroon').material(game,playerId,pokemon.id);
          const others=cost.chosenTypes.filter((_,i)=>i!==c.nextMaterial-1);
          row.types=require('./team-rule-context').naturalTypes(mon).filter(t=>!others.includes(t));
          if(!row.types.length)continue;
        }
      }else if(kind==='quick-ball')require('./route-encounter-commands').checkShelter(game,draft);
      else if(kind==='drag-under')require('./class-drag-under-command').checkShelter(game,draft);
      else if(kind==='contingency-protocol')require('./class-scientist').validateContingency(s,draft.boundary.source,mon);
      else if(kind==='graduate-research'){
        const copy=start.quickChange&&require('./class-actor-performances').pendingSource(game,start.quickChange,playerId,'professor.graduate-research');
        require('./class-graduate-research').validate(s,mon,id,copy);
      }else require('./modifier-roster-market').releaseTerms(context,mon,kind);
      base.donors.push(row);
    }catch{ /* This roster record cannot pay the original cost. */ }
  }
  return base;
}

// Change only the interrupted slot in a private continuation copy. Keeping
// nextMaterial skips Shelter for this slot, but preserves later original slots.
function retarget(game,start,pick){
  const {donorId,recipientId,move,ability,type}=pick;
  const old=start.boundary.source, source={...old,pokemonId:donorId};
  const pokemon=game.state.pokemonRecords.find(p=>p.id===donorId);
  const c=structuredClone(start.continuation||{});
  const index=c.nextMaterial-1;
  if(c.masteryRollId)c.choices=[{donorId,pokemonId:recipientId,...(old.kind==='dna-splice'?{move,ability}:{})}];
  if(c.temporaryVisitKey){
    if(old.kind==='estate-office')Object.assign(c.command,{pokemonId:donorId,targetPokemonId:recipientId});
    else Object.assign(c.command,{donorId,moveNames:[move],...(c.command.offerId==='heir'?{abilityName:ability}:{})});
  }
  if(c.laterCommand)c.laterCommand.releaseIds[index]=donorId;
  if(c.flyCommand){
    if(c.flyCommand.command==='fly-reroll')c.flyCommand.materialId=donorId;
    else c.flyCommand.flyMaterialIds[index]=donorId;
  }
  if(c.training||c.hex||c.maroon){
    (c.training||c.hex||c.maroon).materialIds[index]=donorId;
    if(c.maroon)c.maroon.chosenTypes[index]=type;
    if(c.training?.source==='donor'&&c.training.donorId===old.pokemonId)Object.assign(c.training,{donorId,trait:ability});
  }
  if(old.kind==='drag-under')c.declaration.pokemonId=donorId;
  return {...start,boundary:{source,pokemon:structuredClone(pokemon)},continuation:c};
}

function select(game,start,pick,now){
  const menu=options(game,start,now);
  const donor=menu.donors.find(d=>d.id===pick?.donorId);
  const recipients=donor?.recipients||menu.recipients;
  if(!donor||recipients&&(!recipients.some(t=>t.id===pick.recipientId)||pick.recipientId===donor.id)||
      donor.moves&&!donor.moves.includes(pick.move)||donor.abilities&&!donor.abilities.includes(pick.ability)||
      donor.types&&!donor.types.includes(pick.type))throw Error('Choose a legal replacement and complete all required selections.');
  return retarget(game,start,pick);
}

function view(game,controlled){
  const s=game.state;
  if(!s.liveTable?.currentPendingEventId)return;
  const e=s.interactionEvents?.find(row=>row.id===s.liveTable?.currentPendingEventId&&row.status==='open'&&
    row.sourceType==='rescue-shelter-choice'&&row.payload?.replacement&&controlled.includes(row.payload.playerId));
  if(!e)return;
  const start=game.undoFoundation?.decisions.find(d=>d.boundary?.source.id===e.id&&d.status==='available');
  if(start)return options(game,start,new Date().toISOString());
}
module.exports={options,select,view};

'use strict';
const teams=require('./server-team-rules');
const roster=require('./team-rule-context');
const validation=require('./team-build-validation');
const permissions=require('./team-permission-rules');
const {types}=require('./modifier-type-bounty');

const pairs=types.flatMap((type,index)=>types.slice(index+1).map(other=>[type,other]));
const typeBits=new Map(types.map((type,index)=>[type,1<<index]));
const typeMask=typing=>typing.reduce((mask,type)=>mask|(typeBits.get(type)||0),0);
let lockMasks;
function allLockMasks(){
  if(lockMasks)return lockMasks;
  lockMasks=[];
  function visit(mask,index,left){
    if(!left){lockMasks.push(mask);return;}
    for(let i=index;i<=types.length-left;i++)visit(mask|(1<<i),i+1,left-1);
  }
  visit(0,0,9);
  return lockMasks;
}

function assignUniqueAbilities(slots, choices) {
  const owners=new Map();
  function assign(index,seen) {
    for(const ability of choices[index]) {
      if(seen.has(ability))continue;
      seen.add(ability);
      if(!owners.has(ability)||assign(owners.get(ability),seen)){
        owners.set(ability,index);
        return true;
      }
    }
    return false;
  }
  if(!slots.every((slot,index)=>assign(index,new Set())))return false;
  for(const [ability,index] of owners)slots[index].ability=ability;
  return true;
}

function feasibleTargets(state,player,targets,{now,maxNodes,eligible,coveredBy,prefer,requireFullParty=false,coverageKey,canExtend,requiredTypeMasks}) {
  const gymKey=`${state.series}:G${state.gym}`,formats=roster.partyFormats(state,player.id);
  const late=roster.awaitingLateParty(state,player.id);
  const checkState=late?{...state,phaseState:{...state.phaseState,[gymKey]:{...state.phaseState?.[gymKey],
    battlePhase:{...state.phaseState?.[gymKey]?.battlePhase,formatFinalPlayers:[...(state.phaseState?.[gymKey]?.battlePhase?.formatFinalPlayers || []),player.id]}}}}:state;
  const context=teams.createValidationContext(checkState,now),clauses=validation.activePartyClauses(checkState);
  const fullLatePool=late&&roster.gymPartyModifier(state,'late-registration');
  const poolContext=fullLatePool?teams.createValidationContext(state,now):null;
  const size=roster.teamSize(checkState,player.id),minimum=requireFullParty||late||formats.includes('open-roster')?size:1;
  const budget=require('./perk-runtime').effectiveBadgePoints(state,player);
  const effectOptions=context.controlTokenEffectOptions();
  if(context.controlTokenEffects.pendingArenaTrapCustomizations(state,player.id,effectOptions).length){
    throw Error('Complete pending Arena Trap choices before checking Party eligibility.');
  }
  const individual={...context,state:{...checkState,modifierInstances:(checkState.modifierInstances || []).filter(row=>row.modifierId!=='roster-audit')},
    deferPartyModifiers:()=>true,formatTeamErrors:()=>[],tokenControlController:{validateDraftArenaTrapRequirements:()=>({errors:[]})}};
  const rows=context.battleRosterForPlayer(player.id).flatMap(pokemon=>{
    if(!teams.pokemonAvailableForLock(checkState,pokemon,effectOptions))return [];
    const formOptions=context.battleFormOptionsForPokemon(pokemon).filter(form=>form.isLegal).flatMap(form=>{
      const typing=context.speciesTypes(form.species);
      if(!typing.length)throw Error('A Battle Party form is missing from the Type catalog.');
      const slot={pokemonRecordId:pokemon.id,selectedBattleSpecies:form.species,slotIndex:0,moves:[]};
      slot.assignedBadgePoints=context.teambuilderRequiredBadgePointsForSlot(slot);
      if(slot.assignedBadgePoints>budget||!validation.validate({slots:[slot]},player.id,individual).valid)return [];
      const battlePokemon=context.teambuilderBattlePokemonForSlot(slot,pokemon);
      return [{slot,pokemon,battlePokemon,typing,mask:typeMask(typing)}];
    });
    return formOptions.length?[formOptions]:[];
  });
  if(rows.length<(fullLatePool?8:minimum))return [];
  if(prefer)rows.sort(([a],[b])=>Number(prefer(b.pokemon.id))-Number(prefer(a.pokemon.id)));
  const availableTypes=new Set(rows.flatMap(row=>row.flatMap(option=>option.typing)));
  const remaining=new Set(targets.filter(target=>eligible(target,availableTypes,rows,size)));
  const found=new Set();
  const checked=new Set();
  const cup=permissions.activeModifier(state,'monotype-cup');
  const sharedType=permissions.activeModifier(state,'half-monotype')||formats.includes('monotype');
  const uniqueTypes=permissions.activeModifier(state,'type-clause')||formats.includes('type-clause');
  const positional=sharedType||formats.some(format=>['stabmons','alphabet-cup','inheritance','bluntmons','almost-any-ability'].includes(format))
    || (clauses.has('all-out-offense') && ['bluntmons-exhibition','alphabet-cup-exhibition','stabmons-exhibition']
      .some(id=>permissions.activeModifier(state,id)))
    || require('./perk-runtime').has(state,player.id,'ace-slot')
    || (state.lingeringStatuses || []).some(row=>row.type==='ironman-contract'&&row.status==='active'&&row.targetPlayerId===player.id);
  const spareCosts=poolContext?rows.map(options=>[6,7].map(slotIndex=>Math.min(...options.map(({slot})=>
    poolContext.teambuilderRequiredBadgePointsForSlot({...slot,slotIndex}))))):null;
  const rowMasks=requiredTypeMasks?rows.map(forms=>forms.reduce((mask,form)=>mask|form.mask,0)):[];
  const suffixMasks=[...rowMasks,0];
  for(let i=rowMasks.length-1;i>=0;i--)suffixMasks[i]|=suffixMasks[i+1];
  function affordablePool(used,cost){
    if(!spareCosts)return true;
    const spare=spareCosts.filter((_,index)=>!used.has(index));
    return spare.some(([first],index)=>spare.some(([,second],other)=>index!==other&&cost+first+second<=budget));
  }
  function validateParty(selected) {
    const slots=selected.map(({slot})=>({...slot}));
    const options=selected.map(({pokemon},partySlotIndex)=>({pokemonRecord:pokemon,partySlotIndex}));
    if(clauses.has('all-out-offense')){
      selected.forEach(({pokemon,battlePokemon},index)=>{
        const rules=context.teambuilderRuleContextForPokemon(pokemon);
        const blocked=new Set([...rules.bannedMoveNames,...rules.blockedItemOrMoveNames].map(name=>name.toLowerCase()));
        slots[index].moves=context.legalMoveOptionsForPokemon(battlePokemon,player,options[index]).filter(({name})=>{
          const move=context.teambuilderMoveData(name);
          return !validation.moveRestriction(clauses,move,name)&&!blocked.has(name.toLowerCase())&&['physical','special'].includes(String(move?.category || '').toLowerCase())&&
            (!clauses.has('technical-battle')||!(Number(move.power)>90));
        }).slice(0,2).map(move=>move.name);
      });
    }
    if(clauses.has('ability-clause')){
      const exhibition=permissions.aaaExhibition(state,player.id);
      const choices=selected.map(({battlePokemon},index)=>context.teambuilderAbilityOptionsForPokemon(battlePokemon,
        {...options[index],excludeAaaExhibition:true}));
      const candidates=exhibition?selected.map(({pokemon},index)=>({pokemon,index}))
        .filter(({pokemon})=>!exhibition.pokemonId||exhibition.pokemonId===pokemon.id):[];
      if(!assignUniqueAbilities(slots,choices) && !candidates.some(({index})=>{
        const withExhibition=choices.slice();
        withExhibition[index]=context.teambuilderAbilityOptionsForPokemon(selected[index].battlePokemon,options[index]);
        return assignUniqueAbilities(slots,withExhibition);
      }))return false;
    }
    return validation.validate({slots,gym:state.gym},player.id,context).valid;
  }
  let nodes=0;
  function search(selected,typing,cost,start,used) {
    if(!remaining.size)return;
    if(canExtend && selected.length && !canExtend(remaining,selected))return;
    if(requiredTypeMasks){
      const available=positional?rowMasks.reduce((mask,rowMask,index)=>used.has(index)?mask:mask|rowMask,0):suffixMasks[start];
      const possible=typeMask([...typing])|available;
      if(![...remaining].some(target=>{
        const required=requiredTypeMasks.get(target);
        return (required&possible)===required;
      }))return;
    }
    if(++nodes>maxNodes)throw Error('Party eligibility needs more evaluation before applying this modifier.');
    const signature=selected.length>=minimum?coverageKey?.(selected):undefined;
    if(selected.length>=minimum&&!checked.has(signature)&&(!clauses.has('type-diversity')||typing.size>=8)&&affordablePool(used,cost)){
      const covered=[...remaining].filter(target=>coveredBy(target,typing,selected));
      if(covered.length&&validateParty(selected)){
        if(signature!==undefined)checked.add(signature);
        covered.forEach(pair=>{found.add(pair);remaining.delete(pair);});
        if(!remaining.size)return;
      }
    }
    if(selected.length===size||selected.length+(positional?rows.length-used.size:rows.length-start)<minimum)return;
    for(let i=start;i<rows.length&&remaining.size;i++){
      if(used.has(i))continue;
      for(const option of rows[i]){
        if(uniqueTypes&&option.typing.some(type=>typing.has(type)))continue;
        if((cup||(sharedType&&selected.length<3))&&selected.length>0&&
          !selected.reduce((common,row)=>common&row.mask,option.mask))continue;
        const slot={...option.slot,slotIndex:selected.length};
        slot.assignedBadgePoints=context.teambuilderRequiredBadgePointsForSlot(slot);
        if(cost+slot.assignedBadgePoints>budget)continue;
        used.add(i);
        search([...selected,{...option,slot}],new Set([...typing,...option.typing]),cost+slot.assignedBadgePoints,positional?0:i+1,used);
        used.delete(i);
        if(!remaining.size)break;
      }
    }
  }
  search([],new Set(),0,0,new Set());
  return targets.filter(pair=>found.has(pair));
}

function legalTargets(state,modifierId,previous,{now=Date.now(),maxNodes=50000}={}) {
  if(modifierId==='type-lock'){
    const saved=previous?.types;
    if(previous&&(!Array.isArray(saved)||saved.length!==9||new Set(saved).size!==9||!saved.every(type=>typeBits.has(type)))){
      throw Error('Invalid saved Type Lock Types.');
    }
    let masks=saved?[typeMask(saved)]:allLockMasks();
    for(const player of state.players){
      masks=feasibleTargets(state,player,masks,{now,maxNodes,requireFullParty:true,
        eligible:(mask,_typing,rows,size)=>rows.filter(row=>row.some(form=>form.mask&mask)).length>=size,
        coveredBy:(mask,_typing,party)=>party.every(form=>form.mask&mask),
        canExtend:(remaining,party)=>{
          for(const mask of remaining)if(party.every(form=>form.mask&mask))return true;
          return false;
        },
        coverageKey:party=>party.map(form=>form.mask).sort((a,b)=>a-b).join(',')
      });
      if(!masks.length)break;
    }
    return state.players.length?masks.map(mask=>types.filter(type=>typeBits.get(type)&mask)):[];
  }
  const diversity=modifierId==='type-diversity';
  const saved=previous?.types;
  let targets=diversity?[null]:saved?pairs.filter(pair=>saved.length===2&&pair.every(type=>saved.includes(type))):pairs;
  const requiredTypeMasks=diversity?undefined:new Map(targets.map(pair=>[pair,typeMask(pair)]));
  for(const player of state.players){
    const covered=(pair,typing)=>pair ? pair.every(type=>typing.has(type)) : typing.size>=8;
    targets=feasibleTargets(state,player,targets,{now,maxNodes,eligible:covered,coveredBy:covered,requiredTypeMasks});
    if(!targets.length)break;
  }
  return state.players.length?targets:[];
}

function parameters(state,modifierId,previous,draw,options) {
  const diversity=modifierId==='type-diversity',saved=previous?.types;
  if(previous && modifierId==='type-rivalry' && (!Array.isArray(saved)||saved.length!==2||new Set(saved).size!==2))throw Error('Invalid saved Type Rivalry pair.');
  const targets=legalTargets(state,modifierId,previous,options);
  if(!targets.length){
    if(modifierId==='type-lock')throw Error(saved?'The saved Type Lock Types no longer leave every Trainer a legal Party.':
      'No nine-Type roll leaves every Trainer a legal Party for Type Lock.');
    throw Error(diversity?'Every Trainer needs a legal Party with 8 distinct Types.':saved ?
      'The saved Type Rivalry pair no longer works for every Trainer.' : 'No Type Rivalry pair can be fielded by every Trainer.');
  }
  return diversity?undefined:{types:saved ? [...saved] : [...targets[draw(targets.length)]]};
}

function hasLegalParty(state,player,{now=Date.now(),maxNodes=50000,eligible,coveredBy,prefer}={}){
  return feasibleTargets(state,player,[null],{now,maxNodes,prefer,requireFullParty:true,
    eligible:(_target,_types,rows,size)=>eligible(rows.map(row=>row[0].pokemon.id),size),
    coveredBy:(_target,_types,slots)=>coveredBy(slots.map(row=>row.pokemon.id))
  }).length>0;
}

function firstTrainerWithoutLegalParty(state,modifierId,now){
  const gymKey=`${state.series}:G${state.gym}`;
  const trial={...state,modifierInstances:[...(state.modifierInstances || []),{modifierId,gymKey,status:'active'}]};
  return (state.players || []).find(player=>!hasLegalParty(trial,player,{
    now,eligible:(ids,size)=>ids.length>=size,coveredBy:()=>true
  }));
}

// A rival must still be able to field a legal party without the nominee.
function removablePartyMembers(state,player,ids,now=Date.now()){
  const forced=require('./token-control-effects').forcedTeamRequirements(state,player.id,{
    series:state.series,gym:state.gym,seriesOrder:state.seriesOrder||[],phase:'battle'
  }).rosterInstanceIds;
  return feasibleTargets(state,player,ids.filter(id=>!forced.includes(id)),{
    now,maxNodes:50000,eligible:()=>true,
    coveredBy:(id,types,slots)=>!slots.some(row=>row.pokemon.id===id)&&
      forced.every(key=>slots.some(row=>row.pokemon.id===key))
  });
}
module.exports={removablePartyMembers,legalTargets,parameters,hasLegalParty,firstTrainerWithoutLegalParty};

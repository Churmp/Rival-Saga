'use strict';
const selection=require('./modifier-selection');
const {isDeepStrictEqual}=require('node:util');
const definitions=new Map(selection.catalog.entries.map(row=>[row.id,row]));
// These effects read their saved parameters directly throughout their lifetime.
const portable=new Set(['lingering-curses','roster-amnesty','ability-draft','move-draft','type-injection','loaner-program','item-rental','move-tutor-day','battle-ready-week','type-bounty','repel-grant','badge-grant','city-festival','total-amnesty','classless-gym','move-embargo','ability-embargo','torment','public-inventory','open-leads','open-teamsheets',
  'gate-breach','gate-closure','gate-spotlight','detour','equal-road','golden-road','road-toll',
  'victory-road-festival','open-format','power-creep','power-recession','token-holiday','token-embargo',
  'no-recovery','priority-ban','protect-embargo','no-held-items','choice-embargo','open-equipment',
  'all-out-offense','technical-battle','item-clause','berry-season','level-equalizer','type-specialization',
  'weather-license','terrain-license','type-tax','sponsored-types',
  'ability-clause','no-setup','tier-diversity','restricted-division','tier-showcase','natural-league',
  'tera-festival','tera-embargo','alphabet-cup-exhibition','stabmons-exhibition','aaa-exhibition',
  'inheritance-exhibition','clean-sweep','half-monotype','type-clause','type-diversity','type-rivalry','type-lock',
  'bluntmons-exhibition','long-match','trade-deadline','ceasefire','transit-strike','express-service','public-transit',
  'extended-hours','maintenance-day','power-outage','route-festival','trail-closure','route-rush',
  'open-season','free-exploration','conservation-order','explorers-luck','catch-release',
  'prize-money','hazard-pay','knockout-bonus','high-stakes','cost-of-living','sale-week','prospect-showcase',
  'center-subsidy','rescue-week','city-pass','loyalty-program','department-store-vip','ranger-mobilization',
  'move-research-grant','ability-research-grant','frontier-vip','research-breakthrough','intensive-training','casino-night','dark-moon',
  'sellers-market','curse-bounty','curse-insurance','discovery-bonus','buyback-program','trading-season',
  'open-preparation','hidden-information','short-match','open-books','partial-preview',
  'late-registration','free-agency','fresh-faces','old-reliables',
  'event-forecast','family-forecast']);

portable.add('roster-audit');
portable.add('inventory-purge');
portable.add('type-draft');
portable.add('restricted-list');
portable.add('open-enrollment');
portable.add('identity-crisis');
portable.add('double-major');
portable.add('native-season');
portable.add('cross-regional-migration');
portable.add('monotype-cup');
const provider={
  inspect(context,instances){
    const targets=instances.filter(row=>!row.parentInstanceId&&!row.suppressed&&
      definitions.get(row.modifierId)?.duration.kind==='current-gym'&&
      (row.status==='active'||context.activeEchoTargetIds?.includes(row.instanceId)));
    if(!targets.length)return {status:'ineligible',reason:'no_active_one_gym_modifier'};
    if(targets.some(row=>!portable.has(row.modifierId)))return {status:'unsupported',reason:'echo_target_lifecycle',owner:'M14.3'};
    return {status:'eligible',legalParameters:targets.map(row=>({targetInstanceId:row.instanceId}))};
  },
  activateRules(context){return {status:'supported',context,changes:[]};}
};

function carry(state,previous,inputs,providers,game){
  if(!previous)return null;
  const order=state.seriesOrder?.length?state.seriesOrder:['Kanto','Johto','Hoenn','Sinnoh','Unova','Kalos','Alola','Galar','Paldea'];
  const gym=Number(state.gym),gymKey=state.series+':G'+gym;
  const priorKey=gym>1?state.series+':G'+(gym-1):order[order.indexOf(state.series)-1]+':G9';
  if(previous.gymKey!==priorKey)return null;
  const echo=previous.instances.find(row=>row.modifierId==='rule-echo'&&row.status==='active'&&!row.suppressed);
  if(!echo)return null;
  const target=previous.instances.find(row=>row.instanceId===echo.parameters.targetInstanceId);
  if(!target||!portable.has(target.modifierId))throw Error('Restore the saved Rule Echo target before opening.');
  if(target.suppressed||!['active','resolved'].includes(target.status))return null;
  const partyHistory=['fresh-faces','old-reliables'].includes(target.modifierId);
  const bounty=target.modifierId==='type-bounty';
  const audit=target.modifierId==='roster-audit';
  const rental=target.modifierId==='item-rental';
  const loaner=target.modifierId==='loaner-program';
  const tutor=target.modifierId==='move-tutor-day';
  if(tutor&&(Object.keys(target.parameters||{}).some(key=>key!=='opportunities')
    ||target.parameters?.opportunities!==undefined&&target.parameters.opportunities!==1))return null;
  const statusEffect=['lingering-curses','roster-amnesty'].includes(target.modifierId);
  const purge=target.modifierId==='inventory-purge';
  const typeDraft=target.modifierId==='type-draft';
  const saved=['native-season','restricted-list'].includes(target.modifierId)||typeDraft||purge||audit||statusEffect||tutor||rental||loaner||bounty||partyHistory||target.modifierId==='discovery-bonus'?{}:target.parameters||{};
  // A carried Cup retains its one-Gym format; it must not start a new Campaign.
  const cup=target.modifierId==='monotype-cup';
  const fixedTypes=['type-rivalry','type-lock'].includes(target.modifierId);
  if(fixedTypes&&(!Array.isArray(saved.types)||saved.types.length!==(target.modifierId==='type-lock'?9:2)||
    new Set(saved.types).size!==saved.types.length||!saved.types.every(type=>require('./modifier-type-bounty').types.includes(type))))return null;
  const result=selection.assess(definitions.get(target.modifierId),{...inputs,gym,gymKey},providers,fixedTypes?saved:undefined);
  if(result.status==='unsupported')throw Error('Rule Echo target eligibility is unresolved.');
  if(cup){
    if(result.status!=='eligible'||!result.legalParameters.some(row=>row.campaignRequired===false))return null;
    if(Object.keys(saved).some(key=>key!=='campaignRequired')||saved.campaignRequired===true)return null;
  }
  const unorderedKey=target.modifierId==='power-outage'?'closedLocationIds':
    fixedTypes||['type-tax','sponsored-types'].includes(target.modifierId)?'types':null;
  const savedFestival=target.modifierId==='city-festival'&&Object.keys(saved).length===1&&Array.isArray(saved.bonusIds)
    &&saved.bonusIds.length>=1&&saved.bonusIds.length<=2&&new Set(saved.bonusIds).size===saved.bonusIds.length
    &&result.legalParameters?.some(row=>saved.bonusIds.every(id=>row.bonusIds.includes(id)));
  if(result.status!=='eligible'||!cup&&!savedFestival&&!result.legalParameters.some(row=>isDeepStrictEqual(row,saved)||
    unorderedKey&&Array.isArray(saved[unorderedKey])&&Array.isArray(row[unorderedKey])&&
    isDeepStrictEqual({...row,[unorderedKey]:[...row[unorderedKey]].sort()},{...saved,[unorderedKey]:[...saved[unorderedKey]].sort()})))return null;
  const instanceId=target.instanceId+':echo:'+gymKey;
  const instance={...target,id:instanceId,instanceId,source:'rule-echo',carryoverOrigin:target.instanceId,gymKey,series:state.series,gym,
    status:'active',activationOrder:inputs.instances.length+1,expiresAt:{boundary:'gym-end',series:state.series,gym}};
  if(['curse-bounty','curse-insurance'].includes(target.modifierId)){
    instance.awardedPlayerIds=[];
    delete instance.awards;
  }
  if(target.modifierId==='cross-regional-migration')delete instance.routeAdditions;
  if(target.modifierId==='native-season')delete instance.season;
  if(target.modifierId==='double-major')delete instance.doubleMajorSeed;
  if(target.modifierId==='identity-crisis')delete instance.identityCrisisSeed;
  if(target.modifierId==='open-enrollment')instance.choices=[];
  if(typeDraft){
    const original=game?.modifierEffectLedger?.instances.find(row=>row.id===target.instanceId&&row.gymKey===priorKey&&row.modifierId==='type-draft');
    const types=(original?.parameters??target.parameters)?.types;
    if(!Array.isArray(types)||types.length!==5||new Set(types).size!==5||!types.every(type=>require('./modifier-type-bounty').types.includes(type)))
      throw Error('Restore the five saved Type Draft types before opening.');
    instance.parameters={types:[...types],...require('./modifier-type-draft').draftStandings(state),picks:[]};
    delete instance.injectionSeed;
  }
  if(bounty){
    // Weighted setup records its roll in the effect ledger after selection.
    const original=game?.modifierEffectLedger?.instances.find(row=>row.id===target.instanceId&&row.gymKey===priorKey&&row.modifierId==='type-bounty');
    const types=(original?.parameters??target.parameters)?.types;
    if(!Array.isArray(types)||!types.length||!types.every(type=>require('./modifier-type-bounty').types.includes(type)))
      throw Error('Restore the saved Type Bounty types before opening.');
    instance.parameters={types:[...types]};
  }
  if(statusEffect)delete instance.statusPatch;
  if(loaner){
    const original=game?.modifierEffectLedger?.instances.find(row=>row.id===target.instanceId&&row.gymKey===priorKey&&row.modifierId==='loaner-program');
    const pool=(original?.parameters??target.parameters)?.pool;
    if(!Array.isArray(pool)||pool.length!==5||pool.some(row=>!row?.id||!row.name)||new Set(pool.map(row=>row.id)).size!==5||new Set(pool.map(row=>row.name)).size!==5)
      throw Error('Restore the saved Loaner Program offers before opening.');
    const tier=require('./team-form-rules').gymNaturalTier(state);
    const eligible=new Set(require('./modifier-route-acquisition').loanerCandidates(state).map(entry=>entry.displayName));
    if(pool.some(row=>row.tier!==tier||!eligible.has(row.name)))return null;
    instance.parameters={pool:structuredClone(pool)};
  }
  if(target.modifierId==='type-injection')delete instance.injectionReplay;
  if(purge){
    const original=game?.modifierEffectLedger?.instances.find(row=>row.id===target.instanceId&&row.gymKey===priorKey&&row.modifierId==='inventory-purge');
    const marks=(original?.parameters??target.parameters)?.markedTokenIds;
    if(!Array.isArray(marks)||marks.some(id=>typeof id!=='string'||!id)||new Set(marks).size!==marks.length)
      throw Error('Restore the saved Inventory Purge marks before opening.');
    const eligible=new Set(Object.values(inputs.context.openingConsumables).flat());
    const markedTokenIds=marks.filter(id=>eligible.has(id));
    if(!markedTokenIds.length)return null;
    instance.parameters={markedTokenIds};
  }
  if(audit){
    const original=game?.modifierEffectLedger?.instances.find(row=>row.id===target.instanceId&&row.gymKey===priorKey&&row.modifierId==='roster-audit');
    const marks=(original?.parameters??target.parameters)?.markedByPlayerId;
    if(!marks||typeof marks!=='object'||Array.isArray(marks))throw Error('Restore the saved Roster Audit marks before opening.');
    const team=require('./server-team-rules');
    instance.parameters={markedByPlayerId:Object.fromEntries(state.players.map(player=>{
      const selected=marks[player.id]||[];
      if(!Array.isArray(selected)||selected.length>3||new Set(selected).size!==selected.length)throw Error('Restore valid Roster Audit marks before opening.');
      const legal=new Set(team.rosterAuditCandidates(state,player).map(p=>p.id));
      return [player.id,selected.filter(id=>legal.has(id))];
    }))};
    if(!Object.values(instance.parameters.markedByPlayerId).some(ids=>ids.length))return null;
  }
  if(rental){
    const original=game?.modifierEffectLedger?.instances.find(row=>row.id===target.instanceId&&row.gymKey===priorKey&&row.modifierId==='item-rental');
    const pool=(original?.parameters??target.parameters)?.pool;
    if(!Array.isArray(pool)||pool.length!==5||new Set(pool.map(row=>row?.id)).size!==5)
      throw Error('Restore the saved Item Rental pool before opening.');
    const available=new Set(require('./modifier-development-commands').itemPool().map(row=>row.id));
    if(pool.some(row=>!available.has(row?.id)))return null;
    instance.parameters={pool:structuredClone(pool)};
  }
  if(['item-rental','move-tutor-day','battle-ready-week','repel-grant'].includes(target.modifierId)){
    instance.completedPlayerIds=[];
    delete instance.choices;
    delete instance.usedPlayerIds;
    delete instance.routeChoiceReplay;
  }
  if(tutor)instance.parameters={opportunities:1};
  if(partyHistory)instance.parameters=require('./modifier-party-history').previousParty(game);
  if(target.modifierId==='discovery-bonus')instance.parameters={openingOwnership:inputs.context.openingOwnership};
  if(target.modifierId==='sellers-market')delete instance.startingInventory;
  if(target.modifierId==='city-festival')delete instance.festivalInventory;
  if(target.modifierId==='badge-grant')delete instance.grants;
  return instance;
}
function children(instance){
  if(instance?.modifierId!=='city-festival')return [];
  return instance.parameters.bonusIds.map((modifierId,index)=>{
    const id=instance.id+':'+modifierId;
    return {...instance,id,instanceId:id,modifierId,source:'city-festival',parentInstanceId:instance.id,
      activationOrder:instance.activationOrder+index+1,contributesToLoad:false,parameters:{}};
  });
}
module.exports={provider,carry,children};

(function(root,factory){
  const api=factory(() => typeof module==='object' && module.exports ? require('./token-control-effects.js') : root.rivalSagaControlTokenEffects);
  if(typeof module==='object' && module.exports)module.exports=api;
  else root.SagaPerkRuntime=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(effects){
  'use strict';
  const firstPass=Object.freeze(['clearance-hunter','quest-log','house-player']);
  function key(value) {
    const normalized = String(value || '').toLowerCase().replace(/[^a-z0-9]/g,'');
    if (normalized === 'djvu') return 'dejavu';
    if (normalized === 'routepass') return 'grottopass';
    if (normalized === 'routeregular') return 'grottoregular';
    if (normalized === 'frontierpass') return 'dragonpass';
    if (normalized === 'smogstockpile') return 'thegreatreset';
    return normalized;
  }
  const marketId = "a-bigger-blacker-market-unban";
  const mirrorLabel = d => d.id === marketId ? d.id : d.name;
  const matches=(entry,id)=>entry.perkId === marketId ? key(id) === key(marketId) : [entry.perkId,entry.perkName,entry.name].some(value=>value && key(value)===key(id));
  function activeAssignment(state,assignment){
    if(assignment.status!=='active')return false;
    if(!assignment.vendingTemporary)return true;
    const order=state.seriesOrder || [],start=order.indexOf(assignment.series),end=order.indexOf(state.series);
    const elapsed=assignment.series===state.series?Number(state.gym)-Number(assignment.gym)
      :start>=0 && end>start?(end-start)*9+Number(state.gym)-Number(assignment.gym):-1;
    if(assignment.alterEgoOverlay){
      const phase=state.phaseState?.[`${state.series}:G${Number(state.gym)}`] || state.phaseState?.[`${state.series}-G${Number(state.gym)}`];
      return elapsed===0 && phase?.flowState!=='endGym';
    }
    if (assignment.startsNextGym) {
      const phase=state.phaseState?.[`${state.series}:G${Number(state.gym)}`] || state.phaseState?.[`${state.series}-G${Number(state.gym)}`];
      return elapsed>=1 && elapsed<=2 && !(elapsed===2 && phase?.flowState==='endGym');
    }
    return elapsed>=0 && elapsed<2;
  }
  const rerollKey='perk-declaration:reroll';
  function rerollRemaining(state,playerId){
    if(!has(state,playerId,'reroll'))return 0;
    const used=(state.tokenConsumptions||[]).filter(r=>r.isVirtualActivation&&r.fundingPerk==='reroll'&&
      r.playerId===playerId&&r.perkSeries===state.series&&Number(r.perkGym)===Number(state.gym)&&r.status!=='refunded').length;
    return Math.max(0,3-used);
  }
  function rerollSources(state,playerId,inventory){
    if(!playerId||effects().tokenActivationBlocked(state,playerId))return [];
    const uses=rerollRemaining(state,playerId);
    return [...(uses?[{id:rerollKey,label:'Free Reroll · '+uses+' left'}]:[]),
      ...(inventory?.length?[{id:inventory[0].id,label:'Use Reroll Token'}]:[])];
  }
  const goatedId='call-of-the-goated';
  function linkedAssignment(state,pokemonId){
    if(!pokemonId)return;
    return state.perkSystem?.assignments?.find(a=>a.perkId===goatedId&&a.linkedPokemonId===pokemonId&&activeAssignment(state,a));
  }
  function obtainableRows(){
    const server=typeof module==='object'&&module.exports;
    const rows=server?require('./pokemon-balance-tiers').rows:globalThis.RIVAL_SAGA_BALANCE_TIER_ROWS;
    const rules=server?require('./pokemon-acquisition-rules'):globalThis.SagaPokemonAcquisitionRules;
    return rows.filter(p=>!rules.isBattleOnly(p.displayName)).sort((a,b)=>a.displayName.localeCompare(b.displayName));
  }
  function sources(state,playerId,id){
    const assignments=(state.perkSystem?.assignments || []).filter(a=>a.playerId===playerId && matches(a,id));
    const active=assignments.filter(a=>activeAssignment(state,a));
    const legacyOwned=()=> (state.players?.find(p=>p.id===playerId)?.perks || []).some(p=>typeof p==='string'?key(p)===key(id):matches(p,id) && (!p.status || p.status==='active'));
    if(active.length)return [
      ...active.map(a=>({perkId:id,assignmentId:a.id || '',sourceRollId:a.sourceRollId || '',sourceSessionId:a.sourceSessionId || ''})),
      ...(assignments.every(a=>a.vendingTemporary)&&assignments.some(a=>a.legacyPerkPreserved===true)&&legacyOwned()?[{perkId:id,legacy:true}]:[])
    ];
    // A legacy name is often an assignment's display mirror, not a second
    // ownership grant. It must not revive a replaced or expired assignment.
    const preservedLegacy=assignments.length && assignments.every(a=>a.vendingTemporary)
      && assignments.some(a=>a.legacyPerkPreserved ?? a.mirroredPerkAdded===false);
    if(assignments.length && !preservedLegacy)return [];
    const owned=legacyOwned();
    return owned?[{perkId:id,legacy:true}]:[];
  }
  // sources is ownership evidence, also used by acquisition/replacement rules.
  // Suppression affects usability only; never make owned Perks available again.
  const effectiveSources=(state,playerId,id)=>effects()?.playerSystemSuppressed(state,playerId,'perks') ? [] : sources(state,playerId,id);
  const has=(state,playerId,id)=>effectiveSources(state,playerId,id).length>0;

  // Declarations reserve one shared use, even if the encounter is lost. Recovery
  // belongs to the accepted acquisition, so undoing it reinstates the spend.
  function dreamDeclarations(state,playerId){
    const routes=state.v2?.routeEncounterBySeriesId?.[state.series]?.routes||[];
    return routes.flatMap(route=>(route.pendingEncounterOpportunities||[]).flatMap(op=>
      op.playerId===playerId?(op.encounterBalls||[]).filter(d=>d.perkId==='beast-in-a-dream'&&
        d.series===state.series&&Number(d.gym)===Number(state.gym)):[]));
  }
  function beastInADream(state,playerId){
    if(!has(state,playerId,'beast-in-a-dream'))return null;
    const uses=dreamDeclarations(state,playerId);
    if(!uses.length)return {};
    const routes=state.v2.routeEncounterBySeriesId[state.series].routes;
    const refunded=new Set(routes.flatMap(route=>(route.finalizedAcquisitions||[])
      .filter(a=>a.playerId===playerId&&a.recoveredDreamUse).map(a=>a.recoveredDreamUse)));
    if(uses.some(d=>!refunded.has(d.id)))return null;
    const latest=uses.find(d=>!uses.some(next=>next.afterRecovery===d.id));
    return latest?{afterRecovery:latest.id}:null;
  }
  function encounterProAvailable(state,playerId) {
    return has(state,playerId,'encounter-pro') && !(state.v2?.actionPhaseBySeriesId?.[state.series]?.actions || [])
      .some(action=>action.playerId===playerId && Number(action.gym)===Number(state.gym) && action.encounterProUsed &&
        !action.undone && !action.cancelled && !['undone','cancelled'].includes(action.status));
  }
  function backupSaveAvailable(state,playerId) {
    return has(state,playerId,'backup-save') && !(state.effectOperations||[]).some(op=>
      op.operationType==='backupSave' && op.targetPlayerId===playerId &&
      op.series===state.series && Number(op.gym)===Number(state.gym));
  }
  function effectiveBadgePoints(state,player) {
    return Math.max(0,Number(player?.badgePoints || 0)) + (player && has(state,player.id,"secret-badge") ? 1 : 0);
  }
  const reserveSwapLimit = (state,playerId) => has(state,playerId,"reserve-captain") ? 2 : 1;
  function graveyardRiteTerms(state,playerId,license=false) {
    return {
      threshold:has(state,playerId,'undertaker') ? 5000 : 6000,
      offerCount:license || has(state,playerId,'grave-picker') ? 4 : 3
    };
  }
  function ownedForOffer(state, definition) {
    const identities = [definition.id, mirrorLabel(definition), ...(definition.absorbedPerkIds || [])];
    return state.players.some(player => identities.some(id => sources(state, player.id, id).length));
  }
  function visitPasses(state, playerId, ids) {
    if (effects()?.playerSystemSuppressed(state,playerId,'perks')) return [];
    return (state.perkSystem?.assignments || []).filter(a => a.playerId === playerId && a.id
      && activeAssignment(state,a) && ids.some(id => matches(a,id))
      && Number.isInteger(a.usesRemaining) && a.usesRemaining > 0);
  }
  const frontierPasses = (state,playerId) => [
    ...recoverConsumables(state,playerId,'dragon-pass','Frontier Pass'),
    ...recoverConsumables(state,playerId,'breeder-pass','Breeder Pass'),
    ...recoverConsumables(state,playerId,'r-d-trial','R&D Trial')
  ];
  function facilityPasses(state,playerId,location) {
    if(location==='ranger-base')return recoverConsumables(state,playerId,'ranger-pass','Ranger Pass');
    if(location==='pokemon-center')return recoverConsumables(state,playerId,'team-medic','Team Medic',3);
    if(location==='graveyard')return recoverConsumables(state,playerId,'graveyard-pass','Graveyard Pass');
    return [];
  }
  function selectFacilityPass(state,playerId,location,id,actionCost){
    const pass=facilityPasses(state,playerId,location).find(a=>a.id===id);
    if(!actionCost || !pass || (state.perkSystem?.assignments||[]).filter(a=>a.id===id).length>1)throw Error('Choose an available pass for a paid visit.');
    return pass;
  }
  const routePasses = (state,playerId) => recoverConsumables(state,playerId,'grotto-pass','Route Pass');
  const sellMechanicUses = (state,playerId) => recoverConsumables(state,playerId,'the-sell-mechanic','The Sell Mechanic',1);
  function moveFormatUses(state,playerId,id){
    if(id==='stabmons')return recoverConsumables(state,playerId,id,'STABMons',1,'C');
    if(id==='bluntmons')return recoverConsumables(state,playerId,id,'Bluntmons',1,'B');
    return [];
  }
  const smogStockpiles = (state,playerId) => recoverConsumables(state,playerId,'the-great-reset','Smog Stockpile',3,'B');
  function recoverConsumables(state,playerId,id,perkName,initialUses=2,tier='C') {
    const passes = visitPasses(state,playerId,[id]);
    const ownership = effectiveSources(state,playerId,id);
    const migrationId = 'legacy-perk:' + playerId + ':' + id;
    const imported = (state.perkSystem?.assignments || []).find(a => a.id === migrationId);
    if (imported && !(ownership.some(s => s.assignmentId === migrationId)
        && imported.source === 'legacy' && imported.usesRemaining === undefined)) return passes;
    if (!imported && !ownership.some(s => s.legacy)) return passes;
    const mirror = state.players.find(p => p.id === playerId)?.perks?.find(p => p && typeof p === 'object'
      && matches(p,id) && (!p.status || p.status === 'active') && p.usesRemaining !== undefined);
    const remaining = mirror ? mirror.usesRemaining : initialUses;
    if (!Number.isInteger(remaining) || remaining <= 0) return passes;
    return [...passes,{id:migrationId,playerId,perkId:id,perkName,tier,status:'active',
      source:'legacy',...imported,usesRemaining:remaining}];
  }
  function selectRoutePass(state,playerId,passId) {
    const candidate=routePasses(state,playerId).find(a=>a.id===passId);
    if (!candidate || (state.perkSystem?.assignments || []).filter(a=>a.id===passId).length>1)
      throw Error('Choose an available Route Pass for a paid Route visit.');
    return candidate;
  }
  function spendConsumable(state,player,candidate) {
    state.perkSystem ||= {};
    const assignments=state.perkSystem.assignments ||= [];
    let pass=assignments.find(a=>a.id===candidate.id);
    if (!pass) {
      pass=candidate;
      assignments.push(pass);
    }
    pass.usesRemaining=candidate.usesRemaining;
    const undo={before:structuredClone(pass),beforeNames:structuredClone(player.perks||[])};
    if (--pass.usesRemaining===0) {
      pass.status='consumed';
      const identity=candidate.perkId || candidate.perkName || candidate.name;
      if (!assignments.some(a=>a.playerId===player.id && activeAssignment(state,a) && matches(a,identity)))
        player.perks=(player.perks||[]).filter(p=>typeof p==='string'?key(p)!==key(identity):!matches(p,identity));
    }
    return {...undo,after:structuredClone(pass),afterNames:structuredClone(player.perks||[])};
  }
  const gymStartPerks = Object.freeze({
    'mr-beast': {catalogId:'beast-ball-token', legacyNames:['Beast Ball']},
    dreamer: {catalogId:'dream-ball-token', legacyNames:['Dream Ball']},
    blockade: {catalogId:'embargo', legacyNames:['Embargo Token']},
    foresight: {catalogId:'foresight-curse', legacyNames:['Foresight','Foresight Token']},
    'arena-trap': {catalogId:'arena-trap', legacyNames:['Arena Trap Token']},
    'invisibility-cloak': {catalogId:'smokescreen', legacyNames:['Smokescreen Token']},
    'family-business': {catalogId:'legacy-ticket', cap:2}
  });
  function gymStartInventoryGrants(state, catalog, contract) {
    const grants=[];
    for (const player of state.players || []) {
      for (const [perkId,{catalogId,legacyNames,cap=3}] of Object.entries(gymStartPerks)) {
        if (!has(state,player.id,perkId)) continue;
        const inventory=player.inventory || [];
        const ticket=catalogId==='legacy-ticket';
        const count=inventory.filter(item=>{
          if (ticket) return (typeof module==='object' && module.exports ? require('./legacy-ticket') : globalThis.SagaLegacyTicket).isTicket(item);
          const definition=contract.inventoryDefinitionFor(item);
          return definition ? definition.id===catalogId : item?.catalogId===catalogId || legacyNames.some(name=>key(item?.name)===key(name));
        }).length;
        if (count>=cap) continue;
        const id=JSON.stringify(['perk-gym-start',state.series,state.gym,player.id,perkId]);
        if (inventory.some(item=>item.id===id)) continue;
        const products=ticket ? (typeof module==='object' && module.exports ? require('./shop-data').legacyTicketUtilityData : legacyTicketUtilityData) : catalog;
        const product=products.find(item=>item.id===catalogId);
        grants.push({playerId:player.id,item:{...product,id,catalogId,...(ticket ? {} : {tokenDefinitionId:catalogId,type:'TOKEN'}),sourceType:'perk',sourceId:perkId}});
      }
    }
    return grants;
  }
  function billTransferAvailable(state,playerId) {
    return has(state,playerId,'bill') && !(state.actionServiceSessions || []).some(v=>
      v.locationId==='legacy-access' && v.series===state.series && Number(v.gym)===Number(state.gym)
      && v.playerId===playerId && v.selection?.perkId==='bill' && v.selection.resolved);
  }
  const legacyOfferLimit=(state,playerId)=>has(state,playerId,'old-friends') ? 5 : 3;
  const baseRivalWinCash=1250;
  function eliteSponsorPayments(state,timestamp) {
    const rows=[];
    for(const player of state.players || []){
      if(!has(state,player.id,'elite-sponsor'))continue;
      const id=JSON.stringify(['elite-sponsor',state.series,Number(state.gym),player.id]);
      if(state.moneyLedger?.some(row=>row.id===id))continue;
      const cash=typeof module==='object' && module.exports ? require('./cash-income') : globalThis.SagaCashIncome;
      const income=cash.quote(state,player.id,baseRivalWinCash);
      const balanceBefore=Number(player.balance ?? 0),balanceAfter=balanceBefore+income.amount;
      if(!Number.isSafeInteger(balanceBefore)||!Number.isSafeInteger(balanceAfter))throw Error('Invalid Elite Sponsor balance.');
      rows.push({id,playerId:player.id,...income,balanceBefore,balanceAfter,sourceType:'elite-sponsor',sourceLabel:'Elite Sponsor',
        direction:'gain',series:state.series,gym:Number(state.gym),phase:'start',timestamp});
    }
    return rows;
  }
  function applyEliteSponsorPayments(state,rows) {
    if(!rows.length)return;
    state.players=state.players.map(player=>{
      const row=rows.find(entry=>entry.playerId===player.id);
      return row ? {...player,balance:row.balanceAfter} : player;
    });
    state.moneyLedger=[...rows,...(state.moneyLedger || [])];
  }
  function lockedBattleSpecies(slot) {
    return slot.selectedBattleSpecies || slot.committedSpeciesAtLock || slot.pokemonName || '';
  }
  function partyCompositionAwards(state,playerId,battles,lookups) {
    const awards=[];
    const types=has(state,playerId,'type-sponsor'),items=has(state,playerId,'matching-outfits'),budget=has(state,playerId,'budget-build');
    if(!types && !items && !budget)return {awards};
    const team=state.battleTeams?.[state.series+':G'+Number(state.gym)]?.[playerId];
    const slots=(team?.lockedSlots || []).filter(slot=>slot?.pokemonRecordId);
    if(!team?.locked || !slots.length || new Set(slots.map(slot=>slot.pokemonRecordId)).size!==slots.length)return {awards,pending:true};
    const species=slots.map(lockedBattleSpecies);
    let pending=false;
    function sharedByThree(groups){
      const counts=new Map();
      for(const group of groups)for(const value of new Set(group)){
        if(!value)continue;
        const count=(counts.get(value)||0)+1;
        if(count===3)return true;
        counts.set(value,count);
      }
      return false;
    }
    if(types && slots.length>=3){
      const groups=species.map(name=>lookups.types(name));
      if(sharedByThree(groups))awards.push({perkId:'type-sponsor',name:'Type Sponsor',amount:2000});
      else if(groups.some(group=>!group.length))pending=true;
    }
    if(items && slots.length>=3){
      const rules=typeof module==='object'&&module.exports?require('./team-loadouts'):globalThis.SagaTeamLoadouts;
      const loadouts=slots.some(slot=>slot.adaptiveLoadout || slot.equipmentManager)
        ? battles.map(b=>rules.resultChoice(state,playerId,b.scheduledBattleId||b.id)) : [null];
      let missing=false,matched=false;
      for(const choice of loadouts){
        const groups=slots.map(slot=>{
          const set=rules.selectedSet(slot,choice);
          if(!set)missing=true;
          const item=String(set?.item || '').trim().toLowerCase();
          return item && !['none','no item'].includes(item) ? [item] : [];
        });
        if(sharedByThree(groups)){matched=true;break;}
      }
      if(matched)awards.push({perkId:'matching-outfits',name:'Matching Outfits',amount:2000});
      else if(missing)pending=true;
    }
    if(budget){
      const forms=typeof module==='object' && module.exports ? require('./team-form-rules') : globalThis.SagaTeamFormRules;
      const cap=forms.tierIndex(forms.personalNaturalTier(state,playerId));
      const tiers=species.map(name=>forms.tierIndex(lookups.tier(name)));
      if(tiers.every(t=>t>=0 && t<=cap))awards.push({perkId:'budget-build',name:'Budget Build',amount:3000});
      else if(!tiers.some(t=>t>cap) && tiers.includes(-1))pending=true;
    }
    return {awards,...(pending?{pending:true}:{})};
  }
  function teamBuildingTotals(state) {
    const regions=['Kanto','Johto','Hoenn','Sinnoh','Unova','Kalos','Alola','Galar','Paldea'];
    const points=state.players.map(p=>{
      const series=p.seriesPerformance?.find(row=>row?.label===state.series) || p.seriesPerformance?.[regions.indexOf(state.series)];
      return Number(series?.sagaPoints || 0);
    });
    return Object.fromEntries(state.players.map((p,i)=>[p.id,{
      badges:effectiveBadgePoints(state,p),rank:1+points.filter(value=>value>points[i]).length
    }]));
  }
  function beatdownMatchStarted(state,playerId,targetId){
    const key=state.series+':G'+state.gym;
    const pair=b=>(b.player1Id===playerId && b.player2Id===targetId) || (b.player2Id===playerId && b.player1Id===targetId);
    return (state.battleRecords||[]).some(b=>!b.undone && b.series===state.series && Number(b.gym)===Number(state.gym) && pair(b))
      || (state.battleSchedules?.[key]?.generatedBattles||[]).some(b=>pair(b) && (b.battleRecordId || ['Completed','In Progress'].includes(b.status)));
  }
  function beatdownTargets(state,playerId){
    const key=state.series+':G'+state.gym,phase=state.phaseState?.[key],totals=phase?.teamBuildingTotals;
    if(phase?.currentPhase!=='battle' || !totals?.[playerId] || state.beatdownChoices?.[key]?.[playerId] || !has(state,playerId,'beatdown'))return [];
    return state.players.filter(p=>p.id!==playerId && totals[p.id]?.badges<totals[playerId].badges && !beatdownMatchStarted(state,playerId,p.id));
  }
  function rivalUpsetAwards(state,playerId,battles) {
    const punch=has(state,playerId,'punching-up'),underdog=has(state,playerId,'underdog-story');
    const awards=[];
    const target=state.beatdownChoices?.[state.series+':G'+state.gym]?.[playerId]?.targetPlayerId;
    if(target && has(state,playerId,'beatdown') && battles.some(b=>!b.undone && b.series===state.series && Number(b.gym)===Number(state.gym)
        && b.winnerId===playerId && [b.player1Id,b.player2Id].includes(target) && [b.player1Id,b.player2Id].includes(playerId)))
      awards.push({perkId:'beatdown',name:'Beatdown',badges:1,amount:0});
    if(!punch && !underdog)return {awards};
    const wins=battles.filter(b=>!b.undone && b.series===state.series && Number(b.gym)===Number(state.gym) && b.winnerId===playerId);
    if(!wins.length)return {awards};
    const totals=state.phaseState?.[state.series+':G'+state.gym]?.teamBuildingTotals;
    const own=totals?.[playerId],opponent=b=>totals?.[b.player1Id===playerId ? b.player2Id : b.player1Id];
    if(!own || wins.some(b=>!opponent(b)))return {awards,pending:true};
    if(punch && wins.some(b=>opponent(b).badges>own.badges))
      awards.push({perkId:'punching-up',name:'Punching Up',badges:1,amount:0});
    if(underdog){
      // Battle reporting prepends records and keeps createdAt on correction.
      const first=wins.slice().reverse().sort((a,b)=>String(a.createdAt||'').localeCompare(String(b.createdAt||''))).find(b=>opponent(b).rank<own.rank);
      if(first)awards.push({perkId:'underdog-story',name:'Underdog Story',amount:Math.min(3000,1000+500*(own.rank-opponent(first).rank-1))});
    }
    return {awards};
  }
  function gymBadgeAwards(state,row,standings) {
    const awards=[];
    if(has(state,row.playerId,'badge-master')){
      const seriesWins=standings.find(s=>s.playerId===row.playerId).wins;
      const badges=Math.floor(seriesWins/3)-Math.floor((seriesWins-row.wins)/3);
      if(badges>0)awards.push({perkId:'badge-master',name:'Badge Master',amount:0,badges});
    }
    if(row.losses>=3 && has(state,row.playerId,'comeback-kid'))
      awards.push({perkId:'comeback-kid',name:'Comeback Kid',amount:0,badges:1,momentum:1});
    return awards;
  }
  function gymMomentumAwards(state,playerId,battles,standings) {
    const awards=[];
    if(has(state,playerId,'close-game') && battles.some(b=>!b.undone && b.series===state.series && Number(b.gym)===Number(state.gym)
        && b.winnerId!==playerId && ((b.player1Id===playerId && b.player1Differential===-1)
          || (b.player2Id===playerId && b.player2Differential===-1))))
      awards.push({perkId:'close-game',name:'Close Game',amount:1000,momentum:1});
    if(has(state,playerId,'last-place-luck')){
      const own=standings.find(row=>row.playerId===playerId);
      const rank=own && 1+standings.filter(row=>row.points>own.points).length;
      if(rank===4 || rank===5)awards.push({perkId:'last-place-luck',name:'Last Place Luck',amount:0,momentum:1});
    }
    return awards;
  }

  function marketWatcherUsed(state,playerId) {
    return (state.moneyLedger||[]).some(row=>row.playerId===playerId && row.sourceType==='shop-purchase' &&
      !row.undone && row.series===state.series && Number(row.gym)===Number(state.gym) && (row.breakdown?.marketWatcherCopy||row.breakdown?.marketWatcher));
  }

  function marketWatcherOffers(state,playerId) {
    const phase=state.phaseState?.[state.series+':G'+state.gym]||state.phaseState?.[state.series+'-G'+state.gym];
    if(phase?.marketWatcherPasses?.[playerId]||!has(state,playerId,'market-watcher') || marketWatcherUsed(state,playerId))return [];
    return (state.moneyLedger||[]).filter(row=>row.playerId!==playerId && row.sourceType==='shop-purchase' &&
      !row.undone && row.series===state.series && Number(row.gym)===Number(state.gym) && row.phase==='shop' &&
      !row.breakdown?.marketWatcherCopy && !row.breakdown?.marketWatcher && row.breakdown?.marketWatcherOffer?.products?.length);
  }

  function tradeSchoolOffers(state,trade,received) {
    for(const playerId of [trade.fromPlayerId,trade.toPlayerId]){
      const pokemon=received.filter(p=>p.trainerId===playerId);
      if(!pokemon.length||!has(state,playerId,'trade-school'))continue;
      const used=(state.transactions||[]).find(t=>t.id!==trade.id&&t.status==='completed'&&t.series===state.series&&Number(t.gym)===Number(state.gym)&&t.tradeSchool?.[playerId]?.recipientId);
      if(used){
        (trade.tradeSchoolPriorUses||=[]).push(used.id);
        continue;
      }
      (trade.tradeSchool||={})[playerId]={pokemonIds:pokemon.map(p=>p.id),passed:[]};
    }
  }
  function tradeSchoolPending(trade,playerId){
    const offer=trade?.tradeSchool?.[playerId];
    return offer&&!offer.recipientId?offer.pokemonIds.filter(id=>!offer.passed.includes(id)):[];
  }
  function chooseTradeSchool(state,trade,playerId,pokemonId,grant,now){
    if(trade?.status!=='completed'||trade.series!==state.series||Number(trade.gym)!==Number(state.gym)||!tradeSchoolPending(trade,playerId).includes(pokemonId))
      throw Error('This Trade School opportunity has closed.');
    const offer=trade.tradeSchool[playerId];
    if(!grant){offer.passed.push(pokemonId);return;}
    if((state.transactions||[]).some(t=>t.id!==trade.id&&t.status==='completed'&&t.series===state.series&&Number(t.gym)===Number(state.gym)&&t.tradeSchool?.[playerId]?.recipientId))
      throw Error('Trade School has already granted Levels this Gym.');
    const target=state.pokemonRecords.find(p=>p.id===pokemonId);
    if(!has(state,playerId,'trade-school')||target?.trainerId!==playerId||target.lastTransferTransactionId!==trade.id||
      ['Removed','Released'].includes(target.status))throw Error('This Pokémon is unavailable for Trade School.');
    offer.recipientId=target.id;
    (target.effectBuffs||=[]).push({id:JSON.stringify(['trade-school',trade.id,target.id]),type:'levelBonus',amount:2,
      sourceName:'Trade School',sourceType:'trade-school',sourceEffectId:trade.id,sourcePlayerId:playerId,
      label:'Trade School +2 Levels',duration:'permanent',status:'active',clearable:true,series:state.series,gym:state.gym,createdAt:now});
  }
  function tradeSchoolEvent(state,trade,now){
    if(!trade.tradeSchool)return;
    const events=state.interactionEvents||=[],id='trade-school:'+trade.id;
    let event=events.find(e=>e.id===id);
    if(!event){
      event={id,title:'Trade School',sourceType:'trade-school',series:trade.series,gym:trade.gym,createdAt:now,
        responses:[],transactions:[],promptPriority:{},promptResolutions:{},
        payload:{serverRefereeOwned:true,responsesAllowed:false,transactionsAllowed:false,tradeId:trade.id}};
      events.unshift(event);
    }
    const owner=Object.keys(trade.tradeSchool).find(p=>tradeSchoolPending(trade,p).length);
    event.actorPlayerId=owner||'';event.status=owner?'open':'resolved';event.updatedAt=now;
    if(!owner)event.resolvedAt=now;
    const lifecycle=typeof module==='object'&&module.exports?require('./interaction-situation-lifecycle'):globalThis.rivalSagaInteractionSituationLifecycle;
    lifecycle.syncActivity(event,{status:owner?'awaitingChoice':'resolved',actingPlayerId:owner||'',requiredAction:owner?'Choose +2 Levels or pass.':''},{now});
    return event;
  }

  function middlemanAwards(state,trade,now,quote) {
    const rows=[];
    for(const player of state.players||[]){
      if(player.id===trade.fromPlayerId||player.id===trade.toPlayerId||!has(state,player.id,'middleman'))continue;
      const prior=(state.moneyLedger||[]).find(row=>row.sourceType==='perk-middleman' && row.playerId===player.id
        && row.series===state.series && Number(row.gym)===Number(state.gym) && !row.undone);
      if(prior){
        if(prior.transactionId!==trade.id)(trade.middlemanPriorAwardIds||=[]).push(prior.id);
        continue;
      }
      const income=quote(state,player.id,1000),before=Number(player.balance||0);
      const row={...income,id:'middleman:'+trade.id+':'+player.id,playerId:player.id,direction:'gain',sourceType:'perk-middleman',
        sourceLabel:'Middleman',transactionId:trade.id,series:state.series,gym:state.gym,phase:trade.phase,timestamp:now,
        balanceBefore:before,balanceAfter:before+income.amount};
      player.balance=row.balanceAfter;
      (state.moneyLedger||=[]).unshift(row);rows.push(row);
    }
    return rows;
  }
  // Apply Chapter 15.3 to the resolver's selected operation and original recipients.
  function directsNegativeEffect(state,tokenId,actorId,draft) {
    const rivals=new Set((state.players||[]).map(p=>p.id).filter(id=>id!==actorId));
    const pokemon=state.pokemonRecords||[];
    const multiple=['surging-strikes','revenge','haze','haze-curse'].includes(tokenId)||draft.choiceKind==='spider-web';
    const selected=multiple ? draft.targetPokemonIds||draft.selectedRosterInstanceIds||[]
      : [draft.targetPokemonId||draft.selectedRosterInstanceId||draft.targetPokemonIds?.[0]];
    const targetsRival=rivals.has(draft.targetPlayerId)||
      (draft.dirtyTricks===true && ['cold-wave','embargo'].includes(tokenId) && draft.targetPlayerIds?.some(id=>rivals.has(id))===true);
    const owners=selected.map(id=>pokemon.find(p=>p.id===id)?.trainerId).filter(Boolean);
    const targetsRivalPokemon=owners.length ? owners.some(id=>rivals.has(id)) : targetsRival;
    switch(tokenId){
      case 'incinerate': return (draft.resourceSelections||[]).some(row=>rivals.has(row.playerId));
      case 'purge': case 'purge-curse': return rivals.size>0;
      case 'infestation':
      case 'rebrand': case 'cold-wave': case 'embargo': case 'taunt': return targetsRival;
      case 'arena-trap':
      case 'steal-token': case 'revenge': case 'surging-strikes': case 'wicked-blow':
      case 'clear-smog': case 'common-candy': case 'knock-off-curse': case 'knock-off':
      case 'imprison-curse': case 'imprison': case 'silencing-curse': case 'silencing':
      case 'haze-curse': case 'haze': case 'toxic-curse': case 'toxic-orb':
      case 'iron-ball-curse': case 'iron-ball': case 'flame-curse': case 'flame-orb':
      case 'devolve-token': case 'inverse-candy': return targetsRivalPokemon;
      default: return false;
    }
  }
  function fairPlayBroken(state,playerId) {
    const current=row=>row.series===state.series && Number(row.gym)===Number(state.gym);
    if((state.log||[]).some(row=>current(row)&&row.playerId===playerId&&!row.undone
      &&row.type==='encounter-token'&&(row.encounterTokenCommand==='quick-ball'||row.item?.startsWith('Quick Ball: released '))))return true;
    const events=state.interactionEvents||[];
    // Independent immediate uses have no root prompt. Linked activations reflect resolution,
    // so their potentially redirected targets must never override the confirmed declaration.
    const linked=new Set(events.flatMap(e=>[e.id,e.payload?.appliedTokenEffectId].filter(Boolean)));
    if((state.tokenActivations||[]).some(a=>current(a)&&a.actorPlayerId===playerId && a.tokenId
      && !a.undone && !a.refunded && !a.eventId && !linked.has(a.id) && !linked.has(a.sourceEffectId)
      && directsNegativeEffect(state,a.tokenDefinitionId,playerId,a)))return true;
    return events.some(event=>{
      const p=event.payload||{};
      if(!current(event)||event.undone||['undone','withdrawn','cancelled-by-undo'].includes(event.status)||event.resolution==='canceledRefunded'||p.resolutionResult==='canceledRefunded')return false;
      if((event.responses||[]).some(r=>r.playerId===playerId && r.source==='token' && r.directedNegativeEffect && !r.undone && r.status!=='canceled'))return true;
      if(event.actorPlayerId!==playerId||event.sourceType!=='token-use'||p.teleportReturn
        ||(p.declarationStage && p.declarationStage!=='confirmed')||!(p.confirmedAt||p.consumptionRecordId))return false;
      if(typeof p.directedNegativeEffect==='boolean')return p.directedNegativeEffect;
      const roster=p.tokenDeclarationUndo?.previousPokemonRecords;
      const original=p.draftSelections||p;
      return directsNegativeEffect({players:state.players,pokemonRecords:roster||state.pokemonRecords},
        p.tokenId||event.sourceId,playerId,{...original,targetPlayerId:original.targetPlayerId||p.targetPlayerId||event.targetPlayerId});
    });
  }
  function registeredPartyIds(state, series, gym, playerId, archivedParty) {
    const team = state.battleTeams?.[series + ':G' + gym]?.[playerId];
    const locked = team?.locked && team.lockedSlots?.map(slot => slot.pokemonRecordId).filter(Boolean);
    const ids = locked?.length ? locked : archivedParty?.(series, gym, playerId);
    return ids?.length && ids.every(Boolean) && new Set(ids).size === ids.length ? ids : null;
  }
  function recordedKoCount(value) {
    if (typeof value === 'string' && /^\d+$/.test(value)) value = Number(value);
    return Number.isSafeInteger(value) && value >= 0;
  }
  function grudgeResult(s,id,battles=s.battleRecords||[]){
    const choice=s.battlePerkChoices?.[JSON.stringify([s.series+':G'+s.gym,id,'grudge-match'])];
    if(!choice)return null;
    const target=choice.targetPlayerId;
    const results=battles.filter(b=>!b.undone&&b.series===s.series&&Number(b.gym)===Number(s.gym)&&
      [b.player1Id,b.player2Id].includes(id)&&[b.player1Id,b.player2Id].includes(target));
    if(results.length!==1||![id,target].includes(results[0].winnerId))return null;
    return {target,won:results[0].winnerId===id};
  }
  function cursedBlessing(state,playerId,battles,archive){
    const wins=battles.filter(b=>b.winnerId===playerId).map(b=>Date.parse(b.createdAt)).filter(Number.isFinite);
    if(!wins.length)return false;
    const party=registeredPartyIds(state,state.series,state.gym,playerId,archive);
    // A successful Knock Off destroys a resource without leaving a Curse status.
    if(state.interactionEvents?.some(e=>e.payload?.tokenId==='knock-off-curse'&&e.resolution==='resolved'&&
      !e.undone&&e.series===state.series&&Number(e.gym)===Number(state.gym)&&e.actorPlayerId!==playerId&&
      state.players.some(p=>p.id===e.actorPlayerId)&&party?.includes(e.payload.targetPokemonId)&&
      (e.payload.targetPlayerId||state.pokemonRecords.find(p=>p.id===e.payload.targetPokemonId)?.trainerId)===playerId&&
      wins.some(time=>time>Date.parse(e.resolvedAt))))return true;
    return (state.lingeringStatuses||[]).some(s=>{
      if(!s.isCurse||s.undone||['canceled','refunded','negated','prevented','undone'].includes(s.status)||s.series!==state.series||
        Number(s.gym)!==Number(state.gym)||s.actorPlayerId===playerId||!state.players.some(p=>p.id===s.actorPlayerId)||
        !wins.some(time=>time>Date.parse(s.createdAt)))return false;
      const ids=s.affectedRosterInstanceIds?.length?s.affectedRosterInstanceIds:[s.targetPokemonId];
      const recipients=s.appliedRoster||ids.map(id=>({id,playerId:s.targetPokemonId===id?s.targetPlayerId:
        state.pokemonRecords?.find(p=>p.id===id)?.trainerId}));
      return recipients.some(r=>r.playerId===playerId&&party?.includes(r.id)&&!s.excludedRosterInstanceIds?.includes(r.id));
    });
  }
  function gymResultPerks(state,playerId,battles,archivedParty,lookups) {
    const awards=[];
    const ownBattles=battles.filter(b=>!b.undone && b.series===state.series && Number(b.gym)===Number(state.gym)
      && (b.player1Id===playerId || b.player2Id===playerId));
    const battleChoices=typeof module==='object' && module.exports ? require('./perk-battle-choices') : globalThis.SagaBattlePerkChoices;
    if(grudgeResult(state,playerId,ownBattles)?.won===false)
      awards.push({perkId:'grudge-match',name:'Grudge Match',amount:1000});
    if(has(state,playerId,'cursed-blessing')&&cursedBlessing(state,playerId,ownBattles,archivedParty))
      awards.push({perkId:'cursed-blessing',name:'Cursed Blessing',amount:2000});
    const sponsor=battleChoices.choice(state,playerId,'small-sponsor');
    let sponsorPending=false;
    if(sponsor){
      const battle=ownBattles.find(b=>[b.player1Id,b.player2Id].includes(sponsor.targetPlayerId));
      if(battle){
        const side=battle.player1Id===playerId?battle.player1Pokemon:battle.player2Pokemon;
        if(!Array.isArray(side) || !side.length || side.some(row=>!row?.pokemonId) || new Set(side.map(row=>row.pokemonId)).size!==side.length)sponsorPending=true;
        else {
          const member=side.find(row=>row.pokemonId===sponsor.pokemonIds[0]);
          if(member && !recordedKoCount(member.kos))sponsorPending=true;
          else if(member && Number(member.kos)>0)awards.push({perkId:'small-sponsor',name:'Small Sponsor',amount:500*Math.min(5,Number(member.kos))});
        }
      }
    }
    if(has(state,playerId,'fair-play-bonus') && !fairPlayBroken(state,playerId))
      awards.push({perkId:'fair-play-bonus',name:'Fair Play Bonus',amount:2000});
    if(has(state,playerId,'interest')) {
      const spent=(state.moneyLedger || []).some(row=>row.playerId===playerId && !row.undone
        && row.series===state.series && Number(row.gym)===Number(state.gym)
        && row.direction==='spend' && Math.abs(Number(row.amount))>0
        && !['host-correction','infestation'].includes(row.sourceType)
        && !['New World Order','Trade Deadline'].includes(row.sourceLabel));
      if(!spent)awards.push({perkId:'interest',name:'Interest',amount:2000});
    }
    if(has(state,playerId,'fan-favorite') && lookups.ownsKoLeader(playerId))
      awards.push({perkId:'fan-favorite',name:'Fan Favorite',amount:1500});
    if(has(state,playerId,'battle-pass') && ownBattles.length){
      const wins=ownBattles.filter(b=>b.winnerId===playerId).length;
      awards.push({perkId:'battle-pass',name:'Battle Pass',amount:650*wins+350*(ownBattles.length-wins)});
    }
    if(has(state,playerId,'hype-sponsor') && ownBattles.some(b=>b.winnerId===playerId &&
        Number(b.player1Id===playerId ? b.player1Differential : b.player2Differential)===6))
      awards.push({perkId:'hype-sponsor',name:'Hype Sponsor',amount:2000});
    const composition=partyCompositionAwards(state,playerId,ownBattles,lookups);
    awards.push(...composition.awards);
    const result=composition.pending || sponsorPending ? {awards,pending:true} : {awards};
    const fresh=has(state,playerId,'fresh-rotation'),stubborn=has(state,playerId,'stubborn');
    if(!fresh && !stubborn)return result;
    const gym=Number(state.gym),order=state.seriesOrder || [];
    const priorSeries=gym>1 ? state.series : order[order.indexOf(state.series)-1];
    if(!priorSeries)return result;
    const current=registeredPartyIds(state,state.series,gym,playerId,archivedParty);
    const previous=registeredPartyIds(state,priorSeries,gym>1?gym-1:9,playerId,archivedParty);
    if(!current || !previous)return {awards,pending:true};
    const newcomers=current.filter(id=>!previous.includes(id)).length;
    if(fresh && newcomers>=3)awards.push({perkId:'fresh-rotation',name:'Fresh Rotation',amount:2000});
    if(stubborn && current.length===6 && previous.length===6 && newcomers===0)
      awards.push({perkId:'stubborn',name:'Stubborn',amount:2500});
    return result;
  }
  function rivalBattleCash(state,playerId,base) {
    const incomePerkBonus=has(state,playerId,'income-perk') ? base : 0;
    const normalCash=base+incomePerkBonus;
    const modifier=(state.modifierInstances || []).find(row=>row.modifierId==='high-stakes'
      && row.gymKey===state.series+':G'+state.gym && row.status==='active');
    return {winBonus:modifier ? normalCash*1.5 : normalCash,
      ...(incomePerkBonus ? {incomePerkBonus} : {}),
      ...(modifier ? {highStakes:{modifierId:modifier.id,base:normalCash,bonus:normalCash/2}} : {})};
  }
  function recordCrystalAppearance(state, roll) {
    const system = state.perkSystem;
    if (system.aTierSafetyTriggered || roll.forcedTier || !roll.choices.some(c => c.tier === 'A')) return;
    system.aTierSafetyTriggered = true;
    system.aTierSafetyTriggeringPlayerId = roll.playerId;
    system.aTierSafetyEligiblePlayerIds = state.players.filter(p => p.id !== roll.playerId).map(p => p.id);
    system.aTierSafetyCompletedPlayerIds = [];
  }
  function offerTier(sample) {
    return sample < .67 ? 'C' : sample < .95 ? 'B' : 'A';
  }
  function requiredOfferTier(roll, index) {
    return roll.forcedTier || (roll.safetyGuaranteed && index === 0 ? 'A' : null);
  }
  function slotAssignments(state, playerId, tier, definitions, normalizeTier) {
    return (state.perkSystem?.assignments || []).filter(a => {
      if (a.playerId !== playerId || a.beyondSlots || !activeAssignment(state, a)) return false;
      const definition = definitions.find(d => d.id === a.perkId)
        || definitions.find(d => matches(a, mirrorLabel(d)));
      return normalizeTier(definition?.tier || a.tier) === tier;
    });
  }
  function completeOfferRefresh(roll, retained, draw) {
    const choices = retained.slice();
    for (let index = 0; index < 3; index++) {
      if (choices[index]) continue;
      let replacement = draw(index);
      if (!replacement && index === 0 && roll.safetyGuaranteed && !roll.forcedTier) {
        const donor = choices.findIndex(c => c?.tier === 'A');
        if (donor >= 0) {
          replacement = choices[donor];
          choices[donor] = null;
        }
      }
      if (!replacement) return false;
      choices[index] = replacement;
    }
    roll.choices = choices;
    return true;
  }
  function overextensionProgress(state,playerId){
    const declarations=new Set();
    let awarded=false;
    for(const e of state.interactionEvents||[]){
      if(e.series!==state.series||Number(e.gym)!==Number(state.gym)||e.status==='canceled'||e.payload?.teleportReturn)continue;
      const record=e.payload?.overextension?.find(row=>row.playerId===playerId);
      if(!record)continue;
      declarations.add(e.id);
      if(record.tokenId)awarded=true;
    }
    return {count:Math.min(3,declarations.size),awarded};
  }
return Object.freeze({rerollKey,rerollRemaining,rerollSources,goatedId,linkedAssignment,obtainableRows,overextensionProgress,grudgeResult,beastInADream,dreamDeclarations,recoverConsumables,sellMechanicUses,recordedKoCount,lockedBattleSpecies,registeredPartyIds,mirrorLabel,marketWatcherOffers,tradeSchoolOffers,chooseTradeSchool,tradeSchoolPending,tradeSchoolEvent,middlemanAwards,directsNegativeEffect,beatdownMatchStarted,beatdownTargets,teamBuildingTotals,rivalUpsetAwards,effectiveBadgePoints,gymBadgeAwards,gymMomentumAwards,gymResultPerks,baseRivalWinCash,eliteSponsorPayments,applyEliteSponsorPayments,rivalBattleCash,billTransferAvailable,legacyOfferLimit,gymStartPerks,gymStartInventoryGrants,identityKey:key,firstPass,activeAssignment,sources,effectiveSources,has,encounterProAvailable,backupSaveAvailable,reserveSwapLimit,graveyardRiteTerms,ownedForOffer,facilityPasses,selectFacilityPass,frontierPasses,routePasses,selectRoutePass,smogStockpiles,moveFormatUses,spendConsumable,spendVisitPass:spendConsumable,recordCrystalAppearance,offerTier,requiredOfferTier,completeOfferRefresh,slotAssignments});
});

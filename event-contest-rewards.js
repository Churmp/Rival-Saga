'use strict';
const {randomUUID}=require('node:crypto');
const {isDeepStrictEqual:equal}=require('node:util');
const forms=require('./team-form-rules');
const identity=require('./pokemon-identity');
const acquisition=require('./modifier-acquisition-rewards');

function speciesPool(state,tierBonus=2) {
  const tier=forms.slotTier(state.gym,tierBonus);
  const map=forms.buildTierMap({...require('./pokemon-balance-tiers'),overrides:state.pokemonTierOverrides||{},
    key:identity.getPokemonIndexKey,normalizeName:identity.normalizePokemonName,displayName:String});
  const banned=new Set(require('./victory-road-jailbreak').bannedSpecies(state).map(r=>r.speciesKey));
  return Object.values(map).filter(p=>p.balanceTierLabel===tier && !banned.has(identity.pokemonRuleKey(p.displayName))
    && !require('./pokemon-acquisition-rules').isBattleOnly(p.displayName)
    && require('pokemon-showdown').Dex.species.get(identity.normalizePokemonApiName(p.displayName)).exists).map(p=>p.displayName);
}

function awardPokemon(state,player,name,eventId,acquisitionId,now){
  const record=require('./class-acquisition-pokemon').award(state,player,{name,acquisitionId,sourceEventId:eventId,label:'Rival Contest',now});
  require('./pokemon-acquisition-record').complete(record);
  record.acquisitionMetadata={acquisitionId,sourceType:'rival-contest',sourceEventId:eventId};
  record.log[0].notes='Won '+name+' in Rival Contest.';
  state.pokemonRecords.push(record);
  require('./team-rule-context').syncOwnershipLists(state,player.id);

  return record;
}
function grantChoice(game,trigger,name,now){
  const s=game.state,player=s.players.find(p=>p.id===trigger.playerId);
  const record=awardPokemon(s,player,name,trigger.eventId,trigger.sourceId,now);
  const payments=acquisition.awardRosterEntry(s,player,record,trigger.sourceId,now);
  return {pokemon:structuredClone(record),payments};
}
function pay(state,contest,eventId,now,random,game={state}) {
  if (!contest.results || contest.prizes) throw Error('Contest payouts require unpaid final standings.');
  const pool=speciesPool(state);
  if(!pool.length)throw Error('No legal prize species at the Contest reward tier.');
  contest.draws ||= {};
  contest.prizes={};
  const queue=[];
  for(const result of contest.results){
    const player=state.players.find(p=>p.id===result.playerId);
    const income=require('./cash-income').quote(state,player.id,result.cash);
    const balanceBefore=player.balance, balanceAfter=balanceBefore+income.amount;
    if(!Number.isSafeInteger(balanceBefore)||!Number.isSafeInteger(balanceAfter))throw Error('Invalid Contest payout balance.');
    const payment={...income,id:randomUUID(),sourceType:'rival-contest',sourceLabel:'Rival Contest',sourceEventId:eventId,
      playerId:player.id,direction:'gain',series:state.series,gym:state.gym,phase:'start',timestamp:now,balanceBefore,balanceAfter};
    (state.moneyLedger||=[]).unshift(payment);
    player.balance=balanceAfter;
    const prize=contest.prizes[player.id]={payments:[payment]};
    if(!result.pokemonTierBonus)continue;
    const name=contest.draws[player.id] ||= pool[Math.floor(random()*pool.length)];
    if(!pool.includes(name))throw Error('Restore eligibility for the saved Contest prize before paying.');
    const before={state:{...state,pokemonRecords:[...state.pokemonRecords]}};
    const acquisitionId=eventId+':prize:'+player.id;
    if(pool.length>1&&require('./perk-lucky-break').availableForPlayer(state,player.id)){
      queue.push({contest:true,playerId:player.id,eventId,sourceId:acquisitionId,sourceKey:['rival-contest',eventId],name});
      continue;
    }
    const record=awardPokemon(state,player,name,eventId,acquisitionId,now);
    prize.payments.push(...acquisition.awardRosterEntry(state,player,record,acquisitionId,now));
    const fightingDraw=require('./class-fighting-draw').award(game,record,{sourceKey:JSON.stringify(['rival-contest',eventId,player.id,name]),sourceId:acquisitionId,now});
    if(fightingDraw){prize.fightingDraw=fightingDraw;prize.payments.push(...fightingDraw.payments);}
    prize.pokemon=structuredClone(record);prize.id=acquisitionId;
    require('./acquisition-history').record(before,{...game,state},'rival-contest',prize);
  }
  if(queue.length){
    const offer=require('./class-bonus-roll').advance(game,queue,now,[]);
    contest.bonusRoot={id:randomUUID(),openingEvent:'rival-contest'};
    require('./class-bonus-choice').attach(game,contest.bonusRoot,offer,now);
  }
}
function inject(game,contest,eventId,body,now){
  const state=game.state;
  const result=contest.results?.find(r=>r.playerId===body.playerId);
  const prize=contest.prizes?.[body.playerId];
  if(!result?.injection||!prize||prize.grant)throw Error('No outstanding Contest injection for this Trainer.');
  const pokemon=require('./event-rival-contest').eligibleEntries(state,body.playerId).find(p=>p.id===body.targetId);
  if(!pokemon)throw Error('Select an owned Contest injection target.');
  const kinds=result.injection==='stab'?['stab']:['move','ability'];
  if(!kinds.includes(body.kind))throw Error('Select an awarded injection type.');
  const offer=require('./frontier-training-data').find(o=>o.id===body.kind+'-injection');
  const selected=require('./frontier-training-commands').options(state,pokemon,offer).find(o=>o.name.toLowerCase()===String(body.selection).trim().toLowerCase());
  if(!selected)throw Error('Choose a legal move or ability for this Pokémon.');
  const buff={id:randomUUID(),type:selected.kind==='ability'?'abilityGrant':'moveGrant',status:'active',sourceType:'rival-contest',
    sourceEffectId:eventId,sourceName:'Rival Contest',sourceLabel:offer.name,label:offer.name+': '+selected.name,clearable:true,
    series:state.series,gym:state.gym,duration:'permanent',createdAt:now,...(selected.kind==='ability'?{abilityName:selected.name}:{mode:'specific-moves',moveNames:[selected.name],pokemonRecordId:pokemon.id})};
  (pokemon.effectBuffs||=[]).push(buff);
  prize.grant={playerId:body.playerId,pokemonId:pokemon.id,buff:structuredClone(buff)};
  const grant={buff,playerId:body.playerId,pokemonId:pokemon.id,effectName:'Rival Contest',applicationId:JSON.stringify([eventId,'injection',body.playerId])};
  require('./trainer-coin-progress').captureCustomizationDecision(state,prize.grant,[grant],now);
  const patch=require('./perk-tax-collector').collect(game,[grant],now);
  if(patch)prize.grant.taxCollector=patch;
  (contest.injectionOrder||=[]).push(body.playerId);
}
function reopen(state,contest,playerId,game={state}){
  const prize=contest.prizes?.[playerId];
  if(!prize?.grant)throw Error('No settled Contest injection for this Trainer.');
  const pokemon=state.pokemonRecords.find(p=>p.id===prize.grant.pokemonId);
  if(pokemon?.trainerId!==playerId||!equal(pokemon.effectBuffs?.find(b=>b.id===prize.grant.buff.id),prize.grant.buff))throw Error('Undo later Contest injection changes first.');
  if(prize.grant.taxCollector)require('./perk-tax-collector').reverse(game,prize.grant.taxCollector);
  pokemon.effectBuffs=pokemon.effectBuffs.filter(b=>b.id!==prize.grant.buff.id);
  delete prize.grant;
  if(contest.injectionOrder)contest.injectionOrder=contest.injectionOrder.filter(id=>id!==playerId);
}
function reverse(state,contest,game={state}){
  if(contest.bonusRoot){
    require('./class-bonus-choice').reverse(game,contest.bonusRoot);
    delete contest.bonusRoot;
  }
  const prizes=Object.entries(contest.prizes||{});
  const claimed=new Set([...(contest.injectionOrder||[])].reverse());
  for(const [id,prize] of prizes)if(prize.grant)claimed.add(id);
  for(const id of claimed)reopen(state,contest,id,game);
  delete contest.injectionOrder;
  for(const [playerId,prize] of prizes){
    if(prize.acquisitionBatch)require('./acquisition-history').restore({...game,state},prize);
    const blocked=require('./class-fighting-draw').reason(game,prize.fightingDraw,{payments:false});if(blocked)throw Error(blocked);
    if(prize.pokemon){
      const record=state.pokemonRecords.find(p=>p.id===prize.pokemon.id);
      if(!equal(record,prize.pokemon))throw Error('Undo later changes to the Contest prize Pokémon first.');
      if([state.teambuilder,state.battleTeams,state.previousBattleTeams,game.serverLockedTeams].some(view=>require('./team-rule-context').selectionReferencesPokemon(view,record.id)))throw Error('Remove the Contest prize Pokémon from team selections first.');
      state.pokemonRecords=state.pokemonRecords.filter(p=>p.id!==record.id);
      require('./team-rule-context').syncOwnershipLists(state,playerId);
    }
    acquisition.reverse(state,prize.payments);
    require('./class-fighting-draw').reverse(game,prize.fightingDraw,{payments:false});
  }
  delete contest.prizes;
}
function snapshotConflict(state,next){
  const ledger=s=>(s?.moneyLedger||[]).filter(r=>r.sourceType==='rival-contest');
  const grants=s=>(s?.pokemonRecords||[]).flatMap(p=>(p.effectBuffs||[]).filter(b=>b.sourceType==='rival-contest').map(b=>[p.id,b])).sort((a,b)=>a[1].id.localeCompare(b[1].id));
  if(!equal(ledger(state),ledger(next))||!equal(grants(state),grants(next)))return 'Contest rewards require an opening command.';
  return '';
}
module.exports={speciesPool,grantChoice,pay,inject,reopen,reverse,snapshotConflict};

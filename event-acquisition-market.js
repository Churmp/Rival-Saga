'use strict';
const {randomUUID}=require('node:crypto');
const {isDeepStrictEqual:equal}=require('node:util');
const modifiers=require('./modifier-acquisition-rewards');
const auctionId='pokemon-auction';
function draw(game,count,random){
  const s=game.state,pool=[...new Set(require('./event-contest-rewards').speciesPool(s,1))];
  const focus=require('./monotype-campaign').focusTypes(game);
  const favored=focus?pool.filter(name=>require('pokemon-showdown').Dex.species.get(require('./pokemon-identity').normalizePokemonApiName(name)).types.some(t=>focus.includes(t))):[];
  const picks=[];
  while(pool.length&&picks.length<count){
    const candidates=favored.length&&random()<0.8?favored:pool;
    const name=candidates[Math.floor(random()*candidates.length)];
    picks.push(name);pool.splice(pool.indexOf(name),1);
    if(favored.includes(name))favored.splice(favored.indexOf(name),1);
  }
  return picks;
}
function order(state,auction,random){
  const ids=state.players.map(p=>p.id);
  if(auction)return ids;
  const ranks=state.gym===1?ids.map(playerId=>({playerId,placement:1})):require('./pandaemonium-source').standings({...state,gym:state.gym-1});
  const sorted=[];
  for(const place of [...new Set(ranks.map(r=>r.placement))].sort((a,b)=>b-a)){
    const group=ranks.filter(r=>r.placement===place);
    while(group.length)sorted.push(group.splice(Math.floor(random()*group.length),1)[0].playerId);
  }
  return sorted;
}
function bidding(order){return {active:[...order],turn:order[0],high:null};}
function grant(game,row,session,playerId,name,price,now){
  const s=game.state,before={state:{...s,pokemonRecords:[...(s.pokemonRecords||[])]}};
  const player=s.players.find(p=>p.id===playerId),auction=row.eventId===auctionId,label=auction?'Pokémon Auction':'Draft Night';
  const speciesKey=require('./pokemon-identity').pokemonRuleKey(name);
  if(require('./victory-road-jailbreak').bannedSpecies(s).some(r=>r.speciesKey===speciesKey))throw Error('Restore eligibility for the saved Event species before awarding it.');
  const id=row.id+':'+session.awards.length;
  const pokemon=require('./class-acquisition-pokemon').award(s,player,{name,acquisitionId:id,sourceEventId:row.id,label,now});
  const forms=require('./team-form-rules'),identity=require('./pokemon-identity');
  const rosterCatalog=forms.createCatalog(require('./pokemon-build-data'),{key:identity.teambuilderDataKey,apiName:identity.normalizePokemonApiName,displayName:String});
  const battleTier=pokemon.sourceTier,family=battleTier.replace(/-elite$/,''),tierLabel=forms.tiers[forms.tierIndex(battleTier)];
  Object.assign(pokemon,{sourceTier:family,acquisitionTier:family,chosenSpriteKey:identity.normalizePokemonApiName(name),spriteUrl:'',
    currentEvolutionStage:rosterCatalog.teambuilderEvolutionStageIndex(name),evolutionLineId:rosterCatalog.teambuilderEvolutionLineId(name),
    seriesEvolutionLockSpeciesId:'',seriesEvolutionLockSpeciesName:'',seriesEvolutionLockSeriesId:'',seriesEvolutionLockCreatedAt:'',temporarySpeciesOverlay:null,facilityStatus:'',unavailableUntil:null,
    routeEncounterMetadata:null,gameCornerMetadata:{tier:family,acquisitionFamily:family,battleTier,battleTierLabel:tierLabel,displayName:name}});
  pokemon.acquisitionMetadata={acquisitionId:id,sourceType:row.eventId,sourceEventId:row.id};
  pokemon.log[0].notes='Obtained '+name+' from '+label+'.';
  if(auction)pokemon.effectBuffs.push({id:id+':level',type:'levelBonus',amount:1,status:'active',duration:'permanent',sourceType:row.eventId,sourceEffectId:row.id,sourceName:label,label:'+1 Level',clearable:true,series:s.series,gym:s.gym,createdAt:now});
  const payments=[];
  if(price){
    if(!Number.isSafeInteger(player.balance)||player.balance<price)throw Error('The winning Trainer needs enough cash to settle this lot.');
    const money={id:randomUUID(),playerId,direction:'loss',amount:price,balanceBefore:player.balance,balanceAfter:player.balance-price,sourceType:row.eventId,sourceLabel:label,sourceEventId:row.id,series:s.series,gym:s.gym,timestamp:now};
    player.balance-=price;s.moneyLedger.unshift(money);payments.push(money);
  }
  s.pokemonRecords.push(pokemon);require('./team-rule-context').syncOwnershipLists(s,playerId);
  payments.push(...modifiers.awardRosterEntry(s,player,pokemon,id,now));
  const {fightingDraw,offer}=require('./class-bonus-choice').start(game,pokemon,{
    sourceKey:JSON.stringify(['event-market',row.id,playerId,session.index,name]),sourceId:id,now});
  if(fightingDraw)payments.push(...fightingDraw.payments);
  const receipt={id,playerId,name,price,pokemon:structuredClone(pokemon),payments,...(fightingDraw?{fightingDraw}:{})};
  require('./acquisition-history').record(before,game,row.eventId,receipt);
  if(offer){
    receipt.bonusRoot={id:randomUUID(),openingEvent:row.eventId};
    require('./class-bonus-choice').attach(game,receipt.bonusRoot,offer,now);
  }
  session.awards.push(receipt);
}
function undo(game,session){
  const s=game.state;
  const move=session.moves.pop();
  if(!move)throw Error('No decision to reopen.');
  if(move.awarded){
    const a=session.awards.pop();
    if(a.bonusRoot)require('./class-bonus-choice').reverse(game,a.bonusRoot);
    if(a.acquisitionBatch)require('./acquisition-history').restore(game,a);
    const blocked=require('./class-fighting-draw').reason(game,a.fightingDraw,{payments:false});if(blocked)throw Error(blocked);
    if(!equal(s.pokemonRecords.find(p=>p.id===a.pokemon.id),a.pokemon))throw Error('Reverse later changes to the awarded Pokémon first.');
    if([s.teambuilder,s.battleTeams,s.previousBattleTeams,game.serverLockedTeams].some(view=>require('./team-rule-context').selectionReferencesPokemon(view,a.pokemon.id)))throw Error('Remove the awarded Pokémon from team selections first.');
    modifiers.reverse(s,a.payments);
    require('./class-fighting-draw').reverse(game,a.fightingDraw,{payments:false});
    s.pokemonRecords=s.pokemonRecords.filter(p=>p.id!==a.pokemon.id);
    require('./team-rule-context').syncOwnershipLists(s,a.playerId);
  }
  if(move.decisionId)require('./class-copy-customization').reopen(game,move.decisionId);
  session.index=move.index;
  if(move.bid)session.bid=move.bid;
}
function act(game,row,body,now,random){
  const auction=row.eventId===auctionId;
  let session=structuredClone(row.market);
  const command=body.command,s=game.state;
  if(command==='advance'||command==='auction-start'){
    if(session)throw Error('Finish the current Event first.');
    const seats=order(s,auction,random);
    session={order:seats,pool:draw(game,auction?3:5,random),index:0,awards:[],moves:[]};
    if(auction)session.bid=bidding(seats);
  }else{
    if(!session)throw Error('Start this Event first.');
    if(command.endsWith('-undo')||command.endsWith('-restart')){
      if(command.endsWith('-restart'))while(session.moves.length)undo(game,session);
      else undo(game,session);
    }else{
      const move={index:session.index},id=body.playerId;
      if(session.index>=session.pool.length)throw Error('This Event is complete.');
      if(!auction){
        if(command!=='draft-pick'||id!==session.order[session.index]||!session.pool.includes(body.targetId)||session.awards.some(a=>a.name===body.targetId))throw Error('Choose an available species on your draft turn.');
        grant(game,row,session,id,body.targetId,0,now);move.awarded=true;session.index++;
      }else{
        const b=session.bid;
        if(id!==b.turn||!b.active.includes(id))throw Error('Wait for your bidding turn.');
        move.bid=structuredClone(b);
        if(command==='auction-pass')b.active=b.active.filter(p=>p!==id);
        else if(command==='auction-bid'){
          const price=body.amount,balance=s.players.find(p=>p.id===id).balance;
          if(!Number.isSafeInteger(price)||price<(b.high?.price||0)+500||!Number.isSafeInteger(balance)||price>balance)throw Error('Bid at least $500 above the current bid using available cash.');
          b.high={playerId:id,price};
        }else throw Error('Unknown Auction decision.');
        if(!b.active.length||b.active.length===1&&b.high){
          if(b.high){grant(game,row,session,b.high.playerId,session.pool[session.index],b.high.price,now);move.awarded=true;}
          session.index++;session.bid=bidding(session.order);
        }else{
          const i=session.order.indexOf(id);
          b.turn=session.order.slice(i+1).concat(session.order.slice(0,i+1)).find(p=>b.active.includes(p)&&p!==b.high?.playerId);
        }
      }
      move.decisionId=JSON.stringify([row.id,command,body.requestId]);
      require('./class-copy-customization').closeWindow(game,id,move.decisionId,{directUndo:true});
      session.moves.push(move);
    }
  }
  const status=session.index>=Math.min(session.pool.length,auction?3:session.order.length)?'completed':'choosing';
  const updated={...row,status,market:session};
  game.gymEventEngine={...game.gymEventEngine,procedures:game.gymEventEngine.procedures.map(p=>p.id===row.id?updated:p)};
  return updated;
}
function view(row){
  const m=row?.market;if(!m)return null;
  return {pool:m.pool,index:m.index,turn:m.bid?.turn||m.order[m.index],high:m.bid?.high,completed:row.status==='completed',
    choices:m.moves.length,awards:m.awards.map(({playerId,name,price})=>({playerId,name,price}))};
}
function copyState(s){return {...s,players:structuredClone(s.players),pokemonRecords:[...(s.pokemonRecords||[])],moneyLedger:[...(s.moneyLedger||[])]};}
// Only a correction of the exact pick or winning bid owns this prompt.
// A later Lucky Break decision must be undone separately.
function correctionState(state,row){
  const session=row?.market,root=session?.moves.at(-1)?.awarded&&session.awards.at(-1)?.bonusRoot;
  if(!root)return state;
  return {...state,interactionEvents:(state.interactionEvents||[]).filter(e=>
    e.id!==root.bonusEventId||e.payload?.stepId!==root.id)};
}
function bonusStep(game,id){
  for(const row of game.gymEventEngine?.procedures||[]){
    const root=row.market?.awards?.find(a=>a.bonusRoot?.id===id)?.bonusRoot;
    if(root)return root;
  }
}
function correctable(game){
  const rows=(game.gymEventEngine?.procedures||[]).filter(r=>r.series===game.state.series&&r.gym===game.state.gym&&r.timing==='gym-opening');
  return rows.findLast((r,i)=>r.eventId==='draft-night'&&r.market&&rows.slice(i+1).every(p=>['scheduled','cancelled-by-undo'].includes(p.status)));
}
module.exports={order,act,view,copyState,correctable,correctionState,bonusStep};

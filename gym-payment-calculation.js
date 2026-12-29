'use strict';
// Pure standard-Gym inputs. No UI state, writes, RNG or historical recalculation.
const perks=require('./perk-runtime');
const regions = ['Kanto','Johto','Hoenn','Sinnoh','Unova','Kalos','Alola','Galar','Paldea'];
function integer(value, label, minimum = 0) {
  if (!Number.isSafeInteger(value) || value < minimum) throw Error(`Invalid ${label}.`);
  return value;
}
function speciesTypes(name) {
  const species=require('pokemon-showdown').Dex.species.get(require('./pokemon-identity').normalizePokemonApiName(name));
  return species.exists ? species.types : [];
}
function inputs(state,archivedParty,hazardPay = new Map()) {
  if (!regions.includes(state.series)) throw Error('Unknown Series.');
  integer(state.gym,'Gym',1); if(state.gym>9)throw Error('Invalid Gym.');
  const players=state.players || [], ids=players.map(p=>p.id);
  if(ids.length<2 || ids.length>5 || ids.some(id=>!id) || new Set(ids).size!==ids.length)throw Error('Invalid Trainer roster.');
  const battles=(state.battleRecords||[]).filter(b=>b.series===state.series && Number(b.gym)===state.gym && !b.undone);
  const modifierEconomy=require('./modifier-economy');
  const pairs=new Set(), recordIds=new Set();
  const rows=players.map(p=>({playerId:p.id,playerName:p.name,wins:0,losses:0,differential:0}));
  for(const b of battles) {
    const pair=[b.player1Id,b.player2Id].sort().join(':');
    if(!b.id || recordIds.has(b.id) || pairs.has(pair) || b.player1Id===b.player2Id || !ids.includes(b.player1Id) || !ids.includes(b.player2Id)
      || ![b.player1Id,b.player2Id].includes(b.winnerId))throw Error('Battle results are incomplete or ambiguous.');
    const a=b.player1Differential,c=b.player2Differential;
    if(!Number.isInteger(a)||!Number.isInteger(c)||a!==-c||Math.abs(a)<1||Math.abs(a)>8||(b.winnerId===b.player1Id)!==(a>0))throw Error('Each battle needs a valid surviving-Pokémon differential.');
    pairs.add(pair);recordIds.add(b.id);
    for(const [id,diff] of [[b.player1Id,a],[b.player2Id,c]]) {const row=rows.find(r=>r.playerId===id);row.differential+=diff;row[id===b.winnerId?'wins':'losses']++;}
  }
  if(pairs.size!==ids.length*(ids.length-1)/2)throw Error('Complete every Rival Battle before payment.');
  const ranked = require('./gym-placement').rank(rows,battles,state);
  const history=(state.gymResults||[]).filter(r=>r.series===state.series && Number(r.gym)<state.gym && !r.undone && r.finalizedAt);
  const previous=history.find(r=>Number(r.gym)===state.gym-1);
  const placements=ranked.map(row=>{
    const rank=row.rank,old=previous?.placements?.find(p=>p.playerId===row.playerId);
    return {...row,record:`${row.wins}-${row.losses}`,placementPoints:[3,2,1,0,0][rank-1],topTwoBonus:rank<=2&&old?.rank<=2?1:0,
      sagaPointsAwarded:[3,2,1,0,0][rank-1]+(rank<=2&&old?.rank<=2?1:0)};
  });
  const seriesIndex=regions.indexOf(state.series);
  const standings=placements.map(row=>{
    const p=players.find(p=>p.id===row.playerId),performance=p.seriesPerformance?.find(e=>e?.label===state.series)||p.seriesPerformance?.[seriesIndex];
    const points=integer(performance?.sagaPoints??0,'Series points')+row.sagaPointsAwarded;
    const wins=history.reduce((n,r)=>n+Number(r.placements?.find(x=>x.playerId===p.id)?.wins??String(r.placements?.find(x=>x.playerId===p.id)?.record||'0-0').split('-')[0]),row.wins);
    return {playerId:p.id,points,wins};
  }).sort((a,b)=>b.points-a.points||b.wins-a.wins);
  let validation;
  const lookups={
    ownsKoLeader:require('./pokemon-mvp-stats').koOwnerLookup(state),
    types:speciesTypes,
    tier:name=>(validation ||= require('./server-team-rules').createValidationContext(state)).battleTierForSpecies(name)
  };
  for(const row of placements) {
    const p=players.find(p=>p.id===row.playerId),momentum=integer(p.momentum??0,'Momentum');
    Object.assign(row,require('./class-ace-runtime').payout(state,p,row.rank,{strict:true}));
    row.classPayout.push(...require('./class-berry-market').payout(state,p.id,archivedParty));
    row.classPayout.push(...require('./class-scientist').fieldResearch(state,p.id,archivedParty));
    if (hazardPay.has(p.id)) row.classPayout.push(hazardPay.get(p.id));
    const old=previous?.placements?.find(r=>r.playerId===p.id);
    row.momentumDecay=momentum>=5?5:momentum>0?1:0;
    row.momentumChange=(row.rank===4?1:row.rank===5?2:0)+(row.rank>=4&&old?.rank>=4?2:0)
      +(standings[0].wins-standings.find(r=>r.playerId===p.id).wins>=6?1:0);
    const momentumAwards=perks.gymMomentumAwards(state,p.id,battles,standings);
    const badgeAwards=perks.gymBadgeAwards(state,row,standings);
    const upsets=perks.rivalUpsetAwards(state,p.id,battles);
    if(upsets.pending)throw Error("Missing Team Building entry totals for "+p.name+"’s rival payout.");
    badgeAwards.push(...upsets.awards);
    if(require('./team-form-rules').badgeOffering(state,p.id)){
      row.badgeOffering=true;
      row.classBadgePoints=0;
      for(const award of [...badgeAwards,...row.classPayout]){
        if(award.badges)award.badges=0;
      }
    }
    row.perkBadgePoints=badgeAwards.reduce((n,r)=>n+(r.badges || 0),0);
    row.momentumChange+=[...momentumAwards,...badgeAwards].reduce((n,r)=>n+(r.momentum || 0),0);
    row.momentumAfterDecay=momentum-row.momentumDecay;row.momentumAfter=row.momentumAfterDecay+row.momentumChange;
    Object.assign(row,perks.rivalBattleCash(state,p.id,row.wins*perks.baseRivalWinCash+row.losses*500));
    row.placementSalary=[4000,3500,3000,2500,2000][row.rank-1];
    row.salary=row.winBonus+row.placementSalary;row.momentumMoney=row.momentumAfter*row.momentumRate;
    const modifierPayout=modifierEconomy.payout(state,battles,row.playerId);row.modifierPayout=modifierPayout.rows;row.modifierMoney=modifierPayout.total;
    const rewards=perks.gymResultPerks(state,p.id,battles,archivedParty,lookups);
    if(rewards.pending)throw Error('Restore the missing Battle Party evidence for '+p.name+' before settling their Perk payout.');
    rewards.awards.push(...momentumAwards,...badgeAwards);
    if(rewards.awards.length)row.perkPayout=rewards.awards;
    row.totalGymPayout=row.salary+row.momentumMoney+row.modifierMoney+rewards.awards.reduce((n,r)=>n+r.amount,0)
      +row.classPayout.reduce((n,r)=>n+(r.amount||0),0);
    row.cashIncome=require('./cash-income').quote(state,p.id,row.totalGymPayout);row.totalGymPayout=row.cashIncome.amount;
    row.moneyGained=row.totalGymPayout;
    integer(p.balance,'balance',Number.MIN_SAFE_INTEGER);integer(p.balance+row.totalGymPayout,'resulting balance',Number.MIN_SAFE_INTEGER);
    integer(p.sagaPoints??0,'Saga Points');integer((p.sagaPoints??0)+row.sagaPointsAwarded,'resulting Saga Points');
    row.completionBadges=state.gym<9&&!row.badgeOffering?1:0;
    integer(p.badgePoints??0,'Badge Points');integer((p.badgePoints??0)+row.completionBadges+row.perkBadgePoints+row.classBadgePoints,'resulting Badge Points');
  }
  return {key:`${state.series}:G${state.gym}`,series:state.series,gym:state.gym,complete:true,
    progress:{complete:true,expected:battles.length,completed:battles.length},battleRecordIds:battles.map(b=>b.id),placements};
}
module.exports={inputs,regions,speciesTypes};

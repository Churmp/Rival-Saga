'use strict';
const market=require('./event-acquisition-market');
const authority=require('./room-authority');
const timing=require('./provisional-declaration-runtime');
const fail=(reason,status=409)=>({ok:false,status,reason});
function current(game){
  const s=game.state;
  return (game.gymEventEngine?.procedures||[]).find(r=>r.series===s.series&&r.gym===s.gym&&r.eventId==='pokemon-auction'&&r.timing==='post-payout'&&r.status!=='cancelled-by-undo');
}
function project(game,row){
  return {gymKey:game.state.series+':G'+game.state.gym,...market.view(row)};
}
function execute(game,userId,body,{now,random}){
  const row=current(game),s=game.state,host=authority.ownerId(game)===userId;
  if(!userId)return fail('Sign in before bidding.',401);
  const choice=['auction-bid','auction-pass'].includes(body.command);
  if(choice?!authority.gameplayTrainerIds(game,userId).includes(body.playerId):!host)return fail('You do not control this Auction decision.',403);
  if(!row||!['auction-start','auction-bid','auction-pass','auction-undo','auction-restart'].includes(body.command)||typeof body.requestId!=='string'||!body.requestId.trim()||body.requestId.length>160)return fail('Invalid Auction command.');
  const fingerprint=JSON.stringify([userId,body.gymKey,body.command,body.playerId,body.amount]);
  const prior=row.auctionReceipts?.find(r=>r.id===body.requestId);
  if(prior)return prior.fingerprint===fingerprint?{ok:true,duplicate:true,game}:fail('Auction request identity changed.');
  if(body.expectedVersion!==game.version||body.gymKey!==s.series+':G'+s.gym)return fail('Refresh the current Gym before bidding.');
  const payment=game.gymPayments?.payments.find(p=>p.gymKey===body.gymKey&&!p.reversal);
  if(s.gym>=9||timing.phaseFor(s)!=='battle-results'||!payment||!s.gymResults?.some(r=>r.id===payment.result.id&&!r.undone)
    ||s.phaseState?.[body.gymKey]?.flowState==='victoryRoad'||game.victoryRoad?.rolls?.some(r=>r.resultId===payment.result.id))return fail('Auction requires current paid Battle Results before Victory Road.');
  if(game.gymEventEngine.procedures.some(p=>p.series===s.series&&p.gym===s.gym&&p.eventId==='the-purge'&&p.status==='awaiting-replay'))return fail('Replay The Purge before continuing the Auction.');
  if(game.gymEventEngine.procedures.slice(0,game.gymEventEngine.procedures.indexOf(row)).some(p=>p.series===s.series&&p.gym===s.gym&&p.timing==='post-payout'&&!['completed','resolved','cancelled-by-undo'].includes(p.status)))return fail('Finish the earlier post-payout Event first.');
  const check=['auction-undo','auction-restart'].includes(body.command)?market.correctionState(s,row):s;
  if(timing.blockingActivity(check,require('./interaction-situation-lifecycle').isBlocking))return fail('Finish the active decision first.');
  try{
    const next={...game,state:market.copyState(s)};
    const updated=market.act(next,row,body,now,random);
    updated.auctionReceipts=[...(row.auctionReceipts||[]),{id:body.requestId,fingerprint}];
    next.state.pokemonAuction=project(next,updated);
    const bonus=updated.market.awards.length>(row.market?.awards.length||0)?updated.market.awards.at(-1)?.fightingDraw:null;
    next.state.log=[{id:'auction:'+body.requestId,type:'pokemon-auction',sourceEventId:row.id,playerId:body.playerId||'',timestamp:now,
      item:(body.command==='auction-bid'?'Auction bid: $'+body.amount+'.':body.command==='auction-pass'?'Auction pass.':body.command==='auction-start'?'Pokémon Auction opened.':'Pokémon Auction corrected.')+(bonus?' Fighting Draw: '+bonus.pokemon.name+'.':'')},...(s.log||[])];
    return {ok:true,game:next};
  }catch(error){return fail(error.message);}
}
module.exports={current,project,execute};

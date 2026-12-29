'use strict';
// Reverse the owner's Pokémon claim, never the earned entitlement or random spin.
const equal=require('node:util').isDeepStrictEqual;
const changes=require('./victory-road-all-in-consequences');
function capture(game,before,spin,acquisition,id){
  (game.undoFoundation||={decisions:[],requests:[],receipts:[]}).decisions.push({id,type:'undoMomentumAcquisition',
    status:'available',playerId:spin.playerId,series:game.state.series,gym:game.state.gym,
    phaseState:structuredClone(game.state.phaseState),before:before.spin,after:structuredClone(spin),
    ...acquisition,patch:changes.diff(before.state,game.state)});
}
function reason(game,d){
  const s=game.state,timing=require('./provisional-declaration-runtime');
  if(s.series!==d.series||Number(s.gym)!==Number(d.gym)||timing.phaseFor(s)!=='battle-results'
    ||timing.phaseStateRecord(s)?.flowState!=='victoryRoad')return 'Correct this Momentum claim before leaving Victory Road.';
  if(!equal(game.momentumWheel?.spins?.find(r=>r.id===d.after.id),d.after))return 'Restore the original Momentum claim first.';
  const result=require('./post-payout-boundary').currentResult(game);
  if(result?.id!==d.after.resultId||result.paymentId!==d.after.paymentId)return 'Restore the original Gym payment first.';
  const uses=require('./team-rule-context').selectionReferencesPokemon;
  if([s.teambuilder,s.battleTeams,s.previousBattleTeams,game.serverLockedTeams].some(v=>uses(v,d.pokemonId)))
    return 'Remove the Momentum Pokémon from team selections first.';
  return require('./class-fighting-draw').reason(game,d.draw,{payments:false})
    ||require('./class-flock-bonus').reason(game,d.flock)
    ||(changes.reason(s,d.patch)?'Undo later changes to the Momentum Pokémon or acquisition payments first.':'');
}
function reverse(game,d){
  const blocked=reason(game,d);if(blocked)throw Error(blocked);
  if(d.flock)delete game.flockBonusUses[d.flock.useKey];
  game.state=changes.reverse(game.state,d.patch);
  game.momentumWheel.spins=game.momentumWheel.spins.map(r=>r.id===d.after.id?structuredClone(d.before):r);
  // Keep command receipts and Fighting Draw replay: correction cannot reroll rewards.
}
module.exports={capture,reason,reverse};

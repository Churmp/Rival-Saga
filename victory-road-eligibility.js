'use strict';
// Add live predicates in each reward's owning V4/V5 checkpoint. Undefined means
// unimplemented, not ineligible: legalSlicePool rejects the entire draw rather
// than redistributing an unfinished reward's probability to supported rewards.
function forRoll(game,roll) {
 return sliceId=>{
  // Accepted V5 setup/City consumers share this predicate for draws and Rerolls.
  // A reserved upcoming setup remains genuinely unavailable.
  if(roll.gateId==='chaos'&&sliceId==='game-master')return game.state.players.some(p=>p.id===roll.playerId)&&!require('./victory-road-game-master').reservationReason(game,roll);
  if(roll.gateId==='chaos'&&sliceId==='the-great-reset')return game.state.players.some(p=>p.id===roll.playerId);
  if(roll.gateId==='chaos'&&sliceId==='migration')return require('./victory-road-migration').routes(game.state,roll.playerId).length>0;
  if(roll.gateId==='chaos'&&sliceId==='perk-shuffle')return game.state.players.some(p=>p.id===roll.playerId);
  if(roll.gateId==='chaos'&&sliceId==='black-market-crash')return game.state.players.some(p=>p.id===roll.playerId);
  if(['chaos','identity'].includes(roll.gateId)&&(sliceId==='class-shuffle'||roll.gateId==='identity'&&sliceId==='identity-crisis'))return game.state.players.some(p=>p.id===roll.playerId);
  if(roll.gateId==='chaos'&&sliceId==='roster-roulette')return game.state.players.some(p=>p.id===roll.playerId);
  if(roll.gateId==='chaos'&&sliceId==='new-world-order')return game.state.players.some(p=>p.id===roll.playerId);
  if(roll.gateId==='risk'&&['tax-season','advance-payment'].includes(sliceId))return (game.state.players||[]).some(p=>p.id===roll.playerId);
  if(roll.gateId==='risk'&&sliceId==='all-in')return require('./victory-road-all-in').candidates(game.state,roll.playerId).length>0;
  if(roll.gateId==='risk'&&sliceId==='blood-price'){const rows=require('./victory-road-dna-splice').candidates(game.state,roll.playerId);return rows.length>=2&&rows.some(p=>p.donorEligible);}
  if(roll.gateId==='risk'&&['devil-s-contract','no-insurance'].includes(sliceId))return require('./victory-road-risk-contracts').candidates(game.state,sliceId).length>0;
  if(roll.gateId==='risk'&&sliceId==='bounty-hunter')return require('./victory-road-risk-challenges').candidates(game.state,roll.playerId).length>0;
  if(roll.gateId==='risk'&&['ironman-contract','mortgage-the-future'].includes(sliceId))return (game.state.players||[]).some(p=>p.id===roll.playerId);
  if(roll.gateId==='format'&&['monotype','type-clause'].includes(sliceId)){
   const checks=(game.state.players||[]).filter(p=>p.id!==roll.playerId).map(p=>require('./format-team-feasibility').assess(game.state,p.id,sliceId));
   if(checks.some(c=>c.status==='blocked'))throw Error('Resolve the outstanding Format feasibility check first.');
   return checks.every(c=>c.status==='feasible');
  }
  if(roll.gateId==='format'&&['stabmons','alphabet-cup','bluntmons','almost-any-ability','inheritance','late-registration','open-roster','free-agent'].includes(sliceId))return (game.state.players||[]).some(p=>p.id===roll.playerId);
  if(['roster','chaos'].includes(roll.gateId)&&sliceId==='pandaemonium')return require('./market-species').bannedSpecies(game.state).length>0&&(game.state.players||[]).some(p=>p.id===roll.playerId);
  if(roll.gateId==='roster'&&['new-tricks','forced-trade','end-of-the-road','hostile-takeover','loan-shark','musical-chairs','roster-roulette','waiver-claim'].includes(sliceId))return (game.state.players||[]).some(p=>p.id===roll.playerId);
  if(roll.gateId==='control'&&['restriction-order','the-smog-thickens','wicked-blow','surging-strikes','incinerate','asset-seizure','new-tricks','no-escape','total-embargo','rebrand','loadout-reroll'].includes(sliceId))return (game.state.players||[]).some(p=>p.id===roll.playerId);
  if(roll.gateId==='control'&&sliceId==='control-package')return (game.state.players||[]).some(p=>p.id===roll.playerId);
  if(roll.gateId==='sanctuary'&&sliceId==='full-recovery')return require('./victory-road-full-recovery').eligible(game.state,roll.playerId);
  if(roll.gateId==='sanctuary'&&sliceId==='protective-custody')return require('./victory-road-safe-haven').candidates(game.state,roll.playerId).length>0;
  if(roll.gateId==='sanctuary'&&['safe-haven','insurance-policy','guardian-angel','witness-protection','jailbreak','ceasefire'].includes(sliceId))return (game.state.players||[]).some(p=>p.id===roll.playerId);
  if(roll.gateId==='sanctuary'&&sliceId==='protection-package')return require('./victory-road-token-draft').pool({...roll,sliceId}).length>=5;
  if(require('./victory-road-city').supported({...roll,sliceId}))return true;
  if(roll.gateId==='mastery'&&['move-draft','ability-draft'].includes(sliceId))return require('./victory-road-experimentation').candidates(game.state,roll.playerId,sliceId).length>=1;
  if(roll.gateId==='mastery'&&sliceId==='experimentation')return require('./victory-road-experimentation').candidates(game.state,roll.playerId).length>=3;
  if(roll.gateId==='mastery'&&sliceId==='inheritance'){const rows=require('./victory-road-inheritance').candidates(game.state,roll.playerId);return rows.length>=2&&rows.some(p=>p.donorEligible);}
  if(roll.gateId==='mastery'&&sliceId==='dna-splice'){const rows=require('./victory-road-dna-splice').candidates(game.state,roll.playerId);return rows.length>=2&&rows.some(p=>p.donorEligible);}
  if(require('./victory-road-mastery').supported({...roll,sliceId}))return require('./victory-road-mastery').candidates(game.state,roll.playerId,sliceId).length>0;
  if(roll.gateId==='discovery'&&['swarm','type-radar'].includes(sliceId))return true; // Empty pools remain unresolved, never silently redistributed.
  if(require('./victory-road-missing-piece').supported({...roll,sliceId}))return require('./victory-road-missing-piece').pool(game.state,{...roll,sliceId}).options.length>0;
 if(require('./victory-road-pokemon').supported({...roll,sliceId})){const p=require('./victory-road-pokemon').pool(game.state,{...roll,sliceId});return p.options.length>=p.count;}
 if(roll.gateId==='discovery'&&sliceId==='deep-expedition')return require('./victory-road-route-choices').routes(game.state,roll.playerId).some(r=>r.residents.some(p=>p.permanent!==false));
 if(roll.gateId==='discovery'&&['survey-team','uncharted-territory'].includes(sliceId))return require('./victory-road-discovery').routes(game.state,roll.playerId).length>0;
  if(roll.gateId==='discovery'&&sliceId==='route-explorer')return (game.state.players||[]).some(p=>p.id===roll.playerId);
  if(roll.gateId==='identity'&&['classy','dual-citizenship'].includes(sliceId))return require('./victory-road-class-access').candidates(game.state,roll.playerId,sliceId).length>0;
  if(roll.gateId==='identity'&&sliceId==='promotion')return require('./victory-road-promotion').candidates(game.state,roll.playerId).length>0;
  if(roll.gateId==='identity'&&sliceId==='perk-ascension')return require('./perk-acquisition').createEngine().ascensionCandidates(game.state,roll.playerId).length>0;
  if(roll.gateId==='identity'&&sliceId==='perk-rebrand')return require('./victory-road-loadout').candidates(game.state,true).length>0;
  if(roll.gateId==='identity'&&['rebrand-token','loadout-reroll','roll-a-perk'].includes(sliceId))return (game.state.players||[]).some(p=>p.id===roll.playerId);
  if(roll.gateId==='city'&&sliceId==='headstart')return (game.state.players||[]).some(p=>p.id===roll.playerId);
  if(roll.gateId==='training'&&['starter-pack','headstart','fast-track','candy-jar'].includes(sliceId))return (game.state.players||[]).some(p=>p.id===roll.playerId);
  if(roll.gateId==='training'&&['action-replay','lake-of-rage','battle-certification','ace-pass','intensive-training','power-level','rare-candy-xl'].includes(sliceId))return require('./victory-road-training').candidates(game.state,roll.playerId,sliceId).length>0;
  return undefined;
 };
}
function pool(game,roll){return require('./victory-road-runtime').legalSlicePool(roll.gateId,roll.wheelPlacement ?? roll.placement,forRoll(game,roll));}
module.exports={forRoll,pool};

'use strict';
const save=require('./class-save-the-day');
const presence=require('./class-presence-choice');

// Only the verified hostile resolver (including its Teleport return) supplies
// this scope. Each adapter still decides which losses are actually threatened.
function defense(game,event,now,paired=false){
  const payload=event?.payload||{},answers=payload.saveTheDayChoices;
  const prepared=payload.waiverPlan||payload.roulettePlan||payload.chairsPlan||
    payload.perkShufflePending;
  let grants=[],summary='';
  function defend(rows){
    grants=save.requireGrants(save.planRecipients(game.state,answers,rows,[],{paired}));
    return grants.map(g=>g.pending);
  }
  // Forced Trade checks personal defenses one side at a time. Offer both
  // unprotected owners together only if the exchange could still go ahead.
  const choices=paired?payload.presenceChoices:presence.withRecipientDefense(payload.presenceChoices,defend);
  const settings=paired?{presenceChoices:choices,saveExchange:owners=>
    defend(owners.map(playerId=>({playerId,byTrainer:true}))).length>0}:{presenceChoices:choices};
  function settle(state){
    if(grants.length){
      // Reward drafts may share these objects with the pre-resolution snapshot.
      state.players=state.players.map(p=>({...p}));
      state.moneyLedger=[...(state.moneyLedger||[])];
      summary=save.commit(state,event,grants,now);
      grants=[];
    }
    return summary;
  }
  function beforeAllocation(){
    // Reuse the confirmed exclusions behind a revealed allocation. Revalidate
    // the savers before a Class shuffle can replace their Class records.
    if(prepared&&answers){
      const first=game.state.players.map(p=>answers[p.id]?.target).find(Boolean);
      const rows=first.trainerIds.map(playerId=>({playerId,byTrainer:true}));
      grants=save.requireGrants(save.planRecipients(game.state,answers,rows));
      if(grants.length!==Object.values(answers).filter(a=>a.recipientId).length)
        throw Error('A saved protection changed before allocation.');
    }
    if(!grants.length)return game;
    const state={...game.state};
    settle(state);
    return {...game,state};
  }
  function reopen(decision){
    // Once the owner saw the allocation, undo returns to that exact choice.
    // Its payment is rolled back and will be collected on confirmation.
    if(!prepared&&event)save.reopen(decision,event.id);
  }
  return {choices,settings,beforeAllocation,settle,reopen};
}
module.exports={defense};

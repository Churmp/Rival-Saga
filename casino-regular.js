'use strict';

const timing = require('./provisional-declaration-runtime');
const classes = require('./class-ability-source');

function available(state,visit) {
  return visit.casinoRegular && !visit.casinoRerollUsed && classes.forAbility(state,visit.playerId,'gambler.casino-regular',undefined,visit.casinoRoleDecisionId);
}

// Derive the game and roll from the saved visit. Clients only choose keep or reroll.
function route(state,command) {
  const visit=state.actionServiceSessions?.find(v=>v.locationId==='gamecorner' && v.status==='active' &&
    v.playerId===command.playerId && v.series===state.series && Number(v.gym)===Number(state.gym));
  const review=visit?.casinoReview;
  const deciding=['casino-keep','casino-reroll'].includes(command.command);
  if(!review && !deciding)return command;
  if(!review || !deciding || timing.blockingActivity(state))throw Error('Choose a pending Casino Regular result first.');
  const reroll=command.command==='casino-reroll';
  if(reroll && !available(state,visit))throw Error('Casino Regular is unavailable.');
  return {...command,command:review.command,casinoChoice:reroll?'reroll':'keep'};
}

function review(state,visit,command,label) {
  if(command.casinoChoice){
    delete visit.casinoReview;
    if(command.casinoChoice==='reroll')visit.casinoRerollUsed=true;
    return false;
  }
  if(!available(state,visit))return false;
  visit.casinoReview={command:command.command,label};
  return true;
}

function logLabel(visit,command,result) {
  if(visit.casinoReview)return 'Casino Regular · Review '+visit.casinoReview.label;
  if(command.casinoChoice==='reroll')return 'Casino Regular · Rerolled · '+result;
  return result;
}

module.exports={route,review,logLabel,available};

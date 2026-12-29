'use strict';

// A Bulletin visit has its own first reroll. Subsequent attempts use normal Reroll timing.
function read(game,ref,{allowTerminal=false}={}){
  const s=game.state;
  const session=s.bulletinBoardSessions?.find(v=>v.id===ref.visitId);
  const quest=session?.quests[ref.index];
  if(!quest||session.status!=='active'||session.confirmed||session.questLogSelectionPending||
     !session.freeRerollUsed||session.luckyBreak?.stage==='comparing'||session.series!==s.series||
     Number(session.gym)!==Number(s.gym)||quest.status!=='active'||quest.paid||(!allowTerminal&&quest.id!==ref.questId))
    throw Error('Choose a pending Bulletin quest.');
  return {session,ownerPlayerId:session.playerId,revision:quest.id===ref.questId?1:2,
    identity:{visitId:session.id,questId:ref.questId,index:ref.index,others:session.quests.filter((_,i)=>i!==ref.index).map(q=>q.id)}};
}
function replace(game,ref,value,{result}){
  const session=structuredClone(value.session),titles=session.quests.map(q=>q.title);
  const replacement=result||require('./bulletin-visit').rollQuest(titles);
  if(titles.includes(replacement.title))throw Error('Restore the original quest draft first.');
  session.quests[ref.index]=structuredClone(replacement);
  delete session.luckyQuestIds;
  require('./perk-lucky-break').offerQuests(game.state,session,[replacement]);
  game.state={...game.state,bulletinBoardSessions:game.state.bulletinBoardSessions.map(v=>v.id===session.id?session:v)};
}
module.exports={read,replace,canReroll:(game,value,id)=>value.ownerPlayerId===id};

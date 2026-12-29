'use strict';

const perks=require('./perk-runtime');
const priority=require('./referee-priority');
const labels=Object.freeze({magician:'Magician','dark-magician':'Dark Magician'});
const supports=id=>typeof id==='string'&&Object.hasOwn(labels,id);
const isResponse=r=>r?.source==='perk'&&supports(r.perkId);

function available(s,playerId,perkId){
  return supports(perkId)&&perks.has(s,playerId,perkId)&&
    !s.interactionEvents.some(e=>e.series===s.series&&Number(e.gym)===Number(s.gym)&&
      e.responses?.some(r=>isResponse(r)&&r.perkId===perkId&&r.playerId===playerId));
}

// Retain the original ability's recipient restrictions. Standings restrictions
// on the Youngster using Rookie Interference are specific to that Class.
function replacements(game,event,playerId,perkId){
  const s=game.state,p=event.payload;
  const rows=require('./class-rookie-response').targets(game,event,{magician:true});
  return rows.filter(row=>{
    if(perkId==='dark-magician'&&row.owner!==playerId)return false;
    if(require('./class-rookie-interference').reason(s,event.actorPlayerId,row.owner,
      ['rare-candy','rage-candy-bar','substitute'].includes(p.tokenId)))return false;
    return !require('./class-rookie-interference').reason(s,playerId,row.owner);
  });
}

function offer(game,event,playerId,perkId){
  const s=game.state;
  if(event?.status!=='open'||event.series!==s.series||Number(event.gym)!==Number(s.gym)||
    event.payload?.responsesAllowed!==true||!available(s,playerId,perkId))return;
  const probe={...event,promptPriority:structuredClone(event.promptPriority||{}),promptResolutions:{...event.promptResolutions}};
  const step=priority.currentInteractionPromptStep(probe);
  if(step.kind!=='event'||priority.ensureInteractionPromptPriority(probe,step,s).currentPriorityPlayerId!==playerId)return;
  const options=replacements(game,event,playerId,perkId);
  if(!options.length)return;
  return {...require('./class-rookie-response').choices(s,event,step,playerId,options),perkId,label:labels[perkId]};
}

function view(game,controlled){
  const rows=[];
  for(const id of controlled)for(const perk of Object.keys(labels)){
    for(const e of game.state.interactionEvents||[]){
      if(e.status!=='open')continue;
      const row=offer(game,e,id,perk);
      if(row)rows.push(row);
    }
  }
  return rows;
}

module.exports={labels,supports,isResponse,offer,view,replacements,available};

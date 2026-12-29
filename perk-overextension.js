'use strict';
const perks=require('./perk-runtime');
const {randomUUID}=require('node:crypto');

// Capture only the verified selections, before any redirects or ownership changes.
// Matching species and other recipients of a global effect are not declarations.
function confirm(s,event){
  const p=event.payload;
  if(p.teleportReturn||p.overextension)return;
  const ids=new Set();
  if(p.targetType==='player'||p.targetType==='trainer')ids.add(p.targetPlayerId||event.targetPlayerId);
  if(p.dirtyTricks&&p.targetType==='player')for(const id of p.targetPlayerIds||[])ids.add(id);
  if(p.tokenId==='incinerate')for(const row of p.resourceSelections||[])ids.add(row.playerId);
  const selected=new Set([p.targetPokemonId]);
  if(event.sourceType!=='token-use'||p.dirtyTricks||p.choiceKind==='spider-web'||
    ['haze-curse','foresight-curse','surging-strikes'].includes(p.tokenId)){
    for(const id of p.targetPokemonIds||[])selected.add(id);
  }
  for(const m of s.pokemonRecords||[])if(m.id&&selected.has(m.id))ids.add(m.trainerId);
  const records=[];
  for(const playerId of ids){
    if(!playerId||playerId===event.actorPlayerId||!perks.has(s,playerId,'overextension'))continue;
    const prior=perks.overextensionProgress(s,playerId);
    if(!prior.awarded&&prior.count<3)records.push({playerId,number:prior.count+1});
  }
  if(records.length)p.overextension=records;
}

function finish(s,event,now){
  if(event.payload?.teleportReturn||event.series!==s.series||Number(event.gym)!==Number(s.gym))return '';
  const messages=[];
  for(const row of event.payload?.overextension||[]){
    if(row.number!==3||row.tokenId||!perks.has(s,row.playerId,'overextension'))continue;
    const player=s.players.find(p=>p.id===row.playerId);
    const progress=perks.overextensionProgress(s,row.playerId);
    if(!player||progress.count!==3||progress.awarded)continue;
    row.tokenId='overextension:'+randomUUID();
    (player.inventory||=[]).push({id:row.tokenId,type:'TOKEN',name:'Immunity',tokenDefinitionId:'immunity',
      tokenType:'immunity',source:'Overextension',awardedAt:now,sourceEffectId:event.id});
    messages.push(' '+(player.name||'The targeted Trainer')+' gained an Immunity Token from Overextension.');
  }
  return messages.join('');
}
module.exports={confirm,finish};

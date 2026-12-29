'use strict';
const lucky=require('./perk-lucky-break'),roster=require('./legacy-roster');
const commands=['lucky-break','lucky-keep-original','lucky-keep-reroll'];
// Each caller supplies its own eligible pool and a detached offer to update.
// The acquisition, cost, shared usage record and undo stay with that source.
function compare(game,offer,c,pool,sourceKey){
  const s=game.state;
  if(!commands.includes(c.command))throw Error('Invalid Lucky Break choice.');
  const ids=offer.offerIds,index=ids.indexOf(c.pokemonId);
  if(index<0)throw Error('Select one of the saved Legacy offers.');
  const others=pool.filter(p=>!ids.includes(p.id));
  if(c.command==='lucky-break'){
    if(!offer.luckyEligible||offer.luckyBreak||!lucky.availableForPlayer(s,c.playerId))
      throw Error('Lucky Break is unavailable for this retrieval.');
    if(!others.length)throw Error('No other eligible Battle Box Pokémon remains. Lucky Break is still available.');
    if(!ids.every(id=>pool.some(p=>p.id===id)))throw Error('Restore the original retrieval offer first.');
    // Action correction must preserve the spare even when the owner changes slots.
    const key='lucky:'+sourceKey;
    const replay=game.legacyReplay||={};
    const id=replay[key]??roster.drawOffer(others,1)[0];
    if(!others.some(p=>p.id===id))throw Error('Restore the saved Lucky Break Pokémon before replaying.');
    replay[key]=id;
    offer.luckyBreak={stage:'comparing',key,index};
    return;
  }
  const use=offer.luckyBreak;
  if(use?.stage!=='comparing'||use.index!==index)throw Error('Choose the pending Lucky Break comparison.');
  if(c.command==='lucky-keep-reroll'){
    const id=game.legacyReplay?.[use.key];
    if(!others.some(p=>p.id===id))throw Error('The Lucky Break Pokémon is no longer eligible.');
    ids[index]=id;
  }
  use.stage='spent';
}
module.exports={commands,compare};

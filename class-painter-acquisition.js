"use strict";
const toolkit = Object.freeze(['restrict-token','haze-curse','move-deleter','move-deleter','move-deleter','extra-ban-token','clear-smog','arena-trap','dream-ball-token','beast-ball-token']);
function obtain(state, player, session, now) {
  const owned = state.classStateByPlayerId[player.id];
  const lock = require('./class-lock').create(state,player.id,now);
  const pokemon = require('./class-acquisition-pokemon').award(state,player,{
    name:'Smeargle',acquisitionId:`class-smeargle:${session.classInstanceId}`,sourceEventId:session.id,
    classInstanceId:session.classInstanceId,ability:'class-smeargle',label:'Class Smeargle',now
  });
  pokemon.classLease={playerId:player.id,instanceId:session.classInstanceId,className:'Painter'};
  const inventoryIds=toolkit.map((catalogId,index)=>{
    const item=require('./token-inventory-grant').classGrant(state,player.id,session,catalogId,index,now);
    item.sourceClassInstanceId=session.classInstanceId;return item.id;
  });
  state.pokemonRecords=[...(state.pokemonRecords||[]),pokemon];
  require('./team-rule-context').syncOwnershipLists(state,player.id);
  owned.classSmearglePokemonId=pokemon.id;owned.classLock=lock;
  require('./insurance-fraud').applyRosterEntry(state,pokemon,now);
  for(const task of session.requiredEffects){
    task.status='completed';
    if(task.kind==='toolkit')task.inventoryIds=inventoryIds;
    if(task.kind==='class-smeargle')task.pokemonId=pokemon.id;
  }
}
module.exports={obtain,toolkit};

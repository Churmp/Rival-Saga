'use strict';
const {archivePool}=require('./class-acquisition-legacy');
module.exports=require('./pre-battle-swap-command').create({
  name:'Legacy Substitute',command:'legacy-substitute',trainerClass:'Winstrate Family',
  records:'legacySubstituteReceipts',undoType:'undoLegacySubstitute',
  candidates:(game,id)=>['battle-box','inactive'].flatMap(pool=>archivePool(game,id,pool).map(mon=>({id:mon.id,pool}))),
  prepareSlot:require('./class-legacy-substitute').prepareSlot
});

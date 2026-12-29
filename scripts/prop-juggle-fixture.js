'use strict';
module.exports=function fixture(){
  const g=require('./class-d-payout-fixture').fixture(),s=g.state;
  s.players[0].trainerClass=s.classStateByPlayerId.ninja.className='Juggler';
  // Neutral opponents keep these exchange fixtures independent of Sanctuary payments.
  s.players[1].trainerClass=s.classStateByPlayerId.aroma.className='Blackbelt';
  s.players[2].trainerClass=s.classStateByPlayerId.third.className='Guitarist';
  g.members=[{userId:'host',role:'owner'}];
  s.currentPhase=s.phase='battle';
  s.phaseState['Kanto:G3']={currentPhase:'battle',flowState:'sabotage',battlePhase:{substep:'sabotage'}};
  s.interactionEvents=[];g.activity=[];
  for(const p of s.players){
    p.siteUserId=p.id+'-user';
    g.members.push({userId:p.siteUserId,role:'player'});
    for(const slot of s.battleTeams['Kanto:G3'][p.id].lockedSlots){
      const set=slot.setSnapshot;
      if(set.item){
        set.itemInventoryItemId='private-'+slot.pokemonRecordId;
        p.inventory.push({id:set.itemInventoryItemId,type:'ITEM',name:set.item});
      }
    }
  }
  return g;
};

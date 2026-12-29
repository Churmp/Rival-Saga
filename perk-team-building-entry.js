'use strict';
const equal=require('node:util').isDeepStrictEqual;
const perks=require('./perk-runtime');

function prepare(previous,incoming) {
  const key=incoming.series+':G'+incoming.gym;
  const old=previous?.phaseState || {},next=incoming.phaseState || {};
  const entering=previous && previous.series===incoming.series && previous.gym===incoming.gym
    && (old[key]?.currentPhase || previous.currentPhase)==='action' && next[key]?.currentPhase==='battle';
  for(const gym of new Set([...Object.keys(old),...Object.keys(next)])){
    const before=old[gym]?.teamBuildingTotals,submitted=next[gym]?.teamBuildingTotals;
    if(entering && gym===key && !before){
      const expected=perks.teamBuildingTotals(previous);
      if(submitted && !equal(submitted,expected))throw Error('Team Building entry totals changed. Reload before starting Battle.');
      next[key].teamBuildingTotals=expected;
    }else if(!equal(before,submitted)){
      throw Error('Team Building entry totals belong to the phase transition.');
    }
  }
}
module.exports={prepare};

'use strict';
(function(root){
  const carryoverLimit=3;
  function battleBoxCapacity(seriesIndex){return 8+3*seriesIndex;}
  function candidates(state,playerId){
    const loans=new Set((state.rosterLoans||[]).filter(loan=>loan.status==='active').map(loan=>loan.pokemonId));
    return (state.pokemonRecords||[]).filter(p=>p.trainerId===playerId&&(p.rosterType||'Active')==='Active'&&
      !['Released','Removed'].includes(p.status)&&!p.rental&&!loans.has(p.id));
  }
  const required=records=>Math.min(carryoverLimit,records.length);
  function valid(records,ids){
    const available=new Set(records.map(p=>p.id));
    return Array.isArray(ids)&&ids.length<=required(records)&&new Set(ids).size===ids.length&&ids.every(id=>available.has(id));
  }
  const rules={carryoverLimit,battleBoxCapacity,candidates,required,valid};
  if(typeof module==='object'&&module.exports)module.exports=rules;
  else root.SagaSeriesCarryover=rules;
})(globalThis);

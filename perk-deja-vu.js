(function(root){
  'use strict';
  function candidates(residents,owned,key) {
    return residents.filter(r=>Number(r.encounterWeight ?? 1)>0 &&
      ![r.speciesId,r.displayName].some(n=>owned.has(key(n))));
  }
  // A hazard ends the reveal before another random result or a choice is generated.
  function rollPair(pool,draw,firstPool=pool){
    const options=[];
    let remaining=firstPool;
    while(remaining.length && options.length<2){
      const selected=draw(remaining,options.length);
      if(selected.kind==='infestation')return {hazard:selected};
      const resident=remaining.find(row=>row.residentId===selected.id);
      if(!resident)throw Error('The selected Route resident is unavailable.');
      options.push({residentId:resident.residentId,displayName:resident.displayName});
      remaining=pool.filter(row=>!options.some(option=>option.residentId===row.residentId));
    }
    return {options};
  }
  const api={candidates,rollPair};
  if(typeof module==='object' && module.exports)module.exports=api;else root.SagaDejaVu=api;
})(globalThis);

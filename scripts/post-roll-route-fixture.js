'use strict';
module.exports=function fixture(){
 const residents=['Pikachu','Abra','Eevee'].map(name=>({residentId:name,speciesId:name.toLowerCase(),displayName:name,permanent:true,encounterWeight:1,battleTier:{id:'lc'},routeId:'route-1'}));
 const result={resultId:'result',playerId:'a',opportunityId:'op',routeId:'route-1',routeNumber:1,status:'unresolved',currentRevision:1,revisions:[{...residents[0],revisionNumber:1}],publicDiscoveryEvents:[]};
 return {state:{series:'Kanto',gym:1,currentPhase:'action',players:[{id:'a',inventory:[{id:'token'}]},{id:'b',inventory:[]}],pokemonRecords:[],
  v2:{actionPhaseBySeriesId:{Kanto:{actions:[{actionId:'action',playerId:'a',gym:1,resultId:'result'}]}},routeEncounterBySeriesId:{Kanto:{seriesId:'Kanto',revision:1,counters:{},routes:[{routeId:'route-1',routeNumber:1,residents,pendingEncounterOpportunities:[{opportunityId:'op',playerId:'a',status:'consumed',temporaryResidents:[]}],encounterResults:[result],publicDiscoveryResidentIds:['Pikachu'],suppressions:[]}]}}}}};
}

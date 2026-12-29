"use strict";
const waterIce=r=>(r?.types||[]).some(t=>['Water','Ice'].includes(t));
const fisherman=(state,p)=>{
 const source=require('./class-ability-source').forAbility(state,p?.id,'fisherman.chosen-catch');
 return source?.record&&source.instanceId?source:null;
};
function active(state,p){return Boolean(fisherman(state,p));}
function options(state,route,p){
 if(!active(state,p))return [];
 const known=new Set(require('./class-route-vision').known(state,route,p.id));
 return (route.residents||[]).filter(r=>r.permanent!==false&&waterIce(r)&&known.has(r.residentId));
}
function declare(state,route,op,p,id){
 const resident=options(state,route,p).find(r=>r.residentId===id);if(!resident)throw Error('Choose a known permanent Water- or Ice-type resident on this Route.');
 const source=fisherman(state,p);
 op.chosenCatch={residentId:id,classInstanceId:source.instanceId,className:source.className};
}
function acquisition(state,route,result,p){
 const op=route.pendingEncounterOpportunities.find(o=>o.opportunityId===result.opportunityId),declaration=op?.chosenCatch;
 const rolled=result.revisions.find(r=>r.revisionNumber===result.currentRevision);
 const source=fisherman(state,p);
 if(!source||!declaration||declaration.classInstanceId!==source.instanceId||!waterIce(rolled))throw Error('This encounter does not qualify for the declared Chosen Catch.');
 const resident=options(state,route,p).find(r=>r.residentId===declaration.residentId);if(!resident)throw Error('The declared resident is no longer available.');
 return {...rolled,...structuredClone(resident),permanentResident:true,reason:'chosen-catch',revisionNumber:rolled.revisionNumber};
}
module.exports={active,options,declare,acquisition};

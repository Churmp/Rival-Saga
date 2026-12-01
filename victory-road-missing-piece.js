'use strict';
const pokemon=require('./victory-road-pokemon');
const supported=r=>r?.gateId==='discovery'&&r.sliceId==='missing-piece';
function pool(state,roll){return pokemon.pool(state,{...roll,sliceId:'rare-sighting'},{excludeOwned:false});}
function grant(state,roll,choices,now){
 const available=pool(state,roll);
 return pokemon.grant(state,{...roll,pokemonBatch:{tier:available.tier,options:available.options},pokemonAcceptedAt:now},choices,now);
}
module.exports={supported,pool,grant};

'use strict';
const identity=require('./pokemon-identity');
const key=name=>identity.getPokemonIndexKey(name||'');
function active(state,playerId){return (state.pokemonRecords||[]).filter(p=>p.trainerId===playerId&&p.status==='Active'&&(!p.rosterType||p.rosterType==='Active')&&!p.rental);}
function species(p){return p.currentSpecies||p.name||p.displayName||p.speciesId;}
function owned(state,playerId){return active(state,playerId).map(species);}
function filter(pool,state,playerId){const excluded=new Set(owned(state,playerId).map(key));return pool.filter(p=>!excluded.has(key(p.displayName||p.name||p.speciesId)));}
module.exports={active,species,owned,filter,key};

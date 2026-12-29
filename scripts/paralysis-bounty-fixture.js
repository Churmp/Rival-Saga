'use strict';
module.exports=function(secondary=false){
 const g=require('./blackbelt-training-fixture').fixture();
 g.state.players[0].trainerClass=secondary?'Sage':'Engineer';g.state.players[0].trainerClassInstanceId='electric';
 g.state.classStateByPlayerId={a:{className:g.state.players[0].trainerClass,instanceId:'electric'}};
 if(secondary)require('./double-major-test-fixture')(g.state,'a','Engineer');
 return g;
};

module.exports.rookieDeclaration=function(){
 const game=module.exports(),s=game.state;
 s.players[1].inventory=[{id:'copy',type:'ITEM',name:'Leftovers'}];
 s.pokemonRecords.push({...structuredClone(s.pokemonRecords.find(p=>p.id==='rival')),id:'alternate',name:'Abra'});
 const start=require('../class-fully-paralyzed-command').execute(game,'owner',{playerId:'a',expectedVersion:game.version,
   requestId:'owner-choice',selections:[{playerId:'b',resources:{pokemon:'rival',item:'copy'}}]});
 if(!start.ok)throw Error(start.error);
 return start.game;
};

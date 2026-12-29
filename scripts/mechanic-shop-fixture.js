'use strict';
module.exports=function(secondary=false){
 const game=require('./class-elemental-fixture')('Mechanic',1,secondary),s=game.state;
 s.currentPhase=s.phase='shop';s.phaseState['Kanto:G3']={currentPhase:'shop'};
 s.players[0].shopLevels={items:0,tms:0,tokens:0};
 return game;
};

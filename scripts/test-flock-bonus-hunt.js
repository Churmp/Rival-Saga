'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const api=require('../game-corner-commands'),undo=require('../undo-commands');
function fixture(){
 const g=require('./fighting-draw-producer-fixture')('hunt');
 g.state.players[0].trainerClass='Birdkeeper';g.state.classStateByPlayerId.a.className='Birdkeeper';
 const offer=g.state.actionServiceSessions[0].hunt.offers[0];
 const flying=require('../token-roulette-commands').huntCandidates(g.state,'a').find(p=>p.name==='Articuno');
 assert.ok(flying);Object.assign(offer,{label:flying.name,pokemon:flying});
 return g;
}
module.exports=fixture;
if(require.main===module)test('Legendary Hunt Flock Bonus spends one allowance, keeps package training on its Legendary, retries and undoes exactly',()=>{
 const g=fixture(),c={command:'hunt-claim',offerIndex:0,playerId:'a',useFlockBonus:true,requestId:'claim',expectedVersion:g.version};
 const run=(game,body=c,user='alice')=>api.execute(game,user,body,'now');
 assert.equal(run(g,c,'host').status,403);
 assert.equal(run(g,{...c,useFlockBonus:false}).game.state.pokemonRecords.length,1);
 const used=structuredClone(g);used.flockBonusUses={'["Kanto",3,"a"]':'earlier-route'};assert.equal(run(used).ok,false);
 const got=run(g);assert.ok(got.ok,got.error);const saved=JSON.parse(JSON.stringify(got.game));
 assert.equal(run(saved).duplicate,true);assert.equal(run(saved,{...c,useFlockBonus:false}).status,409);
 const [legendary,bonus]=saved.state.pokemonRecords;assert.equal(legendary.name,'Articuno');assert.equal(legendary.effectBuffs.length,2);assert.equal(bonus.effectBuffs.length,0);
 const d=saved.undoFoundation.decisions.at(-1),u={command:'undo',decisionId:d.id,expectedVersion:saved.version,requestId:'undo'};
 const changed=structuredClone(saved);changed.state.teambuilder={slots:[bonus.id]};assert.equal(undo.execute(changed,'host',u,'later').ok,false);
 const undone=undo.execute(saved,'host',u,'later');assert.ok(undone.ok,undone.error);
 assert.deepEqual(undone.game.state.players,g.state.players);assert.deepEqual(undone.game.state.pokemonRecords,[]);
 const replay=run(undone.game,{...c,requestId:'again',expectedVersion:undone.game.version});assert.ok(replay.ok,replay.error);assert.equal(replay.game.state.pokemonRecords[1].name,bonus.name);
});

'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const timing=require('../provisional-declaration-runtime'),perks=require('../perk-runtime'),undo=require('../undo-commands');
for(const [location,name,commands] of [['pokemon-center','Team Medic',require('../pokemon-center-commands')],['graveyard','Graveyard Pass',require('../graveyard-commands')],['ranger-base','Ranger Pass',require('../ranger-commands')]]){
  test(name+' covers one reserved visit, ignores an unaffected Payday holder, and restores the final use on host undo',()=>{
    const id=name.toLowerCase().replace(' ','-'),player={id:'a',name:'Trainer',siteUserId:'actor',perks:[{perkName:name,usesRemaining:1}],balance:999};
    const g={version:1,members:[{userId:'host',role:'owner'},{userId:'actor',role:'player'}],state:{series:'Kanto',gym:3,currentPhase:'action',phaseState:{},players:[player,{id:'b',balance:0}],log:[],actionServiceSessions:[]}};
    const s=g.state,gym=timing.actionGymState(s,{create:true});gym.turnOrderPlayerIds=['a'];
    timing.reserveDestination(s,{playerId:'a',locationId:location,serviceId:location+'-visit',actionNumber:1,requestId:'reserve'},'now');
    s.lingeringStatuses=[{id:'fee',type:'payday',targetPlayerId:'b',status:'active',series:'Kanto',gym:3}];
    if(location==='pokemon-center'){
      player.perks.push('Full Service');
      s.gymResults=[{series:'Kanto',gym:2,placements:[{playerId:'a',record:'0-4'}]}];
      s.lingeringStatuses.push({id:'curse',isCurse:true,status:'removed',series:'Kanto',gym:2,targetPlayerId:'a'});
    }
    const passId=perks.facilityPasses(s,'a',location)[0].id,c={command:'start',playerId:'a',passId,requestId:'open',expectedVersion:1};
    assert.equal(commands.execute(g,'host',c,'now').status,403);
    assert.equal(commands.execute(g,'actor',c,'now').ok,true);assert.equal(s.perkSystem,undefined);
    player.balance=1000;
    assert.equal(commands.execute(g,'actor',{...c,passId:'wrong'},'now').status,409);
    const r=commands.execute(g,'actor',c,'now');assert.equal(r.ok,true,r.error);
    const saved=JSON.parse(JSON.stringify(r.game)),state=saved.state,session=(location==='pokemon-center'?state.pokemonCenterSessions:state.actionServiceSessions)[0],decision=saved.undoFoundation.decisions.at(-1);
    if(location==='pokemon-center'){
      assert.equal(session.fullService,true);assert.equal(session.carePackageLevel,1);
      assert.equal(state.players[0].momentum,1);assert.equal(state.players[0].pokemonCenterCredit,2500);
      const forged=structuredClone(state);delete forged.pokemonCenterSessions[0].passAssignmentId;
      assert.ok(commands.snapshotConflict(saved,forged));
    }
    assert.equal(session.passAssignmentId,passId);assert.equal(timing.actionGymState(state).playerVisits.a[0].actionCost,0);
    assert.deepEqual(state.players.map(p=>p.balance),[1000,0]);assert.equal(state.perkSystem.assignments[0].status,'consumed');
    assert.equal(commands.execute(saved,'actor',c,'now').duplicate,true);assert.equal(commands.execute(saved,'actor',{...c,passId:undefined},'now').status,409);
    const reverse=game=>undo.execute(game,'host',{command:'undo',decisionId:decision.id,requestId:'undo',expectedVersion:game.version},'later');
    const conflict=structuredClone(saved);conflict.state.players[1].perks=[name];assert.match(reverse(conflict).error,/ownership/i);
    const corrected=reverse(saved);assert.equal(corrected.ok,true,corrected.error);
    assert.deepEqual(corrected.game.state.players,s.players);assert.equal(corrected.game.state.actionServiceSessions.length,0);
    assert.deepEqual(corrected.game.state.perkSystem.assignments,[]);assert.equal(perks.facilityPasses(corrected.game.state,'a',location)[0].usesRemaining,1);
    const cold=structuredClone(g);require('../token-control-effects').resolveColdWave(cold.state,{targetPlayerId:'a',choiceKind:'perks',sourceEffectId:'cold'},{series:'Kanto',gym:3});
    assert.equal(commands.execute(cold,'actor',c,'now').status,409);
    const ordinary=commands.execute(cold,'actor',{...c,passId:undefined},'now');assert.equal(ordinary.ok,true,ordinary.error);
    assert.equal(timing.actionGymState(ordinary.game.state).playerVisits.a[0].actionCost,1);
  });
}

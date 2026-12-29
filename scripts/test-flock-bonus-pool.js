'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const forms=require('../team-form-rules');
const typed=require('../class-typed-acquisition-pool');

test('Flock Bonus draws obtainable Flying types at or below each Gym cap, respecting ownership and tier overrides',()=>{
  const state=require('./premium-route-fixture')().state;
  for(let gym=1;gym<=9;gym++){
    state.gym=gym;
    const cap=forms.tierIndex(forms.gymNaturalTier(state));
    const candidates=typed.pool(state,'a','Flying');
    assert.ok(candidates.length);
    for(const candidate of candidates){
      assert.ok(require('pokemon-showdown').Dex.species.get(candidate.name).types.includes('Flying'));
      assert.ok(forms.tierIndex(candidate.tier)<=cap);
      assert.equal(require('../pokemon-acquisition-rules').isBattleOnly(candidate.name),false);
    }
  }
  state.gym=1;
  const [owned,raised]=typed.pool(state,'a','Flying');
  state.pokemonRecords.push({id:'owned',name:owned.name,trainerId:'a',status:'Active',rosterType:'Active'});
  state.pokemonTierOverrides={[raised.id]:{balanceTier:'master-elite'}};
  const remaining=typed.pool(state,'a','Flying');
  assert.ok(!remaining.some(candidate=>candidate.id===owned.id||candidate.id===raised.id));
});
test('Birdkeeper Route acquisition is optional, owner-only, once per Gym, and reversible with the same reward on replay',()=>{
  const game=require('./premium-route-fixture')(),state=game.state;
  state.players[0].trainerClass='Birdkeeper';
  state.classStateByPlayerId={a:{className:'Birdkeeper',instanceId:'keeper'}};
  Object.assign(state.v2.routeEncounterBySeriesId.Kanto.routes[0].residents[0],
    {residentId:'pidgey',speciesId:'pidgey',displayName:'Pidgey',types:['Normal','Flying']});
  const api=require('../route-action-commands');
  function run(g,c){const result=api.execute(g,'alice',{playerId:'a',requestId:c.command,expectedVersion:g.version,...c},'now');assert.ok(result.ok,result.error);return result.game;}
  let g=run(game,{command:'explore',routeNumber:1});
  const route=g.state.v2.routeEncounterBySeriesId.Kanto.routes[0];
  if(!route.encounterResults.some(r=>r.status==='unresolved'))g=run(g,{command:'draw',opportunityId:route.pendingEncounterOpportunities.at(-1).opportunityId});
  const actionId=g.state.v2.actionPhaseBySeriesId.Kanto.actions.at(-1).actionId;
  const c={command:'acquire',actionId,playerId:'a',requestId:'accept',expectedVersion:g.version,useFlockBonus:true};
  assert.equal(api.execute(g,'host',c,'now').status,403);
  assert.equal(run(g,{command:'acquire',actionId}).state.pokemonRecords.length,1);
  const used=structuredClone(g);used.flockBonusUses={};
  used.flockBonusUses[JSON.stringify([used.state.series,Number(used.state.gym),'a'])]='prior';
  assert.equal(api.execute(used,'alice',c,'now').ok,false);
  const claimed=JSON.parse(JSON.stringify(run(g,c)));
  assert.equal(api.execute(claimed,'alice',c,'later').duplicate,true);
  const d=claimed.undoFoundation.decisions.at(-1),bonus=d.flockBonus.pokemon;
  assert.ok(typed.matchesType(bonus.name,'Flying'));
  assert.equal(claimed.state.pokemonRecords.length,2);
  const undone=require('../undo-commands').execute(claimed,'host',{command:'undo',decisionId:d.id,requestId:'undo',expectedVersion:claimed.version},'later');
  assert.ok(undone.ok,undone.error);
  assert.equal(undone.game.state.pokemonRecords.length,0);
  const again=run(undone.game,{command:'acquire',actionId,useFlockBonus:true,requestId:'again'});
  assert.equal(again.undoFoundation.decisions.at(-1).flockBonus.pokemon.name,bonus.name);
});

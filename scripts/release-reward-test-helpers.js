'use strict';
const assert=require('node:assert/strict');
const recovery=require('../perk-vulture');
const undo=require('../undo-commands');

function addClaimant(game){
  game.state.players.push({id:'claimant',name:'Casey',siteUserId:'casey',balance:2000,inventory:[],perks:['Vulture'],trainerClass:'Professor'});
  (game.members||=[]).push({userId:'casey',role:'player'});
}

function checkClaim(game,pokemonId,command,undoSource){
  const reload=value=>JSON.parse(JSON.stringify(value));
  let current=reload(game);
  const event=current.state.interactionEvents.find(e=>e.sourceType==='vulture-choice'&&e.status==='open');
  assert.deepEqual(event?.payload.releasedIds,[pokemonId]);
  const pokemon=current.state.pokemonRecords.find(p=>p.id===pokemonId),ownerId=pokemon.trainerId;
  const owner=state=>state.players.find(p=>p.id===ownerId);
  const answer=(playerId,userId,action,targetId)=>{
    const input={activityId:event.id,command:action,playerId,pokemonId:targetId,expectedVersion:current.version,requestId:action};
    const result=recovery.execute(current,userId,input,'later');assert.ok(result.ok,result.error);
    current=reload(result.game);assert.ok(recovery.execute(current,userId,input,'retry').duplicate);
  };
  answer('claimant','casey',command,pokemonId);
  if(command==='professor')answer(ownerId,owner(current.state).siteUserId,'allow-professor');
  assert.equal(current.state.interactionEvents.find(e=>e.id===event.id).status,'resolved');
  assert.equal(current.state.pokemonRecords.filter(p=>p.id===pokemonId).length,1);
  assert.equal(current.state.pokemonRecords.find(p=>p.id===pokemonId).trainerId,'claimant');
  assert.deepEqual(current.state.pokemonRecords.filter(p=>p.id!==pokemonId),reload(game.state.pokemonRecords.filter(p=>p.id!==pokemonId)));
  assert.deepEqual(owner(current.state).inventory,owner(game.state).inventory);
  assert.equal(owner(current.state).balance,owner(game.state).balance);
  assert.equal(current.state.players.find(p=>p.id==='claimant').balance,command==='claim'?0:2000);
  assert.equal(undoSource(current).ok,false);
  for(const d of current.undoFoundation.decisions.filter(d=>d.type==='undoVulture'&&d.after.id===event.id).reverse()){
    const result=undo.execute(current,'host',{command:'undo',decisionId:d.id,requestId:'undo-'+d.id,expectedVersion:current.version},'later');
    assert.ok(result.ok,result.error);current=reload(result.game);
  }
  const reset=undoSource(current);assert.ok(reset.ok,reset.error||reset.reason);
  assert.equal(reset.game.state.pokemonRecords.find(p=>p.id===pokemonId).trainerId,ownerId);
  assert.equal(reset.game.state.pokemonRecords.find(p=>p.id===pokemonId).status,'Active');
  assert.ok(!reset.game.state.interactionEvents?.some(e=>e.id===event.id));
  assert.ok(!reset.game.activity?.some(e=>e.id===event.id));
}
function correctDecision(game,id){
  return undo.execute(game,'host',{command:'undo',decisionId:id,requestId:'undo-source',expectedVersion:game.version},'later');
}
module.exports={addClaimant,checkClaim,correctDecision};

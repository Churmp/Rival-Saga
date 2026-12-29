'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {undeclaredFixture,passAll}=require('./referee-response-fixture');
const perk=require('../perk-overextension'),progress=require('../perk-runtime').overextensionProgress;
const guard=require('../referee-save-guard'),priority=require('../referee-priority');
const reload=g=>JSON.parse(JSON.stringify(g));
function ok(result){assert.ok(result.ok,result.error);return reload(result.game);}
function fixture(){
  const g=undeclaredFixture(),s=g.state;
  g.members=[{userId:'host',role:'owner'}];g.ownerId='host';
  for(const player of s.players){player.inventory=[];player.perks=['Overextension'];}
  s.pokemonRecords.push({...s.pokemonRecords[0],id:'same-owner'},{...s.pokemonRecords[0],id:'spillover',trainerId:'c'});
  return g;
}
function count(s,id,actorPlayerId,payload){
  const e={id,actorPlayerId,series:s.series,gym:s.gym,status:'resolved',payload,sourceType:'token-use'};
  perk.confirm(s,e);
  s.interactionEvents.push(e);
  return e;
}
test('One direct count per declaration, frozen before redirects, no species spillover or self targets',()=>{
  const s=fixture().state;
  const first=count(s,'first','a',{tokenId:'haze-curse',targetPokemonIds:['abra','same-owner']});
  first.payload.targetPokemonIds=['spillover'];
  perk.confirm(s,first);
  count(s,'all','a',{tokenId:'purge-curse',targetType:'table'});
  count(s,'species','a',{tokenId:'restrict-token',targetType:'pokemon',targetText:'Abra'});
  count(s,'self','b',{tokenId:'rare-candy',targetPokemonId:'abra'});
  count(s,'fake','a',{tokenId:'rare-candy',targetPokemonIds:['abra'],targetPokemonId:'invalid'});
  count(s,'return','a',{...first.payload,teleportReturn:true});
  assert.deepEqual(progress(s,'b'),{count:1,awarded:false});
  assert.equal(progress(s,'c').count,0);
  count(s,'multi','a',{tokenId:'incinerate',resourceSelections:[{playerId:'b'},{playerId:'c'}]});
  const third=count(s,'three','c',{targetType:'player',targetPlayerId:'b'});
  assert.equal(progress(s,'c').count,1);
  assert.match(perk.finish(s,third,'now'),/Immunity/);
  assert.equal(perk.finish(s,third,'again'),'');
  assert.equal(count(s,'four','a',{targetType:'player',targetPlayerId:'b'}).payload.overextension,undefined);
  s.players[1].perks=[];
  s.gym++;
  assert.deepEqual(progress(s,'b'),{count:0,awarded:false});
  assert.equal(s.players[1].inventory.length,1);
  assert.equal(count(s,'next','a',{targetType:'player',targetPlayerId:'b'}).payload.overextension,undefined);
});
test('third declaration counts after Immunity negates it, retry, ordinary saves and correction preserve inventory',()=>{
  let g=fixture();
  const s=g.state,e=s.interactionEvents[0];
  for(const id of ['one','two'])count(s,id,'c',{tokenId:'rare-candy',targetPokemonId:'abra'});
  Object.assign(e.payload,{targetPokemonId:'abra',targetPlayerId:'b',tokenId:'common-candy',tokenName:'Common Candy'});
  const spent=s.tokenConsumptions[0];
  Object.assign(spent,{tokenName:'Common Candy',tokenDefinitionId:'common-candy'});
  Object.assign(spent.inventoryItem,{name:'Common Candy',tokenDefinitionId:'common-candy'});
  perk.confirm(s,e);
  g.activity=structuredClone(s.interactionEvents);
  s.players[1].inventory.push({id:'old',type:'TOKEN',name:'Immunity',tokenDefinitionId:'immunity'});
  g=ok(require('../referee-response-command').apply(g,{playerId:'b',requestId:'immune',inventoryRecordId:'old',
    promptId:'event:root',activityId:'root',expectedVersion:g.version}));
  assert.deepEqual(progress(g.state,'b'),{count:3,awarded:false});
  assert.deepEqual(g.state.players[1].inventory,[]);
  g=passAll(g);
  const step=priority.currentInteractionPromptStep(g.state.interactionEvents[0]);
  const request={promptId:step.id,activityId:'root',playerId:step.actorPlayerId,requestId:'resolve',expectedVersion:g.version};
  const api=require('../referee-response-resolution');
  g=ok(api.apply(g,request));
  assert.equal(g.state.interactionEvents[0].resolution,'negated');
  assert.equal(g.state.players[1].inventory.length,1);
  assert.equal(g.state.players[1].inventory[0].tokenDefinitionId,'immunity');
  assert.ok(g.state.log[0].summary.includes('Overextension'));
  assert.ok(api.apply(g,request).duplicate);
  const forged=reload(g.state);
  forged.players[1].inventory=[];
  assert.ok(guard.snapshotConflict(g,forged));
  forged.interactionEvents[0].payload.overextension=[];
  assert.match(guard.snapshotConflict(g,forged),/Overextension/);
  g=ok(require('../undo-commands').execute(g,'host',{command:'undo',decisionId:g.undoFoundation.decisions.at(-1).id,
    requestId:'undo',expectedVersion:g.version},'later'));
  assert.deepEqual(progress(g.state,'b'),{count:3,awarded:false});
  assert.deepEqual(g.state.players[1].inventory,[]);
});

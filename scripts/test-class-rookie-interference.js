'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {passAll}=require('./referee-response-fixture');
const policy=require('../class-rookie-interference'),rookie=require('../class-rookie-response');
const declare=require('../referee-response-command'),resolve=require('../referee-response-resolution'),root=require('../referee-resolution-command');
const fixture=require('./rookie-interference-fixture');
test('leader immunity follows current Series standings; ties confer no immunity; own beneficial development remains legal',()=>{
 const g=fixture(),s=g.state;
 assert.ok(policy.reason(s,'b','a'));assert.equal(policy.reason(s,'a','b'),'');
 s.players[1].seriesPerformance[0].sagaPoints=4;assert.equal(policy.reason(s,'b','a'),'');
 s.players[1].seriesPerformance[0].sagaPoints=5;assert.equal(policy.reason(s,'b','b',true),'');assert.ok(policy.reason(s,'b','b'));
 const command={actorPlayerId:'b',targetPokemonId:'other-b',isVirtualActivation:true};
 const controller=require('../token-control-controller');
 assert.equal(controller.validateDeclaration(s,{...command,tokenId:'rare-candy'}).ok,true);
 assert.match(controller.validateDeclaration(s,{...command,tokenId:'common-candy'}).reason,/Rookie Interference/);
});
for(const token of ['knock-off-curse','steal-token','wicked-blow','common-candy','clear-smog','devolve-token','iron-ball-curse','haze-curse'])for(const ability of ['rookie-interference','hot-potato']){
 test('Dirty Tricks '+token+' redirects one slot with '+ability+' and restores it on undo',()=>{
  const g=require('./hot-potato-fixture')(token),s=g.state,e=s.interactionEvents[0];
  if(ability==='rookie-interference')s.players[1].trainerClass=s.classStateByPlayerId.b.className='Youngster';
  Object.assign(e.payload,{dirtyTricks:true,targetPokemonIds:['abra','other-b'],targetPlayerIds:['b','b']});
  if(token==='knock-off-curse'){
    Object.assign(e.payload,{choiceKind:'item',moveName:'Leftovers',secondGuess:{choiceKind:'item',moveName:'Choice Scarf'}});
    const builds=s.teambuilder={activeBuildByPlayerId:{},buildsByPlayerId:{}};
    for(const p of s.players){
      const slots=s.pokemonRecords.filter(m=>m.trainerId===p.id).map(m=>{
        const id='held-'+m.id;
        const item=m.id==='other-b'?'Choice Scarf':'Leftovers';
        (p.inventory||=[]).push({id,type:'ITEM',name:item});
        return {pokemonRecordId:m.id,item,itemInventoryItemId:id};
      });
      builds.activeBuildByPlayerId[p.id]='draft';
      builds.buildsByPlayerId[p.id]=[{id:'draft',slots}];
    }
  }
  if(token==='wicked-blow'){
    for(const p of s.pokemonRecords)p.name=p.id==='abra'?'Charizard':'Blastoise';
    g.latestCompletedBattleTargets={series:'Kanto',gym:1,previewRequestId:'prior',pokemonIds:s.pokemonRecords.map(p=>p.id)};
    require('../wicked-blow-runtime').bind(g,e);
  }
  const species=require('../token-effect-contract').definitionFor(token).applicationScope==='globalSpecies';
  if(species){
    const names={abra:'Gabite','other-b':'Garchomp','other-c':'Kadabra','other-a':'Alakazam'};
    for(const p of s.pokemonRecords)p.name=names[p.id];
    if(token==='haze-curse')e.payload.targetPokemonIds.push('other-a');
    e.payload.selectedRosterInstanceIds=[...e.payload.targetPokemonIds];
    e.payload.selectedSpeciesNames=e.payload.targetPokemonIds.map(id=>names[id]);
    e.payload.speciesName='Gabite';
  }
  for(const p of s.pokemonRecords)p.effectBuffs=[{id:'buff-'+p.id,type:'levelBonus',amount:2,clearable:true,status:'active'}];
  const command={requestId:'redirect',activityId:'root',promptId:'event:root',playerId:'b',classAbility:ability,
    originalId:'abra',replacementId:'other-c',expectedVersion:g.version};
  assert.equal(declare.apply(g,{...command,replacementId:'other-b'}).ok,false);
  const picked=declare.apply(g,command);assert.ok(picked.ok,picked.error);
  const ready=passAll(JSON.parse(JSON.stringify(picked.game)));
  const redirected=resolve.apply(ready,{requestId:'resolve',activityId:'root',promptId:picked.response.promptStepId,playerId:'b',expectedVersion:ready.version});
  assert.ok(redirected.ok,redirected.error);
  const event=redirected.game.state.interactionEvents[0];
  const remaining=token==='haze-curse'?['other-a']:[];
  assert.deepEqual(event.payload.targetPokemonIds,['other-c','other-b',...remaining]);
  assert.deepEqual(event.payload.targetPlayerIds,['c','b',...remaining.map(()=>'a')]);
  if(species)assert.equal(event.payload.selectedSpeciesNames[0],'Kadabra');
  const pending=passAll(redirected.game);
  const result=root.apply(pending,{requestId:'apply',activityId:'root',promptId:'event:root',playerId:'a',expectedVersion:pending.version});
  assert.ok(result.ok,result.error);
  if(species){
    assert.equal(result.resolution.result,'resolved',result.resolution.reason);
    assert.ok(!result.game.state.pokemonRecords.find(p=>p.id==='abra').temporarySpeciesOverlay);
  }else assert.deepEqual(result.resolution.appliedPokemonIds,['other-c','other-b']);
  const undo=require('../referee-resolution-undo'),decision=result.game.undoFoundation.decisions.at(-1);
  assert.equal(undo.reason(result.game,decision),'');
  undo.reverse(result.game,decision);
  assert.deepEqual(result.game.state.pokemonRecords,s.pokemonRecords);
  const correction=redirected.game.undoFoundation.decisions.at(-1);
  assert.equal(undo.reason(redirected.game,correction),'');
  undo.reverse(redirected.game,correction);
  assert.deepEqual(redirected.game.state.interactionEvents[0].payload.targetPokemonIds,['abra','other-b',...remaining]);
 });
}
test('Rookie redirects another player’s Candy during priority, preserves its source and resolves once after reload',()=>{
 const g=fixture(),e=g.state.interactionEvents[0],opt=rookie.offer(g,e,'b');assert.ok(opt);
 assert.deepEqual(opt.options.map(t=>t.id).sort(),['other-b','other-c']);
 const command={requestId:'redirect',activityId:'root',promptId:'event:root',playerId:'b',classAbility:'rookie-interference',replacementId:'other-c',expectedVersion:g.version};
 assert.equal(declare.apply(g,{...command,replacementId:'other-a'}).ok,false);
 const chosen=declare.apply(g,command);assert.ok(chosen.ok,chosen.error);assert.equal(declare.apply(chosen.game,command).duplicate,true);
 const pending=passAll(JSON.parse(JSON.stringify(chosen.game)));
 const r=resolve.apply(pending,{requestId:'resolve',activityId:'root',promptId:chosen.response.promptStepId,playerId:'b',expectedVersion:pending.version});
 assert.ok(r.ok,r.error);const event=r.game.state.interactionEvents[0];assert.equal(event.payload.targetPokemonId,'other-c');assert.equal(event.actorPlayerId,'a');
 const ready=passAll(r.game),out=root.apply(ready,{requestId:'root-apply',activityId:'root',promptId:'event:root',playerId:'a',expectedVersion:ready.version});
 assert.ok(out.ok,out.error);assert.equal(out.game.state.pokemonRecords.find(p=>p.id==='other-c').effectBuffs.at(-1).amount,-1);
});
test('first place defenses precede optional resources and Substitute, and leave a species-wide Ban intact',()=>{
 const g=fixture(),s=g.state,defense=require('../universal-defense');
 const threats=[{pokemonId:'other-a',trainerId:'a'},{pokemonId:'other-c',trainerId:'c'}];
 const input={effect:{effectType:'revenge',sourceEffectId:'effect',sourcePlayerId:'b'},threats,insuranceEligible:true};
 const result=defense.resolve(s,input);
 assert.deepEqual(result.remaining,[threats[1]]);assert.deepEqual(result.excludedRosterInstanceIds,['other-a']);assert.deepEqual(result.consumedStatusIds,[]);
 assert.deepEqual(defense.resolve(s,{...input,effect:{...input.effect,effectType:'ban'}}).remaining,threats);
 assert.deepEqual(defense.resolve(s,{...input,effect:{...input.effect,effectType:'purge-curse'}}).remaining,threats);
});
test('Immunity negates the redirect, leaves the original target intact, and undoing the declaration restores the Gym use',()=>{
 const g=fixture(),cmd={requestId:'rookie',activityId:'root',promptId:'event:root',playerId:'b',classAbility:'rookie-interference',replacementId:'other-c',expectedVersion:g.version};
 const chosen=declare.apply(g,cmd),undo=require('../referee-resolution-undo');
 assert.ok(chosen.ok,chosen.error);
 const restored=structuredClone(chosen.game),d=restored.undoFoundation.decisions.at(-1);
 assert.equal(undo.reason(restored,d),'');undo.reverse(restored,d,'later');
 assert.ok(rookie.offer(restored,restored.state.interactionEvents[0],'b'));
 const s=chosen.game.state,pr=require('../referee-priority'),e=s.interactionEvents[0],step=pr.currentInteractionPromptStep(e);
 const owner=pr.ensureInteractionPromptPriority(e,step,s).currentPriorityPlayerId;
 s.players.find(p=>p.id===owner).inventory.push({id:'shield',name:'Immunity',type:'TOKEN',tokenDefinitionId:'immunity'});
 const shield=declare.apply(chosen.game,{requestId:'shield',activityId:e.id,promptId:step.id,playerId:owner,inventoryRecordId:'shield',expectedVersion:chosen.game.version});
 assert.ok(shield.ok,shield.error);const ready=passAll(shield.game);
 const settled=resolve.apply(ready,{requestId:'negate',activityId:e.id,promptId:shield.response.promptStepId,playerId:owner,expectedVersion:ready.version});
 assert.ok(settled.ok,settled.error);
 const final=settled.game.state.interactionEvents[0];assert.equal(final.promptResolutions[step.id].status,'negated');assert.equal(final.payload.targetPokemonId,'abra');
 assert.equal(rookie.offer(settled.game,final,'b'),undefined);
});
test('Redirecting only the second Trainer checks the replacement’s Payday before changing the pair',()=>{
 const game=fixture(),s=game.state,event=s.interactionEvents[0],r=s.tokenConsumptions[0];
 s.players.push({id:'d',name:'Fourth',seriesPerformance:[{label:'Kanto',sagaPoints:1}],inventory:[],balance:0});
 s.players[0].balance=2000;
 s.lingeringStatuses=[{id:'fee',type:'payday',status:'active',targetPlayerId:'d',series:'Kanto',gym:1}];
 Object.assign(event.payload,{tokenId:'embargo',dirtyTricks:true,targetPlayerIds:['b','c'],targetPlayerId:'b'});
 delete event.payload.targetPokemonId;
 r.tokenDefinitionId='embargo';
 const original=structuredClone(event),data={};
 rookie.redirect(game,event,{originalId:'c',replacementId:'d'},data);
 assert.deepEqual(event.payload.targetPlayerIds,['b','d']);
 const redirected=require('../payday-costs').redirect(game,event,original,data,{requestId:'fee',promptId:'response:redirect'},'now');
 assert.ok(redirected?.waiting);
 assert.deepEqual(event.payload.targetPlayerIds,['b','c']);
 assert.equal(event.paydayRedirect.amount,1000);
});
for(const token of ['embargo','infestation','cold-wave','rebrand'])test('Dirty Tricks redirects one Trainer before '+token+' resolves',()=>{
 const g=fixture(),s=g.state,e=s.interactionEvents[0],r=s.tokenConsumptions[0];
 const name=require('../token-effect-contract').definitionFor(token).name;
 s.players.push({id:'d',name:'Fourth',trainerClass:'Sage',seriesPerformance:[{label:'Kanto',sagaPoints:1}],inventory:[]});
 s.players.find(p=>p.id==='c').trainerClass='Breeder';
 Object.assign(e.payload,{dirtyTricks:true,tokenId:token,tokenName:name,targetPlayerIds:['b','c'],targetPlayerId:'b',choiceKind:'perks'});
 delete e.payload.targetPokemonId;
 Object.assign(r,{tokenDefinitionId:token,tokenName:name});Object.assign(r.inventoryItem,{tokenDefinitionId:token,name});
 g.refereeDeclarationReceipts={[e.id]:{identity:JSON.stringify([e.id,r.id,e.actorPlayerId])}};
 const o=rookie.offer(g,e,'b');assert.deepEqual(o?.originals.map(p=>p.id),['b','c']);
 const command={requestId:'redirect',activityId:'root',promptId:'event:root',playerId:'b',classAbility:'rookie-interference',
  originalId:'b',replacementId:'d',expectedVersion:g.version};
 assert.equal(declare.apply(g,{...command,replacementId:'c'}).ok,false);
 const chosen=declare.apply(g,command);assert.ok(chosen.ok,chosen.error);
 const ready=passAll(chosen.game);
 const redirected=resolve.apply(ready,{requestId:'resolve',activityId:'root',promptId:chosen.response.promptStepId,playerId:'b',expectedVersion:ready.version});
 assert.ok(redirected.ok,redirected.error);
 const pending=passAll(redirected.game);
 const result=root.apply(pending,{requestId:'apply',activityId:'root',promptId:'event:root',playerId:'a',expectedVersion:pending.version});
 assert.ok(result.ok,result.error);
 assert.deepEqual(result.resolution.affectedPlayerIds,['d','c']);
 const undo=require('../referee-resolution-undo'),decision=redirected.game.undoFoundation.decisions.at(-1);
 assert.equal(undo.reason(redirected.game,decision),'');undo.reverse(redirected.game,decision);
 assert.deepEqual(redirected.game.state.interactionEvents[0].payload.targetPlayerIds,['b','c']);
});
test('redirecting Embargo preserves its Trainer target shape; the leader and original target cannot be selected',()=>{
 const g=fixture(),s=g.state,e=s.interactionEvents[0],r=s.tokenConsumptions[0];
 Object.assign(e.payload,{tokenId:'embargo',tokenName:'Embargo',targetPlayerId:'b'});delete e.payload.targetPokemonId;
 Object.assign(r,{tokenDefinitionId:'embargo',tokenName:'Embargo'});Object.assign(r.inventoryItem,{tokenDefinitionId:'embargo',name:'Embargo'});
 const o=rookie.offer(g,e,'b');assert.deepEqual(o.options.map(t=>t.id),['c']);assert.equal(o.options[0].trainer,true);
 const c={requestId:'redirect',playerId:'b',activityId:e.id,promptId:o.promptId,classAbility:'rookie-interference',replacementId:'c',expectedVersion:g.version};
 assert.equal(declare.apply(g,{...c,expectedVersion:g.version-1}).ok,false);
 const declared=declare.apply(g,c);assert.ok(declared.ok,declared.error);const ready=passAll(declared.game);
 const resolved=resolve.apply(ready,{requestId:'resolve',activityId:e.id,promptId:declared.response.promptStepId,playerId:'b',expectedVersion:ready.version});
 assert.ok(resolved.ok,resolved.error);const after=passAll(resolved.game);
 const applied=root.apply(after,{requestId:'root',activityId:e.id,promptId:'event:root',playerId:'a',expectedVersion:after.version});
 assert.ok(applied.ok,applied.error);assert.ok(applied.game.state.lingeringStatuses.some(status=>status.targetPlayerId==='c'&&status.type==='embargo'));
 s.players=s.players.filter(p=>p.id!=='c');assert.equal(rookie.offer(g,e,'b'),undefined);
});
test('Foresight swaps one exact target out of five before any private markers are created',()=>{
 const g=fixture(),s=g.state,e=s.interactionEvents[0],r=s.tokenConsumptions[0];
 s.pokemonRecords.push(...['one','two','three'].map(id=>({id,name:'Abra',trainerId:'c',status:'Active',rosterType:'Active'})));
 const original=['abra','other-b','one','two','three'];
 Object.assign(e.payload,{tokenId:'foresight-curse',tokenName:'Foresight',targetPokemonIds:original,targetPokemonId:'abra'});
 Object.assign(r,{tokenDefinitionId:'foresight-curse',tokenName:'Foresight'});Object.assign(r.inventoryItem,{tokenDefinitionId:'foresight-curse',name:'Foresight'});
 const o=rookie.offer(g,e,'b');assert.deepEqual(o.originals.map(p=>p.id),original);
 const c={requestId:'rookie',playerId:'b',activityId:'root',promptId:o.promptId,classAbility:'rookie-interference',originalId:'two',replacementId:'other-c',expectedVersion:g.version};
 assert.equal(declare.apply(g,{...c,replacementId:'one'}).ok,false);
 const d=declare.apply(g,c);assert.ok(d.ok,d.error);const ready=passAll(d.game);
 const resolved=resolve.apply(ready,{requestId:'resolve',activityId:'root',promptId:d.response.promptStepId,playerId:'b',expectedVersion:ready.version});
 assert.ok(resolved.ok,resolved.error);
 const next=passAll(resolved.game),final=root.apply(next,{requestId:'root',activityId:'root',promptId:'event:root',playerId:'a',expectedVersion:next.version});
 assert.ok(final.ok,final.error);assert.deepEqual(final.game.state.interactionEvents[0].payload.targetPokemonIds,['abra','other-b','one','other-c','three']);
 assert.ok(final.game.privateGameplayRecords.some(row=>row.kind==='foresight-marker'));
});
test('Dirty Tricks redirects the second Bitter Fragrance slot and restores the original declaration',()=>{
 const g=require('./class-d-payout-fixture').fixture(),s=g.state,bitter=require('../class-bitter-fragrance');
 g.members=[{userId:'florence',role:'player'}];
 s.players[1].siteUserId='florence';s.players[0].trainerClass=s.classStateByPlayerId.ninja.className='Youngster';
 for(const p of s.players)p.seriesPerformance=[{label:s.series,sagaPoints:p.id==='aroma'?5:0}];
 require('./double-major-test-fixture')(s,'aroma','Rival').infamy={current:3,max:5};
 const paid=bitter.execute(g,'florence',{playerId:'aroma',dirtyTricks:true,targetPokemonId:'n-1',targetPokemonIds:['n-1','n-2'],requestId:'paid',expectedVersion:g.version},'now');
 assert.ok(paid.ok,paid.error);
 const e=paid.game.state.interactionEvents[0],o=rookie.offer(paid.game,e,'ninja');
 assert.deepEqual(o.originals.map(m=>m.id),['n-1','n-2']);
 assert.deepEqual(o.options.map(t=>t.id),['t-1']);
 const chosen=declare.apply(paid.game,{requestId:'rookie',activityId:e.id,promptId:o.promptId,playerId:'ninja',classAbility:'rookie-interference',originalId:'n-2',replacementId:'t-1',expectedVersion:paid.game.version});
 assert.ok(chosen.ok,chosen.error);const next=passAll(chosen.game);
 const r=resolve.apply(next,{requestId:'redirect',activityId:e.id,promptId:chosen.response.promptStepId,playerId:'ninja',expectedVersion:next.version});assert.ok(r.ok,r.error);
 const ready=passAll(r.game),final=root.apply(ready,{requestId:'resolve-effect',activityId:e.id,promptId:'event:'+e.id,playerId:'aroma',expectedVersion:ready.version});
 assert.ok(final.ok,final.error);
 assert.deepEqual(final.resolution.appliedPokemonIds,['n-1','t-1']);
 const undo=require('../referee-resolution-undo'),d=r.game.undoFoundation.decisions.at(-1);
 assert.equal(undo.reason(r.game,d),'');undo.reverse(r.game,d);
 assert.deepEqual(r.game.state.interactionEvents[0].payload.targetPokemonIds,['n-1','n-2']);
});
test('Bitter Fragrance redirect retains the historical Berry-holder pool and the original player’s payment',()=>{
 const g=require('./class-d-payout-fixture').fixture(),s=g.state,bitter=require('../class-bitter-fragrance');
 g.members=[{userId:'florence',role:'player'}];
 s.players[1].siteUserId='florence';s.players[0].trainerClass=s.classStateByPlayerId.ninja.className='Youngster';
 for(const p of s.players)p.seriesPerformance=[{label:s.series,sagaPoints:p.id==='aroma'?5:0}];
 const paid=bitter.execute(g,'florence',{playerId:'aroma',targetPokemonId:'n-1',requestId:'paid',expectedVersion:g.version},'now');
 assert.ok(paid.ok,paid.error);
 const e=paid.game.state.interactionEvents[0],o=rookie.offer(paid.game,e,'ninja');
 assert.ok(o?.options.length);const t=o.options[0];assert.ok(t.id!=='n-1'&&t.owner!=='aroma');
 const chosen=declare.apply(paid.game,{requestId:'rookie',activityId:e.id,promptId:o.promptId,playerId:'ninja',classAbility:'rookie-interference',replacementId:t.id,expectedVersion:paid.game.version});
 assert.ok(chosen.ok,chosen.error);const next=passAll(chosen.game);
 const r=resolve.apply(next,{requestId:'redirect',activityId:e.id,promptId:chosen.response.promptStepId,playerId:'ninja',expectedVersion:next.version});assert.ok(r.ok,r.error);
 const ready=passAll(r.game),final=root.apply(ready,{requestId:'resolve-effect',activityId:e.id,promptId:'event:'+e.id,playerId:'aroma',expectedVersion:ready.version});
 assert.ok(final.ok,final.error);assert.ok(final.game.state.lingeringStatuses.some(r=>r.targetPokemonId===t.id&&r.payload?.bitterFragrance));
 assert.equal(final.game.state.players[1].balance,paid.game.state.players[1].balance);
});

test('Revenge redirects one slot within the offender’s verified Battle team and undoes exact releases and equipment',()=>{
 const g=require('./revenge-test-fixture').fixture(),s=g.state,e=s.interactionEvents[0];
 Object.assign(s.players[1],{trainerClass:'Youngster',trainerClassInstanceId:'young'});
 s.classStateByPlayerId={b:{className:'Youngster',instanceId:'young'}};
 for(const p of s.players)p.seriesPerformance=[{label:s.series,sagaPoints:p.id==='b'?10:0}];
 assert.equal(rookie.offer(g,e,'b'),undefined);
 s.players[0].seriesPerformance[0].sagaPoints=20;
 const from='b-revenge-0',to='b-revenge-2',other='b-revenge-1',item='replacement-item';
 const evidence=g.privateGameplayRecords.find(r=>r.kind==='revenge-equipment'&&r.pokemonId===to);
 Object.assign(evidence,{itemName:'Choice Scarf',inventoryItemId:item});
 s.players[1].inventory.push({id:item,name:'Choice Scarf',type:'ITEM'});
 const offer=rookie.offer(g,e,'b');assert.deepEqual(offer.originals.map(m=>m.id),[from,other]);
 assert.ok(offer.options.some(m=>m.id===to));assert.ok(!JSON.stringify(offer).includes(item));
 const c={requestId:'rookie',activityId:e.id,promptId:offer.promptId,playerId:'b',classAbility:'rookie-interference',originalId:from,replacementId:to,expectedVersion:g.version};
 assert.equal(declare.apply(g,{...c,replacementId:'c-revenge-0'}).ok,false);
 const declared=declare.apply(g,c);assert.ok(declared.ok,declared.error);assert.ok(declare.apply(declared.game,c).duplicate);
 const passed=passAll(declared.game);
 const r=resolve.apply(passed,{requestId:'redirect',activityId:e.id,promptId:declared.response.promptStepId,playerId:'b',expectedVersion:passed.version});
 assert.ok(r.ok,r.error);const ready=passAll(JSON.parse(JSON.stringify(r.game)));
 assert.deepEqual(ready.revengeSources.root.pokemonIds,[from,other]);
 const forged=structuredClone(ready);forged.state.interactionEvents[0].payload.targetPokemonIds[0]='b-revenge-3';
 assert.equal(require('../revenge-authority').context(forged,forged.state.interactionEvents[0]).ok,false);
 const done=root.apply(ready,{requestId:'release',activityId:e.id,promptId:'event:root',playerId:'a',expectedVersion:ready.version});
 assert.ok(done.ok,done.error);assert.deepEqual(done.resolution.resultData.releasedPokemonIds,[to,other]);
 assert.deepEqual(done.resolution.resultData.destroyedInventoryIds,[item,'b-item-1']);
 const saved=JSON.parse(JSON.stringify(done.game)),undo=require('../referee-resolution-undo'),d=saved.undoFoundation.decisions.at(-1);
 assert.equal(undo.reason(saved,d),'');undo.reverse(saved,d);
 assert.deepEqual(saved.state.pokemonRecords,ready.state.pokemonRecords);
 assert.deepEqual(saved.state.players[1].inventory,ready.state.players[1].inventory);
});

test('Rookie redirects the Rebrand Token into one replacement Class wheel',()=>{
 const game=fixture('rebrand'),event=game.state.interactionEvents[0];
 const offer=rookie.offer(game,event,'b');assert.deepEqual(offer?.options.map(t=>t.id),['c']);
 const input={activityId:event.id,playerId:'b',classAbility:'rookie-interference',replacementId:'c',requestId:'rebrand-redirect',promptId:offer.promptId,expectedVersion:game.version};
 const declared=declare.apply(game,input);assert.ok(declared.ok,declared.error);
 const ready=passAll(declared.game),changed=resolve.apply(ready,{...input,requestId:'redirect',promptId:declared.response.promptStepId,expectedVersion:ready.version});
 assert.ok(changed.ok,changed.error);
 const saved=passAll(JSON.parse(JSON.stringify(changed.game))),done=root.apply(saved,{activityId:event.id,playerId:'a',requestId:'wheel',promptId:'event:'+event.id,expectedVersion:saved.version});
 assert.ok(done.ok,done.error);
 assert.deepEqual(done.game.state.classAcquisitions.map(row=>row.targetPlayerId),['c']);
 const undo=require('../referee-resolution-undo'),decision=done.game.undoFoundation.decisions.at(-1);
 assert.equal(undo.reason(done.game,decision),'');undo.reverse(done.game,decision);
 assert.equal(done.game.state.classAcquisitions?.length||0,0);
});

'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const passAll=require('./referee-response-fixture').passAll;
const reward=require('../victory-road-loadout'),history=require('../completed-battle-targets');
function fixture(){
 const players=['a','b'].map(id=>({id,name:id,siteUserId:id==='a'?'alice':'bob',inventory:[],perks:id==='b'?['Clearance Hunter']:[]}));
 const pokemonRecords=players.flatMap(p=>Array.from({length:6},(_,i)=>({id:p.id+i,name:'Abra',trainerId:p.id,status:'Active',rosterType:'Active'})));
 const state={series:'Kanto',gym:2,currentPhase:'battle-results',seriesOrder:['Kanto','Johto'],players,pokemonRecords,lingeringStatuses:[],log:[],gymResults:[{id:'payout',key:'Kanto:G2',finalizedAt:'now',placements:[{playerId:'a',rank:2},{playerId:'b',rank:1}]}],phaseState:{'Kanto:G2':{currentPhase:'battle-results',flowState:'victoryRoad'}},
  battleTeams:{'Kanto:G2':Object.fromEntries(players.map(p=>[p.id,{lockedSlots:pokemonRecords.filter(r=>r.trainerId===p.id).map(r=>({pokemonRecordId:r.id}))}]))},
  battleRecords:[{id:'result',series:'Kanto',gym:2,player1Id:'a',player2Id:'b',winnerId:'a',
   player1Pokemon:pokemonRecords.filter(p=>p.trainerId==='a').map(p=>({pokemonId:p.id})),
   player2Pokemon:pokemonRecords.filter(p=>p.trainerId==='b').map(p=>({pokemonId:p.id}))}]};
 return {version:1,members:[{userId:'host',role:'owner'}],state,battlePreparationReceipts:[{gymId:'Kanto:G2',requestId:'preview',broughtPokemonByPlayer:history.capturePreview(state,'Kanto:G2')}]};
}
const roll={gateId:'identity',sliceId:'loadout-reroll',playerId:'a',series:'Kanto',gym:2};
function production(sliceId){
 const g=fixture();g.state.players[0].perks=['Quest Log'];const L=require('../victory-road-ledger'),R=require('../victory-road-runtime');
 const draw=(pool,id)=>(pool.slice(0,pool.findIndex(p=>p.id===id)).reduce((n,p)=>n+p.weight,0)+.001)/pool.reduce((n,p)=>n+p.weight,0);
 const values=[draw(R.gatePool(2),'identity'),.99];
 let r=L.start(g,{playerId:'a',expectedVersion:1,requestId:'start'},{now:'now',random:()=>values.shift()});assert.equal(r.ok,true,r.reason);g.victoryRoad=r.ledger;
 const id=r.roll.id;r=L.select(g,{playerId:'a',rollId:id,expectedVersion:1,requestId:'select'},{now:'now',eligibility:()=>true,random:()=>draw(R.slicePool('identity',2),sliceId)});assert.equal(r.ok,true,r.reason);g.victoryRoad=r.ledger;
 r=require('../victory-road-roll-commands').execute(g,'alice',{command:'accept-spin',spinStage:'slice',playerId:'a',rollId:id,expectedVersion:1,requestId:'accept'},'now');assert.equal(r.ok,true,r.reason);
 return r.game;
}


const api=require('../victory-road-rewards');
test('Professor Promotion opens Flock Bonus for a copied Birdkeeper and host correction restores both',t=>{
 const original=production('promotion');
 require('./double-major-test-fixture')(original.state,'a','Birdkeeper');
 t.mock.method(require('node:crypto'),'randomInt',()=>Math.floor(0x100000000*6.5/9));
 const result=api.execute(original,'alice',{...command(original),choices:[{className:'Professor'}]},'now');
 assert.ok(result.ok,result.reason);let game=result.game;
 const [offer]=require('../acquisition-reward-choices').offers(game,'a',true);assert.equal(offer?.name,'Rowlet');
 const taken=require('../roster-commands').execute(game,'alice',{command:offer.command,playerId:'a',sourceId:offer.sourceId,pokemonId:offer.pokemonId,choice:'take',requestId:'flock',expectedVersion:game.version},'now');
 assert.ok(taken.ok,taken.error);game=JSON.parse(JSON.stringify(taken.game));
 assert.ok(!api.execute(game,'host',command(game,'undo-reward'),'later').ok);
 const reverted=require('../undo-commands').execute(game,'host',{command:'undo',decisionId:game.undoFoundation.decisions.at(-1).id,requestId:'undo-flock',expectedVersion:game.version},'later');
 assert.ok(reverted.ok,reverted.error);game=reverted.game;
 const corrected=api.execute(game,'host',command(game,'undo-reward'),'later');assert.ok(corrected.ok,corrected.reason);
 assert.deepEqual(corrected.game.state.pokemonRecords,original.state.pokemonRecords);
});
const command=(g,kind='claim',id=kind)=>({command:kind,playerId:'a',rollId:g.victoryRoad.rolls[0].id,requestId:id,expectedVersion:g.version,...(kind==='claim'?{choices:[{className:'Ranger'}]}:{})});
test('Promotion authority, exact Class lifetime, Cold Wave, serialization, retry and undo',()=>{
 const g=production('promotion');g.state.players[0].trainerClass='Breeder';g.state.players[1].trainerClass='Fisherman';g.state.lingeringStatuses=[{id:'cold',type:'cold-wave-suppression',status:'active',targetPlayerId:'a',payload:{suppressedSystem:'class'}}];
 const c=command(g);assert.equal(api.execute(g,'bob',c,'now').status,403);assert.equal(api.execute(g,'alice',{...c,choices:[{className:'Fisherman'}]},'now').ok,false);
 const r=api.execute(g,'alice',c,'now');assert.equal(r.ok,true,r.reason);const next=JSON.parse(JSON.stringify(r.game));assert.equal(next.state.players[0].trainerClass,'Ranger');assert.equal(next.state.classStateByPlayerId.a.classAge,0);assert.equal(next.state.classChangeRecords[0].acquisition,'completed');assert.equal(next.state.lingeringStatuses[0].status,'expired');assert.equal(api.execute(next,'alice',c,'now').duplicate,true);assert.ok(api.snapshotConflict(next,g.state));
 const undone=api.execute(next,'host',command(next,'undo-reward'),'now');assert.equal(undone.ok,true,undone.reason);assert.equal(undone.game.state.players[0].trainerClass,'Breeder');assert.equal(undone.game.state.lingeringStatuses[0].status,'active');
 const changed=structuredClone(next);changed.state.players[0].trainerClass='Sage';assert.equal(api.execute(changed,'host',command(changed,'undo-reward'),'now').ok,false);
});
test('Promotion respects Class locks and current ownership',()=>{const g=production('promotion');g.state.classStateByPlayerId={a:{classLock:{status:'active'}}};assert.equal(api.execute(g,'alice',command(g),'now').ok,false);});

test('Classless Gym preserves a Promotion continuation for source undo and releases its choice at Gym end',()=>{
 const game=production('promotion'),modifier={id:'classless',modifierId:'classless-gym',gymKey:'Kanto:G2',status:'active'};
 game.state.modifierInstances=[modifier];
 const result=api.execute(game,'alice',{...command(game),choices:[{className:'Guitarist'}]},'now');
 assert.equal(result.ok,true,result.reason);
 const next=JSON.parse(JSON.stringify(result.game)),[session]=next.state.classAcquisitions;
 assert.equal(session.deferredAcquisition.status,'pending');
 assert.ok(!next.state.interactionEvents?.some(row=>row.id===session.id));
 const reversed=api.execute(next,'host',command(next,'undo-reward'),'later');
 assert.equal(reversed.ok,true,reversed.reason);assert.deepEqual(reversed.game.state.classAcquisitions,[]);
 next.state.currentPhase='shop';next.state.phaseState['Kanto:G2']={currentPhase:'shop',flowState:'endGym'};
 const expired={...modifier,status:'expired'};
 next.state.modifierInstances=[expired];
 require('../modifier-classless').resume(next,{modifiers:[{id:modifier.id,before:modifier,after:expired}]},'at-end');
 assert.equal(session.status,'awaiting-on-obtain');
 assert.equal(session.phase,'shop');
 const resolve={command:'choose-tm',playerId:'a',sessionId:session.id,productId:session.requiredEffects[0].options[0].id,requestId:'tm',expectedVersion:next.version};
 const owner=require('../rebrand-acquisition').execute(next,'alice',resolve,'later');
 assert.equal(owner.ok,true,owner.error);assert.equal(owner.game.state.players[0].inventory.length,1);
});

for(const name of ['Firebreather','Engineer','Ninja','Birdkeeper','Parasol Lady','Gambler','Professor'])test(`Production Promotion ${name}: awards, private authority, retry, reload and exact undo`,()=>{
 const game=production('promotion');
 game.state.players[0].balance=5000;
 if(name==='Professor'){
  const tax=require('../perk-tax-collector');
  game.state.players[1].perks.push('Tax Collector');game.state.players[1].balance=1500;
  tax.open(game.state);tax.current(game.state).marks.push({id:'promotion-mark',playerId:'b',targetId:'a',status:'active'});
 }
 if(name==='Parasol Lady')game.state.players[0].inventory.push({id:'rain-existing',type:'TM',name:'Rain Dance'});
 if(name==='Birdkeeper')game.state.players[0].inventory.push({id:'prior-boots',type:'ITEM',name:'Heavy-Duty Boots'});
 const before=structuredClone(game),input={...command(game),choices:[{className:name}]};
 assert.equal(api.execute(game,'bob',input,'now').status,403);
 const result=api.execute(game,'alice',input,'now');assert.equal(result.ok,true,result.reason);
 assert.deepEqual(game,before);
 const next=JSON.parse(JSON.stringify(result.game)),p=next.state.players[0],grant=next.victoryRoad.grants.at(-1);
 assert.equal(next.state.classChangeRecords.at(-1).acquisition,'completed');
 assert.equal(api.execute(next,'alice',input,'later').duplicate,true);
 if(name==='Birdkeeper'){
  const boots=p.inventory.filter(item=>item.name.toLowerCase()==='heavy-duty boots');
  assert.equal(boots.length,2);
  assert.notEqual(boots[0].id,boots[1].id);
 }
 if(name==='Professor'){
  const starters=next.state.pokemonRecords.filter(p=>p.acquisitionMetadata?.ability==='starter-research');
  assert.equal(starters.length,3);assert.equal(grant.trainingPatch.promotion.resources.pokemon.length,3);
  assert.ok(starters.every(p=>p.trainerId==='a'&&p.effectBuffs[0].type==='levelBonus'&&p.effectBuffs[0].amount===1));
  assert.deepEqual(next.state.taxCollectorGyms,before.state.taxCollectorGyms);
  assert.deepEqual(next.state.players.map(p=>p.balance),[5000,1500]);
  assert.equal((next.state.moneyLedger||[]).some(e=>e.sourceType==='tax-collector'),false);
 }
 else if(name==='Parasol Lady'){
  assert.equal(p.balance,before.state.players[0].balance+2000);
  assert.equal(grant.trainingPatch.promotion.resources.pokemon[0].name,'Castform');
  assert.equal(grant.trainingPatch.promotion.resources.ledger.length,1);
 }else assert.equal(grant.trainingPatch.promotion.resources.inventory.length,name==='Gambler'?5:1);
 const undone=api.execute(next,'host',command(next,'undo-reward'),'later');assert.equal(undone.ok,true,undone.reason);
 assert.deepEqual(undone.game.state.players[0].inventory,before.state.players[0].inventory);
 assert.equal(undone.game.state.players[0].balance,before.state.players[0].balance);
 assert.deepEqual(undone.game.state.pokemonRecords,before.state.pokemonRecords);
 if(name==='Professor'){
  const replay=api.execute(undone.game,'alice',{...command(undone.game),requestId:'reclaim',choices:[{className:name}]},'later');
  assert.equal(replay.ok,true,replay.reason);
  assert.deepEqual(replay.game.state.taxCollectorGyms,before.state.taxCollectorGyms);
  assert.deepEqual(replay.game.state.players.map(p=>p.balance),[5000,1500]);
  assert.deepEqual(replay.game.victoryRoad.grants.at(-1).trainingPatch.promotion.resources.pokemon.map(p=>p.name),grant.trainingPatch.promotion.resources.pokemon.map(p=>p.name));
 }
});

test('Promotion acquisition inverse keeps unrelated additions and blocks spent or altered grants',()=>{
 const game=production('promotion'),result=api.execute(game,'alice',{...command(game),choices:[{className:'Gambler'}]},'now');
 assert.equal(result.ok,true,result.reason);
 const next=result.game,changed=structuredClone(next);
 changed.state.players[0].inventory.pop();
 assert.equal(api.execute(changed,'host',command(changed,'undo-reward'),'later').ok,false);
 const unrelated=structuredClone(next);unrelated.state.players[0].inventory.push({id:'unrelated',type:'ITEM',name:'Potion'});
 const undone=api.execute(unrelated,'host',command(unrelated,'undo-reward'),'later');assert.equal(undone.ok,true,undone.reason);
 assert.ok(undone.game.state.players[0].inventory.some(i=>i.id==='unrelated'));
 const para=production('promotion'),award=api.execute(para,'alice',{...command(para),choices:[{className:'Parasol Lady'}]},'now');
 const granted=award.game.victoryRoad.grants.at(-1).trainingPatch.promotion.resources.pokemon[0];
 const modified=structuredClone(award.game);modified.state.pokemonRecords.find(p=>p.id===granted.id).currentSpecies='Pikachu';
 assert.equal(api.execute(modified,'host',command(modified,'undo-reward'),'later').ok,false);
 const selected=structuredClone(award.game);selected.state.teambuilder={selected:granted.id};
 assert.equal(api.execute(selected,'host',command(selected,'undo-reward'),'later').ok,false);
});

for (const name of ['Mystic','Blackbelt','Ruin Maniac','Guitarist']) test(`Production Promotion ${name}: owner choice, reload, retry and layered undo`, () => {
 const game=production('promotion'), claim={...command(game),choices:[{className:name}]};
 const result=api.execute(game,'alice',claim,'now');assert.equal(result.ok,true,result.reason);
 let pending=JSON.parse(JSON.stringify(result.game));
 const session=pending.state.classAcquisitions.at(-1), task=session.requiredEffects.find(t=>t.status==='pending');
 assert.equal(session.status,'awaiting-on-obtain');assert.ok(task.options.length);
 const rebrand=require('../rebrand-acquisition');
 const input={command:'choose-tm',playerId:'a',sessionId:session.id,productId:task.options[0].id,requestId:'tm-choice',expectedVersion:pending.version};
 assert.equal(rebrand.execute(pending,'bob',input,'now').ok,false);
 assert.equal(rebrand.execute(pending,'host',input,'now').ok,false);
 assert.equal(rebrand.execute(pending,'alice',{...input,productId:'invalid'},'now').ok,false);
 const cancelled=api.execute(pending,'host',command(pending,'undo-reward'),'now');assert.equal(cancelled.ok,true,cancelled.reason);
 assert.equal(cancelled.game.state.classAcquisitions.length,0);
 const chosen=rebrand.execute(pending,'alice',input,'now');assert.equal(chosen.ok,true,chosen.error);
 const saved=JSON.parse(JSON.stringify(chosen.game));
 assert.equal(saved.state.classAcquisitions.at(-1).status,'completed');
 assert.equal(saved.state.players[0].inventory.length,1);
 assert.equal(rebrand.execute(saved,'alice',input,'later').duplicate,true);
 assert.equal(api.execute(saved,'host',command(saved,'undo-reward'),'later').ok,false);
 const restored=rebrand.reverse(saved,saved.rebrandUndo.at(-1).id);
 assert.equal(restored.state.players[0].inventory.length,0);
 assert.equal(restored.state.classAcquisitions.at(-1).status,'awaiting-on-obtain');
 const undone=api.execute(restored,'host',command(restored,'undo-reward'),'later');assert.equal(undone.ok,true,undone.reason);
 assert.equal(undone.game.state.classAcquisitions.length,0);
 assert.equal(undone.game.rebrandOrigins[session.id],undefined);
});

test('Promotion class loss expires leased Steal inventory atomically and host undo restores every holder',()=>{
 const game=production('promotion');require('../class-change').finalize(game,'a','Rocket Grunt',{id:'old-source',sourceEventId:'old-source',targetPlayerId:'a'},{sourceEventId:'old-source',phase:'battle-results',now:'old'});
 game.state.players[1].inventory.push(game.state.players[0].inventory.pop());
 const before=structuredClone(game),input={...command(game),choices:[{className:'Firebreather'}]};
 const result=api.execute(game,'alice',input,'now');assert.equal(result.ok,true,result.reason);assert.deepEqual(game,before);
 assert.equal(result.game.state.players[1].inventory.length,0);assert.ok(!result.game.state.players[0].inventory.some(i=>i.classLease));
 const undone=api.execute(result.game,'host',command(result.game,'undo-reward'),'later');assert.equal(undone.ok,true,undone.reason);
 assert.deepEqual(undone.game.state.players.map(p=>p.inventory),before.state.players.map(p=>p.inventory));
});

test('Promotion retires expired-lock Painter Smeargle atomically and undo restores its exact roster identity',()=>{
 const game=production('promotion');
 game.state.gym=9;game.state.series='Johto';
 require('../class-change').finalize(game,'a','Painter',{id:'old-painter',sourceEventId:'old-painter',targetPlayerId:'a'},{sourceEventId:'old-painter',phase:'shop',now:'old'});
 game.state.series='Kanto';game.state.gym=2;game.state.seriesOrder=['Johto','Kanto'];
 const id=game.state.classStateByPlayerId.a.classSmearglePokemonId;
 game.state.pokemonRecords.find(p=>p.id===id).trainerId='b';require('../team-rule-context').syncOwnershipLists(game.state);
 const before=structuredClone(game),input={...command(game),choices:[{className:'Firebreather'}]};
 const result=api.execute(game,'alice',input,'now');assert.equal(result.ok,true,result.reason);assert.deepEqual(game,before);
 assert.equal(result.game.state.pokemonRecords.find(p=>p.id===id).status,'Removed');
 assert.ok(!require('../team-rule-context').battleRoster(result.game.state,'b').some(p=>p.id===id));
 const undone=api.execute(result.game,'host',command(result.game,'undo-reward'),'later');assert.equal(undone.ok,true,undone.reason);
 assert.deepEqual(undone.game.state.pokemonRecords,before.state.pokemonRecords);assert.deepEqual(undone.game.state.players.map(p=>p.pokemonIds),before.state.players.map(p=>p.pokemonIds));
});

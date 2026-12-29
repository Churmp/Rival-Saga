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

const rewards=require('../victory-road-rewards'),engine=require('../perk-acquisition').createEngine();
function command(g,slice,command='claim',requestId=command){return {command,playerId:'a',rollId:g.victoryRoad.rolls[0].id,expectedVersion:g.version,requestId,...(command==='claim'&&slice==='perk-ascension'?{choices:[{perkKey:'legacy:quest-log'}]}:{})};}
test('Perk Ascension removes the exact linked Pokémon and correction restores it through reload',()=>{
 const slice='perk-ascension',g=production(slice),s=g.state;
 s.players[0].perks=['Call Of The Goated'];
 s.perkSystem={assignments:[{id:'linked',playerId:'a',status:'active',perkId:'call-of-the-goated',tier:'C',linkedPokemonId:'a0'}]};
 const c={...command(g,slice),choices:[{perkKey:'linked'}]};
 const r=rewards.execute(g,'alice',c,'now');
 assert.ok(r.ok,r.reason);
 const next=JSON.parse(JSON.stringify(r.game));
 assert.equal(next.state.pokemonRecords[0].status,'Removed');
 assert.equal(next.state.pokemonRecords[0].unrecoverable,true);
 const undo=rewards.execute(next,'host',command(next,slice,'undo-reward'),'now');
 assert.ok(undo.ok,undo.reason);
 assert.deepEqual(undo.game.state.pokemonRecords,s.pokemonRecords);
 assert.deepEqual(undo.game.state.players,s.players);
 assert.deepEqual(undo.game.state.perkSystem,s.perkSystem);
});
for(const slice of ['roll-a-perk','perk-ascension'])test(slice+' source authorization, offer, reload, retry, dependent undo and stable reclaim',()=>{
 const g=production(slice),c=command(g,slice);assert.equal(rewards.execute(g,'bob',c,'now').status,403);const r=rewards.execute(g,'alice',c,'now');assert.equal(r.ok,true,r.reason);const next=JSON.parse(JSON.stringify(r.game));assert.equal(next.state.perkSystem.pendingRolls.length,1);const offer=next.state.perkSystem.pendingRolls[0];assert.equal(offer.choices.length,3);assert.equal(new Set(offer.choices.map(p=>p.perkId)).size,3);if(slice==='perk-ascension'){assert.ok(offer.choices.every(p=>p.tier==='B'));assert.deepEqual(next.state.players[0].perks,[]);}assert.equal(rewards.execute(next,'alice',c,'now').duplicate,true);
 const picked=require('../perk-commands').execute(next,'alice',{command:'claim',playerId:'a',rollId:offer.rollId,perkId:offer.choices[0].perkId,expectedVersion:next.version,requestId:'pick'},'now');assert.equal(picked.ok,true,picked.error);assert.equal(rewards.execute(picked.game,'host',command(picked.game,slice,'undo-reward'),'now').ok,false);
 const undone=rewards.execute(next,'host',command(next,slice,'undo-reward'),'now');assert.equal(undone.ok,true,undone.reason);assert.deepEqual(undone.game.state.players[0].perks,g.state.players[0].perks);const again=rewards.execute(undone.game,'alice',command(undone.game,slice,'claim','again'),'now');assert.equal(again.ok,true,again.reason);assert.deepEqual(again.game.state.perkSystem,next.state.perkSystem);
});
test('temporary Perks and Crystal are not valid Ascension sacrifices; shortage is atomic',()=>{
 const defs=['A','B','C'].flatMap(tier=>Array.from({length:4},(_,i)=>({id:tier+i,name:tier+i,tier}))),e=require('../perk-acquisition').createEngine(defs,()=>0),s={players:[{id:'a',perks:['C0','B0','A0']}],series:'Kanto',gym:1,perkSystem:{assignments:[{id:'temp',playerId:'a',perkId:'C0',perkName:'C0',tier:'C',status:'active',vendingTemporary:true,series:'Kanto',gym:1}]}};
 assert.deepEqual(e.ascensionCandidates(s,'a').map(r=>r.perkId),['B0']);assert.throws(()=>e.rewardOffer(s,'a','vr','now','temp'));const result=e.rewardOffer(s,'a','vr','now','legacy:B0');assert.ok(result.roll.choices.every(p=>p.tier==='A'));const before=structuredClone(s);assert.throws(()=>require('../perk-acquisition').createEngine(defs.filter(d=>d.tier!=='A'),()=>0).rewardOffer(s,'a','vr','now','legacy:B0'));assert.deepEqual(s,before);
});
test('reward offers do not suppress existing offers or change Saga Point thresholds; Crystal Safety remains core',()=>{
 const defs=['A','B','C'].flatMap(tier=>Array.from({length:5},(_,i)=>({id:tier+i,name:tier+i,tier}))),e=require('../perk-acquisition').createEngine(defs,()=>.99),s={players:[{id:'a',perks:[]},{id:'b',perks:[]}],perkSystem:{highestThresholdAwardedByPlayerId:{a:16}}};const first=e.rewardOffer(s,'a','one','now');const second=e.rewardOffer(first.state,'a','two','now');assert.equal(second.state.perkSystem.pendingRolls.length,2);assert.equal(second.state.perkSystem.highestThresholdAwardedByPlayerId.a,16);assert.deepEqual(second.state.perkSystem.aTierSafetyEligiblePlayerIds,['b']);assert.equal(e.rewardOffer(second.state,'b','three','now').roll.safetyGuaranteed,true);
});

test('Gold Ascension neither triggers Crystal Safety nor spends an outstanding normal-offer guarantee', () => {
  const game = production('perk-ascension');
  game.state.players[0].perks = ['Tera Specialist'];
  for (const pending of [false, true]) {
    const input = structuredClone(game);
    if (pending) Object.assign(input.state.perkSystem ||= {}, {
      aTierSafetyTriggered: true, aTierSafetyEligiblePlayerIds: ['a']
    });
    const request = command(input, 'perk-ascension');
    request.choices = [{ perkKey: 'legacy:tera-specialist' }];
    const result = rewards.execute(input, 'alice', request, 'now');
    assert.equal(result.ok, true, result.reason);
    const state = JSON.parse(JSON.stringify(result.game.state));
    const offer = state.perkSystem.pendingRolls.at(-1);
    assert.equal(offer.choices.length, 3);
    assert.ok(offer.choices.every(p => p.tier === 'A'));
    assert.equal(offer.safetyGuaranteed, false);
    assert.equal(Boolean(state.perkSystem.aTierSafetyTriggered), pending);
    assert.deepEqual(state.perkSystem.aTierSafetyEligiblePlayerIds, pending ? ['a'] : []);
    if (pending) assert.equal(engine.rewardOffer(state, 'a', 'next-normal', 'later').roll.safetyGuaranteed, true);
  }
});

test('Ascension obeys destination slot replacement and protects its sacrificed ownership from legacy writes',()=>{
 const defs=['A','B','C'].flatMap(tier=>Array.from({length:6},(_,i)=>({id:tier+i,name:tier+i,tier}))),e=require('../perk-acquisition').createEngine(defs,()=>0),s={players:[{id:'a',perks:['C0','B0','B1']}],perkSystem:{assignments:[{id:'b0',playerId:'a',perkId:'B0',perkName:'B0',tier:'B',status:'active'},{id:'b1',playerId:'a',perkId:'B1',perkName:'B1',tier:'B',status:'active'}]}};
 const r=e.rewardOffer(s,'a','source','now','legacy:C0'),c={command:'claim',playerId:'a',rollId:r.roll.rollId,perkId:r.roll.choices[0].perkId};assert.throws(()=>e.transact(r.state,c,'now'),/replace/);const claim=e.transact(r.state,{...c,replacementId:'b0'},'now');assert.equal(claim.state.perkSystem.assignments.filter(a=>a.status==='active').length,2);assert.ok(require('../perk-save-guard').snapshotConflict({state:r.state},s));
});

for(const slice of ['roll-a-perk','perk-ascension'])test(slice+' keeps Lucky Break in the reward offer with the correct tier and correction order',()=>{
  const game=production(slice),perks=require('../perk-commands');
  game.state.players[0].perks.push('Lucky Break');
  const grant=rewards.execute(game,'alice',command(game,slice),'now');
  assert.ok(grant.ok,grant.reason);
  const offer=grant.game.state.perkSystem.pendingRolls[0];
  const decide=(g,action)=>perks.execute(g,'alice',{command:action,requestId:action,playerId:'a',
    expectedVersion:g.version,rollId:offer.rollId,perkId:offer.choices[2].perkId},'now');
  const compare=decide(grant.game,'lucky-offer');
  assert.ok(compare.ok,compare.error);
  const saved=JSON.parse(JSON.stringify(compare.game));
  assert.deepEqual(perks.luckyOffers(saved,['b']),[]);
  const draw=perks.luckyOffers(saved,['a'])[0].reroll;
  if(slice==='perk-ascension')assert.equal(draw.tier,'B');
  const kept=decide(saved,'keep-offer-reroll');
  assert.ok(kept.ok,kept.error);
  assert.deepEqual(kept.game.state.perkSystem.pendingRolls[0].choices,[...offer.choices.slice(0,2),draw]);
  const blocked=rewards.execute(kept.game,'host',command(kept.game,slice,'undo-reward'),'now');
  assert.equal(blocked.ok,false);
  assert.match(blocked.reason||blocked.error,/later Perk/);
});

'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),A=require('../victory-road-all-in'),C=require('../victory-road-all-in-command'),R=require('../victory-road-rewards');
const now='2026-12-01T17:00:00Z';
function fixture(){const g=require('./pandaemonium-test-fixture').fixture('risk',3,'all-in');g.state.seriesOrder=['Kanto','Johto'];g.state.players.forEach(p=>{p.balance=1000;p.badgePoints=20;});g.state.pokemonRecords=g.state.players.map(p=>({id:p.id+'mon',trainerId:p.id,name:'Pikachu',status:'Active',rosterType:'Active',effectBuffs:[]}));g.victoryRoad.rolls[0].riskMode='reward';return g;}
function cmd(g,command,choices=[],id=command){return {command,choices,playerId:'a',rollId:g.victoryRoad.rolls[0].id,expectedVersion:g.version,requestId:id};}
function begin(g,outcome){const row=A.candidates(g.state,'a')[0],choice={pokemonId:row.pokemonId,move:row.moves[0],ability:row.abilities[0]};const values=[(A.outcomes.indexOf(outcome)+.5)/6,.1];const r=C.execute(g,'a',cmd(g,'begin-all-in',[choice]),now,{random:()=>values.shift()});assert.equal(r.ok,true,r.reason);return r.game;}
const tax=require('../perk-tax-collector');
test('Painter sees the All In move and Ability once at commitment, and full correction withdraws both',()=>{
 const initial=fixture(),p=initial.state.players.find(p=>p.id==='b');
 Object.assign(p,{trainerClass:'Painter',trainerClassInstanceId:'painter'});
 const started=begin(initial,'signing-bonus'),offers=g=>require('../class-copy-customization').offers(g,p.id);
 const record=started.victoryRoad.allInRecords[started.victoryRoad.rolls[0].id];
 const coin=require('../trainer-coin-progress');
 assert.equal(coin.readCustomizationProgress(started,'a').career.customizedPokemon,1);
 assert.deepEqual(offers(started).map(o=>[o.kind,o.name]),[['move',record.choice.move],['ability',record.choice.ability]]);
 const done=R.execute(started,'a',cmd(started,'confirm-all-in'),now);assert.ok(done.ok,done.reason);
 assert.deepEqual(offers(done.game),offers(started));
 const undone=R.execute(JSON.parse(JSON.stringify(done.game)),'host',cmd(done.game,'undo-all-in'),now);
 assert.ok(undone.ok,undone.reason);assert.deepEqual(offers(undone.game),[]);
 assert.equal(coin.readCustomizationProgress(undone.game,'a').career.customizedPokemon,0);
});
for(const backup of [false,true])test('All In Repo: Cold Storage follows the committed release, with exact source correction; Backup Save '+backup,()=>{
 const initial=fixture(),s=initial.state,owner=s.players.find(p=>p.id==='a');
 Object.assign(owner,{trainerClass:'Fisherman',trainerClassInstanceId:'fisher',inventory:[{id:'honey',type:'TOKEN',name:'Honey'}]});
 (s.classStateByPlayerId||={}).a={className:'Fisherman',instanceId:'fisher'};
 s.pokemonRecords[0].name='Lapras';
 if(backup)owner.perks=['Backup Save'];
 const started=begin(initial,'repo'),request=cmd(started,'confirm-all-in');
 assert.equal(started.coldStorageAwards,undefined);
 const result=R.execute(started,'a',request,now);assert.ok(result.ok,result.reason);
 let game=JSON.parse(JSON.stringify(result.game));
 assert.equal(R.execute(game,'a',request,now).duplicate,true);
 const cold=require('../class-cold-storage');
 assert.equal(cold.pending(game).length,backup?0:1);
 assert.equal(game.state.pokemonRecords[0].rosterType,backup?'Legacy':'Released');
 if(!backup){
  const view=cold.view(game,'a');assert.equal(view.pokemonName,'Lapras');
  const body={command:'cold-storage',requestId:'protect',expectedVersion:game.version,playerId:'a',awardId:view.awardId,inventoryId:'honey'};
  assert.equal(cold.execute(game,'host',body,now).status,403);
  const chosen=cold.execute(game,'a',body,now);assert.ok(chosen.ok,chosen.error);game=chosen.game;
  assert.ok(cold.execute(game,'a',body,now).duplicate);
  assert.match(R.execute(game,'host',cmd(game,'undo-all-in'),now).reason,/Cold Storage/);
  const undo=require('../undo-commands').execute(game,'host',{command:'undo',requestId:'undo-choice',expectedVersion:game.version,decisionId:game.undoFoundation.decisions.at(-1).id},now);
  assert.ok(undo.ok,undo.error);game=undo.game;
 }
 const correction=R.execute(game,'host',cmd(game,'undo-all-in'),now);
 assert.ok(correction.ok,correction.reason);
 assert.deepEqual(correction.game.state.pokemonRecords,initial.state.pokemonRecords);
 assert.deepEqual(correction.game.state.players,initial.state.players);
 assert.equal(correction.game.coldStorageAwards?.length||0,0);
 assert.ok(!correction.game.state.interactionEvents?.some(e=>e.sourceType===cold.sourceType));
});
function designate(g){
 g.state.players.find(p=>p.id==='b').perks=['Tax Collector'];tax.open(g.state);
 tax.current(g.state).marks.push({id:'designation',playerId:'b',targetId:'a',status:'active'});
}
for(const outcome of A.outcomes)test('Tax Collector charges once before All In '+outcome,()=>{
 const initial=fixture();designate(initial);
 const g=begin(initial,outcome),roll=g.victoryRoad.rolls[0],source=g.victoryRoad.allInRecords[roll.id];
 assert.equal(g.state.pokemonRecords[0].effectBuffs.length,3);
 assert.deepEqual(tax.current(g.state).charges.map(c=>[c.applicationId,c.status]),[[roll.id,'paid']]);
 assert.deepEqual(g.state.players.slice(0,2).map(p=>p.balance),[250,1750]);
 const loaded=JSON.parse(JSON.stringify(g));
 assert.ok(R.execute(loaded,'a',cmd(loaded,'begin-all-in',[source.choice]),now).duplicate);
 const confirm=cmd(loaded,'confirm-all-in',outcome==='hostage-situation'?[{playerId:'b'}]:[]);
 const done=R.execute(loaded,'a',confirm,now);assert.ok(done.ok,done.reason);
 assert.equal(tax.current(done.game.state).charges.length,1);
 assert.equal(done.game.state.players[0].balance,outcome==='signing-bonus'?10250:250);
 const undone=R.execute(done.game,'host',cmd(done.game,'undo-all-in'),now);assert.ok(undone.ok,undone.reason);
 assert.deepEqual(undone.game.state.pokemonRecords,initial.state.pokemonRecords);
 assert.deepEqual(undone.game.state.players.map(p=>p.balance),initial.state.players.map(p=>p.balance));
 assert.deepEqual(tax.current(undone.game.state),tax.current(initial.state));
});
for(const protect of [true,false])test('All In correction reverses Signing Bonus, Presence decision and buff in order: '+protect,()=>{
 const initial=fixture();designate(initial);initial.activity=[];
 Object.assign(require('./double-major-test-fixture')(initial.state,'a','Ace Trainer'),{presence:2,presenceGymKey:'Kanto:G1',lifetimeGyms:9});
 const g=begin(initial,'signing-bonus'),roll=g.victoryRoad.rolls[0],event=tax.pending(g.state);
 assert.equal(event.payload.effectName,'All In');assert.equal(R.execute(g,'a',cmd(g,'confirm-all-in'),now).ok,false);
 const answer=require('../perk-commands').createHandler().execute(g,'a',{command:'tax-collector-answer',targetId:event.id,protect,playerId:'a',requestId:'answer',expectedVersion:g.version},now);
 assert.ok(answer.ok,answer.error);
 const done=R.execute(answer.game,'a',cmd(answer.game,'confirm-all-in'),now);assert.ok(done.ok,done.reason);
 assert.equal(done.game.state.players[0].balance,protect?11000:10250);
 assert.ok(C.view(done.game,roll,'host').undoConsequence);
 const partial=R.execute(done.game,'host',cmd(done.game,'undo-all-in'),now);assert.ok(partial.ok,partial.reason);
 const saved=JSON.parse(JSON.stringify(partial.game));
 assert.equal(saved.state.pokemonRecords[0].effectBuffs.length,3);
 assert.equal(saved.victoryRoad.allInRecords[roll.id].status,'pending');
 assert.ok(C.view(saved,roll,'host').canUndo);
 assert.equal(R.execute(saved,'host',cmd(saved,'undo-all-in',[],'undo-grant'),now).ok,false);
 const decisionId=saved.undoFoundation.decisions.at(-1).id;
 const reopened=require('../undo-commands').execute(saved,'host',{command:'undo',decisionId,requestId:'answer-undo',expectedVersion:saved.version},now);
 assert.ok(reopened.ok,reopened.error);assert.equal(tax.pending(reopened.game.state).id,event.id);
 const restored=R.execute(reopened.game,'host',cmd(reopened.game,'undo-all-in',[],'undo-grant'),now);assert.ok(restored.ok,restored.reason);
 assert.deepEqual(restored.game.state.pokemonRecords,initial.state.pokemonRecords);
 assert.deepEqual(restored.game.state.players.map(p=>p.balance),initial.state.players.map(p=>p.balance));
 assert.deepEqual(tax.current(restored.game.state),tax.current(initial.state));
 assert.equal(restored.game.victoryRoad.allInRecords[roll.id].outcome,'signing-bonus');
});
test('All In Repo offers Vulture, and correcting its release removes the pending choice',()=>{
 const initial=fixture();Object.assign(initial.state.players.find(p=>p.id==='b'),{perks:['Vulture'],balance:2000});
 const g=begin(initial,'repo');const result=R.execute(g,'a',cmd(g,'confirm-all-in'),now);assert.equal(result.ok,true,result.reason);
 const done=JSON.parse(JSON.stringify(result.game)),event=done.state.interactionEvents.find(e=>e.sourceType==='vulture-choice');
 assert.deepEqual(event.payload.releasedIds,['amon']);
 const pass=require('../perk-vulture').execute(done,'b',{command:'pass',activityId:event.id,playerId:'b',requestId:'pass',expectedVersion:done.version},now);
 assert.equal(pass.ok,true,pass.error);
 assert.equal(R.execute(pass.game,'host',cmd(pass.game,'undo-all-in'),now).ok,false);
 const corrected=R.execute(done,'host',cmd(done,'undo-all-in'),now);assert.equal(corrected.ok,true,corrected.reason);
 assert.equal(corrected.game.state.pokemonRecords.find(p=>p.id==='amon').status,'Active');
 assert.equal(corrected.game.state.interactionEvents.some(e=>e.id===event.id),false);
});
for(const outcome of A.outcomes)test('All In '+outcome+' production command, retry/reload and guarded exact undo',()=>{
 const original=fixture();original.state.classStateByPlayerId||={};
 for(const p of original.state.players){Object.assign(p,{trainerClass:'Ace Trainer',trainerClassInstanceId:'ace-'+p.id});original.state.classStateByPlayerId[p.id]={className:'Ace Trainer',instanceId:'ace-'+p.id,presence:2,presenceGymKey:original.state.series+':G'+original.state.gym};}
 const counters=structuredClone(original.state.classStateByPlayerId),g=begin(original,outcome),saved=g.victoryRoad.allInRecords[g.victoryRoad.rolls[0].id];assert.equal(saved.outcome,outcome);assert.equal(original.state.pokemonRecords[0].effectBuffs.length,0);assert.deepEqual(g.state.classStateByPlayerId,counters);
 assert.equal(R.execute(g,'a',cmd(g,'choose-risk',[{mode:'cash'}]),now).ok,false);
 const command=cmd(g,'confirm-all-in',outcome==='hostage-situation'?[{playerId:'b'}]:[]),r=R.execute(g,'a',command,now);assert.equal(r.ok,true,r.reason);
 const loaded=JSON.parse(JSON.stringify(r.game));assert.equal(R.execute(loaded,'a',command,now).duplicate,true);assert.equal(loaded.victoryRoad.rolls[0].rewardStatus,'completed');assert.deepEqual(loaded.state.classStateByPlayerId,counters);
 const p=loaded.state.pokemonRecords.find(p=>p.id==='amon'),trap=loaded.state.lingeringStatuses.find(s=>s.payload?.allIn);assert.equal(p.effectBuffs.length,3);
 if(outcome==='repo'){assert.equal(p.status,'Released');assert.notEqual(p.unrecoverable,true);}
 if(outcome==='signing-bonus')assert.equal(loaded.state.players[0].balance,11000);
 if(outcome==='sweetheart-deal')assert.equal(trap.payload.coveredGyms,2);
 if(outcome==='hostage-situation'){assert.equal(p.trainerId,'b');assert.equal(loaded.state.rosterLoans[0].originalLenderId,'a');assert.equal(require('../roster-loans').active(loaded.state,p.id),true);}
 if(outcome==='bad-contract'){assert.equal(trap.payload.curseImmune,false);const curse=loaded.state.lingeringStatuses.find(s=>s.payload?.allInBadContract);assert.ok(curse);assert.equal(curse.applicationScope,'rosterInstance');assert.deepEqual(curse.affectedRosterInstanceIds,['amon']);}
 const forged=structuredClone(loaded.state);forged.pokemonRecords.find(p=>p.id==='amon').effectBuffs=[];assert.ok(require('../victory-road-risk').snapshotConflict(loaded,forged));
 const undone=R.execute(loaded,'host',cmd(loaded,'undo-all-in'),now);assert.equal(undone.ok,true,undone.reason);assert.deepEqual(undone.game.state.pokemonRecords,original.state.pokemonRecords);assert.equal(undone.game.state.players[0].balance,1000);assert.deepEqual(undone.game.state.classStateByPlayerId,counters);
 const record=undone.game.victoryRoad.allInRecords[saved.rollId];assert.equal(record.status,'undone');const replay=C.execute(undone.game,'a',cmd(undone.game,'begin-all-in',[record.choice],'restore'),now,{random:()=>{throw Error('No redraw');}});assert.equal(replay.ok,true,replay.reason);assert.equal(replay.game.victoryRoad.allInRecords[saved.rollId].outcome,outcome);
});
test('All In refuses unauthorized, stale and forged confirmation atomically; host can confirm saved outcome',()=>{
 const g=begin(fixture(),'hostage-situation'),before=structuredClone(g);
 for(const [user,c] of [['stranger',cmd(g,'confirm-all-in',[{playerId:'b'}])],['a',{...cmd(g,'confirm-all-in',[{playerId:'b'}]),expectedVersion:-1}],['a',cmd(g,'confirm-all-in',[{playerId:'a'}])],['a',{...cmd(g,'confirm-all-in',[{playerId:'b'}]),outcome:'signing-bonus'}]])assert.equal(R.execute(g,user,c,now).ok,false);
 assert.deepEqual(g,before);assert.equal(R.execute(g,'host',cmd(g,'confirm-all-in',[{playerId:'b'}]),now).ok,true);
});
test('Hostage returns current transformed Pokémon from third holder after two results; All In remains',()=>{
 let g=begin(fixture(),'hostage-situation');g=R.execute(g,'a',cmd(g,'confirm-all-in',[{playerId:'b'}]),now).game;
 const p=g.state.pokemonRecords[0];p.trainerId='c';p.name='Abra';p.effectBuffs.push({id:'later',type:'levelBonus',amount:2});
 g.state.gym=3;g.state.gymResults.push({series:'Kanto',gym:2,finalizedAt:now},{series:'Kanto',gym:3,finalizedAt:now});
 let s=require('../roster-loans').settle(g.state,now).state;s=A.settle(s,now).state;
 assert.equal(s.pokemonRecords[0].trainerId,'a');assert.equal(s.pokemonRecords[0].name,'Abra');assert.equal(s.pokemonRecords[0].effectBuffs.length,4);assert.equal(s.lingeringStatuses[0].status,'active');assert.equal(s.rosterLoans[0].status,'completed');assert.deepEqual(require('../roster-loans').settle(s,now).patch.changes,[]);
});
module.exports={fixture,begin,cmd};
test('Bad Contract Silencing offers the exact owner a Transformation after reload',()=>{
 const g=begin(fixture(),'bad-contract');
 const record=g.victoryRoad.allInRecords[g.victoryRoad.rolls[0].id];
 record.curseName='Silencing';
 require('./double-major-test-fixture')(g.state,'a','Fairy Tale Girl');
 const r=R.execute(g,'a',cmd(g,'confirm-all-in'),now);
 assert.ok(r.ok,r.reason);
 const offer=require('../class-fairy-tale').view(JSON.parse(JSON.stringify(r.game)),'a');
 assert.equal(offer?.name,g.state.pokemonRecords[0].name);
 assert.ok(offer.key);
});
for(const curseName of ['Toxic Orb','Iron Ball','Flame Orb','Imprison','Silencing','Haze','Devolve','Inverse Candy'])test('Bad Contract '+curseName+' remains exact-instance and preserves development',()=>{
 let g=begin(fixture(),'bad-contract'),record=g.victoryRoad.allInRecords[g.victoryRoad.rolls[0].id];record.curseName=curseName;
 const r=R.execute(g,'a',cmd(g,'confirm-all-in'),now);assert.equal(r.ok,true,r.reason);
 const E=require('../token-control-effects'),status=r.game.state.lingeringStatuses.find(s=>s.payload?.allInBadContract);assert.ok(status,curseName);
 assert.equal(E.statusAffectsPokemon(status,r.game.state.pokemonRecords[1],{state:r.game.state,series:'Kanto',gym:1,phase:'battle-results'}),false);
 assert.equal(r.game.state.pokemonRecords[0].effectBuffs.length,3);
});
for(const awardGym of [8,9])test('Hostage actual Series transition from Gym '+awardGym+' preserves only the loaned identity and independent trap',()=>{
 let source=begin(fixture(),'hostage-situation');source=R.execute(source,'a',cmd(source,'confirm-all-in',[{playerId:'b'}]),now).game;
 const g=require('./series-transition-fixture')();g.state.players=source.state.players;g.state.pokemonRecords=source.state.pokemonRecords;g.state.lingeringStatuses=source.state.lingeringStatuses;g.state.rosterLoans=source.state.rosterLoans;
 g.state.lingeringStatuses[0].gym=awardGym;g.state.rosterLoans[0].awardGym=awardGym;g.state.seriesCarryoverChoices.Kanto=Object.fromEntries(g.state.players.map(p=>[p.id,{pokemonIds:require('../series-carryover-rules').candidates(g.state,p.id).slice(0,6).map(mon=>mon.id)}]));g.victoryRoad.rolls=g.state.players.map(p=>({series:'Kanto',gym:9,playerId:p.id,resultId:'r9',stage:'completed'}));Object.assign(g.state.gymResults[0],{finalizedAt:now});
 const r=require('../series-transition-commands').execute(g,'host',{command:'finalize-series',nextSeries:'Johto',expectedVersion:1,requestId:'next'},now);assert.equal(r.ok,true,r.error);
 let s=JSON.parse(JSON.stringify(r.game.state)),p=s.pokemonRecords.find(p=>p.id==='amon');assert.equal(p.trainerId,'b');assert.equal(p.status,'Active');assert.equal(s.pokemonRecords.filter(p=>p.id==='amon').length,1);assert.equal(p.effectBuffs.length,3);
 for(let gym=1;gym<=(awardGym===8?1:2);gym++){s.gym=gym;s.gymResults.push({series:'Johto',gym,finalizedAt:now});s=require('../roster-loans').settle(s,now).state;s=A.settle(s,now).state;}
 assert.equal(s.pokemonRecords.find(p=>p.id==='amon').trainerId,'a');assert.equal(s.lingeringStatuses[0].status,'active');assert.equal(s.rosterLoans[0].status,'completed');
});
test('Hostage Graveyard prohibition rejects forged sacrifice without compensation; Repo restores normally',()=>{
 let g=begin(fixture(),'hostage-situation');g=R.execute(g,'a',cmd(g,'confirm-all-in',[{playerId:'b'}]),now).game;
 g.state.gym=2;g.state.currentPhase='action';g.state.phaseState['Kanto:G2']={currentPhase:'action'};g.state.actionServiceSessions=[];
 const timing=require('../provisional-declaration-runtime'),G=require('../graveyard-commands');timing.actionGymState(g.state,{create:true}).turnOrderPlayerIds=['b'];timing.reserveDestination(g.state,{playerId:'b',locationId:'graveyard',serviceId:'graveyard-visit',actionNumber:1,requestId:'reserve'},now);
 let r=G.execute(g,'b',{command:'start',playerId:'b',requestId:'start',expectedVersion:g.version},now);assert.equal(r.ok,true,r.error);g=r.game;const before=structuredClone(g);
 r=G.execute(g,'b',{command:'sacrifice',playerId:'b',pokemonIds:['amon'],requestId:'forged',expectedVersion:g.version},now);assert.equal(r.ok,false);assert.match(r.error,/Loan Shark/);assert.deepEqual(g,before);
 let repo=begin(fixture(),'repo');repo=R.execute(repo,'a',cmd(repo,'confirm-all-in'),now).game;repo.state.players[0].balance=20000;repo.state.gym=2;repo.state.currentPhase='action';repo.state.phaseState['Kanto:G2']={currentPhase:'action'};
 timing.actionGymState(repo.state,{create:true}).turnOrderPlayerIds=['a'];timing.reserveDestination(repo.state,{playerId:'a',locationId:'pokemon-center',serviceId:'pokemon-center-visit',actionNumber:1,requestId:'center-reserve'},now);
 const P=require('../pokemon-center-commands');r=P.execute(repo,'a',{command:'start',playerId:'a',requestId:'start-center',expectedVersion:repo.version},now);assert.equal(r.ok,true,r.error);
 r=P.execute(r.game,'a',{command:'restore',playerId:'a',pokemonId:'amon',requestId:'restore',expectedVersion:r.game.version},now);assert.equal(r.ok,true,r.error);assert.equal(r.game.state.pokemonRecords[0].status,'Active');assert.equal(r.game.state.pokemonRecords[0].effectBuffs.length,3);
});
test('Bad Contract honors an attached Substitute without consuming it twice or affecting another copy',()=>{
 let g=begin(fixture(),'bad-contract');const r=g.victoryRoad.allInRecords[g.victoryRoad.rolls[0].id];r.curseName='Toxic Orb';require('../token-control-effects').resolveSubstitutePlacement(g.state,{targetPokemonId:'amon',sourceEffectId:'shield'},{series:'Kanto',gym:1,makeId:()=> 'sub'});
 const result=R.execute(g,'a',cmd(g,'confirm-all-in'),now);assert.equal(result.ok,true,result.reason);assert.equal(result.game.state.lingeringStatuses.find(e=>e.id==='sub').status,'consumed');assert.equal(result.game.state.lingeringStatuses.some(e=>e.payload?.allInBadContract),false);assert.equal(result.game.state.lingeringStatuses.find(e=>e.payload?.allIn).payload.curseImmune,false);
});
test('Mortgage can hand off to All In; pending consequence blocks advancement and earlier rerolls',()=>{
 const g=require('./pandaemonium-test-fixture').fixture('risk',3,'mortgage-the-future'),sample=fixture();g.state.pokemonRecords=sample.state.pokemonRecords;g.state.players=sample.state.players;g.victoryRoad.rolls[0].riskMode='reward';
 const M=require('../victory-road-mortgage'),parent=g.victoryRoad.rolls[0];assert.equal(M.options(g,parent).find(o=>o.gateId==='risk'&&o.sliceId==='all-in').status,'available');
 let n=M.handoff(g,parent.id,{gateId:'risk',sliceId:'all-in'},now).game;const child=n.victoryRoad.rolls.find(r=>r.mortgageParentId);child.riskMode='reward';
 const row=A.candidates(n.state,'a')[0],c={command:'begin-all-in',playerId:'a',rollId:child.id,expectedVersion:n.version,requestId:'child',choices:[{pokemonId:row.pokemonId,move:row.moves[0],ability:row.abilities[0]}]};let r=C.execute(n,'a',c,now,{random:()=>0});assert.equal(r.ok,true,r.reason);n=r.game;
 assert.ok(require('../post-payout-boundary').shopReason(n));assert.throws(()=>require('../post-roll-victory-road').read(n,{kind:'victory-road',rollId:child.id,stage:'slice'}),/committed|claimed/);
 r=R.execute(n,'host',{...c,command:'confirm-all-in',requestId:'finish-child',choices:[]},now);assert.equal(r.ok,true,r.reason);assert.equal(r.game.victoryRoad.rolls.find(r=>r.id===child.id).rewardStatus,'completed');
});

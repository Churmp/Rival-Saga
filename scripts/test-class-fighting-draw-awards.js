'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fixture=require('./fighting-draw-awards-fixture');
const facilities=require('../modifier-facility-commands'),opening=require('../opening-flow-commands'),roulette=require('../modifier-roulette-effects');
let seq=0;const now='2026-12-11T20:00:00Z',key='Kanto:G3';
const bonuses=g=>g.state.pokemonRecords.filter(p=>p.acquisitionMetadata?.ability==='fighting-draw');
function execute(g,kind,undo=false,user='host',requestId='awards-'+(++seq)){
 const body={command:kind==='contest'?(undo?'contest-restart':'contest-pay'):(undo?'undo':'apply'),gymKey:key,modifierId:'mystery-adoption',requestId,expectedVersion:g.version};
 if(kind==='roulette'){
  const next=structuredClone(g);
  try{if(undo)roulette.reverse(next,next.fixturePatch);else next.fixturePatch=roulette.apply(next,{addModifierId:'mystery-adoption',instanceId:'roulette-adoption',grantSelections:next.state.players.map(p=>({playerId:p.id,name:'Machop'}))},now);return {ok:true,game:next};}catch(e){return {ok:false,reason:e.message};}
 }
 if(kind==='contest')delete body.modifierId;
 return (kind==='contest'?opening:facilities).execute(g,user,body,{now,random:()=>0,draw:()=>0,...(kind==='weighted'?{selectedInstanceId:'adoption-selection'}:{})});
}
function run(g,kind,undo=false){const before=structuredClone(g),r=execute(g,kind,undo);assert.equal(r.ok,true,r.reason);assert.deepEqual(g,before);return JSON.parse(JSON.stringify(r.game));}
for(const kind of ['named','weighted','roulette','contest'])for(const secondary of [false,true])test('CA01 '+kind+' '+secondary+': bonus ownership, canonical records, reload, correction and stable replay',()=>{
 let g=fixture(kind,{secondary}),before=structuredClone(g);g=run(g,kind);assert.equal(bonuses(g).length,2);
 const names=bonuses(g).map(p=>[p.trainerId,p.name]);assert.equal(bonuses(g).find(p=>p.trainerId==='a').acquisitionMetadata.classSourceKind,secondary?'secondary':'primary');
 assert.equal(g.state.interactionEvents.length,0);assert.equal(Object.keys(g.fightingDrawReplay).length,2);
 const used=structuredClone(g);bonuses(used)[1].effectBuffs.push({id:'dependent',type:'levelBonus',amount:1});const snapshot=structuredClone(used);
 assert.match(execute(used,kind,true).reason,/later changes/);assert.deepEqual(used,snapshot);
 for(const field of ['teambuilder','serverLockedTeams']){const selected=structuredClone(g);(field==='serverLockedTeams'?selected:selected.state)[field]={slots:[bonuses(g)[0].id]};assert.match(execute(selected,kind,true).reason,/team selections/);}
 g=run(g,kind,true);assert.deepEqual(g.state.pokemonRecords,before.state.pokemonRecords);assert.deepEqual(g.state.players,before.state.players);
 if(kind==='contest'){
  const c=g.gymEventEngine.procedures[0].contest;c.rounds=structuredClone(before.gymEventEngine.procedures[0].contest.rounds);c.results=structuredClone(before.gymEventEngine.procedures[0].contest.results);
 }
 g=run(g,kind);assert.deepEqual(bonuses(g).map(p=>[p.trainerId,p.name]),names);
});
for(const kind of ['named','weighted','roulette','contest'])test('CA01 '+kind+': cash and Type Bounty reverse once for every recipient',()=>{
 let g=fixture(kind);g.state.modifierInstances.push({id:'bounty',modifierId:'type-bounty',gymKey:key,status:'active',parameters:{types:['Fighting','Fire','Water']}});
 const original=g.state.players.map(p=>p.balance);g=run(g,kind);assert.equal(g.state.moneyLedger.filter(p=>p.sourceType==='type-bounty').length,4);
 g=run(g,kind,true);assert.deepEqual(g.state.players.map(p=>p.balance),original);assert.ok(g.state.moneyLedger.every(row=>row.undone));
});
for(const kind of ['named','weighted','roulette','contest'])test('CA01 '+kind+': later recipient exhaustion rolls back all earlier grants and private draws',()=>{
 const g=fixture(kind);for(const [i,p] of require('../class-fighting-draw').pool(g.state,'b').entries())if(p.name!=='Machop')g.state.pokemonRecords.push({id:'existing-'+i,name:p.name,trainerId:'b',status:'Active',rosterType:'Active'});
 if(kind==='contest')g.state.pokemonRecords.push({id:'existing-machop',name:'Machop',trainerId:'b',status:'Active',rosterType:'Active'});
 const before=structuredClone(g),r=execute(g,kind);assert.equal(r.ok,false);assert.match(r.reason,/No eligible Fighting Draw/);assert.deepEqual(g,before);
});
for(const kind of ['named','weighted','contest'])test('CA01 '+kind+': authority, retries and Class suppression',()=>{
 const g=fixture(kind),before=structuredClone(g);assert.equal(execute(g,kind,false,'alice').status,403);assert.deepEqual(g,before);
 const first=execute(g,kind,false,'host','retry');assert.equal(first.ok,true,first.reason);assert.equal(execute(first.game,kind,false,'host','retry').duplicate,true);
 g.state.modifierInstances=[{id:'classless',modifierId:'classless-gym',gymKey:key,status:'active'}];const suppressed=run(g,kind);assert.equal(bonuses(suppressed).length,0);
});
test('CA01 Contest correction removes its own injection from the bonus before reversing the acquisition',()=>{
 const original=fixture('contest'),tax=require('../perk-tax-collector');
 original.state.players.find(p=>p.id==='b').perks=['Tax Collector'];tax.open(original.state);
 tax.current(original.state).marks.push({id:'mark',playerId:'b',targetId:'a',status:'active'});
 let g=run(original,'contest');const bonus=bonuses(g).find(p=>p.trainerId==='a');
 const balances=g.state.players.map(p=>p.balance);assert.deepEqual(tax.current(g.state).charges,[]);
 const offer=require('../frontier-training-data').find(o=>o.id==='move-injection');
 const selection=require('../frontier-training-commands').options(g.state,bonus,offer)[0].name;
 const body={command:'contest-inject',gymKey:key,playerId:'a',targetId:bonus.id,kind:'move',selection,requestId:'inject',expectedVersion:g.version};
 const result=opening.execute(g,'alice',body,{now});
 assert.equal(result.ok,true,result.reason);g=JSON.parse(JSON.stringify(result.game));assert.equal(bonuses(g).find(p=>p.id===bonus.id).effectBuffs.length,1);
 assert.equal(opening.execute(g,'alice',body,{now}).duplicate,true);
 assert.deepEqual(tax.current(g.state).charges.map(c=>c.effectName),['Rival Contest']);
 assert.deepEqual(g.state.players.slice(0,2).map(p=>p.balance),[balances[0]-750,balances[1]+750]);
 const reopened=opening.execute(g,'host',{command:'contest-reopen',gymKey:key,playerId:'a',requestId:'reopen',expectedVersion:g.version},{now});
 assert.ok(reopened.ok,reopened.reason);assert.deepEqual(tax.current(reopened.game.state).charges,[]);
 assert.deepEqual(reopened.game.state.players.map(p=>p.balance),balances);
 g=run(g,'contest',true);assert.equal(bonuses(g).length,0);assert.equal(g.state.pokemonRecords.length,5);
 assert.deepEqual(tax.current(g.state).charges,[]);assert.deepEqual(g.state.players,original.state.players);
});
for(const [kind,prior] of [['move',1],['ability',0],['ability',2]])test('Contest '+kind+' injection in Legacy History with '+prior+' prior Tax Collector payments',()=>{
 const tax=require('../perk-tax-collector'),g=run(fixture('contest'),'contest');
 const target={...g.state.pokemonRecords.find(p=>p.id==='entry-a'),id:'legacy-a',rosterType:'Legacy',effectBuffs:[]};
 g.state.pokemonRecords.push(target,{...target,id:'released-a',status:'Released'});
 const payer=g.state.players.find(p=>p.id==='a'),collector=g.state.players.find(p=>p.id==='b');
 collector.perks=['Tax Collector'];payer.balance=200+prior*750;
 tax.open(g.state);tax.current(g.state).marks.push({id:'contest-mark',playerId:'b',targetId:'a',status:'active'});
 for(let i=0;i<prior;i++)tax.collect(g,[{buff:{type:'levelBonus',duration:'permanent'},playerId:'a',pokemonId:'entry-a',effectName:'Training',applicationId:'prior-'+i}],now);
 const before=structuredClone(g);
 const offer=require('../frontier-training-data').find(o=>o.id===kind+'-injection');
 const selection=require('../frontier-training-commands').options(g.state,target,offer)[0].name;
 const body={command:'contest-inject',gymKey:key,playerId:'a',targetId:target.id,kind,selection,requestId:'legacy-inject',expectedVersion:g.version};
 for(const invalid of [{targetId:'entry-b'},{targetId:'released-a'},{selection:'unknown selection'}]){
   assert.equal(opening.execute(g,'alice',{...body,...invalid},{now}).ok,false);
 }
 const result=opening.execute(g,'alice',body,{now});assert.ok(result.ok,result.reason);assert.deepEqual(g,before);
 const saved=JSON.parse(JSON.stringify(result.game)),state=saved.state,price=prior<2?750:0;
 assert.equal(opening.execute(saved,'alice',body,{now}).duplicate,true);
 const mon=state.pokemonRecords.find(p=>p.id===target.id);
 assert.equal(mon.rosterType,'Legacy');assert.equal(mon.trainerId,'a');assert.equal(mon.effectBuffs.length,1);
 assert.equal(mon.effectBuffs[0].type,kind==='ability'?'abilityGrant':'moveGrant');
 assert.equal(require('../token-control-effects').classifyBeneficialEffect(mon.effectBuffs[0]),'Permanent Buff');
 assert.equal(state.players.find(p=>p.id==='a').balance,200-price);
 assert.equal(state.players.find(p=>p.id==='b').balance,before.state.players.find(p=>p.id==='b').balance+price);
 assert.equal(tax.current(state).charges.length,Math.min(prior+1,2));
 const reopened=opening.execute(saved,'host',{command:'contest-reopen',gymKey:key,playerId:'a',requestId:'reopen',expectedVersion:saved.version},{now});
 assert.ok(reopened.ok,reopened.reason);
 assert.deepEqual(reopened.game.state.pokemonRecords.find(p=>p.id===target.id),target);
 assert.deepEqual(reopened.game.state.moneyLedger,before.state.moneyLedger);
 assert.deepEqual(reopened.game.state.players,before.state.players);
 assert.deepEqual(tax.current(reopened.game.state),tax.current(before.state));
});
test('Contest host correction retracts the injection payment response and preserves unrelated blockers',()=>{
 const g=run(fixture('contest'),'contest'),tax=require('../perk-tax-collector');
 g.state.players.find(p=>p.id==='b').perks=['Tax Collector'];tax.open(g.state);
 tax.current(g.state).marks.push({id:'mark',playerId:'b',targetId:'a',status:'active'});
 Object.assign(require('./double-major-test-fixture')(g.state,'a','Ace Trainer'),{presence:1,presenceGymKey:key,lifetimeGyms:9});
 const pokemon=bonuses(g).find(p=>p.trainerId==='a'),offer=require('../frontier-training-data').find(o=>o.id==='move-injection');
 const selection=require('../frontier-training-commands').options(g.state,pokemon,offer)[0].name;
 const choice=opening.execute(g,'alice',{command:'contest-inject',gymKey:key,playerId:'a',targetId:pokemon.id,kind:'move',selection,requestId:'grant',expectedVersion:g.version},{now});
 assert.ok(choice.ok,choice.reason);
 const saved=JSON.parse(JSON.stringify(choice.game)),response=tax.pending(saved.state);
 assert.ok(response?.payload.payment);
 const body={command:'contest-reopen',gymKey:key,playerId:'a',requestId:'reopen',expectedVersion:saved.version};
 assert.equal(opening.execute(saved,'alice',body,{now}).ok,false);
 const blocked=structuredClone(saved);blocked.state.interactionEvents.push({...response,id:'unrelated-response'});
 assert.match(opening.execute(blocked,'host',body,{now}).reason,/Live Referee/);
 for(const command of ['contest-reopen','contest-restart']){
   const fixed=opening.execute(saved,'host',{...body,command},{now});
   assert.ok(fixed.ok,fixed.reason);assert.equal(tax.pending(fixed.game.state),undefined);
   assert.deepEqual(tax.current(fixed.game.state).charges,[]);assert.equal(fixed.game.state.doubleMajor.byPlayerId.a.presence,1);
   assert.ok(!fixed.game.state.pokemonRecords.find(p=>p.id===pokemon.id)?.effectBuffs?.length);
 }
 assert.equal(tax.pending(saved.state).id,response.id);
});

test('Rival Contest · tied winners privately compare the prize or its Fighting Draw',()=>{
 const initial=fixture('contest'),picks=require('../class-bonus-choice');
 for(const p of initial.state.players.slice(0,2))p.perks=['Lucky Break'];
 let g=run(initial,'contest');
 const view=id=>picks.view(g,[id]);
 const checked=r=>{assert.ok(r.ok,r.error||r.reason);return JSON.parse(JSON.stringify(r.game));};
 const pick=(playerId,choice)=>{
  const user=playerId==='a'?'alice':'bob',input={command:picks.type,playerId,stepId:view(playerId).stepId,choice,requestId:'contest'+ ++seq,expectedVersion:g.version};
  const api=require('../roster-commands');
  assert.equal(api.execute(g,'host',input,now).status,403);
  g=checked(api.execute(g,user,input,now));assert.ok(api.execute(g,user,input,now).duplicate);
 };
 assert.equal(g.state.pokemonRecords.length,initial.state.pokemonRecords.length);
 assert.equal(view('b'),undefined);
 assert.equal(picks.pending(g.state).title,'Rival Contest');
 const paid=g.state.players.map(p=>p.balance),original=view('a').name;
 pick('a','pass');
 assert.equal(g.state.pokemonRecords.at(-1).acquiredSpeciesName,original);
 assert.equal(picks.pending(g.state).title,'Fighting Draw');
 pick('a','compare');pick('a','original');
 assert.equal(picks.pending(g.state).title,'Rival Contest');
 assert.equal(view('a'),undefined);
 pick('b','compare');const extra=view('b').reroll;
 assert.notEqual(extra,original);
 assert.ok(require('../event-contest-rewards').speciesPool(g.state).includes(extra));
 pick('b','reroll');
 assert.equal(g.state.pokemonRecords.find(p=>p.trainerId==='b'&&p.acquisitionMetadata?.sourceType==='rival-contest').acquiredSpeciesName,extra);
 assert.equal(bonuses(g).filter(p=>p.trainerId==='b').length,Number(require('../class-typed-acquisition-pool').matchesType(extra,'Fighting')));
 assert.deepEqual(g.state.players.map(p=>p.balance),paid);
 assert.ok(!execute(g,'contest',true).ok);
 for(let i=0;i<5;i++)g=checked(require('../undo-commands').execute(g,'host',{command:'undo',decisionId:g.undoFoundation.decisions.findLast(d=>d.status==='available').id,
  requestId:'undo'+ ++seq,expectedVersion:g.version},now));
 assert.equal(view('a').name,original);
 g=run(g,'contest',true);
 assert.deepEqual(g.state.pokemonRecords,initial.state.pokemonRecords);
 assert.deepEqual(g.state.players,initial.state.players);
});

for(const kind of ['named','weighted','roulette'])test('Mystery Adoption Lucky Break · '+kind+' · each trainer owns their Pokémon and bonus',()=>{
 const initial=fixture(kind),picks=require('../class-bonus-choice');
 for(const p of initial.state.players)p.perks=['Lucky Break'];
 let game=run(initial,kind);
 const checked=r=>{assert.ok(r.ok,r.error||r.reason);return JSON.parse(JSON.stringify(r.game));};
 const view=id=>picks.view(game,[id]);
 const pick=(playerId,choice)=>{
  const user=playerId==='a'?'alice':'bob',input={command:picks.type,playerId,stepId:view(playerId).stepId,choice,requestId:'adopt'+ ++seq,expectedVersion:game.version};
  game=checked(require('../roster-commands').execute(game,user,input,now));
 };
 assert.equal(game.state.pokemonRecords.length,0);
 assert.equal(picks.pending(game.state).title,'Mystery Adoption');
 assert.ok(!JSON.stringify(game.state.modifierInstances).includes('Machop'));
 assert.equal(view('a').name,'Machop');assert.equal(view('b'),undefined);
 pick('a','pass');
 assert.equal(picks.pending(game.state).title,'Fighting Draw');
 pick('a','compare');const first=view('a').reroll;pick('a','reroll');
 assert.equal(bonuses(game)[0].acquiredSpeciesName,first);
 assert.equal(view('a'),undefined);assert.equal(view('b').name,'Machop');
 pick('b','compare');const extra=view('b').reroll;assert.notEqual(extra,'Machop');
 assert.ok(require('../modifier-mystery-adoption').pool(game.state,'b').some(p=>p.name===extra));
 pick('b','reroll');
 assert.equal(game.state.pokemonRecords.find(p=>p.trainerId==='b').acquiredSpeciesName,extra);
 assert.equal(execute(game,kind,true).ok,false);
 for(let i=0;i<5;i++){
  const d=game.undoFoundation.decisions.findLast(d=>d.status==='available');
  const undone=checked(require('../undo-commands').execute(game,'host',{command:'undo',decisionId:d.id,requestId:'undo'+ ++seq,expectedVersion:game.version},now));
  assert.ok(!require('../modifier-resource-grant-commands').snapshotConflict(game,undone.state,{allowBountyUndo:true,undoDecision:d}));
  game=undone;
 }
 game=run(game,kind,true);
 assert.deepEqual(game.state.pokemonRecords,initial.state.pokemonRecords);
 assert.deepEqual(game.state.players,initial.state.players);
 game=run(game,kind);
 assert.equal(view('a').name,'Machop');
 pick('a','pass');pick('a','compare');assert.equal(view('a').reroll,first);
});

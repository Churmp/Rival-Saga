'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const rescue=require('../class-rescue-shelter');
const secondary=require('./double-major-test-fixture');
function fixture(){return {series:'Kanto',gym:3,seriesOrder:['Kanto','Johto'],players:[{id:'owner',name:'Owner',balance:1000,pokemonIds:['mon']},{id:'breeder',name:'Breeder',trainerClass:'Breeder',balance:2000,pokemonIds:[]}],
  pokemonRecords:[{id:'mon',trainerId:'owner',name:'Pikachu',currentSpecies:'Pikachu',status:'Active',rosterType:'Active',effectBuffs:[{id:'old',type:'levelBonus',amount:2}]}],moneyLedger:[]};}
function source(state,kind='buyback'){return {id:'release-source',kind,playerId:'owner',pokemonId:'mon',recoverable:true,voluntary:true,series:state.series,gym:state.gym};}
function intercepted(state=fixture()){return rescue.commitResolved(state,rescue.prepare(state,source(state)),'breeder','now');}
test('pre-release interception transfers exact development into Daycare and negates benefit without releasing',()=>{
  const original=fixture(),before=structuredClone(original),boundary=rescue.prepare(original,source(original));
  assert.deepEqual(boundary.eligiblePlayerIds,['breeder']);assert.deepEqual(original,before);
  const r=rescue.commitResolved(original,boundary,'breeder','now'),p=r.state.pokemonRecords[0];
  assert.equal(r.sourceResult,'negated');assert.equal(p.id,'mon');assert.equal(p.trainerId,'breeder');assert.equal(p.rosterType,'Daycare');
  assert.equal(p.releasedAt,undefined);assert.equal(p.releasedByEffectId,undefined);assert.deepEqual(p.effectBuffs,before.pokemonRecords[0].effectBuffs);
  assert.deepEqual(r.state.players.map(p=>p.balance),[1000,2000]);assert.deepEqual(r.state.moneyLedger,[]);
  assert.equal(require('../perk-vulture').open({state:r.state},source(original),['mon'],'now'),undefined);
  assert.deepEqual(original,before);
  assert.equal(rescue.commitResolved(r.state,boundary,'breeder','retry').duplicate,true);
  assert.throws(()=>rescue.commitResolved(r.state,{...boundary,source:{...boundary.source,pokemonId:'new'}},'breeder','retry'));
});
test('unrecoverable, forced, already-released and changed targets cannot enter Shelter',()=>{
  for(const change of [s=>s.kind='purge',s=>s.kind='graveyard',s=>s.kind='fusion',s=>s.kind='host-release',s=>s.recoverable=false,s=>s.voluntary=false]){
    const state=fixture(),s=source(state);change(s);assert.throws(()=>rescue.prepare(state,s));
  }
  for(const change of [p=>p.status='Released',p=>p.unrecoverable=true,p=>p.rental=true,p=>p.trainerId='breeder',p=>p.breederStatus={status:'Daycare'}]){
    const state=fixture();change(state.pokemonRecords[0]);assert.throws(()=>rescue.prepare(state,source(state)));
  }
  const state=fixture(),boundary=rescue.prepare(state,source(state));state.pokemonRecords[0].effectBuffs.push({id:'later'});
  assert.throws(()=>rescue.commitResolved(state,boundary,'breeder','now'),/changed/);
});
test('once per Gym receipt survives Class loss/reacquisition and undo restores the exact source',()=>{
  const before=fixture(),r=intercepted(before),saved=JSON.parse(JSON.stringify(r.state));
  assert.equal(rescue.available(saved,'breeder'),false);
  saved.players[1].trainerClass='Professor';saved.players[1].trainerClass='Breeder';assert.equal(rescue.available(saved,'breeder'),false);
  assert.equal(rescue.reason(saved,r.patch),'');assert.deepEqual(rescue.reverse(saved,r.patch),before);
  saved.pokemonRecords[0].effectBuffs.push({id:'later'});assert.ok(rescue.reason(saved,r.patch));assert.throws(()=>rescue.reverse(saved,r.patch));
  saved.gym=4;assert.equal(rescue.available(saved,'breeder'),true);
});
test('copied/suppressed Class access is shared; ordinary Sticky Hold still prevents theft',()=>{
  const s=fixture();s.players[1].trainerClass='Professor';secondary(s,'breeder','Breeder');assert.equal(rescue.available(s,'breeder'),true);
  s.modifierInstances[0].suppressed=true;assert.equal(rescue.available(s,'breeder'),false);
  const state=fixture();state.players[0].perks=['Sticky Hold'];const before=structuredClone(state),r=intercepted(state);
  assert.equal(r.blocked,true);assert.equal(r.sourceResult,'resume');assert.deepEqual(r.state,before);assert.equal(rescue.available(r.state,'breeder'),true);
});
test('next Gym returns once with normal Levels and a saved legal TM choice, including Series rollover',()=>{
  for(const gym of [3,9]){
    const s=fixture();s.gym=gym;const caught=intercepted(s);
    assert.equal(rescue.returnDue(caught.state,'early').state,caught.state);
    const next=structuredClone(caught.state);if(gym===9){next.series='Johto';next.gym=1;}else next.gym++;
    next.players[1].trainerClass='Professor';
    const r=rescue.returnDue(next,'next-gym');assert.equal(r.returned.length,1);
    assert.equal(r.state.pokemonRecords[0].rosterType,'Active');assert.equal(r.state.pokemonRecords[0].breederStatus,null);
    assert.equal(r.state.pokemonRecords[0].effectBuffs.at(-1).amount,3);assert.ok(r.returned[0].choices.length);
    assert.equal(rescue.returnDue(r.state,'again').state,r.state);
    assert.deepEqual(rescue.reverse(r.state,r.patch),next);
  }
});
test('TM choice validates owner and saved legality, survives reload and requires ordered undo',()=>{
  const caught=intercepted();const s=structuredClone(caught.state);s.gym++;
  const returned=rescue.returnDue(s,'return'),offer=returned.returned[0],name=offer.choices[0].name;
  assert.throws(()=>rescue.chooseTm(returned.state,offer.id,'owner',name,'now'));
  assert.throws(()=>rescue.chooseTm(returned.state,offer.id,'breeder','Made Up Move','now'));
  const chosen=rescue.chooseTm(JSON.parse(JSON.stringify(returned.state)),offer.id,'breeder',name,'now');
  assert.deepEqual(chosen.state.pokemonRecords[0].effectBuffs.at(-1).moveNames,[name]);
  assert.equal(rescue.chooseTm(chosen.state,offer.id,'breeder',name,'retry').duplicate,true);
  assert.throws(()=>rescue.chooseTm(chosen.state,offer.id,'breeder','Made Up Move','retry'));
  assert.ok(rescue.reason(chosen.state,returned.patch));
  const unchosen=rescue.reverse(chosen.state,chosen.patch);assert.deepEqual(unchosen,returned.state);
  assert.deepEqual(rescue.reverse(unchosen,returned.patch),s);
});
test('a second Breeder cannot steal the same intercepted choice and unrelated records survive correction',()=>{
  const s=fixture();s.players.push({id:'second',trainerClass:'Breeder',balance:1234});
  s.pokemonRecords.push({id:'other',trainerId:'owner',name:'Eevee',status:'Active',rosterType:'Active'});
  const boundary=rescue.prepare(s,source(s));assert.deepEqual(boundary.eligiblePlayerIds,['breeder','second']);
  const claimed=rescue.commitResolved(s,boundary,'breeder','now');
  assert.throws(()=>rescue.commitResolved(claimed.state,boundary,'second','later'),/another choice/);
  const changed=structuredClone(claimed.state);changed.pokemonRecords[1].note='unrelated development';
  const restored=rescue.reverse(changed,claimed.patch);
  assert.equal(restored.pokemonRecords[1].note,'unrelated development');
  assert.equal(restored.pokemonRecords[0].trainerId,'owner');
});
test('no due Shelter return does not normalize or copy unrelated state',()=>{
  const s=fixture(),result=rescue.returnDue(s,'now');assert.equal(result.state,s);assert.deepEqual(result.patch.changes,[]);
});
test('roster command authenticates returned TM and host correction reopens the saved reward',()=>{
  const state=intercepted().state;state.gym++;state.phaseState={};state.players[1].siteUserId='breeder-user';
  const tax=require('../perk-tax-collector');state.players[0].perks=['Tax Collector'];tax.open(state);
  const {state:returned,returned:[offer]}=rescue.returnDue(state,'opening');
  assert.equal(returned.pokemonRecords[0].effectBuffs.at(-1).amount,3);
  assert.deepEqual(tax.current(returned).charges,[]);
  tax.current(returned).marks.push({id:'mark',playerId:'owner',targetId:'breeder',status:'active'});
  const game={state:returned,version:5,members:[{userId:'host',role:'owner'},{userId:'breeder-user',role:'player'}]};
  const c={command:'shelter-tm',playerId:'breeder',returnId:offer.id,moveName:offer.choices[0].name,requestId:'pick',expectedVersion:5};
  const roster=require('../roster-commands'),undo=require('../undo-commands');
  assert.equal(roster.execute(game,'host',c,'now').status,403);
  const opening=structuredClone(game);
  opening.state.currentPhase='start';
  opening.state.phaseState={'Kanto:G4':{currentPhase:'start'}};
  const take=require('../trainer-control').change(opening,{id:'host'},{command:'take',playerId:'breeder',requestId:'take',expectedVersion:5},'now');
  assert.ok(take.changed);
  const delegated={...c,expectedVersion:opening.version};
  assert.equal(roster.execute(opening,'breeder-user',delegated,'now').status,403);
  const picked=roster.execute(opening,'host',delegated,'now');
  assert.ok(picked.ok,picked.error);
  assert.equal(roster.execute(picked.game,'host',delegated,'now').duplicate,true);
  const r=roster.execute(game,'breeder-user',c,'now');assert.ok(r.ok,r.error);
  const saved=JSON.parse(JSON.stringify(r.game));assert.equal(roster.execute(saved,'breeder-user',c,'now').duplicate,true);
  assert.deepEqual(saved.state.players.map(p=>p.balance),[1750,1250]);
  assert.deepEqual(tax.current(saved.state).charges.map(c=>c.applicationId),[offer.sourceEffectId]);
  assert.ok(roster.snapshotConflict(game,saved.state));
  const u={command:'undo',decisionId:saved.undoFoundation.decisions.at(-1).id,requestId:'reverse',expectedVersion:saved.version};
  assert.equal(undo.execute(saved,'breeder-user',u,'later').status,403);
  const reversed=undo.execute(saved,'host',u,'later');assert.ok(reversed.ok,reversed.error);
  assert.deepEqual(reversed.game.state.effectOperations,returned.effectOperations);
  assert.deepEqual(reversed.game.state.players.map(p=>p.balance),[1000,2000]);assert.deepEqual(tax.current(reversed.game.state).charges,[]);
  assert.deepEqual(reversed.game.state.pokemonRecords,returned.pokemonRecords);
});

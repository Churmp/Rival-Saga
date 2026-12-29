'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const sage=require('../class-sage-sabotage');
const reload=g=>JSON.parse(JSON.stringify(g));
const now='2026-12-20T20:00:00Z';
function fixture(){
  const g=require('./prop-juggle-fixture')(),s=g.state;
  s.players[0].trainerClass=s.classStateByPlayerId.ninja.className='Sage';
  s.pokemonRecords[1].sageBlessings=1;
  s.pokemonRecords[2].sageBlessings=2;
  return g;
}
function curse(g,id,owners=['aroma'],token='toxic-curse'){
  const e={id,actorPlayerId:'third',status:'open',phase:'battle',series:'Kanto',gym:3,payload:{tokenId:token,targetPlayerId:owners[0]}};
  g.state.interactionEvents.push(e);
  sage.declare(g,e,require('../token-effect-contract').definitionFor(token),owners);
  return e;
}
for(const count of [0,1,2])test('Intercession grants immediate Blessing '+(count+1)+' once from the first qualifying declaration',()=>{
  const g=fixture();
  curse(g,'self',['ninja']);curse(g,'purge',['aroma'],'purge-curse');curse(g,'other',['aroma'],'rare-candy');
  assert.equal(sage.pending(g),false);
  const root=curse(g,'curse');
  root.payload.targetPlayerId='ninja';
  const o=sage.view(g,'ninja'),p=o.pokemon[count];
  assert.equal(o.sourceId,'curse');
  const cmd={command:'sage-intercession',sourceId:o.sourceId,playerId:'ninja',pokemonId:p.id,reward:p.options[0]||'',expectedVersion:g.version,requestId:'bless'};
  assert.equal(sage.execute(g,'host',cmd,now).status,403);
  for(const bad of [{sourceId:'other'},{reward:'Wonder Guard'},{pokemonId:'a-1'},{expectedVersion:-1}])
    assert.equal(sage.execute(g,'ninja-user',{...cmd,...bad},now).ok,false);
  const r=sage.execute(g,'ninja-user',cmd,now);
  assert.ok(r.ok,r.error);
  const saved=reload(r.game),rec=saved.state.pokemonRecords[count];
  assert.equal(rec.sageBlessings,count+1);
  assert.equal(rec.effectBuffs.filter(b=>b.sourceName==='Divine Favor').length,count?2:1);
  assert.ok(sage.execute(saved,'ninja-user',cmd,now).duplicate);
  assert.equal(sage.pending(saved),false);
  const d=saved.undoFoundation.decisions.at(-1);
  const corrected=reload(saved);
  assert.equal(sage.reason(corrected,d),'');sage.reverse(corrected,d);
  assert.deepEqual(corrected.state.pokemonRecords,g.state.pokemonRecords);
  assert.ok(sage.pending(corrected));
  const e=saved.state.interactionEvents.find(e=>e.id==='curse');
  e.resolution='negated';e.status='resolved';
  curse(saved,'again');assert.equal(sage.pending(saved),false);
  assert.ok(sage.reason(saved,d));
});
test('Only brought uncapped recipients qualify, even when harmed earlier',()=>{
  const g=fixture(),s=g.state;
  s.pokemonRecords[1].sageBlessings=3;
  s.battleTeams['Kanto:G3'].ninja.lockedSlots.pop();
  s.lingeringStatuses=[{id:'harm',actorPlayerId:'third',type:'curse-toxic-orb',series:s.series,gym:s.gym,affectedRosterInstanceIds:['n-1']}];
  curse(g,'root');assert.deepEqual(sage.view(g,'ninja').pokemon.map(p=>p.id),['n-1']);
  s.phaseState['Kanto:G3'].battlePhase.substep='rivalBattles';
  assert.equal(sage.view(g,'ninja'),undefined);
});

test('Martyrdom preview isolates current Sabotage recipients and excludes Sage, shields and earlier effects',()=>{
  const g=fixture(),s=g.state;
  const e=curse(g,'root');
  Object.assign(e,{status:'resolved',resolution:'resolved'});
  e.payload.persistentStateIds=['curse','other','embargo','protected'];
  g.refereeDeclarationReceipts={root:{sabotageGym:'Kanto:G3'}};
  const base={sourceEffectId:'root',series:'Kanto',gym:3,phase:'battle',status:'active',type:'curse-toxic-orb',isCurse:true,applicationScope:'selectedRosterInstances'};
  s.lingeringStatuses=[
    {...base,id:'curse',affectedRosterInstanceIds:['a-1','a-2','n-1'],excludedRosterInstanceIds:['a-2']},
    {...base,id:'other',sourceEffectId:'old',affectedRosterInstanceIds:['t-1']},
    {...base,id:'protected',status:'consumed',affectedRosterInstanceIds:['t-1']},
    {...base,id:'embargo',type:'embargo',isCurse:false,targetPlayerId:'third'}
  ];
  const martyr=require('../class-martyrdom');
  assert.deepEqual(martyr.candidates(reload(g),'ninja'),[{statusId:'curse',trainerId:'aroma',pokemonId:'a-1'},{statusId:'embargo',trainerId:'third'}]);
  assert.deepEqual(martyr.candidates(g,'third'),[]);
  e.resolution='negated';assert.deepEqual(martyr.candidates(g,'ninja'),[]);
  e.resolution='resolved';g.refereeDeclarationReceipts.root.sabotageGym='Kanto:G2';
  assert.deepEqual(martyr.candidates(g,'ninja'),[]);
});
test('Martyrdom quote uses Forced Payment and nets Sage income against debt without spending',()=>{
  const s=fixture().state;
  s.players[0].balance=-100;s.players[1].balance=500;
  const {debit,credit}=require('../class-martyrdom').payment(s,'aroma','ninja',2);
  assert.equal(debit.paymentType,'Forced Payment');
  assert.equal(debit.balanceAfter,-3500);assert.equal(credit.balanceAfter,3900);
  assert.equal(s.players[1].balance,500);
});
for(const whole of [true,false])test('Referee correction '+(whole?'returns the Curse and Blessing together':'keeps the declaration and Blessing'),()=>{
  const g=require('./class-compensation-fixture').fixture('toxic-curse','Toxic Orb'),s=g.state,e=s.interactionEvents[0];
  g.members=[{userId:'host',role:'owner'},{userId:'owner',role:'player'}];
  Object.assign(s.players[2],{siteUserId:'owner',trainerClass:'Sage',trainerClassInstanceId:'sage'});
  s.classStateByPlayerId.c={className:'Sage',instanceId:'sage'};
  s.pokemonRecords.push({id:'partner',name:'Abra',trainerId:'c',status:'Active',rosterType:'Active'});
  e.phase=s.phase=s.currentPhase='battle';
  s.phaseState={'Kanto:G1':{currentPhase:'battle',flowState:'sabotage',battlePhase:{substep:'sabotage'}}};
  s.battleTeams={'Kanto:G1':{c:{locked:true,lockedSlots:[{pokemonRecordId:'partner',setSnapshot:{moves:['Psychic']}}]}}};
  sage.declare(g,e,require('../token-effect-contract').definitionFor('toxic-curse'),['b']);
  const pick=sage.execute(g,'owner',{requestId:'pick',expectedVersion:g.version,playerId:'c',sourceId:'root',pokemonId:'partner',reward:''},now);
  assert.ok(pick.ok,pick.error);
  const ready=require('./referee-response-fixture').passAll(reload(pick.game));
  const result=require('../referee-resolution-command').apply(ready,{requestId:'finish',activityId:'root',promptId:'event:root',playerId:'a',expectedVersion:ready.version},now);
  assert.ok(result.ok,result.error);
  const saved=reload(result.game),d=saved.undoFoundation.decisions.at(-1);
  const undo=require('../undo-commands').execute(saved,'host',{command:whole?'undo-referee-use':'undo',decisionId:d.id,requestId:'reverse',expectedVersion:saved.version},now);
  assert.ok(undo.ok,undo.error||undo.reason);
  const p=undo.game.state.pokemonRecords.find(p=>p.id==='partner');
  assert.equal(p.sageBlessings,whole?undefined:1);
  assert.equal(!!undo.game.sageIntercessions[0].choiceId,!whole);
  assert.equal(sage.pending(undo.game),false);
});
test('A capped party never stalls play, and suppression or Class replacement cannot create a delayed Intercession',()=>{
  const g=fixture(),s=g.state;
  for(const p of s.pokemonRecords)p.sageBlessings=3;
  curse(g,'capped');assert.equal(sage.pending(g),false);
  const other=fixture(),r=other.state.classStateByPlayerId.ninja;
  r.frozenAbilities=[{abilityId:'sage.intercession',instanceId:r.instanceId}];
  curse(other,'frozen');delete r.frozenAbilities;
  assert.equal(sage.pending(other),false);
  curse(other,'live');assert.equal(sage.pending(other),true);
  r.instanceId=other.state.players[0].trainerClassInstanceId='another';
  assert.equal(sage.pending(other),false);
  curse(other,'late');assert.equal(sage.pending(other),false);
});

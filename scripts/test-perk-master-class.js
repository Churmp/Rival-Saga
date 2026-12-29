'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const perks=require('../perk-commands');
const classes=require('../class-ability-source'),registry=require('../class-copy-registry');
const now='2026-12-27T17:00:00Z',reload=g=>JSON.parse(JSON.stringify(g));
function fixture(){
  const choices=require('../team-access-context').perkDefinitions.filter(d=>['master-class','quest-log','flex-slot'].includes(d.id))
    .map(d=>({perkId:d.id,perkName:d.name,tier:d.tier,description:d.description,isConsumable:d.isConsumable,uses:d.uses}));
  return {version:1,id:'scholar',members:[{userId:'host',role:'owner'}],state:{
    series:'Kanto',gym:1,players:[{id:'a',siteUserId:'alice',name:'A',balance:10000,inventory:[]}],
    perkSystem:{assignments:[],pendingRolls:[{rollId:'offer',playerId:'a',choices,claimed:false}]},
    interactionEvents:[],log:[],pokemonRecords:[],phaseState:{'Kanto:G1':{currentPhase:'battle-results',flowState:'victoryRoad'}},
    gymResults:[{id:'r',key:'Kanto:G1',finalizedAt:now,placements:[{playerId:'a',rank:1}]}]}};
}
const claim={command:'claim',playerId:'a',perkId:'master-class',rollId:'offer',abilityId:'rich-kid.loan',expectedVersion:1,requestId:'claim'};
function ok(result){assert.ok(result.ok,result.reason||result.error);return result.game;}

const choose=(g,abilityId)=>reload(ok(perks.execute(g,'alice',{...claim,abilityId},now)));
test('Master Class accepts exactly the copy registry, including unoccupied Classes, without granting siblings or acquisition rewards',()=>{
  for(const ability of Object.values(registry)){
    const g=fixture();
    const r=perks.execute(g,'alice',{...claim,abilityId:ability.id},now);
    assert.equal(r.ok,ability.copyEligible,ability.id+' '+r.error);
    if(!r.ok)continue;
    const s=reload(r.game.state);
    assert.equal(classes.forAbility(s,'a',ability.id)?.masterAbilityId,ability.id);
    assert.equal(classes.forNative(s,'a',ability.id),undefined);
    assert.deepEqual(classes.activeSources(s,'a'),[]);
    const sibling=Object.values(registry).find(a=>a.className===ability.className&&a.id!==ability.id);
    if(sibling)assert.equal(classes.forAbility(s,'a',sibling.id),undefined);
    assert.equal(s.players[0].trainerClass,undefined);
    assert.equal(s.players[0].balance,10000);
    assert.deepEqual(s.players[0].inventory,[]);
    assert.deepEqual(s.pokemonRecords,[]);
  }
});
test('Master Class choice is bound to one assignment across retry, reload, Class changes and Series',()=>{
  const g=fixture();
  assert.equal(perks.execute(g,'host',claim,now).status,403);
  assert.equal(perks.execute(g,'alice',{...claim,abilityId:''},now).ok,false);
  const owned=choose(g,claim.abilityId),s=owned.state,a=s.perkSystem.assignments[0];
  assert.ok(perks.execute(owned,'alice',claim,now).duplicate);
  assert.equal(perks.execute(owned,'alice',{...claim,abilityId:'sailor.maroon'},now).status,409);
  const other={command:'choose-master-ability',playerId:'a',assignmentId:a.id,abilityId:'sailor.maroon',requestId:'other',expectedVersion:owned.version};
  assert.equal(perks.execute(owned,'alice',other,now).ok,false);
  const forged=reload(s);forged.perkSystem.assignments[0].masterClassAbilityId='sailor.maroon';
  assert.ok(require('../perk-save-guard').snapshotConflict(owned,forged));
  const back=ok(require('../undo-commands').execute(owned,'host',{command:'undo',decisionId:owned.undoFoundation.decisions.at(-1).id,expectedVersion:owned.version,requestId:'undo'},now));
  assert.equal(classes.master(back.state,'a'),undefined);
  s.players[0].trainerClass='Rich Kid';
  assert.equal(classes.forAbility(s,'a',claim.abilityId).kind,'primary');
  s.players[0].trainerClass='Ranger';s.series='Johto';s.gym=2;
  assert.equal(classes.forAbility(s,'a',claim.abilityId).instanceId,'master-class:'+a.id);
});
test('Loan uses native timing and keeps the debt when the Master Class assignment ends',()=>{
  const g=choose(fixture(),claim.abilityId),loan=require('../class-loan-commands');
  assert.ok(!loan.view(g,'a'));
  g.state.phaseState['Kanto:G1']={currentPhase:'action'};
  const out=reload(ok(loan.execute(g,'alice',{command:'class-loan',playerId:'a',choice:'borrow',expectedVersion:g.version,requestId:'loan'},now)));
  assert.equal(out.state.players[0].balance,20000);
  out.state.perkSystem.assignments[0].status='replaced';
  out.state.phaseState['Kanto:G1']={currentPhase:'shop',flowState:'endGym'};
  assert.ok(loan.view(out,'a').repay);
  assert.equal(classes.master(out.state,'a'),undefined);
});
test('Limit Break Training anchors the cap to one Master Class tenure and preserves the Restrict cost',()=>{
  const g=require('./blackbelt-training-fixture').fixture(),s=g.state;
  s.players[0].trainerClass='Sage';s.classStateByPlayerId.a={className:'Sage',instanceId:'sage'};s.players[0].trainerClassInstanceId='sage';
  s.perkSystem={assignments:[{id:'first',playerId:'a',perkId:'master-class',status:'active',masterClassAbilityId:'blackbelt.limit-break-training'}]};
  const api=require('../player-team-commands'),cmd={command:'blackbelt-training',kind:'limit-break-training',playerId:'a',pokemonId:'bug',choice:'train',requestId:'limit',expectedVersion:g.version};
  const done=reload(ok(api.execute(g,'owner',cmd,now)));
  assert.ok(api.execute(done,'owner',cmd,now).duplicate);
  const state=done.state,grant=state.pokemonRecords[0].effectBuffs[0];
  const cap=()=>require('../server-team-rules').createValidationContext(state).teambuilderRuleContextForPokemon(state.pokemonRecords[0]).evCapBonuses.some(b=>b.amount===252);
  assert.equal(grant.classSourceKind,'master-class');
  assert.ok(cap());
  state.modifierInstances=[{modifierId:'classless-gym',gymKey:'Kanto:G3',status:'active'}];
  assert.ok(!cap());state.modifierInstances=[];assert.ok(cap());
  const assignment=state.perkSystem.assignments[0];
  assignment.status='removed';assert.ok(!cap());
  state.perkSystem.assignments.push({...assignment,id:'second',status:'active'});
  assert.ok(!cap());
  assert.equal(state.lingeringStatuses[0].type,'instance-restrict');
  assert.equal(api.execute(done,'owner',{...cmd,pokemonId:'ground',requestId:'again',expectedVersion:done.version},now).ok,false);
});

test('Master Class grants Bet Slip alone and rejects Parlay picks on the server',()=>{
  const g=require('./bet-slip-fixture')(),s=g.state;
  s.players[0].trainerClass='Rich Kid';
  s.perkSystem={assignments:[{id:'first',playerId:'a',perkId:'master-class',status:'active',masterClassAbilityId:'gambler.bet-slip'}]};
  const view=require('../class-bet-slip').view(g,'a');
  assert.equal(view.parlayCount,0);
  const input={command:'bet-slip',gymId:'Kanto:G3',expectedVersion:g.version,playerId:'a',requestId:'lock',step:'lock',
    picks:view.rows.map((r,i)=>({battleId:r.battleId,winnerId:r.pair[0],parlay:i<3}))};
  const post=()=>require('../player-team-commands').execute(g,'actor',input,now);
  assert.match(post().error,/Parlay/);
  for(const pick of input.picks)pick.parlay=false;
  assert.equal(ok(post()).state.players[0].balance,3000);
});

test('Unconfigured Master Class grants get one owner choice without creating another assignment',()=>{
  for(const legacy of [false,true]){
    const g=fixture(),s=g.state;
    s.perkSystem.pendingRolls=[];
    s.players[0].perks=['Master Class'];
    if(!legacy)s.perkSystem.assignments.push({id:'a1',perkId:'master-class',playerId:'a',perkName:'Master Class',status:'active'});
    const cmd={command:'choose-master-ability',playerId:'a',assignmentId:legacy?'':'a1',abilityId:'sailor.maroon',expectedVersion:1,requestId:'configure'};
    assert.equal(perks.execute(g,'host',cmd,now).status,403);
    assert.equal(perks.execute(g,'alice',{...cmd,assignmentId:'wrong'},now).ok,false);
    const saved=reload(ok(perks.execute(g,'alice',cmd,now)));
    assert.equal(saved.state.perkSystem.assignments.length,1);
    assert.equal(classes.master(saved.state,'a').masterAbilityId,cmd.abilityId);
    assert.ok(perks.execute(saved,'alice',cmd,now).duplicate);
    assert.equal(perks.execute(saved,'alice',{...cmd,assignmentId:saved.state.perkSystem.assignments[0].id,
      abilityId:claim.abilityId,expectedVersion:saved.version,requestId:'switch'},now).ok,false);
  }
});

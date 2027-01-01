'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const commands=require('../perk-commands');
const priority=require('../referee-priority'),pass=require('../referee-pass-command');
const root=require('../referee-resolution-command'),undo=require('../undo-commands');
const reload=g=>JSON.parse(JSON.stringify(g));


const now='2026-12-28T21:00:00.000Z';
function fixture(){
  const state={series:'Kanto',gym:1,phaseState:{'Kanto:G1':{currentPhase:'action'}},players:[
    {id:'a',name:'Alex',siteUserId:'alex',perks:['Birthright'],inventory:[],balance:0},
    {id:'b',name:'Blair',siteUserId:'blair',perks:[],inventory:[],balance:5000}],
    pokemonRecords:['Kingdra','Lucario','Kingdra'].map((name,i)=>({name,id:['donor','recipient','other'][i],trainerId:'a',status:'Active',rosterType:'Active',effectBuffs:[]})),
    interactionEvents:[],log:[]};
  state.pokemonRecords[0].effectBuffs=[{type:'moveGrant',moveNames:['Ice Beam'],id:'ice',duration:'gym',gym:1,series:'Kanto',status:'active'}];
  state.pokemonRecords[1].effectBuffs=[{id:'prior',type:'inheritance',duration:'permanent',status:'active',moveNames:['Tackle'],abilityNames:['Blaze']},
    {id:'level',type:'levelBonus',amount:2,duration:'permanent',status:'active'}];
  return {state,version:1,members:[{role:'owner',userId:'alex'},{role:'player',userId:'blair'}]};
}
const cmd={command:'declare-birthright',perkId:'birthright',playerId:'a',assignmentId:'legacy-perk:a:birthright',
  pokemonId:'donor',targetPokemonId:'recipient',expectedVersion:1,requestId:'declare'};
const declare=g=>reload(ok(commands.execute(g,'alex',cmd,now)));
const resolve=g=>{const ready=passes(g);return reload(ok(root.apply(ready,input(ready),'later')));};
const reverse=(g,d=g.undoFoundation.decisions.findLast(d=>d.status==='available'))=>reload(ok(undo.execute(g,'alex',
  {command:'undo',decisionId:d.id,requestId:'undo-'+g.version,expectedVersion:g.version},'undo-time')));
function ok(r){assert.ok(r.ok,r.error);return r.game;}
function pending(g){return g.state.interactionEvents.find(e=>e.status==='open'&&e.sourceType==='perk-activation');}
function input(g){
  const event=pending(g),step=priority.currentInteractionPromptStep(event);
  return {activityId:event.id,promptId:step.id,playerId:step.actorPlayerId,requestId:'decision-'+g.version,expectedVersion:g.version};
}
function passes(g){
  for(let i=0;i<5;i++){
    const event=pending(g),step=priority.currentInteractionPromptStep(event),p=priority.ensureInteractionPromptPriority(event,step,g.state);
    if(p.complete)return g;
    g=ok(pass.apply(g,{...input(g),playerId:p.currentPriorityPlayerId}));
  }
  throw Error('Priority did not advance.');
}


test('Birthright validates exact donor, recipient, timing, authority and eligibility before spending',()=>{
  for(const mode of ['same','guest','legacy','locked','rival','gym','removed','no-data','stale','extra','ambiguous']){
    const g=fixture(),c={...cmd},p=g.state.pokemonRecords[0];
    if(mode==='same')c.targetPokemonId=c.pokemonId;
    if(mode==='legacy')p.rosterType='Legacy';
    if(mode==='rival')p.trainerId='b';
    if(mode==='locked')g.serverLockedTeams={'Kanto:G1':['a']};
    if(mode==='gym')g.state.phaseState['Kanto:G1']={currentPhase:'shop',flowState:'shopping'};
    if(mode==='removed')p.status='Released';
    if(mode==='no-data')p.name='UnknownSpecies';
    if(mode==='extra')c.cost=0;
    if(mode==='stale')c.expectedVersion=0;
    if(mode==='ambiguous')g.state.pokemonRecords.push({...p});
    const before=structuredClone(g);
    assert.equal(commands.execute(g,mode==='guest'?'blair':'alex',c,now).ok,false,mode);
    assert.deepEqual(g,before);
  }
});
test('Birthright is free, atomic, retains added access lifetimes and restores both records in order',()=>{
  const g=fixture(),opened=declare(g),before=g.state.pokemonRecords;
  assert.deepEqual(opened.state.players[0].perks,[]);
  assert.equal(commands.execute(opened,'alex',cmd,now).duplicate,true);
  assert.deepEqual(opened.state.pokemonRecords,before);
  assert.deepEqual(reverse(opened).state.players,g.state.players);
  const ready=passes(opened),request=input(ready),done=reload(ok(root.apply(ready,request,now)));
  assert.equal(root.apply(done,request,now).duplicate,true);
  const [donor,recipient,other]=done.state.pokemonRecords;
  assert.equal(donor.status,'Released');assert.deepEqual(other,before[2]);
  const [prior,level,grant]=recipient.effectBuffs;
  assert.equal(prior.status,'replaced');assert.deepEqual(level,before[1].effectBuffs[1]);
  assert.equal(grant.sourceName,'Birthright');assert.equal(grant.donorId,'donor');
  assert.ok(grant.abilityNames.includes('Swift Swim'));assert.ok(grant.moveNames.length);
  assert.equal(grant.addedAccess[0].duration,'gym');
  assert.equal(done.state.players[0].balance,0);
  assert.equal(done.state.moneyLedger?.length||0,0);
  assert.deepEqual(reverse(done).state.pokemonRecords,before);
});
test('Immunity prevents both changes with no donor recovery or refund',()=>{
  const g=fixture();g.state.players[0].perks.push('Backup Save');
  g.state.players[1].inventory=[{id:'shield',type:'TOKEN',tokenDefinitionId:'immunity',name:'Immunity'}];
  let next=declare(g);
  next=ok(pass.apply(next,{...input(next),playerId:'a'}));
  next=ok(require('../referee-response-command').apply(next,{...input(next),playerId:'b',inventoryRecordId:'shield'},now));
  next=passes(next);next=reload(ok(require('../referee-response-resolution').apply(next,input(next),now)));
  assert.equal(next.state.interactionEvents[0].resolution,'negated');
  assert.deepEqual(next.state.pokemonRecords,g.state.pokemonRecords);
  assert.deepEqual(next.state.players[0].perks,['Backup Save']);
});
test('Backup Save follows successful Inheritance and cannot reverse the grant',()=>{
  const g=fixture();g.state.players[0].perks.push('Backup Save');
  const done=resolve(declare(g)),event=done.state.interactionEvents[0];
  assert.equal(event.sourceType,'vulture-choice');
  const saved=reload(ok(require('../perk-vulture').execute(done,'alex',{command:'archive',playerId:'a',activityId:event.id,
    pokemonId:'donor',requestId:'archive',expectedVersion:done.version},now)));
  assert.equal(saved.state.pokemonRecords[0].rosterType,'Legacy');
  assert.equal(saved.state.pokemonRecords[1].effectBuffs.at(-1).donorId,'donor');
  assert.deepEqual(reverse(reverse(saved)).state.pokemonRecords,g.state.pokemonRecords);
});
for(const choice of ['pass','replace','abandon'])test('Rescue Shelter '+choice+' precedes the atomic Birthright release',()=>{
  const g=fixture();g.state.players[1].trainerClass='Breeder';
  const offered=resolve(declare(g)),event=offered.state.interactionEvents[0];
  assert.equal(event.sourceType,'rescue-shelter-choice');
  assert.deepEqual(offered.state.pokemonRecords,g.state.pokemonRecords);
  let next=reload(ok(require('../class-shelter-release').respond(offered,'blair',{command:'rescue-shelter',activityId:event.id,playerId:'b',choice:choice==='pass'?'pass':'claim',expectedVersion:offered.version,requestId:'respond'},now)));
  if(choice!=='pass')next=reload(ok(require('../roster-commands').execute(next,'alex',{command:'shelter-response',activityId:event.id,
    playerId:'a',choice,expectedVersion:next.version,requestId:'decide',replacement:{donorId:'other',recipientId:'recipient'}},now)));
  const done=resolve(next);
  assert.equal(done.state.pokemonRecords[0].rosterType,choice==='pass'?'Released':'Daycare');
  assert.equal(done.state.pokemonRecords[1].effectBuffs.length,choice==='abandon'?2:3);
  assert.equal(done.state.pokemonRecords[2].rosterType,choice==='replace'?'Released':'Active');
  const restored=reverse(reverse(reverse(done)));
  assert.deepEqual((choice==='pass'?restored:reverse(restored)).state.pokemonRecords,g.state.pokemonRecords);
});

test('Birthright rejects an unusable donor before spending and excludes forbidden additions',()=>{
  const g=fixture(),donor=g.state.pokemonRecords[0];
  donor.name='Shedinja';
  const invalid=commands.execute(g,'alex',cmd,now);
  assert.equal(invalid.ok,false);
  assert.deepEqual(g.state.players[0].perks,['Birthright']);
  donor.name='Kingdra';
  donor.effectBuffs.push({id:'wg',type:'abilityGrant',abilityName:'Wonder Guard',duration:'permanent',status:'active'});
  const grant=resolve(declare(g)).state.pokemonRecords[1].effectBuffs.at(-1);
  assert.ok(![grant,...grant.addedAccess].some(g=>g.abilityNames.includes('Wonder Guard')));
  assert.ok(grant.addedAccess.some(g=>g.moveNames.includes('Ice Beam')));
});
test('Birthright applies one permanent buff tax and correction restores the payment and charge',()=>{
  const g=fixture();
  g.state.players[0].balance=1500;
  g.state.players[1].perks=['Tax Collector'];
  g.state.taxCollectorGyms={'Kanto:G1':{owners:['b'],marks:[{id:'tax',playerId:'b',targetId:'a',status:'active'}],charges:[]}};
  const done=resolve(declare(g));
  assert.deepEqual(done.state.players.map(p=>p.balance),[750,5750]);
  assert.equal(done.state.taxCollectorGyms['Kanto:G1'].charges.length,1);
  const back=reverse(done);
  assert.deepEqual(back.state.players.map(p=>p.balance),[1500,5000]);
  assert.deepEqual(back.state.taxCollectorGyms,g.state.taxCollectorGyms);
});
test('Inheritance follows the recipient through ownership change, Haze and permanent Clear Smog removal',()=>{
  const s=resolve(declare(fixture())).state,recipient=s.pokemonRecords[1];
  recipient.trainerId='b';
  const access=()=>require('../server-team-rules').createAccess(s).teambuilderAbilityOptionsForPokemon(recipient);
  assert.ok(access().includes('Swift Swim'));
  s.lingeringStatuses=[{id:'haze',type:'hazeCurse',status:'active',targetPokemonId:'recipient',duration:'permanent',payload:{negateBuffs:true}}];
  assert.ok(access().includes('Inner Focus'));
  s.lingeringStatuses[0].status='expired';
  assert.ok(access().includes('Swift Swim'));
  const cleared=require('../token-control-effects').resolveClearSmog(s,{targetPokemonId:'recipient'},{series:s.series,gym:s.gym});
  assert.equal(cleared.result,'resolved');
  assert.ok(access().includes('Inner Focus'));
  assert.equal(s.pokemonRecords[0].status,'Released');
});

test('Teleport returns the exact pair without charging again and rechecks ownership before release',()=>{
  const g=fixture();
  g.state.players[1].inventory=[{id:'tele',type:'TOKEN',tokenDefinitionId:'teleport',name:'Teleport'}];
  let next=declare(g);
  assert.equal(commands.execute(next,'alex',{...cmd,targetPokemonId:'other'},now).status,409);
  next=ok(pass.apply(next,{...input(next),playerId:'a'}));
  next=ok(require('../referee-response-command').apply(next,{...input(next),playerId:'b',inventoryRecordId:'tele'},now));
  next=passes(next);next=reload(ok(require('../referee-response-resolution').apply(next,input(next),now)));
  assert.equal(next.state.interactionEvents[0].resolution,'delayed');
  assert.deepEqual(next.state.pokemonRecords,g.state.pokemonRecords);
  next.state.gym=2;next.state.phaseState['Kanto:G2']={currentPhase:'action'};
  require('../referee-teleport').settle(next,{log:[],statuses:[]},now);
  assert.ok(pending(next)?.payload.teleportReturn);
  const changed=reload(next);
  changed.state.pokemonRecords[1].trainerId='b';
  const blocked=resolve(changed);
  assert.deepEqual(blocked.state.pokemonRecords,changed.state.pokemonRecords);
  const done=resolve(reload(next));
  assert.equal(done.state.pokemonRecords[0].releasedGym,2);
  assert.equal(done.state.pokemonRecords[1].effectBuffs.at(-1).donorId,'donor');
  assert.deepEqual(done.state.players[0].perks,[]);
});

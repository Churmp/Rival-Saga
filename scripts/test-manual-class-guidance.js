'use strict';
const assert=require('node:assert/strict');
const test=require('node:test');
const {fixture,abilities}=require('./manual-class-guidance-fixture');
const {project}=require('../effect-delivery');
const reload=game=>JSON.parse(JSON.stringify(game));
const now='2026-12-21T19:30:00.000Z';

for(const ability of abilities)test(ability+' · owner preview, privacy, declaration, reload, retry and host undo',()=>{
  const {game,user,key,playerId,declare}=fixture(ability);
  const before=structuredClone(game);
  const read=g=>project(g,user).byPlayer.find(p=>p.playerId===playerId).rows.find(r=>r.key===key);
  const usage=g=>project(g,'host').usage.find(r=>r.playerId===playerId && r.key===key);
  assert.equal(read(game).status,'ready');
  assert.equal(usage(game).used,false);
  assert.deepEqual(game,before);
  assert.deepEqual(read(reload(game)),read(game));
  assert.deepEqual(project(game,'host').byPlayer,[]);
  const rival=playerId==='aroma'?'ninja-user':'aroma-user';
  assert.deepEqual(project(game,rival).usage,project(game,user).usage);
  assert.equal(project(game,rival).byPlayer.some(row=>row.playerId===playerId),false);
  assert.ok(Object.keys(read(game)).every(k=>['status','reason','key','remainingCharges'].includes(k)));
  assert.equal(declare(game,'host').ok,false);
  const opened=declare(game,user);
  assert.ok(opened.ok,opened.error);
  const saved=reload(opened.game);
  if(ability==='loan'||ability==='secret-rental'){
    assert.equal(read(saved).status,'waiting');
    if(ability==='loan')assert.equal(usage(saved).maximumCharges,undefined);
    else assert.deepEqual(usage(saved),usage(game));
  }else if(ability==='shared-technique'){
    assert.equal(read(saved).status,'ready');
    assert.match(read(saved).reason,/Donors saved/);
    assert.equal(usage(saved).maximumCharges,undefined);
  }else if(['bitter-fragrance','shard-fusion','rock-slide','workshop','seasonal'].includes(ability)){
    assert.equal(read(saved).status,'waiting');
    if(ability==='rock-slide')assert.equal(usage(saved).remainingCharges,1);
    else assert.equal(usage(saved).uses,1);
  }else assert.equal(read(saved).status,'spent');
  assert.equal(usage(saved).used,ability!=='secret-rental');
  assert.equal(declare(saved,user).duplicate,true);
  const action=saved.undoFoundation.decisions.at(-1);
  const undo={command:'undo',expectedVersion:saved.version,decisionId:action.id,requestId:'undo'};
  assert.equal(require('../undo-commands').execute(saved,user,undo,now).ok,false);
  const restored=require('../undo-commands').execute(saved,'host',undo,now);
  assert.ok(restored.ok,restored.error);
  assert.deepEqual(read(reload(restored.game)),read(game));
  assert.deepEqual(usage(restored.game),usage(game));
});

for(const ability of ['loan','secret-rental','old-friends','war-stories','shared-technique']){
  test(ability+' · suppression and existing decisions prevent a second action without leaking eligibility',()=>{
    const {game:g,user,key,playerId,declare}=fixture(ability);
    const row=()=>project(g,user).byPlayer[0].rows.find(r=>r.key===key);
    const before=project(g,'host'),s=g.state,source=s.classStateByPlayerId[playerId];
    s.interactionEvents=[{id:'pending',status:'open'}];
    assert.equal(row().status,'waiting');
    assert.equal(declare(g,user).ok,false);
    s.interactionEvents=[];
    source.frozenAbilities=[{instanceId:source.instanceId,abilityId:key.slice(6)}];
    assert.equal(row().status,'blocked');
    assert.equal(declare(g,user).ok,false);
    delete source.frozenAbilities;
    if(ability==='loan'){
      s.phaseState['Kanto:G3'].currentPhase='shop';
    }else if(ability==='war-stories'){
      s.phaseState['Kanto:G3'].flowState='shopping';
      assert.equal(row().status,'waiting');
      s.phaseState['Kanto:G3'].flowState='endGym';
      source.bestFriendPokemonId='bench';
    }else g.serverLockedTeams={'Kanto:G3':[playerId]};
    assert.notEqual(row().status,'ready');
    assert.equal(declare(g,user).ok,false);
    assert.deepEqual(project(g,'host'),before);
  });

  test(ability+' · personal selection preserves defenses and resources through server correction',()=>{
    const {game:g,user,key,playerId,declare}=fixture(ability);
    const s=g.state,ace=require('./double-major-test-fixture')(s,playerId,'Ace Trainer');
    Object.assign(ace,{presenceGymKey:'Kanto:G3',presence:1,presencePreviousWins:2});
    require('../token-control-effects').resolveSubstitutePlacement(s,{targetPokemonId:ability==='old-friends'?'n-1':'n-2'},
      {series:s.series,gym:s.gym,now,makeId:()=>'sub'});
    assert.ok(s.lingeringStatuses.length);
    const result=declare(g,user);
    assert.ok(result.ok,result.error);
    const saved=reload(result.game),d=saved.undoFoundation.decisions.at(-1);
    assert.deepEqual(saved.state.lingeringStatuses,s.lingeringStatuses);
    assert.equal(saved.state.doubleMajor.byPlayerId[playerId].presence,1);
    assert.deepEqual(saved.state.interactionEvents,s.interactionEvents);
    if(ability==='loan')assert.equal(saved.state.moneyLedger[0].amount,10000);
    else assert.deepEqual(saved.state.moneyLedger,s.moneyLedger);
    assert.ok(saved.state.log.some(entry=>entry.id===d.id&&entry.undoable));
    const used=project(saved,'aroma-user').usage.find(r=>r.key===key);
    assert.equal(used.used,ability!=='secret-rental');
    assert.ok(Object.keys(used).every(k=>['key','playerId','kind','used','maximumCharges','remainingCharges'].includes(k)));
    const restore=require('../undo-commands').execute(saved,'host',{command:'undo',requestId:'restore',
      decisionId:d.id,expectedVersion:saved.version},now);
    assert.ok(restore.ok,restore.error);
    assert.deepEqual(restore.game.state.pokemonRecords,s.pokemonRecords);
    assert.deepEqual(restore.game.state.players,s.players);
    assert.deepEqual(restore.game.state.lingeringStatuses,s.lingeringStatuses);
    assert.deepEqual(project(reload(restore.game),user).byPlayer,project(g,user).byPlayer);
  });
}

test('Debt still offers exactly one private payment after Class loss, including a zero balance',()=>{
  for(const balance of [0,1500,8000]){
    const {game:g,user,playerId:id,key}=fixture('loan','shop');
    Object.assign(g.state.players[0],{trainerClass:'Youngster',balance});
    const row=game=>project(game,user).byPlayer.flatMap(p=>p.rows).find(r=>r.key===key);
    assert.equal(row(g).status,'ready');
    assert.equal(project(g,'host').usage.some(r=>r.key===key),false);
    const command={command:'class-loan',choice:'repay',amount:Math.min(3000,balance),playerId:id,expectedVersion:g.version,requestId:'pay'};
    const api=require('../player-team-commands');
    const result=api.execute(g,user,command,now);
    assert.ok(result.ok,result.error);
    const paid=reload(result.game);
    assert.equal(row(paid),undefined);
    assert.equal(api.execute(paid,user,command,now).duplicate,true);
    assert.equal(paid.state.classLoans[id].remaining,8000-command.amount);
    const restored=require('../undo-commands').execute(paid,'host',{command:'undo',decisionId:paid.undoFoundation.decisions.at(-1).id,
      expectedVersion:paid.version,requestId:'undo-pay'},now);
    assert.ok(restored.ok,restored.error);
    assert.deepEqual(row(restored.game),row(g));
    assert.deepEqual(restored.game.state.classLoans,g.state.classLoans);
  }
});

test('Secret Rental changes require an unused alternative, no draft reference and no personal lock',()=>{
  const {game:g,user,key,playerId:id,declare}=fixture('secret-rental');
  const row=game=>project(game,user).byPlayer[0].rows.find(r=>r.key===key);
  const stable=g.state.classStateByPlayerId[id].rentalStable;
  stable.push({...stable[0],speciesId:'snom',name:'Snom'});
  const saved=reload(declare(g,user).game);
  assert.equal(row(saved).status,'ready');
  const api=require('../player-team-commands');
  const change={command:'secret-rental',playerId:id,choice:'choose',speciesId:'snom',requestId:'change',expectedVersion:g.version};
  assert.equal(api.execute(saved,user,change,now).ok,false);
  change.expectedVersion=saved.version;
  const slots=saved.state.teambuilder.buildsByPlayerId[id][0].slots;
  slots.push({pokemonRecordId:saved.state.secretRentals['Kanto:G3:ninja'].pokemon.id});
  assert.match(row(saved).reason,/draft/);
  assert.equal(api.execute(saved,user,change,now).ok,false);
  slots.pop();
  const decision=saved.undoFoundation.decisions.at(-1);
  saved.serverLockedTeams={'Kanto:G3':[id]};
  assert.equal(row(saved).status,'waiting');
  assert.equal(api.execute(saved,user,change,now).ok,false);
  assert.ok(require('../secret-rental-commands').reason(saved,decision));
  delete saved.serverLockedTeams;
  assert.equal(api.execute(saved,user,change,now).ok,true);
});

test('Secret Rental hides preparation, lock and repair from public usage until Preview pays exactly once',()=>{
  const api=require('../player-team-commands');
  const g=require('./secret-rental-fixture').fixture();
  const row=game=>project(game,'alice').byPlayer[0].rows.find(r=>r.key==='class:rich-kid.secret-rental');
  const usage=game=>project(game,'host').usage.find(r=>r.key==='class:rich-kid.secret-rental');
  const run=(game,command,fields={})=>{
    const result=api.execute(game,'alice',{playerId:'a',gymId:'Kanto:G1',expectedVersion:game.version,requestId:'cmd'+game.version,command,...fields},now);
    assert.ok(result.ok,result.error);
    return reload(result.game);
  };
  const prepared=run(g,'secret-rental',{choice:'choose',speciesId:'gible'});
  prepared.state.teambuilder.buildsByPlayerId.a[0].slots=[{pokemonRecordId:prepared.state.secretRentals['Kanto:G1:a'].pokemon.id,
    moves:['Tackle'],ability:'Sand Veil',assignedBadgePoints:0}];
  const locked=run(prepared,'submit-team',{buildId:'draft'});
  assert.deepEqual(usage(locked),usage(g));
  assert.equal(row(locked).status,'waiting');
  for(const lost of [true,false]){
    const unpaid=reload(locked);
    if(lost)unpaid.state.players[0].trainerClass='Youngster';
    else unpaid.state.players[0].balance=999;
    assert.match(row(unpaid).reason,/Replace/);
    const repair=run(unpaid,'secret-rental',{choice:'repair'});
    assert.equal(row(repair).status,'waiting');
    assert.deepEqual(usage(repair),usage(unpaid));
    const restored=require('../undo-commands').execute(repair,'host',{command:'undo',expectedVersion:repair.version,
      requestId:'undo-repair',decisionId:repair.undoFoundation.decisions.at(-1).id},now);
    assert.ok(restored.ok,restored.error);
    assert.deepEqual(row(restored.game),row(unpaid));
  }
  const revealed=require('../battle-preparation-commands').reveal(locked,{userId:'host'},{command:'reveal-preview',gymId:'Kanto:G1',
    playerId:'a',expectedVersion:locked.version,requestId:'preview'},now);
  assert.ok(revealed.ok,revealed.error);
  const paid=reload(revealed.game);
  require('../server-team-rules').commitPreview(paid.state,'Kanto:G1',now,paid);
  assert.equal(usage(paid).used,true);
  assert.equal(row(paid).status,'spent');
  assert.equal(paid.state.moneyLedger.filter(r=>r.sourceType==='secret-rental').length,1);
});

test('Old Friends only advertises an unused move for the current build and Veteran tenure',()=>{
  const {game:g,user,key,playerId,declare}=fixture('old-friends');
  const row=()=>project(g,user).byPlayer[0].rows.find(r=>r.key===key);
  const s=g.state,build=s.teambuilder.buildsByPlayerId[playerId][0];
  const slot=build.slots.pop();
  assert.equal(row().status,'blocked');
  build.slots.push(slot);
  const moves=require('../class-old-friends').copyOptions(g,playerId).donors[0].moves;
  s.oldFriendsSelections={past:{playerId,sourceRefId:s.classStateByPlayerId[playerId].instanceId,
    moveNames:moves,series:'Kanto',gym:2}};
  assert.equal(row().status,'blocked');
  assert.equal(declare(g,user).ok,false);
  s.oldFriendsSelections.past.sourceRefId='former-tenure';
  assert.equal(row().status,'ready');
  const saved=declare(g,user).game;
  saved.serverLockedTeams={'Kanto:G3':[playerId]};
  const d=saved.undoFoundation.decisions.at(-1);
  const correction=require('../undo-commands').execute(saved,'host',{command:'undo',requestId:'after-lock',
    decisionId:d.id,expectedVersion:saved.version},now);
  assert.equal(correction.ok,false);
  assert.match(correction.error,/Team Lock/);
});

test('Shared Technique public use survives clearing and late Open Roster selection still requires a personal opening',()=>{
  const {game:g,user,key,playerId,declare}=fixture('shared-technique'),gymId='Kanto:G3';
  const row=game=>project(game,user).byPlayer[0].rows.find(r=>r.key===key);
  g.state.phaseState[gymId].battlePhase.substep='teamPreview';
  assert.equal(row(g).status,'waiting');
  g.formatTeamLedger={[gymId]:{stage:'selection',participants:[{playerId,kind:'open-roster'}],choices:{}}};
  assert.equal(row(g).status,'ready');
  const saved=declare(g,user).game;
  const cleared=require('../player-team-commands').execute(saved,user,{command:'shared-technique',playerId,gymId,
    requestId:'clear',expectedVersion:saved.version,pokemonIds:[]},now);
  assert.ok(cleared.ok,cleared.error);
  assert.equal(row(cleared.game).status,'ready');
  assert.equal(row(cleared.game).reason,'');
  assert.deepEqual(project(cleared.game,'host').usage,project(saved,'host').usage);
  cleared.game.formatTeamLedger[gymId].choices[playerId]={};
  assert.equal(row(cleared.game).status,'waiting');
});

for(const ability of ['bitter-fragrance','rock-slide','shard-fusion'])test(ability+' · Substitute, saved usage and ordered correction',()=>{
  const {game,playerId,user,key,declare}=fixture(ability);
  const targetPokemonId=ability==='rock-slide'?'a-1':'n-1';
  const usage=g=>project(g,'host').usage.find(r=>r.playerId===playerId&&r.key===key);
  require('../token-control-effects').resolveSubstitutePlacement(game.state,{targetPokemonId,sourceEffectId:'sub'},
    {series:'Kanto',gym:3,now,makeId:()=>'sub'});
  const opened=declare(game,user);
  assert.ok(opened.ok,opened.error);
  const ready=require('./referee-response-fixture').passAll(reload(opened.game));
  const activityId=ready.state.interactionEvents.at(-1).id;
  const resolved=require('../referee-resolution-command').apply(ready,{activityId,playerId,
    promptId:'event:'+activityId,expectedVersion:ready.version,requestId:'resolve'},now);
  assert.ok(resolved.ok,resolved.error);
  let current=reload(resolved.game);
  assert.deepEqual(current.state.pokemonRecords,game.state.pokemonRecords);
  assert.notDeepEqual(current.state.lingeringStatuses,game.state.lingeringStatuses);
  assert.equal(current.state.lingeringStatuses.some(row=>row.payload?.bitterFragrance),false);
  assert.deepEqual(usage(current),usage(opened.game));
  assert.deepEqual(current.state.players,opened.game.state.players);
  assert.deepEqual(current.state.rosterAcquisitions,opened.game.state.rosterAcquisitions);
  for(let i=0;current.state.interactionEvents.length;i++){
    assert.ok(i<12);
    const d=current.undoFoundation.decisions.findLast(row=>row.status==='available');
    const result=require('../undo-commands').execute(current,'host',{command:'undo',expectedVersion:current.version,
      decisionId:d.id,requestId:'restore-'+i},now);
    assert.ok(result.ok,result.error);
    current=reload(result.game);
    if(!i){
      assert.deepEqual(current.state.lingeringStatuses,game.state.lingeringStatuses);
      assert.equal(usage(current).used,true);
    }
  }
  assert.deepEqual(usage(current),usage(game));
  assert.deepEqual(current.state.players,game.state.players);
  assert.deepEqual(current.state.rosterAcquisitions,game.state.rosterAcquisitions);
  assert.equal(project(current,user).byPlayer[0].rows.find(r=>r.key===key).status,'ready');
});

test('Workshop requires a real matching payment and can repeat until those Shards run out',()=>{
  const {game:g,user,key,playerId,declare}=fixture('workshop');
  const row=game=>project(game,user).byPlayer[0].rows.find(r=>r.key===key);
  const publicView=project(g,'host');
  const s=g.state,p=s.players[0],other=s.players[1];
  p.balance=0;
  p.inventory[0].reserved=true;
  assert.equal(row(g).status,'waiting');
  delete p.inventory[0].reserved;
  other.inventory.push({...p.inventory[0]});
  assert.equal(row(g).status,'waiting');
  assert.equal(declare(g,user).ok,false);
  other.inventory.pop();
  p.inventory.push(...p.inventory.map(item=>({...item,id:item.id+'-extra'})));
  assert.equal(row(g).status,'ready');
  assert.deepEqual(project(g,'host'),publicView);
  const first=declare(g,user);
  assert.ok(first.ok,first.error);
  assert.equal(row(first.game).status,'ready');
  const tmId=first.game.state.players[0].inventory.at(-1).catalogId;
  const command={command:'ruin-workshop',playerId,color:'Red',tmId,requestId:'second',expectedVersion:g.version};
  const run=require('../player-team-commands').execute;
  assert.equal(run(first.game,user,command,now).ok,false);
  const second=run(first.game,user,{...command,expectedVersion:first.game.version},now);
  assert.ok(second.ok,second.error);
  assert.equal(row(second.game).status,'waiting');
  assert.equal(project(second.game,'host').usage.find(r=>r.key===key).uses,2);
  const corrected=require('../undo-commands').execute(reload(second.game),'host',{command:'undo',requestId:'undo',
    decisionId:second.game.undoFoundation.decisions.at(-1).id,expectedVersion:second.game.version},now);
  assert.ok(corrected.ok,corrected.error);
  assert.deepEqual(corrected.game.state.players[0].inventory,first.game.state.players[0].inventory);
  assert.equal(row(corrected.game).status,'ready');
  assert.equal(project(corrected.game,'host').usage.find(r=>r.key===key).uses,1);
  assert.equal(row(fixture('workshop','action').game).status,'waiting');
});

test('Fusion guidance follows team selections, lock and affordability without disclosing them',()=>{
  const {game:g,user,key,declare}=fixture('fusion-lab','battle');
  const row=()=>project(g,user).byPlayer[0].rows.find(r=>r.key===key);
  const initial=project(g,'host');
  const s=g.state;
  s.players[0].balance=2999;
  assert.equal(row().status,'blocked');
  assert.equal(declare(g,user).ok,false);
  s.players[0].balance=3000;
  assert.equal(row().status,'ready');
  const team={selected:['n-1','n-2','n-3']};
  s.battleTeams={'Kanto:G3':{ninja:team}};
  assert.equal(row().status,'blocked');
  assert.equal(declare(g,user).ok,false);
  team.selected.pop();
  assert.equal(row().status,'ready');
  assert.equal(declare(g,user).ok,false);
  team.locked=true;
  assert.equal(row().status,'waiting');
  assert.deepEqual(project(g,'host'),initial);
  s.phase=s.currentPhase='shop';
  s.phaseState['Kanto:G3']={currentPhase:'shop',flowState:'shopping'};
  assert.equal(row().status,'ready');
  assert.ok(declare(g,user).ok);
});

for(const ability of ['seasonal','stance-swap'])test(ability+' · private timing, eligibility and suppression are independent of public usage',()=>{
  const {game:g,user,key,playerId,declare}=fixture(ability,'battle');
  const row=()=>project(g,user).byPlayer[0].rows.find(r=>r.key===key);
  const s=g.state,source=s.classStateByPlayerId[playerId],initial=project(g,'host');
  assert.equal(row().status,'ready');
  g.serverLockedTeams={'Kanto:G3':[playerId]};
  assert.equal(row().status,'waiting');
  assert.equal(declare(g,user).ok,false);
  delete g.serverLockedTeams;
  source.frozenAbilities=[{abilityId:key.slice(6),instanceId:source.instanceId}];
  assert.equal(row().status,'blocked');
  assert.equal(declare(g,user).ok,false);
  delete source.frozenAbilities;
  if(ability==='seasonal'){
    s.pokemonRecords.find(p=>p.id==='n-1').reserved=true;
    assert.equal(row().status,'ready'); // An eligible rival still permits a service.
    s.pokemonRecords.find(p=>p.id==='a-1').teamLocked=true;
    assert.equal(row().status,'blocked');
  }else{
    delete source.stance;
    assert.match(row().reason,/initial stance/);
    assert.equal(row().status,'waiting');
  }
  assert.equal(declare(g,user).ok,false);
  assert.deepEqual(project(g,'host'),initial);
});

test('Seasonal usage separates native declarations and accepted services from copied, declined and undone changes',()=>{
  const {game,user,key,playerId,declare}=fixture('seasonal');
  const opened=declare(game,user).game;
  const count=()=>project(opened,'host').usage.find(r=>r.key===key).uses;
  const history=opened.undoFoundation.decisions;
  assert.equal(count(),1);
  history.at(-1).quickChange={mode:'support'};
  assert.equal(count(),0);
  const trade=(id,status,extra={})=>({type:'undoServerTransaction',series:'Kanto',gym:3,
    after:{trade:{id,status,seasonal:{},fromPlayerId:playerId}},...extra});
  history.push(trade('copied','pendingAcceptance',{quickChange:{}}),trade('copied','completed'),
    trade('other','declined'),trade('old','completed',{gym:2}),trade('own','pendingAcceptance'));
  assert.equal(count(),0);
  history.push(trade('own','completed'));
  assert.equal(count(),1);
  history.at(-1).status='undone';
  assert.equal(count(),0);
});

test('Returned Seasonal offers a private decision only after response priority completes',()=>{
  const game=require('./manual-class-guidance-fixture').delayedSeasonal();
  const s=game.state,id=s.liveTable.currentPendingEventId;
  const row=()=>project(game,'ninja-user').byPlayer[0].rows.find(r=>r.key==='class:ranger.seasonal');
  const before=reload(game);
  assert.equal(row().status,'decision');
  assert.equal(project(game,'host').usage.find(r=>r.key==='class:ranger.seasonal').uses,0);
  assert.equal(JSON.stringify(project(game,'aroma-user')).includes('Natural Adaptation'),false);
  assert.deepEqual(reload(game),before);
  s.interactionEvents.find(e=>e.id===id).promptPriority['event:'+id].complete=false;
  assert.equal(row().status,'waiting');
});

const formAbilities=['fusion-lab','workshop','seasonal','stance-swap'];
for(const ability of formAbilities)test(ability+' · personal benefits leave Substitute and Presence available',()=>{
  const {game:g,playerId,user,declare,key}=fixture(ability);
  const s=g.state;
  const ace=require('./double-major-test-fixture')(s,playerId,'Ace Trainer');
  Object.assign(ace,{presenceGymKey:'Kanto:G3',presence:1,presencePreviousWins:2});
  require('../token-control-effects').resolveSubstitutePlacement(s,{targetPokemonId:'n-1'},
    {series:'Kanto',gym:3,now,makeId:()=>'sub'});
  const before=structuredClone(s.lingeringStatuses);
  assert.ok(before.length);
  const submitted=declare(g,user);
  assert.ok(submitted.ok,submitted.error);
  let game=reload(submitted.game);
  if(ability!=='workshop'){
    const activityId=game.state.interactionEvents.at(-1).id;
    game=require('./referee-response-fixture').passAll(game);
    const result=require('../referee-resolution-command').apply(game,{activityId,playerId,
      promptId:'event:'+activityId,expectedVersion:game.version,requestId:'resolve'},now);
    assert.ok(result.ok,result.error);
    game=reload(result.game);
    const row=project(game,user).byPlayer[0].rows.find(r=>r.key===key);
    if(ability==='seasonal'){
      assert.equal(game.state.pokemonRecords.find(p=>p.id==='n-1').currentSpecies,'Wiglett');
      assert.equal(row.status,'ready');
      assert.equal(require('../class-seasonal').view(game,playerId).adaptation,false);
    }else if(ability==='stance-swap'){
      assert.equal(require('../class-stance').options(game,playerId).ability,'cold-tax');
      assert.equal(row.status,'spent');
    }else{
      assert.ok(game.state.pokemonRecords.find(p=>p.id==='n-1').fusionHistory);
      assert.equal(game.state.pokemonRecords.find(p=>p.id==='n-2').rosterType,'Released');
    }
  }else assert.equal(game.state.players[0].inventory[0].type,'TM');
  assert.deepEqual(game.state.lingeringStatuses,before);
  assert.equal(game.state.doubleMajor.byPlayerId[playerId].presence,1);
  assert.equal(project(game,user).byPlayer[0].rows.some(row=>row.status==='decision'),false);
});

for(const ability of formAbilities)test(ability+' · stopped by Dirty Trick, then host correction after reload',t=>{
  const {game:g,user,key,declare}=fixture(ability);
  const s=g.state;
  s.players[1].trainerClass=s.classStateByPlayerId.aroma.className='Plasma Grunt';
  const priority=require('../referee-priority');
  const usage=game=>project(game,'host').usage.find(r=>r.key===key);
  const opened=declare(g,user);
  assert.ok(opened.ok,opened.error);
  let game=reload(opened.game);
  const activityId=game.state.interactionEvents[0].id;
  for(let i=0;i<s.players.length;i++){
    const e=game.state.interactionEvents[0],step=priority.currentInteractionPromptStep(e);
    const playerId=priority.ensureInteractionPromptPriority(e,step,game.state).currentPriorityPlayerId;
    const cmd={playerId,activityId,promptId:step.id,requestId:'choice-'+i,expectedVersion:game.version};
    const response=playerId==='aroma'?require('../referee-response-command').apply(game,
      {...cmd,classAbility:'dirty-trick',call:'heads'},now):require('../referee-pass-command').apply(game,cmd,now);
    assert.ok(response.ok,response.error);
    game=response.game;
    if(playerId==='aroma')break;
  }
  t.mock.method(require('node:crypto'),'randomInt',()=>0);
  game=require('./referee-response-fixture').passAll(game);
  const promptId=priority.currentInteractionPromptStep(game.state.interactionEvents[0]).id;
  const stopped=require('../referee-response-resolution').apply(game,{playerId:'aroma',activityId,promptId,
    requestId:'coin',expectedVersion:game.version},now);
  assert.ok(stopped.ok,stopped.error);
  game=reload(stopped.game);
  assert.equal(game.state.interactionEvents[0].resolution,'negated');
  if(ability==='seasonal')assert.equal(require('../class-seasonal').view(game,'ninja').adaptation,true);
  if(ability==='stance-swap'){
    assert.equal(game.state.classStateByPlayerId.ninja.stance,'Skier');
    assert.equal(require('../class-stance').options(game,'ninja'),undefined);
  }
  assert.equal(usage(game).used,true);
  assert.deepEqual(game.state.pokemonRecords,s.pokemonRecords);
  assert.equal(game.state.players[0].balance,s.players[0].balance-(ability==='fusion-lab'?3000:0));
  assert.deepEqual(game.state.players[0].inventory,[]);
  for(let i=0;game.state.interactionEvents.length;i++){
    assert.ok(i<12);
    const d=game.undoFoundation.decisions.findLast(d=>d.status==='available');
    const correction=require('../undo-commands').execute(game,'host',{command:'undo',decisionId:d.id,
      requestId:'reverse-'+i,expectedVersion:game.version},now);
    assert.ok(correction.ok,correction.error);
    game=reload(correction.game);
    if(i===0)assert.equal(usage(game).used,true);
  }
  assert.deepEqual(usage(game),usage(g));
  assert.deepEqual(game.state.players[0].inventory,s.players[0].inventory);
  assert.equal(game.state.players[0].balance,s.players[0].balance);
  assert.equal(project(game,user).byPlayer[0].rows.find(r=>r.key===key).status,'ready');
});

test('Bitter Fragrance requires affordable Battle evidence and hides it from rivals',()=>{
  const {game:g,user,key}=fixture('bitter-fragrance');
  const row=()=>project(g,user).byPlayer[0].rows.find(r=>r.key===key);
  const initial=project(g,'host');
  g.state.players[1].balance=999;
  assert.equal(row().status,'blocked');
  assert.match(row().reason,/\$1,000/);
  g.state.players[1].balance=1000;
  assert.equal(row().status,'ready');
  g.bitterFragranceDeclarations={first:{gymKey:'Kanto:G3',playerId:'aroma'}};
  assert.equal(row().status,'ready');
  delete g.bitterFragranceDeclarations;
  delete g.latestCompletedBattleTargets;
  assert.equal(row().status,'waiting');
  assert.deepEqual(project(g,'host'),initial);
});

test('Rock Slide separates remaining declarations from counters, protected targets and payout',()=>{
  const {game:g,user,key}=fixture('rock-slide');
  const row=()=>project(g,user).byPlayer[0].rows.find(r=>r.key===key);
  const s=g.state;
  const counter=s.rosterAcquisitions.pop();
  assert.match(row().reason,/2 of 3 Trail Counters/);
  assert.equal(row().remainingCharges,2);
  s.rosterAcquisitions.push(counter);
  s.gymResults=[{series:s.series,gym:s.gym,finalizedAt:now}];
  assert.equal(row().status,'waiting');
  delete s.gymResults;
  const original=project(g,'host');
  for(const targetPokemonId of ['a-1','a-2','t-1'])s.lingeringStatuses.push({
    id:'safe-'+targetPokemonId,type:'victory-road-safe-haven',targetPokemonId,status:'active',series:s.series,gym:2});
  assert.equal(row().status,'waiting');
  assert.deepEqual(project(g,'host'),original);
  s.lingeringStatuses.pop();
  assert.equal(row().status,'ready');
  g.undoFoundation={decisions:[1,2].map(useNumber=>({useNumber,type:'undoRockSlide',status:'available',
    playerId:'ninja',series:s.series,gym:s.gym}))};
  assert.equal(row().status,'spent');
  assert.equal(row().remainingCharges,0);
  g.undoFoundation.decisions[1].status='undone';
  assert.equal(row().status,'ready');
  assert.equal(row().remainingCharges,1);
});

test('Shard Fusion excludes reserved Shards and counts only the manual Wicked Blow recipe',()=>{
  const {game:g,user,key,playerId}=fixture('shard-fusion');
  const row=()=>project(g,user).byPlayer[0].rows.find(r=>r.key===key);
  const s=g.state;
  g.undoFoundation={decisions:[{type:'undoRockSlide',status:'available',playerId,series:s.series,gym:s.gym}]};
  const original=project(g,'host');
  assert.equal(original.usage.find(r=>r.key===key).uses,0);
  s.players[1].inventory[0].reserved=true;
  assert.equal(row().status,'waiting');
  assert.match(row().reason,/Shards/);
  assert.deepEqual(project(g,'host'),original);
  delete s.players[1].inventory[0].reserved;
  assert.equal(row().status,'ready');
});

test('a secondary Class follows suppression, expiry and series use independently',()=>{
  const {game:g,playerId:id,user}=fixture('venom-seal');
  const s=g.state,record=require('./double-major-test-fixture')(s,id,'Plasma Grunt');
  const key='class:plasma-grunt.mass-liberation';
  const row=()=>project(g,user).byPlayer[0].rows.find(r=>r.key===key);
  assert.equal(row().status,'waiting');
  assert.equal(project(g,'host').usage.find(r=>r.key===key).kind,'secondary');
  record.frozenAbilities=[{abilityId:key.slice(6),instanceId:record.instanceId}];
  assert.equal(row().status,'blocked');
  delete record.frozenAbilities;
  g.massLiberationDeclarations={one:{series:s.series,gym:1,originalPlayerId:id,playerId:'other'}};
  assert.equal(row().status,'spent');
  g.massLiberationDeclarations.one.series='Other';
  assert.equal(row().status,'waiting');
  delete s.doubleMajor;
  assert.equal(row(),undefined);
});

test('Scrap Metal shares expenditure while Overload Loop stays private',()=>{
  const {game:g,playerId,user,key}=fixture('scrap-metal');
  const first={ability:'scrap-metal',playerId,series:g.state.series,gym:g.state.gym};
  g.massLiberationDeclarations={first};
  const owner=()=>project(g,user).byPlayer[0].rows.find(r=>r.key===key);
  const publicView=project(g,'host');
  assert.equal(publicView.usage.find(r=>r.key===key).uses,1);
  assert.equal(owner().status,'ready');
  assert.match(owner().reason,/Overload Loop/);
  const evidence=g.privateGameplayRecords.filter(r=>r.ironBallCurse);
  for(const record of evidence)record.ironBallCurse=false;
  assert.equal(owner().status,'spent');
  assert.deepEqual(project(g,'host'),publicView);
  evidence[0].ironBallCurse=true;
  g.massLiberationDeclarations.second={...first};
  assert.equal(owner().status,'spent');
  assert.equal(project(g,'host').usage.find(r=>r.key===key).uses,2);
});

test('older Juggler saves without a decision list can still display usage',()=>{
  const {game:g,user}=fixture('catch-juggle');
  g.undoFoundation={};
  const rows=project(g,user).usage.filter(r=>r.key.startsWith('class:juggler.'));
  assert.equal(rows.length,3);
  assert.ok(rows.every(r=>r.used===false));
});

test('Prop Juggle status never reflects the hidden Item or species behind a slot',()=>{
  const {game:g,user}=fixture('prop-juggle'),before=project(g,user);
  const slot=g.state.battleTeams['Kanto:G3'].aroma.lockedSlots[0];
  slot.setSnapshot.item='unrevealed';
  slot.pokemonName='undisclosed';
  assert.deepEqual(project(g,user),before);
  g.state.players[0].balance=2999;
  assert.equal(project(g,user).byPlayer[0].rows.find(r=>r.key.endsWith('prop-juggle')).status,'waiting');
});

'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const source = fs.readFileSync(require.resolve('../ui/player-sheet.js'),'utf8');
const appraisal = 'class:collector.appraise-collection';
const quick = 'token:quick-ball-token';
const presence = 'class:ace-trainer.untouchable';

function fixture() {
  const prompt = {phase:'action',type:'action-turn',turn:{}};
  const rows = [{key:appraisal,status:'ready'},{key:quick,status:'choose'}];
  const state = {players:[{id:'a'},{id:'b'}],activePlayerId:'b'};
  const view = {effectStatus:{version:3,byPlayer:[{playerId:'a',rows}]},appraisals:[{playerId:'a',records:[{}]}]};
  const env = {
    window:{SagaRoomAuthority:require('../room-authority'),SagaClassCopyRegistry:require('../class-copy-registry')},state,
    document:{addEventListener(){},getElementById(){return {addEventListener(){}};}},backendSync:{version:3},
    currentPrivateGameplayView:()=>view,liveRefereeControlledPlayerId:()=>'a',
    siteShellState:{authenticatedUserId:'owner'},currentProfileCanControlPlayer:()=>true,
    activeSiteGame:()=>({members:[{userId:'owner',playerId:'a',role:'owner'}]}),
    liveRefereeChoiceButtonMarkup:button=>button.label,escapeHtml:s=>s
  };
  state.players[0].siteUserId='owner';
  vm.runInNewContext(source,env);
  return {api:env.window.SagaPlayerSheet,prompt,rows,state,view,env};
}

test('Referee and Agenda agree while viewing a rival and leave the game untouched',()=>{
  const {api,prompt,state,view}=fixture();
  const before=structuredClone({state,view,prompt});
  const buttons=api.reminderButtons(prompt);
  assert.equal(buttons.length,2);
  assert.match(buttons[0],/Appraise Collection/);
  assert.match(buttons[1],/Quick Ball/);
  assert.deepEqual([...api.reminderButtons(prompt,true)],['Appraise Collection ›','Quick Ball ›']);
  assert.deepEqual({state,view,prompt},before);
});

test('priority, pending effects, visits and closed timing suppress optional shortcuts',()=>{
  const {api,prompt}=fixture();
  for(const change of [{pendingEvent:{}},{currentPriorityPlayerId:'b'},{turn:{resolving:true}},
    {type:'phase-control'},{phase:'battle'},{responsesAllowed:true}]) {
    assert.equal(api.reminderButtons({...prompt,...change}).length,0);
  }
});

test('manual Class reminders use the owner offer and leave the native Referee button in charge',()=>{
  const {api,prompt,rows}=fixture();
  Object.assign(prompt,{phase:'battle',type:'phase-control'});
  for(const ability of require('../class-manual-usage').abilities){
    const key='class:'+ability;
    rows.splice(0,rows.length,{key,status:'ready'});
    const buttons=api.reminderButtons(prompt);
    assert.equal(buttons.length,1);
    assert.ok(buttons[0].includes('data-review-ability="'+key+'"'));
    const external=['rich-kid.loan','rich-kid.secret-rental','sailor.helping-hand','sailor.treasure-island',
      'scientist.fusion-lab','ruin-maniac.workshop','ranger.seasonal','snowboarder-skier.stance-swap',
      'veteran.old-friends','veteran.war-stories','snowboarder-skier.shared-technique'].includes(ability);
    assert.equal(api.reminderButtons(prompt,true).length,external?1:0);
    assert.equal(api.reminderButtons({...prompt,pendingEvent:{}}).length,0);
    rows[0].status='spent';
    assert.equal(api.reminderButtons(prompt).length,0);
  }
});

test('a missing candidate list, passive, spent or blocked status creates no task',()=>{
  const {api,prompt,rows,view}=fixture();
  view.appraisals=[];
  rows[1].status='blocked';
  assert.equal(api.reminderButtons(prompt).length,0);
  rows[0].status='spent';
  rows.push({key:'class:ace-trainer.elite-conditioning',status:'passive'});
  view.appraisals=[{playerId:'a',records:[{}]}];
  assert.equal(api.reminderButtons(prompt).length,0);
  rows[0].status='ready';
  assert.equal(api.reminderButtons(prompt).length,1);
});

test('changed account, stale read, temporary control or spectator cannot reuse private guidance',()=>{
  for(const override of [{siteShellState:{authenticatedUserId:'host'}},{backendSync:{version:4}},
    {currentProfileCanControlPlayer:()=>false},{currentPrivateGameplayView:()=>null},
    {activeSiteGame:()=>({members:[{userId:'owner',roomMode:'spectator'}]})},
    {liveRefereeControlledPlayerId:()=>'b'}]){
    const {api,prompt,env}=fixture();
    Object.assign(env,override);
    assert.equal(api.reminderButtons(prompt).length,0);
  }
});

test('Presence matches the current owner, allowance and recipient, independently of Fame',()=>{
  const {api,prompt,rows}=fixture();
  const pending={playerId:'a',count:2,pokemonId:'p'};
  Object.assign(prompt,{type:'presence-choice',currentActorPlayerId:'a',pendingEvent:{payload:{presencePending:pending}}});
  assert.equal(api.decisionDetail(prompt),'');
  rows.push({key:presence,status:'decision',remainingCharges:2});
  assert.match(api.decisionDetail(prompt),/your Pokémon.*2 Presence/);
  pending.presenceScope='inventory';
  assert.match(api.decisionDetail(prompt),/your inventory/);
  for(const change of [{count:1},{kind:'save-the-day'},{playerId:'b'}]){
    const payload={presencePending:{...pending,...change}};
    assert.equal(api.decisionDetail({...prompt,pendingEvent:{payload}}),'');
  }
});

test('optional Sanctuary protections keep their existing choice and Backup Save stays separate',()=>{
  const {api,prompt}=fixture();
  for(const kind of ['guardianPending','insurancePending']){
    const choice={playerId:'a',optional:true,count:1};
    const payload={[kind]:choice};
    Object.assign(prompt,{type:'insurance-choice',currentActorPlayerId:'a',pendingEvent:{payload}});
    assert.match(api.decisionDetail(prompt),/or pass/);
    assert.equal(api.decisionDetail({...prompt,currentActorPlayerId:'b'}),'');
    payload.backupSavePending={};
    assert.equal(api.decisionDetail(prompt),'');
  }
});

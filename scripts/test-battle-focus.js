'use strict';
const assert=require('node:assert/strict');
const test=require('node:test');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const source=name=>fs.readFileSync(path.join(__dirname,'..',name),'utf8');
const escapeHtml=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');

function fixture(){
  let revealed=true,phase='battle',stage='teamPreview',battle={id:'next',status:'Not Started'},privateView={},formatStage;
  const player={id:'mine',name:'Mine'},rival={id:'rival',name:'Rival'};
  const team={locked:true,lockedSlots:[{pokemonRecordId:'one',selectedBattleSpecies:'Gible',adaptiveLoadout:true}]};
  const context={state:{series:'Hoenn',gym:1,activePlayerId:player.id,players:[player,rival]},document:{addEventListener(){}},escapeHtml,
    currentPhase:()=>phase,currentPhaseKey:()=> 'Hoenn:G1',battlePhaseSubstep:()=>stage,battlePhaseStateMeta:()=>({substep:stage,formatSelectionPhase:formatStage}),
    currentBackendGameId:()=> 'room',siteShellState:{authenticatedUserId:'owner'},backendSync:{saveIdentityEpoch:1},
    battleTeamsRevealed:()=>revealed,rangerReserveBattle:()=>battle,currentRangerReserveRegistration:()=>true,currentPrivateGameplayView:()=>privateView,
    privatePrepAccessForPlayer:p=>({allowed:p.id===player.id}),currentPhaseTeams:()=>({mine:team,rival:{locked:true,lockedSlots:[{pokemonRecordId:'rival-slot',selectedBattleSpecies:'Pichu'}]}}),
    hiddenInformationActive:()=>false};
  vm.runInNewContext(source('assets/battle-focus.js'),context);
  return {context,player,rival,team,change:values=>{if('revealed' in values)revealed=values.revealed;if('battle' in values)battle=values.battle;if('view' in values)privateView=values.view;if('formatStage' in values)formatStage=values.formatStage;if('stage' in values)stage=values.stage;if('phase' in values)phase=values.phase;}};
}

test('loadout shortcut appears only for an actual outstanding upcoming matchup choice',()=>{
  const {context,player,team,change}=fixture();
  assert.equal(context.battleLoadoutChoicePending(player,team),true);
  team.adaptiveSelections={next:{setIndex:0}};
  assert.equal(context.battleLoadoutChoicePending(player,team),false);
  change({battle:{id:'later',status:'Not Started'}});assert.equal(context.battleLoadoutChoicePending(player,team),true);
  change({battle:{id:'later',status:'In Progress'}});assert.equal(context.battleLoadoutChoicePending(player,team),false);
  change({battle:{id:'later',status:'Not Started'},revealed:false});assert.equal(context.battleLoadoutChoicePending(player,team),false);
  change({revealed:true});assert.equal(context.battleLoadoutChoicePending(player,{...team,locked:false}),false);
});
test('Reserve only occupies the decision rail until lineup lock; waits for required Party/lead choices',()=>{
  const {context,player,team,change}=fixture();
  assert.equal(context.battleReserveChoicePending(player,team),true);
  team.rangerReserve={preparedBattles:{next:{reserveId:'one'}}};
  assert.equal(context.battleReserveChoicePending(player,team),false);
  change({battle:{id:'later',status:'Not Started'},formatStage:'selection'});
  assert.equal(context.battleReserveChoicePending(player,team),false);
  change({formatStage:'completed',view:{openLeads:{revealed:false}}});assert.equal(context.battleReserveChoicePending(player,team),false);
  change({view:{openLeads:{revealed:true}}});assert.equal(context.battleReserveChoicePending(player,team),true);
  change({battle:null});assert.equal(context.battleReserveChoicePending(player,team),false);
});
test('pre-lock effects are classified separately from genuine preview and matchup decisions',()=>{
  const {context}=fixture();
  for(const command of ['instant-fusion','counter-team','minor-inconvenience','answer-minor'])assert.equal(context.battlePreparationChoice(command),true);
  for(const command of ['threat-assessment','pit-stop','final-gambit','plot-twist'])assert.equal(context.battlePreparationChoice(command),false);
  const overview=source('app.js').split('function renderTeamLockCards()')[1].split('function startedBattleLineup')[0];
  assert.doesNotMatch(overview,/renderRangerReservePreparation|renderDownhillExport|renderCostumeChange|renderPrivateBattleReports|renderAdaptiveLoadout|PlotTwistUI/);
  assert.match(source('app.js'),/mountTeambuilderBattleReferences\(player\)/);
});
test('Report selections exist at Team Preview only and received intelligence goes to the builder, privately',()=>{
  const {context,player,rival,change}=fixture();
  context.ClassScenes={sprite:name=>name,scene:(_id,_title,_owner,body)=>body};
  vm.runInNewContext(source('battle-report-ui.js'),context);
  const options={battleReportOptions:[{playerId:player.id,sessionId:'a',choicesPerOpponent:1,source:'Scout Network'}]};
  context.acceptPrivateGameplayView(options);
  assert.match(context.renderPrivateBattleReports(player,{mode:'choices'}),/data-receive-battle-report/);
  assert.equal(context.renderPrivateBattleReports(player,{mode:'intel'}),'');
  assert.equal(context.renderPrivateBattleReports(rival,{mode:'choices'}),'');
  change({stage:'rivalBattles'});assert.equal(context.renderPrivateBattleReports(player,{mode:'choices'}),'');
  const set={moves:['SECRET_SELECTED'],item:'Leftovers',evs:{},ivs:{}};
  context.acceptPrivateGameplayView({battleReportOptions:[{...options.battleReportOptions[0],used:true}],battleReports:[{playerId:player.id,source:'Scout Network',targets:[{ownerPlayerId:rival.id,species:'Pichu',set}]}]});
  assert.equal(context.renderPrivateBattleReports(player,{mode:'choices'}),'');
  assert.match(context.renderPrivateBattleReports(player,{mode:'intel'}),/SECRET_SELECTED/);
  assert.doesNotMatch(context.renderPrivateBattleReports(player,{mode:'intel'}),/data-receive-battle-report/);
  assert.equal(context.renderPrivateBattleReports(rival,{mode:'intel'}),'');
});
test('Bet Slip is displayed only if a prediction, hedge, cash-out or Parlay remains actionable',()=>{
  const {context,player,change}=fixture();
  vm.runInNewContext(source('bet-slip-ui.js'),context);
  const check=slip=>{change({view:{betSlipOptions:[{playerId:player.id,...slip}]}});return context.SagaBetSlip.hasAction();};
  assert.equal(check({locked:false,rows:[]}),true);
  assert.equal(check({locked:true,rows:[{normal:0,bonus:0}]}),false);
  for(const row of [{canHedge:true},{normal:1000},{bonus:1000}])assert.equal(check({locked:true,rows:[row]}),true);
  assert.equal(check({locked:true,rows:[],parlay:{choices:[]}}),true);
});
test('Costume Change reference exports do not duplicate selection or another loadout',()=>{
  const {context,player,team}=fixture();
  const js=source('ranger-adaptive-ui.js');
  context.adaptiveBattleExport=()=> 'PRIVATE_EXPORT';
  vm.runInNewContext(js.slice(js.indexOf('function renderCostumeChangeExport('),js.indexOf('function renderCostumeChange(')),context);
  assert.equal(context.renderCostumeChangeExport(player,team),'');
  team.costumeChanges={next:'one'};
  assert.equal(context.renderCostumeChangeExport(player,team),'');
  team.lockedSlots[0].adaptiveLoadout=false;
  assert.match(context.renderCostumeChangeExport(player,team),/PRIVATE_EXPORT/);
  assert.doesNotMatch(js.slice(js.indexOf('function renderCostumeChange('),js.indexOf('function renderEquipmentManager(')),/data-costume-export/);
});

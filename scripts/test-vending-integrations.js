'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const timing=require('../provisional-declaration-runtime.js'),undo=require('../undo-commands.js');
function fixture(locationId) {
  const game={version:1,members:[{userId:'host',role:'owner'},{userId:'actor',role:'player'}],state:{series:'Kanto',gym:3,seriesOrder:['Kanto','Hoenn'],currentPhase:'action',phaseState:{},log:[],
    players:[{id:'a',siteUserId:'actor',name:'A',balance:20000,perks:[]}],pokemonRecords:[{id:'p',trainerId:'a',name:'Lucario',status:'Active',effectBuffs:[]}],
    temporaryVendingEffects:[{id:'upgrade',type:'upgrade',playerId:'a',locationId,series:'Kanto',gym:3,status:'active'}]}};
  timing.actionGymState(game.state,{create:true}).turnOrderPlayerIds=['a'];
  timing.reserveDestination(game.state,{playerId:'a',locationId,serviceId:locationId+'-visit',actionNumber:1,requestId:'reserve'},'now');
  return game;
}
function command(game,command,extra={}){return {command,playerId:'a',requestId:command+game.version,expectedVersion:game.version,...extra};}
test('Ranger Contract halves every Field Service, grants two reports, survives reload and undoes exactly',()=>{
  const engine=require('../ranger-commands.js'),reports=require('../private-gameplay-delivery.js');
  let game=fixture('ranger-base');
  const run=(name,extra={})=>{
    const result=engine.execute(game,'actor',command(game,name,extra),'now');
    assert.equal(result.ok,true,result.error);game=JSON.parse(JSON.stringify(result.game));
  };
  run('start');
  assert.equal(game.state.actionServiceSessions[0].rangerContract,true);
  assert.equal(reports.reportGrants(game.state,'a')[0].reportLimit,2);
  game.state.players[0].perks=['Scout Network'];
  assert.equal(reports.reportGrants(game.state,'a')[0].reportLimit,2);
  for(const mechanic of ['tera','z-move','mega'])run('permit',{mechanic});
  run('reserve');run('adaptive');
  const forms=require('../team-form-rules.js');
  const rentalPrice=Math.min(5000,1000+500*Math.max(0,forms.tierIndex(forms.naturalTier(3))))/2;
  run('rental',{optionId:timing.actionGymState(game.state).rentalPool[0].id});
  assert.deepEqual(game.state.actionServiceSessions[0].purchases.map(p=>p.paid),[1000,1000,1500,1500,750,rentalPrice]);
  assert.equal(game.state.players[0].balance,20000-5750-rentalPrice);
  assert.equal(game.state.moneyLedger.reduce((sum,e)=>sum+e.amount,0),-5750-rentalPrice);
  const forged=structuredClone(game.state);forged.actionServiceSessions[0].rangerContract=false;
  assert.ok(engine.snapshotConflict(game,forged));
  for(let i=0;i<7;i++){
    const d=game.undoFoundation.decisions.filter(d=>d.status==='available').at(-1);
    const result=undo.execute(game,'host',{command:'undo',decisionId:d.id,requestId:'ranger-undo-'+i,expectedVersion:game.version},'later');
    assert.equal(result.ok,true,result.error);game=JSON.parse(JSON.stringify(result.game));
  }
  assert.equal(game.state.players[0].balance,20000);
  assert.equal(game.state.actionServiceSessions.length,0);
  const blocked=fixture('ranger-base');blocked.state.temporaryVendingEffects[0].gym=2;
  assert.match(engine.execute(blocked,'actor',command(blocked,'start'),'now').error,/unavailable this Gym/);
});
test('Overclock affects real turn allowance and survives reload across the Series boundary',()=>{
  const s=fixture('gamecorner').state;
  s.temporaryVendingEffects=[{type:'overclock',status:'active',playerId:'a',series:'Kanto',gym:9}];s.gym=9;
  assert.equal(timing.actionAllowance(s,'a'),5);
  assert.equal(timing.actionAllowance(s,'a','Hoenn',1),2);
  assert.equal(timing.actionAllowance(JSON.parse(JSON.stringify(s)),'a','Hoenn',2),3);
  const forged=structuredClone(s);forged.temporaryVendingEffects=[];
  assert.match(require('../temporary-action-commands.js').snapshotConflict({state:s},forged),/Vending/);
});
test('Redline is present in shared team rules despite Restrict immunity and expires next Gym',()=>{
  const s=fixture('gamecorner').state,p=s.pokemonRecords[0],effects=require('../token-control-effects.js');
  s.temporaryVendingEffects=[{type:'redline',status:'active',pokemonId:p.id,series:'Kanto',gym:3}];
  p.effectBuffs=[{type:'restrictImmune',status:'active',duration:'permanent'}];
  const context=require('../team-rule-context.js'),options={series:'Kanto',gym:3,seriesOrder:s.seriesOrder,keyForSpecies:require('../pokemon-identity.js').pokemonRuleKey};
  assert.equal(context.pokemonRules(s,p,effects,options).cannotBattle,true);
  s.gym=4;assert.equal(context.pokemonRules(s,p,effects,{...options,gym:4}).cannotBattle,false);
});
test('Frontier upgrade reveals five distinct offers including Rare, uses one $5000 credit and undoes after reload',()=>{
  const engine=require('../frontier-commands.js');let game=fixture('battle-tent');
  let result=engine.execute(game,'actor',command(game,'enter',{pokemonId:'p'}),'now');assert.equal(result.ok,true,result.error);game=result.game;
  const visit=game.state.actionServiceSessions[0],catalog=require('../frontier-training-data.js');
  assert.equal(visit.offers.length,5);assert.equal(new Set(visit.offers).size,5);assert.ok(visit.offers.some(id=>catalog.find(o=>o.id===id).rare));
  assert.equal(visit.trainingCredit,5000);assert.equal(visit.trainingAccount,false);
  const offer=catalog.find(o=>o.id===visit.offers[0]);
  assert.ok(offer);
  result=engine.execute(game,'actor',command(game,'purchase',{offerId:offer.id,useCredit:true,category:'Special'}),'now');assert.equal(result.ok,true,result.error);game=result.game;
  assert.equal(game.state.players[0].balance,20000-Math.max(0,offer.price-5000));assert.equal(game.state.actionServiceSessions[0].trainingCredit,0);
  const d=game.undoFoundation.decisions.at(-1);
  result=undo.execute(JSON.parse(JSON.stringify(game)),'host',{command:'undo',decisionId:d.id,requestId:'undo',expectedVersion:game.version},'later');
  assert.equal(result.ok,true,result.error);assert.equal(result.game.state.actionServiceSessions[0].trainingCredit,5000);
  const expired=fixture('battle-tent');expired.state.temporaryVendingEffects[0].gym=2;
  assert.match(engine.execute(expired,'actor',command(expired,'start'),'now').error,/unavailable this Gym/);
});
test('High Roller starts at $5000, grants $1500 once per loss, persists and restores on undo',()=>{
  const engine=require('../game-corner-commands.js'),rules=require('../game-corner-rules.js');let game=fixture('gamecorner');
  const result=engine.execute(game,'actor',command(game,'start'),'now');assert.equal(result.ok,true,result.error);game=result.game;
  assert.equal(game.state.actionServiceSessions[0].houseCredit,5000);
  const copy=JSON.parse(JSON.stringify(game.state.actionServiceSessions[0]));copy.playedGames=['token-roulette'];
  assert.equal(rules.lossCredit(copy,'token-roulette',['legendary-hunt']),1500);assert.equal(copy.houseCredit,6500);
  assert.equal(rules.lossCredit(copy,'token-roulette',['legendary-hunt']),0);
  const d=game.undoFoundation.decisions[0],reversed=undo.execute(JSON.parse(JSON.stringify(game)),'host',{command:'undo',decisionId:d.id,requestId:'undo',expectedVersion:game.version},'later');
  assert.equal(reversed.ok,true,reversed.error);assert.equal(reversed.game.state.actionServiceSessions.length,0);
  const expired=fixture('gamecorner');expired.state.temporaryVendingEffects[0].gym=2;
  assert.match(engine.execute(expired,'actor',command(expired,'start'),'now').error,/unavailable this Gym/);
  const forged=structuredClone(game.state);forged.actionServiceSessions[0].highRoller=false;assert.ok(engine.snapshotConflict(game,forged));
});

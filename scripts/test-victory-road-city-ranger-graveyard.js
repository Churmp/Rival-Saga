'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const timing=require('../provisional-declaration-runtime.js'),undo=require('../undo-commands.js');
function fixture(locationId) {
  const game={version:1,members:[{userId:'host',role:'owner'},{userId:'actor',role:'player'}],state:{series:'Kanto',gym:3,seriesOrder:['Kanto','Hoenn'],currentPhase:'action',phaseState:{},log:[],
    players:[{id:'a',siteUserId:'actor',name:'A',balance:20000,perks:[]}],pokemonRecords:[{id:'p',trainerId:'a',name:'Lucario',status:'Active',effectBuffs:[]}],
    temporaryVendingEffects:[]}};
  timing.actionGymState(game.state,{create:true}).turnOrderPlayerIds=['a'];
  timing.reserveDestination(game.state,{playerId:'a',locationId,serviceId:locationId+'-visit',actionNumber:1,requestId:'reserve'},'now');
  game.state.gym=2;const city=require('../victory-road-city');const award=city.apply(game.state,{id:locationId,playerId:'a',gateId:'city',sliceId:locationId==='ranger-base'?'ranger-contract':'graveyard-license',sliceAcceptedAt:'now'},undefined,'now');game.state=award.state;game.state.gym=3;game.cityGrant=award.grant;return game;
}
function command(game,command,extra={}){return {command,playerId:'a',requestId:command+game.version,expectedVersion:game.version,...extra};}
test('Ranger Contract halves every Field Service, grants two reports, survives reload and undoes exactly',()=>{
  const engine=require('../ranger-commands.js'),reports=require('../private-gameplay-delivery.js');
  let game=fixture('ranger-base');
  const run=(name,extra={})=>{
    const request=command(game,name,extra),result=engine.execute(game,'actor',request,'now');
    assert.equal(result.ok,true,result.error);game=JSON.parse(JSON.stringify(result.game));assert.equal(engine.execute(game,'actor',request,'now').duplicate,true);
  };
  run('start');assert.equal(game.state.actionServiceSessions[0].cityGrantId,game.cityGrant.id);assert.match(require('../victory-road-city').reason(game.state,game.cityGrant),/visits/);const source=structuredClone(game.state);source.actionServiceSessions[0].cityGrantId='forged';assert.ok(engine.snapshotConflict(game,source));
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
  assert.equal(require('../victory-road-city').reason(game.state,game.cityGrant),'');
});

const commands=require('../graveyard-commands');const cmd=g=>command(g,'start');
test('Graveyard License boosts value before Rite brackets, preserves four offers through undo and tracks its City source',()=>{
 const g=fixture('graveyard');g.state.players[0].perks=[];
 g.state.pokemonRecords=Array.from({length:4},(_,i)=>({id:'p'+i,name:'Rotom-Wash',currentSpecies:'Rotom-Wash',trainerId:'a',status:'Active',rosterType:'Active',log:[]}));
 g.state.players[0].pokemonIds=g.state.pokemonRecords.map(p=>p.id);g.state.players[0].pokemon=g.state.pokemonRecords.map(p=>p.name);
 let game=commands.execute(g,'actor',cmd(g),'now').game;
 assert.equal(game.state.actionServiceSessions[0].graveyardLicense,true);assert.equal(game.state.actionServiceSessions[0].cityGrantId,g.cityGrant.id);const source=structuredClone(game.state);source.actionServiceSessions[0].cityGrantId='forged';assert.ok(commands.snapshotConflict(game,source));
 const forged=structuredClone(game.state);forged.actionServiceSessions[0].graveyardLicense=false;assert.ok(commands.snapshotConflict(game,forged));
 const sacrifice=()=>({command:'sacrifice',playerId:'a',pokemonIds:['p0','p1','p2'],requestId:'sacrifice'+game.version,expectedVersion:game.version});
 let r=commands.execute(game,'actor',sacrifice(),'now');assert.equal(r.ok,true,r.error);game=JSON.parse(JSON.stringify(r.game));
 const session=game.state.actionServiceSessions[0];assert.equal(session.destroyValue,13125);assert.equal(session.rites.length,2);
 assert.ok(session.sacrifices.every(p=>p.value===4375));assert.ok(session.rites.every(rite=>rite.options.length===4));
 const replay=Object.values(game.graveyardSacrificeReplay)[0];assert.deepEqual(JSON.parse(replay.fingerprint).at(-1),[75,21]);
 const offers=session.rites.map(rite=>rite.options),d=game.undoFoundation.decisions.at(-1);
 r=undo.execute(game,'host',{command:'undo',decisionId:d.id,requestId:'undo-license',expectedVersion:game.version},'later');assert.equal(r.ok,true,r.error);game=r.game;
 assert.ok(game.state.pokemonRecords.every(p=>p.status==='Active'));
 r=commands.execute(game,'actor',sacrifice(),'now');assert.equal(r.ok,true,r.error);assert.deepEqual(r.game.state.actionServiceSessions[0].rites.map(rite=>rite.options),offers);
 assert.match(require('../victory-road-city').reason(game.state,game.cityGrant),/visits/);
 const visitDecision=game.undoFoundation.decisions.find(d=>d.type==='undoGraveyardVisit');const reversed=undo.execute(game,'host',{command:'undo',decisionId:visitDecision.id,requestId:'reverse-visit',expectedVersion:game.version},'later');assert.equal(reversed.ok,true,reversed.error);assert.equal(require('../victory-road-city').reason(reversed.game.state,g.cityGrant),'');
});

for(const [slice,location] of [['ranger-contract','ranger-base'],['graveyard-license','graveyard']])test(slice+' duration and Gym 9 carry',()=>{const city=require('../victory-road-city'),rules=require('../temporary-vending-rules');const state={series:'Kanto',gym:9};const a=city.apply(state,{id:slice,playerId:'a',gateId:'city',sliceId:slice,sliceAcceptedAt:'now'},undefined,'now');assert.equal(rules.upgradeActive(a.state,'a',location),false);city.bindNextSeries(a.state,'Kanto','Johto');a.state.series='Johto';for(const gym of [1,2,3]){a.state.gym=gym;assert.equal(rules.upgradeActive(a.state,'a',location),true);assert.equal(rules.locationBlocked(a.state,'a',location),false);}a.state.gym=4;assert.equal(rules.upgradeActive(a.state,'a',location),false);});

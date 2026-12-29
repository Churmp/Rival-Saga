'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const commands=require('../frontier-commands'),timing=require('../provisional-declaration-runtime'),undo=require('../undo-commands');
const {revealedOffers}=require('../class-breeder-frontier');
const secondary=require('./double-major-test-fixture');
const originalOffers=['group-training','tm-workshop','certification'];
function fixture(){
  const game={id:'breeder-frontier',version:1,members:[{userId:'host',role:'owner'},{userId:'actor',role:'player'}],state:{
    series:'Kanto',gym:3,currentPhase:'action',phaseState:{},log:[],players:[{id:'a',siteUserId:'actor',name:'A',trainerClass:'Breeder',balance:10000}],
    pokemonRecords:[{id:'p',trainerId:'a',name:'Rotom-Wash',status:'Active',rosterType:'Active',effectBuffs:[]}],actionServiceSessions:[]},
    frontierReplay:{[JSON.stringify(['Kanto',3,'a',1])]:[...originalOffers]}};
  timing.actionGymState(game.state,{create:true}).turnOrderPlayerIds=['a'];reserve(game);return game;
}
function reserve(game){return timing.reserveDestination(game.state,{playerId:'a',locationId:'battle-tent',serviceId:'battle-tent-visit',actionNumber:1,requestId:'reserve'},'now');}
const command=(game,kind,extra={})=>({command:kind,playerId:'a',requestId:kind+game.version,expectedVersion:game.version,...extra});
function execute(game,kind,extra={}){const r=commands.execute(game,'actor',command(game,kind,extra),'now');assert.equal(r.ok,true,r.error);return r.game;}
function reverse(game,type){const d=game.undoFoundation.decisions.filter(d=>d.type===type&&d.status==='available').at(-1);
  const r=undo.execute(game,'host',{command:'undo',decisionId:d.id,expectedVersion:game.version,requestId:'undo'+game.version},'later');assert.equal(r.ok,true,r.error);return r.game;}
test('guaranteed Day Care is additional, deduplicated and preserves all rolled offers',()=>{
  const state=fixture().state,rolled=[...originalOffers];
  assert.deepEqual(revealedOffers(state,'a',rolled),[...rolled,'day-care']);
  assert.deepEqual(rolled,originalOffers);
  assert.deepEqual(revealedOffers(state,'a',['day-care',...rolled]),['day-care',...rolled]);
});
test('primary and copied access respect suppression and copied expiry',()=>{
  const state=fixture().state;
  state.players[0].trainerClass='Professor';assert.deepEqual(revealedOffers(state,'a',originalOffers),originalOffers);
  secondary(state,'a','Breeder');assert.equal(revealedOffers(state,'a',originalOffers).length,4);
  state.modifierInstances[0].suppressed=true;assert.equal(revealedOffers(state,'a',originalOffers).length,3);
  state.modifierInstances[0].suppressed=false;state.gym=4;assert.equal(revealedOffers(state,'a',originalOffers).length,3);
  state.gym=3;state.players[0].trainerClass='Breeder';
  state.modifierInstances.push({id:'classless',modifierId:'classless-gym',gymKey:'Kanto:G3',status:'active'});
  assert.equal(revealedOffers(state,'a',originalOffers).length,3);
});
test('offer stays hidden until recipient confirmation and original random replay stays unchanged',()=>{
  const original=fixture();let game=execute(original,'start');
  assert.deepEqual(game.state.actionServiceSessions[0].offers,[]);
  game=execute(game,'ready',{pokemonId:'p'});
  assert.deepEqual(game.state.actionServiceSessions[0].offers,[...originalOffers,'day-care']);
  assert.deepEqual(game.frontierReplay,original.frontierReplay);
  const forged=structuredClone(game.state);forged.actionServiceSessions[0].offers.pop();
  assert.ok(commands.snapshotConflict(game,forged));
  game=reverse(reverse(JSON.parse(JSON.stringify(game)),'undoFrontierReady'),'undoFrontierStart');
  assert.equal(reserve(game).ok,true);
  game=execute(game,'enter',{pokemonId:'p'});
  assert.deepEqual(game.state.actionServiceSessions[0].offers,[...originalOffers,'day-care']);
  assert.deepEqual(game.frontierReplay,original.frontierReplay);
});
test('added Day Care uses existing price, levels, legal TM choice and ordered host undo',()=>{
  let game=execute(fixture(),'enter',{pokemonId:'p'});const baseline=structuredClone(game);
  const buy=command(game,'purchase',{offerId:'day-care',useCredit:false,category:''});
  assert.equal(commands.execute(game,'host',buy,'now').status,403);
  assert.equal(commands.execute(game,'actor',{...buy,expectedVersion:0},'now').status,409);
  const bought=commands.execute(game,'actor',buy,'now');assert.equal(bought.ok,true,bought.error);
  game=JSON.parse(JSON.stringify(bought.game));
  assert.equal(commands.execute(game,'actor',buy,'retry').duplicate,true);
  assert.equal(game.state.players[0].balance,7500);
  assert.equal(game.state.pokemonRecords[0].effectBuffs.at(-1).amount,3);
  assert.ok(game.state.actionServiceSessions[0].pending.choices[0].options.length);
  game=execute(game,'resolve',{choiceIndex:0});
  assert.equal(game.state.pokemonRecords[0].effectBuffs.at(-1).type,'moveGrant');
  game=reverse(reverse(game,'undoFrontierTraining'),'undoFrontierTraining');
  assert.deepEqual(game.state.pokemonRecords,baseline.state.pokemonRecords);
  assert.equal(game.state.players[0].balance,baseline.state.players[0].balance);
  assert.deepEqual(game.state.actionServiceSessions,baseline.state.actionServiceSessions);
});
function paired(){const g=fixture();g.state.pokemonRecords.push({id:'partner',trainerId:'a',name:'Pikachu',currentSpecies:'Pikachu',status:'Active',rosterType:'Active',effectBuffs:[]});return execute(g,'enter',{pokemonId:'p'});}
const breeding={offerId:'day-care',useCredit:false,category:'',partnerPokemonId:'partner',enhancedPokemonId:'partner',enhancementKind:'ability'};
test('pairing pays once, keeps both level gains and replaces only one normal TM',()=>{
  let game=paired();const before=structuredClone(game);
  game=execute(game,'purchase',breeding);
  assert.equal(game.state.players[0].balance,7500);
  assert.deepEqual(game.state.pokemonRecords.map(p=>p.effectBuffs.at(-1).amount),[3,3]);
  const choices=game.state.actionServiceSessions[0].pending.choices;
  assert.ok(choices[0].options.every(o=>o.kind==='move'));
  assert.ok(choices[1].options.every(o=>o.kind==='ability'));
  assert.ok(!choices[1].options.some(o=>['Wonder Guard','Huge Power','Shadow Tag'].includes(o.name)));
  assert.equal(require('../class-breeder-frontier').enhancementAvailable(game.state,'a'),false);
  const pending=structuredClone(game.state.actionServiceSessions[0]);
  const resolve=command(game,'resolve',{choiceIndices:[0,0]});
  game=commands.execute(game,'actor',resolve,'now').game;
  assert.deepEqual(game.state.pokemonRecords.map(p=>p.effectBuffs.at(-1).type),['moveGrant','abilityGrant']);
  assert.equal(commands.execute(game,'actor',resolve,'retry').duplicate,true);
  assert.equal(commands.execute(game,'actor',{...resolve,choiceIndices:[0,1]},'retry').status,409);
  const changed=structuredClone(game);changed.state.pokemonRecords[1].effectBuffs.push({id:'later'});
  const d=changed.undoFoundation.decisions.at(-1);
  assert.equal(undo.execute(changed,'host',{command:'undo',decisionId:d.id,requestId:'blocked',expectedVersion:changed.version},'later').status,409);
  game=reverse(JSON.parse(JSON.stringify(game)),'undoFrontierTraining');
  assert.deepEqual(game.state.actionServiceSessions[0],pending);
  game=reverse(game,'undoFrontierTraining');
  assert.deepEqual(game.state.pokemonRecords,before.state.pokemonRecords);
  assert.equal(game.state.players[0].balance,10000);
  assert.equal(require('../class-breeder-frontier').enhancementAvailable(game.state,'a'),true);
});
test('selection is server validated before payment and unrelated training cannot add a recipient',()=>{
  const game=paired(),before=structuredClone(game);
  for(const extra of [{partnerPokemonId:'p'},{partnerPokemonId:'missing'},{enhancedPokemonId:'missing'},{enhancementKind:'forged'},{offerId:'group-training'}]){
    const r=commands.execute(game,'actor',command(game,'purchase',{...breeding,...extra}),'now');assert.equal(r.status,409,JSON.stringify(extra));
    assert.deepEqual(game,before);
  }
  for(const change of [g=>g.state.pokemonRecords[1].trainerId='other',g=>g.state.pokemonRecords[1].status='Released',g=>g.state.pokemonRecords[1].breederStatus={status:'active'},g=>g.state.players[0].balance=1,g=>g.state.players[0].trainerClass='Professor']){
    const g=structuredClone(game);change(g);const snapshot=structuredClone(g);
    assert.equal(commands.execute(g,'actor',command(g,'purchase',breeding),'now').status,409);assert.deepEqual(g,snapshot);
  }
});
test('Selective Breeding persists once per Gym, while ordinary pairing remains available',()=>{
  let game=paired();
  game.state.actionServiceSessions.push({playerId:'a',series:'Kanto',gym:3,status:'completed',purchases:[{breederEnhancement:{pokemonId:'old',kind:'move'}}]});
  assert.equal(commands.execute(game,'actor',command(game,'purchase',breeding),'now').status,409);
  game=execute(game,'purchase',{offerId:'day-care',useCredit:false,category:'',partnerPokemonId:'partner'});
  assert.ok(game.state.actionServiceSessions[0].pending.choices.every(c=>c.options.every(o=>o.kind==='move')));
  // The actual authoritative Frontier purchase receipts are already guarded as part of session.purchases.
  const guarded=structuredClone(game.state);guarded.actionServiceSessions[0].purchases[0].pokemonIds=['p'];
  assert.ok(commands.snapshotConflict(game,guarded));
});
test('move enhancement can target primary alone; loss after purchase retains the earned choice',()=>{
  let game=paired();game=execute(game,'purchase',{offerId:'day-care',useCredit:true,category:'',enhancedPokemonId:'p',enhancementKind:'move'});
  assert.equal(game.state.players[0].balance,10000);
  assert.equal(game.state.actionServiceSessions[0].pending.choices.length,1);
  assert.ok(game.state.actionServiceSessions[0].pending.choices[0].options.some(o=>o.name==='Flamethrower'));
  game.state.players[0].trainerClass='Professor';
  game=execute(game,'resolve',{choiceIndex:0});
  assert.equal(game.state.pokemonRecords[0].effectBuffs.at(-1).duration,'permanent');
  assert.equal(game.state.pokemonRecords[1].effectBuffs.length,0);
});
test('copied Breeder can pair, suppressed Breeder cannot, and incomplete rewards are atomic',()=>{
  let g=paired();g.state.players[0].trainerClass='Professor';secondary(g.state,'a','Breeder');
  const inactive=structuredClone(g);inactive.state.modifierInstances[0].suppressed=true;
  assert.equal(commands.execute(inactive,'actor',command(inactive,'purchase',breeding),'now').status,409);
  g=execute(g,'purchase',breeding);const before=structuredClone(g);
  for(const choices of [{choiceIndex:0},{choiceIndices:[0,99999]},{choiceIndices:[0]},{choiceIndices:[0,0,0]}]){
    assert.equal(commands.execute(g,'actor',command(g,'resolve',choices),'now').ok,false);assert.deepEqual(g,before);
  }
});
test('whole paired visit undo refunds one Action and restores both records and enhancement use',()=>{
  let game=execute(execute(paired(),'purchase',breeding),'resolve',{choiceIndices:[0,0]});
  const replay=structuredClone(game.frontierReplay),group=undo.view(game,'host').actionGroups[0];
  assert.equal(group.blockedReason,'');
  const c={command:'undo-action',decisionId:group.id,requestId:'whole-pair',expectedVersion:game.version};
  assert.equal(undo.execute(game,'actor',c,'later').status,403);
  const r=undo.execute(game,'host',c,'later');assert.equal(r.ok,true,r.error);game=r.game;
  assert.equal(game.state.players[0].balance,10000);
  assert.deepEqual(game.state.pokemonRecords.map(p=>p.effectBuffs),[[],[]]);
  assert.equal(timing.actionUsed(timing.actionGymState(game.state),'a',game.state),0);
  assert.equal(game.state.actionServiceSessions.length,0);
  assert.equal(require('../class-breeder-frontier').enhancementAvailable(game.state,'a'),true);
  assert.deepEqual(game.frontierReplay,replay);
  assert.equal(undo.execute(game,'host',c,'retry').duplicate,true);
});
test('production HTTP reveals and purchases Breeder Day Care, persists and undoes the reward',async()=>{
  const fs=require('node:fs'),path=require('node:path');
  const {startTemporaryServer,stopTemporaryServer}=require('./token-controller-test-fixture');
  const server=await startTemporaryServer('class-c-breeder-frontier');
  try{
    async function post(route,body,cookie=''){
      const r=await fetch(server.baseUrl+route,{method:'POST',headers:{'content-type':'application/json',cookie},body:JSON.stringify(body)});
      return {status:r.status,body:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]||''};
    }
    const actor=await post('/api/users',{loginId:'actor',password:'test-password',createOnly:true});assert.equal(actor.status,201);
    const host=await post('/api/users',{loginId:'host',password:'test-password',createOnly:true});assert.equal(host.status,201);
    const file=path.join(server.dataDir,'games','breeder-frontier.json');fs.writeFileSync(file,JSON.stringify(fixture()));
    const route='/api/games/breeder-frontier/frontier',read=()=>JSON.parse(fs.readFileSync(file));
    let game=read();const enter=command(game,'enter',{pokemonId:'p'});
    assert.equal((await post(route,enter)).status,401);
    assert.equal((await post(route,enter,host.cookie)).status,403);
    let result=await post(route,enter,actor.cookie);assert.equal(result.status,200,JSON.stringify(result.body));
    game=read();assert.deepEqual(game.state.actionServiceSessions[0].offers,[...originalOffers,'day-care']);
    const buy=command(game,'purchase',{offerId:'day-care',useCredit:false,category:''});
    result=await post(route,buy,actor.cookie);assert.equal(result.status,200,JSON.stringify(result.body));
    game=read();assert.equal(game.state.players[0].balance,7500);
    assert.equal((await post(route,buy,actor.cookie)).body.duplicate,true);assert.deepEqual(read(),game);
    const choices=game.state.actionServiceSessions[0].pending.choices;
    result=await post(route,command(game,'resolve',{choiceIndex:0}),actor.cookie);assert.equal(result.status,200,JSON.stringify(result.body));
    game=read();assert.equal(game.state.pokemonRecords[0].effectBuffs.at(-1).type,'moveGrant');
    const d=game.undoFoundation.decisions.at(-1);
    result=await post('/api/games/breeder-frontier/undo',{command:'undo',decisionId:d.id,expectedVersion:game.version,requestId:'undo-reward'},host.cookie);
    assert.equal(result.status,200,JSON.stringify(result.body));
    game=read();assert.deepEqual(game.state.actionServiceSessions[0].pending.choices,choices);
    assert.equal(game.state.pokemonRecords[0].effectBuffs.at(-1).type,'levelBonus');
  }finally{await stopTemporaryServer(server);}
});

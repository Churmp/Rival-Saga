'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const lucky=require('../perk-lucky-break'),award=require('../perk-lucky-modifier'),perks=require('../perk-commands');
const roulette=require('../modifier-roulette-effects');
const now='2026-12-28T00:00:00Z',gymKey='Kanto:G1';
const reload=g=>JSON.parse(JSON.stringify(g));
function fixture(currentPhase='start'){
  return {id:'awards',status:'active',version:1,activity:[],members:[{userId:'host',role:'owner'},{userId:'other',role:'player'}],
    state:{series:'Kanto',gym:1,currentPhase,phaseState:{[gymKey]:{currentPhase}},testingTools:{freeMode:true},
      players:[{id:'a',siteUserId:'host',perks:['Lucky Break'],inventory:[]},{id:'b',siteUserId:'other',inventory:[]}],
      pokemonRecords:[],interactionEvents:[],log:[],transactions:[],moneyLedger:[],lingeringStatuses:[]}};
}
function ok(r){assert.ok(r.ok,r.reason||r.error);return reload(r.game);}
function undo(g){
  const d=g.undoFoundation.decisions.findLast(d=>d.status==='available');
  return ok(require('../undo-commands').execute(g,'host',{command:'undo',decisionId:d.id,requestId:'undo-'+g.version,expectedVersion:g.version},now));
}
const cmd=(g,action)=>({command:'lucky-modifier',action,playerId:'a',findId:award.view(g,'host').id,requestId:'take-'+action+g.version,expectedVersion:g.version});
const pick=(g,action)=>ok(perks.execute(g,'host',cmd(g,action),now));
for(const modifierId of ['token-drop','tm-giveaway']){
  const api=modifierId==='token-drop'?require('../modifier-resource-grant-commands'):require('../modifier-development-commands');
  const open=(g,command='apply')=>api.execute(g,'host',{command,modifierId,gymKey,requestId:command+g.version,expectedVersion:g.version},{now,random:()=>0});
  for(const keep of ['first','reroll'])test(modifierId+' private comparison and delivery of '+keep+' with correction',()=>{
    let g=ok(open(fixture()));
    const other=g.state.players[1].inventory;
    assert.equal(other.length,1);
    assert.equal(g.state.players[0].inventory.length,0);
    assert.equal(award.view(g,'other').first,undefined);
    const c=cmd(g,'compare');
    assert.equal(perks.execute(g,'other',c,now).ok,false);
    assert.equal(perks.execute(g,'host',{...c,roll:1},now).ok,false);
    g=ok(perks.execute(g,'host',c,now));
    assert.ok(perks.execute(g,'host',c,now).duplicate);
    const view=award.view(g,'host');
    assert.ok(view.reroll);
    assert.equal(award.view(g,'other').reroll,undefined);
    assert.equal(open(g,'undo').ok,false);
    g=pick(g,keep);
    assert.equal(award.view(g,'host'),null);
    assert.deepEqual(g.state.players[0].inventory.map(i=>i.name),[view[keep].name]);
    assert.deepEqual(g.state.players[1].inventory,other);
    assert.equal(lucky.availableForPlayer(g.state,'a'),false);
    g=undo(g);
    assert.deepEqual(award.view(g,'host'),view);
    g=undo(g);
    assert.ok(lucky.availableForPlayer(g.state,'a'));
    assert.deepEqual(award.view(pick(g,'compare'),'host'),view);
    g=ok(open(g,'undo'));
    assert.equal(g.state.interactionEvents.length,0);
    assert.ok(g.state.players.every(p=>!p.inventory.length));
  });
  test(modifierId+' advances to the next owner without sharing results or uses',()=>{
    const seed=fixture();
    seed.state.players[1].perks=['Lucky Break'];
    const g=ok(open(seed));
    assert.ok(g.state.players.every(p=>!p.inventory.length));
    const second=pick(g,'first');
    assert.equal(award.view(second,'host').first,undefined);
    const offer=award.view(second,'other');
    assert.ok(offer.canCompare);
    const play=(s,action)=>ok(perks.execute(s,'other',{...cmd(s,action),playerId:'b',findId:offer.id},now));
    const done=play(play(second,'compare'),'reroll');
    assert.ok(lucky.availableForPlayer(done.state,'a'));
    assert.equal(lucky.availableForPlayer(done.state,'b'),false);
    assert.ok(done.state.players.every(p=>p.inventory.length===1));
    done.state.players[1].inventory=[];
    const d=done.undoFoundation.decisions.at(-1);
    assert.match(award.reason(done,d),/Restore/);
  });
  test(modifierId+' can pass without spending, including on a personal Roulette award',()=>{
    const g=fixture('action');
    const catalogId=(api.tokenDropPool||api.tmPool)()[0].id;
    const patch=roulette.apply(g,{instanceId:'roulette-1',addModifierId:modifierId,
      grantSelections:g.state.players.map(p=>({playerId:p.id,catalogId,roll:0}))},now);
    const kept=pick(reload(g),'first');
    assert.ok(lucky.availableForPlayer(kept.state,'a'));
    assert.equal(kept.state.players[0].inventory.length,1);
    assert.throws(()=>roulette.reverse(kept,patch),/personal Modifier/);
    roulette.reverse(undo(kept),patch);
  });
}

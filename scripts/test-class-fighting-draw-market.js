'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fixture=require('./fighting-draw-market-fixture');
const api=kind=>require(kind==='draft'?'../opening-flow-commands':'../event-auction-commands');
const market=g=>g.gymEventEngine.procedures[0].market;
const bonuses=g=>g.state.pokemonRecords.filter(p=>p.acquisitionMetadata?.ability==='fighting-draw');
let seq=0;
function invoke(g,kind,user,body){return api(kind).execute(g,user,{gymKey:'Kanto:G3',requestId:'market-'+(++seq),expectedVersion:g.version,...body},{now:'2026-12-11T15:00:00Z',random:()=>0});}
function run(g,kind,user,body){const before=structuredClone(g),r=invoke(g,kind,user,body);assert.equal(r.ok,true,r.reason);assert.deepEqual(g,before,'Input game must stay unchanged');return JSON.parse(JSON.stringify(r.game));}
function grant(g,kind,playerId='a'){
 if(kind==='draft')return run(g,kind,playerId==='a'?'alice':'bob',{command:'draft-pick',playerId,targetId:market(g).pool[market(g).index]});
 g=run(g,kind,'alice',{command:'auction-bid',playerId:'a',amount:500});return run(g,kind,'bob',{command:'auction-pass',playerId:'b'});
}
test('The advertised Auction Level belongs to the lot and preserves the winner’s Tax Collector allowance',()=>{
 const g=fixture('auction'),tax=require('../perk-tax-collector'),collector=g.state.players.find(p=>p.id==='b');
 collector.perks=['Tax Collector'];tax.open(g.state);tax.current(g.state).marks.push({id:'mark',playerId:'b',targetId:'a',status:'active'});
 const won=grant(g,'auction'),lot=market(won).awards[0].pokemon;
 assert.deepEqual(lot.effectBuffs.map(b=>[b.type,b.amount,b.duration]),[['levelBonus',1,'permanent']]);
 assert.equal(won.state.players[0].balance,g.state.players[0].balance-500);assert.equal(won.state.players[1].balance,collector.balance);
 assert.deepEqual(tax.current(won.state).charges,[]);
 const reset=run(won,'auction','host',{command:'auction-restart'});assert.deepEqual(reset.state.players,g.state.players);
 assert.deepEqual(tax.current(grant(reset,'auction').state).charges,[]);
});
for(const kind of ['draft','auction'])for(const secondary of [false,true])test('Fighting Draw '+kind+' '+secondary+': source claim, retry, reload, exact correction and replay',()=>{
 let g=fixture(kind,{secondary}),before=structuredClone(g);g=grant(g,kind);
 assert.equal(bonuses(g).length,1);const bonus=bonuses(g)[0],award=market(g).awards[0];
 assert.equal(bonus.acquisitionMetadata.classSourceKind,secondary?'secondary':'primary');assert.equal(award.fightingDraw.pokemon.id,bonus.id);
 assert.ok(!g.state.interactionEvents.length);assert.match(g.state.log[0].item,/Fighting Draw/);
 assert.equal(award.pokemon.effectBuffs.length,kind==='auction'?1:0);assert.equal(bonus.effectBuffs.length,0);
 const receipt=kind==='draft'?g.openingFlowLedger.receipts.at(-1):g.gymEventEngine.procedures[0].auctionReceipts.at(-1);
 const repeated=invoke(g,kind,kind==='draft'?'alice':'bob',{command:kind==='draft'?'draft-pick':'auction-pass',playerId:kind==='draft'?'a':'b',...(kind==='draft'?{targetId:market(g).pool[0]}:{}),requestId:receipt.id||receipt.requestId});
 assert.equal(repeated.duplicate,true,repeated.reason);
 for(const field of ['teambuilder','serverLockedTeams']){
  const locked=structuredClone(g);(field==='serverLockedTeams'?locked:locked.state)[field]={slots:[bonus.id]};const snapshot=structuredClone(locked);
  assert.match(invoke(locked,kind,'host',{command:kind+'-undo'}).reason,/team selections/);assert.deepEqual(locked,snapshot);
 }
 const developed=structuredClone(g);bonuses(developed)[0].effectBuffs.push({id:'later',type:'levelBonus',amount:1});assert.match(invoke(developed,kind,'host',{command:kind+'-restart'}).reason,/later changes/);
 g=run(g,kind,'host',{command:kind+'-restart'});assert.deepEqual(g.state.pokemonRecords,before.state.pokemonRecords);assert.deepEqual(g.state.players,before.state.players);assert.deepEqual(market(g).pool,market(before).pool);
 g=grant(g,kind);assert.equal(bonuses(g)[0].name,bonus.name);assert.equal(g.state.pokemonRecords.length,2);
});
for(const kind of ['draft','auction'])test('Fighting Draw '+kind+': acquisition income and source price reverse together',()=>{
 let g=fixture(kind);g.state.modifierInstances=[{id:'bounty',modifierId:'type-bounty',gymKey:'Kanto:G3',status:'active',parameters:{types:['Fighting','Fire','Water']}}];
 const before=structuredClone(g);g=grant(g,kind);assert.equal(g.state.moneyLedger.filter(l=>l.sourceType==='type-bounty').length,2);
 assert.equal(market(g).awards[0].payments.length,kind==='draft'?2:3);
 g=run(g,kind,'host',{command:kind+'-restart'});assert.deepEqual(g.state.players,before.state.players);assert.ok(g.state.moneyLedger.every(l=>l.undone));
 g=grant(g,kind);assert.equal(g.state.moneyLedger.filter(l=>!l.undone&&l.sourceType==='type-bounty').length,2);
});
for(const kind of ['draft','auction'])test('Fighting Draw '+kind+': unauthorized and suppressed Class paths',()=>{
 let g=fixture(kind);const before=structuredClone(g),body=kind==='draft'?{command:'draft-pick',playerId:'a',targetId:market(g).pool[0]}:{command:'auction-bid',playerId:'a',amount:500};
 assert.equal(invoke(g,kind,'bob',body).status,403);assert.deepEqual(g,before);
 assert.equal(invoke(g,kind,'alice',{command:kind+'-restart'}).status,403);
 g.state.modifierInstances=[{id:'classless',modifierId:'classless-gym',gymKey:'Kanto:G3',status:'active'}];g=grant(g,kind);assert.equal(bonuses(g).length,0);
});
for(const kind of ['draft','auction'])test('Fighting Draw '+kind+': exhausted child pool rejects the complete acquisition atomically',()=>{
 let g=fixture(kind);for(const [i,p] of require('../class-fighting-draw').pool(g.state,'a').entries())g.state.pokemonRecords.push({id:'owned-'+i,name:p.name,trainerId:'a',status:'Active',rosterType:'Active'});
 if(kind==='auction')g=run(g,kind,'alice',{command:'auction-bid',playerId:'a',amount:500});
 const before=structuredClone(g),r=invoke(g,kind,kind==='draft'?'alice':'bob',kind==='draft'?{command:'draft-pick',playerId:'a',targetId:market(g).pool[0]}:{command:'auction-pass',playerId:'b'});
 assert.equal(r.ok,false);assert.match(r.reason,/No eligible Fighting Draw/);assert.deepEqual(g,before);
});
test('Fighting Draw Draft Night: restart reverses all owners and a failed earlier inverse commits nothing',()=>{
 let g=fixture('draft');g=grant(g,'draft');g=grant(g,'draft','b');assert.equal(bonuses(g).length,2);
 const used=structuredClone(g);bonuses(used).find(p=>p.trainerId==='a').effectBuffs.push({id:'later'});const before=structuredClone(used);
 assert.equal(invoke(used,'draft','host',{command:'draft-restart'}).ok,false);assert.deepEqual(used,before);
 g=run(g,'draft','host',{command:'draft-restart'});assert.equal(g.state.pokemonRecords.length,0);assert.equal(market(g).index,0);
});
test('Fighting Draw Auction: multiple wins restore cash and rewards in reverse settlement order',()=>{
 let g=fixture('auction');g.state.modifierInstances=[{id:'bounty',modifierId:'type-bounty',gymKey:'Kanto:G3',status:'active',parameters:{types:['Fighting','Fire','Water']}}];
 const original=structuredClone(g);g=grant(g,'auction');g=grant(g,'auction');assert.equal(bonuses(g).length,2);
 const used=structuredClone(g);bonuses(used)[0].effectBuffs.push({id:'later'});const before=structuredClone(used);
 assert.equal(invoke(used,'auction','host',{command:'auction-restart'}).ok,false);assert.deepEqual(used,before);
 g=run(g,'auction','host',{command:'auction-restart'});assert.equal(g.state.pokemonRecords.length,0);assert.deepEqual(g.state.players,original.state.players);
 assert.equal(market(g).index,0);assert.ok(g.state.moneyLedger.every(l=>l.undone));
});

for(const kind of ['draft','auction'])test('Painter offer follows the deciding Trainer through '+kind+' picks, retry and correction',()=>{
 const copy=require('../class-copy-customization');
 let g=fixture(kind);
 for(const player of g.state.players)Object.assign(player,{trainerClass:'Painter',trainerClassInstanceId:'painter-'+player.id});
 const buff={id:'original',type:'abilityGrant',abilityName:'Levitate',duration:'permanent',status:'active'};
 g.state.pokemonRecords.push({id:'donor',trainerId:'c',name:'Gastly',effectBuffs:[buff]});
 copy.capture(g,[{pokemonId:'donor',buff}],'now');
 const initial=['a','b'].map(id=>copy.offers(g,id));
 assert.ok(initial.every(rows=>rows.length===1));
 const play=(id,index)=>kind==='draft'?{command:'draft-pick',playerId:id,targetId:market(g).pool[index]}:
   id==='a'?{command:'auction-bid',playerId:id,amount:500}:{command:'auction-pass',playerId:id};
 const first={...play('a',0),requestId:'first'};
 assert.equal(invoke(g,kind,'bob',first).ok,false);
 g=run(g,kind,'alice',first);assert.equal(invoke(g,kind,'alice',first).duplicate,true);
 assert.deepEqual(copy.offers(g,'a'),[]);assert.deepEqual(copy.offers(g,'b'),initial[1]);
 g=run(g,kind,'bob',play('b',1));
 assert.deepEqual(copy.offers(g,'b'),[]);
 g=run(g,kind,'host',{command:kind+'-undo'});
 assert.deepEqual(copy.offers(g,'b'),initial[1]);assert.deepEqual(copy.offers(g,'a'),[]);
 g=run(g,kind,'bob',play('b',1));
 g=run(g,kind,'host',{command:kind+'-restart'});
 assert.deepEqual(['a','b'].map(id=>copy.offers(g,id)),initial);
});

for(const kind of ['draft','auction'])test('Lucky Break on the winner’s Fighting Draw · '+kind,()=>{
 const original=fixture(kind,{secondary:true}),picks=require('../class-bonus-choice');
 original.state.players[0].perks=['Lucky Break'];
 let game=grant(original,kind);
 const checked=r=>{assert.ok(r.ok,r.error||r.reason);return JSON.parse(JSON.stringify(r.game));};
 const view=()=>picks.view(game,['a']);
 const first=view().name;
 assert.equal(picks.view(game,['b']),undefined);
 assert.ok(!JSON.stringify(require('../event-acquisition-market').view(game.gymEventEngine.procedures[0])).includes('bonusOffer'));
 assert.equal(bonuses(game).length,0);
 const paid=game.state.players[0].balance;
 assert.equal(paid,original.state.players[0].balance-(kind==='auction'?500:0));
 assert.equal(invoke(game,kind,'bob',kind==='draft'?{command:'draft-pick',playerId:'b',targetId:market(game).pool[1]}:{command:'auction-pass',playerId:'b'}).ok,false);
 const pick=choice=>{
  const input={command:picks.type,stepId:view().stepId,choice,playerId:'a',requestId:'choose'+ ++seq,expectedVersion:game.version};
  const api=require('../roster-commands');
  assert.equal(api.execute(game,'bob',input,'now').status,403);
  game=checked(api.execute(game,'alice',input,'now'));
  assert.equal(api.execute(game,'alice',input,'later').duplicate,true);
 };
 pick('compare');const extra=view().reroll;assert.notEqual(first,extra);
 pick('reroll');
 assert.equal(bonuses(game)[0].name,extra);
 assert.equal(game.state.players[0].balance,paid);
 assert.equal(invoke(game,kind,'host',{command:kind+'-undo'}).ok,false);
 for(let i=0;i<2;i++)game=checked(require('../undo-commands').execute(game,'host',{command:'undo',decisionId:game.undoFoundation.decisions.findLast(d=>d.status==='available').id,
  requestId:'undo'+ ++seq,expectedVersion:game.version},'later'));
 game=run(game,kind,'host',{command:kind+'-restart'});
 assert.equal(game.state.players[0].balance,original.state.players[0].balance);
 assert.deepEqual(game.state.pokemonRecords,[]);
 game=grant(game,kind);assert.equal(view().name,first);
 pick('compare');assert.equal(view().reroll,extra);
});

'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const commands=require('../bulletin-commands'),board=require('../bulletin-automation'),model=require('../bulletin-predictions');
const settlement=require('../bulletin-settlement'),replay=require('../battle-replay');
const {bulletinQuestRewards}=require('../bulletin-quest-data');
const now='2026-12-26T12:00:00Z',phase='Kanto:G1',ctx={series:'Kanto',gym:1};
function fixture(title,step='teamPreview'){
  const [difficulty,pool]=Object.entries(board.pool).find(([,rows])=>rows.some(([t])=>t===title));
  const players=['a','b','c','d','e'].map(id=>({id,name:id,siteUserId:id,balance:10000}));
  const pokemonRecords=players.map((p,i)=>({id:p.id+'1',trainerId:p.id,name:['Pikachu','Eevee','Abra','Gastly','Squirtle'][i]}));
  const teams=Object.fromEntries(pokemonRecords.map(p=>[p.trainerId,{locked:step!=='teamPreparation',lockedSlots:[{pokemonRecordId:p.id,selectedBattleSpecies:p.name}]}]));
  const battles=['ab','ac','ad','ae','bc','bd'].map(id=>({id,player1Id:id[0],player2Id:id[1],status:'Not Started'}));
  return {version:1,members:players.map(p=>({userId:p.id,role:'player'})),state:{...ctx,players,pokemonRecords,log:[],moneyLedger:[],
    phaseState:{[phase]:{currentPhase:'battle',battlePhase:{substep:step}}},
    battleTeams:{[phase]:teams},battleSchedules:{[phase]:{generatedBattles:battles}},battleRecords:[],
    bulletinBoardSessions:[{...ctx,confirmed:true,status:'active',id:'v',playerId:'a',quests:[{id:'q',title,difficulty,description:pool.find(([t])=>t===title)[1],reward:bulletinQuestRewards[difficulty],status:'active',paid:false}]}]}};
}
const quest=g=>g.state.bulletinBoardSessions[0].quests[0];
const cmd=(g,values)=>({command:'predict',playerId:'a',questId:'q',values,requestId:'r'+g.version,expectedVersion:g.version});
function predict(g,values,when=now){
  const c=cmd(g,values),result=commands.execute(g,'a',c,when);
  assert.ok(result.ok,result.error);
  const retry=commands.execute(result.game,'a',c,when);
  assert.equal(retry.duplicate,true);
  return result.game;
}
function battle(g,id){
  const s=g.state;
  const r={...ctx,id,scheduledBattleId:id,player1Id:id[0],player2Id:id[1],winnerId:id[0]};
  for(let i=0;i<2;i++){
    const mon=s.pokemonRecords.find(p=>p.trainerId===id[i]);
    r['player'+(i+1)+'Pokemon']=[{pokemonId:mon.id,pokemonName:mon.name,alive:!i,kos:1-i}];
  }
  const log=['|player|p1|First','|player|p2|Second','|start','|switch|p1a: Hit|'+r.player1Pokemon[0].pokemonName+'|100/100',
    '|switch|p2a: Target|'+r.player2Pokemon[0].pokemonName+'|100/100','|turn|1','|move|p1a: Hit|Tackle|p2a: Target','|-damage|p2a: Target|0 fnt','|faint|p2a: Target','|win|First'].join('\n');
  r.replay=replay.parse(log,s,r);
  s.battleRecords.push(r);
  return r;
}
function payout(g,undo){
  const reward=quest(g).reward;
  assert.equal(settlement.settle(g,now).filter(c=>c.ledger).length,1);
  assert.equal(g.state.players[0].balance,10000+reward);
  assert.equal(g.state.moneyLedger.length,1);assert.equal(quest(g).paid,true);
  const saved=JSON.parse(JSON.stringify(g));
  assert.equal(settlement.settle(saved,now).length,0);
  if(undo){
    undo(saved);
    settlement.settle(saved,now);
    assert.equal(saved.state.players[0].balance,10000);
    assert.equal(saved.state.moneyLedger.length,0);assert.equal(quest(saved).paid,false);
  }
}
for(const [title,values,id] of [
  ['Bookie',['bc','b'],'bc'],['Opening Read',['ab','b1'],'ab'],['Bounty Hunter',['b'],'ab'],
  ['Guts & Glory',['ab','a1'],'ab'],['Called Shot',['b','a1','b1'],'ab']
])test(title+' locks before the result and pays once through save and correction',()=>{
  const g=predict(fixture(title),values);
  assert.equal(commands.execute(g,'a',cmd(g,values),now).status,409);
  assert.equal(settlement.settle(g,now).length,0);
  const r=battle(g,id);
  if(['Opening Read','Guts & Glory','Called Shot'].includes(title)){
    const saved=r.replay;delete r.replay;
    assert.equal(settlement.settle(g,now).length,0);r.replay=saved;
  }
  payout(g,x=>x.state.battleRecords[0].undone=true);
});
test('Scout Report waits for Preview, matches the specified opponent and follows a corrected lineup',()=>{
  const g=predict(fixture('Scout Report','teamPreparation'),['b','Eevee']);
  g.state.battleTeams[phase].b.locked=true;
  assert.equal(settlement.settle(g,now).length,0);
  g.state.phaseState[phase].battlePhase.substep='teamPreview';
  payout(g,x=>x.state.battleTeams[phase].b.lockedSlots[0].selectedBattleSpecies='Abra');
});
test('Locked-In publishes the roster and requires two wins with the full matching lock',()=>{
  const g=predict(fixture('Locked-In','teamPreparation'),['a1']);
  assert.match(g.state.log[0].item,/Pikachu/);
  g.state.battleTeams[phase].a.locked=true;
  battle(g,'ab');assert.equal(settlement.settle(g,now).length,0);
  battle(g,'ac');payout(g,x=>x.state.battleTeams[phase].a.lockedSlots.push({pokemonRecordId:'a2'}));
});
test('Most Wanted only accepts private report targets, pays on three distinct opposing KOs',()=>{
  let g=fixture('Most Wanted');
  const targets=['b','c','d','e'].map(ownerPlayerId=>({ownerPlayerId,pokemonRecordId:ownerPlayerId+'1',set:{moves:['secret']}}));
  const values=targets.map(t=>t.pokemonRecordId);
  assert.equal(commands.execute(g,'a',cmd(g,values),now).status,409);
  g.privateGameplayRecords=[{kind:'ranger-battle-report',recipientPlayerId:'a',gymId:phase,targets}];
  g=predict(g,values);assert.doesNotMatch(JSON.stringify(quest(g)),/secret|b1/);
  battle(g,'ab');battle(g,'ac');assert.equal(settlement.settle(g,now).length,0);
  battle(g,'ad');payout(g,x=>x.state.battleRecords[0].replay.reports[0].knockouts=[]);
});
test('Wild Hunch counts a secondary type on a legal reroll only after the pick',()=>{
  let g=fixture('Wild Hunch');
  g.state.v2={actionPhaseBySeriesId:{Kanto:{actions:[{resultId:'r',gym:1}]}},routeEncounterBySeriesId:{Kanto:{routes:[{encounterResults:[
    {resultId:'r',currentRevision:1,revisions:[{revisionNumber:1,residentId:'n',types:['Ghost','Poison']}]}]}]}}};
  g=predict(g,['Poison']);assert.equal(settlement.settle(g,now).length,0);
  const result=g.state.v2.routeEncounterBySeriesId.Kanto.routes[0].encounterResults[0];
  result.currentRevision=2;result.revisions.push({revisionNumber:2,residentId:'x',types:['Water','Poison']});
  payout(g,x=>x.state.v2.routeEncounterBySeriesId.Kanto.routes[0].encounterResults[0].currentRevision=1);
});
test('Hard Read cannot reuse a failed prediction and can predict the next spin',()=>{
  let g=fixture('Hard Read');
  g.state.wheelSessions=[{...ctx,rolls:[]}];
  g=predict(g,['Master Ball']);
  assert.equal(commands.execute(g,'a',cmd(g,['Cash']),now).status,409);
  g.state.wheelSessions[0].rolls.push({id:'spin1',outcomeLabel:'Cash'});
  settlement.settle(g,now);assert.equal(quest(g).paid,false);
  g=predict(g,['Master Ball']);
  g.state.wheelSessions[0].rolls.push({id:'spin2',outcomeLabel:'Master Ball',reroll:true});
  payout(g,x=>x.state.wheelSessions[0].rolls.pop());
});
test('account, duplicate receipt, phase, match, reveal and incoming snapshot checks',()=>{
  const g=fixture('Bookie'),c=cmd(g,['bc','b']);
  assert.equal(commands.execute(g,'b',c,now).status,403);
  assert.equal(commands.execute(g,'a',{...c,expectedVersion:0},now).status,409);
  assert.equal(commands.execute(g,'a',cmd(g,['ab','b']),now).status,409);
  const next=predict(g,c.values);
  assert.equal(commands.execute(next,'a',{...c,values:['bd','b']},now).status,409);
  assert.ok(commands.snapshotConflict(g,next.state));
  g.state.battleSchedules[phase].generatedBattles.find(b=>b.id==='bc').status='In Progress';
  assert.equal(commands.execute(g,'a',c,now).status,409);
  assert.equal(commands.execute(fixture('Scout Report'),'a',cmd(g,['b','Eevee']),now).status,409);
  assert.equal(commands.execute(fixture('Called Shot','rivalBattles'),'a',cmd(g,['b','a1','b1']),now).status,409);
  assert.equal(commands.execute(fixture('Opening Read'),'a',cmd(g,['ab','c1']),now).status,409);
});
test('Ultra Mode requires five unique correct answers before the server deadline',()=>{
  const g=predict(fixture(model.quiz),[]),round=quest(g).challenge;
  assert.equal(new Set(round.dex).size,5);
  const dex=require('../pokemon-build-data').pokemon;
  const names=round.dex.map(n=>Object.keys(dex).filter(k=>dex[k].dex===n).sort((a,b)=>a.length-b.length)[0]);
  assert.equal(commands.execute(g,'a',cmd(g,names),new Date(round.until+1).toISOString()).status,409);
  const failed=predict(g,['wrong',...names.slice(1)]);
  assert.equal(settlement.settle(failed,now).length,0);
  const next=predict(g,names,new Date(round.until-1).toISOString());
  payout(next);
});


test('Hard Read uses Class, Roulette, Collector, Victory Road, All In, Format and Momentum rolls',()=>{
  const sources=[
    ['Ranger',g=>g.state.classAcquisitions=[{...ctx,rolls:[{id:'roll',result:'Ranger'}]}]],
    ['Change',g=>g.state.actionServiceSessions=[{...ctx,locationId:'gamecorner',modifierRoulette:{id:'mr',rolled:'change'}}]],
    ['Bonus',g=>g.state.actionServiceSessions=[{...ctx,id:'corner',locationId:'gamecorner',roulette:{spins:[{label:'Bonus'}]}}]],
    ['Hit',g=>g.state.log.unshift({...ctx,id:'log',type:'route-acquisition',item:'Caught · Collector Wheel hit'})],
    ['Training Gate',g=>g.victoryRoad={rolls:[{...ctx,id:'roll',gateId:'training'}],events:[{id:'vr',type:'victory-road-started',rollId:'roll',gateId:'training'}]}],
    ['Signing Bonus',g=>g.victoryRoad={rolls:[{...ctx,id:'roll'}],allInRecords:{roll:{rollId:'roll',outcome:'signing-bonus'}}}],
    ['Monotype',g=>g.formatReplacementLedger={records:[{id:'format',coveredSeries:ctx.series,coveredGym:ctx.gym,draws:[{result:'monotype'}]}]}],
    ['Master Ball',g=>g.momentumWheel={spins:[{id:'momentum',outcome:'master-ball'}]}]
  ];
  for(const [choice,add]of sources){
    const g=predict(fixture('Hard Read'),[choice]);
    add(g);payout(g);
  }
});
test('Momentum rerolls are separately predictable and the original hit remains valid',()=>{
  let g=fixture('Hard Read');
  g.momentumWheel={spins:[{id:'spin',outcome:'cash'}]};
  g=predict(g,['Injection']);
  assert.equal(settlement.settle(g,now).length,0);
  const spin=g.momentumWheel.spins[0];
  Object.assign(spin,{outcome:'injection',rerollRevision:2});
  payout(g);
  Object.assign(spin,{outcome:'cash',rerollRevision:3});
  assert.equal(settlement.settle(g,now).length,0);
  assert.equal(quest(g).paid,true);
});
test('A chosen Route resident and a closed matchup cannot be used as fresh evidence',()=>{
  const g=predict(fixture('Wild Hunch'),['Water']);
  g.state.v2={actionPhaseBySeriesId:{Kanto:{actions:[{resultId:'r',gym:1}]}},routeEncounterBySeriesId:{Kanto:{routes:[{encounterResults:[
    {resultId:'r',currentRevision:1,revisions:[{revisionNumber:1,residentId:'n',types:['Water'],reason:'master-ball-selection'}]}]}]}}};
  assert.equal(settlement.settle(g,now).length,0);
  const late=fixture('Called Shot');battle(late,'ab');
  assert.equal(commands.execute(late,'a',cmd(late,['b','a1','b1']),now).status,409);
});

test('Ranger report command supplies Most Wanted without delivering private sets or marks to a rival',()=>{
  const g=fixture('Most Wanted'),s=g.state;
  s.actionServiceSessions=[{...ctx,id:'ranger',playerId:'a',actionVisitId:'visit',locationId:'ranger-base',status:'completed'}];
  s.actionPhaseState={selections:{'Kanto-G1':{playerVisits:{a:[{id:'visit',locationId:'ranger-base'}]}}}};
  for(const t of Object.values(s.battleTeams[phase]))t.lockedSlots[0].setSnapshot={level:100,moves:['private-move']};
  const selections=s.players.slice(1).map(p=>({ownerPlayerId:p.id,pokemonRecordId:p.id+'1'}));
  const report=require('../battle-report-commands').execute(g,'a',{command:'receive-battle-report',playerId:'a',gymId:phase,sessionId:'ranger',requestId:'report',expectedVersion:g.version,selections},now);
  assert.ok(report.ok,report.error);
  const next=predict(report.game,selections.map(t=>t.pokemonRecordId));
  const view=require('../private-gameplay-delivery').project(next,'b');
  assert.deepEqual(view.battleReports,[]);
  assert.doesNotMatch(JSON.stringify([quest(next),next.state.log,view]),/private-move|bulletin-marks/);
  for(const b of ['ab','ac','ad'])battle(next,b);
  payout(next);
});

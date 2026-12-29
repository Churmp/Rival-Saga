'use strict';

const {test}=require('node:test');
const assert=require('node:assert/strict');
const commands=require('../series-transition-commands');
const campaign=require('./five-trainer-saga');

function fixture(){
  const players=['gold','red','blue','green','silver'].map(id=>({id,name:id,siteUserId:id,inventory:[]}));
  const game=campaign.prepare({
    id:'c5',version:1,members:players.map(p=>({userId:p.id,role:p.id==='gold'?'owner':'player'})),
    state:{series:'Kanto',players,phaseState:{},pokemonRecords:players.flatMap(p=>
      Array.from({length:6},(_,i)=>({id:p.id+i,name:'Pidgey',trainerId:p.id,status:'Active',rosterType:'Active'})))}
  });
  game.state.phaseState['Galar:G9'].flowState='endGym';
  return game;
}
const prepared=fixture();
const settle=game=>commands.execute(game,'gold',{command:'settle-saga',requestId:'finish',expectedVersion:game.version},'now');

test('eight transitions retain all historical boxes, starter awards and corrected scores',()=>{
  const s=prepared.state;
  const ids=new Set(s.pokemonRecords.map(m=>m.id));
  for(const [i,from] of campaign.order.slice(0,-1).entries()){
    const next=campaign.order[i+1],transition=s.seriesRosterTransitions[from];
    assert.equal(transition.toSeries,next);
    for(const p of s.players){
      const init=s.legacyBoxInitializations[JSON.stringify([next,p.id])];
      assert.equal(init.capacity,11+3*i);
      assert.deepEqual(init.pokemonIds,transition.boxes[p.id]);
      assert.ok(init.pokemonIds.every(id=>ids.has(id)));
      const awards=s.pokemonRecords.filter(m=>m.trainerId===p.id&&m.acquisitionMetadata?.sourceType==='series-starter'&&m.acquisitionMetadata.series===next);
      assert.equal(awards.length,1);
    }
  }
  assert.deepEqual(settle(prepared).sagaTiebreak.playerIds,['blue','gold','red']);
});

for(const [name,mutate] of [
  ['one omitted battle reference',s=>s.seriesSettlements.Kanto.battleIds.shift()],
  ['a missing middle-Series result',s=>s.gymResults.find(r=>r.series==='Unova'&&r.gym===6).undone=true],
  ['an extra copy of a settled battle',s=>s.battleRecords.push({...s.battleRecords[0]})],
  ['an ambiguous payout record',s=>s.gymResults.push({...s.gymResults[0]})],
  ['two matches for the same pair instead of two different Gyms',s=>s.battleRecords[0].gym=2],
  ['a battle outside the nine Gyms',s=>s.battleRecords[0].gym=10],
  ['a missing settlement',s=>delete s.seriesSettlements.Kalos]
]){
  test('Saga settlement rejects '+name+' before awarding a win or requesting a tiebreak',()=>{
    const game=structuredClone(prepared);
    mutate(game.state);
    const before=structuredClone(game),result=settle(game);
    assert.equal(result.status,409);
    assert.match(result.error,/Restore|Settle the official/);
    assert.equal(result.sagaTiebreak,undefined);
    assert.deepEqual(game,before);
  });
}

test('distinct cumulative scores finalize without a tiebreak and lock previous results',()=>{
  const game=structuredClone(prepared);
  game.state.players[0].sagaPoints+=2;
  game.state.players[1].sagaPoints+=1;
  const result=settle(game);
  assert.ok(result.ok,result.error);
  const final=result.game,s=final.state;
  assert.deepEqual(s.sagaSettlement.placements.map(row=>row.playerId),s.players.map(p=>p.id));
  assert.equal(s.sagaTiebreak,undefined);
  assert.equal(commands.snapshotConflict(final,structuredClone(s)),'');
  for(const change of [state=>state.players[1].sagaPoints++,state=>state.seriesOrder.reverse(),
    state=>state.battleRecords[0].winnerId='red',state=>state.gymResults[0].undone=true]){
    const incoming=structuredClone(s);
    change(incoming);
    assert.ok(commands.snapshotConflict(final,incoming));
  }
});

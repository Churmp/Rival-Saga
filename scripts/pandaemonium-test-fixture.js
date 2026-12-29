'use strict';
const assert=require('node:assert/strict');
function fixture(gate="roster",placement=3,slice="pandaemonium"){const players=['a','b','c'].map((id,i)=>({id,name:id,siteUserId:id,inventory:[],seriesPerformance:[{label:'Kanto',sagaPoints:i?3:10}]}));const g={id:'panda',name:'Panda',status:'active',version:1,members:[{userId:'host',role:'owner'},{userId:'a',role:'player'},{userId:'b',role:'player'},{userId:'c',role:'player'}],state:{series:'Kanto',gym:1,currentPhase:'battle-results',players,pokemonRecords:[],interactionEvents:[],lingeringStatuses:[],log:[],battleRecords:[],phaseState:{'Kanto:G1':{currentPhase:'battle-results',flowState:'victoryRoad'}},gymResults:[{id:'result',key:'Kanto:G1',series:'Kanto',gym:1,finalizedAt:'now',placements:players.map((p,i)=>({playerId:p.id,rank:i===0?placement:i}))}]}};const L=require('../victory-road-ledger'),R=require('../victory-road-runtime'),draw=(pool,id)=>(pool.slice(0,pool.findIndex(p=>p.id===id)).reduce((n,p)=>n+p.weight,0)+.001)/pool.reduce((n,p)=>n+p.weight,0),values=[draw(R.gatePool(placement),gate),.99];let r=L.start(g,{playerId:'a',requestId:'start',expectedVersion:1},{now:'now',random:()=>values.shift()});assert.equal(r.ok,true,r.reason);g.victoryRoad=r.ledger;const id=r.roll.id;r=L.select(g,{playerId:'a',rollId:id,requestId:'select',expectedVersion:1},{now:'now',eligibility:()=>true,random:()=>draw(R.slicePool(gate,placement),slice)});assert.equal(r.ok,true,r.reason);g.victoryRoad=r.ledger;r=require('../victory-road-roll-commands').execute(g,'a',{command:'accept-spin',playerId:'a',rollId:id,spinStage:'slice',requestId:'accept',expectedVersion:1},'now');assert.equal(r.ok,true,r.reason);return r.game;}
const start=g=>({command:'start',rollId:g.victoryRoad.rolls[0].id,requestId:'ballot-start',expectedVersion:g.version});

// Saved point sessions must remain playable after the direct-Ban cutover.
function legacyFixture(...args) {
  const g=fixture(...args),api=require('../pandaemonium-source');
  const ranking=api.standings(g.state),rollId=g.victoryRoad.rolls[0].id,id='pandaemonium:'+rollId;
  const session=require('../pandaemonium-ballot').create({id,rollId,rollerId:'a',participants:ranking,eligibleSpecies:api.pool(g.state)});
  g.pandaemoniumBallots={[id]:{...session,sourceRanking:ranking,series:g.state.series,gym:g.state.gym,createdAt:'now'}};
  g.state.interactionEvents.push({id,sourceType:'pandaemonium-ballot',status:'open',series:g.state.series,gym:g.state.gym,
    requiredPlayerIds:['b','c'],responses:[],payload:{serverRefereeOwned:true,responsesAllowed:false,ballotSessionId:id,waitingPlayerIds:['b','c']}});
  return g;
}
module.exports={fixture,start,legacyFixture};

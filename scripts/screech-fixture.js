'use strict';
const {openingFixture}=require('./plasma-grunt-fixture');
const rebrand=require('../rebrand-acquisition');
function fixture(id,game={},accounts=['owner','guitarist','other']){
  const s=game.state||openingFixture(id).state,p=s.players[0],g=s.players[1];
  s.players.forEach((p,i)=>p.siteUserId=accounts[i]);
  g.trainerClass=s.classStateByPlayerId[g.id].className='Guitarist';
  p.trainerClass=s.classStateByPlayerId[p.id].className='Ninja';
  Object.assign(s.classStateByPlayerId[p.id],{lifetimeGyms:9,obtainedAt:'2026-12-14',obtainedPhase:'start',obtainedSeries:s.series,obtainedGym:1});
  const result=rebrand.openPreGymClass({version:1,...game,state:s},p.id,'free','now');
  Object.assign(result.session,{status:'review',rolls:[{id:'wheel-result',result:'Actor'}]});
  return result.game;
}
function routeFixture(id,game={},accounts=['owner','guitarist','other']){
  const s=game.state||openingFixture(id).state;
  s.players.forEach((p,i)=>p.siteUserId=accounts[i]);
  const player=s.players[1];player.trainerClass=s.classStateByPlayerId[player.id].className='Guitarist';
  s.phase=s.currentPhase='action';s.phaseState['Kanto:G1']={currentPhase:'action',flowState:'action'};
  s.v2={...s.v2,...require('./premium-route-fixture')().state.v2};
  const routes=s.v2.routeEncounterBySeriesId.Kanto,r=routes.routes[0];
  r.suppressions=[];r.residents.forEach(v=>v.encounterWeight=1);
  require('../provisional-declaration-runtime').actionGymState(s,{create:true}).turnOrderPlayerIds=s.players.map(p=>p.id);
  let next={version:1,...game,state:s};
  function apply(details){
    const result=require('../route-action-commands').execute(next,accounts[0],{...details,playerId:'ninja',expectedVersion:next.version,requestId:'fixture-'+details.command},new Date().toISOString());
    if(!result.ok)throw Error(result.error);
    next=result.game;return result.outcome;
  }
  const visit=apply({command:'explore',routeNumber:1});
  if(!visit.resultId)apply({command:'draw',opportunityId:visit.opportunityId});
  return next;
}
function gateFixture(id,game={},accounts=['owner','guitarist','other'],gateSample=0.3,placement=1){
  const s=game.state||openingFixture(id).state;
  s.players.forEach((p,i)=>p.siteUserId=accounts[i]);
  require('./victory-road-certification-fixture').prepare(s);
  if(placement!==1){
    const ranks=s.gymResults[0].placements;
    ranks[placement-1].rank=1;ranks[0].rank=placement;
  }
  const guitarist=s.players[1];
  guitarist.trainerClass='Guitarist';
  s.classStateByPlayerId[guitarist.id]={className:'Guitarist',instanceId:guitarist.trainerClassInstanceId};
  const next={version:1,...game,state:s};
  const start=require('../victory-road-ledger').start(next,{playerId:s.players[0].id,requestId:'gate-start',expectedVersion:next.version},{random:()=>gateSample,now:new Date().toISOString()});
  if(!start.ok)throw Error(start.reason);
  return {...next,victoryRoad:start.ledger};
}
function rewardFixture(id,game,accounts=['owner','guitarist','other'],token=false){
  let next=gateFixture(id,game,accounts,token?0.47:0.12);
  const roll=next.victoryRoad.rolls[0];
  for(const command of ['accept-spin',...(token?['prepare-token-wheel','load-token-wheel']:[]),'draw-reward']){
    const res=require('../victory-road-roll-commands').execute(next,accounts[0],{command,playerId:roll.playerId,
      spinStage:'gate',rollId:roll.id,requestId:'fixture-'+command,expectedVersion:next.version},new Date().toISOString());
    if(!res.ok)throw Error(res.reason);next=res.game;
  }
  return next;
}
function festivalFixture(id,game={},accounts=['owner','guitarist','other'],paidIndex=0){
  const s=game.state||openingFixture(id).state;
  s.gym=2;
  s.modifierInstances=['victory-road-festival','road-toll','gate-breach'].map(modifierId=>({
    id:modifierId,modifierId,gymKey:s.series+':G2',status:'active',parameters:modifierId==='gate-breach'?{gateId:'city'}:{}
  }));
  const next=gateFixture(id,{...game,state:s},accounts),roll=next.victoryRoad.rolls[0];
  if(paidIndex===null)return next;
  const paid=require('../victory-road-roll-commands').execute(next,accounts[0],{command:'pay-road-toll',playerId:roll.playerId,
    spinStage:'gate',rollId:roll.id,optionIndex:paidIndex,requestId:'pay-toll',expectedVersion:next.version},new Date().toISOString());
  if(!paid.ok)throw Error(paid.reason);
  return paid.game;
}
function batchFixture(id,game,accounts=['owner','guitarist','other'],stage='candy',slice='lottery-pick',commitCashOut=true){
  const token=stage==='token-draft',now=new Date().toISOString();
  const mastery=['experimentation','move-draft','ability-draft'].includes(slice);
  const cashOut=slice==='cash-out';
  const gateSample=cashOut?0.99:slice==='protection-package'?0.85:mastery?0.36:stage==='pokemon'?0.30:token?0.47:0.12;
  let next=gateFixture(id,game,accounts,gateSample,cashOut?2:1);
  const roll=next.victoryRoad.rolls[0],ref={playerId:roll.playerId,rollId:roll.id};
  function spin(command,spinStage){
    const res=require('../victory-road-roll-commands').execute(next,accounts[0],{...ref,command,spinStage,
      requestId:command+spinStage,expectedVersion:next.version},now);
    if(!res.ok)throw Error(res.reason);next=res.game;
  }
  spin('accept-spin','gate');
  if(token&&slice!=='protection-package'&&!cashOut){
    const w=require('../victory-road-token-wheel'),landed=w.landing({...next.victoryRoad.rolls[0],tokenWheel:w.create(1,()=>slice==='token-vault'?.7:.6)},'slot-6');
    next.victoryRoad.rolls=[landed];next.victoryRoad.events.push({...ref,type:'victory-road-slice-selected',sliceId:landed.sliceId});
  }else{
    const selected=require('../victory-road-ledger').select(next,{...ref,requestId:'slice',expectedVersion:next.version},{eligibility:id=>cashOut?id==='advance-payment':stage!=='pokemon'&&slice!=='protection-package'||id===slice,random:()=>.7,now});
    if(!selected.ok)throw Error(selected.reason);next.victoryRoad=selected.ledger;
  }
  spin('accept-spin','slice');
  if(cashOut&&!commitCashOut)return next;
  if(slice==='swarm'){
    next.state.v2={...next.state.v2,...require('./premium-route-fixture')().state.v2};
    const route=next.state.v2.routeEncounterBySeriesId.Kanto.routes[0];
    route.suppressions=[];route.residents.forEach(r=>r.encounterWeight=1);
  }
  const details=cashOut?{command:'choose-risk',choices:[{mode:'draft'}]}:slice==='swarm'?{command:'prepare-swarm',choices:[{routeId:next.state.v2.routeEncounterBySeriesId.Kanto.routes[0].routeId}]}:
    {command:stage==='pokemon'?'draw-pokemon':token?'draw-token-draft':'draw-candies'};
  if(mastery){
    const recipients=['Pikachu','Lucario','Garchomp'].map((name,i)=>({id:'mastery-'+i,name,naturalTier:'Ultra',trainerId:roll.playerId,status:'Active',rosterType:'Active'}));
    next.state.pokemonRecords.push(...recipients);
    details.choices=recipients.map(p=>({pokemonId:p.id}));
  }
  const res=require('../victory-road-rewards').execute(next,accounts[0],{...ref,...details,requestId:'batch',expectedVersion:next.version},now);
  if(!res.ok)throw Error(res.reason);return res.game;
}
function momentumFixture(id='momentum',game={},accounts=['owner','guitarist','host']){
  const s=game.state||openingFixture(id).state;
  require('./victory-road-certification-fixture').prepare(s);
  s.phase='battle-results';
  s.players.forEach((p,i)=>{
    p.siteUserId=accounts[i];
    p.balance=10000;
    p.inventory=[];
    if(i===1)p.trainerClass='Guitarist';
    s.classStateByPlayerId[p.id]={className:p.trainerClass,instanceId:p.trainerClassInstanceId};
  });
  const result=s.gymResults[0];
  result.paymentId='payment';
  result.momentumRewards=[{id:'wheel',kind:'momentum-wheel',playerId:'ninja',sourcePaymentId:'payment',status:'pending'}];
  const g={version:1,members:accounts.map((userId,i)=>({userId,role:i===2?'owner':'player'})),...game,state:s};
  g.victoryRoad=require('../victory-road-entitlements').prepare(g,'now');
  g.victoryRoad.rolls=g.victoryRoad.entitlements.map(r=>({...r,stage:'completed',rewardStatus:'completed'}));
  const spun=require('../momentum-wheel').execute(g,accounts[0],{command:'spin',requestId:'spin',playerId:'ninja',entitlementId:'wheel',
    expectedVersion:g.version},new Date().toISOString(),{random:()=>0.7});
  if(!spun.ok)throw Error(spun.error);
  return spun.game;
}
module.exports={momentumFixture,batchFixture,fixture,routeFixture,gateFixture,rewardFixture,festivalFixture};

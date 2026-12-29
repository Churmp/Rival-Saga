'use strict';
const {randomInt,randomUUID}=require('node:crypto');
const {isDeepStrictEqual:equal}=require('node:util');
const classes=require('./class-ability-source');
const timing=require('./provisional-declaration-runtime');
const pool=require('./class-typed-acquisition-pool');
const shared=require('./class-birdkeeper-fly');
const ability='dragon-tamer.dragon-calling',price=2000;
const current=(g,id)=>Object.values(g.dragonCallingVisits||{}).find(v=>v.playerId===id&&
  v.series===g.state.series&&v.gym===Number(g.state.gym));
function view(g,id,copySource){
  if(!g.state||timing.phaseFor(g.state)!=='action')return;
  const visit=current(g,id);
  if(visit){
    if(visit.status!=='choosing')return;
    const {opportunityId,routeNumber,dragonType,options}=visit;
    return {playerId:id,pending:{opportunityId,routeNumber,dragonType,...(visit.copied?{copied:true}:{}),options:options.map(({id,name,tier})=>({id,name,tier}))}};
  }
  if(!copySource?.record&&!classes.forAbility(g.state,id,ability)?.record)return;
  const fee=require('./payday-costs').quote(g.state,{payerId:id}).reduce((sum,r)=>sum+r.amount,0);
  return {playerId:id,price,fee,affordable:g.state.players.find(p=>p.id===id).balance>=price+fee};
}

function start(game,command,outcome,decision,now,copy){
  const s=game.state,{playerId,dragonType}=command,player=s.players.find(p=>p.id===playerId);
  const source=copy?require('./class-actor-performances').pendingSource(game,copy,playerId,ability):classes.forAbility(s,playerId,ability);
  if(!decision||!source?.record||current(game,playerId))throw Error('Dragon Calling is unavailable this Gym.');
  if(!Number.isSafeInteger(player.balance)||player.balance<price)throw Error('Dragon Calling requires $2,000 after other activation costs.');
  const key=JSON.stringify([s.series,Number(s.gym),playerId,dragonType]);
  const candidates=pool.tierPool(s,playerId,2).filter(p=>pool.matchesType(p.name,dragonType));
  const replay=(game.dragonCallingReplay||={})[key];
  if(!candidates.length)throw Error('No legal '+dragonType+' choices remain.');
  if(replay&&!replay.every(r=>candidates.some(p=>r.id===p.id&&r.tier===p.tier)))
    throw Error('Restore the saved Dragon Calling choices before replaying.');
  const options=replay||[];
  if(!replay){
    while(options.length<4&&candidates.length){
      const [{id,name,tier}]=candidates.splice(randomInt(candidates.length),1);
      options.push({id,name,tier,grantId:randomUUID()});
    }
    game.dragonCallingReplay[key]=options;
  }
  const visit={...outcome,dragonCalling:true,...(copy?{copied:true}:{}),playerId,series:s.series,gym:Number(s.gym),dragonType,
    source:{instanceId:source.instanceId,kind:source.kind},status:'choosing',options};
  const before=structuredClone(shared.frame(game,visit)),prior=require('./victory-road-all-in-consequences').copy(s);
  (game.dragonCallingVisits||={})[visit.opportunityId]=visit;
  const balanceBefore=player.balance;
  player.balance-=price;
  (s.moneyLedger||=[]).unshift({id:'dragon-calling:'+decision.id,sourceType:'dragon-calling',sourceLabel:'Dragon Calling',
    sourceEffectId:decision.id,series:s.series,gym:s.gym,phase:'action',timestamp:now,playerId,
    amount:-price,direction:'spend',balanceBefore,balanceAfter:player.balance});
  decision.dragonCallingPatch=shared.patch(game,visit,before,prior);
  s.log.find(e=>e.id===decision.id).item+=' · Dragon Calling · '+dragonType+' · $2,000';
}

function choose(game,userId,c,now){
  const fail=(error,status=409)=>({ok:false,error,status});
  if(!userId||!require('./room-authority').controlledTrainerIds(game,userId).includes(c.playerId))return fail('Only the owning Trainer may choose.',403);
  if(Object.keys(c).some(k=>!['command','clientId','requestId','playerId','expectedVersion','speciesId','opportunityId'].includes(k))||
    ![c.opportunityId,c.speciesId,c.requestId].every(v=>typeof v==='string'&&v.length&&v.length<=200))return fail('Choose one Dragon Calling option.',400);
  const fingerprint=JSON.stringify([c.command,c.playerId,c.opportunityId,c.speciesId]);
  const receipt=game.routeActionReceipts?.find(r=>r.id===c.requestId&&r.userId===userId);
  if(receipt)return receipt.fingerprint===fingerprint?{ok:true,duplicate:true,game,outcome:receipt.outcome}:fail('Request already used.');
  const row=current(game,c.playerId),s=game.state;
  if(c.expectedVersion!==game.version||row?.status!=='choosing'||row.opportunityId!==c.opportunityId||
    timing.phaseFor(s)!=='action'||timing.blockingActivity(s))return fail('Refresh the pending Dragon Calling visit.');
  const chosen=row.options.find(r=>r.id===c.speciesId);
  if(!chosen)return fail('Choose from your saved options.');
  try{
    const next=structuredClone(game),v=current(next,c.playerId),id=randomUUID();
    const {op,action}=shared.context(next,v);
    if(op.status!=='pending'||op.playerId!==c.playerId||action.opportunityId!==op.opportunityId||
      action.settlementStatus!=='pending-encounter')throw Error('Restore the original Route Action.');
    const grant=require('./class-typed-acquisition-award').grant(next,{trainerId:c.playerId},{
      chosen,source:v.source,sourceId:chosen.grantId,key:chosen.grantId,now,ability:'dragon-calling',label:'Dragon Calling'});
    const bonuses=require('./class-bonus-choice');
    const {offer,fightingDraw}=bonuses.start(next,grant.pokemon,{sourceKey:chosen.grantId,sourceId:chosen.grantId,now});
    op.status='consumed';
    v.status='completed';v.pokemonId=grant.pokemon.id;
    action.status=action.settlementStatus='settled';
    action.pokemonRecordId=action.causalChain.pokemonRecordId=v.pokemonId;
    const decision={id,type:'undoRouteDragonCalling',status:'available',series:s.series,gym:s.gym,playerId:c.playerId,
      opportunityId:v.opportunityId,phaseState:structuredClone(s.phaseState),dragonCallingPatch:shared.patch(next,v,shared.frame(game,row),s)};
    next.undoFoundation.decisions.push(decision);
    bonuses.attach(next,decision,offer,now);
    const message='Dragon Calling: '+chosen.name+' joined the Active Roster.'+(fightingDraw?' Fighting Draw: '+fightingDraw.pokemon.name:'');
    next.state.log.unshift({id,item:message,action:'pokemon',category:'pokemon',type:'dragon-claim',playerId:c.playerId,
      series:s.series,gym:s.gym,phase:'action',timestamp:now,undoable:true});
    require('./acquisition-history').record(game,next,'dragon-calling',decision,[v.pokemonId]);
    const outcome={actionId:v.actionId,opportunityId:v.opportunityId,routeNumber:v.routeNumber,dragonMessage:message};
    if(action.routePassChildId){
      const child=next.state.v2.actionPhaseBySeriesId[s.series].actions.find(a=>a.actionId===action.routePassChildId);
      Object.assign(outcome,{nextActionId:child.actionId,nextOpportunityId:child.opportunityId});
    }
    next.routeActionReceipts.push({id:c.requestId,userId,fingerprint,outcome});
    next.version++;next.updatedAt=now;
    return {ok:true,game:next,outcome};
  }catch(error){return fail(error.message);}
}

function snapshotConflict(game,incoming){
  const ledger=s=>(s.moneyLedger||[]).filter(r=>r.sourceType==='dragon-calling');
  if(!equal(ledger(game.state),ledger(incoming)))return 'Dragon Calling payments require the server.';
  for(const v of Object.values(game.dragonCallingVisits||{})){
    if(v.status!=='choosing')continue;
    if(incoming.series!==v.series||Number(incoming.gym)!==v.gym||timing.phaseFor(incoming)!=='action')
      return 'Finish Dragon Calling before advancing.';
  }
  return '';
}
module.exports={view,start,choose,snapshotConflict};

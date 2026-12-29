'use strict';
const {randomUUID}=require('node:crypto');
const classes=require('./class-ability-source');
const teams=require('./team-rule-context');
const timing=require('./provisional-declaration-runtime');
const ability='fairy-tale-girl.silencing-aura';
const gym=s=>s.series+':G'+Number(s.gym);
const effects=require('./token-control-effects');
const payday=require('./payday-costs');
const sage=require('./class-sage');
const application=b=>b.applicationId||b.sourceEffectId||b.sourceEventId||b.id;
const tag=(p,b)=>JSON.stringify([p.id,b.id]);
const records=s=>(s.pokemonRecords||[]).filter(p=>!p.rental&&p.rosterType!=='Legacy'&&!['Released','Removed'].includes(p.status));
const owners=s=>(s.players||[]).flatMap(p=>{
  const access=classes.forAbility(s,p.id,ability);
  if(!access?.record)return [];
  return [{playerId:p.id,instanceId:access.instanceId,
    ...(access.roleId?{roleOrigin:access.record.actorRoles.current.origin}:{})}];
});

// Only retain identities, never sets or copies of the room. Seed existing rooms
// before their first mutation, so loading a room cannot award historical buffs.
function baseline(s){
  return records(s).flatMap(p=>(p.effectBuffs||[]).filter(b=>b?.id).map(b=>tag(p,b)));
}
function seed(game){
  if(game.fairyAura||!game.state||!owners(game.state).length)return;
  game.fairyAura={gym:gym(game.state),seen:baseline(game.state),offers:[]};
}
function collect(game,{undo=false}={}){
  const s=game.state;
  if(!s)return;
  const active=owners(s);
  if(!active.length){delete game.fairyAura;return;}
  if(!game.fairyAura){seed(game);return;}
  const ledger=game.fairyAura,prior=new Set(ledger.seen);
  const current=baseline(s);
  const newGym=ledger.gym!==gym(s);
  if(newGym){ledger.gym=gym(s);ledger.offers=[];}
  ledger.seen=current;
  if(undo)return;
  const changes=records(s).map(p=>({pokemonId:p.id,add:(p.effectBuffs||[]).filter(b=>b?.id&&!prior.has(tag(p,b)))})).filter(c=>c.add.length);
  if(!changes.length)return;
  const triggers=require('./class-fairy-tale').auraTriggers({},s,changes);
  for(const {pokemonId,buffId} of triggers){
    const p=teams.findPokemon(s,pokemonId),buff=p.effectBuffs.find(b=>b.id===buffId);
    const applicationId=application(buff);
    for(const owner of active){
      const row=ledger.offers.find(o=>o.playerId===owner.playerId&&o.instanceId===owner.instanceId&&
        o.pokemonId===pokemonId&&o.applicationId===applicationId);
      if(row){
        if(!row.buffIds.includes(buffId))row.buffIds.push(buffId);
        continue;
      }
      ledger.offers.push({...owner,id:randomUUID(),pokemonId,applicationId,buffIds:[buffId],trainerId:p.trainerId});
    }
  }
}
function spent(game,playerId,pokemonId,applicationId){
  return game.undoFoundation?.decisions?.some(d=>d.type==='undoFairySilence'&&d.status!=='undone'&&
    d.auraApplication===applicationId&&d.pokemonId===pokemonId&&gym(d)===gym(game.state)&&
    (d.playerId===playerId||d.takeover?.playerId===playerId));
}
// The triggering buff fixes the exact recipient across copying and takeover.
function recipient(game,playerId,owner,id,applicationId,committed){
  const s=game.state,mon=teams.activeRoster(s,owner).find(p=>p.id===id&&!p.rental);
  if(!mon||spent(game,playerId,id,applicationId)||!effects.standardCurseTarget(s,mon).ok||
    !mon.effectBuffs?.some(b=>application(b)===applicationId&&require('./class-fairy-tale').auraBuff(b)&&teams.grantIsActive(s,b)))return;
  if(effects.safeHavenProtects(s,id,playerId)||effects.ceasefirePokemonReason(s,'silencing-curse',playerId,[id])||
    effects.opposingTeamLockReason(s,owner,playerId)||require('./class-rookie-interference').reason(s,playerId,owner))return;
  const paid=committed?.paydayId&&game.paydayPaymentReceipts?.some(r=>r.id===committed.paydayId&&r.status==='paid'&&
    r.charges.some(c=>c.playerId===owner));
  const fee=paid?0:payday.quote(s,{payerId:playerId,affectedPlayerId:owner}).reduce((n,c)=>n+c.amount,0);
  const toll=!committed?.sageRows?.some(r=>r.sageId===owner)&&require('./class-sage-sabotage').sabotage(s)&&owner!==playerId&&
    classes.forAbility(s,owner,'sage.sanctuary')?.record?1000:0;
  const cost=fee+toll,balance=s.players.find(p=>p.id===playerId)?.balance||0;
  return {pokemonId:id,name:mon.name,trainer:s.players.find(p=>p.id===owner)?.name,
    ...(cost?{fee,toll,cost,unaffordable:balance<cost}:{})};
}
function view(game,playerId){
  const s=game.state,ledger=game.fairyAura;
  if(!ledger||ledger.gym!==gym(s)||timing.blockingActivity(s))return;
  const access=classes.forAbility(s,playerId,ability);
  if(!access?.record)return;
  const used=new Set((game.undoFoundation?.decisions||[]).filter(d=>d.auraId&&d.status!=='undone').map(d=>d.auraId));
  for(const o of ledger.offers){
    if(o.playerId!==playerId||o.instanceId!==access.instanceId||used.has(o.id))continue;
    if(o.roleOrigin&&access.record.actorRoles?.current?.origin!==o.roleOrigin)continue;
    const target=recipient(game,playerId,o.trainerId,o.pokemonId,o.applicationId);
    if(target)return {playerId,auraId:o.id,...target,...(access.roleId?{actorRole:true}:{})};
  }
}
function copyOffer(game,playerId,d,steal){
  if(!d.auraId||!d.auraApplication||!d.activityId||d.quickChange||d.takeover)return;
  const offer=recipient(game,playerId,d.targetPlayerId,d.pokemonId,d.auraApplication,steal?d:null);
  if(offer&&!offer.unaffordable)return offer;
}
function pay(game,d,playerId,offer,eventId,now){
  if(!offer.cost)return;
  const owner=teams.findPokemon(game.state,offer.pokemonId).trainerId;
  if(offer.fee)d.paydayId=payday.commit(game,{payerId:playerId,affectedPlayerId:owner,
    sourceEffectId:eventId,paymentId:d.id},now).id;
  if(offer.toll){
    const payment=sage.commit(game.state,playerId,eventId,{owners:[owner],negative:true},[owner],now);
    if(payment.error)throw Error(payment.error);
    d.sageRows=payment.rows;
  }
}
function paymentReason(game,d){
  if(d.sageRows){
    const reason=sage.reason(game.state,d.sageRows);
    if(reason)return reason;
    game={...game,state:{...game.state,players:game.state.players.map(p=>({...p}))}};
    sage.reverse(game.state,d.sageRows);
  }
  return d.paydayId?payday.undoReason(game,d.paydayId):'';
}
function reversePayment(game,d){
  if(d.sageRows)sage.reverse(game.state,d.sageRows);
  if(d.paydayId){
    const restored=payday.reverse(game,d.paydayId);
    game.state=restored.state;
    game.paydayPaymentReceipts=restored.paydayPaymentReceipts;
  }
}
function choose(next,c,offer,id,now,copied){
  if(!offer?.auraId||offer.auraId!==c.auraId||typeof c.activate!=='boolean')throw Error('Review the current Silencing Aura choice.');
  const s=next.state,playerId=c.playerId,target=teams.findPokemon(s,offer.pokemonId);
  const trigger=copied?.auraApplication||next.fairyAura?.offers.find(o=>o.id===c.auraId)?.applicationId;
  if(!trigger||!target)throw Error('This buff is no longer available.');
  if(c.activate){
    if(offer.unaffordable||offer.cost&&c.auraCost!==offer.cost)throw Error('Review and cover the Silencing Aura payment first.');
    require('./perk-referee-declaration').publishInSourceWindow(next,{playerId,activityId:id},target,{
      title:'Silencing Aura',tokenId:'silencing-curse',tokenName:'Silencing',logType:'silencing-aura',undoType:'undoFairySilence',
      sourceType:'class-activation',payload:{classAbility:'silencing-aura'}},now);
  }else{
    (s.log||=[]).unshift({id,type:'silencing-aura',category:'classes',action:'class',playerIds:[playerId],
      item:'Passed Silencing Aura · '+target.name,timestamp:now,undoable:true});
    (next.undoFoundation||={decisions:[],requests:[],receipts:[]}).decisions.push({id,type:'undoFairySilence',playerId,
      status:'available',series:s.series,gym:s.gym,phaseState:structuredClone(s.phaseState)});
  }
  const d=next.undoFoundation.decisions.at(-1);
  Object.assign(d,{auraId:c.auraId,auraApplication:trigger,pokemonId:target.id,targetPlayerId:target.trainerId});
  if(offer.actorRole)d.roleOrigin=classes.forAbility(s,playerId,ability).record.actorRoles.current.origin;
  if(c.activate)pay(next,d,playerId,offer,id,now);
}
module.exports={seed,collect,view,choose,copyOffer,pay,paymentReason,reversePayment};

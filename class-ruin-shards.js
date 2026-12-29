'use strict';
const {randomInt,randomUUID}=require('node:crypto');
const {isDeepStrictEqual:equal}=require('node:util');
const classes=require('./class-ability-source');
const timing=require('./provisional-declaration-runtime');
const payday=require('./payday-costs');
const categories={Red:'Physical',Blue:'Special',Green:'Status'};
const key=s=>s.series+':G'+Number(s.gym);
const source=(s,id,ability)=>classes.forAbility(s,id,'ruin-maniac.'+ability)?.record;
const decisions=g=>g.undoFoundation?.decisions||[];
const priorDig=(g,id)=>decisions(g).filter(d=>d.excavationColors&&d.series===g.state.series&&Number(d.gym)===Number(g.state.gym)&&d.playerId===id);
const offered=(g,id)=>!!source(g.state,id,'excavation')&&timing.phaseFor(g.state)==='action'&&!priorDig(g,id).some(d=>d.status!=='undone');
function excavate(game,player,action,opportunity,now){
  if(!offered(game,player.id))throw Error('Excavation is unavailable for this Trainer this Gym.');
  const colors=priorDig(game,player.id)[0]?.excavationColors||Array.from({length:3},()=>Object.keys(categories)[randomInt(3)]);
  const items=colors.map((color,i)=>({id:action.actionId+':shard:'+i,name:color+' Shard',color,type:'SHARD',sourceType:'excavation',sourceId:action.actionId}));
  const pending=require('./perk-lucky-break').availableForPlayer(game.state,player.id);
  if(!pending)(player.inventory||=[]).push(...items);
  opportunity.status='consumed';
  Object.assign(action,{status:'settled',settlementStatus:'settled'});
  return {colors,...(pending?{batch:{playerId:player.id,items}}:{})};
}
const eligible=(item,color)=>typeof item?.id==='string'&&item.id.length>0&&item.type==='SHARD'&&item.color===color&&!item.reserved&&!item.consumed&&item.status!=='unavailable'&&(item.quantity??1)===1;
const masterBallPayment=(state,id,copySource)=>fusionPayment(state,id,['Red','Green'],copySource);
function fusionPayment(state,playerId,colors,copySource){
  if(!copySource?.record&&!source(state,playerId,'shard-fusion'))return;
  const player=state.players.find(p=>p.id===playerId);
  const copies=[];
  for(const color of colors){
    const matching=(player.inventory||[]).filter(i=>eligible(i,color)).slice(0,2);
    if(matching.length!==2)return;
    copies.push(...matching);
  }
  const ids=new Set(copies.map(i=>i.id));
  if(ids.size===4&&state.players.flatMap(p=>p.inventory||[]).filter(i=>ids.has(i.id)).length===4)return copies;
}
const products=require('./shop-data').tmShopData.filter(p=>!p.cannotPurchase&&!p.shopAction&&Object.values(categories).includes(p.category));
function workshopUses(game,id){
  return decisions(game).filter(d=>d.type==='undoRuinWorkshop'&&d.playerId===id&&
    d.status!=='undone'&&key(d)===key(game.state)).length;
}
function workshopPayment(state,player,color){
  const spent=(player.inventory||[]).flatMap((item,index)=>eligible(item,color)?[{index,item}]:[]).slice(0,3);
  if(spent.length!==3)return;
  const ids=new Set(spent.map(row=>row.item.id));
  if(ids.size===3&&state.players.flatMap(p=>p.inventory||[]).filter(i=>ids.has(i.id)).length===3)return spent;
}
function workshopOpen(game,id,copySource){
  return !!(copySource?.record||source(game.state,id,'workshop'))&&require('./shop-orders').isOpen(game.state)&&
    timing.phaseStateRecord(game.state)?.flowState==='shopping';
}
function workshop(game,id,copySource){
  if(!workshopOpen(game,id,copySource))return;
  const player=game.state.players.find(p=>p.id===id);
  const colors=Object.keys(categories).filter(c=>workshopPayment(game.state,player,c));
  if(colors.length)return {playerId:id,colors};
}
function copyRecipes(game,id,copySource){
  const offer=workshop(game,id,copySource);
  return offer?.colors.map(color=>({color,products:products.filter(p=>p.category===categories[color])
    .map(({id,name})=>({id,name})).sort((a,b)=>a.name.localeCompare(b.name))}));
}
function restore(state,d){
  const p=state.players.find(row=>row.id===d.playerId);
  for(const {index,item} of d.spent){
    if(state.players.some(owner=>owner.inventory?.some(row=>row.id===item.id)))throw Error('Restore the original Shard payment before correction.');
    p.inventory.splice(Math.min(index,p.inventory.length),0,structuredClone(item));
  }
}
const isRoot=e=>e?.sourceType==='class-activation'&&e.payload?.classAbility==='ruin-workshop';
function verify(game,event){
  const d=decisions(game).find(row=>row.type==='undoRuinWorkshop'&&row.activityId===event.id&&row.status==='available');
  if(!isRoot(event)||event.payload.tokenId!=='ruin-workshop'||!d||d.playerId!==event.actorPlayerId||key(event)!==key(game.state))throw Error('Restore the original Workshop declaration.');
  return d;
}
function resolve(game,state,event){
  const d=verify(game,event);
  state.players.find(p=>p.id===d.playerId).inventory.push(structuredClone(d.item));
  return {result:'resolved',reason:'Workshop granted '+d.item.name+' TM.',statusIds:[]};
}
function execute(game,userId,c,now=new Date().toISOString(),copySource){
  const fail=(error,status=409)=>({ok:false,error,status});
  if(!userId||!require('./room-authority').controlledTrainerIds(game,userId).includes(c.playerId))return fail('Only the assigned Trainer can use Workshop.',403);
  if(typeof c.requestId!=='string'||!c.requestId.trim()||c.requestId.length>160||typeof c.tmId!=='string'||typeof c.color!=='string'||!Object.hasOwn(categories,c.color))return fail('Choose a Workshop recipe.',400);
  const fingerprint=JSON.stringify(['ruin-workshop',c.playerId,c.color,c.tmId]);
  const prior=game.playerTeamReceipts?.find(r=>r.requestId===c.requestId&&r.userId===userId);
  if(prior)return prior.fingerprint===fingerprint?{ok:true,game,duplicate:true}:fail('Request identity changed.');
  if(game.version!==c.expectedVersion||timing.blockingActivity(game.state)||!workshopOpen(game,c.playerId,copySource))return fail('Refresh Workshop during ordinary Shopping with three available matching Shards.');
  const product=products.find(p=>p.id===c.tmId&&p.category===categories[c.color]);
  if(!product)return fail('Choose a legal TM in the matching move category.');
  const id='ruin-workshop:'+randomUUID(),player=game.state.players.find(p=>p.id===c.playerId);
  const spent=workshopPayment(game.state,player,c.color);
  if(!spent)return fail('Restore the exact Shard copies before crafting.');
  const ids=new Set(spent.map(row=>row.item.id));
  const item={...structuredClone(product),id:id+':tm',catalogId:product.id,type:'TM',sourceType:'ruin-workshop',sourceId:id};
  const next=structuredClone(game),p=next.state.players.find(row=>row.id===c.playerId);
  p.inventory=p.inventory.filter(i=>!ids.has(i.id));
  const d={id,playerId:p.id,type:'undoRuinWorkshop',status:'available',spent,item,series:next.state.series,gym:next.state.gym,paymentId:''};
  if(next.state.players.some(r=>r.id!==p.id&&classes.forAbility(next.state,r.id,'plasma-grunt.dirty-trick')?.record)){
    require('./perk-referee-declaration').publishInSourceWindow(next,{activityId:id,playerId:p.id},null,{title:'Workshop',tokenName:'Workshop',tokenId:'ruin-workshop',sourceType:'class-activation',payload:{classAbility:'ruin-workshop'},logType:'ruin-workshop',undoType:d.type,message:'Respond before Workshop grants '+product.name+'.',summary:'Spent three '+c.color+' Shards for '+product.name+' TM.'},now);
    Object.assign(next.undoFoundation.decisions.at(-1),{spent,item,paymentId:d.paymentId});
  }else{
    p.inventory.push(item);
    (next.undoFoundation||={decisions:[],requests:[],receipts:[]}).decisions.push(d);
    (next.state.log||=[]).unshift({id,playerId:p.id,playerIds:[p.id],action:'class',category:'classes',type:'ruin-workshop',series:d.series,gym:d.gym,phase:'shop',timestamp:now,undoable:true,item:'Workshop exchanged three '+c.color+' Shards for '+product.name+' TM.'});
  }
  (next.playerTeamReceipts||=[]).push({requestId:c.requestId,userId,fingerprint});next.version++;next.updatedAt=now;
  return {ok:true,game:next};
}
function reason(game,d){
  if(key(game.state)!==key(d)||!require('./shop-orders').isOpen(game.state))return 'Return to the original Shop before correcting Workshop.';
  if(d.activityId){
    const e=game.state.interactionEvents.find(r=>r.id===d.activityId);
    if(e?.status!=='open'||e.responses.length)return 'Undo Workshop responses and settlement first.';
  }else if(!game.state.players.find(p=>p.id===d.playerId)?.inventory.some(i=>equal(i,d.item)))return 'Restore the exact Workshop TM first.';
  if(d.spent.some(r=>game.state.players.some(p=>p.inventory?.some(i=>i.id===r.item.id))))return 'Restore the original Shard payment first.';
  return d.paymentId?payday.undoReason(game,d.paymentId):'';
}
function reverse(game,d){
  if(d.paymentId)Object.assign(game,payday.reverse(game,d.paymentId));
  if(d.activityId)require('./perk-referee-declaration').remove(game,d.activityId);
  else{const p=game.state.players.find(row=>row.id===d.playerId);p.inventory=p.inventory.filter(i=>i.id!==d.item.id);}
  restore(game.state,d);
}
function snapshotConflict(game,incoming){
  const tracked=s=>(s.players||[]).flatMap(p=>(p.inventory||[]).filter(i=>i.type==='SHARD'||i.sourceType==='ruin-workshop'||String(i.id).startsWith('ruin-workshop:')).map(i=>[p.id,i]));
  if(!equal(tracked(game.state),tracked(incoming)))return 'Shard payments and grants require their authoritative command.';
}
module.exports={copyRecipes,fusionPayment,masterBallPayment,offered,excavate,workshop,workshopUses,isRoot,verify,resolve,execute,reason,reverse,restore,snapshotConflict};


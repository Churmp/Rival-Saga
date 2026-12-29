'use strict';

const crypto=require('node:crypto');
const equal=require('node:util').isDeepStrictEqual;
const perks=require('./perk-runtime');
const lucky=require('./perk-lucky-break');
const timer=require('./provisional-declaration-runtime');
const presence=require('./class-presence-counter');
const guardian=require('./guardian-angel');
const effects=require('./token-control-effects');
const payday=require('./payday-costs');
const gym=s=>s.series+':G'+Number(s.gym);
const player=(s,id)=>s.players.find(p=>p.id===id);
const fields={call:'calls',reveal:null,compare:'targetId',keep:'winner',score:null,select:'items',answer:'protect',finish:null};
const flip=()=>crypto.randomInt(2)?'heads':'tails';
const sourceId=(key,id)=>JSON.stringify(['dark-sage',key,id]);
const wheel=row=>({id:sourceId(row.gymKey,row.ownerId),playerId:row.ownerId});
const opts=(s,now)=>({series:s.series,gym:s.gym,seriesOrder:s.seriesOrder||[s.series],now});

function opening(game){
  const s=game.state,flow=game.openingFlowLedger;
  return s?.openingFlow?.stage==='gym-start'&&s.openingFlow.gymKey===gym(s)&&
    flow?.stage==='gym-start'&&flow.gymKey===gym(s)&&timer.phaseFor(s)==='start';
}
function owners(s,order){
  if(s.players.length<2)return [];
  return (order||s.players.map(p=>p.id)).filter(id=>perks.has(s,id,'dark-sage'));
}
function open(s,flow){
  const ids=owners(s,flow.order);
  flow.darkSage={owners:ids,done:[]};
}
const isTrigger=e=>e?.sourceType==='perk-activation'&&e.payload?.perkId==='dark-sage';
function verify(game,event){
  const row=game.openingFlowLedger?.darkSage?.active;
  if(!isTrigger(event)||event.payload.tokenId!=='dark-sage'||!opening(game)||row?.triggerId!==event.id||
    row.ownerId!==event.actorPlayerId||row.stage!=='pending'||row.gymKey!==gym(event))
    throw Error('Refresh the pending Dark Sage trigger.');
  return row;
}
function current(game){
  if(!opening(game)||require('./perk-lucky-find').pending(game))return;
  const s=game.state,flow=game.openingFlowLedger,record=flow.darkSage;
  if(record?.active){
    const row=record.active;
    if(row.stage!=='pending')return row;
    const event=s.interactionEvents?.find(e=>e.id===row.triggerId);
    if(event?.resolution==='negated')return {...row,stage:'negated'};
    if(event?.resolution==='resolved')return {...row,stage:'reveal'};
    return row;
  }
  const ownerId=(record?.owners||owners(s,flow.order)).find(id=>!record?.done.includes(id)&&perks.has(s,id,'dark-sage'));
  if(!ownerId)return;
  const targets=(flow.order||s.players.map(p=>p.id)).filter(id=>id!==ownerId);
  return {gymKey:gym(s),ownerId,targets,stage:'call'};
}
function itemLevel(item){
  const catalog=require('./shop-data');
  const list=effects.inventoryResourceCategory(item)==='TM'?catalog.tmShopData:catalog.itemShopData;
  const product=list.find(i=>i.id===item.catalogId);
  const level=Number(product?.level??item.level);
  if(Number.isInteger(level)&&level>=1&&level<=5)return level;
  const tier=String(product?.tier||item.tier||'');
  return Number(/^(?:Level )?([1-5])(?: Badges?)?$/i.exec(tier)?.[1])||
    ({'Safari Zone':1,Pokeball:2,'Great Ball':3,'Ultra Ball':4,'Master Ball':5})[tier];
}
function targets(s,row){
  const result=[],counts=new Map();
  for(const p of s.players)for(const item of p.inventory||[])counts.set(item.id,(counts.get(item.id)||0)+1);
  for(const coin of row.coins){
    const id=coin.targetId,owner=player(s,id);
    if(!owner||coin.call!==coin.face||effects.opposingPlayerEffectReason(s,row.ownerId,id)||require('./class-bully').blocks(s,row.ownerId,id))continue;
    const items=effects.incinerateEligibleResources(owner).filter(item=>
      !item.reserved&&!item.consumed&&!['removed','consumed','destroyed','unavailable'].includes(item.status)&&
      itemLevel(item)===row.level&&counts.get(item.id)===1);
    if(items.length)result.push({targetId:id,items:items.map(item=>({id:item.id,name:item.name||item.moveName||effects.inventoryResourceCategory(item),type:effects.inventoryResourceCategory(item)}))});
  }
  return result;
}
function savedDraw(game,row,kind){
  return game.perkCommandReceipts?.find(r=>r.darkDraw?.key===wheel(row).id&&r.darkDraw.kind===kind)?.darkDraw;
}
function view(game,userId){
  const row=current(game);
  if(!row)return null;
  const s=game.state,playerId=row.defense?.targetId||row.ownerId;
  const base={gymKey:row.gymKey,ownerId:row.ownerId,playerId};
  if(!require('./room-authority').gameplayTrainerIds(game,userId).includes(playerId))return base;
  if(row.defense)return {...base,stage:'answer',kind:row.defense.kind,name:row.defense.name};
  const result={...base,stage:row.stage};
  if(row.stage==='call')return {...result,targets:row.targets,locked:savedDraw(game,row,'calls')?.calls};
  if(row.stage==='pending'||row.stage==='negated')return result;
  if(row.stage==='reveal')return {...result,locked:row.calls};
  result.coins=row.coins;
  if(row.stage==='review')result.canCompare=!row.used&&lucky.availableForPlayer(s,row.ownerId);
  if(row.stage==='compare')result.comparison=row.comparison;
  if(row.stage==='select'){
    result.groups=targets(s,row);
    result.cost=payday.quote(s,{payerId:row.ownerId,affectedPlayerIds:result.groups.map(t=>t.targetId)}).reduce((a,b)=>a+b.amount,0);
  }
  if(row.level!==undefined)Object.assign(result,{level:row.level,loss:row.loss,outcomes:row.outcomes});
  return result;
}
function exactList(entries,ids,field){
  if(!Array.isArray(entries)||entries.length!==ids.length||entries.some(e=>!e||typeof e!=='object'||
      Object.keys(e).length!==2||typeof e[field]!=='string'||!ids.includes(e.targetId))||
      new Set(entries.map(e=>e.targetId)).size!==ids.length)throw Error('Choose once for each eligible rival.');
  return ids.map(targetId=>({targetId,[field]:entries.find(e=>e.targetId===targetId)[field]}));
}
function score(s,row,id,now){
  row.level=row.coins.filter(c=>c.face===c.call).length;
  row.loss=1000*(row.coins.length-row.level);
  row.outcomes=[];
  if(row.loss){
    const p=player(s,row.ownerId),balanceBefore=p.balance??0,balanceAfter=balanceBefore-row.loss;
    if(!Number.isSafeInteger(balanceBefore)||!Number.isSafeInteger(balanceAfter))throw Error('Restore the Dark Sage balance first.');
    p.balance=balanceAfter;
    s.moneyLedger=[{id:'dark-sage:'+id,playerId:p.id,sourceEffectId:id,sourceType:'dark-sage',sourceLabel:'Dark Sage',
      amount:-row.loss,direction:'spend',balanceBefore,balanceAfter,phase:'start',timestamp:now,series:s.series,gym:s.gym},...(s.moneyLedger||[])];
  }
  row.stage=targets(s,row).length?'select':'summary';
}
function resolve(next,row,d,now){
  const s=next.state;
  while(row.queue.length){
    const item=row.queue[0],id=item.targetId,owner=player(s,id);
    const index=owner.inventory.findIndex(i=>i.id===item.resourceId);
    const resource=owner.inventory[index];
    if(!resource||!targets(s,row).find(t=>t.targetId===id)?.items.some(i=>i.id===resource.id))
      throw Error('Restore the selected Dark Sage inventory first.');
    const name=resource.name||resource.moveName||'Item';
    const options=opts(s,now);
    if(effects.playerHasActiveSafeguard(s,id,effects.inventoryResourceCategory(resource)==='TM'?'tmDestroy':'itemDestroy',options))item.prevented='Safeguard';
    if(!item.prevented){
      const policy=!item.guardianPassed&&guardian.available(s,id)[0];
      const offer=!policy&&!item.presencePassed&&presence.offer(s,id);
      if(policy||offer){
        row.stage='answer';
        row.defense={kind:policy?'Guardian Angel':'Presence',targetId:id,name,...(policy?{policyId:policy.id}:{offer})};
        return;
      }
      const actor=player(s,row.ownerId);
      const result=effects.resolveIncineratePlans(s,{actorPlayerId:actor.id,sourceEffectId:d.id,sourceTokenName:'Dark Sage'},
        {actor,plans:[{player:owner,index,resource}],skippedPlayerIds:[],selections:[{playerId:id,resourceId:resource.id}]},options);
      if(result.result!=='resolved')throw Error(result.reason);
      d.removed.push({id,index,resource,operation:result.operations[0]});
      require('./insurance-fraud').award(s,s,{id:d.id,actorPlayerId:actor.id,phase:'start'},[id],now);
    }
    row.outcomes.push({targetId:id,name,prevented:item.prevented||''});
    row.queue.shift();
  }
  row.stage='summary';
}
function protect(s,row,d,protect,now){
  const {targetId,policyId,offer}=row.defense,item=row.queue[0];
  if(typeof protect!=='boolean')throw Error('Choose whether to prevent the destruction.');
  if(policyId){
    const policy=guardian.available(s,targetId)[0];
    if(policy?.id!==policyId)throw Error('Refresh the Guardian Angel choice.');
    if(protect){
      d.policy={before:structuredClone(policy)};
      guardian.preventPlayer(s,targetId,d.id,now);
      d.policy.after=structuredClone(policy);
    }
    item.guardianPassed=true;
  }else{
    if(!presence.pendingSource(s,offer))throw Error('Refresh the Presence choice.');
    if(protect){
      const before=presence.snapshots(s);
      presence.spend(s,offer,1);
      d.presence=presence.patches(s,before);
    }
    item.presencePassed=true;
  }
  if(protect)item.prevented=row.defense.kind;
  delete row.defense;
}
function reveal(game,row,receipt,draw){
  const saved=savedDraw(game,row,'calls'),calls=row.calls;
  const faces=saved?.faces||calls.map(()=>draw());
  if(!saved)receipt.darkDraw={key:wheel(row).id,kind:'calls',calls,faces};
  row.coins=calls.map((call,i)=>({...call,face:faces[i]}));
  delete row.calls;
  row.stage='review';
}
function execute(game,userId,c,now,draw=flip){
  const fail=(status,error)=>({ok:false,status,error});
  const field=Object.hasOwn(fields,c.action)?fields[c.action]:undefined;
  if(c.command!=='dark-sage'||field===undefined||typeof c.requestId!=='string'||!c.requestId.trim()||c.requestId.length>160||
    Object.keys(c).some(k=>!['command','action','playerId','gymKey','clientId','expectedVersion','requestId',field].includes(k)))
    return fail(400,'Invalid Dark Sage decision.');
  if(!userId||!require('./room-authority').gameplayTrainerIds(game,userId).includes(c.playerId))return fail(403,'Choose for your own Trainer.');
  const selection={command:c.command,action:c.action,playerId:c.playerId,gymKey:c.gymKey,...(field?{[field]:c[field]}:{})};
  const prior=game.perkCommandReceipts?.find(r=>r.userId===userId&&r.requestId===c.requestId);
  if(prior)return equal(selection,prior.selection)?{ok:true,duplicate:true,game,outcome:prior.outcome}:fail(409,'Request already used.');
  const old=game.state,active=current(game);
  if(c.expectedVersion!==game.version||!active||active.gymKey!==c.gymKey||c.playerId!==(active.defense?.targetId||active.ownerId)||
    timer.blockingActivity(old)||require('./class-bully').pending(old)||require('./perk-tax-collector').pendingOwner(old))
    return fail(409,'Wait for this Trainer’s Dark Sage decision.');
  const stage={call:'call',reveal:'reveal',compare:'review',keep:'compare',score:'review',select:'select',answer:'answer',finish:active.stage==='negated'?'negated':'summary'};
  if(active.stage!==stage[c.action])return fail(409,'Refresh the current Dark Sage decision.');
  const flow=game.openingFlowLedger,row=structuredClone(active);
  const data=structuredClone(flow.darkSage||{owners:owners(old,flow.order),done:[]});
  data.active=row;
  const next={...game,state:{...old,players:old.players.map(p=>({...p,inventory:p.inventory?.slice()})),
    effectOperations:[...(old.effectOperations||[])],lingeringStatuses:(old.lingeringStatuses||[]).map(p=>p.type==='victory-road-guardian-angel'?structuredClone(p):p)},
    openingFlowLedger:{...flow,darkSage:data}};
  const s=next.state,id=crypto.randomUUID();
  const d={id,type:'undoDarkSage',status:'available',series:s.series,gym:s.gym,playerId:c.playerId,
    before:structuredClone(flow.darkSage),removed:[]};
  const receipt={userId,requestId:c.requestId,selection,outcome:'dark-sage',createdAt:now};
  let item;
  try{
    switch(c.action){
      case 'call':{
        const calls=exactList(c.calls,row.targets,'call');
        if(calls.some(r=>!['heads','tails'].includes(r.call)))throw Error('Call heads or tails for every rival.');
        const saved=savedDraw(game,row,'calls');
        if(saved&&!equal(calls,saved.calls))throw Error('The revealed calls are locked.');
        row.calls=calls;
        if(row.targets.some(p=>require('./class-ability-source').forAbility(s,p,'plasma-grunt.dirty-trick')?.record)){
          row.stage='pending';
          row.triggerId=d.triggerId='dark-sage:'+id;
          s.interactionEvents=[...(s.interactionEvents||[])];
          s.liveTable={...s.liveTable};
          next.activity=[...(game.activity||[])];
          require('./perk-referee-declaration').publishInSourceWindow(next,{playerId:row.ownerId,activityId:row.triggerId},null,{
            title:'Dark Sage',tokenName:'Dark Sage',tokenId:'dark-sage',payload:{perkId:'dark-sage'},sourceOwnsUndo:true,
            message:'The calls are locked. Respond before the coins are flipped.'},now);
          item='Locked all Dark Sage calls. Waiting for responses.';
        }else{
          reveal(game,row,receipt,draw);
          item='Locked all Dark Sage calls and flipped the coins.';
        }
        break;
      }
      case 'reveal':{
        reveal(game,row,receipt,draw);
        item='Flipped the Dark Sage coins.';break;
      }
      case 'compare':{
        if(row.used||!row.targets.includes(c.targetId))throw Error('Choose one current Dark Sage flip.');
        next.state=lucky.spendWheel(s,wheel(row));d.lucky=wheel(row);
        const saved=savedDraw(game,row,'reroll');
        const face=saved?.face||draw();
        if(!saved)receipt.darkDraw={key:wheel(row).id,kind:'reroll',face};
        row.comparison={targetId:c.targetId,face};
        row.used=true;row.stage='compare';item='Used Lucky Break on one Dark Sage flip.';break;
      }
      case 'keep':{
        if(!['original','reroll'].includes(c.winner))throw Error('Keep the original flip or the reroll.');
        const coin=row.coins.find(o=>o.targetId===row.comparison.targetId);
        if(c.winner==='reroll')coin.face=row.comparison.face;
        delete row.comparison;row.stage='review';item='Kept the '+c.winner+' for Dark Sage.';break;
      }
      case 'score':{
        score(s,row,id,now);
        item='Dark Sage · '+row.level+' correct · lost $'+row.loss.toLocaleString('en-US')+'.';break;
      }
      case 'select':{
        const groups=targets(s,row);
        row.queue=exactList(c.items,groups.map(g=>g.targetId),'resourceId');
        if(row.queue.some((t,i)=>!groups[i].items.some(r=>r.id===t.resourceId)))throw Error('Select one eligible Item or TM at the exact level for each rival.');
        const payment=payday.commit(next,{payerId:row.ownerId,affectedPlayerIds:groups.map(g=>g.targetId),sourceEffectId:id,paymentId:'payday:'+id},now);
        if(payment)d.paydayId=payment.id;
        resolve(next,row,d,now);item='Selected Level '+row.level+' resources for Dark Sage.';break;
      }
      case 'answer':{
        const kind=row.defense.kind;
        protect(s,row,d,c.protect,now);resolve(next,row,d,now);
        item=c.protect?'Prevented Dark Sage with '+kind+'.':'Passed on '+kind+' against Dark Sage.';break;
      }
      case 'finish':
        data.done.push(row.ownerId);delete data.active;item='Finished Dark Sage.';break;
    }
  }catch(error){return fail(409,error.message);}
  for(const r of d.removed)item+=' '+player(s,r.id).name+' lost '+(r.resource.name||r.resource.moveName||'an Item')+'.';
  d.after=structuredClone(data);
  d.ledger=(next.state.moneyLedger||[]).filter(r=>r.sourceEffectId===id&&!r.paydayPaymentId);
  d.balances=d.ledger.map(r=>({id:r.playerId,before:r.balanceBefore,after:r.balanceAfter}));
  next.state.log=[{id,playerId:c.playerId,action:'perk',category:'perks',type:'dark-sage',phase:'start',series:s.series,gym:s.gym,
    item,timestamp:now,undoable:true,undoData:{actionType:d.type,playerId:c.playerId}},...(s.log||[])];
  next.undoFoundation={requests:[],receipts:[],...game.undoFoundation,decisions:[...(game.undoFoundation?.decisions||[]),d]};
  next.perkCommandReceipts=[...(game.perkCommandReceipts||[]),receipt];
  next.version++;next.updatedAt=now;
  return {ok:true,game:next,outcome:receipt.outcome};
}
function reason(game,d){
  const s=game.state;
  if(!opening(game)||!equal(game.openingFlowLedger.darkSage,d.after))return 'Undo later Dark Sage decisions at Gym Start first.';
  if(d.triggerId){
    const event=s.interactionEvents?.find(e=>e.id===d.triggerId);
    if(event?.status!=='open'||event.responses.length)return 'Undo the Dark Sage responses first.';
  }
  if(d.lucky&&!s.luckyBreakWheelUses?.some(u=>u.rollId===d.lucky.id&&u.playerId===d.playerId))return 'Restore the Lucky Break use first.';
  if(d.balances.some(p=>player(s,p.id)?.balance!==p.after)||d.ledger.some(r=>!equal(s.moneyLedger?.find(l=>l.id===r.id),r)))
    return 'Undo later payments or spending first.';
  if(d.policy&&!equal(s.lingeringStatuses?.find(p=>p.id===d.policy.after.id),d.policy.after)||d.presence?.some(p=>!presence.matches(s,p)))
    return 'Restore the protection record first.';
  for(const r of d.removed){
    if(!player(s,r.id)?.inventory||s.players.some(p=>p.inventory?.some(i=>i.id===r.resource.id))||
      !equal(s.effectOperations?.find(o=>o.id===r.operation.id),r.operation))return 'Restore the destroyed Item record first.';
  }
  if(d.paydayId){
    // Insurance Fraud can credit the protected Trainer after the activation cost.
    const preview={...s,players:s.players.map(p=>({...p}))};
    for(const p of d.balances)player(preview,p.id).balance=p.before;
    return payday.undoReason({...game,state:preview},d.paydayId);
  }
  return '';
}
function reverse(game,d){
  if(d.triggerId)require('./perk-referee-declaration').remove(game,d.triggerId);
  if(d.lucky)game.state=lucky.restoreWheel(game.state,d.lucky);
  const s=game.state;
  if(d.before)game.openingFlowLedger.darkSage=structuredClone(d.before);else delete game.openingFlowLedger.darkSage;
  for(const p of d.balances)player(s,p.id).balance=p.before;
  if(d.ledger.length)s.moneyLedger=s.moneyLedger.filter(l=>!d.ledger.some(r=>r.id===l.id));
  for(const p of d.presence||[])presence.restore(s,p);
  if(d.policy)s.lingeringStatuses=s.lingeringStatuses.map(p=>p.id===d.policy.before.id?structuredClone(d.policy.before):p);
  for(const r of d.removed){
    player(s,r.id).inventory.splice(r.index,0,structuredClone(r.resource));
    s.effectOperations=s.effectOperations.filter(o=>o.id!==r.operation.id);
  }
  if(d.paydayId){
    const restored=payday.reverse(game,d.paydayId);
    game.state=restored.state;
    game.paydayPaymentReceipts=restored.paydayPaymentReceipts;
  }
}
module.exports={isTrigger,verify,open,current,targets,protect,view,execute,reason,reverse};

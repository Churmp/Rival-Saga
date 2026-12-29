(function(root,factory){
  const server=typeof module==='object'&&module.exports;
  const api=factory(server?require('./perk-runtime'):root.SagaPerkRuntime,
    server?require('./class-presence-counter'):root.SagaPresenceCounter,
    server?require('./guardian-angel'):root.SagaGuardianAngel,
    server?require('./insurance-fraud'):root.SagaInsuranceFraud,
    server?require('./cash-income'):root.SagaCashIncome,
    server?require('./payday-costs'):root.SagaPaydayCosts,
    server?require('./provisional-declaration-runtime'):root.rivalSagaProvisionalDeclarationRuntime,
    server?require('node:util').isDeepStrictEqual:(a,b)=>JSON.stringify(a)===JSON.stringify(b));
  if(server)module.exports=api;else root.SagaTaxCollector=api;
})(globalThis,function(perks,presence,guardian,insurance,cash,payday,timing,equal){
  'use strict';
  const key=s=>s.series+':G'+Number(s.gym);
  const current=s=>s.taxCollectorGyms?.[key(s)];
  const owners=s=>(s.players||[]).length>1?s.players.filter(p=>perks.has(s,p.id,'tax-collector')).map(p=>p.id):[];
  function open(s){
    if(current(s))return;
    const ids=owners(s);
    if(ids.length)s.taxCollectorGyms={...s.taxCollectorGyms,[key(s)]:{owners:ids,marks:[],charges:[]}};
  }
  function pendingOwner(s){
    const row=current(s);
    return row?.owners.find(id=>perks.has(s,id,'tax-collector')&&!row.marks.some(m=>m.playerId===id));
  }
  const pending=s=>(s.interactionEvents||[]).find(e=>e.sourceType==='tax-collector'&&e.status==='open');
  const player=(s,id)=>s.players.find(p=>p.id===id);
  function atOpening(s){
    if(timing.phaseFor(s)!=='start')return false;
    return s.openingFlow?.gymKey===key(s)?s.openingFlow.stage==='gym-start':timing.phaseStateRecord(s)?.flowState==='gymStart';
  }

  function pay(s,mark,charge,now){
    const payer=player(s,mark.targetId),recipient=player(s,mark.playerId);
    const income=cash.quote(s,recipient.id,750);
    for(const [p,amount] of [[payer,-750],[recipient,income.amount]]){
      const balanceBefore=p.balance,balanceAfter=balanceBefore+amount;
      if(!Number.isSafeInteger(balanceBefore)||!Number.isSafeInteger(balanceAfter))throw Error('Restore the Tax Collector balances first.');
      p.balance=balanceAfter;
      s.moneyLedger.unshift({...(p===recipient?income:{}),id:charge.id+':'+p.id,playerId:p.id,amount,direction:p===payer?'spend':'gain',
        sourceType:'tax-collector',sourceLabel:'Tax Collector',sourceEffectId:mark.id,applicationId:charge.applicationId,
        ...(charge.pokemonId?{pokemonId:charge.pokemonId}:{}),...(charge.effectName?{effectName:charge.effectName}:{}),
        series:s.series,gym:s.gym,phase:timing.phaseFor(s),timestamp:now,balanceBefore,balanceAfter});
    }
    charge.status='paid';
  }
  function activate(s,mark,now){
    mark.status='active';
    insurance.award(s,s,{id:mark.id,actorPlayerId:mark.playerId,phase:timing.phaseFor(s)},[mark.targetId],now);
  }
  function drain(s,now){
    if(pending(s))return;
    const row=current(s);
    for(const item of [...row.marks,...row.charges]){
      if(item.status!=='due')continue;
      const mark=item.markId?row.marks.find(m=>m.id===item.markId):item;
      const bully=typeof module==='object'&&module.exports?require('./class-bully'):globalThis.SagaBully;
      if(bully?.blocks(s,mark.playerId,mark.targetId)){
        item.status='prevented';item.preventedBy='Bully';
        continue;
      }
      const policy=guardian.available(s,mark.targetId)[0];
      const offer=policy?{policyId:policy.id}:presence.offer(s,mark.targetId);
      if(offer){
        const event={id:'response:'+item.id,sourceType:'tax-collector',status:'open',title:'Tax Collector',transactions:[],
          actorPlayerId:mark.playerId,targetPlayerId:mark.targetId,series:s.series,gym:s.gym,phase:timing.phaseFor(s),
          payload:{itemId:item.id,pokemonId:item.pokemonId||'',...(item.markId?{payment:true,effectName:item.effectName||''}:{}),offer,serverRefereeOwned:true,responsesAllowed:false},updatedAt:now};
        s.interactionEvents.push(event);s.liveTable={...s.liveTable,currentPendingEventId:event.id};return;
      }
      if(item.markId)pay(s,mark,item,now);else activate(s,mark,now);
    }
  }
  function choose(game,playerId,targetId,id,now){
    const s=game.state;
    const bully=typeof module==='object'&&module.exports?require('./class-bully'):globalThis.SagaBully;
    if(bully?.opening(s)&&bully.pending(s))throw Error('Choose a Bully opponent before Tax Collector.');
    if(!atOpening(s)||
       pendingOwner(s)!==playerId||playerId===targetId||!player(s,targetId)||timing.blockingActivity(s))
      throw Error('Choose one rival during your Gym Start Tax Collector trigger.');
    const receipt=payday.commit(game,{affectedPlayerId:targetId,payerId:playerId,sourceEffectId:id,paymentId:'payday:'+id},now);
    current(s).marks.push({id,playerId,targetId,status:'due'});drain(s,now);
    return receipt?.id;
  }
  function answer(s,playerId,eventId,protect,now){
    const e=pending(s),row=current(s);
    if(!e||e.id!==eventId||e.targetPlayerId!==playerId||typeof protect!=='boolean'||(!e.payload.offer.policyId&&!presence.pendingSource(s,e.payload.offer)))
      throw Error('Review the current Tax Collector Presence choice.');
    const item=[...row.marks,...row.charges].find(r=>r.id===e.payload.itemId&&r.status==='due');
    if(!item)throw Error('This Tax Collector decision has already resolved.');
    if(e.payload.offer.policyId){
      if(guardian.available(s,playerId)[0]?.id!==e.payload.offer.policyId)throw Error('Review the current Guardian Angel allowance.');
      if(protect){guardian.preventPlayer(s,playerId,item.id,now);item.status='prevented';}
      else {
        const offer=presence.offer(s,playerId);
        if(offer){e.payload.offer=offer;item.guardianPassed=true;return;}
      }
    } else if(protect){presence.spend(s,e.payload.offer,1);item.status='prevented';}
    if(!protect){if(item.markId)pay(s,row.marks.find(m=>m.id===item.markId),item,now);else activate(s,item,now);}
    e.status='resolved';e.resolution=protect?'negated':'resolved';e.resolvedAt=now;
    if(s.liveTable?.currentPendingEventId===e.id)s.liveTable={...s.liveTable,currentPendingEventId:timing.blockingActivity(s)?.id||''};
    drain(s,now);
  }
  function applications(s,grants,now){
    const row=current(s);
    for(const item of grants){
      for(const mark of row.marks.filter(m=>m.targetId===item.recipientId&&m.status==='active')){
        const prior=row.charges.filter(c=>c.markId===mark.id);
        if(prior.length>=2||prior.some(c=>c.applicationId===item.applicationId))continue;
        row.charges.push({applicationId:item.applicationId,effectName:item.effectName||'Permanent buff',
          id:JSON.stringify(['tax',mark.id,item.applicationId]),markId:mark.id,status:'due'});
      }
    }
    drain(s,now);
  }
  function partyGrants(changes){
    return changes.filter(c=>!c.rental).flatMap(c=>c.add.filter(permanentBuff).map(b=>({
      buff:b,playerId:b.sourcePlayerId,pokemonId:c.pokemonId,effectName:b.sourceName,applicationId:JSON.stringify([b.perkId,b.series,b.gym,b.sourcePlayerId])})));
  }
  function permanentBuff(grant){
    const rules=typeof module==='object'&&module.exports?require('./token-control-effects'):globalThis.rivalSagaControlTokenEffects;
    return rules.classifyBeneficialEffect(grant)==='Permanent Buff';
  }
  function developmentGrants(changes){
    return changes.filter(c=>!c.rental).flatMap(c=>c.add.filter(b=>b.sourceEffectId&&permanentBuff(b)).map(b=>({
      buff:b,playerId:b.sourcePlayerId,pokemonId:c.pokemonId,effectName:b.sourceName,applicationId:b.sourceEffectId})));
  }
  function recordDevelopment(game,changes,decision,now){
    const patch=collect(game,developmentGrants(changes),now);
    if(patch)decision.taxCollector=patch;
  }

  // Keep the source action and its financial/protection changes reversible together.
  const events=s=>(s.interactionEvents||[]).filter(e=>e.sourceType==='tax-collector'&&e.series===s.series&&Number(e.gym)===Number(s.gym));
  const policies=s=>(s.lingeringStatuses||[]).filter(r=>r.type==='victory-road-guardian-angel');
  function mirror(game,changes){
    if(!game.activity||!changes.length)return;
    const changed=new Set(changes.map(r=>r.after.id));
    game.activity=[...events(game.state).filter(e=>changed.has(e.id)).map(e=>structuredClone(e)),...game.activity.filter(e=>!changed.has(e.id))];
  }
  function mutate(game,operation){
    const before=game.state;
    const s={...before,players:before.players.map(p=>({...p})),moneyLedger:[...(before.moneyLedger||[])],
      taxCollectorGyms:{...before.taxCollectorGyms,[key(before)]:structuredClone(current(before))},
      interactionEvents:(before.interactionEvents||[]).map(e=>e.sourceType==='tax-collector'&&e.status==='open'?structuredClone(e):e),
      lingeringStatuses:(before.lingeringStatuses||[]).map(p=>p.type==='victory-road-guardian-angel'?structuredClone(p):p)};
    const next={...game,state:s},counters=presence.snapshots(s);
    const paydayId=operation(next);
    const record=current(s);
    if(equal(record,current(before)))return null;
    const patch={gymKey:key(s),before:structuredClone(current(before)),after:structuredClone(record),
      balances:s.players.flatMap(p=>{const old=player(before,p.id).balance;return p.balance===old?[]:[{id:p.id,before:old,after:p.balance}];}),
      ledger:s.moneyLedger.slice(0,s.moneyLedger.length-(before.moneyLedger?.length||0)),
      presence:presence.patches(s,counters),policies:policies(s).flatMap(after=>{
        const prev=policies(before).find(p=>p.id===after.id);return equal(prev,after)?[]:[{before:prev,after}];
      }),events:events(s).flatMap(after=>{
        const prev=events(before).find(e=>e.id===after.id);return equal(prev,after)?[]:[{before:prev||null,after:structuredClone(after)}];
      }),previousEvent:before.liveTable?.currentPendingEventId||'',...(paydayId?{paydayId}:{})};
    if(atOpening(before)&&!equal(record.marks,current(before).marks))patch.opening=true;
    const createdLists=['moneyLedger','interactionEvents','lingeringStatuses'].filter(field=>!Object.hasOwn(before,field));
    if(createdLists.length)patch.createdLists=createdLists;
    game.state=s;mirror(game,patch.events);if(paydayId)game.paydayPaymentReceipts=next.paydayPaymentReceipts;
    return patch;
  }
  function collect(game,grants,now){
    const marks=current(game.state)?.marks;
    if(!grants.length||!marks?.some(m=>m.status==='active'))return null;
    const byRecipient=grants.flatMap(grant=>{
      if(typeof grant.applicationId!=='string'||!grant.applicationId)return [];
      const pokemon=game.state.pokemonRecords?.find(p=>p.id===grant.pokemonId);
      if(!pokemon||!marks.some(m=>m.status==='active'&&m.targetId===pokemon.trainerId))return [];
      // The command supplies the applied buff or identifies it by its exact source.
      const buffs=grant.buff?[grant.buff]:(pokemon.effectBuffs||[]).filter(b=>b.id===grant.applicationId||b.sourceEffectId===grant.applicationId);
      if(!buffs.some(b=>(!b.status||b.status==='active')&&permanentBuff(b)))return [];
      return [{applicationId:grant.applicationId,effectName:grant.effectName,recipientId:pokemon.trainerId}];
    });
    return byRecipient.length?mutate(game,g=>{applications(g.state,byRecipient,now);}):null;
  }
  function collectRareCandy(game,activity,previousTarget,now){
    const target=previousTarget && game.state.pokemonRecords.find(p=>p.id===previousTarget.id);
    const buff=target?.effectBuffs?.find(b=>b.sourceDefinitionId==='rare-candy'&&b.sourceEventId===activity.id&&
      b.sourcePlayerId===activity.actorPlayerId&&b.amount>0&&!previousTarget?.effectBuffs?.some(old=>old.id===b.id));
    return buff?collect(game,[{playerId:target.trainerId,pokemonId:target.id,applicationId:buff.id,effectName:'Rare Candy'}],now):null;
  }
  function reason(s,d){
    if(!d)return '';
    if(d.opening&&!atOpening(s))return 'Return to Gym Start before correcting the Tax Collector designation.';
    if(key(s)!==d.gymKey||!equal(current(s),d.after)||d.events.some(r=>{
      const actual=events(s).find(e=>e.id===r.after.id);
      return !actual||!equal({transactions:[],...actual},{transactions:[],...r.after});
    }))
      return 'Undo later Tax Collector decisions first.';
    if(d.balances.some(r=>player(s,r.id)?.balance!==r.after)||d.ledger.some(r=>!equal(s.moneyLedger?.find(e=>e.id===r.id),r)))
      return 'Undo later changes to Tax Collector payments first.';
    if(d.presence.some(p=>!presence.matches(s,p))||d.policies.some(p=>!equal(policies(s).find(r=>r.id===p.after.id),p.after)))
      return 'Undo later protection changes first.';
    return '';
  }
  function reverse(game,d){
    if(!d)return;
    const s=game.state,blocked=reason(s,d);if(blocked)throw Error(blocked);
    s.taxCollectorGyms={...s.taxCollectorGyms,[d.gymKey]:structuredClone(d.before)};
    for(const p of d.presence)presence.restore(s,p);
    for(const r of d.policies)s.lingeringStatuses=s.lingeringStatuses.map(p=>p.id===r.after.id?structuredClone(r.before):p);
    for(const r of d.events)s.interactionEvents=s.interactionEvents.flatMap(e=>e.id!==r.after.id?[e]:r.before?[structuredClone(r.before)]:[]);
    if(d.events.length)s.liveTable={...s.liveTable,currentPendingEventId:d.previousEvent};
    mirror(game,d.events);
    s.players=s.players.map(p=>{const r=d.balances.find(b=>b.id===p.id);return r?{...p,balance:r.before}:p;});
    s.moneyLedger=(s.moneyLedger||[]).filter(row=>!d.ledger.some(r=>r.id===row.id));
    for(const field of d.createdLists||[])if(s[field]?.length===0)delete s[field];
    if(d.paydayId)game.paydayPaymentReceipts=game.paydayPaymentReceipts.map(r=>r.id===d.paydayId?{...r,status:'reversed'}:r);
  }
  return {key,current,owners,open,atOpening,pendingOwner,pending,choose,answer,mutate,collect,collectRareCandy,partyGrants,developmentGrants,recordDevelopment,reason,reverse};
});

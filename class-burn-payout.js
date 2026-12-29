'use strict';
const equal=require('node:util').isDeepStrictEqual,history=require('./completed-battle-targets'),authority=require('./room-authority');
const rows=s=>s.burnPayoutReports||[];
const current=(s,r,id)=>r.playerId===id&&r.series===s.series&&Number(r.gym)===Number(s.gym);
function context(game,playerId){
 const s=game.state,source=require('./class-ability-source').forAbility(s,playerId,'firebreather.burn-payout');
 if(!source?.record||require('./provisional-declaration-runtime').phaseFor(s)!=='battle-results')return null;
 const completed=history.completionCandidate(game,s.series,s.gym);
 if(!completed.ok||!equal(completed.source,game.latestCompletedBattleTargets))return null;
 const targets=new Map(),identity=require('./pokemon-identity'),dex=require('pokemon-showdown').Dex;
 for(const battle of s.battleRecords.filter(b=>completed.source.battleRecordIds.includes(b.id))){
  for(const side of [1,2])for(const p of battle[`player${side}Pokemon`]||[]){
   const slot=s.battleTeams?.[`${s.series}:G${s.gym}`]?.[battle[`player${side}Id`]]?.lockedSlots?.find(slot=>slot.pokemonRecordId===p.pokemonId);
   // Use Battle-time names, not a roster Pokémon that may have evolved since.
   const species=[p.pokemonName,slot?.selectedBattleSpecies,slot?.committedSpeciesAtLock,slot?.pokemonName]
    .filter(Boolean).map(name=>dex.species.get(identity.normalizePokemonApiName(name))).find(row=>row.exists);
   if(!species)return null;
   const speciesKey=identity.pokemonRuleKey(species.name);
   targets.set(speciesKey,{speciesKey,name:dex.species.get(speciesKey).name||species.name});
  }
 }

 return {source,sourceId:history.sourceId(completed.source),targets:[...targets.values()].sort((a,b)=>a.name.localeCompare(b.name))};
}
function view(game,userId){
 const s=game.state,controlled=authority.controlledTrainerIds(game,userId),host=!!userId&&authority.ownerId(game)===userId;
 const reports=rows(s).filter(r=>current(s,r,r.playerId)&&r.status==='pending'&&(host||controlled.includes(r.playerId)));
 return {choices:controlled.flatMap(id=>{const c=context(game,id);return c&&!rows(s).some(r=>current(s,r,id))?[{playerId:id,targets:c.targets}]:[];}),
  reports:reports.map(r=>({id:r.id,playerId:r.playerId,targets:r.targets,canConfirm:host,grossAmount:r.targets.length*200}))};
}
function execute(game,userId,c,now=new Date().toISOString()){
 const fail=(error,status=409)=>({ok:false,status,error});
 if(!userId)return fail('Sign in before reporting battle results.',401);
 if(c.choice==='report'?!authority.controlledTrainerIds(game,userId).includes(c.playerId):authority.ownerId(game)!==userId)return fail('Only the Trainer reports and only the host confirms this bounty.',403);
 if(c.command!=='burn-payout'||!['report','confirm','return'].includes(c.choice)||typeof c.requestId!=='string'||!c.requestId.trim()||c.requestId.length>160)return fail('Choose a valid bounty operation.',400);
 if(c.speciesKeys!==undefined&&!Array.isArray(c.speciesKeys))return fail('Choose species from the report grid.',400);
 if(c.choice==='report'&&(!Array.isArray(c.speciesKeys)||c.speciesKeys.some(id=>typeof id!=='string')||new Set(c.speciesKeys).size!==c.speciesKeys.length))return fail('Report each burned species once.',400);
 const fingerprint=JSON.stringify([c.choice,c.playerId,c.reportId||'',c.speciesKeys?.slice().sort()||[]]),prior=(game.burnPayoutReceipts||[]).find(r=>r.userId===userId&&r.requestId===c.requestId);
 if(prior)return prior.fingerprint===fingerprint?{ok:true,duplicate:true,game}:fail('That request belongs to a different report.');
 if(c.expectedVersion!==game.version||!Number.isInteger(c.expectedVersion))return fail('Refresh before changing this report.');
 const previous=rows(game.state).find(r=>current(game.state,r,c.playerId));
 const ctx=c.choice==='return'&&previous&&require('./provisional-declaration-runtime').phaseFor(game.state)==='battle-results'
  ?{sourceId:previous.sourceId,source:{instanceId:previous.classInstanceId,kind:previous.classSourceKind}}:context(game,c.playerId);
 if(!ctx)return fail('This Firebreather bounty is unavailable for the completed Battle Phase.');
 if(require('./provisional-declaration-runtime').blockingActivity(game.state))return fail('Resolve the pending interaction first.');
 if(c.choice==='report'&&previous)return fail('This Trainer already reported this Gym.');
 if(c.choice!=='report'&&(!previous||previous.id!==c.reportId||previous.status!=='pending'||previous.sourceId!==ctx.sourceId||previous.classInstanceId!==ctx.source.instanceId||previous.classSourceKind!==ctx.source.kind))return fail('This report no longer matches its Class or Battle Phase.');
 if(c.choice==='confirm'&&!equal(previous.availableSpecies,ctx.targets.map(t=>t.speciesKey)))return fail('Battle species changed. Return this report for correction.');
 if(c.choice==='report'&&c.speciesKeys.some(id=>!ctx.targets.some(t=>t.speciesKey===id)))return fail('Choose only species recorded in this completed Battle Phase.');
 const id='burn-payout:'+require('node:crypto').randomUUID(),s=game.state;
 const next={...game,state:{...s,players:s.players.map(p=>({...p})),burnPayoutReports:[...rows(s)],moneyLedger:[...(s.moneyLedger||[])],log:[...(s.log||[])]},
  burnPayoutReceipts:[...(game.burnPayoutReceipts||[])],undoFoundation:{...(game.undoFoundation||{requests:[],receipts:[]}),decisions:[...(game.undoFoundation?.decisions||[])]}};
 const p=next.state.players.find(p=>p.id===c.playerId);let row,money=null;
 if(c.choice==='report')row={id,playerId:c.playerId,series:s.series,gym:Number(s.gym),status:'pending',targets:ctx.targets.filter(t=>c.speciesKeys.includes(t.speciesKey)),availableSpecies:ctx.targets.map(t=>t.speciesKey),sourceId:ctx.sourceId,classInstanceId:ctx.source.instanceId,classSourceKind:ctx.source.kind,reportedAt:now};
 else if(c.choice==='confirm'){
  const income=require('./cash-income').quote(s,c.playerId,previous.targets.length*200);
  if(!Number.isSafeInteger(p.balance)||!Number.isSafeInteger(p.balance+income.amount))return fail('This bounty requires a valid cash balance.');
  money={...income,id,playerId:p.id,amount:income.amount,balanceBefore:p.balance,balanceAfter:p.balance+income.amount,direction:'gain',sourceType:'burn-payout',sourceLabel:'Burn Payout',series:s.series,gym:s.gym,timestamp:now};
  p.balance=money.balanceAfter;next.state.moneyLedger.unshift(money);row={...previous,status:'confirmed',confirmedAt:now,confirmedBy:userId};
 }
 next.state.burnPayoutReports=rows(next.state).filter(r=>r!==previous);if(row)next.state.burnPayoutReports.push(row);
 next.state.log.unshift({id,type:'burn-payout',action:'class',category:'classes',playerId:p.id,series:s.series,gym:s.gym,phase:'battle-results',timestamp:now,undoable:true,
  item:c.choice==='confirm'?`Burn Payout confirmed: ${previous.targets.length} burned species; $${money.amount}.`:c.choice==='return'?'Burn Payout returned for correction.':'Burn Payout submitted for review.'});
 next.undoFoundation.decisions.push({id,type:'undoBurnPayout',playerId:p.id,series:s.series,gym:Number(s.gym),status:'available',sourceId:ctx.sourceId,before:structuredClone(previous||null),after:structuredClone(row||null),money});
 next.burnPayoutReceipts.push({userId,requestId:c.requestId,fingerprint});next.version++;next.updatedAt=now;return {ok:true,game:next};
}
function reason(game,d){
 const s=game.state,row=rows(s).find(r=>current(s,r,d.playerId))||null;
 if(s.series!==d.series||Number(s.gym)!==d.gym||require('./provisional-declaration-runtime').phaseFor(s)!=='battle-results'||history.sourceId(game.latestCompletedBattleTargets)!==d.sourceId||!equal(row,d.after))return 'Undo later report or Battle Phase changes first.';
 if(d.money&&(!equal((s.moneyLedger||[]).find(r=>r.id===d.id),d.money)||s.players.find(p=>p.id===d.playerId)?.balance!==d.money.balanceAfter))return 'Undo later cash changes before correcting this bounty.';
 return '';
}
function reverse(game,d){
 const s=game.state;s.burnPayoutReports=rows(s).filter(r=>!current(s,r,d.playerId));if(d.before)s.burnPayoutReports.push(structuredClone(d.before));
 if(d.money){s.players.find(p=>p.id===d.playerId).balance=d.money.balanceBefore;s.moneyLedger=s.moneyLedger.filter(r=>r.id!==d.id);}
}
function snapshotConflict(game, state) {
 const previous = game.state || {};
 const bountyPayments = snapshot => (snapshot.moneyLedger || []).filter(row => row.sourceType === 'burn-payout');
 return !equal(rows(previous), rows(state)) || !equal(bountyPayments(previous), bountyPayments(state))
  ? 'Burn Payout reports and payments require their server commands.'
  : '';
}
module.exports={context,view,execute,reason,reverse,snapshotConflict};

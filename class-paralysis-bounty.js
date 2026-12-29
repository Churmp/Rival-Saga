'use strict';
const equal=require('node:util').isDeepStrictEqual,history=require('./completed-battle-targets'),authority=require('./room-authority');
const rows=s=>s.paralysisBountyReports||[];
const current=(s,r,id)=>r.playerId===id&&r.series===s.series&&Number(r.gym)===Number(s.gym);
function context(game,playerId,ability='engineer.paralysis-bounty'){
 const s=game.state,source=require('./class-ability-source').forAbility(s,playerId,ability);
 if(!source?.record||require('./provisional-declaration-runtime').phaseFor(s)!=='battle-results')return null;
 const completed=history.completionCandidate(game,s.series,s.gym);
 if(!completed.ok||!equal(completed.source,game.latestCompletedBattleTargets))return null;
 const targets=new Map(),defeated=[];
 for(const battle of s.battleRecords.filter(b=>!b.undone&&b.series===s.series&&Number(b.gym)===Number(s.gym)&&completed.source.battleRecordIds.includes(b.id))){
  const side=battle.player1Id===playerId?2:battle.player2Id===playerId?1:0;if(!side)continue;
  if(battle.winnerId===playerId)defeated.push({playerId:battle[`player${side}Id`],battleRecordId:battle.id});
  for(const p of battle[`player${side}Pokemon`]||[]){
   const record=require('./team-rule-context').findPokemon(s,p.pokemonId);
   targets.set(p.pokemonId,{pokemonId:p.pokemonId,playerId:battle[`player${side}Id`],name:p.pokemonName||record?.name||'Pokémon'});
  }
 }
 return {source,sourceId:history.sourceId(completed.source),targets:[...targets.values()],defeated};
}
function projectResults(game,userId){
 const s=game.state,controlled=authority.controlledTrainerIds(game,userId),host=!!userId&&authority.ownerId(game)===userId;
 const reports=rows(s).filter(r=>current(s,r,r.playerId)&&r.status==='pending'&&(host||controlled.includes(r.playerId)));
 const choices=[],fullyParalyzedOpponents=[];
 for(const playerId of controlled){
  const bounty=context(game,playerId);
  if(bounty&&!rows(s).some(r=>current(s,r,playerId)))choices.push({playerId,targets:bounty.targets});
  const ctx=context(game,playerId,'engineer.fully-paralyzed');
  if(!ctx)continue;
  const ability=require('./class-fully-paralyzed');
  if(ctx.defeated.length&&!require('./class-fully-paralyzed-command').used(game,playerId)&&ability.dueGym(s)){
    const opponents=ctx.defeated.map(win=>({...win,resources:ability.candidates(s,win.playerId,playerId)}));
    const affectedPlayerIds=opponents.filter(row=>Object.values(row.resources).some(pool=>pool.length)).map(row=>row.playerId);
    const fee=require('./payday-costs').quote(s,{payerId:playerId,affectedPlayerIds}).reduce((sum,row)=>sum+row.amount,0);
    const dirtyTricks=opponents.some(row=>Object.values(row.resources).some(pool=>pool.length>1||pool[0]?.multiple))&&
      !!require('./class-rival-infamy').payment(s,playerId,'dirty-tricks',2);
    fullyParalyzedOpponents.push({playerId,opponents,...(fee?{fee}:{}),...(dirtyTricks?{dirtyTricks:true}:{})});
  }
 }
 return {fullyParalyzedOpponents,paralysisBounty:{choices,
  reports:reports.map(r=>({id:r.id,playerId:r.playerId,targets:r.targets,canConfirm:host,grossAmount:r.targets.length*200}))}};
}
function view(game,userId){return projectResults(game,userId).paralysisBounty;}
function execute(game,userId,c,now=new Date().toISOString()){
 const fail=(error,status=409)=>({ok:false,status,error});
 if(!userId)return fail('Sign in before reporting battle results.',401);
 if(c.choice==='report'?!authority.controlledTrainerIds(game,userId).includes(c.playerId):authority.ownerId(game)!==userId)return fail('Only the Trainer reports and only the host confirms this bounty.',403);
 if(c.command!=='paralysis-bounty'||!['report','confirm','return'].includes(c.choice)||typeof c.requestId!=='string'||!c.requestId.trim()||c.requestId.length>160)return fail('Choose a valid bounty operation.',400);
 if(c.choice==='report'&&(!Array.isArray(c.pokemonIds)||c.pokemonIds.some(id=>typeof id!=='string')||new Set(c.pokemonIds).size!==c.pokemonIds.length))return fail('Report each opposing Pokémon once.',400);
 const fingerprint=JSON.stringify([c.choice,c.playerId,c.reportId||'',c.pokemonIds?.slice().sort()||[]]),prior=(game.paralysisBountyReceipts||[]).find(r=>r.userId===userId&&r.requestId===c.requestId);
 if(prior)return prior.fingerprint===fingerprint?{ok:true,duplicate:true,game}:fail('That request belongs to a different report.');
 if(c.expectedVersion!==game.version||!Number.isInteger(c.expectedVersion))return fail('Refresh before changing this report.');
 const previous=rows(game.state).find(r=>current(game.state,r,c.playerId));
 const ctx=c.choice==='return'&&previous&&require('./provisional-declaration-runtime').phaseFor(game.state)==='battle-results'
  ?{sourceId:previous.sourceId,source:{instanceId:previous.classInstanceId,kind:previous.classSourceKind}}:context(game,c.playerId);
 if(!ctx)return fail('This Engineer bounty is unavailable for the completed Battle Phase.');
 if(require('./provisional-declaration-runtime').blockingActivity(game.state))return fail('Resolve the pending interaction first.');
 if(c.choice==='report'&&previous)return fail('This Trainer already reported this Gym.');
 if(c.choice!=='report'&&(!previous||previous.id!==c.reportId||previous.status!=='pending'||previous.sourceId!==ctx.sourceId||previous.classInstanceId!==ctx.source.instanceId||previous.classSourceKind!==ctx.source.kind))return fail('This report no longer matches its Class or Battle Phase.');
 if(c.choice==='report'&&c.pokemonIds.some(id=>!ctx.targets.some(t=>t.pokemonId===id)))return fail('Choose only opposing Pokémon brought against this Trainer.');
 const id='paralysis-bounty:'+require('node:crypto').randomUUID(),s=game.state;
 const next={...game,state:{...s,players:s.players.map(p=>({...p})),paralysisBountyReports:[...rows(s)],moneyLedger:[...(s.moneyLedger||[])],log:[...(s.log||[])]},
  paralysisBountyReceipts:[...(game.paralysisBountyReceipts||[])],undoFoundation:{...(game.undoFoundation||{requests:[],receipts:[]}),decisions:[...(game.undoFoundation?.decisions||[])]}};
 const p=next.state.players.find(p=>p.id===c.playerId);let row,money=null;
 if(c.choice==='report')row={id,playerId:c.playerId,series:s.series,gym:Number(s.gym),status:'pending',targets:ctx.targets.filter(t=>c.pokemonIds.includes(t.pokemonId)),sourceId:ctx.sourceId,classInstanceId:ctx.source.instanceId,classSourceKind:ctx.source.kind,reportedAt:now};
 else if(c.choice==='confirm'){
  const income=require('./cash-income').quote(s,c.playerId,previous.targets.length*200);
  if(!Number.isSafeInteger(p.balance)||!Number.isSafeInteger(p.balance+income.amount))return fail('This bounty requires a valid cash balance.');
  money={...income,id,playerId:p.id,amount:income.amount,balanceBefore:p.balance,balanceAfter:p.balance+income.amount,direction:'gain',sourceType:'paralysis-bounty',sourceLabel:'Paralysis Bounty',series:s.series,gym:s.gym,timestamp:now};
  p.balance=money.balanceAfter;next.state.moneyLedger.unshift(money);row={...previous,status:'confirmed',confirmedAt:now,confirmedBy:userId};
 }
 next.state.paralysisBountyReports=rows(next.state).filter(r=>r!==previous);if(row)next.state.paralysisBountyReports.push(row);
 next.state.log.unshift({id,type:'paralysis-bounty',action:'class',category:'classes',playerId:p.id,series:s.series,gym:s.gym,phase:'battle-results',timestamp:now,undoable:true,
  item:c.choice==='confirm'?`Paralysis Bounty confirmed: ${previous.targets.length} opposing Pokémon; $${money.amount}.`:c.choice==='return'?'Paralysis Bounty returned for correction.':'Paralysis Bounty submitted for review.'});
 next.undoFoundation.decisions.push({id,type:'undoParalysisBounty',playerId:p.id,series:s.series,gym:Number(s.gym),status:'available',sourceId:ctx.sourceId,before:structuredClone(previous||null),after:structuredClone(row||null),money});
 next.paralysisBountyReceipts.push({userId,requestId:c.requestId,fingerprint});next.version++;next.updatedAt=now;return {ok:true,game:next};
}
function reason(game,d){
 const s=game.state,row=rows(s).find(r=>current(s,r,d.playerId))||null;
 if(s.series!==d.series||Number(s.gym)!==d.gym||require('./provisional-declaration-runtime').phaseFor(s)!=='battle-results'||history.sourceId(game.latestCompletedBattleTargets)!==d.sourceId||!equal(row,d.after))return 'Undo later report or Battle Phase changes first.';
 if(d.money&&(!equal((s.moneyLedger||[]).find(r=>r.id===d.id),d.money)||s.players.find(p=>p.id===d.playerId)?.balance!==d.money.balanceAfter))return 'Undo later cash changes before correcting this bounty.';
 return '';
}
function reverse(game,d){
 const s=game.state;s.paralysisBountyReports=rows(s).filter(r=>!current(s,r,d.playerId));if(d.before)s.paralysisBountyReports.push(structuredClone(d.before));
 if(d.money){s.players.find(p=>p.id===d.playerId).balance=d.money.balanceBefore;s.moneyLedger=s.moneyLedger.filter(r=>r.id!==d.id);}
}
function snapshotConflict(game, state) {
 const previous = game.state || {};
 const blocked=require('./class-fully-paralyzed').snapshotConflict(previous,state);
 if(blocked)return blocked;
 const bountyPayments = snapshot => (snapshot.moneyLedger || []).filter(row => row.sourceType === 'paralysis-bounty');
 return !equal(rows(previous), rows(state)) || !equal(bountyPayments(previous), bountyPayments(state))
  ? 'Paralysis Bounty reports and payments require their server commands.'
  : '';
}
module.exports={context,view,projectResults,execute,reason,reverse,snapshotConflict};

'use strict';

// Internal transaction component. HTTP callers must authenticate and commit the
// returned game with their normal version/receipt/undo machinery. Not a route.
const equal=require('node:util').isDeepStrictEqual;
const adapters={route:require('./post-roll-route'),rebrand:require('./post-roll-rebrand'),'victory-road':require('./post-roll-victory-road'),'format-replacement':require('./post-roll-format-replacement')};
adapters.bulletin=require('./post-roll-bulletin');
adapters['battle-draft']=require('./post-roll-battle-draft');
adapters['momentum-wheel']=require('./post-roll-momentum');
adapters['double-grave']=require('./class-double-grave-wheel');
function fork(game){return {...game,postRollWindows:(game.postRollWindows||[]).map(row=>({...row,resolvedEffects:[...row.resolvedEffects]}))};}
function source(game,ref,options){
 const adapter=adapters[ref?.kind];
 if(!adapter)throw Error('This roll source has no post-roll adapter yet.');
 return {adapter,value:adapter.read(game,ref,options)};
}
function windowFor(game,id){
 const rows=(game.postRollWindows||[]).filter(row=>row.id===id);
 if(rows.length!==1)throw Error('The pending roll decision is missing or ambiguous.');
 const window=rows[0],{adapter,value}=source(game,window.source,{allowTerminal:true});
 if(window.series!==game.state.series||window.gym!==Number(game.state.gym)
   ||!equal(value.identity,window.identity)||value.revision!==window.revision)throw Error('The pending roll source changed.');
 return {window,adapter,value};
}
function open(game,ref){
 const {value}=source(game,ref),existing=(game.postRollWindows||[]).filter(row=>equal(row.source,ref));
 if(existing.length){
  if(existing.length!==1)throw Error('The roll decision is ambiguous.');
  windowFor(game,existing[0].id);return {game,window:existing[0],duplicate:true};
 }
 const next=fork(game),window={id:require('node:crypto').randomUUID(),source:structuredClone(ref),
  identity:structuredClone(value.identity),ownerPlayerId:value.ownerPlayerId,series:game.state.series,gym:Number(game.state.gym),
  revision:value.revision,status:'decision',pendingEffectId:'',resolvedEffects:[]};
 (next.postRollWindows||=[]).push(window);return {game:next,window,duplicate:false};
}
function begin(game,id,actorId,effectId){
 const {window,adapter,value}=windowFor(game,id);
 if(!effectId||typeof effectId!=='string')throw Error('A server declaration identity is required.');
 if(!adapter.canReroll(game,value,actorId))throw Error('This Trainer cannot reroll this pending source.');
 if(window.status==='responding'&&window.pendingEffectId===effectId)return {game,duplicate:true};
 if(window.status!=='decision'||window.resolvedEffects.some(r=>r.effectId===effectId))throw Error('Finish the current roll decision or response chain first.');
 const next=fork(game),row=next.postRollWindows.find(r=>r.id===id);
 row.status='responding';row.pendingEffectId=effectId;
 return {game:next,duplicate:false};
}
function finish(game,id,effectId,outcome,options={}){
 // Called only by the receipt-backed Referee finalizer, never from a client outcome.
 const {window,adapter,value}=windowFor(game,id),prior=window.resolvedEffects.find(r=>r.effectId===effectId);
 if(prior){if(prior.outcome!==outcome)throw Error('This declaration already has another outcome.');return {game,duplicate:true};}
 if(window.status!=='responding'||window.pendingEffectId!==effectId||!['resolved','negated'].includes(outcome))throw Error('This response chain is not the pending roll declaration.');
 const next=fork(game),row=next.postRollWindows.find(r=>r.id===id);
 if(outcome==='resolved')adapter.replace(next,row.source,value,options);
 const after=adapter.read(next,row.source,{allowTerminal:true});
 if(!equal(value.identity,after.identity)||after.revision!==value.revision+(outcome==='resolved'?1:0))throw Error('The replacement changed its source or revision incorrectly.');
 row.revision=after.revision;row.status=after.result?.status==='lost'?'lost':'decision';row.pendingEffectId='';
 row.resolvedEffects.push({effectId,outcome,fromRevision:value.revision,toRevision:after.revision});
 return {game:next,duplicate:false};
}
function accept(game,id,actorId){
 const {window}=windowFor(game,id);
 if(actorId!==window.ownerPlayerId)throw Error('Only the roll owner can accept this result.');
 if(window.status==='accepted')return {game,duplicate:true};
 if(window.status!=='decision')throw Error('Resolve the pending response chain before accepting the result.');
 const next=fork(game);next.postRollWindows.find(r=>r.id===id).status='accepted';
 // Acceptance is only a gate. Source reward/acquisition commits in the same
 // surrounding transaction; this component never independently grants rewards.
 return {game:next,duplicate:false};
}
module.exports={open,begin,finish,accept,windowFor};

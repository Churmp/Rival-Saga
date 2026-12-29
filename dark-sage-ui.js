'use strict';
function currentDarkSage(){
  if(state.openingFlow?.stage!=='gym-start'||provisionalDeclarationRuntime.blockingActivity(state)||
    SagaBully.pending(state)||SagaTaxCollector.pendingOwner(state))return;
  const row=currentPrivateGameplayView()?.darkSage;
  if(row?.gymKey===state.openingFlow.gymKey)return row;
}
function darkSageScreen(){
  const row=currentDarkSage();
  if(!row)return '';
  const name=id=>escapeHtml(livePlayerName(id));
  const title=face=>face==='heads'?'Heads':'Tails';
  const button=(action,label,value='',disabled=false)=>liveRefereeChoiceButtonMarkup({
    label,attrs:'data-sage-action="'+action+'" data-value="'+escapeHtml(value)+'"',disabled,variant:action==='compare'?'':'primary'
  });
  const select=(targetId,entries,locked)=>'<label><strong>'+name(targetId)+'</strong><select data-sage-target="'+escapeHtml(targetId)+'"'+
    (locked?' disabled':'')+'><option value="">Choose…</option>'+entries.map(e=>'<option value="'+escapeHtml(e.id)+'"'+
    (locked===e.id?' selected':'')+'>'+escapeHtml(e.label)+'</option>').join('')+'</select></label>';
  let detail='',body='';
  switch(row.stage){
    case 'call':
      detail=row.locked?'Replay the locked calls.':'Call every coin before revealing any results. Each miss costs $1,000 and can put you in debt.';
      body=row.targets.map(id=>select(id,['heads','tails'].map(face=>({id:face,label:title(face)})),
        row.locked?.find(r=>r.targetId===id)?.call)).join('')+button('call',row.locked?'Replay flips':'Lock calls and flip','',!row.locked);
      break;
    case 'negated':
      detail='Dark Sage was negated. No flips, losses or Item destruction.';
      body=button('finish','Finish Dark Sage');break;
    case 'reveal':
      detail='All calls are locked. Reveal the results before scoring.';
      body=button('reveal','Flip coins');break;
    case 'review':
      detail=row.canCompare?'Compare one flip with Lucky Break or score these results. Your calls stay locked.':'Your calls are locked. Score the results to apply losses and set the Item level.';
      body=row.coins.map(c=>'<div class="sage-flip"><strong>'+name(c.targetId)+'</strong><span>Called '+title(c.call)+'</span><b>'+
        title(c.face)+' · '+(c.face===c.call?'Hit':'Miss')+'</b>'+(row.canCompare?button('compare','Lucky Break',c.targetId):'')+'</div>').join('')+
        button('score','Score flips');
      break;
    case 'compare':{
      const coin=row.coins.find(c=>c.targetId===row.comparison.targetId);
      detail='Lucky Break · '+livePlayerName(coin.targetId)+' · Called '+title(coin.call)+'. Keeping either flip spends your use.';
      body=button('keep','Original · '+title(coin.face),'original')+button('keep','Reroll · '+title(row.comparison.face),'reroll');
      break;
    }
    case 'select':
      detail=row.level+' correct · Lost $'+row.loss.toLocaleString('en-US')+'. Choose one Level '+row.level+' Item or TM per eligible rival.';
      body=row.groups.map(g=>select(g.targetId,g.items.map(o=>({id:o.id,label:o.name+' · '+o.type})))).join('')+
        button('select',row.cost?'Pay $'+row.cost.toLocaleString('en-US')+' and confirm':'Confirm targets','',row.groups.length>0);
      break;
    case 'answer':
      detail=livePlayerName(row.ownerId)+' chose your '+row.name+'. Prevent its destruction?';
      body=button('answer','Use '+row.kind,'protect')+button('answer','Pass','pass');break;
    case 'summary':
      detail=row.level+' correct · Lost $'+row.loss.toLocaleString('en-US')+'.';
      body=row.coins.map(c=>{
        const outcome=row.outcomes.find(o=>o.targetId===c.targetId);
        const result=outcome?outcome.prevented?'Protected by '+outcome.prevented:'Destroyed '+outcome.name:
          c.face===c.call?'No eligible Level '+row.level+' target':'Miss';
        return '<div class="sage-flip"><strong>'+name(c.targetId)+'</strong><span>'+escapeHtml(result)+'</span></div>';
      }).join('')+button('finish','Finish Dark Sage');break;
    default:detail='Waiting for '+livePlayerName(row.playerId)+' to resolve Dark Sage.';
  }
  return liveRefereeGameScreenMarkup({situation:'Dark Sage',detail,body:body?'<div class="sage-choices" data-sage-step="'+row.stage+'">'+body+'</div>':''});
}
document.addEventListener('change',event=>{
  const box=event.target.closest?.('[data-sage-step]');
  if(!box||!event.target.matches('[data-sage-target]'))return;
  box.querySelector('[data-sage-action]').disabled=Array.from(box.querySelectorAll('select')).some(s=>!s.value);
});
document.addEventListener('click',event=>{
  const button=event.target.closest?.('[data-sage-action]');
  if(!button||button.disabled)return;
  const row=currentDarkSage(),box=button.closest('[data-sage-step]');
  if(!row?.stage||row.stage!==box?.dataset.sageStep)return;
  const {sageAction:action,value}=button.dataset;
  const fields={gymKey:row.gymKey,action};
  const picks=key=>Array.from(box.querySelectorAll('select'),s=>({targetId:s.dataset.sageTarget,[key]:s.value}));
  if(action==='call')fields.calls=picks('call');
  if(action==='select')fields.items=picks('resourceId');
  if(action==='compare')fields.targetId=value;
  if(action==='keep')fields.winner=value;
  if(action==='answer')fields.protect=value==='protect';
  void sendPerkCommand('dark-sage',row.playerId,fields);
});

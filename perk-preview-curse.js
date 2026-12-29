'use strict';
const perks=require('./perk-runtime');
const visibility=require('./gameplay-visibility');
const effects=require('./token-control-effects');
const timing=require('./provisional-declaration-runtime');
const key=s=>s.series+':G'+Number(s.gym);
const meta=s=>s.phaseState?.[key(s)]?.battlePhase;
const toxic='toxic-haze';
function preview(s,id){
  const m=meta(s);
  return s.phaseState?.[key(s)]?.currentPhase==='battle'&&m?.substep==='teamPreview'&&
    !m.blindPreviewOpenedAt&&!visibility.hiddenInformation(s)&&!m.shortMatchOpenedAt&&
    (!m.formatSelectionPhase||m.formatSelectionPhase==='preview-curses'||
      m.formatSelectionPhase==='completed'&&!m.previewCursesClosed)&&
    !m.previewCursePassed?.includes(id)&&
    !s.interactionEvents?.some(e=>e.sourceType==='open-lead-choice'&&e.series===s.series&&Number(e.gym)===Number(s.gym));
}
function pass(s,id){
  return perks.recoverConsumables(s,id,toxic,'Toxic Haze',1,'B')[0];
}
function permission(s,id,definition,claimId){
  if(!preview(s,id)||definition?.timingCategory!=='curse'||definition.id==='purge-curse')return false;
  if(claimId==='perk-declaration:toxic-haze')return definition.id==='haze-curse'&&!!pass(s,id);
  return perks.has(s,id,'sneak-peek');
}
function targets(game){
  const s=game.state,k=key(s),ids=new Set();
  for(const p of s.players){
    for(const slot of visibility.publicSlots(game,k,p.id)){
      const mon=s.pokemonRecords.find(m=>m.id===slot.pokemonRecordId&&m.trainerId===p.id);
      if(mon&&effects.activeRosterEligibility(s,mon).ok)ids.add(mon.id);
    }
  }
  return [...ids];
}
function claim(s,id,tokenId){
  const definition=require('./token-effect-contract').definitionFor(tokenId);
  const item={id:'perk-declaration:toxic-haze'};
  if(!permission(s,id,definition,item.id))return {ok:false,reason:'Toxic Haze requires Team Preview and an unused Perk.'};
  return {ok:true,perk:toxic,definition,item,player:s.players.find(p=>p.id===id),assignment:pass(s,id)};
}
function validate(game,activity,raw){
  const ids=raw?.targetPokemonIds;
  if(!game||raw.dirtyTricks||raw.trashTalk||!Array.isArray(ids)||ids.length<1||ids.length>6||
    new Set(ids).size!==ids.length||ids[0]!==raw.targetPokemonId)return false;
  const revealed=new Set(targets(game));
  return ids.every(id=>revealed.has(id));
}
function spend(s,exact){
  const p=exact.assignment;
  const legacy=!(s.perkSystem?.assignments||[]).some(a=>a.id===p.id);
  return {...perks.spendConsumable(s,exact.player,{...p,usesRemaining:1}),legacy};
}
function restore(game,event){
  const payment=game.refereeDeclarationReceipts?.[event.id]?.toxicHaze;
  if(!payment)return;
  const s=game.state,list=s.perkSystem.assignments,i=list.findIndex(a=>a.id===payment.after.id);
  if(i<0||list[i].status!=='consumed')throw Error('Restore the Toxic Haze payment before undoing it.');
  if(payment.legacy)list.splice(i,1);
  else list[i]=structuredClone(payment.before);
  s.players.find(p=>p.id===event.actorPlayerId).perks=structuredClone(payment.beforeNames);
}
function view(game,controlled){
  const s=game.state;
  if(!preview(s,''))return [];
  return controlled.flatMap(id=>{
    if(!preview(s,id))return [];
    const sneak=perks.has(s,id,'sneak-peek'),haze=!!pass(s,id)&&targets(game).length>0;
    const waiting=meta(s).previewCurseOwners?.includes(id);
    return sneak||haze||waiting?[{id,sneak,haze,waiting:!!waiting}]:[];
  });
}
// Pause only the Counter Team boundary. Each eligible owner can declare repeatedly before passing.
function beforeCounter(game,record,eventId){
  const s=game.state,m=meta(s);
  if(record.stage!=='counter-team'||m.previewCursesClosed||visibility.hiddenInformation(s))return;
  const owners=s.players.filter(p=>pass(s,p.id)||perks.has(s,p.id,'sneak-peek')&&(
    perks.has(s,p.id,'voodoo')||(p.inventory||[]).some(item=>{
      const d=require('./token-effect-contract').definitionFor(item.tokenDefinitionId||item.canonicalId||item.name);
      return d?.timingCategory==='curse'&&d.id!=='purge-curse';
    }))).map(p=>p.id);
  if(!owners.length)return;
  const event=s.interactionEvents.find(e=>e.id===eventId);
  if(!event)throw Error('Restore the Counter Team decision.');
  record.previewEvent=event;
  s.interactionEvents=s.interactionEvents.filter(e=>e.id!==eventId);
  game.activity=(game.activity||[]).filter(e=>e.id!==eventId);
  if(s.liveTable?.currentPendingEventId===eventId)s.liveTable.currentPendingEventId='';
  record.stage=m.formatSelectionPhase='preview-curses';
  m.previewCurseOwners=owners;
  m.previewCursePassed=[];
}
function finish(game,userId,c,now){
  const s=game.state,m=meta(s),k=key(s),record=game.formatTeamLedger?.[k];
  const fail=error=>({ok:false,status:409,error});
  if(typeof c.requestId!=='string'||!c.requestId||c.requestId.length>160)return fail('Invalid request.');
  const prior=record?.receipts.find(r=>r.userId===userId&&r.requestId===c.requestId);
  const fingerprint=JSON.stringify([c.command,c.playerId]);
  if(prior)return prior.fingerprint===fingerprint?{ok:true,duplicate:true,game}:fail('Request identity changed.');
  if(c.expectedVersion!==game.version||record?.stage!=='preview-curses'||!m.previewCurseOwners.includes(c.playerId)||
    !preview(s,c.playerId)||timing.blockingActivity(s,require('./interaction-situation-lifecycle').isBlocking)||
    m.revisionWindows?.some(w=>w.status==='open')||m.revisionOperations?.some(o=>o.status==='WAITING_FOR_REVISIONS'))
    return fail('Finish pending declarations and team repairs before passing.');
  const next=structuredClone(game),n=next.state,r=next.formatTeamLedger[k],phase=meta(n);
  phase.previewCursePassed.push(c.playerId);
  if(phase.previewCurseOwners.every(id=>phase.previewCursePassed.includes(id))){
    const event=r.previewEvent;
    delete r.previewEvent;
    r.stage=phase.formatSelectionPhase='counter-team';
    phase.previewCursesClosed=true;
    n.interactionEvents.push(event);
    (next.activity||=[]).push(structuredClone(event));
    n.liveTable.currentPendingEventId=event.id;
  }
  r.receipts.push({userId,requestId:c.requestId,fingerprint,at:now});
  next.version++;next.updatedAt=now;
  return {ok:true,game:next};
}
module.exports={beforeCounter,finish,preview,permission,targets,claim,validate,spend,restore,view};

(function(root,factory){
  const server=typeof module==='object'&&module.exports;
  const api=factory(server);
  if(server)module.exports=api;else root.SagaBully=api;
})(globalThis,function(server){
  'use strict';
  const key=s=>s.series+':G'+Number(s.gym);
  const sources=()=>server?require('./class-ability-source'):globalThis.SagaClassAbilitySource;
  const source=(s,id)=>sources().forNative(s,id,'rival.bully');
  function selected(s,id){
    const phase=s.phaseState?.[key(s)]||s.phaseState?.[s.series+'-G'+s.gym];
    if(phase?.flowState==='endGym')return;
    const mark=source(s,id)?.record?.bully;
    if(mark?.gymKey===key(s))return mark.targetId;
  }
  function blocks(s,actor,owner){
    if(!actor||!owner||actor===owner)return false;
    if(!s.classStateByPlayerId?.[owner]?.bully&&!s.doubleMajor?.byPlayerId?.[owner]?.bully&&server)return false;
    return selected(s,owner)===actor;
  }
  function pending(s){
    if((s.players||[]).length<2)return;
    return s.players.find(p=>{
      const record=source(s,p.id)?.record;
      if(!server&&record&&!record.instanceId)return record.bullyPending===true;
      return record&&record.bully?.gymKey!==key(s);
    })?.id;
  }
  function opening(s){
    return s.openingFlow?.gymKey===key(s)&&s.openingFlow.stage==='gym-start'&&
      (s.phaseState?.[key(s)]?.currentPhase||s.currentPhase)==='start';
  }
  function execute(game,user,c,now){
    const {requestId,playerId,targetId,gymId}=c;
    const fail=(error,status=409)=>({ok:false,error,status});
    if(!user||!require('./trainer-control').openingTrainerIds(game,user).includes(playerId))
      return fail('Only the Rival can choose their opponent.',403);
    if(typeof requestId!=='string'||!requestId.trim()||requestId.length>160)return fail('Invalid request.',400);
    const fingerprint=JSON.stringify(['bully',gymId,playerId,targetId]);
    const prior=game.playerTeamReceipts?.find(r=>r.userId===user&&r.requestId===requestId);
    if(prior)return prior.fingerprint===fingerprint?{ok:true,duplicate:true,game}:fail('Request changed.');
    const s=game.state;
    if(c.expectedVersion!==game.version||!opening(s)||gymId!==key(s)||game.openingFlowLedger?.stage!=='gym-start'||
        game.openingFlowLedger.gymKey!==gymId||pending(s)!==playerId)
      return fail('Refresh the current Gym Start choice.');
    if(require('./provisional-declaration-runtime').blockingActivity(s,require('./interaction-situation-lifecycle').isBlocking))
      return fail('Finish the pending effect first.');
    const target=s.players.find(p=>p.id===targetId&&p.id!==playerId);
    if(!target)return fail('Choose another Trainer.');
    const next=structuredClone(game),owner=source(next.state,playerId);
    const id='bully:'+require('node:crypto').randomUUID();
    const mark={gymKey:gymId,targetId,id};
    const foundation=next.undoFoundation||={decisions:[],requests:[],receipts:[]};
    foundation.decisions.push({id,type:'undoBully',playerId,status:'available',series:s.series,gym:s.gym,
      instanceId:owner.instanceId,kind:owner.kind,prior:owner.record.bully,mark});
    require('./class-presence-counter').write(next.state,playerId,owner.kind,{...owner.record,bully:mark});
    (next.state.log||=[]).unshift({id,action:'class',category:'classes',type:'bully',title:'Bully',playerId,
      playerIds:[playerId,targetId],series:s.series,gym:s.gym,phase:'start',timestamp:now,undoable:true,
      item:s.players.find(p=>p.id===playerId).name+' chose '+target.name+' for Bully.'});
    (next.playerTeamReceipts||=[]).push({userId:user,requestId,fingerprint});
    require('./class-copy-customization').closeWindow(next,playerId,id);
    next.version++;next.updatedAt=now;
    return {ok:true,game:next};
  }
  function reason(game,d){
    const s=game.state,owner=source(s,d.playerId);
    if(!opening(s)||key(s)!==d.mark.gymKey)return 'Bully can only be corrected during Gym Start.';
    if(!owner?.record||owner.instanceId!==d.instanceId||owner.kind!==d.kind||owner.record.bully?.id!==d.id)
      return 'Restore the original Rival assignment first.';
    if(game.undoFoundation.decisions.slice(game.undoFoundation.decisions.findIndex(r=>r.id===d.id)+1).some(r=>r.status==='available'))
      return 'Undo later decisions first.';
    return '';
  }
  function reverse(game,d){
    const owner=source(game.state,d.playerId),record={...owner.record};
    if(d.prior)record.bully=d.prior;else delete record.bully;
    require('./class-presence-counter').write(game.state,d.playerId,d.kind,record);
  }
  return {selected,blocks,pending,opening,execute,reason,reverse};
});

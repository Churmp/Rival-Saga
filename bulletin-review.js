'use strict';
(function(root,factory){
  if(typeof module==='object' && module.exports)module.exports=factory(require('node:crypto'),require('./bulletin-quest-data').bulletinQuestBank,require('./provisional-declaration-runtime'));
  else root.SagaBulletinReview=factory(root.crypto,bulletinQuestBank,root.rivalSagaProvisionalDeclarationRuntime);
})(globalThis,function(crypto,bank,timing){
  const checks={
    'Voice Acting':'The crowd approved the imitation and this Trainer has not used it before.',
    'Artist':'I saw the Trainer draw this Pokémon in MS Paint within 30 seconds.',
    'Ragebait':'The crowd confirmed the named rival’s reaction.',
    'Master Baiter':'The crowd confirmed both named rivals’ reactions.'
  };
  const supported=q=>Object.hasOwn(checks,q.title);
  const rules=Object.fromEntries(Object.keys(checks).map(title=>[title,(_,q)=>q.review?.status==='approved']));
  const current=(s,v)=>v.confirmed && ['active','completed'].includes(v.status) && v.series===s.series && Number(v.gym)===Number(s.gym);
  const own=(s,id)=>(s.pokemonRecords||[]).filter(p=>p.trainerId===id && !p.rental && !p.classLease &&
    !['Released','Removed'].includes(p.status) && (p.rosterType||'Active')==='Active');
  function prior(s,id){
    return (s.bulletinBoardSessions||[]).filter(v=>v.playerId===id&&v.status!=='undone')
      .flatMap(v=>v.quests||[]).filter(q=>q.title==='Voice Acting'&&q.review?.status==='approved').map(q=>q.review);
  }
  function queue(s){
    return (s.bulletinBoardSessions||[]).filter(v=>current(s,v)).flatMap(v=>v.quests
      .filter(q=>supported(q)&&['pending','approved'].includes(q.review?.status)&&q.status!=='expired')
      .map(q=>({playerId:v.playerId,q}))).sort((a,b)=>Number(a.q.paid)-Number(b.q.paid));
  }
  const normalize=text=>text.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
  function apply(s,c,now,actor){
    const player=s.players.find(p=>p.id===c.playerId);
    const visit=s.bulletinBoardSessions?.find(v=>current(s,v)&&v.playerId===c.playerId);
    const q=visit?.quests.find(q=>q.id===c.questId);
    if(!player||!q||!supported(q)||!bank[q.difficulty]?.some(([t,d])=>t===q.title&&d===q.description))
      throw Error('Choose a confirmed quest in the current Gym.');
    if(!Array.isArray(c.values)||c.values.length>3||!c.values.every(x=>typeof x==='string'&&x.length<=160))
      throw Error('Invalid quest submission.');
    const values=c.values.map(x=>x.trim());
    let action;
    if(c.command==='submit-review'){
      if(q.paid||q.status!=='active'||q.review?.status==='pending')throw Error('This quest is already submitted.');
      const review={id:crypto.randomUUID(),status:'pending',submittedAt:now,submittedBy:actor};
      if(['Voice Acting','Artist'].includes(q.title)){
        const pokemon=own(s,player.id).find(p=>p.id===values[0]);
        if(!pokemon||values.length!==(q.title==='Artist'?1:2))throw Error('Choose a Pokémon you own.');
        review.pokemonId=pokemon.id;
        review.subject=pokemon.name;
        if(q.title==='Voice Acting'){
          review.imitation=values[1];
          if(!normalize(review.imitation))throw Error('Briefly describe the imitation.');
          if(prior(s,player.id).some(r=>normalize(r.imitation)===normalize(review.imitation)))
            throw Error('This imitation was already approved earlier in the Saga.');
        }
      }else{
        if(values.length!==(q.title==='Ragebait'?1:2)||new Set(values).size!==values.length||
          values.some(id=>id===player.id||!s.players.some(p=>p.id===id)))throw Error('Choose the required number of different rivals.');
        review.rivals=values;
        review.subject=values.map(id=>s.players.find(p=>p.id===id).name).join(' and ');
      }
      q.review=review;
      action='submitted for host review';
    }else{
      const [decision,submission,note]=values;
      const r=q.review;
      if(c.command!=='review'||!r||r.id!==submission||!['approve','return','revoke'].includes(decision)||values.length<2)
        throw Error('Refresh the current submission.');
      if(decision==='revoke'){
        const payment=s.moneyLedger?.find(l=>l.id===q.ledgerEntryId && l.questId===q.id && l.playerId===player.id);
        if(r.status!=='approved'||!q.paid||!q.automatic||!payment||visit.freeVisitUsedBy||player.balance<payment.amount)
          throw Error('Restore the reward funds and undo any dependent free visit first.');
      }else if(r.status!=='pending'||q.status!=='active'||q.paid)throw Error('That submission is no longer awaiting review.');
      Object.assign(r,{status:decision==='approve'?'approved':'returned',reviewedBy:actor,reviewedAt:now,note:note||''});
      action=decision==='approve'?'approved by host':decision==='revoke'?'approval reversed by host':'returned by host';
    }
    (s.log||=[]).unshift({id:crypto.randomUUID(),timestamp:now,series:s.series,gym:s.gym,phase:timing.phaseFor(s),
      playerId:player.id,player:player.name,action:'phase',category:'action',type:'bulletin-review',questId:q.id,
      submissionId:q.review.id,reviewActor:actor,item:q.title+' · '+action,undoable:false});
  }
  return {checks,rules,supported,current,own,prior,queue,apply};
});

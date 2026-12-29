'use strict';

// Internal owner read model. No dispatch, receipts, client input or save writes.
const authority=require('./room-authority');
const classes=require('./class-ability-source');
const appraisal=require('./class-appraisal');
const presence=require('./class-presence-choice');
const counters=require('./class-presence-counter');
const elite=require('./class-elite-conditioning');
const routes=require('./route-encounter-commands');
const bindings=require('./effect-matrix-bindings');
const manual=require('./class-manual-usage');

function appraise(game,id,source,now,event,options){
  const used=appraisal.usedThisGym(game,id);
  const usage={used,remainingCharges:used?0:1,maximumCharges:1};
  if(used)return {...usage,status:'spent',reason:'Already appraised this Gym.'};
  if(require('./provisional-declaration-runtime').phaseFor(game.state)!=='action')
    return {...usage,status:'waiting',reason:'Available during the Action Phase.'};
  const offer=options.appraisals?options.appraisals.find(row=>row.playerId===id):appraisal.view(game,id,now);
  if(!offer)return {...usage,status:'waiting',reason:'Wait for an open activation window.'};
  if(!offer.records.length)return {...usage,status:'waiting',reason:'No eligible acquisitions this Action Phase.'};
  return {...usage,status:'ready',reason:'Choose a Pokémon to appraise.'};
}

function conditioning(game,id){
  const state=game.state;
  const owned=[...(state.pokemonRecords||[]),...require('./team-rule-context').rentals(state)];
  const bonuses=[];
  for(const p of owned){
    if(p.trainerId!==id)continue;
    const amount=elite.capacity(state,p);
    if(amount>0)bonuses.push({pokemonId:p.id,amount});
  }
  return {status:'passive',reason:'Consecutive Battle Phase appearances increase the EV cap automatically.',bonuses};
}

function untouchable(game,id,source,now,event){
  if(event){
    const current=presence.pendingSource(game,event);
    if(!current)return {status:'blocked',reason:'Refresh the Presence decision.'};
    const scope=event.payload.presencePending.presenceScope;
    const recipient=scope==='inventory'?'your inventory':scope==='roster'?'your Pokémon':'the threatened recipient';
    return {status:'decision',reason:'Choose whether to protect '+recipient+' in the Live Referee.',
      sourceId:current.instanceId,activityId:event.id,remainingCharges:event.payload.presencePending.count};
  }
  const state=game.state,key=state.series+':G'+state.gym;
  const count=counters.offer(state,id)?.count;
  if(count)return {status:'waiting',remainingCharges:count,reason:'The Live Referee will prompt you when protection applies.'};
  if(source.record.presenceExpiredGymKey===key)return {status:'expired',remainingCharges:0,reason:'Presence has expired for this Gym.'};
  if(source.record.presenceGymKey===key){
    const wins=source.record.presencePreviousWins;
    if(Number.isInteger(wins)&&wins<2)return {status:'empty',remainingCharges:0,reason:'No Presence earned this Gym.'};
    return {status:Number.isInteger(wins)?'spent':'empty',remainingCharges:0,reason:'No Presence remaining this Gym.'};
  }
  return {status:'waiting',reason:'Presence has not been awarded for this Gym.'};
}

function quickBall(game,id,source,now,event,{previewOnly}){
  const options=routes.quickBallOptions(game,id,{previewOnly});
  if(!options)return;
  const {tokenIds,error}=options;
  if(previewOnly)return {status:error?'blocked':'choose',reason:error||'Choose encounters to check Quick Ball eligibility.'};
  return {tokenIds,status:error?'blocked':'ready',reason:error||'Choose your release and a rival Route encounter.'};
}

// Keep the detailed picker options on their existing private delivery paths.
// A positive result permits browsing. The declaration validates all costs.
function manualProvider(ability) {
  return (game,id,source,now,event,options)=>{
    const usage=manual.usage(game,id,ability);
    const series=ability==='plasma-grunt.mass-liberation';
    const scrap=ability==='mechanic.scrap-metal';
    if(usage.remainingCharges===0 || (scrap && usage.uses>=2))
      return {...usage,status:'spent',reason:series?'Used this Series.':'Used this Gym.'};
    const timing=require('./provisional-declaration-runtime');
    const phase=timing.phaseFor(game.state);
    let offer;
    if(ability==='rich-kid.loan'||ability==='rich-kid.secret-rental'){
      const waiting=reason=>({...usage,status:'waiting',reason});
      const ready=reason=>({...usage,status:'ready',reason});
      if(timing.blockingActivity(game.state))return waiting('Finish the current interaction first.');
      if(ability==='rich-kid.loan'){
        const loan=options.manualOffers[ability]??require('./class-loan-commands').view(game,id);
        if(loan?.repay)return ready('Choose your repayment in Shops before advancing to the next Gym.');
        if(loan?.borrow){
          const balance=game.state.players.find(p=>p.id===id).balance;
          if(!Number.isSafeInteger(balance)||balance<loan.paydayCost||!Number.isSafeInteger(balance+10000))
            return waiting('Your balance does not allow borrowing right now.');
          return ready('Review the Loan in Actions.');
        }
        const debt=game.state.classLoans?.[id];
        if(debt?.remaining>0)return waiting(debt.lastPaymentGym===game.state.series+':G'+game.state.gym?
          'Payment recorded. Repay again at the end of the next Gym.':'Repay your outstanding Loan at Gym end before borrowing again.');
        return waiting('Borrow during the Action Phase.');
      }
      const rental=options.manualOffers[ability]??require('./secret-rental-commands').view(game,id);
      if(rental?.needsRepair)return rental.repairBlock?waiting(rental.repairBlock):ready('Replace the unpaid rental in Team before Preview.');
      if(!rental?.canSelect)return waiting(rental?.locked?'Team locked. Only a fielded rental is charged at Preview.':'Prepare a rental during Team Building before locking your team.');
      if(rental.inDraft)return waiting('Remove your rental from the draft before changing it.');
      if(!rental.options.some(o=>o.speciesId!==rental.selectedSpecies))
        return waiting(rental.selected?'Rental prepared. Add it to your team to use it.':'No unused Pokémon in your Rental Stable.');
      return ready(rental.selected?'Review other rentals before adding one to your draft.':'Review your Rental Stable and Preview fees.');
    }
    if(ability==='sailor.helping-hand'||ability==='sailor.treasure-island'){
      if(phase!=='action')return {...usage,status:'waiting',reason:'Review during the Action Phase.'};
      if(ability==='sailor.helping-hand'){
        const targets=require('./class-sailor').helpingHand(game,id)?.targets||[];
        if(targets.some(t=>!t.reason))return {...usage,status:'ready',reason:'Choose a Trainer to offer one extra Action.'};
        return {...usage,status:'waiting',reason:targets.some(t=>t.reason==='Awaiting reply')?'Waiting for a reply.':'No eligible recipient right now.'};
      }
      const island=require('./class-sailor-island');
      return {...usage,...island.guidance(game,id)};
    }
    const harvest=ability==='aroma-lady.berry-harvest';
    const garden=ability==='aroma-lady.shared-garden';
    const hazard=ability==='ninja.hazard-pay',sound=ability==='guitarist.sound-ko-silence';
    if(harvest||garden||hazard||sound||ability==='guitarist.encore-training'||ability==='ninja.toxic-cultivation'){
      if((hazard||sound)&&usage.used)return {...usage,status:'spent',reason:hazard?
        'Report confirmed. Hazard Pay settles with Gym payment.':'Report confirmed. Live Referee handles responses and protection.'};
      if(garden&&usage.used)return {...usage,status:'spent',reason:'Shared Garden rewards received this Gym.'};
      if(phase!=='battle-results')return {...usage,status:'waiting',reason:'Review in Battle Results before Gym payment.'};
      if(require('./post-payout-boundary').currentResult(game)?.finalizedAt)
        return {...usage,status:'waiting',reason:'Gym payment is complete.'};
      if(timing.blockingActivity(game.state))return {...usage,status:'waiting',reason:'Finish the current interaction first.'};
      if(hazard||sound){
        const reports=hazard?require('./class-ninja-hazard-pay'):require('./class-sound-ko-report');
        const status=reports.reportStatus(game,id);
        if(status==='pending')return {...usage,status:'waiting',reason:'Report submitted. Awaiting host review.'};
        if(status==='passed')return {...usage,status:'waiting',reason:'You reported no Sound knockouts this Gym.'};
        const view=reports.view(game,options.userId);
        if(!view?.choices.some(row=>row.playerId===id))return {...usage,status:'waiting',reason:hazard?
          'Requires completed Battle records.':'No recorded knockout to report.'};
        if(sound&&require('./class-encore-training').view(game,id))
          return {...usage,status:'waiting',reason:'Review Encore Training first in Live Referee.'};
        if(hazard&&view.reports.some(r=>r.canConfirm))
          return {...usage,status:'waiting',reason:'Review the submitted Hazard Pay report first.'};
        return {...usage,status:'ready',reason:hazard?'Report the highest qualifying status for each opponent or submit an empty report.':
          'Match each Sound move to a credited knockout and submit for host review.'};
      }
      if(harvest||garden){
        const offers=options.manualOffers;
        if(!Object.hasOwn(offers,'aroma'))offers.aroma=require('./class-aroma-rewards').view(game,id);
        const choice=offers.aroma;
        if(choice?.unavailable)return {...usage,status:'blocked',reason:choice.unavailable};
        if(harvest)return choice?.berries.length?
          {...usage,status:'ready',reason:'Choose one Berry and confirm your Battle rewards.'}:
          {...usage,status:'waiting',reason:'No Berry Harvest choice this Gym.'};
        return choice?.rivals.length?
          {...usage,status:'ready',reason:'Choose a Pokémon for each qualifying rival and confirm your Battle rewards.'}:
          {...usage,status:'waiting',reason:'No Shared Garden choices this Gym.'};
      }
      if(ability==='guitarist.encore-training'){
        if(!require('./class-encore-training').view(game,id))
          return {...usage,status:'blocked',reason:'Requires a fielded party member and completed battle records.'};
        return {...usage,status:'ready',reason:'Report a Sound move and confirm a permanent reward, or pass.'};
      }
      const cultivation=require('./class-toxic-cultivation');
      const choice=cultivation.view(game,id);
      if(choice?.unavailable)return {...usage,status:'blocked',reason:choice.unavailable};
      if(choice?.pokemon?.length)return {...usage,status:'ready',reason:'Save an Egg Move before Gym payment. Rewards apply at payment.'};
      return {...usage,status:'waiting',reason:cultivation.choiceFor(game,id)?
        'Egg Move saved. Rewards apply at Gym payment.':'No Egg Move choice needed. Eligible rewards apply at Gym payment.'};
    }else if(['veteran.old-friends','veteran.war-stories','snowboarder-skier.shared-technique'].includes(ability)){
      if(timing.blockingActivity(game.state))return {...usage,status:'waiting',reason:'Finish the current interaction first.'};
      const record=timing.phaseStateRecord(game.state);
      if(ability==='veteran.war-stories'){
        if(phase!=='shop'||record?.flowState!=='endGym')
          return {...usage,status:'waiting',reason:'War Stories opens at Gym end, after Shopping.'};
        offer=require('./class-war-stories').view(game,id);
        if(!offer)return {...usage,status:'blocked',reason:'Best Friend and another eligible roster Pokémon must have battled this Gym.'};
      }else if(ability==='veteran.old-friends'){
        const friends=require('./class-old-friends');
        if(phase!=='battle'||record?.battlePhase?.substep!=='teamPreparation')
          return {...usage,status:'waiting',reason:'Choose a move during Team Building before Team Lock.'};
        offer=friends.view(game,id);
        if(!offer)return {...usage,status:'blocked',reason:'You need an unlocked team with a Pokémon in your current build and a Legacy donor.'};
        if(!friends.canGrant(game,id,offer))return {...usage,status:'blocked',reason:'No Legacy donor has an unused legal move.'};
      }else{
        const technique=require('./class-shared-technique');
        if(!technique.editable(game,id))
          return {...usage,status:'waiting',reason:'Choose donors while your team is open for editing.'};
        offer=technique.view(game,id);
        if(!offer)return {...usage,status:'blocked',reason:'You need an eligible Ice-type donor on your Active Roster.'};
        if(offer.selected.length)return {...usage,status:'ready',reason:'Donors saved. You can change or clear them before locking your team.'};
      }
    }else if(ability==='ranger.seasonal'){
      const ranger=require('./class-seasonal');
      const activeId=game.state.liveTable?.currentPendingEventId;
      const active=activeId&&game.state.interactionEvents?.find(e=>e.id===activeId);
      if(ranger.isRoot(active)&&active.status==='open'&&active.actorPlayerId===id&&
          active.promptPriority?.['event:'+activeId]?.complete&&
          require('./referee-priority').currentInteractionPromptStep(active)?.kind==='event'&&
          ranger.pendingMove(game,id)?.activityId===activeId)
        return {...usage,status:'decision',reason:'Choose a permanent Egg Move for Natural Adaptation in Live Referee.'};
      const status=ranger.view(game,id,{previewOnly:true});
      if(status==='blocked')return {...usage,status,reason:'No eligible Pokémon with an available counterpart.'};
      if(status!=='ready')return {...usage,status:'waiting',reason:'Wait for an open control window in Actions, Team Building or Shopping.'};
      offer=true;
    }else if(ability==='snowboarder-skier.stance-swap'){
      if(!['Skier','Snowboarder'].includes(source.record.stance))
        return {...usage,status:'waiting',reason:'Choose your initial stance first.'};
      const option=require('./class-stance').options(game,id);
      if(option?.ability!=='stance-swap'||option.choiceId)
        return {...usage,status:'waiting',reason:'Wait for an open control window in Actions, Team Building or Shopping.'};
      return {...usage,status:'ready',reason:option.stance+' Stance. Switch to '+option.destination+'.'};
    }else if(ability==='ruin-maniac.workshop'){
      if(timing.blockingActivity(game.state))return {...usage,status:'waiting',reason:'Finish the current interaction first.'};
      offer=require('./class-ruin-shards').workshop(game,id);
      if(!offer)return {...usage,status:'waiting',reason:phase==='shop'&&timing.phaseStateRecord(game.state)?.flowState==='shopping'?
        'You need three available Shards of one color.':'Workshop opens during Shopping.'};
    }else if(ability==='scientist.fusion-lab'){
      offer=require('./class-scientist').labOptions(game,id);
      if(!offer)return {...usage,status:'waiting',reason:'Wait for an open control window in Actions, Team Building or Shopping.'};
      if(!offer.donors.length)return {...usage,status:'blocked',reason:'You need a separate eligible host and donor. Before Shopping, remove the donor from team selections.'};
      if(!offer.affordable)return {...usage,status:'blocked',reason:'You need $'+(offer.cost+offer.paydayCost).toLocaleString('en-US')+' to confirm Fusion.'};
    }else if(ability==='aroma-lady.bitter-fragrance'){
      if(phase!=='battle-results')return {...usage,status:'waiting',reason:'Check Battle Results after the battles finish.'};
      if(timing.blockingActivity(game.state))return {...usage,status:'waiting',reason:'Finish the current interaction first.'};
      offer=require('./class-bitter-fragrance').options(game,id);
      if(!offer)return {...usage,status:'waiting',reason:'No eligible Berry holders from this Battle Phase.'};
      const balance=game.state.players.find(p=>p.id===id)?.balance;
      if(!Number.isSafeInteger(balance)||balance<offer.cost)
        return {...usage,status:'blocked',reason:'You need at least $'+offer.cost.toLocaleString('en-US')+' for the available targets.'};
    }else if(ability==='hiker.rock-slide'||ability==='ruin-maniac.shard-fusion'){
      const slide=ability==='hiker.rock-slide';
      offer=slide?require('./class-rock-slide').view(game,id):require('./class-shard-fusion').view(game,id);
      if(!offer){
        if(timing.blockingActivity(game.state))return {...usage,status:'waiting',reason:'Finish the current interaction first.'};
        if(slide){
          const balance=require('./class-trail-counters').balance(game.state,id,source.instanceId);
          return {...usage,status:'waiting',reason:balance<3?
            'You have '+balance+' of 3 Trail Counters.':'Requires an eligible rival participant before Battle payout.'};
        }
        const payment=require('./class-ruin-shards').fusionPayment(game.state,id,['Blue','Green']);
        return {...usage,status:'waiting',reason:payment?
          'Requires an open control window and an eligible Battle participant.':'You need 2 available Blue and 2 available Green Shards.'};
      }
      if(!offer.targets.some(p=>p.affordable))
        return {...usage,status:'blocked',reason:'You cannot afford the required Payday payment.'};
    }else if(series && phase==='action'){
      offer=require('./class-mass-liberation').view(game,[id]).declarations?.length;
    }else if(scrap){
      offer=require('./class-scrap-metal').offer(game,id);
    }else if(ability==='ninja.venom-seal'){
      offer=require('./class-venom-seal').options(game,id);
    }else if(ability==='hex-maniac.ability-hex'){
      offer=require('./ability-hex-command').offer(game,id);
    }else if(ability.startsWith('juggler.')){
      const choices=options.manualOffers.juggles??=require('./class-juggle').options(game,id);
      offer=choices.find(o=>ability==='juggler.'+o.ability);
    }
    if(offer)return {...usage,status:'ready',reason:scrap && offer.overload?
      'Overload Loop grants a second use.':''};
    if(scrap && usage.used)return {...usage,status:'spent',reason:'Used this Gym.'};
    return {...usage,status:'waiting',reason:'No current offer. Check the timing and requirements above.'};
  };
}

const providers={
  ...Object.fromEntries(manual.abilities.map(id=>['class:'+id,manualProvider(id)])),
  'class:collector.appraise-collection':appraise,
  'class:ace-trainer.untouchable':untouchable,
  'class:ace-trainer.elite-conditioning':conditioning,
  'token:quick-ball-token':quickBall
};

function forOwner(game,userId,playerId,now=new Date().toISOString(),options={}){
  if(!userId||!playerId||!authority.gameplayTrainerIds(game,userId).includes(playerId))return;
  const state=game.state,rows=[];
  const context={...options,userId,manualOffers:{}};
  const pending=(state.interactionEvents||[]).find(e=>e.status==='open'&&e.payload?.presencePending?.playerId===playerId&&e.payload.presencePending.kind!=='save-the-day');
  const sources=classes.sourcesForPlayer(state,playerId),master=classes.master(state,playerId);
  for(const [key,provider] of Object.entries(providers)){
    const event=provider===untouchable?pending:null;
    let source,result;
    try{
      if(key.startsWith('class:')){
        const ability=key.slice(6);
        const name=require('./class-copy-registry')[ability].className;
        const held=sources.find(s=>s.className===name);
        if(held&&ability==='veteran.war-stories')
          result=require('./class-track-a-guidance').setup(game,playerId,held,ability);
        // Only a required repayment or locked rental repair can outlive its Class.
        source=held&&classes.forNative(state,playerId,ability);
        if(!held&&master?.masterAbilityId===ability)source=classes.forAbility(state,playerId,ability);
        // These providers already resolve the exact active Role through
        // forAbility. Keep sibling Class abilities and spent Roles out.
        if(!held&&(ability==='scientist.fusion-lab'||ability==='ranger.seasonal'||ability==='collector.appraise-collection'||ability.startsWith('juggler.'))&&
            sources.some(s=>s.className==='Actor'&&s.record?.actorRoles?.current?.id===ability))
          source=classes.forAbility(state,playerId,ability);
        if(!source?.record&&ability==='rich-kid.loan'&&state.classLoans?.[playerId]?.remaining>0){
          const offer=require('./class-loan-commands').view(game,playerId);
          if(offer?.repay)context.manualOffers[ability]=offer;
        }
        if(!source?.record&&ability==='rich-kid.secret-rental'&&state.secretRentals?.[state.series+':G'+state.gym+':'+playerId]){
          const offer=require('./secret-rental-commands').view(game,playerId);
          if(offer?.needsRepair)context.manualOffers[ability]=offer;
        }
        if(!held&&!source?.masterAbilityId&&!source?.roleId&&!event&&!context.manualOffers[ability])continue;
        if(!event&&!context.manualOffers[ability]&&!source?.record)result={status:'blocked',reason:!held.record?
          'This Class needs recovery.':'This ability is currently suppressed.'};
        source||=held;
      }
      result||=provider(game,playerId,source,now,event,context);
    }catch(error){
      // Do not surface raw provider errors or infer permission from damaged state.
      result={status:'blocked',reason:'Unable to verify this ability. Refresh the game.'};
    }
    if(!result)continue;
    rows.push({key,modes:[...bindings[key].modes],...(source?{sourceId:source.instanceId}:{}),
      ...(source?.roleId?{actorRole:true}:{}),...result,available:['ready','decision'].includes(result.status)});
  }
  return {playerId,version:game.version,rows};
}
module.exports={forOwner};

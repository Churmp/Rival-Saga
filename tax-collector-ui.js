function taxCollectorScreen(){
  const event=SagaTaxCollector.pending(state);
  if(!event&&provisionalDeclarationRuntime.blockingActivity(state))return '';
  const opening=SagaTaxCollector.atOpening(state);
  const ownerId=event?.targetPlayerId||(opening&&SagaTaxCollector.pendingOwner(state));
  if(!ownerId)return '';
  const owner=state.players.find(p=>p.id===ownerId);
  const controls=currentProfileCanControlPlayer(owner);
  const payment=event?.payload.payment||event?.payload.pokemonId;
  const resource=event?.payload.offer?.policyId?'Guardian Angel':'Presence';
  const detail=event?(payment?
    owner.name+' may use '+resource+' to prevent the $750 payment for '+(event.payload.effectName||'this buff')+'.':
    owner.name+' may use '+resource+' to prevent the Tax Collector designation for this Gym.'):
    owner.name+' chooses one rival. The first two effects that give that rival’s own Pokémon permanent buffs each cost $750.';
  const buttons=event?[['Use '+resource,'prevent',event.id],['Pass','allow',event.id]]:
    state.players.filter(p=>p.id!==ownerId).map(p=>[p.name,'pick',p.id]);
  return liveRefereeGameScreenMarkup({situation:'Tax Collector',detail,
    choices:controls?liveRefereeNavActionsMarkup(buttons.map(([label,action,id])=>liveRefereeChoiceButtonMarkup({
      label,attrs:'data-tax-choice="'+action+'" data-tax-target="'+escapeHtml(id)+'" data-tax-player="'+escapeHtml(ownerId)+'"'}))):''});
}

async function actOnTaxCollector(button){
  const {taxChoice:action,taxTarget:targetId,taxPlayer:playerId}=button.dataset;
  if(!currentProfileCanControlPlayer(state.players.find(p=>p.id===playerId)))return;
  const pick=action==='pick',protect=action==='prevent';
  const charges=pick?localPaydayCharges(playerId):[];
  if(charges.length&&!await confirmPaydayCharges(charges))return;
  if(backendSync.enabled&&!tokenScenarioSandboxActive())return sendPerkCommand(pick?'tax-collector-pick':'tax-collector-answer',playerId,{targetId,...(pick?{}:{protect})});
  const id=crypto.randomUUID(),now=new Date().toISOString(),game={state,paydayPaymentReceipts:state.localTaxPaydays};
  try{
    const patch=SagaTaxCollector.mutate(game,g=>pick?SagaTaxCollector.choose(g,playerId,targetId,id,now):
      SagaTaxCollector.answer(g.state,playerId,targetId,protect,now));
    Object.assign(state,game.state);
    if(game.paydayPaymentReceipts)state.localTaxPaydays=game.paydayPaymentReceipts;
    addLogEntry({id,playerId,action:'perk',type:'tax-collector',category:'perks',undoable:true,
      item:pick?'Chose a rival for Tax Collector':protect?'Prevented Tax Collector with Presence':'Allowed Tax Collector to resolve',
      undoData:{actionType:'undoTaxCollector',patch}});
    if(!pick){
      const visit=state.log.find(entry=>!entry.undone&&entry.undoData?.frontierTaxSteps?.some(step=>
        step.patch?.after.charges.slice(step.patch.before.charges.length).some(c=>'response:'+c.id===targetId)));
      if(visit)visit.undoData.frontierTaxSteps.push({answerId:id});
    }
    saveState({immediate:true});render();
  }catch(error){alert(error.message);}
}

'use strict';
const { isDeepStrictEqual: equal } = require('node:util');
const authority = require('./room-authority.js');
const acquisition = require('./perk-acquisition.js');
const battlePerks = require('./perk-battle-choices');
const fail = (status, error) => ({ ok: false, status, error });
const lucky = require('./perk-lucky-break');
function lastDraw(game,rollId,playerId){
  return game.perkCommandReceipts?.findLast(r=>r.luckyDraw && r.selection.rollId===rollId && r.selection.playerId===playerId)?.luckyDraw;
}
function luckyOffers(game,controlled){
  return (game.state.perkSystem?.pendingRolls||[]).filter(r=>!r.claimed && r.luckyBreak?.stage==='comparing' && controlled.includes(r.playerId))
    .map(r=>({rollId:r.rollId,playerId:r.playerId,reroll:lastDraw(game,r.rollId,r.playerId)?.reroll}));
}
function createHandler(engine = acquisition.createEngine()) {
  function execute(game, userId, command, now) {
    if (!userId) return fail(401, 'Sign in to choose a Perk.');
    if (!authority.gameplayTrainerIds(game, userId).includes(command.playerId)) return fail(403, 'You do not control this Trainer.');
    if(command.command==='finish-preview-curses')return require('./perk-preview-curse').finish(game,userId,command,now);
    if(command.command==='emergency-exit')return require('./perk-emergency-exit').execute(game,userId,command,now);
    if(command.command==='iron-barbs')return require('./perk-iron-barbs').execute(game,userId,command,now);
    if(command.command==='lucky-shards')return require('./perk-lucky-shards').execute(game,userId,command,now);
    if(command.command==='lucky-modifier')return require('./perk-lucky-modifier').execute(game,userId,command,now);
    if(command.command==='lucky-find')return require('./perk-lucky-find').execute(game,userId,command,now);
    if(command.command==='dark-sage')return require('./perk-dark-sage').execute(game,userId,command,now);
    const marketActivation = command.command === 'activate-market-unban';
    const marketSettlement = command.command === 'keep-market-unban';
    const battleChoice = command.command === 'choose-battle-perk';
    if (battleChoice && !Object.hasOwn(battlePerks.names, command.perkId)) return fail(400, 'Unknown Battle Perk.');
    const classPerk=command.command==='declare-class-perk';
    if(classPerk){
      const fields=['command','perkId','playerId','expectedVersion','requestId','clientId'];
      if(command.perkId==='imposter'&&typeof command.pass==='boolean')fields.push('pass');
      else if(command.perkId==='promotion'&&typeof command.className==='string'&&command.className&&typeof command.assignmentId==='string')fields.push('assignmentId','className');
      else return fail(400,'Choose Imposter or Promotion.');
      if(Object.keys(command).some(k=>!fields.includes(k)))return fail(400,'Unexpected Class Perk selection.');
    }
    const development=command.command==='declare-development-perk';
    const moveFormat=command.command==='declare-move-format';
    if(moveFormat&&Object.keys(command).some(k=>!['command','playerId','perkId','assignmentId','gymId','expectedVersion','requestId','clientId'].includes(k)))
      return fail(400,'Format Perks do not accept custom targets.');
    const winner=command.command==='winner-reward';
    if(winner&&(typeof command.pass!=='boolean'||Object.keys(command).some(k=>!['command','perkId','step','resultId','pass','playerId','targetPokemonId','selectedStatusId','recipientId','trait','expectedVersion','requestId','clientId'].includes(k))))
      return fail(400,'Choose a winner reward or pass.');
    if(command.command==='choose-retirement')return require('./perk-forced-retirement').choose(game,userId,command,now);
    const retirement=command.command==='declare-retirement';
    if(retirement&&(command.perkId!=='forced-retirement'||Object.keys(command).some(k=>!['command','perkId','playerId','targetPlayerId','pokemonIds','expectedVersion','requestId','clientId'].includes(k))))
      return fail(400,'Choose one rival and the required nominees.');
    const birthright=command.command==='declare-birthright';
    if(birthright&&(command.perkId!=='birthright'||Object.keys(command).some(k=>!['command','perkId','playerId','assignmentId','pokemonId','targetPokemonId','expectedVersion','requestId','clientId'].includes(k))))
      return fail(400,'Choose the Birthright donor and recipient.');
    const inventory=command.command==='declare-inventory-control';
    if(inventory&&command.perkId==='the-greater-reset'&&('targetPlayerId' in command||'inventoryRecordId' in command))
      return fail(400,'The Greater Reset has no individual selections.');
    if(inventory&&Object.keys(command).some(k=>!['command','perkId','playerId','targetPlayerId','inventoryRecordId','expectedVersion','requestId','clientId'].includes(k)))
      return fail(400,'Choose one exact inventory copy.');
    const owned=command.command==='declare-owned-control';
    if(owned&&Object.keys(command).some(k=>!['command','perkId','playerId','targetPokemonId','expectedVersion','requestId','clientId'].includes(k)))
      return fail(400,'Choose one Perk and one owned Pokémon.');
    const declaration=retirement||winner||birthright||inventory||classPerk||owned||moveFormat||development||command.command==='declare-stockpile'||command.command==='declare-team-rocket';
    const tax=['tax-collector-pick','tax-collector-answer'].includes(command.command);
    const luckyOffer=lucky.offerCommands.includes(command.command);
    if(luckyOffer && Object.keys(command).some(k=>!['command','playerId','rollId','perkId','expectedVersion','requestId','clientId'].includes(k)))
      return fail(400,'Only the offer and original Perk may be selected.');
    const finish=command.command==='battle-finish';
    const gambit=command.command==='final-gambit';
    const partyEdit=['pit-stop','instant-fusion'].includes(command.command);
    const teamReveal=['counter-team','minor-inconvenience','answer-minor','threat-assessment'].includes(command.command);
    if (!finish && !gambit && !partyEdit && !teamReveal && !luckyOffer && !tax && !battleChoice && !marketActivation && !marketSettlement && !declaration && !['award-earned', 'manual', 'claim', 'decline','broker-reroll','choose-goated-pokemon','choose-master-ability','choose-scholar-gate','choose-vip-facility','choose-franchise-location','choose-beatdown','choose-badge-bandit'].includes(command.command)) return fail(400, 'Unknown Perk decision.');
    if (command.command === 'manual' && (authority.ownerId(game) !== userId || !(game.state.testingTools?.freeMode || game.state.testingTools?.ignoreTurnOrder))) return fail(403, 'Manual Perk offers require the room owner and Demo Mode.');
    if (typeof command.requestId !== 'string' || !command.requestId || command.requestId.length > 160) return fail(400, 'A Perk request ID is required.');
    const selection = { command: command.command, playerId: command.playerId, rollId: command.rollId || '',
      ...(finish?{gymId:command.gymId,action:command.action,challengeId:command.challengeId||'',targetPlayerId:command.targetPlayerId||'',targetPokemonId:command.targetPokemonId||''}:{}),
      ...(gambit?{gymId:command.gymId,battleId:command.battleId,ownSlot:command.ownSlot,rivalSlot:command.rivalSlot,targetPlayerId:command.targetPlayerId}:{}),
      ...(partyEdit?{gymId:command.gymId,...(command.command==='pit-stop'?
        {slotIndex:command.slotIndex,setIndex:command.setIndex,pokemonId:command.pokemonId,battleId:command.battleId,moves:command.moves}:
        {hostId:command.hostId,donorId:command.donorId,assignmentId:command.assignmentId})}:{}),
      ...(command.command==='counter-team'?{assignmentId:command.assignmentId}:{}),
      ...(teamReveal?{gymId:command.gymId,targetPlayerId:command.targetPlayerId??'',pokemonId:command.pokemonId??'',
        form:command.form??'',slotIndex:command.slotIndex??null,pass:command.pass===true,request:command.request??''}:{}),
      ...(['choose-vip-facility','choose-franchise-location'].includes(command.command)?{assignmentId:command.assignmentId,locationId:command.locationId}:
        command.command==='claim' && ['vip-card','franchise-owner'].includes(command.perkId)?{locationId:command.locationId}:{}),
      ...(command.command==='choose-goated-pokemon'?{assignmentId:command.assignmentId,goatedSpecies:command.goatedSpecies}:
        command.command==='claim'&&command.perkId==='call-of-the-goated'?{goatedSpecies:command.goatedSpecies}:{}),
      ...(command.command==='choose-master-ability'?{assignmentId:command.assignmentId,abilityId:command.abilityId}:
        command.command==='claim'&&command.perkId==='master-class'?{abilityId:command.abilityId}:{}),
      ...(command.command==='choose-scholar-gate'?{assignmentId:command.assignmentId,gateId:command.gateId}:
        command.command==='claim' && command.perkId==='road-scholar'?{gateId:command.gateId}:{}),
      ...(tax?{targetId:command.targetId,...(command.command==='tax-collector-answer'?{protect:command.protect}:{})}:{}),
      ...(marketActivation ? {assignmentId:command.assignmentId,speciesKeys:command.speciesKeys} : {}),
      ...(marketSettlement ? {assignmentId:command.assignmentId,keepKey:command.keepKey} : {}),
      ...(['choose-beatdown','choose-badge-bandit'].includes(command.command)?{targetPlayerId:command.targetPlayerId}:{}),
      ...(battleChoice&&command.perkId==='gimmick-guy'?{assignmentId:command.assignmentId,family:command.family,access:command.access,slotIndex:command.slotIndex}:{}),
      ...(battleChoice ? {pokemonIds:command.pokemonIds,targetPlayerId:command.targetPlayerId || ''} : {}),
      ...(battleChoice && (['adaptable','showboat'].includes(command.perkId) || battlePerks.slotPerks.includes(command.perkId)) ? {slotIndex:command.slotIndex,pokemonIds:command.pokemonIds ?? []} : {}),
      ...(battleChoice && ['limit-testing','power-limiter'].includes(command.perkId) ? {species:command.species} : {}),
      ...(battleChoice && (command.perkId==='fresh-blood'||command.perkId==='rules-lawyer' || Object.hasOwn(battlePerks.specialists,command.perkId)) ? {access:command.access,slotIndex:command.slotIndex} : {}),
      perkId: command.perkId || '', replacementId: command.replacementId || '', ...(classPerk?{assignmentId:command.assignmentId||'',className:command.className||'',pass:command.pass===true}:{}),
      ...(winner?{resultId:command.resultId,step:command.step,pass:command.pass,recipientId:command.recipientId??'',
        trait:command.trait??'',selectedStatusId:command.selectedStatusId??''}:{}),
      ...(birthright?{assignmentId:command.assignmentId,pokemonId:command.pokemonId}:{}),
      ...(inventory&&command.perkId!=='the-greater-reset'?{targetPlayerId:command.targetPlayerId,inventoryRecordId:command.inventoryRecordId}:{}),
      ...(retirement?{targetPlayerId:command.targetPlayerId,pokemonIds:command.pokemonIds}:{}),
      ...(declaration&&!retirement&&!inventory&&!classPerk&&!moveFormat?{targetPokemonId:winner?command.targetPokemonId??'':command.targetPokemonId}:{}),
      ...(development?{trait:command.trait,assignmentId:command.assignmentId||''}:{}),
      ...(moveFormat?{assignmentId:command.assignmentId,gymId:command.gymId}:{}),
      ...(command.command==='declare-stockpile'?{assignmentId:command.assignmentId}:{}) };
    const receipt = (game.perkCommandReceipts || []).find(r => r.userId === userId && r.requestId === command.requestId);
    if (receipt) return equal(receipt.selection, selection)
      ? { ok: true, duplicate: true, game, outcome: receipt.outcome }
      : fail(409, 'This request ID was already used for a different Perk decision.');
    if (command.expectedVersion !== game.version) return fail(409, 'The Saga changed. Reload before choosing a Perk.');
    try {
      if(finish)return require('./perk-battle-finish').execute(game,userId,command,selection,now);
      if(gambit)return require('./perk-final-gambit').execute(game,userId,command,selection,now);
      if(partyEdit)return require('./perk-party-edits').execute(game,userId,command,selection,now);
      if(teamReveal)return require('./perk-team-reveals').execute(game,userId,command,selection,now);
      if(tax){
        if(typeof command.targetId!=='string'||!command.targetId||command.targetId.length>1500)return fail(400,'Invalid Tax Collector target.');
        const rules=require('./perk-tax-collector'),next={...game},id=require('node:crypto').randomUUID();
        const pick=command.command==='tax-collector-pick';
        const patch=rules.mutate(next,g=>pick?rules.choose(g,command.playerId,command.targetId,id,now):
          rules.answer(g.state,command.playerId,command.targetId,command.protect,now));
        const decision={id,type:'undoTaxCollector',playerId:command.playerId,status:'available',patch};
        const blocked=pick&&rules.current(next.state).marks.find(mark=>mark.id===id)?.preventedBy==='Bully';
        const undo=game.undoFoundation||{decisions:[],requests:[],receipts:[]};
        next.undoFoundation={...undo,decisions:[...undo.decisions,decision]};
        next.state.log=[{id,playerId:command.playerId,type:'tax-collector',action:'perk',category:'perks',series:next.state.series,gym:next.state.gym,
          phase:require('./provisional-declaration-runtime').phaseFor(next.state),timestamp:now,
          item:blocked?'Bully prevented Tax Collector.':pick?'Designated '+next.state.players.find(p=>p.id===command.targetId).name+' for Tax Collector':
            command.protect?'Prevented Tax Collector with Presence':'Allowed Tax Collector to resolve',undoable:true,undoData:{actionType:'undoTaxCollector'}},...(next.state.log||[])];
        next.perkCommandReceipts=[...(game.perkCommandReceipts||[]),{userId,requestId:command.requestId,selection,outcome:'chosen',createdAt:now}];
        next.version++;next.updatedAt=now;return {ok:true,game:next,outcome:'chosen'};
      }
      if(battleChoice){
        const rules=battlePerks,s=game.state;
        const menace=command.perkId==='low-tier-menace';
        const testing=command.perkId==='limit-testing';
        const specialist=command.perkId==='gimmick-guy' || Object.hasOwn(rules.specialists,command.perkId);
        const showboat=command.perkId==='showboat';
        const needsFormCheck=command.perkId==='fresh-blood' || showboat || testing || specialist || ['adaptable','rules-lawyer'].includes(command.perkId);
        const teamRules=(needsFormCheck || menace || command.perkId==='power-limiter') && require('./server-team-rules');
        const context=teamRules && teamRules.createValidationContext(s);
        const choiceData=rules.validate(s,command.playerId,selection,require('./completed-battle-targets').archivedPartyLookup(game),
          context && context.battleTierForSpecies,context && context.specialistOptions,showboat && [teamRules.draftNormalizer(context).normalizeTeamBuildSlot,
            context.teambuilderEffectiveSlot,(build,id)=>teamRules.validateTeam(s,id,build,Date.parse(now))]);
        if(needsFormCheck){
          const p=context.findPokemonRecord(selection.pokemonIds[0]),opts=context.controlTokenEffectOptions();
          const draft=s.teambuilder.buildsByPlayerId[command.playerId].find(b=>b.id===s.teambuilder.activeBuildByPlayerId[command.playerId]);
          const species=context.teambuilderSelectedBattleSpecies(draft.slots[selection.slotIndex],p);
          const {banned,restricted}=require('./team-build-validation').battleSpeciesRestrictions(context,p,species,false,
            command.perkId==='rules-lawyer' && choiceData==='restricted-list' ? selection.access : undefined);
          const pokemonRules=context.teambuilderRuleContextForPokemon(p);
          if(banned || (restricted && !pokemonRules.restrictImmune) || pokemonRules.cannotBattle || !teamRules.pokemonAvailableForLock(s,p,opts) ||
            !context.battleFormOptionsForPokemon(p,command.perkId==='rules-lawyer' ? choiceData : undefined).some(f=>f.species===species && f.isLegal))
            throw Error('This Pokémon or battle form is unavailable.');
        }
        if(require('./provisional-declaration-runtime').blockingActivity(s))throw Error('Resolve the pending interaction before choosing a Battle Perk.');
        const id=require('node:crypto').randomUUID();
        const activated=command.perkId==='grudge-match'||Number.isInteger(selection.slotIndex) || selection.pokemonIds.length || Boolean(selection.species);
        const charged=activated ? require('./payday-costs').apply(game,{payerId:command.playerId,sourceEffectId:id,paymentId:'payday:'+id,
          affectedPlayerIds:command.perkId==='grudge-match'?[selection.targetPlayerId]:command.perkId==='power-limiter'?require('./payday-costs').tokenTargets(s,'restrict-token',{targetText:selection.species}):[]},now) : {game};
        const next={...charged.game,state:{...charged.game.state,battlePerkChoices:{...s.battlePerkChoices}}};
        if(command.perkId==='gimmick-guy'){
          next.state.players=s.players.map(p=>p.id===command.playerId?{...p}:p);
          next.state.perkSystem={...s.perkSystem,assignments:(s.perkSystem?.assignments||[]).map(a=>a.id===choiceData.id?{...a}:a)};
        }
        const levelFor=menace && require('./team-set-rules').create(teamRules.createValidationContext(next.state)).teambuilderEffectiveLevelForPokemon;
        rules.record(next.state,command.playerId,selection,id,choiceData,levelFor,now);
        if(command.perkId==='gimmick-guy'&&game.teamConfirmations){
          next.teamConfirmations=structuredClone(game.teamConfirmations);
          require('./team-readiness').reconcile(next);
        }
        const perkRow=rules.choice(next.state,command.playerId,command.perkId);
        if(command.perkId==='power-limiter'&&perkRow.restriction){
          const compensation=require('./class-restriction-compensation').settle(charged.game.state,next.state,
            {id,actorPlayerId:command.playerId},[perkRow.restriction],now);
          if(compensation)perkRow.compensation=compensation;
        }
        const decision={id,type:'undoBattlePerkChoice',playerId:command.playerId,perkId:command.perkId,key:rules.key(s),targetPlayerId:selection.targetPlayerId,status:'available',
          ...(charged.receipt?{directPaydayPaymentIds:[charged.receipt.id]}:{})};
        const foundation=game.undoFoundation || {requests:[],receipts:[]};
        next.undoFoundation={...foundation,decisions:[...(foundation.decisions||[]),decision]};
        const name=rules.names[command.perkId];
        const log={id,playerId:command.playerId,player:s.players.find(p=>p.id===command.playerId).name,series:s.series,gym:s.gym,timestamp:now,type:'battle-perk-choice',category:'perks',action:'perk',
          item:command.perkId==='power-limiter' && activated ? name+' restricted '+choiceData.species+' league-wide.' : activated?name+' selection confirmed.':name+' declined.',undoable:true,undoData:{actionType:decision.type,playerId:command.playerId}};
        if(command.perkId==='fresh-blood')log.item='Fresh Blood announced '+perkRow.pokemonName+' with '+perkRow.move+'.';
        if(command.perkId==='grudge-match')log.item=log.player+' chose '+s.players.find(p=>p.id===selection.targetPlayerId).name+' for Grudge Match.';
        if(showboat)log.item=require('./perk-showboat').summary(perkRow);
        if(perkRow.compensation)log.item+=' '+perkRow.compensation.summary;
        next.state.log=[log,...(s.log||[])];
        next.perkCommandReceipts=[...(game.perkCommandReceipts||[]),{userId,requestId:command.requestId,selection,outcome:'chosen',createdAt:now}];
        next.version++;next.updatedAt=now;return {ok:true,game:next,outcome:'chosen'};
      }
      if (marketActivation || marketSettlement) return require('./perk-market-unban').execute(game,userId,command,selection,now);
      if(command.command==='choose-beatdown')return require('./perk-beatdown').choose(game,userId,command,selection,now);
      if(command.command==='choose-badge-bandit')return require('./perk-badge-bandit').choose(game,userId,command,selection,now);
      if(declaration) {
        const next=structuredClone(game);
        const source=retirement?require('./perk-forced-retirement'):winner?require('./perk-winner'):birthright?require('./perk-birthright'):inventory?require('./perk-inventory-control'):classPerk?require('./perk-class-change'):owned?require('./perk-owned-control'):moveFormat?require('./perk-move-formats'):development?require('./perk-development'):command.command==='declare-stockpile'?require('./perk-smog-stockpile'):require('./perk-team-rocket');
        source.open(next,selection,now);
        (next.perkCommandReceipts ||= []).push({userId,requestId:command.requestId,selection,outcome:'declared',createdAt:now});
        next.version++;next.updatedAt=now;
        return {ok:true,game:next,outcome:'declared'};
      }
      const priorBroker = command.command==='broker-reroll' && (game.perkCommandReceipts || []).findLast(r=>
        r.selection?.rollId===selection.rollId && r.selection.playerId===selection.playerId &&
        r.selection.perkId===selection.perkId && r.outcome==='rerolled');
      const result = engine.transact(game.state, selection, now, priorBroker?.brokerChoice,
        luckyOffer && lastDraw(game,selection.rollId,selection.playerId));
      const next = structuredClone(game);
      next.state = result.state;
      const player = next.state.players.find(p => p.id === command.playerId);
      const roll = next.state.perkSystem.pendingRolls.find(r => r.rollId === command.rollId);
      const chosen = next.state.perkSystem.assignments.find(a => a.id === result.assignmentId);
      const gate=chosen?.roadScholarGateId ? require('./perk-road-scholar').gate(chosen.roadScholarGateId).name : '';
      const master=chosen?.masterClassAbilityId&&require('./class-copy-registry')[chosen.masterClassAbilityId];
      const destination=chosen?.goatedSpecies || (master&&master.className+' · '+master.name) || gate || (chosen?.vipFacilityId && require('./temporary-vending-rules').vipFacilities[chosen.vipFacilityId])
        || (chosen?.franchiseLocationId && require('./perk-franchise-owner').locations[chosen.franchiseLocationId]) || '';
      const descriptions = {
        compared:player.name+' used Lucky Break on one Perk choice.',
        'compared-kept':player.name+' finished comparing Perks with Lucky Break.',
        configured:player.name+' chose '+destination+' for '+chosen?.perkName+'.',
        rerolled: `${player.name} used Perk Broker to reroll one offer choice.`,
        claimed: `${player.name} chose ${chosen?.perkName || 'a Perk'}${destination?' · '+destination:''}.`,
        declined: `${player.name} declined a Perk offer.`,
        refreshed: `${player.name}'s unavailable Perk choices were refreshed.`,
        awarded: `${player.name}'s earned Perk offers were checked.`
      };
      const undoable = ['claimed', 'declined','rerolled','configured','compared','compared-kept'].includes(result.outcome) || (luckyOffer && result.outcome==='refreshed' && roll.luckyBreak?.stage==='spent');
      const entry = { id: require('node:crypto').randomUUID(), playerId: player.id,
        player: player.name, type: `perk-${result.outcome}`, action: 'perk', category: 'perks',
        item: descriptions[result.outcome]+(chosen?.linkedPokemonId&&chosen.status==='removed'?
          ' An active opposing Curse removed the Pokémon and Call Of The Goated.':''), timestamp: now, quantity: result.outcome === 'claimed' ? 1 : 0,
        price: 0, undoable, sourceRollId: roll?.rollId || '', tags: ['perk', result.outcome],
        ...(undoable ? { undoData: { actionType: 'undoPerkDecision', playerId: player.id } } : {}) };
      (next.state.log ||= []).unshift(entry);
      const payment = result.outcome==='rerolled' && require('./payday-costs').commit(next,{payerId:player.id,sourceEffectId:entry.id,paymentId:'payday:'+entry.id},now);
      if (undoable) {
        const decision = require('./perk-undo.js').capture(game,next,entry);
        if(gate)decision.scholarAssignmentId=chosen.id;
        if (payment) decision.directPaydayPaymentIds=[payment.id];
        (next.undoFoundation ||= { decisions: [], requests: [], receipts: [] }).decisions.push(decision);
        if(chosen?.linkedPokemonId)require('./acquisition-history').record(game,next,'perk',decision);
      }
      (next.perkCommandReceipts ||= []).push({ userId, requestId: command.requestId, selection, outcome: result.outcome, createdAt: now,
        ...(result.luckyDraw?{luckyDraw:result.luckyDraw}:{}),
        ...(result.outcome==='rerolled'?{brokerChoice:roll.brokerReplacement.to}:{}) });
      next.version = game.version + 1; next.updatedAt = now;
      return { ok: true, game: next, outcome: result.outcome };
    } catch (error) { return fail(409, error.message); }
  }
  return { execute };
}
module.exports = { luckyOffers, createHandler, ...createHandler() };

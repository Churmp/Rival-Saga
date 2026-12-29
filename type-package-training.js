'use strict';
const {randomUUID} = require('node:crypto');
const {isDeepStrictEqual:equal} = require('node:util');
const packages = require('./class-type-package');
const timing = require('./provisional-declaration-runtime');
const roster = require('./team-rule-context');
const teamRules = require('./server-team-rules');
const {isTypePackageMoveGrant} = require('./team-access-rules');
const effects = require('./token-control-effects');
const shelter = require('./class-shelter-release');
const recovery = require('./perk-vulture');
const storage = require('./class-cold-storage');
const data = require('./pokemon-build-data');
const {legacyCustomAbility} = require('./inheritance-capture');
const sourceType = 'type-package-training';
const undoType = 'undoTypePackageTraining';
const movesByType = new Map();
for (const move of Object.values(data.moves)) {
  if (!movesByType.has(move.type)) movesByType.set(move.type,[]);
  movesByType.get(move.type).push(move.name);
}
for (const names of movesByType.values()) names.sort();

function options(game, playerId, instant = Date.now()) {
  const s = game.state;
  if (timing.phaseFor(s) !== 'action' || !timing.ordinaryRootContext(s,{playerId,serverLockedTeams:game.serverLockedTeams})) return [];
  const sources = require('./class-ability-source').activeSources(s,playerId)
    .filter(row => row.instanceId && packages.hasPackage(row.className));
  if (!sources.length) return [];
  const runtime = teamRules.createAccess(s,instant);
  const ruleOptions = teamRules.ruleOptions(s);
  const seenIds=new Set(),ambiguousIds=new Set();
  for(const p of s.pokemonRecords || []){
    if(seenIds.has(p.id))ambiguousIds.add(p.id);
    seenIds.add(p.id);
  }
  const mons = roster.activeRoster(s,playerId).filter(p => p.id && !ambiguousIds.has(p.id) &&
    !p.rental && !p.reserved && !p.breederStatus?.status && !p.dragonDenStatus?.status && !p.silphCoStatus?.status);
  const history = (game.undoFoundation?.decisions || []).filter(d => d.type === undoType && d.playerId === playerId && d.status !== 'undone');
  return sources.map(source => {
    const [primary,secondary] = packages.packageTypes[source.className];
    const recipients = [], materials = [];
    for (const p of mons) {
      const species = runtime.teambuilderPokemonData(p.currentSpecies || p.name);
      if (!species?.types?.length) continue;
      const name=p.currentSpecies || p.name;
      const row = {id:p.id,name,species:name,nickname:p.nickname || ''};
      recipients.push({...row,price:species.types.includes(primary) ? 5000 : 7500});
      if (!species.types.some(type => type === primary || type === secondary)) continue;
      try { require('./roster-commands').releaseTarget(game,playerId,p.id); }
      catch { continue; }
      const context = roster.pokemonRules(s,p,effects,ruleOptions,instant);
      const inherited = context.effectBuffs.find(b => b.type === 'inheritance');
      const natural = [...(species.abilities || []),...(species.hiddenAbilities || [])];
      const legacy = !inherited && !context.buffsNegated && !context.naturalAbilitiesOnly && legacyCustomAbility(p);
      const known = context.naturalAbilitiesOnly ? natural : [
        ...(inherited?.abilityNames || natural),...runtime.teambuilderGrantedAbilityOptionsForPokemon(p),
        ...(legacy ? [legacy] : []),
        ...context.effectBuffs.filter(b => b.type === 'fusion').flatMap(b => b.abilityNames || [])
      ];
      materials.push({...row,abilities:[...new Set(known)]});
    }
    const listed = packages.abilityChoices(source.className,source.instanceId,history,[]).map(row => row.ability);
    const moves = movesByType.get(primary);
    return {playerId,className:source.className,acquisitionId:source.instanceId,primary,secondary,recipients,materials,listed,moves};
  });
}

function validate(game,c,now) {
  const offer = options(game,c.playerId,now===undefined ? undefined : Date.parse(now)).find(row => row.acquisitionId === c.acquisitionId);
  const recipient = offer?.recipients.find(p => p.id === c.recipientId);
  if (!recipient || !Array.isArray(c.materialIds) || c.materialIds.length !== 2 ||
      new Set([recipient.id,...c.materialIds]).size !== 3) throw Error('Choose a recipient and two different release materials.');
  const materials = c.materialIds.map(id => offer.materials.find(p => p.id === id));
  if (materials.some(p => !p)) throw Error('Choose two legally releasable Pokémon matching either Class type.');
  const player = game.state.players.find(p => p.id === c.playerId);
  if (c.expectedPrice !== undefined && c.expectedPrice !== recipient.price) {
    const nextStep = game.state.liveTable?.currentPendingEventId
      ? 'The host can undo this purchase’s Rescue Shelter entries in reverse order from the Activity Log. The trainer can then submit training again.'
      : 'Review the current price before purchasing.';
    throw Error('The Type Package training price changed to $'+recipient.price.toLocaleString('en-US')+'. '+nextStep);
  }
  if (!Number.isFinite(player.balance) || player.balance < recipient.price) throw Error('Insufficient funds for Type Package training.');
  const eligible = c.source === 'move' ? offer.moves.includes(c.trait) : c.source === 'listed' ? offer.listed.includes(c.trait)
    : c.source === 'donor' && materials.some(p => p.id === c.donorId && p.abilities.includes(c.trait));
  if (!eligible || (c.source !== 'donor' && c.donorId)) throw Error('Choose a trait from its available training source.');
  return {offer,recipient};
}

function proceed(game,c,index,userId,fingerprint,now) {
  const {offer,recipient} = validate(game,c,now);
  const s = game.state, player = s.players.find(p => p.id === c.playerId);
  for (let i=index;i<c.materialIds.length;i++) {
    const material = require('./roster-commands').releaseTarget(game,c.playerId,c.materialIds[i]);
    if (shelter.open(game,c,material,userId,fingerprint,now,{training:{...c,expectedPrice:recipient.price},nextMaterial:i+1,userId,fingerprint})) return;
  }
  const id = randomUUID(), sourceName = offer.className+' Type Package';
  const target = s.pokemonRecords.find(p => p.id === recipient.id);
  const ids = new Set(c.materialIds), donors = s.pokemonRecords.filter(p => ids.has(p.id));
  const before = structuredClone(donors);
  const buff = {id,sourceType,sourceEffectId:id,sourceName,sourcePlayerId:player.id,pokemonRecordId:target.id,
    classInstanceId:c.acquisitionId,duration:'permanent',status:'active',clearable:true,createdAt:now,series:s.series,gym:s.gym,
    label:sourceName+' · '+c.trait,...(c.source === 'move' ? {type:'moveGrant',mode:'specific-moves',moveNames:[c.trait]}
      : {type:'abilityGrant',abilityName:c.trait}),...(c.source === 'donor' ? {donorId:c.donorId} : {})};
  const hadBuffs = Array.isArray(target.effectBuffs);
  (target.effectBuffs ||= []).push(buff);
  const ledger = {id,playerId:player.id,amount:-recipient.price,direction:'spend',sourceType,sourceLabel:sourceName,
    series:s.series,gym:s.gym,phase:'action',timestamp:now,balanceBefore:player.balance,balanceAfter:player.balance-recipient.price};
  player.balance = ledger.balanceAfter;
  (s.moneyLedger ||= []).unshift(ledger);
  for (const donor of donors) {
    effects.releaseExactRosterInstance(s,donor.id,{sourceEffectId:id,releasedAt:now,reason:sourceName});
    if (Object.hasOwn(donor,'rosterStatus')) donor.rosterStatus='released';
  }
  roster.syncOwnershipLists(s,player.id);
  const decision = {id,type:undoType,status:'available',series:s.series,gym:s.gym,playerId:player.id,acquisitionId:c.acquisitionId,
    source:c.source,ability:c.source==='move'?'':c.trait,before,after:structuredClone(donors),recipientId:target.id,hadBuffs,buff:structuredClone(buff),ledger};
  (game.undoFoundation ||= {decisions:[],requests:[],receipts:[]}).decisions.push(decision);
  require('./trainer-coin-progress').captureCustomizationDecision(s,decision,[{pokemonId:target.id,buff}],now);
  const {pokemonLabel}=require('./temporary-action-options');
  const labelFor=id=>pokemonLabel(offer.recipients.find(row=>row.id===id),offer.recipients);
  const learned=c.source==='donor'?c.trait+' from '+labelFor(c.donorId):c.trait;
  (s.log ||= []).unshift({id,type:sourceType,action:'class',category:'classes',playerId:player.id,series:s.series,gym:s.gym,phase:'action',
    timestamp:now,undoable:true,item:sourceName+' trained '+labelFor(recipient.id)+' in '+learned+' for $'+recipient.price+' and released '+c.materialIds.map(labelFor).join(' and ')+'.'});
  decision.taxCollector=require('./perk-tax-collector').collect(game,[{pokemonId:target.id,applicationId:id,effectName:sourceName}],now);
  require('./class-copy-customization').capture(game,[{pokemonId:target.id,buff}],now);
  decision.vultureOffer=recovery.open(game,{id,playerId:player.id,backupSaveOwnerId:player.id},c.materialIds,now);
  storage.attach(game,decision,before,now);
}

function execute(game,userId,input,now) {
  const fail=(error,status=409)=>({ok:false,error,status});
  if (!require('./room-authority').controlledTrainerIds(game,userId).includes(input.playerId)) return fail('Only the controlling trainer can choose training.',403);
  if (typeof input.requestId !== 'string' || !input.requestId.trim() || input.requestId.length>160) return fail('Invalid training request.',400);
  const c=Object.fromEntries(['command','playerId','requestId','acquisitionId','recipientId','materialIds','source','trait','donorId','expectedPrice'].filter(k=>input[k]!==undefined).map(k=>[k,input[k]]));
  const fingerprint=JSON.stringify(c);
  const prior=game.rosterReceipts?.find(r=>r.id===c.requestId && r.userId===userId);
  if(prior)return prior.fingerprint===fingerprint?{ok:true,game,duplicate:true}:fail('Request ID already used.');
  if(game.version!==input.expectedVersion || !timing.ordinaryControlTimingStatus(game.state,{playerId:c.playerId,serverLockedTeams:game.serverLockedTeams}).open)
    return fail('Refresh the Action Phase and finish the pending interaction.');
  try {
    const next=structuredClone(game);
    proceed(next,c,0,userId,fingerprint,now);
    if (!next.rosterReceipts?.some(r=>r.id===c.requestId && r.userId===userId)) (next.rosterReceipts ||= []).push({id:c.requestId,userId,fingerprint});
    next.version=game.version+1;next.updatedAt=now;
    return {ok:true,game:next};
  } catch(error) { return fail(error.message); }
}

function reason(game,d) {
  const s=game.state;
  if(game.painterCopyOffers?.some(o=>o.buffId===d.buff.id&&o.status==='purchased'))
    return 'Undo the purchased Painter copy before undoing training.';
  if(s.series!==d.series || Number(s.gym)!==Number(d.gym) || timing.phaseFor(s)!=='action') return 'Restore the training Action Phase first.';
  // Undoing a later release restores its saved material record, including this grant.
  const usedAsMaterial=game.undoFoundation?.decisions?.some(later =>
    later.type===undoType && later.status!=='undone' && later.before?.some(material =>
      material.id===d.recipientId && material.effectBuffs?.some(buff=>buff.id===d.buff.id)));
  if(usedAsMaterial)return 'Undo the later Type Package training that released this recipient first.';
  if(!equal(s.moneyLedger?.find(r=>r.id===d.id),d.ledger) || s.players.find(p=>p.id===d.playerId)?.balance!==d.ledger.balanceAfter)
    return 'Undo later spending before refunding training.';
  if(roster.findPokemon(s,d.recipientId)?.trainerId!==d.playerId || !equal(roster.findPokemon(s,d.recipientId)?.effectBuffs?.find(b=>b.id===d.id),d.buff) ||
     d.after.some(p=>!equal(roster.findPokemon(s,p.id),p))) return 'Restore the training grant and released Pokémon first.';
  try { recovery.withoutOffer(game,d.vultureOffer); } catch(error) { return error.message; }
  return storage.sourceReason(game,d);
}
function reverse(game,d) {
  if(game.painterCopyOffers)game.painterCopyOffers=game.painterCopyOffers.filter(o=>o.buffId!==d.buff.id);
  if(d.coldStorageAwards?.length)storage.reverseSource(game,d);
  if(d.vultureOffer) Object.assign(game,recovery.withoutOffer(game,d.vultureOffer));
  const s=game.state, target=roster.findPokemon(s,d.recipientId);
  target.effectBuffs=target.effectBuffs.filter(b=>b.id!==d.id);
  if(!d.hadBuffs&&!target.effectBuffs.length)delete target.effectBuffs;
  s.pokemonRecords=s.pokemonRecords.map(p=>d.before.find(row=>row.id===p.id)||p);
  s.players.find(p=>p.id===d.playerId).balance=d.ledger.balanceBefore;
  s.moneyLedger=s.moneyLedger.filter(row=>row.id!==d.id);
  roster.syncOwnershipLists(s,d.playerId);
}
function snapshotConflict(game,incoming) {
  const savedCustomAbilities=new Map((game.state?.pokemonRecords||[]).filter(p=>p.customAbility).map(p=>[p.id,p.customAbility]));
  if((incoming?.pokemonRecords||[]).some(p=>p.customAbility && p.customAbility!==savedCustomAbilities.get(p.id)))
    return 'A roster snapshot cannot assign a custom Ability.';
  const grants=s=>(s?.pokemonRecords||[]).flatMap(p=>(p.effectBuffs||[]).filter(b=>b.sourceType===sourceType ||
    isTypePackageMoveGrant(b)).map(b=>[p.id,b]));
  const ledger=s=>(s?.moneyLedger||[]).filter(row=>row.sourceType===sourceType);
  return equal(grants(game.state),grants(incoming)) && equal(ledger(game.state),ledger(incoming))
    ? '' : 'Type Package grants and payments require the training command.';
}
function view(game,playerId) {
  if (timing.phaseFor(game.state)!=='action' || !timing.ordinaryControlTimingStatus(game.state,{playerId,serverLockedTeams:game.serverLockedTeams}).open) return [];
  return options(game,playerId);
}
module.exports={options,view,validate,proceed,execute,reason,reverse,snapshotConflict};

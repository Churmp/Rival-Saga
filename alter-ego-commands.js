'use strict';
const {randomUUID,randomInt}=require('node:crypto');
const equal=require('node:util').isDeepStrictEqual;
const timing=require('./provisional-declaration-runtime');
const rules=require('./game-corner-rules');
const classes=require('./rebrand-acquisition');
const perks=require('./perk-runtime');
const defs=require('./team-access-context').perkDefinitions;
const casino=require('./casino-regular');
const commands=['alter-ego-start','alter-ego-reveal','alter-ego-claim'];
const titles={'class-overlay':'Class Overlay','perk-overlay':'Perk Overlay','identity-draft':'Identity Draft','double-life':'Double Life',bust:'Bust'};
const random=()=>randomInt(0x100000000)/0x100000000;
const pick=pool=>pool[randomInt(pool.length)];
const availablePerks=s=>defs.filter(d=>!d.offerBanned&&!d.bannedFromOffers&&!perks.ownedForOffer(s,d));
const classPool=s=>classes.unoccupiedClasses(s);
function eligible(s){return classPool(s).length>0&&availablePerks(s,true).length>0;}
function drawPerk(s,temporary,excluded=[]){
  const pool=availablePerks(s,temporary).filter(d=>!excluded.includes(d.id));
  if(!pool.length)return null;
  const tier=perks.offerTier(random()),matching=pool.filter(d=>d.tier===tier);
  const d=pick(matching.length?matching:pool);
  return {kind:'perk',id:d.id,name:d.name,tier:d.tier,description:d.description||''};
}
function drawResult(s,p,result,used={classes:[],perks:[]}){
  const out={result};
  if(['class-overlay','double-life'].includes(result)){
    const pool=classPool(s),remaining=pool.filter(name=>!used.classes.includes(name));
    out.className=pick(remaining.length?remaining:pool);
  }
  if(['perk-overlay','double-life'].includes(result))out.perk=drawPerk(s,true,used.perks)||drawPerk(s,true);
  if(result==='identity-draft'){
    const pool=require('./victory-road-promotion').candidates(s,p.id).map(c=>c.name);
    out.choices=[];
    while(pool.length&&out.choices.length<2){const name=pool.splice(randomInt(pool.length),1)[0];out.choices.push({kind:'class',id:name,name});}
    for(let i=0;i<2;i++){const d=drawPerk(s,false,out.choices.map(c=>c.id));if(d)out.choices.push(d);}
    if(!out.choices.length)throw Error('No eligible Identity Draft choices remain.');
  }
  return out;
}
// Deal all outcomes privately before input. Preserve prior reveals on legacy/replayed
// visits, and exhaust distinct eligible overlays before allowing pool shortfalls.
function dealOutcomes(s,p,replay){
  const used={classes:[],perks:[]};
  const remember=card=>{if(card?.className)used.classes.push(card.className);if(card?.perk?.id)used.perks.push(card.perk.id);};
  Object.values(replay.reveals||{}).forEach(remember);
  return replay.deck.map((type,index)=>{
    if(replay.reveals?.[index])return structuredClone(replay.reveals[index]);
    const card=drawResult(s,p,type,used);remember(card);return card;
  });
}
function cardSummary(card){
  return {result:card.result,...(card.className?{className:card.className}:{}),
    ...(card.perk?{perk:{id:card.perk.id,name:card.perk.name,tier:card.perk.tier}}:{}),
    ...(card.choices?{choices:card.choices.map(({kind,id,name,tier})=>({kind,id,name,...(tier?{tier}:{})}))}:{})};
}
function revealMissedCards(visit,replay){
  const a=visit.alterEgo;
  if(a?.status!=='completed'||!replay.dealt||!Number.isInteger(a.cardIndex))return;
  // An unordered list shows every actual missed face without leaking future
  // deck positions if the host undoes a completed selection.
  a.missedCards=replay.dealt.flatMap((card,index)=>index===a.cardIndex?[]:[cardSummary(replay.reveals?.[index]||card)])
    .sort((left,right)=>left.result.localeCompare(right.result)||JSON.stringify(left).localeCompare(JSON.stringify(right)));
}
function active(game,id){
  const s=game.state,op=timing.actionDecisionContext(s).operation;
  const v=s.actionServiceSessions?.find(v=>v.id===op?.linkedFeatureSessionId&&v.locationId==='gamecorner'&&v.playerId===id&&v.status==='active'&&v.series===s.series&&Number(v.gym)===Number(s.gym));
  if(!v?.serverOwned||op.playerId!==id||timing.phaseFor(s)!=='action')throw Error('An active Game Corner visit is required.');
  return {s,v,op,p:s.players.find(p=>p.id===id)};
}
function grantClass(s,p,v,name,now,d){
  if(!classPool(s).includes(name))throw Error('The saved Class Overlay is no longer eligible.');
  const before=structuredClone(s.doubleMajor??null);
  const record={instanceId:'alter-ego:'+v.id,className:name,assignedAt:now,counters:{},premiumSelectionCharges:0,
    copiedAccess:{sourceEffectId:v.id,sourceType:'alter-ego',series:s.series,gym:Number(s.gym),durationGyms:0,startsCurrentGym:true}};
  const existing=s.doubleMajor||{sourceId:'alter-ego',gymKey:s.series+':G'+s.gym,byPlayerId:{}};
  s.doubleMajor={...existing,byPlayerId:{...existing.byPlayerId,[p.id]:record}};
  d.classPatch={before,after:structuredClone(s.doubleMajor)};
}
function grantPerk(s,p,v,choice,now,d){
  const def=availablePerks(s,true).find(x=>x.id===choice?.id);if(!def)throw Error('The saved Perk Overlay is no longer eligible.');
  const beforeNames=structuredClone(p.perks||[]);
  const a=require('./temporary-vending-perks').grant(s,p.id,def,{id:v.id,series:s.series,gym:s.gym},now);
  Object.assign(a,{alterEgoOverlay:true,sourceType:'alter-ego'});
  d.perkCopy={assignment:structuredClone(a),beforeNames,afterNames:structuredClone(p.perks||[])};
  return a;
}
function apply(game,c,now){
  let {s,v,op,p}=active(game,c.playerId);
  const d={id:randomUUID(),type:'undoAlterEgo',playerId:p.id,sessionId:v.id,series:s.series,gym:s.gym,phaseState:structuredClone(s.phaseState),status:'available',beforeSession:structuredClone(v),ledger:[]};
  const key=JSON.stringify([s.series,Number(s.gym),p.id,op.actionNumber,...require('./modifier-action-rules').freeVisitReplaySuffix(timing.actionGymState(s),p.id,v.actionVisitId)]);
  const replay=(game.alterEgoReplay||={})[key]||=(({}));
  let acquisitionBefore;
  if(c.command==='alter-ego-start'){
    if(!eligible(s))throw Error('Alter Ego needs an eligible Class and Perk pool.');
    const quote=require('./modifier-facilities').cornerPrice(s,v,'alter-ego',p.balance);
    replay.deck||=rules.shuffleAlterEgo(random);replay.reveals||={};
    replay.dealt||=dealOutcomes(s,p,replay);
    d.beforeBalance=p.balance;p.balance-=quote.paid;d.afterBalance=p.balance;v.houseCredit-=quote.credit;v.playedGames.push('alter-ego');
    const payment={id:randomUUID(),playerId:p.id,amount:-quote.paid,direction:'spend',sourceType:'game-corner',sourceLabel:'Alter Ego',actionVisitId:v.actionVisitId,series:s.series,gym:s.gym,phase:'action',timestamp:now,balanceBefore:d.beforeBalance,balanceAfter:p.balance,...quote.evidence};
    (s.moneyLedger||=[]).unshift(payment);d.ledger.push(payment);
    v.purchases.push({name:'Alter Ego',paid:quote.paid,credit:quote.credit,ledgerEntryId:payment.id});
    v.alterEgo={status:'playing',stage:'cards',cardCount:12};
    v.results.push('Alter Ego started.');
  }else if(c.command==='alter-ego-reveal'){
    const a=v.alterEgo;if(a?.stage!=='cards'||a.status!=='playing'||!replay.deck)throw Error('Choose one face-down Alter Ego card.');
    const index=c.casinoChoice?a.cardIndex:c.cardIndex;
    if(!Number.isInteger(index)||index<0||index>=12)throw Error('Choose one of the twelve cards.');
    replay.dealt||=dealOutcomes(s,p,replay);
    const saved=replay.reveals[index]||=structuredClone(replay.dealt[index]);
    a.cardIndex=index;
    if(!casino.review(s,v,c,'Alter Ego: '+titles[saved.result])){
      const result=c.casinoChoice==='reroll'?(saved.replacement||=drawResult(s,p,pick(rules.alterEgoCards))):saved;
      a.result=result.result;a.resultLabel=titles[result.result];
      if(c.casinoChoice==='reroll')a.replacedCard=cardSummary(saved);
      if(result.result==='identity-draft'){
        a.stage='draft';a.choices=structuredClone(result.choices);v.results.push('Alter Ego: Identity Draft revealed.');
      }else if(result.perk?.id===perks.goatedId){
        a.stage='overlay-setup';a.perk=structuredClone(result.perk);
        if(result.className)a.className=result.className;
        v.results.push('Alter Ego: '+a.resultLabel+' — choose your linked Pokémon.');
      }else{
        if(result.className){grantClass(s,p,v,result.className,now,d);a.className=result.className;}
        if(result.perk){grantPerk(s,p,v,result.perk,now,d);a.perk=structuredClone(result.perk);}
        if(result.result==='bust'){
          const token=require('./token-roulette-commands');
          const others=[...(token.pool().length>=5&&require('./token-shop-data').some(t=>/^(ditto)( token)?$/i.test(t.name))?['token-roulette']:[]),...(token.huntEligible(s,p.id)?['legendary-hunt']:[])];
          a.lossCredit=require('./modifier-roulette-commands').lossCredit(game,v,'alter-ego',others,now);
        }
        a.stage='resolved';a.status='completed';
        v.results.push('Alter Ego: '+a.resultLabel+[a.className,a.perk?.name].filter(Boolean).map(x=>' · '+x).join('')+(a.lossCredit?' · +$'+a.lossCredit.toLocaleString('en-US')+' House Credit':''));
      }
    }
  }else if(c.command==='alter-ego-claim'){
    const a=v.alterEgo,choice=a?.choices?.find(x=>x.id===c.choiceId);
    if(a?.status==='playing'&&a.stage==='overlay-setup'){
      if(c.choiceId!==perks.goatedId||a.perk?.id!==c.choiceId||c.replacementId||!c.destinationId)throw Error('Choose an obtainable Pokémon for the temporary Call Of The Goated.');
      acquisitionBefore=structuredClone(game);
      if(a.className)grantClass(s,p,v,a.className,now,d);
      const assignment=grantPerk(s,p,v,a.perk,now,d);
      const pokemon=require('./perk-goated').grant(s,assignment,c.destinationId,now);
      delete d.perkCopy;
      a.linkedPokemonId=pokemon.id;a.goatedSpecies=c.destinationId;a.stage='resolved';a.status='completed';
      v.results.push('Alter Ego: '+a.resultLabel+' — '+c.destinationId+' linked until Gym End.');
      revealMissedCards(v,replay);
      d.perkDecision=require('./perk-undo').capture(acquisitionBefore,game,{id:d.id,playerId:p.id});
    }else{
    if(a?.status!=='playing'||a.stage!=='draft'||!choice)throw Error('Choose one revealed Identity Draft reward.');
    if(choice.kind==='class'){
      if(c.replacementId||c.destinationId)throw Error('A Class choice has no Perk configuration.');
      const before=structuredClone(game);
      require('./class-promotion-reward').apply(before,game,d,choice.id,now);
      ({s,v,p}=active(game,c.playerId));
    }else{
      const def=availablePerks(s).find(x=>x.id===choice.id);if(!def)throw Error('The revealed Perk is no longer eligible.');
      const before=structuredClone(game);
      const engine=require('./perk-acquisition').createEngine();
      const fields=choice.id===perks.goatedId?{goatedSpecies:c.destinationId}:choice.id==='master-class'?{abilityId:c.destinationId}:choice.id==='road-scholar'?{gateId:c.destinationId}:{locationId:c.destinationId};
      const result=engine.claimIdentity(s,p.id,choice.id,v.id,{replacementId:c.replacementId||'',...fields},now);
      game.state=result.state;({s,v,p}=active(game,c.playerId));
      v.alterEgo.claimed=structuredClone(choice);v.alterEgo.stage='resolved';v.alterEgo.status='completed';
      v.results.push('Identity Draft: permanently gained '+choice.name);
      revealMissedCards(v,replay);
      d.perkDecision=require('./perk-undo').capture(before,game,{id:d.id,playerId:p.id,sourceRollId:result.rollId});
      if(result.assignmentId&&game.state.perkSystem.assignments.some(x=>x.id===result.assignmentId&&x.linkedPokemonId))acquisitionBefore=before;
    }
    if(choice.kind==='class'){
      v.alterEgo.claimed=structuredClone(choice);v.alterEgo.stage='resolved';v.alterEgo.status='completed';
      v.results.push('Identity Draft: permanently gained '+choice.name);
    }
    }
  }else throw Error('Unknown Alter Ego command.');
  revealMissedCards(v,replay);
  d.afterSession=structuredClone(v);
  (s.log||=[]).unshift({id:d.id,playerId:p.id,player:p.name,action:'gamecorner',category:'action',type:'alter-ego-command',item:c.command==='alter-ego-start'?'Started Alter Ego':casino.logLabel(v,c,'Alter Ego: '+(v.alterEgo.claimed?.name||v.alterEgo.resultLabel||'Card revealed')),series:s.series,gym:s.gym,phase:'action',timestamp:now,actionServiceSessionId:v.id,actionVisitId:v.actionVisitId,undoable:true,undoData:{actionType:d.type,playerId:p.id}});
  if(acquisitionBefore)require('./acquisition-history').record(acquisitionBefore,game,'perk',d);
  (game.undoFoundation||={decisions:[],requests:[],receipts:[]}).decisions.push(d);
}
function reason(game,d){
  const s=game.state,p=s.players.find(x=>x.id===d.playerId);
  if(!equal(s.actionServiceSessions?.find(v=>v.id===d.sessionId),d.afterSession)||d.afterBalance!==undefined&&p.balance!==d.afterBalance||d.ledger.some(l=>!equal(s.moneyLedger?.find(x=>x.id===l.id),l)))return 'Undo later Game Corner choices or spending first.';
  if(d.classPatch&&!equal(s.doubleMajor,d.classPatch.after))return 'Undo later copied Class changes or ability use first.';
  if(d.perkCopy&&(!equal(s.perkSystem?.assignments?.find(a=>a.id===d.perkCopy.assignment.id),d.perkCopy.assignment)||!equal(p.perks||[],d.perkCopy.afterNames)))return 'Undo later Perk changes first.';
  if(d.promotion)return require('./victory-road-promotion').reason(s,d.promotion);
  if(d.perkDecision)return require('./perk-undo').reason(game,d.perkDecision);
  return '';
}
function reverse(game,d){
  const blocked=reason(game,d);if(blocked)throw Error(blocked);
  if(d.promotion)require('./class-promotion-reward').reverse(game,d);
  if(d.perkDecision)require('./perk-undo').reverse(game,d.perkDecision);
  const s=game.state,p=s.players.find(x=>x.id===d.playerId);
  if(d.classPatch)s.doubleMajor=structuredClone(d.classPatch.before);
  if(d.perkCopy){s.perkSystem.assignments=s.perkSystem.assignments.filter(a=>a.id!==d.perkCopy.assignment.id);p.perks=structuredClone(d.perkCopy.beforeNames);}
  s.actionServiceSessions[s.actionServiceSessions.findIndex(v=>v.id===d.sessionId)]=structuredClone(d.beforeSession);
  if(d.beforeBalance!==undefined)p.balance=d.beforeBalance;
  s.moneyLedger=(s.moneyLedger||[]).filter(l=>!d.ledger.some(x=>x.id===l.id));
}
module.exports={commands,apply,reason,reverse,eligible,availablePerks};

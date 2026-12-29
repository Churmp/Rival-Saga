'use strict';
const {randomUUID,randomInt}=require('node:crypto'),{isDeepStrictEqual:equal}=require('node:util');
const data=require('./legendary-hunt.js'),roulette=require('./token-roulette-commands.js'),timing=require('./provisional-declaration-runtime.js'),forms=require('./team-form-rules.js'),catalog=require('./token-shop-data.js'),identity=require('./pokemon-identity.js');
const sample=(items,count)=>{const p=[...items],out=[];while(p.length&&out.length<count)out.push(structuredClone(p.splice(randomInt(p.length),1)[0]));return out;};
function createHuntPokemon(s,p,offer,id,now){
 const name=offer.name,battleTier=offer.tier.toLowerCase().replaceAll(' ','-'),family=battleTier.replace(/-elite$/,''),label=battleTier.split('-').map(part=>part[0].toUpperCase()+part.slice(1)).join(' ');
 const result={resultId:id,currentRevision:1,revisions:[{revisionNumber:1,speciesId:identity.normalizePokemonApiName(name),displayName:name,battleTier:{id:battleTier,label}}]};
 const pokemon=require('./versions/next-action-phase/implementation/route-pokemon-acquisition').createCanonicalRoutePokemonRecord({players:[p],pokemonRecords:[]},{playerId:p.id,pokemonRecordId:id,seriesId:s.series,routeNumber:Number(s.gym),result,acquisitionId:id,now}).pokemon;
 const rosterCatalog=forms.createCatalog(require('./pokemon-build-data'),{key:identity.teambuilderDataKey,apiName:identity.normalizePokemonApiName,displayName:String});
 return Object.assign(pokemon,{source:'Legendary Hunt',sourceTier:family,acquisitionTier:family,chosenSpriteKey:identity.normalizePokemonApiName(name),spriteUrl:'',
  currentEvolutionStage:rosterCatalog.teambuilderEvolutionStageIndex(name),evolutionLineId:rosterCatalog.teambuilderEvolutionLineId(name),
  seriesEvolutionLockSpeciesId:'',seriesEvolutionLockSpeciesName:'',seriesEvolutionLockSeriesId:'',seriesEvolutionLockCreatedAt:'',facilityStatus:'',unavailableUntil:null,
  routeEncounterMetadata:null,gameCornerMetadata:{tier:family,acquisitionFamily:family,battleTier,battleTierLabel:label,displayName:name},
  acquisitionMetadata:{acquisitionId:id,source:'Legendary Hunt',sourceType:'legendary-hunt'},log:[]});
}
function offers(s,round,playerId){
 if(round===4){const groups=new Map();roulette.huntCandidates(s,playerId).forEach(p=>{if(!groups.has(p.speciesKey))groups.set(p.speciesKey,[]);groups.get(p.speciesKey).push(p);});return sample([...groups.values()],3).map(group=>{const pokemon=sample(group,1)[0];return {label:pokemon.name,pokemon,bonuses:sample(data.bonuses,Math.max(0,3-Math.max(0,pokemon.tierIndex-forms.tierIndex(forms.personalNaturalTier(s,playerId)))))};});}
 return sample(data.pools[round-1],3).map(id=>{const r=data.rewards[id],tokens=r.tokenCap?sample(roulette.pool().filter(t=>Number(t.price)<=r.tokenCap),r.draft?3:1):[];if(r.tokenCap&&tokens.length!==(r.draft?3:1))throw Error('Not enough eligible reward Tokens.');return {id,label:r.label,tokens};});
}
const casino=require('./casino-regular');
function apply(game,c,now){
 const s=game.state,p=s.players.find(p=>p.id===c.playerId),v=s.actionServiceSessions?.find(v=>v.locationId==='gamecorner'&&v.playerId===c.playerId&&v.series===s.series&&Number(v.gym)===Number(s.gym)&&v.status==='active'),op=timing.actionDecisionContext(s).operation;
 if(timing.phaseFor(s)!=='action'||!v||op?.linkedFeatureSessionId!==v.id||op.playerId!==p.id)throw Error('An active Game Corner visit is required.');
 const beforeSession=structuredClone(v),beforePlayer=structuredClone(p),ledger=[],beforePokemon=structuredClone(s.pokemonRecords||[]);let fightingDraw,flockBonus,bonusOffer;
 const key=JSON.stringify([s.series,Number(s.gym),p.id]),replay=(game.huntReplay||={})[key]||={};
 function money(amount,label,payment){const income=require('./cash-income').quote(s,p.id,amount);amount=income.amount;const before=p.balance;p.balance+=amount;const row={...income,id:randomUUID(),playerId:p.id,amount,direction:payment?'spend':'gain',sourceType:'legendary-hunt',sourceLabel:label,actionVisitId:v.actionVisitId,series:s.series,gym:s.gym,phase:'action',timestamp:now,balanceBefore:before,balanceAfter:p.balance,...payment};(s.moneyLedger||=[]).unshift(row);ledger.push(row);return row.id;}
 function inventory(item,type='TOKEN'){if(!item)throw Error('Required reward Token missing.');if(type==='TOKEN'&&roulette.retiredReward(item)){v.hunt.rewards.push({retired:true,catalogId:item.id,name:item.name||item.id});v.results.push('Removed obsolete Token reward; no replacement or refund.');return;}if(type==='TOKEN')item=item.id==='rare-candy'?{id:'rare-candy',name:'Rare Candy'}:roulette.rewardDefinition(item);const record={...structuredClone(item),id:randomUUID(),catalogId:item.id,type,source:'Legendary Hunt',sourceVisitId:v.actionVisitId,acquiredAt:now};(p.inventory||=[]).unshift(record);v.hunt.rewards.push({inventoryId:record.id,name:record.name});}
 function reward(id,pokemon,tokens=[]){const r=data.rewards[id];if(!r)throw Error('Unknown Hunt reward.');
  if(r.cash)v.purchases.push({name:r.label,paid:-r.cash,ledgerEntryId:money(r.cash,r.label)});
  if(r.badges)p.badgePoints=Number(p.badgePoints||0)+r.badges;if(r.actions)v.hunt.bonusActions+=r.actions;
  for(let i=0;i<(r.candies||0);i++)inventory({id:'rare-candy',name:'Rare Candy'});
  if(r.shopCredit)inventory({id:'legendary-hunt-shop-credit',name:'Legendary Hunt Shop Credit',amount:r.shopCredit,series:s.series,gym:Number(s.gym)},'SHOP_CREDIT');
  [...(r.tokens||[]).map(id=>catalog.find(t=>t.id===id)),...tokens].forEach(t=>inventory(t));
  const effect=(type,amount,label)=>{if(!pokemon)throw Error('Choose an owned Pokémon for this reward.');(pokemon.effectBuffs||=[]).push({id:randomUUID(),type,amount,label,status:'active',sourceType:'location',sourceEffectId:v.id,sourceName:'Game Corner',clearable:true,duration:'permanent',series:s.series,gym:s.gym,createdAt:now});};
  if(r.certification)effect('badgeReduction',1,'Battle Certification');if(r.training){effect('levelBonus',2,'Legendary Hunt: +2 Levels');effect('evCapBonus',50,'Legendary Hunt: +50 EV cap');}
  v.results.push('Legendary Hunt: '+r.label+(r.target?' — '+pokemon.name:''));
 }
 if(c.command==='hunt-start'){
  const quote=require('./modifier-facilities').cornerPrice(s,v,'legendary-hunt',p.balance);if(!roulette.huntEligible(s,p.id))throw Error('Legendary Hunt needs three eligible Legendary species and is once per Gym.');
  const ledgerEntryId=money(-quote.paid,'Legendary Hunt',quote.evidence);v.houseCredit-=quote.credit;v.playedGames.push('legendary-hunt');v.purchases.push({name:'Legendary Hunt',paid:quote.paid,credit:quote.credit,ledgerEntryId});v.hunt={status:'playing',round:1,stage:'ready',rolls:[],offers:[],rewards:[],bonusActions:0};v.serverHunt=true;v.results.push('Legendary Hunt started · once per Gym');
 }else{
  const h=v.hunt;if(!h||h.status!=='playing')throw Error('Legendary Hunt is not active.');
  if(c.command==='hunt-roll'){
   if(h.stage!=='ready'||!data.rounds[h.round-1])throw Error('Choose from your revealed offers first.');
   if(!replay[h.round]){const choices=offers(s,h.round,p.id);if(choices.length!==3)throw Error('Three legal rewards are required.');replay[h.round]={offers:choices,roll:randomInt(0x1000000)/0x1000000};}
   const saved=replay[h.round],chance=data.rounds[h.round-1].chance;
   if(!casino.review(s,v,c,'Legendary Hunt · Round '+h.round+' · '+(saved.roll<chance?'Success':'Failure'))){
     const roll=c.casinoChoice==='reroll' ? (saved.replacement ??= randomInt(0x1000000)/0x1000000) : saved.roll;
     const success=roll<chance;
     h.rolls.push({round:h.round,roll,success});
     if(success){h.offers=structuredClone(saved.offers);h.stage='choice';v.results.push('Legendary Hunt: cleared Round '+h.round);}else{h.status='failed';h.offers=[];h.lossCredit=require('./modifier-roulette-commands').lossCredit(game,v,'legendary-hunt',roulette.pool().length>=5&&catalog.some(t=>/^(ditto)( token)?$/i.test(t.name))?['token-roulette']:[],now);v.results.push('Legendary Hunt: failed Round '+h.round+(h.lossCredit?' · +$'+h.lossCredit.toLocaleString('en-US')+' House Credit':' · no eligible unplayed game remains'));}
   }
  }else if(c.command==='hunt-continue'){
   if(h.stage!=='choice'||h.round>=4)throw Error('This Hunt cannot advance.');h.offers=[];h.round++;h.stage='ready';
  }else if(c.command==='hunt-claim'){
   if(h.stage!=='choice'||!Number.isInteger(c.offerIndex)||!h.offers[c.offerIndex])throw Error('Choose a revealed Hunt reward.');
   const offer=h.offers[c.offerIndex],r=data.rewards[offer.id];let pokemon=(s.pokemonRecords||[]).find(x=>x.id===c.pokemonId&&x.trainerId===p.id&&(x.rosterType||'Active')==='Active'&&!['Released','Removed'].includes(x.status));
   if(c.useFlockBonus&&!offer.pokemon)throw Error('Flock Bonus requires a Pokémon package.');
   if(offer.pokemon){
    require('./pokemon-acquisition-rules.js').assertObtainable(offer.pokemon.name,offer.pokemon.key);
    if(!roulette.huntCandidates(s,p.id).some(x=>x.key===offer.pokemon.key))throw Error('That Legendary is no longer eligible. Choose another package.');
    const name=offer.pokemon.name,id=randomUUID();pokemon=createHuntPokemon(s,p,offer.pokemon,id,now);
    (s.pokemonRecords||=[]).unshift(pokemon);
    const bounty=require('./modifier-acquisition-rewards').award(s,p,pokemon,id,now);ledger.push(...bounty);
    offer.bonuses.forEach(id=>reward(id,pokemon));h.rewards.push({pokemonId:id,name});v.results.push('Legendary Hunt: acquired '+name);
    const flockSourceKey=['legendary-hunt',key,offer.pokemon.key];
    ({fightingDraw,flockBonus,offer:bonusOffer}=require('./class-bonus-choice').start(game,pokemon,{
      sourceKey:JSON.stringify(flockSourceKey),flockSourceKey,sourceId:id,now,useFlockBonus:c.useFlockBonus}));
    if(flockBonus){
     ledger.push(...flockBonus.payments);v.results.push('Flock Bonus: '+flockBonus.pokemon.name);
    }
    if(fightingDraw){ledger.push(...fightingDraw.payments);v.results.push('Fighting Draw: '+fightingDraw.pokemon.name);}
 require('./team-rule-context.js').syncOwnershipLists(s,p.id);
   }else{
    if(!r||(r.target&&!pokemon))throw Error('Choose an owned Pokémon for this reward.');if(r.draft&&(!Number.isInteger(c.tokenIndex)||!offer.tokens?.[c.tokenIndex]))throw Error('Choose a revealed Token.');reward(offer.id,pokemon,r.draft?[offer.tokens[c.tokenIndex]]:offer.tokens||[]);
   }
   h.claimed=structuredClone(offer);if(c.useFlockBonus)h.claimed.flockBonus=true;h.status='completed';
  }else throw Error('Unknown Hunt command.');
 }
 const changed=(s.pokemonRecords||[]).filter(x=>!equal(beforePokemon.find(b=>b.id===x.id),x)).map(x=>({id:x.id,index:beforePokemon.findIndex(b=>b.id===x.id),before:beforePokemon.find(b=>b.id===x.id)||null,after:structuredClone(x)}));
 const id=randomUUID();(s.log||=[]).unshift({id,playerId:p.id,player:p.name,action:'gamecorner',category:'action',type:'legendary-hunt-command',item:c.command==='hunt-claim'?'Claimed '+v.hunt.claimed.label+(flockBonus?' · Flock Bonus: '+flockBonus.pokemon.name:'')+(fightingDraw?' · Fighting Draw: '+fightingDraw.pokemon.name:''):c.command==='hunt-roll'?casino.logLabel(v,c,v.results.at(-1)):c.command==='hunt-continue'?'Continued Legendary Hunt':'Started Legendary Hunt',series:s.series,gym:s.gym,phase:'action',timestamp:now,actionServiceSessionId:v.id,actionVisitId:v.actionVisitId,undoable:true,undoData:{actionType:'undoLegendaryHunt',playerId:p.id}});
 (game.undoFoundation||={decisions:[],requests:[],receipts:[]}).decisions.push({id,type:'undoLegendaryHunt',playerId:p.id,sessionId:v.id,series:s.series,gym:s.gym,phaseState:structuredClone(s.phaseState),status:'available',beforeSession,afterSession:structuredClone(v),beforePlayer,afterPlayer:structuredClone(p),changed,ledger,...(flockBonus?{flockBonus}:{}),...(fightingDraw?{fightingDraw}:{})});
 if(bonusOffer)require('./class-bonus-choice').attach(game,game.undoFoundation.decisions.at(-1),bonusOffer,now);
 if(c.command==='hunt-claim'&&!v.hunt.claimed.pokemon){
  const prize=data.rewards[v.hunt.claimed.id];
  if(prize.training||prize.certification){
   const buff=s.pokemonRecords.find(row=>row.id===c.pokemonId).effectBuffs.at(-1);
   const grant={buff,playerId:p.id,pokemonId:c.pokemonId,applicationId:id,effectName:prize.training?'Training Prize':'Battle Certification'};
   const patch=require('./perk-tax-collector').collect(game,[grant],now);
   if(patch)game.undoFoundation.decisions.at(-1).taxCollector=patch;
  }
 }
}
function reason(game,d){const s=game.state;
 const blocked=require('./class-flock-bonus').reason(game,d.flockBonus);if(blocked)return blocked;
 const created=d.changed.filter(x=>!x.before).map(x=>x.id);
 if(created.some(id=>[s.teambuilder,s.battleTeams,s.previousBattleTeams,game.serverLockedTeams].some(v=>require('./team-rule-context').selectionReferencesPokemon(v,id))))return 'Remove the acquired Pokémon from team selections before undoing this Hunt reward.';
 return !equal(s.actionServiceSessions?.find(v=>v.id===d.sessionId),d.afterSession)||!equal(s.players.find(p=>p.id===d.playerId),d.afterPlayer)||d.changed.some(x=>!equal(s.pokemonRecords?.find(p=>p.id===x.id),x.after))||d.ledger.some(l=>!equal(s.moneyLedger?.find(v=>v.id===l.id),l))?'Undo later Hunt, roster or economy changes first.':'';}
function reverse(game,d){const s=game.state;if(d.flockBonus)delete game.flockBonusUses[d.flockBonus.useKey];s.actionServiceSessions[s.actionServiceSessions.findIndex(v=>v.id===d.sessionId)]=structuredClone(d.beforeSession);s.players[s.players.findIndex(p=>p.id===d.playerId)]=structuredClone(d.beforePlayer);for(const x of d.changed){s.pokemonRecords=s.pokemonRecords.filter(p=>p.id!==x.id);if(x.before)s.pokemonRecords.splice(Math.max(0,x.index),0,structuredClone(x.before));}s.moneyLedger=(s.moneyLedger||[]).filter(l=>!d.ledger.some(v=>v.id===l.id));}
module.exports={apply,reason,reverse,offers};


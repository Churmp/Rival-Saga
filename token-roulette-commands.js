'use strict';
const {randomUUID,randomInt}=require('node:crypto'),{isDeepStrictEqual:equal}=require('node:util');
const catalog=require('./token-shop-data.js'),timing=require('./provisional-declaration-runtime.js');
function pool(){return catalog.filter(t=>!t.retired&&!t.disabled&&Number(t.price)>0&&!/field|gamecorner|game corner|ticket/i.test(String(t.tokenType||t.category||'')));}
function retiredReward(saved){return Boolean(saved?.id && (catalog.some(t=>t.id===saved.id&&t.retired)
 || require('./token-notion-catalog').exclusions.some(t=>t.id===saved.id&&/retired/i.test(t.status))));}
function rewardDefinition(saved){
 const current=pool().find(t=>t.id===saved?.id)||(saved?.id==='ditto-token'?catalog.find(t=>t.id==='ditto-token'&&!t.retired&&!t.disabled):null);
 if(!current)throw Error('This saved Token reward is no longer in the current catalog. Host review is required.');
 return current;
}
function sample(items,count){const p=[...items],r=[];while(p.length&&r.length<count)r.push(structuredClone(p.splice(randomInt(p.length),1)[0]));return r;}
function huntCandidates(s,playerId){
 const forms=require('./team-form-rules.js'),identity=require('./pokemon-identity.js'),context=require('./team-rule-context.js'),effects=require('./token-control-effects.js'),data=require('./pokemon-build-data.js');
 const seriesOrder=['Kanto','Johto','Hoenn','Sinnoh','Unova','Kalos','Alola','Galar','Paldea'],options={state:s,series:s.series,gym:Number(s.gym),phase:'action',seriesOrder,keyForSpecies:identity.pokemonRuleKey};
 const map=forms.buildTierMap({...require('./pokemon-balance-tiers.js'),overrides:s.pokemonTierOverrides||{},key:identity.getPokemonIndexKey,normalizeName:identity.normalizePokemonName,displayName:v=>String(v)}),minimum=forms.tierIndex(forms.personalNaturalTier(s,playerId)),ids=[];
 for(const [key,entry] of Object.entries(map)){const pokemon=data.pokemon?.[key]||data.pokemon?.[identity.normalizePokemonApiName(entry.displayName)],species=data.species?.[pokemon?.speciesKey||pokemon?.dex],name=entry.displayName||pokemon?.displayName;
  if(require('./pokemon-acquisition-rules.js').isBattleOnly(name))continue;
  if(species?.isLegendary&&name&&forms.tierIndex(entry.balanceTier)>=minimum&&context.globalRule(s,name,identity,seriesOrder)?.status!=='Banned'&&!context.activeStatuses(s,{pokemonNameKey:identity.pokemonRuleKey(name),type:'ban'},effects,options).length)ids.push({key,name,tier:entry.balanceTier,tierIndex:forms.tierIndex(entry.balanceTier),speciesKey:pokemon.speciesKey});
 }return ids;
}
function huntEligible(s,playerId){return !s.actionServiceSessions?.some(v=>v.locationId==='gamecorner'&&v.playerId===playerId&&v.series===s.series&&Number(v.gym)===Number(s.gym)&&v.hunt)&&new Set(huntCandidates(s,playerId).map(p=>p.speciesKey)).size>=3;}
const casino=require('./casino-regular');
function drawSpin(spaces){
 const index=randomInt(spaces.length),space=spaces[index];
 return {index,...(['draft','vault'].includes(space.type)?{options:sample(pool(),space.type==='vault'?5:3)}:{})};
}
function apply(game,c,now){
 const s=game.state,p=s.players.find(p=>p.id===c.playerId),v=s.actionServiceSessions?.find(v=>v.locationId==='gamecorner'&&v.playerId===c.playerId&&v.series===s.series&&Number(v.gym)===Number(s.gym)&&v.status==='active'),op=timing.actionDecisionContext(s).operation;
 if(timing.phaseFor(s)!=='action'||!v||op?.linkedFeatureSessionId!==v.id||op.playerId!==p.id)throw Error('An active Game Corner visit is required.');
 const beforeSession=structuredClone(v),beforePlayer={balance:p.balance,inventory:structuredClone(p.inventory||[])},ledger=[];
 const freeVisit=require('./modifier-action-rules').freeVisitReplaySuffix(timing.actionGymState(s),p.id,v.actionVisitId);
 const replayKey=JSON.stringify([s.series,Number(s.gym),p.id,op.actionNumber,...freeVisit]);const replay=(game.rouletteReplay||={})[replayKey]||=(({}));
 const award=saved=>{if(retiredReward(saved)){v.roulette.rewards.push({retired:true,catalogId:saved.id,name:saved.name||saved.id});v.results.push('Removed obsolete Token reward; no replacement or refund.');return;}const t=rewardDefinition(saved),item={...structuredClone(t),id:randomUUID(),catalogId:t.id,type:'TOKEN',source:'Token Roulette',sourceVisitId:v.actionVisitId,acquiredAt:now};(p.inventory||=[]).unshift(item);v.roulette.rewards.push({inventoryId:item.id,name:item.name});v.results.push('Token Roulette: '+item.name);};
 if(c.command==='roulette-start'){
  const quote=require('./modifier-facilities').cornerPrice(s,v,'token-roulette',p.balance);
  const tokens=pool(),ditto=catalog.find(t=>/^(ditto)( token)?$/i.test(t.name));if(tokens.length<5||!ditto)throw Error('Token Roulette needs its eligible pool and Ditto.');
  const before=p.balance;p.balance-=quote.paid;v.houseCredit-=quote.credit;v.playedGames.push('token-roulette');
  const row={id:randomUUID(),playerId:p.id,amount:-quote.paid,direction:'spend',sourceType:'game-corner',sourceLabel:'Token Roulette',actionVisitId:v.actionVisitId,series:s.series,gym:s.gym,phase:'action',timestamp:now,balanceBefore:before,balanceAfter:p.balance,...quote.evidence};(s.moneyLedger||=[]).unshift(row);ledger.push(row);
  v.purchases.push({name:'Token Roulette',paid:quote.paid,credit:quote.credit,ledgerEntryId:row.id});
  replay.spaces||=[...sample(tokens,4).map(token=>({type:'token',token,label:token.name})),{type:'draft',label:'Token Draft'},{type:'double',label:'Double Draw'},{type:'triple',label:'Triple Draw'},{type:'token',token:structuredClone(ditto),label:'Ditto Token'},{type:'vault',label:'Token Vault'},...Array.from({length:3},()=>({type:'bust',label:'Bust'}))];
  v.roulette={status:'playing',remainingSpins:1,rewards:[],spins:[],spaces:structuredClone(replay.spaces)};v.serverRoulette=true;
  v.results.push('Token Roulette started · $'+quote.paid+' cash, $'+quote.credit+' House Credit');
 }else{
  const r=v.roulette;if(!r||r.status!=='playing')throw Error('Token Roulette is not active.');
  if(c.command==='roulette-spin'){
   if(r.remainingSpins<1||v.pending)throw Error('Finish the pending choice before spinning.');
   replay.spins||=[];const n=r.spins.length;
   const original=replay.spins[n] ||= drawSpin(r.spaces);
   if(!casino.review(s,v,c,'Token Roulette · '+r.spaces[original.index].label)){
     const saved=c.casinoChoice==='reroll' ? (original.replacement ||= drawSpin(r.spaces)) : original;
     const space=r.spaces[saved.index];r.remainingSpins--;r.spins.push({index:saved.index,label:space.label,at:now});
     if(space.type==='token')award(space.token);if(space.type==='double')r.remainingSpins+=2;if(space.type==='triple')r.remainingSpins+=3;
     if(['draft','vault'].includes(space.type))v.pending={type:'roulette-choice',count:space.type==='vault'?2:1,options:structuredClone(saved.options)};
   }
  }else if(c.command==='roulette-choice'){
   if(v.pending?.type!=='roulette-choice'||!Array.isArray(c.indices)||c.indices.length!==v.pending.count||new Set(c.indices).size!==c.indices.length||c.indices.some(i=>!Number.isInteger(i)||!v.pending.options[i]))throw Error('Choose the required distinct Token rewards.');
   c.indices.forEach(i=>award(v.pending.options[i]));v.pending=null;
  }else throw Error('Unknown Roulette command.');
  if(r.remainingSpins===0&&!v.pending){r.status='completed';r.completeLoss=!r.rewards.length;if(r.completeLoss){const credit=require('./modifier-roulette-commands').lossCredit(game,v,'token-roulette',huntEligible(s,p.id)?['legendary-hunt']:[],now);v.results.push('Token Roulette: complete loss'+(credit?' · +$'+credit.toLocaleString('en-US')+' House Credit for another unplayed game':' · no eligible unplayed game remains'));}}
 }
 const id=randomUUID();(s.log||=[]).unshift({id,playerId:p.id,player:p.name,action:'gamecorner',category:'action',type:'token-roulette-command',item:c.command==='roulette-start'?'Started Token Roulette':c.command==='roulette-spin'?casino.logLabel(v,c,'Token Roulette: '+v.roulette.spins.at(-1)?.label):'Claimed Roulette Tokens',series:s.series,gym:s.gym,phase:'action',timestamp:now,actionServiceSessionId:v.id,actionVisitId:v.actionVisitId,undoable:true,undoData:{actionType:'undoTokenRoulette',playerId:p.id}});
 (game.undoFoundation||={decisions:[],requests:[],receipts:[]}).decisions.push({id,type:'undoTokenRoulette',playerId:p.id,sessionId:v.id,series:s.series,gym:s.gym,phaseState:structuredClone(s.phaseState),status:'available',beforeSession,afterSession:structuredClone(v),beforePlayer,afterPlayer:{balance:p.balance,inventory:structuredClone(p.inventory||[])},ledger});
}
function reason(game,d){const s=game.state,p=s.players.find(p=>p.id===d.playerId);return !equal(s.actionServiceSessions?.find(v=>v.id===d.sessionId),d.afterSession)||!equal({balance:p?.balance,inventory:p?.inventory||[]},d.afterPlayer)||d.ledger.some(l=>!equal(s.moneyLedger?.find(v=>v.id===l.id),l))?'Undo later Game Corner, balance or inventory changes first.':'';}
function reverse(game,d){const s=game.state,p=s.players.find(p=>p.id===d.playerId);s.actionServiceSessions[s.actionServiceSessions.findIndex(v=>v.id===d.sessionId)]=structuredClone(d.beforeSession);Object.assign(p,structuredClone(d.beforePlayer));s.moneyLedger=(s.moneyLedger||[]).filter(l=>!d.ledger.some(v=>v.id===l.id));}
module.exports={apply,reason,reverse,huntEligible,huntCandidates,pool,rewardDefinition,retiredReward};


'use strict';
const {randomUUID}=require('node:crypto');
const {isDeepStrictEqual:equal}=require('node:util');
const context=require('./team-rule-context.js'),effects=require('./token-control-effects.js'),identity=require('./pokemon-identity.js');
const seriesOrder=['Kanto','Johto','Hoenn','Sinnoh','Unova','Kalos','Alola','Galar','Paldea'];
function targets(state,player,type){
  const options={state,series:state.series,gym:Number(state.gym),phase:'action',seriesOrder,keyForSpecies:identity.pokemonRuleKey};
  const owned=(state.pokemonRecords || []).filter(p=>p.trainerId===player.id&&!['Released','Removed'].includes(p.status));
  const statuses=new Map(context.activeStatuses(state,{targetPlayerId:player.id},effects,options).map(s=>[s.id,s]));
  owned.forEach(p=>context.pokemonStatuses(state,p.id,effects,options).forEach(s=>statuses.set(s.id,s)));
  const result=[];const pattern=type==='curse'?/curse|cursed/i:/restrict|restricted/i;
  statuses.forEach(s=>{if(type==='curse'?!s.isCurse:s.type!=='restrict')return;
    const retained=effects.curseRemovalRetainedIds(state,s);if(retained.length&&owned.filter(p=>effects.statusAffectsPokemon(s,p,options)).every(p=>retained.includes(p.id)))return;
    const pokemon=s.targetPokemonId ? owned.find(p=>p.id===s.targetPokemonId) : owned.find(p=>identity.pokemonRuleKey(p.name)===(s.targetPokemonNameKey||identity.pokemonRuleKey(s.targetPokemonName)));
    result.push({id:'lingering::'+s.id,path:['lingeringStatuses',(state.lingeringStatuses || []).indexOf(s),'status'],value:'removed',retained,name:pokemon?.name||s.targetPokemonName||'',label:s.label||s.type||'Curse'});
  });
  (player.nerfs||[]).forEach((text,index)=>{if(pattern.test(String(text)))result.push({id:'player::'+index,path:['players',state.players.indexOf(player),'nerfs'],index,label:String(text)});});
  owned.forEach(p=>{
    if(type==='curse'&&effects.riskContractActive(state,'devil-s-contract',p.id))return;
    const rule=context.globalRule(state,p.name,identity,seriesOrder);
    if(type==='restrict'&&rule?.status==='Restricted')result.push({id:'global-rule::'+identity.pokemonRuleKey(p.name),name:p.name,label:p.name+': Restricted',global:true});
    (p.nerfs||[]).forEach((text,index)=>{if(pattern.test(String(text)))result.push({id:'pokemon::'+p.id+'::'+index,path:['pokemonRecords',state.pokemonRecords.indexOf(p),'nerfs'],index,name:p.name,label:p.name+': '+text});});
    if(pattern.test(String(p.ruleStatus||'')))result.push({id:'pokemon-rule::'+p.id,path:['pokemonRecords',state.pokemonRecords.indexOf(p),'ruleStatus'],value:'Normal',name:p.name,label:p.name+': '+p.ruleStatus});
  });
  return result;
}
const at=(s,path)=>path.reduce((v,k)=>v?.[k],s);
function write(s,path,value){const parent=at(s,path.slice(0,-1)),key=path.at(-1);if(value===undefined)delete parent[key];else parent[key]=structuredClone(value);}
function treat(game,player,session,c,now){
  const s=game.state,type=c.treatmentType;
  if(!['curse','restrict'].includes(type)||typeof c.targetId!=='string'||c.targetId.length>200)throw Error('Invalid treatment selection.');
  const target=targets(s,player,type).find(t=>t.id===c.targetId);
  if(!target)throw Error('That treatment target is no longer available.');
  const savedCount=Number(session.freeTreatmentCount??((session.freeTreatmentUsed||session.freeCurseCleanseUsed)?1:0)),freeLimit=Number(session.freeTreatmentLimit||1);
  const free=session.centerPlatinum||(session.fullService?!(session.freeTreatmentTypes||[]).includes(type):savedCount<freeLimit);
  const credit=Number(session.centerCredit||0),cost=free?0:Number(session.paidTreatmentPrice||2000);
  if(!Number.isFinite(credit)||credit<0||!Number.isFinite(player.balance))throw Error('Invalid Center credit or balance.');
  const discount=Math.min(cost,credit),price=require('./modifier-economy').actionPrice(s,cost-discount),paid=price.finalPrice;
  if(player.balance<paid)throw Error('Insufficient funds for treatment.');
  const patches=[];
  function change(path,value){patches.push({path,entityId:Array.isArray(s[path[0]]) ? s[path[0]][path[1]]?.id : undefined,trainerId:path[0]==='pokemonRecords'?s[path[0]][path[1]]?.trainerId:undefined,before:structuredClone(at(s,path)),after:structuredClone(value)});write(s,path,value);}
  const beforeSession=structuredClone(session);
  const playerIndex=s.players.indexOf(player);
  let ledger=null,history=null;
  if(!free){
    const before=player.balance;change(['players',playerIndex,'balance'],before-paid);change(['players',playerIndex,'pokemonCenterCredit'],credit-discount);session.centerCredit=credit-discount;
    ledger={id:randomUUID(),playerId:player.id,amount:-paid,direction:'spend',sourceType:'pokemon-center',sourceLabel:'Pokemon Center Treatment',actionVisitId:session.actionVisitId,series:s.series,gym:s.gym,phase:'action',timestamp:now,balanceBefore:before,balanceAfter:player.balance,gymModifierIds:price.modifierIds,gymModifierAdjustment:price.modifierAdjustment};
    (s.moneyLedger||=[]).unshift(ledger);(session.ledgerEntryIds||=[]).push(ledger.id);(session.moneyChanges||=[]).push({amount:-paid,direction:'spend',ledgerEntryId:ledger.id,sourceType:'pokemon-center'});
  }
  if(target.retained?.length){const status=s.lingeringStatuses[target.path[1]];change(['lingeringStatuses',target.path[1],'contractRetainedRosterInstanceIds'],target.retained);change(['lingeringStatuses',target.path[1],'excludedRosterInstanceIds'],[...new Set([...(status.excludedRosterInstanceIds||[]),...(status.payload?.restorationSnapshots||[]).map(p=>p.rosterInstanceId).filter(id=>!target.retained.includes(id))])]);}
  else if(target.path){const value=target.index===undefined?target.value:at(s,target.path).filter((_,i)=>i!==target.index);change(target.path,value);}
  if(type==='curse'&&target.path?.[0]==='lingeringStatuses'&&s.lingeringStatuses[target.path[1]]?.type==='curse-devolve'){const before=s.pokemonRecords.map(p=>structuredClone(p));effects.restoreExpiredDevolveOverlays(s);s.pokemonRecords.forEach((p,i)=>{if(!equal(p,before[i])){const after=structuredClone(p);s.pokemonRecords[i]=before[i];change(['pokemonRecords',i],after);}});}
  if(type==='restrict'&&target.name){
    const rule=context.globalRule(s,target.name,identity,seriesOrder);
    if(rule?.status==='Restricted'){
      const key=Object.keys(s.globalPokemonRules).find(k=>s.globalPokemonRules[k]===rule);
      change(['globalPokemonRules',key],{...rule,status:'Normal',lastAction:'Restriction Lifted',lastSeries:s.series,lastGym:Number(s.gym),lastTimestamp:now});
      history={id:randomUUID(),pokemonName:rule.name||target.name,pokemonNameKey:identity.pokemonRuleKey(target.name),action:'Restriction Lifted',series:s.series,gym:Number(s.gym),timestamp:now,notes:'Pokemon Center treated Restrict.',sourceType:'pokemon-center',sourceTokenId:'',sourceTokenName:'',sourceStatusId:''};
      (s.banlistHistory||=[]).unshift(history);
    }
  }
  const bounty=type==='curse'?require('./modifier-economy').awardCurseBounty(game,player.id,now,{actionVisitId:session.actionVisitId,sourceStatusId:target.id}):null;
  if(bounty){const balancePatch=[...patches].reverse().find(p=>p.path[0]==='players'&&p.path[1]===playerIndex&&p.path[2]==='balance');if(balancePatch)balancePatch.after=player.balance;else patches.push({path:['players',playerIndex,'balance'],entityId:player.id,before:bounty.money.balanceBefore,after:player.balance});}
  if(free){(session.freeTreatmentTypes||=[]).push(type);if(!session.centerPlatinum&&!session.fullService)session.freeTreatmentCount=savedCount+1;
    session.freeTreatmentUsed=session.fullService?['curse','restrict'].every(t=>session.freeTreatmentTypes.includes(t)):Number(session.freeTreatmentCount||0)>=freeLimit;}
  (session.removedStatuses||=[]).push({type,free,label:target.label,pokemonName:target.name||'',statusText:target.label});
  const item=(free?'Free treatment: ':'Paid treatment: ')+target.label+'. Spent $'+paid+'.';
  (session.services||=[]).push({type:type+'-treatment',detail:item});
  const id=randomUUID();(s.log||=[]).unshift({id,playerId:player.id,player:player.name,action:'pokemon',category:'action',type:'center-treatment',item,series:s.series,gym:s.gym,phase:'action',timestamp:now,pokemonCenterSessionId:session.id,actionVisitId:session.actionVisitId,undoable:true,undoData:{actionType:'undoCenterTreatment',playerId:player.id}});
  (game.undoFoundation||={decisions:[],requests:[],receipts:[]}).decisions.push({id,type:'undoCenterTreatment',playerId:player.id,sessionId:session.id,series:s.series,gym:s.gym,phaseState:structuredClone(s.phaseState),status:'available',patches,beforeSession,afterSession:structuredClone(session),ledger,history,bounty});
}
function reason(game,d){const s=game.state;
  return !equal(s.pokemonCenterSessions?.find(v=>v.id===d.sessionId),d.afterSession)||d.patches.some(p=>(p.entityId && s[p.path[0]]?.[p.path[1]]?.id!==p.entityId)||(p.trainerId && s[p.path[0]]?.[p.path[1]]?.trainerId!==p.trainerId)||!equal(at(s,p.path),p.after))
    ||(d.ledger&&!equal(s.moneyLedger?.find(l=>l.id===d.ledger.id),d.ledger))||(d.history&&!equal(s.banlistHistory?.find(h=>h.id===d.history.id),d.history))||require('./modifier-economy').bountyReason(game,d.bounty)?'Undo later Center or status changes first.':'';
}
function reverse(game,d){const s=game.state;for(const p of [...d.patches].reverse())write(s,p.path,p.before);
  s.pokemonCenterSessions[s.pokemonCenterSessions.findIndex(v=>v.id===d.sessionId)]=structuredClone(d.beforeSession);
  if(d.ledger)s.moneyLedger=s.moneyLedger.filter(l=>l.id!==d.ledger.id);if(d.history)s.banlistHistory=s.banlistHistory.filter(h=>h.id!==d.history.id);require('./modifier-economy').reverseBounty(game,d.bounty);
}
module.exports={treat,targets,reason,reverse};

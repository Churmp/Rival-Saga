'use strict';
const {randomUUID}=require('node:crypto');
const {isDeepStrictEqual:equal}=require('node:util');
const forms=require('./team-form-rules');
const identity=require('./pokemon-identity');
const classes=require('./class-ability-source');
const declarations=require('./perk-referee-declaration');
const payday=require('./payday-costs');
const key=identity.getPokemonIndexKey;
const groups=[
  ...Object.entries({
    Alola:'Rattata Raticate Raichu Sandshrew Sandslash Vulpix Ninetales Diglett Dugtrio Meowth Persian Geodude Graveler Golem Grimer Muk Exeggutor Marowak',
    Galar:'Meowth Ponyta Rapidash Slowpoke Slowbro Slowking Weezing Corsola Zigzagoon Linoone Darumaka Darmanitan Yamask Stunfisk Articuno Zapdos Moltres',
    Hisui:'Growlithe Arcanine Voltorb Electrode Typhlosion Qwilfish Sneasel Samurott Lilligant Zorua Zoroark Braviary Sliggoo Goodra Avalugg Decidueye',
    Paldea:'Wooper'
  }).flatMap(([region,names])=>names.split(' ').map(name=>[name,name+'-'+region])),
  ['Farfetch’d','Farfetch’d-Galar'],['Mr. Mime','Mr. Mime-Galar'],
  ['Tauros','Tauros-Paldea-Combat','Tauros-Paldea-Blaze','Tauros-Paldea-Aqua'],
  ['Diglett','Wiglett'],['Dugtrio','Wugtrio'],['Tentacool','Toedscool'],['Tentacruel','Toedscruel'],
  ['Sinistea','Poltchageist'],['Polteageist','Sinistcha']
];
const pairs=new Map();
for(const group of groups)for(const name of group){
  const choices=pairs.get(key(name))||new Set();
  for(const other of group)if(name!==other)choices.add(key(other));
  pairs.set(key(name),choices);
}
const species=p=>p.currentSpecies||p.name;
const isRoot=e=>e?.sourceType==='class-activation'&&e.payload?.classAbility==='seasonal';
const access=(s,id)=>classes.forAbility(s,id,'ranger.seasonal');
function tierMap(s){
  return forms.buildTierMap({...require('./pokemon-balance-tiers'),overrides:s.pokemonTierOverrides||{},
    key,normalizeName:identity.normalizePokemonName,displayName:String});
}
function available(game,p,owner){
  const s=game.state,gym=s.series+':G'+Number(s.gym);
  return p.trainerId===owner&&p.status==='Active'&&(p.rosterType||'Active')==='Active'&&!p.rental&&!p.classLease&&
    !p.paintedCopy&&!p.reserved&&!p.teamLocked&&!p.breederStatus?.status&&!p.dragonDenStatus?.status&&!p.silphCoStatus?.status&&
    !s.battleTeams?.[gym]?.[owner]?.locked&&!game.serverLockedTeams?.[gym]?.includes(owner);
}
// A later Role cannot replay a first change that resolved without the trigger.
function changed(s,id){
  const current=r=>r.series===s.series&&Number(r.gym)===Number(s.gym);
  return (s.seasonalAdaptations||[]).some(r=>r.playerId===id&&current(r))||
    (s.interactionEvents||[]).some(e=>isRoot(e)&&e.actorPlayerId===id&&current(e)&&e.status==='resolved'&&e.resolution==='resolved');
}
function first(s,id){
  return Boolean(classes.forAbility(s,id,'ranger.natural-adaptation'))&&!changed(s,id);
}
function patch(p,row){
  const result=require('./pokemon-reroll-plan').permanentSpeciesPatch(p,row.displayName,row,'Seasonal');
  // Changing form does not clear a Restrict or other ongoing roster status.
  result.ruleStatus=p.ruleStatus||'Normal';
  return result;
}
function moves(s,p,row){
  return require('./class-feed-flame').eggMoves(s,patch(p,row)).map(m=>m.name);
}
function recipient(game,actor,owner,choice){
  const s=game.state,rows=(s.pokemonRecords||[]).filter(p=>p.id===choice.pokemonId);
  const p=rows[0];
  if(rows.length!==1||!available(game,p,owner)||species(p)!==choice.fromSpecies||
    !pairs.get(key(species(p)))?.has(key(choice.targetSpecies))||
    require('./class-rookie-interference').reason(s,actor,owner,true))throw Error('Choose an eligible Pokémon and its current counterpart.');
  const row=tierMap(s)[key(choice.targetSpecies)];
  if(!row||row.displayName!==choice.targetSpecies)throw Error('Choose a listed counterpart.');
  return {p,row};
}
// Own declarations and accepted services count once. A private proposal
// is not a use, and only Natural Adaptation has a once-per-Gym allowance.
function uses(game,id){
  const s=game.state,copiedOffers=new Set();
  let count=0;
  for(const d of game.undoFoundation?.decisions||[]){
    if(d.status==='undone'||d.series!==s.series||Number(d.gym)!==Number(s.gym))continue;
    if(d.type==='undoSeasonal'&&d.playerId===id&&!d.quickChange)count++;
    if(d.type!=='undoServerTransaction')continue;
    const trade=d.after?.trade;
    if(!trade?.seasonal)continue;
    const origin=trade.seasonal.offerId?s.transactions.find(t=>t.id===trade.seasonal.offerId):trade;
    if(origin?.fromPlayerId!==id)continue;
    // The copy marker lives on the offer, not the recipient's acceptance.
    if(d.quickChange)copiedOffers.add(trade.id);
    if(trade.status==='completed'&&d.before?.trade?.status!=='completed'&&!copiedOffers.has(origin.id))count++;
  }
  return count;
}
function view(game,id,{previewOnly=false,copySource,ownTakeover=false}={}){
  const s=game.state;
  if(!copySource?.record&&!access(s,id))return;
  try{declarations.requireOrdinaryWindow(game,id);}catch{return previewOnly?'waiting':undefined;}
  const adaptation=!ownTakeover&&first(s,id),records=[];
  let map;
  for(const p of s.pokemonRecords||[]){
    if(ownTakeover&&p.trainerId!==id)continue;
    const targets=pairs.get(key(species(p)));
    if(!targets||!available(game,p,p.trainerId))continue;
    if(p.trainerId!==id&&(require('./class-rookie-interference').reason(s,id,p.trainerId)||
      [id,p.trainerId].some(t=>require('./token-control-effects').playerHasEmbargo(s,t))))continue;
    map||=tierMap(s);
    // A status refresh needs neither the full roster nor Egg Move generation.
    if(previewOnly){
      if([...targets].some(k=>map[k]))return 'ready';
      continue;
    }
    const choices=[...targets].map(k=>map[k]).filter(Boolean).map(row=>({name:row.displayName,
      ...(adaptation&&p.trainerId===id?{moves:moves(s,p,row)}:{})}));
    if(choices.length)records.push({id:p.id,owner:p.trainerId,name:species(p),choices});
  }
  if(previewOnly)return 'blocked';
  if(records.length)return {playerId:id,adaptation,records};
}
function service(game,trade,choice,apply=false,copySource){
  const s=game.state,id=trade.fromPlayerId;
  declarations.requireOrdinaryWindow(game,id);
  if((!copySource?.record&&!access(s,id))||trade.toPlayerId===id||trade.linkedEventId||trade.counterOf)throw Error('Seasonal requires an active Ranger and an ordinary trade window.');
  const {p,row}=recipient(game,id,trade.toPlayerId,choice);
  if(apply){
    s.pokemonRecords[s.pokemonRecords.indexOf(p)]=patch(p,row);
    require('./team-rule-context').syncOwnershipLists(s,p.trainerId);
  }
  return {pokemonId:p.id,fromSpecies:species(p),targetSpecies:row.displayName};
}
function execute(game,userId,c,now=new Date().toISOString(),copySource){
  const fail=(error,status=409)=>({ok:false,status,error});
  if(!userId||!require('./room-authority').controlledTrainerIds(game,userId).includes(c.playerId))return fail('Only the Ranger can choose this form.',403);
  if(![c.requestId,c.pokemonId,c.fromSpecies,c.targetSpecies].every(v=>typeof v==='string'&&v.trim()&&v.length<=160)||
    typeof c.move!=='string'||c.move.length>160)return fail('Choose a form and its reward.',400);
  const fingerprint=JSON.stringify(['seasonal',c.playerId,c.pokemonId,c.fromSpecies,c.targetSpecies,c.move]);
  const prior=game.playerTeamReceipts?.find(r=>r.userId===userId&&r.requestId===c.requestId);
  if(prior)return prior.fingerprint===fingerprint?{ok:true,duplicate:true,game}:fail('Request identity changed.');
  const s=game.state,source=copySource||access(s,c.playerId);
  if(game.version!==c.expectedVersion||!source)return fail('Refresh Ranger options before changing form.');
  try{
    declarations.requireOrdinaryWindow(game,c.playerId);
    const {p,row}=recipient(game,c.playerId,c.playerId,c);
    const adaptation=first(s,c.playerId);
    const options=adaptation?moves(s,p,row):[];
    if(options.length?!options.includes(c.move):c.move!=='')return fail('Choose a legal Egg Move for the new form.');
    const next=structuredClone(game),activityId='seasonal:'+randomUUID();
    const payment=payday.commit(next,{payerId:c.playerId,paymentId:activityId,sourceEffectId:activityId},now);
    const choice={pokemonId:p.id,fromSpecies:species(p),targetSpecies:row.displayName,move:c.move,adaptation};
    declarations.publish(next,{activityId,playerId:c.playerId},p,{title:'Seasonal',tokenName:'Seasonal',tokenId:'seasonal',
      sourceType:'class-activation',payload:{classAbility:'seasonal',targetSpecies:choice.targetSpecies},logType:'seasonal',undoType:'undoSeasonal',
      message:'Respond before '+choice.fromSpecies+' changes to '+choice.targetSpecies+'.',
      summary:'Seasonal · '+choice.fromSpecies+' → '+choice.targetSpecies},now);
    Object.assign(next.undoFoundation.decisions.at(-1),{choice,classInstanceId:source.instanceId,paydayId:payment?.id||''});
    (next.playerTeamReceipts||=[]).push({userId,requestId:c.requestId,fingerprint});
    next.version++;next.updatedAt=now;
    return {ok:true,game:next};
  }catch(error){return fail(error.message);}
}
function declaration(game,id){
  return game.undoFoundation?.decisions.find(d=>d.activityId===id&&d.type==='undoSeasonal'&&d.status==='available');
}
function takeoverOffer(game,id,actor,event){
  const d=verify(game,event);
  if(d.actorPatch||d.quickChange||d.activityId!==event.id)return;
  const state={...game.state,interactionEvents:game.state.interactionEvents.filter(e=>e.id!==event.id)};
  const forms=view({...game,state},id,{copySource:actor,ownTakeover:true})?.records;
  if(forms?.length)return {forms};
}
function takeover(game,event,source,id,actor,input){
  if(!input||Object.keys(input).some(k=>!['pokemonId','targetSpecies'].includes(k)))
    throw Error('Choose your own Pokémon and counterpart.');
  const p=game.state.pokemonRecords.find(p=>p.id===input.pokemonId);
  const choice={pokemonId:input.pokemonId,fromSpecies:p&&species(p),targetSpecies:input.targetSpecies};
  recipient(game,id,id,choice);
  // The new Role is active at resolution. Ask its owner for any move then.
  Object.assign(source,{classInstanceId:actor.instanceId,choice:{...choice,move:'',adaptation:first(game.state,id)}});
  event.targetPlayerId=id;
  Object.assign(event.payload,{targetPlayerId:id,targetPokemonId:p.id,targetPokemonName:p.name,speciesName:p.name,targetSpecies:choice.targetSpecies});
  event.message='Respond before '+choice.fromSpecies+' changes to '+choice.targetSpecies+'.';
}
function verify(game,event){
  const origin=require('./referee-teleport').consumptionEventId(game,event);
  const parent=declaration(game,origin),d=parent?.takeover||parent;
  if(!d||!isRoot(event)||event.payload.tokenId!=='seasonal'||event.actorPlayerId!==d.playerId||
    event.payload.targetSpecies!==d.choice.targetSpecies||event.payload.targetPokemonId!==d.choice.pokemonId)
    throw Error('Restore the original Seasonal declaration.');
  return d;
}
function activeChoice(game,event,d){
  const choice={...d.choice};
  for(const response of event.responses||[]){
    const change=require('./class-rookie-response').confirmedReplacement(game,event,response);
    if(change?.originalId===choice.pokemonId)choice.pokemonId=change.replacementId;
  }
  return choice;
}
function redirectTargets(game,event){
  const d=verify(game,event),choice=activeChoice(game,event,d);
  recipient(game,d.playerId,d.playerId,choice);
  return game.state.pokemonRecords.filter(p=>p.id!==choice.pokemonId&&species(p)===choice.fromSpecies&&available(game,p,d.playerId))
    .map(p=>({id:p.id,name:species(p),owner:d.playerId,originalId:choice.pokemonId,trainer:false}));
}
function preview(game,event){
  try{
    const d=verify(game,event);
    recipient(game,d.playerId,d.playerId,d.choice);
    return {ok:true};
  }catch(error){return {ok:false,reason:error.message};}
}
// Teleport can move a repeat change into a fresh Gym. Only ask again
// when the original declaration has no currently legal selection.
function pendingMove(game,id){
  const event=game.state.interactionEvents?.find(e=>isRoot(e)&&e.status==='open'&&e.actorPlayerId===id);
  if(!event||!first(game.state,id))return;
  try{
    const choice=activeChoice(game,event,verify(game,event));
    const {p,row}=recipient(game,id,id,choice);
    const legal=moves(game.state,p,row);
    if(legal.length&&!legal.includes(choice.move))return {activityId:event.id,playerId:id,moves:legal};
  }catch{return;}
}
function resolve(game,state,event,now,move){
  const d=verify(game,event),c=activeChoice(game,event,d);
  let target;
  try{target=recipient({...game,state},d.playerId,d.playerId,c);}
  catch(error){return {result:'noEffect',reason:error.message,statusIds:[]};}
  const {p,row}=target,updated=patch(p,row);
  let reason=c.fromSpecies+' changed to '+c.targetSpecies+'.';
  if(first(state,d.playerId)){
    const legal=moves(state,p,row);
    if(legal.length&&!legal.includes(c.move)){
      if(!legal.includes(move))throw Error('Choose a legal Egg Move for Natural Adaptation.');
      c.move=move;
    }
    const base={sourceType:'natural-adaptation',sourceName:'Natural Adaptation',sourceEffectId:event.id,
      sourcePlayerId:d.playerId,pokemonRecordId:p.id,duration:'permanent',status:'active',clearable:true,
      series:state.series,gym:Number(state.gym),createdAt:now};
    const add=[{...base,id:event.id+':levels',type:'levelBonus',amount:2,label:'Natural Adaptation +2 Levels'}];
    if(legal.length)add.push({...base,id:event.id+':move',type:'moveGrant',mode:'specific-moves',moveNames:[c.move],label:'Natural Adaptation · '+c.move});
    (updated.effectBuffs||=[]).push(...add);
    (state.seasonalAdaptations||=[]).push({playerId:d.playerId,series:state.series,gym:Number(state.gym),pokemonId:p.id,eventId:event.id});
    reason+=' Natural Adaptation granted 2 Levels'+(legal.length?' and '+c.move:'')+'.';
  }
  state.pokemonRecords[state.pokemonRecords.indexOf(p)]=updated;
  require('./team-rule-context').syncOwnershipLists(state,d.playerId);
  return {result:'resolved',reason,statusIds:[]};
}
function reason(game,d){
  const e=game.state.interactionEvents.find(e=>e.id===d.activityId);
  if(d.takeover||e?.status!=='open'||e.responses.length)return 'Undo later Seasonal responses first.';
  try{verify(game,e);}catch(error){return error.message;}
  return d.paydayId?payday.undoReason(game,d.paydayId):'';
}
function reverse(game,d){
  if(d.paydayId)Object.assign(game,payday.reverse(game,d.paydayId));
  declarations.remove(game,d.activityId);
}
function conflict(game,s){
  const evidence=state=>[state?.seasonalAdaptations||[],(state?.pokemonRecords||[]).flatMap(p=>
    (p.effectBuffs||[]).filter(b=>b.sourceType==='natural-adaptation').map(b=>[p.id,b]))
    .sort((a,b)=>String(a[1].id).localeCompare(String(b[1].id)))];
  try{
    if(!equal(evidence(game.state),evidence(s)))return 'Natural Adaptation requires server resolution.';
    if(!game.state?.players?.length&&s?.transactions?.some(t=>t.seasonal))return 'Offer Seasonal through the server.';
  }catch{return 'Invalid Seasonal history.';}
}
module.exports={changed,declaration,takeoverOffer,takeover,view,uses,execute,verify,isRoot,resolve,reason,reverse,service,conflict,preview,pendingMove,redirectTargets};

'use strict';

const {randomUUID}=require('node:crypto');
const {isDeepStrictEqual:equal}=require('node:util');
const catalog=require('./pokemon-build-data');
const classes=require('./class-ability-source');
const history=require('./completed-battle-targets');
const timing=require('./provisional-declaration-runtime');
const teams=require('./team-rule-context');
const development=require('./perk-party-levels');
const name='Encore Training',type='encore-training';
const moves=Object.values(catalog.moves);
const natural=moves.filter(m=>m.showdownFlags?.includes('sound')).map(m=>m.name);
const abilities=Object.values(catalog.abilities).map(a=>a.name).filter(n=>n==='Punk Rock'||/(ate|ize)$/i.test(n)).sort();
const uses=g=>g.encoreTrainingUses||[];
const key=s=>s.series+':G'+Number(s.gym);
const paid=g=>Boolean(require('./post-payout-boundary').currentResult(g)?.finalizedAt);

const isTrigger=e=>e?.sourceType==='class-trigger'&&e.payload?.classAbility===type;
function verify(game,event){
  const use=uses(game).find(r=>r.id===event.id&&r.trigger);
  if(!isTrigger(event)||event.payload.tokenId!==type||use?.playerId!==event.actorPlayerId||
    !use||use.gymKey!==key(event)||use.pokemonId!==event.payload.targetPokemonId)throw Error('The Encore Training declaration changed.');
  return use;
}
function soundMoves(source){
  const tag=source.record?.guitaristSoundMove;
  const custom=tag?.classInstanceId===source.instanceId && tag.classOnlySoundClassification &&
    moves.find(m=>m.name===tag.name && ['Normal','Electric'].includes(m.type));
  return [...new Set(custom?[...natural,custom.name]:natural)].sort();
}
function used(game,playerId){
  return uses(game).some(r=>[r.playerId,r.originalPlayerId].includes(playerId)&&r.gymKey===key(game.state));
}
function view(game,playerId,copySource){
  const s=game.state;
  if(timing.phaseFor(s)!=='battle-results'||paid(game)||used(game,playerId))return;
  const source=copySource||classes.forAbility(s,playerId,'guitarist.encore-training');
  if(!source?.record)return;
  const completed=history.completionCandidate(game,s.series,s.gym);
  if(!completed.ok||!equal(completed.source,game.latestCompletedBattleTargets))return;
  const party=completed.partyByPlayer.find(row=>row.playerId===playerId);
  if(!party)return;
  const fielded=new Set(s.battleRecords.filter(b=>completed.source.battleRecordIds.includes(b.id)).flatMap(b=>
    b.player1Id===playerId?b.player1Pokemon.map(p=>p.pokemonId):b.player2Id===playerId?b.player2Pokemon.map(p=>p.pokemonId):[]));
  const recipients=teams.battleRoster(s,playerId).filter(p=>party.pokemonIds.includes(p.id)&&fielded.has(p.id)).map(p=>{
    const learned=uses(game).filter(r=>(r.earnedPokemonId||r.pokemonId)===p.id&&r.rewardKind==='move'&&(!r.trigger||r.earned)).map(r=>r.reward);
    return {id:p.id,name:p.nickname||p.name,learned};
  });
  const report=game.soundKoReports?.find(r=>r.status==='confirmed'&&r.playerId===playerId&&r.gymKey===key(s)&&r.sourceId===history.sourceId(completed.source));
  const confirmed=recipients.filter(p=>report?.hits.some(h=>h.attackerId===p.id)).map(p=>p.id);
  const interference=require('./class-rookie-interference');
  const rookies=s.players.filter(p=>p.id!==playerId&&interference.source(s,p.id)?.record);
  const leaders=rookies.length?interference.leaders(s):[];
  const rookie=rookies.some(p=>!(s.interactionEvents||[]).some(e=>key(e)===key(s)&&
    e.responses?.some(r=>r.playerId===p.id&&require('./class-rookie-response').isResponse(r))))&&
    !(leaders.length===1&&leaders[0]===playerId);
  if(recipients.length)return {playerId,recipients,moves:soundMoves(source),abilities,rookie,confirmed,
    sourceId:history.sourceId(completed.source),instanceId:source.instanceId};
}
function prepare(game,c,id,now,copySource){
  const fail=error=>({ok:false,status:409,error});
  const skip=c.rewardKind==='pass';
  if(skip&&copySource)return fail('A copy must choose a training reward.');
  const option=view(game,c.playerId,copySource);
  if(!option)return fail('Encore Training is unavailable.');
  const recipient=option.recipients.find(p=>p.id===c.pokemonId);
  const legal=skip || recipient&&option.moves.includes(c.usedMove)&&(
    c.rewardKind==='ability'&&abilities.includes(c.reward)||c.rewardKind==='move'&&recipient.learned.length<2&&
    !recipient.learned.includes(c.reward)&&option.moves.includes(c.reward));
  if(!legal)return fail('Choose a legal Sound move or Ability for the eligible party member.');
  const s=game.state,gymKey=key(s);
  const use={id,gymKey,playerId:c.playerId,pokemonId:c.pokemonId,usedMove:c.usedMove,rewardKind:c.rewardKind,reward:c.reward,
    classInstanceId:option.instanceId,sourceId:option.sourceId};
  const changes=[];
  if(!skip){
    const pokemon=teams.findPokemon(s,c.pokemonId);
    const buff={id:id+':buff',sourceType:type,sourceName:name,sourceLabel:name,sourceEffectId:id,sourcePlayerId:c.playerId,
      classInstanceId:option.instanceId,pokemonRecordId:pokemon.id,series:s.series,gym:Number(s.gym),createdAt:now,
      duration:'permanent',status:'active',clearable:true,label:name+' · '+c.reward,
      ...(c.rewardKind==='move'?{type:'moveGrant',mode:'specific-moves',moveNames:[c.reward]}:{type:'abilityGrant',abilityName:c.reward})};
    changes.push({pokemonId:pokemon.id,rental:!s.pokemonRecords.some(p=>p.id===pokemon.id),hadBuffs:Array.isArray(pokemon.effectBuffs),add:[buff],remove:[]});
  }
  const others=c.otherSoundUsers??[];
  if(!Array.isArray(others)||others.length>option.recipients.length||new Set(others).size!==others.length||
    others.some(id=>skip||id===c.pokemonId||!option.recipients.some(p=>p.id===id)))
    return fail('Only other fielded party members can report Sound moves.');
  const users=new Set([...option.confirmed,...others]);
  use.alternates=!skip&&option.rookie?option.recipients.filter(p=>p.id!==c.pokemonId&&users.has(p.id)&&
    (c.rewardKind==='ability'||p.learned.length<2&&!p.learned.includes(c.reward))).map(p=>p.id):[];
  return {ok:true,changes,use,recipient};
}
function execute(game,userId,c,now=new Date().toISOString(),copySource){
  const fail=(error,status=409)=>({ok:false,status,error});
  if(!require('./room-authority').controlledTrainerIds(game,userId).includes(c.playerId))return fail('Only this Guitarist can choose Encore Training.',403);
  if(typeof c.requestId!=='string'||!c.requestId.trim()||c.requestId.length>160)return fail('A request identity is required.',400);
  const skip=c.rewardKind==='pass';
  if(![c.usedMove,c.reward,c.pokemonId].every(v=>typeof v==='string'&&v.length<=160&&(skip?!v:!!v)))return fail('Choose a recipient, a reported move and a reward.',400);
  const others=c.otherSoundUsers===undefined?[]:c.otherSoundUsers;
  if(!Array.isArray(others)||others.some(id=>typeof id!=='string'||id.length>160))
    return fail('Check the other Sound move users.',400);
  const identity=JSON.stringify([c.playerId,c.pokemonId,c.usedMove,c.rewardKind,c.reward,...(others.length?[others]:[])]);
  const prior=game.playerTeamReceipts?.find(r=>r.userId===userId&&r.requestId===c.requestId);
  if(prior)return prior.fingerprint===identity?{ok:true,duplicate:true,game}:fail('Request already used.');
  if(game.version!==c.expectedVersion||timing.blockingActivity(game.state))return fail('Refresh and finish pending interactions first.');
  const id=type+':'+randomUUID(),s=game.state;
  const plan=prepare(game,c,id,now,copySource);
  if(!plan.ok)return plan;
  const {use,changes,recipient}=plan;
  if(!skip && (use.alternates?.length||s.players.some(p=>p.id!==c.playerId&&classes.forAbility(s,p.id,'plasma-grunt.dirty-trick')?.record))){
    const next=structuredClone(game);
    use.trigger=true;
    (next.encoreTrainingUses||=[]).push(use);
    require('./perk-referee-declaration').publishInSourceWindow(next,{activityId:id,playerId:c.playerId},teams.findPokemon(s,c.pokemonId),{
      title:name,tokenName:name,tokenId:type,sourceType:'class-trigger',payload:{classAbility:type},logType:type,undoType:'undoEncoreTraining',
      message:'Respond before '+recipient.name+' learns '+c.reward+'.',summary:recipient.name+' used '+c.usedMove+' and was selected for '+name+'.'},now);
    Object.assign(next.undoFoundation.decisions.at(-1),{use,changes});
    (next.playerTeamReceipts||=[]).push({userId,requestId:c.requestId,fingerprint:identity});
    next.version++;next.updatedAt=now;
    return {ok:true,game:next};
  }
  const decision={id,type:'undoEncoreTraining',status:'available',playerId:c.playerId,series:s.series,gym:s.gym,changes,use};
  const next={...game,state:{...development.apply(s,changes),log:[{id,type,action:'class',category:'classes',playerId:c.playerId,playerIds:[c.playerId],
    series:s.series,gym:s.gym,phase:'battle-results',timestamp:now,undoable:true,item:skip?'Passed Encore Training.':recipient.name+' used '+c.usedMove+' and learned '+c.reward+' through Encore Training.'},...(s.log||[])]},
    encoreTrainingUses:[...uses(game),use],playerTeamReceipts:[...(game.playerTeamReceipts||[]),{userId,requestId:c.requestId,fingerprint:identity}],
    undoFoundation:{...(game.undoFoundation||{receipts:[],requests:[]}),decisions:[...(game.undoFoundation?.decisions||[]),decision]},version:game.version+1,updatedAt:now};
  require('./trainer-coin-progress').captureCustomizationChanges(next.state,decision,changes,now);
  try{require('./perk-tax-collector').recordDevelopment(next,changes,decision,now);require('./class-copy-customization').captureChanges(next,changes,now);}
  catch(e){return fail(e.message);}
  return {ok:true,game:next};
}
function currentRecipient(game,event,use){
  let id=use.pokemonId;
  for(const response of event.responses||[]){
    const change=require('./class-rookie-response').confirmedReplacement(game,event,response);
    if(change?.originalId===id&&use.alternates?.includes(change.replacementId))id=change.replacementId;
  }
  return id;
}
function redirectTargets(game,event){
  const use=verify(game,event),originalId=currentRecipient(game,event,use);
  return teams.battleRoster(game.state,use.playerId).filter(p=>p.id!==originalId&&use.alternates?.includes(p.id))
    .map(p=>({id:p.id,name:p.nickname||p.name,owner:use.playerId,originalId,trainer:false}));
}
function resolve(game,state,event,now){
  const use=verify(game,event);
  const decision=game.undoFoundation.decisions.find(d=>d.id==='declare:'+event.id&&d.status==='available');
  const id=currentRecipient(game,event,use);
  const target=teams.battleRoster(state,use.playerId).find(p=>p.id===id);
  if(!decision||!target)return {result:'noEffect',reason:'The original training recipient is unavailable.',statusIds:[]};
  const changes=id===use.pokemonId?decision.changes:decision.changes.map(c=>({...c,pokemonId:id,
    rental:!state.pokemonRecords.some(p=>p.id===id),hadBuffs:Array.isArray(target.effectBuffs),
    add:c.add.map(b=>({...b,pokemonRecordId:id}))}));
  Object.assign(state,development.apply(state,changes));
  if(state===game.state){
    use.earned=true;
    if(id!==use.pokemonId)use.earnedPokemonId=id;
    require('./perk-tax-collector').recordDevelopment(game,changes,{},now);
    require('./class-copy-customization').captureChanges(game,changes,now);
  }
  return {result:'resolved',reason:target.name+' learned '+use.reward+' through Encore Training.',statusIds:[]};
}
function inverse(game,d){
  const changes=d.changes.map(c=>{
    const p=teams.findPokemon(game.state,c.pokemonId),buff=p?.effectBuffs?.find(b=>b.id===c.add[0].id);
    if(p?.trainerId!==d.playerId||!equal(buff,c.add[0]))throw Error('Restore the trained Pokémon and its exact reward first.');
    return {...c,add:[buff]};
  });
  return development.apply(game.state,changes,true);
}
function reason(game,d){
  if(d.use.trigger){
    const e=game.state.interactionEvents.find(r=>r.id===d.use.id);
    return e?.status==='open'&&!e.responses.length&&!paid(game)?'':'Undo later training responses or Gym payment first.';
  }
  if(key(game.state)!==d.use.gymKey||paid(game)||!equal(uses(game).find(r=>r.id===d.id),d.use)||
    game.painterCopyOffers?.some(o=>o.buffId===d.changes[0]?.add[0].id&&o.status!=='pending'))return 'Undo later training, copying or Gym payment first.';
  try{inverse(game,d);}catch(e){return e.message;}return '';
}
function reverse(game,d){
  if(d.use.trigger){
    require('./perk-referee-declaration').remove(game,d.use.id);
    game.encoreTrainingUses=uses(game).filter(r=>r.id!==d.use.id);
    return;
  }
  game.state=inverse(game,d);game.encoreTrainingUses=uses(game).filter(r=>r.id!==d.id);
  if(d.changes.length&&game.painterCopyOffers)game.painterCopyOffers=game.painterCopyOffers.filter(o=>o.buffId!==d.changes[0].add[0].id);
}
function snapshotConflict(game,incoming){
  const rows=s=>[...(s?.pokemonRecords||[]),...teams.rentals(s||{})].flatMap(p=>(p.effectBuffs||[]).filter(b=>b.sourceType===type).map(b=>[p.id,b]));
  return Object.hasOwn(incoming,'encoreTrainingUses')||!equal(rows(game.state),rows(incoming))?'Encore Training requires its owner command.':'';
}
module.exports={used,view,prepare,execute,reason,reverse,snapshotConflict,soundMoves,isTrigger,verify,resolve,redirectTargets};

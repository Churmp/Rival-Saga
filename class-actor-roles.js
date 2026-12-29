'use strict';
const {randomUUID}=require('node:crypto');
const {isDeepStrictEqual:equal}=require('node:util');
const registry=require('./class-copy-registry');
const classes=require('./class-ability-source');
const counters=require('./class-presence-counter');
const spotlight=require('./class-actor-spotlight');
const timing=require('./provisional-declaration-runtime');
const key=s=>s.series+':G'+Number(s.gym);
const actor=(s,id)=>classes.forClass(s,id,'Actor');
const fail=(error,status=409)=>({ok:false,status,error});

function pending(s){
  if(!s||timing.phaseFor(s)!=='start')return [];
  if(s.openingFlow?.gymKey===key(s)&&s.openingFlow.stage!=='incoming')return [];
  return (s.players||[]).filter(p=>{
    const record=classes.forNative(s,p.id,'actor.casting-call')?.record;
    return record&&record.actorRoles?.castingGym!==key(s);
  });
}

function write(s,id,source,roles){
  const record={...counters.record(s,id,source.kind)};
  if(roles)record.actorRoles=roles;
  else delete record.actorRoles;
  counters.write(s,id,source.kind,record);
}

function replace(s,id,abilityId,retain,origin,additional=false){
  const source=actor(s,id),ability=registry[abilityId];
  if(!source?.record||!ability?.actorRoleEligible)
    throw Error(ability?.copyEligible?'Actor already has Costume Change. Choose another Role.':'Choose a Role-Eligible ability.');
  const before=source.record.actorRoles||null;
  const roles=structuredClone(before||{});
  roles.stored=structuredClone(classes.retained(s,source.record));
  const stamp={series:s.series,gym:Number(s.gym),origin};
  const passive=ability.copyMode==='PASSIVE';
  const old=roles.current?.id;
  if(additional&&(!passive||retain))throw Error('Only a Spotlight Passive can be additional.');
  if(retain&&(old===abilityId||registry[old]?.copyMode!=='PASSIVE'))throw Error('Only a replaced Passive may be retained.');
  let payment;
  function store(roleId,kind){
    const existing=roles.stored.find(row=>row.id===roleId);
    if(existing){
      if(require('./temporary-vending-rules').elapsed(s,existing)>=0)Object.assign(existing,stamp);
      return;
    }
    roles.stored.push({id:roleId,...stamp,kind,paidBy:kind==='free'?null:origin});
  }
  if(additional)store(abilityId,'spotlight');
  else{
    if(retain){
      const paid=!roles.stored.some(r=>r.id===old)&&roles.stored.some(r=>r.kind==='free');
      if(paid)payment=spotlight.change(s,id,-1);
      store(old,paid?'paid':'free');
    }
    if(passive&&roles.stored.some(r=>r.id===abilityId))store(abilityId,'refresh');
    roles.current={id:abilityId,...stamp,spent:false};
  }
  if(origin.startsWith('casting:'))roles.castingGym=key(s);
  write(s,id,source,roles);
  return {playerId:id,instanceId:source.instanceId,kind:source.kind,before,after:structuredClone(roles),...(payment?{payment}:{})};
}

function cast(game,userId,c,now){
  const {playerId,abilityId,requestId,retain=false}=c,s=game.state;
  if(!userId||!require('./room-authority').controlledTrainerIds(game,userId).includes(playerId))return fail('Only the Actor may choose a Role.',403);
  if(typeof requestId!=='string'||!requestId.trim()||requestId.length>160||typeof retain!=='boolean'||typeof abilityId!=='string')return fail('Invalid Role choice.',400);
  const fingerprint=JSON.stringify([c.command,c.gymId,playerId,abilityId,retain]);
  const prior=game.playerTeamReceipts?.find(r=>r.userId===userId&&r.requestId===requestId);
  if(prior)return prior.fingerprint===fingerprint?{ok:true,duplicate:true,game}:fail('Request identity changed.');
  if(c.expectedVersion!==game.version||c.gymId!==key(s))return fail('Refresh before Casting Call.');
  if(!pending(s).some(p=>p.id===playerId))return fail('Choose once at Gym Start before advancing.');
  if(timing.blockingActivity(s))return fail('Finish the current interaction first.');
  const id='casting:'+randomUUID(),next=structuredClone(game);
  let patch;
  try{patch=replace(next.state,playerId,abilityId,retain,id);}catch(e){return fail(e.message);}
  const a=registry[abilityId];
  (next.state.log||=[]).unshift({id,type:'casting-call',category:'classes',action:'class',playerId,playerIds:[playerId],
    series:s.series,gym:s.gym,timestamp:now,undoable:true,item:'Casting Call · '+a.className+' · '+a.name+(retain?(patch.payment?' · Retained Passive for 1 Spotlight':' · Retained Passive'):'')});
  (next.undoFoundation||={decisions:[],requests:[],receipts:[]}).decisions.push({id,type:'undoCastingCall',status:'available',
    playerId,series:s.series,gym:s.gym,actorPatch:patch,stage:s.openingFlow?.stage||null});
  (next.playerTeamReceipts||=[]).push({userId,requestId,fingerprint});
  next.version++;next.updatedAt=now;
  return {ok:true,game:next};
}

function reason(game,d){
  const s=game.state,p=d.actorPatch;
  if(d.type==='undoCastingCall'&&(timing.phaseFor(s)!=='start'||key(s)!==key(d)||(s.openingFlow?.stage||null)!==d.stage||
    s.log?.find(row=>!row.undone)?.id!==d.id))return 'Undo later Gym Start decisions first.';
  const source=classes.sourcesForPlayer(s,p.playerId).find(r=>r.kind===p.kind);
  if(source?.instanceId!==p.instanceId||!equal(source.record?.actorRoles,p.after))return 'Undo later Role or Class changes first.';
  return spotlight.reason(s,p.payment);
}
function reverse(s,p){
  if(p.payment)spotlight.restore(s,p.payment);
  write(s,p.playerId,p,p.before);
}

// Bind spending to the native declaration's own undo, before responses resolve.
function execute(game,user,c,now,native){
  if(c.command==='supporting-cast')return require('./class-supporting-cast').select(game,user,c,now);
  if(c.command==='casting-call')return cast(game,user,c,now);
  if(c.command==='actor-copy')return require('./class-actor-response').execute(game,user,c,now);
  const result=native(game,user,c,now);
  if(!result.ok||result.duplicate)return result;
  const id=({'juggle':'juggler.'+c.ability,'scientist-lab':'scientist.fusion-lab','encore-training':c.rewardKind==='pass'?null:'guitarist.encore-training','venom-seal':'ninja.venom-seal','bitter-fragrance':'aroma-lady.bitter-fragrance',
    'seasonal':'ranger.seasonal','maroon':'sailor.maroon','ability-hex':'hex-maniac.ability-hex',
    'scrap-metal':'mechanic.scrap-metal',
    'metamorphosis':c.choice==='transform'?'bug-catcher.metamorphosis':null,
    'forecast-pairing':'parasol-lady.forecast-pairing','forecast-transfer':'parasol-lady.forecast-transfer',
    'current-transfer':'engineer.current-transfer','volt-switch':'engineer.volt-switch',
    'appraise-collection':'collector.appraise-collection','ruin-workshop':'ruin-maniac.workshop',
    'fusion-wicked':'ruin-maniac.shard-fusion',
    'legacy-substitute':'winstrate-family.legacy-substitute','family-memory':'winstrate-family.family-memory','graduate-research':'professor.graduate-research',
    'mass-liberation':'plasma-grunt.mass-liberation','class-loan':c.choice==='borrow'?'rich-kid.loan':null,
    'blackbelt-training':c.choice==='train'?'blackbelt.'+c.kind:null})[c.command];
  if(!id)return result;
  const source=classes.forAbility(game.state,c.playerId,id);
  if(!source?.roleId&&!source?.masterAbilityId)return result;
  const next=result.game,decision=next.undoFoundation.decisions.slice(game.undoFoundation?.decisions.length||0).find(d=>d.playerId===c.playerId);
  if(source.masterAbilityId){
    if(decision)decision.masterAbilityId=id;
    return result;
  }
  if(!decision)return fail('Missing underlying ability decision.');
  commit(game,next,c.playerId,id,decision);
  // A Shelter decision can resume this exact declaration after the Role is spent.
  if(decision.continuation?.forecast)decision.continuation.forecast.roleDeclarationId=decision.actorPatch.after.current.declarationId;
  return result;
}
function commit(game,next,playerId,id,decision){
  const source=classes.forAbility(game.state,playerId,id);
  if(!source?.roleId)return;
  if(!decision||registry[id].copyMode!=='ACTIVE')throw Error('Missing Active Role decision.');
  const before=source.record.actorRoles,after=structuredClone(before);
  after.current.spent=true;
  after.current.declarationId=decision.activityId||decision.boundary?.source?.id||decision.id;
  decision.actorPatch={playerId,kind:source.kind,instanceId:source.instanceId,before,after};
  write(next.state,playerId,source,after);
  const log=next.state.log.find(l=>l.id===decision.id);
  if(log)log.item+=' · Actor Role spent';
}

function snapshotConflict(game,next){
  const extract=s=>Object.fromEntries(Object.entries(s?.classStateByPlayerId||{}).filter(([,r])=>r?.actorRoles)
    .map(([id,r])=>[id,[r.instanceId,r.actorRoles]]));
  if(!equal(extract(game.state),extract(next)))return 'Use the Actor command to change Roles.';
  if(game.state&&(timing.phaseFor(next)!=='start'||key(next)!==key(game.state)||
    timing.phaseStateRecord(next)?.flowState==='gymStart'&&timing.phaseStateRecord(game.state)?.flowState!=='gymStart')){
    if(pending(game.state).length)return 'Finish Casting Call before leaving Gym Start.';
    if(require('./class-supporting-cast').pending(game).length)return 'Finish Supporting Cast before leaving Gym Start.';
  }
  return '';
}
module.exports={execute,reason,reverse,pending,replace,snapshotConflict,commit};

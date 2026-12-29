'use strict';
const {randomUUID}=require('node:crypto'),{isDeepStrictEqual:equal}=require('node:util');
const authority=require('./room-authority.js'),timing=require('./provisional-declaration-runtime.js');
const keys=['players','pokemonRecords','temporaryVendingFollowups','perkSystem'];
const snapshot=s=>require('./temporary-action-commands.js').snapshot(s,keys);
function execute(game,userId,c,now) {
  const fail=(status,error)=>({ok:false,status,error});
  if(!userId)return fail(401,'Sign in to claim the shared reward.');
  if(!authority.controlledTrainerIds(game,userId).includes(c.playerId))return fail(403,'You do not control this Trainer.');
  if(c.command!=='vending-followup' || Object.keys(c).some(k=>!['command','playerId','followupId','pokemonId','perkId','decline','requestId','expectedVersion','clientId'].includes(k))
    || ![c.playerId,c.followupId,c.requestId].every(v=>typeof v==='string' && v.length>0 && v.length<=200)
    || c.pokemonId!==undefined && (typeof c.pokemonId!=='string' || c.pokemonId.length>200)
    || c.perkId!==undefined && (typeof c.perkId!=='string' || c.perkId.length>200)
    || c.decline!==undefined && typeof c.decline!=='boolean')return fail(400,'Invalid shared reward choice.');
  const fingerprint=JSON.stringify([c.playerId,c.followupId,c.pokemonId,c.perkId,Boolean(c.decline)]);
  const prior=game.temporaryOfferReceipts?.find(r=>r.id===c.requestId && r.userId===userId);
  if(prior)return prior.fingerprint===fingerprint?{ok:true,duplicate:true,game,outcome:prior.outcome}:fail(409,'Request ID already used.');
  if(c.expectedVersion!==game.version || !Number.isInteger(c.expectedVersion))return fail(409,'Reload before claiming this reward.');
  const next=structuredClone(game),s=next.state;
  try {
    if(timing.phaseFor(s)!=='action')throw Error('Claim this reward during Action Phase.');
    const followup=s.temporaryVendingFollowups?.find(f=>f.id===c.followupId && f.playerId===c.playerId && f.status==='pending' && ['cosigned','parasite'].includes(f.type));
    if(!followup || !s.actionServiceSessions?.some(v=>v.id===followup.sourceSessionId && v.locationId==='vending-machine' && v.serverOwned && v.status==='completed' && v.offerId===followup.type && v.playerId===followup.sourcePlayerId))throw Error('This shared reward is unavailable.');
    if(followup.type==='parasite' && require('./temporary-vending-rules.js').elapsed(s,followup)>=2)throw Error('This temporary Perk has expired.');
    const gymKey=`${s.series}:G${Number(s.gym)}`;
    if(next.serverLockedTeams?.[gymKey]?.includes(c.playerId) || s.battleTeams?.[gymKey]?.[c.playerId]?.locked)throw Error('Unlock your team before claiming this reward.');
    const before=snapshot(s),pokemon=require('./temporary-action-options.js').reassignmentPokemon(s,c.playerId).find(p=>p.id===c.pokemonId);
    const perks=require('./temporary-vending-perks.js'),perk=followup.type==='parasite'?perks.choices(s,followup).find(d=>d.id===c.perkId):null;
    if(!c.decline && (followup.type==='cosigned'?!pokemon:!perk))throw Error(followup.type==='cosigned'?'Choose an available owned Pokémon.':'Choose an active non-consumable Perk from the source Trainer.');
    const summary=c.decline?'Declined the shared Vending reward.':followup.type==='parasite'?'Copied '+perk.name+' until the original Perk Parasite expiry.':pokemon.name+' now needs 1 fewer Badge (Co-Signed Certification).';
    if(!c.decline && followup.type==='cosigned')(pokemon.effectBuffs ||= []).push({id:randomUUID(),type:'badgeReduction',amount:1,status:'active',duration:'permanent',clearable:true,label:'Co-Signed Certification',sourceType:'location',sourceName:'Vending Machine',sourceEffectId:followup.sourceSessionId,createdAt:now,series:s.series,gym:Number(s.gym)});
    if(!c.decline && followup.type==='parasite')perks.grant(s,c.playerId,perk,followup,now);
    followup.status=c.decline?'declined':'claimed';followup.resolvedAt=now;
    if(!c.decline){if(followup.type==='cosigned')followup.pokemonId=pokemon.id;else followup.perkId=perk.id;}
    const id=randomUUID(),type='undoVendingFollowup';
    (s.log ||= []).unshift({id,playerId:c.playerId,player:s.players.find(p=>p.id===c.playerId)?.name || 'Trainer',category:'action',type:'vending-shared-reward',summary,timestamp:now,series:s.series,gym:s.gym,phase:'action',undoable:true,undoData:{actionType:type,playerId:c.playerId}});
    (next.undoFoundation ||= {decisions:[],requests:[],receipts:[]}).decisions.push({id,type,playerId:c.playerId,series:s.series,gym:s.gym,phaseState:structuredClone(s.phaseState),status:'available',before,after:snapshot(s)});
    if(!c.decline&&followup.type==='cosigned'){
      const grant={playerId:c.playerId,pokemonId:pokemon.id,effectName:'Co-Signed Certification',applicationId:followup.sourceSessionId};
      const tax=require('./perk-tax-collector').collect(next,[grant],now);
      if(tax)next.undoFoundation.decisions.at(-1).taxCollector=tax;
    }
    const outcome={summary};(next.temporaryOfferReceipts ||= []).push({id:c.requestId,userId,fingerprint,outcome});next.version++;next.updatedAt=now;
    return {ok:true,game:next,outcome};
  }catch(error){return fail(409,error.message);}
}
function reason(game,d){return equal(snapshot(game.state),d.after)?'':'Undo later Pokémon or shared-reward changes first.';}
function reverse(game,d){for(const key of keys){if(d.before[key]===null)delete game.state[key];else game.state[key]=structuredClone(d.before[key]);}}
module.exports={execute,reason,reverse};

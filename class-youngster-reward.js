'use strict';
const {Dex}=require('pokemon-showdown');
const {randomUUID}=require('node:crypto');
const equal=require('node:util').isDeepStrictEqual;
const timing=require('./provisional-declaration-runtime');
const teams=require('./team-rule-context');
const levels=require('./perk-party-levels');
const promotion=require('./victory-road-promotion');
const packages=require('./class-type-package');
const resources=require('./class-acquisition-resources');
const speciesFor=name=>Dex.species.get(require('./pokemon-identity').normalizePokemonApiName(name));
const decisions=g=>g.undoFoundation?.decisions||[];
const learnsets=new Map();
function movesFor(name){
  const species=speciesFor(name);
  if(!species.exists)return [];
  if(!learnsets.has(species.id)){
    const speciesData=require('./pokemon-build-data').pokemon[require('./pokemon-identity').normalizePokemonApiName(name)];
    const moves=new Set([...(speciesData?.tmMoves||[]),...(speciesData?.levelUpMoves||[])]);
    for(const entry of Dex.species.getFullLearnset(species.id))
      for(const id of Object.keys(entry.learnset))moves.add(Dex.moves.get(id).name);
    learnsets.set(species.id,[...moves].sort((a,b)=>a.localeCompare(b)));
  }
  return learnsets.get(species.id);
}
function view(game,playerId){
  const s=game.state, row=s?.youngsterGymRewards?.[playerId];
  if(!row||row.gymId!==s.series+':G'+s.gym||timing.phaseStateRecord(s)?.flowState!=='endGym')return null;
  const owned=row.broughtIds.map(id=>teams.findPokemon(s,id)).filter(p=>p&&p.trainerId===playerId);
  const used=kind=>decisions(game).some(d=>d.type==='undoYoungsterReward'&&d.status==='available'&&d.playerId===playerId&&d.series===s.series&&d.kind===kind&&(kind==='breakout-performance'||d.sourceId===row.sourceId));
  const rivals=used('role-model')?[]:row.rivalMvps.map(r=>({...r,moves:movesFor(r.name)})).filter(r=>r.moves.length);
  const allMoves=new Set(rivals.flatMap(r=>r.moves));
  const recipients=rivals.length?owned.map(p=>({id:p.id,name:p.currentSpecies||p.name,moves:require('./frontier-training-commands').options(s,p,{reward:'move'}).map(m=>m.name).filter(m=>allMoves.has(m))})): [];
  const qualified=row.breakoutPokemon||owned.filter(p=>row.breakoutIds.includes(p.id));
  const qualifiers=used('breakout-performance')?[]:qualified.map(p=>{
    const types=p.types||speciesFor(p.currentSpecies||p.name).types||[];
    const classes=promotion.candidates(s,playerId).map(c=>c.name).filter(name=>packages.packageTypes[name]?.some(t=>types.includes(t)));
    const names=new Set(types.flatMap(t=>[t+' Tera Type',packages.crystalForType(t)]));
    const items=require('./shop-data').itemShopData.filter(i=>names.has(i.name)).map(i=>({id:i.id,name:i.name}));
    return {id:p.id,name:p.currentSpecies||p.name,classes,items};
  });
  return rivals.length&&recipients.some(p=>p.moves.length)||qualifiers.length?{playerId,sourceId:row.sourceId,rivals,recipients,qualifiers}:null;
}
function execute(game,user,c,now){
  const fail=(error,status=409)=>({ok:false,status,error});
  if(!user||!require('./room-authority').controlledTrainerIds(game,user).includes(c.playerId))return fail('Only the owning Youngster can claim this reward.',403);
  if(typeof c.requestId!=='string'||!c.requestId.trim()||c.requestId.length>160)return fail('A request ID is required.',400);
  const fingerprint=JSON.stringify([c.command,c.playerId,c.sourceId,c.pokemonId,c.rivalId,c.moves,c.className,c.itemId]);
  const previous=game.playerTeamReceipts?.find(r=>r.requestId===c.requestId&&r.userId===user);
  if(previous)return previous.fingerprint===fingerprint?{ok:true,game,duplicate:true}:fail('Request ID already used.');
  if(c.expectedVersion!==game.version||timing.blockingActivity(game.state))return fail('Refresh and finish any pending Referee choice first.');
  const v=view(game,c.playerId);
  if(!v||v.sourceId!==c.sourceId)return fail('This Gym reward is no longer available.');
  const s=game.state,id=randomUUID(),next={...game,state:{...s}},kind=c.command;
  const d={id,type:'undoYoungsterReward',kind,sourceId:v.sourceId,playerId:c.playerId,status:'available',series:s.series,gym:s.gym};
  let label;
  try{
    if(kind==='role-model'){
      const p=v.recipients.find(p=>p.id===c.pokemonId),r=v.rivals.find(r=>r.pokemonId===c.rivalId);
      const legal=p&&r?r.moves.filter(m=>p.moves.includes(m)):[];
      if(!legal.length||!Array.isArray(c.moves)||c.moves.length!==Math.min(2,legal.length)||new Set(c.moves).size!==c.moves.length||c.moves.some(m=>!legal.includes(m)))return fail('Choose the rival MVP, a brought Pokémon and distinct eligible moves.');
      const mon=teams.findPokemon(s,p.id);
      const buff={id:id+':moves',type:'moveGrant',mode:'specific-moves',moveNames:[...c.moves],sourceType:'class-role-model',sourceName:'Role Model',sourceLabel:'Role Model',sourceEffectId:id,sourcePlayerId:c.playerId,classInstanceId:s.youngsterGymRewards[c.playerId].classInstanceId,pokemonRecordId:p.id,duration:'permanent',status:'active',clearable:true,series:s.series,gym:s.gym,createdAt:now,label:'Role Model: '+c.moves.join(', ')};
      d.change={pokemonId:p.id,rental:!(s.pokemonRecords||[]).some(p=>p.id===mon.id),hadBuffs:Object.hasOwn(mon,'effectBuffs'),remove:[],add:[buff]};
      next.state=levels.apply(s,[d.change]);
      require('./trainer-coin-progress').captureCustomizationChanges(next.state,d,[d.change],now);
      require('./perk-tax-collector').recordDevelopment(next,[d.change],d,now);
      require('./class-copy-customization').captureChanges(next,[d.change],now);
      label=p.name+' learned '+c.moves.join(' and ')+' through Role Model.';
    }else{
      const q=v.qualifiers.find(q=>q.id===c.pokemonId);
      if(!q||Boolean(c.className)===Boolean(c.itemId))return fail('Choose one Breakout Performance reward.');
      if(c.className){
        if(!q.classes.includes(c.className))return fail('Choose a connected eligible Class.');
        require('./class-promotion-reward').apply(game,next,d,c.className,now);
        label='Promoted into '+c.className+' through Breakout Performance.';
      }else{
        if(!q.items.some(i=>i.id===c.itemId))return fail('Choose a connected Tera Type or Z-Crystal.');
        const product=require('./shop-data').itemShopData.find(i=>i.id===c.itemId);
        const item={...structuredClone(product),id:randomUUID(),catalogId:product.id,type:'ITEM',sourceType:'class-breakout-performance',sourceEventId:id};
        next.state.players=s.players.map(p=>p.id===c.playerId?{...p,inventory:[...(p.inventory||[]),item]}:p);
        d.resources=resources.capture(s,next.state,c.playerId);label='Received '+product.name+' from Breakout Performance.';
      }
    }
  }catch(e){return fail(e.message);}
  const reward=s.youngsterGymRewards[c.playerId];
  next.state.youngsterGymRewards={...s.youngsterGymRewards,[c.playerId]:{...reward,[kind]:id}};
  next.state.log=[{id,type:kind,category:'classes',action:'class',playerId:c.playerId,playerIds:[c.playerId],series:s.series,gym:s.gym,phase:'shop',timestamp:now,undoable:true,item:label},...(next.state.log||[])];
  next.undoFoundation={requests:[],receipts:[],...game.undoFoundation,decisions:[...decisions(game),d]};
  next.playerTeamReceipts=[...(game.playerTeamReceipts||[]),{userId:user,requestId:c.requestId,fingerprint}];
  next.version++;next.updatedAt=now;return {ok:true,game:next};
}
function reason(game,d){
  if(game.state.series!==d.series||game.state.gym!==d.gym)return 'Restore the reward Gym before undoing.';
  if(game.state.youngsterGymRewards?.[d.playerId]?.[d.kind]!==d.id)return 'Restore the original Gym reward first.';
  if(d.promotion)return promotion.reason(game.state,d.promotion);
  if(d.resources)return resources.reason(game.state,d.resources);
  try{levels.apply(game.state,[d.change],true);return '';}catch(e){return e.message;}
}
function reverse(game,d){
  if(d.promotion)require('./class-promotion-reward').reverse(game,d);
  else game.state=d.resources?resources.reverse(game.state,d.resources):levels.apply(game.state,[d.change],true);
  const reward={...game.state.youngsterGymRewards[d.playerId]};
  delete reward[d.kind];
  game.state={...game.state,youngsterGymRewards:{...game.state.youngsterGymRewards,[d.playerId]:reward}};
}
function pendingRoleModel(game){
  return Object.keys(game.state?.youngsterGymRewards||{}).find(id=>view(game,id)?.recipients.some(p=>p.moves.length));
}
function snapshotConflict(game,incoming){
  if(!game.state)return '';
  const grants=s=>new Map([...(s.pokemonRecords||[]),...teams.rentals(s)].flatMap(p=>{
    const buffs=(p.effectBuffs||[]).filter(b=>b.sourceType==='class-role-model');
    return buffs.length?[[p.id,buffs]]:[];
  }));
  if(!equal(grants(game.state),grants(incoming)))return 'Role Model development requires server resolution.';
  if(game.state.series!==incoming.series||game.state.gym!==incoming.gym||timing.phaseStateRecord(incoming)?.flowState!=='endGym'){
    if(pendingRoleModel(game))return 'Choose the pending Role Model moves in Shopping first.';
  }
  return '';
}
module.exports={view,execute,reason,reverse,snapshotConflict,pendingRoleModel};

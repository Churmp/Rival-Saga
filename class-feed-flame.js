'use strict';
const {randomUUID}=require('node:crypto'),equal=require('node:util').isDeepStrictEqual;
const teams=require('./team-rule-context'),evidence=require('./class-feed-flame-evidence');
const uses=s=>s.feedFlameUses||[];
const current=(s,r,id)=>r.playerId===id&&r.series===s.series&&Number(r.gym)===Number(s.gym);
function eggMoves(s,p){
  const dex=require('pokemon-showdown').Dex,identity=require('./pokemon-identity');
  let species=dex.species.get(identity.normalizePokemonApiName(p.currentSpecies||p.name));
  const names=new Set(),visited=new Set();
  while(species.exists&&!visited.has(species.id)){
    visited.add(species.id);
    for(const [id,sources] of Object.entries(dex.species.getLearnsetData(species.id).learnset||{}))
      if(sources.some(source=>/^\d+E/.test(source)))names.add(dex.moves.get(id).name);
    species=dex.species.get(species.prevo);
  }
  return require('./frontier-training-commands').options(s,p,{id:'move-injection',reward:'move'})
    .filter(m=>names.has(m.name)).map(m=>({name:m.name,type:dex.moves.get(m.name).type,description:dex.moves.get(m.name).shortDesc}))
    .sort((a,b)=>a.name.localeCompare(b.name));
}
function context(game,playerId){
  const s=game.state,source=require('./class-ability-source').forAbility(s,playerId,'firebreather.feed-the-flame');
  if(!source?.record||require('./provisional-declaration-runtime').phaseFor(s)!=='battle-results')return null;
  const captured=evidence.completed(game,playerId);if(!captured||!captured.count)return null;
  const all=[...(s.pokemonRecords||[]),...teams.rentals(s)];
  const pokemon=teams.battleRoster(s,playerId).filter(p=>captured.recipientPokemonIds.includes(p.id)&&all.filter(q=>q.id===p.id).length===1);
  return {source,captured,pokemon};
}
function view(game,playerId){
  if(!game.state)return null;
  if(uses(game.state).some(r=>current(game.state,r,playerId)))return null;
  const c=context(game,playerId);if(!c)return null;
  return {playerId,count:c.captured.count,incinerate:c.captured.thresholds.incinerate,
    pokemon:c.pokemon.map(p=>({pokemonId:p.id,name:p.currentSpecies||p.name,moves:c.captured.thresholds.eggMove?eggMoves(game.state,p):[]})),
    eggMove:c.captured.thresholds.eggMove};
}
function checkpoint(s,id,ids){return structuredClone({pokemon:ids.map(pokemonId=>teams.findPokemon(s,pokemonId)),
  tokens:s.players.flatMap(p=>(p.inventory||[]).filter(i=>i.sourceType==='class-feed-flame'&&i.sourceId===id).map(item=>({playerId:p.id,item}))),
  use:uses(s).find(r=>r.id===id)||null});}
function execute(game,userId,c,now=new Date().toISOString()){
  const fail=(error,status=409)=>({ok:false,status,error});
  if(!userId)return fail('Sign in before receiving rewards.',401);
  if(!require('./room-authority').controlledTrainerIds(game,userId).includes(c.playerId))return fail('Only this Trainer may choose their rewards.',403);
  if(c.command!=='feed-flame'||typeof c.requestId!=='string'||!c.requestId.trim()||c.requestId.length>160
    ||['levelPokemonId','movePokemonId','move'].some(k=>c[k]!==undefined&&typeof c[k]!=='string'))return fail('Choose valid Feed The Flame rewards.',400);
  const fingerprint=JSON.stringify([c.playerId,c.levelPokemonId||'',c.movePokemonId||'',c.move||'']);
  const prior=(game.feedFlameReceipts||[]).find(r=>r.userId===userId&&r.requestId===c.requestId);
  if(prior)return prior.fingerprint===fingerprint?{ok:true,duplicate:true,game}:fail('This request belongs to another reward choice.');
  if(!Number.isInteger(c.expectedVersion)||c.expectedVersion!==game.version)return fail('Refresh before choosing rewards.');
  const ctx=context(game,c.playerId),v=view(game,c.playerId);
  if(!ctx||!v)return fail('Feed The Flame is unavailable or already received this Gym.');
  if(require('./provisional-declaration-runtime').blockingActivity(game.state))return fail('Finish the pending interaction first.');
  const level=ctx.pokemon.find(p=>p.id===c.levelPokemonId),moveTarget=ctx.pokemon.find(p=>p.id===c.movePokemonId);
  if(v.pokemon.length?!level:Boolean(c.levelPokemonId))return fail('Choose an eligible brought Pokémon for the Level reward.');
  const moveOptions=v.pokemon.filter(p=>p.moves.length);
  if(moveOptions.length?!moveOptions.some(p=>p.pokemonId===c.movePokemonId&&p.moves.some(m=>m.name===c.move)):Boolean(c.movePokemonId||c.move))return fail('Choose a legal Egg Move and recipient.');
  const id='feed-flame:'+randomUUID(),ids=[...new Set([level?.id,moveTarget?.id].filter(Boolean))];
  const next={...game,state:{...game.state,players:game.state.players.map(p=>({...p,inventory:[...(p.inventory||[])]})),
    feedFlameUses:[...uses(game.state)],log:[...(game.state.log||[])]},
    feedFlameReceipts:[...(game.feedFlameReceipts||[])],undoFoundation:{...(game.undoFoundation||{requests:[],receipts:[]}),decisions:[...(game.undoFoundation?.decisions||[])]}};
  const before=checkpoint(next.state,id,ids),changes=ids.map(pokemonId=>{
    const p=teams.findPokemon(next.state,pokemonId),base={sourceType:'class-feed-flame',sourceName:'Feed The Flame',sourceEffectId:id,
      sourcePlayerId:c.playerId,pokemonRecordId:p.id,classInstanceId:ctx.source.instanceId,classSourceKind:ctx.source.kind,
      duration:'permanent',status:'active',clearable:true,series:game.state.series,gym:Number(game.state.gym),createdAt:now};
    return {pokemonId,rental:!game.state.pokemonRecords.some(p=>p.id===pokemonId),hadBuffs:Object.hasOwn(p,'effectBuffs'),remove:[],add:[
      ...(level?.id===pokemonId?[{...base,id:id+':level',type:'levelBonus',amount:1,label:'Feed The Flame +1 Level'}]:[]),
      ...(moveTarget?.id===pokemonId?[{...base,id:id+':move',type:'moveGrant',mode:'specific-moves',moveNames:[c.move],sourceLabel:'Feed The Flame',label:'Feed The Flame: '+c.move}]:[])]};
  });
  try{
    next.state=require('./perk-party-levels').apply(next.state,changes);
    for(let i=0;i<v.incinerate;i++)require('./token-inventory-grant').grant(next.state,{playerId:c.playerId,catalogId:'incinerate',sourceId:id,sourceType:'class-feed-flame'},now);
  }catch(error){return fail(error.message);}
  const s=next.state;
  s.feedFlameUses.push({id,playerId:c.playerId,series:s.series,gym:Number(s.gym),classInstanceId:ctx.source.instanceId,classSourceKind:ctx.source.kind,
    historicalBattleSourceId:ctx.captured.sourceId,evidence:ctx.captured,levelPokemonId:level?.id||'',movePokemonId:moveTarget?.id||'',move:c.move||'',incinerate:v.incinerate});
  s.log.unshift({id,type:'feed-flame',action:'class',category:'classes',playerId:c.playerId,playerIds:[c.playerId],series:s.series,gym:s.gym,phase:'battle-results',timestamp:now,undoable:true,
    item:'Feed The Flame: '+[level?`${level.name} +1 Level`:'No eligible Level recipient',moveTarget?`${moveTarget.name}: ${c.move}`:'',v.incinerate?`${v.incinerate} Incinerate Token${v.incinerate===1?'':'s'}`:''].filter(Boolean).join(' · ')});
  next.undoFoundation.decisions.push({id,type:'undoFeedFlame',playerId:c.playerId,series:s.series,gym:Number(s.gym),status:'available',pokemonIds:ids,
    historicalBattleSourceId:ctx.captured.sourceId,before,after:checkpoint(s,id,ids)});
  require('./trainer-coin-progress').captureCustomizationChanges(s,next.undoFoundation.decisions.at(-1),changes,now);
  try{require('./perk-tax-collector').recordDevelopment(next,changes,next.undoFoundation.decisions.at(-1),now);
    require('./class-copy-customization').captureChanges(next,changes,now);}
  catch(error){return fail(error.message);}
  next.feedFlameReceipts.push({userId,requestId:c.requestId,fingerprint});next.version++;next.updatedAt=now;return {ok:true,game:next};
}
function reason(game,d){
  const s=game.state;
  if(s.series!==d.series||Number(s.gym)!==d.gym||require('./provisional-declaration-runtime').phaseFor(s)!=='battle-results'
    ||require('./completed-battle-targets').sourceId(game.latestCompletedBattleTargets)!==d.historicalBattleSourceId
    ||!equal(checkpoint(s,d.id,d.pokemonIds),d.after))return 'Undo later changes to the reward Pokémon or Incinerate Tokens before correcting Feed The Flame.';
  return '';
}
function reverse(game,d){
  for(const before of d.before.pokemon){
    const p=teams.findPokemon(game.state,before.id);
    game.state=require('./perk-party-levels').apply(game.state,[{pokemonId:p.id,rental:!game.state.pokemonRecords.some(r=>r.id===p.id),
      remove:(p.effectBuffs||[]).map((buff,index)=>({buff,index})),add:structuredClone(before.effectBuffs||[])}]);
    if(!Object.hasOwn(before,'effectBuffs'))delete teams.findPokemon(game.state,p.id).effectBuffs;
  }
  game.state.players=game.state.players.map(p=>({...p,inventory:(p.inventory||[]).filter(i=>!(i.sourceType==='class-feed-flame'&&i.sourceId===d.id))}));
  game.state.feedFlameUses=uses(game.state).filter(r=>r.id!==d.id);
}
function snapshotConflict(game,incoming){
  const previous=game.state||{};
  if(!equal(uses(previous),uses(incoming)))return 'Feed The Flame rewards require their server command.';
  const grants=s=>[...(s.pokemonRecords||[]),...teams.rentals(s)].flatMap(p=>(p.effectBuffs||[]).filter(b=>b.sourceType==='class-feed-flame').map(b=>[p.id,b]));
  if(!equal(grants(previous),grants(incoming)))return 'Feed The Flame development requires authoritative resolution or host undo.';
  if(incoming.series===previous.series&&Number(incoming.gym)===Number(previous.gym)&&uses(previous).some(r=>current(previous,r,r.playerId)
    &&!equal(evidence.completed({...game,state:incoming},r.playerId),r.evidence)))return 'Undo Feed The Flame before changing its completed Battle evidence.';
  return '';
}
module.exports={context,view,execute,reason,reverse,snapshotConflict,eggMoves};

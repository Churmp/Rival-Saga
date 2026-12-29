'use strict';
const equal=require('node:util').isDeepStrictEqual;
const lucky=require('./perk-lucky-break');
const draft=require('./victory-road-token-draft');
const candy=require('./victory-road-candy');
const pokemon=require('./victory-road-single-reroll');
const commands=['use-batch-lucky','choose-batch-lucky','undo-batch-lucky'];
const sources={
  pokemon:{field:'pokemonBatch',revision:'pokemonRevision',accepted:'pokemonAcceptedAt'},
  'token-draft':{field:'tokenDraft',revision:'tokenDraftRevision',accepted:'tokenDraftAcceptedAt',
    draw:draft.draw,valid:draft.valid},
  candy:{field:'candyBatch',revision:'candyRevision',accepted:'candyAcceptedAt',
    draw:(_,rng)=>candy.draw(rng),valid:(_,batch)=>candy.valid(batch)}
};
const pending=roll=>!!roll.luckyBatch&&roll.luckyBatch.kept===undefined;
function decision(game,roll,stage){
  const spec=sources[stage];
  if(!spec||!roll[spec.field]||roll[spec.accepted]||roll.rewardStatus!=='pending')return;
  const revision=roll[spec.revision]||1;
  const windows=(game.postRollWindows||[]).filter(w=>w.source.kind==='victory-road'&&w.source.rollId===roll.id&&w.source.stage===stage);
  const w=windows[0];
  if(windows.length>1||w&&(w.status!=='decision'||w.pendingEffectId||w.revision!==revision))return;
  const effects=w?.resolvedEffects.length||0,use=roll.luckyBatch;
  if(use&&(use.stage!==stage||use.effects!==effects||revision!==use.revision+(use.kept===1?1:0)))return;
  // Replay is private. A correction never generates another candidate for this revision.
  const key=JSON.stringify(['lucky-batch',roll.id,stage,use?.revision??revision]);
  return {spec,revision,effects,w,key};
}
function replayKey(key,slot){
  return slot===undefined?key:key+'-slot-'+slot;
}
// Selecting a different Pokémon after a correction reuses the random samples.
// Each slot retains its exact option, including all Moves or Abilities on that Pokémon.
function generate(next,roll,d,slot,rng){
  const original=roll[d.spec.field];
  if(slot===undefined)return [original,d.spec.draw(roll,rng)];
  const key=d.key+'-samples',samples=[...(next.postRollReplay[key]||[])];
  let cursor=0;
  const draw=()=>{
    if(cursor===samples.length)samples.push(rng?rng():require('node:crypto').randomInt(0x100000000)/0x100000000);
    return samples[cursor++];
  };
  next.postRollReplay[key]=samples;
  return [original,pokemon.draw(next.state,roll,slot,draw)];
}
function valid(state,roll,spec,saved,slot){
  if(saved?.length!==2||!equal(roll[spec.field],saved[roll.luckyBatch?.kept??0]))return false;
  if(slot===undefined)return saved.every(batch=>spec.valid(roll,batch));
  const before={...roll,pokemonBatch:saved[0]};
  return require('./victory-road-pokemon').valid(state,before,saved[0])&&pokemon.valid(state,before,saved[1],slot);
}
function view(game,roll,stage,owner,host){
  const d=decision(game,roll,stage);
  if(!d)return {};
  if(!roll.luckyBatch)return owner&&lucky.availableForPlayer(game.state,roll.playerId)?{canUseBatchLucky:true}:{};
  const result=host?{canUndoBatchLucky:true}:{};
  if(pending(roll)){
    result.waitingBatchLucky=true;
    if(owner){
      const slot=roll.luckyBatch.slot,saved=game.postRollReplay?.[replayKey(d.key,slot)];
      if(stage==='pokemon'){
        result.luckyBatches=saved?.map(batch=>{
          const row=batch.options[slot];
          return row.choices?.map(choice=>choice.name)||[row.name];
        });
        result.luckyRecipient=roll.pokemonBatch.options[slot].name;
        result.luckyCustomization=!!roll.pokemonBatch.options[slot].choices;
        return result;
      }
      const name=id=>require('./token-effect-contract').definitionFor(id)?.name||'Unavailable Token';
      result.luckyBatches=saved?.map(batch=>batch.map(name));
      result.luckyPicks=stage==='token-draft'?draft.count(roll):0;
    }
  }
  return result;
}
function apply(game,value,command,now,rng){
  const {roll}=value,stage=command.spinStage,index=command.optionIndex;
  const d=decision(game,roll,stage);
  const target=stage==='pokemon'&&command.command==='use-batch-lucky';
  if(!d||command.tokenId!==undefined||!commands.includes(command.command)||
    (command.command==='choose-batch-lucky'?![0,1].includes(index):!target&&index!==undefined))
    throw Error('Choose a complete pending Lucky Break batch.');
  const {spec,w,effects}=d;
  const slot=target?pokemon.index(roll,index):roll.luckyBatch?.slot;
  const key=replayKey(d.key,slot);
  const updated={...roll},next={...game};
  let saved=game.postRollReplay?.[key],revision=d.revision;
  if(command.command==='use-batch-lucky'){
    if(roll.luckyBatch)throw Error('Lucky Break was already used.');
    next.state=lucky.spendWheel(game.state,roll);
    next.postRollReplay={...game.postRollReplay};
    // A host may undo Screech and retain a different result at the same
    // revision. Keep the saved spare, never the discarded baseline.
    if(saved&&!equal(saved[0],roll[spec.field])){
      saved=slot===undefined?[roll[spec.field],saved[1]]:generate(next,roll,d,slot,rng);
      next.postRollReplay[key]=saved;
    }else if(!saved){
      saved=generate(next,roll,d,slot,rng);
      next.postRollReplay[key]=saved;
    }
    updated.luckyBatch={stage,revision,effects,...(target?{slot}:{})};
  }else if(!roll.luckyBatch)throw Error('No Lucky Break comparison is pending.');
  if(!valid(game.state,roll,spec,saved,slot))throw Error('Restore the saved Lucky Break offers first.');
  if(command.command==='choose-batch-lucky'){
    if(!pending(roll))throw Error('This comparison is finished.');
    updated.luckyBatch={...roll.luckyBatch,kept:index};
    updated[spec.field]=structuredClone(saved[index]);
    if(index===1)revision++;
  }else if(command.command==='undo-batch-lucky'){
    if(pending(roll)){
      delete updated.luckyBatch;
      next.state=lucky.restoreWheel(game.state,roll);
    }else{
      const {kept,...use}=roll.luckyBatch;
      updated[spec.field]=structuredClone(saved[0]);
      updated.luckyBatch=use;
      revision=use.revision;
    }
  }
  // A new result advances the existing response window without reopening prior wheel stages.
  if(revision!==d.revision){
    updated[spec.revision]=revision;
    if(w)next.postRollWindows=game.postRollWindows.map(row=>row===w?{...w,revision}:row);
  }
  const ledger=game.victoryRoad;
  const event={id:command.requestId,type:command.command,rollId:roll.id,playerId:roll.playerId,stage,revision,createdAt:now};
  next.victoryRoad={...ledger,rolls:ledger.rolls.map(r=>r.id===roll.id?updated:r),events:[...ledger.events,event]};
  return next;
}
module.exports={commands,pending,view,apply};

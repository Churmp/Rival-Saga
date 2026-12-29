'use strict';

const authority=require('./room-authority');
const classes=require('./class-ability-source');
const {usedThisGym}=require('./class-appraisal');
const {forOwner}=require('./effect-availability');
const manual=require('./class-manual-usage');
const registry=require('./class-copy-registry');
const trackB=require('./class-track-b-guidance');
const trackC=require('./class-track-c-guidance');
const trackD=require('./class-track-d-guidance');
const trackA=require('./class-track-a-guidance');

// Public usage comes only from revealed Class records. Never aggregate private
// rows: even the number of prompts can identify an unrevealed opportunity.
function publicUsage(game){
  const state=game.state,usage=[],gymKey=state.series+':G'+state.gym;
  for(const {id} of state.players||[]){
    for(const source of classes.sourcesForPlayer(state,id)){
      const {kind,className,record}=source;
      if(!record)continue;
      usage.push(...trackA.publicRows(game,id,source));
      usage.push(...trackB.publicRows(game,id,kind,className));
      usage.push(...trackC.publicRows(game,id,source));
      usage.push(...trackD.publicRows(game,id,source));
      for(const ability of manual.abilities){
        if(registry[ability].className===className)
          usage.push({playerId:id,kind,key:'class:'+ability,...manual.usage(game,id,ability)});
      }
      if(className==='Collector'){
        const used=usedThisGym(game,id);
        usage.push({playerId:id,kind,key:'class:collector.appraise-collection',used,
          maximumCharges:1,remainingCharges:used?0:1});
      }
      if(className==='Ace Trainer'&&record.presenceGymKey===gymKey){
        const remainingCharges=record.presence,wins=record.presencePreviousWins;
        if(!Number.isInteger(remainingCharges)||remainingCharges<0||remainingCharges>2)continue;
        const row={playerId:id,kind,key:'class:ace-trainer.untouchable',remainingCharges};
        // An expired counter is zero even if it was never spent. Older records
        // can lack the opening award history altogether.
        if(record.presenceExpiredGymKey!==gymKey&&Number.isInteger(wins)&&wins>=0)
          row.used=remainingCharges<Math.min(2,Math.floor(wins/2));
        usage.push(row);
      }
    }
  }
  return usage;
}

function project(game,userId,appraisals,offers){
  const now=new Date().toISOString(),byPlayer=[],usage=publicUsage(game);
  // Temporary host control permits specific commands, not private inspection.
  for(const id of authority.controlledTrainerIds(game,userId)){
    const view=forOwner(game,userId,id,now,{previewOnly:true,appraisals});
    if(!view)continue;
    const rows=view.rows.map(({key,status,reason,remainingCharges,maximumCharges,bonuses,actorRole})=>({
      key,status,reason,...(actorRole?{actorRole:true}:{}),...(Number.isInteger(remainingCharges)?{remainingCharges}:{}),
      // Role cards do not inherit a public Class usage row.
      ...(actorRole&&Number.isInteger(maximumCharges)?{maximumCharges}:{}),
      ...(bonuses?{bonuses:bonuses.map(({pokemonId,amount})=>({pokemonId,amount}))}:{})
    }));
    rows.push(...trackA.ownerRows(game,id,offers,rows,usage),...trackB.ownerRows(game,id,offers,usage,userId,rows));
    rows.push(...trackD.ownerRows(game,id,offers,usage));
    rows.push(...trackC.ownerRows(game,id,offers,usage,userId,rows));
    if(rows.length)byPlayer.push({playerId:id,rows});
  }
  return {version:game.version,usage,byPlayer};
}

module.exports={project};

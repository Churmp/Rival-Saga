'use strict';
const {isDeepStrictEqual:equal}=require('node:util');
const {randomUUID}=require('node:crypto');
const history=require('./completed-battle-targets');
const timing=require('./provisional-declaration-runtime');
const authority=require('./room-authority');
const levels=require('./perk-party-levels');
const weather={raindance:'Rain',sunnyday:'Sun',sandstorm:'Sandstorm',snowscape:'Snow',
  primordialsea:'Heavy rain',desolateland:'Harsh sunlight',deltastream:'Strong winds',hail:'Hail'};
const current=(game,id)=>game.castformForecastReports?.find(r=>r.playerId===id&&r.series===game.state.series&&r.gym===Number(game.state.gym));
function context(game,id){
  const s=game.state,source=require('./class-ability-source').forAbility(s,id,'parasol-lady.castform-forecast');
  if(!source?.record||timing.phaseFor(s)!=='battle-results')return;
  const dex=require('pokemon-showdown').Dex,identity=require('./pokemon-identity');
  const targets=require('./team-rule-context').activeRoster(s,id).filter(p=>!p.rental&&
    dex.species.get(identity.normalizePokemonApiName(p.currentSpecies||p.name)).baseSpecies==='Castform')
    .map((p,i)=>({id:p.id,name:p.nickname||p.currentSpecies||p.name,origin:p.source||'',number:i+1}));
  if(!targets.length)return;
  const completed=history.completionCandidate(game,s.series,s.gym);
  if(!completed.ok||!equal(completed.source,game.latestCompletedBattleTargets))return;
  const battles=s.battleRecords.filter(b=>!b.undone&&completed.source.battleRecordIds.includes(b.id)&&
    (b.player1Id===id||b.player2Id===id)).map(b=>({id:b.id,opponentId:b.player1Id===id?b.player2Id:b.player1Id}));
  if(!battles.length)return;
  const battlesId=history.sourceId(completed.source);
  // A different Casting Call on the same Actor instance cannot approve an old report.
  const role=source.roleId?{roleId:source.roleId,origin:source.record.actorRoles.current.origin}:null;
  const sourceId=role?JSON.stringify([battlesId,role.origin]):battlesId;
  return {playerId:id,targets,battles,weather,sourceId,instanceId:source.instanceId,...(role?{role}:{})};
}
function blocksExit(game){
  return game.state.players.some(p=>{
    const row=current(game,p.id);
    return row?row.status==='pending':!!context(game,p.id);
  });
}
function view(game,userId){
  const choices=[],reports=[],controlled=authority.controlledTrainerIds(game,userId);
  for(const {id} of game.state.players){
    const row=current(game,id);
    if(row?.status==='pending'&&userId&&authority.ownerId(game)===userId)reports.push({...row,weather});
    if(!row&&controlled.includes(id)){
      const c=context(game,id);
      if(c)choices.push(c);
    }
  }
  return {choices,reports};
}
function execute(game,userId,c,now=new Date().toISOString()){
  const fail=(error,status=409)=>({ok:false,error,status});
  const {choice,playerId,requestId}=c;
  if(c.command!=='castform-forecast'||!['report','return','confirm'].includes(choice)||typeof requestId!=='string'||!requestId.trim()||requestId.length>160)return fail('Invalid forecast request.',400);
  if(!userId||!(choice==='report'?authority.controlledTrainerIds(game,userId).includes(playerId):authority.ownerId(game)===userId))return fail('Only the owner reports weather and only the host reviews it.',403);
  const fingerprint=JSON.stringify([choice,playerId,c.reportId,c.pokemonId,c.observations,c.sourceId,c.instanceId]);
  const receipt=game.castformForecastReceipts?.find(r=>r.userId===userId&&r.requestId===requestId);
  if(receipt)return receipt.fingerprint===fingerprint?{ok:true,game,duplicate:true}:fail('This request already belongs to another report.');
  const s=game.state,previous=current(game,playerId);
  if(c.expectedVersion!==game.version||timing.phaseFor(s)!=='battle-results'||timing.blockingActivity(s))return fail('Refresh Battle Results and finish pending interactions first.');
  if(choice==='report'?!!previous:!previous||previous.status!=='pending'||previous.id!==c.reportId)return fail('Refresh this weather report.');
  const ctx=context(game,playerId),selection=previous||c;
  if(choice!=='return'&&(!ctx||selection.sourceId!==ctx.sourceId||selection.instanceId!==ctx.instanceId))return fail('The Class or completed battles changed. Return the report for correction.');
  const id='castform-forecast:'+randomUUID();
  const decision={id,type:'undoCastformForecast',playerId,series:s.series,gym:Number(s.gym),before:previous||null,after:null,status:'available'};
  const next={...game,state:{...s}};
  let item='Castform Forecast returned for correction.';
  if(choice!=='return'){
    const observations=selection.observations;
    if(!Array.isArray(observations)||observations.length>ctx.battles.length*Object.keys(weather).length||
      observations.some(row=>!row||typeof row.weather!=='string'||!Object.hasOwn(weather,row.weather)||!ctx.battles.some(b=>b.id===row.battleId)))return fail('Report weather only from your completed battles.');
    const unique=[...new Set(observations.map(o=>o.weather))];
    const target=ctx.targets.find(p=>p.id===selection.pokemonId);
    if(unique.length&&(!target||s.pokemonRecords.filter(p=>p.id===target.id).length!==1))return fail('Choose one owned Castform on your Active Roster.');
    if(choice==='report'){
      decision.after={id,playerId,series:s.series,gym:Number(s.gym),status:'pending',sourceId:ctx.sourceId,instanceId:ctx.instanceId,
        ...(ctx.role?{role:ctx.role}:{}),
        pokemonId:unique.length?target.id:'',target:unique.length?target:null,battles:ctx.battles,
        observations:observations.map(({battleId,weather})=>({battleId,weather})),conditions:unique};
      item='Castform Forecast submitted for review.';
    }else{
      if(!equal(ctx.battles,previous.battles))return fail('The matchups changed. Return the report for correction.');
      decision.after={...previous,status:'confirmed',confirmedAt:now};
      item='Castform Forecast confirmed with no weather.';
      if(unique.length){
        const amount=unique.length*2;
        const buff={id:id+':levels',type:'levelBonus',amount,label:'Castform Forecast +'+amount+' Levels',
          sourceType:'class-castform-forecast',sourceName:'Castform Forecast',sourceEffectId:id,sourcePlayerId:playerId,
          classInstanceId:ctx.instanceId,...(ctx.role?{roleId:ctx.role.roleId}:{}),pokemonRecordId:target.id,duration:'permanent',status:'active',clearable:true,series:s.series,gym:s.gym,createdAt:now};
        decision.change={pokemonId:target.id,hadBuffs:!!s.pokemonRecords.find(p=>p.id===target.id).effectBuffs,add:[buff],remove:[]};
        next.state=levels.apply(s,[decision.change]);
        try{
          const tax=require('./perk-tax-collector').collect(next,[{buff,pokemonId:target.id,effectName:'Castform Forecast',applicationId:id}],now);
          if(tax)decision.taxCollector=tax;
        }catch(error){return fail(error.message);}
        item='Castform Forecast granted '+target.name+' +'+amount+' Levels for '+unique.map(key=>weather[key]).join(', ')+'.';
      }
    }
  }
  next.castformForecastReports=(game.castformForecastReports||[]).filter(row=>row!==previous);
  if(decision.after)next.castformForecastReports.push(decision.after);
  next.state.log=[{id,type:'castform-forecast',action:'class',category:'classes',playerId,series:s.series,gym:s.gym,phase:'battle-results',timestamp:now,undoable:true,item},...(s.log||[])];
  next.undoFoundation={requests:[],receipts:[],...game.undoFoundation,decisions:[...(game.undoFoundation?.decisions||[]),decision]};
  next.castformForecastReceipts=[...(game.castformForecastReceipts||[]),{userId,requestId,fingerprint}];
  next.version++;next.updatedAt=now;
  return {ok:true,game:next};
}
function reason(game,d){
  const s=game.state;
  if(s.series!==d.series||Number(s.gym)!==d.gym||timing.phaseFor(s)!=='battle-results'||!equal(current(game,d.playerId)||null,d.after))return 'Undo later forecast or phase changes first.';
  if(d.change){
    if(!require('./team-rule-context').activeRoster(s,d.playerId).some(p=>p.id===d.change.pokemonId))return 'Restore the original Castform first.';
    try{levels.apply(s,[d.change],true);}catch(error){return error.message;}
  }
  return '';
}
function reverse(game,d){
  if(d.change)game.state=levels.apply(game.state,[d.change],true);
  const row=current(game,d.playerId);
  game.castformForecastReports=game.castformForecastReports.filter(r=>r!==row);
  if(d.before)game.castformForecastReports.push(d.before);
}
function snapshotConflict(game,incoming){
  const grants=s=>new Map((s?.pokemonRecords||[]).flatMap(p=>{
    const rows=(p.effectBuffs||[]).filter(b=>b.sourceType==='class-castform-forecast');
    return rows.length?[[p.id,rows]]:[];
  }));
  return equal(grants(game.state),grants(incoming))?'':'Castform Forecast Levels require server resolution.';
}
module.exports={context,view,blocksExit,execute,reason,reverse,snapshotConflict};

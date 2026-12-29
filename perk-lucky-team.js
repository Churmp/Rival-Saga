'use strict';
const equal=require('node:util').isDeepStrictEqual;
const {randomUUID}=require('node:crypto');
const lucky=require('./perk-lucky-break');
const commands=['lucky-team','keep-team-original','keep-team-reroll'];
const format=ref=>ref.kind==='format-replacement';
const adapter=ref=>format(ref)?require('./post-roll-format-replacement'):require('./post-roll-battle-draft');
const windowFor=(g,ref)=>g.postRollWindows?.find(w=>equal(w.source,ref));
const pending=(g,ref)=>windowFor(g,ref)?.status==='lucky';
function result(ref,r,index){
  return format(ref)?(index?r.additionalFormats?.[index-1]:r.draws.at(-1).result):
    (index?r.additionalBatches?.[ref.playerId]?.[index-1]:r.offers[ref.playerId]);
}
function name(ref,value){
  return require('./class-screech-team').describe(ref,value).name;
}
function eligible(s,ref,r,index){
  const owner=format(ref)?r.playerId:ref.playerId;
  const stamp=index?(format(ref)?r.additionalLucky:r.additionalLucky?.[owner])?.[index-1]:
    format(ref)?r.luckyEligible:r.luckyEligible?.[owner];
  return stamp?.series===s.series&&stamp.gym===Number(s.gym)&&!!result(ref,r,index)&&
    lucky.availableForPlayer(s,owner);
}
function view(g,ref,r,index=0){
  const w=windowFor(g,ref);
  if(w?.status==='lucky')return w.comparison.index===index?
    {original:name(ref,w.comparison.original),challenger:name(ref,w.comparison.challenger)}:{waiting:true};
  if(w&&w.status!=='decision')return;
  if((format(ref)?r.status==='review':!r.sealed?.[ref.playerId])&&eligible(g.state,ref,r,index))
    return {canCompare:true};
}
function save(g,ref,r){
  if(format(ref))g.formatReplacementLedger={...g.formatReplacementLedger,records:g.formatReplacementLedger.records.map(row=>row.id===ref.replacementId?r:row)};
  else g.battleDraftLedger={...g.battleDraftLedger,[ref.sourceId]:r};
}
function replace(g,ref,r,index,value){
  if(format(ref)){
    if(index){
      const additionalFormats=r.additionalFormats.slice();
      additionalFormats[index-1]=value;
      save(g,ref,{...r,additionalFormats});
    }else save(g,ref,{...r,draws:[...r.draws.slice(0,-1),{...r.draws.at(-1),result:value}]});
  }else if(index){
    const batches=r.additionalBatches[ref.playerId].slice();
    batches[index-1]=value;
    save(g,ref,{...r,additionalBatches:{...r.additionalBatches,[ref.playerId]:batches}});
  }else save(g,ref,{...r,offers:{...r.offers,[ref.playerId]:value}});
}
// Lucky Break finalizes the selected position of the current roll. Only an
// ordinary Reroll or Screech creates another revision of its post-roll window.
function decide(game,ref,index,command,now,draw){
  const {record:r,ownerPlayerId:playerId,revision}=adapter(ref).read(game,ref);
  const original=result(ref,r,index);
  if(!original||!Number.isInteger(index)||index<0)throw Error('Choose an open result.');
  const before=windowFor(game,ref);
  const opened=require('./post-roll-window').open(game,ref);
  const w=structuredClone(opened.window),id='lucky-team:'+randomUUID();
  const next={...opened.game,state:{...game.state}};
  const compare=command==='lucky-team';
  if(compare){
    if(w.status!=='decision'||!eligible(game.state,ref,r,index))throw Error('Lucky Break is unavailable for this result.');
    const previous=game.undoFoundation?.decisions?.findLast(d=>d.type==='undoLuckyTeam'&&d.compare&&
      equal(d.ref,ref)&&d.revision===revision&&d.index===index&&equal(d.original,original));
    const pool=format(ref)?adapter(ref).pool(game,r):r.pools[playerId];
    if(!pool.length)throw Error('No eligible replacement remains.');
    const challenger=previous?.after.comparison.challenger??(format(ref)?adapter(ref).drawResult(pool):adapter(ref).drawBatch(pool,draw));
    if(format(ref)?!pool.some(c=>c.id===challenger):challenger.some(n=>!pool.includes(n)))throw Error('Restore the original pool before retrying.');
    w.comparison={index,original,challenger,id};
    w.status='lucky';
    next.state=lucky.spendWheel(game.state,{id,playerId});
  }else{
    if(w.status!=='lucky'||w.comparison.index!==index||!equal(w.comparison.original,original))throw Error('Finish the saved comparison.');
    if(command==='keep-team-reroll')replace(next,ref,r,index,w.comparison.challenger);
    delete w.comparison;
    w.status='decision';
  }
  next.postRollWindows=next.postRollWindows.map(row=>row.id===w.id?w:row);
  const foundation=game.undoFoundation||{decisions:[],requests:[],receipts:[]};
  const decision={type:'undoLuckyTeam',id,status:'available',series:game.state.series,gym:game.state.gym,
    playerId,ref,index,revision,original,compare,before:before||null,after:w,
    kept:result(ref,adapter(ref).read(next,ref).record,index)};
  next.undoFoundation={...foundation,decisions:[...foundation.decisions,structuredClone(decision)]};
  const item='Lucky Break · '+(compare?'Compared two results':command==='keep-team-reroll'?'Kept the replacement':'Kept the original');
  next.state.log=[{id,playerIds:[playerId],action:'perk',category:'perks',item,timestamp:now,undoable:true},...(game.state.log||[])];
  return next;
}
function reason(game,d){
  try{
    const current=adapter(d.ref).read(game,d.ref);
    if(!equal(windowFor(game,d.ref),d.after)||current.revision!==d.revision||
      !equal(result(d.ref,current.record,d.index),d.kept))return 'Undo later draft or Format decisions first.';
    if(d.compare)lucky.restoreWheel(game.state,d);
    return '';
  }catch(error){return error.message;}
}
function reverse(game,d){
  const why=reason(game,d);if(why)throw Error(why);
  if(d.compare)game.state=lucky.restoreWheel(game.state,d);
  else replace(game,d.ref,adapter(d.ref).read(game,d.ref).record,d.index,d.original);
  game.postRollWindows=game.postRollWindows.flatMap(w=>w.id!==d.after.id?[w]:d.before?[structuredClone(d.before)]:[]);
}
module.exports={commands,pending,view,decide,reason,reverse};

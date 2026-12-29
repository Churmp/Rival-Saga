'use strict';

const runtime = require('./victory-road-runtime');
const scholar = require('./perk-road-scholar');
const wheel = require('./victory-road-token-wheel');
const lucky = require('./perk-lucky-break');
const equal = require('node:util').isDeepStrictEqual;
const random = () => require('node:crypto').randomInt(0x100000000)/0x100000000;
const commands = ['load-path','reveal-path','choose-path','reroll-path','toll-path','use-path-lucky','keep-path-original','keep-path-reroll','undo-path'];

function gate(roll, branch, gateId, rng) {
  return {branch,gateId,...(gateId==='token'?{tokenWheel:wheel.create(roll.wheelPlacement,rng)}:{})};
}
function start(state, roll, rng) {
  if(roll.choiceEventId || !require('./perk-runtime').has(state,roll.playerId,'champion-s-path'))return roll;
  const {gateId,personalGateIds,breachedGateId,...base}=roll;
  const first=personalGateIds||[gateId],second=[];
  while(second.length<first.length)second.push(runtime.draw(roll.gatePool.filter(g=>!second.includes(g.id)),rng));
  const gates=[first,second].flatMap((pair,i)=>pair.map(id=>gate(base,i,id,rng)));
  if(breachedGateId)gates.push(gate(base,2,breachedGateId,rng));
  return {...base,championPath:{gates,revision:1,step:'opening'}};
}
const cost = row => (row.tokenWheel?.loads.length||0)*2500;
const ready = path => path.gates.every(g=>g.options?.length);
const slice = option => option.slot ? option.slot.rewardId||'normal-token-combined' : option.id;
function available(game,roll,row) {
  if(!runtime.gatePool(roll.placement,game.state).some(g=>g.id===row.gateId))throw Error('Restore the original Gate pool.');
  return scholar.pool(game,{...roll,...row});
}
function reveal(game,roll,row,rng) {
  if(row.options)return row;
  const pool=available(game,roll,row);
  const count=scholar.matches(game,{...roll,...row})?2:1;
  return {...row,options:Array.from({length:count},()=>scholar.drawOption(pool,rng))};
}
// Each Gate has three stable addresses, one for the Gate and up to two for its rewards.
function target(game,roll,index) {
  const path=roll.championPath,position=Math.floor(index/3),slot=index%3-1,row=path.gates[position];
  if(!Number.isSafeInteger(index)||index<0||!row)throw Error('Choose a saved Gate or reward.');
  if(slot>=0){
    const option=row.options?.[slot],pool=available(game,roll,row);
    if(!option||!pool.some(p=>p.id===option.id&&equal(p.slot,option.slot)))throw Error('That landing is unavailable.');
    return {position,row,slot,pool};
  }
  if(row.branch===2||row.locked)throw Error('This Gate is locked.');
  const pool=runtime.gatePool(roll.placement,game.state).filter(g=>!path.gates.some(s=>s!==row&&s.branch===row.branch&&s.gateId===g.id));
  if(!pool.length)throw Error('No Gate is eligible.');
  return {position,row,slot,pool};
}
function replaceRow(game,roll,index,rng,locked=false) {
  const {position,row,slot,pool}=target(game,roll,index);
  if(slot>=0){
    const options=row.options.slice();
    options[slot]=scholar.drawOption(pool,rng);
    return {position,row:{...row,options}};
  }
  let next=gate(roll,row.branch,runtime.draw(pool,rng),rng);
  if(locked)next.locked=true;
  if(row.options&&!next.tokenWheel)next=reveal(game,roll,next,rng);
  return {position,row:next};
}
function withRow(path,change) {
  return {...path,gates:path.gates.map((g,i)=>i===change.position?change.row:g)};
}
function save(game,roll) {
  const ledger=game.victoryRoad;
  return {...game,victoryRoad:{...ledger,rolls:ledger.rolls.map(r=>r.id===roll.id?roll:r)}};
}
function replace(game,roll,index,result,rng=random) {
  const path=roll.championPath;
  target(game,roll,index);
  const changed=result||replaceRow(game,roll,index,rng);
  const updated={...withRow(path,changed),revision:path.revision+1};
  game.victoryRoad=save(game,{...roll,championPath:updated}).victoryRoad;
}
function ref(roll) {
  return {kind:'victory-road',rollId:roll.id,stage:'gate',pathStep:roll.championPath.step};
}
function waiting(game,roll) {
  return game.postRollWindows?.some(w=>w.source?.rollId===roll.id&&w.status==='responding');
}
function selected(game,roll,index,now,rng,previousWheel) {
  if(!ready(roll.championPath)||index%3===0)throw Error('Reveal all rewards and choose one landing.');
  const {row,slot,pool}=target(game,roll,index);
  const {championPath,championUndo,...base}=roll;
  let next={...base,gateId:row.gateId,gateAcceptedAt:now,sliceAcceptedAt:now,championSelected:true};
  if(row.tokenWheel){
    const landing=wheel.landing({...next,tokenWheel:row.tokenWheel},row.options[slot].id);
    next=previousWheel?{...landing,tokenWheel:{...previousWheel,acceptedAt:now}}:wheel.accept(landing,now,rng);
  }else{
    next={...next,stage:'reward-pending',sliceId:row.options[slot].id,slicePool:pool.map(({id,weight})=>({id,weight}))};
  }
  const conflict=require('./victory-road-game-master').supported(next)&&require('./victory-road-game-master').reservationReason(game,next);
  if(conflict)throw Error(conflict);
  return {next,amount:cost(row)};
}
function payment(state,id,amount,now,item) {
  if(!amount)return state;
  const players=state.players.map(p=>{
    if(p.id!==id)return p;
    if(!Number.isSafeInteger(p.balance)||p.balance<amount&&amount>0)throw Error('Insufficient funds for this landing.');
    return {...p,balance:p.balance-amount};
  });
  const entry={id:require('node:crypto').randomUUID(),type:'victory-road-reward',item,playerId:id,timestamp:now};
  return {...state,players,log:[entry,...(state.log||[])]};
}
function stamp(roll) {
  const {championUndo,...base}=roll;
  return require('node:crypto').createHash('sha256').update(JSON.stringify(base)).digest('hex');
}
function responses(game,roll){
  return (game.postRollWindows||[]).filter(w=>w.source?.rollId===roll.id).reduce((n,w)=>n+w.resolvedEffects.length,0);
}
function reversible(game,roll){
  const last=roll.championUndo?.at(-1);
  return !!last&&!waiting(game,roll)&&last.after===stamp(roll)&&last.responses===responses(game,roll)&&
    (!last.amount||game.state.players.find(p=>p.id===roll.playerId)?.balance===last.balance)&&
    !game.victoryRoad.grants?.some(g=>g.rollId===roll.id&&!g.reversedAt);
}
function undo(game,roll,now){
  if(!reversible(game,roll))throw Error('Reverse later decisions before correcting Champion’s Path.');
  const history=roll.championUndo.slice(),last=history.pop();
  const restored={...last.before,...(history.length?{championUndo:history}:{})};
  let state=payment(game.state,roll.playerId,-last.amount,now,'Champion’s Path payment reversed');
  if(last.lucky)state=lucky.restoreWheel(state,roll);
  const next=save({...game,state},restored);
  if(last.windowId)next.postRollWindows=game.postRollWindows.map(w=>w.id===last.windowId?{...w,status:'decision'}:w);
  next.victoryRoad.events=next.victoryRoad.events.filter(e=>e.id!==last.eventId);
  return next;
}

function execute(game,roll,c,now,rng=random){
  const path=roll.championPath,index=c.optionIndex,action=c.command;
  if(['reveal-path','undo-path','keep-path-original','keep-path-reroll'].includes(action)&&index!==undefined)
    throw Error('This decision does not take a position.');
  if(c.spinStage!=='gate'||waiting(game,roll))throw Error('Finish the current Gate response.');
  if(action==='undo-path')return undo(game,roll,now);
  if(!path)throw Error('No Champion’s Path comparison is pending.');
  const keeping=['keep-path-original','keep-path-reroll'].includes(action);
  if(!!path.lucky!==keeping)throw Error('Finish the pending Lucky Break comparison first.');
  const player=game.state.players.find(p=>p.id===roll.playerId);
  if(action==='reroll-path'){
    target(game,roll,index);
    const referee=require('./referee-route-reroll');
    const token=c.tokenId&&referee.availableToken(game.state,c.playerId,c.tokenId);
    if(!token)throw Error('Select an available Reroll.');
    return referee.declare(game,{playerId:c.playerId,victoryRoadRollId:c.rollId,spinStage:'gate',optionIndex:index,pathStep:path.step},token,now);
  }
  if(c.tokenId!==undefined)throw Error('Only a Reroll can use a Token.');
  const {championUndo=[],...before}=roll;
  // Use the decision itself as the replay key. A new request ID after undo
  // must not regenerate the same draw or its subsequent Lucky Break offer.
  const key=JSON.stringify(['path',roll.id,stamp(roll),action,index]);
  let state=game.state,amount=0,next={...before},updated={...path},replay=game.postRollReplay;
  function once(generate) {
    if(replay?.[key])return replay[key];
    const value=generate();
    replay={...replay,[key]:value};
    return value;
  }
  if(action==='load-path'){
    const row=path.gates[index/3];
    if(!Number.isSafeInteger(index)||!row?.tokenWheel||row.options)throw Error('Load a Token wheel before revealing its reward.');
    const test={...game,state:{...state,players:[{...player,balance:player.balance-cost(row)}]},
      victoryRoad:{rolls:[{...before,...row,gateAcceptedAt:now}]}};
    if(player.balance<cost(row)+2500)throw Error('Loading costs $2,500.');
    const tokenWheel=once(()=>wheel.prepare(test,test.victoryRoad.rolls[0],'load-token-wheel',now,rng).victoryRoad.rolls[0].tokenWheel);
    updated=withRow(path,{position:index/3,row:{...row,tokenWheel}});
  }else if(action==='reveal-path'){
    if(ready(path))throw Error('These rewards have already been shown.');
    updated.gates=once(()=>path.gates.map(g=>reveal(game,roll,g,rng)));
  }else if(action==='use-path-lucky'){
    state=lucky.spendWheel(state,roll);
    const change=once(()=>replaceRow(game,roll,index,rng));
    updated.lucky={index,change};
  }else if(keeping){
    if(action==='keep-path-reroll')updated=withRow(path,path.lucky.change);
    delete updated.lucky;
  }else if(action==='toll-path'){
    if(index%3!==0||!require('./victory-road-toll').available(game,roll))throw Error('Road Toll requires an unused personal Gate and $2,000.');
    updated=withRow(path,once(()=>replaceRow(game,roll,index,rng,true)));
    next.roadToll={paid:true,optionIndex:index,at:now};
    amount=2000;
  }else if(action==='choose-path'){
    // Revalidate the landing on replay. Only a Token refill is random here.
    const picked=selected(game,roll,index,now,rng,replay?.[key]);
    if(picked.next.tokenWheel&&!replay?.[key])replay={...replay,[key]:picked.next.tokenWheel};
    next=picked.next;
    amount=picked.amount;
  }else throw Error('Unknown Champion’s Path decision.');
  if(!next.championSelected)next.championPath={...updated,step:require('node:crypto').createHash('sha256').update(key).digest('hex')};
  state=payment(state,roll.playerId,amount,now,action==='toll-path'?'Road Toll · $2,000':'Token Gate Loads · $'+amount.toLocaleString('en-US'));
  const event={id:'path:'+c.requestId,type:next.championSelected?'victory-road-slice-selected':'champion-path-decision',
    command:action,rollId:roll.id,playerId:roll.playerId,createdAt:now,...(next.championSelected?{gateId:next.gateId,sliceId:next.sliceId}:{})};
  const open=game.postRollWindows?.find(w=>w.source?.rollId===roll.id&&w.source.pathStep===path.step&&w.status==='decision');
  const step={eventId:event.id,before,after:stamp(next),amount,balance:player.balance-amount,responses:responses(game,roll),
    lucky:action==='use-path-lucky',windowId:open?.id};
  const result=save({...game,state,postRollReplay:replay},{...next,championUndo:[...championUndo,step]});
  if(open)result.postRollWindows=game.postRollWindows.map(w=>w===open?{...w,status:'accepted'}:w);
  result.victoryRoad.events=[...result.victoryRoad.events,event];
  return result;
}

function describe(row,option){
  const info=runtime.gateById(row.gateId).slices.find(s=>s.id===slice(option));
  return {name:option.name,description:info?.description||''};
}
function view(game,roll,owner,host){
  const path=roll.championPath,canUndo=host&&reversible(game,roll);
  if(!path&&!canUndo)return [];
  const base={rollId:roll.id,canUndo,pending:!!path};
  if(!owner||!path)return [base];
  const busy=!!waiting(game,roll);
  const gates=path.gates.map((row,i)=>({
    index:3*i,branch:row.branch,name:runtime.gateById(row.gateId).name,locked:row.locked||row.branch===2,
    cost:cost(row),wheel:row.tokenWheel?.slots.map(s=>s.name),
    canLoad:!!row.tokenWheel&&!row.options&&row.tokenWheel.loads.length<2&&game.state.players.find(p=>p.id===roll.playerId).balance>=cost(row)+2500,
    options:row.options?.map(o=>describe(row,o))
  }));
  let comparison;
  if(path.lucky){
    const {index,change:{row}}=path.lucky,slot=index%3-1,old=path.gates[Math.floor(index/3)];
    const label=g=>slot<0?runtime.gateById(g.gateId).name:describe(g,g.options[slot]).name;
    comparison={original:label(old),replacement:label(row)};
  }
  return [{...base,gates,ready:ready(path),busy,comparison,canLucky:lucky.availableForPlayer(game.state,roll.playerId),
    canToll:require('./victory-road-toll').available(game,roll),sources:require('./referee-route-reroll').sources(game.state,roll.playerId)}];
}
module.exports={start,commands,execute,view,ref,replace,target,reversible,undo};

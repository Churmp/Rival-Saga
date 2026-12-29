'use strict';
const {randomInt,randomUUID}=require('node:crypto');
const config=require('./victory-road-catalog').gates.find(g=>g.id==='token').roulette;
const random=()=>randomInt(0x100000000)/0x100000000;
function draw(pool,rng=random){const n=rng();if(!Number.isFinite(n)||n<0||n>=1)throw Error('Invalid wheel draw.');let remaining=n*pool.reduce((s,p)=>s+p.weight,0);for(const p of pool)if((remaining-=p.weight)<0)return p;throw Error('No eligible Token remains.');}
function pool(placement){
 if(!Number.isInteger(placement)||placement<1||placement>5)throw Error('Invalid Token Gate placement.');
 return require('./token-roulette-commands').pool().filter(t=>t.price>=config.minimumTokenValue[placement-1]&&require('./token-effect-contract').definitionFor(t.id)).map(t=>({id:t.id,name:t.name,price:t.price,weight:(t.price/1000)**(placement-1)}));
}
function normal(placement,slots,rng=random){const eligible=pool(placement),distinct=eligible.filter(t=>!slots.some(s=>s.tokenId===t.id)),t=draw(distinct.length?distinct:eligible,rng);return {kind:'normal',tokenId:t.id,name:t.name,price:t.price};}
function wildcard(rng=random){const entry=draw(config.wildcards,rng);return {kind:'wildcard',rewardId:entry.id,name:entry.name};}
function create(placement,rng=random){const slots=[];for(let i=0;i<6;i++)slots.push({id:`slot-${i}`, ...normal(placement,slots,rng)});for(let i=6;i<12;i++)slots.push({id:`slot-${i}`,...wildcard(rng)});return {slots,loads:[],status:'ready'};}
function validate(roll){const w=roll.tokenWheel;if(!w||w.slots?.length!==12||new Set(w.slots.map(s=>s.id)).size!==12)throw Error('The Token wheel needs reconciliation.');const eligible=pool(roll.wheelPlacement ?? roll.placement);for(const s of w.slots)if(s.kind==='normal'?!eligible.some(t=>t.id===s.tokenId):s.kind!=='wildcard'||!config.wildcards.some(t=>t.id===s.rewardId))throw Error('A saved Token wheel space is unavailable.');return w;}
function landing(roll,slotId,rng=random){const wheel=validate(roll),selectedId=slotId===undefined?draw(wheel.slots.map(s=>({...s,weight:1})),rng).id:slotId,slot=wheel.slots.find(s=>s.id===selectedId);if(!slot)throw Error('Unknown wheel space.');return {...roll,stage:'reward-pending',sliceId:slot.kind==='normal'?'normal-token-combined':slot.rewardId,tokenWheel:{...wheel,status:'landed',landing:structuredClone(slot)},sliceRevision:Number(roll.sliceRevision||0)+1};}
function accept(roll,now,rng=random){const w=validate(roll);if(w.status!=='landed'||!w.landing||!w.slots.some(s=>s.id===w.landing.id&&JSON.stringify(s)===JSON.stringify(w.landing)))throw Error('No unaccepted Token landing remains.');return {...roll,tokenWheel:{...w,status:'accepted',acceptedAt:now,slots:w.slots.map(s=>s.id===w.landing.id?{id:s.id,...normal(roll.wheelPlacement ?? roll.placement,w.slots.filter(p=>p.id!==s.id),rng)}:s)}};}
function prepare(game,roll,command,now,rng=random){
 if(roll.gateId!=='token'||!roll.gateAcceptedAt||roll.stage!=='gate-selected')throw Error('Accept Token Gate before preparing its wheel.');
 const player=game.state.players.find(p=>p.id===roll.playerId);let wheel=roll.tokenWheel,players=game.state.players;
 if(command==='prepare-token-wheel'){if(wheel)throw Error('Resume the saved Token wheel.');wheel=create(roll.wheelPlacement ?? roll.placement,rng);}
 else if(command==='load-token-wheel'){
  validate(roll);if(wheel.status!=='ready'||wheel.loads.length>=2)throw Error('Load at most twice before the first spin.');if(!Number.isSafeInteger(player.balance)||player.balance<2500)throw Error('Loading the wheel costs $2,500.');
  const selectedId=draw(wheel.slots.filter(s=>s.kind==='normal').map(s=>({...s,weight:1})),rng).id,slot=wheel.slots.find(s=>s.id===selectedId),replacement={id:slot.id,...wildcard(rng)};
  wheel={...wheel,slots:wheel.slots.map(s=>s.id===slot.id?replacement:s),loads:[...wheel.loads,{id:randomUUID(),before:slot,after:replacement,balanceBefore:player.balance,balanceAfter:player.balance-2500,at:now}]};players=players.map(p=>p.id===player.id?{...p,balance:p.balance-2500}:p);
 }else if(command==='undo-token-load'){
  validate(roll);const load=wheel.loads.at(-1);if(wheel.status!=='ready'||!load||player.balance!==load.balanceAfter)throw Error('Reverse later changes before undoing the Load.');wheel={...wheel,loads:wheel.loads.slice(0,-1),slots:wheel.slots.map(s=>s.id===load.before.id?load.before:s)};players=players.map(p=>p.id===player.id?{...p,balance:load.balanceBefore}:p);
 }else throw Error('Unknown wheel preparation.');
 return {...game,state:{...game.state,players,log:[{id:randomUUID(),type:'victory-road-reward',item:command==='load-token-wheel'?'Loaded Token Gate wheel · $2,500':command==='undo-token-load'?'Token Gate Load reversed · $2,500 refunded':'Token Gate wheel prepared',playerId:roll.playerId,timestamp:now},...(game.state.log||[])]},victoryRoad:{...game.victoryRoad,rolls:game.victoryRoad.rolls.map(r=>r.id===roll.id?{...r,tokenWheel:wheel}:r)}};
}
function rerollMortgageNormal(roll,rng=random,replay){
 const wheel=validate(roll);if(roll.sliceId!=='normal-token-combined'||!roll.mortgageParentId||wheel.status!=='landed'||!wheel.landing)throw Error('No Mortgage Token result is pending.');
 const eligible=pool(roll.wheelPlacement ?? roll.placement);
 const t=replay===undefined?draw(eligible,rng):eligible.find(row=>row.id===replay.tokenId && replay.slotId===wheel.landing.id);
 if(!t)throw Error('The retained Mortgage Token is no longer eligible for this space.');
 const id=wheel.landing.id,slot={id,kind:'normal',tokenId:t.id,name:t.name,price:t.price};
 return landing({...roll,tokenWheel:{...wheel,slots:wheel.slots.map(s=>s.id===id?slot:s)}},id);
}
module.exports={pool,create,validate,landing,accept,prepare,rerollMortgageNormal};

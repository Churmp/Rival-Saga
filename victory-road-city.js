'use strict';
const equal=require('node:util').isDeepStrictEqual,runtime=require('./temporary-action-runtime');
const types={'black-market-access':'black-market','reassignment-office':'reassignment-office','estate-office':'estate-office','fusion-lab':'fusion-lab','vending-machine':'vending-machine','dragon-s-den':'dragons-den','sanctions-office':'sanctions-office','repo-office':'repo-office','swap-meet':'swap-meet','department-store-vip':'department-store-vip','battle-frontier-vip':'battle-frontier-vip','route-pass':'route-pass','bulletin-board-insider':'bulletin-board-insider','pok-mon-center-platinum':'pokemon-center-platinum','ranger-contract':'ranger-contract','graveyard-license':'graveyard-license','high-roller':'high-roller'};
const supported=r=>r?.gateId==='city'&&Object.hasOwn(types,r.sliceId);
function apply(state,roll,choices,now){
 if(!supported(roll)||!roll.sliceAcceptedAt||choices!==undefined)throw Error('Accept the City reward first; no visit is required to collect access.');
 if(['sanctions-office','repo-office','swap-meet'].includes(roll.sliceId)&&(!Number.isInteger(roll.placement)||(roll.wheelPlacement ?? roll.placement)<2||roll.placement>5))throw Error('This City reward requires placement 2 through 5.');
 const next={...state,temporaryActionGrants:[...(state.temporaryActionGrants||[])]},id='vr-city:'+roll.id;
 if(next.temporaryActionGrants.some(g=>g.id===id))throw Error('City access already exists.');
 const type=types[roll.sliceId],definition=runtime.catalogue[type]||{duration:3};
 let grant;
 if(['department-store-vip','battle-frontier-vip','route-pass','bulletin-board-insider','pokemon-center-platinum','ranger-contract','graveyard-license','high-roller'].includes(type)){grant={id,playerId:roll.playerId,type,sourceId:roll.id,seriesId:state.series,awardGym:Number(state.gym),startsAtGym:Number(state.gym)===9?1:Number(state.gym)+1,expiresAfterGym:Number(state.gym)===9?3:Math.min(9,Number(state.gym)+3),status:Number(state.gym)===9?'pending-series':'active',...(Number(state.gym)===9?{carryFromSeries:state.series}:{}),awardedAt:now};next.temporaryActionGrants.push(grant);}
 else if(Number(state.gym)<9)grant=runtime.grant(next,{id,playerId:roll.playerId,type,sourceId:roll.id,startsAtGym:Number(state.gym)+1,now});
 else {grant={id,playerId:roll.playerId,type,sourceId:roll.id,seriesId:state.series,awardGym:9,startsAtGym:1,expiresAfterGym:definition.duration,status:'pending-series',carryFromSeries:state.series,completedVisits:[],awardedAt:now};next.temporaryActionGrants.push(grant);}
 return {state:next,grant:structuredClone(grant)};
}
function reason(state,grant){if([...(state.departmentStoreVisits||[]),...(state.actionServiceSessions||[]),...(state.pokemonCenterSessions||[]),...(state.bulletinBoardSessions||[]).filter(v=>v.status!=='undone'),...Object.values(state.v2?.actionPhaseBySeriesId||{}).flatMap(p=>p.actions||[]).filter(a=>a.status!=='undone'&&a.settlementStatus!=='undone')].some(v=>v.cityGrantId===grant.id))return 'Reverse location visits before this privilege.';return equal((state.temporaryActionGrants||[]).find(g=>g.id===grant.id),grant)?'':'Reverse later City visits or changes before this reward.';}
function bindNextSeries(state,previousSeries,nextSeries){state.temporaryActionGrants=(state.temporaryActionGrants||[]).map(g=>g.status==='pending-series'&&g.carryFromSeries===previousSeries?{...g,seriesId:nextSeries,status:'active'}:g);}
module.exports={supported,apply,reason,bindNextSeries};

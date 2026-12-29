'use strict';
const assert=require('node:assert/strict'),R=require('../rebrand-acquisition');
function fixture(className,{secondary=true}={}){
 const event={id:'class-source',status:'resolved',actorPlayerId:'a',payload:{tokenId:'rebrand',consumptionRecordId:'spent',targetPlayerId:'b'}};
 const game={version:1,members:[{userId:'actor',role:'owner'},{userId:'target',role:'player'}],refereeDeclarationReceipts:{'class-source':{identity:JSON.stringify(['class-source','spent','a'])}},state:{series:'Kanto',gym:3,currentPhase:'shop',phaseState:{'Kanto:G3':{currentPhase:'shop',flowState:'shopping'}},
  players:[{id:'a',name:'Actor',siteUserId:'actor',trainerClass:'Sage',balance:10000,inventory:[]},{id:'b',name:'Recipient',siteUserId:'target',trainerClass:'Ranger',balance:10000,inventory:[]}],pokemonRecords:[],interactionEvents:[event],lingeringStatuses:[],log:[],moneyLedger:[]}};
 if(secondary)require('./double-major-test-fixture')(game.state,'b','Blackbelt');
 let next=R.open(game,event,'now').game;
 const send=command=>{const r=R.execute(next,'actor',{command,playerId:'a',sessionId:next.state.classAcquisitions[0].id,requestId:command,expectedVersion:next.version},'now');assert.equal(r.ok,true,r.error);next=r.game;};
 send('roll');next.state.classAcquisitions[0].rolls.at(-1).result=className;send('lock');return next;
}
function command(g,speciesId='machop',requestId='choose'){
 const session=g.state.classAcquisitions[0],name=g.state.players.find(p=>p.id==='b').trainerClass;
 return {command:name==='Youngster'?'choose-partner':name==='Ace Trainer'?(session.requiredEffects.find(t=>t.status==='pending')?.kind==='unban'?'ace-unban':'ace-recruit'):'choose-best-friend',playerId:'b',sessionId:session.id,speciesId,requestId,expectedVersion:g.version};
}
module.exports={fixture,command};

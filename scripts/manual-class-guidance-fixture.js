'use strict';
const payout=require('./class-d-payout-fixture');
const ids={
  loan:'rich-kid','secret-rental':'rich-kid',
  'old-friends':'veteran','war-stories':'veteran','shared-technique':'snowboarder-skier',
  seasonal:'ranger','stance-swap':'snowboarder-skier',
  'fusion-lab':'scientist','workshop':'ruin-maniac',
  'bitter-fragrance':'aroma-lady','rock-slide':'hiker','shard-fusion':'ruin-maniac',
  'mass-liberation':'plasma-grunt','scrap-metal':'mechanic','ability-hex':'hex-maniac','venom-seal':'ninja',
  'catch-juggle':'juggler','roster-juggle':'juggler','prop-juggle':'juggler'
};
function fixture(ability,phase=ability==='workshop'?'shop':'action'){
  let game;
  const forms={'fusion-lab':'Scientist',workshop:'Ruin Maniac',seasonal:'Ranger','stance-swap':'Snowboarder Skier'};
  if(ability==='loan'||ability==='secret-rental'){
    game=require('./mystic-shrine-fixture').action('manual');
    const s=game.state,c=s.classStateByPlayerId.ninja;
    s.players[0].trainerClass=c.className='Rich Kid';
    c.rentalStable=[{speciesId:'gible',name:'Gible',tier:'LC',classInstanceId:c.instanceId,used:false}];
    if(ability==='secret-rental'){
      s.phase=s.currentPhase='battle';
      s.phaseState['Kanto:G3']={currentPhase:'battle',flowState:'teamBuild',battlePhase:{substep:'teamPreparation'}};
      s.teambuilder={activeBuildByPlayerId:{ninja:'draft'},buildsByPlayerId:{ninja:[{id:'draft',name:'Draft',slots:[]}]}};
    }else if(phase==='shop'){
      s.phase=s.currentPhase='shop';
      s.phaseState['Kanto:G3']={currentPhase:'shop',flowState:'endGym'};
      s.classLoans={ninja:{playerId:'ninja',id:'debt',borrowedGym:'Kanto:G2',remaining:8000}};
    }
  }else if(ability==='war-stories'){
    game=payout.fixture('manual');
    const s=game.state;
    s.players[0].trainerClass=s.classStateByPlayerId.ninja.className='Veteran';
    s.classStateByPlayerId.ninja.bestFriendPokemonId='n-1';
    s.phase=s.currentPhase='shop';
    s.phaseState['Kanto:G3']={currentPhase:'shop',flowState:'endGym'};
  }else if(ability==='old-friends'||ability==='shared-technique'){
    game=require('./mystic-shrine-fixture').action('manual');
    const s=game.state;
    s.players[0].trainerClass=s.classStateByPlayerId.ninja.className=ability==='old-friends'?'Veteran':'Snowboarder Skier';
    s.phase=s.currentPhase='battle';
    s.phaseState['Kanto:G3']={currentPhase:'battle',flowState:'teamBuild',battlePhase:{substep:'teamPreparation'}};
    s.teambuilder={activeBuildByPlayerId:{ninja:'draft'},buildsByPlayerId:{ninja:[
      {id:'draft',name:'Draft',slots:[{pokemonRecordId:'n-1',moves:['Tackle']}]}]}};
    if(ability==='old-friends'){
      s.pokemonRecords.push({id:'legacy',name:'Pikachu',currentSpecies:'Pikachu',trainerId:'ninja',rosterType:'Legacy',status:'Active'});
    }else{
      for(const [index,name] of ['Glaceon','Snom','Sneasel'].entries())
        Object.assign(s.pokemonRecords[index],{name,currentSpecies:name,acquiredSpecies:name});
    }
  }else if(forms[ability]){
    game=require('./mystic-shrine-fixture').action('manual');
    const s=game.state;
    s.players[0].trainerClass=s.classStateByPlayerId.ninja.className=forms[ability];
    if(ability==='seasonal'){
      for(const [id,name] of [['n-1','Diglett'],['a-1','Sandshrew']])
        Object.assign(s.pokemonRecords.find(p=>p.id===id),{name,currentSpecies:name,acquiredSpecies:name});
    }
    if(ability==='stance-swap')Object.assign(s.classStateByPlayerId.ninja,{stance:'Skier',frostCounters:{counts:{aroma:3}}});
    s.phase=s.currentPhase=phase;
    if(phase==='shop')s.phaseState['Kanto:G3']={currentPhase:phase,flowState:'shopping'};
    if(phase==='battle')s.phaseState['Kanto:G3']={currentPhase:phase,flowState:'teamBuild',battlePhase:{substep:'teamPreparation'}};
    if(ability==='workshop')s.players[0].inventory=[1,2,3].map(i=>({id:'red'+i,type:'SHARD',name:'Red Shard',color:'Red'}));
  }else if(ability==='bitter-fragrance'){
    game=payout.fixture();
    game.aromaRewardUses=[{gymKey:'Kanto:G3',playerId:'aroma'}];
  }else if(ability==='rock-slide'){
    game=payout.fixture();
    const s=game.state;
    s.players[0].trainerClass=s.classStateByPlayerId.ninja.className='Hiker';
    s.rosterAcquisitions=[1,2,3].map(i=>({playerId:'ninja',hikerInstance:'ninja-original',decisionId:'d'+i,
      rewardKeys:[],trailCounters:1,pokemonId:'n-'+i}));
  }else if(ability==='shard-fusion'){
    game=payout.fixture();
    const s=game.state;
    s.players[1].trainerClass=s.classStateByPlayerId.aroma.className='Ruin Maniac';
    s.players[1].inventory=require('./shard-fusion-fixture')('wicked').state.players[1].inventory;
    s.phase=s.currentPhase='shop';
    s.phaseState['Kanto:G3']={currentPhase:'shop',flowState:'shopping'};
  }else if(ability==='scrap-metal')game=require('./scrap-metal-fixture')(payout.fixture());
  else if(ability==='venom-seal')game=require('./venom-seal-fixture')();
  else if(ability==='ability-hex')game=require('./ability-hex-fixture').fixture();
  else if(ability==='prop-juggle')game=require('./prop-juggle-fixture')();
  else{
    game=require('./mystic-shrine-fixture').action('manual');
    const s=game.state;
    s.players[0].trainerClass=s.classStateByPlayerId.ninja.className=ability==='mass-liberation'?'Plasma Grunt':'Juggler';
    s.rosterAcquisitions=s.pokemonRecords.map(p=>({playerId:p.trainerId,pokemonId:p.id,
      series:s.series,gym:s.gym,phase:'action',rewardKeys:[]}));
  }
  const playerId=ability==='ability-hex'?'third':['bitter-fragrance','shard-fusion'].includes(ability)?'aroma':'ninja';
  game.state.activePlayerId=playerId;
  game.state.players.forEach(p=>p.siteUserId=p.id+'-user');
  game.members=[{userId:'host',role:'owner'},...game.state.players.map(p=>({userId:p.siteUserId,role:'player'}))];
  const input={requestId:'declare',playerId,expectedVersion:game.version};
  const {execute}=require('../player-team-commands');
  const declare=(g,user)=>{
    if(ability==='loan')return execute(g,user,{...input,command:'class-loan',...(phase==='shop'?{choice:'repay',amount:3000}:{choice:'borrow'})});
    if(ability==='secret-rental')return execute(g,user,{...input,command:ability,choice:'choose',speciesId:'gible'});
    if(ability==='war-stories')return execute(g,user,{...input,command:ability,pokemonId:'n-2'});
    if(ability==='old-friends')return execute(g,user,{...input,command:ability,donorId:'legacy',pokemonId:'n-1',move:'Thunder Shock'});
    if(ability==='shared-technique')return execute(g,user,{...input,command:ability,gymId:'Kanto:G3',pokemonIds:['n-2','n-3']});
    if(ability==='seasonal')return execute(g,user,{...input,command:'seasonal',pokemonId:'n-1',fromSpecies:'Diglett',targetSpecies:'Wiglett',move:'Memento'});
    if(ability==='stance-swap')return execute(g,user,{...input,command:'stance',ability});
    if(ability==='fusion-lab')return execute(g,user,{...input,command:'scientist-lab',hostId:'n-1',donorId:'n-2'});
    if(ability==='workshop')return execute(g,user,{...input,command:'ruin-workshop',color:'Red',
      tmId:require('../shop-data').tmShopData.find(tm=>tm.category==='Physical'&&!tm.cannotPurchase&&!tm.shopAction).id});
    if(ability==='bitter-fragrance')return require('../class-bitter-fragrance').execute(g,user,{...input,targetPokemonId:'n-1'});
    if(ability==='rock-slide'||ability==='shard-fusion')return execute(g,user,{...input,
      command:ability==='rock-slide'?ability:'fusion-wicked',pokemonId:ability==='rock-slide'?'a-1':'n-1'});
    if(ability==='venom-seal')return require('../class-venom-seal').execute(g,user,{...input,type:'Poison'});
    if(ability==='mass-liberation')return require('../class-mass-liberation').declare(g,user,{...input,pokemonIds:['a-1']});
    if(ability==='scrap-metal')return require('../class-scrap-metal').declare(g,user,{...input,pokemonIds:['a-1']});
    if(ability==='ability-hex')return execute(g,user,require('./ability-hex-fixture').command(game));
    return execute(g,user,{...input,command:'juggle',ability,...(ability==='prop-juggle'?
      {slotIds:['slot:aroma:0','slot:third:0']}:{pokemonIds:['a-1','t-1']})});
  };
  return {game,playerId,user:playerId+'-user',key:'class:'+ids[ability]+'.'+ability,declare};
}
// Return a repeat change to a fresh Gym, where it qualifies for a move
// that wasn't offered on the original declaration.
function delayedSeasonal(){
  const {game,user,playerId}=fixture('seasonal');
  const checked=result=>{
    if(!result.ok)throw Error(result.error);
    return result.game;
  };
  const now=new Date().toISOString();
  game.state.seasonalAdaptations=[{playerId,series:'Kanto',gym:3,eventId:'prior'}];
  game.state.players[1].inventory=[{type:'TOKEN',id:'delay',tokenDefinitionId:'teleport',name:'Teleport'}];
  let current=checked(require('../player-team-commands').execute(game,user,{playerId,command:'seasonal',
    requestId:'repeat',expectedVersion:game.version,pokemonId:'n-1',fromSpecies:'Diglett',targetSpecies:'Wiglett',move:''},now));
  const activityId=current.state.liveTable.currentPendingEventId,promptId='event:'+activityId;
  current=checked(require('../referee-pass-command').apply(current,{activityId,promptId,playerId,
    requestId:'pass',expectedVersion:current.version},now));
  current=checked(require('../referee-response-command').apply(current,{activityId,promptId,playerId:'aroma',
    inventoryRecordId:'delay',requestId:'respond',expectedVersion:current.version},now));
  const {passAll}=require('./referee-response-fixture');
  current=passAll(current,activityId);
  const step=require('../referee-priority').currentInteractionPromptStep(current.state.interactionEvents.find(e=>e.id===activityId));
  current=checked(require('../referee-response-resolution').apply(current,{activityId,promptId:step.id,playerId:'aroma',
    requestId:'delay',expectedVersion:current.version},now));
  current.state.gym=4;
  current.state.phaseState['Kanto:G4']={currentPhase:'action',flowState:'action'};
  const patch=require('../referee-lifecycle').settle(current.state,now);
  require('../referee-teleport').settle(current,patch,now);
  const pending=require('../class-seasonal').pendingMove(current,playerId);
  return passAll(current,pending.activityId);
}
module.exports={fixture,abilities:Object.keys(ids),delayedSeasonal};

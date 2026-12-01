'use strict';
const authority=require('./room-authority.js');
function execute(game,userId,c,now) {
  const fail=(status,error)=>({ok:false,status,error});
  if(!userId)return fail(401,'Sign in before resetting this Saga.');
  if(authority.ownerId(game)!==userId)return fail(403,'Only the room owner can reset this Saga.');
  if(c.command!=='reset' || typeof c.requestId!=='string' || !c.requestId || c.requestId.length>160)return fail(400,'A reset request ID is required.');
  if(game.developmentResetReceipt?.requestId===c.requestId && game.developmentResetReceipt.userId===userId)return {ok:true,duplicate:true,game};
  if(c.expectedVersion!==game.version)return fail(409,'The Saga changed. Reload before resetting it.');
  if(!game.state?.players?.length)return fail(409,'Open this Saga before resetting it.');
  const copy=keys=>Object.fromEntries(keys.filter(k=>game[k]!==undefined).map(k=>[k,structuredClone(game[k])]));
  // Keep room identity and admission; discard all gameplay caches, drafts,
  // receipts, revealed outcomes, locks and undo snapshots from the old run.
  const next=copy(['id','name','description','status','maxPlayers','createdAt','rulesetVersion','actionPhaseVersion','rulesetPatchHistory','members','roomAdmission','roomAccessSecret','roomHistory']);
  const players=game.state.players.map(p=>({
    id:p.id,name:p.name,theme:p.theme,siteUserId:authority.trainerOwnerId(game,p.id),
    title:'',headerTheme:p.headerTheme || 'default',balance:0,trainerClass:'',classOrigin:'',
    shopLevels:{items:0,tms:0,tokens:0},pokemon:[],legacyPokemon:[],releasedPokemon:[],perks:[],buffs:[],nerfs:[],
    record:'0-0',seriesRecord:'0-0',momentum:0,sagaPoints:0,badgePoints:0,badgePurchasesThisSeries:0,
    legacyTicketPurchasesThisSeries:0,seriesWins:0,currentBounty:0,inventory:[],moveAccessGrants:[],seriesPerformance:[]
  }));
  next.state={players,activePlayerId:players.find(p=>p.siteUserId===userId)?.id || players[0].id,
    series:'Kanto',gym:1,seriesOrder:[],seriesChoiceRequired:true,currentPhase:'start',phaseState:{},
    ruleset:structuredClone(game.state.ruleset || {}),tokenArtLibrary:structuredClone(game.state.tokenArtLibrary || {}),
    testingTools:{freeMode:Boolean(game.state.testingTools?.freeMode),ignoreTurnOrder:Boolean(game.state.testingTools?.ignoreTurnOrder),controlledPlayerId:'',activeScenario:null},
    pokemonRecords:[],pokemonLog:[],interactionEvents:[],temporaryActionGrants:[],
    log:[{id:c.requestId,type:'admin-development-reset',action:'admin',category:'other',player:'Room owner',item:'Development reset completed. Trainer assignments preserved.',timestamp:now,undoable:false}]
  };
  next.activity=[];next.version=game.version+1;next.updatedAt=now;
  next.developmentResetReceipt={requestId:c.requestId,userId,createdAt:now};
  return {ok:true,game:next};
}
module.exports={execute};

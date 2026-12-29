'use strict';
const {randomUUID,randomInt}=require('node:crypto'),{isDeepStrictEqual:equal}=require('node:util');
const timing=require('./provisional-declaration-runtime.js'),forms=require('./team-form-rules.js'),tiers=require('./pokemon-balance-tiers.js'),identity=require('./pokemon-identity.js'),balance=require('./action-phase-balance.js');
const families=[['curse-ritual','Curse Ritual'],['badge-hex','Badge Hex'],['move-seal','Move Seal'],['ability-seal','Ability Seal'],['item-burial','Item Burial'],['lingering-hex','Lingering Hex'],['restrict-rite','Restrict Rite'],['grave-robbery','Grave Robbery']];
const severityWeights=total=>total>=24000?[65,27]:total>=18000?[70,24]:total>=12000?[75,21]:[80,18];
function rollRiteOffer(weights,darkMoon,draw=randomInt){
 const roll=draw(100);
 const normalTier=roll<weights[0]?1:roll<weights[0]+weights[1]?2:3;
 const tier=darkMoon?Math.min(3,normalTier+1):normalTier;
 const pool=families.filter(([id])=>tier>1||id!=='grave-robbery');
 const [family,name]=pool[draw(pool.length)];
 return {family,name,tier};
}
function apply(game,c,now){
 const s=game.state,player=s.players.find(p=>p.id===c.playerId),session=s.actionServiceSessions?.find(v=>v.locationId==='graveyard'&&v.playerId===c.playerId&&v.series===s.series&&Number(v.gym)===Number(s.gym)&&v.status==='active');
 const operation=timing.actionDecisionContext(s).operation;
 if(timing.phaseFor(s)!=='action'||!session||session.sacrificeLocked||operation?.linkedFeatureSessionId!==session.id||operation.playerId!==c.playerId)throw Error('An active Graveyard visit awaiting sacrifices is required.');
 if(!Array.isArray(c.pokemonIds)||!c.pokemonIds.length||c.pokemonIds.length>500||c.pokemonIds.some(id=>typeof id!=='string'||id.length>160)||new Set(c.pokemonIds).size!==c.pokemonIds.length)throw Error('Choose distinct eligible Pokémon.');
 const records=c.pokemonIds.map(id=>s.pokemonRecords?.find(p=>p.id===id&&p.trainerId===c.playerId&&(p.rosterType||'Active')==='Active'&&!['Released','Removed'].includes(p.status)&&!p.breederStatus?.status&&!p.dragonDenStatus?.status&&!p.silphCoStatus?.status&&!p.rental&&!p.reserved&&!p.teamLocked));
 if(c.pokemonIds.some(id=>require('./roster-loans').active(s,id)))throw Error('Loan Shark Pokémon cannot be sacrificed at the Graveyard.');
 for(const id of c.pokemonIds)require('./perk-goated').assertMovable(s,id);
 if(records.some(p=>p?.paintedCopy))throw Error('A Painted Pokémon cannot be sacrificed at the Graveyard.');
 if(records.some(p=>!p))throw Error('A selected Pokémon is unavailable for sacrifice.');
 const map=forms.buildTierMap({...tiers,overrides:s.pokemonTierOverrides||{},key:identity.getPokemonIndexKey,normalizeName:identity.normalizePokemonName,displayName:v=>String(v)});
 const sacrifices=records.map(p=>({id:p.id,name:p.name,value:{safari:1500,poke:2500,great:3500,ultra:5000,master:7500}[balance.consolidatedTier(map[identity.getPokemonIndexKey(p.currentSpecies||p.name)]?.balanceTier)]||0}));
 if(sacrifices.some(p=>!p.value))throw Error('Every sacrifice requires a supported Battle Tier.');
 for(const sacrifice of sacrifices)sacrifice.value=require('./temporary-vending-rules.js').graveyardValue(sacrifice.value,session.graveyardLicense);
 const total=sacrifices.reduce((sum,p)=>sum+p.value,0);
 const {threshold,offerCount}=require('./perk-runtime').graveyardRiteTerms(s,c.playerId,session.graveyardLicense);
 const count=Math.floor(total/threshold),weights=severityWeights(total);
 const darkMoon=require('./modifier-facilities').active(s,'dark-moon');
 const freeVisit=require('./modifier-action-rules').freeVisitReplaySuffix(timing.actionGymState(s),c.playerId,session.actionVisitId);
 const replayKey=JSON.stringify([s.series,Number(s.gym),c.playerId,operation.actionNumber,[...c.pokemonIds].sort(),...(darkMoon?[darkMoon.id]:[]),...freeVisit]);
 const fingerprint=JSON.stringify([sacrifices.map(p=>[p.id,p.value]).sort(),count,offerCount,weights]);
 const cache=game.graveyardSacrificeReplay||={};
 if(cache[replayKey]&&cache[replayKey].fingerprint!==fingerprint)throw Error('Restore the original sacrifice eligibility before replaying these offers.');
 const saved=cache[replayKey]||={fingerprint,offers:Array.from({length:count},()=>Array.from({length:offerCount},()=>rollRiteOffer(weights,darkMoon)))};
 const beforeSession=structuredClone(session),beforePokemon=structuredClone(records),beforeLists={pokemon:player.pokemon,pokemonIds:player.pokemonIds};
 for(const p of records){Object.assign(p,{status:'Released',rosterType:'Released',releaseReason:'Graveyard',unrecoverable:true,releasedSeries:s.series,releasedGym:Number(s.gym),releasedAt:now});(p.log||=[]).unshift({id:randomUUID(),action:'Graveyard sacrifice',notes:'Irrecoverable release',series:s.series,gym:Number(s.gym),timestamp:now});}
 session.sacrifices=sacrifices;session.destroyValue=total;session.sacrificeLocked=true;session.serverSacrifice=true;
 if(darkMoon)session.darkMoonId=darkMoon.id;
 const eligible=require('./perk-lucky-break').offerEligibility(s,c.playerId);
 session.rites=saved.offers.map((options,i)=>({...eligible,id:session.id+'-rite-'+(i+1),status:'choice',options:structuredClone(options)}));
 session.results.push('Sacrificed '+records.map(p=>p.name).join(', ')+': $'+total+' Destroy Value and '+count+' Rites'
   +(darkMoon&&count?' · Dark Moon raised Rite quality':''));
 require('./team-rule-context.js').syncOwnershipLists(s,player.id);
 const id=randomUUID();(s.log||=[]).unshift({id,playerId:player.id,player:player.name,action:'graveyard',category:'action',type:'graveyard-sacrifice',item:session.results.at(-1),series:s.series,gym:s.gym,phase:'action',timestamp:now,actionServiceSessionId:session.id,actionVisitId:session.actionVisitId,undoable:true,undoData:{actionType:'undoGraveyardSacrifice',playerId:player.id}});
 (game.undoFoundation||={decisions:[],requests:[],receipts:[]}).decisions.push({id,type:'undoGraveyardSacrifice',playerId:player.id,sessionId:session.id,series:s.series,gym:s.gym,phaseState:structuredClone(s.phaseState),status:'available',beforeSession,afterSession:structuredClone(session),beforePokemon,afterPokemon:structuredClone(records),beforeLists:structuredClone(beforeLists),afterLists:{pokemon:player.pokemon,pokemonIds:player.pokemonIds}});
 require('./class-cold-storage').attach(game,game.undoFoundation.decisions.at(-1),beforePokemon,now);
}
function normalizeReleased(record){if(record?.releaseReason==='Graveyard'&&record.status==='Released'&&record.rosterType==='Released')return {...record,unrecoverable:true};return record;}
function reason(game,d){const storage=require('./class-cold-storage').sourceReason(game,d);if(storage)return storage;const s=game.state,p=s.players.find(p=>p.id===d.playerId);return !equal(s.actionServiceSessions?.find(v=>v.id===d.sessionId),d.afterSession)||!equal({pokemon:p?.pokemon,pokemonIds:p?.pokemonIds},d.afterLists)||d.afterPokemon.some(p=>!equal(normalizeReleased(s.pokemonRecords?.find(v=>v.id===p.id)),normalizeReleased(p)))?'Undo later Graveyard or roster changes first.':'';}
function reverse(game,d){const s=game.state,p=s.players.find(p=>p.id===d.playerId);s.actionServiceSessions[s.actionServiceSessions.findIndex(v=>v.id===d.sessionId)]=structuredClone(d.beforeSession);for(const record of d.beforePokemon)s.pokemonRecords[s.pokemonRecords.findIndex(v=>v.id===record.id)]=structuredClone(record);for(const key of ['pokemon','pokemonIds']){if(Object.hasOwn(d.beforeLists,key))p[key]=structuredClone(d.beforeLists[key]);else delete p[key];}}
module.exports={apply,reason,reverse:(game,d)=>{reverse(game,d);if(d.coldStorageAwards?.length)require('./class-cold-storage').reverseSource(game,d);},rollRiteOffer,severityWeights};

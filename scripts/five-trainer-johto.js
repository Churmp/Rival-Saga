'use strict';

const assert=require('node:assert/strict');
const carryover=require('../series-carryover-rules');

async function setup({room,...browser}){
  await require('./five-trainer-next-series')({...room,...browser,rehearsal:true});
  await room.login(room.host);
  return {...room,actionGame:room.store.read(room.file)};
}

async function retrieve({read,seat,post,turn}){
  const playerId=seat.id,actionNumber=turn.actionNumber,key='johto-legacy-'+playerId+'-'+actionNumber;
  const pokemonId=playerId+'-party-'+(2+actionNumber);
  await post('action-destination-commits',seat,{playerId,actionNumber,locationId:'legacy-access',
    serviceId:'legacy-access-visit',requestId:key},{status:201});
  await post('legacy',seat,{command:'start',playerId,requestId:key+'-visit'});
  const command={command:'direct',pokemonId,playerId,requestId:key+'-retrieve'};
  await post('legacy',seat,command);
  assert.ok((await post('legacy',seat,command,{expectedVersion:0})).duplicate);
  const state=read().state;
  assert.equal(state.players.find(p=>p.id===playerId).inventory.filter(i=>i.type==='TICKET').length,4-2*actionNumber);
  assert.ok(carryover.candidates(state,playerId).some(p=>p.id===pokemonId));
}

function build(_,seat,state){
  const party=carryover.candidates(state,seat.id);
  assert.equal(party.length,6);
  const abilities={Chikorita:'Overgrow',Cyndaquil:'Blaze',Totodile:'Torrent',Bulbasaur:'Overgrow',
    Charmander:'Blaze',Squirtle:'Torrent',Pidgey:'Keen Eye',Rattata:'Run Away'};
  return party.map(p=>({pokemonRecordId:p.id,ability:abilities[p.name],
    moves:[['Totodile','Charmander'].includes(p.name)?'Scratch':'Tackle'],evs:{atk:252,spe:252}}));
}

async function replaceExpired({read,seat,post,gymKey}){
  if(gymKey!=='Johto:G5')return;
  const playerId=seat.id,w=read().classWindowLedger,sessionId=w.entries[w.cursor].requiredSessionId;
  assert.ok(sessionId);
  const request=command=>({playerId,sessionId,command,requestId:sessionId+'-'+command});
  await post('rebrand',seat,request('roll'));
  await post('rebrand',seat,request('lock'));
  assert.ok((await post('rebrand',seat,request('lock'),{expectedVersion:0})).duplicate);
  assert.equal(read().state.classAcquisitions.find(c=>c.id===sessionId).status,'completed');
}

function checkAge(state,gym){
  for(const player of state.players){
    const owned=state.classStateByPlayerId[player.id];
    assert.equal(owned.classAge,gym<5?gym+5:gym-4);
    assert.equal(owned.obtainedSeries,gym<5?'Kanto':'Johto');
    assert.equal(owned.obtainedGym,5);
    assert.equal(owned.instanceId===('m16-class-'+player.id),gym<5);
  }
}

async function resolveGarden({read,seats,post,open}){
  const state=read().state;
  if(state.gym<5)return;
  const playerId=state.players.find(p=>p.trainerClass==='Aroma Lady').id;
  const seat=seats.find(p=>p.id===playerId);
  const rewards=require('../class-aroma-rewards');
  const choice=rewards.view(read(),playerId);
  assert.deepEqual(choice.rivals.slice().sort(),seats.filter(p=>p.id!==playerId).map(p=>p.id).sort());
  const command={command:'aroma-rewards',playerId,requestId:'garden-'+state.gym,berryPokemonId:'',
    gardenPokemonIds:choice.rivals.map((_,i)=>choice.pokemon[i].id)};
  await post('player-teams',seat,command);
  assert.ok((await post('player-teams',seat,command,{expectedVersion:0})).duplicate);
  await open();
  assert.equal(rewards.view(read(),playerId),null);
}

function archive(s){
  return {settlement:s.seriesSettlements.Kanto,transition:s.seriesRosterTransitions.Kanto,
    results:s.gymResults.filter(row=>row.series==='Kanto'),
    identities:s.pokemonRecords.map(p=>[p.id,p.trainerId]).sort()};
}
function checkArchive(state,before){
  assert.deepEqual(state.seriesOrder,['Kanto','Johto','Hoenn']);
  assert.deepEqual(archive(state),before);
  assert.equal(new Set(state.pokemonRecords.map(p=>p.id)).size,35);
  checkAge(state,9);
}
module.exports={setup,retrieve,build,replaceExpired,checkAge,resolveGarden,archive,checkArchive};

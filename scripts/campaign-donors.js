'use strict';

const assert=require('node:assert/strict');
const development=require('./campaign-development');
const {record,player}=require('./campaign-hostile-interactions').helpers;
const teams=require('../server-team-rules');

const awards={
  gold:{kind:'inherit',reward:'inheritance',donorId:'gold-party-5',pokemonId:'gold-bench'},
  green:{kind:'dna',reward:'dna-splice',donorId:'red-spare',pokemonId:'green-bench',move:'Surf',ability:'Levitate'}
};

function check(s){
  const access=teams.createAccess(s);
  for(const {kind,pokemonId,donorId} of Object.values(awards)){
    const p=record(s,pokemonId);
    assert.equal(record(s,donorId).status,'Released');
    assert.equal(p.status,'Active');
    const moves=access.legalMoveOptionsForPokemon(p,player(s,p.trainerId),{pokemonRecord:p}).map(m=>m.name);
    const abilities=access.teambuilderAbilityOptionsForPokemon(p,{pokemonRecord:p});
    if(kind==='inherit'){
      assert.ok(abilities.includes('Drizzle'));
      assert.ok(moves.includes('Dragon Darts'));
      assert.equal(moves.includes('Ice Beam'),s.gym===3);
    }else{
      assert.ok(moves.includes('Surf'));
      assert.ok(abilities.includes('Levitate'));
      assert.ok(!moves.includes('Psystrike'));
    }
  }
}

async function claimMastery({claim,seat,read,post,switchBrowserSeat,click,waitUntil,evaluate,pauseBrowser}){
  const {kind,reward,...choice}=awards[seat.id];
  await switchBrowserSeat(seat,{page:'victoryRoad',panel:null});
  await click('[data-vr-saved]');
  for(const id of [choice.donorId,choice.pokemonId])await click('[data-'+kind+'-pokemon="'+id+'"]');
  if(kind==='dna'){
    for(const name of [choice.move,choice.ability]){
      await evaluate(`(()=>{const input=document.querySelector('[data-dna-search]');input.value='${name}';input.dispatchEvent(new Event('input',{bubbles:true}));})()`);
      await click('[data-dna-trait="'+name+'"]');
    }
  }
  await click('[data-'+kind+'-confirm]');
  try{
    await waitUntil('findPokemonRecord("'+choice.donorId+'").status==="Released"||!!document.querySelector("[data-'+kind+'-message]")?.textContent');
  }catch(error){
    throw Error(reward+' failed to update: '+await evaluate('document.querySelector("[data-vr-training]")?.innerText.slice(-300)'),{cause:error});
  }
  const game=read(),receipt=game.victoryRoad.rewardReceipts.find(r=>JSON.parse(r.identity)[2]===claim.rollId);
  assert.ok(receipt,reward+' '+await evaluate('document.querySelector("[data-'+kind+'-message]")?.textContent'));
  assert.equal(record(game.state,choice.donorId).status,'Released');
  await pauseBrowser();
  assert.ok((await post('victory-road',seat,{...claim,choices:[choice],requestId:receipt.requestId},{expectedVersion:0})).duplicate);
  if(kind==='dna')check(read().state);
}

async function play(room){
  const sprite=await room.evaluate(`(async()=>{
    const p=findPokemonRecord('red-spare'),before=JSON.stringify(p);
    const revision=backendSync.saveRequestedRevision;
    ensurePokemonRecordSprite(p);
    await new Promise(resolve=>setTimeout(resolve,0));
    return [p.chosenSpriteKey,pokemonRecordSpriteCandidates(p).length>0,
      JSON.stringify(p)===before,backendSync.saveRequestedRevision===revision];
  })()`);
  assert.deepEqual(sprite,['abra',true,true,true]);
  await development.throughBattle(room,{releasedParticipants:Object.values(awards).map(row=>row.donorId)});
  const s=room.read().state;
  check(s);
  for(const {pokemonId,donorId} of Object.values(awards)){
    const owner=record(s,pokemonId).trainerId;
    assert.equal(s.pokemonRecords.filter(p=>p.id===donorId).length,1);
    await room.switchBrowserSeat(room.seat(owner),{page:'teamBuilder',panel:null});
    const [trial,permanent,ability]=await room.evaluate(`(async()=>{
      await ensurePokemonBuildDataLoaded({renderOnLoad:false});
      const p=findPokemonRecord('${pokemonId}'),owner=state.players.find(row=>row.id===p.trainerId);
      const moves=legalMoveOptionsForPokemon(p,owner,{pokemonRecord:p}).map(m=>m.name);
      return [moves.includes("Ice Beam"),moves.includes("${pokemonId==='gold-bench'?'Dragon Darts':'Surf'}"),
        teambuilderAbilityOptionsForPokemon(p,{pokemonRecord:p}).includes("${pokemonId==='gold-bench'?'Drizzle':'Levitate'}")];
    })()`);
    assert.deepEqual([trial,permanent,ability],[false,true,true]);
    room.t.diagnostic(pokemonId+' now belongs to '+owner+'. Both server and team builder agree on trait availability.');
  }
}
module.exports={...development,marker:'five-trainer-donors',masteryReward:(key,id)=>key==='Kanto:G3'&&awards[id]?.reward,claimMastery,play};

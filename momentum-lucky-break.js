'use strict';
const equal=require('node:util').isDeepStrictEqual;
const lucky=require('./perk-lucky-break');
const commands=['use-lucky-break','keep-original','keep-reroll'];
const pending=spin=>spin?.luckyBreak?.stage==='comparing';
const windowFor=(game,spin)=>game.postRollWindows?.find(w=>w.source?.momentumSpinId===spin.id);
function available(game,spin){
  return !spin.luckyBreak&&lucky.availableForPlayer(game.state,spin.playerId);
}
function view(game,spin,slices){
  if(!pending(spin))return available(game,spin)?{canUseLuckyBreak:true}:{};
  const label=id=>slices.find(s=>s.id===id).name;
  return {luckyComparison:[label(spin.outcome),label(spin.luckyBreak.outcome)]};
}
function apply(game,spin,command,now,random){
  const wheel=require('./momentum-wheel'),win=windowFor(game,spin);
  const revision=spin.rerollRevision??1;
  if(win&&(win.status!=='decision'||win.pendingEffectId||win.revision!==revision))throw Error('Resolve the pending Momentum Wheel response first.');
  if(spin.choices||spin.completedAt)throw Error('This Momentum reward is already committed.');
  const before=structuredClone(spin),use=command==='use-lucky-break';
  if(use){
    if(!available(game,spin))throw Error('Lucky Break is unavailable.');
    const key=JSON.stringify(['lucky-momentum',spin.paymentId,spin.id,revision]);
    const draw=game.postRollReplay?.[key]??random();
    spin.luckyBreak={stage:'comparing',draw,outcome:wheel.outcomeForDraw(draw)};
    game.postRollReplay={...game.postRollReplay,[key]:draw};
    game.state=lucky.spendWheel(game.state,spin);
  }else{
    if(!pending(spin))throw Error('There is no pending Lucky Break comparison.');
    if(command==='keep-reroll'){
      spin.draw=spin.luckyBreak.draw;
      spin.outcome=wheel.outcomeForDraw(spin.draw);
      spin.rerollRevision=revision+1;
      if(win)win.revision=spin.rerollRevision;
    }
    spin.luckyBreak={stage:'spent'};
  }
  const id=require('node:crypto').randomUUID(),type='undoMomentumLuckyBreak';
  const {state}=game;
  (game.undoFoundation||={decisions:[],requests:[],receipts:[]}).decisions.push({
    id,type,status:'available',playerId:spin.playerId,series:state.series,gym:state.gym,
    before,after:structuredClone(spin),effects:win?.resolvedEffects.length??0
  });
  (state.log||=[]).unshift({id,type:'momentum-wheel',action:'reward',category:'series',playerId:spin.playerId,
    item:use?'Lucky Break · Comparing Momentum results.':'Lucky Break · Chose a Momentum result.',
    series:state.series,gym:state.gym,phase:'battle-results',timestamp:now,undoable:true,undoData:{actionType:type}});
}
function reason(game,d){
  const spin=game.momentumWheel?.spins.find(s=>s.id===d.after.id);
  if(!equal(spin,d.after))return 'Undo the later Momentum decision first.';
  const wheel=require('./momentum-wheel'),current=wheel.currentEntitlement(game,d.playerId);
  if(game.state.series!==d.series||game.state.gym!==d.gym||current.result?.paymentId!==spin.paymentId||
    current.entitlement?.id!==spin.entitlementId||wheel.reason(game,current.entitlement))
    return 'Restore the original Momentum Wheel before correcting Lucky Break.';
  const w=windowFor(game,spin);
  if(w&&(w.status!=='decision'||w.revision!==(spin.rerollRevision??1)||w.resolvedEffects.length!==d.effects))
    return 'Undo later Momentum responses first.';
  return '';
}
function reverse(game,d){
  const w=windowFor(game,d.after);
  if(w)w.revision=d.before.rerollRevision??1;
  if(!d.before.luckyBreak)game.state=lucky.restoreWheel(game.state,d.before);
  game.momentumWheel.spins=game.momentumWheel.spins.map(s=>s.id===d.after.id?structuredClone(d.before):s);
}
module.exports={commands,pending,view,apply,reason,reverse};

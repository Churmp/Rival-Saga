(function(){
  'use strict';
  const money=value=>'$'+formatMoney(value);
  let draft;
  const current=()=>currentPrivateGameplayView()?.betSlipOptions?.find(o=>o.playerId===state.activePlayerId);
  const name=id=>escapeHtml(state.players.find(p=>p.id===id)?.name||'Trainer');
  function renderParlay(parlay){
    if(!parlay)return '';
    const {choices,comparison,canUseLuckyBreak}=parlay;
    const label=p=>escapeHtml(p.name)+' · '+escapeHtml(p.tier);
    if(comparison){
      const {index,challenger}=comparison;
      return '<h4>Lucky Break · Keep one Parlay option</h4><p>Your other choices stay available.</p><div class="premium-choice-grid">'+
        '<button type="button" data-parlay-slot="'+index+'" data-parlay-choice="original">Keep '+label(choices[index])+'</button>'+
        '<button type="button" class="buy-button" data-parlay-slot="'+index+'" data-parlay-choice="reroll">Keep '+label(challenger)+'</button></div>';
    }
    return '<h4>Parlay won · Choose one Pokémon</h4><div class="premium-choice-grid">'+choices.map((p,i)=>
      '<div><button type="button" class="buy-button" data-parlay-claim="'+i+'">Take '+label(p)+'</button>'+
      (p.flock?'<button type="button" data-flock data-parlay-claim="'+i+'">Take '+escapeHtml(p.name)+' with Flock Bonus</button>':'')+
      (canUseLuckyBreak?'<button type="button" data-parlay-slot="'+i+'" data-parlay-choice="compare">Lucky Break · Reroll '+escapeHtml(p.name)+'</button>':'')+
      '</div>').join('')+'</div>';
  }
  function render(){
    const o=current();
    if(!o){draft=null;return '';}
    const scope=JSON.stringify([currentBackendGameId(),o.playerId,o.gymId,o.rows,o.locked,o.parlayCount]);
    if(draft?.scope!==scope)draft={scope,picks:o.rows.map(r=>({battleId:r.battleId,winnerId:r.winnerId||'',parlay:!!r.parlay}))};
    const count=draft.picks.filter(p=>p.parlay).length,needed=o.parlayCount??Math.min(3,o.rows.length);
    const total=o.cost+o.fee,afford=state.players.find(p=>p.id===o.playerId).balance>=total;
    const rows=o.rows.map((r,i)=>{
      const pick=draft.picks[i];
      if(o.locked){
        const label=r.result?r.result===r.winnerId?'Won':'Lost':r.open?(o.hedged?'Hedge used':'Not started'):'In progress';
        const targetButtons=reward=>o.rows.map((t,j)=>t.open?'<button type="button" data-reward="'+reward+'" data-claim="'+i+'" data-target="'+j+'">'+
          name(t.pair[0])+' vs '+name(t.pair[1])+' · '+name(t.winnerId)+'</button>':'').join('');
        const rewards=['normal','bonus'].map(reward=>{
          if(!r[reward])return '';
          const targets=r.canMove&&!(reward==='normal'&&r.bonus)?targetButtons(reward):'';
          return '<div class="action-visit-feature"><strong>'+(reward==='normal'?'Bet Slip':'Hot Streak')+' · '+money(r[reward])+'</strong> '+
            '<button type="button" class="buy-button" data-claim="'+i+'" data-reward="'+reward+'">Cash Out</button>'+
            (targets?'<p>Move to another prediction'+(o.fee?' · '+money(o.fee)+' Payday':'')+'</p><div class="premium-choice-grid">'+targets+'</div>':'')+'</div>';
        }).join('');
        return '<div class="bet-match"><span>'+name(r.pair[0])+' vs '+name(r.pair[1])+'</span><strong>'+name(pick.winnerId)+(pick.parlay?' · Parlay':'')+
          (r.staked?' · Hot Streak '+money(r.staked):'')+'</strong>'+
          (r.canHedge?'<button type="button" data-hedge="'+i+'">Hedge → '+name(r.pair.find(id=>id!==pick.winnerId))+(o.fee?' · '+money(o.fee):'')+'</button>':'<small>'+label+'</small>')+'</div>'+rewards;
      }
      return '<div class="bet-match">'+r.pair.map((id,j)=>'<button type="button" data-bet-row="'+i+'" data-side="'+j+'" aria-pressed="'+(pick.winnerId===id)+'" class="'+(pick.winnerId===id?'buy-button':'')+'">'+name(id)+'</button>').join('')+
        (needed?'<button type="button" data-parlay="'+i+'" aria-pressed="'+pick.parlay+'" '+(!pick.parlay&&count===needed?'disabled':'')+'>'+(pick.parlay?'✓ ':'')+'Parlay</button>':'')+'</div>';
    }).join('');
    return '<section class="action-visit-feature" data-bet-slip><h3>Bet Slip · '+(o.locked?'Locked':money(o.cost))+'</h3>'+
      (o.jackpot?'<p><strong>Full House Jackpot</strong> · Free base entries on your next Game Corner visit.</p>':'')+
      renderParlay(o.parlay)+
      (o.locked?'':'<p>Pick a winner in each matchup. Each $500 wager pays $1,000 on a win. '+(needed?'Select '+needed+' for Parlay · '+count+'/'+needed:'Locking the slip spends this Role.')+'</p>')+
      rows+(o.locked?'':'<button type="button" class="buy-button" data-lock-bet '+(!afford||count!==needed||draft.picks.some(p=>!p.winnerId)?'disabled':'')+'>Lock Bet Slip · '+money(total)+'</button>'+
      (o.fee?'<small>Includes '+money(o.fee)+' Payday</small>':'')+(afford?'':'<small>Insufficient funds</small>'))+'</section>';
  }
  document.addEventListener('click',async event=>{
    const button=event.target.closest?.('[data-bet-slip] button');
    if(!button||button.disabled)return;
    const o=current(),root=button.closest('[data-bet-slip]');
    if(!o||!draft)return;
    const {betRow,side,parlay,hedge,claim,target,reward}=button.dataset;
    if(betRow!==undefined)draft.picks[betRow].winnerId=o.rows[betRow].pair[side];
    else if(parlay!==undefined)draft.picks[parlay].parlay=!draft.picks[parlay].parlay;
    else{
      button.disabled=true;
      const chosen=o.parlay?.choices[button.dataset.parlayClaim];
      const input=button.dataset.parlayChoice?{step:'parlay',parlayChoice:button.dataset.parlayChoice,
        paymentId:o.parlay.paymentId,speciesId:o.parlay.choices[button.dataset.parlaySlot].id}:chosen?{step:'parlay',paymentId:o.parlay.paymentId,speciesId:chosen.id,useFlockBonus:button.hasAttribute('data-flock')}:
        claim!==undefined?{step:target===undefined?'cash':'move',battleId:o.rows[claim].battleId,targetId:o.rows[target]?.battleId,reward}:
        hedge!==undefined?{step:'hedge',battleId:o.rows[hedge].battleId}:{step:'lock',picks:structuredClone(draft.picks)};
      try{await requestServerTeamChange('bet-slip',o.playerId,'','',input);}
      finally{button.disabled=false;}
      return;
    }
    root.outerHTML=render();
    document.querySelector('[data-bet-slip] '+(parlay!==undefined?'[data-parlay="'+parlay+'"]':'[data-bet-row="'+betRow+'"][data-side="'+side+'"]'))?.focus({preventScroll:true});
  });
  function hasAction(){const o=current();return !!o&&(!o.locked||!!o.parlay||o.rows.some(r=>r.canHedge||r.normal||r.bonus));}
  globalThis.SagaBetSlip={render,hasAction};
})();

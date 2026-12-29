function pendingShopOrderBook(){
  return connectedUndoRoom()?currentPrivateGameplayView()?.shopOrderBook?.byPlayer||{}:
    SagaShopOrders.orders({state,pendingShopOrders:state.localShopOrders});
}

let shopOrderEdits=Promise.resolve();
let shopSalePreview=null;
function updateShopOrder(player,lines,replace=false){
  if(!requirePrivatePrepAccess(player,'Shop order'))return;
  const expectedOrder=pendingShopOrderBook()[player.id]||[];
  if(connectedUndoRoom()){
    const room=currentBackendGameId(),user=siteShellState.authenticatedUserId,epoch=backendSync.saveIdentityEpoch,gym=currentPhaseKey();
    shopOrderEdits=shopOrderEdits.then(()=>{
      if(room!==currentBackendGameId()||user!==siteShellState.authenticatedUserId||epoch!==backendSync.saveIdentityEpoch||gym!==currentPhaseKey())return false;
      return sendShopCommand(replace?'edit-order':'checkout',player.id,replace?{lines,expectedOrder}:{lines});
    });
    return shopOrderEdits;
  }
  try{
    const game={state,pendingShopOrders:state.localShopOrders};
    SagaShopOrders.edit(game,player.id,lines,replace);state.localShopOrders=game.pendingShopOrders;
    saveState();preserveScrollDuring(render);
    return true;
  }catch(e){alert(e.message);return false;}
}

function renderShopOrder(player,allowed){
  shopSalePreview=null;
  const panel=document.querySelector('[data-shop-order-panel]');
  if(!panel)return;
  const open=SagaShopOrders.isOpen(state);
  els.shopView.classList.toggle('shop-order-open',open);
  const toggle=document.getElementById('shopOrderToggle');
  toggle.hidden=!open||!allowed;
  if(panel.dataset.trainer!==player.id||toggle.hidden){
    toggle.setAttribute('aria-expanded','false');panel.classList.remove('order-expanded');
  }
  panel.dataset.trainer=player.id;
  const setExpanded=expanded=>{
    toggle.setAttribute('aria-expanded',String(expanded));panel.classList.toggle('order-expanded',expanded);
    (expanded?panel.querySelector('button'):toggle)?.focus();
  };
  toggle.onclick=()=>setExpanded(toggle.getAttribute('aria-expanded')!=='true');
  panel.hidden=!open||!allowed;panel.replaceChildren();
  if(panel.hidden)return;
  const rewardPending=SagaBrokeBoyBonus.pending(state)===player.id && currentProfileCanControlPlayer(player);
  toggle.textContent=rewardPending?'Choose Shop reward':'Your order';
  const lines=pendingShopOrderBook()[player.id]||[];
  let quote,error;
  try{quote=SagaShopOrders.quote(state,player.id,lines);}catch(e){error=e.message;}
  if(quote?.sale)shopSalePreview={player,net:quote.sale.income.amount-quote.sale.fee};
  const money=n=>(n<0?'−$':'$')+formatMoney(Math.abs(n));
  const bonusCredit=SagaBrokeBoyBonus.credit(state,player.id);
  const totals=[['Balance',player.balance],...(quote?.sale?[['Sale proceeds',quote.sale.income.amount]]:[]),
    ...(quote?.sale?.fee?[['Payday cost',quote.sale.fee]]:[]),...(bonusCredit?[['Broke Boy Bonus credit',bonusCredit]]:[]),
    ['Order total',quote?.total],...(quote?.credit?[['Credit applied',quote.credit]]:[]),['After shopping',quote?.balanceAfter]];
  panel.innerHTML='<header><h2>Your Shop order</h2><span>Charged at End Shopping</span></header><div class="shop-order-totals">'+
    totals.map(([label,n])=>'<div><span>'+label+'</span><strong>'+(n==null?'—':money(n))+'</strong></div>').join('')+'</div>';
  const close=document.createElement('button');close.type='button';close.className='ghost-button shop-order-close';close.textContent='Back to products';
  close.onclick=()=>setExpanded(false);panel.querySelector('header').append(close);
  if(rewardPending){
    const group=document.createElement('fieldset');
    group.className='shop-reward-choice';
    const title=document.createElement('legend');title.textContent='Broke Boy Bonus';group.append(title);
    for(const [choice,label] of [['cash','Take $2,000 cash'],['credit','Take $3,000 Shop Credit']]){
      const button=document.createElement('button');button.type='button';button.className='ghost-button';
      button.dataset.brokeBoyChoice=choice;button.textContent=label;
      button.onclick=()=>{
        if(!requirePrivatePrepAccess(player,'Broke Boy Bonus'))return;
        if(connectedUndoRoom())return sendShopCommand('broke-boy-'+choice,player.id);
        try{
          const decision=SagaBrokeBoyBonus.choose(state,player.id,choice,crypto.randomUUID(),new Date().toISOString());
          state.log[0].undoData.decision=decision;saveState({immediate:true});render();
        }catch(e){alert(e.message);}
      };
      group.append(button);
    }
    const note=document.createElement('small');note.textContent='Unused credit expires at End Shopping.';group.append(note);
    panel.querySelector('header').after(group);
  }
  renderShopSaleSelection(panel,player,lines,money);
  renderShopSaleSelection(panel,player,lines,money,true);
  renderShopSaleSelection(panel,player,lines,money,true,true);
  if(error||(quote?.sale?.fee>0&&quote.sale.fee>player.balance)||(quote?.charge>0&&quote.balanceAfter<0)){
    const message=document.createElement('p');message.setAttribute('role','status');
    message.textContent=error||(quote.sale?.fee>0&&quote.sale.fee>player.balance?'Payday requires '+money(quote.sale.fee)+' in cash before the sale.':'Your projected balance is '+money(quote.balanceAfter)+'.');panel.append(message);
  }
  if(!lines.length){const empty=document.createElement('p');empty.textContent='Your order is empty.';panel.append(empty);}
  for(const [key,title,selection,receipt,available] of [
    ['regularUnit','Shop Regular',quote?.regularSelection,quote?.shopRegular,SagaShopCheckout.regularAvailable],
    ['blackMarketUnit','Black Market',quote?.blackMarketSelection,quote?.blackMarket,SagaShopCheckout.blackMarketAvailable]
  ]){
    if(!available(state,player.id))continue;
    const label=document.createElement('label'),select=document.createElement('select');
    label.textContent=title+' ';select.dataset[key]='';
    select.add(new Option('Save this Gym’s use',''));
    for(const [i,line] of lines.entries()){
      if(SagaSellMechanic.isSale(line)||key==='blackMarketUnit'&&!SagaShopCheckout.blackMarketEligible(line.shopType,line.id))continue;
      const name=quote?.rows.find(r=>r.shopType===line.shopType&&r.id===line.id)?.name||'Unavailable product';
      for(let n=1;n<=line.quantity;n++)select.add(new Option(name+(line.quantity>1?' · '+n+' of '+line.quantity:''),i+':'+n,false,line[key]===n));
    }
    if(select.options.length===1)continue;
    select.onchange=()=>updateShopOrder(player,lines.map((line,i)=>{
      const [index,unit]=select.value.split(':'),next={...line};
      delete next[key];
      if(select.value&&Number(index)===i){
        next[key]=Number(unit);
        const other=key==='regularUnit'?'blackMarketUnit':'regularUnit';
        if(next[other]===next[key]){
          const price=SagaShopCheckout.product(line.shopType,line.id)?.price;
          if(SagaShopCheckout.regularSavings(price)===SagaShopCheckout.blackMarketSavings(price))delete next[other];
        }
      }
      return next;
    }),true);
    label.append(select);panel.append(label);
    if(selection){
      const note=document.createElement('p');
      note.textContent=receipt?title+' saves '+money(receipt.savings)+' on this unit.':'Another discount covers this unit. Your '+title+' use stays available.';
      panel.append(note);
    }
  }
  for(const [index,line] of lines.entries()){
    if(SagaSellMechanic.isSale(line))continue;
    const q=quote?.rows.find(r=>r.id===line.id&&r.shopType===line.shopType);
    const name=q?.name||SagaShopCheckout.product(line.shopType,line.id)?.name||'Unavailable product';
    const row=document.createElement('div');row.className='shop-order-row';
    const title=document.createElement('strong');title.textContent=name;
    const pricing=document.createElement('span');
    if(q){
      const units=new Map();for(const price of q.prices)units.set(price,(units.get(price)||0)+1);
      pricing.textContent=[...units].map(([n,count])=>count+' × '+money(n)).join(' + ')+' = '+money(q.prices.reduce((a,b)=>a+b,0));
    }
    const quantity=document.createElement('input');quantity.type='number';quantity.min=1;quantity.max=99;quantity.value=line.quantity;
    quantity.setAttribute('aria-label','Order quantity for '+name);
    quantity.onchange=()=>{const value=Number(quantity.value);if(!Number.isInteger(value)||value<1||value>99){quantity.value=line.quantity;return;}
      return updateShopOrder(player,lines.map((l,i)=>{
        if(i!==index)return l;
        const next={...l,quantity:value};if(next.regularUnit>value)delete next.regularUnit;if(next.blackMarketUnit>value)delete next.blackMarketUnit;return next;
      }),true);};
    const remove=document.createElement('button');remove.type='button';remove.className='ghost-button';remove.textContent='Remove';
    remove.setAttribute('aria-label','Remove '+name+' from order');remove.onclick=()=>updateShopOrder(player,lines.filter((_,i)=>i!==index),true);
    row.append(title,pricing,quantity,remove);panel.append(row);
  }
}

function renderShopSaleSelection(panel,player,lines,money,salvage=false,trail=false){
  const shopType=trail?'trail':salvage?'salvage':'sale';
  const selected=lines.filter(line=>line.shopType===shopType);
  const hiker=trail&&SagaSellMechanic.trailSource(state,player.id);
  const source=trail?hiker?.id:salvage && SagaSellMechanic.salvageSource(state,player.id);
  const uses=salvage?(source?[{id:source}]:[]):SagaPerkRuntime.sellMechanicUses(state,player.id);
  if(!uses.length&&!selected.length)return;
  const group=document.createElement('fieldset');group.className='shop-sale-selection';
  const title=document.createElement('legend');title.textContent=trail?'Trailside Trading':salvage?'Salvage Market':'The Sell Mechanic';group.append(title);
  const eligible=SagaSellMechanic.products(player,salvage,state,trail);
  const remaining=(hiker?.counters||0)-selected.reduce((n,l)=>n+(l.fullQuantity||0),0);
  const note=document.createElement('small');
  note.textContent=salvage?(eligible.size?'Choose copies to sell for half their listed value at End Shopping.':'No eligible Items, TMs or Tokens to sell.'):
    eligible.size?'Select owned copies to sell at 75% of listed price. End Shopping uses the Perk once for the full sale.':'No eligible TMs or Items to sell.';
  if(trail)note.textContent=eligible.size?'Sell at half price or spend 1 Trail Counter per full-price Item. After settlement: '+remaining+' counter'+(remaining===1?'':'s')+' · '+remaining*50+' Stone EVs.':'No eligible Items to sell.';
  group.append(note);
  const change=async next=>{
    group.disabled=true;
    try{await updateShopOrder(player,next,true);}finally{group.disabled=false;}
  };
  const use=selected.length?uses.find(u=>u.id===selected[0].assignmentId):uses[0];
  const counts=new Map(),seen=new Map();
  for(const item of eligible.values())counts.set(item.name,(counts.get(item.name)||0)+1);
  if(use)for(const item of [...eligible.values()].sort((a,b)=>b.listedPrice-a.listedPrice||a.name.localeCompare(b.name))){
    const label=document.createElement('label'),box=document.createElement('input');
    box.type='checkbox';box.dataset.shopSale=item.id;box.checked=selected.some(l=>l.id===item.id);
    box.dataset.shopSaleKind=shopType;
    box.disabled=lines.some(l=>SagaSellMechanic.isSale(l)&&l.shopType!==shopType&&l.id===item.id);
    box.onchange=()=>change(box.checked?[...lines,{shopType,id:item.id,quantity:1,assignmentId:use.id}]:
      lines.filter(l=>!SagaSellMechanic.isSale(l)||l.id!==item.id));
    const index=(seen.get(item.name)||0)+1;seen.set(item.name,index);
    const copy=counts.get(item.name)>1?' ('+index+' of '+counts.get(item.name)+')':'';
    label.append(box,document.createTextNode(item.name+copy+' · '+(salvage?'Listed '+money(item.listedPrice)+' · Sell for ':'')+money(item.salePrice)));group.append(label);
    if(salvage&&item.available>1&&box.checked){
      const count=document.createElement('input');count.type='number';count.min=1;count.max=item.available;
      count.value=selected.find(l=>l.id===item.id).quantity;count.setAttribute('aria-label','Sell quantity for '+item.name);
      count.onchange=()=>change(lines.map(l=>l.shopType===shopType&&l.id===item.id?{...l,quantity:Number(count.value),...(trail?{fullQuantity:Math.min(l.fullQuantity||0,Number(count.value))}:{})}:l));
      group.append(count);
    }
    if(trail&&box.checked){
      const row=selected.find(l=>l.id===item.id),full=row.fullQuantity||0;
      const option=document.createElement('label'),input=document.createElement('input');
      input.type=row.quantity===1?'checkbox':'number';
      input.checked=full>0;input.value=full;input.min=0;input.max=Math.min(row.quantity,remaining+full);
      input.disabled=!full&&remaining<=0;
      input.onchange=()=>change(lines.map(l=>l===row?{...l,fullQuantity:row.quantity===1?Number(input.checked):Number(input.value)}:l));
      option.append(input,document.createTextNode((row.quantity===1?'Full price':'Full-price quantity')+' · '+money(item.listedPrice)+' per '+item.name+' · 1 counter each'));
      group.append(option);
    }
  }
  if(selected.length){
    const clear=document.createElement('button');clear.type='button';clear.className='ghost-button';clear.textContent='Clear sale';
    clear.onclick=()=>change(lines.filter(l=>l.shopType!==shopType));group.append(clear);
  }
  panel.append(group);
}

async function settlePendingShopOrders(){
  if(connectedUndoRoom())return sendShopCommand('settle-orders',activePlayer().id);
  try{
    const hasSale=Object.values(pendingShopOrderBook()).some(lines=>lines.some(SagaSellMechanic.isSale));
    const game={paydayPaymentReceipts:state.localShopPaydayReceipts,state:{...state,players:structuredClone(state.players),phaseState:structuredClone(state.phaseState),
      ...(hasSale?{perkSystem:structuredClone(state.perkSystem)}:{}),
      moneyLedger:[...(state.moneyLedger||[])],log:[...(state.log||[])]},pendingShopOrders:state.localShopOrders};
    const d=SagaShopOrders.settle(game,new Date().toISOString(),crypto.randomUUID());
    Object.assign(state,{players:game.state.players,phaseState:game.state.phaseState,moneyLedger:game.state.moneyLedger,log:game.state.log});
    if(hasSale)state.perkSystem=game.state.perkSystem;
    if(game.paydayPaymentReceipts)state.localShopPaydayReceipts=game.paydayPaymentReceipts;
    delete state.localShopOrders;(state.localShopSettlements||={})[d.id]=d;
    saveState({immediate:true});render();return true;
  }catch(error){alert(error.message);return false;}
}


"use strict";

// Presentation only. The server projections remain authoritative for availability,
// selected sets and private data. Keep decisions separate from read-only intelligence.
const battleFocusSelection = new Map(), battleReferenceOpen = new Map();
// Only use the identity supplied by the visible choice, never a private set or roster lookup.
function battlePickCard(name, caption, attrs, selected, disabled = false) {
  return `<button type="button" class="battle-pick" ${attrs} aria-pressed="${selected}" ${disabled ? "disabled" : ""}>
    ${ClassScenes.sprite(name)}<strong>${escapeHtml(name)}</strong><small>${escapeHtml(caption)}</small>
  </button>`;
}
const battleFocusKey = () => JSON.stringify([currentBackendGameId(),siteShellState.authenticatedUserId,backendSync.saveIdentityEpoch,currentPhaseKey(),state.activePlayerId]);
function battleLoadoutChoicePending(player,team) {
  if (!team?.locked || !battleTeamsRevealed() || !team.lockedSlots?.some(slot=>slot.adaptiveLoadout||slot.equipmentManager)) return false;
  const battle=rangerReserveBattle(player.id);
  return !!battle && battle.status==='Not Started' && !team.adaptiveSelections?.[battle.id];
}
function battleReserveChoicePending(player,team) {
  if (!team?.locked || !battleTeamsRevealed() || !currentRangerReserveRegistration(player.id)) return false;
  const battle=rangerReserveBattle(player.id);
  const stage=battlePhaseStateMeta().formatSelectionPhase;
  const leads=currentPrivateGameplayView()?.openLeads;
  return !!battle && battle.status==='Not Started' && !team.rangerReserve?.preparedBattles?.[battle.id] && (!stage||stage==='completed') && (!leads||leads.revealed);
}
function battlePreparationChoice(command) {
  return ['instant-fusion','counter-team','minor-inconvenience','answer-minor'].includes(command);
}
function battleFocusGroup(id,label,content) {
  const panel=document.createElement('div');
  panel.className='battle-focus-panel';panel.dataset.battleFocusPanel=id;
  if(typeof content==='function')content(panel);else panel.innerHTML=content||'';
  return panel.children.length||panel.textContent.trim()?{id,label,panel}:null;
}
function selectBattleFocus(root,id) {
  root.querySelectorAll('[data-battle-focus-tab]').forEach(tab=>tab.setAttribute('aria-pressed',String(tab.dataset.battleFocusTab===id)));
  root.querySelectorAll('[data-battle-focus-panel]').forEach(panel=>panel.hidden=panel.dataset.battleFocusPanel!==id);
  battleFocusSelection.set(battleFocusKey(),id);
}
function renderBattleDecisionDesk() {
  const root=document.getElementById('battleDecisionDesk');
  if(!root)return;
  root.replaceChildren();root.hidden=true;
  if(!['battle','battle-results'].includes(currentPhase()))return;
  const view=currentPrivateGameplayView();
  const teams=currentPhaseTeams();
  const substep=battlePhaseSubstep();
  const revealed=battleTeamsRevealed();
  const owned=state.players.filter(p=>privatePrepAccessForPlayer(p,'battle decisions').allowed);
  const playerGroup=(id,label,render)=>battleFocusGroup(id,label,owned.map(player=>{
    const body=render(player,teams[player.id]||{});
    if (!body) return '';
    const owner = ['reserve','reports'].includes(id) ? '' : '<strong class="battle-focus-owner">'+escapeHtml(player.name)+'</strong>';
    return '<div class="battle-focus-trainer">'+owner+body+'</div>';
  }).join(''));
  const groups=[
    battleFocusGroup('reveals','Team reveal',panel=>renderTeamRevealChoices(panel,view?.teamReveals,{mode:'battle'})),
    battleFocusGroup('roar','Ancient Roar',renderAncientRoar()),
    battleFocusGroup('gambit','Final Gambit',panel=>renderFinalGambit(panel,view?.finalGambit)),
    battleFocusGroup('party-edits','Pit Stop',panel=>renderPartyEdits(panel,view?.partyEdits,{mode:'battle'})),
    revealed&&playerGroup('reserve','Reserve lineup',(player,team)=>battleReserveChoicePending(player,team)?renderRangerReservePreparation(player,team):''),
    revealed&&playerGroup('loadouts','Loadout choice',(player,team)=>battleLoadoutChoicePending(player,team)?renderAdaptiveLoadout(player,team,true):''),
    revealed&&playerGroup('costume','Costume Change',(player,team)=>{
      const battle=rangerReserveBattle(player.id);return battle?.status==='Not Started'?renderCostumeChange(player,team):'';
    }),
    substep==='teamPreview'&&playerGroup('plot','Plot Twist',player=>globalThis.PlotTwistUI?.render(player)||''),
    substep==='teamPreview'&&playerGroup('reports','Request reports',player=>renderPrivateBattleReports(player,{mode:'choices'})),
    revealed&&battleFocusGroup('swaps','Party substitutions',renderPartySwapOptions('volt-switch')+renderPartySwapOptions('legacy-substitute')),
    revealed&&battleFocusGroup('rematch','Family Business',renderFamilyBusinessOptions()),
    battleFocusGroup('grit',"Beginner's Grit",beginnersGritMarkup()),
    globalThis.SagaBetSlip?.hasAction?.()&&battleFocusGroup('bet','Bet Slip',globalThis.SagaBetSlip.render())
  ].filter(Boolean);
  if(!groups.length)return;
  root.hidden=false;
  const heading=document.createElement('header');heading.className='battle-focus-heading';
  heading.innerHTML='<h3>Battle decisions</h3><span>'+groups.length+' available</span>';
  const nav=document.createElement('div');nav.className='battle-focus-nav';nav.setAttribute('aria-label','Available battle decisions');
  groups.forEach(group=>{
    const button=document.createElement('button');button.type='button';button.dataset.battleFocusTab=group.id;button.textContent=group.label;nav.append(button);
  });
  root.append(heading,nav,...groups.map(group=>group.panel));
  const previous=battleFocusSelection.get(battleFocusKey());
  selectBattleFocus(root,groups.some(group=>group.id===previous)?previous:groups[0].id);
}

function showboatReferenceMarkup() {
  const stats=['hp','atk','def','spa','spd','spe'];
  return state.players.flatMap(player=>{
    const row=SagaShowboat.current(state,player.id);if(!row)return [];
    const panels=SagaShowboat.revealedSets(row).map((set,i,sets)=>{
      const fields=[[row.revealedItems?'Held Items':'Held Item',row.revealedItems?.join(' / ')||set.item],['Moves',set.moves.join(', ')],['Ability',set.ability],['Nature',set.nature],['Tera Type',set.teraType],...['evs','ivs'].map(k=>[k.toUpperCase(),stats.map(stat=>stat.toUpperCase()+' '+set[k][stat]).join(' · ')])];
      return '<section class="action-visit-feature">'+(sets.length>1?'<h3>Set '+(i+1)+'</h3>':'')+fields.map(([name,value])=>'<div class="teambuilder-info-row"><span>'+escapeHtml(name)+'</span><strong>'+escapeHtml(value||'None')+'</strong></div>').join('')+'</section>';
    });
    return ['<details class="teambuilder-inspector"><summary>Showboat · '+escapeHtml(player.name)+"'s "+escapeHtml(row.species)+' · +2 Levels</summary><div class="showboat-sets">'+panels.join('')+'</div></details>'];
  }).join('');
}
function mountTeambuilderBattleReferences(player) {
  const root=els.teambuilderSlots?.querySelector('[data-teambuilder-battle-reference]');
  if(!root||!privatePrepAccessForPlayer(player,'battle references').allowed)return;
  const view=currentPrivateGameplayView(),team=currentPhaseTeams()[player.id]||{};
  const intel=document.createElement('div');intel.className='teambuilder-battle-reference-content';
  intel.innerHTML='<div id="showboatReveals">'+showboatReferenceMarkup()+'</div>'+renderPrivateBattleReports(player,{mode:'intel'});
  for(const opponent of state.players.filter(p=>p.id!==player.id)){
    const projected=currentPhaseTeams()[opponent.id];
    const markers=projected&&renderAdaptiveLoadout(opponent,projected,false);
    if(markers)intel.insertAdjacentHTML('beforeend','<div class="teambuilder-scout-revealed"><strong>'+escapeHtml(opponent.name)+'</strong>'+markers+'</div>');
  }
  renderTeamRevealChoices(intel,view?.teamReveals,{mode:'reference'});
  renderPartyEdits(intel,view?.partyEdits,{mode:'reference',playerId:player.id});
  intel.insertAdjacentHTML('beforeend',openLeadsRevealMarkup()+renderDownhillExport(player,team)+renderCostumeChangeExport(player,team));
  if(intel.textContent.trim()||intel.querySelector('textarea')){root.append(intel);root.open=!!battleReferenceOpen.get(battleFocusKey()+'|reference');}
  else root.remove();
  const prep=els.teambuilderSlots?.querySelector('[data-teambuilder-prep-decisions]');
  if(!prep)return;
  const panel=document.createElement('div');panel.className='teambuilder-battle-reference-content';
  renderTeamRevealChoices(panel,view?.teamReveals,{mode:'preparation',playerId:player.id});
  renderPartyEdits(panel,view?.partyEdits,{mode:'preparation',playerId:player.id});
  if(panel.children.length){prep.querySelector('summary').textContent='Team decisions · '+panel.children.length;prep.append(panel);prep.open=!!battleReferenceOpen.get(battleFocusKey()+'|preparation');}else prep.remove();
}

document.addEventListener('toggle',event=>{
  const detail=event.target;
  if(detail.matches?.('[data-teambuilder-battle-reference],[data-teambuilder-prep-decisions]'))
    battleReferenceOpen.set(battleFocusKey()+(detail.hasAttribute('data-teambuilder-battle-reference')?'|reference':'|preparation'),detail.open);
},true);

document.addEventListener('click',async event=>{
  const tab=event.target.closest?.('[data-battle-focus-tab]');
  if(tab){selectBattleFocus(tab.closest('#battleDecisionDesk'),tab.dataset.battleFocusTab);return;}
  const report=event.target.closest?.('#battleDecisionDesk [data-receive-battle-report]');
  if(report){await receivePrivateBattleReport(report);return;}
  const pick=event.target.closest?.('#battleDecisionDesk [data-report-opponent]');
  if(pick){toggleBattleReportPick(pick);return;}
  const choice=event.target.closest?.('#battleDecisionDesk [data-ranger-reserve-select]');
  if(choice){
    const panel=choice.closest('[data-reserve-lineup]');
    for(const card of panel.querySelectorAll('[data-ranger-reserve-select]'))card.setAttribute('aria-pressed',String(card===choice));
    const current=panel.querySelector('[data-current-reserve]');
    const name=choice.querySelector('strong').textContent;
    panel.querySelector('output').textContent=!current ? name+' will sit out this battle.'
      : current===choice ? name+' stays in Reserve.'
      : current.querySelector('strong').textContent+' joins the lineup. '+name+' goes to Reserve.';
    panel.querySelector('[data-ranger-prepare]').disabled=false;
    return;
  }
  const reserve=event.target.closest?.('#battleDecisionDesk [data-ranger-prepare]');
  if(reserve){
    const selected=reserve.closest('[data-reserve-lineup]').querySelector('[data-ranger-reserve-select][aria-pressed="true"]');
    if(selected)prepareRangerReserveBattle(reserve.dataset.rangerPrepare,selected.value);
  }
});

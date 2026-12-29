'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
test('Foresight reuses private report cards, escapes content, hides IDs and clears on identity change',()=>{
 const context=vm.createContext({Map,document:{querySelectorAll:()=>[]},currentBackendGameId:()=> 'game',siteShellState:{authenticatedUserId:'alice'},backendSync:{saveIdentityEpoch:1},currentPhaseKey:()=> 'Kanto:G1',privatePrepAccessForPlayer:()=>({allowed:true}),currentPhase:()=> 'battle',battlePhaseStateMeta:()=>({substep:'teamPreview'}),state:{players:[{id:'b',name:'Rival'}]},escapeHtml:value=>String(value).replaceAll('<','&lt;').replaceAll('>','&gt;')});
 vm.runInContext(fs.readFileSync(require.resolve('../battle-report-ui.js'),'utf8'),context);
 context.acceptPrivateGameplayView({foresightReports:[{id:'server-only-id',playerId:'a',targets:[{pokemonRecordId:'internal-pokemon-id',ownerPlayerId:'b',species:'Abra',revisionNumber:1,set:{moves:['<script>'],ability:'Synchronize',item:'Leftovers',items:['Leftovers','Choice Scarf'],nature:'Timid',level:50,teraType:'Psychic',evs:{hp:4},ivs:{atk:0}}}]}]});
 const html=context.renderPrivateBattleReports({id:'a'});assert.match(html,/Foresight/);assert.match(html,/Synchronize/);assert.match(html,/Leftovers.*Choice Scarf/);assert.match(html,/&lt;script&gt;/);assert.doesNotMatch(html,/server-only-id|internal-pokemon-id|<script>/);
 assert.equal(context.renderPrivateBattleReports({id:'b'}),'');context.siteShellState.authenticatedUserId='bob';assert.equal(context.renderPrivateBattleReports({id:'a'}),'');
 context.siteShellState.authenticatedUserId='alice';context.acceptPrivateGameplayView({foresightReports:[{playerId:'a',targets:[]}]});assert.match(context.renderPrivateBattleReports({id:'a'}),/None of your marked/);
 context.resetPrivateGameplayView();assert.equal(context.renderPrivateBattleReports({id:'a'}),'');
});

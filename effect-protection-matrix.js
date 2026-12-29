'use strict';
// Implementation coverage, not gameplay authority. Extends existing source catalogs.
const tokenScopes={
 pokemon:['champion-s-tribute','knock-off-curse','wicked-blow','arena-trap','common-candy','clear-smog','steal-token'],
 player:['embargo','cold-wave','taunt','rebrand','infestation'],
 players:['incinerate'],
 resolvedRoster:['revenge','surging-strikes','haze-curse','devolve-token','foresight-curse'],
 roster:['inverse-candy','silencing-curse','imprison-curse','toxic-curse','iron-ball-curse','flame-curse']
};
const rewardPolicies={
 'identity-crisis':'exclude-players',
 'restriction-order':'exclude-targets',
 'no-escape':'exclude-targets','end-of-the-road':'exclude-targets',
 'hostile-takeover':'exclude-targets','loan-shark':'exclude-targets',
 'new-tricks':'exclude-targets','wicked-blow':'exclude-targets',
 'surging-strikes':'exclude-targets','the-smog-thickens':'exclude-targets',
 'forced-trade':'cancel-effect','the-great-reset':'exclude-targets','total-embargo':'exclude-players','loadout-reroll':'exclude-players','perk-rebrand':'exclude-players','new-world-order':'exclude-players','asset-seizure':'exclude-players','incinerate':'exclude-players','tax-season':'exclude-targets','musical-chairs':'exclude-targets','roster-roulette':'exclude-targets','class-shuffle':'exclude-players','perk-shuffle':'exclude-players','waiver-claim':'exclude-targets','rebrand':'exclude-players','bluntmons':'exclude-players','monotype':'exclude-players','type-clause':'exclude-players'
};
const adapters=Object.freeze({
 'identity-crisis':'class-shuffle',
 'no-escape':'no-escape','end-of-the-road':'end-road','hostile-takeover':'takeover',
 'loan-shark':'loan-shark','new-tricks':'new-tricks','wicked-blow':'downgrade',
 'surging-strikes':'downgrade','the-smog-thickens':'smog','forced-trade':'forced-trade',
 'the-great-reset':'great-reset','total-embargo':'total-embargo','loadout-reroll':'loadout','perk-rebrand':'loadout','new-world-order':'new-world-order','asset-seizure':'asset-seizure','incinerate':'incinerate','tax-season':'tax-season','musical-chairs':'chairs','roster-roulette':'roster-roulette','class-shuffle':'class-shuffle','perk-shuffle':'perk-shuffle','waiver-claim':'waiver','restriction-order':'restriction-order','rebrand':'rebrand','bluntmons':'bluntmons','monotype':'bluntmons','type-clause':'bluntmons'
});
// Families describe existing implementation structure, not new protection rulings.
const pendingFamilies={
 'incinerate':['player-resources','inventory-plans'],
 'asset-seizure':['player-resources','inventory-plans'],
 'loadout-reroll':['player','saved-loadout-plan'],
 'perk-rebrand':['player','saved-loadout-plan'],
 'rebrand':['player','class-replacement'],
 'new-world-order':['player-cash','before-ledger-transfer'],
 'musical-chairs':['roster-allocation','before-saved-allocation'],
 'roster-roulette':['roster-allocation','before-saved-allocation'],
 'class-shuffle':['players','before-saved-allocation'],
 'perk-shuffle':['players','before-saved-allocation'],
 'tax-season':['exact-pokemon','each-retaliation-step'],
 'restriction-order':['species','persistent-species-exclusions'],
 'bluntmons':['players','before-next-gym-format'],
 'monotype':['players','before-next-gym-format'],
 'type-clause':['players','before-next-gym-format'],
 'identity-crisis':['players','before-saved-allocation']
};
// Explicitly inspected award boundaries and ruled built-in consequences. Granting access/Tokens does not
// classify later service use/activation. New catalog entries remain unassessed.
const noPresenceAwards=Object.fromEntries([
 ['training',['action-replay','lake-of-rage','battle-certification','ace-pass','intensive-training','power-level','rare-candy-xl'],'victory-road-training.js','owned development grants'],
 ['training',['starter-pack','candy-jar'],'victory-road-rewards.js','inventory/Badge grants; later Token use is separate'],
 ['training',['headstart','fast-track'],'victory-road-headstart.js','future Action or tier-access benefit'],
 ['city',['headstart'],'victory-road-headstart.js','future Action benefit'],
 ['city',['black-market-access','reassignment-office','vending-machine','department-store-vip','battle-frontier-vip','route-pass','bulletin-board-insider','pok-mon-center-platinum','ranger-contract','graveyard-license','high-roller','sanctions-office','repo-office','swap-meet','fusion-lab','estate-office','dragon-s-den'],'victory-road-city.js','access grant only; later service effects require their own protection'],
 ['token',['normal-token-combined','ditto-duo'],'victory-road-rewards.js','Token grant only; later activation is separate'],
 ['token',['token-draft','token-vault'],'victory-road-token-draft.js','owned Token choice and grant'],
 ['token',['double-draw','triple-draw'],'victory-road-token-cascade.js','additional reward spins'],
 ['token',['token-contract'],'victory-road-token-contract.js','spends awarded credit; no owned-resource loss'],
 ['control',['control-package'],'victory-road-rewards.js','Token grant only; later activation is separate'],
 ['mastery',['move-injection','almost-any-ability','stab-technique','tera-crown'],'victory-road-mastery.js','owned customization grants'],
 ['mastery',['experimentation','move-draft','ability-draft'],'victory-road-experimentation.js','owner customization choices and grants'],
 ['mastery',['inheritance'],'victory-road-inheritance.js','voluntary owned donor release and replacement customization'],
 ['mastery',['dna-splice'],'victory-road-dna-splice.js','voluntary owned donor release for development'],
 ['mastery',['masterpiece'],'victory-road-masterpiece.js','customization grant with optional purchase cost'],
 ['risk',['blood-price'],'victory-road-risk.js','voluntary owned sacrifice cost'],
 ['risk',['bounty-hunter','ironman-contract'],'victory-road-risk-challenges.js','reward qualification; no existing resource loss'],
 ['risk',['no-insurance'],'victory-road-risk-contracts.js','roller accepts personal restriction for reward; recipient injection is beneficial'],
 ['risk',['devil-s-contract'],'victory-road-risk-contracts.js','built-in consequences excluded by December 10 ruling, including rival recipients; separately applied eligible Negative Effects retain Presence'],
 ['risk',['all-in'],'victory-road-all-in-consequences.js','built-in consequences excluded by December 10 ruling; separately applied eligible Negative Effects retain Presence'],
 ['discovery',['route-explorer'],'victory-road-rewards.js','Token grant only; later activation is separate'],
 ['discovery',['survey-team','uncharted-territory','deep-expedition'],'victory-road-discovery.js','private resident knowledge and new roster acquisition; no opposing roster removal'],
 ['discovery',['draft-pick','rare-sighting','lottery-pick'],'victory-road-pokemon.js','new roster acquisition; no opposing roster removal'],
 ['discovery',['missing-piece'],'victory-road-missing-piece.js','chosen new roster acquisition; no opposing roster removal'],
 ['discovery',['swarm','type-radar'],'victory-road-route-choices.js','private resident knowledge and new roster acquisitions'],
 ['identity',['promotion'],'victory-road-promotion.js','owner voluntarily replaces their own Class; acquisition effects remain source-specific'],
 ['identity',['classy'],'victory-road-class-access.js','accepted optional copied-Class grant; primary ownership is unchanged, later abilities retain their own protection'],
 ['identity',['dual-citizenship'],'victory-road-class-access.js','accepted voluntary ability/Perk copying; donor retains ownership, later abilities retain their own protection'],
 ['identity',['roll-a-perk','perk-ascension'],'victory-road-rewards.js','owner offer grant or voluntary owned-Perk sacrifice for upgrade; later Perk effects are separate'],
 ['identity',['rebrand-token'],'victory-road-rewards.js','Token grant only; hostile Rebrand activation retains Presence'],
 ['sanctuary',['safe-haven','protective-custody'],'victory-road-safe-haven.js','owned protection grants; no hostile application'],
 ['sanctuary',['insurance-policy'],'insurance-policy.js','grant only; owner may allocate coverage or pass before Substitute when loss is threatened'],
 ['sanctuary',['guardian-angel'],'guardian-angel.js','grant only; owner may protect an eligible recipient or pass before Substitute'],
 ['sanctuary',['witness-protection'],'witness-protection.js','owned player protection grant'],
 ['sanctuary',['protection-package'],'victory-road-token-draft.js','Protection Token grant; later activation is separate'],
 ['sanctuary',['jailbreak'],'victory-road-jailbreak.js','personal Restrict exemption and global Unbans; no negative recipient effect'],
 ['sanctuary',['full-recovery'],'victory-road-full-recovery.js','removes eligible harm and restores owned released Pokemon; contract exclusions remain'],
 ['sanctuary',['ceasefire'],'victory-road-ceasefire.js','cash and scheduled global prohibition on hostile declarations; not a recipient harm exemption'],
 ['format',['stabmons','alphabet-cup','almost-any-ability','inheritance','late-registration','open-roster','free-agent'],'victory-road-format.js','owner receives optional team-building access; donors are not consumed'],
 ['risk',['mortgage-the-future'],'victory-road-mortgage.js','voluntary future reward cost; chosen child reward retains its own protection boundary'],
 ['risk',['advance-payment'],'advance-payment.js','voluntary advance and future pre-credit income reduction; no removal of owned cash'],
 ['roster',['pandaemonium'],'pandaemonium-consequences.js','global Ban/Unban legality and new acquisition; no owned-copy seizure'],
 ['chaos',['pandaemonium'],'pandaemonium-consequences.js','global Ban/Unban legality and new acquisition; no owned-copy seizure'],
 ['chaos',['game-master'],'victory-road-game-master.js','setup authority and access grants only; chosen Events/Modifiers retain their own protection rules'],
 ['chaos',['black-market-crash'],'black-market-crash.js','voluntary 0-3 Token contribution and consensual exchange; no hostile resource loss'],
 ['chaos',['migration'],'victory-road-migration.js','global unowned Route population replacement and encounter grant; later encounter effects remain source-specific']
].flatMap(([gate,ids,adapter,boundary])=>ids.map(id=>[gate+':'+id,{adapter,boundary}])));
const rows=Object.freeze(require('./victory-road-catalog').gates.flatMap(g=>g.slices.map(s=>{
 const reviewed=noPresenceAwards[g.id+':'+s.id];
 const builtIn=g.id==='risk'&&['devil-s-contract','all-in'].includes(s.id);
 return Object.freeze({
 source:'victory-road',gateId:g.id,effectId:s.id,ruleSource:g.source,
 delegatedAdapter:({'waiver-claim':'victory-road-end-road.js','roster-roulette':'victory-road-chairs.js'})[s.id]||null,
 adapter:adapters[s.id]?'victory-road-'+adapters[s.id]+'.js':reviewed?.adapter||null,
 presence:rewardPolicies[s.id]?'connected':reviewed?'not-applicable':pendingFamilies[s.id]?'classified-pending':'unassessed',
 targetScope:rewardPolicies[s.id]==='exclude-players'?'player':rewardPolicies[s.id]?'exact-pokemon':builtIn?'built-in consequences':reviewed?'award boundary':pendingFamilies[s.id]?.[0]||'unassessed',
 prevention:rewardPolicies[s.id]||(builtIn?'excluded by ruling':reviewed?'none at award':'unassessed'),
 boundary:s.id==='restriction-order'?'persistent-species-exclusions; private-delayed-return':['musical-chairs','roster-roulette','class-shuffle','identity-crisis','perk-shuffle'].includes(s.id)?'before-saved-allocation':rewardPolicies[s.id]?'after-existing-protection-before-mutation':reviewed?.boundary||pendingFamilies[s.id]?.[1]||'unassessed',
 evidence:rewardPolicies[s.id]||reviewed?'CLASS_IMPLEMENTATION_PLAN.md':'pending'
});})));
function tokenScope(event){
 if(event.sourceType==='perk-activation'&&['the-greater-reset','forced-retirement'].includes(event.payload?.tokenId))return 'resolvedRoster';
 if(event.sourceType==='perk-activation'&&['token-freeze','terminator'].includes(event.payload?.tokenId))
   return event.actorPlayerId===event.targetPlayerId?null:'player';
 if(event.sourceType==='class-activation'&&['ability-hex','maroon'].includes(event.payload?.classAbility))return 'roster';
 if(event.sourceType==='class-activation'&&event.payload?.classAbility==='bitter-fragrance')return event.payload.dirtyTricks?'roster':'pokemon';
 if(event.sourceType==='class-activation'&&event.payload?.classAbility==='stick-up')return event.payload.dirtyTricks?'players':'player';
 if(event.sourceType==='class-activation'&&event.payload?.classAbility==='dragons-presence')return event.payload.dirtyTricks?'roster':'pokemon';
 if(event.payload?.dirtyTricks){
   const scope=require('./declaration-targets').token(event.payload.tokenId,event.payload.choiceKind)?.pairedScope;
   if(scope)return scope;
 }
 if(event.sourceType==='class-activation'&&event.payload?.classAbility==='cold-tax')return 'players';
 if(event.payload?.choiceKind==='spider-web')return 'roster';
 return Object.keys(tokenScopes).find(scope=>tokenScopes[scope].includes(event.payload?.tokenId))||null;
}
function rewardPolicy(id){
 if(!rewardPolicies[id])throw Error('No connected Presence contract for reward: '+id);
 return rewardPolicies[id];
}
module.exports={rows,tokenScope,rewardPolicy};

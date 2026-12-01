(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.SagaTemporaryOfferData=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
  const dragons=[
    {id:'training',name:'Dragon Training',cost:1500,levels:7,tms:2,description:'+7 Levels and 2 legal TMs.'},
    {id:'certification',name:'Dragon Certification',cost:2000,certification:2,description:'Permanently reduce Badge requirement by 2.'},
    {id:'technique',name:'Dragon Technique',cost:3000,move:true,description:'One permanent legal Move Injection.'},
    {id:'instinct',name:'Dragon Instinct',cost:3000,ability:true,description:'One permanent AAA-approved Ability.'},
    {id:'blessing',name:"Dragon’s Blessing",cost:4500,move:true,ability:true,description:'One Move Injection and one Ability Injection.'},
    {id:'conditioning',name:'Gym Conditioning',cost:2500,levels:3,tms:1,badge:1,certification:1,description:'+1 Badge, Battle Certification, +3 Levels and 1 legal TM.'},
    {id:'blood-price',name:'Blood Price',cost:0,levels:4,certification:1,donor:true,donorMove:true,description:'Release another owned Pokémon: gain +4 Levels, Battle Certification and 1 donor Move.'},
    {id:'heir',name:"Dragon’s Heir",cost:2000,levels:3,donor:true,donorMove:true,donorAbility:true,description:'Release another owned Pokémon: gain +3 Levels, 1 donor Move and 1 donor Ability.'},
    {id:'bargain',name:"Devil’s Bargain",cost:1000,move:true,ability:true,penalty:1,description:'One Move and Ability Injection; permanent +1 Badge requirement.'},
    {id:'trial',name:'Trial by Fire',cost:0,levels:10,badge:1,certification:1,tms:1,delayed:true,description:'Restricted for 2 Gyms. At the original expiry: +10 Levels, +1 Badge, Battle Certification and 1 legal TM.'},
    {id:'arsenal',name:"Dragon’s Arsenal",cost:2500,levels:3,tms:2,stab:true,description:'One STAB Injection, 2 legal TMs and +3 Levels.'},
    {id:'favor',name:"Dragon’s Favor",cost:2500,badge:1,certification:1,rage:true,description:'+1 Badge, Battle Certification and Rage Candy Bar (does not stack).'}
  ];
  const vending=[
    {id:'overclock',name:'Overclock',description:'+2 Actions now; −1 Action next Gym.'},
    {id:'redline',name:'Redline Training',description:'+5 Levels to one owned Pokémon; it cannot battle this Gym.'},
    {id:'upgrade',name:'Malfunctioning Upgrade',description:'VIP visits at one standard location this Gym; that location is unavailable next Gym.'},
    {id:'parasite',name:'Perk Parasite',description:'One random Gold Perk for 2 Gyms beyond your slots. A random rival may copy one active non-consumable Perk for the same duration.'},
    {id:'cosigned',name:'Co-Signed Certification',description:'−1 Badge requirement for two owned Pokémon. A random rival may give one owned Pokémon the same reduction.'},
    {id:'breach',name:'Data Breach',description:'At Team Preview, privately inspect two revealed Pokémon’s complete sets per opponent. Each opponent may inspect one of yours.'},
    {id:'mutation',name:'Mutation Capsule',description:'Reroll one species: 45% same Battle Tier, 40% one tier higher, 15% two tiers higher. Eligible permanent buffs survive.'},
    {id:'talent',name:'Talent Lottery',description:'+5 Levels, plus 50% two legal TMs / 35% Battle Certification / 15% a legal Move Injection.'},
    {id:'sponsor',name:'Mystery Sponsor',description:'$5,000, plus 50% $3,000 / 35% Extra Encounter Token / 15% +1 Badge.'},
    {id:'smelter',name:'Token Smelter',description:'Two Reroll Tokens. Optionally stake a Token worth up to $6,000: 60% chosen Token up to $10,000 / 40% destroy the stake.'},
    {id:'accelerant',name:'Accelerant',description:'+4 Levels. Optional overcharge: 60% 7 Levels total / 40% 2 Levels total.'},
    {id:'gambit',name:'Badge Gambit',description:'+1 Badge. Optionally stake a pre-existing Badge: 50% retain it and gain 2 more / 50% lose the stake.'}
  ];
  const vendingUpgrades=[
    {id:'routes',name:'Routes · Route Pass',description:'Two encounters per visit for one Action. Normal Extra Encounter pricing applies.'},
    {id:'ranger-base',name:'Ranger Base · Ranger Contract',description:'Half-price Field Services and two Battle Reports.'},
    {id:'battle-tent',name:'Battle Frontier · VIP',description:'Five training offers, at least one Rare, and $5,000 credit for one training.'},
    {id:'pokemon-center',name:'Pokémon Center · Platinum',description:'Free Curse and Restrict treatments, $4,000 restoration credit, and one free Emergency Immunity.'},
    {id:'graveyard',name:'Graveyard · License',description:'25% more Destroy Value and four offers per Rite.'},
    {id:'bulletin-board',name:'Bulletin Board · Insider',description:'Reveal six quests, keep three, and reroll for free.'},
    {id:'game-corner',name:'Game Corner · High Roller',description:'$5,000 House Credit and $1,500 credit after a complete loss.'},
    {id:'department-store',name:'Department Store · VIP',description:'One free choice from five Clearance offers (no resale), plus up to three full-value Item/TM sales.'}
  ];
  return {dragons,vending,vendingUpgrades};
});

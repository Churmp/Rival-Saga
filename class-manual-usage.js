'use strict';

// Read public expenditure from the original declaration, never from the
// existence of targets or a private offer. Overload eligibility is private.
const readers = {
  'ninja.hazard-pay':(game,id)=>require('./class-ninja-hazard-pay').reportStatus(game,id)==='confirmed',
  'guitarist.sound-ko-silence':(game,id)=>require('./class-sound-ko-report').reportStatus(game,id)==='confirmed',
  'rich-kid.loan':({state:s},id)=>s.classLoans?.[id]?.borrowedGym===s.series+':G'+s.gym,
  // Preparation and lock must not hint at a private team before Preview.
  'rich-kid.secret-rental':({state:s},id)=>Boolean(s.secretRentals?.[s.series+':G'+s.gym+':'+id]?.paid),
  'aroma-lady.berry-harvest':(game,id)=>require('./class-aroma-rewards').rewardUsed(game,id,'aroma-lady.berry-harvest'),
  'aroma-lady.shared-garden':(game,id)=>require('./class-aroma-rewards').rewardUsed(game,id,'aroma-lady.shared-garden'),
  'sailor.helping-hand':(game,id)=>require('./class-sailor').acceptedGifts(game,id),
  'sailor.treasure-island':(game,id)=>require('./class-sailor-island').discoveries(game,id),
  'guitarist.encore-training':(game,id)=>require('./class-encore-training').used(game,id),
  'ninja.toxic-cultivation':(game,id)=>require('./class-toxic-cultivation').used(game,id),
  'veteran.old-friends':(game,id)=>require('./class-old-friends').used(game,id),
  'veteran.war-stories':(game,id)=>require('./class-war-stories').used(game,id),
  'snowboarder-skier.shared-technique':(game,id)=>require('./class-shared-technique').used(game,id),
  'ranger.seasonal':(game,id)=>require('./class-seasonal').uses(game,id),
  'snowboarder-skier.stance-swap':(game,id)=>require('./class-stance').swapUsed(game,id),
  'ruin-maniac.workshop':(game,id)=>require('./class-ruin-shards').workshopUses(game,id),
  'scientist.fusion-lab':(game,id)=>require('./class-scientist').labUsed(game,id),
  'aroma-lady.bitter-fragrance':(game,id)=>require('./class-bitter-fragrance').uses(game,id),
  'ruin-maniac.shard-fusion':(game,id)=>require('./class-shard-fusion').wickedUses(game,id),
  'hiker.rock-slide':(game,id)=>require('./class-rock-slide').uses(game,id).length,
  'plasma-grunt.mass-liberation':(game,id)=>require('./class-mass-liberation').used(game,id),
  'mechanic.scrap-metal':(game,id)=>require('./class-scrap-metal').uses(game,id),
  'ninja.venom-seal':(game,id)=>require('./class-venom-seal').used(game,id),
  'hex-maniac.ability-hex':(game,id)=>require('./ability-hex-command').spent(game,id),
  ...Object.fromEntries(['catch-juggle','roster-juggle','prop-juggle'].map(ability=>[
    'juggler.'+ability,(game,id)=>require('./class-juggle').used(game,id,ability)
  ]))
};

function usage(game,id,ability) {
  const value=readers[ability](game,id);
  if(['rich-kid.loan','ninja.hazard-pay','guitarist.sound-ko-silence'].includes(ability))return {used:value};
  if(ability==='snowboarder-skier.shared-technique'||ability==='aroma-lady.shared-garden')return {used:value};
  if(ability==='hiker.rock-slide'){
    const maximumCharges=require('./class-rock-slide').limit;
    return {used:value>0,remainingCharges:Math.max(0,maximumCharges-value),maximumCharges};
  }
  if(typeof value==='number')return {used:value>0,uses:value};
  return {used:value,remainingCharges:value?0:1,maximumCharges:1};
}

module.exports={abilities:Object.freeze(Object.keys(readers)),usage};

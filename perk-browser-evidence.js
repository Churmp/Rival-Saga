'use strict';

// Navigation for audits only. Each entry names an exercised scenario, including
// parameterized tests. Keep the shared suite references out of gameplay dispatch.
const scenarios = new Map();
function register(suite, title, ids, match = title) {
  const file = 'scripts/test-' + suite + '-browser.js';
  for (const id of ids.split(' ')) {
    if (scenarios.has(id)) throw Error('Duplicate Perk scenario ' + id);
    scenarios.set(id, {file, title, match:match.replace('{id}', id)});
  }
}

// token browser scenarios
register('token', '[ENCOUNTER-PRO]', 'encounter-pro route-cartographer');
register('token', '[FAMILY-REUNION]', 'family-reunion');
register('token', '[DEJA-VU]', 'deja-vu');
register('token', '[C9-WINNER]', 'champion-s-tribute shadow-realm');
register('token', '[C78-PERKS]', 'call-of-the-goated master-class birthright', '[C78-PERKS] {id}');
register('token', '[C8-CLASS]', 'promotion imposter', '[C8-CLASS] {id}');
register('token', '[DEVELOPMENT-PERK]', 'cool-move cool-ability coaching', '[DEVELOPMENT-PERK] {id}');
register('token', '[TUNNEL-CAP]', 'tunnel-vision');
register('token', '[E5-E6]', 'lobbyist');
register('token', 'production facility modifiers', 'weak-spot', '[M10.5-MODIFIERS]');
register('token', '[REF-VULTURE]', 'vulture');
register('token', '[REF-BACKUP-SAVE]', 'backup-save');
register('token', '[C6-PERK]', 'terminator token-freeze', '[C6-PERK] {id}');
register('token', '[C6-RESET]', 'the-greater-reset');
register('token', '[C7-RETIRE]', 'forced-retirement');
register('token', '[C5-PERK]', 'the-move-deleter voodoo', '[C5-PERK] {id}');
register('token', '[C5-PREVIEW]', 'toxic-haze', '[C5-PREVIEW] Toxic Haze');
register('token', '[C5-PREVIEW]', 'sneak-peek', '[C5-PREVIEW] Sneak Peek');
register('token', 'protects only the owner', 'max-guard', 'Max Guard protects only the owner');
register('token', 'protects only the owner', 'herbalist', 'Herbalist protects only the owner');
register('token', 'Sticky Hold preserves ownership', 'sticky-hold');
register('token', '[EMERGENCY-EXIT]', 'emergency-exit');
register('token', '[DOWNGRADE]', 'downgrade');
register('token', '[IRON-BARBS]', 'iron-barbs');
register('token', '[OVEREXTENSION]', 'overextension');
register('token', '[SELL-MECHANIC]', 'the-sell-mechanic');
register('token', 'BROKE-BOY-BONUS', 'broke-boy-bonus');
register('token', '[MARKET-WATCHER]', 'market-watcher shop-regular');
register('token', '[TRADE-SCHOOL]', 'trade-school');
register('token', '[REF-B2-TRADE]', 'middleman');
register('token', '[C11-PATH]', 'champion-s-path reroll');
register('token', '[HEIST]', 'heist');
register('token', 'Gym Start recurring inventory', 'arena-trap foresight blockade dreamer elite-sponsor income-perk invisibility-cloak mr-beast family-business');
register('token', 'Rival Battle Perk payout', 'battle-pass hype-sponsor fresh-rotation stubborn');
register('token', 'Locked party Perks', 'budget-build matching-outfits type-sponsor');
register('token', 'Iron Wall and Specialist Bonus', 'iron-wall specialist-bonus homegrown pokerus');
register('token', 'Close Game and Last Place', 'badge-master close-game comeback-kid last-place-luck');
register('token', 'Fan Favorite matches', 'fair-play-bonus fan-favorite interest');
register('token', 'Old Reliable and Cursed', 'old-reliable cursed-blessing');
register('token', 'Team Building entry feeds', 'punching-up underdog-story');
register('token', 'Small Sponsor and Bench Warmer owner', 'small-sponsor bench-warmer');
register('token', 'Beatdown opponent picker', 'beatdown');
register('token', '[PERK-GRAVEYARD]', 'insurance-fraud');
register('token', '[PERK-RESPONSE]', 'magician dark-magician derek-magician quick-guard', '[PERK-RESPONSE] {id}');

// action-locations browser scenarios
register('action-locations', 'Black Market selects one unit', 'black-market');
register('action-locations', 'Route Regular debits', 'grotto-regular');
register('action-locations', 'Extra Action spends', 'extra-action reinforcements');
register('action-locations', 'Perk first pass', 'dragon-pass ranger-pass graveyard-pass team-medic training-account clearance-hunter house-player quest-log grotto-pass', 'Perk first pass: {id}');
register('action-locations', 'Server Reserve', 'reserve-captain');
register('action-locations', 'Private Battle Report', 'scout-network');
register('action-locations', 'Undertaker and Grave Picker give', 'undertaker grave-picker');
register('action-locations', 'Full Service grants', 'full-service');
register('action-locations', 'Beast In A Dream', 'beast-in-a-dream');
register('action-locations', '[OWNED-PERK]', 'roid-rage substitute-doll', '[OWNED-PERK] {id}');
register('action-locations', 'Smog Stockpile Perk', 'the-great-reset');
register('action-locations', 'Rental Scout private', 'rental-scout');
register('action-locations', 'connected Fresh Blood', 'fresh-blood');
register('action-locations', 'connected STABMons', 'stabmons bluntmons');
register('action-locations', 'connected Team Building recalculates', 'wildcard limit-removal');
register('action-locations', 'connected Field Specialist', 'field-specialist');
register('action-locations', 'connected Rules Lawyer', 'rules-lawyer');
register('action-locations', 'connected Adaptable', 'adaptable');
register('action-locations', 'Career Counselor keeps temporary', 'career-counselor');
register('action-locations', 'Bill transfers', 'bill');
register('action-locations', 'Old Friends compares', 'old-friends lucky-break');
register('action-locations', 'Franchise Owner saves', 'franchise-owner');
register('action-locations', 'VIP Card commits', 'vip-card');
register('action-locations', 'Road Scholar claims', 'road-scholar');
register('action-locations', 'Equipment Manager shares', 'equipment-manager');
register('action-locations', 'connected Showboat locks both sets', 'showboat');
register('action-locations', 'connected Showboat locks both sets', 'flex-slot', 'connected Showboat locks both sets with SHOWBOAT-FLEX');
register('action-locations', 'connected Limit Testing', 'limit-testing');
register('action-locations', 'Team Rocket Gym winner', 'team-rocket');
register('action-locations', 'Dark Sage locks', 'dark-sage');
register('action-locations', 'connected Meta Maker', 'meta-maker');
register('action-locations', 'connected Power Limiter', 'power-limiter');
register('action-locations', 'connected Badge Bandit', 'badge-bandit secret-badge');
register('action-locations', 'Move Maniac picks', 'move-maniac');
register('action-locations', 'Competitive Battler and Gimmick', 'competitive-battler gimmick-guy');
register('action-locations', 'connected Specialist controls', 'mega-specialist tera-specialist z-move-specialist');
register('action-locations', 'Low Tier Menace applies', 'low-tier-menace');
register('action-locations', 'Ace Slot saves', 'ace-slot sixth-man');
register('action-locations', 'Market owner selects', 'a-bigger-blacker-market-unban');
register('action-locations', 'Perk Broker owner', 'perk-broker');

// class-b browser scenarios
register('class-b', 'Spotlight Battle and Anti-Carry', 'spotlight-battle anti-carry');
register('class-b', 'Grudge Match and Final Gambit', 'grudge-match final-gambit');
register('class-b', 'Instant Fusion and Pit Stop', 'instant-fusion pit-stop');
register('class-b', 'Counter Team and Bench Boss', 'counter-team bench-boss');
register('class-b', 'Minor Inconvenience and Threat Assessment', 'minor-inconvenience threat-assessment');

function withBrowserTests(bindings) {
  for (const [key, binding] of Object.entries(bindings)) {
    const scenario = scenarios.get(key.slice('perk:'.length));
    if (scenario && !binding.tests.includes(scenario.file)) {
      bindings[key] = {...binding, tests:[...binding.tests, scenario.file]};
    }
  }
  return bindings;
}

module.exports = {scenarios, withBrowserTests};

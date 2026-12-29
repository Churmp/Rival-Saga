'use strict';

const finishes = Object.freeze(['portrait', 'white', 'sapphire', 'jade', 'amethyst', 'ember', 'gold', 'rainbow']);

const famousTracks = [
  ['red', 'Red', 'sagaWins', [1, 2, 3, 4, 5, 7, 9, 12]],
  ['cynthia', 'Cynthia', 'seriesWins', [1, 2, 4, 6, 9, 12, 16, 20]],
  ['n', 'N', 'catches', [15, 40, 75, 120, 200, 300, 450, 750]],
  ['lance', 'Lance', 'undefeatedGymWins', [1, 2, 3, 5, 8, 12, 16, 20]],
  ['steven', 'Steven', 'customizedPokemon', [5, 8, 15, 25, 40, 60, 90, 135]],
  ['giovanni', 'Giovanni', 'spending', [25000, 50000, 100000, 175000, 250000, 400000, 600000, 1000000]],
  ['cyrus', 'Cyrus', 'cleanBattleWins', [1, 3, 5, 8, 12, 18, 25, 35]],
  ['blue', 'Blue', 'battleWins', [5, 10, 20, 35, 50, 75, 100, 150]],
  ['silver', 'Silver', 'knockouts', [15, 25, 50, 80, 120, 175, 250, 350]],
  ['gold', 'Gold', 'gymWins', [1, 2, 4, 6, 9, 13, 18, 25]],
  ['leaf', 'Leaf', 'sagasCompleted', [1, 2, 3, 4, 5, 6, 7, 8]],
  ['may', 'May', 'seriesCompleted', [1, 2, 3, 5, 7, 9, 12, 16]]
];

const classGoals = Object.freeze({
  portrait: Object.freeze({ metric: 'gymsCompleted', target: 1 }),
  white: Object.freeze({ metric: 'gymsCompleted', target: 10 }),
  sapphire: Object.freeze({ metric: 'battleWins', target: 20 }),
  jade: Object.freeze({ metric: 'speciesBrought', target: 15 }),
  amethyst: Object.freeze({ metric: 'customizedPokemon', target: 15 }),
  ember: Object.freeze({ metric: 'knockouts', target: 100 }),
  gold: Object.freeze({ metric: 'gymWins', target: 10 }),
  rainbow: Object.freeze({ metric: 'seriesWins', target: 2 })
});

const famousCoins = Object.freeze(famousTracks.flatMap(([trainerId, trainerName, metric, thresholds]) =>
  finishes.map((finish, index) => Object.freeze({
    id: `famous-${trainerId}:${finish}`,
    trainerId,
    trainerName,
    finish,
    metric,
    target: thresholds[index],
    imagePath: `/assets/trainer-identities/famous-${trainerId}/${finish === 'portrait' ? finish : `foil-${finish}`}.png`
  }))
));

const portraitOnlyClasses = new Set(['Chef', 'Lighthouse Keeper', 'Medic', 'Stationmaster', 'Warden']);
const classNames = [
  'Ace Trainer', 'Actor', 'Aroma Lady', 'Birdkeeper', 'Blackbelt', 'Breeder', 'Bug Catcher',
  'Chef', 'Collector', 'Dragon Tamer', 'Engineer', 'Fairy Tale Girl', 'Firebreather', 'Fisherman',
  'Gambler', 'Guitarist', 'Hex Maniac', 'Hiker', 'Juggler', 'Lighthouse Keeper', 'Mechanic', 'Medic',
  'Mystic', 'Ninja', 'Painter', 'Parasol Lady', 'Plasma Grunt', 'Professor', 'Protagonist', 'Ranger',
  'Rich Kid', 'Rival', 'Rocket Grunt', 'Ruin Maniac', 'Sage', 'Sailor', 'Scientist',
  'Snowboarder Skier', 'Stationmaster', 'Veteran', 'Warden', 'Winstrate Family', 'Youngster'
];
const alternateDirectories = {
  'Ace Trainer': ['ace-trainer-male', 'ace-trainer'],
  'Bug Catcher': ['bug-catcher', 'bug-catcher-female'],
  'Hex Maniac': ['hex-maniac-male', 'hex-maniac'],
  'Lighthouse Keeper': ['lighthouse-keeper', 'lighthouse-keeper-female'],
  'Snowboarder Skier': ['snowboarder-male', 'skier-female']
};

const classCoins = Object.freeze(classNames.flatMap(className => {
  const slug = className.toLowerCase().replaceAll(' ', '-');
  const directories = alternateDirectories[className] || [`${slug}-male`, `${slug}-female`];
  return directories.flatMap((directory, index) => finishes.map(finish => Object.freeze({
    id: `class-${slug}-${index ? 'female' : 'male'}:${finish}`,
    className,
    variant: index ? 'Female' : 'Male',
    finish,
    ...classGoals[finish],
    ...(portraitOnlyClasses.has(className) ? { target: 0 } : {}),
    imagePath: `/assets/trainer-identities/${directory}/${finish === 'portrait' ? finish : `foil-${finish}`}.png`
  })));
}));

const coins = new Map([...famousCoins, ...classCoins].map(coin => [coin.id, coin]));
const getCoin = id => coins.get(id);
function progressFor(coin, progress) {
  const counters = coin.className ? progress.byClass[coin.className] : progress.career;
  return counters?.[coin.metric] || 0;
}

module.exports = { classGoals, famousCoins, classCoins, finishes, getCoin, progressFor };

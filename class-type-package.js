(function(root) {
  'use strict';
  const server = typeof module === 'object' && module.exports;
  const definitions = [
    ['Fisherman', 'Water', 'Ice', 'Waterium Z',
      ["Torrent", "Water Compaction", "Drizzle", "Primordial Sea", "Dry Skin", "Water Absorb", "Storm Drain", "Steam Engine", "Liquid Voice", "Water Bubble"]],
    ['Aroma Lady', 'Grass', 'Fairy', 'Grassium Z',
      ["Overgrow", "Sap Sipper", "Chlorophyll", "Effect Spore", "Grassy Surge", "Harvest", "Leaf Guard", "Wind Rider", "Natural Cure", "Triage"]],
    ['Firebreather', 'Fire', 'Fighting', 'Firium Z',
      ["Blaze", "Drought", "Desolate Land", "Flash Fire", "Well-Baked Body", "Steam Engine", "Thermal Exchange", "Flame Body", "Turboblaze", "White Smoke", "Orichalcum Pulse", "Protosynthesis"]],
    ['Engineer', 'Electric', 'Steel', 'Electrium Z',
      ["Static", "Volt Absorb", "Lightning Rod", "Motor Drive", "Teravolt", "Galvanize", "Electric Surge", "Surge Surfer", "Transistor", "Electromorphosis", "Wind Power", "Quark Drive", "Hadron Engine"]],
    ['Ninja', 'Poison', 'Grass', 'Poisonium Z',
      ["Poison Point", "Poison Touch", "Corrosion", "Merciless", "Toxic Boost", "Toxic Debris", "Neutralizing Gas", "Poison Puppeteer", "Toxic Chain", "Poison Heal"]],
    ['Mystic', 'Psychic', 'Dragon', 'Psychium Z',
      ["Magic Guard", "Magic Bounce", "Levitate", "Trace", "Psychic Surge", "Magician", "Pure Power"]],
    ['Hex Maniac', 'Ghost', 'Bug', 'Ghostium Z',
      ["Cursed Body", "Mummy", "Wandering Spirit", "Shadow Shield", "Illusion", "Grim Neigh", "Shadow Tag"]],
    ['Bug Catcher', 'Bug', 'Ground', 'Buginium Z',
      ["Swarm", "Compound Eyes", "Shield Dust", "Tinted Lens", "Shed Skin", "Overcoat", "Speed Boost", "Wonder Guard"]],
    ['Birdkeeper', 'Flying', 'Normal', 'Flyinium Z',
      ["Early Bird", "Super Luck", "Aerilate", "Air Lock", "Delta Stream", "Gale Wings", "Multiscale", "Wind Power"]],
    ['Blackbelt', 'Fighting', 'Dark', 'Fightinium Z',
      ["Vital Spirit", "Inner Focus", "Unburden", "Mind's Eye", "Scrappy", "Defiant", "Unseen Fist", "Dauntless Shield", "Limber", "Justified", "Hustle", "Iron Fist", "Reckless"]],
    ['Mechanic', 'Steel', 'Fire', 'Steelium Z',
      ["Mirror Armor", "Iron Barbs", "Good as Gold", "Filter", "Light Metal", "Heavy Metal", "Weak Armor", "Magnet Pull", "Clear Body", "Steelworker"]],
    ['Snowboarder Skier', 'Ice', 'Ghost', 'Icium Z',
      ["Thick Fat", "Refrigerate", "Snow Warning", "Ice Body", "Snow Cloak", "Slush Rush", "Chilling Neigh", "Ice Scales"]],
    ['Dragon Tamer', 'Dragon', 'Flying', 'Dragonium Z',
      ["Pressure", "Rough Skin", "Dragon's Maw", "Neuroforce", "Mega Launcher", "Mold Breaker"]],
    ['Fairy Tale Girl', 'Fairy', 'Psychic', 'Fairium Z',
      ["Pixilate", "Huge Power", "Intrepid Sword", "Soul-Heart", "Misty Surge", "Fairy Aura"]],
    ['Plasma Grunt', 'Dark', 'Poison', 'Darkinium Z',
      ["Prankster", "Supreme Overlord", "Berserk", "Intimidate", "Dark Aura", "Sharpness", "Contrary"]],
    ['Hiker', 'Ground', 'Rock', 'Groundium Z',
      ["Sand Stream", "Earth Eater", "Sand Force", "Sand Rush", "Sand Veil", "Arena Trap", "Sand Spit", "Damp", "Unaware", "Water Compaction"]],
    ['Guitarist', 'Normal', 'Electric', 'Normalium Z',
      ["Normalize", "Scrappy", "Mind's Eye", "Adaptability", "Guts", "Serene Grace", "Technician", "Cute Charm", "Fluffy"]],
    ['Ruin Maniac', 'Rock', 'Water', 'Rockium Z',
      ["Sturdy", "Tough Claws", "Purifying Salt", "Rock Head", "Solid Rock", "Stamina", "Rocky Payload", "Anger Shell", "Battle Armor"]]
  ];
  const packages = new Map(definitions.map(([name, primary, secondary, crystal, abilities]) =>
    [name, Object.freeze({primary, secondary, crystal, abilities:Object.freeze(abilities)})]));
  const packageTypes = Object.freeze(Object.fromEntries(definitions.map(([name, primary, secondary]) =>
    [name, Object.freeze([primary, secondary])])));

  function active(state, playerId) {
    const classes = server ? require('./class-ability-source') : root.SagaClassAbilitySource;
    return classes.activeSources(state, playerId).map(source => packages.get(source.className)).filter(Boolean);
  }

  // The caller supplies the eligible Abilities of the two selected release materials.
  function abilityChoices(className, acquisitionId, completedTraining, materials) {
    const rule = packages.get(className);
    if (!rule || !acquisitionId) return [];
    const spent = new Set(completedTraining
      .filter(training => training.acquisitionId === acquisitionId && training.source === 'listed')
      .map(training => training.ability));
    const listed = rule.abilities.filter(ability => !spent.has(ability))
      .map(ability => ({ability, source:'listed'}));
    const inherited = materials.flatMap(material => material.abilities.map(ability =>
      ({ability, source:'donor', donorId:material.id})));
    return [...listed, ...inherited];
  }

  const crystals = new Set(definitions.map(row=>row[3].toLowerCase()));
  function crystalItemId(name, selectedId, options) {
    const key = String(name || '').toLowerCase();
    if (!crystals.has(key)) return '';
    const matches = options.filter(item=>item.name.toLowerCase()===key);
    return (matches.find(item=>item.id===selectedId) || matches[0])?.id || '';
  }
  const api = {crystalForType:type=>definitions.find(row=>row[1]===type)?.[3], crystalItemId, active, abilityChoices, packageTypes, hasPackage: name => packages.has(name)};
  if (server) module.exports = api;
  else root.SagaClassTypePackage = api;
})(globalThis);

"use strict";
// Native Notion acquisition inventory, audited 2026-11-30. Not an ability implementation catalog.
const definitions = Object.freeze({
  "Fisherman": Object.freeze({ source: "https://app.notion.com/p/3d6ee8471dea81f99dfff868f7dcc890?pvs=204", tasks: Object.freeze([]) }),
  "Aroma Lady": Object.freeze({ source: "https://app.notion.com/p/3d6ee8471dea81358f6fe5a7f204df96?pvs=204", tasks: Object.freeze([]) }),
  "Firebreather": Object.freeze({ source: "https://app.notion.com/p/3d6ee8471dea81dcb654eaa6d5534e1a?pvs=204", tasks: Object.freeze([]) }),
  "Engineer": Object.freeze({ source: "https://app.notion.com/p/3d6ee8471dea8124afa5d5836a36dd4a?pvs=204", tasks: Object.freeze([]) }),
  "Ninja": Object.freeze({ source: "https://app.notion.com/p/3d6ee8471dea81e4a63de0fc4487a1c9?pvs=204", tasks: Object.freeze([]) }),
  "Youngster": Object.freeze({ source: "https://app.notion.com/p/3d6ee8471dea8145aebac0e731089f2c?pvs=204", tasks: Object.freeze(["partner-pokemon"]) }),
  "Mystic": Object.freeze({ source: "https://app.notion.com/p/3d6ee8471dea8191bf2dc68d37646a61?pvs=204", tasks: Object.freeze(["psychic-tm","shrine-uses"]) }),
  "Hex Maniac": Object.freeze({ source: "https://app.notion.com/p/3d6ee8471dea81e8ac03f4ae190e07f6?pvs=204", tasks: Object.freeze([]) }),
  "Bug Catcher": Object.freeze({ source: "https://app.notion.com/p/3d6ee8471dea81008c47fefd9b1df6f9?pvs=204", tasks: Object.freeze([]) }),
  "Birdkeeper": Object.freeze({ source: "https://app.notion.com/p/3d6ee8471dea814fb2d9ef2fc7ddc2cd?pvs=204", tasks: Object.freeze([]) }),
  "Blackbelt": Object.freeze({ source: "https://app.notion.com/p/3d6ee8471dea816c8735e645cefb3ef3?pvs=204", tasks: Object.freeze(["fighting-tm"]) }),
  "Mechanic": Object.freeze({ source: "https://app.notion.com/p/3d6ee8471dea81cb95bcf68db92e1da0?pvs=204", tasks: Object.freeze([]) }),
  "Snowboarder Skier": Object.freeze({ source: "https://app.notion.com/p/3d6ee8471dea817bb4a2cba73293179b?pvs=204", tasks: Object.freeze(["initial-stance"]) }),
  "Dragon Tamer": Object.freeze({ source: "https://app.notion.com/p/3d6ee8471dea811d9dedfae8c6ed490c?pvs=204", tasks: Object.freeze([]) }),
  "Fairy Tale Girl": Object.freeze({ source: "https://app.notion.com/p/3d6ee8471dea8153bd9bc980b0d25eb6?pvs=204", tasks: Object.freeze([]) }),
  "Plasma Grunt": Object.freeze({ source: "https://app.notion.com/p/3d6ee8471dea815db228e3b97b2f1805?pvs=204", tasks: Object.freeze([]) }),
  "Hiker": Object.freeze({ source: "https://app.notion.com/p/3d6ee8471dea811ebd5cc7c8b0bbce0c?pvs=204", tasks: Object.freeze([]) }),
  "Parasol Lady": Object.freeze({ source: "https://app.notion.com/p/3d6ee8471dea81fe8d9cc63f1501bd08?pvs=204", tasks: Object.freeze(["forecast-partner"]) }),
  "Rocket Grunt": Object.freeze({ source: "https://app.notion.com/p/3d6ee8471dea811c8707c38c63c8718c?pvs=204", tasks: Object.freeze(["temporary-steal-tokens"]) }),
  "Sailor": Object.freeze({ source: "https://app.notion.com/p/3d6ee8471dea813eadb9de490bef4639?pvs=204", tasks: Object.freeze([]) }),
  "Professor": Object.freeze({ source: "https://app.notion.com/p/3d6ee8471dea817cb2facba8614e07f6?pvs=204", tasks: Object.freeze(["starter-research"]) }),
  "Ace Trainer": Object.freeze({ source: "https://app.notion.com/p/3d6ee8471dea8153bdaad30be8c8a9ea?pvs=204", tasks: Object.freeze(["unban","higher-tier-pokemon","badges"]) }),
  "Rich Kid": Object.freeze({ source: "https://app.notion.com/p/3d6ee8471dea81b1ad0ccd394e646a13?pvs=204", tasks: Object.freeze(["rental-stable","premium-charges"]) }),
  "Collector": Object.freeze({ source: "https://app.notion.com/p/3d6ee8471dea8198ac6cd78cd482d3cf?pvs=204", tasks: Object.freeze([]) }),
  "Veteran": Object.freeze({ source: "https://app.notion.com/p/3d6ee8471dea8157a85ed76dc06eaac6?pvs=204", tasks: Object.freeze(["best-friend","battle-box-rebuild"]) }),
  "Gambler": Object.freeze({ source: "https://app.notion.com/p/3d6ee8471dea81b69191c2a579802aac?pvs=204", tasks: Object.freeze(["house-odds"]) }),
  "Ranger": Object.freeze({ source: "https://app.notion.com/p/3d6ee8471dea81c89792ca5cd6d3575d?pvs=204", tasks: Object.freeze([]) }),
  "Breeder": Object.freeze({ source: "https://app.notion.com/p/3d6ee8471dea81859fd1d087ba55b1aa?pvs=204", tasks: Object.freeze([]) }),
  "Juggler": Object.freeze({ source: "https://app.notion.com/p/3d6ee8471dea81ec9d68e9ba2693d744?pvs=204", tasks: Object.freeze([]) }),
  "Rival": Object.freeze({ source: "https://app.notion.com/p/3d6ee8471dea8164a085d45a7fc7c899?pvs=204", tasks: Object.freeze([]) }),
  "Protagonist": Object.freeze({ source: "https://app.notion.com/p/3d6ee8471dea81e79888c11f177d7aac?pvs=204", tasks: Object.freeze([]) }),
  "Guitarist": Object.freeze({ source: "https://app.notion.com/p/3d6ee8471dea81b58d54f14b39b23af2?pvs=204", tasks: Object.freeze(["sound-normal-electric-tm"]) }),
  "Painter": Object.freeze({ source: "https://app.notion.com/p/3d6ee8471dea813d8dd7c6c47dd94fc3?pvs=204", tasks: Object.freeze(["toolkit","class-smeargle","class-lock"]) }),
  "Scientist": Object.freeze({ source: "https://app.notion.com/p/3d6ee8471dea8130bae4d9d9fc048464?pvs=204", tasks: Object.freeze([]) }),
  "Winstrate Family": Object.freeze({ source: "https://app.notion.com/p/3d6ee8471dea812789f8cb8a39c2f8f4?pvs=204", tasks: Object.freeze(["family-archive"]) }),
  "Actor": Object.freeze({ source: "https://app.notion.com/p/3d6ee8471dea8112bd4ce1dfaa3a4b51?pvs=204", tasks: Object.freeze([]) }),
  "Ruin Maniac": Object.freeze({ source: "https://app.notion.com/p/3d6ee8471dea8182b995d445dcb17596?pvs=204", tasks: Object.freeze(["rock-tm"]) }),
  "Sage": Object.freeze({ source: "https://app.notion.com/p/3d6ee8471dea81fda5e7dba259a648fd?pvs=204", tasks: Object.freeze([]) }),
});
function tasks(className, playerId) {
  const definition = definitions[className];
  if (!definition) throw Error("Unknown Class acquisition definition.");
  return definition.tasks.map(kind => ({ kind, status: "pending", ownerPlayerId: playerId }));
}
// An empty choice list alone is not proof of no reward: fixed inventory is a separate adapter.
const noRewardClasses = Object.freeze(Object.keys(definitions).filter(name => !definitions[name].tasks.length
  && !require('./class-acquisition-fixed-grants').classNames.includes(name)));
module.exports = { definitions, tasks, noRewardClasses };

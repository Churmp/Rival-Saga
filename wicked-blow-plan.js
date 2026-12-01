"use strict";
const { createPlanner } = require("./pokemon-reroll-plan.js");
module.exports = { plan: createPlanner({ steps: 2, effectName: "Wicked Blow", tokenId: "wicked-blow" }) };

// UI only. Preserve award pools, legal sets, saved rolls and command indices.
(function (root) {
  "use strict";
  const key = name => String(name || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  const keys = text => new Set(text.trim().split(/\s+/));

  // General singles guidance, independent of unlocks, species restrictions and player usage.
  const recommended = keys(`
    adaptability aerilate arenatrap asone beadsofruin beastboost chlorophyll competitive contrary
    dauntlessshield defiant desolateland disguise download dragonsmaw drizzle drought eartheater
    electricsurge filter flamebody flashfire fluffy furcoat galvanize goodasgold gorillatactics
    grassysurge grimneigh guts hadronengine hugepower icescales imposter infiltrator intimidate
    intrepidsword ironbarbs levitate libero magicbounce magicguard magnetpull mindseye moldbreaker
    moxie multiscale naturalcure neuroforce neutralizinggas noguard orichalcumpulse parentalbond
    pixilate poisonheal prankster primordialsea protean protosynthesis psychicsurge purepower
    purifyingsalt quarkdrive regenerator roughskin sandrush sandstream sapsipper scrappy serenegrace
    shadowshield shadowtag sharpness sheerforce simple skilllink snowwarning soulheart speedboost
    static stormdrain sturdy supremeoverlord swiftswim swordofruin tabletsofruin technician
    thermalexchange thickfat tintedlens toughclaws toxicdebris trace triage unaware unburden unseenfist
    vesselofruin voltabsorb waterabsorb waterbubble wellbakedbody wonderguard
  `);
  const lowImpact = keys(`
    anticipation ballfetch battery bigpecks commander costar curiousmedicine cutecharm defeatist
    emergencyexit forewarn friendguard grasspelt healer heavymetal honeygather illuminate keeneye
    lightmetal magmaarmor minus pickup plus powerspot propellertail runaway slowstart stall
    stalwart steadfast symbiosis telepathy truant wimpout
  `);
  const moveLabels = Object.freeze({useful:"Staple", niche:"Specialist"});
  const labels = Object.freeze({recommended:"Recommended", situational:"Situational", low:"Low impact"});
  function abilityTier(name) {
    const id = key(name);
    return recommended.has(id) ? "recommended" : lowImpact.has(id) ? "low" : "situational";
  }

  // The full build catalog is lazy. Keep name-only pickers useful before it arrives.
  // Generated from classify({move}) on pokemon-build-data, checked by test-battle-choice-order.js.
  const useful = keys(`
    accelerock acidarmor acrobatics aeroblast agility airslash alluringvoice anchorshot ancientpower
    appleacid aquacutter aquajet aquastep aquatail armorcannon aromatherapy astralbarrage attackorder
    aurasphere auroraveil autotomize avalanche axekick banefulbunker barbbarrage barrier batonpass
    beakblast bitterblade bittermalice blazekick bleakwindstorm blizzard bloodmoon blueflare
    bodypress bodyslam boltbeak boltstrike bonemerang boomburst bravebird brickbreak bugbuzz bulkup
    bulletpunch burningbulwark calmmind ceaselessedge chillingwater chillyreception chloroblast
    circlethrow clangingscales clangoroussoul clearsmog closecombat coil collisioncourse coreenforcer
    cottonguard courtchange crabhammer crosschop crunch curse darkestlariat darkpulse dazzlinggleam
    defog destinybond detect diamondstorm direclaw disable discharge doomdesire doubleedge
    doubleironbash doubleshock dracometeor dragonascent dragonclaw dragondance dragondarts
    dragonenergy dragonhammer dragonpulse dragontail drainingkiss drainpunch drillpeck drillrun
    drumbeating dualwingbeat dynamaxcannon earthpower earthquake eeriespell electrodrift electroshot
    encore endeavor energyball eruption esperwing expandingforce explosion extrasensory extremespeed
    facade fakeout falsesurrender ficklebeam fierydance fierywrath filletaway fireblast firefang
    firelash firepunch firstimpression fishiousrend flamecharge flamethrower flareblitz flashcannon
    fleurcannon flipturn flowertrick focusblast focuspunch foulplay freezedry freezingglare
    frustration fusionbolt fusionflare futuresight geargrind geomancy gigadrain gigatonhammer
    glaciallance glaiverush glare grassknot gravapple gunkshot gyroball hammerarm haze headcharge
    headlongrush headsmash healbell healingwish healorder heartswap heatwave hex highhorsepower
    highjumpkick honeclaws hornleech hurricane hydropump hydrosteam hyperdrill hypervoice icebeam
    icefang icehammer icepunch iceshard icespinner iciclecrash iciclespear incinerate infernalparade
    irondefense ironhead irontail ivycudgel judgment jumpkick kingsshield knockoff kowtowcleave
    lashout lastresort lastrespects lavaplume leafblade leafstorm leechlife leechseed lightofruin
    lightscreen liquidation lowkick luminacrash lunardance lunge lusterpurge machpunch magiccoat
    magmastorm makeitrain malignantchain matchagotcha megahorn memento meteorbeam meteormash
    mightycleave milkdrink mindblown mistball moonblast moongeistbeam moonlight morningsun mortalspin
    mountaingale multiattack mysticalfire mysticalpower nastyplot naturesmadness nightshade
    nightslash noretreat nuzzle oblivionwing obstruct orderup originpulse outrage overdrive overheat
    painsplit partingshot perishsong petalblizzard phantomforce photongeyser plasmafists playrough
    poisonjab poltergeist populationbomb powergem poweruppunch powerwhip precipiceblades protect
    psyblade psychic psychicfangs psychicnoise psychoboost psychocut psyshieldbash psyshock psystrike
    pursuit pyroball quickattack quiverdance ragefist ragingbull ragingfury rapidspin razorshell
    recover reflect reflecttype refresh rest return revelationdance revivalblessing roar rockblast
    rockpolish rockslide roost ruination sacredfire sacredsword saltcure sandsearstorm scald
    scorchingsands searingshot secretsword seedbomb seedflare seismictoss shadowball shadowbone
    shadowclaw shadowsneak shedtail shellsidearm shellsmash shelter shiftgear shoreup signalbeam
    silktrap slackoff sleeptalk sludgebomb sludgewave snipeshot softboiled spacialrend sparklingaria
    spectralthief spikes spikyshield spinout spiritbreak spiritshackle springtidestorm stealthrock
    steameruption steelbeam steelroller steelwing stickyweb stompingtantrum stoneaxe stoneedge
    storedpower stormthrow strangesteam strengthsap stunspore substitute suckerpunch sunsteelstrike
    supercellslam superfang superpower surf surgingstrikes switcheroo swordsdance synthesis
    tachyoncutter tailglow tailslap tailwind taunt teleport temperflare terablast terastarstorm
    thousandarrows thousandwaves throatchop thunder thunderbolt thundercage thunderclap
    thunderouskick thunderpunch thunderwave tidyup torchsong toxic toxicspikes trailblaze transform
    triattack trick trickroom triplearrows tripleaxel tripledive twinbeam uturn vacuumwave vcreate
    victorydance voltswitch volttackle waterfall watershuriken waterspout wavecrash weatherball
    whirlwind wickedblow wildboltstorm wildcharge willowisp wish woodhammer xscissor zenheadbutt
    zingzap
  `);

  // Build data uses hyphenated IDs. Match display names consistently across all sources.
  const catalogs = new WeakMap();
  function moveData(catalog, name) {
    if (!catalogs.has(catalog)) {
      catalogs.set(catalog, new Map(Object.values(catalog).map(move => [key(move.name), move])));
    }
    return catalogs.get(catalog).get(key(name)) || {name};
  }

  const priority = {recommended:0, useful:0, situational:1, low:2, niche:2};
  // Within a Team Builder tier, bring common attacks and utility forward.
  // This is curated singles guidance, independent of any player's private sets.
  const staples = keys(`
    aquajet aurasphere auroraveil bellydrum bodypress bodyslam boomburst bravebird bulletpunch
    calmmind closecombat crunch darkpulse dazzlinggleam defog dracometeor dragonclaw dragondance
    drainpunch earthquake earthpower encore energyball extremespeed facade fakeout flamethrower
    flareblitz flipturn focusblast foulplay freezedry gigadrain glare grassknot gunkshot haze
    healingwish heatwave hydropump hypervoice icebeam iceshard ironhead knockoff leafstorm
    leechseed lightscreen machpunch moonblast nastyplot outrage overheat painsplit partingshot
    playrough protect psychic psyshock quiverdance rapidspin recover reflect rest return
    roost scaleshot scald shadowball shadowsneak shellsmash slackoff sludgebomb sludgewave
    softboiled spikes spore stealthrock stickyweb stoneedge storedpower substitute suckerpunch
    superpower surf swordsdance synthesis tailwind taunt thunderbolt thunderwave toxic toxicspikes
    trick trickroom uturn voltswitch waterfall whirlwind wildcharge willowisp wish yawn
  `);
  function commonPick(move) {
    return move.tier !== "niche" && move.usefulness !== "usually-useless"
      && (staples.has(key(move.name)) || move.tier === "recommended");
  }

  // Unrated stats (status moves, variable power and "—" accuracy) stay last
  // in either direction. A missing value is never zero or 1% accuracy.
  function stat(value) {
    return typeof value !== "boolean" && Number.isFinite(+value) && +value > 0 ? +value : null;
  }
  function compareStat(a, b, ascending = false) {
    const x = stat(a), y = stat(b);
    if (x === null || y === null) return Number(x === null) - Number(y === null);
    return ascending ? x - y : y - x;
  }
  function compareMoves(a, b, order = "best") {
    if (order === "best") {
      const tier = (priority[a.tier] ?? (a.usefulness === "usually-useless" ? 2 : 0))
        - (priority[b.tier] ?? (b.usefulness === "usually-useless" ? 2 : 0));
      if (tier) return tier;
      const common = Number(commonPick(b)) - Number(commonPick(a));
      if (common) return common;
    }
    const accuracy = order.startsWith("accuracy");
    const ascending = order.endsWith("-asc");
    return compareStat(accuracy ? a.accuracy : a.power, accuracy ? b.accuracy : b.power, ascending)
      || (accuracy ? compareStat(a.power,b.power) : compareStat(a.accuracy,b.accuracy))
      || a.name.localeCompare(b.name);
  }

  function ranked(rows, kind, pokemon, slot) {
    const entries = rows.map((row, index) => {
      const name = typeof row === "string" ? row : row.name;
      const ability = (kind || row.kind) === "ability";
      const tier = ability ? abilityTier(name) : useful.has(key(name)) ? "useful" : "niche";
      return {row, index, name, tier, ability};
    });
    const catalog = root.rivalSagaBuildData?.moves;
    if (pokemon && catalog && root.withTeambuilderMoveUsefulness) {
      const moves = entries.filter(e => !e.ability);
      if (moves.length) {
        const options = moves.map(e => moveData(catalog, e.name));
        const context = typeof pokemon === "string" ? {name:pokemon} : pokemon;
        const classified = root.withTeambuilderMoveUsefulness(options, context, slot);
        classified.forEach((move, i) => {
          if (move.usefulness !== "unknown") moves[i].tier = move.usefulness === "useful" ? "useful" : "niche";
        });
      }
    }
    for (const entry of entries) {
      if (entry.ability) continue;
      const move = catalog ? moveData(catalog,entry.name) : entry.row;
      entry.power = move.power ?? entry.row.power;
      entry.accuracy = move.accuracy ?? entry.row.accuracy;
    }
    return entries.sort((a,b) => compareMoves(a,b));
  }

  function ordered(...args) {
    return ranked(...args).map(entry => entry.row);
  }

  const api = Object.freeze({abilityTier, labels, moveLabels, compareMoves, ranked, ordered});
  root.SagaBattleChoices = api;
  if (typeof module !== "undefined") module.exports = api;
})(globalThis);

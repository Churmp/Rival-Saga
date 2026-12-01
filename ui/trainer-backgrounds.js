/* Add one local image and one entry here. No renderer/settings edits required. */
(function (root) {
  "use strict";
  const entries = [
    { id: "area-zero", label: "Area Zero", region: "Paldea", image: "/assets/trainer-backgrounds/area-zero.png" },
    { id: "castelia-city", label: "Castelia City", region: "Unova", image: "/assets/trainer-backgrounds/castelia-city.png" },
    { id: "nimbasa-city", label: "Nimbasa City", region: "Unova", image: "/assets/trainer-backgrounds/nimbasa-city.png" },
    { id: "akala-island-resort", label: "Akala Island Resort", region: "Alola", image: "/assets/trainer-backgrounds/akala-island-resort.png" },
    { id: "ballonlea", label: "Ballonlea", region: "Galar", image: "/assets/trainer-backgrounds/ballonlea.png" },
    { id: "motostoke", label: "Motostoke", region: "Galar", image: "/assets/trainer-backgrounds/motostoke.png" },
    { id: "ultra-space", label: "Ultra Space", region: "Ultra Space", image: "/assets/trainer-backgrounds/ultra-space.png" },
    {
      id: "lumiose-prism-sunset", label: "Lumiose City — Prism Tower", region: "Kalos",
      image: "/assets/trainer-backgrounds/lumiose-prism-sunset.png"
    },
    { id: "ecruteak-city", label: "Ecruteak City", region: "Johto", image: "/assets/trainer-backgrounds/ecruteak-city.png" },
    { id: "sootopolis", label: "Sootopolis City", region: "Hoenn", image: "/assets/trainer-backgrounds/sootopolis.png" },
    { id: "coronet-peak", label: "Coronet Peak", region: "Sinnoh", image: "/assets/trainer-backgrounds/coronet-peak.png" },
    { id: "sky-pillar", label: "Sky Pillar", region: "Hoenn", image: "/assets/trainer-backgrounds/sky-pillar.png" },
    { id: "whirl-islands", label: "Whirl Islands", region: "Johto", image: "/assets/trainer-backgrounds/whirl-islands.png" },
  ];
  const backgrounds = Object.freeze(Object.fromEntries(entries.map(entry => [entry.id, Object.freeze(entry)])));
  const defaultId = "lumiose-prism-sunset";
  const resolve = id => Object.hasOwn(backgrounds, id) ? backgrounds[id] : backgrounds[defaultId];
  root.SagaTrainerBackgrounds = Object.freeze({ backgrounds, defaultId, fallbackId: defaultId, resolve });
})(window);

/* Browsing state only. No game-state writes or roster transitions. */
(function () {
  const selected = { collection: "current", legacy: "battle-box", inventory: "items" };
  let sortMode = "mvp";
  const root = () => document.getElementById("sheetView");
  function sync() {
    const sheet = root();
    if (!sheet) return;
    for (const group of Object.keys(selected)) {
      sheet.querySelectorAll(`[data-${group}-tab]`).forEach(button => {
        const active = button.dataset[`${group}Tab`] === selected[group];
        button.setAttribute("aria-selected", String(active));
        button.tabIndex = active ? 0 : -1;
      });
    }
    document.getElementById("collectionLegacyControls").hidden = selected.collection !== "legacy";
    const sorter = document.getElementById("collectionSort");
    if (sorter) { sorter.value = sortMode; sorter.disabled = selected.collection === "released"; sorter.title = sorter.disabled ? "Released Pokémon are shown newest release first" : "Sort Pokémon"; }
    const pool = selected.collection === "legacy" ? selected.legacy : selected.collection;
    sheet.querySelectorAll("[data-collection-pool]").forEach(section => { section.hidden = section.dataset.collectionPool !== pool; });
    document.getElementById("pokemonRows").setAttribute("aria-labelledby", selected.collection === "legacy"
      ? selected.legacy === "battle-box" ? "collection-tab-box" : "collection-tab-history"
      : `collection-tab-${selected.collection}`);
    for (const id of ["items", "tms", "tokens"]) document.getElementById(`inventory-pane-${id}`).hidden = selected.inventory !== id;
  }
  function update(counts, capacity) {
    root().querySelectorAll("[data-collection-count]").forEach(node => { node.textContent = counts[node.dataset.collectionCount] || 0; });
    document.getElementById("collectionLegacySummary").textContent = `${counts["battle-box"]} / ${capacity ?? "—"} in Battle Box · Active Legacy pool. Retrieval and swaps are available through Legacy Access.`;
    sync();
  }
  document.addEventListener("click", event => {
    const button = event.target?.closest?.("#sheetView [role=tab]");
    if (!button) return;
    for (const group of Object.keys(selected)) if (button.dataset[`${group}Tab`]) selected[group] = button.dataset[`${group}Tab`];
    sync();
  });
  document.addEventListener("keydown", event => {
    const button = event.target?.closest?.("#sheetView [role=tab]");
    if (!button || !["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const tabs = [...button.parentElement.querySelectorAll("[role=tab]")];
    const index = event.key === "Home" ? 0 : event.key === "End" ? tabs.length - 1 : (tabs.indexOf(button) + (event.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length;
    tabs[index].click(); tabs[index].focus();
  });
  document.addEventListener("change", event => {
    if (event.target.id !== "collectionSort") return;
    sortMode = ["mvp","tier","name"].includes(event.target.value) ? event.target.value : "mvp";
    renderPokemonPanel(activePlayer());
  });
  window.SagaPlayerSheet = { update, sync, get sortMode() { return sortMode; } };
})();

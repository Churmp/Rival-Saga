/* Browser-local destination drawer. It never reads or mutates gameplay state. */
(() => {
  const board = document.getElementById("actionLocationBoard");
  const toggle = document.getElementById("actionDestinationMenuToggle");
  if (!board || !toggle) return;

  const navSelector = "[data-v2-action-destination-shell]";
  const stageSelector = "[data-v2-action-destination-workspace]";
  const entrySelector = [
    "[data-v2-action-destination-select]", "[data-action-preview]", "[data-frontier-preview=enter]",
    "[data-v2-route-enter]", "[data-v2-route-confirm]", "[data-modern-start]",
    "[data-pokemon-center-start]", "[data-temp-visit]", "[data-v2-temp-choose]", "[data-legacy-open]"
  ].join(",");
  let scope = "", focused = false, expanded = true, wasInterior = false, wasCommitted = false;
  let gesture = null, touchY = null;
  const nav = () => board.querySelector(navSelector);
  const stage = () => board.querySelector(stageSelector);
  const enabled = () => board.classList.contains("v2-action-phase-screen") && Boolean(nav() && stage());

  function paint() {
    const menu = nav();
    if (!menu || !enabled()) {
      toggle.hidden = true;
      board.removeAttribute("data-action-menu-mode");
      board.removeAttribute("data-action-menu-open");
      return;
    }
    menu.id = "actionDestinationDrawer";
    toggle.hidden = !focused;
    const open = !focused || expanded;
    // Move keyboard focus out before making an active descendant inert.
    if (!open && menu.contains(document.activeElement)) toggle.focus({ preventScroll: true });
    menu.inert = !open;
    if (open) menu.removeAttribute("aria-hidden");
    else {
      menu.setAttribute("aria-hidden", "true");
      menu.querySelectorAll("details[open]").forEach(picker => picker.open = false);
    }
    toggle.setAttribute("aria-expanded", String(open));
    toggle.title = open ? "Hide Action Destinations" : "Show Action Destinations (or scroll up at the top)";
    board.dataset.actionMenuMode = focused ? "focused" : "browse";
    board.dataset.actionMenuOpen = String(open);
  }

  function collapse() {
    if (!enabled()) return;
    focused = true;
    expanded = false;
    paint();
  }

  function reveal() {
    if (!focused || expanded || !enabled()) return;
    expanded = true;
    paint();
  }

  function sync() {
    if (!enabled()) {
      paint();
      return;
    }
    // The existing viewport context includes room, profile, trainer, Series and Gym.
    // Destination selection is intentionally excluded so the drawer stays retracted.
    let nextScope = "";
    try {
      nextScope = JSON.stringify(JSON.parse(board.dataset.storeViewportContext || "[]").slice(0,5));
    } catch {}
    const workspace = stage();
    const destination = workspace.dataset.v2ActionDestinationWorkspace;
    const transient = destination !== "legacy-access" && destination !== nav().dataset.v2ActionDestinationSelected;
    const interior = transient ? wasInterior : Boolean(workspace.querySelector(".action-visit-workspace,[data-v2-route-browser],.v2-routes-destination-result"))
      || destination === "legacy-access";
    const committed = transient ? wasCommitted : Boolean(workspace.querySelector("[data-action-visit-finish],.v2-routes-destination-result"));
    if (scope !== nextScope) {
      scope = nextScope;
      focused = interior;
      expanded = !interior;
      gesture = null;
    } else if ((!wasInterior && interior) || (!wasCommitted && committed)) {
      focused = true;
      expanded = false;
    }
    wasInterior = interior;
    wasCommitted = committed;
    paint();
  }

  function withinStage(target) {
    const workspace = stage();
    return workspace && (target === board || workspace.contains(target));
  }

  // Both the visit and its nested pickers can scroll. Only reveal once every
  // scrollable ancestor under the pointer has actually reached its top.
  function atTop(target) {
    const workspace = stage();
    if (!workspace) return false;
    let node = target instanceof Element ? target : workspace;
    if (node === board || !workspace.contains(node)) node = workspace;
    for (; node && node !== board; node = node.parentElement) {
      if (node.scrollHeight > node.clientHeight + 3 && node.scrollTop > 3) return false;
    }
    return true;
  }

  function scrollIntent(target, delta) {
    if (!focused || !enabled() || !withinStage(target) || Math.abs(delta) < 2) return;
    gesture = {target, direction: Math.sign(delta), at: performance.now()};
    if (delta < 0 && atTop(target)) reveal();
    else if (delta > 0 && expanded) collapse();
  }

  toggle.addEventListener("click", () => {
    if (expanded) collapse();
    else reveal();
  });

  // This listener records actual navigation clicks, not transient pointer/focus
  // previews. Wait for the existing command handler to process the click first.
  board.addEventListener("click", event => {
    if (!enabled()) return;
    const control = event.target.closest(entrySelector);
    if (!control || control.matches(":disabled,[aria-disabled=true]")) return;
    queueMicrotask(collapse);
  }, true);

  board.addEventListener("wheel", event => scrollIntent(event.target, event.deltaY), { passive: true });
  board.addEventListener("scroll", event => {
    if (!gesture || gesture.direction >= 0 || !focused || expanded) return;
    if (performance.now() - gesture.at > 650 || !withinStage(event.target)) return;
    if (atTop(gesture.target)) reveal();
  }, { passive: true, capture: true });
  board.addEventListener("touchstart", event => {
    touchY = event.touches.length === 1 ? event.touches[0].clientY : null;
  }, { passive: true });
  board.addEventListener("touchmove", event => {
    if (touchY == null || event.touches.length !== 1) return;
    const next = event.touches[0].clientY;
    if (Math.abs(touchY - next) < 12) return;
    scrollIntent(event.target, touchY - next);
    touchY = next;
  }, { passive: true });
  for (const name of ["touchend","touchcancel"]) board.addEventListener(name, () => { touchY = null; }, { passive:true });

  board.addEventListener("keydown", event => {
    if (!focused || !enabled()) return;
    if (event.key === "Escape" && expanded && nav()?.contains(event.target) && !nav().querySelector("details[open]")) {
      event.preventDefault();
      event.stopPropagation();
      collapse();
      toggle.focus({ preventScroll: true });
      return;
    }
    if (event.target.closest("button,input,textarea,select,[contenteditable],[role=button]")) return;
    if (["Home","PageUp","ArrowUp"].includes(event.key)) scrollIntent(event.target,-50);
    else if (["End","PageDown","ArrowDown"].includes(event.key)) scrollIntent(event.target,50);
  }, true);

  // Render replaces the two primary regions, but this observer deliberately
  // ignores child changes within the stage (including hover previews and grids).
  new MutationObserver(sync).observe(board, { childList: true });
  sync();
})();

(function (root) {
  "use strict";
  const escape = value => String(value ?? "").replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
  let context = "";
  let data = null;
  let pending = false;
  let message = "";
  let generation = 0;
  async function mount(container, gameId, options) {
    if (!container) return;
    const nextContext = `${gameId}:${options.userId || ""}`;
    if (context !== nextContext) { context = nextContext; data = null; message = ""; pending = false; generation += 1; }
    const currentGeneration = generation;
    if (!gameId) { container.innerHTML = ""; return; }
    const url = `/api/games/${encodeURIComponent(gameId)}/room-authority`;
    const label = id => `${options.users?.find(user => user.id === id)?.displayName || id} (@${id})`;
    function render() {
      if (currentGeneration !== generation) return;
      if (!data) { container.innerHTML = `<p role="status">${escape(message || "Loading Trainer assignments…")}</p>${message ? '<button class="ghost-button" type="button" data-room-refresh>Retry</button>' : ""}`; return; }
      const passwordLabel = document.getElementById("siteRoomPasswordLabel");
      if (passwordLabel) passwordLabel.hidden = data.admission !== "password";
      container.innerHTML = `
        <div class="room-authority-heading"><div><p class="eyebrow">Account → Trainer</p><h3>Trainer assignments</h3></div><span class="site-pill">${data.seats.filter(seat => seat.userId).length}/${data.seats.length} assigned</span></div>
        <p>Room members can watch without owning a Trainer. Assignments preserve the Trainer's Pokémon, resources and history.</p>
        <div class="room-authority-seats">${data.seats.map((seat, index) => `<form data-room-seat="${escape(seat.playerId)}" class="room-authority-seat"><span class="room-authority-number">${index + 1}</span><div><strong>${escape(seat.name)}</strong><small>${seat.userId ? escape(label(seat.userId)) : "Unassigned"}</small></div>${data.canManageSeats ? `<label class="sr-only" for="room-seat-${index}">Account for ${escape(seat.name)}</label><select id="room-seat-${index}" name="userId" ${pending ? "disabled" : ""}><option value="">Unassigned</option>${data.members.map(member => `<option value="${escape(member.userId)}" ${seat.userId === member.userId ? "selected" : ""}>${escape(label(member.userId))}</option>`).join("")}</select><button class="ghost-button" type="submit" ${pending ? "disabled" : ""}>Assign</button>` : ""}</form>`).join("") || "<p>Open the game once to initialize its Trainer seats, then return here to assign accounts.</p>"}</div>
        <div class="room-authority-owner"><p><strong>Room owner:</strong> ${data.ownerId ? escape(label(data.ownerId)) : "Unclaimed"}</p>${data.canManageSeats ? `<details><summary>Transfer room ownership</summary><p>Transfers room administration. Trainer assignments and game assets stay with their current Trainers.</p><form data-room-transfer><label>New owner<select name="userId" ${pending ? "disabled" : ""}>${data.members.filter(member => member.userId !== data.ownerId).map(member => `<option value="${escape(member.userId)}">${escape(label(member.userId))}</option>`).join("")}</select></label><button class="ghost-button" type="submit" ${pending || data.members.length < 2 ? "disabled" : ""}>Transfer ownership</button></form></details>` : ""}</div>
        <div class="room-authority-owner"><p><strong>Joining:</strong> ${data.admission === "password" ? "Password-protected" : "Open"} · Public viewing available</p>${data.canManageSeats ? `<details><summary>Room admission settings</summary><form data-room-admission><label>Admission<select name="admission"><option value="open" ${data.admission === "open" ? "selected" : ""}>Open</option><option value="password" ${data.admission === "password" ? "selected" : ""}>Password-protected</option></select></label><label>New password<input name="password" type="password" autocomplete="new-password" maxlength="128" placeholder="8–128 characters"></label><button class="ghost-button" type="submit" ${pending ? "disabled" : ""}>Save admission</button></form><p>Leave the password blank to keep an existing room password. Existing members remain joined.</p></details>` : ""}</div>
        <p class="room-authority-status" role="status">${escape(message)}</p>
        <button class="ghost-button mini-button" type="button" data-room-refresh ${pending ? "disabled" : ""}>Refresh assignments</button>`;
    }
    async function reload() {
      const response = await options.fetch(url);
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Could not load room assignments.");
      if (currentGeneration === generation) data = payload;
    }
    container.onsubmit = async event => {
      const form = event.target;
      if (!form.matches("[data-room-seat], [data-room-transfer], [data-room-admission]")) return;
      event.preventDefault();
      if (pending || !data?.canManageSeats) return;
      const command = { command: form.hasAttribute("data-room-seat") ? "assign-seat" : form.hasAttribute("data-room-admission") ? "set-admission" : "transfer-owner",
        playerId: form.dataset.roomSeat || "", userId: form.elements.userId?.value || "",
        ...(form.hasAttribute("data-room-admission") ? { admission: form.elements.admission.value, password: form.elements.password.value } : {}),
        expectedVersion: data.version, requestId: crypto.randomUUID() };
      pending = true; message = "Saving…"; render();
      try {
        if (options.beforeChange) await options.beforeChange();
        if (currentGeneration !== generation) return;
        const response = await options.fetch(url, { method: "POST", body: JSON.stringify(command) });
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error || "Room change failed.");
        if (currentGeneration !== generation) return;
        data = payload; message = "Room updated.";
        await options.onChanged?.();
        await reload();
      } catch (error) { if (currentGeneration === generation) message = error.message; }
      finally { if (currentGeneration === generation) { pending = false; render(); } }
    };
    container.onclick = async event => {
      if (!event.target.closest("[data-room-refresh]") || pending) return;
      pending = true;
      try { await reload(); message = "Assignments refreshed."; }
      catch (error) { message = error.message; }
      finally { pending = false; render(); }
    };
    render();
    if (!data && !pending) {
      pending = true;
      try { await reload(); }
      catch (error) { if (currentGeneration === generation) message = error.message; }
      finally { if (currentGeneration === generation) { pending = false; render(); } }
    }
  }
  root.SagaRoomAuthorityUI = Object.freeze({ mount });
})(globalThis);

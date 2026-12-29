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
    function participantRow(member, mode) {
      const name = options.users.find(user => user.id === member.userId)?.displayName || "Room member";
      const isSelf = member.userId === options.userId;
      const trainer = data.seats.find(seat => seat.userId === member.userId);
      const isHost = member.userId === data.ownerId;
      const canSwap = isSelf || (data.canManageSeats && mode === "player");
      const targetMode = mode === "player" ? "spectator" : "player";
      const action = mode === "player" ? "Spectate" : "Play";
      return `<article class="site-lobby-member${isSelf ? " active" : ""}">
        <div class="site-lobby-avatar" aria-hidden="true">${escape(name.slice(0, 1).toUpperCase())}</div>
        <div><strong>${escape(name)}${isSelf ? " (you)" : ""}</strong>
        ${isHost || trainer ? `<span>${escape([isHost ? "Host" : "", trainer?.name].filter(Boolean).join(" · "))}</span>` : ""}</div>
        ${canSwap ? `<form data-room-participation="${targetMode}"><input name="userId" type="hidden" value="${escape(member.userId)}">
          <button type="submit" class="ghost-button mini-button" aria-label="${escape(isSelf ? action : `Move ${name} to Spectators`)}"
            ${pending || (targetMode === "player" && !data.availablePlayerSlots) ? "disabled" : ""}>${action}</button>
        </form>` : ""}
      </article>`;
    }
    function render() {
      if (currentGeneration !== generation) return;
      if (options.fillButton) options.fillButton.disabled = pending || !data?.availablePlayerSlots;
      if (!data) {
        if (options.participants) {
          options.participants.innerHTML = `<p role="status">${escape(message || "Loading room…")}</p>${message ? '<button class="ghost-button" type="button" data-room-refresh>Retry</button>' : ""}`;
        }
        container.replaceChildren();
        return;
      }
      if (options.participants) {
        const players = data.members.filter(member => member.participation === "player");
        const spectators = data.members.filter(member => member.participation === "spectator");
        options.participants.innerHTML = `
          <section class="site-room-role" aria-label="Players">
            <div class="site-shell-section-header"><h4>Players</h4><span class="site-pill">${players.length} / ${data.playerLimit}</span></div>
            ${players.map(member => participantRow(member, "player")).join("") || '<p class="site-muted">No players yet.</p>'}
          </section>
          <section class="site-room-role" aria-label="Spectators">
            <div class="site-shell-section-header"><h4>Spectators</h4><span class="site-pill">${spectators.length}</span></div>
            ${spectators.map(member => participantRow(member, "spectator")).join("") || '<p class="site-muted">No spectators yet.</p>'}
          </section>
          <div class="site-room-role-feedback">
            <p class="room-authority-status" role="status">${escape(message)}</p>
            <button class="ghost-button mini-button" type="button" data-room-refresh ${pending ? "disabled" : ""}>Refresh room</button>
          </div>`;
      }
      const openSettings = [...container.querySelectorAll("details")].map(details => details.open);
      container.innerHTML = `
        <div class="room-authority-owner"><p><strong>Room owner:</strong> ${data.ownerId ? escape(label(data.ownerId)) : "Unclaimed"}</p>${data.canManageSeats ? `<details><summary>Transfer room ownership</summary><form data-room-transfer><label>New owner<select name="userId" ${pending ? "disabled" : ""}>${data.members.filter(member => member.userId !== data.ownerId).map(member => `<option value="${escape(member.userId)}">${escape(label(member.userId))}</option>`).join("")}</select></label><button class="ghost-button" type="submit" ${pending || data.members.length < 2 ? "disabled" : ""}>Transfer ownership</button></form></details>` : ""}</div>
        <div class="room-authority-owner"><p><strong>Joining:</strong> ${data.admission === "password" ? "Password-protected" : "Open"} · Public viewing available</p>${data.canManageSeats ? `<details><summary>Room admission settings</summary><form data-room-admission><label>Admission<select name="admission"><option value="open" ${data.admission === "open" ? "selected" : ""}>Open</option><option value="password" ${data.admission === "password" ? "selected" : ""}>Password-protected</option></select></label><label>New password<input name="password" type="password" autocomplete="new-password" maxlength="128" placeholder="8–128 characters"></label><button class="ghost-button" type="submit" ${pending ? "disabled" : ""}>Save admission</button></form><p>Leave the password blank to keep an existing room password. Existing members remain joined.</p></details>` : ""}</div>
        `;
      container.querySelectorAll("details").forEach((details, index) => { details.open = Boolean(openSettings[index]); });
    }
    async function reload() {
      const response = await options.fetch(url);
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Could not load the room.");
      if (currentGeneration === generation) data = payload;
    }
    const submit = async event => {
      const form = event.target;
      if (!form.matches("[data-room-participation], [data-room-transfer], [data-room-admission]")) return;
      event.preventDefault();
      const participation = form.dataset.roomParticipation;
      if (pending || (!participation && !data?.canManageSeats)) return;
      const command = { command: participation ? "set-participation" : form.hasAttribute("data-room-admission") ? "set-admission" : "transfer-owner",
        userId: form.elements.userId?.value || "",
        ...(participation ? { participation } : {}),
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
      } catch (error) {
        if (currentGeneration === generation) {
          message = error.message;
          await reload().catch(() => {});
        }
      }
      finally { if (currentGeneration === generation) { pending = false; render(); } }
    };
    container.onsubmit = submit;
    if (options.participants) options.participants.onsubmit = submit;
    const refresh = async event => {
      if (!event.target.closest("[data-room-refresh]") || pending) return;
      pending = true;
      try { await reload(); message = "Room refreshed."; }
      catch (error) { message = error.message; }
      finally { pending = false; render(); }
    };
    if (options.participants) options.participants.onclick = refresh;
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

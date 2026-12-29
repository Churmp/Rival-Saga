(function (root) {
  "use strict";

  const lobbyUrl = "/api/community/lobby";
  const friendsUrl = "/api/community/friends";
  const refreshMs = 5000;
  const historyLimit = 500;
  const byId = (id) => document.getElementById(id);
  const escape = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char]);
  const timeFormat = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });
  const rendered = new WeakMap();
  let context;
  let timer;

  function fill(element, markup) {
    if (rendered.get(element) === markup) return;
    rendered.set(element, markup);
    element.innerHTML = markup;
  }

  async function request(ctx, url, body) {
    const response = await ctx.fetch(url, body ? { method: "POST", body: JSON.stringify(body) } : {});
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || "The lobby is unavailable. Try again in a moment.");
    return result;
  }

  function friendButton(person, action, text) {
    return `<button class="ghost-button mini-button" type="button" data-friend-action="${action}" data-account-id="${escape(person.id)}" aria-label="${escape(`${text} · ${person.displayName}`)}">${text}</button>`;
  }

  function friendActions(ctx, person, inProfile = false) {
    if (!ctx.userId || person.id === ctx.userId) return "";
    const relationship = ctx.friends.find((entry) => entry.id === person.id);
    if (relationship?.status === "incoming") {
      return friendButton(person, "accept", "Accept") + friendButton(person, "decline", "Decline");
    }
    if (relationship?.status === "outgoing") {
      return inProfile ? friendButton(person, "remove", "Cancel request") : '<span class="site-community-tag">Requested</span>';
    }
    if (relationship?.status === "friend") {
      return inProfile ? friendButton(person, "remove", "Remove") : '<span class="site-community-tag">Friend</span>';
    }
    return friendButton(person, "request", "Add friend");
  }

  function personRow(ctx, person, inProfile = false) {
    return `<div class="site-community-person">
      <span class="site-community-avatar" aria-hidden="true">${escape(person.displayName.slice(0, 1).toUpperCase())}</span>
      <span class="site-community-person-name"><strong>${escape(person.displayName)}${person.id === ctx.userId ? " (you)" : ""}</strong>
      <small>@${escape(person.id)}</small></span>
      <span class="site-community-person-actions">${friendActions(ctx, person, inProfile)}</span>
    </div>`;
  }

  function messageRow(ctx, message) {
    const person = { id: message.authorId, displayName: message.authorName };
    const date = new Date(message.createdAt);
    const author = ctx.userId && person.id !== ctx.userId
      ? `<details data-message-author="${escape(message.id)}"><summary>${escape(person.displayName)}</summary>
         <div class="site-community-author-menu"><small>@${escape(person.id)}</small>${friendActions(ctx, person)}</div></details>`
      : `<strong>${escape(person.displayName)}</strong>`;
    return `<article class="site-community-message">
      <span class="site-community-avatar" aria-hidden="true">${escape(person.displayName.slice(0, 1).toUpperCase())}</span>
      <div><div class="site-community-message-meta">${author}<time datetime="${escape(message.createdAt)}">${timeFormat.format(date)}</time></div>
      <p>${escape(message.text)}</p></div>
    </article>`;
  }

  function mergeMessages(ctx, messages) {
    const unique = new Map([...ctx.messages, ...messages].map((message) => [message.id, message]));
    ctx.messages = [...unique.values()].sort((left, right) => left.sequence - right.sequence).slice(-historyLimit);
  }

  function renderChat(ctx, keepHistoryPosition = false) {
    const transcript = byId("siteCommunityMessages");
    const previousHeight = transcript.scrollHeight;
    const previousTop = transcript.scrollTop;
    const nearBottom = previousHeight - previousTop - transcript.clientHeight < 60;
    const openAuthors = new Set([...transcript.querySelectorAll("details[open]")].map((element) => element.dataset.messageAuthor));
    fill(transcript, ctx.messages.length
      ? ctx.messages.map((message) => messageRow(ctx, message)).join("")
      : `<p class="site-community-empty">${ctx.chatLoaded ? "No messages yet. Say hello!" : escape(ctx.chatError || "Loading chat…")}</p>`);
    for (const details of transcript.querySelectorAll("details")) {
      details.open = openAuthors.has(details.dataset.messageAuthor);
    }
    if (keepHistoryPosition) transcript.scrollTop = previousTop + transcript.scrollHeight - previousHeight;
    else if (nearBottom) transcript.scrollTop = transcript.scrollHeight;
    byId("siteLobbyOlder").hidden = !ctx.hasOlder;
    byId("siteCommunityOnlineCount").textContent = ctx.chatLoaded ? ctx.online.length : "";
    fill(byId("siteCommunityOnline"), ctx.online.length
      ? ctx.online.map((person) => personRow(ctx, person)).join("")
      : '<p class="site-community-empty">No Trainers here yet.</p>');
    byId("siteCommunityChatStatus").textContent = ctx.chatError;
    byId("siteLobbyFriendStatus").textContent = ctx.friendNotice || ctx.friendsError;
  }

  function renderFriends(ctx) {
    const directory = byId("siteFriendSearch");
    const query = directory.value.trim().toLowerCase().replace(/^@/, "");
    const matches = query ? ctx.accounts.filter((person) => person.hasPassword && person.id !== ctx.userId
      && (person.id.includes(query) || person.displayName.toLowerCase().includes(query))).slice(0, 8) : [];
    fill(byId("siteFriendSearchResults"), query ? matches.map((person) => personRow(ctx, person)).join("")
      || '<p class="site-community-empty">No matching Trainers.</p>' : "");
    const groups = [
      ["incoming", "Friend requests"],
      ["outgoing", "Sent requests"],
      ["friend", "On your friends list"]
    ];
    fill(byId("siteProfileFriends"), ctx.friends.length ? groups.map(([status, title]) => {
      const people = ctx.friends.filter((person) => person.status === status);
      return people.length ? `<h3>${title}</h3>${people.map((person) => personRow(ctx, person, true)).join("")}` : "";
    }).join("") : `<p class="site-community-empty">${ctx.friendsLoaded ? "Your friends will appear here." : ctx.friendsError ? "" : "Loading friends…"}</p>`);
    byId("siteProfileFriendStatus").textContent = ctx.friendNotice || ctx.friendsError;
  }

  function render(ctx) {
    if (ctx !== context) return;
    if (ctx.section === "lobby") renderChat(ctx);
    if (ctx.section === "profiles" && ctx.userId) renderFriends(ctx);
  }

  async function refresh(ctx) {
    if (document.hidden || ctx.refreshing) return;
    ctx.refreshing = true;
    const reads = [];
    if (ctx.section === "lobby") {
      reads.push(request(ctx, lobbyUrl).then((data) => {
        if (context !== ctx) return;
        mergeMessages(ctx, data.messages);
        ctx.online = data.online;
        if (!ctx.loadedOlder) {
          ctx.before = data.before;
          ctx.hasOlder = data.hasOlder;
        }
        ctx.chatLoaded = true;
        ctx.chatError = "";
      }).catch((error) => { ctx.chatError = error.message; }));
    }
    if (ctx.userId && !ctx.changingFriend) {
      const revision = ctx.friendRevision;
      reads.push(request(ctx, friendsUrl).then((data) => {
        if (context !== ctx || revision !== ctx.friendRevision) return;
        ctx.friends = data.people;
        ctx.friendsLoaded = true;
        ctx.friendsError = "";
      }).catch((error) => {
        if (revision === ctx.friendRevision) ctx.friendsError = error.message;
      }));
    }
    await Promise.all(reads);
    ctx.refreshing = false;
    render(ctx);
  }

  function setContext(section, userId, accounts, fetch) {
    if (context?.section === section && context.userId === userId) {
      context.accounts = accounts;
      return;
    }
    clearInterval(timer);
    const ctx = { section, userId, accounts, fetch, messages: [], online: [], friends: [], friendRevision: 0 };
    context = ctx;
    byId("siteCommunityComposer").reset();
    byId("siteCommunityComposer").hidden = !userId;
    byId("siteCommunityComposer").querySelector("button").disabled = false;
    byId("siteCommunityGuest").hidden = Boolean(userId);
    byId("siteFriendSearch").value = "";
    if (section !== "lobby" && (section !== "profiles" || !userId)) return;
    render(ctx);
    refresh(ctx);
    timer = setInterval(() => refresh(ctx), refreshMs);
  }

  function bind() {
    byId("siteCommunityComposer").addEventListener("submit", async (event) => {
      event.preventDefault();
      const ctx = context;
      if (ctx?.section !== "lobby" || !ctx.userId || ctx.sending) return;
      const input = byId("siteCommunityInput");
      const text = input.value.trim();
      if (!text) return;
      const retry = ctx.outgoing?.text === text ? ctx.outgoing : { text, requestId: crypto.randomUUID() };
      ctx.outgoing = retry;
      ctx.sending = true;
      const button = event.currentTarget.querySelector("button");
      button.disabled = true;
      try {
        const result = await request(ctx, lobbyUrl, retry);
        if (context !== ctx) return;
        if (input.value.trim() === text) input.value = "";
        ctx.outgoing = null;
        ctx.chatError = "";
        mergeMessages(ctx, [result.message]);
        renderChat(ctx);
        const transcript = byId("siteCommunityMessages");
        transcript.scrollTop = transcript.scrollHeight;
      } catch (error) {
        ctx.chatError = error.message;
        render(ctx);
      } finally {
        ctx.sending = false;
        if (context === ctx) button.disabled = false;
      }
    });

    byId("siteLobbyOlder").addEventListener("click", async (event) => {
      const ctx = context;
      const button = event.currentTarget;
      if (ctx?.section !== "lobby" || !ctx.before || button.disabled) return;
      ctx.loadedOlder = true;
      button.disabled = true;
      try {
        const data = await request(ctx, `${lobbyUrl}?before=${ctx.before}`);
        if (context !== ctx) return;
        mergeMessages(ctx, data.messages);
        ctx.before = data.before;
        ctx.hasOlder = data.hasOlder;
        ctx.chatError = "";
        renderChat(ctx, true);
      } catch (error) {
        ctx.chatError = error.message;
        render(ctx);
      } finally {
        button.disabled = false;
      }
    });

    byId("siteFriendSearch").addEventListener("input", () => render(context));
    for (const panel of [byId("siteCommunityPanel"), byId("siteProfilesPanel")]) {
      panel.addEventListener("click", async (event) => {
        const button = event.target.closest("[data-friend-action]");
        const ctx = context;
        if (!button || !ctx?.userId || ctx.changingFriend) return;
        const { friendAction: action, accountId } = button.dataset;
        ctx.changingFriend = true;
        ctx.friendRevision += 1;
        button.disabled = true;
        try {
          const data = await request(ctx, friendsUrl, { action, accountId });
          if (context !== ctx) return;
          ctx.friends = data.people;
          ctx.friendsLoaded = true;
          ctx.friendNotice = ({ request: "Friend request sent.", accept: "Friend added.", decline: "Request declined.", remove: "Friends list updated." })[action];
        } catch (error) {
          ctx.friendNotice = error.message;
        } finally {
          ctx.changingFriend = false;
          button.disabled = false;
          render(ctx);
        }
      });
    }
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden && context && (context.section === "lobby" || (context.section === "profiles" && context.userId))) refresh(context);
    });
  }

  document.addEventListener("DOMContentLoaded", bind);
  root.SagaCommunityUI = Object.freeze({ setContext });
})(globalThis);

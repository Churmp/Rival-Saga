(() => {
  "use strict";
  const doc = document;
  const queue = [];
  let active = null;
  let activeRequest = null;
  const originalConfirm = globalThis.confirm;
  const originalPrompt = globalThis.prompt;
  let tray;
  let contextReader = () => "";
  const notices = new Map();
  const el = (tag, cls, content) => {
    const node = doc.createElement(tag);
    if (cls) node.className = cls;
    if (content !== undefined) node.textContent = content;
    return node;
  };
  const button = (label, cls, action) => {
    const node = el("button", cls, label);
    node.type = "button";
    node.addEventListener("click", action);
    return node;
  };
  function context(scope) {
    try { return contextReader(scope); } catch { return null; }
  }
  function notice(message, type = "warning") {
    const text = String(message ?? "");
    const key = type + ":" + text;
    if (notices.has(key)) {
      notices.get(key).restart();
      return;
    }
    if (!tray) {
      tray = el("section", "saga-notice-tray");
      tray.setAttribute("aria-label", "Game notifications");
      doc.body.append(tray);
    }
    const item = el("article", "saga-notice saga-notice--" + type);
    item.setAttribute("role", type === "warning" ? "alert" : "status");
    const emblem = el("span", "saga-dialog-emblem", type === "success" ? "✓" : type === "warning" ? "!" : "i");
    emblem.setAttribute("aria-hidden", "true");
    const content = el("div", "saga-notice-content");
    content.append(el("strong", "saga-notice-title", type === "success" ? "Completed" : type === "warning" ? (/\b(?:cannot|can only|may only|not allowed|unavailable|insufficient|not enough|must|can be purchased during)\b/i.test(text) ? "Action unavailable" : "Notice") : "Rival Saga"), el("div", "saga-notice-message", text));
    let timer;
    const dismiss = () => { clearTimeout(timer); notices.delete(key); item.remove(); };
    const restart = () => { clearTimeout(timer); timer = setTimeout(dismiss, Math.max(8500, Math.min(24000, text.length * 65))); };
    const close = button("×", "saga-notice-dismiss", dismiss);
    close.setAttribute("aria-label", "Dismiss notification");
    item.append(emblem, content, close);
    tray.append(item);
    notices.set(key, { restart, dismiss });
    while (notices.size > 4) notices.values().next().value.dismiss();
    restart();
    item.addEventListener("pointerenter", () => clearTimeout(timer));
    item.addEventListener("pointerleave", restart);
    item.addEventListener("focusin", () => clearTimeout(timer));
    item.addEventListener("focusout", restart);
  }
  function next() {
    if (active || !queue.length) return;
    const request = queue.shift();
    const cancelValue = request.kind === "prompt" ? null : false;
    if (request.context === null || request.context !== context(request.scope)) { request.resolve(cancelValue); next(); return; }
    const dialog = el("dialog", "saga-cinematic-dialog");
    const heading = el("h2", "saga-dialog-title", request.kind === "prompt" ? "Enter details" : "Confirm decision");
    heading.id = "saga-dialog-heading";
    const message = el("p", "saga-dialog-message", request.message);
    message.id = "saga-dialog-description";
    dialog.setAttribute("aria-labelledby", heading.id);
    dialog.setAttribute("aria-describedby", message.id);
    const emblem = el("span", "saga-dialog-emblem", request.kind === "prompt" ? "✎" : "◇");
    emblem.setAttribute("aria-hidden", "true");
    const head = el("header", "saga-dialog-header");
    head.append(emblem, heading);
    const form = el("form", "saga-dialog-form");
    form.append(head, message);
    let input;
    if (request.kind === "prompt") {
      input = el("input", "saga-dialog-input");
      input.type = "text";
      input.value = request.initial;
      input.setAttribute("aria-label", "Your response");
      form.append(input);
    }
    const actions = el("footer", "saga-dialog-actions");
    let settled = false;
    const finish = value => {
      if (settled) return;
      settled = true;
      const valid = request.context === context(request.scope);
      active = null;
      activeRequest = null;
      dialog.close();
      dialog.remove();
      request.resolve(valid ? value : cancelValue);
      if (!valid) notice("The game changed while this decision was open. Please review the current state and try again.");
      queueMicrotask(next);
    };
    const cancel = button("Cancel", "saga-dialog-cancel", () => finish(cancelValue));
    const accept = el("button", "saga-dialog-accept", input ? "Submit" : "Confirm");
    accept.type = "submit";
    actions.append(cancel, accept);
    form.append(actions);
    dialog.append(form);
    form.addEventListener("submit", event => { event.preventDefault(); finish(input ? input.value : true); });
    dialog.addEventListener("cancel", event => { event.preventDefault(); finish(cancelValue); });
    dialog.addEventListener("close", () => finish(cancelValue));
    active = dialog;
    activeRequest = request;
    doc.body.append(dialog);
    dialog.showModal();
    if (input) { input.focus(); input.select(); } else cancel.focus();
  }
  function ask(kind, message, initial = "", scope = "") {
    return new Promise(resolve => {
      const request = { kind, message: String(message ?? ""), initial: String(initial ?? ""), scope, context: context(scope), resolve };
      const same = item => item && item.kind === kind && item.message === request.message && item.context === request.context;
      if (same(activeRequest) || queue.some(same)) { resolve(kind === "prompt" ? null : false); return; }
      queue.push(request);
      next();
    });
  }
  globalThis.SagaDialog = Object.freeze({
    alert: message => notice(message),
    notify: notice,
    // Respect a deliberately injected browser QA responder (existing campaign fixtures).
    // Never invoke the original native decision methods.
    confirm: (message, options) => globalThis.confirm !== originalConfirm
      ? Promise.resolve(globalThis.confirm(message)) : ask("confirm", message, "", options?.scope),
    prompt: (message, initial) => globalThis.prompt !== originalPrompt
      ? Promise.resolve(globalThis.prompt(message, initial)) : ask("prompt", message, initial),
    setContextReader: reader => { contextReader = reader; }
  });
  // All legacy one-way messages use the shared non-blocking, in-game notification.
  // Decision methods are explicitly awaited at call sites, never patched as synchronous globals.
  globalThis.alert = globalThis.SagaDialog.alert;
})();

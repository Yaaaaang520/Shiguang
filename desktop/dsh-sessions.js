// Android uses the native task policy for both foreground and background events.
(function observeDshTasks() {
  if (!window.shiguangTaskDone || typeof onHostFrame !== "function" || window.sgWatchingTasks) return;
  window.sgWatchingTasks = true;
  const running = new Map();
  const delivered = new Set();
  const hostFrame = onHostFrame;
  const taskKey = id => JSON.stringify([state.server, id]);
  onHostFrame = function (frame) {
    const event = frame?.payload;
    if (event?.sessionId && !event.replay && !frame.replay) {
      const key = taskKey(event.sessionId);
      const id = frame.remoteEventId;
      if (id && delivered.has(id)) return hostFrame.apply(this, arguments);
      if (id && ["host/session-status", "host/agent-error"].includes(event.type)) {
        delivered.add(id);
        if (delivered.size > 512) delivered.delete(delivered.values().next().value);
      }
      if (event.type === "host/agent-error") running.set(key, false);
      if (event.type === "host/session-status") {
        const session = state.byId.get(event.sessionId);
        const wasRunning = running.get(key) ?? session?.running;
        if (typeof event.running === "boolean") running.set(key, event.running);
        if (running.size > 512) running.delete(running.keys().next().value);
        if (event.running === false && wasRunning && !session?.error) {
          window.shiguangTaskDone(session ? titleOf(session) : "DSH 会话");
        }
      }
    }
    return hostFrame.apply(this, arguments);
  };
  if (typeof onSessionEvent !== "function") return;
  const sessionEvent = onSessionEvent;
  onSessionEvent = function (id, event, meta) {
    const reason = event?.data?.reason?.kind;
    if (!meta?.replay && (event?.type === "agent/error" ||
        (event?.type === "turn/end" && /error|cancel|abort|interrupt|stop_requested/i.test(reason)))) {
      running.set(taskKey(id), false);
    }
    return sessionEvent.apply(this, arguments);
  };
})();

// Runs inside DSH's own WebView, keeping its storage and pairing flow there.
(function attachSessions() {
  if (window.shiguangTaskDone && !location.search.includes("shiguang=sessions")) return;
  // Let DSH bind its navigation buttons before adding our own actions.
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", attachSessions, { once: true });
    return;
  }
  const home = document.querySelector('.nav-btn[data-view="view-home"]');
  const nav = home?.closest(".bottom-nav");
  const brand = document.querySelector(".brand-dot");
  if (!home || !nav || !brand || document.getElementById("sg-dsh-icon")) return;
  const book = `<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.9"
      stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">
    <path d="M16 10Q10 6 2 7V25Q10 24 16 28Q22 24 30 25V7Q22 6 16 10V28"/>
    <path d="M23 1l1.5 3.5L28 6l-3.5 1.5L23 11l-1.5-3.5L18 6l3.5-1.5Z"
      fill="var(--dsr-accent-2)" stroke="none"/></svg>`;
  const logo = document.createElement("span");
  logo.id = "sg-dsh-icon";
  logo.innerHTML = book;
  brand.replaceWith(logo);
  home.querySelector(".nav-ico").innerHTML = book;
  const style = document.createElement("style");
  style.textContent = `
    #sg-dsh-icon { display: inline-flex; width: 26px; height: 26px; flex: none; color: var(--dsr-accent); }
    #sg-dsh-icon svg { width: 100%; height: 100%; }
    #mobile-nav :is([data-view="view-home"], .sg-action) .nav-ico {
      width: 23px; height: 23px; background: none !important; mask: none !important;
      display: grid; place-items: center; opacity: 1;
    }
    #mobile-nav :is([data-view="view-home"], .sg-action) .nav-ico svg {
      display: block !important; width: 22px; height: 22px;
    }
    body.sg-sessions .bottom-nav > :not([data-view="view-home"], .sg-action) { display: none !important; }
    body.sg-sessions .bottom-nav { background: var(--dsr-nav-bg); border-top: 1px solid var(--dsr-line); }
    #mobile-nav .sg-action { display: none; }
    body.sg-sessions #mobile-nav .sg-action { display: flex; }
    body.sg-sessions .bottom-nav .sg-action, body.sg-sessions .bottom-nav [data-view="view-home"] {
      flex: 1; justify-content: center; min-height: 56px; padding: 5px; gap: 4px;
    }
  `;
  document.head.append(style);
  const drawer = document.getElementById("group-drawer");
  const closeDrawer = document.getElementById("group-drawer-close");
  if (drawer && closeDrawer) bindListSwipe(drawer, "left", () => closeDrawer.click());
  const native = window.ShiguangSession;
  if (!native && new URLSearchParams(location.search).get("shiguang") !== "sessions") return;
  const makeAction = (label, path, handler) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "nav-btn sg-action";
    button.innerHTML = `<span class="nav-ico"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor"
      stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="${path}"/></svg></span><span>${label}</span>`;
    button.onclick = event => {
      event.stopImmediatePropagation();
      handler();
    };
    return button;
  };
  const back = makeAction("返回拾光", "M10 5l-7 7 7 7M3 12h17", () => {
    if (native) native.close();
    else window.close();
  });
  home.before(back);
  const more = makeAction("更多", "M4 12h1M11.5 12h1M19 12h1", () => {
    document.body.classList.remove("sg-sessions");
    nav.querySelector('[data-view="view-settings"]').click();
  });
  nav.append(more);
  document.body.classList.add("sg-sessions");
  home.click();
  if (native?.manageHosts?.()) {
    document.body.classList.remove("sg-sessions");
    document.getElementById("group-drawer-manage").click();
  }
})();

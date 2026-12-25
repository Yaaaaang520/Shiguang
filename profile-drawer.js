"use strict";

(() => {
  const get = id => document.getElementById(id);
  const drawer = get("profile-drawer");
  const triggers = document.querySelectorAll(".profile-trigger");
  const motion = installDrawerMotion(drawer);
  const recent = get("recent-entries");
  const avatarKey = deviceScope + "shiji:avatar:v1";
  const picker = get("avatar-dialog");
  const input = get("avatar-input");
  const crop = get("avatar-crop");
  const zoom = get("avatar-zoom");
  const save = get("avatar-save");
  const reset = get("avatar-reset");
  const tip = get("avatar-tip");

  function storageStatus() {
    const state = settingsButton.dataset.state;
    get("drawer-storage").textContent = !account ? "保存在本机" :
      state === "error" ? "同步异常" : state === "ready" ? "已同步" : "等待同步";
    drawer.querySelector('[data-shortcut="open-sync"]').title = settingsButton.title || get("storage-mode").textContent;
  }
  new MutationObserver(storageStatus).observe(settingsButton, { attributes: true, attributeFilter: ["data-state", "title"] });

  // Native builds insert their history and desktop buttons before this runs.
  const historyIcon = "M4 3h13a2 2 0 0 1 2 2v16H6a2 2 0 0 1-2-2ZM4 17h15M8 8h7m-7 4h4";
  const icons = {
    "open-sync": "M4 21v-2a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v2M16 6a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z",
    "open-history": historyIcon, "phone-history": historyIcon,
    "open-desktop": "M3 3h18v13H3zM8 21h8m-4-5v5",
    "open-modules": "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
    "settings-search": "M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM2 12h20M12 2C6 6 6 18 12 22c6-4 6-16 0-20Z",
    "client-tools": "m10 7 2-2a5 5 0 0 1 7 7l-3 3m-6-6-5 5a4 4 0 0 0 6 6l3-3m-6-1 8-8",
    "open-reminders": "M5 10a7 7 0 0 1 14 0l2 7H3l2-7Zm5 10q2 3 4 0",
    "settings-memory": "M12 2 16 4l4 1 1 4 1 3-2 4-1 4-4 1-3 1-4-2-4-1-1-4-1-3 2-4 1-4 4-1ZM12 8q0 4 4 4-4 0-4 4 0-4-4-4 4 0 4-4Z",
    "open-trash": "M3 6h18M9 6V3h6v3m3 0-1 15H7L6 6m4 4v7m4-7v7"
  };
  const links = get("settings-links");
  function lineIcon(d) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    const path = document.createElementNS(svg.namespaceURI, "path");
    path.setAttribute("d", d);
    svg.append(path);
    return svg;
  }
  for (const id of Object.keys(icons)) {
    const button = get(id);
    if (!button) continue;
    const svg = lineIcon(icons[id]);
    const [label, version] = button.textContent.split(" · ");
    button.dataset.pageTitle = label;
    const detail = id === "open-history" ? document.querySelector('meta[name="shiguang-version"]').content : version;
    button.replaceChildren(svg, label, createElement("small", "", detail || ""));
    button.setAttribute("aria-haspopup", "dialog");
  }
  for (const id of ["open-desktop", "open-history", "phone-history"]) {
    if (get(id)) links.insertBefore(get(id), get("open-modules"));
  }
  const pages = {
    "open-sync": "sync-dialog", "open-reminders": "reminder-dialog",
    "settings-memory": "memory-dialog", "settings-search": "search-dialog",
    "client-tools": "remote-tools", "open-trash": "trash-dialog",
    "open-desktop": "desktop-dialog", "open-history": "history-dialog",
    "phone-history": "history-dialog", "open-modules": "modules-dialog"
  };

  const sectionIcons = {
    "cloud-backup": "M7 18H6a4.5 4.5 0 0 1-.5-9A6.6 6.6 0 0 1 18 8a5 5 0 0 1 0 10h-1M12 21V11m-4 4 4-4 4 4",
    "full-backup": "M4 4h13l3 3v13H4zM8 4v6h8V4M8 20v-6h8v6",
    "task-archive": "M3 4h18v5H3zM5 9v11h14V9M10 13h4",
    "journal-transfer": "M3 4h18v13H10l-5 4v-4H3zM8 9h8m-8 4h5",
    "dsh-connections": "M3 4h18v16H3zM7 9l3 3-3 3m6 0h4",
    "codex-connections": "m8 6-6 6 6 6m8-12 6 6-6 6"
  };

  // Keep each live form in its original dialog, including pending imports,
  // platform permission callbacks and backup progress.
  function sectionMenu(page, heading, back) {
    const groups = [...page.querySelectorAll("[data-section-title]")].filter(section => !section.closest("[hidden]"));
    if (!groups.length) return;
    const parentTitle = heading.textContent;
    const nav = createElement("nav", "settings-submenu");
    nav.setAttribute("aria-label", parentTitle);
    let current, opener, scroll;
    for (const group of groups) {
      const button = createElement("button", "", group.dataset.sectionTitle);
      button.type = "button";
      button.setAttribute("aria-controls", group.id);
      button.prepend(lineIcon(sectionIcons[group.id]));
      button.onclick = () => {
        if (!current) scroll = page.scrollTop;
        current?.classList.remove("current-section");
        current = group;
        opener = button;
        heading.textContent = group.dataset.sectionTitle;
        back.setAttribute("aria-label", "返回" + parentTitle);
        page.classList.add("in-section");
        group.classList.add("current-section");
        page.scrollTop = 0;
        back.focus({ preventScroll: true });
      };
      nav.append(button);
    }
    page.append(nav);
    function leave(event) {
      if (!current || (event.type === "click" && !back.contains(event.target))) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      current.classList.remove("current-section");
      current = null;
      page.classList.remove("in-section");
      heading.textContent = parentTitle;
      back.setAttribute("aria-label", "返回设置");
      page.scrollTop = scroll;
      opener.focus({ preventScroll: true });
    }
    page.addEventListener("cancel", leave, true);
    page.addEventListener("click", leave, true);
    page.addEventListener("close", () => {
      page.removeEventListener("cancel", leave, true);
      page.removeEventListener("click", leave, true);
      nav.remove();
      current?.classList.remove("current-section");
      page.classList.remove("in-section");
    }, { once: true });
  }

  // The drawer, AI toolbar and native shortcuts also activate these buttons.
  // Only visits from the settings list should return to that list.
  links.addEventListener("click", event => {
    const row = event.target.closest("button");
    const page = get(pages[row?.id]);
    if (!settingsDialog.open || !page) return;
    const position = settingsDialog.scrollTop;
    const heading = page.querySelector(".dialog-header h2");
    const back = page.querySelector(".dialog-header [data-close]");
    const originalTitle = heading.textContent;
    const originalLabel = back.getAttribute("aria-label");
    settingsDialog.close();
    page.classList.add("settings-page");
    heading.textContent = row.dataset.pageTitle;
    back.setAttribute("aria-label", "返回设置");
    sectionMenu(page, heading, back);
    let returning = page.id === "reminder-dialog";
    const goBack = () => { returning = true; };
    back.addEventListener("click", goBack, true);
    page.addEventListener("cancel", goBack);
    page.addEventListener("close", () => {
      back.removeEventListener("click", goBack, true);
      page.removeEventListener("cancel", goBack);
      page.classList.remove("settings-page");
      heading.textContent = originalTitle;
      back.setAttribute("aria-label", originalLabel);
      if (!returning || document.querySelector("dialog[open]")) return;
      settingsDialog.showModal();
      settingsDialog.scrollTop = position;
      row.focus({ preventScroll: true });
    }, { once: true });
  }, true);
  links.addEventListener("click", event => {
    const page = get(pages[event.target.closest("button")?.id]);
    if (page?.classList.contains("settings-page")) page.scrollTop = 0;
  });
  get("open-modules").onclick = () => get("modules-dialog").showModal();
  get("settings-memory").onclick = () => get("manage-memory").click();
  get("settings-search").onclick = () => {
    const controls = get("search-controls");
    const page = get("search-dialog");
    // Keep both entry points bound to the same switches and per-turn query.
    const anchor = controls.nextElementSibling;
    page.append(controls);
    page.addEventListener("close", () => anchor.before(controls), { once: true });
    page.showModal();
  };
  for (const label of get("module-options").children) {
    const icon = get(label.querySelector("input").value)?.firstElementChild;
    if (icon) label.prepend(icon.cloneNode(true));
  }
  function renderDrawer() {
    get("drawer-trash-count").textContent = readTrash().length;
    recent.replaceChildren();
    if (!get("journal-tab").classList.contains("module-hidden")) {
      const edited = entry => Date.parse(entry.updatedAt || entry.createdAt);
      for (const entry of entries.slice().sort((a, b) => edited(b) - edited(a)).slice(0, 3)) {
        const button = document.createElement("button");
        button.type = "button";
        button.dataset.recent = entry.storageKey;
        button.append(createElement("span", "icon icon-book"), createElement("span", "", entry.title));
        recent.append(button);
      }
    }
    get("profile-recent").hidden = !recent.childElementCount;
    storageStatus();
  }

  for (const trigger of triggers) trigger.onclick = () => {
    renderDrawer();
    motion.open();
    drawer.querySelector(".profile-scroll").scrollTop = 0;
    trigger.setAttribute("aria-expanded", "true");
  };
  drawer.addEventListener("close", () => {
    if (!drawer.open) for (const trigger of triggers) trigger.setAttribute("aria-expanded", "false");
  });
  // Let the original handlers open their dialogs only after focus returns to the page.
  drawer.addEventListener("click", async event => {
    const button = event.target.closest("button");
    if (!drawer.open || !button || button.hasAttribute("data-close") || button.id === "change-avatar") return;
    event.stopPropagation();
    if (!await motion.close()) return;
    if (button.dataset.recent) {
      if (get("journal-tab").classList.contains("module-hidden")) return;
      switchView("journal");
      openEntryDetail(button.dataset.recent);
    } else {
      const target = button.dataset.shortcut ? get(button.dataset.shortcut) : button;
      if (target && !target.hidden && !target.classList.contains("module-hidden")) target.click();
    }
  }, true);

  function renderPortrait() {
    let data;
    try { data = localStorage.getItem(avatarKey); } catch { /* Use the default portrait. */ }
    const valid = /^data:image\/jpeg;base64,[a-zA-Z0-9+/]+=*$/.test(data);
    for (const node of document.querySelectorAll(".portrait")) {
      if (valid) node.style.setProperty("--portrait", 'url("' + data + '")');
      else node.style.removeProperty("--portrait");
    }
    reset.hidden = !valid;
  }
  window.addEventListener("storage", event => {
    if (event.key === avatarKey || event.key === null) renderPortrait();
  });
  renderPortrait();

  let photo, drag, generation = 0;
  let x = 0, y = 0;
  function clearPhoto() {
    generation++;
    photo = drag = null;
    input.value = "";
    crop.hidden = zoom.hidden = save.disabled = true;
    crop.getContext("2d").clearRect(0, 0, crop.width, crop.height);
    tip.textContent = "头像仅保存在本机，按账号区分。";
  }
  get("change-avatar").onclick = () => {
    clearPhoto();
    picker.showModal();
  };
  picker.addEventListener("close", () => { if (!picker.open) clearPhoto(); });
  get("avatar-pick").onclick = () => pickFile(input);

  function draw() {
    if (!photo) return;
    const size = crop.width;
    const scale = size * Number(zoom.value) / Math.min(photo.naturalWidth, photo.naturalHeight);
    const width = photo.naturalWidth * scale;
    const height = photo.naturalHeight * scale;
    const clamp = (value, extent) => Math.sign(value) * Math.min(Math.abs(value), (extent - size) / 2);
    x = clamp(x, width);
    y = clamp(y, height);
    const context = crop.getContext("2d");
    context.fillStyle = "#f4efff";
    context.fillRect(0, 0, size, size);
    context.imageSmoothingQuality = "high";
    context.drawImage(photo, (size - width) / 2 + x, (size - height) / 2 + y, width, height);
  }
  input.onchange = async () => {
    const file = input.files[0];
    if (!file || !picker.open) return;
    clearPhoto();
    const current = generation;
    if (!/\.(png|jpe?g|webp|gif|avif|bmp)$/i.test(file.name)) {
      tip.textContent = "请选择 JPG、PNG 或其他支持的图片。";
      return;
    }
    const url = URL.createObjectURL(file);
    try {
      const image = new Image();
      image.src = url;
      await image.decode();
      if (generation !== current || !picker.open) return;
      photo = image;
      x = y = 0;
      zoom.value = "1";
      draw();
      zoom.hidden = crop.hidden = save.disabled = false;
      tip.textContent = "拖动图片调整位置，用滑杆缩放。";
    } catch {
      if (generation === current) tip.textContent = "图片无法读取，请重新选择。";
    } finally {
      URL.revokeObjectURL(url);
    }
  };
  zoom.oninput = draw;
  crop.onpointerdown = event => {
    if (!event.isPrimary) return;
    crop.setPointerCapture(event.pointerId);
    drag = { id: event.pointerId, x, y, left: event.clientX, top: event.clientY };
  };
  crop.onpointermove = event => {
    if (drag?.id !== event.pointerId) return;
    x = drag.x + (event.clientX - drag.left) * crop.width / crop.clientWidth;
    y = drag.y + (event.clientY - drag.top) * crop.height / crop.clientHeight;
    draw();
  };
  crop.onlostpointercapture = () => { drag = null; };
  crop.onkeydown = event => {
    if (!event.key.startsWith("Arrow")) return;
    event.preventDefault();
    x += event.key === "ArrowLeft" ? -8 : event.key === "ArrowRight" ? 8 : 0;
    y += event.key === "ArrowUp" ? -8 : event.key === "ArrowDown" ? 8 : 0;
    draw();
  };
  function commit(remove) {
    try {
      if (remove) localStorage.removeItem(avatarKey);
      else if (photo) localStorage.setItem(avatarKey, crop.toDataURL("image/jpeg", .89));
      renderPortrait();
      picker.close();
    } catch {
      tip.textContent = "头像保存失败，请检查本机存储空间。";
    }
  }
  save.onclick = () => commit(false);
  reset.onclick = () => commit(true);
})();

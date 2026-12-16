// A gesture belongs to the scroll view until the first deliberate movement
// points toward the closing edge and the list is already at that edge.
function bindListSwipe(panel, direction, close, { blocked = () => false } = {}) {
  let gesture;
  let settling;
  let suppressClick = false;
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");

  function canScroll(target, edge) {
    if (edge === "left") return false;
    for (let node = target; node; node = node.parentElement) {
      if (node.scrollHeight > node.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(node).overflowY)) {
        if (node.scrollTop > 1) return true;
      }
      if (node === panel) break;
    }
    return false;
  }

  function begin(event, point) {
    if (settling) return;
    reset();
    suppressClick = false;
    if (!point || event.target.closest("input, textarea, select, [contenteditable=true]")) return;
    const edge = typeof direction === "function" ? direction(event.target) : direction;
    if (!edge || blocked() || canScroll(event.target, edge)) return;
    const rect = panel.getBoundingClientRect();
    if (point.clientX < rect.left || point.clientX > rect.right ||
        point.clientY < rect.top || point.clientY > rect.bottom) return;
    const travel = edge === "left" ? rect.right + 20 : innerHeight - rect.top + 12;
    gesture = { edge, travel, x: point.clientX, y: point.clientY, active: false, distance: 0 };
  }

  function frame({ edge }, distance) {
    return { translate: edge === "left" ? -distance + "px 0" : "0 " + distance + "px" };
  }

  function move(event, point) {
    if (!gesture) return;
    if (!point || blocked() || !event.cancelable) return reset();
    const dx = point.clientX - gesture.x;
    const dy = point.clientY - gesture.y;
    const { edge } = gesture;
    const distance = edge === "left" ? -dx : dy;
    const across = edge === "left" ? Math.abs(dy) : Math.abs(dx);
    if (!gesture.active) {
      if (Math.hypot(dx, dy) < 10) return;
      if (distance < across * 1.4) return reset();
      gesture.active = true;
      suppressClick = true;
      if (event.pointerId !== undefined) panel.setPointerCapture(event.pointerId);
    }
    event.preventDefault();
    gesture.distance = Math.min(gesture.travel, Math.max(0, distance));
    if (reducedMotion.matches) return;
    Object.assign(panel.style, frame(gesture, gesture.distance));
  }

  function reset() {
    if (gesture?.active) panel.style.removeProperty("translate");
    gesture = null;
  }

  async function finish(event) {
    if (!gesture?.active || blocked()) return reset();
    if (event.cancelable) event.preventDefault();
    const { edge, distance, travel } = gesture;
    const size = edge === "left" ? panel.clientWidth : panel.clientHeight;
    const commit = distance >= Math.min(travel / 2, 84, Math.max(44, size * 0.2));
    const end = commit ? travel : 0;
    const remaining = Math.abs(end - distance);
    const frames = [frame(gesture, distance), frame(gesture, end)];
    reset();
    if (!reducedMotion.matches && remaining > 1) {
      const duration = commit ? Math.min(270, 100 + remaining * 0.32) : 145;
      const animation = panel.animate(frames, {
        duration, easing: "cubic-bezier(.2,.55,.35,1)", fill: "both"
      });
      settling = animation;
      if (commit) panel.classList.add("swipe-closing");
      try {
        await animation.finished;
      } catch {
        return;
      } finally {
        animation.cancel();
        settling = null;
        panel.classList.remove("swipe-closing");
      }
    }
    if (commit && !blocked()) close();
  }

  panel.addEventListener("touchstart", event => {
    begin(event, event.touches.length === 1 && event.touches[0]);
  }, { passive: true });
  panel.addEventListener("touchmove", event => {
    move(event, event.touches.length === 1 && event.touches[0]);
  }, { passive: false });
  panel.addEventListener("touchend", finish, { passive: false });
  panel.addEventListener("touchcancel", reset);
  panel.addEventListener("pointerdown", event => {
    if (event.pointerType !== "touch" && event.button === 0) begin(event, event);
  });
  panel.addEventListener("pointermove", event => {
    if (event.pointerType !== "touch" && event.buttons === 1) move(event, event);
  });
  panel.addEventListener("pointerup", event => {
    if (event.pointerType !== "touch") finish(event);
  });
  panel.addEventListener("lostpointercapture", event => {
    if (event.pointerType !== "touch") reset();
  });
  panel.addEventListener("click", event => {
    if (!suppressClick || !event.detail) return;
    event.stopImmediatePropagation();
    event.preventDefault();
  }, true);
  panel.addEventListener("close", () => {
    settling?.cancel();
    reset();
  });
  window.addEventListener("blur", reset);
}

"use strict";

// Gesture behaviour informed by Vaul 1.1.2 and MUI SwipeableDrawer 7.3.4.
// Keep the native modal (including Android's back stack) alive for the whole exit.
function installDrawerMotion(panel, { bottom = false, mobileOnly = false, blocked = () => false, onSwipe } = {}) {
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const narrow = matchMedia("(max-width: 700px), (pointer: coarse)");
  const native = HTMLDialogElement.prototype;
  let down, active, motion, drag, suppressClick = false, releaseSpeed = 0;
  const travel = () => (down ? panel.offsetHeight : panel.offsetWidth) + 24;
  const transform = px => down ? "translate3d(0," + px + "px,0)" : "translate3d(" + -px + "px,0,0)";
  function offset() {
    const value = getComputedStyle(panel).transform;
    if (value === "none") return 0;
    const matrix = new DOMMatrixReadOnly(value);
    return down ? matrix.m42 : -matrix.m41;
  }
  function shade(distance, duration = 0) {
    panel.style.setProperty("--panel-duration", duration + "ms");
    panel.style.setProperty("--panel-dim", String(Math.max(0, 1 - distance / travel())));
  }
  function rest() {
    panel.style.removeProperty("transform");
    panel.style.removeProperty("--panel-duration");
    panel.style.removeProperty("--panel-dim");
    panel.classList.remove("swipe-closing");
  }
  function settle(start, closing, result) {
    motion?.interrupt();
    const end = closing ? travel() : 0;
    const remaining = Math.abs(end - start);
    const speed = releaseSpeed;
    releaseSpeed = 0;
    if (reduced.matches || !panel.animate || remaining < 1) {
      if (closing) native.close.call(panel, result);
      rest();
      return true;
    }
    const normal = Math.min(305, 135 + remaining * .34);
    const duration = speed > .45 ? Math.max(125, Math.min(normal, remaining / speed)) : normal;
    panel.classList.toggle("swipe-closing", closing);
    const animation = panel.animate([{ transform: transform(start) }, { transform: transform(end) }], {
      duration, fill: "both", easing: closing ? "cubic-bezier(.27,.36,.32,1)" : "cubic-bezier(.21,.7,.25,1)"
    });
    panel.style.removeProperty("transform");
    shade(end, duration);
    return new Promise(resolve => {
      // A backgrounded WebView can suspend the animation timeline.
      const timer = setTimeout(() => finish(true), duration + 90);
      function finish(completed) {
        if (motion?.animation !== animation) return;
        clearTimeout(timer);
        motion = null;
        if (closing && completed && panel.open) native.close.call(panel, result);
        animation.cancel();
        rest();
        resolve(completed);
      }
      motion = { animation, closing, interrupt: () => finish(false) };
      animation.finished.then(() => finish(true), () => finish(false));
    });
  }
  function open() {
    if (panel.open) {
      if (motion?.closing) {
        const start = offset();
        // A file picker can be requested from a different editor during its exit.
        // Reinsert the sheet at the top of the modal stack before reversing.
        if (mobileOnly && document.querySelectorAll("dialog[open]").length > 1) {
          native.close.call(panel);
          native.showModal.call(panel);
        }
        settle(start, false);
      }
      return;
    }
    // A settings destination uses the full screen. The same control reached
    // from a shortcut can still open as its usual draggable sheet.
    active = !panel.classList.contains("settings-page") &&
      (!mobileOnly || document.documentElement.dataset.platform === "android" || narrow.matches);
    down = typeof bottom === "function" ? bottom() : bottom;
    panel.classList.toggle("mobile-sheet", mobileOnly && active);
    panel.classList.toggle("motion-panel", active);
    // Resolve the method at call time so a late native bridge can wrap showModal.
    native.showModal.call(panel);
    if (active && !reduced.matches) {
      shade(travel());
      // Flush the initial opacity before starting the backdrop transition.
      void getComputedStyle(panel, "::backdrop").opacity;
      settle(travel(), false);
    }
  }
  function close(result) {
    if (!panel.open) return true;
    if (motion?.closing) return false;
    drag = null;
    if (!active) {
      native.close.call(panel, result);
      return true;
    }
    return settle(offset(), true, result);
  }
  panel.showModal = open;
  panel.close = close;
  panel.addEventListener("cancel", event => {
    if (!active || event.defaultPrevented) return;
    event.preventDefault();
    close();
  });
  panel.addEventListener("close", () => {
    if (panel.open) return;
    motion?.interrupt();
    drag = null;
    rest();
  });
  panel.addEventListener("click", event => {
    if (suppressClick && event.detail || motion?.closing) {
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
    if (!active || event.target !== panel || !event.detail) return;
    const r = panel.getBoundingClientRect();
    if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) close();
  }, true);

  function canScroll(node) {
    if (!down) return false;
    for (; node; node = node.parentElement) {
      if (node.scrollTop > 1 && /auto|scroll/.test(getComputedStyle(node).overflowY)) return true;
      if (node === panel) break;
    }
    return false;
  }
  function begin(event, point) {
    suppressClick = false;
    if (drag) cancel();
    if (!active || !point || blocked() || motion?.closing ||
        event.target.closest("input, textarea, select, canvas, [contenteditable]") || canScroll(event.target)) return;
    const r = panel.getBoundingClientRect();
    if (point.clientX < r.left || point.clientX > r.right || point.clientY < r.top || point.clientY > r.bottom) return;
    drag = { x: point.clientX, y: point.clientY, time: event.timeStamp, last: 0, speed: 0 };
  }
  function move(event, point) {
    if (!drag) return;
    if (!point || !event.cancelable || blocked()) return cancel();
    const dx = drag.x - point.clientX;
    const dy = point.clientY - drag.y;
    const delta = down ? dy : dx;
    if (!drag.moving) {
      if (Math.hypot(dx, dy) < 9) return;
      if (delta < Math.abs(down ? dx : dy) * 1.3) return cancel();
      drag.moving = suppressClick = true;
      drag.origin = offset();
      motion?.interrupt();
      if (event.pointerId !== undefined) panel.setPointerCapture(event.pointerId);
    }
    event.preventDefault();
    const elapsed = event.timeStamp - drag.time;
    if (elapsed > 0) {
      const speed = (delta - drag.last) / elapsed;
      drag.speed = drag.last ? drag.speed * .35 + speed * .65 : speed;
      drag.time = event.timeStamp;
      drag.last = delta;
    }
    drag.distance = Math.max(0, Math.min(travel(), drag.origin + delta));
    if (!reduced.matches) {
      panel.style.transform = transform(drag.distance);
      shade(drag.distance);
    }
  }
  function cancel() {
    if (drag?.moving) settle(drag.distance, false);
    drag = null;
  }
  function finish(event) {
    if (!drag?.moving || blocked()) return cancel();
    if (event.cancelable) event.preventDefault();
    const { distance, time, speed } = drag;
    drag = null;
    const velocity = event.timeStamp - time > 100 ? 0 : speed;
    if (velocity > -.45 && (distance >= travel() * .25 || distance > 24 && velocity > .45)) {
      releaseSpeed = velocity;
      if (onSwipe) onSwipe();
      else close();
      // Validation may reject a swipe that would save an invalid tag.
      if (!panel.open || motion?.closing) return;
      releaseSpeed = 0;
    }
    settle(distance, false);
  }
  const touch = event => event.touches.length === 1 && event.touches[0];
  panel.addEventListener("touchstart", event => begin(event, touch(event)), { passive: true });
  panel.addEventListener("touchmove", event => move(event, touch(event)), { passive: false });
  panel.addEventListener("touchend", finish, { passive: false });
  panel.addEventListener("touchcancel", cancel);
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
    if (event.pointerType !== "touch") cancel();
  });
  window.addEventListener("blur", cancel);
  return { open, close };
}

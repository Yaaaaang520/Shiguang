"use strict";

// One timer for edits, foreground refreshes and retries. The caller owns the
// in-flight promise and the Web Lock so manual sync can use the same path.
function createSyncSchedule({ run, enabled, frequent }) {
  const minute = 60000;
  const idlePeriod = 30 * minute;
  // Keep idle devices in one five-minute billing window, without a request spike.
  const offset = minute + Math.floor(Math.random() * 15000);
  let timer, running = false;
  let last = 0, activity = 0, writeAt = 0, retryAt = 0, failedAt = 0, failures = 0;

  function schedule() {
    clearTimeout(timer);
    if (running || !enabled() || !navigator.onLine || (document.hidden && !writeAt)) return;
    const now = Date.now();
    // Recover from wall clock adjustments, including a resume after sleep.
    if (last > now || retryAt > now + idlePeriod || writeAt > now + minute) {
      last = retryAt = activity = 0;
      if (writeAt) writeAt = now;
    }
    let next = retryAt || writeAt;
    if (!next) {
      const regular = last + minute;
      if (!last || frequent() || regular <= activity + 2 * minute) next = regular;
      else {
        // Use the first shared slot at least a minute after the previous check.
        next = Math.ceil((regular - offset) / idlePeriod) * idlePeriod + offset;
      }
    }
    timer = setTimeout(() => {
      if (!enabled() || !navigator.onLine || (document.hidden && !writeAt)) return;
      run(writeAt ? "write" : retryAt ? "retry" : "poll");
    }, Math.max(0, next - now));
  }

  function active() {
    const now = Date.now();
    if (document.hidden || (now >= activity && now - activity < 1000)) return;
    activity = now;
    schedule();
  }

  function resume(reconnected = false) {
    if (reconnected) retryAt = 0;
    if (document.hidden || !navigator.onLine || !enabled()) return;
    activity = Date.now();
    if (retryAt && activity - failedAt >= minute) retryAt = 0;
    if (!running && !retryAt && (reconnected || writeAt || activity - last >= 25000)) {
      run(reconnected ? "online" : writeAt ? "write" : "poll");
    } else schedule();
  }

  return {
    schedule, active, resume,
    edit(delay) {
      activity = Date.now();
      writeAt = activity + delay;
      if (retryAt && activity - failedAt >= minute) retryAt = 0;
      schedule();
    },
    begin() {
      running = true;
      clearTimeout(timer);
      writeAt = 0;
    },
    finish(result) {
      running = false;
      if (result === false) {
        // Repeated failures should not keep an otherwise idle database awake.
        const delay = Math.min(idlePeriod, 10000 * 2 ** Math.min(failures++, 8));
        failedAt = Date.now();
        retryAt = failedAt + Math.round(delay * (0.9 + Math.random() * 0.1));
      } else {
        // null means the exchange succeeded but another edit is waiting.
        if (result === true) last = Date.now();
        failures = retryAt = 0;
      }
      schedule();
    }
  };
}

export const offscreenHtml = `<!DOCTYPE html>
<html>
<head><title>Auto Reloader Offscreen</title></head>
<body>
  <!--
    This offscreen document runs sub-minute timers for the Auto Reloader
    extension. It stays alive independently of the service worker, so
    intervals shorter than 60 seconds can fire reliably.

    No UI is shown to the user. This document only exists to run
    setInterval timers and post messages back to the service worker.
  -->
  <script src="offscreen.js"></script>
</body>
</html>`;

export const offscreenJs = `
"use strict";

/**
 * Offscreen timer manager for Auto Reloader Pro.
 *
 * The Chrome service worker can be terminated after ~30 seconds of
 * inactivity.  For reload intervals under 60 seconds we cannot rely
 * on chrome.alarms (minimum period ≈ 1 minute).  Instead we run
 * standard setInterval timers here in the offscreen document, which
 * persists as long as it is open.
 *
 * Communication:
 *   background  ->  offscreen :  startTimer / stopTimer / stopAll
 *   offscreen   ->  background:  tick (tabId)
 */

var activeTimers = {};

chrome.runtime.onMessage.addListener(function (message) {
  // Only handle messages meant for the offscreen document
  if (message.target !== "offscreen") return;

  if (message.action === "startTimer") {
    var tabId      = message.tabId;
    var intervalMs = message.intervalMs;

    // Clear any existing timer for this tab
    if (activeTimers[tabId]) {
      clearInterval(activeTimers[tabId]);
    }

    // Create a new repeating timer
    activeTimers[tabId] = setInterval(function () {
      chrome.runtime.sendMessage({
        target: "background",
        action: "tick",
        tabId:  tabId
      });
    }, intervalMs);
  }

  if (message.action === "stopTimer") {
    var id = message.tabId;
    if (activeTimers[id]) {
      clearInterval(activeTimers[id]);
      delete activeTimers[id];
    }
  }

  if (message.action === "stopAll") {
    Object.keys(activeTimers).forEach(function (key) {
      clearInterval(activeTimers[key]);
    });
    activeTimers = {};
  }
});
`;

export const popupJs = `
"use strict";

/**
 * Auto Reloader Pro v3.0 — Popup Script
 *
 * Bug fix v3.0: selectedInterval is now restored from storage when
 * the popup opens, and the periodic refreshStatus() no longer resets
 * the slider value. The user's chosen interval persists correctly.
 */

var currentTabId = null;
var selectedInterval = 60;
var managedTabs = {};
var watchlist = [];
var config = {};
var currentMode = "manual";
var initialLoadDone = false;  // prevents refreshStatus from resetting slider

document.addEventListener("DOMContentLoaded", async function () {

  // ── Get current tab ──
  var queryResult = await chrome.tabs.query({ active: true, currentWindow: true });
  var tab = queryResult[0];
  if (tab) {
    currentTabId = tab.id;
    document.getElementById("currentTitle").textContent = tab.title || "Untitled";
    document.getElementById("currentUrl").textContent = tab.url || "No URL";
    if (tab.favIconUrl) {
      document.getElementById("faviconImg").src = tab.favIconUrl;
    } else {
      document.getElementById("faviconImg").style.display = "none";
      document.getElementById("currentFavicon").textContent = "🌐";
    }
  }

  // ── Mode toggle ──
  document.getElementById("modeManual").addEventListener("click", function () { setMode("manual"); });
  document.getElementById("modeAuto").addEventListener("click", function () { setMode("auto"); });

  // ── Slider ──
  var slider = document.getElementById("timerSlider");
  slider.addEventListener("input", function () {
    selectedInterval = parseInt(slider.value, 10);
    updateDisplay();
    saveSelectedInterval();
  });

  // ── Presets ──
  document.querySelectorAll(".p-btn").forEach(function (btn) {
    btn.addEventListener("click", function () {
      selectedInterval = parseInt(btn.dataset.s, 10);
      slider.value = selectedInterval;
      updateDisplay();
      saveSelectedInterval();
    });
  });

  // ── Start / Stop ──
  document.getElementById("startBtn").addEventListener("click", function () {
    if (!currentTabId) return;
    chrome.runtime.sendMessage({
      action: "startReload",
      tabId: currentTabId,
      intervalSeconds: selectedInterval
    }, function () { refreshStatus(); });
  });

  document.getElementById("stopBtn").addEventListener("click", function () {
    if (!currentTabId) return;
    chrome.runtime.sendMessage({
      action: "stopReload",
      tabId: currentTabId
    }, function () { refreshStatus(); });
  });

  document.getElementById("stopAllBtn").addEventListener("click", function () {
    chrome.runtime.sendMessage({ action: "stopAll" }, function () { refreshStatus(); });
  });

  // ── Watchlist add ──
  document.getElementById("addWatchBtn").addEventListener("click", function () {
    var label   = document.getElementById("addLabel").value.trim();
    var pattern = document.getElementById("addPattern").value.trim();
    var intVal  = parseInt(document.getElementById("addInterval").value, 10) || 45;
    if (!pattern) return;

    watchlist.push({
      pattern: pattern,
      label: label || pattern,
      intervalSeconds: Math.max(5, Math.min(900, intVal)),
      enabled: true
    });

    chrome.runtime.sendMessage({ action: "saveWatchlist", watchlist: watchlist }, function () {
      document.getElementById("addLabel").value = "";
      document.getElementById("addPattern").value = "";
      document.getElementById("addInterval").value = "45";
      refreshStatus();
    });
  });

  // ── Initial load: restore slider from storage, then fetch status ──
  await restoreSelectedInterval();
  await refreshStatus();
  initialLoadDone = true;

  // Periodic refresh (does NOT touch slider after initial load)
  setInterval(refreshStatus, 2500);
});


/* ------------------------------------------------------------------ */
/*  Persist / restore the user's selected interval                     */
/* ------------------------------------------------------------------ */

function saveSelectedInterval() {
  chrome.storage.local.set({ _popupSelectedInterval: selectedInterval });
}

async function restoreSelectedInterval() {
  return new Promise(function (resolve) {
    chrome.storage.local.get(["_popupSelectedInterval"], function (result) {
      if (result._popupSelectedInterval && result._popupSelectedInterval >= 5) {
        selectedInterval = result._popupSelectedInterval;
      }

      // Also check: if the current tab is already being reloaded, use its interval
      chrome.runtime.sendMessage({ action: "getStatus" }, function (res) {
        if (res && res.tabs && currentTabId && res.tabs[currentTabId]) {
          var tabData = res.tabs[currentTabId];
          if (tabData.isActive && tabData.intervalSeconds) {
            selectedInterval = tabData.intervalSeconds;
          }
        }

        // Restore mode from config
        if (res && res.config) {
          config = res.config;
          if (config.autoDetectEnabled) {
            setMode("auto");
          }
        }

        // Apply to slider and display
        var slider = document.getElementById("timerSlider");
        slider.value = selectedInterval;
        updateDisplay();
        resolve();
      });
    });
  });
}


/* ------------------------------------------------------------------ */
/*  Mode switching                                                     */
/* ------------------------------------------------------------------ */

function setMode(mode) {
  currentMode = mode;
  document.getElementById("modeManual").classList.toggle("active", mode === "manual");
  document.getElementById("modeAuto").classList.toggle("active", mode === "auto");
  document.getElementById("manualSection").style.display = mode === "manual" ? "block" : "none";
  document.getElementById("watchSection").style.display  = mode === "auto"   ? "block" : "none";

  if (mode === "auto") {
    document.getElementById("modeHint").innerHTML =
      '🎯 <strong>Auto-Detect ON</strong> — The extension scans all tabs and auto-reloads any that match your watchlist.';
  } else {
    document.getElementById("modeHint").innerHTML =
      '📌 Reload <strong>only the current tab</strong>. Set the timer and hit Start.';
  }

  config.autoDetectEnabled = (mode === "auto");
  chrome.runtime.sendMessage({ action: "saveConfig", config: config });
}


/* ------------------------------------------------------------------ */
/*  Display helpers                                                    */
/* ------------------------------------------------------------------ */

function fmt(s) {
  if (s < 60) return s + "s";
  var m = Math.floor(s / 60);
  var r = s % 60;
  return r === 0 ? m + "m" : m + "m " + r + "s";
}

function ago(ts) {
  if (!ts) return "Never";
  var d = Math.floor((Date.now() - ts) / 1000);
  if (d < 5) return "Just now";
  if (d < 60) return d + "s ago";
  if (d < 3600) return Math.floor(d / 60) + "m ago";
  return Math.floor(d / 3600) + "h ago";
}

function esc(s) {
  var el = document.createElement("div");
  el.textContent = s;
  return el.innerHTML;
}

function updateDisplay() {
  document.getElementById("timerDisplay").textContent = fmt(selectedInterval);
  document.querySelectorAll(".p-btn").forEach(function (b) {
    b.classList.toggle("sel", parseInt(b.dataset.s, 10) === selectedInterval);
  });
}


/* ------------------------------------------------------------------ */
/*  Refresh status (called every 2.5s)                                 */
/* ------------------------------------------------------------------ */

async function refreshStatus() {
  chrome.runtime.sendMessage({ action: "getStatus" }, function (res) {
    if (!res) return;
    managedTabs = res.tabs || {};
    watchlist   = res.watchlist || [];
    config      = res.config || {};

    // Restore mode from config (only on first load or mode mismatch)
    if (config.autoDetectEnabled && currentMode !== "auto") setMode("auto");
    else if (!config.autoDetectEnabled && currentMode !== "manual") setMode("manual");

    // If the current tab is actively reloading and this is a periodic refresh,
    // sync the slider to the active interval (but don't override mid-drag)
    if (initialLoadDone && currentTabId && managedTabs[currentTabId]) {
      var activeData = managedTabs[currentTabId];
      if (activeData.isActive && activeData.intervalSeconds) {
        // Only sync if the user hasn't manually changed the slider
        // (we compare what's stored vs what the slider shows)
        var sliderEl = document.getElementById("timerSlider");
        var sliderVal = parseInt(sliderEl.value, 10);
        if (sliderVal === selectedInterval) {
          // Slider hasn't been touched — safe to sync from active tab
          selectedInterval = activeData.intervalSeconds;
          sliderEl.value = selectedInterval;
          updateDisplay();
        }
      }
    }

    // Current tab badge
    var cur = managedTabs[currentTabId];
    var badge    = document.getElementById("currentBadge");
    var startBtn = document.getElementById("startBtn");
    var stopBtn  = document.getElementById("stopBtn");

    if (cur && cur.isActive) {
      badge.textContent = cur.autoDetected ? "🎯 Auto" : "● Active";
      badge.className   = cur.autoDetected ? "badge b-auto" : "badge b-on";
      startBtn.style.display = "none";
      stopBtn.style.display  = "flex";
    } else {
      badge.textContent = "Off";
      badge.className   = "badge b-off";
      startBtn.style.display = "flex";
      stopBtn.style.display  = "none";
    }

    // Stats
    var ids = Object.keys(managedTabs);
    var activeCount = ids.filter(function (id) { return managedTabs[id].isActive; }).length;
    var totalReloads = ids.reduce(function (sum, id) { return sum + (managedTabs[id].reloadCount || 0); }, 0);

    document.getElementById("activeCount").textContent  = activeCount;
    document.getElementById("totalReloads").textContent = totalReloads;
    document.getElementById("managedCount").textContent = ids.length;
    document.getElementById("stopAllBar").style.display = activeCount > 0 ? "block" : "none";

    renderManaged();
    renderWatchlist();
  });
}


/* ------------------------------------------------------------------ */
/*  Render managed tabs                                                */
/* ------------------------------------------------------------------ */

async function renderManaged() {
  var container = document.getElementById("managedList");
  var ids = Object.keys(managedTabs);

  if (ids.length === 0) {
    container.innerHTML = '<div class="empty"><div class="ei">🔄</div>No active tabs yet</div>';
    return;
  }

  var html = "";
  for (var id of ids) {
    var d = managedTabs[id];
    var title = "Tab #" + id;
    try {
      var t = await chrome.tabs.get(parseInt(id, 10));
      title = t.title || title;
    } catch (e) {
      title = "Closed";
    }

    var dotCls    = d.isActive ? "dot dot-on" : "dot dot-off";
    var toggleCls = d.isActive ? "on" : "";
    var toggleIco = d.isActive ? "⏸" : "▶";
    var autoBadge = d.autoDetected ? ' <span style="color:#2563eb;font-size:7px">🎯</span>' : "";

    html +=
      '<div class="m-item">' +
        '<div class="' + dotCls + '"></div>' +
        '<div class="m-info">' +
          '<div class="n">' + esc(title) + autoBadge + '</div>' +
          '<div class="meta">' +
            "<span>" + fmt(d.intervalSeconds) + "</span>" +
            "<span>🔄" + (d.reloadCount || 0) + "</span>" +
            "<span>" + ago(d.lastReloaded) + "</span>" +
          "</div>" +
        "</div>" +
        '<div class="m-acts">' +
          '<button class="ib ' + toggleCls + '" data-a="t" data-id="' + id + '" data-int="' + d.intervalSeconds + '" data-on="' + d.isActive + '">' + toggleIco + "</button>" +
          '<button class="ib dng" data-a="r" data-id="' + id + '">🗑</button>' +
        "</div>" +
      "</div>";
  }
  container.innerHTML = html;

  container.querySelectorAll('[data-a="t"]').forEach(function (btn) {
    btn.addEventListener("click", function () {
      var tid = parseInt(btn.dataset.id, 10);
      if (btn.dataset.on === "true") {
        chrome.runtime.sendMessage({ action: "stopReload", tabId: tid }, function () { refreshStatus(); });
      } else {
        var intv = parseInt(btn.dataset.int, 10) || 60;
        chrome.runtime.sendMessage({ action: "startReload", tabId: tid, intervalSeconds: intv }, function () { refreshStatus(); });
      }
    });
  });

  container.querySelectorAll('[data-a="r"]').forEach(function (btn) {
    btn.addEventListener("click", function () {
      chrome.runtime.sendMessage({ action: "removeTab", tabId: parseInt(btn.dataset.id, 10) }, function () { refreshStatus(); });
    });
  });
}


/* ------------------------------------------------------------------ */
/*  Render watchlist                                                   */
/* ------------------------------------------------------------------ */

function renderWatchlist() {
  var container = document.getElementById("watchlistContainer");

  if (watchlist.length === 0) {
    container.innerHTML = '<div class="empty"><div class="ei">🎯</div>Add sites below to auto-detect</div>';
    return;
  }

  var html = "";
  watchlist.forEach(function (entry, idx) {
    var toggleCls = entry.enabled !== false ? "toggle on" : "toggle";
    html +=
      '<div class="w-item">' +
        '<div class="w-info">' +
          '<div class="wl">' + esc(entry.label) + "</div>" +
          '<div class="wp">' + esc(entry.pattern) + "</div>" +
          '<div class="wi">Every ' + fmt(entry.intervalSeconds || 45) + "</div>" +
        "</div>" +
        '<button class="' + toggleCls + '" data-wi="' + idx + '"></button>' +
        '<button class="ib dng" data-wr="' + idx + '" style="font-size:9px">🗑</button>' +
      "</div>";
  });
  container.innerHTML = html;

  container.querySelectorAll("[data-wi]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      var i = parseInt(btn.dataset.wi, 10);
      watchlist[i].enabled = !watchlist[i].enabled;
      chrome.runtime.sendMessage({ action: "saveWatchlist", watchlist: watchlist }, function () { refreshStatus(); });
    });
  });

  container.querySelectorAll("[data-wr]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      watchlist.splice(parseInt(btn.dataset.wr, 10), 1);
      chrome.runtime.sendMessage({ action: "saveWatchlist", watchlist: watchlist }, function () { refreshStatus(); });
    });
  });
}
`;

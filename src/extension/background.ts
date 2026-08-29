export const backgroundJs = `
"use strict";

/**
 * Auto Reloader Pro v3.0 — Background Service Worker
 *
 * Timer strategy (cross-browser compatible):
 *   >= 60s  →  chrome.alarms  (works on all Chromium + Firefox MV3)
 *   < 60s   →  chrome.offscreen + setInterval  (Chrome 109+)
 *             fallback: setInterval + keepAlive ping  (Edge, Brave, Opera, Firefox)
 *
 * Permissions:
 *   alarms   – periodic reloads >= 60s
 *   storage  – persist settings, watchlist, config
 *   tabs     – read tab info, call tabs.reload()
 *   offscreen (optional) – sub-minute timers on Chrome 109+
 */

var TABS_KEY   = "autoReloaderTabs";
var WATCH_KEY  = "autoReloaderWatchlist";
var CONFIG_KEY = "autoReloaderConfig";
var ALARM_PREFIX = "reload_";

/* ------------------------------------------------------------------ */
/*  Feature detection                                                  */
/* ------------------------------------------------------------------ */

var hasOffscreen = typeof chrome !== "undefined"
  && typeof chrome.offscreen !== "undefined"
  && typeof chrome.offscreen.createDocument === "function";

var hasGetContexts = typeof chrome !== "undefined"
  && typeof chrome.runtime !== "undefined"
  && typeof chrome.runtime.getContexts === "function";


/* ------------------------------------------------------------------ */
/*  Offscreen document (Chrome 109+ only)                              */
/* ------------------------------------------------------------------ */

var offscreenCreating = null;

async function ensureOffscreen() {
  if (!hasOffscreen) return false;

  try {
    if (hasGetContexts) {
      var contexts = await chrome.runtime.getContexts({
        contextTypes: ["OFFSCREEN_DOCUMENT"],
        documentUrls: [chrome.runtime.getURL("offscreen.html")]
      });
      if (contexts.length > 0) return true;
    }

    if (offscreenCreating) {
      await offscreenCreating;
      return true;
    }

    offscreenCreating = chrome.offscreen.createDocument({
      url: "offscreen.html",
      reasons: ["WORKERS"],
      justification: "Run sub-minute reload timers reliably"
    });
    await offscreenCreating;
    offscreenCreating = null;
    return true;
  } catch (err) {
    offscreenCreating = null;
    return false;
  }
}


/* ------------------------------------------------------------------ */
/*  Fallback: in-memory timers + keepAlive for non-offscreen browsers  */
/* ------------------------------------------------------------------ */

var fallbackTimers = {};
var keepAliveInterval = null;

function startKeepAlive() {
  if (keepAliveInterval) return;
  keepAliveInterval = setInterval(function () {
    // Calling any chrome API resets the 30-second idle termination timer
    chrome.runtime.getPlatformInfo(function () {});
  }, 25000);
}

function stopKeepAliveIfIdle() {
  if (Object.keys(fallbackTimers).length === 0 && keepAliveInterval) {
    clearInterval(keepAliveInterval);
    keepAliveInterval = null;
  }
}


/* ------------------------------------------------------------------ */
/*  URL matching                                                       */
/* ------------------------------------------------------------------ */

function extractDomain(url) {
  try {
    return new URL(url).hostname.replace(/^www\\./, "");
  } catch (err) {
    return "";
  }
}

function doesUrlMatch(tabUrl, pattern) {
  if (!tabUrl || !pattern) return false;
  var p = pattern.trim().toLowerCase();
  var u = tabUrl.toLowerCase();
  var domain = extractDomain(u);
  var pDomain = extractDomain(p.includes("://") ? p : "https://" + p);
  if (domain && pDomain && domain === pDomain) return true;
  if (domain && domain.includes(p)) return true;
  return false;
}


/* ------------------------------------------------------------------ */
/*  Start / Stop reload                                                */
/* ------------------------------------------------------------------ */

async function startReloadForTab(tabId, intervalSeconds) {
  await stopReloadForTab(tabId);

  if (intervalSeconds >= 60) {
    // Use alarms for >= 60s — works everywhere
    await chrome.alarms.create(ALARM_PREFIX + tabId, {
      periodInMinutes: intervalSeconds / 60
    });
    return;
  }

  // Sub-minute: try offscreen first
  var offscreenReady = await ensureOffscreen();

  if (offscreenReady) {
    chrome.runtime.sendMessage({
      target: "offscreen",
      action: "startTimer",
      tabId:  tabId,
      intervalMs: intervalSeconds * 1000
    });
  } else {
    // Fallback: in-memory setInterval + keepAlive
    startKeepAlive();
    fallbackTimers[tabId] = setInterval(function () {
      performReload(tabId);
    }, intervalSeconds * 1000);
  }
}

async function stopReloadForTab(tabId) {
  await chrome.alarms.clear(ALARM_PREFIX + tabId);

  // Stop offscreen timer
  try {
    chrome.runtime.sendMessage({
      target: "offscreen",
      action: "stopTimer",
      tabId:  tabId
    });
  } catch (err) { /* no offscreen */ }

  // Stop fallback timer
  if (fallbackTimers[tabId]) {
    clearInterval(fallbackTimers[tabId]);
    delete fallbackTimers[tabId];
    stopKeepAliveIfIdle();
  }
}


/* ------------------------------------------------------------------ */
/*  Perform reload                                                     */
/* ------------------------------------------------------------------ */

async function performReload(tabId) {
  try {
    var tab = await chrome.tabs.get(tabId);
    if (!tab) throw new Error("gone");
    await chrome.tabs.reload(tabId);

    var result = await chrome.storage.local.get(TABS_KEY);
    var tabs = result[TABS_KEY] || {};
    if (tabs[tabId]) {
      tabs[tabId].reloadCount  = (tabs[tabId].reloadCount || 0) + 1;
      tabs[tabId].lastReloaded = Date.now();
      await chrome.storage.local.set({ [TABS_KEY]: tabs });
    }
  } catch (err) {
    await stopReloadForTab(tabId);
    var r = await chrome.storage.local.get(TABS_KEY);
    var t = r[TABS_KEY] || {};
    delete t[tabId];
    await chrome.storage.local.set({ [TABS_KEY]: t });
  }
}


/* ------------------------------------------------------------------ */
/*  Alarm listener (>= 60s intervals)                                  */
/* ------------------------------------------------------------------ */

chrome.alarms.onAlarm.addListener(function (alarm) {
  if (!alarm.name.startsWith(ALARM_PREFIX)) return;
  var tabId = parseInt(alarm.name.slice(ALARM_PREFIX.length), 10);
  if (!isNaN(tabId)) performReload(tabId);
});


/* ------------------------------------------------------------------ */
/*  Message handler                                                    */
/* ------------------------------------------------------------------ */

chrome.runtime.onMessage.addListener(function (message, sender, sendResponse) {

  // Offscreen tick
  if (message.target === "background" && message.action === "tick") {
    performReload(message.tabId);
    return;
  }

  if (message.action === "startReload") {
    chrome.storage.local.get(TABS_KEY, function (result) {
      var tabs = result[TABS_KEY] || {};
      var existing = tabs[message.tabId] || {};
      tabs[message.tabId] = {
        intervalSeconds: message.intervalSeconds,
        isActive:        true,
        reloadCount:     existing.reloadCount || 0,
        lastReloaded:    Date.now(),
        startedAt:       Date.now(),
        autoDetected:    false,
        matchedPattern:  null
      };
      chrome.storage.local.set({ [TABS_KEY]: tabs }, function () {
        startReloadForTab(message.tabId, message.intervalSeconds);
        sendResponse({ success: true });
      });
    });
    return true;
  }

  if (message.action === "stopReload") {
    stopReloadForTab(message.tabId);
    chrome.storage.local.get(TABS_KEY, function (result) {
      var tabs = result[TABS_KEY] || {};
      if (tabs[message.tabId]) tabs[message.tabId].isActive = false;
      chrome.storage.local.set({ [TABS_KEY]: tabs }, function () {
        sendResponse({ success: true });
      });
    });
    return true;
  }

  if (message.action === "removeTab") {
    stopReloadForTab(message.tabId);
    chrome.storage.local.get(TABS_KEY, function (result) {
      var tabs = result[TABS_KEY] || {};
      delete tabs[message.tabId];
      chrome.storage.local.set({ [TABS_KEY]: tabs }, function () {
        sendResponse({ success: true });
      });
    });
    return true;
  }

  if (message.action === "stopAll") {
    chrome.alarms.clearAll();
    try { chrome.runtime.sendMessage({ target: "offscreen", action: "stopAll" }); } catch (e) {}
    Object.keys(fallbackTimers).forEach(function (id) {
      clearInterval(fallbackTimers[id]);
      delete fallbackTimers[id];
    });
    stopKeepAliveIfIdle();

    chrome.storage.local.get(TABS_KEY, function (result) {
      var tabs = result[TABS_KEY] || {};
      Object.keys(tabs).forEach(function (id) { tabs[id].isActive = false; });
      chrome.storage.local.set({ [TABS_KEY]: tabs }, function () {
        sendResponse({ success: true });
      });
    });
    return true;
  }

  if (message.action === "getStatus") {
    chrome.storage.local.get([TABS_KEY, WATCH_KEY, CONFIG_KEY], function (result) {
      sendResponse({
        tabs:      result[TABS_KEY]   || {},
        watchlist: result[WATCH_KEY]  || [],
        config:    result[CONFIG_KEY] || {}
      });
    });
    return true;
  }

  if (message.action === "saveWatchlist") {
    chrome.storage.local.set({ [WATCH_KEY]: message.watchlist }, function () {
      sendResponse({ success: true });
    });
    return true;
  }

  if (message.action === "saveConfig") {
    chrome.storage.local.set({ [CONFIG_KEY]: message.config }, function () {
      sendResponse({ success: true });
    });
    return true;
  }
});


/* ------------------------------------------------------------------ */
/*  Tab closed cleanup                                                 */
/* ------------------------------------------------------------------ */

chrome.tabs.onRemoved.addListener(function (tabId) {
  stopReloadForTab(tabId);
  chrome.storage.local.get(TABS_KEY, function (result) {
    var tabs = result[TABS_KEY] || {};
    if (tabs[tabId]) {
      delete tabs[tabId];
      chrome.storage.local.set({ [TABS_KEY]: tabs });
    }
  });
});


/* ------------------------------------------------------------------ */
/*  Auto-Detect on tab load                                            */
/* ------------------------------------------------------------------ */

chrome.tabs.onUpdated.addListener(function (tabId, changeInfo, tab) {
  if (changeInfo.status !== "complete" || !tab.url) return;

  chrome.storage.local.get([CONFIG_KEY, WATCH_KEY, TABS_KEY], function (result) {
    var config    = result[CONFIG_KEY]  || {};
    var watchlist = result[WATCH_KEY]   || [];
    var tabs      = result[TABS_KEY]    || {};

    if (!config.autoDetectEnabled) return;
    if (watchlist.length === 0) return;
    if (tabs[tabId] && tabs[tabId].isActive) return;

    var matched = null;
    for (var i = 0; i < watchlist.length; i++) {
      if (watchlist[i].enabled !== false && doesUrlMatch(tab.url, watchlist[i].pattern)) {
        matched = watchlist[i];
        break;
      }
    }
    if (!matched) return;

    var interval = matched.intervalSeconds || 45;
    tabs[tabId] = {
      intervalSeconds: interval,
      isActive:        true,
      reloadCount:     0,
      lastReloaded:    Date.now(),
      startedAt:       Date.now(),
      autoDetected:    true,
      matchedPattern:  matched.pattern
    };

    chrome.storage.local.set({ [TABS_KEY]: tabs }, function () {
      startReloadForTab(tabId, interval);
    });
  });
});


/* ------------------------------------------------------------------ */
/*  Restore on startup / install                                       */
/* ------------------------------------------------------------------ */

async function restoreActiveReloads() {
  var result = await chrome.storage.local.get(TABS_KEY);
  var tabs = result[TABS_KEY] || {};
  var changed = false;

  for (var tabId of Object.keys(tabs)) {
    if (!tabs[tabId].isActive) continue;
    try {
      await chrome.tabs.get(parseInt(tabId, 10));
      await startReloadForTab(parseInt(tabId, 10), tabs[tabId].intervalSeconds);
    } catch (err) {
      delete tabs[tabId];
      changed = true;
    }
  }
  if (changed) await chrome.storage.local.set({ [TABS_KEY]: tabs });
}

chrome.runtime.onStartup.addListener(restoreActiveReloads);

chrome.runtime.onInstalled.addListener(async function (details) {
  if (details.reason === "install") {
    var wResult = await chrome.storage.local.get(WATCH_KEY);
    if (!wResult[WATCH_KEY] || wResult[WATCH_KEY].length === 0) {
      await chrome.storage.local.set({
        [WATCH_KEY]: [
          { pattern: "mail.google.com",    label: "Gmail",      intervalSeconds: 45, enabled: false },
          { pattern: "outlook.office.com", label: "Outlook",    intervalSeconds: 45, enabled: false },
          { pattern: "office.com",         label: "Office 365", intervalSeconds: 45, enabled: false }
        ]
      });
    }
    var cResult = await chrome.storage.local.get(CONFIG_KEY);
    if (!cResult[CONFIG_KEY]) {
      await chrome.storage.local.set({ [CONFIG_KEY]: { autoDetectEnabled: false } });
    }
  }
  restoreActiveReloads();
});
`;

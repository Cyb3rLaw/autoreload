export const backgroundJs = `
"use strict";

/**
 * Auto Reloader Pro — Background Service Worker
 * Version: 2.2.0
 *
 * This service worker manages tab reloading through two mechanisms:
 *   - chrome.alarms API for intervals >= 60 seconds
 *   - Offscreen document with setInterval for intervals < 60 seconds
 *
 * Two operating modes:
 *   - Manual:      User picks a tab and starts reloading it
 *   - Auto-Detect: Background scans tab URLs against a stored watchlist
 *
 * Permissions used:
 *   alarms   — schedule periodic tab reloads (>= 60s intervals)
 *   storage  — persist tab configs, watchlist, and user preferences
 *   tabs     — read tab URLs for watchlist matching, call tabs.reload()
 *   offscreen— create an offscreen document for sub-minute timers
 */


/* ------------------------------------------------------------------ */
/*  Constants                                                         */
/* ------------------------------------------------------------------ */

var TABS_KEY   = "autoReloaderTabs";
var WATCH_KEY  = "autoReloaderWatchlist";
var CONFIG_KEY = "autoReloaderConfig";

var ALARM_PREFIX = "reload_";


/* ------------------------------------------------------------------ */
/*  Offscreen document management (for sub-minute timers)             */
/* ------------------------------------------------------------------ */

var offscreenCreating = null;

async function ensureOffscreenDocument() {
  var existingContexts = await chrome.runtime.getContexts({
    contextTypes: ["OFFSCREEN_DOCUMENT"],
    documentUrls: [chrome.runtime.getURL("offscreen.html")]
  });

  if (existingContexts.length > 0) {
    return; // Already exists
  }

  if (offscreenCreating) {
    await offscreenCreating;
    return;
  }

  offscreenCreating = chrome.offscreen.createDocument({
    url: "offscreen.html",
    reasons: ["WORKERS"],
    justification: "Run sub-minute reload timers that survive service worker idle termination"
  });

  await offscreenCreating;
  offscreenCreating = null;
}


/* ------------------------------------------------------------------ */
/*  URL matching helper                                               */
/* ------------------------------------------------------------------ */

function extractDomain(url) {
  try {
    return new URL(url).hostname.replace(/^www\\./, "");
  } catch (err) {
    return "";
  }
}

function doesUrlMatchPattern(tabUrl, pattern) {
  if (!tabUrl || !pattern) return false;

  var normalizedPattern = pattern.trim().toLowerCase();
  var normalizedUrl     = tabUrl.toLowerCase();
  var tabDomain         = extractDomain(normalizedUrl);

  // Build a domain from the pattern (add protocol if missing)
  var patternWithProto = normalizedPattern.includes("://")
    ? normalizedPattern
    : "https://" + normalizedPattern;
  var patternDomain = extractDomain(patternWithProto);

  // Exact domain match
  if (tabDomain && patternDomain && tabDomain === patternDomain) {
    return true;
  }

  // Subdomain / partial match
  if (tabDomain && tabDomain.includes(normalizedPattern)) {
    return true;
  }

  return false;
}


/* ------------------------------------------------------------------ */
/*  Start / Stop reload for a given tab                               */
/* ------------------------------------------------------------------ */

async function startReloadForTab(tabId, intervalSeconds) {
  // Always clean up first
  await stopReloadForTab(tabId);

  if (intervalSeconds >= 60) {
    // Use chrome.alarms — reliable for >= 1 minute
    var alarmName = ALARM_PREFIX + tabId;
    await chrome.alarms.create(alarmName, {
      periodInMinutes: intervalSeconds / 60
    });
  } else {
    // Use offscreen document for sub-minute intervals
    await ensureOffscreenDocument();
    chrome.runtime.sendMessage({
      target: "offscreen",
      action: "startTimer",
      tabId:  tabId,
      intervalMs: intervalSeconds * 1000
    });
  }
}

async function stopReloadForTab(tabId) {
  // Clear alarm (safe to call even if none exists)
  await chrome.alarms.clear(ALARM_PREFIX + tabId);

  // Tell offscreen doc to stop its timer (if running)
  try {
    chrome.runtime.sendMessage({
      target: "offscreen",
      action: "stopTimer",
      tabId:  tabId
    });
  } catch (err) {
    // Offscreen doc may not exist — that is fine
  }
}


/* ------------------------------------------------------------------ */
/*  Perform the actual reload + update storage                        */
/* ------------------------------------------------------------------ */

async function performReload(tabId) {
  try {
    var tab = await chrome.tabs.get(tabId);
    if (!tab) throw new Error("Tab not found");

    await chrome.tabs.reload(tabId);

    var result = await chrome.storage.local.get(TABS_KEY);
    var tabs   = result[TABS_KEY] || {};

    if (tabs[tabId]) {
      tabs[tabId].reloadCount  = (tabs[tabId].reloadCount || 0) + 1;
      tabs[tabId].lastReloaded = Date.now();
      await chrome.storage.local.set({ [TABS_KEY]: tabs });
    }
  } catch (err) {
    // Tab was closed or otherwise unavailable — clean up
    await stopReloadForTab(tabId);

    var result2 = await chrome.storage.local.get(TABS_KEY);
    var tabs2   = result2[TABS_KEY] || {};
    delete tabs2[tabId];
    await chrome.storage.local.set({ [TABS_KEY]: tabs2 });
  }
}


/* ------------------------------------------------------------------ */
/*  Alarm listener — handles intervals >= 60 seconds                  */
/* ------------------------------------------------------------------ */

chrome.alarms.onAlarm.addListener(function (alarm) {
  if (!alarm.name.startsWith(ALARM_PREFIX)) return;

  var tabId = parseInt(alarm.name.slice(ALARM_PREFIX.length), 10);
  if (isNaN(tabId)) return;

  performReload(tabId);
});


/* ------------------------------------------------------------------ */
/*  Listen for tick messages from offscreen document                  */
/* ------------------------------------------------------------------ */

chrome.runtime.onMessage.addListener(function (message, sender, sendResponse) {

  // Offscreen doc fires "tick" when a sub-minute timer elapses
  if (message.target === "background" && message.action === "tick") {
    performReload(message.tabId);
    return;
  }

  /* -------------------------------------------------------------- */
  /*  Messages from the popup                                       */
  /* -------------------------------------------------------------- */

  if (message.action === "startReload") {
    var tabId   = message.tabId;
    var seconds = message.intervalSeconds;

    chrome.storage.local.get(TABS_KEY, function (result) {
      var tabs = result[TABS_KEY] || {};
      var existing = tabs[tabId] || {};

      tabs[tabId] = {
        intervalSeconds: seconds,
        isActive:        true,
        reloadCount:     existing.reloadCount || 0,
        lastReloaded:    Date.now(),
        startedAt:       Date.now(),
        autoDetected:    false,
        matchedPattern:  null
      };

      chrome.storage.local.set({ [TABS_KEY]: tabs }, function () {
        startReloadForTab(tabId, seconds);
        sendResponse({ success: true });
      });
    });
    return true; // async response
  }

  if (message.action === "stopReload") {
    var stopId = message.tabId;
    stopReloadForTab(stopId);

    chrome.storage.local.get(TABS_KEY, function (result) {
      var tabs = result[TABS_KEY] || {};
      if (tabs[stopId]) {
        tabs[stopId].isActive = false;
      }
      chrome.storage.local.set({ [TABS_KEY]: tabs }, function () {
        sendResponse({ success: true });
      });
    });
    return true;
  }

  if (message.action === "removeTab") {
    var removeId = message.tabId;
    stopReloadForTab(removeId);

    chrome.storage.local.get(TABS_KEY, function (result) {
      var tabs = result[TABS_KEY] || {};
      delete tabs[removeId];
      chrome.storage.local.set({ [TABS_KEY]: tabs }, function () {
        sendResponse({ success: true });
      });
    });
    return true;
  }

  if (message.action === "stopAll") {
    chrome.alarms.clearAll();

    // Tell offscreen to stop all timers
    try {
      chrome.runtime.sendMessage({
        target: "offscreen",
        action: "stopAll"
      });
    } catch (err) { /* offscreen may not exist */ }

    chrome.storage.local.get(TABS_KEY, function (result) {
      var tabs = result[TABS_KEY] || {};
      Object.keys(tabs).forEach(function (id) {
        tabs[id].isActive = false;
      });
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
/*  Tab cleanup: remove data when a tab is closed                     */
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
/*  Auto-Detect: watch for tab loads that match the watchlist          */
/* ------------------------------------------------------------------ */

chrome.tabs.onUpdated.addListener(function (tabId, changeInfo, tab) {
  if (changeInfo.status !== "complete" || !tab.url) return;

  chrome.storage.local.get([CONFIG_KEY, WATCH_KEY, TABS_KEY], function (result) {
    var config    = result[CONFIG_KEY]  || {};
    var watchlist = result[WATCH_KEY]   || [];
    var tabs      = result[TABS_KEY]    || {};

    // Only auto-detect when the user has enabled it
    if (!config.autoDetectEnabled) return;
    if (watchlist.length === 0) return;

    // Skip if this tab is already actively reloading
    if (tabs[tabId] && tabs[tabId].isActive) return;

    // Find a matching watchlist entry
    var matched = null;
    for (var i = 0; i < watchlist.length; i++) {
      if (watchlist[i].enabled !== false && doesUrlMatchPattern(tab.url, watchlist[i].pattern)) {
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
/*  Restore active reloads when the service worker restarts           */
/* ------------------------------------------------------------------ */

async function restoreActiveReloads() {
  var result = await chrome.storage.local.get(TABS_KEY);
  var tabs   = result[TABS_KEY] || {};
  var changed = false;

  for (var tabId of Object.keys(tabs)) {
    if (!tabs[tabId].isActive) continue;

    try {
      await chrome.tabs.get(parseInt(tabId, 10));
      await startReloadForTab(parseInt(tabId, 10), tabs[tabId].intervalSeconds);
    } catch (err) {
      // Tab no longer exists
      delete tabs[tabId];
      changed = true;
    }
  }

  if (changed) {
    await chrome.storage.local.set({ [TABS_KEY]: tabs });
  }
}

chrome.runtime.onStartup.addListener(restoreActiveReloads);


/* ------------------------------------------------------------------ */
/*  First install: seed default watchlist and config                   */
/* ------------------------------------------------------------------ */

chrome.runtime.onInstalled.addListener(async function (details) {
  // Only seed data on first install, not on updates
  if (details.reason === "install") {
    var watchResult = await chrome.storage.local.get(WATCH_KEY);

    if (!watchResult[WATCH_KEY] || watchResult[WATCH_KEY].length === 0) {
      await chrome.storage.local.set({
        [WATCH_KEY]: [
          { pattern: "mail.google.com",       label: "Gmail",      intervalSeconds: 45, enabled: false },
          { pattern: "outlook.office.com",    label: "Outlook",    intervalSeconds: 45, enabled: false },
          { pattern: "office.com",            label: "Office 365", intervalSeconds: 45, enabled: false }
        ]
      });
    }

    var configResult = await chrome.storage.local.get(CONFIG_KEY);
    if (!configResult[CONFIG_KEY]) {
      await chrome.storage.local.set({
        [CONFIG_KEY]: { autoDetectEnabled: false }
      });
    }
  }

  // Restore any active reloads (handles extension update restarts)
  restoreActiveReloads();
});
`;

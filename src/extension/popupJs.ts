export const popupJs = `
// ================================================
// Auto Reloader Pro v2.1 — Popup Script
// ================================================

var currentTabId = null;
var selectedInterval = 60;
var managedTabs = {};
var watchlist = [];
var config = {};
var currentMode = 'manual'; // 'manual' or 'auto'

document.addEventListener('DOMContentLoaded', async function() {

  // ── Get current tab ──
  var tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  var tab = tabs[0];
  if (tab) {
    currentTabId = tab.id;
    document.getElementById('currentTitle').textContent = tab.title || 'Untitled';
    document.getElementById('currentUrl').textContent = tab.url || 'No URL';
    if (tab.favIconUrl) {
      document.getElementById('faviconImg').src = tab.favIconUrl;
    } else {
      document.getElementById('faviconImg').style.display = 'none';
      document.getElementById('currentFavicon').textContent = '🌐';
    }
  }

  // ── Mode toggle ──
  document.getElementById('modeManual').addEventListener('click', function() { setMode('manual'); });
  document.getElementById('modeAuto').addEventListener('click', function() { setMode('auto'); });

  // ── Slider ──
  var slider = document.getElementById('timerSlider');
  slider.addEventListener('input', function() {
    selectedInterval = parseInt(slider.value, 10);
    updateDisplay();
  });

  // ── Presets ──
  document.querySelectorAll('.p-btn').forEach(function(btn) {
    btn.addEventListener('click', function() {
      selectedInterval = parseInt(btn.dataset.s, 10);
      slider.value = selectedInterval;
      updateDisplay();
    });
  });

  // ── Start / Stop ──
  document.getElementById('startBtn').addEventListener('click', function() {
    if (!currentTabId) return;
    chrome.runtime.sendMessage({ action: 'startReload', tabId: currentTabId, intervalSeconds: selectedInterval }, function() { refreshStatus(); });
  });
  document.getElementById('stopBtn').addEventListener('click', function() {
    if (!currentTabId) return;
    chrome.runtime.sendMessage({ action: 'stopReload', tabId: currentTabId }, function() { refreshStatus(); });
  });
  document.getElementById('stopAllBtn').addEventListener('click', function() {
    chrome.runtime.sendMessage({ action: 'stopAll' }, function() { refreshStatus(); });
  });

  // ── Watchlist add ──
  document.getElementById('addWatchBtn').addEventListener('click', function() {
    var label = document.getElementById('addLabel').value.trim();
    var pattern = document.getElementById('addPattern').value.trim();
    var interval = parseInt(document.getElementById('addInterval').value, 10) || 45;
    if (!pattern) return;
    watchlist.push({ pattern: pattern, label: label || pattern, intervalSeconds: Math.max(5, Math.min(900, interval)), enabled: true });
    chrome.runtime.sendMessage({ action: 'saveWatchlist', watchlist: watchlist }, function() {
      document.getElementById('addLabel').value = '';
      document.getElementById('addPattern').value = '';
      document.getElementById('addInterval').value = '45';
      refreshStatus();
    });
  });

  // ── Init ──
  await refreshStatus();
  setInterval(refreshStatus, 2000);
  updateDisplay();
});

// ── Mode switching ──
function setMode(mode) {
  currentMode = mode;
  document.getElementById('modeManual').classList.toggle('active', mode === 'manual');
  document.getElementById('modeAuto').classList.toggle('active', mode === 'auto');
  document.getElementById('manualSection').style.display = mode === 'manual' ? 'block' : 'none';
  document.getElementById('watchSection').style.display = mode === 'auto' ? 'block' : 'none';

  if (mode === 'auto') {
    document.getElementById('modeHint').innerHTML = '🎯 <strong>Auto-Detect ON</strong> — The extension scans all tabs and auto-reloads any that match your watchlist below.';
  } else {
    document.getElementById('modeHint').innerHTML = '📌 Reload <strong>only the current tab</strong> you have selected. Set the timer and hit Start.';
  }

  // Save mode preference
  config.autoDetectEnabled = (mode === 'auto');
  chrome.runtime.sendMessage({ action: 'saveConfig', config: config });
}

// ── Display helpers ──
function fmt(s) {
  if (s < 60) return s + 's';
  var m = Math.floor(s / 60); var r = s % 60;
  return r === 0 ? m + 'm' : m + 'm ' + r + 's';
}
function ago(ts) {
  if (!ts) return 'Never';
  var d = Math.floor((Date.now() - ts) / 1000);
  if (d < 5) return 'Just now';
  if (d < 60) return d + 's ago';
  return Math.floor(d / 60) + 'm ago';
}
function esc(s) { var d = document.createElement('div'); d.textContent = s; return d.innerHTML; }

function updateDisplay() {
  document.getElementById('timerDisplay').textContent = fmt(selectedInterval);
  document.querySelectorAll('.p-btn').forEach(function(b) {
    b.classList.toggle('sel', parseInt(b.dataset.s, 10) === selectedInterval);
  });
}

// ── Refresh ──
async function refreshStatus() {
  chrome.runtime.sendMessage({ action: 'getStatus' }, function(res) {
    if (!res) return;
    managedTabs = res.tabs || {};
    watchlist = res.watchlist || [];
    config = res.config || {};

    // Restore mode from config
    if (config.autoDetectEnabled && currentMode !== 'auto') setMode('auto');
    else if (!config.autoDetectEnabled && currentMode !== 'manual') setMode('manual');

    // Current tab badge
    var cur = managedTabs[currentTabId];
    var badge = document.getElementById('currentBadge');
    var startBtn = document.getElementById('startBtn');
    var stopBtn = document.getElementById('stopBtn');
    if (cur && cur.isActive) {
      badge.textContent = cur.autoDetected ? '🎯 Auto' : '● Active';
      badge.className = cur.autoDetected ? 'badge b-auto' : 'badge b-on';
      startBtn.style.display = 'none'; stopBtn.style.display = 'flex';
    } else {
      badge.textContent = 'Off'; badge.className = 'badge b-off';
      startBtn.style.display = 'flex'; stopBtn.style.display = 'none';
    }

    // Stats
    var ids = Object.keys(managedTabs);
    var active = ids.filter(function(id) { return managedTabs[id].isActive; }).length;
    var reloads = ids.reduce(function(s, id) { return s + (managedTabs[id].reloadCount || 0); }, 0);
    document.getElementById('activeCount').textContent = active;
    document.getElementById('totalReloads').textContent = reloads;
    document.getElementById('managedCount').textContent = ids.length;
    document.getElementById('stopAllBar').style.display = active > 0 ? 'block' : 'none';

    renderManaged();
    renderWatchlist();
  });
}

// ── Render managed tabs ──
async function renderManaged() {
  var c = document.getElementById('managedList');
  var ids = Object.keys(managedTabs);
  if (ids.length === 0) { c.innerHTML = '<div class="empty"><div class="ei">🔄</div>No active tabs yet</div>'; return; }

  var html = '';
  for (var id of ids) {
    var d = managedTabs[id]; var title = 'Tab #' + id;
    try { var t = await chrome.tabs.get(parseInt(id, 10)); title = t.title || title; } catch(e) { title = 'Closed'; }
    var icon = d.isActive ? '⏸' : '▶';
    var dc = d.isActive ? 'dot dot-on' : 'dot dot-off';
    var ic = d.isActive ? 'on' : '';
    var ab = d.autoDetected ? ' <span style="color:#2563eb;font-size:7px">🎯</span>' : '';
    html += '<div class="m-item"><div class="' + dc + '"></div><div class="m-info"><div class="n">' + esc(title) + ab + '</div><div class="meta"><span>' + fmt(d.intervalSeconds) + '</span><span>🔄' + (d.reloadCount||0) + '</span><span>' + ago(d.lastReloaded) + '</span></div></div><div class="m-acts"><button class="ib ' + ic + '" data-a="t" data-id="' + id + '" data-int="' + d.intervalSeconds + '" data-on="' + d.isActive + '">' + icon + '</button><button class="ib dng" data-a="r" data-id="' + id + '">🗑</button></div></div>';
  }
  c.innerHTML = html;

  c.querySelectorAll('[data-a="t"]').forEach(function(b) {
    b.addEventListener('click', function() {
      var tid = parseInt(b.dataset.id, 10);
      if (b.dataset.on === 'true') chrome.runtime.sendMessage({ action: 'stopReload', tabId: tid }, function() { refreshStatus(); });
      else chrome.runtime.sendMessage({ action: 'startReload', tabId: tid, intervalSeconds: parseInt(b.dataset.int,10)||60 }, function() { refreshStatus(); });
    });
  });
  c.querySelectorAll('[data-a="r"]').forEach(function(b) {
    b.addEventListener('click', function() {
      chrome.runtime.sendMessage({ action: 'removeTab', tabId: parseInt(b.dataset.id,10) }, function() { refreshStatus(); });
    });
  });
}

// ── Render watchlist ──
function renderWatchlist() {
  var c = document.getElementById('watchlistContainer');
  if (watchlist.length === 0) { c.innerHTML = '<div class="empty"><div class="ei">🎯</div>Add sites below to auto-detect</div>'; return; }
  var html = '';
  watchlist.forEach(function(e, i) {
    var tc = e.enabled !== false ? 'toggle on' : 'toggle';
    html += '<div class="w-item"><div class="w-info"><div class="wl">' + esc(e.label) + '</div><div class="wp">' + esc(e.pattern) + '</div><div class="wi">Every ' + fmt(e.intervalSeconds||45) + '</div></div><button class="' + tc + '" data-wi="' + i + '"></button><button class="ib dng" data-wr="' + i + '" style="font-size:9px">🗑</button></div>';
  });
  c.innerHTML = html;

  c.querySelectorAll('[data-wi]').forEach(function(b) {
    b.addEventListener('click', function() {
      var i = parseInt(b.dataset.wi, 10);
      watchlist[i].enabled = !watchlist[i].enabled;
      chrome.runtime.sendMessage({ action: 'saveWatchlist', watchlist: watchlist }, function() { refreshStatus(); });
    });
  });
  c.querySelectorAll('[data-wr]').forEach(function(b) {
    b.addEventListener('click', function() {
      watchlist.splice(parseInt(b.dataset.wr, 10), 1);
      chrome.runtime.sendMessage({ action: 'saveWatchlist', watchlist: watchlist }, function() { refreshStatus(); });
    });
  });
}
`;

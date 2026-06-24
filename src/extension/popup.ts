export const popupHtml = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>Auto Reloader Pro</title>
  <style>
    /* === Reset === */
    * { margin: 0; padding: 0; box-sizing: border-box; }

    body {
      width: 360px;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      background: #f1f5f9;
      color: #1e293b;
      overflow-y: auto;
      max-height: 580px;
    }

    /* === Header === */
    .header {
      background: linear-gradient(135deg, #4f46e5, #7c3aed);
      padding: 14px 16px;
      color: #fff;
      position: sticky;
      top: 0;
      z-index: 10;
    }
    .header-row { display: flex; align-items: center; gap: 10px; }
    .logo {
      width: 28px; height: 28px;
      background: rgba(255,255,255,0.2);
      border-radius: 8px;
      display: flex; align-items: center; justify-content: center;
      font-size: 15px;
    }
    .header h1 { font-size: 14px; font-weight: 700; }
    .header .sub { font-size: 9px; opacity: 0.7; }
    .stats { display: flex; gap: 4px; margin-top: 8px; }
    .stat {
      background: rgba(255,255,255,0.12);
      border-radius: 6px;
      padding: 4px 0;
      font-size: 10px; font-weight: 600;
      flex: 1; text-align: center;
    }
    .stat small {
      display: block;
      font-size: 7px; opacity: 0.6;
      font-weight: 400; margin-bottom: 1px;
    }

    /* === Cards === */
    .card {
      background: #fff;
      margin: 8px;
      border-radius: 10px;
      padding: 12px;
      box-shadow: 0 1px 2px rgba(0,0,0,0.05);
    }
    .label {
      font-size: 9px; font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.4px;
      color: #94a3b8;
      margin-bottom: 6px;
    }

    /* === Mode toggle === */
    .mode-bar {
      display: flex;
      border-radius: 8px;
      overflow: hidden;
      border: 1.5px solid #e2e8f0;
      margin-bottom: 10px;
    }
    .mode-btn {
      flex: 1; padding: 8px 6px;
      border: none; background: #fff;
      cursor: pointer;
      font-size: 10px; font-weight: 700;
      color: #94a3b8;
      transition: all 0.15s;
      text-align: center;
    }
    .mode-btn.active { background: #4f46e5; color: #fff; }
    .mode-btn:first-child { border-right: 1.5px solid #e2e8f0; }
    .mode-hint {
      font-size: 9px; color: #64748b;
      line-height: 1.4;
      margin-bottom: 10px;
      background: #f8fafc;
      padding: 6px 8px;
      border-radius: 6px;
    }

    /* === Tab info === */
    .tab-info { display: flex; align-items: center; gap: 8px; margin-bottom: 10px; }
    .fav {
      width: 24px; height: 24px;
      border-radius: 6px; background: #f1f5f9;
      display: flex; align-items: center; justify-content: center;
      overflow: hidden; flex-shrink: 0;
    }
    .fav img { width: 16px; height: 16px; }
    .tab-d { flex: 1; min-width: 0; }
    .tab-d .name {
      font-size: 11px; font-weight: 600;
      white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
    }
    .tab-d .url {
      font-size: 9px; color: #94a3b8;
      white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
    }
    .badge {
      font-size: 8px; font-weight: 700;
      padding: 2px 6px; border-radius: 4px;
      flex-shrink: 0;
    }
    .b-on  { background: #dcfce7; color: #16a34a; }
    .b-off { background: #f1f5f9; color: #94a3b8; }
    .b-auto{ background: #dbeafe; color: #2563eb; }

    /* === Slider === */
    .slider-row {
      display: flex; align-items: center;
      justify-content: space-between;
      margin-bottom: 4px;
    }
    .slider-val {
      font-size: 14px; font-weight: 800;
      color: #4f46e5;
      background: #eef2ff;
      padding: 1px 8px; border-radius: 5px;
    }
    input[type=range] {
      width: 100%; height: 5px;
      -webkit-appearance: none; appearance: none;
      background: #e2e8f0; border-radius: 3px;
      outline: none; margin: 6px 0 3px;
    }
    input[type=range]::-webkit-slider-thumb {
      -webkit-appearance: none;
      width: 16px; height: 16px; border-radius: 50%;
      background: linear-gradient(135deg, #4f46e5, #7c3aed);
      cursor: pointer;
      box-shadow: 0 2px 6px rgba(79,70,229,0.35);
    }
    .ticks {
      display: flex; justify-content: space-between;
      font-size: 7px; color: #cbd5e1;
      margin-bottom: 6px;
    }

    /* === Preset buttons === */
    .presets { display: flex; flex-wrap: wrap; gap: 3px; margin-bottom: 10px; }
    .p-btn {
      border: 1.5px solid #e2e8f0; border-radius: 6px;
      padding: 4px 7px; background: #fff;
      cursor: pointer;
      font-size: 9px; font-weight: 600; color: #64748b;
      transition: all 0.12s;
    }
    .p-btn:hover { border-color: #c7d2fe; background: #eef2ff; }
    .p-btn.sel  { border-color: #4f46e5; background: #eef2ff; color: #4f46e5; }

    /* === Action buttons === */
    .act { display: flex; gap: 6px; }
    .btn {
      flex: 1; border: none; border-radius: 8px;
      padding: 9px; font-size: 12px; font-weight: 700;
      cursor: pointer;
      display: flex; align-items: center; justify-content: center;
      gap: 5px; transition: all 0.12s;
    }
    .btn:active { transform: scale(0.97); }
    .btn-go {
      background: linear-gradient(135deg, #10b981, #059669);
      color: #fff;
      box-shadow: 0 2px 6px rgba(16,185,129,0.3);
    }
    .btn-pause {
      background: linear-gradient(135deg, #f59e0b, #d97706);
      color: #fff;
    }

    /* === Managed tabs === */
    .m-item {
      display: flex; align-items: center;
      gap: 7px; padding: 7px 0;
      border-bottom: 1px solid #f1f5f9;
    }
    .m-item:last-child { border: none; }
    .dot { width: 6px; height: 6px; border-radius: 50%; flex-shrink: 0; }
    .dot-on  { background: #10b981; animation: pd 2s infinite; }
    .dot-off { background: #cbd5e1; }
    @keyframes pd { 0%,100%{opacity:1} 50%{opacity:0.35} }

    .m-info { flex: 1; min-width: 0; }
    .m-info .n {
      font-size: 10px; font-weight: 600;
      white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
    }
    .m-info .meta {
      font-size: 8px; color: #94a3b8;
      display: flex; gap: 6px; margin-top: 1px;
    }
    .m-acts { display: flex; gap: 2px; flex-shrink: 0; }
    .ib {
      width: 24px; height: 24px;
      border: none; border-radius: 5px;
      background: #f1f5f9; cursor: pointer;
      display: flex; align-items: center; justify-content: center;
      font-size: 11px; transition: all 0.12s;
    }
    .ib:hover { background: #e2e8f0; }
    .ib.on   { background: #dcfce7; }
    .ib.dng:hover { background: #fee2e2; }

    /* === Watchlist === */
    .w-item {
      display: flex; align-items: center; gap: 6px;
      padding: 6px 0;
      border-bottom: 1px solid #f1f5f9;
    }
    .w-item:last-child { border: none; }
    .w-info { flex: 1; min-width: 0; }
    .w-info .wl { font-size: 10px; font-weight: 600; }
    .w-info .wp { font-size: 8px; color: #94a3b8; font-family: monospace; }
    .w-info .wi { font-size: 8px; color: #7c3aed; font-weight: 600; }
    .toggle {
      position: relative; width: 30px; height: 16px;
      background: #cbd5e1; border-radius: 8px;
      cursor: pointer; transition: background 0.2s;
      border: none; flex-shrink: 0;
    }
    .toggle.on { background: #10b981; }
    .toggle::after {
      content: ""; position: absolute;
      top: 2px; left: 2px;
      width: 12px; height: 12px;
      background: #fff; border-radius: 50%;
      transition: transform 0.2s;
      box-shadow: 0 1px 2px rgba(0,0,0,0.12);
    }
    .toggle.on::after { transform: translateX(14px); }

    .add-row { display: flex; gap: 4px; margin-top: 6px; }
    .add-row input {
      flex: 1;
      border: 1.5px solid #e2e8f0; border-radius: 6px;
      padding: 5px 8px; font-size: 10px;
      outline: none; color: #1e293b;
    }
    .add-row input:focus { border-color: #4f46e5; }
    .add-btn {
      border: none; border-radius: 6px;
      padding: 5px 10px;
      font-size: 9px; font-weight: 700;
      cursor: pointer;
      background: #4f46e5; color: #fff;
      white-space: nowrap;
    }

    .stop-all {
      width: 100%;
      border: 1px solid #fecaca; border-radius: 6px;
      padding: 7px;
      font-size: 10px; font-weight: 700;
      cursor: pointer;
      background: #fef2f2; color: #ef4444;
      display: flex; align-items: center; justify-content: center;
      gap: 4px; margin-top: 6px;
    }
    .stop-all:hover { background: #fee2e2; }

    .empty { text-align: center; padding: 12px; color: #94a3b8; font-size: 10px; }
    .empty .ei { font-size: 20px; margin-bottom: 4px; }

    .footer {
      text-align: center;
      padding: 6px 8px 10px;
      font-size: 8px; color: #cbd5e1;
    }
    .footer a { color: #94a3b8; text-decoration: none; }
    .footer a:hover { text-decoration: underline; }

    ::-webkit-scrollbar { width: 3px; }
    ::-webkit-scrollbar-thumb { background: #cbd5e1; border-radius: 2px; }
  </style>
</head>
<body>

  <!-- Header -->
  <div class="header">
    <div class="header-row">
      <div class="logo">🔄</div>
      <div>
        <h1>Auto Reloader Pro</h1>
        <div class="sub">Keep sessions alive</div>
      </div>
    </div>
    <div class="stats">
      <div class="stat"><small>Active</small><span id="activeCount">0</span></div>
      <div class="stat"><small>Reloads</small><span id="totalReloads">0</span></div>
      <div class="stat"><small>Managed</small><span id="managedCount">0</span></div>
    </div>
  </div>

  <!-- Mode Switch -->
  <div class="card">
    <div class="label">Mode</div>
    <div class="mode-bar">
      <button class="mode-btn active" id="modeManual" data-mode="manual">📌 Manual — This Tab</button>
      <button class="mode-btn" id="modeAuto" data-mode="auto">🎯 Auto-Detect</button>
    </div>
    <div class="mode-hint" id="modeHint">
      Reload <strong>only the current tab</strong> you have selected. Set the timer and hit Start.
    </div>
  </div>

  <!-- Current Tab + Timer (Manual mode) -->
  <div class="card" id="manualSection">
    <div class="label">📌 Current Tab</div>
    <div class="tab-info">
      <div class="fav" id="currentFavicon"><img id="faviconImg" src="" alt=""></div>
      <div class="tab-d">
        <div class="name" id="currentTitle">Loading...</div>
        <div class="url" id="currentUrl">...</div>
      </div>
      <div class="badge b-off" id="currentBadge">Off</div>
    </div>

    <div class="slider-row">
      <span style="font-size:10px;font-weight:600;color:#475569">⏱️ Reload Every</span>
      <span class="slider-val" id="timerDisplay">1m</span>
    </div>
    <input type="range" id="timerSlider" min="5" max="900" value="60" step="5">
    <div class="ticks">
      <span>5s</span><span>15s</span><span>30s</span><span>1m</span>
      <span>3m</span><span>5m</span><span>10m</span><span>15m</span>
    </div>

    <div class="presets" id="presetBtns">
      <button class="p-btn" data-s="5">5s</button>
      <button class="p-btn" data-s="10">10s</button>
      <button class="p-btn" data-s="15">15s</button>
      <button class="p-btn" data-s="20">20s</button>
      <button class="p-btn" data-s="30">30s</button>
      <button class="p-btn" data-s="45">45s</button>
      <button class="p-btn sel" data-s="60">1m</button>
      <button class="p-btn" data-s="180">3m</button>
      <button class="p-btn" data-s="300">5m</button>
      <button class="p-btn" data-s="600">10m</button>
      <button class="p-btn" data-s="900">15m</button>
    </div>

    <div class="act">
      <button class="btn btn-go" id="startBtn">▶ Start</button>
      <button class="btn btn-pause" id="stopBtn" style="display:none">⏸ Pause</button>
    </div>
  </div>

  <!-- Watchlist (Auto-Detect mode) -->
  <div class="card" id="watchSection" style="display:none">
    <div class="label">🎯 Watchlist — Sites to Auto-Reload</div>
    <div id="watchlistContainer"></div>
    <div class="add-row">
      <input type="text" id="addLabel" placeholder="Label">
      <input type="text" id="addPattern" placeholder="Domain (e.g. bank.com)">
      <input type="number" id="addInterval" value="45" min="5" max="900" style="width:50px;text-align:center">
      <button class="add-btn" id="addWatchBtn">+ Add</button>
    </div>
  </div>

  <!-- Active / Managed Tabs -->
  <div class="card">
    <div class="label">📂 Active Tabs</div>
    <div id="managedList"></div>
    <div id="stopAllBar" style="display:none">
      <button class="stop-all" id="stopAllBtn">🛑 Stop All</button>
    </div>
  </div>

  <div class="footer">
    Built in concept by Kumar ✨
    <br><a href="privacy.html" target="_blank">Privacy Policy</a>
  </div>

  <script src="popup.js"></script>
</body>
</html>`;

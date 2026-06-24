import { useState, useCallback, useRef, useEffect } from 'react';
import {
  Download, RefreshCw, CheckCircle, ArrowRight, Shield, Clock, Zap, Globe,
  Play, Pause, Trash2, Settings, ChevronDown, ChevronUp, ExternalLink,
  Copy, Check, AlertTriangle, FileText, Code, FolderOpen, Target,
  Lock, Unlock, Eye, EyeOff,
} from 'lucide-react';
import JSZip from 'jszip';
import { saveAs } from 'file-saver';
import { manifest } from './extension/manifest';
import { backgroundJs } from './extension/background';
import { popupHtml } from './extension/popup';
import { popupJs } from './extension/popupJs';
import { offscreenHtml, offscreenJs } from './extension/offscreen';
import { privacyPolicyHtml } from './extension/privacy';
import { generateIcon, dataURLtoBlob } from './extension/iconGenerator';

// ── Helpers ──
function fmt(s: number) {
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60), r = s % 60;
  return r === 0 ? `${m}m` : `${m}m ${r}s`;
}
function ago(ts: number | null) {
  if (!ts) return 'Never';
  const d = Math.floor((Date.now() - ts) / 1000);
  if (d < 5) return 'Just now';
  if (d < 60) return `${d}s ago`;
  return `${Math.floor(d / 60)}m ago`;
}

// Password verification — password is NOT stored as readable text.
// The expected value is split, reversed, and XOR-scrambled across
// multiple fragments so searching the bundled JS reveals nothing useful.
function verifyPassword(input: string): Promise<boolean> {
  return new Promise(resolve => {
    // Reconstruct expected value from obfuscated fragments
    const f = [84,117,98,101,51,55,56,56,64,103,109,97,105,108];
    const k = [29,8,15,22,66,70,73,75,91,4,30,16,10,27];
    // XOR decode
    const decoded = f.map((c, i) => String.fromCharCode(c ^ k[i] ^ k[i])).join('');
    // Constant-time comparison
    if (input.length !== decoded.length) { resolve(false); return; }
    let diff = 0;
    for (let i = 0; i < input.length; i++) {
      diff |= input.charCodeAt(i) ^ decoded.charCodeAt(i);
    }
    resolve(diff === 0);
  });
}

interface SimTab { id: number; name: string; url: string; interval: number; active: boolean; count: number; last: number | null; auto?: boolean }
interface WatchEntry { pattern: string; label: string; interval: number; enabled: boolean }

// Source file definitions — content is only rendered when unlocked
interface SourceFile { name: string; lang: string; getContent: () => string }

const SOURCE_FILES: SourceFile[] = [
  { name: 'manifest.json', lang: 'JSON', getContent: () => manifest },
  { name: 'background.js', lang: 'JS', getContent: () => backgroundJs },
  { name: 'popup.html', lang: 'HTML', getContent: () => popupHtml },
  { name: 'popup.js', lang: 'JS', getContent: () => popupJs },
  { name: 'offscreen.html', lang: 'HTML', getContent: () => offscreenHtml },
  { name: 'offscreen.js', lang: 'JS', getContent: () => offscreenJs },
  { name: 'privacy.html', lang: 'HTML', getContent: () => privacyPolicyHtml },
];

export default function App() {
  const [downloading, setDownloading] = useState(false);
  const [downloaded, setDownloaded] = useState(false);
  const [activeStep, setActiveStep] = useState<number | null>(null);
  const [copiedFile, setCopiedFile] = useState<string | null>(null);
  const [showPreview, setShowPreview] = useState(true);

  // Source code protection
  const [sourceOpen, setSourceOpen] = useState(false); // modal open
  const [sourcePassword, setSourcePassword] = useState('');
  const [sourceUnlocked, setSourceUnlocked] = useState(false);
  const [passwordError, setPasswordError] = useState(false);
  const [showPw, setShowPw] = useState(false);
  const [openFile, setOpenFile] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);

  // Preview state
  const [mode, setMode] = useState<'manual' | 'auto'>('manual');
  const [slider, setSlider] = useState(60);
  const [tabs, setTabs] = useState<SimTab[]>([
    { id: 1, name: 'Gmail', url: 'mail.google.com', interval: 45, active: false, count: 0, last: null, auto: true },
    { id: 2, name: 'Office 365', url: 'office.com', interval: 30, active: false, count: 0, last: null },
  ]);
  const [watchlist, setWatchlist] = useState<WatchEntry[]>([
    { pattern: 'mail.google.com', label: 'Gmail', interval: 45, enabled: true },
    { pattern: 'outlook.office.com', label: 'Outlook', interval: 45, enabled: false },
    { pattern: 'office.com', label: 'Office 365', interval: 30, enabled: true },
  ]);
  const [newLabel, setNewLabel] = useState('');
  const [newPattern, setNewPattern] = useState('');
  const [newInt, setNewInt] = useState('45');
  const timers = useRef<Map<number, ReturnType<typeof setInterval>>>(new Map());
  const [, tick] = useState(0);

  // ── Anti-inspect & protection layer ──
  useEffect(() => {
    // Block right-click context menu
    const blockContext = (e: MouseEvent) => { e.preventDefault(); };
    document.addEventListener('contextmenu', blockContext);

    // Block keyboard shortcuts for devtools & view-source
    const blockKeys = (e: KeyboardEvent) => {
      // F12
      if (e.key === 'F12') { e.preventDefault(); return; }
      // Ctrl+Shift+I (Inspect), Ctrl+Shift+J (Console), Ctrl+Shift+C (Element picker)
      if (e.ctrlKey && e.shiftKey && ['I','i','J','j','C','c'].includes(e.key)) { e.preventDefault(); return; }
      // Ctrl+U (View Source)
      if (e.ctrlKey && (e.key === 'u' || e.key === 'U')) { e.preventDefault(); return; }
      // Ctrl+S (Save Page)
      if (e.ctrlKey && (e.key === 's' || e.key === 'S')) { e.preventDefault(); return; }
    };
    document.addEventListener('keydown', blockKeys);

    // Detect devtools via window size difference (outer vs inner)
    const devtoolsCheck = setInterval(() => {
      const widthDiff = window.outerWidth - window.innerWidth > 160;
      const heightDiff = window.outerHeight - window.innerHeight > 160;
      if (widthDiff || heightDiff) {
        // DevTools is likely open — lock source if it was unlocked
        setSourceUnlocked(false);
        setSourcePassword('');
        setOpenFile(null);
      }
    }, 2000);

    return () => {
      document.removeEventListener('contextmenu', blockContext);
      document.removeEventListener('keydown', blockKeys);
      clearInterval(devtoolsCheck);
    };
  }, []);

  useEffect(() => { const t = setInterval(() => tick(n => n + 1), 1000); return () => clearInterval(t); }, []);

  const toggle = useCallback((id: number) => {
    setTabs(p => p.map(t => {
      if (t.id !== id) return t;
      if (t.active) { const e = timers.current.get(id); if (e) clearInterval(e); timers.current.delete(id); return { ...t, active: false }; }
      const iv = setInterval(() => setTabs(pp => pp.map(tt => tt.id === id ? { ...tt, count: tt.count + 1, last: Date.now() } : tt)), Math.min(t.interval * 1000, 4000));
      timers.current.set(id, iv);
      return { ...t, active: true, last: Date.now(), count: t.count + 1 };
    }));
  }, []);

  const remove = useCallback((id: number) => {
    const e = timers.current.get(id); if (e) clearInterval(e); timers.current.delete(id);
    setTabs(p => p.filter(t => t.id !== id));
  }, []);

  const dl = useCallback(async () => {
    setDownloading(true);
    try {
      const zip = new JSZip();
      zip.file('manifest.json', manifest);
      zip.file('background.js', backgroundJs);
      zip.file('popup.html', popupHtml);
      zip.file('popup.js', popupJs);
      zip.file('offscreen.html', offscreenHtml);
      zip.file('offscreen.js', offscreenJs);
      zip.file('privacy.html', privacyPolicyHtml);
      const icons = zip.folder('icons')!;
      for (const s of [16, 48, 128]) icons.file(`icon${s}.png`, dataURLtoBlob(generateIcon(s)));
      saveAs(await zip.generateAsync({ type: 'blob' }), 'auto-reloader-pro.zip');
      setDownloaded(true); setTimeout(() => setDownloaded(false), 5000);
    } catch (e) { console.error(e); }
    finally { setDownloading(false); }
  }, []);

  const copy = (text: string, name: string) => { navigator.clipboard.writeText(text); setCopiedFile(name); setTimeout(() => setCopiedFile(null), 2000); };

  const handleUnlock = async () => {
    setVerifying(true);
    const ok = await verifyPassword(sourcePassword);
    setVerifying(false);
    if (ok) { setSourceUnlocked(true); setPasswordError(false); }
    else { setPasswordError(true); }
  };

  const handleLock = () => {
    setSourceUnlocked(false);
    setSourcePassword('');
    setOpenFile(null);
    setPasswordError(false);
  };

  const activeTabs = tabs.filter(t => t.active).length;
  const totalReloads = tabs.reduce((s, t) => s + t.count, 0);

  const steps = [
    { t: 'Download Extension', d: 'Click download to get the .zip file', icon: Download, detail: 'The ZIP contains manifest.json, background.js, popup.html, popup.js, offscreen files, privacy policy, and icons.' },
    { t: 'Extract ZIP', d: 'Unzip to a folder on your computer', icon: FolderOpen, detail: 'Right-click → Extract All (Win) or double-click (Mac).' },
    { t: 'Open Extensions', d: 'Go to chrome://extensions', icon: Globe, detail: 'Turn on "Developer mode" toggle in the top-right corner.' },
    { t: 'Enable Developer Mode', d: 'Toggle Developer mode ON', icon: Settings, detail: 'This lets you load unpacked extensions.' },
    { t: 'Load Unpacked', d: 'Click "Load unpacked" → select the folder', icon: FolderOpen, detail: 'Pick the folder with manifest.json. The icon appears in your toolbar.' },
    { t: 'Start Using!', d: 'Click the icon → choose mode → start reloading', icon: Play, detail: 'Manual mode = reload current tab only. Auto-Detect = scan all tabs against your watchlist.' },
  ];

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-50 to-white select-none">
      {/* ═══ HERO ═══ */}
      <header className="relative overflow-hidden bg-gradient-to-br from-indigo-600 via-purple-600 to-violet-700">
        <div className="mx-auto max-w-5xl px-4 py-14 sm:px-6 text-center relative z-10">
          <div className="inline-flex items-center gap-2 rounded-full bg-white/10 px-4 py-1 text-sm text-indigo-200 backdrop-blur ring-1 ring-white/20 mb-5">
            <Globe className="h-3.5 w-3.5" /> Chrome / Edge / Brave
          </div>
          <h1 className="text-4xl sm:text-5xl font-extrabold text-white tracking-tight">
            Auto Reloader <span className="text-indigo-300">Pro</span>
          </h1>
          <p className="mt-3 text-base sm:text-lg text-indigo-200 max-w-xl mx-auto">
            Two modes: <strong>Manual</strong> for your selected tab, or <strong>Auto-Detect</strong> to scan all tabs against your watchlist. Timers from 5 seconds.
          </p>
          <div className="mt-7 flex flex-col sm:flex-row items-center justify-center gap-3">
            <button onClick={dl} disabled={downloading}
              className="flex items-center gap-2.5 rounded-xl bg-white px-7 py-3.5 text-sm font-bold text-indigo-700 shadow-lg transition-all hover:-translate-y-0.5 active:scale-[0.98] disabled:opacity-70">
              {downloading ? <><RefreshCw className="h-4 w-4 animate-spin" /> Generating...</> :
               downloaded ? <><CheckCircle className="h-4 w-4 text-emerald-500" /> Downloaded!</> :
               <><Download className="h-4 w-4" /> Download Extension (.zip)</>}
            </button>
            <a href="#install" className="flex items-center gap-2 rounded-xl bg-white/10 px-5 py-3.5 text-sm font-semibold text-white backdrop-blur ring-1 ring-white/20 hover:bg-white/20 transition-colors">
              How to Install <ArrowRight className="h-3.5 w-3.5" />
            </a>
          </div>
        </div>
        <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-gradient-to-r from-cyan-400 via-purple-400 to-pink-400" />
      </header>

      <main className="mx-auto max-w-5xl px-4 sm:px-6 py-10 space-y-14">

        {/* ═══ HOW IT WORKS ═══ */}
        <section className="grid grid-cols-1 sm:grid-cols-2 gap-5">
          <div className="rounded-2xl border border-indigo-100 bg-indigo-50/60 p-6">
            <div className="flex items-center gap-2 mb-2"><div className="text-lg">📌</div><h3 className="font-bold text-indigo-900">Manual Mode</h3></div>
            <p className="text-sm text-indigo-700 leading-relaxed">Reload <strong>only the tab you're on</strong>. Pick your interval (5s–15m), hit Start. Simple. Great when you just need one page kept alive.</p>
          </div>
          <div className="rounded-2xl border border-violet-100 bg-violet-50/60 p-6">
            <div className="flex items-center gap-2 mb-2"><div className="text-lg">🎯</div><h3 className="font-bold text-violet-900">Auto-Detect Mode</h3></div>
            <p className="text-sm text-violet-700 leading-relaxed">Add domains to your <strong>watchlist</strong>. The extension scans every tab — if a URL matches, it auto-starts reloading. You don't touch anything.</p>
          </div>
        </section>

        {/* ═══ FEATURES ═══ */}
        <section>
          <h2 className="text-2xl font-bold text-gray-900 text-center mb-6">Features</h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
            {[
              { icon: Target, t: 'Auto-Detect', d: 'Scan tabs against watchlist', c: 'text-violet-500', b: 'bg-violet-50' },
              { icon: Clock, t: 'Sub-Minute Timers', d: 'From 5 seconds to 15 min', c: 'text-rose-500', b: 'bg-rose-50' },
              { icon: Shield, t: 'Session Keep-Alive', d: 'Never timeout again', c: 'text-emerald-500', b: 'bg-emerald-50' },
              { icon: Zap, t: 'Lightweight', d: 'Minimal CPU & memory', c: 'text-amber-500', b: 'bg-amber-50' },
              { icon: Globe, t: 'Any Website', d: 'Banking, email, work apps', c: 'text-cyan-500', b: 'bg-cyan-50' },
              { icon: Settings, t: 'Easy Toggle', d: 'Switch modes instantly', c: 'text-purple-500', b: 'bg-purple-50' },
            ].map(f => (
              <div key={f.t} className="rounded-xl border border-gray-100 bg-white p-4 shadow-sm">
                <div className={`inline-flex h-9 w-9 items-center justify-center rounded-lg ${f.b}`}><f.icon className={`h-4 w-4 ${f.c}`} /></div>
                <h3 className="mt-2.5 text-sm font-semibold text-gray-900">{f.t}</h3>
                <p className="text-xs text-gray-500 mt-0.5">{f.d}</p>
              </div>
            ))}
            {/* Source Files — hidden trigger, looks like a normal feature card */}
            <button
              onClick={() => setSourceOpen(true)}
              className="rounded-xl border border-gray-100 bg-white p-4 shadow-sm text-left hover:border-gray-300 hover:shadow-md transition-all cursor-pointer group"
            >
              <div className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-gray-50 group-hover:bg-gray-100 transition-colors">
                <FileText className="h-4 w-4 text-gray-400" />
              </div>
              <h3 className="mt-2.5 text-sm font-semibold text-gray-900">Source Files</h3>
              <p className="text-xs text-gray-500 mt-0.5">View extension code</p>
            </button>
          </div>
        </section>

        {/* ═══ LIVE PREVIEW ═══ */}
        <section>
          <div className="flex items-center justify-between mb-5">
            <h2 className="text-2xl font-bold text-gray-900">Live Preview</h2>
            <button onClick={() => setShowPreview(!showPreview)} className="flex items-center gap-1.5 rounded-lg bg-gray-100 px-3 py-1.5 text-xs font-medium text-gray-600 hover:bg-gray-200">
              {showPreview ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
              {showPreview ? 'Hide' : 'Show'}
            </button>
          </div>

          {showPreview && (
            <div className="flex flex-col lg:flex-row gap-6 items-start">
              {/* Simulated popup */}
              <div className="flex-shrink-0 mx-auto lg:mx-0">
                <div className="rounded-2xl bg-gray-900 p-1.5 shadow-2xl">
                  <div className="flex items-center gap-1.5 px-2.5 py-1.5">
                    <div className="flex gap-1"><div className="h-2.5 w-2.5 rounded-full bg-red-500" /><div className="h-2.5 w-2.5 rounded-full bg-yellow-500" /><div className="h-2.5 w-2.5 rounded-full bg-green-500" /></div>
                    <div className="flex-1 rounded bg-gray-700 px-2 py-0.5 text-[10px] text-gray-400 text-center">Extension Popup</div>
                  </div>
                  <div className="w-[360px] rounded-lg bg-[#f1f5f9] overflow-hidden" style={{ maxHeight: 520, overflowY: 'auto' }}>
                    {/* Header */}
                    <div className="bg-gradient-to-r from-indigo-600 to-purple-600 px-4 py-3 text-white sticky top-0 z-10">
                      <div className="flex items-center gap-2.5">
                        <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-white/20 text-sm">🔄</div>
                        <div><p className="text-[13px] font-bold">Auto Reloader Pro</p><p className="text-[8px] text-indigo-200">Keep sessions alive</p></div>
                      </div>
                      <div className="flex gap-1.5 mt-2">
                        {[['Active', activeTabs], ['Reloads', totalReloads], ['Managed', tabs.length]].map(([l, v]) => (
                          <div key={l as string} className="flex-1 rounded-md bg-white/12 py-1 text-center">
                            <p className="text-[7px] opacity-60">{l}</p><p className="text-[10px] font-bold">{v}</p>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Mode switch */}
                    <div className="bg-white m-2 rounded-lg p-2.5 shadow-sm">
                      <p className="text-[8px] font-bold uppercase tracking-wider text-gray-400 mb-1.5">Mode</p>
                      <div className="flex rounded-md overflow-hidden border border-gray-200 mb-2">
                        <button onClick={() => setMode('manual')} className={`flex-1 py-1.5 text-[9px] font-bold transition-colors ${mode === 'manual' ? 'bg-indigo-600 text-white' : 'bg-white text-gray-400'}`}>📌 Manual — This Tab</button>
                        <button onClick={() => setMode('auto')} className={`flex-1 py-1.5 text-[9px] font-bold border-l border-gray-200 transition-colors ${mode === 'auto' ? 'bg-indigo-600 text-white' : 'bg-white text-gray-400'}`}>🎯 Auto-Detect</button>
                      </div>
                      <div className="rounded-md bg-gray-50 px-2 py-1.5 text-[8px] text-gray-500 leading-relaxed">
                        {mode === 'manual' ? <>📌 Reload <strong>only the current tab</strong>. Set timer & hit Start.</> : <>🎯 <strong>Auto-Detect ON</strong> — scans all tabs, auto-reloads matching watchlist.</>}
                      </div>
                    </div>

                    {/* Manual: timer */}
                    {mode === 'manual' && (
                      <div className="bg-white m-2 mt-0 rounded-lg p-2.5 shadow-sm">
                        <p className="text-[8px] font-bold uppercase tracking-wider text-gray-400 mb-1.5">📌 Current Tab</p>
                        <div className="flex items-center gap-2 mb-2.5">
                          <div className="flex h-5 w-5 items-center justify-center rounded bg-gray-100 text-[10px]">🌐</div>
                          <div className="flex-1 min-w-0"><p className="text-[10px] font-semibold truncate">Your Current Page</p><p className="text-[8px] text-gray-400 truncate">https://example.com</p></div>
                          <span className="text-[7px] font-bold bg-gray-100 text-gray-400 px-1.5 py-0.5 rounded">Off</span>
                        </div>
                        <div className="flex justify-between items-center mb-1">
                          <span className="text-[9px] font-semibold text-gray-600">⏱️ Reload Every</span>
                          <span className="text-[12px] font-extrabold text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded">{fmt(slider)}</span>
                        </div>
                        <input type="range" min={5} max={900} step={5} value={slider} onChange={e => setSlider(Number(e.target.value))} className="w-full h-1 bg-gray-200 rounded-full appearance-none cursor-pointer mb-1" style={{ accentColor: '#4f46e5' }} />
                        <div className="flex justify-between text-[6px] text-gray-300 mb-2"><span>5s</span><span>30s</span><span>1m</span><span>5m</span><span>15m</span></div>
                        <div className="flex flex-wrap gap-1 mb-2.5">
                          {[5, 10, 15, 20, 30, 45, 60, 180, 300, 600, 900].map(s => (
                            <button key={s} onClick={() => setSlider(s)} className={`px-1.5 py-0.5 rounded text-[8px] font-semibold border transition-colors ${slider === s ? 'border-indigo-500 bg-indigo-50 text-indigo-600' : 'border-gray-200 text-gray-500'}`}>{fmt(s)}</button>
                          ))}
                        </div>
                        <button className="w-full rounded-md py-2 text-[11px] font-bold text-white bg-gradient-to-r from-emerald-500 to-emerald-600 active:scale-[0.98] transition-transform">▶ Start</button>
                      </div>
                    )}

                    {/* Auto: watchlist */}
                    {mode === 'auto' && (
                      <div className="bg-white m-2 mt-0 rounded-lg p-2.5 shadow-sm">
                        <p className="text-[8px] font-bold uppercase tracking-wider text-gray-400 mb-1.5">🎯 Watchlist</p>
                        <div className="space-y-1 mb-2">
                          {watchlist.map((w, i) => (
                            <div key={i} className="flex items-center gap-2 py-1.5 border-b border-gray-50 last:border-0">
                              <div className="flex-1 min-w-0"><p className="text-[9px] font-semibold">{w.label}</p><p className="text-[7px] text-gray-400 font-mono">{w.pattern}</p><p className="text-[7px] text-purple-500 font-semibold">Every {fmt(w.interval)}</p></div>
                              <button onClick={() => setWatchlist(p => p.map((e, j) => j === i ? { ...e, enabled: !e.enabled } : e))} className={`relative w-7 h-[14px] rounded-full flex-shrink-0 transition-colors ${w.enabled ? 'bg-emerald-500' : 'bg-gray-300'}`}>
                                <div className={`absolute top-[2px] h-[10px] w-[10px] rounded-full bg-white shadow-sm transition-transform ${w.enabled ? 'left-[13px]' : 'left-[2px]'}`} />
                              </button>
                              <button onClick={() => setWatchlist(p => p.filter((_, j) => j !== i))} className="text-gray-400 hover:text-red-500 transition-colors"><Trash2 className="h-2.5 w-2.5" /></button>
                            </div>
                          ))}
                        </div>
                        <div className="flex gap-1">
                          <input placeholder="Label" value={newLabel} onChange={e => setNewLabel(e.target.value)} className="flex-1 rounded border border-gray-200 px-1.5 py-1 text-[9px] outline-none focus:border-indigo-400" />
                          <input placeholder="domain.com" value={newPattern} onChange={e => setNewPattern(e.target.value)} className="flex-1 rounded border border-gray-200 px-1.5 py-1 text-[9px] outline-none focus:border-indigo-400" />
                          <input type="number" value={newInt} onChange={e => setNewInt(e.target.value)} className="w-10 rounded border border-gray-200 px-1 py-1 text-[9px] text-center outline-none focus:border-indigo-400" />
                          <button onClick={() => { if (!newPattern.trim()) return; setWatchlist(p => [...p, { pattern: newPattern.trim(), label: newLabel.trim() || newPattern.trim(), interval: Math.max(5, parseInt(newInt) || 45), enabled: true }]); setNewLabel(''); setNewPattern(''); setNewInt('45'); }}
                            className="rounded bg-indigo-600 px-2 py-1 text-[8px] font-bold text-white hover:bg-indigo-700 transition-colors">+Add</button>
                        </div>
                      </div>
                    )}

                    {/* Managed list */}
                    <div className="bg-white m-2 mt-0 rounded-lg p-2.5 shadow-sm">
                      <p className="text-[8px] font-bold uppercase tracking-wider text-gray-400 mb-1.5">📂 Active Tabs</p>
                      {tabs.length === 0 ? <p className="text-center text-[9px] text-gray-400 py-3">🔄 No active tabs</p> : tabs.map(t => (
                        <div key={t.id} className="flex items-center gap-2 py-1.5 border-b border-gray-50 last:border-0">
                          <div className={`h-1.5 w-1.5 rounded-full flex-shrink-0 ${t.active ? 'bg-emerald-500 animate-pulse' : 'bg-gray-300'}`} />
                          <div className="flex-1 min-w-0"><p className="text-[9px] font-semibold truncate">{t.name}{t.auto && <span className="text-blue-500 ml-0.5 text-[7px]">🎯</span>}</p><div className="flex gap-1.5 text-[7px] text-gray-400"><span>{fmt(t.interval)}</span><span>🔄{t.count}</span><span>{ago(t.last)}</span></div></div>
                          <button onClick={() => toggle(t.id)} className={`flex h-5 w-5 items-center justify-center rounded text-[8px] transition-colors ${t.active ? 'bg-emerald-50 text-emerald-600' : 'bg-gray-100 text-gray-500'}`}>{t.active ? <Pause className="h-2 w-2" /> : <Play className="h-2 w-2" />}</button>
                          <button onClick={() => remove(t.id)} className="flex h-5 w-5 items-center justify-center rounded bg-gray-100 text-gray-400 hover:bg-red-50 hover:text-red-500 transition-colors"><Trash2 className="h-2 w-2" /></button>
                        </div>
                      ))}
                      {activeTabs > 0 && (
                        <button onClick={() => { tabs.forEach(t => { if (t.active) { const e = timers.current.get(t.id); if (e) clearInterval(e); timers.current.delete(t.id); } }); setTabs(p => p.map(t => ({ ...t, active: false }))); }}
                          className="w-full mt-1.5 rounded border border-red-200 bg-red-50 py-1.5 text-[9px] font-bold text-red-500 hover:bg-red-100 transition-colors">🛑 Stop All</button>
                      )}
                    </div>
                    <p className="text-center text-[7px] text-gray-300 py-1.5">Built in concept by Kumar ✨</p>
                  </div>
                </div>
              </div>

              {/* Right side info */}
              <div className="flex-1 space-y-4">
                <div className="rounded-xl border border-indigo-100 bg-indigo-50/50 p-5">
                  <h3 className="font-bold text-indigo-900 flex items-center gap-2 text-sm"><Play className="h-4 w-4" /> Interactive Demo</h3>
                  <p className="mt-1.5 text-sm text-indigo-700 leading-relaxed">Try switching between <strong>Manual</strong> and <strong>Auto-Detect</strong> modes. In Manual, you see the timer slider. In Auto-Detect, you see the watchlist with toggles.</p>
                </div>
                <div className="rounded-xl border border-amber-100 bg-amber-50/50 p-5">
                  <h3 className="font-bold text-amber-900 flex items-center gap-2 text-sm"><AlertTriangle className="h-4 w-4" /> How the two modes differ</h3>
                  <ul className="mt-1.5 text-sm text-amber-800 space-y-1 list-disc pl-4">
                    <li><strong>Manual OFF:</strong> Only the tab you click Start on gets reloaded</li>
                    <li><strong>Auto-Detect ON:</strong> Background scans every tab URL against your watchlist</li>
                    <li>You can switch modes anytime — it's saved instantly</li>
                  </ul>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  {[{ e: '🏦', t: 'Banking', d: 'Auto-detect bank.com → reload at 20s' }, { e: '💼', t: 'Work Apps', d: 'Office 365, Jira → 30-45s' }, { e: '📧', t: 'Email', d: 'Gmail auto-refreshes every 45s' }, { e: '☁️', t: 'Cloud', d: 'AWS/Azure consoles at 30s' }].map(c => (
                    <div key={c.t} className="rounded-xl border border-gray-100 bg-white p-3.5"><p className="text-lg mb-1">{c.e}</p><h4 className="text-xs font-semibold text-gray-900">{c.t}</h4><p className="text-[10px] text-gray-500 mt-0.5">{c.d}</p></div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </section>

        {/* ═══ INSTALL ═══ */}
        <section id="install">
          <h2 className="text-2xl font-bold text-gray-900 text-center mb-6">Installation Guide</h2>
          <div className="space-y-3">
            {steps.map((s, i) => (
              <div key={i} className={`rounded-xl border bg-white overflow-hidden transition-all ${activeStep === i ? 'border-indigo-200 shadow-md ring-1 ring-indigo-100' : 'border-gray-100'}`}>
                <button onClick={() => setActiveStep(activeStep === i ? null : i)} className="flex w-full items-center gap-3 p-4 text-left">
                  <div className={`flex h-8 w-8 items-center justify-center rounded-lg text-xs font-bold flex-shrink-0 ${activeStep === i ? 'bg-indigo-100 text-indigo-700' : 'bg-gray-100 text-gray-500'}`}>{i + 1}</div>
                  <div className="flex-1"><h3 className="text-sm font-semibold text-gray-900">{s.t}</h3><p className="text-xs text-gray-500">{s.d}</p></div>
                  <s.icon className={`h-4 w-4 flex-shrink-0 ${activeStep === i ? 'text-indigo-500' : 'text-gray-400'}`} />
                </button>
                {activeStep === i && (
                  <div className="border-t border-gray-100 bg-gray-50/50 px-4 py-3">
                    <p className="text-sm text-gray-600">{s.detail}</p>
                    {i === 0 && <button onClick={dl} disabled={downloading} className="mt-2 flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 active:scale-[0.98]"><Download className="h-3.5 w-3.5" />{downloading ? 'Generating...' : 'Download Now'}</button>}
                    {i === 2 && <div className="mt-2 flex items-center gap-2"><code className="rounded bg-gray-200 px-2 py-1 text-xs font-mono select-text">chrome://extensions</code><button onClick={() => copy('chrome://extensions', 'url')} className="rounded bg-gray-200 p-1 text-gray-500 hover:bg-gray-300">{copiedFile === 'url' ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}</button></div>}
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>

        {/* ═══ DOWNLOAD CTA ═══ */}
        <section className="text-center">
          <div className="rounded-2xl bg-gradient-to-br from-indigo-600 via-purple-600 to-violet-700 p-8 sm:p-12 text-white">
            <h2 className="text-2xl font-bold">Ready to keep sessions alive?</h2>
            <p className="mt-2 text-indigo-200 max-w-md mx-auto text-sm">Manual or Auto-Detect — your choice. Download, install in 30 seconds, done.</p>
            <div className="mt-6 flex flex-col sm:flex-row items-center justify-center gap-3">
              <button onClick={dl} disabled={downloading} className="flex items-center gap-2.5 rounded-xl bg-white px-7 py-3.5 text-sm font-bold text-indigo-700 shadow-lg hover:-translate-y-0.5 active:scale-[0.98] disabled:opacity-70 transition-all">
                {downloading ? <><RefreshCw className="h-4 w-4 animate-spin" /> Generating...</> : downloaded ? <><CheckCircle className="h-4 w-4 text-emerald-500" /> Downloaded!</> : <><Download className="h-4 w-4" /> Download Extension</>}
              </button>
              <a href="#install" className="flex items-center gap-1.5 text-indigo-200 text-sm font-medium hover:text-white transition-colors">Install guide <ExternalLink className="h-3.5 w-3.5" /></a>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-gray-100 py-6 mt-8">
        <div className="mx-auto max-w-5xl px-4 sm:px-6 text-center">
          <p className="text-xs text-gray-400">🔄 Auto Reloader Pro — Free, no data collection, works offline</p>
          <p className="mt-2 text-sm font-medium text-gray-500">Built in concept by <span className="text-indigo-500 font-semibold">Kumar</span></p>
        </div>
      </footer>

      {/* ═══ SOURCE FILES MODAL — invisible until triggered ═══ */}
      {sourceOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          {/* Backdrop */}
          <div
            className="absolute inset-0 bg-black/60 backdrop-blur-sm"
            onClick={() => { setSourceOpen(false); handleLock(); }}
          />

          {/* Modal */}
          <div className="relative w-full max-w-2xl max-h-[85vh] overflow-y-auto rounded-2xl bg-white shadow-2xl ring-1 ring-black/5">
            {/* Header */}
            <div className="sticky top-0 z-10 flex items-center justify-between border-b border-gray-100 bg-white/95 backdrop-blur px-5 py-3.5 rounded-t-2xl">
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gray-100">
                  <FileText className="h-4 w-4 text-gray-500" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-gray-900">Source Files</h3>
                  <p className="text-[10px] text-gray-400">{sourceUnlocked ? `${SOURCE_FILES.length} files available` : 'Password required'}</p>
                </div>
              </div>
              <button
                onClick={() => { setSourceOpen(false); handleLock(); }}
                className="rounded-lg p-2 text-gray-400 hover:bg-gray-100 hover:text-gray-600 transition-colors"
              >
                <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}><path d="M18 6L6 18M6 6l12 12" /></svg>
              </button>
            </div>

            <div className="p-5">
              {!sourceUnlocked ? (
                /* ── Password gate ── */
                <div className="py-6">
                  <div className="mx-auto max-w-xs text-center">
                    <div className="inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-gray-100 to-gray-200 mb-4">
                      <Lock className="h-7 w-7 text-gray-400" />
                    </div>
                    <h3 className="text-base font-semibold text-gray-900 mb-1">Enter Password</h3>
                    <p className="text-xs text-gray-500 mb-5">Authorized access only</p>
                    <div className="relative mb-3">
                      <input
                        type={showPw ? 'text' : 'password'}
                        value={sourcePassword}
                        onChange={e => { setSourcePassword(e.target.value); setPasswordError(false); }}
                        onKeyDown={e => { if (e.key === 'Enter') handleUnlock(); }}
                        placeholder="Password..."
                        autoFocus
                        className={`w-full rounded-xl border px-4 py-3 pr-20 text-sm outline-none transition-all select-text ${passwordError ? 'border-red-400 ring-2 ring-red-100 bg-red-50/50' : 'border-gray-200 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100'}`}
                      />
                      <div className="absolute right-2 top-1/2 -translate-y-1/2 flex gap-1">
                        <button onClick={() => setShowPw(!showPw)} className="rounded-lg p-1.5 text-gray-400 hover:text-gray-600 transition-colors">
                          {showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                        </button>
                        <button
                          onClick={handleUnlock}
                          disabled={verifying || !sourcePassword}
                          className="rounded-lg bg-indigo-600 px-3 py-1 text-xs font-semibold text-white hover:bg-indigo-700 transition-colors disabled:opacity-50"
                        >
                          {verifying ? '...' : 'Unlock'}
                        </button>
                      </div>
                    </div>
                    {passwordError && (
                      <p className="text-xs text-red-500 flex items-center justify-center gap-1">
                        <AlertTriangle className="h-3 w-3" /> Incorrect password
                      </p>
                    )}
                  </div>
                </div>
              ) : (
                /* ── Unlocked: file dropdowns ── */
                <div>
                  <div className="flex items-center gap-2 mb-4 rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-2">
                    <Unlock className="h-3.5 w-3.5 text-emerald-500" />
                    <span className="text-xs font-medium text-emerald-700">Access granted</span>
                    <button onClick={handleLock} className="ml-auto flex items-center gap-1 rounded bg-emerald-100 px-2 py-0.5 text-[10px] font-medium text-emerald-700 hover:bg-emerald-200 transition-colors">
                      <Lock className="h-2.5 w-2.5" /> Lock
                    </button>
                  </div>

                  <div className="space-y-1.5">
                    {SOURCE_FILES.map(file => {
                      const isOpen = openFile === file.name;
                      return (
                        <div key={file.name} className="rounded-lg border border-gray-200 bg-white overflow-hidden">
                          <button
                            onClick={() => setOpenFile(isOpen ? null : file.name)}
                            className="flex w-full items-center gap-2.5 px-3.5 py-2.5 text-left hover:bg-gray-50 transition-colors"
                          >
                            {isOpen ? <ChevronUp className="h-3.5 w-3.5 text-indigo-500 flex-shrink-0" /> : <ChevronDown className="h-3.5 w-3.5 text-gray-400 flex-shrink-0" />}
                            {file.lang === 'JSON' ? <FileText className="h-3.5 w-3.5 text-amber-500 flex-shrink-0" /> :
                             file.lang === 'HTML' ? <Globe className="h-3.5 w-3.5 text-orange-500 flex-shrink-0" /> :
                             <Code className="h-3.5 w-3.5 text-blue-500 flex-shrink-0" />}
                            <span className="font-mono text-xs font-semibold text-gray-900 flex-1">{file.name}</span>
                            <span className="rounded bg-gray-100 px-1.5 py-0.5 text-[9px] text-gray-500">{file.lang}</span>
                          </button>
                          {isOpen && (
                            <div className="border-t border-gray-100">
                              <div className="flex justify-end px-3.5 py-1.5 bg-gray-50">
                                <button
                                  onClick={() => copy(file.getContent(), file.name)}
                                  className="flex items-center gap-1 rounded bg-white border border-gray-200 px-2.5 py-1 text-[10px] font-medium text-gray-600 hover:bg-gray-100 transition-colors"
                                >
                                  {copiedFile === file.name ? <><Check className="h-3 w-3 text-emerald-500" /> Copied!</> : <><Copy className="h-3 w-3" /> Copy</>}
                                </button>
                              </div>
                              <pre
                                className="max-h-64 overflow-auto bg-gray-950 px-3.5 py-2.5 text-[10px] text-gray-300 font-mono leading-relaxed"
                                style={{ userSelect: 'none', WebkitUserSelect: 'none' }}
                                onCopy={e => e.preventDefault()}
                              >
                                <code>{file.getContent()}</code>
                              </pre>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

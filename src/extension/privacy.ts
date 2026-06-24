export const privacyPolicyHtml = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Privacy Policy — Auto Reloader Pro</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 680px; margin: 40px auto; padding: 0 20px; color: #1e293b; line-height: 1.7; }
    h1 { font-size: 24px; margin-bottom: 8px; }
    h2 { font-size: 18px; margin-top: 28px; color: #334155; }
    p, li { font-size: 14px; color: #475569; }
    ul { padding-left: 20px; }
    .date { font-size: 12px; color: #94a3b8; }
  </style>
</head>
<body>
  <h1>Privacy Policy</h1>
  <p><strong>Auto Reloader Pro</strong> — Chrome Extension</p>
  <p class="date">Last updated: July 2026</p>

  <h2>Summary</h2>
  <p>Auto Reloader Pro does <strong>not collect, transmit, or share any user data</strong>. All data stays on your device.</p>

  <h2>Data We Collect</h2>
  <p><strong>None.</strong> This extension does not collect any personal data, browsing history, analytics, or usage statistics.</p>

  <h2>Data Stored Locally</h2>
  <p>The extension stores the following data in your browser's local storage (chrome.storage.local) to function properly:</p>
  <ul>
    <li><strong>Tab reload settings</strong> — which tabs are being reloaded, their interval, and reload count</li>
    <li><strong>Watchlist entries</strong> — domain patterns you have added for auto-detect mode</li>
    <li><strong>Preferences</strong> — your chosen operating mode (Manual or Auto-Detect)</li>
  </ul>
  <p>This data never leaves your browser. It is not transmitted to any server, third party, or external service.</p>

  <h2>Permissions Used</h2>
  <ul>
    <li><strong>tabs</strong> — Required to read the current tab's title and URL (for display in the popup) and to call chrome.tabs.reload() to refresh tabs.</li>
    <li><strong>alarms</strong> — Required to schedule periodic tab reloads for intervals of 60 seconds or longer.</li>
    <li><strong>storage</strong> — Required to save your reload settings, watchlist, and preferences locally on your device.</li>
    <li><strong>offscreen</strong> — Required to create an offscreen document that runs sub-minute timers reliably, since Chrome service workers can be terminated during idle periods.</li>
  </ul>

  <h2>Third-Party Services</h2>
  <p>This extension does not use any third-party services, APIs, analytics tools, or advertising networks.</p>

  <h2>Data Sharing</h2>
  <p>We do not transfer, sell, or share any user data with any third party, for any reason.</p>

  <h2>Compliance</h2>
  <p>The use of information received from Chrome APIs adheres to the <a href="https://developer.chrome.com/docs/webstore/program-policies/" target="_blank">Chrome Web Store User Data Policy</a>, including the Limited Use requirements.</p>

  <h2>Changes to This Policy</h2>
  <p>If we update this policy, the changes will be included in a new version of the extension. The "last updated" date above will be revised.</p>

  <h2>Contact</h2>
  <p>If you have questions about this privacy policy, you can reach us via the Chrome Web Store support page for this extension.</p>
</body>
</html>`;

export const manifest = `{
  "manifest_version": 3,
  "name": "Auto Reloader Pro",
  "version": "3.0.0",
  "description": "Automatically reload browser tabs at custom intervals to keep sessions alive. Manual mode for a single tab or Auto-Detect mode with a custom watchlist.",
  "permissions": [
    "alarms",
    "storage",
    "tabs"
  ],
  "optional_permissions": [
    "offscreen"
  ],
  "action": {
    "default_popup": "popup.html",
    "default_icon": {
      "16": "icons/icon16.png",
      "48": "icons/icon48.png",
      "128": "icons/icon128.png"
    },
    "default_title": "Auto Reloader Pro"
  },
  "icons": {
    "16": "icons/icon16.png",
    "48": "icons/icon48.png",
    "128": "icons/icon128.png"
  },
  "background": {
    "service_worker": "background.js"
  }
}`;

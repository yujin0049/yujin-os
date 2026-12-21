// System monitor service worker: the app shell works offline; live data
// needs grokbotd, history comes from IndexedDB.
const CACHE = "sysmon-v6";
const SHELL = ["./", "index.html", "app.js", "style.css", "icon.svg", "manifest.json", "/_grokbot/tokens.css", "/_grokbot/base.css", "/_grokbot/mascot.js", "/_grokbot/sw-shell.js"];
importScripts("/_grokbot/sw-shell.js");

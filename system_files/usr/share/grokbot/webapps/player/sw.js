// App shell cache so the app opens without grokbotd; OS API calls are never cached.
const CACHE = "player-v6";
const SHELL = ["./", "index.html", "app.js", "style.css", "icon.svg", "manifest.json", "player.css", "i-play.svg", "i-pause.svg", "i-prev.svg", "i-next.svg", "/_grokbot/tokens.css", "/_grokbot/base.css", "/_grokbot/mascot.js", "/_grokbot/sw-shell.js"];
importScripts("/_grokbot/sw-shell.js");

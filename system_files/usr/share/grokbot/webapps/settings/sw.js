// Settings app shell cache: the window opens (with an offline notice)
// even when grokbotd is down. OS API calls are never cached.
const CACHE = "settings-v8";
const SHELL = ["./", "index.html", "app.js", "i18n.js", "style.css", "/_grokbot/tokens.css", "/_grokbot/base.css", "/_grokbot/mascot.js", "/_grokbot/sw-shell.js"];
const MATCH_OPTS = { ignoreSearch: true };
importScripts("/_grokbot/sw-shell.js");

#!/bin/bash
# Smoke checks for session, kiosk, desktop and helper scripts that the
# other shell tests do not start. No display, sway or Firefox required.
set -euo pipefail

root=$(cd "$(dirname "$0")/.." && pwd)
# shellcheck source=tests/assert.sh
source "${root}/tests/assert.sh"
bin="${root}/system_files/usr/local/bin"
lib="${root}/system_files/usr/lib/grokbot"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

# Every shipped user command parses.
for script in "$bin"/grokbot-*; do
    bash -n "$script"
done
bash -n "${lib}/common.sh"
bash -n "${lib}/lock-setpin.sh"

PYTHONPYCACHEPREFIX="${tmp}/pyc" python3 -m py_compile \
    "${lib}/grokbot-alttab.py" \
    "${lib}/grokbot-dock.py" \
    "${lib}/grokbot_consent.py" \
    "${lib}/grokbot_health.py" \
    "${lib}/grokbot_mascot.py" \
    "${lib}/grokbot_os_cli.py" \
    "${lib}/grokbot_status.py" \
    "${lib}/grokbot_update.py" \
    "${lib}/flatpak_consent.py"

# Login shell: non-tty1 falls through to bash; tty1 path starts sway.
assert_contains "${bin}/grokbot-session" 'exec /bin/bash --login'
assert_contains "${bin}/grokbot-session" "exec sway"
assert_contains "${bin}/grokbot-session" "XDG_DATA_DIRS"
assert_contains "${root}/system_files/etc/sway/config" "grokbot-desktop"
assert_contains "${root}/system_files/etc/sway/config" "grokbot-dock"
assert_contains "${root}/system_files/etc/sway/config" "grokbot-idle"
assert_contains "${root}/system_files/etc/sway/config" "grokbot-alttab.py"

# Kiosk respawns the UI.
assert_contains "${bin}/grokbot-kiosk" "while true"
assert_contains "${bin}/grokbot-kiosk" "grokbot-launch"
assert_contains "${bin}/grokbot-kiosk" "sleep 1"

# Desktop never draws icons; wallpaper loop restarts swaybg.
assert_contains "${bin}/grokbot-desktop" "swaybg"
assert_contains "${bin}/grokbot-desktop" "No icons are ever drawn here"
if grep -nEi 'desktop.?icon|gtk.?icon' "${bin}/grokbot-desktop"; then
    fail "grokbot-desktop must not place icons on the desktop"
fi

# Night light exits cleanly when unset.
HOME="${tmp}/home" XDG_CONFIG_HOME="${tmp}/cfg" "${bin}/grokbot-nightlight"
mkdir -p "${tmp}/cfg/grokbot"
printf '%s\n' '{"enabled": false, "temperature": 4000}' >"${tmp}/cfg/grokbot/nightlight.json"
HOME="${tmp}/home" XDG_CONFIG_HOME="${tmp}/cfg" "${bin}/grokbot-nightlight"

# Settings and web-app launchers keep their print/usage contracts.
out=$(GROKBOT_SETTINGS_PRINT=1 "${bin}/grokbot-settings")
assert_eq "$out" "http://settings.app.localhost:7311/"
if GROKBOT_SETTINGS_PRINT=1 "${bin}/grokbot-settings" "BAD PAGE" >/dev/null 2>&1; then
    fail "grokbot-settings accepted an invalid page"
fi
if "${bin}/grokbot-webapp" >/dev/null 2>&1; then
    fail "grokbot-webapp accepted a missing id"
fi

# CLI help and version do not need a running daemon. --help exits 2.
help=$(PYTHONPATH="${lib}" python3 "${lib}/grokbot_os_cli.py" --help 2>&1 || true)
[[ "$help" == *"grokbot-os"* || "$help" == *"usage"* || "$help" == *"Usage"* || "$help" == *"windows"* ]] || fail "grokbot-os --help printed nothing useful"
ver=$(PYTHONPATH="${lib}" python3 "${lib}/grokbot_os_cli.py" --version)
[[ -n "$ver" ]] || fail "grokbot-os --version printed nothing"

# Schema methods all have backends.
GROKBOT_API_SCHEMA="${root}/system_files/usr/share/grokbot/api/os-api.schema.json" \
PYTHONPATH="${lib}" python3 - <<'PY'
from grokbotd import rpc, schema
rpc.Dispatcher(schema.load())
print("dispatcher ok")
PY

echo "PASS test-session-smoke.sh"

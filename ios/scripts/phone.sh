#!/bin/bash
# Builds the app and puts it on an iPhone that is plugged into this Mac. No paid account: a free one's copy opens for 7 days,
# and then this is run again.
#   ios/scripts/phone.sh            the phone that is plugged in, and the account Xcode is signed in to
#   TEAM=ABCDE12345 ios/scripts/phone.sh
# It has an identifier of its own (APP_ID), so that the league's is still free for the paid account.
# It is built as a release is, with the speed test in Settings.
# Where Apple's profile has no App Group in it, the app is built without one, and only its widgets have nothing to show.
set -euo pipefail
ME=$0
cd "$(dirname "$0")/.."
ID=${APP_ID:-com.sujeff.ceeemcee.home}
stop() { echo "$1" >&2; exit 1; }
WORK=$(mktemp -d); trap 'rm -rf "$WORK"' EXIT

# xcode-select can point to the Command Line Tools, which can't build an app.
if ! xcodebuild -version > /dev/null 2>&1 && [ -d /Applications/Xcode.app ]; then export DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer; fi
VERSION=$(xcodebuild -version 2>/dev/null | sed -n 's/^Xcode \([0-9]*\).*/\1/p') || true
[ "${VERSION:-0}" -ge 27 ] || stop "This needs Xcode 27 or later. Install it from the App Store, open it once, then run this again."

cat > "$WORK/teams.py" <<'PY'
import plistlib, sys
def teams(x):
    if isinstance(x, dict):
        if isinstance(x.get("teamID"), str): yield x["teamID"]
        for v in x.values(): yield from teams(v)
    elif isinstance(x, list):
        for v in x: yield from teams(v)
kept = plistlib.load(open(sys.argv[1], "rb"))
print("\n".join(dict.fromkeys(t for k in ("IDEProvisioningTeamByIdentifier", "IDEProvisioningTeams") for t in teams(kept.get(k)))))
PY
cat > "$WORK/phones.py" <<'PY'
import json, sys
for d in json.load(open(sys.argv[1]))["result"]["devices"]:
    has, now, link = d.get("hardwareProperties", {}), d.get("deviceProperties", {}), d.get("connectionProperties", {})
    if has.get("deviceType") == "iPhone" and has.get("reality") == "physical" and link.get("tunnelState") != "unavailable":
        print(has["udid"], now.get("developerModeStatus", "unknown"), now.get("osVersionNumber", "0"), now.get("name", "iPhone"))
PY

if [ -z "${TEAM:-}" ]; then
  defaults export com.apple.dt.Xcode "$WORK/xcode.plist"
  TEAM=$(python3 "$WORK/teams.py" "$WORK/xcode.plist")
fi
[ -n "$TEAM" ] || stop "Xcode isn't signed in. In Xcode, open Settings > Apple Accounts, add your Apple Account, then run this again."
[ "$(echo "$TEAM" | wc -l)" -eq 1 ] || stop "Xcode has more than one team. Choose one of these, and run TEAM=<its ID> $ME:
$TEAM"

xcrun devicectl list devices --json-output "$WORK/devices.json" > /dev/null
PHONE=$(python3 "$WORK/phones.py" "$WORK/devices.json")
[ -n "$PHONE" ] || stop "No iPhone was found. Plug it in, unlock it, tap Trust, then run this again."
[ "$(echo "$PHONE" | wc -l)" -eq 1 ] || stop "More than one iPhone was found. Unplug all but one, then run this again."
read -r UDID MODE SYSTEM NAME <<< "$PHONE"
[ "${SYSTEM%%.*}" -ge 27 ] || stop "$NAME has iOS $SYSTEM, and the app needs iOS 27. Update it in Settings > General > Software Update."
[ "$MODE" != disabled ] || stop "Turn on Developer Mode on $NAME, in Settings > Privacy & Security, let it restart, then run this again."

echo "Building for $NAME. The first build takes some minutes."
LOG=/tmp/ceeemcee-phone.log
build() {
  xcodebuild build -project CeeEmCee.xcodeproj -scheme CeeEmCee -configuration Timings -destination "id=$UDID" -derivedDataPath "$HOME/Library/Caches/ceeemcee-phone" \
    -allowProvisioningUpdates -allowProvisioningDeviceRegistration DEVELOPMENT_TEAM="$TEAM" APP_ID="$ID" "$@" > "$LOG" 2>&1
}
if ! build; then
  grep -qiE 'error:.*(app group|application-groups|group\.)' "$LOG" || { grep -E 'error:' "$LOG" | sort -u | head -20 >&2; stop "It didn't build. The whole log is $LOG."; }
  echo "Apple's profile has no App Group in it, so this copy is built without one, and its widgets stay empty. To have them, at developer.apple.com/account, under Identifiers, add the App Group group.$ID and choose it for $ID and $ID.widgets, then run this again."
  build CODE_SIGN_ENTITLEMENTS= || { grep -E 'error:' "$LOG" | sort -u | head -20 >&2; stop "It didn't build. The whole log is $LOG."; }
fi
xcrun devicectl device install app --device "$UDID" "$HOME/Library/Caches/ceeemcee-phone/Build/Products/Timings-iphoneos/CeeEmCee.app" > /dev/null
echo "CeeEmCee is on $NAME."
if ! xcrun devicectl device process launch --device "$UDID" "$ID" > "$WORK/open.log" 2>&1; then
  if grep -qi locked "$WORK/open.log"; then echo "$NAME is locked. Unlock it and open the app there."
  else echo "If it won't open, trust your account on $NAME, in Settings > General > VPN & Device Management."; fi
fi

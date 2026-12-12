#!/bin/bash
# Screenshots of the app on the iOS Simulator, in demo mode (Sources/Core/Demo.swift), so a
# design change can be looked at without an iPhone. Run from ios/ after `xcodegen generate`.
#   tools/screens.sh <output-dir> <screen>...
set -euo pipefail
OUT=$1; shift
mkdir -p "$OUT"

xcodebuild -project GRAM.xcodeproj -target GRAM -configuration Debug -sdk iphonesimulator \
  SYMROOT="$PWD/build-sim" CODE_SIGNING_ALLOWED=NO build > build-sim.log 2>&1 || {
  grep -E "error:" build-sim.log | sort -u | head -40; exit 1; }
APP=build-sim/Debug-iphonesimulator/GRAM.app

# The newest iPhone "Pro" the installed runtimes offer.
UDID=$(xcrun simctl list devices available -j | python3 -c '
import json, sys, re
data = json.load(sys.stdin)["devices"]
best = None
for runtime, devices in data.items():
    if "iOS" not in runtime:
        continue
    version = tuple(int(x) for x in re.findall(r"\d+", runtime.split("iOS")[-1])[:2])
    for device in devices:
        if re.fullmatch(r"iPhone \d+ Pro", device["name"]):
            key = (version, device["name"])
            if best is None or key > best[0]:
                best = (key, device["udid"])
print(best[1] if best else "")
')
[ -n "$UDID" ] || { xcrun simctl list devices available; exit 1; }
xcrun simctl list devices available | grep "$UDID"
# This is a disposable hosted simulator. Exercise the software keyboard in the chat.
defaults write com.apple.iphonesimulator ConnectHardwareKeyboard -bool false
xcrun simctl boot "$UDID" || true
xcrun simctl bootstatus "$UDID" -b
xcrun simctl ui "$UDID" appearance dark || true
xcrun simctl spawn "$UDID" defaults write com.apple.keyboard.preferences DidShowContinuousPathIntroduction -bool true || true
xcrun simctl status_bar "$UDID" override --time "9:41" --batteryState charged --batteryLevel 100 --cellularBars 4 || true
xcrun simctl install "$UDID" "$APP"

swiftc tools/CheckScreen.swift -o "$PWD/build-sim/check-screen"
for screen in "$@"; do
  xcrun simctl launch --terminate-running-process "$UDID" xyz.imlarp.gram.ios -GRAMDemo -GRAMScreen "$screen" > /dev/null
  sleep 6
  for attempt in 1 2 3 4; do
    xcrun simctl io "$UDID" screenshot --type=png "$OUT/$screen.png" > /dev/null 2>&1
    if "$PWD/build-sim/check-screen" "$OUT/$screen.png"; then break; fi
    if [ "$attempt" -eq 4 ]; then
      echo "::error::Empty content in $screen after four captures"
      exit 1
    fi
    echo "Waiting for $screen to draw"
    sleep 4
  done
  echo "shot $screen"
done

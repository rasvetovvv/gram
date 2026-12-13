#!/bin/bash
set -euo pipefail

xcodegen generate --spec interaction.yml
UDID=$(xcrun simctl list devices available -j | python3 -c '
import json, sys, re
devices = json.load(sys.stdin)["devices"]
candidates = [(tuple(map(int, re.findall(r"\d+", sdk.split("iOS")[-1]))), choice["name"], choice["udid"])
              for sdk, rows in devices.items() if "iOS" in sdk for choice in rows
              if re.fullmatch(r"iPhone \d+ Pro", choice["name"])]
print(max(candidates)[2])
')
defaults write com.apple.iphonesimulator ConnectHardwareKeyboard -bool false
xcrun simctl boot "$UDID" || true
xcrun simctl bootstatus "$UDID" -b
xcrun simctl ui "$UDID" appearance dark
xcrun simctl spawn "$UDID" defaults write com.apple.keyboard.preferences DidShowContinuousPathIntroduction -bool true || true
result="$RUNNER_TEMP/Interactions.xcresult"
status=0
# First install and cold boot can outlast the UI testing launch timeout on a fresh runner.
# Build once, verify the first frame and then start the test runner with those same products.
products="$RUNNER_TEMP/GRAMDerived"
build=(xcodebuild -project GRAM.xcodeproj -scheme GRAMInteractions -destination "id=$UDID"
  -derivedDataPath "$products" -parallel-testing-enabled NO
  CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO)
"${build[@]}" build-for-testing > interaction.log 2>&1 || { tail -30 interaction.log; exit 1; }
xcrun simctl install "$UDID" "$products/Build/Products/Debug-iphonesimulator/GRAM.app"
swiftc tools/CheckScreen.swift -o "$RUNNER_TEMP/check-screen"
xcrun simctl launch "$UDID" xyz.imlarp.gram.ios -GRAMDemo -GRAMScreen launcher
for attempt in {1..20}; do
  sleep 3
  xcrun simctl io "$UDID" screenshot --type=png "$RUNNER_TEMP/launcher.png" > /dev/null 2>&1
  if "$RUNNER_TEMP/check-screen" "$RUNNER_TEMP/launcher.png"; then break; fi
  if [ "$attempt" -eq 20 ]; then echo "::error::Launcher did not render"; exit 1; fi
done
xcrun simctl terminate "$UDID" xyz.imlarp.gram.ios
"${build[@]}" -resultBundlePath "$result" test-without-building >> interaction.log 2>&1 || status=$?
grep -E 'error:|Keyboard gap|Photo frame|Test [Cc]ase|Executed [0-9]+|TEST (SUCCEEDED|FAILED)' interaction.log | tail -40 || true
if [ -d "$result" ]; then
  xcrun xcresulttool export attachments --path "$result" --output-path interaction-shots || true
fi
if [ "$status" -ne 0 ]; then tail -25 interaction.log; fi
exit "$status"

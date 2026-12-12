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
xcodebuild -project GRAM.xcodeproj -scheme GRAMInteractions -destination "id=$UDID" \
  -parallel-testing-enabled NO -resultBundlePath "$result" \
  CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO test > interaction.log 2>&1 || status=$?
grep -E 'error:|Keyboard gap|Photo frame|Test [Cc]ase|Executed [0-9]+|TEST (SUCCEEDED|FAILED)' interaction.log | tail -40 || true
if [ -d "$result" ]; then
  xcrun xcresulttool export attachments --path "$result" --output-path interaction-shots || true
fi
if [ "$status" -ne 0 ]; then tail -25 interaction.log; fi
exit "$status"

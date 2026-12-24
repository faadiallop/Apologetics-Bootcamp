#!/usr/bin/env bash
# Starts a virtual iPhone on a GitHub macOS runner. Its microphone is the Mac's, which hears what the Mac plays.
set -euo pipefail
mkdir -p phone-out
xcodebuild -version
udid="$(xcrun simctl list devices available -j | python3 -c '
import json, re, sys
found = [(tuple(map(int, re.findall(r"\d+", runtime.split("iOS-")[1]))), d["name"], d["udid"])
         for runtime, devices in json.load(sys.stdin)["devices"].items() if "iOS-" in runtime
         for d in devices if re.fullmatch(r"iPhone \d+", d["name"])]
version, name, udid = max(found)
print(name, "iOS", ".".join(map(str, version)), file=sys.stderr)
print(udid)')"
echo "IPHONE_UDID=$udid" >> "$GITHUB_ENV"

echo "== sound"
command -v SwitchAudioSource sox || true
SwitchAudioSource -a || true
sqlite3 "$HOME/Library/Application Support/com.apple.TCC/TCC.db" "select client, auth_value from access where service='kTCCServiceMicrophone'" || true
if ! SwitchAudioSource -a 2>/dev/null | grep -q BlackHole; then brew install --quiet switchaudio-osx sox blackhole-2ch; sudo killall coreaudiod || true; sleep 3; fi
SwitchAudioSource -a
SwitchAudioSource -t output -s "BlackHole 2ch"; SwitchAudioSource -t input -s "BlackHole 2ch"
osascript -e 'set volume output volume 100' -e 'set volume input volume 100' || true

echo "== phone"
began=$SECONDS
xcrun simctl boot "$udid"
xcrun simctl bootstatus "$udid" -b | tail -1
echo "Phone started in $((SECONDS - began)) seconds"
xcrun simctl privacy "$udid" grant microphone com.apple.mobilesafari || true

(cd phone && node node_modules/appium-xcuitest-driver/scripts/download-wda.mjs --kind=sim --platform=iOS --outdir="$PWD/wda")
app="$(find "$PWD/phone/wda" -maxdepth 3 -name '*.app' | head -1)"
echo "WDA_APP=$app" | tee -a "$GITHUB_ENV"

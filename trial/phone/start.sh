#!/usr/bin/env bash
# Starts a virtual phone whose microphone hears whatever is played into the sound device "mic_in",
# and whose loudspeaker plays into the sound device "speaker".
set -euo pipefail
export XDG_RUNTIME_DIR="${XDG_RUNTIME_DIR:-/tmp/runtime-$USER}"
mkdir -p "$XDG_RUNTIME_DIR" phone-out && chmod 700 "$XDG_RUNTIME_DIR"
echo "XDG_RUNTIME_DIR=$XDG_RUNTIME_DIR" >> "$GITHUB_ENV"
echo "$ANDROID_HOME/platform-tools" >> "$GITHUB_PATH"
export PATH="$ANDROID_HOME/cmdline-tools/latest/bin:$ANDROID_HOME/emulator:$ANDROID_HOME/platform-tools:$PATH"

export ANDROID_AVD_HOME="$HOME/avd"
mkdir -p "$ANDROID_AVD_HOME"
pulseaudio --start --exit-idle-time=-1
pactl load-module module-null-sink sink_name=mic_in
pactl load-module module-remap-source master=mic_in.monitor source_name=phone_mic
pactl load-module module-null-sink sink_name=speaker
pactl set-default-sink speaker
pactl set-default-source phone_mic

echo no | avdmanager create avd -n phone -k "$IMAGE" -d pixel_7 > /dev/null
config="$ANDROID_AVD_HOME/phone.avd/config.ini"
printf 'hw.audioInput=yes\nhw.audioOutput=yes\nhw.keyboard=no\nhw.ramSize=4096\nhw.cpu.ncore=4\n' >> "$config"

emulator -version | head -1
emulator -accel-check
began=$SECONDS
nohup emulator -avd phone -no-window -no-snapshot -no-boot-anim -gpu swiftshader_indirect -allow-host-audio \
  > phone-out/emulator.log 2>&1 &
adb wait-for-device
until [ "$(adb shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = 1 ]; do
  [ $((SECONDS - began)) -lt 420 ] || { tail -50 phone-out/emulator.log; exit 1; }
  sleep 2
done
echo "Phone started in $((SECONDS - began)) seconds"
adb shell svc power stayon true
adb shell input keyevent 82
adb shell am set-debug-app --persistent com.android.chrome
adb shell dumpsys package com.android.chrome | grep -m1 versionName
adb shell dumpsys package com.google.android.tts | grep -m1 versionName || echo "No Google text-to-speech app"

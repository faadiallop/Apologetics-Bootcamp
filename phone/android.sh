#!/usr/bin/env bash
# Starts a virtual Android phone on a GitHub Linux runner. Its microphone hears what is played into the sound device "mic_in".
set -euo pipefail
image="system-images;android-${ANDROID_VERSION:-36};google_apis;x86_64"
mkdir -p phone-out
export ANDROID_AVD_HOME="$HOME/avd" PATH="$ANDROID_HOME/cmdline-tools/latest/bin:$ANDROID_HOME/emulator:$ANDROID_HOME/platform-tools:$PATH"
mkdir -p "$ANDROID_AVD_HOME"
echo "$ANDROID_HOME/platform-tools" >> "$GITHUB_PATH"

echo 'KERNEL=="kvm", GROUP="kvm", MODE="0666", OPTIONS+="static_node=kvm"' | sudo tee /etc/udev/rules.d/99-kvm4all.rules > /dev/null
sudo udevadm control --reload-rules
sudo udevadm trigger --name-match=kvm

(yes || true) | sdkmanager --licenses > /dev/null
sdkmanager --install platform-tools emulator "$image" > phone-out/sdkmanager.log 2>&1 &
installing=$!
sudo apt-get update -q > /dev/null && sudo apt-get install -y -q pulseaudio pulseaudio-utils > /dev/null
wait "$installing"

pulseaudio --start --exit-idle-time=-1
pactl load-module module-null-sink sink_name=mic_in > /dev/null
pactl load-module module-remap-source master=mic_in.monitor source_name=phone_mic > /dev/null
pactl load-module module-null-sink sink_name=speaker > /dev/null
pactl load-module module-native-protocol-tcp auth-anonymous=1 listen=127.0.0.1 > /dev/null
pactl set-default-sink speaker
pactl set-default-source phone_mic

echo no | avdmanager create avd -n phone -k "$image" -d pixel_7 > /dev/null
printf 'hw.audioInput=yes\nhw.audioOutput=yes\nhw.keyboard=no\nhw.ramSize=4096\nhw.cpu.ncore=4\n' >> "$ANDROID_AVD_HOME/phone.avd/config.ini"

began=$SECONDS
PULSE_SERVER=tcp:127.0.0.1:4713 nohup emulator -avd phone -no-window -no-snapshot -no-boot-anim -gpu swiftshader_indirect -allow-host-audio \
  > phone-out/emulator.log 2>&1 &
adb wait-for-device
until [ "$(adb shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = 1 ]; do
  [ $((SECONDS - began)) -lt 300 ] || { tail -50 phone-out/emulator.log; exit 1; }
  sleep 2
done
echo "Phone started in $((SECONDS - began)) seconds"
adb shell svc power stayon true
adb shell input keyevent 82
adb shell dumpsys package com.android.chrome | grep -m1 versionName
grep -iE "audio|PA context" phone-out/emulator.log || true
pactl list short source-outputs; pactl list short sink-inputs

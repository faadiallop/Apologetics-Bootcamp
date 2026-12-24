#!/usr/bin/env python3
"""Speaks each line of clips.json into a WAV file (16 kHz, one channel) beside it.

  pip install piper-tts==1.9.2
  python3 phone/clips/make.py VOICE.onnx     # the voice's .onnx.json must lie beside it
  python3 phone/clips/make.py --check        # only checks the lines and the files; needs nothing installed

The voice comes from https://huggingface.co/rhasspy/piper-voices (en/en_US/ljspeech/medium).
"""
import json
import subprocess
import sys
import wave
from pathlib import Path

here = Path(__file__).resolve().parent
repo = here.parent.parent
clips = json.loads((here / "clips.json").read_text(encoding="utf8"))["clips"]

for clip in clips:
    source = (repo / clip["from"]).read_text(encoding="utf8")
    if clip["text"] not in source and json.dumps(clip["text"], ensure_ascii=False)[1:-1] not in source:
        sys.exit(f'{clip["name"]}: the line is no longer in {clip["from"]}')

if sys.argv[1:] == ["--check"]:
    for clip in clips:
        with wave.open(str(here / f'{clip["name"]}.wav')) as w:
            if (w.getframerate(), w.getnchannels(), w.getsampwidth()) != (16000, 1, 2):
                sys.exit(f'{clip["name"]}.wav is not 16 kHz, one channel, 16 bit')
    print(f"{len(clips)} clips, each a line a test uses")
    sys.exit()

if len(sys.argv) != 2:
    sys.exit(__doc__)
from piper_tts import PiperVoice

voice = PiperVoice.load(sys.argv[1])
for clip in clips:
    raw = here / "raw.wav"
    with wave.open(str(raw), "wb") as w:
        voice.synthesize_wav(clip["text"], w)
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", raw, "-ar", "16000", "-ac", "1", "-c:a", "pcm_s16le", "-map_metadata", "-1", "-fflags", "+bitexact",
                    here / f'{clip["name"]}.wav'], check=True)
    raw.unlink()
    print(clip["name"])

"""Local narration with the Kokoro neural voice. Nothing leaves this machine.

Each sentence is synthesised once and cached by (voice, speed, text), so editing
a script only re-voices the sentences that changed.
"""
import hashlib
import json
import os
import re
from pathlib import Path

import numpy as np
import soundfile as sf

ROOT = Path(__file__).resolve().parent.parent
CACHE = ROOT / ".cache" / "tts"
RATE = 24000
VOICE = os.environ.get("TUTORIAL_VOICE", "af_heart")
SPEED = float(os.environ.get("TUTORIAL_SPEED", "0.93"))
MODEL_DIRS = [ROOT / "models", Path.home() / ".cache" / "hyperframes" / "tts"]

_model = None


def find_model():
    for base in MODEL_DIRS:
        for sub in ("", "models"):
            model = base / sub / "kokoro-v1.0.onnx"
            for vsub in ("", "voices"):
                voices = base / vsub / "voices-v1.0.bin"
                if model.exists() and voices.exists():
                    return str(model), str(voices)
    raise SystemExit("Kokoro model not found. Put kokoro-v1.0.onnx and voices-v1.0.bin in tutorials/models/ "
                     "(see tutorials/README.md). No other voice is substituted.")


def spoken(text):
    """What the voice should read, where that differs from what captions show."""
    text = re.sub(r"[`*]", "", text)
    for pattern, replacement in json.loads((ROOT / "pronounce.json").read_text()):
        text = re.sub(pattern, replacement, text)
    return text


def sentences(text):
    return [s for s in re.split(r"(?<=[.!?])\s+(?=[\"'`A-Z0-9])", text.strip()) if s]


def synth(sentence):
    """Return mono float32 audio at 24 kHz for one sentence."""
    global _model
    words = spoken(sentence)
    key = hashlib.sha1(f"{VOICE}|{SPEED}|{words}".encode()).hexdigest()
    path = CACHE / f"{key}.wav"
    if path.exists():
        audio, _ = sf.read(path, dtype="float32")
        return audio
    if _model is None:
        from kokoro_onnx import Kokoro
        _model = Kokoro(*find_model())
    audio, rate = _model.create(words, voice=VOICE, speed=SPEED, lang="en-us")
    assert rate == RATE
    CACHE.mkdir(parents=True, exist_ok=True)
    partial = CACHE / f"{key}.{os.getpid()}.tmp.wav"
    sf.write(partial, audio, RATE, subtype="PCM_16")
    partial.replace(path)
    return np.asarray(audio, dtype="float32")

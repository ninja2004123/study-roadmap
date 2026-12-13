"""Render scenes to an MP4 with narration, captions and chapters."""
import subprocess
import tempfile
from pathlib import Path

import numpy as np
import soundfile as sf

from . import scenes as scene_html
from . import voice

FPS = 30
TRANSITION = 10                         # frames for each change on screen
SAMPLES_PER_FRAME = voice.RATE // FPS
LEAD, BETWEEN, AFTER_BEAT, AFTER_SCENE = 0.15, 0.16, 0.35, 0.6
TYPE_SPEED, TYPE_HOLD = 38, 2          # characters a second; video frames per typed picture


def silence(seconds):
    return np.zeros(int(seconds * voice.RATE), dtype="float32")


def beat_audio(text, last):
    """Audio for one beat plus the start/end of each sentence inside it."""
    parts, cues, position = [silence(LEAD)], [], LEAD
    lines = voice.sentences(text)
    for index, sentence in enumerate(lines):
        audio = voice.synth(sentence)
        length = len(audio) / voice.RATE
        cues.append((position, position + length, sentence))
        gap = BETWEEN if index < len(lines) - 1 else (AFTER_SCENE if last else AFTER_BEAT)
        parts += [audio, silence(gap)]
        position += length + gap
    audio = np.concatenate(parts)
    frames = max(TRANSITION + 1, int(np.ceil(len(audio) / SAMPLES_PER_FRAME)))
    padded = np.zeros(frames * SAMPLES_PER_FRAME, dtype="float32")
    padded[:len(audio)] = audio
    return padded, frames, cues


def stamp(seconds, comma=False):
    ms = int(round(seconds * 1000))
    h, ms = divmod(ms, 3_600_000)
    m, ms = divmod(ms, 60_000)
    s, ms = divmod(ms, 1000)
    return f"{h:02}:{m:02}:{s:02}{',' if comma else '.'}{ms:03}"


def wrap(text, width=52):
    text = text.replace("`", "").replace("**", "")
    lines, current = [], ""
    for word in text.split():
        if current and len(current) + len(word) + 1 > width:
            lines.append(current)
            current = word
        else:
            current = f"{current} {word}".strip()
    return lines + [current]


def captions(cues):
    """Split long sentences into captions of at most two lines, evenly sized."""
    out = []
    for start, end, text in cues:
        words = text.replace("`", "").replace("**", "").split()
        total = len(" ".join(words))
        count = max(1, -(-total // 92))
        chunks, current, done = [], [], 0
        for word in words:
            current.append(word)
            done += len(word) + 1
            if done >= total * (len(chunks) + 1) / count and len(chunks) < count - 1:
                chunks.append(" ".join(current))
                current = []
        chunks.append(" ".join(current))
        at = start
        for chunk in filter(None, chunks):
            length = (end - start) * len(chunk) / total
            out.append((at, at + length, "\n".join(wrap(chunk))))
            at += length
    return out


def meta_escape(text):
    return "".join("\\" + c if c in "=;#\\\n" else c for c in text)


def render(browser_page, tutorial_scenes, meta, out_dir, source_name):
    """Write video.mp4, captions.vtt/.srt and poster.jpg. Returns (duration, chapters)."""
    out_dir.mkdir(parents=True, exist_ok=True)
    cache = voice.ROOT / ".cache" / "frames"
    cache.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=cache) as work:
        work = Path(work)
        timeline, audio, cues, chapters, frame_no, shot_no = [], [], [], [], 0, 0
        poster = None
        for scene in tutorial_scenes:
            browser_page.set_content(scene_html.page(scene, meta, source_name))
            if scene.chapter:
                chapters.append((frame_no / FPS, scene.chapter))
            for index, beat in enumerate(scene.beats):
                sound, frames, inner = beat_audio(beat.text, index == len(scene.beats) - 1)
                start = frame_no / FPS
                cues += [(start + a, start + b, t) for a, b, t in inner]
                audio.append(sound)
                length = 0
                if meta.get("typing") and scene.kind == "code":
                    length = browser_page.evaluate("b => window.typeLength(b)", index)
                # type at a steady speed, faster if the narration is too short for that
                room = max(0, int((frames - TRANSITION) * .9) // TYPE_HOLD)
                strokes = min(room, int(np.ceil(length / TYPE_SPEED * FPS / TYPE_HOLD)))
                pictures = [("setState", step / TRANSITION) for step in range(1, TRANSITION + 1)]
                pictures += [("type", step / strokes) for step in range(1, strokes + 1)]
                spent = 0
                for number, (kind, at) in enumerate(pictures, 1):
                    if kind == "setState":
                        browser_page.evaluate("([b, t]) => window.setState(b, t)", [index, at])
                        if length:
                            browser_page.evaluate("b => window.setTyped(b, 0)", index)
                        hold = 1
                    else:
                        browser_page.evaluate("([b, n]) => window.setTyped(b, n)", [index, round(length * at)])
                        hold = TYPE_HOLD
                    if number == len(pictures):
                        hold = frames - spent
                    shot = work / f"{shot_no:06}.jpg"
                    browser_page.screenshot(path=shot, type="jpeg", quality=93)
                    timeline.append((shot.name, hold / FPS))
                    spent += hold
                    shot_no += 1
                if scene.kind == "title":
                    poster = work / f"{shot_no - 1:06}.jpg"
                frame_no += frames
        duration = frame_no / FPS
        if not chapters or chapters[0][0] > 0:
            chapters.insert(0, (0.0, "Introduction"))

        (work / "list.txt").write_text("".join(f"file {n}\nduration {d:.6f}\n" for n, d in timeline)
                                       + f"file {timeline[-1][0]}\n")
        sf.write(work / "audio.wav", np.concatenate(audio), voice.RATE, subtype="PCM_16")

        blocks = captions(cues)
        (out_dir / "captions.vtt").write_text("WEBVTT\n\n" + "".join(
            f"{stamp(a)} --> {stamp(b)}\n{t}\n\n" for a, b, t in blocks))
        (out_dir / "captions.srt").write_text("".join(
            f"{i}\n{stamp(a, True)} --> {stamp(b, True)}\n{t}\n\n" for i, (a, b, t) in enumerate(blocks, 1)))

        ends = [c[0] for c in chapters[1:]] + [duration]
        (work / "meta.txt").write_text(f";FFMETADATA1\ntitle={meta_escape(meta['title'])}\n" + "".join(
            f"[CHAPTER]\nTIMEBASE=1/1000\nSTART={int(a * 1000)}\nEND={int(b * 1000)}\ntitle={meta_escape(t)}\n"
            for (a, t), b in zip(chapters, ends)))

        partial = out_dir / "video.part.mp4"
        subprocess.run([
            "ffmpeg", "-y", "-loglevel", "error",
            "-f", "concat", "-safe", "0", "-i", str(work / "list.txt"),
            "-i", str(work / "audio.wav"), "-i", str(out_dir / "captions.srt"), "-i", str(work / "meta.txt"),
            "-map", "0:v", "-map", "1:a", "-map", "2:s", "-map_metadata", "3", "-map_chapters", "3",
            # the screenshots are full-range JPEG; phones expect limited-range BT.709
            "-vf", f"fps={FPS},scale=in_range=full:out_range=limited:in_color_matrix=bt601:out_color_matrix=bt709,format=yuv420p",
            "-color_range", "tv", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709",
            "-c:v", "libx264", "-preset", "veryfast", "-tune", "stillimage", "-crf", "23",
            "-af", "loudnorm=I=-16:TP=-1.5:LRA=11", "-c:a", "aac", "-b:a", "96k", "-ar", "48000",
            "-c:s", "mov_text", "-metadata:s:s:0", "language=eng",
            "-t", f"{duration:.3f}", "-movflags", "+faststart", str(partial)], check=True)
        partial.replace(out_dir / "video.mp4")
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", str(poster), "-vf", "scale=960:-2",
                        "-q:v", "4", str(out_dir / "poster.jpg")], check=True)
    return duration, [{"time": round(t, 2), "title": c} for t, c in chapters]

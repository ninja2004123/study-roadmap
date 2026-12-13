# Videos

Short narrated videos for roadmap steps, built on this computer from text files.
Nothing is uploaded or fetched while building.

A script in `content/videos/<step id>.md` becomes the video of that step.

## Set up (once, needs internet)

Needs `ffmpeg` with libx264 and [uv](https://docs.astral.sh/uv/).

```bash
uv venv tutorials/.venv --python 3.12
uv pip install -p tutorials/.venv -r tutorials/requirements.txt
tutorials/.venv/bin/playwright install chromium
```

The voice is Kokoro (`af_heart`). Put `kokoro-v1.0.onnx` and `voices-v1.0.bin`, from the
[kokoro-onnx](https://github.com/thewh1teagle/kokoro-onnx) `model-files-v1.0` release, in
`tutorials/models/`. A copy already in `~/.cache/hyperframes/tts/` is found too.

After this, building works with the network switched off.

## Build

Run these from the project folder:

```bash
tutorials/.venv/bin/python tutorials/build.py                 # every script that changed
tutorials/.venv/bin/python tutorials/build.py measure         # only these steps
tutorials/.venv/bin/python tutorials/build.py --check         # validate scripts and screen layout
tutorials/.venv/bin/python tutorials/build.py --stills        # one picture per scene, in tutorials/.cache/stills/
tutorials/.venv/bin/python tutorials/build.py --notes DIR     # one study note per video (never overwrites)
```

Each of the demo videos, about 80 seconds long, built in under a minute on an 8-core laptop.
Reload the roadmap page and the step has a **Watch tutorial** card.

Git ignores new videos in `tutorials/generated/`; only the three demo ones are committed.

## Scripts

```
+++
title = "Fold a dart"
category = "walkthrough"          # concept, walkthrough or assignment
objectives = ["Fold a dart from one sheet"]
typing = true                     # optional: code is typed out as it appears
+++
# Chapter title
:: code Heading            title, points, steps, code, diagram, compare, table, console, recap, outro
<<< python | average.py    a code block, closed by >>>
print("hello")
>>>
~ [1] What the voice says while line 1 is highlighted.
~ [+2-4] The plus reveals the lines as well.
```

- Whatever is above a `~` line appears when that line is spoken.
- Diagrams: `node id (col,row) Label | second line .blue`, `edge a -> b : label`,
  and `~ {+a +a>b *a} ...` to reveal and highlight.
- Compare: the heading is `Left | Right`, and lines start with `<` or `>`.
- A line `@file materials/demo/average.py 1-7` puts those lines of that file on screen.
  Without the numbers you get the whole file.
- A missing `:: outro` is added for you, showing the step's exercises.
- A word the voice gets wrong goes in `pronounce.json`. Captions keep the written form.

The demo scripts in `content/videos/` use most of the scene kinds.

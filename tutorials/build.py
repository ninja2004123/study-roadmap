#!/usr/bin/env python3
"""Build the videos from content/videos/<step id>.md into tutorials/generated/.

    build.py                  render every video whose script changed
    build.py <step id> ...    only these
    build.py --check          validate scripts and screen layout, no rendering
    build.py --stills <id>    save one picture per scene, to proof-read
    build.py --force          render even if nothing changed
    build.py --notes DIR      write one study note per video into DIR
"""
import argparse
import hashlib
import json
import os
import re
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent
sys.path[:0] = [str(ROOT), str(ROOT.parent / "app")]

import content                                   # noqa: E402  app/content.py
from engine import scenes as scene_html          # noqa: E402
from engine import voice                         # noqa: E402
from engine.script import ScriptError, parse     # noqa: E402

SOURCES, OUTPUT = content.CONTENT / "videos", ROOT / "generated"
REQUIRED = ("title", "category", "objectives")
MINUTES = {"concept": (1, 5), "walkthrough": (1, 10), "assignment": (1, 10)}


def load(path, nodes):
    name = f"content/videos/{path.name}"
    try:
        meta, source = content.front_matter(path)
        missing = [k for k in REQUIRED if k not in meta]
        if missing:
            raise ScriptError(f"missing {', '.join(missing)}")
        if path.stem not in nodes or meta["category"] not in MINUTES:
            raise ScriptError(f"there must be a step called {path.stem}, "
                              f"and category must be one of {', '.join(MINUTES)}")
        if "\n:: outro" not in source:              # the closing card is the same everywhere
            source += "\n# Your turn\n:: outro\n~ Now it's your turn. Try the exercises on the screen before you mark this step as done.\n"
        source = re.sub(r"(?m)^@file .+$", lambda m: content.include(m[0]), source)
    except ValueError as error:
        raise ScriptError(f"{name}: {error}") from None
    node = nodes[path.stem]
    meta = {**meta, "id": path.stem, "section": node["stage"],
            "exercises": [e["text"] for e in node["exercises"]]}
    return meta, parse(source, name), source


def words(parsed):
    return sum(len(b.text.split()) for s in parsed for b in s.beats)


def source_hash(meta, parsed, source):
    """Changes when anything that affects this video does."""
    digest = hashlib.sha1(json.dumps(meta, sort_keys=True).encode())
    digest.update(source.encode())
    # the narration as it will be spoken, so a new pronounce.json rule only
    # re-renders the videos that actually say that word
    digest.update("\n".join(voice.spoken(b.text) for s in parsed for b in s.beats).encode())
    for path in sorted([*(ROOT / "engine").glob("*.py"), *(ROOT / "engine").glob("*.css"),
                        *(ROOT / "engine").glob("*.js")]):
        digest.update(path.read_bytes())
    digest.update(f"{voice.VOICE}|{voice.SPEED}".encode())
    return digest.hexdigest()


def manifest_of(slug):
    path = OUTPUT / slug / "manifest.json"
    return json.loads(path.read_text()) if path.exists() else None


def overflow(page):
    """Names anything that does not fit on the 1920x1080 screen."""
    return page.evaluate("""() => {
        const bad = [];
        for (const el of document.querySelectorAll("main *:not(.listing):not(.line):not(.line *)")) {
            if (el.closest(".viewport") || el instanceof SVGElement) continue;
            const r = el.getBoundingClientRect();
            if (r.width && (r.bottom > 1066 || r.right > 1902)) bad.push(el.tagName + "." + el.className);
        }
        for (const p of document.querySelectorAll(".pane pre"))
            if (p.scrollWidth > p.clientWidth + 2) bad.push("console text too wide");
        for (const g of document.querySelectorAll(".diagram .node, .diagram .label")) {
            const r = g.getBoundingClientRect();
            if (r.left < 0 || r.right > 1920 || r.bottom > 1080) bad.push("diagram outside screen");
        }
        return [...new Set(bad)].slice(0, 4);
    }""")


def browser():
    from playwright.sync_api import sync_playwright
    play = sync_playwright().start()
    instance = play.chromium.launch()
    return play, instance, instance.new_page(viewport={"width": 1920, "height": 1080})


def check(sources, nodes, stills=False):
    play, instance, page = browser()
    problems, total = [], 0.0
    for path in sources:
        try:
            meta, parsed, _ = load(path, nodes)
            minutes = words(parsed) / 158
            total += minutes
            for number, scene in enumerate(parsed, 1):
                page.set_content(scene_html.page(scene, meta, f"content/videos/{path.name}"))
                page.evaluate("b => window.setState(b, 1)", len(scene.beats) - 1)
                if scene.kind == "code":          # lines revealed by earlier beats
                    for beat in range(len(scene.beats)):
                        page.evaluate("b => window.setState(b, 1)", beat)
                bad = overflow(page)
                if bad:
                    problems.append(f"content/videos/{path.name}:{scene.line}: does not fit: {', '.join(bad)}")
                if stills:
                    out = ROOT / ".cache" / "stills" / path.stem
                    out.mkdir(parents=True, exist_ok=True)
                    page.screenshot(path=out / f"{number:02}.png")
            low, high = MINUTES[meta["category"]]
            flag = "" if low * .8 <= minutes <= high else "  <- outside target"
            print(f"{path.stem:24} {len(parsed):2} scenes  ~{minutes:4.1f} min{flag}")
        except (ScriptError, KeyError, OSError) as error:
            problems.append(str(error))
    instance.close()
    play.stop()
    print(f"\n{len(sources)} scripts, ~{total:.0f} minutes of narration")
    for problem in problems:
        print("PROBLEM:", problem)
    return not problems


def build(sources, nodes, force):
    from engine import video
    play, instance, page = browser()
    failed = []
    for position, path in enumerate(sources, 1):
        try:
            meta, parsed, source = load(path, nodes)
            digest = source_hash(meta, parsed, source)
            out, old = OUTPUT / path.stem, manifest_of(path.stem)
            if not force and old and old["sourceHash"] == digest and (out / "video.mp4").exists():
                continue
            started = time.time()
            duration, chapters = video.render(page, parsed, meta, out, f"content/videos/{path.name}")
            manifest = {**{k: meta[k] for k in ("id", *REQUIRED)}, "duration": round(duration, 1),
                        "chapters": chapters, "voice": voice.VOICE, "sourceHash": digest}
            (out / "manifest.json").write_text(json.dumps(manifest, indent=1) + "\n")
            print(f"[{position}/{len(sources)}] {path.stem}: "
                  f"{duration / 60:.1f} min video in {time.time() - started:.0f}s", flush=True)
        except (ScriptError, subprocess.CalledProcessError, OSError) as error:
            failed.append(path.stem)
            print(f"FAILED {path.stem}: {error}", flush=True)
    instance.close()
    play.stop()
    return not failed


def note(meta, parsed, manifest):
    """A study note: what the video covers, its narration and its code."""
    out = [f"# {meta['title']}", "",
           f"{meta['section']} | {meta['category']}"
           + (f" | {manifest['duration'] / 60:.0f} min video" if manifest else ""), "", "## You will be able to", ""]
    out += [f"- {o}" for o in meta["objectives"]]
    if manifest:
        out += ["", "## Chapters", ""]
        out += [f"- {int(c['time']) // 60}:{int(c['time']) % 60:02} {c['title']}" for c in manifest["chapters"]]
    out += ["", "## Notes from the narration"]
    for scene in parsed:
        if scene.kind in ("title", "outro"):
            continue
        out += ["", f"### {scene.heading.replace('|', 'vs')}", "", " ".join(b.text for b in scene.beats)]
        if scene.kind in ("code", "console"):
            for block in scene.blocks:
                out += ["", f"```{block.lang}", *block.lines, "```"]
    out += ["", "## Practise", ""] + [f"- [ ] {e}" for e in meta["exercises"]]
    out += ["", "## My notes", ""]
    return "\n".join(out)


def export_notes(sources, nodes, target):
    target = Path(target).expanduser()
    target.mkdir(parents=True, exist_ok=True)
    written = kept = 0
    for source in sources:
        meta, parsed, _ = load(source, nodes)
        title = "".join(c for c in meta["title"] if c not in '\\/:*?"<>|#^[]')
        path = target / f"{title}.md"
        if path.exists():                        # never overwrite what you may have edited
            kept += 1
            continue
        path.write_text(note(meta, parsed, manifest_of(source.stem)))
        written += 1
    print(f"{written} notes written to {target}" + (f", {kept} existing ones left as they were" if kept else ""))


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("only", nargs="*", help="step ids")
    for flag in ("--check", "--stills", "--force"):
        parser.add_argument(flag, action="store_true")
    parser.add_argument("--notes", metavar="DIR")
    args = parser.parse_args()

    try:
        nodes = {n["id"]: n for n in content.load()["nodes"]}
    except content.ContentError as error:
        print("Fix content/ first:", *error.problems, sep="\n  - ")
        return 1
    sources = sorted(SOURCES.glob("*.md"), key=lambda p: nodes.get(p.stem, {}).get("order", 0))
    if args.only:
        sources = [p for p in sources if p.stem in args.only]
        if not sources:
            parser.error(f"no script in content/videos/ for {' '.join(args.only)}")
    if args.check or args.stills:
        return 0 if check(sources, nodes, args.stills) else 1
    if args.notes:
        export_notes(sources, nodes, args.notes)
        return 0
    return 0 if build(sources, nodes, args.force) else 1


if __name__ == "__main__":
    sys.exit(main())

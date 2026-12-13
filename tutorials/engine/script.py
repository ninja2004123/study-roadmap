"""Parse a tutorial's script.md into scenes and narration beats.

    # Chapter title               starts a chapter at the next scene
    :: kind Heading               a scene (title, points, steps, code, diagram,
                                  compare, table, console, recap, outro)
    anything else                 something shown on screen
    <<< language | caption        a code block, closed by >>>
    ~ [spec] Narration.           a beat: what is said, and what appears with it

Everything listed above a beat appears when that beat starts.
"""
import re
from dataclasses import dataclass, field

KINDS = {"title", "points", "steps", "code", "diagram", "compare",
         "table", "console", "recap", "outro"}


class ScriptError(ValueError):
    pass


@dataclass
class Item:
    text: str
    beat: int


@dataclass
class Block:
    lang: str
    caption: str
    lines: list
    beat: int


@dataclass
class Beat:
    text: str
    spec: str = ""


@dataclass
class Scene:
    kind: str
    heading: str
    line: int
    chapter: str = ""
    items: list = field(default_factory=list)
    blocks: list = field(default_factory=list)
    beats: list = field(default_factory=list)


def parse(text, name="script.md"):
    scenes, chapter, block = [], "", None

    def fail(number, message):
        raise ScriptError(f"{name}:{number}: {message}")

    for number, raw in enumerate(text.splitlines(), 1):
        line = raw.rstrip()
        if block is not None:
            if line == ">>>":
                block = None
            else:
                block.lines.append(line)
            continue
        if not line.strip():
            continue
        if line.startswith("# "):
            chapter = line[2:].strip()
        elif line.startswith(":: "):
            kind, _, heading = line[3:].strip().partition(" ")
            if kind not in KINDS:
                fail(number, f"unknown scene kind {kind!r}")
            scenes.append(Scene(kind, heading.strip(), number, chapter))
            chapter = ""
        elif not scenes:
            fail(number, "text before the first scene")
        elif line.startswith("<<<"):
            lang, _, caption = line[3:].partition("|")
            block = Block(lang.strip() or "text", caption.strip(), [], len(scenes[-1].beats))
            scenes[-1].blocks.append(block)
        elif line.startswith("~"):
            body = line[1:].strip()
            match = re.match(r"^(\[[^\]]*\]|\{[^}]*\})\s*", body)
            spec = match.group(1) if match else ""
            body = body[match.end():] if match else body
            if not body:
                fail(number, "a beat needs narration")
            scenes[-1].beats.append(Beat(body, spec))
        else:
            scenes[-1].items.append(Item(line.strip(), len(scenes[-1].beats)))

    if block is not None:
        fail(number, "code block not closed with >>>")
    for scene in scenes:
        if not scene.beats:
            fail(scene.line, "scene has no narration")
        last = len(scene.beats) - 1          # trailing items appear with the last beat
        for thing in scene.items + scene.blocks:
            thing.beat = min(thing.beat, last)
    return scenes


def line_spec(spec, count, where):
    """'[1-3,7]' focuses lines; '[+4-9]' also reveals them. Returns (lines, reveal)."""
    if not spec:
        return None, False
    body = spec.strip("[]").strip()
    reveal = body.startswith("+")
    lines = set()
    for part in body.lstrip("+").split(","):
        match = re.fullmatch(r"\s*(\d+)(?:\s*-\s*(\d+))?\s*", part)
        if not match:
            raise ScriptError(f"{where}: bad line range {spec}")
        first, last = int(match.group(1)), int(match.group(2) or match.group(1))
        if not 1 <= first <= last <= count:
            raise ScriptError(f"{where}: lines {spec} outside the {count}-line block")
        lines.update(range(first, last + 1))
    return lines, reveal
